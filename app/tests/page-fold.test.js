import { describe, expect, it } from "vitest";
import { cornerAt, fold, moves, mul, pagesOf, reach, shift, viewCount, viewOf } from "../src/lib/pageFold.js";

const W = 400;
const H = 600;
const put = ([a, b, c, d, e, f], [x, y]) => [a * x + c * y + e, b * x + d * y + f];
const near = (p, q) => p.forEach((v, i) => expect(v).toBeCloseTo(q[i], 4));

describe("a page turned by its corner", () => {
  it("flat, there is nothing to draw; turned, the back lies where it belongs", () => {
    expect(fold({ x: W, y: H }, W, H)).toBeNull();
    for (const s of [1, -1]) near(fold(cornerAt(1, W, H), W, H, { s }).matrix, [1, 0, 0, 1, 0, 0]);
  });
  it("the paper does not stretch: it stays held at the spine", () => {
    const p = reach({ x: -900, y: -700 }, W, H);
    expect(Math.hypot(p.x, p.y - H)).toBeLessThanOrEqual(W + 0.01);
    const { m, n } = fold(cornerAt(0.6, W, H, { dy: -900 }), W, H);
    expect((0 - m.x) * n.x + (H - m.y) * n.y).toBeLessThanOrEqual(0.01); // the foot of the spine is not lifted
  });
  it("only moves pictures: the front stays where it was, the back's corner is under the finger, both cut at the fold", () => {
    for (const top of [false, true]) for (const s of [1, -1]) for (const t of [0.02, 0.3, 0.5, 0.8, 0.99]) for (const dy of [-200, 0, 150]) {
      const p = cornerAt(t, W, H, { top, dy });
      const f = fold(p, W, H, { top, s });
      const front = s > 0 ? W : 0;
      const back = s > 0 ? 0 : W;
      const m = moves(f, { s, w: W, h: H, spine: W, front, back });
      // As the browser puts them: each sheet `left` px into the window, moved by its own matrix, then by the window's.
      const seen = (left, inner) => mul(m.window, mul(shift(left), inner));
      near(put(seen(front, m.front), [10, 20]), [front + 10, 20]);
      near(put(seen(back, m.back), [s > 0 ? 0 : W, top ? 0 : H]), [W + s * p.x, p.y]);
      near(put(mul(shift(back), m.sheet), [s > 0 ? 0 : W, top ? 0 : H]), [W + s * p.x, p.y]);
      // The window ends on the fold, halfway between the corner and where it was.
      const inside = ([x, y]) => (x - W - s * f.m.x) * s * f.n.x + (y - f.m.y) * f.n.y;
      expect(inside(put(m.window, [m.box, 0]))).toBeCloseTo(0);
      expect(inside(put(m.window, [0, 0]))).toBeLessThan(0);
      // And it holds the whole sheet on that side.
      const [x, y] = put(m.front, [s > 0 ? 0 : W, top ? H : 0]);
      expect(x + front).toBeGreaterThan(0);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(2 * m.box);
    }
  });
});

describe("the pages in view", () => {
  it("one by one on a phone; the cover alone and then in pairs on a wide screen", () => {
    expect(pagesOf(3, 10, false)).toEqual({ left: null, right: 3 });
    expect(pagesOf(0, 10, true)).toEqual({ left: null, right: 0 });
    expect(pagesOf(2, 10, true)).toEqual({ left: 3, right: 4 });
    expect(pagesOf(5, 10, true)).toEqual({ left: 9, right: null });
    expect([viewCount(10, true), viewCount(9, true), viewCount(9, false)]).toEqual([6, 5, 9]);
    for (let i = 0; i < 9; i++) expect(Object.values(pagesOf(viewOf(i, true), 9, true))).toContain(i);
  });
});
