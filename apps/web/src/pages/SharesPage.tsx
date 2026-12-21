import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  File as FileIcon,
  Folder,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import { copyText } from '../lib/clipboard';
import { formatDateTime, relativeTime } from '../lib/format';
import { generateStrongPassword } from '../lib/password';
import type { Share } from '../lib/types';
import { ConfirmDialog, Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

type Tab = 'active' | 'all' | 'inactive';

function shareState(share: Share): { label: string; className: string } {
  if (share.revokedAt) return { label: 'Revoked', className: 'bg-zinc-800 text-zinc-400' };
  if (share.expired) return { label: 'Expired', className: 'bg-amber-500/10 text-amber-300' };
  if (share.exhausted) return { label: 'View limit reached', className: 'bg-amber-500/10 text-amber-300' };
  return { label: 'Active', className: 'bg-emerald-500/10 text-emerald-300' };
}

export function SharesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>('active');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<Share | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [passwordTarget, setPasswordTarget] = useState<Share | null>(null);
  const [nextPassword, setNextPassword] = useState('');
  const [showNextPassword, setShowNextPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const sharesQuery = useQuery({
    queryKey: ['shares'],
    queryFn: () => api<{ shares: Share[] }>('/api/shares'),
  });

  const all = sharesQuery.data?.shares ?? [];
  const activeCount = all.filter((s) => s.active).length;
  const visible = all.filter((s) => (tab === 'all' ? true : tab === 'active' ? s.active : !s.active));

  const copy = async (share: Share) => {
    if (share.revokedAt) return;
    const ok = await copyText(share.url);
    toast(ok ? 'Share link copied' : 'Could not copy the link', ok ? 'success' : 'error');
    if (ok) {
      setCopiedId(share.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === share.id ? null : cur)), 1800);
    }
  };

  const revoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await api(`/api/shares/${revokeTarget.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['shares'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      toast('Share link revoked — it can no longer be opened', 'success');
      setRevokeTarget(null);
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setRevoking(false);
    }
  };

  const openPasswordModal = (share: Share) => {
    setPasswordTarget(share);
    setNextPassword('');
    setShowNextPassword(false);
  };

  const savePassword = async (remove = false) => {
    if (!passwordTarget) return;
    const value = remove ? '' : nextPassword;
    if (!remove && value.length < 4) {
      toast('Password must be at least 4 characters', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await api(`/api/shares/${passwordTarget.id}`, {
        method: 'PATCH',
        body: { password: remove ? null : value },
      });
      queryClient.invalidateQueries({ queryKey: ['shares'] });
      toast(remove ? 'Password removed from share link' : 'Share password updated', 'success');
      setPasswordTarget(null);
      setNextPassword('');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const tabs: { value: Tab; label: string; count: number }[] = [
    { value: 'active', label: 'Active', count: activeCount },
    { value: 'inactive', label: 'Inactive', count: all.length - activeCount },
    { value: 'all', label: 'All', count: all.length },
  ];

  return (
    <div className="mx-auto max-w-4xl px-3 pb-12 sm:px-5">
      <div className="flex flex-wrap items-center gap-3 pb-4 pt-4 sm:pt-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Shared links</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Public links you’ve created for files and albums. Revoke a link any time — the originals stay in your library.
          </p>
        </div>
      </div>

      <div className="mb-4 flex items-center gap-1 rounded-xl border border-white/5 bg-zinc-900/50 p-1">
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setTab(t.value)}
            className={clsx(
              'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:flex-none',
              tab === t.value ? 'bg-indigo-500/20 text-indigo-200' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100',
            )}
          >
            {t.label}
            <span className={clsx('rounded-full px-1.5 text-[10px]', tab === t.value ? 'bg-indigo-400/20' : 'bg-white/5')}>{t.count}</span>
          </button>
        ))}
      </div>

      {sharesQuery.isLoading ? (
        <div className="flex justify-center py-24">
          <Loader2 className="size-7 animate-spin text-indigo-400" />
        </div>
      ) : sharesQuery.isError ? (
        <div className="flex flex-col items-center gap-3 py-24 text-center">
          <div className="text-sm text-red-300">{(sharesQuery.error as Error).message}</div>
          <button type="button" className="btn btn-secondary" onClick={() => void sharesQuery.refetch()}>
            <RefreshCw className="size-4" /> Try again
          </button>
        </div>
      ) : all.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-4 py-20 text-center">
          <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-600">
            <Link2 className="size-8" />
          </div>
          <h2 className="text-base font-semibold text-zinc-200">No shared links yet</h2>
          <p className="mt-1.5 max-w-md text-sm leading-relaxed text-zinc-500">
            Open any photo or video and press the share button, or share a whole album. You can protect links with a password,
            set an expiry date, limit views and choose whether visitors may download the originals.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/" className="btn btn-primary">
              <Share2 className="size-4" /> Browse library
            </Link>
            <Link to="/albums" className="btn btn-secondary">
              <Folder className="size-4" /> Go to albums
            </Link>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 px-4 py-16 text-center text-sm text-zinc-500">
          {tab === 'active' ? 'No active links right now.' : tab === 'inactive' ? 'No expired or revoked links.' : 'Nothing here.'}
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((share) => {
            const state = shareState(share);
            const dead = !!share.revokedAt;
            return (
              <div key={share.id} className={clsx('card p-4', dead && 'opacity-70')}>
                <div className="flex flex-wrap items-start gap-3">
                  <div
                    className={clsx(
                      'flex size-10 shrink-0 items-center justify-center rounded-xl',
                      share.kind === 'album' ? 'bg-fuchsia-500/10 text-fuchsia-300' : 'bg-indigo-500/10 text-indigo-300',
                    )}
                  >
                    {share.kind === 'album' ? <Folder className="size-5" /> : <FileIcon className="size-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-sm font-semibold text-zinc-100">{share.title || share.targetName || 'Shared link'}</h2>
                      <span className={clsx('chip', state.className)}>{state.label}</span>
                      {share.hasPassword && (
                        <span className="chip bg-amber-500/10 text-amber-300">
                          <Lock className="size-3" /> Password
                        </span>
                      )}
                      <span className="chip bg-white/5 text-zinc-400">
                        {share.allowDownload ? 'Downloads on' : 'View only'}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-zinc-500">
                      {share.kind === 'album' ? 'Album' : 'File'}
                      {share.targetName ? ` · ${share.targetName}` : ''} · created {relativeTime(share.createdAt) || formatDateTime(share.createdAt)}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
                      <span className="flex items-center gap-1">
                        <Clock className="size-3" />
                        {share.expiresAt ? `Expires ${formatDateTime(share.expiresAt)}` : 'Never expires'}
                      </span>
                      <span className="flex items-center gap-1">
                        <Eye className="size-3" />
                        {share.maxViews !== null ? `${share.viewCount} of ${share.maxViews} views` : `${share.viewCount} view${share.viewCount === 1 ? '' : 's'}`}
                      </span>
                    </div>

                    {!dead && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <input
                          readOnly
                          value={share.url}
                          onFocus={(e) => e.target.select()}
                          className="input h-8 min-w-0 flex-1 basis-52 py-1 font-mono text-[11px] text-zinc-400"
                          aria-label="Share link URL"
                        />
                        <button type="button" className="btn btn-secondary h-8 px-2.5 text-xs" onClick={() => copy(share)}>
                          {copiedId === share.id ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                          {copiedId === share.id ? 'Copied' : 'Copy'}
                        </button>
                        <button type="button" className="btn btn-secondary h-8 px-2.5 text-xs" onClick={() => openPasswordModal(share)}>
                          <KeyRound className="size-3.5" />
                          {share.hasPassword ? 'Change password' : 'Set password'}
                        </button>
                        <a className="btn btn-ghost h-8 px-2.5 text-xs" href={share.url} target="_blank" rel="noreferrer">
                          <ExternalLink className="size-3.5" /> Open
                        </a>
                      </div>
                    )}
                  </div>

                  {!dead && (
                    <button
                      type="button"
                      className="btn btn-ghost h-8 shrink-0 px-2.5 text-xs text-red-300 hover:bg-red-500/15 hover:text-red-200"
                      onClick={() => setRevokeTarget(share)}
                    >
                      <Trash2 className="size-3.5" /> Revoke
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={passwordTarget !== null}
        onClose={() => {
          if (!savingPassword) setPasswordTarget(null);
        }}
        title={passwordTarget?.hasPassword ? 'Change share password' : 'Set share password'}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            {passwordTarget?.hasPassword ? (
              <button
                type="button"
                className="btn btn-ghost text-xs text-red-300 hover:bg-red-500/15 hover:text-red-200"
                onClick={() => void savePassword(true)}
                disabled={savingPassword}
              >
                Remove password
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setPasswordTarget(null)} disabled={savingPassword}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void savePassword(false)}
                disabled={savingPassword || nextPassword.length < 4}
              >
                {savingPassword ? 'Saving…' : 'Save password'}
              </button>
            </div>
          </div>
        }
      >
        <p className="mb-3 text-xs text-zinc-400">
          {passwordTarget?.hasPassword
            ? 'Updating the password immediately requires visitors to unlock the link again.'
            : 'Require visitors to enter a password before viewing this link.'}
        </p>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label className="label mb-0" htmlFor="edit-share-password">New password</label>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
            onClick={() => {
              setNextPassword(generateStrongPassword());
              setShowNextPassword(true);
            }}
          >
            <Sparkles className="size-3" /> Generate strong password
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            id="edit-share-password"
            type={showNextPassword ? 'text' : 'password'}
            autoFocus
            autoComplete="new-password"
            className="input font-mono text-xs"
            value={nextPassword}
            onChange={(e) => setNextPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && nextPassword.length >= 4) void savePassword(false);
            }}
            placeholder="At least 4 characters"
          />
          {nextPassword && (
            <>
              <button
                type="button"
                className="btn-icon shrink-0 border border-white/10"
                onClick={() => setShowNextPassword((v) => !v)}
                title={showNextPassword ? 'Hide password' : 'Show password'}
                aria-label={showNextPassword ? 'Hide password' : 'Show password'}
              >
                {showNextPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
              <button
                type="button"
                className="btn-icon shrink-0 border border-white/10"
                onClick={async () => {
                  const ok = await copyText(nextPassword);
                  toast(ok ? 'Password copied' : 'Could not copy password', ok ? 'success' : 'error');
                }}
                title="Copy password"
                aria-label="Copy password"
              >
                <Copy className="size-4" />
              </button>
            </>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        onConfirm={revoke}
        title="Revoke this link?"
        message={
          <>
            “{revokeTarget?.title || revokeTarget?.targetName || 'This link'}” will stop working immediately. Anyone who still has
            the link will see that it was revoked. The files stay in your library.
          </>
        }
        confirmLabel="Revoke link"
        danger
        busy={revoking}
      />
    </div>
  );
}
