import { titleFromFileName, validateUpload } from './upload-validation';

describe('validateUpload', () => {
  it('accepts matching audio and video', () => {
    expect(validateUpload('a.MP3', 'audio/mpeg', 1000)).toEqual({ ok: true, kind: 'AUDIO', ext: '.mp3' });
    expect(validateUpload('clip.mp4', 'video/mp4', 1000)).toMatchObject({ ok: true, kind: 'VIDEO' });
  });
  it('rejects unknown MIME types', () => {
    expect(validateUpload('x.exe', 'application/octet-stream', 10)).toMatchObject({ ok: false, code: 'UNSUPPORTED_TYPE' });
  });
  it('rejects extension / MIME mismatch', () => {
    expect(validateUpload('evil.php', 'audio/mpeg', 10)).toMatchObject({ ok: false, code: 'EXTENSION_MISMATCH' });
  });
  it('enforces size limits per kind', () => {
    expect(validateUpload('a.mp3', 'audio/mpeg', 600 * 1024 * 1024)).toMatchObject({ ok: false, code: 'FILE_TOO_LARGE' });
  });
});

describe('titleFromFileName', () => {
  it('strips track numbers and extensions', () => {
    expect(titleFromFileName('01 - My Song.mp3')).toBe('My Song');
    expect(titleFromFileName('my_cool_track.flac')).toBe('my cool track');
  });
});
