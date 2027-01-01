import { useMemo, useState } from "react";
import { EXAM_DATES, loadGoal } from "../lib/goal.js";
import { RUTA_TARGETS, calendars, examDay } from "../lib/plans.js";
import { WEEKLY } from "../lib/ruta.js";

// What is being bought, in the colour of its plan: its name, the one thing left to choose, and what is paid today in big.
// Both stores use it (screens/PlusPay.jsx on the web, screens/PlayCheckout.jsx in the Android app).
// facts: [label, value] after today's price, in the order they happen.
export default function PlanTicket({ plan, name, today, facts = [], busy = false, options = null, children = null }) {
  return (
    <section className={`card pt is-${plan}`} aria-labelledby="pt-h">
      <h2 id="pt-h">{name}</h2>
      {options}
      <dl className="pt-facts" aria-busy={busy || undefined}>
        <div className="today"><dt>Hoy pagas</dt><dd>{today}</dd></div>
        {facts.filter(Boolean).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {children}
    </section>
  );
}

// A choice of two or three, side by side; what the chosen one means goes in one line below.
export const Radios = ({ legend, name, options, value, onChange }) => (
  <fieldset className="pt-pick">
    <legend>{legend}</legend>
    <div>
      {options.map(([v, t]) => (
        <label key={v} className={value === v ? "on" : undefined}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} aria-describedby={value === v ? `${name}-d` : undefined} /><span>{t}</span>
        </label>
      ))}
    </div>
    <p id={`${name}-d`}>{options.find(([v]) => v === value)?.[2]}</p>
  </fieldset>
);

// What the two stores ask before paying: the calendar or the score.
export function useChoices(start) {
  const cals = useMemo(() => calendars(start), [start]);
  const [cal, setCal] = useState(() => { const mine = Object.keys(EXAM_DATES).find((c) => EXAM_DATES[c] === loadGoal().examDate); return cals.includes(mine) ? mine : cals.includes("A") ? "A" : cals[0]; });
  const [target, setTarget] = useState(() => (RUTA_TARGETS.includes(loadGoal().target) ? loadGoal().target : 300));
  return { cals, cal, setCal, target, setTarget };
}
export const CalRadios = ({ cals, cal, onChange }) => <Radios legend="¿Cuál es tu calendario?" name="pp-cal" value={cal} onChange={onChange} options={cals.map((c) => [c, `Calendario ${c}`, `Tu Saber 11 es el ${examDay(c)}.`])} />;
export const TargetRadios = ({ target, onChange }) => <Radios legend="¿A cuánto le apuntas?" name="pp-target" value={target} onChange={onChange} options={RUTA_TARGETS.map((t) => [t, String(t), `12 semanas, ${WEEKLY[t]} preguntas en cada una.`])} />;
