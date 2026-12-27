// Ruta 300+ (lib/plans.js): twelve weeks towards 300, 350 or 400. Each week has a number of questions, more for a
// higher score, and a stage. The areas of each day come from Mi plan (lib/studyPlan.js). It never says that a score is
// guaranteed. Pure, except `applyPlan`.
import { EXAM_DATES, loadGoal, saveGoal } from "./goal.js";

const WEEK = 7 * 864e5;
export const WEEKS = 12;
// Questions a week. The month's five exams have about 1.200 questions, so even 400 fits without repeating.
export const WEEKLY = { 300: 120, 350: 180, 400: 240 };
export const STAGES = [
  { from: 1, name: "Bases", help: "Por área y sin reloj: entiende cada error antes de seguir." },
  { from: 4, name: "Ritmo", help: "Mezcla áreas y empieza a usar el cronómetro." },
  { from: 9, name: "Examen", help: "Sesiones completas con tiempo y repaso de lo que falles." },
  { from: 12, name: "Cierre", help: "Repasa tus errores y duerme bien: no hay temas nuevos." },
];
export const stageOf = (n) => [...STAGES].reverse().find((s) => n >= s.from);

// plan: { from, meta: { target } } as the server gives it. history: practiceHistory's rows ({ at, answered | perArea }).
export function rutaOf(plan, history = [], now = Date.now()) {
  if (plan?.id !== "ruta") return null;
  const from = new Date(plan.from).getTime();
  const target = WEEKLY[plan.meta?.target] ? plan.meta.target : 300;
  const each = WEEKLY[target];
  const week = Math.min(Math.max(Math.floor((now - from) / WEEK) + 1, 1), WEEKS);
  const count = (a, b) => history.filter((h) => h.at >= a && h.at < b).reduce((n, h) => n + (h.answered ?? (h.perArea ?? []).reduce((m, x) => m + (x.answered ?? 0), 0)), 0);
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const done = count(from + i * WEEK, from + (i + 1) * WEEK);
    return { n: i + 1, done, full: done >= each, state: done >= each ? "full" : i + 1 < week ? "past" : i + 1 === week ? "now" : "next" };
  });
  const started = now >= from;
  return { target, each, week, weeks, stage: stageOf(week), left: Math.max(each - weeks[week - 1].done, 0), full: weeks.filter((w) => w.full).length, started, from: new Date(from) };
}

// The first time the app sees a paid plan it sets what the student chose when paying: the exam's date or the score to
// aim for. Only once, so changing it later in Mi meta is respected.
const SEEN = "condor:plan-set";
export function applyPlan(plan) {
  if (!plan?.id) return false;
  const key = `${plan.id}:${plan.from}`;
  try {
    if (localStorage.getItem(SEEN) === key) return false;
    localStorage.setItem(SEEN, key);
  } catch { return false; }
  if (plan.id === "examen" && EXAM_DATES[plan.meta?.cal]) return saveGoal({ ...loadGoal(), examDate: EXAM_DATES[plan.meta.cal] });
  if (plan.id === "ruta" && WEEKLY[plan.meta?.target]) return saveGoal({ ...loadGoal(), target: plan.meta.target });
  return false;
}
