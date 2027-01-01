import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Plans from "../src/screens/Plans.jsx";
import { plusMonth } from "../src/lib/pay.js";
import { PRICES, quoteOf } from "../src/lib/plans.js";
import { loadGoal, saveGoal } from "../src/lib/goal.js";
import { PLUS_DAILY_QUESTIONS } from "../src/lib/practiceQuota.js";
import { WEEKLY, applyPlan, rutaOf, stageOf } from "../src/lib/ruta.js";
import { weekPlan } from "../src/lib/studyPlan.js";
import { plansHtml } from "../scripts/plans-html.mjs";

beforeEach(() => { window.localStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => cleanup());

const NEW = { on: true, test: true, until: null, sub: null, last: null, waiting: false, amount: 1990000, trial: 7, key: "pub_test_a", accept: { terms: { token: "T", link: "https://wompi.com/a" }, data: { token: "D", link: "https://wompi.com/b" } } };
const SUB = { status: "active", method: "CARD", label: "VISA 4242", email: "mama@correo.com", amount: 1990000, next: "2027-01-27T15:00:00Z" };
function show(states, over = {}) {
  const list = [states].flat();
  let i = 0;
  const pay = {
    me: vi.fn(async () => list[Math.min(i++, list.length - 1)]),
    subscribe: vi.fn(async () => ({ status: "trial" })), join: vi.fn(async () => ({})), leave: vi.fn(async () => ({ left: true })), month: vi.fn(async () => ({ url: "https://checkout.wompi.co/p/?x" })), cancel: vi.fn(async () => ({})),
    askMethod: vi.fn(async (key, done) => done({ token: "tok_1", type: "CARD", last: "4242" })), go: vi.fn(), ...over,
  };
  const onPlus = vi.fn();
  render(<Plans email="ana@correo.com" signedIn prices={{ ...PRICES, deal: null }} onBack={() => {}} pay={pay} onPlus={onPlus} />);
  return { pay, onPlus };
}
// The first step is only the plan; paying comes after continuing.
const next = async (plan) => { const go = await screen.findByRole("button", { name: /^(Probar 7 días gratis|Continuar)$/ }); if (plan) fireEvent.click(screen.getByRole("radio", { name: plan })); expect(screen.queryByText("Hoy pagas")).toBeNull(); fireEvent.click(plan ? screen.getByRole("button", { name: /^(Probar 7 días gratis|Continuar)$/ }) : go); };
const accept = () => screen.getAllByRole("checkbox").forEach((c) => fireEvent.click(c));

describe("paying for Plus", () => {
  it("with payments closed the screen stays as it was, with no price", async () => {
    const { pay } = show({ on: false });
    await waitFor(() => expect(pay.me).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("button", { name: "Reservar con descuento" }));
    expect(screen.getByText("Reserva tu descuento de Cóndor Plus")).toBeTruthy();
    expect(screen.queryByText(/19[.,]900/)).toBeNull();
  });
  it("tells the team what is missing", async () => {
    show({ on: false, missing: ["WOMPI_PRIVATE"] });
    expect(await screen.findByText(/falta configurar WOMPI_PRIVATE/)).toBeTruthy();
  });
  it("starts the free days: says what is paid today and later, needs the three boxes, and updates the plan", async () => {
    const { pay, onPlus } = show([NEW, { ...NEW, until: "2027-01-03T15:00:00Z", sub: { ...SUB, status: "trial", next: "2027-01-03T15:00:00Z" } }]);
    await next();
    const go = screen.getByRole("button", { name: "Empezar 7 días gratis" });
    expect(screen.getByText("Hoy pagas").nextSibling.textContent).toBe("$0");
    expect(screen.getByText("Primer cobro").nextSibling.textContent).toMatch(/^\$19[.,]900 el /);
    fireEvent.click(go);
    expect(screen.getByRole("alert").textContent).toMatch(/tres casillas/);
    expect(pay.askMethod).not.toHaveBeenCalled();
    accept();
    fireEvent.click(go);
    expect(await screen.findByText(/Estás en tus días gratis/)).toBeTruthy();
    expect(pay.subscribe).toHaveBeenCalledWith(expect.objectContaining({ token: "tok_1", type: "CARD", trial: true, amount: 1990000, email: "ana@correo.com", accept: expect.objectContaining({ terms: "T", data: "D", adult: true }) }));
    expect(onPlus).toHaveBeenCalled();
    expect(screen.getByText("3 de enero de 2027", { selector: "dd" })).toBeTruthy();
  });
  it("a card that already had the free days can pay the first month", async () => {
    const { pay } = show(NEW, { subscribe: vi.fn(async () => { throw new Error("trial_used"); }) });
    await next();
    const go = screen.getByRole("button", { name: "Empezar 7 días gratis" });
    accept(); fireEvent.click(go);
    const paid = await screen.findByRole("button", { name: /^Suscribirme · \$19[.,]900 al mes$/ });
    expect(screen.getByRole("alert").textContent).toMatch(/ya usó los días gratis/);
    fireEvent.click(paid);
    await waitFor(() => expect(pay.subscribe).toHaveBeenLastCalledWith(expect.objectContaining({ trial: false })));
  });
  it("one month goes to Wompi's page and does not renew", async () => {
    const { pay } = show(NEW);
    await next();
    fireEvent.click(screen.getByRole("radio", { name: /Solo un mes/ }));
    expect(screen.queryByText("Después")).toBeNull();
    accept();
    fireEvent.click(screen.getByRole("button", { name: /^Pagar un mes/ }));
    await waitFor(() => expect(pay.go).toHaveBeenCalledWith("https://checkout.wompi.co/p/?x"));
    expect(pay.askMethod).not.toHaveBeenCalled();
  });
  it("shows the next charge and cancels in two taps", async () => {
    const { pay } = show([{ ...NEW, until: SUB.next, sub: SUB }, { ...NEW, trial: 0, until: SUB.next, sub: { ...SUB, status: "canceled" } }]);
    expect(await screen.findByText(/Se renueva cada mes/)).toBeTruthy();
    expect(screen.getByText("27 de enero de 2027", { selector: "dd" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar la suscripción" }));
    expect(screen.getByText(/Sigues con Plus hasta el 27 de enero de 2027/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sí, cancelar" }));
    expect(await screen.findByText(/No hay más cobros programados/)).toBeTruthy();
    expect(pay.cancel).toHaveBeenCalledTimes(1);
  });
  it("one month paid once: shows the plan, not the shop, and says there is nothing to cancel", async () => {
    show({ ...NEW, trial: 0, until: SUB.next, last: { status: "approved", kind: "once", plan: "plus", amount: 1990000, at: "2026-12-27T15:00:00Z" } });
    expect(await screen.findByText("Tu plan ahora")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Cóndor Plus" })).toBeTruthy();
    expect(screen.getByText(/no se renueva y no hay nada que cancelar/)).toBeTruthy();
    expect(screen.getByText("Termina").nextSibling.textContent).toBe("27 de enero de 2027");
    expect(screen.queryByRole("button", { name: "Cancelar la suscripción" })).toBeNull();
    // Nothing for sale until it is asked for
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: /Suscribirme/ })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Alargar o cambiar de plan/ }));
    expect(screen.getByRole("radio", { name: "Mes a mes" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("button", { name: /Suscribirme/ })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/días gratis/); // this account has none left
  });
  it("with a subscription the shop does not open at all", async () => {
    show({ ...NEW, until: SUB.next, sub: SUB });
    expect(await screen.findByText(/Se renueva cada mes/)).toBeTruthy();
    expect(screen.getByText("Próximo cobro").nextSibling.textContent).toBe("27 de enero de 2027");
    expect(screen.queryByRole("button", { name: /Alargar o cambiar/ })).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });
  it("whoever pays can still cancel when payments are closed", async () => {
    show({ on: false, until: SUB.next, sub: SUB, amount: 1990000 });
    expect(await screen.findByRole("button", { name: "Cancelar la suscripción" })).toBeTruthy();
  });
  it("says when a charge failed and when it will be tried again, and when the bank said no", async () => {
    show({ ...NEW, sub: { ...SUB, status: "past_due" } });
    expect((await screen.findByRole("alert")).textContent).toMatch(/no pasó\. Lo intentamos otra vez el 27 de enero/);
    cleanup();
    show({ ...NEW, last: { status: "declined", kind: "monthly", at: new Date().toISOString() } });
    expect((await screen.findByRole("alert")).textContent).toMatch(/el banco lo rechazó/);
  });
  it("waits for the bank instead of offering to pay again", async () => {
    show({ ...NEW, sub: { ...SUB, status: "pending" }, waiting: true });
    expect(await screen.findByText("Confirmando tu pago")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /gratis|Suscribirme/ })).toBeNull();
  });
  it("counts the month like the database, and the landing still sells nothing", () => {
    expect(plusMonth(new Date("2027-01-31T12:00:00Z")).toISOString()).toBe("2027-02-28T12:00:00.000Z");
    expect(plusMonth(new Date("2026-12-27T12:00:00Z")).toISOString()).toBe("2027-01-27T12:00:00.000Z");
    expect(PRICES.published).toBe(false);
    expect(plansHtml()).toContain("Reservar mi descuento");
  });
  it("the exam plan: pick the calendar, one payment until that day", async () => {
    const { pay } = show(NEW);
    await next("Hasta el examen");
    fireEvent.click(screen.getByRole("radio", { name: /Calendario A/ }));
    expect(screen.getByText("Plus hasta el").nextSibling.textContent).toBe("22 de agosto de 2027");
    expect(screen.queryByText("Después")).toBeNull();
    accept();
    fireEvent.click(screen.getByRole("button", { name: /^Pagar · \$/ }));
    await waitFor(() => expect(pay.month).toHaveBeenCalledWith(expect.objectContaining({ plan: "examen", cal: "A", amount: quoteOf("examen", { cal: "A" }).cents })));
  });
  it("the route: the score chosen travels with the payment, and no score is promised", async () => {
    const { pay } = show(NEW);
    await next("Ruta 300+");
    fireEvent.click(screen.getByRole("radio", { name: /^350/ }));
    expect(screen.getAllByText(/ningún plan puede asegurarlo/).length).toBeGreaterThan(0);
    accept();
    fireEvent.click(screen.getByRole("button", { name: /^Pagar · \$49/ }));
    await waitFor(() => expect(pay.month).toHaveBeenCalledWith(expect.objectContaining({ plan: "ruta", target: 350, amount: 4990000 })));
  });
  it("a parche has no free days and is charged every month", async () => {
    const { pay } = show(NEW);
    await next("Plan Parche");
    expect(screen.getByText("Hoy pagas").nextSibling.textContent).toMatch(/59/);
    accept();
    fireEvent.click(screen.getByRole("button", { name: /^Pagar el parche/ }));
    await waitFor(() => expect(pay.subscribe).toHaveBeenCalledWith(expect.objectContaining({ plan: "parche", trial: false, amount: 5990000 })));
  });
  it("whoever pays the parche sees the code and can take someone out", async () => {
    const { pay } = show({ ...NEW, until: SUB.next, sub: { ...SUB, plan: "parche", amount: 5990000, code: "abcd2345", seats: [{ id: "x1", name: "Sofía" }], free: 2 } });
    expect(await screen.findByText("ABCD2345")).toBeTruthy();
    expect(screen.getAllByText("Puesto libre")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Sacar a Sofía" }));
    expect(pay.leave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sí, sacar" }));
    await waitFor(() => expect(pay.leave).toHaveBeenCalledWith("x1"));
  });
  it("a parche link leaves its code ready, and joining updates the plan", async () => {
    window.history.replaceState(null, "", "/app/?plus=ABCD2345#planes");
    const { pay, onPlus } = show([NEW, { ...NEW, until: SUB.next, seat: { owner: "Juan", live: true } }]);
    expect((await screen.findByLabelText("Código del parche")).value).toBe("ABCD2345");
    expect(window.location.search).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Entrar al parche" }));
    expect((await screen.findByText(/Estás en el parche de/)).textContent).toMatch(/Juan/);
    expect(screen.getByText("Plus hasta el").nextSibling.textContent).toBe("27 de enero de 2027");
    expect(pay.join).toHaveBeenCalledWith("abcd2345");
    expect(onPlus).toHaveBeenCalled();
    expect(localStorage.getItem("condor:plus-code")).toBeNull();
  });
  it("says when the parche is full", async () => {
    show(NEW, { join: vi.fn(async () => { throw new Error("full"); }) });
    fireEvent.click(await screen.findByRole("button", { name: /Tengo el código de un parche/ }));
    fireEvent.change(screen.getByLabelText("Código del parche"), { target: { value: "abcd-2345" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar al parche" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/cuatro personas/);
  });
});

describe("Ruta 300+", () => {
  const from = Date.parse("2027-01-04T12:00:00Z"), day = 864e5;
  const plan = { id: "ruta", from: new Date(from).toISOString(), meta: { target: 350 } };
  const did = (d, n) => ({ at: from + d * day, perArea: [{ name: "Inglés", answered: n }] });
  it("fills each week with what was practised in it", () => {
    const r = rutaOf(plan, [did(-1, 500), did(0, 100), did(6, 80), did(8, 50), did(200, 90)], from + 9 * day);
    expect(r).toMatchObject({ target: 350, each: 180, week: 2, left: 130, full: 1 });
    expect(r.weeks.map((w) => w.state).slice(0, 3)).toEqual(["full", "now", "next"]);
    expect([1, 4, 9, 12].map((n) => stageOf(n).name)).toEqual(["Bases", "Ritmo", "Examen", "Cierre"]);
    expect(rutaOf(plan, [], from + 400 * day).week).toBe(12);
    expect(rutaOf({ id: "examen" })).toBeNull();
    expect(rutaOf({ ...plan, meta: null }, [], from).target).toBe(300);
  });
  it("a week never asks for more than Plus gives", () => {
    for (const n of Object.values(WEEKLY)) { expect(n).toBeLessThanOrEqual(7 * PLUS_DAILY_QUESTIONS); expect(n * 4.4).toBeLessThan(1200); }
  });
  it("the daily plan adds up to the week of the route", () => {
    const w = weekPlan({ weekly: 180, daysLeft: 200, now: from });
    expect(w.perDay).toBe(30);
    expect(w.days.filter((d) => d.kind === "area")).toHaveLength(6);
  });
  it("sets the goal once, and respects a later change", () => {
    expect(applyPlan(plan)).toBe(true);
    expect(loadGoal().target).toBe(350);
    saveGoal({ ...loadGoal(), target: 400 });
    expect(applyPlan(plan)).toBe(false);
    expect(loadGoal().target).toBe(400);
    applyPlan({ id: "examen", from: "x", meta: { cal: "B" } });
    expect(loadGoal()).toMatchObject({ examDate: "2027-04-18", target: 400 });
  });
});
