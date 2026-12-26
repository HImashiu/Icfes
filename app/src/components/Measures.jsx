import { areaShort } from "../lib/teaching.js";
import { MIN_AREA_ANSWERS } from "../lib/student.js";

// The two measures a student reads everywhere: the 0-500 score against their own goal, and right answers per area.

// `score` null: no complete simulacro yet, so there is no number, only where the goal is.
export function ScoreRail({ score = null, target = 300 }) {
  const at = (v) => `${Math.max(0, Math.min(100, v / 5))}%`;
  return (
    <div className="rail" role="img" aria-label={score == null ? `Tu meta es ${target} de 500. Aún no tienes puntaje: falta tu primer simulacro completo.` : `Vas en ${score} de 500. Tu meta es ${target}.`}>
      <span className="rail-track">{score != null && <span style={{ width: at(score) }} />}<i style={{ left: at(target) }} /></span>
      <span className="rail-ends" aria-hidden="true"><span>0</span><span style={{ left: at(target) }}>Meta {target}</span><span>500</span></span>
    </div>
  );
}

const ORDER = ["Lectura crítica", "Matemáticas", "Sociales y ciudadanas", "Ciencias naturales", "Inglés"];

// `areas`: practiceInsights().areas. An area with too few new questions shows how far it is, never a percentage.
export function AreaBars({ areas = [], onPick }) {
  const by = Object.fromEntries(areas.map((a) => [a.name, a]));
  return (
    <section className="ab" aria-labelledby="ab-t">
      <header><h2 id="ab-t">Tus aciertos por área</h2><p className="caption">Solo cuentan preguntas nuevas para ti. Toca un área para practicarla.</p></header>
      {ORDER.map((name) => {
        const a = by[name];
        const n = a?.answered ?? 0;
        const ready = Boolean(a?.enough);
        return (
          <button key={name} type="button" className={ready ? "ab-row" : "ab-row wait"} onClick={() => onPick(name)}
            aria-label={`Practicar ${name}: ${ready ? `${a.pct} % de aciertos` : `${n} de ${MIN_AREA_ANSWERS} preguntas nuevas`}`}>
            <span className="ab-name">{areaShort(name)}</span>
            <span className="ab-track" aria-hidden="true">{ready && <span style={{ width: `${a.pct}%`, background: a.color }} />}</span>
            <span className="ab-val">{ready ? `${a.pct} %` : `${n} de ${MIN_AREA_ANSWERS}`}</span>
          </button>
        );
      })}
    </section>
  );
}
