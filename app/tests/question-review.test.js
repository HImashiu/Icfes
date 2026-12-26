// Advice on a question being written, and moving its options (lib/builder/review.js).
import { describe, expect, it } from "vitest";
import { numericOrder, reorderOptions, reviewDraft, shuffled } from "../src/lib/builder/review.js";

const d = (o = {}) => ({ stem: "¿Cuánto mide?", options: ["10 cm", "20 cm", "30 cm", "40 cm"], answer: "B", explanation: "Porque sí", optionImages: [null, "img", null, null], feedback: ["fa", "", "fc", "fd"], ...o });
const ids = (x, all) => reviewDraft(x, all).map((t) => t.id);

describe("question advice", () => {
  it("says nothing about a sound question", () => expect(ids(d())).toEqual([]));
  it("sees unsorted numbers and sorts them with their answer, image and feedback", () => {
    const x = d({ options: ["30 cm", "10 cm", "1.000 cm", "20,5 cm"], answer: "A" });
    expect(ids(x)).toContain("order");
    const y = reorderOptions(x, numericOrder(x.options));
    expect(y).toMatchObject({ options: ["10 cm", "20,5 cm", "30 cm", "1.000 cm"], answer: "C", optionImages: ["img", null, null, null], feedback: ["", "fd", "fa", "fc"] });
    expect(ids(y)).toEqual([]);
    expect(numericOrder(["1 kg", "300 g", "2 kg", "5 g"])).toBeNull();
    expect(numericOrder(["1", "2", "tres", "4"])).toBeNull();
  });
  it("sees a repeated start, a giveaway length, «ninguna de las anteriores» and a plain negative", () => {
    expect(ids(d({ options: ["El agua se evapora", "El agua se congela", "El agua se mueve", "El agua se pierde"] }))).toEqual(["start"]);
    expect(ids(d({ options: ["Sí", "Porque el autor contrasta dos ideas opuestas sobre el tema", "No sé", "Quizá"] }))).toEqual(["long"]);
    expect(ids(d({ options: ["uno", "dos", "tres", "Ninguna de las anteriores"] }))).toEqual(["all"]);
    expect(ids(d({ stem: "¿Cuál de estas no es una mezcla?" }))).toEqual(["neg"]);
    expect(ids(d({ stem: "¿Cuál de estas **no** es una mezcla?" }))).toEqual([]);
    expect(ids(d({ stem: "¿Cuál de estas NO es una mezcla?" }))).toEqual([]);
    expect(ids(d({ stem: "El tren no paró. ¿Cuánto tardó?" }))).toEqual([]);
  });
  it("sees the same letter as the answer in most of the set", () => {
    const set = ["B", "B", "B", "B", "A"].map((answer) => d({ answer }));
    expect(ids(set[0], set)).toEqual(["same"]);
  });
  it("shuffles into a different order and the answer keeps its text", () => {
    for (let k = 0; k < 40; k += 1) {
      const o = shuffled();
      expect([...o].sort()).toEqual([0, 1, 2, 3]);
      expect(o).not.toEqual([0, 1, 2, 3]);
      const y = reorderOptions(d(), o);
      expect(y.options["ABCD".indexOf(y.answer)]).toBe("20 cm");
      expect(y.optionImages["ABCD".indexOf(y.answer)]).toBe("img");
    }
  });
});
