// Práctica a medida: a student's device never has the answer key (the server grades), and the round still has to fill.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { matching, questionHistory } from "../src/lib/customPractice.js";
import { bankItems } from "../src/lib/bank.js";
import CustomPractice from "../src/screens/CustomPractice.jsx";

beforeEach(() => window.localStorage.clear());
afterEach(() => cleanup());
const questions = Array.from({ length: 24 }, (_, i) => ({ key: String(i + 1), number: i + 1, section: i < 12 ? "Matemáticas" : "Inglés", stem_md: `Pregunta ${i + 1}`, options: [] }));
const exam = { questions, sections: [] };
const all = { areas: [], competencias: [], difficulty: [], source: "all" };

describe("práctica a medida", () => {
  it("leaves out the questions without an answer only when the key is here to tell", () => {
    const items = bankItems(exam, { key: new Map([["1", "A"]]) });
    const qh = questionHistory([], "x");
    expect(matching(items, all, qh)).toHaveLength(1);
    expect(matching(items, all, qh, { graded: true })).toHaveLength(24);
  });
  it("a student without the key can pick an area and start", () => {
    const onStart = vi.fn();
    render(<CustomPractice bundle={{ slug: "x", exam, key: new Map(), serverGraded: true }} slug="x" onStart={onStart} onBack={() => {}} />);
    fireEvent.click(screen.getByRole("option", { name: /Inglés/ }));
    fireEvent.click(screen.getByRole("button", { name: "Empezar · 10 preguntas" }));
    const [keys, opts] = onStart.mock.calls[0];
    expect(keys).toHaveLength(10);
    expect(keys.every((k) => Number(k) > 12)).toBe(true);
    expect(opts).toMatchObject({ label: "A medida · Inglés", mode: "practice" });
  });
});
