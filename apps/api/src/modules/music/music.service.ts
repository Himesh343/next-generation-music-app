import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { SongDto } from '@resonate/shared';
import { uuidv7 } from '../../common/ids';
import { Paginated } from '../../common/interceptors/envelope.interceptor';
import { decodeCursor, toPage } from '../../common/pagination/cursor';
import { PrismaService } from '../../prisma/prisma.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.provider';
import type { ListSongsQuery, UpdateSongDto } from './dto/music.dto';
import { songInclude, toSongDto, type SongRow } from './song.mapper';

interface SongCursor { id: string; v: string | number | null }

const sortName = (name: string) => name.replace(/^the\s+/i, '').trim() || name;

@Injectable()
export class MusicService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  /**
   * Keyset pagination: O(limit) per page regardless of library size (no OFFSET),
   * served by the (owner_id, <sort>, id) indexes.
   */
  async listSongs(userId: string, q: ListSongsQuery): Promise<Paginated<SongDto>> {
    const c = decodeCursor<SongCursor>(q.cursor);
    const where: Prisma.SongWhereInput = {
      ownerId: userId,
      artistId: q.artistId,
      albumId: q.albumId,
      genreId: q.genreId,
      year: q.year,
      status: q.status,
    };
    let orderBy: Prisma.SongOrderByWithRelationInput[];
    let keyset: Prisma.SongWhereInput | undefined;
    switch (q.sort) {
      case 'title':
        orderBy = [{ title: 'asc' }, { id: 'asc' }];
        if (c) keyset = { OR: [{ title: { gt: String(c.v) } }, { title: String(c.v), id: { gt: c.id } }] };
        break;
      case 'played':
        where.lastPlayedAt = { not: null };
        orderBy = [{ lastPlayedAt: 'desc' }, { id: 'desc' }];
        if (c) {
          const d = new Date(String(c.v));
          keyset = { OR: [{ lastPlayedAt: { lt: d } }, { lastPlayedAt: d, id: { lt: c.id } }] };
        }
        break;
      default:
        // ids are UUIDv7 (time-ordered), so id desc == newest first.
        orderBy = [{ id: 'desc' }];
        if (c) keyset = { id: { lt: c.id } };
    }
    const rows = await this.prisma.song.findMany({
      where: keyset ? { AND: [where, keyset] } : where,
      orderBy,
      take: q.limit + 1,
      include: songInclude,
    });
    const favs = await this.favoriteSet(userId, rows.map((r) => r.id));
    return toPage(rows, q.limit, (r) => toSongDto(r, favs), (r) => ({
      id: r.id,
      v: q.sort === 'title' ? r.title : q.sort === 'played' ? (r.lastPlayedAt?.toISOString() ?? null) : null,
    }));
  }

  async getSong(userId: string, id: string): Promise<SongDto> {
    const s = await this.owned(userId, id);
    return toSongDto(s, await this.favoriteSet(userId, [id]));
  }

  async updateSong(userId: string, id: string, dto: UpdateSongDto): Promise<SongDto> {
    const song = await this.owned(userId, id);
    const data: Prisma.SongUncheckedUpdateInput = { title: dto.title, year: dto.year, trackNumber: dto.trackNumber };
    let artistId = song.artistId;
    if (dto.artist !== undefined) {
      artistId = dto.artist ? await this.upsertArtist(userId, dto.artist) : null;
      data.artistId = artistId;
    }
    if (dto.album !== undefined) data.albumId = dto.album ? await this.upsertAlbum(userId, artistId, dto.album) : null;
    if (dto.genre !== undefined) data.genreId = dto.genre ? await this.upsertGenre(userId, dto.genre) : null;
    await this.prisma.song.update({ where: { id }, data });
    return this.getSong(userId, id);
  }

  /** Deletes the song, its storage objects and updates usage. */
  async deleteSong(userId: string, id: string): Promise<void> {
    const song = await this.prisma.song.findFirst({
      where: { id, ownerId: userId },
      select: { originalFile: true, streamFile: true, artwork: true },
    });
    if (!song) throw new NotFoundException('Song not found');
    const files = [song.originalFile, song.streamFile, song.artwork].filter((f): f is NonNullable<typeof f> => !!f);
    const bytes = files.reduce((n, f) => n + f.sizeBytes, 0n);
    await this.prisma.$transaction([
      this.prisma.song.delete({ where: { id } }),
      this.prisma.mediaFile.deleteMany({ where: { id: { in: files.map((f) => f.id) }, ownerId: userId } }),
      this.prisma.storageUsage.update({ where: { userId }, data: { usedBytes: { decrement: bytes }, audioCount: { decrement: 1 } } }),
    ]);
    await Promise.all(files.map((f) => this.storage.delete(f.storageKey).catch(() => undefined)));
  }

  async listArtists(userId: string, cursor: string | undefined, limit: number) {
    const c = decodeCursor<SongCursor>(cursor);
    const rows = await this.prisma.artist.findMany({
      where: { ownerId: userId, ...(c ? { OR: [{ sortName: { gt: String(c.v) } }, { sortName: String(c.v), id: { gt: c.id } }] } : {}) },
      orderBy: [{ sortName: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      select: { id: true, name: true, sortName: true, _count: { select: { songs: true, albums: true } } },
    });
    return toPage(rows, limit, (a) => ({ id: a.id, name: a.name, songCount: a._count.songs, albumCount: a._count.albums }), (a) => ({ id: a.id, v: a.sortName }));
  }

  async getArtist(userId: string, id: string) {
    const a = await this.prisma.artist.findFirst({
      where: { id, ownerId: userId },
      include: { albums: { orderBy: [{ year: 'desc' }, { title: 'asc' }], select: { id: true, title: true, year: true, artworkId: true } } },
    });
    if (!a) throw new NotFoundException('Artist not found');
    return { id: a.id, name: a.name, albums: a.albums };
  }

  async listAlbums(userId: string, cursor: string | undefined, limit: number) {
    const c = decodeCursor<SongCursor>(cursor);
    const rows = await this.prisma.album.findMany({
      where: { ownerId: userId, ...(c ? { OR: [{ title: { gt: String(c.v) } }, { title: String(c.v), id: { gt: c.id } }] } : {}) },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      include: { artist: { select: { id: true, name: true } }, _count: { select: { songs: true } } },
    });
    return toPage(rows, limit, (a) => ({ id: a.id, title: a.title, year: a.year, artist: a.artist, songCount: a._count.songs }), (a) => ({ id: a.id, v: a.title }));
  }

  /** Album page: tracks in disc/track order (albums are bounded, so no pagination). */
  async getAlbum(userId: string, id: string) {
    const a = await this.prisma.album.findFirst({ where: { id, ownerId: userId }, include: { artist: { select: { id: true, name: true } } } });
    if (!a) throw new NotFoundException('Album not found');
    const songs = await this.prisma.song.findMany({
      where: { ownerId: userId, albumId: id },
      orderBy: [{ discNumber: 'asc' }, { trackNumber: 'asc' }, { title: 'asc' }],
      include: songInclude,
      take: 1000,
    });
    const favs = await this.favoriteSet(userId, songs.map((s) => s.id));
    return { id: a.id, title: a.title, year: a.year, artist: a.artist, songs: songs.map((s) => toSongDto(s, favs)) };
  }

  async listGenres(userId: string) {
    const rows = await this.prisma.genre.findMany({
      where: { ownerId: userId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, _count: { select: { songs: true } } },
      take: 500,
    });
    return rows.map((g) => ({ id: g.id, name: g.name, songCount: g._count.songs }));
  }

  /** Signed artwork URL for a song (falls back to its album's artwork). */
  async artworkUrl(userId: string, id: string): Promise<{ url: string } | null> {
    const s = await this.prisma.song.findFirst({
      where: { id, ownerId: userId },
      select: { artwork: true, album: { select: { artwork: true } } },
    });
    if (!s) throw new NotFoundException('Song not found');
    const file = s.artwork ?? s.album?.artwork;
    if (!file) throw new NotFoundException('No artwork');
    return { url: await this.storage.presignGet(file.storageKey, 3600) };
  }

  private async owned(userId: string, id: string): Promise<SongRow> {
    const s = await this.prisma.song.findFirst({ where: { id, ownerId: userId }, include: songInclude });
    if (!s) throw new NotFoundException('Song not found');
    return s;
  }

  private async favoriteSet(userId: string, songIds: string[]): Promise<Set<string>> {
    if (!songIds.length) return new Set();
    const favs = await this.prisma.favorite.findMany({ where: { userId, songId: { in: songIds } }, select: { songId: true } });
    return new Set(favs.map((f) => f.songId).filter((x): x is string => !!x));
  }

  private async upsertArtist(ownerId: string, name: string): Promise<string> {
    const a = await this.prisma.artist.upsert({
      where: { ownerId_name: { ownerId, name } },
      update: {},
      create: { id: uuidv7(), ownerId, name, sortName: sortName(name) },
    });
    return a.id;
  }

  private async upsertAlbum(ownerId: string, artistId: string | null, title: string): Promise<string> {
    const existing = await this.prisma.album.findFirst({ where: { ownerId, artistId, title } });
    if (existing) return existing.id;
    return (await this.prisma.album.create({ data: { id: uuidv7(), ownerId, artistId, title } })).id;
  }

  private async upsertGenre(ownerId: string, name: string): Promise<string> {
    const g = await this.prisma.genre.upsert({
      where: { ownerId_name: { ownerId, name } },
      update: {},
      create: { id: uuidv7(), ownerId, name },
    });
    return g.id;
  }
}
