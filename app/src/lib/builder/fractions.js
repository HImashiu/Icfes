// Fractions printed in a PDF come as loose numbers above and below a line. This puts each one back as a formula, in the
// line of text it belongs to. Pure: marks of the page (`list`, in pixels) and text lines in, text lines out.
export const TEX_OPEN = "\uE000";
export const TEX_CLOSE = "\uE001";

const NAMES = /^(sen|sin|cos|tan|cot|sec|csc|log|ln)$/;
const one = (s) => s
  .replace(/−/g, "-").replace(/×/g, "\\times ").replace(/·/g, "\\cdot ").replace(/÷/g, "\\div ").replace(/π/g, "\\pi ").replace(/%/g, "\\%").replace(/[°º]/g, "^{\\circ}")
  .replace(/(^|[^\\\p{L}{])(\p{L}{2,})/gu, (m, a, w) => (NAMES.test(w) ? `${a}\\operatorname{${w}}` : `${a}\\text{${w}}`))
  .replace(/√\s*(\([^()]*\)|[\d.,]+|\p{L})?/gu, (m, v) => `\\sqrt{${(v ?? "").replace(/^\(|\)$/g, "")}}`);
const texOf = (parts) => parts.sort((a, b) => a.x0 - b.x0).map((o) => {
  const t = one(o.p.text.trim());
  return o.p.v === "sup" ? `^{${t}}` : o.p.v === "sub" ? `_{${t}}` : (/^\s/.test(o.p.text) ? " " : "") + t;
}).join("").replace(/\\sqrt\{\}\s*(\([^()]*\)|[\d.,]+|\p{L})/gu, (m, v) => `\\sqrt{${v.replace(/^\(|\)$/g, "")}}`).trim();

// The line of a fraction; a bracket that touches it makes them one mark, so its full rows are looked for.
function barOf(c, ink, W, em) {
  if (c.w < em * 0.4 || c.w > em * 10) return [];
  const thin = Math.max(3, em * 0.2);
  if (c.h <= thin) return [c];
  if (c.h > em * 1.6 || c.w < em * 1.2) return [];
  const rows = [];
  for (let y = c.y0; y <= c.y1; y++) { let n = 0; for (let x = c.x0; x <= c.x1; x++) n += ink[y * W + x]; if (n >= c.w * 0.9) rows.push(y); }
  if (!rows.length || rows[rows.length - 1] - rows[0] + 1 > thin) return [];
  return [{ ...c, y0: rows[0], y1: rows[rows.length - 1] }];
}

export function withFractions(lines, { ink, W, H, list }, em) {
  if (!lines.some((l) => l.parts?.some((p) => p.y != null))) return lines;
  const all = lines.flatMap((l) => (l.parts ?? []).filter((p) => p.y != null && p.text.trim()).map((p) => ({ p, l, x0: p.x0 * W, x1: p.x1 * W, base: p.y * H, h: p.h * H })));
  const bars = list.flatMap((c) => barOf(c, ink, W, em)).sort((a, b) => b.w - a.w);
  const used = new Set();
  const made = [];
  for (const c of bars) {
    const on = all.filter((o) => !used.has(o) && o.x0 >= c.x0 - em * 0.35 && o.x1 <= c.x1 + em * 0.35);
    const top = on.filter((o) => o.base <= c.y0 + 2 && o.base >= c.y0 - em * 0.55);
    const low = on.filter((o) => o.base - o.h * 0.72 >= c.y1 - 2 - em * 0.12 && o.base - o.h * 0.72 <= c.y1 + em * 0.5);
    if (!top.length || !low.length || [...top, ...low].some((o) => o.p.text.includes("$"))) continue;
    // An underlined word over the next line of a paragraph is not a fraction: there, one side has neighbours touching it.
    const crowd = (set) => all.some((o) => !set.includes(o) && Math.abs(o.base - set[0].base) < 2 && Math.max(o.x0 - c.x1, c.x0 - o.x1) < em * 0.5 && Math.max(o.x0 - c.x1, c.x0 - o.x1) > -em * 0.35);
    if (crowd(top) && crowd(low)) continue;
    [...top, ...low].forEach((o) => used.add(o));
    const h = Math.max(...top.map((o) => o.h));
    made.push({ p: { text: ` ${TEX_OPEN}\\dfrac{${texOf(top)}}{${texOf(low)}}${TEX_CLOSE}` }, from: [...top, ...low].map((o) => o.l), x0: c.x0, x1: c.x1, base: (c.y0 + c.y1) / 2 + h * 0.32, h });
  }
  if (!made.length) return lines;

  // Tall brackets drawn around a fraction.
  for (const c of list) {
    if (c.w > em * 0.8 || c.h < em * 1.5 || c.h > em * 4 || c.w < 3) continue;
    const mid = (c.y0 + c.y1) / 2;
    if (!made.some((f) => f.p.text.includes(TEX_OPEN) && Math.abs(f.base - f.h * 0.32 - mid) < em * 0.5 && Math.max(f.x0 - c.x1, c.x0 - f.x1) < em * 2.5)) continue;
    // Which way it opens: where its top end is. A straight line is not a bracket.
    let sum = 0;
    let n = 0;
    for (let y = c.y0; y <= c.y0 + 2; y++) for (let x = c.x0; x <= c.x1; x++) if (ink[y * W + x]) { sum += x; n++; }
    const lean = sum / (n || 1) - (c.x0 + c.x1) / 2;
    if (Math.abs(lean) < 0.8) continue;
    const left = lean > 0;
    const near = made.find((f) => f.p.text.includes(TEX_OPEN) && Math.abs(f.base - f.h * 0.32 - mid) < em * 0.5);
    made.push({ p: { text: left ? " (" : ")" }, from: [], x0: c.x0, x1: c.x1, base: near.base, h: near.h });
    c.n = 0; // written now: not part of any picture
  }

  // The lines that lost or gained something are put together again.
  const touched = new Set(made.flatMap((f) => f.from));
  for (const f of made) for (const o of all) if (!used.has(o) && Math.abs(o.base - f.base) < em * 0.35 && Math.max(o.x0 - f.x1, f.x0 - o.x1) < em * 2.5) touched.add(o.l);
  const left = [...all.filter((o) => touched.has(o.l) && !used.has(o)), ...made];
  const rows = [];
  for (const o of left.filter((o) => !o.p.v).sort((a, b) => a.base - b.base)) {
    const row = rows.find((r) => Math.abs(r.base - o.base) < em * 0.3);
    if (row) { row.list.push(o); if (!made.includes(o)) row.base = o.base; } else rows.push({ base: o.base, list: [o] });
  }
  const gap = (r, o) => Math.min(...r.list.map((e) => Math.max(o.x0 - e.x1, e.x0 - o.x1)));
  for (const o of left.filter((o) => o.p.v)) rows.filter((r) => Math.abs(r.base - o.base) < em).sort((a, b) => gap(a, o) - gap(b, o))[0]?.list.push(o);
  // A small letter up beside a bracket is its exponent.
  for (const r of [...rows]) {
    if (r.list.length !== 1 || r.list[0].p.text.trim().length > 2) continue;
    const [o] = r.list;
    const host = rows.find((q) => q !== r && q.base - r.base > em * 0.25 && q.base - r.base < em * 1.4 && q.list.some((e) => o.x0 - e.x1 > -em * 0.3 && o.x0 - e.x1 < em * 0.4 && /[)\uE001]$/.test(e.p.text)));
    if (host) { host.list.push({ ...o, p: { ...o.p, text: o.p.text.trim(), v: "sup" } }); rows.splice(rows.indexOf(r), 1); }
  }
  const out = lines.filter((l) => !touched.has(l));
  for (const r of rows) {
    let cur = null;
    const push = () => {
      if (!cur) return;
      const h = Math.max(...cur.map((o) => o.h));
      cur[0].p.text = cur[0].p.text.trimStart();
      out.push({ text: cur.map((o) => o.p.text).join("").replace(/\s+/g, " ").trim(), base: r.base / H, parts: cur.map((o) => o.p), box: { x: cur[0].x0 / W, y: (r.base - h) / H, w: (Math.max(...cur.map((o) => o.x1)) - cur[0].x0) / W, h: (h * 1.25) / H } });
    };
    for (const o of r.list.sort((a, b) => a.x0 - b.x0)) {
      const last = cur?.[cur.length - 1];
      const e = { ...o, p: { ...o.p, x0: o.x0 / W, x1: o.x1 / W } };
      if (last && o.x0 - last.x1 < o.h * 2.4) { if (o.x0 - last.x1 > o.h * 0.18 && !/^\s/.test(e.p.text) && !e.p.v) e.p.text = ` ${e.p.text}`; cur.push(e); } else { push(); cur = [e]; }
    }
    push();
  }
  return out.sort((a, b) => a.box.y - b.box.y);
}
