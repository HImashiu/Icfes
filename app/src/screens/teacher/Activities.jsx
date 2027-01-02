import { useMedia } from "../../lib/media.js";
import PhoneScreen from "../../components/PhoneScreen.jsx";
import Empty from "../../components/Empty.jsx";
import { createPortal } from "react-dom";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import FilterBar from "../../components/FilterBar.jsx";
import HomeRow from "../../components/HomeRow.jsx";
import Icon from "../../components/Icon.jsx";
import Rows from "../../components/Rows.jsx";
import { Select } from "../../components/Controls.jsx";
import { assignmentState, scorePct, whoOf } from "../../lib/assignments.js";
import "./time.css";
import { areaColor } from "../../lib/brand.js";
import { PRESETS } from "../../lib/teacherRoutes.js";
import { areaOf, areaShort, groupOf } from "../../lib/teaching.js";

const shortDate = (iso) => new Date(iso).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" });
const KIND_ICON = { task: "pencil", homework: "book", exam: "clock" };
export const KIND_NAME = { task: "Práctica en clase", homework: "Tarea", exam: "Simulacro" };
const STATE_LABEL = { active: "Abierta", scheduled: "Programada", closed: "Cerrada", draft: "Borrador" };
const MIXED = "Varias áreas";

// The tabs of Actividades that list one kind, with what that kind is for and the preset its "Nueva" button opens.
export const KIND_TABS = {
  tareas: { kind: "homework", title: "Tareas", help: "Para resolver en casa antes de la fecha de entrega. Corrección inmediata y pistas si las permites.", preset: "tarea", cta: "Nueva tarea" },
  practicas: { kind: "task", title: "Prácticas en clase", help: "Para resolver en el salón, en el celular o el computador, mientras explicas. No cuentan como simulacro.", preset: "practica", cta: "Nueva práctica" },
  simulacros: { kind: "exam", title: "Simulacros", help: "Con tiempo y un solo intento, en línea o en papel. Son los que más se parecen al examen real.", preset: "simulacro", cta: "Nuevo simulacro" },
};

export const isPaper = (a) => a?.delivery === "paper";
const subjectOf = (a, byCourse) => {
  const c = byCourse[a.course_id];
  return (c && areaOf(c)) || (a.scope && a.scope !== "all" ? a.scope : MIXED);
};

// Actividades › Asignadas: one line per activity (what it is, for whom, how many delivered); the kind, the class and
// the subject are filters. The addresses tareas, practicas and simulacros open it with the kind already chosen.
export function ActivityList({ courses, assignments, contextName, go, loaded, kind = null, api = null, members = null }) {
  const [tab, setTab] = useState("open");
  // Delivery and average on every line, so the teacher sees who is behind without opening each activity.
  const [attempts, setAttempts] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!api?.reportAttempts) return undefined;
    api.reportAttempts().then((a) => alive && setAttempts(a ?? []), () => alive && setAttempts(null));
    return () => { alive = false; };
  }, [api]);
  const progress = activityProgress(assignments, members, attempts);
  const [space, setSpace] = useState("");
  const [subject, setSubject] = useState("");
  const kindTab = Object.keys(KIND_TABS).find((k) => KIND_TABS[k].kind === kind);
  const info = kindTab ? KIND_TABS[kindTab] : null;
  const byCourse = Object.fromEntries(courses.map((c) => [c.id, c]));
  const ofKind = assignments.filter((a) => !kind || a.kind === kind || (kind === "homework" && !a.kind));
  const subjects = [...new Set(assignments.map((a) => subjectOf(a, byCourse)))].sort((x, y) => (x === MIXED) - (y === MIXED) || x.localeCompare(y, "es"));
  const list = ofKind.filter((a) => (!space || a.course_id === space) && (!subject || subjectOf(a, byCourse) === subject));
  const open = list.filter((a) => ["active", "scheduled"].includes(assignmentState(a)));
  const closed = list.filter((a) => ["closed", "draft"].includes(assignmentState(a)));
  const shown = tab === "open" ? open : closed;
  const on = [kind, space, subject].filter(Boolean).length;

  return (
    <section className="al">
      <div className="lb">
        <div className="segmented small" role="tablist" aria-label="Estado">
          {[["open", "Abiertas", open.length], ["closed", "Cerradas", closed.length]].map(([id, label, n]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "seg active" : "seg"} onClick={() => setTab(id)}>{label} <span className="seg-n">{n}</span></button>
          ))}
        </div>
        <FilterBar active={on}>
          <Select aria-label="Tipo" value={kindTab ?? ""} onChange={(v) => go({ section: "actividades", tab: v || "lista" })}><option value="">Todos los tipos</option>{Object.entries(KIND_TABS).map(([id, k]) => <option key={id} value={id}>{k.title}</option>)}</Select>
          {courses.length > 1 && <Select aria-label="Clase" value={space} onChange={setSpace}><option value="">Todas las clases</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
          {subjects.length > 1 && <Select aria-label="Materia" value={subject} onChange={setSubject}><option value="">Todas las materias</option>{subjects.map((s) => <option key={s} value={s}>{areaShort(s)}</option>)}</Select>}
        </FilterBar>
      </div>
      {loaded && shown.length === 0 && (
        <div className="card t-card">
          <Empty title={tab === "open" ? `Sin ${info ? info.title.toLowerCase() : "actividades"} ${info?.kind === "exam" ? "abiertos" : "abiertas"}` : "Nada cerrado todavía"}
            action={info?.cta ?? "Crear una actividad"} onAction={() => go({ section: "actividades", tab: "nueva", ...(info ? { preset: info.preset } : {}) })}>
            {tab === "open" ? `Lo que asignes en ${contextName} aparece aquí con sus entregas.` : "Cuando se cumple la fecha de una actividad, pasa a esta lista con sus resultados."}
          </Empty>
        </div>
      )}
      {shown.length > 0 && (
        <div className="card hm-list al-list">
          <Rows key={`${tab}|${kind}|${space}|${subject}`} items={shown} first={10}>{(a) => <ActivityRow key={a.id} a={a} course={byCourse[a.course_id]} go={go} prog={progress?.get(a.id)} />}</Rows>
        </div>
      )}
    </section>
  );
}

// Per activity: how many of its class delivered and their average (preliminary key). null until both lists arrive.
export function activityProgress(assignments, members, attempts) {
  if (!members || !attempts) return null;
  const students = new Map();
  for (const m of members) if (m.role === "student") students.set(m.course_id, (students.get(m.course_id) ?? 0) + 1);
  const by = new Map();
  for (const t of attempts) {
    if (!t.submitted_at || !t.assignment_id) continue;
    const who = whoOf(t);
    const cur = by.get(t.assignment_id) ?? new Map();
    const p = scorePct(t);
    if (!cur.has(who) || (p ?? -1) > (cur.get(who) ?? -1)) cur.set(who, p);
    by.set(t.assignment_id, cur);
  }
  const out = new Map();
  for (const a of assignments) {
    const done = by.get(a.id) ?? new Map();
    const pcts = [...done.values()].filter((v) => v != null);
    const total = a.assignee_id ? 1 : students.get(a.course_id) ?? 0;
    out.set(a.id, { done: done.size, total, avg: pcts.length ? Math.round(pcts.reduce((x, y) => x + y, 0) / pcts.length) : null });
  }
  return out;
}

// One activity in a list: its subject's colour, its name, the class and the date, and how many delivered.
export function ActivityRow({ a, course, go, prog, tab = undefined }) {
  const state = assignmentState(a);
  const area = course ? areaOf(course) : null;
  const subj = area ?? (a.scope && a.scope !== "all" ? a.scope : null);
  const sub = [course ? `${subj ? `${areaShort(subj)} ` : ""}${groupOf(course).name}` : a.courses?.name,
    state === "draft" || state === "scheduled" ? STATE_LABEL[state] : null,
    a.due_at ? `${state === "closed" ? "cerró" : "cierra"} ${shortDate(a.due_at)}` : null, isPaper(a) ? "en papel" : null].filter(Boolean).join(" · ");
  const end = prog && state !== "scheduled" && prog.total > 0
    ? <><b className={prog.avg != null && prog.avg < 50 ? "low" : ""}>{prog.avg != null ? `${prog.avg} %` : "—"}</b><small aria-label={`${prog.done} de ${prog.total} entregaron`}>{prog.done}/{prog.total}</small></> : null;
  return <HomeRow icon={isPaper(a) ? "print" : KIND_ICON[a.kind] ?? "book"} color={subj ? areaColor(subj) : "#C8F04A"} title={a.title} sub={sub} end={end} onClick={() => go({ section: "actividad", id: a.id, ...(tab ? { tab } : {}) })} />;
}

// "Nueva actividad" in the top bar: one tap shows every kind of activity there is, each with what it is for.
const EXTRA = [
  { id: "vivo", label: "Juego en vivo", note: "Preguntas proyectadas, responden desde el celular", icon: "bolt", to: { section: "actividades", tab: "vivo" } },
  { id: "refuerzo", label: "Refuerzo", note: "Práctica personal según lo que falló cada estudiante", icon: "flag", to: { section: "actividades", tab: "refuerzo" } },
  { id: "proyectar", label: "Clase para proyectar", note: "Diapositivas con tu portada y preguntas ICFES", icon: "play", to: { section: "biblioteca", tab: "clases" } },
  { id: "banco", label: "Desde el banco de preguntas", note: "Elige preguntas y conviértelas en diapositivas, hoja de trabajo, quiz o examen", icon: "grid", to: { section: "biblioteca", tab: "banco" } },
];
const NEW_TONES = ["#8AB4FF", "#FFB347", "#5CD6B3", "#FF8A7A", "#C79BFF", "#C8F04A"];
// What to create: a list under the button on a computer, a screen of its own on a phone (also from the bar's round «+»).
export function NewActivityMenu({ go, disabled, onLive }) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null); // computer: where the list sits
  const root = useRef(null);
  const menu = useRef(null);
  const phone = useMedia("(max-width: 800px)");
  // Aligned to the button's right edge, kept inside the window, scrolls when taller than the space below.
  const place = () => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    const w = Math.min(360, window.innerWidth - 24);
    const top = r.bottom + 8;
    setBox({ left: Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12)), top, width: w, maxHeight: Math.max(200, window.innerHeight - top - 12) });
  };
  useLayoutEffect(() => { if (open && !phone) place(); }, [open, phone]);
  useEffect(() => {
    if (!open || phone) return undefined;
    const away = (e) => { if (!root.current?.contains(e.target) && !menu.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true);
    };
  }, [open, phone]);
  // The phone bar's round «+» opens this same menu, so both «+» lead to the same choice.
  useEffect(() => {
    const ask = () => { if (!disabled) setOpen((v) => !v); };
    window.addEventListener("condor:new-activity", ask);
    return () => window.removeEventListener("condor:new-activity", ask);
  }, [disabled]);
  const pick = (to) => { setOpen(false); if (to.tab === "vivo") onLive?.(); go(to); };
  const kinds = [...Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.label, note: p.note, icon: p.icon, to: { section: "actividades", tab: "nueva", preset: id } })), ...EXTRA];
  const first = Object.keys(PRESETS).length;
  return (
    <span className="na-wrap" ref={root}>
      <button type="button" className="primary tl-new" onClick={() => setOpen(!open)} disabled={disabled} aria-label="Nueva actividad" aria-haspopup="menu" aria-expanded={open}>
        <Icon name="plus" size={17} strokeWidth={2.8} /><span>Nueva actividad</span>
      </button>
      {open && phone && (
        <PhoneScreen title="¿Qué vas a crear?" onClose={() => setOpen(false)}>
          {(leave) => <div className="hm-list ps-rows"><ul>{kinds.map((k, i) => <HomeRow key={k.id} icon={k.icon} color={NEW_TONES[i % NEW_TONES.length]} title={k.label} sub={k.note} onClick={() => leave(() => pick(k.to))} />)}</ul></div>}
        </PhoneScreen>
      )}
      {open && !phone && box && createPortal(
        <div ref={menu} className="na-menu" role="menu" aria-label="Qué quieres crear" style={box}>
          {kinds.map((k, i) => (
            <Fragment key={k.id}>
              {i === first && <span className="na-sep" aria-hidden="true"><span>También</span></span>}
              <button type="button" role="menuitem" style={{ "--i": i }} className={i < first ? `na-item na-kind na-${k.id}` : "na-item"} onClick={() => pick(k.to)}>
                <span className="na-ico" aria-hidden="true"><Icon name={k.icon} size={18} /></span>
                <span><strong>{k.label}</strong><span className="caption">{k.note}</span></span>
              </button>
            </Fragment>
          ))}
        </div>,
        document.body,
      )}
    </span>
  );
}
