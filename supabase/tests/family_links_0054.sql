-- Scenarios for migration 0054. Run after all migrations on a throwaway database where pgcrypto lives in `extensions`,
-- as on Supabase. Every check raises an exception when it fails; everything is rolled back at the end.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.sub', coalesce(u::text, ''), true); end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
-- 1 student without a school, 2 student at the school, 3 its admin
insert into schools (id, name, domains) values (pg_temp.u(99), 'Colegio de prueba', array['prueba.edu.co']);
insert into auth.users (id, email) select pg_temp.u(n), 'f' || n || '@gmail.com' from generate_series(1, 3) n;
insert into profiles (id, school_id, role, full_name, email)
select pg_temp.u(n), case when n > 1 then pg_temp.u(99) end, case when n = 3 then 'school_admin' else 'student' end, 'Persona ' || n, 'f' || n || '@gmail.com' from generate_series(1, 3) n
on conflict (id) do update set school_id = excluded.school_id, role = excluded.role;
insert into school_consents (school_id, kind, version, granted_by) values (pg_temp.u(99), 'guardian_authorization', 'v1', pg_temp.u(3));
create temp table k (n int, t text); grant all on k to anon, authenticated;

set local role authenticated;
select pg_temp.as_user(pg_temp.u(1)); insert into k select 1, create_my_family_report('{"student":"Uno"}');
select pg_temp.as_user(pg_temp.u(2)); insert into k select 2, create_my_family_report('{"student":"Dos"}');
select pg_temp.as_user(pg_temp.u(3)); insert into k select 3, create_family_report(pg_temp.u(2), '{"student":"Dos"}');
insert into k select 4, regenerate_teacher_code();
select pg_temp.ok((select t from k where n = 4) ~ '^[0-9a-f]{10}$', 'new teacher code');
select pg_temp.ok(not exists (select 1 from family_reports where profile_id = pg_temp.u(1)), 'the school does not see the independent student''s link');
select pg_temp.as_user(pg_temp.u(1));
select pg_temp.ok((select count(*) from family_reports) = 0, 'a student cannot list links');

reset role; set local role anon; select pg_temp.as_user(null);
select pg_temp.ok(family_report((select t from k where n = 1)) ->> 'student' = 'Uno', 'link without a school opens');
select pg_temp.ok(family_report((select t from k where n = 1)) ->> 'school' is null, 'and names no school');
select pg_temp.ok(family_report((select t from k where n = 3)) ->> 'school' = 'Colegio de prueba', 'school link names the school');
select pg_temp.ok(family_report('nope') is null, 'a wrong token opens nothing');
rollback;
