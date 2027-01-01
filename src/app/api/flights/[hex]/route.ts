import { NextResponse, type NextRequest } from 'next/server';
import type { DetailResponse } from '@/lib/types';
import { apiError } from '@/lib/server/api';
import {
  ADSB_PROVIDER_NAME,
  getAircraftSnapshotByHex,
} from '@/lib/server/adsb';
import { DETAIL_ATTRIBUTION, applyAdsbdbEnrichment, enrichAdsbdb } from '@/lib/server/adsbdb';
import {
  distanceKm,
  initialBearingDeg,
  isValidHex,
  parseOptionalReference,
  roundBearingDeg,
  roundDistanceKm,
  withResponseAge,
} from '@/lib/server/geo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FEED_UNAVAILABLE_MESSAGE =
  'Live flight data is temporarily unavailable from the provider. Please try again shortly.';
const FLIGHT_UNAVAILABLE_MESSAGE = 'This flight is no longer broadcasting live.';

interface RouteContext {
  params: Promise<{ hex: string }>;
}

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { hex: rawHex } = await context.params;
  const hex = (rawHex ?? '').trim().toLowerCase();
  if (!isValidHex(hex)) {
    return apiError(400, 'INVALID_HEX', 'Aircraft hex must be a 6-character hexadecimal ICAO address.');
  }

  const reference = parseOptionalReference(request.nextUrl.searchParams);

  const lookup = await getAircraftSnapshotByHex(hex);
  if (!lookup.ok) {
    if (lookup.reason === 'unavailable') {
      return apiError(503, 'FLIGHT_FEED_UNAVAILABLE', FEED_UNAVAILABLE_MESSAGE);
    }
    return apiError(404, 'FLIGHT_UNAVAILABLE', FLIGHT_UNAVAILABLE_MESSAGE);
  }

  const base = lookup.snapshot.flights[0];
  const { aircraft, route } = await enrichAdsbdb(base.hex, base.callsign);

  const generatedAtMs = Date.now();
  const generatedAt = new Date(generatedAtMs).toISOString();
  const elapsedMs = Math.max(0, generatedAtMs - lookup.snapshot.fetchedAt);

  let flight = applyAdsbdbEnrichment(withResponseAge(base, elapsedMs), aircraft, route);

  if (reference) {
    const position = { lat: flight.lat, lon: flight.lon };
    flight = {
      ...flight,
      distanceKm: roundDistanceKm(distanceKm(reference, position)),
      bearingDeg: roundBearingDeg(initialBearingDeg(reference, position)),
    };
  }

  const body: DetailResponse = {
    flight,
    generatedAt,
    feed: {
      state: 'live',
      provider: ADSB_PROVIDER_NAME,
      message: null,
      lastSourceTime: flight.sourceTime,
      dataAgeSec: Math.max(0, Math.round((generatedAtMs - lookup.snapshot.providerNow) / 1000)),
    },
    attribution: DETAIL_ATTRIBUTION,
  };

  return NextResponse.json(body, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
