-- Scenarios for migration 0057 (the month's shared set). Run after all migrations on a throwaway database; rolled back.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.sub', coalesce(u::text, ''), true); end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into schools (id, name, domains) values (pg_temp.u(100), 'Colegio de prueba', array['prueba.edu.co']);
insert into auth.users (id, email) select pg_temp.u(n), 'u' || n || '@gmail.com' from generate_series(1, 5) n;
insert into profiles (id, school_id, role, full_name, email, created_at)
select pg_temp.u(n), pg_temp.u(100), case when n = 5 then 'teacher' else 'student' end, 'Persona ' || n, 'u' || n || '@gmail.com', now() - interval '60 days' from generate_series(1, 5) n;
insert into plus_members (user_id, until) values (pg_temp.u(3), now() + interval '1 month');
-- No daily or weekly booklet limit in the way: this file is about the month.
update app_limits set value = 1000 where key in ('student_booklets_per_day', 'student_booklets_per_week', 'staff_booklets_per_day', 'staff_booklets_per_week');
create temp table cat as select * from bank_catalog;
grant select on cat to authenticated;

select pg_temp.ok((select count(*) from cat) = 46 and (select count(distinct exam) from cat) = 23, 'catalog: 46 booklets, 23 exams');
set local role authenticated;
do $$ begin perform 1 from bank_months; raise exception 'FAILED: a student read bank_months'; exception when insufficient_privilege then null; end $$;

-- Two accounts, each trying every booklet, end with the same 4.
create temp table got (who int, slug text);
select pg_temp.as_user(pg_temp.u(1));
insert into got select 1, slug from cat where bank_open(slug) = 'ok';
select pg_temp.as_user(pg_temp.u(2));
insert into got select 2, slug from cat where bank_open(slug) = 'ok';
select pg_temp.ok((select count(*) from got where who = 1) = 4, 'a student opens 4 booklets (2 exams)');
select pg_temp.ok((select count(distinct slug) from got) = 4, 'a second account collects nothing new');
select pg_temp.ok(bank_open((select min(slug) from cat where slug not in (select slug from got))) = 'month_set', 'the rest say month_set');
select pg_temp.ok(bank_open('S99-Z_1ra') = 'month_set', 'an unknown booklet is closed');
select pg_temp.ok(json_array_length(bank_month() -> 'slugs') = 4 and json_array_length(bank_month() -> 'shared') = 4 and (bank_month() ->> 'questions')::int between 350 and 560, 'bank_month: the free set');

select pg_temp.as_user(pg_temp.u(3));
insert into got select 3, slug from cat where bank_open(slug) = 'ok';
select pg_temp.ok((select count(*) from got where who = 3) = 10, 'Plus opens 10 (5 exams, 0060)');
select pg_temp.ok(not exists (select slug from got where who = 1 except select slug from got where who = 3), 'Plus includes the free set');
select pg_temp.ok((bank_month() ->> 'plus')::boolean and json_array_length(bank_month() -> 'slugs') = 10, 'bank_month: Plus');

select pg_temp.as_user(pg_temp.u(5));
select pg_temp.ok((bank_month() ->> 'all')::boolean, 'a teacher has no monthly set');
select pg_temp.ok((select count(*) from cat where bank_open(slug) = 'ok') = 46, 'a teacher opens every booklet');

-- Assigned work outside the set opens for that student only.
reset role;
insert into courses (id, school_id, name, created_by) values (pg_temp.u(200), pg_temp.u(100), '11A', pg_temp.u(5));
insert into course_members (course_id, profile_id, email) values (pg_temp.u(200), pg_temp.u(4), 'u4@gmail.com');
insert into assignments (id, course_id, created_by, kind, title, exam_slug, question_keys, status)
select pg_temp.u(300), pg_temp.u(200), pg_temp.u(5), 'homework', 'Tarea', min(slug), array['1'], 'active' from cat where slug not in (select slug from got);
create temp table task as select exam_slug from assignments where id = pg_temp.u(300); grant select on task to authenticated;
set local role authenticated;
select pg_temp.as_user(pg_temp.u(4));
select pg_temp.ok(bank_open((select exam_slug from task)) = 'ok', 'assigned booklet opens');
select pg_temp.as_user(pg_temp.u(2));
select pg_temp.ok(bank_open((select exam_slug from task)) = 'month_set', 'and stays closed for others');

-- Next months: other exams, no repeats until the 15 of the year have had a turn (0060); what was opened before stays open.
reset role;
do $$ declare m date := bank_this_month(); begin
  for i in 1..2 loop perform bank_month_fill((m + make_interval(months => i))::date); end loop;
  if (select count(*) from bank_months) <> 15 or (select count(distinct exam) from bank_months) <> 15 then raise exception 'FAILED: rotation'; end if;
  if (select count(*) from bank_months where tier = 'all') <> 6 then raise exception 'FAILED: 2 a month for everyone'; end if;
  perform bank_month_fill(m);
  if (select count(*) from bank_months where month = m) <> 5 then raise exception 'FAILED: filling twice'; end if;
end $$;
update bank_months set month = (month - interval '1 month')::date where month = bank_this_month();
update bank_months set month = bank_this_month() where month = (bank_this_month() + interval '1 month')::date;
set local role authenticated;
select pg_temp.as_user(pg_temp.u(1));
select pg_temp.ok((select count(*) from cat where bank_open(slug) = 'ok') = 8, 'next month: 4 new ones, and the 4 already opened stay');
-- A set chosen by hand is respected and completed.
reset role;
insert into bank_months (month, exam, tier) values ('2040-02-01', 'S11-A', 'all');
select bank_month_fill('2040-02-01');
select pg_temp.ok((select count(*) from bank_months where month = '2040-02-01' and tier = 'all') = 1 and (select count(*) from bank_months where month = '2040-02-01' and tier = 'plus') >= 4, 'a hand-picked month keeps its exams');
rollback;
\echo monthly_set_0057: all checks passed
