import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save, Trash2, UserPlus, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { formatDateTime } from '../lib/format';
import { useToast } from '../components/Toast';

type AdminUser = { id: string; name: string; email: string; role: 'admin' | 'user'; created_at?: string; last_login_at?: string | null };

export function UsersPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const meQuery = useMe();
  const me = meQuery.data?.user;
  const isAdmin = me?.role === 'admin' || Boolean((me as unknown as { is_admin?: boolean } | undefined)?.is_admin);

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api<{ users: AdminUser[] }>('/api/admin/users'),
    enabled: isAdmin,
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'user'>('user');
  const [busy, setBusy] = useState<string | null>(null);

  const createUser = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('create');
    try {
      await api('/api/admin/users', { method: 'POST', body: { name: name.trim(), email: email.trim(), password, role } });
      setName(''); setEmail(''); setPassword(''); setRole('user');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast('User created', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const updateUserRole = async (id: string, nextRole: 'admin' | 'user') => {
    setBusy(id);
    try {
      await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { role: nextRole } });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast('User updated', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const deleteUser = async (id: string) => {
    if (!window.confirm('Delete this user? This cannot be undone.')) return;
    setBusy(id);
    try {
      await api(`/api/admin/users/${id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast('User deleted', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  if (meQuery.isLoading) {
    return <div className="flex justify-center py-20"><Loader2 className="size-7 animate-spin text-indigo-400" /></div>;
  }
  if (!isAdmin) {
    return (
      <div className="px-3 pb-10 sm:px-5">
        <div className="mt-6 card p-6 text-sm text-zinc-400">Admin access required.</div>
      </div>
    );
  }

  const users = usersQuery.data?.users ?? [];

  return (
    <div className="px-3 pb-10 sm:px-5">
      <div className="pb-4 pt-4 sm:pt-5">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Users</h1>
        <p className="mt-0.5 text-sm text-zinc-500">Create and manage user accounts.</p>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card p-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <div className="flex size-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300"><UserPlus className="size-4" /></div>
            Add user
          </div>
          <form onSubmit={createUser} className="space-y-3">
            <div>
              <label className="label" htmlFor="u-name">Name</label>
              <input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="u-email">Email</label>
              <input id="u-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="u-pass">Password</label>
              <input id="u-pass" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
            </div>
            <div>
              <label className="label" htmlFor="u-role">Role</label>
              <select id="u-role" className="input" value={role} onChange={(e) => setRole(e.target.value as 'admin' | 'user')}>
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <button type="submit" className="btn btn-primary w-full" disabled={busy === 'create'}>
              {busy === 'create' ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Create user
            </button>
          </form>
        </div>

        <div className="card p-5 xl:col-span-2">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <div className="flex size-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300"><Users className="size-4" /></div>
            All users
            <span className="ml-auto rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-zinc-400">{users.length}</span>
          </div>

          {usersQuery.isLoading ? (
            <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-indigo-400" /></div>
          ) : usersQuery.isError ? (
            <div className="text-sm text-red-300">{(usersQuery.error as Error).message}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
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
                  {users.map((u) => (
                    <tr key={u.id} className="border-b border-white/5 text-zinc-300">
                      <td className="py-2.5 pr-3 font-medium text-zinc-100">{u.name}</td>
                      <td className="py-2.5 pr-3 text-zinc-400">{u.email}</td>
                      <td className="py-2.5 pr-3">
                        <select className="input h-8 w-28 py-0 text-xs" value={u.role} disabled={busy === u.id} onChange={(e) => updateUserRole(u.id, e.target.value as 'admin' | 'user')}>
                          <option value="user">User</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-500">{formatDateTime(u.created_at) || '—'}</td>
                      <td className="py-2.5">
                        <button type="button" className="btn btn-ghost h-8 px-2 text-xs text-red-300 hover:bg-red-500/15 hover:text-red-200" disabled={busy === u.id || u.id === me?.id} onClick={() => deleteUser(u.id)}>
                          {busy === u.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
