import { Fragment, useMemo, useRef, useState } from "react";
import Lamina, { tiltOf } from "../components/Lamina.jsx";
import Mascot from "../components/Mascot.jsx";
import Icon from "../components/Icon.jsx";
import { fmtInt } from "../lib/brand.js";
import { albumOf, loadStuck, saveStuck } from "../lib/album.js";
import { confetti, play, buzz, reducedMotion } from "../lib/motion.js";

// Progreso › Álbum: a cream notebook with one page per test and one of milestones. Earned láminas wait on top until the
// student sticks them in; a stuck one turns over to say what earned it; an empty space of an area opens its practice.
export default function Album({ history, tasks, onPracticeArea, onNew }) {
  const album = useMemo(() => albumOf({ history, tasks }), [history, tasks]);
  const [stuck, setStuck] = useState(loadStuck);
  const [fresh, setFresh] = useState([]);
  const [open, setOpen] = useState(null);
  const slots = useRef({});
  const has = new Set(stuck);
  const waiting = album.got.filter((x) => !has.has(x.id));
  const done = album.got.length - waiting.length;

  const stick = (items) => {
    const ids = items.map((x) => x.id);
    const next = [...stuck, ...ids];
    setStuck(next); saveStuck(next); setFresh(ids);
    const el = slots.current[ids[0]];
    if (items.length === 1) el?.scrollIntoView?.({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    setTimeout(() => { play("stick"); buzz(18); if (items.some((x) => x.foil) || items.length > 2) confetti(slots.current[ids[0]], { count: 30 }); }, items.length === 1 ? 380 : 60);
  };

  return (
    <div className="alb">
      <header className="alb-head">
        <div>
          <h2 className="cx-mega">Se gana, <span className="cx-script">no se compra</span></h2>
          <p>Cada lámina sale de algo que hiciste. Nunca al azar, y nadie más ve cuántas tienes.</p>
        </div>
        <span className="alb-count"><b>{done}</b><span>de {album.total}<br />pegadas</span></span>
      </header>

      {waiting.length > 0 && (
        <section className="alb-tray" aria-labelledby="alb-w">
          <div className="alb-tray-top">
            <h3 id="alb-w">{waiting.length === 1 ? "Tienes 1 lámina por pegar" : `Tienes ${waiting.length} láminas por pegar`}</h3>
            <button type="button" className="primary" onClick={() => stick(waiting)}>{waiting.length === 1 ? "Pegarla" : "Pegar todas"}</button>
          </div>
          <div className="alb-fan">
            {waiting.map((x) => <button key={x.id} type="button" className="alb-w" aria-label={`Pegar la lámina ${x.n}: ${x.title}`} onClick={() => stick([x])}><Lamina x={x} tilt={tiltOf(x.n)} /></button>)}
          </div>
        </section>
      )}

      <div className="alb-pages">
        {album.pages.map((p) => (<Fragment key={p.id}>
          {!p.area && album.next && <aside className="alb-next">
            <Mascot size={112} pose="happy" />
            <div>
              <h3 className="cx-mega">{album.next.have / album.next.need >= 0.6 ? <>Te falta <span className="cx-script">poquito</span></> : <>La que <span className="cx-script">sigue</span></>}</h3>
              <p>{album.next.desc} y te ganas «{album.next.title}». Vas en {fmtInt(album.next.have)} de {fmtInt(album.next.need)}.</p>
              <button type="button" className="primary" onClick={() => (album.next.area ? onPracticeArea?.(album.next.area) : onNew?.())}>Ir por ella</button>
            </div>
          </aside>}
          <section className={p.area ? "alb-page" : "alb-page wide"} style={{ "--c": p.color }} aria-labelledby={`alb-${p.id}`}>
            <h3 id={`alb-${p.id}`} className="alb-tab">{p.title}<span>{p.items.filter((x) => has.has(x.id) && x.got).length}/{p.items.length}</span></h3>
            <ul>
              {p.items.map((x) => {
                const on = x.got && has.has(x.id);
                const turned = open === x.id;
                return (
                  <li key={x.id} ref={(el) => { slots.current[x.id] = el; }}>
                    {on ? (
                      <button type="button" className={`alb-on${turned ? " turned" : ""}${fresh.includes(x.id) ? " slap" : ""}`} style={{ "--d": `${Math.min(fresh.indexOf(x.id), 14) * 70 + (fresh.length === 1 ? 320 : 0)}ms`, "--t": `${tiltOf(x.n)}deg` }}
                        aria-expanded={turned} aria-label={`Lámina ${x.n}: ${x.title}`} onClick={() => { play("tap"); setOpen(turned ? null : x.id); }}>
                        <Lamina x={x} />
                        <span className="alb-back"><b>{x.title}</b><span>{x.desc}</span><i>Lograda</i></span>
                      </button>
                    ) : x.got ? (
                      <button type="button" className="alb-slot ready" aria-label={`Pegar la lámina ${x.n}: ${x.title}`} onClick={() => stick([x])}><b>{x.n}</b><span>Pégala aquí</span></button>
                    ) : (
                      <Slot x={x} onPracticeArea={onPracticeArea} />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </Fragment>))}
      </div>
    </div>
  );
}

function Slot({ x, onPracticeArea }) {
  const inside = <><b>{x.n}</b><span>{x.title}</span><small>{x.need > 1 ? `${fmtInt(x.have)} de ${fmtInt(x.need)}` : "Por lograr"}</small><i style={{ "--p": x.have / x.need }} /></>;
  const say = `Lámina ${x.n}, ${x.title}. ${x.desc}. Vas en ${fmtInt(x.have)} de ${fmtInt(x.need)}.`;
  return x.area
    ? <button type="button" className="alb-slot" title={x.desc} aria-label={`${say} Practicar.`} onClick={() => onPracticeArea?.(x.area)}>{inside}</button>
    : <span className="alb-slot" title={x.desc} role="img" aria-label={say}>{inside}</span>;
}

// Inicio: the last láminas, the next one and how much is missing.
export function AlbumCard({ album, onOpen }) {
  const has = new Set(loadStuck());
  const waiting = album.got.filter((x) => !has.has(x.id));
  const show = (waiting.length ? waiting : album.got).slice(-3);
  const next = album.next;
  return (
    <button type="button" className="card alb-card" onClick={onOpen} data-tour="s-album">
      <span className="alb-card-fan">
        {show.map((x, i) => <Lamina key={x.id} x={x} tilt={[-9, 2, 10][i + (3 - show.length)]} />)}
        {show.length === 0 && <span className="alb-slot"><b>25</b></span>}
      </span>
      <span className="alb-card-text">
        <strong>{waiting.length ? <>Tienes {waiting.length} {waiting.length === 1 ? "lámina" : "láminas"} <em>por pegar</em></> : album.got.length ? <>Tu álbum <em>va en {album.got.length} de {album.total}</em></> : <>Tu álbum <em>está vacío</em></>}</strong>
        <span className="caption">{next ? (album.got.length ? `Sigue «${next.title}»: ${next.desc.toLowerCase()}. Vas en ${fmtInt(next.have)} de ${fmtInt(next.need)}.` : "La primera lámina llega con tu primera práctica.") : "¡Lo llenaste completo!"}</span>
      </span>
      <Icon name="right" size={20} strokeWidth={3} />
    </button>
  );
}

// Resultados: what this practice earned.
export function NewLaminas({ items, onAlbum }) {
  if (!items.length) return null;
  return (
    <section className="alb-new" aria-labelledby="alb-new-t">
      <span className="alb-new-fan">{items.slice(0, 4).map((x, i) => <Lamina key={x.id} x={x} tilt={[-7, 4, -3, 8][i]} className="deal" />)}</span>
      <div>
        <h2 id="alb-new-t" className="cx-mega">{items.length === 1 ? <>¡Lámina <span className="cx-script">nueva!</span></> : <>¡{items.length} láminas <span className="cx-script">nuevas!</span></>}</h2>
        <p>{items.slice(0, 4).map((x) => `«${x.title}»`).join(", ")}</p>
        {onAlbum && <button type="button" className="primary" onClick={onAlbum}>{items.length === 1 ? "Pegarla en mi álbum" : "Pegarlas en mi álbum"}</button>}
      </div>
    </section>
  );
}
