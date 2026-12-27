import { useEffect, useState } from "react";

const two = (n) => String(n).padStart(2, "0");
export function leftText(ms, seconds = false) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (seconds) return `${d ? `${d} d ` : ""}${two(h)}:${two(m)}:${two(s % 60)}`;
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${Math.max(m, 1)} min`;
}

// The real time left until `to`. onEnd runs once, when it gets there.
export default function Countdown({ to, seconds = false, onEnd = null }) {
  const end = new Date(to).getTime();
  const [now, setNow] = useState(Date.now);
  const over = now >= end;
  useEffect(() => {
    if (over) { onEnd?.(); return undefined; }
    const t = setInterval(() => setNow(Date.now()), seconds ? 1000 : 15000);
    return () => clearInterval(t);
  }, [over, seconds]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="cd" role="timer" aria-live="off">{leftText(end - now, seconds)}</span>;
}
