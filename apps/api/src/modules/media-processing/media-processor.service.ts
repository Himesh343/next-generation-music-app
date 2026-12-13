import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { MediaFileRole, type Prisma } from '@prisma/client';
import { uuidv7 } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.provider';
import { extractArtwork, hls, listFiles, selectRenditions, transcodeAudio, videoThumbnail } from './ffmpeg';
import { probe, type ProbeResult } from './ffprobe';
import type { ProcessMediaJob } from './media-jobs';

export class DuplicateMediaError extends Error {
  constructor() {
    super('DUPLICATE');
  }
}

const STREAMABLE_AUDIO_CODECS = new Set(['mp3', 'aac']);

export function sortNameFor(name: string): string {
  return name.replace(/^the\s+/i, '').trim() || name;
}

export function truncate(message: string, max = 1000): string {
  return message.length > max ? message.slice(0, max) : message;
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

interface Ctx {
  job: ProcessMediaJob;
  workDir: string;
  /** Bytes of every stored object belonging to this media (original + derivatives). */
  totalBytes: bigint;
}

@Injectable()
export class MediaProcessorService {
  private readonly logger = new Logger(MediaProcessorService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  /**
   * Processes one uploaded media item. Throws on failure so BullMQ retries; the row is left FAILED
   * (a retry flips it back to PROCESSING). Duplicates are terminal and do not throw.
   */
  async process(job: ProcessMediaJob): Promise<void> {
    const workDir = await fs.mkdtemp(join(tmpdir(), 'media-'));
    try {
      await this.setStatus(job, { status: 'PROCESSING', processingError: null });
      const ctx: Ctx = { job, workDir, totalBytes: 0n };
      if (job.kind === 'AUDIO') await this.processAudio(ctx);
      else await this.processVideo(ctx);
      await this.prisma.$transaction([
        this.prisma.storageUsage.upsert({
          where: { userId: job.userId },
          create: {
            userId: job.userId,
            usedBytes: ctx.totalBytes,
            audioCount: job.kind === 'AUDIO' ? 1 : 0,
            videoCount: job.kind === 'VIDEO' ? 1 : 0,
          },
          update: {
            usedBytes: { increment: ctx.totalBytes },
            ...(job.kind === 'AUDIO' ? { audioCount: { increment: 1 } } : { videoCount: { increment: 1 } }),
          },
        }),
        this.prisma.uploadSession.update({
          where: { id: job.uploadSessionId },
          data: {
            status: 'COMPLETED',
            completedAt: new Date(),
            errorMessage: null,
            ...(job.kind === 'AUDIO' ? { resultSongId: job.mediaId } : { resultVideoId: job.mediaId }),
          },
        }),
      ]);
      await this.setStatus(job, { status: 'READY', processingError: null });
    } catch (err) {
      if (err instanceof DuplicateMediaError) {
        await this.setStatus(job, { status: 'FAILED', processingError: 'DUPLICATE' });
        await this.prisma.uploadSession.update({
          where: { id: job.uploadSessionId },
          data: { status: 'DUPLICATE', errorMessage: 'DUPLICATE' },
        });
        this.logger.log(`${job.kind} ${job.mediaId} is a duplicate`);
        return;
      }
      const message = truncate(err instanceof Error ? err.message : String(err));
      this.logger.error(`${job.kind} ${job.mediaId} failed: ${message}`);
      await this.setStatus(job, { status: 'FAILED', processingError: message }).catch(() => undefined);
      await this.prisma.uploadSession
        .update({ where: { id: job.uploadSessionId }, data: { errorMessage: message, attempts: { increment: 1 } } })
        .catch(() => undefined);
      throw err;
    } finally {
      await fs.rm(workDir, { recursive: true, force: true });
    }
  }

  private async setStatus(
    job: ProcessMediaJob,
    data: { status: 'PROCESSING' | 'READY' | 'FAILED'; processingError: string | null },
  ): Promise<void> {
    if (job.kind === 'AUDIO') await this.prisma.song.update({ where: { id: job.mediaId }, data });
    else await this.prisma.video.update({ where: { id: job.mediaId }, data });
  }

  /** Downloads the original, verifies sha256 and runs the duplicate check. Returns local path. */
  private async fetchOriginal(
    ctx: Ctx,
    original: { id: string; storageKey: string; sizeBytes: bigint },
  ): Promise<string> {
    const { job } = ctx;
    const local = join(ctx.workDir, `original${extname(original.storageKey).slice(0, 10)}`);
    await this.storage.downloadToFile(original.storageKey, local);
    const sha = await sha256File(local);
    const session = await this.prisma.uploadSession.findUnique({
      where: { id: job.uploadSessionId },
      select: { sha256: true },
    });
    if (session?.sha256 && session.sha256.toLowerCase() !== sha) {
      throw new Error(`Checksum mismatch: expected ${session.sha256}, got ${sha}`);
    }
    const stat = await fs.stat(local);
    await this.prisma.mediaFile.update({ where: { id: original.id }, data: { sha256: sha, sizeBytes: stat.size } });
    ctx.totalBytes += BigInt(stat.size);

    const ownerFilter = { ownerId: job.userId, sha256: sha, role: MediaFileRole.ORIGINAL, id: { not: original.id } };
    const dup =
      job.kind === 'AUDIO'
        ? await this.prisma.song.findFirst({
            where: {
              ownerId: job.userId,
              id: { not: job.mediaId },
              status: { in: ['READY', 'UPLOADED'] },
              originalFile: ownerFilter,
            },
            select: { id: true },
          })
        : await this.prisma.video.findFirst({
            where: {
              ownerId: job.userId,
              id: { not: job.mediaId },
              status: { in: ['READY', 'UPLOADED'] },
              originalFile: ownerFilter,
            },
            select: { id: true },
          });
    if (dup) throw new DuplicateMediaError();
    return local;
  }

  private async storeFile(
    ctx: Ctx,
    key: string,
    path: string,
    contentType: string,
    role: MediaFileRole | null,
    extra: Partial<Pick<Prisma.MediaFileUncheckedCreateInput, 'width' | 'height' | 'bitrate' | 'durationMs'>> = {},
  ): Promise<string | null> {
    const { sizeBytes } = await this.storage.uploadFile(key, path, contentType);
    ctx.totalBytes += BigInt(sizeBytes);
    if (!role) return null;
    const id = uuidv7();
    await this.prisma.mediaFile.upsert({
      where: { bucket_storageKey: { bucket: this.storage.bucket, storageKey: key } },
      create: {
        id,
        ownerId: ctx.job.userId,
        role,
        bucket: this.storage.bucket,
        storageKey: key,
        mimeType: contentType,
        sizeBytes: BigInt(sizeBytes),
        ...extra,
      },
      update: { sizeBytes: BigInt(sizeBytes), mimeType: contentType, ...extra },
    });
    const row = await this.prisma.mediaFile.findUniqueOrThrow({
      where: { bucket_storageKey: { bucket: this.storage.bucket, storageKey: key } },
      select: { id: true },
    });
    return row.id;
  }

  private async processAudio(ctx: Ctx): Promise<void> {
    const { job } = ctx;
    const song = await this.prisma.song.findUniqueOrThrow({
      where: { id: job.mediaId },
      include: { originalFile: true },
    });
    const local = await this.fetchOriginal(ctx, song.originalFile);
    const info: ProbeResult = await probe(local);
    if (!info.audioCodec) throw new Error('No audio stream found');
    const t = info.tags;
    const ownerId = job.userId;

    const artistName = (t.artist ?? t.albumArtist)?.slice(0, 255) ?? null;
    const albumArtistName = (t.albumArtist ?? t.artist)?.slice(0, 255) ?? null;
    const artistId = artistName ? await this.upsertArtist(ownerId, artistName) : null;
    const albumArtistId =
      albumArtistName && albumArtistName !== artistName ? await this.upsertArtist(ownerId, albumArtistName) : artistId;

    let album: { id: string; artworkId: string | null } | null = null;
    if (t.album) {
      const title = t.album.slice(0, 255);
      album =
        (await this.prisma.album.findFirst({
          where: { ownerId, artistId: albumArtistId, title },
          select: { id: true, artworkId: true },
        })) ??
        (await this.prisma.album.create({
          data: { id: uuidv7(), ownerId, artistId: albumArtistId, title, year: t.year },
          select: { id: true, artworkId: true },
        }));
    }

    let genreId: string | null = null;
    if (t.genre) {
      const name = t.genre.slice(0, 100);
      const g = await this.prisma.genre.upsert({
        where: { ownerId_name: { ownerId, name } },
        create: { id: uuidv7(), ownerId, name },
        update: {},
        select: { id: true },
      });
      genreId = g.id;
    }

    const smallint = (n: number | null): number | null => (n !== null && n > 0 && n < 32768 ? n : null);
    const data: Prisma.SongUncheckedUpdateInput = {
      title: t.title ? t.title.slice(0, 255) : song.title,
      artistId,
      albumId: album?.id ?? null,
      genreId,
      trackNumber: smallint(t.track),
      discNumber: smallint(t.disc),
      year: smallint(t.year),
      durationMs: info.durationMs,
    };
    await this.prisma.mediaFile.update({
      where: { id: song.originalFileId },
      data: { durationMs: info.durationMs, bitrate: info.bitrate },
    });

    if (info.hasAttachedPicture) {
      const jpg = join(ctx.workDir, 'artwork.jpg');
      try {
        await extractArtwork(local, jpg);
        const artworkId = await this.storeFile(
          ctx,
          `users/${ownerId}/artwork/${song.id}.jpg`,
          jpg,
          'image/jpeg',
          MediaFileRole.ARTWORK,
        );
        data.artworkId = artworkId;
        if (album && !album.artworkId && artworkId) {
          await this.prisma.album.update({ where: { id: album.id }, data: { artworkId } });
        }
      } catch (e) {
        this.logger.warn(`Artwork extraction failed for ${song.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    if (!STREAMABLE_AUDIO_CODECS.has(info.audioCodec)) {
      const m4a = join(ctx.workDir, 'stream.m4a');
      await transcodeAudio(local, m4a);
      data.streamFileId = await this.storeFile(
        ctx,
        `users/${ownerId}/audio/${song.id}/stream.m4a`,
        m4a,
        'audio/mp4',
        MediaFileRole.AUDIO_STREAM,
        { durationMs: info.durationMs, bitrate: 256000 },
      );
    }

    await this.prisma.song.update({ where: { id: song.id }, data });
  }

  private async upsertArtist(ownerId: string, name: string): Promise<string> {
    const a = await this.prisma.artist.upsert({
      where: { ownerId_name: { ownerId, name } },
      create: { id: uuidv7(), ownerId, name, sortName: sortNameFor(name).slice(0, 255) },
      update: {},
      select: { id: true },
    });
    return a.id;
  }

  private async processVideo(ctx: Ctx): Promise<void> {
    const { job } = ctx;
    const video = await this.prisma.video.findUniqueOrThrow({
      where: { id: job.mediaId },
      include: { originalFile: true },
    });
    const local = await this.fetchOriginal(ctx, video.originalFile);
    const info = await probe(local);
    if (!info.video) throw new Error('No video stream found');
    const { width, height } = info.video;
    await this.prisma.mediaFile.update({
      where: { id: video.originalFileId },
      data: { width, height, durationMs: info.durationMs, bitrate: info.bitrate },
    });
    const ownerId = job.userId;
    const base = `users/${ownerId}/video/${video.id}`;

    const thumb = join(ctx.workDir, 'thumb.jpg');
    const at = info.durationMs > 0 ? Math.min(5, info.durationMs / 1000 / 3) : 0;
    await videoThumbnail(local, thumb, at);
    const thumbnailId = await this.storeFile(ctx, `${base}/thumbnail.jpg`, thumb, 'image/jpeg', MediaFileRole.THUMBNAIL);

    const outDir = join(ctx.workDir, 'hls');
    const renditions = await hls(local, outDir, selectRenditions(height), info.audioCodec !== null, width / height);
    let hlsMasterId: string | null = null;
    for (const rel of await listFiles(outDir)) {
      const contentType = rel.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t';
      const isMaster = rel === 'master.m3u8';
      const id = await this.storeFile(
        ctx,
        `${base}/hls/${rel}`,
        join(outDir, rel),
        contentType,
        isMaster ? MediaFileRole.VIDEO_HLS_MASTER : null,
        isMaster ? { width, height, durationMs: info.durationMs } : {},
      );
      if (isMaster) hlsMasterId = id;
    }

    await this.prisma.video.update({
      where: { id: video.id },
      data: { width, height, durationMs: info.durationMs, thumbnailId, hlsMasterId, renditions },
    });
  }
}
