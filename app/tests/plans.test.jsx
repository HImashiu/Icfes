import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Plans from "../src/screens/Plans.jsx";
import Setup from "../src/screens/Setup.jsx";
import { PLANS, PRICES, calendars, dealAt, isAllowed, openPlans, planById, priceOf, quoteOf, schoolRate } from "../src/lib/plans.js";
import { plansHtml } from "../scripts/plans-html.mjs";

beforeEach(() => window.localStorage.clear());
afterEach(() => cleanup());

describe("plans", () => {
  it("sells a bigger daily allowance, never answers or simulacros, and keeps the free one", () => {
    expect(PLANS.every(isAllowed)).toBe(true);
    expect(isAllowed({ paid: true, items: ["Simulacros ilimitados"] })).toBe(false);
    expect(planById("plus").items[0]).toBe("Hasta 100 preguntas al día, en vez de 15");
    expect(planById("libre").items[0]).toContain("15 preguntas del ICFES al día (40 el primero)");
    expect(planById("libre").items).toContain("Un grupo nuevo de preguntas cada mes");
  });
  it("shows no number for a paid plan until prices are published", () => {
    expect(PRICES.published).toBe(false);
    for (const p of PLANS.filter((x) => x.paid)) expect(priceOf(p).main).not.toMatch(/\d/);
    expect(plansHtml()).not.toMatch(/\$\s?\d/);
    expect(priceOf(planById("colegio"), { ...PRICES, published: true }).main).toMatch(/^Desde \$55[.,]000$/);
    expect([10, 49, 50, 149, 150, 900].map((n) => schoolRate(n))).toEqual([90000, 90000, 70000, 70000, 55000, 55000]);
    expect(priceOf(planById("plus"), { ...PRICES, published: true }).main).toMatch(/^\$19[.,]900$/);
  });
  it("the landing gets one ticket per plan", () => {
    expect(plansHtml().match(/<article/g)).toHaveLength(openPlans().length);
  });
  it("prices the exam plan by the time left, and stops offering it when a month is enough", () => {
    const at = (day, cal) => quoteOf("examen", { cal, from: new Date(`${day}T12:00:00-05:00`) });
    expect(at("2026-12-27", "B").cents).toBe(5490000);
    expect(at("2026-12-27", "A").cents).toBe(8990000); // the most it costs
    expect(at("2026-12-27", "A").until.toISOString()).toBe("2027-08-23T04:59:59.000Z"); // the end of 22 August in Bogotá
    expect(at("2027-07-10", "A").cents).toBe(2490000); // the least
    expect(at("2027-07-25", "A")).toBeNull();
    expect(quoteOf("examen", { cal: "C" })).toBeNull();
    expect(quoteOf("examen", { cal: "toString" })).toBeNull();
    // Never dearer than paying month by month for the same time.
    for (let d = new Date("2026-12-27T12:00:00Z"); quoteOf("examen", { cal: "A", from: d }); d = new Date(d.getTime() + 864e5)) {
      const q = quoteOf("examen", { cal: "A", from: d });
      expect(q.cents).toBeLessThan(Math.ceil((q.until - d) / (30.5 * 864e5)) * PRICES.plus * 100);
    }
    expect(calendars(new Date("2026-12-27T12:00:00Z"))).toEqual(["B", "A"]);
    expect(calendars(new Date("2027-04-20T12:00:00Z"))).toEqual(["A"]);
    expect(openPlans(new Date("2027-08-01T12:00:00Z")).map((p) => p.id)).toEqual(["libre", "plus", "ruta", "parche", "colegio"]);
  });
  it("the flash deal is real: one weekend a month, on the price of every other day", () => {
    const P = { ...PRICES, published: true }, on = new Date("2027-01-31T12:00:00-05:00"), off = new Date("2027-02-01T00:00:00-05:00");
    expect(dealAt(new Date("2027-01-29T17:59:59-05:00"))).toBeNull();
    expect(dealAt(new Date("2027-01-29T18:00:00-05:00")).until.toISOString()).toBe("2027-02-01T05:00:00.000Z");
    expect(dealAt(off)).toBeNull();
    expect(dealAt(on, { ...PRICES, deal: null })).toBeNull();
    let days = 0; // of 2027 with a deal at noon: Saturday and Sunday, twelve times
    for (let d = new Date("2027-01-01T17:00:00Z"); d < new Date("2028-01-01T05:00:00Z"); d = new Date(d.getTime() + 864e5)) if (dealAt(d)) days += 1;
    expect(days).toBe(24);
    for (const [id, x] of [["ruta", {}], ["examen", { cal: "A" }], ["examen", { cal: "B" }]]) {
      const deal = quoteOf(id, { ...x, from: on, at: on }), usual = quoteOf(id, { ...x, from: on, at: off });
      expect(usual.was).toBeUndefined();
      expect(deal.was).toBe(usual.cents);
      expect(deal.cents).toBeLessThanOrEqual(usual.cents * 0.75); // never less than what it says
      expect(deal.cents).toBeGreaterThan(usual.cents * 0.74);
    }
    for (const id of ["plus", "parche"]) expect(quoteOf(id, { at: on }).was).toBeUndefined(); // what renews never goes up
    expect(priceOf(planById("ruta"), P, on, true).was).toMatch(/49[.,]900/);
    expect(priceOf(planById("ruta"), P, on).was).toBeUndefined(); // the public pages are built once
    expect(priceOf(planById("ruta"), PRICES, on, true).was).toBeUndefined(); // no prices, no deal
  });
  it("twelve weeks and a place in a parche also cost less than month by month", () => {
    expect(PRICES.ruta.price).toBeLessThan(3 * PRICES.plus);
    expect(PRICES.parche.price / PRICES.parche.people).toBeLessThan(PRICES.plus);
    expect(priceOf(planById("parche"), { ...PRICES, published: true }).sub).toMatch(/\$14[.,]975 cada uno/);
  });
});

describe("reserving Plus", () => {
  const fill = () => {
    fireEvent.click(screen.getByRole("button", { name: "Reservar con descuento" }));
    fireEvent.click(screen.getByRole("radio", { name: "$20.000" }));
    fireEvent.change(screen.getByLabelText("Tu correo"), { target: { value: "ana@correo.com" } });
  };
  it("needs permission to write, then saves the email with the fair price", async () => {
    const save = vi.fn().mockResolvedValue("ok");
    render(<Plans onBack={() => {}} save={save} />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Reservar" }));
    expect(screen.getByRole("alert").textContent).toMatch(/casilla/);
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Reservar" }));
    await screen.findByText("¡Reservado!");
    expect(save).toHaveBeenCalledWith("save_lead", expect.objectContaining({ p_email: "ana@correo.com", p_kind: "plan", p_consent: true, p_payload: { plan: "plus", precio_mes: 20000 } }));
  });
  it("says so when it could not be saved", async () => {
    render(<Plans email="ana@correo.com" onBack={() => {}} save={vi.fn().mockRejectedValue(new Error("x"))} />);
    fireEvent.click(screen.getByRole("button", { name: "Reservar con descuento" }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Reservar" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/No pudimos/));
    expect(screen.queryByText("¡Reservado!")).toBeNull();
  });
});

describe("which plan is reserved", () => {
  it("keeps the plan that was chosen", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const save = vi.fn().mockResolvedValue("ok");
    render(<Plans email="ana@correo.com" onBack={() => {}} save={save} />);
    fireEvent.click(screen.getByRole("radio", { name: "Ruta 300+" }));
    fireEvent.click(screen.getByRole("button", { name: "Reservar con descuento" }));
    expect(screen.getByRole("heading", { name: "Reserva tu descuento de Ruta 300+" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "$20.000" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Reservar" }));
    await screen.findByText("¡Reservado!");
    expect(save).toHaveBeenCalledWith("save_lead", expect.objectContaining({ p_payload: { plan: "ruta", precio_mes: null } }));
  });
});

describe("Practicar", () => {
  const exam = { questions: [{ key: "a", section: "Matemáticas" }, { key: "b", section: "Lectura crítica" }], sections: [{ name: "Matemáticas", questions: [{ key: "a", section: "Matemáticas" }] }, { name: "Lectura crítica", questions: [{ key: "b", section: "Lectura crítica" }] }] };
  const show = (over) => render(<Setup exam={exam} slug="S11-A_1ra" exams={[]} onStart={() => {}} onBack={() => {}} onPickExam={() => {}} {...over} />);
  it("with today's questions used up, offers what is still open instead of a dead button", () => {
    const onRepechaje = vi.fn();
    show({ quota: { used: 40, limit: 40, remaining: 0 }, pendingKeys: ["a", "b"], onRepechaje });
    expect(screen.queryByRole("button", { name: /^Empezar/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Repasar 2 errores" }));
    expect(onRepechaje).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Hacer un simulacro" }));
    expect(screen.getByRole("tab", { name: "Simulacro" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Empezar · 2 preguntas" })).toBeTruthy();
  });
  it("offers Plus when the free questions run out, and not to someone who has it", () => {
    const onPlus = vi.fn();
    show({ quota: { used: 40, limit: 40, remaining: 0 }, onPlus, onInvite: () => {} });
    fireEvent.click(screen.getByRole("button", { name: /Con Plus son 100 preguntas al día/ }));
    expect(onPlus).toHaveBeenCalled();
    cleanup();
    show({ quota: { used: 100, limit: 100, remaining: 0, plus: true }, onPlus, onInvite: () => {} });
    expect(screen.queryByRole("button", { name: /Con Plus son/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Invitar amigos/ })).toBeNull();
    cleanup();
    show({ quota: { used: 45, limit: 100, remaining: 55, plus: true }, onPlus });
    expect(screen.getByText("Hoy te quedan 55 de 100 preguntas.")).toBeTruthy();
  });
  it("a simulacro asks for the session first, in plain sight", () => {
    const onPickExam = vi.fn(), onStart = vi.fn();
    show({ preset: { scope: "all", mode: "timed" }, exams: [{ slug: "S11-A_1ra", status: "ready" }, { slug: "S11-A_2da", status: "ready" }], onPickExam, onStart });
    expect(screen.getByRole("radio", { name: /Sesión 1/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /Sesión 2/ }));
    expect(onPickExam).toHaveBeenCalledWith("S11-A_2da");
    fireEvent.click(screen.getByRole("radio", { name: /Como cuadernillo/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Empezar/ }));
    expect(onStart).toHaveBeenCalledWith("all", "timed", expect.any(Array), null);
  });
  it("starts a normal practice within the allowance", () => {
    const onStart = vi.fn();
    show({ quota: { used: 0, limit: 40, remaining: 40 }, onStart });
    fireEvent.click(screen.getByRole("button", { name: /^Empezar/ }));
    expect(onStart).toHaveBeenCalledWith("all", "practice", expect.any(Array), 2);
  });
});
