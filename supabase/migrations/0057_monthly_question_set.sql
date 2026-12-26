-- 0057 · Each month students see one limited set of questions, the same for everyone (Juan, 2026-12-26: "we will reveal
-- a limited amount of questions per month, to avoid people with multiple accounts trying to gather them").
--
-- A limit per account does not stop someone with many accounts. A shared set does: every account opens the same
-- booklets, so the second account collects nothing the first did not. A new set starts on the 1st (Bogotá time).
--
--   Every student      month_exams (4 here; 0058 leaves 2) complete exams, both sessions: about 240 questions each.
--   Cóndor Plus        plus_month_exams (8): those 4 and 4 more, also the same for every Plus member.
--   Still open too     what a teacher assigned, a live room the student is in, and booklets the account already opened.
--   Teachers           no change: their own limits (0036) stay.
--
-- The set is chosen by itself the first time someone asks in a month: the exams that have rested the longest. To choose
-- by hand, before the month starts:
--   insert into bank_months (month, exam, tier) values ('2027-02-01', 'S11-A', 'all'), ('2027-02-01', 'S11-B', 'plus');
-- A new booklet has to be added to bank_catalog, or students cannot open it.
-- Runs after 0056 (plus_active). Re-runnable.

insert into public.app_limits (key, value) values ('month_exams', 4), ('plus_month_exams', 8) on conflict (key) do nothing;

create table if not exists public.bank_catalog (
  slug      text primary key,
  exam      text not null,
  questions int not null default 0
);
create table if not exists public.bank_months (
  month date not null check (extract(day from month) = 1),
  exam  text not null,
  tier  text not null check (tier in ('all', 'plus')),
  primary key (month, exam)
);
alter table public.bank_catalog enable row level security;
alter table public.bank_months enable row level security;
revoke all on public.bank_catalog, public.bank_months from anon, authenticated;

-- An exam is its two sessions. Six loose booklets are paired so every exam here has two.
insert into public.bank_catalog (slug, exam, questions) values
  ('ICFES-2014', 'ICFES-2014-2018', 121), ('ICFES-2015-2018', 'ICFES-2014-2018', 47), ('ICFES-2018-1_1ra', 'ICFES-2018-1', 120),
  ('ICFES-2018-1_2da', 'ICFES-2018-1', 124), ('ICFES-2018-2_2da', 'S11-L', 134), ('ICFES-2019-1_1ra', 'ICFES-2019-1', 103),
  ('ICFES-2019-1_2da', 'ICFES-2019-1', 112), ('ICFES-2020-1B_1ra', 'ICFES-2020-1B', 106), ('ICFES-2020-1B_2da', 'ICFES-2020-1B', 115),
  ('ICFES-2020-2A', 'ICFES-2020-2021', 164), ('ICFES-2021-1-LC', 'ICFES-2020-2021', 59), ('S11-A_1ra', 'S11-A', 120),
  ('S11-A_2da', 'S11-A', 124), ('S11-B_1ra', 'S11-B', 120), ('S11-B_2da', 'S11-B', 134),
  ('S11-C_1ra', 'S11-C', 120), ('S11-C_2da', 'S11-C', 134), ('S11-C16_1ra', 'S11-C16', 121),
  ('S11-C16_2da', 'S11-C16', 114), ('S11-D_1ra', 'S11-D', 113), ('S11-D_2da', 'S11-D', 122),
  ('S11-E_1ra', 'S11-E', 120), ('S11-E_2da', 'S11-E', 134), ('S11-F_1ra', 'S11-F', 120),
  ('S11-F_2da', 'S11-F', 134), ('S11-G_1ra', 'S11-G', 113), ('S11-G_2da', 'S11-G', 122),
  ('S11-G1_1ra', 'S11-G1', 120), ('S11-G1_2da', 'S11-G1', 129), ('S11-H_1ra', 'S11-H', 113),
  ('S11-H_2da', 'S11-H', 122), ('S11-I_1ra', 'S11-I', 120), ('S11-I_2da', 'S11-I', 124),
  ('S11-J_1ra', 'S11-J', 120), ('S11-J_2da', 'S11-J', 124), ('S11-K1_1ra', 'S11-K1', 120),
  ('S11-K1_2da', 'S11-K1', 134), ('S11-L_1ra', 'S11-L', 119), ('S11-M_1ra', 'S11-M', 120),
  ('S11-M_2da', 'S11-M', 134), ('S11-N_1ra', 'S11-N', 120), ('S11-N_2da', 'S11-N', 134),
  ('S11-O_1ra', 'S11-O', 120), ('S11-O_2da', 'S11-O', 119), ('S11-P_1ra', 'S11-P', 120),
  ('S11-P_2da', 'S11-P', 134)
on conflict (slug) do update set exam = excluded.exam, questions = excluded.questions;

create or replace function public.bank_this_month()
returns date language sql stable set search_path = public as $$
  select date_trunc('month', now() at time zone 'America/Bogota')::date;
$$;

-- Fills the month's set if it has none yet, or only part of it.
create or replace function public.bank_month_fill(p_month date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_all int := greatest(coalesce((select value from app_limits where key = 'month_exams'), 4), 1);
  v_total int := greatest(coalesce((select value from app_limits where key = 'plus_month_exams'), 8), v_all);
  v_has_all int; v_has int;
begin
  if exists (select 1 from bank_months where month = p_month and tier = 'all')
     and exists (select 1 from bank_months where month = p_month and tier = 'plus') then return; end if;
  perform pg_advisory_xact_lock(hashtext('bank_month_fill'));
  select count(*) filter (where tier = 'all'), count(*) into v_has_all, v_has from bank_months where month = p_month;
  if v_has_all = 0 or v_has = v_has_all then
    insert into bank_months (month, exam, tier)
    select p_month, x.exam, case when x.n <= v_all - v_has_all then 'all' else 'plus' end
      from (select c.exam, row_number() over (order by max(m.month) nulls first, md5(c.exam || 'condor')) as n
              from (select distinct exam from bank_catalog) c
              left join bank_months m on m.exam = c.exam and m.month < p_month
             where not exists (select 1 from bank_months h where h.month = p_month and h.exam = c.exam)
             group by c.exam) x
     where x.n <= v_total - v_has
       and (v_has_all = 0 or x.n > v_all - v_has_all)
    on conflict do nothing;
  end if;
end $$;

-- May this student open this booklet now?
create or replace function public.bank_month_allows(p_uid uuid, p_slug text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_month date := bank_this_month();
begin
  perform bank_month_fill(v_month);
  return exists (select 1 from bank_months m join bank_catalog c on c.exam = m.exam
                  where m.month = v_month and c.slug = p_slug and (m.tier = 'all' or plus_active(p_uid)))
      or exists (select 1 from exam_downloads d where d.user_id = p_uid and d.slug = p_slug)
      or exists (select 1 from assignments a join course_members cm on cm.course_id = a.course_id
                  where a.exam_slug = p_slug and cm.profile_id = p_uid and a.status <> 'draft'
                    and (a.assignee_id is null or a.assignee_id = p_uid))
      or exists (select 1 from attempts t join assignments a on a.id = t.assignment_id
                  where t.profile_id = p_uid and a.exam_slug = p_slug)
      or exists (select 1 from live_players lp join live_sessions s on s.id = lp.session_id
                  where lp.player_id = p_uid and s.exam_slug = p_slug);
end $$;

create or replace function public.bank_open(p_slug text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'America/Bogota')::date;
  v_slug text := left(coalesce(p_slug, ''), 80);
  v_acc record;
  v_seen_today boolean;
  v_seen_week boolean;
  v_today int; v_week int; v_files int; v_school_total int;
  lim_day int; lim_week int;
  lim_files int := coalesce((select value from app_limits where key = 'files_per_day'), 400);
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'not_signed_in'; end if;
  if v_slug !~ '^[A-Za-z0-9_-]+$' then raise exception 'bad_slug'; end if;
  select * into v_acc from bank_account(v_uid);
  if v_acc.blocked then return bank_hit(v_uid, v_slug, 'access_blocked'); end if;
  if v_acc.kind = 'student' and not bank_month_allows(v_uid, v_slug) then return bank_hit(v_uid, v_slug, 'month_set'); end if;

  -- Serialize the same account's calls, so two booklets opened at once can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtext('bank_open:' || v_uid::text));

  select count(*), coalesce(sum(files), 0), bool_or(slug = v_slug) into v_today, v_files, v_seen_today
    from exam_downloads where user_id = v_uid and day = v_day;
  v_seen_today := coalesce(v_seen_today, false);
  if v_files >= lim_files then return bank_hit(v_uid, v_slug, 'files_limit'); end if;

  if not v_seen_today and not bank_has_reason(v_uid, v_acc.kind, v_acc.school_id, v_slug) then
    if v_acc.kind = 'student' then
      lim_day := coalesce((select value from app_limits where key = 'student_booklets_per_day'), 6);
      if v_acc.created_at > now() - interval '24 hours' then
        lim_day := least(lim_day, coalesce((select value from app_limits where key = 'new_account_booklets_per_day'), 3));
      end if;
      lim_week := coalesce((select value from app_limits where key = 'student_booklets_per_week'), 14);
    elsif v_acc.kind = 'trial_staff' then
      lim_day := coalesce((select value from app_limits where key = 'trial_staff_booklets_per_day'), 8);
      lim_week := coalesce((select value from app_limits where key = 'staff_booklets_per_week'), 26);
    else
      lim_day := coalesce((select value from app_limits where key = 'staff_booklets_per_day'), 12);
      lim_week := coalesce((select value from app_limits where key = 'staff_booklets_per_week'), 26);
    end if;
    -- Only booklets opened without a reason count (activity booklets opened today never use up the day).
    select count(*) into v_today from exam_downloads
     where user_id = v_uid and day = v_day and not bank_has_reason(v_uid, v_acc.kind, v_acc.school_id, slug);
    if v_today >= lim_day then return bank_hit(v_uid, v_slug, 'day_limit'); end if;

    select count(distinct slug), coalesce(bool_or(slug = v_slug), false) into v_week, v_seen_week
      from exam_downloads where user_id = v_uid and day > v_day - 7
       and not bank_has_reason(v_uid, v_acc.kind, v_acc.school_id, slug);
    if not v_seen_week and v_week >= lim_week then return bank_hit(v_uid, v_slug, 'week_limit'); end if;
  end if;

  if not v_seen_today then
    -- A school on trial: all its teachers together open at most N different booklets for the whole trial.
    if v_acc.kind = 'trial_staff' then
      perform pg_advisory_xact_lock(hashtext('bank_school:' || v_acc.school_id::text));
      if not exists (
        select 1 from exam_downloads d join profiles p on p.id = d.user_id
         where p.school_id = v_acc.school_id and p.role in ('teacher', 'school_admin') and d.slug = v_slug
      ) then
        select count(distinct d.slug) into v_school_total
          from exam_downloads d join profiles p on p.id = d.user_id
         where p.school_id = v_acc.school_id and p.role in ('teacher', 'school_admin');
        if v_school_total >= coalesce((select value from app_limits where key = 'trial_school_booklets_total'), 14) then
          return bank_hit(v_uid, v_slug, 'trial_limit');
        end if;
      end if;
    end if;
  end if;

  insert into exam_downloads (user_id, day, slug) values (v_uid, v_day, v_slug)
    on conflict (user_id, day, slug) do update set files = exam_downloads.files + 1, last_at = now();
  return 'ok';
end $$;
revoke all on function public.bank_open(text) from public, anon;
grant execute on function public.bank_open(text) to authenticated;

-- What the app offers a student this month. all = no monthly set for this account (teachers).
--   shared: the set everyone has; slugs: what this account may open for free practice; plus_more: what Plus would add.
create or replace function public.bank_month()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_month date := bank_this_month();
  v_plus boolean;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'not_signed_in'; end if;
  if (select kind from bank_account(v_uid)) <> 'student' then return json_build_object('all', true); end if;
  perform bank_month_fill(v_month);
  v_plus := plus_active(v_uid);
  return (
    with s as (select c.slug, c.questions, m.tier from bank_months m join bank_catalog c on c.exam = m.exam where m.month = v_month)
    select json_build_object('all', false, 'plus', v_plus, 'month', v_month, 'next', (v_month + interval '1 month')::date,
      'questions', coalesce(sum(questions) filter (where tier = 'all' or v_plus), 0),
      'plus_more', coalesce(sum(questions) filter (where tier = 'plus'), 0),
      'shared', coalesce(json_agg(slug order by slug) filter (where tier = 'all'), '[]'::json),
      'slugs', coalesce((select json_agg(slug order by slug) from (
         select slug from s x where x.tier = 'all' or v_plus
         union select d.slug from exam_downloads d where d.user_id = v_uid) y), '[]'::json))
      from s);
end $$;

revoke all on function public.bank_this_month() from public, anon, authenticated;
revoke all on function public.bank_month_fill(date) from public, anon, authenticated;
revoke all on function public.bank_month_allows(uuid, text) from public, anon, authenticated;
revoke all on function public.bank_month() from public, anon;
grant execute on function public.bank_month() to authenticated;

notify pgrst, 'reload schema';
