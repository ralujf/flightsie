'use client';

import { useEffect, useId, useRef, useState } from 'react';
import styles from './FlightDetail.module.css';

interface ShareButtonProps {
  hex: string;
  callsign: string | null;
  /** Human label used for accessible naming, e.g. the callsign or registration. */
  label: string;
  shareTitle: string;
  shareText: string;
}

type ShareStatus = 'idle' | 'copied' | 'manual';

/** Canonical share URL. Deliberately excludes any reference coordinates. */
export function buildCanonicalShareUrl(hex: string, callsign: string | null): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://flightsie.vercel.app';
  const base = `${origin}/flight/${hex.toLowerCase()}`;
  const cs = (callsign ?? '').trim().toUpperCase();
  return cs ? `${base}?callsign=${encodeURIComponent(cs)}` : base;
}

function isAbortError(error: unknown): boolean {
  return Boolean(
    error && typeof error === 'object' && 'name' in error && (error as { name?: unknown }).name === 'AbortError',
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard permission can be blocked; fall through to the legacy path.
  }
  try {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ShareButton({ hex, callsign, label, shareTitle, shareText }: ShareButtonProps) {
  const [status, setStatus] = useState<ShareStatus>('idle');
  const [manualUrl, setManualUrl] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const inputId = useId();
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  function showCopied() {
    setManualUrl('');
    setStatus('copied');
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (mountedRef.current) setStatus('idle');
    }, 2600);
  }

  function showManual(url: string) {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setManualUrl(url);
    setStatus('manual');
    window.setTimeout(() => {
      if (!mountedRef.current) return;
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  }

  async function handleShare() {
    const url = buildCanonicalShareUrl(hex, callsign);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url });
        if (mountedRef.current) setStatus('idle');
        return;
      } catch (error) {
        if (isAbortError(error)) return; // The user dismissed the native share sheet.
        // Any other share failure falls back to copying the link.
      }
    }

    const copied = await copyText(url);
    if (!mountedRef.current) return;
    if (copied) showCopied();
    else showManual(url);
  }

  const statusText =
    status === 'copied'
      ? 'Link copied'
      : status === 'manual'
        ? 'Couldn’t copy automatically — copy the link below.'
        : '';

  return (
    <div className={styles.shareBox}>
      <button
        type="button"
        className={`btn btnPrimary ${styles.shareButton}`}
        onClick={handleShare}
        aria-label={`Share flight ${label}`}
      >
        <svg
          className={styles.shareIcon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
        </svg>
        <span>Share</span>
      </button>

      <span
        role="status"
        aria-live="polite"
        className={statusText ? styles.shareStatus : styles.shareStatusEmpty}
      >
        {statusText}
      </span>

      {status === 'manual' && (
        <div className={styles.shareFallback}>
          <label className={styles.shareFallbackText} htmlFor={inputId}>
            Copy this link to share the flight:
          </label>
          <input
            id={inputId}
            ref={inputRef}
            className={styles.shareInput}
            type="text"
            readOnly
            value={manualUrl}
            onFocus={(event) => event.currentTarget.select()}
            aria-label="Share link"
          />
        </div>
      )}
    </div>
  );
}
