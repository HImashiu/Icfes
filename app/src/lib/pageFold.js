// The geometry of a page being turned by its corner (components/book/BookView.jsx). Pure.
//
// Sheet coordinates: x goes from the spine (0) to the outer edge (w), y from top (0) to bottom (h). The corner C was
// at (w, 0) or (w, h) and is now at P. Paper folds along the line halfway between both: what lies beyond it (towards C)
// is lifted and lands mirrored on this side. At P = (-w, C.y) the line is the spine: the page is turned.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// The paper is held at the spine, so the corner can never be farther from it than the paper is long.
export function reach(p, w, h, top = false) {
  const near = { x: 0, y: top ? 0 : h };
  const far = { x: 0, y: top ? h : 0 };
  const pull = (q, c, r) => {
    const dx = q.x - c.x;
    const dy = q.y - c.y;
    const d = Math.hypot(dx, dy);
    return d <= r || d === 0 ? q : { x: c.x + (dx * r) / d, y: c.y + (dy * r) / d };
  };
  return pull(pull(p, near, w), far, Math.hypot(w, h));
}

// Where the corner is when the page is `t` turned (0 flat, 1 turned): it travels in an arc, a little off the table.
// dy is how far the finger went up or down.
export function cornerAt(t, w, h, { top = false, dy = 0, lift = 0.13 } = {}) {
  const u = clamp(t, 0, 1);
  const up = lift * h * Math.sin(Math.PI * u) * (top ? 1 : -1);
  return reach({ x: w - 2 * w * u, y: (top ? 0 : h) + up + dy * Math.sin(Math.PI * u) }, w, h, top);
}

// Cuts the page with the fold line: the part of the rectangle where side(q) >= 0.
function half(w, h, side) {
  const box = [[0, 0], [w, 0], [w, h], [0, h]];
  const out = [];
  box.forEach((a, i) => {
    const b = box[(i + 1) % 4];
    const fa = side(a);
    const fb = side(b);
    if (fa >= 0) out.push(a);
    if ((fa > 0 && fb < 0) || (fa < 0 && fb > 0)) {
      const k = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  });
  return out;
}

// The two parts of the sheet and how the lifted one lands. `s` is 1 for the right-hand sheet and -1 for the left-hand
// one. `matrix` moves the back of the sheet from where it will lie once turned to where it is now, measured from the
// top of the spine, for CSS matrix(). Null when the page is flat.
export function fold(p, w, h, { top = false, s = 1 } = {}) {
  const c = { x: w, y: top ? 0 : h };
  const len = Math.hypot(c.x - p.x, c.y - p.y);
  if (len < 0.5) return null;
  const n = { x: (c.x - p.x) / len, y: (c.y - p.y) / len };
  const m = { x: (c.x + p.x) / 2, y: (c.y + p.y) / 2 };
  const side = ([x, y]) => (x - m.x) * n.x + (y - m.y) * n.y;
  const k = 2 * (m.x * n.x + m.y * n.y);
  const a11 = 1 - 2 * n.x * n.x;
  const a12 = -2 * n.x * n.y;
  const a22 = 1 - 2 * n.y * n.y;
  return {
    flat: half(w, h, (q) => -side(q)),
    lifted: half(w, h, side),
    matrix: [-a11, -s * a12, s * a12, a22, s * k * n.x, k * n.y],
    n, m, len,
  };
}

// A CSS gradient that starts at the fold and runs `towards` the lifted side, in the coordinates of a w × h box.
// stops: [[color, px from the fold]].
export function gradientFrom(m, n, w, h, stops) {
  const angle = (Math.atan2(n.x, -n.y) * 180) / Math.PI;
  const line = Math.abs(w * n.x) + Math.abs(h * n.y);
  const at = line / 2 + (m.x - w / 2) * n.x + (m.y - h / 2) * n.y;
  return `linear-gradient(${angle.toFixed(2)}deg, ${stops.map(([color, px]) => `${color} ${(at + px).toFixed(1)}px`).join(", ")})`;
}

export const polygon = (points, map = (q) => q) =>
  points.length < 3 ? "polygon(0 0, 0 0, 0 0)" : `polygon(${points.map((q) => map(q)).map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(", ")})`;

// The views of a book of `count` pages. Alone, a page per view. Open, the cover alone on the right, then 1-2, 3-4…
export const viewCount = (count, spread) => (spread ? Math.floor(count / 2) + 1 : count);
export const viewOf = (page, spread) => (spread ? Math.ceil(page / 2) : page);
export function pagesOf(view, count, spread) {
  const ok = (i) => (i >= 0 && i < count ? i : null);
  return spread ? { left: ok(view * 2 - 1), right: ok(view * 2) } : { left: null, right: ok(view) };
}
