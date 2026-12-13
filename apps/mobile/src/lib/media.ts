import type { SongDto } from '@resonate/shared';
import type { Track } from '../stores/player';
import { request, requestEnvelope } from './api';

export type SongSort = 'recent' | 'title' | 'played';
export interface PageMeta { nextCursor: string | null; limit: number }
export interface SongsPage { items: SongDto[]; nextCursor: string | null }

export interface SearchSong { id: string; title: string; artist: string | null; album: string | null; durationMs: number }
export interface SearchResults {
  songs: SearchSong[];
  artists: { id: string; name: string }[];
  albums: { id: string; title: string; artist: string | null }[];
}
export interface StreamInfo { url: string; mimeType: string; expiresAt: string }

export async function fetchSongsPage(params: { sort: SongSort; cursor?: string | null; limit?: number }): Promise<SongsPage> {
  const q = new URLSearchParams({ limit: String(params.limit ?? 50), sort: params.sort });
  if (params.cursor) q.set('cursor', params.cursor);
  const r = await requestEnvelope<SongDto[], PageMeta>(`/songs?${q}`);
  return { items: r.data ?? [], nextCursor: r.meta?.nextCursor ?? null };
}

export async function search(query: string): Promise<SearchResults> {
  const r = await request<SearchResults>(`/search?q=${encodeURIComponent(query)}&type=all`);
  return { songs: r?.songs ?? [], artists: r?.artists ?? [], albums: r?.albums ?? [] };
}

export function setFavorite(songId: string, favorite: boolean): Promise<unknown> {
  return request(`/favorites/songs/${encodeURIComponent(songId)}`, { method: favorite ? 'PUT' : 'DELETE' });
}

export function fetchRecentSongs(): Promise<SongDto[]> {
  return request<SongDto[]>('/history/recent-songs').then((r) => r ?? []);
}

const streamCache = new Map<string, { info: StreamInfo; validUntil: number }>();
/** Signed stream URL, cached until 60s before it expires. */
export async function getStreamUrl(songId: string): Promise<StreamInfo> {
  const hit = streamCache.get(songId);
  if (hit && hit.validUntil > Date.now()) return hit.info;
  const info = await request<StreamInfo>(`/stream/songs/${encodeURIComponent(songId)}`);
  streamCache.set(songId, { info, validUntil: new Date(info.expiresAt).getTime() - 60_000 });
  return info;
}

export const songToTrack = (s: SongDto): Track => ({
  id: s.id, title: s.title, artist: s.artist?.name ?? 'Unknown artist', artworkUrl: s.artworkUrl, durationMs: s.durationMs,
});
export const searchSongToTrack = (s: SearchSong): Track => ({
  id: s.id, title: s.title, artist: s.artist ?? 'Unknown artist', durationMs: s.durationMs,
});

export function formatDuration(ms: number): string {
  const t = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
export function formatBytes(input: number | string | null | undefined): string {
  let n = Number(input ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
