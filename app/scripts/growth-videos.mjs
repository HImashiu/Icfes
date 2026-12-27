// Vertical videos for TikTok, Reels and Shorts: one ICFES question, five seconds to think, the answer and why.
//   node scripts/growth-videos.mjs <output folder> [part of a name]
// The questions are in docs/growth/videos/preguntas.json (only ones the site already publishes with their source).
// Needs ffmpeg and playwright. The videos are not committed. What matters stays inside x 60-960, y 150-1480: TikTok and
// Instagram put their buttons and the caption over the rest.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)("playwright");
const out = process.argv[2] ?? "videos";
const all = JSON.parse(readFileSync(join(here, "../../docs/growth/videos/preguntas.json"), "utf8")).filter((v) => !process.argv[3] || v.n.includes(process.argv[3]));
const FPS = 30, THINK = 5;
const COLOR = { "Ciencias naturales": "#5ED3B4", "Matemáticas": "#FFB547", "Inglés": "#C79BFF", "Sociales y ciudadanas": "#F59EC4", "Lectura crítica": "#8AB4FF" };
const font = (f) => `data:font/woff2;base64,${readFileSync(join(here, "../site/fonts", f)).toString("base64")}`;
const mark = readFileSync(join(here, "../public/brand/favicon.svg"), "utf8").replace(/<\?xml[^>]*>/, "");
const word = readFileSync(join(here, "../site/index.html"), "utf8").match(/<svg class="wordmark".*?<\/svg>/s)[0];
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Seconds of each part. Long questions go by fast on purpose (people pause them): nothing passes 30 seconds.
export function times(v) {
  const letters = v.q.length + v.o.join(" ").length;
  const read = Math.min(14, Math.max(3.2, letters / 24));
  const q = 1.9, think = q + read, answer = think + THINK, end = answer + 1.6 + v.why.length / 21;
  return { q, think, answer, end, total: end + 2.6 };
}

const page = (v) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:B;src:url(${font("bricolage-grotesque-normal-latin.woff2")});font-weight:200 800}
@font-face{font-family:F;src:url(${font("figtree-normal-latin.woff2")});font-weight:300 900}
*{box-sizing:border-box;margin:0}body{width:1080px;height:1920px;overflow:hidden;background:var(--c);color:#0D110F;font:600 44px/1.3 F;position:relative}
.grid{position:absolute;inset:0;background-image:linear-gradient(#0D110F14 2px,transparent 2px),linear-gradient(90deg,#0D110F14 2px,transparent 2px);background-size:90px 90px}
.s{position:absolute;left:60px;width:900px}
.area{display:inline-block;letter-spacing:-.01em!important;background:#0D110F;color:var(--c);font:800 40px/1 B;padding:20px 30px;border-radius:22px;transform:rotate(-2deg)}
#hook{top:0;height:1480px;display:flex;flex-direction:column;justify-content:center;gap:56px;align-items:flex-start;font:800 136px/1.02 B;letter-spacing:-.035em}
#hook em,#end em{font-style:normal;background:#0D110F;color:var(--c);padding:0 .16em;border-radius:.18em;display:inline-block;transform:rotate(-2deg)}
#hook p{font:700 48px/1.25 F;letter-spacing:0}
#main{top:160px;display:flex;flex-direction:column;gap:26px}
.card{background:#FBFAF5;border:6px solid #0D110F;border-radius:40px;box-shadow:0 12px 0 #0D110F;padding:44px 46px;font-size:var(--fs)}
.say{font:700 34px/1.2 F;color:#4a504c;margin-bottom:12px}
.op{background:#fff;border:6px solid #0D110F;border-radius:32px;box-shadow:0 9px 0 #0D110F;padding:22px 30px;display:flex;gap:26px;align-items:center;font-size:var(--os);line-height:1.22}
.op b{flex:none;width:76px;height:76px;border-radius:20px;background:var(--c);display:grid;place-items:center;font:800 42px/1 B}
.op.ok{background:#C8F04A}.op.ok b{background:#0D110F;color:#C8F04A}.op.no{display:none}
.ops{display:grid;gap:26px}.ops.two{grid-template-columns:1fr 1fr}.two .ok{grid-column:1/-1}
#foot{position:absolute;left:60px;width:900px}
.bar{height:34px;border:6px solid #0D110F;border-radius:20px;background:#fff;overflow:hidden}.bar i{display:block;height:100%;background:#0D110F}
#why{background:#0D110F;color:#fff;border-radius:36px;padding:36px 42px;font-size:46px;line-height:1.26}#why b{color:#C8F04A;font:800 50px/1.1 B;display:block;margin-bottom:12px}
.src{position:absolute;left:60px;top:1500px;font:600 28px/1.2 F}
.brand{position:absolute;left:60px;top:1600px;display:flex;gap:26px;align-items:center}.brand svg:first-child{width:130px;height:130px}.brand .wordmark{height:104px;width:auto;overflow:visible}
#end{top:0;height:1480px;display:flex;flex-direction:column;justify-content:center;gap:50px;font:800 124px/1.02 B;letter-spacing:-.035em;align-items:flex-start}
#end .url{background:#0D110F;color:#C8F04A;font:800 66px/1 B;letter-spacing:-.02em;padding:40px 46px;border-radius:36px}#end p{font:700 48px/1.25 F;letter-spacing:0}
</style><body style="--c:${COLOR[v.area]};--fs:46px;--os:42px"><div class="grid"></div>
<div class="s" id="hook"><span class="area">${v.area}</span><div>${esc(v.hook).replace(/\*(.+?)\*/, "<em>$1</em>")}</div><p>Pregunta del ICFES. Tienes ${THINK} segundos.</p></div>
<div class="s" id="main"><div><span class="area">${v.area}</span></div><div class="card">${v.area === "Inglés" ? '<p class="say">¿Cómo sigue la conversación?</p>' : ""}${esc(v.q)}</div><div class="ops${v.o.every((o) => o.length < 11) ? " two" : ""}">${v.o.map((o, i) => `<div class="op" data-l="${"ABCD"[i]}"><b>${"ABCD"[i]}</b><span>${esc(o)}</span></div>`).join("")}</div></div>
<div id="foot"><div class="bar"><i></i></div><div id="why"><b>Es la ${v.k}</b>${esc(v.why)}</div></div>
<div class="src">Fuente: ICFES, ${/^S11/.test(v.src) ? "Saber 11, " : ""}${v.src}</div>
<div class="s" id="end"><div>¿La <em>tenías</em>?</div><p>Hay cinco más, una por prueba, y no tienes que crear cuenta.</p><div class="url">condoricfes.com/jugar</div></div>
<div class="brand">${mark}${word}</div>
<script>
const T=${JSON.stringify(times(v))}, K=${JSON.stringify(v.k)}, $=(s)=>document.querySelector(s);
const ease=(x)=>1-Math.pow(1-Math.min(1,Math.max(0,x)),3);
window.fit=()=>{ // the largest letter that fits while they think and once the answer shows
  const low=()=>$("#main").offsetTop+$("#main").offsetHeight+44;
  for(let f=78;f>=30;f--){document.body.style.setProperty("--fs",f+"px");document.body.style.setProperty("--os",Math.min(62,f>50?f-6:f)+"px");
    const ops=[...document.querySelectorAll(".op")];ops.forEach(o=>o.classList.remove("ok","no"));if(low()+34>1470)continue;
    ops.forEach(o=>o.classList.add(o.dataset.l===K?"ok":"no"));if(low()+$("#why").offsetHeight<=1470)return f}return 0};
const show=(el,p,dy=60)=>{el.style.opacity=p;el.style.transform=p<1?"translateY("+(1-p)*dy+"px)":"none"};
window.seek=(t)=>{const inQ=t>=T.q&&t<T.end;
  $("#hook").style.display=t<T.q?"flex":"none";$("#end").style.display=t>=T.end?"flex":"none";
  for(const s of["#main","#foot",".src"])$(s).style.display=inQ?"":"none";
  if(t<T.q){const p=ease(t/.3+.55);$("#hook").style.transform="scale("+(.94+.06*p)+")"}
  if(inQ){[...$("#main").children].forEach((c,i)=>show(c,ease((t-T.q-i*.09)/.32)));
    const on=t>=T.answer;$("#foot").style.top=$("#main").offsetTop+$("#main").offsetHeight+44+"px";
    $(".bar").style.display=on||t<T.think?"none":"";$("#why").style.display=on?"":"none";
    $(".bar i").style.width=100*Math.max(0,1-(t-T.think)/${THINK})+"%";
    document.querySelectorAll(".op").forEach(o=>{o.className="op"+(on?(o.dataset.l===K?" ok":" no"):"");if(on&&o.dataset.l===K){const p=(t-T.answer)/.35;o.style.transform=p<1?"scale("+(1+.05*Math.sin(Math.PI*p))+")":"none"}});
    if(on)show($("#why"),ease((t-T.answer-.15)/.35))}
  if(t>=T.end)[...$("#end").children].forEach((c,i)=>show(c,ease((t-T.end-i*.12)/.35)))};
// Frames that look the same are taken once.
window.moving=(t)=>t<.4||(t>=T.q&&t<T.q+1)||(t>=T.think-.04&&t<T.answer+.7)||(t>=T.end&&t<T.end+.8);
</script>`;

// A tick each second while they think and two notes when the answer shows. Quiet, so a song or a voice fits on top.
function sound(v, file) {
  const t = times(v), beeps = [];
  for (let i = 0; i < THINK; i++) beeps.push([t.think + i, i === THINK - 1 ? 1175 : 880, 0.07, 0.28]);
  beeps.push([t.answer, 784, 0.16, 0.34], [t.answer + 0.13, 1175, 0.38, 0.34]);
  const src = beeps.map(([, f, d, g]) => ["-f", "lavfi", "-t", String(d), "-i", `sine=frequency=${f}:sample_rate=44100,volume=${g}*8,afade=t=out:st=0:d=${d}`]).flat();
  const graph = beeps.map(([at], i) => `[${i + 1}]adelay=${Math.round(at * 1000)}:all=1[a${i}]`).join(";") + `;[0]${beeps.map((_, i) => `[a${i}]`).join("")}amix=inputs=${beeps.length + 1}:normalize=0:duration=first[m]`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-t", String(t.total), "-i", "anullsrc=r=44100:cl=mono", ...src, "-filter_complex", graph, "-map", "[m]", file]);
}

async function make(browser, v) {
  const p = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.setContent(page(v)); await p.evaluate(() => document.fonts.ready);
  const size = await p.evaluate(() => fit());
  if (!size) throw new Error(`${v.n}: the text does not fit`);
  const wav = join(out, `${v.n}.wav`), file = join(out, `${v.n}.mp4`), t = times(v);
  sound(v, wav);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-", "-i", wav, "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-color_range", "tv", "-vf", "scale=in_range=pc:out_range=tv", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-threads", "1", file], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((r, j) => ff.on("close", (c) => (c ? j(new Error(`ffmpeg ${c}`)) : r())));
  let last = null, was = true;
  for (let i = 0; i < Math.round(t.total * FPS); i++) {
    const at = i / FPS, move = await p.evaluate((x) => moving(x), at);
    if (move || was || !last) { await p.evaluate((x) => seek(x), at); last = await p.screenshot({ type: "jpeg", quality: 93 }); }
    was = move;
    if (!ff.stdin.write(last)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end(); await done; await p.close(); rmSync(wav);
  console.log(`${v.n}  ${t.total.toFixed(1)} s  letter ${size}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(out)) mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(), queue = [...all];
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) await make(browser, queue.shift()); }));
  await browser.close();
}
