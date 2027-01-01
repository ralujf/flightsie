/**
 * Aircraft model resolution contract.
 *
 * The viewer feature branch replaces the resolver implementation with the full
 * type-exact catalog + livery mapping while keeping these exported shapes stable
 * for the flight detail page.
 */

export type AircraftFamily =
  | 'narrowbody'
  | 'widebody'
  | 'regional'
  | 'turboprop'
  | 'helicopter'
  | 'light'
  | 'generic';

export interface AircraftModelSpec {
  /** Normalised ICAO type code (uppercase) when known. */
  typeCode: string | null;
  family: AircraftFamily;
  displayName: string;
  /** True when the type code has a dedicated type-exact catalog entry. */
  exact: boolean;
  /** Representative dimensions used by the parametric geometry. */
  dimensionsM: {
    length: number;
    wingspan: number;
    height: number;
  };
  engines: number;
  engineType: 'jet' | 'turboprop' | 'none';
  enginePlacement: 'wing' | 'tail' | 'none';
  winglets: boolean;
  tTail: boolean;
  /** Airline livery applied from the callsign/operator when recognised. */
  livery: {
    key: string;
    name: string;
    primary: string;
    secondary: string;
    accent: string;
  } | null;
  note: string;
}

export interface ResolveAircraftModelInput {
  typeCode?: string | null;
  callsign?: string | null;
  operator?: string | null;
  registration?: string | null;
}

export function resolveAircraftModel(input: ResolveAircraftModelInput): AircraftModelSpec {
  const code = (input.typeCode ?? '').trim().toUpperCase() || null;
  return {
    typeCode: code,
    family: 'generic',
    displayName: code ? `${code} (model preview pending)` : 'Aircraft type unavailable',
    exact: false,
    dimensionsM: { length: 37.6, wingspan: 34.1, height: 11.8 },
    engines: 2,
    engineType: 'jet',
    enginePlacement: 'wing',
    winglets: true,
    tTail: false,
    livery: null,
    note: 'Representative 3D model — pending catalog implementation.',
  };
}
