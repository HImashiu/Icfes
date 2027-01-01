// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

const rows = vi.hoisted(() => ({ list: [] }));
vi.mock("../src/lib/local.js", async (orig) => ({ ...(await orig()), loadHistory: () => rows.list }));
const { default: Progress } = await import("../src/screens/Progress.jsx");

const Q = (n, text) => ({ key: String(n), number: n, section: "Matemáticas", stem_md: text, options: ["A", "B", "C", "D"].map((letter) => ({ letter, text_md: `opción ${letter}` })) });
const bundle = { exam: { title: "S11-X · Sesión 1", questions: [Q(1, "¿ Cuánto es dos más dos?"), Q(2, "El área del cuadrado es")] }, figures: new Map(), key: new Map([["1", "D"], ["2", "A"]]), enrich: { 1: { explicacion: "Porque suman cuatro." } } };
const attempt = (slug, missed, chosen, more = {}) => ({ id: `${slug}${more.at ?? 1}`, at: 1, answered: 2, total: 2, missed, right: [], missedInfo: missed.map((key) => ({ key, number: Number(key) || null, area: "Matemáticas", chosen })), snapshot: { slug, answers: {} }, ...more });
const fetchExam = async (slug) => { if (slug !== "S11-X_1ra") throw new Error("cerrado"); return bundle; };

function Page({ onPracticeKeys, start = "errores/lista" }) {
  const [tab, setTab] = useState(start);
  return <Progress tab={tab} onTab={setTab} fetchExam={fetchExam} onPracticeKeys={onPracticeKeys} />;
}
beforeEach(() => { window.localStorage.clear(); rows.list = [attempt("S11-X_1ra", ["1", "2"], "B"), attempt("S11-Z_1ra", ["bq132", "bq133"], null)]; });
afterEach(cleanup);

describe("the list of errors", () => {
  it("has one row per question that can be read, and one line for the rest", async () => {
    render(<Page />);
    expect(await screen.findByText("¿Cuánto es dos más dos?")).toBeTruthy();
    expect(screen.queryByText(/bq13/)).toBeNull();
    expect(await screen.findByText(/^Otras 2 no se pueden ver ahora/)).toBeTruthy();
    expect(screen.queryByText(/era\s*D/)).toBeNull(); // the answer is not given away
    expect(screen.queryByRole("radio")).toBeNull(); // nothing recovered yet: nothing to choose
  });
  it("opens one on its own screen, hides the answer until asked, and goes to the next", async () => {
    const go = vi.fn();
    render(<Page onPracticeKeys={go} />);
    fireEvent.click(await screen.findByRole("button", { name: /Cuánto es dos más dos/ }));
    expect(screen.getByText("Marcaste la B")).toBeTruthy();
    expect(screen.queryByText(/El área del cuadrado/)).toBeNull();
    expect(screen.queryByText("Porque suman cuatro.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver la respuesta" }));
    expect(screen.getByText("Porque suman cuatro.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Intentarla otra vez" }));
    expect(go).toHaveBeenCalledWith("S11-X_1ra", ["1"], expect.objectContaining({ review: true }));
    fireEvent.click(screen.getByRole("button", { name: "Dudé entre dos" }));
    expect(screen.getByRole("button", { name: "Dudé entre dos" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Siguiente error/ }));
    expect(screen.getByText("El área del cuadrado es")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Siguiente error/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Volver a la lista" }));
    expect(screen.getByText("Matemáticas · Dudé entre dos")).toBeTruthy(); // the reason is on its row
  });
  it("offers the recovered ones once there are some", async () => {
    rows.list.push(attempt("S11-X_1ra", [], null, { at: 5, right: ["1"] }));
    render(<Page />);
    fireEvent.click(await screen.findByRole("radio", { name: /Recuperadas 1/ }));
    expect(screen.getByText("¿Cuánto es dos más dos?")).toBeTruthy();
    expect(screen.queryByText("El área del cuadrado es")).toBeNull();
  });
});
