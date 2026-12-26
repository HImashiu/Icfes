// One look for every share image (1200×630): lime ground, ink type, the wordmark on top and the address below.
// The fonts travel inside the page, so the images come out the same with or without a network.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const site = join(dirname(fileURLToPath(import.meta.url)), "..", "site");
const mark = readFileSync(join(site, "img", "condor-mark.svg"), "utf8");
const font = (file) => `data:font/woff2;base64,${readFileSync(join(site, "fonts", file)).toString("base64")}`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function ogCard({ tag = "", title, big = null, small = "" }) {
  const size = big != null ? 58 : title.length > 70 ? 74 : title.length > 46 ? 86 : 104;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: Display; src: url(${font("bricolage-grotesque-normal-latin.woff2")}) format("woff2"); font-weight: 400 800; }
  @font-face { font-family: Text; src: url(${font("figtree-normal-latin.woff2")}) format("woff2"); font-weight: 300 900; }
  html, body { margin: 0; width: 1200px; height: 630px; background: #C8F04A; color: #0D110F; font-family: Text, sans-serif; overflow: hidden; }
  .frame { position: absolute; inset: 56px 68px 52px; display: flex; flex-direction: column; }
  .brand { display: flex; align-items: center; justify-content: space-between; font: 700 38px/1 Display; letter-spacing: -0.02em; }
  .brand > span { display: flex; align-items: center; gap: 16px; }
  .brand svg { width: 60px; height: 60px; }
  .brand small { font: 600 26px/1 Text; letter-spacing: 0; }
  .main { margin: auto 0; }
  .score { display: flex; align-items: baseline; gap: 22px; font-family: Display; font-weight: 700; margin-bottom: 14px; }
  .score b { font-size: 216px; line-height: 0.86; letter-spacing: -0.05em; }
  .score span { font-size: 52px; letter-spacing: -0.02em; }
  h1 { margin: 0; font: 700 ${size}px/0.98 Display; letter-spacing: -0.045em; max-width: 1040px; text-wrap: balance; }
  .foot { display: flex; justify-content: space-between; padding-top: 22px; border-top: 2px solid #0D110F; font-size: 27px; font-weight: 600; }
</style></head><body><div class="frame">
  <div class="brand"><span>${mark}Cóndor</span><small>${esc(tag)}</small></div>
  <div class="main">${big != null ? `<div class="score"><b>${esc(big)}</b><span>${esc(small)}</span></div>` : ""}<h1>${esc(title)}</h1></div>
  <div class="foot"><span>condoricfes.com</span><span>Preguntas del ICFES, Saber 11</span></div>
</div></body></html>`;
}
