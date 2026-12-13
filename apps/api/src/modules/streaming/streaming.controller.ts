import { Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.provider';

const STREAM_URL_TTL_SECONDS = 15 * 60;

export interface StreamTicket {
  url: string;
  mimeType: string;
  expiresAt: string;
}

/**
 * Issues short-lived signed URLs for media the caller owns. Object storage serves
 * the bytes with HTTP Range support, so seeking works without proxying through the API.
 */
@Controller({ path: 'stream', version: '1' })
export class StreamingController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  @Get('songs/:id')
  async song(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<StreamTicket> {
    const song = await this.prisma.song.findFirst({
      where: { id, ownerId: user.id, status: 'READY' },
      select: { originalFile: true, streamFile: true },
    });
    if (!song) throw new NotFoundException('Song not found');
    const file = song.streamFile ?? song.originalFile;
    return this.ticket(file.storageKey, file.mimeType);
  }

  /**
   * Progressive (Range-seekable) playback of the original video. HLS playlists need
   * per-segment signing via a playlist-rewriting endpoint, which lands in Phase 6.
   */
  @Get('videos/:id')
  async video(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<StreamTicket & { thumbnailUrl: string | null }> {
    const video = await this.prisma.video.findFirst({
      where: { id, ownerId: user.id, status: 'READY' },
      select: { originalFile: true, thumbnail: true },
    });
    if (!video) throw new NotFoundException('Video not found');
    const t = await this.ticket(video.originalFile.storageKey, video.originalFile.mimeType);
    const thumbnailUrl = video.thumbnail ? await this.storage.presignGet(video.thumbnail.storageKey, STREAM_URL_TTL_SECONDS) : null;
    return { ...t, thumbnailUrl };
  }

  private async ticket(key: string, mimeType: string): Promise<StreamTicket> {
    return {
      url: await this.storage.presignGet(key, STREAM_URL_TTL_SECONDS),
      mimeType,
      expiresAt: new Date(Date.now() + STREAM_URL_TTL_SECONDS * 1000).toISOString(),
    };
  }
}
