-- 0062 · The free plan presents half an exam, once (Juan, 2026-12-27: "Remove from free", "Half a exam lifetime").
--
--   Free     one session of one cuadernillo, one time (app_limits.free_exam_sessions; 0 turns it off). That same session
--            can be opened again for 30 days, in case something failed.
--   Plus     `plus_month_exams` full exams a month (5), both sessions, with the 0-500 score.
--   Friends  as before: each friend who counts gives one full exam, and so does arriving with a link (0053, 0055).
--   Pass, teachers and staff: no limit, as before. Tasks from a teacher never go through take_simulacro.
--
-- `simulacros_per_month` (the free monthly exam of 0053) is no longer read. Whoever used one of those already had their
-- free exam. Same functions and the same keys in what they return, plus `half`, `plus` and `open`
-- (what can be opened again today: a cuadernillo, or the one session of the free half). Re-runnable.
insert into public.app_limits (key, value) values ('free_exam_sessions', 1) on conflict (key) do nothing;

alter table public.simulacro_uses add column if not exists session text check (session is null or char_length(session) <= 80);
alter table public.simulacro_uses drop constraint if exists simulacro_uses_kind_check;
alter table public.simulacro_uses add constraint simulacro_uses_kind_check check (kind in ('month', 'extra', 'pass', 'half', 'plus'));

create or replace function public.sim_state(p_uid uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_r json := ref_reward(p_uid);
  v_month timestamptz := date_trunc('month', now() at time zone 'America/Bogota') at time zone 'America/Bogota';
  v_plus boolean := plus_active(p_uid);
  v_limit int := case when v_plus then ref_limit('plus_month_exams', 5) else 0 end;
  v_used int; v_extra int := (v_r ->> 'simulacro_extra')::int; v_used_extra int; v_half boolean; v_open json;
begin
  select count(*) filter (where kind = 'plus' and started_at >= v_month), count(*) filter (where kind = 'extra'),
         count(*) filter (where kind in ('half', 'month')) < ref_limit('free_exam_sessions', 1),
         coalesce(json_agg(case when kind = 'half' then session else exam end) filter (where started_at > now() - interval '30 days'), '[]'::json)
    into v_used, v_used_extra, v_half, v_open from simulacro_uses where user_id = p_uid;
  return json_build_object(
    'month_limit', v_limit, 'month_used', v_used,
    'extra', v_extra, 'extra_used', v_used_extra,
    'remaining', greatest(v_limit - v_used, 0) + greatest(v_extra - v_used_extra, 0), -- full exams
    'half', v_half and not v_plus, 'plus', v_plus, 'open', v_open,
    'pass', (v_r ->> 'pass_until') is not null,
    'unlimited', (v_r ->> 'pass_until') is not null or exists (select 1 from profiles where id = p_uid and role <> 'student'));
end $$;
revoke all on function public.sim_state(uuid) from public, anon, authenticated;

-- Start (or reopen) a session. A full exam covers both sessions of its cuadernillo; the free half, only its own.
create or replace function public.take_simulacro(p_slug text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := growth_uid();
  v_slug text := left(coalesce(p_slug, ''), 80);
  v_exam text := regexp_replace(v_slug, '_(1ra|2da)$', '');
  v_s json; v_kind text;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if v_exam = '' then raise exception 'no_exam'; end if;
  perform pg_advisory_xact_lock(hashtext('sim:' || v_uid::text));
  if exists (select 1 from simulacro_uses where user_id = v_uid and exam = v_exam and started_at > now() - interval '30 days'
                and (kind <> 'half' or session = v_slug)) then
    return (sim_state(v_uid)::jsonb || jsonb_build_object('granted', true, 'how', 'again'))::json;
  end if;
  v_s := sim_state(v_uid);
  if (v_s ->> 'unlimited')::boolean then v_kind := 'pass';
  elsif (v_s ->> 'month_used')::int < (v_s ->> 'month_limit')::int then v_kind := 'plus';
  elsif (v_s ->> 'extra_used')::int < (v_s ->> 'extra')::int then v_kind := 'extra';
  elsif (v_s ->> 'half')::boolean then v_kind := 'half';
  end if;
  if v_kind is null then return (v_s::jsonb || jsonb_build_object('granted', false))::json; end if;
  insert into simulacro_uses (user_id, exam, kind, session, started_at) values (v_uid, v_exam, v_kind, v_slug, clock_timestamp());
  return (sim_state(v_uid)::jsonb || jsonb_build_object('granted', true, 'how', v_kind))::json;
end $$;
revoke all on function public.take_simulacro(text) from public, anon;
grant execute on function public.take_simulacro(text) to authenticated;
