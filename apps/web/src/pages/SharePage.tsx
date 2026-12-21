import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Clock,
  Download,
  Images,
  Link2,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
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

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 shadow-lg shadow-indigo-950/50">
        <Images className="size-5 text-white" />
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-bold tracking-tight text-white">Filezee</div>
        <div className="text-[11px] text-zinc-500">Private file library</div>
      </div>
    </Link>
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
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-8 text-center shadow-2xl shadow-black/50 backdrop-blur-xl">
        <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl bg-white/5">{icon}</div>
        <h1 className="text-lg font-semibold text-white">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">{message}</p>
        <div className="mt-6 flex justify-center gap-2">
          {network && (
            <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
              <RefreshCw className="size-4" /> Retry
            </button>
          )}
          <Link to="/" className="btn btn-ghost text-xs">
            <LogIn className="size-4" /> Owner sign in
          </Link>
        </div>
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
      <div className="mb-7 flex justify-center">
        <Brand />
      </div>
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-7 shadow-2xl shadow-black/50 backdrop-blur-xl">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-amber-500/10">
          <Lock className="size-7 text-amber-400" />
        </div>
        <h1 className="text-center text-lg font-semibold text-white">This link is password protected</h1>
        <p className="mt-1.5 text-center text-sm leading-relaxed text-zinc-400">
          {meta.ownerName ? `${meta.ownerName} shared` : 'Someone shared'} {meta.kind === 'album' ? 'an album' : 'a file'} with you.
          Enter the password to view{meta.allowDownload ? ' and download' : ''} it.
        </p>
        <form onSubmit={submit} className="mt-5 space-y-3">
          <div>
            <label className="label" htmlFor="share-password">
              Password
            </label>
            <input
              id="share-password"
              type="password"
              className="input"
              autoFocus
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
            />
          </div>
          {error && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300" role="alert">
              {error}
            </div>
          )}
          <button type="submit" className="btn btn-primary h-10 w-full" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Unlock className="size-4" />}
            {busy ? 'Unlocking…' : 'Unlock'}
          </button>
        </form>
      </div>
      <p className="mt-5 text-center text-[11px] leading-relaxed text-zinc-600">
        Originals are delivered exactly as they were uploaded — never re-encoded or compressed.
      </p>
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
      <div className="relative min-h-dvh bg-zinc-950 text-zinc-100">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.16),transparent_65%)]" />

        <header className="relative border-b border-white/5 bg-zinc-950/70 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3.5 sm:px-6">
            <Brand />
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {meta.passwordProtected && (
                <button type="button" className="btn btn-ghost h-9 text-xs" onClick={lock} title="Lock this share again">
                  <Lock className="size-4" /> Lock
                </button>
              )}
              {meta.allowDownload && downloadAll && (
                <a className="btn btn-primary h-9 text-xs" href={downloadAll}>
                  <Download className="size-4" /> {downloadLabel}
                  {album && total > 1 ? ' (.zip)' : ''}
                </a>
              )}
            </div>
          </div>
        </header>

        <main className="relative mx-auto max-w-6xl px-3 pb-16 pt-6 sm:px-6">
          <div className="mb-5 px-1 sm:px-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-indigo-500/15 text-indigo-200">
                <Images className="size-3" /> Shared album
              </span>
              <span className="text-xs text-zinc-500">
                {pluralize(total, 'item')}
                {meta.ownerName ? ` · shared by ${meta.ownerName}` : ''}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">{meta.title || 'Shared album'}</h1>
            {meta.description && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-zinc-400">{meta.description}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
              {meta.expiresAt && (
                <span className="flex items-center gap-1">
                  <Clock className="size-3" /> Link expires {formatDateTime(meta.expiresAt)}
                </span>
              )}
              <span>{meta.allowDownload ? 'Downloads enabled — originals are unmodified' : 'View only — downloads are disabled'}</span>
            </div>
          </div>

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
              <div ref={sentinelRef} className="flex h-10 items-center justify-center pb-8 text-xs text-zinc-600">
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

        <footer className="relative border-t border-white/5 py-5 text-center text-[11px] text-zinc-600">
          Shared with Filezee · originals delivered without re-encoding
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

  // Reflect the shared title in the browser tab.
  useEffect(() => {
    const title = metaQuery.data?.title;
    document.title = title ? `${title} · Filezee` : 'Shared with you · Filezee';
    return () => {
      document.title = 'Filezee';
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
