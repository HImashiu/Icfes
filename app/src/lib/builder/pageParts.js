// What is on a page besides text: pictures, tables and frames, found from the page's own pixels, so it works the same
// on a PDF, a scan or a photo. Everything is pure: pixels and text lines in, boxes in page fractions (0..1) out.

import { TEX_OPEN, withFractions } from "./fractions.js";

// Dark pixels against the paper around them, so grey scans and shaded photos work: 1 = ink.
export function inkMap({ data, width: W, height: H }) {
  const lum = new Uint8Array(W * H);
  for (let i = 0, p = 0; p < lum.length; i += 4, p++) {
    const a = data[i + 3];
    lum[p] = a === 0 ? 255 : Math.min(data[i], data[i + 1], data[i + 2]);
  }
  const B = 40;
  const bw = Math.ceil(W / B);
  const bh = Math.ceil(H / B);
  const paper = new Float32Array(bw * bh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      hist.fill(0);
      let n = 0;
      for (let y = by * B; y < Math.min(H, (by + 1) * B); y++) for (let x = bx * B; x < Math.min(W, (bx + 1) * B); x++) { hist[lum[y * W + x]]++; n++; }
      let left = n * 0.15;
      let v = 255;
      while (v > 0 && (left -= hist[v]) > 0) v--;
      paper[by * bw + bx] = v;
    }
  }
  // Inside a dark picture the paper is what surrounds it.
  const ink = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const by = Math.floor(y / B);
    for (let x = 0; x < W; x++) {
      const bx = Math.floor(x / B);
      let p = 0;
      for (let j = Math.max(0, by - 1); j <= Math.min(bh - 1, by + 1); j++) for (let i = Math.max(0, bx - 1); i <= Math.min(bw - 1, bx + 1); i++) p = Math.max(p, paper[j * bw + i]);
      if (lum[y * W + x] < p - 48) ink[y * W + x] = 1;
    }
  }
  return { ink, W, H };
}

// Groups of touching ink pixels: [{ x0, y0, x1, y1, n, id }] and the group of each pixel.
export function components({ ink, W, H }) {
  const label = new Int32Array(W * H);
  const parent = [0];
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!ink[i]) continue;
      let best = 0;
      for (const j of [x > 0 ? i - 1 : -1, y > 0 && x > 0 ? i - W - 1 : -1, y > 0 ? i - W : -1, y > 0 && x < W - 1 ? i - W + 1 : -1]) {
        if (j < 0 || !label[j]) continue;
        const r = find(label[j]);
        if (!best) best = r;
        else if (r !== best) { const [a, b] = r < best ? [r, best] : [best, r]; parent[b] = a; best = a; }
      }
      if (!best) { best = parent.length; parent.push(best); }
      label[i] = best;
    }
  }
  const found = new Map();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!label[i]) continue;
      const id = label[i] = find(label[i]);
      const c = found.get(id);
      if (!c) found.set(id, { id, x0: x, y0: y, x1: x, y1: y, n: 1 });
      else { c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; c.y1 = y; }
    }
  }
  return { list: [...found.values()].map((c) => ({ ...c, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 })), label };
}

const median = (list, or = 0) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : or);
const union = (a, b) => ({ ...a, x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const gapX = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
const gapY = (a, b) => Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
const wide = (b) => b.x1 - b.x0;
const tall = (b) => b.y1 - b.y0;

// The long straight lines of one shape: rows and columns of pixels it nearly fills. `rest` is its ink outside them.
function rules(c, label, W) {
  const cols = new Uint32Array(c.w);
  const rows = new Uint32Array(c.h);
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (label[y * W + x] === c.id) { rows[y - c.y0]++; cols[x - c.x0]++; }
  const bands = (counts, need) => {
    const out = [];
    counts.forEach((n, i) => { if (n < need) return; const last = out[out.length - 1]; if (last && i - last[1] <= 2) last[1] = i; else out.push([i, i]); });
    return out;
  };
  const ys = bands(rows, c.w * 0.6);
  const xs = bands(cols, c.h * 0.6);
  let rest = 0;
  const on = (list, v) => list.some(([a, b]) => v >= a - 1 && v <= b + 1);
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (label[y * W + x] === c.id && !on(ys, y - c.y0) && !on(xs, x - c.x0)) rest++;
  return { ys: ys.map(([a, b]) => [c.y0 + a, c.y0 + b]), xs: xs.map(([a, b]) => [c.x0 + a, c.x0 + b]), rest: rest / c.n };
}

// Before OCR: what to paint white so the reader only meets text (drawings, and the lines of tables and frames), and the
// columns of the page. Boxes and columns in fractions.
export function beforeOcr(map) {
  const { W, H } = map;
  const { list, label } = components(map);
  const letters = list.filter((c) => c.h > H * 0.004 && c.h < H * 0.03 && c.n > 6);
  const em = median(letters.map((c) => c.h), H * 0.01) * 1.5;
  const erase = [];
  for (const c of list) {
    if (c.w > W * 0.9 && c.h > H * 0.8) continue;
    const line = c.h <= em * 0.35 && c.w > em * 4;
    const side = c.w <= em * 0.35 && c.h > em * 3;
    if (line || side) { erase.push(pick(c)); continue; }
    if (c.h < em * 2 && !(c.w > em * 8 && c.h > em * 1.4)) continue;
    const r = rules(c, label, W);
    if (r.rest < 0.35 && r.xs.length + r.ys.length >= 3) {
      erase.push(...r.ys.map(([a, b]) => ({ x0: c.x0, x1: c.x1, y0: a, y1: b })), ...r.xs.map(([a, b]) => ({ x0: a, x1: b, y0: c.y0, y1: c.y1 })));
    } else if (c.w > em * 1.6 || c.h > em * 3) erase.push(pick(c));
  }
  // A white strip down the middle with text at both sides is the gap between two columns.
  const counts = new Uint32Array(W);
  const rows = new Set();
  for (const c of letters) { for (let x = c.x0; x <= c.x1; x++) counts[x] += c.h; rows.add(Math.round(c.y0 / em)); }
  const height = rows.size * em;
  let best = null;
  for (let x = Math.round(W * 0.35); x < W * 0.65; x++) {
    let e = x;
    while (e < W * 0.65 && counts[e] < height * 0.05) e++;
    if (e - x > W * 0.012 && (!best || e - x > best[1] - best[0])) best = [x, e];
    x = Math.max(x, e);
  }
  const sum = (a, b) => { let n = 0; for (let x = a; x < b; x++) n += counts[x]; return n; };
  const left = best ? sum(0, best[0]) : 0;
  const right = best ? sum(best[1], W) : 0;
  const columns = best && Math.min(left, right) > Math.max(left, right) * 0.3 ? [[0, (best[0] + best[1]) / 2 / W], [(best[0] + best[1]) / 2 / W, 1]] : [[0, 1]];
  return { erase: erase.map((b) => ({ x: (b.x0 - 4) / W, y: (b.y0 - 4) / H, w: (b.x1 - b.x0 + 9) / W, h: (b.y1 - b.y0 + 9) / H })), columns };
}

export const OPTION_START = /^\(?([A-D])\s*[.)](?=\s|\S|$)/;
const NUMBER_START = /^(pregunta\s+)?\d{1,3}\s*[.)-]\s/i;
const words = (t) => t.split(/\s+/).filter(Boolean).length;

// The pictures and tables of a page and the text that is left for the questions. `lines` come from the PDF or from
// OCR; the ones printed inside a picture (axis labels, a map's names) go with the picture.
// Returns { figures: [{ box }], tables: [{ box, rows: [[lines]] }], lines }.
// `piece`: the map is a cut of a page, with no edges of paper nor page numbers.
export function pageParts(map, given, { piece = false } = {}) {
  // "C.      D." read as one line: a letter for each picture.
  const lines = given.flatMap((l) => (/^(\(?[A-D]\s*[.)]\s*){2,}$/.test(l.text) && l.parts?.length > 1
    ? l.parts.map((p) => ({ ...l, text: p.text.trim(), parts: [{ ...p, text: p.text.trim() }], box: { ...l.box, x: p.x0, w: p.x1 - p.x0 } })) : [l]));
  const { W, H } = map;
  const { list, label } = components(map);
  const size = median(lines.map((l) => l.box.h * H), H * 0.014);
  const text = withFractions(lines, { ...map, list }, size).map((l) => ({ l, x0: l.box.x * W, y0: l.box.y * H, x1: (l.box.x + l.box.w) * W, y1: (l.box.y + l.box.h) * H }));
  const em = median(text.map((t) => tall(t)), H * 0.014);
  const inText = (c) => text.some((t) => { const x = (c.x0 + c.x1) / 2; const y = (c.y0 + c.y1) / 2; return x >= t.x0 - em * 0.4 && x <= t.x1 + em * 0.4 && y >= t.y0 - em * 0.3 && y <= t.y1 + em * 0.35; });

  underline(map, text, em);
  // The page number and the tag it is printed on.
  for (const t of text) {
    if (piece || !/^\d{1,3}$/.test(t.l.text.trim()) || (t.y0 > H * 0.07 && t.y1 < H * 0.93)) continue;
    for (const c of list) if (c.w < em * 6 && c.h < em * 4 && gapX(c, t) === 0 && gapY(c, t) === 0) c.n = 0;
    t.mark = true;
  }
  const cell = optionCells(text, list, em, H);
  const shapes = [];
  const loose = [];
  const strokes = [];
  const tables = [];
  const frames = [];
  for (const c of list) {
    if (c.n < 3) continue;
    if (c.h <= em * 0.35 && c.w > em * 3) { if (!inText(c)) strokes.push(c); continue; }
    if (c.w <= em * 0.35 && c.h > em * 1.8) { if (c.h < H * 0.4) loose.push(c); continue; }
    const big = c.h > em * 1.8 || (c.w > em * 6 && c.h > em * 1.2);
    if (!big) {
      // A small box around a word, as in a diagram, is not a letter.
      const boxed = c.h > em * 1.3 && c.w > em * 1.6;
      if ((boxed || !inText(c)) && c.n > 6) loose.push(c);
      continue;
    }
    if (!piece && c.w > W * 0.9 && c.h > H * 0.8) continue; // the paper's edge or a page border
    if (c.w > em * 6 && c.h > em * 1.5) {
      const r = rules(c, label, W);
      const thin = [...r.ys, ...r.xs].every(([a, b]) => b - a < em * 0.5);
      if (thin && r.rest < 0.3 && r.xs.length >= 2 && r.ys.length >= 2) {
        const cells = (r.xs.length - 1) * (r.ys.length - 1);
        const inside = text.filter((t) => within(t, c));
        if (cells === 1) { if (inside.length) { frames.push(pick(c)); continue; } } // a frame around text: the text stays
        else {
          const words = inside.flatMap((t) => (t.l.parts ?? [{ text: t.l.text, x0: t.l.box.x, x1: t.l.box.x + t.l.box.w }]).map((p) => ({ p, t, x0: p.x0 * W, x1: p.x1 * W, y0: t.y0, y1: t.y1 })));
          const rows = r.ys.slice(1).map((y, i) => r.xs.slice(1).map((x, j) => byLine(words.filter((w) => within(w, { x0: r.xs[j][1], x1: x[0], y0: r.ys[i][1], y1: y[0] })))));
          const full = rows.flat().filter((x) => x.length).length;
          const drawn = list.some((k) => k !== c && k.h > em * 1.8 && k.w > em * 1.2 && within(k, c))
            || list.filter((k) => k !== c && k.n > 6 && within(k, c) && !inText(k)).length >= 4
            || rows.flat().filter((x) => x.length >= 3 && x.reduce((n, l) => n + l.text.length, 0) / x.length <= 4).length >= 2; // formulas of molecules
          if (!drawn && full >= Math.max(2, cells * 0.5) && rows.flat(2).reduce((n, l) => n + l.parts.length, 0) >= words.length * 0.95) { tables.push({ ...pick(c), rows, of: inside.map((t) => t.l) }); continue; }
        }
      }
    }
    shapes.push(pick(c));
  }

  // Boxes with text side by side, joined by arrows, are a diagram: a picture.
  for (const f of frames) {
    // One of a diagram's boxes, touched by its lines.
    if (text.filter((t) => within(t, f)).reduce((n, t) => n + words(t.l.text), 0) <= 12 && [...shapes, ...loose].some((s) => gapX(s, f) < em * 0.5 && gapY(s, f) < em * 0.5 && !within(s, f) && !within(f, s))) { shapes.push(f); continue; }
    if (frames.some((o) => o !== f && gapY(o, f) === 0 && gapX(o, f) > 0 && gapX(o, f) < em * 4)) shapes.push({ ...f, flow: true });
  }

  // Shapes and stray marks that nearly touch are one picture.
  let groups = shapes.map((s) => ({ ...s, big: true }));
  groups.push(...loose.filter((c) => !tables.some((t) => within(c, t))).map((c) => ({ ...pick(c), marks: 1 })));
  const apart = (a, b) => cell(a) !== cell(b);
  groups = merge(groups, em * 1.1, em * 0.9, apart);
  if (groups.some((g) => g.flow)) groups = merge(groups, 0, 0, (a, b) => apart(a, b) || !(a.flow && b.flow), em * 4);
  const hasSize = (g) => (wide(g) >= em * 2.2 && tall(g) >= em * 1.6) || (wide(g) >= em * 1.2 && tall(g) >= em * 3);
  let pics = groups.filter((g) => (g.big || (g.marks ?? 0) >= 8) && hasSize(g));
  // Three or more level rules of one width, with text between them, are a table without side lines: kept as a picture.
  for (const box of ruledTables(strokes, em)) if (text.some((t) => within(t, box)) && !tables.some((t) => within(box, t))) pics.push({ ...box, ruled: true });
  for (const s of strokes) {
    const g = pics.find((p) => gapX(p, s) < em && gapY(p, s) < em && wide(s) <= wide(p) * 1.25);
    if (g) Object.assign(g, union(g, s));
  }

  const taken = new Set(tables.flatMap((t) => t.of));
  for (let turn = 0; turn < 3; turn++) {
    for (const p of pics) {
      for (const t of text) {
        if (taken.has(t.l) || t.mark || /^\(?[A-D]\s*[.)]$/.test(t.l.text) || apart(p, t)) continue;
        const near = { x0: p.x0 - em * 0.3, y0: p.y0 - em * 0.3, x1: p.x1 + em * 0.3, y1: p.y1 + em * 0.3 };
        if (within(t, near) || (!OPTION_START.test(t.l.text) && isLabel(t, p, text, em))) { taken.add(t.l); Object.assign(p, union(p, t)); }
      }
    }
    pics = merge(pics, em * 0.5, em * 0.3, apart);
  }
  // Pieces side by side, almost touching, are one picture.
  pics = merge(pics, em * 1.5, 0, apart);
  // A "picture" that swallowed most of the page's text was a page of text.
  const all = lines.reduce((n, l) => n + l.text.length, 0) || 1;
  const kept = pics.filter((p) => {
    const eaten = text.filter((t) => taken.has(t.l) && within(t, p));
    const size = eaten.reduce((n, t) => n + t.l.text.length, 0);
    if (size > 500 && size > all * 0.6) { eaten.forEach((t) => taken.delete(t.l)); return false; }
    return true;
  });
  const frac = (b) => ({ x: Math.max(0, b.x0 - 2) / W, y: Math.max(0, b.y0 - 2) / H, w: Math.min(W, b.x1 + 3) / W - Math.max(0, b.x0 - 2) / W, h: Math.min(H, b.y1 + 3) / H - Math.max(0, b.y0 - 2) / H });
  return { figures: kept.map((p) => ({ box: frac(p) })), tables: tables.map((t) => ({ box: frac(t), rows: t.rows })), lines: text.filter((t) => !taken.has(t.l) && !t.l.turned).flatMap((t) => outside(t, kept, W)), em: em / H };
}

const pick = ({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 });
const within = (a, b) => { const x = (a.x0 + a.x1) / 2; const y = (a.y0 + a.y1) / 2; return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; };

// The words of a cell, back in their lines.
function byLine(words) {
  const out = new Map();
  for (const w of words) { if (!out.has(w.t)) out.set(w.t, []); out.get(w.t).push(w.p); }
  return [...out].map(([t, parts]) => ({ ...t.l, parts, text: parts.map((p) => p.text).join("").trim() }));
}

// OCR reads letters in a drawing on the same row as the text beside it: only the words outside the pictures stay.
function outside(t, pics, W) {
  const on = pics.filter((p) => gapX(p, t) === 0 && p.y0 < (t.y0 + t.y1) / 2 && p.y1 > (t.y0 + t.y1) / 2);
  if (!on.length || !t.l.parts || t.l.parts.some((p) => p.y != null || p.text.includes(TEX_OPEN))) return [t.l];
  const out = [];
  let cur = [];
  const push = () => { if (cur.length) cur[0] = { ...cur[0], text: cur[0].text.trimStart() }; if (cur.length) out.push({ ...t.l, parts: cur, text: cur.map((p) => p.text).join("").trim(), box: { ...t.l.box, x: cur[0].x0, w: cur[cur.length - 1].x1 - cur[0].x0 } }); cur = []; };
  for (const p of t.l.parts) { const x = ((p.x0 + p.x1) / 2) * W; if (on.some((b) => x >= b.x0 - 2 && x <= b.x1 + 2)) push(); else cur.push(p); }
  push();
  return out.filter((l) => l.text);
}

function merge(list, dx, dy, apart = () => false, side = 0) {
  const out = list.map((g) => ({ ...g }));
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = out.length - 1; j > i; j--) {
        if (gapX(out[i], out[j]) > (side || dx) || gapY(out[i], out[j]) > dy || apart(out[i], out[j])) continue;
        out[i] = { ...union(out[i], out[j]), big: out[i].big || out[j].big, flow: out[i].flow || out[j].flow, ruled: out[i].ruled || out[j].ruled, marks: (out[i].marks ?? 0) + (out[j].marks ?? 0) };
        out.splice(j, 1);
        again = true;
      }
    }
  }
  return out;
}

// When the options are pictures the letters stand alone, and the space around them is a grid: what is in one square of it
// never joins what is in the next. Gives the square of a box (null outside every grid).
function optionCells(text, list, em, H) {
  const lone = text.filter((t) => /^\(?[A-D](\s*[.)](\s*\S{1,2})?)?$/.test(t.l.text)).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const letter = (t) => /[A-D]/.exec(t.l.text)[0];
  const grids = [];
  for (const a of lone.filter((t) => letter(t) === "A")) {
    const end = Math.min(H, ...lone.filter((t) => letter(t) === "A" && t.y0 > a.y0 + em).map((t) => t.y0), ...text.filter((t) => t.y0 > a.y0 && /^pregunta\b/i.test(t.l.text)).map((t) => t.y0));
    const set = ["A", "B", "C", "D"].map((l) => (l === "A" ? a : lone.find((t) => letter(t) === l && t.y0 > a.y0 - em && t.y0 < end))).filter(Boolean);
    if (set.length < 3) continue;
    set.forEach((t) => { t.mark = true; });
    const steps = (list, near) => list.sort((x, y) => x - y).filter((v, i, l) => !i || v - l[i - 1] > near);
    const xs = steps(set.map((t) => t.x0), em * 2);
    const ys = steps(set.map((t) => t.y0), em * 1.5);
    const shapes = [...list.filter((c) => c.n > 2 && !(c.w > em * 25 && c.h < em * 0.4)), ...text.filter((t) => !t.mark)].filter((s) => s.y1 > a.y0 - em && s.y0 < end);
    // The cut goes through the middle of the widest strip that crosses the fewest things.
    const best = (from, to, p, q) => {
      let win = { n: Infinity, len: 0, v: to };
      let run = null;
      for (let v = Math.round(from); v <= to; v++) {
        const n = shapes.filter((s) => s[p] <= v && s[q] >= v).length;
        run = run && run.n === n ? { n, len: run.len + 1, v } : { n, len: 1, v };
        if (n < win.n || (n === win.n && run.len >= win.len)) win = run;
      }
      return win.v - win.len / 2;
    };
    const rows = ys.slice(1).map((y, i) => best(ys[i] + em * 2, y - 1, "y0", "y1"));
    const cols = xs.slice(1).map((x, i) => best(xs[i] + em * 2, x - 1, "x0", "x1"));
    grids.push({ from: a.y0 - em * 0.8, to: end, rows, cols });
  }
  return (b) => {
    const x = (b.x0 + b.x1) / 2;
    const y = (b.y0 + b.y1) / 2;
    const i = grids.findIndex((g) => y > g.from && y < g.to);
    return i < 0 ? null : `${i} ${grids[i].rows.filter((v) => v < y).length} ${grids[i].cols.filter((v) => v < x).length}`;
  };
}

function ruledTables(strokes, em) {
  // Pieces of one rule, cut at each column, count as one.
  const lines = merge(strokes.map(pick), em * 1.2, em * 0.2).filter((s) => wide(s) > em * 8).sort((a, b) => a.y0 - b.y0);
  const out = [];
  for (const s of lines) {
    const t = out.find((g) => Math.abs(g.x0 - s.x0) < em && Math.abs(g.x1 - s.x1) < em && s.y0 - g.y1 < em * 7);
    if (t) { Object.assign(t, union(t, s)); t.count++; } else out.push({ ...s, count: 1 });
  }
  return out.filter((t) => t.count >= 3);
}

// Short text beside a picture that belongs to it: the numbers of an axis, its title, a caption.
function isLabel(t, p, text, em) {
  const s = t.l.text.trim();
  // Its caption, and the lone letters and numbers around it.
  if (/^(figura|tabla|gr[áa]fic[oa]|imagen|esquema|mapa)\s*[\dIVX]*\.?$/i.test(s) && gapX(t, p) < em * 3 && gapY(t, p) < em * 1.2) return true;
  if (words(s) <= 2 && s.length <= 12 && gapX(t, p) < em * 0.8 && gapY(t, p) < em * 1.3 && !/[.:?;,]$/.test(s) && !text.some((o) => o !== t && Math.abs(o.y1 - t.y1) < em * 0.4 && gapX(o, t) < em * 3 && !within(o, p) && words(o.l.text) > 2)) return true;
  // Print clearly smaller than the page's text, right beside the picture, is part of it.
  if (tall(t) < em * 0.9 && words(s) <= 10 && gapX(t, p) < em * 0.5 && gapY(t, p) < em * 0.9 && !/^(tomado|adaptado|fuente|recuperado)\b/i.test(s)) return true;
  if (words(s) > 7 || /[.:?;,]$/.test(s) || NUMBER_START.test(s) || /^pregunta\b/i.test(s)) return false;
  const beside = gapY(t, p) === 0 && gapX(t, p) < em * 0.9 && wide(t) < Math.max(wide(p) * 0.5, em * 4);
  const cx = (t.x0 + t.x1) / 2;
  const above = gapX(t, p) === 0 && gapY(t, p) < em * 0.8 && cx > p.x0 && cx < p.x1 && t.x0 > p.x0 - em * 2 && t.x1 < p.x1 + em * 2;
  if (beside) return !text.some((o) => o !== t && gapX(o, t) === 0 && gapY(o, t) < em * 0.8 && words(o.l.text) > 8);
  if (!above) return false;
  // The last line of a paragraph sits under a longer one.
  return !text.some((o) => o !== t && !within(o, p) && gapX(o, t) === 0 && gapY(o, t) < em * 0.8 && words(o.l.text) > 7);
}

// Words with a line drawn right under them get `u`. A line that goes on past the text is the edge of a table or a rule.
function underline({ ink, W, H }, text, em) {
  for (const t of text) {
    if (!t.l.parts) continue;
    const base = t.l.base ? t.l.base * H : t.y1;
    const y0 = Math.ceil(base + 1);
    const sure = base + Math.max(1.5, em * 0.08); // above this, the feet of the letters may look like a line
    const y1 = Math.min(H - 1, Math.round(base + em * 0.25));
    const at = (x, y) => ink[y * W + Math.min(W - 1, Math.max(0, Math.round(x)))] === 1;
    const on = new Set();
    for (let y = y0; y <= y1; y++) {
      if (at(t.x0 - em * 0.6, y) || at(t.x1 + em * 0.6, y)) continue;
      t.l.parts.forEach((p, i) => {
        const a = Math.round(p.x0 * W);
        const b = Math.round(p.x1 * W);
        const inked = (v) => { let n = 0; for (let x = a; x < b; x++) if (at(x, v)) n++; return n; };
        const n = inked(y);
        if (b - a > em * 0.4 && n >= (b - a) * (y < sure ? 0.8 : 0.62) && (y >= sure || inked(y - 1) < (b - a) * 0.25)) on.add(i);
      });
    }
    if (on.size) t.l.parts = t.l.parts.map((p, i) => (on.has(i) ? { ...p, u: true } : p));
  }
}
