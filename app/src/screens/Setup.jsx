import ScreenHead, { AreaGlyph, PosterTabs } from "../components/ScreenHead.jsx";
import { useState } from "react";
import PhoneScreen, { Options, usePhone } from "../components/PhoneScreen.jsx";
import Popup from "../components/Popup.jsx";
import HomeRow from "../components/HomeRow.jsx";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import { questionsFor, timedSeconds } from "../lib/exam.js";
import { loadExamView, saveExamView } from "../lib/bookPages.js";
import { areaColor, fmtInt } from "../lib/brand.js";
import { moveArea, normalizeOrder, saveOrder, savedOrder } from "../lib/order.js";
import { loadHistory } from "../lib/local.js";
import { practiceInsights } from "../lib/student.js";
import { SESSION_HINT, bookletCode, groupBooklets, sessionOf } from "../lib/booklets.js";
import { monthDay } from "../lib/monthSet.js";
import { DEFAULT_DAILY_QUESTIONS, PLUS_DAILY_QUESTIONS } from "../lib/practiceQuota.js";
import Countdown from "../components/Countdown.jsx";
import PlusSlab from "../components/PlusSlab.jsx";
import { PLUS_EXAMS, examAccess, nextDay } from "../lib/freeLimits.js";
import "./study.css";

// Practicar: two tabs (a few questions with the answer at once, or a timed exam), what to choose from, one ticket with how
// many and the button, and one short list with the rest. In a simulacro the choice is the session, as on the day of the
// exam; a single test with time comes second.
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
  // Only what the student moved: the order of the booklet open before is not a choice (an exam began at question 67).
  const [order, setOrder] = useState(savedOrder);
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
  const minutes = (timedSeconds(scoped) / 60) * (scoped.length ? runSize / scoped.length : 1);
  const trimmed = !full && runSize < scoped.length;
  const history = loadHistory();
  const ins = practiceInsights(history);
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
  const nowSession = sessions?.find((x) => x.slug === slug)?.n ?? sessionOf(slug);
  // The last time each session was done whole.
  const did = (x) => history.find((h) => h.mode === "timed" && h.snapshot?.slug === x && (h.snapshot?.scope ?? "all") === "all");
  const doneText = (x) => { const h = did(x); return h ? `Hecha · ${Math.round(h.percent)} %` : "Sin hacer"; };
  const shutRow = (title, text) => <button type="button" className="su-more-plus" onClick={onPlus}><span><b>{title}</b> <span>{text}</span></span><Icon name="right" size={18} strokeWidth={3} /></button>;
  const phone = usePhone();
  const [asking, setAsking] = useState(false); // phone: what was picked is on its own screen, with how many
  const [options, setOptions] = useState(false);
  const pick = (then) => { then(); if (phone) setAsking(true); };
  const role = (on) => (phone ? {} : { role: "radio", "aria-checked": on });
  const look = (on) => (on && !phone ? " on" : "");
  const group = (label) => (phone ? { role: "group", "aria-label": label } : { role: "radiogroup", "aria-label": label });
  const canOrder = !timed && scope === "all" && shown.length > 1;

  const ticketTitle = scope !== "all" ? scope : !timed ? "Todas las áreas" : nowSession ? `Sesión ${nowSession}` : examsLeft === "half" ? "Medio simulacro" : "Examen completo";
  const ticketSub = <>{timed ? `${fmtInt(runSize)} preguntas · ${formatDuration(minutes)}` : `Unos ${formatDuration(minutes)}`}{lastHere && !timed ? ` · la última vez, ${Math.round(lastHere.percent)} %` : ""}</>;
  const perSize = (n) => formatDuration((timedSeconds(scoped) / 60) * (scoped.length ? n / scoped.length : 1));
  const askList = timed
    ? !shut && <Options label="Cómo quieres ver el examen" value={examView} onPick={pickView} items={[
      { value: "book", label: "Como cuadernillo", sub: "Páginas que pasas con el dedo y hoja de respuestas" },
      { value: "cards", label: "Una por una", sub: "Cada pregunta en su pantalla" }]} />
    : <Options label="Cuántas preguntas" value={runSize} onPick={(n) => (n === "plus" ? onPlus() : setWant(n === most ? null : n))} items={[
      ...[...sizes, most].map((n) => ({ value: n, label: `${fmtInt(n)} ${n === 1 ? "pregunta" : "preguntas"}`, sub: `Unos ${perSize(n)}${n === most && most < scoped.length && !quota?.pass ? " · todas las que te quedan hoy" : ""}` })),
      ...(more > most ? [{ value: "plus", label: `${fmtInt(more)} preguntas`, sub: "Con Cóndor Plus", more: true }] : [])]} />;
  const ticketNotes = (
    <>
    {access === "half" && <p className="su-half"><Icon name="lock" size={17} strokeWidth={2.8} /><span><b>Gratis tienes medio simulacro, una sola vez.</b> Es esta sesión: al empezar, las demás quedan cerradas.</span></p>}
    {shut && <p className="su-half"><Icon name="lock" size={17} strokeWidth={2.8} /><span><b>Ya usaste tu medio simulacro gratis.</b> Tu puntaje de 0 a 500 sale con las dos sesiones.</span></p>}
    </>
  );
  const ticketAsk = (
    <>
    {sizes.length > 0 && (
      <div className="su-count" role="radiogroup" aria-label="Cuántas preguntas">
        {[...sizes, null].map((x) => <button key={x ?? "all"} type="button" role="radio" aria-checked={runSize === (x ?? most)} aria-label={x ? `${x} preguntas` : `Todas las que quedan: ${most}`} className={runSize === (x ?? most) ? "on" : ""} onClick={() => setWant(x)}>{x ?? most}</button>)}
        {more > most && <button type="button" className="su-shut" aria-label={`${more} preguntas, con Plus`} onClick={onPlus}><Icon name="lock" size={14} strokeWidth={3} /> {more}</button>}
      </div>
    )}
    {timed && !shut && (
      <div className="su-count su-view" role="radiogroup" aria-label="Cómo quieres ver el examen">
        <button type="button" role="radio" aria-checked={examView === "book"} className={examView === "book" ? "on" : ""} onClick={() => pickView("book")}>Como cuadernillo<span>Páginas que pasas con el dedo y hoja de respuestas.</span></button>
        <button type="button" role="radio" aria-checked={examView === "cards"} className={examView === "cards" ? "on" : ""} onClick={() => pickView("cards")}>Una por una<span>Cada pregunta en su pantalla.</span></button>
      </div>
    )}
      {ticketNotes}
    </>
  );
  const ticketGo = (
    <>
    {shut ? <PlusSlab title={`Con Plus son ${PLUS_EXAMS} completos al mes`} text="Las dos sesiones y tu puntaje de 0 a 500" onClick={onPlus} />
      : <button type="button" className="primary big" onClick={() => onStart(scope, mode, shown, timed ? null : runSize)}>Empezar · {fmtInt(runSize)} preguntas</button>}
    {shut && onInvite && <button type="button" className="secondary" onClick={onInvite}>Invitar a un amigo y ganar uno</button>}
    </>
  );
  const ticketMore = (
    <>
    {access === "half" && onPlus && shutRow(`Con Plus son ${PLUS_EXAMS} completos al mes`, "Las dos sesiones y tu puntaje de 0 a 500")}
    {!full && quota && !quota.pass && (
      <p className="su-left"><b>Hoy te {quota.remaining === 1 ? "queda" : "quedan"} {fmtInt(quota.remaining)} de {fmtInt(quota.limit)} preguntas.</b>{quota.later ? <span>Es tu primer día. Desde mañana son {fmtInt(quota.later)} cada día.</span> : null}</p>
    )}
    {!full && quota && !quota.pass && !quota.plus && onPlus && shutRow(`Con Plus son ${fmtInt(PLUS_DAILY_QUESTIONS)} al día`, "Mira qué trae")}
    {!full && quota?.pass && <p className="su-left">Tienes el Pase total: hoy practicas sin límite.</p>}
    </>
  );

  const glyphs = <span className="su-glyphs" aria-hidden="true">{exam.sections.map((s) => <AreaGlyph key={s.name} area={s.name} />)}</span>;
  const areaTile = (s) => (
    <button key={s.name} type="button" {...role(scope === s.name)} className={`su-tile${look(scope === s.name)}`} style={{ "--c": areaColor(s.name) }} onClick={() => pick(() => setScope(s.name))}>
      <AreaGlyph area={s.name} />
      <strong>{s.name}</strong> <span className="su-n">{timed ? `${fmtInt(s.questions.length)} preguntas` : ins.weakest?.name === s.name ? `Te conviene · ${mine[s.name].pct} %` : mine[s.name] ? `${mine[s.name].pct} % de aciertos` : `${fmtInt(s.questions.length)} preguntas`}</span>
    </button>
  );

  return (
    <section className="setup">
      <ScreenHead plain title="Practicar" tone="lima">
        <PosterTabs label="Modo" value={mode} onChange={setMode} tabs={[{ id: "practice", label: "Práctica" }, { id: "timed", label: "Simulacro" }]} />
      </ScreenHead>

      <div className={timed ? "su-grid timed" : "su-grid"}>
        {spent ? (
          <div className="card su-spent">
            <Mascot size={96} pose="happy" />
            <strong>{quota ? `¡Hiciste tus ${fmtInt(quota.limit)} preguntas de hoy!` : "¡Hiciste tus preguntas de hoy!"}</strong>
            <p>{quota?.later ? `Fue tu primer día. Desde mañana son ${fmtInt(quota.later)} cada día. ` : ""}{!quota?.pass && <>Se abren otras en <b><Countdown to={nextDay()} /></b>.</>}{(goErrors || examsLeft !== "locked") && " Esto no gasta tu cupo:"}</p>
            <div className="su-spent-go">
              {goErrors && <button type="button" className="primary" onClick={onRepechaje}>Repasar {fmtInt(errors)} {errors === 1 ? "error" : "errores"}</button>}
              {examsLeft !== "locked" && <button type="button" className={goErrors ? "secondary" : "primary"} onClick={() => { setMode("timed"); setScope("all"); }}>{examsLeft === "half" ? "Hacer mi medio simulacro" : "Hacer un simulacro"}</button>}
              {onInvite && !quota?.plus && <button type="button" className="secondary" onClick={onInvite}>Invitar amigos y ganar más</button>}
            </div>
            {onPlus && quota && !quota.plus && !quota.pass && shutRow(`Con Plus son ${fmtInt(PLUS_DAILY_QUESTIONS)} preguntas al día`, `En vez de ${fmtInt(DEFAULT_DAILY_QUESTIONS)}`)}
          </div>
        ) : timed ? (
          <div className="su-pick" {...group("Qué presentas")}>
            <div className={sessions ? "su-whole two" : "su-whole"}>
              {(sessions ?? [{ slug, n: sessionOf(slug) }]).map((x) => {
                const on = scope === "all" && x.slug === slug;
                return (
                  <button key={x.slug} type="button" {...role(on)} className={`su-tile all${look(on)}`} disabled={x.status === "proximamente"} onClick={() => pick(() => { setScope("all"); if (x.slug !== slug) onPickExam(x.slug); })}>
                    {x.n ? <span className="glyph" aria-hidden="true">{x.n}</span> : glyphs}
                    <strong>{x.n ? `Sesión ${x.n}` : "Examen completo"}</strong> <span className="su-n">{x.n ? SESSION_HINT[x.n] : `${fmtInt(exam.questions.length)} preguntas`}</span>
                    {x.n && <span className="su-did">{x.status === "proximamente" ? "Próximamente" : doneText(x.slug)}</span>}
                  </button>
                );
              })}
            </div>
            <h2 className="su-or">O una sola prueba, con tiempo</h2>
            <div className="su-tiles small">{exam.sections.map(areaTile)}</div>
          </div>
        ) : (
          <div className="su-pick su-tiles" {...group("Qué practicar")}>
            <button type="button" {...role(scope === "all")} className={`su-tile all${look(scope === "all")}`} onClick={() => pick(() => setScope("all"))}>
              {glyphs}
              <strong>Todas las áreas</strong> <span className="su-n">Un poco de cada prueba</span>
            </button>
            {exam.sections.map(areaTile)}
          </div>
        )}

        {!spent && !phone && (
          <div className="card su-summary" style={{ "--c": scope === "all" ? "#C8F04A" : areaColor(scope) }}>
            <span className="su-sum-head"><strong className="su-title">{ticketTitle}</strong><span className="caption">{ticketSub}</span></span>
            {ticketAsk}{ticketGo}{ticketMore}
          </div>
        )}

        {!timed && ((goErrors && !spent) || onCustom || sessions || canOrder) && (
          <div className="card su-more">
            <ul>
              {goErrors && !spent && <HomeRow icon="repeat" color="#FF8FBF" title="Repasar tus errores" onClick={onRepechaje}
                sub={`${errors < missed ? `${errors} de ${fmtInt(missed)}. Con Plus, todos` : `${errors} ${errors === 1 ? "pregunta" : "preguntas"}`} · no gasta tu cupo`} />}
              {onCustom && <HomeRow icon={freePlan ? "lock" : "pencil"} color="#C79BFF" title={<>Práctica a medida{freePlan && <em className="u-plus">Plus</em>}</>} sub="Eliges competencia y dificultad" onClick={onCustom} />}
              {!spent && (sessions || canOrder) && <HomeRow icon="sliders" color="#E2E6DA" title="Más opciones" sub={[sessions && `Sesión ${nowSession ?? 1}`, canOrder && `empiezas por ${shown[0]}`].filter(Boolean).join(" · ")} onClick={() => setOptions(true)} />}
            </ul>
          </div>
        )}
      </div>
      {phone && asking && !spent && (
        <PhoneScreen title={ticketTitle} sub={timed ? ticketSub : null} className="ps-ticket" onClose={() => setAsking(false)} footer={ticketGo}><strong className="ps-q">{timed ? (shut ? null : "¿Cómo lo quieres ver?") : "¿Cuántas preguntas?"}</strong>{askList}{ticketNotes}{timed && ticketMore}</PhoneScreen>
      )}
      {options && (
        <Popup title="Más opciones" onClose={() => setOptions(false)}>
            {sessionPicker && <div className="su-opt"><span className="label">Sesión</span>{sessionPicker}</div>}
            {canOrder && <span className="label">En qué orden salen las áreas</span>}
            {canOrder && (
              <ol className="order-list"  aria-label="Orden de las áreas">
                {shown.map((name, i) => (
                  <li key={name} className="order-row">
                    <span className="n">{i + 1}</span>
                    <span className="dot" style={{ background: areaColor(name) }} />
                    <strong>{name}</strong>
                    <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Subir ${name}`}><Icon name="left" size={16} strokeWidth={3} /></button>
                    <button type="button" disabled={i === shown.length - 1} onClick={() => move(i, 1)} aria-label={`Bajar ${name}`}><Icon name="right" size={16} strokeWidth={3} /></button>
                  </li>
                ))}
              </ol>
            )}
        </Popup>
      )}
      {phone && !spent && !timed && quota && !quota.pass && <p className="su-left su-left-out"><b>Hoy te {quota.remaining === 1 ? "queda" : "quedan"} {fmtInt(quota.remaining)} de {fmtInt(quota.limit)} preguntas.</b></p>}
      <p className="footnote">
        Fuente: ICFES, Saber 11.{trimmed ? " Las preguntas salen al azar." : ""}{!timed && !exam.sections.some((s) => s.name === "Inglés") ? ` La sesión 1 no incluye Inglés${sessions ? ": está en la sesión 2" : ""}.` : ""}
        {month && <> Este mes hay {fmtInt(month.questions)}, las mismas para todos; el {monthDay(month.next)} salen otras.{!month.plus && month.plus_more > 0 && onPlus && <> <button type="button" className="link" onClick={onPlus}>Con Cóndor Plus hay {fmtInt(month.plus_more)} más</button></>}</>}
      </p>
    </section>
  );
}
