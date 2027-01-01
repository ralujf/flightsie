'use client';

import { useEffect, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { TrashIcon } from './HistoryIcons';
import styles from './History.module.css';

export interface ClearHistoryDialogProps {
  count: number;
  onCancel: () => void;
  onConfirm: () => void;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Confirmation dialog for clearing the whole viewed-flight history.
 * Mounted only while open; focuses the dialog itself on open, traps Tab,
 * closes on Escape or backdrop click and locks background scrolling.
 */
export function ClearHistoryDialog({ count, onCancel, onConfirm }: ClearHistoryDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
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
    const active = document.activeElement;

    if (event.shiftKey) {
      if (active === first || active === root || !root.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !root.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  const handleBackdropMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onCancel();
  };

  return (
    <div className={styles.dialogOverlay} onMouseDown={handleBackdropMouseDown}>
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="clear-history-title"
        aria-describedby="clear-history-desc"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className={styles.dialogIcon} aria-hidden="true">
          <TrashIcon />
        </div>
        <h2 id="clear-history-title" className={styles.dialogTitle}>
          Clear all history?
        </h2>
        <p id="clear-history-desc" className={styles.dialogText}>
          This removes all viewed-flight history from this device. Saved places are not affected.
        </p>
        <p className={styles.dialogCount}>
          {count === 1 ? '1 viewed flight will be removed.' : `${count} viewed flights will be removed.`}
        </p>
        <div className={styles.dialogActions}>
          <button type="button" className={`btn ${styles.dialogBtn}`} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className={`btn btnDanger ${styles.dialogBtn}`} onClick={onConfirm}>
            Clear history
          </button>
        </div>
      </div>
    </div>
  );
}
