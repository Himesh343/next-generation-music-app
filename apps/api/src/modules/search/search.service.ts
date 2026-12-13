import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface SearchResults {
  songs: { id: string; title: string; artist: string | null; album: string | null; durationMs: number }[];
  artists: { id: string; name: string }[];
  albums: { id: string; title: string; artist: string | null }[];
  genres: { id: string; name: string }[];
  videos: { id: string; title: string; durationMs: number }[];
}

/**
 * ILIKE '%q%' over pg_trgm GIN indexes: substring search stays index-backed at 10k+ rows.
 * Songs match on title, filename, artist, album or genre. Exact-prefix hits rank first.
 */
@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(userId: string, raw: string, type: string, limit: number): Promise<SearchResults> {
    const q = raw.replace(/[\\%_]/g, (m) => `\\${m}`);
    const like = `%${q}%`;
    const prefix = `${q}%`;
    const want = (t: string) => type === 'all' || type === t;
    const empty: never[] = [];

    const [songs, artists, albums, genres, videos] = await Promise.all([
      want('songs')
        ? this.prisma.$queryRaw<SearchResults['songs']>(Prisma.sql`
            SELECT s.id, s.title, ar.name AS artist, al.title AS album, s.duration_ms AS "durationMs"
            FROM songs s
            LEFT JOIN artists ar ON ar.id = s.artist_id
            LEFT JOIN albums al ON al.id = s.album_id
            LEFT JOIN genres g ON g.id = s.genre_id
            WHERE s.owner_id = ${userId}::uuid
              AND (s.title ILIKE ${like} OR s.original_filename ILIKE ${like} OR ar.name ILIKE ${like}
                   OR al.title ILIKE ${like} OR g.name ILIKE ${like})
            ORDER BY (s.title ILIKE ${prefix}) DESC, s.play_count DESC, s.title ASC
            LIMIT ${limit}`)
        : empty,
      want('artists')
        ? this.prisma.artist.findMany({ where: { ownerId: userId, name: { contains: raw, mode: 'insensitive' } }, select: { id: true, name: true }, orderBy: { sortName: 'asc' }, take: limit })
        : empty,
      want('albums')
        ? this.prisma.album
            .findMany({ where: { ownerId: userId, title: { contains: raw, mode: 'insensitive' } }, include: { artist: { select: { name: true } } }, orderBy: { title: 'asc' }, take: limit })
            .then((r) => r.map((a) => ({ id: a.id, title: a.title, artist: a.artist?.name ?? null })))
        : empty,
      want('genres')
        ? this.prisma.genre.findMany({ where: { ownerId: userId, name: { contains: raw, mode: 'insensitive' } }, select: { id: true, name: true }, take: limit })
        : empty,
      want('videos')
        ? this.prisma.video.findMany({ where: { ownerId: userId, title: { contains: raw, mode: 'insensitive' } }, select: { id: true, title: true, durationMs: true }, orderBy: { title: 'asc' }, take: limit })
        : empty,
    ]);
    return { songs, artists, albums, genres, videos };
  }
}
