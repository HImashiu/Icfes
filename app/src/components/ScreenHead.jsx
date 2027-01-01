import { daysUntil, loadGoal, xpToday } from "../lib/goal.js";
import { loadHistory } from "../lib/local.js";
import { streakDays } from "../lib/student.js";
import { useEffect, useRef } from "react";
import Icon from "./Icon.jsx";
import { OwlPeek } from "./Mascot.jsx";
import { areaColor } from "../lib/brand.js";

// The poster on top of every screen: its own colour (it also tints the page, screens/poster.css), a serif word that
// reads into the title («mi PROGRESO»), the tabs of the screen and Cóndi looking over the edge.
// tone: a name (cielo, sol, rosa, menta, lila, lima, fucsia, crema) or any colour, like the one of a subject.
export const TONES = { cielo: "#8AB4FF", sol: "#FFB547", rosa: "#F59EC4", menta: "#5ED3B4", lila: "#C79BFF", lima: "#C8F04A", fucsia: "#FF8FBF", crema: "#F6F3EA" };

// Big type instead of drawings: what each test looks like on paper.
const GLYPH = { "Lectura crítica": "Aa", "Matemáticas": "x²", "Sociales y ciudadanas": "§", "Ciencias naturales": "H₂O", "Inglés": "Hi!" };
export function AreaGlyph({ area, className = "" }) {
  return <span className={`glyph ${className}`} data-g={GLYPH[area] ?? "¿?"} aria-hidden="true" />;
}
export const areaTone = (name) => (GLYPH[name] ? areaColor(name) : null);

export function PosterTabs({ tabs, value, onChange, label }) {
  return (
    <div className="ph-tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} className={value === t.id ? "ph-tab on" : "ph-tab"} onClick={() => onChange(t.id)}>
          {t.label}{t.badge ? <span className="ph-badge" aria-label={t.badgeLabel}>{t.badge}</span> : t.note != null ? <span className="ph-note">{t.note}</span> : null}
        </button>
      ))}
    </div>
  );
}

// What a student carries from screen to screen: the days left, the streak and today's points. Used as `facts`.
export function studentFacts(...which) {
  const history = loadHistory(); const goal = loadGoal();
  const left = daysUntil(goal.examDate); const streak = streakDays(history);
  const all = {
    days: left != null && left >= 0 ? { value: left, label: left === 1 ? "día para tu Saber 11" : "días para tu Saber 11" } : null,
    streak: streak > 0 ? { value: streak, label: streak === 1 ? "día de racha" : "días de racha", color: "#FFD48A" } : null,
    today: { value: `${xpToday(history)}/${goal.dailyXp}`, label: "XP de hoy", color: "#E4F7A8" },
    target: { value: goal.target, label: "es tu meta", color: "#E4F7A8" },
  };
  return which.map((k) => (typeof k === "string" ? all[k] : k)).filter(Boolean);
}

export default function ScreenHead({ title, pre, sub, tone = "lima", onBack, backLabel = "Volver", owl = true, happy = false, teacher = false, glyph = null, mark = null, facts = null, plain = false, children }) {
  const color = TONES[tone] ?? tone;
  // On a phone the strip of tabs scrolls: the open one is always in sight.
  const head = useRef(null);
  useEffect(() => {
    const strip = head.current?.querySelector(".ph-tabs"); const on = strip?.querySelector(".on");
    if (on && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = on.offsetLeft - strip.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
  });
  // The main tabs: the name of the screen and its tabs, straight on the page, like Inicio.
  if (plain) return <header className="ph-plain" ref={head} style={{ "--tone": color }}>
    {onBack ? <div className="ph-step"><button type="button" className="ph-back" onClick={onBack} aria-label={backLabel}><Icon name="left" strokeWidth={3} /></button><h1>{title}</h1></div> : <h1>{title}</h1>}{children}</header>;
  return (
    <>
    <span className="ph-wash" style={{ "--tone": color }} aria-hidden="true" />
    <header className={teacher ? "ph ph-t" : "ph"} ref={head} style={{ "--tone": color }}>
      {onBack && <button type="button" className="ph-back" onClick={onBack} aria-label={backLabel}><Icon name="left" strokeWidth={3} /></button>}
      <div className="ph-text">
        {pre && <span className="ph-pre">{pre}</span>}
        {/* The teacher pages below bring their own h1. */}
        {teacher ? <p className="ph-title">{title}</p> : <h1>{title}</h1>}
        {sub && <p className="ph-sub">{sub}</p>}
      </div>
      {mark && <span className="glyph ph-glyph" data-g={mark} aria-hidden="true" />}
      {facts?.length > 0 && (
        <div className="ph-stks">
          {facts.map((f) => <span key={f.label} style={f.color ? { background: f.color } : undefined}><b>{f.value}</b> {f.label}</span>)}
        </div>
      )}
      {glyph}
      {children}
      {owl && <OwlPeek className="ph-owl" width={124} happy={happy} />}
    </header>
    </>
  );
}
