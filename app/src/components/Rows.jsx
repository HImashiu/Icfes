import { useState } from "react";

// A list that never prints itself whole: the first rows and a button with how many are left.
// Give it a `key` with the filters, so a new filter starts from the top again.
export default function Rows({ items, children, first = 8, step = 16, className = "", as: Tag = "ul" }) {
  const [n, setN] = useState(first);
  const left = items.length - n;
  return (
    <>
      <Tag className={`rows ${className}`}>{items.slice(0, left <= 2 ? items.length : n).map(children)}</Tag>
      {left > 2 && <button type="button" className="secondary rows-more" onClick={() => setN(n + step)}>Ver más · quedan {left}</button>}
    </>
  );
}
