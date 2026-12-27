import { describe, expect, it } from "vitest";
import { lostContext } from "../src/lib/lostContext.js";

const q = (stem_md, extra = {}) => ({ stem_md, options: [{ text_md: "Una opción." }], ...extra });

describe("a question whose text was lost", () => {
  it.each([
    "¿Cuál de las siguientes características se enuncia en el texto?",
    "De acuerdo con el texto anterior, ¿cuál enunciado explica mejor la causa?",
    "A partir de la información anterior, se puede inferir que",
    "Con la información de la tabla, ¿cuál dato se puede determinar?",
    "Según los dos fragmentos anteriores, ¿cuál es el problema social?",
    "Teniendo en cuenta el contexto de cada uno de estos textos, ¿cuál de los dos fue escrito primero?",
    "Según la gráfica, ¿cuál de los dos metales favorece más la reacción?",
  ])("hides «%s»", (stem) => expect(lostContext(q(stem))).toBe(true));

  it("keeps it when there is something to look at", () => {
    const stem = "¿Qué se enuncia en el texto?";
    expect(lostContext(q(stem, { stimulus_md: "Un texto." }))).toBe(false);
    expect(lostContext(q(stem, { group_id: "g1" }))).toBe(false);
    expect(lostContext(q(stem), { figure: true })).toBe(false);
    expect(lostContext(q("| a | b |\n¿Qué dato de la tabla es mayor?"))).toBe(false);
    expect(lostContext(q("La siguiente tabla tiene un error. ¿Cuál fila de la tabla se corrige?"))).toBe(false);
    expect(lostContext(q(`Un párrafo que cuenta el caso.\n\nSegún la información anterior, ¿qué pasó?`))).toBe(false);
  });

  it("keeps a question that points at nothing", () => {
    expect(lostContext(q("Un tren sale a las 8 y llega a las 10. ¿Cuánto tarda?"))).toBe(false);
    expect(lostContext(q("¿Cuál es la función de los mapas en la planeación de una ciudad?"))).toBe(false);
  });
});
