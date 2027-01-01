import type { PlaceResult } from '@/lib/types';
import { MemoryCache } from '@/lib/server/cache';
import { DEFAULT_USER_AGENT, fetchJson } from '@/lib/server/http';
import type { ParseResult } from '@/lib/server/geo';

/* -------------------------------- Constants -------------------------------- */

export const GEOCODER_DEFAULT_BASE_URL = 'https://nominatim.openstreetmap.org';
export const GEOCODER_PROVIDER_NAME = 'OpenStreetMap / Nominatim';
export const GEOCODER_ATTRIBUTION =
  'Geocoding by OpenStreetMap / Nominatim. Data © OpenStreetMap contributors, available under the Open Database License (ODbL).';
export const GEOCODER_TIMEOUT_MS = 6_000;
export const GEOCODER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const PLACES_LIMIT_DEFAULT = 5;
export const PLACES_LIMIT_MAX = 8;
export const PLACES_QUERY_MIN_LENGTH = 2;

const geocodeCache = new MemoryCache<PlaceResult[]>(500);

/* ------------------------------ Query parsing ------------------------------ */

export interface PlacesQuery {
  q: string;
  limit: number;
}

export function parsePlacesQuery(params: URLSearchParams): ParseResult<PlacesQuery> {
  const qRaw = params.get('q');
  const q = qRaw?.trim() ?? '';
  if (q.length < PLACES_QUERY_MIN_LENGTH) {
    return {
      ok: false,
      code: 'INVALID_QUERY',
      message: `Query parameter "q" is required and must be at least ${PLACES_QUERY_MIN_LENGTH} characters.`,
    };
  }

  let limit = PLACES_LIMIT_DEFAULT;
  const limitRaw = params.get('limit');
  if (limitRaw !== null && limitRaw.trim() !== '') {
    if (!/^\d+$/.test(limitRaw.trim())) {
      return {
        ok: false,
        code: 'INVALID_LIMIT',
        message: `Query parameter "limit" must be an integer between 1 and ${PLACES_LIMIT_MAX}.`,
      };
    }
    const parsedLimit = Number(limitRaw.trim());
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > PLACES_LIMIT_MAX) {
      return {
        ok: false,
        code: 'INVALID_LIMIT',
        message: `Query parameter "limit" must be an integer between 1 and ${PLACES_LIMIT_MAX}.`,
      };
    }
    limit = parsedLimit;
  }

  return { ok: true, value: { q, limit } };
}

export function getGeocoderBaseUrl(): string {
  const configured = process.env.GEOCODER_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : GEOCODER_DEFAULT_BASE_URL;
  return base.replace(/\/+$/, '');
}

export function buildNominatimUrl(q: string, limit: number, baseUrl = getGeocoderBaseUrl()): string {
  const url = new URL(`${baseUrl.replace(/\/+$/, '')}/search`);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('q', q);
  return url.toString();
}

/* --------------------------------- Mapping ---------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/** Maps Nominatim `jsonv2` results to `PlaceResult`, skipping malformed entries. */
export function mapNominatimResults(payload: unknown): PlaceResult[] {
  if (!Array.isArray(payload)) return [];
  const results: PlaceResult[] = [];

  for (const item of payload) {
    if (!isRecord(item)) continue;
    const osmType = str(item.osm_type);
    const osmId = typeof item.osm_id === 'number' && Number.isFinite(item.osm_id)
      ? String(item.osm_id)
      : str(item.osm_id);
    const displayName = str(item.display_name);
    const lat = num(item.lat);
    const lon = num(item.lon);
    if (!osmType || !osmId || !displayName || lat === null || lon === null) continue;

    const firstPart = displayName.split(',')[0]?.trim() ?? '';
    const name = firstPart || str(item.name) || displayName;
    const type = str(item.type);

    results.push({
      id: `${osmType}:${osmId}`,
      label: displayName,
      name,
      lat,
      lon,
      type,
    });
  }

  return results;
}

/* ---------------------------------- Fetch ---------------------------------- */

function geocoderHeaders(): Record<string, string> {
  return {
    Accept: 'application/json',
    'Accept-Language': 'en',
    'User-Agent': process.env.GEOCODER_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
  };
}

function cacheKeyFor(q: string, limit: number): string {
  const normalized = q.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${normalized}|${limit}`;
}

/**
 * Searches places via Nominatim with a ~24h in-memory cache. Throws on
 * upstream failure so the route can answer 502 `GEOCODER_UNAVAILABLE`.
 */
export async function searchPlaces(q: string, limit: number): Promise<PlaceResult[]> {
  const key = cacheKeyFor(q, limit);
  return geocodeCache.getOrLoad(key, GEOCODER_CACHE_TTL_MS, async () => {
    const url = buildNominatimUrl(q, limit);
    const result = await fetchJson(url, {
      timeoutMs: GEOCODER_TIMEOUT_MS,
      headers: geocoderHeaders(),
    });
    if (!Array.isArray(result.body)) {
      throw new Error('Malformed geocoder response');
    }
    return mapNominatimResults(result.body).slice(0, limit);
  });
}

/** Test hook: clears geocoder cache. */
export function clearGeocodeCache(): void {
  geocodeCache.clear();
}
