import type { Metadata } from 'next';
import Link from 'next/link';
import styles from './about.module.css';

export const metadata: Metadata = {
  title: 'About, sources & privacy',
  description:
    'How Flightsie works, where its live flight data and map tiles come from, what the 3D models represent, and how location and history are handled.',
};

const sources = [
  {
    name: 'adsb.lol',
    role: 'Live aircraft positions',
    href: 'https://adsb.lol',
    note: 'Community-run ADS-B network. No API key is required for the current free stage; rate limits are dynamic and coverage depends on receivers on the ground.',
  },
  {
    name: 'adsbdb',
    role: 'Aircraft metadata & callsign route lookup',
    href: 'https://www.adsbdb.com',
    note: 'Maps the ICAO 24-bit address to registration, type and registered owner; callsign lookup suggests airline and likely origin/destination.',
  },
  {
    name: 'OpenFreeMap + OpenStreetMap',
    role: 'Map tiles and map data',
    href: 'https://openfreemap.org',
    note: 'Keyless vector tiles and styles rendered with MapLibre GL JS. Map data © OpenStreetMap contributors.',
  },
  {
    name: 'OpenStreetMap Nominatim',
    role: 'Place search',
    href: 'https://nominatim.openstreetmap.org',
    note: 'Server-proxied, explicit-submit search with caching. Search results are not stored as a history of what you typed.',
  },
  {
    name: 'Soaring Symbols + pics.avs.io',
    role: 'Real airline logos and tail designs',
    href: 'https://soaringsymbols.org',
    note: 'Carrier logos and tail artwork identify the operating airline on the 3D models. Marks remain the trademarks of their owners, imply no endorsement, and were rasterised from Soaring Symbols (plus pics.avs.io for Sky Express and SunExpress).',
  },
  {
    name: 'Free3D Blender Boeing models',
    role: 'Visual reference only',
    href: 'https://free3d.com/3d-models/blender-boeing',
    note: 'Public previews of the Blender 737-800, 787-8 and 747-400 listings were used to benchmark nose/fin proportions, discrete window rows, cockpit glazing and surface detail. No paid meshes, .blend files, textures or preview images are downloaded or redistributed — the runtime geometry is our own procedural code.',
  },
];

export default function AboutPage() {
  return (
    <div className={`page ${styles.page}`}>
      <header className={styles.hero}>
        <span className="eyebrow">About Flightsie</span>
        <h1 className="displayTitle">
          The sky overhead,
          <br />
          <span className={styles.heroAccent}>up close.</span>
        </h1>
        <p className="lede">
          Flightsie shows aircraft broadcasting within your chosen radius around a reference point, opens a live flight page,
          and lets you spin a 3D aircraft that matches the flight&apos;s type. It is a public personal project, built mobile-first
          for the EU and honest about what the data can and cannot tell you.
        </p>
        <div className={styles.heroActions}>
          <Link href="/" className="btn btnPrimary">
            See what&apos;s overhead
          </Link>
          <Link href="/settings" className="btn">
            Settings &amp; data
          </Link>
          <a
            href="https://github.com/ralujf/flightsie"
            className="btn"
            target="_blank"
            rel="noreferrer noopener"
          >
            Source on GitHub
          </a>
        </div>
        <dl className={styles.heroFacts}>
          <div>
            <dt>Radius</dt>
            <dd>5–50 km</dd>
          </div>
          <div>
            <dt>History</dt>
            <dd>Flights you open</dd>
          </div>
          <div>
            <dt>Data stage</dt>
            <dd>Free, keyless feeds</dd>
          </div>
          <div>
            <dt>Launch region</dt>
            <dd>Europe</dd>
          </div>
        </dl>
      </header>

      <section className={styles.section} aria-labelledby="how-heading">
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>01 · How it works</span>
          <h2 id="how-heading">From radio waves to your screen</h2>
        </div>
        <div className={styles.steps}>
          <article className={styles.step}>
            <span className={styles.stepNum}>1</span>
            <h3>Aircraft broadcast</h3>
            <p>
              Most commercial aircraft transmit ADS-B messages with their identity, position, altitude, speed and track. The
              community network at adsb.lol receives those messages through volunteer-run receivers.
            </p>
          </article>
          <article className={styles.step}>
            <span className={styles.stepNum}>2</span>
            <h3>Our server asks a nearby cell</h3>
            <p>
              The backend queries a buffered area around your reference point, caches the result briefly so nearby users share
              requests, removes aircraft on the ground or past the freshness window, and filters to your exact radius.
            </p>
          </article>
          <article className={styles.step}>
            <span className={styles.stepNum}>3</span>
            <h3>You tap and explore</h3>
            <p>
              The nearby list and map update about every ten seconds. Opening a flight enriches it with registration, type,
              likely route and a type-aware 3D model. A snapshot is saved to your device&apos;s history.
            </p>
          </article>
        </div>
      </section>

      <section className={`${styles.section} ${styles.split}`} aria-labelledby="models-heading">
        <div>
          <span className={styles.kicker}>02 · The 3D view</span>
          <h2 id="models-heading">Type-aware, not a photo of the airframe</h2>
          <p className={styles.bodyText}>
            The live viewer builds an interactive aircraft in Three.js from a per-type catalog: dimensions, wing shape, engine
            count and placement, winglets, tail configuration and a livery derived from the callsign or operator. That makes it an{' '}
            <strong>exact-type representation</strong> for mapped ICAO type codes and a clearly labelled generic representation
            for unknown ones. It is not a survey-grade digital twin of a specific registration.
          </p>
          <p className={styles.bodyText}>
            The livery uses <strong>real airline logos</strong> on the fuselage and real tail-fin designs where available —
            covering 27 European carriers with bundled marks from Soaring Symbols and pics.avs.io. Cabin windows and logos are
            aligned identically on both sides of the aircraft after fixing a mirrored-decal bug. Public previews of Blender
            Boeing models on Free3D (737-800, 787-8, 747-400) served as visual benchmarks for window rows, glazing and
            proportions; no third-party mesh or texture is shipped.
          </p>
          <p className={styles.bodyText}>
            The longer-term art pipeline is still open: high-quality <code>.blend</code> masters per type and variant, exported
            as High and Mobile GLB/KTX2 levels of detail and loaded by the same viewer. Blender masters are not part of this
            deployment yet, so the runtime uses procedural Three.js geometry with the bundled real airline marks.
          </p>
          <ul className={styles.checks}>
            <li>Drag, touch, or use arrow keys to orbit; pinch, scroll, or +/− to zoom.</li>
            <li>Reset and auto-rotate controls; motion is disabled when reduced motion is requested.</li>
            <li>Falls back to a static illustration if WebGL is unavailable or the graphics context is lost.</li>
          </ul>
        </div>
        <div className={styles.modelCard} aria-label="Aircraft model details">
          <div className={styles.modelArt} aria-hidden="true">
            <svg viewBox="0 0 420 230" role="presentation">
              <defs>
                <linearGradient id="about-plane" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#f4fbff" />
                  <stop offset="0.55" stopColor="#8ddcf7" />
                  <stop offset="1" stopColor="#2a8cc6" />
                </linearGradient>
                <radialGradient id="about-glow" cx="0.5" cy="0.45" r="0.55">
                  <stop offset="0" stopColor="#2eb8f0" stopOpacity="0.28" />
                  <stop offset="1" stopColor="#2eb8f0" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="420" height="230" fill="transparent" />
              <circle cx="210" cy="118" r="150" fill="url(#about-glow)" />
              <g transform="translate(210 115) rotate(-18)">
                <path d="M-166 8 140-22c20-2 27 7 12 15l-70 30-100 8-44 30-20-3 25-31-103-4c-8 0-12-6-14-9Z" fill="url(#about-plane)" />
                <path d="M-8-11-38-74l26 2 44 59Z" fill="#9adff7" opacity="0.9" />
                <path d="M-20 14-55 66l25-1 48-48Z" fill="#4eadd8" opacity="0.9" />
                <circle cx="52" cy="12" r="10" fill="#07111f" stroke="#c8efff" strokeWidth="3" />
              </g>
              <path d="M34 195c92 22 260 22 352 0" fill="none" stroke="#63d2ff" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="2 10" opacity="0.6" />
            </svg>
          </div>
          <div className={styles.modelMeta}>
            <span className={`chip ${styles.chipCyan}`}>Type-exact catalog</span>
            <span className="chip">Real airline logos + tails</span>
            <span className="chip">Clean window decals on both sides</span>
            <span className="chip">GLB pipeline planned</span>
          </div>
          <p className={styles.modelNote}>
            Current live stage: procedural parametric models textured with real carrier marks. <strong>.blend masters and GLB LODs remain open art-production work.</strong>
          </p>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="honesty-heading">
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>03 · Data honesty</span>
          <h2 id="honesty-heading">What Flightsie can&apos;t promise</h2>
        </div>
        <div className={styles.honestyGrid}>
          <article className={styles.noteCard}>
            <h3>Not every aircraft appears</h3>
            <p>
              ADS-B is a community network. Coverage varies with receiver density, altitude, terrain and transponder equipage.
              Some aircraft are not visible or are delayed. The app distinguishes “no aircraft detected in this radius” from
              “the feed is unavailable or stale”, and it never fills the gap with guesses.
            </p>
          </article>
          <article className={styles.noteCard}>
            <h3>Routes are likely, not confirmed</h3>
            <p>
              Free-stage route enrichment is a callsign lookup — it suggests which airline and city pair usually use that
              callsign. It is not a dated schedule and does not include real departure, arrival or delay status. Paid schedule
              data can replace it through the existing adapter.
            </p>
          </article>
          <article className={styles.noteCard}>
            <h3>Not for operational use</h3>
            <p>
              Flightsie is informational and educational. It is not a navigation, air-traffic-control, safety or dispatch tool.
              Positions can be delayed, incomplete, mis-decoded or reused between flights. Always rely on official sources for
              operational decisions.
            </p>
          </article>
          <article className={styles.noteCard}>
            <h3>History means flights you opened</h3>
            <p>
              History records only the flight detail pages you open and keeps a snapshot of what was known at that moment. It is
              not a background log of every aircraft passing a saved place, and the app does not run background monitoring while
              closed.
            </p>
          </article>
        </div>
      </section>

      <section className={`${styles.section} ${styles.split}`} id="privacy" aria-labelledby="privacy-heading">
        <div>
          <span className={styles.kicker}>04 · Privacy</span>
          <h2 id="privacy-heading">Your location stays purposeful</h2>
          <p className={styles.bodyText}>
            Device location is requested only when you press “Use my location”. Its coordinates are sent to the Flightsie
            backend to answer the nearby query and are kept in session storage for the current tab so the detail page can show
            distance and bearing. They are not written to long-term browser storage unless you explicitly save a place.
          </p>
          <p className={styles.bodyText}>
            Saved places, viewed-flight history and preferences live in this browser&apos;s local storage in the current build.
            There are no analytics scripts, no advertising trackers and no cloud account. Use Settings to export or erase
            everything on this device in one place.
          </p>
        </div>
        <aside className={styles.privacyCard} aria-label="Privacy summary">
          <h3>This deployment</h3>
          <dl>
            <div>
              <dt>Accounts / cloud sync</dt>
              <dd>Not active yet</dd>
            </div>
            <div>
              <dt>Saved places &amp; history</dt>
              <dd>This browser only</dd>
            </div>
            <div>
              <dt>Device location storage</dt>
              <dd>Current tab only, unless saved</dd>
            </div>
            <div>
              <dt>Analytics / ads</dt>
              <dd>None</dd>
            </div>
            <div>
              <dt>Data export / erase</dt>
              <dd>Settings → Data on this device</dd>
            </div>
          </dl>
        </aside>
      </section>

      <section className={styles.section} aria-labelledby="sources-heading">
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>05 · Sources &amp; credits</span>
          <h2 id="sources-heading">Built on open and community data</h2>
        </div>
        <div className={styles.sources}>
          {sources.map((source) => (
            <a
              key={source.name}
              href={source.href}
              className={styles.sourceCard}
              target="_blank"
              rel="noreferrer noopener"
            >
              <div className={styles.sourceTop}>
                <strong>{source.name}</strong>
                <span>{source.role}</span>
              </div>
              <p>{source.note}</p>
              <span className={styles.sourceLink} aria-hidden="true">Visit source ↗</span>
            </a>
          ))}
        </div>
        <p className={styles.credits}>
          Built with Next.js, React, MapLibre GL JS, Three.js and OpenFreeMap. Flight positions via adsb.lol; aircraft metadata
          and callsign routes via adsbdb; map data © OpenStreetMap contributors, tiles by OpenFreeMap and OpenMapTiles;
          geocoding by OpenStreetMap Nominatim. Airline logos and tail designs via Soaring Symbols and pics.avs.io; they remain
          trademarks of their respective airlines and imply no endorsement. Free3D Blender Boeing previews were consulted as
          visual benchmarks only. Provider terms and attribution requirements apply.
        </p>
      </section>

      <section className={styles.section} id="roadmap" aria-labelledby="roadmap-heading">
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>06 · Roadmap</span>
          <h2 id="roadmap-heading">What comes next</h2>
        </div>
        <ol className={styles.roadmap}>
          <li>
            <span className={styles.roadmapIndex}>A</span>
            <div>
              <h3>Cloud accounts on Supabase (EU)</h3>
              <p>
                Email one-time-code sign-in, EU-hosted Postgres with row-level security, sync of saved places and viewed-flight
                history across devices, export and account deletion. The local-first store already mirrors this data model.
              </p>
            </div>
          </li>
          <li>
            <span className={styles.roadmapIndex}>B</span>
            <div>
              <h3>High-fidelity model library</h3>
              <p>
                Author or license reviewed <code>.blend</code> masters per exact ICAO type, export High/Mobile GLB + KTX2 levels
                of detail, and load them in the same viewer with the procedural model as fallback.
              </p>
            </div>
          </li>
          <li>
            <span className={styles.roadmapIndex}>C</span>
            <div>
              <h3>Paid data adapter</h3>
              <p>
                Swap the free ADS-B feed and callsign route lookup for a contracted provider with dated schedules, status and
                delay data — without changing the UI or domain contracts.
              </p>
            </div>
          </li>
          <li>
            <span className={styles.roadmapIndex}>D</span>
            <div>
              <h3>EU polish</h3>
              <p>
                More launch languages, saved-place sync conflicts/offline edits, richer model coverage and end-user validation
                rounds on real iOS and Android devices.
              </p>
            </div>
          </li>
        </ol>
      </section>

      <section className={styles.closing}>
        <div>
          <h2>Questions, bugs or model corrections?</h2>
          <p>Issues and contributions are welcome in the public repository.</p>
        </div>
        <div className={styles.closingActions}>
          <a
            href="https://github.com/ralujf/flightsie/issues"
            className="btn btnPrimary"
            target="_blank"
            rel="noreferrer noopener"
          >
            Open an issue
          </a>
          <Link href="/" className="btn">
            Back to nearby
          </Link>
        </div>
      </section>
    </div>
  );
}
