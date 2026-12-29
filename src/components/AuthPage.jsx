import { useEffect, useMemo, useRef, useState } from 'react';
import { isDesktopApp } from '../downloads';
import { emailLooksValid, signIn } from '../auth/session';
import '../styles/auth.css';

const REGISTER = 'https://kirukals.in/account/';

const SCRIPT_LINES = [
  { type: 'scene_heading', text: 'INT. WRITERS ROOM - NIGHT' },
  { type: 'action', text: 'A single lamp. Index cards pinned wall to wall. WRITER, hunched, types the first line of something that might be good.' },
  { type: 'character', text: 'WRITER' },
  { type: 'parenthetical', text: '(quietly)' },
  { type: 'dialogue', text: 'Everything starts on page one.' },
  { type: 'transition', text: 'CUT TO:' },
];

const FULL_LENGTH = SCRIPT_LINES.reduce((n, l) => n + l.text.length, 0);

/** Types the sample scene out one character at a time, once, on mount. */
function useTypewriter(enabled) {
  const [count, setCount] = useState(enabled ? 0 : FULL_LENGTH);

  useEffect(() => {
    if (!enabled) return undefined;
    const id = setInterval(() => {
      setCount((n) => {
        if (n >= FULL_LENGTH) {
          clearInterval(id);
          return n;
        }
        return n + 1;
      });
    }, 18);
    return () => clearInterval(id);
  }, [enabled]);

  // Slice the running character budget across the lines.
  let left = count;
  return SCRIPT_LINES.map((line) => {
    const shown = Math.max(0, Math.min(line.text.length, left));
    left -= line.text.length;
    return { ...line, shown: line.text.slice(0, shown), done: shown >= line.text.length };
  });
}

export default function AuthPage({ onAuthed, theme, onToggleTheme }) {
  const [values, setValues] = useState({ email: '', password: '', old: '' });
  // Set when this computer has scripts from before accounts were on the website.
  const [askOld, setAskOld] = useState(false);
  // The installed app deliberately does not keep anyone signed in across a
  // restart, so there is nothing to offer to remember.
  const [remember, setRemember] = useState(!isDesktopApp());
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const firstFieldRef = useRef(null);

  const reduceMotion = useMemo(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    [],
  );
  const lines = useTypewriter(!reduceMotion);

  useEffect(() => {
    firstFieldRef.current?.focus();
  }, []);

  const set = (key) => (e) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((x) => ({ ...x, [key]: undefined }));
    setFormError('');
  };

  const validate = () => {
    const next = {};
    if (!values.email.trim()) next.email = 'Enter your email address.';
    else if (!emailLooksValid(values.email)) next.email = 'That does not look like an email address.';
    if (!values.password) next.password = 'Enter your password.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !validate()) return;
    setBusy(true);
    setFormError('');
    try {
      const session = await signIn({
        email: values.email,
        password: values.password,
        oldPassword: values.old,
        remember: remember && !isDesktopApp(),
      });
      onAuthed(session);
    } catch (err) {
      setFormError(err.message);
      if (err.code === 'old-password') setAskOld(true);
      setBusy(false);
    }
  };

  const field = (key) => ({
    id: `auth-${key}`,
    value: values[key],
    onChange: set(key),
    'aria-invalid': errors[key] ? 'true' : undefined,
    'aria-describedby': errors[key] ? `auth-${key}-error` : undefined,
    className: errors[key] ? 'is-invalid' : '',
    disabled: busy,
  });

  return (
    <div className="auth">
      <button className="auth__theme" onClick={onToggleTheme} title="Toggle theme">
        {theme === 'dark' ? '☾' : '☀'}
      </button>

      {/* ------------------------ cinematic panel ------------------------ */}
      <section className="auth__stage" aria-hidden="true">
        <div className="auth__sprockets" />
        <div className="auth__stage-inner">
          <div className="auth__brand">
            <span className="auth__slate">◗</span>
            Kirukals
          </div>

          <h1 className="auth__headline">
            Everything starts<br />on page one.
          </h1>
          <p className="auth__sub">
            Industry-standard formatting, page-accurate breaks, and Fountain or Final Draft
            export — from the first slugline to FADE OUT.
          </p>

          <div className="auth__sample">
            {lines.map((line, i) => (
              <p key={i} className={`sample sample--${line.type}`}>
                {line.shown}
                {!line.done && line.shown && <span className="sample__caret" />}
              </p>
            ))}
          </div>

          <ul className="auth__points">
            <li>Tab and Enter move you through every element</li>
            <li>Scene navigator, cast breakdown and page count as you type</li>
            <li>Your drafts stay on this computer — no cloud, no lock-in</li>
          </ul>
        </div>
      </section>

      {/* -------------------------- script page -------------------------- */}
      <section className="auth__panel">
        <div className="sheet">
          <span className="sheet__holes" aria-hidden="true" />

          <p className="sheet__slug">INT. YOUR DESK - CONTINUOUS</p>

          <header className="sheet__head">
            <h2 className="sheet__title">Sign In</h2>
            <p className="sheet__credit">Continue your draft</p>
          </header>

          <form className="sheet__form" onSubmit={submit} noValidate>
            <div className="fld">
              <label htmlFor="auth-email">Email</label>
              <input
                {...field('email')}
                ref={firstFieldRef}
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
              />
              {errors.email && <p className="fld__error" id="auth-email-error">{errors.email}</p>}
            </div>

            <div className="fld">
              <label htmlFor="auth-password">Password</label>
              <div className="fld__wrap">
                <input
                  {...field('password')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  className="fld__reveal"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {errors.password && <p className="fld__error" id="auth-password-error">{errors.password}</p>}
            </div>

            {askOld && (
              <div className="fld">
                <label htmlFor="auth-old">Password you used here before</label>
                <input
                  {...field('old')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="off"
                />
              </div>
            )}

            {!isDesktopApp() && (
              <label className="remember">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  disabled={busy}
                />
                Keep me signed in on this device
              </label>
            )}

            {isDesktopApp() && (
              <p className="remember remember--fixed">
                Closing Kirukals signs you out. Your scripts stay where they are.
              </p>
            )}

            {formError && <p className="sheet__alert" role="alert">{formError}</p>}

            <button className="sheet__submit" type="submit" disabled={busy}>
              {busy ? 'One moment…' : 'Sign in'}
            </button>

            <p className="sheet__switch">
              New here?{' '}
              <a href={REGISTER} target="_blank" rel="noreferrer">Register on kirukals.in</a>
            </p>

            <p className="sheet__note">
              Only an email registered on kirukals.in can sign in. You need the internet the first
              time on each computer. Your scripts stay on this one.{' '}
              <a href={`${REGISTER}#forgot`} target="_blank" rel="noreferrer">Forgot your password?</a>
            </p>
          </form>

          <p className="sheet__page-no">1.</p>
        </div>
      </section>
    </div>
  );
}
