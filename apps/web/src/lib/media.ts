import type { SongDto } from '@resonate/shared';
import { apiEnvelope, apiRequest } from './api';
import type { Track } from '@/stores/player';

export type SongSort = 'recent' | 'title' | 'played';

export interface SongPage {
  songs: SongDto[];
  nextCursor: string | null;
}

export interface SearchResult {
  songs: { id: string; title: string; artist: string | null; album: string | null; durationMs: number }[];
  artists: { id: string; name: string }[];
  albums: { id: string; title: string; artist: string | null }[];
}

export interface StreamInfo {
  url: string;
  mimeType: string;
  expiresAt: string;
}

export const mediaApi = {
  async songs(params: { sort: SongSort; cursor?: string | null; limit?: number }): Promise<SongPage> {
    const q = new URLSearchParams({ limit: String(params.limit ?? 50), sort: params.sort });
    if (params.cursor) q.set('cursor', params.cursor);
    const env = await apiEnvelope<SongDto[]>(`/songs?${q.toString()}`);
    return { songs: env.data ?? [], nextCursor: env.meta?.nextCursor ?? null };
  },
  search: (q: string) => apiRequest<SearchResult>(`/search?q=${encodeURIComponent(q)}&type=all`),
  stream: (id: string) => apiRequest<StreamInfo>(`/stream/songs/${encodeURIComponent(id)}`),
  setFavorite: (songId: string, fav: boolean) =>
    apiRequest<unknown>(`/favorites/songs/${encodeURIComponent(songId)}`, { method: fav ? 'PUT' : 'DELETE' }),
  history: (songId: string, playedMs: number, completed: boolean) =>
    apiRequest<unknown>('/history', { method: 'POST', body: { songId, playedMs: Math.round(playedMs), completed } }),
};

export function formatDuration(ms: number | undefined | null): string {
  if (!ms || !Number.isFinite(ms) || ms < 0) return '0:00';
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function songToTrack(s: SongDto): Track {
  return { id: s.id, title: s.title, artist: s.artist?.name ?? null, durationMs: s.durationMs };
}

/** Signed-URL cache: entries are valid until expiresAt minus a safety margin. */
export const STREAM_MARGIN_MS = 60_000;

export function createStreamCache(fetcher: (id: string) => Promise<StreamInfo>, now: () => number = Date.now) {
  const cache = new Map<string, { url: string; validUntil: number }>();
  return {
    peek(id: string): string | null {
      const e = cache.get(id);
      if (!e) return null;
      if (now() >= e.validUntil) {
        cache.delete(id);
        return null;
      }
      return e.url;
    },
    async resolve(id: string): Promise<string> {
      const hit = this.peek(id);
      if (hit) return hit;
      const info = await fetcher(id);
      cache.set(id, { url: info.url, validUntil: new Date(info.expiresAt).getTime() - STREAM_MARGIN_MS });
      return info.url;
    },
  };
}

/** History is reported once per play: at 30s of playback, or when the track ends. */
export const HISTORY_THRESHOLD_MS = 30_000;

export function shouldReportHistory(state: { reported: boolean; playedMs: number; ended: boolean }): boolean {
  if (state.reported) return false;
  return state.ended || state.playedMs >= HISTORY_THRESHOLD_MS;
}
