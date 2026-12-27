-- 0063 · Selling Cóndor Plus inside the Android app with Google Play, and deleting one's own account
-- (Juan, 2026-12-27: "nope sell also on the app").
--
-- Google Play only lets an app sell digital things through its own payments. A purchase there gives the same Plus as one
-- with Wompi (0059) and is written in the same tables, so the parche, the limits and the guarantee need nothing new:
--   plus_subscriptions  method 'PLAY': Google charges every month and says until when it is paid; nothing here charges it
--   plus_payments       store 'play': wompi_id holds Google's order number (GPA.…)
--   play_intents        what the person was about to buy: the plan, its price that day, the calendar or the score
--
-- Only the site's worker (app/worker/play.js) calls these functions, with the same PAY_TOKEN, and it asks Google about
-- every purchase before calling: what the phone says is never trusted.
--
-- Deleting the account: Google Play asks for it in any app with accounts, and Ley 1581 gives the right. The student asks
-- in Perfil, has 7 days to change their mind, and then the hourly job deletes the account and everything that hangs from
-- it. Who is in a teacher's course is left for the team, because those answers are also the school's. Re-runnable.

alter table public.plus_subscriptions alter column source_id drop not null;
alter table public.plus_subscriptions drop constraint if exists plus_subscriptions_method_check;
alter table public.plus_subscriptions add constraint plus_subscriptions_method_check check (method in ('CARD', 'NEQUI', 'PLAY'));
alter table public.plus_subscriptions add column if not exists play_token text unique;      -- Google's name for the purchase
alter table public.plus_subscriptions add column if not exists play_sku text;
alter table public.plus_subscriptions add column if not exists play_expires timestamptz;     -- paid until, says Google
alter table public.plus_subscriptions add column if not exists play_extra interval not null default '0'; -- Plus they already had: it goes after
alter table public.plus_subscriptions add column if not exists checked_at timestamptz;
alter table public.plus_subscriptions drop constraint if exists plus_subscriptions_payer;
alter table public.plus_subscriptions add constraint plus_subscriptions_payer
  check (case when method = 'PLAY' then play_token is not null and play_sku is not null else source_id is not null end);

alter table public.plus_payments add column if not exists store text not null default 'wompi' check (store in ('wompi', 'play'));
alter table public.plus_payments add column if not exists play_token text unique;            -- one payment, not a month of a subscription
alter table public.plus_payments add column if not exists play_sku text;
create unique index if not exists plus_payments_play_order on public.plus_payments (wompi_id) where store = 'play' and wompi_id is not null;

create table if not exists public.play_intents (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  env          text not null check (env in ('test', 'prod')),
  sku          text not null check (sku ~ '^[a-z0-9_]{3,60}$'),
  plan         text not null check (plan in ('plus', 'examen', 'ruta', 'parche')),
  amount_cents int not null check (amount_cents between 100000 and 100000000),
  gives_until  timestamptz,
  gives_days   int check (gives_days between 1 and 400),
  meta         jsonb,
  created_at   timestamptz not null default now(),
  used_at      timestamptz
);
create index if not exists play_intents_user on public.play_intents (user_id, created_at desc);
alter table public.play_intents enable row level security;
revoke all on public.play_intents from anon, authenticated;

-- Before Google's window opens. The purchase is only taken if it matches one of these.
create or replace function public.play_start(p_token text, p_user uuid, p_env text, p_sku text, p_plan text, p_amount int,
                                             p_until timestamptz default null, p_days int default null, p_meta jsonb default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform pay_guard(p_token);
  if p_until <= now() then raise exception 'bad_payment'; end if;
  perform 1 from auth.users where id = p_user for update;
  if not found then raise exception 'no_user'; end if;
  if exists (select 1 from plus_subscriptions where user_id = p_user and env = p_env and status <> 'canceled') then raise exception 'already_subscribed'; end if;
  if (select count(*) from play_intents where user_id = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'too_many'; end if;
  insert into play_intents (user_id, env, sku, plan, amount_cents, gives_until, gives_days, meta)
  values (p_user, p_env, p_sku, p_plan, p_amount, p_until, p_days, p_meta) returning id into v_id;
  return v_id;
end $$;

-- The intent behind a purchase: the one Google returns with it, or else this account's last one for that product.
-- A payment in cash can take days, so it waits for eight.
create or replace function public.play_intent_of(p_user uuid, p_env text, p_sku text, p_intent uuid)
returns setof public.play_intents language sql volatile security definer set search_path = public as $$
  select * from play_intents
   where env = p_env and sku = p_sku and used_at is null and created_at > now() - interval '8 days'
     and case when p_intent is not null then id = p_intent else user_id = p_user end
   order by created_at desc limit 1 for update;
$$;

-- One payment (Hasta el examen, Ruta 300+), as Google sees it now: PURCHASED, PENDING or CANCELLED. Safe to repeat.
-- result: approved | already | pending | declined | no_intent (do not accept it: Google gives the money back in 3 days)
create or replace function public.play_once(p_token text, p_user uuid, p_env text, p_play text, p_sku text, p_state text, p_order text default null, p_intent uuid default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_pay plus_payments;
  v_want play_intents;
begin
  perform pay_guard(p_token);
  perform pg_advisory_xact_lock(hashtextextended(p_play, 63));
  select * into v_pay from plus_payments where play_token = p_play for update;
  if not found then
    if p_state not in ('PURCHASED', 'PENDING') then return json_build_object('result', 'declined'); end if;
    select * into v_want from play_intent_of(p_user, p_env, p_sku, p_intent);
    if v_want.id is null or v_want.plan not in ('examen', 'ruta') then return json_build_object('result', 'no_intent'); end if;
    update play_intents set used_at = now() where id = v_want.id;
    insert into plus_payments (reference, user_id, env, kind, plan, gives_until, gives_days, meta, amount_cents, store, play_token, play_sku)
    values (pay_new_reference(), v_want.user_id, p_env, 'once', v_want.plan, v_want.gives_until, v_want.gives_days, v_want.meta, v_want.amount_cents, 'play', p_play, p_sku)
    returning * into v_pay;
  end if;
  if v_pay.env <> p_env or v_pay.play_sku <> p_sku then return json_build_object('result', 'no_intent'); end if;
  if p_state = 'PURCHASED' then return pay_settle(p_token, v_pay.reference, coalesce(p_order, v_pay.wompi_id), 'APPROVED', v_pay.amount_cents, p_env);
  elsif p_state = 'CANCELLED' and v_pay.status = 'approved' then return pay_settle(p_token, v_pay.reference, v_pay.wompi_id, 'VOIDED', null, p_env);
  elsif p_state = 'CANCELLED' then return pay_settle(p_token, v_pay.reference, null, 'DECLINED', null, p_env, 'google'); end if;
  return json_build_object('result', v_pay.status);
end $$;

-- A subscription (Mes a mes, Plan Parche), as Google sees it now. p_state is SubscriptionPurchaseV2.subscriptionState
-- without its prefix. Safe to repeat and in any order.
-- result: ok | pending | no_intent | already_subscribed (the last two: do not accept it, Google gives the money back)
create or replace function public.play_sub(p_token text, p_user uuid, p_env text, p_play text, p_sku text, p_state text, p_expires timestamptz default null,
                                           p_order text default null, p_trial boolean default false, p_linked text default null, p_intent uuid default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_sub plus_subscriptions;
  v_want play_intents;
  v_until timestamptz;
  v_old timestamptz;
  v_from timestamptz;
  v_status text;
  v_live boolean := p_state in ('ACTIVE', 'IN_GRACE_PERIOD', 'CANCELED') and p_expires > now();
begin
  perform pay_guard(p_token);
  if p_state = 'PENDING' then return json_build_object('result', 'pending'); end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_linked, p_play), 63));
  select * into v_sub from plus_subscriptions where play_token = p_play for update;
  -- Signed up again from Google Play, or changed: the same subscription with a new name.
  if not found and p_linked is not null then
    select * into v_sub from plus_subscriptions where play_token = p_linked and env = p_env for update;
    if found then update plus_subscriptions set play_token = p_play, play_sku = p_sku where id = v_sub.id returning * into v_sub; end if;
  end if;
  if v_sub.id is null then
    if not v_live then return json_build_object('result', 'no_intent'); end if;
    select * into v_want from play_intent_of(p_user, p_env, p_sku, p_intent);
    if v_want.id is null or v_want.plan not in ('plus', 'parche') then return json_build_object('result', 'no_intent'); end if;
    perform 1 from auth.users where id = v_want.user_id for update;
    if exists (select 1 from plus_subscriptions where user_id = v_want.user_id and env = p_env and status <> 'canceled') then return json_build_object('result', 'already_subscribed'); end if;
    update play_intents set used_at = now() where id = v_want.id;
    insert into plus_subscriptions (user_id, env, plan, code, method, label, payer_email, amount_cents, consent, play_token, play_sku, play_extra)
    values (v_want.user_id, p_env, v_want.plan, case when v_want.plan = 'parche' then substr(translate(encode(gen_random_bytes(12), 'hex'), '01', 'xz'), 1, 8) end,
            'PLAY', 'Google Play', 'google-play', v_want.amount_cents, jsonb_build_object('store', 'play', 'at', v_want.created_at, 'sku', p_sku), p_play, p_sku,
            coalesce((select greatest(until - now(), interval '0') from plus_members where user_id = v_want.user_id), interval '0'))
    returning * into v_sub;
    if p_trial then insert into plus_trials (env, key, user_id) values (p_env, 'play:' || md5(p_play), v_sub.user_id) on conflict do nothing; end if;
  end if;
  if v_sub.env <> p_env then return json_build_object('result', 'no_intent'); end if;

  v_old := v_sub.play_expires;
  v_until := p_expires + v_sub.play_extra;
  if v_live and (v_old is null or p_expires > v_old) then
    insert into plus_members (user_id, until, note) values (v_sub.user_id, now(), 'google play') on conflict (user_id) do nothing;
    v_from := greatest(coalesce(v_old + v_sub.play_extra, now() + v_sub.play_extra), now());
    update plus_members set until = greatest(until, v_until), updated_at = now() where user_id = v_sub.user_id;
    if p_order is not null and not p_trial then
      insert into plus_payments (reference, user_id, subscription_id, env, kind, plan, amount_cents, status, store, wompi_id, play_sku, covers_from, covers_until, settled_at)
      values (pay_new_reference(), v_sub.user_id, v_sub.id, p_env, 'monthly', v_sub.plan, v_sub.amount_cents, 'approved', 'play', left(p_order, 100), p_sku, v_from, v_until, now())
      on conflict do nothing;
    end if;
  elsif v_old is not null and p_expires < v_old - interval '1 minute' and p_expires <= now() + interval '1 minute' then
    -- Google took it back before its date (a refund): what was left goes too.
    update plus_members set until = greatest(now(), until - (v_old - greatest(p_expires, now()))), updated_at = now() where user_id = v_sub.user_id and until > now();
    v_until := now();
  end if;
  if v_sub.plan = 'parche' and (v_live or v_until <= now()) then
    insert into plus_members (user_id, until, note) select user_id, v_until, 'parche' from plus_seats where subscription_id = v_sub.id and left_at is null and v_live
    on conflict (user_id) do update set until = greatest(plus_members.until, excluded.until), updated_at = now();
    if not v_live and v_old is not null then
      update plus_members m set until = now(), updated_at = now() from plus_seats t where t.subscription_id = v_sub.id and m.user_id = t.user_id and m.until > now() and m.until = v_old + v_sub.play_extra;
    end if;
  end if;

  v_status := case when p_state = 'ACTIVE' then case when p_trial then 'trial' else 'active' end
                   when p_state in ('IN_GRACE_PERIOD', 'ON_HOLD', 'PAUSED') then 'past_due' else 'canceled' end;
  if v_status <> 'canceled' and exists (select 1 from plus_subscriptions where user_id = v_sub.user_id and env = p_env and status <> 'canceled' and id <> v_sub.id) then
    v_status := 'canceled'; -- two at once: the other one stays the one shown, and this one still gives what it paid
  end if;
  update plus_subscriptions set status = v_status, play_expires = coalesce(p_expires, play_expires), checked_at = now(),
         next_charge_at = case when v_status <> 'canceled' then coalesce(p_expires, next_charge_at) end,
         canceled_at = case when v_status = 'canceled' then coalesce(canceled_at, now()) end,
         cancel_reason = case when v_status = 'canceled' then coalesce(cancel_reason, case when p_state = 'CANCELED' then 'user' else 'declined' end) end
   where id = v_sub.id;
  return json_build_object('result', 'ok', 'status', v_status, 'until', (select until from plus_members where user_id = v_sub.user_id and until > now()));
end $$;

-- What to ask Google about: a person's own (p_user, when the last look is not recent), or, every hour, renewals that are
-- due, payments still waiting, and everything else once a day.
create or replace function public.play_due(p_token text, p_env text, p_user uuid default null, p_limit int default 10)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform pay_guard(p_token);
  return coalesce((select json_agg(json_build_object('kind', kind, 'play', play, 'sku', sku, 'user', user_id)) from (
    select * from (
      select 'sub' as kind, play_token as play, play_sku as sku, user_id, checked_at as seen from plus_subscriptions
       where method = 'PLAY' and env = p_env and (status <> 'canceled' or play_expires > now())
         and case when p_user is not null then user_id = p_user and coalesce(checked_at, '-infinity') < now() - interval '5 minutes'
                  else (status <> 'canceled' and next_charge_at <= now() + interval '5 minutes' and coalesce(checked_at, '-infinity') < now() - interval '30 minutes')
                       or coalesce(checked_at, '-infinity') < now() - interval '1 day' end
      union all
      select 'once', play_token, play_sku, user_id, created_at from plus_payments
       where store = 'play' and play_token is not null and status = 'pending' and env = p_env and (p_user is null or user_id = p_user)) a
     order by seen nulls first limit least(greatest(coalesce(p_limit, 10), 1), 100)) x), '[]'::json);
end $$;

-- The live subscription of this account that Google charges, or null.
create or replace function public.play_own(p_token text, p_user uuid, p_env text)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform pay_guard(p_token);
  return (select json_build_object('token', play_token, 'sku', play_sku, 'until', (select until from plus_members where user_id = p_user and until > now()))
            from plus_subscriptions where user_id = p_user and env = p_env and method = 'PLAY' and status <> 'canceled');
end $$;

-- Google gave the money back for one order. A month of a subscription is only marked: play_sub already moves its dates.
create or replace function public.play_void(p_token text, p_env text, p_order text)
returns json language plpgsql security definer set search_path = public as $$
declare v_pay plus_payments;
begin
  perform pay_guard(p_token);
  select * into v_pay from plus_payments where store = 'play' and wompi_id = p_order and env = p_env and status = 'approved';
  if not found then return json_build_object('result', 'already'); end if;
  if v_pay.subscription_id is null and v_pay.kind = 'once' then return pay_settle(p_token, v_pay.reference, p_order, 'VOIDED', null, p_env); end if;
  update plus_payments set status = 'voided', settled_at = now() where id = v_pay.id;
  return json_build_object('result', 'voided');
end $$;

-- 0059's functions, now knowing that some payments are Google's. Only the lines about `store` and 'PLAY' are new.
create or replace function public.pay_state(p_token text, p_user uuid, p_env text)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform pay_guard(p_token);
  return json_build_object(
    'until', (select until from plus_members where user_id = p_user and until > now()),
    'trial', pay_can_try(p_user, p_env),
    'plan', (select json_build_object('id', plan, 'from', covers_from, 'until', covers_until, 'meta', meta) from plus_payments
              where user_id = p_user and env = p_env and status = 'approved' and covers_until > now() and plan in ('examen', 'ruta')
              order by covers_from <= now() desc, covers_from limit 1),
    'ruta', exists (select 1 from plus_payments where user_id = p_user and env = p_env and status = 'approved' and plan = 'ruta' and covers_from > now() - interval '330 days'),
    'seat', (select json_build_object('owner', pay_first_name(s.user_id), 'live', s.status <> 'canceled') from plus_seats t join plus_subscriptions s on s.id = t.subscription_id
              where t.user_id = p_user and t.left_at is null and s.env = p_env and (s.status <> 'canceled' or exists (select 1 from plus_members where user_id = p_user and until > now()))),
    'sub', (select json_build_object('plan', plan, 'code', case when status in ('active', 'past_due') then code end,
                                     'seats', case when plan = 'parche' then coalesce((select json_agg(json_build_object('id', t.user_id, 'name', pay_first_name(t.user_id)) order by t.joined_at)
                                                                               from plus_seats t where t.subscription_id = plus_subscriptions.id and t.left_at is null), '[]'::json) end,
                                     'free', case when plan = 'parche' then greatest(3 - pay_seats_taken(id), 0) end,
                                     'status', status, 'method', method, 'sku', play_sku, 'label', label, 'email', payer_email, 'amount', amount_cents,
                                     'next', next_charge_at, 'since', created_at, 'reason', cancel_reason)
              from plus_subscriptions where user_id = p_user and env = p_env order by (status <> 'canceled') desc, created_at desc limit 1),
    'pending', coalesce((select json_agg(json_build_object('reference', reference, 'wompi_id', wompi_id, 'kind', kind, 'at', created_at) order by created_at desc)
                 from (select * from plus_payments where user_id = p_user and env = p_env and status = 'pending' and store = 'wompi' order by created_at desc limit 5) x), '[]'::json),
    'play_waiting', exists (select 1 from plus_payments where user_id = p_user and env = p_env and status = 'pending' and store = 'play'),
    'last', (select json_build_object('status', status, 'kind', kind, 'plan', plan, 'detail', detail, 'amount', amount_cents, 'at', created_at)
               from plus_payments where user_id = p_user and env = p_env order by created_at desc limit 1));
end $$;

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
     where s.env = p_env and s.method <> 'PLAY' and s.status in ('trial', 'active', 'past_due') and (s.next_charge_at <= now() or (s.status = 'active' and s.next_charge_at <= now() + interval '2 hours'
                    and (s.next_charge_at at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date))
       and not exists (select 1 from plus_payments p where p.subscription_id = s.id and p.status = 'pending')
     order by s.next_charge_at limit least(greatest(coalesce(p_limit, 20), 1), 200) for update skip locked
  loop
    v_ref := pay_new_reference();
    insert into plus_payments (reference, user_id, subscription_id, env, kind, plan, amount_cents)
    values (v_ref, v_sub.user_id, v_sub.id, p_env, 'monthly', v_sub.plan, v_sub.amount_cents) on conflict do nothing;
    if found then
      v_out := v_out || jsonb_build_object('reference', v_ref, 'source_id', v_sub.source_id, 'method', v_sub.method, 'amount', v_sub.amount_cents, 'email', v_sub.payer_email);
    end if;
  end loop;
  return v_out::json;
end $$;

create or replace function public.pay_pending(p_token text, p_env text, p_limit int default 20)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform pay_guard(p_token);
  return coalesce((select json_agg(json_build_object('reference', reference, 'wompi_id', wompi_id, 'kind', kind, 'hours', extract(epoch from now() - created_at) / 3600))
    from (select * from plus_payments where env = p_env and status = 'pending' and store = 'wompi' and created_at < now() - interval '10 minutes'
           order by random() limit least(greatest(coalesce(p_limit, 20), 1), 200)) x), '[]'::json);
end $$;

-- Google's own are stopped at Google (worker/play.js), and play_sub writes it down.
create or replace function public.pay_cancel(p_token text, p_user uuid)
returns json language plpgsql security definer set search_path = public as $$
declare v_out json;
begin
  perform pay_guard(p_token);
  with done as (
    update plus_subscriptions set status = 'canceled', canceled_at = now(), cancel_reason = 'user', next_charge_at = null
     where user_id = p_user and status <> 'canceled' and method <> 'PLAY' returning source_id, env)
  select coalesce(json_agg(json_build_object('source_id', source_id, 'env', env)), '[]'::json) into v_out from done;
  return json_build_object('sources', v_out, 'until', (select until from plus_members where user_id = p_user and until > now()));
end $$;

-- Deleting one's own account ---------------------------------------------------------------------------------------------
create table if not exists public.account_deletions (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  asked_at timestamptz not null default now()
);
alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from anon, authenticated;

-- p_what: 'state', 'ask' or 'undo'. Returns { asked, on, school }: `on` is the day it is deleted; school: a person has to do it.
create or replace function public.my_account_deletion(p_what text default 'state')
returns json language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_at timestamptz; v_school boolean;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if p_what = 'ask' then
    if exists (select 1 from plus_subscriptions where user_id = v_uid and status <> 'canceled') then raise exception 'cancel_first'; end if;
    insert into account_deletions (user_id) values (v_uid) on conflict do nothing;
  elsif p_what = 'undo' then delete from account_deletions where user_id = v_uid; end if;
  select asked_at into v_at from account_deletions where user_id = v_uid;
  v_school := coalesce((select role <> 'student' from profiles where id = v_uid), false) or exists (select 1 from course_members where profile_id = v_uid);
  return json_build_object('asked', v_at, 'on', v_at + interval '7 days', 'school', v_school);
end $$;
revoke all on function public.my_account_deletion(text) from public, anon;
grant execute on function public.my_account_deletion(text) to authenticated;

-- Hourly, from the worker. One at a time, so an account that cannot be deleted stops nobody else.
create or replace function public.account_deletions_run(p_token text)
returns int language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_email text; v_done int := 0;
begin
  perform pay_guard(p_token);
  for v_id in select d.user_id from account_deletions d join profiles p on p.id = d.user_id
    where d.asked_at < now() - interval '7 days' and p.role = 'student' and not exists (select 1 from course_members c where c.profile_id = d.user_id)
      and not exists (select 1 from plus_subscriptions s where s.user_id = d.user_id and s.status <> 'canceled')
      and not exists (select 1 from app_admins a where a.user_id = d.user_id) limit 20
  loop
    begin
      delete from proctor_events where profile_id = v_id;
      select lower(email) into v_email from auth.users where id = v_id;
      delete from growth_leads where lower(email) = v_email;
      delete from launch_waitlist where lower(email) = v_email;
      delete from growth_event_signups where user_id = v_id or lower(email) = v_email;
      delete from practice_usage where user_id = v_id;
      delete from exam_downloads where user_id = v_id;
      delete from auth.users where id = v_id;
      v_done := v_done + 1;
    exception when foreign_key_violation then raise warning 'account_deletions: % is still referenced', v_id; end;
  end loop;
  return v_done;
end $$;

-- What is waiting for a person (someone in a course, a teacher), for the team.
create or replace function public.admin_deletions()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not am_admin() then raise exception 'not_admin'; end if;
  return coalesce((select json_agg(json_build_object('name', p.full_name, 'email', p.email, 'role', p.role, 'at', d.asked_at) order by d.asked_at)
    from account_deletions d left join profiles p on p.id = d.user_id
   where p.role <> 'student' or exists (select 1 from course_members c where c.profile_id = d.user_id)), '[]'::json);
end $$;
revoke all on function public.admin_deletions() from public, anon;
grant execute on function public.admin_deletions() to authenticated;

revoke all on function public.play_intent_of(uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.play_start(text, uuid, text, text, text, int, timestamptz, int, jsonb), public.play_once(text, uuid, text, text, text, text, text, uuid),
  public.play_sub(text, uuid, text, text, text, text, timestamptz, text, boolean, text, uuid), public.play_due(text, text, uuid, int), public.play_void(text, text, text), public.play_own(text, uuid, text),
  public.account_deletions_run(text) from public, authenticated;
grant execute on function public.play_start(text, uuid, text, text, text, int, timestamptz, int, jsonb), public.play_once(text, uuid, text, text, text, text, text, uuid),
  public.play_sub(text, uuid, text, text, text, text, timestamptz, text, boolean, text, uuid), public.play_due(text, text, uuid, int), public.play_void(text, text, text), public.play_own(text, uuid, text),
  public.account_deletions_run(text) to anon;

notify pgrst, 'reload schema';
