import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DeleteAccount from "../src/components/DeleteAccount.jsx";
import { Deletions } from "../src/screens/Guarantees.jsx";
import Plans from "../src/screens/Plans.jsx";
import { PRICES } from "../src/lib/plans.js";
import { inPlay, playStore } from "../src/lib/playStore.js";

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); delete window.getDigitalGoodsService; delete window.PaymentRequest; });

const ME = { on: true, test: false, store: "play", until: null, sub: null, last: null, waiting: false, trial: 7 };
const FAR = new Date(Date.now() + 40 * 864e5).toISOString();
function show({ states = [ME], details = { value: 19900, currency: "COP", trial: 7 }, open, done = { status: "trial" } } = {}) {
  let i = 0;
  const pay = { me: vi.fn(async () => states[Math.min(i++, states.length - 1)]), playBuy: vi.fn(async (b) => ({ sku: `${b.plan}_${b.amount / 100}`, intent: "x" })), playDone: vi.fn(async () => done), cancel: vi.fn(async () => ({})), join: vi.fn(), leave: vi.fn() };
  const google = { details: vi.fn(async () => details), open: open ?? vi.fn(async () => ({ token: "TOK", close: vi.fn(async () => {}) })), settle: vi.fn(async () => 0), remember: vi.fn() };
  render(<Plans signedIn prices={{ ...PRICES, published: true, deal: null }} onBack={() => {}} pay={pay} google={google} />);
  return { pay, google };
}
const next = async () => fireEvent.click(await screen.findByRole("button", { name: "Probar 7 días gratis" }));

describe("Plus inside the Android app", () => {
  it("shows Google's price and free days, and nothing about Wompi or paying elsewhere", async () => {
    const { pay, google } = show({ states: [ME, { ...ME, until: FAR, sub: { status: "trial", method: "PLAY", sku: "plus_19900", label: "Google Play", amount: 1990000, next: FAR, plan: "plus" } }] });
    await next();
    const go = await screen.findByRole("button", { name: "Empezar 7 días gratis" });
    expect(pay.me).toHaveBeenCalledWith("play");
    expect(document.body.textContent).not.toMatch(/wompi|PSE|Bancolombia|colegio\?/i);
    expect(document.querySelector('a[href*="propuesta"]')).toBeNull();
    fireEvent.click(go);
    expect(await screen.findByText(/Estás en tus días gratis/)).toBeTruthy();
    expect(pay.playBuy).toHaveBeenCalledWith({ plan: "plus", amount: 1990000 });
    expect(pay.playDone).toHaveBeenCalledWith({ sku: "plus_19900", token: "TOK" });
    expect(google.remember).toHaveBeenCalledWith("TOK");
    expect(screen.getByRole("link", { name: "Ver la suscripción en Google Play" }).href).toMatch(/play\.google\.com.*com\.condoricfes\.app.*plus_19900/);
  });
  it("no free days when Google gives none: it says what is paid today", async () => {
    show({ details: { value: 19900, currency: "COP", trial: 0 } });
    await next();
    expect(await screen.findByRole("button", { name: /Suscribirme · \$19[.,]900 al mes/ })).toBeTruthy();
  });
  it("closing Google's window leaves everything as it was", async () => {
    const { pay } = show({ open: vi.fn(async () => null) });
    await next();
    fireEvent.click(await screen.findByRole("button", { name: "Empezar 7 días gratis" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Empezar 7 días gratis" }).disabled).toBe(false));
    expect(pay.playDone).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("a slow connection asks for one more tap, without asking the server again", async () => {
    let n = 0;
    const { pay } = show({ open: vi.fn(async () => { if (!n++) throw new Error("play_again"); return null; }) });
    await next();
    fireEvent.click(await screen.findByRole("button", { name: "Empezar 7 días gratis" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/otra vez/);
    fireEvent.click(screen.getByRole("button", { name: "Empezar 7 días gratis" }));
    await waitFor(() => expect(n).toBe(2));
    expect(pay.playBuy).toHaveBeenCalledTimes(1);
  });
  it("a purchase nobody could match is never shown as done", async () => {
    show({ done: { status: "refused" } });
    await next();
    fireEvent.click(await screen.findByRole("button", { name: "Empezar 7 días gratis" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/no confirmó esa compra/);
  });
  it("without Google Play it says what to do, and never offers another way to pay", async () => {
    show({ details: null });
    await next();
    expect((await screen.findByRole("alert")).textContent).toMatch(/Actualiza Google Play/);
    expect(document.body.textContent).not.toMatch(/wompi/i);
  });
});

describe("Google's shop from the page", () => {
  it("knows it is in the app only there", () => {
    expect(inPlay()).toBe(false);
    window.history.replaceState(null, "", "/app/?fuente=play");
    expect(inPlay()).toBe(true);
    window.history.replaceState(null, "", "/app/");
    expect(inPlay()).toBe(true); // the same tab, after signing in
  });
  it("reads the price, opens the window and settles what was left", async () => {
    window.getDigitalGoodsService = vi.fn(async () => ({
      getDetails: async () => [{ itemId: "plus_19900", price: { value: "19900.000000", currency: "COP" }, freeTrialPeriod: "P1W" }],
      listPurchases: async () => [{ itemId: "plus_19900", purchaseToken: "A" }, { itemId: "otra", purchaseToken: "B" }],
    }));
    let asked;
    window.PaymentRequest = class { constructor(m) { asked = m; } async show() { return { details: { purchaseToken: "T" }, complete: async () => {} }; } };
    expect(await playStore.details("plus_19900")).toEqual({ value: 19900, currency: "COP", trial: 7 });
    expect((await playStore.open({ sku: "plus_19900", intent: "i" })).token).toBe("T");
    expect(asked[0]).toMatchObject({ supportedMethods: "https://play.google.com/billing", data: { sku: "plus_19900", obfuscatedProfileId: "i" } });
    const api = { playDone: vi.fn(async () => ({ status: "active" })) };
    expect(await playStore.settle(api)).toBe(1);
    expect(await playStore.settle(api)).toBe(0);
    expect(api.playDone).toHaveBeenCalledTimes(1);
  });
});

describe("deleting the account", () => {
  it("asks first, says the day, and can be undone", async () => {
    const api = vi.fn(async (_, { p_what }) => (p_what === "ask" ? { asked: "2026-12-27T12:00:00Z", on: "2027-01-03T12:00:00Z", school: false } : { asked: null, on: null, school: false }));
    render(<DeleteAccount api={api} />);
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar mi cuenta" }));
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));
    expect(await screen.findByText(/se elimina el 3 de enero de 2027/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Conservar mi cuenta" }));
    expect(await screen.findByRole("button", { name: "Eliminar mi cuenta" })).toBeTruthy();
  });
  it("the team sees who is in a course", async () => {
    render(<Deletions load={async () => [{ name: "Ana", email: "ana@example.com", role: "student", at: "2026-12-27T12:00:00Z" }]} />);
    expect((await screen.findByRole("listitem")).textContent).toMatch(/Ana.*27 de diciembre/);
  });
  it("with a subscription, it is cancelled first", async () => {
    const onPlans = vi.fn();
    render(<DeleteAccount onPlans={onPlans} api={vi.fn(async (_, { p_what }) => { if (p_what === "ask") throw new Error("cancel_first"); return { asked: null }; })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar mi cuenta" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ir a Planes" }));
    expect(onPlans).toHaveBeenCalled();
  });
});
