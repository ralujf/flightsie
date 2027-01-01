import Link from 'next/link';
import type { ReactNode } from 'react';
import { BackToNearby } from './BackToNearby';
import styles from './FlightDetail.module.css';

/* --------------------------------- Icons --------------------------------- */

export const InvalidIcon = (
  <svg
    viewBox="0 0 24 24"
    width="26"
    height="26"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
    <path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" />
  </svg>
);

export const EndedIcon = (
  <svg
    viewBox="0 0 24 24"
    width="26"
    height="26"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.2 2" />
  </svg>
);

export const UnavailableIcon = (
  <svg
    viewBox="0 0 24 24"
    width="26"
    height="26"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 3l18 18" />
    <path d="M8.5 16.5a5 5 0 0 1 7 0" />
    <path d="M5 13a10 10 0 0 1 3-2.1" />
    <path d="M19 13a10 10 0 0 0-5.4-2.8" />
    <path d="M2 9.5a15 15 0 0 1 3.4-2.4" />
    <path d="M22 9.5a15 15 0 0 0-12.8-3" />
    <circle cx="12" cy="20" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

/* ------------------------------- Skeleton -------------------------------- */

/** Loading placeholder shown while state hydrates or the first response is pending. */
export function FlightLoadingSkeleton() {
  return (
    <div className={`page ${styles.detailPage}`} aria-busy="true">
      <span className="visuallyHidden" role="status">
        Loading flight details…
      </span>
      <div className={styles.topBar} aria-hidden="true">
        <div className={styles.topBarRow}>
          <span className={`${styles.sk} ${styles.skBack}`} />
          <span className={styles.shareBox}>
            <span className={`${styles.sk} ${styles.skShare}`} />
          </span>
        </div>
      </div>
      <div className={styles.hero} aria-hidden="true">
        <span className={`${styles.sk} ${styles.skEyebrow}`} />
        <span className={`${styles.sk} ${styles.skTitle}`} />
        <span className={`${styles.sk} ${styles.skSub}`} />
        <div className={styles.skBadges}>
          <span className={`${styles.sk} ${styles.skBadge}`} />
          <span className={`${styles.sk} ${styles.skBadge}`} />
          <span className={`${styles.sk} ${styles.skBadgeWide}`} />
        </div>
      </div>
      <div className={styles.heroGrid} aria-hidden="true">
        <div className={styles.viewerCard}>
          <div className={`${styles.sk} ${styles.skViewer}`} />
          <div className={styles.skMeta}>
            <span className={`${styles.sk} ${styles.skBar} ${styles.skMetaTitle}`} />
            <span className={`${styles.sk} ${styles.skBar} ${styles.skMetaLine}`} />
          </div>
        </div>
        <div className={styles.summaryCard}>
          <span className={`${styles.sk} ${styles.skBar} ${styles.skMetaTitle}`} />
          <div className={styles.skTileGrid}>
            <span className={`${styles.sk} ${styles.skTile}`} />
            <span className={`${styles.sk} ${styles.skTile}`} />
            <span className={`${styles.sk} ${styles.skTile}`} />
            <span className={`${styles.sk} ${styles.skTile}`} />
          </div>
        </div>
      </div>
      <div className={styles.cardsGrid} aria-hidden="true">
        <div className={`${styles.sk} ${styles.skCard} ${styles.spanFull}`} />
        <div className={`${styles.sk} ${styles.skCard} ${styles.spanFull}`} />
        <div className={`${styles.sk} ${styles.skCard}`} />
        <div className={`${styles.sk} ${styles.skCard}`} />
      </div>
    </div>
  );
}

/* ----------------------------- Message states ---------------------------- */

interface FlightMessageStateProps {
  tone: 'neutral' | 'warm' | 'danger';
  icon: ReactNode;
  title: string;
  children: ReactNode;
  actions: ReactNode;
}

/** Shared shell for invalid / ended / feed-unavailable states. */
export function FlightMessageState({ tone, icon, title, children, actions }: FlightMessageStateProps) {
  const iconTone =
    tone === 'warm' ? styles.stateIconWarm : tone === 'danger' ? styles.stateIconDanger : '';
  return (
    <div className={`page ${styles.detailPage}`}>
      <div className={styles.statePage}>
        <div className={styles.stateTop}>
          <BackToNearby />
        </div>
        <section className={styles.stateCard} aria-labelledby="flight-state-title">
          <div className={`${styles.stateIcon} ${iconTone}`} aria-hidden="true">
            {icon}
          </div>
          <p className={styles.eyebrow}>Flight detail</p>
          <h1 id="flight-state-title" className={styles.stateTitle}>
            {title}
          </h1>
          <div className={styles.stateBody}>{children}</div>
          <div className={styles.stateActions}>{actions}</div>
        </section>
      </div>
    </div>
  );
}

function clipForDisplay(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > 24 ? `${trimmed.slice(0, 24)}…` : trimmed;
}

/** Invalid hex in the URL — rendered without any network request. */
export function InvalidFlightState({
  rawHex,
  message,
}: {
  rawHex?: string | null;
  message?: string | null;
}) {
  const shown = clipForDisplay(rawHex);
  return (
    <FlightMessageState
      tone="neutral"
      icon={InvalidIcon}
      title="Invalid flight address"
      actions={
        <>
          <Link href="/" className="btn btnPrimary">
            Back to nearby
          </Link>
          <Link href="/history" className="btn">
            View history
          </Link>
        </>
      }
    >
      <p className={styles.stateText}>
        This link doesn’t contain a valid ICAO24 aircraft address. A flight address is six
        hexadecimal characters, for example <span className={styles.stateHex}>3c6444</span>.
      </p>
      {shown ? (
        <p className={styles.stateDetail}>
          Address in link: <span className={styles.stateHex}>{shown}</span>
        </p>
      ) : null}
      {message ? <p className={styles.stateDetail}>Details: {message}</p> : null}
    </FlightMessageState>
  );
}
