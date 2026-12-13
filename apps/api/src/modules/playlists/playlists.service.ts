import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Playlist, PlaylistVisibility, Prisma } from '@prisma/client';
import { Paginated } from '../../common/interceptors/envelope.interceptor';
import { decodeCursor, toPage, type PageQuery } from '../../common/pagination/cursor';
import { uuidv7 } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import type { AddSongsDto, CreatePlaylistDto, MoveEntryDto, UpdatePlaylistDto } from './dto/playlist.dto';

export interface PlaylistDto {
  id: string; name: string; description: string | null; visibility: PlaylistVisibility;
  songCount: number; durationMs: number; createdAt: string; updatedAt: string;
}
export interface PlaylistEntryDto {
  id: string; position: number; addedAt: string;
  song: { id: string; title: string; durationMs: number; artistName: string | null; albumTitle: string | null };
}

const GAP = 1024;
const toDto = (p: Playlist): PlaylistDto => ({
  id: p.id, name: p.name, description: p.description, visibility: p.visibility,
  songCount: p.songCount, durationMs: Number(p.durationMs),
  createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(),
});

@Injectable()
export class PlaylistsService {
  constructor(private readonly prisma: PrismaService) {}

  private async owned(userId: string, id: string, tx: Prisma.TransactionClient = this.prisma): Promise<Playlist> {
    const p = await tx.playlist.findFirst({ where: { id, ownerId: userId } });
    if (!p) throw new NotFoundException('Playlist not found');
    return p;
  }

  async list(userId: string, q: PageQuery): Promise<Paginated<PlaylistDto>> {
    const c = decodeCursor<{ u: string; id: string }>(q.cursor);
    const where: Prisma.PlaylistWhereInput = { ownerId: userId };
    if (c) where.OR = [{ updatedAt: { lt: new Date(c.u) } }, { updatedAt: new Date(c.u), id: { lt: c.id } }];
    const rows = await this.prisma.playlist.findMany({ where, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: q.limit + 1 });
    return toPage(rows, q.limit, toDto, (r) => ({ u: r.updatedAt.toISOString(), id: r.id }));
  }

  async create(userId: string, dto: CreatePlaylistDto): Promise<PlaylistDto> {
    const p = await this.prisma.playlist.create({
      data: { id: uuidv7(), ownerId: userId, name: dto.name, description: dto.description ?? null, visibility: dto.visibility },
    });
    return toDto(p);
  }

  async get(userId: string, id: string): Promise<PlaylistDto> {
    return toDto(await this.owned(userId, id));
  }

  async update(userId: string, id: string, dto: UpdatePlaylistDto): Promise<PlaylistDto> {
    await this.owned(userId, id);
    const p = await this.prisma.playlist.update({
      where: { id }, data: { name: dto.name, description: dto.description, visibility: dto.visibility },
    });
    return toDto(p);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.owned(userId, id);
    await this.prisma.playlist.delete({ where: { id } });
  }

  async listSongs(userId: string, id: string, q: PageQuery): Promise<Paginated<PlaylistEntryDto>> {
    await this.owned(userId, id);
    const c = decodeCursor<{ p: number; id: string }>(q.cursor);
    const where: Prisma.PlaylistSongWhereInput = { playlistId: id };
    if (c) where.OR = [{ position: { gt: c.p } }, { position: c.p, id: { gt: c.id } }];
    const rows = await this.prisma.playlistSong.findMany({
      where, orderBy: [{ position: 'asc' }, { id: 'asc' }], take: q.limit + 1,
      include: { song: { select: { id: true, title: true, durationMs: true, artist: { select: { name: true } }, album: { select: { title: true } } } } },
    });
    return toPage(rows, q.limit, (r) => ({
      id: r.id, position: r.position, addedAt: r.addedAt.toISOString(),
      song: { id: r.song.id, title: r.song.title, durationMs: r.song.durationMs, artistName: r.song.artist?.name ?? null, albumTitle: r.song.album?.title ?? null },
    }), (r) => ({ p: r.position, id: r.id }));
  }

  async addSongs(userId: string, id: string, dto: AddSongsDto): Promise<PlaylistDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.owned(userId, id, tx);
      const unique = [...new Set(dto.songIds)];
      const songs = await tx.song.findMany({ where: { id: { in: unique }, ownerId: userId }, select: { id: true, durationMs: true } });
      if (songs.length !== unique.length) throw new NotFoundException('Song not found');
      const dur = new Map(songs.map((s) => [s.id, s.durationMs]));
      const last = await tx.playlistSong.findFirst({ where: { playlistId: id }, orderBy: { position: 'desc' }, select: { position: true } });
      let pos = last?.position ?? 0;
      const data = dto.songIds.map((songId) => ({ id: uuidv7(), playlistId: id, songId, position: (pos += GAP) }));
      await tx.playlistSong.createMany({ data });
      const total = dto.songIds.reduce((a, s) => a + (dur.get(s) ?? 0), 0);
      const p = await tx.playlist.update({ where: { id }, data: { songCount: { increment: data.length }, durationMs: { increment: total } } });
      return toDto(p);
    });
  }

  async removeEntry(userId: string, id: string, entryId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.owned(userId, id, tx);
      const e = await tx.playlistSong.findFirst({ where: { id: entryId, playlistId: id }, include: { song: { select: { durationMs: true } } } });
      if (!e) throw new NotFoundException('Entry not found');
      await tx.playlistSong.delete({ where: { id: entryId } });
      await tx.playlist.update({ where: { id }, data: { songCount: { decrement: 1 }, durationMs: { decrement: e.song.durationMs } } });
    });
  }

  async moveEntry(userId: string, id: string, entryId: string, dto: MoveEntryDto): Promise<{ id: string; position: number }> {
    return this.prisma.$transaction(async (tx) => {
      await this.owned(userId, id, tx);
      const e = await tx.playlistSong.findFirst({ where: { id: entryId, playlistId: id } });
      if (!e) throw new NotFoundException('Entry not found');
      const afterId = dto.afterEntryId ?? null;
      if (afterId === entryId) throw new BadRequestException('Cannot move an entry after itself');
      let prev: number | null = null;
      if (afterId) {
        const a = await tx.playlistSong.findFirst({ where: { id: afterId, playlistId: id } });
        if (!a) throw new NotFoundException('Entry not found');
        prev = a.position;
      }
      const next = await tx.playlistSong.findFirst({
        where: { playlistId: id, id: { not: entryId }, ...(prev === null ? {} : { position: { gt: prev } }) },
        orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { position: true },
      });
      let position: number;
      if (prev === null) position = next ? next.position - GAP : GAP;
      else position = next ? (prev + next.position) / 2 : prev + GAP;
      const u = await tx.playlistSong.update({ where: { id: entryId }, data: { position } });
      await tx.playlist.update({ where: { id }, data: { updatedAt: new Date() } });
      return { id: u.id, position: u.position };
    });
  }
}
