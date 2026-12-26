import Mascot from "./Mascot.jsx";
import { areaMark } from "../lib/brand.js";
import { areaShort } from "../lib/teaching.js";
import { MIN_AREA_ANSWERS } from "../lib/student.js";

// The app's own landscape: a cóndor climbs. Two drawings share it:
//   Climb       Inicio's scene. The trail runs from base camp (no score yet) to the summit (the student's goal), and
//               Cóndi stands where the last complete simulacro puts them: score / goal along the trail.
//   Cordillera  Progreso's chart. One peak per area, its height is the share right on first tries (0-100 %).

const W = 1200, H = 420;
const TRAIL = [[452, 384], [566, 362], [672, 330], [606, 286], [704, 240], [676, 196], [742, 152], [760, 104]];
const LENGTHS = TRAIL.slice(1).map(([x, y], i) => Math.hypot(x - TRAIL[i][0], y - TRAIL[i][1]));
const TOTAL = LENGTHS.reduce((a, b) => a + b, 0);

// The point at share t (0-1) of the trail.
export function trailPoint(t) {
  let left = Math.max(0, Math.min(1, t)) * TOTAL;
  for (let i = 0; i < LENGTHS.length; i++) {
    if (left <= LENGTHS[i]) {
      const k = LENGTHS[i] ? left / LENGTHS[i] : 0;
      return [TRAIL[i][0] + (TRAIL[i + 1][0] - TRAIL[i][0]) * k, TRAIL[i][1] + (TRAIL[i + 1][1] - TRAIL[i][1]) * k];
    }
    left -= LENGTHS[i];
  }
  return TRAIL[TRAIL.length - 1];
}
const line = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

export function Climb({ score = null, target = 300, happy = false }) {
  const t = score == null ? 0 : Math.min(1, score / target);
  const [mx, my] = trailPoint(t);
  // The walked part: every corner already passed, then the point where they stand.
  const walked = [];
  let run = 0;
  TRAIL.forEach((p, i) => { if (i) run += LENGTHS[i - 1]; if (run <= t * TOTAL) walked.push(p); });
  walked.push([mx, my]);
  return (
    <div className="an-art" role="img" aria-label={score == null ? `Montaña con tu meta de ${target} puntos en la cumbre. Aún estás en la base: falta tu primer simulacro completo.` : `Montaña con tu meta de ${target} puntos en la cumbre. Vas en ${score} puntos.`}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <circle cx="926" cy="186" r="66" fill="#C8F04A" />
        <circle cx="926" cy="186" r="86" fill="none" stroke="#C8F04A" strokeOpacity="0.35" strokeWidth="3" strokeDasharray="3 13" strokeLinecap="round" />
        <path d="M0 300L120 214 206 262 330 158 452 268 560 206 690 296 900 196 1010 262 1120 176 1200 240V420H0Z" fill="#24512A" />
        <path d="M430 420L700 128 760 84 812 136 1100 420Z" fill="#4B9E3C" />
        <path d="M760 84L812 136 1100 420H800L770 318 806 246 764 176Z" fill="#377B3A" />
        <path d="M700 128L760 84 812 136 838 162 806 156 788 184 764 152 736 178 718 146 686 144Z" fill="#F6F3EA" />
        <path d="M760 84L812 136 838 162 806 156 788 184 764 152Z" fill="#D5DDCB" />
        <path d="M0 372L150 316 300 372 430 338 620 392 860 350 1010 384 1200 322V420H0Z" fill="#1B3F20" />
        <path className="an-trail" d={line(TRAIL)} />
        <path className="an-walked" d={line(walked)} />
        <g className="an-flag">
          <path d="M760 90V30" stroke="#0D110F" strokeWidth="6" strokeLinecap="round" />
          <path d="M762 28L842 40 822 53 842 68 762 66Z" fill="#C8F04A" stroke="#0D110F" strokeWidth="4" strokeLinejoin="round" />
          <text x="771" y="58" className="an-goal">{target}</text>
        </g>
        <path className="an-bird" d="M0 0C20-14 44-16 60-4 76-16 100-14 120 0 100-6 82-2 68 8L60 14 52 8C38-2 20-6 0 0Z" fill="#0D110F" />
      </svg>
      <span className="an-me" style={{ left: `${(100 * mx) / W}%`, top: `${(100 * my) / H}%` }} aria-hidden="true">
        <span className="an-bubble">{score == null ? "Base" : score}</span>
        <Mascot size={58} pose={happy ? "happy" : "normal"} idle />
      </span>
    </div>
  );
}

// `areas`: practiceInsights().areas. `names`: the areas to draw, in order, even those without answers.
const ORDER = ["Lectura crítica", "Matemáticas", "Sociales y ciudadanas", "Ciencias naturales", "Inglés"];
const CH = 300, BASE = 292, TOP = 34, HALF = 116;
const cx = (i) => 112 + i * 194;
const yOf = (pct) => BASE - (pct / 100) * (BASE - TOP);
const GHOST = 34; // an area with too few answers has no height yet: a low dashed hill, never a number

export function Cordillera({ areas = [], onPick }) {
  // Nobody measured yet: the hills fill the plot and there is no scale to read.
  const none = !areas.some((a) => a.enough);
  const by = Object.fromEntries(areas.map((a) => [a.name, a]));
  const rows = ORDER.map((name, i) => {
    const a = by[name];
    const ready = Boolean(a?.enough);
    return { name, i, a, ready, y: yOf(ready ? a.pct : none ? 78 : GHOST), color: a?.color };
  });
  const waiting = rows.some((r) => !r.ready);
  return (
    <div className="card co-card">
      <div className="co-head">
        <h2 className="cx-mega">Tu <span className="cx-script">cordillera</span></h2>
        <p className="caption">{none ? "Cada área es un pico. Responde preguntas nuevas y aparece su altura: tus aciertos." : "La altura de cada pico son tus aciertos en preguntas nuevas."} Toca un área para practicarla.</p>
      </div>
      <div className={none ? "co-plot none" : "co-plot"}>
        <svg viewBox={`0 0 1000 ${CH}`} preserveAspectRatio="none" aria-hidden="true">
          {!none && [50, 100].map((p) => <line key={p} x1="0" x2="1000" y1={yOf(p)} y2={yOf(p)} className="co-grid" />)}
          {/* Low peaks in front, so a tall neighbour never hides one. */}
          {[...rows].sort((p, q) => p.y - q.y).map((r) => {
            const x = cx(r.i);
            const half = HALF * (r.ready ? 1 : 0.8);
            return r.ready ? (
              <g key={r.name} className="co-peak">
                <path d={`M${x - half} ${BASE}L${x} ${r.y}L${x + half} ${BASE}Z`} fill={r.color} className="co-face" />
                <path d={`M${x} ${r.y}L${x + half} ${BASE}H${x + half * 0.2}L${x + half * 0.02} ${BASE - (BASE - r.y) * 0.45}L${x + half * 0.16} ${BASE - (BASE - r.y) * 0.68}Z`} fill="#0D110F" fillOpacity="0.2" />
              </g>
            ) : <path key={r.name} d={`M${x - half} ${BASE}L${x} ${r.y}L${x + half} ${BASE}Z`} className="co-ghost" />;
          })}
          <line x1="0" x2="1000" y1={BASE} y2={BASE} className="co-base" />
        </svg>
        {!none && [50, 100].map((p) => <span key={p} className="co-tick" style={{ top: `${(100 * yOf(p)) / CH}%` }}>{p} %</span>)}
        {rows.map((r) => (
          <span key={r.name} className={r.ready ? "co-val" : "co-val wait"} style={{ left: `${cx(r.i) / 10}%`, top: `${(100 * r.y) / CH}%` }}>
            {r.ready ? `${r.a.pct} %` : `${r.a?.answered ?? 0}/${MIN_AREA_ANSWERS}`}
          </span>
        ))}
      </div>
      <div className="co-foot">
        {rows.map((r) => (
          <button key={r.name} type="button" style={{ "--c": r.color }} onClick={() => onPick(r.name)}
            aria-label={`Practicar ${r.name}: ${r.ready ? `${r.a.pct} % de aciertos` : `${r.a?.answered ?? 0} de ${MIN_AREA_ANSWERS} preguntas nuevas`}`}>
            <span className="co-mark" aria-hidden="true">{areaMark(r.name)}</span>
            <span>{areaShort(r.name)}</span>
          </button>
        ))}
      </div>
      {waiting && !none && <span className="caption">Los picos punteados aún no tienen altura: aparece con {MIN_AREA_ANSWERS} preguntas nuevas del área.</span>}
    </div>
  );
}
