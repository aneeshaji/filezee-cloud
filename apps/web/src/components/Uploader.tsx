import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useMatch } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Loader2,
  UploadCloud,
  X,
} from 'lucide-react';
import { getAuthToken } from '../lib/api';
import { formatBytes } from '../lib/format';
import type { FileItem, FileListResponse } from '../lib/types';
import { useToast } from './Toast';

type UploadStatus = 'queued' | 'uploading' | 'done' | 'duplicate' | 'error';

export type UploadEntry = {
  key: string;
  name: string;
  size: number;
  progress: number; // 0..1
  status: UploadStatus;
  error?: string;
  fileId?: string;
  thumbUrl?: string;
  albumId?: string;
};

type UploadContextValue = {
  uploads: UploadEntry[];
  addFiles: (files: FileList | File[], albumId?: string) => void;
  openPicker: (albumId?: string) => void;
  clearFinished: () => void;
  isUploading: boolean;
};

const UploadContext = createContext<UploadContextValue>({
  uploads: [],
  addFiles: () => {},
  openPicker: () => {},
  clearFinished: () => {},
  isUploading: false,
});

export const useUpload = () => useContext(UploadContext);

const CHUNK_SIZE = Math.floor(1.5 * 1024 * 1024); // 1.5 MB raw binary per chunk (fast & safe)
const CHUNK_THRESHOLD = Math.floor(1.5 * 1024 * 1024); // Files > 1.5 MB use chunked upload

function sendXhr(
  method: string,
  url: string,
  body: FormData | Blob | string,
  headers: Record<string, string>,
  onProgress: ((fraction: number) => void) | null,
  registerAbort: (fn: () => void) => void,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.withCredentials = true;
    xhr.timeout = 60_000;
    const token = getAuthToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.responseType = 'json';
    registerAbort(() => xhr.abort());

    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(event.loaded / event.total);
      };
    }
    xhr.onload = () => {
      const resBody = xhr.response ?? null;
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(resBody);
      } else {
        reject(new Error(resBody?.error ?? resBody?.message ?? `Upload failed (HTTP ${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.onabort = () => reject(new Error('Upload cancelled'));
    xhr.ontimeout = () => reject(new Error('Upload timed out'));
    xhr.send(body);
  });
}

async function withRetry<T>(
  stepLabel: string,
  isAborted: () => boolean,
  fn: () => Promise<T>,
  attempts = 5,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (isAborted()) throw new Error('Upload cancelled');
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (isAborted() || (err instanceof Error && err.message === 'Upload cancelled')) throw err;
      if (attempt < attempts - 1) {
        const delay = Math.min(12_000, 1000 * Math.pow(2, attempt));
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : 'Upload failed';
  throw new Error(`${msg} (${stepLabel})`);
}

async function uploadChunked(
  file: File,
  onProgress: (fraction: number) => void,
  registerAbort: (fn: () => void) => void,
  albumId?: string,
): Promise<{ files: FileItem[]; duplicates: number }> {
  let aborted = false;
  let currentAbort: (() => void) | null = null;
  let uploadId: string | null = null;

  registerAbort(() => {
    aborted = true;
    currentAbort?.();
    if (uploadId) {
      const token = getAuthToken();
      fetch(`/api/upload/${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }).catch(() => {});
    }
  });

  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
  const folder = getUploadFolder();

  const initRes = await withRetry('init', () => aborted, () =>
    sendXhr(
      'POST',
      '/api/upload/init',
      JSON.stringify({
        name: file.name,
        size: file.size,
        totalChunks,
        album_id: albumId || undefined,
      }),
      { 'Content-Type': 'application/json', Accept: 'application/json' },
      null,
      (fn) => {
        currentAbort = fn;
      },
    ),
  );
  uploadId = initRes.uploadId as string;

  for (let i = 0; i < totalChunks; i++) {
    if (aborted) throw new Error('Upload cancelled');
    const start = i * CHUNK_SIZE;
    const end = Math.min(file.size, start + CHUNK_SIZE);
    const slice = file.slice(start, end, 'application/octet-stream');
    const chunkUrl = `/api/upload/chunk?upload_id=${encodeURIComponent(uploadId)}&chunk_index=${i}`;

    await withRetry(`chunk ${i + 1}/${totalChunks}`, () => aborted, () =>
      sendXhr(
        'POST',
        chunkUrl,
        slice,
        { 'Content-Type': 'application/octet-stream', Accept: 'application/json' },
        (fraction) => onProgress((i + fraction) / totalChunks),
        (fn) => {
          currentAbort = fn;
        },
      ),
    );
  }

  const completeRes = await withRetry('complete', () => aborted, () =>
    sendXhr(
      'POST',
      '/api/upload/complete',
      JSON.stringify({
        upload_id: uploadId,
        name: file.name,
        mime: file.type || undefined,
        total_chunks: totalChunks,
        folder: folder || undefined,
        album_id: albumId || undefined,
      }),
      { 'Content-Type': 'application/json', Accept: 'application/json' },
      null,
      (fn) => {
        currentAbort = fn;
      },
    ),
  );
  if (!completeRes?.files) throw new Error('Upload failed (complete)');
  return { files: completeRes.files, duplicates: completeRes.duplicates ?? 0 };
}

async function uploadWithProgress(
  file: File,
  onProgress: (fraction: number) => void,
  registerAbort: (fn: () => void) => void,
  albumId?: string,
): Promise<{ files: FileItem[]; duplicates: number }> {
  if (file.size > CHUNK_THRESHOLD) {
    return uploadChunked(file, onProgress, registerAbort, albumId);
  }
  let aborted = false;
  let currentAbort: (() => void) | null = null;
  registerAbort(() => {
    aborted = true;
    currentAbort?.();
  });

  const folder = getUploadFolder();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (aborted) throw new Error('Upload cancelled');
    const form = new FormData();
    form.append('file', file, file.name);
    if (folder) form.append('folder', folder);
    if (albumId) form.append('album_id', albumId);
    try {
      const body = await sendXhr(
        'POST',
        '/api/upload',
        form,
        { Accept: 'application/json' },
        onProgress,
        (fn) => {
          currentAbort = fn;
        },
      );
      if (!body?.files) throw new Error(body?.error ?? body?.message ?? 'Upload failed');
      return { files: body.files, duplicates: body.duplicates ?? 0 };
    } catch (err) {
      lastErr = err;
      if (aborted || (err instanceof Error && err.message === 'Upload cancelled')) throw err;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Upload failed');
}

const CONCURRENCY = 2;
const UPLOAD_FOLDER_KEY = 'filezee_upload_folder';

export function getUploadFolder(): string {
  try { return localStorage.getItem(UPLOAD_FOLDER_KEY) ?? ''; } catch { return ''; }
}
export function setUploadFolder(v: string) {
  try {
    const val = v.trim();
    if (val) localStorage.setItem(UPLOAD_FOLDER_KEY, val);
    else localStorage.removeItem(UPLOAD_FOLDER_KEY);
  } catch { /* ignore */ }
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const [uploads, setUploads] = useState<UploadEntry[]>([]);
  const queueRef = useRef<{ key: string; file: File; albumId?: string }[]>([]);
  const fileMapRef = useRef(new Map<string, { file: File; albumId?: string }>());
  const activeRef = useRef(0);
  const keyRef = useRef(1);
  const abortsRef = useRef(new Map<string, () => void>());
  const pendingAlbumIdRef = useRef<string | undefined>(undefined);
  const albumMatch = useMatch('/albums/:albumId');
  const currentAlbumId = albumMatch?.params.albumId;
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const lastProgressAtRef = useRef(new Map<string, number>());

  const patch = useCallback((key: string, update: Partial<UploadEntry>) => {
    // Throttle progress-only updates to ~6 fps so large batches never lag the UI.
    if (update.status === undefined && update.progress !== undefined) {
      const now = Date.now();
      const prev = lastProgressAtRef.current.get(key) ?? 0;
      if (now - prev < 150) return;
      lastProgressAtRef.current.set(key, now);
    } else {
      lastProgressAtRef.current.delete(key);
    }
    setUploads((list) => {
      const idx = list.findIndex((u) => u.key === key);
      if (idx === -1) return list;
      const next = list.slice();
      next[idx] = { ...next[idx], ...update };
      return next;
    });
  }, []);

  const pendingAlbumsRef = useRef(new Set<string>());

  const flushRefresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['files'] });
    queryClient.invalidateQueries({ queryKey: ['stats'] });
    queryClient.invalidateQueries({ queryKey: ['albums'] });
    queryClient.invalidateQueries({ queryKey: ['map'] });
    for (const aid of pendingAlbumsRef.current) {
      queryClient.invalidateQueries({ queryKey: ['album', aid] });
    }
    pendingAlbumsRef.current.clear();
  }, [queryClient]);

  const refreshLists = useCallback(
    (uploaded: FileItem[], albumId?: string, isDuplicate = false, batchDone = false) => {
      if (albumId) pendingAlbumsRef.current.add(albumId);
      // Optimistically insert into library/album grid immediately when not a duplicate
      // (or when attached to an album, only into that album or via batchDone).
      if (uploaded.length && (!isDuplicate || albumId)) {
        const entries = queryClient.getQueriesData<InfiniteData<FileListResponse>>({ queryKey: ['files'] });
        for (const [key, data] of entries) {
          if (!data || !data.pages.length) continue;
          const filters = (key[1] ?? null) as Record<string, unknown> | string | null;
          if (filters === 'trash') continue;
          if (filters && typeof filters === 'object') {
            if (filters.albumId && filters.albumId !== albumId) continue;
            if (filters.favorite || filters.tag || filters.person || filters.q) continue;
            if (filters.kind && !uploaded.some((f) => f.kind === filters.kind)) continue;
          }
          const existingIds = new Set(data.pages.flatMap((p) => p.items.map((i) => i.id)));
          const fresh = uploaded.filter((f) => {
            if (existingIds.has(f.id)) return false;
            if (filters && typeof filters === 'object' && filters.kind && f.kind !== filters.kind) return false;
            return true;
          });
          if (!fresh.length) continue;
          const firstPage = data.pages[0];
          queryClient.setQueryData<InfiniteData<FileListResponse>>(key, {
            ...data,
            pages: [
              {
                ...firstPage,
                items: [...fresh, ...firstPage.items],
                total: firstPage.total + fresh.length,
              },
              ...data.pages.slice(1),
            ],
          });
        }
      }
      if (batchDone) {
        flushRefresh();
      }
    },
    [flushRefresh, queryClient],
  );

  const pump = useCallback(() => {
    while (activeRef.current < CONCURRENCY && queueRef.current.length) {
      const next = queueRef.current.shift()!;
      activeRef.current += 1;
      patch(next.key, { status: 'uploading', progress: 0 });

      uploadWithProgress(
        next.file,
        (fraction) => patch(next.key, { progress: Math.max(0.02, fraction) }),
        (abort) => abortsRef.current.set(next.key, abort),
        next.albumId,
      )
        .then((result) => {
          const isDuplicate = result.duplicates > 0;
          const first = result.files[0];
          patch(next.key, {
            status: isDuplicate ? 'duplicate' : 'done',
            progress: 1,
            fileId: first?.id,
            thumbUrl: first && first.hasThumb ? `/api/files/${first.id}/thumb` : undefined,
          });
          if (isDuplicate) {
            toast(
              next.albumId
                ? `"${next.file.name}" already exists — added existing copy to album`
                : `"${next.file.name}" already exists — kept the existing copy`,
              'info',
            );
          }
          refreshLists(result.files, next.albumId, isDuplicate, queueRef.current.length === 0 && activeRef.current <= 1);
        })
        .catch((error: Error) => {
          patch(next.key, { status: 'error', error: error.message });
          if (error.message !== 'Upload cancelled') toast(error.message, 'error');
        })
        .finally(() => {
          abortsRef.current.delete(next.key);
          activeRef.current -= 1;
          pump();
        });
    }
  }, [patch, refreshLists, toast]);

  const addFiles = useCallback(
    (input: FileList | File[], albumId?: string) => {
      const files = Array.from(input).filter((f) => f.size > 0);
      if (!files.length) return;
      const targetAlbumId = typeof albumId === 'string' ? albumId : currentAlbumId;
      const entries: UploadEntry[] = files.map((file) => {
        const key = `up-${keyRef.current++}`;
        fileMapRef.current.set(key, { file, albumId: targetAlbumId });
        queueRef.current.push({ key, file, albumId: targetAlbumId });
        return { key, name: file.name, size: file.size, progress: 0, status: 'queued' as const, albumId: targetAlbumId };
      });
      setUploads((list) => [...list, ...entries]);
      // Defer so state is committed before the first progress update.
      window.setTimeout(pump, 0);
    },
    [currentAlbumId, pump],
  );

  const clearFinished = useCallback(() => {
    setUploads((list) => {
      for (const u of list) {
        if (u.status !== 'uploading' && u.status !== 'queued') fileMapRef.current.delete(u.key);
      }
      return list.filter((u) => u.status === 'uploading' || u.status === 'queued');
    });
  }, []);

  const retryFailed = useCallback(() => {
    const toRetry: string[] = [];
    setUploads((list) =>
      list.map((u) => {
        if (u.status === 'error' && fileMapRef.current.has(u.key)) {
          toRetry.push(u.key);
          return { ...u, status: 'queued', progress: 0, error: undefined };
        }
        return u;
      }),
    );
    for (const key of toRetry) {
      const item = fileMapRef.current.get(key);
      if (item) queueRef.current.push({ key, file: item.file, albumId: item.albumId });
    }
    if (toRetry.length) window.setTimeout(pump, 0);
  }, [pump]);

  const pickerRef = useRef<HTMLInputElement>(null);
  const openPicker = useCallback(
    (albumId?: string) => {
      pendingAlbumIdRef.current = typeof albumId === 'string' ? albumId : currentAlbumId;
      pickerRef.current?.click();
    },
    [currentAlbumId],
  );

  const value = useMemo<UploadContextValue>(
    () => ({
      uploads,
      addFiles,
      openPicker,
      clearFinished,
      isUploading: uploads.some((u) => u.status === 'queued' || u.status === 'uploading'),
    }),
    [uploads, addFiles, openPicker, clearFinished],
  );

  const { active, uploadingNow, failedCount, finishedCount, visibleUploads, hiddenQueuedCount } = useMemo(() => {
    let activeCount = 0;
    let uploadingCount = 0;
    let errCount = 0;
    let doneCount = 0;
    const priority: UploadEntry[] = [];
    const recentDone: UploadEntry[] = [];
    const queued: UploadEntry[] = [];

    for (const u of uploads) {
      if (u.status === 'uploading') {
        activeCount++;
        uploadingCount++;
        priority.push(u);
      } else if (u.status === 'queued') {
        activeCount++;
        queued.push(u);
      } else if (u.status === 'error') {
        errCount++;
        doneCount++;
        priority.push(u);
      } else {
        doneCount++;
        recentDone.push(u);
      }
    }

    // Cap rendered DOM rows to keep 300+ file batches completely smooth,
    // while always showing active uploads, errors, and the latest completed previews.
    const maxVisible = 30;
    const latestDone = recentDone.slice(-4);
    const shown: UploadEntry[] = [...priority, ...latestDone];
    for (const q of queued) {
      if (shown.length >= maxVisible) break;
      shown.push(q);
    }

    return {
      active: activeCount,
      uploadingNow: uploadingCount,
      failedCount: errCount,
      finishedCount: doneCount,
      visibleUploads: shown,
      hiddenQueuedCount: Math.max(0, queued.length - shown.filter((u) => u.status === 'queued').length),
    };
  }, [uploads]);

  return (
    <UploadContext.Provider value={value}>
      {children}
      <input
        ref={pickerRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const targetAlbumId = pendingAlbumIdRef.current;
          pendingAlbumIdRef.current = undefined;
          if (e.target.files?.length) addFiles(e.target.files, targetAlbumId);
          e.target.value = '';
        }}
      />

      {uploads.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[70] w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/95 shadow-2xl shadow-black/60 backdrop-blur animate-scale-in">
          <div className="flex items-center gap-2.5 border-b border-white/5 px-4 py-3">
            {active > 0 ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-indigo-400" />
            ) : (
              <UploadCloud className="size-4 shrink-0 text-zinc-400" />
            )}
            <div className="min-w-0 flex-1 text-sm font-medium text-zinc-100">
              {active > 0
                ? active > uploadingNow
                  ? `Uploading ${uploadingNow} (${active} remaining)…`
                  : `Uploading ${active} item${active === 1 ? '' : 's'}…`
                : `Uploads finished`}
            </div>
            <button
              type="button"
              className="btn-icon -mr-1.5 p-1.5"
              onClick={
                active > 0
                  ? () => {
                      queueRef.current.forEach((q) => {
                        abortsRef.current.get(q.key)?.();
                        patch(q.key, { status: 'error', error: 'Upload cancelled' });
                      });
                      queueRef.current = [];
                      uploads.forEach((u) => {
                        if (u.status === 'uploading') abortsRef.current.get(u.key)?.();
                      });
                    }
                  : clearFinished
              }
              title={active > 0 ? 'Cancel all' : 'Dismiss'}
              aria-label={active > 0 ? 'Cancel uploads' : 'Dismiss upload panel'}
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto px-4 py-2">
            {visibleUploads.map((u) => (
              <div key={u.key} className="flex items-center gap-2.5 py-1.5">
                {(u.status === 'done' || u.status === 'duplicate') && u.thumbUrl && (
                  <img
                    src={u.thumbUrl}
                    alt={u.name}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="h-8 w-8 shrink-0 rounded object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-xs text-zinc-200">{u.name}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-zinc-500">{formatBytes(u.size)}</span>
                  </div>
                  {(u.status === 'uploading' || u.status === 'queued') && (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-indigo-500 transition-[width] duration-200"
                        style={{ width: `${Math.round(u.progress * 100)}%` }}
                      />
                    </div>
                  )}
                  {u.status === 'error' && <div className="mt-0.5 truncate text-[11px] text-red-400">{u.error}</div>}
                  {u.status === 'duplicate' && (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-400">
                      <Copy className="size-3" /> {u.albumId ? 'Added to album (existing copy)' : 'Duplicate skipped'}
                    </div>
                  )}
                </div>
                {u.status === 'done' && <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />}
                {u.status === 'error' && <AlertCircle className="size-4 shrink-0 text-red-400" />}
                {u.status === 'duplicate' && <Copy className="size-4 shrink-0 text-amber-400" />}
                {u.status === 'queued' && (
                  <div className="size-4 shrink-0 rounded-full border border-zinc-600" title="Queued" />
                )}
                {u.status === 'uploading' && <Loader2 className="size-4 shrink-0 animate-spin text-indigo-400" />}
              </div>
            ))}
            {hiddenQueuedCount > 0 && (
              <div className="py-1.5 text-center text-[11px] text-zinc-500">
                + {hiddenQueuedCount} more queued…
              </div>
            )}
          </div>

          {active === 0 && finishedCount > 0 && (
            <div className="flex items-center justify-end gap-2 border-t border-white/5 px-4 py-2">
              {failedCount > 0 && (
                <button type="button" className="btn btn-secondary h-7 px-2.5 py-0 text-xs" onClick={retryFailed}>
                  Retry failed ({failedCount})
                </button>
              )}
              <button type="button" className="btn btn-ghost h-7 px-2 py-0 text-xs" onClick={clearFinished}>
                Clear list
              </button>
            </div>
          )}
        </div>
      )}
    </UploadContext.Provider>
  );
}
