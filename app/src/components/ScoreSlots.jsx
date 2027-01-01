import Icon from "./Icon.jsx";
import { AreaGlyph } from "./ScreenHead.jsx";
import { ALBUM_AREAS } from "../lib/album.js";
import { SESSION_HINT } from "../lib/booklets.js";
import { examAccess } from "../lib/freeLimits.js";
import { contextColor } from "../lib/teaching.js";

// The two sessions a score is made of, on the black card: the one that comes next is the button.
// open: the simulacro half done ({ s1, s2 }), next: { n, code, slug }.
export default function ScoreSlots({ open, next, sims, onStart, onPlus }) {
  return (
    <div className="hm-slots">
      {[1, 2].map((n) => {
        const done = open?.[`s${n}`], mine = next?.n === n, shut = mine && examAccess(sims, next.slug) === "locked";
        const body = <><b>Sesión {n}</b><small>{SESSION_HINT[n]}</small><em className="hm-mini" aria-hidden="true">{ALBUM_AREAS.filter((a) => a !== (n === 1 ? "Inglés" : "Lectura crítica")).map((a) => <i key={a} style={{ "--c": contextColor(a) }}><AreaGlyph area={a} /></i>)}</em><span>{done ? <><Icon name="check" size={15} strokeWidth={3.5} /> Hecha</> : shut ? <><Icon name="lock" size={14} strokeWidth={3} /> Con Plus</> : mine ? <>Empezar <Icon name="right" size={15} strokeWidth={3.5} /></> : "Después"}</span></>;
        return mine ? <button key={n} type="button" className="now" aria-label={shut ? `Abrir la Sesión ${n} con Plus` : `Hacer la Sesión ${n} de ${next.code}`} onClick={() => (shut ? onPlus?.() : onStart(next.slug))}>{body}</button>
          : <div key={n} className={done ? "done" : undefined}>{body}</div>;
      })}
    </div>
  );
}
