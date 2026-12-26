// What each lámina of the album shows. No imports: the landing's build (scripts/landing-html.mjs) reads it too.
// New questions for each of an area's four láminas. The second one is also when its percentage first appears (student.js MIN_AREA_ANSWERS).
export const RANKS = [10, 40, 100, 200];
export const PATTERNS = ["dots", "stripes", "rays", "foil"];

// The art is type: the signs of each test, set huge. `serif` uses the site's italic.
export const AREA_ART = {
  "Lectura crítica": [["Aa", "Letra menuda"], ["“ ”", "Entre comillas"], ["¿?", "Buena pregunta"], ["¶", "Punto aparte", true]],
  "Matemáticas": [["x", "Despejé la x", true], ["%", "Por ciento"], ["√2", "Irracional"], ["π", "Redondo", true]],
  "Sociales y ciudadanas": [["§", "Primer artículo"], ["S. XX", "Otro siglo"], ["1810", "Grito"], ["1991", "Constituyente"]],
  "Ciencias naturales": [["H₂O", "Gota a gota"], ["pH", "Ni ácido ni base"], ["F=ma", "Con fuerza", true], ["ATP", "Pura energía"]],
  "Inglés": [["Hi!", "First words", true], ["-ed", "Past simple"], ["if", "Second conditional", true], ["The end", "No subtitles", true]],
};
