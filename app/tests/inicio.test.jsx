// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AreaBars, ScoreRail } from "../src/components/Measures.jsx";
import Home from "../src/screens/Home.jsx";
import { studentTour } from "../src/lib/tours.jsx";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const exam = { title: "S11-A", questions: [{ key: "1", section: "Inglés" }], sections: [{ name: "Inglés", questions: [{ key: "1" }] }] };
const exams = [{ slug: "S11-A_1ra" }, { slug: "S11-A_2da" }];
const home = (props = {}) => render(<Home exam={exam} slug="S11-A_1ra" exams={exams} onGo={() => {}} onSetup={() => {}} onStartSession={() => {}} {...props} />);

describe("the score against the goal", () => {
  it("says there is no score yet instead of showing one", () => {
    const { container } = render(<ScoreRail score={null} target={300} />);
    expect(screen.getByRole("img", { name: /falta tu primer simulacro completo/ })).toBeTruthy();
    expect(container.querySelector(".rail-track > span")).toBeNull();
  });
  it("places the score and the goal on the same 0 to 500 scale", () => {
    const { container } = render(<ScoreRail score={250} target={400} />);
    expect(container.querySelector(".rail-track > span").style.width).toBe("50%");
    expect(container.querySelector(".rail-track > i").style.left).toBe("80%");
  });
});

describe("right answers per area", () => {
  it("gives a percentage only to areas with enough new questions", () => {
    const onPick = vi.fn();
    render(<AreaBars onPick={onPick} areas={[{ name: "Inglés", answered: 50, pct: 62, enough: true, color: "#C79BFF" }, { name: "Matemáticas", answered: 12, pct: 90, enough: false, color: "#FFB547" }]} />);
    expect(screen.getByText("62 %")).toBeTruthy();
    expect(screen.queryByText("90 %")).toBeNull();
    expect(screen.getByText("12 de 40")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Practicar Matemáticas/ }));
    expect(onPick).toHaveBeenCalledWith("Matemáticas");
  });
});

describe("Inicio", () => {
  it("puts the first practice first for someone new, then the simulacro", () => {
    const onFirstPractice = vi.fn(), onStartSession = vi.fn();
    home({ signedOut: true, onFirstPractice, onStartSession });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Prepara tu Saber 11");
    fireEvent.click(screen.getByRole("button", { name: /^Empezar/ }));
    expect(onFirstPractice).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Haz la Sesión 1 de S11-A/ }));
    expect(onStartSession).toHaveBeenCalledWith("S11-A_1ra");
  });
  it("continues what was left open before anything else", () => {
    const onContinue = vi.fn();
    home({ resumable: { scope: "Inglés", answered: 3, total: 10, mode: "practice" }, onContinue });
    fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(onContinue).toHaveBeenCalled();
  });
  it("keeps every place the tutorial points at", () => {
    const { container } = home({ onLive: () => {}, onFriends: () => {} });
    const wants = studentTour("inicio", { signedIn: false }).steps.map((s) => s.target).filter((t) => t?.startsWith("s-"));
    expect(wants.length).toBeGreaterThan(3);
    for (const t of wants) expect(container.querySelector(`[data-tour="${t}"]`), t).toBeTruthy();
  });
});
