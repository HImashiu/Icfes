-- Scenarios for migration 0058 (15 a day, 40 the first day). Run after all migrations on a throwaway database; rolled back.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.sub', coalesce(u::text, ''), true); end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into auth.users (id, email) select pg_temp.u(n), 'u' || n || '@gmail.com' from generate_series(1, 3) n;
insert into practice_usage (user_id, day, questions) values
  (pg_temp.u(2), (now() at time zone 'America/Bogota')::date - 3, 5),
  (pg_temp.u(3), (now() at time zone 'America/Bogota')::date - 3, 0);
set local role authenticated;

select pg_temp.as_user(pg_temp.u(1));
select pg_temp.ok((practice_quota() ->> 'limit')::int = 40 and (practice_quota() ->> 'later')::int = 15, 'first day: 40, then 15');
select pg_temp.ok((take_practice_questions(25) ->> 'granted')::int = 25, 'first day: first run');
select pg_temp.ok((practice_quota() ->> 'remaining')::int = 15, 'the same day keeps its 40');
select pg_temp.ok((take_practice_questions(25) ->> 'granted')::int = 15, 'first day: stops at 40');

select pg_temp.as_user(pg_temp.u(2));
select pg_temp.ok((practice_quota() ->> 'limit')::int = 15 and practice_quota() ->> 'later' is null, 'after: 15');
select pg_temp.ok((take_practice_questions(40) ->> 'granted')::int = 15, 'after: the 16th is not given');

select pg_temp.as_user(pg_temp.u(3));
select pg_temp.ok((practice_quota() ->> 'limit')::int = 40, 'a day that gave no questions was not the first');
do $$ begin perform first_practice_day(pg_temp.u(2)); raise exception 'FAILED: asked about someone else'; exception when insufficient_privilege then null; end $$;
do $$ begin update practice_usage set questions = 0; raise exception 'FAILED: a student reset the count'; exception when insufficient_privilege then null; end $$;
rollback;
\echo free_0058: all checks passed
