import ScreenHead from "../components/ScreenHead.jsx";
import { useMemo, useState } from "react";
import Sections from "../components/Sections.jsx";
import { Options } from "../components/PhoneScreen.jsx";
import { areaColor } from "../lib/brand.js";
import { DIFFICULTY_LABEL, bankItems } from "../lib/bank.js";
import { COUNTS, ORDERS, PACES, SOURCES, matching, pickKeys, questionHistory } from "../lib/customPractice.js";
import { loadHistory } from "../lib/local.js";
import "./study.css";

const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// Práctica a medida: el estudiante arma su ronda con las áreas, competencias y dificultad que quiere, de dónde salen
// las preguntas (todas, nunca respondidas, las que falló, las que marcó), cuántas, en qué orden y con qué ritmo.
export default function CustomPractice({ bundle, slug, onStart, onBack, preset = null }) {
  const items = useMemo(() => bankItems(bundle.exam, { enrich: bundle.enrich, key: bundle.key, notes: bundle.notes }), [bundle.slug, bundle.exam.questions.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const graded = Boolean(bundle.serverGraded);
  const qh = useMemo(() => questionHistory(loadHistory(), slug), [slug]);
  const [f, setF] = useState(() => ({ areas: preset?.area ? [preset.area] : [], competencias: [], difficulty: [], source: preset?.source ?? "all", count: 10, order: "booklet" }));
  const [pace, setPace] = useState("free");
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const tagged = items.some((it) => it.competencia);

  const areas = useMemo(() => [...new Set(items.map((it) => it.section))], [items]);
  const inAreas = (it) => !f.areas.length || f.areas.includes(it.section);
  const competencias = useMemo(() => {
    const m = new Map();
    for (const it of items.filter(inAreas)) if (it.competencia) m.set(it.competencia, (m.get(it.competencia) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [items, f.areas]); // eslint-disable-line react-hooks/exhaustive-deps
  const pool = useMemo(() => matching(items, f, qh, { graded }), [items, f, qh, graded]);
  const sourceCount = (id) => matching(items, { ...f, source: id }, qh, { graded }).length;
  const keys = useMemo(() => pickKeys(pool, { count: f.count, order: f.order, seed: 7 }), [pool, f.count, f.order]);
  const label = f.source === "missed" ? "Las que fallé" : f.source === "flagged" ? "Las que marqué" : f.areas.length === 1 ? `A medida · ${f.areas[0]}` : "Práctica a medida";
  const p = PACES.find((x) => x.id === pace);

  const start = () => {
    const picked = pickKeys(pool, { count: f.count, order: f.order, seed: Date.now() });
    onStart(picked, { label, mode: pace === "free" ? "practice" : "timed", perQuestionSec: pace === "fast" ? 60 : null });
  };

  const count = (fn) => items.filter(fn).length;
  const few = (list, all) => (list.length === 0 ? all : list.length <= 2 ? list.join(" y ") : `${list.length} elegidas`);
  const parts = [
    { id: "areas", icon: "book", color: "#8AB4FF", title: "Áreas", sub: few(f.areas, "Todas") },
    tagged && competencias.length > 0 && { id: "competencias", icon: "bulb", color: "#FFD447", title: "Competencias", sub: few(f.competencias, "Todas") },
    tagged && { id: "dificultad", icon: "flame", color: "#FFB347", title: "Dificultad", sub: few(f.difficulty.map((d) => DIFFICULTY_LABEL[d]), "Todas") },
    { id: "fuente", icon: "repeat", color: "#FF8FBF", title: "De dónde salen", sub: SOURCES.find((x) => x.id === f.source).label },
    { id: "cuantas", icon: "grid", color: "#C8F04A", title: "Cuántas", sub: f.count ? `${f.count} preguntas` : "Todas" },
    { id: "orden", icon: "sliders", color: "#C79BFF", title: "Orden", sub: ORDERS.find((x) => x.id === f.order).label },
    { id: "ritmo", icon: "clock", color: "#5CD6B3", title: "Ritmo", sub: p.label },
  ].filter(Boolean);
  const part = (id) => {
    if (id === "areas") return <Options label="Áreas" value={f.areas} onPick={(a) => set({ areas: toggle(f.areas, a), competencias: [] })} items={areas.map((a) => ({ value: a, label: a, sub: `${count((it) => it.section === a)} preguntas`, color: areaColor(a) }))} />;
    if (id === "competencias") return <Options label="Competencias" value={f.competencias} onPick={(c) => set({ competencias: toggle(f.competencias, c) })} items={competencias.map(([c, n]) => ({ value: c, label: c, sub: `${n} ${n === 1 ? "pregunta" : "preguntas"}` }))} />;
    if (id === "dificultad") return <>
      <Options label="Dificultad" value={f.difficulty} onPick={(d) => set({ difficulty: toggle(f.difficulty, d) })} items={[1, 2, 3, 4, 5].map((d) => ({ value: d, label: DIFFICULTY_LABEL[d], sub: `${count((it) => inAreas(it) && it.dificultad === d)} preguntas` }))} />
      <p className="caption">Dificultad estimada con IA según el tipo de pregunta; es una guía, no la del ICFES.</p></>;
    if (id === "fuente") return <Options label="De dónde salen las preguntas" value={f.source} onPick={(source) => set({ source })} items={SOURCES.map((x) => ({ value: x.id, label: x.label, sub: `${sourceCount(x.id)} preguntas` }))} />;
    if (id === "cuantas") return <Options label="Cuántas preguntas" value={f.count} onPick={(n) => set({ count: n })} items={COUNTS.map((n) => ({ value: n, label: n ? `${n} preguntas` : "Todas las que coinciden" }))} />;
    if (id === "orden") return <Options label="Orden" value={f.order} onPick={(order) => set({ order })} items={ORDERS.map((o) => ({ value: o.id, label: o.label }))} />;
    return <Options label="Ritmo" value={pace} onPick={setPace} items={PACES.map((x) => ({ value: x.id, label: x.label, sub: x.help }))} />;
  };

  return (
    <section className="setup cp">
      <ScreenHead plain title="Práctica a medida" onBack={onBack} />
      <Sections items={parts} label="Cómo es tu práctica" done="Listo">{part}</Sections>
      <div className="cp-go">
        <button type="button" className="primary big" disabled={keys.length === 0} onClick={start}>
          {keys.length === 0 ? "Ninguna pregunta coincide" : `Empezar · ${keys.length} ${keys.length === 1 ? "pregunta" : "preguntas"}`}
        </button>
        {pool.length !== keys.length && <span className="caption">De {pool.length} que coinciden; las que comparten un texto salen juntas.</span>}
      </div>
    </section>
  );
}
