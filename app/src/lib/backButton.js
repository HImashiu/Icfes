import { useEffect, useRef } from "react";
import { addStep } from "./overlay.js";

// The phone's Back button (and the browser's): every screen of the student app is a step in the browser's history, so
// going back shows the screen before instead of closing the app. The teacher panel keeps its own addresses.
//   place: { view, … } what is on screen, in plain values. restore(place): puts a place from before on screen.
// A step is only added once the person has touched something: what the app opens by itself replaces the step it is on, and
// so do the screens in PASSING, which make no sense to come back to.
const PASSING = new Set(["test", "login", "liveJoin", "livePlay"]);
const OWN_HASH = { plans: /^#planes/, invite: /^#invitar/, friends: /^#(amigos|parche)/ };
const ANY_HASH = /^#(planes|invitar|amigos|parche|docente)/;

// What to do with the history when the screen changes. Pure, for tests. state: what the current step holds.
export function step(state, place, acted) {
  const key = JSON.stringify(place);
  if (state?.key === key) return "stay";
  // A page opened by its address (#planes…) already made its own step.
  if (!state || !acted || PASSING.has(state.place.view)) return "replace";
  return state.before === key ? "back" : "push";
}

export function useBackButton(place, restore, off = false) {
  const key = JSON.stringify(place);
  const acted = useRef(false);
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  useEffect(() => {
    const act = () => { acted.current = true; };
    // Whatever restore() ends up showing takes this step's place: adding one here would trap the person in the app.
    const pop = (e) => { const s = e.state?.condor; if (s) { acted.current = false; restoreRef.current(s.place); } };
    window.addEventListener("pointerdown", act, true);
    window.addEventListener("keydown", act, true);
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("pointerdown", act, true);
      window.removeEventListener("keydown", act, true);
      window.removeEventListener("popstate", pop);
    };
  }, []);
  useEffect(() => {
    if (off) return;
    const state = window.history.state?.condor ?? null;
    const what = step(state, place, acted.current);
    // A new screen starts at its top (going back, the browser returns to where the person was).
    if (acted.current && (what === "push" || what === "replace")) try { window.scrollTo({ top: 0 }); } catch { /* jsdom */ }
    const { pathname, search, hash } = window.location;
    // An address stays with its own screen, and through the sign-in that a friend's link may ask for first.
    const url = pathname + search + (!ANY_HASH.test(hash) || OWN_HASH[place.view]?.test(hash) || place.view === "login" ? hash : "");
    if (what === "back") window.history.back();
    else if (what === "replace") window.history.replaceState({ condor: { key, place, before: state?.before ?? null } }, "");
    else if (what === "push") addStep({ condor: { key, place, before: state.key } }, url);
  }, [key, off]); // eslint-disable-line react-hooks/exhaustive-deps
}
