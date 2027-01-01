'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import styles from './FlightDetail.module.css';

interface BackToNearbyProps {
  /** Optional extra class names appended to the pill styling. */
  className?: string;
  /** When true, render as a plain text link instead of a pill (used in footers). */
  plain?: boolean;
}

/**
 * Back control for the flight detail page.
 * Renders a real link to "/" so it works without JS and for middle-click/new-tab,
 * but uses router.back() when there is in-app history to return to.
 */
export function BackToNearby({ className, plain = false }: BackToNearbyProps) {
  const router = useRouter();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      event.preventDefault();
      router.back();
    }
  }

  const classes = [plain ? styles.linkAccent : styles.backLink, className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <Link href="/" onClick={handleClick} className={classes} aria-label="Back to nearby flights">
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M15 18l-6-6 6-6" />
      </svg>
      <span>Back to nearby</span>
    </Link>
  );
}
