import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FREE_REVIEWS, hasTools, reviewsLeft, spendReviews } from "../src/lib/freeLimits.js";
import { StudyPlan, ErrorNotebook } from "../src/screens/StudyTools.jsx";
import { recordHistory } from "../src/lib/local.js";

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
