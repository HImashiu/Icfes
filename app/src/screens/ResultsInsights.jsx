import { useMemo, useState } from "react";
import Rows from "../components/Rows.jsx";
import Sections from "../components/Sections.jsx";
import { areaColor } from "../lib/brand.js";
import { TIME_BUCKETS } from "../lib/chartBuilder.js";
import { courseAreaGrid, questionDifficulty, summaryFindings, timeVsAccuracy, weakest, weeklyByArea } from "../lib/insights.js";
import { Bars } from "./Dashboard.jsx";
import { useFacts } from "./useFacts.js";
import "./results.css";

const weekLabel = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
const heat = (p) => (p == null ? "transparent" : p < 40 ? "var(--bad-soft)" : p < 60 ? "rgba(255, 159, 67, 0.16)" : p < 75 ? "rgba(200, 240, 74, 0.12)" : "var(--ok-soft)");

// Resultados › Resumen: four numbers and one part open at a time. `lead()`: the Saber 11 part (Dashboard).
export default function ResultsInsights({ api, courses, assignments, fetchExam, ws, onOpenSheet, lead }) {
  const [all, setAll] = useState(false); // every part at once, to print
  const facts = useFacts({ api, assignments, courses, fetchExam, ws });
  const v = useMemo(() => {
    if (!facts?.length) return null;
    const grid = courseAreaGrid(facts);
    const weekly = weeklyByArea(facts);
    const topics = weakest(facts, "tema");
    const comps = weakest(facts, "competencia", { limit: 5 });
    const time = timeVsAccuracy(facts, TIME_BUCKETS);
    const diff = questionDifficulty(facts);
    const keyed = facts.filter((f) => f.correct != null);
    return { grid, weekly, topics, comps, time, diff, findings: summaryFindings({ grid, weekly, topics, time, diff }), answers: facts.length, right: keyed.length ? Math.round((keyed.filter((f) => f.correct).length / keyed.length) * 100) : null, students: new Set(facts.map((f) => f.studentId)).size, hints: facts.filter((f) => f.hint).length };
  }, [facts]);

  const print = () => { setAll(true); setTimeout(() => { window.print(); setAll(false); }, 60); };
  const saber = { id: "saber", icon: "trophy", color: "#C8F04A", title: "Puntaje Saber 11", sub: "Estimado y categoría del colegio" };
  if (facts && !v) return lead(facts);
  const items = !v ? [saber] : [
    saber,
    v.findings.length > 0 && { id: "hallazgos", icon: "bulb", color: "#FFB547", title: "Hallazgos", sub: v.findings[0].text },
    { id: "areas", icon: "grid", color: "#8AB4FF", title: "Áreas por curso", sub: "Aciertos de cada curso en cada área" },
    { id: "semanas", icon: "chart", color: "#5ED3B4", title: "Evolución por semana", sub: `${v.weekly.labels.length} ${v.weekly.labels.length === 1 ? "semana" : "semanas"} con respuestas` },
    { id: "temas", icon: "flag", color: "#FF8A7A", title: "Lo que más cuesta", sub: v.topics[0] ? `${v.topics[0].name}: ${Math.round(v.topics[0].pct)} %` : `${v.diff.hard} ${v.diff.hard === 1 ? "pregunta difícil" : "preguntas difíciles"}` },
    { id: "tiempo", icon: "clock", color: "#C79BFF", title: "Tiempo y acierto", sub: v.time.rushedShare != null ? `${v.time.rushedShare.toLocaleString("es-CO")} % en menos de 15 segundos` : "Cuánto tardan en cada pregunta" },
  ].filter(Boolean);
  const part = (id) => ({
    saber: () => lead(facts),
    hallazgos: () => <ul className="ar2-findings">{v.findings.map((f, i) => <li key={i} className={`tone-${f.tone}`}>{f.text}</li>)}</ul>,
    areas: () => (
      <>
        <div className="table-wrap" tabIndex={0} role="group" aria-label="Tabla: desliza para ver más">
          <table className="t-table ri-heat">
            <thead><tr><th>Curso</th>{v.grid.cols.map((c) => <th key={c}><span className="dot" style={{ background: areaColor(c) }} /> {c.split(" ")[0]}</th>)}</tr></thead>
            <tbody>
              {v.grid.rows.map((r) => (
                <tr key={r}><td><strong>{r}</strong></td>{v.grid.cols.map((c) => { const x = v.grid.cell(r, c); return <td key={c} style={{ background: heat(x?.pct) }} title={x ? `${x.n} respuestas` : "Sin respuestas"}>{x?.pct == null ? (x ? "·" : "") : `${Math.round(x.pct)} %`}</td>; })}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <span className="caption">Porcentaje de aciertos. Un punto: menos de 20 respuestas, muy pocas para concluir.</span>
      </>
    ),
    semanas: () => <WeekLines data={v.weekly} />,
    temas: () => (
      <>
        {v.topics.length > 0 && <><h3>Temas</h3><Bars rows={v.topics.slice(0, 5).map((t) => ({ label: t.name, value: Math.round(t.pct), color: t.pct < 40 ? "var(--bad)" : "var(--flame)" }))} /></>}
        {v.comps.length > 0 && <><h3>Competencias</h3><Bars rows={v.comps.map((t) => ({ label: t.name, value: Math.round(t.pct), color: "var(--flame)" }))} /></>}
        <h3>Preguntas que casi nadie acierta</h3>
        <Rows items={v.diff.hardest} first={6} className="ro-list">
          {(q) => <li key={q.key}><span><b>{q.assignment}</b><small>{q.area}{q.tema && q.tema !== "Sin etiquetar" ? ` · ${q.tema}` : ""} · {q.n} respuestas</small></span><strong>{Math.round(q.pct)} %</strong></li>}
        </Rows>
        <span className="caption">{v.diff.hard} de {v.diff.total} preguntas las acierta menos del 40 %.</span>
      </>
    ),
    tiempo: () => (v.time.n ? (
      <>
        <Bars rows={v.time.buckets.filter((b) => b.n).map((b) => ({ label: b.name, value: b.pct == null ? null : Math.round(b.pct), color: "var(--accent)" }))} />
        <span className="caption">Aciertos según cuánto tardaron en cada pregunta ({v.time.n.toLocaleString("es-CO")} respuestas). Si las rápidas aciertan mucho menos, hay respuestas al azar.</span>
      </>
    ) : <span className="caption">Aún no hay tiempos por pregunta (las hojas en papel no los tienen).</span>),
  })[id]?.();
  return (
    <>
      <section className={v ? "td-nums st-nums" : "td-nums st-nums td-ghosts"} aria-label="En números" aria-busy={!v}>
        <span><b>{v ? v.students : "…"}</b><span>estudiantes con respuestas</span></span>
        <span><b>{v ? v.answers.toLocaleString("es-CO") : "…"}</b><span>respuestas</span></span>
        <span><b>{v?.right == null ? "—" : `${v.right} %`}</b><span>aciertos</span></span>
        <span><b>{v ? v.diff.hard : "…"}</b><span>preguntas difíciles</span></span>
      </section>
      <Sections label="Resumen" items={items} all={all}
        foot={<div className="st-more sx-foot">{onOpenSheet && <button type="button" className="link" onClick={onOpenSheet}>Abrir en la hoja de datos</button>}<button type="button" className="link no-print" onClick={print}>Imprimir o guardar PDF</button></div>}>
        {part}
      </Sections>
    </>
  );
}

function WeekLines({ data }) {
  if (data.labels.length < 2) return <p className="caption">Con dos semanas de respuestas se dibuja la evolución.</p>;
  const w = 520, h = 210, l = 34, b = 28, t = 10;
  const n = data.labels.length;
  const x = (i) => l + (i * (w - l - 10)) / (n - 1);
  const y = (p) => t + (1 - p / 100) * (h - t - b);
  return (
    <>
      <ul className="cb-legend">{data.series.map((s) => <li key={s.name}><span className="dot" style={{ background: areaColor(s.name) }} />{s.name}</li>)}</ul>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="Acierto semanal por área">
        {[25, 50, 75].map((p) => <g key={p}><line x1={l} x2={w - 6} y1={y(p)} y2={y(p)} stroke="var(--line)" strokeDasharray="3 4" /><text x={l - 6} y={y(p) + 3} fontSize="10" textAnchor="end" fill="var(--text-2)">{p}%</text></g>)}
        {data.series.map((s) => {
          const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
          return <g key={s.name}><polyline fill="none" stroke={areaColor(s.name)} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={pts.map((p) => p.join(",")).join(" ")} />{pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={areaColor(s.name)} />)}</g>;
        })}
        {data.labels.map((lb, i) => (i % Math.max(1, Math.ceil(n / 6)) === 0 || i === n - 1 ? <text key={lb} x={x(i)} y={h - 8} fontSize="10" textAnchor="middle" fill="var(--text-2)">{weekLabel(lb)}</text> : null))}
      </svg>
    </>
  );
}
