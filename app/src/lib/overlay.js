import { useEffect, useRef } from "react";

// Full screens that open over the page on a phone (a list of options, a form, a detail) and the steps of a flow. Each one
// is a step in the browser's history, so the phone's Back button closes the top one and leaves what was under it as it was.
const stack = [];
let count = 0;
let silent = 0; // Back moves this file makes by itself, which nobody else has to hear about
let after = null; // what to do once such a move is over
const at = (one) => window.history.state?.over === one?.id;
const move = (n, then = null) => { silent += 1; after = then; window.history.go(-n); };

// Registered when the module loads, before any screen: the page's own listeners must not see these steps.
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => {
    if (silent > 0) { silent -= 1; e.stopImmediatePropagation(); const then = after; after = null; then?.(); return; }
    if (stack.length && window.location.href !== stack[stack.length - 1].url) { // another page altogether: every screen goes
      for (const one of stack.splice(0)) { one.gone = true; one.close(); }
      return;
    }
    const top = stack.pop();
    if (!top) return;
    e.stopImmediatePropagation();
    top.gone = true;
    top.close();
    top.then?.();
  }, true);
  // The app was reloaded with one of these screens open: its step is of no use any more.
  if (window.history.state?.over) move(1);
}

// Takes the screens that already went away off the top, and tells how many steps of the history were theirs.
function clear(all = false) {
  const top = stack[stack.length - 1];
  if (!top || !(all || top.gone) || !at(top)) { while (stack.length && stack[stack.length - 1].gone) stack.pop(); return 0; }
  let n = 0;
  while (stack.length && (all || stack[stack.length - 1].gone)) { stack.pop().gone = true; n += 1; }
  return n;
}

// Moves to another page: the screens that were open give their step to it, so Back never lands on an empty one.
export function addStep(state, url) {
  const n = clear(true);
  if (n === 0) window.history.pushState(state, "", url);
  else if (n === 1) window.history.replaceState(state, "", url);
  else move(n - 1, () => window.history.replaceState(state, "", url));
}

// onClose: what takes the screen away. Returns leave(then): goes back, and only then runs `then` (so what it does, such as
// moving to another page, is added after this step is gone).
export function useOverlay(onClose) {
  const close = useRef(onClose);
  close.current = onClose;
  const me = useRef(null);
  useEffect(() => {
    const mine = { id: `${Date.now()}-${(count += 1)}`, url: window.location.href, close: () => close.current?.(), then: null, gone: false };
    me.current = mine;
    const { over: _, ...rest } = window.history.state ?? {};
    // One screen in place of another (a panel that leads to the next one) keeps its step.
    window.history[clear() ? "replaceState" : "pushState"]({ ...rest, over: mine.id }, "");
    stack.push(mine);
    return () => {
      if (mine.gone) return;
      mine.gone = true;
      setTimeout(() => { const n = clear(); if (n) move(n); }, 0);
    };
  }, []);
  return (then) => {
    const mine = me.current;
    if (!mine || mine.gone || mine.leaving) return;
    mine.leaving = true;
    mine.then = typeof then === "function" ? then : null;
    if (at(mine)) { window.history.back(); return; }
    mine.gone = true;
    mine.close(); mine.then?.();
  };
}
