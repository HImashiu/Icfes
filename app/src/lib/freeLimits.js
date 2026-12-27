// What the free plan leaves out besides questions (Juan, 2026-12-27: "Remove from free"): Práctica a medida, the days
// of the study plan other than today, mistakes past FREE_REVIEWS a day, and exams past the first session ("Half a exam
// lifetime", migration 0062). Tasks from a teacher and the right answer to a question just answered are never locked.
import { simulacroExam, todayKey } from "./practiceQuota.js";

export const FREE_REVIEWS = 5;
const KEY = "condor:reviews";

// Whether this person has the Plus tools: true, false, or null while nobody knows (the server did not say: a member
// without connection must not find a lock).
export function hasTools({ signedIn, role = null, quota = null }) {
  if (!signedIn) return false;
  if (role && role !== "student") return true;
  return typeof quota?.plus === "boolean" ? quota.plus : null;
}

// What a student may do with the exams, from simulacro_quota() (or this browser's count): "full" (a whole one), "half"
// (the free session, never used), "open" (this one can be opened again), "locked", or null while nobody knows: the server
// decides when it starts, and nothing is locked on a guess.
export function examAccess(sims, slug = null) {
  if (!Array.isArray(sims?.open)) return null;
  if (sims.unlimited) return "full";
  if (slug && (sims.open.includes(slug) || sims.open.includes(simulacroExam(slug)))) return "open";
  return sims.remaining > 0 ? "full" : sims.half ? "half" : "locked";
}
export const PLUS_EXAMS = 5; // app_limits.plus_month_exams

// Midnight in Bogotá (UTC-5 all year), when the day's questions and mistakes open again.
export const nextDay = (now = new Date()) => new Date(new Date(`${todayKey(now)}T00:00:00-05:00`).getTime() + 864e5);

function read(now) {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "null");
    if (v?.day === todayKey(now) && Number.isFinite(v.used)) return v.used;
  } catch { /* no storage: the count starts at zero */ }
  return 0;
}
export const reviewsLeft = (now = new Date()) => Math.max(FREE_REVIEWS - read(now), 0);
export function spendReviews(n, now = new Date()) {
  try { window.localStorage.setItem(KEY, JSON.stringify({ day: todayKey(now), used: read(now) + n })); } catch { /* lasts for this visit */ }
}
