import { useState } from "react";
import Gate from "../components/Gate.jsx";
import { TERMS, TERMS_PERSONAL, TERMS_TITLE } from "../lib/consent.js";

// The first screen after signing in: the hello, the data notice and one button. Nothing else is
// reachable until it is accepted, and nothing else interrupts afterwards (it replaces the old pop-up over Inicio).
// `again`: the texts changed and this person had accepted earlier ones. `personal`: an account with no school.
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
    <Gate as="main" title={again ? <>Cambiamos <em>los</em> términos</> : <><em>¡Hola,</em><br />{name ?? "qué bueno verte"}!</>}
      text={again ? "Léelos y sigues donde ibas." : staff ? "Arma tus cursos, asigna y mira quién necesita ayuda." : "Empiezas con 5 preguntas cortas. Lo que falles queda guardado para repasarlo."}>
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
      <div className="gate-foot">
        {!staff && !again && <button type="button" className="link" disabled={busy} onClick={() => accept(true)}>Acepto y veo cómo funciona</button>}
        <button type="button" className="link" onClick={onSignOut}>Salir</button>
      </div>
    </Gate>
  );
}
