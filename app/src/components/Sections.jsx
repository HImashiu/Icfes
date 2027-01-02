import { useState } from "react";
import HomeRow from "./HomeRow.jsx";
import PhoneScreen, { usePhone } from "./PhoneScreen.jsx";

// A page made of parts, one open at a time. On a computer, the list on the left and the open part beside it; on a phone,
// the list, and each part on its own screen over it.
// items: [{ id, icon, color, title, sub, end, onClick }] (onClick: it goes somewhere else instead); children(id) paints a part. `start`: the part to open with.
// `all`: every part at once, one under the other (to print).
// `done`: a button at the foot of each part on a phone, for parts where things are chosen.
export default function Sections({ items, children, label, start = null, all = false, foot = null, done = null }) {
  const phone = usePhone();
  const [open, setOpen] = useState(start);
  const id = items.some((i) => i.id === open) ? open : phone ? null : items[0]?.id ?? null;
  const item = items.find((i) => i.id === id && !i.onClick);
  if (all) return <div className="sx-all">{items.filter((i) => !i.onClick).map((i) => <section key={i.id} className="card t-card"><h2>{i.title}</h2>{children(i.id)}</section>)}</div>;
  return (
    <div className="sx">
      <div className="sx-side">
        <nav className="card hm-list" aria-label={label}>
          <ul>{items.map(({ id: k, ...row }) => <HomeRow key={k} tour={`part-${k}`} {...row} on={!phone && k === id} onClick={row.onClick ?? (() => setOpen(k))} />)}</ul>
        </nav>
        {foot}
      </div>
      {item && (phone
        ? <PhoneScreen title={item.title} footer={done && ((leave) => <button type="button" className="primary" onClick={() => leave()}>{done}</button>)} onClose={() => setOpen(null)}><div className="sx-open">{children(id)}</div></PhoneScreen>
        : <div className="sx-open"><section className="card t-card" aria-label={item.title}><h2>{item.title}</h2>{children(id)}</section></div>)}
    </div>
  );
}
