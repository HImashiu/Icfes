import { useState } from "react";
import { Select } from "../components/Controls.jsx";
import Empty from "../components/Empty.jsx";
import HomeRow from "../components/HomeRow.jsx";
import MonthCalendar from "../components/MonthCalendar.jsx";
import PhoneScreen from "../components/PhoneScreen.jsx";
import ScreenHead from "../components/ScreenHead.jsx";
import { StudentAnnouncements } from "../components/Announcements.jsx";
import { dayText, dueText, iconOf, isUrgent, taskMeta } from "../components/TaskRow.jsx";
import { effectiveMax } from "../lib/assignments.js";
import { areaShort, contextColor } from "../lib/teaching.js";

// Tareas and the page of a subject on a phone: what is pending, one line each, and everything else behind its own
// screen (the finished ones, the calendar, the notices). A task opens its screen first: starting it may start a clock.

const isTodo = (t) => ["pending", "paper", "scheduled"].includes(t.status);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const average = (list) => { const p = list.filter((t) => t.pct != null); return p.length ? Math.round(p.reduce((a, t) => a + t.pct, 0) / p.length) : null; };
const canRepeat = (t) => t.status === "delivered" && t.left > 0 && t.state === "active";
const canOpen = (t) => t.status === "delivered" && (!t.a.condor || Boolean(t.a.historyId));

function when(t, now) {
  if (t.status === "scheduled") return `Abre ${dayText(t.a.opens_at)}`;
  if (t.status === "paper") return "En papel, en el salón";
  if (t.status === "missed") return t.a.due_at ? `Cerró ${dayText(t.a.due_at)}` : "No entregada";
  return dueText(t.a.due_at, now);
}

// One task in one line. Pending: when it closes; finished: how it went.
function TaskLine({ t, now, showSubject, onOpen }) {
  const done = t.status === "delivered";
  const from = showSubject && t.subject?.name;
  const sub = done ? from || taskMeta(t.a) : [from, when(t, now)].filter(Boolean).join(" · ");
  return <HomeRow icon={iconOf(t.a)} color={t.subject?.color} title={t.a.title} sub={sub} hot={t.status === "pending" && isUrgent(t, now)}
    disabled={done && !canOpen(t) && !canRepeat(t)} end={done && t.pct != null ? <b>{t.pct} %</b> : null} onClick={onOpen} />;
}

// The screen of one task: what it is, when it closes, and the one thing to do.
function TaskScreen({ t, now, onClose, onStart, onResult }) {
  const { a, subject } = t;
  const facts = [
    ["Materia", subject?.name],
    ["Docente", subject?.teacher],
    ["Qué es", taskMeta(a)],
    t.status === "delivered" ? ["Intentos", effectiveMax(a) ? `${t.used} de ${effectiveMax(a)}` : null] : [t.status === "missed" ? "Estado" : "Cuándo", t.status === "missed" ? `No entregada · ${when(t, now)}` : when(t, now)],
  ].filter(([, v]) => v);
  return (
    <PhoneScreen title={a.title} onClose={onClose} className="ts" footer={(leave) => (t.status === "pending" && onStart
      ? <button type="button" className="primary" onClick={() => leave(() => onStart(a))}>Empezar</button>
      : t.status === "delivered" && <>
        {canRepeat(t) && onStart && <button type="button" className="secondary" onClick={() => leave(() => onStart(a))}>Otro intento</button>}
        {canOpen(t) && onResult && <button type="button" className="primary" onClick={() => leave(() => onResult(a))}>Ver resultado</button>}
      </>)}>
      {t.pct != null && <p className="ts-pct" style={{ "--c": subject?.color }}><b>{t.pct} %</b><span>de aciertos</span></p>}
      <dl className="ts-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {t.why && <p className="ts-why">{t.why}</p>}
    </PhoneScreen>
  );
}

// The finished ones (or the ones never handed in), all of them, by subject if wanted.
function FinishedScreen({ title, tasks, now, showSubject = true, onClose, onOpen }) {
  const [subject, setSubject] = useState("");
  const [n, setN] = useState(15);
  const names = [...new Map(tasks.filter((t) => t.subject).map((t) => [t.subject.id, t.subject])).values()];
  const list = tasks.filter((t) => !subject || t.subject?.id === subject);
  return (
    <PhoneScreen title={title} onClose={onClose} className="ts">
      {(leave) => <>
        {showSubject && names.length > 1 && tasks.length > 5 && <Select value={subject} onChange={setSubject} aria-label="Materia">
          <option value="">Todas las materias</option>
          {names.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </Select>}
        <ul className="ts-rows">{list.slice(0, n).map((t) => <TaskLine key={t.a.id} t={t} now={now} showSubject={showSubject && !subject} onOpen={() => onOpen(t, leave)} />)}</ul>
        {list.length > n && <button type="button" className="secondary" onClick={() => setN(list.length)}>Ver las {list.length}</button>}
      </>}
    </PhoneScreen>
  );
}

// What opens from a list of tasks: one task, the finished ones, the ones not handed in. Shared by Tareas and a subject.
function useTaskScreens({ tasks, now, showSubject, onStart, onResult }) {
  const [open, setOpen] = useState(null); // "delivered" | "missed"
  const [task, setTask] = useState(null);
  const pick = (t, leave = (then) => then()) => {
    if (canOpen(t) && !canRepeat(t)) leave(() => onResult?.(t.a)); // nothing to choose: straight to how it went
    else setTask(t);
  };
  const of = (s) => tasks.filter((t) => t.status === s);
  const screens = <>
    {open && <FinishedScreen title={open === "missed" ? "No entregadas" : "Entregadas"} tasks={of(open)} now={now} showSubject={showSubject} onClose={() => setOpen(null)} onOpen={pick} />}
    {task && <TaskScreen t={task} now={now} onClose={() => setTask(null)} onStart={onStart} onResult={onResult} />}
  </>;
  const avg = average(of("delivered"));
  const doors = <>
    {of("delivered").length > 0 && <HomeRow icon="check" color="#5FD3B3" title="Entregadas" sub={[plural(of("delivered").length, "tarea", "tareas"), avg != null && `promedio ${avg} %`].filter(Boolean).join(" · ")} onClick={() => setOpen("delivered")} />}
    {of("missed").length > 0 && <HomeRow icon="x" color="#FF8FC2" title="No entregadas" sub={`${plural(of("missed").length, "tarea cerrada", "tareas cerradas")}`} onClick={() => setOpen("missed")} />}
  </>;
  return { pick, doors, screens };
}

function Todo({ tasks, now, showSubject, pick }) {
  const list = tasks.filter(isTodo);
  return list.length > 0 && <div className="card hm-list task-list"><ul>{list.map((t) => <TaskLine key={t.a.id} t={t} now={now} showSubject={showSubject} onOpen={() => pick(t)} />)}</ul></div>;
}

export function TasksPhone({ tasks, calendar, now, rest, note, onStart, onResult }) {
  const [month, setMonth] = useState(false);
  const { pick, doors, screens } = useTaskScreens({ tasks, now, showSubject: true, onStart, onResult });
  return (
    <>
      {rest && <p className="tk-rest">Hoy descansas: Profesor Cóndor no dejó tareas nuevas.</p>}
      {tasks.length === 0 && <Empty title="Ninguna tarea por ahora" pose="happy">Cuando un docente te asigne algo, aparece aquí con su fecha.</Empty>}
      {tasks.length > 0 && !rest && !tasks.some(isTodo) && <div className="tk-clear"><b>Nada pendiente</b><span>Cuando te asignen algo, aparece aquí.</span></div>}
      <Todo tasks={tasks} now={now} showSubject pick={pick} />
      {(tasks.some((t) => !isTodo(t)) || calendar.length > 0) && <div className="card hm-list"><ul>
        {doors}
        {calendar.length > 0 && <HomeRow icon="grid" color="#8AB4FF" title="Calendario" sub="Qué cierra cada día" onClick={() => setMonth(true)} />}
      </ul></div>}
      {note}
      {screens}
      {month && <PhoneScreen title="Calendario" onClose={() => setMonth(false)}><MonthCalendar events={calendar} emptyText="No tienes entregas este mes." /></PhoneScreen>}
    </>
  );
}

export function SubjectPhone({ subject: s, who, tasks, areas, announcements, now, onBack, onStart, onResult, onPracticeArea }) {
  const [news, setNews] = useState(false);
  const { pick, doors, screens } = useTaskScreens({ tasks, now, showSubject: false, onStart, onResult });
  const mine = s.area ? areas[0] : null;
  return (
    <section className="subjects sp-phone" style={{ "--c": s.color }}>
      <ScreenHead plain title={s.name} inner={{ title: s.name, onBack, backLabel: "Volver a materias" }} />
      <p className="sp-who">{who}</p>
      {s.area && <button type="button" className="primary" onClick={() => onPracticeArea(s.area)}>Practicar {areaShort(s.area)}</button>}
      <Todo tasks={tasks} now={now} showSubject={false} pick={pick} />
      <div className="card hm-list"><ul>
        {announcements.length > 0 && <HomeRow icon="bell" color="#FFD84D" title="Anuncios" sub={announcements[0].title} end={announcements.length > 1 ? <b>{announcements.length}</b> : null} onClick={() => setNews(true)} />}
        {doors}
        {mine?.enough && <HomeRow icon="chart" color={s.color} title="Tu práctica" sub={plural(mine.answered, "pregunta", "preguntas")} end={<b>{mine.pct} %</b>} disabled />}
        {!s.area && areas.map((a) => <HomeRow key={a.name} icon="pencil" color={contextColor(a.name)} title={`Practicar ${areaShort(a.name)}`} sub={plural(a.answered, "pregunta", "preguntas")} end={<b>{a.pct} %</b>} onClick={() => onPracticeArea(a.name)} />)}
      </ul></div>
      {!tasks.length && <p className="caption">{s.total ? "" : "Cuando un docente te asigne una tarea de esta materia, aparece aquí."}</p>}
      {screens}
      {news && <PhoneScreen title="Anuncios" onClose={() => setNews(false)}><StudentAnnouncements rows={announcements} title={null} /></PhoneScreen>}
    </section>
  );
}
