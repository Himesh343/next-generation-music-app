import { AUDIO_FORMATS, MAX_AUDIO_BYTES, MAX_VIDEO_BYTES, VIDEO_FORMATS } from '@resonate/shared';
import { ApiError, apiRequest } from './api';

/* ---------------------------------------------------------------- validation */

export type MediaKind = 'AUDIO' | 'VIDEO';

const AUDIO_MAP: Record<string, readonly string[]> = AUDIO_FORMATS;
const VIDEO_MAP: Record<string, readonly string[]> = VIDEO_FORMATS;

export const ACCEPT_ATTR = [
  ...Object.keys(AUDIO_MAP),
  ...Object.keys(VIDEO_MAP),
  ...new Set([...Object.values(AUDIO_MAP), ...Object.values(VIDEO_MAP)].flat()),
].join(',');

export function fileExtension(name: string): string {
  const i = name.lastIndexOf('.');
  return i <= 0 ? '' : name.slice(i).toLowerCase();
}

/** Browsers sometimes leave `type` empty (e.g. .flac, .mkv); infer from the extension then. */
export function inferMimeType(name: string, type: string): string {
  if (type) return type;
  const ext = fileExtension(name);
  for (const [mime, exts] of [...Object.entries(AUDIO_MAP), ...Object.entries(VIDEO_MAP)]) {
    if (exts.includes(ext)) return mime;
  }
  return '';
}

export type ValidationResult = { ok: true; kind: MediaKind; mimeType: string } | { ok: false; error: string };

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v.toFixed(v >= 10 ? 0 : 1)} ${units[u]}`;
}

export function validateFile(file: { name: string; type: string; size: number }): ValidationResult {
  const ext = fileExtension(file.name);
  const mimeType = inferMimeType(file.name, file.type);
  const audioExts = AUDIO_MAP[mimeType];
  const videoExts = VIDEO_MAP[mimeType];
  const exts = audioExts ?? videoExts;
  if (!exts) {
    return { ok: false, error: `Unsupported file type${mimeType ? ` (${mimeType})` : ''}. Use MP3, FLAC, WAV, AAC, M4A, OGG, Opus, MP4, MOV, WebM or MKV.` };
  }
  if (!exts.includes(ext)) {
    return { ok: false, error: `File extension "${ext || '(none)'}" does not match its type ${mimeType}.` };
  }
  const kind: MediaKind = audioExts ? 'AUDIO' : 'VIDEO';
  if (file.size <= 0) return { ok: false, error: 'File is empty.' };
  const max = kind === 'AUDIO' ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
  if (file.size > max) {
    return { ok: false, error: `File is too large (${formatBytes(file.size)}). ${kind === 'AUDIO' ? 'Audio' : 'Video'} limit is ${formatBytes(max)}.` };
  }
  return { ok: true, kind, mimeType };
}

/* ------------------------------------------------------------------- hashing */

/**
 * Files above this size are not hashed: crypto.subtle.digest needs the whole
 * file in memory, which is too costly for large videos. The server dedupes
 * those after upload instead.
 */
export const HASH_LIMIT_BYTES = 256 * 1024 * 1024;

export async function sha256File(file: Blob): Promise<string | undefined> {
  if (file.size > HASH_LIMIT_BYTES) return undefined;
  if (typeof crypto === 'undefined' || !crypto.subtle) return undefined;
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/* ----------------------------------------------------------------------- API */

export interface UploadTicket {
  uploadId: string;
  kind: MediaKind;
  method: 'PUT';
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: string;
}

export type UploadSessionStatus = 'INITIATED' | 'UPLOADING' | 'COMPLETED' | 'FAILED' | 'DUPLICATE' | 'ABORTED';

export interface UploadSessionDto {
  id: string;
  status: UploadSessionStatus;
  songId?: string | null;
  videoId?: string | null;
  error?: string | null;
  processingStatus?: string | null;
}

export interface UploadApi {
  initiate(input: { fileName: string; mimeType: string; sizeBytes: number; sha256?: string; batchId?: string }): Promise<UploadTicket>;
  complete(id: string): Promise<UploadSessionDto>;
  retry(id: string): Promise<UploadTicket>;
  abort(id: string): Promise<void>;
  list(batchId: string): Promise<UploadSessionDto[]>;
}

export const uploadApi: UploadApi = {
  initiate: (input) => apiRequest<UploadTicket>('/uploads', { method: 'POST', body: input }),
  complete: (id) => apiRequest<UploadSessionDto>(`/uploads/${encodeURIComponent(id)}/complete`, { method: 'POST' }),
  retry: (id) => apiRequest<UploadTicket>(`/uploads/${encodeURIComponent(id)}/retry`, { method: 'POST' }),
  abort: async (id) => {
    await apiRequest<unknown>(`/uploads/${encodeURIComponent(id)}/abort`, { method: 'POST' });
  },
  list: async (batchId) => {
    const r = await apiRequest<UploadSessionDto[] | { items: UploadSessionDto[] }>(`/uploads?batchId=${encodeURIComponent(batchId)}`);
    return Array.isArray(r) ? r : r.items;
  },
};

export class AbortedError extends Error {
  constructor() {
    super('Upload cancelled');
    this.name = 'AbortedError';
  }
}

export type PutFn = (
  ticket: UploadTicket,
  file: Blob,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
) => Promise<void>;

/** PUT the raw file straight to object storage; XHR gives upload progress events. */
export const xhrPut: PutFn = (ticket, file, onProgress, signal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new AbortedError());
    const xhr = new XMLHttpRequest();
    xhr.open(ticket.method ?? 'PUT', ticket.uploadUrl);
    for (const [k, v] of Object.entries(ticket.headers ?? {})) {
      // Browsers refuse to set some headers (e.g. Content-Length); skip them.
      if (k.toLowerCase() === 'content-length' || k.toLowerCase() === 'host') continue;
      xhr.setRequestHeader(k, v);
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Storage rejected the upload (HTTP ${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error('Network error while uploading to storage.'));
    xhr.onabort = () => reject(new AbortedError());
    signal.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(file);
  });

/* --------------------------------------------------------------------- queue */

export type ItemState =
  | { status: 'queued' }
  | { status: 'hashing' }
  | { status: 'uploading'; progress: number }
  | { status: 'finalizing' }
  | { status: 'processing' }
  | { status: 'done' }
  | { status: 'duplicate'; message: string }
  | { status: 'failed'; error: string; retryable: boolean }
  | { status: 'cancelled' };

export interface UploadItem {
  id: string;
  batchId: string;
  file: File;
  name: string;
  size: number;
  mimeType: string;
  kind?: MediaKind;
  uploadId?: string;
  state: ItemState;
}

export interface QueueDeps {
  api?: UploadApi;
  put?: PutFn;
  hash?: (file: Blob) => Promise<string | undefined>;
  concurrency?: number;
  newId?: () => string;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message || `${err.code} (${err.status})`;
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}

const TERMINAL = new Set<ItemState['status']>(['done', 'duplicate', 'failed', 'cancelled']);

export function isActive(s: ItemState): boolean {
  return !TERMINAL.has(s.status) && s.status !== 'processing';
}

export class UploadQueue {
  private items: UploadItem[] = [];
  private listeners = new Set<() => void>();
  private controllers = new Map<string, AbortController>();
  private tickets = new Map<string, UploadTicket>();
  private running = 0;
  private readonly api: UploadApi;
  private readonly put: PutFn;
  private readonly hash: (file: Blob) => Promise<string | undefined>;
  private readonly concurrency: number;
  private readonly newId: () => string;

  constructor(deps: QueueDeps = {}) {
    this.api = deps.api ?? uploadApi;
    this.put = deps.put ?? xhrPut;
    this.hash = deps.hash ?? sha256File;
    this.concurrency = deps.concurrency ?? 3;
    this.newId = deps.newId ?? (() => crypto.randomUUID());
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getItems(): UploadItem[] {
    return this.items;
  }

  /** Adds one drop of files as a new batch. Invalid files fail immediately with a reason. */
  addFiles(files: File[]): string {
    const batchId = this.newId();
    const added: UploadItem[] = files.map((file) => {
      const v = validateFile(file);
      return {
        id: this.newId(),
        batchId,
        file,
        name: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
        size: file.size,
        mimeType: v.ok ? v.mimeType : file.type,
        kind: v.ok ? v.kind : undefined,
        state: v.ok ? { status: 'queued' } : { status: 'failed', error: v.error, retryable: false },
      };
    });
    this.items = [...this.items, ...added];
    this.emit();
    this.pump();
    return batchId;
  }

  retry(id: string): void {
    const item = this.find(id);
    if (!item || (item.state.status !== 'failed' && item.state.status !== 'cancelled')) return;
    if (item.state.status === 'failed' && !item.state.retryable) return;
    // An aborted session cannot be resumed; start a fresh one.
    const uploadId = item.state.status === 'cancelled' ? undefined : item.uploadId;
    this.set(id, { uploadId, state: { status: 'queued' } });
    this.pump();
  }

  async cancel(id: string): Promise<void> {
    const item = this.find(id);
    if (!item || TERMINAL.has(item.state.status) || item.state.status === 'processing') return;
    this.controllers.get(id)?.abort();
    this.set(id, { state: { status: 'cancelled' } });
    if (item.uploadId) {
      try {
        await this.api.abort(item.uploadId);
      } catch {
        /* best effort */
      }
    }
  }

  retryAllFailed(): void {
    for (const i of this.items) if (i.state.status === 'failed' && i.state.retryable) this.retry(i.id);
  }

  clearFinished(): void {
    this.items = this.items.filter((i) => !TERMINAL.has(i.state.status) || i.state.status === 'failed');
    this.emit();
  }

  batchesProcessing(): string[] {
    return [...new Set(this.items.filter((i) => i.state.status === 'processing').map((i) => i.batchId))];
  }

  /** Apply server-side session statuses from GET /uploads?batchId=. */
  applySessions(sessions: UploadSessionDto[]): void {
    let changed = false;
    for (const s of sessions) {
      const item = this.items.find((i) => i.uploadId === s.id);
      if (!item || item.state.status !== 'processing') continue;
      const proc = s.processingStatus?.toUpperCase();
      if (s.status === 'FAILED' || proc === 'FAILED') {
        item.state = { status: 'failed', error: s.error || 'Processing failed on the server.', retryable: true };
      } else if (s.status === 'DUPLICATE') {
        item.state = { status: 'duplicate', message: 'Already in your library — skipped.' };
      } else if (s.status === 'ABORTED') {
        item.state = { status: 'cancelled' };
      } else if (s.status === 'COMPLETED' && (!proc || proc === 'READY')) {
        item.state = { status: 'done' };
      } else continue;
      changed = true;
    }
    if (changed) {
      this.items = [...this.items];
      this.emit();
    }
  }

  summary() {
    const total = this.items.length;
    const count = (s: ItemState['status']) => this.items.filter((i) => i.state.status === s).length;
    return {
      total,
      done: count('done'),
      processing: count('processing'),
      duplicates: count('duplicate'),
      failed: count('failed'),
      cancelled: count('cancelled'),
      active: this.items.filter((i) => isActive(i.state)).length,
    };
  }

  /* ------------------------------------------------------------- internals */

  private find(id: string) {
    return this.items.find((i) => i.id === id);
  }

  private set(id: string, patch: Partial<UploadItem>) {
    this.items = this.items.map((i) => (i.id === id ? { ...i, ...patch } : i));
    this.emit();
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  private pump() {
    while (this.running < this.concurrency) {
      const next = this.items.find((i) => i.state.status === 'queued');
      if (!next) return;
      this.running++;
      // Mark synchronously so the same item isn't picked twice.
      this.set(next.id, { state: { status: 'hashing' } });
      void this.process(next.id).finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  private cancelled(id: string) {
    return this.find(id)?.state.status === 'cancelled';
  }

  private async process(id: string): Promise<void> {
    const ctrl = new AbortController();
    this.controllers.set(id, ctrl);
    try {
      let item = this.find(id)!;
      let ticket: UploadTicket;
      if (item.uploadId) {
        // A previous attempt got a session: ask for a fresh ticket instead of creating a new one.
        ticket = await this.api.retry(item.uploadId);
      } else {
        const sha256 = await this.hash(item.file);
        if (this.cancelled(id)) return;
        ticket = await this.api.initiate({
          fileName: item.file.name,
          mimeType: item.mimeType,
          sizeBytes: item.size,
          sha256,
          batchId: item.batchId,
        });
      }
      if (this.cancelled(id)) {
        await this.api.abort(ticket.uploadId).catch(() => undefined);
        return;
      }
      this.tickets.set(id, ticket);
      this.set(id, { uploadId: ticket.uploadId, kind: ticket.kind, state: { status: 'uploading', progress: 0 } });
      item = this.find(id)!;

      let lastPct = -1;
      await this.put(
        ticket,
        item.file,
        (f) => {
          const pct = Math.min(100, Math.round(f * 100));
          if (pct !== lastPct && !this.cancelled(id)) {
            lastPct = pct;
            this.set(id, { state: { status: 'uploading', progress: pct } });
          }
        },
        ctrl.signal,
      );
      if (this.cancelled(id)) return;

      this.set(id, { state: { status: 'finalizing' } });
      const res = await this.api.complete(ticket.uploadId);
      if (this.cancelled(id)) return;
      if (res.status === 'DUPLICATE') this.set(id, { state: { status: 'duplicate', message: 'Already in your library — skipped.' } });
      else if (res.status === 'FAILED') this.set(id, { state: { status: 'failed', error: res.error || 'The server could not finalize this upload.', retryable: true } });
      else this.set(id, { state: { status: 'processing' } });
    } catch (err) {
      if (err instanceof AbortedError || this.cancelled(id)) return;
      if (err instanceof ApiError && err.code === 'DUPLICATE') {
        this.set(id, { state: { status: 'duplicate', message: err.message || 'Already in your library — skipped.' } });
        return;
      }
      const retryable = !(
        err instanceof ApiError &&
        ['UNSUPPORTED_TYPE', 'EXTENSION_MISMATCH', 'FILE_TOO_LARGE'].includes(err.code)
      );
      this.set(id, { state: { status: 'failed', error: errorMessage(err), retryable } });
    } finally {
      this.controllers.delete(id);
    }
  }
}

export function statusLabel(s: ItemState): string {
  switch (s.status) {
    case 'queued':
      return 'Waiting…';
    case 'hashing':
      return 'Checking file…';
    case 'uploading':
      return `Uploading ${s.progress}%`;
    case 'finalizing':
      return 'Finalizing…';
    case 'processing':
      return 'Processing on server…';
    case 'done':
      return 'Uploaded';
    case 'duplicate':
      return s.message;
    case 'failed':
      return `Failed: ${s.error}`;
    case 'cancelled':
      return 'Cancelled';
  }
}
