/**
 * Aircraft model resolution contract for the Flightsie 3D viewer.
 *
 * `resolveAircraftModel` maps a flight's ICAO type designator, callsign,
 * operator and registration onto a deterministic model spec:
 *  - type codes present in the catalog resolve as `exact: true` with real
 *    public dimensions,
 *  - unknown or missing type codes fall back to a clearly labelled
 *    representative placeholder (`exact: false`) and never claim to be exact,
 *  - airline liveries are derived from the callsign prefix and/or operator
 *    name; unknown carriers fall back to `null` (neutral house colours).
 *
 * The exported shapes below are consumed by the flight detail page; keep
 * them stable. Optional fields may be added.
 *
 * Procedural Three.js geometry in `src/components/viewer` is the current
 * runtime source of 3D models. Authored GLB/.blend masters are tracked in
 * issue #10 and are not required at runtime.
 */
import { AIRCRAFT_CATALOG, TYPE_CODE_ALIASES, type CatalogEntry } from './catalog';

export type AircraftFamily =
  | 'narrowbody'
  | 'widebody'
  | 'regional'
  | 'turboprop'
  | 'helicopter'
  | 'light'
  | 'generic';

export interface AircraftLivery {
  key: string;
  name: string;
  /** Fuselage colour. */
  primary: string;
  /** Tail fin / secondary colour. */
  secondary: string;
  /** Cheatline / stripe accent colour. */
  accent: string;
}

export interface AircraftModelSpec {
  /** Normalised ICAO type code (uppercase) when known. */
  typeCode: string | null;
  family: AircraftFamily;
  displayName: string;
  /** True only when the type code has a dedicated type-exact catalog entry. */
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
  livery: AircraftLivery | null;
  note: string;
  /** Optional model hints (metres) consumed by the procedural builder. */
  fuselageDiameterM?: number;
  engineDiameterM?: number;
  highWing?: boolean;
  wingStruts?: boolean;
  fenestron?: boolean;
}

export interface ResolveAircraftModelInput {
  typeCode?: string | null;
  callsign?: string | null;
  operator?: string | null;
  registration?: string | null;
}

/** Neutral house livery used whenever no airline is recognised. */
export const NEUTRAL_LIVERY: AircraftLivery = Object.freeze({
  key: 'neutral',
  name: 'Representative livery',
  primary: '#EEF2F7',
  secondary: '#132A4A',
  accent: '#63D2FF',
});

export interface LiveryPreset extends AircraftLivery {
  /** Three-letter ICAO airline prefixes used at the start of callsigns. */
  prefixes: readonly string[];
  /** Lower-case operator name keywords. */
  aliases: readonly string[];
}

/**
 * Airline livery presets for common European carriers. Colours are stylised
 * brand-inspired approximations (fuselage / tail / accent), not exact
 * reproductions of trademarked paint schemes.
 */
export const LIVERY_PRESETS: readonly LiveryPreset[] = Object.freeze([
  {
    key: 'DLH',
    name: 'Lufthansa',
    primary: '#F4F6F8',
    secondary: '#05164D',
    accent: '#F9BA00',
    prefixes: ['DLH'],
    aliases: ['lufthansa'],
  },
  {
    key: 'EWG',
    name: 'Eurowings',
    primary: '#F5F6F8',
    secondary: '#9B1B5A',
    accent: '#FFC72C',
    prefixes: ['EWG'],
    aliases: ['eurowings'],
  },
  {
    key: 'RYR',
    name: 'Ryanair',
    primary: '#F5F7FA',
    secondary: '#0B2F7A',
    accent: '#F1C933',
    prefixes: ['RYR'],
    aliases: ['ryanair'],
  },
  {
    key: 'EJU',
    name: 'easyJet',
    primary: '#FF6A00',
    secondary: '#DD5200',
    accent: '#FFFFFF',
    prefixes: ['EJU', 'EZS'],
    aliases: ['easyjet'],
  },
  {
    key: 'WZZ',
    name: 'Wizz Air',
    primary: '#F7F5FA',
    secondary: '#C6007E',
    accent: '#2456D6',
    prefixes: ['WZZ'],
    aliases: ['wizz'],
  },
  {
    key: 'AUA',
    name: 'Austrian Airlines',
    primary: '#F7F8FA',
    secondary: '#C8102E',
    accent: '#C8102E',
    prefixes: ['AUA'],
    aliases: ['austrian'],
  },
  {
    key: 'SAS',
    name: 'SAS Scandinavian Airlines',
    primary: '#F4F7FB',
    secondary: '#0B2B6B',
    accent: '#D22630',
    prefixes: ['SAS'],
    aliases: ['sas', 'scandinavian'],
  },
  {
    key: 'KLM',
    name: 'KLM Royal Dutch Airlines',
    primary: '#F7FAFD',
    secondary: '#00A1DE',
    accent: '#00A1DE',
    prefixes: ['KLM'],
    aliases: ['klm'],
  },
  {
    key: 'AFR',
    name: 'Air France',
    primary: '#F7F9FC',
    secondary: '#002157',
    accent: '#CE1126',
    prefixes: ['AFR'],
    aliases: ['air france', 'airfrance'],
  },
  {
    key: 'BAW',
    name: 'British Airways',
    primary: '#F7F8FA',
    secondary: '#073B7A',
    accent: '#EB2226',
    prefixes: ['BAW'],
    aliases: ['british airways'],
  },
  {
    key: 'SWR',
    name: 'SWISS',
    primary: '#F8F9FB',
    secondary: '#D81E05',
    accent: '#D81E05',
    prefixes: ['SWR'],
    aliases: ['swiss'],
  },
  {
    key: 'LOT',
    name: 'LOT Polish Airlines',
    primary: '#F7F9FC',
    secondary: '#0B3C8C',
    accent: '#005EB8',
    prefixes: ['LOT'],
    aliases: ['lot'],
  },
  {
    key: 'THY',
    name: 'Turkish Airlines',
    primary: '#F8F9FB',
    secondary: '#C8102E',
    accent: '#C8102E',
    prefixes: ['THY'],
    aliases: ['turkish'],
  },
  {
    key: 'IBE',
    name: 'Iberia',
    primary: '#F8F9FB',
    secondary: '#D7192D',
    accent: '#F2B705',
    prefixes: ['IBE'],
    aliases: ['iberia'],
  },
  {
    key: 'TAP',
    name: 'TAP Air Portugal',
    primary: '#F8FAFC',
    secondary: '#0E7A55',
    accent: '#DA291C',
    prefixes: ['TAP'],
    aliases: ['tap'],
  },
  {
    key: 'FIN',
    name: 'Finnair',
    primary: '#F8FAFD',
    secondary: '#0B2C8F',
    accent: '#0EA5E9',
    prefixes: ['FIN'],
    aliases: ['finnair'],
  },
  {
    key: 'VLG',
    name: 'Vueling',
    primary: '#F8F9FB',
    secondary: '#F6C700',
    accent: '#5A6573',
    prefixes: ['VLG'],
    aliases: ['vueling'],
  },
  {
    key: 'TRA',
    name: 'Transavia',
    primary: '#F8FAFC',
    secondary: '#00A651',
    accent: '#1B4F9C',
    prefixes: ['TRA'],
    aliases: ['transavia'],
  },
  {
    key: 'NOZ',
    name: 'Norwegian Air Shuttle',
    primary: '#F8FAFC',
    secondary: '#C8102E',
    accent: '#C8102E',
    prefixes: ['NOZ'],
    aliases: ['norwegian'],
  },
  {
    key: 'SEH',
    name: 'Sky Express',
    primary: '#F8FAFC',
    secondary: '#0A4DA2',
    accent: '#F2A900',
    prefixes: ['SEH'],
    aliases: ['sky express'],
  },
  {
    key: 'AEE',
    name: 'Aegean Airlines',
    primary: '#F8FAFC',
    secondary: '#0B4EA2',
    accent: '#F4B400',
    prefixes: ['AEE'],
    aliases: ['aegean'],
  },
  {
    key: 'BEL',
    name: 'Brussels Airlines',
    primary: '#F8FAFC',
    secondary: '#0B2C7A',
    accent: '#E30613',
    prefixes: ['BEL'],
    aliases: ['brussels airlines'],
  },
  {
    key: 'ITY',
    name: 'ITA Airways',
    primary: '#F8FAFC',
    secondary: '#0F2B5B',
    accent: '#C8102E',
    prefixes: ['ITY'],
    aliases: ['ita airways'],
  },
  {
    key: 'EIN',
    name: 'Aer Lingus',
    primary: '#F8FAFC',
    secondary: '#169B62',
    accent: '#169B62',
    prefixes: ['EIN'],
    aliases: ['aer lingus'],
  },
  {
    key: 'ICE',
    name: 'Icelandair',
    primary: '#F8FAFC',
    secondary: '#003897',
    accent: '#F7B500',
    prefixes: ['ICE'],
    aliases: ['icelandair'],
  },
  {
    key: 'EXS',
    name: 'Jet2',
    primary: '#F2F4F7',
    secondary: '#1F2937',
    accent: '#E11D48',
    prefixes: ['EXS'],
    aliases: ['jet2'],
  },
  {
    key: 'SXS',
    name: 'SunExpress',
    primary: '#F8FAFC',
    secondary: '#0B5CAB',
    accent: '#F58220',
    prefixes: ['SXS'],
    aliases: ['sunexpress'],
  },
]);

const PREFIX_INDEX: ReadonlyMap<string, LiveryPreset> = new Map(
  LIVERY_PRESETS.flatMap((preset) => preset.prefixes.map((prefix) => [prefix, preset] as const)),
);

function toPublicLivery(preset: LiveryPreset): AircraftLivery {
  return {
    key: preset.key,
    name: preset.name,
    primary: preset.primary,
    secondary: preset.secondary,
    accent: preset.accent,
  };
}

/**
 * Resolve an airline livery from a callsign's 3-letter ICAO airline prefix
 * and/or the operator name. Callsign prefix wins when both are recognised.
 * Returns `null` when no carrier matches.
 */
export function resolveLivery(input: {
  callsign?: string | null;
  operator?: string | null;
}): AircraftLivery | null {
  const callsign = (input.callsign ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (callsign.length >= 3) {
    const prefix = callsign.slice(0, 3);
    const preset = PREFIX_INDEX.get(prefix);
    if (preset) return toPublicLivery(preset);
  }

  const operator = (input.operator ?? '').toLowerCase();
  if (operator.trim().length > 0) {
    const spaced = operator.replace(/[^a-z0-9]+/g, ' ').trim();
    const tokens = spaced.split(' ').filter(Boolean);
    for (const preset of LIVERY_PRESETS) {
      for (const alias of preset.aliases) {
        if (alias.includes(' ')) {
          if (spaced.includes(alias)) return toPublicLivery(preset);
        } else if (tokens.includes(alias)) {
          return toPublicLivery(preset);
        }
      }
    }
  }

  return null;
}

/**
 * Normalise a registration for display on the aircraft and in badges.
 * Trims, upper-cases and collapses whitespace; returns `null` when absent.
 */
export function formatRegistrationLabel(registration: string | null | undefined): string | null {
  if (typeof registration !== 'string') return null;
  const label = registration.trim().replace(/\s+/g, ' ').toUpperCase();
  return label.length > 0 ? label : null;
}

/** Normalise an ICAO type designator (trim, upper-case, strip separators). */
export function normaliseTypeCode(typeCode: string | null | undefined): string | null {
  if (typeof typeCode !== 'string') return null;
  const compact = typeCode.trim().toUpperCase().replace(/[\s_-]+/g, '');
  return compact.length > 0 ? compact : null;
}

const FAMILY_LABELS: Record<AircraftFamily, string> = {
  narrowbody: 'narrow-body airliner',
  widebody: 'wide-body airliner',
  regional: 'regional jet',
  turboprop: 'turboprop airliner',
  helicopter: 'helicopter',
  light: 'light aircraft',
  generic: 'narrow-body twinjet',
};

interface FallbackTemplate {
  family: AircraftFamily;
  dimensionsM: { length: number; wingspan: number; height: number };
  engines: number;
  engineType: 'jet' | 'turboprop' | 'none';
  enginePlacement: 'wing' | 'tail' | 'none';
  winglets: boolean;
  tTail: boolean;
  fuselageDiameterM: number;
  engineDiameterM: number;
  highWing?: boolean;
  wingStruts?: boolean;
  fenestron?: boolean;
}

const FALLBACK_TEMPLATES: Record<AircraftFamily, FallbackTemplate> = {
  narrowbody: {
    family: 'narrowbody',
    dimensionsM: { length: 37.6, wingspan: 34.1, height: 11.8 },
    engines: 2,
    engineType: 'jet',
    enginePlacement: 'wing',
    winglets: true,
    tTail: false,
    fuselageDiameterM: 3.95,
    engineDiameterM: 2.0,
  },
  generic: {
    family: 'generic',
    dimensionsM: { length: 37.6, wingspan: 34.1, height: 11.8 },
    engines: 2,
    engineType: 'jet',
    enginePlacement: 'wing',
    winglets: true,
    tTail: false,
    fuselageDiameterM: 3.95,
    engineDiameterM: 2.0,
  },
  widebody: {
    family: 'widebody',
    dimensionsM: { length: 63.7, wingspan: 60.3, height: 16.8 },
    engines: 2,
    engineType: 'jet',
    enginePlacement: 'wing',
    winglets: true,
    tTail: false,
    fuselageDiameterM: 5.64,
    engineDiameterM: 2.5,
  },
  regional: {
    family: 'regional',
    dimensionsM: { length: 30.0, wingspan: 25.5, height: 7.6 },
    engines: 2,
    engineType: 'jet',
    enginePlacement: 'wing',
    winglets: true,
    tTail: true,
    fuselageDiameterM: 2.7,
    engineDiameterM: 1.5,
  },
  turboprop: {
    family: 'turboprop',
    dimensionsM: { length: 27.2, wingspan: 27.0, height: 7.7 },
    engines: 2,
    engineType: 'turboprop',
    enginePlacement: 'wing',
    winglets: false,
    tTail: true,
    fuselageDiameterM: 2.77,
    engineDiameterM: 1.15,
  },
  helicopter: {
    family: 'helicopter',
    dimensionsM: { length: 12.5, wingspan: 10.5, height: 3.8 },
    engines: 2,
    engineType: 'none',
    enginePlacement: 'none',
    winglets: false,
    tTail: false,
    fuselageDiameterM: 1.8,
    engineDiameterM: 0.5,
    fenestron: false,
  },
  light: {
    family: 'light',
    dimensionsM: { length: 10.5, wingspan: 11.2, height: 3.3 },
    engines: 1,
    engineType: 'turboprop',
    enginePlacement: 'none',
    winglets: false,
    tTail: false,
    fuselageDiameterM: 1.2,
    engineDiameterM: 0.8,
  },
};

const INFERENCE_RULES: ReadonlyArray<{ family: AircraftFamily; prefixes: readonly string[] }> = [
  {
    family: 'helicopter',
    prefixes: ['EC', 'AS3', 'AS5', 'H1', 'H2', 'BK1', 'B06', 'B47', 'R44', 'R66', 'S76', 'S92', 'AW1', 'A109', 'UH', 'CH'],
  },
  {
    family: 'turboprop',
    prefixes: ['AT4', 'AT7', 'ATR', 'DH8', 'DHC', 'SF3', 'F50', 'F27', 'BE20', 'B190', 'SW4'],
  },
  {
    family: 'regional',
    prefixes: ['CRJ', 'E17', 'E19', 'E29', 'E75', 'E90', 'EMB', 'ERJ', 'F70', 'F100', 'ARJ'],
  },
  {
    family: 'widebody',
    prefixes: [
      'A300', 'A310', 'A330', 'A332', 'A333', 'A339', 'A340', 'A345', 'A346', 'A350', 'A359', 'A35K', 'A380', 'A388',
      'B74', 'B76', 'B77', 'B78',
    ],
  },
  {
    family: 'narrowbody',
    prefixes: ['A318', 'A319', 'A20', 'A21', 'A32', 'B37', 'B38', 'B39', 'B73', 'B75', 'MD8', 'MD9', 'DC9'],
  },
  {
    family: 'light',
    prefixes: [
      'C150', 'C152', 'C172', 'C177', 'C182', 'C185', 'C206', 'C207', 'C210',
      'C25', 'C26', 'C30', 'C33', 'C34', 'C35', 'C36', 'C40', 'C42',
      'PA2', 'PA3', 'PA4', 'SR2', 'DA4', 'DA6', 'TBM', 'M20', 'BE2', 'BE3', 'P28', 'RV',
      'PC6', 'PC7', 'PC9', 'PC12', 'PC21',
    ],
  },
];

/**
 * Infer a broad family from an unknown type code prefix. Returns `null` when
 * no rule applies (so the resolver keeps the neutral `generic` placeholder).
 */
export function inferFamilyFromTypeCode(typeCode: string | null | undefined): AircraftFamily | null {
  const code = normaliseTypeCode(typeCode);
  if (!code) return null;
  for (const rule of INFERENCE_RULES) {
    if (rule.prefixes.some((prefix) => code.startsWith(prefix))) return rule.family;
  }
  return null;
}

function resolveCatalogEntry(code: string): CatalogEntry | null {
  const direct = AIRCRAFT_CATALOG[code];
  if (direct) return direct;
  const alias = TYPE_CODE_ALIASES[code];
  if (alias) {
    const aliased = AIRCRAFT_CATALOG[alias];
    if (aliased) return aliased;
  }
  return null;
}

function specFromCatalogEntry(entry: CatalogEntry): AircraftModelSpec {
  return {
    typeCode: entry.typeCode,
    family: entry.family,
    displayName: entry.displayName,
    exact: true,
    dimensionsM: { ...entry.dimensionsM },
    engines: entry.engines,
    engineType: entry.engineType,
    enginePlacement: entry.enginePlacement,
    winglets: entry.winglets,
    tTail: entry.tTail,
    livery: null,
    note: entry.note,
    fuselageDiameterM: entry.fuselageDiameterM,
    engineDiameterM: entry.engineDiameterM,
    ...(entry.highWing !== undefined ? { highWing: entry.highWing } : {}),
    ...(entry.wingStruts !== undefined ? { wingStruts: entry.wingStruts } : {}),
    ...(entry.fenestron !== undefined ? { fenestron: entry.fenestron } : {}),
  };
}

function specFromFallback(code: string | null, inferred: AircraftFamily | null): AircraftModelSpec {
  const family: AircraftFamily = inferred ?? 'generic';
  const template = FALLBACK_TEMPLATES[family];
  const label = FAMILY_LABELS[family];

  let displayName: string;
  let note: string;
  if (code && inferred) {
    displayName = `${code} (representative ${label})`;
    note = `No type-exact 3D model for ${code}. Showing a representative ${label} placeholder — not type-exact.`;
  } else if (code) {
    displayName = `${code} (representative model)`;
    note = `No type-exact 3D model for ${code}. Showing a representative ${label} placeholder — not type-exact.`;
  } else {
    displayName = 'Aircraft type unavailable';
    note = `No aircraft type code supplied. Showing a representative ${label} placeholder — not type-exact.`;
  }

  return {
    typeCode: code,
    family,
    displayName,
    exact: false,
    dimensionsM: { ...template.dimensionsM },
    engines: template.engines,
    engineType: template.engineType,
    enginePlacement: template.enginePlacement,
    winglets: template.winglets,
    tTail: template.tTail,
    livery: null,
    note,
    fuselageDiameterM: template.fuselageDiameterM,
    engineDiameterM: template.engineDiameterM,
    ...(template.highWing !== undefined ? { highWing: template.highWing } : {}),
    ...(template.wingStruts !== undefined ? { wingStruts: template.wingStruts } : {}),
    ...(template.fenestron !== undefined ? { fenestron: template.fenestron } : {}),
  };
}

/**
 * Resolve a flight's aircraft into a viewer model spec.
 *
 * Type-exactness is only ever claimed for catalog (or unambiguous alias)
 * hits; everything else resolves with `exact: false` and a placeholder note.
 */
export function resolveAircraftModel(input: ResolveAircraftModelInput): AircraftModelSpec {
  const code = normaliseTypeCode(input.typeCode);
  const entry = code ? resolveCatalogEntry(code) : null;
  const inferred = entry ? null : inferFamilyFromTypeCode(code);
  const spec = entry ? specFromCatalogEntry(entry) : specFromFallback(code, inferred);
  spec.livery = resolveLivery({ callsign: input.callsign, operator: input.operator });
  return spec;
}
