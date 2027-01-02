import { useCallback, useEffect, useMemo, useState } from "react";
import { quotaLine, useBankQuota } from "../lib/protect.js";
import { confirmDialog, Select } from "../components/Controls.jsx";
import { areaColor } from "../lib/brand.js";
import { draftFromBank, overrideRow } from "../lib/overrides.js";
import Workspace from "./builder/Workspace.jsx";
import HomeRow from "../components/HomeRow.jsx";
import Sheet from "./teacher/Sheet.jsx";
import { UseHistory } from "../components/QuestionUse.jsx";
import { holdOf, useIndex } from "../lib/questionUse.js";
import { loadQuestionControl } from "../lib/questionControl.js";
import QuestionsPrint from "../components/QuestionsPrint.jsx";
import "./builder/builder.css";
import Loading from "../components/Loading.jsx";
import BankSnippet from "../components/BankSnippet.jsx";
import { snippet } from "../lib/bank.js";
import "./teacher/bank.css";

const plain = (h) => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const PAGE = 12;

// “Banco de preguntas”: cualquier docente puede corregir o adaptar una pregunta del banco. El cambio se guarda
// como versión del colegio: los estudiantes y docentes de este colegio ven la versión editada, el banco compartido
// no cambia y se puede volver a la original en cualquier momento.
// What chosen bank questions can become in one step (target ids: "clase" and "proyectar" make a class for projecting,
// the rest are presets of Nueva actividad).
const USES = [
  ["clase", "Diapositivas", "play"], ["proyectar", "Proyectar ahora", "expand"], ["hoja", "Hoja de trabajo", "print"],
  ["quiz", "Quiz", "check"], ["tarea", "Tarea", "book"], ["practica", "Práctica en clase", "pencil"], ["simulacro", "Examen con tiempo", "clock"], ["papel", "Examen en papel", "print"],
];

export default function BankEditor({ api, profile, exams, fetchExam, guard, setNotice, onConvert = null }) {
  const ready = (exams ?? []).filter((e) => e.status !== "proximamente");
  const [slug, setSlug] = useState(ready[0]?.slug ?? "");
  const [bundle, setBundle] = useState(null);
  const [versions, setVersions] = useState([]);
  const [text, setText] = useState("");
  const [area, setArea] = useState("");
  const [page, setPage] = useState(0);
  const [work, setWork] = useState(null);
  // Where the school already used each question, and its holds (Biblioteca › Control).
  const [qc, setQc] = useState(null);
  const [usage, setUsage] = useState(null);
  // Questions chosen to turn into slides, a worksheet, a quiz, an exam or a practice (this booklet only).
  const [chosen, setChosen] = useState(() => new Set());
  const [using, setUsing] = useState(false);
  const [printing, setPrinting] = useState(false);
  useEffect(() => { let on = true; loadQuestionControl(api).then((v) => on && setQc(v), () => {}); return () => { on = false; }; }, [api]);

  const load = useCallback(() => {
    if (!slug) return Promise.resolve();
    return guard(async () => {
      const [b, v] = await Promise.all([fetchExam(slug), api.questionOverrides(slug)]);
      setBundle(b);
      setVersions(v);
    });
  }, [slug, fetchExam, api, guard]);
  useEffect(() => { setBundle(null); setPage(0); setChosen(new Set()); load(); }, [load]);

  // Protección del banco: how many booklets this account has left today (bank_quota, migration 0036).
  const quota = useBankQuota(bundle);
  const openedWeek = useMemo(() => new Set(quota?.opened_week ?? []), [quota]);
  const byKey = useMemo(() => new Map(versions.map((v) => [v.qkey, v])), [versions]);
  const index = useMemo(() => (qc && bundle ? useIndex(qc.uses, slug, bundle.exam) : new Map()), [qc, bundle, slug]);
  const areas = useMemo(() => [...new Set((bundle?.exam.questions ?? []).map((q) => q.section))], [bundle]);
  const shown = useMemo(() => {
    const t = text.trim().toLowerCase();
    return (bundle?.exam.questions ?? []).filter((q) => (!area || q.section === area) && (!t || `${q.number} ${plain(q.stem_md)} ${plain(q.stimulus_md)}`.toLowerCase().includes(t)));
  }, [bundle, text, area]);

  const saver = (q) => async (draft) => {
    const row = overrideRow(draft, { schoolId: profile.school_id, userId: profile.id, slug, qkey: q.key });
    return api.saveOverride(row);
  };
  const restore = async (q) => {
    const v = byKey.get(q.key);
    if (!v || !(await confirmDialog(`¿Volver a la pregunta original ${q.number}? Se pierde la versión de tu colegio.`, { confirmLabel: "Volver a la original", danger: true }))) return;
    guard(async () => { await api.deleteOverride(v.id); setNotice(`Pregunta ${q.number}: vuelve la versión original.`); await load(); });
  };

  if (work) {
    return <Workspace api={api} profile={profile} guard={guard} initial={[work.draft]} startAt={0} saver={saver(work.q)}
      onClose={async (saved) => { setWork(null); if (saved) setNotice("Guardado como versión de tu colegio."); await load(); }} />;
  }
  const turn = (n) => { setPage(n); window.scrollTo?.({ top: 0 }); };
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const toggleChosen = (k) => setChosen((cur) => { const n = new Set(cur); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const pageKeys = shown.slice(page * PAGE, page * PAGE + PAGE).map((q) => q.key);
  const pageAll = pageKeys.length > 0 && pageKeys.every((k) => chosen.has(k));
  const choosePage = () => setChosen((cur) => { const n = new Set(cur); for (const k of pageKeys) if (pageAll) n.delete(k); else n.add(k); return n; });
  // In booklet order, so the slides, the worksheet and the activity read like the cuadernillo.
  const chosenKeys = (bundle?.exam.questions ?? []).map((q) => q.key).filter((k) => chosen.has(k));
  const examTitle = ready.find((e) => e.slug === slug)?.title ?? slug;
  const use = (target) => {
    if (target === "hoja") { setPrinting(true); return; }
    onConvert?.({ target, slug, keys: chosenKeys, title: `${examTitle} · ${chosenKeys.length} preguntas` });
  };
  return (
    <>
      <div className="al">
        <div className="bank-filters">
          <label className="field"><span className="label">Cuadernillo</span>
            <Select value={slug} onChange={setSlug} aria-label="Cuadernillo">
              {ready.map((e) => <option key={e.slug} value={e.slug}>{`${e.title ?? e.slug}${openedWeek.has(e.slug) ? " · ya abierto" : ""}`}</option>)}
            </Select>
          </label>
          <label className="field"><span className="label">Área</span>
            <Select value={area} onChange={(v) => { setArea(v); setPage(0); }} aria-label="Área">
              <option value="">Todas</option>
              {areas.map((a) => <option key={a} value={a}>{a}</option>)}
            </Select>
          </label>
          <label className="field"><span className="label">Buscar</span>
            <input className="qb-input" type="search" value={text} placeholder="Número o texto" onChange={(e) => { setText(e.target.value); setPage(0); }} />
          </label>
        </div>
        {quotaLine(quota) && <p className="caption pm-quota">{quotaLine(quota)}</p>}
        {bundle && shown.length > 0 && (
          <div className="lb">
            <span className="caption">{shown.length} preguntas. Márcalas para usarlas en una clase, un quiz o un examen.</span>
            <button type="button" className="link" onClick={choosePage}>{pageAll ? "Quitar estas" : `Elegir estas ${pageKeys.length}`}</button>
          </div>
        )}
        {printing && bundle && <QuestionsPrint bundle={bundle} keys={chosenKeys} title={`${examTitle} · hoja de trabajo`} onClose={() => setPrinting(false)} />}
        {!bundle && <Loading label="Cargando preguntas…" />}
        {bundle && shown.length > 0 && (
          <div className="card hm-list">
            <ul className="bk">
              {shown.slice(page * PAGE, page * PAGE + PAGE).map((q) => {
                const v = byKey.get(q.key);
                const held = holdOf(qc?.holds ?? [], slug, q.key);
                const n = index.get(q.key)?.length ?? 0;
                return (
                  <li key={q.key} className={chosen.has(q.key) ? "on" : undefined}>
                    <label>
                      <input type="checkbox" aria-label={`Elegir la pregunta ${q.number}`} checked={chosen.has(q.key)} onChange={() => toggleChosen(q.key)} />
                      <span>
                        <small><i style={{ background: areaColor(q.section) }} /><b>{q.number}</b> {q.section}{v ? " · versión de tu colegio" : ""}{held?.reserve ? " · reservada para simulacro" : held?.hide ? " · oculta de la práctica" : ""}</small>
                        <BankSnippet text={snippet(q.stem_md || q.stimulus_md || q.group?.stimulus_md, 170)} />
                      </span>
                    </label>
                    <span className="bk-do">
                      <button type="button" className="link" aria-label={`Uso de la pregunta ${q.number}`} onClick={() => setUsage(q)}>{n ? `Usada ${n} ${n === 1 ? "vez" : "veces"}` : "Sin usar"}</button>
                      {v && <button type="button" className="link" onClick={() => restore(q)}>Volver a la original</button>}
                      <button type="button" className="secondary" onClick={() => setWork({ q, draft: draftFromBank(q, bundle.key.get(q.key), v) })}>Editar</button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {bundle && shown.length === 0 && <p className="caption">Ninguna pregunta coincide.</p>}
        {usage && (
          <div className="b-modal" role="dialog" aria-modal="true" aria-label={`Uso de la pregunta ${usage.number}`} onClick={(e) => e.target === e.currentTarget && setUsage(null)}>
            <div className="b-modal-card">
              <div className="section-head"><strong>Pregunta {usage.number} · {usage.section}</strong><button type="button" className="link" onClick={() => setUsage(null)}>Cerrar</button></div>
              <UseHistory uses={index.get(usage.key) ?? []} hold={holdOf(qc?.holds ?? [], slug, usage.key)} schoolWide={qc?.schoolWide !== false} />
              <p className="caption">Reserva u oculta preguntas en Biblioteca › Control de preguntas.</p>
            </div>
          </div>
        )}
        {pages > 1 && (
          <div className="bk-pages">
            <button type="button" className="secondary" disabled={page === 0} onClick={() => turn(page - 1)}>Anterior</button>
            <span className="caption">{page + 1} de {pages}</span>
            <button type="button" className="secondary" disabled={page >= pages - 1} onClick={() => turn(page + 1)}>Siguiente</button>
          </div>
        )}
        {chosen.size > 0 && (
          <div className="qc-bar" role="toolbar" aria-label="Usar las preguntas elegidas">
            <strong>{chosen.size} {chosen.size === 1 ? "elegida" : "elegidas"}</strong>
            <button type="button" className="primary" onClick={() => setUsing(true)}>Usarlas en…</button>
            <button type="button" className="link" onClick={() => setChosen(new Set())}>Vaciar</button>
          </div>
        )}
        {using && (
          <Sheet title={`Usar ${chosen.size} ${chosen.size === 1 ? "pregunta" : "preguntas"} en…`} onClose={() => setUsing(false)}>
            <ul className="tl-doors bk-uses">{USES.filter(([id]) => id === "hoja" || onConvert).map(([id, label, icon]) => <HomeRow key={id} icon={icon} color="#C8F04A" title={label} onClick={() => { setUsing(false); use(id); }} />)}</ul>
          </Sheet>
        )}
      </div>
    </>
  );
}
