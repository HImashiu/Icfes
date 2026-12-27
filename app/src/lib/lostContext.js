// A question that points at a text, table or graph the student cannot see, because the scan lost it without leaving a
// mark ("¿Cuál… se enuncia en el texto?" on its own). Nobody can answer it, so the exam build hides it (sync-exams).
// It stays shown when it has anything of its own to look at: a passage, a group, a figure, a picture, a table, or a
// stem long enough to carry the text itself.
const THING = "(?:textos?|fragmentos?|párrafos?|situaci[oó]n(?:es)?|informaci[oó]n|gráfic[ao]s?|tablas?|figuras?|imagen|imágenes|caricaturas?|diagramas?|mapas?|afirmaci[oó]n(?:es)?|opini[oó]n(?:es)?)";
const SHEET = "(?:textos?|fragmentos?|tablas?|gráfic[ao]s?|figuras?|imagen|imágenes|caricaturas?|diagramas?)";
const POINTS_BACK = new RegExp([
  `\\b${THING} anterior(?:es)?(?![a-záéíóúñ])`,
  `(?<![a-záéíóúñ])anterior(?:es)? ${THING}(?![a-záéíóúñ])`,
  `(?<![a-záéíóúñ])(?:en|de|del|con|según|ver|que) (?:el |la |los |las |est[ea] |est[oa]s )?(?:dos )?${SHEET}(?![a-záéíóúñ])`,
].join("|"), "i");
const OWN_TABLE_OR_PICTURE = /\||<table|<img|!\[|\[Tabla:|\[\[figura:/i;
// "la siguiente tabla", or a text that the stem itself quotes or lays out in paragraphs.
const BRINGS_IT = /\bsiguientes? (?:texto|fragmento|tabla|gráfic[ao]|figura|imagen|caricatura|diagrama|mapa|información|situación)|\n\s*\n|[«“"][^»”"]{60,}[»”"]/i;
const MAX_ALONE = 260;

export function lostContext(q, { figure = false } = {}) {
  const stem = String(q.stem_md ?? "").trim();
  if (figure || q.group_id || String(q.stimulus_md ?? "").trim() || String(q.passage_md ?? "").trim()) return false;
  const all = [stem, ...(q.options ?? []).map((o) => o.text_md ?? "")].join("\n");
  if (stem.length > MAX_ALONE || OWN_TABLE_OR_PICTURE.test(all) || BRINGS_IT.test(stem)) return false;
  return POINTS_BACK.test(stem);
}
