import { describe, expect, it } from "vitest";
import { cornerAt, fold, pagesOf, polygon, reach, viewCount, viewOf } from "../src/lib/pageFold.js";

const W = 400;
const H = 600;
const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0)) / 2;
const put = ([a, b, c, d, e, f], [x, y]) => [a * x + c * y + e, b * x + d * y + f];

describe("a page turned by its corner", () => {
  it("flat, there is nothing to draw; turned, the whole back lies where it belongs", () => {
    expect(fold({ x: W, y: H }, W, H)).toBeNull();
    for (const s of [1, -1]) {
      const f = fold(cornerAt(1, W, H), W, H, { s });
      expect(area(f.lifted)).toBeCloseTo(W * H);
      f.matrix.forEach((v, i) => expect(v).toBeCloseTo([1, 0, 0, 1, 0, 0][i]));
    }
  });
  it("no paper is lost at any moment, and the corner is under the finger", () => {
    for (const top of [false, true]) for (const s of [1, -1]) for (const t of [0.05, 0.3, 0.5, 0.8]) for (const dy of [-200, 0, 150]) {
      const p = cornerAt(t, W, H, { top, dy });
      const f = fold(p, W, H, { top, s });
      expect(area(f.flat) + area(f.lifted)).toBeCloseTo(W * H);
      // The back's own corner (outer edge, once turned at -s·w) is drawn at P.
      const [x, y] = put(f.matrix, [-s * W, top ? 0 : H]);
      expect(x).toBeCloseTo(s * p.x);
      expect(y).toBeCloseTo(p.y);
    }
  });
  it("the paper does not stretch: it stays held at the spine", () => {
    const p = reach({ x: -900, y: -700 }, W, H);
    expect(Math.hypot(p.x, p.y - H)).toBeLessThanOrEqual(W + 0.01);
    expect(fold(cornerAt(0.6, W, H, { dy: -900 }), W, H).flat.some(([x, y]) => x < 1 && y > H - 1)).toBe(true);
  });
  it("writes clip paths, also for an empty part", () => {
    expect(polygon([[0, 0], [1, 0], [1, 2]], ([x, y]) => [x + 1, y])).toBe("polygon(1.0px 0.0px, 2.0px 0.0px, 2.0px 2.0px)");
    expect(polygon([])).toMatch(/^polygon/);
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
