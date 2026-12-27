import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "../components/Icon.jsx";
import { track } from "../lib/growth/events.js";
import { cop } from "../lib/plans.js";
import { longDate, payApi, payError, plusDays, plusMonth } from "../lib/pay.js";
import { EMAIL_RE } from "../lib/publicFeedback.js";

// Paying for Cóndor Plus inside Planes: the first time (free days or the first month), what is being paid, and how to
// stop. The screen only shows what the server says; a payment is never taken as done because Wompi's window closed.
export default function PlusPay({ me, email: initial = "", onReload, onPlus = null, api = payApi }) {
  const { sub, last } = me;
  const live = sub && sub.status !== "canceled";
  const starting = sub?.status === "pending" || (me.waiting && !live);

  // Waiting for the bank: asks again every few seconds, for two minutes.
  const tries = useRef(0);
  useEffect(() => {
    if (!starting || tries.current >= 24) return undefined;
    const t = setTimeout(() => { tries.current += 1; onReload(); }, 5000);
    return () => clearTimeout(t);
  }, [starting, me, onReload]);

  const had = useRef(me.until);
  useEffect(() => { if (me.until && !had.current) onPlus?.(); had.current = me.until; }, [me.until, onPlus]);

  return (
    <div className="card pp" id="pagar-plus">
      {me.test && <p className="pp-test">Modo de pruebas de Wompi: aquí no se mueve dinero de verdad. Solo lo ve el equipo de Cóndor.</p>}
      {starting ? (
        <div role="status"><h2>Confirmando tu pago</h2><p>El banco puede tardar unos minutos. Puedes seguir practicando: apenas se apruebe, Plus se activa solo.</p>
          <button type="button" className="secondary" onClick={onReload}>Revisar ahora</button>{sub?.status === "pending" && <Stop sub={sub} api={api} onReload={onReload} until={me.until} />}</div>
      ) : live ? <Mine me={me} api={api} onReload={onReload} /> : (
        <>
          {me.until && <p className="pp-now" role="status"><Icon name="check" size={18} strokeWidth={3.4} /> <span>Tienes Cóndor Plus hasta el <b>{longDate(me.until)}</b>. No hay más cobros programados.</span></p>}
          {last && ["declined", "error"].includes(last.status) && last.detail !== "sin_pago" && Date.now() - new Date(last.at) < 2 * 864e5 && (
            <p className="notice error" role="alert">Tu último pago no pasó{last.status === "declined" ? ": el banco lo rechazó" : ""}. No se cobró nada. Puedes intentarlo con otra tarjeta o cuenta.</p>
          )}
          {me.on && (me.accept ? <Checkout me={me} initial={initial} api={api} onReload={onReload} /> : <p className="notice" role="status">Los pagos no están disponibles ahora. Inténtalo en unos minutos.</p>)}
        </>
      )}
    </div>
  );
}

function Mine({ me, api, onReload }) {
  const { sub } = me;
  const trial = sub.status === "trial", late = sub.status === "past_due";
  return (
    <div>
      <h2>{trial ? "Estás en tus días gratis" : late ? "No pudimos cobrar tu mes" : "Tienes Cóndor Plus"}</h2>
      {late && <p className="notice error" role="alert">El cobro a {sub.label} no pasó. Lo intentamos otra vez el {longDate(sub.next)}. Para usar otra tarjeta, cancela y suscríbete de nuevo.</p>}
      <dl className="pp-facts">
        <div><dt>{trial ? "Primer cobro" : late ? "Nuevo intento" : "Próximo cobro"}</dt><dd>{longDate(sub.next)}</dd></div>
        <div><dt>Valor</dt><dd>{cop(sub.amount / 100)} al mes</dd></div>
        <div><dt>Se paga con</dt><dd>{sub.label ?? "Wompi"}</dd></div>
        <div><dt>Correo de quien paga</dt><dd className="pp-mail">{sub.email}</dd></div>
      </dl>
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
      <p>{sub.status === "trial" ? "No te cobraremos nada." : "No habrá más cobros."}{until ? ` Sigues con Plus hasta el ${longDate(until)}.` : ""} Tu avance no se borra.</p>
      <div className="pp-row">
        <button type="button" className="primary" disabled={busy} onClick={stop}>{busy ? "Cancelando…" : "Sí, cancelar"}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setAsk(false)}>Volver</button>
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
  );
}

function Checkout({ me, initial, api, onReload }) {
  const [kind, setKind] = useState("monthly");
  const [email, setEmail] = useState(initial);
  const [ok, setOk] = useState({ terms: false, data: false, adult: false });
  const [noTrial, setNoTrial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const price = cop(me.amount / 100);
  const trial = kind === "monthly" && !noTrial ? me.trial : 0;
  const start = me.until && new Date(me.until) > new Date() ? new Date(me.until) : new Date();
  const first = trial ? plusDays(trial, start) : null;

  const body = useCallback(() => ({
    email: email.trim(), amount: me.amount,
    accept: { terms: me.accept.terms.token, terms_link: me.accept.terms.link, data: me.accept.data.token, data_link: me.accept.data.link, adult: ok.adult },
  }), [email, me, ok.adult]);
  const fail = (e) => { setBusy(false); setError(payError(e)); if (e?.message === "trial_used") setNoTrial(true); };

  const go = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError("Escribe un correo válido.");
    if (!ok.terms || !ok.data || !ok.adult) return setError("Marca las tres casillas para seguir.");
    setError(""); setBusy(true);
    track("plus:checkout", { kind, trial: trial ? 1 : 0 });
    try {
      if (kind === "once") return api.go((await api.month(body())).url);
      await api.askMethod(me.key, async (method) => {
        setBusy(true);
        try {
          const r = await api.subscribe({ ...body(), ...method, trial: trial > 0 });
          track("plus:subscribe", { status: r.status });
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

  return (
    <form onSubmit={go} noValidate>
      <h2>{trial ? `Prueba Cóndor Plus ${trial} días gratis` : me.until ? "Sigue con Cóndor Plus" : "Suscríbete a Cóndor Plus"}</h2>
      <fieldset className="pp-kinds">
        <legend>¿Cómo quieres pagar?</legend>
        {[["monthly", "Cada mes", "Con tarjeta o Nequi. Se cobra solo y lo cancelas cuando quieras."], ["once", "Solo un mes", "Con PSE, Nequi, Bancolombia o tarjeta. No se renueva."]].map(([v, t, d]) => (
          <label key={v} className={kind === v ? "pp-kind on" : "pp-kind"}>
            <input type="radio" name="pp-kind" value={v} checked={kind === v} onChange={() => { setKind(v); setError(""); }} />
            <span><b>{t}</b><span>{d}</span></span>
          </label>
        ))}
      </fieldset>
      <dl className="pp-facts">
        <div><dt>Hoy pagas</dt><dd>{trial ? cop(0) : price}</dd></div>
        {trial ? <div><dt>Primer cobro</dt><dd>{price} el {longDate(first)}</dd></div>
          : kind === "monthly" ? <div><dt>Siguiente cobro</dt><dd>{price} el {longDate(plusMonth(start))}</dd></div>
            : <div><dt>Plus hasta el</dt><dd>{longDate(plusMonth(start))}</dd></div>}
        {kind === "monthly" && <div><dt>Después</dt><dd>{price} cada mes, hasta que canceles</dd></div>}
      </dl>
      {trial > 0 && <p className="pp-hint">Si cancelas antes del {longDate(first)}, no pagas nada. No enviamos aviso antes del cobro: guarda la fecha.</p>}
      <label htmlFor="pp-email">Correo de quien paga</label>
      <input id="pp-email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@ejemplo.com" aria-invalid={error === "Escribe un correo válido." || undefined} />
      <div className="pp-checks">
        {check("adult", "Quien paga es mayor de edad y es dueño de la tarjeta o la cuenta.")}
        {check("terms", <>Acepto el {link(me.accept.terms.link, "reglamento y la política de privacidad de Wompi")}.</>)}
        {check("data", <>Autorizo el {link(me.accept.data.link, "tratamiento de datos personales de Wompi")}.</>)}
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button type="submit" className="primary big" disabled={busy}>{busy ? "Un momento…" : trial ? `Empezar ${trial} días gratis` : kind === "once" ? `Pagar un mes · ${price}` : `Suscribirme · ${price} al mes`}</button>
      <p className="pp-hint">Los datos de la tarjeta se escriben en la ventana de Wompi. Cóndor no los ve ni los guarda. <a href="../privacidad#plus" target="_blank" rel="noopener">Cancelaciones y devoluciones</a></p>
    </form>
  );
}
