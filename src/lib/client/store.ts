'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  DEMO_REFERENCE,
  HISTORY_RETENTION_DAYS,
  MAX_HISTORY_ENTRIES,
  MAX_SAVED_PLACES,
  RADIUS_DEFAULT_KM,
  RADIUS_MAX_KM,
  RADIUS_MIN_KM,
} from '@/lib/constants';
import type {
  ExportBundle,
  Flight,
  HistoryEntry,
  Reference,
  SavedPlace,
  UserSettings,
} from '@/lib/types';

export interface AppState {
  places: SavedPlace[];
  activePlaceId: string | null;
  reference: Reference;
  history: HistoryEntry[];
  settings: UserSettings;
  hydrated: boolean;
}

export interface SetReferenceInput {
  lat: number;
  lon: number;
  label: string;
  source: 'device' | 'search' | 'demo';
  radiusKm?: number;
}

export interface AddPlaceInput {
  label: string;
  lat: number;
  lon: number;
  radiusKm?: number;
  color?: string | null;
}

export interface RecordViewContext {
  referenceLabel?: string | null;
  distanceKm?: number | null;
}

const STORAGE_KEYS = {
  places: 'flightsie.places.v1',
  history: 'flightsie.history.v1',
  settings: 'flightsie.settings.v1',
  activePlace: 'flightsie.activePlace.v1',
  sessionReference: 'flightsie.sessionRef.v1',
} as const;

const DEFAULT_SETTINGS: UserSettings = {
  units: 'aviation',
  timeMode: 'local',
  viewerAutoRotate: false,
};

function defaultReference(radiusKm: number = RADIUS_DEFAULT_KM): Reference {
  return {
    lat: DEMO_REFERENCE.lat,
    lon: DEMO_REFERENCE.lon,
    label: DEMO_REFERENCE.label,
    source: 'demo',
    radiusKm,
  };
}

function createInitialState(): AppState {
  return {
    places: [],
    activePlaceId: null,
    reference: defaultReference(),
    history: [],
    settings: { ...DEFAULT_SETTINGS },
    hydrated: false,
  };
}

let state: AppState = createInitialState();
let hasHydrated = false;
const listeners = new Set<() => void>();
const serverState: AppState = createInitialState();

function emit(): void {
  for (const listener of listeners) listener();
}

function setState(next: AppState): void {
  state = next;
  emit();
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function getLocalStorage(): Storage | null {
  try {
    return isBrowser() ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getSessionStorage(): Storage | null {
  try {
    return isBrowser() ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function readJson<T>(storage: Storage | null, key: string): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: Storage | null, key: string, value: unknown): void {
  if (!storage) return;
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private mode or when full; the app still works in-memory.
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isLatLon(lat: unknown, lon: unknown): lat is number {
  return isFiniteNumber(lat) && isFiniteNumber(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

export function clampRadius(radiusKm: number): number {
  if (!Number.isFinite(radiusKm)) return RADIUS_DEFAULT_KM;
  return Math.min(RADIUS_MAX_KM, Math.max(RADIUS_MIN_KM, Math.round(radiusKm)));
}

function newId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // fall through
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function sanitisePlace(raw: unknown): SavedPlace | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== 'string' || typeof p.label !== 'string') return null;
  if (!isLatLon(p.lat, p.lon)) return null;
  const now = new Date().toISOString();
  return {
    id: p.id,
    label: p.label.slice(0, 60),
    lat: p.lat as number,
    lon: p.lon as number,
    radiusKm: clampRadius(isFiniteNumber(p.radiusKm) ? p.radiusKm : RADIUS_DEFAULT_KM),
    color: typeof p.color === 'string' ? p.color : null,
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : now,
    updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : now,
  };
}

function sanitiseHistoryEntry(raw: unknown): HistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.id !== 'string' || typeof e.hex !== 'string') return null;
  if (!e.snapshot || typeof e.snapshot !== 'object') return null;
  const last = typeof e.lastViewedAt === 'string' ? e.lastViewedAt : null;
  if (!last || Number.isNaN(new Date(last).getTime())) return null;
  return {
    id: e.id,
    hex: e.hex,
    callsign: typeof e.callsign === 'string' ? e.callsign : null,
    flightNumber: typeof e.flightNumber === 'string' ? e.flightNumber : null,
    registration: typeof e.registration === 'string' ? e.registration : null,
    typeCode: typeof e.typeCode === 'string' ? e.typeCode : null,
    airline: typeof e.airline === 'string' ? e.airline : null,
    originIata: typeof e.originIata === 'string' ? e.originIata : null,
    destinationIata: typeof e.destinationIata === 'string' ? e.destinationIata : null,
    originName: typeof e.originName === 'string' ? e.originName : null,
    destinationName: typeof e.destinationName === 'string' ? e.destinationName : null,
    firstViewedAt: typeof e.firstViewedAt === 'string' ? e.firstViewedAt : last,
    lastViewedAt: last,
    viewCount: isFiniteNumber(e.viewCount) ? Math.max(1, Math.round(e.viewCount)) : 1,
    referenceLabel: typeof e.referenceLabel === 'string' ? e.referenceLabel : null,
    distanceKm: isFiniteNumber(e.distanceKm) ? e.distanceKm : null,
    snapshot: e.snapshot as Flight,
  };
}

function sanitiseSettings(raw: unknown): UserSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const s = raw as Record<string, unknown>;
  return {
    units: s.units === 'metric' ? 'metric' : 'aviation',
    timeMode: s.timeMode === 'utc' ? 'utc' : 'local',
    viewerAutoRotate: s.viewerAutoRotate === true,
  };
}

function referenceFromPlace(place: SavedPlace): Reference {
  return {
    lat: place.lat,
    lon: place.lon,
    label: place.label,
    source: 'place',
    placeId: place.id,
    radiusKm: clampRadius(place.radiusKm),
  };
}

function trimHistory(entries: HistoryEntry[]): HistoryEntry[] {
  const cutoff = Date.now() - HISTORY_RETENTION_DAYS * 86_400_000;
  return entries
    .filter((entry) => new Date(entry.lastViewedAt).getTime() >= cutoff)
    .sort((a, b) => new Date(b.lastViewedAt).getTime() - new Date(a.lastViewedAt).getTime())
    .slice(0, MAX_HISTORY_ENTRIES);
}

function persistPlaces(): void {
  writeJson(getLocalStorage(), STORAGE_KEYS.places, state.places);
}

function persistHistory(): void {
  writeJson(getLocalStorage(), STORAGE_KEYS.history, state.history);
}

function persistSettings(): void {
  writeJson(getLocalStorage(), STORAGE_KEYS.settings, state.settings);
}

function persistActivePlace(): void {
  writeJson(getLocalStorage(), STORAGE_KEYS.activePlace, state.activePlaceId);
}

function persistSessionReference(): void {
  const storage = getSessionStorage();
  if (!storage) return;
  if (state.reference.source === 'place') writeJson(storage, STORAGE_KEYS.sessionReference, null);
  else writeJson(storage, STORAGE_KEYS.sessionReference, state.reference);
}

function removeAllStorage(): void {
  const local = getLocalStorage();
  const session = getSessionStorage();
  for (const key of Object.values(STORAGE_KEYS)) {
    try {
      local?.removeItem(key);
      session?.removeItem(key);
    } catch {
      // ignore
    }
  }
}

/** Load persisted state once on the client. Safe to call repeatedly. */
export function hydrate(): void {
  if (hasHydrated || !isBrowser()) return;
  hasHydrated = true;
  const local = getLocalStorage();
  const session = getSessionStorage();

  const rawPlaces = readJson<unknown>(local, STORAGE_KEYS.places);
  const places = Array.isArray(rawPlaces)
    ? rawPlaces
        .map(sanitisePlace)
        .filter((p): p is SavedPlace => p !== null)
        .slice(0, MAX_SAVED_PLACES)
    : [];

  const rawHistory = readJson<unknown>(local, STORAGE_KEYS.history);
  const history = Array.isArray(rawHistory)
    ? trimHistory(
        rawHistory
          .map(sanitiseHistoryEntry)
          .filter((e): e is HistoryEntry => e !== null),
      )
    : [];

  const settings = sanitiseSettings(readJson<unknown>(local, STORAGE_KEYS.settings));
  const activePlaceIdRaw = readJson<unknown>(local, STORAGE_KEYS.activePlace);
  const activePlace =
    typeof activePlaceIdRaw === 'string' ? places.find((p) => p.id === activePlaceIdRaw) ?? null : null;

  let reference: Reference;
  if (activePlace) {
    reference = referenceFromPlace(activePlace);
  } else {
    const sessionRef = readJson<Record<string, unknown>>(session, STORAGE_KEYS.sessionReference);
    if (
      sessionRef &&
      isLatLon(sessionRef.lat, sessionRef.lon) &&
      typeof sessionRef.label === 'string' &&
      (sessionRef.source === 'device' || sessionRef.source === 'search' || sessionRef.source === 'demo')
    ) {
      reference = {
        lat: sessionRef.lat as number,
        lon: sessionRef.lon as number,
        label: sessionRef.label,
        source: sessionRef.source,
        radiusKm: clampRadius(isFiniteNumber(sessionRef.radiusKm) ? sessionRef.radiusKm : RADIUS_DEFAULT_KM),
      };
    } else {
      reference = defaultReference();
    }
  }

  setState({
    places,
    activePlaceId: activePlace?.id ?? null,
    reference,
    history,
    settings,
    hydrated: true,
  });
}

function ensureHydrated(): void {
  if (!hasHydrated) hydrate();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): AppState {
  return state;
}

function getServerSnapshot(): AppState {
  return serverState;
}

/** React hook exposing the local-first store. */
export function useAppState(): AppState {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    hydrate();
  }, []);
  return snapshot;
}

/** Non-React accessors used by event handlers and tests. */
export function getAppState(): AppState {
  ensureHydrated();
  return state;
}

export function getCurrentReference(): Reference {
  ensureHydrated();
  return state.reference;
}

/** Set an ad-hoc reference (device location, search result, or demo). Clears any active saved place. */
export function setReference(input: SetReferenceInput): void {
  ensureHydrated();
  if (!isLatLon(input.lat, input.lon)) throw new Error('Invalid coordinates.');
  const radiusKm = clampRadius(input.radiusKm ?? state.reference.radiusKm);
  const reference: Reference = {
    lat: input.lat,
    lon: input.lon,
    label: input.label.trim().slice(0, 80) || 'Selected location',
    source: input.source,
    radiusKm,
  };
  state = { ...state, reference, activePlaceId: null };
  persistActivePlace();
  persistSessionReference();
  emit();
}

/** Switch the active reference to a saved place. */
export function selectPlace(id: string): boolean {
  ensureHydrated();
  const place = state.places.find((p) => p.id === id);
  if (!place) return false;
  state = { ...state, activePlaceId: place.id, reference: referenceFromPlace(place) };
  persistActivePlace();
  persistSessionReference();
  emit();
  return true;
}

/** Clear the active saved place and return to the demo reference. */
export function clearActivePlace(): void {
  ensureHydrated();
  state = { ...state, activePlaceId: null, reference: defaultReference() };
  persistActivePlace();
  persistSessionReference();
  emit();
}

export function setRadius(radiusKm: number): void {
  ensureHydrated();
  const radius = clampRadius(radiusKm);
  const reference: Reference = { ...state.reference, radiusKm: radius };
  let places = state.places;
  if (state.activePlaceId) {
    const now = new Date().toISOString();
    places = places.map((p) =>
      p.id === state.activePlaceId ? { ...p, radiusKm: radius, updatedAt: now } : p,
    );
  }
  state = { ...state, places, reference };
  if (state.activePlaceId) persistPlaces();
  persistSessionReference();
  emit();
}

export function addPlace(input: AddPlaceInput): SavedPlace {
  ensureHydrated();
  if (state.places.length >= MAX_SAVED_PLACES) {
    throw new Error(`You can save up to ${MAX_SAVED_PLACES} places.`);
  }
  if (!isLatLon(input.lat, input.lon)) throw new Error('Invalid coordinates.');
  const label = input.label.trim().slice(0, 60);
  if (!label) throw new Error('Give this place a name.');
  const now = new Date().toISOString();
  const place: SavedPlace = {
    id: newId('place'),
    label,
    lat: input.lat,
    lon: input.lon,
    radiusKm: clampRadius(input.radiusKm ?? state.reference.radiusKm),
    color: input.color ?? null,
    createdAt: now,
    updatedAt: now,
  };
  state = {
    ...state,
    places: [...state.places, place],
    activePlaceId: place.id,
    reference: referenceFromPlace(place),
  };
  persistPlaces();
  persistActivePlace();
  persistSessionReference();
  emit();
  return place;
}

export function updatePlace(
  id: string,
  patch: Partial<Pick<SavedPlace, 'label' | 'lat' | 'lon' | 'radiusKm' | 'color'>>,
): void {
  ensureHydrated();
  const existing = state.places.find((p) => p.id === id);
  if (!existing) return;
  const nextLabel =
    patch.label !== undefined ? patch.label.trim().slice(0, 60) || existing.label : existing.label;
  const nextLat = patch.lat !== undefined ? patch.lat : existing.lat;
  const nextLon = patch.lon !== undefined ? patch.lon : existing.lon;
  if (!isLatLon(nextLat, nextLon)) throw new Error('Invalid coordinates.');
  const nextRadius = patch.radiusKm !== undefined ? clampRadius(patch.radiusKm) : existing.radiusKm;
  const updated: SavedPlace = {
    ...existing,
    label: nextLabel,
    lat: nextLat,
    lon: nextLon,
    radiusKm: nextRadius,
    color: patch.color !== undefined ? patch.color : existing.color,
    updatedAt: new Date().toISOString(),
  };
  const places = state.places.map((p) => (p.id === id ? updated : p));
  const isActive = state.activePlaceId === id;
  state = {
    ...state,
    places,
    reference: isActive ? referenceFromPlace(updated) : state.reference,
  };
  persistPlaces();
  if (isActive) persistSessionReference();
  emit();
}

export function removePlace(id: string): void {
  ensureHydrated();
  const places = state.places.filter((p) => p.id !== id);
  const wasActive = state.activePlaceId === id;
  state = {
    ...state,
    places,
    activePlaceId: wasActive ? null : state.activePlaceId,
    reference: wasActive ? defaultReference() : state.reference,
  };
  persistPlaces();
  if (wasActive) {
    persistActivePlace();
    persistSessionReference();
  }
  emit();
}

export function historyEntryId(hex: string, callsign: string | null | undefined): string {
  return `${hex.toLowerCase()}:${(callsign ?? '').trim().toUpperCase() || 'unknown'}`;
}

/** Record a viewed flight (the only kind of history in this phase). Deduplicates by session heuristic. */
export function recordView(flight: Flight, context: RecordViewContext = {}): HistoryEntry {
  ensureHydrated();
  const now = new Date().toISOString();
  const id = historyEntryId(flight.hex, flight.callsign);
  const existing = state.history.find((entry) => entry.id === id);
  const hasRealReference = state.reference.source !== 'demo';
  const referenceLabel =
    context.referenceLabel !== undefined
      ? context.referenceLabel
      : hasRealReference
        ? state.reference.label
        : null;
  const distanceKm =
    context.distanceKm !== undefined
      ? context.distanceKm
      : hasRealReference && typeof flight.distanceKm === 'number'
        ? flight.distanceKm
        : null;

  const entry: HistoryEntry = {
    id,
    hex: flight.hex,
    callsign: flight.callsign,
    flightNumber: flight.flightNumber,
    registration: flight.registration,
    typeCode: flight.typeCode,
    airline: flight.airline,
    originIata: flight.origin?.iata ?? null,
    destinationIata: flight.destination?.iata ?? null,
    originName: flight.origin?.name ?? null,
    destinationName: flight.destination?.name ?? null,
    firstViewedAt: existing?.firstViewedAt ?? now,
    lastViewedAt: now,
    viewCount: (existing?.viewCount ?? 0) + 1,
    referenceLabel,
    distanceKm,
    snapshot: flight,
  };

  const history = trimHistory([entry, ...state.history.filter((e) => e.id !== id)]);
  state = { ...state, history };
  persistHistory();
  emit();
  return entry;
}

export function removeHistoryEntry(id: string): void {
  ensureHydrated();
  state = { ...state, history: state.history.filter((entry) => entry.id !== id) };
  persistHistory();
  emit();
}

export function clearHistory(): void {
  ensureHydrated();
  state = { ...state, history: [] };
  persistHistory();
  emit();
}

/** Find a saved history snapshot for archived detail pages. Exact callsign match first, then latest for the hex. */
export function getHistoryEntryForFlight(hex: string, callsign?: string | null): HistoryEntry | null {
  ensureHydrated();
  const lower = hex.toLowerCase();
  const cs = (callsign ?? '').trim().toUpperCase();
  if (cs) {
    const exact = state.history.find((entry) => entry.hex.toLowerCase() === lower && entry.id.endsWith(`:${cs}`));
    if (exact) return exact;
  }
  const matching = state.history
    .filter((entry) => entry.hex.toLowerCase() === lower)
    .sort((a, b) => new Date(b.lastViewedAt).getTime() - new Date(a.lastViewedAt).getTime());
  return matching[0] ?? null;
}

export function updateSettings(patch: Partial<UserSettings>): void {
  ensureHydrated();
  state = { ...state, settings: sanitiseSettings({ ...state.settings, ...patch }) };
  persistSettings();
  emit();
}

export function exportData(): ExportBundle {
  ensureHydrated();
  return {
    app: 'flightsie',
    version: 1,
    exportedAt: new Date().toISOString(),
    places: state.places,
    history: state.history,
    settings: state.settings,
  };
}

/** Deletes all local places, history, settings and session reference. */
export function clearAllData(): void {
  hasHydrated = true;
  removeAllStorage();
  setState({ ...createInitialState(), hydrated: true });
}

export const __testing = {
  STORAGE_KEYS,
  sanitisePlace,
  sanitiseHistoryEntry,
  trimHistory,
};
