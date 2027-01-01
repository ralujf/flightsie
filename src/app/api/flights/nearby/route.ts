import { NextResponse, type NextRequest } from 'next/server';
import type { FeedInfo, NearbyResponse } from '@/lib/types';
import { apiError } from '@/lib/server/api';
import {
  ADSB_PROVIDER_NAME,
  NEARBY_ATTRIBUTION,
  NEARBY_CACHE_CONTROL,
  getNearbySnapshot,
} from '@/lib/server/adsb';
import { applyAdsbdbEnrichment, peekCachedEnrichment } from '@/lib/server/adsbdb';
import { filterFlightsNear, parseNearbyQuery, withResponseAge, type LatLon } from '@/lib/server/geo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMPTY_CACHE_CONTROL = 'no-store';
const STALE_FEED_MESSAGE =
  'Live flight data is temporarily unavailable from the provider. Showing the most recent cached snapshot, which may be incomplete or out of date.';
const UNAVAILABLE_FEED_MESSAGE =
  'Live flight data is temporarily unavailable from the provider, so nearby aircraft cannot be shown right now. This does not mean the sky is empty — please try again shortly.';

function newestSourceTime(flights: Array<{ sourceTime: string | null }>): string | null {
  let newestMs = -Infinity;
  let newestIso: string | null = null;
  for (const flight of flights) {
    if (!flight.sourceTime) continue;
    const ms = Date.parse(flight.sourceTime);
    if (Number.isFinite(ms) && ms > newestMs) {
      newestMs = ms;
      newestIso = flight.sourceTime;
    }
  }
  return newestIso;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const parsed = parseNearbyQuery(request.nextUrl.searchParams);
  if (!parsed.ok) {
    return apiError(400, parsed.code, parsed.message);
  }
  const { lat, lon, radiusKm } = parsed.value;
  const reference: LatLon = { lat, lon };

  const upstream = await getNearbySnapshot({ lat, lon, radiusKm });
  const generatedAtMs = Date.now();
  const generatedAt = new Date(generatedAtMs).toISOString();
  const referenceBody = { lat, lon, radiusKm };

  if (!upstream.snapshot) {
    const body: NearbyResponse = {
      flights: [],
      count: 0,
      reference: referenceBody,
      generatedAt,
      feed: {
        state: 'unavailable',
        provider: ADSB_PROVIDER_NAME,
        message: UNAVAILABLE_FEED_MESSAGE,
        lastSourceTime: null,
        dataAgeSec: null,
      },
      attribution: NEARBY_ATTRIBUTION,
    };
    return NextResponse.json(body, { status: 200, headers: { 'Cache-Control': EMPTY_CACHE_CONTROL } });
  }

  const snapshot = upstream.snapshot;
  const elapsedMs = Math.max(0, generatedAtMs - snapshot.fetchedAt);
  const agedFlights = snapshot.flights.map((flight) => withResponseAge(flight, elapsedMs));

  const nearby = filterFlightsNear(agedFlights, reference, radiusKm);
  // Nearby results stay unenriched from the network, but reuse adsbdb data
  // that was already cached by the detail endpoint.
  const flights = nearby.map((flight) => {
    const cached = peekCachedEnrichment(flight.hex, flight.callsign);
    if (!cached.aircraft && !cached.route) return flight;
    return { ...applyAdsbdbEnrichment(flight, cached.aircraft, cached.route), distanceKm: flight.distanceKm, bearingDeg: flight.bearingDeg };
  });

  const state: FeedInfo['state'] = upstream.state === 'stale' ? 'stale' : 'live';
  const feed: FeedInfo = {
    state,
    provider: ADSB_PROVIDER_NAME,
    message: state === 'stale' ? STALE_FEED_MESSAGE : null,
    lastSourceTime: newestSourceTime(agedFlights),
    dataAgeSec: Math.max(0, Math.round((generatedAtMs - snapshot.providerNow) / 1000)),
  };

  const body: NearbyResponse = {
    flights,
    count: flights.length,
    reference: referenceBody,
    generatedAt,
    feed,
    attribution: NEARBY_ATTRIBUTION,
  };

  return NextResponse.json(body, {
    status: 200,
    headers: {
      'Cache-Control': state === 'live' ? NEARBY_CACHE_CONTROL : EMPTY_CACHE_CONTROL,
    },
  });
}
