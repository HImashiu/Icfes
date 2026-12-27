-- Scenarios for migration 0063 (Google Play purchases, deleting one's account). Run after all migrations on a throwaway database.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.sub', coalesce(u::text, ''), true); end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.k() returns text language sql stable as $$ select value from growth_secrets where key = 'pay_worker' $$;
create or replace function pg_temp.near(a timestamptz, b timestamptz) returns boolean language sql as $$ select abs(extract(epoch from a - b)) < 5 $$;
create or replace function pg_temp.until(n int) returns timestamptz language sql as $$ select until from plus_members where user_id = pg_temp.u(n) and until > now() $$;
create or replace function pg_temp.st(n int) returns json language plpgsql as $$ begin return pay_state(pg_temp.k(), pg_temp.u(n), 'test'); end $$; -- plpgsql: sees what the same line just did
create or replace function pg_temp.buy(n int, sku text, plan text, days int default null, meta jsonb default null) returns uuid language sql as $$
  select play_start(pg_temp.k(), pg_temp.u(n), 'test', sku, plan, 1990000, null, days, meta) $$;
create or replace function pg_temp.sub(n int, play text, state text, expires timestamptz, ord text default null, trial boolean default false, linked text default null, sku text default 'plus_19900') returns text language sql as $$
  select play_sub(pg_temp.k(), pg_temp.u(n), 'test', play, sku, state, expires, ord, trial, linked) ->> 'result' $$;
create or replace function pg_temp.once(n int, play text, state text, ord text default null, sku text default 'ruta_49900', intent uuid default null) returns text language sql as $$
  select play_once(pg_temp.k(), pg_temp.u(n), 'test', play, sku, state, ord, intent) ->> 'result' $$;
insert into auth.users (id, email) select pg_temp.u(n), 'u' || n || '@gmail.com' from generate_series(1, 20) n;
insert into profiles (id, role, full_name, email) select pg_temp.u(n), case n when 15 then 'teacher' else 'student' end, 'P' || n, 'u' || n || '@gmail.com' from generate_series(1, 20) n
  on conflict (id) do update set role = excluded.role, full_name = excluded.full_name;

do $$ begin perform play_start('nope', pg_temp.u(1), 'test', 'plus_19900', 'plus', 1990000); raise exception 'FAILED: worker only';
exception when others then if sqlerrm <> 'not_allowed' then raise; end if; end $$;

-- A subscription: free days, the first month, a month more, stopped, over.
select pg_temp.ok(pg_temp.sub(1, 'tok-a', 'ACTIVE', now() + interval '7 days') = 'no_intent' and pg_temp.until(1) is null, 'nobody asked for it: not taken');
select pg_temp.buy(1, 'plus_19900', 'plus');
select pg_temp.ok(pg_temp.sub(1, 'tok-a', 'PENDING', null) = 'pending' and pg_temp.until(1) is null, 'waiting gives nothing');
select pg_temp.ok(pg_temp.sub(1, 'tok-a', 'ACTIVE', now() + interval '7 days', 'GPA.1', true) = 'ok', 'free days');
select pg_temp.ok(pg_temp.near(pg_temp.until(1), now() + interval '7 days') and pg_temp.st(1) -> 'sub' ->> 'status' = 'trial' and pg_temp.st(1) -> 'sub' ->> 'method' = 'PLAY', 'Plus for the free days');
select pg_temp.ok(plus_on_trial(pg_temp.u(1)) and not (pg_temp.st(1) ->> 'trial')::boolean, 'with the limits of the free days, once');
select pg_temp.ok(pg_temp.sub(1, 'tok-a', 'ACTIVE', now() + interval '7 days', 'GPA.1', true) = 'ok' and pg_temp.near(pg_temp.until(1), now() + interval '7 days'), 'asking again adds nothing');
select pg_temp.ok(pg_temp.sub(2, 'tok-a', 'ACTIVE', now() + interval '7 days', 'GPA.1', true) = 'ok' and pg_temp.until(2) is null, 'another account on that phone gets nothing');
select pg_temp.ok(json_array_length(pay_due(pg_temp.k(), 'test')) = 0, 'Wompi never charges it');
select pg_temp.ok(pg_temp.sub(1, 'tok-a', 'ACTIVE', now() + interval '37 days', 'GPA.1..0') = 'ok' and pg_temp.near(pg_temp.until(1), now() + interval '37 days'), 'first paid month');
select pg_temp.ok(not plus_on_trial(pg_temp.u(1)) and (select count(*) = 1 and bool_and(store = 'play') from plus_payments where user_id = pg_temp.u(1)), 'one payment written');
select pg_temp.ok((pay_cancel(pg_temp.k(), pg_temp.u(1)) -> 'sources')::text = '[]' and pg_temp.st(1) -> 'sub' ->> 'status' = 'active', 'only Google stops its own');
do $$ begin perform pg_temp.buy(1, 'plus_19900', 'plus'); raise exception 'FAILED: twice'; exception when others then if sqlerrm <> 'already_subscribed' then raise; end if; end $$;
select pg_temp.ok(pg_temp.sub(1, 'tok-a', 'CANCELED', now() + interval '37 days', 'GPA.1..0') = 'ok' and pg_temp.st(1) -> 'sub' ->> 'status' = 'canceled' and pg_temp.near(pg_temp.until(1), now() + interval '37 days'), 'stopped: the paid month stays');
select pg_temp.ok(pg_temp.sub(1, 'tok-b', 'ACTIVE', now() + interval '67 days', 'GPA.2', false, 'tok-a') = 'ok' and pg_temp.st(1) -> 'sub' ->> 'status' = 'active'
  and (select count(*) = 1 from plus_subscriptions where user_id = pg_temp.u(1)), 'signed up again from Google Play');
select pg_temp.ok(pg_temp.sub(1, 'tok-b', 'IN_GRACE_PERIOD', now() + interval '70 days', 'GPA.2') = 'ok' and pg_temp.st(1) -> 'sub' ->> 'status' = 'past_due' and pg_temp.near(pg_temp.until(1), now() + interval '70 days'), 'days of grace');
select pg_temp.ok(pg_temp.sub(1, 'tok-b', 'EXPIRED', now(), 'GPA.2') = 'ok' and pg_temp.until(1) is null and pg_temp.st(1) -> 'sub' ->> 'status' = 'canceled', 'taken back by Google: it ends now');

-- What was already paid is not lost.
insert into plus_members (user_id, until) values (pg_temp.u(3), now() + interval '10 days');
select pg_temp.buy(3, 'plus_19900', 'plus');
select pg_temp.ok(pg_temp.sub(3, 'tok-c', 'ACTIVE', now() + interval '30 days', 'GPA.3') = 'ok' and pg_temp.near(pg_temp.until(3), now() + interval '40 days'), '10 days left + a month');
select pg_temp.ok(pg_temp.sub(3, 'tok-c', 'ACTIVE', now() + interval '60 days', 'GPA.3..0') = 'ok' and pg_temp.near(pg_temp.until(3), now() + interval '70 days'), 'and next month, once');
select pg_temp.ok(play_void(pg_temp.k(), 'test', 'GPA.3..0') ->> 'result' = 'voided' and pg_temp.near(pg_temp.until(3), now() + interval '70 days'), 'a refunded month is marked');

-- A parche: the code, a friend, and a renewal that reaches both.
select pg_temp.buy(4, 'parche_59900', 'parche');
select pg_temp.ok(pg_temp.sub(4, 'tok-d', 'ACTIVE', now() + interval '30 days', 'GPA.4', false, null, 'parche_59900') = 'ok' and char_length(pg_temp.st(4) -> 'sub' ->> 'code') = 8, 'a code');
select pay_join(pg_temp.k(), pg_temp.u(5), 'test', pg_temp.st(4) -> 'sub' ->> 'code');
select pg_temp.ok(pg_temp.near(pg_temp.until(5), now() + interval '30 days'), 'the friend is in');
select pg_temp.sub(4, 'tok-d', 'ACTIVE', now() + interval '60 days', 'GPA.4..0', false, null, 'parche_59900');
select pg_temp.ok(pg_temp.near(pg_temp.until(5), now() + interval '60 days'), 'and renews with the payer');
select pg_temp.sub(4, 'tok-d', 'EXPIRED', now(), 'GPA.4..0', false, null, 'parche_59900');
select pg_temp.ok(pg_temp.until(5) is null and pg_temp.until(4) is null, 'taken back: both end');

-- One payment.
select pg_temp.ok(pg_temp.once(6, 'one-a', 'PURCHASED', 'GPA.6') = 'no_intent' and pg_temp.until(6) is null, 'nobody asked for it');
select pg_temp.buy(6, 'ruta_49900', 'ruta', 84, '{"target": 350}');
select pg_temp.ok(pg_temp.once(6, 'one-a', 'PENDING') = 'pending' and pg_temp.until(6) is null and (pg_temp.st(6) ->> 'play_waiting')::boolean, 'paying in cash: it waits');
select pg_temp.ok(json_array_length(pay_pending(pg_temp.k(), 'test')) = 0 and json_array_length(pg_temp.st(6) -> 'pending') = 0, 'and Wompi is not asked');
select pg_temp.ok(json_array_length(play_due(pg_temp.k(), 'test', pg_temp.u(6))) = 1, 'Google is');
select pg_temp.ok(pg_temp.once(6, 'one-a', 'PURCHASED', 'GPA.6') = 'approved' and pg_temp.near(pg_temp.until(6), now() + interval '84 days'), 'twelve weeks');
select pg_temp.ok(pg_temp.once(6, 'one-a', 'PURCHASED', 'GPA.6') = 'already' and pg_temp.near(pg_temp.until(6), now() + interval '84 days'), 'only once');
select pg_temp.ok(pay_ruta(pg_temp.k(), pg_temp.u(6), 'test') -> 'ruta' ->> 'target' = '350', 'with its guarantee');
select pg_temp.ok(play_void(pg_temp.k(), 'test', 'GPA.6') ->> 'result' = 'voided' and pg_temp.until(6) is null, 'refunded: it goes');
select pg_temp.buy(7, 'ruta_37400', 'ruta', 84, '{"target": 300}');
select pg_temp.ok(pg_temp.once(7, 'one-b', 'PURCHASED', 'GPA.7', 'ruta_49900') = 'no_intent', 'another product than the one asked for');
select pg_temp.ok(pg_temp.once(8, 'one-c', 'PURCHASED', 'GPA.8', 'ruta_37400', (select id from play_intents where user_id = pg_temp.u(7))) = 'approved' and pg_temp.until(8) is null and pg_temp.until(7) is not null, 'Google names the buyer: it goes to them');
update play_intents set used_at = null, created_at = now() - interval '9 days' where user_id = pg_temp.u(7);
select pg_temp.ok(pg_temp.once(7, 'one-d', 'PURCHASED', 'GPA.9', 'ruta_37400') = 'no_intent', 'an old price is not kept');

-- The hourly round.
update plus_subscriptions set checked_at = now() - interval '2 hours', next_charge_at = now() where play_token = 'tok-c';
select pg_temp.ok(play_due(pg_temp.k(), 'test') ->> 0 like '%tok-c%', 'what is due');
update plus_subscriptions set checked_at = now() where play_token = 'tok-c';
select pg_temp.ok(json_array_length(play_due(pg_temp.k(), 'test')) = 0 and json_array_length(play_due(pg_temp.k(), 'test', pg_temp.u(3))) = 0, 'not twice in a row');

-- Deleting the account.
set local role authenticated;
select pg_temp.as_user(pg_temp.u(3));
do $$ begin perform my_account_deletion('ask'); raise exception 'FAILED: with a subscription'; exception when others then if sqlerrm <> 'cancel_first' then raise; end if; end $$;
select pg_temp.as_user(pg_temp.u(9)); select pg_temp.ok(my_account_deletion('ask') ->> 'asked' is not null and my_account_deletion('undo') ->> 'asked' is null, 'asked and regretted');
select pg_temp.as_user(pg_temp.u(10)); select my_account_deletion('ask');
select pg_temp.as_user(pg_temp.u(6)); select my_account_deletion('ask');
select pg_temp.as_user(pg_temp.u(15)); select pg_temp.ok((my_account_deletion('ask') ->> 'school')::boolean, 'a teacher: the team does it');
do $$ begin perform admin_deletions(); raise exception 'FAILED: only the team reads them'; exception when others then if sqlerrm <> 'not_admin' then raise; end if; end $$;
reset role;
insert into attempts (profile_id, client_id, exam_slug, mode, started_at) values (pg_temp.u(10), 'c1', 'S11-A_1ra', 'practice', now());
insert into launch_waitlist (email) values ('u10@gmail.com');
select pg_temp.ok(account_deletions_run(pg_temp.k()) = 0, 'a week to change their mind');
update account_deletions set asked_at = now() - interval '8 days';
select pg_temp.ok(account_deletions_run(pg_temp.k()) = 2, 'then it is deleted');
select pg_temp.ok((select count(*) = 1 from auth.users where id in (pg_temp.u(6), pg_temp.u(10), pg_temp.u(15))), 'and not the teacher');
select pg_temp.ok(not exists (select 1 from attempts where client_id = 'c1') and not exists (select 1 from launch_waitlist where email = 'u10@gmail.com'), 'with its answers and its email');
select pg_temp.ok((select count(*) = 1 from plus_payments where wompi_id = 'GPA.6' and user_id is null), 'the payment stays for the accounts, without a name');
select pg_temp.ok(not has_function_privilege('authenticated', 'public.play_sub(text, uuid, text, text, text, text, timestamptz, text, boolean, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.play_intent_of(uuid, text, text, uuid)', 'execute') and not has_table_privilege('authenticated', 'public.play_intents', 'select'), 'closed to everyone else');
rollback;
select 'google_play_0063: all checks passed';
