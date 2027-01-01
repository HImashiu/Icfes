// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Album from "../src/screens/Album.jsx";
import Home from "../src/screens/Home.jsx";
import { ALBUM_AREAS, albumOf, loadStuck, newLaminas } from "../src/lib/album.js";
import { loadGoal, readQuickGoal, saveGoal } from "../src/lib/goal.js";
import { setDemoHistory } from "../src/lib/local.js";
import { clearQuickStart } from "../src/lib/quickStart.js";
import { studentTour } from "../src/lib/tours.jsx";

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); setDemoHistory([]); });

const exam = { title: "S11-A", questions: [{ key: "1", section: "Inglés" }], sections: [{ name: "Inglés", questions: [{ key: "1" }] }] };
const exams = [{ slug: "S11-A_1ra" }, { slug: "S11-A_2da" }];
const home = (props = {}) => render(<Home exam={exam} slug="S11-A_1ra" exams={exams} onGo={() => {}} onSetup={() => {}} onStartSession={() => {}} {...props} />);

let id = 0;
const attempt = (area, n, correct = 0) => {
  const keys = Array.from({ length: n }, () => `q${++id}`);
  return { id: `a${id}`, title: "Práctica", mode: "practice", at: Date.now() - 36e5, answered: n, total: n, keyed: true, correct, outOf: n, percent: (100 * correct) / n, xp: 10,
    perArea: [{ name: area, answered: n, correct, total: n }], right: keys.slice(0, correct), missed: keys.slice(correct), snapshot: { slug: "S11-A_1ra", scope: area, mode: "practice", answers: {}, times: {} } };
};

describe("the score on Inicio", () => {
  const session = (n, percent) => { const a = attempt("Matemáticas", 40, Math.round(40 * percent)); return { ...a, mode: "timed", at: Date.now() - (3 - n) * 36e5, snapshot: { ...a.snapshot, slug: `S11-A_${n}${n === 1 ? "ra" : "da"}`, scope: "all", mode: "timed" } }; };
  it("says there is no score yet and starts the first session from its slot", () => {
    const onStartSession = vi.fn();
    const { container } = home({ onStartSession });
    expect(screen.getByText(/sale tu puntaje de 0 a 500/)).toBeTruthy();
    expect(container.querySelector(".hm-num")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hacer la Sesión 1 de S11-A" }));
    expect(onStartSession).toHaveBeenCalledWith("S11-A_1ra");
  });
  it("marks the session done and offers the other one", () => {
    setDemoHistory([session(1, 0.5)]);
    const { container } = home();
    expect(container.querySelector(".hm-slots .done").textContent).toContain("Hecha");
    expect(screen.getByRole("button", { name: "Hacer la Sesión 2 de S11-A" })).toBeTruthy();
  });
  it("shows the number, always as an estimate, once both are done", () => {
    setDemoHistory([session(2, 0.6), session(1, 0.5)]);
    const { container } = home();
    expect(screen.getByRole("heading", { name: "Tu puntaje estimado" })).toBeTruthy();
    expect(Number(container.querySelector(".hm-num b").textContent)).toBeGreaterThan(0);
    expect(container.querySelector(".hm-slots")).toBeNull();
  });
});

describe("the album", () => {
  it("has four láminas per test and one page of milestones, all empty at the start", () => {
    const a = albumOf();
    expect(a.pages.map((p) => p.items.length)).toEqual([...ALBUM_AREAS.map(() => 4), 13]);
    expect(a.got).toEqual([]);
    expect(a.all.map((x) => x.n)).toEqual(a.all.map((_, i) => i + 1));
  });
  it("gives them for answering, right or wrong", () => {
    const wrong = albumOf({ history: [attempt("Inglés", 40, 0)] });
    expect(wrong.got.filter((x) => x.area === "Inglés").map((x) => x.need)).toEqual([10, 40]);
  });
  it("tells which ones an attempt earned, once", () => {
    const first = attempt("Matemáticas", 12, 6), second = attempt("Matemáticas", 5, 5);
    expect(newLaminas([], first).some((x) => x.id === "Matemáticas:10")).toBe(true);
    expect(newLaminas([first], second).some((x) => x.id === "Matemáticas:10")).toBe(false);
  });
  it("sticks the earned ones into their space and remembers them", () => {
    render(<Album history={[attempt("Inglés", 12, 6)]} tasks={[]} onPracticeArea={() => {}} onNew={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Pegar todas" }));
    expect(loadStuck()).toContain("Inglés:10");
  });
  it("opens one page at a time, where a lámina waits, and its tab turns to another", () => {
    render(<Album history={[attempt("Inglés", 12, 6)]} tasks={[]} onPracticeArea={() => {}} onNew={() => {}} />);
    expect(screen.getByRole("heading", { name: /^Inglés/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^Matemáticas/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Matemáticas: 0 de 4/ }));
    expect(screen.getByRole("heading", { name: /^Matemáticas/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^Inglés/ })).toBeNull();
  });
});

describe("the goal chosen on the landing", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));
  it("becomes the student's goal and leaves the address", () => {
    window.history.replaceState(null, "", "/?empezar=1&meta=365");
    expect(readQuickGoal()).toBe(365);
    expect(loadGoal().target).toBe(365);
    clearQuickStart();
    expect(window.location.search).toBe("");
  });
  it.each(["0", "99", "501", "9999", "abc", "-300", "3e2", ""])("ignores %s", (v) => {
    saveGoal({ ...loadGoal(), target: 350 });
    window.history.replaceState(null, "", `/?meta=${v}`);
    expect(readQuickGoal()).toBeNull();
    expect(loadGoal().target).toBe(350);
  });
});

describe("Inicio", () => {
  it("puts the first practice first for someone new, then the simulacro", () => {
    const onFirstPractice = vi.fn(), onStartSession = vi.fn();
    home({ signedOut: true, onFirstPractice, onStartSession });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^Hola/);
    fireEvent.click(screen.getByRole("button", { name: /^Empezar/ }));
    expect(onFirstPractice).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Hacer la Sesión 1 de S11-A/ }));
    expect(onStartSession).toHaveBeenCalledWith("S11-A_1ra");
  });
  it("continues what was left open before anything else", () => {
    const onContinue = vi.fn();
    home({ resumable: { scope: "Inglés", answered: 3, total: 10, mode: "practice" }, onContinue });
    fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(onContinue).toHaveBeenCalled();
  });
  it("says it is done for today when the questions are used up, and where more come from", () => {
    const onGo = vi.fn();
    home({ onGo, onFirstPractice: () => {}, quota: { limit: 15, remaining: 0 } });
    expect(screen.getByText("Hiciste tus 15 preguntas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver Plus" }));
    expect(onGo).toHaveBeenCalledWith("plans");
  });
  it("lets someone with no teacher pick a test, and opens an announcement in its own line", () => {
    const onSetup = vi.fn();
    home({ onSetup, announcements: [{ id: "n", title: "Simulacro el viernes", body: "Traigan lápiz.", author_name: "Ana", created_at: new Date().toISOString() }] });
    fireEvent.click(screen.getByRole("button", { name: /^Inglés/ }));
    expect(onSetup).toHaveBeenCalledWith({ scope: "Inglés", mode: "practice" });
    expect(screen.queryByText("Traigan lápiz.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Simulacro el viernes/ }));
    expect(screen.getByText("Traigan lápiz.")).toBeTruthy();
  });
  it("keeps every place the tutorial points at", () => {
    const { container } = home({ onLive: () => {}, onFriends: () => {}, classes: [{ id: "c" }] });
    const wants = studentTour("inicio", { signedIn: false }).steps.map((s) => s.target).filter((t) => t?.startsWith("s-"));
    expect(wants.length).toBeGreaterThan(3);
    for (const t of wants) expect(container.querySelector(`[data-tour="${t}"]`), t).toBeTruthy();
  });
});
