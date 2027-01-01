# Flightsie ticket ledger

Tickets are mirrored as GitHub issues on [ralujf/flightsie](https://github.com/ralujf/flightsie/issues). Each function is developed on its own branch, pushed to origin, then merged into `main` after checks pass.

| Ticket | Issue | Branch | Owner | Status | Notes |
|---|---|---|---|---|---|
| FL-01 — Repository foundation, shared contracts, app shell, PWA base | [#1](https://github.com/ralujf/flightsie/issues/1) | `main` (foundation commit `3b11888`) | Integrator | Done — merged | Next.js 16 + TS strict, shared types/store, header/mobile nav, manifest/icons/service worker, Vercel config, security headers. |
| FL-02 — Free live flight-data API (adsb.lol + adsbdb + geocoding) | [#2](https://github.com/ralujf/flightsie/issues/2) | `feat/fl-02-flight-api` (`f9718cd`) | Sub-agent: api | Done — merged | Nearby/detail/geocode routes, 0.25° cell snapping, buffered nm queries, exact km filtering, freshness/stale/unavailable states, adapters, caching, 59 API tests. |
| FL-03 — Nearby map, list, geolocation, place search, radius controls | [#3](https://github.com/ralujf/flightsie/issues/3) | `feat/fl-03-nearby-map` (`8918bb3`) | Sub-agent: map | Done — merged | MapLibre + OpenFreeMap dark style, rotated markers/radius ring, mobile map + list, desktop two-column, onboarding, 10 s polling, explicit place search, saved-place switcher, radius 5–50 km. |
| FL-04 — Flight detail page (telemetry, route, share, archive, history logging) | [#4](https://github.com/ralujf/flightsie/issues/4) | `feat/fl-04-flight-detail` (`d401c79`) | Sub-agent: detail | Done — merged | Live/stale/archived/ended/error states, telemetry, route, model context, share + clipboard fallback, automatic viewed-flight logging. |
| FL-05 — Three.js viewer and type-exact procedural aircraft catalog | [#5](https://github.com/ralujf/flightsie/issues/5) | `feat/fl-05-3d-viewer` (`7a52fd9`) | Sub-agent: viewer | Done — merged | 27 ICAO types + 27 livery presets, orbit/zoom/reset/auto-rotate/fullscreen/keyboard, studio lighting, WebGL fallback, lifecycle/disposal, 24 model tests. |
| FL-06 — Saved places management | [#6](https://github.com/ralujf/flightsie/issues/6) | `feat/fl-06-saved-places` (`8411e30`) | Sub-agent: places | Done — merged | CRUD with accessible dialogs, radius 5–50 km, geolocation/current-reference/search prefill, active switching back to Nearby. |
| FL-07 — Viewed-flight history and archive replay | [#11](https://github.com/ralujf/flightsie/issues/11) | `feat/fl-07-history` (`2c55034`) | Sub-agent: history | Done — merged | Day grouping, search, place filter, three sorts, archived snapshot links, inline delete, accessible clear-all dialog. Viewed flights only. |
| FL-08 — Settings, data controls, about, sources and privacy | [#7](https://github.com/ralujf/flightsie/issues/7) | `feat/fl-08-settings-about-privacy` (`051b540`) | Integrator | Done — merged | Units/time/auto-rotate, install guidance, JSON export, clear local data, honest sync status; About page with sources, model notes, privacy, roadmap. |
| FL-09 — QA: tests, CI, README, roadmap, 404 | [#8](https://github.com/ralujf/flightsie/issues/8) | `chore/fl-09-qa-docs` (`5f5d474`) | Integrator | Done — merged | 106 Vitest tests, GitHub Actions CI, docs, custom not-found page, store/format tests and fixes for alphanumeric callsigns + whitespace labels. |
| FL-10 — Vercel production deployment and verification | [#9](https://github.com/ralujf/flightsie/issues/9) | `chore/fl-10-deploy` (`cfa420e`) + `main` | Integrator | Done — live at https://flightsie.vercel.app | Vercel project `le-dump/flightsie` in `fra1`, GitHub Actions deploy workflow using repo secrets, production API + browser smoke checks passing. |
| FL-11 — Blender `.blend` masters + High/Mobile GLB library | [#10](https://github.com/ralujf/flightsie/issues/10) | Art pipeline (not started) | Follow-up | Open | High-quality art production; live build uses type-aware procedural models. Spec in `docs/ROADMAP.md`. Real logos/tail art from FL-12 are ready to reuse when this starts. |
| FL-12 — Real airline logos/tail art + window/decal artifact fixes | [#12](https://github.com/ralujf/flightsie/issues/12) | `feat/fl-12-airline-marks-window-fix` (`ecae128`) | Integrator | Done — merged in `de6168c`, deployed | Fixed port-side decal UV flip, repositioned registration/logo bands, added 27 bundled airline logo sets and 10 real tail designs (Soaring Symbols / pics.avs.io), white wings on coloured fuselages, docs + 3 manifest tests. Production browser smoke passed with real Ryanair logo + harp tail; 109 tests green. Public Free3D Blender Boeing previews used as visual benchmarks only. |

## Scope decisions locked for this phase

- Public personal project, EU launch, English first.
- Mobile-first installable PWA; desktop/laptop responsive.
- Free, keyless data stage: `adsb.lol` + `adsbdb` + OpenFreeMap + Nominatim. Paid provider later behind an adapter.
- Radius 5–50 km, default 5 km.
- History = flights the user opens only. No background overhead logging.
- Models = one master per ICAO type/variant plus livery/registration overlays; no mesh per registration.
- Accounts, cloud saved places and cross-device history sync remain a P0 gap in this live build because Supabase/SMTP credentials are not available; local-first equivalents of saved places and history are live now. See `docs/ROADMAP.md`.
