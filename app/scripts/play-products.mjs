// Creates in Google Play everything the Android app sells, at the prices of src/lib/plans.js, for Colombia only.
//
//   node scripts/play-products.mjs                       shows what it would create, and asks Google nothing
//   PLAY_KEY_FILE=~/condor-play.json node scripts/play-products.mjs --apply
//
// PLAY_KEY_FILE is the service account's key (docs/app-android.md, step 4). Keep it out of the repository. It can run
// again whenever prices change: what exists is updated, nothing is removed, and who is already subscribed keeps
// their price, because each price is its own product.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { BASE_PLAN, PLAY_PACKAGE, TRIAL_OFFER, isSubscription, playProducts } from "../src/lib/playProducts.js";
import { PRICES, cop } from "../src/lib/plans.js";
import { googleToken, playAccount } from "../worker/play.js";

const REGIONS = process.env.PLAY_REGIONS_VERSION || "2025/03";
const BUY = "compra";
const TEXT = {
  plus: ["Cóndor Plus · mes a mes", "400 preguntas al día y 5 exámenes completos al mes. Se renueva cada mes hasta que canceles."],
  parche: ["Plan Parche · 4 personas", "Cóndor Plus para ti y tres personas más. Se renueva cada mes hasta que canceles."],
  ruta: ["Ruta 300+ · 12 semanas", "Doce semanas de Cóndor Plus con un plan de preguntas por semana. Un solo pago."],
  examen: ["Plus hasta el examen", "Cóndor Plus desde hoy hasta el Saber 11 de tu calendario. Un solo pago."],
};
const money = (n) => ({ currencyCode: "COP", units: String(n), nanos: 0 });
const listing = (plan) => ({ languageCode: "es-419", title: TEXT[plan][0], description: TEXT[plan][1] });

export function requests(prices = PRICES, regions = REGIONS) {
  const all = playProducts(prices), v = `regionsVersion.version=${encodeURIComponent(regions)}`, out = [];
  for (const p of all.filter((x) => isSubscription(x.sku))) {
    const at = `/subscriptions/${p.sku}`;
    out.push({ say: `suscripción ${p.sku} · ${cop(p.price)} al mes`, method: "PATCH", path: `${at}?allowMissing=true&updateMask=listings,basePlans&${v}`, body: {
      packageName: PLAY_PACKAGE, productId: p.sku, listings: [listing(p.plan)],
      basePlans: [{ basePlanId: BASE_PLAN, autoRenewingBasePlanType: { billingPeriodDuration: "P1M", gracePeriodDuration: "P3D", accountHoldDuration: "P30D", legacyCompatible: true, resubscribeState: "RESUBSCRIBE_STATE_ACTIVE" },
        regionalConfigs: [{ regionCode: "CO", newSubscriberAvailability: true, price: money(p.price) }] }],
    } });
    out.push({ say: "  activarla", method: "POST", path: `${at}/basePlans/${BASE_PLAN}:activate`, body: {} });
    if (p.plan === "plus" && prices.trialDays) {
      out.push({ say: `  ${prices.trialDays} días gratis, una vez por cuenta de Google`, method: "PATCH", path: `${at}/basePlans/${BASE_PLAN}/offers/${TRIAL_OFFER}?allowMissing=true&updateMask=phases,regionalConfigs,targeting&${v}`, body: {
        packageName: PLAY_PACKAGE, productId: p.sku, basePlanId: BASE_PLAN, offerId: TRIAL_OFFER,
        targeting: { acquisitionRule: { scope: { anySubscriptionInApp: {} } } },
        regionalConfigs: [{ regionCode: "CO", newSubscriberAvailability: true }],
        phases: [{ duration: `P${prices.trialDays}D`, recurrenceCount: 1, regionalConfigs: [{ regionCode: "CO", free: {} }] }],
      } });
      out.push({ say: "  activarlos", method: "POST", path: `${at}/basePlans/${BASE_PLAN}/offers/${TRIAL_OFFER}:activate`, body: {} });
    }
  }
  const once = all.filter((x) => !isSubscription(x.sku));
  out.push({ say: once.map((p) => `un solo pago ${p.sku} · ${cop(p.price)}`).join("\n"), method: "POST", path: "/oneTimeProducts:batchUpdate", body: { requests: once.map((p) => ({
    allowMissing: true, updateMask: "listings,purchaseOptions", regionsVersion: { version: regions },
    oneTimeProduct: { packageName: PLAY_PACKAGE, productId: p.sku, listings: [listing(p.plan)],
      purchaseOptions: [{ purchaseOptionId: BUY, buyOption: { legacyCompatible: true, multiQuantityEnabled: false }, regionalPricingAndAvailabilityConfigs: [{ regionCode: "CO", availability: "AVAILABLE", price: money(p.price) }] }] },
  })) } });
  out.push({ say: "  activarlos", method: "POST", path: "/oneTimeProducts/-/purchaseOptions:batchUpdateStates", body: { requests: once.map((p) => ({ activatePurchaseOptionRequest: { packageName: PLAY_PACKAGE, productId: p.sku, purchaseOptionId: BUY } })) } });
  return out;
}

if (process.argv[1]?.endsWith("play-products.mjs")) {
  const apply = process.argv.includes("--apply");
  let token = null;
  if (apply) {
    const file = (process.env.PLAY_KEY_FILE ?? "").replace(/^~/, homedir());
    let account = null;
    try { account = playAccount({ PLAY_ACCOUNT: readFileSync(file, "utf8") }); } catch { /* said below */ }
    if (!account) { console.error("Falta PLAY_KEY_FILE: la ruta de la llave JSON de la cuenta de servicio."); process.exit(1); }
    token = await googleToken(account);
  }
  for (const r of requests()) {
    console.log(r.say);
    if (!apply) continue;
    const res = await fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}${r.path}`, { method: r.method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(r.body) });
    if (!res.ok) { const e = await res.json().catch(() => null); console.error(`Google respondió ${res.status}: ${e?.error?.message ?? "sin detalle"}`); process.exit(1); }
  }
  console.log(apply ? "\nListo: todo quedó creado y activo en Google Play." : "\nEsto es solo la lista. Con --apply se crean en Google Play.");
}
