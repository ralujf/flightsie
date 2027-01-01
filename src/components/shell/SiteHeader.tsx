'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from './Logo';
import styles from './SiteHeader.module.css';

const NAV = [
  { href: '/', label: 'Nearby', match: (p: string) => p === '/' || p.startsWith('/flight/') },
  { href: '/places', label: 'Places', match: (p: string) => p.startsWith('/places') },
  { href: '/history', label: 'History', match: (p: string) => p.startsWith('/history') },
  { href: '/about', label: 'About', match: (p: string) => p.startsWith('/about') },
];

export function SiteHeader() {
  const pathname = usePathname() || '/';
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Logo />
        <nav className={styles.nav} aria-label="Primary">
          {NAV.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.link} ${active ? styles.active : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            );
          })}
          <Link
            href="/settings"
            className={`${styles.iconLink} ${pathname.startsWith('/settings') ? styles.active : ''}`}
            aria-label="Settings"
            aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
            title="Settings"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.08A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.54 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.08A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.54h.08A1.7 1.7 0 0 0 10.1 3V3a2 2 0 1 1 4 0v.08a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.46 9v.08A1.7 1.7 0 0 0 21 10.1h.08a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 1.03Z" />
            </svg>
          </Link>
        </nav>
      </div>
    </header>
  );
}
