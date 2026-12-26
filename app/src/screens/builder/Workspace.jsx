import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { confirmDialog } from "../../components/Controls.jsx";
import Icon from "../../components/Icon.jsx";
import { AreaGlyph } from "../../components/ScreenHead.jsx";
import QuestionView from "../../components/QuestionView.jsx";
import RichText from "../../components/RichText.jsx";
import { DIFFICULTY_LABEL } from "../../lib/bank.js";
import { areaColor } from "../../lib/brand.js";
import { answerKeyFrom, detectQuestions, openSource } from "../../lib/builder/pdfSource.js";
import { numericOrder, reorderOptions, reviewDraft, shuffled } from "../../lib/builder/review.js";
import { cleanText, parseQuestionText, splitOptions } from "../../lib/builder/richSource.js";
import { forgetDoc, recentDocs, rememberDoc, saveSession, clearSession, touchDoc } from "../../lib/builder/docStore.js";
import { draftToRow, emptyDraft, rowToQuestion, shrinkImage, TEACHER_AREAS, validateDraft } from "../../lib/teacherExam.js";
import CropDialog from "./CropDialog.jsx";
import FormulaDialog from "./FormulaDialog.jsx";
import PasteDialog from "./PasteDialog.jsx";
import { placeFigure, placeFormula, RichCtx, RichField, Toolbar, useRichFields } from "./RichField.jsx";
import SourcePane from "./SourcePane.jsx";
import "./builder.css";
import { Dialog, FileButton, Segmented } from "./ui.jsx";

const LETTERS = ["A", "B", "C", "D"];
const uid = () => Math.random().toString(36).slice(2, 10);
const newFigId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const withUid = (d) => ({ ...d, uid: d.uid ?? uid() });

const isBlank = (x) => !x.id && !x.stem.trim() && !x.stimulus.trim() && x.options.every((o) => !o.trim()) && !(x.optionImages ?? []).some(Boolean) && !(x.figures ?? []).length;

// The full-screen question maker. The question is written on its own exam sheet, the way the student gets it: type in
// the sheet, tap a letter to mark the answer. Everything else (a reading, images, the explanation, a hint, why each
// wrong option is wrong) appears only when it is added. The teacher's PDF or photos open at its left when they are
// used. Several questions are worked on at once (the strip at the top); questions that share a text form a group.
export default function Workspace({ api, profile, guard, initial, startAt = 0, onClose, saver = null }) {
  const [drafts, setDrafts] = useState(() => (initial.length ? initial : [emptyDraft()]).map(withUid));
  const [cur, setCur] = useState(Math.min(startAt, Math.max(0, initial.length - 1)));
  const [doc, setDoc] = useState(null);
  const [docEntry, setDocEntry] = useState(null);
  const [page, setPage] = useState(1);
  const [recent, setRecent] = useState([]);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState(null);
  const [formula, setFormula] = useState(null);
  const [crop, setCrop] = useState(null);
  const [pending, setPending] = useState(null);
  const [problems, setProblems] = useState([]);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [detected, setDetected] = useState(null);
  const [tab, setTab] = useState("form"); // on small screens: "form" | "pdf"
  const [showKey, setShowKey] = useState(false);
  const [starting, setStarting] = useState(initial.length === 0); // how to begin: write, paste or a document
  const [pdf, setPdf] = useState(false); // the document pane is open
  // The student's view, live beside the sheet (a computer) or in its place (a phone).
  const wide = () => typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1101px)").matches;
  const [student, setStudent] = useState(wide);
  const [pasting, setPasting] = useState(false);
  const [extras, setExtras] = useState({}); // parts opened by hand, by question: { uid: { stimulus: true } }
  const anySaved = useRef(false);

  const d = drafts[cur] ?? drafts[0];
  const notify = useCallback((text, bad = false) => setToast({ text, bad, at: Date.now() }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => { recentDocs(profile.id).then((r) => setRecent(r ?? [])); }, [profile.id]);

  // Unsaved work is kept in this browser, so a closed tab does not lose it.
  useEffect(() => {
    const t = setTimeout(() => {
      const open = drafts.filter((x) => x.dirty && !isBlank(x));
      if (open.length) saveSession(profile.id, { drafts: open, docId: docEntry?.id ?? null });
      else clearSession(profile.id);
    }, 700);
    return () => clearTimeout(t);
  }, [drafts, docEntry, profile.id]);

  const update = (fn) => setDrafts((ds) => ds.map((x, i) => (i === cur ? { ...fn(x), dirty: true } : x)));
  const set = (field) => (v) => update((x) => ({ ...x, [field]: v }));
  // The shared text and its figures change in every question of the group.
  const setGroup = (patch) => setDrafts((ds) => ds.map((x, i) => (x.groupId && x.groupId === d.groupId ? { ...x, ...(typeof patch === "function" ? patch(x) : patch), dirty: true } : i === cur ? x : x)));
  const setOption = (i, v) => update((x) => ({ ...x, options: x.options.map((o, j) => (j === i ? v : o)) }));
  const setOptionImage = (i, url) => update((x) => ({ ...x, optionImages: LETTERS.map((l, j) => (j === i ? url : x.optionImages?.[j] ?? null)) }));

  const figs = useMemo(() => Object.fromEntries([...(d.figures ?? []), ...(d.groupFigures ?? [])].map((f) => [f.id, f.url])), [d.figures, d.groupFigures]);
  const openFormula = useCallback((fieldApi, chip, chem = false) => setFormula({ api: fieldApi, chip, chem, tex: chip?.dataset.tex ?? "" }), []);
  const rich = useRichFields({ figs, onFormula: openFormula, onImage: (name, file) => {
    const part = name.slice(d.uid.length + 1);
    uploadTo([file], part === "group" ? "group" : /^opt[A-D]$/.test(part) ? `opt-${part.slice(3)}` : "fig");
  } });

  // ---- the document --------------------------------------------------------------------------------------
  const openFiles = async (files) => {
    setBusy("Abriendo el documento…");
    try {
      const next = await openSource(files);
      doc?.close();
      setDoc(next);
      setPage(1);
      setPdf(true);
      setStarting(false);
      setTab("pdf");
      const id = await rememberDoc(profile.id, files, next.name);
      setDocEntry({ id, name: next.name, files });
      setRecent((await recentDocs(profile.id)) ?? []);
    } catch (e) {
      notify(e.message?.startsWith("Elige") ? e.message : "No se pudo abrir ese archivo. ¿Es un PDF o una foto?", true);
    } finally {
      setBusy("");
    }
  };
  const openRecent = async (r) => { await touchDoc(r); openFiles(r.files); };
  const forget = async (r) => { await forgetDoc(r.id); setRecent((await recentDocs(profile.id)) ?? []); };

  const targets = [
    { id: "fig", label: "Figura de la pregunta" },
    ...(d.groupId ? [{ id: "group", label: "Texto compartido" }] : []),
    ...LETTERS.map((l) => ({ id: `opt-${l}`, label: `Opción ${l}` })),
  ];
  const targetLabel = (id) => targets.find((t) => t.id === id)?.label ?? id;
  const askCrop = (id) => {
    if (!doc) { notify("Primero abre tu PDF o tus fotos."); }
    if (doc) setPending({ id, label: targetLabel(id) });
    setPdf(true);
    setTab("pdf");
  };

  const onImage = (target, canvas, source) => setCrop({ target, canvas, source });
  const useImage = (url) => {
    const { target, source } = crop;
    setCrop(null);
    setPending(null);
    if (target === "fig") update((x) => ({ ...x, figures: [...(x.figures ?? []), { id: newFigId(), url }], source: x.source ?? source }));
    else if (target === "group") { const f = { id: newFigId(), url }; setGroup((x) => ({ groupFigures: [...(x.groupFigures ?? []), f] })); }
    else if (target.startsWith("opt-")) setOptionImage(LETTERS.indexOf(target.slice(4)), url);
    notify(target === "fig" ? "Imagen agregada. Sale antes de la pregunta; con «Poner en el texto» la ubicas donde quieras." : `Imagen puesta en ${targetLabel(target)}.`);
    setTab("form");
  };

  const onText = (kind, raw, source) => {
    if (kind === "copy") { navigator.clipboard?.writeText(cleanText(raw)); notify("Texto copiado."); return; }
    if (kind === "field") {
      const target = rich.ctx.active.current;
      if (!target) { notify("Haz clic primero en el campo donde va el texto."); return; }
      target.insertSource(cleanText(raw));
      update((x) => ({ ...x, source: x.source ?? source }));
      notify(`Texto puesto en ${target.name}. Revísalo con la página.`);
      return;
    }
    if (kind === "options") {
      const opts = splitOptions(cleanText(raw));
      if (!opts) { notify("No encontré opciones A., B., C., D. en el recuadro.", true); return; }
      update((x) => ({ ...x, options: LETTERS.map((l, i) => opts[l] ?? x.options[i]) }));
      notify("Opciones repartidas en A–D.");
      return;
    }
    const q = parseQuestionText(raw);
    update((x) => ({ ...x, stimulus: q.stimulus || x.stimulus, stem: q.stem, options: q.options ?? x.options, source }));
    notify(q.options ? "Pregunta leída: revisa el texto y marca la respuesta correcta." : "Leí el texto pero no encontré opciones A–D; agrégalas a mano.");
    setTab("form");
  };

  const detect = async (useOcr = false) => {
    setBusy(useOcr ? "Leyendo cada página con OCR… puede tardar un minuto" : "Buscando preguntas numeradas…");
    try {
      const found = await detectQuestions(doc, { useOcr, onProgress: (n, total) => setBusy(`${useOcr ? "OCR" : "Buscando"}: página ${n} de ${total}…`) });
      if (!found.length) {
        const scanned = !useOcr && (await doc.page(1).textLines()).length < 3;
        setDetected({ found: [], scanned });
        return;
      }
      const all = found.map((q) => q.text).join("\n");
      const key = answerKeyFrom(all, found.map((q) => q.number));
      const last = found[found.length - 1];
      const cut = last.text.search(/\n\s*(clave|respuestas|hoja de respuestas|solucionario)\b/i);
      if (cut > 0) last.text = last.text.slice(0, cut);
      setDetected({ found, key });
    } catch {
      notify("No pude leer el documento para buscar preguntas.", true);
    } finally {
      setBusy("");
    }
  };
  // New questions go after the ones being written; an untouched blank one makes room.
  const append = (made) => {
    const kept = drafts.filter((x) => !isBlank(x));
    setDrafts([...kept, ...made]);
    setCur(kept.length);
    setProblems([]);
    setStarting(false);
    if (!wide()) setStudent(false);
    setTab("form");
  };
  const addPasted = (list) => {
    append(list.map(({ number, ...q }) => withUid({ ...emptyDraft({ area: d.area, visibility: d.visibility }), ...q, dirty: true })));
    setPasting(false);
    const missing = list.filter((q) => !q.answer).length;
    notify(`${list.length === 1 ? "Pregunta agregada." : `Agregué ${list.length} preguntas.`} ${missing ? "Toca la letra de la respuesta correcta donde falte." : "Revísalas y guarda."}`);
  };
  const addDetected = () => {
    const { found, key } = detected;
    const meta = { area: d.area, visibility: d.visibility, competencia: "", tema: "" };
    const made = found.map((q) => {
      const p = parseQuestionText(q.text);
      return withUid({ ...emptyDraft(meta), stimulus: p.stimulus, stem: p.stem, options: p.options ?? ["", "", "", ""], answer: key[q.number] ?? "", source: { page: q.page, box: q.box, number: q.number }, dirty: true });
    });
    append(made);
    setDetected(null);
    setTab("form");
    notify(`Agregué ${made.length} preguntas${Object.keys(key).length ? " con la respuesta de la clave del documento" : ""}. Revisa cada una, recorta sus gráficas y guarda.`);
  };

  // ---- questions and groups --------------------------------------------------------------------------------
  const add = (share = false) => {
    const base = emptyDraft({ area: d.area, visibility: d.visibility, competencia: d.competencia, tema: d.tema });
    let next = withUid({ ...base, dirty: share });
    if (share) {
      const gid = d.groupId ?? `g${uid()}`;
      if (!d.groupId) update((x) => ({ ...x, groupId: gid, groupText: x.stimulus, groupFigures: [], stimulus: "" }));
      next = { ...next, groupId: gid, groupText: d.groupId ? d.groupText : d.stimulus, groupFigures: d.groupFigures ?? [] };
    }
    setDrafts((ds) => [...ds.slice(0, cur + 1), next, ...ds.slice(cur + 1)]);
    setCur(cur + 1);
    setProblems([]);
    if (!wide()) setStudent(false);
  };
  const duplicate = () => {
    const copy = { ...withUid({ ...d, id: undefined, uid: undefined }), dirty: true };
    setDrafts((ds) => [...ds.slice(0, cur + 1), copy, ...ds.slice(cur + 1)]);
    setCur(cur + 1);
    notify("Copia lista: cámbiale los números o el contexto.");
  };
  const moveOption = (i, by) => update((x) => reorderOptions(x, [0, 1, 2, 3].map((k) => (k === i ? i + by : k === i + by ? i : k))));
  const shuffle = () => { update((x) => reorderOptions(x, shuffled())); notify("Opciones barajadas. La respuesta correcta se movió con su texto."); };
  const shareWithPrevious = () => {
    const prev = drafts[cur - 1];
    if (!prev) return;
    const gid = prev.groupId ?? `g${uid()}`;
    setDrafts((ds) => ds.map((x, i) => {
      if (i === cur - 1 && !prev.groupId) return { ...x, groupId: gid, groupText: x.stimulus, groupFigures: [], stimulus: "", dirty: true };
      if (i === cur) return { ...x, groupId: gid, groupText: prev.groupId ? prev.groupText : prev.stimulus, groupFigures: prev.groupFigures ?? [], dirty: true };
      return x;
    }));
  };
  const leaveGroup = () => update((x) => ({ ...x, groupId: null, stimulus: [x.groupText, x.stimulus].filter((t) => t.trim()).join("\n\n"), figures: [...(x.figures ?? []), ...(x.groupFigures ?? [])], groupText: "", groupFigures: [] }));
  const removeDraft = async () => {
    if (d.id && !(await confirmDialog("Esta pregunta ya está guardada. ¿Quitarla solo de esta lista? Sigue guardada en Mis preguntas.", { confirmLabel: "Quitar de la lista" }))) return;
    setDrafts((ds) => (ds.length === 1 ? [withUid(emptyDraft())] : ds.filter((_, i) => i !== cur)));
    setCur(Math.max(0, cur - 1));
  };
  const applyToAll = () => {
    setDrafts((ds) => ds.map((x) => ({ ...x, area: d.area, visibility: d.visibility, dificultad: x.dificultad || d.dificultad, competencia: x.competencia || d.competencia, tema: x.tema || d.tema, dirty: true })));
    notify("Área, visibilidad y datos aplicados a todas las preguntas de la lista.");
  };
  const removeFigure = (id, group) => {
    const drop = (t) => t.replace(new RegExp(`\\n*\\[\\[figura:${id}\\]\\]\\n*`, "g"), "\n\n").trim();
    if (group) setGroup((x) => ({ groupFigures: x.groupFigures.filter((f) => f.id !== id), groupText: drop(x.groupText) }));
    else update((x) => ({ ...x, figures: x.figures.filter((f) => f.id !== id), stem: drop(x.stem), stimulus: drop(x.stimulus) }));
  };
  const putFigure = (id) => {
    if (!placeFigure(rich.ctx.active.current, id, figs)) notify("Haz clic en el texto donde va la figura y vuelve a tocar «Poner en el texto».");
  };
  const uploadTo = async (files, target) => {
    try {
      const url = await shrinkImage(files[0], 1400, 0.86);
      if (target === "fig") update((x) => ({ ...x, figures: [...(x.figures ?? []), { id: newFigId(), url }] }));
      else if (target === "group") { const f = { id: newFigId(), url }; setGroup((x) => ({ groupFigures: [...(x.groupFigures ?? []), f] })); }
      else setOptionImage(LETTERS.indexOf(target.slice(4)), url);
    } catch {
      notify("No se pudo leer esa imagen.", true);
    }
  };

  // ---- saving ----------------------------------------------------------------------------------------------
  const saveOne = async (x) => {
    // `saver` stores the draft somewhere else (a school's version of a bank question) and returns { id }.
    const saved = saver ? await saver(x) : await api.saveTeacherQuestion(draftToRow(x, { schoolId: profile.school_id, ownerId: profile.id }), x.id ?? null);
    anySaved.current = true;
    return { ...x, id: saved?.id ?? x.id, dirty: false };
  };
  const save = async (all) => {
    const list = all ? drafts.map((x, i) => [x, i]).filter(([x]) => x.dirty && !isBlank(x)) : [[d, cur]];
    const bad = list.map(([x, i]) => [i, validateDraft(x)]).filter(([, p]) => p.length);
    if (!all && bad.length) { setProblems(bad[0][1]); return false; }
    setProblems([]);
    setSaving(true);
    let done = 0;
    await guard(async () => {
      for (const [x, i] of list) {
        if (validateDraft(x).length) continue;
        const savedX = await saveOne(x);
        setDrafts((ds) => ds.map((y) => (y.uid === x.uid ? { ...savedX, uid: y.uid } : y)));
        done += 1;
        if (!all) i === cur && notify("Pregunta guardada.");
      }
    });
    setSaving(false);
    if (all) {
      if (bad.length) notify(`Guardé ${done}. Faltan datos en ${bad.length}: ${bad.map(([i]) => i + 1).join(", ")} (marcadas en rojo arriba).`, true);
      else notify(done ? `Guardé ${done} pregunta${done === 1 ? "" : "s"}.` : "No hay cambios por guardar.");
    }
    return done > 0;
  };
  const saveAndNext = async () => { if (await save(false)) { if (cur < drafts.length - 1) setCur(cur + 1); else add(false); } };
  const dirtyCount = drafts.filter((x) => x.dirty && !isBlank(x)).length;
  const close = (force = false) => {
    if (!force && dirtyCount) { setLeaving(true); return; }
    doc?.close();
    if (force) clearSession(profile.id);
    onClose(anySaved.current);
  };

  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(e.shiftKey); }
      if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); setCur((c) => Math.min(drafts.length - 1, c + 1)); }
      if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); setCur((c) => Math.max(0, c - 1)); }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  useEffect(() => {
    const warn = (e) => { if (dirtyCount) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyCount]);

  // ---- student view ---------------------------------------------------------------------------------------
  const previewQ = useMemo(() => {
    const q = rowToQuestion({ ...draftToRow(d, { schoolId: profile.school_id, ownerId: profile.id }), id: `preview-${d.uid}` }, cur + 1);
    if (q.group) {
      const same = drafts.map((x, i) => (x.groupId === d.groupId ? i + 1 : null)).filter(Boolean);
      q.group = { ...q.group, from: Math.min(...same), to: Math.max(...same) };
    }
    return q;
  }, [d, drafts, cur, profile]);

  // What is written, or was opened from «Agregar».
  const open = (part) => Boolean(extras[d.uid]?.[part]);
  const has = {
    stimulus: open("stimulus") || Boolean(d.stimulus.trim()),
    explanation: open("explanation") || Boolean(d.explanation.trim()),
    hint: open("hint") || Boolean(d.hint?.trim()),
    feedback: open("feedback") || (d.feedback ?? []).some((x) => x.trim()),
  };
  const focusField = (label) => setTimeout(() => document.querySelector(`.qb-work [data-field="${label}"] [role="textbox"], .qb-work [data-field="${label}"] textarea, .qb-work [data-field="${label}"] input`)?.focus(), 30);
  const addPart = (part) => { setExtras((e) => ({ ...e, [d.uid]: { ...e[d.uid], [part]: true } })); focusField(part); };
  const optionsDone = d.options.filter((o, i) => o.trim() || d.optionImages?.[i]).length;
  const checks = [
    { id: "stem", done: Boolean(d.stem.trim() || (d.groupId && d.groupText.trim())), label: "Enunciado" },
    { id: `opt${LETTERS[Math.max(0, d.options.findIndex((o, i) => !o.trim() && !d.optionImages?.[i]))]}`, done: optionsDone === 4, label: optionsDone === 4 ? "Opciones" : `Opciones: ${optionsDone} de 4` },
    { id: "answer", done: Boolean(d.answer), label: d.answer ? `Respuesta: ${d.answer}` : "Respuesta" },
  ];
  const ready = checks.every((c) => c.done);
  const tips = reviewDraft(d, drafts);
  const fixTip = (id) => {
    if (id === "order") update((x) => reorderOptions(x, numericOrder(x.options) ?? [0, 1, 2, 3]));
    if (id === "same") shuffle();
    if (id === "why") addPart("explanation");
  };
  const groupRange = d.groupId ? drafts.map((x, i) => (x.groupId === d.groupId ? i + 1 : null)).filter(Boolean) : [];
  const stateOf = (x) => (isBlank(x) ? "new" : x.dirty ? (validateDraft(x).length ? "todo" : "dirty") : "saved");
  const field = (name) => ({ name: `${d.uid}-${name}` });

  const figureList = (list, group) => (list ?? []).length > 0 && (
    <div className="qb-figs">
      {list.map((f) => (
        <div className="qb-fig" key={f.id}>
          <img src={f.url} alt="Figura" />
          <div className="qb-figbtns">
            <button type="button" className="qb-tool" onMouseDown={(e) => e.preventDefault()} onClick={() => putFigure(f.id)}>Poner en el texto</button>
            <button type="button" className="qb-tool danger" onClick={() => removeFigure(f.id, group)}>Quitar</button>
          </div>
        </div>
      ))}
    </div>
  );
  const allFigs = [...(d.figures ?? []), ...(d.groupFigures ?? [])];
  const figureMenu = allFigs.length > 0 && (
    <FigureMenu figs={allFigs} onPick={putFigure} />
  );

  // Full-screen editor, portaled to #root so no animated page around it can shrink its position: fixed.
  return createPortal(
    <div className={`qb-work${pdf ? " with-pdf" : ""}${student && !starting ? " with-view" : ""}`} data-tab={pdf ? tab : "form"}>
      <header className="qb-top">
        <button type="button" className="qb-back" aria-label="Volver a Mis preguntas" onClick={() => close()}><Icon name="left" /></button>
        <nav className="qb-strip" aria-label="Preguntas de esta sesión">
          {!starting && drafts.map((x, i) => {
            const prevSame = i > 0 && x.groupId && drafts[i - 1].groupId === x.groupId;
            const nextSame = i < drafts.length - 1 && x.groupId && drafts[i + 1].groupId === x.groupId;
            return (
              <button key={x.uid} type="button" aria-current={i === cur} aria-label={`Pregunta ${i + 1}${{ new: ", vacía", saved: ", guardada", todo: ", le falta algo", dirty: ", sin guardar" }[stateOf(x)]}`} title={x.groupId ? "Comparte texto" : undefined}
                className={`qb-chip ${stateOf(x)}${i === cur ? " now" : ""}${x.groupId ? " grp" : ""}${prevSame ? " join-l" : ""}${nextSame ? " join-r" : ""}`}
                onClick={() => { setCur(i); setProblems([]); }}>{i + 1}</button>
            );
          })}
          {!starting && !saver && <button type="button" className="qb-chip add" onClick={() => add(false)} aria-label="Agregar otra pregunta" title="Agregar otra pregunta"><Icon name="plus" /></button>}
        </nav>
        <span className="qb-grow" />
        {!starting && (
          <>
            <span className="caption qb-savestate">{saving ? "Guardando…" : dirtyCount ? `${dirtyCount} sin guardar` : "Todo guardado"}</span>
            <button type="button" className={student ? "qb-tool on" : "qb-tool"} aria-pressed={student} onClick={() => setStudent(!student)}><Icon name={student ? "pencil" : "user"} /> <span className="qb-viewon">{student ? "Ocultar vista" : "Ver como estudiante"}</span><span className="qb-viewoff">{student ? "Seguir escribiendo" : "Ver como estudiante"}</span></button>
            <button type="button" className="secondary" disabled={saving || !dirtyCount} onClick={() => save(true)} title="Ctrl+Shift+S">Guardar todo</button>
          </>
        )}
      </header>
      {pdf && (
        <div className="qb-tabs" role="tablist" aria-label="Paneles">
          {[["pdf", "Documento"], ["form", "Pregunta"]].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
      )}

      {starting ? (
        <section className="qb-start" aria-label="Cómo empezar">
          <h1>¿Cómo la <span className="cx-stk">hacemos</span>?</h1>
          <div className="qb-ways">
            <button type="button" className="qb-way lima" onClick={() => { setStarting(false); focusField("stem"); }}>
              <Icon name="pencil" /><strong>Escribirla</strong><span>En la hoja, tal como la verá el estudiante.</span></button>
            <button type="button" className="qb-way sol" onClick={() => setPasting(true)}>
              <Icon name="grid" /><strong>Pegarla</strong><span>Desde Word, un correo o WhatsApp. Una o varias a la vez.</span></button>
            <FileButton className="qb-way cielo" accept="application/pdf,image/*" multiple onFiles={openFiles} label="Abrir PDF o fotos">
              <Icon name="camera" /><strong>Abrir PDF o fotos</strong><span>Recortas las gráficas y el texto se lee solo.</span></FileButton>
          </div>
          {recent.length > 0 && (
            <div className="qb-recent">
              <span className="label">Documentos recientes</span>
              {recent.map((r) => (
                <span key={r.id} className="qb-recent-row">
                  <button type="button" className="link" onClick={() => openRecent(r)}>{r.name}</button>
                  <button type="button" className="qb-icon" aria-label={`Olvidar ${r.name}`} title="Quitar de recientes" onClick={() => forget(r)}><Icon name="close" /></button>
                </span>
              ))}
            </div>
          )}
          <p className="caption">Usa solo material propio o que tengas derecho a usar, sin datos de estudiantes. Tu documento se queda en este computador.</p>
          {busy && <div className="qb-busy" role="status"><span className="qb-spin" aria-hidden="true" />{busy}</div>}
        </section>
      ) : (
        <div className="qb-panes">
          {pdf && (
            <section className="qb-pane pdf" aria-label="Documento">
              <SourcePane doc={doc} page={page} setPage={setPage} anchor={d.source} recent={recent} onOpenFiles={openFiles} onOpenRecent={openRecent} onForget={forget} onHide={() => { setPdf(false); setTab("form"); }}
                onDetect={() => detect(false)} targets={targets} activeName={rich.activeName} onImage={onImage} onText={onText} busy={busy} setBusy={setBusy} notify={notify} pendingTarget={pending} />
            </section>
          )}

          <section className="qb-pane form" aria-label="Pregunta">
              <RichCtx.Provider value={rich.ctx}>
                <Toolbar ctx={rich.ctx} code={rich.code} setCode={rich.setCode} inTable={rich.inTable} activeName={rich.activeName}
                  onFormula={() => openFormula(rich.ctx.active.current, null)} onChem={() => openFormula(rich.ctx.active.current, null, true)} figureMenu={figureMenu} />
                <div className="qb-formscroll">
                  <div className="qb-desk">
                    <div className="qb-main">
                      <div className="qb-areas" role="radiogroup" aria-label="Área">
                        {TEACHER_AREAS.map((a) => (
                          <button key={a} type="button" role="radio" aria-checked={d.area === a} className={d.area === a ? "qb-area on" : "qb-area"} style={{ "--c": areaColor(a) }} onClick={() => set("area")(a)}>{a}</button>
                        ))}
                      </div>

                      <article className="qb-sheet" style={{ "--c": areaColor(d.area) }}>
                        <header>
                          <span className="qb-tag">Pregunta {cur + 1}</span>
                          <AreaGlyph area={d.area} className="qb-glyph" />
                        </header>

                        {d.groupId && (
                          <div className="qb-group" data-field="group">
                            <div className="qb-row">
                              <span className="label">Lo comparten las preguntas {groupRange[0]} a {groupRange[groupRange.length - 1]}</span>
                              <span className="qb-grow" />
                              <FileButton className="qb-tool" accept="image/*" onFiles={(f) => uploadTo(f, "group")} label="Subir imagen del texto compartido"><Icon name="image" /> Imagen</FileButton>
                              <button type="button" className="qb-tool" onClick={() => askCrop("group")}>Recortar del PDF</button>
                              <button type="button" className="qb-tool" onClick={leaveGroup}>Separar</button>
                            </div>
                            <RichField {...field("group")} key={`${d.groupId}-g`} label="Texto compartido" value={d.groupText} onChange={(v) => setGroup({ groupText: v })} placeholder="La lectura, tabla o situación que comparten estas preguntas" />
                            {figureList(d.groupFigures, true)}
                          </div>
                        )}

                        {has.stimulus && <div data-field="stimulus"><RichField {...field("stimulus")} key={`${d.uid}-s`} label={d.groupId ? "Texto propio de esta pregunta" : "Texto de apoyo"} value={d.stimulus} onChange={set("stimulus")} placeholder="La lectura, la situación o los datos" /></div>}
                        {figureList(d.figures, false)}
                        <div data-field="stem" className="qb-stem"><RichField {...field("stem")} key={`${d.uid}-q`} label="Enunciado" value={d.stem} onChange={set("stem")} placeholder="Escribe aquí la pregunta. También puedes pegar una imagen; Ctrl+M escribe una fórmula." /></div>

                        <div className="qb-opts" role="group" aria-label="Opciones">
                          {!d.answer && <span className="qb-tip">Toca la letra de la respuesta correcta</span>}
                          {LETTERS.map((l, i) => (
                            <div key={l} className={d.answer === l ? "qb-opt right" : "qb-opt"} data-field={`opt${l}`}>
                              <button type="button" className="qb-letter" aria-pressed={d.answer === l} aria-label={`Opción ${l} es la correcta`} onClick={() => set("answer")(l)}>{d.answer === l ? <Icon name="check" /> : l}</button>
                              {d.optionImages?.[i] ? (
                                <div className="qb-optimg"><img src={d.optionImages[i]} alt={`Opción ${l}`} /><button type="button" className="qb-tool danger" onClick={() => setOptionImage(i, null)}>Quitar imagen</button></div>
                              ) : (
                                <RichField {...field(`opt${l}`)} key={`${d.uid}-${l}`} label={`Opción ${l}`} small value={d.options[i]} onChange={(v) => setOption(i, v)} placeholder={`Opción ${l}`} />
                              )}
                              <div className="qb-optbtns">
                                <button type="button" className="qb-icon" aria-label={`Subir la opción ${l}`} title="Subir" disabled={i === 0} onClick={() => moveOption(i, -1)}><Icon name="left" className="up" /></button>
                                <button type="button" className="qb-icon" aria-label={`Bajar la opción ${l}`} title="Bajar" disabled={i === 3} onClick={() => moveOption(i, 1)}><Icon name="right" className="up" /></button>
                                <button type="button" className="qb-icon" aria-label={`Recortar la opción ${l} del PDF`} title="Recortar del PDF" onClick={() => askCrop(`opt-${l}`)}><Icon name="camera" /></button>
                                {!d.optionImages?.[i] && <FileButton className="qb-icon" accept="image/*" onFiles={(f) => uploadTo(f, `opt-${l}`)} label={`Imagen para la opción ${l}`}><Icon name="image" /></FileButton>}
                              </div>
                              {has.feedback && l !== d.answer && (
                                <input className="qb-why" maxLength={240} aria-label={`Por qué no es ${l}`} value={d.feedback?.[i] ?? ""} placeholder={`Por qué no es ${l}: qué confunde quien la elige`}
                                  onChange={(e) => update((x) => ({ ...x, feedback: LETTERS.map((_, j) => (j === i ? e.target.value : x.feedback?.[j] ?? "")) }))} />
                              )}
                            </div>
                          ))}
                        </div>

                        {has.hint && (
                          <label className="qb-field" data-field="hint"><span className="label">Pista (antes de responder, si la actividad la permite)</span>
                            <textarea className="qb-why" rows={2} maxLength={300} value={d.hint ?? ""} onChange={(e) => set("hint")(e.target.value)} placeholder="Ej.: fíjate en qué cambia entre la tabla 1 y la 2" /></label>
                        )}
                        {has.explanation && <div data-field="explanation"><RichField {...field("expl")} key={`${d.uid}-e`} label="Explicación (al revisar)" value={d.explanation} onChange={set("explanation")} placeholder="Por qué esa es la respuesta" /></div>}
                      </article>

                      <div className="qb-adds" role="group" aria-label="Agregar a la pregunta">
                        <button type="button" className="qb-add" onClick={shuffle}><Icon name="repeat" /> Barajar opciones</button>
                        {!has.stimulus && <button type="button" className="qb-add" onClick={() => addPart("stimulus")}><Icon name="book" /> Texto de apoyo</button>}
                        <FileButton className="qb-add" accept="image/*" onFiles={(f) => uploadTo(f, "fig")} label="Subir imagen"><Icon name="image" /> Imagen</FileButton>
                        <button type="button" className="qb-add" onClick={() => askCrop("fig")}><Icon name="camera" /> Recortar de un PDF</button>
                        {!has.explanation && <button type="button" className="qb-add" onClick={() => addPart("explanation")}><Icon name="bulb" /> Explicación</button>}
                        {!has.hint && <button type="button" className="qb-add" onClick={() => addPart("hint")}><Icon name="flag" /> Pista</button>}
                        {!has.feedback && <button type="button" className="qb-add" onClick={() => addPart("feedback")}><Icon name="close" /> Por qué no las otras</button>}
                      </div>
                    </div>

                    <aside className="qb-side" aria-label="Detalles">
                      {tips.length > 0 && (
                        <div className="qb-tips"><strong>Para mejorarla</strong>
                          {tips.map((x) => <p key={x.id}>{x.text}{x.action && <> <button type="button" className="link" onClick={() => fixTip(x.id)}>{x.action}</button></>}</p>)}</div>
                      )}
                      <div className="qb-field"><span className="label">Dificultad</span>
                        <div className="qb-diff" role="radiogroup" aria-label="Dificultad">
                          {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={Number(d.dificultad) === n} aria-label={DIFFICULTY_LABEL[n]} title={DIFFICULTY_LABEL[n]} className={Number(d.dificultad) >= n ? "on" : ""} onClick={() => set("dificultad")(Number(d.dificultad) === n ? "" : String(n))}>{n}</button>)}
                        </div>
                        <span className="caption">{d.dificultad ? DIFFICULTY_LABEL[d.dificultad] : "Opcional"}</span></div>
                      <label className="qb-field"><span className="label">Tema</span>
                        <input className="qb-input" value={d.tema} onChange={(e) => set("tema")(e.target.value)} placeholder="Opcional" /></label>
                      <label className="qb-field"><span className="label">Competencia</span>
                        <input className="qb-input" value={d.competencia} onChange={(e) => set("competencia")(e.target.value)} placeholder="Opcional" /></label>
                      <div className="qb-field"><span className="label">Quién la usa</span>
                        <Segmented label="Quién puede usarla" value={d.visibility} onChange={set("visibility")} options={[{ value: "private", label: "Solo yo" }, { value: "school", label: "Mi colegio" }]} /></div>
                      {drafts.length > 1 && <button type="button" className="link" onClick={applyToAll}>Usar estos detalles en todas</button>}
                      {!saver && (
                        <div className="qb-field"><span className="label">Varias con el mismo texto</span>
                          <button type="button" className="qb-tool" onClick={() => add(true)}><Icon name="plus" /> Otra con este texto</button>
                          {cur > 0 && !d.groupId && <button type="button" className="qb-tool" onClick={shareWithPrevious}>Usar el texto de la {cur}</button>}</div>
                      )}
                      {!saver && <div className="qb-field"><span className="label">Esta pregunta</span>
                        <button type="button" className="qb-tool" onClick={duplicate}>Duplicar</button>
                        <button type="button" className="qb-tool danger" onClick={removeDraft}>Quitar de la lista</button></div>}
                    </aside>
                  </div>
                </div>
              </RichCtx.Provider>
            <footer className="qb-foot">
              {problems.length > 0 && <div role="alert" className="notice error">{problems.map((m) => <div key={m}>{m}</div>)}</div>}
              <div className={ready ? "qb-ready done" : "qb-ready"} role="group" aria-label="Qué le falta">
                <strong>{ready ? "Lista para usar" : "Le falta"}</strong>
                {checks.map((c) => (
                  <button key={c.id} type="button" className={c.done ? "qb-check done" : "qb-check"} disabled={c.done || c.id === "answer"} onClick={() => focusField(c.id)}>
                    <span className="qb-dot" aria-hidden="true">{c.done && <Icon name="check" />}</span>{c.label}</button>
                ))}
              </div>
              <div className="qb-row">
                {!saver && <button type="button" className="qb-tool" onClick={() => setPasting(true)}>Pegar preguntas</button>}
                <span className="qb-grow" />
                {cur < drafts.length - 1 && <button type="button" className="qb-tool" onClick={() => { setCur(cur + 1); setProblems([]); }}>Siguiente</button>}
                {!saver && <button type="button" className="secondary" disabled={saving} onClick={saveAndNext}>{cur < drafts.length - 1 ? "Guardar y seguir" : "Guardar y otra"}</button>}
                <button type="button" className="primary" disabled={saving} onClick={() => save(false)} title="Ctrl+S">{saving ? "Guardando…" : "Guardar"}</button>
              </div>
            </footer>
          </section>

          {student && (
            <section className="qb-pane preview" aria-label="Vista del estudiante">
              <div className="qb-formscroll">
                <div className="qb-seen">
                  <div className="qb-row">
                    <span className="label">Así la verán los estudiantes</span>
                    <span className="qb-grow" />
                    <Segmented label="Mostrar" value={showKey ? "key" : "plain"} onChange={(v) => setShowKey(v === "key")} options={[{ value: "plain", label: "Al responder" }, { value: "key", label: "Al revisar" }]} />
                  </div>
                  <QuestionView question={previewQ} answer={null} figures={null} report={false} examLabel="" graded={showKey} review={showKey && d.answer ? { correctLetter: d.answer } : undefined} />
                  {showKey && d.explanation.trim() && <div className="card qb-explain"><span className="label">Explicación</span><RichText html={d.explanation} className="stimulus" /></div>}
                  {showKey && (d.feedback ?? []).some((x, i) => x.trim() && LETTERS[i] !== d.answer) && (
                    <div className="card qb-explain"><span className="label">Si eligen otra opción</span>
                      {LETTERS.map((l, i) => (d.feedback?.[i]?.trim() && l !== d.answer ? <p key={l}><b>{l}:</b> {d.feedback[i]}</p> : null))}</div>
                  )}
                  {!showKey && d.hint?.trim() && <div className="card qb-explain"><span className="label">Pista</span><p>{d.hint}</p></div>}
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {pasting && <PasteDialog onClose={() => setPasting(false)} onDone={addPasted} />}
      {toast && <div className={toast.bad ? "qb-toast bad" : "qb-toast"} role="status">{toast.text}</div>}
      {formula && (
        <FormulaDialog initial={formula.tex} chem={formula.chem}
          onClose={() => setFormula(null)}
          onRemove={formula.chip ? () => { placeFormula(formula.api, formula.chip, ""); setFormula(null); } : null}
          onDone={(tex) => {
            if (!formula.api) notify("Haz clic primero en el campo donde va la fórmula.");
            else placeFormula(formula.api, formula.chip, tex);
            setFormula(null);
          }} />
      )}
      {crop && <CropDialog source={crop.canvas} target={targetLabel(crop.target)} onClose={() => setCrop(null)} onDone={useImage} />}
      {detected && (
        <Dialog title="Detectar preguntas" onClose={() => setDetected(null)}>
          {detected.found.length ? (
            <>
              <p>Encontré <b>{detected.found.length}</b> preguntas numeradas ({detected.found[0].number} a {detected.found[detected.found.length - 1].number}){Object.keys(detected.key).length ? <>, y la clave de respuestas de <b>{Object.keys(detected.key).length}</b>.</> : "."}</p>
              <p className="caption">Las agrego a la lista con su enunciado y opciones. Después revisa cada una con la página al lado, recorta sus gráficas y marca la respuesta si falta.</p>
              <div className="report-actions">
                <button type="button" className="secondary" onClick={() => setDetected(null)}>Cancelar</button>
                <button type="button" className="primary" onClick={addDetected}>Agregar {detected.found.length} preguntas</button>
              </div>
            </>
          ) : (
            <>
              <p>{detected.scanned ? "Este documento es escaneado (sus páginas son imágenes). Puedo leerlo con OCR, que tarda más y se equivoca más que un PDF con texto." : "No encontré preguntas numeradas (1., 2., 3. …) en el documento."}</p>
              <div className="report-actions">
                <button type="button" className="secondary" onClick={() => setDetected(null)}>Cerrar</button>
                {detected.scanned && <button type="button" className="primary" onClick={() => { setDetected(null); detect(true); }}>Leer con OCR</button>}
              </div>
            </>
          )}
        </Dialog>
      )}
      {leaving && (
        <Dialog title="Hay preguntas sin guardar" onClose={() => setLeaving(false)}>
          <p>{dirtyCount === 1 ? "Una pregunta tiene" : `${dirtyCount} preguntas tienen`} cambios sin guardar. Quedan guardados en este navegador por si vuelves.</p>
          <div className="report-actions">
            <button type="button" className="secondary" onClick={() => setLeaving(false)}>Seguir editando</button>
            <button type="button" className="secondary" onClick={() => { setLeaving(false); doc?.close(); onClose(anySaved.current); }}>Salir</button>
            <button type="button" className="primary" onClick={async () => { setLeaving(false); await save(true); }}>Guardar todo</button>
          </div>
        </Dialog>
      )}
    </div>,
    (typeof document !== "undefined" && document.getElementById("root")) || document.body,
  );
}


function FigureMenu({ figs, onPick }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="qb-symwrap">
      <button type="button" className="qb-tool" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}>Imagen en el texto</button>
      {open && (
        <span className="qb-syms figs" role="menu">
          {figs.map((f) => (
            <button key={f.id} type="button" role="menuitem" title="Poner aquí" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(f.id); setOpen(false); }}><img src={f.url} alt="Figura" /></button>
          ))}
        </span>
      )}
    </span>
  );
}
