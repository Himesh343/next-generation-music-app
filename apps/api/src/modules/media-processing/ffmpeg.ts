import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';

export const FFMPEG_BIN = process.env.FFMPEG_PATH ?? 'ffmpeg';

/** Runs ffmpeg with an argv array (never a shell string). Rejects with stderr tail on failure. */
export function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4000);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.trim()}`));
    });
  });
}

export async function extractArtwork(input: string, outJpg: string): Promise<void> {
  await runFfmpeg([
    '-i', input, '-an', '-map', '0:v:0', '-frames:v', '1',
    '-vf', "scale='min(600,iw)':'min(600,ih)':force_original_aspect_ratio=decrease",
    '-q:v', '3', outJpg,
  ]);
}

export async function transcodeAudio(input: string, outM4a: string): Promise<void> {
  await runFfmpeg(['-i', input, '-map', '0:a:0', '-vn', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', outM4a]);
}

export async function videoThumbnail(input: string, outJpg: string, atSeconds: number): Promise<void> {
  await runFfmpeg([
    '-ss', String(Math.max(0, atSeconds)), '-i', input, '-frames:v', '1',
    '-vf', "scale='min(1280,iw)':-2", '-q:v', '3', outJpg,
  ]);
}

export interface Rendition {
  name: string;
  height: number;
  videoBitrateK: number;
  audioBitrateK: number;
}

export const HLS_LADDER: Rendition[] = [
  { name: '1080p', height: 1080, videoBitrateK: 5000, audioBitrateK: 192 },
  { name: '720p', height: 720, videoBitrateK: 2800, audioBitrateK: 128 },
  { name: '480p', height: 480, videoBitrateK: 1200, audioBitrateK: 96 },
];

/** Ladder entries <= source height; always at least one (lowest rung, capped to source height). */
export function selectRenditions(sourceHeight: number, ladder: Rendition[] = HLS_LADDER): Rendition[] {
  const fit = ladder.filter((r) => r.height <= sourceHeight);
  if (fit.length > 0) return fit;
  const lowest = ladder[ladder.length - 1] ?? HLS_LADDER[2]!;
  const h = Math.max(2, Math.floor(sourceHeight / 2) * 2);
  return [{ ...lowest, name: `${h}p`, height: h }];
}

/**
 * Produces `outDir/master.m3u8` plus `outDir/{name}/index.m3u8` + 6s `.ts` segments per rendition.
 * Returns the rendition names.
 */
export async function hls(
  input: string,
  outDir: string,
  renditions: Rendition[],
  hasAudio = true,
  aspect = 16 / 9,
): Promise<string[]> {
  if (renditions.length === 0) throw new Error('hls: no renditions');
  await fs.mkdir(outDir, { recursive: true });
  const master: string[] = ['#EXTM3U', '#EXT-X-VERSION:3'];
  for (const r of renditions) {
    const dir = join(outDir, r.name);
    await fs.mkdir(dir, { recursive: true });
    const args = [
      '-i', input,
      '-map', '0:v:0',
      ...(hasAudio ? ['-map', '0:a:0?'] : []),
      '-vf', `scale=-2:${r.height}`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
      '-b:v', `${r.videoBitrateK}k`, '-maxrate', `${Math.round(r.videoBitrateK * 1.07)}k`,
      '-bufsize', `${r.videoBitrateK * 2}k`,
      '-force_key_frames', 'expr:gte(t,n_forced*6)', '-sc_threshold', '0',
      ...(hasAudio ? ['-c:a', 'aac', '-b:a', `${r.audioBitrateK}k`, '-ac', '2'] : ['-an']),
      '-f', 'hls', '-hls_time', '6', '-hls_playlist_type', 'vod',
      '-hls_segment_filename', join(dir, 'seg_%04d.ts'),
      join(dir, 'index.m3u8'),
    ];
    await runFfmpeg(args);
    const bandwidth = (r.videoBitrateK + (hasAudio ? r.audioBitrateK : 0)) * 1000;
    const width = Math.round((r.height * aspect) / 2) * 2;
    master.push(`#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${width}x${r.height},NAME="${r.name}"`);
    master.push(`${r.name}/index.m3u8`);
  }
  await fs.writeFile(join(outDir, 'master.m3u8'), master.join('\n') + '\n');
  return renditions.map((r) => r.name);
}

/** Recursively lists files under dir (relative paths with forward slashes). */
export async function listFiles(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await listFiles(join(dir, e.name), rel)));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}
