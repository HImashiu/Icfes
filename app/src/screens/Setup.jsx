import ScreenHead, { AreaGlyph, PosterTabs } from "../components/ScreenHead.jsx";
import { useState } from "react";
import Bubbles from "../components/Bubbles.jsx";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import { questionsFor, timedSeconds } from "../lib/exam.js";
import { loadExamView, saveExamView } from "../lib/bookPages.js";
import { areaColor, fmtInt } from "../lib/brand.js";
import { loadOrder, moveArea, normalizeOrder, saveOrder } from "../lib/order.js";
import { loadHistory } from "../lib/local.js";
import { practiceInsights } from "../lib/student.js";
import { bookletCode, groupBooklets, sessionOf } from "../lib/booklets.js";
import { monthDay } from "../lib/monthSet.js";
import { DEFAULT_DAILY_QUESTIONS, PLUS_DAILY_QUESTIONS } from "../lib/practiceQuota.js";
import Countdown from "../components/Countdown.jsx";
import PlusSlab from "../components/PlusSlab.jsx";
import { PLUS_EXAMS, examAccess, nextDay } from "../lib/freeLimits.js";
import "./study.css";

// Practicar: two tabs (a few questions with the answer at once, or a timed exam), the tests to choose from, and beside
// them one ticket with how many, how long and the button. What few people change is folded.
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

export default function Setup({ exam, slug, onStart, exams, onPickExam, preset, pendingKeys = [], onRepechaje, onCustom, freePlan = false, reviewLeft = null, sims = null, quota = null, onInvite = null, onPlus = null, month = null }) {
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
  const access = full ? examAccess(sims, slug) : null;
  const shut = access === "locked";
  const examsLeft = examAccess(sims);
  const allowance = quota ? quota.remaining : DEFAULT_DAILY_QUESTIONS;
  const most = full ? scoped.length : Math.min(scoped.length, allowance);
  // A practice is a short thing by default; a timed exam is always whole.
  const sizes = mode === "practice" ? [5, 10, 20].filter((x) => x < most) : [];
  const [want, setWant] = useState(10);
  const runSize = sizes.length && want ? Math.min(want, most) : most;
  const spent = !full && runSize === 0;
  // The next size up, closed: what Plus would open of this same set.
  const more = sizes.length && freePlan && onPlus ? Math.min(scoped.length, PLUS_DAILY_QUESTIONS) : 0;
  const wholeName = mode === "timed" ? examsLeft === "half" ? "Medio simulacro" : "Examen completo" : "Todas las áreas";
  const minutes = (timedSeconds(scoped) / 60) * (scoped.length ? runSize / scoped.length : 1);
  const trimmed = !full && runSize < scoped.length;
  const ins = practiceInsights(loadHistory());
  const books = groupBooklets(exams ?? []);
  const code = bookletCode(slug);
  const book = books.find((b) => b.code === code);
  const sessions = book && book.sessions.length > 1 ? book.sessions : null;
  const mine = Object.fromEntries(ins.areas.filter((a) => a.enough).map((a) => [a.name, a]));
  const lastHere = ins.recent.find((h) => h.snapshot?.slug === slug && (h.snapshot?.scope ?? "all") === scope);
  const missed = pendingKeys.length;
  const errors = reviewLeft == null ? missed : Math.min(missed, reviewLeft); // the ones that can be reviewed now
  const timed = mode === "timed";

  const sessionPicker = sessions && (
    <div className="segmented su-sessions" role="radiogroup" aria-label="Sesión">
      {sessions.map((x) => (
        <button key={x.slug} type="button" role="radio" aria-checked={x.slug === slug} className={x.slug === slug ? "seg active" : "seg"} disabled={x.status === "proximamente"} onClick={() => onPickExam(x.slug)}>
          Sesión {x.n}
        </button>
      ))}
    </div>
  );
  const goErrors = errors > 0 && onRepechaje;

  return (
    <section className="setup">
      <ScreenHead title={full ? "Simulacro" : "Practicar"} pre={full ? "un" : "vamos a"} tone={scope === "all" ? "lima" : areaColor(scope)} mark={full ? "500" : "11"} happy
        sub={timed ? "Con tiempo y resultados al final, como el día del examen." : "Respondes y ves la corrección en el momento."}>
        <PosterTabs label="Modo" value={mode} onChange={setMode} tabs={[{ id: "practice", label: "Práctica" }, { id: "timed", label: "Simulacro" }]} />
      </ScreenHead>

      <div className="su-grid">
        <div className="su-col">
          {spent && (
            <div className="card su-spent">
              <Mascot size={64} pose="happy" />
              <div>
                <strong>{quota ? `¡Hiciste tus ${fmtInt(quota.limit)} preguntas de hoy!` : "¡Hiciste tus preguntas de hoy!"}</strong>
                <span className="caption">{quota?.later ? `Fue tu primer día. Desde mañana son ${fmtInt(quota.later)} cada día.` : null} {!quota?.pass && <>Se abren otras en <b><Countdown to={nextDay()} /></b>.</>} Mientras tanto, esto no gasta tu cupo:</span>
              </div>
              <div className="su-spent-go">
                {goErrors && <button type="button" className="primary" onClick={onRepechaje}>Repasar {fmtInt(errors)} {errors === 1 ? "error" : "errores"}</button>}
                {examsLeft !== "locked" && <button type="button" className={goErrors ? "secondary" : "primary"} onClick={() => { setMode("timed"); setScope("all"); }}>{examsLeft === "half" ? "Hacer mi medio simulacro" : "Hacer un simulacro"}</button>}
                {onInvite && !quota?.plus && <button type="button" className="secondary" onClick={onInvite}>Invitar amigos y ganar más</button>}
              </div>
              {onPlus && quota && !quota.plus && !quota.pass && <button type="button" className="su-plus" onClick={onPlus}><span><b>Con Plus son {fmtInt(PLUS_DAILY_QUESTIONS)} preguntas al día</b><span>En vez de {fmtInt(DEFAULT_DAILY_QUESTIONS)}. Mira los planes</span></span><Icon name="right" size={18} strokeWidth={3} /></button>}
            </div>
          )}

          <div className="su-tiles" role="radiogroup" aria-label={timed ? "Qué presentas" : "Qué practicar"}>
            <button type="button" role="radio" aria-checked={scope === "all"} className={scope === "all" ? "su-tile all on" : "su-tile all"} onClick={() => setScope("all")}>
              <span className="glyph" aria-hidden="true">{timed && examsLeft === "half" ? "½" : exam.sections.length}</span>
              <strong>{wholeName}</strong> <span className="su-n">{timed ? `${fmtInt(exam.questions.length)} preguntas` : "Un poco de cada prueba"}</span>
            </button>
            {exam.sections.map((s) => (
              <button key={s.name} type="button" role="radio" aria-checked={scope === s.name} className={scope === s.name ? "su-tile on" : "su-tile"} style={{ "--c": areaColor(s.name) }} onClick={() => setScope(s.name)}>
                <AreaGlyph area={s.name} />
                <strong>{s.name}</strong> <span className="su-n">{timed ? `${fmtInt(s.questions.length)} preguntas` : ins.weakest?.name === s.name ? `Te conviene · ${mine[s.name].pct} %` : mine[s.name] ? `${mine[s.name].pct} % de aciertos` : `${fmtInt(s.questions.length)} preguntas`}</span>
              </button>
            ))}
          </div>
          {!exam.sections.some((s) => s.name === "Inglés") && <p className="footnote">La sesión 1 no incluye Inglés.{sessions ? " Está en la sesión 2." : ""}</p>}

          {timed && (
            <div className="su-view" role="radiogroup" aria-label="Cómo quieres ver el examen">
              <button type="button" role="radio" aria-checked={examView === "book"} className={examView === "book" ? "su-view-card on" : "su-view-card"} onClick={() => pickView("book")}>
                <span className="su-mini-book" aria-hidden="true"><i /><i /><i /></span>
                <span><strong>Como cuadernillo</strong><span className="caption">Páginas que pasas con el dedo y hoja de respuestas.</span></span>
              </button>
              <button type="button" role="radio" aria-checked={examView === "cards"} className={examView === "cards" ? "su-view-card on" : "su-view-card"} onClick={() => pickView("cards")}>
                <span className="su-mini-card" aria-hidden="true"><i /><i /><i /></span>
                <span><strong>Una por una</strong><span className="caption">Cada pregunta en su pantalla.</span></span>
              </button>
            </div>
          )}

          <div className="su-else">
              {!timed && goErrors && !spent && (
                <button type="button" className="card su-custom su-err" onClick={onRepechaje}>
                  <Icon name="repeat" />
                  <span><strong>Repasar tus errores</strong><span className="caption">{errors < missed ? `${errors} de ${fmtInt(missed)}. Con Plus, todos` : `${errors} ${errors === 1 ? "pregunta que fallaste" : "preguntas que fallaste"}`}. No gasta tu cupo.</span></span>
                  <Icon name="right" />
                </button>
              )}
              {!timed && onCustom && (
                <button type="button" className={freePlan ? "card su-custom locked" : "card su-custom"} onClick={onCustom}>
                  <Icon name={freePlan ? "lock" : "pencil"} />
                  <span><strong>Práctica a medida{freePlan && <em className="u-plus">Plus</em>}</strong><span className="caption">Eliges competencias, dificultad y cuántas.</span></span>
                  <Icon name="right" />
                </button>
              )}
          {(sessions || (scope === "all" && shown.length > 1)) && (
            <details className="card order-card">
              <summary><span><strong>Más opciones</strong><span className="caption">{[sessions && `Sesión ${sessions.find((x) => x.slug === slug)?.n ?? 1}`, scope === "all" && shown.length > 1 && `empiezas por ${shown[0]}`].filter(Boolean).join(" · ")}</span></span></summary>
              {sessionPicker}
              {scope === "all" && shown.length > 1 && (
                <ol className="order-list" aria-label="Orden de las áreas">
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
              )}
            </details>
          )}
          </div>
        </div>

        <aside className="su-col su-aside">
          {!spent && (
            <div className="card su-summary" style={{ "--c": scope === "all" ? "#C8F04A" : areaColor(scope) }}>
              <strong className="su-title">{scope === "all" ? wholeName : scope}</strong>
              {sizes.length > 0 && (
                <div className="su-count" role="radiogroup" aria-label="Cuántas preguntas">
                  {[...sizes, null].map((x) => <button key={x ?? "all"} type="button" role="radio" aria-checked={runSize === (x ?? most)} aria-label={x ? `${x} preguntas` : `Todas las que quedan: ${most}`} className={runSize === (x ?? most) ? "on" : ""} onClick={() => setWant(x)}>{x ?? most}</button>)}
                  {more > most && <button type="button" className="su-shut" aria-label={`${more} preguntas, con Plus`} onClick={onPlus}><Icon name="lock" size={14} strokeWidth={3} /> {more}</button>}
                </div>
              )}
              <div className="su-facts">
                <span><b>{fmtInt(runSize)}</b><span className="caption">preguntas</span></span>
                <span><b>{formatDuration(minutes)}</b><span className="caption">{timed ? "con tiempo" : "más o menos"}</span></span>
                <span><b>{lastHere ? `${Math.round(lastHere.percent)} %` : timed ? "Al final" : "Al instante"}</b><span className="caption">{lastHere ? "la última vez" : "corrección"}</span></span>
              </div>
              {access === "half" && <p className="su-half"><Icon name="lock" size={17} strokeWidth={2.8} /><span><b>Gratis tienes medio simulacro, una sola vez.</b> Es esta sesión: al empezar, las demás quedan cerradas.</span></p>}
              {shut ? <>
                <p className="su-half"><Icon name="lock" size={17} strokeWidth={2.8} /><span><b>Ya usaste tu medio simulacro gratis.</b> Tu puntaje de 0 a 500 sale con las dos sesiones.</span></p>
                <PlusSlab title={`Con Plus son ${PLUS_EXAMS} completos al mes`} text="Las dos sesiones y tu puntaje de 0 a 500" onClick={onPlus} />
                {onInvite && <button type="button" className="secondary" onClick={onInvite}>Invitar a un amigo y ganar uno</button>}
              </> : <button type="button" className="primary big" onClick={() => onStart(scope, mode, shown, timed ? null : runSize)}>Empezar · {fmtInt(runSize)} preguntas</button>}
            </div>
          )}
          {access === "half" && onPlus && <PlusSlab title={`Con Plus son ${PLUS_EXAMS} completos al mes`} text="Las dos sesiones y tu puntaje de 0 a 500" onClick={onPlus} />}
          {!full && quota && !quota.pass && (
            <div className="card su-quota">
              <span className="section-head"><strong>{quota.plus ? "Cóndor Plus" : "Hoy"}</strong><span className="caption">quedan {fmtInt(quota.remaining)} de {fmtInt(quota.limit)} preguntas</span></span>
              <Bubbles total={quota.limit} done={quota.limit - quota.remaining} label={`${quota.limit - quota.remaining} de ${quota.limit} preguntas de hoy`} />
              <span className="caption">{quota.later ? `Es tu primer día. Desde mañana son ${fmtInt(quota.later)} cada día. ` : ""}{quota.remaining > 0 && !quota.plus && <>No se guardan para mañana: te queda{quota.remaining === 1 ? "" : "n"} <b><Countdown to={nextDay()} /></b>.</>}</span>
              {!quota.plus && onPlus && <button type="button" className="su-plus" onClick={onPlus}><span><b>Con Plus son {fmtInt(PLUS_DAILY_QUESTIONS)} al día</b><span>Mira qué trae</span></span><Icon name="right" size={18} strokeWidth={3} /></button>}
            </div>
          )}
          {!full && quota?.pass && <p className="footnote">Tienes el Pase total: hoy practicas sin límite.</p>}
          <p className="footnote">
            Fuente: ICFES, Saber 11.{trimmed ? " Las preguntas salen al azar." : ""}
            {month && <> Este mes hay {fmtInt(month.questions)}, las mismas para todos; el {monthDay(month.next)} salen otras.{!month.plus && month.plus_more > 0 && onPlus && <> <button type="button" className="link" onClick={onPlus}>Con Cóndor Plus hay {fmtInt(month.plus_more)} más</button></>}</>}
          </p>
        </aside>
      </div>
    </section>
  );
}
