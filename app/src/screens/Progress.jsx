import ScreenHead, { AreaGlyph, PosterTabs, studentFacts } from "../components/ScreenHead.jsx";
import { useMemo } from "react";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import History from "./History.jsx";
import { ErrorNotebook, StudyPlan } from "./StudyTools.jsx";
import { fmtInt } from "../lib/brand.js";
import { loadHistory } from "../lib/local.js";
import Album from "./Album.jsx";
import { scoreSummary } from "../lib/simulacro.js";
import { loadGoal } from "../lib/goal.js";
import ScoreCard from "../components/ScoreCard.jsx";
import { MIN_AREA_ANSWERS, practiceInsights, studentSubjects, studentTasks } from "../lib/student.js";
import { areaShort, contextColor } from "../lib/teaching.js";

const ago = (t) => {
  const d = Math.floor((Date.now() - t) / 864e5);
  return d <= 0 ? "hoy" : d === 1 ? "ayer" : `hace ${d} días`;
};
const TABS = [{ id: "resumen", label: "Resumen" }, { id: "plan", label: "Plan" }, { id: "errores", label: "Errores" }, { id: "logros", label: "Álbum" }, { id: "historial", label: "Historial" }];

const TONE_OF = { resumen: "menta", plan: "cielo", errores: "fucsia", logros: "sol", historial: "lila" };
const MARK_OF = { resumen: "%", plan: "7", errores: "¿?", logros: "33", historial: "123" };
const SUB_OF = { resumen: "Te comparas contigo, nunca con tus compañeros.", plan: "Qué practicar cada día, según tu fecha.", errores: "Los que fallaste, para que no vuelvan.", logros: "Láminas que te ganas practicando.", historial: "Todo lo que has hecho aquí." };

// Progreso: the student's own analysis (by area, over time, pace), their album of láminas and every finished attempt.
// Always against the student's own past, never against classmates.
export default function Progress({ tab = "resumen", onTab, assigned, classes, onPracticeArea, onNew, onOpen, exams = [], onStartSession, fetchExam, onPracticeKeys, onSimulacro, onMix, onGoal, plan = null }) {
  const history = useMemo(() => loadHistory(), []);
  const ins = useMemo(() => practiceInsights(history), [history]);
  const tasks = useMemo(() => {
    if (!assigned) return [];
    const subjects = studentSubjects({ classes, assignments: assigned.assignments, attempts: assigned.attempts });
    return studentTasks({ subjects, assignments: assigned.assignments, attempts: assigned.attempts });
  }, [assigned, classes]);
  const score = useMemo(() => scoreSummary(history), [history]);
  const goal = useMemo(() => loadGoal(), []);

  return (
    <section className="progress-screen">
      <ScreenHead title="Progreso" pre="mi" tone={TONE_OF[tab] ?? "menta"} happy={tab === "logros"} sub={SUB_OF[tab]} mark={MARK_OF[tab]} facts={studentFacts("days", "streak", "today")}>
        <PosterTabs label="Secciones de progreso" value={tab} onChange={onTab} tabs={TABS} />
      </ScreenHead>
      {tab === "logros" && <Album history={history} tasks={tasks} onPracticeArea={onPracticeArea} onNew={onNew} />}
      {tab === "historial" && <History embedded onNew={onNew} onOpen={onOpen} />}
      {tab === "errores" && <ErrorNotebook fetchExam={fetchExam} onPracticeKeys={onPracticeKeys} />}
      {tab === "plan" && <StudyPlan plan={plan} onPracticeArea={onPracticeArea} onSimulacro={onSimulacro} onMix={onMix} onErrors={() => onTab("errores")} onGoal={onGoal} />}
      {tab === "resumen" && (
        <>
          <ScoreCard summary={score} target={goal.target} exams={exams} onStartSession={onStartSession} />
          {score.trend.length > 1 && <ScoreTrend summary={score} target={goal.target} />}
          <Summary ins={ins} history={history} onPracticeArea={onPracticeArea} onNew={onNew} />
        </>
      )}
    </section>
  );
}

function Summary({ ins, history, onPracticeArea, onNew }) {
  if (ins.sessions === 0) {
    return (
      <div className="card sh-allclear">
        <Mascot size={72} pose="thinking" />
        <div><strong>Tu análisis aparece con tu primer simulacro</strong><span className="caption">Verás tus aciertos por área, cómo vas cambiando y en qué te demoras más.</span></div>
        <button type="button" className="primary" onClick={onNew}>Practicar</button>
      </div>
    );
  }
  // Every attempt, oldest to newest, as a dot at its percent; the line joins them.
  const rows = [...history].filter((h) => h.keyed !== false).sort((a, b) => a.at - b.at).slice(-20);
  const w = 600, h = 160, pad = 8;
  const x = (i) => pad + (rows.length > 1 ? (i * (w - 2 * pad)) / (rows.length - 1) : (w - 2 * pad) / 2);
  const y = (p) => pad + (1 - p / 100) * (h - 2 * pad);
  const main = (r) => [...(r.perArea ?? [])].sort((a, b) => b.answered - a.answered)[0]?.name;
  return (
    <div className="sh-grid">
      <div className="sh-col">
        <div className="pg-kpis">
          <span className="card"><b>{fmtInt(ins.answered)}</b><span className="caption">preguntas</span></span>
          <span className="card" title="Solo preguntas nuevas para ti: repetir no lo sube"><b>{ins.pct == null ? "—" : `${ins.pct} %`}</b><span className="caption">{ins.pct == null ? "aciertos: faltan datos" : "aciertos en primer intento"}</span></span>
          <span className="card"><b className="flame-text">{ins.streak}</b><span className="caption">días de racha</span></span>
          <span className="card"><b>{ins.secPerQuestion ? `${ins.secPerQuestion} s` : "—"}</b><span className="caption">por pregunta</span></span>
        </div>

        <div className="card sh-card">
          <div className="section-head"><span className="label">Tu evolución</span><span className="caption">últimos {rows.length} intentos</span></div>
          {/* The SVG stretches to the card's width (preserveAspectRatio none), so the points are drawn
              as HTML dots on top of it: they stay round at every width. */}
          <div className="pg-line" role="img" aria-label="Porcentaje de aciertos en cada intento">
            <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
              {[25, 50, 75].map((p) => <line key={p} x1="0" x2={w} y1={y(p)} y2={y(p)} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
              <polyline points={rows.map((r, i) => `${x(i)},${y(r.percent)}`).join(" ")} fill="none" stroke="var(--text-2)" strokeWidth="2" strokeLinejoin="round" opacity="0.6" vectorEffect="non-scaling-stroke" />
            </svg>
            {rows.map((r, i) => <span key={r.id} className="pg-dot" style={{ left: `${(100 * x(i)) / w}%`, top: `${(100 * y(r.percent)) / h}%`, background: contextColor(main(r)) }} title={`${r.title}: ${Math.round(r.percent)} %`} />)}
          </div>
          <div className="pg-legend">{ins.areas.map((a) => <span key={a.name}><span className="dot" style={{ background: a.color }} /> {areaShort(a.name)}</span>)}</div>
        </div>

        <div className="card sp-card">
          <div className="section-head"><span className="label">Análisis por área</span><span className="caption">Solo primer intento{ins.areas.some((a) => !a.enough) ? ` · con ${MIN_AREA_ANSWERS} preguntas nuevas aparece tu porcentaje` : " · toca un área para practicarla"}</span></div>
          <div className="sp-table" role="table" aria-label="Análisis por área">
            <div className="sp-row head" role="row"><span role="columnheader">Área</span><span role="columnheader">Aciertos</span><span role="columnheader">Cambio</span><span role="columnheader">Últimos</span><span role="columnheader">Practicaste</span></div>
            {[...ins.areas].reverse().map((a) => (
              <button key={a.name} type="button" className={a.enough ? "sp-row" : "sp-row wait"} style={{ "--c": a.color, "--p": `${a.enough ? a.pct : (100 * a.answered) / MIN_AREA_ANSWERS}%` }} role="row" onClick={() => onPracticeArea(a.name)}>
                <span role="cell" className="sp-name"><AreaGlyph area={a.name} />{areaShort(a.name)}</span>
                {a.enough
                  ? <span role="cell" className="sp-pct"><span className="td-track"><span style={{ width: `${a.pct}%`, background: a.color }} /></span><b>{a.pct} %</b></span>
                  : <span role="cell" className="sp-pct sp-wait" title={`Faltan datos: ${a.answered} de ${MIN_AREA_ANSWERS} preguntas nuevas`}><span className="td-track"><span style={{ width: `${(100 * a.answered) / MIN_AREA_ANSWERS}%` }} /></span><span className="caption">{a.answered}/{MIN_AREA_ANSWERS}</span></span>}
                <span role="cell" className={a.trend > 0 ? "sp-up" : a.trend < 0 ? "sp-down" : "caption"}>{a.trend == null || !a.enough ? "—" : `${a.trend > 0 ? "▲ +" : a.trend < 0 ? "▼ " : ""}${a.trend}`}</span>
                <span role="cell" className="td-spark sp-spark" aria-hidden="true">{a.series.map((v, i) => <span key={i} style={{ height: `${Math.max(8, v)}%`, background: a.color, opacity: i === a.series.length - 1 ? 1 : 0.45 }} />)}</span>
                <span role="cell" className="caption">{a.sessions} {a.sessions === 1 ? "vez" : "veces"} · {ago(a.last)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="sh-col">
        {ins.weakest && (
          <button type="button" className="card sp-insight" style={{ "--c": ins.weakest.color }} onClick={() => onPracticeArea(ins.weakest.name)}>
            <span className="label">Para reforzar</span>
            <strong>{areaShort(ins.weakest.name)} · {ins.weakest.pct} %</strong>
            <span className="caption">{ins.weakest.answered} preguntas respondidas. Practícala hoy <Icon name="right" size={12} strokeWidth={3} /></span>
          </button>
        )}
        {ins.strongest && (
          <div className="card sp-insight" style={{ "--c": ins.strongest.color }}>
            <span className="label">Tu punto fuerte</span>
            <strong>{areaShort(ins.strongest.name)} · {ins.strongest.pct} %</strong>
            <span className="caption">{ins.strongest.trend > 0 ? `Subiste ${ins.strongest.trend} puntos` : "Mantén el ritmo"}</span>
          </div>
        )}
        <div className="card sp-insight" style={{ "--c": "var(--accent)" }}>
          <span className="label">Tu ritmo</span>
          <strong>{ins.secPerQuestion ? `${ins.secPerQuestion} s por pregunta` : "Sin tiempos aún"}</strong>
          <span className="caption">El día del examen hay unos 2 min por pregunta</span>
        </div>
        <div className="card sh-card">
          <div className="section-head"><span className="label">XP por semana</span><span className="caption">esta semana</span></div>
          <div className="pg-week">{ins.week.map((v, i) => <span key={i} title={`${v} XP`}><i style={{ height: `${Math.min(100, (v / Math.max(100, ...ins.week)) * 100)}%` }} /><em>{"LMXJVSD"[i]}</em></span>)}</div>
        </div>
      </div>
    </div>
  );
}

// Every complete simulacro (Sesión 1 + Sesión 2) as a point on the 0-500 scale, with the student's goal as a line.
function ScoreTrend({ summary, target }) {
  const rows = summary.trend.slice(-12);
  // Zoomed to the scores and the goal (never past 0-500), so a few points of change are visible.
  const vals = [...rows.map((r) => r.global), ...(target ? [target] : [])];
  const lo = Math.max(0, Math.floor((Math.min(...vals) - 40) / 50) * 50);
  const hi = Math.min(500, Math.ceil((Math.max(...vals) + 40) / 50) * 50);
  const w = 600, h = 130, pad = 14;
  const x = (i) => pad + (rows.length > 1 ? (i * (w - 2 * pad)) / (rows.length - 1) : (w - 2 * pad) / 2);
  const y = (v) => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad);
  return (
    <div className="card sh-card">
      <div className="section-head"><span className="label">Tus simulacros completos</span><span className="caption">{rows.length} · de 0 a 500{target ? ` · meta ${target}` : ""}</span></div>
      <div className="pg-line" role="img" aria-label="Puntaje estimado de cada simulacro completo">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: (hi - lo) / 50 - 1 }, (_, k) => lo + 50 * (k + 1)).map((v) => <line key={v} x1="0" x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
          {target ? <line x1="0" x2={w} y1={y(target)} y2={y(target)} stroke="var(--flame)" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" /> : null}
          <polyline points={rows.map((r, i) => `${x(i)},${y(r.global)}`).join(" ")} fill="none" stroke="var(--accent-ink)" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {rows.map((r, i) => <span key={`${r.at}-${i}`} className="pg-dot" style={{ left: `${(100 * x(i)) / w}%`, top: `${(100 * y(r.global)) / h}%`, background: "var(--accent)" }} title={`${r.code}: ${r.global}`} />)}
      </div>
      <div className="pg-sims">
        {[...rows].reverse().slice(0, 4).map((r, i) => (
          <span key={`${r.at}-${i}`}><b>{r.global}</b><span className="caption">{r.code} · {new Date(r.at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}</span></span>
        ))}
      </div>
    </div>
  );
}
