import Mascot from "./Mascot.jsx";

// One lámina of the album (lib/album.js): the test's colour, a printed pattern, its sign set huge and a cream label
// with the scalloped edge of the landing's cards. Decorative: whatever holds it says its name and what earns it.
export default function Lamina({ x, tilt = 0, className = "" }) {
  const len = [...(x.glyph ?? "")].length;
  return (
    <span className={`lam p-${x.pattern} ${className}`} style={{ "--c": x.color, "--t": `${tilt}deg` }} aria-hidden="true">
      <span className="lam-art">
        {x.owl ? <Mascot pose={x.owl} size={96} /> : <b className={`lam-g${x.serif ? " serif" : ""} l${Math.min(len, 5)}`}>{x.glyph}</b>}
      </span>
      <span className="lam-name">{x.title}</span>
      <span className="lam-n">{x.n}</span>
    </span>
  );
}

// A small steady tilt per lámina, so a page looks stuck by hand and never moves between visits.
export const tiltOf = (n) => [-3, 2, -1.5, 3, 1, -2.5, 2.5][n % 7];
