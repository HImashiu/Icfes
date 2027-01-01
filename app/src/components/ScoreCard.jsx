import Icon from "./Icon.jsx";
import CountUp from "./CountUp.jsx";
import ScoreSlots from "./ScoreSlots.jsx";
import { areaColor } from "../lib/brand.js";
import { nextSession } from "../lib/simulacro.js";
import { areaShort } from "../lib/teaching.js";

const date = (t) => new Date(t).toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(" de ", " ");
const AREA_ORDER = ["Lectura crítica", "Matemáticas", "Sociales y ciudadanas", "Ciencias naturales", "Inglés"];
const ordered = (areas) => [...areas].sort((a, b) => AREA_ORDER.indexOf(a.name) - AREA_ORDER.indexOf(b.name));

// The estimated Saber 11 score on the black card of Inicio: 0-500 and 0-100 per test, only from a complete simulacro
// (Sesión 1 + Sesión 2 of one cuadernillo); until then, the two sessions. Always called an estimate. How each test did
// against the ICFES levels is the report, on its own screen (onReport).
// summary: scoreSummary(history).
export default function ScoreCard({ summary, target, exams = [], onStartSession, sims = null, onPlus = null, onReport = null }) {
  const { latest, open, trend } = summary;
  const prev = latest && trend.length > 1 ? latest.global - trend[trend.length - 2].global : null;
  const next = onStartSession ? nextSession(open, exams) ?? (latest ? null : firstSession(exams)) : null;
  const areas = latest?.areas ?? open?.areas ?? [];
  return (
    <section className="hm-me pg-score" aria-labelledby="pg-score">
      <div className="hm-score">
        <h2 id="pg-score">{latest ? "Tu puntaje estimado" : open ? "Te falta una sesión" : "Tu puntaje"}</h2>
        {latest ? <>
          <p className="hm-num"><b><CountUp value={latest.global} format={(n) => String(Math.round(n))} delay={200} /></b> de 500</p>
          <p>{target ? latest.global >= target ? `Pasaste tu meta de ${target}. ` : `Te faltan ${target - latest.global} puntos para tu meta de ${target}. ` : ""}{latest.percentile != null ? `Estás por encima del ${latest.percentile} % del país.` : ""}</p>
          {prev != null && prev !== 0 && <p className={prev > 0 ? "pg-up" : "pg-down"}>{prev > 0 ? "▲" : "▼"} {Math.abs(prev)} {Math.abs(prev) === 1 ? "punto" : "puntos"} {prev > 0 ? "más" : "menos"} que en tu simulacro anterior</p>}
        </> : <p>Haz las dos sesiones del mismo cuadernillo y sale tu puntaje de 0 a 500.</p>}
        {(open || !latest) && next && <ScoreSlots open={open} next={next} sims={sims} onStart={onStartSession} onPlus={onPlus} />}
      </div>
      {areas.length > 0 && (
        <ul className="hm-bars pg-bars" aria-label={latest ? "Por prueba, de 0 a 100" : "Por prueba, de 0 a 100. Parcial: falta una sesión"}>
          {ordered(areas).map((a) => (
            <li key={a.name} style={{ "--c": areaColor(a.name) }}>
              <span>{areaShort(a.name)}{latest && a.level ? <small>{a.level.label}</small> : null}</span><b>{a.scale}</b><i><em style={{ width: `${a.scale}%` }} /></i>
            </li>
          ))}
        </ul>
      )}
      {latest && onReport && <button type="button" className="hm-days" onClick={onReport}><span>Ver el reporte como el del ICFES</span><Icon name="right" size={18} strokeWidth={3} /></button>}
    </section>
  );
}

// Where the number comes from, for the report.
export const scoreSource = (s) => `Del simulacro ${s.code}: Sesión 1 (${date(s.s1.at)}) y Sesión 2 (${date(s.s2.at)}), primer intento.`;

export function firstSession(exams) {
  const e = exams.find((x) => /_1ra$/.test(x.slug) && x.status !== "proximamente");
  return e ? { code: e.slug.replace(/_1ra$/, ""), n: 1, slug: e.slug } : null;
}
