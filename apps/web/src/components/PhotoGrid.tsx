import { memo, useEffect, useState } from 'react';
import clsx from 'clsx';
import { Check, FileText, Film, Heart, Image as ImageIcon, Loader2, Music, Play } from 'lucide-react';
import { useMedia } from '../lib/media';
import { formatBytes, formatDuration } from '../lib/format';
import type { FileItem } from '../lib/types';

type GridProps = {
  items: FileItem[];
  selected?: Set<string>;
  selectMode?: boolean;
  onOpen: (index: number) => void;
  onToggleSelect?: (id: string, index: number, shift: boolean) => void;
};

export const FileTile = memo(function FileTile({
  file,
  index,
  selected,
  selectMode,
  onOpen,
  onToggleSelect,
}: {
  file: FileItem;
  index: number;
  selected: boolean;
  selectMode: boolean;
  onOpen: (index: number) => void;
  onToggleSelect?: (id: string, index: number, shift: boolean) => void;
}) {
  const media = useMedia();
  const [thumbRetry, setThumbRetry] = useState(0);
  const [thumbFailed, setThumbFailed] = useState(false);
  useEffect(() => {
    setThumbRetry(0);
    setThumbFailed(false);
  }, [file.id]);
  const isVisual = file.kind === 'image' || file.kind === 'video';
  const showThumb = isVisual && file.hasThumb && !thumbFailed;
  const canSelect = Boolean(onToggleSelect);
  const thumbSrc = thumbRetry > 0 ? `${media.thumb(file.id)}?r=${thumbRetry}` : media.thumb(file.id);

  const activate = (shift: boolean) => {
    if (selectMode && canSelect) onToggleSelect?.(file.id, index, shift);
    else onOpen(index);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={file.name}
      onClick={(e) => activate(e.shiftKey)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate(e.shiftKey);
        }
      }}
      style={{ contentVisibility: 'auto', containIntrinsicSize: '240px', contain: 'layout style paint' }}
      className={clsx(
        'group cursor-pointer overflow-hidden rounded-2xl border border-white/5 bg-zinc-900/70 outline-none transition duration-200 hover:-translate-y-0.5 hover:border-white/10 hover:bg-zinc-900 hover:shadow-lg hover:shadow-black/20',
        'focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950',
        selected && 'ring-2 ring-indigo-400 ring-offset-2 ring-offset-zinc-950 border-indigo-400/40',
      )}
    >
      <div className="relative aspect-square overflow-hidden bg-zinc-950/40">
        {showThumb ? (
          <img
            src={thumbSrc}
            alt={file.name}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => {
              if (thumbRetry < 2) {
                window.setTimeout(() => setThumbRetry((r) => r + 1), 1200 * (thumbRetry + 1));
              } else {
                setThumbFailed(true);
              }
            }}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : isVisual ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-zinc-600">
            {file.status === 'processing' ? (
              <>
                <Loader2 className="size-6 animate-spin text-indigo-400" />
                <span className="text-[10px] uppercase tracking-wide text-zinc-500">Processing</span>
              </>
            ) : (
              <>
                {file.kind === 'video' ? <Film className="size-7" /> : <ImageIcon className="size-7" />}
              </>
            )}
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
            {file.kind === 'audio' ? <Music className="size-8 text-zinc-500" /> : <FileText className="size-8 text-zinc-500" />}
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">{file.ext || file.kind}</span>
          </div>
        )}

        {file.kind === 'video' && (
          <span className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
            <Play className="size-2.5 fill-current" />
            {formatDuration(file.durationMs) || 'Video'}
          </span>
        )}

        {file.kind === 'video' && !selectMode && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100">
            <div className="flex size-11 items-center justify-center rounded-full bg-black/60 backdrop-blur-sm">
              <Play className="ml-0.5 size-5 fill-white text-white" />
            </div>
          </div>
        )}

        {file.favorite && (
          <Heart className="pointer-events-none absolute right-2 top-2 size-4 fill-rose-500 text-rose-500 drop-shadow" />
        )}

        {file.rating > 0 && (
          <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 backdrop-blur-sm">
            {'★'.repeat(file.rating)}
          </span>
        )}

        {canSelect && (
          <button
            type="button"
            aria-label={selected ? 'Deselect item' : 'Select item'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect?.(file.id, index, e.shiftKey);
            }}
            className={clsx(
              'absolute left-2 top-2 flex size-5 items-center justify-center rounded-md border transition',
              selected
                ? 'border-indigo-400 bg-indigo-500 text-white'
                : 'border-white/60 bg-black/35 text-transparent opacity-0 hover:bg-black/70 group-hover:opacity-100',
              selectMode && !selected && 'opacity-100',
            )}
          >
            <Check className="size-3.5" strokeWidth={3} />
          </button>
        )}
      </div>

      <div className="px-2.5 py-2">
        <div className="truncate text-[11px] font-medium text-zinc-200" title={file.name}>{file.name}</div>
        <div className="mt-0.5 truncate text-[10px] text-zinc-500">
          {file.albums && file.albums.length > 0
            ? file.albums[0].name
            : file.takenAt
              ? new Date(file.takenAt).toLocaleDateString()
              : formatBytes(file.size)}
        </div>
      </div>
    </div>
  );
});

export function PhotoGrid({ items, selected, selectMode = false, onOpen, onToggleSelect }: GridProps) {
  return (
    <div className="grid grid-cols-2 gap-1.5 px-3 pb-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
      {items.map((file, index) => (
        <FileTile
          key={file.id}
          file={file}
          index={index}
          selected={selected?.has(file.id) ?? false}
          selectMode={selectMode}
          onOpen={onOpen}
          onToggleSelect={onToggleSelect}
        />
      ))}
    </div>
  );
}
