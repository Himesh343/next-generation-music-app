import { EmptyState } from '@/components/EmptyState';

export default function Page() {
  return (
    <>
      <h1>Settings</h1>
      <EmptyState title="No settings yet">Account and playback preferences will appear here.</EmptyState>
    </>
  );
}
