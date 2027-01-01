import { useEffect, useMemo, useRef, useState } from "react";
import { GuaranteeOffer } from "../components/Guarantee.jsx";
import PlanTicket, { CalRadios, Radios, TargetRadios, useChoices } from "../components/PlanTicket.jsx";
import { track } from "../lib/growth/events.js";
import { forgetParcheCode, longDate, parcheLink, payError, plusDays, plusMonth, readParcheCode } from "../lib/pay.js";
import { PRICES, cop, planById, quoteOf } from "../lib/plans.js";
import { EMAIL_RE } from "../lib/publicFeedback.js";
import { manageUrl } from "../lib/playStore.js";

// The pieces of Planes (screens/Plans.jsx) that talk to the payments: the plan an account has and how to stop it (Mine),
// the wait for the bank (Waiting), a parche (Seats, Join) and paying (Checkout). They only show what the server says; a
// payment is never taken as done because Wompi's window closed.

// Waiting for the bank: asks again every few seconds, for two minutes.
export function Waiting({ me, api, onReload }) {
  const tries = useRef(0);
  useEffect(() => {
    if (tries.current >= 24) return undefined;
    const t = setTimeout(() => { tries.current += 1; onReload(); }, 5000);
    return () => clearTimeout(t);
  }, [me, onReload]);
  return (
    <section className="pl-me" role="status">
      <h2>Confirmando tu pago</h2><p>El banco puede tardar unos minutos. Puedes seguir practicando: apenas se apruebe, Plus se activa solo.</p>
      <div className="pl-do"><button type="button" className="primary" onClick={onReload}>Revisar ahora</button>{me.sub?.status === "pending" && <Stop sub={me.sub} api={api} onReload={onReload} until={me.until} />}</div>
    </section>
  );
}

export const failed = ({ last }) => Boolean(last && ["declined", "error"].includes(last.status) && last.detail !== "sin_pago" && Date.now() - new Date(last.at) < 2 * 864e5);
export const Failed = ({ last }) => <p className="notice error" role="alert">Tu último pago no pasó{last.status === "declined" ? ": el banco lo rechazó" : ""}. No se cobró nada. Puedes intentarlo con otra tarjeta o cuenta.</p>;

// Which plan the account has now, in words: its name and how it goes on.
function myPlan({ sub, last, seat, plan }) {
  const live = sub && sub.status !== "canceled";
  if (seat) return ["Cóndor Plus", `Estás en el parche de ${seat.owner}. ${seat.live ? "Sigue mientras pague." : "El parche ya no se renueva."}`];
  if (live) return [planById(sub.plan ?? "plus").name, sub.status === "trial" ? "Estás en tus días gratis." : sub.status === "past_due" ? "No pudimos cobrar tu mes." : sub.plan === "parche" ? "Los cuatro tienen Plus. Se renueva cada mes." : "Se renueva cada mes."];
  if (sub) return [planById(sub.plan ?? "plus").name, "Cancelaste la suscripción. No hay más cobros programados y tu avance no se borra."];
  const once = "Fue un solo pago: no se renueva y no hay nada que cancelar.";
  if (plan?.id === "ruta") return [`Ruta ${plan.meta?.target ?? "300+"}`, once];
  if (plan?.id === "examen") return [planById("examen").name, once];
  return ["Cóndor Plus", last?.status === "approved" ? once : "No se renueva ni hay cobros programados."];
}

// The plan of whoever has Plus: how long is left, the next charge and how to stop.
// Juan, 2026-12-28, paid one month and looked for how to cancel it: one payment has nothing to cancel, and it says so.
export function Mine({ me, api, onReload, onMore = null }) {
  const { sub, last, seat, until } = me;
  const live = sub && sub.status !== "canceled", google = sub?.method === "PLAY";
  const trial = live && sub.status === "trial", late = live && sub.status === "past_due";
  const [name, how] = myPlan(me);
  const left = until ? Math.max(1, Math.ceil((new Date(until) - Date.now()) / 864e5)) : null;
  const facts = live ? [
    sub.next && !(late && google) && [trial ? "Primer cobro" : late ? "Nuevo intento" : "Próximo cobro", longDate(sub.next)],
    ["Valor", `${cop(sub.amount / 100)} al mes`],
    ["Se paga con", sub.label ?? "Wompi"],
    !google && ["Correo de quien paga", sub.email],
  ] : seat ? [until && ["Plus hasta el", longDate(until)]] : [
    last?.status === "approved" && !sub && ["Pagaste", `${cop(last.amount / 100)} el ${longDate(last.at)}`],
    ["Termina", longDate(until)],
    ["Próximo cobro", "Ninguno"],
  ];
  return (
    <section className="pl-me" aria-labelledby="pl-me-h">
      <div className="pl-me-top">
        <div><small>Tu plan ahora</small><h2 id="pl-me-h">{name}</h2><p>{how}</p></div>
        {left && <p className="pl-left"><b>{left}</b> {left === 1 ? "día queda" : "días quedan"}</p>}
      </div>
      {late && google && <p className="notice error" role="alert">Google Play no pudo cobrar. <a href={manageUrl(sub.sku)} target="_blank" rel="noopener noreferrer">Revisa tu forma de pago</a> para seguir con Plus.</p>}
      {late && !google && <p className="notice error" role="alert">El cobro a {sub.label} no pasó. Lo intentamos otra vez el {longDate(sub.next)}. Para usar otra tarjeta, cancela y suscríbete de nuevo.</p>}
      <dl>{facts.filter(Boolean).map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}</dl>
      <div className="pl-do">
        {onMore && <button type="button" className="primary" onClick={onMore}>Alargar o cambiar de plan</button>}
        {google && !late && <a href={manageUrl(sub.sku)} target="_blank" rel="noopener noreferrer">Ver la suscripción en Google Play</a>}
        {live && <Stop sub={sub} api={api} onReload={onReload} until={until} />}
        {seat && <Leave api={api} onReload={onReload} />}
      </div>
    </section>
  );
}

function Stop({ sub, api, onReload, until }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stop = async () => {
    setBusy(true); setError("");
    try { await api.cancel(); track("plus:cancel", { status: sub.status }); await onReload(); } catch { setBusy(false); setError("No pudimos cancelarla ahora. Inténtalo en un minuto; si sigue igual, escríbenos desde Comentarios."); }
  };
  if (!ask) return <button type="button" className="link" onClick={() => setAsk(true)}>Cancelar la suscripción</button>;
  return (
    <div className="pp-ask" role="group" aria-label="Cancelar la suscripción">
      <p>{sub.status === "trial" ? "No te cobraremos nada." : "No habrá más cobros."}{until ? ` ${sub.plan === "parche" ? "Los cuatro siguen" : "Sigues"} con Plus hasta el ${longDate(until)}.` : ""} Tu avance no se borra.</p>
      <div className="pp-row">
        <button type="button" className="primary" disabled={busy} onClick={stop}>{busy ? "Cancelando…" : "Sí, cancelar"}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setAsk(false)}>Volver</button>
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
  );
}

// A parche: whoever pays sees the code and who is in.
export function Seats({ sub, api, onReload }) {
  const [msg, setMsg] = useState("");
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  const share = async () => {
    const url = parcheLink(sub.code);
    const text = `Te guardé un puesto en mi parche de Cóndor Plus. Entra con este código: ${sub.code.toUpperCase()}`;
    track("plus:parche_share", {});
    if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e?.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(`${text} ${url}`); setMsg("Copiado. Pégalo en el chat de tu parche."); } catch { setMsg(url); }
  };
  const out = async (who) => {
    setBusy(true); setMsg("");
    try { await api.leave(who); setAsk(null); await onReload(); } catch { setMsg("No pudimos sacarlo ahora. Inténtalo en un minuto."); }
    setBusy(false);
  };
  if (!sub.code) return null;
  return (
    <section className="card pp-parche" aria-label="Tu parche">
      <div className="pp-code"><span>Código de tu parche</span><b>{sub.code.toUpperCase()}</b>
        <button type="button" className="primary" onClick={share}>Compartir</button></div>
      <ul className="pp-seats" aria-label="Quiénes están en el parche">
        <li><span>Tú</span><small>Paga</small></li>
        {(sub.seats ?? []).map((x) => <li key={x.id}><span>{x.name}</span>{ask === x.id
          ? <button type="button" className="link" disabled={busy} onClick={() => out(x.id)}>Sí, sacar</button>
          : <button type="button" className="link" aria-label={`Sacar a ${x.name}`} onClick={() => setAsk(x.id)}>Sacar</button>}</li>)}
        {Array.from({ length: sub.free ?? 0 }, (_, i) => <li key={i} className="free"><span>Puesto libre</span></li>)}
      </ul>
      <p className="pp-hint">Quien sale conserva Plus hasta el fin del mes pagado, y su puesto se libera ese día.</p>
      {msg && <p className="notice" role="status">{msg}</p>}
    </section>
  );
}

function Leave({ api, onReload }) {
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState("");
  const go = async () => { try { await api.leave(); await onReload(); } catch { setError("No pudimos sacarte ahora. Inténtalo en un minuto."); } };
  if (!ask) return <button type="button" className="link" onClick={() => setAsk(true)}>Salir del parche</button>;
  return (
    <div className="pp-ask" role="group" aria-label="Salir del parche">
      <p>Conservas Plus hasta el fin del mes pagado.</p>
      <div className="pp-row"><button type="button" className="primary" onClick={go}>Sí, salir</button><button type="button" className="secondary" onClick={() => setAsk(false)}>Volver</button></div>
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
  );
}

export function Join({ api, onReload }) {
  const [code, setCode] = useState(readParcheCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async (e) => {
    e.preventDefault();
    if (code.replace(/[^A-Za-z0-9]/g, "").length !== 8) return setError("El código tiene 8 letras y números.");
    setBusy(true); setError("");
    try { await api.join(code); track("plus:parche_join", {}); forgetParcheCode(); await onReload(); } catch (err) { setError(payError(err)); if (["no_code", "full"].includes(err?.message)) forgetParcheCode(); }
    setBusy(false);
    return undefined;
  };
  return (
    <form className="pp-join" onSubmit={go} noValidate>
      <label htmlFor="pp-code">Código del parche</label>
      <div className="pl-row">
        <input id="pp-code" value={code.toUpperCase()} onChange={(e) => { setCode(e.target.value); setError(""); }} maxLength={12} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="8 letras y números" aria-invalid={Boolean(error) || undefined} />
        <button type="submit" className="primary" disabled={busy}>{busy ? "Entrando…" : "Entrar al parche"}</button>
      </div>
      <p className="pp-hint">No pagas nada: el puesto ya está pago. Quien paga verá tu primer nombre.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
    </form>
  );
}

// Paying on the web. On a PC what is bought and the details of who pays are side by side; on a phone they are two
// steps (`data`: the second one), so each fits on the screen.
export function Checkout({ me, email: initial = "", api, onReload, plan: id, prices = PRICES, wide = true, data = false, onData }) {
  const start = useMemo(() => (me.until && new Date(me.until) > new Date() ? new Date(me.until) : new Date()), [me.until]);
  const { cals, cal, setCal, target, setTarget } = useChoices(start);
  const [kind, setKind] = useState("monthly");
  const [email, setEmail] = useState(initial);
  const [ok, setOk] = useState({ terms: false, data: false, adult: false });
  const [noTrial, setNoTrial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [, tick] = useState(0);
  const quote = quoteOf(id, { cal, from: start, at: new Date() }, prices); // the server works out the same one
  useEffect(() => { // a deal that starts or ends with the page open changes the price on it
    const t = setInterval(() => tick((x) => x + 1), 20000);
    return () => clearInterval(t);
  }, []);
  const price = cop(quote.cents / 100);
  const renews = id === "parche" || (id === "plus" && kind === "monthly");
  const trial = id === "plus" && renews && !noTrial ? me.trial : 0;
  const first = trial ? plusDays(trial, start) : null;
  const until = quote.until ?? (quote.days ? plusDays(quote.days, start) : plusMonth(start));

  const fail = (e) => { setBusy(false); setError(payError(e)); if (e?.message === "trial_used") setNoTrial(true); };
  const go = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError("Escribe un correo válido.");
    if (!ok.terms || !ok.data || !ok.adult) return setError("Marca las tres casillas para seguir.");
    setError(""); setBusy(true);
    track("plus:checkout", { plan: id, kind: renews ? "monthly" : "once", trial: trial ? 1 : 0 });
    const body = {
      plan: id, email: email.trim(), amount: quote.cents, ...(id === "examen" && { cal }), ...(id === "ruta" && { target }),
      accept: { terms: me.accept.terms.token, terms_link: me.accept.terms.link, data: me.accept.data.token, data_link: me.accept.data.link, adult: ok.adult },
    };
    try {
      if (!renews) return api.go((await api.month(body)).url);
      await api.askMethod(me.key, async (method) => {
        setBusy(true);
        try {
          const r = await api.subscribe({ ...body, ...method, trial: trial > 0 });
          track("plus:subscribe", { plan: id, status: r.status });
          await onReload();
          setBusy(false);
        } catch (err) { fail(err); }
      });
      setBusy(false); // the window is open; closing it leaves the form as it was
    } catch (err) { fail(err); }
    return undefined;
  };
  const link = (href, text) => <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;
  const check = (k, text) => <label className="pl-check"><input type="checkbox" checked={ok[k]} onChange={(e) => { setOk({ ...ok, [k]: e.target.checked }); setError(""); }} /> <span>{text}</span></label>;
  const pick = (set) => (v) => { set(v); setError(""); };
  const button = trial ? `Empezar ${trial} días gratis` : id === "parche" ? `Pagar el parche · ${price} al mes` : id === "plus" ? (renews ? `Suscribirme · ${price} al mes` : `Pagar un mes · ${price}`) : `Pagar · ${price}`;
  const today = <>{quote.was && <><s>{cop(quote.was / 100)}</s> </>}{trial ? cop(0) : price}</>;
  const facts = [
    trial ? ["Primer cobro", `${price} el ${longDate(first)}`] : renews ? ["Siguiente cobro", `${price} el ${longDate(plusMonth(start))}`] : ["Plus hasta el", longDate(until)],
    renews && ["Después", `${price} cada mes, hasta que canceles`],
    !renews && id !== "plus" && ["Sale a", `${cop(Math.round(quote.cents / 1e4 / ((until - start) / (30.44 * 864e5))) * 100)} por mes`],
    id === "parche" && ["A cada uno le toca", cop(quote.cents / 100 / prices.parche.people)],
  ];

  return (
    <form className={data ? "pl-two data" : "pl-two"} onSubmit={go} noValidate>
      {(wide || !data) && (
        <div className="pl-col">
          <PlanTicket plan={id} name={id === "ruta" ? `Ruta ${target}` : planById(id).name} today={today} facts={facts}
            options={id === "plus" ? <Radios legend="¿Cómo quieres pagar?" name="pp-kind" value={kind} onChange={pick(setKind)} options={[["monthly", "Cada mes", "Con tarjeta o Nequi. Lo cancelas cuando quieras."], ["once", "Solo un mes", "Con PSE, Nequi, Bancolombia o tarjeta. No se renueva."]]} />
              : id === "examen" ? <CalRadios cals={cals} cal={cal} onChange={pick(setCal)} /> : id === "ruta" ? <TargetRadios target={target} onChange={pick(setTarget)} /> : null}>
            {trial > 0 && <p>Si cancelas antes del {longDate(first)}, no pagas nada. No enviamos aviso antes del cobro: guarda la fecha. En los días gratis tienes 3 exámenes abiertos; con el primer pago, los 5 del mes.</p>}
            {(id === "examen" || id === "ruta") && <p>Un solo pago, con PSE, Nequi, Bancolombia o tarjeta. No se renueva.</p>}
            {id === "parche" && <p>Paga una persona, con tarjeta o Nequi. Al aprobarse el pago sale aquí el código para los otros tres.</p>}
          </PlanTicket>
          {id === "ruta" && <GuaranteeOffer from={start} />}
          {!wide && <div className="pl-go"><button type="button" className="primary big" onClick={onData}>Continuar</button></div>}
        </div>
      )}
      {(wide || data) && (
        <section className="card pp" aria-labelledby="pp-who">
          <h2 id="pp-who">¿Quién paga?</h2>
          {!wide && <p className={`pp-sum is-${id}`}><span>{id === "ruta" ? `Ruta ${target}` : planById(id).name}</span><span>Hoy pagas <b>{trial ? cop(0) : price}</b></span></p>}
          <div className="pp-field"><label htmlFor="pp-email">Correo de quien paga</label>
            <input id="pp-email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@ejemplo.com" aria-invalid={error === "Escribe un correo válido." || undefined} /></div>
          <div className="pp-checks">
            {check("adult", "Quien paga es mayor de edad y es dueño de la tarjeta o la cuenta.")}
            {check("terms", <>Acepto el {link(me.accept.terms.link, "reglamento y la política de privacidad de Wompi")}.</>)}
            {check("data", <>Autorizo el {link(me.accept.data.link, "tratamiento de datos personales de Wompi")}.</>)}
          </div>
          {error && <p className="notice error" role="alert">{error}</p>}
          <button type="submit" className="primary big" disabled={busy}>{busy ? "Un momento…" : button}</button>
          <p className="pp-hint">Los datos de la tarjeta se escriben en la ventana de Wompi. Cóndor no los ve ni los guarda. <a href="../privacidad#plus" target="_blank" rel="noopener">Cancelaciones y devoluciones</a></p>
        </section>
      )}
    </form>
  );
}
