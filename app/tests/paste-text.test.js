// Questions pasted as text (lib/builder/pasteText.js).
import { describe, expect, it } from "vitest";
import { parsePasted } from "../src/lib/builder/pasteText.js";

const opts = ["uno", "dos", "tres", "cuatro"];
describe("parsePasted", () => {
  it("reads one question without a number", () => {
    expect(parsePasted("¿Cuál?\nA. uno\nB. dos\nC. tres\nD. cuatro\nRespuesta: C\nExplicación: Porque sí.")).toEqual([
      { number: null, stimulus: "", stem: "¿Cuál?", options: opts, answer: "C", explanation: "Porque sí." }]);
  });
  it("finds the answer marked before the letter, after it, or at the end of the option", () => {
    for (const b of ["*B. dos", "* b) dos", "B. * dos", "B. dos *", "✓ B. dos"]) {
      const [q] = parsePasted(`1. ¿Cuál?\nA. uno\n${b}\nC. tres\nD. cuatro`);
      expect(q, b).toMatchObject({ stem: "¿Cuál?", options: opts, answer: "B" });
    }
  });
  it("reads several with an answer key at the end", () => {
    const one = (n) => `${n}. ¿Pregunta ${n}?\nA. uno\nB. dos\nC. tres\nD. cuatro\n`;
    const qs = parsePasted(`${one(1)}\n${one(2)}\n${one(3)}\nRespuestas: 1. B 2. D 3. A`);
    expect(qs.map((q) => [q.number, q.stem, q.answer])).toEqual([[1, "¿Pregunta 1?", "B"], [2, "¿Pregunta 2?", "D"], [3, "¿Pregunta 3?", "A"]]);
    expect(qs[2].options).toEqual(opts);
  });
  it("keeps each question's own answer line, the last one included", () => {
    const one = (n, a) => `${n}. ¿P${n}?\nA. uno\nB. dos\nC. tres\nD. cuatro\nRespuesta: ${a}\n`;
    const qs = parsePasted(one(4, "D") + one(5, "A"));
    expect(qs.map((q) => q.answer)).toEqual(["D", "A"]);
    expect(qs[1].options[3]).toBe("cuatro");
  });
  it("does not split a numbered list inside a text", () => {
    const qs = parsePasted("Lee los pasos:\n1. Hervir agua\n2. Servir\n\n¿Cuál va primero?\nA. uno\nB. dos\nC. tres\nD. cuatro");
    expect(qs).toHaveLength(1);
    expect(qs[0]).toMatchObject({ stem: "¿Cuál va primero?", options: opts });
    expect(qs[0].stimulus).toContain("2. Servir");
  });
  it("does not lose a product sign or invent options", () => {
    expect(parsePasted("¿Cuánto es 3 * 4?\nA. 12\nB. 7\nC. 34\nD. 1")[0]).toMatchObject({ stem: "¿Cuánto es 3 * 4?", answer: "" });
    expect(parsePasted("Solo un enunciado sin opciones")[0]).toMatchObject({ options: ["", "", "", ""], answer: "" });
    expect(parsePasted("  ")).toEqual([]);
  });
});
