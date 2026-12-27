-- 0059 · Paying for Cóndor Plus month by month with Wompi (Juan, 2026-12-26: "Mensual, no un solo pago").
--
-- No card number is ever here: Wompi keeps the card or the Nequi account and gives us the number of a "payment source".
-- plus_subscriptions says who pays each month and when the next charge is; plus_payments has one row per attempt, with
-- the reference we send to Wompi. An approved payment moves plus_members.until one month, exactly once.
--
-- Only the site's worker (app/worker/pay.js) calls these functions, and it proves itself with growth_secrets.pay_worker
-- (the worker's secret PAY_TOKEN). It checks the person's session and every payment with Wompi before calling.
-- Free trial ("Add a free trial", 2026-12-26): the first subscription starts with some free days. The card or the Nequi
-- account is saved, nothing is charged until the days end, and cancelling before costs nothing. One per account and one
-- per card or Nequi account (plus_trials keeps a fingerprint made by the worker, not the number), so opening more
-- accounts gives no more free Plus.
--
-- `env` keeps Wompi's test money ('test') apart from the real one ('prod').
-- Re-runnable.

insert into public.growth_secrets (key, value) values ('pay_worker', encode(gen_random_bytes(24), 'hex')) on conflict (key) do nothing;

create table if not exists public.plus_subscriptions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  env            text not null check (env in ('test', 'prod')),
  source_id      bigint not null,
  method         text not null check (method in ('CARD', 'NEQUI')),
  label          text check (label is null or char_length(label) <= 60),
  payer_email    text not null check (char_length(payer_email) between 5 and 200),
  amount_cents   int not null check (amount_cents between 100000 and 100000000),
  -- pending: the first payment is not confirmed. trial: free days, nothing charged yet. past_due: a charge failed and
  -- will be tried again.
  status         text not null default 'pending' check (status in ('pending', 'trial', 'active', 'past_due', 'canceled')),
  next_charge_at timestamptz,
  failures       int not null default 0,
  consent        jsonb not null,
  created_at     timestamptz not null default now(),
  canceled_at    timestamptz,
  cancel_reason  text check (cancel_reason in ('user', 'declined', 'refunded'))
);
create unique index if not exists plus_subscriptions_one_live on public.plus_subscriptions (user_id, env) where status <> 'canceled';
create index if not exists plus_subscriptions_due on public.plus_subscriptions (next_charge_at) where status in ('trial', 'active', 'past_due');

create table if not exists public.plus_payments (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique,
  user_id         uuid references auth.users (id) on delete set null, -- the payment stays for the accounts
  subscription_id uuid references public.plus_subscriptions (id) on delete set null,
  env             text not null check (env in ('test', 'prod')),
  kind            text not null check (kind in ('monthly', 'once')),
  amount_cents    int not null check (amount_cents between 100000 and 100000000),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'error', 'voided')),
  wompi_id        text,
  detail          text check (detail is null or char_length(detail) <= 200),
  consent         jsonb,
  covers_from     timestamptz,
  covers_until    timestamptz,
  created_at      timestamptz not null default now(),
  settled_at      timestamptz
);
-- A subscription never has two charges in the air.
create unique index if not exists plus_payments_one_pending on public.plus_payments (subscription_id) where status = 'pending';
create index if not exists plus_payments_user on public.plus_payments (user_id, created_at desc);
create index if not exists plus_payments_pending on public.plus_payments (created_at) where status = 'pending';

-- Who already had the free days. It outlives the account, so deleting it and coming back does not start them again.
create table if not exists public.plus_trials (
  env        text not null check (env in ('test', 'prod')),
  key        text not null check (char_length(key) between 16 and 128),
  user_id    uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (env, key)
);
create unique index if not exists plus_trials_user on public.plus_trials (user_id, env);

alter table public.plus_trials enable row level security;
alter table public.plus_subscriptions enable row level security;
alter table public.plus_payments enable row level security;
revoke all on public.plus_subscriptions, public.plus_payments, public.plus_trials from anon, authenticated;

create or replace function public.pay_guard(p_token text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_token is null or p_token is distinct from (select value from growth_secrets where key = 'pay_worker') then raise exception 'not_allowed'; end if;
end $$;

create or replace function public.pay_new_reference()
returns text language sql volatile set search_path = public, extensions as $$
  select 'condor-' || to_char(now() at time zone 'America/Bogota', 'YYYYMMDD') || '-' || replace(gen_random_uuid()::text, '-', '');
$$;

-- The free days are for whoever has not had them nor paid before.
create or replace function public.pay_can_try(p_user uuid, p_env text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from plus_trials where user_id = p_user and env = p_env)
     and not exists (select 1 from plus_payments where user_id = p_user and env = p_env and status in ('approved', 'voided'));
$$;

-- What one account has: its Plus date, its live (or last) subscription, the payments still waiting and the last one.
create or replace function public.pay_state(p_token text, p_user uuid, p_env text)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform pay_guard(p_token);
  return json_build_object(
    'until', (select until from plus_members where user_id = p_user and until > now()),
    'trial', pay_can_try(p_user, p_env),
    'sub', (select json_build_object('status', status, 'method', method, 'label', label, 'email', payer_email, 'amount', amount_cents,
                                     'next', next_charge_at, 'since', created_at, 'reason', cancel_reason)
              from plus_subscriptions where user_id = p_user and env = p_env order by (status <> 'canceled') desc, created_at desc limit 1),
    'pending', coalesce((select json_agg(json_build_object('reference', reference, 'wompi_id', wompi_id, 'kind', kind, 'at', created_at) order by created_at desc)
                 from (select * from plus_payments where user_id = p_user and env = p_env and status = 'pending' order by created_at desc limit 5) x), '[]'::json),
    'last', (select json_build_object('status', status, 'kind', kind, 'detail', detail, 'amount', amount_cents, 'at', created_at)
               from plus_payments where user_id = p_user and env = p_env order by created_at desc limit 1));
end $$;

-- A new payment. 'monthly' also opens the subscription, with the payment source Wompi just gave.
create or replace function public.pay_start(p_token text, p_user uuid, p_env text, p_kind text, p_amount int, p_email text, p_consent jsonb,
                                            p_source bigint default null, p_method text default null, p_label text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_sub uuid;
  v_ref text := pay_new_reference();
begin
  perform pay_guard(p_token);
  if p_kind not in ('monthly', 'once') or p_consent is null then raise exception 'bad_payment'; end if;
  perform 1 from auth.users where id = p_user for update; -- one at a time per account
  if not found then raise exception 'no_user'; end if;
  if exists (select 1 from plus_subscriptions where user_id = p_user and env = p_env and status <> 'canceled') then raise exception 'already_subscribed'; end if;
  if (select count(*) from plus_payments where user_id = p_user and created_at > now() - interval '1 day') >= 10 then raise exception 'too_many'; end if;
  if p_kind = 'monthly' then
    insert into plus_subscriptions (user_id, env, source_id, method, label, payer_email, amount_cents, consent)
    values (p_user, p_env, p_source, p_method, left(p_label, 60), p_email, p_amount, p_consent) returning id into v_sub;
  end if;
  insert into plus_payments (reference, user_id, subscription_id, env, kind, amount_cents, consent)
  values (v_ref, p_user, v_sub, p_env, p_kind, p_amount, p_consent);
  return v_ref;
end $$;

-- A subscription that starts with free days: Plus from now, and the first charge when they end.
create or replace function public.pay_try(p_token text, p_user uuid, p_env text, p_days int, p_key text, p_amount int, p_email text, p_consent jsonb,
                                          p_source bigint, p_method text, p_label text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_until timestamptz;
begin
  perform pay_guard(p_token);
  if p_consent is null or p_days not between 1 and 31 then raise exception 'bad_payment'; end if;
  perform 1 from auth.users where id = p_user for update;
  if not found then raise exception 'no_user'; end if;
  if exists (select 1 from plus_subscriptions where user_id = p_user and env = p_env and status <> 'canceled') then raise exception 'already_subscribed'; end if;
  if not pay_can_try(p_user, p_env) then raise exception 'trial_used'; end if;
  insert into plus_trials (env, key, user_id) values (p_env, p_key, p_user) on conflict do nothing;
  if not found then raise exception 'trial_used'; end if;
  insert into plus_members (user_id, until, note) values (p_user, now(), 'prueba gratis') on conflict (user_id) do nothing;
  update plus_members set until = greatest(until, now()) + make_interval(days => p_days), updated_at = now() where user_id = p_user returning until into v_until;
  insert into plus_subscriptions (user_id, env, source_id, method, label, payer_email, amount_cents, consent, status, next_charge_at)
  values (p_user, p_env, p_source, p_method, left(p_label, 60), p_email, p_amount, p_consent, 'trial', v_until);
  return v_until;
end $$;

create or replace function public.pay_sent(p_token text, p_reference text, p_wompi_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pay_guard(p_token);
  update plus_payments set wompi_id = left(p_wompi_id, 100) where reference = p_reference and status = 'pending';
end $$;

-- What Wompi says about a payment. Safe to call any number of times and in any order. Returns { result, until,
-- void_source }: void_source is a payment source the worker must turn off at Wompi (the subscription is over).
create or replace function public.pay_settle(p_token text, p_reference text, p_wompi_id text, p_status text, p_amount int, p_env text, p_detail text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_pay plus_payments;
  v_sub plus_subscriptions;
  v_from timestamptz;
  v_until timestamptz;
  v_status text := upper(coalesce(p_status, ''));
begin
  perform pay_guard(p_token);
  select * into v_pay from plus_payments where reference = p_reference for update;
  if not found then return json_build_object('result', 'unknown'); end if;
  if v_pay.env <> p_env or (p_amount is not null and p_amount <> v_pay.amount_cents) then return json_build_object('result', 'mismatch'); end if;
  if v_pay.subscription_id is not null then select * into v_sub from plus_subscriptions where id = v_pay.subscription_id for update; end if;

  if v_status = 'PENDING' then
    update plus_payments set wompi_id = coalesce(left(p_wompi_id, 100), wompi_id) where id = v_pay.id and status = 'pending';
    return json_build_object('result', v_pay.status);

  elsif v_status = 'APPROVED' then
    if v_pay.status = 'voided' then return json_build_object('result', 'already'); end if;
    if v_pay.status = 'approved' then
      if p_wompi_id is not distinct from v_pay.wompi_id then return json_build_object('result', 'already'); end if;
      -- Paid twice with the same reference: no second month by itself; someone has to give the money back.
      update plus_payments set detail = left('duplicado: ' || coalesce(p_wompi_id, '?'), 200) where id = v_pay.id;
      return json_build_object('result', 'duplicate');
    end if;
    if p_amount is null then return json_build_object('result', 'mismatch'); end if;
    if v_pay.user_id is not null then
      insert into plus_members (user_id, until, note) values (v_pay.user_id, now(), 'pago') on conflict (user_id) do nothing;
      select greatest(until, now()) into v_from from plus_members where user_id = v_pay.user_id for update;
      v_until := v_from + interval '1 month';
      update plus_members set until = v_until, updated_at = now() where user_id = v_pay.user_id;
    end if;
    update plus_payments set status = 'approved', wompi_id = coalesce(left(p_wompi_id, 100), wompi_id), detail = null, settled_at = now(),
                             covers_from = v_from, covers_until = v_until where id = v_pay.id;
    update plus_subscriptions set status = 'active', failures = 0, next_charge_at = v_until where id = v_sub.id and status <> 'canceled';
    return json_build_object('result', 'approved', 'until', v_until);

  elsif v_status = 'VOIDED' and v_pay.status = 'approved' then
    -- The money went back: the month it paid goes back too, and nothing else is charged.
    update plus_payments set status = 'voided', settled_at = now() where id = v_pay.id;
    update plus_members set until = greatest(now(), until - (v_pay.covers_until - v_pay.covers_from)), updated_at = now()
     where user_id = v_pay.user_id and until > now();
    if v_sub.status is distinct from 'canceled' and v_sub.id is not null then
      update plus_subscriptions set status = 'canceled', canceled_at = now(), cancel_reason = 'refunded', next_charge_at = null where id = v_sub.id;
      return json_build_object('result', 'voided', 'void_source', v_sub.source_id);
    end if;
    return json_build_object('result', 'voided');

  elsif v_status in ('DECLINED', 'ERROR', 'VOIDED') then
    if v_pay.status <> 'pending' then return json_build_object('result', 'already'); end if;
    -- A late answer about an older try of the same reference says nothing about this one.
    if v_pay.wompi_id is not null and p_wompi_id is not null and v_pay.wompi_id <> p_wompi_id then return json_build_object('result', 'already'); end if;
    update plus_payments set status = lower(v_status), wompi_id = coalesce(left(p_wompi_id, 100), wompi_id), detail = left(p_detail, 200), settled_at = now() where id = v_pay.id;
    if v_sub.id is null or v_sub.status = 'canceled' then return json_build_object('result', lower(v_status)); end if;
    if v_sub.status = 'pending' or v_sub.failures >= 3 then
      update plus_subscriptions set status = 'canceled', canceled_at = now(), cancel_reason = 'declined', next_charge_at = null, failures = failures + 1 where id = v_sub.id;
      return json_build_object('result', lower(v_status), 'void_source', v_sub.source_id);
    end if;
    -- A renewal, or the first charge after the free days: tried again 1, 3 and 6 days after it was due; then it ends.
    update plus_subscriptions set status = 'past_due', failures = failures + 1, next_charge_at = now() + make_interval(days => failures + 1) where id = v_sub.id;
    return json_build_object('result', lower(v_status), 'retry', true);
  end if;
  return json_build_object('result', 'unknown_status');
end $$;

-- The charges due, each with its own new payment row: whoever got a row here charges it, nobody else. A renewal may go up
-- to two hours early, so Plus does not stop between months, but never on the day before the one the person was told (in
-- Bogotá). The first charge after the free days is never early.
create or replace function public.pay_due(p_token text, p_env text, p_limit int default 20)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_sub plus_subscriptions;
  v_ref text;
  v_out jsonb := '[]'::jsonb;
begin
  perform pay_guard(p_token);
  for v_sub in
    select * from plus_subscriptions s
     where s.env = p_env and s.status in ('trial', 'active', 'past_due') and (s.next_charge_at <= now() or (s.status = 'active' and s.next_charge_at <= now() + interval '2 hours'
                    and (s.next_charge_at at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date))
       and not exists (select 1 from plus_payments p where p.subscription_id = s.id and p.status = 'pending')
     order by s.next_charge_at limit least(greatest(coalesce(p_limit, 20), 1), 200) for update skip locked
  loop
    v_ref := pay_new_reference();
    insert into plus_payments (reference, user_id, subscription_id, env, kind, amount_cents)
    values (v_ref, v_sub.user_id, v_sub.id, p_env, 'monthly', v_sub.amount_cents) on conflict do nothing;
    if found then
      v_out := v_out || jsonb_build_object('reference', v_ref, 'source_id', v_sub.source_id, 'method', v_sub.method, 'amount', v_sub.amount_cents, 'email', v_sub.payer_email);
    end if;
  end loop;
  return v_out::json;
end $$;

-- Payments with no answer after ten minutes, so the hourly job asks Wompi about them.
create or replace function public.pay_pending(p_token text, p_env text, p_limit int default 20)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform pay_guard(p_token);
  return coalesce((select json_agg(json_build_object('reference', reference, 'wompi_id', wompi_id, 'kind', kind, 'hours', extract(epoch from now() - created_at) / 3600))
    from (select * from plus_payments where env = p_env and status = 'pending' and created_at < now() - interval '10 minutes'
           order by random() limit least(greatest(coalesce(p_limit, 20), 1), 200)) x), '[]'::json);
end $$;

-- The person stops paying. What is already paid stays until its date.
create or replace function public.pay_cancel(p_token text, p_user uuid)
returns json language plpgsql security definer set search_path = public as $$
declare v_out json;
begin
  perform pay_guard(p_token);
  with done as (
    update plus_subscriptions set status = 'canceled', canceled_at = now(), cancel_reason = 'user', next_charge_at = null
     where user_id = p_user and status <> 'canceled' returning source_id, env)
  select coalesce(json_agg(json_build_object('source_id', source_id, 'env', env)), '[]'::json) into v_out from done;
  return json_build_object('sources', v_out, 'until', (select until from plus_members where user_id = p_user and until > now()));
end $$;

revoke all on function public.pay_guard(text), public.pay_new_reference(), public.pay_can_try(uuid, text) from public, anon, authenticated;
revoke all on function public.pay_state(text, uuid, text), public.pay_start(text, uuid, text, text, int, text, jsonb, bigint, text, text),
  public.pay_try(text, uuid, text, int, text, int, text, jsonb, bigint, text, text), public.pay_sent(text, text, text), public.pay_settle(text, text, text, text, int, text, text), public.pay_due(text, text, int),
  public.pay_pending(text, text, int), public.pay_cancel(text, uuid) from public, authenticated;
grant execute on function public.pay_state(text, uuid, text), public.pay_start(text, uuid, text, text, int, text, jsonb, bigint, text, text),
  public.pay_try(text, uuid, text, int, text, int, text, jsonb, bigint, text, text), public.pay_sent(text, text, text), public.pay_settle(text, text, text, text, int, text, text), public.pay_due(text, text, int),
  public.pay_pending(text, text, int), public.pay_cancel(text, uuid) to anon;

notify pgrst, 'reload schema';
