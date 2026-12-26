import Mascot from "./Mascot.jsx";

// Nothing here yet: Cóndi, what this place is for and what to do about it. Never a lone grey line.
export default function Empty({ title, children = null, action = null, onAction, pose = "thinking", small = false }) {
  return (
    <div className={small ? "emp small" : "emp"}>
      <Mascot size={small ? 64 : 96} pose={pose} />
      <div className="emp-text">
        <strong>{title}</strong>
        {children && <span>{children}</span>}
      </div>
      {action && <button type="button" className="primary" onClick={onAction}>{action}</button>}
    </div>
  );
}
