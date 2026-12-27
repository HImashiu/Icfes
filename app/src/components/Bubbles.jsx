// The answer sheet of the Saber 11, as Cóndor's way of counting: a bubble is filled for every question done.
// Over 40 each bubble stands for several, so a long allowance still fits in one or two rows.
export default function Bubbles({ total, done = 0, label, className = "" }) {
  const per = total > 40 ? Math.ceil(total / 20) : 1;
  const n = Math.max(1, Math.ceil(total / per));
  const full = Math.min(n, done > 0 ? Math.max(1, Math.floor(done / per)) : 0);
  return (
    <span className={`u-bubbles ${className}`} role="img" aria-label={label} style={{ "--n": Math.min(n, 20) }}>
      {Array.from({ length: n }, (_, i) => <i key={i} className={i < full ? "on" : i === full ? "next" : ""} />)}
    </span>
  );
}
