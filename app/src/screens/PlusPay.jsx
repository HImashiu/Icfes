import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icon.jsx";
import { track } from "../lib/growth/events.js";
import { EXAM_DATES, loadGoal } from "../lib/goal.js";
import { forgetParcheCode, longDate, parcheLink, payApi, payError, plusDays, plusMonth, readParcheCode } from "../lib/pay.js";
import Guarantee, { GuaranteeOffer } from "../components/Guarantee.jsx";
import { PLANS, PRICES, RUTA_TARGETS, calendars, cop, examDay, quoteOf } from "../lib/plans.js";
import { EMAIL_RE } from "../lib/publicFeedback.js";
import { WEEKLY } from "../lib/ruta.js";
import { manageUrl } from "../lib/playStore.js";
import PlayCheckout from "./PlayCheckout.jsx";

// Paying for Cóndor Plus inside Planes: the first time (free days or the first month), what is being paid, and how to
// stop. The screen only shows what the server says; a payment is never taken as done because Wompi's window closed.
// With Plus already on, Planes shows it in two parts: "mine" (what was paid and how to stop) and "buy" (only paying).
export default function PlusPay({ me, email: initial = "", onReload, api = payApi, plan = "plus", prices = PRICES, store = null, part = null }) {
  const { sub, last } = me;
  const live = sub && sub.status !== "canceled";
  const starting = sub?.status === "pending" || (me.waiting && !live);

  // Waiting for the bank: asks again every few seconds, for two minutes.
  const tries = useRef(0);
  useEffect(() => {
    if (part === "buy" || !starting || tries.current >= 24) return undefined;
    const t = setTimeout(() => { tries.current += 1; onReload(); }, 5000);
    return () => clearTimeout(t);
  }, [part, starting, me, onReload]);

  if (part === "buy") return <div className="card pp" id="alargar-plus">{store ? <PlayCheckout me={me} api={api} onReload={onReload} plan={plan} prices={prices} store={store} />
    : me.accept ? <Checkout me={me} initial={initial} api={api} onReload={onReload} plan={plan} prices={prices} /> : <p className="notice" role="status">Los pagos no están disponibles ahora. Inténtalo en unos minutos.</p>}</div>;
  return (
    <div className="card pp" id="pagar-plus">
      {me.test && <p className="pp-test">Modo de pruebas de {store ? "Google Play" : "Wompi"}: aquí no se mueve dinero de verdad. Solo lo ve el equipo de Cóndor.</p>}
      {me.ruta && !starting && <Guarantee api={api} email={initial} />}
      {starting ? (
        <div role="status"><h2>Confirmando tu pago</h2><p>El banco puede tardar unos minutos. Puedes seguir practicando: apenas se apruebe, Plus se activa solo.</p>
          <button type="button" className="secondary" onClick={onReload}>Revisar ahora</button>{sub?.status === "pending" && <Stop sub={sub} api={api} onReload={onReload} until={me.until} />}</div>
      ) : live ? <Mine me={me} api={api} onReload={onReload} /> : (
        <>
          {me.seat && <Seat seat={me.seat} until={me.until} api={api} onReload={onReload} />}
          {me.until && !me.seat && <Paid me={me} />}
          {last && ["declined", "error"].includes(last.status) && last.detail !== "sin_pago" && Date.now() - new Date(last.at) < 2 * 864e5 && (
            <p className="notice error" role="alert">Tu último pago no pasó{last.status === "declined" ? ": el banco lo rechazó" : ""}. No se cobró nada. Puedes intentarlo con otra tarjeta o cuenta.</p>
          )}
          {me.on && part === "mine" && !me.seat && <Join api={api} onReload={onReload} />}
          {me.on && part !== "mine" && (store ? <>{!me.seat && <Join api={api} onReload={onReload} />}<PlayCheckout me={me} api={api} onReload={onReload} plan={plan} prices={prices} store={store} /></>
            : me.accept ? <>{!me.seat && <Join api={api} onReload={onReload} />}<Checkout me={me} initial={initial} api={api} onReload={onReload} plan={plan} prices={prices} /></> : <p className="notice" role="status">Los pagos no están disponibles ahora. Inténtalo en unos minutos.</p>)}
        </>
      )}
    </div>
  );
}

// Plus with nothing left to charge: one payment, a subscription already cancelled, or days given by the team.
// Juan, 2026-12-28, paid one month and looked for how to cancel it: one payment has nothing to cancel, and it says so.
function Paid({ me }) {
  const { sub, last } = me;
  const stopped = sub?.status === "canceled", paid = last?.status === "approved" && last;
  return (
    <div role="status">
      <h2>{stopped ? "Suscripción cancelada" : "No hay nada que cancelar"}</h2>
      <p>{stopped ? "No hay más cobros programados." : paid ? "Fue un solo pago: no se renueva y no te cobraremos más." : "No hay cobros programados."} Tu Plus sigue hasta que termine lo que ya tienes, y tu avance no se borra.</p>
      <dl className="pp-facts">
        {paid && <div><dt>Pagaste</dt><dd>{cop(paid.amount / 100)} el {longDate(paid.at)}</dd></div>}
        <div><dt>Termina</dt><dd>{longDate(me.until)}</dd></div>
        <div><dt>Próximo cobro</dt><dd>Ninguno</dd></div>
      </dl>
    </div>
  );
}

function Mine({ me, api, onReload }) {
  const { sub } = me;
  const trial = sub.status === "trial", late = sub.status === "past_due", google = sub.method === "PLAY";
  return (
    <div>
      <h2>{trial ? "Estás en tus días gratis" : late ? "No pudimos cobrar tu mes" : sub.plan === "parche" ? "Tu parche tiene Plus" : "Tu suscripción"}</h2>
      {late && google && <p className="notice error" role="alert">Google Play no pudo cobrar. <a href={manageUrl(sub.sku)} target="_blank" rel="noopener noreferrer">Revisa tu forma de pago</a> para seguir con Plus.</p>}
      {late && !google && <p className="notice error" role="alert">El cobro a {sub.label} no pasó. Lo intentamos otra vez el {longDate(sub.next)}. Para usar otra tarjeta, cancela y suscríbete de nuevo.</p>}
      <dl className="pp-facts">
        {sub.next && !(late && google) && <div><dt>{trial ? "Primer cobro" : late ? "Nuevo intento" : "Próximo cobro"}</dt><dd>{longDate(sub.next)}</dd></div>}
        <div><dt>Valor</dt><dd>{cop(sub.amount / 100)} al mes</dd></div>
        <div><dt>Se paga con</dt><dd>{sub.label ?? "Wompi"}</dd></div>
        {!google && <div><dt>Correo de quien paga</dt><dd className="pp-mail">{sub.email}</dd></div>}
      </dl>
      {sub.plan === "parche" && <Seats sub={sub} api={api} onReload={onReload} />}
      {google && !late && <p className="pp-hint"><a href={manageUrl(sub.sku)} target="_blank" rel="noopener noreferrer">Ver la suscripción en Google Play</a></p>}
      <Stop sub={sub} api={api} onReload={onReload} until={me.until} />
    </div>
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
  if (!ask) return <button type="button" className="link pp-stop" onClick={() => setAsk(true)}>Cancelar la suscripción</button>;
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
function Seats({ sub, api, onReload }) {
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
    <div className="pp-parche">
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
    </div>
  );
}

function Seat({ seat, until, api, onReload }) {
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState("");
  const go = async () => { try { await api.leave(); await onReload(); } catch { setError("No pudimos sacarte ahora. Inténtalo en un minuto."); } };
  return (
    <div className="pp-now" role="status"><Icon name="check" size={18} strokeWidth={3.4} />
      <div>Estás en el parche de <b>{seat.owner}</b>.{until ? <> Tienes Plus hasta el <b>{longDate(until)}</b>{seat.live ? " y sigue mientras pague." : ". El parche ya no se renueva."}</> : " Vuelve cuando pase el próximo pago."}
        <br />{ask ? <><button type="button" className="link" onClick={go}>Sí, salir</button> · <button type="button" className="link" onClick={() => setAsk(false)}>Volver</button></> : <button type="button" className="link" onClick={() => setAsk(true)}>Salir del parche</button>}
        {error && <p className="notice error" role="alert">{error}</p>}</div>
    </div>
  );
}

function Join({ api, onReload }) {
  const [code, setCode] = useState(readParcheCode);
  const [open, setOpen] = useState(Boolean(code));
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
  if (!open) return <p className="pp-join"><button type="button" className="link" onClick={() => setOpen(true)}>Tengo el código de un parche</button></p>;
  return (
    <form className="pp-join on" onSubmit={go} noValidate>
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

export const Radios = ({ legend, name, options, value, onChange }) => (
  <fieldset className={`pp-kinds n${options.length}`}>
    <legend>{legend}</legend>
    {options.map(([v, t, d]) => (
      <label key={v} className={value === v ? "pp-kind on" : "pp-kind"}>
        <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
        <span><b>{t}</b>{d && <span>{d}</span>}</span>
      </label>
    ))}
  </fieldset>
);

// What the two stores ask before paying: the calendar or the score.
export function useChoices(start) {
  const cals = useMemo(() => calendars(start), [start]);
  const [cal, setCal] = useState(() => { const mine = Object.keys(EXAM_DATES).find((c) => EXAM_DATES[c] === loadGoal().examDate); return cals.includes(mine) ? mine : cals.includes("A") ? "A" : cals[0]; });
  const [target, setTarget] = useState(() => (RUTA_TARGETS.includes(loadGoal().target) ? loadGoal().target : 300));
  return { cals, cal, setCal, target, setTarget };
}
export const CalRadios = ({ cals, cal, onChange }) => <Radios legend="¿Cuál es tu calendario?" name="pp-cal" value={cal} onChange={onChange} options={cals.map((c) => [c, `Calendario ${c}`, `Examen el ${examDay(c)}`])} />;
export const TargetRadios = ({ target, onChange }) => <Radios legend="¿A cuánto le apuntas?" name="pp-target" value={target} onChange={onChange} options={RUTA_TARGETS.map((t) => [t, String(t), `${WEEKLY[t]} preguntas por semana`])} />;

function Checkout({ me, initial, api, onReload, plan, prices }) {
  const start = useMemo(() => (me.until && new Date(me.until) > new Date() ? new Date(me.until) : new Date()), [me.until]);
  const { cals, cal, setCal, target, setTarget } = useChoices(start);
  const [kind, setKind] = useState("monthly");
  const [email, setEmail] = useState(initial);
  const [ok, setOk] = useState({ terms: false, data: false, adult: false });
  const [noTrial, setNoTrial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const choices = PLANS.filter((p) => p.student && (p.id !== "examen" || cals.length));
  const id = choices.some((p) => p.id === plan) ? plan : "plus";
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
  const title = { plus: trial ? `Prueba Cóndor Plus ${trial} días gratis` : me.until ? "Sigue con Cóndor Plus" : "Suscríbete a Cóndor Plus", examen: "Plus hasta tu examen", ruta: `Ruta ${target}`, parche: "Arma tu parche" }[id];
  const button = trial ? `Empezar ${trial} días gratis` : id === "parche" ? `Pagar el parche · ${price} al mes` : id === "plus" ? (renews ? `Suscribirme · ${price} al mes` : `Pagar un mes · ${price}`) : `Pagar · ${price}`;

  return (
    <form onSubmit={go} noValidate>
      <h2>{title}</h2>
      {id === "plus" && <Radios legend="¿Cómo quieres pagar?" name="pp-kind" value={kind} onChange={pick(setKind)} options={[["monthly", "Cada mes", "Con tarjeta o Nequi. Se cobra solo y lo cancelas cuando quieras."], ["once", "Solo un mes", "Con PSE, Nequi, Bancolombia o tarjeta. No se renueva."]]} />}
      {id === "examen" && <CalRadios cals={cals} cal={cal} onChange={pick(setCal)} />}
      {id === "ruta" && <TargetRadios target={target} onChange={pick(setTarget)} />}
      <dl className="pp-facts">
        <div><dt>Hoy pagas</dt><dd>{quote.was && <><s>{cop(quote.was / 100)}</s> </>}{trial ? cop(0) : price}</dd></div>
        {trial ? <div><dt>Primer cobro</dt><dd>{price} el {longDate(first)}</dd></div>
          : renews ? <div><dt>Siguiente cobro</dt><dd>{price} el {longDate(plusMonth(start))}</dd></div>
            : <div><dt>Plus hasta el</dt><dd>{longDate(until)}</dd></div>}
        {renews && <div><dt>Después</dt><dd>{price} cada mes, hasta que canceles</dd></div>}
        {!renews && id !== "plus" && <div><dt>Sale a</dt><dd>{cop(Math.round(quote.cents / 1e4 / ((until - start) / (30.44 * 864e5))) * 100)} por mes</dd></div>}
        {id === "parche" && <div><dt>A cada uno le toca</dt><dd>{cop(quote.cents / 100 / prices.parche.people)}</dd></div>}
      </dl>
      {trial > 0 && <p className="pp-hint">En los días gratis tienes 3 exámenes abiertos; con el primer pago, los 5 del mes. Si cancelas antes del {longDate(first)}, no pagas nada. No enviamos aviso antes del cobro: guarda la fecha.</p>}
      {(id === "examen" || id === "ruta") && <p className="pp-hint">Un solo pago, con PSE, Nequi, Bancolombia o tarjeta. No se renueva.</p>}
      {id === "ruta" && <GuaranteeOffer from={start} />}
      {id === "parche" && <p className="pp-hint">Paga una persona, con tarjeta o Nequi. Al aprobarse el pago sale aquí el código para los otros tres.</p>}
      <label htmlFor="pp-email">Correo de quien paga</label>
      <input id="pp-email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@ejemplo.com" aria-invalid={error === "Escribe un correo válido." || undefined} />
      <div className="pp-checks">
        {check("adult", "Quien paga es mayor de edad y es dueño de la tarjeta o la cuenta.")}
        {check("terms", <>Acepto el {link(me.accept.terms.link, "reglamento y la política de privacidad de Wompi")}.</>)}
        {check("data", <>Autorizo el {link(me.accept.data.link, "tratamiento de datos personales de Wompi")}.</>)}
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button type="submit" className="primary big" disabled={busy}>{busy ? "Un momento…" : button}</button>
      <p className="pp-hint">Los datos de la tarjeta se escriben en la ventana de Wompi. Cóndor no los ve ni los guarda. <a href="../privacidad#plus" target="_blank" rel="noopener">Cancelaciones y devoluciones</a></p>
    </form>
  );
}
