import HomeRow from "./HomeRow.jsx";
import { fmtDuration } from "../lib/studentRun.js";

const names = (list) => `${list.slice(0, 4).map((e) => e.name).join(", ")}${list.length > 4 ? ` y ${list.length - 4} más` : ""}`;

// Hoy › Esta semana: what happened from Monday to today next to the week before, who it is about (each line opens the
// list of those students) and what closes this week.
export default function WeekSummary({ week, courseName, onOpenStudents, onOpenActivity, onOpenQueue }) {
  const from = new Date(week.from).toLocaleDateString("es-CO", { day: "numeric", month: "long" });
  const diff = week.deliveries - week.prevDeliveries;
  const people = [
    week.quiet.length > 0 && { icon: "clock", color: "#FFB547", title: `${week.quiet.length} no han entregado nada`, sub: names(week.quiet), onClick: () => onOpenStudents({ work: "quiet7" }) },
    week.worried.length > 0 && { icon: "flag", color: "#FF8A7A", title: `${week.worried.length} bajaron o van con promedio bajo`, sub: names(week.worried), onClick: () => onOpenStudents({ alert: "any", sort: "attention" }) },
    week.improved.length > 0 && { icon: "check", color: "#5ED3B4", title: `${week.improved.length} mejoraron`, sub: names(week.improved), onClick: () => onOpenStudents({ alert: "up" }) },
    week.followUpsDue.length > 0 && { icon: "user", color: "#C79BFF", title: `${week.followUpsDue.length} ${week.followUpsDue.length === 1 ? "seguimiento" : "seguimientos"} para esta semana`, sub: names(week.followUpsDue), onClick: onOpenQueue },
  ].filter(Boolean);
  return (
    <>
      <section className="td-nums st-nums" aria-label={`Desde el lunes ${from}`}>
        <span><b>{week.deliveries}</b><span>{week.deliveries === 1 ? "entrega" : "entregas"}</span><small>{diff === 0 ? "Igual que la semana pasada" : `${Math.abs(diff)} ${diff > 0 ? "más" : "menos"} que la semana pasada`}</small></span>
        <span><b>{week.active}/{week.students}</b><span>estudiantes activos</span><small>Entregaron algo desde el lunes {from}</small></span>
        <span><b>{week.avgPct == null ? "—" : `${week.avgPct} %`}</b><span>promedio</span><small>{week.avgPct == null ? "Sin entregas aún" : week.prevAvgPct == null ? "De lo entregado" : `La semana pasada, ${week.prevAvgPct} %`}</small></span>
        {week.secs > 0 && <span><b>{fmtDuration(week.secs)}</b><span>de práctica</span><small>Sumando a todos</small></span>}
      </section>
      <div className={people.length && week.due.length ? "d-two" : ""}>
        {people.length > 0 && <section className="card hm-list"><h2>Estudiantes</h2><ul>{people.map((p) => <HomeRow key={p.title} {...p} />)}</ul></section>}
        {week.due.length > 0 && (
          <section className="card hm-list">
            <h2>Cierran esta semana</h2>
            <ul>{week.due.map((d) => <HomeRow key={d.id} icon="book" color="#8AB4FF" title={d.title} sub={`${courseName(d.courseId)} · ${new Date(d.due).toLocaleDateString("es-CO", { weekday: "long", day: "numeric" })}`} end={<><b>{d.done}</b><small>de {d.expected}</small></>} onClick={() => onOpenActivity(d.id)} />)}</ul>
          </section>
        )}
      </div>
      {week.deliveries === 0 && week.due.length === 0 && <p className="caption">Semana tranquila: nada entregado ni por vencer todavía.</p>}
    </>
  );
}
