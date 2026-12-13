'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { SongDto } from '@resonate/shared';
import { EmptyState } from '@/components/EmptyState';
import { SongList } from '@/components/library/SongList';
import styles from '@/components/library/library.module.css';
import { mediaApi, songToTrack, type SongPage, type SongSort } from '@/lib/media';
import { usePlayer } from '@/stores/player';

const SORTS: { value: SongSort; label: string }[] = [
  { value: 'recent', label: 'Recently added' },
  { value: 'title', label: 'Title' },
  { value: 'played', label: 'Recently played' },
];

export default function LibraryPage() {
  const [sort, setSort] = useState<SongSort>('recent');
  const qc = useQueryClient();
  const key = ['songs', sort] as const;
  const q = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => mediaApi.songs({ sort, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const songs = q.data?.pages.flatMap((p) => p.songs) ?? [];

  const fav = useMutation({
    mutationFn: (s: SongDto) => mediaApi.setFavorite(s.id, !s.isFavorite),
    onMutate: async (s) => {
      await qc.cancelQueries({ queryKey: ['songs'] });
      const prev = qc.getQueriesData<InfiniteData<SongPage>>({ queryKey: ['songs'] });
      qc.setQueriesData<InfiniteData<SongPage>>({ queryKey: ['songs'] }, (d) =>
        d && {
          ...d,
          pages: d.pages.map((p) => ({ ...p, songs: p.songs.map((x) => (x.id === s.id ? { ...x, isFavorite: !s.isFavorite } : x)) })),
        },
      );
      return { prev };
    },
    onError: (_e, _s, ctx) => ctx?.prev.forEach(([k, d]) => qc.setQueryData(k, d)),
  });

  const play = (index: number) => {
    const playable = songs.map((s, i) => ({ s, i })).filter(({ s }) => s.status === 'READY');
    const start = playable.findIndex(({ i }) => i === index);
    if (start === -1) return;
    usePlayer.getState().setQueue(playable.map(({ s }) => songToTrack(s)), start);
  };

  return (
    <>
      <div className={styles.toolbar}>
        <h1>Library</h1>
        <label>
          <span className={styles.muted}>Sort by </span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SongSort)} aria-label="Sort songs">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </label>
      </div>
      {q.isPending ? (
        <div aria-busy="true" aria-label="Loading songs">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className={styles.skeleton} />)}
        </div>
      ) : q.isError ? (
        <div className={styles.error} role="alert">
          Couldn’t load your library: {q.error.message}
          <button type="button" onClick={() => void q.refetch()}>Retry</button>
        </div>
      ) : songs.length === 0 ? (
        <EmptyState title="Your library is empty">
          <Link href="/upload">Upload music to start your library</Link>
        </EmptyState>
      ) : (
        <SongList
          songs={songs}
          hasNextPage={q.hasNextPage}
          isFetchingNextPage={q.isFetchingNextPage}
          fetchNextPage={() => void q.fetchNextPage()}
          onPlay={play}
          onToggleFavorite={(s) => fav.mutate(s)}
        />
      )}
    </>
  );
}
