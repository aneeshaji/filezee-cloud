import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { useMedia } from '../lib/media';
import { initials, pluralize } from '../lib/format';
import type { Person } from '../lib/types';
import { ConfirmDialog, Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export function PeoplePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const media = useMedia();

  const personsQuery = useQuery({
    queryKey: ['persons'],
    queryFn: () => api<{ persons: Person[] }>('/api/persons'),
  });

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Person | null>(null);

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await api('/api/persons', { method: 'POST', body: { name: name.trim() } });
      queryClient.invalidateQueries({ queryKey: ['persons'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      setName('');
      setAddOpen(false);
      toast('Person added', 'success');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    try {
      await api(`/api/persons/${deleteTarget.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['persons'] });
      queryClient.invalidateQueries({ queryKey: ['files'] });
      toast('Person removed — files were kept', 'success');
      setDeleteTarget(null);
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const persons = personsQuery.data?.persons ?? [];

  return (
    <div className="px-3 pb-10 sm:px-5">
      <div className="flex flex-wrap items-center gap-3 pb-4 pt-4 sm:pt-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">People</h1>
          <p className="mt-0.5 text-sm text-zinc-500">Tag the people in your photos to find every shot of them in one click. Add names from any file’s details panel.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
          <Plus className="size-4" /> Add person
        </button>
      </div>

      {personsQuery.isLoading ? (
        <div className="flex justify-center py-24">
          <Loader2 className="size-7 animate-spin text-indigo-400" />
        </div>
      ) : persons.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-4 py-20 text-center">
          <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-600">
            <Users className="size-8" />
          </div>
          <h2 className="text-base font-semibold text-zinc-200">No people tagged yet</h2>
          <p className="mt-1.5 max-w-sm text-sm text-zinc-500">Open any photo, type a name in the People section of the details panel, and they will show up here with their best shot as the cover.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {persons.map((person) => (
            <div
              key={person.id}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/?person=${person.id}`)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') navigate(`/?person=${person.id}`);
              }}
              className="group relative flex cursor-pointer flex-col items-center gap-2.5 rounded-2xl border border-white/5 bg-zinc-900/50 px-3 py-5 text-center outline-none transition hover:border-white/10 hover:bg-zinc-900 focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-zinc-700 to-zinc-800 text-xl font-semibold text-zinc-200 ring-2 ring-white/10">
                {person.cover_id ? (
                  <img src={media.thumb(person.cover_id)} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  initials(person.name)
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-zinc-100">{person.name}</div>
                <div className="text-xs text-zinc-500">{pluralize(person.file_count, 'file')}</div>
              </div>
              <button
                type="button"
                className="btn-icon absolute right-1.5 top-1.5 bg-black/40 p-1.5 opacity-0 backdrop-blur transition group-hover:opacity-100 hover:bg-red-500/60"
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleteTarget(person);
                }}
                title="Remove person"
                aria-label={`Remove ${person.name}`}
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add person"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAddOpen(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={add} disabled={busy || !name.trim()}>
              {busy ? 'Adding…' : 'Add person'}
            </button>
          </>
        }
      >
        <label className="label" htmlFor="person-name">Name</label>
        <input
          id="person-name"
          className="input"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void add();
          }}
          placeholder="e.g. Alex"
          maxLength={80}
        />
        <p className="mt-2 text-xs text-zinc-500">After adding, open a photo and use the People section in its details panel to tag them.</p>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={remove}
        title="Remove person?"
        message={<>“{deleteTarget?.name}” will be removed from People. Files stay in your library, but the tag linking them to this person is removed.</>}
        confirmLabel="Remove person"
        danger
      />
    </div>
  );
}
