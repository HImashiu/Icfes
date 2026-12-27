-- Scenarios for migration 0061 (the guarantee of Ruta 300+). Run after all migrations on a throwaway database; rolled back.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$ begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into auth.users (id, email) select pg_temp.u(n), 'u' || n || '@gmail.com' from generate_series(1, 5) n;
insert into profiles (id, full_name, email) select pg_temp.u(n), 'Persona' || n, 'u' || n || '@gmail.com' from generate_series(1, 5) n on conflict (id) do nothing;
insert into app_admins (user_id) values (pg_temp.u(5));
update growth_secrets set value = 'tok' where key = 'pay_worker';
insert into plus_payments (id, reference, user_id, env, kind, plan, gives_days, meta, amount_cents, status, covers_from, covers_until)
select pg_temp.u(100 + n), 'r' || n, pg_temp.u(n), 'test', 'once', 'ruta', 84, '{"target":350}', 4990000, case n when 3 then 'voided' else 'approved' end, now() - interval '30 days', now() + interval '54 days' from generate_series(1, 3) n;
-- q answers of an attempt, from question a on
create or replace function pg_temp.did(p_user int, p_att text, p_slug text, p_from int, p_n int, p_mode text, p_days int) returns void language sql as $$
  insert into answer_log (user_id, attempt_id, exam_slug, qkey, mode, answer, answered_at) select pg_temp.u(p_user), p_att, p_slug, k::text, p_mode, 'A', now() - make_interval(days => p_days) + make_interval(secs => k) from generate_series(p_from, p_from + p_n - 1) k $$;
select pg_temp.did(1, 'old', 'S11-A_1ra', 1, 50, 'practice', 40);   -- before the route
select pg_temp.did(1, 'w1', 'S11-B_1ra', 1, 125, 'practice', 29);    -- week 1
select pg_temp.did(1, 'w1b', 'S11-B_1ra', 1, 60, 'practice', 28);    -- the same questions again are not new ones
select pg_temp.did(1, 't1', 'S11-A_1ra', 1, 120, 'timed', 20);       -- 50 of 120 seen: counts
select pg_temp.did(1, 't2', 'S11-A_2da', 1, 130, 'timed', 19);
select pg_temp.did(1, 't3', 'S11-B_1ra', 1, 120, 'timed', 15);       -- all seen: does not
select pg_temp.did(1, 't4', 'S11-C_1ra', 1, 60, 'timed', 14);        -- not a whole session
select pg_temp.did(1, 'p1', 'S11-D_1ra', 1, 120, 'practice', 13);    -- without the clock

set local role authenticated;
do $$ begin perform pay_ruta('tok', pg_temp.u(1), 'test'); raise exception 'FAILED: an account called the worker''s function'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from plus_guarantees; raise exception 'FAILED: an account read guarantees'; exception when insufficient_privilege then null; end $$;
reset role; set local role anon;
do $$ begin perform pay_ruta('x', pg_temp.u(1), 'test'); raise exception 'FAILED: without the token'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; end $$;
do $$ begin perform admin_guarantees(); raise exception 'FAILED: a visitor read the list'; exception when insufficient_privilege then null; end $$;
select pg_temp.ok((pay_state('tok', pg_temp.u(1), 'test') ->> 'ruta')::boolean, 'a route to look at');
select pg_temp.ok(not (pay_state('tok', pg_temp.u(3), 'test') ->> 'ruta')::boolean, 'a refunded one has none');
select pg_temp.ok(pay_ruta('tok', pg_temp.u(3), 'test') is null and pay_ruta('tok', pg_temp.u(1), 'prod') is null, 'refunded, or the other money');
select pg_temp.ok(json_array_length(pay_ruta('tok', pg_temp.u(1), 'test') -> 'weeks') = 12 and (pay_ruta('tok', pg_temp.u(1), 'test') -> 'weeks' ->> 0)::int = 125, 'the first week: 125 different questions');
select pg_temp.ok((select string_agg(r ->> 'slug', ',') from json_array_elements(pay_ruta('tok', pg_temp.u(1), 'test') -> 'runs') r) = 'S11-A_1ra,S11-A_2da', 'only whole timed sessions with new questions');
select pg_temp.ok((select count(*) from json_array_elements(pay_ruta('tok', pg_temp.u(1), 'test') -> 'runs') r, jsonb_object_keys((r ->> 'answers')::jsonb)) = 250, 'with their answers');

do $$ begin perform pay_claim('tok', pg_temp.u(2), 'test', pg_temp.u(101), 280, 'time', 'a@b.co', '{}'); raise exception 'FAILED: someone else''s route'; exception when raise_exception then if sqlerrm <> 'no_ruta' then raise; end if; end $$;
select pay_claim('tok', pg_temp.u(1), 'test', pg_temp.u(101), 280, 'time', 'a@b.co', '{}');
select pay_claim('tok', pg_temp.u(2), 'test', pg_temp.u(102), 290, 'refund', 'a@b.co', '{}');
do $$ begin perform pay_claim('tok', pg_temp.u(1), 'test', pg_temp.u(101), 280, 'refund', 'a@b.co', '{}'); raise exception 'FAILED: twice'; exception when raise_exception then if sqlerrm <> 'already_claimed' then raise; end if; end $$;
select pg_temp.ok(pay_ruta('tok', pg_temp.u(1), 'test') -> 'claim' ->> 'status' = 'pending', 'they see it');

reset role; select set_config('request.jwt.sub', pg_temp.u(1)::text, true); set local role authenticated;
do $$ begin perform admin_guarantees(); raise exception 'FAILED: a student read the list'; exception when raise_exception then if sqlerrm <> 'not_admin' then raise; end if; end $$;
do $$ begin perform admin_guarantee_decide(null, 'approve'); raise exception 'FAILED: a student approved'; exception when raise_exception then if sqlerrm <> 'not_admin' then raise; end if; end $$;
reset role; select set_config('request.jwt.sub', pg_temp.u(5)::text, true); create temp table g on commit drop as select id, choice from plus_guarantees; grant select on g to authenticated; set local role authenticated;
select pg_temp.ok(json_array_length(admin_guarantees()) = 2, 'the team sees both');
do $$ begin perform admin_guarantee_decide((select id from g where choice = 'time'), 'deny'); raise exception 'FAILED: no reason'; exception when raise_exception then if sqlerrm <> 'needs_note' then raise; end if; end $$;
do $$ begin perform admin_guarantee_decide((select id from g where choice = 'refund'), 'paid'); raise exception 'FAILED: paid before approved'; exception when raise_exception then if sqlerrm <> 'bad_step' then raise; end if; end $$;
select pg_temp.ok(admin_guarantee_decide((select id from g where choice = 'time'), 'approve') = 'approved', 'time');
do $$ begin perform admin_guarantee_decide((select id from g where choice = 'time'), 'approve'); raise exception 'FAILED: six months twice'; exception when raise_exception then if sqlerrm <> 'bad_step' then raise; end if; end $$;
select pg_temp.ok(admin_guarantee_decide((select id from g where choice = 'refund'), 'approve') = 'approved', 'money');
select pg_temp.ok(admin_guarantee_decide((select id from g where choice = 'refund'), 'paid') = 'paid', 'sent');
reset role;
select pg_temp.ok((select until from plus_members where user_id = pg_temp.u(1)) = now() + interval '6 months', 'six months, once');
select pg_temp.ok(not exists (select 1 from plus_members where user_id = pg_temp.u(2)), 'money gives no time');
rollback;
\echo ruta_guarantee_0061: all checks passed
