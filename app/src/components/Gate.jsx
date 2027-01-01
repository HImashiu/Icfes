import { OwlPeek } from "./Mascot.jsx";

// The screens before the app (sign-in, welcome): the whole window in two halves, the lime one with the headline and the
// plain one with the single thing to do. On a phone, one above the other. No cards, nothing floating.
export default function Gate({ as: Tag = "section", brand = null, title, text, children }) {
  return (
    <Tag className="gate">
      <div className="gate-a">
        {brand}
        <div className="gate-say"><h1>{title}</h1><p>{text}</p></div>
        <OwlPeek className="gate-owl" width={200} happy />
      </div>
      <div className="gate-b">{children}</div>
    </Tag>
  );
}
