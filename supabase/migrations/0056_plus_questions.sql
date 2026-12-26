-- 0056 · Cóndor Plus gives more questions a day (Juan, 2026-12-26: "keep the limit and make the plus plan let the use
-- of more questions"). The free allowance does not change: 40 a day (questions_per_day).
--
-- Plus: app_limits.plus_questions a day (400) until the member's date. Whoever also has more from friends keeps the
-- higher number. Nothing here charges anyone: an admin gives Plus with admin_set_plus until there is a way to pay.
-- Re-runnable.

insert into public.app_limits (key, value) values ('plus_questions', 400) on conflict (key) do nothing;

create table if not exists public.plus_members (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  until      timestamptz not null,
  note       text check (note is null or char_length(note) <= 200),
  given_by   uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.plus_members enable row level security;
revoke all on public.plus_members from anon, authenticated;

create or replace function public.plus_active(p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from plus_members where user_id = p_uid and until > now());
$$;
revoke all on function public.plus_active(uuid) from public, anon, authenticated;

create or replace function public.ref_day_limit(p_uid uuid, out o_limit int, out o_bonus int, out o_pass boolean)
language plpgsql security definer set search_path = public as $$
declare v json := ref_reward(p_uid);
begin
  o_pass := (v ->> 'pass_until') is not null;
  o_bonus := (v ->> 'bonus')::int + ref_teacher_bonus(p_uid);
  o_limit := case when o_pass then ref_limit('ref_pass_cap', 400) else ref_limit('questions_per_day', 40) + o_bonus end;
  if plus_active(p_uid) then o_limit := greatest(o_limit, ref_limit('plus_questions', 400)); end if;
end $$;

revoke all on function public.ref_day_limit(uuid) from public, anon, authenticated;

create or replace function public.practice_quota()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'America/Bogota')::date;
  v_l record;
  v_used int;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'not_signed_in'; end if;
  select * into v_l from ref_day_limit(v_uid);
  select coalesce((select questions from practice_usage where user_id = v_uid and day = v_day), 0) into v_used;
  return json_build_object('used', v_used, 'limit', v_l.o_limit, 'remaining', greatest(v_l.o_limit - v_used, 0),
                           'bonus', v_l.o_bonus, 'pass', v_l.o_pass, 'plus', plus_active(v_uid));
end $$;

create or replace function public.take_practice_questions(p_count int)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'America/Bogota')::date;
  v_l record;
  v_want int := greatest(coalesce(p_count, 0), 0);
  v_used int;
  v_grant int;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'not_signed_in'; end if;
  select * into v_l from ref_day_limit(v_uid);
  insert into practice_usage (user_id, day, questions) values (v_uid, v_day, 0) on conflict (user_id, day) do nothing;
  select questions into v_used from practice_usage where user_id = v_uid and day = v_day for update;
  v_grant := least(v_want, greatest(v_l.o_limit - v_used, 0));
  update practice_usage set questions = questions + v_grant where user_id = v_uid and day = v_day;
  return json_build_object('granted', v_grant, 'used', v_used + v_grant, 'limit', v_l.o_limit,
                           'remaining', greatest(v_l.o_limit - v_used - v_grant, 0), 'bonus', v_l.o_bonus, 'pass', v_l.o_pass, 'plus', plus_active(v_uid));
end $$;
revoke all on function public.practice_quota() from public, anon;
revoke all on function public.take_practice_questions(int) from public, anon;
grant execute on function public.practice_quota() to authenticated;
grant execute on function public.take_practice_questions(int) to authenticated;

-- Give Plus to an account until a date, or end it (a date in the past). Returns false when nobody has that email.
create or replace function public.admin_set_plus(p_email text, p_until timestamptz, p_note text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_uid uuid;
begin
  if not growth_is_admin() then raise exception 'not_admin'; end if;
  if p_until is null then raise exception 'no_date'; end if;
  select id into v_uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_uid is null then return false; end if;
  insert into plus_members (user_id, until, note, given_by) values (v_uid, p_until, left(p_note, 200), auth.uid())
  on conflict (user_id) do update set until = excluded.until, note = coalesce(excluded.note, plus_members.note),
                                      given_by = excluded.given_by, updated_at = now();
  return true;
end $$;
revoke all on function public.admin_set_plus(text, timestamptz, text) from public, anon;
grant execute on function public.admin_set_plus(text, timestamptz, text) to authenticated;

notify pgrst, 'reload schema';
