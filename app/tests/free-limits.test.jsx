import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FREE_REVIEWS, examAccess, hasTools, nextDay, reviewsLeft, spendReviews } from "../src/lib/freeLimits.js";
import { StudyPlan } from "../src/screens/StudyTools.jsx";
import Setup from "../src/screens/Setup.jsx";
import ScoreCard from "../src/components/ScoreCard.jsx";
import { leftText } from "../src/components/Countdown.jsx";
import { localSimulacros, takeLocalSimulacro } from "../src/lib/practiceQuota.js";
import { weekPlan } from "../src/lib/studyPlan.js";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("what the free plan leaves out", () => {
  it("knows who has the tools, and never locks out who it cannot tell", () => {
    expect(hasTools({ signedIn: false })).toBe(false);
    expect(hasTools({ signedIn: true, role: "student", quota: { plus: false } })).toBe(false);
    expect(hasTools({ signedIn: true, role: "student", quota: { plus: true } })).toBe(true);
    expect(hasTools({ signedIn: true, role: "teacher", quota: { plus: false } })).toBe(true);
    expect(hasTools({ signedIn: true, role: "student", quota: null })).toBe(null);
    expect(hasTools({ signedIn: true, role: "student", quota: { remaining: 3 } })).toBe(null);
  });

  it("counts the mistakes reviewed each day, in Colombia's day", () => {
    const night = new Date("2027-01-10T03:00:00Z"), later = new Date("2027-01-10T06:00:00Z");
    expect(reviewsLeft(night)).toBe(FREE_REVIEWS);
    spendReviews(3, night);
    expect(reviewsLeft(night)).toBe(FREE_REVIEWS - 3);
    spendReviews(9, night);
    expect(reviewsLeft(night)).toBe(0);
    expect(reviewsLeft(later)).toBe(FREE_REVIEWS);
  });

  it("shows today's plan, and the way to the rest of the week", () => {
    const onPlus = vi.fn();
    const { container } = render(<StudyPlan todayOnly onPlus={onPlus} />);
    expect(container.querySelectorAll(".sy-day.locked").length).toBe(6);
    expect(container.querySelectorAll(".sy-day.today").length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /Tu semana completa es de Plus/ }));
    expect(onPlus).toHaveBeenCalled();
    cleanup();
    const full = render(<StudyPlan />);
    expect(full.container.querySelectorAll(".sy-day.locked").length).toBe(0);
    expect(screen.queryByText(/es de Plus/)).toBeNull();
  });
});

describe("half an exam, once", () => {
  const exam = { sections: [{ name: "Matemáticas", questions: [{ key: "1" }, { key: "2" }] }], questions: [{ key: "1" }, { key: "2" }] };
  const setup = (sims, props = {}) => render(<Setup exam={exam} slug="S11-A_1ra" exams={[]} preset={{ scope: "all", mode: "timed" }} sims={sims} onStart={() => {}} {...props} />);

  it("says what each student can open, and locks nothing on a guess", () => {
    expect(examAccess(null)).toBeNull();
    expect(examAccess({ remaining: 0 })).toBeNull(); // a server without migration 0062
    expect(examAccess({ remaining: 0, half: true, open: [] })).toBe("half");
    expect(examAccess({ remaining: 1, half: true, open: [] })).toBe("full");
    expect(examAccess({ remaining: 0, half: false, open: ["S11-A_1ra"] }, "S11-A_1ra")).toBe("open");
    expect(examAccess({ remaining: 0, half: false, open: ["S11-A_1ra"] }, "S11-A_2da")).toBe("locked");
    expect(examAccess({ remaining: 0, half: false, open: ["S11-A"] }, "S11-A_2da")).toBe("open"); // a whole one covers both
    expect(examAccess({ unlimited: true, open: [] })).toBe("full");
  });
  it("without an account: one session, the same again for 30 days, and never another", () => {
    const now = new Date("2026-11-18T15:00:00Z"), later = new Date("2027-11-18T15:00:00Z");
    expect(takeLocalSimulacro("S11-A_1ra", now).how).toBe("half");
    expect(takeLocalSimulacro("S11-A_1ra", now).how).toBe("again");
    expect(takeLocalSimulacro("S11-A_2da", now).granted).toBe(false);
    expect(takeLocalSimulacro("S11-A_1ra", later).granted).toBe(false);
    expect(localSimulacros(later).half).toBe(false);
  });
  it("whoever did a whole one in this browser before this rule has used it", () => {
    localStorage.setItem("condor:simulacros", JSON.stringify([{ exam: "S11-A", at: Date.now() }]));
    expect(takeLocalSimulacro("S11-A_2da").how).toBe("again");
    expect(takeLocalSimulacro("S11-B_1ra").granted).toBe(false);
  });
  it("tells before starting that it is the only one, and then shows the lock", () => {
    const onPlus = vi.fn(), onStart = vi.fn();
    setup({ remaining: 0, half: true, open: [] }, { onPlus, onStart });
    expect(screen.getByText(/una sola vez/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Empezar/ }));
    expect(onStart).toHaveBeenCalled();
    cleanup();
    setup({ remaining: 0, half: false, open: [] }, { onPlus });
    expect(screen.queryByRole("button", { name: /Empezar/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Con Plus son 5 completos al mes/ }));
    expect(onPlus).toHaveBeenCalled();
    cleanup();
    setup({ remaining: 0, half: false, open: ["S11-A_1ra"] });
    expect(screen.getByRole("button", { name: /Empezar/ })).toBeTruthy();
  });
  it("the score says the missing session opens with Plus", () => {
    const onPlus = vi.fn();
    render(<ScoreCard summary={{ latest: null, open: { code: "S11-A", s1: { at: 1 }, areas: [] }, trend: [] }} exams={[{ slug: "S11-A_2da" }]} onStartSession={() => {}} sims={{ remaining: 0, half: false, open: ["S11-A_1ra"] }} onPlus={onPlus} />);
    fireEvent.click(screen.getByRole("button", { name: /Abrir la Sesión 2 con Plus/ }));
    expect(onPlus).toHaveBeenCalled();
  });
  it("the plan does not send anyone to an exam that is closed", () => {
    const kinds = (exams) => weekPlan({ daysLeft: 60, exams }).days.map((d) => d.kind);
    expect(kinds(true)).toContain("simulacro");
    expect(kinds(false)).not.toContain("simulacro");
    expect(kinds(false)).toHaveLength(7);
  });
  it("counts down to Colombia's midnight", () => {
    expect(nextDay(new Date("2027-01-10T03:00:00Z")).toISOString()).toBe("2027-01-10T05:00:00.000Z");
    expect(nextDay(new Date("2027-01-10T05:00:00Z")).toISOString()).toBe("2027-01-11T05:00:00.000Z");
    expect([leftText(6 * 36e5 + 12 * 6e4), leftText(3e4), leftText(50 * 36e5), leftText(8 * 36e5 + 61e3, true)]).toEqual(["6 h 12 min", "1 min", "2 d 2 h", "08:01:01"]);
  });
});
