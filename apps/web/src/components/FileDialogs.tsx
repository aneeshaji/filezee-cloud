import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Folder, Plus } from 'lucide-react';
import { api } from '../lib/api';
import type { Album } from '../lib/types';
import { Modal } from './Modal';
import { useToast } from './Toast';

export function AlbumPickerModal({
  open,
  onClose,
  fileIds,
}: {
  open: boolean;
  onClose: () => void;
  fileIds: string[];
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  const albumsQuery = useQuery({
    queryKey: ['albums'],
    queryFn: () => api<{ albums: Album[] }>('/api/albums'),
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setAlbumId(null);
      setNewName('');
    }
  }, [open]);

  const submit = async () => {
    setBusy(true);
    try {
      let target = albumId;
      if (!target) {
        if (!newName.trim()) {
          toast('Pick an album or type a name for a new one', 'error');
          return;
        }
        const created = await api<{ id: string }>('/api/albums', { method: 'POST', body: { name: newName.trim() } });
        target = created.id;
      }
      const res = await api<{ added: number }>(`/api/albums/${target}/files`, {
        method: 'POST',
        body: { fileIds },
      });
      queryClient.invalidateQueries({ queryKey: ['albums'] });
      queryClient.invalidateQueries({ queryKey: ['album'] });
      queryClient.invalidateQueries({ queryKey: ['files'] });
      toast(`Added ${res.added} item${res.added === 1 ? '' : 's'} to the album`, 'success');
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const albums = albumsQuery.data?.albums ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <Folder className="size-4 text-indigo-400" /> Add {fileIds.length} item{fileIds.length === 1 ? '' : 's'} to album
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Adding…' : 'Add to album'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {albumsQuery.isLoading ? (
          <div className="py-6 text-center text-sm text-zinc-500">Loading albums…</div>
        ) : albums.length > 0 ? (
          <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {albums.map((album) => (
              <button
                key={album.id}
                type="button"
                onClick={() => {
                  setAlbumId(album.id);
                  setNewName('');
                }}
                className={clsx(
                  'flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition',
                  albumId === album.id
                    ? 'border-indigo-400/60 bg-indigo-500/10 text-white'
                    : 'border-white/5 bg-zinc-950/40 text-zinc-300 hover:bg-white/5',
                )}
              >
                <Folder className="size-4 shrink-0 text-indigo-400" />
                <span className="min-w-0 flex-1 truncate">{album.name}</span>
                <span className="shrink-0 text-xs text-zinc-500">{album.file_count}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No albums yet — create your first one below.</p>
        )}

        <div>
          <label className="label" htmlFor="new-album-name">Or create a new album</label>
          <div className="flex items-center gap-2">
            <Plus className="size-4 shrink-0 text-zinc-500" />
            <input
              id="new-album-name"
              className="input"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (e.target.value.trim()) setAlbumId(null);
              }}
              placeholder="Album name"
              maxLength={120}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function TagModal({
  open,
  onClose,
  fileIds,
}: {
  open: boolean;
  onClose: () => void;
  fileIds: string[];
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setText('');
  }, [open]);

  const submit = async () => {
    const names = Array.from(new Set(text.split(',').map((s) => s.trim()).filter(Boolean)));
    if (!names.length) {
      toast('Enter at least one tag name', 'error');
      return;
    }
    setBusy(true);
    try {
      for (const name of names) {
        const { tag } = await api<{ tag: { id: string; name: string } }>('/api/tags', {
          method: 'POST',
          body: { name },
        });
        await api('/api/files/bulk', {
          method: 'POST',
          body: { ids: fileIds, action: 'addTag', tagId: tag.id },
        });
      }
      queryClient.invalidateQueries({ queryKey: ['files'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['file'] });
      toast(`Tagged ${fileIds.length} item${fileIds.length === 1 ? '' : 's'}`, 'success');
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <span className="text-indigo-400">#</span> Tag {fileIds.length} item{fileIds.length === 1 ? '' : 's'}
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Tagging…' : 'Add tags'}
          </button>
        </>
      }
    >
      <label className="label" htmlFor="bulk-tags">Tags (comma separated)</label>
      <input
        id="bulk-tags"
        className="input"
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit();
        }}
        placeholder="holiday, family, sunset"
      />
      <p className="mt-2 text-xs text-zinc-500">Existing tags are matched case-insensitively; new ones are created automatically.</p>
    </Modal>
  );
}
