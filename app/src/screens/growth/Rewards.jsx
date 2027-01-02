import Popup from "../../components/Popup.jsx";
import { useEffect, useState } from "react";
import HomeRow from "../../components/HomeRow.jsx";
import Icon from "../../components/Icon.jsx";
import ScreenHead from "../../components/ScreenHead.jsx";
import { inviteLink, inviteMessage, myReferralCode, myReferrals, partnerStats, teacherMessage, whatsapp } from "../../lib/growth/app.js";
import { track } from "../../lib/growth/events.js";
import { DEFAULT_RULES, friendStatus, passDate, rewardLevels, rulesLine, simulacroLine } from "../../lib/growth/rewards.js";
import "./growth.css";

// «Invita amigos» (migration 0053), a page of Perfil (#invitar): what comes next, the link to send, the levels, what each
// friend still needs, and the rules for whoever wants to read them. `demo` shows sample data without an account.
export default function InvitePanel({ profile, onBack = null, demo = null }) {
  const firstName = String(profile?.full_name ?? "").split(" ")[0];
  const [code, setCode] = useState(demo?.code ?? null);
  const [refs, setRefs] = useState(demo ?? null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (demo || !profile) return;
    myReferralCode().then((c) => { setCode(c); return myReferrals(); }).then(setRefs).catch(() => setFailed(true));
  }, [profile, demo]);

  const rules = { ...DEFAULT_RULES, ...(refs?.rules ?? {}) };
  const reward = refs?.reward ?? { points: 0, level: 0 };
  const { levels, next, need } = rewardLevels(rules, reward.points ?? 0);
  const pass = reward.pass_until ? passDate(reward.pass_until) : null;
  const link = code ? inviteLink(code) : "";
  const share = (via) => { try { localStorage.setItem("condor:invited", "1"); } catch { /* blocked */ } track(`share:${via}`, {}); };
  const copy = () => navigator.clipboard?.writeText(link).then(() => { setCopied(true); share("copiar"); setTimeout(() => setCopied(false), 2000); });
  const friends = refs?.friends ?? [];

  const levelName = pass ? "Pase total" : reward.level ? levels.find((l) => l.level === reward.level)?.title : null;
  return (
    <section className="gr-page">
      <ScreenHead plain title="Invita amigos" onBack={onBack} backLabel="Volver a Perfil" />
      <div className="gr-cols">
        <div className="hm-me gr-me">
          <div className="hm-score">
            <h2>{levelName ?? "Más preguntas por cada amigo"}</h2>
            {pass
              ? <p className="gr-rw-lead"><b>Tienes el Pase total</b> hasta el {pass}: preguntas y simulacros sin límite.</p>
              : <p className="gr-rw-lead">{next && need > 0 ? <>Te {need === 1 ? "falta" : "faltan"} <b>{need === 1 ? "1 amigo" : `${need} amigos`}</b> para {next.perk.charAt(0).toLowerCase() + next.perk.slice(1)}.</> : "Invita a tus amigos y sube de nivel."}</p>}
            {code ? <>
              <a className="primary big" href={whatsapp(inviteMessage(code, firstName))} target="_blank" rel="noreferrer" onClick={() => share("whatsapp-app")}>Invitar por WhatsApp</a>
              <div className="gr-link"><code>{link.replace(/^https?:\/\//, "")}</code><button type="button" onClick={copy}>{copied ? "Copiado" : "Copiar"}</button></div>
            </> : <p role="status">{failed ? "No pudimos cargar tu enlace ahora. Intenta en un momento." : "Buscando tu enlace…"}</p>}
          </div>
          {refs && (
            <div className="gr-kpis">
              <span><b>{reward.points ?? 0}</b>{(reward.points ?? 0) === 1 ? "amigo cuenta" : "amigos cuentan"}</span>
              <span><b>{pass ? "Sin límite" : refs.reward?.questions ?? rules.base}</b>preguntas al día</span>
              {refs.simulacros && <span><b>{refs.simulacros.unlimited ? "Sin límite" : refs.simulacros.remaining}</b>{simulacroLine(refs.simulacros)?.split(":")[0]}</span>}
            </div>
          )}
        </div>
        <div className="card gr-levels">
          <ol className="gr-rw-track" aria-label={`${reward.points ?? 0} de ${rules.l3} amigos`}>
            {levels.map((l) => (
              <li key={l.level} className={l.reached ? "done" : ""}>
                <span className="gr-tick">{l.reached ? <Icon name="check" strokeWidth={3.5} /> : l.points}</span>
                <span><b>{l.title}</b><span className="caption">{l.perk}</span></span>
              </li>
            ))}
          </ol>
          {friends.length > 0 && (
            <ul className="gr-rw-friends" aria-label="Tus invitados">
              {friends.map((f, i) => {
                const s = friendStatus(f, rules);
                return <li key={i}><span>{f.name}{f.teacher ? " (profe)" : ""}</span><span className={`gr-rw-state ${s.tone}`}>{s.text}</span></li>;
              })}
            </ul>
          )}
          <button type="button" className="link gr-rules" onClick={() => setRulesOpen(true)}>Cuándo cuenta un amigo</button>
          {rulesOpen && <Popup title="Cuándo cuenta un amigo" onClose={() => setRulesOpen(false)}>
            <p>{rulesLine(rules)}</p>
            <p>Cada amigo que cuenta te da además {rules.sim_friend === 1 ? "1 simulacro completo" : `${rules.sim_friend} simulacros completos`}. Tu amigo recibe {rules.base + rules.welcome} preguntas al día su primera semana y un simulacro completo extra.</p>
          </Popup>}
          {refs?.invited_by && <p className="caption">Llegaste invitado por {refs.invited_by}.</p>}
        </div>
      </div>
      {code && (
        <ul className="pl-else">
          <HomeRow icon="chat" color="#C8F04A" title="Cuéntale a tu profe" sub="Con el mensaje listo para WhatsApp" href={whatsapp(teacherMessage(code))} onClick={() => share("profe")} />
          <HomeRow icon="print" color="#FFB547" title="Cartel con tu QR" sub="Para imprimir y pegar en el colegio" href={`../cartel/?ref=${code}&de=${encodeURIComponent(firstName)}`} onClick={() => share("cartel")} />
        </ul>
      )}
      {!demo && <Partner />}
    </section>
  );
}

// Whoever shares a code as an ally sees what came of it.
function Partner() {
  const [rows, setRows] = useState([]);
  useEffect(() => { Promise.resolve(partnerStats()).then((r) => setRows(r ?? []), () => null); }, []);
  return rows.map((p) => (
    <div key={p.code} className="card sp-card">
      <div className="section-head"><span className="label">Panel de aliado · {p.label ?? p.code}</span><span className="caption">Tu enlace: condoricfes.com/r/{p.code}</span></div>
      <div className="gr-kpis">
        <span><b>{p.signups}</b><span className="caption">cuentas con tu código</span></span>
        <span><b>{p.activated}</b><span className="caption">ya practican</span></span>
        <span><b>{p.answers_30d}</b><span className="caption">preguntas en 30 días</span></span>
      </div>
      <div className="gr-row" style={{ marginTop: 10 }}><a className="secondary" href={`../cartel/?ref=${p.code}`} target="_blank" rel="noreferrer">Cartel con tu QR</a><a className="link" href="../diagnostico-icfes/curso/" target="_blank" rel="noreferrer">Diagnóstico para tu grupo</a></div>
    </div>
  ));
}

// The line shown when today's questions or this month's simulacros run out.
export function InviteNudge({ text, onInvite, onPlus = null }) {
  return (
    <span className="gr-nudge">
      <span>{text}</span>
      {onInvite && <button type="button" className="secondary small" onClick={onInvite}>Invita amigos y estudia más</button>}
      {onPlus && <button type="button" className={onInvite ? "link" : "secondary small"} onClick={onPlus}>Conoce Cóndor Plus</button>}
    </span>
  );
}
