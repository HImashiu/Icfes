import { Suspense, useEffect } from "react";
import { demoEnabled } from "./demo/mode.js";
import { bootGrowth } from "./lib/growth/app.js";
import Login from "./screens/Login.jsx";
import { useAuth } from "./lib/auth.jsx";
import { restoreReturnHash } from "./lib/access.js";
import { tokenFromHash } from "./lib/family.js";
import Loading from "./components/Loading.jsx";
import lazyScreen, { preloadWhenIdle } from "./lib/lazyScreen.js";
import { maybeSignedIn, wasStaff } from "./lib/warm.js";

// The sign-in page is light: the app behind it downloads while the visitor reads it.
const AppScreen = lazyScreen(() => import("./App.jsx"));
// Someone with a session is not going to read the sign-in: the app downloads while the session is checked.
if (typeof window !== "undefined" && maybeSignedIn()) { AppScreen.preload(); if (wasStaff()) import("./screens/TeacherLive.jsx").catch(() => {}); }
const App = () => <Suspense fallback={<Loading page label="Cargando…" />}><AppScreen /></Suspense>;

// The app opens only with an account. Before that, the sign-in is the whole page.
// Exceptions: family report links (parents have no account) and a build with no backend (local development).
export default function Gate() {
  const auth = useAuth();
  // Growth (docs/growth/LEDGER.md): error reporting, app:open, and an invitation in the address kept for after sign-in.
  useEffect(() => { if (!demoEnabled) bootGrowth(); }, []);
  useEffect(() => preloadWhenIdle([AppScreen]), []);
  const open = auth.status === "ready" || auth.status === "needs-profile" || auth.status === "demo" || auth.status === "guest";
  if (typeof window !== "undefined" && tokenFromHash(window.location.hash)) return <App />;
  if (auth.status === "loading") return <Loading page label="Cargando…" />;
  if (!open) return <div className="app"><Login gate /></div>;
  return <AppAfterRestore />;
}

// Back from Google: put back the #… the visitor came with (a live-game code, #docente…) before App reads it.
function AppAfterRestore() {
  restoreReturnHash();
  return <App />;
}
