// The teacher's source document in the question builder: a PDF or photos of pages, read in the browser.
// PDFs are drawn by pdf.js and their text comes from the PDF itself; scanned pages and photos are read with OCR
// (Tesseract, loaded the first time it is needed). Boxes and lines are in page fractions (0..1), so they do not
// depend on the zoom.

let pdfjsPromise = null;
async function pdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist/legacy/build/pdf.min.mjs"),
      import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
  }
  return pdfjsPromise;
}

let ocrWorker = null;
// One Spanish OCR worker for the session. Its program and language data are served with the app (no CDN), and
// load the first time a scanned page or photo is read (about 6 MB, then cached by the browser).
async function ocr() {
  if (!ocrWorker) {
    ocrWorker = Promise.all([
      import("tesseract.js"),
      import("tesseract.js/dist/worker.min.js?url"),
      import("tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url"),
      import("@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz?url"),
    ]).then(([{ createWorker }, worker, core, spa]) => {
      const langPath = new URL(spa.default, window.location.href).href.replace(/\/spa\.traineddata\.gz$/, "");
      return createWorker("spa", 1, { workerPath: worker.default, corePath: core.default, langPath, gzip: true, workerBlobURL: false });
    });
    ocrWorker.catch(() => { ocrWorker = null; });
  }
  return ocrWorker;
}

const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

// Opens a PDF, or one or more images as the pages of one document.
export async function openSource(files) {
  const list = [...files];
  if (list.length === 1 && isPdf(list[0])) return openPdf(list[0]);
  const images = list.filter((f) => f.type.startsWith("image/"));
  if (!images.length) throw new Error("Elige un PDF o fotos (JPG, PNG) de las páginas.");
  return openImages(images);
}

async function openPdf(file) {
  const lib = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await lib.getDocument({ data, isEvalSupported: false }).promise;
  const cache = new Map();
  const page = (n) => {
    if (!cache.has(n)) cache.set(n, makePdfPage(lib, doc, n));
    return cache.get(n);
  };
  return { name: file.name, kind: "pdf", count: doc.numPages, page, close: () => doc.destroy() };
}

function makePdfPage(lib, doc, n) {
  const pagePromise = doc.getPage(n);
  let linesPromise = null;
  let hiRes = null;
  const p = {
    number: n,
    async size() {
      const pg = await pagePromise;
      const vp = pg.getViewport({ scale: 1 });
      return { width: vp.width, height: vp.height };
    },
    // Draws the page into `canvas` at `scale` (CSS pixels per PDF point times the device pixel ratio).
    async render(canvas, scale) {
      const pg = await pagePromise;
      const vp = pg.getViewport({ scale });
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const task = pg.render({ canvasContext: canvas.getContext("2d"), viewport: vp });
      await task.promise;
      return canvas;
    },
    // A sharp copy of the page (about 220 dpi) for crops and OCR.
    async hires() {
      if (!hiRes) hiRes = p.render(document.createElement("canvas"), 3);
      return hiRes;
    },
    // A long document would keep hundreds of megabytes of page images.
    release() { hiRes = null; },
    // Text lines of the page from the PDF's own text; an empty list on a scanned page.
    async textLines() {
      if (!linesPromise) {
        linesPromise = (async () => {
          const pg = await pagePromise;
          const vp = pg.getViewport({ scale: 1 });
          const content = await pg.getTextContent();
          const fonts = await fontStyles(pg, new Set(content.items.map((it) => it.fontName).filter(Boolean)));
          const items = content.items
            .filter((it) => it.str && it.str.trim())
            .map((it) => {
              const t = lib.Util.transform(vp.transform, it.transform);
              const h = Math.hypot(t[2], t[3]) || it.height || 10;
              const w = it.width * (vp.scale || 1);
              // Text printed up or down the page, as the title of a graph's side: a line of its own, with its real box.
              if (Math.abs(t[1]) > Math.abs(t[0]) * 2) {
                const up = t[1] < 0;
                const box = { x: (up ? t[4] - h : t[4]) / vp.width, y: (up ? t[5] - w : t[5]) / vp.height, w: h / vp.width, h: w / vp.height };
                return { turned: { text: it.str.trim(), turned: true, box, parts: [{ text: it.str.trim(), x0: box.x, x1: box.x + box.w }] } };
              }
              return { text: it.str, x0: t[4], x1: t[4] + w, base: t[5], h, ...fonts[it.fontName] };
            });
          return [...groupLines(items.filter((it) => !it.turned), vp.width, vp.height), ...items.filter((it) => it.turned).map((it) => it.turned)];
        })();
      }
      return linesPromise;
    },
    async lines() {
      const own = await p.textLines();
      if (own.length >= 3) return own;
      return ocrLines(await p.hires());
    },
  };
  return p;
}

async function openImages(files) {
  const pages = await Promise.all(files.map(async (f, i) => {
    const bitmap = await createImageBitmap(f);
    let linesPromise = null;
    const full = () => {
      const c = document.createElement("canvas");
      c.width = bitmap.width;
      c.height = bitmap.height;
      c.getContext("2d").drawImage(bitmap, 0, 0);
      return c;
    };
    let hi = null;
    const p = {
      number: i + 1,
      async size() { return { width: bitmap.width, height: bitmap.height }; },
      async render(canvas, scale) {
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        return canvas;
      },
      async hires() { if (!hi) hi = full(); return hi; },
      release() { hi = null; },
      async textLines() { return []; },
      async lines() {
        if (!linesPromise) linesPromise = p.hires().then(ocrLines);
        return linesPromise;
      },
    };
    return p;
  }));
  return {
    name: files.length === 1 ? files[0].name : `${files.length} fotos`,
    kind: "images",
    count: pages.length,
    page: (n) => pages[n - 1],
    close: () => {},
  };
}

// Bold and italic of each font of a page, from the font's own name and flags. Fonts arrive with the drawing commands.
async function fontStyles(pg, names) {
  const out = {};
  try {
    await pg.getOperatorList();
    await Promise.all([...names].map((n) => new Promise((done) => {
      const late = setTimeout(done, 800);
      pg.commonObjs.get(n, (f) => {
        clearTimeout(late);
        const name = f?.name ?? "";
        out[n] = { b: Boolean(f?.bold || f?.black) || /bold|black|heavy|demi/i.test(name), i: Boolean(f?.italic) || /italic|oblique/i.test(name) };
        done();
      });
    })));
  } catch { /* the text is read without its format */ }
  return out;
}

// Text items -> lines. A wide gap between items on one baseline splits the line, so two columns stay apart.
// Small raised or lowered text beside a line is its superscript or subscript. Each line keeps its pieces (`parts`,
// one per word, with x in page fractions and b / i / v).
export function groupLines(items, width, height) {
  const sorted = [...items].sort((a, b) => a.base - b.base || a.x0 - b.x0);
  let rows = [];
  for (const it of sorted) {
    const row = rows.find((r) => {
      const size = Math.min(r.h, it.h) / Math.max(r.h, it.h);
      return Math.abs(r.base - it.base) < Math.min(r.h, it.h) * (size > 0.88 ? 0.5 : size > 0.6 ? 0.08 : 0);
    });
    if (row) {
      row.items.push(it);
      if (it.h > row.h) { row.h = it.h; row.base = it.base; }
    } else rows.push({ base: it.base, h: it.h, items: [it] });
  }
  rows = rows.filter((r) => {
    const host = rows.find((o) => o !== r && r.h <= o.h * 0.88 && Math.abs(o.base - r.base) < o.h * 0.75
      && r.items.every((it) => o.items.some((h) => (it.x0 > h.x1 - o.h * 0.3 && it.x0 - h.x1 < o.h * 0.3) || (h.x0 > it.x1 - o.h * 0.3 && h.x0 - it.x1 < o.h * 0.3))));
    if (host) host.items.push(...r.items);
    return !host;
  });
  const lines = [];
  for (const r of rows) {
    const parts = r.items.sort((a, b) => a.x0 - b.x0);
    let cur = null;
    for (const it of parts) {
      const v = it.h <= r.h * 0.88 && Math.abs(it.base - r.base) > r.h * 0.1 ? (it.base < r.base ? "sup" : "sub") : undefined;
      const add = (lead) => cur.parts.push(...wordsOf(it, lead).map((w) => ({ text: w.text, x0: w.x0 / width, x1: w.x1 / width, y: it.base / height, h: it.h / height, ...(it.b ? { b: true } : {}), ...(it.i ? { i: true } : {}), ...(v ? { v } : {}) })));
      if (cur && it.x0 - cur.x1 < r.h * 2.2) {
        const gap = it.x0 - cur.x1 > r.h * 0.18 && !/\s$/.test(cur.text) && !/^\s/.test(it.text) ? " " : "";
        cur.text += gap + it.text;
        cur.x1 = Math.max(cur.x1, it.x1);
        add(gap);
      } else {
        cur = { text: it.text, x0: it.x0, x1: it.x1, base: v ? r.base : it.base, h: r.h, parts: [] };
        lines.push(cur);
        add("");
      }
    }
  }
  return lines.map((l) => ({
    text: l.text.replace(/\s+/g, " ").trim(),
    box: { x: l.x0 / width, y: (l.base - l.h) / height, w: (l.x1 - l.x0) / width, h: (l.h * 1.25) / height },
    base: l.base / height,
    parts: l.parts,
  })).filter((l) => l.text);
}

// A piece of text cut into words, each with about where it is. The spaces stay with the word after them.
function wordsOf(it, lead) {
  const len = it.text.length || 1;
  const step = (it.x1 - it.x0) / len;
  const list = [...it.text.matchAll(/\s*\S+|\s+$/g)].map((m) => {
    const pad = m[0].length - m[0].trimStart().length;
    return { text: m[0], x0: it.x0 + step * (m.index + pad), x1: it.x0 + step * (m.index + m[0].length) };
  });
  if (lead && list[0]) list[0].text = lead + list[0].text;
  return list;
}

// Small raised or lowered characters of a scanned word are its super or subscripts. The reader often takes a small 2
// for a question mark or a semicolon: raised and small, or low and wide, it can only be the 2.
function ocrWord(w, line, lead) {
  const at = (s, extra) => ({ text: s.text, x0: s.bbox.x0, x1: s.bbox.x1, ...extra });
  const low = w.symbols?.length ? [...w.symbols].map((s) => s.bbox.y1).sort((a, b) => a - b)[Math.floor(w.symbols.length / 2)] : 0;
  const full = (line.bbox.y1 - line.bbox.y0) * 0.65;
  const parts = [];
  for (const [i, s] of (w.symbols ?? []).entries()) {
    const h = s.bbox.y1 - s.bbox.y0;
    const small = i > 0 && h < full && h > full * 0.3;
    const prev = w.symbols[i - 1]?.text ?? "";
    let v;
    let text = s.text;
    if (small && /[\d?]/.test(text) && /[\p{L}\d)]/u.test(prev) && low - s.bbox.y1 > full * 0.25) { v = "sup"; if (text === "?") text = "2"; }
    else if (small && /[\d;]/.test(text) && /[\p{L})]/u.test(prev) && s.bbox.y1 - low > full * 0.08 && (s.bbox.x1 - s.bbox.x0) > h * 0.45) { v = "sub"; if (text === ";") text = "2"; }
    const last = parts[parts.length - 1];
    if (last && last.v === v) { last.text += text; last.x1 = s.bbox.x1; } else parts.push({ ...at({ ...s, text }), ...(v ? { v } : {}) });
  }
  if (!parts.some((p) => p.v)) parts.splice(0, parts.length, at(w));
  parts[0].text = lead + parts[0].text;
  return parts;
}

// `columns`: where each column of the page starts and ends (fractions); each is read on its own.
export async function ocrLines(canvas, columns = null) {
  const worker = await ocr();
  await worker.setParameters({ tessedit_pageseg_mode: columns ? "4" : "3" });
  const out = [];
  for (const [from, to] of columns ?? [[0, 1]]) {
    // Small photos are enlarged: the reader wants letters some 30 pixels high.
    const src = columns && columns.length > 1 ? cropCanvas(canvas, { x: from, y: 0, w: to - from, h: 1 }) : canvas;
    const k = canvas.width < 2000 ? Math.min(2, 2200 / canvas.width) : 1;
    const { data } = await worker.recognize(k > 1 ? enlarged(src, k) : src);
    const W = canvas.width * k;
    const H = canvas.height * k;
    const left = src === canvas ? 0 : from * W;
    for (const l of data.lines ?? []) {
      if (!/[\p{L}\d]/u.test(l.text) || (l.confidence <= 30 && !/^\s*([A-D]|\d{1,3})\s*[.)]/.test(l.text))) continue;
      const parts = (l.words ?? []).flatMap((w, i) => ocrWord(w, l, i ? " " : "")).map((p) => ({ ...p, x0: (p.x0 + left) / W, x1: (p.x1 + left) / W }));
      out.push({
        text: parts.map((p) => p.text).join("").trim() || l.text.trim(),
        box: { x: (l.bbox.x0 + left) / W, y: l.bbox.y0 / H, w: (l.bbox.x1 - l.bbox.x0) / W, h: (l.bbox.y1 - l.bbox.y0) / H },
        parts,
      });
    }
  }
  return out;
}

function enlarged(canvas, k) {
  const c = document.createElement("canvas");
  c.width = Math.round(canvas.width * k);
  c.height = Math.round(canvas.height * k);
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return c;
}

// Lines of a page whose middle falls inside `box`, in reading order, with a blank line where a paragraph breaks.
export function linesInBox(lines, box, textOf) {
  const inside = lines.filter((l) => {
    const cx = l.box.x + l.box.w / 2;
    const cy = l.box.y + l.box.h / 2;
    return cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h;
  });
  return joinLines(orderLines(inside), textOf);
}

export function joinLines(lines, textOf = (l) => l.text) {
  let out = "";
  let prev = null;
  for (const l of lines) {
    if (prev) {
      const gap = l.box.y - (prev.box.y + prev.box.h);
      out += gap > prev.box.h * 0.6 || l.box.y < prev.box.y - prev.box.h ? "\n\n" : "\n";
    }
    out += textOf(l);
    prev = l;
  }
  return out;
}

// Is the page in two columns? `of(box)` says where something goes: 0 full width above both columns, 1 left (or the
// only column), 2 right.
export function orderColumns(lines) {
  const one = { two: false, of: () => 1 };
  if (lines.length < 6) return one;
  const left = Math.min(...lines.map((l) => l.box.x));
  const right = Math.max(...lines.map((l) => l.box.x + l.box.w));
  const mid = (left + right) / 2;
  const crosses = (b) => b.x < mid - 0.03 && b.x + b.w > mid + 0.03;
  const inRight = (b) => b.x >= mid - 0.02;
  const rights = lines.filter((l) => inRight(l.box));
  const crossing = lines.filter((l) => crosses(l.box)).length;
  // Short answers side by side also start past the middle; a column has lines that fill it.
  const full = rights.filter((l) => l.box.w > (right - mid) * 0.6).length;
  if (crossing > lines.length * 0.12 || rights.length < lines.length * 0.2 || rights.length > lines.length * 0.8 || full < rights.length * 0.12) return one;
  const firstCol = Math.min(...lines.filter((l) => !crosses(l.box)).map((l) => l.box.y));
  return { two: true, of: (b) => (crosses(b) && b.y < firstCol ? 0 : inRight(b) ? 2 : 1) };
}

// Two-column pages are read down the left column, then down the right one.
export function orderLines(lines) {
  const cols = orderColumns(lines);
  return [...lines].sort((a, b) => cols.of(a.box) - cols.of(b.box) || a.box.y - b.box.y || a.box.x - b.box.x);
}

// Pixels of `box` from a page canvas.
export function cropCanvas(src, box) {
  const x = Math.max(0, Math.round(box.x * src.width));
  const y = Math.max(0, Math.round(box.y * src.height));
  const w = Math.max(1, Math.min(src.width - x, Math.round(box.w * src.width)));
  const h = Math.max(1, Math.min(src.height - y, Math.round(box.h * src.height)));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d").drawImage(src, x, y, w, h, 0, 0, w, h);
  return c;
}

// How tilted a scanned page is, in degrees: the turn that lines its text up best. 0 when it is straight or unclear.
export function tiltOf({ ink, W, H }) {
  const pts = [];
  for (let y = 0; y < H; y += 1) for (let x = (y * 7) % 5; x < W; x += 5) if (ink[y * W + x]) pts.push([x - W / 2, y]);
  if (pts.length < 200) return 0;
  const score = (deg) => {
    const k = Math.tan((deg * Math.PI) / 180);
    const rows = new Float64Array(H + W);
    for (const [x, y] of pts) rows[Math.round(y - x * k + W / 2)]++;
    let s = 0;
    for (let i = 1; i < rows.length; i++) s += (rows[i] - rows[i - 1]) ** 2;
    return s;
  };
  let best = 0;
  let top = score(0) * 1.03;
  for (let d = -5; d <= 5; d += 0.25) { const s = score(d); if (s > top) { top = s; best = d; } }
  return best;
}

export function turned(canvas, deg) {
  const c = document.createElement("canvas");
  c.width = canvas.width;
  c.height = canvas.height;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((-deg * Math.PI) / 180);
  ctx.drawImage(canvas, -c.width / 2, -c.height / 2);
  return c;
}

// Paper clean-up: every pixel lighter than `level` becomes white (scan grey, yellowed paper, faint show-through).
export function whiten(imageData, level) {
  const d = imageData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (Math.min(d[i], d[i + 1], d[i + 2]) >= level || d[i + 3] === 0) {
      d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 255;
    }
  }
  return imageData;
}

// The white margin around the drawing is cut, leaving a few pixels of air.
export function trimWhite(canvas, air = 8) {
  const ctx = canvas.getContext("2d");
  const { width: W, height: H } = canvas;
  const d = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (d[i + 3] > 0 && Math.min(d[i], d[i + 1], d[i + 2]) < 235) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return canvas;
  x0 = Math.max(0, x0 - air);
  y0 = Math.max(0, y0 - air);
  x1 = Math.min(W - 1, x1 + air);
  y1 = Math.min(H - 1, y1 + air);
  return cropCanvas(canvas, { x: x0 / W, y: y0 / H, w: (x1 - x0 + 1) / W, h: (y1 - y0 + 1) / H });
}

// A crop ready to keep inside the question: at most `maxSide` pixels, WebP where the browser can write it.
export function encodeCrop(canvas, maxSide = 1400) {
  let c = canvas;
  const scale = Math.min(1, maxSide / Math.max(c.width, c.height));
  if (scale < 1) {
    const s = document.createElement("canvas");
    s.width = Math.round(c.width * scale);
    s.height = Math.round(c.height * scale);
    const ctx = s.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(c, 0, 0, s.width, s.height);
    c = s;
  }
  const flat = document.createElement("canvas");
  flat.width = c.width;
  flat.height = c.height;
  const fctx = flat.getContext("2d");
  fctx.fillStyle = "#fff";
  fctx.fillRect(0, 0, flat.width, flat.height);
  fctx.drawImage(c, 0, 0);
  const webp = flat.toDataURL("image/webp", 0.86);
  return webp.startsWith("data:image/webp") ? webp : flat.toDataURL("image/jpeg", 0.88);
}

// An answer key printed in the document ("Clave: 1. B 2. D …", "1-B", "1 B"): number -> letter, for the numbers asked.
// Only read when it covers most of them, so a stray "3 A" in a text is not taken for a key.
export function answerKeyFrom(text, numbers) {
  const at = text.search(/\b(clave|respuestas|hoja de respuestas|solucionario|answer key)\b/i);
  if (at < 0) return {};
  const tail = text.slice(at);
  const key = {};
  for (const m of tail.matchAll(/(?:^|[\s,;|])(\d{1,3})\s*[.):=-]?\s*([A-D])(?![A-Za-zÁÉÍÓÚáéíóú])/g)) {
    const n = Number(m[1]);
    if (numbers.includes(n) && !key[n]) key[n] = m[2];
  }
  return Object.keys(key).length >= Math.max(2, numbers.length * 0.6) ? key : {};
}
