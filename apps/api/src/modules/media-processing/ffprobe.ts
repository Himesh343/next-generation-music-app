import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const FFPROBE_BIN = process.env.FFPROBE_PATH ?? 'ffprobe';

export interface ProbeTags {
  title: string | null;
  artist: string | null;
  album: string | null;
  albumArtist: string | null;
  genre: string | null;
  date: string | null;
  year: number | null;
  track: number | null;
  trackTotal: number | null;
  disc: number | null;
  discTotal: number | null;
}

export interface ProbeVideo {
  width: number;
  height: number;
  codec: string;
}

export interface ProbeResult {
  durationMs: number;
  format: string | null;
  bitrate: number | null;
  audioCodec: string | null;
  video: ProbeVideo | null;
  tags: ProbeTags;
  hasAttachedPicture: boolean;
}

interface RawStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  duration?: string;
  disposition?: Record<string, number>;
  tags?: Record<string, string>;
}

interface RawProbe {
  streams?: RawStream[];
  format?: { format_name?: string; duration?: string; bit_rate?: string; tags?: Record<string, string> };
}

function lowerKeys(tags: Record<string, string> | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tags ?? {})) {
    if (typeof v === 'string' && v.trim() !== '' && !out.has(k.toLowerCase())) out.set(k.toLowerCase(), v.trim());
  }
  return out;
}

/** Parses "3/12" or "3" into [3, 12|null]. */
export function parseNumberPair(value: string | undefined | null): [number | null, number | null] {
  if (!value) return [null, null];
  const m = /^\s*(\d+)\s*(?:\/\s*(\d+))?/.exec(value);
  if (!m || m[1] === undefined) return [null, null];
  const a = Number.parseInt(m[1], 10);
  const b = m[2] !== undefined ? Number.parseInt(m[2], 10) : null;
  return [a > 0 ? a : null, b !== null && b > 0 ? b : null];
}

function toNum(v: string | undefined): number | null {
  if (v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Pure parser of `ffprobe -print_format json -show_format -show_streams` output. */
export function parseProbeOutput(json: unknown): ProbeResult {
  const raw = (json ?? {}) as RawProbe;
  const streams = raw.streams ?? [];
  const format = raw.format ?? {};
  const isPic = (s: RawStream): boolean => (s.disposition?.attached_pic ?? 0) === 1;

  const audio = streams.find((s) => s.codec_type === 'audio');
  const videoStream = streams.find((s) => s.codec_type === 'video' && !isPic(s));
  const hasAttachedPicture = streams.some((s) => s.codec_type === 'video' && isPic(s));

  // Merge tags: format tags take precedence, then audio stream tags (ogg/opus keep them on the stream).
  const tags = lowerKeys(format.tags);
  for (const [k, v] of lowerKeys(audio?.tags)) if (!tags.has(k)) tags.set(k, v);
  const get = (...keys: string[]): string | null => {
    for (const k of keys) {
      const v = tags.get(k);
      if (v) return v;
    }
    return null;
  };

  const [track, trackTotalInline] = parseNumberPair(get('track', 'tracknumber', 'trck'));
  const [disc, discTotalInline] = parseNumberPair(get('disc', 'discnumber', 'tpos'));
  const date = get('date', 'year', 'tdrc', 'tyer', 'originaldate');
  const yearMatch = date ? /(\d{4})/.exec(date) : null;
  const year = yearMatch?.[1] ? Number.parseInt(yearMatch[1], 10) : null;

  const durSec = toNum(format.duration) ?? toNum(audio?.duration) ?? toNum(videoStream?.duration) ?? 0;
  const bitrate = toNum(format.bit_rate);

  return {
    durationMs: Math.max(0, Math.round(durSec * 1000)),
    format: format.format_name ?? null,
    bitrate: bitrate !== null ? Math.round(bitrate) : null,
    audioCodec: audio?.codec_name ?? null,
    video:
      videoStream && videoStream.width && videoStream.height
        ? { width: videoStream.width, height: videoStream.height, codec: videoStream.codec_name ?? 'unknown' }
        : null,
    tags: {
      title: get('title'),
      artist: get('artist'),
      album: get('album'),
      albumArtist: get('album_artist', 'albumartist', 'album artist'),
      genre: get('genre'),
      date,
      year,
      track,
      trackTotal: trackTotalInline ?? parseNumberPair(get('tracktotal', 'totaltracks'))[0],
      disc,
      discTotal: discTotalInline ?? parseNumberPair(get('disctotal', 'totaldiscs'))[0],
    },
    hasAttachedPicture,
  };
}

export async function probe(filePath: string): Promise<ProbeResult> {
  const { stdout } = await execFileAsync(
    FFPROBE_BIN,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  return parseProbeOutput(JSON.parse(stdout) as unknown);
}
