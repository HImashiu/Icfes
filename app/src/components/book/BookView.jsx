import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Icon from "../Icon.jsx";
import Mascot from "../Mascot.jsx";
import RichText from "../RichText.jsx";
import FigureBlock from "../FigureBlock.jsx";
import CropImage from "../print/CropImage.jsx";
import { Atom, buildFlow } from "../print/bookletFlow.jsx";
import { isMatching } from "../../lib/matching.js";
import { bookPages, numbering, pageSize } from "../../lib/bookPages.js";
import { cornerAt, fold, gradientFrom, pagesOf, polygon, viewCount, viewOf } from "../../lib/pageFold.js";
import { buzz, play, reducedMotion } from "../../lib/motion.js";
import { areaColor, fmtInt } from "../../lib/brand.js";
import "./book.css";

// The simulacro as the booklet of the exam day: paper pages that turn under the finger, answers marked with the pencil
// and an answer sheet to fill in. Every answer lands in the same attempt as in the ordinary view (screens/Test.jsx).

const frame = () => new Promise((r) => { requestAnimationFrame(() => r()); });
async function settled(node) {
  try { await document.fonts?.ready; } catch { /* fonts are optional */ }
  await Promise.all([...node.querySelectorAll("img")].map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
  await frame();
  await frame();
}

// The letter of an option as on the answer sheet: a ring that the pencil fills.
function Bubble({ letter, on }) {
  return (
    <svg className={on ? "bv-bubble on" : "bv-bubble"} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="11.6" />
      <text x="14" y="18.8" textAnchor="middle">{letter}</text>
      {on && <path d="M5.5 11.5 12 4.5 5 18.5 19.5 4 6.5 22 23.5 7 10 24 24.5 12 15 24.5 23.5 17.5" pathLength="1" />}
    </svg>
  );
}

function BookQuestion({ atom, answer, flagged, onAnswer, onFlag, textPage, onText }) {
  const { question, number, index, resolve, figures } = atom;
  const figureOf = (letter) => (figures?.get(question.key) ?? []).find((f) => f.target === "option" && f.option === letter);
  const pictures = question.options.some((o) => figureOf(o.letter) || o.traced);
  const matching = isMatching(question);
  const cls = matching ? "bv-opts letters" : pictures ? "bv-opts pics" : "bv-opts";
  return (
    <div className="bv-q" data-qkey={question.key}>
      <div className="bv-stem">
        <span className="bv-num">{number}</span>
        <RichText html={question.stem_md} className="bk-text" resolve={resolve} />
        <button type="button" className={flagged ? "bv-flag on" : "bv-flag"} aria-pressed={Boolean(flagged)} aria-label={`Marcar la pregunta ${number} para revisar`} onClick={() => onFlag?.(question)}>
          <Icon name="flag" size={17} />
        </button>
      </div>
      {textPage != null && (
        <button type="button" className="bv-totext" onClick={() => onText(textPage, index)}><Icon name="book" size={15} /> Volver al texto · página {textPage}</button>
      )}
      <div className={cls} role="radiogroup" aria-label={`Opciones de la pregunta ${number}`}>
        {question.options.map((o) => {
          const figure = figureOf(o.letter);
          const on = answer === o.letter;
          return (
            <button key={o.letter} type="button" role="radio" aria-checked={on} className={on ? "bv-opt on" : "bv-opt"} aria-label={matching ? `Opción ${o.letter}` : undefined}
              onClick={() => onAnswer?.(question, o.letter)}>
              <Bubble letter={o.letter} on={on} />
              {!matching && (
                <span className="bv-opt-body">
                  {figure ? <FigureBlock figure={figure} alt={`Opción ${o.letter}`} inOption /> : o.traced ? <CropImage url={o.traced.url} option /> : <RichText html={o.text_md} className="bk-text" />}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// The blank part of a page is for working things out, as in the booklet. It waits for a tap, so a swipe over it still
// turns the page. The strokes last while the exam is open in this tab.
const drafts = new Map();
const MIN_DRAFT = 150;
const trace = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join("");
function Draft({ id, height, n }) {
  const [on, setOn] = useState(false);
  const [lines, setLines] = useState(() => drafts.get(id) ?? []);
  const line = useRef(null);
  const keep = (next) => { drafts.set(id, next); setLines(next); };
  const point = (e) => { const r = e.currentTarget.getBoundingClientRect(); return [Math.round(e.clientX - r.left), Math.round(e.clientY - r.top)]; };
  const down = (e) => {
    if (!on || e.button > 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    line.current = [point(e)];
    keep([...lines, [...line.current, line.current[0]]]);
  };
  const move = (e) => {
    if (!line.current) return;
    e.stopPropagation();
    line.current.push(point(e));
    keep([...lines.slice(0, -1), line.current.slice()]);
  };
  const up = (e) => { if (line.current) { e.stopPropagation(); line.current = null; } };
  return (
    <div className={on ? "bv-draft on" : "bv-draft"} style={{ height }}>
      <svg role="img" aria-label={`Borrador de la página ${n}${lines.length ? ", con anotaciones" : ", vacío"}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {lines.map((l, i) => <path key={i} d={trace(l)} />)}
      </svg>
      <span className="bv-draft-tools">
        {lines.length > 0 && <button type="button" onClick={() => keep([])}>Borrar</button>}
        <button type="button" aria-pressed={on} onClick={() => setOn(!on)}><Icon name="pencil" size={16} /> {on ? "Listo" : "Escribir aquí"}</button>
      </span>
    </div>
  );
}

const Piece = ({ atom, ...rest }) => (atom.kind === "question" ? <BookQuestion atom={atom} {...rest} /> : <Atom atom={atom} />);

function Banner({ name, from, to }) {
  return (
    <header className="bv-banner" style={{ "--a": areaColor(name) }}>
      <h2>{name}</h2>
      {from > 0 && <span>Preguntas {from} a {to}</span>}
    </header>
  );
}

const rangeOf = (book, a) => (a ? { from: book.num(a.from - 1), to: book.num(a.to - 1) } : {});

const Page = memo(function Page({ page, n, last, side, size, book, answers, flags, on, live }) {
  const { atoms, areas } = book;
  const body = useRef(null);
  const [more, setMore] = useState(page.scroll);
  // A table wider than the page is drawn smaller, so nothing falls off the edge.
  useLayoutEffect(() => {
    const room = body.current?.clientWidth;
    if (room) body.current.querySelectorAll("table").forEach((t) => { if (t.offsetWidth > room + 1) t.style.zoom = (room / t.offsetWidth).toFixed(3); });
  }, [page]);
  if (page.kind === "cover") return <Cover book={book} low={size.low} on={on} />;
  if (page.kind === "end") return <End book={book} answers={answers} on={on} side={side} />;
  const onScroll = () => { const b = body.current; setMore(b.scrollTop + b.clientHeight < b.scrollHeight - 8); };
  return (
    <div className={`bv-paper ${side}`} style={{ "--a": areaColor(page.section) }}>
      <div className="bv-head"><span>{page.section}</span></div>
      <div ref={body} className={page.scroll ? "bv-body scroll" : "bv-body"} tabIndex={page.scroll && live ? 0 : undefined} onScroll={page.scroll ? onScroll : undefined}>
        <div style={page.zoom < 1 ? { zoom: page.zoom } : undefined}>
          {page.banner && <Banner name={page.section} {...rangeOf(book, areas.find((a) => a.name === page.section))} />}
          {page.atoms.map((a) => {
            const atom = atoms[a];
            const q = atom.question;
            const text = atom.kind === "question" && q.group ? book.ofText[q.group.id] : null;
            return (
              <div key={a} className="bv-cell">
                <Piece atom={atom} answer={q && answers[q.key]} flagged={q && flags[q.key]} onAnswer={on.answer} onFlag={on.flag} onText={on.text}
                  textPage={text != null && text < n ? text : null} />
              </div>
            );
          })}
        </div>
        {page.free >= MIN_DRAFT && <Draft id={`${book.meta.id}:${n}`} height={page.free - 8} n={n} />}
      </div>
      {page.scroll && more && <span className="bv-more" aria-hidden="true">Sigue abajo <Icon name="right" size={14} /></span>}
      <div className="bv-foot"><span>{n}</span><span>Fuente: ICFES, Saber 11</span></div>
      {n < last && side !== "l" && <button type="button" className="bv-ear" aria-label="Pasar la página" onClick={on.next} />}
    </div>
  );
});

function Cover({ book, low, on }) {
  const { areas, questions, meta } = book;
  return (
    <div className={low ? "bv-paper r bv-cover low" : "bv-paper r bv-cover"}>
      <span className="bv-cover-kicker">Cuadernillo de preguntas</span>
      <h2>{meta.title}</h2>
      {!low && <Mascot size={92} />}
      <ul>
        {areas.map((a) => <li key={a.name} style={{ "--a": areaColor(a.name) }}><i /><b>{a.name}</b><span>{book.num(a.from - 1)} a {book.num(a.to - 1)}</span></li>)}
      </ul>
      <p>{fmtInt(questions.length)} preguntas{meta.time ? ` · ${meta.time}` : ""}</p>
      <button type="button" className="bv-open" onClick={on.next}>Abrir el cuadernillo <Icon name="right" size={18} /></button>
      <small>O arrastra la esquina, como una hoja de papel.</small>
      <button type="button" className="bv-ear" tabIndex={-1} aria-hidden="true" onClick={on.next} />
    </div>
  );
}

function End({ book, answers, on, side }) {
  const blank = book.questions.map((q, i) => (answers[q.key] ? null : i)).filter((i) => i !== null);
  return (
    <div className={`bv-paper ${side} bv-end`}>
      <h2>Fin del cuadernillo</h2>
      <p>{blank.length ? `Te ${blank.length === 1 ? "falta 1 pregunta" : `faltan ${fmtInt(blank.length)} preguntas`}. Toca un número para ir a ella.` : "Respondiste todas las preguntas."}</p>
      {blank.length > 0 && (
        <div className="bv-blanks">
          {blank.slice(0, 24).map((i) => <button key={i} type="button" onClick={() => on.question(i)} aria-label={`Ir a la pregunta ${book.num(i)}`}>{book.num(i)}</button>)}
          {blank.length > 24 && <span>y {fmtInt(blank.length - 24)} más</span>}
        </div>
      )}
      <button type="button" className="bv-open" onClick={on.submit}>{book.meta.done}</button>
    </div>
  );
}

// The answer sheet: every question with its bubbles, as handed in on the exam day.
function AnswerSheet({ book, answers, flags, current, onAnswer, onQuestion, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector("[aria-current]")?.scrollIntoView?.({ block: "center" });
    ref.current?.querySelector(".icon-btn")?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="bv-back" onClick={onClose}>
      <div className="bv-sheet" role="dialog" aria-modal="true" aria-label="Hoja de respuestas" ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="bv-sheet-head">
          <strong>Hoja de respuestas</strong>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar la hoja de respuestas"><Icon name="close" /></button>
        </div>
        <div className="bv-sheet-body" tabIndex={0} role="group" aria-label="Respuestas">
          {book.areas.map((a) => (
            <section key={a.name} style={{ "--a": areaColor(a.name) }}>
              <h3>{a.name}</h3>
              <div className="bv-rows">
                {book.questions.slice(a.from - 1, a.to).map((q, k) => {
                  const i = a.from - 1 + k;
                  return (
                    <div key={q.key} className={flags[q.key] ? "bv-row flagged" : "bv-row"} aria-current={i === current ? "true" : undefined}>
                      <button type="button" className="bv-row-n" onClick={() => onQuestion(i)} aria-label={`Ir a la pregunta ${book.num(i)}${flags[q.key] ? ", marcada" : ""}`}>{book.num(i)}</button>
                      <span role="radiogroup" aria-label={`Pregunta ${book.num(i)}`}>
                        {q.options.map((o) => (
                          <button key={o.letter} type="button" role="radio" aria-checked={answers[q.key] === o.letter} aria-label={o.letter} onClick={() => onAnswer(q, o.letter)}>
                            <Bubble letter={o.letter} on={answers[q.key] === o.letter} />
                          </button>
                        ))}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function BookView({ questions, figures, attempt, title, time = null, done = "Entregar", paused = false, onAnswer, onFlag, onCurrent, onSubmit }) {
  // The same questions in a new list (the app makes one after every answer) are the same book.
  const held = useRef(questions);
  if (held.current !== questions && (held.current.length !== questions.length || questions.some((q, i) => q !== held.current[i]))) held.current = questions;
  const list = held.current;
  const flowed = useMemo(() => {
    const numberOf = numbering(list);
    return { ...buildFlow(list, figures, numberOf), num: (i) => numberOf(list[i], i) };
  }, [list, figures]);
  const stage = useRef(null);
  const measure = useRef(null);
  const [size, setSize] = useState(null);
  const [laid, setLaid] = useState(null);
  const [view, setView] = useState(0);
  const [turn, setTurn] = useState(null); // the sheet in the air: { to, s, top, from, front, back, under, stay }
  const [sheet, setSheet] = useState(false);
  const [back, setBack] = useState(null); // the question to come back to after re-reading its text
  const [slide, setSlide] = useState(null);

  // The room for the book, without redoing it for the small changes of a phone's address bar.
  useLayoutEffect(() => {
    const node = stage.current;
    const read = () => {
      const s = pageSize(node.clientWidth, node.clientHeight);
      setSize((old) => (old && old.spread === s.spread && old.w === s.w && Math.abs(old.h - s.h) < 24 && s.h >= old.h ? old : s));
    };
    read();
    let timer = 0;
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(read, 120); }) : null;
    observer?.observe(node);
    return () => { observer?.disconnect(); clearTimeout(timer); };
  }, []);

  // Every piece is measured once at the size it will have, then laid out in pages.
  const start = useRef(attempt.current || Object.keys(attempt.answers).length ? attempt.current : null); // null: the cover
  const atEnd = useRef(false);
  const { w, h, padX, head, foot } = size ?? {};
  useEffect(() => {
    if (!size) return undefined;
    let live = true;
    (async () => {
      const node = measure.current;
      if (!node) return;
      await settled(node);
      if (!live) return;
      const heights = [...node.querySelectorAll(":scope > .bv-cell")].map((el) => el.getBoundingClientRect().height);
      const bannerH = node.querySelector(".bv-banner").getBoundingClientRect().height;
      const next = bookPages(flowed.atoms, flowed.flow, (a) => heights[a] ?? 0, { room: size.h - size.head - size.foot, bannerH });
      engine.current.stop();
      setTurn(null);
      setLaid({ ...next, size, flowed });
      setView(atEnd.current ? viewOf(next.pages.length - 1, size.spread) : start.current == null ? 0 : viewOf(next.ofQuestion[start.current] ?? 0, size.spread));
    })();
    return () => { live = false; };
  }, [size, flowed]);

  const count = laid?.pages.length ?? 0;
  const spread = Boolean(laid?.size.spread);
  const views = viewCount(count, spread);
  const book = useMemo(() => ({ ...flowed, ...laid, questions: list, meta: { title, time, done, id: `${attempt.startedAt}:${w}` } }), [flowed, laid, list, title, time, done, attempt.startedAt, w]);

  // ---- Turning a page. `turn` says which pages are involved; the engine moves the corner outside of React.
  const slots = useRef(new Map());
  const under = useRef(null);
  const cast = useRef(null);
  const blank = useRef(null);
  const sheen = useRef(null);
  const engine = useRef({ t: 0, dy: 0, raf: 0, stop() { cancelAnimationFrame(this.raf); } });

  const plan = useCallback((to, top = false) => {
    if (to < 0 || to >= views || to === view) return null;
    const a = pagesOf(view, count, spread);
    const b = pagesOf(to, count, spread);
    const fwd = to > view;
    // Alone on a phone, the page before comes back from the left: the same sheet, turned the other way.
    if (!spread) return { to, s: 1, top, from: fwd ? 0 : 1, front: fwd ? a.right : b.right, back: null, under: fwd ? b.right : a.right, stay: null };
    return fwd ? { to, s: 1, top, from: 0, front: a.right, back: b.left, under: b.right, stay: a.left }
      : { to, s: -1, top, from: 0, front: a.left, back: b.right, under: b.left, stay: a.right };
  }, [view, views, count, spread]);

  const draw = useCallback(() => {
    if (!turn || !laid) return;
    const { s, top } = turn;
    const { t, dy } = engine.current;
    const f = fold(cornerAt(t, w, h, { top, dy }), w, h, { top, s });
    const front = slots.current.get(turn.front);
    const behind = turn.back == null ? blank.current : slots.current.get(turn.back);
    const shades = [under.current, cast.current, sheen.current, behind];
    if (!f) {
      if (front) front.style.clipPath = "";
      shades.forEach((el) => { if (el) el.style.visibility = "hidden"; });
      return;
    }
    shades.forEach((el) => { if (el) el.style.visibility = "visible"; });
    const own = ([x, y]) => [s > 0 ? x : w - x, y]; // the sheet as it lies
    const landed = ([x, y]) => [s > 0 ? w - x : x, y]; // and as it will lie
    if (front) front.style.clipPath = polygon(f.flat, own);
    const lifted = polygon(f.lifted, landed);
    const move = `matrix(${f.matrix.map((v) => v.toFixed(4)).join(",")})`;
    for (const el of [behind, sheen.current, cast.current]) {
      if (!el) continue;
      el.style.clipPath = lifted;
      el.style.transform = move;
    }
    cast.current.style.transform = `translate(${-s * 7}px, ${top ? 9 : -5}px) ${move}`;
    const roll = Math.max(10, Math.min(w * 0.3, f.len * 0.32));
    under.current.style.clipPath = polygon(f.lifted, own);
    const m1 = { x: own([f.m.x, 0])[0], y: f.m.y };
    under.current.style.background = gradientFrom(m1, { x: s * f.n.x, y: f.n.y }, w, h, [["rgba(20,18,10,0.42)", 0], ["rgba(20,18,10,0.14)", roll * 0.4], ["rgba(20,18,10,0)", roll]]);
    const m2 = { x: landed([f.m.x, 0])[0], y: f.m.y };
    sheen.current.style.background = gradientFrom(m2, { x: -s * f.n.x, y: f.n.y }, w, h,
      [["rgba(20,18,10,0.34)", 0], ["rgba(20,18,10,0.05)", roll * 0.22], ["rgba(255,255,255,0.35)", roll * 0.42], ["rgba(20,18,10,0.09)", roll * 0.95], ["rgba(20,18,10,0.02)", roll * 1.6]]);
  }, [turn, laid, w, h]);
  useLayoutEffect(draw, [draw]);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  const land = useCallback((to) => {
    engine.current.stop();
    // The pages take their new places first, then lose the fold: never a frame with the old page.
    flushSync(() => { if (to != null) setView(to); setTurn(null); });
    for (const el of slots.current.values()) if (el) { el.style.clipPath = ""; el.style.transform = ""; el.style.visibility = ""; }
  }, []);

  const glide = useCallback((goal, then) => {
    const e = engine.current;
    e.stop();
    const from = e.t;
    const dy = e.dy;
    const len = 180 + 420 * Math.abs(goal - from);
    let began = null;
    const step = (now) => {
      began ??= now;
      const k = Math.min(1, (now - began) / len);
      const ease = 1 - (1 - k) ** 3;
      e.t = from + (goal - from) * ease;
      e.dy = dy * (1 - ease);
      drawRef.current();
      if (k < 1) e.raf = requestAnimationFrame(step);
      else then();
    };
    e.raf = requestAnimationFrame(step);
  }, []);

  const settle = useCallback((p, complete) => {
    if (complete) { play("page"); buzz(10); }
    glide(complete ? 1 - p.from : p.from, () => land(complete ? p.to : null));
  }, [glide, land]);

  const turnTo = useCallback((to, top = false) => {
    const p = plan(to, top);
    if (!p) return;
    if (reducedMotion() || (turn && !turn.peek)) { land(to); return; }
    if (!turn || turn.to !== to) engine.current.t = p.from; // the corner may already be up under the mouse
    engine.current.dy = 0;
    flushSync(() => setTurn(p));
    settle(p, true);
  }, [plan, turn, land, settle]);

  // The first question in view is the one being answered: its time counts and the ordinary view opens there.
  const report = useRef(onCurrent);
  report.current = onCurrent;
  useEffect(() => {
    if (!laid) return;
    const seen = pagesOf(view, count, spread);
    const page = laid.pages[seen.left ?? seen.right];
    atEnd.current = Object.values(seen).includes(count - 1);
    if (view === 0) { start.current = null; return; }
    const stays = start.current != null && Object.values(seen).includes(laid.ofQuestion[start.current]);
    if (!stays) start.current = page.first;
    report.current?.(start.current);
  }, [view, laid, count, spread]);

  const toPage = useCallback((n) => turnTo(viewOf(n, spread)), [turnTo, spread]);
  const next = useCallback(() => turnTo(view + 1), [turnTo, view]);
  const prev = useCallback(() => turnTo(view - 1), [turnTo, view]);
  const toQuestion = useCallback((i) => { start.current = i; setSheet(false); setBack(null); report.current?.(i); toPage(laid.ofQuestion[i]); }, [toPage, laid]);
  const latest = useRef({});
  latest.current = {
    next, submit: onSubmit, question: toQuestion,
    text: (page, i) => { setBack(i); toPage(page); },
    flag: onFlag,
    answer: (q, letter) => {
      if (attempt.answers[q.key] !== letter) { play("pencil"); buzz(6); }
      start.current = questions.indexOf(q);
      onAnswer(q, letter);
    },
  };
  const on = useMemo(() => Object.fromEntries(["next", "submit", "question", "text", "flag", "answer"].map((k) => [k, (...a) => latest.current[k](...a)])), []);

  useEffect(() => {
    const onKey = (e) => {
      if (paused || sheet || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); next(); }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); prev(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, paused, sheet]);

  // ---- The finger. On a phone any sideways swipe takes the page; with a mouse, only its edges, so text can be selected.
  const grab = useRef(null);
  const bookRef = useRef(null);
  const at = (e) => { const r = bookRef.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, W: r.width }; };
  const onDown = (e) => {
    if (!laid || e.button > 0 || (turn && !turn.peek) || !e.isPrimary) return;
    const p = at(e);
    const edge = p.x < 34 || p.x > p.W - 34 || (p.y > h - 60 && (p.x < 70 || p.x > p.W - 70));
    if (e.pointerType === "mouse" && !edge) return;
    grab.current = { x: e.clientX, y: e.clientY, p, last: e.clientX, when: e.timeStamp, speed: 0, id: e.pointerId, turn: null };
  };
  const onMove = (e) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) { peek(e); return; }
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.turn) {
      if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
      if (Math.abs(dy) > Math.abs(dx)) { grab.current = null; return; }
      const p = plan(view + (dx < 0 ? 1 : -1), g.p.y < h * 0.3);
      if (!p) { grab.current = null; return; }
      g.turn = p;
      // How far the finger can go is how far the page has to go.
      const x = spread ? (p.s > 0 ? g.p.x - w : w - g.p.x) : (p.from ? w - g.p.x : g.p.x);
      g.pull = spread ? 1 / Math.max(w, x + w) : 1 / Math.max(w * 0.6, x);
      stage.current.setPointerCapture?.(e.pointerId);
      window.getSelection?.()?.removeAllRanges();
      if (reducedMotion()) return;
      engine.current.stop();
      engine.current.t = p.from;
      flushSync(() => setTurn(p));
    }
    const dt = Math.max(1, e.timeStamp - g.when);
    g.speed = 0.7 * ((e.clientX - g.last) / dt) + 0.3 * g.speed;
    g.last = e.clientX;
    g.when = e.timeStamp;
    if (reducedMotion()) return;
    engine.current.t = Math.min(1, Math.max(0, g.turn.from - g.turn.s * dx * g.pull));
    engine.current.dy = dy * 0.9;
    engine.current.stop();
    engine.current.raf = requestAnimationFrame(() => drawRef.current());
  };
  const onUp = (e) => {
    const g = grab.current;
    grab.current = null;
    if (!g?.turn) return;
    const p = g.turn;
    const way = p.to > view ? -1 : 1;
    const dx = (e.clientX - g.x) * way;
    const complete = e.type !== "pointercancel" && (g.speed * way > 0.35 || (dx * g.pull > 0.3 && g.speed * way > -0.25));
    if (reducedMotion()) { if (complete) land(p.to); return; }
    settle(p, complete);
  };
  // With a mouse, the corner lifts a little when the pointer comes near.
  const peek = (e) => {
    if (e.pointerType !== "mouse" || reducedMotion() || !laid || e.buttons) return;
    const p = at(e);
    const near = p.y > h - 80 && p.y < h + 10 && (p.x > p.W - 80 && p.x < p.W + 10 ? 1 : spread && p.x < 80 && p.x > -10 ? -1 : 0);
    if (turn?.peek && !near) { unpeek(); return; }
    if (turn || !near) return;
    lift(view + near);
  };
  const lift = (to) => {
    const p = plan(to);
    if (!p || p.from) return;
    engine.current.t = 0;
    engine.current.dy = 0;
    flushSync(() => setTurn({ ...p, peek: true }));
    glide(0.075, () => {});
  };
  const unpeek = () => glide(0, () => land(null));
  const lifted = Boolean(turn?.peek);

  // The first time the book is seen closed, its corner moves by itself: this can be turned.
  const hinted = useRef(false);
  useEffect(() => {
    if (!laid || hinted.current || view !== 0 || reducedMotion()) return undefined;
    hinted.current = true;
    const a = setTimeout(() => { if (!grab.current) lift(1); }, 700);
    const b = setTimeout(() => { if (!grab.current && engine.current.t < 0.1) unpeek(); }, 1700);
    return () => { clearTimeout(a); clearTimeout(b); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laid]);

  const ready = Boolean(laid && size && laid.flowed === flowed);
  const shown = pagesOf(view, count, spread);
  const keep = new Set();
  if (ready) {
    for (const v of [view - 1, view, view + 1, turn?.to ?? view]) if (v >= 0 && v < views) Object.values(pagesOf(v, count, spread)).forEach((i) => { if (i != null) keep.add(i); });
  }
  const role = (i) => {
    if (!turn) return i === shown.left || i === shown.right ? "live" : "off";
    if (i === turn.back) return "back";
    if (i === turn.front) return "front";
    return i === turn.under || i === turn.stay ? "still" : "off";
  };
  const W = spread ? w * 2 : w;
  const leftOf = (i) => (spread ? (i % 2 === 0 ? w : 0) : 0);
  // Closed, the book sits in the middle of the table; it slides when it is opened.
  const nowView = turn && !turn.peek ? turn.to : view;
  const pair = pagesOf(nowView, count, spread);
  const shift = spread ? (pair.left == null ? -w / 2 : pair.right == null ? w / 2 : 0) : 0;
  const overlay = turn ? { left: spread ? (turn.s > 0 ? w : 0) : 0, width: w, height: h } : null;
  const landing = turn ? { left: spread ? (turn.s > 0 ? 0 : w) : -w, width: w, height: h, transformOrigin: turn.s > 0 ? `${w}px 0` : "0 0" } : null;
  const label = !ready ? "" : (() => {
    const n = (slide != null ? pagesOf(slide, count, spread) : shown);
    const a = n.left ?? n.right;
    if (a === 0) return "Portada";
    if (a === count - 1) return "Final";
    const b = n.left != null && n.right != null && n.right < count - 1 ? n.right : null;
    return b ? `Páginas ${a} y ${b} de ${count - 2}` : `Página ${a} de ${count - 2}`;
  })();
  const slideTo = (e) => { const to = Number(e.currentTarget.value); setSlide(null); if (to !== view) turnTo(to); };
  const answered = questions.filter((q) => attempt.answers[q.key]).length;
  const type = size ? { "--bv-font": `${size.font}px`, "--bv-pad": `${padX}px`, "--bv-head": `${head}px`, "--bv-foot": `${foot}px` } : undefined;
  const thick = (part) => (count ? Math.round(9 * part) : 0);

  return (
    <div className="bv" style={type}>
      <div ref={stage} className={`bv-stage${turn ? " turning" : ""}${lifted ? " peek" : ""}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onPointerLeave={() => { if (turn?.peek && !grab.current) unpeek(); }}>
        {!ready && <p className="bv-wait" role="status">Armando tu cuadernillo…</p>}
        {ready && (
          <div ref={bookRef} className="bv-book" style={{ width: W, height: h, transform: `translateX(${shift}px)` }}>
            {spread && shown.left != null && <span className="bv-edge l" style={{ width: thick(view / views) }} aria-hidden="true" />}
            {spread && shown.right != null && <span className="bv-edge r" style={{ width: thick(1 - view / views) }} aria-hidden="true" />}
            {[...keep].sort((a, b) => a - b).map((i) => {
              const is = role(i);
              return (
                <div key={i} ref={(el) => { if (el) slots.current.set(i, el); else slots.current.delete(i); }} className={`bv-slot is-${is}`} inert={is === "off" || is === "back" || (turn && is === "still" && i === turn.under) ? "" : undefined}
                  style={{ left: leftOf(i), width: w, height: h, transformOrigin: leftOf(i) ? "0 0" : `${w}px 0` }}>
                  <Page page={laid.pages[i]} n={i} last={count - 1} side={!spread ? "s" : i % 2 === 0 ? "r" : "l"} size={size} book={book} answers={attempt.answers} flags={attempt.flags} on={on} live={is === "live"} />
                </div>
              );
            })}
            {turn && <>
              <span ref={under} className="bv-under" style={overlay} />
              <span ref={cast} className="bv-cast" style={landing} />
              {turn.back == null && <span ref={blank} className="bv-blank" style={landing} />}
              <span ref={sheen} className="bv-sheen" style={landing} />
            </>}
          </div>
        )}
        {ready && back != null && (
          <button type="button" className="bv-return" onClick={() => toQuestion(back)}><Icon name="left" size={16} /> Volver a la pregunta {flowed.num(back)}</button>
        )}
      </div>

      <div className="bv-bar">
        <button type="button" className="icon-btn" onClick={prev} disabled={!ready || view === 0} aria-label="Página anterior"><Icon name="left" /></button>
        <label className="bv-ruler">
          <span aria-live="polite">{label}</span>
          <input type="range" min={0} max={Math.max(1, views - 1)} value={slide ?? view} disabled={!ready} aria-label="Ir a una página" aria-valuetext={label}
            onChange={(e) => setSlide(Number(e.target.value))}
            onPointerUp={slideTo} onKeyUp={slideTo} onBlur={slideTo} />
        </label>
        <button type="button" className="icon-btn" onClick={next} disabled={!ready || view >= views - 1} aria-label="Página siguiente"><Icon name="right" /></button>
        <button type="button" className="secondary bv-sheet-btn" onClick={() => setSheet(true)} disabled={!ready}>
          <Icon name="pencil" size={18} /> <span className="bv-long">Hoja de respuestas</span> <b>{fmtInt(answered)}/{fmtInt(questions.length)}</b>
        </button>
      </div>

      {sheet && <AnswerSheet book={book} answers={attempt.answers} flags={attempt.flags} current={attempt.current} onAnswer={on.answer} onQuestion={toQuestion} onClose={() => setSheet(false)} />}

      {size && (laid?.size !== size || laid.flowed !== flowed) && (
        <div ref={measure} className="bv-measure" style={{ width: w - padX * 2 }} aria-hidden="true" inert="">
          {flowed.atoms.map((atom, i) => <div key={i} className="bv-cell"><Piece atom={atom} textPage={atom.kind === "question" && atom.question.group ? 99 : null} onText={() => {}} /></div>)}
          <Banner name="Sociales y ciudadanas" from={100} to={120} />
        </div>
      )}
    </div>
  );
}
