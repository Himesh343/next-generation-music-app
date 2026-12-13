import { EmptyState } from '@/components/EmptyState';

export default function HomePage() {
  return (
    <>
      <h1>Welcome to Resonate</h1>
      <p>Your personal music and video streaming app.</p>
      <h2>Recently played</h2>
      <EmptyState title="Nothing played yet">Songs you play will show up here.</EmptyState>
      <br />
      <h2>Your playlists</h2>
      <EmptyState title="No playlists yet">Create playlists once your library has music.</EmptyState>
    </>
  );
}
