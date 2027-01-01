import { useMemo, useState } from "react";
import ScreenHead from "../components/ScreenHead.jsx";
import Empty from "../components/Empty.jsx";
import { loadHistory } from "../lib/local.js";
import { areaColor, fmtInt, fmtPct } from "../lib/brand.js";

const MODE = { practice: "Práctica", timed: "Cronometrado" };

// Share of one area that was right (only meaningful when the attempt has a key).
const areaShare = (a) => (a.answered ? (a.correct / a.answered) * 100 : 0);
const monthOf = (at) => new Date(at).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
const mainArea = (r) => [...(r.perArea ?? [])].sort((a, b) => b.answered - a.answered)[0]?.name;

// Mis simulacros: finished attempts with their score and date, stored in this browser, by month.
// `embedded` drops the screen header (Progreso › Historial shows it under its own tabs).
export default function History({ onBack, onNew, onOpen, embedded = false }) {
  const rows = useMemo(() => loadHistory(), []);
  const [mode, setMode] = useState("all");
  const [area, setArea] = useState("");
  const areas = [...new Set(rows.map(mainArea).filter(Boolean))];
  const shown = rows.filter((r) => (mode === "all" || r.mode === mode) && (!area || mainArea(r) === area));
  const months = [...new Set(shown.map((r) => monthOf(r.at)))];
  const count = (id) => (id === "all" ? rows.length : rows.filter((r) => r.mode === id).length);
  return (
    <section className="history">
      {!embedded && <ScreenHead title="Mis simulacros" tone="lila" mark="↺" onBack={onBack} />}
      {rows.length === 0 ? (
        <Empty title="Aún no tienes simulacros" action="Nuevo simulacro" onAction={onNew}>Empieza uno y aquí verás cada intento, con su puntaje y sus respuestas.</Empty>
      ) : (
        <>
          {rows.length > 3 && (
            <div className="sub-bar">
              <div className="segmented small" role="radiogroup" aria-label="Tipo de intento">
                {[["all", "Todos"], ["practice", "Prácticas"], ["timed", "Con tiempo"]].map(([id, l]) => (
                  <button key={id} type="button" role="radio" aria-checked={mode === id} className={mode === id ? "seg active" : "seg"} onClick={() => setMode(id)}>{l} <span className="seg-n">{count(id)}</span></button>
                ))}
              </div>
              {areas.length > 1 && (
                <div className="chips-row" role="group" aria-label="Área">
                  {areas.map((a) => <button key={a} type="button" aria-pressed={area === a} className={area === a ? "chip on" : "chip"} onClick={() => setArea(area === a ? "" : a)}><span className="dot" style={{ background: areaColor(a) }} /> {a}</button>)}
                </div>
              )}
            </div>
          )}
          {shown.length === 0 && <Empty small title="Nada con estos filtros" action="Ver todos" onAction={() => { setMode("all"); setArea(""); }} />}
          {months.map((m) => (
            <div key={m} className="history-month">
              <h2>{m} <span>{shown.filter((r) => monthOf(r.at) === m).length}</span></h2>
              <ul className="history-list">
                {shown.filter((r) => monthOf(r.at) === m).map((r) => <Row key={r.id} r={r} onOpen={onOpen} />)}
              </ul>
            </div>
          ))}
        </>
      )}
      <span className="caption">Guardado en este navegador. Clave preliminar, no oficial.</span>
    </section>
  );
}

function Row({ r, onOpen }) {
  return (
    <li>
      <button type="button" className="card history-item" style={{ "--c": areaColor(mainArea(r)) }} onClick={() => onOpen(r)} disabled={!r.snapshot} aria-label={`Ver resultados: ${r.title}`}>
        <div className="history-main">
          <div className="history-top">
            <strong>{r.title}</strong>
            <span className="chip-mode">{MODE[r.mode] ?? r.mode}</span>
          </div>
          <span className="caption">
            {new Date(r.at).toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(" de ", " ")}
            {r.xp ? ` · +${fmtInt(r.xp)} XP` : ""}
          </span>
          {r.perArea?.length > 0 && (
            <div className="area-segments" aria-label="Puntaje por área">
              {r.perArea.map((a) => (
                <span key={a.name} className={a.answered ? "seg-track" : "seg-track empty"} title={a.answered ? `${a.name}: ${a.correct ?? 0} de ${a.answered}` : `${a.name}: sin respuestas`}>
                  <span style={{ width: `${r.keyed ? areaShare(a) : (a.answered / a.total) * 100}%`, background: areaColor(a.name) }} />
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="history-score">
          <strong className="score-pct">{r.keyed ? fmtPct(r.percent) : fmtInt(r.answered)}</strong>
          <span className="caption">{r.keyed ? `${fmtInt(r.correct)} de ${fmtInt(r.outOf ?? r.answered)} correctas` : "respondidas, sin clave"}</span>
        </div>
      </button>
    </li>
  );
}
