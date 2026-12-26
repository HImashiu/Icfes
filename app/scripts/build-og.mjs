// Share images (1200×630) for the public search pages, one per page, saved in site/img/og/ and committed.
// Run after `npm run build:site`, whenever a page title changes:  npm run og
// Each image shows the page's tag and title in the landing style. build-seo.mjs uses the image when it exists
// and falls back to img/og.png otherwise, so a missing image never breaks a page.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { ogName } from "./build-seo.mjs";
import { ogCard } from "./og-card.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "..");
const dist = join(appRoot, "site-dist");
const outDir = join(appRoot, "site", "img", "og");
if (!existsSync(dist)) throw new Error("Run npm run build:site first.");
mkdirSync(outDir, { recursive: true });

// Every page folder in site-dist except the app and the landing itself.
const pages = [];
(function walk(dir, rel) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (!statSync(full).isDirectory() || (rel === "" && ["app", "img", "katex", "assets"].includes(name))) continue;
    const r = `${rel}${name}/`;
    if (existsSync(join(full, "index.html"))) pages.push(r);
    walk(full, r);
  }
})(dist, "");

const strip = (s) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const shoot = async (card, file) => {
  await tab.setContent(card, { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: file });
};
await shoot(ogCard({ tag: "Gratis para practicar", title: "Practica el Saber 11 con preguntas del ICFES" }), join(appRoot, "site", "img", "og.png"));
for (const path of pages) {
  const html = readFileSync(join(dist, path, "index.html"), "utf8");
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  if (!h1) continue;
  const tagM = html.match(/<span class="tag"(?: style="background:([^"]+)")?>([\s\S]*?)<\/span>/);
  const crumb = [...html.matchAll(/<span aria-current="page">([\s\S]*?)<\/span>/g)][0];
  const tag = strip(tagM?.[2] ?? "") || (path.startsWith("blog/") ? "Blog" : strip(crumb?.[1] ?? "Saber 11"));
  await shoot(ogCard({ tag, title: strip(h1[1]) }), join(outDir, `${ogName(path)}.png`));
  console.log("og", path);
}
await browser.close();
