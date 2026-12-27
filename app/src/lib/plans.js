// Cóndor's plans: the one place where what each plan has, and what it costs, is written. The landing page
// (scripts/build-site.mjs), the plans screen (screens/Plans.jsx) and their tests read it.
//
// What Plus sells (Juan, 2026-12-26: "keep the limit and make the plus plan let the use of more questions"): a bigger
// daily allowance, and more exams open each month. It is paid by the month ("Mensual, no un solo pago"). Everyone keeps
// the free one, and no plan sells answers or simulacros (`isAllowed`).
//
// The ICFES forbids profiting «directa o indirectamente» from its booklets, so charging for more of its questions needs
// its written permission first. The bank is only ICFES booklets.
//
// PRICES.published stays false until the prices are decided and the use of the ICFES material in a paid product is
// cleared with the ICFES or a lawyer. While it is false every page says «precio por definir» and nobody is charged.
import { DEFAULT_DAILY_QUESTIONS, FIRST_DAY_QUESTIONS, PLUS_DAILY_QUESTIONS } from "./practiceQuota.js";

export const PRICES = {
  published: false,
  // COP a month (working hypothesis, 2026-12-26). That day: saber911.com 19.900, mentevo.app 29.900, RedSaber 30.000,
  // pilas11.com 59.000 a month; Duolingo Super 14.900 in Colombia (geopriced.com).
  plus: 19900,
  // Free days before the first charge, once per account and per card (migration 0059). 0 turns the trial off.
  trialDays: 7,
  // COP per student per year, by how many students the school enrols: [from, price]. Working hypothesis, 2026-12-26.
  // Reference that day: sabero.co/es/colegios charges 112.000 (10-29 students) down to 48.000 (100 or more).
  school: [[1, 90000], [50, 70000], [150, 55000]],
};

export const PLANS = [
  {
    id: "libre",
    name: "Estudiante",
    who: "Para practicar por tu cuenta",
    price: "Gratis",
    state: "Disponible",
    items: [`${DEFAULT_DAILY_QUESTIONS} preguntas del ICFES al día (${FIRST_DAY_QUESTIONS} el primero), con corrección al instante`, "Un grupo nuevo de preguntas cada mes", "Simulacros con puntaje de 0 a 500", "Repaso de errores, plan y meta diaria", "Amigos y parches de estudio"],
  },
  {
    id: "plus",
    name: "Cóndor Plus",
    who: "Para practicar más cada día",
    paid: true,
    state: PRICES.published ? "Disponible" : "En preparación",
    unit: "al mes",
    items: [`Hasta ${PLUS_DAILY_QUESTIONS} preguntas al día, en vez de ${DEFAULT_DAILY_QUESTIONS}`, "8 exámenes abiertos cada mes, en vez de 2", `${PRICES.trialDays} días gratis para probarlo`, "Después pagas mes a mes: lo dejas cuando quieras"],
    note: `El plan gratis sigue: ${DEFAULT_DAILY_QUESTIONS} preguntas cada día.`,
  },
  {
    id: "colegio",
    name: "Colegios",
    who: "Para coordinación y rectoría",
    paid: true,
    state: "Con propuesta",
    unit: "por estudiante al año",
    items: ["Espacio del colegio con docentes, cursos y roles", "Tareas, calificación y simulacros en papel", "Informes por curso, área y estudiante", "Acompañamiento para arrancar en cuatro semanas"],
  },
];

export const planById = (id) => PLANS.find((p) => p.id === id) ?? null;
export const cop = (n) => `$${Math.round(n).toLocaleString("es-CO")}`;

// What one student costs a school of `students`, per year.
export const schoolRate = (students, tiers = PRICES.school) => tiers.reduce((rate, [from, price]) => (students >= from ? price : rate), tiers[0][1]);

// What the price line says. Without published prices, a paid plan never shows a number.
export function priceOf(plan, prices = PRICES) {
  if (!plan.paid) return { main: plan.price, sub: null };
  if (!prices.published) return { main: plan.id === "colegio" ? "A tu medida" : "Próximamente", sub: plan.id === "colegio" ? "según el número de estudiantes" : "precio por definir" };
  if (plan.id === "colegio") return { main: `Desde ${cop(Math.min(...prices.school.map(([, price]) => price)))}`, sub: plan.unit };
  return { main: cop(prices.plus), sub: plan.unit };
}

const NOT_FOR_SALE = /simulacros? (completos|ilimitados|extra)|cuadernillo|respuestas|sin límite/i;
export const isAllowed = (plan) => !plan.paid || !plan.items.some((t) => NOT_FOR_SALE.test(t));

// What students think is fair, asked when they reserve Plus (saved with their email, save_lead).
export const FAIR_PRICES = [[10000, "$10.000"], [15000, "$15.000"], [20000, "$20.000"], [30000, "$30.000 o más"]];
