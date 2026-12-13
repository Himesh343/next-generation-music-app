'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { loginSchema, registerSchema } from '@resonate/shared';
import { ApiError, authApi } from '@/lib/api';
import styles from './AuthForm.module.css';

type Mode = 'login' | 'register';

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const raw = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const parsed = isRegister ? registerSchema.safeParse(raw) : loginSchema.safeParse(raw);
    if (!parsed.success) {
      const fe: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !fe[key]) fe[key] = issue.message;
      }
      setErrors(fe);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      if (isRegister) await authApi.register(registerSchema.parse(raw));
      else await authApi.login(loginSchema.parse(raw));
      router.push('/home');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const field = (name: string, label: string, type: string, autoComplete: string) => (
    <label className={styles.field}>
      {label}
      <input name={name} type={type} autoComplete={autoComplete} aria-invalid={!!errors[name]} />
      {errors[name] && <span className={styles.err}>{errors[name]}</span>}
    </label>
  );

  return (
    <div className={styles.wrap}>
      <form className={styles.card} onSubmit={onSubmit} noValidate>
        <h1>{isRegister ? 'Create your account' : 'Log in to Resonate'}</h1>
        {isRegister && field('displayName', 'Display name', 'text', 'name')}
        {field('email', 'Email', 'email', 'email')}
        {field('password', 'Password', 'password', isRegister ? 'new-password' : 'current-password')}
        {formError && <p className={styles.formErr} role="alert">{formError}</p>}
        <button className={styles.submit} type="submit" disabled={busy}>
          {busy ? 'Please wait…' : isRegister ? 'Register' : 'Log in'}
        </button>
        <p className={styles.alt}>
          {isRegister ? (
            <>Already have an account? <Link href="/login">Log in</Link></>
          ) : (
            <>New here? <Link href="/register">Create an account</Link></>
          )}
        </p>
      </form>
    </div>
  );
}
