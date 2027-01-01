'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { clearHistory, removeHistoryEntry, useAppState } from '@/lib/client/store';
import { HISTORY_RETENTION_DAYS, MAX_HISTORY_ENTRIES } from '@/lib/constants';
import { flightPrimaryLabel, formatDayLabel } from '@/lib/format';
import type { Flight, HistoryEntry, UserSettings } from '@/lib/types';
import { ClearHistoryDialog } from './ClearHistoryDialog';
import { HistoryEntryCard } from './HistoryEntryCard';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ClockIcon,
  HistoryIcon,
  InfoIcon,
  PlaneIcon,
  SearchIcon,
  ShieldIcon,
  TrashIcon,
} from './HistoryIcons';
import styles from './History.module.css';

type SortMode = 'newest' | 'viewed' | 'callsign';

const ALL_PLACES = 'all';
const NO_PLACE = 'none';
const PLACE_PREFIX = 'place:';
const SKELETON_KEYS = ['s1', 's2', 's3'];
const EMPTY_HISTORY_ID = 'history-empty';
const NO_MATCHES_ID = 'history-no-matches';
const CLEAR_TRIGGER_ID = 'clear-history-button';

interface IndexedEntry {
  entry: HistoryEntry;
  primary: string;
  haystack: string;
  refLabel: string | null;
  viewCount: number;
  dayKey: string;
  dayLabel: string;
  lastMs: number;
}

interface HistoryGroup {
  key: string;
  label: string;
  latestMs: number;
  items: IndexedEntry[];
}

interface PlaceOption {
  value: string;
  label: string;
}

function asText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function pluralFlights(count: number): string {
  return `${count} ${count === 1 ? 'flight' : 'flights'}`;
}

function placeLabelFromValue(value: string): string {
  if (value === NO_PLACE) return 'Direct / demo reference';
  if (value.startsWith(PLACE_PREFIX)) return value.slice(PLACE_PREFIX.length);
  return value;
}

/** Safe DOM id fragment for an entry id (ids may contain characters that are awkward in selectors). */
function domFragment(id: string): string {
  return encodeURIComponent(id);
}

function buildIndexedEntry(raw: HistoryEntry): IndexedEntry {
  const entry: HistoryEntry = {
    ...raw,
    callsign: asText(raw.callsign),
    flightNumber: asText(raw.flightNumber),
    registration: asText(raw.registration),
    typeCode: asText(raw.typeCode),
    airline: asText(raw.airline),
    originIata: asText(raw.originIata),
    destinationIata: asText(raw.destinationIata),
    originName: asText(raw.originName),
    destinationName: asText(raw.destinationName),
    referenceLabel: asText(raw.referenceLabel),
  };

  const primary =
    flightPrimaryLabel({
      callsign: entry.callsign,
      flightNumber: entry.flightNumber,
      registration: entry.registration,
      hex: entry.hex || 'unknown',
    }) || 'Unknown flight';

  const snapshot = (raw.snapshot ?? {}) as Partial<Flight>;
  const routeRefs = [snapshot.origin, snapshot.destination];
  const routeParts = routeRefs.flatMap((airport) =>
    airport ? [airport.iata, airport.icao, airport.name] : [],
  );

  const haystackParts: Array<string | null | undefined> = [
    primary,
    entry.hex,
    entry.callsign,
    entry.flightNumber,
    entry.registration,
    entry.typeCode,
    asText(snapshot.typeName),
    asText(snapshot.operator),
    entry.airline,
    entry.originIata,
    entry.destinationIata,
    entry.originName,
    entry.destinationName,
    entry.referenceLabel,
    ...routeParts.map((part) => asText(part)),
  ];
  const haystack = haystackParts
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' ')
    .toLowerCase();

  const lastDate = new Date(entry.lastViewedAt);
  const rawMs = lastDate.getTime();
  const hasValidDate = Number.isFinite(rawMs);
  const dayKey = hasValidDate
    ? `${lastDate.getFullYear()}-${lastDate.getMonth()}-${lastDate.getDate()}`
    : 'unknown';

  const viewCount =
    typeof entry.viewCount === 'number' && Number.isFinite(entry.viewCount) && entry.viewCount > 1
      ? Math.round(entry.viewCount)
      : 1;

  return {
    entry,
    primary,
    haystack,
    refLabel: entry.referenceLabel,
    viewCount,
    dayKey,
    dayLabel: formatDayLabel(entry.lastViewedAt),
    lastMs: hasValidDate ? rawMs : 0,
  };
}

function comparePrimary(a: IndexedEntry, b: IndexedEntry): number {
  return a.primary.localeCompare(b.primary, 'en', { sensitivity: 'base', numeric: true });
}

function sortIndexed(a: IndexedEntry, b: IndexedEntry, mode: SortMode): number {
  if (mode === 'viewed') {
    return b.viewCount - a.viewCount || b.lastMs - a.lastMs || comparePrimary(a, b);
  }
  if (mode === 'callsign') {
    return comparePrimary(a, b) || b.lastMs - a.lastMs;
  }
  return b.lastMs - a.lastMs || comparePrimary(a, b);
}

export function HistoryView() {
  const { history, settings, hydrated } = useAppState();

  const [query, setQuery] = useState('');
  const [placeFilter, setPlaceFilter] = useState<string>(ALL_PLACES);
  const [sort, setSort] = useState<SortMode>('newest');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [status, setStatus] = useState('');

  const pageRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<string | null>(null);
  const clearRestoreFocusRef = useRef<string | null>(null);

  const units: UserSettings['units'] = settings.units;
  const timeMode: UserSettings['timeMode'] = settings.timeMode;

  const indexed = useMemo(() => history.map(buildIndexedEntry), [history]);

  const placeOptions = useMemo<PlaceOption[]>(() => {
    const labels = new Map<string, string>();
    let hasNoPlace = false;
    for (const item of indexed) {
      if (item.refLabel) labels.set(`${PLACE_PREFIX}${item.refLabel}`, item.refLabel);
      else hasNoPlace = true;
    }
    const sorted = [...labels.entries()].sort((a, b) =>
      a[1].localeCompare(b[1], 'en', { sensitivity: 'base' }),
    );
    const options: PlaceOption[] = [{ value: ALL_PLACES, label: 'All places' }];
    for (const [value, label] of sorted) options.push({ value, label });
    if (hasNoPlace) options.push({ value: NO_PLACE, label: 'Direct / demo reference' });
    // Keep an orphaned selection visible (e.g. the last entry for a place was deleted).
    if (placeFilter !== ALL_PLACES && !options.some((option) => option.value === placeFilter)) {
      options.push({
        value: placeFilter,
        label: `${placeLabelFromValue(placeFilter)} (no matches)`,
      });
    }
    return options;
  }, [indexed, placeFilter]);

  const tokens = useMemo(
    () =>
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((token) => token.length > 0),
    [query],
  );

  const filtersActive = tokens.length > 0 || placeFilter !== ALL_PLACES;

  const filtered = useMemo(() => {
    const selectedLabel = placeFilter.startsWith(PLACE_PREFIX) ? placeFilter.slice(PLACE_PREFIX.length) : null;
    const matches = indexed.filter((item) => {
      if (selectedLabel !== null && item.refLabel !== selectedLabel) return false;
      if (placeFilter === NO_PLACE && item.refLabel !== null) return false;
      if (tokens.length > 0 && !tokens.every((token) => item.haystack.includes(token))) return false;
      return true;
    });
    return matches.sort((a, b) => sortIndexed(a, b, sort));
  }, [indexed, placeFilter, tokens, sort]);

  const groups = useMemo<HistoryGroup[]>(() => {
    const byDay = new Map<string, HistoryGroup>();
    for (const item of filtered) {
      let group = byDay.get(item.dayKey);
      if (!group) {
        group = { key: item.dayKey, label: item.dayLabel, latestMs: item.lastMs, items: [] };
        byDay.set(item.dayKey, group);
      }
      group.items.push(item);
      if (item.lastMs > group.latestMs) group.latestMs = item.lastMs;
    }
    return [...byDay.values()].sort((a, b) => b.latestMs - a.latestMs);
  }, [filtered]);

  /* ----------------------------- focus management ---------------------------- */

  // Move focus into an inline delete confirmation, and restore it once it closes.
  useEffect(() => {
    if (pendingDeleteId !== null) {
      cancelDeleteRef.current?.focus();
      return;
    }
    const target = restoreFocusRef.current;
    if (target) {
      restoreFocusRef.current = null;
      document.getElementById(target)?.focus();
    }
  }, [pendingDeleteId]);

  // Escape cancels an open inline delete confirmation.
  useEffect(() => {
    if (pendingDeleteId === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || clearOpen) return;
      event.preventDefault();
      restoreFocusRef.current = `delete-${domFragment(pendingDeleteId)}`;
      setPendingDeleteId(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteId, clearOpen]);

  // Make the page behind the clear-all dialog inert, then restore focus to a sensible target.
  useEffect(() => {
    const page = pageRef.current;
    if (clearOpen) {
      page?.setAttribute('inert', '');
      return;
    }
    page?.removeAttribute('inert');
    const target = clearRestoreFocusRef.current;
    if (target) {
      clearRestoreFocusRef.current = null;
      document.getElementById(target)?.focus();
    }
  }, [clearOpen]);

  // Let transient status messages fade out on their own.
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(''), 8000);
    return () => window.clearTimeout(timer);
  }, [status]);

  /* --------------------------------- handlers -------------------------------- */

  const clearFilters = useCallback(() => {
    setQuery('');
    setPlaceFilter(ALL_PLACES);
    searchInputRef.current?.focus();
  }, []);

  const handleQueryChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value);
  }, []);

  const handlePlaceChange = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    setPlaceFilter(event.target.value);
  }, []);

  const handleSortChange = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value;
    if (next === 'newest' || next === 'viewed' || next === 'callsign') setSort(next);
  }, []);

  const requestDelete = useCallback((entry: HistoryEntry) => {
    restoreFocusRef.current = null;
    setStatus('');
    setPendingDeleteId(entry.id);
  }, []);

  const cancelDelete = useCallback((entry: HistoryEntry) => {
    restoreFocusRef.current = `delete-${domFragment(entry.id)}`;
    setPendingDeleteId(null);
  }, []);

  const confirmDelete = useCallback(
    (entry: HistoryEntry, primary: string) => {
      const index = filtered.findIndex((item) => item.entry.id === entry.id);
      const neighbour =
        index >= 0 ? (filtered[index + 1] ?? filtered[index - 1] ?? null) : (filtered[0] ?? null);

      if (neighbour) {
        restoreFocusRef.current = `open-${domFragment(neighbour.entry.id)}`;
      } else {
        restoreFocusRef.current = history.length <= 1 ? EMPTY_HISTORY_ID : NO_MATCHES_ID;
      }

      removeHistoryEntry(entry.id);
      setPendingDeleteId(null);
      setStatus(`Removed ${primary} from history.`);
    },
    [filtered, history.length],
  );

  const openClearDialog = useCallback(() => {
    restoreFocusRef.current = null;
    clearRestoreFocusRef.current = null;
    setPendingDeleteId(null);
    setStatus('');
    setClearOpen(true);
  }, []);

  const closeClearDialog = useCallback(() => {
    clearRestoreFocusRef.current = CLEAR_TRIGGER_ID;
    setClearOpen(false);
  }, []);

  const confirmClearAll = useCallback(() => {
    const removed = history.length;
    clearRestoreFocusRef.current = EMPTY_HISTORY_ID;
    clearHistory();
    setQuery('');
    setPlaceFilter(ALL_PLACES);
    setSort('newest');
    setPendingDeleteId(null);
    setClearOpen(false);
    setStatus(
      removed > 0
        ? `History cleared. ${pluralFlights(removed)} removed from this device.`
        : 'History cleared from this device.',
    );
  }, [history.length]);

  /* ---------------------------------- render --------------------------------- */

  const total = history.length;
  const shown = filtered.length;
  const resultText = filtersActive
    ? `Showing ${shown} of ${total} viewed ${total === 1 ? 'flight' : 'flights'}`
    : `${total} viewed ${total === 1 ? 'flight' : 'flights'}`;
  const heroCountText = !hydrated
    ? 'Loading history…'
    : `${pluralFlights(total)} in history`;

  return (
    <>
      <div className={`page ${styles.shell}`} ref={pageRef}>
        <header className={`pageHeader ${styles.hero}`}>
          <div className={styles.heroCopy}>
            <span className="eyebrow">Viewed flights</span>
            <h1 className="displayTitle">History</h1>
            <p className="lede">
              Flights you&apos;ve opened, with a snapshot of what was known at the time. Stored on this
              device only.
            </p>
            <p className={styles.heroNote}>
              <InfoIcon />
              <span>Only flights you open are saved — this is not a log of every aircraft overhead.</span>
            </p>
            <div className={styles.heroMeta}>
              <span className={`${styles.heroChip} ${styles.heroChipCount}`}>
                <HistoryIcon />
                {heroCountText}
              </span>
              <span className={styles.heroChip}>
                <ClockIcon />
                Kept for {HISTORY_RETENTION_DAYS} days
              </span>
            </div>
          </div>
          <div className={styles.heroActions}>
            <Link href="/" className={`btn btnPrimary ${styles.ctaBtn}`}>
              Find flights nearby
              <ArrowRightIcon />
            </Link>
          </div>
        </header>

        <div className={styles.layout}>
          <div className={styles.mainCol}>
            <p className={styles.statusLine} role="status" aria-live="polite" aria-atomic="true">
              {status}
            </p>

            {!hydrated ? (
              <div className={styles.loading} aria-busy="true">
                <p className={styles.loadingLabel} role="status">
                  <span className="spinner" aria-hidden="true" />
                  Loading your viewed-flight history…
                </p>
                <div className={styles.skeletonList} aria-hidden="true">
                  {SKELETON_KEYS.map((key) => (
                    <div key={key} className={styles.skeletonCard}>
                      <div className={`${styles.skelLine} ${styles.skelTitle}`} />
                      <div className={`${styles.skelLine} ${styles.skelMid}`} />
                      <div className={`${styles.skelLine} ${styles.skelRoute}`} />
                      <div className={styles.skelStats}>
                        <span />
                        <span />
                        <span />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : total === 0 ? (
              <div
                id={EMPTY_HISTORY_ID}
                className={styles.emptyPanel}
                tabIndex={-1}
                role="region"
                aria-labelledby="history-empty-title"
              >
                <span className={styles.emptyIcon} aria-hidden="true">
                  <HistoryIcon />
                </span>
                <h2 id="history-empty-title" className={styles.emptyTitle}>
                  No viewed flights yet
                </h2>
                <p className={styles.emptyText}>
                  Open a flight from the nearby list or map and it will be saved here with a snapshot of its
                  last-known details.
                </p>
                <p className={styles.emptyHint}>
                  History only records flights you choose to open. Flightsie does not keep a background log
                  of aircraft overhead.
                </p>
                <Link href="/" className={`btn btnPrimary ${styles.emptyBtn}`}>
                  Find flights nearby
                  <ArrowRightIcon />
                </Link>
              </div>
            ) : (
              <>
                <section className={styles.controls} aria-label="Search, filter and sort viewed flights">
                  <div className={styles.filters}>
                    <div className={`field ${styles.searchField}`}>
                      <label className="label" htmlFor="history-search">
                        Search
                      </label>
                      <div className={styles.searchWrap}>
                        <SearchIcon className={styles.searchIcon} />
                        <input
                          ref={searchInputRef}
                          id="history-search"
                          type="search"
                          className={`input ${styles.searchInput}`}
                          placeholder="Callsign, airline, airport, place…"
                          value={query}
                          onChange={handleQueryChange}
                          autoComplete="off"
                          autoCorrect="off"
                          spellCheck={false}
                          enterKeyHint="search"
                        />
                      </div>
                    </div>

                    <div className={`field ${styles.filterField}`}>
                      <label className="label" htmlFor="history-place">
                        Reference place
                      </label>
                      <div className={styles.selectWrap}>
                        <select
                          id="history-place"
                          className={`input ${styles.select}`}
                          value={placeFilter}
                          onChange={handlePlaceChange}
                        >
                          {placeOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDownIcon className={styles.selectChevron} />
                      </div>
                    </div>

                    <div className={`field ${styles.filterField}`}>
                      <label className="label" htmlFor="history-sort">
                        Sort by
                      </label>
                      <div className={styles.selectWrap}>
                        <select
                          id="history-sort"
                          className={`input ${styles.select}`}
                          value={sort}
                          onChange={handleSortChange}
                        >
                          <option value="newest">Newest first</option>
                          <option value="viewed">Most viewed</option>
                          <option value="callsign">Callsign A–Z</option>
                        </select>
                        <ChevronDownIcon className={styles.selectChevron} />
                      </div>
                    </div>
                  </div>

                  <div className={styles.listBar}>
                    <p className={styles.resultCount} role="status" aria-live="polite" aria-atomic="true">
                      {resultText}
                    </p>
                    {filtersActive && (
                      <button type="button" className={`btn ${styles.barBtn}`} onClick={clearFilters}>
                        Clear filters
                      </button>
                    )}
                    <button
                      type="button"
                      id={CLEAR_TRIGGER_ID}
                      className={`btn ${styles.barBtn} ${styles.clearAllBtn}`}
                      onClick={openClearDialog}
                      disabled={total === 0}
                    >
                      <TrashIcon />
                      Clear all
                    </button>
                  </div>
                </section>

                {shown === 0 ? (
                  <div
                    id={NO_MATCHES_ID}
                    className={styles.emptyPanel}
                    tabIndex={-1}
                    role="region"
                    aria-labelledby="history-no-matches-title"
                  >
                    <span className={styles.emptyIcon} aria-hidden="true">
                      <SearchIcon />
                    </span>
                    <h2 id="history-no-matches-title" className={styles.emptyTitle}>
                      No flights match your filters
                    </h2>
                    <p className={styles.emptyText}>
                      Try a different search term or reference place, or clear the filters to see all{' '}
                      {pluralFlights(total)}.
                    </p>
                    <button
                      type="button"
                      className={`btn btnPrimary ${styles.emptyBtn}`}
                      onClick={clearFilters}
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className={styles.groups}>
                    {groups.map((group) => {
                      const headingId = `history-day-${group.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
                      return (
                        <section key={group.key} className={styles.dayGroup} aria-labelledby={headingId}>
                          <div className={styles.dayHead}>
                            <h2 id={headingId} className={styles.dayTitle}>
                              {group.label}
                              <span className={styles.dayCount}>{pluralFlights(group.items.length)}</span>
                            </h2>
                          </div>
                          <ul className={styles.list}>
                            {group.items.map((item) => {
                              const key = domFragment(item.entry.id);
                              return (
                                <HistoryEntryCard
                                  key={item.entry.id}
                                  entry={item.entry}
                                  primary={item.primary}
                                  units={units}
                                  timeMode={timeMode}
                                  pendingDelete={pendingDeleteId === item.entry.id}
                                  openId={`open-${key}`}
                                  deleteId={`delete-${key}`}
                                  titleId={`history-title-${key}`}
                                  cancelButtonRef={cancelDeleteRef}
                                  onRequestDelete={requestDelete}
                                  onCancelDelete={cancelDelete}
                                  onConfirmDelete={confirmDelete}
                                />
                              );
                            })}
                          </ul>
                        </section>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          <aside className={styles.aside} aria-label="How history is stored">
            <div className={styles.infoCard}>
              <div className={styles.infoHead}>
                <span className={styles.infoIcon} aria-hidden="true">
                  <ShieldIcon />
                </span>
                <h2 className={styles.infoTitle}>Private to this browser</h2>
              </div>
              <p className={styles.infoText}>
                Viewed-flight history is saved in this browser&apos;s local storage and never uploaded.
                There are no accounts or cloud sync in this build.
              </p>
              <ul className={styles.infoList}>
                <li>
                  <ClockIcon />
                  <span>
                    Kept for {HISTORY_RETENTION_DAYS} days, capped at {MAX_HISTORY_ENTRIES} flights
                  </span>
                </li>
                <li>
                  <PlaneIcon />
                  <span>Only flights you open are recorded — never all aircraft overhead</span>
                </li>
                <li>
                  <HistoryIcon />
                  <span>
                    &ldquo;View flight&rdquo; loads live data when available, otherwise the saved snapshot
                  </span>
                </li>
                <li>
                  <TrashIcon />
                  <span>
                    Clear entries here or from{' '}
                    <Link href="/settings" className={styles.infoLink}>
                      Settings
                    </Link>
                  </span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>

      {clearOpen && (
        <ClearHistoryDialog count={total} onCancel={closeClearDialog} onConfirm={confirmClearAll} />
      )}
    </>
  );
}
