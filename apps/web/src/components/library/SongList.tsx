'use client';
import { useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { SongDto } from '@resonate/shared';
import { usePlayer } from '@/stores/player';
import { SongRow } from './SongRow';
import styles from './library.module.css';

const ROW_H = 56;

interface Props {
  songs: SongDto[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  onPlay: (index: number) => void;
  onToggleFavorite: (song: SongDto) => void;
}

export function SongList({ songs, hasNextPage, isFetchingNextPage, fetchNextPage, onPlay, onToggleFavorite }: Props) {
  const parentRef = useRef<HTMLDivElement>(null);
  const currentId = usePlayer((s) => s.queue[s.currentIndex]?.id);
  const v = useVirtualizer({ count: songs.length, getScrollElement: () => parentRef.current, estimateSize: () => ROW_H, overscan: 10 });
  const items = v.getVirtualItems();
  const lastIndex = items.at(-1)?.index ?? -1;

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && lastIndex >= songs.length - 15) fetchNextPage();
  }, [lastIndex, songs.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div ref={parentRef} className={styles.scroller} role="grid" aria-label="Songs" aria-rowcount={hasNextPage ? -1 : songs.length}>
      <div style={{ height: v.getTotalSize(), position: 'relative' }} role="rowgroup">
        {items.map((it) => {
          const song = songs[it.index];
          if (!song) return null;
          return (
            <SongRow
              key={song.id}
              song={song}
              index={it.index}
              top={it.start}
              height={ROW_H}
              active={song.id === currentId}
              onPlay={onPlay}
              onToggleFavorite={onToggleFavorite}
            />
          );
        })}
      </div>
      {isFetchingNextPage && <div className={`${styles.footer} ${styles.muted}`} aria-live="polite">Loading more…</div>}
    </div>
  );
}
