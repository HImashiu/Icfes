// The month's shared questions (migration 0057): what the app offers, and what it says when a booklet is not in the set.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { limited, monthDay, monthExams, sharedExams } from "../src/lib/monthSet.js";
import { forgetWarm, rememberMonth, warmMonth } from "../src/lib/warm.js";
import Setup from "../src/screens/Setup.jsx";

beforeEach(() => window.localStorage.clear());
afterEach(() => cleanup());
const exams = ["a_1ra", "a_2da", "b_1ra", "c_1ra"].map((slug) => ({ slug }));
const month = { all: false, plus: false, month: "2027-01-01", next: "2027-02-01", questions: 953, plus_more: 940, shared: ["a_1ra", "a_2da"], slugs: ["a_1ra", "a_2da", "c_1ra"] };
const slugs = (list) => list.map((e) => e.slug);

describe("month set", () => {
  it("offers only what the server will open", () => {
    expect(slugs(monthExams(exams, month))).toEqual(["a_1ra", "a_2da", "c_1ra"]);
    expect(slugs(sharedExams(exams, month))).toEqual(["a_1ra", "a_2da"]);
  });
  it("offers everything to teachers, and when there is no monthly set", () => {
    for (const m of [null, undefined, { all: true }, { all: false, slugs: [] }]) {
      expect(limited(m)).toBe(false);
      expect(monthExams(exams, m)).toHaveLength(4);
    }
  });
  it("names the day the questions change", () => expect(monthDay("2027-02-01")).toBe("1 de febrero"));
  it("remembers the set only for that account and that month", () => {
    rememberMonth("u1", month);
    expect(warmMonth("u1", new Date("2027-01-31T20:00:00-05:00"))).toEqual(month);
    expect(warmMonth("u1", new Date("2027-02-01T00:10:00-05:00"))).toBeNull();
    expect(warmMonth("u2", new Date("2027-01-10T12:00:00Z"))).toBeNull();
    forgetWarm();
    expect(warmMonth("u1", new Date("2027-01-10T12:00:00Z"))).toBeNull();
  });
  it("Practicar says how many there are and when they change", () => {
    const exam = { questions: [{ key: "a", section: "Matemáticas" }], sections: [{ name: "Matemáticas", questions: [{ key: "a", section: "Matemáticas" }] }] };
    const onPlus = vi.fn();
    render(<Setup exam={exam} slug="a_1ra" exams={exams} onStart={() => {}} onBack={() => {}} onPickExam={() => {}} onPlus={onPlus} month={month} />);
    expect(screen.getByText(/Este mes hay 953, las mismas para todos/)).toBeTruthy();
    expect(screen.getByText(/el 1 de febrero salen otras/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Con Cóndor Plus hay 940 más" }));
    expect(onPlus).toHaveBeenCalled();
  });
});
