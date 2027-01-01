import type { AirportRef, Attribution, Flight } from '@/lib/types';
import { MemoryCache, singleFlight } from '@/lib/server/cache';
import { DEFAULT_USER_AGENT, fetchJson } from '@/lib/server/http';

/* -------------------------------- Constants -------------------------------- */

export const ADSBDB_DEFAULT_BASE_URL = 'https://api.adsbdb.com';
export const ADSBDB_TIMEOUT_MS = 4_000;
export const ADSBDB_AIRCRAFT_TTL_MS = 24 * 60 * 60 * 1000;
export const ADSBDB_ROUTE_TTL_MS = 12 * 60 * 60 * 1000;
/** Short TTL so repeated lookups for unknown aircraft/routes do not hammer adsbdb. */
export const ADSBDB_NEGATIVE_TTL_MS = 10 * 60 * 1000;

export const DETAIL_ATTRIBUTION: Attribution[] = [
  {
    name: 'adsb.lol',
    url: 'https://adsb.lol',
    note: 'Community-run ADS-B network. Coverage varies by location, altitude and receiver availability.',
  },
  {
    name: 'adsbdb',
    url: 'https://www.adsbdb.com',
    note: 'Aircraft metadata and routes are looked up by hex/callsign. Routes are likely matches based on callsign, not scheduled or confirmed flight plans.',
  },
];

/* --------------------------------- Types ----------------------------------- */

export interface AdsbdbAircraftInfo {
  registration: string | null;
  typeName: string | null;
  typeCode: string | null;
  manufacturer: string | null;
  operator: string | null;
}

export interface AdsbdbRouteInfo {
  airline: string | null;
  airlineIata: string | null;
  origin: AirportRef | null;
  destination: AirportRef | null;
}

export interface AdsbdbEnrichment {
  aircraft: AdsbdbAircraftInfo | null;
  route: AdsbdbRouteInfo | null;
}

/* ------------------------------- Mapping ----------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.toLowerCase() === 'null') return null;
  return trimmed;
}

function unwrapResponse(payload: unknown): Record<string, unknown> | null {
  if (!isRecord(payload)) return null;
  const response = payload.response;
  if (!isRecord(response)) return null;
  return response;
}

function mapAirport(raw: unknown): AirportRef | null {
  if (!isRecord(raw)) return null;
  const icao = str(raw.icao_code)?.toUpperCase() ?? null;
  const iata = str(raw.iata_code)?.toUpperCase() ?? null;
  const municipality = str(raw.municipality);
  const country = str(raw.country_name) ?? str(raw.country_iso_name);
  const name = str(raw.name) ?? municipality ?? iata ?? icao;
  if (!name) return null;
  return { icao, iata, name, municipality, country };
}

/** Maps a full adsbdb `/v0/aircraft/{hex}` response body to aircraft metadata. */
export function mapAdsbdbAircraft(payload: unknown): AdsbdbAircraftInfo | null {
  const response = unwrapResponse(payload);
  if (!response) return null;
  const aircraft = response.aircraft;
  if (!isRecord(aircraft)) return null;

  return {
    registration: str(aircraft.registration),
    typeName: str(aircraft.type),
    typeCode: str(aircraft.icao_type)?.toUpperCase() ?? null,
    manufacturer: str(aircraft.manufacturer),
    operator: str(aircraft.registered_owner),
  };
}

/** Maps a full adsbdb `/v0/callsign/{callsign}` response body to airline/route info. */
export function mapAdsbdbRoute(payload: unknown): AdsbdbRouteInfo | null {
  const response = unwrapResponse(payload);
  if (!response) return null;
  const flightroute = response.flightroute;
  if (!isRecord(flightroute)) return null;

  const airlineRecord = isRecord(flightroute.airline) ? flightroute.airline : null;
  return {
    airline: airlineRecord ? str(airlineRecord.name) : null,
    airlineIata: airlineRecord ? str(airlineRecord.iata)?.toUpperCase() ?? null : null,
    origin: mapAirport(flightroute.origin),
    destination: mapAirport(flightroute.destination),
  };
}

/**
 * Applies non-network adsbdb metadata to a normalized live flight. Fields
 * without enrichment fall back to the live provider values where sensible.
 */
export function applyAdsbdbEnrichment(
  flight: Flight,
  aircraft: AdsbdbAircraftInfo | null,
  route: AdsbdbRouteInfo | null,
): Flight {
  const origin = route?.origin ?? null;
  const destination = route?.destination ?? null;
  return {
    ...flight,
    registration: aircraft?.registration ?? flight.registration,
    typeName: aircraft?.typeName ?? flight.typeName,
    typeCode: aircraft?.typeCode ?? flight.typeCode,
    manufacturer: aircraft?.manufacturer ?? flight.manufacturer,
    operator: aircraft?.operator ?? flight.operator,
    airline: route?.airline ?? flight.airline,
    airlineIata: route?.airlineIata ?? flight.airlineIata,
    origin,
    destination,
    routeSource: origin && destination ? 'callsign-lookup' : null,
  };
}

/* --------------------------------- Caches ---------------------------------- */

const aircraftCache = new MemoryCache<AdsbdbAircraftInfo | null>(1000);
const routeCache = new MemoryCache<AdsbdbRouteInfo | null>(1000);
const aircraftInflight = new Map<string, Promise<AdsbdbAircraftInfo | null>>();
const routeInflight = new Map<string, Promise<AdsbdbRouteInfo | null>>();

function getAdsbdbBaseUrl(): string {
  const configured = process.env.ADSBDB_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : ADSBDB_DEFAULT_BASE_URL;
  return base.replace(/\/+$/, '');
}

function adsbdbHeaders(): Record<string, string> {
  return {
    Accept: 'application/json',
    'User-Agent': process.env.GEOCODER_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
  };
}

async function fetchAdsbdb(path: string): Promise<unknown | null> {
  const result = await fetchJson(`${getAdsbdbBaseUrl()}${path}`, {
    timeoutMs: ADSBDB_TIMEOUT_MS,
    headers: adsbdbHeaders(),
    allow404: true,
  });
  if (result.status === 404) return null;
  return result.body;
}

/** Looks up aircraft metadata by hex (long-lived cache + short negative cache). */
export async function lookupAdsbdbAircraft(hex: string): Promise<AdsbdbAircraftInfo | null> {
  const key = hex.trim().toLowerCase();
  const cached = aircraftCache.get(key);
  if (cached !== undefined) return cached;

  return singleFlight(aircraftInflight, key, async () => {
    const again = aircraftCache.get(key);
    if (again !== undefined) return again;

    try {
      const body = await fetchAdsbdb(`/v0/aircraft/${encodeURIComponent(key)}`);
      const info = body === null ? null : mapAdsbdbAircraft(body);
      aircraftCache.set(key, info, info ? ADSBDB_AIRCRAFT_TTL_MS : ADSBDB_NEGATIVE_TTL_MS);
      return info;
    } catch {
      // Enrichment is best-effort: never fail the request, never negative-cache errors.
      return null;
    }
  });
}

/** Looks up airline/route info by callsign (long-lived cache + short negative cache). */
export async function lookupAdsbdbRoute(callsign: string): Promise<AdsbdbRouteInfo | null> {
  const trimmed = callsign.trim();
  if (!trimmed) return null;
  const key = trimmed.toUpperCase();
  const cached = routeCache.get(key);
  if (cached !== undefined) return cached;

  return singleFlight(routeInflight, key, async () => {
    const again = routeCache.get(key);
    if (again !== undefined) return again;

    try {
      const body = await fetchAdsbdb(`/v0/callsign/${encodeURIComponent(trimmed)}`);
      const info = body === null ? null : mapAdsbdbRoute(body);
      routeCache.set(key, info, info ? ADSBDB_ROUTE_TTL_MS : ADSBDB_NEGATIVE_TTL_MS);
      return info;
    } catch {
      return null;
    }
  });
}

/**
 * Fetches adsbdb aircraft + callsign route in parallel. Each lookup swallows
 * its own failures, so this resolves with whatever enrichment succeeded.
 */
export async function enrichAdsbdb(hex: string, callsign: string | null): Promise<AdsbdbEnrichment> {
  const [aircraft, route] = await Promise.all([
    lookupAdsbdbAircraft(hex),
    callsign ? lookupAdsbdbRoute(callsign) : Promise.resolve(null),
  ]);
  return { aircraft, route };
}

/**
 * Reads only already-cached enrichment (no network) for the nearby endpoint,
 * so fields that were recently looked up on the detail page can be reused.
 */
export function peekCachedEnrichment(hex: string, callsign: string | null): AdsbdbEnrichment {
  const aircraft = aircraftCache.get(hex.trim().toLowerCase()) ?? null;
  const route = callsign ? routeCache.get(callsign.trim().toUpperCase()) ?? null : null;
  return { aircraft, route };
}

/** Test hook: clears adsbdb caches. */
export function clearAdsbdbCaches(): void {
  aircraftCache.clear();
  routeCache.clear();
  aircraftInflight.clear();
  routeInflight.clear();
}
