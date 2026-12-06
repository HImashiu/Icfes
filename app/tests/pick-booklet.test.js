import { describe, expect, it } from "vitest";
import { pickBooklet } from "../src/lib/booklets.js";
import { bookletsFor } from "../src/lib/condorTeacher.js";

const ex = (slug, sections, questions = 100, status = "ready") => ({ slug, sections, questions, status });
const FULL = ["Matemáticas", "Lectura crítica", "Sociales y ciudadanas", "Ciencias naturales", "Inglés"];
const EXAMS = [
  ex("ICFES-2014", FULL),
  ex("ICFES-2021-1-LC", ["Lectura crítica"]),
  ex("S11-A_2da", ["Sociales y ciudadanas", "Matemáticas", "Ciencias naturales", "Inglés"]),
  ex("S11-B_2da", ["Sociales y ciudadanas", "Matemáticas", "Ciencias naturales", "Inglés"]),
  ex("S11-C_1ra", ["Matemáticas", "Lectura crítica", "Sociales y ciudadanas", "Ciencias naturales"]),
  ex("S11-Z", ["Inglés"], 0, "proximamente"),
];
const used = (slug, n) => ({ snapshot: { slug, answers: Object.fromEntries(Array.from({ length: n }, (_, i) => [`q${i}`, "A"])) } });

describe("pickBooklet", () => {
  it("reaches every ready booklet, not only the first in the catalog", () => {
    const seen = new Set();
    for (let i = 0; i < 400; i++) seen.add(pickBooklet(EXAMS, []));
    expect([...seen].sort()).toEqual(["ICFES-2014", "ICFES-2021-1-LC", "S11-A_2da", "S11-B_2da", "S11-C_1ra"]);
  });
  it("keeps to booklets with the area, and never a booklet still coming", () => {
    for (let i = 0; i < 100; i++) expect(["ICFES-2014", "S11-A_2da", "S11-B_2da"]).toContain(pickBooklet(EXAMS, [], { area: "Inglés" }));
    expect(pickBooklet(EXAMS, [], { minAreas: 3, rand: () => 0 })).toBe("ICFES-2014");
    expect(pickBooklet(EXAMS, [], { minAreas: 3, rand: () => 0.99 })).toBe("S11-C_1ra");
  });
  it("leaves out booklets the student has mostly answered, and the one open when another fits", () => {
    const history = [used("ICFES-2014", 90), used("S11-A_2da", 85)];
    expect(pickBooklet(EXAMS, history, { area: "Inglés", rand: () => 0 })).toBe("S11-B_2da");
    expect(pickBooklet(EXAMS, [], { area: "Inglés", except: "ICFES-2014", rand: () => 0 })).toBe("S11-A_2da");
    // All used up: the least used one.
    const all = [used("ICFES-2014", 95), used("S11-A_2da", 85), used("S11-B_2da", 99)];
    expect(pickBooklet(EXAMS, all, { area: "Inglés" })).toBe("S11-A_2da");
    expect(pickBooklet([], [])).toBeNull();
  });
});

describe("bookletsFor ties", () => {
  it("does not always put the alphabetically first booklet first", () => {
    const firsts = new Set(Array.from({ length: 30 }, (_, i) => bookletsFor({ id: `t${i}`, area: "Inglés" }, EXAMS, [], null)[0]));
    expect(firsts.size).toBeGreaterThan(1);
  });
});
