import { useEffect, useState } from "react";
import Icon from "./Icon.jsx";
import { call } from "../lib/growth/app.js";
import { longDate } from "../lib/pay.js";

// Perfil: deleting one's own account (migration 0063). There are seven days to change one's mind; the worker's hourly job
// does the rest. Google Play asks for it in every app with accounts, and so does Ley 1581.
export default function DeleteAccount({ onPlans, api = call }) {
  const [state, setState] = useState(null); // { asked, on, school }
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { let on = true; Promise.resolve(api("my_account_deletion", { p_what: "state" })).then((s) => on && setState(s), () => {}); return () => { on = false; }; }, [api]);
  if (!state) return null; // the server does not have it yet
  const go = async (what) => {
    setBusy(true); setError("");
    try { setState(await api("my_account_deletion", { p_what: what })); setAsk(false); } catch (e) {
      setError(/cancel_first/.test(e?.message ?? "") ? "plus" : "No pudimos hacerlo ahora. Inténtalo en unos minutos.");
    }
    setBusy(false);
  };
  if (state.asked) return (
    <div className="sp-delete" role="status">
      <strong>{state.school ? "Pediste eliminar tu cuenta" : `Tu cuenta se elimina el ${longDate(state.on)}`}</strong>
      <p>{state.school ? "Como estás en un curso, la revisa una persona de Cóndor con tu colegio." : "Hasta ese día puedes seguir practicando, o cambiar de opinión."}</p>
      <button type="button" className="secondary" disabled={busy} onClick={() => go("undo")}>Conservar mi cuenta</button>
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
  );
  if (!ask) return <button type="button" className="quick-row" onClick={() => setAsk(true)}><Icon name="user" /><span>Eliminar mi cuenta</span><Icon name="right" /></button>;
  return (
    <div className="sp-delete" role="group" aria-label="Eliminar mi cuenta">
      <strong>¿Eliminar tu cuenta?</strong>
      <p>Se borran tu perfil, tus respuestas, tus puntajes y tu álbum. Tienes 7 días para arrepentirte; después no se puede recuperar. <a href="../eliminar-cuenta" target="_blank" rel="noopener">Qué se conserva</a></p>
      {error === "plus" ? <p className="notice error" role="alert">Primero cancela tu suscripción, para que no te sigan cobrando. <button type="button" className="link" onClick={onPlans}>Ir a Planes</button></p>
        : error && <p className="notice error" role="alert">{error}</p>}
      <div className="pp-row">
        <button type="button" className="secondary" disabled={busy} onClick={() => go("ask")}>{busy ? "Un momento…" : "Sí, eliminar"}</button>
        <button type="button" className="primary" disabled={busy} onClick={() => { setAsk(false); setError(""); }}>Volver</button>
      </div>
    </div>
  );
}
