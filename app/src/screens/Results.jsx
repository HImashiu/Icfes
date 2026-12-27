import { isFullSession, nextSession, simulacros } from "../lib/simulacro.js";
import { examAccess } from "../lib/freeLimits.js";
import { gradeAttempt, isAdjusted, itemFromAttempt } from "../lib/grading.js";
import { useEffect, useMemo, useRef, useState } from "react";
import CountUp from "../components/CountUp.jsx";
import Saber11Report from "../components/Saber11Report.jsx";
import { MIN_ACTIVITY_ITEMS, activityEstimate } from "../lib/saber11.js";
import { REPEAT_SHARE, seenBefore } from "../lib/firstTry.js";
import { confetti, play } from "../lib/motion.js";
import Mascot from "../components/Mascot.jsx";
import { loadHistory, recordAttempt } from "../lib/local.js";
import { scoreAttempt } from "../lib/exam.js";
import { attemptXp } from "../lib/xp.js";
import { WEAKEST_AREA } from "../data/mock.js";
import { areaColor, fmtInt, fmtPct } from "../lib/brand.js";
import { fmtSec, timeSummary } from "../lib/timing.js";
import { missedKeys, rightKeys } from "../lib/repechaje.js";
import { shareResultCard } from "../lib/shareCard.js";
import { myReferralCode } from "../lib/growth/app.js";
import { newLaminas } from "../lib/album.js";
import { NewLaminas } from "./Album.jsx";
import { track } from "../lib/growth/events.js";

// Students bring their classmates: a WhatsApp message with the site (and their own simulacro score, if any).
// Signed in, the link carries the invitation code, so both friends get their extra questions.
const shareLink = (global, code) => {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://condoricfes.com";
  const url = `${origin}/?${code ? `ref=${encodeURIComponent(code)}&` : ""}fuente=wa-resultado`;
  const lead = global != null ? `Saqué ${Math.round(global)}/500 en un simulacro del ICFES con preguntas reales.` : "Estoy practicando para el ICFES con preguntas reales de exámenes anteriores.";
  return `https://wa.me/?text=${encodeURIComponent(`${lead} Tiene puntaje de 0 a 500 y corrección al instante: ${url}`)}`;
};

// Resultados: celebrating mascot, three stats, per-area bars, the preliminary-key notice and the next steps.
// Phone: each area folds to one line; the areas with errors start open. Desktop shows every area.
// The title follows the score, so 1 of 25 is not "¡Buen trabajo!".
// Under FEW answers a percentage says little ("1 de 1" is not "¡Excelente trabajo!").
const FEW = 5;
function headline(pct, answered, total) {
  if (pct === null) return answered ? "¡Sesión entregada!" : "Sin respuestas todavía";
  if (answered < Math.min(FEW, total)) return "Buen comienzo";
  if (pct >= 70) return "¡Excelente trabajo!";
  if (pct >= 50) return "¡Buen trabajo!";
  if (pct >= 30) return "Vas por buen camino";
  return "Sigue practicando";
}
const WhatsAppMark = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.6-6.1c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.4-2.9c-.2-.4.3-.4.7-1.3.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.7 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.2-.3-.2-.7-.4Z" /></svg>
);
const isPhone = typeof window !== "undefined" && !window.matchMedia?.("(min-width: 768px)").matches;

export default function Results({ sims = null, onPlus = null, title, questions, attempt, answerKey, keyStatus, onReview, onReviewAt, onHome, onRetry, locked = false, lockedNote = null, onReviewTimes, onRepechaje, onAlbum = null, grading = null, exams = [], onStartSession, retryLabel = null }) {
  const score = scoreAttempt(questions, attempt.answers, answerKey);
  const preliminary = keyStatus !== "official";
  // A simulacro is graded like the real exam: blanks count as wrong, so the score is out of every question.
  // Practice is graded on what was answered, since stopping early is normal there.
  const outOf = attempt.mode === "timed" ? score.total : score.answered;
  const pct = score.keyed && outOf > 0 ? (score.correct / outOf) * 100 : null;
  const delivered = Boolean(attempt.submittedAt);
  // This attempt as a history row, so a whole session pairs with the other session of its cuadernillo.
  const sim = useMemo(() => {
    if (!delivered || !score.keyed || attempt.assignmentId || attempt.repechaje || attempt.custom) return null;
    const row = { id: String(attempt.startedAt), at: attempt.submittedAt, mode: attempt.mode, keyed: true, total: score.total, answered: score.answered, perArea: score.perArea, right: rightKeys(questions, attempt.answers, answerKey), missed: missedKeys(questions, attempt.answers, answerKey, attempt.mode), snapshot: { slug: attempt.slug, scope: attempt.scope } };
    if (!isFullSession(row)) return null;
    const all = simulacros([...loadHistory().filter((h) => h.id !== row.id), row]);
    return all.filter((x) => x.s1?.id === row.id || x.s2?.id === row.id).pop() ?? null;
  }, [delivered, attempt.startedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const nextUp = sim && !sim.complete ? nextSession(sim, exams) : null;
  // This activity alone in the ICFES format (0-100 per test, level, percentile); a whole session also gets the global.
  // A repeat (questions answered in an earlier attempt) still shows its result but counts nowhere else.
  const fullSession = isFullSession({ mode: attempt.mode, keyed: score.keyed, total: score.total, answered: score.answered, snapshot: { slug: attempt.slug, scope: attempt.scope, keys: attempt.keys } });
  const est = useMemo(() => (delivered && score.keyed && !locked ? activityEstimate(questions, attempt.answers, answerKey, { mode: attempt.mode, withGlobal: fullSession }) : null), [delivered, attempt.startedAt, locked]); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useMemo(() => (delivered && score.keyed ? seenBefore(loadHistory(), attempt.slug, [...rightKeys(questions, attempt.answers, answerKey), ...missedKeys(questions, attempt.answers, answerKey, attempt.mode)], attempt.startedAt) : 0), [delivered, attempt.startedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const repeat = seen > REPEAT_SHARE;
  // The láminas this attempt puts in the album. Work graded elsewhere (assigned, reopened) adds none here.
  const laminas = useMemo(() => {
    if (!delivered || attempt.from === "assigned" || attempt.readOnly) return [];
    return newLaminas(loadHistory(), {
      id: String(attempt.startedAt), at: attempt.submittedAt, mode: attempt.mode, keyed: score.keyed, total: score.total, answered: score.answered, outOf, percent: pct ?? 0, perArea: score.perArea,
      right: rightKeys(questions, attempt.answers, answerKey), missed: missedKeys(questions, attempt.answers, answerKey, attempt.mode),
      snapshot: { slug: attempt.slug, scope: attempt.scope, ...(attempt.keys ? { keys: attempt.keys } : {}) },
    });
  }, [delivered, attempt.startedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const wrong = score.keyed ? score.answered - score.correct : 0;
  const flagged = Object.keys(attempt.flags).length;
  const xpEarned = attemptXp(questions, attempt, answerKey);
  // The teacher's grading model, only when it says something the percent does not.
  const grade = grading && delivered && score.keyed && isAdjusted(grading) ? gradeAttempt(itemFromAttempt(attempt, attempt.attemptNo ?? 1), grading, { questions, key: answerKey }) : null;
  const time = timeSummary(questions, attempt.times);
  // A repechaje round reports how many second chances were won.
  const again = attempt.repechaje || attempt.assignmentId || attempt.readOnly ? [] : missedKeys(questions, attempt.answers, answerKey, attempt.mode);
  const won = attempt.repechaje ? score.correct : 0;

  // Keep the finished attempt in "Mis simulacros" (once per attempt, stored in this browser).
  useEffect(() => {
    if (!delivered || attempt.from === "assigned") return;
    recordAttempt({
      id: String(attempt.startedAt),
      title,
      mode: attempt.mode,
      at: attempt.submittedAt,
      answered: score.answered,
      total: score.total,
      keyed: score.keyed,
      correct: score.correct,
      outOf,
      percent: pct ?? 0,
      perArea: score.perArea.map((a) => ({ name: a.name, correct: a.correct, answered: a.answered, total: a.total, resp: a.resp })),
      xp: xpEarned,
      missed: attempt.readOnly ? [] : missedKeys(questions, attempt.answers, answerKey, attempt.mode),
      // For the error notebook: where each miss was and what was chosen.
      missedInfo: attempt.readOnly ? [] : missedKeys(questions, attempt.answers, answerKey, attempt.mode).map((k) => {
        const q = questions.find((x) => x.key === k);
        return { key: k, number: q?.number ?? null, area: q?.section ?? null, chosen: attempt.answers[k] ?? null };
      }),
      right: attempt.readOnly ? [] : rightKeys(questions, attempt.answers, answerKey),
      // What "Abrir" needs to show this attempt again (its answers and flags, no key).
      snapshot: {
        slug: attempt.slug,
        scope: attempt.scope,
        mode: attempt.mode,
        answers: attempt.answers,
        flags: attempt.flags,
        times: attempt.times,
        // A practice of chosen questions reopens with exactly those questions.
        ...(attempt.keys ? { keys: attempt.keys } : {}),
        ...(attempt.custom ? { custom: attempt.custom } : {}),
        ...(attempt.repechaje ? { repechaje: true } : {}),
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        auto: attempt.auto,
        xp: xpEarned,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delivered, attempt.startedAt]);
  // A picture of this result for WhatsApp estados and stories: the student's own score only, never a ranking.
  const shareImage = () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://condoricfes.com";
    const full = sim?.complete && sim.global != null;
    shareResultCard({
      kicker: full ? "Mi simulacro ICFES" : "Hoy practiqué",
      big: full ? String(Math.round(sim.global)) : `${score.correct}/${outOf}`,
      unit: full ? "de 500" : "preguntas bien",
      line: title,
      areas: score.perArea.map((a) => {
        const base = attempt.mode === "timed" ? a.total : a.answered;
        return { name: a.name, pct: base ? (a.correct / base) * 100 : null };
      }),
      url: "condoricfes.com",
      link: `${origin}/?fuente=img-resultado`,
    }, `${import.meta.env.BASE_URL}brand/favicon.svg`).catch(() => {});
  };
  const [refCode, setRefCode] = useState(null);
  useEffect(() => {
    if (!delivered || attempt.readOnly) return undefined;
    let on = true;
    Promise.resolve().then(myReferralCode).then((c) => { if (on && typeof c === "string") setRefCode(c); }).catch(() => {});
    return () => { on = false; };
  }, [delivered, attempt.readOnly]);
  // A good result is celebrated once: confetti over the hero and a short fanfare.
  const heroRef = useRef(null);
  useEffect(() => {
    if (!delivered || pct === null || pct < 50 || score.answered < Math.min(FEW, score.total)) return undefined;
    const t = setTimeout(() => { play("finish"); confetti(heroRef.current, { count: 60, spread: 1.6 }); }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.startedAt]);

  // Per-question grade for the answers grid: ok or bad when a key exists, answered or blank otherwise.
  const cellGrade = (q) => {
    const given = attempt.answers[q.key];
    if (!given) return "blank";
    const correct = locked ? null : answerKey?.get(q.key);
    if (!correct) return "answered";
    return correct === given ? "ok" : "bad";
  };
  // The page takes the colour of the test it was about; several tests together are Cóndor green.
  const practised = score.perArea.filter((a) => a.answered > 0);
  const tone = practised.length === 1 ? areaColor(practised[0].name) : "#C8F04A";
  const GRADE_LABEL = { ok: "correcta", bad: "incorrecta", answered: "respondida", blank: "sin responder" };

  return (
    <section className="results" style={{ "--tone": tone }}>
      <span className="ph-wash" aria-hidden="true" />
      <div className="results-hero card" ref={heroRef}>
        <div className="hero-row">
          <Mascot pose={pct === null ? "normal" : pct >= 50 ? "celebrating" : "thinking"} size={84} idle={pct === null} />
          <div className="hero-text">
            <h1>{!delivered ? "Intento sin entregar" : headline(pct, score.answered, score.total)}</h1>
            <span className="caption">{title}</span>
            {attempt.auto && <span className="caption">El tiempo se acabó y el examen se entregó automáticamente.</span>}
          </div>
          <div className="res-score">
            <strong className="res-stk">{pct !== null ? <CountUp value={pct} format={fmtPct} delay={250} /> : "—"}</strong>
            <span className="caption">{score.keyed ? (outOf > 0 ? `${fmtInt(score.correct)} de ${fmtInt(outOf)} correctas` : "Sin respuestas") : "Clave pendiente"}</span>
          </div>
        </div>
        <div className="stat-grid">
          {grade?.ok && (
            <div className="stat">
              <span className="label">Nota de tu docente</span>
              <strong className="display">{grade.display}</strong>
              <span className="caption">{grade.passed === false ? "Todavía no alcanza la nota para aprobar · " : ""}{grade.provisional ? "provisional · " : ""}clave preliminar</span>
            </div>
          )}
          {sim && !sim.complete && (
            <div className="stat stat-score">
              <span className="label">Puntaje Saber 11</span>
              <strong className="display">Falta la Sesión {sim.s1 ? 2 : 1}</strong>
              <span className="caption">El puntaje sale con el examen completo: Sesión 1 y Sesión 2 de {sim.code}.</span>
              {nextUp && examAccess(sims, nextUp.slug) === "locked"
                ? <button type="button" className="primary small" onClick={onPlus}><Icon name="lock" size={16} strokeWidth={3} /> Abrir la Sesión {nextUp.n} con Plus</button>
                : nextUp && onStartSession && <button type="button" className="primary small" onClick={() => onStartSession(nextUp.slug)}>Hacer Sesión {nextUp.n}</button>}
            </div>
          )}
          {sim?.complete && (
            <div className="stat stat-score">
              <span className="label">Puntaje Saber 11 estimado</span>
              <strong className="display"><CountUp value={sim.global} format={(n) => String(Math.round(n))} delay={300} /><small className="muted"> /500</small></strong>
              <span className="caption">Sesión 1 + Sesión 2 de {sim.code} · rango {sim.low}–{sim.high}{sim.percentile != null ? ` · percentil ${sim.percentile} del país` : ""} · estimado, clave preliminar</span>
              <Saber11Report sim={sim} showGlobal={false} />
            </div>
          )}
          {!sim?.complete && est?.areas?.length > 0 && (
            <div className="stat stat-score">
              <span className="label">{est.global != null ? `Puntaje global con esta sesión${sim ? ` (Sesión ${sim.s1 ? 1 : 2} de ${sim.code})` : ""}` : "Estimado ICFES de esta actividad"}</span>
              {est.global != null && <strong className="display"><CountUp value={est.global} format={(n) => String(Math.round(n))} delay={300} /><small className="muted"> /500</small></strong>}
              <span className="caption">
                {est.global != null ? `Rango ${est.low}–${est.high}${est.percentile != null ? ` · percentil ${est.percentile} del país` : ""} · solo las pruebas de esta sesión; el puntaje completo sale con las dos sesiones. ` : ""}
                Basado solo en esta actividad: {est.areas.map((a) => `${a.total} de ${a.name}`).join(", ")}{attempt.mode === "practice" ? " (las que respondiste)" : ""}. Estimado, clave preliminar.
              </span>
              <Saber11Report sim={est} showGlobal={false} />
            </div>
          )}
          {!sim?.complete && est && !est.areas?.length && (
            <div className="stat stat-score">
              <span className="label">Estimado ICFES de esta actividad</span>
              <span className="caption">Con menos de {MIN_ACTIVITY_ITEMS} preguntas por prueba no hay un puntaje ICFES confiable: mira tus aciertos y repasa los errores.</span>
            </div>
          )}
          {repeat && (
            <div className="stat stat-score">
              <span className="label">Intento repetido</span>
              <span className="caption">Ya habías respondido el {Math.round(seen * 100)} % de estas preguntas. Tu resultado se muestra, pero no cuenta para tus simulacros ni para tu análisis por área.</span>
            </div>
          )}
          <div className="stat">
            <span className="label">XP ganado</span>
            <strong className="display accent">+<CountUp value={xpEarned} format={(n) => fmtInt(Math.round(n))} delay={350} /></strong>
            <span className="caption">para tu nivel</span>
          </div>
          <div className="stat">
            <span className="label">Respondidas</span>
            <strong className="display">{fmtInt(score.answered)}</strong>
            <span className="caption">de {fmtInt(score.total)} preguntas{attempt.mode === "timed" && score.answered < score.total ? " · en blanco cuentan como error" : ""}</span>
          </div>
        </div>
        {delivered && !attempt.readOnly && (
          <div className="share-row res-share">
            <span><strong>¿Tu curso también presenta el ICFES?</strong><span className="caption">{refCode ? "Si entran con tu enlace, tú y ellos ganan preguntas extra." : "Compárteles Cóndor: practicar es gratis."}</span></span>
            <span className="share-btns">
              <a className="res-wa" href={shareLink(sim?.complete ? sim.global : null, refCode)} target="_blank" rel="noreferrer" onClick={() => track("share:result", { via: "whatsapp" })}><WhatsAppMark /> Compartir por WhatsApp</a>
              {pct !== null && <button type="button" className="secondary small" onClick={() => { track("share:result", { via: "image" }); shareImage(); }}>Compartir imagen</button>}
            </span>
          </div>
        )}
      </div>

      <NewLaminas items={laminas} onAlbum={onAlbum} />

      <div className="results-actions">
        {locked && <p className="notice">{lockedNote ?? "Tu docente mostrará las respuestas más adelante."}</p>}
        {!locked && (score.keyed && wrong > 0 ? (
          <button type="button" className="primary big" onClick={onReview}>Revisar {fmtInt(wrong)} {wrong === 1 ? "error" : "errores"}</button>
        ) : (
          <button type="button" className="primary big" onClick={onReview}>Revisar respuestas</button>
        ))}
        {onRetry && <button type="button" className={retryLabel ? "primary big" : "secondary big"} onClick={onRetry}>{retryLabel ?? (attempt.assignmentId ? "Otro intento" : "Practicar de nuevo")}</button>}
        <button type="button" className="text-btn" onClick={onHome}>Volver al inicio</button>
      </div>

      <div className="res-cols">
      <div className="res-col">
      <div className="card area-card">
        <span className="label">Por área</span>
        {score.perArea.map((a) => {
          const areaOutOf = attempt.mode === "timed" ? a.total : a.answered;
          const share = score.keyed && areaOutOf > 0 ? (a.correct / areaOutOf) * 100 : 0;
          return (
            <div key={a.name} className="area-row">
              <div className="area-row-head">
                <span><span className="dot" style={{ background: areaColor(a.name) }} /> {a.name}</span>
                <span className="muted">{!score.keyed ? `${a.answered} de ${a.total}` : areaOutOf > 0 ? `${a.correct} de ${areaOutOf} correctas` : "sin responder"}</span>
              </div>
              <div className="progress thin">
                <span style={{ width: `${share}%`, background: areaColor(a.name) }} />
              </div>
            </div>
          );
        })}
        <p className="footnote">+10 XP por acierto{score.perArea.some((a) => a.name === WEAKEST_AREA) ? ` · +20 en ${WEAKEST_AREA}` : ""}.{preliminary ? " Clave preliminar, no oficial: el puntaje es orientativo." : ""}</p>
      </div>

      {attempt.repechaje && delivered && score.keyed && (
        <div className="card repechaje-card">
          <Mascot pose={won > 0 ? "celebrating" : "normal"} size={48} />
          <div><strong>Repechaje: recuperaste {fmtInt(won)} de {fmtInt(score.total)}</strong><span className="caption">{won === score.total ? "¡Todas! Esas preguntas ya no están pendientes." : "Las que aún fallas siguen en tu lista de repechaje."}</span></div>
        </div>
      )}
      {!attempt.repechaje && delivered && !locked && again.length > 0 && onRepechaje && (
        <div className="card repechaje-card">
          <Mascot size={48} />
          <div><strong>Segunda oportunidad</strong><span className="caption">Fallaste {fmtInt(again.length)} {again.length === 1 ? "pregunta" : "preguntas"}. Inténtalas otra vez ahora.</span></div>
          <button type="button" className="primary" onClick={() => onRepechaje(again)}>Repechaje</button>
        </div>
      )}

      {time.has && (
        <div className="card time-card">
          <span className="label">Tiempo por pregunta</span>
          <div className="time-stats">
            <span><strong className="display">{fmtSec(time.total)}</strong> <span className="caption">en total</span></span>
            <span><strong className="display">{fmtSec(time.avg)}</strong> <span className="caption">por pregunta</span></span>
          </div>
          {time.perArea.length > 1 && time.perArea.map((a) => (
            <div key={a.name} className="area-row-head"><span><span className="dot" style={{ background: areaColor(a.name) }} /> {a.name}</span><span className="muted">{fmtSec(a.avg)} por pregunta</span></div>
          ))}
          <span className="caption">Las que más tiempo te tomaron</span>
          <div className="time-slow">
            {time.slowest.map((r) => (
              <button key={r.key} type="button" className="time-chip" disabled={locked} onClick={() => onReviewTimes?.(questions.findIndex((q) => q.key === r.key))}>
                Pregunta {r.number} · {fmtSec(r.sec)}
              </button>
            ))}
          </div>
        </div>
      )}

      {flagged > 0 && <p className="caption">Marcaste {fmtInt(flagged)} {flagged === 1 ? "pregunta" : "preguntas"} para revisar.</p>}
      </div>

      <div className="card answers-card">
        <div className="section-head">
          <span className="label">Tus {fmtInt(questions.length)} respuestas</span>
          <span className="caption">Toca una para revisarla</span>
        </div>
        <div className="answers-legend">
          <span><i className="sw sw-ok" /> Correcta</span>
          <span><i className="sw sw-bad" /> Incorrecta</span>
          <span><i className="sw" /> Sin responder</span>
        </div>
        {score.perArea.map((a) => {
          const hasErrors = questions.some((q) => q.section === a.name && cellGrade(q) === "bad");
          return (
          <details key={a.name} className="answers-area" open={hasErrors || !isPhone}>
            <summary>
              <span className="caption"><span className="dot" style={{ background: areaColor(a.name) }} /> {a.name}</span>
              <span className="caption">{a.answered} de {a.total}</span>
            </summary>
            <div className="answers-grid">
              {questions.map((q, n) => (q.section === a.name ? (
                <button
                  key={q.key}
                  type="button"
                  className={`answer-cell ${cellGrade(q)}`}
                  disabled={locked}
                  onClick={() => (onReviewAt ? onReviewAt(n) : onReview())}
                  aria-label={`Pregunta ${q.number}, ${GRADE_LABEL[cellGrade(q)]}`}
                >
                  {q.number}
                </button>
              ) : null))}
            </div>
          </details>
          );
        })}
      </div>
      </div>
    </section>
  );
}
