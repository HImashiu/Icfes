import { useState } from "react";
import Icon from "../../components/Icon.jsx";
import { Dialog } from "./ui.jsx";

// While the document is read: which page it is on, and a way out.
export function ReadingDialog({ state, onStop }) {
  const pct = state.of ? Math.round(((state.at || 0.3) / state.of) * 100) : 5;
  return (
    <Dialog title="Leyendo tu documento" onClose={onStop}>
      <div className="qi-bar" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><span style={{ width: `${pct}%` }} /></div>
      <p role="status">{state.at ? <>Página <b>{state.at}</b> de {state.of}{state.scan ? ": es una imagen, la leo con OCR (unos segundos)" : ""}</> : "Abriendo las páginas…"}</p>
      <p className="caption">Separo las preguntas, recorto sus gráficas y conservo negritas, cursivas y tablas. El archivo no sale de este dispositivo.</p>
      <div className="report-actions"><button type="button" className="secondary" onClick={onStop}>Cancelar</button></div>
    </Dialog>
  );
}

// A long scan: OCR takes seconds a page, so the teacher says which ones.
export function PagesDialog({ value, onRead, onClose }) {
  const [from, setFrom] = useState(String(value.from));
  const [to, setTo] = useState(String(value.to));
  const a = Number(from);
  const b = Number(to);
  const ok = a >= 1 && b >= a && b <= value.count;
  return (
    <Dialog title="¿Qué páginas leo?" onClose={onClose}>
      <p>Tu documento es escaneado y tiene {value.count} páginas. Leer cada una toma unos segundos.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (ok) onRead([a, b]); }}>
        <div className="qi-pages">
          <label>Desde la página <input type="number" inputMode="numeric" min={1} max={value.count} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>hasta la <input type="number" inputMode="numeric" min={1} max={value.count} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <div className="report-actions">
          <button type="button" className="secondary" onClick={onClose}>Ahora no</button>
          <button type="submit" className="primary" disabled={!ok}>{ok ? `Leer ${b - a + 1} ${a === b ? "página" : "páginas"}` : "Leer"}</button>
        </div>
      </form>
    </Dialog>
  );
}

const plain = (s) => s.replace(/\[\[figura:[^\]]+\]\]/g, " ").replace(/<\/(td|p|li|div)>/g, " ").replace(/<[^>]+>/g, "").replace(/\*\*/g, "").replace(/&#42;/g, "*").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// What was found, one row per question, before it goes to the list. Tapping a row leaves that question out.
export function ImportDialog({ value, onChange, onAdd, onClose }) {
  const { questions, key, off, scan } = value;
  if (!questions.length) {
    return (
      <Dialog title="No encontré preguntas" onClose={onClose}>
        <p>Busco preguntas numeradas («1.» o «Pregunta 1») con opciones A, B, C y D.</p>
        <p className="caption">Puedes hacerlo a mano: arrastra un recuadro sobre la página y elige «Pregunta completa», o recorta una imagen.</p>
        <div className="report-actions"><button type="button" className="primary" onClick={onClose}>Seguir con la página</button></div>
      </Dialog>
    );
  }
  const n = questions.length - off.size;
  const pics = questions.reduce((s, q) => s + q.pictures.length + q.optionPictures.filter(Boolean).length, 0) + [...new Set(questions.map((q) => q.group).filter(Boolean))].reduce((s, g) => s + g.pictures.length, 0);
  const keys = questions.filter((q) => key[q.number]).length;
  const flip = (num) => { const next = new Set(off); if (!next.delete(num)) next.add(num); onChange({ ...value, off: next }); };
  return (
    <Dialog wide title={`Encontré ${count(questions.length, "pregunta", "preguntas")}`} onClose={onClose}>
      <p className="qi-sum">{pics > 0 && <span>{count(pics, "gráfica recortada", "gráficas recortadas")}</span>}<span>{keys ? `${count(keys, "respuesta", "respuestas")} de la clave` : "Sin clave: marcas tú las respuestas"}</span></p>
      <ul className="qi-list" tabIndex={0} aria-label="Preguntas encontradas">
        {questions.map((q) => {
          const on = !off.has(q.number);
          const img = q.pictures[0]?.url ?? q.group?.pictures[0]?.url ?? q.optionPictures.find(Boolean)?.url;
          const lost = q.options.filter((o, i) => !o && !q.optionPictures[i]).length;
          return (
            <li key={q.number}>
              <button type="button" role="checkbox" aria-checked={on} aria-label={`Pregunta ${q.number}`} className={on ? "qi-row on" : "qi-row"} onClick={() => flip(q.number)}>
                <span className="qi-tick" aria-hidden="true">{on && <Icon name="check" size={16} strokeWidth={3.4} />}</span>
                <b className="qi-n">{q.number}</b>
                <span className="qi-text">{plain(q.stem || q.stimulus) || "Solo imagen"}
                  <span className="qi-tags">
                    {q.group && <i>Texto compartido</i>}
                    {lost > 0 && <i className="bad">{lost === 4 ? "Sin opciones" : count(lost, "opción por completar", "opciones por completar")}</i>}
                    {key[q.number] && <i className="ok">Respuesta {key[q.number]}</i>}
                  </span>
                </span>
                {img && <img src={img} alt="" />}
              </button>
            </li>
          );
        })}
      </ul>
      {scan && <p className="caption">Leí páginas escaneadas: el OCR se equivoca a veces y no ve negritas ni cursivas. Compara cada pregunta con la página.</p>}
      <div className="report-actions">
        <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="primary" disabled={!n} onClick={onAdd}>Agregar {count(n, "pregunta", "preguntas")}</button>
      </div>
    </Dialog>
  );
}
