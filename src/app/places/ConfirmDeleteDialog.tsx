'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { SavedPlace } from '@/lib/types';
import styles from './places.module.css';

export interface ConfirmDeleteDialogProps {
  place: SavedPlace;
  isActive: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ConfirmDeleteDialog({ place, isActive, onCancel, onConfirm }: ConfirmDeleteDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelRef.current?.focus({ preventScroll: true });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const root = dialogRef.current;
      if (!root) return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (event.shiftKey) {
        if (current === first || !root.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || !root.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (previous && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={styles.dialogBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-description"
        tabIndex={-1}
      >
        <h2 id="delete-dialog-title" className={styles.dialogTitle}>
          Delete “{place.label}”?
        </h2>
        <p id="delete-dialog-description" className={styles.dialogText}>
          {isActive
            ? 'This is your active reference. Deleting it switches nearby flights back to the demo location (Berlin). This can’t be undone.'
            : 'This removes the saved place from this device. This can’t be undone.'}
        </p>
        <div className={styles.dialogActions}>
          <button
            ref={cancelRef}
            type="button"
            className={`btn ${styles.dialogBtn}`}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`btn btnDanger ${styles.dialogBtn}`}
            onClick={onConfirm}
          >
            Delete place
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
