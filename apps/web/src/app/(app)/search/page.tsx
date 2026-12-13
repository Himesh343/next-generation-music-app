'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '@/components/EmptyState';
import { formatDuration, mediaApi, type SearchResult } from '@/lib/media';
import { usePlayer } from '@/stores/player';
import styles from './search.module.css';

export default function SearchPage() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const id = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(id);
  }, [input]);

  const r = useQuery({ queryKey: ['search', query], queryFn: () => mediaApi.search(query), enabled: query.length > 0 });

  return (
    <>
      <h1>Search</h1>
      <input
        className={styles.input}
        type="search"
        placeholder="Search songs, artists, albums"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        aria-label="Search"
      />
      {!query ? (
        <EmptyState title="Search your library">Find songs, artists and albums.</EmptyState>
      ) : r.isPending ? (
        <p className={styles.muted} aria-live="polite">Searching…</p>
      ) : r.isError ? (
        <p role="alert" className={styles.error}>
          Search failed: {r.error.message}{' '}
          <button type="button" className={styles.item} onClick={() => void r.refetch()}>Retry</button>
        </p>
      ) : (
        <Results data={r.data} query={query} />
      )}
    </>
  );
}

function Results({ data, query }: { data: SearchResult; query: string }) {
  const songs = data.songs ?? [];
  const artists = data.artists ?? [];
  const albums = data.albums ?? [];
  if (!songs.length && !artists.length && !albums.length) {
    return <EmptyState title={`No results for “${query}”`}>Try a different search.</EmptyState>;
  }
  const play = (i: number) =>
    usePlayer.getState().setQueue(
      songs.map((s) => ({ id: s.id, title: s.title, artist: s.artist, durationMs: s.durationMs })),
      i,
    );
  return (
    <div aria-live="polite">
      {songs.length > 0 && (
        <section aria-labelledby="sr-songs" className={styles.group}>
          <h2 id="sr-songs">Songs</h2>
          <ul className={styles.list}>
            {songs.map((s, i) => (
              <li key={s.id}>
                <button type="button" className={styles.item} onClick={() => play(i)} aria-label={`Play ${s.title}`}>
                  <span>{s.title}</span>
                  <span className={styles.muted}>{[s.artist, s.album].filter(Boolean).join(' · ')}</span>
                  <span className={styles.muted}>{formatDuration(s.durationMs)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {artists.length > 0 && (
        <section aria-labelledby="sr-artists" className={styles.group}>
          <h2 id="sr-artists">Artists</h2>
          <ul className={styles.list}>
            {artists.map((a) => <li key={a.id} className={styles.static}>{a.name}</li>)}
          </ul>
        </section>
      )}
      {albums.length > 0 && (
        <section aria-labelledby="sr-albums" className={styles.group}>
          <h2 id="sr-albums">Albums</h2>
          <ul className={styles.list}>
            {albums.map((a) => (
              <li key={a.id} className={styles.static}>
                {a.title} <span className={styles.muted}>{a.artist ?? ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
