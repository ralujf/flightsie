'use client';

import type { SavedPlace } from '@/lib/types';
import { formatKm } from '@/lib/format';
import { CheckIcon } from './icons';
import { formatCoordinates } from './utils';
import styles from './places.module.css';

export interface PlaceCardProps {
  place: SavedPlace;
  isActive: boolean;
  onUse: (id: string) => void;
  onEdit: (id: string, trigger: HTMLElement) => void;
  onDelete: (id: string) => void;
}

export function PlaceCard({ place, isActive, onUse, onEdit, onDelete }: PlaceCardProps) {
  return (
    <li className={styles.cardItem}>
      <article
        className={`card ${styles.placeCard} ${isActive ? styles.placeCardActive : ''}`}
        aria-labelledby={`place-title-${place.id}`}
      >
        <div className={styles.cardHeading}>
          <h3 id={`place-title-${place.id}`} tabIndex={-1} className={styles.cardTitle}>
            {place.label}
          </h3>
          {isActive && (
            <span className={`chip chipActive ${styles.activeChip}`}>Active reference</span>
          )}
        </div>

        <dl className={styles.meta}>
          <div className={styles.metaBlock}>
            <dt className={styles.metaLabel}>Coordinates</dt>
            <dd className={`${styles.metaValue} ${styles.coords}`}>
              {formatCoordinates(place.lat, place.lon)}
            </dd>
          </div>
          <div className={styles.metaBlock}>
            <dt className={styles.metaLabel}>Radius</dt>
            <dd className={styles.metaValue}>{formatKm(place.radiusKm)}</dd>
          </div>
        </dl>

        <div className={styles.cardActions}>
          <button
            type="button"
            className={`btn ${styles.cardBtn} ${isActive ? styles.useActive : 'btnPrimary'}`}
            onClick={() => onUse(place.id)}
            disabled={isActive}
            aria-label={
              isActive
                ? `Active reference: ${place.label}`
                : `Use ${place.label} as nearby reference`
            }
          >
            {isActive && <CheckIcon size={15} />}
            {isActive ? 'Active' : 'Use'}
          </button>
          <button
            type="button"
            className={`btn ${styles.cardBtn}`}
            onClick={(event) => onEdit(place.id, event.currentTarget)}
            aria-label={`Edit ${place.label}`}
          >
            Edit
          </button>
          <button
            type="button"
            className={`btn btnDanger ${styles.cardBtn}`}
            onClick={() => onDelete(place.id)}
            aria-label={`Delete ${place.label}`}
          >
            Delete
          </button>
        </div>
      </article>
    </li>
  );
}
