import { useMemo } from "react";
import { BetaNote } from "../components/Beta.jsx";
import { TourButton } from "../components/tour/Tour.jsx";
import Icon from "../components/Icon.jsx";
import { ScoreRail } from "../components/Measures.jsx";
import TaskRow, { dueText } from "../components/TaskRow.jsx";
import { fmtInt } from "../lib/brand.js";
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

// Inicio: one block says what to do now and where the student's score is against their own goal; the rest is plain lists.
// The analysis, the medals and the week live in Progreso; the calendar in Materias > Tareas. Never compared with classmates.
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
  const latest = score.latest?.global ?? null;
  const openGames = liveGames.filter((g) => isOpenNow(g, now));
  const laterGames = liveGames.filter((g) => !isOpenNow(g, now));
  const more = pending.filter((t) => t !== next || resumable).slice(0, 3);

  return (
    <section className="home hm">
      <header className="hm-top">
        <div>
          <h1>{realName ? `Hola, ${realName}` : "Prepara tu Saber 11"}</h1>
          <span className="caption">{course ? `Curso ${course}` : realName ? (independent ? "Práctica personal" : "Tu colegio") : "Sin cuenta: tu avance queda en este dispositivo"}</span>
        </div>
        <div className="hm-tools">
          {signedOut && onGo && <button type="button" className="primary login-btn" onClick={() => onGo("login")}>Iniciar sesión</button>}
          {onLive && <button type="button" className="hm-tool hm-live" data-tour="s-live" onClick={onLive} aria-label="Juego en vivo" title="Juego en vivo"><Icon name="play" size={18} /><span>Juego en vivo</span></button>}
          {onFriends && <button type="button" className="hm-tool" data-tour="s-friends" onClick={onFriends} aria-label="Amigos" title="Amigos"><Icon name="users" size={20} /></button>}
          <TourButton className="hm-tool" label="Ayuda" onClick={() => window.dispatchEvent(new CustomEvent("condor:student-tour"))} />
        </div>
      </header>

      {openGames.length > 0 && <LiveGames games={openGames} now={now} onJoin={onJoinGame} />}

      <div className="slab">
        <div className="slab-main" data-tour="s-hero">
          <span className="slab-kicker">{first.kicker}</span>
          <strong>{first.title}</strong>
          <span className="slab-text">{first.text}</span>
          {first.progress != null && <span className="slab-bar" aria-hidden="true"><span style={{ width: `${first.progress * 100}%` }} /></span>}
          <button type="button" className="slab-go" onClick={first.go} disabled={first.disabled}>{first.cta} <Icon name="arrow" size={18} strokeWidth={2.6} /></button>
        </div>
        <div className="slab-score">
          <span className="slab-kicker">{latest == null ? "Tu puntaje" : "Tu puntaje estimado"}</span>
          {latest == null ? <strong className="none">Aún sin medir</strong> : <strong>{latest}<small>de 500</small></strong>}
          <ScoreRail score={latest} target={goal.target} />
          <span className="slab-text">{latest == null ? "Sale con las dos sesiones de un simulacro." : latest >= goal.target ? "Pasaste tu meta." : `Te faltan ${goal.target - latest} puntos para tu meta.`}</span>
        </div>
      </div>

      <div className="hm-facts">
        <button type="button" className="hm-fact" data-tour="s-count" onClick={() => onGo?.("profile")}>
          {left == null || left < 0
            ? <><b className="txt">{left == null ? "Pon la fecha" : "Presentado"}</b><span>{left == null ? "de tu Saber 11" : "tu Saber 11"}</span></>
            : <><b>{left === 0 ? "Hoy" : fmtInt(left)}</b><span>{left === 0 ? "es tu Saber 11" : `${left === 1 ? "día" : "días"} para tu Saber 11`}</span></>}
        </button>
        <span className="hm-fact"><b>{streak}</b><span>{streak === 1 ? "día seguido" : "días seguidos"}</span></span>
        <span className="hm-fact"><b>{fmtInt(xp)}</b><span>XP en total</span></span>
        <div className="hm-goal" data-tour="s-goal">
          <span className="hm-goal-top"><strong>{goalPct >= 1 ? "Meta de hoy lograda" : "Meta de hoy"}</strong><b>{fmtInt(today)} de {goal.dailyXp} XP</b></span>
          <span className="hm-week" role="img" aria-label={`Meta de hoy: ${today} de ${goal.dailyXp} XP. Días con práctica esta semana: ${weekly.filter((v) => v > 0).length}`}>
            {DAYS.map((d, i) => <span key={d + i} className={i === todayIndex ? "now" : i > todayIndex ? "next" : ""}><i><span style={{ height: `${i === todayIndex ? goalPct * 100 : weekly[i] > 0 && i < todayIndex ? 100 : 0}%` }} /></i>{d}</span>)}
          </span>
        </div>
      </div>

      <div className="hm-grid">
        <div className="hm-col">
          {rest.length > 0 && <section className="hm-list">
            <h2>También hoy</h2>
            <ol>
              {rest.map((s, i) => (
                <li key={s.id} data-tour={i === 0 ? "s-quick" : undefined}>
                  <button type="button" className={s.done ? "hm-step done" : "hm-step"} onClick={s.go} disabled={s.disabled}>
                    <span><strong>{s.title}</strong><span className="caption">{s.done ? `${s.kicker}: listo` : s.text}</span></span>
                    <Icon name={s.done ? "check" : "right"} size={18} strokeWidth={2.6} />
                  </button>
                </li>
              ))}
            </ol>
          </section>}
          <StudentAnnouncements rows={activeAnnouncements(announcements)} limit={2} subjectOf={(id) => subjects.find((x) => x.courseIds.includes(id)) ?? null} />
          <BetaNote />
        </div>

        <div className="hm-col">
          {laterGames.length > 0 && <LiveGames games={laterGames} now={now} onJoin={onJoinGame} />}
          {!assigned ? (
            <div className="card sh-card sh-allclear">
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
                  <div><strong>{condor.rest ? "Hoy descansas" : "Estás al día"}</strong><span className="caption">{condor.rest ? "Profesor Cóndor no te deja tareas hoy: repasa tus notas y descansa." : "Terminaste las tareas de Cóndor de hoy. Mañana te deja las siguientes."}</span></div>
                </div>
              )}
            </div>
          )}
          {subjects.length > 0 && (
            <section className="hm-list" data-tour="s-subjects">
              <h2>Tus materias <button type="button" className="link" onClick={() => onGo?.("subjects")}>Ver materias</button></h2>
              <ol>
                {subjects.map((x) => (
                  <li key={x.id}><button type="button" className="hm-step subj" onClick={() => onOpenSubject?.(x.id)}>
                    <i className="key" style={{ background: x.color }} aria-hidden="true" />
                    <span><strong>{x.name}</strong><span className="caption">{x.pending > 0 ? `${x.pending} por hacer` : "Al día"}</span></span>
                    <b title="Resultado de tu última actividad">{x.last == null ? "—" : `${x.last} %`}</b>
                  </button></li>
                ))}
              </ol>
            </section>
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
