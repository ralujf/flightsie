# 3D model notes and visual references

Flightsie's current runtime models are **type-aware procedural aircraft** generated in Three.js. The geometry is built from the dimensional catalogue in `src/lib/aircraft/catalog.ts` and `src/lib/aircraft/model.ts`, painted with CanvasTexture materials, and textured with real airline marks where available (`docs/AIRLINE_LOGOS.md`).

## Visual benchmarks: Free3D Blender Boeing models

The public listing <https://free3d.com/3d-models/blender-boeing> was reviewed for visual reference. The listings inspected included:

- **Boeing 737-800** by companion_3d (`.blend` among formats; ~19.6k polygons; described as textured with separated flaps, gear and rudders).
- **AirPlane Boeing 747-400** by shuwki (`.blend` among formats; ~147.6k polygons, 148.4k vertices; textures, materials, UV mapped).
- **boeing 787-8** by hecber (`.blend`; listed as personal-use).

**What that reference was used for:** silhouette and detail benchmarks visible in the public previews — proportions of the nose, fuselage and fin; a clean row of individual rounded cabin windows; separate cockpit glazing panels; wing-root fairings; winglets; engine nacelle and pylon shapes; tail-art placement; and the overall level of surface detail expected from a Blender airliner model.

**What was not done:** no Free3D mesh, `.blend` file, texture or preview image is downloaded, copied, converted or redistributed by this repository. Most of those assets are paid and/or personal-use licensed, and importing them into a public web app would need explicit permission. The runtime geometry is our own procedural code, and the airline marks come from the separately documented logo sources.

The paid `.blend` masters and exported GLB/KTX2 library remain open art work in issue #10 (`docs/ROADMAP.md`), now with real logo/tail source assets ready to reuse when that work begins.

## Viewer and geometry architecture

- `src/lib/aircraft/model.ts` resolves an ICAO type code, callsign/operator and registration to a `AircraftModelSpec` (dimensions, engines, winglets, T-tail, livery preset).
- `src/components/viewer/scene.ts` owns the WebGL renderer, camera, controls, environment, selection of high/mobile pixel ratio, visibility/intersection pausing and disposal. It loads the livery's bundled marks asynchronously before building.
- `src/components/viewer/geometry.ts` builds fuselage, wings, winglets, tail, engines, propellers, helicopter parts and surface details. Coordinates: +X = aircraft right, +Y = up, +Z = nose.
- `src/components/viewer/textures.ts` paints the fuselage skin, curved side decals (windows, logos, registration), tail fin, fan discs and liveries.

## Window / decal bug fixed in this pass

The left and right fuselage side decals are curved strips wrapped around the skin. The strip coordinates used a circular angle that runs **bottom → top** on the right side but **top → bottom** on the left side (π − centre ± half). Both strips sampled the texture with `v = fa`, which vertically flipped the left-side decal. Effects included:

- airline titles / logos appearing on the wrong side of the window row on the port side;
- registration decals sitting at window height and appearing displaced;
- window reflection highlights landing in the wrong corner, adding to the “glitchy window” look at a distance.

Fix:

1. Left-side decals now use `v = 1 - fa` (`createCurvedDecalGeometry`) so both sides sample upright.
2. Logos/titles are centred in a dedicated band above the window row, with the real airline logo drawn in place of uppercase text whenever a mark exists.
3. Registrations are moved above the window row near the tail and clamped inside the decal.
4. Cabin windows are slightly smaller and more rounded, with cleaner separation from the logo band.
5. EasyJet-style coloured fuselages now keep near-white wings/pylons/cowls instead of painting every surface orange; tail fins use real tail art where bundled and the real logo otherwise.

## Regenerating marks and checking output

```bash
npm run airline-assets     # download + rasterise logos/tails, rewrite generated manifest
npm run typecheck
npm test
npm run build
```

After model/texture changes, verify in a real browser that both sides of an aircraft show the logo and registration above the window row, and that cabin windows remain level through a full orbit. Browser smoke tests on the production build loaded real flights and confirmed the canvas renders, rotates and resets without console errors.
