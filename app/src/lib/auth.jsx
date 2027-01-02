import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { backendConfigured, supabase } from "./supabase.js";
import { createApi } from "./api.js";
import { demoEnabled } from "../demo/mode.js";
import { setDemoHistory } from "./local.js";
import { GUESTS_ALLOWED, rememberReturnHash } from "./access.js";
import { forgetWarm, rememberProfile, warmProfile } from "./warm.js";

// status: demo (no backend configured), loading, signed-out, guest (anonymous, only for live games), needs-profile (signed in, first visit), ready.
// The app needs an account (main.jsx shows the sign-in first). Any Google account works: a student whose email
// belongs to no school gets an independent profile (migration 0030); a school email also unlocks the school features.
const AuthContext = createContext({ status: "demo", profile: null, api: null });
export { AuthContext };
export const useAuth = () => useContext(AuthContext);

// A teacher can type their code before going to Google (or arrive with ?codigo=… from the invitation email);
// it waits in this tab until the account exists, then the first screen uses it.
const CODE_KEY = "condor:teacher-code";
export function pendingTeacherCode() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("codigo");
    if (fromUrl) sessionStorage.setItem(CODE_KEY, fromUrl.trim().toUpperCase());
    return sessionStorage.getItem(CODE_KEY) || "";
  } catch { return ""; }
}
export function rememberTeacherCode(code) {
  try { if (code?.trim()) sessionStorage.setItem(CODE_KEY, code.trim().toUpperCase()); else sessionStorage.removeItem(CODE_KEY); } catch { /* storage blocked */ }
}
export function forgetTeacherCode() {
  try { sessionStorage.removeItem(CODE_KEY); } catch { /* storage blocked */ }
}
// A colleague's invitation link (?codigo=…&de=<their id>): who invited, recorded once this account is a teacher.
const INVITER_KEY = "condor:teacher-inviter";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function pendingInviter() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("de");
    if (fromUrl && UUID.test(fromUrl)) sessionStorage.setItem(INVITER_KEY, fromUrl.toLowerCase());
    return sessionStorage.getItem(INVITER_KEY) || "";
  } catch { return ""; }
}
function noteInviter(apiRef) {
  const id = pendingInviter();
  if (!id) return;
  try { sessionStorage.removeItem(INVITER_KEY); } catch { /* storage blocked */ }
  Promise.resolve().then(() => apiRef?.noteTrialInviter?.(id)).catch(() => {});
}

const realApi = supabase ? createApi(supabase) : null;
// Demo mode (?demo=1) swaps in an in-memory school; the real backend is never touched.
let api = demoEnabled ? null : realApi;

// Maps the database's error codes to something a person can act on.
export function claimMessage(err) {
  const m = String(err?.message ?? "");
  if (m.includes("school_not_found")) return "Ese código no existe. Revísalo, o déjalo vacío para crear tu propio espacio de prueba. Si eres estudiante, deja vacío el código.";
  if (m.includes("bad_teacher_code")) return "Ese código de docente no es correcto.";
  if (m.includes("trial_code_full")) return "Este código de prueba ya tiene el máximo de docentes. Pide uno nuevo a Cóndor.";
  if (m.includes("trial_code_expired")) return "Ese código de prueba venció. Pide uno nuevo a Cóndor.";
  if (m.includes("student_in_school")) return "Esta cuenta es de estudiante de un colegio. Entra con otra cuenta de Google para usar el código de docente.";
  if (m.includes("school_uses_condor")) return "Tu colegio ya usa Cóndor con ese correo. Pide el código de docente a la coordinación, o entra con tu correo personal para crear tu propio espacio de prueba.";
  if (m.includes("school_name_required")) return "Escribe el nombre de tu colegio.";
  if (m.includes("self_trial_used")) return "Esta cuenta ya abrió un espacio de prueba. Entra con ella para seguir, o escríbenos si necesitas otro.";
  if (m.includes("self_trial_busy")) return "Hoy se abrieron muchos espacios de prueba. Inténtalo mañana o escríbenos y te damos un código.";
  if (m.includes("start_teacher_trial") || m.includes("redeem_teacher_code") || (m.includes("function") && m.includes("does not exist"))) return "Esta opción todavía no está activa. Escríbenos y te ayudamos a entrar como docente.";
  return "No se pudo completar el ingreso. Inténtalo de nuevo.";
}

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: demoEnabled || backendConfigured ? "loading" : "demo", profile: null, user: null, error: null });

  const refresh = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    const user = data?.session?.user ?? null;
    if (!user) return setState({ status: "signed-out", profile: null, user: null, error: null });
    if (user.is_anonymous) return setState({ status: GUESTS_ALLOWED ? "guest" : "signed-out", profile: null, user: null, error: null });
    // Last time's profile opens the app at once; the server's answer replaces it only if something changed.
    const warm = warmProfile(user.id);
    if (warm) setState((s) => (s.status === "ready" && s.profile?.id === user.id ? s : { status: "ready", profile: warm, user, error: null }));
    try {
      const profile = await api.getProfile();
      if (profile) rememberProfile(profile); else forgetWarm();
      setState((s) => (profile && s.status === "ready" && JSON.stringify(s.profile) === JSON.stringify(profile) ? s : { status: profile ? "ready" : "needs-profile", profile, user, error: null }));
    } catch (e) {
      if (warm) return; // no signal: the app stays open with what this browser knows
      setState({ status: "needs-profile", profile: null, user, error: e.message });
    }
  }, []);

  useEffect(() => {
    if (demoEnabled) {
      let alive = true;
      // The demo school reads the same exam files, which need an account: sign in first, then the demo opens.
      const signedIn = supabase
        ? supabase.auth.getSession().then(({ data }) => Boolean(data?.session?.user && !data.session.user.is_anonymous))
        : Promise.resolve(true);
      signedIn.then((ok) => {
        if (!ok) { if (alive) setState({ status: "signed-out", profile: null, user: null, error: null }); return; }
        import("../demo/load.js")
        .then((m) => m.loadDemo())
        .then(({ client, profile, student }) => {
          api = createApi(client);
          setDemoHistory(student.history);
          const demoStudent = { profile: student.profile, api: createApi(student.client) };
          if (alive) setState({ status: "ready", profile, user: { id: profile.id }, error: null, demoStudent });
        })
        .catch((e) => { if (alive) setState({ status: "signed-out", profile: null, user: null, error: e.message }); });
      });
      return () => { alive = false; };
    }
    if (!supabase) return undefined;
    refresh();
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event !== "INITIAL_SESSION") refresh(); });
    return () => data.subscription.unsubscribe();
  }, [refresh]);

  const value = useMemo(
    () => ({
      ...state,
      api,
      signInWithGoogle: () => {
        try { sessionStorage.setItem("icfes-login-pending", "1"); } catch { /* blocked */ }
        rememberReturnHash();
        return supabase.auth.signInWithOAuth({
          provider: "google",
          // ?demo=1 comes back with the sign-in; any other query (old codes, errors) is dropped.
          options: { redirectTo: window.location.origin + window.location.pathname + (demoEnabled ? "?demo=1" : ""), queryParams: { prompt: "select_account" } },
        });
      },
      // A guest plays a live game with a nickname and keeps nothing: no profile, no school data.
      joinAsGuest: async () => {
        const { error } = await supabase.auth.signInAnonymously();
        if (error) throw error;
      },
      signInWithMicrosoft: () => {
        rememberReturnHash();
        return supabase.auth.signInWithOAuth({
          provider: "azure",
          options: { scopes: "email", redirectTo: window.location.origin + window.location.pathname },
        });
      },
      claim: async ({ teacherCode, fullName }) => {
        const profile = await api.claimProfile({ teacherCode, fullName });
        forgetTeacherCode();
        if (teacherCode && profile?.role !== "student") noteInviter(api);
        setState((s) => ({ ...s, status: "ready", profile, error: null }));
      },
      // An account that already exists (a student) becomes a teacher with a code (migration 0035).
      redeemTeacherCode: async (code) => {
        const profile = await api.redeemTeacherCode(code);
        forgetTeacherCode();
        noteInviter(api);
        setState((s) => ({ ...s, status: "ready", profile, error: null }));
        return profile;
      },
      // No code: the teacher opens their own trial workspace (migration 0038), as a first visit or from a student account.
      startTrial: async ({ schoolName, city, fullName }) => {
        const profile = await api.startTeacherTrial({ schoolName, city, fullName });
        forgetTeacherCode();
        setState((s) => ({ ...s, status: "ready", profile, error: null }));
        return profile;
      },
      signOut: async () => {
        if (demoEnabled) { window.location.search = ""; return; }
        // Without internet the session would still be here on the next visit: say so instead of pretending.
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        forgetWarm();
        setState({ status: "signed-out", profile: null, user: null, error: null });
      },
    }),
    [state],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
