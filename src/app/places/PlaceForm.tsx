'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import {
  RADIUS_DEFAULT_KM,
  RADIUS_MAX_KM,
  RADIUS_MIN_KM,
  RADIUS_PRESETS_KM,
} from '@/lib/constants';
import { addPlace, clampRadius, updatePlace } from '@/lib/client/store';
import type { PlaceResult, Reference, SavedPlace } from '@/lib/types';
import { CloseIcon, CompassIcon, LocateIcon, SearchIcon } from './icons';
import {
  formatCoordinateInput,
  formatCoordinates,
  parseCoordinate,
  parsePlacesSearchResponse,
  scrollElementBelowHeader,
} from './utils';
import styles from './places.module.css';

export interface PlaceFormSavedResult {
  id: string;
  label: string;
  mode: 'add' | 'edit';
}

export interface PlaceFormProps {
  mode: 'add' | 'edit';
  place: SavedPlace | null;
  reference: Reference;
  /** Changing this value re-focuses the form (used when "Add a place" is pressed again). */
  focusSignal: number;
  onSaved: (result: PlaceFormSavedResult) => void;
  onCancel: () => void;
}

type FieldName = 'label' | 'lat' | 'lon' | 'radiusKm';
type FieldErrors = Partial<Record<FieldName, string>>;
type Notice = { kind: 'status' | 'error'; text: string };

const FIELD_ORDER: FieldName[] = ['label', 'lat', 'lon', 'radiusKm'];

export function PlaceForm({
  mode,
  place,
  reference,
  focusSignal,
  onSaved,
  onCancel,
}: PlaceFormProps) {
  const isEdit = mode === 'edit' && place !== null;

  const [label, setLabel] = useState(() => (isEdit && place ? place.label : ''));
  const [latInput, setLatInput] = useState(() =>
    isEdit && place ? formatCoordinateInput(place.lat) : '',
  );
  const [lonInput, setLonInput] = useState(() =>
    isEdit && place ? formatCoordinateInput(place.lon) : '',
  );
  const [radiusKm, setRadiusKm] = useState(() =>
    isEdit && place ? place.radiusKm : RADIUS_DEFAULT_KM,
  );

  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [locating, setLocating] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PlaceResult[]>([]);
  const [searchAttribution, setSearchAttribution] = useState('');
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [searchStatus, setSearchStatus] = useState('');
  const [searchError, setSearchError] = useState('');
  const searchAbortRef = useRef<AbortController | null>(null);

  const cardRef = useRef<HTMLElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const latRef = useRef<HTMLInputElement>(null);
  const lonRef = useRef<HTMLInputElement>(null);
  const radiusRef = useRef<HTMLInputElement>(null);

  // Abort an in-flight place search when the form unmounts.
  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  // Bring a freshly opened (or re-requested) form into view and focus the first field.
  useEffect(() => {
    const node = cardRef.current;
    if (node) scrollElementBelowHeader(node);
    labelRef.current?.focus({ preventScroll: true });
  }, [focusSignal]);

  function clearError(field: FieldName) {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  /** Fills coordinates (and the label when it is blank or a fallback is supplied). */
  function fillCoordinates(lat: number, lon: number, fallbackLabel?: string) {
    setLatInput(formatCoordinateInput(lat));
    setLonInput(formatCoordinateInput(lon));
    setErrors((prev) => {
      if (!prev.lat && !prev.lon && !(fallbackLabel && prev.label)) return prev;
      const next = { ...prev };
      delete next.lat;
      delete next.lon;
      if (fallbackLabel) delete next.label;
      return next;
    });
    if (fallbackLabel) {
      setLabel((prev) => (prev.trim() ? prev : fallbackLabel.slice(0, 60)));
    }
  }

  function handleUseCurrentReference() {
    fillCoordinates(reference.lat, reference.lon, reference.label);
    setNotice({
      kind: 'status',
      text: `Coordinates filled from “${reference.label}”.`,
    });
  }

  function handleUseMyLocation() {
    setNotice(null);
    if (
      typeof navigator === 'undefined' ||
      !('geolocation' in navigator) ||
      !navigator.geolocation
    ) {
      setNotice({
        kind: 'error',
        text: 'Location is not available in this browser. Enter coordinates manually instead.',
      });
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          lat < -90 ||
          lat > 90 ||
          lon < -180 ||
          lon > 180
        ) {
          setNotice({
            kind: 'error',
            text: 'Your device returned an unusable location. Enter coordinates manually instead.',
          });
          return;
        }
        fillCoordinates(lat, lon, 'My location');
        setNotice({
          kind: 'status',
          text: `Location found (${formatCoordinates(lat, lon)}). Coordinates filled in.`,
        });
      },
      (error) => {
        setLocating(false);
        let text: string;
        switch (error.code) {
          case 1: // PERMISSION_DENIED
            text =
              'Location permission was denied. Allow location access in your browser settings, or enter coordinates manually.';
            break;
          case 2: // POSITION_UNAVAILABLE
            text =
              'Your location could not be determined right now. Try again or enter coordinates manually.';
            break;
          case 3: // TIMEOUT
            text = 'Finding your location timed out. Try again or enter coordinates manually.';
            break;
          default:
            text = 'Could not get your location. Enter coordinates manually instead.';
        }
        setNotice({ kind: 'error', text });
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searching) return;
    const query = searchQuery.trim();
    if (!query) {
      setSearchResults([]);
      setSearchAttribution('');
      setSearchStatus('');
      setSearchError('Enter a town, city or airport name to search.');
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setNotice(null);
    setSearching(true);
    setSearchError('');
    setSearchStatus('');
    setSearchResults([]);
    setSearchAttribution('');
    setSelectedResultId(null);

    try {
      const response = await fetch(`/api/places/search?q=${encodeURIComponent(query)}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (response.status === 429) {
        setSearchError('Too many place searches right now. Wait a moment and try again.');
        return;
      }
      if (response.status === 404) {
        setSearchError(
          'Place search is not available yet. Enter the coordinates manually instead.',
        );
        return;
      }
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        setSearchError(
          'Place search is temporarily unavailable. Try again shortly, or enter coordinates manually.',
        );
        return;
      }
      if (!response.ok) {
        setSearchError(
          'Place search could not be completed. Try again or enter coordinates manually.',
        );
        return;
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        if (!controller.signal.aborted) {
          setSearchError(
            'Place search returned an unexpected response. Enter coordinates manually instead.',
          );
        }
        return;
      }
      if (controller.signal.aborted) return;

      const parsed = parsePlacesSearchResponse(body);
      if (!parsed) {
        setSearchError(
          'Place search returned an unexpected response. Enter coordinates manually instead.',
        );
        return;
      }

      setSearchResults(parsed.results);
      setSearchAttribution(parsed.attribution);
      if (parsed.results.length === 0) {
        setSearchStatus(
          `No places found for “${query}”. Try another name or enter coordinates manually.`,
        );
      } else {
        setSearchStatus(
          `${parsed.results.length} ${parsed.results.length === 1 ? 'place' : 'places'} found for “${query}”. Choose one to fill the coordinates.`,
        );
      }
    } catch {
      if (controller.signal.aborted) return;
      setSearchError(
        'Could not reach the place search service. Check your connection or enter coordinates manually.',
      );
    } finally {
      if (searchAbortRef.current === controller) {
        searchAbortRef.current = null;
        setSearching(false);
      }
    }
  }

  function handlePickResult(result: PlaceResult) {
    setSelectedResultId(result.id);
    setNotice(null);
    fillCoordinates(result.lat, result.lon, result.label);
    setSearchError('');
    setSearchStatus(`Selected “${result.label}”. Coordinates filled in.`);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');

    const nextErrors: FieldErrors = {};
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      nextErrors.label = 'Give this place a name.';
    } else if (trimmedLabel.length > 60) {
      nextErrors.label = 'Keep the name to 60 characters or fewer.';
    }

    const lat = parseCoordinate(latInput, -90, 90);
    if (lat === null) {
      nextErrors.lat = 'Enter a latitude between -90 and 90.';
    }
    const lon = parseCoordinate(lonInput, -180, 180);
    if (lon === null) {
      nextErrors.lon = 'Enter a longitude between -180 and 180.';
    }
    if (!Number.isInteger(radiusKm) || radiusKm < RADIUS_MIN_KM || radiusKm > RADIUS_MAX_KM) {
      nextErrors.radiusKm = `Choose a radius between ${RADIUS_MIN_KM} and ${RADIUS_MAX_KM} km.`;
    }

    setErrors(nextErrors);

    if (lat === null || lon === null || nextErrors.label || nextErrors.radiusKm) {
      const fieldRefs: Record<FieldName, RefObject<HTMLInputElement | null>> = {
        label: labelRef,
        lat: latRef,
        lon: lonRef,
        radiusKm: radiusRef,
      };
      const firstInvalid = FIELD_ORDER.find((field) => nextErrors[field]);
      if (firstInvalid) fieldRefs[firstInvalid].current?.focus();
      return;
    }

    try {
      if (mode === 'edit') {
        if (!place) return;
        updatePlace(place.id, {
          label: trimmedLabel,
          lat,
          lon,
          radiusKm,
        });
        onSaved({ id: place.id, label: trimmedLabel, mode: 'edit' });
      } else {
        const created = addPlace({ label: trimmedLabel, lat, lon, radiusKm });
        onSaved({ id: created.id, label: created.label, mode: 'add' });
      }
    } catch (error) {
      setFormError(
        error instanceof Error && error.message
          ? error.message
          : 'Could not save this place. Please try again.',
      );
    }
  }

  return (
    <section
      ref={cardRef}
      id="place-form-card"
      className={`card ${styles.formCard}`}
      aria-labelledby="place-form-title"
    >
      <div className={styles.formHeader}>
        <div>
          <h2 id="place-form-title" className={styles.formTitle}>
            {isEdit ? 'Edit place' : 'Add a place'}
          </h2>
          <p className={styles.formSubtitle}>
            {isEdit && place
              ? `Update “${place.label}”.`
              : 'Pick a centre point and a radius for nearby flights.'}
          </p>
        </div>
        <button
          type="button"
          className={`iconBtn ${styles.closeBtn}`}
          onClick={onCancel}
          aria-label="Close form"
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <form
        className={styles.searchForm}
        onSubmit={handleSearch}
        role="search"
        aria-label="Search for a place to fill in coordinates"
      >
        <label htmlFor="place-search" className="label">
          Search a place
        </label>
        <div className={styles.searchRow}>
          <input
            id="place-search"
            name="place-search"
            type="search"
            className={`input ${styles.searchInput}`}
            placeholder="City, town or airport"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              if (searchError) setSearchError('');
            }}
            autoComplete="off"
            enterKeyHint="search"
          />
          <button
            type="submit"
            className={`btn ${styles.searchBtn}`}
            disabled={searching}
            aria-busy={searching || undefined}
          >
            {searching ? (
              <span className={`spinner ${styles.btnSpinner}`} aria-hidden="true" />
            ) : (
              <SearchIcon size={16} />
            )}
            {searching ? 'Searching' : 'Search'}
          </button>
        </div>

        <div className={styles.feedback}>
          <div role="status" aria-live="polite" className={styles.notice}>
            {searching ? 'Searching for places…' : searchStatus}
          </div>
          <div role="alert" className={styles.noticeError}>
            {searchError}
          </div>
        </div>

        {searchResults.length > 0 && (
          <div className={styles.resultsWrap}>
            <ul className={styles.results} aria-label="Place search results">
              {searchResults.map((result) => {
                const selected = selectedResultId === result.id;
                const meta = [result.type, result.name !== result.label ? result.name : null]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <li key={result.id}>
                    <button
                      type="button"
                      className={styles.resultBtn}
                      aria-pressed={selected}
                      onClick={() => handlePickResult(result)}
                    >
                      <span className={styles.resultText}>
                        <span className={styles.resultLabel}>{result.label}</span>
                        {meta && <span className={styles.resultMeta}>{meta}</span>}
                      </span>
                      {selected && (
                        <span className={styles.resultSelected} aria-hidden="true">
                          Selected
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            {searchAttribution && <p className={styles.attribution}>{searchAttribution}</p>}
          </div>
        )}
      </form>

      <form className={styles.placeForm} onSubmit={handleSubmit} noValidate>
        <div className="field">
          <div className={styles.labelRow}>
            <label htmlFor="place-label" className="label">
              Name
            </label>
            <span className={styles.counter} aria-hidden="true">
              {label.length}/60
            </span>
          </div>
          <input
            ref={labelRef}
            id="place-label"
            name="label"
            type="text"
            className={`input ${errors.label ? styles.inputInvalid : ''}`}
            value={label}
            onChange={(event) => {
              setLabel(event.target.value);
              clearError('label');
            }}
            maxLength={60}
            placeholder="e.g. Home, Work, Hamburg"
            autoComplete="off"
            required
            aria-invalid={errors.label ? true : undefined}
            aria-describedby={errors.label ? 'place-label-error' : undefined}
          />
          {errors.label && (
            <p id="place-label-error" className={styles.errorText}>
              {errors.label}
            </p>
          )}
        </div>

        <div className={styles.coordGrid}>
          <div className="field">
            <label htmlFor="place-lat" className="label">
              Latitude
            </label>
            <input
              ref={latRef}
              id="place-lat"
              name="lat"
              type="number"
              inputMode="decimal"
              step="any"
              min={-90}
              max={90}
              className={`input ${styles.coordInput} ${errors.lat ? styles.inputInvalid : ''}`}
              value={latInput}
              onChange={(event) => {
                setLatInput(event.target.value);
                clearError('lat');
              }}
              placeholder="52.5200"
              autoComplete="off"
              required
              aria-invalid={errors.lat ? true : undefined}
              aria-describedby={errors.lat ? 'place-lat-error' : undefined}
            />
            {errors.lat && (
              <p id="place-lat-error" className={styles.errorText}>
                {errors.lat}
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor="place-lon" className="label">
              Longitude
            </label>
            <input
              ref={lonRef}
              id="place-lon"
              name="lon"
              type="number"
              inputMode="decimal"
              step="any"
              min={-180}
              max={180}
              className={`input ${styles.coordInput} ${errors.lon ? styles.inputInvalid : ''}`}
              value={lonInput}
              onChange={(event) => {
                setLonInput(event.target.value);
                clearError('lon');
              }}
              placeholder="13.4050"
              autoComplete="off"
              required
              aria-invalid={errors.lon ? true : undefined}
              aria-describedby={errors.lon ? 'place-lon-error' : undefined}
            />
            {errors.lon && (
              <p id="place-lon-error" className={styles.errorText}>
                {errors.lon}
              </p>
            )}
          </div>
        </div>

        <fieldset className={styles.quickFill}>
          <legend className={styles.legend}>Quick fill</legend>
          <div className={styles.quickButtons}>
            <button
              type="button"
              className={`btn ${styles.quickBtn}`}
              onClick={handleUseMyLocation}
              disabled={locating}
              aria-busy={locating || undefined}
            >
              {locating ? (
                <span className={`spinner ${styles.btnSpinner}`} aria-hidden="true" />
              ) : (
                <LocateIcon size={17} />
              )}
              {locating ? 'Finding your location…' : 'Use my location'}
            </button>
            <button
              type="button"
              className={`btn ${styles.quickBtn}`}
              onClick={handleUseCurrentReference}
            >
              <CompassIcon size={17} />
              Use current reference
            </button>
          </div>
          <p className={styles.hint}>Current reference: {reference.label}</p>
          <div className={styles.feedback}>
            <div role="status" aria-live="polite" className={styles.notice}>
              {locating
                ? 'Finding your location…'
                : notice?.kind === 'status'
                  ? notice.text
                  : ''}
            </div>
            <div role="alert" className={styles.noticeError}>
              {notice?.kind === 'error' ? notice.text : ''}
            </div>
          </div>
        </fieldset>

        <fieldset className={styles.radiusGroup}>
          <legend className={styles.legend}>Radius</legend>
          <div className={styles.presets}>
            {RADIUS_PRESETS_KM.map((preset) => (
              <label key={preset} className={styles.preset}>
                <input
                  type="radio"
                  name="place-radius-preset"
                  value={preset}
                  checked={radiusKm === preset}
                  onChange={() => {
                    setRadiusKm(preset);
                    clearError('radiusKm');
                  }}
                  className={styles.presetInput}
                />
                <span className={styles.presetPill}>{preset} km</span>
              </label>
            ))}
          </div>
          <div className={styles.sliderHeader}>
            <label htmlFor="place-radius" className="label">
              Fine tune
            </label>
            <output htmlFor="place-radius" className={styles.radiusValue}>
              {radiusKm} km
            </output>
          </div>
          <input
            ref={radiusRef}
            id="place-radius"
            name="radiusKm"
            type="range"
            min={RADIUS_MIN_KM}
            max={RADIUS_MAX_KM}
            step={1}
            value={radiusKm}
            onChange={(event) => {
              setRadiusKm(clampRadius(Number(event.target.value)));
              clearError('radiusKm');
            }}
            className={styles.slider}
            aria-valuetext={`${radiusKm} kilometres`}
            aria-invalid={errors.radiusKm ? true : undefined}
            aria-describedby={errors.radiusKm ? 'place-radius-error' : undefined}
          />
          {errors.radiusKm && (
            <p id="place-radius-error" className={styles.errorText}>
              {errors.radiusKm}
            </p>
          )}
          <p className={styles.hint}>
            Flights within {radiusKm} km of this place are included in Nearby.
          </p>
        </fieldset>

        {formError && (
          <p role="alert" className={styles.formError}>
            {formError}
          </p>
        )}

        <div className={styles.formActions}>
          <button type="button" className={`btn ${styles.formBtn}`} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className={`btn btnPrimary ${styles.formBtn}`}>
            {isEdit ? 'Save changes' : 'Save place'}
          </button>
        </div>
      </form>
    </section>
  );
}
