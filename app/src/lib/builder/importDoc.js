// The whole document in one go: reads every page (its own text, or OCR when it is a scan or a photo), cuts each picture
// and gives the questions ready to review. Runs in the browser: the file is not sent anywhere.
import { cropCanvas, encodeCrop, ocrLines, tiltOf, trimWhite, turned, whiten } from "./pdfSource.js";
import { beforeOcr, inkMap, pageParts } from "./pageParts.js";
import { readQuestions } from "./readQuestions.js";

const INK_WIDTH = 1000;

// Pages without text of their own: the ones that need OCR.
export async function scannedPages(doc) {
  if (doc.kind !== "pdf") return Array.from({ length: doc.count }, (_, i) => i + 1);
  const out = [];
  for (let n = 1; n <= doc.count; n++) if ((await doc.page(n).textLines()).length < 3) out.push(n);
  return out;
}

const small = (canvas) => {
  const c = document.createElement("canvas");
  const k = INK_WIDTH / canvas.width;
  c.width = INK_WIDTH;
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
