import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { FFMPEG_BIN, hls, listFiles, selectRenditions, transcodeAudio, videoThumbnail } from './ffmpeg';
import { probe } from './ffprobe';
import { sortNameFor } from './media-processor.service';

const execFileAsync = promisify(execFile);

describe('selectRenditions', () => {
  it('limits ladder to source height', () => {
    expect(selectRenditions(1080).map((r) => r.name)).toEqual(['1080p', '720p', '480p']);
    expect(selectRenditions(720).map((r) => r.name)).toEqual(['720p', '480p']);
  });
  it('always returns at least one rendition', () => {
    const r = selectRenditions(240);
    expect(r).toHaveLength(1);
    expect(r[0]?.height).toBe(240);
  });
});

describe('sortNameFor', () => {
  it('strips leading "The "', () => {
    expect(sortNameFor('The Beatles')).toBe('Beatles');
    expect(sortNameFor('Theory')).toBe('Theory');
  });
});

describe('ffmpeg (integration)', () => {
  let dir: string;
  let video: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ffmpeg-spec-'));
    video = join(dir, 'in.mp4');
    await execFileAsync(FFMPEG_BIN, [
      '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=25',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-shortest',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video,
    ]);
  }, 30000);
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('produces an HLS master + rendition playlist', async () => {
    const out = join(dir, 'hls');
    const names = await hls(video, out, selectRenditions(240), true, 320 / 240);
    expect(names).toEqual(['240p']);
    const master = await readFile(join(out, 'master.m3u8'), 'utf8');
    expect(master).toContain('#EXTM3U');
    expect(master).toContain('240p/index.m3u8');
    const files = await listFiles(out);
    expect(files).toContain('240p/index.m3u8');
    expect(files.some((f) => f.endsWith('.ts'))).toBe(true);
  }, 60000);

  it('creates a thumbnail and an AAC transcode', async () => {
    const jpg = join(dir, 't.jpg');
    await videoThumbnail(video, jpg, 1);
    expect((await stat(jpg)).size).toBeGreaterThan(0);
    const m4a = join(dir, 'a.m4a');
    await transcodeAudio(video, m4a);
    expect((await probe(m4a)).audioCodec).toBe('aac');
  }, 60000);
});
