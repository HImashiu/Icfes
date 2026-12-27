-- 0061 · The guarantee of Ruta 300+ (Juan, 2026-12-27: "el plan 300+ rembolsa o da uso extra si no se consigue, claro que
-- se requiere letra pequeña, por ejemplo que en los simulacros haya obtenido 300+").
--
-- The conditions and their numbers are in app/src/lib/guarantee.js. The worker reads here what the person did during the
-- route (answer_log, migration 0037), grades it with its own copy of the keys, decides whether the conditions are met and
-- writes the request. A person of the team checks the ICFES report and answers it from #admin/garantias.
-- One per person and one per payment. Runs after 0060. Re-runnable.

create table if not exists public.plus_guarantees (
  id          uuid primary key default gen_random_uuid(),
  env         text not null check (env in ('test', 'prod')),
  user_id     uuid references auth.users (id) on delete set null,
  payment_id  uuid not null unique references public.plus_payments (id) on delete cascade,
  score       int not null check (score between 0 and 500), -- what they say the ICFES gave them
  choice      text not null check (choice in ('refund', 'time')),
  email       text not null check (char_length(email) between 5 and 200),
  evidence    jsonb not null, -- weeks and simulacro scores the worker found
  status      text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'paid')),
  note        text check (note is null or char_length(note) <= 400),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid
);
create unique index if not exists plus_guarantees_one on public.plus_guarantees (user_id, env);
alter table public.plus_guarantees enable row level security;
revoke all on public.plus_guarantees from anon, authenticated;

-- What someone did in their latest route: { ruta, weeks: [12 counts], runs: [{ attempt, slug, at, minutes, answers }], claim }.
-- A run is a timed session with 90 answers or more whose questions were new: at most half of them had been answered
-- before in another attempt (whoever follows the route practises with the same exams it does its simulacros on). null without a route.
create or replace function public.pay_ruta(p_token text, p_user uuid, p_env text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v plus_payments;
begin
  perform pay_guard(p_token);
  select * into v from plus_payments where user_id = p_user and env = p_env and plan = 'ruta' and status = 'approved'
   order by covers_from <= now() desc, covers_from desc limit 1;
  if not found then return null; end if;
  return json_build_object(
    'ruta', json_build_object('payment', v.id, 'from', v.covers_from, 'until', v.covers_until, 'target', v.meta -> 'target', 'amount', v.amount_cents),
    'claim', (select json_build_object('status', status, 'choice', choice, 'score', score, 'at', created_at, 'note', note, 'this', payment_id = v.id)
                from plus_guarantees where user_id = p_user and env = p_env),
    'weeks', (select json_agg((select count(distinct (exam_slug, qkey)) from answer_log
                                where user_id = p_user and answer <> '' and answered_at >= v.covers_from + make_interval(days => 7 * w) and answered_at < v.covers_from + make_interval(days => 7 * (w + 1)))
                              order by w) from generate_series(0, 11) w),
    'runs', coalesce((
      select json_agg(json_build_object('attempt', r.attempt_id, 'slug', r.exam_slug, 'at', r.at, 'minutes', r.minutes, 'answers', r.answers) order by r.at)
        from (select l.attempt_id, l.exam_slug, min(l.answered_at) as at, round(extract(epoch from max(l.answered_at) - min(l.answered_at)) / 60)::int as minutes,
                     jsonb_object_agg(l.qkey, l.answer) as answers, count(*) as n,
                     count(*) filter (where exists (select 1 from answer_log b where b.user_id = p_user and b.exam_slug = l.exam_slug and b.qkey = l.qkey
                                                       and b.attempt_id <> l.attempt_id and b.answered_at < l.answered_at)) as seen
                from answer_log l
               where l.user_id = p_user and l.mode = 'timed' and l.answer <> '' and l.exam_slug ~ '_(1ra|2da)$'
                 and l.answered_at >= v.covers_from and l.answered_at < v.covers_until + interval '100 days'
               group by l.attempt_id, l.exam_slug having count(*) >= 90
               order by 3 limit 24) r
       where r.seen <= r.n * 0.5), '[]'::json));
end $$;

create or replace function public.pay_claim(p_token text, p_user uuid, p_env text, p_payment uuid, p_score int, p_choice text, p_email text, p_evidence jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pay_guard(p_token);
  if not exists (select 1 from plus_payments where id = p_payment and user_id = p_user and env = p_env and plan = 'ruta' and status = 'approved') then raise exception 'no_ruta'; end if;
  insert into plus_guarantees (env, user_id, payment_id, score, choice, email, evidence) values (p_env, p_user, p_payment, p_score, p_choice, p_email, p_evidence)
  on conflict do nothing;
  if not found then raise exception 'already_claimed'; end if;
end $$;

-- For the team (#admin/garantias)
create or replace function public.admin_guarantees()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not am_admin() then raise exception 'not_admin'; end if;
  return coalesce((select json_agg(json_build_object('id', g.id, 'env', g.env, 'name', p.full_name, 'email', g.email, 'score', g.score, 'choice', g.choice, 'evidence', g.evidence,
                            'status', g.status, 'note', g.note, 'at', g.created_at, 'amount', y.amount_cents, 'reference', y.reference, 'from', y.covers_from) order by g.status <> 'pending', g.created_at)
                     from plus_guarantees g join plus_payments y on y.id = g.payment_id left join profiles p on p.id = g.user_id), '[]'::json);
end $$;

-- p_do: 'approve' (more time is given at once; money still has to be sent), 'paid' (the money was sent) or 'deny' (with why).
create or replace function public.admin_guarantee_decide(p_id uuid, p_do text, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v plus_guarantees;
begin
  if not am_admin() then raise exception 'not_admin'; end if;
  select * into v from plus_guarantees where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if p_do = 'paid' and v.status = 'approved' and v.choice = 'refund' then
    update plus_guarantees set status = 'paid', decided_at = now(), decided_by = auth.uid() where id = p_id;
    return 'paid';
  end if;
  if v.status <> 'pending' or p_do not in ('approve', 'deny') then raise exception 'bad_step'; end if;
  if p_do = 'deny' and coalesce(trim(p_note), '') = '' then raise exception 'needs_note'; end if;
  update plus_guarantees set status = case p_do when 'approve' then 'approved' else 'denied' end, note = nullif(left(trim(p_note), 400), ''), decided_at = now(), decided_by = auth.uid() where id = p_id;
  if p_do = 'approve' and v.choice = 'time' and v.user_id is not null then
    insert into plus_members (user_id, until, note) values (v.user_id, now(), 'garantia') on conflict (user_id) do nothing;
    update plus_members set until = greatest(until, now()) + interval '6 months', updated_at = now() where user_id = v.user_id;
  end if;
  return case p_do when 'approve' then 'approved' else 'denied' end;
end $$;

revoke all on function public.pay_ruta(text, uuid, text), public.pay_claim(text, uuid, text, uuid, int, text, text, jsonb), public.admin_guarantees(), public.admin_guarantee_decide(uuid, text, text) from public, anon, authenticated;
grant execute on function public.pay_ruta(text, uuid, text), public.pay_claim(text, uuid, text, uuid, int, text, text, jsonb) to anon;
grant execute on function public.admin_guarantees(), public.admin_guarantee_decide(uuid, text, text) to authenticated;
notify pgrst, 'reload schema';
