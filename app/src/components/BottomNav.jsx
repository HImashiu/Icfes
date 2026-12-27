import Icon from "./Icon.jsx";
import Logo from "./Logo.jsx";
import Wordmark from "./Wordmark.jsx";
import { BetaPill } from "./Beta.jsx";
import { TourButton } from "./tour/Tour.jsx";

const ITEMS = [
  { id: "home", label: "Inicio", icon: "home" },
  { id: "setup", label: "Practicar", icon: "pencil" },
  { id: "subjects", label: "Materias", icon: "book", classOnly: true },
  { id: "progress", label: "Progreso", icon: "chart" },
  { id: "profile", label: "Perfil", icon: "user" },
];

// Student navigation: bottom nav on phone, icon rail on tablet, labelled sidebar on desktop.
// Practicar opens the setup screen; Materias (each subject, its teacher and its tasks) is only there for a student who
// has classes; Progreso has the analysis, the album and finished attempts. Amigos opens from Inicio's header.
// Under the name: a student's curso; a teacher or coordinator who opens the student app sees their role, not the
// list of every class they teach.
function meLine(name, course, role) {
  if (!name) return "Sin cuenta";
  if (role === "school_admin") return "Coordinación · vista de estudiante";
  if (role === "teacher") return "Docente · vista de estudiante";
  if (!course) return "Estudiante";
  const list = course.split(/,\s*/).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  return list.length > 1 ? `Cursos ${list.join(", ")}` : `Curso ${list[0]}`;
}

export default function BottomNav({ active, onGo, name, course, role = null, hasClass = false }) {
  const items = ITEMS.filter((i) => !i.classOnly || hasClass);
  return (
    <nav className="bottom-nav" style={{ "--items": items.length }} aria-label="Navegación principal">
      <div className="nav-brand">
        <span aria-hidden="true" className="nav-brand-mark"><Logo size={36} /><Wordmark height={20} /></span>
        <BetaPill />
        <TourButton label="Ayuda" onClick={() => window.dispatchEvent(new CustomEvent("condor:student-tour"))} />
      </div>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          data-tour={`snav-${item.id}`}
          className={item.id === active ? "nav-item active" : "nav-item"}
          aria-current={item.id === active ? "page" : undefined}
          aria-label={item.label}
          title={item.label}
          onClick={() => onGo(item.id)}
        >
          <Icon name={item.icon} size={24} />
          <span>{item.label}</span>
        </button>
      ))}
      <div className="nav-me" aria-label="Estudiante">
        <span className="avatar" aria-hidden="true">{name ? name[0] : <Icon name="user" size={20} />}</span>
        <div>
          <strong>{name ?? "Visitante"}</strong>
          <span className="caption">{meLine(name, course, role)}</span>
        </div>
      </div>
    </nav>
  );
}
