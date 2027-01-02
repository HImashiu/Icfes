import { useEffect, useMemo, useState } from "react";
import ScreenHead from "../../components/ScreenHead.jsx";
import AssignmentReport from "../AssignmentReport.jsx";
import Paper from "../Paper.jsx";
import GradingSettings from "../GradingSettings.jsx";
import { assignmentState } from "../../lib/assignments.js";
import { describeModel, resolveModel } from "../../lib/grading.js";
import { areaOf, areaShort, contextColor } from "../../lib/teaching.js";
import PaperGuide from "./PaperGuide.jsx";
import ActivityTools, { takeActivityTool } from "./ActivityTools.jsx";

const KIND_LABEL = { task: "Práctica en clase", homework: "Tarea", exam: "Simulacro" };
const shortDate = (iso) => new Date(iso).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" });

export default function ActivityPage({ api, profile, assignment, course, tab, go, models, reloadModels, fetchExam, guard, setNotice, reload, assignments, courses, onScanned, focusMember, onOpenStudent, readOnly = false, editableCourses = null, log, schoolMembers = [] }) {
  const [info, setInfo] = useState(null);
  // A request to open the scanner: a counter, so pressing «Escanear hojas» again reopens it after it was closed.
  const [scanNow, setScanNow] = useState(() => { try { if (sessionStorage.getItem("condor:scan") === assignment.id) { sessionStorage.removeItem("condor:scan"); return 1; } } catch { /* no storage */ } return 0; });
  const [version, setVersion] = useState(0);
  const [tool, setTool] = useState(() => takeActivityTool(assignment.id));
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [members, attempts] = await Promise.all([api.listMembers(assignment.course_id), api.assignmentAttempts(assignment.id)]);
        const seating = await api.getSeating?.(assignment.id).catch(() => null);
        if (alive) setInfo({ students: members.filter((m) => m.role === "student").length, members: members.map((m) => ({ ...m, course_id: m.course_id ?? assignment.course_id })), attempts, seating });
      } catch { if (alive) setInfo({ students: 0, members: [], attempts: [], seating: null }); }
    })();
    return () => { alive = false; };
  }, [api, assignment.id, assignment.course_id, version]);

  const model = useMemo(() => resolveModel(models, { assignmentId: assignment.id, courseId: assignment.course_id, schoolId: profile.school_id }), [models, assignment.id, assignment.course_id, profile.school_id]);
  const paper = assignment.delivery === "paper" || Boolean(info?.seating) || (info?.attempts ?? []).some((t) => String(t.client_id ?? "").startsWith("paper-"));
  const area = areaOf(course ?? {});
  const tint = contextColor(area ?? "");
  const state = assignmentState(assignment);
  // The same activity sent to other classes (created together: same title, booklet and questions).
  const related = useMemo(() => {
    const sig = (a) => `${a.title}|${a.exam_slug}|${[...(a.question_keys ?? [])].sort().join(",")}`;
    return (assignments ?? []).filter((a) => a.id !== assignment.id && a.course_id !== assignment.course_id && sig(a) === sig(assignment))
      .map((a) => ({ assignment: a, course: (courses ?? []).find((c) => c.id === a.course_id) ?? null }));
  }, [assignments, courses, assignment]);
  const scanned = ({ count, average }) => { setScanNow(0); setVersion((v) => v + 1); onScanned({ assignment, course, count, average }); };

  const to = (t) => go({ section: "actividad", id: assignment.id, tab: t });
  const toolProps = { api, profile, assignment, course, courses: editableCourses ?? courses, assignments, members: info?.members ?? null, attempts: info?.attempts ?? null, guard, reload: async () => { await reload?.(); setVersion((v) => v + 1); }, setNotice, go, log, schoolMembers, open: tool, setOpen: setTool };

  return (
    <div className="ap" style={{ "--ctx": tint }}>
      {tab === "resultados" ? (
        <>
          <ScreenHead plain title={assignment.title} onBack={() => go({ section: "actividades" })} backLabel="Volver a Actividades">
            <span className="td-date">{[course?.name ?? (area ? areaShort(area) : null), assignment.title.startsWith(KIND_LABEL[assignment.kind]) ? null : KIND_LABEL[assignment.kind], { active: assignment.due_at ? `cierra ${shortDate(assignment.due_at)}` : "abierta", scheduled: `abre ${assignment.opens_at ? shortDate(assignment.opens_at) : ""}`, closed: "cerrada", draft: "borrador" }[state]].filter(Boolean).map((x) => x.replaceAll(" ", "\u00a0")).join("\u00a0· ")}</span>
          </ScreenHead>
          <AssignmentReport key={`${assignment.id}-${version}`} api={api} model={model.model} assignment={assignment} course={course} related={related} fetchExam={fetchExam} guard={guard} reload={reload} initialStudent={focusMember} onOpenStudent={onOpenStudent}
            doors={[
              { id: "papel", icon: "camera", color: "#C8F04A", title: paper ? "Escanear hojas" : "Imprimir o escanear", sub: paper ? "Califica con la cámara del celular" : "Cuadernillo y hojas de respuestas", onClick: () => { if (paper) setScanNow((n) => n + 1); to("papel"); } },
              { id: "nota", icon: "pencil", color: "#C79BFF", title: "Calificación", sub: model.source === "default" ? "Por ahora, porcentaje de aciertos" : describeModel(model.model), onClick: () => to("calificacion") },
            ]}
            tools={!readOnly && <ActivityTools {...toolProps} lines />} />
          {!readOnly && <ActivityTools {...toolProps} />}
        </>
      ) : <ScreenHead plain title={tab === "papel" ? "En papel" : "Calificación"} onBack={() => to("resultados")} backLabel="Volver a la actividad" />}
      {tab === "papel" && <PaperGuide api={api} assignment={assignment} guard={guard} onChanged={reload} />}
      {tab === "papel" && (
        <Paper key={`${assignment.id}-${scanNow}`} api={api} assignments={[assignment]} fetchExam={fetchExam} guard={guard} setNotice={setNotice} fixedId={assignment.id} embedded initialMode={scanNow ? "scan" : null} onSaved={scanned} />
      )}
      {tab === "calificacion" && (
        <>
          <GradingSettings api={api} profile={profile} courses={courses.filter((c) => c.id === assignment.course_id)} assignments={[assignment]} models={models} reloadModels={reloadModels} guard={guard} setNotice={setNotice} initialTarget={`assignment:${assignment.id}`} embedded fetchExam={fetchExam} />
        </>
      )}
    </div>
  );
}
