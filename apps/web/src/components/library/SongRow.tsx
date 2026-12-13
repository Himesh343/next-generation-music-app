'use client';
import type { SongDto } from '@resonate/shared';
import { formatDuration } from '@/lib/media';
import styles from './library.module.css';

interface Props {
  song: SongDto;
  index: number;
  top: number;
  height: number;
  active: boolean;
  onPlay: (index: number) => void;
  onToggleFavorite: (song: SongDto) => void;
}

export function SongRow({ song, index, top, height, active, onPlay, onToggleFavorite }: Props) {
  const ready = song.status === 'READY';
  return (
    <div
      role="row"
      aria-rowindex={index + 1}
      aria-current={active ? 'true' : undefined}
      tabIndex={0}
      className={styles.row}
      style={{ transform: `translateY(${top}px)`, height }}
      onDoubleClick={() => ready && onPlay(index)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && ready && e.target === e.currentTarget) onPlay(index);
      }}
    >
      <div role="gridcell">
        <button type="button" className={styles.iconBtn} onClick={() => onPlay(index)} disabled={!ready} aria-label={`Play ${song.title}`}>
          {active ? '♪' : '▶'}
        </button>
      </div>
      <div role="gridcell" className={styles.cell}>
        {song.title}
        {!ready && <span className={styles.badge}>{song.status.toLowerCase()}</span>}
        <div className={`${styles.muted} ${styles.cell}`}>{song.artist?.name ?? 'Unknown artist'}</div>
      </div>
      <div role="gridcell" className={`${styles.cell} ${styles.muted} ${styles.hideSm}`}>{song.artist?.name ?? '—'}</div>
      <div role="gridcell" className={`${styles.cell} ${styles.muted} ${styles.hideSm}`}>{song.album?.title ?? '—'}</div>
      <div role="gridcell" className={styles.muted}>{formatDuration(song.durationMs)}</div>
      <div role="gridcell">
        <button
          type="button"
          className={`${styles.iconBtn} ${song.isFavorite ? styles.fav : ''}`}
          onClick={() => onToggleFavorite(song)}
          aria-pressed={song.isFavorite}
          aria-label={song.isFavorite ? `Remove ${song.title} from favorites` : `Add ${song.title} to favorites`}
        >
          {song.isFavorite ? '♥' : '♡'}
        </button>
      </div>
    </div>
  );
}
