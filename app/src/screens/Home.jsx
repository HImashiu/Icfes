import { useMemo } from "react";
import { BetaNote } from "../components/Beta.jsx";
import { TourButton } from "../components/tour/Tour.jsx";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import { Climb } from "../components/Andes.jsx";
import TaskRow, { dueText } from "../components/TaskRow.jsx";
import { areaMark, fmtInt } from "../lib/brand.js";
import { formatClock, questionsFor } from "../lib/exam.js";
import { loadHistory } from "../lib/local.js";
import { pendingMisses } from "../lib/repechaje.js";
import { nextSession, scoreSummary } from "../lib/simulacro.js";
import { firstSession } from "../components/ScoreCard.jsx";
import { StudentAnnouncements } from "../components/Announcements.jsx";
import { activeAnnouncements } from "../lib/announcements.js";
import { daysUntil, loadGoal, xpToday } from "../lib/goal.js";
import { weekPlan } from "../lib/studyPlan.js";
import { mergeTasks } from "../lib/condorTeacher.js";
import { practiceInsights, studentSubjects, studentTasks } from "../lib/student.js";
import { areaShort, classLabel, contextColor, areaOf } from "../lib/teaching.js";
import { isOpenNow, whenLabel } from "../lib/live.js";

const DAYS = ["L", "M", "X", "J", "V", "S", "D"];

// Inicio: today's climb. The scene on top places the student between base camp and their goal; under it, the trail lists
// today's stops in order (the next task or practice, the plan, the errors to recover, the simulacro) up to the daily goal.
// What comes from the school (games, announcements, the other tasks, the subjects) goes after. The analysis, the medals and
// the week live in Progreso; the calendar in Materias > Tareas. Measured against the student's own goal, never classmates.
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
  const plan = useMemo(() => weekPlan({ goal, insights: ins, history, daysLeft: left, now }), [goal, ins, history, left]); // eslint-disable-line react-hooks/exhaustive-deps

  const hero = resumable
    ? { kicker: "Sigue donde quedaste", title: resumable.scope === "all" ? "Examen completo" : resumable.scope, text: `${resumable.answered} de ${resumable.total} respondidas${resumable.mode === "timed" ? ` · ${formatClock(resumable.left)} restantes` : ""}`, cta: "Continuar", go: onContinue, progress: resumable.answered / resumable.total }
    : next
      ? { kicker: `${pending.length} ${pending.length === 1 ? "tarea pendiente" : "tareas pendientes"}`, title: next.a.title, text: `${next.subject?.name ?? ""}${next.subject?.teacher ? ` · ${next.subject.teacher}` : ""} · ${dueText(next.a.due_at, now)}`, cta: "Empezar", go: () => onStartAssigned(next.a) }
      : !real && onFirstPractice
        ? { kicker: "Para empezar", title: "Tu primera práctica", text: "5 preguntas cortas del ICFES, una de cada prueba. Unos 5 minutos.", cta: "Empezar", go: onFirstPractice }
      : { kicker: ins.practicedToday ? "Ya practicaste hoy" : "Para hoy", title: ins.weakest ? `Repasa ${areaShort(ins.weakest.name)}` : "Empieza un simulacro", text: ins.weakest ? `Tu área con menos aciertos: ${ins.weakest.pct} %. Diez preguntas bastan.` : exam ? `${exam.title} · ${exam.questions.length} preguntas` : "Preguntas reales del ICFES, con tu puntaje de 0 a 500.", cta: "Practicar", go: ins.weakest && exam?.sections.some((s) => s.name === ins.weakest.name) ? () => onSetup({ scope: ins.weakest.name, mode: "practice" }) : onPractice };

  // Today's stops, in order. The first one not done is the big one.
  const todayPlan = plan.today && plan.today.kind !== "rest" ? plan.today : null;
  const session = nextSession(score.open, exams) ?? (score.latest ? null : firstSession(exams));
  const stops = [
    { id: "hero", icon: resumable ? "repeat" : next ? "book" : "bolt", ...hero, disabled: !resumable && !next && !exam },
    real && todayPlan && { id: "plan", icon: "pencil", kicker: "Hoy en tu plan", title: todayPlan.label, text: [todayPlan.questions ? `${todayPlan.questions} preguntas` : null, `${plan.done} de ${plan.due} días esta semana`].filter(Boolean).join(" · "), done: todayPlan.done, disabled: !exam,
      go: () => (todayPlan.kind === "area" ? onSetup({ scope: todayPlan.area, mode: "practice" }) : todayPlan.kind === "simulacro" ? onSetup({ scope: "all", mode: "timed" }) : onGo?.(todayPlan.kind === "errors" ? "errors" : "plan")) },
    misses.length > 0 && todayPlan?.kind !== "errors" && { id: "errors", icon: "flag", kicker: "Tus errores", title: `Recupera ${misses.length} ${misses.length === 1 ? "pregunta" : "preguntas"}`, text: "Las que fallaste te esperan para una segunda oportunidad", go: () => onGo?.("setup") },
    session && onStartSession
      ? { id: "score", icon: "chart", kicker: "Tu puntaje de 0 a 500", title: `Haz la Sesión ${session.n} de ${session.code}`, text: score.open ? "Con ella completas el simulacro y sale tu puntaje" : "Con las dos sesiones sale tu puntaje estimado", go: () => onStartSession(session.slug) }
      : { id: "score", icon: "chart", kicker: "Tu puntaje de 0 a 500", title: score.latest ? `Vas en ${score.latest.global}` : "Haz un simulacro", text: score.latest ? (score.latest.global >= goal.target ? `Pasaste tu meta de ${goal.target}` : `Te faltan ${goal.target - score.latest.global} para tu meta de ${goal.target}`) : "Con tiempo, como el examen", disabled: !score.latest && !exam, go: () => (score.latest ? onGo?.("progress") : onSetup({ scope: "all", mode: "timed" })) },
  ].filter(Boolean);
  const [first, ...rest] = stops;
  const openGames = liveGames.filter((g) => isOpenNow(g, now));
  const laterGames = liveGames.filter((g) => !isOpenNow(g, now));
  const more = pending.filter((t) => t !== next || resumable).slice(0, 3);

  return (
    <section className="home cu">
      <header className="cu-scene">
        <div className="cu-hello">
          <div className="cu-who">
            <span className="cu-kicker">{course ? `Curso ${course}` : realName ? (independent ? "Práctica personal" : "Tu colegio") : "Sin cuenta"}</span>
            <h1>{realName ? <>Hola, <span className="cx-script">{realName}</span></> : <>Sube a tu <span className="cx-script">cumbre</span></>}</h1>
          </div>
          <div className="cu-tools">
            {signedOut && onGo && <button type="button" className="primary login-btn" onClick={() => onGo("login")}>Iniciar sesión</button>}
            {onLive && <button type="button" className="cu-tool cu-tool-live" data-tour="s-live" onClick={onLive} aria-label="Juego en vivo" title="Juego en vivo"><Icon name="play" size={18} /><span>Juego en vivo</span></button>}
            {onFriends && <button type="button" className="cu-tool" data-tour="s-friends" onClick={onFriends} aria-label="Amigos" title="Amigos"><Icon name="users" size={20} /></button>}
            <TourButton className="cu-tool cu-tool-help" label="Ayuda" onClick={() => window.dispatchEvent(new CustomEvent("condor:student-tour"))} />
          </div>
        </div>
        <div className="cu-stats">
          <button type="button" className="cu-days" data-tour="s-count" onClick={() => onGo?.("profile")}>
            {left == null || left < 0
              ? <span>{left == null ? "Pon la fecha de tu Saber 11" : "Ya presentaste el examen"}</span>
              : <><b>{left === 0 ? "Hoy" : fmtInt(left)}</b><span>{left === 0 ? "es tu Saber 11" : `${left === 1 ? "día" : "días"} para tu Saber 11`}</span></>}
          </button>
          <span className="cu-stat"><Icon name="flame" size={16} className="cu-flame" /><b>{streak}</b> {streak === 1 ? "día seguido" : "días seguidos"}</span>
          <span className="cu-stat"><Icon name="bolt" size={16} className="cu-bolt" /><b>{fmtInt(xp)}</b> XP</span>
        </div>
        <Climb score={score.latest?.global ?? null} target={goal.target} happy={ins.practicedToday} />
      </header>

      {openGames.length > 0 && <div className="cu-now"><LiveGames games={openGames} now={now} onJoin={onJoinGame} /></div>}

      <div className="cu-grid">
        <div className="cu-col">
          <ol className="cu-trail" aria-label="Tu ruta de hoy">
            <li className="cu-stop now" data-tour="s-hero">
              <span className="cu-node" aria-hidden="true"><Icon name={first.icon} size={26} strokeWidth={2.6} /></span>
              <div className="cu-poster">
                <span className="cu-kicker">{first.kicker}</span>
                <strong>{first.title}</strong>
                <span className="cu-text">{first.text}</span>
                {first.progress != null && <div className="progress thin"><span style={{ width: `${first.progress * 100}%` }} /></div>}
                <button type="button" className="primary" onClick={first.go} disabled={first.disabled}>{first.cta} <Icon name="arrow" size={18} strokeWidth={3} /></button>
              </div>
            </li>
            {rest.map((s, i) => (
              <li key={s.id} className={s.done ? "cu-stop done" : "cu-stop"} data-tour={i === 0 ? "s-quick" : undefined}>
                <span className="cu-node" aria-hidden="true"><Icon name={s.done ? "check" : s.icon} size={20} strokeWidth={s.done ? 3.4 : 2.4} /></span>
                <button type="button" className="cu-step" onClick={s.go} disabled={s.disabled}>
                  <span><span className="cu-kicker">{s.done ? `${s.kicker} · listo` : s.kicker}</span><strong>{s.title}</strong><span className="caption">{s.text}</span></span>
                  <Icon name="right" size={18} strokeWidth={3} />
                </button>
              </li>
            ))}
            <li className={goalPct >= 1 ? "cu-stop end done" : "cu-stop end"} data-tour="s-goal">
              <span className="cu-node" aria-hidden="true"><Icon name={goalPct >= 1 ? "check" : "trophy"} size={22} strokeWidth={goalPct >= 1 ? 3.4 : 2.4} /></span>
              <div className="cu-goal">
                <span className="cu-goal-top"><strong>{goalPct >= 1 ? "Meta de hoy lograda" : "Meta de hoy"}</strong><b>{fmtInt(today)}/{goal.dailyXp} XP</b></span>
                <div className="cu-bar" role="img" aria-label={`Meta de hoy: ${today} de ${goal.dailyXp} XP`}><span style={{ width: `${goalPct * 100}%` }} /></div>
                <div className="week-row mini" role="img" aria-label={`Días con práctica esta semana: ${weekly.filter((v) => v > 0).length}`}>
                  {DAYS.map((d, i) => {
                    const state = i < todayIndex ? (weekly[i] > 0 ? "done" : "empty") : i === todayIndex ? (weekly[i] > 0 ? "done today" : "today") : "empty";
                    return <span key={d + i} className={`day ${state}`}>{d}</span>;
                  })}
                </div>
              </div>
            </li>
          </ol>
          <StudentAnnouncements rows={activeAnnouncements(announcements)} limit={2} subjectOf={(id) => subjects.find((x) => x.courseIds.includes(id)) ?? null} />
          <BetaNote />
        </div>

        <div className="cu-col">
          {laterGames.length > 0 && <LiveGames games={laterGames} now={now} onJoin={onJoinGame} />}
          {!assigned ? (
            <div className="card sh-card sh-allclear">
              <Mascot size={52} />
              <div><strong>Tus materias y tareas</strong><span className="caption">Inicia sesión para ver cada materia, tu práctica y, si estás en una clase, tus tareas y notas.</span></div>
              {onGo && <button type="button" className="secondary" onClick={() => onGo("login")}>Iniciar sesión</button>}
            </div>
          ) : (more.length > 0 || condor) && (
            <div className="card sh-card" data-tour="s-tasks">
              <div className="section-head">
                <span className="label">{condor ? "Tareas de Profesor Cóndor" : "También tienes"}</span>
                <button type="button" className="link" onClick={() => onGo?.("tasks")}>Ver todas ({tasks.length})</button>
              </div>
              {more.length ? more.map((t) => <TaskRow key={t.a.id} t={t} onStart={onStartAssigned} now={now} />) : !pending.length && (
                <div className="sh-allclear">
                  <Mascot size={52} pose="happy" />
                  <div><strong>{condor.rest ? "Hoy descansas" : "Estás al día"}</strong><span className="caption">{condor.rest ? "Profesor Cóndor no te deja tareas hoy: repasa tus notas y descansa." : "Terminaste las tareas de Cóndor de hoy. Mañana te deja las siguientes."}</span></div>
                </div>
              )}
            </div>
          )}
          {subjects.length > 0 && (
            <div className="cu-covers-box" data-tour="s-subjects">
              <div className="section-head"><h2 className="cx-mega">Tus <span className="cx-script">materias</span></h2><button type="button" className="link" onClick={() => onGo?.("subjects")}>Ver materias</button></div>
              <div className="cu-covers">
                {subjects.map((s) => (
                  <button key={s.id} type="button" className="cover small" style={{ "--c": s.color }} onClick={() => onOpenSubject?.(s.id)}>
                    <span className="cover-mark" aria-hidden="true" data-mark={areaMark(s.area)} />
                    <strong>{s.name}</strong>
                    <span className="cover-foot"><b title="Resultado de tu última actividad">{s.last == null ? "—" : `${s.last} %`}</b>{s.pending > 0 && <span className="cover-due">{s.pending} por hacer</span>}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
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
            {open && <button type="button" className="primary" disabled={!onJoin} onClick={() => onJoin?.(g)}>Entrar</button>}
          </div>
        );
      })}
      {!onJoin && <span className="caption">En la demostración los juegos no se abren desde el celular del estudiante.</span>}
    </div>
  );
}
