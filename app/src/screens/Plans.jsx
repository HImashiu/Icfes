import ScreenHead from "../components/ScreenHead.jsx";
import { useState } from "react";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import { demoEnabled } from "../demo/mode.js";
import { call } from "../lib/growth/app.js";
import { track } from "../lib/growth/events.js";
import { FAIR_PRICES, PLANS, planById, priceOf } from "../lib/plans.js";
import { EMAIL_RE } from "../lib/publicFeedback.js";
import { visitorId } from "../lib/usage.js";

const DONE = "condor:plus-reserved";
const reserved = () => { try { return localStorage.getItem(DONE) === "1"; } catch { return false; } };

// Planes (#planes): what is free today, what Cóndor Plus will add and what a school gets. Nothing is sold here:
// reserving Plus leaves an email and what the student finds a fair price.
export default function Plans({ email: initial = "", onBack, onInvite = null, save = call }) {
  const [email, setEmail] = useState(initial);
  const [fair, setFair] = useState(null);
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState(() => (reserved() ? "done" : "idle")); // idle | busy | done
  const [error, setError] = useState("");
  const plus = planById("plus");

  const reserve = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError("Escribe un correo válido.");
    if (!consent) return setError("Marca la casilla para que podamos escribirte.");
    if (demoEnabled) return setError("Estás con datos de ejemplo: aquí no se guarda nada.");
    setError(""); setState("busy");
    try {
      const r = await save("save_lead", { p_email: email.trim(), p_kind: "plan", p_role: "estudiante", p_payload: { plan: "plus", precio_justo: fair }, p_consent: true, p_visitor: visitorId() });
      if (r === "too_many") { setState("idle"); return setError("Hay muchas solicitudes ahora. Inténtalo más tarde."); }
      if (r !== "ok") { setState("idle"); return setError("Revisa el correo e inténtalo otra vez."); }
      try { localStorage.setItem(DONE, "1"); } catch { /* storage blocked */ }
      track("plan:reserve", { plan: "plus", fair });
      setState("done");
    } catch { setState("idle"); setError("No pudimos guardarlo ahora. Inténtalo en unos minutos."); }
    return undefined;
  };

  return (
    <section className="plans">
      <ScreenHead title="Planes" pre="los" tone="sol" mark="$0" onBack={onBack} sub="Practicar es gratis todos los días. Aquí está lo que viene." />
      <div className="pl-grid">
        {PLANS.map((p) => {
          const price = priceOf(p);
          return (
            <article key={p.id} className={`pl-card pl-${p.id}`}>
              <span className="pl-state">{p.state}</span>
              <h2>{p.name}</h2>
              <p className="pl-who">{p.who}</p>
              <p className="pl-price"><b>{price.main}</b>{price.sub && <span>{price.sub}</span>}</p>
              <ul>{p.items.map((t) => <li key={t}><Icon name="check" size={16} strokeWidth={3.4} /> <span>{t}</span></li>)}</ul>
              {p.id === "libre" && <p className="pl-foot">Es el plan que tienes hoy.{onInvite && <> <button type="button" className="link" onClick={onInvite}>Invita amigos y suma preguntas</button></>}</p>}
              {p.id === "plus" && <p className="pl-foot"><a className="primary btn-like" href="#reservar-plus" onClick={(e) => { e.preventDefault(); track("plan:open", { plan: "plus" }); document.getElementById("reservar-plus")?.scrollIntoView({ behavior: "smooth", block: "center" }); document.getElementById("pl-email")?.focus({ preventScroll: true }); }}>{state === "done" ? "Ya reservaste" : "Reservar mi descuento"}</a></p>}
              {p.id === "colegio" && <p className="pl-foot"><a className="secondary btn-like" href="../propuesta-colegios/?fuente=app-planes" target="_blank" rel="noopener" onClick={() => track("plan:open", { plan: "colegio" })}>Armar la propuesta</a></p>}
            </article>
          );
        })}
      </div>

      <div className="card pl-reserve" id="reservar-plus">
        <Mascot size={84} pose={state === "done" ? "celebrating" : "happy"} />
        {state === "done" ? (
          <div role="status"><h2>¡Reservado!</h2><p>Te escribimos cuando Cóndor Plus esté listo, con tu descuento de lanzamiento. No tienes que pagar nada ahora.</p></div>
        ) : (
          <form onSubmit={reserve} noValidate>
            <h2>Reserva tu descuento de Cóndor Plus</h2>
            <p>{plus.note} No pagas nada ahora.</p>
            <fieldset>
              <legend>¿Qué precio te parecería justo, un solo pago hasta tu examen?</legend>
              <div className="chips" role="radiogroup" aria-label="Precio justo">
                {FAIR_PRICES.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={fair === v} className={fair === v ? "chip on" : "chip"} onClick={() => setFair(v)}>{l}</button>)}
              </div>
            </fieldset>
            <label htmlFor="pl-email">Tu correo</label>
            <div className="pl-row">
              <input id="pl-email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" aria-invalid={error.startsWith("Escribe") || undefined} />
              <button type="submit" className="primary" disabled={state === "busy"}>{state === "busy" ? "Guardando…" : "Reservar"}</button>
            </div>
            <label className="pl-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> <span>Acepto que Cóndor me escriba sobre Plus (<a href="../privacidad" target="_blank" rel="noopener">privacidad</a>).</span></label>
            {error && <p className="notice error" role="alert">{error}</p>}
          </form>
        )}
      </div>
    </section>
  );
}
