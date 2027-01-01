import type { Flight, UserSettings } from '@/lib/types';

const FEET_TO_METRES = 0.3048;
const KT_TO_KMH = 1.852;
const FPM_TO_MS = 0.00508;

export function formatNumber(value: number, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits }).format(value);
}

export function formatKm(distanceKm: number): string {
  if (distanceKm < 10) return `${distanceKm.toFixed(1)} km`;
  return `${Math.round(distanceKm)} km`;
}

export function formatAltitude(
  altitudeFt: number | null,
  units: UserSettings['units'],
): string {
  if (altitudeFt === null || !Number.isFinite(altitudeFt)) return '—';
  if (units === 'metric') {
    return `${formatNumber(Math.round(altitudeFt * FEET_TO_METRES))} m`;
  }
  return `${formatNumber(Math.round(altitudeFt / 100) * 100)} ft`;
}

export function formatSpeed(
  speedKt: number | null,
  units: UserSettings['units'],
): string {
  if (speedKt === null || !Number.isFinite(speedKt)) return '—';
  if (units === 'metric') return `${formatNumber(Math.round(speedKt * KT_TO_KMH))} km/h`;
  return `${formatNumber(Math.round(speedKt))} kt`;
}

export function formatVerticalRate(
  verticalRateFpm: number | null,
  units: UserSettings['units'],
): string {
  if (verticalRateFpm === null || !Number.isFinite(verticalRateFpm)) return '—';
  if (Math.abs(verticalRateFpm) < 32) return 'Level';
  const sign = verticalRateFpm > 0 ? '+' : '−';
  if (units === 'metric') {
    return `${sign}${formatNumber(Math.abs(Math.round(verticalRateFpm * FPM_TO_MS * 60)))} m/min`;
  }
  return `${sign}${formatNumber(Math.abs(Math.round(verticalRateFpm / 100) * 100))} ft/min`;
}

export function formatAge(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  if (seconds < 2) return 'just now';
  if (seconds < 60) return `${Math.round(seconds)}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
}

export function formatHeading(deg: number | null | undefined): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return '—';
  const normalised = ((deg % 360) + 360) % 360;
  return `${Math.round(normalised).toString().padStart(3, '0')}°`;
}

export function compassPoint(deg: number | null | undefined): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return '';
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function formatDate(
  iso: string | null | undefined,
  timeMode: UserSettings['timeMode'] = 'local',
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: timeMode === 'utc' ? 'UTC' : undefined,
    timeZoneName: 'short',
  }).format(d);
}

export function formatTime(
  iso: string | null | undefined,
  timeMode: UserSettings['timeMode'] = 'local',
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: timeMode === 'utc' ? 'UTC' : undefined,
    timeZoneName: 'short',
  }).format(d);
}

export function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  const today = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(today) - startOf(d)) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  }).format(d);
}

/** Callsign prefix (3-letter ICAO airline code) -> flight number, e.g. DLH123 -> LH 123. */
export function callsignToFlightNumber(callsign: string | null): string | null {
  if (!callsign) return null;
  // ICAO airline designator (3 letters) followed by an alphanumeric flight number
  // containing at least one digit, e.g. DLH123, EJU19UQ, DLH1EE.
  const match = /^([A-Z]{3})((?=[A-Z0-9]*\d)[A-Z0-9]{1,5})$/.exec(callsign.trim().toUpperCase());
  if (!match) return null;
  return `${match[1]} ${match[2]}`;
}

function cleanLabelPart(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function flightPrimaryLabel(flight: Pick<Flight, 'callsign' | 'flightNumber' | 'registration' | 'hex'>): string {
  return (
    cleanLabelPart(flight.callsign) ||
    cleanLabelPart(flight.flightNumber) ||
    cleanLabelPart(flight.registration) ||
    flight.hex.trim().toUpperCase()
  );
}

export function flightDisplayName(flight: Pick<Flight, 'callsign' | 'airline' | 'airlineIata' | 'flightNumber'>): string {
  const number = flight.flightNumber?.replace(/^[A-Z]{3}\s*/, '');
  if (flight.airlineIata && number) return `${flight.airlineIata} ${number}`;
  if (flight.flightNumber) return flight.flightNumber;
  if (flight.callsign) return flight.callsign;
  return flight.airline ?? 'Unknown flight';
}
