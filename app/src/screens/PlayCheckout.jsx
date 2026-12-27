import { useEffect, useMemo, useRef, useState } from "react";
import { GuaranteeOffer } from "../components/Guarantee.jsx";
import { track } from "../lib/growth/events.js";
import { longDate, payError, plusDays, plusMonth } from "../lib/pay.js";
import { SUBSCRIPTIONS, skuOf } from "../lib/playProducts.js";
import { calendars, cop, quoteOf } from "../lib/plans.js";
import { CalRadios, TargetRadios, useChoices } from "./PlusPay.jsx";

// Paying inside the Android app. Google asks for the card and shows its own receipt, so here there is only what is being
// bought: no email and no boxes. The price is the one Google gives for the product, never one written by us.
export default function PlayCheckout({ me, api, onReload, plan, prices, store }) {
  const start = useMemo(() => (me.until && new Date(me.until) > new Date() ? new Date(me.until) : new Date()), [me.until]);
  const { cals, cal, setCal, target, setTarget } = useChoices(start);
  const id = plan === "examen" && !calendars(start).length ? "plus" : plan;
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 20000); return () => clearInterval(t); }, []); // a deal can start or end meanwhile
  const quote = quoteOf(id, { cal, from: start, at: new Date() }, prices);
  const sku = skuOf(id, quote.cents);
  const [shop, setShop] = useState({});
  const seen = shop[sku]; // undefined: asking · { error } · { value, currency, trial }
  const [round, again] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const ready = useRef(null); // what the server already agreed to sell, for a second tap

  useEffect(() => {
    let on = true;
    store.details(sku).then((d) => on && setShop((s) => ({ ...s, [sku]: d ?? { error: "play_closed" } })), (e) => on && setShop((s) => ({ ...s, [sku]: { error: e?.message ?? "play_closed" } })));
    return () => { on = false; };
  }, [store, sku, round]);

  const renews = SUBSCRIPTIONS.includes(id);
  const money = (n) => (seen?.currency === "COP" ? cop(n) : new Intl.NumberFormat("es-CO", { style: "currency", currency: seen.currency }).format(n));
  const price = seen?.value ? money(seen.value) : null;
  const trial = id === "plus" ? seen?.trial ?? 0 : 0;
  const until = quote.until ?? (quote.days ? plusDays(quote.days, start) : null);
  const pick = (set) => (v) => { set(v); setError(""); setNote(""); ready.current = null; };

  const buy = async () => {
    setError(""); setNote(""); setBusy(true);
    track("plus:checkout", { plan: id, kind: renews ? "monthly" : "once", trial: trial ? 1 : 0, store: "play" });
    try {
      if (ready.current?.sku !== sku) ready.current = await api.playBuy({ plan: id, amount: quote.cents, ...(id === "examen" && { cal }), ...(id === "ruta" && { target }) });
      const got = await store.open(ready.current);
      if (got) {
        ready.current = null;
        let r = { status: "unread" };
        for (let i = 0; i < 3 && r.status === "unread"; i++) r = await api.playDone({ sku, token: got.token }).catch(() => ({ status: "unread" }));
        await got.close(!["refused", "declined"].includes(r.status));
        track("plus:subscribe", { plan: id, status: r.status, store: "play" });
        if (["refused", "declined"].includes(r.status)) throw new Error("play_refused");
        if (r.status !== "unread" && r.status !== "pending") store.remember(got.token);
        else setNote(r.status === "pending" ? "Google Play está esperando tu pago. Plus se activa solo cuando lo confirme." : "Tu compra quedó en Google Play. Estamos confirmándola: vuelve a abrir Planes en un minuto.");
        await onReload();
      }
    } catch (e) { if (e?.message !== "play_again") ready.current = null; setError(payError(e)); }
    setBusy(false);
  };

  const title = { plus: trial ? `Prueba Cóndor Plus ${trial} días gratis` : me.until ? "Sigue con Cóndor Plus" : "Suscríbete a Cóndor Plus", examen: "Plus hasta tu examen", ruta: `Ruta ${target}`, parche: "Arma tu parche" }[id];
  return (
    <div className="pp-play">
      <h2>{title}</h2>
      {id === "examen" && <CalRadios cals={cals} cal={cal} onChange={pick(setCal)} />}
      {id === "ruta" && <TargetRadios target={target} onChange={pick(setTarget)} />}
      {seen?.error ? (
        <><p className="notice error" role="alert">{payError(new Error(seen.error))}</p>
          <button type="button" className="secondary" onClick={() => { setShop({}); again((x) => x + 1); }}>Intentar otra vez</button></>
      ) : (
        <>
          <dl className="pp-facts" aria-busy={!price}>
            <div><dt>Hoy pagas</dt><dd>{!price ? "…" : <>{quote.was && seen.currency === "COP" && <><s>{cop(quote.was / 100)}</s> </>}{trial ? money(0) : price}</>}</dd></div>
            {trial > 0 && <div><dt>Primer cobro</dt><dd>{price} el {longDate(plusDays(trial))}</dd></div>}
            {renews && !trial && <div><dt>Siguiente cobro</dt><dd>{price ? `${price} el ${longDate(plusMonth(new Date()))}` : "…"}</dd></div>}
            {renews ? <div><dt>Después</dt><dd>{price ? `${price} cada mes, hasta que canceles` : "…"}</dd></div> : <div><dt>Plus hasta el</dt><dd>{longDate(until)}</dd></div>}
          </dl>
          {trial > 0 && <p className="pp-hint">En los días gratis tienes 3 exámenes abiertos; con el primer pago, los 5 del mes. Si cancelas antes, no pagas nada.</p>}
          {renews && me.until && <p className="pp-hint">Ya tienes Plus hasta el {longDate(me.until)}: esos días se suman, no se pierden.</p>}
          {!renews && <p className="pp-hint">Un solo pago. No se renueva.</p>}
          {id === "ruta" && <GuaranteeOffer from={start} />}
          {id === "parche" && <p className="pp-hint">Paga una persona. Al aprobarse el pago sale aquí el código para los otros tres.</p>}
          {note && <p className="notice" role="status">{note}</p>}
          {error && <p className="notice error" role="alert">{error}</p>}
          <button type="button" className="primary big" disabled={busy || !price} onClick={buy}>{busy ? "Un momento…" : !price ? "Consultando el precio…" : trial ? `Empezar ${trial} días gratis` : renews ? `Suscribirme · ${price} al mes` : `Pagar · ${price}`}</button>
          <p className="pp-hint">Pagas con Google Play. Si eres menor de edad, pídele permiso a quien maneja la cuenta. <a href="../privacidad#plus" target="_blank" rel="noopener">Cancelaciones y devoluciones</a></p>
        </>
      )}
    </div>
  );
}
