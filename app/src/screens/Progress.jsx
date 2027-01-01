import ScreenHead, { AreaGlyph, PosterTabs } from "../components/ScreenHead.jsx";
import { useMemo } from "react";
import Empty from "../components/Empty.jsx";
import HomeRow from "../components/HomeRow.jsx";
import Saber11Report from "../components/Saber11Report.jsx";
import ScoreCard, { scoreSource } from "../components/ScoreCard.jsx";
import History from "./History.jsx";
import { ErrorNotebook, StudyPlan } from "./StudyTools.jsx";
import Album from "./Album.jsx";
import { fmtInt } from "../lib/brand.js";
import { causeSummary, loadNotes, notebook } from "../lib/errors.js";
import { loadHistory } from "../lib/local.js";
import { scoreSummary } from "../lib/simulacro.js";
import { examAccess } from "../lib/freeLimits.js";
import { loadGoal } from "../lib/goal.js";
import { MIN_AREA_ANSWERS, practiceInsights, studentSubjects, studentTasks } from "../lib/student.js";
import { areaShort } from "../lib/teaching.js";

const TABS = [{ id: "resumen", label: "Resumen" }, { id: "plan", label: "Plan" }, { id: "errores", label: "Errores" }, { id: "logros", label: "Álbum" }, { id: "historial", label: "Historial" }];
const NAME = { pruebas: "Por prueba", plan: "Tu semana", errores: "Errores", "errores/lista": "Uno por uno", logros: "Álbum", historial: "Historial" };

// Progreso: the score first, and each other thing on its own screen (`tab`). On a phone the first screen is the score
// and the list of the rest; each opens with its arrow back. On a computer the tabs are at the top, with the score and
// the tests side by side. "pruebas" and "errores/lista" are screens of a phone only: a computer has room for both halves.
// Always against the student's own past, never against classmates.
export default function Progress({ tab = "resumen", sims = null, onTab, assigned, classes, onPracticeArea, onNew, onOpen, exams = [], onStartSession, fetchExam, onPracticeKeys, onSimulacro, onMix, onGoal, plan = null, freePlan = false, reviewLeft = null, onPlus = null }) {
  const history = useMemo(() => loadHistory(), []);
  const ins = useMemo(() => practiceInsights(history), [history]);
  const tasks = useMemo(() => {
    if (!assigned) return [];
    const subjects = studentSubjects({ classes, assignments: assigned.assignments, attempts: assigned.attempts });
    return studentTasks({ subjects, assignments: assigned.assignments, attempts: assigned.attempts });
  }, [assigned, classes]);
  const score = useMemo(() => scoreSummary(history), [history]);
  const errors = useMemo(() => causeSummary(notebook(history, loadNotes())).pending, [history]);
  const goal = useMemo(() => loadGoal(), []);
  const home = tab === "resumen" || tab === "pruebas";
  const section = home ? "resumen" : tab.split("/")[0];
  // One error has its question's id in the address: "errores/ver/S11-A_1ra|32".
  const error = tab.startsWith("errores/ver/") ? tab.slice(12) : null;
  const [back, backLabel] = tab === "errores/lista" ? ["errores", "Volver a Errores"] : ["resumen", "Volver a Progreso"];

  if (tab === "reporte" && score.latest) return (
    <section className="progress-screen">
      <ScreenHead plain title="Tu reporte" onBack={() => onTab("resumen")} backLabel="Volver a Progreso" />
      <div className="card pg-report">
        <p className="caption">{scoreSource(score.latest)}</p>
        <Saber11Report sim={score.latest} />
        <p className="caption">Los pesos, niveles y percentiles son los oficiales; la dificultad de las preguntas y la clave son estimadas. Orienta, no es el puntaje oficial.</p>
      </div>
    </section>
  );
  return (
    <section className={`progress-screen pg-at-${tab.replace("/", "-")}`}>
      <ScreenHead plain title={error ? "Tu error" : "Progreso"} {...(error && { onBack: () => onTab("errores/lista"), backLabel: "Volver a la lista" })} inner={NAME[tab] ? { title: NAME[tab], onBack: () => onTab(back), backLabel } : null}>
        {!error && <PosterTabs label="Secciones de progreso" value={section} onChange={onTab} tabs={TABS} />}
      </ScreenHead>
      {section === "logros" && <Album history={history} tasks={tasks} onPracticeArea={onPracticeArea} onNew={onNew} />}
      {section === "historial" && <><Evolution score={score} history={history} target={goal.target} /><History embedded onNew={onNew} onOpen={onOpen} /></>}
      {section === "errores" && <ErrorNotebook list={tab === "errores/lista"} onList={() => onTab("errores/lista")} open={error} onOpen={(id) => onTab(`errores/ver/${id}`)} fetchExam={fetchExam} onPracticeKeys={onPracticeKeys} reviewLeft={reviewLeft} onPlus={onPlus} />}
      {section === "plan" && <StudyPlan plan={plan} todayOnly={freePlan} canExam={examAccess(sims) !== "locked"} onPlus={onPlus} onPracticeArea={onPracticeArea} onSimulacro={onSimulacro} onMix={onMix} onErrors={() => onTab("errores")} onGoal={onGoal} />}
      {home && (
        <div className="pg-home">
          <ScoreCard summary={score} target={goal.target} exams={exams} onStartSession={onStartSession} sims={sims} onPlus={onPlus} onReport={() => onTab("reporte")} />
          <Tests ins={ins} onPracticeArea={onPracticeArea} onNew={onNew} />
          <ul className="card pg-doors">
            <HomeRow icon="chart" color="#8AB4FF" title="Por prueba" sub={ins.weakest ? `Te conviene ${areaShort(ins.weakest.name)}: ${ins.weakest.pct} % bien` : "Tus aciertos en cada una"} onClick={() => onTab("pruebas")} />
            <HomeRow icon="repeat" color="#FF8FBF" title="Errores" sub={errors ? `${fmtInt(errors)} por recuperar` : "Las que falles quedan aquí"} onClick={() => onTab("errores")} />
            <HomeRow icon="pencil" color="#FFB547" title="Tu semana" sub="Qué practicar cada día" onClick={() => onTab("plan")} />
            <HomeRow icon="trophy" color="#FFD84D" title="Álbum" sub="Láminas que ganas practicando" onClick={() => onTab("logros")} />
            <HomeRow icon="clock" color="#C79BFF" title="Historial" sub={ins.sessions === 1 ? "1 intento" : `${fmtInt(ins.sessions)} intentos`} onClick={() => onTab("historial")} />
          </ul>
        </div>
      )}
    </section>
  );
}

// Right answers in each test, the one that needs work first. The whole line starts a practice of it.
function Tests({ ins, onPracticeArea, onNew }) {
  if (ins.sessions === 0) return <div className="card pg-tests none"><Empty title="Tus aciertos por prueba" action="Practicar" onAction={onNew}>Salen con tu primera práctica.</Empty></div>;
  const waiting = ins.areas.some((a) => !a.enough);
  return (
    <section className="card pg-tests" aria-labelledby="pg-tests">
      <h2 id="pg-tests">Por prueba</h2>
      <p>Toca una para practicarla.{waiting ? ` El porcentaje sale con ${MIN_AREA_ANSWERS} preguntas nuevas.` : ""}</p>
      <ul>
        {[...ins.areas].sort((a, b) => b.enough - a.enough).map((a) => (
          <li key={a.name}>
            <button type="button" className={a.enough ? undefined : "wait"} style={{ "--c": a.color, "--p": `${a.enough ? a.pct : Math.min(100, (100 * a.answered) / MIN_AREA_ANSWERS)}%` }} onClick={() => onPracticeArea(a.name)}>
              <AreaGlyph area={a.name} />
              <span><strong>{areaShort(a.name)}</strong>{a.name === ins.weakest?.name ? <small>Te conviene esta</small> : a.enough && a.trend ? <small>{a.trend > 0 ? `▲ Subes ${a.trend}` : `▼ Bajas ${-a.trend}`}</small> : null}</span>
              <b>{a.enough ? `${a.pct} %` : `${a.answered} de ${MIN_AREA_ANSWERS}`}</b>
            </button>
          </li>
        ))}
      </ul>
      <p className="pg-facts"><span><b>{fmtInt(ins.answered)}</b> {ins.answered === 1 ? "pregunta" : "preguntas"}</span>{ins.pct != null && <span title="Solo preguntas nuevas para ti: repetir no lo sube"><b>{ins.pct} %</b> bien a la primera</span>}{ins.secPerQuestion ? <span title="El día del examen hay unos 2 min por pregunta"><b>{ins.secPerQuestion} s</b> por pregunta</span> : null}</p>
    </section>
  );
}

// How it is going, above the attempts: complete simulacros from 0 to 500 once there are two; before that, the share of
// right answers of each attempt once there are three.
function Evolution({ score, history, target }) {
  const full = score.trend.slice(-12);
  const rows = full.length > 1 ? full.map((r) => ({ v: r.global, name: r.code }))
    : [...history].filter((h) => h.keyed !== false).sort((a, b) => a.at - b.at).slice(-20).map((r) => ({ v: Math.round(r.percent), name: r.title }));
  if (rows.length < (full.length > 1 ? 2 : 3)) return null;
  const points = full.length > 1;
  const goal = points ? target : null;
  // Simulacros are zoomed to the scores and the goal (never past 0-500), so a few points of change are visible.
  const vals = [...rows.map((r) => r.v), ...(goal ? [goal] : [])];
  const lo = points ? Math.max(0, Math.floor((Math.min(...vals) - 20) / 50) * 50) : 0;
  const hi = points ? Math.min(500, Math.ceil((Math.max(...vals) + 20) / 50) * 50) : 100;
  const y = (v) => 100 * (1 - (v - lo) / (hi - lo));
  const x = (i) => (100 * i) / (rows.length - 1);
  const last = rows[rows.length - 1].v, move = last - rows[0].v, unit = points ? "" : " %";
  return (
    <section className="card pg-evo" aria-labelledby="pg-evo">
      <h2 id="pg-evo">{move > 0 ? `Subiste ${move} puntos` : move < 0 ? `Bajaste ${-move} puntos` : "Vas igual"}</h2>
      <p>{points ? "Tus simulacros completos, de 0 a 500" : `Aciertos en tus últimos ${rows.length} intentos`}</p>
      <div className="pg-plot" role="img" aria-label={`${points ? "Puntaje estimado de cada simulacro completo" : "Porcentaje de aciertos de cada intento"}: ${rows.map((r) => `${r.v}${unit}`).join(", ")}${goal ? `. Meta: ${goal}` : ""}`}>
        <div aria-hidden="true">
          <span className="ax" style={{ top: 0 }}>{hi}{unit}</span><span className="ax" style={{ top: "100%" }}>{lo}{unit}</span>
          {goal && <span className="goal" style={{ top: `${y(goal)}%` }}><em>Meta {goal}</em></span>}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points={rows.map((r, i) => `${x(i)},${y(r.v)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg>
          {rows.map((r, i) => <i key={i} style={{ left: `${x(i)}%`, top: `${y(r.v)}%` }} title={`${r.name}: ${r.v}${unit}`}>{i === rows.length - 1 && <b>{r.v}{unit}</b>}</i>)}
        </div>
      </div>
    </section>
  );
}
