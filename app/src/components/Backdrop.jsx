import { useEffect, useRef } from "react";

// The app's ground, the same as the landing's: squared notebook paper (cuaderno cuadriculado) with doodles of the five
// tests drifting on two layers at different speeds, and the squares lighting up around the mouse.
// Purely decorative: it sits behind everything, takes no clicks and stays still with "reduce motion" (cx.css).
// The light is a small round window that only gets moved, with its squares moved back onto the page's: changing where it
// is painted instead made the browser paint the whole screen again at every step of the pointer, and everything stuttered.
const R = 220;
const SQUARE = 28;
const rest = (v) => ((v % SQUARE) + SQUARE) % SQUARE;

export default function Backdrop() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return undefined;
    let raf = 0, x = 0, y = 0;
    const light = el.querySelector(".cx-lit");
    const paint = () => {
      raf = 0;
      const [left, top] = [Math.round(x) - R, Math.round(y) - R];
      light.style.transform = `translate3d(${left}px,${top}px,0)`;
      light.firstChild.style.transform = `translate3d(${-rest(left - (el.clientWidth - SQUARE) / 2)}px,${-rest(top)}px,0)`;
      el.classList.add("lit");
    };
    const move = (e) => { if (e.pointerType !== "mouse") return; x = e.clientX; y = e.clientY; if (!raf) raf = requestAnimationFrame(paint); };
    const leave = () => el.classList.remove("lit");
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="cx-ground" ref={ref} aria-hidden="true">
      <span className="cx-doodles cx-far" />
      <span className="cx-doodles cx-near" />
      <span className="cx-lit"><i /></span>
    </div>
  );
}
