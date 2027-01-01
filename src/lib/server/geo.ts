import { FRESHNESS_WINDOW_SEC, RADIUS_DEFAULT_KM, RADIUS_MAX_KM, RADIUS_MIN_KM } from '@/lib/constants';
import type { Flight, FlightWithDistance } from '@/lib/types';

/* ---------------------------------- Types --------------------------------- */

export interface LatLon {
  lat: number;
  lon: number;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

export interface NearbyQuery {
  lat: number;
  lon: number;
  radiusKm: number;
}

/* --------------------------- Coordinate validation ------------------------- */

export const EARTH_RADIUS_KM = 6371.0088;
/** Half-width of the spatial grid cell in degrees used to snap nearby queries. */
export const CELL_SIZE_DEG = 0.25;
/** adsb.lol `point` radius is in nautical miles. */
export const KM_PER_NAUTICAL_MILE = 1.852;
/** Smallest upstream query radius we ever request, in nautical miles. */
export const MIN_QUERY_RADIUS_NM = 35;
export const MAX_NEARBY_RESULTS = 200;

export function isValidLatitude(lat: number): boolean {
  return typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90;
}

export function isValidLongitude(lon: number): boolean {
  return typeof lon === 'number' && Number.isFinite(lon) && lon >= -180 && lon <= 180;
}

export function isValidCoordinates(lat: number, lon: number): boolean {
  return isValidLatitude(lat) && isValidLongitude(lon);
}

/** Strict decimal number parsing; rejects empty strings, hex, `Infinity`, etc. */
export function parseFiniteNumber(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export function isValidHex(hex: string): boolean {
  return /^[0-9a-f]{6}$/i.test(hex);
}

/* ------------------------------ Query parsing ------------------------------ */

export function parseNearbyQuery(params: URLSearchParams): ParseResult<NearbyQuery> {
  const latRaw = params.get('lat');
  if (latRaw === null || latRaw.trim() === '') {
    return { ok: false, code: 'INVALID_LAT', message: 'Query parameter "lat" is required and must be a number between -90 and 90.' };
  }
  const lat = parseFiniteNumber(latRaw);
  if (lat === null || !isValidLatitude(lat)) {
    return { ok: false, code: 'INVALID_LAT', message: 'Query parameter "lat" must be a number between -90 and 90.' };
  }

  const lonRaw = params.get('lon');
  if (lonRaw === null || lonRaw.trim() === '') {
    return { ok: false, code: 'INVALID_LON', message: 'Query parameter "lon" is required and must be a number between -180 and 180.' };
  }
  const lon = parseFiniteNumber(lonRaw);
  if (lon === null || !isValidLongitude(lon)) {
    return { ok: false, code: 'INVALID_LON', message: 'Query parameter "lon" must be a number between -180 and 180.' };
  }

  let radiusKm = RADIUS_DEFAULT_KM;
  const radiusRaw = params.get('radiusKm');
  if (radiusRaw !== null && radiusRaw.trim() !== '') {
    const parsedRadius = parseFiniteNumber(radiusRaw);
    if (
      parsedRadius === null ||
      parsedRadius < RADIUS_MIN_KM ||
      parsedRadius > RADIUS_MAX_KM
    ) {
      return {
        ok: false,
        code: 'INVALID_RADIUS',
        message: `Query parameter "radiusKm" must be a number between ${RADIUS_MIN_KM} and ${RADIUS_MAX_KM}.`,
      };
    }
    radiusKm = parsedRadius;
  }

  return { ok: true, value: { lat, lon, radiusKm } };
}

/**
 * Optional reference point for the detail endpoint. Returns null unless both
 * `lat` and `lon` are present and valid; invalid values are simply ignored.
 */
export function parseOptionalReference(params: URLSearchParams): LatLon | null {
  const lat = parseFiniteNumber(params.get('lat'));
  const lon = parseFiniteNumber(params.get('lon'));
  if (lat === null || lon === null) return null;
  if (!isValidCoordinates(lat, lon)) return null;
  return { lat, lon };
}

/* ------------------------------- Geo math ---------------------------------- */

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Great-circle distance in kilometres (haversine). */
export function distanceKm(from: LatLon, to: LatLon): number {
  const phi1 = toRadians(from.lat);
  const phi2 = toRadians(to.lat);
  const dPhi = toRadians(to.lat - from.lat);
  const dLambda = toRadians(to.lon - from.lon);
  const a =
    Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);
  const clamped = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
  return EARTH_RADIUS_KM * c;
}

/** Initial great-circle bearing in degrees, normalised to [0, 360). */
export function initialBearingDeg(from: LatLon, to: LatLon): number {
  const phi1 = toRadians(from.lat);
  const phi2 = toRadians(to.lat);
  const dLambda = toRadians(to.lon - from.lon);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = Math.atan2(y, x);
  return (toDegrees(theta) + 360) % 360;
}

export function roundDistanceKm(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundBearingDeg(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  const normalized = ((rounded % 360) + 360) % 360;
  // Re-parse to trim binary floating-point noise (e.g. 178.20000000000002).
  return Number(normalized.toFixed(1)) % 360;
}

/* ------------------------------ Spatial grid ------------------------------- */

/** Snaps a coordinate to the centre of a coarse grid cell. */
export function snapToCell(lat: number, lon: number, cellSize = CELL_SIZE_DEG): LatLon {
  const cellLat = (Math.floor(lat / cellSize) + 0.5) * cellSize;
  const cellLon = (Math.floor(lon / cellSize) + 0.5) * cellSize;
  return {
    lat: Number(Math.min(90, Math.max(-90, cellLat)).toFixed(4)),
    lon: Number(Math.min(180, Math.max(-180, cellLon)).toFixed(4)),
  };
}

/**
 * Buffered upstream query radius in nautical miles. Covers the requested
 * radius plus the worst-case half-diagonal of the snapped grid cell, never
 * less than 35 nm.
 */
export function bufferedQueryRadiusNm(radiusKm: number, cellSize = CELL_SIZE_DEG): number {
  // 1 degree of latitude ~ 111.32 km; longitude shrinks with latitude, so the
  // equator is the worst case.
  const cellDiagonalHalfKm = (Math.SQRT2 * cellSize * 111.32) / 2;
  const neededKm = radiusKm + cellDiagonalHalfKm + 2;
  return Math.max(MIN_QUERY_RADIUS_NM, Math.ceil(neededKm / KM_PER_NAUTICAL_MILE));
}

/* ------------------------- Time / freshness helpers ------------------------ */

/** Adds time elapsed since the provider snapshot was fetched to the flight age. */
export function withResponseAge(flight: Flight, elapsedMs: number): Flight {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return flight;
  const ageSec = flight.ageSec + elapsedMs / 1000;
  return {
    ...flight,
    ageSec: Math.round(ageSec * 10) / 10,
    stale: ageSec > FRESHNESS_WINDOW_SEC,
  };
}

export interface FilterFlightsOptions {
  freshnessWindowSec?: number;
  maxResults?: number;
}

/**
 * Filters normalized flights to airborne, fresh, valid, in-radius aircraft,
 * adds great-circle distance/bearing and sorts nearest first.
 */
export function filterFlightsNear(
  flights: Flight[],
  reference: LatLon,
  radiusKm: number,
  options: FilterFlightsOptions = {},
): FlightWithDistance[] {
  const freshnessWindowSec = options.freshnessWindowSec ?? FRESHNESS_WINDOW_SEC;
  const maxResults = options.maxResults ?? MAX_NEARBY_RESULTS;
  const results: Array<FlightWithDistance & { rawDistanceKm: number }> = [];

  for (const flight of flights) {
    if (flight.onGround) continue;
    if (flight.stale) continue;
    if (!isValidCoordinates(flight.lat, flight.lon)) continue;
    if (!Number.isFinite(flight.ageSec) || flight.ageSec > freshnessWindowSec) continue;

    const position = { lat: flight.lat, lon: flight.lon };
    const rawDistanceKm = distanceKm(reference, position);
    if (!Number.isFinite(rawDistanceKm) || rawDistanceKm > radiusKm) continue;

    results.push({
      ...flight,
      rawDistanceKm,
      distanceKm: roundDistanceKm(rawDistanceKm),
      bearingDeg: roundBearingDeg(initialBearingDeg(reference, position)),
    });
  }

  results.sort((a, b) => a.rawDistanceKm - b.rawDistanceKm || a.hex.localeCompare(b.hex));

  return results.slice(0, maxResults).map(({ rawDistanceKm: _raw, ...flight }) => flight);
}
