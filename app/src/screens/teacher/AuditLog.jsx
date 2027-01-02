import Empty from "../../components/Empty.jsx";
import { Fragment, useMemo, useState } from "react";
import FilterBar from "../../components/FilterBar.jsx";
import Rows from "../../components/Rows.jsx";
import { Select } from "../../components/Controls.jsx";
import { buildFeed } from "../../lib/colegio.js";
import "./colegio.css";

const KINDS = [["", "Todos los cambios"], ["admin", "Coordinación"], ["activity", "Actividades"], ["class", "Clases"], ["question", "Preguntas"], ["lesson", "Para proyectar"]];
const dayOf = (ms) => new Date(ms).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });

// Colegio › Quién hizo qué: permissions, invitations and settings changed by coordination, and the activities,
// classes and questions each teacher created, in one timeline.
export default function AuditLog({ audit, authorship, staff, courses, onOpenAssignment }) {
  const [kind, setKind] = useState("");
  const [who, setWho] = useState("");
  const feed = useMemo(() => buildFeed({ audit: audit ?? [], authorship, staff, courses }), [audit, authorship, staff, courses]);
  const list = feed.filter((e) => (!kind || e.kind === kind) && (!who || e.actor === who));
  const filters = (kind ? 1 : 0) + (who ? 1 : 0);
  return (
    <div className="al">
      <div className="lb">
        <span className="caption">{list.length} {list.length === 1 ? "registro" : "registros"}</span>
        <FilterBar active={filters}>
          <Select value={who} onChange={setWho} aria-label="Persona"><option value="">Todo el equipo</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</Select>
          <Select value={kind} onChange={setKind} aria-label="Tipo">{KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select>
        </FilterBar>
      </div>
      {audit === null && <p className="cg-help">Los cambios de permisos, invitaciones y ajustes se registran cuando se ejecute la migración 0020. Lo que cada docente crea ya aparece aquí.</p>}
      {list.length === 0 ? <Empty small title="Nada con estos filtros" action="Ver todo" onAction={() => { setKind(""); setWho(""); }} /> : (
        <div className="card hm-list">
          <Rows key={`${who}|${kind}`} items={list} first={12} step={30}>
            {(e, i) => (
              <Fragment key={e.id}>
                {(i === 0 || dayOf(list[i - 1].at) !== dayOf(e.at)) && <li className="au-day">{dayOf(e.at)}</li>}
                <li className="au-line">
                  <span><b>{e.who}</b> {e.assignmentId && onOpenAssignment ? <button type="button" className="link" onClick={() => onOpenAssignment(e.assignmentId)}>{e.text}</button> : e.text}</span>
                  <time>{new Date(e.at).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })}</time>
                </li>
              </Fragment>
            )}
          </Rows>
        </div>
      )}
    </div>
  );
}
