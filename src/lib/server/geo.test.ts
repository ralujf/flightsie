import { describe, expect, it } from 'vitest';
import type { Flight } from '@/lib/types';
import {
  bufferedQueryRadiusNm,
  distanceKm,
  filterFlightsNear,
  initialBearingDeg,
  isValidCoordinates,
  isValidHex,
  isValidLatitude,
  isValidLongitude,
  parseFiniteNumber,
  parseNearbyQuery,
  parseOptionalReference,
  snapToCell,
  withResponseAge,
  type LatLon,
} from '@/lib/server/geo';

const BERLIN: LatLon = { lat: 52.52, lon: 13.405 };
const MUNICH: LatLon = { lat: 48.137, lon: 11.575 };
const HAMBURG: LatLon = { lat: 53.5511, lon: 9.9937 };

function makeFlight(overrides: Partial<Flight> = {}): Flight {
  return {
    hex: 'abcdef',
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
    sourceTime: new Date(Date.now() - 5000).toISOString(),
    stale: false,
    ...overrides,
  };
}

describe('geo math', () => {
  it('computes known great-circle distances from Berlin', () => {
    // Reference values: Berlin -> Munich ~504.3 km, Berlin -> Hamburg ~255.3 km.
    expect(distanceKm(BERLIN, MUNICH)).toBeCloseTo(504.34, 1);
    expect(distanceKm(BERLIN, HAMBURG)).toBeCloseTo(255.25, 1);
    expect(distanceKm(BERLIN, BERLIN)).toBe(0);
    expect(distanceKm(BERLIN, MUNICH)).toBeCloseTo(distanceKm(MUNICH, BERLIN), 9);
  });

  it('is roughly 111.2 km per degree of latitude', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111.195, 2);
  });

  it('computes initial bearings normalised to [0, 360)', () => {
    expect(initialBearingDeg({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(0, 6);
    expect(initialBearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(90, 6);
    expect(initialBearingDeg({ lat: 0, lon: 0 }, { lat: -1, lon: 0 })).toBeCloseTo(180, 6);
    expect(initialBearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: -1 })).toBeCloseTo(270, 6);

    const berlinToMunich = initialBearingDeg(BERLIN, MUNICH);
    expect(berlinToMunich).toBeGreaterThan(190);
    expect(berlinToMunich).toBeLessThan(200);

    const berlinToHamburg = initialBearingDeg(BERLIN, HAMBURG);
    expect(berlinToHamburg).toBeGreaterThan(290);
    expect(berlinToHamburg).toBeLessThan(305);
  });
});

describe('coordinate validation', () => {
  it('accepts boundary coordinates and rejects out-of-range or non-finite values', () => {
    expect(isValidLatitude(90)).toBe(true);
    expect(isValidLatitude(-90)).toBe(true);
    expect(isValidLatitude(90.0001)).toBe(false);
    expect(isValidLatitude(-90.0001)).toBe(false);
    expect(isValidLatitude(Number.NaN)).toBe(false);
    expect(isValidLongitude(180)).toBe(true);
    expect(isValidLongitude(-180)).toBe(true);
    expect(isValidLongitude(180.5)).toBe(false);
    expect(isValidLongitude(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidCoordinates(52.52, 13.405)).toBe(true);
    expect(isValidCoordinates(91, 13.405)).toBe(false);
    expect(isValidCoordinates(52.52, 181)).toBe(false);
  });

  it('parses strict decimal numbers only', () => {
    expect(parseFiniteNumber('52.52')).toBe(52.52);
    expect(parseFiniteNumber('  -13.405 ')).toBe(-13.405);
    expect(parseFiniteNumber('5')).toBe(5);
    expect(parseFiniteNumber('.5')).toBe(0.5);
    expect(parseFiniteNumber('')).toBeNull();
    expect(parseFiniteNumber(null)).toBeNull();
    expect(parseFiniteNumber('abc')).toBeNull();
    expect(parseFiniteNumber('12abc')).toBeNull();
    expect(parseFiniteNumber('0x10')).toBeNull();
    expect(parseFiniteNumber('Infinity')).toBeNull();
    expect(parseFiniteNumber('1e3')).toBeNull();
  });

  it('validates hex identifications', () => {
    expect(isValidHex('3c6444')).toBe(true);
    expect(isValidHex('3C6444')).toBe(true);
    expect(isValidHex('3c644')).toBe(false);
    expect(isValidHex('3c64445')).toBe(false);
    expect(isValidHex('zzzzzz')).toBe(false);
    expect(isValidHex('~3c644')).toBe(false);
  });
});

describe('parseNearbyQuery', () => {
  it('parses a valid query and defaults radiusKm to 5', () => {
    const result = parseNearbyQuery(new URLSearchParams('lat=52.52&lon=13.405'));
    expect(result).toEqual({ ok: true, value: { lat: 52.52, lon: 13.405, radiusKm: 5 } });
  });

  it('accepts radius boundaries 5 and 50', () => {
    expect(parseNearbyQuery(new URLSearchParams('lat=0&lon=0&radiusKm=5'))).toEqual({
      ok: true,
      value: { lat: 0, lon: 0, radiusKm: 5 },
    });
    expect(parseNearbyQuery(new URLSearchParams('lat=-90&lon=180&radiusKm=50'))).toEqual({
      ok: true,
      value: { lat: -90, lon: 180, radiusKm: 50 },
    });
  });

  it('rejects missing or invalid lat/lon', () => {
    expect(parseNearbyQuery(new URLSearchParams('lon=13.405'))).toMatchObject({ ok: false, code: 'INVALID_LAT' });
    expect(parseNearbyQuery(new URLSearchParams('lat=91&lon=13.405'))).toMatchObject({ ok: false, code: 'INVALID_LAT' });
    expect(parseNearbyQuery(new URLSearchParams('lat=52&lon=-181'))).toMatchObject({ ok: false, code: 'INVALID_LON' });
    expect(parseNearbyQuery(new URLSearchParams('lat=52&lon=abc'))).toMatchObject({ ok: false, code: 'INVALID_LON' });
    expect(parseNearbyQuery(new URLSearchParams(''))).toMatchObject({ ok: false });
  });

  it('rejects radiusKm outside 5..50', () => {
    expect(parseNearbyQuery(new URLSearchParams('lat=52&lon=13&radiusKm=4'))).toMatchObject({
      ok: false,
      code: 'INVALID_RADIUS',
    });
    expect(parseNearbyQuery(new URLSearchParams('lat=52&lon=13&radiusKm=50.1'))).toMatchObject({
      ok: false,
      code: 'INVALID_RADIUS',
    });
    expect(parseNearbyQuery(new URLSearchParams('lat=52&lon=13&radiusKm=abc'))).toMatchObject({
      ok: false,
      code: 'INVALID_RADIUS',
    });
  });
});

describe('parseOptionalReference', () => {
  it('returns a reference only when both lat and lon are valid', () => {
    expect(parseOptionalReference(new URLSearchParams('lat=52.52&lon=13.405'))).toEqual({ lat: 52.52, lon: 13.405 });
    expect(parseOptionalReference(new URLSearchParams('lat=52.52'))).toBeNull();
    expect(parseOptionalReference(new URLSearchParams('lat=52.52&lon=999'))).toBeNull();
    expect(parseOptionalReference(new URLSearchParams(''))).toBeNull();
  });
});

describe('spatial grid helpers', () => {
  it('snaps Berlin to the centre of its 0.25 degree cell', () => {
    expect(snapToCell(52.52, 13.405)).toEqual({ lat: 52.625, lon: 13.375 });
    expect(snapToCell(-0.1, -0.1)).toEqual({ lat: -0.125, lon: -0.125 });
  });

  it('always requests at least 35 nm and covers the cell margin for 50 km', () => {
    const minNm = bufferedQueryRadiusNm(5);
    const maxNm = bufferedQueryRadiusNm(50);
    expect(minNm).toBeGreaterThanOrEqual(35);
    expect(maxNm).toBeGreaterThanOrEqual(35);
    expect(maxNm).toBeGreaterThan(minNm);
    // 50 km + worst-case cell half-diagonal (~19.7 km) must fit inside the query radius.
    expect(maxNm * 1.852).toBeGreaterThanOrEqual(50 + 19.7);
  });
});

describe('withResponseAge', () => {
  it('adds elapsed time to ageSec and flags stale past the freshness window', () => {
    const fresh = makeFlight({ ageSec: 5, stale: false });
    expect(withResponseAge(fresh, 2000)).toMatchObject({ ageSec: 7, stale: false });

    const stale = makeFlight({ ageSec: 85, stale: false });
    expect(withResponseAge(stale, 10_000)).toMatchObject({ ageSec: 95, stale: true });

    // Zero / negative elapsed time leaves the flight untouched.
    expect(withResponseAge(fresh, 0)).toBe(fresh);
    expect(withResponseAge(fresh, -100)).toBe(fresh);
  });
});

describe('filterFlightsNear', () => {
  const reference: LatLon = { lat: 0, lon: 0 };

  it('keeps fresh airborne flights inside the radius, adds distance and bearing', () => {
    const north = makeFlight({ hex: 'aaaaaa', lat: 0.03, lon: 0, ageSec: 10 });
    const east = makeFlight({ hex: 'bbbbbb', lat: 0, lon: 0.04, ageSec: 10 });
    const results = filterFlightsNear([east, north], reference, 5);

    expect(results.map((f) => f.hex)).toEqual(['aaaaaa', 'bbbbbb']);
    expect(results[0].distanceKm).toBeCloseTo(3.34, 2);
    expect(results[0].bearingDeg).toBeCloseTo(0, 1);
    expect(results[1].distanceKm).toBeCloseTo(4.45, 2);
    expect(results[1].bearingDeg).toBeCloseTo(90, 1);
    expect(results.every((f) => typeof f.distanceKm === 'number')).toBe(true);
  });

  it('excludes on-ground, stale, malformed and out-of-radius flights', () => {
    const inside = makeFlight({ hex: '111111', lat: 0.01, lon: 0, ageSec: 10 });
    const onGround = makeFlight({ hex: '222222', lat: 0.01, lon: 0, ageSec: 10, onGround: true });
    const tooOld = makeFlight({ hex: '333333', lat: 0.01, lon: 0, ageSec: 91 });
    const flaggedStale = makeFlight({ hex: '444444', lat: 0.01, lon: 0, ageSec: 10, stale: true });
    const tooFar = makeFlight({ hex: '555555', lat: 0.1, lon: 0, ageSec: 10 });
    const badCoords = makeFlight({ hex: '666666', lat: 120, lon: 0, ageSec: 10 });
    const boundaryFresh = makeFlight({ hex: '777777', lat: 0.02, lon: 0, ageSec: 90 });

    const results = filterFlightsNear(
      [inside, onGround, tooOld, flaggedStale, tooFar, badCoords, boundaryFresh],
      reference,
      5,
    );

    expect(results.map((f) => f.hex)).toEqual(['111111', '777777']);
  });

  it('includes a flight exactly at the radius boundary and excludes one just beyond', () => {
    const edgeFlight = makeFlight({ hex: 'aaaaaa', lat: 0.045, lon: 0, ageSec: 10 });
    const exactDistance = distanceKm(reference, { lat: edgeFlight.lat, lon: edgeFlight.lon });

    expect(filterFlightsNear([edgeFlight], reference, exactDistance).map((f) => f.hex)).toEqual(['aaaaaa']);
    expect(filterFlightsNear([edgeFlight], reference, exactDistance - 0.001)).toEqual([]);
  });

  it('excludes flights at a stricter freshness window', () => {
    const flight = makeFlight({ hex: 'aaaaaa', lat: 0.01, lon: 0, ageSec: 30 });
    expect(filterFlightsNear([flight], reference, 5, { freshnessWindowSec: 20 })).toEqual([]);
    expect(filterFlightsNear([flight], reference, 5, { freshnessWindowSec: 30 })).toHaveLength(1);
  });

  it('caps results at 200 nearest-first', () => {
    const flights = Array.from({ length: 205 }, (_, index) =>
      makeFlight({
        hex: (0xa00000 + index).toString(16),
        lat: 0.001 + index * 0.0001,
        lon: 0,
        ageSec: 5,
      }),
    );
    // Put the last flight closest to the reference point to check sorting.
    flights[204] = makeFlight({ hex: flights[204].hex, lat: 0.0002, lon: 0, ageSec: 5 });

    const results = filterFlightsNear(flights, reference, 50);
    expect(results).toHaveLength(200);
    expect(results[0].hex).toBe(flights[204].hex);
    for (let i = 1; i < results.length; i += 1) {
      expect(results[i].distanceKm).toBeGreaterThanOrEqual(results[i - 1].distanceKm);
    }
  });
});
