import { useState } from "react";
import QuestionView, { textPaneKind } from "../components/QuestionView.jsx";
import TextDock from "../components/TextDock.jsx";
import { useMedia } from "../lib/media.js";
import ReportError from "../components/ReportError.jsx";
import AiAnalysis from "../components/AiAnalysis.jsx";
import Icon from "../components/Icon.jsx";
import { areaColor } from "../lib/brand.js";
import { fmtSec, paceOf, timeSummary } from "../lib/timing.js";

// The key sidecar holds internal English notes for some questions; a student sees the explanation
// only when it is written in Spanish.
const looksSpanish = (text) => !/\b(the|and|because|stimulus|is|are|with|which)\b/i.test(text);

const CONFIDENCE = { high: "alta", medium: "media", low: "baja" };

// Revisión: filters with counts, a strip of colored question cells, the question card,
// the student's pick against the key, and the preliminary-key chips.
export default function Review({ questions, attempt, answerKey, keyStatus, notes, enrich, enrichMeta, onBack, figures, examLabel, startIndex = 0, startNumber = null }) {
  const [filter, setFilter] = useState("all");
  // A saved report opens on its own question; otherwise the review starts at startIndex.
  const [index, setIndex] = useState(() => (startNumber != null ? Math.max(0, questions.findIndex((q) => q.number === startNumber)) : startIndex));

  const grade = (q) => {
    const given = attempt.answers[q.key];
    if (!given) return "blank";
    const correct = answerKey?.get(q.key);
    if (!correct) return "answered";
    return correct === given ? "ok" : "bad";
  };
  const counts = {
    all: questions.length,
    wrong: questions.filter((q) => grade(q) === "bad").length,
    flagged: questions.filter((q) => attempt.flags[q.key]).length,
  };
  const visible = questions.filter((q) => {
    if (filter === "wrong") return grade(q) === "bad";
    if (filter === "flagged") return Boolean(attempt.flags[q.key]);
    return true;
  });
  const i = Math.min(index, Math.max(0, visible.length - 1));
  const q = visible[i];
  const note = q && notes?.get(q.key);
  const time = timeSummary(questions, attempt.times);
  const sec = q ? attempt.times?.[q.key] : null;
  const pace = paceOf(sec, time.median);

  // A long text gets its own pane, as on the test screen: a column beside the question on a wide screen,
  // a docked panel above it otherwise.
  const wide = useMedia("(min-width: 1200px)");
  const paneKind = q ? textPaneKind(q) : null;
  const [textEl, setTextEl] = useState(null);
  // The student has read the text already: the panel starts as its bar, and "Ver texto" opens it in the page flow.
  const [dock, setDock] = useState("min");

  const questionView = q && (
    <QuestionView
      question={q}
      answer={attempt.answers[q.key]}
      graded={Boolean(answerKey)}
      review={{ correctLetter: answerKey?.get(q.key) ?? null }}
      figures={figures}
      examLabel={examLabel}
      report={false}
      textTarget={paneKind ? textEl : null}
    />
  );

  return (
    <section className="review">
      <header className="screen-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Volver al resultado">
          <Icon name="left" />
        </button>
        <h1>Revisión</h1>
      </header>

      <div className="segmented" role="tablist" aria-label="Filtro">
        {[["all", "Todas"], ["wrong", "Errores"], ["flagged", "Marcadas"]].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            className={filter === id ? "seg active" : "seg"}
            onClick={() => { setFilter(id); setIndex(0); }}
          >
            {label} <span className="muted">{counts[id]}</span>
          </button>
        ))}
      </div>

      <div className="rv-body">
      <ol className="rv-list" aria-label="Preguntas">
        {visible.map((question, n) => {
          const g = grade(question);
          const current = q && question.key === q.key;
          const yours = attempt.answers[question.key];
          const key = answerKey?.get(question.key);
          return (
            <li key={question.key}>
              <button type="button" className={current ? "rv-row current" : "rv-row"} aria-current={current ? "true" : undefined} onClick={() => setIndex(n)}>
                <span className="rv-tile" style={{ background: areaColor(question.section) }}>{question.number}</span>
                <span className="rv-text">
                  <strong>{question.section}</strong>
                  <span className="caption">
                    {yours ? `Tu respuesta ${yours}` : "Sin responder"}
                    {key ? ` · clave ${key}` : ""}
                    {attempt.times?.[question.key] > 0 ? ` · ${fmtSec(attempt.times[question.key])}` : ""}
                  </span>
                </span>
                <span className={`rv-mark ${g}`} aria-hidden="true">{g === "ok" ? "✓" : g === "bad" ? "✕" : "–"}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="rv-main">
      <div className="review-strip" aria-label="Preguntas">
        {questions.map((question, n) => {
          const g = grade(question);
          const cls = ["strip-cell", g === "ok" ? "ok" : g === "bad" ? "bad" : ""];
          if (q && question.key === q.key) cls.push("current");
          return (
            <button key={question.key} type="button" className={cls.join(" ")} onClick={() => {
              const target = visible.indexOf(question);
              if (target >= 0) setIndex(target);
              else { setFilter("all"); setIndex(n); }
            }} aria-label={`Pregunta ${question.number}`}>
              {question.number}
            </button>
          );
        })}
      </div>

      {q ? (
        <>
          {paneKind && !wide && <TextDock state={dock} onState={setDock} bodyRef={setTextEl} />}
          {paneKind && wide ? (
            <div className="read-split">
              <aside className="read-text paper-card" tabIndex={0} ref={setTextEl} aria-label="Texto de la pregunta" />
              <div className="read-qs">{questionView}</div>
            </div>
          ) : (
            questionView
          )}
          <AiAnalysis row={enrich?.[String(q.number)]} correctLetter={answerKey?.get(q.key) ?? null} meta={enrichMeta} />
          {sec > 0 && (
            <div className="card q-time" aria-label="Tiempo en esta pregunta">
              <Icon name="clock" size={16} />
              <span>Tiempo: <strong>{fmtSec(sec)}</strong>{time.median ? ` · tu mediana ${fmtSec(time.median)}` : ""}{pace === "slow" ? " · te tomó más de lo normal" : pace === "fast" ? " · la resolviste rápido" : ""}</span>
              <span className={pace === "slow" ? "bar slow" : "bar"}><span style={{ width: `${Math.min(100, (sec / Math.max(time.median * 3, sec)) * 100)}%` }} /></span>
            </div>
          )}
          <div className="card why">
            <span className="label">{note?.reason && answerKey && looksSpanish(note.reason) ? "Por qué" : "Detalles"}</span>
            {note?.reason && answerKey && looksSpanish(note.reason) && <p>{note.reason}</p>}
            <div className="chips-row">
              {keyStatus !== "official" && <span className="badge pending">Clave preliminar, no oficial</span>}
              {note?.confidence && <span className={`badge confidence ${note.confidence}`}>Confianza {CONFIDENCE[note.confidence] ?? note.confidence}</span>}
              {note?.status === "verified_by_scan" && <span className="badge ok">Verificada en el escaneo</span>}
              {!attempt.answers[q.key] && <span className="badge pending">Sin responder</span>}
            </div>
            <ReportError question={q} examLabel={examLabel} />
          </div>
          <div className="test-controls">
            <button type="button" className="secondary" onClick={() => setIndex(i - 1)} disabled={i === 0}>Anterior</button>
            <button type="button" className="primary" onClick={() => setIndex(i + 1)} disabled={i >= visible.length - 1}>
              {filter === "wrong" ? "Siguiente error" : "Siguiente"}
            </button>
          </div>
        </>
      ) : (
        <p className="notice">Nada que mostrar con este filtro.</p>
      )}
      </div>
      </div>
    </section>
  );
}
