export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = 'error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
};

const TOKEN_KEY = 'filezee_token';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = getAuthToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const init: RequestInit = { method, credentials: 'same-origin', headers, signal: opts.signal };

  if (opts.body !== undefined) {
    if (opts.body instanceof FormData) {
      init.body = opts.body;
    } else {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
  }

  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError('Cannot reach the server. Check your connection.', 0, 'network');
  }

  if (!res.ok) {
    let message = res.statusText || 'Request failed';
    let code = 'error';
    try {
      const data = await res.json();
      // Node backend: { error, code } ; Laravel: { message, errors }
      if (data?.error) message = data.error;
      else if (data?.message) message = data.message;
      if (data?.code) code = data.code;
      if (res.status === 401 && code === 'error') code = 'unauthorized';
      if (res.status === 422 && data?.errors) {
        const first = Object.values(data.errors as Record<string, string[]>)[0]?.[0];
        if (first) message = first;
      }
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(message, res.status, code);
  }

  const type = res.headers.get('content-type') ?? '';
  if (type.includes('application/json')) return (await res.json()) as T;
  return res as unknown as T;
}

export function qs(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    sp.set(key, value === true ? '1' : String(value));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1]);
    } catch {
      /* ignore */
    }
  }
  const plain = /filename="([^"]+)"/i.exec(header);
  return plain?.[1] ?? fallback;
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadResponse(res: Response, fallbackName: string) {
  const blob = await res.blob();
  saveBlob(blob, filenameFromDisposition(res.headers.get('content-disposition'), fallbackName));
}

/** POST a JSON body and save the returned file (used for zip downloads). */
export async function downloadPost(path: string, body: unknown, fallbackName: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getAuthToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let message = 'Download failed';
    try {
      const data = await res.json();
      message = data?.error ?? data?.message ?? message;
    } catch {
      /* ignore */
    }
    throw new ApiError(message, res.status);
  }
  await downloadResponse(res, fallbackName);
}
