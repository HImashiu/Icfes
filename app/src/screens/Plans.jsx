import ScreenHead from "../components/ScreenHead.jsx";
import { useCallback, useEffect, useState } from "react";
import Icon from "../components/Icon.jsx";
import Mascot from "../components/Mascot.jsx";
import { demoEnabled } from "../demo/mode.js";
import { call } from "../lib/growth/app.js";
import { track } from "../lib/growth/events.js";
import { payApi, readParcheCode } from "../lib/pay.js";
import { FAIR_PRICES, PRICES, openPlans, planById, priceOf } from "../lib/plans.js";
import { EMAIL_RE } from "../lib/publicFeedback.js";
import { visitorId } from "../lib/usage.js";
import PlusPay from "./PlusPay.jsx";

const DONE = "condor:plus-reserved";
const CTA = { plus: "Suscribirme", examen: "Elegir mi calendario", ruta: "Elegir mi meta", parche: "Armar mi parche" };
const reserved = () => { try { return localStorage.getItem(DONE) === "1"; } catch { return false; } };

// Planes (#planes): what is free, what Cóndor Plus adds, in four ways of buying it, and what a school gets. While Plus cannot be paid (the server
// says so, worker/pay.js), reserving it leaves an email and what the student finds a fair price.
export default function Plans({ email: initial = "", signedIn = false, onBack, onInvite = null, onLogin = null, onPlus = null, save = call, pay = payApi, prices = PRICES }) {
  const [me, setMe] = useState(null);
  const reload = useCallback(async () => {
    if (!signedIn || demoEnabled) return;
    try { setMe(await pay.me()); } catch { /* payments are not there: the reservation stays */ }
  }, [signedIn, pay]);
  useEffect(() => { reload(); }, [reload]);
  const paying = Boolean(me && (me.on || me.until || me.ruta || (me.sub && me.sub.status !== "canceled")));
  const member = Boolean(me?.until);
  const live = Boolean(me?.sub && me.sub.status !== "canceled");
  const now = live ? me.sub.plan ?? "plus" : me?.seat ? "parche" : me?.plan?.id ?? "plus";
  const [plan, setPlan] = useState("plus");
  const [code] = useState(readParcheCode);
  const toPlus = (id) => (e) => {
    e.preventDefault();
    track("plan:open", { plan: id });
    setPlan(id);
    if (prices.published && !signedIn) return onLogin?.();
    document.getElementById(paying ? "pagar-plus" : "reservar-plus")?.scrollIntoView({ behavior: "smooth", block: paying ? "start" : "center" });
    if (!paying) document.getElementById("pl-email")?.focus({ preventScroll: true });
    return undefined;
  };
  const [email, setEmail] = useState(initial);
  const [fair, setFair] = useState(null);
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState(() => (reserved() ? "done" : "idle")); // idle | busy | done
  const [error, setError] = useState("");

  const reserve = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError("Escribe un correo válido.");
    if (!consent) return setError("Marca la casilla para que podamos escribirte.");
    if (demoEnabled) return setError("Estás con datos de ejemplo: aquí no se guarda nada.");
    setError(""); setState("busy");
    try {
      const r = await save("save_lead", { p_email: email.trim(), p_kind: "plan", p_role: "estudiante", p_payload: { plan, precio_mes: plan === "plus" ? fair : null }, p_consent: true, p_visitor: visitorId() });
      if (r === "too_many") { setState("idle"); return setError("Hay muchas solicitudes ahora. Inténtalo más tarde."); }
      if (r !== "ok") { setState("idle"); return setError("Revisa el correo e inténtalo otra vez."); }
      try { localStorage.setItem(DONE, "1"); } catch { /* storage blocked */ }
      track("plan:reserve", { plan, fair });
      setState("done");
    } catch { setState("idle"); setError("No pudimos guardarlo ahora. Inténtalo en unos minutos."); }
    return undefined;
  };

  return (
    <section className="plans">
      <ScreenHead title="Planes" pre="los" tone="sol" mark="$0" onBack={onBack} sub={prices.published ? "Practicar es gratis todos los días. Plus es para practicar más." : "Practicar es gratis todos los días. Aquí está lo que viene."} />
      <div className="pl-grid">
        {openPlans().map((p) => {
          const price = priceOf(p, p.student && me?.on ? { ...prices, published: true } : prices);
          const mine = p.id === (member ? now : "libre");
          return (
            <article key={p.id} className={`pl-card pl-${p.id}`}>
              <span className="pl-state">{mine && signedIn ? "Tu plan" : p.student && me?.on ? "Disponible" : p.state}</span>
              <h2>{p.name}</h2>
              <p className="pl-who">{p.who}</p>
              <p className="pl-price"><b>{price.main}</b>{price.sub && <span>{price.sub}</span>}</p>
              <ul>{p.items.map((t) => <li key={t}><Icon name="check" size={16} strokeWidth={3.4} /> <span>{t}</span></li>)}</ul>
              {p.id === "libre" && <p className="pl-foot">{member ? "Vuelves a este plan si dejas Plus." : "Es el plan que tienes hoy."}{onInvite && <> <button type="button" className="link" onClick={onInvite}>Invita amigos y suma preguntas</button></>}</p>}
              {p.student && <p className="pl-foot">{p.note && <span className="pl-note">{p.note}{p.terms && <> <a href={`../${p.terms}`} target="_blank" rel="noopener">Condiciones</a></>}</span>}<a className="primary btn-like" href={paying ? "#pagar-plus" : "#reservar-plus"} onClick={toPlus(p.id)}>{live || (member && mine) ? "Ver mi plan" : me?.on ? (p.id === "plus" && me.trial ? `Probar ${me.trial} días gratis` : CTA[p.id]) : prices.published && !signedIn ? "Entrar para suscribirme" : state === "done" ? "Ya reservaste" : "Reservar mi descuento"}</a></p>}
              {p.id === "colegio" && <p className="pl-foot"><a className="secondary btn-like" href="../propuesta-colegios/?fuente=app-planes" target="_blank" rel="noopener" onClick={() => track("plan:open", { plan: "colegio" })}>Armar la propuesta</a></p>}
            </article>
          );
        })}
      </div>

      {code && !signedIn && <p className="notice" role="status">Te guardaron un puesto en un parche de Plus. <button type="button" className="link" onClick={() => onLogin?.()}>Entra con tu cuenta</button> para usarlo.</p>}
      {me?.missing && <p className="notice" role="status">Solo lo ve el equipo: para cobrar con Wompi falta configurar {me.missing.join(", ")} (docs/pagos-wompi.md).</p>}
      {paying && <PlusPay me={me} email={initial} onReload={reload} onPlus={onPlus} api={pay} plan={plan} onPlan={setPlan} prices={prices} />}

      {!paying && !prices.published && <div className="card pl-reserve" id="reservar-plus">
        <Mascot size={84} pose={state === "done" ? "celebrating" : "happy"} />
        {state === "done" ? (
          <div role="status"><h2>¡Reservado!</h2><p>Te escribimos cuando Cóndor Plus esté listo, con tu descuento de lanzamiento. No tienes que pagar nada ahora.</p></div>
        ) : (
          <form onSubmit={reserve} noValidate>
            <h2>Reserva tu descuento de {planById(plan).name}</h2>
            <p>{planById("plus").note} No pagas nada ahora.</p>
            <fieldset>
              <legend>¿Cuál plan te sirve?</legend>
              <div className="chips" role="radiogroup" aria-label="Plan">
                {openPlans().filter((p) => p.student).map((p) => <button key={p.id} type="button" role="radio" aria-checked={plan === p.id} className={plan === p.id ? "chip on" : "chip"} onClick={() => setPlan(p.id)}>{p.id === "plus" ? "Mes a mes" : p.name}</button>)}
              </div>
            </fieldset>
            {plan === "plus" && <fieldset>
              <legend>¿Qué precio te parecería justo cada mes?</legend>
              <div className="chips" role="radiogroup" aria-label="Precio justo">
                {FAIR_PRICES.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={fair === v} className={fair === v ? "chip on" : "chip"} onClick={() => setFair(v)}>{l}</button>)}
              </div>
            </fieldset>}
            <label htmlFor="pl-email">Tu correo</label>
            <div className="pl-row">
              <input id="pl-email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" aria-invalid={error.startsWith("Escribe") || undefined} />
              <button type="submit" className="primary" disabled={state === "busy"}>{state === "busy" ? "Guardando…" : "Reservar"}</button>
            </div>
            <label className="pl-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> <span>Acepto que Cóndor me escriba sobre Plus (<a href="../privacidad" target="_blank" rel="noopener">privacidad</a>).</span></label>
            {error && <p className="notice error" role="alert">{error}</p>}
          </form>
        )}
      </div>}
    </section>
  );
}
