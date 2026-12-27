// Paying for Cóndor Plus (worker/pay.js). The card or the Nequi account is typed in Wompi's own window, never in a field
// of ours: the window gives a token and the worker does the rest.
import { authHeaders } from "./data.js";

const WIDGET = "https://checkout.wompi.co/widget.js";

export const PAY_ERRORS = {
  bad_email: "Escribe un correo válido.",
  not_accepted: "Marca las tres casillas para seguir.",
  price_changed: "El precio cambió mientras tenías esta página abierta. Vuelve a cargarla para ver el nuevo.",
  already_subscribed: "Esta cuenta ya tiene una suscripción.",
  trial_used: "Esta cuenta o esta tarjeta ya usó los días gratis. Puedes pagar el primer mes.",
  not_offered: "Ese plan ya no está disponible: falta muy poco para el examen. El plan mensual te alcanza.",
  no_code: "Ese código no existe o el parche ya terminó. Pídelo otra vez a quien paga.",
  already_in: "Ya estás en ese parche.",
  other_parche: "Ya estás en otro parche. Sal de ese primero.",
  full: "Ese parche ya tiene sus cuatro personas este mes.",
  already_claimed: "Ya pediste la garantía con esta cuenta.",
  not_met: "Con lo que hiciste en la app no se cumplen todas las condiciones de la garantía.",
  too_many: "Hiciste muchos intentos hoy. Inténtalo mañana.",
  method_refused: "Wompi no aceptó esa tarjeta o cuenta. Revisa los datos o usa otra.",
  play_closed: "Google Play no está disponible ahora. Actualiza Google Play y Chrome, y vuelve a abrir la app.",
  play_again: "Ya casi: toca el botón otra vez para abrir Google Play.",
  play_refused: "Google Play no confirmó esa compra. Si te cobraron, te devuelve el dinero en unos días.",
  wompi_down: "Wompi no responde ahora. No se cobró nada. Inténtalo en unos minutos.",
  sign_in_required: "Tu sesión se cerró. Entra otra vez con tu cuenta.",
  no_window: "No pudimos abrir la ventana de Wompi. Revisa tu conexión o quita el bloqueador de anuncios.",
};
export const payError = (e) => PAY_ERRORS[e?.message] ?? "No pudimos hacerlo ahora. Mira aquí mismo si aparece tu pago antes de intentarlo otra vez.";

async function api(what, body) {
  const res = await fetch(`${import.meta.env.BASE_URL}api/pay/${what}`, {
    method: body ? "POST" : "GET", headers: { ...(await authHeaders()), ...(body && { "Content-Type": "application/json" }) }, ...(body && { body: JSON.stringify(body) }),
  });
  const out = await res.json().catch(() => null); // a page instead of JSON: no worker here (local development)
  if (!res.ok || !out) throw new Error(out?.error ?? "try_again");
  return out;
}

// Wompi's window. Resolves with { token, type, brand, last, holder } when the person finishes; closing it says nothing.
let script = null;
function widget() {
  if (window.WidgetCheckout) return Promise.resolve(window.WidgetCheckout);
  script ??= new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = WIDGET;
    s.onload = () => (window.WidgetCheckout ? ok(window.WidgetCheckout) : no(new Error("no_window")));
    s.onerror = () => { s.remove(); no(new Error("no_window")); };
    document.head.appendChild(s);
  }).catch((e) => { script = null; throw e; });
  return script;
}

export const payApi = {
  me: (store = "web") => api(store === "play" ? "me?store=play" : "me"),
  playBuy: (b) => api("playbuy", b),
  playDone: (b) => api("playdone", b),
  subscribe: (b) => api("subscribe", b),
  month: (b) => api("month", b),
  cancel: () => api("cancel", {}),
  join: (code) => api("join", { code }),
  leave: (who = null) => api("leave", { who }),
  guarantee: () => api("guarantee", {}),
  claim: (b) => api("claim", b),
  async askMethod(key, onDone) {
    const Widget = await widget();
    new Widget({ widgetOperation: "tokenize", publicKey: key }).open((r) => {
      const p = r?.payment_source;
      if (p?.token) onDone({ token: p.token, type: p.type, brand: p.brand, last: String(p.lastFour ?? p.phoneNumber ?? "").slice(-4), holder: p.cardHolder ?? p.name });
    });
  },
  go: (url) => window.location.assign(url),
};

// A parche's link (…/app/?plus=CODE#planes). The code waits in this browser while the person signs in.
const CODE = "condor:plus-code";
export const parcheLink = (code) => `${window.location.origin}${import.meta.env.BASE_URL}?plus=${code}#planes`;
export function readParcheCode() {
  try {
    const q = new URLSearchParams(window.location.search);
    const code = q.get("plus");
    if (code != null) {
      q.delete("plus");
      history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}${window.location.hash}`);
      if (/^[A-Za-z0-9]{8}$/.test(code)) localStorage.setItem(CODE, code.toLowerCase());
    }
    return localStorage.getItem(CODE) ?? "";
  } catch { return ""; }
}
export function forgetParcheCode() { try { localStorage.removeItem(CODE); } catch { /* storage blocked */ } }

export const longDate = (d) => new Date(d).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });
export const plusDays = (n, from = new Date()) => new Date(from.getTime() + n * 864e5);
// The same day next month, or its last day when that month is shorter: as the database counts it.
export function plusMonth(from = new Date()) {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + 1, 1);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}
