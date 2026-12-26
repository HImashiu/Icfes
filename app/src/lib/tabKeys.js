// Arrow keys, Inicio and Fin move through any strip of tabs or single choice, as the platform's own controls do.
// One listener for the whole app. The options of a question keep their own keys (A to D, arrows change question).
const STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
export function tabKeys(e) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !(e.key in STEP || e.key === "Home" || e.key === "End")) return;
  const item = e.target?.closest?.('[role="tab"], [role="radio"]');
  const group = item?.closest('[role="tablist"], [role="radiogroup"]');
  if (!group || group.classList.contains("options")) return;
  const all = [...group.querySelectorAll(`[role="${item.getAttribute("role")}"]`)].filter((b) => !b.disabled);
  if (all.length < 2) return;
  const at = all.indexOf(item);
  const next = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : (at + STEP[e.key] + all.length) % all.length;
  e.preventDefault();
  e.stopPropagation();
  all[next].focus();
  all[next].click();
}
