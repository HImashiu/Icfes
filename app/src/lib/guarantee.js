// The guarantee of Ruta 300+ (Juan, 2026-12-27: "el plan 300+ rembolsa o da uso extra si no se consigue, claro que se
// requiere letra pequeña, por ejemplo que en los simulacros haya obtenido 300+"). Pure: the
// worker checks with these numbers (lib/guaranteeCheck.js) and the screens and the site explain with them.
//
// It is never a promise of a score. Whoever did the route, reached 300 in two whole simulacros and still gets less than
// 300 from the ICFES chooses: the money back, or six more months of Plus. The four conditions are always shown next to
// the promise (Ley 1480: what an advert offers binds, and its limits have to be as visible as the offer).
import { EXAM_DATES } from "./goal.js";

export const GUARANTEE = {
  score: 300,      // the same for the three targets
  sims: 2,         // whole simulacros (both sessions, timed, at least half of the questions new: migration 0061) with `score` or more
  weeks: 10,       // of the route's twelve,
  weekly: 120,     // with this many questions each
  before: 14,      // the exam is at most this many days before the route ends (or ten weeks would not fit)
  after: 90,       // and at most this many days after
  claimDays: 150,  // to ask for it, counted from the exam (the ICFES takes about two months to publish)
  months: 6,       // of Plus, for whoever prefers that
  answerDays: 10,  // working days to answer
};
export const ROUTE_WEEKS = 12;
const DAY = 864e5, WEEK = 7 * DAY;
const at = (iso, time) => new Date(`${iso}T${time}-05:00`).getTime();
export const examOver = (cal) => at(EXAM_DATES[cal], "23:59:59");

// The Saber 11 that a route starting at `from` is covered for: { cal, date, claimBy }, or null.
export function coveredExam(from) {
  const over = new Date(from).getTime() + ROUTE_WEEKS * WEEK;
  const cal = Object.keys(EXAM_DATES).sort((a, b) => examOver(a) - examOver(b)).find((c) => examOver(c) >= over - GUARANTEE.before * DAY && examOver(c) <= over + GUARANTEE.after * DAY);
  return cal ? { cal, date: EXAM_DATES[cal], claimBy: examOver(cal) + GUARANTEE.claimDays * DAY } : null;
}
// When to start the route so that the guarantee covers that calendar: { from, to } in ms, or null when it is too late.
export function startWindow(cal, now = Date.now()) {
  const w = { from: examOver(cal) - (GUARANTEE.after * DAY + ROUTE_WEEKS * WEEK), to: examOver(cal) - (ROUTE_WEEKS * WEEK - GUARANTEE.before * DAY) };
  return w.to > now ? w : null;
}

// The conditions as people read them. The same list at the checkout, in the plan and on the terms page (privacidad#garantia).
export const TERMS = [
  `Completas al menos ${GUARANTEE.weeks} de las ${ROUTE_WEEKS} semanas de la ruta, con ${GUARANTEE.weekly} preguntas o más en cada una.`,
  `Durante la ruta sacas ${GUARANTEE.score} o más en ${GUARANTEE.sims} simulacros completos: las dos sesiones, con tiempo y con al menos la mitad de las preguntas nuevas para ti.`,
  `Presentas el Saber 11 entre ${GUARANTEE.before} días antes y ${GUARANTEE.after} días después de que termine tu ruta.`,
  `El ICFES te da menos de ${GUARANTEE.score} y nos avisas aquí dentro de los ${GUARANTEE.claimDays} días siguientes al examen. Para confirmarlo te pedimos el reporte del ICFES a tu nombre.`,
];
export const PROMISE = `Si haces la ruta, sacas ${GUARANTEE.score} en los simulacros y el ICFES te da menos, eliges: te devolvemos el dinero o te damos ${GUARANTEE.months} meses más de Plus.`;
