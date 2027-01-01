'use client';

import Link from 'next/link';
import type { RefObject } from 'react';
import { formatAltitude, formatDate, formatKm, formatTime } from '@/lib/format';
import type { HistoryEntry, UserSettings } from '@/lib/types';
import { ArrowRightIcon, ClockIcon, PinIcon, TrashIcon } from './HistoryIcons';
import styles from './History.module.css';

export interface HistoryEntryCardProps {
  entry: HistoryEntry;
  primary: string;
  units: UserSettings['units'];
  timeMode: UserSettings['timeMode'];
  pendingDelete: boolean;
  openId: string;
  deleteId: string;
  titleId: string;
  cancelButtonRef: RefObject<HTMLButtonElement | null>;
  onRequestDelete: (entry: HistoryEntry, primary: string) => void;
  onCancelDelete: (entry: HistoryEntry) => void;
  onConfirmDelete: (entry: HistoryEntry, primary: string) => void;
}

function asText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function sameLabel(a: string, b: string): boolean {
  return a.toUpperCase() === b.toUpperCase();
}

export function HistoryEntryCard({
  entry,
  primary,
  units,
  timeMode,
  pendingDelete,
  openId,
  deleteId,
  titleId,
  cancelButtonRef,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: HistoryEntryCardProps) {
  const snapshot = entry.snapshot;

  const callsign = asText(entry.callsign);
  const flightNumber = asText(entry.flightNumber);
  const registration = asText(entry.registration);
  const typeCode = asText(entry.typeCode);
  const typeName = asText(snapshot?.typeName);
  const airline = asText(entry.airline);
  const hex = asText(entry.hex);

  const secondaryFlightNumber = flightNumber && !sameLabel(flightNumber, primary) ? flightNumber : null;
  const typeLabel = [typeCode, typeName].filter((part): part is string => Boolean(part)).join(' · ') || null;
  const showIdentity = Boolean(airline || secondaryFlightNumber || typeLabel);

  const smallParts: string[] = [];
  if (callsign && !sameLabel(callsign, primary)) smallParts.push(`Callsign ${callsign}`);
  if (registration && !sameLabel(registration, primary)) smallParts.push(`Reg ${registration}`);
  if (hex) smallParts.push(`Hex ${hex.toUpperCase()}`);

  const originIata = asText(entry.originIata);
  const destinationIata = asText(entry.destinationIata);
  const originName = asText(entry.originName);
  const destinationName = asText(entry.destinationName);
  const hasRoute = Boolean(originIata || destinationIata);
  const hasBothEnds = Boolean(originIata && destinationIata);

  let routeNames: string | null = null;
  if (originName && destinationName) routeNames = `${originName} → ${destinationName}`;
  else routeNames = originName ?? destinationName;

  const onGround = snapshot?.onGround === true;
  const altitudeFt =
    typeof snapshot?.altitudeFt === 'number' && Number.isFinite(snapshot.altitudeFt) ? snapshot.altitudeFt : null;
  const distanceKm =
    typeof entry.distanceKm === 'number' && Number.isFinite(entry.distanceKm) ? entry.distanceKm : null;

  const referenceLabel = asText(entry.referenceLabel);
  const viewCount =
    typeof entry.viewCount === 'number' && Number.isFinite(entry.viewCount) && entry.viewCount > 1
      ? Math.round(entry.viewCount)
      : 1;

  const lastViewed = formatDate(entry.lastViewedAt, timeMode);
  const firstViewed = formatDate(entry.firstViewedAt, timeMode);
  const recorded = formatTime(entry.lastViewedAt, timeMode);

  const href = callsign
    ? `/flight/${encodeURIComponent(entry.hex)}?callsign=${encodeURIComponent(callsign)}`
    : `/flight/${encodeURIComponent(entry.hex)}`;

  const handleRequest = () => onRequestDelete(entry, primary);
  const handleCancel = () => onCancelDelete(entry);
  const handleConfirm = () => onConfirmDelete(entry, primary);

  return (
    <li className={styles.cardItem}>
      <article className={`${styles.card} ${pendingDelete ? styles.cardPending : ''}`} aria-labelledby={titleId}>
        <div className={styles.head}>
          <h3 id={titleId} className={styles.primary}>
            {primary}
          </h3>
          {showIdentity && (
            <p className={styles.identityLine}>
              {airline && <span>{airline}</span>}
              {secondaryFlightNumber && <span className={styles.flightNo}>{secondaryFlightNumber}</span>}
              {typeLabel && <span className={styles.typeChip}>{typeLabel}</span>}
            </p>
          )}
          {smallParts.length > 0 && <p className={styles.smallLine}>{smallParts.join(' · ')}</p>}
        </div>

        <div className={`${styles.route} ${!hasRoute ? styles.routeEmpty : ''}`}>
          {hasRoute ? (
            <>
              <span className={styles.routeCodes}>
                {hasBothEnds ? (
                  <>
                    <span>{originIata}</span>
                    <span className={styles.routeArrow} aria-hidden="true">
                      →
                    </span>
                    <span className="visuallyHidden">to</span>
                    <span>{destinationIata}</span>
                  </>
                ) : originIata ? (
                  <>
                    <span className={styles.routeWord}>From</span>
                    <span>{originIata}</span>
                  </>
                ) : (
                  <>
                    <span className={styles.routeWord}>To</span>
                    <span>{destinationIata}</span>
                  </>
                )}
              </span>
              {routeNames && <span className={styles.routeNames}>{routeNames}</span>}
            </>
          ) : (
            <span className={styles.routeMissing}>Route not available</span>
          )}
        </div>

        <dl className={styles.stats}>
          {onGround ? (
            <div className={styles.stat}>
              <dt>Status</dt>
              <dd>On ground</dd>
            </div>
          ) : altitudeFt !== null ? (
            <div className={styles.stat}>
              <dt>Altitude</dt>
              <dd>{formatAltitude(altitudeFt, units)}</dd>
            </div>
          ) : null}
          {distanceKm !== null && (
            <div className={styles.stat}>
              <dt>Distance</dt>
              <dd>{formatKm(distanceKm)}</dd>
            </div>
          )}
          <div className={styles.stat} title="Time this snapshot was saved, when you last opened the flight">
            <dt>Recorded</dt>
            <dd>{recorded}</dd>
          </div>
        </dl>

        <div className={styles.meta}>
          <p className={styles.metaLine}>
            <ClockIcon />
            <span className={styles.metaText}>
              Last viewed <strong className={styles.metaStrong}>{lastViewed}</strong>
              {viewCount > 1 && (
                <>
                  {' '}
                  <span
                    className={styles.viewBadge}
                    title={`First viewed ${firstViewed}`}
                    aria-label={`Viewed ${viewCount} times, first viewed ${firstViewed}`}
                  >
                    Viewed {viewCount} times
                  </span>
                </>
              )}
            </span>
          </p>
          {viewCount > 1 && (
            <p className={styles.metaSub}>
              First viewed {firstViewed} · the snapshot reflects the most recent view
            </p>
          )}
          <p className={styles.metaLine}>
            <PinIcon />
            <span className={styles.metaText}>
              {referenceLabel ? (
                <>
                  Reference: <strong className={styles.metaStrong}>{referenceLabel}</strong>
                </>
              ) : (
                'No saved reference'
              )}
            </span>
          </p>
        </div>

        <div className={styles.actions}>
          <Link
            id={openId}
            href={href}
            className={`btn btnPrimary ${styles.openBtn}`}
            aria-label={`View flight ${primary}`}
            title="Opens live data if the flight is still active, otherwise the saved snapshot"
          >
            View flight
            <ArrowRightIcon />
          </Link>

          {pendingDelete ? (
            <div
              className={styles.confirmPanel}
              role="group"
              aria-label={`Delete ${primary} from history?`}
            >
              <span className={styles.confirmText}>Delete {primary} from history?</span>
              <div className={styles.confirmButtons}>
                <button
                  ref={cancelButtonRef}
                  type="button"
                  className={`btn ${styles.confirmBtn}`}
                  onClick={handleCancel}
                  aria-label={`Cancel deleting ${primary}`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={`btn btnDanger ${styles.confirmBtn}`}
                  onClick={handleConfirm}
                  aria-label={`Confirm deleting ${primary}`}
                >
                  Confirm
                </button>
              </div>
            </div>
          ) : (
            <button
              id={deleteId}
              type="button"
              className={`btn ${styles.actionBtn} ${styles.deleteBtn}`}
              onClick={handleRequest}
              aria-label={`Delete ${primary} from history`}
            >
              <TrashIcon />
              Delete
            </button>
          )}
        </div>
      </article>
    </li>
  );
}
