import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Paginated } from '../../common/interceptors/envelope.interceptor';
import { decodeCursor, toPage, type PageQuery } from '../../common/pagination/cursor';
import { uuidv7 } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import type { RecordPlayDto, SaveProgressDto } from './dto/history.dto';

type Target = { songId: string; videoId: null } | { songId: null; videoId: string };
export interface MediaRef { id: string; title: string; durationMs: number }
export interface HistoryEntryDto { id: string; playedMs: number; completed: boolean; playedAt: string; song: MediaRef | null; video: MediaRef | null }
export interface ProgressDto { positionMs: number; durationMs: number; updatedAt: string; song: MediaRef | null; video: MediaRef | null }

const mediaSel = { select: { id: true, title: true, durationMs: true } } as const;

@Injectable()
export class HistoryService {
  constructor(private readonly prisma: PrismaService) {}

  /** Exactly one of songId/videoId, and it must belong to the user. */
  private async target(userId: string, d: { songId?: string; videoId?: string }): Promise<Target> {
    if (!!d.songId === !!d.videoId) throw new BadRequestException('Provide exactly one of songId or videoId');
    if (d.songId) {
      const s = await this.prisma.song.findFirst({ where: { id: d.songId, ownerId: userId }, select: { id: true } });
      if (!s) throw new NotFoundException('Song not found');
      return { songId: s.id, videoId: null };
    }
    const v = await this.prisma.video.findFirst({ where: { id: d.videoId, ownerId: userId }, select: { id: true } });
    if (!v) throw new NotFoundException('Video not found');
    return { songId: null, videoId: v.id };
  }

  async record(userId: string, dto: RecordPlayDto): Promise<{ id: string }> {
    const t = await this.target(userId, dto);
    const id = uuidv7();
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.playbackHistory.create({ data: { id, userId, ...t, playedMs: dto.playedMs, completed: dto.completed, playedAt: now } });
      if (t.songId) await tx.song.update({ where: { id: t.songId }, data: { playCount: { increment: 1 }, lastPlayedAt: now } });
    });
    return { id };
  }

  async list(userId: string, q: PageQuery): Promise<Paginated<HistoryEntryDto>> {
    const c = decodeCursor<{ t: string; id: string }>(q.cursor);
    const where: Prisma.PlaybackHistoryWhereInput = { userId };
    if (c) where.OR = [{ playedAt: { lt: new Date(c.t) } }, { playedAt: new Date(c.t), id: { lt: c.id } }];
    const rows = await this.prisma.playbackHistory.findMany({
      where, orderBy: [{ playedAt: 'desc' }, { id: 'desc' }], take: q.limit + 1, include: { song: mediaSel, video: mediaSel },
    });
    return toPage(rows, q.limit, (r) => ({
      id: r.id, playedMs: r.playedMs, completed: r.completed, playedAt: r.playedAt.toISOString(), song: r.song, video: r.video,
    }), (r) => ({ t: r.playedAt.toISOString(), id: r.id }));
  }

  async recentSongs(userId: string): Promise<(MediaRef & { lastPlayedAt: string })[]> {
    const groups = await this.prisma.playbackHistory.groupBy({
      by: ['songId'], where: { userId, songId: { not: null } }, _max: { playedAt: true },
      orderBy: { _max: { playedAt: 'desc' } }, take: 50,
    });
    const ids = groups.map((g) => g.songId).filter((x): x is string => x !== null);
    const songs = await this.prisma.song.findMany({ where: { id: { in: ids }, ownerId: userId }, select: mediaSel.select });
    const byId = new Map(songs.map((s) => [s.id, s]));
    return groups.flatMap((g) => {
      const s = g.songId ? byId.get(g.songId) : undefined;
      return s && g._max.playedAt ? [{ ...s, lastPlayedAt: g._max.playedAt.toISOString() }] : [];
    });
  }

  async saveProgress(userId: string, dto: SaveProgressDto): Promise<void> {
    const t = await this.target(userId, dto);
    const data = { positionMs: Math.min(dto.positionMs, dto.durationMs), durationMs: dto.durationMs };
    if (t.songId !== null) {
      await this.prisma.playbackProgress.upsert({ where: { userId_songId: { userId, songId: t.songId } }, create: { id: uuidv7(), userId, songId: t.songId, ...data }, update: data });
    } else {
      await this.prisma.playbackProgress.upsert({ where: { userId_videoId: { userId, videoId: t.videoId } }, create: { id: uuidv7(), userId, videoId: t.videoId, ...data }, update: data });
    }
  }

  async continueWatching(userId: string): Promise<ProgressDto[]> {
    const rows = await this.prisma.playbackProgress.findMany({
      where: { userId, durationMs: { gt: 0 } }, orderBy: { updatedAt: 'desc' }, take: 200, include: { song: mediaSel, video: mediaSel },
    });
    return rows
      .filter((r) => { const f = r.positionMs / r.durationMs; return f >= 0.05 && f <= 0.95; })
      .slice(0, 20)
      .map((r) => ({ positionMs: r.positionMs, durationMs: r.durationMs, updatedAt: r.updatedAt.toISOString(), song: r.song, video: r.video }));
  }
}
