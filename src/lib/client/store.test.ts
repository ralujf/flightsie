import { beforeEach, describe, expect, it } from 'vitest';
import {
  __testing,
  addPlace,
  clampRadius,
  clearActivePlace,
  clearAllData,
  clearHistory,
  exportData,
  getAppState,
  getCurrentReference,
  getHistoryEntryForFlight,
  recordView,
  removeHistoryEntry,
  removePlace,
  selectPlace,
  setRadius,
  setReference,
  updatePlace,
  updateSettings,
} from './store';
import { DEMO_REFERENCE, MAX_SAVED_PLACES, RADIUS_DEFAULT_KM, RADIUS_MAX_KM, RADIUS_MIN_KM } from '@/lib/constants';
import type { Flight } from '@/lib/types';

function makeFlight(overrides: Partial<Flight> = {}): Flight {
  return {
    hex: '3c6444',
    callsign: 'DLH123',
    flightNumber: 'DLH 123',
    registration: 'D-AIBD',
    typeCode: 'A319',
    typeName: 'Airbus A319',
    manufacturer: 'Airbus',
    operator: 'Lufthansa',
    airline: 'Lufthansa',
    airlineIata: 'LH',
    origin: { icao: 'EDDM', iata: 'MUC', name: 'Munich', municipality: 'Munich', country: 'Germany' },
    destination: { icao: 'EDDF', iata: 'FRA', name: 'Frankfurt', municipality: 'Frankfurt', country: 'Germany' },
    routeSource: 'callsign-lookup',
    lat: 52.1,
    lon: 13.4,
    altitudeFt: 36000,
    altitudeSource: 'barometric',
    altitudeGeometricFt: 34000,
    groundSpeedKt: 430,
    trackDeg: 220,
    headingDeg: 222,
    verticalRateFpm: 0,
    squawk: '1000',
    category: 'A3',
    onGround: false,
    emergency: null,
    distanceKm: 8.2,
    bearingDeg: 190,
    ageSec: 2,
    seenPosSec: 2,
    sourceTime: '2027-01-01T12:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

beforeEach(() => {
  clearAllData();
});

describe('radius handling', () => {
  it('clamps and rounds radius to the 5–50 km window', () => {
    expect(clampRadius(1)).toBe(RADIUS_MIN_KM);
    expect(clampRadius(50)).toBe(RADIUS_MAX_KM);
    expect(clampRadius(99)).toBe(RADIUS_MAX_KM);
    expect(clampRadius(27.4)).toBe(27);
    expect(clampRadius(27.6)).toBe(28);
    expect(clampRadius(Number.NaN)).toBe(RADIUS_DEFAULT_KM);
    expect(getCurrentReference().radiusKm).toBe(RADIUS_DEFAULT_KM);
  });

  it('updates ad-hoc reference radius and persists it in state', () => {
    setRadius(23.2);
    expect(getCurrentReference().radiusKm).toBe(23);
    expect(getAppState().activePlaceId).toBeNull();
  });
});

describe('saved places', () => {
  it('adds a place, clamps radius, selects it and updates the reference', () => {
    const place = addPlace({ label: '  Home  ', lat: 52.52, lon: 13.405, radiusKm: 99 });
    expect(place.label).toBe('Home');
    expect(place.radiusKm).toBe(50);
    const state = getAppState();
    expect(state.places).toHaveLength(1);
    expect(state.activePlaceId).toBe(place.id);
    expect(state.reference).toMatchObject({
      label: 'Home',
      source: 'place',
      placeId: place.id,
      radiusKm: 50,
    });
  });

  it('rejects blank labels and invalid coordinates', () => {
    expect(() => addPlace({ label: '   ', lat: 52, lon: 13 })).toThrow();
    expect(() => addPlace({ label: 'Bad', lat: 120, lon: 13 })).toThrow();
    expect(() => addPlace({ label: 'Bad', lat: 52, lon: 200 })).toThrow();
  });

  it('updates an active place and its reference together', () => {
    const place = addPlace({ label: 'Home', lat: 52.52, lon: 13.405, radiusKm: 5 });
    updatePlace(place.id, { label: 'HQ', radiusKm: 35, lat: 48.1, lon: 11.5 });
    const state = getAppState();
    expect(state.places[0]).toMatchObject({ label: 'HQ', radiusKm: 35, lat: 48.1, lon: 11.5 });
    expect(state.reference).toMatchObject({
      label: 'HQ',
      radiusKm: 35,
      lat: 48.1,
      lon: 11.5,
      placeId: place.id,
    });
  });

  it('updates radius on both the active place and the reference', () => {
    const place = addPlace({ label: 'Home', lat: 52.52, lon: 13.405, radiusKm: 5 });
    setRadius(18);
    expect(getAppState().places[0].radiusKm).toBe(18);
    expect(getCurrentReference().radiusKm).toBe(18);
    expect(getCurrentReference().placeId).toBe(place.id);
  });

  it('switches between places and ad-hoc references', () => {
    const home = addPlace({ label: 'Home', lat: 52.52, lon: 13.405, radiusKm: 5 });
    const work = addPlace({ label: 'Work', lat: 50.11, lon: 8.68, radiusKm: 10 });
    expect(getCurrentReference().label).toBe('Work');
    expect(selectPlace(home.id)).toBe(true);
    expect(getCurrentReference()).toMatchObject({ label: 'Home', radiusKm: 5, source: 'place' });
    expect(selectPlace('missing')).toBe(false);

    setReference({ lat: 48.85, lon: 2.35, label: 'Paris', source: 'search' });
    const state = getAppState();
    expect(state.activePlaceId).toBeNull();
    expect(state.reference).toMatchObject({ label: 'Paris', source: 'search', radiusKm: 5 });
    expect(state.places).toHaveLength(2);
    expect(work.id).not.toBe(home.id);
  });

  it('falls back to the demo reference when removing the active place', () => {
    const place = addPlace({ label: 'Home', lat: 52.52, lon: 13.405, radiusKm: 25 });
    removePlace(place.id);
    const state = getAppState();
    expect(state.places).toHaveLength(0);
    expect(state.activePlaceId).toBeNull();
    expect(state.reference).toMatchObject({
      lat: DEMO_REFERENCE.lat,
      lon: DEMO_REFERENCE.lon,
      source: 'demo',
      radiusKm: RADIUS_DEFAULT_KM,
    });
  });

  it('clears the active place back to demo', () => {
    addPlace({ label: 'Home', lat: 52.52, lon: 13.405 });
    clearActivePlace();
    expect(getAppState().activePlaceId).toBeNull();
    expect(getCurrentReference().source).toBe('demo');
  });

  it('enforces the saved-place limit', () => {
    for (let i = 0; i < MAX_SAVED_PLACES; i += 1) {
      addPlace({ label: `Place ${i}`, lat: 50 + i * 0.01, lon: 8 });
    }
    expect(() => addPlace({ label: 'Overflow', lat: 51, lon: 8 })).toThrow(/up to 25/);
    expect(getAppState().places).toHaveLength(MAX_SAVED_PLACES);
  });
});

describe('viewed-flight history', () => {
  it('records only opened flights, deduplicates by session and increments view count', () => {
    const first = recordView(makeFlight());
    expect(first.id).toBe('3c6444:DLH123');
    expect(first.viewCount).toBe(1);
    expect(first.referenceLabel).toBeNull();
    expect(first.distanceKm).toBeNull();
    expect(first.originIata).toBe('MUC');
    expect(first.destinationIata).toBe('FRA');

    const second = recordView(makeFlight({ altitudeFt: 34000 }));
    expect(second.id).toBe(first.id);
    expect(second.viewCount).toBe(2);
    expect(second.firstViewedAt).toBe(first.firstViewedAt);
    expect(getAppState().history).toHaveLength(1);
    expect(getAppState().history[0].snapshot.altitudeFt).toBe(34000);
  });

  it('records reference label and distance only when a real reference is active', () => {
    addPlace({ label: 'Home', lat: 52.52, lon: 13.405 });
    const entry = recordView(makeFlight({ distanceKm: 6.4 }));
    expect(entry.referenceLabel).toBe('Home');
    expect(entry.distanceKm).toBe(6.4);
    expect(getHistoryEntryForFlight('3c6444', 'DLH123')?.id).toBe(entry.id);
  });

  it('keeps separate sessions for different callsigns on the same hex', () => {
    recordView(makeFlight({ callsign: 'DLH123' }));
    recordView(makeFlight({ callsign: 'DLH456' }));
    expect(getAppState().history).toHaveLength(2);
    expect(getHistoryEntryForFlight('3c6444', 'DLH123')?.callsign).toBe('DLH123');
    expect(getHistoryEntryForFlight('3c6444')?.callsign).toBe('DLH456');
  });

  it('supports removing an entry and clearing history without touching places', () => {
    addPlace({ label: 'Home', lat: 52.52, lon: 13.405 });
    const entry = recordView(makeFlight());
    removeHistoryEntry(entry.id);
    expect(getAppState().history).toHaveLength(0);
    recordView(makeFlight());
    clearHistory();
    expect(getAppState().history).toHaveLength(0);
    expect(getAppState().places).toHaveLength(1);
  });

  it('prunes entries older than the retention window in the sanitizer', () => {
    const old = recordView(makeFlight());
    const oldEntry = { ...old, lastViewedAt: '2020-01-01T00:00:00.000Z' };
    expect(__testing.trimHistory([oldEntry])).toHaveLength(0);
  });
});

describe('settings, export and reset', () => {
  it('updates and sanitises settings', () => {
    updateSettings({ units: 'metric', timeMode: 'utc', viewerAutoRotate: true });
    expect(getAppState().settings).toEqual({ units: 'metric', timeMode: 'utc', viewerAutoRotate: true });
    updateSettings({ units: 'bogus' as never });
    expect(getAppState().settings.units).toBe('aviation');
  });

  it('exports places, history and settings and resets everything', () => {
    const place = addPlace({ label: 'Home', lat: 52.52, lon: 13.405 });
    recordView(makeFlight());
    updateSettings({ units: 'metric' });
    const bundle = exportData();
    expect(bundle.app).toBe('flightsie');
    expect(bundle.version).toBe(1);
    expect(bundle.places).toHaveLength(1);
    expect(bundle.history).toHaveLength(1);
    expect(bundle.settings.units).toBe('metric');
    expect(Date.parse(bundle.exportedAt)).not.toBeNaN();

    clearAllData();
    const state = getAppState();
    expect(state.places).toHaveLength(0);
    expect(state.history).toHaveLength(0);
    expect(state.activePlaceId).toBeNull();
    expect(state.settings.units).toBe('aviation');
    expect(state.reference.source).toBe('demo');
    expect(place.id).toBeTruthy();
  });

  it('sanitises bad persisted entries', () => {
    expect(__testing.sanitisePlace(null)).toBeNull();
    expect(__testing.sanitisePlace({ id: 'x', label: 'Bad', lat: 999, lon: 0 })).toBeNull();
    expect(__testing.sanitisePlace({ id: 'x', label: 'Good', lat: 52, lon: 13, radiusKm: 999 })).toMatchObject({
      radiusKm: RADIUS_MAX_KM,
    });
    expect(__testing.sanitiseHistoryEntry({ id: 'x' })).toBeNull();
  });
});
