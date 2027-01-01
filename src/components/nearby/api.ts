import type {
  Attribution,
  FeedInfo,
  FeedState,
  FlightWithDistance,
  NearbyReference,
  NearbyResponse,
  PlaceResult,
  PlacesSearchResponse,
} from '@/lib/types';
import { bearingDegBetween, distanceKmBetween } from '../map/geo';
import type { GeoPoint } from '../map/geo';

const FEED_STATES: readonly FeedState[] = ['live', 'degraded', 'stale', 'unavailable'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

/** Extracts a human-readable message from the shared `ApiErrorBody` shape. */
export function extractApiErrorMessage(body: unknown): string | null {
  if (!isRecord(body)) return null;
  const error = body.error;
  if (isRecord(error)) {
    const message = error.message;
    if (typeof message === 'string' && message.trim().length > 0) {
      return message.trim().slice(0, 240);
    }
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    return error.trim().slice(0, 240);
  }
  return null;
}

/**
 * Normalises a nearby response. Returns null when the payload is not usable at all
 * (for example an HTML error page or a body without flights/feed).
 */
export function parseNearbyResponse(
  raw: unknown,
  fallbackReference: NearbyReference,
): NearbyResponse | null {
  if (!isRecord(raw)) return null;
  if (!Array.isArray(raw.flights)) return null;
  if (!isRecord(raw.feed)) return null;

  const feedRaw = raw.feed;
  const state = feedRaw.state;
  if (typeof state !== 'string' || !(FEED_STATES as readonly string[]).includes(state)) {
    return null;
  }

  const referenceRaw = isRecord(raw.reference) ? raw.reference : null;
  const reference: NearbyReference =
    referenceRaw &&
    finiteNumber(referenceRaw.lat) &&
    finiteNumber(referenceRaw.lon) &&
    finiteNumber(referenceRaw.radiusKm)
      ? {
          lat: referenceRaw.lat,
          lon: referenceRaw.lon,
          radiusKm: referenceRaw.radiusKm,
        }
      : fallbackReference;

  const flights: FlightWithDistance[] = [];
  for (const item of raw.flights) {
    if (!isRecord(item)) continue;
    if (
      typeof item.hex !== 'string' ||
      !finiteNumber(item.lat) ||
      !finiteNumber(item.lon) ||
      item.lat < -90 ||
      item.lat > 90 ||
      item.lon < -180 ||
      item.lon > 180
    ) {
      continue;
    }
    const origin: GeoPoint = { lat: reference.lat, lon: reference.lon };
    const target: GeoPoint = { lat: item.lat, lon: item.lon };
    const flight = { ...item } as unknown as FlightWithDistance;
    if (!finiteNumber(flight.distanceKm)) {
      flight.distanceKm = distanceKmBetween(origin, target);
    }
    if (!finiteNumber(flight.bearingDeg)) {
      flight.bearingDeg = bearingDegBetween(origin, target);
    }
    flights.push(flight);
  }

  const feed: FeedInfo = {
    state: state as FeedState,
    provider: typeof feedRaw.provider === 'string' ? feedRaw.provider : 'unknown',
    message: typeof feedRaw.message === 'string' ? feedRaw.message : null,
    lastSourceTime: typeof feedRaw.lastSourceTime === 'string' ? feedRaw.lastSourceTime : null,
    dataAgeSec: finiteNumber(feedRaw.dataAgeSec) ? feedRaw.dataAgeSec : null,
  };

  const attribution: Attribution[] = [];
  if (Array.isArray(raw.attribution)) {
    for (const entry of raw.attribution) {
      if (!isRecord(entry)) continue;
      if (typeof entry.name !== 'string' || typeof entry.url !== 'string') continue;
      const item: Attribution = { name: entry.name, url: entry.url };
      if (typeof entry.note === 'string' && entry.note.trim().length > 0) {
        item.note = entry.note;
      }
      attribution.push(item);
    }
  }

  const count = finiteNumber(raw.count) ? raw.count : flights.length;

  return {
    flights,
    count,
    reference,
    generatedAt:
      typeof raw.generatedAt === 'string' ? raw.generatedAt : new Date().toISOString(),
    feed,
    attribution,
  };
}

/** Normalises `/api/places/search` output; returns null when unusable. */
export function parsePlacesResponse(raw: unknown): PlacesSearchResponse | null {
  if (!isRecord(raw)) return null;
  if (!Array.isArray(raw.results)) return null;

  const results: PlaceResult[] = [];
  for (const item of raw.results) {
    if (!isRecord(item)) continue;
    const lat = item.lat;
    const lon = item.lon;
    if (
      typeof item.id !== 'string' ||
      typeof item.label !== 'string' ||
      typeof item.name !== 'string' ||
      !finiteNumber(lat) ||
      !finiteNumber(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      continue;
    }
    results.push({
      id: item.id,
      label: item.label,
      name: item.name,
      lat,
      lon,
      type: nullableString(item.type),
    });
  }

  return {
    results,
    provider: typeof raw.provider === 'string' ? raw.provider : '',
    attribution: typeof raw.attribution === 'string' ? raw.attribution : '',
  };
}
