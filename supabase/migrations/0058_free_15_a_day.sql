-- 0058 · A smaller free version (Juan, 2026-12-26: "Limita mas la version gratis", after a look at the market).
--
--   First day of practice   40 questions (first_day_questions), so a new student finishes a real session.
--   Every day after         15 (questions_per_day, was 40).
--   A month                 2 complete exams, about 475 questions (month_exams in 0057): 15 a day lasts the month.
--   Cóndor Plus             400 a day and 8 exams a month, as before.
--   Invitations             1 friend 60 -> 30 a day, 3 friends 100 -> 50, the invited friend's first week +40 -> +15.
--
-- Teachers' assignments, reviewing mistakes and the month's full simulacro still don't use the daily allowance.
-- Only touches numbers still at their old values, so a number changed by hand is kept. Re-runnable.
insert into public.app_limits (key, value) values ('first_day_questions', 40), ('ref_welcome_bonus', 15) on conflict (key) do nothing;
update public.app_limits l set value = n.new
  from (values ('questions_per_day', 40, 15), ('ref_l1_questions', 60, 30), ('ref_l2_questions', 100, 50), ('ref_welcome_bonus', 40, 15),
               ('month_exams', 4, 2)) as n (key, old, new)
 where l.key = n.key and l.value = n.old;

-- True until the day after someone's first practice.
create or replace function public.first_practice_day(p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from practice_usage where user_id = p_uid and questions > 0 and day < (now() at time zone 'America/Bogota')::date);
$$;
revoke all on function public.first_practice_day(uuid) from public, anon, authenticated;

create or replace function public.ref_day_limit(p_uid uuid, out o_limit int, out o_bonus int, out o_pass boolean)
language plpgsql security definer set search_path = public as $$
declare v json := ref_reward(p_uid);
begin
  o_pass := (v ->> 'pass_until') is not null;
  o_bonus := (v ->> 'bonus')::int + ref_teacher_bonus(p_uid);
  o_limit := case when o_pass then ref_limit('ref_pass_cap', 400) else ref_limit('questions_per_day', 15) + o_bonus end;
  if first_practice_day(p_uid) then o_limit := greatest(o_limit, ref_limit('first_day_questions', 40)); end if;
  if plus_active(p_uid) then o_limit := greatest(o_limit, ref_limit('plus_questions', 400)); end if;
end $$;
revoke all on function public.ref_day_limit(uuid) from public, anon, authenticated;

-- `later`: what the student gets from tomorrow when today is their first day, else null.
create or replace function public.practice_quota()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'America/Bogota')::date;
  v_l record;
  v_used int;
  v_later int;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'not_signed_in'; end if;
  select * into v_l from ref_day_limit(v_uid);
  select coalesce((select questions from practice_usage where user_id = v_uid and day = v_day), 0) into v_used;
  if not v_l.o_pass and first_practice_day(v_uid) and not plus_active(v_uid) then
    v_later := nullif(ref_limit('questions_per_day', 15) + v_l.o_bonus, v_l.o_limit);
  end if;
  return json_build_object('used', v_used, 'limit', v_l.o_limit, 'remaining', greatest(v_l.o_limit - v_used, 0),
                           'bonus', v_l.o_bonus, 'pass', v_l.o_pass, 'plus', plus_active(v_uid), 'later', v_later);
end $$;
revoke all on function public.practice_quota() from public, anon;
grant execute on function public.practice_quota() to authenticated;

notify pgrst, 'reload schema';
