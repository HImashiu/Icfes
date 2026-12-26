import { useEffect, useMemo, useState } from "react";
import Icon from "../../components/Icon.jsx";
import { OwlPeek } from "../../components/Mascot.jsx";
import { TeacherAnnouncements } from "../../components/Announcements.jsx";
import MonthCalendar from "../../components/MonthCalendar.jsx";
import { buildRoster, weeklySummary } from "../../lib/workspace.js";
import { groupAlerts, progressAlerts, visibleAlerts } from "../../lib/progressAlerts.js";
import WeekSummary from "../../components/WeekSummary.jsx";
import AlertInbox from "./AlertInbox.jsx";
import { todayModel } from "../../lib/today.js";
import { areaColor } from "../../lib/brand.js";
import { areaShort, contextColor } from "../../lib/teaching.js";
import { FirstSteps } from "./Onboarding.jsx";
import { BetaNote } from "../../components/Beta.jsx";
import TeacherSpread from "./TeacherSpread.jsx";

const greeting = (now = new Date()) => (now.getHours() < 12 ? "Buenos días" : now.getHours() < 19 ? "Buenas tardes" : "Buenas noches");
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const firstName = (p) => String(p.full_name || p.email || "").split(/[\s@]/)[0];

// Hoy: the teacher's home. What needs attention first, then the week, each class and who needs support.
// What Hoy last loaded for this api: coming back to Hoy shows it at once and refreshes quietly (no «Preparando tu día…» every time).
const dayCache = new WeakMap();

export default function Today({ api, profile, courses, readOnlyIds = [], assignments, ws, store, alertStore, receipts, subject, contextName, go, onOpenStudent, onOpenStudents, onOpenReceipt, onReinforce, onConvert, steps = [], onTour, loaded = true }) {
  const [data, setData] = useState(() => dayCache.get(api) ?? null);
  const [error, setError] = useState(null);
  const [scanPick, setScanPick] = useState(false);
  useEffect(() => {
    let alive = true;
    if (dayCache.has(api)) setData(dayCache.get(api));
    (async () => {
      try {
        const [members, attempts] = await Promise.all([api.allMembers(), api.reportAttempts ? api.reportAttempts() : api.allAttempts()]);
        dayCache.set(api, { members, attempts });
        if (alive) setData({ members, attempts });
      } catch (e) { if (alive && !dayCache.has(api)) setError(e.message); }
    })();
    return () => { alive = false; };
  }, [api]);
  const roster = useMemo(() => (data ? buildRoster({ members: data.members, assignments, attempts: data.attempts, ws: ws ?? {} }) : []), [data, assignments, ws]);
  const m = useMemo(() => (data ? todayModel({ courses, assignments, attempts: data.attempts, roster }) : null), [data, courses, assignments, roster]);
  // Progress alerts (classes, activities, students) and what the teacher already did with them.
  const [states, setStates] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!alertStore) { setStates(new Map()); return undefined; }
    alertStore.load().then((s) => alive && setStates(new Map(s)), () => alive && setStates(new Map()));
    return () => { alive = false; };
  }, [alertStore]);
  const alerts = useMemo(() => (data ? progressAlerts({ roster, courses, assignments, attempts: data.attempts }) : []), [data, roster, courses, assignments]);
  const shownAlerts = useMemo(() => (states ? visibleAlerts(alerts, states) : []), [alerts, states]);
  const week = useMemo(() => (data ? weeklySummary(roster, assignments) : null), [data, roster, assignments]);
  const courseName = (id) => courses.find((c) => c.id === id)?.name ?? "";
  const answer = async (list, state, opts) => { if (!alertStore) return; try { setStates(new Map(await alertStore.set(list, state, opts))); } catch { /* keeps the alert on screen */ } };
  const tint = subject ? contextColor(subject) : "var(--accent)";
  const now = new Date();

  if (error) return <p className="notice error">{error}</p>;
  // Until both the classes and the results arrive: the page's own shape, never «you have no classes».
  if (!m || !loaded) {
    return (
      <div className="td td-wait" data-boot-hold="soft" role="status" aria-label="Cargando tu día">
        <section className="td-hero card"><div className="td-hello"><h1>{greeting(now)}, {firstName(profile)}</h1></div></section>
        <div className="td-kpis" aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i} className="td-kpi card"><i /><b /><i /></span>)}</div>
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className="td-empty card ob-empty">
        <div className="ob-empty-head wl-poster">
          <OwlPeek className="wl-owl" width={132} happy />
          <div>
            <h1><em>empecemos,</em> {firstName(profile)}</h1>
            <p>{profile.role === "school_admin" ? "Tu colegio está listo para empezar. Arma los cursos y asigna la primera actividad." : "Tu espacio está listo. Crea tu clase (o espera a que coordinación te la asigne) y asigna la primera actividad."}</p>
          </div>
        </div>
        <FirstSteps steps={steps} go={go} onTour={onTour} />
        <TeacherSpread api={api} profile={profile} />
      </div>
    );
  }

  const fresh = [...receipts.filter((r) => !r.seen).slice(0, 2).map((r) => ({ id: r.id, title: r.title, detail: r.detail, via: "Nuevo", receipt: r })), ...m.fresh.map((f) => ({ id: f.id, title: `${f.title} · ${f.group}`, detail: `${f.count} ${f.count === 1 ? "entrega" : "entregas"}${f.avgPct != null ? ` · ${f.avgPct} %` : ""}`, via: f.via, route: { section: "actividad", id: f.id, tab: "resultados" } }))].slice(0, 4);
  const k = m.kpis;
  const delta = (d) => (d == null ? null : `${d > 0 ? "+" : ""}${d}`);

  // «Escanear hojas»: straight to the scanner of the paper activity (a short list first when there are several).
  const paperList = (assignments ?? []).filter((a) => a.delivery === "paper" && !a.assignee_id && !readOnlyIds.includes(a.course_id))
    .sort((a, b) => String(b.due_at ?? b.created_at ?? "").localeCompare(String(a.due_at ?? a.created_at ?? "")));
  const openScan = (a) => { try { sessionStorage.setItem("condor:scan", a.id); } catch { /* private mode: the page still opens on En papel */ } setScanPick(false); go({ section: "actividad", id: a.id, tab: "papel" }); };
  const scanStart = (list) => (list.length === 1 ? openScan(list[0]) : setScanPick(true));
  const scanCourse = (id) => (courses ?? []).find((c) => c.id === id)?.name ?? "";

  return (
    <div className="td" style={{ "--ctx": tint }}>
      {scanPick && (
        <div className="cx-sheet-wrap" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) setScanPick(false); }}>
          <div className="cx-sheet td-scan" role="dialog" aria-label="Escanear hojas">
            <span className="cx-sheet-grip" aria-hidden="true" />
            <strong className="td-scan-title">¿De qué actividad son <em>las hojas?</em></strong>
            {paperList.length ? paperList.slice(0, 8).map((a) => (
              <button key={a.id} type="button" className="cx-sheet-row" onClick={() => openScan(a)}>
                <Icon name="camera" size={20} />
                <span><b>{a.title}</b><small>{[scanCourse(a.course_id), a.due_at ? `cierra ${new Date(a.due_at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}` : ""].filter(Boolean).join(" · ")}</small></span>
              </button>
            )) : (
              <>
                <p className="caption">Todavía no hay actividades en papel. Crea una, imprime las hojas de respuestas y después las escaneas aquí.</p>
                <button type="button" className="primary" onClick={() => { setScanPick(false); go({ section: "actividades", tab: "nueva", preset: "papel" }); }}><Icon name="plus" size={18} /> Crear simulacro en papel</button>
              </>
            )}
            <button type="button" className="secondary" onClick={() => setScanPick(false)}>Cancelar</button>
          </div>
        </div>
      )}
      <section className="td-hero card">
        <div className="td-hello">
          {(() => { const n = m.attention.length + groupAlerts(shownAlerts).filter((a) => a.severity >= 3).length; const extra = [k.active ? `${k.active} ${k.active === 1 ? "actividad abierta" : "actividades abiertas"}` : "", m.fresh.length ? `${m.fresh.length} con resultados nuevos` : ""].filter(Boolean).join(" · "); return (<>
            <span className="caption td-date">{cap(now.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" }))} · {contextName}<span className="td-count">{n ? <><span className="cx-script">hoy hay</span> <span className="cx-stk">{n} {n === 1 ? "cosa" : "cosas"}</span></> : <><span className="cx-script">todo</span> <span className="cx-stk">al día</span></>}</span></span>
            <h1>{greeting(now)}, {firstName(profile)}</h1>
            {extra && <p>{extra}.</p>}
          </>); })()}
        </div>
        <div className="td-actions">
          <button type="button" className="primary" onClick={() => go({ section: "actividades", tab: "nueva" })}><Icon name="plus" size={18} strokeWidth={2.8} /> Nueva actividad</button>
          <button type="button" className="secondary" onClick={() => scanStart(paperList)}><Icon name="camera" size={18} /> Escanear hojas</button>
          <button type="button" className="secondary" onClick={() => go({ section: "biblioteca", tab: "clases" })}><Icon name="play" size={18} /> Proyectar clase</button>
          <button type="button" className="secondary" onClick={() => go({ section: "actividades", tab: "vivo" })}><Icon name="bolt" size={18} /> Juego en vivo</button>
        </div>
        <OwlPeek className="td-peek" happy={!m.attention.length} />
      </section>

      <BetaNote who="teacher" />

      {steps.some((st) => !st.done && st.id !== "resultados") && (
        <section className="card ob-inline">
          <div className="section-head"><h2>Primeros pasos</h2><span className="caption">Se marcan solos a medida que avanzas</span></div>
          <FirstSteps steps={steps} go={go} onTour={onTour} />
        </section>
      )}

      <TeacherSpread api={api} profile={profile} stats={{ students: m.students, activities: assignments.length, avgPct: k.avgPct }} />

      <div className="td-kpis">
        <button type="button" className="td-kpi card" onClick={() => go({ section: "actividades", tab: "lista" })}>
          <span className="label">Entregas de la semana</span>
          <span className="td-kpi-row"><strong>{k.delivered}/{k.expected}</strong>{k.expected > 0 && <span className="td-pill ok">{Math.round((k.delivered / k.expected) * 100)} %</span>}</span>
          <span className="caption">{k.missing ? `${k.missing} ${k.missing === 1 ? "estudiante debe" : "estudiantes deben"} algo` : "Nadie debe nada"}</span>
        </button>
        <button type="button" className="td-kpi card" onClick={() => go({ section: "resultados", tab: "resumen" })}>
          <span className="label">Promedio · últimas 4 semanas</span>
          <span className="td-kpi-row"><strong>{k.avgPct == null ? "—" : `${k.avgPct} %`}</strong>{k.avgDelta != null && <span className={k.avgDelta >= 0 ? "td-pill ok" : "td-pill warn"}>{delta(k.avgDelta)}</span>}</span>
          <span className="caption">{k.avgDelta == null ? "Clave preliminar, no oficial" : "frente a las 4 semanas anteriores"}</span>
        </button>
        <button type="button" className="td-kpi card" onClick={() => go({ section: "actividades", tab: "lista" })}>
          <span className="label">Actividades abiertas</span>
          <span className="td-kpi-row"><strong>{k.active}</strong>{k.scheduled > 0 && <span className="td-pill">{k.scheduled} programadas</span>}</span>
          <span className="caption">en {courses.length} {courses.length === 1 ? "clase" : "clases"} · {m.students} estudiantes</span>
        </button>
        <button type="button" className="td-kpi card" onClick={() => (onOpenStudents ? onOpenStudents({ alert: "any" }) : go({ section: "estudiantes", tab: "lista" }))}>
          <span className="label">Necesitan apoyo</span>
          <span className="td-kpi-row"><strong>{k.followUps}</strong>{k.followUps > 0 && <span className="td-pill warn">revisar</span>}</span>
          <span className="caption">alertas fuertes o en seguimiento</span>
        </button>
      </div>

      <div className="td-grid">
        <div className="td-col">
          <AlertInbox attention={m.attention} alerts={shownAlerts} hidden={alerts.length - shownAlerts.length} contextName={contextName} go={go}
            onOpenStudent={onOpenStudent} onOpenStudents={onOpenStudents} onConvert={onConvert} onAnswer={answer}
            onFollowUp={store ? (a) => store.setFlags([a.email], { follow_up: true, follow_up_due: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), follow_up_reason: a.detail.slice(0, 300) }) : null}
            onRestore={alertStore ? () => answer([...(states ?? new Map()).entries()].filter(([, st]) => st.state !== "seen").map(([id, st]) => ({ id, sig: st.sig })), "seen") : null} />

          {week && <WeekSummary week={week} courseName={courseName} compact onOpenStudent={onOpenStudent} onOpenQueue={() => onOpenStudent("#queue")} />}

          <section className="card td-card">
            <div className="section-head"><h2>Mis clases</h2><span className="caption">Por curso y materia · promedio de sus últimas actividades</span></div>
            <div className="td-cursos">
              {m.cursos.filter((g) => g.students || g.classes.some((c) => c.last != null || c.active)).map((g) => (
                <div key={g.name} className="td-curso">
                  <div className="td-curso-head">
                    <strong>{g.name}</strong>
                    <span className="caption">{g.students} est.{g.notJoined ? ` · ${g.notJoined} sin ingresar` : ""}{g.alerts ? <> · <span className="warn">{g.alerts} con alertas</span></> : " · al día"}</span>
                  </div>
                  {g.classes.map((c) => (
                    <button key={c.id} type="button" className={c.last == null ? "td-subj idle" : "td-subj"} style={{ "--c": c.area ? areaColor(c.area) : "var(--ctx)" }} onClick={() => go({ section: "resultados", tab: "resumen", courseId: c.id })} title={c.full}>
                      <span className="td-subj-dot" aria-hidden="true" />
                      <span className="td-subj-name">{c.subject}</span>
                      {c.last == null ? (
                        <span className="caption td-subj-none">{c.active ? `${c.active} ${c.active === 1 ? "actividad abierta" : "actividades abiertas"}` : "Sin actividades aún"}</span>
                      ) : (
                        <>
                          <span className="td-spark" aria-hidden="true">
                            {c.series.map((v, i, arr) => <span key={i} style={{ height: `${Math.max(8, v)}%`, opacity: i === arr.length - 1 ? 1 : 0.4 }} />)}
                          </span>
                          <span className="caption td-subj-del">{c.deliveredPct != null ? `${c.deliveredPct} % entregó` : ""}</span>
                          <b>{c.last} %</b>
                        </>
                      )}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            {(() => {
              const idle = m.cursos.filter((g) => !g.students && g.classes.every((c) => c.last == null && !c.active));
              return idle.length ? <p className="caption td-idle">Sin estudiantes ni actividades aún: {idle.map((g) => `${g.name} (${g.classes.length} ${g.classes.length === 1 ? "materia" : "materias"})`).join(", ")}.</p> : null;
            })()}
          </section>

          <section className="card td-card">
            <div className="section-head"><h2>Dónde cuesta más</h2><span className="caption">{m.areas.length > 1 ? "Por área" : "Actividades con el promedio más bajo"}</span></div>
            {m.areas.length > 1 ? m.areas.map((a) => (
              <div key={a.name} className="td-bar">
                <span><span className="td-dot" style={{ background: areaColor(a.name) }} />{areaShort(a.name)}</span>
                <span className="td-track"><span style={{ width: `${a.pct}%`, background: areaColor(a.name) }} /></span>
                <strong>{a.pct} %</strong>
              </div>
            )) : null}
            {m.weakest.map((w) => (
              <button key={w.id} type="button" className="td-bar link-row" onClick={() => go({ section: "actividad", id: w.id, tab: "resultados" })}>
                <span>{w.title} <span className="caption">· {w.group}</span></span>
                <span className="td-track"><span style={{ width: `${w.pct}%`, background: w.pct < 50 ? "var(--flame)" : "var(--ctx)" }} /></span>
                <strong>{w.pct} %</strong>
              </button>
            ))}
            {m.areas.length <= 1 && m.weakest.length === 0 && <p className="caption">Aparece cuando haya al menos 3 entregas en una actividad.</p>}
          </section>
        </div>

        <div className="td-col side">
          <TeacherAnnouncements api={api} profile={profile} classes={courses.filter((c) => !readOnlyIds?.includes(c.id))} />
          <section className="card td-card">
            <MonthCalendar events={m.events.map((e) => ({ at: e.at, label: e.label, color: e.kind === "opens" ? "var(--text-2)" : e.area ? areaColor(e.area) : tint, onClick: () => go({ section: "actividad", id: e.id }) }))} emptyText="No hay entregas este mes." />
          </section>

          <section className="card td-card">
            <h2>Resultados nuevos</h2>
            {fresh.length === 0 && <p className="caption">Cuando tus estudiantes entreguen o escanees hojas, aparecen aquí con un enlace.</p>}
            {fresh.map((f) => (
              <button key={f.id} type="button" className="td-fresh" onClick={() => (f.receipt ? onOpenReceipt(f.receipt) : go(f.route))}>
                <span className="td-via">{f.via}</span>
                <span className="td-task-text"><strong>{f.title}</strong><span className="caption">{f.detail}</span></span>
                <Icon name="right" size={16} strokeWidth={3} />
              </button>
            ))}
          </section>

        </div>
      </div>
    </div>
  );
}
