// The site's worker. It runs first for pages and the app's exam files and API (run_worker_first in wrangler.jsonc);
// images, styles, fonts and the app's built assets are served by Cloudflare directly. For pages it only sends other
// hosts to condoricfes.com and rate-limits the pages that show bank questions, then hands over to the static files.
//
// Who gets what:
//  - Anyone: exams/index.json (the catalog).
//  - Signed-in students: the questions (<slug>.json, .figures.json) and the tags and hints of the AI notes
//    (<slug>.enrich.json is served from <slug>.enrich.student.json, without explanations). Never the key files.
//    Answers come from POST /app/api/reveal, a few questions at a time, after answering (see reveal()).
//  - Teachers and school admins: every file, as before (printing, scanning paper sheets, reports).
//  - Nobody: <slug>.grade.json, the worker's own copy of keys, areas and notes (written by scripts/build-site.mjs).
//
// Defences against scraping, in order: 120 requests a minute per network address (EXAM_IP_RATE); a valid Supabase
// session checked with Supabase itself (/auth/v1/user); 60 requests a minute per account (EXAM_USER_RATE); a daily
// cap of different booklets per account and per trial school, and manual blocks (bank_open, migration 0036).
//
// Scores: when an attempt is delivered, reveal() grades it here and signs the score with GRADE_SECRET (HMAC-SHA256).
// The database keeps a delivered attempt's score only with a valid signature (migration 0032), so a score typed in
// the browser is never trusted.

import { growthCron, growthRoute } from "./growth.js";
import { deletionsCron, payCron, payRoute } from "./pay.js";
import { assetLinks } from "./play.js";

const OK_FOR = 5 * 60 * 1000;
const users = new Map(); // token -> { id, role, until }
const noted = new Map(); // `${id}:${slug}` -> until
const files = new Map(); // asset path -> { data, until } (grade and enrich files, parsed)

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});
const trim = (map) => { if (map.size > 5000) map.clear(); };
const STAFF = new Set(["teacher", "school_admin"]);

function rest(env, token, path, init = {}) {
  return fetch(`${env.SUPABASE_URL}${path}`, {
    ...init,
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

async function userOf(token, env) {
  const now = Date.now();
  const hit = users.get(token);
  if (hit && hit.until > now) return hit;
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  const res = await rest(env, token, "/auth/v1/user");
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  if (!user?.id) return null;
  if (user.is_anonymous && env.ALLOW_GUESTS !== "1") return null;
  let role = null;
  try {
    const r = await rest(env, token, `/rest/v1/profiles?select=role&id=eq.${user.id}`);
    if (r.ok) role = (await r.json())?.[0]?.role ?? null;
  } catch { /* no role: treated as a student */ }
  let until = now + OK_FOR;
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.exp) until = Math.min(until, payload.exp * 1000);
  } catch { /* keep the default */ }
  trim(users);
  const out = { id: user.id, role, staff: STAFF.has(role), guest: Boolean(user.is_anonymous), until };
  users.set(token, out);
  return out;
}

// "ok", or why the account may not open this booklet now: "access_blocked", "day_limit", "week_limit", "trial_limit"
// "month_set" (0057: not in this month's shared set) or "files_limit" (bank_open, migration 0036: limits by role, a whole-trial cap shared by a trial school's teachers,
// manual blocks). Before 0036 runs, the older note_exam_download (0031) is used. Other failures (Supabase slow) let the
// request through: the sign-in check already passed and students must never be locked out by an outage.
const DENIED = new Set(["access_blocked", "day_limit", "week_limit", "trial_limit", "files_limit", "month_set"]);
async function noteDownload(token, id, slug, env) {
  const k = `${id}:${slug}`;
  const now = Date.now();
  if ((noted.get(k) ?? 0) > now) return "ok";
  try {
    const res = await rest(env, token, "/rest/v1/rpc/bank_open", { method: "POST", body: JSON.stringify({ p_slug: slug }) });
    if (res.ok) {
      const verdict = await res.json().catch(() => "ok");
      if (DENIED.has(verdict)) return verdict;
    } else if (res.status === 404) {
      const old = await rest(env, token, "/rest/v1/rpc/note_exam_download", { method: "POST", body: JSON.stringify({ p_slug: slug }) });
      if (!old.ok) return (await old.text()).includes("download_limit") ? "day_limit" : "ok";
    } else {
      return "ok";
    }
  } catch { return "ok"; }
  trim(noted);
  noted.set(k, now + OK_FOR);
  return "ok";
}

// The answer for a denied booklet. 403 for a blocked account; 429 with the reason otherwise (the app explains it).
const denied = (verdict) => verdict === "access_blocked"
  ? json(403, { error: "access_blocked" })
  : json(429, { error: verdict === "files_limit" || verdict === "day_limit" ? "daily_limit" : verdict });

async function underLimit(limiter, key) {
  if (!limiter) return true;
  try { return (await limiter.limit({ key })).success; } catch { return true; }
}

async function asset(env, request, path) {
  const url = new URL(request.url);
  url.pathname = path;
  url.search = "";
  return env.ASSETS.fetch(new Request(url, { method: "GET" }));
}

async function assetJson(env, request, path) {
  const now = Date.now();
  const hit = files.get(path);
  if (hit && hit.until > now) return hit.data;
  const res = await asset(env, request, path);
  const data = res.ok ? await res.json().catch(() => null) : null;
  if (files.size > 60) files.clear();
  files.set(path, { data, until: now + 10 * 60 * 1000 });
  return data;
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function sign(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}

// AES-256-CBC with a key derived from the secret, then HMAC-SHA256 over iv+data. The database undoes it with
// pgcrypto (migration 0032): decrypt_iv(..., 'aes-cbc/pad:pkcs') and hmac(..., 'sha256').
async function seal(secret, text) {
  const enc = new TextEncoder();
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`${secret}enc`));
  const key = await crypto.subtle.importKey("raw", raw, { name: "AES-CBC" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const data = hex(await crypto.subtle.encrypt({ name: "AES-CBC", iv }, key, enc.encode(text)));
  const ivHex = hex(iv);
  return { iv: ivHex, data, sig: await sign(secret, ivHex + data) };
}

// The same arithmetic as scoreAttempt() in src/lib/exam.js, over the attempt's questions in their order.
function scoreOf(keys, answers, grade, key) {
  const areas = new Map();
  const add = (name, field) => {
    if (!areas.has(name)) areas.set(name, { name, total: 0, answered: 0, correct: 0, resp: [] });
    areas.get(name)[field] += 1;
  };
  for (const k of keys) {
    const section = grade.s[k];
    if (section == null) continue;
    add(section, "total");
    const given = answers[k];
    if (given) add(section, "answered");
    if (key.get(k) && given && key.get(k) === given) add(section, "correct");
    if (key.get(k)) areas.get(section).resp.push([given && key.get(k) === given ? 1 : 0, grade.o[k] || 4]);
  }
  const perArea = [...areas.values()];
  const sum = (f) => perArea.reduce((acc, a) => acc + a[f], 0);
  return { keyed: key.size > 0, correct: sum("correct"), answered: sum("answered"), total: sum("total"), perArea };
}

// A whole session graded from the answers in the database, blanks counted (the guarantee of Ruta 300+, worker/pay.js).
async function gradeSession(env, request, slug, answers) {
  if (!/^[\w.-]{1,80}$/.test(slug)) return null;
  const grade = await assetJson(env, request, `/app/exams/${slug}.grade.json`);
  return grade?.s ? scoreOf(Object.keys(grade.s), answers ?? {}, grade, new Map(Object.entries(grade.k ?? {}))) : null;
}

const stateOf = (a, now) => {
  if (a.status === "draft") return "draft";
  if (a.status === "closed") return "closed";
  if (a.due_at && Date.parse(a.due_at) < now) return "closed";
  if (a.opens_at && Date.parse(a.opens_at) > now) return "scheduled";
  return "active";
};
const revealAllowed = (a, now) => {
  const policy = a.reveal_policy ?? "after_submit";
  if (policy === "after_submit") return true;
  if (policy === "never") return false;
  return stateOf(a, now) === "closed";
};
const covers = (a, slug, key, section) =>
  a.exam_slug === slug && (Array.isArray(a.question_keys) && a.question_keys.length
    ? a.question_keys.map(String).includes(key)
    : a.scope === "all" || a.scope === section);

// POST /app/api/reveal { slug, keys: [...], answers?: {key: letter}, submit?: { client_id, assignment_id } }
// Returns the right answer (and the explanation, the key's notes) of each requested question, except questions of
// an activity still in progress that must stay hidden: a timed simulacro or a task with "corrección al final" that the
// student hasn't delivered, or a delivered one whose teacher shows the answers later. With `submit`, also the signed
// score of the delivered attempt.
async function reveal(request, env, user, token) {
  const body = await request.json().catch(() => null);
  const slug = typeof body?.slug === "string" ? body.slug.slice(0, 80) : "";
  const keys = Array.isArray(body?.keys) ? body.keys.slice(0, 400).map((k) => String(k).slice(0, 20)) : [];
  if (!/^[A-Za-z0-9_-]+$/.test(slug) || keys.length === 0) return json(400, { error: "bad_request" });
  const answers = body.answers && typeof body.answers === "object" ? body.answers : {};
  const submit = body.submit && typeof body.submit === "object" ? body.submit : null;

  const verdict = await noteDownload(token, user.id, slug, env);
  if (verdict !== "ok") return denied(verdict);
  const grade = await assetJson(env, request, `/app/exams/${slug}.grade.json`);
  if (!grade) return json(404, { error: "no_key" });

  const key = new Map(Object.entries(grade.k ?? {}));
  // The school's own versions of questions can change the key (question_overrides, readable by its students).
  try {
    const r = await rest(env, token, `/rest/v1/question_overrides?select=qkey,answer,explanation&exam_slug=eq.${encodeURIComponent(slug)}`);
    if (r.ok) for (const o of await r.json()) if (o.answer && /^[A-H]$/.test(o.answer)) key.set(String(o.qkey), o.answer);
  } catch { /* no overrides */ }

  // The student's activities that cover these questions, and which of them they already delivered.
  const now = Date.now();
  let assignments = [];
  let delivered = new Set();
  try {
    const cols = "id,kind,exam_slug,scope,question_keys,reveal_policy,instant_feedback,status,due_at,opens_at";
    const r = await rest(env, token, `/rest/v1/assignments?select=${cols}&exam_slug=eq.${encodeURIComponent(slug)}`);
    if (r.ok) assignments = await r.json();
    else if (r.status === 400) {
      const r2 = await rest(env, token, `/rest/v1/assignments?select=id,kind,exam_slug,scope,question_keys,reveal_policy,status,due_at,opens_at&exam_slug=eq.${encodeURIComponent(slug)}`);
      if (r2.ok) assignments = await r2.json();
    }
    if (assignments.length) {
      const ra = await rest(env, token, `/rest/v1/attempts?select=assignment_id&profile_id=eq.${user.id}&submitted_at=not.is.null&assignment_id=in.(${assignments.map((a) => a.id).join(",")})`);
      if (ra.ok) delivered = new Set((await ra.json()).map((x) => x.assignment_id));
    }
  } catch { /* none */ }
  // Delivering an assignment does not unlock its answers here: they come from a second call, once the attempt is
  // saved in the database (so a student can't ask for the answers of a simulacro and keep answering it).
  const submitting = submit?.assignment_id ? assignments.find((a) => a.id === submit.assignment_id) ?? { id: submit.assignment_id } : null;
  const hidden = (k) => assignments.some((a) => {
    if (!covers(a, slug, k, grade.s[k])) return false;
    const st = stateOf(a, now);
    if (st === "closed" || st === "draft") return delivered.has(a.id) && !revealAllowed(a, now);
    // Active or programmed: hidden until delivered (a timed simulacro always; a practice unless the teacher turned on
    // corrección inmediata), then by the reveal policy.
    if (!delivered.has(a.id)) return a.kind === "exam" || a.instant_feedback === false || a.reveal_policy === "never";
    return !revealAllowed(a, now);
  });

  const enrich = grade.e ? await assetJson(env, request, `/app/exams/${slug}.enrich.json`) : null;
  const out = { answers: {}, enrich: {}, notes: {}, hidden: [] };
  for (const k of keys) {
    if (!key.has(k)) continue;
    if (!user.staff && (submitting || hidden(k))) { out.hidden.push(k); continue; }
    out.answers[k] = key.get(k);
    if (grade.n?.[k]) out.notes[k] = grade.n[k];
    const row = enrich?.questions?.[k];
    if (row) out.enrich[k] = row;
  }

  if (submit && env.GRADE_SECRET) {
    // A practice that includes questions of an activity still in progress gets no grade at all: otherwise delivering
    // one-question practices would tell a student the simulacro's answers.
    const blind = out.hidden.length > 0 && !submitting;
    const score = scoreOf(keys, answers, grade, blind ? new Map() : key);
    const text = JSON.stringify({
      v: 1, uid: user.id, slug, client_id: String(submit.client_id ?? ""), assignment_id: submit.assignment_id ?? null,
      at: new Date(now).toISOString(), score,
    });
    // The score travels encrypted: for an assignment the student must not learn it before the attempt is saved (it
    // would let them try answers until the score goes up). Free practice also gets it in clear.
    if (!submitting) out.score = score;
    out.receipt = await seal(env.GRADE_SECRET, text);
  }
  return json(200, out);
}

// One address for search engines: condoricfes.com. Public pages asked for on workers.dev or www get a 301 there (the
// app under /app/ stays on any host, so sessions and old QR codes keep working). A request with the header
// "x-condor-preview: 1" is served on workers.dev as is, for checks from places that cannot reach the domain.
export const HOME_HOST = "condoricfes.com";
// GET /app/api/radar: the posts about the ICFES that the radar worker (radar/index.js) keeps in KV, for the founder's
// panel (#admin/posts). Only accounts in app_admins (am_admin(), migration 0037).
export async function radar(request, env) {
  if (request.method !== "GET") return json(405, { error: "get_only" });
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!(await underLimit(env.EXAM_IP_RATE, `ip:${ip}`))) return json(429, { error: "too_many_requests" });
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length > 4096 || token.split(".").length !== 3) return json(401, { error: "sign_in_required" });
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json(503, { error: "not_configured" });
  const r = await rest(env, token, "/rest/v1/rpc/am_admin", { method: "POST", body: "{}" });
  if (r.status === 401) return json(401, { error: "sign_in_required" });
  if (!r.ok || (await r.json().catch(() => false)) !== true) return json(403, { error: "not_admin" });
  if (!env.RADAR) return json(200, { posts: [], state: null, missing: "kv" });
  const [posts, state] = await Promise.all([env.RADAR.get("posts", "json"), env.RADAR.get("state", "json")]);
  return json(200, { posts: posts ?? [], state: state ?? null });
}

export function canonicalRedirect(request, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (url.pathname === "/app" || url.pathname.startsWith("/app/")) return null;
  const host = url.hostname;
  const other = host === `www.${HOME_HOST}` || host.endsWith(".workers.dev");
  if (!other || request.headers.get("x-condor-preview") === "1") return null;
  return Response.redirect(`https://${HOME_HOST}${url.pathname}${url.search}`, 301);
}

// Public pages that show bank questions (solved questions, past exams by area, topic pages): a per-address limit, so
// nobody copies them by the hundred. Search engines Cloudflare has verified (Googlebot, Bingbot...) are not limited.
const LIMITED_PAGES = [/^\/pregunta-icfes\//, /^\/examenes-icfes-anteriores\/[^/]+\/[^/]+\//, /^\/preguntas-icfes\/[^/]+\/[^/]+\//];
export const isLimitedPage = (path) => LIMITED_PAGES.some((r) => r.test(path));

// Crawler log: one line per request from a search engine or other known bot (no address kept), read back with
// tools/crawl-report.mjs through Workers Logs. Shows what Google and Bing actually crawl, how often, and the status codes.
const BOTS = [
  ["Googlebot", /Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|AdsBot-Google/i], ["Bingbot", /bingbot|BingPreview|msnbot/i],
  ["Applebot", /Applebot/i], ["DuckDuckBot", /DuckDuck/i], ["YandexBot", /Yandex/i], ["Baiduspider", /Baiduspider/i],
  ["Facebook", /facebookexternalhit|meta-externalagent|facebookcatalog/i], ["WhatsApp", /WhatsApp/i], ["Twitterbot", /Twitterbot/i],
  ["AhrefsBot", /AhrefsBot/i], ["SemrushBot", /SemrushBot/i], ["AI", /GPTBot|ChatGPT|OAI-SearchBot|ClaudeBot|Claude-|anthropic|PerplexityBot|CCBot|Bytespider|Amazonbot/i],
  ["OtherBot", /bot\b|crawler|spider|slurp/i],
];
export function botOf(request) {
  const ua = request.headers.get("User-Agent") || "";
  const hit = BOTS.find(([, re]) => re.test(ua));
  const verified = request.cf?.verifiedBotCategory || "";
  if (!hit && !verified) return null;
  return { bot: hit ? hit[0] : "Verified", verified };
}

// IndexNow (Bing, Yandex, Seznam, Naver; Google ignores it): after a deploy, scripts/deploy-site.sh POSTs to /__indexnow
// and the worker submits the pages that changed in that build (site-dist/indexnow.json). The key file is /<key>.txt.
export const INDEXNOW_KEY = "c0nd0r7f3a9b41d28e6c5aa0b9e4d1f2";
async function indexNow(request, env) {
  if (request.method !== "POST") return json(405, { error: "post_only" });
  if (!(await underLimit(env.INDEXNOW_RATE, "indexnow"))) return json(429, { error: "too_many_requests" });
  const res = await env.ASSETS.fetch(new Request(new URL("/indexnow.json", request.url), { method: "GET" }));
  if (!res.ok) return json(404, { error: "no_list" });
  const { urls = [] } = await res.json();
  const urlList = urls.filter((u) => typeof u === "string" && u.startsWith(`https://${HOME_HOST}/`)).slice(0, 10000);
  if (!urlList.length) return json(200, { submitted: 0 });
  // Bing's endpoint first (it shares with the other IndexNow engines); the generic one answered 429 to new keys.
  const body = JSON.stringify({ host: HOME_HOST, key: INDEXNOW_KEY, keyLocation: `https://${HOME_HOST}/${INDEXNOW_KEY}.txt`, urlList });
  const results = {};
  for (const endpoint of ["https://www.bing.com/indexnow", "https://yandex.com/indexnow"]) {
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body });
      results[new URL(endpoint).hostname] = r.status;
    } catch { results[new URL(endpoint).hostname] = "error"; }
  }
  return json(200, { submitted: urlList.length, ...results });
}

export default {
  async fetch(request, env, ctx) {
    const res = await handle(request, env);
    const who = botOf(request);
    if (who) console.log(JSON.stringify({ crawl: 1, ...who, path: new URL(request.url).pathname, status: res.status, method: request.method }));
    return res;
  },
  // Hourly (wrangler.jsonc triggers): the Plus renewals that are due (worker/pay.js), and then the day's practice
  // reminders (worker/growth.js), which can use up the run's outgoing calls.
  async scheduled(event, env, ctx) {
    await payCron(env).catch((e) => console.log(JSON.stringify({ pay: 1, error: String(e).slice(0, 200) })));
    await deletionsCron(env).catch((e) => console.log(JSON.stringify({ deletions: 1, error: String(e).slice(0, 200) })));
    ctx.waitUntil(growthCron(env).catch((e) => console.log(JSON.stringify({ push: 1, error: String(e).slice(0, 200) }))));
  },
};

async function handle(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/__indexnow") return indexNow(request, env);
    if (path === "/.well-known/assetlinks.json") return assetLinks(env); // on any host, without redirects: Android asks for it
    const moved = canonicalRedirect(request, url);
    if (moved) return moved;
    const grown = await growthRoute(request, env, url);
    if (grown) return grown;
    if (isLimitedPage(path) && !request.cf?.verifiedBotCategory) {
      const ip = request.headers.get("CF-Connecting-IP") || "local";
      if (!(await underLimit(env.PAGE_IP_RATE, `page:${ip}`))) {
        return new Response("Demasiadas páginas seguidas. Espera un minuto y vuelve a intentarlo.", {
          status: 429, headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "60", "Cache-Control": "no-store" },
        });
      }
    }
    if (path === "/app/api/radar") return radar(request, env);
    const paid = await payRoute(request, env, url, { userOf, underLimit, grade: (slug, answers) => gradeSession(env, request, slug, answers) });
    if (paid) return paid;
    const isApi = path === "/app/api/reveal";
    const isExamFile = path.startsWith("/app/exams/") && path !== "/app/exams/index.json";
    if ((!isApi && !isExamFile) || request.method === "OPTIONS") return env.ASSETS.fetch(request);

    const ip = request.headers.get("CF-Connecting-IP") || "local";
    if (!(await underLimit(env.EXAM_IP_RATE, `ip:${ip}`))) return json(429, { error: "too_many_requests" });

    const auth = request.headers.get("Authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!token || token.length > 4096 || token.split(".").length !== 3) return json(401, { error: "sign_in_required" });
    const user = await userOf(token, env);
    if (!user) return json(401, { error: "sign_in_required" });
    if (!(await underLimit(env.EXAM_USER_RATE, `user:${user.id}`))) return json(429, { error: "too_many_requests" });

    if (isApi) {
      if (request.method !== "POST") return json(405, { error: "post_only" });
      return reveal(request, env, user, token);
    }

    const name = decodeURIComponent(path.slice("/app/exams/".length)).split("/")[0];
    const slug = name.split(".")[0].slice(0, 80);
    if (/\.grade\.json$|\.student\.json$/.test(name)) return json(404, { error: "not_found" });
    let servePath = null;
    if (!user.staff) {
      if (/\.(key|sidecar)\.json$/.test(name)) return json(403, { error: "teachers_only" });
      if (/\.enrich\.json$/.test(name)) servePath = `/app/exams/${slug}.enrich.student.json`;
    }
    const verdict = await noteDownload(token, user.id, slug, env);
    if (verdict !== "ok") return denied(verdict);

    const res = servePath ? await asset(env, request, servePath) : await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    // Never kept by shared caches; the browser may keep its own copy for an hour.
    out.headers.set("Cache-Control", "private, max-age=3600");
    out.headers.set("Vary", "Authorization");
    return out;
}
