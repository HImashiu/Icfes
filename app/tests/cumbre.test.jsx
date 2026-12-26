// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Climb, Cordillera, trailPoint } from "../src/components/Andes.jsx";
import Home from "../src/screens/Home.jsx";
import { studentTour } from "../src/lib/tours.jsx";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const exam = { title: "S11-A", questions: [{ key: "1", section: "Inglés" }], sections: [{ name: "Inglés", questions: [{ key: "1" }] }] };
const exams = [{ slug: "S11-A_1ra" }, { slug: "S11-A_2da" }];
const home = (props = {}) => render(<Home exam={exam} slug="S11-A_1ra" exams={exams} onGo={() => {}} onSetup={() => {}} onStartSession={() => {}} {...props} />);

describe("the climb", () => {
  it("goes from the base to the summit and never past it", () => {
    expect(trailPoint(0)).toEqual([452, 384]);
    expect(trailPoint(1)[1]).toBeCloseTo(104);
    expect(trailPoint(7)).toEqual(trailPoint(1));
    expect(trailPoint(0.5)[1]).toBeLessThan(trailPoint(0.2)[1]);
  });
  it("says there is no score yet instead of showing one", () => {
    render(<Climb score={null} target={300} />);
    expect(screen.getByRole("img", { name: /falta tu primer simulacro completo/ })).toBeTruthy();
    expect(screen.getByText("Base")).toBeTruthy();
  });
});

describe("the cordillera", () => {
  it("gives a height only to areas with enough new questions", () => {
    const onPick = vi.fn();
    render(<Cordillera onPick={onPick} areas={[{ name: "Inglés", answered: 50, pct: 62, enough: true, color: "#C79BFF" }, { name: "Matemáticas", answered: 12, pct: 90, enough: false, color: "#FFB547" }]} />);
    expect(screen.getByText("62 %")).toBeTruthy();
    expect(screen.queryByText("90 %")).toBeNull();
    expect(screen.getByText("12/40")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Practicar Matemáticas/ }));
    expect(onPick).toHaveBeenCalledWith("Matemáticas");
  });
});

describe("Inicio", () => {
  it("puts the first practice first for someone new, then the simulacro", () => {
    const onFirstPractice = vi.fn(), onStartSession = vi.fn();
    home({ signedOut: true, onFirstPractice, onStartSession });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sube a tu cumbre");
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
