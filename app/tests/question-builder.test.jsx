import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { parseQuestionText, splitOptions, toSource, toVisual } from "../src/lib/builder/richSource.js";
import { answerKeyFrom, groupLines, orderLines } from "../src/lib/builder/pdfSource.js";
import { draftFromRow, draftToRow, emptyDraft, teacherExam, validateDraft } from "../src/lib/teacherExam.js";
import { readPiece } from "../src/lib/builder/readQuestions.js";
import { readAnswers } from "../src/screens/builder/KeyDialog.jsx";
import QuestionBuilder from "../src/screens/QuestionBuilder.jsx";

afterEach(cleanup);

const roundTrip = (src) => {
  const div = document.createElement("div");
  div.innerHTML = toVisual(src, { f1: "data:image/png;base64,AAA" });
  return toSource(div);
};

describe("builder text fields", () => {
  it("keeps the exam format through the Word-style field", () => {
    const src = "Un **tanque** con $\\frac{1}{2}$ de agua y <em>sal</em>.\n\n[[figura:f1]]\n\n<div class=\"cita\">Una cita</div>\n\nEl [[hueco]] final";
    expect(roundTrip(src)).toBe(src);
  });
  it("draws formulas, blanks and figures as chips", () => {
    const html = toVisual("Área $x^2$ y [[hueco]]\n\n[[figura:f1]]", { f1: "data:x" });
    expect(html).toContain('class="mathchip"');
    expect(html).toContain('class="gapchip"');
    expect(html).toContain('data-fig="f1"');
  });
  it("splits options and a whole question read from a page", () => {
    expect(splitOptions("¿Cuánto es?\nA. 5\nB. 10\nc.15\nD. 20")).toMatchObject({ head: "¿Cuánto es?", A: "5", B: "10", C: "15", D: "20" });
    expect(splitOptions("en el año 300 a.C. no había nada")).toBeNull();
    const q = parseQuestionText("12. La gráfica muestra las ventas.\n\n¿En qué mes fueron mayores?\nA. Enero\nB. Febrero\nC. Marzo\nD. Abril");
    expect(q).toEqual({ stimulus: "La gráfica muestra las ventas.", stem: "¿En qué mes fueron mayores?", options: ["Enero", "Febrero", "Marzo", "Abril"] });
  });
});

describe("builder documents", () => {
  it("groups text items into lines and reads two columns in order", () => {
    const items = [
      { text: "1. Uno", x0: 40, x1: 200, base: 100, h: 10 },
      { text: "3. Tres", x0: 320, x1: 500, base: 100, h: 10 },
      { text: "A. sí", x0: 40, x1: 100, base: 115, h: 10 },
      { text: "A. no", x0: 320, x1: 380, base: 115, h: 10 },
      { text: "2. Dos", x0: 40, x1: 200, base: 130, h: 10 },
      { text: "B. tal", x0: 320, x1: 380, base: 130, h: 10 },
    ];
    const lines = groupLines(items, 600, 800);
    expect(lines).toHaveLength(6);
    expect(orderLines(lines).map((l) => l.text)).toEqual(["1. Uno", "A. sí", "2. Dos", "3. Tres", "A. no", "B. tal"]);
  });
  it("reads an answer key only when it covers most questions", () => {
    expect(answerKeyFrom("…\nClave de respuestas: 1. B 2. D 3-A", [1, 2, 3])).toEqual({ 1: "B", 2: "D", 3: "A" });
    expect(answerKeyFrom("Ningún 3 A aquí", [1, 2, 3])).toEqual({});
  });
});

describe("builder drafts", () => {
  it("stores option images and a shared text, and numbers the group in an exam", () => {
    const base = { stem: "¿Cuál?", options: ["", "b", "c", "d"], optionImages: ["data:a", null, null, null], answer: "A", groupId: "g1", groupText: "Lectura", groupFigures: [{ id: "f9", url: "data:f" }] };
    const d1 = emptyDraft(base);
    expect(validateDraft(d1)).toEqual([]);
    const row = draftToRow(d1, { schoolId: "s", ownerId: "o" });
    expect(row.question_json.options[0]).toMatchObject({ letter: "A", text_md: "", traced: { url: "data:a" } });
    expect(row.question_json.group).toEqual({ id: "g1", stimulus_md: "Lectura\n\n[[figura:f9]]", traced: [{ figure_id: "f9", url: "data:f" }] });
    const back = draftFromRow({ ...row, id: "r1" });
    expect(back).toMatchObject({ id: "r1", optionImages: ["data:a", null, null, null], groupId: "g1" });
    const t = teacherExam([{ ...row, id: "r1" }, { ...row, id: "r2" }]);
    expect(t.exam.questions[1].group).toMatchObject({ id: "g1", from: 1, to: 2 });
    expect(t.exam.questions[0].options[0].traced.url).toBe("data:a");
  });
});

describe("QuestionBuilder workspace", () => {
  const guard = async (fn) => fn();
  const profile = { id: "t1", school_id: "s1", role: "teacher" };
  const type = (name, html) => {
    const box = screen.getByRole("textbox", { name });
    box.innerHTML = html;
    fireEvent.input(box);
  };
  it("refuses an incomplete question and saves a complete one", async () => {
    const api = { teacherQuestions: vi.fn().mockResolvedValue([]), saveTeacherQuestion: vi.fn().mockResolvedValue({ id: "new1" }), deleteTeacherQuestion: vi.fn() };
    render(<QuestionBuilder api={api} profile={profile} guard={guard} setNotice={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Nueva pregunta" }));
    expect(screen.getByRole("button", { name: "Abrir PDF o fotos" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Escribirla/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Guardar" })[0]);
    expect(await screen.findByText("Escribe el enunciado.")).toBeTruthy();
    expect(api.saveTeacherQuestion).not.toHaveBeenCalled();
    type("Enunciado", "¿Cuánto es <b>2+2</b>?");
    ["1", "2", "3", "4"].forEach((t, i) => type(`Opción ${"ABCD"[i]}`, t));
    fireEvent.click(screen.getByRole("button", { name: "Opción D es la correcta" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Guardar" })[0]);
    await waitFor(() => expect(api.saveTeacherQuestion).toHaveBeenCalled());
    const [saved, id] = api.saveTeacherQuestion.mock.calls[0];
    expect(id).toBeNull();
    expect(saved).toMatchObject({ answer: "D", school_id: "s1", owner_id: "t1", question_json: { stem_md: "¿Cuánto es **2+2**?" } });
  });
  it("pastes several questions with their answers and shows what is missing", async () => {
    const api = { teacherQuestions: vi.fn().mockResolvedValue([]), saveTeacherQuestion: vi.fn().mockResolvedValue({ id: "n" }), deleteTeacherQuestion: vi.fn() };
    render(<QuestionBuilder api={api} profile={profile} guard={guard} setNotice={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Nueva pregunta" }));
    fireEvent.click(screen.getByRole("button", { name: /^Pegarla/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Texto" }), { target: { value: "1. ¿Uno?\nA. a\n*B. b\nC. c\nD. d\n2. ¿Dos?\nA. e\nB. f\nC. g\nD. h" } });
    expect(screen.getByText("Encontré 2 preguntas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Agregar 2 preguntas" }));
    expect(screen.getByText("Lista para usar")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Pregunta 2/ }));
    expect(screen.getByText("Toca o escribe la letra correcta")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Opción C es la correcta" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar todo" }));
    await waitFor(() => expect(api.saveTeacherQuestion).toHaveBeenCalledTimes(2));
    expect(api.saveTeacherQuestion.mock.calls.map(([q]) => q.answer)).toEqual(["B", "C"]);
  });
  it("keeps the extras out of the way until they are added", async () => {
    render(<QuestionBuilder api={{ teacherQuestions: vi.fn().mockResolvedValue([]) }} profile={profile} guard={guard} setNotice={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Nueva pregunta" }));
    fireEvent.click(screen.getByRole("button", { name: /^Escribirla/ }));
    expect(screen.queryByRole("textbox", { name: "Explicación (al revisar)" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Explicación" }));
    expect(screen.getByRole("textbox", { name: "Explicación (al revisar)" })).toBeTruthy();
  });

  const paste = (box, text) => fireEvent.paste(box, { clipboardData: { files: [], items: [], getData: (k) => (k === "text/plain" ? text : "") } });
  const box = (name) => screen.getByRole("textbox", { name });
  const open = async (api = {}) => {
    render(<QuestionBuilder api={{ teacherQuestions: vi.fn().mockResolvedValue([]), ...api }} profile={profile} guard={guard} setNotice={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Nueva pregunta" }));
    fireEvent.click(screen.getByRole("button", { name: /^Escribirla/ }));
  };
  it("shares out a whole question pasted in the text, and takes it back", async () => {
    await open();
    paste(box("Enunciado"), "1. ¿Capital de Colombia?\nA. Cali\nB. Medellín\n*C. Bogotá\nD. Pasto");
    expect(box("Enunciado").textContent).toBe("¿Capital de Colombia?");
    expect("ABCD".split("").map((l) => box(`Opción ${l}`).textContent)).toEqual(["Cali", "Medellín", "Bogotá", "Pasto"]);
    expect(screen.getByRole("button", { name: "Opción C es la correcta" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(box("Opción A").textContent).toBe("");
  });
  it("puts four pasted lines in the four options", async () => {
    await open();
    paste(box("Opción A"), "uno\ndos\ntres\ncuatro");
    expect("ABCD".split("").map((l) => box(`Opción ${l}`).textContent)).toEqual(["uno", "dos", "tres", "cuatro"]);
  });
  it("goes on with Enter and answers with a letter", async () => {
    await open();
    type("Opción A", "uno");
    fireEvent.keyDown(box("Opción A"), { key: "Enter" });
    await waitFor(() => expect(document.activeElement).toBe(box("Opción B")));
    fireEvent.keyDown(box("Opción D"), { key: "Enter" });
    const a = screen.getByRole("button", { name: "Opción A es la correcta" });
    await waitFor(() => expect(document.activeElement).toBe(a));
    fireEvent.keyDown(a, { key: "c" });
    expect(screen.getByRole("button", { name: "Opción C es la correcta" }).getAttribute("aria-pressed")).toBe("true");
    expect(fireEvent.keyDown(box("Opción A"), { key: "Tab" })).toBe(true); // never trapped among the options
  });
  it("reads a list of answers typed or pasted", () => {
    expect(readAnswers("bc-a", 4)).toEqual({ 0: "B", 1: "C", 3: "A" });
    expect(readAnswers("1. B 2) d\n4-A 9. C", 4)).toEqual({ 0: "B", 1: "D", 3: "A" });
  });
  it("tells a whole question from a piece of one in a box", () => {
    const line = (text, y, x = 0.1) => ({ text, parts: [{ text, x0: x, x1: x + 0.4 }], box: { x, y, w: 0.4, h: 0.015 } });
    const page = (...rows) => ({ number: 1, lines: rows.map((r, i) => line(r, 0.1 + i * 0.03)), figures: [], tables: [] });
    const whole = readPiece(page("D. Jueves", "2. ¿Cuánto es 2 + 2?", "A. 3", "B. 4", "C. 5", "D. 6"));
    expect(whole).toMatchObject({ full: true, stem: "¿Cuánto es 2 + 2?", options: ["3", "4", "5", "6"] });
    expect(readPiece(page("A. Lunes"))).toMatchObject({ full: false, stem: "A. Lunes" });
  });
});
