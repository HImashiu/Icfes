// Pure exam logic: loading and checking the golden exam file, the optional answer key,
// scoping a test to one area, and scoring. No React, no DOM, so it is easy to test.

export const EXAM_FORMAT = "icfes-golden/1";
export const KEY_FORMAT = "icfes-key/1";

// Shown on every question. The questions are a free resource; the platform is the product.
export const SOURCE_LINE = "Fuente: ICFES, Saber 11";

// The booklet name students see: "S11-O 2da sesion" becomes "S11-O · Sesión 2". Both sessions are one cuadernillo.
export function formatBooklet(title) {
  // Some transcriptions carry stray spaces ("S11- C     1ra Sesión"): collapse them first.
  const clean = title.replace(/\s+/g, " ").replace(/^(S11-)\s+/i, "$1").trim();
  return clean.replace(/\s+(\d)(?:da|ra|a)?\s+sesi[oó]n\b\.?(?:\s*\(session \d\))?/i, (m, n) => ` · Sesión ${n}`);
}

export class ExamFormatError extends Error {}

export function parseExam(raw) {
  if (!raw || raw.format !== EXAM_FORMAT) {
    throw new ExamFormatError(`Expected format ${EXAM_FORMAT}, got ${raw?.format ?? "nothing"}`);
  }
  if (!Array.isArray(raw.questions)) throw new ExamFormatError("Exam has no questions array");

  // The sync stores a group's crops by id only; the image sits once on the member question, so it is put back here.
  const crops = new Map(raw.questions.flatMap((q) => (q.traced ?? []).map((t) => [t.figure_id, t])));
  const groups = new Map(
    (raw.groups ?? []).map((g) => [g.id, g.traced ? { ...g, traced: g.traced.map((t) => crops.get(t.figure_id) ?? t) } : g]),
  );
  const questions = raw.questions
    .slice()
    .sort((a, b) => a.number - b.number)
    .map((q) => ({
      ...q,
      key: String(q.number),
      group: q.group_id ? groups.get(q.group_id) ?? null : null,
    }));

  const sections = (raw.sections ?? []).map((s) => ({
    name: s.name,
    expected: s.expected ?? null,
    questions: questions.filter((q) => q.section === s.name),
  }));
  // Questions whose section is missing from the cover table still belong to a visible area.
  for (const name of [...new Set(questions.map((q) => q.section))]) {
    if (!sections.some((s) => s.name === name)) {
      sections.push({ name, expected: null, questions: questions.filter((q) => q.section === name) });
    }
  }

  return {
    title: formatBooklet(raw.exam?.title ?? "Examen"),
    docId: raw.exam?.doc_id ?? null,
    warnings: raw.exam?.warnings ?? [],
    sections,
    questions,
  };
}

// Accepts { format: "icfes-key/1", answers: { "1": "B", "2": null, ... } }.
// Returns a Map of question number string -> letter. A missing or invalid file yields null.
export function parseKey(raw) {
  if (!raw) return null;
  if (raw.format !== KEY_FORMAT || typeof raw.answers !== "object") {
    throw new ExamFormatError(`Expected format ${KEY_FORMAT} with an answers object`);
  }
  const map = new Map();
  for (const [num, letter] of Object.entries(raw.answers)) {
    if (typeof letter === "string" && /^[A-H]$/.test(letter)) map.set(String(num), letter);
  }
  return map;
}

// scope is "all" or the name of one area.
export function questionsFor(exam, scope) {
  if (scope === "all") return exam.questions;
  return exam.sections.find((s) => s.name === scope)?.questions ?? [];
}

// The sidecar gives each key letter a confidence and a short reason. Returns Map: number -> { confidence, reason }.
export function parseKeyNotes(raw) {
  if (!raw?.answers) return null;
  const map = new Map();
  for (const [num, note] of Object.entries(raw.answers)) {
    if (note && typeof note === "object") {
      map.set(String(num), { confidence: note.confidence ?? null, reason: note.reason ?? null, status: note.status ?? null });
    }
  }
  return map;
}

// perArea[].resp is the answer pattern the Saber 11 score needs (saber11.js): one [right 0|1, options] per keyed
// question, blanks as wrong. Questions without a key are left out of it, like an item the ICFES does not score.
export function scoreAttempt(questions, answers, key) {
  const areas = new Map();
  const add = (name, field) => {
    if (!areas.has(name)) areas.set(name, { name, total: 0, answered: 0, correct: 0, resp: [] });
    areas.get(name)[field] += 1;
  };
  for (const q of questions) {
    add(q.section, "total");
    const given = answers[q.key];
    if (given) add(q.section, "answered");
    if (key && given && key.get(q.key) === given) add(q.section, "correct");
    if (key?.get(q.key)) areas.get(q.section).resp.push([given && key.get(q.key) === given ? 1 : 0, q.options?.length || 4]);
  }
  const perArea = [...areas.values()];
  const sum = (f) => perArea.reduce((acc, a) => acc + a[f], 0);
  return {
    keyed: Boolean(key),
    perArea,
    total: sum("total"),
    answered: sum("answered"),
    correct: sum("correct"),
  };
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${m}:${sec}` : `${m}:${sec}`;
}

// Approximate time limits in minutes for timed mode. These are a practice default, not an official ICFES figure.
export const AREA_MINUTES = {
  "Sociales y ciudadanas": 45,
  "Matemáticas": 60,
  "Ciencias naturales": 60,
  "Inglés": 60,
};

export function timedSeconds(questions) {
  const areas = [...new Set(questions.map((q) => q.section))];
  const minutes = areas.reduce((acc, a) => acc + (AREA_MINUTES[a] ?? 45), 0);
  return minutes * 60;
}

// Scanning mistakes a reader notices at once: fractions read as «8' 23' 431», an option that kept its letter
// («O. establecer…») or a word cut at the end of a line («discur- so»). Only used to choose the very first questions:
// a newcomer should not meet one of these before a good one. It never hides anything from the bank.
export function looksMisread(q) {
  const plain = (t) => (typeof t === "string" ? t.replace(/<[^>]+>/g, " ") : "");
  const text = [q.stimulus_md, q.group?.stimulus_md, q.group?.passage_md, q.stem_md, ...(q.options ?? []).map((o) => o.text_md)].map(plain);
  return text.some((t) => /\d\s*['’]\s*\d+\s*['’]\s*\d/.test(t) || /[a-záéíóúñ]- [a-záéíóúñ]{2}/.test(t) || /[�□■▪]/.test(t))
    || (q.options ?? []).some((o) => /^\s*[A-DO]\s*[.)]\s+\S/.test(plain(o.text_md)));
}

// Some questions reached the bank without the text or picture they ask about («¿Cuál de los requerimientos es
// imposible de cumplir?» and nothing else). A guess, not a verdict: a short stem alone, with no text, group or figure.
// Inglés is left out, its vocabulary questions are short by design. Used to choose the very first questions well.
export function looksCutOff(q) {
  const size = (t) => (typeof t === "string" ? t.replace(/<[^>]+>/g, "").trim().length : 0);
  if (q.ready === false || (q.options?.length ?? 0) < 2) return true; // the bank itself marks it as incomplete, or there is nothing to choose
  if (/^ingl/i.test(q.section ?? "")) return false;
  if (size(q.stimulus_md) || q.group || q.group_id || q.traced?.length || q.figures?.length) return false;
  if (/<(img|svg|table)|!\[/.test(`${q.stimulus_md ?? ""}${q.stem_md ?? ""}${(q.options ?? []).map((o) => o.text_md ?? "").join("")}`)) return false;
  return size(q.stem_md) < 130;
}
