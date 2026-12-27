import ScreenHead, { AreaGlyph } from "../components/ScreenHead.jsx";
import { useState } from "react";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import { formatClock, questionsFor, timedSeconds } from "../lib/exam.js";
import { loadExamView, saveExamView } from "../lib/bookPages.js";
import { areaColor, fmtInt } from "../lib/brand.js";
import { WEAKEST_AREA } from "../data/mock.js";
import { Select } from "../components/Controls.jsx";
import { loadOrder, moveArea, normalizeOrder, saveOrder } from "../lib/order.js";
import { loadHistory } from "../lib/local.js";
import { practiceInsights } from "../lib/student.js";
import { SESSION_HINT, bookletCode, groupBooklets, sessionOf } from "../lib/booklets.js";
import { monthDay } from "../lib/monthSet.js";
import { DEFAULT_DAILY_QUESTIONS } from "../lib/practiceQuota.js";
import "./study.css";

// Practicar: how (practice or timed), what (everything or one area), the booklet, and a sticky start button.
// 225 min reads as "3 h 45 min".
function formatDuration(minutes) {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// `preset` comes from a home card: { scope: "all" | "area" | <area name>, mode }. "area" opens the first area.
function initialScope(exam, preset) {
  const want = preset?.scope;
  if (!want || want === "all") return "all";
  if (exam.sections.some((s) => s.name === want)) return want;
  return exam.sections[0]?.name ?? "all";
}

export default function Setup({ exam, slug, onStart, onBack, exams, onPickExam, preset, pendingKeys = [], onRepechaje, onCustom, quota = null, onInvite = null, onPlus = null, month = null }) {
  const [scope, setScope] = useState(() => initialScope(exam, preset));
  const [mode, setMode] = useState(preset?.mode ?? "practice");
  const [examView, setExamView] = useState(loadExamView);
  const pickView = (v) => { setExamView(v); saveExamView(v); };
  // Switching booklets can drop the chosen area (1ra booklets have no Inglés): fall back to the whole booklet.
  const scopeOk = scope === "all" || exam.sections.some((s) => s.name === scope);
  if (!scopeOk) setScope("all");
  const areas = exam.sections.map((s) => s.name);
  const [order, setOrder] = useState(() => loadOrder(areas));
  const shown = normalizeOrder(order, areas);
  const move = (i, dir) => { const next = moveArea(shown, i, dir); setOrder(next); saveOrder(next); };
  const scoped = questionsFor(exam, scope);
  // Free practice draws from today's allowance; the full simulacro (timed, whole booklet) is not limited.
  const full = mode === "timed" && scope === "all";
  const allowance = quota ? quota.remaining : DEFAULT_DAILY_QUESTIONS;
  const runSize = full ? scoped.length : Math.min(scoped.length, allowance);
  const spent = !full && runSize === 0;
  const wholeName = mode === "timed" ? "Examen completo" : "Todas las áreas";
  const minutes = (timedSeconds(scoped) / 60) * (scoped.length ? runSize / scoped.length : 1);
  // What "Cronometrado" would take from here: the whole exam, or today's questions of one area.
  const timedMinutes = scope === "all" ? timedSeconds(scoped) / 60 : minutes;
  const trimmed = !full && runSize < scoped.length;
  const ins = practiceInsights(loadHistory());
  const books = groupBooklets(exams ?? []);
  const code = bookletCode(slug);
  const session = sessionOf(slug);
  const book = books.find((b) => b.code === code);
  const mine = Object.fromEntries(ins.areas.filter((a) => a.enough).map((a) => [a.name, a]));
  const lastHere = ins.recent.find((h) => h.snapshot?.slug === slug && (h.snapshot?.scope ?? "all") === scope);
  const parts = scope === "all" ? exam.sections : exam.sections.filter((x) => x.name === scope);
  const hint = `${mode === "timed" ? `Tiempo: ${formatClock(timedSeconds(scoped) * (scoped.length ? runSize / scoped.length : 1))} · ` : ""}+10 XP por acierto · +20 en ${WEAKEST_AREA}`;

  return (
    <section className="setup">
      <ScreenHead title={full ? "Simulacro" : "Practicar"} pre={full ? "un" : "vamos a"} tone={scope === "all" ? "lima" : areaColor(scope)} onBack={onBack} mark={scope === "all" ? (full ? "500" : "11") : null} glyph={scope === "all" ? null : <AreaGlyph area={scope} className="ph-glyph" />} happy
        sub={scope === "all" ? "Elige una prueba o mézclalas todas." : `Hoy toca ${scope}.`} />

      <div className="su-grid">
      <div className="su-col">
      {spent && (
        <div className="card su-spent">
          <Mascot size={64} pose="happy" />
          <div>
            <strong>{quota ? `¡Hiciste tus ${fmtInt(quota.limit)} preguntas de hoy!` : "¡Hiciste tus preguntas de hoy!"}</strong>
            <span className="caption">{quota?.later ? `Fue tu primer día. Desde mañana son ${fmtInt(quota.later)} cada día.` : "Mañana tienes otras nuevas."} Mientras tanto, esto no gasta tu cupo:</span>
          </div>
          <div className="su-spent-go">
            {pendingKeys.length > 0 && onRepechaje && <button type="button" className="primary" onClick={onRepechaje}>Repasar {fmtInt(pendingKeys.length)} {pendingKeys.length === 1 ? "error" : "errores"}</button>}
            <button type="button" className={pendingKeys.length > 0 && onRepechaje ? "secondary" : "primary"} onClick={() => { setMode("timed"); setScope("all"); }}>Hacer un simulacro completo</button>
            {onInvite && !quota?.plus && <button type="button" className="secondary" onClick={onInvite}>Invitar amigos y ganar más</button>}
            {onPlus && quota && !quota.plus && !quota.pass && <button type="button" className="link" onClick={onPlus}>Conoce Cóndor Plus</button>}
          </div>
        </div>
      )}

      <div className="mode-cards" role="radiogroup" aria-label="Modo">
        <button type="button" role="radio" aria-checked={mode === "practice"} className={mode === "practice" ? "mode-card on" : "mode-card"} onClick={() => setMode("practice")}>
          <Icon name="bolt" />
          <strong>Práctica</strong>
          <span className="caption">Respuesta inmediata, sin tiempo</span>
        </button>
        <button type="button" role="radio" aria-checked={mode === "timed"} className={mode === "timed" ? "mode-card on" : "mode-card"} onClick={() => setMode("timed")}>
          <Icon name="clock" />
          <strong>Cronometrado</strong>
          <span className="caption">Resultados al entregar{timedMinutes > 0 ? ` · ${formatDuration(timedMinutes)}` : ""}</span>
        </button>
      </div>

      {mode === "timed" && (
        <div className="su-view" role="radiogroup" aria-label="Cómo quieres ver el examen">
          <button type="button" role="radio" aria-checked={examView === "book"} className={examView === "book" ? "su-view-card on" : "su-view-card"} onClick={() => pickView("book")}>
            <span className="su-mini-book" aria-hidden="true"><i /><i /><i /></span>
            <span><strong>Como cuadernillo</strong><span className="caption">Páginas de papel que pasas con el dedo y hoja de respuestas.</span></span>
          </button>
          <button type="button" role="radio" aria-checked={examView === "cards"} className={examView === "cards" ? "su-view-card on" : "su-view-card"} onClick={() => pickView("cards")}>
            <span className="su-mini-card" aria-hidden="true"><i /><i /><i /></span>
            <span><strong>Una por una</strong><span className="caption">Cada pregunta en su pantalla.</span></span>
          </button>
        </div>
      )}

      <span className="label su-what">Qué practicar</span>
      <div className="su-tiles" role="radiogroup" aria-label="Qué practicar">
        <button type="button" role="radio" aria-checked={scope === "all"} className={scope === "all" ? "su-tile all on" : "su-tile all"} onClick={() => setScope("all")}>
          <span className="glyph" aria-hidden="true">{exam.sections.length}</span>
          <strong>{wholeName}</strong> <span className="su-n">{fmtInt(exam.questions.length)}</span>
        </button>
        {exam.sections.map((s) => (
          <button key={s.name} type="button" role="radio" aria-checked={scope === s.name} className={scope === s.name ? "su-tile on" : "su-tile"} style={{ "--c": areaColor(s.name) }} onClick={() => setScope(s.name)}>
            <AreaGlyph area={s.name} />
            <strong>{s.name}</strong> <span className="su-n">{fmtInt(s.questions.length)}{mine[s.name] && <> · {mine[s.name].pct} %</>}</span>
          </button>
        ))}
      </div>
      {!exam.sections.some((s) => s.name === "Inglés") && (
        <p className="footnote">La sesión 1 no incluye Inglés.</p>
      )}

      {scope === "all" && shown.length > 1 && (
        <details className="card order-card">
          <summary><span><strong>Orden de las áreas</strong><span className="caption">Empiezas por {shown[0]}</span></span></summary>
          <ol className="order-list">
            {shown.map((name, i) => (
              <li key={name} className="order-row">
                <span className="n">{i + 1}</span>
                <span className="dot" style={{ background: areaColor(name) }} />
                <strong>{name}</strong>
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Subir ${name}`}>▲</button>
                <button type="button" disabled={i === shown.length - 1} onClick={() => move(i, 1)} aria-label={`Bajar ${name}`}>▼</button>
              </li>
            ))}
          </ol>
          <span className="caption">Empieza por la que prefieras, por ejemplo Inglés y luego Lectura crítica.</span>
        </details>
      )}

      {pendingKeys.length > 0 && onRepechaje && !spent && (
        <div className="card repechaje-card">
          <Mascot size={48} />
          <div>
            <strong>Repechaje</strong>
            <span className="caption">{pendingKeys.length} {pendingKeys.length === 1 ? "pregunta que fallaste" : "preguntas que fallaste"} te esperan para una segunda oportunidad.</span>
          </div>
          <button type="button" className="primary" onClick={onRepechaje}>Practicar</button>
        </div>
      )}

      {onCustom && (
        <button type="button" className="card su-custom" onClick={onCustom}>
          <Icon name="pencil" />
          <span><strong>Práctica a medida</strong><span className="caption">Elige competencias, dificultad, cuántas y solo las nuevas, las que fallaste o las que marcaste.</span></span>
          <Icon name="right" />
        </button>
      )}

      <div className="booklet card">
        <span className="label">Preguntas</span>
        <div className="su-booklet">
          <strong>Preguntas oficiales ICFES</strong>
          {book && book.sessions.length > 1 && (
            <div className="segmented su-sessions" role="radiogroup" aria-label="Sesión">
              {book.sessions.map((x) => (
                <button key={x.slug} type="button" role="radio" aria-checked={x.slug === slug} className={x.slug === slug ? "seg active" : "seg"} disabled={x.status === "proximamente"} onClick={() => onPickExam(x.slug)}>
                  Sesión {x.n}
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="caption">
          Las preguntas salen mezcladas al azar. Fuente: ICFES, Saber 11 · {exam.questions.length} preguntas
        </span>
        {month && (
          <p className="su-month">
            <strong>{fmtInt(month.questions)} preguntas este mes</strong>
            <span className="caption">Son las mismas para todos. El {monthDay(month.next)} salen otras.{!month.plus && month.plus_more > 0 && onPlus && <> <button type="button" className="link" onClick={onPlus}>Con Cóndor Plus hay {fmtInt(month.plus_more)} más</button></>}</span>
          </p>
        )}
      </div>
      </div>
      <aside className="su-col">
        <div className="card su-summary" style={{ "--c": scope === "all" ? "#C8F04A" : areaColor(scope) }}>
          <span className="label">Lo que vas a hacer</span>
          <strong className="su-title">{scope === "all" ? wholeName : scope}</strong>
          {!spent && <div className="su-facts">
            <span><b>{fmtInt(runSize)}</b><span className="caption">preguntas</span></span>
            <span><b>{formatDuration(minutes)}</b><span className="caption">{mode === "timed" ? "con tiempo" : "a ritmo de examen"}</span></span>
            <span><b>{mode === "timed" ? "Al final" : "Inmediata"}</b><span className="caption">corrección</span></span>
          </div>}
          <div className="su-parts">
            {parts.map((x) => {
              const m = mine[x.name];
              return (
                <div key={x.name} className="su-part">
                  <span><span className="dot" style={{ background: areaColor(x.name) }} /> {x.name}</span>
                  <span className="td-track"><span style={{ width: `${m?.pct ?? 0}%`, background: areaColor(x.name) }} /></span>
                  <span className="caption">{m ? `${m.pct} % tuyo` : "faltan datos"}</span>
                </div>
              );
            })}
          </div>
          {!full && !spent && quota && <span className="caption">{quota.pass ? "Práctica de hoy: tienes el Pase total, sin límite de preguntas." : <>{quota.plus ? "Cóndor Plus" : "Práctica de hoy"}: quedan {fmtInt(quota.remaining)} de {fmtInt(quota.limit)} preguntas.{quota.later ? ` Desde mañana, ${fmtInt(quota.later)} cada día.` : ""}</>}{onInvite && !quota.pass && !quota.plus && <> <button type="button" className="link" onClick={onInvite}>Consigue más invitando amigos</button></>}</span>}
          {trimmed && runSize > 0 && <span className="caption">Salen al azar: {fmtInt(runSize)} de {fmtInt(scoped.length)} preguntas.</span>}
          {lastHere && <span className="caption">La última vez aquí: {Math.round(lastHere.percent)} % · {new Date(lastHere.at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}</span>}
          {pendingKeys.length > 0 && <span className="caption">{pendingKeys.length} {pendingKeys.length === 1 ? "pregunta fallada espera" : "preguntas falladas esperan"} repechaje.</span>}
        </div>
        <div className="tip card">
          <Mascot size={56} pose={ins.weakest && scope === ins.weakest.name ? "happy" : "normal"} />
          <p>{ins.weakest && scope !== ins.weakest.name ? `Tu área con menos aciertos es ${ins.weakest.name} (${ins.weakest.pct} %). Un rato ahí sube tu puntaje rápido.` : "Practica unos minutos cada día para mantener tu racha."}</p>
        </div>
        {ins.weakest && scope !== ins.weakest.name && exam.sections.some((x) => x.name === ins.weakest.name) && (
          <button type="button" className="secondary" onClick={() => setScope(ins.weakest.name)}>Practicar {ins.weakest.name}</button>
        )}
      </aside>
      </div>

      {!spent && <div className="sticky-cta">
        <button type="button" className="primary big" onClick={() => onStart(scope, mode, shown)}>
          Empezar · {fmtInt(runSize)} preguntas
        </button>
        <span className="caption">{hint}</span>
      </div>}
    </section>
  );
}
