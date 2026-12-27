import { useState } from "react";
import { Dialog } from "./ui.jsx";

// "BCAD…" in order from the first question, or "1. B  2. D": the answers of every question at once.
export function readAnswers(text, count) {
  const out = {};
  const numbered = [...text.matchAll(/(\d{1,3})\s*[.):=-]?\s*([a-d])(?![a-záéíóúñ])/gi)];
  if (numbered.length) { for (const [, n, l] of numbered) if (n >= 1 && n <= count) out[n - 1] = l.toUpperCase(); return out; }
  [...text.toUpperCase().replace(/[^A-D_-]/g, "")].slice(0, count).forEach((l, i) => { if (/[A-D]/.test(l)) out[i] = l; });
  return out;
}

export default function KeyDialog({ answers, onClose, onDone }) {
  const [text, setText] = useState("");
  const got = readAnswers(text, answers.length);
  const n = Object.keys(got).length;
  return (
    <Dialog title="Pon todas las respuestas" onClose={onClose}>
      <form className="qb-keyform" onSubmit={(e) => { e.preventDefault(); if (n) onDone(got); }}>
        <label className="qb-field"><span className="label">Las letras, en orden</span>
          <input className="qb-input qb-keyin" autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder="BCADB" /></label>
        <p className="caption">También puedes pegar una clave: 1. B, 2. D… Un guion deja la pregunta como está.</p>
        <ol className="qb-keys" aria-label="Respuestas">
          {answers.map((a, i) => <li key={i} className={got[i] ? "new" : a ? "" : "off"}><span>{i + 1}</span><b>{got[i] ?? (a || "?")}</b></li>)}
        </ol>
        <div className="report-actions">
          <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="primary" disabled={!n}>{n === 1 ? "Poner 1 respuesta" : `Poner ${n || ""} respuestas`.replace("  ", " ")}</button>
        </div>
      </form>
    </Dialog>
  );
}
