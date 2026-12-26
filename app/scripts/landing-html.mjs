// Two sections of the landing built from the app's own data, so they never disagree with it:
//   <!--META_DATA-->      the goal slider: share of the country below each score (ICFES open data, 2022) and the levels
//   <!--ALBUM_PIECES-->   six láminas to stick, from src/lib/albumArt.js
//   <!--ALBUM_SLOTS-->    their spaces on the album page
import { AREA_ART, PATTERNS } from "../src/lib/albumArt.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const COLOR = { "Lectura crítica": "#8AB4FF", "Matemáticas": "#FFB547", "Sociales y ciudadanas": "#F59EC4", "Ciencias naturales": "#5ED3B4", "Inglés": "#C79BFF" };
// [test, which of its four láminas], in album order; the numbers are the album's own.
const PICK = [["Lectura crítica", 0], ["Matemáticas", 3], ["Sociales y ciudadanas", 0], ["Ciencias naturales", 0], ["Inglés", 0]];
const AREAS = Object.keys(AREA_ART);
const TILT = [-7, 5, -3, 8, -5, 4];
const pieces = [
  ...PICK.map(([area, i]) => { const [glyph, title, serif] = AREA_ART[area][i]; return { n: AREAS.indexOf(area) * 4 + i + 1, glyph, title, serif, pattern: PATTERNS[i], color: COLOR[area] }; }),
  { n: 21, owl: true, title: "Primer paso", pattern: "dots", color: "#C8F04A" },
];

const lamina = (x) => `<span class="lam p-${x.pattern}" style="--c:${x.color}" aria-hidden="true"><span class="lam-art">${x.owl ? "<!--OWL_FULL-->" : `<b class="lam-g${x.serif ? " serif" : ""} l${Math.min([...x.glyph].length, 5)}">${esc(x.glyph)}</b>`}</span><span class="lam-name">${esc(x.title)}</span><span class="lam-n">${x.n}</span></span>`;
export const albumPieces = () => pieces.map((x, i) => `<button type="button" class="al-piece" data-n="${x.n}" style="--t:${TILT[i]}deg" aria-label="Pegar la lámina ${x.n}: ${esc(x.title)}">${lamina(x)}</button>`).join("");
export const albumSlots = () => pieces.map((x) => `<li class="al-slot" data-n="${x.n}" style="--c:${x.color}"><b aria-hidden="true">${x.n}</b></li>`).join("");

const SHORT = { lc: "Lectura", ma: "Matemáticas", sc: "Sociales", cn: "Naturales", in: "Inglés" };
export function metaData(saber11) {
  const below = Array.from({ length: 101 }, (_, i) => saber11.globalPercentile(i * 5));
  const levels = saber11.TESTS.map((t) => [SHORT[t.id], COLOR[t.name], t.levels.map((l) => [l.to, l.label])]);
  return JSON.stringify({ below, levels }).replace(/</g, "\\u003c");
}
