import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Paginated } from '../../common/interceptors/envelope.interceptor';
import { decodeCursor, toPage, type PageQuery } from '../../common/pagination/cursor';
import { uuidv7 } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';

export interface FavoriteSongDto {
  favoritedAt: string;
  song: { id: string; title: string; durationMs: number; artistName: string | null; albumTitle: string | null };
}

@Injectable()
export class FavoritesService {
  constructor(private readonly prisma: PrismaService) {}

  async addSong(userId: string, songId: string): Promise<void> {
    const s = await this.prisma.song.findFirst({ where: { id: songId, ownerId: userId }, select: { id: true } });
    if (!s) throw new NotFoundException('Song not found');
    await this.prisma.favorite.upsert({ where: { userId_songId: { userId, songId } }, create: { id: uuidv7(), userId, songId }, update: {} });
  }

  async removeSong(userId: string, songId: string): Promise<void> {
    await this.prisma.favorite.deleteMany({ where: { userId, songId } });
  }

  async addVideo(userId: string, videoId: string): Promise<void> {
    const v = await this.prisma.video.findFirst({ where: { id: videoId, ownerId: userId }, select: { id: true } });
    if (!v) throw new NotFoundException('Video not found');
    await this.prisma.favorite.upsert({ where: { userId_videoId: { userId, videoId } }, create: { id: uuidv7(), userId, videoId }, update: {} });
  }

  async removeVideo(userId: string, videoId: string): Promise<void> {
    await this.prisma.favorite.deleteMany({ where: { userId, videoId } });
  }

  async listSongs(userId: string, q: PageQuery): Promise<Paginated<FavoriteSongDto>> {
    const c = decodeCursor<{ t: string; id: string }>(q.cursor);
    const where: Prisma.FavoriteWhereInput = { userId, songId: { not: null } };
    if (c) where.OR = [{ createdAt: { lt: new Date(c.t) } }, { createdAt: new Date(c.t), id: { lt: c.id } }];
    const rows = await this.prisma.favorite.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: q.limit + 1,
      include: { song: { select: { id: true, title: true, durationMs: true, artist: { select: { name: true } }, album: { select: { title: true } } } } },
    });
    return toPage(rows.filter((r) => r.song), q.limit, (r) => ({
      favoritedAt: r.createdAt.toISOString(),
      song: {
        id: r.song?.id ?? '', title: r.song?.title ?? '', durationMs: r.song?.durationMs ?? 0,
        artistName: r.song?.artist?.name ?? null, albumTitle: r.song?.album?.title ?? null,
      },
    }), (r) => ({ t: r.createdAt.toISOString(), id: r.id }));
  }
}
