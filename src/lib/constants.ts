/** Shared product constants. The radius floor/ceiling was explicitly confirmed for this phase. */
export const RADIUS_MIN_KM = 5;
export const RADIUS_MAX_KM = 50;
export const RADIUS_DEFAULT_KM = 5;
export const RADIUS_PRESETS_KM = [5, 10, 25, 50] as const;

/** Upstream ADS-B age limits, in seconds. */
export const FRESHNESS_WINDOW_SEC = 90;
export const STALE_WINDOW_SEC = 300;

export const MAX_SAVED_PLACES = 25;
export const MAX_HISTORY_ENTRIES = 200;
export const HISTORY_RETENTION_DAYS = 365;

export const REFRESH_INTERVAL_MS = 10_000;
export const GEO_QUERY_BUFFER_KM = 15;

/** Demo / fallback reference used before a user chooses a place. */
export const DEMO_REFERENCE = {
  lat: 52.52,
  lon: 13.405,
  label: 'Berlin (demo)',
  radiusKm: RADIUS_DEFAULT_KM,
} as const;

export const APP_NAME = 'Flightsie';
export const APP_DESCRIPTION =
  'See which aircraft are overhead right now, open a flight, and inspect a type-aware 3D aircraft model.';
