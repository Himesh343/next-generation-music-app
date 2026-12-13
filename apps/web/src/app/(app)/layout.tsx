import type { ReactNode } from 'react';
import { Sidebar } from '@/components/Sidebar';
import { PlayerBar } from '@/components/PlayerBar';
import { AudioEngine } from '@/components/AudioEngine';
import styles from './shell.module.css';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <Sidebar />
      <main className={styles.main}>{children}</main>
      <PlayerBar />
      <AudioEngine />
    </div>
  );
}
