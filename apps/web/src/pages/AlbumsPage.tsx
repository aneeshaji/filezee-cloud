import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Folder, Loader2, Plus, Share2, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useMedia } from '../lib/media';
import { pluralize, relativeTime } from '../lib/format';
import type { Album } from '../lib/types';
import { ConfirmDialog, Modal } from '../components/Modal';
import { ShareDialog } from '../components/ShareDialog';
import { useToast } from '../components/Toast';

export function AlbumsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const media = useMedia();

  const albumsQuery = useQuery({
    queryKey: ['albums'],
    queryFn: () => api<{ albums: Album[] }>('/api/albums'),
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Album | null>(null);
  const [deleteAlbumFiles, setDeleteAlbumFiles] = useState(true);
  const [shareTarget, setShareTarget] = useState<Album | null>(null);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const created = await api<{ id: string }>('/api/albums', {
        method: 'POST',
        body: { name: name.trim(), description: description.trim() },
      });
      queryClient.invalidateQueries({ queryKey: ['albums'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      toast('Album created', 'success');
      setCreateOpen(false);
      setName('');
      setDescription('');
      navigate(`/albums/${created.id}`);
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    try {
      await api(`/api/albums/${deleteTarget.id}${deleteAlbumFiles ? '?deleteFiles=1' : ''}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['albums'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      if (deleteAlbumFiles) {
        queryClient.invalidateQueries({ queryKey: ['files'] });
        queryClient.invalidateQueries({ queryKey: ['map'] });
      }
      toast(deleteAlbumFiles ? 'Album and its files permanently deleted' : 'Album deleted — files were kept', 'success');
      setDeleteTarget(null);
      setDeleteAlbumFiles(true);
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const albums = albumsQuery.data?.albums ?? [];

  return (
    <div className="px-3 pb-10 sm:px-5">
      <div className="flex flex-wrap items-center gap-3 pb-4 pt-4 sm:pt-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Albums</h1>
          <p className="mt-0.5 text-sm text-zinc-500">Group photos and videos into collections you can share.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
          <Plus className="size-4" /> New album
        </button>
      </div>

      {albumsQuery.isLoading ? (
        <div className="flex justify-center py-24">
          <Loader2 className="size-7 animate-spin text-indigo-400" />
        </div>
      ) : albums.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-4 py-20 text-center">
          <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-600">
            <Folder className="size-8" />
          </div>
          <h2 className="text-base font-semibold text-zinc-200">No albums yet</h2>
          <p className="mt-1.5 max-w-sm text-sm text-zinc-500">Create an album for a trip, an event or a project. Then add files from your library or share the whole album with a link.</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" /> Create album
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {albums.map((album) => (
            <div
              key={album.id}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/albums/${album.id}`)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') navigate(`/albums/${album.id}`);
              }}
              className="group card cursor-pointer overflow-hidden outline-none transition hover:border-white/15 hover:bg-zinc-900 focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-br from-zinc-800 to-zinc-900">
                <img
                  src={album.cover_id ? media.thumb(album.cover_id) : '/album-placeholder.svg'}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (img.dataset.fallbackApplied) return;
                    img.dataset.fallbackApplied = '1';
                    img.src = '/album-placeholder.svg';
                    img.style.objectFit = 'cover';
                  }}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 to-transparent" />
                <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition group-hover:opacity-100">
                  <button
                    type="button"
                    className="btn-icon bg-black/50 p-1.5 backdrop-blur hover:bg-indigo-500/70"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShareTarget(album);
                    }}
                    title="Share album"
                    aria-label={`Share album ${album.name}`}
                  >
                    <Share2 className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="btn-icon bg-black/50 p-1.5 backdrop-blur hover:bg-red-500/70"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(album);
                    }}
                    title="Delete album"
                    aria-label={`Delete album ${album.name}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
              <div className="px-3.5 py-3">
                <div className="truncate text-sm font-semibold text-zinc-100">{album.name}</div>
                <div className="mt-0.5 text-xs text-zinc-500">
                  {pluralize(album.file_count, 'item')} · updated {relativeTime(album.updated_at) || 'recently'}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {Number(album.view_count ?? 0).toLocaleString()} views
                  {typeof album.share_count === 'number' ? ` · ${album.share_count.toLocaleString()} shares` : ''}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New album"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={create} disabled={busy || !name.trim()}>
              {busy ? 'Creating…' : 'Create album'}
            </button>
          </>
        }
      >
        <label className="label" htmlFor="album-create-name">Name</label>
        <input
          id="album-create-name"
          className="input"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void create();
          }}
          placeholder="e.g. Summer trip 2026"
          maxLength={120}
        />
        <label className="label mt-3" htmlFor="album-create-desc">Description <span className="normal-case text-zinc-600">(optional)</span></label>
        <textarea id="album-create-desc" className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this album about?" maxLength={2000} />
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteAlbumFiles(true);
        }}
        onConfirm={remove}
        title="Delete album?"
        message={
          <div className="space-y-3">
            <p>
              The album “{deleteTarget?.name}” will be removed.{' '}
              {deleteAlbumFiles
                ? 'All files inside this album will also be permanently deleted from your library and storage.'
                : 'The files inside it stay in your library.'}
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

      <ShareDialog
        open={shareTarget !== null}
        onClose={() => setShareTarget(null)}
        target={shareTarget ? { kind: 'album', albumId: shareTarget.id, title: shareTarget.name } : null}
      />
    </div>
  );
}
