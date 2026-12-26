// Questions pasted as text (from Word, WhatsApp, an email): one or several, numbered or not. Understands
//   1. Enunciado…            a number starts a question
//   A. … B. … *C. … D. …     an asterisk (or ✓) before or after the letter, or at the end of the option, marks the answer
//   Respuesta: C             or "Clave: C", on its own line
//   Explicación: …           up to the next question
// and an answer key at the end ("Respuestas: 1. B 2. D"). Pure: returns drafts' fields, never saves anything.
import { answerKeyFrom } from "./pdfSource.js";
import { parseQuestionText } from "./richSource.js";

const LETTERS = ["A", "B", "C", "D"];
const NUMBERED = /^\s*(?:pregunta\s*)?(\d{1,3})\s*[.)-]\s*(?=\S)/i;
const MARK_BEFORE = /(^|\s)[*✓✔][ \t]*([A-Da-d])[ \t]*[.)]/;
const MARK_AFTER = /(^|\s)([A-Da-d])[ \t]*[.)][ \t]*[*✓✔][ \t]*/;
const ANSWER = /^\s*(?:respuesta(?:\s+correcta)?|clave|rta\.?|r\/)\s*[:=-]?\s*\(?([A-Da-d])\)?\s*\.?\s*$/im;
const WHY = /^\s*(?:explicaci[oó]n|justificaci[oó]n)\s*[:.-]\s*([\s\S]*)$/im;

// Splits at lines numbered in order (n, n+1, …), so "1. Leer 2. Escribir" inside a text does not start a question
// unless what follows it has options.
function split(text) {
  const lines = text.split("\n");
  const starts = [];
  lines.forEach((l, i) => {
    const m = l.match(NUMBERED);
    if (m && (!starts.length || Number(m[1]) === starts[starts.length - 1].n + 1)) starts.push({ n: Number(m[1]), i });
  });
  const parts = starts.map((s, k) => ({ number: s.n, text: lines.slice(s.i, starts[k + 1]?.i).join("\n") }));
  const real = parts.filter((p) => /(^|\s)[*✓✔]?\s*[aA]\s*[.)]/.test(p.text));
  if (real.length < 2 || real.length < parts.length) return [{ number: starts.length === 1 ? starts[0].n : null, text }];
  const lead = lines.slice(0, starts[0].i).join("\n").trim();
  if (lead) parts[0].lead = lead;
  return parts;
}

export function parsePasted(raw) {
  const whole = String(raw ?? "").replace(/\r/g, "").replace(/\u00a0/g, " ").trim();
  if (!whole) return [];
  const parts = split(whole);
  const key = parts.length > 1 ? answerKeyFrom(whole, parts.map((p) => p.number)) : {};
  return parts.map((p, i) => {
    let text = p.text;
    if (parts.length > 1 && i === parts.length - 1) {
      const cut = text.search(/\n\s*(clave de respuestas|hoja de respuestas|respuestas|solucionario|clave)\b(?!\s*[:=-]?\s*\(?[A-Da-d]\)?\s*\.?\s*$)/im);
      if (cut > 0) text = text.slice(0, cut);
    }
    let answer = "";
    const why = text.match(WHY);
    if (why) text = text.slice(0, why.index);
    const said = text.match(ANSWER) ?? why?.[1].match(ANSWER);
    if (said) { answer = said[1].toUpperCase(); text = text.replace(ANSWER, ""); }
    const before = text.match(MARK_BEFORE);
    const after = before ? null : text.match(MARK_AFTER);
    if (before || after) answer = answer || (before ?? after)[2].toUpperCase();
    text = text.replace(new RegExp(MARK_BEFORE, "g"), "$1$2.").replace(new RegExp(MARK_AFTER, "g"), "$1$2. ");
    const q = parseQuestionText(text);
    const options = LETTERS.map((l, k) => {
      const o = q.options?.[k] ?? "";
      const marked = o.match(/^(.*\S)\s*[*✓✔]$/);
      if (marked && !answer) answer = l;
      return marked ? marked[1] : o;
    });
    return {
      number: p.number, stimulus: [p.lead, q.stimulus].filter(Boolean).join("\n\n"), stem: q.stem, options,
      answer: answer || key[p.number] || "", explanation: (why?.[1] ?? "").replace(ANSWER, "").trim(),
    };
  }).filter((q) => q.stem || q.options.some(Boolean));
}
