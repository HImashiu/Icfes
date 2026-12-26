-- 0054 · Family links and new teacher codes work again (Juan, 2026-12-26: "fix the family links and teacher codes").
--
-- 1. create_family_report, create_my_family_report and regenerate_teacher_code call gen_random_bytes, which Supabase
--    keeps in the `extensions` schema, but only searched `public`: every call failed.
-- 2. An independent student has no school, and family_reports asked for one: the link could not be saved.
-- 3. family_report joined the school, so a link without one read as "not found".
--
-- A link without a school is only reachable by its token: family_reports_select compares school_id with the reader's
-- school, and null never matches. Changes no rows. Re-runnable.

alter function public.create_family_report(uuid, jsonb) set search_path = public, extensions;
alter function public.create_my_family_report(jsonb) set search_path = public, extensions;
alter function public.regenerate_teacher_code() set search_path = public, extensions;

alter table public.family_reports alter column school_id drop not null;

create or replace function public.family_report(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select r.payload || jsonb_build_object('school', s.name, 'created_at', r.created_at)
  from family_reports r left join schools s on s.id = r.school_id
  where r.token = p_token and not r.revoked and r.expires_at > now()
$$;
revoke all on function public.family_report(text) from public;
grant execute on function public.family_report(text) to anon, authenticated;

notify pgrst, 'reload schema';
