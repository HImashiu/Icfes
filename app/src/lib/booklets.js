// The ICFES prints one cuadernillo per exam form and splits it into two sessions (morning and afternoon). The data
// keeps one file per session ("S11-A_1ra", "S11-A_2da"); students see one cuadernillo with Sesión 1 and Sesión 2.
const SESSION = /_(\d)(?:ra|da|a)?$/i;

export function sessionOf(slug) {
  const m = String(slug ?? "").match(SESSION);
  return m ? Number(m[1]) : null;
}
export const bookletCode = (slug) => String(slug ?? "").replace(SESSION, "");

// "S11-A · Primera sesión" (or a slug) becomes "S11-A · Sesión 1".
export function sessionTitle(slug, title) {
  const n = sessionOf(slug);
  const code = bookletCode(slug) || String(title ?? "").split("·")[0].trim();
  return n ? `${code} · Sesión ${n}` : title ?? code;
}

// What each session holds, as the real exam splits it (session 1 has no Inglés).
export const SESSION_HINT = {
  1: "Lectura crítica, Matemáticas, Sociales y Ciencias",
  2: "Matemáticas, Sociales, Ciencias e Inglés",
};

// index.json entries grouped into cuadernillos, in the index order: [{ code, sessions: [{ n, slug, status, ... }] }].
export function groupBooklets(exams = []) {
  const map = new Map();
  for (const e of exams) {
    const code = bookletCode(e.slug);
    if (!map.has(code)) map.set(code, { code, sessions: [] });
    map.get(code).sessions.push({ ...e, n: sessionOf(e.slug) ?? map.get(code).sessions.length + 1 });
  }
  return [...map.values()].map((b) => ({
    ...b,
    sessions: b.sessions.sort((x, y) => x.n - y.n),
    ready: b.sessions.some((s) => s.status !== "proximamente"),
  }));
}

// Free practice should reach every cuadernillo in the bank, not only the first one in the catalog. Picks one at
// random among the ready booklets the student has used least (under 80% answered), so each run can land on a
// different one. area: only booklets that have it; minAreas: at least that many areas; except: avoid this slug when
// another one fits; history: loadHistory(). rand is injectable for tests. Returns a slug, or null.
export function pickBooklet(exams = [], history = [], { area = null, minAreas = 0, except = null, rand = Math.random } = {}) {
  const answered = new Map();
  for (const h of history) {
    const s = h.snapshot?.slug;
    if (s) answered.set(s, (answered.get(s) ?? 0) + Object.keys(h.snapshot.answers ?? {}).length);
  }
  const fits = exams.filter((e) => e.status !== "proximamente" && (!area || (e.sections ?? []).includes(area)) && (e.sections ?? []).length >= minAreas);
  if (!fits.length) return null;
  const used = (e) => (answered.get(e.slug) ?? 0) / Math.max(1, e.questions ?? 1);
  let pool = fits.filter((e) => used(e) < 0.8);
  if (!pool.length) {
    const least = Math.min(...fits.map(used));
    pool = fits.filter((e) => used(e) === least);
  }
  if (pool.length > 1 && except) pool = pool.filter((e) => e.slug !== except);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))].slug;
}
