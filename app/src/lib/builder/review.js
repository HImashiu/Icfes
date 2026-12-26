// Advice about a question being written: common flaws of multiple-choice items that a rule can see. Never blocks saving.
const LETTERS = ["A", "B", "C", "D"];
const plain = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/[*_$]/g, "").replace(/\s+/g, " ").trim();
const num = (s) => { const m = plain(s).replace(/\./g, "").replace(",", ".").match(/^-?\d+(?:\.\d+)?(?=\s*\D{0,14}$)/); return m ? Number(m[0]) : null; };

// Letters in ascending order when the four options are different numbers, else null.
export function numericOrder(options) {
  const n = options.map(num);
  if (n.some((x) => x === null) || new Set(n).size < 4) return null;
  const units = new Set(options.map((o) => plain(o).replace(/^-?[\d.,\s]+/, "").toLowerCase()));
  return units.size > 1 ? null : [0, 1, 2, 3].sort((a, b) => n[a] - n[b]);
}

// The same words opening every option: they belong in the question.
export function sharedStart(options) {
  const words = options.map((o) => plain(o).split(" "));
  let k = 0;
  while (words.every((w) => w.length > k + 1 && w[k].toLowerCase() === words[0][k].toLowerCase())) k += 1;
  return k >= 2 ? words[0].slice(0, k).join(" ") : "";
}

export function reviewDraft(d, drafts = []) {
  const out = [];
  const texts = d.options.map(plain);
  const full = texts.every(Boolean);
  const stem = plain(d.stem);
  if (full) {
    const order = numericOrder(d.options);
    if (order && order.some((x, i) => x !== i)) out.push({ id: "order", text: "Los números van mejor de menor a mayor.", action: "Ordenar" });
    const start = sharedStart(d.options);
    if (start) out.push({ id: "start", text: `Las cuatro opciones empiezan con «${start}». Pásalo al enunciado.` });
    const k = LETTERS.indexOf(d.answer);
    if (k >= 0) {
      const others = Math.max(...texts.filter((_, i) => i !== k).map((t) => t.length));
      if (texts[k].length > 30 && texts[k].length > others * 1.5) out.push({ id: "long", text: "La correcta es mucho más larga que las demás: se adivina." });
    }
    if (texts.some((t) => /\b(todas|ninguna) (de )?(las|los) anteriores\b/i.test(t))) out.push({ id: "all", text: "El Saber 11 no usa «todas» ni «ninguna de las anteriores»." });
  }
  // «¿Cuál NO…?», «excepto»: fine when the word is in capitals or bold.
  const neg = /¿?\b(?:cuál|cuáles|qué|quién)[^.?]*?\b(no)\b|\b(excepto|incorrecta|incorrecto|falsa|falso)\b/i.exec(stem.slice(-140));
  const word = neg?.[1] ?? neg?.[2];
  if (word && word !== word.toUpperCase() && !new RegExp(`\\*\\*[^*]*\\b${word}\\b[^*]*\\*\\*`).test(d.stem)) out.push({ id: "neg", text: `Es una pregunta en negativo: pon «${word}» en negrita.` });
  const answered = drafts.filter((x) => x.answer);
  if (answered.length >= 5) {
    const top = LETTERS.map((l) => [l, answered.filter((x) => x.answer === l).length]).sort((a, b) => b[1] - a[1])[0];
    if (top[1] / answered.length >= 0.6) out.push({ id: "same", text: `En ${top[1]} de ${answered.length} la respuesta es ${top[0]}. Baraja las opciones de algunas.`, action: "Barajar" });
  }
  if (full && d.answer && !plain(d.explanation)) out.push({ id: "why", text: "Sin explicación, quien falla no sabe por qué.", action: "Explicación" });
  return out;
}

// The options in another order; the answer, the images and the feedback go with their option.
export function reorderOptions(d, order) {
  const pick = (list, empty) => order.map((i) => list?.[i] ?? empty);
  const k = LETTERS.indexOf(d.answer);
  return { ...d, options: pick(d.options, ""), optionImages: pick(d.optionImages, null), feedback: pick(d.feedback, ""), answer: k < 0 ? d.answer : LETTERS[order.indexOf(k)] };
}
export function shuffled(rand = Math.random) {
  const a = [0, 1, 2, 3];
  for (let i = 3; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.every((x, i) => x === i) ? [1, 2, 3, 0] : a;
}
