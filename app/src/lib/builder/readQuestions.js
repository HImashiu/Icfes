// From the parts of each page (text lines with their format, pictures, tables) to questions: where each one starts, its
// text, its options, the pictures of each, texts shared by several questions and the answer key. Pure.
import { OPTION_START } from "./pageParts.js";
import { TEX_CLOSE, TEX_OPEN } from "./fractions.js";
import { orderColumns } from "./pdfSource.js";

// ---- format --------------------------------------------------------------------------------------------------
const clean = (s) => s.replace(/\*/g, "&#42;").replace(/<(?=[A-Za-z/!])/g, "&lt;");
const formats = (p) => (p.v === "sup" ? "^" : p.v === "sub" ? "_" : "") + (p.i ? "i" : "") + (p.u ? "u" : "") + (p.b ? "b" : "");

// A line's words as exam text: **bold**, <em>, <u>, <sub>, <sup>.
export function richLine(line, { bold = true } = {}) {
  if (!line.parts?.length) return clean(line.text);
  const runs = [];
  // The letter of an option or the number of a question is often bold; it is not part of the text.
  const mark = /^\s*(?:\(?[A-Da-d]|\d{1,3})\s*[.)]/.exec(line.text)?.[0].length ?? 0;
  let at = 0;
  for (const p of line.parts) {
    const plain = at < mark;
    at += p.text.length;
    const f = plain ? "" : formats({ ...p, b: bold && p.b });
    const last = runs[runs.length - 1];
    if (last && (last.f === f || !p.text.trim())) last.t += p.text; else runs.push({ f, t: p.text });
  }
  return runs.map(({ f, t }) => {
    const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t);
    if (!core || !f) return clean(t);
    let s = clean(core);
    if (f.includes("_")) s = `<sub>${s}</sub>`;
    if (f.includes("^")) s = `<sup>${s}</sup>`;
    if (f.includes("u")) s = `<u>${s}</u>`;
    if (f.includes("i")) s = `<em>${s}</em>`;
    if (f.includes("b")) s = `**${s}**`;
    return lead + s + tail;
  }).join("").replace(/\s+/g, " ").trim();
}

// Format that goes on over a line break is one piece, not two.
const tidy = (s) => (s.includes(TEX_OPEN) ? s.replace(/\$/g, "&#36;").replaceAll(TEX_OPEN, "$").replaceAll(TEX_CLOSE, "$") : s)
  .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2")
  .replace(/\n/g, " ")
  .replace(/\*\* \*\*/g, " ").replace(/<\/em> <em>/g, " ").replace(/<\/u> <u>/g, " ")
  .replace(/[ \t]{2,}/g, " ").replace(/ +([,.;:?!)])/g, "$1").replace(/([¿¡(]) +/g, "$1").trim();

// ---- pages ---------------------------------------------------------------------------------------------------
const key = (t) => t.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
const same = (a, b) => Math.abs(a.x - b.x) < 0.015 && Math.abs(a.y - b.y) < 0.015 && Math.abs(a.w - b.w) < 0.03 && Math.abs(a.h - b.h) < 0.03;

// Page numbers, running titles and logos: what repeats at the same place on many pages.
export function withoutHeaders(pages) {
  const often = Math.max(2, Math.min(3, Math.ceil(pages.length / 2)));
  const edge = (b) => b.y + b.h < 0.12 || b.y > 0.88;
  const seen = new Map();
  for (const p of pages) for (const k of new Set(p.lines.filter((l) => edge(l.box)).map((l) => key(l.text)))) seen.set(k, (seen.get(k) ?? 0) + 1);
  return pages.map((p) => ({
    ...p,
    lines: p.lines.filter((l) => !(edge(l.box) && (seen.get(key(l.text)) >= often || /^[-–\s]*(p[áa]g(ina|\.)?\s*)?\d{1,3}(\s*(de|\/)\s*\d{1,3})?[-–\s]*$/i.test(l.text)))),
    figures: p.figures.filter((f) => pages.length < 2 || pages.filter((q) => q.figures.some((g) => same(f.box, g.box))).length < often),
  }));
}

// Everything on the pages in reading order, each with its place: page and column (`seg`), height, and distance to the
// left edge of its column.
export function readingOrder(pages) {
  const out = [];
  pages.forEach((p, n) => {
    const all = [...p.lines.map((line) => ({ kind: "text", line, text: line.text, box: line.box })), ...p.figures.map((f) => ({ kind: "figure", ...f })), ...p.tables.map((t) => ({ kind: "table", ...t }))];
    const cols = orderColumns(all.filter((e) => e.kind === "text"));
    const groups = [[], [], []];
    for (const e of all) groups[cols.of(e.box)].push(e);
    groups.forEach((g, c) => {
      const left = Math.min(...g.map((e) => e.box.x));
      for (const row of rowsOf(g)) for (const e of row) out.push({ ...e, page: p.number, seg: n * 3 + c, y: e.box.y, x: e.box.x - left, right: Math.max(...g.map((o) => o.box.x + o.box.w)) });
    });
  });
  return out;
}

// Things side by side are one row, read from left to right.
function rowsOf(list) {
  const rows = [];
  for (const e of [...list].sort((a, b) => a.box.y - b.box.y)) {
    const c = e.box.y + e.box.h / 2;
    const row = e.kind === "text" && rows.find((r) => r.text && Math.abs(r.c - c) < Math.min(r.h, e.box.h) * 0.5);
    if (row) row.list.push(e); else rows.push({ text: e.kind === "text", c, h: e.box.h, y: e.kind === "text" ? c : e.box.y + e.box.h * 0.25, list: [e] });
  }
  return rows.sort((a, b) => a.y - b.y).map((r) => r.list.sort((a, b) => a.box.x - b.box.x));
}

// ---- questions -----------------------------------------------------------------------------------------------
const TITLED = /^pregunta\s*(?:n[.°ºo]*\s*)?(\d{1,3})\b\s*[.:)-]?\s*/i;
const NUMBERED = /^(\d{1,3})\s*[.)-](?:\s+|$)/;
const SHARED = /\bpreguntas?\s+(?:de\s+la\s+)?(\d{1,3})\s*(?:a|al|y|e|hasta|-|–)\s*(?:la\s+)?(\d{1,3})\b/i;
const KEY_TITLE = /^(tabla\s+de\s+|hoja\s+de\s+)?(claves?|respuestas?|solucionario|answer key)\b/i;
const AREAS = [["Matemáticas", /^(prueba\s+(de\s+)?)?matem[áa]ticas$/i], ["Lectura crítica", /^(prueba\s+(de\s+)?)?lectura cr[íi]tica$/i], ["Sociales y ciudadanas", /^(prueba\s+(de\s+)?)?(ciencias\s+)?sociales(\s+y\s+(competencias\s+)?ciudadanas)?$/i], ["Ciencias naturales", /^(prueba\s+(de\s+)?)?ciencias naturales$/i], ["Inglés", /^(prueba\s+(de\s+)?)?ingl[ée]s$/i]];
const isKeyTitle = (e) => e.kind === "text" && KEY_TITLE.test(e.text) && e.text.split(/\s+/).length <= 6;

// Where each question starts: "Pregunta 7" titles when the document has them, else "7." in order. A numbered list
// inside a question is not a question: the next number counts once the options have passed, or at the same margin.
export function splitQuestions(items) {
  const titled = items.filter((e) => e.kind === "text" && TITLED.test(e.text)).length >= 2;
  const START = titled ? TITLED : NUMBERED;
  const withOptions = items.filter((e) => e.kind === "text" && OPTION_START.test(e.text)).length >= 4;
  let found = [];
  let shared = null;
  let cur = null;
  let area = null;
  const keyLines = [];
  let inKey = false;
  items.forEach((e, i) => {
    if (e.kind === "text") {
      const name = AREAS.find(([, rx]) => rx.test(e.text.trim()));
      if (name && (!cur || cur.options)) { [area] = name; return; }
      if (isKeyTitle(e) && found.length) inKey = true;
      if (inKey) { keyLines.push(e); if (!TITLED.test(e.text)) return; }
      const m = START.exec(e.text);
      const n = m ? Number(m[1]) : null;
      if (n != null) {
        const next = cur ? cur.number + 1 : null;
        const aligned = cur && Math.abs(e.x - cur.x) < 0.012;
        const fresh = n === 1 && cur && !found.some((q) => q.options); // the numbered list was the instructions
        const first = cur == null && (titled || !withOptions || items.slice(i + 1, i + 60).some((o) => o.kind === "text" && OPTION_START.test(o.text)));
        const goes = titled ? !inKey && !found.some((q) => q.number === n) : fresh || first || (n === next && (cur.options || aligned)) || (n > next && n <= next + 2 && cur.options);
        if (goes) {
          if (fresh) found = [];
          cur = { number: n, page: e.page, x: e.x, area, options: false, group: shared && n >= shared.from && n <= shared.to ? shared : null, items: [{ ...e, skip: m[0].length }] };
          if (shared && n > shared.to) shared = null;
          found.push(cur);
          return;
        }
      }
      const g = SHARED.exec(e.text);
      if (g && (!cur || cur.options || /^(responda|conteste|resuelva)\b/i.test(e.text))) {
        const from = Number(g[1]);
        const to = Number(g[2]);
        if (to > from && to - from <= 12 && from > (cur?.number ?? 0)) { shared = { from, to, open: true, title: e, items: [] }; return; }
      }
      if (OPTION_START.exec(e.text)?.[1] === "B" && cur && !shared?.open) cur.options = true;
    } else if (inKey) return;
    if (shared?.open && !(cur && cur.number >= shared.from)) {
      // The title may take two lines: «… de acuerdo con / la siguiente información».
      const title = e.kind === "text" && !shared.items.length && !/[.:]$/.test(shared.title.text) && e.text.split(/\s+/).length <= 8 && /(informaci[óo]n|textos?|gr[áa]fic[oa]s?|tablas?|figuras?|situaci[óo]n|im[áa]gen(es)?)[.:]?$/i.test(e.text);
      if (title) shared.title = { ...e, text: `${e.text}.` }; else shared.items.push(e);
      return;
    }
    if (cur) cur.items.push(e);
  });
  return { found, keyLines };
}

const LETTER = ["A", "B", "C", "D"];
// "A. 3   B. 5   C. 7" on one line: one piece per option.
function splitLine(e) {
  if (e.kind !== "text" || !e.line.parts || !OPTION_START.test(e.text)) return [e];
  const out = [];
  let want = LETTER.indexOf(OPTION_START.exec(e.text)[1]) + 1;
  let cur = [];
  const push = () => { cur[0] = { ...cur[0], text: cur[0].text.trimStart() }; const text = cur.map((p) => p.text).join("").trim(); out.push({ ...e, text, line: { ...e.line, text, parts: cur }, x: e.x + cur[0].x0 - e.box.x, box: { ...e.box, x: cur[0].x0, w: cur[cur.length - 1].x1 - cur[0].x0 } }); };
  for (const p of e.line.parts) {
    if (cur.length && want < 4 && new RegExp(`^\\s*\\(?${LETTER[want]}\\s*[.)](\\s|$|\\S)`).test(p.text)) { push(); cur = []; want++; }
    cur.push(p);
  }
  push();
  return out;
}

// The four letters of a question: the last A with a B, C and D after it.
function optionMarks(items) {
  const at = items.map((e, i) => ({ e, i, l: e.kind === "text" && !e.skip ? (OPTION_START.exec(e.text)?.[1] ?? (/^([a-d])[.)]\s/.exec(e.text)?.[1] ?? /^([A-D])$/.exec(e.text)?.[1])?.toUpperCase()) : null })).filter((m) => m.l);
  let best = [];
  for (let k = at.length - 1; k >= 0; k--) {
    if (at[k].l !== "A") continue;
    const set = [at[k]];
    for (const l of ["B", "C", "D"]) { const m = at.slice(k + 1).find((o) => o.l === l && !set.includes(o)); if (m) set.push(m); }
    if (set.length > best.length) best = set;
    if (best.length === 4) break;
  }
  // OCR reads a letter wrong now and then ("8." for "B."): the line at the same margin between the other two.
  if (best.length === 3) {
    const lost = LETTER.find((l) => !best.some((m) => m.l === l));
    const before = best.filter((m) => m.l < lost).pop();
    const after = best.find((m) => m.l > lost);
    const i = items.findIndex((e, j) => e.kind === "text" && j > (before?.i ?? Infinity) && (!after || j < after.i) && Math.abs(e.x - before?.e.x) < 0.015 && /^\S{1,2}[.)]?(\s|$)/.test(e.text));
    if (i >= 0) best.push({ e: items[i], i, l: lost, wrong: true });
  }
  return best.length >= 2 ? best.sort((a, b) => a.i - b.i) : [];
}

// Lines to paragraphs, with the pictures and tables where they were. `lead` is the usual step between lines.
function blocks(items, opts) {
  const texts = items.filter((e) => e.kind === "text");
  const steps = texts.slice(1).map((e, i) => (e.seg === texts[i].seg ? e.box.y + e.box.h - texts[i].box.y - texts[i].box.h : 0)).filter((v) => v > 0.004).sort((a, b) => a - b);
  const lead = Math.min(steps[Math.floor(steps.length * 0.35)] ?? 0.02, (texts[0]?.box.h ?? 0.016) * 1.9);
  const out = [];
  let para = null;
  let prev = null;
  for (const e of items) {
    if (e.kind !== "text") { out.push(e); para = null; prev = null; continue; }
    const src = richLine(e.skip ? cutStart(e) : e.line, opts);
    if (!src) continue;
    const row = prev && prev.seg === e.seg && Math.abs(prev.box.y + prev.box.h / 2 - e.box.y - e.box.h / 2) < e.box.h * 0.5;
    const step = prev && prev.seg === e.seg ? e.box.y + e.box.h - prev.box.y - prev.box.h : null;
    const ends = prev && /[.:?!”"»)]$/.test(prev.text.trim());
    const short = prev && prev.right - (prev.box.x + prev.box.w) > 0.12;
    const item = /^([•·▪●○-]|\d{1,2}[.)]|[IVX]{1,4}[.)])\s/.test(e.text) || /^(tomado|adaptado|fuente|recuperado|elaborado)\b/i.test(e.text);
    const breaks = !para || (!row && (item || (step == null ? ends : step > lead * 1.4 || (ends && short))));
    if (breaks) { para = { kind: "para", src, list: [e] }; out.push(para); } else { para.src += (row ? " " : "\n") + src; para.list.push(e); }
    prev = e;
  }
  return out.map((b) => (b.kind === "para" ? { ...b, src: tidy(b.src) } : b));
}

function cutStart(e) {
  let left = e.skip;
  const parts = (e.line.parts ?? [{ text: e.line.text }]).map((p) => { const cut = Math.min(left, p.text.length); left -= cut; return { ...p, text: p.text.slice(cut) }; }).filter((p) => p.text);
  return { ...e.line, text: parts.map((p) => p.text).join("").trim(), parts };
}

const cell = (lines, opts) => tidy(lines.map((l) => richLine(l, opts)).join("\n"));
export const tableSource = (t, opts) => `<table class="exam-table"><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${cell(c, opts)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

// Paragraph shape: sources, centred or right-aligned lines, quotes with their own margins, lists.
function paraSource(b, opts) {
  const { src, list } = b;
  const e = list[0];
  if (/^(tomado|adaptado|fuente|recuperado|elaborado)\b/i.test(e.text)) return `<p class="fuente">${src}</p>`;
  const l = Math.min(...list.map((o) => o.x));
  const r = Math.min(...list.map((o) => o.right - o.box.x - o.box.w));
  if (list.length <= 2 && l > 0.08 && Math.abs(l - r) < 0.03) return `<p style="text-align:center">${src}</p>`;
  if (list.length >= 3 && l > 0.035 && r > 0.02 && opts.quotes) return `<div class="cita">${src}</div>`;
  return src;
}
function join(list) {
  const out = [];
  for (const s of list) {
    const m = /^[•·▪●○]\s*([\s\S]+)$/.exec(s);
    const last = out[out.length - 1];
    if (m && last?.startsWith("<ul>")) out[out.length - 1] = last.replace(/<\/ul>$/, `<li>${m[1]}</li></ul>`);
    else out.push(m ? `<ul><li>${m[1]}</li></ul>` : s);
  }
  return out.join("\n\n");
}

const SENTENCE = /[.?!:]\s+[^.?!:]*[?:.]?$/;

function lastFour(items) {
  let from = items.length;
  while (from > 0 && (items[from - 1].kind === "figure" || (items[from - 1].kind === "text" && !items[from - 1].skip && items[from - 1].text.replace(/[^\p{L}\d]/gu, "").length <= 3))) from--;
  const pics = items.slice(from).filter((e) => e.kind === "figure");
  if (pics.length !== 4 || !from) return null;
  const row = (e) => pics.find((o) => o.seg === e.seg && Math.min(o.y + o.box.h, e.y + e.box.h) - Math.max(o.y, e.y) > Math.min(o.box.h, e.box.h) * 0.5);
  return { from, pics: [...pics].sort((a, b) => a.seg - b.seg || (row(a) === row(b) ? a.x - b.x : a.y - b.y)) };
}

// How far a picture is from an option's letter, which goes at its left or above it.
const far = (m, p) => (m.x > p.x + p.box.w * 0.6 ? 1 : Math.max(0, p.x - m.x - 0.03))
  + 1.3 * Math.max(0, p.y - m.y - m.box.h, m.y - p.y - p.box.h) + (m.y + m.box.h / 2 > p.y + p.box.h + m.box.h ? 0.03 : 0);

function readOne(q, opts) {
  let items = q.items.flatMap(splitLine);
  let marks = optionMarks(items);
  // Pictures of the options often start a little above their letter.
  if (marks.length) {
    const [a] = marks;
    const level = (e) => e.kind !== "text" && e.seg === a.e.seg && e.y + e.box.h > a.e.y - a.e.box.h * 0.2 && e.x + e.box.w * 0.6 > a.e.x;
    const up = items.slice(0, a.i).filter(level);
    if (up.length) { items = [...items.slice(0, a.i).filter((e) => !level(e)), a.e, ...up, ...items.slice(a.i + 1)]; marks = optionMarks(items); }
  }
  // Four pictures at the end and letters that could not be read: the pictures are the options, in order.
  const drawn = marks.length < 4 ? lastFour(items) : null;
  if (drawn) { items = items.slice(0, drawn.from); marks = []; }
  const first = marks[0]?.i ?? items.length;
  const pictures = [];
  const place = (e) => { const id = `p${pictures.length}`; pictures.push({ id, page: e.page, box: e.box, url: e.url }); return `[[figura:${id}]]`; };
  const body = blocks(items.slice(0, first), opts);
  const src = (b) => (b.kind === "para" ? paraSource(b, opts) : b.kind === "table" ? tableSource(b, opts) : place(b));
  const lastText = body.map((b) => b.kind).lastIndexOf("para");
  const sources = body.map(src);
  let stimulus = join(sources.slice(0, Math.max(lastText, 0)));
  let stem = join(sources.slice(Math.max(lastText, 0)));
  if (body.length === 1 && lastText === 0 && stem.length > 320) {
    const cut = stem.slice(0, -1).search(SENTENCE);
    if (cut > 0) { stimulus = stem.slice(0, cut + 1).trim(); stem = stem.slice(cut + 1).trim(); }
  }

  const own = Object.fromEntries(marks.map((m) => [m.l, { lines: [{ ...m.e, skip: (m.wrong ? /^\S{1,2}[.)]?\s*/ : /^\(?[A-Da-d]\s*[.)]?\s*/).exec(m.e.text)[0].length }], pics: [] }]));
  let low = null;
  for (let i = first; i < items.length && marks.length; i++) {
    const e = items[i];
    const mark = marks.find((m) => m.i === i);
    if (mark) { low = e; continue; }
    const pic = e.kind !== "text";
    if (!pic && low && (e.seg !== low.seg ? /[.?!]$/.test(low.text) : e.y - low.y > e.box.h * 3.2)) break; // text after the last option is something else
    const to = pic
      ? marks.filter((m) => m.e.seg === e.seg).sort((a, b) => far(a.e, e) - far(b.e, e))[0] ?? marks[marks.length - 1]
      : marks.filter((m) => m.e.x <= e.x + 0.02 && (m.e.seg < e.seg || (m.e.seg === e.seg && m.e.y <= e.y + e.box.h * 0.6)))
        .sort((a, b) => b.e.seg - a.e.seg || (Math.abs(a.e.y - b.e.y) > e.box.h * 0.6 ? b.e.y - a.e.y : b.e.x - a.e.x))[0] ?? marks[marks.length - 1];
    if (pic) own[to.l].pics.push(e); else { own[to.l].lines.push(e); low = e; }
  }
  // The letter's own line may carry the first label of its picture ("A.  y").
  for (const l of LETTER) if (own[l]?.pics.length && /^\(?[A-D]\s*[.)]?\s*\S{1,2}$/.test(own[l].lines[0].text)) own[l].lines[0] = { ...own[l].lines[0], skip: own[l].lines[0].text.length };
  const options = LETTER.map((l) => (own[l] ? tidy(own[l].lines.map((e) => richLine(e.skip ? cutStart(e) : e.line, opts)).filter(Boolean).join("\n")) : ""));
  const optionPictures = LETTER.map((l) => {
    const p = drawn ? [drawn.pics[LETTER.indexOf(l)]] : own[l]?.pics;
    if (!p?.length) return null;
    const same = p.filter((e) => e.page === p[0].page);
    // What is printed beside the picture, on its same height, goes with it.
    for (const e of own[l]?.lines ?? []) {
      const h = Math.max(...same.map((o) => o.box.y + o.box.h));
      if (e.skip || e.page !== p[0].page || e.text.split(/\s+/).length > 5 || e.box.y < Math.min(...same.map((o) => o.box.y)) - 0.02 || e.box.y + e.box.h > h + 0.02) continue;
      same.push(e);
      options[LETTER.indexOf(l)] = "";
    }
    const x = Math.min(...same.map((e) => e.box.x));
    const y = Math.min(...same.map((e) => e.box.y));
    return { page: p[0].page, url: same.length === 1 ? same[0].url : null, box: { x, y, w: Math.max(...same.map((e) => e.box.x + e.box.w)) - x, h: Math.max(...same.map((e) => e.box.y + e.box.h)) - y } };
  });
  // An option that is only a picture keeps no stray marks read inside it.
  options.forEach((t, i) => { if (optionPictures[i] && (!/[\p{L}\d]/u.test(t) || t === LETTER[i])) options[i] = ""; });
  return { number: q.number, page: q.page, box: spanOf(q), area: q.area, group: q.group, stimulus, stem, options, pictures, optionPictures };
}

function spanOf(q) {
  const on = q.items.filter((e) => e.page === q.page && e.seg === q.items[0].seg).map((e) => e.box);
  const x = Math.min(...on.map((b) => b.x)) - 0.01;
  const y = Math.min(...on.map((b) => b.y)) - 0.006;
  return { x: Math.max(0, x), y: Math.max(0, y), w: Math.min(1, Math.max(...on.map((b) => b.x + b.w)) + 0.01 - x), h: Math.min(1, Math.max(...on.map((b) => b.y + b.h)) + 0.006 - y) };
}

// The answer key: "1. B  2. D" in a row, or a table with the number at the left and the letter at the right of a row.
export function readKey(lines, numbers, ocr = false) {
  const out = {};
  // On a scan the reader takes B for 8 and C for a euro sign.
  if (ocr) lines = lines.map((e) => ({ ...e, text: e.text.replace(/(\d\s*[.):=-]\s*)8(?!\d)/g, "$1B").replace(/€/g, "C").replace(/(?<=[A-D])(?=\d)/g, " ") }));
  for (const e of lines) for (const m of e.text.matchAll(/(?:^|[\s,;|])(\d{1,3})\s*[.):=-]?\s*([A-D])(?![A-Za-zÁÉÍÓÚáéíóú])/g)) out[Number(m[1])] ??= m[2];
  const nums = lines.filter((e) => /^\d{1,3}[.)]?$/.test(e.text));
  for (const e of lines) {
    const letter = /^([A-D])$/.exec(e.text)?.[1];
    if (!letter) continue;
    const c = e.box.y + e.box.h / 2;
    const near = nums.filter((n) => n.page === e.page && n.box.x < e.box.x && Math.abs(n.box.y + n.box.h / 2 - c) < e.box.h * 1.3).sort((a, b) => Math.abs(a.box.y - e.box.y) - Math.abs(b.box.y - e.box.y) || b.box.x - a.box.x)[0];
    if (near) out[parseInt(near.text, 10)] ??= letter;
  }
  const got = Object.fromEntries(Object.entries(out).filter(([n]) => numbers.includes(Number(n))));
  return Object.keys(got).length >= Math.max(2, numbers.length * 0.6) ? got : {};
}

// What one box drawn on a page holds: a whole question (`full`), or a piece of it (then everything is in `stem`).
export function readPiece(page) {
  let items = readingOrder([page]);
  // Leftovers of the question before ("D. Jueves" above "2. …") and the heading of the next group are not part of it.
  const starts = items.findIndex((e) => e.kind === "text" && (TITLED.test(e.text) || NUMBERED.test(e.text)));
  if (starts > 0 && items.slice(0, starts).every((e) => e.kind === "text") && /^\(?[A-D]\s*[.)]/.test(items[0].text)) items = items.slice(starts);
  const ends = items.findIndex((e, i) => i > 2 && e.kind === "text" && SHARED.test(e.text));
  if (ends > 0) items = items.slice(0, ends);
  const several = splitQuestions(items).found.filter((q) => q.options);
  const opts = { bold: true, quotes: false };
  if (several.length > 1) return { several: several.map((q) => readOne({ ...q, group: null }, opts)) };
  const at = items.findIndex((e) => e.kind === "text");
  const m = at >= 0 && (TITLED.exec(items[at].text) ?? NUMBERED.exec(items[at].text));
  if (m && items.length > at + 1) items[at] = { ...items[at], skip: m[0].length };
  const q = readOne({ number: 0, page: page.number, items, group: null }, opts);
  const filled = q.options.filter((o, i) => o || q.optionPictures[i]).length;
  if (filled >= 2) return { ...q, full: true };
  // Read again without looking for options: "A. Lunes" alone is a piece of text.
  const pictures = [];
  const text = join(blocks(items, opts).map((b) => (b.kind === "para" ? paraSource(b, opts) : b.kind === "table" ? tableSource(b, opts) : `[[figura:p${pictures.push({ id: `p${pictures.length}`, page: b.page, box: b.box, url: b.url }) - 1}]]`)));
  return { full: false, stimulus: "", stem: text, options: ["", "", "", ""], optionPictures: [null, null, null, null], pictures };
}

// `pages`: [{ number, lines, figures, tables, raw }], `raw` being every line of the page (the key may sit in a table).
export function readQuestions(pages) {
  const items = readingOrder(withoutHeaders(pages));
  const { found, keyLines } = splitQuestions(items);
  const parts = found.flatMap((q) => q.items).filter((e) => e.kind === "text").flatMap((e) => e.line.parts ?? []);
  const size = parts.reduce((n, p) => n + p.text.length, 0) || 1;
  const opts = { bold: parts.reduce((n, p) => n + (p.b ? p.text.length : 0), 0) / size < 0.6, quotes: true };
  const groups = new Map();
  const questions = found.map((q) => readOne(q, opts));
  for (const q of questions) {
    if (!q.group) continue;
    if (!groups.has(q.group)) {
      const pictures = [];
      const body = blocks(q.group.items, opts).map((b) => (b.kind === "para" ? paraSource(b, opts) : b.kind === "table" ? tableSource(b, opts) : `[[figura:g${pictures.push({ id: `g${pictures.length}`, page: b.page, box: b.box, url: b.url }) - 1}]]`));
      groups.set(q.group, { from: q.group.from, text: join(body), pictures });
    }
    q.group = groups.get(q.group);
  }
  const numbers = questions.map((q) => q.number);
  const from = keyLines[0];
  const all = pages.flatMap((p) => (p.raw ?? p.lines).map((l) => ({ text: l.text, box: l.box, page: p.number }))).filter((l) => from && (l.page > from.page || (l.page === from.page && l.box.y >= from.box.y - 0.005)));
  return { questions: questions.filter((q) => q.stem || q.options.some(Boolean) || q.pictures.length), key: readKey(all, numbers, pages.some((p) => p.ocr)) };
}
