// What this browser remembers so the app opens on the right screen without asking the server first: the account's own
// profile, which terms it accepted and whether it is staff. The server is still asked every time and wins; the
// database's rules decide what anyone can read. Signing out forgets it.
const PROFILE = "condor:me", TERMS = "condor:terms-ok", STAFF = "condor:staff", MONTH = "condor:month";
const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked: it opens a little slower */ } };

export const warmProfile = (uid) => { const p = get(PROFILE); return p && uid && p.id === uid ? p : null; };
export function rememberProfile(p) { if (!p?.id) return; put(PROFILE, p); put(STAFF, p.role !== "student"); }
export const warmTerms = (uid, version) => { const t = get(TERMS); return Boolean(uid && t && t.uid === uid && t.version === version); };
export const rememberTerms = (uid, version) => { if (uid) put(TERMS, { uid, version }); };
// The month's booklets (monthSet.js), only while the month lasts.
export const warmMonth = (uid, now = new Date()) => {
  const m = get(MONTH);
  return m && uid && m.uid === uid && m.set?.next > now.toLocaleDateString("en-CA", { timeZone: "America/Bogota" }) ? m.set : null;
};
export const rememberMonth = (uid, set) => { if (uid && set?.next) put(MONTH, { uid, set }); };
export const wasStaff = () => get(STAFF) === true;
export function forgetWarm() { try { [PROFILE, TERMS, STAFF, MONTH].forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ } }
// A session kept by the sign-in client: the app's code can start downloading before it is checked.
export function maybeSignedIn() {
  try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token/.test(k)); } catch { return false; }
}
