'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  getHistoryEntryForFlight,
  historyEntryId,
  recordView,
  useAppState,
} from '@/lib/client/store';
import { REFRESH_INTERVAL_MS } from '@/lib/constants';
import type { ApiErrorBody, DetailResponse, HistoryEntry } from '@/lib/types';
import {
  EndedIcon,
  FlightLoadingSkeleton,
  FlightMessageState,
  InvalidFlightState,
  UnavailableIcon,
} from './FlightStates';
import { FlightDetailView } from './FlightDetailView';
import type { ArchiveReason } from './FlightDetailView';
import styles from './FlightDetail.module.css';

const HEX_PATTERN = /^[0-9a-f]{6}$/i;

type FailureKind = 'not-found' | 'unavailable' | 'invalid';

interface FetchFailure {
  kind: FailureKind;
  message: string | null;
}

function normaliseHex(raw: string | string[] | undefined | null): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return null;
  const lower = value.trim().toLowerCase();
  return HEX_PATTERN.test(lower) ? lower : null;
}

function normaliseCallsign(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim().toUpperCase();
  return value.length > 0 ? value : null;
}

function isAbortError(error: unknown): boolean {
  return Boolean(
    error && typeof error === 'object' && 'name' in error && (error as { name?: unknown }).name === 'AbortError',
  );
}

/** Minimal runtime validation so a malformed response never crashes the page. */
function parseDetailResponse(value: unknown): DetailResponse | null {
  if (!value || typeof value !== 'object') return null;
  const body = value as Partial<DetailResponse>;
  if (!body.flight || typeof body.flight !== 'object' || typeof body.flight.hex !== 'string') {
    return null;
  }
  if (!body.feed || typeof body.feed !== 'object' || typeof body.generatedAt !== 'string') {
    return null;
  }
  return {
    flight: body.flight,
    feed: body.feed,
    generatedAt: body.generatedAt,
    attribution: Array.isArray(body.attribution) ? body.attribution : [],
  };
}

function parseErrorMessage(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const body = value as Partial<ApiErrorBody>;
  const message = body.error && typeof body.error.message === 'string' ? body.error.message.trim() : '';
  return message.length > 0 ? message : null;
}

/* ------------------------------ Route entry ------------------------------ */

export default function FlightDetailClient() {
  const params = useParams();
  const searchParams = useSearchParams();

  const rawHex = params?.hex;
  const hex = normaliseHex(rawHex);
  const rawCallsign = searchParams.get('callsign');

  if (!hex) {
    const shownRaw = Array.isArray(rawHex) ? rawHex.join('/') : rawHex ?? null;
    return <InvalidFlightState rawHex={shownRaw} />;
  }

  return (
    <FlightDetailScreen
      key={`${hex}:${rawCallsign ?? ''}`}
      hex={hex}
      callsignParam={normaliseCallsign(rawCallsign)}
    />
  );
}

/* ----------------------------- Data + effects ---------------------------- */

function FlightDetailScreen({ hex, callsignParam }: { hex: string; callsignParam: string | null }) {
  const { history, reference, settings, hydrated } = useAppState();

  const [live, setLive] = useState<DetailResponse | null>(null);
  const [failure, setFailure] = useState<FetchFailure | null>(null);
  const [archive, setArchive] = useState<HistoryEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [visible, setVisible] = useState(true);

  const liveRef = useRef<DetailResponse | null>(null);
  const failureRef = useRef<FetchFailure | null>(null);
  const requestSeq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const recordedRef = useRef<string | null>(null);

  const fetchNow = useCallback(async () => {
    if (!hydrated) return;

    const seq = ++requestSeq.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);

    // Only send coordinates when the user has a real reference; demo coordinates are not a real location.
    const query = new URLSearchParams();
    if (reference.source !== 'demo') {
      query.set('lat', String(reference.lat));
      query.set('lon', String(reference.lon));
    }
    const queryString = query.toString();
    const url = `/api/flights/${hex}${queryString ? `?${queryString}` : ''}`;

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (requestSeq.current !== seq) return;

      if (response.ok) {
        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
        if (requestSeq.current !== seq) return;

        const parsed = parseDetailResponse(payload);
        if (parsed) {
          liveRef.current = parsed;
          failureRef.current = null;
          setLive(parsed);
          setFailure(null);
          setRefreshFailed(false);
          setBusy(false);
          return;
        }

        // A 2xx response with an unexpected shape is treated like an unavailable feed.
        if (liveRef.current) {
          setRefreshFailed(true);
          setBusy(false);
          return;
        }
        const malformed: FetchFailure = {
          kind: 'unavailable',
          message: 'The flight feed returned an unexpected response.',
        };
        failureRef.current = malformed;
        setArchive(getHistoryEntryForFlight(hex, callsignParam));
        setFailure(malformed);
        setBusy(false);
        return;
      }

      let errorPayload: unknown = null;
      try {
        errorPayload = await response.json();
      } catch {
        errorPayload = null;
      }
      if (requestSeq.current !== seq) return;
      const apiMessage = parseErrorMessage(errorPayload);

      if (response.status === 404) {
        // Flight ended or is no longer tracked: stop polling and fall back to a saved snapshot if one exists.
        liveRef.current = null;
        const nextFailure: FetchFailure = { kind: 'not-found', message: apiMessage };
        failureRef.current = nextFailure;
        setArchive(getHistoryEntryForFlight(hex, callsignParam));
        setLive(null);
        setFailure(nextFailure);
        setRefreshFailed(false);
        setBusy(false);
        return;
      }

      if (response.status === 400) {
        liveRef.current = null;
        const nextFailure: FetchFailure = { kind: 'invalid', message: apiMessage };
        failureRef.current = nextFailure;
        setLive(null);
        setFailure(nextFailure);
        setRefreshFailed(false);
        setBusy(false);
        return;
      }

      // 503 or any other error status.
      if (liveRef.current) {
        // Keep showing the last good data; polling will keep trying.
        setRefreshFailed(true);
        setBusy(false);
        return;
      }
      const nextFailure: FetchFailure = { kind: 'unavailable', message: apiMessage };
      failureRef.current = nextFailure;
      setArchive(getHistoryEntryForFlight(hex, callsignParam));
      setFailure(nextFailure);
      setBusy(false);
    } catch (error) {
      if (requestSeq.current !== seq) return;
      if (isAbortError(error)) return;

      if (liveRef.current) {
        setRefreshFailed(true);
        setBusy(false);
        return;
      }
      const nextFailure: FetchFailure = { kind: 'unavailable', message: null };
      failureRef.current = nextFailure;
      setArchive(getHistoryEntryForFlight(hex, callsignParam));
      setFailure(nextFailure);
      setBusy(false);
    }
  }, [hydrated, hex, callsignParam, reference.source, reference.lat, reference.lon]);

  // Track page visibility: polling and view logging pause while the tab is hidden.
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  // Abort any in-flight request on unmount or route change.
  useEffect(() => {
    return () => {
      requestSeq.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  const stopped = failure?.kind === 'not-found' || failure?.kind === 'invalid';

  // Initial fetch + polling while hydrated, visible and not stopped.
  useEffect(() => {
    if (!hydrated || stopped || !visible) return;
    void fetchNow();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchNow();
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [hydrated, stopped, visible, fetchNow]);

  // Refresh immediately when connectivity comes back.
  useEffect(() => {
    if (!hydrated || stopped) return;
    const handleOnline = () => {
      if (document.visibilityState === 'visible') void fetchNow();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [hydrated, stopped, fetchNow]);

  // Resolve (and keep in sync) the archive fallback from local history after hydration.
  useEffect(() => {
    if (!hydrated || !failure || failure.kind === 'invalid') return;
    const entry = getHistoryEntryForFlight(hex, callsignParam);
    setArchive((previous) => (previous === entry ? previous : entry));
  }, [hydrated, failure, hex, callsignParam, history]);

  // Record the view exactly once per mounted visit, after data is loaded and the page is visible.
  useEffect(() => {
    if (!hydrated || !visible || !live) return;
    const flight = live.flight;
    const entryId = historyEntryId(flight.hex, flight.callsign);
    if (recordedRef.current === entryId) return;
    recordedRef.current = entryId;
    recordView(flight, { distanceKm: flight.distanceKm });
  }, [hydrated, visible, live]);

  const handleRetry = useCallback(() => {
    void fetchNow();
  }, [fetchNow]);

  let content: ReactNode;

  if (!hydrated) {
    content = <FlightLoadingSkeleton />;
  } else if (failure?.kind === 'invalid') {
    content = <InvalidFlightState rawHex={hex} message={failure.message} />;
  } else if (failure) {
    if (archive) {
      const reason: ArchiveReason = failure.kind === 'not-found' ? 'not-found' : 'unavailable';
      content = (
        <FlightDetailView
          flight={archive.snapshot}
          mode="archived"
          archive={{ entry: archive, reason }}
          liveMeta={null}
          failureMessage={failure.message}
          settings={settings}
          reference={reference}
          callsignParam={callsignParam}
          updating={false}
          refreshFailed={false}
        />
      );
    } else if (failure.kind === 'not-found') {
      content = (
        <FlightMessageState
          tone="warm"
          icon={EndedIcon}
          title="Flight ended or unavailable"
          actions={
            <>
              <button
                type="button"
                className="btn btnPrimary"
                onClick={handleRetry}
                disabled={busy}
              >
                {busy ? 'Checking…' : 'Check again'}
              </button>
              <Link href="/" className="btn">
                Back to nearby
              </Link>
              <Link href="/history" className="btn">
                View history
              </Link>
            </>
          }
        >
          <p className={styles.stateText}>
            The live feed is no longer reporting{' '}
            <span className={styles.stateHex}>{hex.toUpperCase()}</span>, and there’s no saved
            snapshot for it in your history.
          </p>
          <p className={styles.stateText}>
            It may have landed, moved out of receiver coverage, or the address may not be tracked.
          </p>
          {failure.message ? (
            <p className={styles.stateDetail}>Feed message: {failure.message}</p>
          ) : null}
        </FlightMessageState>
      );
    } else {
      content = (
        <FlightMessageState
          tone="warm"
          icon={UnavailableIcon}
          title="Live feed unavailable"
          actions={
            <>
              <button
                type="button"
                className="btn btnPrimary"
                onClick={handleRetry}
                disabled={busy}
              >
                {busy ? 'Retrying…' : 'Try again'}
              </button>
              <Link href="/" className="btn">
                Back to nearby
              </Link>
              <Link href="/history" className="btn">
                View history
              </Link>
            </>
          }
        >
          <p className={styles.stateText}>
            The live flight feed is temporarily unavailable, and there’s no saved snapshot for{' '}
            <span className={styles.stateHex}>{hex.toUpperCase()}</span> in your history.
          </p>
          <p className={styles.stateText}>
            Check your connection and try again — this page also keeps retrying while it stays
            open.
          </p>
          {failure.message ? (
            <p className={styles.stateDetail}>Feed message: {failure.message}</p>
          ) : null}
        </FlightMessageState>
      );
    }
  } else if (live) {
    content = (
      <FlightDetailView
        flight={live.flight}
        mode="live"
        archive={null}
        liveMeta={{
          generatedAt: live.generatedAt,
          feed: live.feed,
          attribution: live.attribution,
        }}
        failureMessage={null}
        settings={settings}
        reference={reference}
        callsignParam={callsignParam}
        updating={busy}
        refreshFailed={refreshFailed}
      />
    );
  } else {
    content = <FlightLoadingSkeleton />;
  }

  return content;
}
