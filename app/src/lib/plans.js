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
  schoolPerStudent: 15000, // COP per student per year (working hypothesis)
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

// What the price line says. Without published prices, a paid plan never shows a number.
export function priceOf(plan, prices = PRICES) {
  if (!plan.paid) return { main: plan.price, sub: null };
  if (!prices.published) return { main: plan.id === "colegio" ? "A tu medida" : "Próximamente", sub: plan.id === "colegio" ? "según el número de estudiantes" : "precio por definir" };
  return { main: cop(plan.id === "colegio" ? prices.schoolPerStudent : prices.plus), sub: plan.unit };
}

const ICFES_CONTENT = /preguntas|simulacros? (completos|ilimitados|extra)|cuadernillo|respuestas del icfes|sin límite/i;
export const isAllowed = (plan) => !plan.paid || !plan.items.some((t) => ICFES_CONTENT.test(t));

// What students think is fair, asked when they reserve Plus (saved with their email, save_lead).
export const FAIR_PRICES = [[20000, "$20.000"], [40000, "$40.000"], [60000, "$60.000"], [90000, "$90.000 o más"]];
