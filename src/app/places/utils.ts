import type { PlaceResult, PlacesSearchResponse } from '@/lib/types';

/** Human-readable coordinates, e.g. "52.5200° N, 13.4050° E". */
export function formatCoordinates(lat: number, lon: number): string {
  const latHemisphere = lat < 0 ? 'S' : 'N';
  const lonHemisphere = lon < 0 ? 'W' : 'E';
  return `${Math.abs(lat).toFixed(4)}° ${latHemisphere}, ${Math.abs(lon).toFixed(4)}° ${lonHemisphere}`;
}

/** Coordinate text for inputs: up to 6 decimal places (~0.1 m) without trailing zeros. */
export function formatCoordinateInput(value: number): string {
  return String(Number(value.toFixed(6)));
}

/** Parses a coordinate input, returning null when blank, non-numeric or out of range. */
export function parseCoordinate(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < min || value > max) return null;
  return value === 0 ? 0 : value;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Bottom edge of the sticky site header (plus a small gap), including any safe-area inset. */
export function getStickyHeaderOffset(): number {
  if (typeof document === 'undefined') return 78;
  const header = document.querySelector<HTMLElement>('body > header');
  if (header) {
    const bottom = header.getBoundingClientRect().bottom;
    if (Number.isFinite(bottom) && bottom > 0) return bottom + 14;
  }
  return 78;
}

/**
 * Scrolls the window only when an element's top edge is hidden under the sticky header or sits
 * too close to the bottom of the viewport. Tall elements that already start in a comfortable
 * position are left alone so opening a form does not yank the page around on desktop.
 */
export function scrollElementBelowHeader(element: HTMLElement): void {
  if (typeof window === 'undefined') return;
  const headerOffset = getStickyHeaderOffset();
  const rect = element.getBoundingClientRect();
  const bottomLimit = window.innerHeight - Math.min(120, window.innerHeight * 0.25);
  if (rect.top >= headerOffset && rect.top <= bottomLimit) return;
  const top = Math.max(0, rect.top + window.scrollY - headerOffset);
  window.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function parsePlaceResult(raw: unknown): PlaceResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id) return null;
  if (typeof item.label !== 'string' || !item.label.trim()) return null;
  if (typeof item.name !== 'string') return null;
  if (!isFiniteInRange(item.lat, -90, 90) || !isFiniteInRange(item.lon, -180, 180)) return null;
  return {
    id: item.id,
    label: item.label,
    name: item.name,
    lat: item.lat,
    lon: item.lon,
    type: typeof item.type === 'string' ? item.type : null,
  };
}

/** Defensively validates the /api/places/search payload; returns null when it is not usable. */
export function parsePlacesSearchResponse(raw: unknown): PlacesSearchResponse | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.results)) return null;
  const results: PlaceResult[] = [];
  for (const entry of body.results) {
    const parsed = parsePlaceResult(entry);
    if (parsed) results.push(parsed);
  }
  return {
    results,
    provider: typeof body.provider === 'string' ? body.provider : '',
    attribution: typeof body.attribution === 'string' ? body.attribution : '',
  };
}
