// The pages of the on-screen cuadernillo: what goes on each one and where to find each question and its text. Pure:
// BookView.jsx measures the pieces and this file lays them out (lib/bookletLayout.js, the same as in print).
import { paginate } from "./bookletLayout.js";

const VIEW_KEY = "condor:exam-view";
export const loadExamView = () => { try { return window.localStorage.getItem(VIEW_KEY) === "book" ? "book" : "cards"; } catch { return "cards"; } };
export const saveExamView = (v) => { try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* private window: only for this run */ } };

// Questions keep the number of their booklet, the one the ordinary view and the gaps in a text use; a mixed set, where
// two could share it, is numbered in order.
export function numbering(questions) {
  const own = questions.every((q) => q.number > 0) && new Set(questions.map((q) => q.number)).size === questions.length;
  return (q, i) => (own ? q.number : i + 1);
}

// The size of a page for the room there is: two facing pages when it is wide enough, one otherwise.
export function pageSize(roomW, roomH) {
  // A phone on its side: one wide page of few lines, like a notepad. In a page's usual shape it would be a stamp.
  if (roomH < 320 && roomW > roomH * 1.7) return { spread: false, w: Math.floor(Math.min(roomW, 720)), h: Math.max(180, Math.floor(roomH)), low: true, padX: 22, head: 28, foot: 34, font: 16 };
  const spread = roomW >= 860 && roomW / roomH > 1.12;
  const h = Math.max(320, Math.floor(roomH));
  const fits = Math.floor(spread ? Math.min(roomW / 2, h * 0.86) : roomW < 600 ? roomW : Math.min(roomW, h * 0.84));
  const w = spread ? fits - (fits % 2) : fits; // the closed book sits half a page to the side: on whole pixels
  const phone = w < 480;
  const low = h < 620;
  const padX = phone ? 18 : Math.round(w * 0.07);
  return { spread, w, h, low, padX, head: phone || low ? 34 : 44, foot: phone || low ? 44 : 50, font: phone ? 16 : Math.min(18, Math.max(15.5, w / 38)) };
}

// Below this a page with too much on it is not shrunk any more: it scrolls.
const MIN_ZOOM = 0.84;

// pages: [{ kind: "cover" } , { kind: "page", section, banner, atoms, zoom, scroll, first }, …, { kind: "end" }].
// free: the room left at the foot of the page. first: the first question on the page, or the next one to come (a page of text belongs to its questions).
// ofQuestion[i] and ofText[group id]: page numbers.
export function bookPages(atoms, flow, height, { room, bannerH }) {
  const laid = paginate(flow, height, { colH: room, cols: 1, bannerH, moveBelow: 0.18, stick: (a) => atoms[a]?.kind === "range" || atoms[a]?.kind === "directions" });
  const pages = [{ kind: "cover", first: 0 }];
  const ofQuestion = [];
  const ofText = {};
  let text = null; // the page where the text being read began
  for (const p of laid) {
    const list = p.columns[0];
    const used = list.reduce((s, a) => s + height(a), 0) + (p.banner ? bannerH : 0);
    const fit = used > room + 1 ? room / used : 1;
    const zoom = fit < 1 && fit >= MIN_ZOOM ? Math.floor(fit * 100) / 100 : 1;
    const n = pages.length;
    pages.push({ kind: "page", section: p.section, banner: p.banner, atoms: list, zoom, scroll: fit < MIN_ZOOM, free: Math.max(0, Math.floor(room - used)), first: null });
    for (const a of list) {
      const atom = atoms[a];
      if (atom.kind === "range") text = n;
      if (atom.kind !== "question") continue;
      const i = atom.index;
      ofQuestion[i] = n;
      pages[n].first ??= i;
      const id = atom.question.group?.id;
      if (id != null && ofText[id] == null && text != null) ofText[id] = text;
    }
  }
  pages.push({ kind: "end", first: null });
  let next = Math.max(0, ofQuestion.length - 1);
  for (let i = pages.length - 1; i >= 0; i--) {
    if (pages[i].first == null) pages[i].first = next;
    next = pages[i].first;
  }
  return { pages, ofQuestion, ofText };
}
