import { useCallback, useEffect, useState } from "react";
import Icon from "./Icon.jsx";
import { track } from "../lib/growth/events.js";
import { GUARANTEE, PROMISE, TERMS, coveredExam, startWindow } from "../lib/guarantee.js";
import { EXAM_DATES } from "../lib/goal.js";
import { longDate, payApi, payError } from "../lib/pay.js";
import { EMAIL_RE } from "../lib/publicFeedback.js";

// The guarantee of Ruta 300+ (lib/guarantee.js): what it offers and its conditions, before paying (GuaranteeOffer), and
// how it is going or how to ask for it, after (the default export, with what the server counted).
const Terms = ({ open = false }) => (
  <details className="gt-terms" open={open}>
    <summary>Condiciones de la garantía</summary>
    <ol>{TERMS.map((t) => <li key={t}>{t}</li>)}</ol>
    <p>Una vez por persona. Respondemos en {GUARANTEE.answerDays} días hábiles. Las preguntas y los puntajes que cuentan son los que haces con tu cuenta abierta. La garantía no cambia tu derecho a arrepentirte de la compra en los primeros 5 días hábiles.</p>
  </details>
);

export function GuaranteeOffer({ from = new Date() }) {
  const exam = coveredExam(from);
  const others = Object.keys(EXAM_DATES).filter((c) => c !== exam?.cal).map((c) => [c, startWindow(c, new Date(from).getTime())]).filter(([, w]) => w);
  return (
    <div className="gt">
      <p className="gt-promise"><Icon name="check" size={20} strokeWidth={3.4} /> <span><b>Con garantía.</b> {PROMISE} No es una promesa de puntaje: ningún plan puede asegurarlo.</span></p>
      <p>{exam ? <>Si pagas hoy, cubre el Saber 11 del <b>{longDate(`${exam.date}T12:00:00-05:00`)}</b> (calendario {exam.cal}).</> : <b>Una ruta que empieza hoy no tiene garantía: ningún Saber 11 cae cerca de su final.</b>}
        {others.map(([c, w]) => <span key={c}> Para el calendario {c}, empieza entre el {longDate(Math.max(w.from, new Date(from).getTime()))} y el {longDate(w.to)}.</span>)}</p>
      <Terms />
    </div>
  );
}

const Count = ({ done, need, label }) => (
  <div className={done >= need ? "gt-count ok" : "gt-count"}><b>{Math.min(done, need)}<small> de {need}</small></b><span>{label}</span></div>
);
const STATUS = {
  pending: () => `Recibimos tu solicitud. Te escribimos en máximo ${GUARANTEE.answerDays} días hábiles para pedirte el reporte del ICFES.`,
  approved: (c) => (c.choice === "time" ? `Aprobada: ya tienes ${GUARANTEE.months} meses más de Plus.` : "Aprobada: estamos enviando tu dinero. Te escribimos al correo que nos dejaste."),
  paid: () => "Te devolvimos el dinero de la ruta.",
  denied: (c) => `No pudimos aprobarla.${c.note ? ` ${c.note}` : ""} Si crees que hay un error, escríbenos desde Comentarios.`,
};

export default function Guarantee({ api = payApi, email = "" }) {
  const [g, setG] = useState(null);
  const load = useCallback(async () => { try { setG(await api.guarantee()); } catch { /* nothing to show */ } }, [api]);
  useEffect(() => { load(); }, [load]);
  if (!g) return null;
  if (g.claim) return <div className="gt on" role="status"><h2>Tu garantía</h2><p>{STATUS[g.claim.status](g.claim)}</p></div>;
  if (!g.exam) return <div className="gt on"><h2>Tu garantía</h2><p>Esta ruta no tiene garantía: ningún Saber 11 cae cerca de su final.</p><Terms /></div>;
  const day = longDate(`${g.exam.date}T12:00:00-05:00`);
  return (
    <div className="gt on">
      <h2>{g.met ? "Tu garantía está activa" : "Así va tu garantía"}</h2>
      <div className="gt-counts">
        <Count {...g.weeks} label={`semanas con ${GUARANTEE.weekly} preguntas`} />
        <Count {...g.sims} label={`simulacros de ${GUARANTEE.score} o más`} />
      </div>
      <p>{g.canClaim ? <>Presentaste el Saber 11 el {day}. Si el ICFES te dio menos de {GUARANTEE.score}, pídela antes del {longDate(g.exam.claimBy)}.</>
        : g.late ? "El plazo para pedirla ya terminó."
          : g.over ? "El examen ya pasó y no se cumplieron todas las condiciones."
            : g.met ? <>Cubre tu Saber 11 del {day}. Si te dan menos de {GUARANTEE.score}, vuelve aquí.</>
              : <>Cubre tu Saber 11 del {day}.{g.sims.best ? ` Tu mejor simulacro completo va en ${g.sims.best}.` : ""} Haz el simulacro de un examen antes de practicar con sus preguntas: así cuenta.</>}</p>
      {g.canClaim && <Claim api={api} email={email} onDone={load} />}
      <Terms />
    </div>
  );
}

function Claim({ api, email: initial, onDone }) {
  const [score, setScore] = useState("");
  const [choice, setChoice] = useState("");
  const [email, setEmail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const n = /^\d{1,3}$/.test(score.trim()) ? Number(score) : null;
  const good = n != null && n >= GUARANTEE.score && n <= 500;
  const send = async (e) => {
    e.preventDefault();
    if (n == null || n > 500) return setError("Escribe tu puntaje global, de 0 a 500.");
    if (!choice) return setError("Elige qué prefieres.");
    if (!EMAIL_RE.test(email.trim())) return setError("Escribe un correo válido.");
    setBusy(true); setError("");
    try { await api.claim({ score: n, choice, email: email.trim() }); track("plus:guarantee", { choice }); await onDone(); } catch (err) { setError(payError(err)); }
    setBusy(false);
    return undefined;
  };
  return (
    <form className="gt-form" onSubmit={send} noValidate>
      <label htmlFor="gt-score">Puntaje global que te dio el ICFES</label>
      <input id="gt-score" inputMode="numeric" maxLength={3} value={score} onChange={(e) => { setScore(e.target.value); setError(""); }} placeholder="Por ejemplo, 287" />
      {good ? <p role="status"><b>¡Lo lograste!</b> Sacaste {n}: la garantía es para quien saca menos de {GUARANTEE.score}.</p> : (
        <>
          <fieldset className="pp-kinds">
            <legend>¿Qué prefieres?</legend>
            {[["time", `${GUARANTEE.months} meses más de Plus`, "Para volver a presentarlo."], ["refund", "Mi dinero de vuelta", "Todo lo que pagaste por la ruta."]].map(([v, t, d]) => (
              <label key={v} className={choice === v ? "pp-kind on" : "pp-kind"}><input type="radio" name="gt-choice" checked={choice === v} onChange={() => { setChoice(v); setError(""); }} /><span><b>{t}</b><span>{d}</span></span></label>
            ))}
          </fieldset>
          <label htmlFor="gt-email">Correo para responderte</label>
          <input id="gt-email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" className="primary" disabled={busy}>{busy ? "Enviando…" : "Pedir mi garantía"}</button>
        </>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
    </form>
  );
}
