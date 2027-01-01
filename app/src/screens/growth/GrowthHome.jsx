import { useEffect, useState } from "react";
import HomeRow from "../../components/HomeRow.jsx";
import Icon from "../../components/Icon.jsx";
import { activeNotices } from "../../lib/growth/app.js";
import { track } from "../../lib/growth/events.js";
import "./growth.css";

// F29 (docs/growth/LEDGER.md): a campaign notice (season dates, the national mock day) from active_notices('app'), as
// one more line of Inicio's list, until it is closed.
const KEY = "condor:hide:notices";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };

export default function GrowthHome() {
  const [notices, setNotices] = useState([]);
  const [hidden, setHidden] = useState(read);
  useEffect(() => { activeNotices().then(setNotices); }, []);
  const notice = notices.find((n) => !hidden.includes(n.id));
  if (!notice) return null;
  const close = () => {
    const next = [...hidden, notice.id];
    setHidden(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* blocked */ }
  };
  return (
    <HomeRow icon="bell" color="#FFB547" title={notice.title} sub={notice.body || notice.cta_label || ""} href={notice.cta_url || null} disabled={!notice.cta_url}
      onClick={() => track("notice:click", { id: notice.id })}>
      <button type="button" className="hm-row-x" aria-label="Ocultar aviso" onClick={close}><Icon name="x" size={16} /></button>
    </HomeRow>
  );
}
