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
      style={{ contentVisibility: 'auto', containIntrinsicSize: '200px', contain: 'layout style paint' }}
      className={clsx(
        'group relative aspect-square cursor-pointer overflow-hidden rounded-xl bg-zinc-900 outline-none transition',
        'focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950',
        selected && 'ring-2 ring-indigo-400 ring-offset-2 ring-offset-zinc-950',
      )}
    >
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
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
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
              <span className="line-clamp-2 px-3 text-center text-[11px] text-zinc-500">{file.name}</span>
            </>
          )}
        </div>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
          {file.kind === 'audio' ? <Music className="size-7 text-zinc-500" /> : <FileText className="size-7 text-zinc-500" />}
          <span className="line-clamp-2 break-all text-[11px] text-zinc-300">{file.name}</span>
          <span className="text-[10px] text-zinc-600">{formatBytes(file.size)}</span>
        </div>
      )}

      {showThumb && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent px-2 pb-1.5 pt-8 opacity-100 transition">
          <div className="truncate text-[10px] font-medium text-white/95">{file.name}</div>
          <div className="truncate text-[9px] text-white/70">
            {file.albums && file.albums.length > 0 ? file.albums[0].name : (file.takenAt ? new Date(file.takenAt).toLocaleDateString() : formatBytes(file.size))}
          </div>
        </div>
      )}

      {file.kind === 'video' && (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
          <Play className="size-2.5 fill-current" />
          {formatDuration(file.durationMs) || 'Video'}
        </span>
      )}

      {file.kind === 'video' && !selectMode && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100">
          <div className="flex size-11 items-center justify-center rounded-full bg-black/65">
            <Play className="ml-0.5 size-5 fill-white text-white" />
          </div>
        </div>
      )}

      {file.favorite && (
        <Heart className="pointer-events-none absolute right-1.5 top-1.5 size-4 fill-rose-500 text-rose-500" />
      )}

      {file.rating > 0 && (
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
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
          style={{ contentVisibility: 'auto', containIntrinsicSize: '200px', contain: 'layout style paint' }}
      className={clsx(
            'absolute left-1.5 top-1.5 flex size-5 items-center justify-center rounded-md border transition',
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
