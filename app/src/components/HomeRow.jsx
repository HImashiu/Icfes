import Icon from "./Icon.jsx";

// One line of the list on Inicio: what it is, the one fact that matters and the arrow. The whole line is the button.
// `on`: what it opens is beside the list (Perfil on a computer). `hot`: that fact is urgent. `color`: the subject's.
export default function HomeRow({ icon, color = null, title, sub, hot = false, onClick, href = null, disabled = false, on = false, children = null }) {
  const Tag = href ? "a" : "button";
  return (
    <li className={on ? "hm-row on" : "hm-row"} style={color ? { "--c": color } : undefined}>
      <Tag className="hm-row-go" {...(href ? { href, ...(/^(\.\.\/|https:)/.test(href) && { target: "_blank", rel: "noopener" }) } : { type: "button", disabled })} onClick={onClick}>
        <span className="hm-row-ico" aria-hidden="true"><Icon name={icon} size={20} /></span>
        <span className="hm-row-text"><strong>{title}</strong><span className={hot ? "hot" : undefined}>{sub}</span></span>
        {!disabled && <Icon name="right" size={18} strokeWidth={3} />}
      </Tag>
      {children}
    </li>
  );
}
