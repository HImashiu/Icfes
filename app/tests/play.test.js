// Selling in the Android app: the worker's side (worker/play.js) against a pretend Google and a pretend database.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../worker/index.js";
import { payCron, payRoute } from "../worker/pay.js";
import { PLAY_CERTS, assetLinks, googleToken, playAccount } from "../worker/play.js";
import { PRICES, calendars, quoteOf } from "../src/lib/plans.js";
import { isSubscription, planOfSku, playProducts, skuOf } from "../src/lib/playProducts.js";

const TOK = "a".repeat(24) + ".AO-J1Oz_x";
const FUTURE = new Date(Date.now() + 30 * 864e5).toISOString();
const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
let KEY;
beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
  KEY = { pair, json: JSON.stringify({ client_email: "condor@x.iam.gserviceaccount.com", private_key: `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----\n` }) };
});
afterEach(() => vi.restoreAllMocks());

const keys = (m) => ({ WOMPI_PUBLIC: `pub_${m}_a`, WOMPI_PRIVATE: `prv_${m}_s`, WOMPI_EVENTS: `${m}_events_e`, WOMPI_INTEGRITY: `${m}_integrity_i`, PAY_TOKEN: "tok" });
function setup({ mode = "test", admin = true, rpc = {}, google = {}, prices = { ...PRICES, deal: null }, account = true } = {}) {
  const calls = [];
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith("https://oauth2.googleapis.com/")) { calls.push(["oauth", init.body]); return J({ access_token: "ya29" }); }
    if (u.endsWith("/rpc/am_admin")) return J(admin);
    const body = init.body ? JSON.parse(init.body) : null;
    if (u.includes("/rpc/")) {
      const name = u.split("/rpc/")[1]; calls.push([name, body]);
      const h = rpc[name], v = typeof h === "function" ? h(body) : h;
      return v instanceof Error ? J({ message: v.message }, 400) : J(v ?? (name === "pay_state" ? { until: null, trial: true, sub: null, pending: [], last: null } : name === "play_start" ? "11111111-1111-4111-8111-111111111111" : null));
    }
    const path = `${init.method ?? "GET"} ${u.replace(/^https:\/\/androidpublisher\.googleapis\.com\/androidpublisher\/v3\/applications\/com\.condoricfes\.app/, "").replace(/\?.*/, "").replace(TOK, "T")}`;
    calls.push([path, body, u]);
    const h = google[path];
    if (h === null) throw new Error("network");
    return h === undefined ? J({}, 404) : h instanceof Response ? h : J(h);
  });
  const env = { SUPABASE_URL: "https://db.example", SUPABASE_ANON_KEY: "anon", ...keys(mode), ...(account && { PLAY_ACCOUNT: KEY.json }) };
  const deps = { userOf: async () => ({ id: "u1", guest: false }), underLimit: async () => true, prices, wait: 0 };
  const go = async (what, body) => {
    const r = new Request(`https://condoricfes.com/app/api/pay/${what}`, body ? { method: "POST", headers: { Authorization: "Bearer a.b.c" }, body: JSON.stringify(body) } : { headers: { Authorization: "Bearer a.b.c" } });
    const res = await payRoute(r, env, new URL(r.url), deps);
    return { status: res.status, body: await res.json() };
  };
  return { env, go, calls, called: (n) => calls.filter(([x]) => x === n) };
}
const SUB = (o = {}) => ({ subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING", testPurchase: {}, lineItems: [{ productId: "plus_19900", expiryTime: FUTURE, latestSuccessfulOrderId: "GPA.1", offerPhase: { freeTrial: {} } }], ...o });
const ONE = (o = {}) => ({ purchaseStateContext: { purchaseState: "PURCHASED" }, orderId: "GPA.9", testPurchaseContext: {}, productLineItem: [{ productId: "ruta_49900", productOfferDetails: { consumptionState: "CONSUMPTION_STATE_YET_TO_BE_CONSUMED" } }], ...o });
const S = "GET /purchases/subscriptionsv2/tokens/T", O = "GET /purchases/productsv2/tokens/T", ACK = "POST /purchases/subscriptions/plus_19900/tokens/T:acknowledge", USE = "POST /purchases/products/ruta_49900/tokens/T:consume";

describe("the products", () => {
  it("there is one for every price the plans can have, on any day and with the deal", () => {
    const all = new Set(playProducts().map((p) => p.sku));
    expect(all.size).toBeLessThanOrEqual(40);
    for (const s of all) { expect(s).toMatch(/^[a-z0-9_]{3,40}$/); expect(planOfSku(s)).toBeTruthy(); }
    for (let d = new Date("2026-12-27T12:00:00Z"); d < new Date("2027-08-20T12:00:00Z"); d = new Date(d.getTime() + 864e5)) {
      for (const cal of calendars(d)) expect(all.has(skuOf("examen", quoteOf("examen", { cal, from: d, at: d }).cents))).toBe(true);
      for (const id of ["plus", "ruta", "parche"]) expect(all.has(skuOf(id, quoteOf(id, { at: d }).cents))).toBe(true);
    }
    expect([isSubscription("plus_19900"), isSubscription("parche_59900"), isSubscription("ruta_49900"), planOfSku("cafe_1")]).toEqual([true, true, false, null]);
  });
});

describe("the Android app and this site", () => {
  it("say they are the same only with good fingerprints", async () => {
    const good = Array(32).fill("AB").join(":");
    expect(await assetLinks({ ANDROID_CERTS: `${good.toLowerCase()}, nope` }).json()).toEqual([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.condoricfes.app", sha256_cert_fingerprints: [...PLAY_CERTS, good] } }]);
    expect((await assetLinks({}).json())[0].target.sha256_cert_fingerprints).toEqual(PLAY_CERTS);
    expect(PLAY_CERTS).toHaveLength(3);
    for (const c of PLAY_CERTS) expect(c).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    const r = await worker.fetch(new Request("https://condoricfes.com/.well-known/assetlinks.json"), { ASSETS: { fetch: async () => new Response("no") } }, {});
    expect(r.headers.get("Content-Type")).toBe("application/json");
    expect((await r.json())[0].target.sha256_cert_fingerprints).toEqual(PLAY_CERTS);
  });
  it("signs in to Google with a signature Google can check, and keeps the pass", async () => {
    const t = setup();
    expect(playAccount({ PLAY_ACCOUNT: "{}" })).toBeNull();
    await googleToken(JSON.parse(KEY.json), Date.now() + 9e6);
    const jwt = new URLSearchParams(String(t.called("oauth")[0][1])).get("assertion").split(".");
    const sig = Buffer.from(jwt[2], "base64url");
    expect(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", KEY.pair.publicKey, sig, new TextEncoder().encode(`${jwt[0]}.${jwt[1]}`))).toBe(true);
    await googleToken(JSON.parse(KEY.json), Date.now() + 9e6);
    expect(t.called("oauth")).toHaveLength(1);
  });
});

describe("buying", () => {
  it("only when it is open and Google's key is there, and never shows anything of Wompi's", async () => {
    expect((await setup().go("me?store=play")).body).toMatchObject({ on: true, store: "play", trial: 7 });
    const me = (await setup().go("me?store=play")).body;
    expect(me.accept).toBeUndefined(); expect(me.key).toBeUndefined();
    expect((await setup({ account: false }).go("me?store=play")).body).toMatchObject({ on: false, missing: ["PLAY_ACCOUNT"] });
    expect((await setup({ admin: false }).go("me?store=play")).body.on).toBe(false);
    expect((await setup({ admin: false }).go("playbuy", { plan: "plus", amount: 1990000 })).status).toBe(404);
  });
  it("the server says what is sold and at what price", async () => {
    const t = setup();
    expect((await t.go("playbuy", { plan: "plus", amount: 1990000 })).body).toEqual({ sku: "plus_19900", intent: "11111111-1111-4111-8111-111111111111" });
    expect((await t.go("playbuy", { plan: "ruta", target: 350, amount: 4990000 })).body.sku).toBe("ruta_49900");
    expect(t.called("play_start")[1][1]).toMatchObject({ p_plan: "ruta", p_days: 84, p_meta: { target: 350 }, p_env: "test" });
    const cents = quoteOf("examen", { cal: "A" }).cents;
    expect((await t.go("playbuy", { plan: "examen", cal: "A", amount: cents })).body.sku).toBe(`examen_${cents / 100}`);
    expect((await t.go("playbuy", { plan: "plus", amount: 100 })).body.error).toBe("price_changed");
    for (const b of [{ plan: "ruta", target: 500, amount: 4990000 }, { plan: "colegio", amount: 1 }]) expect((await t.go("playbuy", b)).status).toBe(400);
    expect((await setup({ rpc: { play_start: new Error("already_subscribed") } }).go("playbuy", { plan: "plus", amount: 1990000 })).status).toBe(409);
  });
  it("a subscription: asks Google, writes it down and accepts it", async () => {
    const t = setup({ google: { [S]: SUB(), [ACK]: {} }, rpc: { play_sub: { result: "ok", status: "trial", until: FUTURE } } });
    expect((await t.go("playdone", { sku: "plus_19900", token: TOK })).body).toEqual({ status: "trial", until: FUTURE });
    expect(t.called("play_sub")[0][1]).toMatchObject({ p_user: "u1", p_play: TOK, p_sku: "plus_19900", p_state: "ACTIVE", p_expires: FUTURE, p_order: "GPA.1", p_trial: true });
    expect(t.called(ACK)).toHaveLength(1);
  });
  it("does not accept what nobody asked for, so Google gives the money back", async () => {
    const t = setup({ google: { [S]: SUB(), [ACK]: {} }, rpc: { play_sub: { result: "no_intent" } } });
    expect((await t.go("playdone", { sku: "plus_19900", token: TOK })).body.status).toBe("refused");
    expect(t.called(ACK)).toHaveLength(0);
  });
  it("a token of another product, a real payment in test mode or a test one in real mode count for nothing", async () => {
    const other = setup({ google: { [S]: SUB({ lineItems: [{ productId: "parche_59900", expiryTime: FUTURE }] }) } });
    expect((await other.go("playdone", { sku: "plus_19900", token: TOK })).body.status).toBe("refused");
    const real = setup({ google: { [S]: SUB({ testPurchase: undefined }) } });
    expect((await real.go("playdone", { sku: "plus_19900", token: TOK })).body.status).toBe("refused");
    const open = { ...PRICES, published: true, deal: null };
    const cheat = setup({ mode: "prod", admin: false, prices: open, google: { [S]: SUB() } });
    expect((await cheat.go("playdone", { sku: "plus_19900", token: TOK })).body.status).toBe("refused");
    const team = setup({ mode: "prod", admin: true, prices: open, google: { [S]: SUB(), [ACK]: {} }, rpc: { play_sub: { result: "ok", status: "active" } } });
    expect((await team.go("playdone", { sku: "plus_19900", token: TOK })).body.status).toBe("active");
    for (const t of [other, real, cheat]) expect(t.called("play_sub")).toHaveLength(0);
  });
  it("one payment is used up, so it can be bought again; one in cash waits", async () => {
    const t = setup({ google: { [O]: ONE(), [USE]: {} }, rpc: { play_once: { result: "approved", until: FUTURE } } });
    expect((await t.go("playdone", { sku: "ruta_49900", token: TOK })).body.status).toBe("approved");
    expect(t.called(USE)).toHaveLength(1);
    const cash = setup({ google: { [O]: ONE({ purchaseStateContext: { purchaseState: "PENDING" } }) }, rpc: { play_once: { result: "pending" } } });
    expect((await cash.go("playdone", { sku: "ruta_49900", token: TOK })).body.status).toBe("pending");
    expect(cash.called(USE)).toHaveLength(0);
  });
  it("when Google does not answer nothing is decided, and nonsense is not even asked", async () => {
    const t = setup({ google: { [S]: null } });
    expect((await t.go("playdone", { sku: "plus_19900", token: TOK })).body.status).toBe("unread");
    expect(t.called("play_sub")).toHaveLength(0);
    for (const b of [{ sku: "plus_19900", token: "../x" }, { sku: "../x", token: TOK }, {}]) expect((await t.go("playdone", b)).status).toBe(400);
  });
});

describe("afterwards", () => {
  it("cancelling stops it at Google first", async () => {
    const C = "POST /purchases/subscriptionsv2/tokens/T:cancel";
    const own = { token: TOK, sku: "plus_19900", until: FUTURE };
    const t = setup({ google: { [C]: {}, [S]: SUB({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED" }) }, rpc: { play_own: own, play_sub: { result: "ok", status: "canceled" } } });
    expect((await t.go("cancel", {})).body).toEqual({ until: FUTURE });
    expect(t.called("play_sub")[0][1].p_state).toBe("CANCELED");
    expect(t.called("pay_cancel")).toHaveLength(0);
    const down = setup({ google: { [C]: new Response("{}", { status: 500 }) }, rpc: { play_own: own } });
    expect((await down.go("cancel", {})).status).toBe(502); // never says it stopped when it did not
  });
  it("every hour: renewals and refunds, and Wompi's part goes on even if Google fails", async () => {
    const t = setup({ google: { [S]: SUB(), "GET /purchases/voidedpurchases": { voidedPurchases: [{ orderId: "GPA.7" }] } }, rpc: { play_due: [{ kind: "sub", play: TOK, sku: "plus_19900", user: "u9" }], play_sub: { result: "ok", status: "active" }, play_void: { result: "voided" }, pay_pending: [], pay_due: [] } });
    await payCron(t.env, { prices: PRICES });
    expect(t.called("play_sub")[0][1].p_user).toBe("u9");
    expect(t.called("play_void")[0][1]).toMatchObject({ p_order: "GPA.7", p_env: "test" });
    const bad = setup({ rpc: { play_due: new Error("x"), pay_pending: [], pay_due: [] } });
    expect(await payCron(bad.env, { prices: PRICES })).toMatchObject({ due: 0 });
  });
  it("a purchase Google no longer knows is over", async () => {
    const t = setup({ rpc: { play_sub: { result: "ok", status: "canceled" } } });
    await t.go("playdone", { sku: "plus_19900", token: TOK });
    expect(t.called("play_sub")[0][1]).toMatchObject({ p_state: "EXPIRED", p_expires: null });
  });
});
