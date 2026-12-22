import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Images,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  TimerOff,
  Unlock,
} from 'lucide-react';
import { ApiError, api, qs } from '../lib/api';
import { formatDateTime, pluralize } from '../lib/format';
import { MediaContext, publicMedia } from '../lib/media';
import type { FileItem, FileListResponse, PublicShareMeta } from '../lib/types';
import { Lightbox } from '../components/Lightbox';
import { PhotoGrid } from '../components/PhotoGrid';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 60;

function FilezeeMark() {
  return (
    <div className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-lg shadow-indigo-950/60 ring-1 ring-white/20">
      <svg viewBox="0 0 24 24" className="size-5 text-white" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2.5L4.5 5.8v5.7c0 5 3.2 9.4 7.5 10.5 4.3-1.1 7.5-5.5 7.5-10.5V5.8L12 2.5z" fill="currentColor" fillOpacity="0.14" />
        <rect x="8.2" y="8.5" width="7.6" height="6.8" rx="1.6" />
        <circle cx="10.8" cy="11.1" r="0.9" fill="currentColor" stroke="none" />
        <path d="M9.2 14.3l2.2-2.2 1.7 1.6 1.2-1.1 1.3 1.7" />
      </svg>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex select-none items-center gap-2.5">
      <FilezeeMark />
      <div className="min-w-0 leading-tight">
        <div className="flex items-center gap-1.5 text-[15px] font-bold tracking-tight text-white">
          <span>Filezee</span>
          <span className="hidden rounded-full border border-indigo-400/25 bg-indigo-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-indigo-300 sm:inline-block">
            Private
          </span>
        </div>
        <div className="truncate text-[11px] text-zinc-400">Encrypted personal cloud</div>
      </div>
    </div>
  );
}

function CenteredMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-zinc-950 px-4 py-10 text-zinc-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.16),transparent_55%)]" />
      <div className="relative w-full max-w-md">{children}</div>
    </div>
  );
}

function ShareUnavailable({ error }: { error: unknown }) {
  const status = error instanceof ApiError ? error.status : 0;
  const code = error instanceof ApiError ? error.code : 'error';
  const network = error instanceof ApiError && error.code === 'network';

  let icon = <AlertTriangle className="size-8 text-amber-400" />;
  let title = 'This link is unavailable';
  let message = error instanceof Error ? error.message : 'Something went wrong while opening this link.';
  if (code === 'revoked') {
    icon = <Link2 className="size-8 text-zinc-400" />;
    title = 'This link was revoked';
    message = 'The owner has turned off this share link. Ask them for a new one if you still need access.';
  } else if (code === 'limit_reached' || code === 'view_limit') {
    icon = <Clock className="size-8 text-amber-400" />;
    title = 'View limit reached';
    message = 'This share link has been opened as many times as its owner allowed.';
  } else if (code === 'expired' || status === 410) {
    icon = <TimerOff className="size-8 text-amber-400" />;
    title = 'This link has expired';
    message = 'This share link is no longer valid. Ask the owner to create a fresh link.';
  } else if (status === 404 || code === 'not_found') {
    icon = <Link2 className="size-8 text-zinc-400" />;
    title = 'Link not found';
    message = 'Check that the link is complete and try again.';
  } else if (network) {
    title = 'Cannot reach the server';
  }

  return (
    <CenteredMessage>
      <div className="mb-6 flex justify-center">
        <Brand />
      </div>
      <div className="rounded-2xl border border-white/10 bg-zinc-900/75 p-6 text-center shadow-2xl shadow-black/50 backdrop-blur-xl sm:p-8">
        <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/10">{icon}</div>
        <h1 className="text-lg font-semibold text-white">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">{message}</p>
        {network && (
          <div className="mt-6 flex justify-center">
            <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
              <RefreshCw className="size-4" /> Retry
            </button>
          </div>
        )}
      </div>
    </CenteredMessage>
  );
}

function PasswordGate({
  token,
  meta,
  onUnlocked,
}: {
  token: string;
  meta: PublicShareMeta;
  onUnlocked: () => void;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Enter the password to continue');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(`/api/public/shares/${encodeURIComponent(token)}/unlock`, {
        method: 'POST',
        body: { password },
      });
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlock this link');
    } finally {
      setBusy(false);
    }
  };

  return (
    <CenteredMessage>
      <div className="mb-6 flex justify-center">
        <Brand />
      </div>
      <div className="rounded-2xl border border-white/10 bg-zinc-900/80 p-6 shadow-2xl shadow-black/60 backdrop-blur-xl sm:p-7">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-amber-500/10 ring-1 ring-amber-400/20">
          <Lock className="size-7 text-amber-400" />
        </div>
        <h1 className="text-center text-lg font-semibold text-white">Protected {meta.kind === 'album' ? 'album' : 'file'}</h1>
        <p className="mt-1.5 text-center text-sm leading-relaxed text-zinc-400">
          {meta.ownerName ? `${meta.ownerName} shared` : 'Someone shared'} {meta.kind === 'album' ? 'an album' : 'a file'} with you.
          Enter the password to view{meta.allowDownload ? ' and download' : ''} it.
        </p>
        <form onSubmit={submit} className="mt-5 space-y-3.5">
          <div>
            <label className="label" htmlFor="share-password">
              Password
            </label>
            <input
              id="share-password"
              type="password"
              className="input h-11"
              autoFocus
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter share password"
            />
          </div>
          {error && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300" role="alert">
              {error}
            </div>
          )}
          <button type="submit" className="btn btn-primary h-11 w-full" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Unlock className="size-4" />}
            {busy ? 'Unlocking…' : 'Unlock access'}
          </button>
        </form>
      </div>
      <div className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-zinc-500">
        <ShieldCheck className="size-3.5 text-emerald-400/80" />
        <span>Session protected · No tracking · Original quality</span>
      </div>
    </CenteredMessage>
  );
}

function ShareGallery({ token, meta, onLock }: { token: string; meta: PublicShareMeta; onLock: () => void }) {
  const [viewer, setViewer] = useState<number | null>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const media = useMemo(() => publicMedia(token, meta.allowDownload), [token, meta.allowDownload]);
  const album = meta.kind === 'album';

  const filesQuery = useInfiniteQuery({
    queryKey: ['public-share-files', token],
    queryFn: ({ pageParam }) =>
      api<FileListResponse>(
        `/api/public/shares/${encodeURIComponent(token)}/files${qs({ limit: PAGE_SIZE, offset: pageParam, sort: 'taken_desc' })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.items.length : undefined),
    retry: false,
  });

  const items: FileItem[] = useMemo(() => filesQuery.data?.pages.flatMap((p) => p.items) ?? [], [filesQuery.data]);
  const total = filesQuery.data?.pages[0]?.total ?? meta.fileCount ?? items.length;

  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = filesQuery;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '700px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  const lock = async () => {
    try {
      await api(`/api/public/shares/${encodeURIComponent(token)}/lock`, { method: 'POST' });
      queryClient.removeQueries({ queryKey: ['public-share-files', token] });
      setViewer(null);
      onLock();
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  if (filesQuery.isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-zinc-950">
        <div className="flex flex-col items-center gap-3 text-sm text-zinc-400">
          <Loader2 className="size-7 animate-spin text-indigo-400" />
          Opening shared {album ? 'album' : 'file'}…
        </div>
      </div>
    );
  }

  if (filesQuery.isError) {
    return <ShareUnavailable error={filesQuery.error} />;
  }

  const downloadAll = media.downloadAllUrl;
  const downloadLabel = album ? 'Download all' : 'Download original';

  // Single-file shares open straight into the full-screen viewer.
  if (!album && items[0]) {
    return (
      <MediaContext.Provider value={media}>
        <Lightbox items={[items[0]]} index={0} onIndex={() => {}} onClose={() => {}} standalone />
      </MediaContext.Provider>
    );
  }

  return (
    <MediaContext.Provider value={media}>
      <div className="relative flex min-h-dvh flex-col bg-zinc-950 text-zinc-100">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.18),transparent_65%)]" />

        <header className="sticky top-0 z-30 border-b border-white/10 bg-zinc-950/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-3 py-3 sm:px-6">
            <Brand />
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {meta.passwordProtected && (
                <button type="button" className="btn btn-secondary h-9 px-2.5 text-xs sm:px-3" onClick={lock} title="Lock this share again" aria-label="Lock share">
                  <Lock className="size-4" />
                  <span className="hidden sm:inline">Lock</span>
                </button>
              )}
              {meta.allowDownload && downloadAll && (
                <a className="btn btn-primary h-9 px-3 text-xs sm:px-3.5" href={downloadAll}>
                  <Download className="size-4" />
                  <span>{album ? 'Download' : downloadLabel}</span>
                  {album && total > 1 && <span className="hidden sm:inline">all (.zip)</span>}
                </a>
              )}
            </div>
          </div>
        </header>

        <main className="relative mx-auto w-full max-w-6xl flex-1 px-3 pb-14 pt-4 sm:px-6 sm:pt-6">
          <section className="mb-5 rounded-2xl border border-white/10 bg-gradient-to-br from-zinc-900/90 via-zinc-900/60 to-indigo-950/30 p-4 shadow-xl shadow-black/30 sm:mb-6 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-400/20">
                <Images className="size-3" /> Shared album
              </span>
              {meta.passwordProtected && (
                <span className="chip bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-400/20">
                  <ShieldCheck className="size-3" /> Protected
                </span>
              )}
              <span className="text-xs text-zinc-400">
                {pluralize(total, 'item')}
                {meta.ownerName ? ` · shared by ${meta.ownerName}` : ''}
              </span>
            </div>

            <h1 className="mt-3 break-words text-xl font-bold tracking-tight text-white sm:text-3xl">
              {meta.title || 'Shared album'}
            </h1>
            {meta.description && (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-300">{meta.description}</p>
            )}

            <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                {meta.allowDownload ? (
                  <>
                    <CheckCircle2 className="size-3.5 text-emerald-400" />
                    <span>Original quality downloads enabled</span>
                  </>
                ) : (
                  <>
                    <Eye className="size-3.5 text-zinc-400" />
                    <span>View only · downloads disabled</span>
                  </>
                )}
              </span>
              {meta.expiresAt && (
                <span className="inline-flex items-center gap-1.5 text-amber-300/90">
                  <Clock className="size-3.5" /> Expires {formatDateTime(meta.expiresAt)}
                </span>
              )}
            </div>
          </section>

          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-4 py-20 text-center">
              <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-600">
                <Images className="size-8" />
              </div>
              <h2 className="text-base font-semibold text-zinc-200">Nothing here yet</h2>
              <p className="mt-1.5 max-w-sm text-sm text-zinc-500">The owner hasn’t added any files to this album.</p>
            </div>
          ) : (
            <>
              <PhotoGrid items={items} onOpen={(index) => setViewer(index)} />
              <div ref={sentinelRef} className="flex h-10 items-center justify-center pb-4 pt-4 text-xs text-zinc-600">
                {isFetchingNextPage ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="size-4 animate-spin" /> Loading more…
                  </span>
                ) : hasNextPage ? (
                  <button type="button" className="btn btn-ghost text-xs" onClick={() => void fetchNextPage()}>
                    Load more
                  </button>
                ) : (
                  <span>End of album</span>
                )}
              </div>
            </>
          )}
        </main>

        <footer className="relative border-t border-white/10 bg-zinc-950/70 py-6 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 text-center sm:flex-row sm:justify-between sm:text-left sm:px-6">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-indigo-500/15">
                <ShieldCheck className="size-4 text-indigo-400" />
              </div>
              <div>
                <div className="text-sm font-semibold text-zinc-200">Filezee</div>
                <div className="text-[11px] text-zinc-500">Private Cloud Sharing</div>
              </div>
            </div>
            
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-emerald-300">
                <Lock className="size-3" /> Private access
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/20 bg-indigo-500/10 px-3 py-1 text-indigo-300">
                <CheckCircle2 className="size-3" /> Original quality
              </span>
            </div>
            
            <div className="text-[11px] text-zinc-500">
              Developed by{' '}
              <a
                href="http://aneeshajithkumar.online/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-indigo-400 underline-offset-2 hover:text-indigo-300 hover:underline"
              >
                Aneesh ajithkumar
              </a>
            </div>
          </div>
        </footer>

        {viewer !== null && items[viewer] && (
          <Lightbox items={items} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />
        )}
      </div>
    </MediaContext.Provider>
  );
}

export function SharePage() {
  const { token = '' } = useParams<{ token: string }>();
  const queryClient = useQueryClient();

  const metaQuery = useQuery({
    queryKey: ['public-share', token],
    queryFn: () => api<PublicShareMeta>(`/api/public/shares/${encodeURIComponent(token)}`),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  // Reflect the shared title in the browser tab and prevent search indexing / referrer leakage.
  useEffect(() => {
    const title = metaQuery.data?.title;
    document.title = title ? `${title} · Filezee` : 'Protected share · Filezee';

    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow, noarchive';
    document.head.appendChild(robots);

    const referrer = document.createElement('meta');
    referrer.name = 'referrer';
    referrer.content = 'no-referrer';
    document.head.appendChild(referrer);

    return () => {
      document.title = 'Filezee';
      robots.remove();
      referrer.remove();
    };
  }, [metaQuery.data?.title]);

  if (metaQuery.isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-zinc-950">
        <Loader2 className="size-8 animate-spin text-indigo-400" />
      </div>
    );
  }

  if (metaQuery.isError) {
    return <ShareUnavailable error={metaQuery.error} />;
  }

  const meta = metaQuery.data;
  if (!meta) return null;

  if (meta.needsPassword) {
    return (
      <PasswordGate
        token={token}
        meta={meta}
        onUnlocked={() => {
          void queryClient.invalidateQueries({ queryKey: ['public-share', token] });
          void queryClient.resetQueries({ queryKey: ['public-share-files', token] });
        }}
      />
    );
  }

  return (
    <ShareGallery
      key={meta.allowDownload ? 'dl' : 'nodl'}
      token={token}
      meta={meta}
      onLock={() => void queryClient.invalidateQueries({ queryKey: ['public-share', token] })}
    />
  );
}
