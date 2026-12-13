'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './Sidebar.module.css';

const NAV = [
  { href: '/home', label: 'Home', icon: '⌂' },
  { href: '/search', label: 'Search', icon: '⌕' },
  { href: '/library', label: 'Library', icon: '♫' },
  { href: '/videos', label: 'Videos', icon: '▶' },
  { href: '/upload', label: 'Upload', icon: '↑' },
  { href: '/settings', label: 'Settings', icon: '⚙' },
];

/** Left sidebar on desktop; becomes a bottom nav under 768px (see CSS). */
export function Sidebar() {
  const pathname = usePathname();
  return (
    <nav className={styles.nav} aria-label="Main">
      <div className={styles.brand}>Resonate</div>
      <ul className={styles.list}>
        {NAV.map((n) => {
          const active = pathname === n.href || pathname.startsWith(`${n.href}/`);
          return (
            <li key={n.href}>
              <Link href={n.href} className={`${styles.link} ${active ? styles.active : ''}`} aria-current={active ? 'page' : undefined}>
                <span className={styles.icon} aria-hidden>{n.icon}</span>
                <span className={styles.label}>{n.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
