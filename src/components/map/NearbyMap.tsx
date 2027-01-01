'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  Marker as MapLibreMarker,
} from 'maplibre-gl';
import {
  flightPrimaryLabel,
  formatAltitude,
  formatKm,
} from '@/lib/format';
import type { FlightWithDistance, Reference, UserSettings } from '@/lib/types';
import { buildRadiusCircle, RADIUS_CIRCLE_STEPS } from './geo';
import styles from './NearbyMap.module.css';

type MapLibreModule = typeof import('maplibre-gl');
type MapStatus = 'loading' | 'ready' | 'error';

export interface NearbyMapProps {
  reference: Pick<Reference, 'lat' | 'lon' | 'label' | 'radiusKm'>;
  flights: FlightWithDistance[];
  units: UserSettings['units'];
  highlightHex: string | null;
  onSelectFlight: (flight: FlightWithDistance) => void;
  onHighlightFlight: (hex: string | null) => void;
}

interface AircraftMarkerRecord {
  marker: MapLibreMarker;
  host: HTMLDivElement;
  button: HTMLButtonElement;
  flight: FlightWithDistance;
  lng: number;
  lat: number;
  signature: string;
}

type MarkerState = 'normal' | 'ground' | 'emergency' | 'stale';

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const MAP_LOAD_TIMEOUT_MS = 15_000;
const CIRCLE_SOURCE_ID = 'nearby-radius-circle';
const CIRCLE_FILL_LAYER_ID = 'nearby-radius-fill';
const CIRCLE_LINE_LAYER_ID = 'nearby-radius-line';

const PLANE_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z"/></svg>';

/**
 * MapLibre v6 resolves its worker relative to its own bundled module URL
 * (`./maplibre-gl-worker.mjs`), which bundlers do not emit. Referencing the worker
 * inside the package as a static asset gives us a real, same-origin URL that the
 * bundler copies to the output and serves as JavaScript. The worker file is a
 * self-contained ES module, so MapLibre can load it directly as a module worker.
 */
function resolveWorkerAssetUrl(): string | null {
  try {
    return new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href;
  } catch {
    return null;
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function markerStateFor(flight: FlightWithDistance): MarkerState {
  if (flight.emergency) return 'emergency';
  if (flight.stale) return 'stale';
  if (flight.onGround) return 'ground';
  return 'normal';
}

function buildMarkerLabel(flight: FlightWithDistance, units: UserSettings['units']): string {
  const primary = flightPrimaryLabel(flight);
  const typeLabel = flight.typeName || flight.typeCode || 'unknown aircraft type';
  const altitude =
    flight.altitudeFt === null || flight.altitudeFt === undefined || !Number.isFinite(flight.altitudeFt)
      ? 'altitude unknown'
      : `${formatAltitude(flight.altitudeFt, units)}${
          flight.altitudeSource ? ` ${flight.altitudeSource}` : ''
        }`;
  const parts = [`Open flight ${primary}`, typeLabel, altitude, `${formatKm(flight.distanceKm)} away`];
  if (flight.onGround) parts.push('on the ground');
  if (flight.stale) parts.push('stale position');
  return parts.join(', ');
}

/**
 * Client-only MapLibre map. Loads `maplibre-gl` dynamically inside an effect so the
 * module (which touches browser globals) is never evaluated during SSR/prerender.
 */
export default function NearbyMap({
  reference,
  flights,
  units,
  highlightHex,
  onSelectFlight,
  onHighlightFlight,
}: NearbyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const maplibreRef = useRef<MapLibreModule | null>(null);
  const referenceMarkerRef = useRef<MapLibreMarker | null>(null);
  const markersRef = useRef<Map<string, AircraftMarkerRecord>>(new Map());
  const firstFitRef = useRef(true);

  const [status, setStatus] = useState<MapStatus>('loading');

  // Latest props for handlers/listeners created once inside the init effect.
  const referenceRef = useRef(reference);
  referenceRef.current = reference;
  const onSelectRef = useRef(onSelectFlight);
  onSelectRef.current = onSelectFlight;
  const onHighlightRef = useRef(onHighlightFlight);
  onHighlightRef.current = onHighlightFlight;

  const { lat, lon, label, radiusKm } = reference;

  const syncMarkers = useCallback(
    (currentFlights: FlightWithDistance[], currentHighlight: string | null, currentUnits: UserSettings['units']) => {
      const map = mapRef.current;
      const maplibre = maplibreRef.current;
      if (!map || !maplibre) return;

      const existing = markersRef.current;
      const seen = new Set<string>();

      const stateClasses: Record<MarkerState, string> = {
        normal: styles.markerNormal,
        ground: styles.markerGround,
        emergency: styles.markerEmergency,
        stale: styles.markerStale,
      };

      for (const flight of currentFlights) {
        const key = flight.hex;
        seen.add(key);

        let record = existing.get(key);
        if (!record) {
          const host = document.createElement('div');
          host.className = styles.markerHost;

          const button = document.createElement('button');
          button.type = 'button';
          button.className = styles.markerBtn;

          const ring = document.createElement('span');
          ring.className = styles.markerRing;
          ring.innerHTML = PLANE_SVG;
          button.appendChild(ring);
          host.appendChild(button);

          // Keep a small play-safe wrapper around the captured key; flight data is read
          // from the latest record so re-polled positions/labels stay current.
          const markerKey = key;
          button.addEventListener('click', (event) => {
            event.stopPropagation();
            const current = markersRef.current.get(markerKey);
            if (current) onSelectRef.current(current.flight);
          });
          const setHighlight = (active: boolean) => {
            const current = markersRef.current.get(markerKey);
            if (current) onHighlightRef.current(active ? current.flight.hex : null);
          };
          button.addEventListener('pointerenter', () => setHighlight(true));
          button.addEventListener('pointerleave', () => setHighlight(false));
          button.addEventListener('focus', () => setHighlight(true));
          button.addEventListener('blur', () => setHighlight(false));

          const marker = new maplibre.Marker({ element: host, anchor: 'center' })
            .setLngLat([flight.lon, flight.lat])
            .addTo(map);

          record = {
            marker,
            host,
            button,
            flight,
            lng: flight.lon,
            lat: flight.lat,
            signature: '',
          };
          existing.set(key, record);
        }

        record.flight = flight;

        if (record.lng !== flight.lon || record.lat !== flight.lat) {
          record.marker.setLngLat([flight.lon, flight.lat]);
          record.lng = flight.lon;
          record.lat = flight.lat;
        }

        const markerState = markerStateFor(flight);
        const selected = currentHighlight === flight.hex;
        const track = Number.isFinite(flight.trackDeg) ? (flight.trackDeg as number) : 0;
        const ariaLabel = buildMarkerLabel(flight, currentUnits);
        const signature = `${markerState}|${selected ? '1' : '0'}|${track}|${ariaLabel}`;
        if (record.signature !== signature) {
          record.button.className = [
            styles.markerBtn,
            stateClasses[markerState],
            selected ? styles.markerSelected : '',
          ]
            .filter(Boolean)
            .join(' ');
          record.button.style.setProperty('--track', `${track}deg`);
          record.button.setAttribute('aria-label', ariaLabel);
          record.button.title = ariaLabel;
          record.host.style.zIndex = selected ? '3' : '';
          record.signature = signature;
        }
      }

      for (const [key, record] of existing) {
        if (!seen.has(key)) {
          record.marker.remove();
          existing.delete(key);
        }
      }

      // If the highlighted flight disappeared (new radius, new poll), clear the highlight.
      if (currentHighlight && !seen.has(currentHighlight)) {
        onHighlightRef.current(null);
      }
    },
    [],
  );

  // Initialise the map once (dynamic import keeps MapLibre out of SSR).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let cancelled = false;
    let loadTimeout = 0;
    let resizeObserver: ResizeObserver | null = null;
    let mapInstance: MapLibreMap | null = null;
    let loaded = false;
    let failed = false;

    const clearLoadTimeout = () => {
      if (loadTimeout) {
        window.clearTimeout(loadTimeout);
        loadTimeout = 0;
      }
    };

    const init = async () => {
      setStatus('loading');
      try {
        const maplibre = await import('maplibre-gl');
        if (cancelled || !containerRef.current) return;
        maplibreRef.current = maplibre;
        const workerAssetUrl = resolveWorkerAssetUrl();
        if (workerAssetUrl) {
          maplibre.setWorkerUrl(workerAssetUrl);
        }

        const initialReference = referenceRef.current;
        let instance: MapLibreMap;
        try {
          instance = new maplibre.Map({
            container,
            style: MAP_STYLE_URL,
            center: [initialReference.lon, initialReference.lat],
            zoom: 10,
            minZoom: 2,
            maxZoom: 16,
            attributionControl: false,
            dragRotate: false,
            pitchWithRotate: false,
            touchPitch: false,
            fadeDuration: 120,
          });
        } catch {
          maplibreRef.current = null;
          if (!cancelled) setStatus('error');
          return;
        }

        mapInstance = instance;
        mapRef.current = instance;
        firstFitRef.current = true;

        instance.addControl(new maplibre.AttributionControl({ compact: true }), 'bottom-right');
        instance.addControl(
          new maplibre.NavigationControl({ showCompass: false, visualizePitch: false }),
          'top-right',
        );

        // Non-interactive reference pin (plain div, not a button).
        const referenceElement = document.createElement('div');
        referenceElement.className = styles.referenceMarker;
        referenceElement.setAttribute('aria-hidden', 'true');
        const referenceDot = document.createElement('span');
        referenceDot.className = styles.referenceDot;
        referenceElement.appendChild(referenceDot);
        referenceMarkerRef.current = new maplibre.Marker({
          element: referenceElement,
          anchor: 'center',
        })
          .setLngLat([initialReference.lon, initialReference.lat])
          .addTo(instance);

        instance.on('error', (event: unknown) => {
          if (cancelled || loaded) return;
          const hasSourceId =
            typeof event === 'object' &&
            event !== null &&
            'sourceId' in event &&
            Boolean((event as { sourceId?: unknown }).sourceId);
          // Style load failures have no sourceId; tile hiccups inside a source are non-fatal.
          if (!hasSourceId) {
            failed = true;
            clearLoadTimeout();
            setStatus('error');
          }
        });

        instance.on('load', () => {
          if (cancelled || failed || !mapRef.current) return;
          try {
            const currentReference = referenceRef.current;
            if (!instance.getSource(CIRCLE_SOURCE_ID)) {
              instance.addSource(CIRCLE_SOURCE_ID, {
                type: 'geojson',
                data: buildRadiusCircle(
                  currentReference.lat,
                  currentReference.lon,
                  currentReference.radiusKm,
                  RADIUS_CIRCLE_STEPS,
                ),
              });
            }
            if (!instance.getLayer(CIRCLE_FILL_LAYER_ID)) {
              instance.addLayer({
                id: CIRCLE_FILL_LAYER_ID,
                type: 'fill',
                source: CIRCLE_SOURCE_ID,
                paint: {
                  'fill-color': '#63d2ff',
                  'fill-opacity': 0.07,
                },
              });
            }
            if (!instance.getLayer(CIRCLE_LINE_LAYER_ID)) {
              instance.addLayer({
                id: CIRCLE_LINE_LAYER_ID,
                type: 'line',
                source: CIRCLE_SOURCE_ID,
                paint: {
                  'line-color': '#63d2ff',
                  'line-opacity': 0.68,
                  'line-width': 1.5,
                },
              });
            }
          } catch {
            failed = true;
            clearLoadTimeout();
            setStatus('error');
            return;
          }

          loaded = true;
          clearLoadTimeout();
          setStatus('ready');
        });

        loadTimeout = window.setTimeout(() => {
          if (cancelled || loaded) return;
          setStatus('error');
        }, MAP_LOAD_TIMEOUT_MS);

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (cancelled) return;
            mapRef.current?.resize();
          });
          resizeObserver.observe(container);
        }
      } catch {
        maplibreRef.current = null;
        if (!cancelled) setStatus('error');
      }
    };

    void init();

    return () => {
      cancelled = true;
      clearLoadTimeout();
      resizeObserver?.disconnect();
      resizeObserver = null;

      for (const record of markersRef.current.values()) {
        try {
          record.marker.remove();
        } catch {
          // ignore cleanup errors
        }
      }
      markersRef.current.clear();

      try {
        referenceMarkerRef.current?.remove();
      } catch {
        // ignore cleanup errors
      }
      referenceMarkerRef.current = null;

      const activeMap = mapRef.current ?? mapInstance;
      if (activeMap) {
        try {
          activeMap.remove();
        } catch {
          // ignore cleanup errors
        }
      }
      mapRef.current = null;
      mapInstance = null;
      maplibreRef.current = null;
      firstFitRef.current = true;
    };
  }, []);

  // Circle polygon, reference pin and camera framing follow reference/radius.
  useEffect(() => {
    if (status !== 'ready') return;
    const map = mapRef.current;
    const maplibre = maplibreRef.current;
    if (!map || !maplibre) return;

    const circle = buildRadiusCircle(lat, lon, radiusKm, RADIUS_CIRCLE_STEPS);
    const source = map.getSource(CIRCLE_SOURCE_ID) as GeoJSONSource | undefined;
    if (source) {
      source.setData(circle);
    }
    referenceMarkerRef.current?.setLngLat([lon, lat]);

    const ring = circle.features[0]?.geometry.coordinates[0] ?? [];
    const bounds = new maplibre.LngLatBounds();
    if (ring.length > 0) {
      for (const coordinate of ring) {
        bounds.extend(coordinate as [number, number]);
      }
    } else {
      bounds.extend([lon, lat]);
    }

    const container = containerRef.current;
    const width = container?.clientWidth || 320;
    const height = container?.clientHeight || 320;
    const padding = Math.max(28, Math.min(56, Math.round(Math.min(width, height) * 0.1)));
    const firstFit = firstFitRef.current;
    firstFitRef.current = false;
    const duration = firstFit || prefersReducedMotion() ? 0 : 600;

    map.fitBounds(bounds, {
      padding,
      maxZoom: 14,
      duration,
    });
  }, [status, lat, lon, radiusKm]);

  // Reconcile aircraft markers whenever flights, highlights or units change.
  useEffect(() => {
    if (status !== 'ready') return;
    syncMarkers(flights, highlightHex, units);
  }, [status, flights, highlightHex, units, syncMarkers]);

  const showHint = status === 'ready' && flights.length > 0;

  return (
    <div className={styles.mapWrap} data-map-status={status}>
      <div
        ref={containerRef}
        className={styles.mapCanvas}
        role="region"
        aria-label={`Live map of aircraft within ${radiusKm} km of ${label}. The flight list below is an accessible alternative.`}
      />

      {status === 'loading' && (
        <div className={styles.mapLoading} role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading map…</span>
        </div>
      )}

      {status === 'error' && (
        <div className={styles.mapFallback} role="alert">
          <span className={styles.fallbackIcon} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="26"
              height="26"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5Z" />
              <path d="M9 4v13.5M15 6.5V20" />
            </svg>
          </span>
          <strong>Map unavailable</strong>
          <span>Map tiles couldn&apos;t be loaded. The flight list still works.</span>
        </div>
      )}

      {showHint && (
        <div className={styles.mapHint} aria-hidden="true">
          Tap a plane to open its flight
        </div>
      )}
    </div>
  );
}
