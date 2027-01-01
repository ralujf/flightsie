import Link from 'next/link';
import styles from './not-found.module.css';

export default function NotFound() {
  return (
    <div className={`page ${styles.wrap}`}>
      <div className={styles.card}>
        <span className={styles.code} aria-hidden="true">404</span>
        <span className="eyebrow">Off the route</span>
        <h1 className={styles.title}>This page isn&apos;t on the flight plan.</h1>
        <p className={styles.copy}>
          The link may be old, mistyped, or point to a flight that is no longer available. Head back to the nearby map to see
          what&apos;s overhead now.
        </p>
        <div className={styles.actions}>
          <Link href="/" className="btn btnPrimary">
            See nearby flights
          </Link>
          <Link href="/history" className="btn">
            Viewed-flight history
          </Link>
        </div>
      </div>
    </div>
  );
}
