// Share images for shared results (F15): one per diagnostic score bucket (150..450 in steps of 25) and one for the
// challenges, in site/img/og/growth/ (committed). worker/growth.js swaps them into the preview of a link shared with
// ?p=<score> or ?s=<right>. Run when the design changes:  node scripts/build-og-growth.mjs
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { ogCard } from "./og-card.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "..");
const outDir = join(appRoot, "site", "img", "og", "growth");
mkdirSync(outDir, { recursive: true });

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const shots = [];
for (let b = 150; b <= 450; b += 25) shots.push([`diagnostico-${b}`, { tag: "Diagnóstico ICFES", big: b, small: "de 500", title: "¿Cuánto sacarías tú? 20 preguntas reales." }]);
shots.push(["reto", { tag: "Reto ICFES", big: "5", small: "preguntas reales", title: "Te retaron. ¿Puedes ganar?" }]);
for (const [name, c] of shots) {
  await tab.setContent(ogCard(c), { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: join(outDir, `${name}.png`) });
  console.log("og", name);
}
await browser.close();
