/** Accepted upload formats. Validated by MIME type AND extension on the API. */
export const AUDIO_FORMATS = {
  'audio/mpeg': ['.mp3'],
  'audio/flac': ['.flac'],
  'audio/x-flac': ['.flac'],
  'audio/wav': ['.wav'],
  'audio/x-wav': ['.wav'],
  'audio/aac': ['.aac'],
  'audio/mp4': ['.m4a'],
  'audio/x-m4a': ['.m4a'],
  'audio/ogg': ['.ogg', '.oga'],
  'audio/opus': ['.opus'],
} as const;

export const VIDEO_FORMATS = {
  'video/mp4': ['.mp4', '.m4v'],
  'video/quicktime': ['.mov'],
  'video/webm': ['.webm'],
  'video/x-matroska': ['.mkv'],
} as const;

export const MAX_AUDIO_BYTES = 500 * 1024 * 1024; // 500 MiB
export const MAX_VIDEO_BYTES = 10 * 1024 * 1024 * 1024; // 10 GiB
export const MULTIPART_THRESHOLD_BYTES = 64 * 1024 * 1024;
export const MULTIPART_PART_BYTES = 16 * 1024 * 1024;

export type ProcessingStatus = 'PENDING' | 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED';

export interface SongDto {
  id: string;
  title: string;
  artist: { id: string; name: string } | null;
  album: { id: string; title: string } | null;
  genre: string | null;
  durationMs: number;
  year: number | null;
  artworkUrl: string | null;
  status: ProcessingStatus;
  isFavorite: boolean;
  createdAt: string;
}
