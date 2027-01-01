import { describe, expect, it } from 'vitest';
import type { Flight } from '@/lib/types';
import {
  ADSBDB_AIRCRAFT_TTL_MS,
  ADSBDB_NEGATIVE_TTL_MS,
  ADSBDB_ROUTE_TTL_MS,
  applyAdsbdbEnrichment,
  clearAdsbdbCaches,
  mapAdsbdbAircraft,
  mapAdsbdbRoute,
  peekCachedEnrichment,
} from '@/lib/server/adsbdb';

const AIRCRAFT_BODY = {
  response: {
    aircraft: {
      mode_s: '3c6444',
      registration: 'D-AIXA',
      manufacturer: 'Airbus',
      icao_type: 'a20n',
      type: 'Airbus A320-271N',
      registered_owner: 'Lufthansa',
      registered_owner_country_name: 'Germany',
    },
  },
};

const ROUTE_BODY = {
  response: {
    flightroute: {
      callsign: 'DLH123',
      callsign_iata: 'LH123',
      airline: { name: 'Lufthansa', iata: 'LH', icao: 'DLH', country: 'Germany' },
      origin: {
        iata_code: 'FRA',
        icao_code: 'EDDF',
        name: 'Frankfurt am Main International Airport',
        municipality: 'Frankfurt am Main',
        country_name: 'Germany',
      },
      destination: {
        iata_code: 'MUC',
        icao_code: 'EDDM',
        name: 'Munich International Airport',
        municipality: 'Munich',
        country_name: 'Germany',
      },
    },
  },
};

function liveFlight(overrides: Partial<Flight> = {}): Flight {
  return {
    hex: '3c6444',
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
    sourceTime: new Date(1_760_000_000_000).toISOString(),
    stale: false,
    ...overrides,
  };
}

describe('mapAdsbdbAircraft', () => {
  it('maps registration, type, icao_type, manufacturer and registered_owner', () => {
    expect(mapAdsbdbAircraft(AIRCRAFT_BODY)).toEqual({
      registration: 'D-AIXA',
      typeName: 'Airbus A320-271N',
      typeCode: 'A20N',
      manufacturer: 'Airbus',
      operator: 'Lufthansa',
    });
  });

  it('returns null for unknown or malformed responses', () => {
    expect(mapAdsbdbAircraft({ response: 'No aircraft found.' })).toBeNull();
    expect(mapAdsbdbAircraft({ response: { aircraft: null } })).toBeNull();
    expect(mapAdsbdbAircraft(null)).toBeNull();
    expect(mapAdsbdbAircraft({})).toBeNull();
  });

  it('treats empty and literal "null" fields as null', () => {
    const info = mapAdsbdbAircraft({
      response: {
        aircraft: { registration: '', icao_type: 'null', manufacturer: '  ', registered_owner: null },
      },
    });
    expect(info).toEqual({
      registration: null,
      typeName: null,
      typeCode: null,
      manufacturer: null,
      operator: null,
    });
  });
});

describe('mapAdsbdbRoute', () => {
  it('maps airline and airports into AirportRef', () => {
    expect(mapAdsbdbRoute(ROUTE_BODY)).toEqual({
      airline: 'Lufthansa',
      airlineIata: 'LH',
      origin: {
        icao: 'EDDF',
        iata: 'FRA',
        name: 'Frankfurt am Main International Airport',
        municipality: 'Frankfurt am Main',
        country: 'Germany',
      },
      destination: {
        icao: 'EDDM',
        iata: 'MUC',
        name: 'Munich International Airport',
        municipality: 'Munich',
        country: 'Germany',
      },
    });
  });

  it('handles unknown callsigns and partial routes gracefully', () => {
    expect(mapAdsbdbRoute({ response: 'unknown callsign' })).toBeNull();
    expect(mapAdsbdbRoute({ response: { flightroute: null } })).toBeNull();
    expect(mapAdsbdbRoute('nope')).toBeNull();

    const partial = mapAdsbdbRoute({
      response: {
        flightroute: {
          airline: { name: 'Lufthansa', iata: 'lh' },
          origin: { icao_code: 'EDDF', iata_code: null, name: 'Frankfurt', municipality: null, country_name: 'Germany' },
          destination: null,
        },
      },
    });
    expect(partial).toEqual({
      airline: 'Lufthansa',
      airlineIata: 'LH',
      origin: {
        icao: 'EDDF',
        iata: null,
        name: 'Frankfurt',
        municipality: null,
        country: 'Germany',
      },
      destination: null,
    });
  });
});

describe('applyAdsbdbEnrichment', () => {
  const aircraft = mapAdsbdbAircraft(AIRCRAFT_BODY);
  const route = mapAdsbdbRoute(ROUTE_BODY);

  it('applies aircraft metadata and route with routeSource only when both airports exist', () => {
    const enriched = applyAdsbdbEnrichment(liveFlight(), aircraft, route);
    expect(enriched).toMatchObject({
      hex: '3c6444',
      callsign: 'DLH123',
      flightNumber: 'DLH 123',
      registration: 'D-AIXA',
      typeName: 'Airbus A320-271N',
      typeCode: 'A20N',
      manufacturer: 'Airbus',
      operator: 'Lufthansa',
      airline: 'Lufthansa',
      airlineIata: 'LH',
      routeSource: 'callsign-lookup',
      lat: 52.52,
      lon: 13.405,
      altitudeFt: 35000,
    });
    expect(enriched.origin?.icao).toBe('EDDF');
    expect(enriched.destination?.iata).toBe('MUC');
  });

  it('falls back to the provider type code and live registration when adsbdb has no values', () => {
    const noType = applyAdsbdbEnrichment(
      liveFlight({ registration: 'D-LIVE', typeCode: 'A20N' }),
      { registration: null, typeName: 'Airbus A320', typeCode: null, manufacturer: 'Airbus', operator: null },
      null,
    );
    expect(noType).toMatchObject({
      registration: 'D-LIVE',
      typeName: 'Airbus A320',
      typeCode: 'A20N',
      manufacturer: 'Airbus',
      operator: null,
      airline: null,
      routeSource: null,
    });

    const nothing = applyAdsbdbEnrichment(liveFlight(), null, null);
    expect(nothing).toMatchObject({
      registration: null,
      typeName: null,
      typeCode: 'A20N',
      manufacturer: null,
      operator: null,
      airline: null,
      origin: null,
      destination: null,
      routeSource: null,
    });
  });

  it('does not set routeSource when only one airport is known', () => {
    const partialRoute = mapAdsbdbRoute({
      response: {
        flightroute: {
          airline: { name: 'Lufthansa', iata: 'LH' },
          origin: { icao_code: 'EDDF', iata_code: 'FRA', name: 'Frankfurt', country_name: 'Germany' },
          destination: null,
        },
      },
    });
    const enriched = applyAdsbdbEnrichment(liveFlight(), null, partialRoute);
    expect(enriched.airline).toBe('Lufthansa');
    expect(enriched.airlineIata).toBe('LH');
    expect(enriched.origin?.icao).toBe('EDDF');
    expect(enriched.destination).toBeNull();
    expect(enriched.routeSource).toBeNull();
  });

  it('preserves distance fields on nearby flights', () => {
    const nearby = { ...liveFlight(), distanceKm: 3.2, bearingDeg: 45 };
    const enriched = applyAdsbdbEnrichment(nearby, aircraft, route);
    expect(enriched.distanceKm).toBe(3.2);
    expect(enriched.bearingDeg).toBe(45);
  });
});

describe('cache configuration', () => {
  it('uses long positive TTLs and a short negative TTL', () => {
    expect(ADSBDB_AIRCRAFT_TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(ADSBDB_ROUTE_TTL_MS).toBe(12 * 60 * 60 * 1000);
    expect(ADSBDB_NEGATIVE_TTL_MS).toBeGreaterThan(0);
    expect(ADSBDB_NEGATIVE_TTL_MS).toBeLessThanOrEqual(30 * 60 * 1000);
    expect(ADSBDB_NEGATIVE_TTL_MS).toBeLessThan(ADSBDB_ROUTE_TTL_MS);
  });

  it('peekCachedEnrichment does not throw on cold caches', () => {
    clearAdsbdbCaches();
    expect(peekCachedEnrichment('3c6444', 'DLH123')).toEqual({ aircraft: null, route: null });
    expect(peekCachedEnrichment('3c6444', null)).toEqual({ aircraft: null, route: null });
  });
});
