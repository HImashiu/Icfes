import { useEffect, useMemo, useRef, useState } from "react";
import QuestionView from "../components/QuestionView.jsx";
import QuestionsPrint from "../components/QuestionsPrint.jsx";
import Icon from "../components/Icon.jsx";
import AiAnalysis from "../components/AiAnalysis.jsx";
import { weakCompetencias } from "../lib/analytics.js";
import { KINDS } from "../lib/assignments.js";
import { TEACHER_ENTRY } from "../lib/teacherExam.js";
import { areaColor } from "../lib/brand.js";
import { confirmDialog, DateField, Select } from "../components/Controls.jsx";
import { cleanGlossary } from "../lib/glossary.js";
import { TIME_SLOTS, slotLabel, whenLabel } from "../lib/live.js";
import { MODEL_KINDS, describeModel, normalizeModel, resolveModel } from "../lib/grading.js";
import {
  autoPick, bankItems, DIFFICULTY_LABEL, EMPTY_FILTER, facet, filterItems, moveKey, sortByBooklet, summarize, withGroupMates,
} from "../lib/bank.js";
import { checkKeys, holdOf, useIndex, verdict } from "../lib/questionUse.js";
import { holdRows, loadQuestionControl } from "../lib/questionControl.js";
import { UseBadge, UseHistory } from "../components/QuestionUse.jsx";
import { splitWeeks, weekDates } from "../lib/teacherTime.js";
import "./teacher/time.css";
import "./teacher/bank.css";
import HomeRow from "../components/HomeRow.jsx";
import ScreenHead from "../components/ScreenHead.jsx";
import Sheet from "./teacher/Sheet.jsx";
import { useOverlay } from "../lib/overlay.js";
import { useMedia } from "../lib/media.js";
import { areaOf, areaShort, groupOf } from "../lib/teaching.js";
import Loading from "../components/Loading.jsx";
import BankSnippet from "../components/BankSnippet.jsx";

const isoDay = (d) => d.toISOString().slice(0, 10);
const WEEK_CHOICES = [1, 2, 3, 4, 6, 8];
const weekDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// The next quarter hour from now, at least 30 minutes away, as "HH:MM" (or the first slot of tomorrow).
const nextSlot = (now = new Date()) => {
  const t = new Date(now.getTime() + 30 * 60000);
  const hhmm = `${String(t.getHours()).padStart(2, "0")}:${String(Math.ceil(t.getMinutes() / 15) * 15 % 60).padStart(2, "0")}`;
  return TIME_SLOTS.find((x) => x >= hhmm) ?? TIME_SLOTS[16];
};
const PAGE = 15;
const HOW_MANY = [5, 10, 15, 20, 30];
const TITLES = { quien: "¿Para quién es?", preguntas: "Elige las preguntas", elegidas: "Tus preguntas", cuando: "¿Para cuándo?", tipo: "¿Cómo la resuelven?", mas: "Opciones" };
// Each step after the first is one more Back.
function BackStep({ onBack, tell }) { tell.current = useOverlay(onBack); return null; }
const REVEAL = [
  ["after_submit", "Al entregar"],
  ["after_close", "Cuando cierre la asignación"],
  ["never", "No mostrar respuestas"],
];
const DELIVERY = [
  { id: "online", label: "En línea", note: "En el celular o el computador" },
  { id: "paper", label: "En papel", note: "Cuadernillo impreso y hoja de burbujas" },
];
const PAPER_KIND_HELP = {
  homework: "Taller impreso para resolver en clase o en casa; luego escaneas las hojas.",
  exam: "Como el ICFES real: cuadernillo, hoja de respuestas y tiempo en el salón.",
};
const KIND_HELP = {
  task: "Práctica en clase, sin nota.",
  homework: "Para entregar en casa antes de la fecha.",
  exam: "Con cronómetro, cuenta para la banda estimada.",
};

// Constructor de asignaciones: explora el banco, filtra, previsualiza, elige a mano o automático, ordena y asigna.
// With `lesson` ({ onCreate, slug?, label }) it picks the questions of a teaching lesson instead of an assignment;
// `slug` locks the booklet (adding questions to a lesson that already has some).
// `grading` ({ models, profile, onChange }) adds the grading model choice; without it the form is as before.
// `preset` ({ kind, delivery }) starts the form as a given kind of activity (Tarea, Simulacro en papel…).
// `seed` ({ slug, keys, title }) opens it with questions already chosen (from Biblioteca › Banco or an alert); `onConvert`
// turns the chosen questions into a class for projecting instead.
export default function AssignBuilder({ api, courses, exams, fetchExam, guard, onCancel, onSaved, live = null, lesson = null, grading = null, preset = null, seed = null, onConvert = null }) {
  const ready = [...exams.filter((e) => e.status !== "proximamente"), ...(api.teacherQuestions ? [TEACHER_ENTRY] : [])];
  const cache = useRef(new Map());
  const [slug, setSlug] = useState(lesson?.slug ?? seed?.slug ?? ready[0]?.slug ?? "");
  const [bundle, setBundle] = useState(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [picked, setPicked] = useState(() => seed?.keys ?? []);
  const [printing, setPrinting] = useState(false);
  const [mates, setMates] = useState(true);
  const [limitShown, setLimitShown] = useState(PAGE);
  const [preview, setPreview] = useState(null);
  const [autoCount, setAutoCount] = useState("10");
  const [showMore, setShowMore] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [weak, setWeak] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  // One question per screen: who, which questions, when, and a last look from where each answer can be changed.
  const steps = lesson ? ["preguntas", "listo"] : live ? ["preguntas", "cuando", "listo"]
    : ["quien", "preguntas", "cuando", "listo"].filter((x) => !(x === "quien" && courses.length === 1) && !(x === "preguntas" && seed?.keys?.length));
  const [trail, setTrail] = useState([steps[0]]);
  const now = trail[trail.length - 1];
  const leaveStep = useRef(null);
  const top = () => { try { window.scrollTo(0, 0); } catch { /* jsdom */ } };
  const open = (id) => { setMsg(null); setTrail([...trail, id]); top(); };
  const back = () => (trail.length > 1 ? leaveStep.current?.() : onCancel());
  const next = () => (trail.includes("listo") ? back() : open(steps[steps.indexOf(now) + 1]));
  const roomy = useMedia("(min-width: 1000px)") || typeof window.matchMedia !== "function"; // the chosen ones beside the bank

  const [courseIds, setCourseIds] = useState(courses.length === 1 ? [courses[0].id] : []);
  const [kind, setKind] = useState(preset?.kind ?? "homework");
  const [delivery, setDelivery] = useState(preset?.delivery ?? "online");
  const paper = delivery === "paper";
  const [title, setTitle] = useState(seed?.title ?? "");
  const [opens, setOpens] = useState(isoDay(new Date()));
  const [due, setDue] = useState(isoDay(new Date(Date.now() + 7 * 864e5)));
  const [limit, setLimit] = useState("");
  // Weekly routine: the chosen questions split into this many weeks, one activity per week (1 = a single activity).
  const [weeks, setWeeks] = useState(1);
  const [attempts, setAttempts] = useState(preset?.config?.attempts ? String(preset.config.attempts) : "");
  const [reveal, setReveal] = useState(preset?.config?.reveal ?? (preset?.delivery === "paper" ? "after_close" : "after_submit"));
  const [hints, setHints] = useState(preset?.config?.hints ?? true);
  const [instant, setInstant] = useState(preset?.config?.instant ?? true);
  const [defsOn, setDefsOn] = useState(false);
  const [defs, setDefs] = useState([{ term: "", def: "" }]);
  const [proctor, setProctor] = useState(preset?.config?.proctor ?? false);
  const [seconds, setSeconds] = useState("60");
  const [liveCourse, setLiveCourse] = useState("");
  // A live game starts now (one click) or is programmed for a date and time its class sees on Inicio.
  const [liveWhen, setLiveWhen] = useState("now");
  const [liveDay, setLiveDay] = useState(() => { const t = nextSlot(); const d = new Date(); if (t < `${String(d.getHours()).padStart(2, "0")}:00`) d.setDate(d.getDate() + 1); return localDay(d); });
  const [liveTime, setLiveTime] = useState(nextSlot);
  const liveAt = liveWhen === "later" && liveDay && liveTime ? new Date(`${liveDay}T${liveTime}:00`) : null;
  const [gradeKind, setGradeKind] = useState(""); // "" = what the class space (or the school) already uses
  // Question control: what the school already used, the holds and the rules. fresh = list only questions these
  // students have not met (the default); reserve = a simulacro reserves its questions and hides them from practice.
  const [qc, setQc] = useState(null);
  // A live game or a lesson on the board goes over questions the class may have met already, so nothing is hidden there.
  const again = Boolean(live || lesson);
  const [fresh, setFresh] = useState(!again);
  const [reserve, setReserve] = useState(true);
  useEffect(() => { let on = true; loadQuestionControl(api).then((v) => on && setQc(v), () => on && setQc(null)); return () => { on = false; }; }, [api]);

  useEffect(() => {
    if (!slug) return undefined;
    let live = true;
    const hit = cache.current.get(slug);
    if (hit) { setBundle(hit); return undefined; }
    setLoading(true);
    guard(() => fetchExam(slug)).then((b) => {
      if (!live) return;
      if (b) cache.current.set(slug, b);
      setBundle(b ?? null);
      setLoading(false);
    });
    return () => { live = false; };
  }, [slug, fetchExam, guard]);

  const items = useMemo(() => (bundle ? bankItems(bundle.exam, { enrich: bundle.enrich, key: bundle.key, notes: bundle.notes }) : []), [bundle]);
  // Who the activity is for, and what kind it is, decide which earlier uses count against a question.
  const useKind = lesson ? "lesson" : live ? "live" : kind;
  // Until the classes are chosen nothing counts against a question except holds and the school-wide history.
  const target = lesson ? [] : live ? courses.filter((c) => c.id === liveCourse) : courses.filter((c) => courseIds.includes(c.id));
  const index = useMemo(() => (qc && bundle ? useIndex(qc.uses, slug, bundle.exam) : new Map()), [qc, bundle, slug]);
  const checks = useMemo(
    () => checkKeys(items.map((i) => i.key), { kind: useKind, courses: target, index, holds: qc?.holds ?? [], slug, rules: qc?.rules }),
    [items, useKind, target.map((c) => c.id).join(","), index, qc, slug], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const blocked = (k) => checks.get(k)?.level === "block";
  // With no class to compare against (a class for projection, a live game open to anyone) any earlier use counts.
  const anyUse = lesson || (live && !liveCourse);
  const stale = (k) => ["block", "warn"].includes(checks.get(k)?.level) || (anyUse && (index.get(k)?.length ?? 0) > 0);
  const filtered = useMemo(() => filterItems(items, filter).filter((i) => !fresh || !stale(i.key)), [items, filter, fresh, checks]); // eslint-disable-line react-hooks/exhaustive-deps
  const hiddenStale = useMemo(() => (fresh ? filterItems(items, filter).filter((i) => stale(i.key)).length : 0), [items, filter, fresh, checks]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickedCheck = useMemo(() => verdict(picked, checks), [picked, checks]);
  const summary = useMemo(() => summarize(picked, items), [picked, items]);
  const routineAllowed = !lesson && !live && !paper && kind !== "exam";
  const routineOn = routineAllowed && weeks > 1 && picked.length >= weeks;
  const weekPlan = useMemo(() => {
    if (!routineOn) return [];
    const chunks = splitWeeks(picked, items, weeks);
    const d = weekDates(opens, due, chunks.length);
    return chunks.map((keys, i) => ({ keys, ...d[i] }));
  }, [routineOn, picked, items, weeks, opens, due]);
  const byKey = useMemo(() => new Map(items.map((i) => [i.key, i])), [items]);
  const tagged = items.some((i) => i.competencia);

  const set = (field, value) => { setFilter((f) => ({ ...f, [field]: value })); setLimitShown(PAGE); };
  const toggleIn = (field, value) => set(field, filter[field].includes(value) ? filter[field].filter((v) => v !== value) : [...filter[field], value]);

  const changeExam = async (next) => {
    if (picked.length && !(await confirmDialog("Cambiar de cuadernillo vacía la selección. ¿Continuar?", { confirmLabel: "Cambiar" }))) return;
    setSlug(next); setPicked([]); setFilter(EMPTY_FILTER); setWeak(null); setBundle(null);
  };
  const add = (keys) => {
    const next = (mates ? withGroupMates(keys, items) : keys).filter((k) => !blocked(k));
    setPicked((cur) => [...cur, ...next.filter((k) => !cur.includes(k))]);
  };
  const toggle = (k) => (picked.includes(k) ? setPicked(picked.filter((x) => x !== k)) : add([k]));
  const autoFill = () => {
    // The automatic pick never gives students work with a question they already met, whatever the "fresh" switch says.
    const keys = autoPick(again ? filtered : filtered.filter((i) => !stale(i.key)), autoCount, { balance: filter.areas.length !== 1 });
    setPicked((mates ? withGroupMates(keys, items) : keys).filter((k) => !blocked(k)));
    setAutoOpen(false);
  };
  const findWeak = () =>
    guard(async () => {
      const courseId = courseIds[0] ?? courses[0]?.id;
      const [members, all] = await Promise.all([api.listMembers(courseId), api.examAttempts(slug)]);
      const ids = new Set(members.map((m) => m.profile_id).filter(Boolean));
      const list = weakCompetencias(items, bundle.key, all.filter((a) => ids.has(a.profile_id)));
      if (list.length === 0) throw new Error("Todavía no hay suficientes respuestas de este curso en este cuadernillo. Asigna una práctica primero.");
      setWeak(list);
      set("competencias", list.slice(0, 3).map((c) => c.competencia));
      setAutoOpen(false);
    });

  const submit = (e) => {
    e.preventDefault();
    setMsg(null);
    if (picked.length === 0) return setMsg("Elige al menos una pregunta.");
    if (!lesson && !live) {
      if (courseIds.length === 0) return setMsg("Elige al menos un curso.");
      if (due && due < isoDay(new Date())) return setMsg("La fecha de entrega debe ser hoy o después.");
      if (due && due < opens) return setMsg("La entrega no puede ser antes de la apertura.");
    }
    if (live && liveWhen === "later") {
      if (!liveCourse) return setMsg("Para programar el juego elige su curso: así sus estudiantes lo ven en Inicio.");
      if (!liveAt || liveAt.getTime() < Date.now()) return setMsg("Elige una fecha y hora que todavía no hayan pasado.");
    }
    if (pickedCheck.blocked.length) return setMsg(`${pickedCheck.blocked.length === 1 ? "Una pregunta no se puede usar" : `${pickedCheck.blocked.length} preguntas no se pueden usar`} en esta actividad (las reglas del colegio lo impiden). Quítalas con «Quitar las bloqueadas».`);
    return (pickedCheck.warned.length
      ? confirmDialog(`${pickedCheck.warned.length === 1 ? "Una pregunta ya la vieron" : `${pickedCheck.warned.length} preguntas ya las vieron`} estos estudiantes. ¿Usarlas otra vez?`, { confirmLabel: "Usar igual", cancelLabel: "Revisar" })
      : Promise.resolve(true)).then((ok) => ok && save());
  };
  const save = () => {
    if (lesson) {
      setBusy(true);
      guard(() => lesson.onCreate({ keys: picked, slug, title: title.trim() })).finally(() => setBusy(false));
      return undefined;
    }
    if (live) {
      setBusy(true);
      guard(() => live.onCreate({ keys: picked, slug, seconds: Number(seconds), title: title.trim() || `En vivo · ${picked.length} preguntas`, course: liveCourse, at: liveAt ? liveAt.toISOString() : null }))
        .finally(() => setBusy(false));
      return undefined;
    }
    setBusy(true);
    guard(async () => {
      const me = await api.getProfile();
      const areas = [...new Set(picked.map((k) => byKey.get(k)?.section).filter(Boolean))];
      const kindLabel = paper ? (kind === "exam" ? "Simulacro en papel" : "Taller en papel") : KINDS.find((k) => k.id === kind).label;
      const auto = `${kindLabel} · ${areas.length === 1 ? areas[0] : "Varias áreas"} · ${picked.length} preguntas`;
      let last = null;
      let first = null;
      const created = [];
      // A weekly routine is one activity per week with its share of the questions; otherwise a single week.
      const routine = routineOn ? splitWeeks(picked, items, weeks) : [picked];
      const dates = routineOn ? weekDates(opens, due, routine.length) : [{ opens, due }];
      for (const course_id of courseIds) for (const [w, keys] of routine.entries()) {
        const base = title.trim() || (routineOn ? `Rutina · ${areas.length === 1 ? areas[0] : "Varias áreas"}` : auto);
        last = await api.createAssignment({
          course_id, created_by: me.id, kind, title: routineOn ? `${base} · semana ${w + 1} de ${routine.length}` : base, exam_slug: slug, scope: "all", question_keys: keys,
          opens_at: new Date(`${dates[w].opens}T00:00:00`).toISOString(),
          due_at: dates[w].due ? new Date(`${dates[w].due}T23:59:00`).toISOString() : null,
          time_limit_min: kind === "exam" && limit ? Number(limit) : null,
          max_attempts: attempts ? Number(attempts) : kind === "exam" ? 1 : null,
          reveal_policy: reveal, status: "active",
          // Sent only for paper, so creating assignments keeps working before migration 0023 runs.
          ...(paper ? { delivery: "paper", max_attempts: 1, proctor: false } : {}),
          // Sent only when switched off, so creating assignments keeps working before migration 0007 runs.
          ...(hints ? {} : { allow_hints: false }),
          ...(proctor ? { proctor: true } : {}),
          ...(instant || kind === "exam" ? {} : { instant_feedback: false }),
          // Sent only when switched on, so creating assignments keeps working before migration 0011 runs.
          ...(defsOn && cleanGlossary(defs).length ? { allow_definitions: true, definitions: cleanGlossary(defs) } : {}),
        });
        created.push(last);
        if (!first) first = last;
      }
      // A model chosen here belongs to each new assignment; it starts from the class's settings (scale, curves) with the chosen kind.
      if (grading && gradeKind) {
        for (const a of created) {
          if (!a?.id) continue;
          const base = resolveModel(grading.models, { courseId: a.course_id, schoolId: grading.profile.school_id }).model;
          await api.saveGradingModel({ schoolId: grading.profile.school_id, userId: me.id, scope: "assignment", scopeId: a.id, model: normalizeModel({ ...base, kind: gradeKind }) });
        }
        await grading.onChange?.();
      }
      // A simulacro reserves its questions and hides them from free practice until it closes.
      if (kind === "exam" && reserve && qc?.holds && last?.id) {
        try {
          await api.saveHolds(holdRows({ schoolId: me.school_id, userId: me.id, slug, keys: picked, reserve: true, hide: true, label: last.title, until: last.due_at ?? null, assignmentId: last.id }));
        } catch { /* the activity is saved; the hold can be set later in Biblioteca › Control */ }
      }
      onSaved(routineOn ? first : last, courseIds.length, routine.length);
    }).finally(() => setBusy(false));
  };

  const areaFacet = facet(items, "section", filter, "areas");
  const compFacet = facet(items, "competencia", filter, "competencias");
  const compoFacet = facet(items, "componente", filter, "componentes");
  const diffFacet = facet(items, "dificultad", filter, "difficulty");
  const nFilters = filter.areas.length + filter.competencias.length + filter.componentes.length + filter.difficulty.length + (filter.text ? 1 : 0) + (filter.onlyKeyed ? 1 : 0) + (filter.onlyTagged ? 1 : 0);

  const chips = (field, list, label) => list.length > 0 && (
    <div className="b-facet"><span className="label">{label}</span>
      <div className="chips-row">
        {list.map(([v, n]) => (
          <button key={String(v)} type="button" className={filter[field].includes(v) ? "chip on" : "chip"} aria-pressed={filter[field].includes(v)} onClick={() => toggleIn(field, v)}>
            {field === "difficulty" ? `${v} · ${DIFFICULTY_LABEL[v] ?? ""}` : v} <span className="muted">{n}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const moreFilters = filter.competencias.length + filter.componentes.length + filter.difficulty.length + (filter.onlyKeyed ? 1 : 0);
  const toggleChip = (on, label, title, onClick) => (
    <button type="button" className={on ? "chip bq-switch on" : "chip bq-switch"} aria-pressed={on} title={title} onClick={onClick}>
      <span className="bq-tick" aria-hidden="true">{on && <Icon name="check" size={12} strokeWidth={3.2} />}</span>{label}
    </button>
  );
  const notice = (pickedCheck.blocked.length > 0 || pickedCheck.warned.length > 0) && (
        <p className={pickedCheck.blocked.length ? "notice error qu-notice" : "notice qu-notice"}>
          {pickedCheck.blocked.length > 0 && <>{pickedCheck.blocked.length} no se {pickedCheck.blocked.length === 1 ? "puede" : "pueden"} usar aquí. </>}
          {pickedCheck.warned.length > 0 && <>{pickedCheck.warned.length} ya {pickedCheck.warned.length === 1 ? "la vieron" : "las vieron"} estos estudiantes. </>}
          <button type="button" className="link" onClick={() => setPicked(picked.filter((k) => !(pickedCheck.blocked.includes(k) || pickedCheck.warned.includes(k))))}>
            {pickedCheck.warned.length ? "Quitar las repetidas" : "Quitar las bloqueadas"}
          </button>
        </p>
  );
  const nChosen = `${picked.length} ${picked.length === 1 ? "elegida" : "elegidas"}`;
  const chosen = (
    <>
      <ol className="b-picked">
        {picked.map((k, i) => {
          const it = byKey.get(k);
          return (
            <li key={k}>
              <span className="b-num">{i + 1}</span>
              <button type="button" className="link b-name" onClick={() => setPreview(k)}>
                {["block", "warn"].includes(checks.get(k)?.level) && <span className={`qu-dot ${checks.get(k).level}`} title={checks.get(k).reasons.join(" · ")} aria-label={checks.get(k).level === "block" ? "No permitida" : "Ya usada"} />}
                {it ? <><strong>{it.number}.</strong> <BankSnippet text={it.preview || it.section} className="bq-one" /></> : k}
              </button>
              <span className="b-move">
                <button type="button" className="b-btn" aria-label={`Subir pregunta ${it?.number}`} disabled={i === 0} onClick={() => setPicked(moveKey(picked, i, -1))}>↑</button>
                <button type="button" className="b-btn" aria-label={`Bajar pregunta ${it?.number}`} disabled={i === picked.length - 1} onClick={() => setPicked(moveKey(picked, i, 1))}>↓</button>
                <button type="button" className="b-btn" aria-label={`Quitar pregunta ${it?.number}`} onClick={() => setPicked(picked.filter((x) => x !== k))}>✕</button>
              </span>
            </li>
          );
        })}
        {picked.length === 0 && <li className="caption" style={{ display: "block" }}>Aún no hay preguntas. Elige en el banco o usa la selección automática.</li>}
      </ol>
      {picked.length > 1 && (
        <div className="report-actions">
          <button type="button" className="link" onClick={() => setPicked(sortByBooklet(picked, items))}>Ordenar como el cuadernillo</button>
          <button type="button" className="link" onClick={() => setPicked([])}>Vaciar</button>
        </div>
      )}

    </>
  );

  const bank = (
    <div className={roomy ? "ab-two" : undefined}>
    <section className="bq ab-bank" aria-label="Banco de preguntas" data-tour="ab-bank">
      {ready.length > 1 && !lesson?.slug && (
        <label className="field ab-book"><span className="label">Cuadernillo</span>
          <Select aria-label="Cuadernillo" value={slug} onChange={(v) => changeExam(v)}>
            {ready.map((x) => <option key={x.slug} value={x.slug}>{x.title ?? x.slug}</option>)}
          </Select></label>
      )}
      {picked.length === 0 && (
        <div className="card hm-list" data-tour="ab-auto"><ul>
          <HomeRow icon="bolt" color="#C8F04A" title="Que Cóndor las elija" sub={filtered.length ? "Tú dices cuántas" : "No quedan preguntas nuevas aquí"} disabled={!filtered.length} onClick={() => setAutoOpen(true)} />
        </ul></div>
      )}
      <div className="bq-search">
        <input type="search" placeholder="Buscar palabra o tema" aria-label="Buscar preguntas" value={filter.text} onChange={(e) => set("text", e.target.value)} />
        <button type="button" className={moreFilters ? "secondary fl-btn on" : "secondary fl-btn"} aria-expanded={showMore} onClick={() => setShowMore(true)}><Icon name="filter" size={17} />Filtros{moreFilters ? <b>{moreFilters}</b> : null}</button>
      </div>
      {areaFacet.length > 1 && (
        <div className="chips-row bq-areas" role="group" aria-label="Área">
          {areaFacet.map(([v, n]) => (
            <button key={v} type="button" className={filter.areas.includes(v) ? "chip on" : "chip"} aria-pressed={filter.areas.includes(v)} onClick={() => toggleIn("areas", v)}>
              <span className="dot" style={{ background: areaColor(v) }} aria-hidden="true" />{v} <span className="muted">{n}</span>
            </button>
          ))}
        </div>
      )}
      <p className="caption bq-count" aria-live="polite">
        <strong>{filtered.length}</strong> de {items.length} preguntas
        {hiddenStale > 0 && <> · <button type="button" className="link" onClick={() => setFresh(false)}>{hiddenStale} ya usadas, ocultas</button></>}
        {nFilters > 0 && <> · <button type="button" className="link" onClick={() => { setFilter(EMPTY_FILTER); setWeak(null); }}>Quitar filtros</button></>}
        {picked.length > 0 && <> · <button type="button" className="link" onClick={() => setAutoOpen(true)}>Elegir por mí</button></>}
      </p>
      {weak && <p className="notice">Lo que más le cuesta al curso en este cuadernillo: {weak.slice(0, 3).map((c) => `${c.competencia} (${c.pct} %)`).join(", ")}.</p>}
      {loading && <Loading label="Cargando preguntas…" />}
      <ul className="b-list bq-list">
        {filtered.slice(0, limitShown).map((it) => {
          const on = picked.includes(it.key);
          const ck = checks.get(it.key);
          const lock = ck?.level === "block" && !on;
          return (
            <li key={it.key} className={`b-row bq-row${on ? " on" : ""}${ck?.level === "block" ? " qu-blocked" : ""}`} style={{ "--area": areaColor(it.section) }}>
              <label className="bq-pick">
                <input type="checkbox" checked={on} disabled={lock} onChange={() => toggle(it.key)} aria-label={`Elegir pregunta ${it.number}`} />
                <span className="b-body">
                  <span className="bq-title"><strong>{it.number}</strong><span className="bq-area">{it.section}</span></span>
                  <BankSnippet text={it.preview || "(sin texto)"} />
                  {(it.competencia || it.dificultad || it.groupSize > 1) && (
                    <span className="bq-meta">{[it.competencia, it.dificultad && DIFFICULTY_LABEL[it.dificultad], it.groupSize > 1 && `Texto compartido · ${it.groupSize}`].filter(Boolean).join(" · ")}</span>
                  )}
                  <span className="chips-row bq-tags">
                    {!it.hasKey && <span className="badge pending">Sin clave</span>}
                    {it.keyDoubt && <span className="badge pending">Clave en duda</span>}
                    {["block", "warn"].includes(ck?.level) && <UseBadge check={ck} count={index.get(it.key)?.length ?? 0} />}
                  </span>
                </span>
              </label>
              <button type="button" className="bq-see" aria-label={`Ver pregunta ${it.number}`} onClick={() => setPreview(it.key)}>Ver</button>
            </li>
          );
        })}
        {filtered.length === 0 && !loading && (
          <li className="ab-none"><p>{hiddenStale ? "Estos estudiantes ya vieron todas las preguntas de aquí." : "Ninguna pregunta cumple estos filtros."}</p>
            {hiddenStale > 0 && <button type="button" className="secondary" onClick={() => setFresh(false)}>Mostrar las {hiddenStale} ya usadas</button>}</li>
        )}
      </ul>
      {filtered.length > limitShown && <button type="button" className="secondary" onClick={() => setLimitShown(limitShown + PAGE)}>Ver más · quedan {filtered.length - limitShown}</button>}
    </section>
    {roomy && <section className="card t-card ab-chosen" aria-label="Tus preguntas"><h2>{picked.length ? nChosen : "Tus preguntas"}</h2>{chosen}{notice}</section>}
    </div>
  );

  // The classes, by subject: each curso is a pill.
  const bySubject = [...courses.reduce((m, c) => { const k = areaOf(c) ? areaShort(areaOf(c)) : "Otras"; return m.set(k, [...(m.get(k) ?? []), c]); }, new Map())];
  const who = (
    <fieldset className="ab-who"><legend className="sr-only">Cursos</legend>
      {bySubject.map(([name, list]) => (
        <div key={name} className="ab-who-row">
          {bySubject.length > 1 && <strong>{name}</strong>}
          <span className="chips-row">
            {list.map((c) => (
              <label key={c.id} className={courseIds.includes(c.id) ? "chip bq-course on" : "chip bq-course"}>
                <input type="checkbox" aria-label={c.name} checked={courseIds.includes(c.id)} onChange={() => setCourseIds(courseIds.includes(c.id) ? courseIds.filter((x) => x !== c.id) : [...courseIds, c.id])} />{name !== "Otras" && groupOf(c)?.name ? groupOf(c).name : c.name}
              </label>
            ))}
          </span>
        </div>
      ))}
    </fieldset>
  );

  const when = live ? (
    <>
          <fieldset className="field"><legend className="label">Cuándo</legend>
            <div className="segmented small b-when" role="radiogroup" aria-label="Cuándo">
              <button type="button" role="radio" aria-checked={liveWhen === "now"} className={liveWhen === "now" ? "seg active" : "seg"} onClick={() => setLiveWhen("now")}>Empezar ahora</button>
              <button type="button" role="radio" aria-checked={liveWhen === "later"} className={liveWhen === "later" ? "seg active" : "seg"} onClick={() => setLiveWhen("later")}>Programar</button>
            </div>
            {liveWhen === "later" && (
              <div className="b-when-at">
                <DateField value={liveDay} onChange={(v) => setLiveDay(v ?? "")} min={localDay(new Date())} clearable={false} aria-label="Día del juego" />
                <Select value={liveTime} onChange={(v) => setLiveTime(v)} aria-label="Hora del juego">
                  {TIME_SLOTS.map((t) => <option key={t} value={t}>{slotLabel(t)}</option>)}
                </Select>
              </div>
            )}
            <span className="caption">{liveWhen === "now" ? "La sala se abre ya y proyectas el código." : liveAt ? `Sus estudiantes lo ven en Inicio y entran desde ${whenLabel(liveAt.toISOString())} (tú abres la sala en En vivo)` : "Elige el día y la hora."}</span>
          </fieldset>
          <label className="field"><span className="label">{liveWhen === "later" ? "Curso" : "Curso (opcional)"}</span>
            <Select value={liveCourse} onChange={(v) => setLiveCourse(v)}>
              <option value="">{liveWhen === "later" ? "Elegir curso…" : "Cualquiera con el código"}</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select></label>
    </>
  ) : (
    <>
      <label className="field"><span className="label">Abre</span><DateField value={opens} onChange={(v) => setOpens(v)} /></label>
      <label className="field"><span className="label">Fecha de entrega</span><DateField value={due} min={isoDay(new Date())} onChange={(v) => setDue(v)} /></label>
      {kind === "exam" && !paper && (
        <label className="field"><span className="label">Tiempo en minutos (vacío = el estándar)</span>
          <input inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} placeholder={summary.total ? `≈ ${summary.minutes}` : ""} /></label>
      )}
      {routineAllowed && (
        <div className="field wk" data-tour="ab-routine">
          <div className="wk-head">
            <span className="label">Repartir en semanas</span>
            <div className="segmented small" role="radiogroup" aria-label="Repartir en semanas">
              {WEEK_CHOICES.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={weeks === n} className={weeks === n ? "seg active" : "seg"} disabled={n > 1 && picked.length < n} onClick={() => setWeeks(n)}>{n === 1 ? "No" : n}</button>
              ))}
            </div>
          </div>
          <span className="caption">{routineOn
            ? `Las ${picked.length} preguntas se reparten en ${weekPlan.length} actividades, una por semana, ya programadas: no tienes que volver a crearlas. Las de un mismo texto quedan juntas.`
            : "Con muchas preguntas puedes repartirlas: una actividad por semana, ya programada."}</span>
          {routineOn && (
            <ol className="wk-list">
              {weekPlan.map((w, i) => <li key={i}><strong>Semana {i + 1} · {w.keys.length} {w.keys.length === 1 ? "pregunta" : "preguntas"}</strong><span className="caption">{weekDay(w.opens)}{w.due ? ` → ${weekDay(w.due)}` : ""}</span></li>)}
            </ol>
          )}
        </div>
      )}
    </>
  );

  const kindOnly = (
    <>
      <fieldset className="field b-delivery" data-tour="ab-delivery"><legend className="label">Cómo la resuelven</legend>
        <div className="b-delivery-opts" role="radiogroup" aria-label="Cómo la resuelven">
          {DELIVERY.map((d) => (
            <button key={d.id} type="button" role="radio" aria-checked={delivery === d.id} className={delivery === d.id ? "b-delivery-opt on" : "b-delivery-opt"}
              onClick={() => { setDelivery(d.id); if (d.id === "paper") { setReveal("after_close"); if (kind === "task") setKind("exam"); } }}>
              <strong>{d.label}</strong><span className="caption">{d.note}</span>
            </button>
          ))}
        </div>
        <span className="caption">{paper ? "Imprimes el cuadernillo y una hoja de burbujas por estudiante, y escaneas las hojas con el celular. Los estudiantes no ven las preguntas en la app antes del examen." : "Siempre puedes imprimirla también: en la actividad, pestaña En papel."}</span>
      </fieldset>
      <label className="field"><span className="label">Tipo</span>
        <Select value={kind} onChange={(v) => setKind(v)}>{KINDS.filter((k) => !paper || k.id !== "task").map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select>
        <span className="caption">{paper ? PAPER_KIND_HELP[kind] : KIND_HELP[kind]}</span></label>
    </>
  );

  const extras = (
    <>
      {!paper && <label className="field"><span className="label">Intentos permitidos</span>
        <Select value={attempts} onChange={(v) => setAttempts(v)}>
          <option value="">{kind === "exam" ? "Uno (simulacro)" : "Sin límite"}</option>
          {[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n}</option>)}
        </Select></label>}
      <label className="field"><span className="label">Mostrar respuestas y explicaciones</span>
        <Select value={reveal} onChange={(v) => setReveal(v)}>{REVEAL.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></label>
      {kind !== "exam" && !paper && (
        <label className="field"><span className="label">Corrección de cada pregunta</span>
          <Select value={instant ? "now" : "end"} onChange={(v) => setInstant(v === "now")}>
            <option value="now">Inmediata: ve si acertó al tocar “Comprobar”</option>
            <option value="end">Al final: responde todo y ve los resultados al terminar</option>
          </Select></label>
      )}
      {grading && (() => {
        const inherited = resolveModel(grading.models, { courseId: courseIds[0], schoolId: grading.profile.school_id });
        return (
          <label className="field"><span className="label">Calificación</span>
            <Select aria-label="Calificación" value={gradeKind} onChange={setGradeKind}
              options={[{ value: "", label: `Como la clase: ${MODEL_KINDS.find((k) => k.id === inherited.model.kind)?.label ?? "Porcentaje"}` }, ...MODEL_KINDS.map((k) => ({ value: k.id, label: k.label }))]} />
            <span className="caption">{gradeKind ? `${MODEL_KINDS.find((k) => k.id === gradeKind).hint} Escala, curvas, crédito parcial y fórmula se ajustan después en la pestaña Calificación de la actividad.` : `Ahora: ${describeModel(inherited.model)}. Cámbialo para esta actividad o en Resultados › Calificación para toda la clase.`}</span>
          </label>
        );
      })()}
      {kind === "exam" && qc?.holds && !paper && (
        <label className="check-row"><input type="checkbox" checked={reserve} onChange={(e) => setReserve(e.target.checked)} />
          <span>Reservar estas preguntas para este simulacro <span className="caption">(nadie del colegio las usa en tareas ni juegos, y los estudiantes no las ven en la práctica libre hasta la fecha de entrega)</span></span></label>
      )}
      {!paper && <label className="check-row"><input type="checkbox" checked={proctor} onChange={(e) => setProctor(e.target.checked)} />
        <span>Monitorear el examen <span className="caption">(avisarte cuando un estudiante sale de la pestaña; el estudiante lo ve)</span></span></label>}
      {kind !== "exam" && !paper && (
        <label className="check-row"><input type="checkbox" checked={hints} onChange={(e) => setHints(e.target.checked)} />
          <span>Permitir pistas antes de responder <span className="caption">(“Pista”, generada con IA)</span></span></label>
      )}
      {!paper && <label className="check-row"><input type="checkbox" checked={defsOn} onChange={(e) => setDefsOn(e.target.checked)} />
        <span>Mostrar definiciones de palabras <span className="caption">(las escribes tú; salen al tocar la palabra en textos y opciones)</span></span></label>}
      {defsOn && !paper && (
        <div className="glossary-edit">
          {defs.map((d, i) => (
            <div key={i} className="glossary-row">
              <input aria-label="Palabra" placeholder="Palabra" value={d.term} onChange={(e) => setDefs(defs.map((x, j) => (j === i ? { ...x, term: e.target.value } : x)))} />
              <input aria-label="Definición" placeholder="Definición" value={d.def} onChange={(e) => setDefs(defs.map((x, j) => (j === i ? { ...x, def: e.target.value } : x)))} />
              {defs.length > 1 && <button type="button" className="link" onClick={() => setDefs(defs.filter((_, j) => j !== i))} aria-label="Quitar palabra">Quitar</button>}
            </div>
          ))}
          <button type="button" className="link" onClick={() => setDefs([...defs, { term: "", def: "" }])}>+ Agregar palabra</button>
        </div>
      )}
    </>
  );

  const names = courses.filter((c) => courseIds.includes(c.id)).map((c) => c.name);
  const minutes = summary.total ? ` · unos ${summary.minutes} min` : "";
  const rowsUl = (
    <div className="card hm-list"><ul>
      {!lesson && !live && courses.length > 1 && <HomeRow icon="users" color="#8AB4FF" title={names.length === 0 ? "Elige los cursos" : names.length > 2 ? `${names.length} cursos` : names.join(" y ")} sub={names.length > 2 ? names.join(", ") : "Para quién es"} onClick={() => open("quien")} />}
      <HomeRow icon="book" color="#FFB347" title={`${summary.total} ${summary.total === 1 ? "pregunta" : "preguntas"}${minutes}`} sub={summary.areas.map((a) => `${a.name} ${a.n}`).join(" · ") || "Elige las preguntas"} onClick={() => open("preguntas")} />
      {!lesson && !live && <HomeRow icon="clock" color="#5CD6B3" title={due ? `Hasta el ${weekDay(due)}` : "Sin fecha de entrega"} sub={routineOn ? `${weekPlan.length} semanas, una actividad por semana` : `Abre el ${weekDay(opens)}`} onClick={() => open("cuando")} />}
      {live && <HomeRow icon="clock" color="#5CD6B3" title={liveAt ? whenLabel(liveAt.toISOString()) : "Ahora mismo"} sub={courses.find((c) => c.id === liveCourse)?.name ?? "Cualquiera con el código"} onClick={() => open("cuando")} />}
      {!lesson && !live && <HomeRow icon={paper ? "print" : "expand"} color="#FF8A7A" title={`${KINDS.find((k) => k.id === kind)?.label ?? "Actividad"} ${paper ? "en papel" : "en línea"}`} sub={paper ? PAPER_KIND_HELP[kind] : KIND_HELP[kind]} onClick={() => open("tipo")} />}
      {!lesson && !live && <HomeRow icon="sliders" color="#C79BFF" title="Opciones" sub={[REVEAL.find(([v]) => v === reveal)?.[1] && `Respuestas: ${REVEAL.find(([v]) => v === reveal)[1].toLowerCase()}`, proctor && "con monitoreo", hints && kind !== "exam" && !paper && "con pistas"].filter(Boolean).join(", ")} onClick={() => open("mas")} />}
    </ul></div>
  );
  const last = (
    <form className="ab-last" id="ab-send" data-tour="ab-form" onSubmit={submit} aria-label={live ? "Tu sala" : lesson ? "Tu clase" : "Tu asignación"}>
      {!lesson?.slug && <label className="field"><span className="label">{lesson ? "Nombre de la clase" : live ? "Nombre de la sala (opcional)" : "Título (opcional)"}</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={lesson ? "Por ejemplo: Repaso de álgebra" : ""} /></label>}
      {live && (
          <label className="field"><span className="label">Tiempo por pregunta</span>
            <Select value={seconds} onChange={(v) => setSeconds(v)}>
              {[30, 45, 60, 90, 120, 180].map((n) => <option key={n} value={n}>{n} segundos</option>)}
            </Select>
            <span className="caption">Las preguntas ICFES con lectura necesitan 60 a 120 segundos.</span></label>
      )}
      {rowsUl}
      {(summary.noKey > 0 || summary.doubt > 0) && <p className="caption">{[summary.noKey ? `${summary.noKey} sin clave` : "", summary.doubt ? `${summary.doubt} con clave en duda` : ""].filter(Boolean).join(" · ")}</p>}
      {notice}
      {!lesson && !live && picked.length > 0 && bundle && (
        <div className="b-convert">
          <span className="caption">Las mismas preguntas también como</span>
          {onConvert && <button type="button" className="link" onClick={() => onConvert({ target: "clase", slug, keys: picked, title: title.trim() })}>Diapositivas</button>}
          <button type="button" className="link" onClick={() => setPrinting(true)}>Hoja de trabajo</button>
        </div>
      )}
      {msg && <p className="notice error" role="alert">{msg}</p>}
    </form>
  );

  const seen = preview ? byKey.get(preview) : null;
  const what = lesson ? "Clase para proyectar" : live ? "Juego en vivo" : preset?.label ?? (paper ? "Simulacro en papel" : KINDS.find((k) => k.id === kind)?.label ?? "Actividad");
  const title1 = now === "listo" ? (lesson ? "Tu clase" : live ? "Tu sala" : "Revisa y asigna") : now === "cuando" && live ? "¿Cuándo juegan?" : TITLES[now];
  const n = steps.indexOf(now);
  const ok = now === "quien" ? courseIds.length > 0 : now === "preguntas" ? picked.length > 0 : true;
  return (
    <div className={`builder ab ab-${now}`}>
      {trail.slice(1).map((_, i) => <BackStep key={i} tell={leaveStep} onBack={() => { setTrail((t) => t.slice(0, i + 1)); top(); }} />)}
      <ScreenHead plain title={title1} onBack={back} backLabel={trail.length > 1 ? "Volver" : "Cancelar"}>{n >= 0 && <span className="pl-step">{what} · {n + 1} de {steps.length}</span>}</ScreenHead>
      <div className={now === "preguntas" || now === "listo" ? "ab-body" : "card t-card assign-form ab-body"}>
        {now === "quien" && who}{now === "preguntas" && bank}{now === "elegidas" && <>{chosen}{notice}</>}{now === "cuando" && when}{now === "tipo" && kindOnly}{now === "mas" && extras}{now === "listo" && last}
      </div>
      <div className="ab-foot">
        {now === "preguntas" && !roomy && picked.length > 0 && <button type="button" className="link" onClick={() => open("elegidas")}>Ver las {picked.length}</button>}
        {now === "listo"
          ? <button key="send" type="submit" form="ab-send" className="primary" data-tour="ab-submit" disabled={busy}>{busy ? "Guardando…" : lesson ? lesson.label ?? "Guardar clase" : live ? (liveWhen === "later" ? "Programar juego" : "Crear sala y empezar") : paper ? (courseIds.length > 1 ? `Crear para ${courseIds.length} cursos e imprimir` : "Crear e imprimir") : courseIds.length > 1 ? `Asignar a ${courseIds.length} cursos` : "Asignar"}</button>
          : <button key={now} type="button" className="primary" disabled={!ok} onClick={now === "elegidas" ? back : next}>{now === "elegidas" || trail.includes("listo") ? "Listo" : now === "preguntas" && picked.length ? `Seguir con ${picked.length}` : "Seguir"}</button>}
      </div>
      {autoOpen && (
        <Sheet title="¿Cuántas preguntas?" sub={filter.areas.length ? `De ${filter.areas.join(" y ")}. Salen de las ${filtered.length} de la lista.` : `Salen de las ${filtered.length} de la lista, repartidas entre las materias.`} onClose={() => setAutoOpen(false)}
          footer={<button type="button" className="primary" disabled={filtered.length === 0 || !autoCount} onClick={autoFill}>Elegir automáticamente</button>}>
          <div className="ab-many">
            {HOW_MANY.map((k) => <button key={k} type="button" aria-pressed={autoCount === String(k)} className={autoCount === String(k) ? "on" : ""} onClick={() => setAutoCount(String(k))}>{k}</button>)}
            <input aria-label="Cantidad automática" placeholder="Otra" inputMode="numeric" value={HOW_MANY.some((k) => String(k) === autoCount) ? "" : autoCount} onChange={(e) => setAutoCount(e.target.value.replace(/\D/g, "").slice(0, 3))} />
          </div>
          <button type="button" className="link" disabled={filtered.length === 0} onClick={() => { add(filtered.map((i) => i.key)); setAutoOpen(false); }}>Agregar las {filtered.length}</button>
          {courses.length > 0 && tagged && <button type="button" className="link" disabled={!bundle} onClick={findWeak}>Buscar lo que más le cuesta al curso</button>}
        </Sheet>
      )}
      {showMore && (
        <Sheet title="Filtros" onClose={() => setShowMore(false)} footer={<button type="button" className="primary" onClick={() => setShowMore(false)}>Ver {filtered.length} preguntas</button>}>
          <div className="bq bq-filters">
            {toggleChip(fresh, anyUse ? "Solo sin usar en el colegio" : "Solo nuevas para estos estudiantes", "", () => setFresh(!fresh))}
            {toggleChip(mates, "Traer las del mismo texto", "Al elegir una pregunta de un texto compartido se agregan las demás de ese texto", () => setMates(!mates))}
            {toggleChip(filter.onlyKeyed, "Solo con clave", "Solo preguntas que tienen clave de respuesta", () => set("onlyKeyed", !filter.onlyKeyed))}
            {tagged && <>{chips("difficulty", diffFacet, "Dificultad (estimada)")}{chips("competencias", compFacet, "Competencia")}{chips("componentes", compoFacet, "Componente")}</>}
            {!tagged && !loading && bundle && <p className="caption">Este cuadernillo todavía no tiene competencias ni dificultad.</p>}
          </div>
        </Sheet>
      )}
      {printing && bundle && <QuestionsPrint bundle={bundle} keys={picked} title={title.trim()} onClose={() => setPrinting(false)} />}
      {seen && bundle && (
        <Sheet wide title={`Pregunta ${seen.number}`} sub={seen.section} onClose={() => setPreview(null)}
          footer={<button type="button" className={picked.includes(seen.key) ? "secondary" : "primary"} disabled={!picked.includes(seen.key) && blocked(seen.key)} onClick={() => { toggle(seen.key); setPreview(null); }}>{picked.includes(seen.key) ? "Quitar" : "Agregar"}</button>}>
          <div className="ab-seen">
            <QuestionView question={seen.question} answer={bundle.key?.get(seen.key)} graded review={{ correctLetter: bundle.key?.get(seen.key) ?? null }} figures={bundle.figures} examLabel={bundle.exam.title} report={false} />
            {checks.get(seen.key)?.level && (
              <p className={checks.get(seen.key).level === "block" ? "notice error" : "notice"}>{checks.get(seen.key).reasons.join(". ")}.</p>
            )}
            <UseHistory uses={index.get(seen.key) ?? []} hold={holdOf(qc?.holds ?? [], slug, seen.key)} schoolWide={qc?.schoolWide !== false} />
            <AiAnalysis row={bundle.enrich?.[String(seen.number)]} correctLetter={bundle.key?.get(seen.key) ?? null} meta={bundle.enrichMeta} />
            <p className="caption">La clave marcada es preliminar, no oficial.</p>
          </div>
        </Sheet>
      )}
    </div>
  );
}
