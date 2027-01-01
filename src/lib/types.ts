/** Shared domain contracts. Kept provider-agnostic so paid feeds can be swapped in. */

export type FeedState = 'live' | 'degraded' | 'stale' | 'unavailable';

export interface AirportRef {
  icao: string | null;
  iata: string | null;
  name: string;
  municipality: string | null;
  country: string | null;
}

/** Canonical aircraft/flight record returned by the app API. */
export interface Flight {
  /** Lowercase ICAO 24-bit address. */
  hex: string;
  callsign: string | null;
  flightNumber: string | null;
  registration: string | null;
  /** ICAO type designator, e.g. A20N. */
  typeCode: string | null;
  typeName: string | null;
  manufacturer: string | null;
  operator: string | null;
  airline: string | null;
  airlineIata: string | null;
  origin: AirportRef | null;
  destination: AirportRef | null;
  /** Where route data came from. Null when no route is known. */
  routeSource: 'callsign-lookup' | null;

  lat: number;
  lon: number;

  altitudeFt: number | null;
  altitudeSource: 'barometric' | 'geometric' | null;
  altitudeGeometricFt: number | null;
  groundSpeedKt: number | null;
  trackDeg: number | null;
  headingDeg: number | null;
  verticalRateFpm: number | null;
  squawk: string | null;
  category: string | null;
  onGround: boolean;
  emergency: string | null;

  /** Distance from the requesting reference point, when one was supplied. */
  distanceKm?: number;
  bearingDeg?: number;

  /** Age of the reported position at response time. */
  ageSec: number;
  seenPosSec: number;
  /** ISO timestamp of the reported position derived from provider time. */
  sourceTime: string | null;
  stale: boolean;
}

export interface FlightWithDistance extends Flight {
  distanceKm: number;
  bearingDeg: number;
}

export interface FeedInfo {
  state: FeedState;
  provider: string;
  message: string | null;
  lastSourceTime: string | null;
  dataAgeSec: number | null;
}

export interface Attribution {
  name: string;
  url: string;
  note?: string;
}

export interface NearbyReference {
  lat: number;
  lon: number;
  radiusKm: number;
}

export interface NearbyResponse {
  flights: FlightWithDistance[];
  count: number;
  reference: NearbyReference;
  generatedAt: string;
  feed: FeedInfo;
  attribution: Attribution[];
}

export interface DetailResponse {
  flight: Flight;
  generatedAt: string;
  feed: FeedInfo;
  attribution: Attribution[];
}

export interface PlaceResult {
  id: string;
  label: string;
  name: string;
  lat: number;
  lon: number;
  type: string | null;
}

export interface PlacesSearchResponse {
  results: PlaceResult[];
  provider: string;
  attribution: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

/* ------------------------------- Client state ------------------------------ */

export interface SavedPlace {
  id: string;
  label: string;
  lat: number;
  lon: number;
  radiusKm: number;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ReferenceSource = 'device' | 'place' | 'search' | 'demo';

export interface Reference {
  lat: number;
  lon: number;
  label: string;
  source: ReferenceSource;
  placeId?: string;
  radiusKm: number;
}

export interface HistoryEntry {
  id: string;
  hex: string;
  callsign: string | null;
  flightNumber: string | null;
  registration: string | null;
  typeCode: string | null;
  airline: string | null;
  originIata: string | null;
  destinationIata: string | null;
  originName: string | null;
  destinationName: string | null;
  firstViewedAt: string;
  lastViewedAt: string;
  viewCount: number;
  referenceLabel: string | null;
  distanceKm: number | null;
  snapshot: Flight;
}

export interface UserSettings {
  units: 'aviation' | 'metric';
  timeMode: 'local' | 'utc';
  viewerAutoRotate: boolean;
}

export interface ExportBundle {
  app: 'flightsie';
  version: 1;
  exportedAt: string;
  places: SavedPlace[];
  history: HistoryEntry[];
  settings: UserSettings;
}
