'use client';
import { usePlayer } from '@/stores/player';
import { formatDuration } from '@/lib/media';
import styles from './PlayerBar.module.css';

export function PlayerBar() {
  const { queue, currentIndex, isPlaying, volume, shuffle, repeat, position, duration } = usePlayer();
  const { toggle, next, prev, setVolume, toggleShuffle, cycleRepeat, seek } = usePlayer.getState();
  const track = queue[currentIndex];
  const disabled = !track;

  return (
    <footer className={styles.bar} aria-label="Player">
      <div className={styles.info}>
        {track ? (
          <>
            <div className={styles.title}>{track.title}</div>
            <div className={styles.artist}>{track.artist ?? 'Unknown artist'}</div>
          </>
        ) : (
          <div className={styles.artist}>Nothing playing</div>
        )}
      </div>
      <div className={styles.controls}>
        <button onClick={toggleShuffle} aria-pressed={shuffle} aria-label="Shuffle" className={shuffle ? styles.on : ''}>⤮</button>
        <button onClick={prev} disabled={disabled} aria-label="Previous">⏮</button>
        <button onClick={toggle} disabled={disabled} aria-label={isPlaying ? 'Pause' : 'Play'} className={styles.play}>{isPlaying ? '⏸' : '▶'}</button>
        <button onClick={next} disabled={disabled} aria-label="Next">⏭</button>
        <button onClick={cycleRepeat} aria-label={`Repeat ${repeat}`} className={repeat !== 'OFF' ? styles.on : ''}>
          {repeat === 'ONE' ? '🔂' : '🔁'}
        </button>
      </div>
      <div className={styles.seek}>
        <span className={styles.time}>{formatDuration(position * 1000)}</span>
        <input
          type="range"
          min={0}
          max={duration || (track?.durationMs ?? 0) / 1000 || 0}
          step={1}
          value={Math.min(position, duration || position)}
          onChange={(e) => seek(Number(e.target.value))}
          disabled={disabled}
          aria-label="Seek"
          aria-valuetext={`${formatDuration(position * 1000)} of ${formatDuration((duration || 0) * 1000)}`}
        />
        <span className={styles.time}>{formatDuration((duration || 0) * 1000 || track?.durationMs)}</span>
      </div>
      <div className={styles.volume}>
        <input type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => setVolume(Number(e.target.value))} aria-label="Volume" />
      </div>
    </footer>
  );
}
