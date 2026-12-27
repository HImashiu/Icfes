-- Scenarios for migration 0056 (Cóndor Plus). Run after all migrations on a throwaway database; rolled back at the end.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.sub', coalesce(u::text, ''), true); end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into auth.users (id, email) values (pg_temp.u(1), 'Ana@gmail.com'), (pg_temp.u(2), 'beto@gmail.com'), (pg_temp.u(9), 'admin@gmail.com');
insert into app_admins (user_id) values (pg_temp.u(9));
-- Neither is on their first day (0058).
insert into practice_usage (user_id, day, questions) select pg_temp.u(n), (now() at time zone 'America/Bogota')::date - 9, 1 from generate_series(1, 2) n;

set local role authenticated;
select pg_temp.as_user(pg_temp.u(1));
select pg_temp.ok((practice_quota() ->> 'limit')::int = 15 and not (practice_quota() ->> 'plus')::boolean, 'free: 15 a day');
select pg_temp.ok((take_practice_questions(100) ->> 'granted')::int = 15, 'free: the 16th is not given');
do $$ begin perform admin_set_plus('ana@gmail.com', now() + interval '1 year'); raise exception 'FAILED: a student gave herself Plus';
exception when raise_exception then if sqlerrm <> 'not_admin' then raise; end if; end $$;
do $$ begin insert into plus_members (user_id, until) values (pg_temp.u(1), now() + interval '1 year'); raise exception 'FAILED: a student wrote plus_members';
exception when insufficient_privilege then null; end $$;
do $$ begin perform plus_active(pg_temp.u(2)); raise exception 'FAILED: a student asked who has Plus';
exception when insufficient_privilege then null; end $$;

select pg_temp.as_user(pg_temp.u(9));
select pg_temp.ok(admin_set_plus(' ana@gmail.com ', now() + interval '100 days', 'prueba'), 'admin gives Plus');
select pg_temp.ok(not admin_set_plus('nadie@gmail.com', now() + interval '1 day'), 'unknown email');
select pg_temp.as_user(pg_temp.u(1));
select pg_temp.ok((practice_quota() ->> 'limit')::int = 100 and (practice_quota() ->> 'plus')::boolean, 'Plus: 100 a day (0060)');
select pg_temp.ok((take_practice_questions(50) ->> 'granted')::int = 50, 'Plus: keeps going the same day');
select pg_temp.ok((take_practice_questions(1000) ->> 'used')::int = 100, 'Plus: stops at 100');
select pg_temp.as_user(pg_temp.u(2));
select pg_temp.ok((practice_quota() ->> 'limit')::int = 15, 'nobody else changes');
select pg_temp.as_user(pg_temp.u(9));
select pg_temp.ok(admin_set_plus('ana@gmail.com', now() - interval '1 minute'), 'admin ends Plus');
select pg_temp.as_user(pg_temp.u(1));
select pg_temp.ok((practice_quota() ->> 'limit')::int = 15 and (practice_quota() ->> 'remaining')::int = 0, 'ended: 15 again');
rollback;
\echo plus_0056: all checks passed
