import Icon from "./Icon.jsx";

// The way to the plans, shown where the free plan ends.
export default function PlusSlab({ title, text, onClick }) {
  return <button type="button" className="su-plus" onClick={() => onClick?.()}><span><b>{title}</b><span>{text}</span></span><Icon name="right" size={18} strokeWidth={3} /></button>;
}
