// Schedules the videos of growth-videos.mjs on TikTok, Instagram and YouTube through Buffer, one a day at 6:30 p. m.
//   node scripts/publish-videos.mjs <folder with the .mp4> [--from 2027-01-12] [--apply]
// Without --apply it only prints the calendar. BUFFER_API_KEY: a personal key of Buffer (scopes: posts, assets), never in
// the repo. What was scheduled is written in docs/growth/videos/programados.json, so running it again adds only new ones.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DOCS = join(dirname(fileURLToPath(import.meta.url)), "../../docs/growth/videos");
export const NETWORKS = ["tiktok", "instagram", "youtube"];
const TAGS = { tiktok: "#icfes #saber11 #icfes2027 #grado11 #colombia", instagram: "#icfes #saber11 #icfes2027 #grado11 #preicfes", youtube: "#icfes #saber11 #shorts" };

// 6:30 p. m. in Colombia (UTC-5, no summer time), `i` days after `from`.
export const slot = (from, i) => new Date(Date.parse(`${from}T23:30:00Z`) + i * 864e5).toISOString();

export function postOf(v, service, channelId, assetId, dueAt) {
  const link = service === "youtube" ? "https://condoricfes.com/jugar/?fuente=youtube" : "condoricfes.com/jugar (enlace en el perfil)";
  return {
    text: `${v.cap}\n\nCinco preguntas más, sin crear cuenta: ${link}\nFuente: ICFES, Saber 11.\n\n${TAGS[service]}`,
    channelId, schedulingType: "automatic", mode: "customScheduled", dueAt, assets: [{ video: { id: assetId } }],
    metadata: { // TikTok asks to say when a video promotes one's own project
      tiktok: { tiktok: { isBrandOrganic: true } },
      instagram: { instagram: { type: "reel", shouldShareToFeed: true } },
      youtube: { youtube: { title: `${v.hook.replace(/\*/g, "")} | Pregunta ICFES`.slice(0, 100), categoryId: "27", type: "short", madeForKids: false } },
    }[service],
  };
}

export async function run({ folder, from, apply, key, log = console.log, api = "https://api.buffer.com", uploads = "https://uploads.buffer.com/uploads", file = join(DOCS, "programados.json") }) {
  const list = JSON.parse(readFileSync(join(DOCS, "preguntas.json"), "utf8"));
  const done = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const todo = list.filter((v) => NETWORKS.some((s) => !done[v.n]?.[s]));
  todo.forEach((v, i) => log(`${slot(from, i).slice(0, 10)}  6:30 p. m.  ${v.n}  ${v.cap}`));
  if (!apply) return log("Nothing was sent. Add --apply to schedule them."), done;
  const missing = todo.filter((v) => !existsSync(join(folder, `${v.n}.mp4`)));
  if (missing.length) throw new Error(`No video for ${missing.map((v) => v.n).join(", ")}`);
  const headers = { Authorization: `Bearer ${key}` };
  const ask = async (query, variables) => {
    const r = await fetch(api, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok || b.errors) throw new Error(`Buffer ${r.status}: ${b.errors?.[0]?.message ?? "no answer"}`);
    return b.data;
  };
  const orgs = (await ask("{ account { organizations { id name } } }")).account.organizations;
  if (orgs.length !== 1) throw new Error(`Expected one Buffer organization, found ${orgs.length}`);
  const organizationId = orgs[0].id;
  const channels = (await ask("query($o: OrganizationId!) { channels(input: { organizationId: $o }) { id name service } }", { o: organizationId })).channels.filter((c) => NETWORKS.includes(c.service));
  for (const s of NETWORKS) { const n = channels.filter((c) => c.service === s).length; if (n > 1) throw new Error(`${n} accounts of ${s}: leave only Cóndor's`); if (!n) log(`${s}: not connected, skipped`); }
  const b64 = (t) => Buffer.from(t).toString("base64");
  for (const [i, v] of todo.entries()) {
    const wanted = channels.filter((c) => !done[v.n]?.[c.service]);
    if (!wanted.length) continue;
    const bytes = readFileSync(join(folder, `${v.n}.mp4`));
    const up = await fetch(uploads, { method: "POST", body: bytes, headers: { ...headers, "Tus-Resumable": "1.0.0", "Content-Type": "application/offset+octet-stream", "Upload-Length": String(bytes.length), "Upload-Metadata": `filename ${b64(`${v.n}.mp4`)},organizationId ${b64(organizationId)}` } });
    const asset = await up.json().catch(() => ({}));
    if (!up.ok || !asset.id) throw new Error(`${v.n}: the upload failed (${up.status})`);
    for (const c of wanted) {
      const input = postOf(v, c.service, c.id, asset.id, slot(from, i));
      const r = (await ask("mutation($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id dueAt } } ... on MutationError { message } } }", { input })).createPost;
      if (!r.post) { log(`${v.n} ${c.service}: ${r.message}`); continue; } // a full queue in one network does not stop the others
      (done[v.n] ??= {})[c.service] = { id: r.post.id, at: input.dueAt };
      writeFileSync(file, `${JSON.stringify(done, null, 1)}\n`); // after each one: a cut in the middle repeats nothing
    }
  }
  return done;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), at = a.indexOf("--from");
  const tomorrow = new Date(Date.now() + 864e5 - 5 * 36e5).toISOString().slice(0, 10);
  run({ folder: a[0] ?? "videos", from: at >= 0 ? a[at + 1] : tomorrow, apply: a.includes("--apply"), key: process.env.BUFFER_API_KEY }).catch((e) => { console.error(e.message); process.exit(1); });
}
