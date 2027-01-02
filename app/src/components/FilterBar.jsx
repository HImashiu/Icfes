import { useState } from "react";
import Icon from "./Icon.jsx";
import PhoneScreen, { usePhone } from "./PhoneScreen.jsx";

// Filters of a list: in sight on a computer; on a phone, a button that says how many are on and a screen with them.
export default function FilterBar({ active = 0, children, label = "Filtrar", always = false }) {
  const [open, setOpen] = useState(false);
  const phone = usePhone();
  if (!phone && !always) return <div className="fl-body">{children}</div>;
  return (
    <>
      <button type="button" className={active ? "secondary fl-btn on" : "secondary fl-btn"} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="filter" size={17} />{label}{active ? <b>{active}</b> : null}
      </button>
      {open && phone && <PhoneScreen title="Filtros" onClose={() => setOpen(false)} footer={(leave) => <button type="button" className="primary" onClick={() => leave()}>Ver la lista</button>}><div className="fl-stack">{children}</div></PhoneScreen>}
      {open && !phone && <div className="card t-card fl-card">{children}</div>}
    </>
  );
}
