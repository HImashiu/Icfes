// Paying for Cóndor Plus every month with Wompi (docs.wompi.co, read 2026-12-26). Database side: migration 0059.
//
// Card numbers never come here. Wompi's own window (WidgetCheckout, "tokenize") takes the card or the Nequi account in
// the browser and gives a token; this worker turns it into a payment source and charges it once a month.
//
//   GET  /app/api/pay/me         what this account has, and what it needs to pay (price, public key, Wompi's contracts)
//   POST /app/api/pay/subscribe  { token, type, email, amount, accept, trial } → payment source + first month, or the free
//                                days first (PRICES.trialDays) when this account and this card have not had them
//                                plan: "plus", or "parche" (four people, no free days)
//   POST /app/api/pay/month      { email, amount, accept, plan, cal, target } → address of Wompi's checkout (PSE and the
//                                rest) for one payment: a month (plus), until the exam (examen) or twelve weeks (ruta)
//   POST /app/api/pay/join       { code } → a place in someone's parche
//   POST /app/api/pay/leave      { who } → leaves the parche; with `who`, its payer takes that person out
//   POST /app/api/pay/guarantee  {} → how the guarantee of a Ruta 300+ is going (src/lib/guarantee.js, migration 0061)
//   POST /app/api/pay/claim      { score, choice, email } → asks for it
//   POST /app/api/pay/cancel     stops the monthly charge; the paid month stays. Works even with payments turned off
//   POST /app/api/pay/events     Wompi's webhook (its address goes in comercios.wompi.co)
//   GET  /app/api/pay/back       where Wompi sends people back to; only opens Planes. Says nothing about the payment
//   POST /app/api/pay/playbuy, playdone, GET me?store=play: selling in the Android app with Google Play (worker/play.js)
//   cron, hourly                 charges what is due and asks Wompi about payments nobody answered
//
// Secrets (npx wrangler secret put NAME): WOMPI_PUBLIC, WOMPI_PRIVATE, WOMPI_EVENTS, WOMPI_INTEGRITY and PAY_TOKEN
// (growth_secrets.pay_worker). The keys choose the environment: pub_test_… is Wompi's test money, pub_prod_… is real.
//
// Who can pay: with test keys, or while PRICES.published is false (src/lib/plans.js), only accounts in app_admins.
// What Wompi's webhook, the redirect or the browser say is never trusted: every payment is read again from Wompi.
import { GUARANTEE } from "../src/lib/guarantee.js";
import { checkGuarantee } from "../src/lib/guaranteeCheck.js";
import { PRICES, RUTA_TARGETS, quoteOf } from "../src/lib/plans.js";
import { SUBSCRIPTIONS, planOfSku, skuOf } from "../src/lib/playProducts.js";
import { TOKEN, playAccount, playCancel, playCron, playRefresh, playSync } from "./play.js";

const EMAIL = /^[^\s@]{1,80}@[^\s@]{1,80}\.[^\s@]{2,24}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TYPES = new Set(["CARD", "NEQUI"]);
const KEYS = { WOMPI_PUBLIC: /^pub_(test|prod)_/, WOMPI_PRIVATE: /^prv_(test|prod)_/, WOMPI_EVENTS: /^(test|prod)_events_/, WOMPI_INTEGRITY: /^(test|prod)_integrity_/ };

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});
const log = (o) => console.log(JSON.stringify({ pay: 1, ...o }));
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// { mode: "test" | "prod", … } or { missing: [names] } when a key is absent, malformed or from the other environment.
export function payConfig(env) {
  const modes = {};
  const missing = [];
  for (const [name, re] of Object.entries(KEYS)) {
    const m = String(env[name] ?? "").trim().match(re);
    if (m) modes[name] = m[1]; else missing.push(name);
  }
  if (!env.PAY_TOKEN) missing.push("PAY_TOKEN");
  if (missing.length) return { missing };
  const mode = modes.WOMPI_PUBLIC;
  const other = Object.keys(modes).filter((k) => modes[k] !== mode);
  if (other.length) return { missing: other };
  const v = (k) => String(env[k]).trim();
  return {
    mode, api: `https://${mode === "prod" ? "production" : "sandbox"}.wompi.co/v1`,
    pub: v("WOMPI_PUBLIC"), prv: v("WOMPI_PRIVATE"), events: v("WOMPI_EVENTS"), integrity: v("WOMPI_INTEGRITY"),
  };
}

export const integrityOf = (reference, cents, secret, currency = "COP") => sha256(`${reference}${cents}${currency}${secret}`);

// Wompi signs an event with the values it lists in signature.properties (paths inside data), the timestamp and our
// events secret.
export async function validEvent(event, secret) {
  const sig = event?.signature;
  if (!Array.isArray(sig?.properties) || !sig.properties.length || typeof sig.checksum !== "string") return false;
  const values = sig.properties.map((p) => String(p).split(".").reduce((o, k) => (o != null && Object.hasOwn(Object(o), k) ? o[k] : undefined), event.data));
  if (values.some((x) => x === undefined)) return false;
  const want = await sha256(`${values.join("")}${event.timestamp}${secret}`);
  const got = sig.checksum.toLowerCase();
  let diff = want.length ^ got.length;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ (got.charCodeAt(i) || 0);
  return diff === 0;
}

class RpcError extends Error {}
async function rpc(env, name, args) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: env.PAY_TOKEN, ...args }),
  });
  if (!r.ok) throw new RpcError((await r.json().catch(() => null))?.message ?? `rpc_${r.status}`);
  return r.status === 204 ? null : r.json();
}

// { ok, status, data, error }. status 0: no answer from Wompi, so nobody knows whether it was done.
async function wompi(cfg, path, { method = "GET", body, headers = {} } = {}) {
  try {
    const r = await fetch(`${cfg.api}${path}`, {
      method, headers: { Authorization: `Bearer ${cfg.prv}`, ...(body && { "Content-Type": "application/json" }), ...headers },
      ...(body && { body: JSON.stringify(body) }),
    });
    const out = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, data: out?.data ?? null, error: out?.error ?? null };
  } catch { return { ok: false, status: 0, data: null, error: null }; }
}

const reasonOf = (error) => {
  if (!error) return null;
  if (error.reason) return String(error.reason).slice(0, 180);
  const m = error.messages;
  return m && typeof m === "object" ? Object.entries(m).map(([k, v]) => `${k}: ${[v].flat().join(", ")}`).join("; ").slice(0, 180) : null;
};

const voidSource = async (cfg, id) => { if (id) { const r = await wompi(cfg, `/payment_sources/${id}/void`, { method: "PUT" }); if (!r.ok) log({ void: "failed", status: r.status }); } };

// Writes down what Wompi says about one of its transactions.
async function settle(env, cfg, tx) {
  if (!tx?.reference || !tx.status || (tx.currency && tx.currency !== "COP")) return { result: "mismatch" };
  const r = await rpc(env, "pay_settle", {
    p_reference: tx.reference, p_wompi_id: tx.id ? String(tx.id) : null, p_status: tx.status, p_amount: tx.amount_in_cents ?? null,
    p_env: cfg.mode, p_detail: tx.status_message ?? null,
  });
  if (["mismatch", "duplicate", "unknown_status"].includes(r?.result)) log({ check: r.result, reference: tx.reference, id: tx.id });
  if (r?.void_source) await voidSource(cfg, r.void_source);
  return r;
}
const failed = (env, cfg, reference, detail) => settle(env, cfg, { reference, status: "ERROR", status_message: detail });

// Asks Wompi about a payment that is still waiting. Returns true when it got its final answer.
async function recheck(env, cfg, p, hours = 0) {
  let tx = null;
  if (p.wompi_id) tx = (await wompi(cfg, `/transactions/${encodeURIComponent(p.wompi_id)}`)).data;
  else {
    const r = await wompi(cfg, `/transactions?reference=${encodeURIComponent(p.reference)}`);
    if (!r.ok) return false;
    const all = [r.data ?? []].flat().filter((t) => t?.reference === p.reference);
    tx = all.find((t) => t.status === "APPROVED") ?? all.find((t) => t.status === "PENDING") ?? all[0] ?? null;
    // Wompi never heard of it: a charge that did not leave, or a checkout nobody finished.
    if (!tx) { if (hours >= (p.kind === "once" ? 24 : 1)) { await failed(env, cfg, p.reference, "sin_pago"); return true; } return false; }
  }
  if (!tx || tx.reference !== p.reference) return false;
  const r = await settle(env, cfg, tx);
  return tx.status !== "PENDING" && r?.result !== "mismatch";
}

// One charge to a saved payment source. The payment row already exists, so a lost answer is found again by reference.
async function charge(env, cfg, { reference, source_id: source, method, amount, email }, accept = null) {
  const r = await wompi(cfg, "/transactions", {
    method: "POST",
    body: {
      amount_in_cents: amount, currency: "COP", reference, signature: await integrityOf(reference, amount, cfg.integrity), customer_email: email,
      payment_source_id: source, recurrent: true, ...(method === "CARD" && { payment_method: { installments: 1 } }),
      ...(accept && { acceptance_token: accept.terms, accept_personal_auth: accept.data }),
    },
  });
  if (r.ok && r.data?.id) {
    await rpc(env, "pay_sent", { p_reference: reference, p_wompi_id: String(r.data.id) });
    if (r.data.status && r.data.status !== "PENDING") await settle(env, cfg, r.data);
    return { id: String(r.data.id), status: r.data.status ?? "PENDING" };
  }
  // A plain refusal is final. No answer, a server error, a problem with our own keys or "that reference exists" is not:
  // the hourly check decides.
  if (r.status >= 400 && r.status < 500 && ![401, 403, 408, 409, 429].includes(r.status) && !/referen/i.test(reasonOf(r.error) ?? "")) {
    await failed(env, cfg, reference, reasonOf(r.error));
    log({ charge: "refused", status: r.status, why: reasonOf(r.error) });
    return { id: null, status: "ERROR" };
  }
  log({ charge: "no_answer", status: r.status });
  return { id: null, status: "PENDING" };
}

// Wompi's two contracts, which the person has to accept before paying.
async function contracts(cfg) {
  const r = await wompi(cfg, "/merchants/info", { headers: { "x-merchant-public-key": cfg.pub, Authorization: `Bearer ${cfg.pub}` } });
  const a = r.data?.presigned_acceptance, b = r.data?.presigned_personal_data_auth;
  return a?.acceptance_token && b?.acceptance_token ? { terms: { token: a.acceptance_token, link: a.permalink }, data: { token: b.acceptance_token, link: b.permalink } } : null;
}

async function bodyOf(request) {
  const text = await request.text();
  if (text.length > 20000) return null;
  try { const b = JSON.parse(text); return b && typeof b === "object" ? b : null; } catch { return null; }
}

const ERRORS = { no_code: 404, already_in: 409, other_parche: 409, full: 409, already_claimed: 409, no_ruta: 404, not_met: 409, already_subscribed: 409, trial_used: 409, too_many: 429, bad_payment: 400, no_user: 401 };

// deps: { userOf, underLimit, grade } from worker/index.js (grade: (slug, answers) => score of a whole session); prices, wait: for tests.
export async function payRoute(request, env, url, { userOf, underLimit, grade, prices = PRICES, wait = 1500 }) {
  const what = url.pathname.match(/^\/app\/api\/pay\/([a-z]+)$/)?.[1];
  if (!what) return null;
  if (what === "back") return new Response(null, { status: 302, headers: { Location: `${url.origin}/app/#planes`, "Cache-Control": "no-store" } });
  const cfg = payConfig(env);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json(503, { error: "not_configured" });
  if (what === "events") return events(request, env, cfg);

  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!(await underLimit(env.EXAM_IP_RATE, `ip:${ip}`))) return json(429, { error: "too_many_requests" });
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length > 4096 || token.split(".").length !== 3) return json(401, { error: "sign_in_required" });
  const user = await userOf(token, env);
  if (!user || user.guest) return json(401, { error: "sign_in_required" });
  if (!(await underLimit(env.EXAM_USER_RATE, `pay:${user.id}`))) return json(429, { error: "too_many_requests" });
  if (request.method !== (what === "me" ? "GET" : "POST")) return json(405, { error: "method" });

  const isAdmin = async () => {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/am_admin`, { method: "POST", headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
    return r.ok && (await r.json().catch(() => false)) === true;
  };
  const everyone = prices.published && cfg.mode === "prod";
  const admin = everyone && what !== "playdone" ? false : await isAdmin();
  const open = everyone || admin;
  // Only an admin is told that something is missing; for everybody else payments simply do not exist yet.
  if (cfg.missing) return what === "me" ? json(200, open && !everyone ? { on: false, missing: cfg.missing } : { on: false }) : json(404, { error: "off" });

  const play = { rpc: (name, args) => rpc(env, name, args), mode: cfg.mode, admin };
  try {
    if (what === "me") {
      const state = async () => rpc(env, "pay_state", { p_user: user.id, p_env: cfg.mode });
      let s = await state();
      if ((s.sub?.method === "PLAY" || s.play_waiting) && (await playRefresh(env, play, user.id).catch(() => 0))) s = await state();
      if (s.pending?.length) { await Promise.all(s.pending.map((p) => recheck(env, cfg, p).catch(() => false))); s = await state(); }
      const live = s.sub && s.sub.status !== "canceled";
      const out = { on: open, test: cfg.mode === "test", until: s.until, sub: s.sub, last: s.last, plan: s.plan ?? null, seat: s.seat ?? null, ruta: s.ruta === true, waiting: s.play_waiting === true || (s.pending ?? []).some((p) => p.wompi_id), amount: quoteOf("plus", {}, prices).cents, trial: s.trial && !live ? prices.trialDays ?? 0 : 0 };
      // Inside the Android app Google sells: nothing of Wompi's goes there. `on` waits for Google's key.
      if (url.searchParams.get("store") === "play") {
        const ready = Boolean(playAccount(env));
        return json(200, { ...out, store: "play", on: open && ready, amount: undefined, ...(open && !everyone && !ready && { missing: ["PLAY_ACCOUNT"] }) });
      }
      if (open && !live) out.accept = await contracts(cfg);
      if (open) out.key = cfg.pub;
      return json(200, out);
    }

    if (what === "cancel") {
      const own = playAccount(env) ? await rpc(env, "play_own", { p_user: user.id, p_env: cfg.mode }) : null;
      if (own) {
        if (!(await playCancel(env, play, { id: user.id, ...own }))) return json(502, { error: "try_again" });
        return json(200, { until: own.until ?? null });
      }
      const r = await rpc(env, "pay_cancel", { p_user: user.id });
      for (const s of r?.sources ?? []) if (s.env === cfg.mode) await voidSource(cfg, s.source_id);
      return json(200, { until: r?.until ?? null });
    }

    // What was sold is honoured even with payments turned off.
    if (what === "guarantee" || what === "claim") {
      const did = await rpc(env, "pay_ruta", { p_user: user.id, p_env: cfg.mode });
      if (!did) return json(404, { error: "no_ruta" });
      const runs = (await Promise.all((did.runs ?? []).map(async (r) => {
        const s = await grade(r.slug, r.answers).catch(() => null);
        return s?.keyed ? { slug: r.slug, at: new Date(r.at).getTime(), minutes: r.minutes, total: s.total, answered: s.answered, perArea: s.perArea } : null;
      }))).filter(Boolean);
      const g = checkGuarantee({ ruta: did.ruta, weeks: did.weeks ?? [], runs, claim: did.claim });
      if (what === "guarantee") return json(200, { ...g, from: did.ruta.from });
      const b = await bodyOf(request);
      const email = String(b?.email ?? "").trim();
      if (!EMAIL.test(email)) return json(400, { error: "bad_email" });
      if (!Number.isInteger(b.score) || b.score < 0 || b.score >= GUARANTEE.score || !["refund", "time"].includes(b.choice)) return json(400, { error: "bad_request" });
      if (g.claim) return json(409, { error: "already_claimed" });
      if (!g.canClaim) return json(409, { error: "not_met" });
      await rpc(env, "pay_claim", { p_user: user.id, p_env: cfg.mode, p_payment: did.ruta.payment, p_score: b.score, p_choice: b.choice, p_email: email,
        p_evidence: { exam: g.exam, weeks: did.weeks, scores: g.scores, runs: runs.map(({ slug, at, minutes, answered }) => ({ slug, at, minutes, answered })) } });
      return json(200, { ok: true });
    }

    if (what === "leave") {
      const b = await bodyOf(request);
      const who = b?.who ?? null;
      if (who !== null && !UUID.test(who)) return json(400, { error: "bad_request" });
      return json(200, { left: await rpc(env, "pay_leave", { p_user: user.id, p_env: cfg.mode, p_who: who }) });
    }
    if (what === "join") {
      if (!open) return json(404, { error: "off" });
      const code = String((await bodyOf(request))?.code ?? "").slice(0, 40);
      return json(200, await rpc(env, "pay_join", { p_user: user.id, p_env: cfg.mode, p_code: code }));
    }

    // A purchase already made is always looked at, even with prices taken down: somebody paid it.
    if (what === "playdone") {
      const b = await bodyOf(request);
      if (!playAccount(env)) return json(404, { error: "off" });
      if (!planOfSku(b?.sku) || !TOKEN.test(b.token ?? "")) return json(400, { error: "bad_request" });
      return json(200, await playSync(env, play, { user: user.id, sku: b.sku, token: b.token }));
    }
    if (what === "playbuy") {
      const b = await bodyOf(request);
      if (!open || !playAccount(env)) return json(404, { error: "off" });
      if (![...SUBSCRIPTIONS, "examen", "ruta"].includes(b?.plan) || (b.plan === "ruta" && !RUTA_TARGETS.includes(b.target))) return json(400, { error: "bad_payment" });
      const has = b.plan === "examen" ? (await rpc(env, "pay_state", { p_user: user.id, p_env: cfg.mode })).until : null;
      const quote = quoteOf(b.plan, { cal: b.cal, from: has && new Date(has) > new Date() ? new Date(has) : new Date(), at: new Date() }, prices);
      if (!quote) return json(409, { error: "not_offered" });
      if (b.amount !== quote.cents) return json(409, { error: "price_changed" });
      const sku = skuOf(b.plan, quote.cents);
      const intent = await rpc(env, "play_start", { p_user: user.id, p_env: cfg.mode, p_sku: sku, p_plan: b.plan, p_amount: quote.cents,
        p_until: quote.until?.toISOString() ?? null, p_days: quote.days ?? null, p_meta: b.plan === "examen" ? { cal: b.cal } : b.plan === "ruta" ? { target: b.target } : null });
      return json(200, { sku, intent });
    }

    if (what !== "subscribe" && what !== "month") return json(404, { error: "not_found" });
    if (!open) return json(404, { error: "off" });
    const b = await bodyOf(request);
    const email = String(b?.email ?? "").trim();
    if (!b || !EMAIL.test(email)) return json(400, { error: "bad_email" });
    if (!b.accept?.terms || !b.accept?.data || b.accept.adult !== true) return json(400, { error: "not_accepted" });
    const plan = b.plan ?? "plus";
    if (!(what === "month" ? ["plus", "examen", "ruta"] : ["plus", "parche"]).includes(plan)) return json(400, { error: "bad_payment" });
    if (plan === "ruta" && !RUTA_TARGETS.includes(b.target)) return json(400, { error: "bad_payment" });
    // Whoever already has Plus pays the exam plan only from the day that ends.
    const has = plan === "examen" ? (await rpc(env, "pay_state", { p_user: user.id, p_env: cfg.mode })).until : null;
    const quote = quoteOf(plan, { cal: b.cal, from: has && new Date(has) > new Date() ? new Date(has) : new Date(), at: new Date() }, prices);
    if (!quote) return json(409, { error: "not_offered" });
    const amount = quote.cents;
    if (b.amount !== amount) return json(409, { error: "price_changed" });
    const trial = b.trial === true && plan === "plus";
    const accept = { terms: String(b.accept.terms), data: String(b.accept.data) };
    const consent = { at: new Date().toISOString(), plan, amount, adult: true, ...(trial && { trial: prices.trialDays }), terms: String(b.accept.terms_link ?? "").slice(0, 300), data: String(b.accept.data_link ?? "").slice(0, 300), kind: what };

    if (what === "month") {
      const reference = await rpc(env, "pay_start", { p_user: user.id, p_env: cfg.mode, p_kind: "once", p_amount: amount, p_email: email, p_consent: consent, p_plan: plan,
        p_until: quote.until?.toISOString() ?? null, p_days: quote.days ?? null, p_meta: plan === "examen" ? { cal: b.cal } : plan === "ruta" ? { target: b.target } : null });
      const q = new URLSearchParams({
        "public-key": cfg.pub, currency: "COP", "amount-in-cents": String(amount), reference,
        "signature:integrity": await integrityOf(reference, amount, cfg.integrity), "redirect-url": `${url.origin}/app/api/pay/back`, "customer-data:email": email,
      });
      return json(200, { url: `https://checkout.wompi.co/p/?${q}` });
    }

    if (!TYPES.has(b.type) || typeof b.token !== "string" || b.token.length < 5 || b.token.length > 300) return json(400, { error: "bad_token" });
    // Before anything is saved at Wompi. pay_start checks again, with the account locked.
    const before = await rpc(env, "pay_state", { p_user: user.id, p_env: cfg.mode });
    if (before.sub && before.sub.status !== "canceled") return json(409, { error: "already_subscribed" });
    if (trial && !before.trial) return json(409, { error: "trial_used" });
    const src = await wompi(cfg, "/payment_sources", { method: "POST", body: { type: b.type, token: b.token, customer_email: email, acceptance_token: accept.terms, accept_personal_auth: accept.data } });
    if (!src.ok || !src.data?.id || (src.data.status && src.data.status !== "AVAILABLE")) {
      log({ source: "refused", status: src.status, why: reasonOf(src.error) });
      if (src.data?.id) await voidSource(cfg, src.data.id);
      return json(src.status === 0 || src.status >= 500 ? 502 : 402, { error: src.status === 0 || src.status >= 500 ? "wompi_down" : "method_refused" });
    }
    const pd = src.data.public_data ?? {};
    const four = String((b.type === "CARD" ? pd.last_four : pd.phone_number) ?? b.last ?? "").replace(/\D/g, "").slice(-4);
    const brand = b.type === "NEQUI" ? "Nequi" : String(pd.brand ?? b.brand ?? "Tarjeta").replace(/[^\p{L}\p{N} ]/gu, "").slice(0, 20) || "Tarjeta";
    const fields = { p_user: user.id, p_env: cfg.mode, p_amount: amount, p_email: email, p_consent: consent, p_source: src.data.id, p_method: b.type, p_label: `${brand}${four ? ` ${four}` : ""}` };
    if (trial && prices.trialDays) {
      // The same card gives the same fingerprint in any account. It cannot be turned back into the card.
      const who = b.type === "NEQUI" ? [pd.phone_number ?? four] : [pd.bin, four, pd.exp_month, pd.exp_year, String(pd.card_holder ?? b.holder ?? "").trim().toUpperCase()];
      const key = await sha256([env.PAY_TOKEN, b.type, ...who.map((x) => x ?? "")].join("|"));
      try { await rpc(env, "pay_try", { ...fields, p_days: prices.trialDays, p_key: key }); } catch (e) { await voidSource(cfg, src.data.id); throw e; }
      return json(200, { status: "trial" });
    }
    let reference;
    try {
      reference = await rpc(env, "pay_start", { ...fields, p_kind: "monthly", p_plan: plan });
    } catch (e) { await voidSource(cfg, src.data.id); throw e; }
    const c = await charge(env, cfg, { reference, source_id: src.data.id, method: b.type, amount, email }, accept);
    let status = c.status;
    for (let i = 0; i < 6 && status === "PENDING" && c.id; i++) {
      await sleep(wait);
      const tx = (await wompi(cfg, `/transactions/${encodeURIComponent(c.id)}`)).data;
      if (tx?.status && tx.status !== "PENDING" && tx.reference === reference) { await settle(env, cfg, tx); status = tx.status; }
    }
    return json(200, { status: status.toLowerCase() });
  } catch (e) {
    if (e instanceof RpcError && ERRORS[e.message]) return json(ERRORS[e.message], { error: e.message });
    log({ error: String(e?.message ?? e).slice(0, 200), at: what });
    return json(502, { error: "try_again" });
  }
}

async function events(request, env, cfg) {
  if (request.method !== "POST") return json(405, { error: "post_only" });
  if (cfg.missing) return json(404, { error: "off" });
  const e = await bodyOf(request);
  if (!e || !(await validEvent(e, cfg.events))) return json(401, { error: "bad_signature" });
  const id = e.event === "transaction.updated" ? e.data?.transaction?.id : null;
  if (!id) return json(200, { ok: true });
  // The signature does not cover the reference, so the payment is read from Wompi. Any failure here asks Wompi to try later.
  const tx = await wompi(cfg, `/transactions/${encodeURIComponent(id)}`);
  if (!tx.ok || !tx.data) { log({ event: "unread", status: tx.status }); return json(503, { error: "try_again" }); }
  try { const r = await settle(env, cfg, tx.data); return json(200, { ok: true, result: r?.result ?? null }); } catch (err) {
    log({ event: "unsaved", error: String(err?.message ?? err).slice(0, 200) });
    return json(503, { error: "try_again" });
  }
}

// Hourly. The amounts are small on purpose: Cloudflare's free plan allows 50 calls out per run, so 12 renewals an hour
// (288 a day). With more subscribers than that, use the paid plan and raise `limit`.
export async function payCron(env, { prices = PRICES, limit = 12 } = {}) {
  const cfg = payConfig(env);
  if (cfg.missing || !env.SUPABASE_URL) return { skipped: "not_configured" };
  await playCron(env, { rpc: (name, args) => rpc(env, name, args), mode: cfg.mode }).catch((e) => log({ play: "error", error: String(e?.message ?? e).slice(0, 200) }));
  const waiting = (await rpc(env, "pay_pending", { p_env: cfg.mode, p_limit: 6 })) ?? [];
  let answered = 0;
  for (const p of waiting) if (await recheck(env, cfg, p, p.hours).catch(() => false)) answered++;
  // With prices taken down, nobody's real money is touched.
  const due = cfg.mode === "prod" && !prices.published ? [] : (await rpc(env, "pay_due", { p_env: cfg.mode, p_limit: limit })) ?? [];
  let sent = 0;
  for (const d of due) try { if ((await charge(env, cfg, d)).id) sent++; } catch (e) { log({ renew: "error", error: String(e?.message ?? e).slice(0, 200) }); }
  if (waiting.length || due.length) log({ cron: 1, waiting: waiting.length, answered, due: due.length, sent });
  return { waiting: waiting.length, answered, due: due.length, sent };
}

// Accounts whose owner asked to delete them a week ago (migration 0063). It needs no payment keys, only PAY_TOKEN.
export async function deletionsCron(env) {
  if (!env.PAY_TOKEN || !env.SUPABASE_URL) return 0;
  const n = await rpc(env, "account_deletions_run", {});
  if (n) console.log(JSON.stringify({ deletions: n }));
  return n;
}
