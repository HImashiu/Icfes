import ScreenHead from "../components/ScreenHead.jsx";
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "../components/Icon.jsx";
import { demoEnabled } from "../demo/mode.js";
import { call } from "../lib/growth/app.js";
import { track } from "../lib/growth/events.js";
import { longDate, payApi, readParcheCode } from "../lib/pay.js";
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

// Which plan the account has now, in words: its name and how it goes on.
export function myPlan(me) {
  const { sub, last, until } = me, live = sub && sub.status !== "canceled";
  const day = until ? longDate(until) : null;
  if (me.seat) return { name: "Cóndor Plus", how: `En el parche de ${me.seat.owner}`, day, ends: !me.seat.live };
  if (live) return { name: planById(sub.plan ?? "plus").name, how: sub.status === "trial" ? "Días gratis" : sub.status === "past_due" ? "El último cobro no pasó" : "Se renueva cada mes", day, ends: false };
  if (me.plan?.id === "ruta") return { name: `Ruta ${me.plan.meta?.target ?? "300+"}`, how: "Un solo pago, no se renueva", day, ends: true };
  if (me.plan?.id === "examen") return { name: planById("examen").name, how: "Un solo pago, no se renueva", day, ends: true };
  if (sub) return { name: planById(sub.plan ?? "plus").name, how: "Suscripción cancelada", day, ends: true };
  return { name: "Cóndor Plus", how: last?.status === "approved" && last.plan === "plus" ? "Un solo mes, no se renueva" : "No se renueva", day, ends: true };
}
const HAVE = [[n(PLUS_DAILY_QUESTIONS), "preguntas cada día"], [String(PLUS_EXAMS), "simulacros completos al mes"]];

function MyPlan({ me }) {
  const { name, how, day, ends } = myPlan(me);
  const left = me.until ? Math.max(1, Math.ceil((new Date(me.until) - Date.now()) / 864e5)) : null;
  return (
    <section className="card pl-mine" aria-labelledby="pl-mine-h">
      <div className="pl-mine-top">
        <div><small>Tu plan ahora</small><h2 id="pl-mine-h">{name}</h2><p>{how}{day && <>. {ends ? "Hasta el" : me.sub?.status === "trial" ? "Gratis hasta el" : "Pagado hasta el"} <b>{day}</b></>}</p></div>
        {left && <span className="pl-left"><b>{left}</b><small>{left === 1 ? "día queda" : "días quedan"}</small></span>}
      </div>
      <div className="pl-have">{HAVE.map(([v, t]) => <span key={t}><b>{v}</b>{t}</span>)}</div>
      <ul>{TOOLS.map(([icon, tool, , plus]) => <li key={tool}><Icon name={icon} size={20} strokeWidth={2.6} /><span><b>{tool}</b>{plus}</span></li>)}</ul>
    </section>
  );
}

export default function Plans({ plus = null,  email: initial = "", signedIn = false, onBack, onInvite = null, onLogin = null, onPlus = null, save = call, pay = payApi, prices = PRICES, google: shop }) {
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
  // Plus started while looking at this screen: the rest of the app reads its limits again.
  const had = useRef(undefined);
  useEffect(() => { if (!me) return; if (had.current === null && me.until) onPlus?.(); had.current = me.until ?? null; }, [me, onPlus]);
  // Whoever has Plus sees their plan, not the shop: the choices open only when asked for.
  const mine = member || (live && !waiting);
  const [more, setMore] = useState(false);
  const selling = !mine || (more && choosing);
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
      <ScreenHead title="Planes" tone="lima" mark="+" happy onBack={onBack} backLabel="Volver" sub={mine ? "Tu plan, tus pagos y cómo cambiarlo." : "Practicar es gratis todos los días. Con Plus practicas mucho más."} />

      {mine && <div className="pl-now"><MyPlan me={me} /><PlusPay part="mine" me={me} email={initial} onReload={reload} api={pay} prices={prices} store={google} /></div>}
      {!mine && plus && !asked && <div className="card pl-wait" role="status">Buscando tu plan…</div>}
      {mine && choosing && <button type="button" className="card su-custom pl-more-btn" aria-expanded={more} onClick={() => setMore(!more)}><Icon name="bolt" />
        <span><strong>Alargar o cambiar de plan</strong><span className="caption">Lo nuevo empieza cuando termine lo que ya pagaste: no pierdes días</span></span><Icon name="right" /></button>}

      {deal && selling && !(plus && !asked) && (
        <section className="card pl-deal" aria-label="Oferta relámpago">
          <strong>Relámpago <b>-{deal.off} %</b></strong>
          <span>En {deal.plans.map((id) => planById(id).name).join(" y ")}, de un solo pago. Hasta el {new Date(deal.until - 1).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" })} a medianoche; después vuelve el precio normal.</span>
          <Countdown to={deal.until} seconds onEnd={() => over((x) => x + 1)} />
        </section>
      )}

      {!mine && !(plus && !asked) && <div className="pl-diff">
        {DIFF.map(([a, b, t, label]) => (
          <div key={t} className="card pl-big">
            <span className="pl-from"><small>{label ?? "Gratis"}{!label && signedIn && <i>, tu plan</i>}</small><b>{a}</b></span>
            <Icon name="right" size={26} strokeWidth={3.4} />
            <span className="pl-to"><small>Plus</small><b>{b}</b></span>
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
      </div>}

      {code && !signedIn && <p className="notice" role="status">Te guardaron un puesto en un parche de Plus. <button type="button" className="link" onClick={() => onLogin?.()}>Entra con tu cuenta</button> para usarlo.</p>}
      {me?.missing && <p className="notice" role="status">Solo lo ve el equipo: para cobrar falta configurar {me.missing.join(", ")} ({google ? "docs/app-android.md" : "docs/pagos-wompi.md"}).</p>}

      <div className={choosing && selling ? "pl-buy two" : "pl-buy"}>
        {choosing && selling && !(plus && !asked) && (
          <section className="pl-pick">
            <h2 id="pl-how" className="u-title">{mine ? "Elige cómo seguir" : "Elige cómo tener Plus"}</h2>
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
                        <ul>{(me && !me.trial && p.id === "plus" ? ["Pagas mes a mes: lo dejas cuando quieras"] : p.how ?? p.items).map((t) => <li key={t}><Icon name="check" size={16} strokeWidth={3} /> <span>{t}</span></li>)}</ul>
                        {p.terms && <p>{p.note} <a href={`../${p.terms}`} target="_blank" rel="noopener">Condiciones</a></p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {selling && <div className="pl-side">
          {paying ? <PlusPay part={mine ? "buy" : null} me={me} email={initial} onReload={reload} api={pay} plan={chosen.id} prices={prices} store={google} />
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
        </div>}
      <div className="pl-else">
        {onInvite && !mine && (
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
