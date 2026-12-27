// Whether someone met the conditions of the guarantee of Ruta 300+ (lib/guarantee.js). Used by the worker. Apart from the
// texts because the score tables it needs are not for the site's build.
import { GUARANTEE, ROUTE_WEEKS, coveredExam, examOver } from "./guarantee.js";
import { simulacros } from "./simulacro.js";

const WEEK = 7 * 864e5;
// ruta: { from }. weeks: questions answered in each of the twelve weeks. runs: the timed sessions done, graded:
// [{ slug, at, total, perArea }]. claim: what the person already asked for. Everything comes from the server.
export function checkGuarantee({ ruta, weeks = [], runs = [], claim = null }, now = Date.now()) {
  const exam = coveredExam(ruta.from);
  const start = new Date(ruta.from).getTime();
  const last = exam ? examOver(exam.cal) : start + ROUTE_WEEKS * WEEK;
  const rows = runs.filter((r) => r.at >= start && r.at < last).map((r) => ({ ...r, mode: "timed", keyed: true, snapshot: { slug: r.slug, scope: "all" } }));
  const scores = simulacros(rows).filter((s) => s.complete).map((s) => s.global);
  const weeksDone = weeks.slice(0, ROUTE_WEEKS).filter((n) => n >= GUARANTEE.weekly).length;
  const simsDone = scores.filter((g) => g >= GUARANTEE.score).length;
  const met = Boolean(exam) && weeksDone >= GUARANTEE.weeks && simsDone >= GUARANTEE.sims;
  const over = Boolean(exam) && now > last;
  return {
    exam, over, met, scores, claim,
    weeks: { done: weeksDone, need: GUARANTEE.weeks }, sims: { done: simsDone, need: GUARANTEE.sims, best: scores.length ? Math.max(...scores) : null },
    canClaim: met && over && now <= exam.claimBy && !claim,
    late: over && now > exam.claimBy,
  };
}
