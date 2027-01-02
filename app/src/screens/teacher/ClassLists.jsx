import { Step } from "../../components/PhoneScreen.jsx";
import Empty from "../../components/Empty.jsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import Icon from "../../components/Icon.jsx";
import { FilePicker, Select, confirmDialog } from "../../components/Controls.jsx";
import { parseRoster } from "../../lib/roster.js";
import Rows from "../../components/Rows.jsx";
import Sections from "../../components/Sections.jsx";
import { PosterTabs } from "../../components/ScreenHead.jsx";
import { GRADES, SUBJECTS, gradeLabel, spaceName } from "../../lib/spaces.js";
import { ACCESS_LABEL, completeCurso } from "../../lib/colegio.js";
import { areaOf, areaShort, classLabel, groupOf } from "../../lib/teaching.js";
import "./colegio.css";

// Estudiantes › Listas de clase: the classes this person sees, one curso (11 A) at a time and, inside it,
// one subject: its students, with adding people and its teachers a tap away. Classes they only read show their lists without the editing controls.
export default function ClassLists({ api, profile, courses, readOnlyIds = [], settings, reload, guard, setNotice, focus, onImported, log }) {
  const admin = profile.role === "school_admin";
  const canCreate = admin || settings?.teachers_create_classes !== false;
  const [open, setOpen] = useState(focus ?? null);
  const [creating, setCreating] = useState(false);
  const ro = new Set(readOnlyIds);
  const groups = useMemo(() => {
    const map = new Map();
    for (const c of courses) {
      const g = groupOf(c);
      if (!map.has(g.key)) map.set(g.key, { ...g, classes: [] });
      map.get(g.key).classes.push(c);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }));
  }, [courses]);

  const byId = (id) => courses.find((c) => c.id === id);
  const start = open && byId(open) ? groupOf(byId(open)).key : null;
  const openClass = (g) => g.classes.find((c) => c.id === open) ?? g.classes[0];
  if (creating) return <NewClass api={api} profile={profile} guard={guard} setNotice={setNotice} reload={reload} onCancel={() => setCreating(false)} onCreated={(id) => { setCreating(false); setOpen(id); }} />;
  if (courses.length === 0) return <Empty title="Todavía no tienes clases" action={canCreate ? "Crear la primera" : null} onAction={() => setCreating(true)}>{canCreate ? "Un curso tiene una clase por materia; tus estudiantes entran con su correo." : "Coordinación te las asigna."}</Empty>;
  return (
    <Sections key={start ?? ""} start={start} label="Cursos"
      items={groups.map((g) => ({ id: g.key, icon: "users", tile: g.name, color: "#8AB4FF", title: `Curso ${g.name}`, sub: `${g.classes.length} ${g.classes.length === 1 ? "clase" : "clases"}${g.classes.every((c) => ro.has(c.id)) ? " · solo ves" : ""}` }))}
      foot={canCreate && <button type="button" className="primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} strokeWidth={2.8} /> Nueva clase</button>}>
      {(key) => {
        const g = groups.find((x) => x.key === key);
        const c = openClass(g);
        return (
          <>
            {g.classes.length > 1 && <PosterTabs label={`Materias de ${g.name}`} value={c.id} onChange={setOpen} tabs={g.classes.map((x) => ({ id: x.id, label: areaOf(x) ? areaShort(areaOf(x)) : classLabel(x) }))} />}
            <Roster key={c.id} api={api} course={c} readOnly={ro.has(c.id)} coAccess={settings?.coteacher_access === "view" ? "view" : "edit"} guard={guard} setNotice={setNotice} reload={reload} onImported={onImported} log={log} />
          </>
        );
      }}
    </Sections>
  );
}

function NewClass({ api, profile, guard, setNotice, reload, onCreated, onCancel }) {
  const [subject, setSubject] = useState("Matemáticas");
  const [grade, setGrade] = useState("11");
  const [group, setGroup] = useState("A");
  const [custom, setCustom] = useState(null);
  const name = custom ?? spaceName({ subject, grade, group });
  const create = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    guard(async () => {
      const label = group.trim().toUpperCase();
      const c = await api.createCourse({ schoolId: profile.school_id, userId: profile.id, name: name.trim(), grade, subject, groupLabel: label });
      // Every curso has its five subjects: the database adds the missing ones (migration 0025); before it runs,
      // coordination's app does.
      if (label) {
        if (profile.role === "school_admin") await completeCurso(api, { profile, grade, label }).catch(() => null);
        else await api.completeCurso?.(grade, label);
      }
      setNotice(`Clase ${classLabel(c)} creada.${label ? ` El curso ${grade}${label} tiene sus cinco materias; las que no dictas quedan para que coordinación les asigne docente.` : ""} Ahora agrega a sus estudiantes: entran a todas las materias del curso.`);
      await reload();
      onCreated(c.id);
    });
  };
  return (
    <Step title="Nueva clase" onClose={onCancel}>
    <form className="card t-card assign-form st-form" onSubmit={create}>
      <h2>Nueva clase</h2>
      <label className="field"><span className="label">Materia</span>
        <Select value={subject} onChange={(v) => { setSubject(v); setCustom(null); }} aria-label="Materia">{SUBJECTS.map((x) => <option key={x}>{x}</option>)}</Select></label>
      <label className="field"><span className="label">Grado</span>
        <Select value={grade} onChange={(v) => { setGrade(v); setCustom(null); }} aria-label="Grado">{GRADES.map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}</Select></label>
      <label className="field"><span className="label">Grupo (A, B, 01…)</span><input value={group} onChange={(e) => { setGroup(e.target.value); setCustom(null); }} /></label>
      <label className="field"><span className="label">Nombre de la clase</span><input value={name} onChange={(e) => setCustom(e.target.value)} /></label>
      <div className="report-actions"><button type="submit" className="primary" disabled={!name.trim()}>Crear clase</button><button type="button" className="link" onClick={onCancel}>Cancelar</button></div>
    </form>
    </Step>
  );
}

function Roster({ api, course, readOnly, coAccess, guard, setNotice, reload, onImported, log }) {
  const [members, setMembers] = useState([]);
  const [text, setText] = useState("");
  const [coEmail, setCoEmail] = useState("");
  const [view, setView] = useState("list"); // "list" | "add" (students) | "staff"
  const load = useCallback(() => guard(async () => setMembers(await api.listMembers(course.id))), [api, course.id, guard]);
  useEffect(() => { load(); }, [load]);
  const parsed = useMemo(() => (text.trim() ? parseRoster(text) : null), [text]);
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (file) setText(await file.text());
  };
  const importRows = () => guard(async () => {
    const n = await api.addStudents(course.id, parsed.rows);
    setText("");
    setView("list");
    log?.("roster", { count: n, where: classLabel(course) });
    if (onImported) onImported(course, n);
    else setNotice(`${n} estudiantes en ${classLabel(course)}. Entran cuando inicien sesión con su correo del colegio.`);
    await load();
    reload();
  });
  const remove = async (id) => {
    const m = members.find((x) => x.id === id);
    if (!(await confirmDialog(`¿Quitar a ${m?.full_name || m?.email} de ${classLabel(course)}? Sus entregas se quedan.`, { confirmLabel: "Quitar" }))) return;
    guard(async () => { await api.removeMember(id); await load(); });
  };
  const del = async () => {
    if (!(await confirmDialog(`¿Borrar la clase ${classLabel(course)} con sus actividades y resultados?`, { confirmLabel: "Borrar clase", danger: true }))) return;
    guard(async () => { await api.deleteCourse(course.id); await reload(); });
  };
  const students = members.filter((m) => m.role === "student");
  const teachers = members.filter((m) => m.role === "teacher");
  const addTeacher = (e) => {
    e.preventDefault();
    const email = coEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    guard(async () => {
      await api.addStudents(course.id, [{ email, fullName: "" }], "teacher", coAccess);
      log?.("class_teacher", { course: course.id, email, access: coAccess });
      setCoEmail("");
      setNotice(`${email} ahora ${coAccess === "view" ? "puede ver" : "es docente de"} ${classLabel(course)}.`);
      await load();
      reload();
    });
  };
  const toList = () => { setText(""); setView("list"); };
  const back = <button type="button" className="link ps-no" onClick={toList}>Volver a la lista</button>;
  if (view === "add") {
    return (
      <Step title="Agregar estudiantes" onClose={toList}>
      <div className="ro">
        <label className="field">
          <span className="label">Pega la lista: nombre, apellidos y correo</span>
          <textarea rows={6} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={"nombre,apellidos,correo\nAna,Pérez,ana@colegio.edu.co"} />
        </label>
        {!parsed && <FilePicker accept=".csv,.txt,text/csv" onChange={onFile} aria-label="Subir archivo CSV" label="O sube un archivo CSV" hint="también puedes arrastrarlo aquí" />}
        {parsed && (
          <div>
            <p className="caption">{parsed.rows.length} {parsed.rows.length === 1 ? "válido" : "válidos"}{parsed.errors.length ? `, ${parsed.errors.length} con problema` : ""}.</p>
            {parsed.errors.slice(0, 8).map((er) => <p key={er.line} className="notice error">Línea {er.line}: {er.message}</p>)}
          </div>
        )}
        <div className="report-actions"><button type="button" className="primary" disabled={!parsed?.rows.length} onClick={importRows}>Agregar {parsed?.rows.length || ""}</button>{parsed && <button type="button" className="link" onClick={() => setText("")}>Limpiar</button>}{back}</div>
      </div>
      </Step>
    );
  }
  if (view === "staff") {
    return (
      <Step title="Docentes de la clase" onClose={toList}>
      <div className="ro">
        <ul className="ro-list">
          {teachers.map((t) => <li key={t.id}><span><b>{t.full_name || t.email}</b>{t.full_name && <small>{t.email}</small>}</span><span>{ACCESS_LABEL[t.access ?? "edit"]}</span></li>)}
          {teachers.length === 0 && <li>Esta clase todavía no tiene docente.</li>}
        </ul>
        {!readOnly && (
          <form className="b-auto" onSubmit={addTeacher}>
            <input type="email" aria-label="Correo del docente" placeholder="docente@colegio.edu.co" value={coEmail} onChange={(e) => setCoEmail(e.target.value)} />
            <button type="submit" className="secondary" disabled={!coEmail.trim()}>Agregar docente</button>
          </form>
        )}
        <div className="report-actions">{back}</div>
      </div>
      </Step>
    );
  }
  return (
    <div className="ro">
      <div className="lb">
        <span className="caption">{students.length} {students.length === 1 ? "estudiante" : "estudiantes"}{readOnly ? ` · ${ACCESS_LABEL.view.toLowerCase()}` : ""}</span>
        <span className="st-more">
          <button type="button" className="link" onClick={() => setView("staff")}>{teachers.length === 1 ? "1 docente" : `${teachers.length} docentes`}</button>
          {!readOnly && <button type="button" className="secondary" onClick={() => setView("add")}><Icon name="plus" size={16} strokeWidth={2.8} /> Agregar estudiantes</button>}
        </span>
      </div>
      <Rows items={students} first={10} step={30} className="ro-list">
        {(m) => (
          <li key={m.id}>
            <span><b>{m.full_name || m.email}</b>{m.full_name && <small>{m.email}</small>}</span>
            {!m.profile_id && <span>Sin ingresar</span>}
            {!readOnly && <button type="button" className="cm-x" onClick={() => remove(m.id)} aria-label={`Quitar a ${m.email}`} title="Quitar de la clase"><Icon name="x" size={14} strokeWidth={3} /></button>}
          </li>
        )}
      </Rows>
      {students.length === 0 && <p className="caption">Sin estudiantes todavía.</p>}
      {!readOnly && <button type="button" className="link ro-del" onClick={del}>Borrar esta clase</button>}
    </div>
  );
}
