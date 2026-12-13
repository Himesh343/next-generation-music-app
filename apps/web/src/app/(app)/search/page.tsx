'use client';
import { useEffect, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import styles from './search.module.css';

export default function SearchPage() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const id = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(id);
  }, [input]);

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
      {query ? (
        <EmptyState title={`No results for “${query}”`}>Search is coming in Phase 5. Nothing is searched yet.</EmptyState>
      ) : (
        <EmptyState title="Search your library">Search is coming in Phase 5.</EmptyState>
      )}
    </>
  );
}
