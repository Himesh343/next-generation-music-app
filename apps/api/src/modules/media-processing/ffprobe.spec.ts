import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { FFMPEG_BIN } from './ffmpeg';
import { parseNumberPair, parseProbeOutput, probe } from './ffprobe';

const execFileAsync = promisify(execFile);

describe('parseProbeOutput', () => {
  it('normalizes case-insensitive tags and track/disc pairs', () => {
    const r = parseProbeOutput({
      streams: [
        { codec_type: 'audio', codec_name: 'flac' },
        { codec_type: 'video', codec_name: 'mjpeg', width: 500, height: 500, disposition: { attached_pic: 1 } },
      ],
      format: {
        format_name: 'flac',
        duration: '183.456',
        bit_rate: '900000',
        tags: { TITLE: 'Song', ARTIST: 'The Band', ALBUM: 'LP', album_artist: 'Various', GENRE: 'Rock', DATE: '1999-05-01', TRACK: '3/12', DISC: '1/2' },
      },
    });
    expect(r.durationMs).toBe(183456);
    expect(r.audioCodec).toBe('flac');
    expect(r.video).toBeNull();
    expect(r.hasAttachedPicture).toBe(true);
    expect(r.bitrate).toBe(900000);
    expect(r.tags).toMatchObject({
      title: 'Song', artist: 'The Band', album: 'LP', albumArtist: 'Various', genre: 'Rock',
      year: 1999, track: 3, trackTotal: 12, disc: 1, discTotal: 2,
    });
  });

  it('falls back to stream tags and reports real video streams', () => {
    const r = parseProbeOutput({
      streams: [
        { codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080 },
        { codec_type: 'audio', codec_name: 'opus', duration: '10.5', tags: { Title: 'X', tracknumber: '7' } },
      ],
      format: { format_name: 'matroska,webm' },
    });
    expect(r.video).toEqual({ width: 1920, height: 1080, codec: 'h264' });
    expect(r.durationMs).toBe(10500);
    expect(r.tags.title).toBe('X');
    expect(r.tags.track).toBe(7);
    expect(r.tags.trackTotal).toBeNull();
    expect(r.hasAttachedPicture).toBe(false);
  });

  it('handles empty input', () => {
    const r = parseProbeOutput({});
    expect(r.durationMs).toBe(0);
    expect(r.audioCodec).toBeNull();
    expect(r.tags.title).toBeNull();
  });

  it('parses number pairs', () => {
    expect(parseNumberPair('3/12')).toEqual([3, 12]);
    expect(parseNumberPair('05')).toEqual([5, null]);
    expect(parseNumberPair('abc')).toEqual([null, null]);
    expect(parseNumberPair(undefined)).toEqual([null, null]);
  });
});

describe('probe (integration, requires ffmpeg)', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'probe-spec-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('reads duration and ID3 tags from a generated mp3', async () => {
    const out = join(dir, 'out.mp3');
    await execFileAsync(FFMPEG_BIN, [
      '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-metadata', 'title=T', '-metadata', 'artist=A', '-metadata', 'album=Al', '-metadata', 'genre=G',
      '-metadata', 'date=2020', '-metadata', 'track=3/10', out,
    ]);
    const r = await probe(out);
    expect(r.audioCodec).toBe('mp3');
    expect(r.format).toBe('mp3');
    expect(r.video).toBeNull();
    expect(r.durationMs).toBeGreaterThan(1900);
    expect(r.durationMs).toBeLessThan(2200);
    expect(r.tags).toMatchObject({ title: 'T', artist: 'A', album: 'Al', genre: 'G', year: 2020, track: 3, trackTotal: 10 });
  }, 30000);
});
