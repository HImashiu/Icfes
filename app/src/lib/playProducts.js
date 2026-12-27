// What Cóndor sells in Google Play (docs/app-android.md). Google fixes the price of each product, so the price is part of
// its name: a new price in lib/plans.js is a new product, and what somebody saw is always what they pay.
//   plus_19900, parche_59900      subscriptions, base plan "mensual"; plus also has the offer "prueba" (free days)
//   ruta_49900, examen_44900, …   one payment. The exam plan costs more the farther the exam is, so it has one per step
// scripts/play-products.mjs creates them all; worker/play.js and screens/PlayCheckout.jsx use the same names.
import { PRICES } from "./plans.js";

export const PLAY_PACKAGE = "com.condoricfes.app";
export const PLAY_METHOD = "https://play.google.com/billing";
export const BASE_PLAN = "mensual";
export const TRIAL_OFFER = "prueba";
export const SUBSCRIPTIONS = ["plus", "parche"];

export const skuOf = (plan, cents) => `${plan}_${cents / 100}`;
export const planOfSku = (sku) => String(sku).match(/^(plus|parche|ruta|examen)_\d+$/)?.[1] ?? null;
export const isSubscription = (sku) => SUBSCRIPTIONS.includes(planOfSku(sku));

// Every product there can be with these prices: [{ sku, plan, price }].
export function playProducts(prices = PRICES) {
  const out = new Map();
  const add = (plan, price) => {
    const all = [price];
    if (prices.deal?.plans.includes(plan)) all.push(Math.floor((price * (100 - prices.deal.off)) / 1e4) * 100);
    for (const p of all) out.set(skuOf(plan, p * 100), { sku: skuOf(plan, p * 100), plan, price: p });
  };
  add("plus", prices.plus);
  add("parche", prices.parche.price);
  add("ruta", prices.ruta.price);
  const e = prices.examen;
  add("examen", e.min);
  for (let p = Math.ceil((e.min + 100) / 5000) * 5000 - 100; p <= e.max; p += 5000) if (p >= e.min) add("examen", p);
  add("examen", e.max);
  return [...out.values()];
}
