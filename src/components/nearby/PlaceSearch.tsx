'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { PlaceResult } from '@/lib/types';
import { extractApiErrorMessage, parsePlacesResponse } from './api';
import styles from './PlaceSearch.module.css';

export interface PlaceSearchProps {
  onSelect: (result: PlaceResult) => void;
}

interface SearchMeta {
  provider: string;
  attribution: string;
}

const MIN_QUERY_LENGTH = 2;

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function searchErrorMessage(status: number, body: unknown): string {
  if (status === 429) {
    return 'Place search is rate limited right now. Wait a few seconds and try again.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'Place search is temporarily unavailable. Please try again shortly.';
  }
  if (status === 400) {
    return (
      extractApiErrorMessage(body) ??
      'That search could not be understood. Try a town, airport or address.'
    );
  }
  return extractApiErrorMessage(body) ?? `Place search failed (HTTP ${status}). Try again.`;
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.2 4.2" />
    </svg>
  );
}

/**
 * Explicit place search (submit-only, never typeahead). Calls the app's `/api/places/search`
 * proxy; the browser never talks to the geocoder directly.
 */
export function PlaceSearch({ onSelect }: PlaceSearchProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [lastQuery, setLastQuery] = useState('');
  const [meta, setMeta] = useState<SearchMeta | null>(null);

  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setError(`Type at least ${MIN_QUERY_LENGTH} characters, like a town, airport or street.`);
      setResults(null);
      setMeta(null);
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError(null);
    setResults(null);
    setMeta(null);
    setLastQuery(trimmed);

    try {
      const response = await fetch(`/api/places/search?q=${encodeURIComponent(trimmed)}`, {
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

      if (controller.signal.aborted || requestId !== requestIdRef.current) return;

      if (!response.ok) {
        setError(searchErrorMessage(response.status, body));
        return;
      }

      const parsed = parseFailed ? null : parsePlacesResponse(body);
      if (!parsed) {
        setError('Place search returned an unexpected response. Try again in a moment.');
        return;
      }

      setResults(parsed.results);
      if (parsed.provider || parsed.attribution) {
        setMeta({ provider: parsed.provider, attribution: parsed.attribution });
      } else {
        setMeta(null);
      }
    } catch (requestError) {
      if (controller.signal.aborted || isAbortError(requestError)) return;
      if (requestId !== requestIdRef.current) return;
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setError(
        offline
          ? 'You appear to be offline. Check your connection and try again.'
          : "Can't reach place search. Check your connection and try again.",
      );
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  const handleSelect = (result: PlaceResult) => {
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setLoading(false);
    setResults(null);
    setError(null);
    setMeta(null);
    setLastQuery('');
    setQuery(result.name || result.label);
    onSelect(result);
  };

  return (
    <div className={styles.wrap}>
      <form className={styles.form} role="search" onSubmit={handleSubmit} noValidate>
        <label htmlFor="place-search-input" className="visuallyHidden">
          Search for a place
        </label>
        <input
          id="place-search-input"
          className={`input ${styles.input}`}
          type="search"
          name="q"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            if (error) setError(null);
          }}
          placeholder="Search town, airport or address"
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={120}
          aria-describedby={error ? 'place-search-error' : undefined}
          aria-busy={loading || undefined}
        />
        <button
          type="submit"
          className={`btn btnPrimary ${styles.submit}`}
          disabled={loading}
        >
          {loading ? (
            <span className={styles.spinner} aria-hidden="true" />
          ) : (
            <SearchIcon />
          )}
          <span>{loading ? 'Searching' : 'Search'}</span>
        </button>
      </form>

      {error && (
        <p id="place-search-error" className={styles.error} role="alert">
          {error}
        </p>
      )}

      {loading && (
        <p className={styles.status} role="status">
          Searching for “{lastQuery}”…
        </p>
      )}

      {!loading && results && results.length === 0 && (
        <p className={styles.status} role="status">
          No places found for “{lastQuery}”. Try a nearby town or airport.
        </p>
      )}

      {!loading && results && results.length > 0 && (
        <div className={styles.resultsWrap}>
          <ul className={styles.results} aria-label="Place search results">
            {results.slice(0, 8).map((result) => {
              const title = result.label || result.name || 'Unnamed place';
              const detail = result.name && result.name !== title ? result.name : null;
              return (
                <li key={result.id || `${result.lat},${result.lon},${title}`}>
                  <button
                    type="button"
                    className={styles.result}
                    onClick={() => handleSelect(result)}
                  >
                    <span className={styles.resultTitle}>{title}</span>
                    <span className={styles.resultMeta}>
                      {detail ? `${detail} · ` : ''}
                      {result.lat.toFixed(3)}, {result.lon.toFixed(3)}
                      {result.type ? ` · ${result.type}` : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {meta && (meta.provider || meta.attribution) && (
            <p className={styles.searchAttribution}>
              {[meta.provider, meta.attribution].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
