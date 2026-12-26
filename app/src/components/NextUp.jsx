import { daysUntil, loadGoal } from "../lib/goal.js";

// «Sigue con»: three big doors at the foot of a page, never the one you came in through. They grow to fill what is
// left of the window, so a short page ends in something to do instead of in nothing.
const fade = (items, skip) => items.filter((i) => !skip.includes(i.id)).slice(0, 3);

function Doors({ label, items }) {
  return (
    <nav className="next-up" aria-label={label}>
      {items.map((i) => (
        <button key={i.id} type="button" className="nx" style={{ "--c": i.color }} data-g={i.glyph} onClick={i.go}>
          <span className="nx-pre">{i.pre}</span>
          <strong>{i.title}</strong>
          <span className="nx-sub">{i.sub}</span>
        </button>
      ))}
    </nav>
  );
}

export function StudentNext({ view, tab, go }) {
  const left = daysUntil(loadGoal().examDate);
  const all = {
    setup: { id: "setup", pre: "dale a", title: "Practicar", sub: "Diez preguntas y ya sumaste hoy.", color: "#C8F04A", glyph: "x²" },
    errors: { id: "errors", pre: "vuelve por", title: "Tus errores", sub: "Lo que fallaste es lo que más sube el puntaje.", color: "#FF8FBF", glyph: "¿?" },
    plan: { id: "plan", pre: "mira", title: "Tu plan", sub: left != null && left >= 0 ? `${left === 1 ? "Falta 1 día" : `Faltan ${left} días`} para tu Saber 11.` : "Pon tu fecha y te digo qué toca cada día.", color: "#8AB4FF", glyph: "7" },
    friends: { id: "friends", pre: "invita a", title: "Tus amigos", sub: "La racha se lleva mejor entre varios.", color: "#C79BFF", glyph: "&" },
    achievements: { id: "achievements", pre: "pega en", title: "Tu álbum", sub: "Cada lámina se gana practicando.", color: "#FFB547", glyph: "★" },
    subjects: { id: "subjects", pre: "revisa", title: "Tus materias", sub: "Tareas, notas y anuncios de cada una.", color: "#5ED3B4", glyph: "Aa" },
  };
  const order = { subjects: ["setup", "errors", "plan"], progress: ["setup", "subjects", "friends"], profile: ["plan", "achievements", "friends"], friends: ["setup", "achievements", "errors"], plans: ["setup", "plan", "friends"], results: ["errors", "plan", "achievements"], subject: ["setup", "errors", "plan"] }[view] ?? ["setup", "errors", "plan"];
  const skip = tab === "plan" ? ["plan"] : tab === "errores" ? ["errors"] : [];
  return <Doors label="Sigue con" items={fade(order.map((k) => ({ ...all[k], go: () => go(all[k].id) })), skip)} />;
}

export function TeacherNext({ section, tab, go }) {
  const all = {
    tarea: { pre: "asigna", title: "Una tarea", sub: "Eliges preguntas, cursos y fecha.", color: "#C8F04A", glyph: "+", to: { section: "actividades", tab: "nueva", preset: "tarea" } },
    papel: { pre: "imprime", title: "Un simulacro", sub: "Hojas de respuestas que se califican con la cámara.", color: "#F59EC4", glyph: "A·B", to: { section: "actividades", tab: "nueva", preset: "papel" } },
    vivo: { pre: "juega", title: "En vivo", sub: "Proyectas y ellos responden desde el celular.", color: "#FF8FBF", glyph: "¡ya!", to: { section: "actividades", tab: "vivo" } },
    clase: { pre: "proyecta", title: "Una clase", sub: "Preguntas del ICFES, reveladas paso a paso.", color: "#C79BFF", glyph: "Aa", to: { section: "biblioteca", tab: "clases" } },
    estudiantes: { pre: "mira a", title: "Tus estudiantes", sub: "Quién va bien y quién necesita ayuda.", color: "#8AB4FF", glyph: "11", to: { section: "estudiantes", tab: "lista" } },
    resultados: { pre: "lee", title: "Los resultados", sub: "Qué tema conviene repasar esta semana.", color: "#5ED3B4", glyph: "%", to: { section: "resultados", tab: "resumen" } },
  };
  const order = {
    actividades: tab === "vivo" ? ["clase", "tarea", "resultados"] : ["resultados", "vivo", "clase"],
    estudiantes: ["resultados", "tarea", "papel"], resultados: ["estudiantes", "tarea", "clase"],
    biblioteca: tab === "clases" ? ["vivo", "tarea", "papel"] : ["tarea", "clase", "vivo"], colegio: ["estudiantes", "resultados", "papel"],
  }[section] ?? ["tarea", "vivo", "resultados"];
  return <Doors label="Sigue con" items={order.map((k) => ({ ...all[k], id: k, go: () => go(all[k].to) }))} />;
}
