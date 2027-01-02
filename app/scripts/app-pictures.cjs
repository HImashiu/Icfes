// The pictures of the app: Google Play (android/store/), the site's home page and its link preview (site/img/).
// Run it whenever the design changes, or they keep showing the old app. They come from the example data, and the question
// is one of our own: never one of the ICFES.
//
//   ICFES_DATA_DIR=… npx vite build --outDir /tmp/demo     (with no VITE_SUPABASE_*, and the exams in /tmp/demo/exams)
//   node scripts/app-pictures.cjs /tmp/demo [only,these]
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");

const dist = path.resolve(process.argv[2] || "dist"), app = path.join(__dirname, ".."), store = path.join(app, "../android/store"), site = path.join(app, "site/img");
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };
const serve = () => new Promise((ok) => {
  const s = http.createServer((q, r) => {
    let f = path.join(dist, decodeURIComponent(q.url.split("?")[0]));
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { if (/\.\w+$/.test(f)) { r.statusCode = 404; return r.end(); } f = path.join(dist, "index.html"); }
    r.setHeader("content-type", TYPES[path.extname(f)] || "application/octet-stream"); fs.createReadStream(f).pipe(r);
  }).listen(0, () => ok(`http://127.0.0.1:${s.address().port}/`));
});

const QUESTION = {
  stimulus_md: "La gráfica muestra cuántos libros prestó la biblioteca de un colegio cada mes.", stem_md: "¿Qué porcentaje de los libros de estos cuatro meses se prestó en mayo?",
  options: ["30 %", "35 %", "50 %", "70 %"].map((text_md, i) => ({ letter: "ABCD"[i], text_md, marked_in_scan: false })),
};
const CHART = { kind: "bar", categories: ["Feb", "Mar", "Abr", "May"], series: [{ values: [40, 60, 30, 70], pattern: "darkgrey" }], legend: false, x: { label: "Mes" }, y: { label: "Libros", min: 0, max: 100, step: 20 } };

const tab = (name) => (p) => p.locator(".bottom-nav button:visible").filter({ hasText: name }).first().click();
const press = (name) => (p) => p.locator("button:visible").filter({ hasText: name }).first().click();
const hash = (h) => (p) => p.evaluate((x) => { location.hash = x; }, h);
const ask = [tab("Practicar"), press(/^\s*Matemáticas/i), press(/^Empezar ·/), (p) => p.waitForTimeout(1200)];
const SCREENS = {
  inicio: { steps: [tab("Inicio")] },
  practicar: { steps: [tab("Practicar")] },
  pregunta: { own: true, steps: ask },
  correccion: { own: true, steps: [...ask, (p) => p.locator(".option:visible").nth(1).click(), async (p) => { const b = p.locator("button:visible").filter({ hasText: /^(Comprobar|Revisar)/ }).first(); if (await b.count()) await b.click(); }] },
  album: { steps: [tab("Progreso"), press(/^Álbum/), press(/^Pegar todas/)] },
  amigos: { steps: [hash("#amigos")] },
  docente: { steps: [], teacher: true },
};
const STORE = [["inicio", "Tu plan para el Saber 11", "#C8F04A"], ["practicar", "Practica por materia, todos los días", "#FFB547"], ["pregunta", "Preguntas tipo Saber 11", "#C79BFF"], ["correccion", "Corrección al instante", "#5ED3B4"], ["album", "Gana láminas mientras estudias", "#8CB8FF"], ["amigos", "Estudia con tus amigos", "#FF8FBF"]];

(async () => {
  const url = await serve(), browser = await chromium.launch(), only = process.argv[3]?.split(","), shots = {};
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dist, "exams", f)));

  async function ownQuestion(ctx) {
    await ctx.route("**/exams/*.json*", (r) => {
      const f = new URL(r.request().url()).pathname.split("/").pop();
      if (f === "index.json") { const d = read(f); d.exams.forEach((e) => { e.hasFigures = true; e.hasSidecar = false; }); return r.fulfill({ json: d }); }
      const [, id, extra] = f.match(/^(.*?)(?:\.(key|figures))?\.json$/), exam = read(`${id}.json`), mine = exam.questions.filter((q) => q.section === "Matemáticas");
      for (const q of mine) Object.assign(q, QUESTION, { group_id: null, ready: true, item_type: "standard" });
      if (extra === "figures") return r.fulfill({ json: { format: "icfes-figure/1", figures: mine.map((q) => ({ id: `f${q.number}`, kind: "bar", spec: CHART, fidelity: "verified", location: { question: q.number, stem_or_option: "stem" } })) } });
      if (extra) { const k = read(f); for (const q of mine) k.answers[q.number] = "B"; return r.fulfill({ json: k }); }
      return r.fulfill({ json: exam });
    });
  }
  // What only makes sense in the example, or with a question of the ICFES, is not in the picture.
  const tidy = (small) => {
    document.querySelector(".demo-banner")?.remove();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), texts = [];
    while (walk.nextNode()) texts.push(walk.currentNode);
    for (const t of texts) { if (/^Fuente: ICFES, Saber 11/.test(t.data)) t.parentElement.remove(); t.data = t.data.replace(/ · clave preliminar/, "").replace("Respuesta según la clave", "Respuesta correcta"); }
    for (const e of document.querySelectorAll(".test button, .test a")) if (/^(Reportar un error|Agregar nota)/.test(e.textContent.trim())) { let box = e; while (box.parentElement.textContent.trim() === e.textContent.trim()) box = box.parentElement; box.style.display = "none"; }
    document.head.insertAdjacentHTML("beforeend", `<style>.test .figure.native{max-width:360px!important;margin-inline:auto!important}.test .figure.native svg{max-height:${small ? 118 : 186}px!important;width:auto!important;max-width:100%!important;display:block;margin:auto}</style>`);
    scrollTo(0, 0);
  };
  async function shoot(name) {
    const { steps, own, teacher } = SCREENS[name];
    const ctx = await browser.newContext({ viewport: teacher ? { width: 1280, height: 800 } : own ? { width: 490, height: 891 } : { width: 390, height: 716 }, deviceScaleFactor: teacher ? 1.25 : 3, isMobile: !teacher, hasTouch: !teacher, reducedMotion: "reduce", serviceWorkers: "block", colorScheme: "light" });
    await ctx.addInitScript(() => {
      localStorage.setItem("condor:theme", "light");
      localStorage.setItem("condor:practice-quota", JSON.stringify({ day: new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" }), used: 0, first: "2026-11-01" }));
    });
    if (own) await ownQuestion(ctx);
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    await p.goto(`${url}?demo=1`);
    await p.getByRole("radio", { name: teacher ? "Docente" : "Estudiante" }).click(); await p.waitForTimeout(700);
    for (const s of steps) { await s(p); await p.waitForTimeout(700); }
    await p.evaluate(tidy, name === "correccion"); await p.waitForTimeout(900);
    shots[name] = (await p.screenshot()).toString("base64"); await ctx.close();
  }
  // A page with the app's own fonts to lay a picture out.
  async function paint(w, h, html, out) {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    await p.goto(`${url}?demo=1`); await p.waitForTimeout(500);
    await p.evaluate((x) => { document.querySelectorAll("link[rel=stylesheet],style").forEach((e) => document.head.append(e)); document.body.style.margin = 0; document.body.innerHTML = x; }, html);
    await p.evaluate(() => Promise.all(["800 82px 'Bricolage Grotesque'", "700 40px Figtree"].map((f) => document.fonts.load(f, "Cóndor")))); await p.waitForTimeout(400);
    await p.screenshot({ path: out, ...(out.endsWith(".jpg") && { type: "jpeg", quality: 90 }) }); await p.close(); console.log(path.relative(app, out));
  }
  async function webp(name, w) {
    const p = await browser.newPage();
    const data = await p.evaluate(async ([b, width]) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = document.createElement("canvas"); c.width = width; c.height = Math.round((i.height * width) / i.width); const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL("image/webp", 0.86); }, [shots[name], w]);
    fs.writeFileSync(path.join(site, `app-${name}.webp`), Buffer.from(data.split(",")[1], "base64")); await p.close(); console.log(`site/img/app-${name}.webp`);
  }
  const phone = (name, css) => `<img style="position:absolute;border:12px solid #0D110F;border-radius:64px;box-shadow:0 16px 0 #0D110F;${css}" src="data:image/png;base64,${shots[name]}">`;
  const word = JSON.parse(fs.readFileSync(path.join(app, "src/components/Wordmark.jsx"), "utf8").match(/const INNER = (".*");/)[1]);

  const todo = Object.keys(SCREENS).filter((n) => !only || only.includes(n));
  await Promise.all([1, 2, 3, 4].map(async () => { while (todo.length) await shoot(todo.shift()); }));
  await Promise.all([
    ...STORE.map(([n, title, color], i) => shots[n] && paint(1080, 1920, `<div style="width:1080px;height:1920px;background:${color};overflow:hidden;position:relative"><h1 style="margin:0;padding:70px 70px 0;height:190px;display:grid;place-items:center;text-align:center;font:800 82px/1.02 'Bricolage Grotesque',Figtree,sans-serif;letter-spacing:-.03em;color:#0D110F;text-transform:none">${title}</h1>${phone(n, "left:110px;top:300px;width:860px;box-sizing:border-box")}</div>`, path.join(store, `pantalla-${i + 1}.jpg`))),
    shots.inicio && paint(1200, 630, `<div style="width:1200px;height:630px;background:#C8F04A;overflow:hidden;position:relative;color:#0D110F"><div style="position:absolute;left:76px;top:150px"><svg viewBox="-4 -74 337.8 78" width="430" style="display:block;overflow:visible;margin-left:-4px">${word}</svg><div style="font:800 62px/1.04 'Bricolage Grotesque',Figtree,sans-serif;letter-spacing:-.03em;margin-top:46px">Practica para el<br>Saber 11 todos<br>los días</div></div>${phone("inicio", "right:84px;top:56px;width:400px;box-sizing:border-box;border-width:9px;border-radius:44px")}</div>`, path.join(site, "og.png")),
    ...["inicio", "pregunta"].filter((n) => shots[n]).map((n) => webp(n, 780)), shots.docente && webp("docente", 1600),
  ]);
  await browser.close(); process.exit(0);
})();
