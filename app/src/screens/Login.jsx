import ScreenHead from "../components/ScreenHead.jsx";
import { noteAuthStart } from "../lib/growth/app.js";
import { useEffect, useRef, useState } from "react";
import Loading from "../components/Loading.jsx";
import Gate from "../components/Gate.jsx";
import Wordmark from "../components/Wordmark.jsx";
import { claimMessage, pendingInviter, pendingTeacherCode, rememberTeacherCode, useAuth } from "../lib/auth.jsx";
import { authLanding, microsoftEnabled } from "../lib/supabase.js";
import { chromeIntent, inAppBrowser, readQuickStart } from "../lib/quickStart.js";

const AUTO = "condor:quick-google";

// Ingreso. La app necesita una cuenta: cualquier cuenta de Google sirve para practicar; con el correo del colegio
// además aparecen las tareas y clases. `gate`: es la primera pantalla de /app/ (sin «Volver», con enlace al inicio).
export default function Login({ onBack, gate = false }) {
  const auth = useAuth();
  const [code, setCode] = useState(() => (typeof window !== "undefined" ? (pendingInviter(), pendingTeacherCode()) : ""));
  const [name, setName] = useState("");
  // A teacher without a code opens their own trial workspace (migration 0038): only the school and the city.
  const [school, setSchool] = useState("");
  const [city, setCity] = useState("");
  const [error, setError] = useState(auth.error ? `No se pudo leer tu perfil: ${auth.error}` : null);
  const [busy, setBusy] = useState(false);
  const [teacher, setTeacher] = useState(() => Boolean(code) || (typeof window !== "undefined" && window.location.hash.startsWith("#docente")));
  // Teachers go to Google with their code (if they have one) and come back to their panel.
  const googleAsTeacher = () => {
    rememberTeacherCode(code);
    if (!window.location.hash.startsWith("#docente")) window.location.hash = "#docente/hoy";
    noteAuthStart();
    return auth.signInWithGoogle();
  };

  // A student's first visit needs nothing more than the Google account: the name comes from Google, no form.
  // Teachers (a code or #docente) still see the form. If it fails, the form is shown with the reason.
  const autoClaim = useRef(false);
  const [autoFailed, setAutoFailed] = useState(false);
  useEffect(() => {
    if (auth.status !== "needs-profile" || teacher || autoClaim.current) return;
    autoClaim.current = true;
    auth.claim({ teacherCode: "", fullName: "" }).then(() => onBack?.(), (err) => { setError(claimMessage(err)); setAutoFailed(true); });
  }, [auth.status, teacher]); // eslint-disable-line react-hooks/exhaustive-deps

  // From the landing's «Practicar gratis»: Google opens right away (once per tab, and never in Facebook's own browser,
  // where Google refuses to sign in).
  const embedded = typeof window !== "undefined" ? inAppBrowser() : null;
  const [quick] = useState(() => gate && readQuickStart());
  const [going, setGoing] = useState(false);
  useEffect(() => {
    if (!quick || embedded || teacher || auth.status !== "signed-out" || authLanding?.error || authLanding?.arrived) return;
    try { if (sessionStorage.getItem(AUTO) === "1") return; sessionStorage.setItem(AUTO, "1"); } catch { return; }
    setGoing(true);
    noteAuthStart();
    Promise.resolve(auth.signInWithGoogle()).catch(() => setGoing(false));
  }, [quick, auth.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const claim = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (teacher && !code.trim()) await auth.startTrial({ schoolName: school, city, fullName: name });
      else await auth.claim({ teacherCode: code, fullName: name });
      onBack?.();
    } catch (err) {
      setError(claimMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (auth.status === "needs-profile" && !teacher && !autoFailed) {
    return <Loading page label="Preparando tu cuenta…" />;
  }

  if (auth.status === "needs-profile") {
    return (
      <section className="profile">
        <ScreenHead title="Casi listo" tone="lima" mark="11" happy />
        <form className="card t-card assign-form" onSubmit={claim}>
          <span className="caption">Ingresaste como {auth.user?.email}. Solo falta tu nombre.</span>
          <label className="field">
            <span className="label">Tu nombre</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Nombre y apellido" />
          </label>
          {!teacher ? (
            <button type="button" className="link" onClick={() => setTeacher(true)}>Soy docente</button>
          ) : (
            <>
              {!code.trim() && (
                <>
                  <label className="field">
                    <span className="label">Tu colegio</span>
                    <input value={school} onChange={(e) => setSchool(e.target.value)} maxLength={120} autoComplete="organization" placeholder="Ej.: IE San José" required />
                  </label>
                  <label className="field">
                    <span className="label">Ciudad o municipio</span>
                    <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} autoComplete="address-level2" placeholder="Ej.: Pasto" />
                  </label>
                </>
              )}
              <label className="field">
                <span className="label">Código de docente (si tu colegio te dio uno)</span>
                <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} placeholder="CND-0000-0000-0000-0000" />
              </label>
              <span className="caption">{code.trim() ? "Entras al espacio de tu colegio con este código." : "Sin código creas tu propio espacio de prueba y luego invitas a tus colegas."}</span>
            </>
          )}
          {error && <p className="notice error" role="alert">{error}</p>}
          <div className="report-actions">
            <button type="button" className="secondary" onClick={auth.signOut}>Salir</button>
            <button type="submit" className="primary" disabled={busy || (teacher && !code.trim() && !school.trim())}>{busy ? "Entrando…" : teacher && !code.trim() ? "Crear mi espacio docente" : "Continuar"}</button>
          </div>
        </form>
      </section>
    );
  }

  // One way in, in one column: what it is, the Google button, and a line for whoever is a teacher.
  const errors = (
    <>
      {authLanding?.error && <p className="notice error" role="alert">Google o Supabase devolvió un error: {authLanding.error}</p>}
      {!authLanding?.error && auth.status === "signed-out" && authLanding?.arrived && <p className="notice error" role="alert">Volviste de Google pero la sesión no se guardó. Revisa que el navegador permita almacenamiento y las URL de redirección en Supabase.</p>}
      {auth.error && <p className="notice error" role="alert">{auth.error}</p>}
    </>
  );
  const way = (
    <>
      {!teacher && embedded ? (
        <OpenOutside embedded={embedded} />
      ) : !teacher ? (
        <>
          <h2>{going ? "Te llevamos a Google…" : "Entra gratis"}</h2>
          <button type="button" className="primary big gate-google" onClick={() => { noteAuthStart(); auth.signInWithGoogle(); }}><GoogleG />Continuar con Google</button>
          {microsoftEnabled && <button type="button" className="secondary big" onClick={() => { noteAuthStart(); auth.signInWithMicrosoft(); }}>Continuar con Microsoft</button>}
          <p>Tu avance queda guardado en tu cuenta. ¿Tu colegio usa Cóndor? Entra con el correo del colegio.</p>
        </>
      ) : (
        <>
          <h2>Crea tu espacio docente</h2>
          <label className="field login-code">
            <span className="label">¿Tu colegio te dio un código? (opcional)</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} placeholder="CND-0000-0000-0000-0000" />
          </label>
          <button type="button" className="primary big gate-google" onClick={googleAsTeacher}><GoogleG />Continuar con Google</button>
          <p>Gratis durante la demostración, sin tarjeta. Si ya entraste como estudiante con esa cuenta, pasa a ser de docente.</p>
        </>
      )}
      {errors}
      <button type="button" className="link gate-who" onClick={() => setTeacher(!teacher)}>{teacher ? "Soy estudiante" : "Soy docente"}</button>
    </>
  );
  const terms = <p className="gate-terms">Al continuar aceptas los términos y la <a href="../privacidad.html">política de privacidad</a>. Plataforma independiente, no afiliada al ICFES.</p>;

  if (!gate) {
    return (
      <section className="profile">
        <ScreenHead title="Ingresar" tone="lima" mark="11" happy />
        <div className="card login-card gate-b">{way}{terms}</div>
        <button type="button" className="link" onClick={onBack}>Volver</button>
      </section>
    );
  }
  return (
    <Gate brand={<a className="gate-brand" href="../" aria-label="Cóndor, página principal"><Wordmark height={30} /></a>}
      title={teacher ? <>Arma <em>y</em><br />asigna <span>ya</span></> : <>Entra <em>y</em><br />practica <span>ya</span></>}
      text={teacher ? "Tus cursos, el banco de preguntas del ICFES y tus simulacros, en línea o en papel." : "Más de 4.000 preguntas del ICFES para tu Saber 11, explicadas, y tu puntaje estimado de 0 a 500."}>
      {way}{terms}
    </Gate>
  );
}

const GoogleG = () => (
  <svg viewBox="0 0 48 48" width="26" height="26" aria-hidden="true"><rect width="48" height="48" rx="24" fill="#fff" /><g transform="translate(10 10) scale(0.583)"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.400 38 47 31.800 47 24.600z" /><path fill="#FBBC05" d="M10.500 28.600A14.500 14.500 0 0 1 10.500 19.400l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z" /><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z" /></g></svg>
);

// Facebook's (or Instagram's…) own browser: Google does not let anyone sign in there. One button opens the page in
// Chrome on Android; on iPhone the steps to open it in Safari; on both, copy the link.
function OpenOutside({ embedded }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}?empezar=1` : "";
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { window.prompt("Copia este enlace", url); }
  };
  return (
    <div className="open-outside">
      <h2>Ábrelo en tu navegador para entrar</h2>
      <span className="caption">Estás dentro de {embedded.app}. Google no deja iniciar sesión aquí, así que abre Cóndor en {embedded.ios ? "Safari" : "Chrome"} (es un solo paso).</span>
      {embedded.android && <a className="primary big btn-like" href={chromeIntent(url)}>Abrir en Chrome</a>}
      {!embedded.android && (
        <ol className="open-steps">
          <li>Toca <b>···</b> (arriba o abajo a la derecha).</li>
          <li>Elige <b>Abrir en el navegador</b> o <b>Abrir en Safari</b>.</li>
        </ol>
      )}
      <button type="button" className="secondary big" onClick={copy}>{copied ? "Enlace copiado: pégalo en tu navegador" : "Copiar el enlace"}</button>
    </div>
  );
}
