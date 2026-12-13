import { describe, expect, it, vi } from 'vitest';
import { MAX_AUDIO_BYTES } from '@resonate/shared';
import { ApiError } from './api';
import { UploadQueue, validateFile, type PutFn, type UploadApi, type UploadTicket } from './upload';

describe('validateFile', () => {
  it('accepts a valid mp3', () => {
    expect(validateFile({ name: 'song.mp3', type: 'audio/mpeg', size: 1000 })).toEqual({ ok: true, kind: 'AUDIO', mimeType: 'audio/mpeg' });
  });
  it('accepts video and infers missing MIME from extension', () => {
    expect(validateFile({ name: 'clip.MKV', type: '', size: 10 })).toMatchObject({ ok: true, kind: 'VIDEO', mimeType: 'video/x-matroska' });
  });
  it('rejects unsupported types', () => {
    expect(validateFile({ name: 'doc.pdf', type: 'application/pdf', size: 10 })).toMatchObject({ ok: false });
  });
  it('rejects extension mismatch', () => {
    const r = validateFile({ name: 'song.wav', type: 'audio/mpeg', size: 10 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/does not match/);
  });
  it('rejects empty and oversized files', () => {
    expect(validateFile({ name: 'a.mp3', type: 'audio/mpeg', size: 0 }).ok).toBe(false);
    const r = validateFile({ name: 'a.flac', type: 'audio/flac', size: MAX_AUDIO_BYTES + 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/too large/);
  });
});

function ticket(id: string): UploadTicket {
  return { uploadId: id, kind: 'AUDIO', method: 'PUT', uploadUrl: `https://s3/${id}`, headers: {}, expiresAt: '' };
}

function makeApi(over: Partial<UploadApi> = {}): UploadApi {
  let n = 0;
  return {
    initiate: vi.fn(async () => ticket(`u${++n}`)),
    complete: vi.fn(async (id: string) => ({ id, status: 'COMPLETED' as const })),
    retry: vi.fn(async (id: string) => ticket(id)),
    abort: vi.fn(async () => undefined),
    list: vi.fn(async () => []),
    ...over,
  };
}

const file = (name = 'a.mp3') => new File(['abc'], name, { type: 'audio/mpeg' });
const flush = () => new Promise((r) => setTimeout(r, 0));
let idc = 0;
const newId = () => `id${++idc}`;

describe('UploadQueue', () => {
  it('walks queued → hashing → uploading → finalizing → processing → done', async () => {
    const api = makeApi();
    const put: PutFn = async (_t, _f, onProgress) => {
      onProgress(0.5);
      onProgress(1);
    };
    const q = new UploadQueue({ api, put, hash: async () => 'h', newId });
    const seen: string[] = [];
    q.subscribe(() => {
      const s = q.getItems()[0]!.state;
      const label = s.status === 'uploading' ? `uploading:${s.progress}` : s.status;
      if (seen[seen.length - 1] !== label) seen.push(label);
    });
    const batchId = q.addFiles([file()]);
    await flush();
    expect(seen).toEqual(['queued', 'hashing', 'uploading:0', 'uploading:50', 'uploading:100', 'finalizing', 'processing']);
    expect(api.initiate).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'a.mp3', sha256: 'h', batchId }));

    q.applySessions([{ id: 'u1', status: 'COMPLETED' }]);
    expect(q.getItems()[0]!.state.status).toBe('done');
  });

  it('marks invalid files failed without calling the API', async () => {
    const api = makeApi();
    const q = new UploadQueue({ api, put: async () => undefined, hash: async () => undefined, newId });
    q.addFiles([new File(['x'], 'x.txt', { type: 'text/plain' })]);
    await flush();
    expect(q.getItems()[0]!.state).toMatchObject({ status: 'failed', retryable: false });
    expect(api.initiate).not.toHaveBeenCalled();
  });

  it('maps 409 DUPLICATE to duplicate', async () => {
    const api = makeApi({ initiate: vi.fn(async () => Promise.reject(new ApiError(409, 'DUPLICATE', 'Already uploaded', { songId: 's' }))) });
    const q = new UploadQueue({ api, put: async () => undefined, hash: async () => 'h', newId });
    q.addFiles([file()]);
    await flush();
    expect(q.getItems()[0]!.state.status).toBe('duplicate');
    expect(q.summary().duplicates).toBe(1);
  });

  it('shows the API error message and does not allow retry for FILE_TOO_LARGE', async () => {
    const api = makeApi({ initiate: vi.fn(async () => Promise.reject(new ApiError(413, 'FILE_TOO_LARGE', 'Quota says no'))) });
    const q = new UploadQueue({ api, put: async () => undefined, hash: async () => 'h', newId });
    q.addFiles([file()]);
    await flush();
    expect(q.getItems()[0]!.state).toEqual({ status: 'failed', error: 'Quota says no', retryable: false });
  });

  it('retries a failed PUT via /retry then re-PUTs', async () => {
    const api = makeApi();
    let calls = 0;
    const put: PutFn = async () => {
      if (++calls === 1) throw new Error('Network error while uploading to storage.');
    };
    const q = new UploadQueue({ api, put, hash: async () => 'h', newId });
    q.addFiles([file()]);
    await flush();
    const item = q.getItems()[0]!;
    expect(item.state).toMatchObject({ status: 'failed', retryable: true });
    q.retry(item.id);
    await flush();
    expect(api.retry).toHaveBeenCalledWith('u1');
    expect(api.initiate).toHaveBeenCalledTimes(1);
    expect(calls).toBe(2);
    expect(q.getItems()[0]!.state.status).toBe('processing');
  });

  it('cancel aborts the in-flight PUT and the session', async () => {
    const api = makeApi();
    const put: PutFn = (_t, _f, _p, signal) =>
      new Promise((_res, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
    const q = new UploadQueue({ api, put, hash: async () => 'h', newId });
    q.addFiles([file()]);
    await flush();
    const item = q.getItems()[0]!;
    expect(item.state.status).toBe('uploading');
    await q.cancel(item.id);
    await flush();
    expect(q.getItems()[0]!.state.status).toBe('cancelled');
    expect(api.abort).toHaveBeenCalledWith('u1');
  });

  it('runs at most 3 uploads concurrently', async () => {
    const api = makeApi();
    let inFlight = 0;
    let max = 0;
    const put: PutFn = async () => {
      inFlight++;
      max = Math.max(max, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
    };
    const q = new UploadQueue({ api, put, hash: async () => 'h', newId });
    q.addFiles(Array.from({ length: 7 }, (_, i) => file(`f${i}.mp3`)));
    await new Promise((r) => setTimeout(r, 60));
    expect(max).toBe(3);
    expect(q.summary().processing).toBe(7);
  });
});
