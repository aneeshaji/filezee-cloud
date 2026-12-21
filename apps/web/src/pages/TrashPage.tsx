import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  CheckSquare,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { api, qs } from '../lib/api';
import { formatBytes } from '../lib/format';
import type { FileItem, FileListResponse, Stats } from '../lib/types';
import { Lightbox } from '../components/Lightbox';
import { PhotoGrid } from '../components/PhotoGrid';
import { ConfirmDialog } from '../components/Modal';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 60;

type ConfirmState = null | { kind: 'selected'; ids: string[] } | { kind: 'empty' };

export function TrashPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const query = useInfiniteQuery({
    queryKey: ['files', 'trash'],
    queryFn: ({ pageParam }) =>
      api<FileListResponse>(
        `/api/files${qs({ trashed: 1, sort: 'created_desc', limit: PAGE_SIZE, offset: pageParam })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.items.length : undefined),
    refetchInterval: (q) =>
      q.state.data?.pages.some((p) => p.items.some((i) => i.status === 'processing')) ? 2000 : false,
  });

  const statsQuery = useQuery({
    queryKey: ['stats'],
    queryFn: () => api<Stats>('/api/stats'),
  });

  const items: FileItem[] = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;
  const trashCount = statsQuery.data?.totals.trash ?? total;
  const trashBytes = statsQuery.data?.totals.trash_bytes ?? 0;

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [busy, setBusy] = useState(false);
  const lastIndexRef = useRef<number | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const toggleSelect = useCallback((id: string, index: number, shift: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (shift && lastIndexRef.current !== null) {
        const start = Math.min(lastIndexRef.current, index);
        const end = Math.max(lastIndexRef.current, index);
        const wantSelect = !prev.has(id);
        const list = itemsRef.current;
        for (let i = start; i <= end; i++) {
          const fid = list[i]?.id;
          if (!fid) continue;
          if (wantSelect) next.add(fid);
          else next.delete(fid);
        }
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastIndexRef.current = index;
  }, []);

  const openViewer = useCallback((index: number) => setViewer(index), []);

  // Infinite scroll sentinel
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '800px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  // Drop selection entries that no longer exist.
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      const present = new Set(items.map((i) => i.id));
      const next = new Set([...prev].filter((id) => present.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['files'] });
    queryClient.invalidateQueries({ queryKey: ['stats'] });
    queryClient.invalidateQueries({ queryKey: ['albums'] });
    queryClient.invalidateQueries({ queryKey: ['map'] });
  };

  const restore = async (ids: string[]) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      const res = await api<{ affected: number }>('/api/files/bulk', {
        method: 'POST',
        body: { ids, action: 'restore' },
      });
      toast(`Restored ${res.affected} item${res.affected === 1 ? '' : 's'} to your library`, 'success');
      setSelected(new Set());
      invalidate();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      if (confirm.kind === 'selected') {
        const res = await api<{ affected: number }>('/api/files/bulk', {
          method: 'POST',
          body: { ids: confirm.ids, action: 'delete' },
        });
        toast(`Permanently deleted ${res.affected} item${res.affected === 1 ? '' : 's'}`, 'success');
        setSelected(new Set());
      } else {
        let deleted = 0;
        // Repeatedly delete the first page of trashed items so we never exceed the bulk limit.
        for (let guard = 0; guard < 500; guard++) {
          const page = await api<FileListResponse>('/api/files?trashed=1&limit=500&offset=0&sort=created_desc');
          const ids = page.items.map((i) => i.id);
          if (!ids.length) break;
          const res = await api<{ affected: number }>('/api/files/bulk', {
            method: 'POST',
            body: { ids, action: 'delete' },
          });
          deleted += res.affected;
          if (!page.hasMore) break;
        }
        toast(`Trash emptied — ${deleted} item${deleted === 1 ? '' : 's'} permanently deleted`, 'success');
        setSelected(new Set());
      }
      setConfirm(null);
      invalidate();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const ids = useMemo(() => [...selected], [selected]);

  return (
    <div className="min-h-full">
      <div className="sticky top-0 z-20 border-b border-white/5 bg-zinc-950/85 backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3 pt-3 sm:px-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold tracking-tight sm:text-xl">Trash</h1>
            <div className="truncate text-xs text-zinc-500">
              {query.isLoading
                ? 'Loading…'
                : `${total.toLocaleString()} item${total === 1 ? '' : 's'}${trashBytes > 0 ? ` · ${formatBytes(trashBytes)}` : ''}`}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {total > 0 && (
              <button
                type="button"
                className={clsx('btn h-8 px-2.5 text-xs', selectMode ? 'btn-primary' : 'btn-secondary')}
                onClick={() => {
                  setSelectMode((v) => !v);
                  if (selectMode) setSelected(new Set());
                }}
              >
                <CheckSquare className="size-3.5" /> {selectMode ? 'Done' : 'Select'}
              </button>
            )}
            {total > 0 && (
              <button
                type="button"
                className="btn btn-ghost h-8 px-2.5 text-xs text-red-300 hover:bg-red-500/15 hover:text-red-200"
                onClick={() => setConfirm({ kind: 'empty' })}
              >
                <Trash2 className="size-3.5" /> Empty trash
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-3 mt-3 flex items-start gap-2.5 rounded-xl border border-white/5 bg-zinc-900/50 px-3.5 py-3 text-xs leading-relaxed text-zinc-400 sm:mx-4">
        <Trash2 className="mt-0.5 size-4 shrink-0 text-zinc-500" />
        <p>
          Items in trash are hidden from your library and albums, but their original files are kept untouched on disk. Restore
          them anytime, or delete them forever to free up space — deleting forever removes the original from storage.
        </p>
      </div>

      {query.isLoading ? (
        <div className="grid grid-cols-2 gap-1.5 p-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-square animate-pulse rounded-xl bg-zinc-900" />
          ))}
        </div>
      ) : query.isError ? (
        <div className="flex flex-col items-center gap-3 px-4 py-24 text-center">
          <div className="text-sm text-red-300">{(query.error as Error).message}</div>
          <button type="button" className="btn btn-secondary" onClick={() => void query.refetch()}>
            <RefreshCw className="size-4" /> Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-4 py-24 text-center">
          <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-600">
            <Trash2 className="size-8" />
          </div>
          <h2 className="text-base font-semibold text-zinc-200">Trash is empty</h2>
          <p className="mt-1.5 max-w-sm text-sm text-zinc-500">
            Deleted photos, videos and files will appear here first, so you can restore anything removed by mistake.
          </p>
          <Link to="/" className="btn btn-primary mt-5">
            Back to library
          </Link>
        </div>
      ) : (
        <>
          <PhotoGrid
            items={items}
            selected={selected}
            selectMode={selectMode}
            onOpen={openViewer}
            onToggleSelect={toggleSelect}
          />
          <div ref={sentinelRef} className="flex h-12 items-center justify-center pb-10 text-xs text-zinc-600">
            {isFetchingNextPage ? (
              <span className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" /> Loading more…
              </span>
            ) : hasNextPage ? (
              <button type="button" className="btn btn-ghost text-xs" onClick={() => void fetchNextPage()}>
                Load more
              </button>
            ) : (
              <span>End of trash</span>
            )}
          </div>
        </>
      )}

      {selected.size > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/10 bg-zinc-900/95 px-2 py-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl animate-scale-in">
          <span className="px-2 text-sm font-medium text-zinc-200">{selected.size} selected</span>
          <button
            type="button"
            className="btn btn-ghost h-8 px-2.5 text-xs"
            onClick={() => void restore(ids)}
            disabled={busy}
          >
            <RotateCcw className="size-4" /> Restore
          </button>
          <button
            type="button"
            className="btn btn-ghost h-8 px-2.5 text-xs text-red-300 hover:bg-red-500/15 hover:text-red-200"
            onClick={() => setConfirm({ kind: 'selected', ids })}
            disabled={busy}
          >
            <Trash2 className="size-4" /> Delete forever
          </button>
          <button
            type="button"
            className="btn-icon size-8"
            onClick={() => setSelected(new Set())}
            title="Clear selection"
            aria-label="Clear selection"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {viewer !== null && items[viewer] && (
        <Lightbox items={items} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} onChanged={invalidate} />
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => {
          if (!busy) setConfirm(null);
        }}
        onConfirm={() => void runConfirm()}
        title={confirm?.kind === 'empty' ? 'Empty trash?' : 'Delete forever?'}
        message={
          confirm?.kind === 'empty' ? (
            <>
              All <strong className="font-semibold text-zinc-100">{trashCount.toLocaleString()}</strong> item
              {trashCount === 1 ? '' : 's'} in trash{trashBytes > 0 ? ` (${formatBytes(trashBytes)})` : ''} will be permanently
              deleted, including the original files on disk. This cannot be undone.
            </>
          ) : (
            <>
              <strong className="font-semibold text-zinc-100">{confirm?.ids.length ?? 0}</strong> item
              {confirm?.ids.length === 1 ? '' : 's'} will be permanently deleted, including the original file
              {confirm?.ids.length === 1 ? '' : 's'} on disk. This cannot be undone.
            </>
          )
        }
        confirmLabel={busy ? 'Deleting…' : confirm?.kind === 'empty' ? 'Empty trash' : 'Delete forever'}
        danger
        busy={busy}
      />
    </div>
  );
}
