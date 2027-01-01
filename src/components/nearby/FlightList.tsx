'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import {
  compassPoint,
  flightPrimaryLabel,
  formatAge,
  formatAltitude,
  formatKm,
} from '@/lib/format';
import type { FeedInfo, FlightWithDistance, UserSettings } from '@/lib/types';
import { flightDetailHref } from './links';
import styles from './FlightList.module.css';

export type FlightListStatus = 'loading' | 'error' | 'unavailable' | 'ready';

export interface FlightListProps {
  status: FlightListStatus;
  flights: FlightWithDistance[];
  units: UserSettings['units'];
  referenceLabel: string;
  radiusKm: number;
  feed: FeedInfo | null;
  errorMessage: string | null;
  highlightHex: string | null;
  nextRadiusKm: number | null;
  onHighlight: (hex: string | null) => void;
  onRetry: () => void;
  onWidenRadius: () => void;
}

const PLANE_PATH =
  'M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z';

function PlaneGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d={PLANE_PATH} fill="currentColor" />
    </svg>
  );
}

function StateIcon({ tone }: { tone: 'accent' | 'danger' }) {
  return (
    <span
      className={`${styles.stateIcon} ${tone === 'danger' ? styles.stateIconDanger : ''}`}
      aria-hidden="true"
    >
      {tone === 'danger' ? (
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M12 7.5v6" />
          <circle cx="12" cy="16.8" r="0.9" fill="currentColor" stroke="none" />
          <path d="M12 3.2 21.2 19.5H2.8L12 3.2Z" strokeLinejoin="round" />
        </svg>
      ) : (
        <PlaneGlyph />
      )}
    </span>
  );
}

function sortNearestFirst(flights: FlightWithDistance[]): FlightWithDistance[] {
  return [...flights].sort((a, b) => {
    const da = Number.isFinite(a.distanceKm) ? a.distanceKm : Number.POSITIVE_INFINITY;
    const db = Number.isFinite(b.distanceKm) ? b.distanceKm : Number.POSITIVE_INFINITY;
    if (da === db) {
      return flightPrimaryLabel(a).localeCompare(flightPrimaryLabel(b));
    }
    return da - db;
  });
}

function altitudeLabel(flight: FlightWithDistance, units: UserSettings['units']): string {
  const value = formatAltitude(flight.altitudeFt, units);
  return flight.altitudeSource ? `${value} ${flight.altitudeSource}` : value;
}

export function FlightList({
  status,
  flights,
  units,
  referenceLabel,
  radiusKm,
  feed,
  errorMessage,
  highlightHex,
  nextRadiusKm,
  onHighlight,
  onRetry,
  onWidenRadius,
}: FlightListProps) {
  const sortedFlights = useMemo(() => sortNearestFirst(flights), [flights]);

  return (
    <section className={styles.section} aria-labelledby="nearby-flights-heading">
      <div className={styles.listHeader}>
        <h2 id="nearby-flights-heading" className={styles.listTitle}>
          Flights nearby
        </h2>
        {status === 'ready' && sortedFlights.length > 0 && (
          <span className={styles.sortNote}>Nearest first</span>
        )}
      </div>

      {status === 'loading' && (
        <div className={styles.loadingBlock} aria-busy="true">
          <p className={styles.loadingText}>
            <span className="spinner" aria-hidden="true" />
            <span>Scanning the sky within {radiusKm} km of {referenceLabel}…</span>
          </p>
          <ul className={styles.skeletonList} aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <li key={index} className={styles.skeletonRow}>
                <span className={styles.skeletonIcon} />
                <span className={styles.skeletonLines}>
                  <span className={`${styles.skeletonLine} ${styles.skeletonLineWide}`} />
                  <span className={`${styles.skeletonLine} ${styles.skeletonLineShort}`} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {status === 'error' && (
        <div className={styles.stateCard} role="alert">
          <StateIcon tone="danger" />
          <strong className={styles.stateTitle}>Couldn&apos;t load nearby flights</strong>
          <p className={styles.stateText}>
            {errorMessage ?? 'The flight feed could not be reached right now.'}
          </p>
          <div className={styles.stateActions}>
            <button type="button" className={`btn ${styles.actionBtn}`} onClick={onRetry}>
              Try again
            </button>
          </div>
        </div>
      )}

      {status === 'unavailable' && (
        <div className={styles.stateCard} role="status">
          <StateIcon tone="danger" />
          <strong className={styles.stateTitle}>Live flight feed unavailable</strong>
          <p className={styles.stateText}>
            {feed?.message ||
              'The live ADS-B feed is not reporting right now, so nearby aircraft cannot be shown.'}
          </p>
          <div className={styles.stateActions}>
            <button type="button" className={`btn ${styles.actionBtn}`} onClick={onRetry}>
              Check again
            </button>
          </div>
        </div>
      )}

      {status === 'ready' && sortedFlights.length === 0 && (
        <div className={styles.stateCard} role="status">
          <StateIcon tone="accent" />
          <strong className={styles.stateTitle}>No aircraft in range</strong>
          <p className={styles.stateText}>
            Nothing is flying within {radiusKm} km of {referenceLabel} right now.
          </p>
          <div className={styles.stateActions}>
            {nextRadiusKm !== null ? (
              <button
                type="button"
                className={`btn btnPrimary ${styles.actionBtn}`}
                onClick={onWidenRadius}
              >
                Widen radius to {nextRadiusKm} km
              </button>
            ) : (
              <span className={styles.stateHint}>
                You&apos;ve reached the 50 km maximum. Check back in a moment or try another place.
              </span>
            )}
          </div>
        </div>
      )}

      {status === 'ready' && sortedFlights.length > 0 && (
        <ul className={styles.list}>
          {sortedFlights.map((flight) => {
            const primary = flightPrimaryLabel(flight);
            const track = Number.isFinite(flight.trackDeg) ? (flight.trackDeg as number) : 0;
            const subtitleParts = [
              flight.airline ?? flight.operator ?? null,
              flight.typeCode ?? flight.typeName ?? null,
            ].filter((part): part is string => Boolean(part));
            const subtitle =
              subtitleParts.length > 0
                ? subtitleParts.join(' · ')
                : `Hex ${flight.hex.toUpperCase()}`;
            const altText = altitudeLabel(flight, units);
            const ageText = formatAge(flight.ageSec);
            const distanceText = formatKm(flight.distanceKm);
            const bearingText = compassPoint(flight.bearingDeg);
            const typeLabel = flight.typeName || flight.typeCode || 'aircraft';
            const ariaLabel = `Open flight ${primary}, ${typeLabel}, ${altText}, ${distanceText} away, position ${ageText}${
              flight.stale ? ', stale' : ''
            }`;
            const highlighted = highlightHex === flight.hex;
            const metaParts = [altText, ageText];
            if (flight.onGround) metaParts.push('On ground');

            return (
              <li key={`${flight.hex}:${flight.callsign ?? flight.flightNumber ?? ''}`}>
                <Link
                  href={flightDetailHref(flight)}
                  prefetch={false}
                  className={`${styles.row} ${highlighted ? styles.rowHighlighted : ''} ${
                    flight.stale ? styles.rowStale : ''
                  } ${flight.emergency ? styles.rowEmergency : ''}`}
                  aria-label={ariaLabel}
                  onMouseEnter={() => onHighlight(flight.hex)}
                  onMouseLeave={() => onHighlight(null)}
                  onFocus={() => onHighlight(flight.hex)}
                  onBlur={() => onHighlight(null)}
                >
                  <span
                    className={styles.iconWrap}
                    aria-hidden="true"
                    style={{ '--track': `${track}deg` } as CSSProperties}
                  >
                    <PlaneGlyph />
                  </span>

                  <span className={styles.rowBody}>
                    <span className={styles.rowTop}>
                      <span className={styles.primary}>{primary}</span>
                      {flight.emergency && (
                        <span className={styles.emergencyFlag}>Emergency</span>
                      )}
                      {flight.stale && <span className={styles.staleFlag}>Stale</span>}
                    </span>
                    <span className={styles.secondary}>{subtitle}</span>
                    <span className={styles.meta}>{metaParts.join(' · ')}</span>
                  </span>

                  <span className={styles.rowSide}>
                    <span className={styles.distance}>{distanceText}</span>
                    {bearingText && (
                      <span className={styles.bearing} aria-hidden="true">
                        {bearingText}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
