import { useEffect, useMemo, useState } from "react";
import Icon from "../../components/Icon.jsx";
import HomeRow from "../../components/HomeRow.jsx";
import { TeacherAnnouncements } from "../../components/Announcements.jsx";
import MonthCalendar from "../../components/MonthCalendar.jsx";
import { buildRoster, weeklySummary } from "../../lib/workspace.js";
import { LIST_FILTER, groupAlerts, isGoodNews, progressAlerts, visibleAlerts } from "../../lib/progressAlerts.js";
import WeekSummary from "../../components/WeekSummary.jsx";
import AlertInbox from "./AlertInbox.jsx";
import { todayModel } from "../../lib/today.js";
import { areaColor } from "../../lib/brand.js";
import { areaShort, contextColor } from "../../lib/teaching.js";
import { FirstSteps } from "./Onboarding.jsx";
import TeacherSpread from "./TeacherSpread.jsx";

const ATTN = { closing: ["clock", "#FFB547"], late: ["flag", "#FF8A7A"], opens: ["book", "#8AB4FF"], follow: ["user", "#C79BFF"], never: ["users", "#C79BFF"] };
const LEVEL = { class: "users", activity: "book", student: "user" };
const firstName = (p) => String(p.full_name || p.email || "").split(/[\s@]/)[0];

// Hoy: the teacher's home. One screen with what needs attention and four numbers; the week, each class, the calendar
// and the rest are one tap away, each on its own screen (`tab`).
// What Hoy last loaded for this api: coming back to Hoy shows it at once and refreshes quietly (no «Preparando tu día…» every time).
const dayCache = new WeakMap();

export default function Today({ tab = null, api, profile, courses, readOnlyIds = [], assignments, trialSpace = false, ws, store, alertStore, receipts, subject, contextName, go, onOpenStudent, onOpenStudents, onOpenReceipt, onReinforce, onConvert, steps = [], onTour, loaded = true }) {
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
      <div className="td td-home td-wait" data-boot-hold="soft" role="status" aria-label="Cargando tu día">
        <section className="card hm-list" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} className="td-ghost" />)}</section>
        <section className="td-nums" aria-hidden="true" />
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className="td-empty card t-card">
        <h2>Empecemos, {firstName(profile)}</h2>
        <p className="caption">{profile.role === "school_admin" ? "Tu colegio está listo para empezar. Arma los cursos y asigna la primera actividad." : "Tu espacio está listo. Crea tu clase (o espera a que coordinación te la asigne) y asigna la primera actividad."}</p>
        <FirstSteps steps={steps} go={go} onTour={onTour} />
      </div>
    );
  }

  const fresh = [...receipts.filter((r) => !r.seen).slice(0, 4).map((r) => ({ id: r.id, title: r.title, detail: r.detail, via: "Nuevo", receipt: r })), ...m.fresh.map((f) => ({ id: f.id, title: `${f.title} · ${f.group}`, detail: `${f.count} ${f.count === 1 ? "entrega" : "entregas"}${f.avgPct != null ? ` · ${f.avgPct} %` : ""}`, via: f.via, route: { section: "actividad", id: f.id, tab: "resultados" } }))].slice(0, 8);
  const k = m.kpis;
  // «Escanear hojas»: straight to the scanner of the paper activity (a short list first when there are several).
  const paperList = (assignments ?? []).filter((a) => a.delivery === "paper" && !a.assignee_id && !readOnlyIds.includes(a.course_id))
    .sort((a, b) => String(b.due_at ?? b.created_at ?? "").localeCompare(String(a.due_at ?? a.created_at ?? "")));
  const openScan = (a) => { try { sessionStorage.setItem("condor:scan", a.id); } catch { /* private mode: the page still opens on En papel */ } setScanPick(false); go({ section: "actividad", id: a.id, tab: "papel" }); };
  const scanStart = (list) => (list.length === 1 ? openScan(list[0]) : setScanPick(true));
  const scanCourse = (id) => (courses ?? []).find((c) => c.id === id)?.name ?? "";

  const open = (a) => {
    if (a.group) return LIST_FILTER.has(a.kind) && onOpenStudents ? onOpenStudents({ alert: a.kind }) : go({ section: "hoy", tab: "alertas" });
    if (a.route?.student) return onOpenStudent(a.route.student);
    if (a.route?.filters && onOpenStudents) return onOpenStudents(a.route.filters);
    return go(a.route);
  };
  // What needs the teacher, in one list: today's deadlines first, then the progress alerts from strong to mild.
  const grouped = groupAlerts(shownAlerts);
  const todo = [
    ...m.attention.map((a, i) => ({ id: `t${i}`, icon: ATTN[a.kind]?.[0] ?? "flag", color: ATTN[a.kind]?.[1], title: a.title, sub: a.detail, onClick: () => go(a.route) })),
    ...grouped.filter((a) => !isGoodNews(a)).map((a) => ({ id: a.id, icon: a.group ? "users" : LEVEL[a.level], color: a.severity >= 4 ? "#FF8A7A" : a.severity >= 3 ? "#FFB547" : undefined, title: a.title, sub: a.detail, onClick: () => open(a) })),
  ];
  const good = grouped.filter(isGoodNews).length;
  const setup = steps.some((st) => !st.done && st.id !== "resultados");
  const to = (t) => () => go({ section: "hoy", tab: t });
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const weakest = [...m.areas].sort((a, b) => a.pct - b.pct)[0];
  const ahead = m.events.filter((e) => Date.parse(e.at) >= Date.now()).length;
  const nums = [
    { id: "entregas", value: `${k.delivered}/${k.expected}`, label: "entregas esta semana", sub: k.missing ? `${count(k.missing, "estudiante debe", "estudiantes deben")} algo` : "Nadie debe nada", onClick: to("semana") },
    { id: "promedio", value: k.avgPct == null ? "—" : `${k.avgPct} %`, label: "promedio del mes", sub: k.avgDelta == null ? "Últimas 4 semanas" : k.avgDelta === 0 ? "Igual que el mes anterior" : `${k.avgDelta > 0 ? "Subió" : "Bajó"} ${Math.abs(k.avgDelta)} desde el mes anterior`, onClick: () => go({ section: "resultados", tab: "resumen" }) },
    { id: "abiertas", value: k.active, label: k.active === 1 ? "actividad abierta" : "actividades abiertas", sub: k.scheduled ? count(k.scheduled, "programada", "programadas") : `En ${count(courses.length, "clase", "clases")}`, onClick: () => go({ section: "actividades", tab: "lista" }) },
    { id: "apoyo", value: k.followUps, label: k.followUps === 1 ? "necesita apoyo" : "necesitan apoyo", sub: `De ${count(m.students, "estudiante", "estudiantes")}`, onClick: () => (onOpenStudents ? onOpenStudents({ alert: "any" }) : go({ section: "estudiantes", tab: "lista" })) },
  ];

  return (
    <div className={tab ? "td" : "td td-home"} style={{ "--ctx": tint }}>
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
      {!tab && (
        <>
          <section className="card hm-list td-todo">
            {setup ? <><h2>Primeros pasos</h2><FirstSteps steps={steps} go={go} onTour={onTour} /></> : (
              <>
                <div className="hm-title"><h2>Para atender</h2>{todo.length + good > 0 && <button type="button" className="link" onClick={to("alertas")}>Ver todo ({todo.length + good})</button>}</div>
                {todo.length ? <ul>{todo.slice(0, 4).map(({ id, ...row }) => <HomeRow key={id} {...row} />)}</ul>
                  : <p className="caption">Todo al día en {contextName}. Buen momento para preparar la próxima actividad.</p>}
              </>
            )}
          </section>
          <section className="td-nums" aria-label="Tus números">
            {nums.map((n) => <button key={n.id} type="button" onClick={n.onClick}><b>{n.value}</b><span>{n.label}</span><small>{n.sub}</small></button>)}
          </section>
          <section className="card hm-list td-more">
            <ul>
              <HomeRow icon="camera" color="#C8F04A" title="Escanear hojas" sub={paperList.length ? "Califica con la cámara del celular" : "Primero crea un simulacro en papel"} onClick={() => scanStart(paperList)} />
              <HomeRow icon="school" color="#8AB4FF" title="Mis clases" sub={`${count(courses.length, "clase", "clases")} · ${count(m.students, "estudiante", "estudiantes")}`} onClick={to("clases")} />
              <HomeRow icon="chart" color="#FF8A7A" title="Dónde cuesta más" sub={weakest ? `${areaShort(weakest.name)}, con ${weakest.pct} %` : "Aparece con las primeras entregas"} onClick={to("cuesta")} />
              <HomeRow icon="clock" color="#FFB547" title="Calendario" sub={ahead ? `${count(ahead, "fecha", "fechas")} por venir` : "Nada programado"} onClick={to("calendario")} />
              <HomeRow icon="check" color="#5ED3B4" title="Resultados nuevos" sub={fresh.length ? `${count(fresh.length, "actividad", "actividades")} con entregas` : "Nada nuevo por ahora"} onClick={to("nuevos")} />
              <HomeRow icon="chat" color="#C79BFF" title="Anuncios" sub="Avísale algo a una clase" onClick={to("anuncios")} />
              {trialSpace && <HomeRow icon="users" color="#FF8FBF" title="Trae a tus colegas" sub="Invita a los docentes de tu colegio" onClick={to("colegas")} />}
            </ul>
          </section>
        </>
      )}

      {tab === "alertas" && (
          <AlertInbox attention={m.attention} alerts={shownAlerts} hidden={alerts.length - shownAlerts.length} contextName={contextName} go={go}
            onOpenStudent={onOpenStudent} onOpenStudents={onOpenStudents} onConvert={onConvert} onAnswer={answer}
            onFollowUp={store ? (a) => store.setFlags([a.email], { follow_up: true, follow_up_due: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), follow_up_reason: a.detail.slice(0, 300) }) : null}
            onRestore={alertStore ? () => answer([...(states ?? new Map()).entries()].filter(([, st]) => st.state !== "seen").map(([id, st]) => ({ id, sig: st.sig })), "seen") : null} />
      )}
      {tab === "semana" && week && <WeekSummary week={week} courseName={courseName} onOpenStudents={onOpenStudents} onOpenActivity={(id) => go({ section: "actividad", id, tab: "resultados" })} onOpenQueue={() => onOpenStudent("#queue")} />}
      {tab === "clases" && (
          <section className="card td-card">
            <p className="caption">Por curso y materia. El número es el promedio de sus últimas actividades.</p>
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
      )}
      {tab === "cuesta" && (
          <section className="card td-card">
            {m.areas.length > 1 && <h2>Por área</h2>}
            {m.areas.length > 1 ? m.areas.map((a) => (
              <div key={a.name} className="td-bar">
                <span><span className="td-dot" style={{ background: areaColor(a.name) }} />{areaShort(a.name)}</span>
                <span className="td-track"><span style={{ width: `${a.pct}%`, background: areaColor(a.name) }} /></span>
                <strong>{a.pct} %</strong>
              </div>
            )) : null}
            {m.weakest.length > 0 && <h2>Actividades con el promedio más bajo</h2>}
            {m.weakest.map((w) => (
              <button key={w.id} type="button" className="td-bar link-row" onClick={() => go({ section: "actividad", id: w.id, tab: "resultados" })}>
                <span>{w.title} <span className="caption">· {w.group}</span></span>
                <span className="td-track"><span style={{ width: `${w.pct}%`, background: w.pct < 50 ? "var(--flame)" : "var(--ctx)" }} /></span>
                <strong>{w.pct} %</strong>
              </button>
            ))}
            {m.areas.length <= 1 && m.weakest.length === 0 && <p className="caption">Aparece cuando haya al menos 3 entregas en una actividad.</p>}
          </section>
      )}
      {tab === "anuncios" && <TeacherAnnouncements api={api} profile={profile} classes={courses.filter((c) => !readOnlyIds?.includes(c.id))} />}
      {tab === "calendario" && (
        <section className="card td-card td-cal">
          <MonthCalendar upcoming={8} events={m.events.map((e) => ({ at: e.at, label: e.label, color: e.kind === "opens" ? "var(--text-2)" : e.area ? areaColor(e.area) : tint, onClick: () => go({ section: "actividad", id: e.id }) }))} emptyText="No hay entregas este mes." />
        </section>
      )}
      {tab === "nuevos" && (
          <section className="card td-card">
            {fresh.length === 0 && <p className="caption">Cuando tus estudiantes entreguen o escanees hojas, aparecen aquí con un enlace.</p>}
            {fresh.map((f) => (
              <button key={f.id} type="button" className="td-fresh" onClick={() => (f.receipt ? onOpenReceipt(f.receipt) : go(f.route))}>
                <span className="td-via">{f.via}</span>
                <span className="td-task-text"><strong>{f.title}</strong><span className="caption">{f.detail}</span></span>
                <Icon name="right" size={16} strokeWidth={3} />
              </button>
            ))}
          </section>
      )}
      {tab === "colegas" && <TeacherSpread api={api} profile={profile} stats={{ students: m.students, activities: assignments.length, avgPct: k.avgPct }} />}
    </div>
  );
}
