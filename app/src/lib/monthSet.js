// The month's questions (migration 0057): every student opens the same few booklets, and they change on the 1st. The
// server enforces it (bank_open); here the app only offers what will open. `month` is what bank_month returns, or null
// while it loads, without a backend or before 0057 runs: then the whole catalog is offered, as before.
export const limited = (month) => Boolean(month && !month.all && Array.isArray(month.slugs) && month.slugs.length);

export function monthExams(exams, month) {
  if (!limited(month)) return exams ?? [];
  const open = new Set(month.slugs);
  return (exams ?? []).filter((e) => open.has(e.slug));
}

// Only what every account has: for practices made for friends, who may not have Plus.
export function sharedExams(exams, month) {
  if (!limited(month)) return exams ?? [];
  const open = new Set(month.shared ?? []);
  return (exams ?? []).filter((e) => open.has(e.slug));
}

// "1 de enero" from "2027-01-01", without time-zone surprises.
export function monthDay(iso) {
  const [y, m, d] = String(iso ?? "").split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("es-CO", { day: "numeric", month: "long" });
}
