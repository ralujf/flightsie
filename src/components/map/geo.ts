import type { FeatureCollection, Polygon } from 'geojson';

export type LngLatTuple = [number, number];

export interface GeoPoint {
  lat: number;
  lon: number;
}

const EARTH_RADIUS_KM = 6371.0088;
export const RADIUS_CIRCLE_STEPS = 72;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

/** Great-circle destination from a start point along an initial bearing, in degrees / kilometres. */
export function destinationPoint(
  latDeg: number,
  lonDeg: number,
  bearingDeg: number,
  distanceKm: number,
): GeoPoint {
  const lat1 = toRadians(latDeg);
  const lon1 = toRadians(lonDeg);
  const bearing = toRadians(bearingDeg);
  const angular = distanceKm / EARTH_RADIUS_KM;

  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinAngular = Math.sin(angular);
  const cosAngular = Math.cos(angular);

  const lat2 = Math.asin(
    sinLat1 * cosAngular + cosLat1 * sinAngular * Math.cos(bearing),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearing) * sinAngular * cosLat1,
      cosAngular - sinLat1 * Math.sin(lat2),
    );

  // Normalise longitude to [-180, 180).
  const lonDeg2 = ((((toDegrees(lon2) + 180) % 360) + 360) % 360) - 180;
  return { lat: toDegrees(lat2), lon: lonDeg2 };
}

/** Haversine distance between two points in kilometres. */
export function distanceKmBetween(a: GeoPoint, b: GeoPoint): number {
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const dLat = lat2 - lat1;
  const dLon = toRadians(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from a to b in degrees [0, 360). */
export function bearingDegBetween(a: GeoPoint, b: GeoPoint): number {
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const dLon = toRadians(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((toDegrees(Math.atan2(y, x)) % 360) + 360) % 360;
}

/** GeoJSON polygon approximating a circle of `radiusKm` around the reference (72 vertices + closing point). */
export function buildRadiusCircle(
  centerLat: number,
  centerLon: number,
  radiusKm: number,
  steps: number = RADIUS_CIRCLE_STEPS,
): FeatureCollection<Polygon> {
  const safeSteps = Math.max(8, Math.round(steps));
  const ring: LngLatTuple[] = [];
  for (let i = 0; i < safeSteps; i += 1) {
    const bearing = (360 * i) / safeSteps;
    const point = destinationPoint(centerLat, centerLon, bearing, radiusKm);
    ring.push([point.lon, point.lat]);
  }
  // GeoJSON linear rings must be closed.
  ring.push([ring[0][0], ring[0][1]]);

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
      },
    ],
  };
}
