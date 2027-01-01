import { TourButton } from "../components/tour/Tour.jsx";
import { useMemo, useState } from "react";
import Bubbles from "../components/Bubbles.jsx";
import Icon from "../components/Icon.jsx";
import { OwlPeek } from "../components/Mascot.jsx";
import { ScoreRail } from "../components/Measures.jsx";
import HomeRow from "../components/HomeRow.jsx";
import { dueText } from "../components/TaskRow.jsx";
import { fmtInt } from "../lib/brand.js";
import { formatClock } from "../lib/exam.js";
import { loadHistory } from "../lib/local.js";
import { ALBUM_AREAS, albumOf, loadStuck } from "../lib/album.js";
import { nextSession, scoreSummary } from "../lib/simulacro.js";
import { firstSession } from "../components/ScoreCard.jsx";
import { activeAnnouncements } from "../lib/announcements.js";
import { PLUS_DAILY_QUESTIONS } from "../lib/practiceQuota.js";
import { daysUntil, loadGoal, xpToday } from "../lib/goal.js";
import { examAccess } from "../lib/freeLimits.js";
import { mergeTasks } from "../lib/condorTeacher.js";
import { practiceInsights, studentSubjects, studentTasks } from "../lib/student.js";
import { areaShort, contextColor, areaOf } from "../lib/teaching.js";
import { isOpenNow, whenLabel } from "../lib/live.js";

const DAYS = ["L", "M", "X", "J", "V", "S", "D"];

// Inicio answers one question: what do I do now? One green card with that, one list with whatever else is waiting, and
// one card with how it is going. Everything else is one tap away in the menu (Practicar, Progreso) and not repeated here.
// Progress is measured against the student's goal and past self, never against classmates.
export default function Home({ sims = null, exam, resumable, onContinue, onFirstPractice = null, onSetup, xpSession, assigned, classes, course, onStartAssigned, onLive, realName, signedOut, onGo, exams = [], onStartSession, liveGames = [], onJoinGame = null, announcements = [], waiting = null, extra = null, condor = null, onFriends = null, quota = null }) {
  const now = Date.now();
  const todayIndex = (new Date().getDay() + 6) % 7;
  const history = useMemo(() => loadHistory(), []);
  const ins = useMemo(() => practiceInsights(history, now), [history]); // eslint-disable-line react-hooks/exhaustive-deps
  const goal = useMemo(() => loadGoal(), []);
  const score = useMemo(() => scoreSummary(history), [history]);
  const real = ins.sessions > 0;
  const streak = real ? ins.streak : 0;
  const weekly = real ? ins.week : [0, 0, 0, 0, 0, 0, 0];
  const subjects = useMemo(() => (assigned ? studentSubjects({ classes, assignments: assigned.assignments, attempts: assigned.attempts, now }) : []), [assigned, classes]); // eslint-disable-line react-hooks/exhaustive-deps
  const teacherTasks = useMemo(() => (assigned ? studentTasks({ subjects, assignments: assigned.assignments, attempts: assigned.attempts, now }) : []), [subjects, assigned]); // eslint-disable-line react-hooks/exhaustive-deps
  // A student with no teacher gets Profesor Cóndor's tasks (lib/condorTeacher.js) in the same list.
  const tasks = condor ? mergeTasks(teacherTasks, condor.rows) : teacherTasks;
  const pending = tasks.filter((t) => t.status === "pending");
  const out = Boolean(quota && !quota.pass && quota.limit > 0 && quota.remaining === 0); // today's questions are used up
  // Before the very first practice the short first round leads (activation); Cóndor's tasks follow it. With no questions
  // left today, only a teacher's task can lead: those are never cut.
  const next = out || (!real && onFirstPractice) ? pending.find((t) => !t.a.condor) : pending[0];
  const today = xpToday(history, now) + (xpSession ?? 0);
  const left = daysUntil(goal.examDate, now);
  const stickers = useMemo(() => { const has = new Set(loadStuck()); return albumOf({ history, tasks, now }).got.filter((x) => !has.has(x.id)).length; }, [history, tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = score.latest?.global ?? null;
  const session = onStartSession ? nextSession(score.open, exams) ?? (score.latest ? null : firstSession(exams)) : null;

  const hero = resumable
    ? { kicker: "Sigue donde quedaste", title: resumable.scope === "all" ? "Examen completo" : resumable.scope, text: `${resumable.answered} de ${resumable.total} respondidas${resumable.mode === "timed" ? ` · ${formatClock(resumable.left)} restantes` : ""}`, cta: "Continuar", go: onContinue, done: resumable.answered, total: resumable.total }
    : next
      ? { kicker: next.a.condor ? "Tu primera tarea de hoy" : "Tu próxima tarea", title: next.a.title, area: next.subject?.area, text: [next.subject?.name, next.subject?.teacher, dueText(next.a.due_at, now)].filter(Boolean).join(" · "), cta: "Empezar", go: () => onStartAssigned(next.a) }
      : out
        ? { kicker: "Listo por hoy", title: `Hiciste tus ${fmtInt(quota.limit)} preguntas`, text: quota.plus ? "Mañana tienes otras." : `Mañana tienes otras. Con Plus son ${fmtInt(PLUS_DAILY_QUESTIONS)} al día.`, cta: quota.plus ? "Ver mi progreso" : "Ver Plus", go: () => onGo?.(quota.plus ? "progress" : "plans"), free: true }
      : !real && onFirstPractice
        ? { kicker: "Para empezar", title: "Tu primera práctica", text: "5 preguntas cortas del ICFES, de varias pruebas. Unos 5 minutos.", cta: "Empezar", go: onFirstPractice }
        : ins.weakest
          ? { kicker: ins.practicedToday ? "Ya practicaste hoy. Si quieres más" : "Para hoy", title: `Repasa ${areaShort(ins.weakest.name)}`, area: ins.weakest.name, text: `Es tu área con menos aciertos: ${ins.weakest.pct} %. Diez preguntas bastan.`, cta: "Practicar", go: () => onSetup({ scope: ins.weakest.name, mode: "practice" }) }
          : { kicker: ins.practicedToday ? "Ya practicaste hoy. Si quieres más" : "Para hoy", title: "Practica un rato", text: "Preguntas del ICFES con respuesta inmediata, sin tiempo.", cta: "Practicar", go: () => onSetup({ scope: "all", mode: "practice" }) };
  const rest = (next && !resumable ? pending.filter((t) => t !== next) : pending).filter((t) => !out || !t.a.condor);
  const news = activeAnnouncements(announcements);
  const used = quota && !quota.pass && quota.limit > 0 ? quota.limit - quota.remaining : 0;
  const taught = teacherTasks.length > 0;
  const colorOf = (id) => subjects.find((x) => x.courseIds.includes(id))?.color ?? null;
  const pctOf = (area) => ins.areas?.find((x) => x.name === area)?.pct;
  const pick = (area) => onSetup({ scope: area, mode: "practice" });

  return (
    <section className="home sh hm">
      <header className="home-head">
        <div className="greet">
          <h1>{realName ? `Hola, ${realName}` : "Hola"}</h1>
          {course && <span className="caption">Curso {course}</span>}
        </div>
        {onLive && classes?.length > 0 && (
          <button type="button" className="tl-live sh-live" data-tour="s-live" onClick={onLive} aria-label="Juego en vivo">
            <Icon name="bolt" size={15} /><span>Juego en vivo</span>
          </button>
        )}
        {signedOut && onGo && <button type="button" className="primary login-btn" onClick={() => onGo("login")}>Iniciar sesión</button>}
        {onFriends && <button type="button" className="ob-help sh-friends" data-tour="s-friends" onClick={onFriends} aria-label="Amigos" title="Amigos"><Icon name="users" size={18} /></button>}
        <TourButton className="sh-head-help" label="Ayuda" onClick={() => window.dispatchEvent(new CustomEvent("condor:student-tour"))} />
      </header>

      <div className="sh-hero card" data-tour="s-hero">
        <OwlPeek className="sh-peek" width={96} happy={ins.practicedToday} />
        <div className="sh-hero-text">
          <span className="label">{hero.kicker}</span>
          <strong>{hero.title}</strong>
          <span className="caption">{hero.text}</span>
        </div>
        <button type="button" className="primary" onClick={hero.go} disabled={!resumable && !next && !exam && !hero.free}>{hero.cta}</button>
        {hero.total ? <Bubbles total={hero.total} done={hero.done} label={`${hero.done} de ${hero.total} respondidas`} />
          : used > 0 && !out ? <span className="hm-left">{quota.remaining === 1 ? "Te queda 1 pregunta hoy" : `Te quedan ${fmtInt(quota.remaining)} preguntas hoy`}</span> : null}
      </div>

      <div className="hm-two">
        <section className="card hm-list" data-tour="s-tasks">
          <div className={taught || condor ? "hm-more" : "hm-more maybe"}>
            <div className="hm-title">
              <h2>También tienes</h2>
              {(taught || condor) && <button type="button" className="link" onClick={() => onGo?.("tasks")}>Todas tus tareas ({tasks.length})</button>}
            </div>
            <ul>
              {liveGames.map((g) => {
                const open = isOpenNow(g, now);
                return <HomeRow key={g.id} icon="bolt" color={contextColor(areaOf({ subject: g.subject, name: g.course_name }))} title={g.title || "Juego en vivo"} hot={open} disabled={!open || !onJoinGame} onClick={() => onJoinGame?.(g)}
                  sub={`${open ? "Abierto ahora, entra" : `Abre ${whenLabel(g.scheduled_at, now)}`} · juego en vivo`} />;
              })}
              {rest.slice(0, Math.max(2, 3 - liveGames.length)).map((t) => (
                <HomeRow key={t.a.id} icon={t.a.kind === "exam" ? "clock" : t.a.kind === "task" ? "pencil" : "book"} color={t.subject?.color} title={t.a.title} onClick={() => onStartAssigned(t.a)}
                  hot={Boolean(t.a.due_at) && new Date(t.a.due_at) - now < 2 * 864e5} sub={[dueText(t.a.due_at, now), t.subject?.name].filter(Boolean).join(" · ")} />
              ))}
              {news.slice(0, 2).map((n) => <News key={n.id} n={n} color={colorOf(n.course_id)} />)}
              {waiting}
              {stickers > 0 && rest.length + news.length + liveGames.length < 4 && <HomeRow icon="trophy" color="#FFD84D" title={stickers === 1 ? "Una lámina por pegar" : `${stickers} láminas por pegar`} sub="Tu álbum" onClick={() => onGo?.("achievements")} />}
              {signedOut && onGo && <HomeRow icon="user" color="#C8F04A" title="Guarda tu avance" sub="Hoy queda solo en este dispositivo" onClick={() => onGo("login")} />}
            </ul>
            <p className="hm-none">{condor?.rest ? "Hoy descansas: no hay tareas nuevas." : next && !resumable ? "Nada más: la de arriba es la única pendiente." : condor ? "Terminaste las tareas de hoy. Mañana hay otras." : "Estás al día: no tienes tareas pendientes."}</p>
          </div>
          {!taught && (
            <div className="hm-pick">
              <h2>Elige una prueba</h2>
              <div className="hm-areas">
                {ALBUM_AREAS.map((area) => (
                  <button key={area} type="button" style={{ "--c": contextColor(area) }} disabled={!exam} onClick={() => pick(area)}>
                    <b>{areaShort(area)}</b><span>{pctOf(area) == null ? "Sin empezar" : `${pctOf(area)} % de aciertos`}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="sh-ticket hm-me" aria-labelledby="hm-score">
          <div className="sh-tk-score">
            <h2 className="label" id="hm-score">{latest == null ? "Tu puntaje" : "Tu puntaje estimado"}</h2>
            <strong>{latest == null ? <>¿Cuánto <span className="cx-script">sacarías</span> hoy?</> : <>{latest}<small> de 500</small></>}</strong>
            <ScoreRail score={latest} target={goal.target} />
            <span className="sh-tk-foot">
              <span>{latest == null ? "Sale con las dos sesiones de un simulacro." : latest >= goal.target ? `Pasaste tu meta de ${goal.target}.` : `Te faltan ${goal.target - latest} puntos para tu meta.`}</span>
              {session && examAccess(sims, session.slug) === "locked" ? <button type="button" onClick={() => onGo?.("plans")}><Icon name="lock" size={15} strokeWidth={3} /> Abrir la Sesión {session.n} con Plus</button>
                : session ? <button type="button" onClick={() => onStartSession(session.slug)}>Hacer la Sesión {session.n} de {session.code}</button> : <button type="button" onClick={() => onGo?.("progress")}>Ver mi reporte</button>}
            </span>
          </div>
          <div className="hm-week" data-tour="s-goal">
            <div className="week-row mini" aria-hidden="true">
              {DAYS.map((d, i) => <span key={d + i} className={`day ${i <= todayIndex && weekly[i] > 0 ? (i === todayIndex ? "done today" : "done") : i === todayIndex ? "today" : "empty"}`}>{d}</span>)}
            </div>
            <p><b>{streak === 0 ? "Tu racha empieza hoy" : streak === 1 ? "1 día seguido" : `${streak} días seguidos`}</b><span>{today >= goal.dailyXp ? "Meta de hoy cumplida" : `Hoy ${fmtInt(today)} de ${goal.dailyXp} XP`}</span></p>
          </div>
          <button type="button" className="hm-days" data-tour="s-count" onClick={() => onGo?.("profile")}>
            {left == null ? "Pon la fecha de tu examen" : left < 0 ? "Ya presentaste el examen" : left === 0 ? "Hoy es tu Saber 11" : <span><b>{fmtInt(left)}</b> {left === 1 ? "día" : "días"} para tu Saber&nbsp;11</span>}
            <Icon name="right" size={18} strokeWidth={3} />
          </button>
        </section>
      </div>
      {extra}
    </section>
  );
}

// A teacher's announcement: the title in the list, the text when it is opened.
function News({ n, color }) {
  const [open, setOpen] = useState(false);
  return (
    <HomeRow icon={n.pinned ? "flag" : "bell"} color={color} title={n.title} sub={["Anuncio", n.author_name].filter(Boolean).join(" · ")} onClick={() => setOpen(!open)}>
      {open && <p className="hm-row-body">{n.body || "Sin más texto."}</p>}
    </HomeRow>
  );
}
