import { BetaNote } from "../components/Beta.jsx";
import { TourButton } from "../components/tour/Tour.jsx";
import { useMemo } from "react";
import Icon from "../components/Icon.jsx";
import Mascot, { OwlPeek } from "../components/Mascot.jsx";
import { ScoreRail } from "../components/Measures.jsx";
import TaskRow, { dueText } from "../components/TaskRow.jsx";
import { fmtInt } from "../lib/brand.js";
import { formatClock, questionsFor } from "../lib/exam.js";
import { loadHistory } from "../lib/local.js";
import { pendingMisses } from "../lib/repechaje.js";
import { albumOf } from "../lib/album.js";
import { AlbumCard } from "./Album.jsx";
import { nextSession, scoreSummary } from "../lib/simulacro.js";
import { firstSession } from "../components/ScoreCard.jsx";
import { StudentAnnouncements } from "../components/Announcements.jsx";
import { activeAnnouncements } from "../lib/announcements.js";
import { daysUntil, loadGoal, xpToday } from "../lib/goal.js";
import { weekPlan } from "../lib/studyPlan.js";
import { mergeTasks } from "../lib/condorTeacher.js";
import { practiceInsights, studentSubjects, studentTasks, teacherLabel } from "../lib/student.js";
import { areaShort, classLabel, contextColor, areaOf } from "../lib/teaching.js";
import { isOpenNow, whenLabel } from "../lib/live.js";

const DAYS = ["L", "M", "X", "J", "V", "S", "D"];

// Inicio: the next thing to do and today's goal; one ticket with the score, the countdown, the streak and the XP; the
// album; then tasks and subjects. The analysis lives in Progreso and the month in Materias › Tareas. Progress is measured against the student's goal and past self,
// never against classmates. Before the first practice everything starts at zero (no invented numbers on the public site).
export default function Home({ exam, slug, resumable, onContinue, onPractice, onFirstPractice = null, onSetup, xpSession, assigned, classes, course, onStartAssigned, onLive, realName, independent = false, signedOut, onGo, onOpenSubject, exams = [], onStartSession, liveGames = [], onJoinGame = null, announcements = [], extra = null, condor = null, onFriends = null }) {
  const now = Date.now();
  const todayIndex = (new Date().getDay() + 6) % 7;
  const history = useMemo(() => loadHistory(), []);
  const ins = useMemo(() => practiceInsights(history, now), [history]); // eslint-disable-line react-hooks/exhaustive-deps
  const goal = useMemo(() => loadGoal(), []);
  const score = useMemo(() => scoreSummary(history), [history]);
  const real = ins.sessions > 0;
  const streak = real ? ins.streak : 0;
  const xp = (real ? ins.xp : 0) + (xpSession ?? 0);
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
  const goalPct = Math.min(1, today / goal.dailyXp);
  const left = daysUntil(goal.examDate, now);
  const album = useMemo(() => albumOf({ history, tasks, now }), [history, tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => weekPlan({ goal, insights: ins, history, daysLeft: left, now }), [goal, ins, history, left]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = score.latest?.global ?? null;
  const session = onStartSession ? nextSession(score.open, exams) ?? (score.latest ? null : firstSession(exams)) : null;

  const hero = resumable
    ? { kicker: "Sigue donde quedaste", title: resumable.scope === "all" ? "Examen completo" : resumable.scope, text: `${resumable.answered} de ${resumable.total} respondidas${resumable.mode === "timed" ? ` · ${formatClock(resumable.left)} restantes` : ""}`, cta: "Continuar", go: onContinue, progress: resumable.answered / resumable.total }
    : next
      ? { kicker: `${pending.length} ${pending.length === 1 ? "tarea pendiente" : "tareas pendientes"}`, title: next.a.title, text: `${next.subject?.name ?? ""}${next.subject?.teacher ? ` · ${next.subject.teacher}` : ""} · ${dueText(next.a.due_at, now)}`, cta: "Empezar", go: () => onStartAssigned(next.a) }
      : !real && onFirstPractice
        ? { kicker: "Para empezar", title: "Tu primera práctica", text: "5 preguntas cortas del ICFES, de varias pruebas. Unos 5 minutos.", cta: "Empezar", go: onFirstPractice }
      : { kicker: ins.practicedToday ? "Ya practicaste hoy" : "Para hoy", title: ins.weakest ? `Repasa ${areaShort(ins.weakest.name)}` : "Empieza un simulacro", text: ins.weakest ? `Tu área con menos aciertos: ${ins.weakest.pct} %. Diez preguntas bastan.` : exam ? `${exam.title} · ${exam.questions.length} preguntas` : "Preguntas reales del ICFES, con tu puntaje de 0 a 500.", cta: "Practicar", go: ins.weakest && exam?.sections.some((s) => s.name === ins.weakest.name) ? () => onSetup({ scope: ins.weakest.name, mode: "practice" }) : onPractice };

  return (
    <section className="home sh">
      <header className="home-head">
        <div className="avatar" aria-hidden="true">{realName ? realName[0] : <Icon name="user" size={22} />}</div>
        <div className="greet">
          <span className="caption">{course ? `Curso ${course}` : realName ? (independent ? "Práctica personal" : "Tu colegio") : "Sin cuenta"}</span>
          <h1>{realName ? `Hola, ${realName}` : "Hola"} <span className="cx-sub"><span className="cx-script">esto es</span> <span className="cx-stk">lo de hoy</span></span></h1>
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

      {real && <BetaNote />}
      <div className="sh-top">
        <div className="sh-hero card" data-tour="s-hero">
          <OwlPeek className="sh-peek" width={96} happy={ins.practicedToday} />
          <div className="sh-hero-text">
            <span className="label">{hero.kicker}</span>
            <strong>{hero.title}</strong>
            <span className="caption">{hero.text}</span>
            {hero.progress != null && <div className="progress thin"><span style={{ width: `${hero.progress * 100}%` }} /></div>}
          </div>
          <button type="button" className="primary" onClick={hero.go} disabled={!resumable && !next && !exam}>{hero.cta}</button>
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
            <div className="week-row mini" aria-label={`Racha de ${streak} días`}>
              {DAYS.map((d, i) => {
                const state = i < todayIndex ? (weekly[i] > 0 ? "done" : "empty") : i === todayIndex ? (weekly[i] > 0 ? "done today" : "today") : "empty";
                return <span key={d + i} className={`day ${state}`}>{d}</span>;
              })}
            </div>
          </div>
        </div>
      </div>

      {liveGames.length > 0 && <LiveGames games={liveGames} now={now} onJoin={onJoinGame} />}

      <div className="sh-ticket">
        <div className="sh-tk-score">
          <span className="label">{latest == null ? "Tu puntaje" : "Tu puntaje estimado"}</span>
          <strong>{latest == null ? <>¿Cuánto <span className="cx-script">sacarías</span> hoy?</> : <>{latest}<small> de 500</small></>}</strong>
          <ScoreRail score={latest} target={goal.target} />
          <span className="sh-tk-foot">
            <span>{latest == null ? "Sale con las dos sesiones de un simulacro." : latest >= goal.target ? `Pasaste tu meta de ${goal.target}.` : `Te faltan ${goal.target - latest} puntos para tu meta.`}</span>
            {session ? <button type="button" onClick={() => onStartSession(session.slug)}>Hacer la Sesión {session.n} de {session.code}</button> : <button type="button" onClick={() => onGo?.("progress")}>Ver mi reporte</button>}
          </span>
        </div>
        <button type="button" className="sh-tk" data-tour="s-count" onClick={() => onGo?.("profile")}>
          <b>{left == null ? "?" : left < 0 ? "✓" : fmtInt(left)}</b>
          <span>{left == null ? "¿Cuándo es tu Saber 11? Pon la fecha" : left < 0 ? "Ya presentaste el examen" : left === 0 ? "Hoy es tu Saber 11" : `${left === 1 ? "día" : "días"} para tu Saber\u00a011`}</span>
        </button>
        <span className="sh-tk"><b>{streak}</b><span>{streak === 1 ? "día seguido" : "días seguidos"}</span></span>
        <span className="sh-tk"><b>{fmtInt(xp)}</b><span>XP en total</span></span>
      </div>

      <AlbumCard album={album} onOpen={() => onGo?.("achievements")} />


      <div className="sh-grid">
        <div className="sh-col">
          {assigned && independent && !tasks.length && !classes?.length && !condor ? null : assigned ? (
            <div className="card sh-card" data-tour="s-tasks">
              <div className="section-head">
                <span className="label">{condor ? "Tus tareas de hoy" : "Tus tareas"}</span>
                {condor && <span className="caption sh-condor-by"><Mascot size={18} /> {"Profesor Cóndor"}</span>}
                <button type="button" className="link" onClick={() => onGo?.("tasks")}>Ver todas ({tasks.length})</button>
              </div>
              {pending.length ? pending.slice(0, 4).map((t) => <TaskRow key={t.a.id} t={t} onStart={onStartAssigned} now={now} />) : (
                <div className="sh-allclear">
                  <Mascot size={52} pose="happy" />
                  <div><strong>{condor?.rest ? "Hoy descansas" : "Estás al día"}</strong><span className="caption">{condor ? (condor.rest ? "Profesor Cóndor no te deja tareas hoy: repasa tus notas y descansa." : "Terminaste las tareas de Cóndor de hoy. Mañana te deja las siguientes.") : tasks.length ? "No tienes tareas pendientes. Buen momento para practicar tu área más floja." : "Cuando tus docentes asignen tareas, aparecen aquí con su fecha de cierre."}</span></div>
                </div>
              )}
            </div>
          ) : (
            <div className="card sh-card sh-allclear">
              <Mascot size={52} />
              <div><strong>Tus materias y tareas</strong><span className="caption">Inicia sesión para ver cada materia, tu práctica y, si estás en una clase, tus tareas y notas.</span></div>
              {onGo && <button type="button" className="secondary" onClick={() => onGo("login")}>Iniciar sesión</button>}
            </div>
          )}

          {subjects.length > 0 && (
            <div className="card sh-card">
              <div className="section-head"><span className="label">Mis materias</span><button type="button" className="link" onClick={() => onGo?.("subjects")}>Ver materias</button></div>
              <div className="sh-subjects" data-tour="s-subjects">
                {subjects.map((s) => (
                  <button key={s.id} type="button" className="sh-subject" style={{ "--c": s.color }} onClick={() => onOpenSubject?.(s.id)}>
                    <span className="sh-subject-top"><strong>{s.name}</strong><b title="Resultado de tu última actividad">{s.last == null ? "—" : `${s.last} %`}</b></span>
                    <span className="caption sh-teacher">{teacherLabel(s, { independent })}</span>
                    <span className="sh-subject-foot caption">
                      {s.pending ? <span className="sh-due">{s.pending} pendiente{s.pending === 1 ? "" : "s"}</span> : <span>{s.total ? "Al día" : independent ? "Práctica libre" : "Sin tareas aún"}</span>}
                      {s.total > 0 && <span>{s.done}/{s.total} entregadas</span>}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sh-col">
          <div className="sh-quick" data-tour="s-quick">
            {plan.today && plan.today.kind !== "rest" && !plan.today.done ? (
              <button type="button" className="card sh-q" disabled={!exam} onClick={() => (plan.today.kind === "area" ? onSetup({ scope: plan.today.area, mode: "practice" }) : plan.today.kind === "simulacro" ? onSetup({ scope: "all", mode: "timed" }) : onGo?.(plan.today.kind === "errors" ? "errors" : "plan"))}>
                <Icon name="bolt" /><span><strong>Hoy en tu plan</strong><span className="caption">{plan.today.label}{plan.today.questions ? ` · ${plan.today.questions} preguntas` : ""}</span></span>
              </button>
            ) : (
              <button type="button" className="card sh-q" onClick={() => onGo?.("plan")}>
                <Icon name="bolt" /><span><strong>{plan.today?.done ? "Plan de hoy listo" : "Mi plan"}</strong><span className="caption">{plan.done} de {plan.due} días esta semana</span></span>
              </button>
            )}
            <button type="button" className="card sh-q" onClick={() => onSetup({ scope: "all", mode: "timed" })} disabled={!exam}>
              <Icon name="clock" /><span><strong>Simulacro</strong><span className="caption">Con tiempo, como el examen</span></span>
            </button>
            <button type="button" className="card sh-q" onClick={() => onGo?.(misses.length ? "setup" : "progress")}>
              <Icon name={misses.length ? "flag" : "chart"} /><span><strong>{misses.length ? "Repechaje" : "Mi progreso"}</strong><span className="caption">{misses.length ? `${misses.length} por recuperar` : `${ins.sessions} intentos`}</span></span>
            </button>
          </div>
          <StudentAnnouncements rows={activeAnnouncements(announcements)} limit={2} subjectOf={(id) => subjects.find((x) => x.courseIds.includes(id)) ?? null} />
          {extra}
        </div>
      </div>
    </section>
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
