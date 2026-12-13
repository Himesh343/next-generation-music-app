import { EmptyState } from '@/components/EmptyState';

export default function Page() {
  return (
    <>
      <h1>Library</h1>
      <EmptyState title="Your library is empty">Songs, albums and playlists you upload will appear here.</EmptyState>
    </>
  );
}
