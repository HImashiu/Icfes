// The whole document in one go: reads every page (its own text, or OCR when it is a scan or a photo), cuts each picture
// and gives the questions ready to review. Runs in the browser: the file is not sent anywhere.
import { cropCanvas, encodeCrop, ocrLines, tiltOf, trimWhite, turned, whiten } from "./pdfSource.js";
import { beforeOcr, inkMap, pageParts } from "./pageParts.js";
import { readPiece, readQuestions } from "./readQuestions.js";

const INK_WIDTH = 1000;

// Pages without text of their own: the ones that need OCR.
export async function scannedPages(doc) {
  if (doc.kind !== "pdf") return Array.from({ length: doc.count }, (_, i) => i + 1);
  const out = [];
  for (let n = 1; n <= doc.count; n++) if ((await doc.page(n).textLines()).length < 3) out.push(n);
  return out;
}

const small = (canvas, width = INK_WIDTH) => {
  const c = document.createElement("canvas");
  const k = width / canvas.width;
  c.width = width;
  c.height = Math.round(canvas.height * k);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
};

// Only the text goes to the reader: drawings and table lines confuse it.
async function readScan(canvas, ink) {
  const { erase, columns } = beforeOcr(ink);
  const c = cropCanvas(canvas, { x: 0, y: 0, w: 1, h: 1 });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  for (const b of erase) ctx.fillRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height);
  return ocrLines(c, columns);
}

// `lines`: the page's own text; what falls inside the cut by a corner is wiped, so no half words show.
function picture(canvas, box, scan, lines = []) {
  const c = cropCanvas(canvas, box);
  const hit = lines.filter((l) => l.text.split(/\s+/).length > 2 && l.box.x < box.x + box.w && l.box.x + l.box.w > box.x && l.box.y < box.y + box.h && l.box.y + l.box.h > box.y);
  if (hit.length) {
    const ctx = c.getContext("2d");
    const k = c.width / box.w;
    const j = c.height / box.h;
    ctx.fillStyle = "#fff";
    for (const l of hit) {
      for (const p of l.parts ?? []) ctx.fillRect((p.x0 - box.x) * k - 2, (l.box.y + l.box.h * 0.08 - box.y) * j, (p.x1 - p.x0) * k + 4, l.box.h * 0.95 * j);
    }
  }
  if (scan) {
    const ctx = c.getContext("2d");
    ctx.putImageData(whiten(ctx.getImageData(0, 0, c.width, c.height), 200), 0, 0);
  }
  return encodeCrop(trimWhite(c), 1100);
}

// `pages`: numbers to read (all by default). `ocr`: the ones to read with OCR; any other scanned page is skipped.
// `stopped()` lets the person cancel between pages. Returns { questions, key } or null when cancelled.
export async function importDocument(doc, { pages, ocr = [], onProgress, stopped } = {}) {
  const list = pages ?? Array.from({ length: doc.count }, (_, i) => i + 1);
  const read = [];
  const tilts = new Map();
  for (const [i, n] of list.entries()) {
    if (stopped?.()) return null;
    const scan = ocr.includes(n);
    onProgress?.({ at: i + 1, of: list.length, page: n, scan });
    const page = doc.page(n);
    const text = scan ? null : await page.textLines();
    if (text && !text.length) continue;
    let canvas = await page.hires();
    let ink = inkMap(small(canvas));
    if (scan) {
      const tilt = tiltOf(ink);
      if (tilt) { tilts.set(n, tilt); canvas = turned(canvas, tilt); ink = inkMap(small(canvas)); }
    }
    const own = text ?? (await readScan(canvas, ink));
    const parts = pageParts(ink, own);
    const isScan = scan || doc.kind !== "pdf";
    read.push({ number: n, ocr: scan, raw: own, lines: parts.lines, tables: parts.tables, figures: parts.figures.map((f) => ({ ...f, url: picture(canvas, f.box, isScan, parts.lines) })) });
    page.release?.();
    await new Promise((r) => setTimeout(r)); // the page stays responsive
  }
  if (stopped?.()) return null;
  const out = readQuestions(read);
  // A picture made of several pieces is cut again as one.
  for (const q of out.questions) {
    for (const p of q.optionPictures) if (p && !p.url) {
      const pg = doc.page(p.page);
      const whole = await pg.hires();
      p.url = picture(tilts.has(p.page) ? turned(whole, tilts.get(p.page)) : whole, p.box, ocr.includes(p.page) || doc.kind !== "pdf");
      pg.release?.();
    }
  }
  return out;
}

// A scanned page or a photo, read once: its lines and how tilted it is. Every box drawn on it uses this.
const readPages = new WeakMap();
export function readPage(doc, n) {
  if (!readPages.has(doc)) readPages.set(doc, new Map());
  const pages = readPages.get(doc);
  if (!pages.has(n)) {
    pages.set(n, (async () => {
      const page = doc.page(n);
      const text = doc.kind === "pdf" ? await page.textLines() : [];
      let canvas = await page.hires();
      let ink = inkMap(small(canvas));
      if (text.length >= 3) return { lines: text, parts: pageParts(ink, text), tilt: 0, scan: false };
      const tilt = tiltOf(ink);
      if (tilt) { canvas = turned(canvas, tilt); ink = inkMap(small(canvas)); }
      const lines = await readScan(canvas, ink);
      return { lines, parts: pageParts(ink, lines), tilt, scan: true };
    })());
    pages.get(n).catch(() => pages.delete(n)); // tried again with the next box
  }
  return pages.get(n);
}

// One box drawn by hand on page `n`: its text with its format, its tables and its pictures, already cut. See readPiece.
// `image`: the box as a clean picture.
// `option`: the box is one option; its printed letter goes, from the picture too.
export async function readBox(doc, n, drawn, { option = false } = {}) {
  const { lines: own, parts: all, tilt, scan } = await readPage(doc, n);
  const page = doc.page(n);
  let whole = await page.hires();
  let box = drawn;
  if (tilt) {
    // The box was drawn on the tilted page: it moves with it.
    const a = (-tilt * Math.PI) / 180;
    const x = (drawn.x + drawn.w / 2 - 0.5) * whole.width;
    const y = (drawn.y + drawn.h / 2 - 0.5) * whole.height;
    box = { ...drawn, x: (x * Math.cos(a) - y * Math.sin(a)) / whole.width + 0.5 - drawn.w / 2, y: (x * Math.sin(a) + y * Math.cos(a)) / whole.height + 0.5 - drawn.h / 2 };
    whole = turned(whole, tilt);
  }
  const x0 = Math.max(0, box.x);
  const y0 = Math.max(0, box.y);
  box = { x: x0, y: y0, w: Math.min(1, box.x + box.w) - x0, h: Math.min(1, box.y + box.h) - y0 };
  const cutOf = (b, wiped) => picture(whole, b, scan, wiped);
  // What the whole page showed there, when no drawing or table is cut by the box: seen with its surroundings, it is read best.
  const share = (b) => (Math.max(0, Math.min(b.x + b.w, box.x + box.w) - Math.max(b.x, box.x)) * Math.max(0, Math.min(b.y + b.h, box.y + box.h) - Math.max(b.y, box.y))) / (b.w * b.h || 1);
  const drawings = [...all.figures, ...all.tables].map((f) => share(f.box)).filter((s) => s > 0.08);
  if (drawings.every((s) => s > 0.8)) {
    const words = all.lines.flatMap((l) => {
      const mid = l.box.y + l.box.h / 2;
      const parts = l.parts?.filter((p) => (p.x0 + p.x1) / 2 > box.x && (p.x0 + p.x1) / 2 < box.x + box.w) ?? [];
      if (mid < box.y || mid > box.y + box.h || !parts.length) return [];
      return [parts.length === l.parts.length ? l : { ...l, text: parts.map((p) => p.text).join("").trim(), parts, box: { ...l.box, x: parts[0].x0, w: parts[parts.length - 1].x1 - parts[0].x0 } }];
    });
    if (words.length || drawings.length) {
      const out = readPiece({
        number: n, lines: words, tables: all.tables.filter((t) => share(t.box) > 0.8),
        figures: all.figures.filter((f) => share(f.box) > 0.8).map((f) => ({ ...f, url: cutOf(f.box, all.lines) })),
      });
      for (const q of out.several ?? [out]) for (const p of q.optionPictures) if (p && !p.url) p.url = cutOf(p.box);
      const image = cutOf(box);
      page.release?.();
      return { ...out, image, scan };
    }
  }
  // Only the words inside the box: a line may go on into the next column.
  const x = (v) => (v - box.x) / box.w;
  const y = (v) => (v - box.y) / box.h;
  let lines = own.flatMap((l) => {
    const mid = l.box.y + l.box.h / 2;
    const parts = l.parts.filter((p) => (p.x0 + p.x1) / 2 > box.x && (p.x0 + p.x1) / 2 < box.x + box.w);
    const text = parts.map((p) => p.text).join("").trim();
    if (!text || mid < box.y || mid > box.y + box.h) return [];
    const from = Math.max(l.box.x, parts[0].x0);
    return [{ ...l, text, base: l.base == null ? undefined : y(l.base), box: { x: x(from), y: y(l.box.y), w: (parts[parts.length - 1].x1 - from) / box.w, h: l.box.h / box.h },
      parts: parts.map((p) => ({ ...p, x0: x(p.x0), x1: x(p.x1), ...(p.y != null ? { y: y(p.y), h: p.h / box.h } : {}) })) }];
  });
  const cut = cropCanvas(whole, box);
  // A line the box only touches is wiped, so its remains are not taken for a drawing.
  const ctx = cut.getContext("2d");
  ctx.fillStyle = "#fff";
  for (const l of own) {
    const mid = l.box.y + l.box.h / 2;
    if ((mid < box.y && l.box.y + l.box.h > box.y) || (mid > box.y + box.h && l.box.y < box.y + box.h)) ctx.fillRect(x(l.box.x) * cut.width - 2, y(l.box.y) * cut.height - 2, (l.box.w / box.w) * cut.width + 4, (l.box.h / box.h) * cut.height + 4);
  }
  const wide = Math.max(160, Math.round(INK_WIDTH * box.w));
  let ink = inkMap(small(cut, wide));
  if (option) {
    const first = lines.find((l) => /^\(?[A-D]\s*[.)]/i.test(l.text) && l.box.x < 0.3 && l.box.y < 0.35);
    const letter = first?.parts?.find((p) => p.text.trim());
    if (letter && /^\(?[A-D]\s*[.)]?$/i.test(letter.text.trim())) {
      ctx.fillRect((letter.x0 - 0.01) * cut.width, (first.box.y - 0.01) * cut.height, (letter.x1 - letter.x0 + 0.02) * cut.width, (first.box.h + 0.02) * cut.height);
      ink = inkMap(small(cut, wide));
      const rest = first.parts.slice(first.parts.indexOf(letter) + 1);
      const text = rest.map((p) => p.text).join("").replace(/^\s*[.)]\s*/, "").trim();
      lines = text ? lines.map((l) => (l === first ? { ...l, text, parts: rest, box: { ...l.box, x: rest[0].x0, w: l.box.x + l.box.w - rest[0].x0 } } : l)) : lines.filter((l) => l !== first);
    }
  }
  const parts = pageParts(ink, lines, { piece: true });
  // Back to page measures, which is what the reading of paragraphs and options expects.
  const back = (b) => ({ x: box.x + b.x * box.w, y: box.y + b.y * box.h, w: b.w * box.w, h: b.h * box.h });
  const line = (l) => ({ ...l, box: back(l.box), parts: l.parts?.map((p) => ({ ...p, x0: box.x + p.x0 * box.w, x1: box.x + p.x1 * box.w })) });
  const out = readPiece({
    number: n, lines: parts.lines.map(line),
    tables: parts.tables.map((t) => ({ box: back(t.box), rows: t.rows })),
    figures: parts.figures.map((f) => ({ box: back(f.box), url: picture(cut, f.box, scan, parts.lines) })),
  });
  for (const q of out.several ?? [out]) for (const p of q.optionPictures) if (p && !p.url) p.url = picture(cut, { x: (p.box.x - box.x) / box.w, y: (p.box.y - box.y) / box.h, w: p.box.w / box.w, h: p.box.h / box.h }, scan);
  page.release?.();
  return { ...out, image: picture(cut, { x: 0, y: 0, w: 1, h: 1 }, scan), scan };
}

// A question read from a document -> a draft. `newId` names its pictures.
export function draftOf(q, key, newId) {
  const figures = [];
  const place = (text, pictures, into) => pictures.reduce((t, p) => { const id = newId(); into.push({ id, url: p.url }); return t.replace(`[[figura:${p.id}]]`, `[[figura:${id}]]`); }, text);
  const both = place(`${q.stimulus}\u0000${q.stem}`, q.pictures, figures).split("\u0000");
  const out = {
    stimulus: both[0], stem: both[1], options: q.options, optionImages: q.optionPictures.map((p) => p?.url ?? null), figures,
    answer: key[q.number] ?? "", source: { page: q.page, box: q.box, number: q.number },
  };
  if (q.area) out.area = q.area;
  if (q.group) {
    if (!q.group.id) { const pics = []; q.group.source = place(q.group.text, q.group.pictures, pics); q.group.figures = pics; q.group.id = `g${newId()}`; }
    Object.assign(out, { groupId: q.group.id, groupText: q.group.source, groupFigures: q.group.figures });
  }
  return out;
}
