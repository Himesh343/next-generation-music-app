import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { UploadSession } from '@prisma/client';
import { uuidv7 } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.provider';
import type { CreateUploadDto } from './dto/upload.dto';
import { MediaQueue } from './media-queue.provider';
import { titleFromFileName, validateUpload } from './upload-validation';

const PUT_URL_TTL_SECONDS = 60 * 60;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface UploadTicket {
  uploadId: string;
  kind: 'AUDIO' | 'VIDEO';
  method: 'PUT';
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: string;
}

export interface UploadSessionDto {
  id: string;
  kind: 'AUDIO' | 'VIDEO';
  status: string;
  fileName: string;
  sizeBytes: string;
  batchId: string | null;
  songId: string | null;
  videoId: string | null;
  error: string | null;
  createdAt: string;
}

const toDto = (s: UploadSession): UploadSessionDto => ({
  id: s.id,
  kind: s.kind,
  status: s.status,
  fileName: s.originalName,
  sizeBytes: s.sizeBytes.toString(),
  batchId: s.batchId,
  songId: s.resultSongId,
  videoId: s.resultVideoId,
  error: s.errorMessage,
  createdAt: s.createdAt.toISOString(),
});

/**
 * Direct-to-storage upload flow: the API authorizes and issues a presigned PUT,
 * the client uploads bytes straight to object storage, then calls complete().
 */
@Injectable()
export class UploadService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly queue: MediaQueue,
  ) {}

  async create(userId: string, dto: CreateUploadDto): Promise<UploadTicket> {
    const v = validateUpload(dto.fileName, dto.mimeType, dto.sizeBytes);
    if (!v.ok) {
      if (v.code === 'FILE_TOO_LARGE') throw new PayloadTooLargeException({ code: v.code, message: v.message });
      throw new BadRequestException({ code: v.code, message: v.message });
    }

    const usage = await this.prisma.storageUsage.upsert({ where: { userId }, update: {}, create: { userId } });
    if (usage.usedBytes + BigInt(dto.sizeBytes) > usage.quotaBytes) {
      throw new PayloadTooLargeException({ code: 'QUOTA_EXCEEDED', message: 'Storage quota exceeded' });
    }

    if (dto.sha256) {
      const dup = await this.prisma.mediaFile.findFirst({
        where: { ownerId: userId, sha256: dto.sha256, role: 'ORIGINAL' },
        select: { songsOriginal: { select: { id: true } }, videosOriginal: { select: { id: true } } },
      });
      if (dup && (dup.songsOriginal.length || dup.videosOriginal.length)) {
        throw new ConflictException({
          code: 'DUPLICATE',
          message: 'This file is already in your library',
          details: { songId: dup.songsOriginal[0]?.id ?? null, videoId: dup.videosOriginal[0]?.id ?? null },
        });
      }
    }

    if (dto.folderId) {
      const folder = await this.prisma.folder.findFirst({ where: { id: dto.folderId, ownerId: userId }, select: { id: true } });
      if (!folder) throw new NotFoundException('Folder not found');
    }

    const id = uuidv7();
    const storageKey = `users/${userId}/originals/${id}${v.ext}`;
    await this.prisma.uploadSession.create({
      data: {
        id,
        userId,
        kind: v.kind,
        status: 'INITIATED',
        originalName: dto.fileName,
        mimeType: dto.mimeType.toLowerCase(),
        sizeBytes: BigInt(dto.sizeBytes),
        sha256: dto.sha256,
        storageKey,
        batchId: dto.batchId,
        folderId: dto.folderId,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    return this.ticket(id, v.kind, storageKey, dto.mimeType.toLowerCase());
  }

  /** Re-issues an upload URL for a session whose upload failed or expired client-side. */
  async retry(userId: string, id: string): Promise<UploadTicket> {
    const s = await this.owned(userId, id);
    if (!['INITIATED', 'UPLOADING', 'FAILED'].includes(s.status) || s.resultSongId || s.resultVideoId) {
      throw new ConflictException({ code: 'NOT_RETRYABLE', message: `Upload is ${s.status}` });
    }
    await this.prisma.uploadSession.update({
      where: { id },
      data: { status: 'INITIATED', attempts: { increment: 1 }, expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
    });
    return this.ticket(id, s.kind, s.storageKey, s.mimeType);
  }

  /** Verifies the object landed intact, registers the media, and queues processing. */
  async complete(userId: string, id: string): Promise<UploadSessionDto> {
    const s = await this.owned(userId, id);
    if (s.resultSongId || s.resultVideoId) return toDto(s); // idempotent
    if (s.status === 'ABORTED' || s.expiresAt < new Date()) {
      throw new ConflictException({ code: 'UPLOAD_EXPIRED', message: 'Upload session expired or aborted' });
    }

    const head = await this.storage.head(s.storageKey);
    if (!head) throw new BadRequestException({ code: 'UPLOAD_MISSING', message: 'File has not been uploaded yet' });
    if (BigInt(head.sizeBytes) !== s.sizeBytes) {
      await this.storage.delete(s.storageKey);
      await this.prisma.uploadSession.update({
        where: { id },
        data: { status: 'FAILED', errorMessage: 'Size mismatch: upload was incomplete or corrupted' },
      });
      throw new BadRequestException({ code: 'INTEGRITY_FAILED', message: 'Uploaded size does not match declared size' });
    }

    const fileId = uuidv7();
    const mediaId = uuidv7();
    const title = titleFromFileName(s.originalName);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.mediaFile.create({
        data: {
          id: fileId,
          ownerId: userId,
          role: 'ORIGINAL',
          bucket: this.storage.bucket,
          storageKey: s.storageKey,
          mimeType: s.mimeType,
          sizeBytes: s.sizeBytes,
        },
      });
      const common = { id: mediaId, ownerId: userId, title, originalFilename: s.originalName, originalFileId: fileId, folderId: s.folderId, status: 'UPLOADED' as const };
      if (s.kind === 'AUDIO') await tx.song.create({ data: common });
      else await tx.video.create({ data: common });
      return tx.uploadSession.update({
        where: { id },
        data: {
          status: 'UPLOADING', // becomes COMPLETED / DUPLICATE / FAILED once the worker finishes
          completedAt: new Date(),
          ...(s.kind === 'AUDIO' ? { resultSongId: mediaId } : { resultVideoId: mediaId }),
        },
      });
    });

    await this.queue.enqueue({ kind: s.kind, mediaId, userId, uploadSessionId: id });
    return toDto(updated);
  }

  async abort(userId: string, id: string): Promise<void> {
    const s = await this.owned(userId, id);
    if (s.resultSongId || s.resultVideoId) throw new ConflictException({ code: 'ALREADY_COMPLETED', message: 'Upload already completed' });
    await this.storage.delete(s.storageKey).catch(() => undefined);
    await this.prisma.uploadSession.update({ where: { id }, data: { status: 'ABORTED' } });
  }

  async list(userId: string, batchId?: string): Promise<UploadSessionDto[]> {
    const rows = await this.prisma.uploadSession.findMany({
      where: { userId, ...(batchId ? { batchId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(toDto);
  }

  async get(userId: string, id: string): Promise<UploadSessionDto> {
    return toDto(await this.owned(userId, id));
  }

  private async owned(userId: string, id: string): Promise<UploadSession> {
    // Scoped by owner: other users' sessions are indistinguishable from missing ones.
    const s = await this.prisma.uploadSession.findFirst({ where: { id, userId } });
    if (!s) throw new NotFoundException('Upload not found');
    return s;
  }

  private async ticket(id: string, kind: 'AUDIO' | 'VIDEO', key: string, mimeType: string): Promise<UploadTicket> {
    const uploadUrl = await this.storage.presignPut(key, mimeType, PUT_URL_TTL_SECONDS);
    return {
      uploadId: id,
      kind,
      method: 'PUT',
      uploadUrl,
      headers: { 'Content-Type': mimeType },
      expiresAt: new Date(Date.now() + PUT_URL_TTL_SECONDS * 1000).toISOString(),
    };
  }
}
