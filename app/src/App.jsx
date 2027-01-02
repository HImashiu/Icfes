import ScreenHead from "./components/ScreenHead.jsx";
import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Home from "./screens/Home.jsx";
import { classesFrom, studentCourses } from "./lib/student.js";
import Login from "./screens/Login.jsx";
import BottomNav from "./components/BottomNav.jsx";
import { ExamContext } from "./lib/exam-context.js";
import { parseExam, parseKey, parseKeyNotes, questionsFor, timedSeconds, looksCutOff, looksMisread } from "./lib/exam.js";
import { clearAttempt, loadAttempt, saveAttempt, unfinishedSlug } from "./lib/storage.js";
import { pickBooklet } from "./lib/booklets.js";
import { linkFigures, parseFigureSpecs, prepareExam } from "./lib/figures.js";
import { applyTheme, currentTheme } from "./lib/theme.js";
import { AuthContext, claimMessage, pendingTeacherCode, useAuth } from "./lib/auth.jsx";
import { LIMIT_MESSAGES, getJson, openMessage, patiently, reveal, withRevealed } from "./lib/data.js";
import { limited, monthExams, sharedExams } from "./lib/monthSet.js";
import { backendConfigured } from "./lib/supabase.js";
import DemoBanner from "./demo/DemoBanner.jsx";
import TeacherCode from "./components/TeacherCode.jsx";
import LaunchNotice from "./components/LaunchNotice.jsx";
import Consent from "./screens/Consent.jsx";
import Mascot from "./components/Mascot.jsx";
import { tokenFromHash } from "./lib/family.js";
import { applyOverrides } from "./lib/overrides.js";
import { TEACHER_SLUG, teacherExam } from "./lib/teacherExam.js";
import { joinCodeFromHash } from "./lib/joinLink.js";
import { CONSENT_VERSION, needsTerms } from "./lib/consent.js";
import { AnnotationProvider } from "./components/Annotations.jsx";
import { GlossaryProvider } from "./components/Glossary.jsx";
import { loadHistory } from "./lib/local.js";
import { demoEnabled } from "./demo/mode.js";
import Tour, { markTourSeen, tourSeen } from "./components/tour/Tour.jsx";
import { rememberMonth, rememberTerms, warmMonth, warmTerms } from "./lib/warm.js";
import { applyPlan } from "./lib/ruta.js";
import { studentFeatureIndex, studentTour, studentTourId, studentTourView } from "./lib/tours.jsx";
import FeatureIndex from "./components/tour/FeatureIndex.jsx";
import { pendingMisses, repechajeKeys } from "./lib/repechaje.js";
import { FREE_REVIEWS, hasTools, reviewsLeft, spendReviews, PLUS_EXAMS, examAccess } from "./lib/freeLimits.js";
import { hiddenFor, withoutHidden } from "./lib/questionUse.js";
import { useBackButton } from "./lib/backButton.js";
import { orderQuestions } from "./lib/order.js";
import { answerChanges, logAnswer, trackVisit } from "./lib/usage.js";
import { clearQuickStart, readQuickArea, readQuickExam, readQuickQuestion, readQuickStart } from "./lib/quickStart.js";
import GrowthHome from "./screens/growth/GrowthHome.jsx";
import InvitePanel, { InviteNudge } from "./screens/growth/Rewards.jsx";
import GrowthSurvey from "./screens/growth/GrowthSurvey.jsx";
import Friends, { FriendsPulse } from "./screens/Friends.jsx";
import { setDemoSample } from "./lib/friends.js";
import { noteConsent, notePracticeDone, onSignedIn, registerServiceWorker } from "./lib/growth/app.js";
import { noteAnswered } from "./lib/growth/events.js";
import { localQuota, spendLocal, localSimulacros, takeLocalSimulacro } from "./lib/practiceQuota.js";
import { drawPractice, randomSeed } from "./lib/practiceDraw.js";
import { resolveModel, xpFactor } from "./lib/grading.js";
import { attemptForAssignment, attemptRow, attemptsLeft, kindMode, questionsForAttempt, revealAllowed } from "./lib/assignments.js";
import { testOf } from "./lib/saber11.js";
import { bankItems } from "./lib/bank.js";
import { daysUntil, loadGoal, readQuickGoal } from "./lib/goal.js";
import { bookletsFor, condorDay, condorKeys, condorTaskRows } from "./lib/condorTeacher.js";
import Loading from "./components/Loading.jsx";
import lazyScreen, { isChunkError, preloadWhenIdle } from "./lib/lazyScreen.js";

const Test = lazyScreen(() => import("./screens/Test.jsx"));
const Results = lazyScreen(() => import("./screens/Results.jsx"));
const Review = lazyScreen(() => import("./screens/Review.jsx"));
const Setup = lazyScreen(() => import("./screens/Setup.jsx"));
const CustomPractice = lazyScreen(() => import("./screens/CustomPractice.jsx"));
const Subjects = lazyScreen(() => import("./screens/Subjects.jsx"));
const Progress = lazyScreen(() => import("./screens/Progress.jsx"));
const Profile = lazyScreen(() => import("./screens/Profile.jsx"));
const History = lazyScreen(() => import("./screens/History.jsx"));
const Reports = lazyScreen(() => import("./screens/Reports.jsx"));
const TeacherLive = lazyScreen(() => import("./screens/TeacherLive.jsx"));
const FigureCheck = lazyScreen(() => import("./screens/FigureCheck.jsx"));
const FigureReview = lazyScreen(() => import("./screens/FigureReview.jsx"));
const Presentation = lazyScreen(() => import("./screens/Presentation.jsx"));
const FamilyReport = lazyScreen(() => import("./screens/FamilyReport.jsx"));
const Founder = lazyScreen(() => import("./screens/Founder.jsx"));
const AdminGrowth = lazyScreen(() => import("./screens/AdminGrowth.jsx"));
const LivePlay = lazyScreen(() => import("./screens/LivePlay.jsx"));
const Plans = lazyScreen(() => import("./screens/Plans.jsx"));
const LiveJoin = lazyScreen(() => import("./screens/LivePlay.jsx"), "LiveJoin");
const STUDENT_SCREENS = [Setup, Test, Results, Review, Progress, Subjects, Profile, CustomPractice];

// Screens where the public-demo notice shows (never inside an exam, a live game or the school tools).
const LAUNCH_VIEWS = new Set(["home", "subjects", "setup", "progress", "friends", "profile", "login", "history", "results"]);

// A lazy screen shown instead of the app (admin, presentation, family report).
const whole = (screen) => <Suspense fallback={<Loading page label="Cargando…" />}>{screen}</Suspense>;

// A screen that throws must never leave a blank page: show a way back instead.
class ScreenBoundary extends Component {
  state = { failed: false, chunk: false };
  static getDerivedStateFromError(e) { return { failed: true, chunk: isChunkError(e) }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="frame">
        <div className="card cx-state">
          <Mascot pose="thinking" size={88} />
          <strong>No pudimos mostrar esta pantalla</strong>
          <span className="caption">Lo que ya respondiste está guardado en este dispositivo. Puede ser la conexión: prueba otra vez.</span>
          <div className="cx-state-actions">
            <button type="button" className="primary" onClick={() => (this.state.chunk ? window.location.reload() : this.setState({ failed: false }))}>Intentar otra vez</button>
            <button type="button" className="secondary" onClick={this.props.onHome}>Volver al inicio</button>
          </div>
        </div>
      </main>
    );
  }
}


// When the device loses the connection a slim strip says so; it goes away when the signal comes back.
function OfflineStrip() {
  const [off, setOff] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  useEffect(() => {
    const on = () => setOff(false), down = () => setOff(true);
    window.addEventListener("online", on); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", down); };
  }, []);
  if (!off) return null;
  return <p className="cx-offline" role="status">Sin conexión. Puedes seguir respondiendo; antes de entregar espera a que vuelva la señal.</p>;
}

// The student's unfinished attempt for this exam, across the whole exam and each area.
function findResumable(slug, exam) {
  const scopes = ["all", ...exam.sections.map((s) => s.name)];
  for (const scope of scopes) {
    const a = loadAttempt(slug, scope);
    if (a && !a.submittedAt) {
      const total = questionsFor(exam, scope).length;
      const left = a.durationSec ? a.durationSec - (Date.now() - a.startedAt) / 1000 : null;
      return { scope, mode: a.mode, answered: Object.keys(a.answers).length, total, left };
    }
  }
  return null;
}

// An assignment's attempt is saved apart from free practice on the same area.
// Ten questions spread over every area of the booklet, for the plan's "mixed areas" day.
const mixedKeys = (exam, n = 10) => {
  const per = Math.max(1, Math.ceil(n / Math.max(1, exam.sections.length)));
  return exam.sections.flatMap((s) => [...s.questions].sort(() => Math.random() - 0.5).slice(0, per).map((q) => q.key)).slice(0, n);
};

// A first practice (or «5 preguntas más») should feel quick: one question per area, drawn from the shorter half of
// each area (no long reading passage as the very first question). `skip`: keys already answered in this run of firsts.
const textLength = (q) => [q.stimulus_md, q.group?.passage_md, q.group?.stimulus_md, q.stem_md, ...(q.options ?? []).map((o) => o.text_md)]
  .reduce((n, t) => n + (typeof t === "string" ? t.replace(/<[^>]+>/g, "").length : 0), 0);
const quickKeys = (exam, n = 5, skip = new Set()) => {
  const picks = exam.sections.map((s) => {
    const fresh = s.questions.filter((q) => !skip.has(q.key)), whole = fresh.filter((q) => !looksCutOff(q) && !looksMisread(q));
    const pool = (whole.length ? whole : fresh).sort((a, b) => textLength(a) - textLength(b));
    const short = pool.slice(0, Math.max(1, Math.ceil(pool.length / 2)));
    return short.length ? short[Math.floor(Math.random() * short.length)] : null;
  }).filter(Boolean);
  // A booklet has four of the five tests: the promise is n questions, so the shortest left over complete them.
  const chosen = new Set(picks.map((q) => q.key));
  const rest = exam.questions.filter((q) => !skip.has(q.key) && !chosen.has(q.key) && !looksCutOff(q) && !looksMisread(q)).sort((a, b) => textLength(a) - textLength(b));
  while (picks.length < n && rest.length) picks.push(...rest.splice(Math.floor(Math.random() * Math.min(12, rest.length)), 1));
  // Shortest first: the first answer comes within seconds; the long reading passage comes last.
  return picks.sort((a, b) => textLength(a) - textLength(b)).slice(0, n).map((q) => q.key);
};

const storeScope = (a) => (a.assignmentId ? `asg-${a.assignmentId}` : a.repechaje ? "repechaje" : a.custom ? "custom" : a.scope);

const STUDENT_SIDE = "condor:student-side";
const FIRST_PRACTICE = "Primera práctica";
const MORE_PRACTICE = "5 preguntas más";
// Screens that cannot show anything without an open booklet.
const BOOKLET_VIEWS = new Set(["setup", "custom", "test", "results", "review"]);

// Amigos without an account: friends and parches live on the server, so they need one.
function FriendsSignIn({ onLogin }) {
  return (
    <section className="fr-screen">
      <ScreenHead title="Amigos" />
      <div className="card fr-empty">
        <Mascot size={80} pose="happy" idle />
        <div>
          <strong>Practica con tus amigos</strong>
          <span className="caption">Con una cuenta puedes agregar amigos, animarlos, llevar una racha juntos y armar un parche con misiones de la semana.</span>
        </div>
        <button type="button" className="primary" onClick={onLogin}>Entrar</button>
      </div>
    </section>
  );
}

export default function App() {
  const rootAuth = useAuth();
  // Demo mode: the student side is one invented student of 11 A; the teacher side is the school's coordinator.
  const demoStudent = rootAuth.demoStudent;
  const auth = useMemo(() => (demoStudent ? { ...rootAuth, profile: demoStudent.profile, user: { id: demoStudent.profile.id }, api: demoStudent.api } : rootAuth), [rootAuth, demoStudent]);
  const signedIn = auth.status === "ready";
  useEffect(() => preloadWhenIdle(STUDENT_SCREENS), []);
  const [assigned, setAssigned] = useState({ assignments: [], attempts: [], models: [] });
  const [myClasses, setMyClasses] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  // Questions and booklets the school holds back from students' free practice (reserved for a simulacro, migration 0021).
  const [hidden, setHidden] = useState(null);
  // The month's shared booklets (migration 0057): undefined while a student's is being read, null when there is none.
  // It is kept with its account: between signing in and the answer, the last account's (or nobody's) is not this one's.
  const studentUid = signedIn && !demoEnabled && auth.profile?.role === "student" ? auth.profile.id : null;
  const [monthOf, setMonthOf] = useState({ uid: null, set: undefined });
  const month = !studentUid || !auth.api?.bankMonth ? null : monthOf.uid === studentUid ? monthOf.set : undefined;
  // While an account is still being created nobody knows what it may open: every new student was refused here (2027-01-02).
  const monthReady = month !== undefined && auth.status !== "loading" && auth.status !== "needs-profile";
  const [exams, setExams] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [selected, setSelected] = useState(null); // { slug, exam, key, keyStatus, notes, figures }
  const [opening, setOpening] = useState(false);
  // A booklet opened in the background (the first one on entry, or a swap) shows no loader: only an open the
  // person asked for, or a screen that needs the booklet before it has arrived, says "Cargando cuadernillo…".
  const [openingQuiet, setOpeningQuiet] = useState(false);
  const [openError, setOpenError] = useState(null);
  // A student who scans a room's QR code lands on the join screen with the code filled in.
  const [joinCode] = useState(() => (typeof window !== "undefined" ? joinCodeFromHash(window.location.hash) : ""));
  const [view, setView] = useState(() => (joinCode ? "liveJoin" : demoEnabled || (typeof window !== "undefined" && window.location.hash.startsWith("#docente")) ? "teacher" : "home"));
  const [reviewStart, setReviewStart] = useState(0);
  const [reviewNumber, setReviewNumber] = useState(null);
  // What the home card asked for (area, mode), so "Reto del día" or "Simulacro completo" open set up that way.
  const [preset, setPreset] = useState(null);
  // Materias (tab "materias" or "tareas", or one subject open) and Progreso (resumen, logros, historial).
  const [subjectTab, setSubjectTab] = useState("materias");
  const [subjectId, setSubjectId] = useState(null);
  const [progressTab, setProgressTab] = useState("resumen");
  const [friendsTab, setFriendsTab] = useState("amigos");
  const [attempt, setAttempt] = useState(null);
  // Came from the landing's «Practicar gratis» (#empezar): straight into a first short practice once signed in.
  const [quickStart, setQuickStart] = useState(() => readQuickStart());
  useState(readQuickGoal);
  const [quickExam] = useState(() => readQuickExam());
  const quickExamTried = useRef(false);
  const [quickArea] = useState(() => readQuickArea());
  const [quickQuestion] = useState(() => readQuickQuestion());
  const quickAreaTried = useRef(false);
  // The founder's dashboard (#admin, #admin/personas…): only accounts in app_admins get data (migrations 0037, 0040).
  const [resultStep, setResultStep] = useState(null); // Resultados: screens/Results.jsx
  const [profileStep, setProfileStep] = useState(null); // Perfil: screens/Profile.jsx
  const [planStep, setPlanStep] = useState(null); // Planes: screens/Plans.jsx
  const [adminPage, setAdminPage] = useState(() => typeof window !== "undefined" && window.location.hash.startsWith("#admin"));
  // Growth pages by address (docs/growth/LEDGER.md): #admin/crecimiento (control room). Amigos (migration 0052):
  // #amigos, #amigos/agregar/<código> (a friend's link), #amigos/parches, #parche/<código> (a parche's invitation).
  const [hashNow, setHashNow] = useState(() => (typeof window !== "undefined" ? window.location.hash : ""));
  useEffect(() => { const on = () => setHashNow(window.location.hash); window.addEventListener("hashchange", on); return () => window.removeEventListener("hashchange", on); }, []);
  const friendsRoute = (() => {
    const clean = (c) => (c || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6) || null;
    const parts = hashNow.replace(/^#/, "").split("/");
    if (parts[0] === "parche") return { tab: "parches", join: clean(parts[1]) };
    if (parts[0] !== "amigos") return null;
    if (parts[1] === "agregar") return { tab: "amigos", add: clean(parts[2]) };
    if (parts[1] === "parche") return { tab: "parches", join: clean(parts[2]) };
    return { tab: parts[1] === "parches" ? "parches" : "amigos" };
  })();
  // #invitar: «Invita y estudia más» (migration 0053).
  useEffect(() => { if (hashNow === "#invitar") setView("invite"); else if (hashNow === "#planes") setView("plans"); }, [hashNow]);
  useEffect(() => {
    if (!friendsRoute) return;
    setFriendsTab(friendsRoute.tab);
    setView("friends");
  }, [hashNow]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = () => setAdminPage(window.location.hash.startsWith("#admin"));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  // Today's free-practice allowance (null until read). A run that is starting blocks a second start.
  const [quota, setQuota] = useState(null);
  const [sims, setSims] = useState(null); // the exams this student can open (lib/freeLimits.js examAccess)
  const [plusAt, setPlusAt] = useState(0); // Plus just started (screens/PlusPay.jsx): read again what this month opens
  const startingRef = useRef(false);
  const [theme, setTheme] = useState(() => currentTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Student guides: never open by themselves (Juan 2026-11-14). «?» opens the Ayuda list; a function there opens its
  // screen and shows its guide at that step. A screen can still ask for its own guide by name (the simulacro's «?»).
  const [studentTourOpen, setStudentTourOpen] = useState(null); // { id, start } | null
  const [studentHelp, setStudentHelp] = useState(false);
  const tourUid = auth.profile?.id ?? null;
  useEffect(() => {
    const ask = (e) => { if (e.detail) { setStudentHelp(false); setStudentTourOpen({ id: String(e.detail), start: 0 }); } else setStudentHelp(true); };
    window.addEventListener("condor:student-tour", ask);
    return () => window.removeEventListener("condor:student-tour", ask);
  }, []);
  const closeStudentTour = useCallback(() => {
    setStudentTourOpen((t) => { if (t) markTourSeen("estudiante", tourUid, t.id); return null; });
  }, [tourUid]);

  // Teachers and coordinators land in their panel when they sign in, not on the student home. Once they choose
  // «App de estudiante» in this tab, they stay there until the tab closes.
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || rootAuth.status !== "ready" || demoEnabled) return;
    landed.current = true;
    let stay = false;
    try { stay = sessionStorage.getItem(STUDENT_SIDE) === "1"; } catch { /* storage blocked */ }
    if (!stay && rootAuth.profile?.role && rootAuth.profile.role !== "student") setView((v) => (v === "home" ? "teacher" : v));
  }, [rootAuth.status, rootAuth.profile?.role]);

  // A student account that came back from Google with a teacher code (typed on the sign-in or from ?codigo=…)
  // becomes a teacher right away (migration 0035); if the code fails, Perfil shows why and lets them fix it.
  const [teacherCodeError, setTeacherCodeError] = useState(null);
  const redeeming = useRef(false);
  useEffect(() => {
    if (redeeming.current || demoEnabled || rootAuth.status !== "ready" || rootAuth.profile?.role !== "student" || !pendingTeacherCode()) return;
    redeeming.current = true;
    rootAuth.redeemTeacherCode(pendingTeacherCode())
      .then(() => setView("teacher"))
      .catch((e) => { setTeacherCodeError(claimMessage(e)); setView("profile"); });
  }, [rootAuth]);

  useEffect(() => {
    getJson("exams/index.json")
      .then((data) => setExams(data.exams))
      .catch((err) => {
        setExams([]);
        setLoadError(err.message);
      });
  }, []);

  // The index says whether a key and figures exist, so missing files are never requested.
  const fetchExam = useCallback(async (slug, keys = null) => {
    // Questions written by teachers come from the database, in the order of the assignment's keys.
    if (slug === TEACHER_SLUG) {
      if (!auth.api) throw new Error("Las preguntas de docentes necesitan una cuenta.");
      return teacherExam(keys ? await auth.api.teacherQuestionsByIds(keys) : await auth.api.teacherQuestions(), keys);
    }
    const entry = exams?.find((e) => e.slug === slug);
    if (!entry || entry.status === "proximamente") throw new Error("Ese cuadernillo todavía no está disponible.");
    // Students never download the key: answers come from the server one question at a time (lib/data.js reveal),
    // and their delivered attempts are graded there. Teachers and admins get the files (printing, scanning, reports).
    const staff = rootAuth.status === "ready" && rootAuth.profile?.role && rootAuth.profile.role !== "student";
    const optional = (p) => getJson(p).catch(() => null);
    const [raw, rawKey, rawFigures, rawSidecar, rawEnrich] = await Promise.all([
      getJson(`exams/${slug}.json`),
      entry.hasKey && (staff || !backendConfigured) ? optional(`exams/${slug}.key.json`) : null,
      entry.hasFigures ? getJson(`exams/${slug}.figures.json`) : null,
      entry.hasSidecar && (staff || !backendConfigured) ? optional(`exams/${slug}.sidecar.json`) : null,
      entry.hasEnrich ? optional(`exams/${slug}.enrich.json`) : null,
    ]);
    const parsed = parseExam(raw);
    const figures = linkFigures(parsed, parseFigureSpecs(rawFigures), rawFigures);
    const serverGraded = Boolean(entry.hasKey) && !rawKey;
    const bundle = {
      slug,
      exam: prepareExam(parsed, figures),
      key: serverGraded ? new Map() : parseKey(rawKey),
      serverGraded,
      keyStatus: entry.keyStatus ?? null,
      notes: parseKeyNotes(rawSidecar) ?? (serverGraded ? new Map() : null),
      enrich: rawEnrich?.questions ?? null,
      enrichMeta: rawEnrich ? { note: rawEnrich.note, estimated: rawEnrich.estimated } : null,
      figures,
    };
    // The school's own versions of questions (edited by its teachers) are laid over the shared bank. For a student
    // the changed answer comes from the server like any other.
    let versions = [];
    if (auth.api && auth.status === "ready") { try { versions = await auth.api.questionOverrides(slug); } catch { versions = []; } }
    if (serverGraded) versions = versions.map((v) => ({ ...v, answer: null, explanation: null }));
    return applyOverrides(bundle, versions);
  }, [exams, auth.api, auth.status, rootAuth.status, rootAuth.profile]);

  // What this month opens, asked again when a phone has little signal or the set changed (the 1st of each month).
  const askMonth = useCallback(async () => {
    if (!studentUid || !auth.api?.bankMonth) return null;
    // Six seconds a try: a phone with one bar can leave a request hanging for minutes. The first answer counts, even
    // one that arrives after its try was given up.
    const m = await new Promise((ok, no) => {
      const ask = () => auth.api.bankMonth().then((x) => ok(x ?? null));
      patiently(() => Promise.race([ask(), new Promise((_, late) => { setTimeout(() => late(new Error("slow")), 6000); })]), [600, 1400]).catch(no);
    });
    applyPlan(m?.plan);
    setMonthOf({ uid: studentUid, set: m });
    rememberMonth(studentUid, m);
    return m;
  }, [studentUid, auth.api]);
  const [refused, setRefused] = useState({ n: 0, slugs: [] }); // booklets that did not open on their own

  const openExam = useCallback(async (slug, keys = null, quiet = false) => {
    setOpenError(null);
    const entry = exams?.find((e) => e.slug === slug);
    if (slug !== TEACHER_SLUG && (!entry || entry.status === "proximamente")) return null;
    setOpening(true);
    setOpeningQuiet(quiet);
    try {
      const next = await fetchExam(slug, keys);
      setSelected(next);
      return next;
    } catch (err) {
      // Nobody asked for this one: no message. The booklet opened at the start tries again by itself.
      if (quiet) { setRefused((r) => ({ n: r.n + 1, slugs: [...r.slugs, slug] })); if (err?.code === "month_set") askMonth().catch(() => {}); }
      else setOpenError(openMessage(err));
      return null;
    } finally {
      setOpening(false);
    }
  }, [exams, fetchExam, askMonth]);

  // Grading on the server (students): the answers the server reveals are laid over the open booklet.
  const revealKeys = useCallback(async (slug, keys, extra = {}) => {
    const r = await reveal({ slug, keys, ...extra });
    setSelected((b) => (b && b.slug === slug ? withRevealed(b, r) : b));
    return r;
  }, []);
  const revealOne = useCallback(async (k) => {
    if (!selected?.serverGraded) return null;
    const r = await revealKeys(selected.slug, [k]);
    return r.answers?.[k] ?? null;
  }, [selected?.serverGraded, selected?.slug, revealKeys]);

  // Coming back from Google the page reloads on Inicio. A first-time account (no profile yet) goes straight to the
  // "Casi listo" form; one that just signed in lands on the profile, so the sign-in is visibly done.
  useEffect(() => {
    if (auth.status === "needs-profile" && view !== "login") { setView("login"); return; }
    if (auth.status === "ready") {
      let pending = false;
      try { pending = sessionStorage.getItem("icfes-login-pending") === "1"; sessionStorage.removeItem("icfes-login-pending"); } catch { /* blocked */ }
      // Students land on Inicio (the main menu, Juan 2026-11-18: a random first question confused people); staff on
      // their profile.
      if (pending && view === "home" && !quickStart && auth.profile?.role !== "student") setView("profile");
    }
  }, [auth.status]); // eslint-disable-line react-hooks/exhaustive-deps


  useEffect(() => {
    if (!studentUid || !auth.api?.bankMonth) return undefined;
    let live = true;
    const warm = warmMonth(studentUid);
    if (warm) setMonthOf({ uid: studentUid, set: warm });
    // Without an answer after all the tries the whole catalog is offered: the server still decides what opens.
    askMonth().catch(() => { if (live) setMonthOf((m) => (m.uid === studentUid && m.set !== undefined ? m : { uid: studentUid, set: null })); });
    return () => { live = false; };
  }, [studentUid, auth.api, askMonth, plusAt]);

  // Open a booklet once the index is known: the one with an unfinished attempt in this browser, else one at random
  // among those the student has used least, preferring one that has Inglés (the 1ra booklets have none). It used to be
  // the first in the catalog, so everyone always got the same booklet (ICFES-2014) and S11-A, B, C… never came up.
  useEffect(() => {
    const all = monthExams(exams, month).filter((e) => e.status !== "proximamente");
    if (!monthReady || !all.length || selected || opening || refused.n > 5 || tokenFromHash(window.location.hash)) return undefined;
    const rest = all.filter((e) => !refused.slugs.includes(e.slug));
    const open = rest.length ? rest : all;
    const resume = unfinishedSlug();
    const history = loadHistory();
    const slug = (resume && open.some((e) => e.slug === resume) ? resume : null)
      ?? pickBooklet(open, history, { area: "Inglés" }) ?? pickBooklet(open, history) ?? open[0].slug;
    const wait = setTimeout(() => openExam(slug, null, true), refused.n ? 400 * 2 ** refused.n : 0);
    return () => clearTimeout(wait);
  }, [exams, month, monthReady, selected, opening, refused, openExam]);

  // A booklet the school hid is not left open for free practice: the first visible one opens instead.
  useEffect(() => {
    if (!hidden || !selected || opening || attempt?.assignmentId || !hidden.slugs.has(selected.slug)) return;
    const next = monthExams(exams, month).find((e) => e.status !== "proximamente" && !hidden.slugs.has(e.slug));
    if (next) openExam(next.slug, null, true);
  }, [hidden, selected, opening, attempt, exams, month, openExam]);

  // Keep an attempt in this browser so a reload does not lose answers.
  // Attempts opened from history or reports are read-only and are never written back.
  useEffect(() => {
    if (attempt && !attempt.readOnly) saveAttempt(attempt.slug, storeScope(attempt), attempt);
  }, [attempt]);

  // Growth funnel: a finished practice or simulacro (once per attempt).
  const doneSent = useRef(new Set());
  useEffect(() => {
    if (view !== "results" || !attempt?.submittedAt || attempt.readOnly || demoEnabled || doneSent.current.has(attempt.startedAt)) return;
    doneSent.current.add(attempt.startedAt);
    notePracticeDone({ mode: attempt.mode, n: Object.keys(attempt.answers ?? {}).length });
  }, [view, attempt]);

  // The demo's group practice uses real questions of the open booklet.
  useEffect(() => {
    if (!demoEnabled || !selected || selected.slug === TEACHER_SLUG) return;
    const sec = selected.exam.sections.find((x) => x.name === "Lectura crítica") ?? selected.exam.sections[0];
    if (sec) setDemoSample({ slug: selected.slug, keys: sec.questions.slice(0, 8).map((q) => q.key), area: sec.name });
  }, [selected]);

  // Usage statistics (migration 0037): this visit, and every question answered with an account.
  useEffect(() => { if (!demoEnabled) { trackVisit("app"); registerServiceWorker(); } }, []);
  useEffect(() => { if (signedIn && !demoEnabled) { trackVisit("signin"); onSignedIn(auth.profile); } }, [signedIn]); // eslint-disable-line react-hooks/exhaustive-deps
  const answersSeen = useRef(new Map());
  useEffect(() => {
    if (!signedIn || demoEnabled || !attempt || attempt.readOnly || !selected || selected.slug !== attempt.slug) return;
    const rows = answerChanges(attempt, questionsForAttempt(selected.exam, attempt), selected.key, answersSeen.current);
    for (const row of rows) logAnswer(row);
    if (rows.length) noteAnswered(rows.length);
  }, [signedIn, attempt, selected]);

  // Second chance: the questions this student missed before and has not answered right since.
  const pendingKeys = (slug, exam) => {
    const valid = new Set(exam.questions.map((q) => q.key));
    return pendingMisses(loadHistory(), slug).filter((k) => valid.has(k));
  };
  const startRepechaje = async (missed) => {
    const keys = await allowReviews(missed);
    if (!keys?.length) return;
    clearAttempt(selected.slug, "repechaje");
    setAttempt({
      slug: selected.slug, scope: "all", keys: repechajeKeys(keys), repechaje: true, mode: "practice", durationSec: null,
      startedAt: Date.now(), answers: {}, flags: {}, checked: {}, xp: 0, current: 0, submittedAt: null, auto: false,
    });
    setView("test");
  };

  // A practice made of chosen questions: "Práctica a medida", the error notebook or the ones missed in a live game.
  // `opts`: { label, mode, perQuestionSec }. Timed = the booklet's time for those questions, or a fixed time per question.
  const startKeys = async (slug, keys, opts = {}) => {
    const sel = selected?.slug === slug && slug !== TEACHER_SLUG ? selected : await openExam(slug, slug === TEACHER_SLUG ? keys : null);
    if (!sel || keys.length === 0) return;
    // A practice made of chosen questions counts against today's allowance too (a teacher's assignment does not).
    // It is not trimmed: the student is asked to choose fewer when the day's allowance is short.
    // Mistakes have their own daily count instead (lib/freeLimits.js).
    if (opts.review) {
      keys = await allowReviews(keys);
      if (!keys?.length) return;
    } else if (slug !== TEACHER_SLUG) {
      const left = await readQuota();
      if (left.remaining < keys.length) {
        return left.remaining > 0 ? setOpenError(`Hoy te quedan ${left.remaining} preguntas de práctica. Elige hasta ${left.remaining}.`) : outOf("Hoy ya usaste tus preguntas de práctica. Vuelve mañana o invita amigos para tener más.", !left.plus);
      }
      setQuota(await takeQuota(keys.length));
    }
    const mode = opts.mode === "timed" ? "timed" : "practice";
    const qs = questionsForAttempt(sel.exam, { scope: "all", keys });
    clearAttempt(slug, "custom");
    setAttempt({
      slug, scope: "all", keys, custom: { label: opts.label || "Práctica a medida", ...(opts.review ? { review: true } : {}), ...(opts.condor ? { condor: opts.condor.id, kind: opts.condor.kind, area: opts.condor.area ?? null } : {}) }, mode,
      durationSec: mode === "timed" ? (opts.perQuestionSec ? opts.perQuestionSec * qs.length : timedSeconds(qs)) : null,
      startedAt: Date.now(), answers: {}, flags: {}, checked: {}, xp: 0, current: 0, submittedAt: null, auto: false,
    });
    setView("test");
  };

  // Today's free-practice allowance: the server's count when signed in, this browser's otherwise (or if it can't be reached).
  const readQuota = useCallback(async () => {
    if (signedIn && auth.api) {
      try { return await auth.api.practiceQuota(); } catch { /* fall back to this browser */ }
    }
    return localQuota();
  }, [signedIn, auth.api]);
  const takeQuota = async (want) => {
    if (signedIn && auth.api) {
      try { return await auth.api.takePracticeQuestions(want); } catch { /* fall back to this browser */ }
    }
    return spendLocal(want);
  };
  // Exams (migration 0062): half of one, once, for free; Plus opens whole ones each month, and friends earn more. Staff
  // are never limited, and a member the server cannot confirm now is not left outside.
  const staff = signedIn && auth.profile?.role && auth.profile.role !== "student";
  const readSims = useCallback(async () => {
    if (staff) return null;
    if (signedIn && auth.api && !demoEnabled) { try { return await auth.api.simulacroQuota(); } catch { return null; } }
    return localSimulacros();
  }, [signedIn, staff, auth.api]);
  const takeSimulacro = async (slug) => {
    if (staff) return { granted: true };
    if (signedIn && auth.api) {
      try { return await auth.api.takeSimulacro(slug); } catch { if (quota?.plus) return { granted: true }; }
    }
    return takeLocalSimulacro(slug);
  };
  // When the day's questions or the month's simulacros run out: the way to get more.
  const outOf = (text, plus = false) => setOpenError(<InviteNudge text={text} onInvite={() => { setOpenError(null); go(signedIn ? "invite" : "login"); }} onPlus={plus ? () => { setOpenError(null); go("plans"); } : null} />);
  // The free plan reviews a few mistakes a day; Plus, all of them.
  const toolsWith = (q) => hasTools({ signedIn, role: auth.profile?.role, quota: demoEnabled ? { plus: false } : q });
  const allowReviews = async (keys) => {
    if (toolsWith(await readQuota()) !== false) return keys;
    const some = keys.slice(0, reviewsLeft());
    if (some.length) spendReviews(some.length);
    else setOpenError(<InviteNudge text={`Hoy ya repasaste ${FREE_REVIEWS} errores. Mañana puedes repasar otros ${FREE_REVIEWS}; con Plus, todos.`} onPlus={() => { setOpenError(null); go("plans"); }} />);
    return some;
  };
  const freePlan = toolsWith(quota) === false;
  const reviewLeft = freePlan ? reviewsLeft() : null;
  useEffect(() => {
    if (view === "setup" || view === "home" || view === "custom" || view === "progress") readQuota().then(setQuota).catch(() => null);
    if (view === "setup" || view === "home" || view === "progress" || view === "results") readSims().then(setSims).catch(() => null);
  }, [view, readQuota, readSims]);

  // Free practice: the questions are drawn at random from the booklet, within today's allowance, and shown in a random
  // order (areas keep the order the student chose). The booklet's name is not shown in the run. A full simulacro
  // (timed, whole booklet) keeps its own questions: its score needs both sessions in full, and it is not counted.
  const startAttempt = async (scope, mode, order, count = null) => {
    if (startingRef.current) return;
    const free = withoutHidden(selected.exam, hidden, selected.slug);
    const pool = questionsFor(free, scope);
    if (free.held && pool.length === 0) return setOpenError("Tu colegio reservó estas preguntas para un simulacro. Elige otro cuadernillo.");
    const simulacro = mode === "timed" && scope === "all";
    let drawn = null;
    if (simulacro) {
      startingRef.current = true;
      try {
        const sim = await takeSimulacro(selected.slug);
        if (!sim.granted) {
          setSims(sim);
          return outOf(sim.plus ? `Ya hiciste tus ${PLUS_EXAMS} simulacros de este mes. El día 1 se abren otros.`
            : `Ya usaste tu medio simulacro gratis. Con Plus son ${PLUS_EXAMS} completos al mes; cada amigo que invites te da uno.`, !sim.plus);
        }
      } finally {
        startingRef.current = false;
      }
    }
    if (!simulacro) {
      startingRef.current = true;
      try {
        const took = await takeQuota(count ? Math.min(count, pool.length) : pool.length);
        if (took.granted === 0) return outOf("Hoy ya usaste tus preguntas de práctica. Vuelve mañana o invita amigos para tener más.", !took.plus);
        setQuota(took);
        drawn = drawPractice(pool, took.granted, { areaOrder: scope === "all" ? order : null, seed: randomSeed() });
      } finally {
        startingRef.current = false;
      }
    }
    const questions = drawn ? drawn.questions : questionsFor(free, scope);
    clearAttempt(selected.slug, scope);
    setAttempt({
      slug: selected.slug,
      scope,
      // Held-back questions leave the set; a drawn run lists the questions it covers, in the order it shows them.
      ...(drawn || free.less ? { keys: drawn ? drawn.keys : orderQuestions(questions, scope === "all" ? order : null).map((q) => q.key) } : {}),
      mode,
      durationSec: mode === "timed" ? timedSeconds(questions) : null,
      startedAt: Date.now(),
      order: scope === "all" ? order : undefined,
      answers: {},
      flags: {},
      checked: {},
      xp: 0,
      current: 0,
      submittedAt: null,
      auto: false,
    });
    setView("test");
  };

  // The student's tasks and the attempts they already delivered (only with an account).
  const [assignedReady, setAssignedReady] = useState(false); // until then nobody knows whether there are tasks
  const loadAssigned = useCallback(async () => {
    if (!signedIn) return setAssigned({ assignments: [], attempts: [] });
    try {
      // Roster rows a teacher typed with another spelling of the email are linked to this account (migration 0010).
      await auth.api.linkRoster();
      const [assignments, attempts, models, classes] = await Promise.all([auth.api.listAssignments(), auth.api.myAttempts(), auth.api.gradingModels().catch(() => []),
        Promise.resolve(auth.api.studentClasses?.()).catch(() => null)]);
      setAssigned({ assignments, attempts, models }); setMyClasses(classes ?? null);
      if (auth.profile?.role === "student") auth.api.hiddenQuestions?.().then((rows) => setHidden(hiddenFor(rows ?? [])), () => setHidden(null));
      // Anuncios of the student's classes (migration 0026); none before it runs.
      auth.api.listAnnouncements?.().then((rows) => setAnnouncements(rows ?? []), () => setAnnouncements([]));
    } catch {
      setAssigned({ assignments: [], attempts: [] });
    }
    setAssignedReady(true);
  }, [signedIn, auth.api]);
  useEffect(() => { loadAssigned(); }, [loadAssigned]);

  // Terms acceptance: with an account, nothing opens until the current version is accepted.
  // null = still asking; a failed read does not lock anyone out (the check repeats on the next sign-in).
  const [live, setLive] = useState(null);
  // Live games of the student's classes, open now or programmed (migration 0025). Checked again every 30 s on Inicio,
  // so a programmed game turns into "Entrar" when its time comes.
  const [liveGames, setLiveGames] = useState([]);
  const [liveCode, setLiveCode] = useState("");
  useEffect(() => {
    if (!signedIn || view !== "home" || !auth.api?.studentLiveGames) return undefined;
    let alive = true;
    const load = () => auth.api.studentLiveGames().then((rows) => { if (alive) setLiveGames(rows ?? []); }, () => {});
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [signedIn, view, auth.api]);
  const joinGame = async (g) => {
    const nickname = (auth.profile?.full_name || auth.profile?.email || "Estudiante").split(" ")[0];
    try {
      const row = await auth.api.liveJoin(g.code, nickname);
      setLive({ row, nickname });
      setView("livePlay");
    } catch {
      // The join screen explains what went wrong and lets the student try again.
      setLiveCode(g.code);
      setView("liveJoin");
    }
  };
  const [consents, setConsents] = useState(null);
  useEffect(() => {
    if (!signedIn) return setConsents(null);
    const uid = auth.profile?.id;
    if (warmTerms(uid, CONSENT_VERSION)) return setConsents([{ kind: "terms", version: CONSENT_VERSION }]);
    auth.api.myConsents().then((rows) => { if (!needsTerms(rows)) rememberTerms(uid, CONSENT_VERSION); setConsents(rows); }).catch(() => setConsents([{ kind: "terms", version: CONSENT_VERSION }]));
  }, [signedIn, auth.api]);

  // «Practicar gratis» from the landing: once there is an account, a booklet open and the terms accepted, five
  // questions (one per area) start right away, no menus in between.
  useEffect(() => {
    if (!quickStart || !signedIn || !selected || opening || attempt || consents === null || needsTerms(consents)) return;
    // From a page about an exam that is not in this month's set: say so and show what is open.
    if (quickExam && limited(month) && !month.slugs.includes(quickExam)) {
      setQuickStart(false);
      clearQuickStart();
      setOpenError(LIMIT_MESSAGES.month_set);
      setView("setup");
      return;
    }
    // From a past-exam page: that booklet, ready to present whole with time (if it is in the catalog).
    if (quickExam && (selected.slug === quickExam || !quickExamTried.current) && exams?.some((e) => e.slug === quickExam && e.status !== "proximamente")) {
      if (selected.slug !== quickExam && !quickExamTried.current) { quickExamTried.current = true; openExam(quickExam); return; }
      setQuickStart(false);
      clearQuickStart();
      // A question a friend shared: it first, then four more mixed ones. A question hidden by the school is skipped.
      const open = withoutHidden(selected.exam, hidden, selected.slug);
      if (quickQuestion && open.sections.some((s) => s.questions.some((qq) => qq.key === quickQuestion))) {
        const rest = mixedKeys(open, 6).filter((k) => k !== quickQuestion).slice(0, 4);
        startKeys(selected.slug, [quickQuestion, ...rest], { label: FIRST_PRACTICE, mode: "practice" });
        return;
      }
      // From a past exam's test page (…&area=<slug>): that test of the booklet, with time.
      const areaName = quickArea ? selected.exam.sections.find((s) => testOf(s.name)?.id === quickArea)?.name : null;
      setPreset({ scope: areaName ?? "all", mode: "timed" });
      setView("setup");
      return;
    }
    // From an area card on the landing: that test's practice screen (the person picks how many and starts; no question
    // opens by itself). If the open booklet has none (Inglés is only in Sesión 2), a booklet that has it opens first.
    if (quickArea && selected.slug !== TEACHER_SLUG) {
      const hasArea = (names) => (names ?? []).some((n) => testOf(n)?.id === quickArea);
      if (!hasArea(selected.exam.sections.map((s) => s.name)) && !quickAreaTried.current) {
        quickAreaTried.current = true;
        const pool = monthExams(exams, month).filter((e) => e.status !== "proximamente" && /^S11-/.test(e.slug) && hasArea(e.sections));
        if (pool.length) { openExam(pool[Math.floor(Math.random() * pool.length)].slug); return; }
      }
      const sec = withoutHidden(selected.exam, hidden, selected.slug).sections.find((s) => testOf(s.name)?.id === quickArea);
      if (sec) {
        setQuickStart(false);
        clearQuickStart();
        setPreset({ scope: sec.name, mode: "practice" });
        setView("setup");
        return;
      }
    }
    // Plain «Practicar gratis» / «Entrar»: Inicio, the main menu. No question opens by itself (Juan 2026-11-18); a
    // first-time visitor is offered the tutorial there and «Tu primera práctica» is one tap away.
    setQuickStart(false);
    clearQuickStart();
  }, [quickStart, quickExam, quickArea, quickQuestion, exams, signedIn, selected, opening, attempt, consents]); // eslint-disable-line react-hooks/exhaustive-deps

  // Profesor Cóndor's tasks (students with no teacher, lib/condorTeacher.js). A review brings its own keys; an area or
  // a mix draws them from the booklet already open when it can (no extra download against the bank limits), else from
  // the one answered least. A simulacro goes to the usual setup. Practice questions count against today's allowance.
  const startCondor = async (a) => {
    const t = a.condor;
    if (!t || t.kind === "preview") return;
    if (t.kind === "simulacro") { setPreset({ scope: "all", mode: "timed" }); return setView("setup"); }
    const left = await readQuota();
    if (left.remaining <= 0) return outOf("Hoy ya usaste tus preguntas de práctica. Cóndor te deja la tarea lista para mañana.", !left.plus);
    const set = month === undefined ? await askMonth().catch(() => null) : month;
    const count = Math.min(t.count ?? 10, left.remaining);
    const opts = { label: a.title, mode: t.mode, condor: t };
    if (t.kind === "review") return startKeys(t.slug, t.keys.slice(0, count), opts);
    const history = loadHistory();
    const slugs = bookletsFor(t, monthExams(studentExams, set), history, selected?.slug ?? null).slice(0, 2);
    let opened = false;
    for (const slug of slugs) {
      const sel = selected?.slug === slug ? selected : await openExam(slug, null, true);
      if (!sel) continue;
      opened = true;
      const items = bankItems(withoutHidden(sel.exam, hidden, slug), { enrich: sel.enrich, key: sel.key, notes: sel.notes });
      const keys = condorKeys(t, items, history, slug, { graded: sel.serverGraded, count });
      if (keys.length) return startKeys(slug, keys, opts);
    }
    if (!opened) return setOpenError("No pudimos abrir las preguntas de esta tarea. Revisa tu internet e inténtalo otra vez.");
    setOpenError("Ya respondiste casi todas las preguntas de esta área en tus cuadernillos. Prueba un simulacro o el repaso de errores.");
  };

  const startAssigned = async (a) => {
    if (a.condor) return startCondor(a);
    if (a.delivery === "paper") return; // answered on the printed sheet, never in the app
    const sel = await openExam(a.exam_slug, a.question_keys);
    if (!sel) return;
    const saved = loadAttempt(a.exam_slug, `asg-${a.id}`);
    if (saved && !saved.submittedAt) {
      setAttempt(saved);
      return setView("test");
    }
    const base = attemptForAssignment(a, [], Date.now());
    const questions = questionsForAttempt(sel.exam, base);
    // The teacher's grading model may lower the XP of repeat attempts (power law); the attempt number is the next one.
    const model = resolveModel(assigned.models, { assignmentId: a.id, courseId: a.course_id, schoolId: auth.profile?.school_id }).model;
    const attemptNo = assigned.attempts.filter((x) => x.assignment_id === a.id && x.submitted_at).length + 1;
    setAttempt({ ...attemptForAssignment(a, questions), attemptNo, xpFactor: xpFactor(model, attemptNo) });
    setView("test");
  };

  // A delivered assignment opens on its own results (latest attempt), read-only: the report, the review of every
  // question and, if the teacher allows it, the right answers. Nothing is recorded again.
  const openAssignedResult = async (a) => {
    if (a.condor) { const e = loadHistory().find((h) => h.id === a.historyId); if (e) openFromHistory(e); return; }
    const rows = assigned.attempts.filter((x) => x.assignment_id === a.id && x.submitted_at)
      .sort((x, y) => new Date(x.submitted_at) - new Date(y.submitted_at));
    const r = rows[rows.length - 1];
    if (!r) return;
    const sel = await openExam(a.exam_slug ?? r.exam_slug, a.question_keys);
    if (!sel) return;
    const started = Date.parse(r.started_at ?? r.submitted_at);
    setAttempt({
      ...attemptForAssignment(a, [], started),
      mode: r.mode ?? kindMode(a.kind), answers: r.answers ?? {}, times: r.times ?? {}, hintsUsed: r.activity?.hints ?? {},
      changes: r.activity?.changes ?? {}, submittedAt: Date.parse(r.submitted_at), attemptNo: rows.length,
      readOnly: true, synced: true, from: "assigned",
    });
    setReviewNumber(null);
    setView("results");
  };

  // Server grading of a delivered attempt: the server returns a sealed score (the database keeps only that one) and,
  // for free practice, the answers. An assignment's answers are asked for again once the attempt is saved, so they
  // follow the teacher's rule (after delivering, after closing, never).
  const gradingRef = useRef(null);
  const sameAttempt = (a, started) => a && a.startedAt === started;
  useEffect(() => {
    if (!attempt || attempt.readOnly || !attempt.submittedAt || attempt.receipt || attempt.graded) return;
    if (!selected?.serverGraded || selected.slug !== attempt.slug || gradingRef.current === attempt.startedAt) return;
    gradingRef.current = attempt.startedAt;
    const started = attempt.startedAt;
    const keys = questionsForAttempt(selected.exam, attempt).map((q) => q.key);
    patiently(() => revealKeys(attempt.slug, keys, { answers: attempt.answers, submit: { client_id: String(started), assignment_id: attempt.assignmentId ?? null } }))
      .then((r) => setAttempt((a) => (sameAttempt(a, started) ? { ...a, receipt: r.receipt ?? null, graded: !a.assignmentId || !signedIn, gradeFailed: !r.receipt } : a)))
      .catch((err) => setAttempt((a) => (sameAttempt(a, started) ? { ...a, graded: true, gradeFailed: true, ungraded: err?.limit ? err.message : "No hubo conexión para calificar." } : a)));
  }, [attempt, selected, revealKeys, signedIn]);
  const gradeAgain = useCallback(() => {
    gradingRef.current = null;
    setAttempt((a) => (a?.ungraded ? { ...a, ungraded: null, graded: false, gradeFailed: false, synced: false } : a));
  }, []);

  // A delivered attempt is saved to the backend once (a retry with the same id replaces it, never duplicates).
  // Without a connection it is tried again when the signal comes back, or after a while.
  const [saveTry, setSaveTry] = useState(0);
  const savingRef = useRef(null);
  useEffect(() => {
    if (!signedIn || !attempt || attempt.readOnly || !attempt.submittedAt || attempt.synced) return;
    if (!selected || selected.slug !== attempt.slug) return;
    if (selected.serverGraded && !attempt.receipt && !attempt.gradeFailed) return;
    const started = attempt.startedAt;
    const turn = `${started}:${saveTry}:${attempt.receipt ? 1 : 0}`;
    if (savingRef.current === turn) return;
    savingRef.current = turn;
    const row = { ...attemptRow(attempt, questionsForAttempt(selected.exam, attempt), selected.key, selected.keyStatus), receipt: attempt.receipt ?? null };
    const after = () => {
      setAttempt((a) => (sameAttempt(a, started) ? { ...a, synced: true } : a));
      loadAssigned();
      if (selected.serverGraded && attempt.assignmentId && !attempt.graded) {
        const keys = questionsForAttempt(selected.exam, attempt).map((q) => q.key);
        revealKeys(attempt.slug, keys).catch(() => null).finally(() => setAttempt((a) => (sameAttempt(a, started) ? { ...a, graded: true } : a)));
      }
    };
    auth.api
      .uploadAttempt(row, auth.profile.id)
      .then(after)
      .catch(() => {
        setAttempt((a) => (sameAttempt(a, started) && !a.graded ? { ...a, graded: true } : a));
        setTimeout(() => setSaveTry((n) => n + 1), Math.min(60e3, 5000 * 2 ** saveTry));
      });
  }, [signedIn, attempt, selected, auth.api, auth.profile, loadAssigned, revealKeys, saveTry]);
  useEffect(() => {
    const on = () => { gradeAgain(); setSaveTry((n) => n + 1); };
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [gradeAgain]);

  // Reopened attempts (history, assigned results, reports): ask the server for the answers of their questions.
  const reviewRef = useRef(null);
  useEffect(() => {
    if (!attempt?.readOnly || !selected?.serverGraded || selected.slug !== attempt.slug) return;
    if (reviewRef.current === `${attempt.slug}:${attempt.startedAt}`) return;
    const keys = questionsForAttempt(selected.exam, attempt).map((q) => q.key).filter((k) => !selected.key?.has(k));
    reviewRef.current = `${attempt.slug}:${attempt.startedAt}`;
    if (keys.length) revealKeys(attempt.slug, keys).catch(() => null);
  }, [attempt, selected, revealKeys]);

  const resume = (saved) => {
    setAttempt(saved);
    setView(saved.submittedAt ? "results" : "test");
  };

  const submit = useCallback(({ auto }) => {
    // A late auto-submit (timer) after the student already left must not open an empty results screen.
    setAttempt((a) => (a && !a.submittedAt ? { ...a, submittedAt: Date.now(), auto } : a));
    setView((v) => (v === "test" ? "results" : v));
  }, []);

  // "Mis simulacros": reopen a finished attempt on its results, exactly as it was delivered.
  const openFromHistory = (entry) => {
    if (!entry.snapshot) return;
    setAttempt({ ...entry.snapshot, checked: {}, current: 0, durationSec: null, readOnly: true, from: "history" });
    setReviewNumber(null);
    setView("results");
    openExam(entry.snapshot.slug);
  };

  // "Mis reportes": open the reported question in review. It has no answers, only the key and the explanation.
  const openFromReport = (report) => {
    if (!report.slug) return;
    const now = Date.now();
    setAttempt({
      slug: report.slug, scope: "all", mode: "practice", answers: {}, flags: {}, checked: {}, xp: 0, current: 0,
      startedAt: now, submittedAt: now, auto: false, durationSec: null, readOnly: true, from: "reports",
    });
    setReviewNumber(report.number);
    setView("review");
    openExam(report.slug);
  };

  const goHome = () => {
    setView("home");
    setAttempt(null);
    setLive(null);
  };

  useEffect(() => { if (view !== "plans") setPlanStep(null); if (view !== "profile") setProfileStep(null); }, [view]); // these always open on their first screen
  useEffect(() => setResultStep(null), [attempt?.startedAt]); // kept while reviewing a question, new with each attempt
  // The phone's Back button goes to the screen before (lib/backButton.js). Leaving an exam that way keeps it to be
  // finished later, like its own X; a screen whose exam is no longer open becomes Inicio.
  useBackButton({ view, ...(view === "subjects" ? { subjectTab, subjectId } : view === "progress" ? { progressTab } : view === "friends" ? { friendsTab } : view === "plans" ? { planStep } : view === "profile" ? { profileStep } : view === "results" ? { resultStep } : {}) }, (to) => {
    const done = to.view === "results" || to.view === "review";
    const lost = done ? !attempt?.submittedAt : to.view === "test" ? !attempt || attempt.submittedAt : to.view === "livePlay" ? !live : false;
    if (view === "test" || lost) setAttempt(null);
    if (view === "livePlay") setLive(null);
    if ("subjectTab" in to) { setSubjectTab(to.subjectTab); setSubjectId(to.subjectId); }
    if ("progressTab" in to) setProgressTab(to.progressTab);
    if ("friendsTab" in to) setFriendsTab(to.friendsTab);
    if ("planStep" in to) setPlanStep(to.planStep);
    if ("profileStep" in to) setProfileStep(to.profileStep);
    if ("resultStep" in to) setResultStep(to.resultStep);
    setView(lost ? "home" : to.view);
  }, view === "teacher" || adminPage);
  // Off its screen the address is gone, so opening the same link again (#planes…) works.
  useEffect(() => { if (hashNow && !window.location.hash) setHashNow(""); }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  // Presentation for schools (not in the navigation): open the app with #presentacion.
  if (typeof window !== "undefined" && window.location.hash.startsWith("#presentacion")) {
    return whole(<Presentation onExit={() => { window.location.hash = ""; window.location.reload(); }} />);
  }
  // Dev check of the figure engine kinds (not in the navigation): open the app with #figuras.
  if (typeof window !== "undefined" && window.location.hash === "#figuras") return whole(<FigureCheck />);
  // A family opens a report link with no account: only the report is shown, nothing else loads.
  const familyToken = typeof window !== "undefined" ? tokenFromHash(window.location.hash) : null;
  if (familyToken && auth.api) return whole(<FamilyReport api={auth.api} token={familyToken} />);
  // Internal review of every figure spec (not in the student navigation).
  if (typeof window !== "undefined" && window.location.hash === "#revision-figuras") return whole(<FigureReview />);
  if (signedIn && consents === null) return <Loading page label="Cargando…" />;
  if (signedIn && needsTerms(consents)) {
    return (
      <Consent
        name={(auth.profile?.full_name || "").trim().split(/\s+/)[0] || null}
        staff={Boolean(auth.profile?.role) && auth.profile.role !== "student"}
        again={(consents ?? []).some((c) => c.kind === "terms")}
        personal={!auth.profile?.school_id}
        onSignOut={auth.signOut}
        onAccept={async (tutorial) => {
          await auth.api.acceptConsent(auth.profile.id, "terms", CONSENT_VERSION);
          noteConsent(); rememberTerms(auth.profile.id, CONSENT_VERSION);
          if (tutorial) setStudentTourOpen({ id: "inicio", start: 0 });
          setConsents([...(consents ?? []), { kind: "terms", version: CONSENT_VERSION }]);
        }}
      />
    );
  }
  if (adminPage && signedIn && !demoEnabled && hashNow.startsWith("#admin/crecimiento")) return whole(<AdminGrowth onExit={() => { history.replaceState(null, "", window.location.pathname); setAdminPage(false); }} />);
  if (adminPage && signedIn && !demoEnabled) return whole(<Founder onExit={() => { history.replaceState(null, "", window.location.pathname); setAdminPage(false); }} />);
  if (exams === null) return <Loading page label="Cargando…" />;

  const questions = selected && attempt ? questionsForAttempt(selected.exam, attempt) : [];
  // What a student may pick for free practice: booklets the school hid are not offered.
  // Only what this month's set lets them open, too.
  const studentExams = monthExams(exams, month).filter((e) => !hidden?.slugs.has(e.slug));
  // Profesor Cóndor: only for a student no teacher has tasks for (no classes, no assignments). Recomputed when the
  // student comes back to a screen that shows tasks, so a finished practice is ticked off.
  const condorOn = signedIn && assignedReady && auth.profile?.role === "student" && !(myClasses?.length) && !assigned.assignments.length;
  // (Not a hook: the screens above return early. Only computed on Inicio and Materias, and cheap.)
  const condor = (() => {
    if (!condorOn || !["home", "subjects"].includes(view)) return null;
    const history = loadHistory();
    const goal = loadGoal();
    const day = condorDay({ goal, history, exams: studentExams, daysLeft: daysUntil(goal.examDate), preferSlug: selected?.slug ?? null, simulacros: examAccess(sims) !== "locked" });
    return { ...day, goal, rows: condorTaskRows(day, history) };
  })();
  const practiceExam = selected ? withoutHidden(selected.exam, hidden, selected.slug) : null;
  // Answers of an assigned attempt can be held back by the teacher (until the assignment closes, or for good).
  const assignedOf = attempt?.assignmentId ? assigned.assignments.find((a) => a.id === attempt.assignmentId) : null;
  const locked = Boolean(attempt?.assignmentId) && !revealAllowed(attempt.reveal, assignedOf);
  const usedOf = attempt?.assignmentId ? assigned.attempts.filter((x) => x.assignment_id === attempt.assignmentId && x.submitted_at).length : 0;
  const retryAssigned = assignedOf && attemptsLeft(assignedOf, usedOf) > 0 ? () => startAssigned(assignedOf) : null;
  const scopeTitle = attempt?.custom ? attempt.custom.label : attempt?.repechaje ? "Repechaje" : attempt && attempt.scope !== "all" ? attempt.scope : attempt?.mode === "practice" ? "Práctica de todas las áreas" : "Examen completo";
  // The run is named by its area, not by the booklet it was drawn from.
  const examTitle = selected ? scopeTitle : "";
  // The sidebar stays on every screen except the test; results and review belong to Practicar, reports to Perfil.
  // Materias is for students with a teacher: their classes or a task from one.
  const hasClass = signedIn && Boolean(myClasses?.length || assigned.assignments.length);
  const navView = { home: "home", subjects: hasClass ? "subjects" : "home", setup: "setup", results: "setup", review: "setup", custom: "setup", history: "progress", progress: "progress", friends: "home", invite: "profile", plans: "profile", profile: "profile", login: "profile", reports: "profile" }[view] ?? null;
  // A teacher or coordinator previewing the student app is not "in" the classes they teach: no course label.
  const staffView = signedIn && auth.profile?.role && auth.profile.role !== "student";
  const course = staffView ? null : studentCourses(classesFrom({ classes: myClasses, assignments: signedIn ? assigned.assignments : [] })).join(", ") || null;
  // A simulacro is both sessions of one cuadernillo: open the session that is missing, whole booklet, with time.
  const startSession = async (slug) => {
    const next = await openExam(slug);
    if (!next) return;
    setPreset({ scope: "all", mode: "timed" });
    setView("setup");
  };
  const studentName = signedIn ? (auth.profile.full_name || auth.profile.email).split(" ")[0] : null;
  // Student navigation by name, including the shortcuts the home cards use.
  // Each new free practice starts on another booklet, picked at random among the ones the student has used least,
  // so the whole bank comes up over time. Not while an unfinished attempt waits on the open booklet.
  const freshSetup = async (area = null) => {
    const keep = !selected || selected.slug === TEACHER_SLUG || Boolean(findResumable(selected.slug, selected.exam));
    if (!keep) {
      const slug = pickBooklet(studentExams, loadHistory(), { area, minAreas: area ? 0 : 3, except: selected.slug });
      if (slug && slug !== selected.slug) await openExam(slug);
    }
    setView("setup");
  };
  const go = (to) => {
    if (to === "tasks") { setSubjectTab("tareas"); setSubjectId(null); return setView("subjects"); }
    if (to === "subjects") { setSubjectTab("materias"); setSubjectId(null); return setView("subjects"); }
    if (to === "achievements") { setProgressTab("logros"); return setView("progress"); }
    if (to === "errors" || to === "plan") { setProgressTab(to === "errors" ? "errores" : "plan"); return setView("progress"); }
    if (to === "progress" || to === "history") { setProgressTab(to === "history" ? "historial" : "resumen"); return setView("progress"); }
    if (to === "goal") { setProfileStep("meta"); return setView("profile"); }
    if (to === "setup") { setPreset(null); return freshSetup(); }
    if (to === "friends" || to === "parches") { setFriendsTab(to === "parches" ? "parches" : "amigos"); return setView("friends"); }
    // Leaving Amigos forgets its address, so a friend's link opened again later still lands there.
    if (/^#(amigos|parche)/.test(window.location.hash)) { history.replaceState(null, "", window.location.pathname + window.location.search); setHashNow(""); }
    return setView(to);
  };
  // Práctica en parche: questions of one area from the open booklet (school-hidden ones left out), shuffled.
  const pickGroupKeys = async (area, n) => {
    let from = selected;
    if (!from || from.slug === TEACHER_SLUG) return null;
    // Friends may not have Plus, or opened other booklets before: only questions every account can open.
    if (limited(month) && !(month.shared ?? []).includes(from.slug)) {
      const slug = pickBooklet(sharedExams(exams, month), loadHistory(), { area });
      from = slug ? await openExam(slug, null, true) : null;
      if (!from) return null;
    }
    const sec = withoutHidden(from.exam, hidden, from.slug).sections.find((s) => s.name === area);
    const keys = [...(sec?.questions ?? [])].sort(() => Math.random() - 0.5).slice(0, n).map((q) => q.key);
    return keys.length ? { slug: from.slug, keys, area } : null;
  };
  const practiceArea = (area) => { setPreset({ scope: area, mode: "practice" }); freshSetup(area); };
  const needsAttempt = view === "test" || view === "results" || view === "review";
  const resumable = selected && view === "home" ? findResumable(selected.slug, selected.exam) : null;

  return (
    <AuthContext.Provider value={auth}>
    <ExamContext.Provider value={selected?.slug ?? null}>
    {demoEnabled && <DemoBanner side={view === "teacher" ? "teacher" : "student"} onSide={(side) => setView(side === "teacher" ? "teacher" : "home")} />}
    <div className={view === "test" || view === "teacher" ? "app wide" : "app"}>
      <ScreenBoundary key={view} onHome={goHome}>
      <Suspense fallback={<Loading page label="Cargando…" />}>
      {signedIn && !assignedReady && view === "home" && <i data-boot-hold="soft" hidden />}
      {!demoEnabled && auth.status !== "ready" && auth.status !== "needs-profile" && LAUNCH_VIEWS.has(view) && <LaunchNotice />}
      <OfflineStrip />
      {loadError && <p className="notice error">{loadError}</p>}
      {openError && <p className="notice error">{openError}</p>}
      {((opening && !openingQuiet) || (!selected && BOOKLET_VIEWS.has(view))) && (
        !opening && refused.n > 5 ? (
          <section className="card bk-fail" role="alert">
            <h1>No pudimos abrir las preguntas</h1>
            <p>Revisa tu internet e inténtalo otra vez.</p>
            <button type="button" className="primary big" onClick={() => setRefused({ n: 0, slugs: [] })}>Intentar de nuevo</button>
          </section>
        ) : opening || exams.some((e) => e.status !== "proximamente") ? <Loading page label="Cargando cuadernillo…" note="Las preguntas son del ICFES; las explicaciones, de Cóndor." /> : <p className="muted pad">Todavía no hay cuadernillos listos.</p>
      )}

      {view === "home" && (
        <Home
          sims={sims}
          exam={selected?.exam}
          slug={selected?.slug}
          classes={myClasses}
          announcements={signedIn ? announcements : []}
          resumable={resumable}
          onContinue={() => {
            const saved = loadAttempt(selected.slug, resumable.scope);
            if (saved) resume(saved);
          }}
          onPractice={() => { setPreset(null); setView("setup"); }}
          onFirstPractice={selected && selected.slug !== TEACHER_SLUG ? () => {
            const keys = quickKeys(withoutHidden(selected.exam, hidden, selected.slug), 5);
            if (keys.length) startKeys(selected.slug, keys, { label: FIRST_PRACTICE, mode: "practice" });
          } : null}
          onSetup={(p) => { setPreset(p); setView("setup"); }}
          onGo={go}
          course={course}
          exams={studentExams}
          onStartSession={startSession}
          onOpenSubject={(id) => { setSubjectId(id); setView("subjects"); }}
          signedOut={auth.status === "signed-out" || auth.status === "guest"}
          assigned={signedIn ? assigned : null}
          onStartAssigned={startAssigned}
          condor={condor}
          onFriends={() => go("friends")}
          quota={quota}
          realName={studentName}
          independent={signedIn && !auth.profile?.school_id}
          onLive={auth.status !== "demo" && auth.status !== "loading" ? () => { setLiveCode(""); setView("liveJoin"); } : null}
          liveGames={liveGames}
          onJoinGame={demoEnabled ? null : joinGame}
          waiting={<>{(signedIn || demoEnabled) && <FriendsPulse onOpen={(tab) => go(tab === "parches" ? "parches" : "friends")} />}{!demoEnabled && <GrowthHome />}</>}
          extra={signedIn && !demoEnabled ? <GrowthSurvey profile={auth.profile} /> : null}
        />
      )}

      {view === "custom" && selected && (
        <CustomPractice key={selected.slug} bundle={{ ...selected, exam: practiceExam }} slug={selected.slug} preset={preset} onBack={() => setView("setup")}
          onStart={(keys, opts) => startKeys(selected.slug, keys, opts)} />
      )}

      {view === "setup" && selected && (
        <Setup
          onCustom={() => { if (freePlan) return go("plans"); setPreset(null); setView("custom"); }}
          freePlan={freePlan}
          sims={sims}
          reviewLeft={reviewLeft}
          exam={practiceExam}
          slug={selected.slug}
          exams={studentExams}
          preset={preset}
          onPickExam={(slug) => openExam(slug)}
          onBack={() => setView("home")}
          onStart={startAttempt}
          quota={quota}
          onInvite={signedIn && auth.profile?.role === "student" ? () => go("invite") : null}
          onPlus={() => go("plans")}
          month={limited(month) ? month : null}
          pendingKeys={pendingKeys(selected.slug, selected.exam)}
          onRepechaje={() => startRepechaje(pendingKeys(selected.slug, selected.exam))}
        />
      )}

      {view === "test" && attempt && selected && (
        <AnnotationProvider slug={selected.slug} profileId={auth.profile?.id ?? null} api={auth.api}>
        <GlossaryProvider glossary={attempt.glossary}>
        <Test
          title={examTitle}
          examLabel={null}
          questions={questions}
          attempt={attempt}
          onProctorEvent={(ev, a) => { if (auth.api && a.assignmentId) auth.api.proctorSend([{ assignment_id: a.assignmentId, client_id: String(a.startedAt), ...ev }]).catch(() => {}); }}
          answerKey={locked ? null : selected.key}
          onReveal={selected.serverGraded && !locked ? revealOne : null}
          onChange={(next) => setAttempt((a) => (a ? (typeof next === "function" ? next(a) : next) : a))}
          onSubmit={submit}
          onExit={goHome}
          figures={selected.figures}
          enrich={selected.enrich}
          enrichMeta={selected.enrichMeta}
          shareSlug={!attempt.assignmentId && !demoEnabled && selected.slug !== TEACHER_SLUG ? selected.slug : null}
        />
        </GlossaryProvider>
        </AnnotationProvider>
      )}

      {view === "results" && attempt && selected && selected.serverGraded && !attempt.readOnly && !attempt.graded && (
        <Loading page label="Calificando…" />
      )}
      {view === "results" && attempt?.ungraded && (
        <div className="notice" role="alert"><p><strong>Tus respuestas están guardadas, pero falta calificarlas.</strong> {attempt.ungraded}</p><button type="button" className="primary" onClick={gradeAgain}>Calificar ahora</button></div>
      )}
      {view === "results" && attempt && !attempt.ungraded && selected && !(selected.serverGraded && !attempt.readOnly && !attempt.graded) && (
        <Results
          step={resultStep}
          onStep={setResultStep}
          onAlbum={() => go("achievements")}
          title={examTitle}
          questions={questions}
          attempt={attempt}
          answerKey={selected.key}
          keyStatus={selected.keyStatus}
          onReview={() => { setReviewStart(0); setView("review"); }}
          onReviewAt={(n) => { setReviewStart(n); setView("review"); }}
          onHome={goHome}
          locked={locked}
          lockedNote={attempt?.reveal === "after_close" ? "Tu docente mostrará las respuestas cuando cierre la asignación." : undefined}
          retryLabel={[FIRST_PRACTICE, MORE_PRACTICE].includes(attempt.custom?.label) ? "Sigue con 5 más" : null}
          onRetry={attempt.assignmentId ? retryAssigned : attempt.repechaje ? null : [FIRST_PRACTICE, MORE_PRACTICE].includes(attempt.custom?.label) ? () => {
            const exam = withoutHidden(selected.exam, hidden, selected.slug);
            const keys = quickKeys(exam, 5, new Set(attempt.keys ?? []));
            if (keys.length) startKeys(selected.slug, keys, { label: MORE_PRACTICE, mode: "practice" });
          } : attempt.custom ? () => startKeys(attempt.slug, attempt.keys, { label: attempt.custom.label, mode: attempt.mode, review: attempt.custom.review }) : () => startAttempt(attempt.scope, attempt.mode, attempt.order, attempt.mode === "practice" ? questions.length : null)}
          onReviewTimes={(n) => { setReviewStart(n); setView("review"); }}
          exams={studentExams}
          onStartSession={startSession}
          sims={sims}
          onPlus={() => go("plans")}
          onRepechaje={startRepechaje}
          grading={assignedOf ? resolveModel(assigned.models, { assignmentId: assignedOf.id, courseId: assignedOf.course_id, schoolId: auth.profile?.school_id }).model : null}
        />
      )}

      {view === "review" && attempt && selected && (
        <AnnotationProvider slug={selected.slug} profileId={auth.profile?.id ?? null} api={auth.api}>
        <GlossaryProvider glossary={attempt.glossary}>
        <Review
          questions={questions}
          attempt={attempt}
          answerKey={selected.key}
          keyStatus={selected.keyStatus}
          notes={selected.notes}
          enrich={selected.enrich}
          enrichMeta={selected.enrichMeta}
          figures={selected.figures}
          examLabel={null}
          startIndex={reviewStart}
          startNumber={reviewNumber}
          onBack={() => setView(attempt.from === "reports" ? "reports" : "results")}
        />
        </GlossaryProvider>
        </AnnotationProvider>
      )}

      {view === "liveJoin" && <LiveJoin auth={auth} initialCode={liveCode || joinCode} onBack={() => setView("home")} onJoined={(row, nickname) => { setLive({ row, nickname }); setView("livePlay"); }} />}
      {view === "livePlay" && live && <LivePlay api={auth.api} initial={live.row} nickname={live.nickname} fetchExam={fetchExam} onExit={() => { setLive(null); setView("home"); }}
        onPracticeMissed={(slug, keys) => { setLive(null); startKeys(slug, keys, { label: "Las que fallé en vivo" }); }} />}

      {view === "profile" && <Profile step={profileStep} onStep={setProfileStep} plus={signedIn ? quota?.plus ?? null : null} teacherCodeError={teacherCodeError} theme={theme} onTheme={setTheme} onTeacher={() => setView("teacher")} onReports={() => setView("reports")} onLogin={() => setView("login")} course={course} onGo={go} />}
      {view === "subjects" && <Subjects onGo={go} condor={condor} liveGames={liveGames} onGoal={() => go("goal")} independent={signedIn && !auth.profile?.school_id} onOpenAssigned={openAssignedResult} announcements={signedIn ? announcements : []} assigned={signedIn ? assigned : null} classes={myClasses} course={course} tab={subjectTab} subjectId={subjectId}
        onTab={(t) => { setSubjectTab(t); setSubjectId(null); }} onOpenSubject={setSubjectId} onBack={() => setSubjectId(null)}
        onStartAssigned={startAssigned} onPracticeArea={practiceArea} onLogin={() => setView("login")} />}
      {view === "progress" && <Progress tab={progressTab} plan={month?.plan ?? null} onTab={setProgressTab} assigned={signedIn ? assigned : null} classes={myClasses}
        onPracticeArea={practiceArea} onNew={() => go("setup")} onOpen={openFromHistory} exams={studentExams} onStartSession={startSession} sims={sims}
        fetchExam={fetchExam} onPracticeKeys={startKeys} onGoal={() => go("goal")} freePlan={freePlan} reviewLeft={reviewLeft} onPlus={() => go("plans")}
        onSimulacro={() => { setPreset({ scope: "all", mode: "timed" }); setView("setup"); }}
        onMix={() => selected && startKeys(selected.slug, mixedKeys(selected.exam), { label: "Mezcla de áreas", mode: "timed", perQuestionSec: 120 })} />}
      {view === "friends" && (signedIn || demoEnabled
        ? <Friends tab={friendsTab} onTab={setFriendsTab} profileName={studentName} addCode={friendsRoute?.add ?? null} joinCode={friendsRoute?.join ?? null}
            groupAreas={selected && selected.slug !== TEACHER_SLUG ? selected.exam.sections.map((s) => s.name) : []}
            pickKeys={pickGroupKeys} onPracticeKeys={(slug, keys, label) => startKeys(slug, keys, { label, mode: "practice" })} />
        : <FriendsSignIn onLogin={() => setView("login")} />)}
      {view === "invite" && (signedIn
        ? <InvitePanel profile={auth.profile} onBack={() => { if (window.location.hash === "#invitar") { history.replaceState(null, "", window.location.pathname + window.location.search); setHashNow(""); } go("profile"); }} />
        : <FriendsSignIn onLogin={() => setView("login")} />)}
      {view === "login" && <Login onBack={() => setView("home")} />}
      {view === "plans" && <Plans step={planStep} onStep={setPlanStep} plus={signedIn && Boolean(quota?.plus)} email={signedIn ? auth.profile?.email ?? "" : ""} signedIn={signedIn} onLogin={() => go("login")} onPlus={() => setPlusAt(Date.now())} onInvite={signedIn && auth.profile?.role === "student" ? () => go("invite") : null}
        onBack={() => { if (window.location.hash === "#planes") { history.replaceState(null, "", window.location.pathname + window.location.search); setHashNow(""); } go("profile"); }} />}
      {view === "history" && <History onBack={() => setView("home")} onNew={() => setView("setup")} onOpen={openFromHistory} />}
      {view === "reports" && <Reports onBack={() => setView("profile")} onPractice={() => setView("setup")} onOpen={openFromReport} />}
      {view === "teacher" && (rootAuth.status === "ready" && rootAuth.profile.role !== "student"
        ? <AuthContext.Provider value={rootAuth}><TeacherLive auth={rootAuth} exams={exams} fetchExam={fetchExam} onExit={() => { if (window.location.hash.startsWith("#docente")) history.replaceState(null, "", window.location.pathname + window.location.search); try { sessionStorage.setItem(STUDENT_SIDE, "1"); } catch { /* storage blocked */ } setView("profile"); }} /></AuthContext.Provider>
        // The public site never shows a teacher panel to someone who isn't signed in as staff: a #docente link asks
        // for the school sign-in instead (the full invented school stays available only in ?demo=1).
        : rootAuth.status === "loading" ? <Loading label="Cargando…" />
        // Signed in as a student: the teacher panel asks for the teacher code instead of a second sign-in.
        : rootAuth.status === "ready" && !demoEnabled ? (
          <main className="frame tc-page">
            <h1>Panel docente</h1>
            <p className="caption">Tu cuenta es de estudiante. Si eres docente, crea tu espacio o escribe el código de tu colegio.</p>
            <TeacherCode open error={teacherCodeError} onDone={() => setView("teacher")} />
            <button type="button" className="link" onClick={() => { if (window.location.hash.startsWith("#docente")) history.replaceState(null, "", window.location.pathname + window.location.search); setView("home"); }}>Volver a la app de estudiante</button>
          </main>
        )
        : <Login onBack={() => setView("home")} />)}

      {needsAttempt && !attempt && <main className="frame"><p className="muted">Esta actividad ya no está abierta.</p><button type="button" className="primary" onClick={goHome}>Volver al inicio</button></main>}
      </Suspense>
      </ScreenBoundary>

      {studentHelp && view !== "teacher" && (
        <FeatureIndex who="estudiante" sections={studentFeatureIndex({ name: studentName, signedIn })} here={studentTourId(view)}
          seen={(id) => tourSeen("estudiante", tourUid, id)} onClose={() => setStudentHelp(false)}
          onPick={(id, start, item) => {
            setStudentHelp(false);
            const to = item?.to ?? studentTourView(id);
            if (to && (to !== view || item?.to)) go(to);
            setStudentTourOpen({ id, start });
          }} />
      )}
      {studentTourOpen && view !== "teacher" && (() => {
        const t = studentTour(studentTourOpen.id, { name: studentName, signedIn });
        return <Tour key={`${studentTourOpen.id}:${studentTourOpen.start}`} label={t.label} steps={t.steps} start={studentTourOpen.start} onClose={closeStudentTour} />;
      })()}
      {navView && <BottomNav active={navView} onGo={go} name={studentName} course={course} role={signedIn ? auth.profile?.role : null} hasClass={hasClass} />}
    </div>
    </ExamContext.Provider>
    </AuthContext.Provider>
  );
}
