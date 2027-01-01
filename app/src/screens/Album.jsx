import { useMemo, useRef, useState } from "react";
import Lamina, { tiltOf } from "../components/Lamina.jsx";
import { AreaGlyph } from "../components/ScreenHead.jsx";
import HomeRow from "../components/HomeRow.jsx";
import Icon from "../components/Icon.jsx";
import { fmtInt } from "../lib/brand.js";
import { albumOf, loadStuck, saveStuck } from "../lib/album.js";
import { confetti, play, buzz, reducedMotion } from "../lib/motion.js";

// Progreso › Álbum: a cream notebook open at one page, with a tab per test and one of milestones. Earned láminas wait on
// top until the student sticks them in (the notebook opens where they go); a stuck one turns over to say what earned it;
// an empty space of an area opens its practice.
export default function Album({ history, tasks, onPracticeArea, onNew }) {
  const album = useMemo(() => albumOf({ history, tasks }), [history, tasks]);
  const [stuck, setStuck] = useState(loadStuck);
  const [fresh, setFresh] = useState([]);
  const [open, setOpen] = useState(null);
  const slots = useRef({});
  // It opens where something is waiting, or where the next one is.
  const pageOf = (x) => album.pages.find((p) => p.items.some((i) => i.id === x?.id))?.id;
  const [page, setPage] = useState(() => { const s = new Set(loadStuck()); return pageOf(album.got.find((x) => !s.has(x.id)) ?? album.next) ?? album.pages[0].id; });
  const has = new Set(stuck);
  const waiting = album.got.filter((x) => !has.has(x.id));
  const done = album.got.length - waiting.length;

  const stick = (items) => {
    const ids = items.map((x) => x.id);
    const next = [...stuck, ...ids];
    setStuck(next); saveStuck(next); setFresh(ids);
    if (!items.some((x) => pageOf(x) === page)) setPage(pageOf(items[0]));
    setTimeout(() => {
      if (items.length === 1) slots.current[ids[0]]?.scrollIntoView?.({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }); play("stick"); buzz(18); if (items.some((x) => x.foil) || items.length > 2) confetti(slots.current[ids[0]], { count: 30 }); }, items.length === 1 ? 380 : 60);
  };

  const p = album.pages.find((x) => x.id === page);
  const turn = (id) => { play("tap"); setOpen(null); setFresh([]); setPage(id); };
  return (
    <div className={waiting.length ? "alb" : "alb no-tray"}>
      {waiting.length > 0 && (
        <section className="hm-me alb-tray" aria-labelledby="alb-w">
          <div className="alb-tray-top">
            <h2 id="alb-w">{waiting.length === 1 ? "1 por pegar" : `${waiting.length} por pegar`}</h2>
            <button type="button" className="primary" onClick={() => stick(waiting)}>{waiting.length === 1 ? "Pegarla" : "Pegar todas"}</button>
          </div>
          <div className="alb-fan">
            {waiting.map((x) => <button key={x.id} type="button" className="alb-w" aria-label={`Pegar la lámina ${x.n}: ${x.title}`} onClick={() => stick([x])}><Lamina x={x} tilt={tiltOf(x.n)} /></button>)}
          </div>
        </section>
      )}

      <div className="alb-book">
        <div className="alb-tabs" role="group" aria-label="Páginas del álbum">
          {album.pages.map((x) => {
            const n = x.items.filter((i) => i.got && has.has(i.id)).length;
            return <button key={x.id} type="button" aria-pressed={x.id === page} style={{ "--c": x.color }} onClick={() => turn(x.id)} aria-label={`${x.title}: ${n} de ${x.items.length}`}>
              {x.area ? <AreaGlyph area={x.area} /> : <Icon name="trophy" size={22} />}<span>{n}/{x.items.length}</span></button>;
          })}
        </div>
        <section className={p.area ? "alb-page" : "alb-page wide"} style={{ "--c": p.color }} aria-labelledby="alb-p">
          <h2 id="alb-p">{p.title}<span>{done} de {album.total} en todo el álbum</span></h2>
          <ul key={p.id}>
            {p.items.map((x) => {
              const on = x.got && has.has(x.id);
              const turned = open === x.id;
              return (
                <li key={x.id} ref={(el) => { slots.current[x.id] = el; }}>
                  {on ? (
                    <button type="button" className={`alb-on${turned ? " turned" : ""}${fresh.includes(x.id) ? " slap" : ""}`} style={{ "--d": `${Math.min(p.items.filter((i) => fresh.includes(i.id)).indexOf(x), 14) * 70 + (fresh.length === 1 ? 320 : 0)}ms`, "--t": `${tiltOf(x.n)}deg` }}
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
      </div>

      {album.next && <ul className="card alb-next"><HomeRow icon="bolt" color={album.next.color} title={`La que sigue: ${album.next.title}`} sub={album.next.need > 1 ? `Vas en ${fmtInt(album.next.have)} de ${fmtInt(album.next.need)}` : album.next.desc} onClick={() => (album.next.area ? onPracticeArea?.(album.next.area) : onNew?.())} /></ul>}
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
