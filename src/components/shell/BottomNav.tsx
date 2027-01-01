'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './BottomNav.module.css';

const ITEMS = [
  {
    href: '/',
    label: 'Nearby',
    match: (p: string) => p === '/' || p.startsWith('/flight/'),
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3.2c.8 0 1.5.7 1.5 1.5v4l7.3 4.2v1.7l-7.3-2.2v3.9l2.2 1.7v1.2L12 18.1l-3.7 1.1v-1.2l2.2-1.7v-3.9l-7.3 2.2v-1.7l7.3-4.2v-4c0-.8.7-1.5 1.5-1.5Z" />
      </svg>
    ),
  },
  {
    href: '/places',
    label: 'Places',
    match: (p: string) => p.startsWith('/places'),
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 21s6.5-5.4 6.5-10.4A6.5 6.5 0 0 0 5.5 10.6C5.5 15.6 12 21 12 21Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="10.5" r="2.3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    href: '/history',
    label: 'History',
    match: (p: string) => p.startsWith('/history'),
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.8v3.6h3.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M12 8v4.4l2.9 1.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: '/settings',
    label: 'Settings',
    match: (p: string) => p.startsWith('/settings'),
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="12" r="3.2" />
        <path d="M19.4 12a7.4 7.4 0 0 0-.1-1.2l2-1.5-1.8-3.1-2.3.9a7.5 7.5 0 0 0-2.1-1.2L14.7 3h-3.6l-.4 2.9a7.5 7.5 0 0 0-2.1 1.2l-2.3-.9-1.8 3.1 2 1.5a7.4 7.4 0 0 0 0 2.4l-2 1.5 1.8 3.1 2.3-.9a7.5 7.5 0 0 0 2.1 1.2l.4 2.9h3.6l.4-2.9a7.5 7.5 0 0 0 2.1-1.2l2.3.9 1.8-3.1-2-1.5c.06-.4.1-.8.1-1.2Z" />
      </svg>
    ),
  },
];

export function BottomNav() {
  const pathname = usePathname() || '/';
  return (
    <nav className={styles.nav} aria-label="Mobile navigation">
      {ITEMS.map((item) => {
        const active = item.match(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`${styles.item} ${active ? styles.active : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <span className={styles.icon}>{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
