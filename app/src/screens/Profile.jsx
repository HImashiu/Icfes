import Popup from "../components/Popup.jsx";
import ScreenHead from "../components/ScreenHead.jsx";
import HomeRow from "../components/HomeRow.jsx";
import Icon from "../components/Icon.jsx";
import TeacherCode from "../components/TeacherCode.jsx";
import SignOut from "../components/SignOut.jsx";
import DeleteAccount from "../components/DeleteAccount.jsx";
import GrowthProfile, { InstallRow } from "./growth/GrowthProfile.jsx";
import { demoEnabled } from "../demo/mode.js";
import Mascot from "../components/Mascot.jsx";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../lib/auth.jsx";
import { play, setSoundOn, soundOn } from "../lib/motion.js";
import { fmtInt } from "../lib/brand.js";
import { loadHistory } from "../lib/local.js";
import { practiceInsights } from "../lib/student.js";
import { DateField, Select } from "../components/Controls.jsx";
import { DAILY_GOALS, EXAM_DATES, TARGETS, daysUntil, loadGoal, saveGoal } from "../lib/goal.js";

const dayMonth = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "long" });
const NAME = { meta: "Mi meta", recordatorios: "Recordatorios", certificado: "Certificado", familia: "Para tu familia", ajustes: "Ajustes" };

// Perfil: the carné and the list of what can be set, each thing on its own screen (`step`). On a phone, one at a time
// with the arrow back; on a computer, what is open sits beside the list (the goal, until another is chosen).
export default function Profile({ step = null, onStep, plus = null, teacherCodeError = null, theme, onTheme, onTeacher, onReports, onLogin, course, onGo }) {
  const auth = useAuth();
  const ready = auth.status === "ready";
  const staff = ready && auth.profile.role !== "student";
  const own = ready && !demoEnabled; // an account with the server behind it
  const student = own && !staff;
  const [school, setSchool] = useState(false);
  const [leaving, setLeaving] = useState(false); // «¿Cerrar sesión?»
  const [sound, setSound] = useState(soundOn);
  const pickSound = (on) => { setSoundOn(on); setSound(on); if (on) play("correct"); };
  const ins = useMemo(() => practiceInsights(loadHistory()), []);
  const [goal, setGoalState] = useState(loadGoal);
  const setGoal = (patch) => { const next = { ...goal, ...patch }; setGoalState(next); saveGoal(next); };
  const left = daysUntil(goal.examDate);
  const name = ready ? auth.profile.full_name || auth.profile.email : "Tu perfil";
  // A teacher code that failed on the way in: where it is written again.
  useEffect(() => { if (teacherCodeError) onStep?.("ajustes"); }, [teacherCodeError]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = NAME[step] ? step : "meta";
  const door = (id, icon, color, title, sub) => <HomeRow key={id} on={open === id} icon={icon} color={color} title={title} sub={sub} onClick={() => onStep?.(id)} />;

  return (
    <section className={step ? "profile pf in" : "profile pf"}>
      <ScreenHead plain title="Perfil" inner={step ? { title: NAME[open], onBack: () => onStep?.(null), backLabel: "Volver a Perfil" } : null} />
      <article className="carne" aria-label="Mi carné">
        <header><span>Carné de estudiante</span><span>Saber 11{goal.examDate ? ` · ${goal.examDate.slice(0, 4)}` : ""}</span></header>
        <span className="carne-photo" aria-hidden="true"><Mascot size={104} pose="happy" /></span>
        <div className="carne-who">
          <strong>{name}</strong>
          <span className="caption">{ready ? `${course ? `Curso ${course} · ` : ""}${auth.profile.email}` : "Sin cuenta · tu avance queda en este dispositivo"}</span>
        </div>
        <div className="carne-kpis">
          <span><b>{ins.streak}</b> {ins.streak === 1 ? "día seguido" : "días seguidos"}</span>
          <span><b>{fmtInt(ins.xp)}</b> XP</span>
          <span><b>{ins.sessions}</b> {ins.sessions === 1 ? "intento" : "intentos"}</span>
        </div>
      </article>

      <ul className="card pf-doors">
        {!ready && auth.status !== "demo" && <HomeRow icon="user" color="#C8F04A" title="Ingresar con Google" sub="Guarda tu avance en tu cuenta" disabled={auth.status === "loading"} onClick={onLogin} />}
        {staff && auth.status !== "demo" && <HomeRow icon="school" color="#C8F04A" title="Panel docente" sub="Tus cursos y tareas" onClick={onTeacher} />}
        {door("meta", "flag", "#FF8FBF", "Mi meta", goal.examDate ? `${dayMonth(goal.examDate)} · ${goal.target} puntos` : "Pon la fecha de tu examen")}
        <HomeRow icon="bolt" color="#C79BFF" title={plus == null ? "Planes" : "Tu plan"} sub={plus == null ? "Gratis y Cóndor Plus" : plus ? "Cóndor Plus" : "Gratis"} onClick={() => onGo?.("plans")} />
        {own && <HomeRow icon="users" color="#C8F04A" title="Invita amigos" sub="Más preguntas por cada uno" onClick={() => onGo?.("invite")} />}
        {student && door("recordatorios", "bell", "#FFB547", "Recordatorios", "Para no olvidar practicar")}
        {student && door("certificado", "trophy", "#FFD84D", "Certificado de práctica", "Para tu hoja de vida")}
        {student && !auth.profile.school_id && door("familia", "chat", "#8AB4FF", "Para tu familia", "Un enlace con tu avance")}
        {door("ajustes", "sliders", "#DCE5D6", "Ajustes", ready && !staff ? "Tema, sonidos, cuenta docente" : "Tema y sonidos")}
        {ready && auth.status !== "demo" && <HomeRow icon="exit" color="#FF8A7A" title="Cerrar sesión" sub={auth.profile.email} onClick={() => setLeaving(true)} />}
      </ul>
      {leaving && <SignOut email={auth.profile?.email} onSignOut={auth.signOut} onClose={() => setLeaving(false)} />}

      <section className="card pf-open" aria-labelledby="pf-open">
        <h2 id="pf-open">{NAME[open]}</h2>
        {open === "meta" && <>
          <div className="pf-cal" role="group" aria-label="Fechas del ICFES para 2027">
            {[["B", "Calendario B"], ["A", "Calendario A"]].filter(([k]) => (daysUntil(EXAM_DATES[k]) ?? -1) >= 0).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={goal.examDate === EXAM_DATES[k]} onClick={() => setGoal({ examDate: EXAM_DATES[k] })}><b>{l}</b><span>{dayMonth(EXAM_DATES[k])}</span></button>
            ))}
          </div>
          <div className="pf-goal">
            <label><span>Otra fecha</span>
              <DateField value={goal.examDate} onChange={(v) => setGoal({ examDate: v ?? "" })} min={new Date().toISOString().slice(0, 10)} aria-label="Fecha de mi Saber 11" />
            </label>
            <label><span>Puntaje que quiero</span>
              <Select value={String(goal.target)} onChange={(v) => setGoal({ target: Number(v) })} aria-label="Puntaje meta">
                {[...new Set([...TARGETS, goal.target])].sort((a, b) => a - b).map((g) => <option key={g} value={String(g)}>{g} de 500</option>)}
              </Select>
            </label>
            <label><span>Meta diaria</span>
              <Select value={String(goal.dailyXp)} onChange={(v) => setGoal({ dailyXp: Number(v) })} aria-label="Meta diaria de XP">
                {DAILY_GOALS.map((g) => <option key={g} value={String(g)}>{g} XP al día</option>)}
              </Select>
            </label>
          </div>
          {left != null && left >= 0 && <p>{left === 0 ? "Hoy es tu examen. ¡Tú puedes!" : <><b>Faltan {left} {left === 1 ? "día" : "días"}.</b> A {goal.dailyXp} XP al día son unas {fmtInt(Math.round((left * goal.dailyXp) / 10))} preguntas más antes del examen.</>}</p>}
        </>}
        {["recordatorios", "certificado", "familia"].includes(open) && student && <GrowthProfile key={open} profile={auth.profile} section={open} />}
        {open === "ajustes" && (
          <div className="sp-list">
            <div className="sp-set">
              <span className="label">Tema</span>
              <div className="segmented" role="radiogroup" aria-label="Tema">
                <button type="button" role="radio" aria-checked={theme === "dark"} className={theme === "dark" ? "seg active" : "seg"} onClick={() => onTheme("dark")}>Oscuro</button>
                <button type="button" role="radio" aria-checked={theme === "light"} className={theme === "light" ? "seg active" : "seg"} onClick={() => onTheme("light")}>Claro</button>
              </div>
            </div>
            <div className="sp-set">
              <span className="label">Sonidos al responder</span>
              <div className="segmented" role="radiogroup" aria-label="Sonidos al responder">
                <button type="button" role="radio" aria-checked={sound} className={sound ? "seg active" : "seg"} onClick={() => pickSound(true)}>Sí</button>
                <button type="button" role="radio" aria-checked={!sound} className={!sound ? "seg active" : "seg"} onClick={() => pickSound(false)}>No</button>
              </div>
            </div>
            {own && <InstallRow />}
            {student && <button type="button" className="quick-row" onClick={() => setSchool(true)}><Icon name="school" /><span>Mi colegio</span><Icon name="right" /></button>}
            {school && <Popup title="Mi colegio" onClose={() => setSchool(false)}><GrowthProfile profile={auth.profile} section="colegio" /></Popup>}
            {student && <TeacherCode onDone={onTeacher} error={teacherCodeError} />}
            <button type="button" className="quick-row" onClick={onReports}><Icon name="flag" /><span>Mis reportes de errores</span><Icon name="right" /></button>
            {own && <DeleteAccount onPlans={() => onGo?.("plans")} />}
          </div>
        )}
      </section>
    </section>
  );
}
