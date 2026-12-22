import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Check,
  CircleSlash,
  Database,
  Film,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Save,
  Settings2,
  Shield,
  User as UserIcon,
} from 'lucide-react';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { formatBytes, formatDateTime, relativeTime } from '../lib/format';
import type { SessionInfo, SettingsInfo, Stats } from '../lib/types';
import { useToast } from '../components/Toast';

function Section({
  icon: Icon,
  title,
  description,
  children,
  action,
}: {
  icon: any;
  title: string;
  description?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-white/5 px-4 py-3.5 sm:px-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-300">
          <Icon className="size-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
          {description && <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">{description}</p>}
        </div>
        {action}
      </div>
      <div className="px-4 py-4 sm:px-5">{children}</div>
    </section>
  );
}

function CapabilityBadge({ label, ok, note }: { label: string; ok: boolean; note?: string }) {
  return (
    <div
      className={clsx(
        'flex items-center gap-2.5 rounded-lg border px-3 py-2',
        ok ? 'border-emerald-500/20 bg-emerald-500/5' : 'border-white/5 bg-zinc-950/40',
      )}
      title={note}
    >
      {ok ? <Check className="size-4 shrink-0 text-emerald-400" /> : <CircleSlash className="size-4 shrink-0 text-zinc-600" />}
      <div className="min-w-0">
        <div className={clsx('text-xs font-medium', ok ? 'text-emerald-200' : 'text-zinc-400')}>{label}</div>
        <div className="text-[10px] text-zinc-500">{ok ? 'Available' : 'Not installed'}</div>
      </div>
    </div>
  );
}

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-white/5 bg-zinc-950/40 px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">{label}</div>
      <div className="mt-1 truncate text-base font-semibold text-zinc-100">{value}</div>
      {hint && <div className="truncate text-[11px] text-zinc-500">{hint}</div>}
    </div>
  );
}

function describeAgent(ua: string | null): string {
  if (!ua) return 'Unknown device';
  const browser =
    /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iOS/.test(ua) ? 'iOS' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? ua.slice(0, 80);
}

export function SettingsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const meQuery = useMe();
  const me = meQuery.data?.user;
  const isAdmin =
    me?.role === 'admin' ||
    Boolean((me as unknown as { is_admin?: boolean } | undefined)?.is_admin) ||
    Boolean(settingsQuery.data?.isAdmin);

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => api<SettingsInfo>('/api/settings'),
  });
  const sessionsQuery = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api<{ sessions: SessionInfo[] }>('/api/auth/sessions'),
  });
  const statsQuery = useQuery({
    queryKey: ['stats'],
    queryFn: () => api<Stats>('/api/stats'),
  });
  const adminAlbumsQuery = useQuery({
    queryKey: ['admin-album-stats'],
    queryFn: () => api<{ albums: { id: string; name: string; file_count: number; share_count: number; view_count: number; updated_at: string }[] }>('/api/admin/albums/stats'),
    enabled: isAdmin,
  });
  const adminUsersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api<{ users: Array<{ id: string; name: string; email: string; role: 'admin' | 'user'; created_at?: string; last_login_at?: string | null }> }>('/api/admin/users'),
    enabled: isAdmin,
  });

  // Profile
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  useEffect(() => {
    if (me) {
      setName(me.name);
      setEmail(me.email);
    }
  }, [me?.id, me?.name, me?.email]);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast('Name cannot be empty', 'error');
      return;
    }
    if (!email.trim()) {
      toast('Email cannot be empty', 'error');
      return;
    }
    setProfileBusy(true);
    try {
      await api('/api/auth/profile', { method: 'PATCH', body: { name: name.trim(), email: email.trim() } });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      toast('Profile updated', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setProfileBusy(false);
    }
  };

  // Password
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!current) {
      toast('Enter your current password', 'error');
      return;
    }
    if (next.length < 8) {
      toast('New password must be at least 8 characters', 'error');
      return;
    }
    if (next !== confirm) {
      toast('New passwords do not match', 'error');
      return;
    }
    setPasswordBusy(true);
    try {
      await api('/api/auth/password', { method: 'POST', body: { current, next } });
      setCurrent('');
      setNext('');
      setConfirm('');
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast('Password changed — other sessions were signed out', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setPasswordBusy(false);
    }
  };

  // Sessions
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  const sessions = sessionsQuery.data?.sessions ?? [];
  const otherSessions = sessions.filter((s) => !s.isCurrent);

  const revokeSession = async (id: string) => {
    setSessionBusy(id);
    try {
      await api(`/api/auth/sessions/${id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast('Session signed out', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSessionBusy(null);
    }
  };

  const revokeOthers = async () => {
    setSessionBusy('others');
    try {
      for (const session of otherSessions) {
        await api(`/api/auth/sessions/${session.id}`, { method: 'DELETE' });
      }
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast('Signed out of all other sessions', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSessionBusy(null);
    }
  };

  // Admin
  const [appName, setAppName] = useState('');
  const [allowRegistration, setAllowRegistration] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'admin' | 'user'>('user');
  const [userBusy, setUserBusy] = useState<string | null>(null);
  const settings = settingsQuery.data;
  useEffect(() => {
    if (settings) {
      setAppName(settings.appName);
      setAllowRegistration(settings.allowRegistration);
    }
  }, [settings?.appName, settings?.allowRegistration]);

  const saveAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!appName.trim()) {
      toast('App name cannot be empty', 'error');
      return;
    }
    setAdminBusy(true);
    try {
      await api('/api/settings', {
        method: 'PATCH',
        body: { appName: appName.trim(), allowRegistration },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settings'] }),
        queryClient.invalidateQueries({ queryKey: ['bootstrap'] }),
        queryClient.invalidateQueries({ queryKey: ['me'] }),
      ]);
      toast('Server settings saved', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setAdminBusy(false);
    }
  };

  const createUser = async (e: FormEvent) => {
    e.preventDefault();
    setUserBusy('create');
    try {
      await api('/api/admin/users', {
        method: 'POST',
        body: { name: newUserName.trim(), email: newUserEmail.trim(), password: newUserPassword, role: newUserRole },
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserRole('user');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast('User created', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setUserBusy(null);
    }
  };

  const updateUserRole = async (id: string, role: 'admin' | 'user') => {
    setUserBusy(id);
    try {
      await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { role } });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast('User updated', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setUserBusy(null);
    }
  };

  const deleteUser = async (id: string) => {
    if (!window.confirm('Delete this user? This cannot be undone.')) return;
    setUserBusy(id);
    try {
      await api(`/api/admin/users/${id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast('User deleted', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setUserBusy(null);
    }
  };

  const totals = statsQuery.data?.totals;
  const caps = settingsQuery.data?.capabilities ?? statsQuery.data?.capabilities;
  const queue = statsQuery.data?.queue ?? {};
  const showFfprobeWarning = caps && !caps.hls;

  return (
    <div className="mx-auto max-w-3xl px-3 pb-14 pt-4 sm:px-5 sm:pt-5">
      <div className="mb-5">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Settings</h1>
        <p className="mt-0.5 text-sm text-zinc-500">Manage your account, security and this Filezee server.</p>
      </div>

      <div className="space-y-4">
        <Section icon={UserIcon} title="Profile" description="How you appear inside Filezee and how you sign in.">
          <form onSubmit={saveProfile} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="set-name">
                Name
              </label>
              <input id="set-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
            </div>
            <div>
              <label className="label" htmlFor="set-email">
                Email
              </label>
              <input id="set-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="email" />
            </div>
            <div className="flex items-center justify-between gap-3 sm:col-span-2">
              <span className="text-[11px] text-zinc-500">
                {isAdmin ? 'Administrator' : 'Member'}
                {me?.created_at ? ` · joined ${formatDateTime(me.created_at)}` : ''}
              </span>
              <button type="submit" className="btn btn-primary h-9" disabled={profileBusy}>
                {profileBusy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                Save profile
              </button>
            </div>
          </form>
        </Section>

        <Section icon={KeyRound} title="Password" description="Changing your password signs out every other browser session.">
          <form onSubmit={savePassword} className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="pw-current">
                Current
              </label>
              <input id="pw-current" type="password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
            </div>
            <div>
              <label className="label" htmlFor="pw-next">
                New password
              </label>
              <input id="pw-next" type="password" className="input" value={next} onChange={(e) => setNext(e.target.value)} placeholder="Min. 8 characters" autoComplete="new-password" />
            </div>
            <div>
              <label className="label" htmlFor="pw-confirm">
                Confirm new
              </label>
              <input id="pw-confirm" type="password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
            </div>
            <div className="flex justify-end sm:col-span-3">
              <button type="submit" className="btn btn-primary h-9" disabled={passwordBusy || !current || !next || !confirm}>
                {passwordBusy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
                Change password
              </button>
            </div>
          </form>
        </Section>

        <Section
          icon={MonitorSmartphone}
          title="Active sessions"
          description="Browsers currently signed in to your account."
          action={
            otherSessions.length > 0 ? (
              <button type="button" className="btn btn-secondary h-8 shrink-0 px-2.5 text-xs" onClick={() => void revokeOthers()} disabled={sessionBusy !== null}>
                {sessionBusy === 'others' ? <Loader2 className="size-3.5 animate-spin" /> : <LogOut className="size-3.5" />}
                Sign out others
              </button>
            ) : undefined
          }
        >
          {sessionsQuery.isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="size-5 animate-spin text-indigo-400" />
            </div>
          ) : sessionsQuery.isError ? (
            <div className="flex items-center justify-between gap-3 text-sm text-red-300">
              <span>{(sessionsQuery.error as Error).message}</span>
              <button type="button" className="btn btn-secondary h-8 text-xs" onClick={() => void sessionsQuery.refetch()}>
                <RefreshCw className="size-3.5" /> Retry
              </button>
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-zinc-500">No active sessions found.</p>
          ) : (
            <div className="space-y-2">
              {sessions.map((session) => (
                <div key={session.id} className="flex items-center gap-3 rounded-lg border border-white/5 bg-zinc-950/40 px-3 py-2.5">
                  <MonitorSmartphone className="size-4 shrink-0 text-zinc-500" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm text-zinc-200">
                      <span className="truncate">{describeAgent(session.user_agent)}</span>
                      {session.isCurrent && <span className="chip bg-emerald-500/10 text-emerald-300">This device</span>}
                    </div>
                    <div className="truncate text-[11px] text-zinc-500">
                      {session.ip ? `${session.ip} · ` : ''}signed in {relativeTime(session.created_at) || formatDateTime(session.created_at)} · expires {formatDateTime(session.expires_at)}
                    </div>
                  </div>
                  {!session.isCurrent && (
                    <button
                      type="button"
                      className="btn btn-ghost h-8 shrink-0 px-2.5 text-xs text-red-300 hover:bg-red-500/15 hover:text-red-200"
                      onClick={() => void revokeSession(session.id)}
                      disabled={sessionBusy !== null}
                    >
                      {sessionBusy === session.id ? <Loader2 className="size-3.5 animate-spin" /> : <LogOut className="size-3.5" />}
                      Sign out
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Section>

        {isAdmin && (
          <Section icon={Shield} title="Server administration" description="Only administrators can change these settings.">
            {settingsQuery.isLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="size-5 animate-spin text-indigo-400" />
              </div>
            ) : (
              <form onSubmit={saveAdmin} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="set-appname">
                      App name
                    </label>
                    <input id="set-appname" className="input" value={appName} onChange={(e) => setAppName(e.target.value)} maxLength={60} placeholder="Filezee" />
                  </div>
                  <label className="flex cursor-pointer items-center justify-between gap-3 self-end rounded-lg border border-white/5 bg-zinc-950/40 px-3 py-2">
                    <span>
                      <span className="block text-sm font-medium text-zinc-200">Allow new registrations</span>
                      <span className="block text-[11px] text-zinc-500">Anyone with the URL can create a library</span>
                    </span>
                    <input type="checkbox" className="size-4 accent-indigo-500" checked={allowRegistration} onChange={(e) => setAllowRegistration(e.target.checked)} />
                  </label>
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="btn btn-primary h-9" disabled={adminBusy}>
                    {adminBusy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    Save server settings
                  </button>
                </div>
              </form>
            )}
          </Section>
        )}

        {isAdmin && (
          <Section icon={FolderOpen} title="Album analytics" description="Per-album counts and share view totals (admin only).">
            {adminAlbumsQuery.isLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="size-5 animate-spin text-indigo-400" />
              </div>
            ) : adminAlbumsQuery.isError ? (
              <div className="text-sm text-red-300">{(adminAlbumsQuery.error as Error).message}</div>
            ) : (adminAlbumsQuery.data?.albums?.length ?? 0) === 0 ? (
              <div className="rounded-lg border border-dashed border-white/10 px-4 py-6 text-center text-sm text-zinc-500">
                No albums yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-zinc-500">
                      <th className="py-2 pr-3 font-medium">Album</th>
                      <th className="py-2 pr-3 font-medium">Files</th>
                      <th className="py-2 pr-3 font-medium">Shares</th>
                      <th className="py-2 pr-3 font-medium">Views</th>
                      <th className="py-2 font-medium">Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminAlbumsQuery.data?.albums.map((album) => (
                      <tr key={album.id} className="border-b border-white/5 text-zinc-300">
                        <td className="py-2.5 pr-3 font-medium text-zinc-100">{album.name}</td>
                        <td className="py-2.5 pr-3">{Number(album.file_count ?? 0).toLocaleString()}</td>
                        <td className="py-2.5 pr-3">{Number(album.share_count ?? 0).toLocaleString()}</td>
                        <td className="py-2.5 pr-3">{Number(album.view_count ?? 0).toLocaleString()}</td>
                        <td className="py-2.5 text-zinc-500">{formatDateTime(album.updated_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        )}

        {isAdmin && (
          <Section icon={UserIcon} title="User management" description="Create and manage user accounts (admin only).">
            <form onSubmit={createUser} className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="new-user-name">Name</label>
                <input id="new-user-name" className="input" value={newUserName} onChange={(e) => setNewUserName(e.target.value)} placeholder="Full name" required />
              </div>
              <div>
                <label className="label" htmlFor="new-user-email">Email</label>
                <input id="new-user-email" type="email" className="input" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} placeholder="user@example.com" required />
              </div>
              <div>
                <label className="label" htmlFor="new-user-password">Password</label>
                <input id="new-user-password" type="password" className="input" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} placeholder="Min 8 characters" minLength={8} required />
              </div>
              <div>
                <label className="label" htmlFor="new-user-role">Role</label>
                <select id="new-user-role" className="input" value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as 'admin' | 'user')}>
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <button type="submit" className="btn btn-primary h-9" disabled={userBusy === 'create'}>
                  {userBusy === 'create' ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  Create user
                </button>
              </div>
            </form>

            <div className="mt-4 overflow-x-auto">
              {adminUsersQuery.isLoading ? (
                <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-indigo-400" /></div>
              ) : adminUsersQuery.isError ? (
                <div className="text-sm text-red-300">{(adminUsersQuery.error as Error).message}</div>
              ) : (
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-zinc-500">
                      <th className="py-2 pr-3 font-medium">Name</th>
                      <th className="py-2 pr-3 font-medium">Email</th>
                      <th className="py-2 pr-3 font-medium">Role</th>
                      <th className="py-2 pr-3 font-medium">Created</th>
                      <th className="py-2 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(adminUsersQuery.data?.users ?? []).map((u) => (
                      <tr key={u.id} className="border-b border-white/5 text-zinc-300">
                        <td className="py-2.5 pr-3 font-medium text-zinc-100">{u.name}</td>
                        <td className="py-2.5 pr-3 text-zinc-400">{u.email}</td>
                        <td className="py-2.5 pr-3">
                          <select
                            className="input h-8 w-28 py-0 text-xs"
                            value={u.role}
                            disabled={userBusy === u.id}
                            onChange={(e) => updateUserRole(u.id, e.target.value as 'admin' | 'user')}
                          >
                            <option value="user">User</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-500">{formatDateTime(u.created_at) || '—'}</td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            className="btn btn-ghost h-8 px-2 text-xs text-red-300 hover:bg-red-500/15 hover:text-red-200"
                            disabled={userBusy === u.id || u.id === me?.id}
                            onClick={() => deleteUser(u.id)}
                          >
                            {userBusy === u.id ? <Loader2 className="size-3.5 animate-spin" /> : null}
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Section>
        )}

        <Section icon={Settings2} title="Server capabilities" description="Optional media tools detected on the server at startup.">
          {!caps ? (
            <div className="flex justify-center py-4">
              <Loader2 className="size-5 animate-spin text-indigo-400" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <CapabilityBadge label="ffmpeg" ok={caps.ffmpeg} note="Needed for video posters, thumbnails and HLS streaming" />
                <CapabilityBadge label="ffprobe" ok={caps.ffprobe} note="Reads video dimensions and duration" />
                <CapabilityBadge label="Video thumbnails" ok={caps.videoThumbnails} note="Posters generated for uploaded videos" />
                <CapabilityBadge label="Video streaming (HLS)" ok={caps.hls} note="Browser-friendly video streams, originals untouched" />
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-white/5 bg-zinc-950/40 px-3 py-2.5 text-[11px] leading-relaxed text-zinc-500">
                <Film className="mt-0.5 size-3.5 shrink-0" />
                <p>
                  Photos, EXIF, thumbnails, downloads, albums and sharing work without any external tools. Install <code className="text-zinc-300">ffmpeg</code> and{' '}
                  <code className="text-zinc-300">ffprobe</code> on the server (included in the Docker image) to unlock video posters and adaptive streaming for formats
                  browsers can’t play directly.
                  {showFfprobeWarning ? ' They are not available right now.' : ''}
                </p>
              </div>
            </>
          )}
        </Section>

        <Section icon={Database} title="Storage & library" description="A snapshot of what this server stores for your account.">
          {statsQuery.isLoading || !totals ? (
            <div className="flex justify-center py-4">
              <Loader2 className="size-5 animate-spin text-indigo-400" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatTile label="Stored" value={formatBytes(totals.bytes)} hint={`${totals.files.toLocaleString()} files`} />
                <StatTile label="Trash" value={formatBytes(totals.trash_bytes)} hint={`${totals.trash.toLocaleString()} deleted`} />
                <StatTile label="Photos" value={totals.images.toLocaleString()} hint={`${totals.videos.toLocaleString()} videos`} />
                <StatTile label="Favorites" value={totals.favorites.toLocaleString()} hint={`${totals.albums.toLocaleString()} albums`} />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-500">
                <span>{totals.audio.toLocaleString()} audio · {totals.other.toLocaleString()} other files</span>
                <span>{totals.tags.toLocaleString()} tags · {totals.persons.toLocaleString()} people</span>
                <span>{totals.shares.toLocaleString()} share links</span>
                {totals.processing > 0 && <span className="text-indigo-300">{totals.processing} processing…</span>}
              </div>
              {Object.keys(queue).length > 0 && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-white/5 bg-zinc-950/40 px-3 py-2.5 text-[11px] text-zinc-500">
                  <HardDrive className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    Background queue:{' '}
                    {Object.entries(queue)
                      .map(([key, count]) => `${count} ${key}`)
                      .join(' · ')}
                  </span>
                </div>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-zinc-600">
                Originals are stored byte-for-byte as uploaded. By default files are organized by date ({`uploads/YYYY/MM/DD/`}). You can set an optional folder/event name below. Downloads always serve the original file.
              </p>
              <div className="mt-3 flex flex-col gap-2 rounded-lg border border-white/5 bg-zinc-950/40 px-3 py-3 sm:flex-row sm:items-end">
                <label className="block flex-1">
                  <span className="mb-1 block text-[11px] text-zinc-500">Upload folder / event name (optional)</span>
                  <input
                    className="input"
                    placeholder="e.g. Wedding 2026, Family, Office"
                    defaultValue={(() => { try { return localStorage.getItem('filezee_upload_folder') ?? ''; } catch { return ''; } })()}
                    onChange={(e) => { try { const v = e.target.value.trim(); if (v) localStorage.setItem('filezee_upload_folder', v); else localStorage.removeItem('filezee_upload_folder'); } catch {} }}
                  />
                </label>
                <p className="text-[11px] text-zinc-600 sm:max-w-[220px]">Leave empty to auto-organize by upload date. Used for new uploads.</p>
              </div>
            </>
          )}
        </Section>
      </div>
    </div>
  );
}
