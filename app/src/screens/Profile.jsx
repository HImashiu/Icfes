import Icon from "../components/Icon.jsx";
import TeacherCode from "../components/TeacherCode.jsx";
import { demoEnabled } from "../demo/mode.js";
import { OwlPeek } from "../components/Mascot.jsx";
import { useMemo, useState } from "react";
import { useAuth } from "../lib/auth.jsx";
import { play, setSoundOn, soundOn } from "../lib/motion.js";
import { fmtInt } from "../lib/brand.js";
import { loadHistory } from "../lib/local.js";
import { practiceInsights } from "../lib/student.js";
import { DateField, Select } from "../components/Controls.jsx";
import { DAILY_GOALS, TARGETS, daysUntil, loadGoal, saveGoal } from "../lib/goal.js";


// Perfil: who you are, your goal (exam date, daily XP, target score), then
// settings: theme, sounds, account, error reports and the teacher view. The analysis lives in Progreso.
export default function Profile({ teacherCodeError = null, theme, onTheme, onTeacher, onReports, onLogin, course, onGo, extra = null }) {
  const auth = useAuth();
  const staff = auth.status === "ready" && auth.profile.role !== "student";
  const [sound, setSound] = useState(soundOn);
  const pickSound = (on) => { setSoundOn(on); setSound(on); if (on) play("correct"); };
  const ins = useMemo(() => practiceInsights(loadHistory()), []);
  const [goal, setGoalState] = useState(loadGoal);
  const setGoal = (patch) => { const next = { ...goal, ...patch }; setGoalState(next); saveGoal(next); };
  const left = daysUntil(goal.examDate);
  const name = auth.status === "ready" ? auth.profile.full_name || auth.profile.email : "Tu perfil";

  return (
    <section className="profile sp">
      <header className="screen-head"><h1>Perfil</h1></header>

      <div className="sp-grid">
        <div className="sp-col">
          <div className="carne">
            <div className="carne-top" aria-hidden="true"><span className="carne-hole" /></div>
            <div className="carne-main">
              <span className="carne-photo"><OwlPeek width={104} happy={ins.practicedToday} /></span>
              <div className="carne-who">
                <span className="cu-kicker">Carné de estudiante</span>
                <strong>{name}</strong>
                <span>{auth.status === "ready" ? `${course ? `Curso ${course} · ` : ""}${auth.profile.email}` : "Sin cuenta · tu avance queda en este dispositivo"}</span>
              </div>
            </div>
            <div className="carne-facts">
              <span><b>{ins.streak}</b><span>{ins.streak === 1 ? "día seguido" : "días seguidos"}</span></span>
              <span><b>{fmtInt(ins.xp)}</b><span>XP</span></span>
              <span title="Solo preguntas nuevas para ti: repetir no lo sube"><b>{ins.pct == null ? fmtInt(ins.answered) : `${ins.pct} %`}</b><span>{ins.pct == null ? "preguntas nuevas" : "aciertos a la primera"}</span></span>
              <span><b>{goal.target}</b><span>mi meta</span></span>
            </div>
          </div>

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
                  {TARGETS.map((g) => <option key={g} value={String(g)}>{g} de 500</option>)}
                </Select>
              </label>
            </div>
            {left != null && left >= 0 && <span className="caption">{left === 0 ? "Hoy es tu examen. ¡Tú puedes!" : `Faltan ${left} ${left === 1 ? "día" : "días"}. Con ${goal.dailyXp} XP al día llegas con ${Math.round((left * goal.dailyXp) / 10)} preguntas más practicadas.`}</span>}
          </div>

          <div className="sp-links">
            <button type="button" className="card quick-row" onClick={() => onGo?.("progress")}><Icon name="chart" /><span>Mi progreso y análisis por área</span><Icon name="right" /></button>
            <button type="button" className="card quick-row" onClick={() => onGo?.("achievements")}><Icon name="trophy" /><span>Mis logros</span><Icon name="right" /></button>
            <button type="button" className="card quick-row" onClick={() => onGo?.("plans")}><Icon name="bolt" /><span>Planes de Cóndor</span><Icon name="right" /></button>
          </div>
          {extra}

        </div>

        <div className="sp-col">
          <div className="card">
            <span className="label">Tema</span>
            <div className="segmented" role="radiogroup" aria-label="Tema">
              <button type="button" role="radio" aria-checked={theme === "dark"} className={theme === "dark" ? "seg active" : "seg"} onClick={() => onTheme("dark")}>Oscuro</button>
              <button type="button" role="radio" aria-checked={theme === "light"} className={theme === "light" ? "seg active" : "seg"} onClick={() => onTheme("light")}>Claro</button>
            </div>
          </div>

          <div className="card">
            <span className="label">Sonidos al responder</span>
            <div className="segmented" role="radiogroup" aria-label="Sonidos al responder">
              <button type="button" role="radio" aria-checked={sound} className={sound ? "seg active" : "seg"} onClick={() => pickSound(true)}>Activados</button>
              <button type="button" role="radio" aria-checked={!sound} className={!sound ? "seg active" : "seg"} onClick={() => pickSound(false)}>Silencio</button>
            </div>
          </div>

          {auth.status !== "demo" && (
            auth.status === "ready" ? (
              <button type="button" className="card quick-row" onClick={auth.signOut}>
                <Icon name="user" />
                <span>Cerrar sesión</span>
                <Icon name="right" />
              </button>
            ) : (
              <button type="button" className="card quick-row" onClick={onLogin} disabled={auth.status === "loading"}>
                <Icon name="user" />
                <span>Ingresar con Google</span>
                <Icon name="right" />
              </button>
            )
          )}

          <button type="button" className="card quick-row" onClick={onReports}>
            <Icon name="flag" />
            <span>Mis reportes de errores</span>
            <Icon name="right" />
          </button>

          {auth.status === "ready" && !staff && !demoEnabled && <TeacherCode onDone={onTeacher} error={teacherCodeError} />}

          {staff && (
            <button type="button" className="card quick-row" onClick={onTeacher}>
              <Icon name="user" />
              <span>Panel docente</span>
              <Icon name="right" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
