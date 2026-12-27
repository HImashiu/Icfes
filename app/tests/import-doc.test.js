import { describe, expect, it } from "vitest";
import { groupLines } from "../src/lib/builder/pdfSource.js";
import { pageParts } from "../src/lib/builder/pageParts.js";
import { readQuestions } from "../src/lib/builder/readQuestions.js";
import { draftOf } from "../src/lib/builder/importDoc.js";

const W = 1000;
const H = 1400;
// Text at (x, y) in page pixels, 9 px per letter.
const t = (text, x, base, extra = {}) => ({ text, x0: x, x1: x + text.length * 9, base, h: 18, ...extra });
const paper = () => ({ ink: new Uint8Array(W * H), W, H });
const fill = (m, x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) m.ink[j * W + i] = 1; };
const frame = (m, x, y, w, h) => { fill(m, x, y, w, 2); fill(m, x, y + h - 2, w, 2); fill(m, x, y, 2, h); fill(m, x + w - 2, y, 2, h); };
const page = (number, items, map = paper()) => { const raw = groupLines(items, W, H); return { number, raw, ...pageParts(map, raw) }; };
const four = (x, y, opts) => opts.map((o, i) => t(`${"ABCD"[i]}. ${o}`, x, y + i * 28));

describe("import of a whole document", () => {
  it("splits the questions, with their options and the key", () => {
    const { questions, key } = readQuestions([page(1, [
      t("1. ¿Cuánto es dos más dos?", 100, 100), ...four(130, 140, ["3", "4", "5", "6"]),
      t("2. Considere los pasos:", 100, 300), t("1. Medir.", 130, 328), t("2. Anotar.", 130, 356), t("¿Qué sigue después?", 100, 400), ...four(130, 440, ["Regar", "Dibujar", "Podar", "Nada"]),
      t("Clave de respuestas", 100, 640), t("1. B", 100, 680), t("2. A", 200, 680),
    ])]);
    expect(questions.map((q) => q.number)).toEqual([1, 2]);
    expect(questions[0]).toMatchObject({ stem: "¿Cuánto es dos más dos?", options: ["3", "4", "5", "6"] });
    expect(questions[1].options).toEqual(["Regar", "Dibujar", "Podar", "Nada"]);
    expect(questions[1].stimulus).toContain("2. Anotar.");
    expect(key).toEqual({ 1: "B", 2: "A" });
  });

  it("reads two columns one after the other", () => {
    const { questions } = readQuestions([page(1, [
      t("1. Primera pregunta de la hoja, larga", 60, 100), ...four(80, 140, ["a uno", "a dos", "a tres", "a cuatro"]),
      t("2. Segunda pregunta de la hoja, larga", 560, 100), ...four(580, 140, ["b uno", "b dos", "b tres", "b cuatro"]),
    ])]);
    expect(questions.map((q) => q.options[3])).toEqual(["a cuatro", "b cuatro"]);
  });

  it("keeps bold, italics, underline, exponents and formulas", () => {
    const map = paper();
    fill(map, 236, 104, 45, 1); // under "mayor"
    fill(map, 157, 213, 20, 2); // the line of 3/4
    const { questions } = readQuestions([page(1, [
      t("1. ¿Cuál es el", 100, 100), t("mayor", 236, 100), t("valor", 290, 100, { b: true }), t("de x", 344, 100, { i: true }), { ...t("2", 381, 92), x1: 386, h: 10 }, t("?", 388, 100),
      t("A.", 130, 220), t("3", 162, 208), t("4", 162, 235), t("m", 186, 220), t("B. 5", 130, 270), t("C. 6", 130, 298), t("D. 7", 130, 326),
      t("2. ¿Y ahora cuál es?", 100, 400), ...four(130, 440, ["1", "2", "3", "4"]),
    ], map)]);
    expect(questions[0].stem).toContain("<u>mayor</u>");
    expect(questions[0].stem).toContain("**valor**");
    expect(questions[0].stem).toContain("<em>de x</em>");
    expect(questions[0].stem).toContain("<sup>2</sup>");
    expect(questions[0].options[0]).toBe("$\\dfrac{3}{4}$ m");
    expect(questions[0].options[1]).toBe("5");
  });

  it("gives each picture to its question or its option", () => {
    const map = paper();
    frame(map, 300, 130, 200, 100);
    fill(map, 330, 150, 30, 70);
    for (const [x, y] of [[170, 300], [570, 300], [170, 420], [570, 420]]) frame(map, x, y, 120, 80);
    const { questions } = readQuestions([page(1, [
      t("1. Observe la gráfica.", 100, 100), t("¿Cuál figura corresponde?", 100, 270),
      t("A.", 130, 330), t("B.", 530, 330), t("C.", 130, 450), t("D.", 530, 450),
      t("2. ¿Y ahora cuál es la respuesta?", 100, 600), ...four(130, 640, ["1", "2", "3", "4"]),
    ], map)]);
    const [q] = questions;
    expect(q.pictures).toHaveLength(1);
    expect(q.stimulus).toBe("Observe la gráfica.\n\n[[figura:p0]]");
    expect(q.optionPictures.map((p) => [Math.round(p.box.x * 10), Math.round(p.box.y * 14)])).toEqual([[2, 3], [6, 3], [2, 4], [6, 4]]);
  });

  it("turns a grid with text into a table", () => {
    const map = paper();
    for (const y of [130, 170, 210]) fill(map, 200, y, 402, 2);
    for (const x of [200, 400, 600]) fill(map, x, 130, 2, 82);
    const { questions } = readQuestions([page(1, [
      t("1. Observe la tabla.", 100, 100), t("Curso", 240, 158), t("Total", 440, 158), t("10A", 240, 198), t("33", 440, 198),
      t("¿Cuántos hay?", 100, 260), ...four(130, 300, ["1", "2", "3", "33"]), t("2. ¿Y ahora?", 100, 460), ...four(130, 500, ["1", "2", "3", "4"]),
    ], map)]);
    expect(questions[0].stimulus).toContain('<table class="exam-table"><tbody><tr><td>Curso</td><td>Total</td></tr><tr><td>10A</td><td>33</td></tr></tbody></table>');
    expect(questions[0].options[3]).toBe("33");
  });

  it("shares one text between the questions it names", () => {
    const { questions, key } = readQuestions([page(1, [
      t("RESPONDA LAS PREGUNTAS 1 Y 2 DE ACUERDO CON LA SIGUIENTE INFORMACIÓN", 100, 100), t("Un biólogo midió varias plantas.", 100, 150),
      t("1. ¿Qué midió?", 100, 210), ...four(130, 250, ["1", "2", "3", "4"]), t("2. ¿Quién midió?", 100, 400), ...four(130, 440, ["1", "2", "3", "4"]),
    ])]);
    expect(questions[0].group).toBe(questions[1].group);
    expect(questions[0].group.text).toBe("Un biólogo midió varias plantas.");
    let n = 0;
    const [a, b] = questions.map((q) => draftOf(q, key, () => `x${++n}`));
    expect(a.groupId).toBe(b.groupId);
  });
});
