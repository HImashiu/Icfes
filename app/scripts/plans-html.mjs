// The landing's plan tickets, from the same data the app shows (src/lib/plans.js). Placeholder: <!--PLANES-->.
import { PLANS, PRICES, priceOf } from "../src/lib/plans.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const CTA = {
  libre: '<a class="btn btn-primary" href="app/?empezar=1&amp;fuente=planes" data-ev="plan:libre">Practicar gratis</a>',
  plus: PRICES.published
    ? `<a class="btn btn-ink" href="app/#planes" data-ev="plan:plus">${PRICES.trialDays ? `Probar ${PRICES.trialDays} días gratis` : "Suscribirme"}</a>`
    : '<a class="btn btn-ink" href="#form-lista" data-ev="plan:plus">Reservar mi descuento</a>',
  colegio: '<a class="btn btn-cream" href="propuesta-colegios/?fuente=planes" data-ev="plan:colegio">Armar la propuesta</a>',
};

export function plansHtml(plans = PLANS) {
  return `<div class="plans">${plans.map((p) => {
    const price = priceOf(p);
    return `
          <article class="plan plan-${p.id} reveal">
            <span class="plan-state">${esc(p.state)}</span>
            <h3>${esc(p.name)}</h3>
            <p class="plan-who">${esc(p.who)}</p>
            <p class="plan-price"><b>${esc(price.main)}</b>${price.sub ? `<span>${esc(price.sub)}</span>` : ""}</p>
            <ul>${p.items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
            ${p.note ? `<p class="plan-note">${esc(p.note)}</p>` : ""}
            ${CTA[p.id] ?? ""}
          </article>`;
  }).join("")}
        </div>`;
}
