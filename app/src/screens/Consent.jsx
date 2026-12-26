import { useState } from "react";
import { OwlPeek } from "../components/Mascot.jsx";
import { TERMS, TERMS_PERSONAL, TERMS_TITLE } from "../lib/consent.js";

// The first screen after signing in: who we are in three lines, the data notice and one button. Nothing else is
// reachable until it is accepted, and nothing else interrupts afterwards (it replaces the old pop-up over Inicio).
// `again`: the texts changed and this person had accepted earlier ones. `personal`: an account with no school.
const STEPS = {
  student: [["Responde", "5 preguntas cortas del ICFES, unos 5 minutos", "#FF8FBF"], ["Repasa", "lo que fallas queda guardado para volver", "#FFB547"], ["Mira tu puntaje", "de 0 a 500, estimado, al hacer un simulacro", "#8AB4FF"]],
  staff: [["Arma", "tus cursos, con sus cinco materias", "#FF8FBF"], ["Asigna", "en línea o en papel, con preguntas del ICFES", "#FFB547"], ["Mira", "quién necesita ayuda y en qué", "#8AB4FF"]],
};

export default function Consent({ onAccept, onSignOut, personal = false, name = null, staff = false, again = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const accept = async (tutorial = false) => {
    setBusy(true);
    setError(null);
    try { await onAccept(tutorial); } catch (e) { setError(e.message); setBusy(false); }
  };
  // The main points in two lines and the full text one tap away, on a button that says what it accepts.
  const points = personal ? TERMS_PERSONAL : TERMS;
  return (
    <main className="frame consent wl">
      <div className="wl-poster">
        {again ? <h1>Cambiamos <em>los</em> términos</h1> : <h1><em>¡Hola,</em> {name ?? "qué bueno verte"}!</h1>}
        <OwlPeek className="wl-owl" width={132} happy />
      </div>
      {!again && (
        <ol className="wl-steps">
          {(staff ? STEPS.staff : STEPS.student).map(([t, d, c]) => <li key={t} style={{ "--c": c }}><b>{t}</b><span>{d}</span></li>)}
        </ol>
      )}
      <div className="card wl-card">
        <h2>{TERMS_TITLE}</h2>
        <p>Usamos tu nombre, tu correo y las preguntas que respondes para guardar tu avance y mejorar Cóndor. No vendemos tus datos, no hay publicidad ni rankings.</p>
        <details className="consent-more">
          <summary>Leer el detalle</summary>
          {points.map(([h, t]) => (
            <div key={h}><strong>{h}</strong><p className="caption" style={{ margin: "2px 0 0" }}>{t}</p></div>
          ))}
          <p className="caption"><a href="../privacidad.html">Política de privacidad</a></p>
        </details>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button type="button" className="primary big" disabled={busy} onClick={() => accept()}>{busy ? "Guardando…" : again ? "Acepto y sigo" : "Acepto y empiezo"}</button>
        <div className="wl-foot">
          {!staff && !again && <button type="button" className="link" disabled={busy} onClick={() => accept(true)}>Acepto y veo cómo funciona</button>}
          <button type="button" className="link" onClick={onSignOut}>Salir</button>
        </div>
      </div>
    </main>
  );
}
