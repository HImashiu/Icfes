import Popup from "../components/Popup.jsx";
import Empty from "../components/Empty.jsx";
import ScreenHead, { AreaGlyph, PosterTabs } from "../components/ScreenHead.jsx";
import { useMemo, useState } from "react";
import MonthCalendar from "../components/MonthCalendar.jsx";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import TaskRow, { dueText } from "../components/TaskRow.jsx";
import { Select } from "../components/Controls.jsx";
import { usePhone } from "../components/PhoneScreen.jsx";
import { SubjectPhone, TasksPhone } from "./TasksPhone.jsx";
import { StudentAnnouncements } from "../components/Announcements.jsx";
import { activeAnnouncements } from "../lib/announcements.js";
import { loadHistory } from "../lib/local.js";
import { practiceInsights, studentEvents, studentSubjects, studentTasks, teacherLabel } from "../lib/student.js";
import { areaOf, areaShort, contextColor } from "../lib/teaching.js";
import { mergeTasks } from "../lib/condorTeacher.js";
import { daysUntil } from "../lib/goal.js";

const FILTERS = [
  { id: "all", label: "Todas" },
  { id: "pending", label: "Pendientes" },
  { id: "delivered", label: "Entregadas" },
  { id: "missed", label: "No entregadas" },
];
const GROUP_TITLE = { pending: "Pendientes", paper: "En papel, en el salón", scheduled: "Próximas", delivered: "Entregadas", missed: "Cerradas sin entregar" };
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

// Materias: one card per subject (with its teacher) and every task of every subject, with filters. A subject opens
// its own page. `tab` is "materias" or "tareas"; `subjectId` opens one subject.
export default function Subjects({ onGo, condor = null, onGoal, announcements = [], independent = false, liveGames = [], assigned, classes, course, tab, subjectId, onTab, onOpenSubject, onBack, onStartAssigned, onOpenAssigned, onPracticeArea, onLogin }) {
  const now = Date.now();
  const phone = usePhone();
  const subjects = useMemo(() => (assigned ? studentSubjects({ classes, assignments: assigned.assignments, attempts: assigned.attempts, now }) : []), [assigned, classes]); // eslint-disable-line react-hooks/exhaustive-deps
  const teacherTasks = useMemo(() => (assigned ? studentTasks({ subjects, assignments: assigned.assignments, attempts: assigned.attempts, now }) : []), [subjects, assigned]); // eslint-disable-line react-hooks/exhaustive-deps
  // A student with no teacher: Profesor Cóndor's tasks join the list (lib/condorTeacher.js).
  const tasks = condor ? mergeTasks(teacherTasks, condor.rows) : teacherTasks;
  const events = useMemo(() => (assigned ? studentEvents({ subjects, assignments: assigned.assignments, attempts: assigned.attempts, now }) : []), [subjects, assigned]); // eslint-disable-line react-hooks/exhaustive-deps
  const ins = useMemo(() => practiceInsights(loadHistory(), now), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!assigned) {
    return (
      <section className="subjects">
        <ScreenHead plain title="Materias" />
        <div className="card sh-allclear">
          <Mascot size={64} />
          <div><strong>Tus materias aparecen al iniciar sesión</strong><span className="caption">Con tu cuenta ves cada materia, tu práctica por área y, si un docente te agrega a su clase, sus tareas y tus notas.</span></div>
          {onLogin && <button type="button" className="primary" onClick={onLogin}>Iniciar sesión</button>}
        </div>
      </section>
    );
  }

  // Tasks only exist when a teacher has the student in a class. Without any (a student practising on their own, or
  // one whose school hasn't added them yet) the page is just the subjects: no Tareas tab, no course tile.
  const hasClass = Boolean(classes?.length) || tasks.length > 0 || Boolean(condor);
  const subject = subjectId ? subjects.find((s) => s.id === subjectId) : null;
  if (subject && phone) return <SubjectPhone subject={subject} who={<>{subject.teacher || subject.courseTeacher ? "Docente: " : subject.total ? "" : "Tu práctica: "}<b>{teacherLabel(subject, { independent })}</b>{subject.group ? ` · ${subject.group}` : ""}</>}
    tasks={tasks.filter((t) => t.subject?.id === subject.id)} areas={subject.area ? ins.areas.filter((a) => a.name === subject.area) : [...ins.areas].reverse()} announcements={activeAnnouncements(announcements, { courseIds: subject.courseIds })}
    now={now} onBack={onBack} onStart={onStartAssigned} onResult={onOpenAssigned} onPracticeArea={onPracticeArea} />;
  if (subject) return <SubjectPage onGo={onGo} independent={independent} announcements={activeAnnouncements(announcements, { courseIds: subject.courseIds })} subject={subject} tasks={tasks.filter((t) => t.subject?.id === subject.id)} ins={ins} now={now} onBack={onBack} onStartAssigned={onStartAssigned} onOpenAssigned={onOpenAssigned} onPracticeArea={onPracticeArea} />;

  const calendar = [
    ...events.map((e) => ({ ...e, onClick: () => { const a = assigned.assignments.find((x) => x.id === e.id); if (a) onStartAssigned(a); } })),
    ...liveGames.filter((g) => g.scheduled_at).map((g) => ({ id: g.id, at: g.scheduled_at, color: contextColor(areaOf({ subject: g.subject, name: g.course_name })), label: `Juego en vivo · ${g.title || "En vivo"}` })),
  ];

  return (
    <section className="subjects">
      <ScreenHead plain title={hasClass && tab === "tareas" ? "Tareas" : "Materias"}>
        {hasClass && <PosterTabs label="Materias o tareas" value={tab === "tareas" ? "tareas" : "materias"} onChange={onTab} tabs={[
          { id: "materias", label: "Materias" },
          { id: "tareas", label: "Tareas", note: tasks.filter((t) => t.status === "pending").length || null },
        ]} />}
      </ScreenHead>
      {hasClass && tab === "tareas"
        ? phone
          ? <TasksPhone tasks={tasks} calendar={calendar} now={now} rest={Boolean(condor?.rest)} note={condor && <CondorNote condor={condor} now={now} onGoal={onGoal} />} onStart={onStartAssigned} onResult={onOpenAssigned} />
          : <TaskList calendar={calendar} condor={condor} onGoal={onGoal} tasks={tasks} subjects={subjects} now={now} onStartAssigned={onStartAssigned} onOpenAssigned={onOpenAssigned} />
        : <SubjectGrid subjects={subjects} tasks={tasks} course={course} independent={independent} hasClass={hasClass} ins={ins} now={now} onOpenSubject={onOpenSubject} onTasks={() => onTab("tareas")} />}
      {!phone && hasClass && tab !== "tareas" && tasks.some((t) => t.status === "pending") && (
        <section className="sj-next">
          <div className="tk-title"><span>Lo que sigue</span></div>
          <div className="tk-group">{tasks.filter((t) => t.status === "pending").slice(0, 4).map((t) => <TaskRow key={t.a.id} t={t} onStart={onStartAssigned} onOpen={onOpenAssigned} now={now} />)}</div>
        </section>
      )}
    </section>
  );
}

function SubjectGrid({ subjects, tasks, course, independent, hasClass, ins, now, onOpenSubject, onTasks }) {
  if (!subjects.length) {
    return (
      <div className="card sh-allclear">
        <Mascot size={56} />
        <div><strong>Aún no tienes materias</strong><span className="caption">Aparecen cuando tu colegio te agrega a sus clases. Si ya debería estar, pídele a tu docente que revise que tu correo esté en la lista.</span></div>
      </div>
    );
  }
  const practice = Object.fromEntries(ins.areas.map((a) => [a.name, a]));
  return (
    <div className="sj-grid">
      {subjects.map((s) => {
        const mine = s.area ? practice[s.area] : null;
        return (
          <button key={s.id} type="button" className="card sj-card" style={{ "--c": s.color }} onClick={() => onOpenSubject(s.id)}>
            <AreaGlyph area={s.area} />
            <span className="sj-head">
              <strong>{s.name}</strong>
              <span className="sj-avg"><b>{s.last == null ? "—" : `${s.last} %`}</b><span className="caption">última actividad</span></span>
            </span>
            <span className="sj-teacher">
              <span className="sj-avatar" aria-hidden="true">{s.teacher ? initials(s.teacher.split(",")[0]) : "?"}</span>
              <span><span className="caption">{s.teacher || s.courseTeacher ? "Docente" : hasClass ? "Sin clase propia" : "Tu práctica"}</span><b>{teacherLabel(s, { independent })}</b></span>
            </span>
            <span className="td-spark sj-spark" aria-hidden="true">{(s.series.length ? s.series : [0]).map((v, i) => <span key={i} style={{ height: `${Math.max(8, v)}%`, background: s.color, opacity: i === s.series.length - 1 ? 1 : 0.45 }} />)}</span>
            <span className="sj-foot">
              {s.next ? <span className="sh-due">{s.pending} pendiente{s.pending === 1 ? "" : "s"} · {dueText(s.next.due_at, now).toLowerCase()}</span> : <span className="caption">{s.total ? `Al día · ${s.done}/${s.total} entregadas` : s.avg != null ? "Nota según tus simulacros" : hasClass ? "Sin tareas aún" : mine ? "Según tu práctica" : "Toca para practicar"}</span>}
              {mine?.enough && <span className="caption">Tu práctica: {mine.pct} %</span>}
            </span>
          </button>
        );
      })}
      {hasClass && <CourseCard tasks={tasks} course={course} now={now} onTasks={onTasks} />}
    </div>
  );
}

// The last tile of the grid: the whole course at a glance (all subjects together) and the way to every task.
function CourseCard({ tasks, course, now, onTasks }) {
  const pending = tasks.filter((t) => t.status === "pending");
  const scored = tasks.filter((t) => t.pct != null);
  const week = pending.filter((t) => t.a.due_at && new Date(t.a.due_at) - now < 7 * 864e5).length;
  return (
    <button type="button" className="card sj-card sj-course-card" onClick={onTasks}>
      <span className="sj-head"><strong>{course ? `Curso ${course}` : "Todas tus materias"}</strong><Icon name="right" /></span>
      <span className="sj-course-stats">
        <span><b>{pending.length}</b><span className="caption">pendientes</span></span>
        <span><b>{week}</b><span className="caption">cierran esta semana</span></span>
        <span><b>{scored.length ? `${Math.round(scored.reduce((a, t) => a + t.pct, 0) / scored.length)} %` : "—"}</b><span className="caption">promedio</span></span>
      </span>
      <span className="caption">Ver todas las tareas, con filtros por materia</span>
    </button>
  );
}

function TaskList({ calendar, condor, onGoal, tasks, subjects, now, onStartAssigned, onOpenAssigned }) {
  const [filter, setFilter] = useState("all");
  const [subject, setSubject] = useState("");
  const shown = tasks.filter((t) => (filter === "all" || t.status === filter || (filter === "pending" && (t.status === "scheduled" || t.status === "paper"))) && (!subject || t.subject?.id === subject));
  const groups = ["pending", "paper", "scheduled", "delivered", "missed"].map((g) => [g, shown.filter((t) => t.status === g)]).filter(([, l]) => l.length);
  const inFilter = (t, id) => id === "all" || t.status === id || (id === "pending" && (t.status === "scheduled" || t.status === "paper"));
  const count = (id) => tasks.filter((t) => inFilter(t, id) && (!subject || t.subject?.id === subject)).length;
  const [all, setAll] = useState(false); // the finished ones are many: six first
  // Filters only when there is something to filter: finished tasks, or many of several subjects.
  const chips = FILTERS.filter((f) => f.id === "all" || tasks.some((t) => inFilter(t, f.id)));
  const named = subjects.filter((x) => tasks.some((t) => t.subject?.id === x.id));
  return (
    <>
      {condor?.rest && <p className="tk-rest">Hoy descansas: Profesor Cóndor no dejó tareas nuevas.</p>}
      {(chips.length > 2 || (named.length > 1 && tasks.length > 5)) && (
        <div className="sj-filters">
          {chips.length > 2 && <div className="chips" role="radiogroup" aria-label="Filtrar tareas">
            {chips.map((f) => <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} className={filter === f.id ? "chip on" : "chip"} onClick={() => setFilter(f.id)}>{f.label} <span className="seg-n">{count(f.id)}</span></button>)}
          </div>}
          {named.length > 1 && tasks.length > 5 && <Select value={subject} onChange={setSubject} aria-label="Materia">
            <option value="">Todas las materias</option>
            {named.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>}
        </div>
      )}
      <div className={calendar.length ? "tk-grid" : "tk-grid solo"}><div className="tk-list">
      {groups.length === 0 && (tasks.length === 0
        ? <Empty title="Ninguna tarea por ahora" pose="happy">Cuando un docente te asigne algo, aparece aquí con su fecha.</Empty>
        : <Empty title="Nada con ese filtro" action="Ver todas" onAction={() => { setFilter("all"); setSubject(""); }}>Tus otras tareas siguen ahí.</Empty>)}
      {groups.map(([g, list]) => (
        <div key={g} className={`tk-group is-${g}`}>
          <div className="tk-title"><span>{GROUP_TITLE[g]}</span><b>{list.length}</b></div>
          {(all || !["delivered", "missed"].includes(g) || list.length < 8 ? list : list.slice(0, 6)).map((t) => <TaskRow key={t.a.id} t={t} onStart={onStartAssigned} onOpen={onOpenAssigned} now={now} />)}
          {!all && ["delivered", "missed"].includes(g) && list.length >= 8 && <button type="button" className="secondary tk-more" onClick={() => setAll(true)}>Ver las {list.length}</button>}
        </div>
      ))}
      {condor && <CondorNote condor={condor} now={now} onGoal={onGoal} />}
      </div>
      {calendar.length > 0 && <div className="tk-month">
        <div className="card sh-card"><MonthCalendar events={calendar} emptyText="No tienes entregas este mes." /></div>
      </div>}</div>
    </>
  );
}

// Who leaves these tasks and how it decides, in one line under the list: the goal it plans for and, for whoever asks,
// the rules in plain words (no model behind it, the same answers always give the same tasks).
function CondorNote({ condor, now, onGoal }) {
  const [open, setOpen] = useState(false);
  const left = daysUntil(condor.goal.examDate, now);
  const weak = condor.needs.filter((n) => n.gap != null && n.gap > 0).sort((a, b) => b.gap - a.gap)[0];
  const diag = condor.needs.filter((n) => n.diagnostic);
  return (
    <div className="tk-note">
      <p>Las deja Profesor Cóndor para tu meta de {condor.goal.target}: {condor.perDay} preguntas al día{left != null && left >= 0 ? `, a ${left} ${left === 1 ? "día" : "días"} del examen` : ""}.</p>
        {open && (
          <Popup title="Cómo decido tus tareas" onClose={() => setOpen(false)}>
          <ul className="condor-rules">
            <li>{diag.length ? `Primero mido ${diag.map((n) => areaShort(n.name)).join(", ")}: necesito al menos 10 respuestas tuyas en cada área.` : weak ? `Tu área con más distancia a la meta es ${areaShort(weak.name)} (${weak.pct} %, la meta pide ${weak.goalPct} %): aparece más días.` : "Vas cerca de tu meta en todas las áreas: subo el nivel de las preguntas."}</li>
            <li>Las preguntas nuevas van a tu nivel: si aciertas poco, empiezo por las fáciles; si aciertas mucho, por las difíciles.</li>
            <li>Cada pregunta que fallas vuelve a los 1, 3, 7 y 14 días hasta que la aciertes cuatro veces.</li>
            <li>{condor.help}</li>
            <li>Las tareas usan tus preguntas de práctica del día. Lo que no hagas hoy no se acumula.</li>
          </ul>
          </Popup>
        )}
        <span className="condor-actions">
          <button type="button" className="link" onClick={() => setOpen(true)}>Cómo decido tus tareas</button>
          {onGoal && <button type="button" className="link" onClick={onGoal}>Cambiar mi meta</button>}
        </span>
    </div>
  );
}

function SubjectPage({ onGo, independent, announcements, subject: s, tasks, ins, now, onBack, onStartAssigned, onOpenAssigned, onPracticeArea }) {
  const pending = tasks.filter((t) => t.status === "pending" || t.status === "scheduled" || t.status === "paper");
  const done = tasks.filter((t) => t.status === "delivered" || t.status === "missed");
  const areas = s.area ? ins.areas.filter((a) => a.name === s.area) : [...ins.areas].reverse();
  const area = s.area ? areas[0] : null;
  const scored = done.filter((t) => t.pct != null).reverse();
  return (
    <section className="subjects sp-page" style={{ "--c": s.color }}>
      <ScreenHead title={s.name} tone={s.color} onBack={onBack} backLabel="Volver a materias" owl={false} glyph={<AreaGlyph area={s.area} className="ph-glyph" />}
        sub={<>{s.teacher || s.courseTeacher ? "Docente: " : s.total ? "" : "Tu práctica: "}<b>{teacherLabel(s, { independent })}</b>{s.group ? ` · ${s.group}` : ""}</>}>
        <div className="ph-facts">
          <span><b>{s.last == null ? "—" : `${s.last} %`}</b> última actividad</span>
          <span><b>{s.done}/{s.total}</b> entregadas</span>
          <span><b>{area?.enough ? `${area.pct} %` : "—"}</b> {s.area ? "tu práctica" : "práctica"}</span>
        </div>
        {s.area && <button type="button" className="primary ph-go" onClick={() => onPracticeArea(s.area)}>Practicar {areaShort(s.area)}</button>}
      </ScreenHead>

      <div className="sh-grid">
        <div className="sh-col">
          <StudentAnnouncements rows={announcements} title="Anuncios de la materia" />
          <div className="card sh-card">
            <div className="section-head"><span className="label">Por hacer</span><span className="caption">{pending.length}</span></div>
            {pending.length ? pending.map((t) => <TaskRow key={t.a.id} t={t} onStart={onStartAssigned} onOpen={onOpenAssigned} now={now} showSubject={false} />)
              : <Empty small pose="happy" title="Nada pendiente" action={s.area ? "Practicar un rato" : null} onAction={() => onPracticeArea(s.area)}>Estás al día en {s.name}.</Empty>}
          </div>
          <div className="card sh-card">
            <div className="section-head"><span className="label">Entregadas y cerradas</span><span className="caption">{done.length}</span></div>
            {done.length ? done.map((t) => <TaskRow key={t.a.id} t={t} onStart={onStartAssigned} onOpen={onOpenAssigned} now={now} showSubject={false} />)
              : <Empty small title="Aún sin entregas">Cuando entregues una tarea de {s.name}, aquí queda tu nota.</Empty>}
          </div>
        </div>
        <div className="sh-col">
          {scored.length > 1 && (
            <div className="card sh-card">
              <div className="section-head"><span className="label">Tus notas en orden</span><span className="caption">de la primera a la última</span></div>
              <div className="sjp-bars">
                {scored.map((t) => <span key={t.a.id} title={`${t.a.title}: ${t.pct} %`} style={{ height: `${Math.max(6, t.pct)}%` }}><i>{t.pct}</i></span>)}
              </div>
            </div>
          )}
          <div className="card sh-card">
            <div className="section-head"><span className="label">{s.area ? `Tu práctica en ${areaShort(s.area)}` : "Tu práctica por área"}</span></div>
            {areas.length === 0 && <span className="caption">Cuando practiques {s.area ? areaShort(s.area) : "un área"}, aquí ves tus aciertos y cómo vas cambiando.</span>}
            {areas.map((a) => (
              <button key={a.name} type="button" className="sjp-area" onClick={() => onPracticeArea(a.name)}>
                <span className="dot" style={{ background: contextColor(a.name) }} />
                <span className="sjp-area-main"><strong>{areaShort(a.name)}</strong><span className="caption">{a.answered} preguntas · {a.sessions} {a.sessions === 1 ? "vez" : "veces"}</span></span>
                <span className="td-spark" aria-hidden="true">{a.series.map((v, i) => <span key={i} style={{ height: `${Math.max(8, v)}%`, background: a.color, opacity: i === a.series.length - 1 ? 1 : 0.45 }} />)}</span>
                <b>{a.pct} %</b>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
