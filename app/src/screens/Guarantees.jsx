import { useCallback, useEffect, useState } from "react";
import { adminDeletions, adminGuaranteeDecide, adminGuarantees } from "../lib/usage.js";
import { cop } from "../lib/plans.js";
import { longDate } from "../lib/pay.js";

// #admin/garantias: who asked for the guarantee of Ruta 300+, what the server found, and the answer. The app already
// checked the weeks and the simulacros; what a person checks is the ICFES report.
const STATE = { pending: "Por revisar", approved: "Aprobada", denied: "Negada", paid: "Dinero devuelto" };

export default function Guarantees({ load = adminGuarantees, decide = adminGuaranteeDecide }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState({});
  const [busy, setBusy] = useState("");
  const read = useCallback(async () => { try { setRows(await load()); } catch (e) { setRows([]); setError(/admin_guarantees/.test(e.message) ? "Falta la actualización 0061 de la base de datos." : e.message); } }, [load]);
  useEffect(() => { read(); }, [read]);
  const act = async (g, what) => {
    setBusy(g.id); setError("");
    try { await decide(g.id, what, note[g.id] ?? null); await read(); } catch (e) { setError(e.message === "needs_note" ? "Para negarla, escribe por qué: la persona lo va a leer." : e.message); }
    setBusy("");
  };
  if (!rows) return <p className="caption">Cargando…</p>;
  return (
    <div className="fd-body">
      {error && <p className="notice error" role="alert">{error}</p>}
      {!rows.length && !error && <section className="card fd-card"><h2>Garantías de la Ruta 300+</h2><p>Nadie la ha pedido.</p></section>}
      {rows.map((g) => (
        <section key={g.id} className="card fd-card">
          <div className="fd-card-head"><h2>{g.name ?? "Cuenta borrada"} · {g.score} puntos</h2><b>{STATE[g.status]}{g.env === "test" ? " · prueba" : ""}</b></div>
          <p>Quiere <b>{g.choice === "refund" ? `que le devuelvas ${cop(g.amount / 100)}` : "6 meses más de Plus"}</b>. Pidió el {longDate(g.at)} · {g.email} · pago {g.reference}.</p>
          <p className="caption">En la app: {(g.evidence?.weeks ?? []).filter((n) => n >= 120).length} semanas completas, simulacros de {(g.evidence?.scores ?? []).join(", ")}. {(g.evidence?.runs ?? []).map((r) => `${r.slug}: ${r.answered} respuestas en ${r.minutes} min`).join(" · ")}</p>
          {g.note && <p>Nota: {g.note}</p>}
          {g.status === "pending" && (
            <>
              <p>Antes de aprobar, pide por correo el reporte del ICFES y revisa el nombre, la fecha y el puntaje.</p>
              <label htmlFor={`n-${g.id}`}>Nota (la ve si la niegas)</label>
              <input id={`n-${g.id}`} value={note[g.id] ?? ""} maxLength={400} onChange={(e) => setNote({ ...note, [g.id]: e.target.value })} />
              <div className="pp-row"><button type="button" className="primary" disabled={busy === g.id} onClick={() => act(g, "approve")}>Aprobar</button><button type="button" className="secondary" disabled={busy === g.id} onClick={() => act(g, "deny")}>Negar</button></div>
            </>
          )}
          {g.status === "approved" && g.choice === "refund" && <div className="pp-row"><button type="button" className="primary" disabled={busy === g.id} onClick={() => act(g, "paid")}>Ya envié el dinero</button></div>}
        </section>
      ))}
    </div>
  );
}

// Accounts to delete by hand: their answers are also a school's, so somebody talks to the school first. The rest are
// deleted on their own after seven days.
export function Deletions({ load = adminDeletions }) {
  const [rows, setRows] = useState([]);
  useEffect(() => { let on = true; load().then((r) => on && setRows(r), () => {}); return () => { on = false; }; }, [load]);
  if (!rows.length) return null;
  return (
    <section className="card fd-card">
      <h2>Quieren eliminar su cuenta</h2>
      <p>Están en un curso o son docentes: habla con el colegio y respóndeles en máximo 15 días hábiles.</p>
      <ul>{rows.map((r) => <li key={r.email}>{r.name} · {r.email} · {r.role === "student" ? "estudiante" : "docente"} · pidió el {longDate(r.at)}</li>)}</ul>
    </section>
  );
}
