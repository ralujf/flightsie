import { describe, expect, it } from 'vitest';
import {
  GEOCODER_DEFAULT_BASE_URL,
  GEOCODER_TIMEOUT_MS,
  PLACES_LIMIT_DEFAULT,
  PLACES_LIMIT_MAX,
  buildNominatimUrl,
  clearGeocodeCache,
  getGeocoderBaseUrl,
  mapNominatimResults,
  parsePlacesQuery,
} from '@/lib/server/geocode';

describe('parsePlacesQuery', () => {
  it('parses a valid query with default limit 5', () => {
    expect(parsePlacesQuery(new URLSearchParams('q=Berlin'))).toEqual({
      ok: true,
      value: { q: 'Berlin', limit: 5 },
    });
    expect(PLACES_LIMIT_DEFAULT).toBe(5);
  });

  it('trims q and validates a minimum length of 2', () => {
    expect(parsePlacesQuery(new URLSearchParams('q=%20%20Berlin%20%20'))).toEqual({
      ok: true,
      value: { q: 'Berlin', limit: 5 },
    });
    expect(parsePlacesQuery(new URLSearchParams('q=%20a%20'))).toMatchObject({ ok: false, code: 'INVALID_QUERY' });
    expect(parsePlacesQuery(new URLSearchParams('q='))).toMatchObject({ ok: false, code: 'INVALID_QUERY' });
    expect(parsePlacesQuery(new URLSearchParams(''))).toMatchObject({ ok: false, code: 'INVALID_QUERY' });
  });

  it('accepts limits 1..8 and rejects anything else', () => {
    expect(parsePlacesQuery(new URLSearchParams('q=Berlin&limit=1'))).toEqual({
      ok: true,
      value: { q: 'Berlin', limit: 1 },
    });
    expect(parsePlacesQuery(new URLSearchParams('q=Berlin&limit=8'))).toEqual({
      ok: true,
      value: { q: 'Berlin', limit: 8 },
    });
    expect(PLACES_LIMIT_MAX).toBe(8);

    for (const bad of ['0', '9', '-1', '2.5', 'abc', '20']) {
      expect(parsePlacesQuery(new URLSearchParams(`q=Berlin&limit=${bad}`))).toMatchObject({
        ok: false,
        code: 'INVALID_LIMIT',
      });
    }
  });
});

describe('buildNominatimUrl', () => {
  it('encodes the query and sets format, limit and q', () => {
    const url = new URL(buildNominatimUrl('Berlin Alexanderplatz & Co', 5, 'https://nominatim.openstreetmap.org'));
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search');
    expect(url.searchParams.get('format')).toBe('jsonv2');
    expect(url.searchParams.get('limit')).toBe('5');
    expect(url.searchParams.get('q')).toBe('Berlin Alexanderplatz & Co');
    expect(url.search).toContain('q=Berlin+Alexanderplatz+%26+Co');
  });

  it('strips trailing slashes from the base URL and defaults to public Nominatim', () => {
    const previous = process.env.GEOCODER_BASE_URL;
    delete process.env.GEOCODER_BASE_URL;
    try {
      expect(getGeocoderBaseUrl()).toBe(GEOCODER_DEFAULT_BASE_URL);
      expect(getGeocoderBaseUrl()).toBe('https://nominatim.openstreetmap.org');
      expect(buildNominatimUrl('Berlin', 3, 'https://geo.example.test///')).toBe(
        'https://geo.example.test/search?format=jsonv2&limit=3&q=Berlin',
      );
    } finally {
      if (previous !== undefined) process.env.GEOCODER_BASE_URL = previous;
    }
  });

  it('respects GEOCODER_BASE_URL when configured', () => {
    const previous = process.env.GEOCODER_BASE_URL;
    process.env.GEOCODER_BASE_URL = 'https://geo.example.test/';
    try {
      expect(getGeocoderBaseUrl()).toBe('https://geo.example.test');
    } finally {
      if (previous === undefined) delete process.env.GEOCODER_BASE_URL;
      else process.env.GEOCODER_BASE_URL = previous;
    }
  });
});

describe('mapNominatimResults', () => {
  it('maps Nominatim jsonv2 results to PlaceResult', () => {
    const results = mapNominatimResults([
      {
        place_id: 1,
        osm_type: 'relation',
        osm_id: 62422,
        lat: '52.5170365',
        lon: '13.3888599',
        type: 'city',
        name: 'Berlin',
        display_name: 'Berlin, Germany',
      },
      {
        place_id: 2,
        osm_type: 'node',
        osm_id: 240109189,
        lat: '52.5219184',
        lon: '13.4132147',
        type: 'attraction',
        display_name: 'Alexanderplatz, 10178 Berlin, Germany',
      },
    ]);

    expect(results).toEqual([
      {
        id: 'relation:62422',
        label: 'Berlin, Germany',
        name: 'Berlin',
        lat: 52.5170365,
        lon: 13.3888599,
        type: 'city',
      },
      {
        id: 'node:240109189',
        label: 'Alexanderplatz, 10178 Berlin, Germany',
        name: 'Alexanderplatz',
        lat: 52.5219184,
        lon: 13.4132147,
        type: 'attraction',
      },
    ]);
  });

  it('skips malformed entries and handles non-array payloads', () => {
    const results = mapNominatimResults([
      { osm_type: 'node', osm_id: 1, lat: '1', lon: '2', display_name: 'Valid, Place', type: 'village' },
      { osm_type: 'node', osm_id: 2, lat: 'not-a-number', lon: '2', display_name: 'Bad lat' },
      { osm_type: 'node', lat: '1', lon: '2', display_name: 'Missing id' },
      { osm_type: 'node', osm_id: 3, lat: '1', lon: '2' },
      null,
      'garbage',
    ]);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ id: 'node:1', name: 'Valid', lat: 1, lon: 2, type: 'village' });

    expect(mapNominatimResults(null)).toEqual([]);
    expect(mapNominatimResults({ error: 'nope' })).toEqual([]);
  });

  it('handles null types and display names without commas', () => {
    const results = mapNominatimResults([
      { osm_type: 'way', osm_id: 9, lat: 1, lon: 2, display_name: 'Somewhere' },
    ]);
    expect(results).toEqual([
      { id: 'way:9', label: 'Somewhere', name: 'Somewhere', lat: 1, lon: 2, type: null },
    ]);
  });
});

describe('geocoder constants', () => {
  it('uses a reasonable timeout and can clear caches', () => {
    expect(GEOCODER_TIMEOUT_MS).toBe(6000);
    clearGeocodeCache();
  });
});
