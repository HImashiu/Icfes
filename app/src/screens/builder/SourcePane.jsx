import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cropCanvas, linesInBox } from "../../lib/builder/pdfSource.js";
import { richLine } from "../../lib/builder/readQuestions.js";
import { readPage } from "../../lib/builder/importDoc.js";
import { FileButton, Toggle } from "./ui.jsx";

// Left pane: the teacher's PDF or photos, one page at a time. Dragging on the page draws a box; the box's menu
// turns it into an image (a figure, an option) or reads its text into the form, like the admin editor's crop bar.
export default function SourcePane({ doc, page, setPage, anchor, recent, onOpenFiles, onOpenRecent, onForget, onDetect, targets, activeName, onImage, onText, busy, setBusy, notify, pendingTarget, onHide, places = [], place, onPlace, onBox, askAnswer = null }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const [zoom, setZoom] = useState("fit");
  const [size, setSize] = useState(null);
  const [box, setBox] = useState(null);
  const [drawing, setDrawing] = useState(null);
  const [width, setWidth] = useState(600);
  const [drag, setDrag] = useState(false);
  const bars = useRef(null);
  const placesRow = useRef(null);
  useEffect(() => {
    const row = placesRow.current;
    const on = row?.querySelector(".on");
    if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 60;
  }, [place]);
  const [sent, setSent] = useState(null); // the box being read
  // Quick by default: each box goes to the marked place. «Elegir cada vez» opens the menu with everything it can do.
  const [ask, setAsk] = useState(() => { try { return localStorage.getItem("condor-qb-ask") === "1"; } catch { return false; } });
  const changeAsk = (v) => { setAsk(v); setBox(null); try { localStorage.setItem("condor-qb-ask", v ? "1" : "0"); } catch { /* only for this visit */ } };

  useLayoutEffect(() => {
    const node = wrap.current;
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => setWidth(node.clientWidth - 24));
    ro.observe(node);
    setWidth(node.clientWidth - 24);
    return () => ro.disconnect();
  }, [doc]);

  useEffect(() => {
    if (!doc) return undefined;
    let alive = true;
    const p = doc.page(page);
    setBox(null);
    p.size().then((s) => { if (alive) setSize(s); });
    return () => { alive = false; };
  }, [doc, page]);

  // A scan or a photo is read while the person looks at it, so the first box is ready sooner.
  useEffect(() => {
    if (!doc || ask) return undefined;
    const t = setTimeout(() => { readPage(doc, page).catch(() => {}); }, 900);
    return () => clearTimeout(t);
  }, [doc, page, ask]);

  const scale = size ? (zoom === "fit" ? Math.max(0.2, width / size.width) : zoom) : 1;
  useEffect(() => {
    if (!doc || !size || !canvas.current) return undefined;
    // Drawn apart and shown when whole: two pages drawn at once on the same canvas mix, or come out upside down.
    let stale = false;
    doc.page(page).render(document.createElement("canvas"), scale * (window.devicePixelRatio || 1)).then((c) => {
      const to = canvas.current;
      if (stale || !to) return;
      to.width = c.width;
      to.height = c.height;
      to.getContext("2d")?.drawImage(c, 0, 0);
    }).catch(() => {});
    return () => { stale = true; };
  }, [doc, page, size, scale]);

  // The question being edited came from this document: its page opens and its box is outlined.
  useEffect(() => {
    if (anchor?.page && doc && anchor.page <= doc.count) setPage(anchor.page);
  }, [anchor?.page, anchor?.box?.y, doc]); // eslint-disable-line react-hooks/exhaustive-deps

  const frac = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  // One finger draws; two move the page. Near an edge, drawing scrolls the page, for questions longer than the screen.
  const fingers = useRef(new Map());
  const scroller = (node) => {
    let n = node;
    while (n && !(n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY))) n = n.parentElement;
    return n ?? document.scrollingElement;
  };
  const down = (e) => {
    if (e.button !== 0) return;
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.current.size > 1) { setDrawing(null); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = frac(e);
    setDrawing({ x0: x, y0: y, x1: x, y1: y });
    setBox(null);
  };
  const move = (e) => {
    const before = fingers.current.get(e.pointerId);
    if (before) fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (before && fingers.current.size > 1) {
      const n = fingers.current.size;
      scroller(e.currentTarget)?.scrollBy(0, (before[1] - e.clientY) / n);
      e.currentTarget.closest(".qb-pagewrap")?.scrollBy((before[0] - e.clientX) / n, 0);
      return;
    }
    if (!drawing) return;
    const view = scroller(e.currentTarget);
    if (view) {
      const r = view === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : view.getBoundingClientRect();
      if (e.clientY > r.bottom - 36) view.scrollBy(0, 14);
      else if (e.clientY < bars.current?.getBoundingClientRect().bottom + 16) view.scrollBy(0, -14);
    }
    const [x, y] = frac(e);
    setDrawing({ ...drawing, x1: x, y1: y });
  };
  const up = (e) => {
    fingers.current.delete(e.pointerId);
    if (!drawing) return;
    const b = { x: Math.min(drawing.x0, drawing.x1), y: Math.min(drawing.y0, drawing.y1), w: Math.abs(drawing.x1 - drawing.x0), h: Math.abs(drawing.y1 - drawing.y0) };
    setDrawing(null);
    if (b.w <= 0.015 || b.h <= 0.008 || sent) return;
    if (ask) { setBox(b); return; }
    if (pendingTarget?.image) { crop(pendingTarget.id, b); return; }
    setSent(b);
    onBox(b, page).finally(() => setSent(null));
  };
  const live = drawing ? { x: Math.min(drawing.x0, drawing.x1), y: Math.min(drawing.y0, drawing.y1), w: Math.abs(drawing.x1 - drawing.x0), h: Math.abs(drawing.y1 - drawing.y0) } : box ?? sent;

  const crop = async (target, b = box) => {
    setBox(null);
    const hi = await doc.page(page).hires();
    onImage(target, cropCanvas(hi, b), { page, box: b });
  };
  const read = async (kind) => {
    const b = box;
    const as = kind === "copy" ? undefined : (l) => richLine(l); // bold, italics and super/subscripts come along
    setBusy(doc.kind === "pdf" ? "Leyendo el texto…" : "Leyendo con OCR… la primera vez descarga el lector (unos segundos)");
    try {
      const p = doc.page(page);
      let text = linesInBox(await p.textLines(), b, as);
      if (!text.trim()) {
        setBusy("Esta página es una imagen: leyendo con OCR… la primera vez descarga el lector (unos segundos)");
        text = linesInBox(await p.lines(), b, as);
      }
      if (!text.trim()) { notify("No encontré texto en el recuadro."); return; }
      setBox(null);
      onText(kind, text, { page, box: b });
    } catch {
      notify("No se pudo leer el texto. Revisa tu conexión: el lector se descarga la primera vez.");
    } finally {
      setBusy("");
    }
  };

  const dropFiles = (e) => {
    e.preventDefault();
    setDrag(false);
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) onOpenFiles(files);
  };

  if (!doc) {
    return (
      <div className={drag ? "qb-source empty drag" : "qb-source empty"} ref={wrap} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={dropFiles}>
        <div className="qb-drop">
          <h3>Trae tu examen en PDF o en fotos</h3>
          <p className="caption">Ábrelo aquí al lado y encierra cada pregunta: el texto, las opciones y las gráficas se ponen solos en su lugar. El archivo se queda en este computador; no se sube a ningún lado.</p>
          <FileButton className="primary" accept="application/pdf,image/*" multiple onFiles={onOpenFiles} label="Abrir PDF o fotos">Abrir PDF o fotos</FileButton>
          <span className="caption">o arrástralo a este recuadro</span>
          {recent?.length > 0 && (
            <div className="qb-recent">
              <span className="label">Recientes</span>
              {recent.map((r) => (
                <span key={r.id} className="qb-recent-row">
                  <button type="button" className="link" onClick={() => onOpenRecent(r)}>{r.name}</button>
                  <button type="button" className="qb-icon" aria-label={`Olvidar ${r.name}`} title="Quitar de recientes" onClick={() => onForget(r)}>✕</button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const zoomBy = (f) => setZoom((z) => Math.min(4, Math.max(0.3, (z === "fit" ? scale : z) * f)));
  return (
    <div className="qb-source" ref={wrap} onDragOver={(e) => e.preventDefault()} onDrop={dropFiles}>
      <div className="qb-bars" ref={bars}>
      <div className="qb-pagebar">
        <button type="button" className="qb-tool" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
        <span className="caption">pág. <b>{page}</b> de {doc.count}</span>
        <button type="button" className="qb-tool" aria-label="Página siguiente" disabled={page >= doc.count} onClick={() => setPage(page + 1)}>›</button>
        <span className="qb-grow" />
        <button type="button" className="qb-tool" aria-label="Alejar" onClick={() => zoomBy(1 / 1.25)}>−</button>
        <button type="button" className={zoom === "fit" ? "qb-tool on" : "qb-tool"} onClick={() => setZoom("fit")}>Ancho</button>
        <button type="button" className="qb-tool" aria-label="Acercar" onClick={() => zoomBy(1.25)}>+</button>
        <button type="button" className="qb-tool" onClick={onDetect} title="Lee el documento: separa las preguntas, recorta sus gráficas y conserva el formato">Sacar todas solas</button>
        <FileButton className="qb-tool" accept="application/pdf,image/*" multiple onFiles={onOpenFiles} label="Abrir otro documento">Otro…</FileButton>
        <Toggle on={ask} onChange={changeAsk}>Elegir cada vez</Toggle>
        {onHide && <button type="button" className="qb-icon" aria-label="Ocultar el documento" title="Ocultar el documento" onClick={onHide}>✕</button>}
      </div>
      <div className="qb-guide">
        <p className="qb-hint">{pendingTarget?.image ? `Dibuja un recuadro sobre la imagen de ${pendingTarget.label}.` : ask ? "Dibuja un recuadro y elige qué hacer con él." : place === "stem" || place === "new" ? <><b>Encierra la pregunta entera</b> y se reparte sola.</> : <>Ahora encierra <b>{places.find((p) => p.id === place)?.say}</b>.{place === "fig" || place === "explanation" ? "" : " Si es una gráfica, se recorta."}</>}{zoom !== "fit" && <span className="qb-touch"> Con dos dedos mueves la página.</span>}</p>
        {!ask && !pendingTarget?.image && (
          <div className="qb-places" ref={placesRow} role="radiogroup" aria-label="Dónde va el recuadro">
            {places.map((p) => <button key={p.id} type="button" role="radio" aria-checked={p.id === place} aria-label={p.name} className={p.id === place ? "qb-place on" : "qb-place"} onClick={() => onPlace(p)}>{p.label}</button>)}
          </div>
        )}
        {askAnswer && !pendingTarget && (
          <div className="qb-places qb-answer" role="group" aria-label="Respuesta correcta">
            <strong>¿Cuál es la correcta?</strong>
            {["A", "B", "C", "D"].map((l) => <button key={l} type="button" className="qb-place" aria-label={`La ${l} es la correcta`} onClick={() => askAnswer(l)}>{l}</button>)}
          </div>
        )}
      </div>
      </div>
      <div className="qb-pagewrap">
        <div className="qb-page" style={size ? { width: size.width * scale, height: size.height * scale } : undefined}>
          <canvas ref={canvas} style={size ? { width: size.width * scale, height: size.height * scale } : undefined} />
          <div className="qb-boxlayer" role="img" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { fingers.current.delete(e.pointerId); setDrawing(null); }} aria-label="Página: arrastra para dibujar un recuadro" />
          {anchor?.page === page && anchor.box && !live && <div className="qb-anchor" style={pct(anchor.box)} aria-hidden="true" />}
          {live && <div className={sent && !drawing ? "qb-box reading" : "qb-box"} style={pct(live)} />}
          {box && (
            <div className="qb-boxmenu" style={{ left: size ? Math.max(0, Math.min(box.x * size.width * scale, size.width * scale - Math.min(460, width))) : 0, width: Math.min(460, width), top: `${(box.y + box.h) * 100}%` }} role="group" aria-label="Qué hacer con el recuadro">
              <span className="label">Imagen del recuadro en…</span>
              <div className="qb-boxrow">
                {targets.map((t) => <button key={t.id} type="button" className={t.id === pendingTarget?.id ? "qb-tool on" : "qb-tool"} onClick={() => crop(t.id)}>{t.label}</button>)}
              </div>
              <span className="label">Texto del recuadro</span>
              <div className="qb-boxrow">
                <button type="button" className="qb-tool accent" onClick={() => read("field")} disabled={!activeName}>{activeName ? `→ ${activeName}` : "→ (haz clic en un campo)"}</button>
                <button type="button" className="qb-tool" onClick={() => read("options")}>Repartir en A–D</button>
                <button type="button" className="qb-tool" onClick={() => read("question")} title="Texto, enunciado y opciones de una vez">Pregunta completa</button>
                <button type="button" className="qb-tool" onClick={() => read("copy")}>Copiar</button>
                <button type="button" className="qb-icon" aria-label="Cerrar" onClick={() => setBox(null)}>✕</button>
              </div>
            </div>
          )}
        </div>
      </div>
      {busy && <div className="qb-busy" role="status"><span className="qb-spin" aria-hidden="true" />{busy}</div>}
    </div>
  );
}

const pct = (b) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });
