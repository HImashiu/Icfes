// /jugar/: five questions, one per test, on one screen and without an account. It is where people from Instagram,
// TikTok and Facebook land (site/index.html sends them) and what a friend opens from «¿me ganas?».
// Behaviour: site/jugar.js; look: site/jugar.css. The rounds are picked by hand among the questions the
// site already publishes with their key (short, no picture, understood on their own), so the public set does not grow;
// if a booklet is missing from the data, its place is filled with the shortest public question of the same test.
export const ROUNDS = [
  [["Inglés", "ICFES-2018-2_2da-96"], ["Ciencias naturales", "S11-C16_2da-47"], ["Matemáticas", "ICFES-2019-1_1ra-9"], ["Sociales y ciudadanas", "ICFES-2018-1_2da-7"], ["Lectura crítica", "S11-A_1ra-38"]],
  [["Matemáticas", "ICFES-2020-1B_1ra-8"], ["Inglés", "ICFES-2019-1_2da-82"], ["Ciencias naturales", "ICFES-2014-86"], ["Sociales y ciudadanas", "ICFES-2014-51"], ["Lectura crítica", "ICFES-2019-1_1ra-39"]],
  [["Ciencias naturales", "S11-C_2da-62"], ["Inglés", "S11-P_2da-91"], ["Matemáticas", "S11-A_2da-26"], ["Sociales y ciudadanas", "S11-C16_1ra-86"], ["Lectura crítica", "ICFES-2018-1_1ra-62"]],
];
// Stories the question needs to be understood (the others in Lectura stand on their own).
const WITH_TEXT = new Set(["ICFES-2019-1_1ra-39", "ICFES-2018-1_1ra-62"].map((x) => x.toLowerCase()));

const idOf = (it) => `${it.b.name}-${it.q.number}`.toLowerCase();
const sizeOf = (it) => [it.q.stimulus_md, it.q.stem_md, ...it.q.options.map((o) => o.text_md)].join(" ").length;

// The instructions of «Complete las siete conversaciones» (with their worked example) are not a text to read: the card
// asks «¿Cómo sigue la conversación?» instead.
const onlyInstructions = (g) => /complete\s+las\s+\S+\s+conversaciones/i.test(String(g?.passage_md ?? "").replace(/<[^>]+>|&nbsp;/g, " "));

// The rounds, filled from the public questions of each test. Exported for tests.
export function chooseRounds(publicItems, find = () => null, rounds = ROUNDS) {
  const taken = new Set();
  const lists = {};
  const list = (area) => (lists[area] ??= publicItems(area, 400));
  const wanted = new Set(rounds.flat().map(([, id]) => id.toLowerCase()));
  // The shortest free one: on its own if there is any, else one with its text (nearly all of Lectura crítica needs it).
  const full = (it) => sizeOf(it) + (it.g?.passage_md?.length ?? 0);
  const spare = (area) => {
    const free = list(area).filter((it) => !taken.has(idOf(it)) && !wanted.has(idOf(it)) && !/[$|]/.test(`${it.q.stimulus_md ?? ""}${it.q.stem_md}${it.g?.passage_md ?? ""}`));
    return free.filter((it) => !it.g).sort((a, b) => sizeOf(a) - sizeOf(b))[0] ?? free.filter((it) => it.g?.passage_md).sort((a, b) => full(a) - full(b))[0] ?? null;
  };
  return rounds.map((round) => round.map(([area, id]) => {
    const own = find(area, id);
    // Last of all, one of another test: five questions are better than no page.
    const from = own ? area : [area, ...Object.keys(SHORT)].find((a) => spare(a));
    const hit = own ?? (from ? spare(from) : null);
    if (!hit) return null;
    taken.add(idOf(hit));
    return { ...hit, areaName: from, withText: WITH_TEXT.has(idOf(hit)) || (!own && Boolean(hit.g) && !onlyInstructions(hit.g)) };
  }).filter(Boolean)).filter((r) => r.length === 5);
}

const SHORT = { "Lectura crítica": "Lectura", "Matemáticas": "Mate", "Sociales y ciudadanas": "Sociales", "Ciencias naturales": "Ciencias", "Inglés": "Inglés" };

export function buildJugar({ siteUrl, write, esc, renderRich, areaOf, publicItems, find, icons, brand }) {
  const rounds = chooseRounds(publicItems, find);
  if (!rounds.length) { console.warn("[build-jugar] no public questions: /jugar/ was not written"); return false; }
  const clean = (s) => String(s ?? "").replace(/^\s*[·•]\s*/, "");
  const card = (it, r, i) => {
    const a = areaOf[it.areaName];
    const { q, b } = it;
    const text = it.withText && it.g ? `<div class="jg-text">${renderRich(it.g.passage_md)}</div>` : "";
    const stimulus = q.stimulus_md && q.stimulus_md !== q.stem_md ? renderRich(q.stimulus_md) : "";
    return `<section class="jg-q" data-r="${r}" data-i="${i}" data-id="${esc(idOf(it))}" data-key="${esc(b.answers[String(q.number)])}" data-area="${esc(a.slug)}" data-name="${esc(a.name)}" style="--c:${a.color}" hidden>
  <h2 class="jg-area" tabindex="-1"><span class="sr">Pregunta ${i + 1} de 5: </span>${esc(a.name)}</h2>
  <div class="jg-paper">${text}${stimulus}${it.areaName === "Inglés" && !text ? `<p class="jg-dir">¿Cómo sigue la conversación?</p>` : ""}<div class="jg-stem">${renderRich(q.stem_md)}</div></div>
  <div class="jg-opts">${q.options.map((o) => `<button type="button" class="jg-opt" data-l="${esc(o.letter)}"><b>${esc(o.letter)}</b><span>${renderRich(clean(o.text_md))}</span></button>`).join("")}</div>
  <p class="jg-src">Fuente: ICFES, Saber 11, ${esc(b.label)}, pregunta ${q.number}</p>
</section>`;
  };
  const title = "Juego ICFES: 5 preguntas reales, sin cuenta | Cóndor";
  const desc = "Cinco preguntas reales del ICFES Saber 11, una por prueba. Juega sin crear cuenta, mira cuántas aciertas y reta a tus amigos.";
  const url = `${siteUrl}jugar/`;
  write("jugar/", `<!doctype html>
<html lang="es-CO">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <meta name="description" content="${desc}" />
  <meta name="theme-color" content="#C8F04A" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="${url}" />
  ${icons}
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Cóndor" />
  <meta property="og:locale" content="es_CO" />
  <meta property="og:url" content="${url}" />
  <meta property="og:title" content="5 preguntas del ICFES. ¿Cuántas aciertas?" />
  <meta property="og:description" content="Una por prueba, sin crear cuenta." />
  <meta property="og:image" content="${siteUrl}img/og/growth/jugar.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="preload" href="../fonts/bricolage-grotesque-normal-latin.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="../fonts/figtree-normal-latin.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="../site.css" />
  <link rel="stylesheet" href="../landing.css" />
  <link rel="stylesheet" href="../jugar.css" />
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: "Juego ICFES: 5 preguntas reales", url, inLanguage: "es-CO", isAccessibleForFree: true, dateModified: "2026-12-26" })}</script>
  <!--ANALYTICS-->
</head>
<body class="landing jg">
  <header class="jg-top">
    <a class="brand" href="../" aria-label="Cóndor, inicio">${brand}</a>
    <ol class="jg-dots" aria-hidden="true"><li></li><li></li><li></li><li></li><li></li></ol>
  </header>
  <main id="contenido">
    <div class="jg-hello">
      <h1><span class="stk stk-ink">5 preguntas</span> <em class="script">del</em> ICFES</h1>
      <p id="jg-from">¿Cuántas aciertas? Una por prueba, sin crear cuenta.</p>
    </div>
    <div class="jg-stage">
      <div class="peek" id="jg-peek" aria-hidden="true"><div class="peek-head"><!--OWL_PEEK--></div></div>
      <div class="peek-hands" aria-hidden="true"><span class="peek-hand l"></span><span class="peek-hand r"></span></div>
      ${rounds.map((r, n) => r.map((it, i) => card(it, n + 1, i)).join("\n")).join("\n")}
      <section class="jg-end" id="jg-end" hidden>
        <p class="jg-end-top"><span class="stk stk-pink" id="jg-verdict"></span></p>
        <p class="jg-score" tabindex="-1" id="jg-score"><b></b><span>de 5</span></p>
        <ul class="jg-stamps" id="jg-stamps">${rounds[0].map((it) => it.areaName).concat().map((n) => `<li data-area="${areaOf[n].slug}" style="--c:${areaOf[n].color}"><span>${SHORT[n]}</span><b></b></li>`).join("")}</ul>
        <p class="jg-vs" id="jg-vs" hidden></p>
        <div class="jg-go">
          <a class="btn btn-ink" id="jg-more" href="../app/?empezar=1&amp;fuente=jugar">Seguir practicando</a>
          <p class="jg-why" id="jg-why"></p>
        </div>
        <div class="jg-dare">
          <label>Tu nombre, para el reto<input id="jg-name" maxlength="20" autocomplete="given-name" placeholder="Opcional" /></label>
          <a class="btn btn-go" id="jg-wa" target="_blank" rel="noopener" data-ev="share:jugar" href="https://wa.me/">Retar por WhatsApp</a>
        </div>
        <p class="jg-again"><button type="button" class="jg-link" id="jg-next">Jugar otras 5</button></p>
      </section>
      <noscript><p class="jg-paper">Activa JavaScript para jugar, o mira las <a href="../preguntas-icfes/">preguntas del ICFES con respuesta</a>.</p></noscript>
    </div>
  </main>
  <div class="jg-bar" id="jg-bar" role="status" hidden><strong></strong><span></span><button type="button" class="btn btn-ink" id="jg-ok">Siguiente</button></div>
  <footer class="jg-foot"><p>Plataforma independiente, no afiliada al ICFES. <a href="../">Conoce Cóndor</a> · <a href="../preicfes-para-colegios/">Soy docente</a> · <a href="../privacidad">Privacidad</a></p></footer>
  <script src="../site.js" defer></script>
  <script src="../jugar.js" defer></script>
</body>
</html>
`);
  return true;
}

// A ticket to the game for pages people read about the exam (dates, registration, results).
export const jugarStrip = (up) => `<div class="wrap narrow"><a class="jg-strip" href="${up}jugar/?fuente=guia" data-ev="jugar:strip"><b aria-hidden="true">5</b><span><strong>¿Cuántas aciertas hoy?</strong> Cinco preguntas reales, una por prueba, sin crear cuenta.</span><i>Jugar</i></a></div>`;
