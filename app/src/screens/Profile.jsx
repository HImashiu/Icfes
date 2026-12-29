import ScreenHead, { studentFacts } from "../components/ScreenHead.jsx";
import Icon from "../components/Icon.jsx";
import TeacherCode from "../components/TeacherCode.jsx";
import DeleteAccount from "../components/DeleteAccount.jsx";
import { demoEnabled } from "../demo/mode.js";
import Mascot from "../components/Mascot.jsx";
import { useMemo, useState } from "react";
import { useAuth } from "../lib/auth.jsx";
import { play, setSoundOn, soundOn } from "../lib/motion.js";
import { fmtInt } from "../lib/brand.js";
import { loadHistory } from "../lib/local.js";
import { practiceInsights, studentSubjects } from "../lib/student.js";
import { DateField, Select } from "../components/Controls.jsx";
import { DAILY_GOALS, EXAM_DATES, TARGETS, daysUntil, loadGoal, saveGoal } from "../lib/goal.js";

const dayMonth = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "long" });

// Perfil: who you are, your goal (exam date, daily XP, target score), your subjects with their teachers, then
// settings: theme, sounds, account, error reports and the teacher view. The analysis lives in Progreso.
export default function Profile({ plus = null, teacherCodeError = null, theme, onTheme, onTeacher, onReports, onLogin, assigned, classes, course, onGo, extra = null }) {
  const auth = useAuth();
  const staff = auth.status === "ready" && auth.profile.role !== "student";
  const [sound, setSound] = useState(soundOn);
  const pickSound = (on) => { setSoundOn(on); setSound(on); if (on) play("correct"); };
  const ins = useMemo(() => practiceInsights(loadHistory()), []);
  const subjects = useMemo(() => (assigned ? studentSubjects({ classes, assignments: assigned.assignments, attempts: assigned.attempts }) : []), [assigned, classes]);
  const [goal, setGoalState] = useState(loadGoal);
  const setGoal = (patch) => { const next = { ...goal, ...patch }; setGoalState(next); saveGoal(next); };
  const left = daysUntil(goal.examDate);
  const name = auth.status === "ready" ? auth.profile.full_name || auth.profile.email : "Tu perfil";

  return (
    <section className="profile sp">
      <ScreenHead title="Perfil" pre="mi" tone="lila" owl={false} mark="@" facts={studentFacts("days", "target")} />

      <div className="sp-grid">
        <div className="sp-col">
          <article className="carne" aria-label="Mi carné">
            <header><span>Carné de estudiante</span><span>Saber 11{goal.examDate ? ` · ${goal.examDate.slice(0, 4)}` : ""}</span></header>
            <span className="carne-photo" aria-hidden="true"><Mascot size={104} pose="happy" /></span>
            <div className="carne-who">
              <strong>{name}</strong>
              <span className="caption">{auth.status === "ready" ? `${course ? `Curso ${course} · ` : ""}${auth.profile.email}` : "Sin cuenta · tu avance queda en este dispositivo"}</span>
            </div>
            <div className="carne-kpis">
              <span><b>{ins.streak}</b> días de racha</span>
              <span><b>{fmtInt(ins.xp)}</b> XP</span>
              <span><b>{ins.sessions}</b> intentos</span>
              <span title="Solo preguntas nuevas para ti: repetir no lo sube"><b>{ins.pct == null ? "—" : `${ins.pct} %`}</b> {ins.pct == null ? "aciertos: faltan datos" : "aciertos en primer intento"}</span>
            </div>
          </article>

          <div className="card sp-card">
            <div className="section-head"><span className="label">Mi meta</span><span className="caption">Solo la ves tú</span></div>
            <div className="sp-goal">
              <label><span className="caption">Fecha de mi Saber 11</span>
                <DateField value={goal.examDate} onChange={(v) => setGoal({ examDate: v ?? "" })} min={new Date().toISOString().slice(0, 10)} aria-label="Fecha de mi Saber 11" />
              </label>
              <label><span className="caption">Meta diaria</span>
                <Select value={String(goal.dailyXp)} onChange={(v) => setGoal({ dailyXp: Number(v) })} aria-label="Meta diaria de XP">
                  {DAILY_GOALS.map((g) => <option key={g} value={String(g)}>{g} XP al día</option>)}
                </Select>
              </label>
              <label><span className="caption">Puntaje que quiero</span>
                <Select value={String(goal.target)} onChange={(v) => setGoal({ target: Number(v) })} aria-label="Puntaje meta">
                  {[...new Set([...TARGETS, goal.target])].sort((a, b) => a - b).map((g) => <option key={g} value={String(g)}>{g} de 500</option>)}
                </Select>
              </label>
            </div>
            <div className="sp-cal"><span className="caption">Fechas del ICFES para 2027:</span>
              {[["B", "Calendario B"], ["A", "Calendario A"]].filter(([k]) => (daysUntil(EXAM_DATES[k]) ?? -1) >= 0).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={goal.examDate === EXAM_DATES[k]} className={goal.examDate === EXAM_DATES[k] ? "chip on" : "chip"} onClick={() => setGoal({ examDate: EXAM_DATES[k] })}>{l} · {dayMonth(EXAM_DATES[k])}</button>
              ))}
            </div>
            {left != null && left >= 0 && <span className="caption">{left === 0 ? "Hoy es tu examen. ¡Tú puedes!" : `Faltan ${left} ${left === 1 ? "día" : "días"}. Con ${goal.dailyXp} XP al día llegas con ${Math.round((left * goal.dailyXp) / 10)} preguntas más practicadas.`}</span>}
          </div>
        </div>

        <div className="sp-col">
          <div className="card sp-list">
            <button type="button" className="quick-row" onClick={() => onGo?.("achievements")}><Icon name="trophy" /><span>Mi álbum</span><Icon name="right" /></button>
            <button type="button" className="quick-row" onClick={() => onGo?.("plans")}><Icon name="bolt" /><span>{plus == null ? "Planes de Cóndor" : <>Tu plan: <b>{plus ? "Cóndor Plus" : "Gratis"}</b></>}</span><Icon name="right" /></button>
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
              <button type="button" role="radio" aria-checked={sound} className={sound ? "seg active" : "seg"} onClick={() => pickSound(true)}>Activados</button>
              <button type="button" role="radio" aria-checked={!sound} className={!sound ? "seg active" : "seg"} onClick={() => pickSound(false)}>Silencio</button>
            </div>
          </div>

          <button type="button" className="quick-row" onClick={onReports}>
            <Icon name="flag" />
            <span>Mis reportes de errores</span>
            <Icon name="right" />
          </button>

          {staff && (
            <button type="button" className="quick-row" onClick={onTeacher}>
              <Icon name="user" />
              <span>Panel docente</span>
              <Icon name="right" />
            </button>
          )}
          {auth.status !== "demo" && (
            auth.status === "ready" ? (
              <>
              <button type="button" className="quick-row" onClick={auth.signOut}>
                <Icon name="user" />
                <span>Cerrar sesión</span>
                <Icon name="right" />
              </button>
              {!demoEnabled && <DeleteAccount onPlans={() => onGo?.("plans")} />}
              </>
            ) : (
              <button type="button" className="quick-row" onClick={onLogin} disabled={auth.status === "loading"}>
                <Icon name="user" />
                <span>Ingresar con Google</span>
                <Icon name="right" />
              </button>
            )
          )}
          </div>
          {auth.status === "ready" && !staff && !demoEnabled && <TeacherCode onDone={onTeacher} error={teacherCodeError} />}
        </div>
      </div>
      {extra}
    </section>
  );
}
