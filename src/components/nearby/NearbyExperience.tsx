'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { RADIUS_MAX_KM, RADIUS_PRESETS_KM } from '@/lib/constants';
import { formatAge } from '@/lib/format';
import { selectPlace, setRadius, setReference, useAppState } from '@/lib/client/store';
import type {
  FeedState,
  FlightWithDistance,
  PlaceResult,
  ReferenceSource,
} from '@/lib/types';
import { FlightList } from './FlightList';
import type { FlightListStatus } from './FlightList';
import { PlaceSearch } from './PlaceSearch';
import { RadiusControl } from './RadiusControl';
import { flightDetailHref } from './links';
import { useNearbyFlights } from './useNearbyFlights';
import styles from './NearbyExperience.module.css';

const ONBOARDING_DISMISS_KEY = 'flightsie.nearby.demoDismissed.v1';
const CLOCK_TICK_MS = 5_000;

const NearbyMap = dynamic(() => import('../map/NearbyMap'), {
  ssr: false,
  loading: () => <MapPlaceholder label="Loading map…" />,
});

type Tone = 'neutral' | 'accent' | 'success' | 'warm' | 'danger';

interface StatusPillInfo {
  label: string;
  tone: Tone;
  busy: boolean;
}

const SOURCE_META: Record<ReferenceSource, { label: string; className: string }> = {
  place: { label: 'Saved place', className: styles.badgePlace },
  device: { label: 'Current location', className: styles.badgeDevice },
  search: { label: 'Search', className: styles.badgeSearch },
  demo: { label: 'Demo', className: styles.badgeDemo },
};

const TONE_CLASS: Record<Tone, string> = {
  neutral: styles.toneNeutral,
  accent: styles.toneAccent,
  success: styles.toneSuccess,
  warm: styles.toneWarm,
  danger: styles.toneDanger,
};

function MapPlaceholder({ label }: { label: string }) {
  return (
    <div className={styles.mapPlaceholder} role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function LocateIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="6.8" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M12 2.4v3.2M12 18.4v3.2M2.4 12h3.2M18.4 12h3.2" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 21s6.2-5.2 6.2-10.1A6.2 6.2 0 0 0 5.8 10.9C5.8 15.8 12 21 12 21Z" />
      <circle cx="12" cy="10.7" r="2.2" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M19.5 12a7.5 7.5 0 0 1-13 5.1" />
      <path d="M4.5 12a7.5 7.5 0 0 1 13-5.1" />
      <path d="M17.5 3.6v3.4h-3.4" />
      <path d="M6.5 20.4V17h3.4" />
    </svg>
  );
}

function geolocationErrorMessage(error: GeolocationPositionError): string {
  if (error.code === 1) {
    return 'Location permission was denied. Allow location access in your browser, or search for a place instead.';
  }
  if (error.code === 2) {
    return 'Your location is not available right now. Try again or search for a place.';
  }
  if (error.code === 3) {
    return 'Finding your location took too long. Try again or search for a place.';
  }
  return "Couldn't determine your location. Try again or search for a place.";
}

function computeStatusPill(args: {
  hydrated: boolean;
  hasData: boolean;
  feedState: FeedState;
  isCurrent: boolean;
  isRefreshing: boolean;
  hasError: boolean;
  lastUpdatedAt: number | null;
  now: number | null;
}): StatusPillInfo {
  const { hydrated, hasData, feedState, isCurrent, isRefreshing, hasError, lastUpdatedAt, now } = args;

  if (!hydrated) return { label: 'Loading', tone: 'neutral', busy: true };
  if (!hasData) {
    if (hasError && !isRefreshing) return { label: 'Unavailable', tone: 'danger', busy: false };
    return { label: 'Scanning', tone: 'accent', busy: true };
  }
  if (isRefreshing) return { label: 'Updating', tone: 'accent', busy: true };
  if (hasError) return { label: 'Update failed', tone: 'danger', busy: false };
  if (!isCurrent) return { label: 'Updating', tone: 'accent', busy: false };
  if (feedState === 'unavailable') return { label: 'Feed unavailable', tone: 'danger', busy: false };
  if (feedState === 'stale') return { label: 'Stale data', tone: 'warm', busy: false };
  if (feedState === 'degraded') return { label: 'Degraded feed', tone: 'warm', busy: false };

  const ageLabel =
    lastUpdatedAt !== null && now !== null
      ? formatAge(Math.max(0, (now - lastUpdatedAt) / 1000))
      : 'just now';
  return { label: `Live · ${ageLabel}`, tone: 'success', busy: false };
}

export function NearbyExperience() {
  const router = useRouter();
  const { reference, places, activePlaceId, settings, hydrated } = useAppState();
  const nearby = useNearbyFlights(reference, hydrated);
  const { data, flights, isCurrent, isRefreshing, error, lastUpdatedAt, refresh } = nearby;

  const [highlightHex, setHighlightHex] = useState<string | null>(null);
  const [geoPending, setGeoPending] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [demoDismissed, setDemoDismissed] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const geoTokenRef = useRef(0);

  // Read the session-only onboarding dismissal flag after mount (SSR-safe).
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(ONBOARDING_DISMISS_KEY) === '1') {
        setDemoDismissed(true);
      }
    } catch {
      // Session storage can be unavailable in private mode; the prompt simply reappears.
    }
  }, []);

  // Cheap clock so "Live · 6s ago" stays current without refetching.
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Invalidate any pending geolocation callback on unmount.
  useEffect(() => {
    return () => {
      geoTokenRef.current += 1;
    };
  }, []);

  const dismissOnboarding = useCallback(() => {
    setDemoDismissed(true);
    try {
      window.sessionStorage.setItem(ONBOARDING_DISMISS_KEY, '1');
    } catch {
      // ignore storage failures
    }
  }, []);

  const handleUseMyLocation = useCallback(() => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator) || !navigator.geolocation) {
      setGeoError('Location is not supported by this browser. Search for a place instead.');
      return;
    }

    const token = ++geoTokenRef.current;
    setGeoPending(true);

    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (geoTokenRef.current !== token) return;
          setGeoPending(false);
          const { latitude, longitude } = position.coords;
          if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            Math.abs(latitude) > 90 ||
            Math.abs(longitude) > 180
          ) {
            setGeoError('Your browser returned an invalid location. Try again or search for a place.');
            return;
          }
          setGeoError(null);
          setReference({
            lat: latitude,
            lon: longitude,
            label: 'Current location',
            source: 'device',
          });
        },
        (geoPositionError) => {
          if (geoTokenRef.current !== token) return;
          setGeoPending(false);
          setGeoError(geolocationErrorMessage(geoPositionError));
        },
        { enableHighAccuracy: false, timeout: 12_000, maximumAge: 60_000 },
      );
    } catch {
      if (geoTokenRef.current === token) {
        setGeoPending(false);
        setGeoError("Couldn't start location lookup. Try again or search for a place.");
      }
    }
  }, []);

  const handlePlaceSelect = useCallback((result: PlaceResult) => {
    if (!Number.isFinite(result.lat) || !Number.isFinite(result.lon)) return;
    const label = (result.name || result.label || 'Selected place').trim() || 'Selected place';
    setGeoError(null);
    setReference({ lat: result.lat, lon: result.lon, label, source: 'search' });
  }, []);

  const handleSelectSavedPlace = useCallback((id: string) => {
    setGeoError(null);
    selectPlace(id);
  }, []);

  const handleRadiusChange = useCallback((radiusKm: number) => {
    setRadius(radiusKm);
  }, []);

  const handleHighlightFlight = useCallback((hex: string | null) => {
    setHighlightHex(hex);
  }, []);

  const handleOpenFlight = useCallback(
    (flight: FlightWithDistance) => {
      router.push(flightDetailHref(flight));
    },
    [router],
  );

  const nextRadiusKm = useMemo(() => {
    if (reference.radiusKm >= RADIUS_MAX_KM) return null;
    const nextPreset = RADIUS_PRESETS_KM.find((preset) => preset > reference.radiusKm);
    return nextPreset ?? RADIUS_MAX_KM;
  }, [reference.radiusKm]);

  const handleWidenRadius = useCallback(() => {
    if (nextRadiusKm !== null) setRadius(nextRadiusKm);
  }, [nextRadiusKm]);

  const feed = data?.feed ?? null;
  const count = data?.count ?? 0;
  const showOnboarding =
    hydrated && reference.source === 'demo' && places.length === 0 && !demoDismissed;
  const sourceMeta = SOURCE_META[reference.source] ?? SOURCE_META.demo;

  // What the list should show right now.
  let listStatus: FlightListStatus;
  if (!hydrated) {
    listStatus = 'loading';
  } else if (!data) {
    listStatus = error && !isRefreshing ? 'error' : 'loading';
  } else if (data.feed.state === 'unavailable' && data.flights.length === 0) {
    listStatus = 'unavailable';
  } else {
    listStatus = 'ready';
  }

  // Big count in the header. Never present "0 flights" when the feed is unavailable or failed.
  const feedUnavailable = feed?.state === 'unavailable';
  let countValue = '—';
  let countText: string;
  if (!hydrated) {
    countText = 'Preparing nearby airspace…';
  } else if (data && feedUnavailable && count === 0) {
    countText = `Live count unavailable within ${reference.radiusKm} km`;
  } else if (data && isCurrent) {
    countValue = String(count);
    countText = `${count === 1 ? 'flight' : 'flights'} within ${reference.radiusKm} km`;
  } else if (data) {
    countValue = '…';
    countText = `Updating within ${reference.radiusKm} km`;
  } else if (error) {
    countText = `Live count unavailable within ${reference.radiusKm} km`;
  } else {
    countText = `Scanning within ${reference.radiusKm} km`;
  }

  const statusPill = computeStatusPill({
    hydrated,
    hasData: Boolean(data),
    feedState: feed?.state ?? 'live',
    isCurrent,
    isRefreshing,
    hasError: Boolean(error),
    lastUpdatedAt,
    now,
  });

  // Polite live region: only count / freshness changes, so polling doesn't chatter.
  const liveMessage = useMemo(() => {
    if (!hydrated || !data || !isCurrent) return '';
    if (data.feed.state === 'unavailable' && data.flights.length === 0) {
      return 'Live flight feed is unavailable.';
    }
    const flightWord = data.count === 1 ? 'flight' : 'flights';
    const staleSuffix = data.feed.state === 'stale' ? ' Feed data is stale.' : '';
    return `${data.count} ${flightWord} within ${reference.radiusKm} kilometers of ${reference.label}.${staleSuffix}`;
  }, [hydrated, data, isCurrent, reference.radiusKm, reference.label]);

  const showRefreshError = Boolean(error && data && !isRefreshing);

  const feedNotice = useMemo(() => {
    if (!data || !feed || feed.state === 'live') return null;
    if (feed.state === 'unavailable') {
      if (data.flights.length === 0) return null; // rendered as the primary unavailable state
      return {
        tone: 'danger' as const,
        title: 'Live feed unavailable',
        message:
          feed.message ||
          'The ADS-B feed is not reporting right now. Aircraft shown may be outdated or incomplete.',
      };
    }
    if (feed.state === 'stale') {
      const ageDetail =
        feed.dataAgeSec !== null && Number.isFinite(feed.dataAgeSec)
          ? `The newest position was reported ${formatAge(feed.dataAgeSec)}.`
          : 'Aircraft positions may be out of date.';
      return {
        tone: 'warm' as const,
        title: 'Feed data is stale',
        message: feed.message || `${ageDetail} Positions refresh automatically.`,
      };
    }
    return {
      tone: 'warm' as const,
      title: 'Feed reporting degraded',
      message: feed.message || 'The feed is arriving slower than usual. Some aircraft may be missing.',
    };
  }, [data, feed]);

  const attributions = data?.attribution ?? [];
  const refreshDisabled = !hydrated || isRefreshing;

  return (
    <div className={styles.experience}>
      <section className={styles.mapColumn} aria-label="Aircraft map">
        {hydrated ? (
          <NearbyMap
            reference={reference}
            flights={flights}
            units={settings.units}
            highlightHex={highlightHex}
            onSelectFlight={handleOpenFlight}
            onHighlightFlight={handleHighlightFlight}
          />
        ) : (
          <MapPlaceholder label="Loading map…" />
        )}
      </section>

      <section className={styles.panelColumn} aria-label="Nearby flights and controls">
        <header className={styles.summary}>
          <div className={styles.summaryTop}>
            <h1 className={styles.kicker}>Nearby airspace</h1>
            <button
              type="button"
              className={`iconBtn ${styles.refreshBtn} ${isRefreshing ? styles.refreshSpin : ''}`}
              onClick={refresh}
              aria-label="Refresh nearby flights"
              title="Refresh nearby flights"
              disabled={refreshDisabled}
            >
              <RefreshIcon />
            </button>
          </div>

          <div className={styles.refRow}>
            <span className={styles.refIcon} aria-hidden="true">
              <PinIcon />
            </span>
            <span className={styles.refName}>{reference.label}</span>
            <span className={`chip ${styles.sourceBadge} ${sourceMeta.className}`}>
              {sourceMeta.label}
            </span>
          </div>

          <div className={styles.statsRow}>
            <p className={styles.countGroup}>
              <span className={styles.countValue} aria-hidden="true">
                {countValue}
              </span>
              <span className={styles.countText} aria-hidden="true">
                {countText}
              </span>
            </p>
            <span
              className={`${styles.statusPill} ${TONE_CLASS[statusPill.tone]} ${
                statusPill.busy ? styles.statusBusy : ''
              }`}
            >
              <span className={styles.statusDot} aria-hidden="true" />
              <span>{statusPill.label}</span>
            </span>
          </div>

          <div className="visuallyHidden" role="status" aria-live="polite" aria-atomic="true">
            {liveMessage}
          </div>
        </header>

        {!hydrated ? (
          <div className={styles.controlsLoading} role="status">
            <span className="spinner" aria-hidden="true" />
            <span>Loading your places and preferences…</span>
          </div>
        ) : showOnboarding ? (
          <section className={styles.onboarding} aria-labelledby="onboarding-title">
            <div className={styles.onboardingHead}>
              <span className={styles.onboardingIcon} aria-hidden="true">
                <LocateIcon size={22} />
              </span>
              <div className={styles.onboardingCopy}>
                <h2 id="onboarding-title" className={styles.onboardingTitle}>
                  Find flights near you
                </h2>
                <p className={styles.onboardingText}>
                  Share your location or search for a town or airport to see aircraft overhead.
                  You&apos;re viewing Berlin as a demo for now.
                </p>
              </div>
            </div>

            <div className={styles.onboardingActions}>
              <button
                type="button"
                className={`btn btnPrimary ${styles.onboardingPrimary}`}
                onClick={handleUseMyLocation}
                disabled={geoPending}
              >
                {geoPending ? (
                  <span className={`spinner ${styles.btnSpinner}`} aria-hidden="true" />
                ) : (
                  <LocateIcon />
                )}
                <span>{geoPending ? 'Locating…' : 'Use my location'}</span>
              </button>
              <button type="button" className={`btn ${styles.onboardingSecondary}`} onClick={dismissOnboarding}>
                Continue with demo (Berlin)
              </button>
            </div>

            {geoError && (
              <p className={styles.inlineError} role="alert">
                {geoError}
              </p>
            )}

            <div className={styles.onboardingSearch}>
              <PlaceSearch onSelect={handlePlaceSelect} />
            </div>
          </section>
        ) : (
          <section className={styles.controls} aria-label="Location controls">
            <div className={styles.switcher}>
              <div className={styles.chipRow} role="group" aria-label="Choose a location">
                {places.map((place) => {
                  const active = activePlaceId === place.id && reference.source === 'place';
                  return (
                    <button
                      key={place.id}
                      type="button"
                      className={`${styles.placeChip} ${active ? styles.placeChipActive : ''}`}
                      aria-pressed={active}
                      onClick={() => handleSelectSavedPlace(place.id)}
                      title={`Use saved place ${place.label}`}
                    >
                      <span
                        className={styles.placeDot}
                        style={place.color ? { backgroundColor: place.color } : undefined}
                        aria-hidden="true"
                      />
                      <span className={styles.placeLabel}>{place.label}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  className={`${styles.placeChip} ${styles.locChip}`}
                  onClick={handleUseMyLocation}
                  disabled={geoPending}
                  aria-label="Use my current location"
                >
                  <LocateIcon />
                  <span>{geoPending ? 'Locating…' : 'My location'}</span>
                </button>

                <Link href="/places" prefetch={false} className={`${styles.placeChip} ${styles.manageChip}`}>
                  <span>{places.length === 0 ? 'Save a place' : 'Manage places'}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>

              {geoError && (
                <p className={styles.inlineError} role="alert">
                  {geoError}
                </p>
              )}

              <PlaceSearch onSelect={handlePlaceSelect} />
            </div>
          </section>
        )}

        {hydrated && (
          <section className={styles.radiusCard} aria-label="Radius control">
            <RadiusControl value={reference.radiusKm} onChange={handleRadiusChange} />
          </section>
        )}

        {showRefreshError && error && (
          <div className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
            <div className={styles.noticeText}>
              <strong>Couldn&apos;t refresh nearby flights</strong>
              <span>{error.message} Showing the last update.</span>
            </div>
            <button
              type="button"
              className={`btn btnSmall ${styles.noticeBtn}`}
              onClick={refresh}
            >
              Try again
            </button>
          </div>
        )}

        {feedNotice && (
          <div
            className={`${styles.notice} ${
              feedNotice.tone === 'danger' ? styles.noticeDanger : styles.noticeWarm
            }`}
            role="status"
          >
            <div className={styles.noticeText}>
              <strong>{feedNotice.title}</strong>
              <span>{feedNotice.message}</span>
            </div>
          </div>
        )}

        <FlightList
          status={listStatus}
          flights={flights}
          units={settings.units}
          referenceLabel={reference.label}
          radiusKm={reference.radiusKm}
          feed={feed}
          errorMessage={error?.message ?? null}
          highlightHex={highlightHex}
          nextRadiusKm={nextRadiusKm}
          onHighlight={handleHighlightFlight}
          onRetry={refresh}
          onWidenRadius={handleWidenRadius}
        />

        <footer className={styles.attribution} aria-label="Data attribution">
          {attributions.length > 0 && (
            <>
              <span className={styles.attrLabel}>Flight data</span>
              {attributions.map((item, index) => {
                const href = /^https?:\/\//i.test(item.url) ? item.url : null;
                const text = `${item.name}${item.note ? ` (${item.note})` : ''}`;
                return href ? (
                  <a
                    key={`${item.name}-${index}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.attrLink}
                  >
                    {text}
                  </a>
                ) : (
                  <span key={`${item.name}-${index}`}>{text}</span>
                );
              })}
              <span className={styles.attrSep} aria-hidden="true">
                ·
              </span>
            </>
          )}
          <span className={styles.attrLabel}>Map</span>
          <a
            href="https://openfreemap.org"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.attrLink}
          >
            OpenFreeMap
          </a>
        </footer>
      </section>
    </div>
  );
}
