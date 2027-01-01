'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import AircraftViewer from '@/components/viewer/AircraftViewer';
import { resolveAircraftModel } from '@/lib/aircraft/model';
import {
  compassPoint,
  flightDisplayName,
  flightPrimaryLabel,
  formatAge,
  formatAltitude,
  formatDate,
  formatHeading,
  formatKm,
  formatSpeed,
  formatTime,
  formatVerticalRate,
} from '@/lib/format';
import type {
  AirportRef,
  Attribution,
  FeedInfo,
  FeedState,
  Flight,
  HistoryEntry,
  Reference,
  UserSettings,
} from '@/lib/types';
import { BackToNearby } from './BackToNearby';
import { ShareButton } from './ShareButton';
import styles from './FlightDetail.module.css';

export type ArchiveReason = 'not-found' | 'unavailable';

export interface FlightDetailViewProps {
  flight: Flight;
  mode: 'live' | 'archived';
  archive: { entry: HistoryEntry; reason: ArchiveReason } | null;
  liveMeta: { generatedAt: string; feed: FeedInfo; attribution: Attribution[] } | null;
  failureMessage?: string | null;
  settings: UserSettings;
  reference: Reference;
  callsignParam: string | null;
  updating: boolean;
  refreshFailed: boolean;
}

/* ------------------------------- Helpers -------------------------------- */

const FEED_STATE_LABEL: Record<FeedState, string> = {
  live: 'Live',
  degraded: 'Degraded',
  stale: 'Stale',
  unavailable: 'Unavailable',
};

function headingDelta(a: number, b: number): number {
  const delta = Math.abs(a - b) % 360;
  return delta > 180 ? 360 - delta : delta;
}

function isActiveEmergency(emergency: string | null): boolean {
  if (!emergency) return false;
  const value = emergency.trim().toLowerCase();
  return value.length > 0 && value !== 'none' && value !== '0' && value !== 'false' && value !== 'unknown';
}

function buildSubtitle(flight: Flight, primaryLabel: string): string | null {
  const parts: string[] = [];
  const hasFlightIdentity = Boolean(flight.callsign || flight.flightNumber || flight.airline);
  const displayName = flightDisplayName(flight);
  if (hasFlightIdentity && displayName && displayName !== primaryLabel) parts.push(displayName);
  if (flight.airline && flight.airline !== primaryLabel && !parts.includes(flight.airline)) {
    parts.push(flight.airline);
  }
  if (
    flight.operator &&
    flight.operator !== flight.airline &&
    flight.operator !== primaryLabel &&
    !parts.includes(flight.operator)
  ) {
    parts.push(flight.operator);
  }
  const typeText =
    flight.typeName && flight.typeCode
      ? `${flight.typeName} (${flight.typeCode})`
      : flight.typeName ?? flight.typeCode;
  if (typeText && !parts.includes(typeText)) parts.push(typeText);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function trackLabel(trackDeg: number | null): string {
  if (trackDeg === null || !Number.isFinite(trackDeg)) return '—';
  return `${formatHeading(trackDeg)} ${compassPoint(trackDeg)}`.trim();
}

/* --------------------------- Small presentational ------------------------ */

interface StatProps {
  label: string;
  value: string;
  sub?: string | null;
  mono?: boolean;
  tone?: 'danger' | 'warn';
}

function Stat({ label, value, sub, mono = false, tone }: StatProps) {
  const toneClass = tone === 'danger' ? styles.statDanger : tone === 'warn' ? styles.statWarn : '';
  return (
    <div className={`${styles.stat} ${toneClass}`}>
      <dt>{label}</dt>
      <dd>
        <span className={`${styles.statValue} ${mono ? styles.statValueMono : ''}`}>{value}</span>
        {sub ? <span className={styles.statSub}>{sub}</span> : null}
      </dd>
    </div>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string | null }) {
  return (
    <div className={styles.fact}>
      <span className={styles.factLabel}>{label}</span>
      <span className={styles.factValue}>{value}</span>
      {sub ? <span className={styles.factSub}>{sub}</span> : null}
    </div>
  );
}

function AirportBlock({ role, airport }: { role: 'Origin' | 'Destination'; airport: AirportRef | null }) {
  if (!airport) {
    return (
      <div className={styles.airport}>
        <span className={styles.airportRole}>{role}</span>
        <span className={styles.airportCode}>—</span>
        <span className={styles.airportName}>{role} unknown</span>
      </div>
    );
  }
  const place = [airport.municipality, airport.country].filter(Boolean).join(', ');
  const primaryCode = airport.iata ?? airport.icao ?? '—';
  const secondaryCode = airport.iata && airport.icao ? airport.icao : null;
  return (
    <div className={styles.airport}>
      <span className={styles.airportRole}>{role}</span>
      <span className={styles.airportCodes}>
        <span className={styles.airportCode}>{primaryCode}</span>
        {secondaryCode ? <span className={styles.airportIcao}>{secondaryCode}</span> : null}
      </span>
      <span className={styles.airportName}>{airport.name || 'Airport name unavailable'}</span>
      {place ? <span className={styles.airportPlace}>{place}</span> : null}
    </div>
  );
}

const BannerInfoIcon = (
  <svg
    className={styles.bannerIcon}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <path d="M12 7.5h.01" />
  </svg>
);

const EmergencyIcon = (
  <svg
    className={styles.bannerIcon}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 3 2.8 19.2A1.4 1.4 0 0 0 4 21.3h16a1.4 1.4 0 0 0 1.2-2.1L12 3Z" />
    <path d="M12 9.5v4.5" />
    <path d="M12 17.2h.01" />
  </svg>
);

/* --------------------------------- View ---------------------------------- */

export function FlightDetailView({
  flight,
  mode,
  archive,
  liveMeta,
  failureMessage,
  settings,
  reference,
  callsignParam,
  updating,
  refreshFailed,
}: FlightDetailViewProps) {
  const { units, timeMode, viewerAutoRotate } = settings;
  const archivedEntry = mode === 'archived' && archive ? archive.entry : null;

  const primaryLabel = flightPrimaryLabel(flight);
  const subtitle = buildSubtitle(flight, primaryLabel);
  const model = resolveAircraftModel({
    typeCode: flight.typeCode,
    callsign: flight.callsign ?? callsignParam,
    operator: flight.operator ?? flight.airline,
    registration: flight.registration,
  });

  const emergencyActive = isActiveEmergency(flight.emergency);
  const emergencyValue = flight.emergency?.trim() ?? '';
  const isStale =
    mode === 'live' &&
    (flight.stale ||
      liveMeta?.feed.state === 'stale' ||
      liveMeta?.feed.state === 'unavailable');

  const hex = flight.hex.toLowerCase();

  // Distance / bearing: live comes from the API response; archived comes from the saved history entry.
  const distanceKm = archivedEntry
    ? archivedEntry.distanceKm
    : typeof flight.distanceKm === 'number' && Number.isFinite(flight.distanceKm)
      ? flight.distanceKm
      : null;
  const bearingDeg =
    typeof flight.bearingDeg === 'number' && Number.isFinite(flight.bearingDeg)
      ? flight.bearingDeg
      : null;
  const distanceFromLabel = archivedEntry
    ? archivedEntry.referenceLabel ?? 'your reference point'
    : reference.source !== 'demo'
      ? reference.label
      : 'your reference point';

  // Telemetry derived values.
  const altitudeSubParts: string[] = [];
  if (flight.altitudeSource) altitudeSubParts.push(flight.altitudeSource);
  if (flight.altitudeGeometricFt !== null && flight.altitudeSource !== 'geometric') {
    altitudeSubParts.push(`geometric ${formatAltitude(flight.altitudeGeometricFt, units)}`);
  }
  const altitudeSub = altitudeSubParts.length > 0 ? altitudeSubParts.join(' · ') : null;

  const showHeading =
    flight.headingDeg !== null &&
    Number.isFinite(flight.headingDeg) &&
    (flight.trackDeg === null || headingDelta(flight.headingDeg, flight.trackDeg) >= 1);

  const airlineText =
    flight.airline && flight.airlineIata
      ? `${flight.airline} (${flight.airlineIata})`
      : flight.airline ?? flight.airlineIata ?? '—';

  const hasRoute = Boolean(flight.origin || flight.destination);
  const isLikelyRoute = flight.routeSource === 'callsign-lookup';

  const shareCallsign = (flight.callsign ?? callsignParam ?? '').trim().toUpperCase() || null;
  const shareTitle = `${primaryLabel} · Flightsie`;
  const shareHeadline = subtitle ? `${primaryLabel} — ${subtitle}` : primaryLabel;
  const shareText =
    mode === 'archived'
      ? `${shareHeadline}. Archived flight snapshot on Flightsie.`
      : `${shareHeadline}. Track this flight live on Flightsie.`;

  /* ------------------------------ Banners ------------------------------ */

  let banner: ReactNode = null;
  if (mode === 'archived' && archive) {
    const recordedAt = formatDate(archive.entry.lastViewedAt, timeMode);
    if (archive.reason === 'not-found') {
      banner = (
        <div className={`${styles.banner} ${styles.bannerArchived}`} role="status">
          {BannerInfoIcon}
          <span>
            <strong>Flight ended</strong> — showing your saved snapshot from {recordedAt}.
          </span>
        </div>
      );
    } else {
      banner = (
        <div className={`${styles.banner} ${styles.bannerWarn}`} role="status">
          {BannerInfoIcon}
          <span>
            <strong>Archived snapshot — live feed unavailable.</strong> Saved snapshot from{' '}
            {recordedAt}.
            {failureMessage ? (
              <span className={styles.bannerSub}>Feed message: {failureMessage}</span>
            ) : null}
          </span>
        </div>
      );
    }
  } else if (mode === 'live' && refreshFailed && liveMeta) {
    banner = (
      <div className={`${styles.banner} ${styles.bannerWarn}`} role="status">
        {BannerInfoIcon}
        <span>
          <strong>Live feed unavailable.</strong> Showing the last update received at{' '}
          {formatTime(liveMeta.generatedAt, timeMode)}. Retrying automatically.
        </span>
      </div>
    );
  }

  return (
    <div className={`page ${styles.detailPage}`}>
      <div className={styles.topBar}>
        <div className={styles.topBarRow}>
          <BackToNearby />
          <ShareButton
            hex={hex}
            callsign={shareCallsign}
            label={primaryLabel}
            shareTitle={shareTitle}
            shareText={shareText}
          />
        </div>
      </div>

      {banner}

      <header className={styles.hero}>
        <p className={styles.eyebrow}>{mode === 'archived' ? 'Flight detail · archive' : 'Flight detail'}</p>
        <h1 className={styles.title}>{primaryLabel}</h1>
        {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
        <div className={styles.metaRow}>
          <ul className={styles.badgeRow} aria-label="Flight status">
            {mode === 'archived' ? (
              <>
                <li>
                  <span className={`${styles.badge} ${styles.badgeArchived}`}>Archived</span>
                </li>
                {archive?.reason === 'not-found' ? (
                  <li>
                    <span className={`${styles.badge} ${styles.badgeEnded}`}>Ended</span>
                  </li>
                ) : null}
              </>
            ) : (
              <li>
                <span className={`${styles.badge} ${isStale ? styles.badgeStale : styles.badgeLive}`}>
                  <span className={styles.dot} aria-hidden="true" />
                  {isStale ? 'Stale' : 'Live'}
                </span>
              </li>
            )}
            {emergencyActive ? (
              <li>
                <span className={`${styles.badge} ${styles.badgeDanger}`}>Emergency</span>
              </li>
            ) : null}
          </ul>
          <div className={styles.metaItems}>
            {mode === 'live' && liveMeta ? (
              <>
                <span className={styles.meta}>
                  Data age <strong className={styles.metaStrong}>{formatAge(flight.ageSec)}</strong>
                </span>
                <span className={styles.meta}>
                  Updated at{' '}
                  <strong className={styles.metaStrong}>
                    {formatTime(liveMeta.generatedAt, timeMode)}
                  </strong>
                </span>
                {updating ? (
                  <span className={styles.updating}>
                    <span className={styles.updatingDot} aria-hidden="true" />
                    Updating…
                  </span>
                ) : null}
              </>
            ) : archive ? (
              <>
                <span className={styles.meta}>
                  Recorded at{' '}
                  <strong className={styles.metaStrong}>
                    {formatDate(archive.entry.lastViewedAt, timeMode)}
                  </strong>
                </span>
                {flight.sourceTime ? (
                  <span className={styles.meta}>
                    Last signal{' '}
                    <strong className={styles.metaStrong}>
                      {formatTime(flight.sourceTime, timeMode)}
                    </strong>
                  </span>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </header>

      {emergencyActive ? (
        <div className={`${styles.banner} ${styles.bannerDanger}`} role="alert">
          {EmergencyIcon}
          <span>
            <strong>Emergency reported:</strong> {emergencyValue}
            {flight.squawk ? ` · Squawk ${flight.squawk}` : ''}
          </span>
        </div>
      ) : null}

      {/* Hero: viewer left/main, identity summary right on desktop */}
      <div className={styles.heroGrid}>
        <section className={styles.viewerCard} aria-label="Aircraft model">
          <div className={styles.viewerStage}>
            <AircraftViewer
              typeCode={flight.typeCode}
              typeName={flight.typeName}
              callsign={flight.callsign ?? callsignParam}
              operator={flight.operator ?? flight.airline}
              registration={flight.registration}
              autoRotateDefault={viewerAutoRotate}
              className={styles.viewer}
            />
          </div>
          <div className={styles.modelContext}>
            <div className={styles.modelTitleRow}>
              <div>
                <p className={styles.modelEyebrow}>Aircraft model</p>
                <h2 className={styles.modelName}>{model.displayName}</h2>
              </div>
              <div className={styles.modelChips}>
                <span
                  className={`${styles.modelChip} ${
                    model.exact ? styles.modelChipExact : styles.modelChipRepresentative
                  }`}
                >
                  {model.exact ? 'Type-exact' : 'Representative'}
                </span>
                {model.livery ? (
                  <span className={`${styles.modelChip} ${styles.modelChipLivery}`}>
                    {model.livery.name} livery
                  </span>
                ) : null}
              </div>
            </div>
            {model.note ? <p className={styles.modelNote}>{model.note}</p> : null}
          </div>
        </section>

        <aside className={styles.summaryCard} aria-labelledby="summary-heading">
          <div className={styles.cardTitleRow}>
            <h2 id="summary-heading" className={styles.cardHeading}>
              At a glance
            </h2>
            <span className={styles.cardKicker}>
              {mode === 'archived' ? 'Archived snapshot' : 'Live position'}
            </span>
          </div>
          <div className={styles.factGrid}>
            <Fact label="Altitude" value={formatAltitude(flight.altitudeFt, units)} sub={altitudeSub} />
            <Fact label="Ground speed" value={formatSpeed(flight.groundSpeedKt, units)} />
            <Fact
              label="Distance"
              value={distanceKm !== null ? formatKm(distanceKm) : '—'}
              sub={
                distanceKm !== null
                  ? archivedEntry
                    ? `recorded from ${distanceFromLabel}`
                    : `from ${distanceFromLabel}`
                  : null
              }
            />
            <Fact
              label="Type"
              value={flight.typeCode ?? flight.typeName ?? '—'}
              sub={flight.typeCode && flight.typeName ? flight.typeName : null}
            />
          </div>
          <div className={styles.summaryFoot}>
            <Link href="/history" className={styles.linkAccent}>
              View history
            </Link>
            <Link href="/" className={styles.linkAccent}>
              Back to nearby
            </Link>
          </div>
        </aside>
      </div>

      {/* Info cards */}
      <div className={styles.cardsGrid}>
        <section className={`${styles.card} ${styles.spanFull}`} aria-labelledby="telemetry-heading">
          <div className={styles.cardHead}>
            <h2 id="telemetry-heading" className={styles.cardHeading}>
              Live telemetry
            </h2>
            <span className={styles.cardKicker}>
              {mode === 'archived'
                ? 'Values saved in your snapshot'
                : isStale
                  ? 'Stale — last reported values'
                  : 'Latest reported values'}
            </span>
          </div>
          <dl className={styles.statGrid}>
            <Stat
              label="Altitude"
              value={formatAltitude(flight.altitudeFt, units)}
              sub={altitudeSub}
            />
            <Stat label="Ground speed" value={formatSpeed(flight.groundSpeedKt, units)} />
            <Stat label="Track" value={trackLabel(flight.trackDeg)} />
            {showHeading ? (
              <Stat
                label="Heading"
                value={
                  flight.headingDeg !== null
                    ? `${formatHeading(flight.headingDeg)} ${compassPoint(flight.headingDeg)}`.trim()
                    : '—'
                }
              />
            ) : null}
            <Stat
              label="Vertical rate"
              value={formatVerticalRate(flight.verticalRateFpm, units)}
            />
            <Stat
              label="Squawk"
              value={flight.squawk ?? '—'}
              mono={Boolean(flight.squawk)}
              tone={emergencyActive ? 'danger' : undefined}
            />
            <Stat label="ICAO24" value={hex} mono />
            <Stat
              label="Registration"
              value={flight.registration ?? '—'}
              mono={Boolean(flight.registration)}
            />
            <Stat label="Type code" value={flight.typeCode ?? '—'} mono={Boolean(flight.typeCode)} />
            <Stat label="Category" value={flight.category ?? '—'} />
            <Stat label="Status" value={flight.onGround ? 'On ground' : 'Airborne'} />
            <Stat
              label="Data age"
              value={formatAge(flight.ageSec)}
              sub={mode === 'archived' ? 'at snapshot time' : undefined}
            />
            <Stat
              label="Source time"
              value={formatTime(flight.sourceTime, timeMode)}
              sub={mode === 'archived' ? 'last reported signal' : undefined}
            />
          </dl>
        </section>

        <section className={`${styles.card} ${styles.spanFull}`} aria-labelledby="route-heading">
          <div className={styles.cardHead}>
            <h2 id="route-heading" className={styles.cardHeading}>
              Route
            </h2>
            {isLikelyRoute && hasRoute ? (
              <span className={styles.routeBadge}>Likely route · callsign lookup</span>
            ) : null}
          </div>
          {hasRoute ? (
            <>
              <div className={styles.routeLegs}>
                <AirportBlock role="Origin" airport={flight.origin} />
                <span className={styles.routeArrow} aria-hidden="true">
                  →
                </span>
                <AirportBlock role="Destination" airport={flight.destination} />
              </div>
              {isLikelyRoute ? (
                <p className={styles.micro}>
                  Estimated by matching the callsign to a known route — this is not a confirmed
                  schedule.
                </p>
              ) : null}
              {!flight.origin || !flight.destination ? (
                <p className={styles.micro}>
                  Partial route — one airport is missing from the available data.
                </p>
              ) : null}
            </>
          ) : (
            <div className={styles.stateNote}>
              <p className={styles.stateNoteTitle}>Route information unavailable</p>
              <p className={styles.micro}>
                No origin or destination is known for this flight. Position and heading are never
                used to guess a route.
              </p>
            </div>
          )}
        </section>

        <section className={styles.card} aria-labelledby="distance-heading">
          <div className={styles.cardHead}>
            <h2 id="distance-heading" className={styles.cardHeading}>
              Distance
            </h2>
            {mode === 'archived' ? <span className={styles.cardKicker}>From saved snapshot</span> : null}
          </div>
          {distanceKm !== null ? (
            <>
              <div className={styles.distanceMain}>
                <span className={styles.bigValue}>{formatKm(distanceKm)}</span>
                {bearingDeg !== null ? (
                  <span className={styles.bearingChip}>
                    {formatHeading(bearingDeg)} {compassPoint(bearingDeg)}
                    <span className={styles.bearingWord}>bearing</span>
                  </span>
                ) : null}
              </div>
              <p className={styles.distanceCaption}>
                {archivedEntry
                  ? `Recorded from ${distanceFromLabel}`
                  : `From ${distanceFromLabel}`}
              </p>
              <p className={styles.micro}>
                {archivedEntry
                  ? 'Distance was measured from the reference point that was active when this snapshot was saved.'
                  : 'Distance and bearing are measured from your current reference point.'}
              </p>
            </>
          ) : archivedEntry ? (
            <div className={styles.stateNote}>
              <p className={styles.stateNoteTitle}>No distance recorded</p>
              <p className={styles.micro}>
                No distance was saved with this snapshot, so there’s nothing to show here.
              </p>
            </div>
          ) : (
            <div className={styles.stateNote}>
              <p className={styles.stateNoteTitle}>Distance unavailable</p>
              <p className={styles.micro}>
                No real reference location is set, so distance and bearing aren’t calculated. Set
                your location or pick a saved place on the Nearby page to measure from where you
                are.
              </p>
              <div>
                <Link href="/" className={styles.linkAccent}>
                  Set your location
                </Link>
              </div>
            </div>
          )}
        </section>

        <section className={styles.card} aria-labelledby="aircraft-heading">
          <div className={styles.cardHead}>
            <h2 id="aircraft-heading" className={styles.cardHeading}>
              Aircraft
            </h2>
          </div>
          <dl className={styles.statGrid}>
            <Stat
              label="Registration"
              value={flight.registration ?? '—'}
              mono={Boolean(flight.registration)}
            />
            <Stat label="Type code" value={flight.typeCode ?? '—'} mono={Boolean(flight.typeCode)} />
            <Stat label="Type name" value={flight.typeName ?? '—'} />
            <Stat label="Manufacturer" value={flight.manufacturer ?? '—'} />
            <Stat label="Operator" value={flight.operator ?? '—'} />
            <Stat label="Airline" value={airlineText} />
            <Stat label="ICAO24" value={hex} mono />
            <Stat label="Category" value={flight.category ?? '—'} />
          </dl>
        </section>

        <section className={`${styles.card} ${styles.spanFull}`} aria-labelledby="sources-heading">
          <div className={styles.cardHead}>
            <h2 id="sources-heading" className={styles.cardHeading}>
              Data &amp; sources
            </h2>
          </div>
          {mode === 'live' && liveMeta ? (
            <>
              <dl className={styles.statGrid}>
                <Stat
                  label="Feed state"
                  value={FEED_STATE_LABEL[liveMeta.feed.state] ?? liveMeta.feed.state}
                  tone={
                    liveMeta.feed.state === 'unavailable'
                      ? 'danger'
                      : liveMeta.feed.state === 'stale' || liveMeta.feed.state === 'degraded'
                        ? 'warn'
                        : undefined
                  }
                />
                <Stat label="Provider" value={liveMeta.feed.provider || '—'} />
                <Stat
                  label="Response generated"
                  value={formatDate(liveMeta.generatedAt, timeMode)}
                />
                {liveMeta.feed.lastSourceTime ? (
                  <Stat
                    label="Feed last source time"
                    value={formatTime(liveMeta.feed.lastSourceTime, timeMode)}
                  />
                ) : null}
                {liveMeta.feed.dataAgeSec !== null ? (
                  <Stat label="Feed data age" value={formatAge(liveMeta.feed.dataAgeSec)} />
                ) : null}
              </dl>
              {liveMeta.feed.message ? (
                <p className={styles.micro}>
                  <strong className={styles.metaStrong}>Feed message:</strong> {liveMeta.feed.message}
                </p>
              ) : null}
              {liveMeta.attribution.length > 0 ? (
                <div>
                  <p className={styles.sourcesLabel}>Attribution</p>
                  <ul className={styles.attributionList}>
                    {liveMeta.attribution.map((item, index) => (
                      <li key={`${item.name}-${index}`} className={styles.attributionItem}>
                        <a
                          className={styles.attributionLink}
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {item.name}
                        </a>
                        {item.note ? (
                          <span className={styles.attributionNote}>{item.note}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className={styles.micro}>No source attribution was provided with this response.</p>
              )}
            </>
          ) : (
            <>
              <dl className={styles.statGrid}>
                <Stat label="Source" value="Saved local snapshot" />
                {archive ? (
                  <Stat label="Recorded" value={formatDate(archive.entry.lastViewedAt, timeMode)} />
                ) : null}
                {archive ? (
                  <Stat
                    label="First viewed"
                    value={formatDate(archive.entry.firstViewedAt, timeMode)}
                  />
                ) : null}
                {archive ? (
                  <Stat label="Times viewed" value={String(archive.entry.viewCount)} />
                ) : null}
                <Stat
                  label="Live feed"
                  value={archive?.reason === 'not-found' ? 'Flight ended' : 'Unavailable'}
                  tone="warn"
                />
              </dl>
              {failureMessage ? (
                <p className={styles.micro}>
                  <strong className={styles.metaStrong}>Last feed message:</strong> {failureMessage}
                </p>
              ) : null}
              <p className={styles.micro}>
                This is a snapshot stored in this browser’s local history. Live provider attribution
                and feed details aren’t available for saved snapshots.
              </p>
            </>
          )}
          <p className={styles.disclaimer}>
            Not for operational or safety use. Coverage varies; some aircraft may not appear.
          </p>
        </section>
      </div>

      <nav className={styles.footerLinks} aria-label="Flight page links">
        <Link href="/" className={styles.linkAccent}>
          <span aria-hidden="true">←</span> Back to nearby
        </Link>
        <Link href="/history" className={styles.linkAccent}>
          View history
        </Link>
      </nav>
    </div>
  );
}
