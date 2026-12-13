import { AUDIO_FORMATS, MAX_AUDIO_BYTES, MAX_VIDEO_BYTES, VIDEO_FORMATS } from '@resonate/shared';
import { extname } from 'node:path';

export type UploadKind = 'AUDIO' | 'VIDEO';

export type ValidationResult =
  | { ok: true; kind: UploadKind; ext: string }
  | { ok: false; code: 'UNSUPPORTED_TYPE' | 'EXTENSION_MISMATCH' | 'FILE_TOO_LARGE'; message: string };

/** Validates MIME type, extension and size together. Both MIME and extension must agree. */
export function validateUpload(fileName: string, mimeType: string, sizeBytes: number): ValidationResult {
  const ext = extname(fileName).toLowerCase();
  const mime = mimeType.toLowerCase();
  const audio = (AUDIO_FORMATS as Record<string, readonly string[]>)[mime];
  const video = (VIDEO_FORMATS as Record<string, readonly string[]>)[mime];
  const allowed = audio ?? video;
  if (!allowed) return { ok: false, code: 'UNSUPPORTED_TYPE', message: `Unsupported file type: ${mimeType}` };
  if (!allowed.includes(ext)) {
    return { ok: false, code: 'EXTENSION_MISMATCH', message: `Extension ${ext || '(none)'} does not match ${mimeType}` };
  }
  const kind: UploadKind = audio ? 'AUDIO' : 'VIDEO';
  const max = kind === 'AUDIO' ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
  if (sizeBytes > max) return { ok: false, code: 'FILE_TOO_LARGE', message: `File exceeds the ${max} byte limit` };
  return { ok: true, kind, ext };
}

/** "01 - My Song.mp3" → "My Song". Used until the worker reads real tags. */
export function titleFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '');
  const cleaned = base.replace(/^\s*\d{1,3}\s*[-._)]\s*/, '').replace(/[_]+/g, ' ').trim();
  return (cleaned || base).slice(0, 255);
}
