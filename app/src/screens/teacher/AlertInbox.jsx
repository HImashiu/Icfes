import PhoneScreen, { usePhone } from "../../components/PhoneScreen.jsx";
import { useEffect, useMemo, useState } from "react";
import HomeRow from "../../components/HomeRow.jsx";
import Rows from "../../components/Rows.jsx";
import { Select } from "../../components/Controls.jsx";
import { ALERT_KIND_LABEL, LIST_FILTER, groupAlerts, isGoodNews } from "../../lib/progressAlerts.js";
import { openActivityTool } from "./ActivityTools.jsx";

const ATTN = { closing: ["clock", "#FFB547"], late: ["flag", "#FF8A7A"], opens: ["book", "#8AB4FF"], follow: ["user", "#C79BFF"], never: ["users", "#C79BFF"] };
const LEVEL_ICON = { class: "users", activity: "book", student: "user" };
const FILTERS = [["all", "Todas"], ["class", "Cursos"], ["activity", "Actividades"], ["student", "Estudiantes"], ["good", "Buenas noticias"]];
const toneOf = (a) => (isGoodNews(a) ? "#5ED3B4" : a.severity >= 4 ? "#FF8A7A" : a.severity >= 3 ? "#FFB547" : undefined);

// Hoy › Alertas y pendientes: the deadlines of today and this week (they go away by themselves) and the progress
// alerts (they stay until the teacher marks them "Listo", or postpones them, and come back if things change again).
// A row is one line; a tap opens what can be done with it: the detail (the activity, the class's list already
// filtered, the student's profile), a review class, follow-up, Listo or Posponer.
export default function AlertInbox({ attention, alerts, hidden, contextName, go, onOpenStudent, onOpenStudents, onConvert, onAnswer, onFollowUp, onRestore }) {
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(null);
  const [opened, setOpened] = useState(null); // the row with its actions in sight
  const [unfolded, setUnfolded] = useState(null); // the group shown one by one
  const counts = useMemo(() => ({
    all: alerts.length,
    class: alerts.filter((a) => a.level === "class" && !isGoodNews(a)).length,
    activity: alerts.filter((a) => a.level === "activity").length,
    student: alerts.filter((a) => a.level === "student" && !isGoodNews(a)).length,
    good: alerts.filter(isGoodNews).length,
  }), [alerts]);
  const list = alerts.filter((a) => filter === "all" || (filter === "good" ? isGoodNews(a) : a.level === filter && !isGoodNews(a)));
  const phone = usePhone();
  const rows = groupAlerts(list);
  const seenNow = rows.slice(0, 8).flatMap((r) => (r.group ? r.items : [r]));

  // What was on screen counts as seen: next time it no longer carries the "Nueva" mark.
  const seenKey = seenNow.filter((a) => a.fresh).map((a) => a.id).join("|");
  useEffect(() => {
    if (!seenKey) return undefined;
    const t = setTimeout(() => onAnswer(seenNow.filter((a) => a.fresh), "seen"), 4000);
    return () => clearTimeout(t);
  }, [seenKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (a) => {
    if (a.route?.student) return onOpenStudent(a.route.student);
    if (a.route?.filters && onOpenStudents) return onOpenStudents(a.route.filters);
    return go(a.route);
  };
  const act = async (a, fn) => { setBusy(a.id); try { await fn(); } finally { setBusy(null); } };

  const tail = (a, many) => (
    <>
      <button type="button" className="link" disabled={busy === a.id} aria-label={`Listo: ${a.title}`} title="Vuelve si algo cambia" onClick={() => act(a, () => onAnswer(many ?? [a], "done"))}>Listo</button>
      <button type="button" className="link" disabled={busy === a.id} aria-label={`Posponer una semana: ${a.title}`} onClick={() => act(a, () => onAnswer(many ?? [a], "snoozed", { days: 7 }))}>Posponer una semana</button>
    </>
  );
  const detail = (a) => (
        <div className="ai-open">
          <p>{ALERT_KIND_LABEL[a.kind] ?? a.kind}. {a.action}</p>
          <div className="ai-do">
            {a.group ? (
              <>
                {LIST_FILTER.has(a.kind) && onOpenStudents && <button type="button" className="secondary small" onClick={() => onOpenStudents({ alert: a.kind })}>Ver la lista</button>}
                <button type="button" className="link" aria-expanded={unfolded === a.id} hidden={phone} onClick={() => setUnfolded(unfolded === a.id ? null : a.id)}>{unfolded === a.id ? "Plegar" : "Uno por uno"}</button>
                {tail(a, a.items)}
              </>
            ) : (
              <>
                <button type="button" className="secondary small" onClick={() => open(a)}>{a.cta}</button>
                {a.kind === "reteach" && onConvert && a.keys?.length > 0 && (
                  <button type="button" className="secondary small" onClick={() => onConvert({ target: "clase", slug: a.slug, keys: a.keys, title: `Repaso · ${a.title.replace(/^«|» quedó.*$/g, "")}` })}>Repaso en diapositivas</button>
                )}
                {a.level === "student" && !isGoodNews(a) && onFollowUp && (
                  <button type="button" className="link" disabled={busy === a.id} onClick={() => act(a, async () => { await onFollowUp(a); await onAnswer([a], "done"); })}>A seguimiento</button>
                )}
                {tail(a)}
              </>
            )}
          </div>
          {a.group && (phone || unfolded === a.id) && (
            <Rows items={a.items} first={10} className="ai-sub">{(x) => (
              <li key={x.id}>
                <button type="button" className="link" onClick={() => open(x)}>{x.title}</button>
                <button type="button" className="link" disabled={busy === x.id} aria-label={`Listo: ${x.title}`} onClick={() => act(x, () => onAnswer([x], "done"))}>Listo</button>
              </li>
            )}</Rows>
          )}
        </div>
  );
  const now = phone ? rows.find((a) => a.id === opened) : null;
  const row = (a) => (
    <HomeRow key={a.id} icon={isGoodNews(a) ? "check" : a.group ? "users" : LEVEL_ICON[a.level]} color={toneOf(a)} title={a.title} sub={a.detail} on={opened === a.id} expanded={opened === a.id}
      end={a.fresh ? <span className="ai-new">Nueva</span> : null} onClick={() => setOpened(opened === a.id ? null : a.id)}>
      {opened === a.id && !phone && detail(a)}
    </HomeRow>
  );
  const none = attention.length + alerts.length === 0;

  return (
    <section className="ai" aria-label="Alertas y pendientes">
      {now && <PhoneScreen title={now.title} sub={now.detail} onClose={() => setOpened(null)}>{detail(now)}</PhoneScreen>}
      {none && <p className="card t-card caption">Todo al día en {contextName}. Buen momento para preparar la próxima actividad.</p>}

      {attention.length > 0 && (
        <div className="card hm-list">
          <h2>Por fecha</h2>
          <ul>
            {attention.slice(0, 8).map((a, i) => (
              <HomeRow key={`${a.kind}-${i}`} icon={ATTN[a.kind]?.[0] ?? "flag"} color={ATTN[a.kind]?.[1]} title={a.title} sub={a.detail} onClick={() => go(a.route)}>
                {(a.kind === "closing" && a.warn) || a.kind === "late" ? (
                  <button type="button" className="link ai-quick" onClick={() => { openActivityTool(a.route.id, a.kind === "late" ? "dates" : "remind"); go(a.route); }}>{a.kind === "late" ? "Reabrir" : "Recordar"}</button>
                ) : null}
              </HomeRow>
            ))}
          </ul>
        </div>
      )}

      {alerts.length > 0 && (
        <div className="card hm-list">
          <div className="hm-title">
            <h2>Progreso</h2>
            <Select className="course-filter" aria-label="Tipo de alerta" value={filter} onChange={setFilter}
              options={FILTERS.filter(([id]) => id === "all" || counts[id] > 0).map(([id, label]) => ({ value: id, label: `${label} · ${counts[id]}` }))} />
          </div>
          <Rows key={filter} items={rows}>{row}</Rows>
          {filter === "student" && counts.student > 0 && onOpenStudents && <button type="button" className="link" onClick={() => onOpenStudents({ alert: "any", sort: "attention" })}>Abrir en Estudiantes</button>}
        </div>
      )}
      {hidden > 0 && <p className="caption ai-hid">{hidden} {hidden === 1 ? "resuelta o pospuesta" : "resueltas o pospuestas"}.{onRestore && <> <button type="button" className="link" onClick={onRestore}>Mostrar de nuevo</button></>}</p>}
    </section>
  );
}
