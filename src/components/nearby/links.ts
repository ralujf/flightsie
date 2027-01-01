import type { Flight } from '@/lib/types';

/** Detail route for a flight: `/flight/{hex}` plus `callsign` query only when a callsign exists. */
export function flightDetailHref(flight: Pick<Flight, 'hex' | 'callsign'>): string {
  const hex = encodeURIComponent(flight.hex);
  const callsign = flight.callsign?.trim();
  if (!callsign) return `/flight/${hex}`;
  return `/flight/${hex}?callsign=${encodeURIComponent(callsign)}`;
}
