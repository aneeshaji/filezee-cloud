import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowLeft,
  CheckSquare,
  Download,
  FolderPlus,
  Heart,
  Image as ImageIcon,
  Images,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Share2,
  Tag as TagIcon,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api, downloadPost, qs } from '../lib/api';
import type { AlbumDetail, FileItem, FileListResponse, Person, TagWithCount } from '../lib/types';
import { Lightbox } from '../components/Lightbox';
import { PhotoGrid } from '../components/PhotoGrid';
import { AlbumPickerModal, TagModal } from '../components/FileDialogs';
import { ShareDialog } from '../components/ShareDialog';
import { ConfirmDialog, Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { useUpload } from '../components/Uploader';

type LibraryPageProps = {
  title: string;
  preset?: { kind?: string; favorite?: boolean };
  albumId?: string;
};

const SORT_OPTIONS = [
  { value: 'taken_desc', label: 'Newest first' },
  { value: 'taken_asc', label: 'Oldest first' },
  { value: 'created_desc', label: 'Recently added' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'size_desc', label: 'Largest first' },
];

const KIND_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'image', label: 'Photos' },
  { value: 'video', label: 'Videos' },
  { value: 'audio', label: 'Audio' },
  { value: 'other', label: 'Files' },
];

const PAGE_SIZE = 60;

export function LibraryPage({ title, preset, albumId }: LibraryPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { openPicker } = useUpload();

  const tagParam = searchParams.get('tag') ?? '';
  const personParam = searchParams.get('person') ?? '';
  const qParam = searchParams.get('q') ?? '';
  const sort = searchParams.get('sort') ?? 'taken_desc';
  const from = searchParams.get('from') ?? '';
  const to = searchParams.get('to') ?? '';
  const kind = preset?.kind ?? searchParams.get('kind') ?? '';
  const favorite = preset?.favorite ?? false;

  const [searchText, setSearchText] = useState(qParam);
  const [debouncedQ, setDebouncedQ] = useState(qParam);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(searchText.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const updateParam = (key: string, value: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  };

  // Keep the URL's q parameter in sync with the debounced search box.
  useEffect(() => {
    if (debouncedQ === (searchParams.get('q') ?? '')) return;
    updateParam('q', debouncedQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ]);

  const filters = { kind, favorite: favorite || undefined, albumId: albumId || undefined, tag: tagParam || undefined, person: personParam || undefined, q: debouncedQ || undefined, sort, from: from || undefined, to: to || undefined };
  const filterKey = JSON.stringify(filters);

  const query = useInfiniteQuery({
    queryKey: ['files', filters],
    queryFn: ({ pageParam }) =>
      api<FileListResponse>(
        `/api/files${qs({ kind: filters.kind, favorite: filters.favorite, album: filters.albumId, tag: filters.tag, person: filters.person, q: filters.q, sort: filters.sort, from: filters.from, to: filters.to, limit: PAGE_SIZE, offset: pageParam })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.items.length : undefined),
    refetchInterval: (q) =>
      q.state.data?.pages.some((p) => p.items.some((i) => i.status === 'processing')) ? 2000 : false,
  });

  const items: FileItem[] = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;

  const tagsQuery = useQuery({ queryKey: ['tags'], queryFn: () => api<{ tags: TagWithCount[] }>('/api/tags') });
  const personsQuery = useQuery({ queryKey: ['persons'], queryFn: () => api<{ persons: Person[] }>('/api/persons') });
  const activeTag = tagsQuery.data?.tags?.find((t) => t.id === tagParam);
  const activePerson = personsQuery.data?.persons?.find((p) => p.id === personParam);

  const albumQuery = useQuery({
    queryKey: ['album', albumId],
    queryFn: () => api<AlbumDetail>(`/api/albums/${albumId}`),
    enabled: Boolean(albumId),
  });
  const album = albumQuery.data?.album;

  // Selection + viewer state
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [albumPickerOpen, setAlbumPickerOpen] = useState(false);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [deleteAlbumOpen, setDeleteAlbumOpen] = useState(false);
  const [deleteAlbumFiles, setDeleteAlbumFiles] = useState(false);
  const [zipping, setZipping] = useState(false);
  const lastIndexRef = useRef<number | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    setSelected(new Set());
    lastIndexRef.current = null;
    setViewer(null);
  }, [filterKey]);

  // Infinite scroll sentinel
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isFetching } = query;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '900px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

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

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['files'] });
    queryClient.invalidateQueries({ queryKey: ['stats'] });
    queryClient.invalidateQueries({ queryKey: ['albums'] });
    queryClient.invalidateQueries({ queryKey: ['map'] });
    if (albumId) queryClient.invalidateQueries({ queryKey: ['album', albumId] });
  };

  const bulk = async (body: Record<string, unknown>): Promise<number> => {
    try {
      const res = await api<{ affected: number }>('/api/files/bulk', { method: 'POST', body });
      return res.affected;
    } catch (error) {
      toast((error as Error).message, 'error');
      return 0;
    }
  };

  const ids = useMemo(() => [...selected], [selected]);

  const onFavorite = async () => {
    const n = await bulk({ ids, action: 'favorite' });
    if (n) {
      toast(`Added ${n} item${n === 1 ? '' : 's'} to favorites`, 'success');
      invalidateAll();
      setSelected(new Set());
    }
  };

  const onTrash = async () => {
    const n = await bulk({ ids, action: 'trash' });
    if (n) {
      toast(`Moved ${n} item${n === 1 ? '' : 's'} to trash`, 'success');
      invalidateAll();
      setSelected(new Set());
    }
  };

  const onRemoveFromAlbum = async () => {
    if (!albumId) return;
    const n = await bulk({ ids, action: 'removeAlbum', albumId });
    if (n) {
      toast(`Removed ${n} item${n === 1 ? '' : 's'} from the album`, 'success');
      invalidateAll();
      setSelected(new Set());
    }
  };

  const onZip = async () => {
    setZipping(true);
    try {
      await downloadPost('/api/files/zip', { ids }, 'filezee.zip');
      toast('Preparing download — your browser will save the ZIP', 'info');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setZipping(false);
    }
  };

  const clearFilters = () => {
    setSearchText('');
    setDebouncedQ('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const hasFilters = Boolean(debouncedQ || tagParam || personParam || kind || from || to);

  const saveAlbum = async () => {
    if (!albumId) return;
    try {
      await api(`/api/albums/${albumId}`, {
        method: 'PATCH',
        body: { name: editName.trim(), description: editDesc },
      });
      queryClient.invalidateQueries({ queryKey: ['album', albumId] });
      queryClient.invalidateQueries({ queryKey: ['albums'] });
      setRenameOpen(false);
      toast('Album updated', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const deleteAlbum = async () => {
    if (!albumId) return;
    try {
      await api(`/api/albums/${albumId}${deleteAlbumFiles ? '?deleteFiles=1' : ''}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['albums'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      if (deleteAlbumFiles) {
        queryClient.invalidateQueries({ queryKey: ['files'] });
        queryClient.invalidateQueries({ queryKey: ['map'] });
      }
      toast(deleteAlbumFiles ? 'Album and its files permanently deleted' : 'Album deleted — files were kept', 'success');
      setDeleteAlbumFiles(false);
      navigate('/albums');
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  return (
    <div className="min-h-full">
      <div className="sticky top-0 z-20 border-b border-white/5 bg-zinc-950/85 backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2 px-3 pb-2 pt-3 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {albumId && (
              <button type="button" className="btn-icon -ml-1.5" onClick={() => navigate('/albums')} aria-label="Back to albums">
                <ArrowLeft className="size-5" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">
                {albumId ? album?.name ?? 'Album' : title}
              </h1>
              <div className="truncate text-xs text-zinc-500">
                {query.isLoading ? 'Loading…' : `${total.toLocaleString()} item${total === 1 ? '' : 's'}`}
                {albumId && album?.description ? ` · ${album.description}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {albumId && album && (
              <>
                <button type="button" className="btn btn-secondary h-8 px-2.5 text-xs" onClick={() => setShareOpen(true)}>
                  <Share2 className="size-3.5" /> Share
                </button>
                <button
                  type="button"
                  className="btn-icon size-8 hover:bg-white/10"
                  onClick={() => {
                    setEditName(album.name);
                    setEditDesc(album.description);
                    setRenameOpen(true);
                  }}
                  title="Rename album"
                >
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  className="btn-icon size-8 hover:bg-red-500/15 hover:text-red-300"
                  onClick={() => setDeleteAlbumOpen(true)}
                  title="Delete album"
                >
                  <Trash2 className="size-4" />
                </button>
              </>
            )}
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
            <button type="button" className="btn btn-primary h-8 px-2.5 text-xs" onClick={() => openPicker(albumId)}>
              <UploadCloud className="size-3.5" /> Upload
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-3 pb-3 sm:px-4">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search names, tags, camera, notes…"
              className="input h-8 py-1 pl-8 pr-8 text-xs"
              aria-label="Search library"
            />
            {searchText && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-zinc-500 hover:text-white"
                onClick={() => setSearchText('')}
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {!preset?.kind && (
            <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-zinc-900/60 p-0.5">
              {KIND_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateParam('kind', opt.value)}
                  className={clsx(
                    'cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors',
                    kind === opt.value ? 'bg-indigo-500/20 text-indigo-200' : 'text-zinc-400 hover:text-zinc-100',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <select className="input h-8 w-auto py-1 text-xs" value={sort} onChange={(e) => updateParam('sort', e.target.value)} aria-label="Sort order">
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 text-xs text-zinc-500">
            <input type="date" className="input h-8 w-[130px] py-1 text-xs" value={from} onChange={(e) => updateParam('from', e.target.value)} aria-label="From date" />
            <span>–</span>
            <input type="date" className="input h-8 w-[130px] py-1 text-xs" value={to} onChange={(e) => updateParam('to', e.target.value)} aria-label="To date" />
          </div>

          {activeTag && (
            <span className="chip bg-indigo-500/15 text-indigo-200">
              <TagIcon className="size-3" /> {activeTag.name}
              <button type="button" onClick={() => updateParam('tag', '')} className="ml-0.5 cursor-pointer hover:text-white" aria-label="Remove tag filter">
                <X className="size-3" />
              </button>
            </span>
          )}
          {activePerson && (
            <span className="chip bg-fuchsia-500/15 text-fuchsia-200">
              {activePerson.name}
              <button type="button" onClick={() => updateParam('person', '')} className="ml-0.5 cursor-pointer hover:text-white" aria-label="Remove person filter">
                <X className="size-3" />
              </button>
            </span>
          )}
          {hasFilters && (
            <button type="button" className="btn btn-ghost h-7 px-2 py-0 text-xs" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      {query.isLoading ? (
        <div className="grid grid-cols-2 gap-1.5 p-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="aspect-square animate-pulse rounded-xl bg-zinc-900" />
          ))}
        </div>
      ) : query.isError ? (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-24 text-center">
          <div className="text-sm text-red-300">{(query.error as Error).message}</div>
          <button type="button" className="btn btn-secondary" onClick={() => void query.refetch()}>
            <RefreshCw className="size-4" /> Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-4 py-24 text-center">
          <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-600">
            {albumId ? <Images className="size-8" /> : <ImageIcon className="size-8" />}
          </div>
          <h2 className="text-base font-semibold text-zinc-200">
            {hasFilters ? 'Nothing matches these filters' : albumId ? 'This album is empty' : 'Your library is empty'}
          </h2>
          <p className="mt-1.5 max-w-sm text-sm text-zinc-500">
            {hasFilters
              ? 'Try a different search term or clear the filters.'
              : albumId
                ? 'Add photos and videos from your library to this album.'
                : 'Upload photos, videos or any other files. Originals are stored untouched, duplicates are detected automatically.'}
          </p>
          <div className="mt-5 flex gap-2">
            {hasFilters ? (
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>Clear filters</button>
            ) : (
              <>
                <button type="button" className="btn btn-primary" onClick={() => openPicker(albumId)}>
                  <UploadCloud className="size-4" /> Upload files
                </button>
                {albumId && (
                  <Link to="/" className="btn btn-secondary">Browse library</Link>
                )}
              </>
            )}
          </div>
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
            {query.isFetchingNextPage ? (
              <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Loading more…</span>
            ) : hasNextPage ? (
              <button type="button" className="btn btn-ghost text-xs" onClick={() => void fetchNextPage()}>Load more</button>
            ) : (
              <span>{isFetching ? '' : `You’ve reached the end · ${total.toLocaleString()} items`}</span>
            )}
          </div>
        </>
      )}

      {/* Floating selection bar */}
      {selected.size > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/10 bg-zinc-900/95 px-2 py-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl animate-scale-in">
          <span className="px-2 text-sm font-medium text-zinc-200">{selected.size} selected</span>
          <button type="button" className="btn btn-ghost h-8 px-2.5 text-xs" onClick={onFavorite} title="Add to favorites">
            <Heart className="size-4" /> Favorite
          </button>
          <button type="button" className="btn btn-ghost h-8 px-2.5 text-xs" onClick={() => setAlbumPickerOpen(true)} title="Add to album">
            <FolderPlus className="size-4" /> Album
          </button>
          <button type="button" className="btn btn-ghost h-8 px-2.5 text-xs" onClick={() => setTagModalOpen(true)} title="Add tags">
            <TagIcon className="size-4" /> Tag
          </button>
          <button type="button" className="btn btn-ghost h-8 px-2.5 text-xs" onClick={onZip} disabled={zipping} title="Download originals as ZIP">
            {zipping ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download
          </button>
          {albumId && (
            <button type="button" className="btn btn-ghost h-8 px-2.5 text-xs" onClick={onRemoveFromAlbum} title="Remove from this album">
              <X className="size-4" /> Remove from album
            </button>
          )}
          <button type="button" className="btn btn-ghost h-8 px-2.5 text-xs text-red-300 hover:bg-red-500/15 hover:text-red-200" onClick={onTrash} title="Move to trash">
            <Trash2 className="size-4" /> Trash
          </button>
          <button type="button" className="btn-icon size-8" onClick={() => setSelected(new Set())} title="Clear selection" aria-label="Clear selection">
            <X className="size-4" />
          </button>
        </div>
      )}

      {viewer !== null && items[viewer] && (
        <Lightbox
          items={items}
          index={viewer}
          onIndex={setViewer}
          onClose={() => setViewer(null)}
          onChanged={invalidateAll}
        />
      )}

      <AlbumPickerModal open={albumPickerOpen} onClose={() => setAlbumPickerOpen(false)} fileIds={ids} />
      <TagModal open={tagModalOpen} onClose={() => setTagModalOpen(false)} fileIds={ids} />
      {albumId && album && (
        <ShareDialog
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          target={{ kind: 'album', albumId, title: album.name }}
        />
      )}

      <Modal
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Rename album"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRenameOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={saveAlbum} disabled={!editName.trim()}>Save</button>
          </>
        }
      >
        <label className="label" htmlFor="album-name">Name</label>
        <input id="album-name" className="input" value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={120} />
        <label className="label mt-3" htmlFor="album-desc">Description</label>
        <textarea id="album-desc" className="input min-h-20" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} maxLength={2000} />
      </Modal>

      <ConfirmDialog
        open={deleteAlbumOpen}
        onClose={() => {
          setDeleteAlbumOpen(false);
          setDeleteAlbumFiles(false);
        }}
        onConfirm={deleteAlbum}
        title="Delete album?"
        message={
          <div className="space-y-3">
            <p>
              The album “{album?.name}” will be removed.{' '}
              {deleteAlbumFiles
                ? 'All files inside this album will also be permanently deleted from your library and storage.'
                : 'The photos and videos inside it stay in your library.'}
            </p>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-white/10 bg-zinc-950/50 p-2.5 text-xs text-zinc-300">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-red-500"
                checked={deleteAlbumFiles}
                onChange={(e) => setDeleteAlbumFiles(e.target.checked)}
              />
              <span>Also permanently delete all files in this album (removes from library and storage)</span>
            </label>
          </div>
        }
        confirmLabel={deleteAlbumFiles ? 'Delete album & files' : 'Delete album'}
        danger
      />
    </div>
  );
}
