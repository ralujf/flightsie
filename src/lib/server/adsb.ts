import { callsignToFlightNumber } from '@/lib/format';
import type { Attribution, Flight } from '@/lib/types';
import { MemoryCache } from '@/lib/server/cache';
import {
  bufferedQueryRadiusNm,
  isValidCoordinates,
  snapToCell,
  type LatLon,
  type NearbyQuery,
} from '@/lib/server/geo';
import { DEFAULT_USER_AGENT, fetchJson } from '@/lib/server/http';

/* -------------------------------- Constants -------------------------------- */

export const ADSB_PROVIDER_NAME = 'adsb.lol';
export const ADSB_DEFAULT_BASE_URL = 'https://api.adsb.lol';
export const ADSB_NEARBY_TTL_MS = 8_000;
export const ADSB_DETAIL_TTL_MS = 6_000;
export const ADSB_NEARBY_TIMEOUT_MS = 6_500;
export const ADSB_DETAIL_TIMEOUT_MS = 6_000;
/** How old a cached nearby snapshot may be when served as a stale fallback. */
export const ADSB_STALE_SNAPSHOT_MAX_MS = 10 * 60 * 1000;

export const NEARBY_CACHE_CONTROL = 'public, s-maxage=8, stale-while-revalidate=22';

export const NEARBY_ATTRIBUTION: Attribution[] = [
  {
    name: 'adsb.lol',
    url: 'https://adsb.lol',
    note: 'Community-run ADS-B network. Coverage varies by location, altitude and receiver availability.',
  },
];

/* --------------------------------- Types ----------------------------------- */

/** Raw aircraft record as returned in adsb.lol `ac` arrays (readsb JSON schema). */
export interface AdsbRawAircraft {
  hex?: unknown;
  flight?: unknown;
  r?: unknown;
  t?: unknown;
  lat?: unknown;
  lon?: unknown;
  alt_baro?: unknown;
  alt_geom?: unknown;
  gs?: unknown;
  track?: unknown;
  true_heading?: unknown;
  mag_heading?: unknown;
  baro_rate?: unknown;
  geom_rate?: unknown;
  squawk?: unknown;
  category?: unknown;
  emergency?: unknown;
  seen_pos?: unknown;
  seen?: unknown;
  on_ground?: unknown;
  [key: string]: unknown;
}

export interface AdsbSnapshot {
  /** Normalized flights that had a valid position. */
  flights: Flight[];
  /** Provider time (`now`) in epoch milliseconds, falling back to fetch time. */
  providerNow: number;
  /** Local clock time when the snapshot was fetched. */
  fetchedAt: number;
}

/* --------------------------------- Config ---------------------------------- */

export function getAdsbLolBaseUrl(): string {
  const configured = process.env.ADSB_LOL_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : ADSB_DEFAULT_BASE_URL;
  return base.replace(/\/+$/, '');
}

function adsbHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': process.env.GEOCODER_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
  };
  const auth = process.env.ADSB_LOL_AUTH_HEADER?.trim();
  if (auth) headers.Authorization = auth;
  return headers;
}

/* ----------------------------- Parsing helpers ------------------------------ */

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asNonNegativeNumber(value: unknown): number | null {
  const num = asNumber(value);
  return num !== null && num >= 0 ? num : null;
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const num = asNumber(value);
    if (num !== null) return num;
  }
  return null;
}

/**
 * Normalizes a single adsb.lol aircraft record to the shared `Flight` shape.
 * Returns null when the record has no usable ICAO address or position.
 * Ground aircraft are returned with `onGround: true` (callers exclude them).
 */
export function normalizeAdsbAircraft(raw: AdsbRawAircraft, nowMs: number): Flight | null {
  const hex = asTrimmedString(raw.hex)?.toLowerCase() ?? null;
  if (!hex) return null;

  const lat = asNumber(raw.lat);
  const lon = asNumber(raw.lon);
  if (lat === null || lon === null || !isValidCoordinates(lat, lon)) return null;

  const callsign = asTrimmedString(raw.flight);
  const typeCode = asTrimmedString(raw.t)?.toUpperCase() ?? null;
  const registration = asTrimmedString(raw.r);

  const altBaro = asNumber(raw.alt_baro);
  const altGeom = asNumber(raw.alt_geom);
  const onGround = raw.alt_baro === 'ground' || raw.on_ground === true;

  let altitudeFt: number | null = null;
  let altitudeSource: Flight['altitudeSource'] = null;
  if (altBaro !== null) {
    altitudeFt = altBaro;
    altitudeSource = 'barometric';
  } else if (altGeom !== null) {
    altitudeFt = altGeom;
    altitudeSource = 'geometric';
  }

  const groundSpeedKt = asNumber(raw.gs);
  const trackDeg = firstNumber(raw.track, raw.true_heading, raw.mag_heading);
  const headingDeg = firstNumber(raw.true_heading, raw.mag_heading);
  const verticalRateFpm = firstNumber(raw.baro_rate, raw.geom_rate);
  const squawk = asTrimmedString(raw.squawk);
  const category = asTrimmedString(raw.category);

  const emergencyRaw = asTrimmedString(raw.emergency);
  const emergency = emergencyRaw && emergencyRaw.toLowerCase() !== 'none' ? emergencyRaw : null;

  const seenPosSec = asNonNegativeNumber(raw.seen_pos) ?? asNonNegativeNumber(raw.seen) ?? 0;
  const baseMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const sourceTime = new Date(baseMs - seenPosSec * 1000).toISOString();

  return {
    hex,
    callsign,
    flightNumber: callsignToFlightNumber(callsign),
    registration,
    typeCode,
    typeName: null,
    manufacturer: null,
    operator: null,
    airline: null,
    airlineIata: null,
    origin: null,
    destination: null,
    routeSource: null,

    lat,
    lon,

    altitudeFt,
    altitudeSource,
    altitudeGeometricFt: altGeom,
    groundSpeedKt,
    trackDeg,
    headingDeg,
    verticalRateFpm,
    squawk,
    category,
    onGround,
    emergency,

    ageSec: seenPosSec,
    seenPosSec,
    sourceTime,
    stale: false,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses an adsb.lol v2 response body (`{ ac, now, total }`) into a snapshot.
 * Throws when the body does not have the expected shape.
 */
export function parseAdsbResponse(body: unknown, fetchedAtMs: number): AdsbSnapshot {
  if (!isRecord(body) || !Array.isArray(body.ac)) {
    throw new Error('Malformed adsb.lol response');
  }

  const rawNow = asNumber(body.now);
  const providerNow = rawNow !== null && rawNow > 0 ? rawNow : fetchedAtMs;

  const flights: Flight[] = [];
  for (const item of body.ac) {
    if (!isRecord(item)) continue;
    const flight = normalizeAdsbAircraft(item as AdsbRawAircraft, providerNow);
    if (flight) flights.push(flight);
  }

  return { flights, providerNow, fetchedAt: fetchedAtMs };
}

/* ------------------------------ Query building ------------------------------ */

export interface NearbyRequest {
  url: string;
  cell: LatLon;
  queryRadiusNm: number;
  cacheKey: string;
}

function formatCoord(value: number): string {
  const fixed = Number(value.toFixed(4));
  return String(Object.is(fixed, -0) ? 0 : fixed);
}

export function buildNearbyRequest(params: NearbyQuery): NearbyRequest {
  const cell = snapToCell(params.lat, params.lon);
  const queryRadiusNm = bufferedQueryRadiusNm(params.radiusKm);
  const url = `${getAdsbLolBaseUrl()}/v2/point/${formatCoord(cell.lat)}/${formatCoord(cell.lon)}/${queryRadiusNm}`;
  const cacheKey = `${cell.lat.toFixed(3)},${cell.lon.toFixed(3)},${queryRadiusNm}`;
  return { url, cell, queryRadiusNm, cacheKey };
}

/* --------------------------------- Caches ---------------------------------- */

const nearbyCache = new MemoryCache<AdsbSnapshot>(400);
const hexCache = new MemoryCache<AdsbSnapshot>(500);

async function fetchNearbySnapshot(request: NearbyRequest): Promise<AdsbSnapshot> {
  const result = await fetchJson(request.url, {
    timeoutMs: ADSB_NEARBY_TIMEOUT_MS,
    headers: adsbHeaders(),
  });
  const fetchedAt = Date.now();
  return parseAdsbResponse(result.body, fetchedAt);
}

export interface NearbyUpstreamResult {
  snapshot: AdsbSnapshot | null;
  state: 'live' | 'stale' | 'unavailable';
}

/**
 * Fetches nearby aircraft for a snapped grid cell, serving a short-lived cache
 * and falling back to a stale snapshot (or `unavailable`) on upstream failure.
 */
export async function getNearbySnapshot(params: NearbyQuery): Promise<NearbyUpstreamResult> {
  const request = buildNearbyRequest(params);

  try {
    const snapshot = await nearbyCache.getOrLoad(request.cacheKey, ADSB_NEARBY_TTL_MS, () =>
      fetchNearbySnapshot(request),
    );
    return { snapshot, state: 'live' };
  } catch {
    const stale = nearbyCache.peek(request.cacheKey);
    if (stale && Date.now() - stale.storedAt <= ADSB_STALE_SNAPSHOT_MAX_MS) {
      return { snapshot: stale.value, state: 'stale' };
    }
    return { snapshot: null, state: 'unavailable' };
  }
}

export type HexLookupResult =
  | { ok: true; snapshot: AdsbSnapshot }
  | { ok: false; reason: 'not-found' | 'unavailable' };

/** Looks up a single aircraft by 6-character hex via adsb.lol `/v2/hex/{hex}`. */
export async function getAircraftSnapshotByHex(hex: string): Promise<HexLookupResult> {
  const key = hex.trim().toLowerCase();
  const url = `${getAdsbLolBaseUrl()}/v2/hex/${encodeURIComponent(key)}`;

  try {
    const snapshot = await hexCache.getOrLoad(key, ADSB_DETAIL_TTL_MS, async () => {
      const result = await fetchJson(url, {
        timeoutMs: ADSB_DETAIL_TIMEOUT_MS,
        headers: adsbHeaders(),
        allow404: true,
      });
      const fetchedAt = Date.now();
      if (result.status === 404) {
        return { flights: [], providerNow: fetchedAt, fetchedAt };
      }
      return parseAdsbResponse(result.body, fetchedAt);
    });

    if (snapshot.flights.length === 0) {
      return { ok: false, reason: 'not-found' };
    }
    return { ok: true, snapshot };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Test hook: clears the module-level ADS-B caches. */
export function clearAdsbCaches(): void {
  nearbyCache.clear();
  hexCache.clear();
}
