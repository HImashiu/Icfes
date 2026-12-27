-- Scenarios for migration 0062 (half an exam for free, once). Run after all migrations on a throwaway database.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.sub', coalesce(u::text, ''), true); end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into auth.users (id, email) select pg_temp.u(n), 'u' || n || '@gmail.com' from generate_series(1, 6) n;
insert into profiles (id, role, full_name, email) select pg_temp.u(n), case n when 5 then 'teacher' else 'student' end, 'P' || n, 'u' || n || '@gmail.com' from generate_series(1, 6) n
  on conflict (id) do update set role = excluded.role;
insert into plus_members (user_id, until) values (pg_temp.u(2), now() + interval '30 days');
-- 3 had a free monthly exam before this migration; 4 arrived with a friend's link.
insert into simulacro_uses (user_id, exam, kind, started_at) values (pg_temp.u(3), 'S11-A', 'month', now() - interval '90 days');
insert into referral_codes (code, user_id) values ('amigo-x1', pg_temp.u(6));
insert into referrals (user_id, code) values (pg_temp.u(4), 'amigo-x1');
set local role authenticated;

select pg_temp.as_user(pg_temp.u(1));
select pg_temp.ok((simulacro_quota() ->> 'half')::boolean and (simulacro_quota() ->> 'remaining')::int = 0, 'free: half an exam, no full one');
select pg_temp.ok(take_simulacro('S11-A_1ra') ->> 'how' = 'half', 'free: the first session');
select pg_temp.ok(take_simulacro('S11-A_1ra') ->> 'how' = 'again', 'the same session opens again');
select pg_temp.ok(simulacro_quota() ->> 'open' = '["S11-A_1ra"]', 'and the app knows which one');
select pg_temp.ok(not (take_simulacro('S11-A_2da') ->> 'granted')::boolean, 'not the other half');
select pg_temp.ok(not (take_simulacro('S11-B_1ra') ->> 'granted')::boolean and not (simulacro_quota() ->> 'half')::boolean, 'nor another exam');
reset role; update simulacro_uses set started_at = now() - interval '400 days' where user_id = pg_temp.u(1); set local role authenticated;
select pg_temp.ok(not (take_simulacro('S11-A_1ra') ->> 'granted')::boolean, 'once in a lifetime: not next month, nor next year');

select pg_temp.as_user(pg_temp.u(2));
select pg_temp.ok((simulacro_quota() ->> 'remaining')::int = 5 and not (simulacro_quota() ->> 'half')::boolean, 'Plus: 5 full exams');
select pg_temp.ok(take_simulacro('S11-A_1ra') ->> 'how' = 'plus' and take_simulacro('S11-A_2da') ->> 'how' = 'again', 'Plus: both sessions are one exam');
select pg_temp.ok(simulacro_quota() ->> 'open' = '["S11-A"]', 'both open again');
select pg_temp.ok((select bool_and((take_simulacro('S11-' || x || '_1ra') ->> 'granted')::boolean) from unnest(array['B', 'C', 'D', 'E']) x), 'up to 5');
select pg_temp.ok(not (select granted from (select (j ->> 'granted')::boolean and j ->> 'how' = 'plus' as granted from (select take_simulacro('S11-F_1ra') j) q) r), 'the sixth is not from Plus');

select pg_temp.as_user(pg_temp.u(3));
select pg_temp.ok(not (take_simulacro('S11-B_1ra') ->> 'granted')::boolean, 'who had the free monthly exam already used it');

select pg_temp.as_user(pg_temp.u(4));
select pg_temp.ok(take_simulacro('S11-A_1ra') ->> 'how' = 'extra' and take_simulacro('S11-A_2da') ->> 'how' = 'again', 'a friend''s gift is a full exam');
select pg_temp.ok(take_simulacro('S11-B_1ra') ->> 'how' = 'half', 'and the free half is still there');

select pg_temp.as_user(pg_temp.u(5));
select pg_temp.ok(take_simulacro('S11-A_1ra') ->> 'how' = 'pass', 'teachers: no limit');
reset role;
do $$ begin perform set_config('role', 'authenticated', true); perform sim_state(pg_temp.u(1)); raise exception 'FAILED: a student read another state'; exception when insufficient_privilege then null; end $$;
rollback;
\echo 'half exam: all checks passed'
