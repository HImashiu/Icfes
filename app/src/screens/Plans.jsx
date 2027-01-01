import ScreenHead from "../components/ScreenHead.jsx";
import { useCallback, useEffect, useRef, useState } from "react";
import Guarantee from "../components/Guarantee.jsx";
import HomeRow from "../components/HomeRow.jsx";
import Icon from "../components/Icon.jsx";
import { demoEnabled } from "../demo/mode.js";
import { call } from "../lib/growth/app.js";
import { track } from "../lib/growth/events.js";
import { longDate, payApi, readParcheCode } from "../lib/pay.js";
import { inPlay, playAnswers, playStore } from "../lib/playStore.js";
import { DEFAULT_DAILY_QUESTIONS, PLUS_DAILY_QUESTIONS } from "../lib/practiceQuota.js";
import { FREE_REVIEWS, PLUS_EXAMS } from "../lib/freeLimits.js";
import Countdown from "../components/Countdown.jsx";
import { FAIR_PRICES, PRICES, cop, dealAt, openPlans, planById, priceOf } from "../lib/plans.js";
import { EMAIL_RE } from "../lib/publicFeedback.js";
import { visitorId } from "../lib/usage.js";
import { Checkout, Failed, Join, Mine, Seats, Waiting, failed } from "./PlusPay.jsx";
import PlayCheckout from "./PlayCheckout.jsx";

const DONE = "condor:plus-reserved";
const reserved = () => { try { return localStorage.getItem(DONE) === "1"; } catch { return false; } };

// Planes (#planes), one decision per screen: what Plus gives and which plan, then what is paid today, then who pays
// (Juan, 2027-01-01: first choose the plan, and the payment only after continuing). Whoever has Plus sees their plan
// instead. While Plus cannot be paid (the server says so, worker/pay.js), the second step leaves an email to be told.
const n = (v) => v.toLocaleString("es-CO");
// Only what is different. null: the free one does not have it.
const DIFF = [
  ["Preguntas al día", n(DEFAULT_DAILY_QUESTIONS), n(PLUS_DAILY_QUESTIONS)],
  ["Simulacros al mes", "½, 1 vez", String(PLUS_EXAMS)],
  ["Práctica a medida", null, "Tú eliges"],
  ["Plan de estudio", "Solo hoy", "La semana"],
  ["Errores para repasar", `${FREE_REVIEWS} al día`, "Todos"],
];
const LABEL = { plus: "Mes a mes" };
const SHORT = { plus: "Lo dejas cuando quieras", examen: "Plus hasta tu Saber 11", ruta: "12 semanas con tu meta", parche: "Plus para cuatro amigos" };
const PER = { plus: "al mes", examen: "un solo pago", ruta: "un solo pago", parche: "al mes" };

const Compare = () => (
  <table className="card pl-vs">
    <caption className="sr-only">Qué trae gratis y qué trae Plus</caption>
    <thead><tr><td /><th scope="col">Gratis</th><th scope="col" className="plus">Plus</th></tr></thead>
    <tbody>{DIFF.map(([what, free, plus]) => <tr key={what}><th scope="row">{what}</th><td>{free ?? <span aria-label="No la trae">—</span>}</td><td className="plus">{plus}</td></tr>)}</tbody>
  </table>
);
const Have = () => (
  <section className="card pl-has"><h2>Lo que tienes</h2><dl>{DIFF.map(([what, , plus]) => <div key={what}><dt>{what}</dt><dd>{plus}</dd></div>)}</dl></section>
);

// A phone shows paying in two steps; a PC has room for both.
function useWide() {
  const q = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(min-width: 1001px)") : null;
  const [wide, setWide] = useState(q ? q.matches : true);
  useEffect(() => { if (!q?.addEventListener) return undefined; const on = (e) => setWide(e.matches); q.addEventListener("change", on); return () => q.removeEventListener("change", on); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return wide;
}

// step: null (the plans, or the plan they have) · "elegir" (the plans, for who already has one) · a plan's id (what is
// paid) · "<id>/datos" (who pays, on a phone). App.jsx keeps it so the phone's Back button goes one step back.
export default function Plans({ plus = null, email: initial = "", signedIn = false, onBack, onInvite = null, onLogin = null, onPlus = null, step: given, onStep: move, save = call, pay = payApi, prices = PRICES, google: shop }) {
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
  const member = Boolean(me?.until);
  const live = Boolean(me?.sub && me.sub.status !== "canceled");
  const waiting = me?.sub?.status === "pending" || (me?.waiting && !live);
  const mine = member || (live && !waiting);
  const open = Boolean(me?.on || prices.published); // there is something to buy, with its price
  const choosing = !live && !waiting && (Boolean(me?.on) || !mine);
  // Plus started while looking at this screen: the rest of the app reads its limits again.
  const had = useRef(undefined);
  useEffect(() => { if (!me) return; if (had.current === null && me.until) onPlus?.(); had.current = me.until ?? null; }, [me, onPlus]);

  const [own, setOwn] = useState(null);
  const at = given === undefined ? own : given, setStep = move ?? setOwn;
  const wide = useWide();
  const [code] = useState(readParcheCode);
  const from = me?.until && new Date(me.until) > new Date() ? new Date(me.until) : new Date();
  const shown = openPlans(from).filter((p) => p.student);
  const [paid, data] = (at ?? "").split("/");
  const [plan, setPlan] = useState(() => (planById(paid)?.student ? paid : "plus"));
  const chosen = shown.find((p) => p.id === plan) ?? shown[0];
  const ready = asked && !(mine && !choosing) && !waiting;
  const step = ready && choosing && shown.some((p) => p.id === paid) ? "pay" : mine && !(choosing && at === "elegir") ? "mine" : "pick";
  // Paid, or the plan is no longer for sale: this step is over.
  useEffect(() => { if (at && me && !choosing) setStep(null); }, [at, me, choosing]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } try { window.scrollTo({ top: 0 }); } catch { /* jsdom */ } }, [at]);
  const next = () => {
    setError("");
    if (open && !signedIn) return onLogin?.();
    return setStep(chosen.id);
  };
  const back = at ? () => setStep(data ? paid : step === "pay" && mine ? "elegir" : null) : onBack;
  const choose = (id) => { track("plan:open", { plan: id }); setPlan(id); setError(""); };
  // The flash deal: only once something can be bought. When its time is up the usual price comes back by itself.
  const [, over] = useState(0);
  const deal = open && choosing ? dealAt(new Date(), prices) : null;
  const [typing, setTyping] = useState(false); // the code of a parche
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
      const r = await save("save_lead", { p_email: email.trim(), p_kind: "plan", p_role: "estudiante", p_payload: { plan: chosen.id, precio_mes: chosen.id === "plus" ? fair : null }, p_consent: true, p_visitor: visitorId() });
      if (r === "too_many") { setState("idle"); return setError("Hay muchas solicitudes ahora. Inténtalo más tarde."); }
      if (r !== "ok") { setState("idle"); return setError("Revisa el correo e inténtalo otra vez."); }
      try { localStorage.setItem(DONE, "1"); } catch { /* storage blocked */ }
      track("plan:reserve", { plan: chosen.id, fair });
      setState("done");
    } catch { setState("idle"); setError("No pudimos guardarlo ahora. Inténtalo en unos minutos."); }
    return undefined;
  };

  const trial = chosen.id === "plus" && me?.on ? me.trial : 0;
  const last = wide || google || !open ? 2 : 3;
  const title = step === "mine" ? "Tu plan" : step === "pick" ? (mine ? "Cambiar plan" : "Planes") : !open ? "Reservar" : data ? "Pagar" : "Tu compra";
  const canJoin = Boolean(me?.on && !me.seat && !live && !waiting);
  return (
    <section className="plans">
      <ScreenHead plain title={title} onBack={back} backLabel="Volver">{choosing && step !== "mine" && <span className="pl-step">Paso {step === "pick" ? 1 : data ? 3 : 2} de {last}</span>}</ScreenHead>
      {me?.test && <p className="pp-test">Modo de pruebas de {google ? "Google Play" : "Wompi"}: no se mueve dinero. Solo lo ve el equipo.</p>}
      {me?.missing && <p className="notice" role="status">Solo lo ve el equipo: para cobrar falta configurar {me.missing.join(", ")} ({google ? "docs/app-android.md" : "docs/pagos-wompi.md"}).</p>}
      {code && !signedIn && <p className="notice" role="status">Te guardaron un puesto en un parche de Plus. <button type="button" className="link" onClick={() => onLogin?.()}>Entra con tu cuenta</button> para usarlo.</p>}
      {me && choosing && failed(me) && <Failed last={me.last} />}
      {code && canJoin && step !== "pay" && <div className="card pl-code"><Join api={pay} onReload={reload} /></div>}

      {!asked ? <div className="card pl-wait" role="status">{plus ? "Buscando tu plan…" : "Cargando…"}</div> : waiting ? <Waiting me={me} api={pay} onReload={reload} /> : step === "mine" ? (
        <div className="pl-two">
          <Mine me={me} api={pay} onReload={reload} onMore={choosing ? () => setStep("elegir") : null} />
          {live && me.sub.plan === "parche" && me.sub.code ? <Seats sub={me.sub} api={pay} onReload={reload} /> : me.ruta ? null : <Have />}
          {me.ruta && <Guarantee api={pay} email={initial} />}
        </div>
      ) : step === "pick" ? (
        <>
          {me?.ruta && !mine && <Guarantee api={pay} email={initial} />}
          <div className={mine ? "pl-pick wide" : "pl-pick"}>
            <section className="pl-choose">
              <h2 id="pl-how">{mine ? `Lo nuevo empieza el ${longDate(me.until)}: no pierdes días` : "Elige tu plan"}</h2>
              {!mine && <p className="pl-all">Todos traen {PLUS_DAILY_QUESTIONS} preguntas al día y {PLUS_EXAMS} simulacros al mes.</p>}
              {deal && (
                <p className="pl-deal"><strong>-{deal.off} %</strong><span>{deal.plans.map((id) => planById(id).name).join(" y ")}, hasta el {new Date(deal.until - 1).toLocaleDateString("es-CO", { weekday: "long", timeZone: "America/Bogota" })} a medianoche</span><Countdown to={deal.until} seconds onEnd={() => over((x) => x + 1)} /></p>
              )}
              <div className="pl-opts" role="radiogroup" aria-labelledby="pl-how">
                {shown.map((p) => {
                  const price = priceOf(p, open ? { ...prices, published: true } : prices, new Date(), Boolean(deal));
                  const on = p.id === chosen.id;
                  return (
                    <button key={p.id} type="button" role="radio" aria-checked={on} aria-label={LABEL[p.id] ?? p.name} aria-describedby={`pl-d-${p.id}`} className={`pl-opt is-${p.id}${on ? " on" : ""}`} onClick={() => choose(p.id)}>
                      <i aria-hidden="true" />
                      <span className="pl-what"><strong>{LABEL[p.id] ?? p.name}</strong><span>{SHORT[p.id]}</span></span>
                      {open && <span className="pl-cost">{price.was && <s>{price.was}</s>}<b>{price.main}</b><span>{PER[p.id]}</span></span>}
                      <span id={`pl-d-${p.id}`} className="sr-only">{SHORT[p.id]}. {open && `${price.was ? `Antes ${price.was}. ` : ""}${price.main} ${price.sub}`}</span>
                    </button>
                  );
                })}
              </div>
              {state === "done" && !open ? (
                <div className="pl-done" role="status"><strong>¡Reservado!</strong><span>Te escribimos cuando Plus esté listo, con tu descuento de lanzamiento. No tienes que pagar nada ahora.</span></div>
              ) : (
                <div className="pl-go">
                  <button type="button" className="primary big" onClick={next}>{!open ? "Reservar con descuento" : !signedIn ? "Entrar para suscribirme" : trial ? `Probar ${trial} días gratis` : "Continuar"}</button>
                  <p>{!open ? "Plus todavía no está a la venta. Te avisamos primero." : trial ? `Después ${cop(prices.plus)} al mes. Lo cancelas cuando quieras.` : chosen.terms ? <>Con garantía. <a href={`../${chosen.terms}`} target="_blank" rel="noopener">Ver las condiciones</a></> : chosen.id === "parche" ? `${cop(prices.parche.price / prices.parche.people)} cada uno. Paga uno y los otros tres entran con un código.` : chosen.id === "examen" ? "No se renueva. Eliges tu calendario en el siguiente paso." : "Lo cancelas cuando quieras."}</p>
                </div>
              )}
            </section>
            {!mine && <Compare />}
          </div>
        </>
      ) : !open ? (
        <form className="pl-two" onSubmit={reserve} noValidate>
          <section className={`card pt pl-only-pc is-${chosen.id}`}><h2>{chosen.name}</h2><ul>{chosen.items.map((t) => <li key={t}><Icon name="check" size={16} strokeWidth={3.4} /><span>{t}</span></li>)}</ul></section>
          {state === "done" ? <section className="card pp" role="status"><h2>¡Reservado!</h2><p>Te escribimos cuando Cóndor Plus esté listo, con tu descuento de lanzamiento. No tienes que pagar nada ahora.</p></section> : (
            <section className="card pp">
              <h2>Reserva tu descuento de {chosen.name}</h2>
              <p>Déjanos tu correo y te avisamos primero. No pagas nada ahora.</p>
              {chosen.id === "plus" && <fieldset className="pp-fair">
                <legend>¿Qué precio te parecería justo cada mes?</legend>
                <div className="chips" role="radiogroup" aria-label="Precio justo">
                  {FAIR_PRICES.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={fair === v} className={fair === v ? "chip on" : "chip"} onClick={() => setFair(v)}>{l}</button>)}
                </div>
              </fieldset>}
              <div className="pp-field"><label htmlFor="pl-email">Tu correo</label>
                <input id="pl-email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" aria-invalid={error.startsWith("Escribe") || undefined} /></div>
              <label className="pl-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> <span>Acepto que Cóndor me escriba sobre Plus (<a href="../privacidad" target="_blank" rel="noopener">privacidad</a>).</span></label>
              {error && <p className="notice error" role="alert">{error}</p>}
              <button type="submit" className="primary big" disabled={state === "busy"}>{state === "busy" ? "Guardando…" : "Reservar"}</button>
            </section>
          )}
        </form>
      ) : google ? <PlayCheckout me={me} api={pay} onReload={reload} plan={paid} prices={prices} store={google} />
        : me?.accept ? <Checkout me={me} email={initial} api={pay} onReload={reload} plan={paid} prices={prices} wide={wide} data={Boolean(data)} onData={() => setStep(`${paid}/datos`)} />
          : <p className="notice" role="status">Los pagos no están disponibles ahora. Inténtalo en unos minutos.</p>}

      {step !== "pay" && at !== "elegir" && asked && !waiting && (
        <ul className="pl-else">
          {canJoin && !code && <HomeRow icon="lock" color="#C79BFF" title="Tengo el código de un parche" sub="Entra al puesto que ya te pagaron" onClick={() => setTyping(!typing)}>{typing && <div className="pl-join"><Join api={pay} onReload={reload} /></div>}</HomeRow>}
          {onInvite && !mine && <HomeRow icon="users" color="#8AB4FF" title="Más preguntas sin pagar" sub="Invita amigos y suma preguntas" onClick={onInvite} />}
          {!google && !mine && <HomeRow icon="school" color="#FFB547" title="¿Eres de un colegio?" sub="Arma la propuesta aquí" href="../propuesta-colegios/?fuente=app-planes" onClick={() => track("plan:open", { plan: "colegio" })} />}
        </ul>
      )}
    </section>
  );
}
