import { BetaNote } from "../components/Beta.jsx";
import { TourButton } from "../components/tour/Tour.jsx";
import { useMemo } from "react";
import Bubbles from "../components/Bubbles.jsx";
import Icon from "../components/Icon.jsx";
import Mascot, { OwlPeek } from "../components/Mascot.jsx";
import { AlbumCard } from "./Album.jsx";
import { ScoreRail } from "../components/Measures.jsx";
import TaskRow, { dueText } from "../components/TaskRow.jsx";
import { fmtInt } from "../lib/brand.js";
import { formatClock } from "../lib/exam.js";
import { loadHistory } from "../lib/local.js";
import { pendingMisses } from "../lib/repechaje.js";
import { albumOf } from "../lib/album.js";
import { nextSession, scoreSummary } from "../lib/simulacro.js";
import { firstSession } from "../components/ScoreCard.jsx";
import { StudentAnnouncements } from "../components/Announcements.jsx";
import { activeAnnouncements } from "../lib/announcements.js";
import { PLUS_DAILY_QUESTIONS } from "../lib/practiceQuota.js";
import { daysUntil, loadGoal, xpToday } from "../lib/goal.js";
import { weekPlan } from "../lib/studyPlan.js";
import { PLUS_EXAMS, examAccess } from "../lib/freeLimits.js";
import { mergeTasks } from "../lib/condorTeacher.js";
import { practiceInsights, studentSubjects, studentTasks } from "../lib/student.js";
import { areaShort, classLabel, contextColor, areaOf } from "../lib/teaching.js";
import { isOpenNow, whenLabel } from "../lib/live.js";

const DAYS = ["L", "M", "X", "J", "V", "S", "D"];

// Inicio answers one question: what do I do now? The first row is that task and today's goal, the second the four other
// doors, and below, the rest of the tasks beside the score and the news. Subjects, analysis and settings live in their
// own screens and are not repeated here.
// Progress is measured against the student's goal and past self, never against classmates.
export default function Home({ sims = null, exam, slug, resumable, onContinue, onFirstPractice = null, onSetup, xpSession, assigned, classes, course, onStartAssigned, onLive, realName, signedOut, onGo, exams = [], onStartSession, liveGames = [], onJoinGame = null, announcements = [], extra = null, condor = null, onFriends = null, quota = null }) {
  const now = Date.now();
  const todayIndex = (new Date().getDay() + 6) % 7;
  const history = useMemo(() => loadHistory(), []);
  const ins = useMemo(() => practiceInsights(history, now), [history]); // eslint-disable-line react-hooks/exhaustive-deps
  const goal = useMemo(() => loadGoal(), []);
  const access = examAccess(sims);
  const score = useMemo(() => scoreSummary(history), [history]);
  const real = ins.sessions > 0;
  const streak = real ? ins.streak : 0;
  const weekly = real ? ins.week : [0, 0, 0, 0, 0, 0, 0];
  const subjects = useMemo(() => (assigned ? studentSubjects({ classes, assignments: assigned.assignments, attempts: assigned.attempts, now }) : []), [assigned, classes]); // eslint-disable-line react-hooks/exhaustive-deps
  const teacherTasks = useMemo(() => (assigned ? studentTasks({ subjects, assignments: assigned.assignments, attempts: assigned.attempts, now }) : []), [subjects, assigned]); // eslint-disable-line react-hooks/exhaustive-deps
  // A student with no teacher gets Profesor Cóndor's tasks (lib/condorTeacher.js) in the same list.
  const tasks = condor ? mergeTasks(teacherTasks, condor.rows) : teacherTasks;
  const pending = tasks.filter((t) => t.status === "pending");
  // Before the very first practice the short first round leads (activation); Cóndor's tasks follow it.
  const next = !real && onFirstPractice ? pending.find((t) => !t.a.condor) : pending[0];
  const misses = slug ? pendingMisses(history, slug) : [];
  const today = xpToday(history, now) + (xpSession ?? 0);
  const left = daysUntil(goal.examDate, now);
  const album = useMemo(() => albumOf({ history, tasks, now }), [history, tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => weekPlan({ goal, insights: ins, history, daysLeft: left, now, exams: access !== "locked" }), [goal, ins, history, left, access]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = score.latest?.global ?? null;
  const session = onStartSession ? nextSession(score.open, exams) ?? (score.latest ? null : firstSession(exams)) : null;

  const hero = resumable
    ? { kicker: "Sigue donde quedaste", title: resumable.scope === "all" ? "Examen completo" : resumable.scope, text: `${resumable.answered} de ${resumable.total} respondidas${resumable.mode === "timed" ? ` · ${formatClock(resumable.left)} restantes` : ""}`, cta: "Continuar", go: onContinue, done: resumable.answered, total: resumable.total }
    : next
      ? { kicker: next.a.condor ? "Tu primera tarea de hoy" : "Tu próxima tarea", title: next.a.title, area: next.subject?.area, text: [next.subject?.name, next.subject?.teacher, dueText(next.a.due_at, now)].filter(Boolean).join(" · "), cta: "Empezar", go: () => onStartAssigned(next.a) }
      : !real && onFirstPractice
        ? { kicker: "Para empezar", title: "Tu primera práctica", text: "5 preguntas cortas del ICFES, de varias pruebas. Unos 5 minutos.", cta: "Empezar", go: onFirstPractice }
        : ins.weakest
          ? { kicker: ins.practicedToday ? "Ya practicaste hoy. Si quieres más" : "Para hoy", title: `Repasa ${areaShort(ins.weakest.name)}`, area: ins.weakest.name, text: `Es tu área con menos aciertos: ${ins.weakest.pct} %. Diez preguntas bastan.`, cta: "Practicar", go: () => onSetup({ scope: ins.weakest.name, mode: "practice" }) }
          : { kicker: ins.practicedToday ? "Ya practicaste hoy. Si quieres más" : "Para hoy", title: "Practica un rato", text: "Preguntas del ICFES con respuesta inmediata, sin tiempo.", cta: "Practicar", go: () => onSetup({ scope: "all", mode: "practice" }) };
  const rest = next && !resumable ? pending.filter((t) => t !== next) : pending;
  const news = activeAnnouncements(announcements);
  const goalPct = Math.min(1, today / goal.dailyXp);
  const used = quota && !quota.pass ? quota.limit - quota.remaining : null;

  const p = plan.today;
  const planGo = !p || p.kind === "rest" || p.done ? () => onGo?.("plan")
    : p.kind === "area" ? () => onSetup({ scope: p.area, mode: "practice" })
      : p.kind === "simulacro" ? () => onSetup({ scope: "all", mode: "timed" })
        : () => onGo?.(p.kind === "errors" ? "errors" : "plan");

  return (
    <section className="home sh">
      <header className="home-head">
        <div className="avatar" aria-hidden="true">{realName ? realName[0] : <Icon name="user" size={22} />}</div>
        <div className="greet">
          <h1>{realName ? `Hola, ${realName}` : "Hola"} <span className="cx-sub"><span className="cx-script">esto es</span> <span className="cx-stk">lo de hoy</span></span></h1>
          {course && <span className="caption">Curso {course}</span>}
        </div>
        {onLive && (
          <button type="button" className="tl-live sh-live" data-tour="s-live" onClick={onLive} aria-label="Juego en vivo">
            <Icon name="bolt" size={15} /><span>Juego en vivo</span>
          </button>
        )}
        {signedOut && onGo && <button type="button" className="primary login-btn" onClick={() => onGo("login")}>Iniciar sesión</button>}
        {onFriends && <button type="button" className="ob-help sh-friends" data-tour="s-friends" onClick={onFriends} aria-label="Amigos" title="Amigos"><Icon name="users" size={18} /></button>}
        <TourButton className="sh-head-help" label="Ayuda" onClick={() => window.dispatchEvent(new CustomEvent("condor:student-tour"))} />
      </header>

      <div className="sh-top">
        <div className="sh-hero card" data-tour="s-hero">
          <OwlPeek className="sh-peek" width={96} happy={ins.practicedToday} />
          <div className="sh-hero-text">
            <span className="label">{hero.kicker}</span>
            <strong>{hero.title}</strong>
            <span className="caption">{hero.text}</span>
          </div>
          <button type="button" className="primary" onClick={hero.go} disabled={!resumable && !next && !exam}>{hero.cta}</button>
          {hero.total ? <Bubbles total={hero.total} done={hero.done} label={`${hero.done} de ${hero.total} respondidas`} />
            : used != null && quota.limit > 0 ? (
              <div className="sh-hero-foot">
                <Bubbles total={quota.limit} done={used} label={`${used} de ${quota.limit} preguntas de hoy`} />
                <span>{used === 0 ? `Hoy tienes ${fmtInt(quota.limit)} preguntas` : quota.remaining === 0 ? "Hiciste todas tus preguntas de hoy" : `${fmtInt(used)} de ${fmtInt(quota.limit)} preguntas de hoy`}</span>
                {quota.remaining === 0 && !quota.plus && !quota.pass && onGo && <button type="button" className="su-plus" onClick={() => onGo("plans")}><span><b>Con Plus son {fmtInt(PLUS_DAILY_QUESTIONS)} al día</b><span>Mira los planes</span></span><Icon name="right" size={18} strokeWidth={3} /></button>}
              </div>
            ) : null}
        </div>

        <div className="sh-goal card" data-tour="s-goal">
          <svg className="sh-ring" viewBox="0 0 64 64" role="img" aria-label={`Meta de hoy: ${today} de ${goal.dailyXp} XP`}>
            <circle cx="32" cy="32" r="27" fill="none" stroke="var(--line)" strokeWidth="7" />
            <circle cx="32" cy="32" r="27" fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${goalPct * 169.6} 169.6`} transform="rotate(-90 32 32)" />
            <text x="32" y="37" textAnchor="middle" className="sh-ring-text">{Math.round(goalPct * 100)}%</text>
          </svg>
          <div className="sh-goal-text">
            <span className="label">Meta de hoy</span>
            <strong>{fmtInt(today)} / {goal.dailyXp} XP</strong>
            <div className="week-row mini" role="img" aria-label={`Racha de ${streak} días`}>
              {DAYS.map((d, i) => <span key={d + i} className={`day ${i <= todayIndex && weekly[i] > 0 ? (i === todayIndex ? "done today" : "done") : i === todayIndex ? "today" : "empty"}`}>{d}</span>)}
            </div>
          </div>
        </div>
      </div>

      <div className="sh-quick" data-tour="s-quick">
        <Go icon="pencil" color="#C8F04A" title="Practicar" sub="Elige prueba y cuántas" onClick={() => onSetup({ scope: "all", mode: "practice" })} disabled={!exam} />
        <Go icon="clock" color="#8AB4FF" title="Simulacro" locked={access === "locked"} sub={access === "half" ? "Te queda medio, gratis" : access === "locked" ? `Con Plus, ${PLUS_EXAMS} al mes` : "Con tiempo, como el examen"} onClick={() => onSetup({ scope: "all", mode: "timed" })} disabled={!exam} />
        <Go icon="check" color="#5ED3B4" title={p?.done ? "Plan de hoy listo" : "Tu plan"} sub={!ins.sessions ? "Qué practicar cada día" : p && p.kind !== "rest" && !p.done ? `Hoy: ${p.label}` : `${plan.done} de ${plan.due} días esta semana`} onClick={planGo} disabled={!exam && p?.kind !== "rest" && !p?.done} />
        {misses.length > 0
          ? <Go icon="repeat" color="#FF8FBF" title="Tus errores" sub={`${misses.length} para intentar otra vez`} onClick={() => onGo?.("errors")} />
          : <Go icon="chart" color="#FF8FBF" title="Tu progreso" sub={ins.sessions ? `${ins.sessions} ${ins.sessions === 1 ? "práctica" : "prácticas"}` : "Aparece al practicar"} onClick={() => onGo?.("progress")} />}
      </div>

      <div className="sh-grid">
        <div className="sh-col">
          {liveGames.length > 0 && <LiveGames games={liveGames} now={now} onJoin={onJoinGame} />}
          {assigned ? (tasks.length > 0 || condor) && (
            <div className="card sh-card" data-tour="s-tasks">
              <div className="section-head">
                <span className="label">{condor ? "Tus tareas de hoy" : "Tus tareas"}</span>
                <button type="button" className="link" onClick={() => onGo?.("tasks")}>Ver todas ({tasks.length})</button>
              </div>
              {rest.length ? rest.slice(0, 3 + Math.min(2, news.length)).map((t) => <TaskRow key={t.a.id} t={t} onStart={onStartAssigned} now={now} />) : (
                <span className="caption">{condor?.rest ? "Hoy descansas: no hay tareas nuevas." : next ? "La de arriba es la única que tienes pendiente." : condor ? "Terminaste las tareas de hoy. Mañana hay otras." : "Estás al día: no tienes tareas pendientes."}</span>
              )}
            </div>
          ) : (
            <div className="card sh-card sh-allclear">
              <Mascot size={52} />
              <div><strong>Guarda tu avance</strong><span className="caption">Hoy queda solo en este dispositivo. Con tu cuenta lo tienes en todos y ves tus tareas.</span></div>
              {onGo && <button type="button" className="secondary" onClick={() => onGo("login")}>Iniciar sesión</button>}
            </div>
          )}
          <AlbumCard album={album} onOpen={() => onGo?.("achievements")} />
        </div>

        <div className="sh-col">
          <div className="sh-ticket">
            <div className="sh-tk-score">
              <span className="label">{latest == null ? "Tu puntaje" : "Tu puntaje estimado"}</span>
              <strong>{latest == null ? <>¿Cuánto <span className="cx-script">sacarías</span> hoy?</> : <>{latest}<small> de 500</small></>}</strong>
              <ScoreRail score={latest} target={goal.target} />
              <span className="sh-tk-foot">
                <span>{latest == null ? "Sale con las dos sesiones de un simulacro." : latest >= goal.target ? `Pasaste tu meta de ${goal.target}.` : `Te faltan ${goal.target - latest} puntos para tu meta.`}</span>
                {session && examAccess(sims, session.slug) === "locked" ? <button type="button" onClick={() => onGo?.("plans")}><Icon name="lock" size={15} strokeWidth={3} /> Abrir la Sesión {session.n} con Plus</button>
                  : session ? <button type="button" onClick={() => onStartSession(session.slug)}>Hacer la Sesión {session.n} de {session.code}</button> : <button type="button" onClick={() => onGo?.("progress")}>Ver mi reporte</button>}
              </span>
            </div>
            <button type="button" className="sh-tk" data-tour="s-count" onClick={() => onGo?.("profile")}>
              <b>{left == null ? "?" : left < 0 ? "✓" : fmtInt(left)}</b>
              <span>{left == null ? "Pon la fecha de tu examen" : left < 0 ? "Ya presentaste el examen" : left === 0 ? "Hoy es tu Saber 11" : `${left === 1 ? "día" : "días"} para tu Saber\u00a011`}</span>
            </button>
            <span className="sh-tk"><b>{streak}</b><span>{streak === 1 ? "día seguido" : "días seguidos"}</span></span>
            <span className="sh-tk"><b>{fmtInt(ins.xp ?? 0)}</b><span>XP en total</span></span>
          </div>
          <StudentAnnouncements rows={news} limit={2} subjectOf={(id) => subjects.find((x) => x.courseIds.includes(id)) ?? null} />
          {extra}
        </div>
      </div>
      {real && <BetaNote />}
    </section>
  );
}

function Go({ icon, color, title, sub, onClick, disabled = false, locked = false }) {
  return (
    <button type="button" className="card sh-q" style={{ "--q": color }} onClick={onClick} disabled={disabled}>
      <Icon name={locked ? "lock" : icon} /><span><strong>{title}</strong><span className="caption">{sub}</span></span>
    </button>
  );
}

// The live games of the student's classes: open ones to enter now, programmed ones with the time they open.
function LiveGames({ games, now, onJoin }) {
  return (
    <div className="card sh-card sh-live-games" aria-label="Juegos en vivo">
      <div className="section-head"><span className="label">Juegos en vivo</span><span className="caption">De tus docentes</span></div>
      {games.map((g) => {
        const open = isOpenNow(g, now);
        return (
          <div key={g.id} className={open ? "sh-game open" : "sh-game"} style={{ "--c": contextColor(areaOf({ subject: g.subject, name: g.course_name })) }}>
            <span className="sh-game-ico" aria-hidden="true"><Icon name="bolt" size={18} /></span>
            <span className="sh-game-main">
              <strong>{g.title || "Juego en vivo"}</strong>
              <span className="caption">{classLabel({ name: g.course_name, subject: g.subject, grade: g.grade, group_label: g.group_label })}{g.host_name ? ` · ${g.host_name}` : ""} · {g.questions} preguntas</span>
            </span>
            <span className="sh-game-when">{open ? <b className="sh-game-now">Abierto ahora</b> : <span className="caption">Abre {whenLabel(g.scheduled_at, now)}</span>}</span>
            <button type="button" className={open ? "primary" : "secondary"} disabled={!open || !onJoin} onClick={() => onJoin?.(g)}>{open ? "Entrar" : "Aún no abre"}</button>
          </div>
        );
      })}
      {!onJoin && <span className="caption">En la demostración los juegos no se abren desde el celular del estudiante.</span>}
    </div>
  );
}
