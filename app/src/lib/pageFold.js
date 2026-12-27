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

// Where the paper folds (the line through m, across n) and how the lifted part lands. `s` is 1 for the right-hand sheet
// and -1 for the left-hand one. `matrix` moves the back of the sheet from where it will lie once turned to where it is now, measured from the
// top of the spine, for CSS matrix(). Null when the page is flat.
export function fold(p, w, h, { top = false, s = 1 } = {}) {
  const c = { x: w, y: top ? 0 : h };
  const len = Math.hypot(c.x - p.x, c.y - p.y);
  if (len < 0.5) return null;
  const n = { x: (c.x - p.x) / len, y: (c.y - p.y) / len };
  const m = { x: (c.x + p.x) / 2, y: (c.y + p.y) / 2 };
  const k = 2 * (m.x * n.x + m.y * n.y);
  const a11 = 1 - 2 * n.x * n.x;
  const a12 = -2 * n.x * n.y;
  const a22 = 1 - 2 * n.y * n.y;
  return {
    matrix: [-a11, -s * a12, s * a12, a22, s * k * n.x, k * n.y],
    n, m, len,
  };
}

// Matrices as CSS writes them: [a, b, c, d, e, f]. mul(A, B) does B first.
export const mul = (A, B) => [
  A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5],
];
export function inverse([a, b, c, d, e, f]) {
  const k = a * d - b * c;
  return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k];
}
export const shift = (x, y = 0) => [1, 0, 0, 1, x, y];
const stretch = (x, y) => [x, 0, 0, y, 0, 0];
export const css = (M) => `matrix(${M.map((v) => (Math.abs(v) < 5e-7 ? 0 : Number(v.toFixed(6)))).join(",")})`;

// Everything a turning page needs, as matrices only: the browser moves pictures it has already painted and paints
// nothing while the page turns. Cutting the page is done by a big window (`box` × 2·box, overflow hidden) whose right
// edge lies on the fold; what is inside is moved back so that it stays in its place. In book coordinates.
//   spine: x of the spine. front, back: x of the left edge of the sheet lying down and once landed. roll: how wide the
//   curve of the paper looks. The shades are 100 × 100 px gradients stretched along the fold.
export function moves(f, { s = 1, w, h, spine, front, back }) {
  const box = Math.ceil(Math.hypot(2 * w, h)) + 80;
  const along = [s * f.n.x, f.n.y, -f.n.y, s * f.n.x, spine + s * f.m.x, f.m.y]; // x: away from the fold, to the lifted side
  const window = mul(along, shift(-box, -box));
  const undo = inverse(window);
  const land = mul(mul(shift(spine), f.matrix), shift(back - spine)); // from the back sheet's own corner to the book
  const roll = Math.max(10, Math.min(w * 0.3, f.len * 0.32));
  // The shades begin a little under the edge, so no white shows between the two cut borders.
  const strip = (width, from = 0) => mul(along, mul(shift(from), mul(stretch(width / 100, (2 * box) / 100), shift(0, -50))));
  return {
    box,
    window,
    front: mul(shift(-front), mul(undo, shift(front))),
    back: mul(shift(-back), mul(undo, land)),
    sheet: mul(shift(-back), land),
    under: mul(shift(-front), strip(roll + 2, -2)),
    sheen: mul(inverse(land), strip(-1.6 * roll)),
  };
}

// The views of a book of `count` pages. Alone, a page per view. Open, the cover alone on the right, then 1-2, 3-4…
export const viewCount = (count, spread) => (spread ? Math.floor(count / 2) + 1 : count);
export const viewOf = (page, spread) => (spread ? Math.ceil(page / 2) : page);
export function pagesOf(view, count, spread) {
  const ok = (i) => (i >= 0 && i < count ? i : null);
  return spread ? { left: ok(view * 2 - 1), right: ok(view * 2) } : { left: null, right: ok(view) };
}
