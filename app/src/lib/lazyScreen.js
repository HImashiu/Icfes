import { createElement, lazy, useState } from "react";

// Screens that load when they are first opened, so a student does not download the teacher panel, the founder's desk or
// the presentation. After a deploy the old files are gone: a screen that fails to load is asked for once more, and then
// the page reloads (at most once a minute; an attempt in progress is kept in this browser).
const KEY = "condor:chunk-reload";
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

export const isChunkError = (e) => /dynamically imported module|importing a module script|module script failed|Loading chunk|preload CSS|not a valid JavaScript MIME type/i.test(String(e?.message ?? e));

export async function loadChunk(load, { reload = () => window.location.reload(), now = Date.now, pause = 600 } = {}) {
  try { return await load(); } catch (first) {
    await wait(pause);
    try { return await load(); } catch {
      let last = 0;
      try { last = Number(window.sessionStorage.getItem(KEY) || 0); } catch { last = now(); }
      if (navigator.onLine === false || now() - last < 60e3) throw first;
      try { window.sessionStorage.setItem(KEY, String(now())); } catch { throw first; }
      reload();
      return new Promise(() => {}); // the page is on its way out: keep the loading state
    }
  }
}

export default function lazyScreen(load, name = "default") {
  // Already here (preloaded, or opened before): it is drawn at once. React's lazy() alone always shows the loading screen
  // for an instant first, and every section flashed when it was opened.
  let ready = null;
  const keep = (m) => { ready = m[name]; return { default: ready }; };
  const Late = lazy(() => loadChunk(load).then(keep));
  function Screen(props) {
    const [Now] = useState(() => ready ?? Late); // the same one while it is on screen, so it never loses its state
    return createElement(Now, props);
  }
  Screen.preload = () => (ready ? Promise.resolve(true) : load().then((m) => { keep(m); return true; }, () => false));
  return Screen;
}

// What a student needs next is fetched while the browser is idle, so opening it is instant and works if the signal drops.
export function preloadWhenIdle(screens) {
  if (typeof window === "undefined") return () => {};
  if (navigator.connection?.saveData) return () => {};
  const run = () => { screens.reduce((p, s) => p.then(() => s.preload()), Promise.resolve()); };
  if (window.requestIdleCallback) { const id = window.requestIdleCallback(run, { timeout: 4000 }); return () => window.cancelIdleCallback(id); }
  const id = setTimeout(run, 1500);
  return () => clearTimeout(id);
}
