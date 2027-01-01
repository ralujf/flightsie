'use client';

import styles from './AircraftViewer.module.css';

export interface AircraftViewerProps {
  typeCode: string | null;
  typeName?: string | null;
  callsign?: string | null;
  operator?: string | null;
  registration?: string | null;
  autoRotateDefault?: boolean;
  className?: string;
}

/**
 * Placeholder replaced by the 3D viewer feature branch.
 * The export name and props contract stay stable for the detail page.
 */
export default function AircraftViewer({
  typeCode,
  typeName,
  operator,
  className,
}: AircraftViewerProps) {
  return (
    <div className={`${styles.placeholder} ${className ?? ''}`} role="img" aria-label="3D aircraft viewer placeholder">
      <div className={styles.art} aria-hidden="true">
        <svg viewBox="0 0 320 140" width="320" height="140">
          <path
            d="M28 78 286 38c14-2 20 4 12 10l-62 36-84 12-38 28-18-2 22-34-76-2c-8 0-12-5-14-8Z"
            fill="rgba(99,210,255,.22)"
            stroke="#63d2ff"
            strokeWidth="1.5"
          />
        </svg>
      </div>
      <p className={styles.title}>{typeName || typeCode || 'Aircraft model'}</p>
      <p className={styles.sub}>
        {operator ? `${operator} · ` : ''}Interactive 3D viewer loads here.
      </p>
    </div>
  );
}
