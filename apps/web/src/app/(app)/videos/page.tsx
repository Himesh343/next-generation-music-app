import { EmptyState } from '@/components/EmptyState';

export default function Page() {
  return (
    <>
      <h1>Videos</h1>
      <EmptyState title="No videos yet">Videos you upload will appear here once video support lands.</EmptyState>
    </>
  );
}
