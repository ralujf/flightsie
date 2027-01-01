# Flightsie

[![CI](https://github.com/ralujf/flightsie/actions/workflows/ci.yml/badge.svg)](https://github.com/ralujf/flightsie/actions/workflows/ci.yml)

**See what's flying overhead, tap a flight, and explore it on a rotatable 3D aircraft page.**

Flightsie is a mobile-first, installable PWA for the EU: live nearby flights from free community ADS-B data, a map and nearest-first list, viewed-flight history, saved reference places, and a Three.js viewer with type-aware aircraft models. It is a public personal project and is **not for operational or safety use**.

- **Live site:** <https://flightsie.vercel.app>
- **Repository:** <https://github.com/ralujf/flightsie>
- **Issues / tickets:** <https://github.com/ralujf/flightsie/issues>

## What is live

| Area | Status |
|---|---|
| Nearby flights from `adsb.lol` (no key) | Live |
| Aircraft metadata + callsign route lookup from `adsbdb` (no key) | Live |
| MapLibre map on OpenFreeMap dark style | Live |
| 5–50 km radius (default 5 km), presets + slider | Live |
| Device location, place search (Nominatim via server proxy), demo location | Live |
| Saved reference places stored on device, quick switcher | Live |
| Flight detail page with telemetry, route, metadata, share, archived fallback | Live |
| Viewed-flight history with search, filters, sort, delete/clear | Live |
| Three.js viewer: orbit/zoom, reset, auto-rotate, keyboard, fullscreen, fallback | Live |
| Type-exact procedural aircraft catalog (27 ICAO types) with bundled **real airline logos + tail designs** | Live (see [models](#3d-models)) |
| Installable PWA with offline app shell + cached API responses | Live |
| Settings: units, local/UTC time, auto-rotate, JSON export, clear local data | Live |
| About / sources / privacy / roadmap | Live |
| Deploy from `main` to Vercel | Live via the `Deploy to Vercel` GitHub Actions workflow (CLI deploy; repo secrets configured) |
| Cloud accounts, cross-device sync, account deletion/export API | **Not wired yet** — local-first equivalents are live; see [docs/ROADMAP.md](docs/ROADMAP.md) |
| Blender `.blend` masters + exported GLB/KTX2 LODs | **Open art-production ticket** (#10) |
| Paid provider with dated schedules and status | Not purchased; swap path documented |

## How it works

```text
Phone browser / installed PWA (Next.js 16 + React 19)
 ├─ Nearby map + list (MapLibre GL JS, OpenFreeMap styles)
 ├─ Flight detail pages, saved places, history, settings
 └─ Lazy Three.js viewer (procedural type-aware aircraft + livery)
           │ same-origin HTTPS JSON
           ▼
Next.js route handlers (src/app/api)
 ├─ /api/flights/nearby   → adsb.lol point query, buffered + cell-cached, exact radius filter
 ├─ /api/flights/[hex]    → adsb.lol hex lookup + adsbdb aircraft/callsign enrichment
 └─ /api/places/search    → Nominatim proxy, cached, explicit submit
           │
           ▼
adsb.lol · adsbdb · OpenFreeMap · Nominatim
```

### Data rules

- **Overhead now** = airborne, latest position within the chosen great-circle radius, and within the 90-second freshness window. Stale/ground tracks are excluded from the live count.
- **Buffered upstream query:** the server queries a larger area (at least roughly 35 nm) and filters to the exact 5–50 km radius. Upstream values use nautical miles; the app stores km.
- **Freshness is honest:** feed states are `live`, `degraded`, `stale`, or `unavailable`. “No aircraft detected in this radius” and “feed unavailable” are different UI states.
- **History** records only flights the user opens (with a snapshot). There is no background overhead recorder.
- **Radius** is clamped to 5–50 km everywhere (UI, store, API).

## 3D models

The viewer is a real Three.js scene: ACES tone mapping, PBR materials, studio environment lighting, soft shadow, OrbitControls, keyboard controls and responsive framing. Models are generated from a catalog of ICAO type designators and public dimensions, with proportions, wings, tail, engines, winglets, windows and decals driven by the type. The operating airline is inferred from the callsign prefix/operator; recognised carriers get **actual airline logo artwork on the fuselage** and **real tail-fin designs where available** (`public/airlines/`, 27 carriers, bundled from Soaring Symbols plus pics.avs.io for Sky Express and SunExpress). Coloured fuselages keep near-white wings/cowls; unknown carriers get a neutral house livery.

**Window/decal fix:** the port-side fuselage decal was sampling the texture vertically flipped, which put logos/registrations on the wrong side of the window row and made window reflections look glitchy. Left-side UVs are now flipped correctly, registrations sit above the window row, and logos use a clean band above slightly smaller rounded cabin windows. See [docs/MODELS.md](docs/MODELS.md).

**Visual references:** the public Blender Boeing listings on <https://free3d.com/3d-models/blender-boeing> (737-800, 787-8, 747-400) were used only as visual benchmarks for proportions, discrete window rows, cockpit glazing and detail density. Those assets are paid/personal-use; no Free3D mesh, `.blend`, texture or preview image is downloaded or redistributed. See [docs/MODELS.md](docs/MODELS.md).

**Honest limitation:** these are type-exact parametric representations rendered at runtime, **not photoreal Blender assets**. No `.blend` binary or GLB master is in this repository yet. The original plan calls for one `.blend` master per type/variant, exported to High/Mobile GLB + KTX2 LODs and loaded by the same viewer with the procedural model as fallback. That work is tracked in [issue #10](https://github.com/ralujf/flightsie/issues/10) and specified in [docs/ROADMAP.md](docs/ROADMAP.md). Livery/registration are overlays on shared type geometry; there is no separate mesh per registration. Airline mark sourcing and trademark notes are in [docs/AIRLINE_LOGOS.md](docs/AIRLINE_LOGOS.md).

## Accounts and sync status

The plan places accounts, saved places and history in the current phase. **Saved places and viewed-flight history are live now as a local-first implementation** (browser storage, JSON export, clear-all, privacy-safe history snapshots). **Real accounts and cross-device sync are not active in this deployment** because no Supabase project, SMTP provider or OAuth credentials exist in the build environment. The UI says so in Settings and About rather than showing a fake sign-in. The exact Supabase EU schema, RLS rules, OTP/auth flow, guest-import and GDPR deletion/export contract are in [docs/ROADMAP.md](docs/ROADMAP.md).

## Free data stage and swapping to a paid provider

No flight-data API key is required in this stage:

| Need | Current free source | Notes |
|---|---|---|
| Positions | `https://api.adsb.lol/v2/point/{lat}/{lon}/{radiusNm}`, `/v2/hex/{hex}` | No key. Dynamic rate limits; optional `ADSB_LOL_AUTH_HEADER` env is supported. In-memory cache + CDN cache headers. |
| Aircraft / route | `https://api.adsbdb.com/v0/aircraft/{hex}`, `/v0/callsign/{callsign}` | No key. Routes are callsign lookups labelled **likely**, not dated schedules. |
| Map | OpenFreeMap (`https://tiles.openfreemap.org/styles/dark`) | Keyless vector tiles; attribution kept visible. |
| Geocoding | Nominatim via `/api/places/search` | Server-side proxy, explicit submit, cached. No browser calls, no unthrottled typeahead. |

To move to a paid feed, add an adapter in `src/lib/server` with the same normalised contract, select it via `FLIGHT_PROVIDER` and a server-only API key, and run it in shadow mode before switching. No UI change is required for positions; dated schedules/status require extending `routeSource` and the route card copy. See [docs/ROADMAP.md](docs/ROADMAP.md#3-paid-flight-data-provider-optional-next-step).

## Local development

Requirements: Node.js ≥ 20.9 (CI uses 22), npm.

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # tsc --noEmit
npm test           # Vitest unit tests
npm run build      # production build
npm run start      # serve production build
npm run icons      # regenerate PWA icons from the SVG in scripts/generate-icons.mjs
```

No environment variables are required for local development. Copy `.env.example` to `.env.local` only if you need to override provider URLs or add optional auth headers. Note: on Windows in some shells, quote handling differs; the documented commands are standard for PowerShell, Git Bash, macOS and Linux.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `FLIGHT_PROVIDER` | No | Active provider selector; currently `adsblol`. |
| `ADSB_LOL_BASE_URL` | No | Defaults to `https://api.adsb.lol`. |
| `ADSB_LOL_AUTH_HEADER` | No | Optional `Authorization` header value if adsb.lol requires a key for your usage. Server-only. |
| `ADSBDB_BASE_URL` | No | Defaults to `https://api.adsbdb.com`. |
| `GEOCODER_BASE_URL` | No | Defaults to `https://nominatim.openstreetmap.org`. |
| `GEOCODER_USER_AGENT` | No | Identifies this app to Nominatim. Set a contact/app identifier in production. |

Supabase variables are documented in `docs/ROADMAP.md` for the future sync work; they are not active yet.

## API routes

| Route | Response contract (in `src/lib/types.ts`) |
|---|---|
| `GET /api/flights/nearby?lat=&lon=&radiusKm=` | `NearbyResponse` with normalised `FlightWithDistance[]`, count, reference, generatedAt, feed state and attribution. Invalid input → 400 `ApiErrorBody`. |
| `GET /api/flights/{hex}?lat=&lon=` | `DetailResponse` with enriched `Flight`. 404 `FLIGHT_UNAVAILABLE`, 503 `FLIGHT_FEED_UNAVAILABLE`, 400 invalid hex. |
| `GET /api/places/search?q=&limit=` | `PlacesSearchResponse`; 400 invalid query, 502 `GEOCODER_UNAVAILABLE`. |

All provider calls are server-side. Keys (if added later) are never exposed to the browser.

## Project structure

```text
src/
  app/
    page.tsx                 Nearby map/list experience
    flight/[hex]/            Flight detail page (live + archived)
    places/                  Saved place management
    history/                 Viewed-flight history
    settings/                Preferences, export, clear data, install help
    about/                   Sources, model honesty, privacy, roadmap
    api/                     Server route handlers
    layout.tsx, globals.css, not-found.tsx
  components/
    shell/                   Header, bottom nav, brand
    pwa/                     Service-worker registration + offline banner
    map/, nearby/            MapLibre map + nearby panel
    viewer/                  Three.js viewer
    flight/                  Detail page pieces
    places/, history/        Feature UI
  lib/
    types.ts, constants.ts, format.ts
    client/store.ts          Local-first store for places, history, settings
    aircraft/model.ts        Type-exact catalog, livery mapping, resolver
    server/                  Provider adapters, geo, cache, tests
public/
  manifest.webmanifest, sw.js, icons/
  airlines/logos/, airlines/tails/   bundled real airline marks (see docs/AIRLINE_LOGOS.md)
scripts/
  fetch-airline-assets.mjs, generate-icons.mjs
docs/
  TICKETS.md, ROADMAP.md, MODELS.md, AIRLINE_LOGOS.md
.github/workflows/ci.yml, deploy.yml
```

## Testing and CI

- **Unit tests (Vitest, 109 passing):** geo math (haversine/bearing), provider parsing, radius/filter/freshness rules, store actions (places, radius clamp, history dedupe/archive, export/reset), formatter helpers, model resolver/livery mapping, bundled airline-mark manifest integrity.
- **CI:** `.github/workflows/ci.yml` runs `npm ci`, `npm run typecheck`, `npm test`, `npm run build` on Node 22 for pushes and PRs to `main`.
- **Not yet automated:** browser E2E (Playwright), real-device performance traces, screen-reader passes, Lighthouse budgets and load tests. These remain on the validation checklist in `docs/ROADMAP.md`.

## Branch and ticket workflow

Work is tracked as individual tickets in [docs/TICKETS.md](docs/TICKETS.md) and GitHub Issues. Each function was developed on its own branch and pushed separately before integration:

- `feat/fl-02-flight-api`
- `feat/fl-03-nearby-map`
- `feat/fl-04-flight-detail`
- `feat/fl-05-3d-viewer`
- `feat/fl-06-saved-places`
- `feat/fl-07-history`
- `feat/fl-08-settings-about-privacy`
- `chore/fl-09-qa-docs`

Branches are merged into `main`, which deploys to production on Vercel. Art production and cloud sync follow-ups are tracked in issues #10 and the roadmap.

## Privacy, attribution and disclaimer

- **Local-first:** saved places, viewed-flight history and preferences are stored in this browser only. No analytics or trackers are included.
- **Location:** device coordinates are requested only on user action, sent to the app backend for the nearby query, and kept in session storage for the current tab unless you explicitly save a place. Precise device coordinates are not written to long-term history.
- **Deletion/export:** Settings → *Data on this device* lets you export JSON or clear everything locally.
- **Attribution:** flight positions via [adsb.lol](https://adsb.lol); aircraft metadata/callsign routes via [adsbdb](https://www.adsbdb.com); map tiles by [OpenFreeMap](https://openfreemap.org) with data © OpenStreetMap contributors; geocoding by OpenStreetMap Nominatim. Airline logos and tail designs via [Soaring Symbols](https://soaringsymbols.org) and pics.avs.io for Sky Express/SunExpress — marks remain trademarks of their owners and imply no endorsement. [Free3D Blender Boeing listings](https://free3d.com/3d-models/blender-boeing) were used as visual references only; no paid assets are redistributed. Built with MapLibre GL JS, Three.js, Next.js and React.
- **Disclaimer:** informational only. Not for navigation, air-traffic control, safety, dispatch or any operational decision. ADS-B coverage varies; aircraft may be missing, delayed or mis-decoded. 3D models are type-aware representations, not photographs or surveys of a specific airframe. Route data in the free stage is a callsign-based likely route, not a confirmed schedule.
- **Licence:** no repository licence has been chosen yet. Third-party data and map providers' terms and attribution requirements continue to apply.

## Remaining work

See [docs/ROADMAP.md](docs/ROADMAP.md) for the full specification of:

1. Supabase EU accounts, row-level security, sync, guest import, export/delete.
2. Blender `.blend` masters + High/Mobile GLB/KTX2 model library and runtime loader.
3. Paid flight-data adapter with dated schedules/status.
4. Real-device end-user validation, accessibility audit, Playwright E2E and operational monitoring.

Background overhead monitoring while the app is closed is **not** planned for this phase, by product decision.
