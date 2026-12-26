import Mascot from "./Mascot.jsx";

// The student's 0-500 score against their own goal: the owl stands on the score, the flag is the goal.
// `score` null: no complete simulacro yet, so there is no number and the owl waits at the start.
export function ScoreRail({ score = null, target = 300 }) {
  const at = (v) => `${Math.max(0, Math.min(100, v / 5))}%`;
  return (
    <div className="rail" role="img" aria-label={score == null ? `Tu meta es ${target} de 500. Aún no tienes puntaje: falta tu primer simulacro completo.` : `Vas en ${score} de 500. Tu meta es ${target}.`}>
      <span className="rail-track">
        {score != null && <span style={{ width: at(score) }} />}
        <i style={{ left: at(target) }}><b>{target}</b></i>
        <em style={{ left: at(score ?? 0) }}><Mascot size={44} pose={score != null && score >= target ? "celebrating" : "normal"} /></em>
      </span>
    </div>
  );
}
