// What the free plan leaves out besides questions (Juan, 2026-12-27: "Remove from free"): Práctica a medida, the days
// of the study plan other than today, and mistakes past FREE_REVIEWS a day. Tasks from a teacher, simulacros, and the
// right answer to a question just answered are never locked.
import { todayKey } from "./practiceQuota.js";

export const FREE_REVIEWS = 5;
const KEY = "condor:reviews";

// Whether this person has the Plus tools: true, false, or null while nobody knows (the server did not say: a member
// without connection must not find a lock).
export function hasTools({ signedIn, role = null, quota = null }) {
  if (!signedIn) return false;
  if (role && role !== "student") return true;
  return typeof quota?.plus === "boolean" ? quota.plus : null;
}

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
