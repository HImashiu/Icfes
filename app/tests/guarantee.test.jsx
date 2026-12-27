// The guarantee of Ruta 300+: which exam it covers, what counts, the worker's answers and the card.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { GUARANTEE, TERMS, coveredExam, startWindow } from "../src/lib/guarantee.js";
import { checkGuarantee } from "../src/lib/guaranteeCheck.js";
import { PRICES, PLANS, isAllowed } from "../src/lib/plans.js";
import { payRoute } from "../worker/pay.js";
import Guarantee, { GuaranteeOffer } from "../src/components/Guarantee.jsx";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const DAY = 864e5;
const from = "2027-01-05T15:00:00Z", t0 = Date.parse(from);
const areas = (share) => ["Lectura crítica", "Matemáticas", "Sociales y Ciudadanas", "Ciencias Naturales", "Inglés"].map((name) => ({ name, total: 40, answered: 40, correct: Math.round(40 * share) }));
const sim = (code, day, share = 0.9) => ["_1ra", "_2da"].map((s, i) => ({ slug: code + s, at: t0 + day * DAY + i * 3e6, total: 200, answered: 200, perArea: areas(share) }));
const WEEKS = [130, 120, 200, 150, 140, 125, 180, 120, 160, 190, 20, 0];
const AFTER = Date.parse("2027-06-20T12:00:00Z");

describe("which exam it covers", () => {
  it("the one near the end of the route", () => {
    expect(coveredExam("2026-12-27T12:00:00-05:00").cal).toBe("B");
    expect(coveredExam("2027-03-15T12:00:00-05:00").cal).toBe("A");
    expect(coveredExam("2027-02-20T12:00:00-05:00")).toBeNull(); // eight weeks to one exam, six months to the other
    for (const cal of ["A", "B"]) {
      const w = startWindow(cal, 0);
      expect([coveredExam(w.from).cal, coveredExam(w.to).cal]).toEqual([cal, cal]);
      expect(coveredExam(w.from - DAY)?.cal).not.toBe(cal);
      expect(coveredExam(w.to + DAY)?.cal).not.toBe(cal);
    }
    expect(startWindow("B", Date.parse("2027-03-01"))).toBeNull();
  });
});

describe("what counts", () => {
  const all = { ruta: { from }, weeks: WEEKS, runs: [...sim("S11-A", 20), ...sim("S11-B", 60)] };
  it("ten weeks and two whole simulacros of 300", () => {
    const g = checkGuarantee(all, AFTER);
    expect(g).toMatchObject({ met: true, over: true, canClaim: true, weeks: { done: 10, need: 10 }, sims: { done: 2, need: 2 } });
    expect(checkGuarantee(all, t0 + 80 * DAY)).toMatchObject({ met: true, over: false, canClaim: false });
    expect(checkGuarantee(all, g.exam.claimBy + 1)).toMatchObject({ canClaim: false, late: true });
    expect(checkGuarantee({ ...all, claim: { status: "pending" } }, AFTER).canClaim).toBe(false);
  });
  it("nothing less", () => {
    const no = (x) => expect(checkGuarantee({ ...all, ...x }, AFTER).met).toBe(false);
    no({ weeks: WEEKS.with(0, 119) });
    no({ runs: [...sim("S11-A", 20), ...sim("S11-B", 60, 0.35)] }); // one of them below 300
    no({ runs: [...sim("S11-A", 20), sim("S11-B", 60)[0]] }); // a session missing
    no({ runs: [...sim("S11-A", 20), ...sim("S11-A", 60)] }); // the same exam twice
    no({ runs: [...sim("S11-A", -5), ...sim("S11-B", 60)] }); // before paying
    no({ runs: [...sim("S11-A", 20), ...sim("S11-B", 110)] }); // after the exam
    no({ ruta: { from: "2027-02-20T12:00:00Z" } }); // a route with no exam near its end
  });
});

describe("the promise is never without its conditions", () => {
  it("the plan, and the terms page says the same ones", () => {
    const ruta = PLANS.find((p) => p.id === "ruta");
    expect(ruta.terms).toBe("privacidad#garantia");
    expect(isAllowed(ruta)).toBe(true);
    const page = readFileSync("site/privacidad.html", "utf8");
    expect(page).toContain('id="garantia"');
    for (const t of TERMS) expect(page).toContain(t);
    expect(page).toContain(`${GUARANTEE.months} meses más de Plus`);
    expect(page).toContain(`${GUARANTEE.answerDays} días hábiles`);
  });
  it("before paying it says which exam is covered", () => {
    render(<GuaranteeOffer from={new Date("2026-12-27T12:00:00-05:00")} />);
    expect(document.body.textContent).toMatch(/cubre el Saber 11 del 18 de abril de 2027 \(calendario B\)/);
    expect(document.body.textContent).toMatch(/calendario A, empieza entre el 28 de febrero de 2027 y el 14 de junio de 2027|calendario A, empieza entre el 1 de marzo de 2027 y el 13 de junio de 2027/);
    cleanup();
    render(<GuaranteeOffer from={new Date("2027-02-20T12:00:00-05:00")} />);
    expect(document.body.textContent).toMatch(/no tiene garantía/);
    expect(screen.getAllByRole("listitem")).toHaveLength(TERMS.length);
  });
});

describe("the worker", () => {
  const env = { SUPABASE_URL: "https://db.example", SUPABASE_ANON_KEY: "anon", WOMPI_PUBLIC: "pub_test_a", WOMPI_PRIVATE: "prv_test_s", WOMPI_EVENTS: "test_events_e", WOMPI_INTEGRITY: "test_integrity_i", PAY_TOKEN: "tok" };
  const run = (code, day) => ["_1ra", "_2da"].map((s, i) => ({ attempt: String(day + i), slug: code + s, at: new Date(t0 + day * DAY + i * 3e6).toISOString(), minutes: 200, answers: { 1: "A" } }));
  const DID = { ruta: { payment: "11111111-1111-4111-8111-111111111111", from, until: "2027-03-30T15:00:00Z", target: 300, amount: 4990000 }, claim: null, weeks: WEEKS, runs: [...run("S11-A", 20), ...run("S11-B", 60)] };
  const setup = (did = DID, share = 0.9) => {
    const calls = [];
    globalThis.fetch = vi.fn(async (url, init) => {
      const name = String(url).split("/rpc/")[1], body = JSON.parse(init.body);
      calls.push([name, body]);
      return new Response(JSON.stringify(name === "am_admin" ? false : name === "pay_ruta" ? did : null), { status: 200 });
    });
    const grade = vi.fn(async () => ({ keyed: true, total: 200, answered: 200, perArea: areas(share) }));
    const go = async (what, body = {}) => {
      const r = new Request(`https://condoricfes.com/app/api/pay/${what}`, { method: "POST", headers: { Authorization: "Bearer a.b.c" }, body: JSON.stringify(body) });
      const res = await payRoute(r, env, new URL(r.url), { userOf: async () => ({ id: "u1" }), underLimit: async () => true, grade, prices: PRICES, wait: 0 });
      return { status: res.status, body: await res.json() };
    };
    return { go, calls, grade };
  };
  const ASK = { score: 287, choice: "refund", email: "ana@correo.com" };
  it("grades with its own keys, and keeps the guarantee with payments turned off", async () => {
    vi.setSystemTime(AFTER);
    const t = setup();
    expect((await t.go("guarantee")).body).toMatchObject({ canClaim: true, sims: { done: 2 }, from });
    expect(t.grade).toHaveBeenCalledWith("S11-A_1ra", { 1: "A" });
    expect((await t.go("claim", ASK)).status).toBe(200);
    expect(t.calls.at(-1)).toEqual(["pay_claim", expect.objectContaining({ p_score: 287, p_choice: "refund", p_payment: DID.ruta.payment, p_evidence: expect.objectContaining({ weeks: WEEKS }) })]);
    vi.useRealTimers();
  });
  it("refuses what does not meet the conditions", async () => {
    vi.setSystemTime(AFTER);
    const saved = (t) => t.calls.some(([n]) => n === "pay_claim");
    for (const [args, ask, status] of [
      [[DID, 0.3], ASK, 409], [[], { ...ASK, score: 300 }, 400], [[], { ...ASK, score: "200" }, 400], [[], { ...ASK, choice: "x" }, 400],
      [[], { ...ASK, email: "no" }, 400], [[{ ...DID, claim: { status: "denied" } }], ASK, 409], [[null], ASK, 404],
    ]) {
      const t = setup(...args);
      expect((await t.go("claim", ask)).status).toBe(status);
      expect(saved(t)).toBe(false);
    }
    vi.useRealTimers();
  });
});

describe("the card", () => {
  const G = { ...checkGuarantee({ ruta: { from }, weeks: WEEKS, runs: [...sim("S11-A", 20), ...sim("S11-B", 60)] }, AFTER), from };
  it("asks for the score and sends the choice", async () => {
    const api = { guarantee: vi.fn().mockResolvedValueOnce(G).mockResolvedValue({ ...G, claim: { status: "pending", choice: "time" } }), claim: vi.fn().mockResolvedValue({ ok: true }) };
    render(<Guarantee api={api} email="ana@correo.com" />);
    const box = await screen.findByLabelText("Puntaje global que te dio el ICFES");
    fireEvent.change(box, { target: { value: "312" } });
    expect(screen.getByText("¡Lo lograste!")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pedir mi garantía" })).toBeNull();
    fireEvent.change(box, { target: { value: "287" } });
    fireEvent.click(screen.getByRole("button", { name: "Pedir mi garantía" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Elige/);
    fireEvent.click(screen.getByRole("radio", { name: /6 meses más de Plus/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pedir mi garantía" }));
    await waitFor(() => expect(api.claim).toHaveBeenCalledWith({ score: 287, choice: "time", email: "ana@correo.com" }));
    expect(await screen.findByText(/Recibimos tu solicitud/)).toBeTruthy();
  });
  it("shows how it is going, without a form", async () => {
    render(<Guarantee api={{ guarantee: async () => ({ ...G, met: false, over: false, canClaim: false, weeks: { done: 3, need: 10 }, sims: { done: 1, need: 2, best: 321 } }) }} />);
    expect(await screen.findByText("Así va tu garantía")).toBeTruthy();
    expect(document.body.textContent).toMatch(/Tu mejor simulacro completo va en 321/);
    expect(screen.queryByLabelText("Puntaje global que te dio el ICFES")).toBeNull();
  });
});
