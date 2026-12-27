-- Scenarios for migration 0059 (paying for Plus). Run after all migrations on a throwaway database; rolled back at the end.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into auth.users (id, email) select pg_temp.u(n), 'u' || n || '@gmail.com' from generate_series(1, 30) n;
insert into profiles (id, full_name, email) select pg_temp.u(n), 'Persona' || n || ' Pérez', 'u' || n || '@gmail.com' from generate_series(1, 30) n on conflict (id) do update set full_name = excluded.full_name;
update growth_secrets set value = 'tok' where key = 'pay_worker';
create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;
-- now() stands still inside a transaction, so time passes by moving the dates back.
create or replace function pg_temp.days(n int) returns void language sql as $$
  update plus_subscriptions set next_charge_at = next_charge_at - make_interval(days => n);
  update plus_members set until = until - make_interval(days => n);
  update plus_payments set covers_from = covers_from - make_interval(days => n), covers_until = covers_until - make_interval(days => n), created_at = created_at - make_interval(days => n);
$$;

-- Nobody but the worker
set local role authenticated;
do $$ begin perform pay_state('tok', pg_temp.u(1), 'test'); raise exception 'FAILED: an account called the worker''s function'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from plus_payments; raise exception 'FAILED: an account read payments'; exception when insufficient_privilege then null; end $$;
reset role; set local role anon;
do $$ begin perform 1 from plus_subscriptions; raise exception 'FAILED: a visitor read subscriptions'; exception when insufficient_privilege then null; end $$;
do $$ begin perform pay_guard('tok'); raise exception 'FAILED: a visitor called pay_guard'; exception when insufficient_privilege then null; end $$;
do $$ declare f text; begin
  foreach f in array array['pay_state(null, null, ''test'')', 'pay_start(''x'', null, ''test'', ''once'', 1990000, ''a@b.co'', ''{}'')', 'pay_try(''x'', null, ''test'', 7, ''k'', 1990000, ''a@b.co'', ''{}'', 1, ''CARD'')', 'pay_sent(''x'', ''r'', ''w'')',
    'pay_settle(''x'', ''r'', ''w'', ''APPROVED'', 1990000, ''test'')', 'pay_due(''x'', ''test'')', 'pay_pending(null, ''test'')', 'pay_cancel(''x'', null)', 'pay_join(''x'', null, ''test'', ''abc'')', 'pay_leave(''x'', null, ''test'')'] loop
    begin execute 'select ' || f; raise exception 'FAILED: % without the token', f; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; end;
  end loop; end $$;

-- First month
insert into t values ('r1', pay_start('tok', pg_temp.u(1), 'test', 'monthly', 1990000, 'mama@gmail.com', '{"at":1}', 77, 'CARD', 'Visa 4242'));
select pg_temp.ok(pay_state('tok', pg_temp.u(1), 'test') -> 'sub' ->> 'status' = 'pending' and pay_state('tok', pg_temp.u(1), 'test') ->> 'until' is null, 'nothing before it is approved');
do $$ begin perform pay_start('tok', pg_temp.u(1), 'test', 'monthly', 1990000, 'a@gmail.com', '{}', 78, 'CARD'); raise exception 'FAILED: two subscriptions'; exception when raise_exception then if sqlerrm <> 'already_subscribed' then raise; end if; end $$;
select pay_sent('tok', (select v from t where k = 'r1'), 'w1');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r1'), 'w1', 'PENDING', 1990000, 'test') ->> 'result' = 'pending', 'still waiting');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r1'), 'w1', 'APPROVED', 100, 'test') ->> 'result' = 'mismatch', 'another amount');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r1'), 'w1', 'APPROVED', null, 'test') ->> 'result' = 'mismatch', 'no amount');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r1'), 'w1', 'APPROVED', 1990000, 'prod') ->> 'result' = 'mismatch', 'test money is not real money');
select pg_temp.ok(pay_settle('tok', 'nope', 'w1', 'APPROVED', 1990000, 'test') ->> 'result' = 'unknown', 'unknown reference');
select pg_temp.ok((pay_settle('tok', (select v from t where k = 'r1'), 'w1', 'APPROVED', 1990000, 'test') ->> 'until')::timestamptz = now() + interval '1 month', 'approved: one month');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r1'), 'w1', 'APPROVED', 1990000, 'test') ->> 'result' = 'already', 'told twice');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r1'), 'w1', 'DECLINED', 1990000, 'test') ->> 'result' = 'already', 'late decline changes nothing');
select pg_temp.ok((pay_state('tok', pg_temp.u(1), 'test') ->> 'until')::timestamptz = now() + interval '1 month', 'still one month');
select pg_temp.ok((pay_state('tok', pg_temp.u(1), 'test') -> 'sub' ->> 'next')::timestamptz = now() + interval '1 month', 'next charge the day it ends');
select pg_temp.ok(json_array_length(pay_due('tok', 'test')) = 0, 'nothing due yet');
do $$ begin perform pay_start('tok', pg_temp.u(1), 'test', 'once', 1990000, 'a@gmail.com', '{}'); raise exception 'FAILED: paid once on top'; exception when raise_exception then if sqlerrm <> 'already_subscribed' then raise; end if; end $$;

-- Renewal, once
reset role;
select pg_temp.ok(plus_active(pg_temp.u(1)), 'has Plus');
update plus_subscriptions set next_charge_at = now() + interval '1 hour'; update plus_members set until = now() + interval '1 hour';
update plus_subscriptions set next_charge_at = now();
set local role anon;
select pg_temp.ok(json_array_length(pay_due('tok', 'prod')) = 0, 'the other money sees nothing');
insert into t select 'r2', pay_due('tok', 'test') -> 0 ->> 'reference';
select pg_temp.ok((select v from t where k = 'r2') is not null, 'due');
select pg_temp.ok(json_array_length(pay_due('tok', 'test')) = 0, 'not charged twice');
select pg_temp.ok((pay_settle('tok', (select v from t where k = 'r2'), 'w2', 'APPROVED', 1990000, 'test') ->> 'until')::timestamptz = now() + interval '1 hour' + interval '1 month', 'renewed from its date, not from today');

-- Renewals that fail: again after 1, 2 and 3 days, then it ends
reset role; select pg_temp.days(40); set local role anon;
do $$ declare d json; r json; i int; begin
  for i in 1..4 loop
    d := pay_due('tok', 'test');
    perform pg_temp.ok(json_array_length(d) = 1, 'try ' || i);
    r := pay_settle('tok', d -> 0 ->> 'reference', 'f' || i, 'DECLINED', 1990000, 'test', 'Fondos insuficientes');
    if i < 4 then
      perform pg_temp.ok((r ->> 'retry')::boolean and r ->> 'void_source' is null, 'will try again ' || i);
      perform pg_temp.ok((pay_state('tok', pg_temp.u(1), 'test') -> 'sub' ->> 'next')::timestamptz = now() + make_interval(days => i), 'waits ' || i);
      perform pg_temp.ok(json_array_length(pay_due('tok', 'test')) = 0, 'not before its day ' || i);
      reset role; perform pg_temp.days(i); set local role anon;
    end if;
  end loop;
  perform pg_temp.ok(r ->> 'void_source' = '77' and r ->> 'retry' is null, 'gives up and turns the card off');
end $$;
select pg_temp.ok(pay_state('tok', pg_temp.u(1), 'test') -> 'sub' ->> 'reason' = 'declined' and pay_state('tok', pg_temp.u(1), 'test') ->> 'until' is null, 'ended');
select pg_temp.ok(json_array_length(pay_due('tok', 'test')) = 0, 'never again');

-- First payment declined: no subscription, can try again
insert into t values ('r3', pay_start('tok', pg_temp.u(2), 'test', 'monthly', 1990000, 'b@gmail.com', '{}', 80, 'NEQUI', 'Nequi 1111'));
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r3'), 'w3', 'DECLINED', 1990000, 'test') ->> 'void_source' = '80', 'declined');
insert into t values ('r4', pay_start('tok', pg_temp.u(2), 'test', 'monthly', 1990000, 'b@gmail.com', '{}', 81, 'CARD', null));
-- Cancelled while the first payment is on its way: it still gives the month, and nothing is charged later
select pg_temp.ok(pay_cancel('tok', pg_temp.u(2)) -> 'sources' -> 0 ->> 'source_id' = '81', 'cancel');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r4'), 'w4', 'APPROVED', 1990000, 'test') ->> 'result' = 'approved', 'paid just before');
select pg_temp.ok(pay_state('tok', pg_temp.u(2), 'test') -> 'sub' ->> 'status' = 'canceled' and pay_state('tok', pg_temp.u(2), 'test') ->> 'until' is not null, 'keeps the month');
reset role; select pg_temp.days(60); set local role anon;
select pg_temp.ok(json_array_length(pay_due('tok', 'test')) = 0, 'a cancelled one is not charged');
select pg_temp.ok(json_array_length(pay_cancel('tok', pg_temp.u(2)) -> 'sources') = 0, 'cancel twice');

-- One month: two payments add up; a second try with the same link; a refund takes its month back
insert into t values ('o1', pay_start('tok', pg_temp.u(3), 'test', 'once', 1990000, 'c@gmail.com', '{}')), ('o2', pay_start('tok', pg_temp.u(3), 'test', 'once', 1990000, 'c@gmail.com', '{}'));
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'o1'), 'p1', 'DECLINED', 1990000, 'test') ->> 'result' = 'declined', 'the bank said no');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'o1'), 'p2', 'APPROVED', 1990000, 'test') ->> 'result' = 'approved', 'then yes');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'o1'), 'p9', 'APPROVED', 1990000, 'test') ->> 'result' = 'duplicate', 'paid the same link twice');
select pg_temp.ok((pay_settle('tok', (select v from t where k = 'o2'), 'p3', 'APPROVED', 1990000, 'test') ->> 'until')::timestamptz = now() + interval '1 month' + interval '1 month', 'months add up');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'o2'), 'p3', 'VOIDED', 1990000, 'test') ->> 'result' = 'voided', 'refund');
select pg_temp.ok((pay_state('tok', pg_temp.u(3), 'test') ->> 'until')::timestamptz between now() + interval '27 days' and now() + interval '32 days', 'one month left');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'o2'), 'p3', 'APPROVED', 1990000, 'test') ->> 'result' = 'already', 'a late approval does not undo a refund');

-- Free trial: Plus for seven days with nothing charged, then the first charge
select pg_temp.ok((pay_state('tok', pg_temp.u(6), 'test') ->> 'trial')::boolean, 'can try');
select pg_temp.ok(not (pay_state('tok', pg_temp.u(1), 'test') ->> 'trial')::boolean, 'who paid before cannot');
select pg_temp.ok(pay_try('tok', pg_temp.u(6), 'test', 7, 'card-fingerprint-1', 1990000, 'f@gmail.com', '{}', 100, 'CARD', 'Visa 6') = now() + interval '7 days', 'seven days');
select pg_temp.ok(pay_state('tok', pg_temp.u(6), 'test') -> 'sub' ->> 'status' = 'trial' and pay_state('tok', pg_temp.u(6), 'test') ->> 'last' is null, 'nothing charged');
select pg_temp.ok(json_array_length(pay_due('tok', 'test')) = 0, 'not charged during the trial');
do $$ begin perform pay_try('tok', pg_temp.u(7), 'test', 7, 'card-fingerprint-1', 1990000, 'g@gmail.com', '{}', 101, 'CARD'); raise exception 'FAILED: same card, another account'; exception when raise_exception then if sqlerrm <> 'trial_used' then raise; end if; end $$;
select pg_temp.ok(pay_state('tok', pg_temp.u(7), 'test') ->> 'until' is null and pay_state('tok', pg_temp.u(7), 'test') ->> 'sub' is null, 'and nothing was left behind');
do $$ begin perform pay_start('tok', pg_temp.u(6), 'test', 'monthly', 1990000, 'f@gmail.com', '{}', 102, 'CARD'); raise exception 'FAILED: paid during the trial'; exception when raise_exception then if sqlerrm <> 'already_subscribed' then raise; end if; end $$;
reset role; update plus_subscriptions set next_charge_at = now() + interval '1 minute' where user_id = pg_temp.u(6); set local role anon;
select pg_temp.ok(json_array_length(pay_due('tok', 'test')) = 0, 'a trial is never charged early');
reset role; update plus_subscriptions set next_charge_at = now() where user_id = pg_temp.u(6); update plus_members set until = now() where user_id = pg_temp.u(6); set local role anon;
insert into t select 't1', pay_due('tok', 'test') -> 0 ->> 'reference';
select pg_temp.ok(pay_settle('tok', (select v from t where k = 't1'), 't1', 'DECLINED', 1990000, 'test') ->> 'retry' = 'true', 'first charge failed: tried again, not lost');
reset role; select pg_temp.days(1); set local role anon;
insert into t select 't2', pay_due('tok', 'test') -> 0 ->> 'reference';
select pg_temp.ok((pay_settle('tok', (select v from t where k = 't2'), 't2', 'APPROVED', 1990000, 'test') ->> 'until')::timestamptz = now() + interval '1 month', 'first month after the trial');
select pg_temp.ok(pay_state('tok', pg_temp.u(6), 'test') -> 'sub' ->> 'status' = 'active', 'active');
-- Cancelled during the trial: keeps its days, is never charged, cannot start another, not even with a new account
select pay_try('tok', pg_temp.u(8), 'test', 7, 'card-fingerprint-2', 1990000, 'h@gmail.com', '{}', 103, 'NEQUI', 'Nequi 1');
select pg_temp.ok((pay_cancel('tok', pg_temp.u(8)) ->> 'until')::timestamptz = now() + interval '7 days', 'keeps its days');
do $$ begin perform pay_try('tok', pg_temp.u(8), 'test', 7, 'card-fingerprint-3', 1990000, 'h@gmail.com', '{}', 104, 'CARD'); raise exception 'FAILED: a second trial'; exception when raise_exception then if sqlerrm <> 'trial_used' then raise; end if; end $$;
reset role; select pg_temp.days(9); set local role anon;
select pg_temp.ok(json_array_length(pay_due('tok', 'test')) = 0, 'cancelled in the trial: never charged');
reset role; delete from auth.users where id = pg_temp.u(8); set local role anon;
do $$ begin perform pay_try('tok', pg_temp.u(9), 'test', 7, 'card-fingerprint-2', 1990000, 'i@gmail.com', '{}', 105, 'NEQUI'); raise exception 'FAILED: deleted and came back'; exception when raise_exception then if sqlerrm <> 'trial_used' then raise; end if; end $$;

-- Refund of a subscription ends it; waiting payments are listed; ten tries a day at most; money rows outlive the account
insert into t values ('r5', pay_start('tok', pg_temp.u(4), 'test', 'monthly', 1990000, 'd@gmail.com', '{}', 90, 'CARD', 'Visa 1'));
select pay_settle('tok', (select v from t where k = 'r5'), 'w5', 'APPROVED', 1990000, 'test');
select pg_temp.ok(pay_settle('tok', (select v from t where k = 'r5'), 'w5', 'VOIDED', 1990000, 'test') ->> 'void_source' = '90', 'refund ends it');
select pg_temp.ok(pay_state('tok', pg_temp.u(4), 'test') ->> 'until' is null, 'no Plus after the refund');
do $$ declare i int; begin
  for i in 1..10 loop perform pay_start('tok', pg_temp.u(5), 'test', 'once', 1990000, 'e@gmail.com', '{}'); end loop;
  begin perform pay_start('tok', pg_temp.u(5), 'test', 'once', 1990000, 'e@gmail.com', '{}'); raise exception 'FAILED: 11 tries'; exception when raise_exception then if sqlerrm <> 'too_many' then raise; end if; end;
end $$;
select pg_temp.ok(json_array_length(pay_pending('tok', 'test')) = 0, 'just made: not asked yet');
reset role; update plus_payments set created_at = created_at - interval '20 minutes' where user_id = pg_temp.u(5);
delete from auth.users where id = pg_temp.u(4);
select pg_temp.ok((select count(*) = 1 from plus_payments where wompi_id = 'w5' and user_id is null) and not exists (select 1 from plus_subscriptions where source_id = 90), 'the account went, the payment stays');
set local role anon;
select pg_temp.ok(json_array_length(pay_pending('tok', 'test')) = 10, 'waiting ones listed');

-- Until the exam: that date, whenever it is paid; added to what the account already has; refunded back
insert into t values ('e1', pay_start('tok', pg_temp.u(20), 'test', 'once', 5590000, 'k@gmail.com', '{}', p_plan => 'examen', p_until => now() + interval '100 days', p_meta => '{"cal":"B"}'));
select pg_temp.ok((pay_settle('tok', (select v from t where k = 'e1'), 'e1', 'APPROVED', 5590000, 'test') ->> 'until')::timestamptz = now() + interval '100 days', 'until the exam');
select pg_temp.ok(pay_state('tok', pg_temp.u(20), 'test') -> 'plan' ->> 'id' = 'examen' and pay_state('tok', pg_temp.u(20), 'test') -> 'plan' -> 'meta' ->> 'cal' = 'B', 'which plan');
insert into t values ('e2', pay_start('tok', pg_temp.u(20), 'test', 'once', 4990000, 'k@gmail.com', '{}', p_plan => 'ruta', p_days => 84, p_meta => '{"target":300}'));
select pg_temp.ok((pay_settle('tok', (select v from t where k = 'e2'), 'e2', 'APPROVED', 4990000, 'test') ->> 'until')::timestamptz = now() + interval '184 days', 'twelve weeks on top');
select pay_settle('tok', (select v from t where k = 'e2'), 'e2', 'VOIDED', 4990000, 'test');
select pg_temp.ok((pay_state('tok', pg_temp.u(20), 'test') ->> 'until')::timestamptz = now() + interval '100 days', 'refunded: only its weeks go');
do $$ begin perform pay_start('tok', pg_temp.u(21), 'test', 'once', 100000, 'l@gmail.com', '{}', p_plan => 'examen', p_until => now() - interval '1 day'); raise exception 'FAILED: an exam in the past'; exception when raise_exception then if sqlerrm <> 'bad_payment' then raise; end if; end $$;
do $$ begin perform pay_start('tok', pg_temp.u(21), 'test', 'monthly', 100000, 'l@gmail.com', '{}', 1, 'CARD', p_plan => 'ruta', p_days => 84); raise exception 'FAILED: a route every month'; exception when raise_exception then if sqlerrm <> 'bad_payment' then raise; end if; end $$;

-- Parche: one pays, three join
insert into t values ('g1', pay_start('tok', pg_temp.u(10), 'test', 'monthly', 5990000, 'm@gmail.com', '{}', 200, 'CARD', 'Visa 9', p_plan => 'parche'));
select pg_temp.ok(pay_state('tok', pg_temp.u(10), 'test') -> 'sub' ->> 'code' is null, 'no code before it is paid');
select pay_settle('tok', (select v from t where k = 'g1'), 'g1', 'APPROVED', 5990000, 'test');
insert into t select 'code', pay_state('tok', pg_temp.u(10), 'test') -> 'sub' ->> 'code';
select pg_temp.ok((select v ~ '^[a-z2-9]{8}$' from t where k = 'code'), 'a code without 0 and 1');
select pg_temp.ok(pay_join('tok', pg_temp.u(11), 'test', upper((select v from t where k = 'code')) || ' ') ->> 'owner' = 'Persona10', 'joins');
select pg_temp.ok((pay_state('tok', pg_temp.u(11), 'test') ->> 'until')::timestamptz = now() + interval '1 month' and pay_state('tok', pg_temp.u(11), 'test') -> 'seat' ->> 'owner' = 'Persona10', 'has Plus until the paid date');
select pay_join('tok', pg_temp.u(12), 'test', (select v from t where k = 'code')), pay_join('tok', pg_temp.u(13), 'test', (select v from t where k = 'code'));
do $$ declare c text := (select v from t where k = 'code'); w text; begin
  foreach w in array array['11 already_in', '10 already_in', '14 full'] loop
    begin perform pay_join('tok', pg_temp.u(split_part(w, ' ', 1)::int), 'test', c); raise exception 'FAILED: %', w; exception when raise_exception then if sqlerrm <> split_part(w, ' ', 2) then raise; end if; end;
  end loop;
  begin perform pay_join('tok', pg_temp.u(14), 'prod', c); raise exception 'FAILED: a test code in the real one'; exception when raise_exception then if sqlerrm <> 'no_code' then raise; end if; end;
end $$;
select pg_temp.ok(json_array_length(pay_state('tok', pg_temp.u(10), 'test') -> 'sub' -> 'seats') = 3 and pay_state('tok', pg_temp.u(10), 'test') -> 'sub' ->> 'free' = '0', 'the payer sees who is in');
-- Someone else's payer cannot take people out; the payer can; the place is not free until next month
select pg_temp.ok(not pay_leave('tok', pg_temp.u(12), 'test', pg_temp.u(11)), 'only the payer');
select pg_temp.ok(pay_leave('tok', pg_temp.u(10), 'test', pg_temp.u(13)), 'taken out');
do $$ begin perform pay_join('tok', pg_temp.u(14), 'test', (select v from t where k = 'code')); raise exception 'FAILED: a place passed around'; exception when raise_exception then if sqlerrm <> 'full' then raise; end if; end $$;
select pg_temp.ok(pay_join('tok', pg_temp.u(13), 'test', (select v from t where k = 'code')) ->> 'owner' = 'Persona10' and pay_leave('tok', pg_temp.u(13), 'test'), 'the same person may come back, and leave');
-- Renewal: everyone who is in gets the month; who left does not
reset role; update plus_seats set left_at = left_at - interval '40 days' where left_at is not null; select pg_temp.days(31); set local role anon;
insert into t select 'g2', x ->> 'reference' from json_array_elements(pay_due('tok', 'test', 200)) x where (x ->> 'source_id')::int = 200;
select pay_settle('tok', (select v from t where k = 'g2'), 'g2', 'APPROVED', 5990000, 'test');
select pg_temp.ok(pay_state('tok', pg_temp.u(11), 'test') ->> 'until' = pay_state('tok', pg_temp.u(10), 'test') ->> 'until' and pay_state('tok', pg_temp.u(12), 'test') ->> 'until' is not null, 'renewed for the parche');
select pg_temp.ok(pay_state('tok', pg_temp.u(13), 'test') ->> 'until' is null, 'who left is not renewed');
select pg_temp.ok(pay_join('tok', pg_temp.u(14), 'test', (select v from t where k = 'code')) is not null, 'and the place is free again');
do $$ begin perform pay_try('tok', pg_temp.u(15), 'test', 7, 'card-fingerprint-9', 1990000, 'n@gmail.com', '{}', 201, 'CARD'); perform pay_join('tok', pg_temp.u(15), 'test', (select v from t where k = 'code')); raise exception 'FAILED: pays twice'; exception when raise_exception then if sqlerrm <> 'already_subscribed' then raise; end if; end $$;
-- The payer stops: everyone keeps the month, nobody else can join, and they can join another
select pay_cancel('tok', pg_temp.u(10));
select pg_temp.ok(pay_state('tok', pg_temp.u(11), 'test') ->> 'until' is not null, 'keeps the month');
do $$ begin perform pay_join('tok', pg_temp.u(16), 'test', (select v from t where k = 'code')); raise exception 'FAILED: joined a parche that ended'; exception when raise_exception then if sqlerrm <> 'no_code' then raise; end if; end $$;
insert into t values ('g3', pay_start('tok', pg_temp.u(17), 'test', 'monthly', 5990000, 'o@gmail.com', '{}', 300, 'NEQUI', 'Nequi 2', p_plan => 'parche'));
select pay_settle('tok', (select v from t where k = 'g3'), 'g3', 'APPROVED', 5990000, 'test');
select pay_join('tok', pg_temp.u(18), 'test', pay_state('tok', pg_temp.u(17), 'test') -> 'sub' ->> 'code');
select pg_temp.ok(pay_join('tok', pg_temp.u(11), 'test', pay_state('tok', pg_temp.u(17), 'test') -> 'sub' ->> 'code') ->> 'owner' = 'Persona17', 'moves to another parche');
-- A refund takes the month from everyone it was for, and from nobody else
select pay_settle('tok', (select v from t where k = 'g3'), 'g3', 'VOIDED', 5990000, 'test');
select pg_temp.ok(pay_state('tok', pg_temp.u(17), 'test') ->> 'until' is null and pay_state('tok', pg_temp.u(18), 'test') ->> 'until' is null, 'refund of a parche');
rollback;
\echo payments_0059: all checks passed
