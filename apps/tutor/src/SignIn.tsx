import { normalizeErrorString } from '@medplum/core';
import type { ProjectMembership } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react-hooks';
import { useState, type FormEvent } from 'react';
import { t } from './i18n';

/** Eye icon (Feather-style outline); crossed when the password is visible, i.e. "tap to hide". */
function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

export function SignIn() {
  const medplum = useMedplum();
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [choice, setChoice] = useState<{ login: string; memberships: ProjectMembership[] }>();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(undefined);
    setSubmitting(true);
    try {
      const res = await medplum.startLogin({ email: String(form.get('email')), password: String(form.get('password')), remember: true });
      if (res.code) await medplum.processCode(res.code);
      else if (res.memberships?.length) setChoice({ login: res.login, memberships: res.memberships });
      else setError(t.signIn.failed);
    } catch (err) {
      setError(normalizeErrorString(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function chooseMembership(m: ProjectMembership) {
    const res = await medplum.post<{ code: string }>('auth/profile', { login: choice!.login, profile: m.id });
    await medplum.processCode(res.code);
  }

  if (choice) {
    return (
      <div className="sign-in">
        <h1>{t.signIn.chooseAccount}</h1>
        {choice.memberships.map((m) => (
          <button key={m.id} className="button block" onClick={() => chooseMembership(m).catch((e) => setError(normalizeErrorString(e)))}>
            {m.project?.display ?? m.id}
          </button>
        ))}
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  return (
    <form className="sign-in" onSubmit={onSubmit}>
      <img src="/icon.svg" alt="" width={64} height={64} />
      <h1>{t.signIn.title}</h1>
      <label>{t.signIn.email}<input name="email" type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required /></label>
      <label>
        {t.signIn.password}
        <span className="password-field">
          <input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
          <button type="button" className="toggle" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword} aria-label={showPassword ? t.signIn.hidePassword : t.signIn.showPassword}>
            <EyeIcon crossed={showPassword} />
          </button>
        </span>
      </label>
      <button className="button block" disabled={submitting}>{submitting ? t.signIn.submitting : t.signIn.submit}</button>
      {error && <p className="error">{error}</p>}
      <small className="version">{t.app.version(__APP_VERSION__, __GIT_SHA__)}</small>
    </form>
  );
}
