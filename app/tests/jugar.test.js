// /jugar/: the hand-picked rounds, and what stands in when a booklet is not in the data. Also what an error report
// may say about where it happened.
import { describe, expect, it } from "vitest";
import { ROUNDS, chooseRounds } from "../scripts/build-jugar.mjs";
import { placeOf } from "../src/lib/growth/events.js";

const item = (name, number, stem = "¿Cuál?", extra = {}) => ({ b: { name, answers: {} }, g: null, q: { number, stem_md: stem, stimulus_md: "", options: [{ letter: "A", text_md: "Sí" }] }, ...extra });
const AREAS = ["Inglés", "Ciencias naturales", "Matemáticas", "Sociales y ciudadanas", "Lectura crítica"];

describe("the rounds of /jugar/", () => {
  it("have one question per test, never repeated", () => {
    for (const r of ROUNDS) expect([...new Set(r.map(([a]) => a))].sort()).toEqual([...AREAS].sort());
    const ids = ROUNDS.flat().map(([, id]) => id.toLowerCase());
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("use the picked question, or the shortest public one of the same test", () => {
    const pool = (area) => [item(`${area}-largo`, 1, "x".repeat(400)), item(`${area}-a`, 2), item(`${area}-b`, 3, "¿Cuál es?"), item(`${area}-c`, 4, "¿Cuál es mejor?"), item(`${area}-formula`, 5, "$x$")];
    const picked = item("S11-A_1ra", 38);
    const rounds = chooseRounds(pool, (area, id) => (id === "S11-A_1ra-38" ? picked : null));
    expect(rounds).toHaveLength(3);
    expect(rounds[0][4]).toMatchObject({ areaName: "Lectura crítica", q: picked.q });
    expect(rounds[0][0].b.name).toBe("Inglés-a");
    const all = rounds.flat().map((it) => `${it.b.name}-${it.q.number}`);
    expect(new Set(all).size).toBe(15);
    expect(all.join()).not.toMatch(/formula|largo/);
  });
  it("leave out the exam's instructions for the English conversations", () => {
    const g = { passage_md: "<p>Complete las siete conversaciones.</p> <p>Ejemplo:</p>" };
    const pool = (area) => ["a", "b", "c"].map((n, i) => item(`${area}-${n}`, i + 1, "¿Cuál?", area === "Inglés" ? { g } : {}));
    const english = chooseRounds(pool).flat().filter((it) => it.areaName === "Inglés");
    expect(english).toHaveLength(3);
    expect(english.some((it) => it.withText)).toBe(false);
  });
  it("take a question with its text when a test has none on its own", () => {
    const pool = (area) => ["a", "b", "c"].map((n, i) => item(`${area}-${n}`, i + 1, "¿Cuál?", area === "Lectura crítica" ? { g: { passage_md: "Texto ".repeat(9 - i) } } : {}));
    const rounds = chooseRounds(pool);
    expect(rounds).toHaveLength(3);
    expect(rounds[0][4]).toMatchObject({ areaName: "Lectura crítica", withText: true, b: { name: "Lectura crítica-c" } });
    expect(rounds[0][0].withText).toBe(false);
  });
  it("leave out a round that cannot be completed", () => {
    expect(chooseRounds(() => [])).toEqual([]);
  });
});

describe("the place in an error report", () => {
  it("keeps the screen and never what a sign-in leaves after the #", () => {
    expect(placeOf({ pathname: "/app/", hash: "#docente/clases?c=1" })).toBe("/app/#docente/clases");
    expect(placeOf({ pathname: "/app/", hash: "#access_token=abc.def&refresh_token=x" })).toBe("/app/");
    expect(placeOf({ pathname: "/app/", hash: "#error_description=Algo" })).toBe("/app/");
    expect(placeOf()).toBe("");
  });
});
