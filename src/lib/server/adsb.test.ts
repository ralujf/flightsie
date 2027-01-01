import { describe, expect, it, vi } from 'vitest';
import type { Flight } from '@/lib/types';
import {
  ADSB_NEARBY_TTL_MS,
  buildNearbyRequest,
  clearAdsbCaches,
  getAdsbLolBaseUrl,
  getNearbySnapshot,
  normalizeAdsbAircraft,
  parseAdsbResponse,
  type AdsbRawAircraft,
} from '@/lib/server/adsb';
import { filterFlightsNear } from '@/lib/server/geo';

const NOW = 1_760_000_000_000; // fixed provider epoch ms

function rawAircraft(overrides: AdsbRawAircraft = {}): AdsbRawAircraft {
  return {
    hex: '3C6444',
    flight: 'DLH123  ',
    r: 'D-AIXA',
    t: 'a20n',
    lat: 52.52,
    lon: 13.405,
    alt_baro: 35000,
    alt_geom: 35400,
    gs: 450.5,
    track: 120.4,
    true_heading: 121,
    mag_heading: 119,
    baro_rate: 640,
    geom_rate: 700,
    squawk: '1234',
    category: 'A3',
    emergency: 'none',
    seen_pos: 2.5,
    seen: 2,
    ...overrides,
  };
}

function asFlight(overrides: Partial<Flight> = {}): Flight {
  return {
    hex: 'aaaaaa',
    callsign: 'DLH123',
    flightNumber: 'DLH 123',
    registration: null,
    typeCode: 'A20N',
    typeName: null,
    manufacturer: null,
    operator: null,
    airline: null,
    airlineIata: null,
    origin: null,
    destination: null,
    routeSource: null,
    lat: 52.52,
    lon: 13.405,
    altitudeFt: 35000,
    altitudeSource: 'barometric',
    altitudeGeometricFt: 35400,
    groundSpeedKt: 450,
    trackDeg: 120,
    headingDeg: 121,
    verticalRateFpm: 640,
    squawk: '1234',
    category: 'A3',
    onGround: false,
    emergency: null,
    ageSec: 5,
    seenPosSec: 5,
    sourceTime: new Date(NOW - 5000).toISOString(),
    stale: false,
    ...overrides,
  };
}

describe('normalizeAdsbAircraft', () => {
  it('maps a full airborne record to the shared Flight shape', () => {
    const flight = normalizeAdsbAircraft(rawAircraft(), NOW);
    expect(flight).not.toBeNull();
    expect(flight).toMatchObject({
      hex: '3c6444',
      callsign: 'DLH123',
      flightNumber: 'DLH 123',
      registration: 'D-AIXA',
      typeCode: 'A20N',
      typeName: null,
      manufacturer: null,
      operator: null,
      airline: null,
      airlineIata: null,
      origin: null,
      destination: null,
      routeSource: null,
      lat: 52.52,
      lon: 13.405,
      altitudeFt: 35000,
      altitudeSource: 'barometric',
      altitudeGeometricFt: 35400,
      groundSpeedKt: 450.5,
      trackDeg: 120.4,
      headingDeg: 121,
      verticalRateFpm: 640,
      squawk: '1234',
      category: 'A3',
      onGround: false,
      emergency: null,
      ageSec: 2.5,
      seenPosSec: 2.5,
      sourceTime: new Date(NOW - 2500).toISOString(),
      stale: false,
    });
    expect(flight).not.toHaveProperty('distanceKm');
    expect(flight).not.toHaveProperty('bearingDeg');
  });

  it('falls back to geometric altitude when barometric altitude is absent', () => {
    const flight = normalizeAdsbAircraft(rawAircraft({ alt_baro: undefined, alt_geom: 12000 }), NOW);
    expect(flight).toMatchObject({
      altitudeFt: 12000,
      altitudeSource: 'geometric',
      altitudeGeometricFt: 12000,
      onGround: false,
    });
  });

  it('returns null altitude when neither altitude field is numeric', () => {
    const flight = normalizeAdsbAircraft(rawAircraft({ alt_baro: undefined, alt_geom: undefined }), NOW);
    expect(flight).toMatchObject({ altitudeFt: null, altitudeSource: null, altitudeGeometricFt: null });
  });

  it('flags on-ground aircraft for alt_baro "ground" and on_ground flags', () => {
    const ground = normalizeAdsbAircraft(rawAircraft({ alt_baro: 'ground', alt_geom: undefined }), NOW);
    expect(ground).toMatchObject({ onGround: true, altitudeFt: null, altitudeSource: null });

    const groundWithGeom = normalizeAdsbAircraft(rawAircraft({ alt_baro: 'ground', alt_geom: 430 }), NOW);
    expect(groundWithGeom).toMatchObject({ onGround: true, altitudeFt: 430, altitudeSource: 'geometric' });

    const flagged = normalizeAdsbAircraft(rawAircraft({ on_ground: true }), NOW);
    expect(flagged?.onGround).toBe(true);
  });

  it('uses baro_rate ?? geom_rate, track ?? true_heading ?? mag_heading and heading fallback', () => {
    const geomOnly = normalizeAdsbAircraft(
      rawAircraft({
        baro_rate: undefined,
        geom_rate: -320,
        track: undefined,
        true_heading: undefined,
        mag_heading: 250,
      }),
      NOW,
    );
    expect(geomOnly).toMatchObject({ verticalRateFpm: -320, trackDeg: 250, headingDeg: 250 });

    const trackOnly = normalizeAdsbAircraft(
      rawAircraft({ track: 88, true_heading: undefined, mag_heading: undefined }),
      NOW,
    );
    expect(trackOnly).toMatchObject({ trackDeg: 88, headingDeg: null, verticalRateFpm: 640 });

    const zeroRates = normalizeAdsbAircraft(rawAircraft({ baro_rate: 0, geom_rate: 500 }), NOW);
    expect(zeroRates?.verticalRateFpm).toBe(0);
  });

  it('maps emergency only when it is not "none"', () => {
    expect(normalizeAdsbAircraft(rawAircraft({ emergency: 'general' }), NOW)?.emergency).toBe('general');
    expect(normalizeAdsbAircraft(rawAircraft({ emergency: 'NONE' }), NOW)?.emergency).toBeNull();
    expect(normalizeAdsbAircraft(rawAircraft({ emergency: undefined }), NOW)?.emergency).toBeNull();
  });

  it('falls back to seen when seen_pos is missing and handles missing callsigns', () => {
    const flight = normalizeAdsbAircraft(
      rawAircraft({ seen_pos: undefined, seen: 12, flight: '   ' }),
      NOW,
    );
    expect(flight).toMatchObject({
      callsign: null,
      flightNumber: null,
      seenPosSec: 12,
      ageSec: 12,
      sourceTime: new Date(NOW - 12000).toISOString(),
    });
  });

  it('rejects records without a hex or with malformed/missing coordinates', () => {
    expect(normalizeAdsbAircraft(rawAircraft({ hex: undefined }), NOW)).toBeNull();
    expect(normalizeAdsbAircraft(rawAircraft({ lat: undefined }), NOW)).toBeNull();
    expect(normalizeAdsbAircraft(rawAircraft({ lon: '13.4' }), NOW)).toBeNull();
    expect(normalizeAdsbAircraft(rawAircraft({ lat: 95 }), NOW)).toBeNull();
    expect(normalizeAdsbAircraft(rawAircraft({ lon: -181 }), NOW)).toBeNull();
    expect(normalizeAdsbAircraft(rawAircraft({ lat: Number.NaN }), NOW)).toBeNull();
  });
});

describe('parseAdsbResponse', () => {
  it('parses the adsb.lol envelope and skips aircraft without positions', () => {
    const fetchedAt = NOW + 500;
    const snapshot = parseAdsbResponse(
      {
        ac: [rawAircraft(), rawAircraft({ hex: 'abcdef', lat: undefined, lon: undefined }), 'garbage'],
        now: NOW,
        total: 2,
      },
      fetchedAt,
    );

    expect(snapshot.providerNow).toBe(NOW);
    expect(snapshot.fetchedAt).toBe(fetchedAt);
    expect(snapshot.flights).toHaveLength(1);
    expect(snapshot.flights[0].hex).toBe('3c6444');
    expect(snapshot.flights[0].sourceTime).toBe(new Date(NOW - 2500).toISOString());
  });

  it('handles an empty sky response', () => {
    const snapshot = parseAdsbResponse({ ac: [], now: NOW, total: 0 }, NOW);
    expect(snapshot.flights).toEqual([]);
    expect(snapshot.providerNow).toBe(NOW);
  });

  it('falls back to the fetch time when provider now is missing or invalid', () => {
    expect(parseAdsbResponse({ ac: [] }, NOW).providerNow).toBe(NOW);
    expect(parseAdsbResponse({ ac: [], now: 'soon' }, NOW).providerNow).toBe(NOW);
    expect(parseAdsbResponse({ ac: [], now: -5 }, NOW).providerNow).toBe(NOW);
  });

  it('throws on malformed bodies', () => {
    expect(() => parseAdsbResponse(null, NOW)).toThrow();
    expect(() => parseAdsbResponse({}, NOW)).toThrow();
    expect(() => parseAdsbResponse({ ac: 'nope' }, NOW)).toThrow();
    expect(() => parseAdsbResponse([], NOW)).toThrow();
  });
});

describe('filter integration with normalized flights', () => {
  it('excludes stale and on-ground normalized flights around Berlin', () => {
    const reference = { lat: 52.52, lon: 13.405 };
    const snapshot = parseAdsbResponse(
      {
        now: NOW,
        ac: [
          rawAircraft({ hex: 'aaaaaa', lat: 52.53, lon: 13.41, seen_pos: 10 }),
          rawAircraft({ hex: 'bbbbbb', lat: 52.53, lon: 13.41, seen_pos: 95 }),
          rawAircraft({ hex: 'cccccc', lat: 52.53, lon: 13.41, alt_baro: 'ground', seen_pos: 10 }),
          rawAircraft({ hex: 'dddddd', lat: 53.5, lon: 13.41, seen_pos: 10 }),
        ],
        total: 4,
      },
      NOW,
    );

    const results = filterFlightsNear(snapshot.flights, reference, 5);
    expect(results.map((f) => f.hex)).toEqual(['aaaaaa']);
    expect(results[0].distanceKm).toBeCloseTo(1.19, 1);
  });
});

describe('buildNearbyRequest', () => {
  it('snaps to a grid cell and requests a buffered radius of at least 35 nm', () => {
    const previous = process.env.ADSB_LOL_BASE_URL;
    process.env.ADSB_LOL_BASE_URL = 'https://example.test/';
    try {
      expect(getAdsbLolBaseUrl()).toBe('https://example.test');
      const request = buildNearbyRequest({ lat: 52.52, lon: 13.405, radiusKm: 5 });
      expect(request.cell).toEqual({ lat: 52.625, lon: 13.375 });
      expect(request.queryRadiusNm).toBeGreaterThanOrEqual(35);
      expect(request.url).toBe(
        `https://example.test/v2/point/52.625/13.375/${request.queryRadiusNm}`,
      );
      expect(request.cacheKey).toBe(`52.625,13.375,${request.queryRadiusNm}`);
    } finally {
      if (previous === undefined) delete process.env.ADSB_LOL_BASE_URL;
      else process.env.ADSB_LOL_BASE_URL = previous;
    }
  });

  it('uses the public adsb.lol base URL when no env var is configured', () => {
    const previous = process.env.ADSB_LOL_BASE_URL;
    delete process.env.ADSB_LOL_BASE_URL;
    try {
      expect(getAdsbLolBaseUrl()).toBe('https://api.adsb.lol');
      const request = buildNearbyRequest({ lat: 52.52, lon: 13.405, radiusKm: 50 });
      expect(request.url.startsWith('https://api.adsb.lol/v2/point/52.625/13.375/')).toBe(true);
      expect(request.queryRadiusNm * 1.852).toBeGreaterThanOrEqual(69.7);
    } finally {
      if (previous !== undefined) process.env.ADSB_LOL_BASE_URL = previous;
    }
  });

  it('uses a distinct cache key for a larger radius', () => {
    const small = buildNearbyRequest({ lat: 52.52, lon: 13.405, radiusKm: 5 });
    const large = buildNearbyRequest({ lat: 52.52, lon: 13.405, radiusKm: 50 });
    expect(small.cacheKey).not.toBe(large.cacheKey);
    expect(ADSB_NEARBY_TTL_MS).toBe(8000);
    clearAdsbCaches();
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('getNearbySnapshot (mocked upstream)', () => {
  it('caches per cell+radius, serves stale snapshots on failure and unavailable with no cache', async () => {
    clearAdsbCaches();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      const fetchMock = vi.fn().mockResolvedValue(
        jsonResponse({
          ac: [rawAircraft({ hex: '3C6444', lat: 10.11, lon: 20.11, seen_pos: 1 })],
          now: Date.now(),
          total: 1,
        }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const params = { lat: 10.1, lon: 20.1, radiusKm: 5 };
      const first = await getNearbySnapshot(params);
      expect(first.state).toBe('live');
      expect(first.snapshot?.flights[0].hex).toBe('3c6444');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const calledUrl = String(fetchMock.mock.calls[0][0]);
      expect(calledUrl).toContain('/v2/point/10.125/20.125/35');

      // Second call within the 8s TTL is served from cache without hitting upstream.
      const second = await getNearbySnapshot(params);
      expect(second.state).toBe('live');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // After the TTL expires, an upstream failure falls back to the cached snapshot.
      vi.advanceTimersByTime(ADSB_NEARBY_TTL_MS + 1000);
      fetchMock.mockRejectedValueOnce(new Error('network down'));
      const third = await getNearbySnapshot(params);
      expect(third.state).toBe('stale');
      expect(third.snapshot?.flights[0].hex).toBe('3c6444');

      // A different cell with no cache reports unavailable instead of an empty sky.
      fetchMock.mockRejectedValueOnce(new Error('network down'));
      const fourth = await getNearbySnapshot({ lat: -20.1, lon: 30.1, radiusKm: 5 });
      expect(fourth).toEqual({ snapshot: null, state: 'unavailable' });
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
      clearAdsbCaches();
    }
  });

  it('returns unavailable on non-OK upstream responses', async () => {
    clearAdsbCaches();
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('rate limited', { status: 429 })));
      const result = await getNearbySnapshot({ lat: 40.1, lon: -3.1, radiusKm: 10 });
      expect(result).toEqual({ snapshot: null, state: 'unavailable' });
    } finally {
      vi.unstubAllGlobals();
      clearAdsbCaches();
    }
  });

  it('sends Authorization only when ADSB_LOL_AUTH_HEADER is set', async () => {
    clearAdsbCaches();
    const previous = process.env.ADSB_LOL_AUTH_HEADER;
    try {
      const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse({ ac: [], now: Date.now() })));
      vi.stubGlobal('fetch', fetchMock);

      delete process.env.ADSB_LOL_AUTH_HEADER;
      await getNearbySnapshot({ lat: 1.1, lon: 2.1, radiusKm: 5 });
      const headersWithoutAuth = fetchMock.mock.calls[0][1].headers as Record<string, string>;
      expect(headersWithoutAuth.Authorization).toBeUndefined();

      process.env.ADSB_LOL_AUTH_HEADER = 'Bearer test-token';
      await getNearbySnapshot({ lat: 3.1, lon: 4.1, radiusKm: 5 });
      const headersWithAuth = fetchMock.mock.calls[1][1].headers as Record<string, string>;
      expect(headersWithAuth.Authorization).toBe('Bearer test-token');
    } finally {
      if (previous === undefined) delete process.env.ADSB_LOL_AUTH_HEADER;
      else process.env.ADSB_LOL_AUTH_HEADER = previous;
      vi.unstubAllGlobals();
      clearAdsbCaches();
    }
  });
});
