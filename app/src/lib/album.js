// El álbum: 33 láminas that a student sticks in by practicing. Every page is one ICFES test (four láminas, by NEW
// questions answered in it) plus one of milestones (achievements.js). Nothing here is bought, random or compared with
// anyone: each lámina says exactly what earns it, and right or wrong answers count the same.
import { demoEnabled } from "../demo/mode.js";
import { achievements } from "./achievements.js";
import { AREA_ART, PATTERNS, RANKS } from "./albumArt.js";
import { practiceInsights } from "./student.js";
import { areaShort, contextColor } from "./teaching.js";

export const ALBUM_AREAS = Object.keys(AREA_ART);

const MILE_ART = {
  first: { owl: "happy", color: "#C8F04A" }, streak3: { glyph: "3", color: "#FF9F43" }, streak7: { glyph: "7", color: "#FF6FAE" }, streak30: { glyph: "30", color: "#C8F04A", foil: true },
  q100: { glyph: "100", color: "#8AB4FF" }, q500: { glyph: "500", color: "#5ED3B4" }, q1000: { glyph: "1000", color: "#C79BFF", foil: true }, areas: { glyph: "5/5", color: "#FFB547" },
  sharp: { glyph: "80%", color: "#FF6FAE" }, week5: { glyph: "×5", color: "#8AB4FF" }, full: { owl: "celebrating", color: "#FFB547", foil: true }, early: { glyph: "−1", color: "#5ED3B4" }, ontime: { glyph: "OK", color: "#C79BFF" },
};

export function albumOf({ history = [], tasks = [], now = Date.now() } = {}) {
  const by = Object.fromEntries(practiceInsights(history, now).areas.map((a) => [a.name, a.answered]));
  let n = 0;
  const pages = ALBUM_AREAS.map((area) => ({
    id: area, title: areaShort(area), area, color: contextColor(area),
    items: AREA_ART[area].map(([glyph, title, serif], i) => {
      const need = RANKS[i], have = Math.min(by[area] ?? 0, need);
      return { id: `${area}:${need}`, n: ++n, title, glyph, serif: Boolean(serif), pattern: PATTERNS[i], foil: i === 3, color: contextColor(area), area, have, need, got: have >= need, desc: `Responde ${need} preguntas nuevas de ${areaShort(area)}` };
    }),
  }));
  const color = "#C8F04A";
  pages.push({ id: "hitos", title: "Hitos", area: null, color, items: achievements({ history, tasks }).map((b, i) => ({ ...b, ...MILE_ART[b.id], n: ++n, area: null, pattern: MILE_ART[b.id]?.foil ? "foil" : PATTERNS[i % 3] })) });
  const all = pages.flatMap((p) => p.items);
  // The next one is the closest to done among those already started.
  const next = all.filter((x) => !x.got).sort((a, b) => b.have / b.need - a.have / a.need || a.n - b.n)[0] ?? null;
  return { pages, all, got: all.filter((x) => x.got), total: all.length, next };
}

// The láminas this attempt earns: in the album with it, not in the album without it.
export function newLaminas(history = [], row, now = Date.now()) {
  const before = new Set(albumOf({ history: history.filter((h) => h.id !== row.id), now }).got.map((x) => x.id));
  return albumOf({ history: [...history.filter((h) => h.id !== row.id), row], now }).got.filter((x) => !before.has(x.id));
}

// Which ones the student already stuck in (this browser only: losing it just means sticking them in again).
const KEY = demoEnabled ? "condor:demo:album" : "condor:album";
export function loadStuck() {
  try { const v = JSON.parse(window.localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveStuck(ids) {
  try { window.localStorage.setItem(KEY, JSON.stringify([...new Set(ids)])); return true; } catch { return false; }
}
