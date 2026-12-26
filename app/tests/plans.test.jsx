import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Plans from "../src/screens/Plans.jsx";
import Setup from "../src/screens/Setup.jsx";
import { PLANS, PRICES, isAllowed, planById, priceOf, schoolRate } from "../src/lib/plans.js";
import { plansHtml } from "../scripts/plans-html.mjs";

beforeEach(() => window.localStorage.clear());
afterEach(() => cleanup());

describe("plans", () => {
  it("sells a bigger daily allowance, never answers or simulacros, and keeps the free one", () => {
    expect(PLANS.every(isAllowed)).toBe(true);
    expect(isAllowed({ paid: true, items: ["Simulacros ilimitados"] })).toBe(false);
    expect(planById("plus").items[0]).toBe("Hasta 400 preguntas al día, en vez de 15");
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
    expect(plansHtml().match(/<article/g)).toHaveLength(PLANS.length);
  });
});

describe("reserving Plus", () => {
  const fill = () => {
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
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Reservar" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/No pudimos/));
    expect(screen.queryByText("¡Reservado!")).toBeNull();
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
    fireEvent.click(screen.getByRole("button", { name: "Hacer un simulacro completo" }));
    expect(screen.getByRole("heading", { name: "Simulacro" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Empezar · 2 preguntas" })).toBeTruthy();
  });
  it("offers Plus when the free questions run out, and not to someone who has it", () => {
    const onPlus = vi.fn();
    show({ quota: { used: 40, limit: 40, remaining: 0 }, onPlus, onInvite: () => {} });
    fireEvent.click(screen.getByRole("button", { name: "Conoce Cóndor Plus" }));
    expect(onPlus).toHaveBeenCalled();
    cleanup();
    show({ quota: { used: 400, limit: 400, remaining: 0, plus: true }, onPlus, onInvite: () => {} });
    expect(screen.queryByRole("button", { name: "Conoce Cóndor Plus" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Invitar amigos/ })).toBeNull();
    cleanup();
    show({ quota: { used: 45, limit: 400, remaining: 355, plus: true }, onPlus });
    expect(screen.getByText(/Cóndor Plus: quedan 355 de 400/)).toBeTruthy();
  });
  it("starts a normal practice within the allowance", () => {
    const onStart = vi.fn();
    show({ quota: { used: 0, limit: 40, remaining: 40 }, onStart });
    fireEvent.click(screen.getByRole("button", { name: /^Empezar/ }));
    expect(onStart).toHaveBeenCalledWith("all", "practice", expect.any(Array));
  });
});
