import { signInWithPopup } from 'firebase/auth';
import { Building2, KeyRound, Lock, Mail, Moon, ShieldCheck, Sun, User } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import { auth, googleAuthProvider } from '../lib/firebase';
import type { AuthUser, Employee } from '../types/ems';
import { useToast } from './ui/ToastContext';

interface AuthScreenProps {
  hasUsers: boolean;
  darkMode: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (payload: { user: AuthUser; employee: Employee | null }) => void;
}

export function AuthScreen({
  hasUsers,
  darkMode,
  onToggleTheme,
  onAuthenticated,
}: AuthScreenProps) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'signin' | 'bootstrap'>(hasUsers ? 'signin' : 'bootstrap');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleGoogleSignIn() {
    setErrorMsg('');
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        employee: Employee | null;
      }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setAuthToken(data.token);
      showToast(`Signed in as ${data.user.fullName}`, 'success');
      onAuthenticated({ user: data.user, employee: data.employee });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      if (mode === 'bootstrap' && !hasUsers) {
        const data = await apiRequest<{
          token: string;
          user: AuthUser;
          employee: Employee | null;
        }>('/api/auth/bootstrap', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password }),
        });
        setAuthToken(data.token);
        showToast('Super Admin account initialized.', 'success');
        onAuthenticated({ user: data.user, employee: data.employee });
      } else {
        const data = await apiRequest<{
          token: string;
          user: AuthUser;
          employee: Employee | null;
        }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(data.token);
        showToast(`Welcome back, ${data.user.fullName}`, 'success');
        onAuthenticated({ user: data.user, employee: data.employee });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <Building2 className="w-5 h-5 text-blue-700 dark:text-blue-400" />
          <span className="text-lg font-bold tracking-tight">Meridian EMS</span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          <section className="lg:col-span-5 p-8 bg-slate-900 text-slate-100 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-blue-400 tracking-wide">
                Workforce Operations Platform
              </p>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-balance">
                Centralized HR, Attendance &amp; Payroll Control
              </h1>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                Manage organizational departments, daily attendance tracking, leave approvals, and monthly salary slips with role-based access control.
              </p>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-800 space-y-3 text-xs text-slate-300">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Super Admin, HR Manager &amp; Employee permissions</span>
              </div>
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Google SSO &amp; JWT-secured API endpoints</span>
              </div>
            </div>
          </section>

          <section className="lg:col-span-7 p-8">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  {!hasUsers && mode === 'bootstrap'
                    ? 'Initialize Super Admin'
                    : 'Sign in to Meridian EMS'}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {!hasUsers && mode === 'bootstrap'
                    ? 'Claim the initial administrator account or sign in with Google.'
                    : 'Use Google SSO or your work email credentials.'}
                </p>
              </div>
            </div>

            {!hasUsers && (
              <div className="mt-5 flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('bootstrap');
                    setErrorMsg('');
                  }}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'bootstrap'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  First-Run Admin Setup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg('');
                  }}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'signin'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Email Sign-In
                </button>
              </div>
            )}

            <div className="mt-6">
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
            </div>

            <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span>or use credentials</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              {!hasUsers && mode === 'bootstrap' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Elena Rostova"
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={!hasUsers && mode === 'bootstrap' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={!hasUsers && mode === 'bootstrap' ? 'Min 8 characters' : 'Enter your password'}
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                {busy
                  ? 'Authenticating...'
                  : !hasUsers && mode === 'bootstrap'
                    ? 'Create Super Admin & Enter'
                    : 'Sign In'}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
