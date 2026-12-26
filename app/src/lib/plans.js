// Cóndor's plans: the one place where what each plan has, and what it costs, is written. The landing page
// (scripts/build-site.mjs), the plans screen (screens/Plans.jsx) and their tests read it.
//
// Rule for anything paid: the ICFES publishes its booklets for free use, not for profit. A plan can charge for what
// Cóndor makes (tools, guides, reports, the school's workspace), never for access to ICFES questions. That is why
// `isAllowed` below refuses a paid plan that lists questions, simulacros or answers among what it sells.
//
// PRICES.published stays false until the prices are decided and the use of the ICFES material in a paid product is
// cleared with the ICFES or a lawyer. While it is false every page says «precio por definir» and nobody is charged.
export const PRICES = {
  published: false,
  plus: 39900, // COP, one payment until the exam date (working hypothesis)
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
    items: ["Preguntas del ICFES con corrección al instante", "Simulacros con puntaje de 0 a 500", "Repaso de errores, plan y meta diaria", "Amigos y parches de estudio"],
  },
  {
    id: "plus",
    name: "Cóndor Plus",
    who: "Para llegar con un plan más completo",
    paid: true,
    state: "En preparación",
    unit: "un solo pago, hasta tu examen",
    items: ["Guías de repaso por tema, escritas por Cóndor", "Tarjetas de repaso para el celular", "Informe mensual en PDF para tu familia"],
    note: "Practicar no cambia: las preguntas del ICFES no hacen parte de lo que se paga.",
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

const ICFES_CONTENT = /preguntas|simulacros? (completos|ilimitados|extra)|cuadernillo|respuestas del icfes|sin límite/i;
export const isAllowed = (plan) => !plan.paid || !plan.items.some((t) => ICFES_CONTENT.test(t));

// What students think is fair, asked when they reserve Plus (saved with their email, save_lead).
export const FAIR_PRICES = [[20000, "$20.000"], [40000, "$40.000"], [60000, "$60.000"], [90000, "$90.000 o más"]];
