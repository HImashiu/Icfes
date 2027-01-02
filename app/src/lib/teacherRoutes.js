// Addresses of the teacher panel, kept in the URL hash so the browser's back button and shared links work:
// #docente/<section>/<tab> and #docente/actividad/<id>/<tab> for one activity.
export const NAV = [
  { section: "hoy", label: "Hoy", icon: "home" },
  { section: "actividades", label: "Actividades", icon: "book" },
  { section: "estudiantes", label: "Estudiantes", icon: "users" },
  { section: "resultados", label: "Resultados", icon: "chart" },
  { section: "biblioteca", label: "Biblioteca", icon: "school" },
];
export const ADMIN_NAV = [
  { section: "colegio", tab: "cursos", label: "Cursos y materias", icon: "school" },
  { section: "colegio", tab: "docentes", label: "Docentes", icon: "users" },
  { section: "colegio", tab: "registro", label: "Quién hizo qué", icon: "shield" },
  { section: "colegio", tab: "calificacion", label: "Calificación", icon: "pencil" },
  { section: "colegio", tab: "ajustes", label: "Ajustes", icon: "user" },
];

// Tabs of each section; the first is the default. An optional third entry is the short label used on a phone. HIDDEN tabs are reached from buttons, not from the tab strip.
// Tareas, Prácticas and Simulacros are the same list with its filter already set.
export const HIDDEN_TABS = new Set(["nueva", "tareas", "practicas", "simulacros", "grupos", "estados", "ver"]);
// Sections with many screens: on a phone they open on a list of them («menu»), one screen behind each line.
export const MENU = new Set(["resultados", "biblioteca", "colegio"]);
export const TABS = {
  hoy: [["alertas", "Para atender"], ["semana", "Esta semana"], ["clases", "Mis clases"], ["cuesta", "Dónde cuesta más"], ["calendario", "Calendario"], ["anuncios", "Anuncios"], ["nuevos", "Resultados nuevos"], ["colegas", "Trae a tus colegas"]],
  actividades: [["lista", "Asignadas"], ["tareas", "Tareas"], ["practicas", "Prácticas en clase"], ["simulacros", "Simulacros"], ["vivo", "Juego en vivo", "En vivo"], ["refuerzo", "Refuerzo"], ["nueva", "Nueva actividad"]],
  estudiantes: [["lista", "Todos"], ["seguimiento", "Seguimiento"], ["clases", "Listas de clase"], ["grupos", "Grupos"], ["estados", "Estados"], ["ver", "Estudiante"]],
  resultados: [["resumen", "Resumen"], ["actividades", "Por actividad"], ["grafica", "Hoja de datos", "Datos"], ["tableros", "Tableros"], ["calificacion", "Calificación", "Notas"]],
  biblioteca: [["banco", "Banco de preguntas", "Banco"], ["preguntas", "Mis preguntas", "Mías"], ["clases", "Clases para proyectar", "Proyectar"], ["control", "Control de preguntas", "Control"]],
  colegio: [["cursos", "Cursos y materias", "Cursos"], ["docentes", "Docentes"], ["registro", "Quién hizo qué", "Registro"], ["calificacion", "Calificación", "Notas"], ["ajustes", "Ajustes"]],
  cuenta: [],
  actividad: [["resultados", "Resultados"], ["papel", "En papel"], ["calificacion", "Calificación"]],
};
const SECTIONS = new Set(Object.keys(TABS));
// What "Nueva actividad" starts as: #docente/actividades/nueva/<preset>.
export const PRESETS = {
  tarea: { kind: "homework", delivery: "online", label: "Tarea", note: "Para resolver en casa antes de una fecha", icon: "book" },
  practica: { kind: "task", delivery: "online", label: "Práctica en clase", note: "En el salón, con corrección inmediata", icon: "pencil" },
  quiz: { kind: "homework", delivery: "online", label: "Quiz", note: "Un intento, sin pistas; las respuestas salen al cerrar", icon: "check", config: { attempts: 1, hints: false, instant: false, reveal: "after_close" } },
  simulacro: { kind: "exam", delivery: "online", label: "Simulacro con tiempo", note: "En línea, con cronómetro y un intento", icon: "clock" },
  papel: { kind: "exam", delivery: "paper", label: "Simulacro en papel", note: "Cuadernillo impreso y hoja de burbujas", icon: "print" },
};
const tabOk = (section, tab) => (tab === "menu" && MENU.has(section)) || TABS[section].some(([id]) => id === tab);
// Hoy opens on itself; the others, on their first tab.
const firstTab = (section) => (section === "hoy" ? null : TABS[section][0]?.[0] ?? null);

export function parseRoute(hash = "") {
  const parts = String(hash).replace(/^#/, "").split("/").map((p) => decodeURIComponent(p));
  if (parts[0] !== "docente") return { section: "hoy", tab: null, id: null };
  const section = SECTIONS.has(parts[1]) ? parts[1] : "hoy";
  if (section === "actividad") {
    const id = parts[2] || null;
    if (!id) return { section: "actividades", tab: "lista", id: null };
    return { section, id, tab: tabOk(section, parts[3]) ? parts[3] : TABS.actividad[0][0] };
  }
  const tab = tabOk(section, parts[2]) ? parts[2] : firstTab(section);
  // One student, by the id of their place in a class (never the e-mail: it would stay in the browser's history).
  if (section === "estudiantes" && tab === "ver") return parts[3] ? { section, tab, id: parts[3] } : { section, tab: "lista", id: null };
  if (section === "actividades" && tab === "nueva" && parts[3] in PRESETS) return { section, tab, id: null, preset: parts[3] };
  return { section, tab, id: null };
}

export function routeHash(route) {
  const r = normalize(route);
  const bits = ["docente", r.section];
  if (r.section === "actividad") bits.push(encodeURIComponent(r.id), r.tab);
  else if (r.tab) bits.push(r.tab);
  if (r.tab === "ver") bits.push(encodeURIComponent(r.id));
  if (r.preset) bits.push(r.preset);
  return `#${bits.join("/")}`;
}

export function normalize(route) {
  const section = SECTIONS.has(route?.section) ? route.section : "hoy";
  if (section === "actividad") {
    if (!route.id) return { section: "actividades", tab: "lista", id: null };
    return { section, id: route.id, tab: tabOk(section, route.tab) ? route.tab : TABS.actividad[0][0] };
  }
  const tab = tabOk(section, route?.tab) ? route.tab : firstTab(section);
  if (section === "estudiantes" && tab === "ver") return route.id ? { section, tab, id: route.id } : { section, tab: "lista", id: null };
  if (section === "actividades" && tab === "nueva" && route?.preset in PRESETS) return { section, tab, id: null, preset: route.preset };
  return { section, tab, id: null };
}

// The destination highlighted in the navigation for a route.
export const navSection = (route) => (route.section === "actividad" ? "actividades" : route.section);

const LABEL = Object.fromEntries([...NAV, { section: "colegio", label: "Colegio" }, { section: "cuenta", label: "Mi cuenta" }].map((n) => [n.section, n.label]));
const tabLabel = (section, tab) => TABS[section]?.find(([id]) => id === tab)?.[1] ?? "";

// Breadcrumbs: section › (activity) › tab. Each crumb but the last carries the route it opens.
export function crumbs(route, { activityTitle } = {}) {
  const r = normalize(route);
  if (r.section === "actividad") {
    return [
      { label: "Actividades", route: { section: "actividades" } },
      { label: activityTitle || "Actividad", route: { section: "actividad", id: r.id } },
      { label: tabLabel("actividad", r.tab) },
    ];
  }
  const out = [{ label: LABEL[r.section], route: { section: r.section } }];
  if (r.tab && r.tab !== "menu" && TABS[r.section].length > 1 && r.tab !== firstTab(r.section)) out.push({ label: tabLabel(r.section, r.tab) });
  return out;
}

// What the page is called, and where its arrow leads (null: it is a main page of the menu).
export function headOf(route) {
  const { section, tab, preset } = normalize(route);
  if (section === "actividad") return null;
  if (section === "hoy") return tab ? { title: tabLabel("hoy", tab), back: { section: "hoy" }, backLabel: "Volver a Hoy" } : { title: "Hoy", back: null };
  if (section === "actividades" && tab === "nueva") {
    const p = PRESETS[preset];
    return { title: p ? `${p.label === "Tarea" || p.label === "Práctica en clase" ? "Nueva" : "Nuevo"} ${p.label[0].toLowerCase()}${p.label.slice(1)}` : "Nueva actividad", back: { section: "actividades" }, backLabel: "Volver a Actividades" };
  }
  if (section === "estudiantes" && ["grupos", "estados", "ver"].includes(tab)) return { title: tabLabel(section, tab), back: { section }, backLabel: "Volver a Estudiantes" };
  return { title: LABEL[section], back: null, inner: MENU.has(section) && tab !== "menu" ? tabLabel(section, tab) : null };
}

// One line about each screen behind a door of the phone menu.
export const DOORS = {
  resultados: { resumen: ["chart", "#5ED3B4", "Puntajes, competencias y preguntas difíciles"], actividades: ["book", "#FFB547", "Entregas y promedio de cada una"], grafica: ["grid", "#8AB4FF", "Notas por estudiante y gráficas"], tableros: ["panel", "#C79BFF", "Tus gráficas juntas en una página"], calificacion: ["pencil", "#FF8FBF", "Cómo se convierte el puntaje en nota"] },
  biblioteca: { banco: ["book", "#8AB4FF", "Preguntas del ICFES listas para usar"], preguntas: ["pencil", "#C8F04A", "Las que tú escribes o importas"], clases: ["play", "#FF8FBF", "Diapositivas con preguntas"], control: ["shield", "#FFB547", "Cuáles ya usaste y con quién"] },
  colegio: { cursos: ["school", "#8AB4FF", "Quién dicta qué en cada curso"], docentes: ["users", "#C79BFF", "Invitaciones y permisos"], registro: ["shield", "#FFB547", "Cada cambio, con su autor"], calificacion: ["pencil", "#FF8FBF", "El modelo de nota del colegio"], ajustes: ["user", "#5ED3B4", "Nombre, grados y permisos"] },
};
