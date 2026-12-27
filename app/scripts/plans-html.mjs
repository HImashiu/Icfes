// The landing's plan tickets, from the same data the app shows (src/lib/plans.js). Placeholder: <!--PLANES-->.
import { PRICES, openPlans, priceOf } from "../src/lib/plans.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const CTA = {
  libre: '<a class="btn btn-primary" href="app/?empezar=1&amp;fuente=planes" data-ev="plan:libre">Practicar gratis</a>',
  colegio: '<a class="btn btn-cream" href="propuesta-colegios/?fuente=planes" data-ev="plan:colegio">Armar la propuesta</a>',
};

const PAY = { plus: PRICES.trialDays ? `Probar ${PRICES.trialDays} días gratis` : "Suscribirme", examen: "Elegir mi calendario", ruta: "Elegir mi meta", parche: "Armar mi parche" };
const cta = (p) => (!p.student ? CTA[p.id] ?? "" : PRICES.published
  ? `<a class="btn btn-ink" href="app/#planes" data-ev="plan:${p.id}">${PAY[p.id]}</a>`
  : `<a class="btn btn-ink" href="#form-lista" data-ev="plan:${p.id}">Reservar mi descuento</a>`);

export function plansHtml(plans = openPlans()) {
  return `<div class="plans">${plans.map((p) => {
    const price = priceOf(p);
    return `
          <article class="plan plan-${p.id} reveal">
            <span class="plan-state">${esc(p.state)}</span>
            <h3>${esc(p.name)}</h3>
            <p class="plan-who">${esc(p.who)}</p>
            <p class="plan-price"><b>${esc(price.main)}</b>${price.sub ? `<span>${esc(price.sub)}</span>` : ""}</p>
            <ul>${p.items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
            ${p.note ? `<p class="plan-note">${esc(p.note)}${p.terms ? ` <a href="${esc(p.terms)}">Condiciones</a>` : ""}</p>` : ""}
            ${cta(p)}
          </article>`;
  }).join("")}
        </div>`;
}
