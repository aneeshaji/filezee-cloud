import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Film,
  Heart,
  Info,
  Loader2,
  MapPin,
  Images,
  Maximize2,
  Music,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Tag as TagIcon,
  Trash2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatBytes, formatDate, formatDateTime, formatDuration, prettyMime } from '../lib/format';
import { useMedia, type MediaUrls } from '../lib/media';
import type { FileDetail, FileItem } from '../lib/types';
import { ConfirmDialog } from './Modal';
import { ShareDialog } from './ShareDialog';
import { useToast } from './Toast';

const DIRECT_VIDEO = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v', 'video/ogg']);

/* ------------------------------------------------------------------ */
/* Video player with automatic HLS fallback                            */
/* ------------------------------------------------------------------ */

export function VideoView({ file, media }: { file: FileItem; media: MediaUrls }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hlsLocal, setHlsLocal] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const attemptedRef = useRef(false);
  const hlsReady = file.hlsStatus === 'ready' || hlsLocal;
  const direct = DIRECT_VIDEO.has(file.mime);
  const requestHls = media.requestHls;

  const startStreaming = useCallback(async () => {
    if (attemptedRef.current || !requestHls) return;
    attemptedRef.current = true;
    setRequesting(true);
    setFailed(null);
    try {
      const res = await requestHls(file.id);
      setRequesting(false);
      if (res.status === 'ready') setHlsLocal(true);
      else setWaiting(true);
    } catch (error) {
      setRequesting(false);
      attemptedRef.current = false;
      setFailed((error as Error).message);
    }
  }, [file.id, requestHls]);

  // Reset on file change
  useEffect(() => {
    attemptedRef.current = false;
    setWaiting(false);
    setRequesting(false);
    setFailed(null);
    setHlsLocal(false);
  }, [file.id]);

  // Non-native formats start transcoding automatically
  useEffect(() => {
    if (!direct && !hlsReady && requestHls && !attemptedRef.current) void startStreaming();
  }, [direct, hlsReady, requestHls, startStreaming]);

  // Attach hls.js once a playlist is known to exist
  useEffect(() => {
    if (!hlsReady) return;
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let instance: { destroy: () => void } | null = null;
    const src = media.hlsPlaylist(file.id);

    import('hls.js')
      .then((mod) => {
        if (cancelled || !videoRef.current) return;
        const Hls = mod.default;
        if (Hls.isSupported()) {
          const hls = new Hls({ enableWorker: true, maxBufferLength: 30 });
          instance = hls;
          hls.loadSource(src);
          hls.attachMedia(video);
          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (data.fatal) setFailed('Playback error while streaming this video.');
          });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = src;
        } else {
          setFailed('HLS playback is not supported in this browser.');
        }
      })
      .catch(() => setFailed('Could not load the video streamer.'));

    return () => {
      cancelled = true;
      instance?.destroy();
    };
  }, [file.id, hlsReady, media]);

  // Poll until the playlist is generated
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    let stopped = false;
    let timer: number | undefined;

    const check = async () => {
      tries += 1;
      try {
        const res = await fetch(media.hlsPlaylist(file.id), { credentials: 'same-origin' });
        if (stopped) return;
        if (res.ok) {
          setWaiting(false);
          setHlsLocal(true);
          return;
        }
        if (res.status === 404) {
          const body = await res.json().catch(() => null);
          if (body?.code === 'ffmpeg_missing' || body?.code === 'hls_failed') {
            setWaiting(false);
            setFailed(body.error ?? 'Video streaming is unavailable on this server.');
            return;
          }
        }
      } catch {
        /* keep polling */
      }
      if (stopped) return;
      if (tries > 120) {
        setWaiting(false);
        setFailed('Preparing the stream is taking too long. You can still download the original.');
      } else {
        timer = window.setTimeout(check, 2500);
      }
    };
    timer = window.setTimeout(check, 2000);
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [waiting, file.id, media]);

  if (hlsReady) {
    return <video ref={videoRef} controls autoPlay playsInline className="max-h-full max-w-full rounded-lg bg-black shadow-2xl" />;
  }

  if (waiting || requesting) {
    return (
      <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-white/10 bg-zinc-900/80 p-8 text-center">
        <Loader2 className="size-8 animate-spin text-indigo-400" />
        <div className="text-sm font-medium text-zinc-100">{requesting ? 'Starting video stream…' : 'Preparing video stream…'}</div>
        <p className="text-xs leading-relaxed text-zinc-400">
          The original stays untouched. A browser-friendly stream is being generated — long videos can take a few minutes.
        </p>
      </div>
    );
  }

  if (direct) {
    return (
      <video
        key={file.id}
        ref={videoRef}
        src={media.content(file.id)}
        controls
        autoPlay
        playsInline
        onError={() => {
          if (requestHls && !attemptedRef.current) void startStreaming();
          else setFailed('This video cannot be played in your browser.');
        }}
        className="max-h-full max-w-full rounded-lg bg-black shadow-2xl"
      />
    );
  }

  return (
    <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-white/10 bg-zinc-900/80 p-8 text-center">
      <Film className="size-10 text-zinc-500" />
      <div>
        <div className="text-sm font-medium text-zinc-100">This video format can’t play in the browser</div>
        <p className="mt-1 text-xs leading-relaxed text-zinc-400">
          The original file is stored untouched. Download it to watch in a desktop player, or create a browser-friendly stream.
        </p>
      </div>
      {failed && <div className="text-xs text-amber-400">{failed}</div>}
      <div className="flex flex-wrap justify-center gap-2">
        {requestHls && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              attemptedRef.current = false;
              void startStreaming();
            }}
          >
            <Play className="size-4" /> Prepare stream
          </button>
        )}
        {media.download && (
          <a className="btn btn-secondary" href={media.download(file.id)!}>
            <Download className="size-4" /> Download original
          </a>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Zoomable / pannable image                                           */
/* ------------------------------------------------------------------ */

function ZoomableImage({
  src,
  placeholderSrc,
  alt,
  onSwipePrev,
  onSwipeNext,
  onSwipeClose,
}: {
  src: string;
  placeholderSrc?: string;
  alt: string;
  onSwipePrev?: () => void;
  onSwipeNext?: () => void;
  onSwipeClose?: () => void;
}) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [swipeOffset, setSwipeOffset] = useState({ x: 0, y: 0 });
  const [loaded, setLoaded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const touchRef = useRef<{
    mode: 'none' | 'pan' | 'swipe-x' | 'swipe-y' | 'pinch';
    startX: number;
    startY: number;
    startTime: number;
    ox: number;
    oy: number;
    pinchDist: number;
    pinchScale: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startTime: 0,
    ox: 0,
    oy: 0,
    pinchDist: 0,
    pinchScale: 1,
  });

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSwipeOffset({ x: 0, y: 0 });
    setLoaded(false);
  }, [src]);

  const zoom = (next: number) => {
    const clamped = Math.max(1, Math.min(5, next));
    setScale(clamped);
    if (clamped === 1) setOffset({ x: 0, y: 0 });
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLImageElement>) => {
    if (e.pointerType === 'touch' || scale <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    setDragging(true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLImageElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setOffset({ x: drag.ox + (e.clientX - drag.x), y: drag.oy + (e.clientY - drag.y) });
  };
  const endDrag = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const touchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dist = touchDist(e.touches[0], e.touches[1]);
      touchRef.current = {
        ...touchRef.current,
        mode: 'pinch',
        pinchDist: dist,
        pinchScale: scale,
      };
      setSwipeOffset({ x: 0, y: 0 });
      setDragging(true);
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchRef.current = {
        mode: scale > 1 ? 'pan' : 'none',
        startX: t.clientX,
        startY: t.clientY,
        startTime: Date.now(),
        ox: offset.x,
        oy: offset.y,
        pinchDist: 0,
        pinchScale: scale,
      };
      setDragging(true);
    }
  };

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = touchRef.current;
    if (e.touches.length === 2 && st.mode === 'pinch' && st.pinchDist > 0) {
      const dist = touchDist(e.touches[0], e.touches[1]);
      const next = Math.max(1, Math.min(5, st.pinchScale * (dist / st.pinchDist)));
      setScale(next);
      if (next === 1) setOffset({ x: 0, y: 0 });
      return;
    }
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.startX;
    const dy = t.clientY - st.startY;

    if (st.mode === 'pan') {
      setOffset({ x: st.ox + dx, y: st.oy + dy });
      return;
    }

    if (st.mode === 'none') {
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        st.mode = Math.abs(dx) >= Math.abs(dy) ? 'swipe-x' : 'swipe-y';
      }
    }

    if (st.mode === 'swipe-x') {
      const atEdge = (dx > 0 && !onSwipePrev) || (dx < 0 && !onSwipeNext);
      setSwipeOffset({ x: atEdge ? dx * 0.25 : dx, y: 0 });
    } else if (st.mode === 'swipe-y' && onSwipeClose && dy > 0) {
      setSwipeOffset({ x: 0, y: dy });
    }
  };

  const onTouchEnd = () => {
    const st = touchRef.current;
    setDragging(false);

    if (st.mode === 'swipe-x') {
      const dt = Math.max(1, Date.now() - st.startTime);
      const velocity = Math.abs(swipeOffset.x) / dt;
      if (swipeOffset.x < -55 || (swipeOffset.x < -25 && velocity > 0.35)) {
        onSwipeNext?.();
      } else if (swipeOffset.x > 55 || (swipeOffset.x > 25 && velocity > 0.35)) {
        onSwipePrev?.();
      }
    } else if (st.mode === 'swipe-y') {
      if (swipeOffset.y > 90) {
        onSwipeClose?.();
      }
    }

    touchRef.current.mode = 'none';
    setSwipeOffset({ x: 0, y: 0 });
  };

  const tx = scale > 1 ? offset.x : swipeOffset.x;
  const ty = scale > 1 ? offset.y : swipeOffset.y;
  const fadeRatio = swipeOffset.y > 0 ? Math.max(0.45, 1 - swipeOffset.y / 320) : 1;

  return (
    <div
      className="relative flex h-full w-full touch-none items-center justify-center overflow-hidden"
      onDoubleClick={() => zoom(scale > 1 ? 1 : 2.5)}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {!loaded && placeholderSrc && (
        <img
          src={placeholderSrc}
          alt=""
          aria-hidden="true"
          style={{
            transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
            opacity: fadeRatio,
          }}
          className="pointer-events-none absolute max-h-full max-w-full select-none object-contain blur-sm"
        />
      )}
      {!loaded && <Loader2 className="absolute size-8 animate-spin text-zinc-400" />}
      <img
        key={src}
        src={src}
        alt={alt}
        draggable={false}
        onLoad={() => setLoaded(true)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
          opacity: loaded ? fadeRatio : 0,
          transition: dragging ? 'none' : 'transform 180ms ease-out, opacity 180ms ease-out',
        }}
        className={clsx(
          'max-h-full max-w-full select-none object-contain shadow-2xl will-change-transform',
          scale > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : '',
        )}
      />
      <div
        className={clsx(
          'absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 items-center gap-1 rounded-xl border border-white/10 bg-black/75 p-1 backdrop-blur',
          scale > 1 ? 'flex' : 'hidden sm:flex',
        )}
      >
        <button type="button" className="btn-icon p-1.5" onClick={() => zoom(scale / 1.5)} disabled={scale <= 1} title="Zoom out" aria-label="Zoom out">
          <ZoomOut className="size-4" />
        </button>
        <span className="w-11 text-center text-xs tabular-nums text-zinc-300">{Math.round(scale * 100)}%</span>
        <button type="button" className="btn-icon p-1.5" onClick={() => zoom(scale * 1.5)} disabled={scale >= 5} title="Zoom in" aria-label="Zoom in">
          <ZoomIn className="size-4" />
        </button>
        <button type="button" className="btn-icon p-1.5" onClick={() => zoom(1)} disabled={scale === 1} title="Reset zoom" aria-label="Reset zoom">
          <Maximize2 className="size-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Info / metadata panel                                               */
/* ------------------------------------------------------------------ */

function Section({ title, children, icon: Icon }: { title: string; children: React.ReactNode; icon?: any }) {
  return (
    <section className="border-b border-white/5 py-4 first:pt-1 last:border-0">
      <h3 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-zinc-500">
        {Icon && <Icon className="size-3.5" />}
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 text-[13px]">
      <span className="shrink-0 text-zinc-500">{label}</span>
      <span className="min-w-0 break-words text-right text-zinc-200">{children}</span>
    </div>
  );
}

function InfoPanel({ file, detail, media }: { file: FileItem; detail: FileDetail; media: MediaUrls }) {
  const owner = media.mode === 'owner';
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [desc, setDesc] = useState(detail.description);
  const [tagInput, setTagInput] = useState('');
  const [personInput, setPersonInput] = useState('');

  useEffect(() => {
    setDesc(detail.description);
    setTagInput('');
    setPersonInput('');
  }, [detail.id, detail.description]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['file', detail.id] });
    queryClient.invalidateQueries({ queryKey: ['files'] });
    queryClient.invalidateQueries({ queryKey: ['tags'] });
    queryClient.invalidateQueries({ queryKey: ['persons'] });
    queryClient.invalidateQueries({ queryKey: ['stats'] });
    queryClient.invalidateQueries({ queryKey: ['map'] });
  };

  const patch = async (body: Record<string, unknown>, okMessage?: string): Promise<boolean> => {
    try {
      await api(`/api/files/${detail.id}`, { method: 'PATCH', body });
      invalidate();
      if (okMessage) toast(okMessage, 'success');
      return true;
    } catch (error) {
      toast((error as Error).message, 'error');
      return false;
    }
  };

  const addTags = async () => {
    const names = tagInput.split(',').map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    const merged = Array.from(new Set([...detail.tags.map((t) => t.name), ...names]));
    if (await patch({ tagNames: merged })) setTagInput('');
  };

  const removeTag = (id: string) => patch({ tagIds: detail.tags.filter((t) => t.id !== id).map((t) => t.id) });

  const addPerson = async (e: FormEvent) => {
    e.preventDefault();
    const name = personInput.trim();
    if (!name) return;
    const merged = Array.from(new Set([...detail.persons.map((p) => p.name), name]));
    if (await patch({ personNames: merged })) setPersonInput('');
  };

  const removePerson = (id: string) => patch({ personIds: detail.persons.filter((p) => p.id !== id).map((p) => p.id) });

  const cameraLine = [detail.camera?.make, detail.camera?.model].filter(Boolean).join(' ');
  const exposure = [
    detail.fNumber ? `ƒ/${detail.fNumber}` : null,
    detail.exposureTime,
    detail.iso ? `ISO ${detail.iso}` : null,
    detail.focalLength ? `${detail.focalLength}mm` : null,
  ].filter(Boolean) as string[];

  return (
    <div className="pb-6">
      <Section title="Overview">
        <div className="mb-2 break-all text-sm font-medium leading-snug text-white">{detail.name}</div>
        <Row label="Type">{prettyMime(detail.mime)}</Row>
        <Row label="Size">{formatBytes(detail.size)}</Row>
        {detail.width && detail.height && <Row label="Dimensions">{detail.width} × {detail.height}</Row>}
        {detail.kind === 'video' && detail.durationMs != null && <Row label="Duration">{formatDuration(detail.durationMs)}</Row>}
        {detail.rating > 0 && <Row label="Rating">{'★'.repeat(detail.rating)}{'☆'.repeat(5 - detail.rating)}</Row>}
        <Row label="Taken">{detail.takenAt ? formatDateTime(detail.takenAt) : '—'}</Row>
        <Row label="Added">{formatDateTime(detail.createdAt)}</Row>
      </Section>

      {(cameraLine || detail.lens || exposure.length > 0) && (
        <Section title="Camera" icon={Camera}>
          {cameraLine && <Row label="Device">{cameraLine}</Row>}
          {detail.lens && <Row label="Lens">{detail.lens}</Row>}
          {exposure.length > 0 && <Row label="Exposure">{exposure.join(' · ')}</Row>}
        </Section>
      )}

      {detail.gps && (
        <Section title="Location" icon={MapPin}>
          <Row label="Coordinates">
            {detail.gps.lat.toFixed(5)}, {detail.gps.lon.toFixed(5)}
          </Row>
          {detail.gps.alt != null && <Row label="Altitude">{Math.round(detail.gps.alt)} m</Row>}
          {detail.place && <Row label="Place">{detail.place}</Row>}
          {owner && (
            <a
              href={`/map?lat=${detail.gps.lat}&lon=${detail.gps.lon}&file=${detail.id}`}
              className="btn btn-secondary mt-2 h-8 w-full text-xs"
            >
              <MapPin className="size-3.5" /> Show on map
            </a>
          )}
        </Section>
      )}

      <Section title="Description">
        {owner ? (
          <>
            <textarea
              className="input min-h-20 resize-y text-[13px]"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Add a description or notes…"
              maxLength={5000}
            />
            {desc !== detail.description && (
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" className="btn btn-ghost h-8 px-2.5 text-xs" onClick={() => setDesc(detail.description)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary h-8 px-3 text-xs" onClick={() => patch({ description: desc }, 'Description saved')}>
                  Save
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="text-[13px] leading-relaxed text-zinc-300">{detail.description || 'No description.'}</p>
        )}
      </Section>

      <Section title="Tags" icon={TagIcon}>
        <div className="flex flex-wrap gap-1.5">
          {detail.tags.length === 0 && <span className="text-[13px] text-zinc-500">No tags yet</span>}
          {detail.tags.map((tag) => (
            <span key={tag.id} className="chip bg-indigo-500/15 text-indigo-200">
              {tag.name}
              {owner && (
                <button type="button" onClick={() => removeTag(tag.id)} className="ml-0.5 cursor-pointer rounded-full hover:text-white" aria-label={`Remove tag ${tag.name}`}>
                  <X className="size-3" />
                </button>
              )}
            </span>
          ))}
        </div>
        {owner && (
          <div className="mt-2 flex gap-1.5">
            <input
              className="input h-8 flex-1 py-1 text-xs"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void addTags();
                }
              }}
              placeholder="Add tag, comma separated"
            />
            <button type="button" className="btn btn-secondary h-8 px-2.5" onClick={addTags} aria-label="Add tag">
              <Plus className="size-4" />
            </button>
          </div>
        )}
      </Section>

      <Section title="People" icon={Users}>
        <div className="flex flex-wrap gap-1.5">
          {detail.persons.length === 0 && <span className="text-[13px] text-zinc-500">Nobody tagged yet</span>}
          {detail.persons.map((person) => (
            <span key={person.id} className="chip bg-fuchsia-500/15 text-fuchsia-200">
              {person.name}
              {owner && (
                <button type="button" onClick={() => removePerson(person.id)} className="ml-0.5 cursor-pointer rounded-full hover:text-white" aria-label={`Remove ${person.name}`}>
                  <X className="size-3" />
                </button>
              )}
            </span>
          ))}
        </div>
        {owner && (
          <form className="mt-2 flex gap-1.5" onSubmit={addPerson}>
            <input
              className="input h-8 flex-1 py-1 text-xs"
              value={personInput}
              onChange={(e) => setPersonInput(e.target.value)}
              placeholder="Tag a person by name"
              maxLength={80}
            />
            <button type="submit" className="btn btn-secondary h-8 px-2.5" aria-label="Add person">
              <Plus className="size-4" />
            </button>
          </form>
        )}
      </Section>

      {owner && detail.albums && detail.albums.length > 0 && (
        <Section title="Albums">
          <div className="flex flex-wrap gap-1.5">
            {detail.albums.map((album) => (
              <span key={album.id} className="chip bg-white/5 text-zinc-300">{album.name}</span>
            ))}
          </div>
        </Section>
      )}

      <Section title="Technical">
        <Row label="MIME type">{detail.mime}</Row>
        {detail.hash && <Row label="SHA-256">{detail.hash.slice(0, 16)}…</Row>}
        {detail.kind === 'video' && (
          <Row label="Stream">
            {detail.hlsStatus === 'ready' ? 'Ready (HLS)' : detail.hlsStatus === 'pending' ? 'Preparing…' : detail.hlsStatus === 'failed' ? 'Failed' : 'On demand'}
          </Row>
        )}
        {detail.error && (
          <div className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/10 p-2 text-xs text-amber-300">{detail.error}</div>
        )}
        <div className="mt-3 grid gap-2">
          <a className="btn btn-secondary h-8 text-xs" href={media.content(detail.id)} target="_blank" rel="noreferrer">
            Open original in new tab
          </a>
          {media.download && (
            <a className="btn btn-primary h-8 text-xs" href={media.download(detail.id)!}>
              <Download className="size-3.5" /> Download original ({formatBytes(detail.size)})
            </a>
          )}
        </div>
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Lightbox                                                            */
/* ------------------------------------------------------------------ */

export function Lightbox({
  items,
  index,
  onIndex,
  onClose,
  onChanged,
  standalone = false,
}: {
  items: FileItem[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  onChanged?: () => void;
  standalone?: boolean;
}) {
  const media = useMedia();
  const isOwner = media.mode === 'owner';
  const file = items[index];
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [infoOpen, setInfoOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1024);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | 'trash' | 'delete'>(null);

  const detailQuery = useQuery({
    queryKey: ['file', file?.id],
    queryFn: () => api<FileDetail>(`/api/files/${file!.id}`),
    enabled: isOwner && !!file,
    staleTime: 3000,
  });

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    setShareOpen(false);
    setConfirm(null);
  }, [file?.id]);

  // Preload adjacent images so swiping/stepping to next & previous is instant.
  useEffect(() => {
    const neighbors = [items[index - 1], items[index + 1]];
    for (const neighbor of neighbors) {
      if (neighbor && neighbor.kind === 'image' && neighbor.hasPreview) {
        const img = new Image();
        img.src = media.preview(neighbor.id);
      }
    }
  }, [index, items, media]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'Escape') {
        if (!standalone) onClose();
      } else if (e.key === 'ArrowRight' && index < items.length - 1) onIndex(index + 1);
      else if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, items.length, onIndex, onClose, standalone]);

  if (!file) return null;

  const detail: FileDetail = isOwner && detailQuery.data && detailQuery.data.id === file.id ? detailQuery.data : { ...file, albums: [] };
  const favorite = detail.favorite;

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['files'] });
    queryClient.invalidateQueries({ queryKey: ['file', file.id] });
    queryClient.invalidateQueries({ queryKey: ['stats'] });
    queryClient.invalidateQueries({ queryKey: ['trash'] });
    queryClient.invalidateQueries({ queryKey: ['map'] });
    onChanged?.();
  };

  const toggleFavorite = async () => {
    try {
      await api(`/api/files/${file.id}`, { method: 'PATCH', body: { favorite: !favorite } });
      invalidateAll();
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const trash = async () => {
    try {
      await api(`/api/files/${file.id}`, { method: 'DELETE' });
      toast('Moved to trash', 'success');
      invalidateAll();
      setConfirm(null);
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const deleteForever = async () => {
    try {
      await api(`/api/files/${file.id}?permanent=1`, { method: 'DELETE' });
      toast('File permanently deleted', 'success');
      invalidateAll();
      setConfirm(null);
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const restore = async () => {
    try {
      await api(`/api/files/${file.id}/restore`, { method: 'POST' });
      toast('Restored from trash', 'success');
      invalidateAll();
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const downloadUrl = media.download ? media.download(file.id) : null;

  const canPrev = index > 0;
  const canNext = index < items.length - 1;

  let stage: React.ReactNode;
  if (file.kind === 'image') {
    stage = (
      <ZoomableImage
        src={media.preview(file.id)}
        placeholderSrc={file.hasThumb ? media.thumb(file.id) : undefined}
        alt={file.name}
        onSwipePrev={canPrev ? () => onIndex(index - 1) : undefined}
        onSwipeNext={canNext ? () => onIndex(index + 1) : undefined}
        onSwipeClose={!standalone ? onClose : undefined}
      />
    );
  } else if (file.kind === 'video') {
    stage = <VideoView key={file.id} file={file} media={media} />;
  } else if (file.kind === 'audio') {
    stage = (
      <div className="flex w-80 max-w-full flex-col items-center gap-4 rounded-2xl border border-white/10 bg-zinc-900/80 p-8 text-center">
        <Music className="size-10 text-indigo-400" />
        <div className="break-all text-sm font-medium text-zinc-100">{file.name}</div>
        <audio controls autoPlay src={media.content(file.id)} className="w-full" />
        {downloadUrl && (
          <a className="btn btn-secondary h-8 text-xs" href={downloadUrl}>
            <Download className="size-3.5" /> Download original
          </a>
        )}
      </div>
    );
  } else {
    stage = (
      <div className="flex w-80 max-w-full flex-col items-center gap-3 rounded-2xl border border-white/10 bg-zinc-900/80 p-8 text-center">
        <FileText className="size-10 text-zinc-400" />
        <div className="break-all text-sm font-medium text-zinc-100">{file.name}</div>
        <div className="text-xs text-zinc-500">
          {formatBytes(file.size)} · {prettyMime(file.mime)}
        </div>
        {downloadUrl && (
          <a className="btn btn-primary mt-1" href={downloadUrl}>
            <Download className="size-4" /> Download original
          </a>
        )}
      </div>
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-black/95 backdrop-blur-md animate-fade-in" role="dialog" aria-modal="true" aria-label="Media viewer">
      {/* Top bar */}
      <div className="relative z-30 flex h-14 shrink-0 items-center gap-1 border-b border-white/5 bg-black/60 px-2.5 pt-[env(safe-area-inset-top)] sm:px-4">
        {standalone && (
          <div className="mr-2 flex shrink-0 items-center gap-1.5" title="Shared via Filezee">
            <div className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500">
              <Images className="size-4 text-white" />
            </div>
            <span className="hidden text-xs font-semibold text-zinc-300 sm:inline">Filezee</span>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-zinc-100">{file.name}</div>
          <div className="text-[11px] text-zinc-500">
            {index + 1} of {items.length}
            {file.width && file.height ? ` · ${file.width}×${file.height}` : ''}
            {file.size ? ` · ${formatBytes(file.size)}` : ''}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {isOwner && (
            <button type="button" className={clsx('btn-icon', favorite && 'text-rose-500 hover:text-rose-400')} onClick={toggleFavorite} title={favorite ? 'Remove from favorites' : 'Add to favorites'}>
              <Heart className={clsx('size-5', favorite && 'fill-current')} />
            </button>
          )}
          {isOwner && (
            <button type="button" className="btn-icon" onClick={() => setShareOpen(true)} title="Share">
              <Share2 className="size-5" />
            </button>
          )}
          {downloadUrl && (
            <a className="btn-icon" href={downloadUrl} title="Download original (full quality)" aria-label="Download original">
              <Download className="size-5" />
            </a>
          )}
          {isOwner && file.deletedAt ? (
            <>
              <button type="button" className="btn-icon" onClick={restore} title="Restore">
                <RotateCcw className="size-5" />
              </button>
              <button type="button" className="btn-icon hover:bg-red-500/15 hover:text-red-300" onClick={() => setConfirm('delete')} title="Delete forever">
                <Trash2 className="size-5" />
              </button>
            </>
          ) : isOwner ? (
            <button type="button" className="btn-icon hover:bg-red-500/15 hover:text-red-300" onClick={() => setConfirm('trash')} title="Move to trash">
              <Trash2 className="size-5" />
            </button>
          ) : null}
          <button type="button" className={clsx('btn-icon', infoOpen && 'bg-white/10 text-white')} onClick={() => setInfoOpen((v) => !v)} title="Toggle details">
            <Info className="size-5" />
          </button>
          {!standalone && (
            <button type="button" className="btn-icon ml-1" onClick={onClose} title="Close (Esc)" aria-label="Close viewer">
              <X className="size-5" />
            </button>
          )}
        </div>
      </div>

      {/* Stage + info */}
      <div className="relative flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 items-center justify-center p-0 sm:p-5">
          {canPrev && (
            <button
              type="button"
              className="absolute left-4 top-1/2 z-10 hidden -translate-y-1/2 rounded-full border border-white/10 bg-black/55 p-2 text-white backdrop-blur transition hover:bg-white/15 sm:flex"
              onClick={() => onIndex(index - 1)}
              aria-label="Previous item"
            >
              <ChevronLeft className="size-5" />
            </button>
          )}
          {stage}
          {canNext && (
            <button
              type="button"
              className="absolute right-4 top-1/2 z-10 hidden -translate-y-1/2 rounded-full border border-white/10 bg-black/55 p-2 text-white backdrop-blur transition hover:bg-white/15 sm:flex"
              onClick={() => onIndex(index + 1)}
              aria-label="Next item"
            >
              <ChevronRight className="size-5" />
            </button>
          )}
        </div>

        {infoOpen && (
          <aside className="absolute inset-y-0 right-0 z-20 w-full overflow-y-auto border-l border-white/10 bg-zinc-950/95 p-4 backdrop-blur-xl sm:w-[360px] lg:static lg:z-auto lg:shrink-0 lg:bg-zinc-950/70">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5 lg:hidden">
              <span className="text-xs font-semibold uppercase tracking-widest text-zinc-400">Details</span>
              <button type="button" className="btn-icon p-1.5" onClick={() => setInfoOpen(false)} aria-label="Close details">
                <X className="size-4" />
              </button>
            </div>
            <InfoPanel file={file} detail={detail} media={media} />
          </aside>
        )}
      </div>

      {isOwner && (
        <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} target={{ kind: 'file', fileId: file.id, title: file.name }} />
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'delete' ? 'Delete forever?' : 'Move to trash?'}
        message={
          confirm === 'delete'
            ? <>“{file.name}” will be permanently removed from this server. This cannot be undone.</>
            : <>“{file.name}” will be moved to trash. You can restore it later — the original file is not touched.</>
        }
        confirmLabel={confirm === 'delete' ? 'Delete forever' : 'Move to trash'}
        danger
        onConfirm={() => {
          if (confirm === 'delete') void deleteForever();
          else void trash();
        }}
      />
    </div>,
    document.body,
  );
}
