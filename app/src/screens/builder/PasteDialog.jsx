import { useMemo, useState } from "react";
import { parsePasted } from "../../lib/builder/pasteText.js";
import { Dialog } from "./ui.jsx";

const LETTERS = ["A", "B", "C", "D"];
const EXAMPLE = `1. ¿Cuánto es 2 + 2?
A. 3
*B. 4
C. 5
D. 22
Explicación: 2 + 2 son 4.`;

// Paste one or several questions as text; what was understood shows at once, before adding anything.
export default function PasteDialog({ onClose, onDone }) {
  const [text, setText] = useState("");
  const found = useMemo(() => parsePasted(text), [text]);
  return (
    <Dialog title="Pega tus preguntas" wide onClose={onClose}>
      <div className="qb-paste">
        <label className="qb-field"><span className="label">Texto</span>
          <textarea className="qb-input" autoFocus rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} /></label>
        <div className="qb-found" aria-live="polite">
          <span className="label">{found.length ? `Encontré ${found.length} ${found.length === 1 ? "pregunta" : "preguntas"}` : "Lo que encuentre sale aquí"}</span>
          {!found.length && <p className="caption">Un número empieza cada pregunta. Pon un asterisco antes de la letra correcta, o escribe «Respuesta: B».</p>}
          {found.map((q, i) => (
            <div key={i} className="qb-foundrow">
              <strong>{i + 1}. {(q.stem || q.stimulus).slice(0, 110)}</strong>
              <span className="qb-ans">
                {LETTERS.map((l, k) => <span key={l} className={q.answer === l ? "right" : q.options[k] ? "" : "off"}>{l}</span>)}
                <span className="caption">{!q.options.every(Boolean) ? "Faltan opciones" : q.answer ? "Completa" : "Falta la respuesta"}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="report-actions">
        <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="primary" disabled={!found.length} onClick={() => onDone(found)}>{found.length > 1 ? `Agregar ${found.length} preguntas` : "Agregar pregunta"}</button>
      </div>
    </Dialog>
  );
}
