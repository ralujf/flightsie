# Flightsie ticket ledger

Tickets are mirrored as GitHub issues on [ralujf/flightsie](https://github.com/ralujf/flightsie/issues). Each function is developed on its own branch, pushed to origin, then merged into `main` after checks pass.

| Ticket | Issue | Branch | Owner | Status | Notes |
|---|---|---|---|---|---|
| FL-01 — Repository foundation, shared contracts, app shell, PWA base | [#1](https://github.com/ralujf/flightsie/issues/1) | `main` (foundation commit) | Integrator | Done | Next.js 16 + TS strict, shared types/store, header/mobile nav, manifest/icons/service worker, Vercel config, security headers. |
| FL-02 — Free live flight-data API (adsb.lol + adsbdb + geocoding) | [#2](https://github.com/ralujf/flightsie/issues/2) | `feat/fl-02-flight-api` | Sub-agent: api | Implemented, awaiting merge | Nearby/detail/geocode routes, geo/buffer/freshness logic, provider adapters, caching, unit tests. |
| FL-03 — Nearby map, list, geolocation, place search, radius controls | [#3](https://github.com/ralujf/flightsie/issues/3) | `feat/fl-03-nearby-map` | Sub-agent: map | Implemented, awaiting merge | MapLibre + OpenFreeMap, markers/radius ring, bottom sheet + desktop panel, location onboarding, polling, search, saved-place switcher. |
| FL-04 — Flight detail page (telemetry, route, share, archive, history logging) | [#4](https://github.com/ralujf/flightsie/issues/4) | `feat/fl-04-flight-detail` | Sub-agent: detail | Implemented, awaiting merge | Uses the viewer + model resolver contracts; live/archived/ended/error states. |
| FL-05 — Three.js viewer and type-exact procedural aircraft catalog | [#5](https://github.com/ralujf/flightsie/issues/5) | `feat/fl-05-3d-viewer` | Sub-agent: viewer | Implemented, awaiting merge | OrbitControls, studio lighting, keyboard controls, reset/auto-rotate/fullscreen, WebGL fallback, type/livery catalog. |
| FL-06 — Saved places management | [#6](https://github.com/ralujf/flightsie/issues/6) | `feat/fl-06-saved-places` | Sub-agent: places | Implemented, awaiting merge | CRUD, radius 5–50 km, geolocation/search/current-reference prefill, local-first store. |
| FL-07 — Viewed-flight history and archive replay | [#11](https://github.com/ralujf/flightsie/issues/11) | `feat/fl-07-history` | Sub-agent: history | Implemented, awaiting merge | Grouping, search, filters, sort, archive links, delete/clear. Viewed flights only. |
| FL-08 — Settings, data controls, about, sources and privacy | [#7](https://github.com/ralujf/flightsie/issues/7) | `feat/fl-08-settings-about-privacy` | Integrator | Done, awaiting merge | Units/time/auto-rotate, install guidance, export JSON, clear local data, honest sync status; About page with sources, model notes, privacy, roadmap. |
| FL-09 — QA: tests, CI, README, roadmap, 404 | [#8](https://github.com/ralujf/flightsie/issues/8) | `chore/fl-09-qa-docs` | Integrator | Done, awaiting merge | Vitest suite for store/format, GitHub Actions CI, docs, custom not-found page, formatting bug fixes found by tests. |
| FL-10 — Vercel production deployment and verification | [#9](https://github.com/ralujf/flightsie/issues/9) | `main` (release) | Integrator | After merges | Link project in team `le-dump`, deploy, verify live routes/APIs/PWA. |
| FL-11 — Blender `.blend` masters + High/Mobile GLB library | [#10](https://github.com/ralujf/flightsie/issues/10) | Art pipeline (not started) | Follow-up | Open | High-quality art production; live build uses type-aware procedural models. Spec in `docs/ROADMAP.md`. |

## Scope decisions locked for this phase

- Public personal project, EU launch, English first.
- Mobile-first installable PWA; desktop/laptop responsive.
- Free, keyless data stage: `adsb.lol` + `adsbdb` + OpenFreeMap + Nominatim. Paid provider later behind an adapter.
- Radius 5–50 km, default 5 km.
- History = flights the user opens only. No background overhead logging.
- Models = one master per ICAO type/variant plus livery/registration overlays; no mesh per registration.
- Accounts, cloud saved places and cross-device history sync remain a P0 gap in this live build because Supabase/SMTP credentials are not available; local-first equivalents of saved places and history are live now. See `docs/ROADMAP.md`.
