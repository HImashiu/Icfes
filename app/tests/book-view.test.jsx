import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import Test from "../src/screens/Test.jsx";
import { parseExam } from "../src/lib/exam.js";
import { bookPages, loadExamView, numbering, pageSize } from "../src/lib/bookPages.js";
import { buildFlow } from "../src/components/print/bookletFlow.jsx";

const opts = (n) => ["A", "B", "C", "D"].map((letter) => ({ letter, text_md: `Opción ${letter} de ${n}` }));
const raw = {
  format: "icfes-golden/1",
  groups: [{ id: "g1", from: 5, to: 6, stimulus_md: "<p>Texto compartido del pasaje</p>", directions: "" }],
  questions: [
    { number: 5, section: "Lectura crítica", group_id: "g1", stem_md: "<p>Pregunta uno</p>", options: opts(5) },
    { number: 6, section: "Lectura crítica", group_id: "g1", stem_md: "<p>Pregunta dos</p>", options: opts(6) },
    { number: 9, section: "Inglés", group_id: null, stem_md: "<p>Pregunta tres</p>", options: opts(9) },
  ],
};
const { questions: list } = parseExam(raw);
const figures = new Map();
let submitted;
let latest;
function Harness({ extra }) {
  const [attempt, setAttempt] = useState({ current: 0, answers: {}, checked: {}, flags: {}, xp: 0, startedAt: Date.now(), durationSec: 3600, ...extra });
  latest = attempt;
  return <Test title="Simulacro" examLabel="S11-X" questions={list} attempt={attempt} answerKey={null} figures={figures}
    onChange={(fn) => setAttempt((a) => (typeof fn === "function" ? fn(a) : fn))} onSubmit={() => { submitted = true; }} onExit={() => {}} />;
}
// jsdom draws nothing: the room is given and less motion is asked for, so a page changes at once.
beforeEach(() => {
  submitted = false;
  localStorage.clear();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(390);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(660);
  vi.stubGlobal("matchMedia", (q) => ({ matches: /reduce/.test(q), addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const openBook = async (extra) => {
  localStorage.setItem("condor:exam-view", "book");
  render(<Harness extra={extra} />);
  await waitFor(() => expect(document.querySelector(".bv-book")).toBeTruthy(), { timeout: 4000 });
};
const live = () => within(document.querySelector(".is-live"));

describe("the simulacro as a booklet", () => {
  it("opens on the cover, and answers land in the same exam", async () => {
    await openBook();
    expect(live().getByText("Cuadernillo de preguntas")).toBeTruthy();
    fireEvent.click(live().getByRole("button", { name: /Abrir el cuadernillo/ }));
    expect(live().getByText("Texto compartido del pasaje")).toBeTruthy();
    fireEvent.click(within(live().getByRole("radiogroup", { name: "Opciones de la pregunta 5" })).getAllByRole("radio")[1]);
    const [first] = list;
    expect(latest.answers).toEqual({ [first.key]: "B" });
    // The answer sheet shows it and takes answers too.
    fireEvent.click(screen.getByRole("button", { name: /Hoja de respuestas/ }));
    const sheet = within(screen.getByRole("dialog", { name: "Hoja de respuestas" }));
    expect(within(sheet.getByRole("radiogroup", { name: "Pregunta 5" })).getByRole("radio", { name: "B" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(sheet.getByRole("radiogroup", { name: "Pregunta 9" })).getByRole("radio", { name: "C" }));
    expect(Object.values(latest.answers)).toEqual(["B", "C"]);
    fireEvent.click(sheet.getByRole("button", { name: "Ir a la pregunta 9" }));
    expect(live().getByText("Pregunta tres")).toBeTruthy();
    expect(latest.current).toBe(2);
  });
  it("the last page says what is missing and hands in, after asking", async () => {
    await openBook({ current: 2 });
    expect(live().getByText("Pregunta tres")).toBeTruthy(); // back where the student was
    act(() => { fireEvent.keyDown(window, { key: "ArrowRight" }); });
    expect(live().getByText(/faltan 3 preguntas/)).toBeTruthy();
    fireEvent.click(live().getByRole("button", { name: "Entregar" }));
    expect(submitted).toBe(false);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Entregar" }));
    expect(submitted).toBe(true);
  });
  it("one can go back to one question at a time, and the choice is kept", async () => {
    await openBook({ current: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Ver como cuadernillo" }));
    expect(document.querySelector(".bv")).toBeNull();
    expect(loadExamView()).toBe("cards");
  });
  it("practice that corrects each answer has no booklet", () => {
    localStorage.setItem("condor:exam-view", "book");
    render(<Harness extra={{ durationSec: null }} />);
    expect(screen.queryByRole("button", { name: "Ver como cuadernillo" })).toBeNull();
    expect(document.querySelector(".test-main")).toBeTruthy();
  });
});

describe("its pages", () => {
  const { questions } = parseExam(raw);
  const lay = (h, room) => { const f = buildFlow(questions, new Map(), numbering(questions)); return { ...f, ...bookPages(f.atoms, f.flow, h, { room, bannerH: 40 }) }; };
  it("every question is on a page once, each area starts one, and the text is found again", () => {
    const b = lay(() => 200, 480);
    const kinds = b.pages.map((p) => p.kind);
    expect([kinds[0], kinds.at(-1)]).toEqual(["cover", "end"]);
    const seen = b.pages.flatMap((p) => p.atoms ?? []).filter((a) => b.atoms[a].kind === "question").map((a) => b.atoms[a].index);
    expect(seen).toEqual([0, 1, 2]);
    seen.forEach((i) => expect(b.pages[b.ofQuestion[i]].atoms.map((a) => b.atoms[a].index)).toContain(i));
    expect(b.pages[b.ofText.g1].atoms.some((a) => b.atoms[a].kind === "range")).toBe(true);
    expect(b.pages.filter((p) => p.banner)).toHaveLength(2);
    expect(b.pages.every((p) => p.first >= 0)).toBe(true);
  });
  it("a little too much is made smaller; far too much scrolls; the rest is left for the draft", () => {
    const one = (h) => { const f = buildFlow(questions.slice(2), new Map()); return bookPages(f.atoms, f.flow, (a) => (f.atoms[a].kind === "question" ? h : 0), { room: 500, bannerH: 40 }).pages[1]; };
    expect(one(500)).toMatchObject({ scroll: false, zoom: 0.92 });
    expect(one(900)).toMatchObject({ scroll: true, zoom: 1, free: 0 });
    expect(one(200)).toMatchObject({ scroll: false, zoom: 1, free: 260 });
  });
  it("the line that announces a text is never left alone on a page", () => {
    const f = buildFlow(questions, new Map());
    const b = bookPages(f.atoms, f.flow, (a) => ({ range: 60, html: 480, question: 200 })[f.atoms[a].kind], { room: 500, bannerH: 0 });
    b.pages.filter((p) => p.atoms).forEach((p) => expect(f.atoms[p.atoms.at(-1)].kind).not.toBe("range"));
  });
  it("keeps the booklet's numbers unless two questions share one", () => {
    expect(questions.map(numbering(questions))).toEqual([5, 6, 9]);
    const mixed = [...questions, { ...questions[0], key: "x" }];
    expect(mixed.map(numbering(mixed))).toEqual([1, 2, 3, 4]);
  });
  it("two facing pages when there is width for them", () => {
    expect(pageSize(1350, 720).spread).toBe(true);
    expect(pageSize(390, 660)).toMatchObject({ spread: false, w: 390 });
    expect(pageSize(780, 980).spread).toBe(false);
    expect(pageSize(796, 262)).toMatchObject({ spread: false, w: 720, h: 262 }); // a phone on its side
  });
});
