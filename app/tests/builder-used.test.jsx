// A class that already met a whole booklet: a game goes over it again, a task offers to show those questions.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AssignBuilder from "../src/screens/AssignBuilder.jsx";

const uses = ["homework", "simulacro"].map((kind, i) => ({ id: `u${i}`, source: "assignment", kind, exam_slug: "S11-A_1ra", scope: "all", course_id: "c1", course_name: "11-A", grade: "11", at: "2026-12-01T10:00:00Z", created_at: "2026-12-01T10:00:00Z" }));
afterEach(cleanup);
const qs = [1, 2, 3].map((n) => ({ key: String(n), number: n, section: "Matemáticas", stem_md: `<p>Pregunta ${n}</p>`, group: null }));
const props = (over) => ({
  api: { questionUses: vi.fn().mockResolvedValue(uses), questionHolds: vi.fn().mockResolvedValue([]), questionRules: vi.fn().mockResolvedValue(null) }, courses: [{ id: "c1", name: "11-A", grade: "11" }], guard: (f) => f(), onCancel: () => {}, onSaved: () => {}, exams: [{ slug: "S11-A_1ra", title: "S11-A", status: "ready", sections: ["Matemáticas"] }],
  fetchExam: vi.fn().mockResolvedValue({ exam: { title: "S11-A", questions: qs, sections: [{ name: "Matemáticas", questions: qs }] }, key: new Map(), enrich: null, notes: null }), ...over,
});

describe("questions the class already met", () => {
  it("a live game lists them all", async () => {
    render(<AssignBuilder {...props({ live: { create: vi.fn() } })} />);
    expect(await screen.findByLabelText("Elegir pregunta 1")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByLabelText("Elegir pregunta 3")).toBeTruthy();
    expect(screen.queryByText(/ya usadas/)).toBeNull();
  });
  it("a task hides them and one button brings them back", async () => {
    render(<AssignBuilder {...props()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Mostrar las 3 ya usadas" }));
    await waitFor(() => expect(screen.getByLabelText("Elegir pregunta 1")).toBeTruthy());
  });
});
