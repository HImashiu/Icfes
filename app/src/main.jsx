import "./allStyles.js"; // first: see the note there
import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import Gate from "./Gate.jsx";
import { AuthProvider } from "./lib/auth.jsx";
import { tabKeys } from "./lib/tabKeys.js";
import Backdrop from "./components/Backdrop.jsx";
import { liftBoot } from "./lib/boot.js";
import { currentTheme } from "./lib/theme.js";

document.addEventListener("keydown", tabKeys);
document.documentElement.dataset.theme = currentTheme(); // the sign-in too, not only the app behind it
liftBoot();

const QuestionReview = lazy(() => import("./screens/QuestionReview.jsx"));

// Question review (screens/QuestionReview.jsx): the student's view of one question, for checking the bank. It is
// never in a school build: it needs the dev server (exam files read straight from public/exams, no account) or
// VITE_QUESTION_REVIEW=1 at build time.
const reviewOpen = (import.meta.env.DEV || import.meta.env.VITE_QUESTION_REVIEW === "1") && window.location.hash.startsWith("#revision-preguntas");

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Backdrop />
    {reviewOpen ? <Suspense fallback={null}><QuestionReview /></Suspense> : (
      <AuthProvider>
        <Gate />
      </AuthProvider>
    )}
  </StrictMode>,
);
