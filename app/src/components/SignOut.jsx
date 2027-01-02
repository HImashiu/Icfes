import { useState } from "react";
import Popup from "./Popup.jsx";

// «¿Cerrar sesión?»: its own screen on a phone, a window on a computer. A tap by mistake should not take anyone out.
export default function SignOut({ email, onSignOut, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const out = async () => {
    setBusy(true); setError(false);
    try { await onSignOut(); } catch { setError(true); setBusy(false); }
  };
  return (
    <Popup title="¿Cerrar sesión?" onClose={onClose}>
      <p>Todo queda guardado en {email ? <b>{email}</b> : "tu cuenta"}. Cuando quieras, entras otra vez con esa cuenta.</p>
      {error && <p className="notice error" role="alert">No pudimos cerrar la sesión. Revisa tu internet e inténtalo otra vez.</p>}
      <button type="button" className="primary big so-go" disabled={busy} onClick={out}>{busy ? "Un momento…" : "Cerrar sesión"}</button>
    </Popup>
  );
}
