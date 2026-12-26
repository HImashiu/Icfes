import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { liftBoot } from "../src/lib/boot.js";
import { looksMisread } from "../src/lib/exam.js";
import { studentAlerts } from "../src/lib/workspace.js";
import { forgetWarm, maybeSignedIn, rememberProfile, rememberTerms, warmProfile, warmTerms, wasStaff } from "../src/lib/warm.js";
import Today from "../src/screens/teacher/Today.jsx";
import Consent from "../src/screens/Consent.jsx";

const page = (html) => { document.body.innerHTML = `<div id="boot"></div><div id="root">${html}</div>`; document.documentElement.classList.add("booting"); };
const up = () => document.documentElement.classList.contains("booting");
afterEach(() => { vi.useRealTimers(); localStorage.clear(); document.body.innerHTML = ""; });

describe("the opening screen", () => {
  const start = (html) => { vi.useFakeTimers(); page(html); let t = 0; const now = () => t; const go = (ms) => { for (let i = 0; i < ms; i += 50) { t += 50; vi.advanceTimersByTime(50); } }; liftBoot({ now }); return go; };
  it("stays while the app has not drawn a screen, or one is still loading", () => {
    const go = start('<div class="cx-ground"></div>');
    go(1000); expect(up()).toBe(true);
    document.getElementById("root").innerHTML += '<div data-boot-hold="hard"></div>';
    go(3000); expect(up()).toBe(true);
    document.querySelector("[data-boot-hold]").remove(); document.getElementById("root").innerHTML += "<main>Hoy</main>";
    go(200); expect(up()).toBe(false);
    go(600); expect(document.getElementById("boot")).toBeNull();
  });
  it("waits only a moment for a page that already has its shape, and never for ever", () => {
    let go = start('<main><i data-boot-hold="soft"></i></main>');
    go(1000); expect(up()).toBe(true);
    go(1200); expect(up()).toBe(false);
    vi.useRealTimers();
    go = start('<div data-boot-hold="hard"></div>');
    go(16000); expect(up()).toBe(false);
  });
});

describe("what this browser remembers to open faster", () => {
  it("only answers for the same account and forgets on sign-out", () => {
    rememberProfile({ id: "a", role: "teacher" }); rememberTerms("a", "v2");
    expect(warmProfile("a")).toMatchObject({ role: "teacher" });
    expect(warmProfile("b")).toBeNull();
    expect([warmTerms("a", "v2"), warmTerms("a", "v3"), warmTerms("b", "v2"), wasStaff()]).toEqual([true, false, false, true]);
    forgetWarm();
    expect([warmProfile("a"), warmTerms("a", "v2"), wasStaff(), maybeSignedIn()]).toEqual([null, false, false, false]);
  });
});

describe("Hoy never says there are no classes before it knows", () => {
  const api = { allMembers: async () => [], reportAttempts: async () => [] };
  const props = { api, profile: { id: "t", role: "school_admin", full_name: "Ana Ruiz" }, courses: [], assignments: [], ws: {}, receipts: [], contextName: "Todo el colegio", go: () => {} };
  it("keeps the page's shape until the classes arrive", async () => {
    const { rerender } = render(<Today {...props} loaded={false} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole("status", { name: "Cargando tu día" })).toBeTruthy();
    expect(screen.queryByText(/Tu colegio está listo/)).toBeNull();
    rerender(<Today {...props} loaded />);
    expect(await screen.findByText(/Tu colegio está listo/)).toBeTruthy();
  });
});

describe("alerts need something to have been asked", () => {
  const now = Date.parse("2026-12-26T12:00:00Z"), day = 864e5;
  const entry = (items, late = 0) => ({ name: "Ana", email: "a@x.co", late, leaves: 0, trend: null, items, summary: { joined: true, count: 1, attempts: [], areas: [], avg: 70, last: 70, lastAt: now - 60 * day } });
  const kinds = (e) => studentAlerts(e, { now }).map((a) => a.kind);
  it("nobody is inactive or late in the holidays", () => {
    expect(kinds(entry([]))).toEqual([]);
    expect(kinds(entry([{ done: false, state: "closed", due: new Date(now - 50 * day).toISOString() }], 3))).toEqual([]);
  });
  it("with work open or just closed, they are", () => {
    expect(kinds(entry([{ done: false, state: "active", due: null }]))).toContain("inactive");
    expect(kinds(entry([{ done: false, state: "closed", due: new Date(now - 5 * day).toISOString() }], 2))).toEqual(expect.arrayContaining(["inactive", "late"]));
  });
});

describe("the first questions", () => {
  it("are not ones the scanner misread", () => {
    const q = (stem, opts = ["12", "15"]) => ({ stem_md: stem, options: opts.map((t) => ({ text_md: t })) });
    expect(looksMisread(q("el denominador, por ejemplo, 3, 12, 125 siempre y cuando el 8' 23' 431 numerador"))).toBe(true);
    expect(looksMisread(q("¿Qué hizo?", ["O. establecer mecanismos", "nada"]))).toBe(true);
    expect(looksMisread(q("fragmento de un discur- so de un político"))).toBe(true);
    expect(looksMisread(q("El ángulo mide 30° 15' y el socio-cultural - según el autor - cambia. ¿Cuánto es 3 - 2?", ["A", "1 - x"]))).toBe(false);
  });
});

describe("the welcome after signing in", () => {
  it("greets by name, says what it accepts and offers the tour", () => {
    const { rerender } = render(<Consent name="Ana" personal onAccept={() => {}} onSignOut={() => {}} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Ana");
    expect(screen.getByRole("button", { name: "Acepto y empiezo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Acepto y veo cómo funciona" })).toBeTruthy();
    rerender(<Consent name="Ana" again onAccept={() => {}} onSignOut={() => {}} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Cambiamos");
  });
});
