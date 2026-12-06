// Per-viewer convenience only: an unfinished attempt survives a reload in this browser.
// Every read and write can fail (private mode, blocked storage), so the app works without it.
const PREFIX = "icfes-practice:attempt:";

export function loadAttempt(slug, scope) {
  try {
    const raw = window.localStorage.getItem(PREFIX + slug + ":" + scope);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAttempt(slug, scope, attempt) {
  try {
    window.localStorage.setItem(PREFIX + slug + ":" + scope, JSON.stringify(attempt));
  } catch {
    /* storage unavailable: the attempt lives only in memory */
  }
}

export function clearAttempt(slug, scope) {
  try {
    window.localStorage.removeItem(PREFIX + slug + ":" + scope);
  } catch {
    /* nothing to clear */
  }
}

// The booklet of the newest unfinished attempt in this browser (so a reload reopens it), or null.
export function unfinishedSlug() {
  try {
    let best = null;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      const a = JSON.parse(window.localStorage.getItem(k));
      if (!a || a.submittedAt || a.assignmentId || !a.slug) continue;
      if (!best || (a.startedAt ?? 0) > best.startedAt) best = { slug: a.slug, startedAt: a.startedAt ?? 0 };
    }
    return best?.slug ?? null;
  } catch {
    return null;
  }
}
