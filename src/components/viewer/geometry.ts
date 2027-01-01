/**
 * Procedural Three.js aircraft builder.
 *
 * Every model is generated from the resolved `AircraftModelSpec` (dimensions
 * in metres, engine layout, winglets, T-tail, livery). Coordinates: +X is the
 * aircraft's right wing, +Y is up, +Z is the nose. The finished group is
 * re-centred on its bounding-box centre so orbiting targets the model centre.
 *
 * These runtime procedural models are the current source of 3D geometry.
 * Authored GLB/.blend masters are tracked separately in issue #10.
 */
import * as THREE from 'three';
import {
  NEUTRAL_LIVERY,
  type AircraftLivery,
  type AircraftModelSpec,
} from '@/lib/aircraft/model';
import { EMPTY_AIRLINE_ASSETS, type AirlineAssetImages } from '@/lib/aircraft/assets';
import {
  createDecalTexture,
  createFanTexture,
  createFuselageTexture,
  createTailTexture,
  isLightColor,
  mixHex,
} from './textures';

export interface Spinner {
  object: any;
  axis: 'x' | 'y' | 'z';
  speed: number;
}

export interface BuiltAircraft {
  group: any;
  spinners: Spinner[];
  dispose(): void;
}

export interface BuildOptions {
  maxAnisotropy: number;
  /** Preloaded bundled airline marks for this livery (logos and tail art). */
  assets?: AirlineAssetImages;
}

const DEG = Math.PI / 180;

interface BuildContext {
  spec: AircraftModelSpec;
  livery: AircraftLivery;
  /** Bundled real airline marks (logos / tail designs) for the resolved livery. */
  assets: AirlineAssetImages;
  /** True when an actual airline livery was matched (controls fuselage titles). */
  hasAirlineLivery: boolean;
  registration: string | null;
  L: number;
  W: number;
  H: number;
  R: number;
  maxAnisotropy: number;
  root: any;
  spinners: Spinner[];
  ownedTextures: any[];
  matFuselage: any;
  matWing: any;
  matSecondary: any;
  matTail: any;
  matAccent: any;
  matDark: any;
  matMetal: any;
  matIntake: any;
  matBlade: any;
  matPropTip: any;
  matFan: any;
}

// ─────────────────────────────────────────────────────────────────────────────
// Small math + mesh helpers
// ─────────────────────────────────────────────────────────────────────────────

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** NACA 00xx half-thickness distribution (u = 0 leading edge → 1 trailing edge). */
function nacaHalfThickness(u: number, thicknessRatio: number): number {
  const x = clamp(u, 0, 1);
  const s = Math.sqrt(x);
  return (
    5 *
    thicknessRatio *
    (0.2969 * s - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x)
  );
}

interface LoftStation {
  le: any;
  chordDir: any;
  chord: number;
  thickness: number;
}

/**
 * Loft a closed, symmetric airfoil through a list of stations. Returns a
 * smooth-shaded BufferGeometry with chord-wise UVs (u: LE→TE, v: root→tip).
 * Winding is derived from the station direction so normals always face out.
 */
function createLoftGeometry(stations: LoftStation[], chordSegments = 8): any {
  const M = Math.max(3, Math.floor(chordSegments));
  const S = stations.length;
  const C = 2 * M; // vertices per station loop (upper LE→TE, then lower TE→LE)
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < S; i += 1) {
    const st = stations[i];
    const prev = stations[Math.max(0, i - 1)].le;
    const next = stations[Math.min(S - 1, i + 1)].le;
    const stationDir = new THREE.Vector3().subVectors(next, prev);
    if (stationDir.lengthSq() < 1e-10) stationDir.set(0, 0, 1);
    stationDir.normalize();
    const chordDir = new THREE.Vector3().copy(st.chordDir).normalize();
    const normalDir = new THREE.Vector3().crossVectors(stationDir, chordDir).normalize();
    const v = S > 1 ? i / (S - 1) : 0;

    for (let k = 0; k < C; k += 1) {
      const upper = k <= M;
      const uChord = upper ? k / M : (C - k) / M;
      const sign = upper ? 1 : -1;
      const half = st.chord * nacaHalfThickness(uChord, st.thickness) * sign;
      positions.push(
        st.le.x + chordDir.x * st.chord * uChord + normalDir.x * half,
        st.le.y + chordDir.y * st.chord * uChord + normalDir.y * half,
        st.le.z + chordDir.z * st.chord * uChord + normalDir.z * half,
      );
      uvs.push(uChord, v);
    }
  }

  for (let i = 0; i < S - 1; i += 1) {
    for (let k = 0; k < C; k += 1) {
      const k2 = (k + 1) % C;
      const a = i * C + k;
      const b = (i + 1) * C + k;
      const c = i * C + k2;
      const d = (i + 1) * C + k2;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function addMesh(
  ctx: BuildContext,
  geometry: any,
  material: any,
  options: { parent?: any; cast?: boolean; receive?: boolean } = {},
): any {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = options.cast !== false;
  mesh.receiveShadow = options.receive === true;
  (options.parent ?? ctx.root).add(mesh);
  return mesh;
}

function addNavLight(ctx: BuildContext, color: string, position: any, scale = 1): void {
  const radius = clamp(ctx.W * 0.006, 0.032, 0.085) * scale;
  const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), mat);
  mesh.position.copy(position);
  mesh.castShadow = false;
  ctx.root.add(mesh);
}

/** Thin cylinder between two points (struts, skids, tubes). */
function addStrut(ctx: BuildContext, a: any, b: any, radius: number, material: any, parent?: any): any {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = dir.length();
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 10, 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  (parent ?? ctx.root).add(mesh);
  return mesh;
}

// ─────────────────────────────────────────────────────────────────────────────
// Fuselage decals (cabin windows, airline title, registration)
// ─────────────────────────────────────────────────────────────────────────────

function createCurvedDecalGeometry(
  radius: number,
  aMin: number,
  aMax: number,
  zRear: number,
  zForward: number,
  side: 'left' | 'right',
  offset: number,
): any {
  const segZ = 16;
  const segA = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rr = radius + offset;
  for (let iz = 0; iz <= segZ; iz += 1) {
    const fz = iz / segZ;
    const z = zRear + (zForward - zRear) * fz;
    for (let ia = 0; ia <= segA; ia += 1) {
      const fa = ia / segA;
      const a = aMin + (aMax - aMin) * fa;
      positions.push(rr * Math.cos(a), rr * Math.sin(a), z);
      const u = side === 'right' ? 1 - fz : fz;
      // Left-side angles run top → bottom (π − centre ± half), while the
      // right-side angles run bottom → top. Flip v on the left side so both
      // decals sample the texture upright; without this the title, registration
      // and reflection highlights end up below / mirrored around the windows.
      const v = side === 'right' ? fa : 1 - fa;
      uvs.push(u, v);
    }
  }
  const row = segA + 1;
  for (let iz = 0; iz < segZ; iz += 1) {
    for (let ia = 0; ia < segA; ia += 1) {
      const a = iz * row + ia;
      const b = (iz + 1) * row + ia;
      const c = iz * row + ia + 1;
      const d = (iz + 1) * row + ia + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildFuselageDecals(ctx: BuildContext, angularCentre: number, angularHalf: number): void {
  const { L, R, spec, root, livery, registration, hasAirlineLivery } = ctx;
  const fam = spec.family;

  const zRear = -0.255 * L;
  const zForward = 0.255 * L;
  const stripLengthM = zForward - zRear;
  const decalHeightM = R * 2 * angularHalf;
  const zWindowFront = zForward - 0.022 * L;
  const zRegistration = zRear + 0.052 * L;

  const pitch =
    fam === 'widebody'
      ? 0.62
      : fam === 'narrowbody'
        ? 0.53
        : fam === 'regional'
          ? 0.5
          : fam === 'turboprop'
            ? 0.56
            : Math.max(0.3, L * 0.07);

  const available = zWindowFront - (zRegistration + 0.085 * L + pitch * 0.8);
  const windowCount = available < 0 ? 0 : Math.max(1, Math.min(46, Math.floor(available / pitch) + 1));

  for (const side of ['right', 'left'] as const) {
    const texture = createDecalTexture({
      side,
      primary: livery.primary,
      secondary: livery.secondary,
      accent: livery.accent,
      liveryName: hasAirlineLivery ? livery.name : null,
      registration,
      stripLengthM,
      decalHeightM,
      zForward,
      zRear,
      hasWindows: true,
      windowCount,
      windowPitch: pitch,
      zWindowFront,
      zRegistration,
      maxAnisotropy: ctx.maxAnisotropy,
      assets: ctx.assets,
    });
    if (!texture) continue;
    ctx.ownedTextures.push(texture);
    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      roughness: 0.42,
      metalness: 0.04,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      envMapIntensity: 0.45,
    });
    const angle = side === 'right' ? angularCentre : Math.PI - angularCentre;
    const geometry = createCurvedDecalGeometry(
      R,
      angle - angularHalf,
      angle + angularHalf,
      zRear,
      zForward,
      side,
      R * 0.003 + 0.006,
    );
    const mesh = addMesh(ctx, geometry, mat, { parent: root, cast: false });
    mesh.renderOrder = 3;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Propellers & jet nacelles
// ─────────────────────────────────────────────────────────────────────────────

function addPropeller(ctx: BuildContext, hub: any, propR: number, bladeCount: number): any {
  const group = new THREE.Group();
  group.position.copy(hub);

  const bladeGeo = new THREE.BoxGeometry(propR * 0.085, propR * 0.86, propR * 0.014);
  bladeGeo.translate(0, propR * 0.5, 0);
  const tipGeo = new THREE.BoxGeometry(propR * 0.094, propR * 0.075, propR * 0.018);
  tipGeo.translate(0, propR * 0.915, 0);
  const hubGeo = new THREE.CylinderGeometry(propR * 0.045, propR * 0.058, propR * 0.055, 14);
  hubGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < bladeCount; i += 1) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (i / bladeCount) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, ctx.matBlade);
    blade.rotation.y = 0.42;
    blade.castShadow = true;
    pivot.add(blade);
    const tip = new THREE.Mesh(tipGeo, ctx.matPropTip);
    tip.rotation.y = 0.42;
    pivot.add(tip);
    group.add(pivot);
  }
  const hubMesh = new THREE.Mesh(hubGeo, ctx.matMetal);
  hubMesh.castShadow = true;
  group.add(hubMesh);
  ctx.root.add(group);
  return group;
}

function addJetNacelle(
  ctx: BuildContext,
  position: any,
  rN: number,
  lenN: number,
  cowlMaterial: any,
): any {
  const g = new THREE.Group();
  g.position.copy(position);

  // Outer cowl (lathe profile: rear → front lip).
  const cowlProfile = new THREE.SplineCurve([
    new THREE.Vector2(0.6 * rN, -0.5 * lenN),
    new THREE.Vector2(0.8 * rN, -0.36 * lenN),
    new THREE.Vector2(0.95 * rN, -0.12 * lenN),
    new THREE.Vector2(1.0 * rN, 0.1 * lenN),
    new THREE.Vector2(0.985 * rN, 0.3 * lenN),
    new THREE.Vector2(0.92 * rN, 0.44 * lenN),
    new THREE.Vector2(0.855 * rN, 0.5 * lenN),
  ]).getPoints(20);
  const cowlGeo = new THREE.LatheGeometry(cowlProfile, 32);
  cowlGeo.rotateX(Math.PI / 2);
  const cowl = new THREE.Mesh(cowlGeo, cowlMaterial);
  cowl.castShadow = true;
  g.add(cowl);

  // Painted accent lip ring around the intake.
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(0.85 * rN, 0.052 * rN, 10, 36),
    ctx.matAccent,
  );
  lip.position.z = lenN * 0.497;
  g.add(lip);

  // Dark intake duct.
  const ductGeo = new THREE.CylinderGeometry(0.845 * rN, 0.78 * rN, lenN * 0.32, 28, 1, true);
  ductGeo.rotateX(Math.PI / 2);
  const duct = new THREE.Mesh(ductGeo, ctx.matIntake);
  duct.position.z = lenN * 0.34;
  g.add(duct);

  // Fan face with swirl texture.
  const fan = new THREE.Mesh(new THREE.CircleGeometry(0.79 * rN, 36), ctx.matFan);
  fan.position.z = lenN * 0.185;
  g.add(fan);

  // Spinner cone poking out of the fan.
  const spinGeo = new THREE.ConeGeometry(0.2 * rN, lenN * 0.17, 18);
  spinGeo.rotateX(Math.PI / 2);
  const spinner = new THREE.Mesh(spinGeo, ctx.matMetal);
  spinner.position.z = lenN * 0.18 + lenN * 0.085;
  g.add(spinner);

  // Exhaust nozzle + centre plug.
  const nozProfile = new THREE.SplineCurve([
    new THREE.Vector2(0.36 * rN, -0.66 * lenN),
    new THREE.Vector2(0.48 * rN, -0.58 * lenN),
    new THREE.Vector2(0.6 * rN, -0.48 * lenN),
    new THREE.Vector2(0.65 * rN, -0.42 * lenN),
  ]).getPoints(10);
  const nozGeo = new THREE.LatheGeometry(nozProfile, 26);
  nozGeo.rotateX(Math.PI / 2);
  const nozzle = new THREE.Mesh(nozGeo, ctx.matDark);
  nozzle.castShadow = true;
  g.add(nozzle);

  const plugGeo = new THREE.ConeGeometry(0.3 * rN, lenN * 0.2, 16);
  plugGeo.rotateX(-Math.PI / 2);
  const plug = new THREE.Mesh(plugGeo, ctx.matDark);
  plug.position.z = -lenN * 0.58;
  g.add(plug);

  ctx.root.add(g);
  return g;
}

// ─────────────────────────────────────────────────────────────────────────────
// Fixed-wing aircraft (airliners, regional, turboprops, business & light)
// ─────────────────────────────────────────────────────────────────────────────

function buildFixedWing(ctx: BuildContext): void {
  const { L, W, H, R, spec, root } = ctx;
  const fam = spec.family;
  const isBusJet = spec.enginePlacement === 'tail' && fam === 'light' && spec.engineType === 'jet';
  const isWingTurboprop = spec.engineType === 'turboprop' && spec.engines >= 2 && spec.enginePlacement === 'wing';
  const isSingle = spec.engines === 1 && spec.engineType === 'turboprop' && spec.enginePlacement === 'none';
  const high = spec.highWing === true;

  // ── Fuselage layout ────────────────────────────────────────────────────
  const tailEnd = 0.24;
  const noseStart = 0.78;
  const upsweep = R * 0.55;
  const tailStartZ = -L / 2 + tailEnd * L;
  const upsweepAt = (z: number): number => {
    if (z >= tailStartZ) return 0;
    const s = clamp((tailStartZ - z) / (tailStartZ + L / 2), 0, 1);
    return upsweep * smoothstep(s);
  };
  const rTip = Math.max(0.06, R * 0.14);

  const profile: any[] = [];
  const N = 64;
  for (let i = 0; i < N; i += 1) {
    const t = i / (N - 1);
    const z = -L / 2 + t * L;
    let r: number;
    if (t < tailEnd) {
      r = rTip + (R - rTip) * smoothstep(t / tailEnd);
    } else if (t <= noseStart) {
      r = R;
    } else {
      const s = (t - noseStart) / (1 - noseStart);
      r = R * Math.pow(Math.max(0, 1 - Math.pow(s, 3)), 0.45);
    }
    profile.push(new THREE.Vector2(Math.max(r, 0.0001), z));
  }

  const radialSegs = fam === 'widebody' ? 52 : fam === 'light' ? 36 : 44;
  const fusGeo = new THREE.LatheGeometry(profile, radialSegs);
  fusGeo.rotateX(Math.PI / 2);
  const fusPos = fusGeo.attributes.position;
  for (let i = 0; i < fusPos.count; i += 1) {
    const z = fusPos.getZ(i);
    const dy = upsweepAt(z);
    if (dy > 0) fusPos.setY(i, fusPos.getY(i) + dy);
  }
  fusPos.needsUpdate = true;
  fusGeo.computeBoundingSphere();
  addMesh(ctx, fusGeo, ctx.matFuselage, { parent: root });

  // APU exhaust at the tail cone tip.
  const apu = new THREE.Mesh(new THREE.CircleGeometry(rTip * 0.94, 20), ctx.matDark);
  apu.position.set(0, upsweep, -L / 2 - 0.012);
  apu.rotation.y = Math.PI;
  root.add(apu);

  // ── Wing planform ──────────────────────────────────────────────────────
  const semi = W / 2;
  const sweepDeg =
    fam === 'widebody'
      ? 31
      : fam === 'narrowbody'
        ? 25
        : fam === 'regional'
          ? 22
          : isWingTurboprop
            ? 1.5
            : isBusJet
              ? 15
              : isSingle
                ? high
                  ? 0
                  : 1.5
                : 4;
  const sweep = sweepDeg * DEG;
  const dihedralDeg =
    high ? 1.5 : fam === 'widebody' ? 5.5 : fam === 'turboprop' ? 2.5 : fam === 'light' ? 3.5 : 5;
  const dihedral = dihedralDeg * DEG;
  const rootChord =
    W *
    (fam === 'widebody'
      ? 0.17
      : fam === 'narrowbody'
        ? 0.165
        : fam === 'regional'
          ? 0.185
          : fam === 'turboprop'
            ? 0.135
            : isBusJet
              ? 0.17
              : isSingle
                ? high
                  ? 0.135
                  : 0.128
                : 0.14);
  const taper =
    fam === 'widebody'
      ? 0.26
      : fam === 'narrowbody'
        ? 0.26
        : fam === 'regional'
          ? 0.24
          : fam === 'turboprop'
            ? 0.42
            : high
              ? 0.56
              : isSingle
                ? 0.44
                : 0.38;
  const rootX = Math.max(R * 0.38, 0.16);
  const span = semi - rootX;
  const yRoot = high ? R * 0.42 : -R * 0.34;
  const zRootLE = high
    ? 0.14 * L
    : fam === 'light'
      ? (isBusJet ? 0.055 : 0.11) * L
      : 0.045 * L;
  const thickRoot = isWingTurboprop ? 0.16 : 0.14;
  const thickTip = 0.1;

  const yAt = (x: number): number => yRoot + Math.tan(dihedral) * (x - rootX);
  const zLEAt = (x: number): number => zRootLE - Math.tan(sweep) * (x - rootX);
  const chordAt = (x: number): number =>
    lerp(rootChord, rootChord * taper, clamp((x - rootX) / span, 0, 1));

  const buildWingSide = (mirror: number): void => {
    const fractions = [0, 0.22, 0.48, 0.74, 1];
    const stations = fractions.map((f) => {
      const x = rootX + span * f;
      return {
        le: new THREE.Vector3(mirror * x, yAt(x), zLEAt(x)),
        chordDir: new THREE.Vector3(0, 0, -1),
        chord: chordAt(x) * (f === 0 ? 1.06 : 1),
        thickness: lerp(thickRoot, thickTip, f),
      };
    });
    addMesh(ctx, createLoftGeometry(stations, 7), ctx.matWing, { parent: root });

    // Wing-root fairing bulge.
    const fairing = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), ctx.matWing);
    fairing.scale.set(R * 0.36, R * 0.34, rootChord * 0.82);
    fairing.position.set(mirror * R * 0.66, yRoot - R * 0.04, zRootLE - rootChord * 0.5);
    fairing.castShadow = true;
    root.add(fairing);

    // Flap track fairings for airliner families.
    if (fam === 'narrowbody' || fam === 'widebody' || fam === 'regional') {
      for (const f of [0.34, 0.58, 0.82]) {
        const x = rootX + span * f;
        const c = chordAt(x);
        const rad = Math.max(0.05, c * 0.032);
        const geo = new THREE.CapsuleGeometry(rad, c * 0.34, 4, 8);
        geo.rotateX(Math.PI / 2);
        const pod = addMesh(ctx, geo, ctx.matWing, { parent: root });
        pod.position.set(mirror * x, yAt(x) - c * 0.075 - rad * 0.25, zLEAt(x) - c * 0.86);
      }
    }

    const tipX = semi;
    const tipY = yAt(tipX);
    const tipLE = zLEAt(tipX);
    const tipChord = chordAt(tipX);
    let lightPos: any = new THREE.Vector3(
      mirror * tipX,
      tipY + Math.max(0.02, R * 0.05),
      tipLE - tipChord * 0.35,
    );

    if (spec.winglets) {
      const wlHeight = clamp(W * 0.07, 0.45, 2.8);
      const tilt = (isBusJet || isSingle || fam === 'turboprop' ? 14 : 17) * DEG;
      const wlSweep = (fam === 'light' || fam === 'turboprop' ? 26 : 32) * DEG;
      const wlStation = (f: number, grow = 1): LoftStation => {
        const y = tipY + Math.cos(tilt) * wlHeight * f;
        const x = tipX + Math.sin(tilt) * wlHeight * f;
        const z = tipLE - Math.tan(wlSweep) * wlHeight * f + tipChord * 0.03;
        return {
          le: new THREE.Vector3(mirror * x, y, z),
          chordDir: new THREE.Vector3(0, 0, -1),
          chord: tipChord * lerp(0.92, 0.3, f) * grow,
          thickness: lerp(0.1, 0.075, f) * (grow > 1 ? 1.08 : 1),
        };
      };
      const wlStations = [0, 0.34, 0.68, 1].map((f) => wlStation(f));
      addMesh(ctx, createLoftGeometry(wlStations, 6), ctx.matWing, { parent: root });
      // Accent cap over the top of the winglet.
      const cap = addMesh(
        ctx,
        createLoftGeometry([wlStation(0.84, 1.02), wlStation(1, 1.02)], 5),
        ctx.matAccent,
        { parent: root, cast: false },
      );
      cap.renderOrder = 1;
      lightPos = new THREE.Vector3(
        mirror * (tipX + Math.sin(tilt) * wlHeight),
        tipY + Math.cos(tilt) * wlHeight + 0.03,
        tipLE - Math.tan(wlSweep) * wlHeight - tipChord * 0.25,
      );
    }

    // Port (left) is red, starboard (right) is green.
    addNavLight(ctx, mirror < 0 ? '#ff3d3d' : '#2fe873', lightPos);
  };

  buildWingSide(1);
  buildWingSide(-1);

  // High-wing struts (e.g. Cessna 172).
  if (spec.wingStruts) {
    for (const mirror of [1, -1]) {
      const x = semi * 0.44;
      const a = new THREE.Vector3(mirror * R * 0.82, -R * 0.55, L * 0.05);
      const b = new THREE.Vector3(
        mirror * x,
        yAt(x) - chordAt(x) * 0.035,
        zLEAt(x) - chordAt(x) * 0.38,
      );
      addStrut(ctx, a, b, Math.max(0.02, R * 0.055), ctx.matWing);
    }
  }

  // ── Vertical fin ───────────────────────────────────────────────────────
  const finBaseY = isBusJet ? R * 0.45 : R * 0.55;
  const finTipY = -R + H * 0.95;
  const finBaseLEz = isBusJet || fam === 'turboprop' ? -0.29 * L : -0.315 * L;
  const finRootChord =
    L * (spec.tTail ? (fam === 'turboprop' ? 0.155 : 0.15) : fam === 'light' ? 0.16 : 0.135);
  const finTipChord = finRootChord * (spec.tTail ? 0.4 : fam === 'light' ? 0.48 : 0.33);
  const finSweep =
    (spec.tTail ? (fam === 'turboprop' ? 30 : 36) : fam === 'light' ? 30 : fam === 'turboprop' ? 32 : 38) *
    DEG;
  const finHeight = finTipY - finBaseY;
  const finStations: LoftStation[] = [0, 0.24, 0.5, 0.76, 1].map((f) => ({
    le: new THREE.Vector3(0, finBaseY + finHeight * f, finBaseLEz - Math.tan(finSweep) * finHeight * f),
    chordDir: new THREE.Vector3(0, 0, -1),
    chord: lerp(finRootChord, finTipChord, f),
    thickness: lerp(0.11, 0.08, f),
  }));
  addMesh(ctx, createLoftGeometry(finStations, 7), ctx.matTail, { parent: root });
  const finTopLEz = finBaseLEz - Math.tan(finSweep) * finHeight;

  // ── Horizontal stabiliser ──────────────────────────────────────────────
  const semiH = W * (fam === 'light' && !isBusJet ? 0.16 : 0.185);
  const rootChordH = L * (fam === 'light' ? 0.115 : 0.085);
  const taperH = 0.45;
  const sweepH = (fam === 'turboprop' || fam === 'light' ? 10 : 22) * DEG;
  let yH: number;
  let zLEH: number;
  if (spec.tTail) {
    yH = finTipY - 0.012 * H;
    zLEH = finTopLEz + rootChordH * 0.05;
  } else {
    zLEH = -0.5 * L + rootChordH + 0.012 * L;
    yH = upsweepAt(zLEH) + R * 0.2;
  }
  for (const mirror of [1, -1]) {
    const stations: LoftStation[] = [0, 0.3, 0.62, 1].map((f) => {
      const x = semiH * f;
      return {
        le: new THREE.Vector3(mirror * x, yH, zLEH - Math.tan(sweepH) * x),
        chordDir: new THREE.Vector3(0, 0, -1),
        chord: lerp(rootChordH, rootChordH * taperH, f),
        thickness: lerp(0.11, 0.09, f),
      };
    });
    addMesh(ctx, createLoftGeometry(stations, 6), ctx.matWing, { parent: root });
  }
  // White tail position light on the tail cone.
  addNavLight(ctx, '#ffffff', new THREE.Vector3(0, upsweep + rTip + 0.03, -L / 2 + 0.05), 0.8);

  // ── Fuselage windows / titles / registration ───────────────────────────
  buildFuselageDecals(ctx, fam === 'light' ? 0.3 : 0.2, fam === 'light' ? 0.46 : 0.32);

  // ── Engines ────────────────────────────────────────────────────────────
  if (spec.engineType === 'jet' && spec.enginePlacement === 'wing') {
    const engineR = Math.max(
      0.35,
      (spec.engineDiameterM ?? (fam === 'widebody' ? 2.5 : fam === 'regional' ? 1.5 : 2.0)) / 2,
    );
    const fractions = spec.engines >= 4 ? [0.3, 0.48] : [0.34];
    const lenN = engineR * 2.85;
    for (const frac of fractions) {
      for (const mirror of [1, -1]) {
        const x = mirror * frac * semi;
        const yWing = yAt(Math.abs(x));
        const le = zLEAt(Math.abs(x));
        const c = chordAt(Math.abs(x));
        const yN = yWing - c * 0.05 - engineR * 0.98 - Math.max(0.05, R * 0.04);
        const zN = le + 0.022 * L;
        addJetNacelle(ctx, new THREE.Vector3(x, yN, zN), engineR, lenN, ctx.matWing);
        const topY = yWing - c * 0.02;
        const botY = yN + engineR * 0.78;
        const hP = Math.max(0.1, topY - botY);
        const pylon = addMesh(ctx, new THREE.BoxGeometry(engineR * 0.2, hP, lenN * 0.7), ctx.matWing, {
          parent: root,
        });
        pylon.position.set(x, (topY + botY) / 2, zN + lenN * 0.04);
        pylon.rotation.x = -0.06;
      }
    }
  } else if (spec.engineType === 'jet' && spec.enginePlacement === 'tail') {
    const engineR = Math.max(0.35, (spec.engineDiameterM ?? 1.2) / 2);
    const lenN = engineR * 2.95;
    const zN = -0.215 * L;
    const yN = upsweepAt(zN) + R * 0.24 + engineR * 0.15;
    for (const mirror of [1, -1]) {
      const xN = mirror * (R * 0.84 + engineR * 0.88);
      addJetNacelle(ctx, new THREE.Vector3(xN, yN, zN), engineR, lenN, ctx.matSecondary);
      const pylon = addMesh(
        ctx,
        new THREE.BoxGeometry(engineR * 0.62, engineR * 0.5, lenN * 0.6),
        ctx.matWing,
        { parent: root },
      );
      pylon.position.set(mirror * (R * 0.8 + engineR * 0.36), yN, zN + lenN * 0.05);
    }
  } else if (isWingTurboprop) {
    const engineR = Math.max(0.3, (spec.engineDiameterM ?? 1.2) / 2);
    const lenN = engineR * 4.4;
    const propR = 0.074 * L;
    const fractions = spec.engines >= 4 ? [0.3, 0.48] : [0.3];
    for (const frac of fractions) {
      for (const mirror of [1, -1]) {
        const x = mirror * frac * semi;
        const yWing = yAt(Math.abs(x));
        const le = zLEAt(Math.abs(x));
        const yN = yWing - engineR * 0.28;
        const zN = le - lenN * 0.08;

        const cowlProfile = new THREE.SplineCurve([
          new THREE.Vector2(0.4 * engineR, -0.5 * lenN),
          new THREE.Vector2(0.6 * engineR, -0.34 * lenN),
          new THREE.Vector2(0.8 * engineR, -0.1 * lenN),
          new THREE.Vector2(0.92 * engineR, 0.12 * lenN),
          new THREE.Vector2(0.95 * engineR, 0.3 * lenN),
          new THREE.Vector2(0.82 * engineR, 0.43 * lenN),
          new THREE.Vector2(0.58 * engineR, 0.5 * lenN),
        ]).getPoints(18);
        const cowlGeo = new THREE.LatheGeometry(cowlProfile, 26);
        cowlGeo.rotateX(Math.PI / 2);
        const cowl = addMesh(ctx, cowlGeo, ctx.matWing, { parent: root });
        cowl.position.set(x, yN, zN);

        const intakeGeo = new THREE.CylinderGeometry(
          0.42 * engineR,
          0.56 * engineR,
          0.22 * lenN,
          22,
          1,
          true,
        );
        intakeGeo.rotateX(Math.PI / 2);
        const intake = addMesh(ctx, intakeGeo, ctx.matIntake, { parent: root, cast: false });
        intake.position.set(x, yN, zN + lenN * 0.475);

        const exGeo = new THREE.CylinderGeometry(0.15 * engineR, 0.19 * engineR, 0.5 * lenN, 12);
        exGeo.rotateX(Math.PI / 2 + 0.18);
        const exhaust = addMesh(ctx, exGeo, ctx.matDark, { parent: root, cast: false });
        exhaust.position.set(x - mirror * 0.42 * engineR, yN - 0.12 * engineR, zN - lenN * 0.33);

        const zProp = zN + lenN * 0.5 + 0.5 * engineR;
        const spinGeo = new THREE.ConeGeometry(0.4 * engineR, 1.25 * engineR, 18);
        spinGeo.rotateX(Math.PI / 2);
        const spinner = addMesh(ctx, spinGeo, ctx.matAccent, { parent: root });
        spinner.position.set(x, yN, zProp + 0.125 * engineR);

        addPropeller(ctx, new THREE.Vector3(x, yN, zProp), propR, 6);
      }
    }
  } else if (isSingle) {
    const rCowl = R * 1.05;
    const cowlLen = 0.105 * L * (high ? 1 : 1.05);
    const cowlProfile = new THREE.SplineCurve([
      new THREE.Vector2(1.0 * rCowl, -0.5 * cowlLen),
      new THREE.Vector2(1.07 * rCowl, -0.2 * cowlLen),
      new THREE.Vector2(1.0 * rCowl, 0.12 * cowlLen),
      new THREE.Vector2(0.8 * rCowl, 0.36 * cowlLen),
      new THREE.Vector2(0.55 * rCowl, 0.5 * cowlLen),
    ]).getPoints(16);
    const cowlGeo = new THREE.LatheGeometry(cowlProfile, 30);
    cowlGeo.rotateX(Math.PI / 2);
    const cowlZ = L / 2 - cowlLen * 0.35;
    const cowl = addMesh(ctx, cowlGeo, ctx.matWing, { parent: root });
    cowl.position.set(0, 0, cowlZ);
    const frontZ = cowlZ + cowlLen * 0.52;

    const exGeo = new THREE.CylinderGeometry(R * 0.075, R * 0.09, cowlLen * 0.42, 10);
    exGeo.rotateX(-Math.PI / 2 - 0.3);
    const exhaust = addMesh(ctx, exGeo, ctx.matDark, { parent: root, cast: false });
    exhaust.position.set(R * 0.6, -R * 0.48, L / 2 - cowlLen * 0.55);

    const propR = (high ? 0.115 : 0.093) * L;
    const zProp = frontZ + R * 0.15;
    const spinGeo = new THREE.ConeGeometry(R * 0.44, R * 0.95, 20);
    spinGeo.rotateX(Math.PI / 2);
    const spinner = addMesh(ctx, spinGeo, ctx.matAccent, { parent: root });
    spinner.position.set(0, 0, zProp - R * 0.1);
    addPropeller(ctx, new THREE.Vector3(0, 0, zProp), propR, high ? 2 : 4);
  }

  // ── Small surface details ──────────────────────────────────────────────
  if (fam === 'narrowbody' || fam === 'widebody' || fam === 'regional' || fam === 'turboprop') {
    // Blade antennas on the crown.
    for (const [zf, hf] of [
      [0.14, 1],
      [-0.03, 0.8],
    ] as Array<[number, number]>) {
      const h = R * 0.16 * hf;
      const antenna = addMesh(ctx, new THREE.BoxGeometry(R * 0.035, h, R * 0.3), ctx.matWing, {
        parent: root,
        cast: false,
      });
      antenna.position.set(0, R + h * 0.46, L * zf);
      antenna.rotation.x = -0.18;
    }
  }
  // Red anti-collision beacon on the crown.
  addNavLight(ctx, '#ff3d3d', new THREE.Vector3(0, R + Math.max(0.02, R * 0.015), L * 0.02), 0.6);
}

// ─────────────────────────────────────────────────────────────────────────────
// Helicopters (EC135 / EC145 style light twins)
// ─────────────────────────────────────────────────────────────────────────────

function buildHelicopter(ctx: BuildContext): void {
  const { L, W, H, R, spec, root } = ctx;

  // ── Cabin pod ──────────────────────────────────────────────────────────
  const podRearZ = -0.21 * L;
  const podFrontZ = 0.16 * L;
  const podLen = podFrontZ - podRearZ;
  const podProfile: any[] = [];
  const N = 48;
  for (let i = 0; i < N; i += 1) {
    const t = i / (N - 1);
    const z = podRearZ + t * podLen;
    let r: number;
    if (t < 0.22) {
      r = R * lerp(0.44, 0.96, smoothstep(t / 0.22));
    } else if (t <= 0.6) {
      r = R * (0.96 + 0.04 * Math.sin(((t - 0.22) / 0.38) * Math.PI));
    } else {
      const s = (t - 0.6) / 0.4;
      r = R * Math.pow(Math.max(0, 1 - Math.pow(s, 2.3)), 0.48);
    }
    podProfile.push(new THREE.Vector2(Math.max(r, 0.0001), z));
  }
  const podGeo = new THREE.LatheGeometry(podProfile, 40);
  podGeo.rotateX(Math.PI / 2);
  podGeo.scale(1, 1.12, 1);
  addMesh(ctx, podGeo, ctx.matFuselage, { parent: root });
  const podTop = R * 1.12;
  const podBottom = -R * 1.12;

  // ── Tail boom ──────────────────────────────────────────────────────────
  const boomProfile = new THREE.SplineCurve([
    new THREE.Vector2(0.013 * L, -0.5 * L),
    new THREE.Vector2(0.021 * L, -0.42 * L),
    new THREE.Vector2(0.033 * L, -0.32 * L),
    new THREE.Vector2(0.047 * L, -0.22 * L),
    new THREE.Vector2(0.064 * L, -0.15 * L),
  ]).getPoints(16);
  const boomGeo = new THREE.LatheGeometry(boomProfile, 24);
  boomGeo.rotateX(Math.PI / 2);
  addMesh(ctx, boomGeo, ctx.matWing, { parent: root });

  // Boom stripe (thin accent band toward the tail).
  const stripeProfile = [
    new THREE.Vector2(0.0235 * L, -0.37 * L),
    new THREE.Vector2(0.0265 * L, -0.35 * L),
    new THREE.Vector2(0.0305 * L, -0.29 * L),
    new THREE.Vector2(0.0285 * L, -0.285 * L),
  ];
  const stripeGeo = new THREE.LatheGeometry(stripeProfile, 24);
  stripeGeo.rotateX(Math.PI / 2);
  addMesh(ctx, stripeGeo, ctx.matAccent, { parent: root, cast: false });

  // ── Vertical fin + horizontal stabiliser ───────────────────────────────
  const finBaseY = 0.02 * L;
  const finTopY = 0.125 * L;
  const finBaseLEz = -0.405 * L;
  const finRootChord = 0.085 * L;
  const finTipChord = 0.048 * L;
  const finSweep = 22 * DEG;
  const finHeight = finTopY - finBaseY;
  const finStations: LoftStation[] = [0, 0.35, 0.7, 1].map((f) => ({
    le: new THREE.Vector3(0, finBaseY + finHeight * f, finBaseLEz - Math.tan(finSweep) * finHeight * f),
    chordDir: new THREE.Vector3(0, 0, -1),
    chord: lerp(finRootChord, finTipChord, f),
    thickness: lerp(0.12, 0.09, f),
  }));
  addMesh(ctx, createLoftGeometry(finStations, 6), ctx.matTail, { parent: root });

  const stabSemi = 0.07 * L;
  const stabChord = 0.05 * L;
  for (const mirror of [1, -1]) {
    const stabStations: LoftStation[] = [0, 0.5, 1].map((f) => {
      const x = stabSemi * f;
      return {
        le: new THREE.Vector3(mirror * x, 0.012 * L, -0.43 * L - Math.tan(14 * DEG) * x),
        chordDir: new THREE.Vector3(0, 0, -1),
        chord: lerp(stabChord, stabChord * 0.55, f),
        thickness: lerp(0.11, 0.09, f),
      };
    });
    addMesh(ctx, createLoftGeometry(stabStations, 5), ctx.matWing, { parent: root });
  }

  // ── Tail rotor ─────────────────────────────────────────────────────────
  const fenY = 0.07 * L;
  const fenZ = -0.452 * L;
  if (spec.fenestron) {
    // Shrouded Fenestron embedded in the fin base.
    const fenR = 0.034 * L;
    const shroud = addMesh(ctx, new THREE.TorusGeometry(fenR, fenR * 0.16, 10, 30), ctx.matAccent, {
      parent: root,
      cast: false,
    });
    shroud.geometry.rotateY(Math.PI / 2);
    shroud.position.set(0, fenY, fenZ);

    const backingMat = new THREE.MeshStandardMaterial({
      color: '#070b10',
      roughness: 0.7,
      metalness: 0.3,
      side: THREE.DoubleSide,
    });
    const backingGeo = new THREE.CircleGeometry(fenR * 0.9, 28);
    backingGeo.rotateY(Math.PI / 2);
    const backing = addMesh(ctx, backingGeo, backingMat, { parent: root, cast: false });
    backing.position.set(-0.004 * L, fenY, fenZ);

    const fenRotor = new THREE.Group();
    fenRotor.position.set(0.006 * L, fenY, fenZ);
    const bladeGeo = new THREE.BoxGeometry(fenR * 0.05, fenR * 1.72, fenR * 0.24);
    const tipGeo = new THREE.BoxGeometry(fenR * 0.06, fenR * 0.16, fenR * 0.25);
    tipGeo.translate(0, fenR * 0.82, 0);
    const tipGeo2 = tipGeo.clone();
    tipGeo2.translate(0, -fenR * 1.64, 0);
    for (let i = 0; i < 4; i += 1) {
      const pivot = new THREE.Group();
      pivot.rotation.x = (i / 4) * Math.PI;
      const blade = new THREE.Mesh(bladeGeo, ctx.matBlade);
      pivot.add(blade);
      const t1 = new THREE.Mesh(tipGeo, ctx.matPropTip);
      pivot.add(t1);
      const t2 = new THREE.Mesh(tipGeo2, ctx.matPropTip);
      pivot.add(t2);
      fenRotor.add(pivot);
    }
    const fenHub = new THREE.Mesh(
      new THREE.CylinderGeometry(fenR * 0.26, fenR * 0.26, fenR * 0.3, 14),
      ctx.matMetal,
    );
    fenHub.geometry.rotateZ(Math.PI / 2);
    fenRotor.add(fenHub);
    root.add(fenRotor);
    ctx.spinners.push({ object: fenRotor, axis: 'x', speed: 7 });
  } else {
    // Conventional open tail rotor on the starboard side of the fin.
    const tailRotor = new THREE.Group();
    tailRotor.position.set(0.03 * L, fenY, fenZ + 0.012 * L);
    const bladeGeo = new THREE.BoxGeometry(0.004 * L, 0.19 * L, 0.02 * L);
    const tipGeo = new THREE.BoxGeometry(0.005 * L, 0.03 * L, 0.022 * L);
    const t1 = tipGeo.clone();
    t1.translate(0, 0.085 * L, 0);
    const t2 = tipGeo.clone();
    t2.translate(0, -0.085 * L, 0);
    const blade = new THREE.Mesh(bladeGeo, ctx.matBlade);
    blade.castShadow = true;
    tailRotor.add(blade);
    tailRotor.add(new THREE.Mesh(t1, ctx.matPropTip));
    tailRotor.add(new THREE.Mesh(t2, ctx.matPropTip));
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011 * L, 0.011 * L, 0.025 * L, 12),
      ctx.matMetal,
    );
    hub.geometry.rotateZ(Math.PI / 2);
    tailRotor.add(hub);
    root.add(tailRotor);
    ctx.spinners.push({ object: tailRotor, axis: 'x', speed: 16 });
  }

  // ── Main rotor mast, cowling, rotor ────────────────────────────────────
  const hubY = podTop + 0.3 * (L / 12);
  const mastZ = 0.02 * L;
  const mastHeight = hubY - podTop + 0.14;
  const mast = addMesh(
    ctx,
    new THREE.CylinderGeometry(0.022 * L, 0.036 * L, mastHeight, 14),
    ctx.matMetal,
    { parent: root },
  );
  mast.position.set(0, podTop - 0.1 + mastHeight / 2, mastZ);

  // Engine cowling ("dog-house") on the cabin roof.
  const doghouse = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), ctx.matWing);
  doghouse.scale.set(R * 0.6, R * 0.46, L * 0.115);
  doghouse.position.set(0, podTop + 0.01, -0.045 * L);
  doghouse.castShadow = true;
  root.add(doghouse);
  for (const mirror of [1, -1]) {
    const exGeo = new THREE.CylinderGeometry(0.016 * L, 0.02 * L, 0.055 * L, 12);
    exGeo.rotateZ(mirror * Math.PI * 0.42);
    exGeo.rotateX(-0.35);
    const exhaust = addMesh(ctx, exGeo, ctx.matDark, { parent: root, cast: false });
    exhaust.position.set(mirror * R * 0.58, podTop + 0.02, -0.1 * L);
  }

  const rotor = new THREE.Group();
  rotor.position.set(0, hubY, mastZ);
  root.add(rotor);

  const rotorHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028 * L, 0.034 * L, 0.028 * L, 16),
    ctx.matDark,
  );
  rotorHub.position.y = 0.02 * L;
  rotor.add(rotorHub);
  const swash = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046 * L, 0.046 * L, 0.01 * L, 20),
    ctx.matMetal,
  );
  swash.position.y = -0.018 * L;
  rotor.add(swash);

  const rotorR = W / 2;
  const bladeRoot = 0.035 * L;
  const bladeRootChord = 0.056 * L;
  const bladeTipChord = 0.048 * L;
  const cone = Math.tan(1.6 * DEG);
  const bladeStations: LoftStation[] = [0, 0.32, 0.66, 1].map((f) => {
    const r = bladeRoot + (rotorR - bladeRoot) * f;
    const chord = lerp(bladeRootChord, bladeTipChord, f);
    return {
      le: new THREE.Vector3(r, 0.006 * L + cone * (r - bladeRoot), chord * 0.5),
      chordDir: new THREE.Vector3(0, 0, -1),
      chord,
      thickness: lerp(0.12, 0.09, f),
    };
  });
  const bladeHolder = new THREE.Group();
  const bladeMesh = new THREE.Mesh(createLoftGeometry(bladeStations, 6), ctx.matBlade);
  bladeMesh.castShadow = true;
  bladeHolder.add(bladeMesh);
  const tipCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.036 * L, 0.012 * L, bladeTipChord * 1.04),
    ctx.matPropTip,
  );
  tipCap.position.set(rotorR - 0.02 * L, 0.006 * L + cone * (rotorR - bladeRoot), 0);
  bladeHolder.add(tipCap);

  for (let i = 0; i < 4; i += 1) {
    const blade = i === 0 ? bladeHolder : bladeHolder.clone(true);
    blade.rotation.y = (i / 4) * Math.PI * 2;
    rotor.add(blade);
  }
  ctx.spinners.push({ object: rotor, axis: 'y', speed: 1.1 });

  // ── Skid landing gear ──────────────────────────────────────────────────
  const skidY = hubY + 0.1 - H;
  const skidX = 0.062 * L;
  const skidRad = 0.011 * L;
  for (const mirror of [1, -1]) {
    addStrut(
      ctx,
      new THREE.Vector3(mirror * skidX, skidY, -0.18 * L),
      new THREE.Vector3(mirror * skidX, skidY, 0.17 * L),
      skidRad,
      ctx.matMetal,
    );
    addStrut(
      ctx,
      new THREE.Vector3(mirror * skidX, skidY, 0.17 * L),
      new THREE.Vector3(mirror * skidX, skidY + 0.11 * L, 0.225 * L),
      skidRad,
      ctx.matMetal,
    );
    for (const zf of [0.09, -0.07]) {
      addStrut(
        ctx,
        new THREE.Vector3(mirror * skidX, skidY, zf * L),
        new THREE.Vector3(0, podBottom + 0.05 * L, zf * L),
        skidRad * 0.85,
        ctx.matMetal,
      );
    }
    const skidFoot = addMesh(
      ctx,
      new THREE.CylinderGeometry(skidRad * 1.15, skidRad * 1.15, 0.02 * L, 10),
      ctx.matDark,
      { parent: root, cast: false },
    );
    skidFoot.geometry.rotateX(Math.PI / 2);
    skidFoot.position.set(mirror * skidX, skidY, 0.0);
  }

  // ── Heli lights ────────────────────────────────────────────────────────
  addNavLight(ctx, '#ff3d3d', new THREE.Vector3(0, finTopY + 0.022, finBaseLEz - 0.02 * L), 0.8);
  addNavLight(ctx, '#ffffff', new THREE.Vector3(0, 0.012 * L, -0.5 * L + 0.02 * L), 0.7);
  addNavLight(ctx, '#ff3d3d', new THREE.Vector3(-0.075 * L, podTop * 0.55, 0.02 * L), 0.55);
  addNavLight(ctx, '#2fe873', new THREE.Vector3(0.075 * L, podTop * 0.55, 0.02 * L), 0.55);
}

// ─────────────────────────────────────────────────────────────────────────────
// Public builder
// ─────────────────────────────────────────────────────────────────────────────

function defaultFuselageRadius(spec: AircraftModelSpec): number {
  if (spec.fuselageDiameterM) return spec.fuselageDiameterM / 2;
  switch (spec.family) {
    case 'helicopter':
      return 0.09 * spec.dimensionsM.length;
    case 'widebody':
      return 2.82;
    case 'regional':
      return 1.35;
    case 'turboprop':
      return 1.385;
    case 'light':
      return 0.62;
    case 'narrowbody':
    case 'generic':
    default:
      return 1.95;
  }
}

export function buildAircraft(
  spec: AircraftModelSpec,
  registration: string | null,
  options: BuildOptions,
): BuiltAircraft {
  const livery = spec.livery ?? NEUTRAL_LIVERY;
  const hasAirlineLivery = spec.livery !== null;
  const assets = options.assets ?? EMPTY_AIRLINE_ASSETS;
  const L = spec.dimensionsM.length;
  const W = spec.dimensionsM.wingspan;
  const H = spec.dimensionsM.height;
  const R = defaultFuselageRadius(spec);
  const isHeli = spec.family === 'helicopter';
  const maxAnisotropy = options.maxAnisotropy;

  const root = new THREE.Group();
  root.name = 'flightsie-aircraft';

  const fuselageTex = createFuselageTexture(
    {
      primary: livery.primary,
      secondary: livery.secondary,
      accent: livery.accent,
      cockpit: isHeli ? 'heli' : 'airliner',
    },
    maxAnisotropy,
  );
  const tailTex = createTailTexture(
    {
      primary: livery.primary,
      secondary: livery.secondary,
      accent: livery.accent,
      tailImage: assets.tail,
      logoImage: assets.logo,
      logoWhiteImage: assets.logoWhite,
    },
    maxAnisotropy,
  );
  const fanTex = createFanTexture(livery.accent, maxAnisotropy);

  const paint = (color: string, extra: Record<string, unknown> = {}) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.55,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.9,
      ...extra,
    });

  const ctx: BuildContext = {
    spec,
    livery,
    assets,
    hasAirlineLivery,
    registration,
    L,
    W,
    H,
    R,
    maxAnisotropy,
    root,
    spinners: [],
    ownedTextures: [fuselageTex, tailTex, fanTex],
    matFuselage: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: fuselageTex,
      roughness: 0.36,
      metalness: 0.1,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.95,
    }),
    // Wings, pylons and engine cowlings are normally near-white/grey even when
    // the fuselage carries a strong brand colour (e.g. easyJet orange).
    matWing: paint(isLightColor(livery.primary) ? livery.primary : mixHex(livery.primary, '#F4F6F9', 0.86)),
    matSecondary: paint(livery.secondary),
    matTail: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tailTex,
      roughness: 0.35,
      metalness: 0.1,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.95,
    }),
    matAccent: paint(livery.accent, { roughness: 0.3, metalness: 0.16 }),
    matDark: new THREE.MeshStandardMaterial({ color: '#1b2530', roughness: 0.52, metalness: 0.62 }),
    matMetal: new THREE.MeshStandardMaterial({ color: '#b9c4cf', roughness: 0.26, metalness: 0.9 }),
    matIntake: new THREE.MeshStandardMaterial({
      color: '#070c12',
      roughness: 0.68,
      metalness: 0.35,
      side: THREE.DoubleSide,
    }),
    matBlade: new THREE.MeshStandardMaterial({ color: '#1c232c', roughness: 0.46, metalness: 0.55 }),
    matPropTip: new THREE.MeshStandardMaterial({
      color: '#F2C230',
      roughness: 0.4,
      metalness: 0.2,
    }),
    matFan: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: fanTex,
      roughness: 0.38,
      metalness: 0.5,
      envMapIntensity: 0.8,
    }),
  };
  if (isHeli) buildHelicopter(ctx);
  else buildFixedWing(ctx);

  // Re-centre the model on its bounding-box centre so orbit target = origin.
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const centre = box.getCenter(new THREE.Vector3());
  root.position.set(-centre.x, -centre.y, -centre.z);

  const dispose = (): void => {
    const seenGeo = new Set<any>();
    const seenMat = new Set<any>();
    const seenTex = new Set<any>();
    root.traverse((object: any) => {
      if (object.geometry && !seenGeo.has(object.geometry)) {
        seenGeo.add(object.geometry);
        object.geometry.dispose?.();
      }
      const materials = Array.isArray(object.material)
        ? object.material
        : object.material
          ? [object.material]
          : [];
      for (const material of materials) {
        if (seenMat.has(material)) continue;
        seenMat.add(material);
        for (const key of Object.keys(material)) {
          const value = material[key];
          if (value && value.isTexture && !seenTex.has(value)) {
            seenTex.add(value);
            value.dispose?.();
          }
        }
        material.dispose?.();
      }
    });
    for (const texture of ctx.ownedTextures) {
      if (!seenTex.has(texture)) {
        seenTex.add(texture);
        texture.dispose?.();
      }
    }
  };

  return { group: root, spinners: ctx.spinners, dispose };
}
