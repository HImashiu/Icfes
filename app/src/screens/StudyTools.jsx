import { AreaGlyph } from "../components/ScreenHead.jsx";
import Empty from "../components/Empty.jsx";
import { useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import PlusSlab from "../components/PlusSlab.jsx";
import QuestionView from "../components/QuestionView.jsx";
import { areaColor } from "../lib/brand.js";
import { areaShort } from "../lib/teaching.js";
import { CAUSES, causeLabel, causeSummary, filterNotebook, loadNotes, notebook, practiceGroups, saveNote, EMPTY_FILTER } from "../lib/errors.js";
import { explanationOf } from "../lib/lesson.js";
import { plainText } from "../lib/render.js";
import { loadHistory } from "../lib/local.js";
import { FREE_REVIEWS, nextDay } from "../lib/freeLimits.js";
import Countdown from "../components/Countdown.jsx";
import { bookletCode, sessionOf } from "../lib/booklets.js";
import { daysUntil, loadGoal } from "../lib/goal.js";
import { practiceInsights } from "../lib/student.js";
import { weekPlan } from "../lib/studyPlan.js";
import { rutaOf } from "../lib/ruta.js";
import "./study.css";

const ago = (t) => {
  const d = Math.floor((Date.now() - t) / 864e5);
  return d <= 0 ? "hoy" : d === 1 ? "ayer" : `hace ${d} días`;
};
const OTHER = "Otras preguntas";
const AREA_ORDER = ["Lectura crítica", "Matemáticas", "Sociales y ciudadanas", "Ciencias naturales", "Inglés"];
// Past exams (ICFES-2014, ICFES-2020-2A…) have no session in their slug: no «Sesión null».
const bookName = (slug) => { const n = sessionOf(slug); return `Cuadernillo ${bookletCode(slug)}${n ? ` · Sesión ${n}` : ""}`; };

// A question whose booklet cannot be read has no text: its number, taken from its key.
const numberOf = (e) => e.number ?? (String(e.key).match(/\d+/)?.[0] || "");
const stemOf = (q) => (q ? plainText(q.stem_md || q.stimulus_md || "").replace(/\[\[[^\]]*\]\]/g, " ").replace(/\*\*|__/g, "").replace(/\s+/g, " ").replace(/([¿¡]) /g, "$1").trim() : "");
const PAGE = 8;

// One missed question: what was marked, the question as in the exam, and why it was missed. The answer stays hidden
// until it is asked for, so trying again is worth something.
function OneError({ e, q, bundle, onTag, onRetry, onNext }) {
  const [seen, setSeen] = useState(false);
  const [noting, setNoting] = useState(false);
  const right = bundle?.key?.get(e.key) ?? null;
  const why = q && explanationOf(bundle?.enrich?.[String(q.number)]);
  const actions = (
    <div className="er-side">
      {seen && why && <div className="card er-why"><strong>Por qué</strong><p>{why.text}</p></div>}
      <div className="er-go">
        <button type="button" className="primary big" onClick={onRetry}>Intentarla otra vez</button>
        {!seen && (right || why) && <button type="button" className="secondary" onClick={() => setSeen(true)}>Ver la respuesta</button>}
      </div>
      <fieldset className="er-cause">
        <legend>¿Por qué la fallaste?</legend>
        <div className="chips-row">
          {CAUSES.map((c) => <button key={c.id} type="button" aria-pressed={e.cause === c.id} className={e.cause === c.id ? "chip on" : "chip"} onClick={() => onTag({ cause: e.cause === c.id ? "" : c.id })}>{c.label}</button>)}
        </div>
        {noting || e.note ? (
          <label className="field"><span className="label">Tu nota</span>
            <textarea rows={2} maxLength={400} defaultValue={e.note} placeholder="Ej.: confundí porcentaje con proporción" onBlur={(ev) => onTag({ note: ev.target.value.trim() })} /></label>
        ) : <button type="button" className="link" onClick={() => setNoting(true)}>Escribir una nota</button>}
      </fieldset>
      {onNext && <button type="button" className="secondary er-next" onClick={onNext}>Siguiente error <Icon name="right" size={16} strokeWidth={3} /></button>}
    </div>
  );
  return (
    <article className="er-one" aria-label={`Pregunta ${numberOf(e)}`}>
      <p className="er-say">{e.recovered ? <><b>Ya la recuperaste.</b> La acertaste {ago(e.recoveredAt)}.</> : e.chosen ? <><b>Marcaste la {e.chosen}</b> y no era.</> : <b>La dejaste en blanco.</b>}{e.times > 1 && ` La has fallado ${e.times} veces.`}</p>
      <div className="er-q"><QuestionView question={q} answer={e.chosen} graded={seen && Boolean(right)} review={seen ? { correctLetter: right } : undefined} figures={bundle.figures} examLabel={bundle.exam.title} report={false} footer={actions} /></div>
    </article>
  );
}

// Cuaderno de errores: cada pregunta fallada, con por qué crees que la fallaste, una nota tuya y la explicación, y
// rondas para practicar las pendientes. Solo lo ves tú.
// On a phone it is three screens: the numbers and the rounds, the questions (`list`, onList) and one of them (`open`,
// its id; onOpen). A computer has the first two together.
// `reviewLeft`: how many the free plan can still review today; null with Plus.
export function ErrorNotebook({ fetchExam, onPracticeKeys, reviewLeft = null, onPlus = null, list = false, onList = null, open = null, onOpen = null }) {
  const round = (n) => Math.min(20, n, reviewLeft || 20);
  const [notes, setNotes] = useState(() => loadNotes());
  const entries = useMemo(() => notebook(loadHistory(), notes), [notes]);
  const [f, setF] = useState(EMPTY_FILTER);
  const [bundles, setBundles] = useState({});
  const [many, setMany] = useState(PAGE);
  const slugs = useMemo(() => [...new Set(entries.map((e) => e.slug))], [entries]);
  // The booklets are read once, to name each question's area and to show it with the student's answer.
  useEffect(() => {
    if (!fetchExam) return;
    for (const s of slugs) if (!(s in bundles)) fetchExam(s).then((b) => setBundles((x) => ({ ...x, [s]: b })), () => setBundles((x) => ({ ...x, [s]: null })));
  }, [slugs]); // eslint-disable-line react-hooks/exhaustive-deps
  const qOf = (e) => bundles[e.slug]?.exam.questions.find((q) => q.key === e.key) ?? null;
  const full = useMemo(() => entries.map((e) => ({ ...e, area: e.area ?? qOf(e)?.section ?? null, number: qOf(e)?.number ?? e.number })), [entries, bundles]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = causeSummary(full);
  const groups = practiceGroups(filterNotebook(full, { ...f, state: "pending" }));
  const filter = (patch) => { setF((x) => ({ ...x, ...patch })); setMany(PAGE); };
  // Booklets that are closed this month cannot be read: those questions are one line at the end, not rows with no text.
  const reading = slugs.some((s) => !(s in bundles)) && Boolean(fetchExam);
  const shown = filterNotebook(full, f);
  const rows = shown.filter(qOf);
  const closed = reading ? 0 : shown.length - rows.length;
  const areas = AREA_ORDER.map((a) => [a, filterNotebook(full, { ...f, area: a }).filter(qOf).length]).filter(([, n]) => n > 0);
  const one = open ? full.find((e) => e.id === open && qOf(e)) : null;
  const next = rows[rows.findIndex((e) => e.id === open) + 1] ?? null;

  if (entries.length === 0) {
    return (
      <div className="card sh-allclear">
        <Mascot size={72} pose="happy" />
        <div><strong>Tu cuaderno de errores está vacío</strong><span className="caption">Cada pregunta que falles en una práctica aparece aquí, para que anotes por qué y la recuperes después.</span></div>
      </div>
    );
  }
  if (one) return <OneError key={one.id} e={one} q={qOf(one)} bundle={bundles[one.slug]} onTag={(patch) => setNotes(saveNote(one.id, patch))} onNext={next && (() => onOpen?.(next.id))}
    onRetry={() => onPracticeKeys?.(one.slug, [one.key], { label: "Errores por recuperar", review: true })} />;
  return (
    <div className={list || open ? "sy-wrap sy-book in-list" : "sy-wrap sy-book"}>
      <aside className="sy-side">
      <div className="card sy-summary">
        <div className="sy-kpis">
          <span><b className="bad-text">{sum.pending}</b><span className="caption">por recuperar</span></span>
          <span><b className="ok-text">{sum.recovered}</b><span className="caption">recuperadas</span></span>
          <span><b>{sum.untagged}</b><span className="caption">sin clasificar</span></span>
        </div>
        {sum.counts.length > 0 && (
          <div className="sy-causes" aria-label="Por qué fallas">
            {sum.counts.map((c) => (
              <button key={c.id} type="button" className={f.cause === c.id ? "sy-cause on" : "sy-cause"} onClick={() => { filter({ cause: f.cause === c.id ? "" : c.id }); onList?.(); }}>
                <span>{c.label}</span><span className="td-track"><span style={{ width: `${(c.n / Math.max(1, sum.pending)) * 100}%` }} /></span><b>{c.n}</b>
              </button>
            ))}
          </div>
        )}
        {sum.main ? <p className="sy-tip"><Icon name="bolt" size={16} /><span><b>Tu error más común: {sum.main.label.toLowerCase()}.</b> {sum.main.tip}</span></p>
          : <p className="caption">Abre cada error y marca por qué crees que lo fallaste: así el cuaderno te dice qué cambiar.</p>}
      </div>

      {groups.length > 0 && (
        <div className="sy-groups">
          {groups.map((g) => (
            <button key={g.slug} type="button" className="card sy-group" onClick={() => onPracticeKeys?.(g.slug, g.keys.slice(0, 20), { label: "Errores por recuperar", review: true })}>
              <b className="sy-n" aria-hidden="true">{g.keys.length}</b>
              <span><b>{bookName(g.slug)}</b><span className="caption">Recuperar {round(g.keys.length)} {round(g.keys.length) === 1 ? "error" : "errores"}{round(g.keys.length) < g.keys.length ? ", los que más fallas" : ""}</span></span>
              <Icon name="right" />
            </button>
          ))}
        </div>
      )}
      {reviewLeft != null && groups.length > 0 && <PlusSlab title="Con Plus los repasas todos" text={reviewLeft ? `Gratis son ${FREE_REVIEWS} al día: hoy te quedan ${reviewLeft}` : <>Hoy ya hiciste tus {FREE_REVIEWS}. Se abren otros en <Countdown to={nextDay()} /></>} onClick={onPlus} />}
      {onList && <button type="button" className="secondary sy-tolist" onClick={onList}>Ver los errores uno por uno</button>}
      </aside>
      <div className="sy-mainlist">
        <div className="er-list">
          {(sum.recovered > 0 || areas.length > 1 || f.cause) && (
            <div className="sy-filters">
              {sum.recovered > 0 && (
                <div className="segmented small" role="radiogroup" aria-label="Estado">
                  {[["pending", "Por recuperar", sum.pending], ["recovered", "Recuperadas", sum.recovered]].map(([id, l, n]) => (
                    <button key={id} type="button" role="radio" aria-checked={f.state === id} className={f.state === id ? "seg active" : "seg"} onClick={() => filter({ state: id })}>{l} <span className="seg-n">{n}</span></button>
                  ))}
                </div>
              )}
              {areas.length > 1 && (
                <div className="chips-row" role="group" aria-label="Prueba">
                  {areas.map(([a]) => <button key={a} type="button" aria-pressed={f.area === a} className={f.area === a ? "chip on" : "chip"} onClick={() => filter({ area: f.area === a ? "" : a })}>{areaShort(a)}</button>)}
                </div>
              )}
              {f.cause && <button type="button" className="chip on" onClick={() => filter({ cause: "" })}>{causeLabel(f.cause)} ✕</button>}
            </div>
          )}
          {reading && rows.length === 0 && <p className="caption" role="status">Buscando tus preguntas…</p>}
          {!reading && shown.length === 0 && <Empty small pose="happy" title="Nada con estos filtros" action="Quitar filtros" onAction={() => filter(EMPTY_FILTER)} />}
          {rows.length > 0 && (
            <ul className="card er-rows">
              {rows.slice(0, many).map((e) => {
                const facts = [areaShort(e.area ?? OTHER), e.cause && causeLabel(e.cause), e.times > 1 && `fallada ${e.times} veces`].filter(Boolean);
                return (
                  <li key={e.id} style={{ "--c": e.area ? areaColor(e.area) : "#DCE5D6" }}>
                    <button type="button" onClick={() => onOpen?.(e.id)}>
                      <span className="er-letter"><span aria-hidden="true">{e.recovered ? "✓" : e.chosen ?? "–"}</span><span className="sr-only">{e.recovered ? "Recuperada." : e.chosen ? `Marcaste la ${e.chosen}.` : "En blanco."}</span></span>
                      <span className="er-text"><strong>{stemOf(qOf(e)) || `Pregunta ${numberOf(e)}`}</strong><span>{facts.join(" · ")}</span></span>
                      <Icon name="right" size={18} strokeWidth={3} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {rows.length > many && <button type="button" className="secondary er-more" onClick={() => setMany(many + 20)}>Ver más <span className="caption">quedan {rows.length - many}</span></button>}
          {closed > 0 && <p className="er-closed">{rows.length ? `Otras ${closed}` : `Tus ${closed}`} no se pueden ver ahora: su cuadernillo no está abierto este mes o no hay internet.</p>}
        </div>
      </div>
    </div>
  );
}

// Mi plan de la semana: cada día con qué practicar según la fecha del examen, la meta diaria y las áreas más
// débiles; se marca solo cuando practicas eso ese día.
// Ruta 300+ (lib/ruta.js): the twelve weeks, filled by practising.
function RutaBoard({ plan, history }) {
  const r = rutaOf(plan, history);
  if (!r) return null;
  const w = r.weeks[r.week - 1];
  return (
    <section className="card rt" aria-label={`Ruta ${r.target}`}>
      <div className="rt-head">
        <div><span className="label">Ruta {r.target}</span><strong className="sy-big">Semana {r.week} de {r.weeks.length}</strong></div>
        <p><b>{r.stage.name}.</b> {r.stage.help}</p>
      </div>
      <ol className="rt-weeks">
        {r.weeks.map((x) => <li key={x.n} className={x.state} aria-current={x.n === r.week ? "step" : undefined}><i style={{ height: `${Math.min(x.done / r.each, 1) * 100}%` }} /><b aria-hidden="true">{x.state === "full" ? "✓" : x.n}</b><span className="sr-only">Semana {x.n}: {x.done} de {r.each} preguntas</span></li>)}
      </ol>
      <p className="rt-now">{r.left ? <><b>{r.left} preguntas</b> para completar esta semana. Llevas {w.done} de {r.each}.</> : <><b>Semana completa.</b> Hiciste {w.done} preguntas.</>}</p>
      <a className="rt-link" href="#planes">Mira cómo va tu garantía</a>
    </section>
  );
}

// `todayOnly`: the free plan sees what to do today; the other days open with Plus.
export function StudyPlan({ plan: bought = null, todayOnly = false, onPlus = null, canExam = true, onPracticeArea, onSimulacro, onMix, onErrors, onGoal }) {
  const history = useMemo(() => loadHistory(), []);
  const goal = useMemo(() => loadGoal(), []);
  const ins = useMemo(() => practiceInsights(history), [history]);
  const pendingErrors = useMemo(() => causeSummary(notebook(history, loadNotes())).pending, [history]);
  const left = daysUntil(goal.examDate);
  const weekly = rutaOf(bought, [])?.each ?? null;
  const plan = useMemo(() => weekPlan({ goal, insights: ins, history, pendingErrors, daysLeft: left, weekly, exams: canExam }), [goal, ins, history, pendingErrors, left, weekly, canExam]);
  const act = (d) => (d.kind === "area" ? onPracticeArea?.(d.area) : d.kind === "simulacro" ? onSimulacro?.() : d.kind === "mix" ? onMix?.() : d.kind === "errors" ? onErrors?.() : null);
  const DAYN = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  return (
    <div className="sy-wrap">
      <RutaBoard plan={bought} history={history} />
      <div className="card sy-summary sy-planhead">
        <span className="label">{plan.label}</span>
        <strong className="sy-big">{left == null ? "Sin fecha de examen" : left <= 0 ? "¡Es hoy!" : `Faltan ${left} días`}</strong>
        <span className="caption">{plan.help}</span>
        <div className="progress thin" role="img" aria-label={`${plan.done} de ${plan.due} días cumplidos`}><span style={{ width: `${plan.due ? (plan.done / plan.due) * 100 : 0}%` }} /></div>
        <span className="caption">{plan.due ? `Llevas ${plan.done} de ${plan.due} días cumplidos esta semana` : "La semana empieza hoy"} · unas {plan.perDay} preguntas al día según {weekly ? "tu ruta" : "tu meta de XP"}.</span>
        {(left == null || !goal.examDate) && <button type="button" className="secondary" onClick={onGoal}>Poner la fecha de mi examen</button>}
      </div>
      {todayOnly && <PlusSlab title="Tu semana completa es de Plus" text="Mira qué practicar cada día y organízate. Gratis ves el día de hoy" onClick={onPlus} />}
      <ol className="sy-days">
        {plan.days.map((d, i) => todayOnly && !d.today ? (
          <li key={d.date} className="card sy-day locked">
            <span className="sy-check" aria-hidden="true"><Icon name="lock" size={18} strokeWidth={2.6} /></span>
            <span className="sy-main"><b>{DAYN[i]}</b><span className="caption">{d.done && d.kind !== "rest" ? "Practicaste" : "Con Plus"}</span></span>
          </li>
        ) : (
          <li key={d.date} className={`card sy-day${d.today ? " today" : ""}${d.done && d.kind !== "rest" ? " done" : ""}${d.past && !d.done ? " missed" : ""}${d.kind === "rest" ? " rest" : ""}`} style={{ "--c": d.area ? areaColor(d.area) : d.kind === "simulacro" ? "#C8F04A" : d.kind === "errors" ? "#FF8FBF" : "#F6F3EA" }}>
            {d.area && <AreaGlyph area={d.area} />}
            <span className="sy-check" aria-hidden="true">{d.kind === "rest" ? "☾" : d.done ? "✓" : d.today ? "●" : ""}</span>
            <span className="sy-main">
              <b>{DAYN[i]}{d.today ? " · hoy" : ""}</b>
              <span className="caption">{d.area && <span className="dot" style={{ background: areaColor(d.area) }} />}{d.label}{d.questions ? ` · ${d.questions} preguntas · ~${d.minutes} min` : d.kind === "simulacro" ? " · unas 4 h 30 min" : ""}</span>
            </span>
            {d.kind !== "rest" && !d.done && d.today && <button type="button" className="primary" onClick={() => act(d)}>Empezar</button>}
            {d.kind !== "rest" && !d.done && d.past && <span className="caption">Pendiente</span>}
          </li>
        ))}
      </ol>
      <p className="caption">El plan cambia cada semana con tus resultados: el área que más te cuesta aparece más días.</p>
    </div>
  );
}
