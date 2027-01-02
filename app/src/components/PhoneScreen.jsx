import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon.jsx";
import { useMedia } from "../lib/media.js";
import { useOverlay } from "../lib/overlay.js";

export const usePhone = () => useMedia("(max-width: 767px)");

// A screen of its own on a phone: white, over everything, with its name, the arrow back and nothing else of the page.
// tab: one of the bottom bar's own screens; the bar stays in sight and there is no arrow.
// children and footer may be functions of leave(then), which closes it and then does something.
export default function PhoneScreen({ title, sub = null, onClose, children, footer = null, actions = null, className = "", tab = false }) {
  const box = useRef(null);
  const leave = useOverlay(onClose);
  useEffect(() => {
    const prev = document.body.style.overflow;
    const from = document.activeElement;
    document.body.style.overflow = "hidden";
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = prev; from?.focus?.({ preventScroll: true }); };
  }, []);
  const fill = (x) => (typeof x === "function" ? x(leave) : x);
  return createPortal(
    <div ref={box} className={`ps ${tab ? "ps-tab" : ""} ${className}`} role="dialog" aria-modal={tab ? undefined : "true"} aria-label={typeof title === "string" ? title : undefined} tabIndex={-1}
      onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") leave(); }}>
      <header className="ps-head">
        {!tab && <button type="button" className="ps-back" aria-label="Volver" onClick={() => leave()}><Icon name="left" size={22} strokeWidth={2.8} /></button>}
        <h2>{title}</h2>{actions}
      </header>
      <div className="ps-body">{sub && <p className="ps-sub">{sub}</p>}{fill(children)}</div>
      {footer && <footer className="ps-foot">{fill(footer)}</footer>}
    </div>,
    document.fullscreenElement || document.getElementById("root") || document.body,
  );
}

// A list of options that fills the screen: [{ value, label, sub, color, disabled }]. With a list as value, several at once.
export function Options({ items, value, onPick, label }) {
  const many = Array.isArray(value);
  const isOn = (v) => (many ? value.includes(v) : v === value);
  return (
    <ul className={many ? "ps-list many" : "ps-list"} role="listbox" aria-label={label} aria-multiselectable={many || undefined}>
      {items.map((o, i) => (
        <li key={`${o.value}-${i}`} role="none">
          <button type="button" role="option" aria-selected={isOn(o.value)} disabled={o.disabled} onClick={() => onPick(o.value)}>
            {o.color && <i style={{ background: o.color }} aria-hidden="true" />}
            <span><b>{o.label}</b>{o.sub && <small>{o.sub}</small>}</span>
            {o.more ? <Icon name="right" size={18} strokeWidth={3} /> : isOn(o.value) && <Icon name="check" size={20} strokeWidth={3} />}
          </button>
        </li>
      ))}
    </ul>
  );
}

// A part of a page that on a phone opens as its own screen (a form, a detail); on a computer it stays where it is.
export function Step({ title, sub, onClose, children }) {
  const phone = usePhone();
  return phone ? <PhoneScreen title={title} sub={sub} onClose={onClose} className="ps-step">{children}</PhoneScreen> : children;
}
