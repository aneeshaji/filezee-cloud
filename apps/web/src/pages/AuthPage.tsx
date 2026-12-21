import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Images, Loader2 } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import { useMe } from '../lib/auth';
import type { Bootstrap } from '../lib/types';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const me = useMe();
  const bootstrap = useQuery({
    queryKey: ['bootstrap'],
    queryFn: () => api<Bootstrap>('/api/auth/bootstrap'),
    staleTime: 60_000,
    retry: false, // Laravel backend may not provide this endpoint
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const needsSetup = bootstrap.data?.needsSetup ?? me.data?.needsSetup ?? false;
  const isRegister = mode === 'register';
  const allowRegistration = bootstrap.data?.allowRegistration ?? true;
  const registrationClosed = isRegister && !needsSetup && allowRegistration === false;

  if (me.data?.user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Email and password are required');
      return;
    }
    if (isRegister && password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api<{ token?: string; user?: unknown }>(isRegister ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        body: isRegister
          ? { name: name.trim() || undefined, email: email.trim(), password, password_confirmation: password }
          : { email: email.trim(), password },
      });
      if (res?.token) setAuthToken(res.token);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      await queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      navigate(from, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-zinc-950 px-4 py-10 text-zinc-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.18),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(217,70,239,0.10),transparent_50%)]" />
      <div className="relative w-full max-w-sm">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 shadow-xl shadow-indigo-950/60">
            <Images className="size-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Filezee</h1>
          <p className="mt-1 text-sm text-zinc-400">Your private photo, video and file library</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-6 shadow-2xl shadow-black/50 backdrop-blur-xl">
          {bootstrap.isLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="size-6 animate-spin text-indigo-400" />
            </div>
          ) : registrationClosed ? (
            <div className="space-y-4 text-center">
              <h2 className="text-lg font-semibold">Registration is closed</h2>
              <p className="text-sm text-zinc-400">An administrator has disabled new sign-ups on this server. Ask them for an account, or sign in if you already have one.</p>
              <Link className="btn btn-primary w-full" to="/login" replace>
                Go to sign in
              </Link>
            </div>
          ) : (
            <>
              <h2 className="text-lg font-semibold">
                {isRegister ? (needsSetup ? 'Set up your account' : 'Create an account') : 'Welcome back'}
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                {isRegister
                  ? needsSetup
                    ? 'The first account becomes the administrator of this server.'
                    : 'Sign up to get your own private library.'
                  : 'Sign in to access your library.'}
              </p>

              <form onSubmit={submit} className="mt-5 space-y-3.5">
                {isRegister && (
                  <div>
                    <label className="label" htmlFor="auth-name">Name</label>
                    <input id="auth-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={80} />
                  </div>
                )}
                <div>
                  <label className="label" htmlFor="auth-email">Email</label>
                  <input id="auth-email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
                </div>
                <div>
                  <label className="label" htmlFor="auth-password">Password</label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    className="input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isRegister ? 'At least 8 characters' : 'Your password'}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                  />
                </div>

                {error && (
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300" role="alert">
                    {error}
                  </div>
                )}

                <button type="submit" className="btn btn-primary h-10 w-full" disabled={submitting}>
                  {submitting && <Loader2 className="size-4 animate-spin" />}
                  {isRegister ? 'Create account' : 'Sign in'}
                </button>
              </form>

              {!needsSetup && !isRegister && (
                <div className="mt-5 text-center text-xs text-zinc-500">
                  {allowRegistration ? (
                    <>New here? <Link to="/register" replace className="font-medium text-indigo-400 hover:text-indigo-300">Create an account</Link></>
                  ) : null}
                </div>
              )}

              {!needsSetup && isRegister && (
                <div className="mt-5 text-center text-xs text-zinc-500">
                  Already have an account? <Link to="/login" replace className="font-medium text-indigo-400 hover:text-indigo-300">Sign in</Link>
                </div>
              )}

              {needsSetup && !isRegister && (
                <div className="mt-5 text-center text-xs text-zinc-500">
                  First time here? <Link to="/register" replace className="font-medium text-indigo-400 hover:text-indigo-300">Set up your account</Link>
                </div>
              )}

              {needsSetup && isRegister && (
                <div className="mt-5 text-center text-xs text-zinc-500">
                  Already set up? <Link to="/login" replace className="font-medium text-indigo-400 hover:text-indigo-300">Sign in</Link>
                </div>
              )}
            </>
          )}
        </div>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-zinc-600">
          Files are stored on your own server at original quality. Nothing is re-encoded or shared without your permission.
        </p>
      </div>
    </div>
  );
}
