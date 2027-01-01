// Paying for Plus: the worker's side (worker/pay.js) against a pretend Wompi and a pretend database.
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../worker/index.js";
import { integrityOf, payConfig, payCron, payRoute, sha256, validEvent } from "../worker/pay.js";
import { PRICES, quoteOf } from "../src/lib/plans.js";

const KEYS = { WOMPI_PUBLIC: "pub_test_a", WOMPI_PRIVATE: "prv_test_secret", WOMPI_EVENTS: "test_events_e", WOMPI_INTEGRITY: "test_integrity_i", PAY_TOKEN: "tok" };
const REAL = { ...KEYS, WOMPI_PUBLIC: "pub_prod_a", WOMPI_PRIVATE: "prv_prod_secret", WOMPI_EVENTS: "prod_events_e", WOMPI_INTEGRITY: "prod_integrity_i" };
const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
const OPEN = { ...PRICES, published: true, deal: null };
const OK = { email: "mama@correo.com", amount: 1990000, accept: { terms: "t", data: "d", adult: true } };

// handlers: { rpc: { name: (args) => value | Error }, wompi: { "METHOD /path": (body) => Response } }
function setup({ keys = KEYS, admin = true, rpc = {}, wompi = {}, prices = { ...PRICES, deal: null }, guest = false } = {}) {
  const calls = [];
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const u = String(url), body = init.body ? JSON.parse(init.body) : null;
    if (u.endsWith("/rpc/am_admin")) return J(admin);
    if (u.includes("/rpc/")) {
      const name = u.split("/rpc/")[1];
      calls.push([name, body]);
      if (body.p_token !== "tok") return J({ message: "not_allowed" }, 400);
      const h = rpc[name], v = typeof h === "function" ? h(body) : h;
      return v instanceof Error ? J({ message: v.message }, 400) : J(v ?? (name === "pay_settle" ? { result: "ok" } : name === "pay_state" ? { until: null, trial: true, sub: null, pending: [], last: null } : null));
    }
    const path = `${init.method ?? "GET"} ${u.replace(/^https:\/\/(sandbox|production)\.wompi\.co\/v1/, "")}`;
    calls.push([path, body, u, init.headers]);
    const h = wompi[path];
    if (h === undefined) return J({ error: { type: "NOT_FOUND_ERROR" } }, 404);
    if (h === null) throw new Error("network");
    return typeof h === "function" ? h(body) : J({ data: h });
  });
  const env = { SUPABASE_URL: "https://db.example", SUPABASE_ANON_KEY: "anon", ...keys };
  const deps = { userOf: async () => ({ id: "u1", guest }), underLimit: async () => true, prices, wait: 0 };
  const req = (what, body, headers = { Authorization: "Bearer a.b.c" }) => new Request(`https://condoricfes.com/app/api/pay/${what}`, body ? { method: "POST", headers, body: JSON.stringify(body) } : { headers });
  const go = async (what, body, headers) => { const r = req(what, body, headers); const res = await payRoute(r, env, new URL(r.url), deps); return { status: res.status, body: res.headers.get("Content-Type") ? await res.json() : null, res }; };
  return { env, go, calls, called: (n) => calls.filter(([x]) => x === n) };
}
afterEach(() => vi.restoreAllMocks());
vi.spyOn(console, "log").mockImplementation(() => {});

const source = { "POST /payment_sources": { id: 77, type: "CARD", status: "AVAILABLE", public_data: { brand: "VISA", last_four: "4242", bin: "424242" } }, "PUT /payment_sources/77/void": {} };

describe("signatures", () => {
  it("matches the example in Wompi's documentation", async () => {
    expect(await integrityOf("sk8-438k4-xmxm392-sn2m", 2490000, "prod_integrity_Z5mMke9x0k8gpErbDqwrJXMqsI6SFli6")).toBe("37c8407747e595535433ef8f6a811d853cd943046624a0ec04662b17bbf33bf5");
  });
  it("accepts only an event signed with our secret", async () => {
    const e = { event: "transaction.updated", timestamp: 1530291411, data: { transaction: { id: "1", status: "APPROVED", amount_in_cents: 4490000 } }, signature: { properties: ["transaction.id", "transaction.status", "transaction.amount_in_cents"] } };
    e.signature.checksum = (await sha256("1APPROVED44900001530291411s")).toUpperCase();
    expect(await validEvent(e, "s")).toBe(true);
    expect(await validEvent(e, "other")).toBe(false);
    expect(await validEvent({ ...e, data: { transaction: { ...e.data.transaction, status: "DECLINED" } } }, "s")).toBe(false);
    expect(await validEvent({ ...e, signature: { ...e.signature, properties: [] } }, "s")).toBe(false);
    expect(await validEvent({ ...e, signature: { ...e.signature, properties: ["transaction.nope"] } }, "s")).toBe(false);
    expect(await validEvent(null, "s")).toBe(false);
  });
});

describe("configuration", () => {
  it("needs every key, from one environment", () => {
    expect(payConfig(KEYS).api).toBe("https://sandbox.wompi.co/v1");
    expect(payConfig(REAL).api).toBe("https://production.wompi.co/v1");
    expect(payConfig({}).missing).toHaveLength(5);
    expect(payConfig({ ...KEYS, WOMPI_PRIVATE: "prv_prod_x" }).missing).toEqual(["WOMPI_PRIVATE"]);
    expect(payConfig({ ...KEYS, WOMPI_PRIVATE: KEYS.WOMPI_PUBLIC }).missing).toEqual(["WOMPI_PRIVATE"]);
  });
  it("without keys students see nothing, and an admin is told what is missing", async () => {
    expect((await setup({ keys: {}, admin: false }).go("me")).body).toEqual({ on: false });
    expect((await setup({ keys: {} }).go("me")).body.missing).toContain("WOMPI_PRIVATE");
    expect((await setup({ keys: {} }).go("subscribe", OK)).status).toBe(404);
  });
  it("never opens to students with test keys or before the prices are published", async () => {
    expect((await setup({ admin: false, prices: OPEN }).go("me")).body.on).toBe(false);
    expect((await setup({ admin: false, keys: REAL }).go("me")).body.on).toBe(false);
    const t = setup({ admin: false, prices: OPEN });
    expect((await t.go("subscribe", { ...OK, token: "tok_x1", type: "CARD" })).status).toBe(404);
    expect(t.called("POST /payment_sources")).toHaveLength(0);
    expect((await setup({ admin: false, keys: REAL, prices: OPEN }).go("me")).body.on).toBe(true);
  });
  it("needs a real account", async () => {
    expect((await setup().go("me", null, {})).status).toBe(401);
    expect((await setup({ guest: true }).go("me")).status).toBe(401);
  });
  it("me gives the price and Wompi's contracts, and never a secret", async () => {
    const contracts = { presigned_acceptance: { acceptance_token: "T", permalink: "https://wompi.com/a.pdf" }, presigned_personal_data_auth: { acceptance_token: "D", permalink: "https://wompi.com/b.pdf" } };
    const { body } = await setup({ wompi: { "GET /merchants/info": contracts } }).go("me");
    expect(body).toMatchObject({ on: true, test: true, amount: 1990000, trial: 7, key: "pub_test_a", accept: { terms: { token: "T" }, data: { token: "D" } } });
    expect(JSON.stringify(body)).not.toMatch(/prv_|_events_|_integrity_|"tok"/);
  });
});

describe("subscribing", () => {
  const card = { ...OK, token: "tok_test_1", type: "CARD" };
  it("charges the first month, signed, and waits for the answer", async () => {
    const t = setup({
      rpc: { pay_start: "ref1", pay_settle: { result: "approved" } },
      wompi: { ...source, "POST /transactions": { id: "tx1", status: "PENDING" }, "GET /transactions/tx1": { id: "tx1", status: "APPROVED", reference: "ref1", amount_in_cents: 1990000, currency: "COP" } },
    });
    expect((await t.go("subscribe", card)).body).toEqual({ status: "approved" });
    const tx = t.called("POST /transactions")[0][1];
    expect(tx).toMatchObject({ amount_in_cents: 1990000, currency: "COP", reference: "ref1", payment_source_id: 77, recurrent: true, payment_method: { installments: 1 }, customer_email: "mama@correo.com" });
    expect(tx.signature).toBe(await sha256("ref11990000COPtest_integrity_i"));
    expect(t.called("pay_start")[0][1]).toMatchObject({ p_kind: "monthly", p_user: "u1", p_env: "test", p_source: 77, p_label: "VISA 4242" });
    expect(t.called("pay_settle")[0][1]).toMatchObject({ p_reference: "ref1", p_status: "APPROVED", p_amount: 1990000 });
  });
  it("the free trial saves the card and charges nothing", async () => {
    const t = setup({ rpc: { pay_try: "2027-01-03" }, wompi: source });
    expect((await t.go("subscribe", { ...card, trial: true })).body).toEqual({ status: "trial" });
    expect(t.called("POST /transactions")).toHaveLength(0);
    expect(t.called("pay_try")[0][1]).toMatchObject({ p_days: 7, p_amount: 1990000 });
    expect(t.called("pay_try")[0][1].p_key).toMatch(/^[0-9a-f]{64}$/);
  });
  it("a card that already had its trial is let go", async () => {
    const t = setup({ rpc: { pay_try: new Error("trial_used") }, wompi: source });
    expect(await t.go("subscribe", { ...card, trial: true })).toMatchObject({ status: 409, body: { error: "trial_used" } });
    expect(t.called("PUT /payment_sources/77/void")).toHaveLength(1);
    const used = setup({ rpc: { pay_state: { trial: false, sub: null, pending: [] } }, wompi: source });
    expect((await used.go("subscribe", { ...card, trial: true })).status).toBe(409);
    expect(used.called("POST /payment_sources")).toHaveLength(0);
  });
  it("asks for the price it showed, both contracts, an adult and a good email", async () => {
    const t = setup({ wompi: source });
    expect((await t.go("subscribe", { ...card, amount: 100 })).body.error).toBe("price_changed");
    expect((await t.go("subscribe", { ...card, accept: { ...OK.accept, adult: false } })).body.error).toBe("not_accepted");
    expect((await t.go("subscribe", { ...card, accept: { terms: "t", adult: true } })).body.error).toBe("not_accepted");
    expect((await t.go("subscribe", { ...card, email: "x" })).body.error).toBe("bad_email");
    expect((await t.go("subscribe", { ...card, type: "PSE" })).body.error).toBe("bad_token");
    expect(t.called("POST /payment_sources")).toHaveLength(0);
  });
  it("does not take a second subscription, and lets the new card go", async () => {
    const live = setup({ rpc: { pay_state: { sub: { status: "active" }, pending: [] } }, wompi: source });
    expect((await live.go("subscribe", card)).status).toBe(409);
    expect(live.called("POST /payment_sources")).toHaveLength(0);
    const race = setup({ rpc: { pay_start: new Error("already_subscribed") }, wompi: source });
    expect((await race.go("subscribe", card)).body.error).toBe("already_subscribed");
    expect(race.called("PUT /payment_sources/77/void")).toHaveLength(1);
    expect(race.called("POST /transactions")).toHaveLength(0);
  });
  it("a refused charge is written down; one without an answer stays waiting", async () => {
    const no = setup({ rpc: { pay_start: "ref1" }, wompi: { ...source, "POST /transactions": () => J({ error: { type: "INPUT_VALIDATION_ERROR", messages: { amount: ["no"] } } }, 422) } });
    expect((await no.go("subscribe", card)).body.status).toBe("error");
    expect(no.called("pay_settle")[0][1]).toMatchObject({ p_status: "ERROR", p_detail: "amount: no" });
    for (const answer of [null, () => J({}, 500), () => J({}, 401), () => J({ error: { messages: { reference: ["La referencia ya ha sido usada"] } } }, 422)]) {
      const t = setup({ rpc: { pay_start: "ref1" }, wompi: { ...source, "POST /transactions": answer } });
      expect((await t.go("subscribe", card)).body.status).toBe("pending");
      expect(t.called("pay_settle")).toHaveLength(0);
    }
  });
  it("a single month of Plus is not sold", async () => {
    const t = setup({ rpc: { pay_start: "ref9" } });
    expect((await t.go("month", OK)).body.error).toBe("bad_payment");
    expect(t.called("pay_start")).toHaveLength(0);
  });
  it("a plan of one payment goes to Wompi's checkout with a signed amount", async () => {
    const { body } = await setup({ rpc: { pay_start: "ref9" } }).go("month", { ...OK, plan: "ruta", target: 350, amount: 4990000 });
    const u = new URL(body.url);
    expect(u.origin + u.pathname).toBe("https://checkout.wompi.co/p/");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ "public-key": "pub_test_a", currency: "COP", "amount-in-cents": "4990000", reference: "ref9", "redirect-url": "https://condoricfes.com/app/api/pay/back", "signature:integrity": await sha256("ref94990000COPtest_integrity_i") });
  });
  it("coming back only opens Planes", async () => {
    const { res } = await setup().go("back");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://condoricfes.com/app/#planes");
  });
  it("cancelling works for anyone, even with payments closed", async () => {
    const t = setup({ admin: false, rpc: { pay_cancel: { sources: [{ source_id: 77, env: "test" }], until: "2027-01-27" } }, wompi: source });
    expect((await t.go("cancel", {})).body).toEqual({ until: "2027-01-27" });
    expect(t.called("PUT /payment_sources/77/void")).toHaveLength(1);
  });
});

describe("Wompi's events and the hourly job", () => {
  const event = async (tx, secret = KEYS.WOMPI_EVENTS) => ({ event: "transaction.updated", timestamp: 5, data: { transaction: tx }, signature: { properties: ["transaction.id", "transaction.status"], checksum: await sha256(`${tx.id}${tx.status}5${secret}`) } });
  it("writes down what Wompi answers, not what the event says", async () => {
    const t = setup({ wompi: { "GET /transactions/tx1": { id: "tx1", status: "DECLINED", reference: "mine", amount_in_cents: 1990000, currency: "COP" } } });
    expect((await t.go("events", await event({ id: "tx1", status: "APPROVED", reference: "someone" }), {})).status).toBe(200);
    expect(t.called("pay_settle")[0][1]).toMatchObject({ p_reference: "mine", p_status: "DECLINED" });
  });
  it("refuses a bad signature, and asks Wompi to try again when something fails", async () => {
    const t = setup();
    expect((await t.go("events", await event({ id: "tx1", status: "APPROVED" }, "x"), {})).status).toBe(401);
    expect(t.calls).toHaveLength(0);
    expect((await setup({ wompi: { "GET /transactions/tx1": null } }).go("events", await event({ id: "tx1", status: "APPROVED" }), {})).status).toBe(503);
  });
  it("money in another currency is never a month", async () => {
    const t = setup({ wompi: { "GET /transactions/tx1": { id: "tx1", status: "APPROVED", reference: "r", amount_in_cents: 1990000, currency: "USD" } } });
    await t.go("events", await event({ id: "tx1", status: "APPROVED" }), {});
    expect(t.called("pay_settle")).toHaveLength(0);
  });
  it("charges what is due and turns the card off when the plan ends", async () => {
    const due = [{ reference: "r1", source_id: 77, method: "CARD", amount: 1990000, email: "a@b.co" }];
    const t = setup({ keys: REAL, rpc: { pay_due: due, pay_pending: [], pay_settle: { result: "declined", void_source: 77 } }, wompi: { ...source, "POST /transactions": { id: "tx5", status: "DECLINED", reference: "r1", amount_in_cents: 1990000, currency: "COP" } } });
    expect(await payCron(t.env, { prices: OPEN })).toMatchObject({ due: 1, sent: 1 });
    expect(t.called("POST /transactions")[0][2]).toContain("production.wompi.co");
    expect(t.called("PUT /payment_sources/77/void")).toHaveLength(1);
  });
  it("charges nobody real while the prices are not published, nor without keys", async () => {
    const t = setup({ keys: REAL, rpc: { pay_due: [{ reference: "r1" }], pay_pending: [] } });
    expect(await payCron(t.env, { prices: PRICES })).toMatchObject({ due: 0 });
    expect(t.called("pay_due")).toHaveLength(0);
    expect(await payCron({ SUPABASE_URL: "x" })).toEqual({ skipped: "not_configured" });
  });
  it("finds a lost payment by its reference, and closes the ones that never happened", async () => {
    const pending = [{ reference: "a", wompi_id: null, kind: "monthly", hours: 2 }, { reference: "b", wompi_id: null, kind: "monthly", hours: 2 }, { reference: "c", wompi_id: null, kind: "once", hours: 2 }, { reference: "d", wompi_id: null, kind: "monthly", hours: 9 }];
    const t = setup({ rpc: { pay_pending: pending, pay_due: [] }, wompi: { "GET /transactions?reference=a": [{ id: "t", status: "APPROVED", reference: "a", amount_in_cents: 1990000, currency: "COP" }], "GET /transactions?reference=b": [], "GET /transactions?reference=c": [] } });
    expect(await payCron(t.env)).toMatchObject({ waiting: 4, answered: 2 });
    expect(t.called("pay_settle").map(([, b]) => [b.p_reference, b.p_status])).toEqual([["a", "APPROVED"], ["b", "ERROR"]]);
  });
  it("is reachable through the site's worker, and other addresses are not touched", async () => {
    const env = { SUPABASE_URL: "https://db.example", SUPABASE_ANON_KEY: "anon", ASSETS: { fetch: async () => new Response("file") } };
    expect((await worker.fetch(new Request("https://condoricfes.com/app/api/pay/me"), env, {})).status).toBe(401);
    expect(await (await worker.fetch(new Request("https://condoricfes.com/app/"), env, {})).text()).toBe("file");
  });
});

describe("the other plans", () => {
  const start = (t) => t.called("pay_start")[0]?.[1];
  it("until the exam: the server works out the price and the day", async () => {
    const t = setup({ rpc: { pay_start: "CP-1" } });
    const amount = quoteOf("examen", { cal: "A" }).cents;
    expect((await t.go("month", { ...OK, plan: "examen", cal: "A", amount })).body.url).toContain(`amount-in-cents=${amount}`);
    expect(start(t)).toMatchObject({ p_kind: "once", p_plan: "examen", p_until: "2027-08-23T04:59:59.000Z", p_meta: { cal: "A" }, p_amount: amount });
    expect((await t.go("month", { ...OK, plan: "examen", cal: "A", amount: 100 })).body.error).toBe("price_changed");
    expect((await t.go("month", { ...OK, plan: "examen", cal: "Z", amount })).body.error).toBe("not_offered");
  });
  it("whoever has Plus pays only the time after it", async () => {
    const until = new Date(Date.now() + 60 * 864e5).toISOString();
    const t = setup({ rpc: { pay_start: "CP-1", pay_state: { until, trial: false, sub: null, pending: [] } } });
    const less = quoteOf("examen", { cal: "A", from: new Date(until) }).cents;
    expect((await t.go("month", { ...OK, plan: "examen", cal: "A", amount: less })).status).toBe(200);
  });
  it("the route: twelve weeks, and only its scores", async () => {
    const t = setup({ rpc: { pay_start: "CP-1" } });
    expect((await t.go("month", { ...OK, plan: "ruta", target: 350, amount: 4990000 })).status).toBe(200);
    expect(start(t)).toMatchObject({ p_plan: "ruta", p_days: 84, p_until: null, p_meta: { target: 350 } });
    expect((await t.go("month", { ...OK, plan: "ruta", target: 500, amount: 4990000 })).status).toBe(400);
  });
  it("the flash deal is charged only while it is on", async () => {
    vi.useFakeTimers({ now: new Date("2027-01-31T12:00:00-05:00"), toFake: ["Date"] });
    try {
      const t = setup({ rpc: { pay_start: "CP-1" }, prices: PRICES });
      const pay = (amount) => t.go("month", { ...OK, plan: "ruta", target: 300, amount });
      expect((await pay(3740000)).body.url).toContain("amount-in-cents=3740000");
      expect((await pay(4990000)).body.error).toBe("price_changed");
      vi.setSystemTime(new Date("2027-02-01T00:00:01-05:00"));
      expect((await pay(3740000)).body.error).toBe("price_changed");
      expect((await pay(4990000)).status).toBe(200);
    } finally { vi.useRealTimers(); }
  });
  it("a parche is charged at its price and never gets free days", async () => {
    const t = setup({ rpc: { pay_start: "CP-1" }, wompi: { ...source, "POST /transactions": { id: "t1", status: "APPROVED", reference: "CP-1", amount_in_cents: 5990000, currency: "COP" } } });
    expect((await t.go("subscribe", { ...OK, plan: "parche", token: "tok_x1", type: "CARD", amount: 5990000, trial: true })).body.status).toBe("approved");
    expect(start(t)).toMatchObject({ p_kind: "monthly", p_plan: "parche", p_amount: 5990000 });
    expect(t.called("pay_try")).toHaveLength(0);
    expect(t.called("POST /transactions")[0][1].amount_in_cents).toBe(5990000);
  });
  it("a plan cannot be bought the wrong way", async () => {
    const t = setup({ rpc: { pay_start: "CP-1" } });
    expect((await t.go("month", { ...OK, plan: "parche", amount: 5990000 })).status).toBe(400);
    expect((await t.go("subscribe", { ...OK, plan: "ruta", target: 300, token: "tok_x1", type: "CARD", amount: 4990000 })).status).toBe(400);
    expect((await t.go("month", { ...OK, plan: "nada" })).status).toBe(400);
    expect(t.called("pay_start")).toHaveLength(0);
  });
  it("joins and leaves a parche; closed payments keep the way out open", async () => {
    const t = setup({ rpc: { pay_join: { owner: "Juan" }, pay_leave: true } });
    expect((await t.go("join", { code: "ABCD2345" })).body.owner).toBe("Juan");
    expect((await t.go("leave", { who: null })).body.left).toBe(true);
    expect((await t.go("leave", { who: "' or 1=1" })).status).toBe(400);
    expect((await setup({ rpc: { pay_join: new Error("full") } }).go("join", { code: "x" })).body.error).toBe("full");
    const closed = setup({ admin: false, rpc: { pay_leave: true } });
    expect((await closed.go("join", { code: "ABCD2345" })).status).toBe(404);
    expect((await closed.go("leave", {})).status).toBe(200);
  });
});
