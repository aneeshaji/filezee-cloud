import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Copy, ExternalLink, Eye, EyeOff, KeyRound, Link2, Lock, Share2, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { copyText } from '../lib/clipboard';
import { formatDateTime } from '../lib/format';
import { generateStrongPassword } from '../lib/password';
import type { Share } from '../lib/types';
import { Modal } from './Modal';
import { useToast } from './Toast';

export type ShareTarget =
  | { kind: 'file'; fileId: string; title: string }
  | { kind: 'album'; albumId: string; title: string };

const EXPIRY_OPTIONS = [
  { value: 'never', label: 'Never expires' },
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: 'custom', label: 'Custom date…' },
];

export function ShareDialog({
  open,
  onClose,
  target,
}: {
  open: boolean;
  onClose: () => void;
  target: ShareTarget | null;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [expiry, setExpiry] = useState('never');
  const [customExpiry, setCustomExpiry] = useState('');
  const [allowDownload, setAllowDownload] = useState(true);
  const [maxViews, setMaxViews] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Share | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingPwId, setEditingPwId] = useState<string | null>(null);
  const [editingPwValue, setEditingPwValue] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const targetKind = target?.kind ?? null;
  const targetId = target ? (target.kind === 'file' ? target.fileId : target.albumId) : null;
  const targetTitle = target?.title ?? '';

  useEffect(() => {
    if (!open) return;
    setTitle(targetTitle);
    setPassword('');
    setShowPassword(false);
    setExpiry('never');
    setCustomExpiry('');
    setAllowDownload(true);
    setMaxViews('');
    setCreated(null);
    setEditingPwId(null);
    setEditingPwValue('');
  }, [open, targetKind, targetId]);

  const sharesQuery = useQuery({
    queryKey: ['shares'],
    queryFn: () => api<{ shares: Share[] }>('/api/shares'),
    enabled: open,
  });

  const existing = (sharesQuery.data?.shares ?? []).filter((s) => {
    if (!target || s.revokedAt || s.kind !== target.kind) return false;
    return target.kind === 'file' ? s.fileId === target.fileId : s.albumId === target.albumId;
  });

  const copy = async (share: Share) => {
    const ok = await copyText(share.url);
    toast(ok ? 'Link copied to clipboard' : 'Could not copy — select the link manually', ok ? 'success' : 'error');
    if (ok) {
      setCopiedId(share.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === share.id ? null : cur)), 1800);
    }
  };

  const create = async () => {
    if (!target) return;
    let expiresAt: string | undefined;
    const now = Date.now();
    if (expiry === '1h') expiresAt = new Date(now + 3600_000).toISOString();
    else if (expiry === '1d') expiresAt = new Date(now + 86_400_000).toISOString();
    else if (expiry === '7d') expiresAt = new Date(now + 7 * 86_400_000).toISOString();
    else if (expiry === '30d') expiresAt = new Date(now + 30 * 86_400_000).toISOString();
    else if (expiry === 'custom') {
      const date = new Date(customExpiry);
      if (!customExpiry || Number.isNaN(date.getTime()) || date.getTime() <= now) {
        toast('Choose an expiry date in the future', 'error');
        return;
      }
      expiresAt = date.toISOString();
    }
    if (password && password.length < 4) {
      toast('Password must be at least 4 characters', 'error');
      return;
    }
    const views = maxViews.trim() ? Math.max(1, Math.trunc(Number(maxViews))) : null;
    if (views !== null && !Number.isFinite(views)) {
      toast('Max views must be a number', 'error');
      return;
    }

    setCreating(true);
    try {
      const res = await api<{ share: Share }>('/api/shares', {
        method: 'POST',
        body: {
          kind: target.kind,
          fileId: target.kind === 'file' ? target.fileId : undefined,
          albumId: target.kind === 'album' ? target.albumId : undefined,
          title: title.trim() || undefined,
          password: password || undefined,
          expiresAt,
          allowDownload,
          maxViews: views,
        },
      });
      setCreated(res.share);
      queryClient.invalidateQueries({ queryKey: ['shares'] });
      toast('Share link created', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (share: Share) => {
    try {
      await api(`/api/shares/${share.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['shares'] });
      if (created?.id === share.id) setCreated(null);
      toast('Share link revoked', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const updateSharePassword = async (shareId: string, remove = false) => {
    if (!remove && editingPwValue.length < 4) {
      toast('Password must be at least 4 characters', 'error');
      return;
    }
    setSavingPw(true);
    try {
      await api(`/api/shares/${shareId}`, {
        method: 'PATCH',
        body: { password: remove ? null : editingPwValue },
      });
      queryClient.invalidateQueries({ queryKey: ['shares'] });
      toast(remove ? 'Password removed' : 'Share password updated', 'success');
      setEditingPwId(null);
      setEditingPwValue('');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <Share2 className="size-4 text-indigo-400" /> Share {target?.kind === 'album' ? 'album' : 'file'}
        </span>
      }
      footer={
        created ? (
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={create} disabled={creating || !target}>
              {creating ? 'Creating…' : 'Create link'}
            </button>
          </>
        )
      }
    >
      {created ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-3 text-sm text-emerald-300">
            <Check className="size-4 shrink-0" />
            Your link is ready — anyone with it can view{created.allowDownload ? ' and download' : ''} the original quality.
          </div>
          <div className="flex items-center gap-2">
            <input readOnly className="input font-mono text-xs" value={created.url} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn btn-primary shrink-0" onClick={() => copy(created)}>
              {copiedId === created.id ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copiedId === created.id ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <a className="btn btn-secondary" href={created.url} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" /> Open link
            </a>
            <button type="button" className="btn btn-ghost" onClick={() => setCreated(null)}>
              Create another
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-zinc-400">
            {created.hasPassword && (
              <span className="chip bg-amber-500/10 text-amber-300">
                <Lock className="size-3" /> Password protected
              </span>
            )}
            <span className="chip bg-white/5">
              <Clock className="size-3" /> {created.expiresAt ? `Expires ${formatDateTime(created.expiresAt)}` : 'Never expires'}
            </span>
            <span className="chip bg-white/5">{created.allowDownload ? 'Downloads allowed' : 'View only'}</span>
            {created.maxViews && <span className="chip bg-white/5">Max {created.maxViews} views</span>}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-zinc-500">Sharing</div>
            <div className="row-span-2 flex items-center gap-2 rounded-lg border border-white/5 bg-zinc-950/50 px-3 py-2 text-sm text-zinc-200">
              {target?.kind === 'album' ? <Link2 className="size-4 text-indigo-400" /> : <Share2 className="size-4 text-indigo-400" />}
              <span className="truncate">{target?.title}</span>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="share-title">Link title</label>
            <input id="share-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Shown on the share page" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="share-expiry">Expires</label>
              <select id="share-expiry" className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)}>
                {EXPIRY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="share-views">Max views <span className="normal-case text-zinc-600">(optional)</span></label>
              <input id="share-views" type="number" min={1} className="input" value={maxViews} onChange={(e) => setMaxViews(e.target.value)} placeholder="Unlimited" />
            </div>
          </div>

          {expiry === 'custom' && (
            <div>
              <label className="label" htmlFor="share-custom">Expiry date &amp; time</label>
              <input id="share-custom" type="datetime-local" className="input" value={customExpiry} onChange={(e) => setCustomExpiry(e.target.value)} />
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="label mb-0" htmlFor="share-password">Password <span className="normal-case text-zinc-600">(optional)</span></label>
              <button
                type="button"
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
                onClick={() => {
                  const pw = generateStrongPassword();
                  setPassword(pw);
                  setShowPassword(true);
                }}
              >
                <Sparkles className="size-3" /> Generate strong password
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                id="share-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                className="input font-mono text-xs"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Leave empty for no password"
              />
              {password && (
                <>
                  <button
                    type="button"
                    className="btn-icon shrink-0 border border-white/10"
                    onClick={() => setShowPassword((v) => !v)}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                  <button
                    type="button"
                    className="btn-icon shrink-0 border border-white/10"
                    onClick={async () => {
                      const ok = await copyText(password);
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
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/5 bg-zinc-950/40 px-3 py-2.5">
            <span>
              <span className="block text-sm font-medium text-zinc-200">Allow downloads</span>
              <span className="block text-xs text-zinc-500">Visitors can save the original, unmodified files</span>
            </span>
            <input type="checkbox" className="size-4 accent-indigo-500" checked={allowDownload} onChange={(e) => setAllowDownload(e.target.checked)} />
          </label>

          {existing.length > 0 && (
            <div className="pt-1">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Active links for this {target?.kind}</div>
              <div className="space-y-2">
                {existing.map((share) => (
                  <div key={share.id} className="rounded-lg border border-white/5 bg-zinc-950/40 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs text-zinc-300">
                          {share.hasPassword && <Lock className="size-3 text-amber-400" />}
                          <span className="truncate">{share.title}</span>
                          {!share.active && <span className="chip bg-zinc-800 text-zinc-400">{share.expired ? 'Expired' : 'Limit reached'}</span>}
                        </div>
                        <div className="truncate text-[11px] text-zinc-500">
                          {share.expiresAt ? `Expires ${formatDateTime(share.expiresAt)}` : 'No expiry'} · {share.viewCount} view{share.viewCount === 1 ? '' : 's'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-icon p-1.5"
                        onClick={() => {
                          setEditingPwId(editingPwId === share.id ? null : share.id);
                          setEditingPwValue('');
                        }}
                        title={share.hasPassword ? 'Change password' : 'Set password'}
                      >
                        <KeyRound className="size-4" />
                      </button>
                      <button type="button" className="btn-icon p-1.5" onClick={() => copy(share)} title="Copy link">
                        {copiedId === share.id ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
                      </button>
                      <button type="button" className="btn-icon p-1.5 hover:bg-red-500/15 hover:text-red-300" onClick={() => revoke(share)} title="Revoke link">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    {editingPwId === share.id && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-2">
                        <input
                          type="text"
                          autoComplete="new-password"
                          className="input h-8 min-w-0 flex-1 py-1 font-mono text-xs"
                          value={editingPwValue}
                          onChange={(e) => setEditingPwValue(e.target.value)}
                          placeholder="New password (min 4 chars)"
                        />
                        <button
                          type="button"
                          className="btn btn-secondary h-8 px-2 text-xs"
                          onClick={() => setEditingPwValue(generateStrongPassword())}
                          title="Generate strong password"
                        >
                          <Sparkles className="size-3.5 text-indigo-400" />
                        </button>
                        {editingPwValue && (
                          <button
                            type="button"
                            className="btn btn-secondary h-8 px-2 text-xs"
                            onClick={async () => {
                              const ok = await copyText(editingPwValue);
                              toast(ok ? 'Password copied' : 'Could not copy', ok ? 'success' : 'error');
                            }}
                            title="Copy password"
                          >
                            <Copy className="size-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary h-8 px-2.5 text-xs"
                          onClick={() => void updateSharePassword(share.id, false)}
                          disabled={savingPw || editingPwValue.length < 4}
                        >
                          Save
                        </button>
                        {share.hasPassword && (
                          <button
                            type="button"
                            className="btn btn-ghost h-8 px-2 text-xs text-red-300 hover:bg-red-500/15"
                            onClick={() => void updateSharePassword(share.id, true)}
                            disabled={savingPw}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
