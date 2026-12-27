-- Scenarios for migration 0060 (limits for Plus): someone who pays, and someone with many accounts, trying to take the
-- whole bank. Run after all migrations on a throwaway database; rolled back at the end.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.sub', coalesce(u::text, ''), true); end $$;
create or replace function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into auth.users (id, email) select pg_temp.u(n), 'u' || n || '@gmail.com' from generate_series(1, 9) n;
insert into profiles (id, role, full_name, email) select pg_temp.u(n), 'student', 'P' || n, 'u' || n || '@gmail.com' from generate_series(1, 9) n on conflict (id) do nothing;
insert into practice_usage (user_id, day, questions) select pg_temp.u(n), current_date - 9, 1 from generate_series(1, 9) n;
update app_limits set value = 999 where key in ('student_booklets_per_day', 'student_booklets_per_week', 'new_account_booklets_per_day');
update growth_secrets set value = 'tok' where key = 'pay_worker';
create temp table cat as select slug, exam from bank_catalog; grant select on cat to authenticated;

-- Paid (1), on trial (2, 3), free (4), given by an admin (5)
insert into plus_members (user_id, until) values (pg_temp.u(1), now() + interval '30 days');
insert into plus_payments (reference, user_id, env, kind, amount_cents, status, covers_from, covers_until) values ('x', pg_temp.u(1), 'test', 'once', 1990000, 'approved', now(), now() + interval '30 days');
insert into plus_members (user_id, until, given_by) values (pg_temp.u(5), now() + interval '30 days', pg_temp.u(9));
select pay_try('tok', pg_temp.u(2), 'test', 7, 'fingerprint-aaaaaaaa', 1990000, 'a@b.co', '{}', 1, 'CARD'), pay_try('tok', pg_temp.u(3), 'test', 7, 'fingerprint-bbbbbbbb', 1990000, 'a@b.co', '{}', 2, 'CARD');
create or replace function pg_temp.opens(n int) returns int language plpgsql as $$
declare c int; begin
  perform pg_temp.as_user(pg_temp.u(n));
  select count(*) into c from cat where bank_open(slug) = 'ok';
  return c;
end $$;
set local role authenticated;
select pg_temp.ok(pg_temp.opens(1) = 10, 'paid: 5 exams');
select pg_temp.ok(pg_temp.opens(2) = 6 and pg_temp.opens(3) = 6, 'on trial: 3 exams');
select pg_temp.ok(pg_temp.opens(4) = 4, 'free: 2 exams');
select pg_temp.ok(pg_temp.opens(5) = 10, 'given by the team: 5 exams');
select pg_temp.as_user(pg_temp.u(2));
select pg_temp.ok((practice_quota() ->> 'limit')::int = 100 and json_array_length(bank_month() -> 'slugs') = 6 and (bank_month() ->> 'plus')::boolean, 'the trial says what it opens');
select pg_temp.ok((bank_month() ->> 'questions')::int < (select (bank_month() ->> 'questions')::int + (bank_month() ->> 'plus_more')::int), 'and counts it');
reset role;
select pg_temp.ok((select count(distinct slug) from exam_downloads where user_id in (pg_temp.u(2), pg_temp.u(3))) = 6, 'two trials together get no more than one');
do $$ begin perform set_config('role', 'authenticated', true); perform bank_month_exams(pg_temp.u(1), current_date); raise exception 'FAILED: a student listed the set'; exception when insufficient_privilege then null; end $$;
reset role;

-- Two years of months, all of them collected: never more than 15 of the 23 exams
do $$ declare m date := bank_this_month(); n int; q int; begin
  for i in 1..24 loop
    perform bank_month_fill((m + make_interval(months => i))::date);
    select count(*) into n from bank_months where month = (m + make_interval(months => i))::date;
    if n <> 5 then raise exception 'FAILED: % exams in month %', n, i; end if;
    if exists (select 1 from bank_months a join bank_months b using (exam) where a.month = (m + make_interval(months => i))::date and b.month = (m + make_interval(months => i - 1))::date) then raise exception 'FAILED: repeated two months in a row'; end if;
  end loop;
  select count(distinct exam) into n from bank_months;
  if n <> 15 then raise exception 'FAILED: % exams went out', n; end if;
  select sum(questions) into q from bank_catalog where exam not in (select exam from bank_months);
  raise notice 'kept back: % questions', q;
  if (select count(distinct exam) from bank_months where tier = 'all') < 8 then raise exception 'FAILED: the free set hardly changes'; end if;
end $$;
rollback;
\echo plus_limits_0060: all checks passed
