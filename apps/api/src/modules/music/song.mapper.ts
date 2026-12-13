import type { Prisma } from '@prisma/client';
import type { SongDto } from '@resonate/shared';

export const songInclude = {
  artist: { select: { id: true, name: true } },
  album: { select: { id: true, title: true } },
  genre: { select: { name: true } },
} satisfies Prisma.SongInclude;

export type SongRow = Prisma.SongGetPayload<{ include: typeof songInclude }>;

/** artworkUrl is resolved lazily by clients via /stream (signed); never a raw storage URL. */
export function toSongDto(s: SongRow, favoriteIds: Set<string>): SongDto {
  return {
    id: s.id,
    title: s.title,
    artist: s.artist,
    album: s.album,
    genre: s.genre?.name ?? null,
    durationMs: s.durationMs,
    year: s.year,
    artworkUrl: s.artworkId ? `/api/v1/stream/songs/${s.id}/artwork` : null,
    status: s.status,
    isFavorite: favoriteIds.has(s.id),
    createdAt: s.createdAt.toISOString(),
  };
}
