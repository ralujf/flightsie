import { NextResponse, type NextRequest } from 'next/server';
import type { PlacesSearchResponse } from '@/lib/types';
import { apiError } from '@/lib/server/api';
import {
  GEOCODER_ATTRIBUTION,
  GEOCODER_PROVIDER_NAME,
  parsePlacesQuery,
  searchPlaces,
} from '@/lib/server/geocode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PLACES_CACHE_CONTROL = 'public, s-maxage=86400, stale-while-revalidate=604800';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const parsed = parsePlacesQuery(request.nextUrl.searchParams);
  if (!parsed.ok) {
    return apiError(400, parsed.code, parsed.message);
  }

  const { q, limit } = parsed.value;

  try {
    const results = await searchPlaces(q, limit);
    const body: PlacesSearchResponse = {
      results,
      provider: GEOCODER_PROVIDER_NAME,
      attribution: GEOCODER_ATTRIBUTION,
    };
    return NextResponse.json(body, {
      status: 200,
      headers: { 'Cache-Control': PLACES_CACHE_CONTROL },
    });
  } catch {
    return apiError(
      502,
      'GEOCODER_UNAVAILABLE',
      'Place search is temporarily unavailable. Please try again shortly.',
    );
  }
}
