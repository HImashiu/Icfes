// Cóndor's plans: the one place where what each plan has, and what it costs, is written. The landing page
// (scripts/build-site.mjs), the plans screen (screens/Plans.jsx) and their tests read it.
//
// What Plus sells (Juan, 2026-12-26: "keep the limit and make the plus plan let the use of more questions"): a bigger
// daily allowance, and more exams open each month. It has limits too ("we dont want someone to rob all questions",
// migration 0060). And the tools to study with
// them (lib/freeLimits.js: "Remove from free"). Everyone keeps the free one, with half an exam once ("Half a exam lifetime", migration 0062). No plan sells
// answers, booklets or anything without a limit (`isAllowed`).
//
// Every paid plan for a student is the same Plus for a different need: a month at a time (plus), until the day of the
// exam (examen, calendario A or B), twelve weeks towards a score (ruta) or four friends together (parche). None lasts a
// year ("instead of a yearly one, create a Calendario A or B plan, a 300+ plan"). What each one gives and costs is
// worked out here (`quoteOf`), by the screen and by the server.
//
// The ICFES forbids profiting «directa o indirectamente» from its booklets, so charging for more of its questions needs
// its written permission first. The bank is only ICFES booklets.
//
// The prices are decided (Juan, 2026-12-28: "Keep these prices"), the same on the site and in Google Play.
// PRICES.published stays false until the use of the ICFES material in a paid product is cleared with the ICFES or a
// lawyer. While it is false every page says «precio por definir» and nobody is charged.
import { EXAM_DATES, TARGETS } from "./goal.js";
import { FREE_REVIEWS, PLUS_EXAMS } from "./freeLimits.js";
import { PROMISE } from "./guarantee.js";
import { DEFAULT_DAILY_QUESTIONS, FIRST_DAY_QUESTIONS, PLUS_DAILY_QUESTIONS } from "./practiceQuota.js";

export const PRICES = {
  published: false,
  // COP a month. On 2026-12-26: saber911.com 19.900, mentevo.app 29.900, RedSaber 30.000,
  // pilas11.com 59.000 a month; Duolingo Super 14.900 in Colombia (geopriced.com).
  plus: 19900,
  // Free days before the first charge, once per account and per card (migration 0059). 0 turns the trial off.
  trialDays: 7,
  // One payment until the exam: this much for each 30 days left, never under `min` nor over `max`. With less than
  // `days` left the plan is not offered, a month is enough.
  examen: { month: 14900, min: 24900, max: 89900, days: 35 },
  // One payment, `days` days.
  ruta: { price: 49900, days: 84 },
  // A month for `people`, charged to one of them.
  parche: { price: 59900, people: 4 },
  // COP per student per year, by how many students the school enrols: [from, price].
  // Reference on 2026-12-26: sabero.co/es/colegios charges 112.000 (10-29 students) down to 48.000 (100 or more).
  school: [[1, 90000], [50, 70000], [150, 55000]],
  // The flash deal (Juan, 2026-12-27: "regular flash deals"): from Friday 6 p.m. to Sunday midnight, on the last weekend
  // of each month that ends in it. It is a real one: the server charges this price only then, and the price crossed out
  // is what the plan costs every other day. A countdown that starts over for each visitor, or a "before" nobody ever
  // paid, is misleading advertising (Ley 1480 de 2011, arts. 29, 30 and 33). Only plans of one payment, so nobody signs
  // up for a month that then goes up. null turns it off.
  deal: { off: 25, plans: ["examen", "ruta"] },
};

export const RUTA_TARGETS = TARGETS.filter((t) => t >= 300);
const DAY = 864e5;
export const examEnd = (cal) => new Date(`${EXAM_DATES[cal]}T23:59:59-05:00`);
const longDay = (iso) => new Date(`${iso}T12:00:00-05:00`).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });
export const examDay = (cal) => longDay(EXAM_DATES[cal]);

// The deal on at `now`, or null: { off, plans, from, until }. Bogotá is UTC-5 all year.
export function dealAt(now = new Date(), prices = PRICES) {
  if (!prices.deal) return null;
  const here = new Date(now.getTime() - 5 * 36e5); // Bogotá's clock, read in UTC
  const y = here.getUTCFullYear(), m = here.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 1, 0));
  const sunday = last.getUTCDate() - last.getUTCDay();
  const until = new Date(Date.UTC(y, m, sunday, 24 + 5));
  const from = new Date(Date.UTC(y, m, sunday - 2, 18 + 5));
  return now >= from && now < until ? { ...prices.deal, from, until } : null;
}
const dealt = (id, cents, at, prices) => {
  const d = at && dealAt(at, prices);
  return d?.plans.includes(id) ? { cents: Math.floor((cents * (100 - d.off)) / 1e6) * 1e4, was: cents, deal: d } : { cents };
};

// What a plan costs and gives when it starts at `from` (now, or the day what is already paid ends): { cents, until } for
// examen, { cents, days } for ruta, { cents } for a month. null when that plan cannot be bought.
// `at`: the moment of paying. With it, the deal of that moment counts, and `was` is the price without it.
export function quoteOf(id, { cal = null, from = new Date(), at = null } = {}, prices = PRICES) {
  if (id === "plus") return { cents: prices.plus * 100 };
  if (id === "parche") return { cents: prices.parche.price * 100 };
  if (id === "ruta") return { ...dealt(id, prices.ruta.price * 100, at, prices), days: prices.ruta.days };
  if (id !== "examen" || !Object.hasOwn(EXAM_DATES, cal ?? "")) return null;
  const until = examEnd(cal), days = Math.ceil((until - from) / DAY), p = prices.examen;
  if (days < p.days) return null;
  const price = Math.round(((days / 30) * p.month) / 5000) * 5000 - 100;
  return { ...dealt(id, Math.min(Math.max(price, p.min), p.max) * 100, at, prices), until };
}
// The calendars that can still be bought, the nearest one first.
export const calendars = (from = new Date()) => Object.keys(EXAM_DATES).filter((cal) => quoteOf("examen", { cal, from })).sort((a, b) => examEnd(a) - examEnd(b));

const soon = PRICES.published ? "Disponible" : "En preparación";
export const PLANS = [
  {
    id: "libre",
    name: "Estudiante",
    who: "Para practicar por tu cuenta",
    price: "Gratis",
    state: "Disponible",
    items: [`${DEFAULT_DAILY_QUESTIONS} preguntas del ICFES al día (${FIRST_DAY_QUESTIONS} el primero), con corrección al instante`, "Un grupo nuevo de preguntas cada mes", "Medio simulacro, una vez: una sesión con tiempo", `Qué practicar hoy y ${FREE_REVIEWS} errores para repasar cada día`, "Amigos y parches de estudio"],
  },
  {
    id: "plus",
    name: "Cóndor Plus",
    who: "Para practicar más cada día",
    paid: true,
    student: true,
    state: soon,
    unit: "al mes",
    items: [`Hasta ${PLUS_DAILY_QUESTIONS} preguntas al día, en vez de ${DEFAULT_DAILY_QUESTIONS}`, `${PLUS_EXAMS} simulacros completos al mes, con puntaje de 0 a 500`, "5 exámenes para practicar cada mes, en vez de 2", "Práctica a medida: eliges competencia y dificultad", "Tu plan de la semana y todos tus errores para repasar", `${PRICES.trialDays} días gratis para probarlo`, "Después pagas mes a mes: lo dejas cuando quieras"],
    how: [`${PRICES.trialDays} días gratis para probarlo`, "Después pagas mes a mes: lo dejas cuando quieras"], // on Planes, where what it gives is already above
    note: `El plan gratis sigue: ${DEFAULT_DAILY_QUESTIONS} preguntas cada día.`,
  },
  {
    id: "examen",
    name: "Hasta el examen",
    who: "Para quien ya sabe cuándo presenta",
    paid: true,
    student: true,
    state: soon,
    items: ["Plus hasta el día de tu Saber 11", ...calendars().map((c) => `Calendario ${c}: ${examDay(c)}`), "Un solo pago: no se renueva ni guarda tu tarjeta", "Sale mejor que pagar mes a mes"],
  },
  {
    id: "ruta",
    name: "Ruta 300+",
    who: "Para ir por 300, 350 o 400",
    paid: true,
    student: true,
    state: soon,
    items: ["12 semanas de Plus con un solo pago", "Eliges tu meta: 300, 350 o 400", "Cada semana, cuántas preguntas hacer y en qué áreas", "Un tablero de 12 semanas que llenas practicando", "Con garantía: dinero de vuelta o más tiempo"],
    // The offer and where its conditions are, always together (lib/guarantee.js).
    note: PROMISE,
    terms: "privacidad#garantia",
  },
  {
    id: "parche",
    name: "Plan Parche",
    who: "Para cuatro que estudian juntos",
    paid: true,
    student: true,
    state: soon,
    items: ["Plus para 4 personas", "Paga uno; los otros tres entran con un código", "Cada quien con su cuenta y su avance", "Se paga mes a mes: lo dejan cuando quieran"],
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

// The plans to show today: Hasta el examen goes away when no exam is far enough.
export const openPlans = (now = new Date()) => PLANS.filter((p) => p.id !== "examen" || calendars(now).length);
export const planById = (id) => PLANS.find((p) => p.id === id) ?? null;
export const cop = (n) => `$${Math.round(n).toLocaleString("es-CO")}`;

// What one student costs a school of `students`, per year.
export const schoolRate = (students, tiers = PRICES.school) => tiers.reduce((rate, [from, price]) => (students >= from ? price : rate), tiers[0][1]);

// What the price line says. Without published prices, a paid plan never shows a number.
// `deal`: with the flash deal of `now`, if any (the app; the public pages are built once and would keep an old one).
export function priceOf(plan, prices = PRICES, now = new Date(), deal = false) {
  const at = deal ? now : null;
  if (!plan.paid) return { main: plan.price, sub: null };
  if (!prices.published) return { main: plan.id === "colegio" ? "A tu medida" : "Próximamente", sub: plan.id === "colegio" ? "según el número de estudiantes" : "precio por definir" };
  if (plan.id === "colegio") return { main: `Desde ${cop(Math.min(...prices.school.map(([, price]) => price)))}`, sub: plan.unit };
  if (plan.id === "examen") {
    const all = calendars(now).map((cal) => quoteOf("examen", { cal, from: now, at }, prices)).sort((a, b) => a.cents - b.cents);
    return { main: `${all.length > 1 ? "Desde " : ""}${cop(all[0].cents / 100)}`, sub: "un solo pago", ...(all[0].was && { was: cop(all[0].was / 100) }) };
  }
  if (plan.id === "ruta") { const q = quoteOf("ruta", { at }, prices); return { main: cop(q.cents / 100), sub: `un solo pago por ${prices.ruta.days / 7} semanas`, ...(q.was && { was: cop(q.was / 100) }) }; }
  if (plan.id === "parche") return { main: cop(prices.parche.price), sub: `al mes entre ${prices.parche.people}: ${cop(prices.parche.price / prices.parche.people)} cada uno` };
  return { main: cop(prices.plus), sub: plan.unit };
}

const NOT_FOR_SALE = /simulacros? (ilimitados|extra)|cuadernillo|respuestas|sin límite/i;
export const isAllowed = (plan) => !plan.paid || !plan.items.some((t) => NOT_FOR_SALE.test(t));

// What students think is fair, asked when they reserve Plus (saved with their email, save_lead).
export const FAIR_PRICES = [[10000, "$10.000"], [15000, "$15.000"], [20000, "$20.000"], [30000, "$30.000 o más"]];
