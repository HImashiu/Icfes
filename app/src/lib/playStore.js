// Google Play's shop, seen from the page. Only inside the Android app (a Trusted Web Activity, android/): there Chrome
// lends the page Google's own purchase window through two web standards, Digital Goods (prices and purchases) and
// Payment Request (the window). What was bought is only believed when worker/play.js asks Google.
import { PLAY_METHOD, PLAY_PACKAGE, planOfSku } from "./playProducts.js";

const HERE = "condor:in-play", DONE = "condor:play-done";

// The app opens the site with ?fuente=play and Android signs the referrer. Kept for this tab only: Chrome shares its
// storage with the app, and in Chrome people pay with Wompi.
export function inPlay() {
  try {
    if (sessionStorage.getItem(HERE) === "1") return true;
    const yes = document.referrer.startsWith(`android-app://${PLAY_PACKAGE}`) || new URLSearchParams(window.location.search).get("fuente") === "play";
    if (yes) sessionStorage.setItem(HERE, "1");
    return yes;
  } catch { return false; }
}

// The sure sign, for a page opened in another tab of the app: only there does Google answer.
export const playAnswers = () => goods().then(() => { try { sessionStorage.setItem(HERE, "1"); } catch { /* storage blocked */ } return true; }, () => false);

export const manageUrl = (sku) => `https://play.google.com/store/account/subscriptions?package=${PLAY_PACKAGE}${sku ? `&sku=${sku}` : ""}`;

let service = null;
function goods() {
  if (typeof window === "undefined" || !("getDigitalGoodsService" in window) || !("PaymentRequest" in window)) return Promise.reject(new Error("play_closed"));
  service ??= window.getDigitalGoodsService(PLAY_METHOD).then((s) => { if (!s) throw new Error("play_closed"); return s; }).catch(() => { service = null; throw new Error("play_closed"); });
  return service;
}

const done = () => { try { return JSON.parse(localStorage.getItem(DONE) || "[]"); } catch { return []; } };
const remember = (token) => { try { localStorage.setItem(DONE, JSON.stringify([...done().filter((t) => t !== token), token].slice(-20))); } catch { /* storage blocked */ } };
const FINAL = ["active", "trial", "past_due", "canceled", "approved", "declined"];

export const playStore = {
  // { price: "19900.000000", currency, trial: days } or null when Google does not sell it here.
  async details(sku) {
    const [d] = await (await goods()).getDetails([sku]);
    if (!d || !Number(d.price?.value)) return null;
    const m = String(d.freeTrialPeriod ?? "").match(/^P(?:(\d+)W)?(?:(\d+)D)?$/);
    return { value: Number(d.price.value), currency: d.price.currency, trial: m ? (Number(m[1] ?? 0) * 7) + Number(m[2] ?? 0) : 0 };
  },
  // Opens Google's window. Gives the purchase, or null when the person closes it. It has to start from a tap: if too
  // much time went by since the last one, it says play_again.
  async open({ sku, intent }) {
    const request = new window.PaymentRequest(
      [{ supportedMethods: PLAY_METHOD, data: { sku, obfuscatedProfileId: intent, obfuscatedAccountId: intent } }],
      { total: { label: "Total", amount: { currency: "COP", value: "0" } } }, // Google's window shows the real one
    );
    let answer;
    try { answer = await request.show(); } catch (e) {
      if (e?.name === "AbortError") return null;
      throw new Error(e?.name === "SecurityError" || e?.name === "NotAllowedError" ? "play_again" : "play_closed");
    }
    return { token: answer.details?.purchaseToken ?? answer.details?.token, close: (ok) => answer.complete(ok ? "success" : "fail").catch(() => {}) };
  },
  // Purchases on this phone that the server has not confirmed yet. Returns how many it asked about.
  async settle(api) {
    const known = new Set(done());
    const mine = (await (await goods()).listPurchases()).filter((p) => planOfSku(p.itemId) && !known.has(p.purchaseToken));
    for (const p of mine) {
      const r = await api.playDone({ sku: p.itemId, token: p.purchaseToken });
      if (FINAL.includes(r?.status)) remember(p.purchaseToken);
    }
    return mine.length;
  },
  remember,
};
