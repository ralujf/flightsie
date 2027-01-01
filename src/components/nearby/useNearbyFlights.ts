'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { REFRESH_INTERVAL_MS } from '@/lib/constants';
import type { FlightWithDistance, NearbyReference, NearbyResponse } from '@/lib/types';
import { extractApiErrorMessage, parseNearbyResponse } from './api';

export type NearbyErrorKind = 'network' | 'rate-limit' | 'unavailable' | 'invalid' | 'http';

export interface NearbyError {
  kind: NearbyErrorKind;
  message: string;
  status?: number;
}

export interface NearbyFlightsResult {
  /** Most recent usable response (may briefly belong to the previous reference while a new one loads). */
  data: NearbyResponse | null;
  flights: FlightWithDistance[];
  /** True when `data` matches the current reference/radius query. */
  isCurrent: boolean;
  isInitialLoading: boolean;
  isRefreshing: boolean;
  /** Error for the current query. When set while `data` exists, the data is the last good response. */
  error: NearbyError | null;
  lastUpdatedAt: number | null;
  refresh: () => void;
}

interface ResultState {
  key: string;
  data: NearbyResponse;
  receivedAt: number;
}

interface ErrorState {
  key: string;
  error: NearbyError;
}

const EMPTY_FLIGHTS: FlightWithDistance[] = [];

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function errorForStatus(status: number, body: unknown): NearbyError {
  const serverMessage = extractApiErrorMessage(body);
  if (status === 429) {
    return {
      kind: 'rate-limit',
      status,
      message:
        serverMessage ?? 'The flight feed is rate limiting requests right now. Try again in a few seconds.',
    };
  }
  if (status === 502 || status === 503 || status === 504) {
    return {
      kind: 'unavailable',
      status,
      message: serverMessage ?? 'The live flight feed is temporarily unavailable. Please try again shortly.',
    };
  }
  if (status === 404) {
    return {
      kind: 'unavailable',
      status,
      message: serverMessage ?? 'Live nearby flights are not available right now.',
    };
  }
  if (status === 400) {
    return {
      kind: 'http',
      status,
      message: serverMessage ?? 'That location could not be fetched. Try a different place or radius.',
    };
  }
  return {
    kind: 'http',
    status,
    message: serverMessage ?? `The flight feed could not be loaded (HTTP ${status}).`,
  };
}

function networkError(): NearbyError {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return {
    kind: 'network',
    message: offline
      ? 'You appear to be offline. Check your connection and try again.'
      : "Can't reach the flight feed. Check your connection and try again.",
  };
}

function buildNearbyUrl(latParam: string, lonParam: string, radiusKm: number): string {
  const params = new URLSearchParams({
    lat: latParam,
    lon: lonParam,
    radiusKm: String(radiusKm),
  });
  return `/api/flights/nearby?${params.toString()}`;
}

/**
 * Polls `/api/flights/nearby` for the active reference.
 * - Fetches immediately on reference/radius change and every REFRESH_INTERVAL_MS while the tab is visible.
 * - Pauses polling when the document is hidden, refreshes on visibility/online.
 * - Aborts in-flight requests on dependency change/unmount and ignores out-of-order responses.
 * - Keeps the last good response visible while refreshing (same or changed reference) until an error replaces it.
 */
export function useNearbyFlights(
  reference: Pick<NearbyReference, 'lat' | 'lon' | 'radiusKm'>,
  enabled: boolean,
): NearbyFlightsResult {
  const latParam = reference.lat.toFixed(5);
  const lonParam = reference.lon.toFixed(5);
  const radiusKm = Math.round(reference.radiusKm);
  const queryKey = enabled ? `${latParam}|${lonParam}|${radiusKm}` : null;

  const [result, setResult] = useState<ResultState | null>(null);
  const [errorState, setErrorState] = useState<ErrorState | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const requestTokenRef = useRef(0);

  const refresh = useCallback(() => {
    setRefreshNonce((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!enabled || queryKey === null) return;

    const controllerRef: { current: AbortController | null } = { current: null };
    let disposed = false;
    let timer: number | null = null;
    let localSeq = 0;

    const fallbackReference: NearbyReference = {
      lat: Number(latParam),
      lon: Number(lonParam),
      radiusKm,
    };
    const url = buildNearbyUrl(latParam, lonParam, radiusKm);

    const clearTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const startTimer = () => {
      clearTimer();
      timer = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        void fetchNow();
      }, REFRESH_INTERVAL_MS);
    };

    const isLatest = (token: number, controller: AbortController) =>
      !disposed && token === requestTokenRef.current && !controller.signal.aborted;

    const fetchNow = async () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      localSeq += 1;
      const token = ++requestTokenRef.current;
      const seq = localSeq;

      setPendingKey(queryKey);

      try {
        const response = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: controller.signal,
        });

        let body: unknown = null;
        let parseFailed = false;
        try {
          body = await response.json();
        } catch (parseError) {
          if (isAbortError(parseError)) throw parseError;
          parseFailed = true;
        }

        if (!isLatest(token, controller) || seq !== localSeq) return;

        if (!response.ok) {
          setErrorState({ key: queryKey, error: errorForStatus(response.status, body) });
          return;
        }

        const parsed = parseFailed ? null : parseNearbyResponse(body, fallbackReference);
        if (!parsed) {
          setErrorState({
            key: queryKey,
            error: {
              kind: 'invalid',
              message: 'The flight feed returned an unexpected response. Try again in a moment.',
            },
          });
          return;
        }

        setResult({ key: queryKey, data: parsed, receivedAt: Date.now() });
        setErrorState(null);
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) return;
        if (!isLatest(token, controller)) return;
        setErrorState({ key: queryKey, error: networkError() });
      } finally {
        if (requestTokenRef.current === token) {
          setPendingKey((current) => (current === queryKey ? null : current));
        }
      }
    };

    const handleVisibility = () => {
      if (disposed || typeof document === 'undefined') return;
      if (document.visibilityState === 'visible') {
        void fetchNow();
        startTimer();
      } else {
        clearTimer();
        // Pause network work while hidden; a fresh fetch runs as soon as the tab is visible again.
        controllerRef.current?.abort();
      }
    };

    const handleOnline = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void fetchNow();
    };

    const handleOffline = () => {
      if (disposed) return;
      clearTimer();
      requestTokenRef.current += 1; // invalidate any in-flight response
      controllerRef.current?.abort();
      setPendingKey(null);
      setErrorState({
        key: queryKey,
        error: {
          kind: 'network',
          message: 'You appear to be offline. Check your connection and try again.',
        },
      });
    };

    void fetchNow();
    startTimer();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      disposed = true;
      clearTimer();
      controllerRef.current?.abort();
      controllerRef.current = null;
      localSeq += 1;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      // Any queued response from this effect must not update state after dependencies change.
      if (requestTokenRef.current !== 0) {
        // Only bump when this effect had an active request that could still resolve.
        requestTokenRef.current += 1;
      }
    };
  }, [enabled, queryKey, latParam, lonParam, radiusKm, refreshNonce]);

  const currentResult = result && result.key === queryKey ? result : null;
  const currentError = errorState && errorState.key === queryKey ? errorState.error : null;
  const isCurrent = Boolean(currentResult);

  // Keep showing the previous response while a new query is loading, unless that query failed.
  const data = currentResult
    ? currentResult.data
    : result && !currentError
      ? result.data
      : null;

  const isRefreshing = enabled && pendingKey !== null;

  const flights = useMemo(() => (data ? data.flights : EMPTY_FLIGHTS), [data]);

  return {
    data,
    flights,
    isCurrent,
    isInitialLoading: enabled && queryKey !== null && data === null && currentError === null,
    isRefreshing,
    error: currentError,
    lastUpdatedAt: data ? (result?.receivedAt ?? null) : null,
    refresh,
  };
}
