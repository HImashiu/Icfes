import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Plans from "../src/screens/Plans.jsx";
import { plusMonth } from "../src/lib/pay.js";
import { PRICES } from "../src/lib/plans.js";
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
    subscribe: vi.fn(async () => ({ status: "trial" })), month: vi.fn(async () => ({ url: "https://checkout.wompi.co/p/?x" })), cancel: vi.fn(async () => ({})),
    askMethod: vi.fn(async (key, done) => done({ token: "tok_1", type: "CARD", last: "4242" })), go: vi.fn(), ...over,
  };
  const onPlus = vi.fn();
  render(<Plans email="ana@correo.com" signedIn onBack={() => {}} pay={pay} onPlus={onPlus} />);
  return { pay, onPlus };
}
const accept = () => screen.getAllByRole("checkbox").forEach((c) => fireEvent.click(c));

describe("paying for Plus", () => {
  it("with payments closed the screen stays as it was, with no price", async () => {
    const { pay } = show({ on: false });
    await waitFor(() => expect(pay.me).toHaveBeenCalled());
    expect(screen.getByText("Reserva tu descuento de Cóndor Plus")).toBeTruthy();
    expect(screen.queryByText(/19[.,]900/)).toBeNull();
  });
  it("tells the team what is missing", async () => {
    show({ on: false, missing: ["WOMPI_PRIVATE"] });
    expect(await screen.findByText(/falta configurar WOMPI_PRIVATE/)).toBeTruthy();
  });
  it("starts the free days: says what is paid today and later, needs the three boxes, and updates the plan", async () => {
    const { pay, onPlus } = show([NEW, { ...NEW, until: "2027-01-03T15:00:00Z", sub: { ...SUB, status: "trial", next: "2027-01-03T15:00:00Z" } }]);
    const go = await screen.findByRole("button", { name: "Empezar 7 días gratis" });
    expect(screen.getByText("Hoy pagas").nextSibling.textContent).toBe("$0");
    expect(screen.getByText("Primer cobro").nextSibling.textContent).toMatch(/^\$19[.,]900 el /);
    fireEvent.click(go);
    expect(screen.getByRole("alert").textContent).toMatch(/tres casillas/);
    expect(pay.askMethod).not.toHaveBeenCalled();
    accept();
    fireEvent.click(go);
    expect(await screen.findByText("Estás en tus días gratis")).toBeTruthy();
    expect(pay.subscribe).toHaveBeenCalledWith(expect.objectContaining({ token: "tok_1", type: "CARD", trial: true, amount: 1990000, email: "ana@correo.com", accept: expect.objectContaining({ terms: "T", data: "D", adult: true }) }));
    expect(onPlus).toHaveBeenCalled();
    expect(screen.getByText("3 de enero de 2027")).toBeTruthy();
  });
  it("a card that already had the free days can pay the first month", async () => {
    const { pay } = show(NEW, { subscribe: vi.fn(async () => { throw new Error("trial_used"); }) });
    const go = await screen.findByRole("button", { name: "Empezar 7 días gratis" });
    accept(); fireEvent.click(go);
    const paid = await screen.findByRole("button", { name: /^Suscribirme · \$19[.,]900 al mes$/ });
    expect(screen.getByRole("alert").textContent).toMatch(/ya usó los días gratis/);
    fireEvent.click(paid);
    await waitFor(() => expect(pay.subscribe).toHaveBeenLastCalledWith(expect.objectContaining({ trial: false })));
  });
  it("one month goes to Wompi's page and does not renew", async () => {
    const { pay } = show(NEW);
    fireEvent.click(await screen.findByRole("radio", { name: /Solo un mes/ }));
    expect(screen.queryByText("Después")).toBeNull();
    accept();
    fireEvent.click(screen.getByRole("button", { name: /^Pagar un mes/ }));
    await waitFor(() => expect(pay.go).toHaveBeenCalledWith("https://checkout.wompi.co/p/?x"));
    expect(pay.askMethod).not.toHaveBeenCalled();
  });
  it("shows the next charge and cancels in two taps", async () => {
    const { pay } = show([{ ...NEW, until: SUB.next, sub: SUB }, { ...NEW, trial: 0, until: SUB.next, sub: { ...SUB, status: "canceled" } }]);
    expect(await screen.findByText("Tienes Cóndor Plus")).toBeTruthy();
    expect(screen.getByText("27 de enero de 2027")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar la suscripción" }));
    expect(screen.getByText(/Sigues con Plus hasta el 27 de enero de 2027/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sí, cancelar" }));
    expect(await screen.findByText(/No hay más cobros programados/)).toBeTruthy();
    expect(pay.cancel).toHaveBeenCalledTimes(1);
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
});
