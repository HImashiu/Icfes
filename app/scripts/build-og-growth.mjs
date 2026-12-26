// Share images for shared results (F15): one per diagnostic score bucket (150..450 in steps of 25) and one for the
// challenges, in site/img/og/growth/ (committed). worker/growth.js swaps them into the preview of a link shared with
// ?p=<score> or ?s=<right>. Run when the design changes:  node scripts/build-og-growth.mjs
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "..");
const outDir = join(appRoot, "site", "img", "og", "growth");
mkdirSync(outDir, { recursive: true });
const mark = readFileSync(join(appRoot, "site", "img", "condor-mark.svg"), "utf8");

const card = ({ big, small, line, tag }) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=Figtree:wght@600;700;800&display=swap" rel="stylesheet">
<style>
  html, body { margin: 0; width: 1200px; height: 630px; background: #0D110F; color: #F2F5EF; font-family: Figtree, sans-serif; overflow: hidden; }
  .glow { position: absolute; right: -160px; bottom: -260px; width: 760px; height: 760px; border-radius: 50%; background: radial-gradient(circle, #C8F04A33, transparent 65%); }
  .frame { position: absolute; inset: 60px 72px; display: flex; flex-direction: column; }
  .brand { display: flex; align-items: center; gap: 18px; font-family: "Bricolage Grotesque"; font-weight: 800; font-size: 40px; }
  .brand svg { width: 64px; height: 64px; }
  .tag { align-self: flex-start; margin-top: 40px; padding: 8px 18px; border-radius: 999px; background: #C8F04A; color: #0D110F; font-weight: 800; font-size: 26px; }
  .score { display: flex; align-items: baseline; gap: 22px; margin-top: 10px; font-family: "Bricolage Grotesque"; font-weight: 800; }
  .score b { font-size: 200px; line-height: 1; letter-spacing: -0.04em; color: #C8F04A; }
  .score span { font-size: 54px; color: #A7B1AA; }
  h1 { margin: 6px 0 0; font-family: "Bricolage Grotesque"; font-weight: 800; font-size: 56px; line-height: 1.05; }
  .foot { margin-top: auto; display: flex; justify-content: space-between; align-items: center; font-size: 26px; font-weight: 700; color: #A7B1AA; }
  .pill { background: #C8F04A; color: #0D110F; padding: 12px 26px; border-radius: 999px; font-weight: 800; box-shadow: 0 4px 0 #8DB01E; }
</style></head><body><div class="glow"></div><div class="frame">
  <div class="brand">${mark}<span>Cóndor</span></div>
  <span class="tag">${tag}</span>
  <div class="score"><b>${big}</b><span>${small}</span></div>
  <h1>${line}</h1>
  <div class="foot"><span>condoricfes.com</span><span class="pill">Hazlo tú también</span></div>
</div></body></html>`;

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const shots = [];
for (let b = 150; b <= 450; b += 25) shots.push([`diagnostico-${b}`, { tag: "Diagnóstico ICFES", big: b, small: "de 500", line: "¿Cuánto sacarías tú? 20 preguntas reales." }]);
shots.push(["reto", { tag: "Reto ICFES", big: "5", small: "preguntas reales", line: "Te retaron. ¿Puedes ganar?" }]);
for (const [name, c] of shots) {
  await tab.setContent(card(c), { waitUntil: "networkidle" }).catch(() => tab.setContent(card(c)));
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: join(outDir, `${name}.png`) });
  console.log("og", name);
}
// /jugar/: the game's own look (lime page, notebook paper, the five tests as stickers), with the site's fonts.
const font = (f) => `data:font/woff2;base64,${readFileSync(join(appRoot, "site", "fonts", `${f}-latin.woff2`)).toString("base64")}`;
const TESTS = [["Lectura", "#8AB4FF"], ["Mate", "#FFB547"], ["Sociales", "#F59EC4"], ["Ciencias", "#5ED3B4"], ["Inglés", "#C79BFF"]];
await tab.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: Bri; font-weight: 200 800; src: url(${font("bricolage-grotesque-normal")}); }
  @font-face { font-family: Fig; font-weight: 300 900; src: url(${font("figtree-normal")}); }
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #C8F04A; color: #0D110F; font-family: Fig, sans-serif; }
  .card { position: absolute; inset: 52px 60px 64px; border: 7px solid #0D110F; border-radius: 48px; background: #F6F3EA linear-gradient(rgba(43,95,46,.1) 2px, transparent 2px) 0 10px / 52px 52px; box-shadow: 0 18px 0 #0D110F; }
  .five { position: absolute; left: 48px; top: 6px; font: 800 440px/.95 Bri; letter-spacing: -.06em; rotate: -5deg; }
  h1 { position: absolute; left: 372px; top: 62px; margin: 0; font: 800 82px/.98 Bri; text-transform: uppercase; letter-spacing: -.03em; }
  h1 span { display: inline-block; margin-top: 16px; padding: 4px 22px 10px; border-radius: 18px; background: #FF6FAE; rotate: -2deg; }
  ul { position: absolute; left: 374px; bottom: 44px; display: flex; gap: 12px; margin: 0; padding: 0; list-style: none; }
  li { padding: 13px 16px 15px; border: 5px solid #0D110F; border-radius: 18px; font: 800 24px/1 Fig; }
  li:nth-child(odd) { rotate: -3deg; } li:nth-child(even) { rotate: 2.5deg; }
  .mark { position: absolute; right: 100px; top: 14px; width: 112px; } .mark svg { width: 100%; height: auto; }
</style></head><body><div class="card"></div><div class="card" style="background:none;box-shadow:none;border-color:transparent"><div class="five">5</div>
<h1>preguntas<br>del ICFES<br><span>¿Me ganas?</span></h1><ul>${TESTS.map(([n, c]) => `<li style="background:${c}">${n}</li>`).join("")}</ul></div><div class="mark">${mark}</div></body></html>`);
await tab.evaluate(() => document.fonts.ready);
await tab.screenshot({ path: join(outDir, "jugar.png") });
console.log("og jugar");
await browser.close();
