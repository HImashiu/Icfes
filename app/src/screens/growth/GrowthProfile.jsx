import { useEffect, useMemo, useState } from "react";
import Icon from "../../components/Icon.jsx";
import { Select } from "../../components/Controls.jsx";
import { familyPayload, reportUrl, whatsappLink } from "../../lib/family.js";
import { loadGoal } from "../../lib/goal.js";
import { loadHistory } from "../../lib/local.js";
import { icsCalendar, practiceReminders } from "../../lib/growth/tools-core.js";
import {
  canInstall, certificateLink, certificateProgress, createMyFamilyReport, disablePush, enablePush,
  isInstalled, isIos, issueCertificate, mySchoolName, onInstallChange, promptInstall, pushStatus,
  pushSupported, setMySchoolName, whatsapp,
} from "../../lib/growth/app.js";
import { track } from "../../lib/growth/events.js";
import "./growth.css";

// The pieces of Perfil that come from docs/growth/LEDGER.md, one per screen (`section`):
//   recordatorios  F33 in the calendar (.ics, any phone) and F34 notifications (Web Push)
//   certificado    F39 Certificado de práctica, verifiable at /verificar/
//   familia        F40 Enlace para tu familia, for students without a school account
//   colegio        F48 the student's school (anonymous demand signal for school sales)
// F8 (invitations), F9 (tell your teacher), F14 (poster) and the partner panel are in Rewards.jsx; F32 is InstallRow.
const DAYS = [["0,2,4", "Lunes, miércoles y viernes"], ["0,1,2,3,4", "De lunes a viernes"], ["1,3,5", "Martes, jueves y sábado"], ["0,1,2,3,4,5,6", "Todos los días"]];
const HOURS = [["6", "6:00 a. m."], ["12", "12:00 m."], ["16", "4:00 p. m."], ["18", "6:00 p. m."], ["19", "7:00 p. m."], ["20", "8:00 p. m."], ["21", "9:00 p. m."]];

export default function GrowthProfile({ profile, section }) {
  const firstName = String(profile?.full_name ?? "").split(" ")[0];
  const [school, setSchool] = useState({ name: "", city: "" });
  const [schoolMsg, setSchoolMsg] = useState("");
  const [days, setDays] = useState("0,2,4");
  const [hour, setHour] = useState("18");
  const [push, setPush] = useState("off");
  const [pushMsg, setPushMsg] = useState("");
  const [cert, setCert] = useState(null);
  const [certMsg, setCertMsg] = useState("");
  const [family, setFamily] = useState(null);
  const [familyMsg, setFamilyMsg] = useState("");

  useEffect(() => {
    if (!profile) return;
    if (section === "colegio") mySchoolName().then((x) => x && setSchool({ name: x.name ?? "", city: x.city ?? "" }));
    if (section === "certificado") certificateProgress().then(setCert).catch(() => setCertMsg("No pudimos cargar tu avance ahora."));
    if (section === "recordatorios" && pushSupported()) pushStatus().then(setPush).catch(() => null);
  }, [profile, section]);

  const history = useMemo(() => loadHistory(), []);
  if (!profile) return null;

  const saveSchool = async () => {
    try {
      const r = await setMySchoolName(school.name, school.city);
      setSchoolMsg(r === "ok" ? "Guardado. Gracias: así sabemos a qué colegios llevar Cóndor." : "Escribe el nombre completo del colegio.");
      if (r === "ok") track("school:named", {});
    } catch { setSchoolMsg("No pudimos guardarlo ahora."); }
  };

  const calendar = () => {
    const goal = loadGoal();
    const until = goal?.examDate && /^\d{4}-\d{2}-\d{2}$/.test(goal.examDate) ? goal.examDate : null;
    const hh = String(hour).padStart(2, "0");
    const events = practiceReminders({ days: days.split(",").map(Number), time: `${hh}:00`, minutes: 20, until, url: `${window.location.origin}/app/?empezar=1&fuente=calendario` });
    if (until) events.push({ uid: `examen-${until}`, date: until, title: "Examen Saber 11", description: "Lleva tu documento y la citación. ¡Éxitos!" });
    const blob = new Blob([icsCalendar("Practicar ICFES · Cóndor", events)], { type: "text/calendar;charset=utf-8" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "recordatorios-icfes.ics" });
    document.body.appendChild(a); a.click(); a.remove();
    track("ics:app", { d: days });
  };
  const togglePush = async () => {
    setPushMsg("");
    try {
      if (push === "on") { await disablePush(); setPush("off"); return; }
      await enablePush(Number(hour));
      setPush("on");
      setPushMsg("Listo: te avisamos a esa hora los días que no hayas practicado.");
    } catch (e) {
      setPushMsg(e.message === "denied" ? "El navegador bloqueó las notificaciones. Actívalas en los ajustes del sitio." : e.message === "no_key" ? "Las notificaciones aún no están activas. Usa el calendario mientras tanto." : "No pudimos activarlas en este navegador.");
    }
  };

  const makeCert = async () => {
    setCertMsg("");
    try {
      const r = await issueCertificate(profile.full_name || firstName || "Estudiante");
      if (r?.code) { setCert({ ...cert, code: r.code }); track("cert:issue", {}); }
      else setCertMsg("Todavía no: mira lo que falta.");
    } catch { setCertMsg("No pudimos crearlo ahora."); }
  };
  const makeFamily = async () => {
    setFamilyMsg("");
    try {
      const attempts = history.filter((h) => h.keyed && h.perArea?.length).map((h) => ({
        submitted_at: new Date(h.at).toISOString(), mode: h.mode,
        score: { keyed: true, perArea: h.perArea.map((a) => ({ name: a.name, correct: a.correct, total: a.answered })) },
      }));
      if (!attempts.length) { setFamilyMsg("Haz al menos una práctica primero: el informe muestra tu avance."); return; }
      const token = await createMyFamilyReport(familyPayload({ studentName: profile.full_name || firstName, attempts }));
      setFamily(token);
      track("family:link", {});
    } catch { setFamilyMsg("No pudimos crearlo ahora. Intenta más tarde."); }
  };

  const need = cert?.need ?? { answered: 150, areas: 3, days: 5 };
  const certReady = cert && cert.answered >= need.answered && cert.areas >= need.areas && cert.days >= need.days;

  if (section === "recordatorios") return (
    <div className="gr-fold">
      <div className="gr-grid2">
        <label><span className="caption">Días</span><Select value={days} onChange={setDays} options={DAYS.map(([value, label]) => ({ value, label }))} /></label>
        <label><span className="caption">Hora</span><Select value={hour} onChange={setHour} options={HOURS.map(([value, label]) => ({ value, label }))} /></label>
      </div>
      <div className="gr-row">
        <button type="button" className="secondary" onClick={calendar}><Icon name="clock" /> Agregar a mi calendario</button>
        {pushSupported() && push !== "unsupported" && <button type="button" className={push === "on" ? "secondary" : "primary"} onClick={togglePush}><Icon name="bell" /> {push === "on" ? "Quitar notificaciones" : "Avisarme en el celular"}</button>}
      </div>
      {pushMsg && <span className="caption" role="status">{pushMsg}</span>}
    </div>
  );
  if (section === "colegio") return (
    <div className="gr-fold">
      <div className="gr-grid2">
        <label><span className="caption">Nombre</span><input value={school.name} maxLength={100} onChange={(e) => setSchool({ ...school, name: e.target.value })} placeholder="IE San José" /></label>
        <label><span className="caption">Ciudad o municipio</span><input value={school.city} maxLength={60} onChange={(e) => setSchool({ ...school, city: e.target.value })} /></label>
      </div>
      <div className="gr-row"><button type="button" className="secondary" disabled={school.name.trim().length < 3} onClick={saveSchool}>Guardar</button>{schoolMsg && <span className="caption">{schoolMsg}</span>}</div>
    </div>
  );
  if (section === "certificado") return !cert ? <p className="caption" role="status">{certMsg || "Un momento…"}</p> : (
    <div className="gr-fold">
      {cert.code ? (
        <>
          <p className="caption">Tu certificado dice cuánto has practicado. Cualquiera puede verificarlo con su código.</p>
          <div className="gr-code"><code>{cert.code.toUpperCase()}</code><a className="secondary small" href={certificateLink(cert.code)} target="_blank" rel="noreferrer">Ver</a></div>
          <a className="link" href={whatsapp(`Mi certificado de práctica para el ICFES en Cóndor: ${certificateLink(cert.code)}`)} target="_blank" rel="noreferrer">Compartir</a>
        </>
      ) : (
        <>
          <p className="caption">Para tu hoja de vida o tu colegio. Cualquiera lo puede verificar con su código. Te falta completar esto:</p>
          <ul className="gr-checks">
            <li className={cert.answered >= need.answered ? "done" : ""}>{Math.min(cert.answered, need.answered)} de {need.answered} preguntas</li>
            <li className={cert.areas >= need.areas ? "done" : ""}>{Math.min(cert.areas, need.areas)} de {need.areas} pruebas distintas</li>
            <li className={cert.days >= need.days ? "done" : ""}>{Math.min(cert.days, need.days)} de {need.days} días de práctica</li>
          </ul>
          <button type="button" className={certReady ? "primary" : "secondary"} disabled={!certReady} onClick={makeCert}>Crear mi certificado</button>
          {certMsg && <span className="caption">{certMsg}</span>}
        </>
      )}
    </div>
  );
  if (section === "familia") return (
    <div className="gr-fold">
      <p className="caption">Un resumen de tu avance (sin tu correo) para que tu familia lo vea sin crear cuenta.</p>
      {family ? (
        <div className="gr-row">
          <a className="primary" href={whatsappLink(reportUrl(family), firstName)} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
          <a className="secondary" href={reportUrl(family)} target="_blank" rel="noreferrer">Ver el informe</a>
        </div>
      ) : <button type="button" className="secondary" onClick={makeFamily}>Crear el enlace</button>}
      {familyMsg && <span className="caption">{familyMsg}</span>}
    </div>
  );
  return null;
}

// Cóndor as an app, where the phone allows it.
export function InstallRow() {
  const [installable, setInstallable] = useState(canInstall());
  useEffect(() => onInstallChange(setInstallable), []);
  if (isInstalled() || !(installable || isIos())) return null;
  return (
    <div className="sp-set">
      <span className="label">Instala Cóndor<small>{installable ? "Ábrelo como una app, sin buscar la página." : "En el iPhone: toca Compartir y luego «Agregar a inicio»."}</small></span>
      {installable && <button type="button" className="secondary small" onClick={promptInstall}>Instalar</button>}
    </div>
  );
}
