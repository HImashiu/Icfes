// Selling Cóndor Plus inside the Android app (Google Play). Database side: migration 0063. How to set it up:
// docs/app-android.md.
//
// Google charges and says when; this worker only asks Google and writes down the answer. The phone gives a purchase
// token, which proves nothing until Google recognises it.
//
//   GET  /app/api/pay/me?store=play  the same as pay.js's `me`, without anything about Wompi
//   POST /app/api/pay/playbuy        { plan, cal, target, amount } → { sku, intent }: what Google's window has to sell
//   POST /app/api/pay/playdone       { sku, token } → { status }: asks Google and gives the Plus that was paid
//   cron, hourly                     renewals, payments that were waiting, refunds
//
// Secret PLAY_ACCOUNT: the JSON key of the service account that Play Console allows to see and manage orders.
// ANDROID_CERTS (optional): more SHA-256 fingerprints, besides PLAY_CERTS, that may open condoricfes.com as the app
// (/.well-known/assetlinks.json).
//
// A purchase that is not accepted ("acknowledged") in three days is given back by Google: that is what happens to one
// this server cannot match with what somebody asked for. With Wompi's test keys only Google's test purchases count;
// with the real ones, test purchases count only for the team.
import { PLAY_PACKAGE, TRIAL_OFFER, isSubscription, planOfSku } from "../src/lib/playProducts.js";

const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}`;
const CERT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
// Every key Google Play signs the app with: Play Console, Play app signing, «Copy all certificate fingerprints». They are
// public (any installed copy shows them). A phone gets the app signed with one or another, so all of them have to be here.
export const PLAY_CERTS = [
  "60:FD:CE:23:73:69:D5:A7:96:A8:F1:FC:12:A3:09:83:04:08:B4:DB:B4:9A:D0:4B:C4:98:AF:7A:88:26:96:7C",
  "A8:74:92:00:79:59:87:DC:B8:EE:F0:43:F9:6F:40:85:8B:34:3F:D8:A8:13:58:FD:66:EE:B3:CA:7A:ED:7B:13",
  "D4:BF:CE:A8:5B:17:E7:94:41:E2:48:AC:52:80:59:EA:72:A7:9F:4F:CB:3B:BC:B7:FF:A3:3D:46:EC:EF:35:49",
];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const TOKEN = /^[\w.-]{20,1500}$/;
const log = (o) => console.log(JSON.stringify({ play: 1, ...o }));

export function playAccount(env) {
  try {
    const a = JSON.parse(env.PLAY_ACCOUNT);
    return /\.iam\.gserviceaccount\.com$/.test(a.client_email) && /BEGIN PRIVATE KEY/.test(a.private_key) ? a : null;
  } catch { return null; }
}

const b64 = (x) => btoa(typeof x === "string" ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
let access = { for: null, token: null, until: 0 };
export async function googleToken(account, now = Date.now()) {
  if (access.for === account.client_email && access.until > now) return access.token;
  const at = Math.floor(now / 1000);
  const text = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify({ iss: account.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: at, exp: at + 3600 }))}`;
  const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----/g, "").replace(/\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const jwt = `${text}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(text)))}`;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
  const out = await r.json().catch(() => null);
  if (!r.ok || !out?.access_token) throw new Error(`google_sign_in_${r.status}`);
  access = { for: account.client_email, token: out.access_token, until: now + 50 * 60000 };
  return access.token;
}

// { ok, status, data }. status 0: Google did not answer.
async function google(env, path, { method = "GET", body } = {}) {
  try {
    const token = await googleToken(playAccount(env));
    const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body && { "Content-Type": "application/json" }) }, ...(body && { body: JSON.stringify(body) }) });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
  } catch (e) { log({ google: "no_answer", error: String(e?.message ?? e).slice(0, 120) }); return { ok: false, status: 0, data: null }; }
}

const seg = encodeURIComponent;
const uuidOr = (x) => (UUID.test(x ?? "") ? x : null);

// Reads one purchase from Google, writes it down and accepts it. Returns { status, until }:
//   active | trial | past_due | canceled | approved | pending | declined | refused | unread (Google did not answer)
export async function playSync(env, { rpc, mode, admin = false }, { user, sku, token }) {
  const sub = isSubscription(sku);
  const allowed = (test) => (mode === "test" ? test : !test || admin);
  if (sub) {
    const r = await google(env, `/purchases/subscriptionsv2/tokens/${seg(token)}`);
    if (!r.ok && ![404, 410].includes(r.status)) return { status: "unread" };
    const s = r.data ?? {};
    const item = r.ok ? (s.lineItems ?? []).find((x) => x.productId === sku) : null;
    if (r.ok && !item) { log({ check: "other_product", sku }); return { status: "refused" }; }
    if (r.ok && !allowed(Boolean(s.testPurchase))) { log({ check: "test_or_real", sku, test: Boolean(s.testPurchase) }); return { status: "refused" }; }
    const state = r.ok ? String(s.subscriptionState ?? "").replace("SUBSCRIPTION_STATE_", "") : "EXPIRED";
    if (state === "PENDING_PURCHASE_CANCELED") return { status: "declined" };
    const trial = Boolean(item?.offerPhase?.freeTrial) || (!item?.offerPhase && item?.offerDetails?.offerId === TRIAL_OFFER && !item?.latestSuccessfulOrderId?.includes(".."));
    const w = await rpc("play_sub", {
      p_user: user, p_env: mode, p_play: token, p_sku: sku, p_state: state, p_expires: item?.expiryTime ?? null, p_order: item?.latestSuccessfulOrderId ?? null,
      p_trial: trial, p_linked: s.linkedPurchaseToken ?? null, p_intent: uuidOr(s.externalAccountIdentifiers?.obfuscatedExternalProfileId),
    });
    if (w?.result === "pending") return { status: "pending" };
    if (w?.result !== "ok") { log({ check: w?.result, sku }); return { status: "refused", why: w?.result }; }
    if (s.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING" && ["ACTIVE", "IN_GRACE_PERIOD", "CANCELED"].includes(state)) {
      const a = await google(env, `/purchases/subscriptions/${seg(sku)}/tokens/${seg(token)}:acknowledge`, { method: "POST", body: {} });
      if (!a.ok) log({ accept: "failed", status: a.status, sku }); // the next look tries again; there are three days
    }
    return { status: w.status, until: w.until ?? null };
  }
  const r = await google(env, `/purchases/productsv2/tokens/${seg(token)}`);
  if (!r.ok && ![404, 410].includes(r.status)) return { status: "unread" };
  const p = r.data ?? {};
  const item = r.ok ? (p.productLineItem ?? []).find((x) => x.productId === sku) : null;
  if (r.ok && !item) { log({ check: "other_product", sku }); return { status: "refused" }; }
  if (r.ok && !allowed(Boolean(p.testPurchaseContext))) { log({ check: "test_or_real", sku, test: Boolean(p.testPurchaseContext) }); return { status: "refused" }; }
  const state = r.ok ? p.purchaseStateContext?.purchaseState : "CANCELLED";
  const w = await rpc("play_once", { p_user: user, p_env: mode, p_play: token, p_sku: sku, p_state: state ?? "PENDING", p_order: p.orderId ?? null, p_intent: uuidOr(p.obfuscatedExternalProfileId) });
  if (w?.result === "no_intent" || w?.result === "mismatch") { log({ check: w.result, sku }); return { status: "refused", why: w.result }; }
  // Used up at once, so the same plan can be bought again when it ends. It also accepts it.
  if (["approved", "already"].includes(w?.result) && state === "PURCHASED" && item?.productOfferDetails?.consumptionState !== "CONSUMPTION_STATE_CONSUMED") {
    const a = await google(env, `/purchases/products/${seg(sku)}/tokens/${seg(token)}:consume`, { method: "POST" });
    if (!a.ok) log({ accept: "failed", status: a.status, sku });
  }
  return { status: w?.result === "already" ? "approved" : w?.result ?? "unread", until: w?.until ?? null };
}

// Looks at everything of one person, or at what is due this hour.
export async function playRefresh(env, deps, user = null, limit = 5) {
  if (!playAccount(env)) return 0;
  const due = (await deps.rpc("play_due", { p_env: deps.mode, p_user: user, p_limit: limit })) ?? [];
  const seen = await Promise.all(due.map((d) => playSync(env, { ...deps, admin: true }, { user: d.user, sku: d.sku, token: d.play }).catch((e) => { log({ refresh: "error", error: String(e?.message ?? e).slice(0, 160) }); return null; })));
  return seen.filter((x) => x && x.status !== "unread").length;
}

// Stops the renewals at Google, as if done in Google Play. What is paid stays.
export async function playCancel(env, deps, user) {
  const r = await google(env, `/purchases/subscriptionsv2/tokens/${seg(user.token)}:cancel`, { method: "POST", body: { cancellationContext: { cancellationType: "USER_REQUESTED_STOP_RENEWALS" } } });
  if (!r.ok) return false;
  await playSync(env, { ...deps, admin: true }, { user: user.id, sku: user.sku, token: user.token });
  return true;
}

export async function playCron(env, deps) {
  if (!playAccount(env)) return { skipped: "not_configured" };
  const checked = await playRefresh(env, deps, null, 8);
  // Refunds of the last three days: asked every hour, written down once.
  const v = await google(env, `/purchases/voidedpurchases?type=1&startTime=${Date.now() - 3 * 864e5}`);
  let voided = 0;
  for (const p of v.data?.voidedPurchases ?? []) if (p.orderId && (await deps.rpc("play_void", { p_env: deps.mode, p_order: p.orderId }))?.result === "voided") voided++;
  if (checked || voided) log({ cron: 1, checked, voided });
  return { checked, voided };
}

// Tells Android that the app and this site are the same, so it opens without a browser bar and can sell.
export function assetLinks(env) {
  const more = String(env.ANDROID_CERTS ?? "").toUpperCase().split(/[\s,]+/).filter((c) => CERT.test(c));
  const certs = [...new Set([...PLAY_CERTS, ...more])];
  return new Response(JSON.stringify([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: PLAY_PACKAGE, sha256_cert_fingerprints: certs } }]), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
export { planOfSku };
