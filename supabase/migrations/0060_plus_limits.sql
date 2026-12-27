-- 0060 · Limits for Cóndor Plus too (Juan, 2026-12-26: "add limits to the plus plan since we dont want someone to rob all
-- questions"). The bank is 23 exams, 5.516 questions. With 8 exams a month, one Plus account saw all of it in 3 months.
--
--   A day      100 questions (plus_questions, was 400): more than three hours of practice.
--   A month    5 exams, about 1.200 questions (plus_month_exams, was 8): the 2 of everyone and 3 more.
--   A year     only 15 of the 23 exams go around (year_exams). They come back in turns; the other 8 are never shown to
--              students, whatever they pay and however many accounts they open. To bring one out: raise year_exams, or
--              write it in bank_months by hand.
--   Free days  1 of the 3 extra exams (trial_exams), so a week of trials does not take the month.
--
-- Booklets a student may open: still 6 a day and 14 a week (0036). Only touches numbers still at their old values.
-- Runs after 0059. Re-runnable.
insert into public.app_limits (key, value) values ('year_exams', 15), ('trial_exams', 1) on conflict (key) do nothing;
update public.app_limits l set value = n.new
  from (values ('plus_questions', 400, 100), ('plus_month_exams', 8, 5)) as n (key, old, new)
 where l.key = n.key and l.value = n.old;

create or replace function public.bank_month_fill(p_month date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_all int := greatest(coalesce((select value from app_limits where key = 'month_exams'), 2), 1);
  v_total int := greatest(coalesce((select value from app_limits where key = 'plus_month_exams'), 5), v_all);
  v_year int := greatest(coalesce((select value from app_limits where key = 'year_exams'), 15), v_total);
  v_has_all int; v_has int; v_out int;
begin
  if exists (select 1 from bank_months where month = p_month and tier = 'all')
     and exists (select 1 from bank_months where month = p_month and tier = 'plus') then return; end if;
  perform pg_advisory_xact_lock(hashtext('bank_month_fill'));
  select count(*) filter (where tier = 'all'), count(*) into v_has_all, v_has from bank_months where month = p_month;
  if v_has_all = 0 or v_has = v_has_all then
    -- The month is part of the order, so the ones everybody gets are not the same ones each time around.
    -- The exams that went around in the last twelve months. A new one joins them only while there is room.
    select count(distinct exam) into v_out from bank_months where month > p_month - interval '12 months' and month <= p_month;
    insert into bank_months (month, exam, tier)
    select p_month, y.exam, case when v_has_all = 0 and y.n <= v_all then 'all' else 'plus' end
      from (select x.exam, row_number() over (order by x.last nulls first, md5(x.exam || p_month::text)) as n
              from (select c.exam, c.last, row_number() over (partition by c.last is null order by md5(c.exam || 'condor')) as fresh
                      from (select b.exam, (select max(m.month) from bank_months m where m.exam = b.exam and m.month < p_month and m.month > p_month - interval '12 months') as last
                              from (select distinct exam from bank_catalog) b
                             where not exists (select 1 from bank_months h where h.month = p_month and h.exam = b.exam)) c) x
             where x.last is not null or x.fresh <= v_year - v_out) y
     where y.n <= v_total - v_has
    on conflict do nothing;
  end if;
end $$;
revoke all on function public.bank_month_fill(date) from public, anon, authenticated;

-- Plus only because of the free days: nothing paid, and not in anyone's parche.
create or replace function public.plus_on_trial(p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from plus_trials t where t.user_id = p_uid)
     and not exists (select 1 from plus_payments where user_id = p_uid and status = 'approved')
     and not exists (select 1 from plus_seats where user_id = p_uid and left_at is null)
     and not exists (select 1 from plus_members where user_id = p_uid and given_by is not null);
$$;

-- The exams this student has this month: the shared ones, and with Plus the extra ones (the first ones on trial).
create or replace function public.bank_month_exams(p_uid uuid, p_month date)
returns table (exam text) language sql stable security definer set search_path = public as $$
  select m.exam from (select b.exam, b.tier, row_number() over (partition by b.tier order by md5(b.exam || b.month::text)) as n from bank_months b where b.month = p_month) m
   where m.tier = 'all'
      or (plus_active(p_uid) and (m.n <= coalesce((select value from app_limits where key = 'trial_exams'), 1) or not plus_on_trial(p_uid)));
$$;
revoke all on function public.plus_on_trial(uuid), public.bank_month_exams(uuid, date) from public, anon, authenticated;

create or replace function public.bank_month_allows(p_uid uuid, p_slug text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_month date := bank_this_month();
begin
  perform bank_month_fill(v_month);
  return exists (select 1 from bank_month_exams(p_uid, v_month) m join bank_catalog c on c.exam = m.exam where c.slug = p_slug)
      or exists (select 1 from exam_downloads d where d.user_id = p_uid and d.slug = p_slug)
      or exists (select 1 from assignments a join course_members cm on cm.course_id = a.course_id
                  where a.exam_slug = p_slug and cm.profile_id = p_uid and a.status <> 'draft'
                    and (a.assignee_id is null or a.assignee_id = p_uid))
      or exists (select 1 from attempts t join assignments a on a.id = t.assignment_id
                  where t.profile_id = p_uid and a.exam_slug = p_slug)
      or exists (select 1 from live_players lp join live_sessions s on s.id = lp.session_id
                  where lp.player_id = p_uid and s.exam_slug = p_slug);
end $$;
revoke all on function public.bank_month_allows(uuid, text) from public, anon, authenticated;

create or replace function public.bank_month()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_month date := bank_this_month();
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'not_signed_in'; end if;
  if (select kind from bank_account(v_uid)) <> 'student' then return json_build_object('all', true); end if;
  perform bank_month_fill(v_month);
  return (
    with s as (select c.slug, c.questions, m.tier, exists (select 1 from bank_month_exams(v_uid, v_month) x where x.exam = m.exam) as mine
                 from bank_months m join bank_catalog c on c.exam = m.exam where m.month = v_month)
    select json_build_object('all', false, 'plus', plus_active(v_uid), 'month', v_month, 'next', (v_month + interval '1 month')::date,
      'questions', coalesce(sum(questions) filter (where mine), 0),
      'plus_more', coalesce(sum(questions) filter (where tier = 'plus'), 0),
      'shared', coalesce(json_agg(slug order by slug) filter (where tier = 'all'), '[]'::json),
      'slugs', coalesce((select json_agg(slug order by slug) from (
         select slug from s x where x.mine
         union select d.slug from exam_downloads d where d.user_id = v_uid) y), '[]'::json),
      -- Hasta el examen or Ruta 300+: the app sets the exam's date or the score to aim for, and draws the twelve weeks
      'plan', (select json_build_object('id', plan, 'from', covers_from, 'until', covers_until, 'meta', meta) from plus_payments
                where user_id = v_uid and status = 'approved' and covers_until > now() and plan in ('examen', 'ruta')
                order by covers_from <= now() desc, covers_from limit 1))
      from s);
end $$;
revoke all on function public.bank_month() from public, anon;
grant execute on function public.bank_month() to authenticated;

-- This month was chosen with the old number. While nobody has Plus, its extra exams are chosen again.
do $$ begin
  if not exists (select 1 from plus_members where until > now())
     and (select count(*) from bank_months where month = bank_this_month()) > (select value from app_limits where key = 'plus_month_exams') then
    delete from bank_months where month = bank_this_month() and tier = 'plus';
  end if;
end $$;

notify pgrst, 'reload schema';
