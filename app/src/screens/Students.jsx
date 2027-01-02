import { Step } from "../components/PhoneScreen.jsx";
import Empty from "../components/Empty.jsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DateField, Select, confirmDialog } from "../components/Controls.jsx";
import HomeRow from "../components/HomeRow.jsx";
import Icon from "../components/Icon.jsx";
import Rows from "../components/Rows.jsx";
import { PosterTabs } from "../components/ScreenHead.jsx";
import { areaColor } from "../lib/brand.js";
import { fmtDuration } from "../lib/studentRun.js";
import { activityCsv } from "../lib/activityReport.js";
import {
  ALERT_KINDS, EMPTY_FILTERS, SORTS, activeFilterCount, addDaysIso, alertLabel, applyFilters, buildRoster, followUpQueue,
  isoDay, rosterCsv, viewFilters, weeklyActivity,
} from "../lib/workspace.js";
import { SWATCHES } from "../lib/workspaceStore.js";
import { bulkActions, profilePanels, scoring, sorted } from "../lib/workspaceSlots.js";
import { Bars } from "./Dashboard.jsx";
import Loading from "../components/Loading.jsx";

const STATE_LABEL = { active: "Abierta", scheduled: "Programada", closed: "Cerrada", draft: "Borrador" };
const AREAS = ["Lectura Crítica", "Matemáticas", "Sociales y Ciudadanas", "Ciencias Naturales", "Inglés"];
const shortDate = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("es-CO", { day: "numeric", month: "short" }) : "—");
const initials = (name) => String(name).split(/\s+/).filter((w) => w && !w.includes("@")).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || String(name)[0]?.toUpperCase() || "?";

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

export function StatusChip({ status }) {
  if (!status) return <span className="caption">—</span>;
  return <span className="ws-status" style={{ "--st": status.color }}><span className="dot" style={{ background: status.color }} />{status.label}</span>;
}

// The colour of a student's tile: what their strongest alert says, never their score against the others.
const toneOf = (e) => (e.severity >= 4 ? "#FF8A7A" : e.severity >= 3 ? "#FFB547" : e.alerts.some((a) => a.kind === "up") ? "#5ED3B4" : undefined);
const byScope = (e, courseName) => courseSummary(e.courseIds, courseName);

// Estudiantes: the workspace for large classes. One line per student, with a search, one «which ones» and the rest of
// the filters behind a button; statuses, groups, the follow-up queue and each profile have their own address (`tab`).
export default function Students({ tab, id, go, api, profile, courses, assignments, guard, setNotice, ws, store, focus, onFocusDone, onOpenAssignment, onReinforce }) {
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [panel, setPanel] = useState(false); // every filter, in one card
  const [picking, setPicking] = useState(false); // «Elegir varios»: a tap marks the student instead of opening them
  const [selected, setSelected] = useState(() => new Set());
  const [naming, setNaming] = useState(null);

  const load = useCallback(() => guard(async () => {
    const [members, attempts] = await Promise.all([api.allMembers(), api.reportAttempts()]);
    setData({ members, attempts });
  }), [api, guard]);
  useEffect(() => { load(); }, [load]);

  const courseName = useCallback((id) => courses.find((c) => c.id === id)?.name ?? "", [courses]);
  const groupById = useMemo(() => new Map((ws?.groups ?? []).map((g) => [g.id, g])), [ws]);
  const groupName = useCallback((id) => groupById.get(id)?.name ?? "", [groupById]);
  const ctx = useMemo(() => ({ courseName, groupName }), [courseName, groupName]);

  const roster = useMemo(() => {
    if (!data) return [];
    const ids = new Set(courses.map((c) => c.id));
    return buildRoster({ members: data.members.filter((m) => ids.has(m.course_id)), assignments: assignments.filter((a) => ids.has(a.course_id)), attempts: data.attempts, ws: ws ?? {} });
  }, [data, courses, assignments, ws]);
  const shown = useMemo(() => applyFilters(roster, filters, ctx), [roster, filters, ctx]);
  const scope = useMemo(() => (filters.course ? roster.filter((e) => e.courseIds.includes(filters.course)) : roster), [roster, filters.course]);

  // From Hoy: the list already filtered ({ filters: { course, work… } }).
  useEffect(() => {
    if (!focus || !data) return;
    if (typeof focus === "object") setFilters({ ...EMPTY_FILTERS, ...focus.filters });
    onFocusDone?.();
  }, [focus, data, onFocusDone]);
  const open = tab === "ver" ? roster.find((e) => e.key === String(data?.members.find((m) => m.id === id)?.email ?? "").toLowerCase()) ?? null : null;
  const openKey = (key) => { const m = data.members.find((x) => String(x.email).toLowerCase() === key && x.role === "student"); if (m) go({ section: "estudiantes", tab: "ver", id: m.id }); };
  const toList = (patch) => { setF(patch); go({ section: "estudiantes", tab: "lista" }); };

  const setF = (patch) => { setFilters((f) => ({ ...f, ...patch })); };
  const toggle = (key) => setSelected((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const picked = roster.filter((e) => selected.has(e.key));
  const allShownPicked = shown.length > 0 && shown.every((e) => selected.has(e.key));
  const selectShown = () => setSelected((s) => { const n = new Set(s); for (const e of shown) if (allShownPicked) n.delete(e.key); else n.add(e.key); return n; });
  const say = (text) => setNotice?.(text);
  const persist = (fn) => guard(fn);

  const flagged = (emails, patch, text) => persist(async () => { await store.setFlags(emails, patch); say(text); });
  const followUp = (list, { reason = "", due = addDaysIso(isoDay(), 7) } = {}) =>
    flagged(list.map((e) => e.email), { follow_up: true, follow_up_due: due, follow_up_reason: reason || null }, list.length === 1 ? `${list[0].name} quedó en seguimiento.` : `${list.length} estudiantes en seguimiento.`);
  const closeFollowUp = (e) => persist(async () => {
    await store.setFlags([e.email], { follow_up: false, follow_up_due: null, follow_up_reason: null });
    await store.addNote(e.email, `Seguimiento cerrado${e.followUp?.reason ? `: ${e.followUp.reason}` : "."}`);
    say(`Seguimiento de ${e.name} cerrado.`);
  });

  if (!data || !ws) return <Loading label="Cargando estudiantes…" />;

  if (tab === "ver" && !open) return <p className="caption">Este estudiante ya no está en tus clases.</p>;
  if (open) {
    const nav = shown.some((e) => e.key === open.key) ? shown : roster;
    const i = nav.findIndex((e) => e.key === open.key);
    return (
      <StudentProfile
        key={open.key} api={api} userId={profile?.id} student={open} ws={ws} store={store} guard={guard} say={say} courses={courses} assignments={assignments}
        courseName={courseName} groupById={groupById} position={{ i, n: nav.length }}
        onPrev={i > 0 ? () => openKey(nav[i - 1].key) : null}
        onNext={i < nav.length - 1 ? () => openKey(nav[i + 1].key) : null}
        onFollowUp={followUp} onCloseFollowUp={closeFollowUp} onOpenAssignment={onOpenAssignment} onReinforce={onReinforce}
      />
    );
  }

  const queue = followUpQueue(roster);
  const counts = {
    attention: scope.filter((e) => e.severity > 0).length,
    follow: scope.filter((e) => e.followUp).length,
    never: scope.filter((e) => !e.joined).length,
    late: scope.filter((e) => e.late > 0).length,
    up: scope.filter((e) => e.alerts.some((a) => a.kind === "up")).length,
  };
  const quick = [
    ["Todos los estudiantes", { alert: "", followUp: "", joined: "", work: "" }, scope.length, !filters.alert && !filters.followUp && !filters.joined && !filters.work],
    ["Necesitan atención", { alert: "any", followUp: "", joined: "", work: "" }, counts.attention, filters.alert === "any"],
    ["En seguimiento", { followUp: "yes", alert: "", joined: "", work: "" }, counts.follow, filters.followUp === "yes"],
    ["Tareas sin entregar", { work: "late", alert: "", followUp: "", joined: "" }, counts.late, filters.work === "late"],
    ["Sin ingresar", { joined: "no", alert: "", followUp: "", work: "" }, counts.never, filters.joined === "no"],
    ["Mejoraron", { alert: "up", followUp: "", joined: "", work: "" }, counts.up, filters.alert === "up"],
  ];
  const views = ws.views ?? [];
  const sameView = (v) => JSON.stringify(viewFilters(v.filters)) === JSON.stringify(viewFilters(filters));

  const which = quick.findIndex(([, , , on]) => on);
  const used = activeFilterCount(filters);
  const sub = (e) => [byScope(e, courseName), e.followUp ? `seguimiento${e.followUp.due ? ` ${shortDate(e.followUp.due)}` : ""}` : null,
    !e.joined ? "sin ingresar" : e.alerts.length ? alertLabel(e.alerts[0].kind).toLowerCase() : null, e.status?.label].filter(Boolean).join(" · ");

  return (
    <>
      {tab === "lista" && (
        <section className="al st-list">
          {ws.mode === "local" && <p className="notice">Estados, grupos, notas, seguimiento y vistas se guardan por ahora solo en este navegador. Al correr la migración 0014 en Supabase quedan en la cuenta y los ven los demás docentes del estudiante.</p>}
          <div className="lb st-bar">
            <label className="ws-search">
              <Icon name="search" size={18} />
              <input type="search" aria-label="Buscar estudiante" placeholder="Buscar un estudiante" value={filters.q} onChange={(e) => setF({ q: e.target.value })} />
            </label>
            <Select aria-label="Cuáles ver" value={which < 0 ? "" : String(which)} placeholder="Con filtros" onChange={(v) => setF(quick[Number(v)][1])} options={quick.map(([label, , n], i) => ({ value: String(i), label: `${label} · ${n}` }))} />
            <button type="button" className={used ? "secondary fl-btn on" : "secondary fl-btn"} aria-expanded={panel} onClick={() => setPanel(!panel)}><Icon name="filter" size={17} />Filtros{used ? <b>{used}</b> : null}</button>
          </div>

          {panel && (
            <Step title="Filtros" onClose={() => setPanel(false)}>
            <div className="card t-card st-panel">
              <div className="st-fields">
              <label className="field"><span className="label">Clase</span>
              <Select value={filters.course} onChange={(v) => setF({ course: v })}>
                <option value="">Todas</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              </label>
              <label className="field"><span className="label">Grupo</span>
              <Select value={filters.group} onChange={(v) => setF({ group: v })}>
                <option value="">Todos</option>
                {ws.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select>
              </label>
              <label className="field"><span className="label">Estado</span>
              <Select value={filters.status} onChange={(v) => setF({ status: v })}>
                <option value="">Cualquiera</option>
                <option value="none">Sin estado</option>
                {ws.statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </Select>
              </label>
              <label className="field"><span className="label">Alertas</span>
              <Select value={filters.alert} onChange={(v) => setF({ alert: v })}>
                <option value="">Con o sin</option>
                <option value="any">Con alguna alerta</option>
                <option value="none">Sin alertas</option>
                {ALERT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </Select>
              </label>
                <label className="field"><span className="label">Seguimiento</span>
                  <Select value={filters.followUp} onChange={(v) => setF({ followUp: v })}><option value="">Todos</option><option value="yes">En seguimiento</option><option value="due">Seguimiento vencido o de hoy</option><option value="no">Sin seguimiento</option></Select></label>
                <label className="field"><span className="label">Trabajo</span>
                  <Select value={filters.work} onChange={(v) => setF({ work: v })}><option value="">Todos</option><option value="late">Con tareas sin entregar</option><option value="pending">Con tareas abiertas</option><option value="none">No ha entregado nada</option><option value="quiet7">Sin entregar hace 7 días o más</option><option value="exits">Con salidas en exámenes</option></Select></label>
                <label className="field"><span className="label">Ingreso</span>
                  <Select value={filters.joined} onChange={(v) => setF({ joined: v })}><option value="">Todos</option><option value="yes">Ya ingresó</option><option value="no">Aún no ingresa</option></Select></label>
                <label className="field"><span className="label">Área más baja</span>
                  <Select value={filters.weakArea} onChange={(v) => setF({ weakArea: v })}><option value="">Cualquiera</option>{AREAS.map((a) => <option key={a}>{a}</option>)}</Select></label>
                <label className="field ws-range"><span className="label">Promedio entre</span>
                  <span className="b-auto">
                    <input inputMode="numeric" aria-label="Promedio mínimo" placeholder="0" value={filters.minAvg} onChange={(e) => setF({ minAvg: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
                    y
                    <input inputMode="numeric" aria-label="Promedio máximo" placeholder="100" value={filters.maxAvg} onChange={(e) => setF({ maxAvg: e.target.value.replace(/\D/g, "").slice(0, 3) })} /> %
                  </span></label>
                <label className="field"><span className="label">Orden</span>
                  <Select value={filters.sort} onChange={(v) => setF({ sort: v })}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></label>
              </div>
              <div className="ws-views">
                <span className="label">Guardadas</span>
              {views.map((v) => (
                <span key={v.id} className={sameView(v) ? "chip on ws-view" : "chip ws-view"}>
                  <button type="button" className="ws-view-name" onClick={() => setF(viewFilters(v.filters))}>{v.name}</button>
                  <button type="button" className="ws-x" aria-label={`Borrar la vista ${v.name}`} onClick={async () => { if (await confirmDialog(`¿Borrar la vista «${v.name}»?`, { confirmLabel: "Borrar", danger: true })) persist(() => store.deleteView(v.id)); }}><Icon name="x" size={14} /></button>
                </span>
              ))}
              {naming === null ? (
                <button type="button" className="chip ws-add" disabled={activeFilterCount(filters) === 0 && !filters.q} onClick={() => setNaming("")}><Icon name="plus" size={14} /> Guardar vista</button>
              ) : (
                <form className="b-auto" onSubmit={(e) => { e.preventDefault(); if (!naming.trim()) return; persist(async () => { await store.saveView(naming, viewFilters(filters)); setNaming(null); say(`Vista «${naming.trim()}» guardada.`); }); }}>
                  <input autoFocus aria-label="Nombre de la vista" placeholder="Ej.: 11-A sin entregar" value={naming} maxLength={60} onChange={(e) => setNaming(e.target.value)} />
                  <button type="submit" className="secondary" disabled={!naming.trim()}>Guardar</button>
                  <button type="button" className="link" onClick={() => setNaming(null)}>Cancelar</button>
                </form>
              )}
              </div>
              <div className="st-more">
                {(used > 0 || filters.q) && <button type="button" className="link" onClick={() => setF({ ...EMPTY_FILTERS, sort: filters.sort })}>Quitar los filtros</button>}
                <button type="button" className="link" onClick={() => go({ section: "estudiantes", tab: "grupos" })}>Editar los grupos</button>
                <button type="button" className="link" onClick={() => go({ section: "estudiantes", tab: "estados" })}>Editar los estados</button>
              </div>
            </div>
            </Step>
          )}

          <div className="st-count">
            <span className="caption">{shown.length === roster.length ? `${shown.length} ${shown.length === 1 ? "estudiante" : "estudiantes"}` : `${shown.length} de ${roster.length} estudiantes`}</span>
            <span className="st-acts">
              {picking && <button type="button" className="link" onClick={selectShown}>{allShownPicked ? "Ninguno" : `Elegir los ${shown.length}`}</button>}
              <button type="button" className="link" aria-pressed={picking} disabled={!shown.length} onClick={() => { if (picking) setSelected(new Set()); setPicking(!picking); }}>{picking ? "Terminar" : "Elegir varios"}</button>
              <button type="button" className="link" disabled={shown.length === 0} onClick={() => download("Estudiantes.csv", rosterCsv(shown, ctx))}>Exportar</button>
            </span>
          </div>

          {picked.length > 0 && (
            <BulkBar picked={picked} ws={ws} store={store} api={api} persist={persist} say={say} courses={courses}
              onFollowUp={() => followUp(picked)}
              onUnfollow={() => flagged(picked.map((e) => e.email), { follow_up: false, follow_up_due: null, follow_up_reason: null }, `${picked.length} fuera de seguimiento.`)}
              onExport={() => download("Actividad seleccionados.csv", activityCsv(picked.map((e) => ({ ...e, courseId: e.courseIds[0] })), courseName))}
              onClear={() => { setSelected(new Set()); setPicking(false); }} />
          )}

          <div className="card hm-list al-list">
            {shown.length === 0 && <p className="caption">{roster.length === 0 ? "Aún no hay estudiantes. Agrégalos en «Listas de clase»." : "Nadie coincide con la búsqueda y los filtros."}</p>}
            <Rows key={JSON.stringify(filters)} items={shown} first={12} step={24}>{(e) => (
              <HomeRow key={e.key} tile={picking && selected.has(e.key) ? <Icon name="check" size={20} strokeWidth={3} /> : initials(e.name)} color={picking && selected.has(e.key) ? "#C8F04A" : toneOf(e)}
                title={e.name} sub={sub(e)} on={selected.has(e.key)} pressed={picking ? selected.has(e.key) : undefined}
                end={<><b className={e.avgPct != null && e.avgPct < 50 ? "low" : ""}>{e.avgPct == null ? "—" : scoring.format(e.avgPct)}</b><small aria-label={`${e.done} de ${e.assigned} entregas`}>{e.done}/{e.assigned}</small></>}
                onClick={() => (picking ? toggle(e.key) : openKey(e.key))} />
            )}</Rows>
          </div>
        </section>
      )}

      {tab === "seguimiento" && <FollowUpQueue queue={queue} onOpen={openKey} onFollowUp={followUp} onClose={closeFollowUp} store={store} persist={persist} say={say} courseName={courseName} />}
      {tab === "grupos" && <Groups ws={ws} store={store} roster={roster} courses={courses} persist={persist} say={say} onShow={(g) => toList({ ...EMPTY_FILTERS, group: g })} />}
      {tab === "estados" && <Statuses ws={ws} store={store} roster={roster} persist={persist} say={say} onShow={(st) => toList({ ...EMPTY_FILTERS, status: st })} />}
    </>
  );
}

function BulkBar({ picked, ws, store, api, persist, say, courses, onFollowUp, onUnfollow, onExport, onClear }) {
  const emails = picked.map((e) => e.email);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(emails.join(", ")); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { say("No se pudieron copiar los correos en este navegador."); }
  };
  const sharedGroups = ws.groups.filter((g) => picked.some((e) => e.groups.includes(g.id)));
  return (
    <div className="ws-bulk" role="region" aria-label="Acciones para los seleccionados">
      <strong>{picked.length} {picked.length === 1 ? "seleccionado" : "seleccionados"}</strong>
      <Select aria-label="Poner estado" placeholder="Poner estado…" value="" onChange={(v) => persist(async () => { await store.setFlags(emails, { status_id: v === "none" ? null : v }); say(v === "none" ? `Estado quitado a ${picked.length}.` : `Estado «${ws.statuses.find((s) => s.id === v)?.label}» para ${picked.length}.`); })}>
        {ws.statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        <option value="none">Quitar estado</option>
      </Select>
      <Select aria-label="Agregar a grupo" placeholder="Agregar a grupo…" value="" onChange={(v) => persist(async () => { await store.addToGroup(v, emails); say(`${picked.length} en el grupo «${ws.groups.find((g) => g.id === v)?.name}».`); })}>
        {ws.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </Select>
      {sharedGroups.length > 0 && (
        <Select aria-label="Quitar de grupo" placeholder="Quitar de grupo…" value="" onChange={(v) => persist(async () => { await store.removeFromGroup(v, emails); say(`Quitados del grupo «${ws.groups.find((g) => g.id === v)?.name}».`); })}>
          {sharedGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </Select>
      )}
      <button type="button" className="secondary" onClick={onFollowUp}><Icon name="flag" size={16} /> Seguimiento</button>
      {picked.some((e) => e.followUp) && <button type="button" className="link" onClick={onUnfollow}>Quitar seguimiento</button>}
      <button type="button" className="link" onClick={copy}>{copied ? "¡Copiados!" : "Copiar correos"}</button>
      <button type="button" className="link" onClick={onExport}>Exportar actividad</button>
      {sorted(bulkActions).map((a) => <button key={a.id} type="button" className="link" onClick={() => persist(() => a.run({ students: picked, api, store, setNotice: say, courses }))}>{a.label}</button>)}
      <button type="button" className="link" onClick={onClear}>Deseleccionar</button>
    </div>
  );
}

function FollowUpQueue({ queue, onOpen, onFollowUp, onClose, store, persist, say, courseName }) {
  const [view, setView] = useState("queue");
  const later = (e, days) => persist(async () => { await store.setFlags([e.email], { follow_up_due: addDaysIso(isoDay(), days) }); say(`Seguimiento de ${e.name} movido al ${shortDate(addDaysIso(isoDay(), days))}.`); });
  const due = (e) => (e.followUp.due ? (e.overdue ? `vencido ${shortDate(e.followUp.due)}` : e.dueToday ? "hoy" : shortDate(e.followUp.due)) : "sin fecha");
  return (
    <section className="al">
      <div className="lb">
        <div className="segmented small" role="tablist" aria-label="Seguimiento">
          {[["queue", "En la cola", queue.queue.length], ["suggested", "Sugeridos", queue.suggested.length]].map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? "seg active" : "seg"} onClick={() => setView(k)}>{label} <span className="seg-n">{n}</span></button>
          ))}
        </div>
      </div>
      {view === "queue" ? (
        <div className="card hm-list al-list" aria-label="Cola de seguimiento" role="region">
          {queue.queue.length === 0 && <Empty small pose="happy" title="Nadie en seguimiento">Marca estudiantes desde la lista, su perfil o los sugeridos.</Empty>}
          <Rows items={queue.queue} first={10}>{(e) => (
            <HomeRow key={e.key} tile={initials(e.name)} color={e.overdue ? "#FF8A7A" : e.dueToday ? "#FFB547" : undefined} title={e.name} hot={e.overdue} sub={`${due(e)} · ${e.followUp.reason || e.alerts[0]?.reason || byScope(e, courseName)}`} onClick={() => onOpen(e.key)}>
              <span className="st-do">
                <button type="button" className="link" onClick={() => onClose(e)}>Hecho</button>
                <button type="button" className="link" onClick={() => later(e, 7)}>Dejar para otra semana</button>
              </span>
            </HomeRow>
          )}</Rows>
        </div>
      ) : (
        <div className="card hm-list al-list" aria-label="Sugeridos por las alertas" role="region">
          {queue.suggested.length === 0 && <Empty small pose="happy" title="Ninguna alerta">Nadie ha bajado ni lleva tiempo sin entregar.</Empty>}
          <Rows items={queue.suggested} first={10}>{(e) => (
            <HomeRow key={e.key} tile={initials(e.name)} color={toneOf(e)} title={e.name} sub={e.alerts[0]?.reason} onClick={() => onOpen(e.key)}>
              <span className="st-do"><button type="button" className="link" onClick={() => onFollowUp([e], { reason: e.alerts[0]?.reason ?? "" })}>A la cola</button></span>
            </HomeRow>
          )}</Rows>
        </div>
      )}
    </section>
  );
}

function Swatches({ value, onChange }) {
  return (
    <span className="ws-swatches" role="radiogroup" aria-label="Color">
      {SWATCHES.map((c) => <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={`Color ${c}`} className={value === c ? "ws-swatch on" : "ws-swatch"} style={{ background: c }} onClick={() => onChange(c)} />)}
    </span>
  );
}

function Groups({ ws, store, roster, courses, persist, say, onShow }) {
  const [draft, setDraft] = useState(null); // the group being made or changed
  const count = (id) => roster.filter((e) => e.groups.includes(id)).length;
  const save = (ev) => {
    ev.preventDefault();
    if (!draft.name.trim()) return;
    persist(async () => { await store.saveGroup(draft); if (!draft.id) say(`Grupo «${draft.name.trim()}» creado. Agrega estudiantes desde la lista con «Elegir varios».`); setDraft(null); });
  };
  if (draft) {
    return (
      <Step title={draft.id ? "Cambiar el grupo" : "Nuevo grupo"} onClose={() => setDraft(null)}>
      <form className="card t-card assign-form st-form" onSubmit={save}>
        <h2>{draft.id ? "Cambiar el grupo" : "Nuevo grupo"}</h2>
        <label className="field"><span className="label">Nombre</span><input autoFocus value={draft.name} maxLength={60} placeholder="Ej.: Refuerzo de lectura" onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        <label className="field"><span className="label">Clase (opcional)</span>
          <Select value={draft.course_id ?? ""} onChange={(v) => setDraft({ ...draft, course_id: v })}><option value="">Cualquiera</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></label>
        <div className="field"><span className="label">Color</span><Swatches value={draft.color} onChange={(color) => setDraft({ ...draft, color })} /></div>
        <div className="report-actions"><button type="submit" className="primary" disabled={!draft.name.trim()}>{draft.id ? "Guardar" : "Crear grupo"}</button><button type="button" className="link" onClick={() => setDraft(null)}>Cancelar</button></div>
      </form>
      </Step>
    );
  }
  return (
    <section className="al">
      <div className="lb"><span className="caption">Para asignar o revisar a varios a la vez: refuerzo, monitores, quienes presentan el sábado.</span><button type="button" className="primary" onClick={() => setDraft({ name: "", color: SWATCHES[2], course_id: "" })}><Icon name="plus" size={16} strokeWidth={2.8} /> Nuevo grupo</button></div>
      {ws.groups.length > 0 && (
        <div className="card hm-list al-list">
          <ul className="rows">
            {ws.groups.map((g) => (
              <HomeRow key={g.id} icon="users" color={g.color} title={g.name} sub={`${count(g.id)} ${count(g.id) === 1 ? "estudiante" : "estudiantes"}${g.course_id ? ` · ${courses.find((c) => c.id === g.course_id)?.name ?? ""}` : ""}`} onClick={() => onShow(g.id)}>
                <span className="st-do">
                  <button type="button" className="link" onClick={() => setDraft({ id: g.id, name: g.name, color: g.color, course_id: g.course_id })}>Cambiar</button>
                  <button type="button" className="link" onClick={async () => { if (await confirmDialog(`¿Borrar el grupo «${g.name}»? Los estudiantes no se borran.`, { confirmLabel: "Borrar grupo", danger: true })) persist(() => store.deleteGroup(g.id)); }}>Borrar</button>
                </span>
              </HomeRow>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Statuses({ ws, store, roster, persist, say, onShow }) {
  const [draft, setDraft] = useState(null);
  const count = (id) => roster.filter((e) => e.status?.id === id).length;
  if (draft) {
    return (
      <Step title="Nuevo estado" onClose={() => setDraft(null)}>
      <form className="card t-card assign-form st-form" onSubmit={(e) => { e.preventDefault(); if (!draft.label.trim()) return; persist(async () => { await store.saveStatus(draft); setDraft(null); }); }}>
        <h2>Nuevo estado</h2>
        <label className="field"><span className="label">Nombre</span><input autoFocus value={draft.label} maxLength={40} placeholder="Ej.: Habló con acudiente" onChange={(e) => setDraft({ ...draft, label: e.target.value })} /></label>
        <div className="field"><span className="label">Color</span><Swatches value={draft.color} onChange={(color) => setDraft({ ...draft, color })} /></div>
        <div className="report-actions"><button type="submit" className="primary" disabled={!draft.label.trim()}>Agregar estado</button><button type="button" className="link" onClick={() => setDraft(null)}>Cancelar</button></div>
      </form>
      </Step>
    );
  }
  return (
    <section className="al">
      <div className="lb"><span className="caption">Etiquetas para el seguimiento. Las comparten los docentes del colegio; no son notas.</span>
        <span className="st-more">
          {ws.statuses.length === 0 && <button type="button" className="secondary" onClick={() => persist(async () => { await store.seedStatuses(); say("Estados sugeridos creados. Puedes borrar los que no uses."); })}>Usar los sugeridos</button>}
          <button type="button" className="primary" onClick={() => setDraft({ label: "", color: SWATCHES[5] })}><Icon name="plus" size={16} strokeWidth={2.8} /> Nuevo estado</button>
        </span>
      </div>
      {ws.statuses.length === 0 ? <p className="caption">Los sugeridos: Al día, En observación, Necesita apoyo, Con plan de refuerzo, Avanza muy bien.</p> : (
        <div className="card hm-list al-list">
          <ul className="rows">
            {ws.statuses.map((s) => (
              <HomeRow key={s.id} icon="flag" color={s.color} title={s.label} sub={`${count(s.id)} ${count(s.id) === 1 ? "estudiante" : "estudiantes"}`} onClick={() => onShow(s.id)}>
                <span className="st-do"><button type="button" className="link" onClick={async () => { if (await confirmDialog(`¿Borrar el estado «${s.label}»? Se quita a los ${count(s.id)} estudiantes que lo tienen.`, { confirmLabel: "Borrar estado", danger: true })) persist(() => store.deleteStatus(s.id)); }}>Borrar</button></span>
              </HomeRow>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// Results over time against the student's own earlier work.
function ProgressLine({ items }) {
  const pts = items.filter((i) => i.done && i.pct != null);
  if (pts.length < 2) return <p className="caption">Con dos entregas o más se dibuja su progreso.</p>;
  const w = 320, h = 132, pad = 30, top = 18, bottom = 22;
  const x = (i) => pad + (i * (w - 2 * pad)) / (pts.length - 1);
  const y = (p) => h - bottom - (p / 100) * (h - top - bottom);
  const every = Math.max(1, Math.ceil(pts.length / 6)); // labels stay readable with many deliveries
  return (
    <svg className="progress-line" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Resultados en el tiempo: ${pts.map((p) => `${p.title} ${p.pct} %`).join(", ")}`} width="100%">
      <line x1={pad} x2={w - pad} y1={y(50)} y2={y(50)} stroke="var(--line)" strokeDasharray="4 4" />
      <polyline fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" points={pts.map((p, i) => `${x(i)},${y(p.pct)}`).join(" ")} />
      {pts.map((p, i) => <circle key={`${p.id}-${i}`} cx={x(i)} cy={y(p.pct)} r="4.5" fill="var(--accent)"><title>{`${p.title}: ${p.pct} % · ${shortDate(p.at)}`}</title></circle>)}
      {pts.map((p, i) => ((i % every === 0 || i === pts.length - 1) ? (
        <g key={`l-${p.id}-${i}`} fontSize="9.5" fill="var(--text-2)" textAnchor="middle">
          <text x={x(i)} y={y(p.pct) - 9} fill="var(--text)" fontWeight="700">{p.pct}%</text>
          <text x={x(i)} y={h - 6}>{new Date(p.at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}</text>
        </g>
      ) : null))}
    </svg>
  );
}

function WeeklyBars({ weeks }) {
  const max = Math.max(1, ...weeks.map((w) => w.deliveries));
  return (
    <div className="d-hist ws-weeks" role="img" aria-label={`Entregas por semana: ${weeks.map((w) => `${shortDate(new Date(w.from).toISOString())}: ${w.deliveries}`).join(", ")}`}>
      {weeks.map((w) => (
        <div key={w.from} className="d-hist-col" title={`${w.deliveries} entregas · ${w.minutes} min`}>
          <span className="d-hist-n">{w.deliveries || ""}</span>
          <span className="d-hist-bar" style={{ height: `${(w.deliveries / max) * 100}%` }} />
          <span className="d-hist-x">{new Date(w.from).toLocaleDateString("es-CO", { day: "numeric", month: "numeric" })}</span>
        </div>
      ))}
    </div>
  );
}

export function StudentProfile({ api, userId, student: s, ws, store, guard, say, courses, assignments, courseName, groupById, position, onPrev, onNext, onFollowUp, onCloseFollowUp, onOpenAssignment, onReinforce }) {
  const [notes, setNotes] = useState(null);
  const [draft, setDraft] = useState("");
  const [fu, setFu] = useState(null);
  const [itemFilter, setItemFilter] = useState("all");
  const [view, setView] = useState("vista"); // vista | entregas | notas | a panel another file adds
  useEffect(() => { guard(async () => setNotes(await store.notes(s.email))); }, [guard, store, s.email]);
  useEffect(() => {
    const onKey = (e) => {
      if (/input|textarea/i.test(e.target?.tagName ?? "") || e.target?.isContentEditable) return;
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPrev, onNext]);

  const addNote = (e) => {
    e.preventDefault();
    if (!draft.trim()) return;
    guard(async () => { await store.addNote(s.email, draft); setDraft(""); setNotes(await store.notes(s.email)); });
  };
  const items = s.items.filter((i) => itemFilter === "all" || (itemFilter === "done" ? i.done : itemFilter === "late" ? i.late : !i.done && !i.late));
  const byId = new Map(assignments.map((a) => [a.id, a]));
  const weeks = weeklyActivity(s);
  const panels = sorted(profilePanels);

  return (
    <div className="ws-profile st-one">
      <div className="st-who">
        <PosterTabs label="Estudiante" value={view} onChange={setView} tabs={[{ id: "vista", label: "Cómo va" }, { id: "entregas", label: "Entregas" }, ...panels.map((p) => ({ id: p.id, label: p.short ?? p.title })), { id: "notas", label: "Notas" }]} />
        <span className="st-nav">
          <button type="button" className="icon-btn" disabled={!onPrev} onClick={onPrev} aria-label="Estudiante anterior"><Icon name="left" size={17} strokeWidth={3} /></button>
          <span className="caption">{position.i + 1} de {position.n}</span>
          <button type="button" className="icon-btn" disabled={!onNext} onClick={onNext} aria-label="Estudiante siguiente"><Icon name="right" size={17} strokeWidth={3} /></button>
        </span>
      </div>

      {view === "vista" && (
        <>
          <p className="st-line">{courseSummary(s.courseIds, courseName)} · {s.email}{s.joined ? "" : " · aún no ingresa"}</p>
          <section className="td-nums st-nums" aria-label="Sus números">
            <span><b>{scoring.format(s.avgPct) ?? "—"}</b><span>de aciertos</span><small>{s.trend == null ? "En lo que ha entregado" : s.trend === 0 ? "Igual que antes" : `${s.trend > 0 ? "Subió" : "Bajó"} ${Math.abs(s.trend)} puntos`}</small></span>
            <span><b>{s.done}/{s.assigned}</b><span>entregas</span><small>{s.late ? `${s.late} sin entregar` : s.pending ? `${s.pending} abiertas` : "Al día"}</small></span>
            {s.band?.global != null && <span><b>{s.band.global}</b><span>de 500, estimado</span><small>Entre {s.band.low} y {s.band.high} en {s.band.code}</small></span>}
            <span><b>{shortDate(s.lastAt)}</b><span>última entrega</span><small>{[s.totalSec ? `${fmtDuration(s.totalSec)} en total` : null, s.leaves > 0 ? `${s.leaves} salidas en exámenes` : null].filter(Boolean).join(" · ") || "Sin tiempo registrado"}</small></span>
          </section>
      {s.alerts.length > 0 && (
        <section className="card t-card">
          <h2>Alertas</h2>
          <ul className="b-list">
            {s.alerts.map((a) => (
              <li key={a.kind} className={`ws-alert-row sev-${a.kind === "up" ? "up" : a.severity >= 4 ? "high" : a.severity >= 3 ? "mid" : "low"}`}>
                <span className="ws-alert">{alertLabel(a.kind)}</span>
                <span className="b-body"><span>{a.reason}{a.area ? ` Más bajo: ${a.area}.` : ""}</span><span className="caption">{a.action}</span></span>
              </li>
            ))}
          </ul>
          {onReinforce && s.alerts.some((a) => a.kind === "drop" || a.kind === "low") && <div className="report-actions"><button type="button" className="secondary" onClick={onReinforce}>Preparar un plan de refuerzo</button></div>}
        </section>
      )}
      <div className="d-two">
        <section className="card t-card"><h2>Progreso</h2><ProgressLine items={s.items} /><span className="caption">Cada punto es una entrega, en orden. La línea punteada marca 50 %.</span></section>
        <div className="ws-side-stack">
          <section className="card t-card">
            <h2>Por área</h2>
            {s.areas.length ? <Bars rows={s.areas.map((a) => ({ label: a.name, value: a.pct, color: areaColor(a.name) }))} /> : <span className="caption">Aún sin entregas calificadas.</span>}
          </section>
          <section className="card t-card">
            <div className="section-head"><h2>Actividad por semana</h2><span className="caption">Últimas 8 semanas · {weeks.reduce((n, w) => n + w.minutes, 0)} min</span></div>
            <WeeklyBars weeks={weeks} />
          </section>
        </div>
      </div>
        </>
      )}

      {view === "entregas" && (
        <section className="al">
          <div className="lb">
            <Select aria-label="Cuáles ver" value={itemFilter} onChange={setItemFilter} options={[["all", "Todas"], ["done", "Entregadas"], ["open", "Abiertas"], ["late", "Sin entregar"]].map(([value, label]) => ({ value, label: `${label} · ${s.items.filter((i) => value === "all" || (value === "done" ? i.done : value === "late" ? i.late : !i.done && !i.late)).length}` }))} />
          </div>
          <div className="card hm-list al-list">
            {items.length === 0 && <p className="caption">Nada por aquí.</p>}
            <Rows key={itemFilter} items={[...items].reverse()} first={12}>{(i) => (
              <HomeRow key={`${i.id}-${i.memberId}`} icon={i.done ? "check" : i.late ? "x" : "clock"} color={i.done ? "#5ED3B4" : i.late ? "#FF8A7A" : undefined} title={i.title} hot={i.late && !i.done} disabled={!onOpenAssignment}
                sub={[i.done ? `${shortDate(i.at)}${i.attempt?.mode === "paper" ? " en papel" : ""}` : i.late ? "sin entregar" : `${(STATE_LABEL[i.state] ?? "Abierta").toLowerCase()}${i.due ? `, hasta ${shortDate(i.due)}` : ""}`, courseName(i.courseId), byId.get(i.id)?.assignee_id ? "personal" : null, i.sec ? fmtDuration(i.sec) : null, i.done && i.leaves ? `${i.leaves} salidas` : null].filter(Boolean).join(" · ")}
                end={i.done ? <b className={i.pct != null && i.pct < 50 ? "low" : ""}>{scoring.format(i.pct)}</b> : null} onClick={() => onOpenAssignment(i.id, i.done ? i.memberId : null)} />
            )}</Rows>
          </div>
        </section>
      )}

      {view === "notas" && (
        <div className="d-two">
          <section className="card t-card">
        <div className="ws-hero-controls">
          <label className="field"><span className="label">Estado</span>
            <Select aria-label="Estado del estudiante" placeholder="Sin estado" value={s.status?.id ?? ""} onChange={(v) => guard(async () => { await store.setFlags([s.email], { status_id: v || null }); })}>
              <option value="">Sin estado</option>
              {ws.statuses.map((st) => <option key={st.id} value={st.id}>{st.label}</option>)}
            </Select></label>
          <div className="field"><span className="label">Grupos</span>
            <div className="ws-tags">
              {s.groups.map((id) => groupById.get(id)).filter(Boolean).map((g) => (
                <span key={g.id} className="ws-group" style={{ "--gc": g.color }}>{g.name}
                  <button type="button" className="ws-x" aria-label={`Quitar del grupo ${g.name}`} onClick={() => guard(() => store.removeFromGroup(g.id, [s.email]))}><Icon name="x" size={12} /></button></span>
              ))}
              {ws.groups.some((g) => !s.groups.includes(g.id)) && (
                <Select aria-label="Agregar a un grupo" placeholder="+ Grupo" value="" className="ws-mini" onChange={(v) => guard(() => store.addToGroup(v, [s.email]))}>
                  {ws.groups.filter((g) => !s.groups.includes(g.id)).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </Select>
              )}
              {ws.groups.length === 0 && <span className="caption">Crea grupos en Estudiantes › Filtros.</span>}
            </div>
          </div>
          <div className="field ws-fu"><span className="label">Seguimiento</span>
            {s.followUp && !fu ? (
              <div className="ws-fu-on">
                <span><Icon name="flag" size={14} /> {s.followUp.due ? `Para el ${shortDate(s.followUp.due)}` : "Sin fecha"}{s.followUp.reason ? ` · ${s.followUp.reason}` : ""}</span>
                <span className="ws-q-actions">
                  <button type="button" className="secondary" onClick={() => onCloseFollowUp(s)}><Icon name="check" size={16} /> Hecho</button>
                  <button type="button" className="link" onClick={() => setFu({ reason: s.followUp.reason, due: s.followUp.due ?? addDaysIso(isoDay(), 7) })}>Editar</button>
                </span>
              </div>
            ) : fu ? (
              <form className="ws-fu-form" onSubmit={(e) => { e.preventDefault(); onFollowUp([s], fu); setFu(null); }}>
                <input aria-label="Motivo del seguimiento" maxLength={300} placeholder="Motivo (ej.: hablar sobre tareas pendientes)" value={fu.reason} onChange={(e) => setFu({ ...fu, reason: e.target.value })} />
                <DateField aria-label="Fecha del seguimiento" value={fu.due} min={isoDay()} onChange={(v) => setFu({ ...fu, due: v })} />
                <button type="submit" className="primary">Guardar</button>
                <button type="button" className="link" onClick={() => setFu(null)}>Cancelar</button>
              </form>
            ) : (
              <button type="button" className="secondary" onClick={() => setFu({ reason: s.alerts.find((a) => a.kind !== "up")?.reason ?? "", due: addDaysIso(isoDay(), 7) })}><Icon name="flag" size={16} /> Agregar a seguimiento</button>
            )}
          </div>
        </div>
          </section>
      <section className="card t-card">
        <h2>Notas</h2>
        <span className="caption">Solo las ven los docentes del estudiante y la coordinación.</span>
        <form className="ws-note-form" onSubmit={addNote}>
          <textarea rows={3} aria-label="Nueva nota" maxLength={4000} placeholder="Ej.: Habló con el acudiente; acordamos entregar el simulacro el lunes." value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="report-actions"><button type="submit" className="primary" disabled={!draft.trim()}>Guardar nota</button></div>
        </form>
        {notes === null ? <Loading label="Cargando notas…" /> : notes.length === 0 ? <span className="caption">Sin notas todavía.</span> : (
          <ul className="b-list">
            {notes.map((n) => (
              <li key={n.id} className="ws-note">
                <span className="b-body"><span>{n.body}</span><span className="caption">{n.author_name || "Docente"} · {new Date(n.created_at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></span>
                {(!n.author_id || n.author_id === userId) && <button type="button" className="link" aria-label="Borrar nota" onClick={async () => { if (await confirmDialog("¿Borrar esta nota?", { confirmLabel: "Borrar", danger: true })) guard(async () => { await store.deleteNote(n.id); setNotes(await store.notes(s.email)); }); }}>Borrar</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
        </div>
      )}

      {panels.filter((p) => p.id === view).map((p) => (
        <section key={p.id} className="card t-card">
          <p.Component student={s} api={api} courses={courses} assignments={assignments} guard={guard} />
        </section>
      ))}
    </div>
  );
}

// «Sociales 11 C, Lectura crítica 11 C, …» -> «11 C · 6 materias»: one short chip instead of a comma list.
function courseSummary(ids, courseName) {
  const names = ids.map(courseName).filter(Boolean);
  if (names.length <= 1) return names[0] ?? "";
  const tail = (n) => (n.match(/(\d{1,2}\s?[A-Z°ºa-z]{0,3})\s*$/) ?? [])[1]?.trim();
  const t = tail(names[0]);
  if (t && names.every((n) => tail(n) === t)) return `${t} · ${names.length} materias`;
  return `${names[0]} y ${names.length - 1} más`;
}
