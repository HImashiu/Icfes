// The opening. index.html paints Cóndi at once, where Android's own splash leaves him, and he stays put until the first
// real screen is ready: no «Cargando», «Preparando…» or half-empty pages in between (Juan 2026-12-26). A screen that is
// still waiting carries data-boot-hold: "hard" is waited for (sign-in, the app's own code), "soft" only for a moment
// (its skeleton is already the page's shape). Then the curtain closes like a cartoon's iris around him.
const HOLD = (kind) => `[data-boot-hold="${kind}"]`;

export function liftBoot({ doc = document, now = () => performance.now(), soft = 1800, cap = 15000, quiet = 2, every = 50 } = {}) {
  const boot = doc.getElementById("boot"), root = doc.getElementById("root");
  if (!boot || !root) return () => {};
  let calm = 0, softFrom = null;
  const done = () => {
    clearInterval(timer);
    doc.documentElement.classList.remove("booting");
    boot.classList.add("gone");
    setTimeout(() => boot.remove(), 520);
  };
  const timer = setInterval(() => {
    const t = now();
    const hard = !root.querySelector(":scope > :not(.cx-ground)") || root.querySelector(HOLD("hard"));
    const half = !hard && root.querySelector(HOLD("soft"));
    if (half) softFrom ??= t;
    const waiting = hard || (half && t - softFrom < soft);
    calm = waiting ? 0 : calm + 1;
    if (calm >= quiet || t > cap) done();
  }, every);
  return () => clearInterval(timer);
}
