import { Step } from "../components/PhoneScreen.jsx";
import Icon from "../components/Icon.jsx";
import Rows from "../components/Rows.jsx";
import Empty from "../components/Empty.jsx";
import { useEffect, useState } from "react";
import { confirmDialog, Select } from "../components/Controls.jsx";
import QuestionView from "../components/QuestionView.jsx";
import RichText from "../components/RichText.jsx";
import { questionStats } from "../lib/questionStats.js";
import { loadQuestionControl } from "../lib/questionControl.js";
import { useIndex } from "../lib/questionUse.js";
import { UseBadge, UseHistory } from "../components/QuestionUse.jsx";
import { Bars } from "./Dashboard.jsx";
import { Dialog } from "./builder/ui.jsx";
import { DIFFICULTY_LABEL } from "../lib/bank.js";
import { areaColor } from "../lib/brand.js";
import { clearSession, loadSession } from "../lib/builder/docStore.js";
import { TEACHER_SLUG, draftFromRow, teacherExam } from "../lib/teacherExam.js";
import Workspace from "./builder/Workspace.jsx";
import "./builder/builder.css";

// “Mis preguntas”: los docentes escriben las suyas, a mano o desde su propio PDF. Nunca se mezclan con el banco
// ICFES ni con la banda estimada. La lista se filtra (área, dificultad, quién la escribió, compartidas, con imagen,
// sin explicación), muestra cómo la han respondido los estudiantes, se previsualiza como la ve el estudiante y
// admite acciones en grupo (compartir, dejar solo tuyas, cambiar dificultad, borrar).
const SORTS = [["recent", "Más recientes"], ["area", "Por área"], ["hard", "Más difíciles primero"], ["used", "Más respondidas"]];
const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export default function QuestionBuilder({ api, profile, guard, setNotice }) {
  const [rows, setRows] = useState([]);
  const [work, setWork] = useState(null);
  const [filter, setFilter] = useState("");
  const [areas, setAreas] = useState([]);
  const [diffs, setDiffs] = useState([]);
  const [who, setWho] = useState("all");
  const [flags, setFlags] = useState([]);
  const [sort, setSort] = useState("recent");
  const [picked, setPicked] = useState([]);
  const [preview, setPreview] = useState(null);
  const [stats, setStats] = useState(new Map());
  const [resume, setResume] = useState(null);
  const [more, setMore] = useState(false); // the rest of the filters
  const [uses, setUses] = useState({ index: new Map(), schoolWide: true });
  const load = () => guard(async () => setRows(await api.teacherQuestions()));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!work) loadSession(profile.id).then((s) => setResume(s?.drafts?.length ? s : null)); }, [work, profile.id]);
  // How students answered them (every delivered attempt with teacher questions this teacher may read).
  useEffect(() => {
    if (!api.examAttempts || rows.length === 0) return;
    const answer = new Map(rows.map((r) => [r.id, r.answer]));
    api.examAttempts(TEACHER_SLUG).then((all) => setStats(questionStats(all, (k) => answer.get(k) ?? null)), () => {});
  }, [api, rows]);
  // Where each one was already used (activities, lessons, live games), from Control de preguntas.
  useEffect(() => { loadQuestionControl(api).then((qc) => setUses({ index: useIndex(qc.uses, TEACHER_SLUG), schoolWide: qc.schoolWide }), () => {}); }, [api, rows]);

  const plain = (h) => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const hasImage = (r) => r.question_json?.traced?.length > 0 || r.question_json?.options?.some((o) => o.traced);
  const FLAGS = [
    ["shared", "Compartidas", (r) => r.visibility === "school"], ["image", "Con imagen", hasImage],
    ["noexpl", "Sin explicación", (r) => !r.explanation], ["suspect", "Revisar clave", (r) => Boolean(stats.get(r.id)?.suspect)],
    ["unused", "Nunca usada", (r) => !stats.get(r.id) && !uses.index.get(r.id)?.length],
  ];
  const areaOf = (r) => r.area || "Otra";
  const text = filter.trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (text && !`${r.question_json?.stem_md ?? ""} ${r.question_json?.group?.stimulus_md ?? ""} ${r.area} ${r.tema ?? ""} ${r.competencia ?? ""}`.toLowerCase().includes(text)) return false;
    if (areas.length && !areas.includes(areaOf(r))) return false;
    if (diffs.length && !diffs.includes(Number(r.dificultad))) return false;
    if (who === "mine" && r.owner_id !== profile.id) return false;
    if (who === "others" && r.owner_id === profile.id) return false;
    return flags.every((f) => FLAGS.find((x) => x[0] === f)[2](r));
  }).sort((a, b) => {
    if (sort === "area") return areaOf(a).localeCompare(areaOf(b), "es");
    if (sort === "hard") return (stats.get(a.id)?.pct ?? 101) - (stats.get(b.id)?.pct ?? 101);
    if (sort === "used") return (stats.get(b.id)?.answered ?? 0) - (stats.get(a.id)?.answered ?? 0);
    return new Date(b.created_at ?? 0) - new Date(a.created_at ?? 0);
  });
  const mineIds = new Set(rows.filter((r) => r.owner_id === profile.id).map((r) => r.id));
  const sel = picked.filter((id) => mineIds.has(id));
  const allAreas = [...new Set(rows.map(areaOf))];

  const remove = async (r) => {
    if (!(await confirmDialog("¿Borrar esta pregunta? Las asignaciones que ya la usan dejarán de mostrarla.", { confirmLabel: "Borrar", danger: true }))) return;
    guard(async () => { await api.deleteTeacherQuestion(r.id); await load(); });
  };
  const bulk = async (kind, value) => {
    if (sel.length === 0) return;
    if (kind === "delete" && !(await confirmDialog(`¿Borrar ${sel.length} ${sel.length === 1 ? "pregunta" : "preguntas"}? Las asignaciones que ya las usan dejarán de mostrarlas.`, { confirmLabel: "Borrar", danger: true }))) return;
    guard(async () => {
      for (const id of sel) {
        if (kind === "delete") await api.deleteTeacherQuestion(id);
        else await api.saveTeacherQuestion(kind === "share" ? { visibility: value } : { dificultad: value }, id);
      }
      setNotice(`${sel.length} ${sel.length === 1 ? "pregunta actualizada" : "preguntas actualizadas"}.`);
      setPicked([]);
      await load();
    });
  };
  // A question that shares its text opens with the rest of its group (the ones this teacher owns), in list order.
  const edit = (r) => {
    const gid = r.question_json?.group?.id;
    const mine = gid ? rows.filter((x) => x.question_json?.group?.id === gid && x.owner_id === profile.id).reverse() : [r];
    setWork({ drafts: mine.map(draftFromRow), at: Math.max(0, mine.indexOf(r)) });
  };
  const copy = (r) => setWork({ drafts: [{ ...draftFromRow(r), id: undefined, visibility: "private", dirty: true }], at: 0 });
  // A variant: same question to rewrite (other numbers, other context), kept private until saved.
  const variant = (r) => setWork({ drafts: [{ ...draftFromRow(r), id: undefined, visibility: "private", groupId: null, groupText: "", groupFigures: [], dirty: true }], at: 0 });

  if (work) {
    return <Workspace api={api} profile={profile} guard={guard} initial={work.drafts} startAt={work.at}
      onClose={async (saved) => { setWork(null); setNotice(saved ? "Preguntas guardadas." : ""); await load(); }} />;
  }
  const nf = areas.length + diffs.length + flags.length + (who !== "all" ? 1 : 0);
  const pv = preview ? rows.find((r) => r.id === preview) : null;
  const pvExam = pv ? teacherExam([pv]) : null;
  const pvStats = pv ? stats.get(pv.id) : null;
  return (
    <>
      {resume && (
        <div className="card t-card qb-resume">
          <span><b>{resume.drafts.length === 1 ? "Una pregunta quedó" : `${resume.drafts.length} preguntas quedaron`} sin guardar</b> la última vez.</span>
          <span className="qb-grow" />
          <button type="button" className="link" onClick={() => { clearSession(profile.id); setResume(null); }}>Descartar</button>
          <button type="button" className="primary" onClick={() => setWork({ drafts: resume.drafts, at: 0 })}>Seguir donde iba</button>
        </div>
      )}
      <div className="lb mq-bar">
        {rows.length > 0 && <input className="qb-input" type="search" placeholder="Buscar en el texto, tema o competencia" aria-label="Buscar mis preguntas" value={filter} onChange={(e) => setFilter(e.target.value)} />}
        {rows.length > 0 && <button type="button" className={nf ? "secondary fl-btn on" : "secondary fl-btn"} aria-expanded={more} onClick={() => setMore(!more)}><Icon name="filter" size={17} />Filtros{nf ? <b>{nf}</b> : null}</button>}
        {rows.length > 0 && <button type="button" className="primary" onClick={() => setWork({ drafts: [], at: 0 })}><Icon name="plus" size={18} />Nueva pregunta</button>}
      </div>
      {more && rows.length > 0 && (
        <Step title="Filtros" onClose={() => setMore(false)}>
        <div className="card t-card qb-filters">
          <div className="chips-row" role="group" aria-label="Área">
            {allAreas.map((a) => <button key={a} type="button" aria-pressed={areas.includes(a)} className={areas.includes(a) ? "chip on" : "chip"} onClick={() => setAreas(toggle(areas, a))}>{a} <span className="muted">{rows.filter((r) => areaOf(r) === a).length}</span></button>)}
          </div>
          <div className="chips-row" role="group" aria-label="Dificultad y contenido">
            {[1, 2, 3, 4, 5].map((d) => <button key={d} type="button" aria-pressed={diffs.includes(d)} className={diffs.includes(d) ? "chip on" : "chip"} onClick={() => setDiffs(toggle(diffs, d))}>{DIFFICULTY_LABEL[d]}</button>)}
            {FLAGS.map(([id, label]) => <button key={id} type="button" aria-pressed={flags.includes(id)} className={flags.includes(id) ? "chip on" : "chip"} onClick={() => setFlags(toggle(flags, id))}>{label}</button>)}
          </div>
          <div className="qb-filterbar">
            <div className="segmented small" role="radiogroup" aria-label="Quién la escribió">
              {[["all", "Todas"], ["mine", "Mías"], ["others", "De colegas"]].map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={who === id} className={who === id ? "seg active" : "seg"} onClick={() => setWho(id)}>{l}</button>)}
            </div>
            <Select value={sort} onChange={setSort} aria-label="Ordenar">{SORTS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</Select>
          </div>
        </div>
        </Step>
      )}
      {sel.length > 0 && (
        <div className="card t-card qb-bulk" role="toolbar" aria-label="Acciones con las elegidas">
          <b>{sel.length} {sel.length === 1 ? "elegida" : "elegidas"}</b>
          <button type="button" className="secondary" onClick={() => bulk("share", "school")}>Compartir con el colegio</button>
          <button type="button" className="secondary" onClick={() => bulk("share", "private")}>Solo mías</button>
          <Select value="" placeholder="Cambiar dificultad…" onChange={(v) => bulk("diff", Number(v))} aria-label="Cambiar dificultad">{[1, 2, 3, 4, 5].map((d) => <option key={d} value={String(d)}>{DIFFICULTY_LABEL[d]}</option>)}</Select>
          <button type="button" className="secondary danger" onClick={() => bulk("delete")}>Borrar</button>
          <button type="button" className="link" onClick={() => setPicked([])}>Quitar selección</button>
        </div>
      )}
      {shown.length === 0 && (
        <div className="card t-card">
          {rows.length === 0
            ? <Empty title="Aquí van tus preguntas" action="Nueva pregunta" onAction={() => setWork({ drafts: [], at: 0 })}>Escríbelas, pégalas desde Word o sácalas de un PDF. Después úsalas en tareas y juegos en vivo.</Empty>
            : <Empty small title="Ninguna coincide">Prueba con otra búsqueda o quita un filtro.</Empty>}
        </div>
      )}
      {shown.length > 0 && (
        <>
          <div className="mq-listhead">
            <span className="caption">{shown.length === rows.length ? `${rows.length} ${rows.length === 1 ? "pregunta" : "preguntas"}` : `${shown.length} de ${rows.length}`}</span>
            {shown.some((r) => mineIds.has(r.id)) && <button type="button" className="link" onClick={() => setPicked(sel.length ? [] : shown.filter((r) => mineIds.has(r.id)).map((r) => r.id))}>{sel.length ? "Quitar selección" : "Elegir todas las mías"}</button>}
          </div>
          <Rows key={JSON.stringify([filter, areas, diffs, flags, who, sort])} items={shown} first={12} step={24} className="mq-grid">
            {(r) => {
              const st = stats.get(r.id);
              const own = r.owner_id === profile.id;
              const words = plain(r.question_json?.stem_md || r.question_json?.group?.stimulus_md).slice(0, 220);
              return (
                <li key={r.id} className={picked.includes(r.id) ? "mq on" : "mq"} style={{ "--c": areaColor(areaOf(r)) }}>
                  <div className="mq-top">
                    {own && <input type="checkbox" aria-label={`Elegir: ${words.slice(0, 40)}`} checked={picked.includes(r.id)} onChange={() => setPicked(toggle(picked, r.id))} />}
                    <span className="mq-area">{areaOf(r)}</span>
                    <span className="caption">{own ? (r.visibility === "school" ? "Del colegio" : "Solo tuya") : "De otro docente"}</span>
                  </div>
                  <button type="button" className="mq-text" title="Ver como estudiante" onClick={() => setPreview(r.id)}>{words || "Pregunta con imagen"}</button>
                  <div className="mq-info">
                    <span className="chips-row">
                      {r.tema && <span className="badge">{r.tema}</span>}
                      {r.dificultad && <span className="badge">{DIFFICULTY_LABEL[r.dificultad]}</span>}
                      {r.question_json?.group && <span className="badge">Comparte texto</span>}
                      {hasImage(r) && <span className="badge">Con imagen</span>}
                      {(r.question_json?.hint || r.question_json?.feedback) && <span className="badge">Con ayudas</span>}
                      <UseBadge count={uses.index.get(r.id)?.length ?? 0} />
                      {st?.suspect && <span className="badge bad">Muchos eligen {st.suspect}: revisa la clave</span>}
                    </span>
                    {st && <span className="mq-stat" title={Object.entries(st.dist).map(([l, n]) => `${l}: ${n}`).join(" · ")}><span>{st.answered} {st.answered === 1 ? "respuesta" : "respuestas"} · {st.pct} % acierta</span><span className="mq-meter" aria-hidden="true"><i style={{ width: `${st.pct}%` }} /></span></span>}
                  </div>
                  <div className="mq-acts">
                    {own ? <><button type="button" className="main" onClick={() => edit(r)}>Editar</button><button type="button" title="Una copia para cambiarle los números o el contexto" onClick={() => variant(r)}>Variante</button><button type="button" className="del" onClick={() => remove(r)}>Borrar</button></>
                      : <><button type="button" className="main" onClick={() => copy(r)}>Copiar y editar</button><button type="button" onClick={() => setPreview(r.id)}>Ver</button></>}
                  </div>
                </li>
              );
            }}
          </Rows>
        </>
      )}
      {pv && (
        <Dialog title="Así la ve el estudiante" wide onClose={() => setPreview(null)}>
          <div className="qb-preview">
            <QuestionView question={pvExam.exam.questions[0]} answer={null} graded review={{ correctLetter: pv.answer }} figures={null} report={false} examLabel="" />
            {pv.explanation && <div className="card qb-explain"><span className="label">Explicación</span><RichText html={pv.explanation} className="stimulus" /></div>}
            {pv.question_json?.hint && <div className="card qb-explain"><span className="label">Pista</span><p>{pv.question_json.hint}</p></div>}
            {pvStats ? (
              <div className="card qb-explain">
                <span className="label">Cómo la respondieron · {pvStats.answered} {pvStats.answered === 1 ? "respuesta" : "respuestas"}</span>
                <Bars rows={["A", "B", "C", "D"].map((l) => ({ label: l, value: pvStats.answered ? Math.round(((pvStats.dist[l] ?? 0) / pvStats.answered) * 100) : 0, color: l === pv.answer ? "var(--ok)" : undefined }))} />
                <span className="caption">{pvStats.pct} % acierta: en la práctica resultó {pvStats.level}.{pvStats.suspect ? ` Más estudiantes eligen ${pvStats.suspect} que la respuesta marcada (${pv.answer}): revisa la clave o la redacción de ${pvStats.suspect}.` : ""}</span>
              </div>
            ) : <p className="caption">Nadie la ha respondido todavía.</p>}
            {(uses.index.get(pv.id)?.length ?? 0) > 0 && <UseHistory uses={uses.index.get(pv.id)} schoolWide={uses.schoolWide} />}
          </div>
        </Dialog>
      )}
    </>
  );
}
