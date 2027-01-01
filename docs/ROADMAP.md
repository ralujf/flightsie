# Roadmap and follow-up specs

This file tracks the work that is intentionally **not complete** in the initial live deployment. The live app is useful now, but the items below are required before calling the full original plan finished.

## 1. Cloud accounts and cross-device sync (P0 from the original plan, deferred by missing credentials)

**Current state:** guest-first local-first store in `src/lib/client/store.ts` persists saved places, viewed-flight history, and preferences in `localStorage`; the reference for the current tab may live in `sessionStorage`. No user accounts, no cloud database, no cross-device sync, no email sending.

**Why deferred:** no Supabase project, SMTP credentials, or OAuth client IDs exist in this environment. Those accounts must be created under the project owner's control. Do not fake authentication in local storage.

**Target design (already agreed in the plan):**

- Supabase project in an EU region (Postgres + PostGIS + Auth + row-level security).
- Email one-time-code sign-in as the default (safer than magic links inside an installed iOS PWA, which can open in a different browser context), optional Google/Apple OAuth later. Custom SMTP required for production email delivery.
- Four user-owned tables:
  - `profiles` — `user_id uuid primary key references auth.users`, locale, created_at.
  - `saved_places` — id, user_id, label, lat, lon, radius_km check between 5 and 50, color, sort_order, is_default, created_at, updated_at.
  - `viewed_flights` — id, user_id, flight_session_key, hex, callsign, snapshot jsonb, reference_place_id, reference_label, distance_km, first_viewed_at, last_viewed_at, view_count.
  - `user_preferences` — user_id, units, time_mode, viewer_auto_rotate, updated_at.
- Row-level security on every table: `auth.uid() = user_id`; no client access to other users' rows. Add automated negative isolation tests.
- Sync layer options:
  1. Keep the existing store API (`addPlace`, `selectPlace`, `recordView`, …) and add an async sync adapter that pushes/pulls with optimistic updates and tombstones.
  2. Or move reads to server components and keep the local store as an offline cache.
- Guest import: on first sign-in, ask before uploading local places/history; dedupe by place label/coordinates and history entry ID.
- GDPR controls: export all account data as JSON, delete account and associated rows, documented retention (history default 365 days, purge job), privacy policy update.
- Environment variables to add: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (and server-only `SUPABASE_SERVICE_ROLE_KEY` for account deletion/retention jobs). Never prefix the service-role key with `NEXT_PUBLIC_`.

**Acceptance:** sign in on two browsers, create a place and open a flight in one, see both sync within seconds in the other; deleting a place propagates; user A cannot read user B's rows; delete-account removes all rows and signs out; export matches server state.

## 2. Blender `.blend` masters and GLB model library (art production, P0 for final quality bar)

**Current state:** the Three.js viewer builds a type-aware procedural aircraft in real time from the catalog in `src/lib/aircraft/model.ts` (dimensions, family, engine layout, winglets, livery). This is interactive and type-exact by data, but it is not a sculpted/photoreal asset and no `.blend` files ship in this repository. Blender is not installed in the build environment.

**Target per ICAO type/variant:**

- One reviewed `A20N.blend` style master per type in a versioned asset store (Git LFS or object storage; keep source masters out of the runtime bundle).
- Collections and naming: `High`, `Mobile`, materials, livery layers, optional future animations. Real scale, Y-up on export, consistent pivot and nose direction.
- Export presets:
  - High: ~150k–250k triangles, 2K PBR textures, KTX2 + Meshopt/Draco, target ≤ 10 MB.
  - Mobile: ~60k–100k triangles, 1K–2K textures, target ≤ 4 MB.
- Livery/registration are overlay layers referencing the type master; never a separate mesh per registration.
- Publish a manifest (`assetId`, `icaoType`, `variant`, `highUrl`, `mobileUrl`, sizes, checksums, licence/attribution, version).
- Update `AircraftViewer` to load the GLB from the manifest when an exact asset exists and keep the procedural model as fallback. Add Blender validation (triangle/material counts, non-manifold checks, reference renders) and the browser turntable QA harness.
- Honest labels: "Type-accurate model" vs "Representative model"; never label a generic fallback as exact.

## 3. Paid flight-data provider (optional next step)

The free live stage uses:

- `adsb.lol` `/v2/point/...` and `/v2/hex/...` for positions (no key; dynamic limits).
- `adsbdb` for aircraft metadata and callsign-based likely routes.
- OpenFreeMap + OpenStreetMap for tiles; Nominatim for geocoding.

When a paid key is purchased:

- Implement a new adapter under `src/lib/server/` returning the same normalised `Flight` / `NearbyResponse` / `DetailResponse` contracts.
- Select it with `FLIGHT_PROVIDER` env config and put the key in a server-only env var. Never expose it to the browser.
- Run old and new feeds in parallel in staging; compare coverage, latency, route/status fields, and error behaviour before switching.
- Paid schedule data replaces the "likely route · callsign lookup" label with dated origin/destination and actual/estimated times. Update UI copy and `routeSource` union.
- Add a server-side active-cell worker and shared Redis cache if user volume outgrows per-instance memory caching. On Vercel, the current API routes cache in module memory per function instance plus CDN headers.

## 4. Background overhead monitoring — explicitly out of scope

Confirmed product decision: history means **flights the user opens**, not a log of every aircraft passing a saved place. There is no background polling per saved place and no push notification in this phase. A mobile PWA cannot reliably run continuous background tasks, and per-place server polling would not fit the free feed's limits.

If this changes later, design it as a separate opt-in feature with server-side watches, a paid feed, a battery/notification policy, and a clear privacy review.

## 5. Quality and validation still to run on real devices

- Real-device UAT on iPhone (Safari + installed PWA) and Android (Chrome/Edge + installed PWA): geolocation permission, install flow, 3D frame rate, WebGL context loss, map gestures, safe-area handling.
- Accessibility audit: manual keyboard and screen-reader pass (VoiceOver/NVDA), 200% zoom, contrast, reduced motion, and canvas keyboard controls.
- End-user sessions from the plan: 5–6 formative, 8–12 validation, then a two-week beta. Tasks and exit targets are in the original plan; key targets are ≥ 85% unassisted core task success, ≥ 90% understanding that models are type-accurate representations rather than the specific airframe, and no S1/S2 issues open.
- Playwright end-to-end coverage for navigation, places, history, and offline fallback. Current automated coverage is unit tests + production build; browser E2E was not added in this pass.
- Check provider attribution and licence requirements before broadening the public launch (adsb.lol, adsbdb, OpenStreetMap/Nominatim, OpenFreeMap). Data rates/limits may change; monitor and respect them.
- Optional: service worker update prompt, offline write queue for places, saved-place drag reorder, multi-language UI (English first).

## 6. Operational follow-ups

- Configure Vercel project environment variables (`.env.example`) if the free feed hosts ever change.
- Set up uptime/error monitoring (Sentry or equivalent) with precise coordinates scrubbed.
- Add branch protection on `main` once CI is confirmed green on GitHub.
- Decide a repository licence (no licence has been chosen yet).
