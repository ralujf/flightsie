'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import {
  clearAllData,
  exportData,
  updateSettings,
  useAppState,
} from '@/lib/client/store';
import { HISTORY_RETENTION_DAYS, RADIUS_MAX_KM, RADIUS_MIN_KM } from '@/lib/constants';
import styles from './settings.module.css';

export default function SettingsPage() {
  const { places, history, settings, hydrated } = useAppState();
  const [status, setStatus] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const cancelClearRef = useRef<HTMLButtonElement>(null);

  function announce(message: string) {
    setStatus(message);
  }

  function handleExport() {
    try {
      const bundle = exportData();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `flightsie-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      announce('Export downloaded as JSON.');
    } catch {
      announce('Could not create the export in this browser.');
    }
  }

  function handleClearAll() {
    clearAllData();
    setConfirmingClear(false);
    announce('All saved places, viewed-flight history and preferences were removed from this device.');
  }

  return (
    <div className={`page ${styles.page}`}>
      <header className={styles.heading}>
        <span className="eyebrow">Preferences</span>
        <h1 className="displayTitle">Make it yours.</h1>
        <p className="lede">
          Units, time, viewing preferences and the data stored by Flightsie on this device.
        </p>
      </header>

      <div className={styles.grid}>
        <section className={`${styles.card} ${styles.spanTwo}`} aria-labelledby="display-heading">
          <div className={styles.cardHead}>
            <div>
              <h2 id="display-heading" className={styles.cardTitle}>Display &amp; units</h2>
              <p className={styles.cardSub}>These preferences apply immediately and persist on this device.</p>
            </div>
            <span className={styles.cardIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 7h10M4 12h16M4 17h7" strokeLinecap="round" />
                <circle cx="17" cy="7" r="2.2" />
                <circle cx="14" cy="17" r="2.2" />
              </svg>
            </span>
          </div>

          <div className={styles.prefRow}>
            <div className={styles.prefCopy}>
              <span className={styles.prefLabel} id="units-label">Altitude &amp; speed units</span>
              <span className={styles.prefHint}>Aviation shows feet and knots; metric shows metres and km/h.</span>
            </div>
            <div className={styles.segmented} role="group" aria-labelledby="units-label">
              <button
                type="button"
                className={`${styles.segment} ${settings.units === 'aviation' ? styles.segmentActive : ''}`}
                aria-pressed={settings.units === 'aviation'}
                onClick={() => updateSettings({ units: 'aviation' })}
              >
                Aviation
              </button>
              <button
                type="button"
                className={`${styles.segment} ${settings.units === 'metric' ? styles.segmentActive : ''}`}
                aria-pressed={settings.units === 'metric'}
                onClick={() => updateSettings({ units: 'metric' })}
              >
                Metric
              </button>
            </div>
          </div>

          <div className={styles.prefRow}>
            <div className={styles.prefCopy}>
              <span className={styles.prefLabel} id="time-label">Time display</span>
              <span className={styles.prefHint}>Use your device time zone or UTC for timestamps and data age.</span>
            </div>
            <div className={styles.segmented} role="group" aria-labelledby="time-label">
              <button
                type="button"
                className={`${styles.segment} ${settings.timeMode === 'local' ? styles.segmentActive : ''}`}
                aria-pressed={settings.timeMode === 'local'}
                onClick={() => updateSettings({ timeMode: 'local' })}
              >
                Local
              </button>
              <button
                type="button"
                className={`${styles.segment} ${settings.timeMode === 'utc' ? styles.segmentActive : ''}`}
                aria-pressed={settings.timeMode === 'utc'}
                onClick={() => updateSettings({ timeMode: 'utc' })}
              >
                UTC
              </button>
            </div>
          </div>

          <div className={styles.prefRow}>
            <div className={styles.prefCopy}>
              <span className={styles.prefLabel} id="autorotate-label">3D viewer auto-rotate</span>
              <span className={styles.prefHint}>
                Start the aircraft turntable automatically on flight pages. Always off when your device requests reduced motion.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.viewerAutoRotate}
              aria-labelledby="autorotate-label"
              className={`${styles.switch} ${settings.viewerAutoRotate ? styles.switchOn : ''}`}
              onClick={() => updateSettings({ viewerAutoRotate: !settings.viewerAutoRotate })}
            >
              <span className={styles.switchThumb} aria-hidden="true" />
              <span className="visuallyHidden">{settings.viewerAutoRotate ? 'On' : 'Off'}</span>
            </button>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="install-heading">
          <div className={styles.cardHead}>
            <div>
              <h2 id="install-heading" className={styles.cardTitle}>Install on your phone</h2>
              <p className={styles.cardSub}>Flightsie is a PWA — add it to your home screen for a full-screen, app-like launch.</p>
            </div>
            <span className={styles.cardIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
                <path d="M11 18.5h2" />
              </svg>
            </span>
          </div>
          <ul className={styles.installList}>
            <li>
              <span className={styles.osBadge}>Android</span>
              <span>In Chrome or Edge, open the menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</span>
            </li>
            <li>
              <span className={styles.osBadge}>iPhone / iPad</span>
              <span>Open Flightsie in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. On iOS every browser uses WebKit underneath.</span>
            </li>
            <li>
              <span className={styles.osBadge}>Desktop</span>
              <span>Use the install icon in the Chrome or Edge address bar.</span>
            </li>
          </ul>
          <p className={styles.micro}>
            Installed mode needs HTTPS. Live data still needs a connection; without one, the app shell and last cached view stay available.
          </p>
        </section>

        <section className={styles.card} aria-labelledby="data-heading">
          <div className={styles.cardHead}>
            <div>
              <h2 id="data-heading" className={styles.cardTitle}>Data on this device</h2>
              <p className={styles.cardSub}>Everything below lives in this browser unless noted otherwise.</p>
            </div>
            <span className={styles.cardIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8">
                <ellipse cx="12" cy="6" rx="7.5" ry="3" />
                <path d="M4.5 6v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6" />
                <path d="M4.5 12v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6" />
              </svg>
            </span>
          </div>

          <dl className={styles.stats}>
            <div>
              <dt>Saved places</dt>
              <dd>{hydrated ? places.length : '—'}</dd>
            </div>
            <div>
              <dt>Viewed flights</dt>
              <dd>{hydrated ? history.length : '—'}</dd>
            </div>
            <div>
              <dt>Radius range</dt>
              <dd>{RADIUS_MIN_KM}–{RADIUS_MAX_KM} km</dd>
            </div>
            <div>
              <dt>History kept for</dt>
              <dd>{HISTORY_RETENTION_DAYS} days</dd>
            </div>
          </dl>

          <div className={styles.dataActions}>
            <button type="button" className="btn" onClick={handleExport}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12M7.5 10.5 12 15l4.5-4.5M5 20h14" />
              </svg>
              Export data (JSON)
            </button>
            <button
              type="button"
              className="btn btnDanger"
              onClick={() => setConfirmingClear(true)}
              disabled={!hydrated}
            >
              Clear all local data
            </button>
          </div>

          {confirmingClear && (
            <div className={styles.confirmBox} role="alertdialog" aria-labelledby="clear-title" aria-describedby="clear-desc">
              <div>
                <strong id="clear-title">Clear everything on this device?</strong>
                <p id="clear-desc">
                  This removes {places.length} saved {places.length === 1 ? 'place' : 'places'}, {history.length} viewed-flight{' '}
                  {history.length === 1 ? 'entry' : 'entries'} and your preferences. It cannot be undone.
                </p>
              </div>
              <div className={styles.confirmActions}>
                <button
                  ref={cancelClearRef}
                  type="button"
                  className="btn btnSmall"
                  onClick={() => setConfirmingClear(false)}
                  autoFocus
                >
                  Cancel
                </button>
                <button type="button" className="btn btnSmall btnDanger" onClick={handleClearAll}>
                  Yes, clear everything
                </button>
              </div>
            </div>
          )}

          <p className={styles.micro}>
            A saved place keeps its label and coordinates so you can reuse it. Viewed-flight history keeps a snapshot of the flight
            page you opened — never a log of every aircraft passing overhead.
          </p>
        </section>

        <section className={`${styles.card} ${styles.accountCard}`} aria-labelledby="account-heading">
          <div className={styles.cardHead}>
            <div>
              <h2 id="account-heading" className={styles.cardTitle}>Accounts &amp; sync</h2>
              <p className={styles.cardSub}>Not active in this deployment yet.</p>
            </div>
            <span className={`${styles.cardIcon} ${styles.cardIconWarm}`} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="8" r="4" />
                <path d="M4.5 20c.9-3.4 3.8-5.2 7.5-5.2s6.6 1.8 7.5 5.2" strokeLinecap="round" />
              </svg>
            </span>
          </div>
          <p className={styles.accountText}>
            This live build is local-first: there is no sign-in and nothing syncs between devices. Cloud accounts, email one-time-code
            sign-in and EU-hosted sync are designed for the next iteration, pending database and mail credentials. Until then, use{' '}
            <strong>Export data</strong> to move your places and history manually.
          </p>
          <Link href="/about#roadmap" className={`btn btnSmall ${styles.inlineBtn}`}>
            See what&apos;s planned
          </Link>
        </section>
      </div>

      <p className={styles.status} role="status" aria-live="polite">
        {status}
      </p>

      <footer className={styles.footerLinks}>
        <Link href="/about">About, sources &amp; privacy</Link>
        <span aria-hidden="true">·</span>
        <Link href="/about#privacy">How location is handled</Link>
        <span aria-hidden="true">·</span>
        <a href="https://github.com/ralujf/flightsie" target="_blank" rel="noreferrer noopener">Source on GitHub</a>
      </footer>
    </div>
  );
}
