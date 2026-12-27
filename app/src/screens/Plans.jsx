import ScreenHead from "../components/ScreenHead.jsx";
import { useCallback, useEffect, useState } from "react";
import Icon from "../components/Icon.jsx";
import { demoEnabled } from "../demo/mode.js";
import { call } from "../lib/growth/app.js";
import { track } from "../lib/growth/events.js";
import { payApi, readParcheCode } from "../lib/pay.js";
import { inPlay, playAnswers, playStore } from "../lib/playStore.js";
import { DEFAULT_DAILY_QUESTIONS, PLUS_DAILY_QUESTIONS } from "../lib/practiceQuota.js";
import { FREE_REVIEWS, PLUS_EXAMS } from "../lib/freeLimits.js";
import Countdown from "../components/Countdown.jsx";
import { FAIR_PRICES, PRICES, dealAt, openPlans, planById, priceOf } from "../lib/plans.js";
import { EMAIL_RE } from "../lib/publicFeedback.js";
import { visitorId } from "../lib/usage.js";
import PlusPay from "./PlusPay.jsx";

const DONE = "condor:plus-reserved";
const reserved = () => { try { return localStorage.getItem(DONE) === "1"; } catch { return false; } };

// Planes (#planes), read as one decision: what Plus changes, how long you want it (four choices) and
// paying, always beside the choice. While Plus cannot be paid (the server says so, worker/pay.js), reserving it leaves
// an email and what the student finds a fair price.
const n = (v) => v.toLocaleString("es-CO");
// Only what is different: the rest is the same in both, and it is said in one line.
const DIFF = [
  [n(DEFAULT_DAILY_QUESTIONS), n(PLUS_DAILY_QUESTIONS), "preguntas cada día"],
  ["½", String(PLUS_EXAMS), "simulacros completos al mes", "Gratis, 1 vez"],
];
const TOOLS = [
  ["pencil", "Práctica a medida", "No la trae", "Eliges competencia, dificultad y cuántas"],
  ["clock", "Plan de estudio", "Solo el día de hoy", "Tu semana completa"],
  ["repeat", "Repaso de errores", `${FREE_REVIEWS} al día`, "Todos, cuando quieras"],
];
const LABEL = { plus: "Mes a mes" };
export default function Plans({ email: initial = "", signedIn = false, onBack, onInvite = null, onLogin = null, onPlus = null, save = call, pay = payApi, prices = PRICES, google: shop }) {
  const [google, setGoogle] = useState(() => (shop !== undefined ? shop : inPlay() ? playStore : null));
  useEffect(() => { let on = true; if (shop === undefined && !google) playAnswers().then((yes) => yes && on && setGoogle(playStore)); return () => { on = false; }; }, [shop, google]);
  const [me, setMe] = useState(null);
  const [asked, setAsked] = useState(!signedIn || demoEnabled); // the server said whether Plus can be paid
  const reload = useCallback(async () => {
    if (!signedIn || demoEnabled) return;
    try { setMe(await pay.me(google ? "play" : "web")); } catch { /* payments are not there: the reservation stays */ }
    setAsked(true);
  }, [signedIn, pay, google]);
  // In the Android app: a purchase that was paid but not written down (the phone died, or it was paid in cash) counts now.
  useEffect(() => {
    let on = true;
    (async () => { if (google && signedIn && !demoEnabled) await google.settle(pay).catch(() => 0); if (on) reload(); })();
    return () => { on = false; };
  }, [reload, google, signedIn, pay]);
  const paying = Boolean(me && (me.on || me.until || me.ruta || (me.sub && me.sub.status !== "canceled")));
  const member = Boolean(me?.until);
  const live = Boolean(me?.sub && me.sub.status !== "canceled");
  const waiting = me?.sub?.status === "pending" || (me?.waiting && !live);
  const choosing = !paying || Boolean(me.on && !live && !waiting);
  const [plan, setPlan] = useState("plus");
  const [code] = useState(readParcheCode);
  const from = me?.until && new Date(me.until) > new Date() ? new Date(me.until) : new Date();
  const shown = openPlans(from).filter((p) => p.student);
  const chosen = shown.find((p) => p.id === plan) ?? shown[0];
  const choose = (id) => { track("plan:open", { plan: id }); setPlan(id); setError(""); };
  const open = Boolean(me?.on || prices.published);
  // The flash deal: only once something can be bought. When its time is up the usual price comes back by itself.
  const [, over] = useState(0);
  const deal = open && choosing ? dealAt(new Date(), prices) : null;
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
      <ScreenHead title="Planes" tone="lima" mark="+" happy onBack={onBack} backLabel="Volver" sub="Practicar es gratis todos los días. Con Plus practicas mucho más." />

      {deal && (
        <section className="card pl-deal" aria-label="Oferta relámpago">
          <strong>Relámpago <b>-{deal.off} %</b></strong>
          <span>En {deal.plans.map((id) => planById(id).name).join(" y ")}, de un solo pago. Hasta el {new Date(deal.until - 1).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" })} a medianoche; después vuelve el precio normal.</span>
          <Countdown to={deal.until} seconds onEnd={() => over((x) => x + 1)} />
        </section>
      )}

      <div className="pl-diff">
        {DIFF.map(([a, b, t, label]) => (
          <div key={t} className="card pl-big">
            <span className="pl-from"><small>{label ?? "Gratis"}{!label && signedIn && !member && <i>, tu plan</i>}</small><b>{a}</b></span>
            <Icon name="right" size={26} strokeWidth={3.4} />
            <span className="pl-to"><small>Plus{member && <i>, tu plan</i>}</small><b>{b}</b></span>
            <strong>{t}</strong>
          </div>
        ))}
        <div className="pl-tools">
          {TOOLS.map(([icon, name, free, plus]) => (
            <div key={name} className="card pl-tool"><strong><Icon name={icon} size={20} strokeWidth={2.6} /> {name}</strong>
              <dl><div><dt>Gratis</dt><dd>{free}</dd></div><div className="on"><dt>Plus</dt><dd>{plus}</dd></div></dl></div>
          ))}
        </div>
        <p className="card pl-same"><b>Igual en los dos</b><span>Corrección al instante, un grupo nuevo de preguntas cada mes, tareas de tus docentes, amigos y álbum.</span></p>
      </div>

      {code && !signedIn && <p className="notice" role="status">Te guardaron un puesto en un parche de Plus. <button type="button" className="link" onClick={() => onLogin?.()}>Entra con tu cuenta</button> para usarlo.</p>}
      {me?.missing && <p className="notice" role="status">Solo lo ve el equipo: para cobrar falta configurar {me.missing.join(", ")} ({google ? "docs/app-android.md" : "docs/pagos-wompi.md"}).</p>}

      <div className={choosing ? "pl-buy two" : "pl-buy"}>
        {choosing && (
          <section className="pl-pick">
            <h2 id="pl-how" className="u-title">Elige cómo tener Plus</h2>
            <div className="pl-opts" role="radiogroup" aria-labelledby="pl-how">
              {shown.map((p) => {
                const price = priceOf(p, open ? { ...prices, published: true } : prices, new Date(), Boolean(deal));
                const on = p.id === chosen.id;
                return (
                  <div key={p.id} className={`pl-opt is-${p.id}${on ? " on" : ""}`}>
                    <button type="button" role="radio" aria-checked={on} aria-label={LABEL[p.id] ?? p.name} aria-describedby={`pl-d-${p.id}`} className="pl-radio" onClick={() => choose(p.id)}>
                      <i aria-hidden="true" />
                      <span className="pl-what" id={`pl-d-${p.id}`}><strong>{LABEL[p.id] ?? p.name}</strong><span>{p.who}</span></span>
                      {open && <span className="pl-cost">{price.was && <s aria-label={`Precio normal: ${price.was}`}>{price.was}</s>}<b>{price.main}</b><span>{price.sub}</span></span>}
                    </button>
                    {on && (
                      <div className="pl-more">
                        <ul>{(p.how ?? p.items).map((t) => <li key={t}><Icon name="check" size={16} strokeWidth={3} /> <span>{t}</span></li>)}</ul>
                        {p.terms && <p>{p.note} <a href={`../${p.terms}`} target="_blank" rel="noopener">Condiciones</a></p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
        <div className="pl-side">
          {paying ? <PlusPay me={me} email={initial} onReload={reload} onPlus={onPlus} api={pay} plan={chosen.id} prices={prices} store={google} />
            : !asked ? <div className="card pl-wait" aria-hidden="true" />
              : prices.published ? (
                <div className="card pl-reserve"><h2>Entra para suscribirte</h2><p>Plus queda en tu cuenta de Cóndor.</p>
                  <button type="button" className="primary big" onClick={() => onLogin?.()}>Entrar con mi cuenta</button></div>
              ) : state === "done" ? (
                <div className="card pl-reserve" role="status"><h2>¡Reservado!</h2><p>Te escribimos cuando Cóndor Plus esté listo, con tu descuento de lanzamiento. No tienes que pagar nada ahora.</p></div>
              ) : (
                <form className="card pl-reserve" onSubmit={reserve} noValidate>
                  <h2>Reserva tu descuento de {planById(chosen.id).name}</h2>
                  <p>Plus todavía no está a la venta. Déjanos tu correo y te avisamos primero, con descuento. No pagas nada ahora.</p>
                  {chosen.id === "plus" && <fieldset>
                    <legend>¿Qué precio te parecería justo cada mes?</legend>
                    <div className="chips" role="radiogroup" aria-label="Precio justo">
                      {FAIR_PRICES.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={fair === v} className={fair === v ? "chip on" : "chip"} onClick={() => setFair(v)}>{l}</button>)}
                    </div>
                  </fieldset>}
                  <label htmlFor="pl-email">Tu correo</label>
                  <input id="pl-email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" aria-invalid={error.startsWith("Escribe") || undefined} />
                  <label className="pl-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> <span>Acepto que Cóndor me escriba sobre Plus (<a href="../privacidad" target="_blank" rel="noopener">privacidad</a>).</span></label>
                  {error && <p className="notice error" role="alert">{error}</p>}
                  <button type="submit" className="primary big" disabled={state === "busy"}>{state === "busy" ? "Guardando…" : "Reservar"}</button>
                </form>
              )}
        </div>
      <div className="pl-else">
        {onInvite && (
          <button type="button" className="card su-custom" onClick={onInvite}>
            <Icon name="users" />
            <span><strong>Más preguntas sin pagar</strong><span className="caption">Invita amigos y suma preguntas a tu día</span></span><Icon name="right" />
          </button>
        )}
        {!google && <a className="card su-custom" href="../propuesta-colegios/?fuente=app-planes" target="_blank" rel="noopener" onClick={() => track("plan:open", { plan: "colegio" })}>
          <Icon name="school" />
          <span><strong>¿Eres de un colegio?</strong><span className="caption">{planById("colegio").who}. Arma la propuesta aquí</span></span><Icon name="right" />
        </a>}
      </div>
      </div>
    </section>
  );
}
