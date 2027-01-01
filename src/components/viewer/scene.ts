/**
 * Imperative Three.js scene controller for the Flightsie aircraft viewer.
 *
 * Dynamically imported from `AircraftViewer.tsx` so Three.js never loads on
 * the server or on devices without WebGL2. Owns the renderer, camera, orbit
 * controls, lighting rig, resize/visibility observation and all disposal.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AircraftModelSpec } from '@/lib/aircraft/model';
import { loadAirlineAssets } from '@/lib/aircraft/assets';
import { buildAircraft, type BuiltAircraft } from './geometry';

export interface SceneCallbacks {
  onReady: () => void;
  onError: (message: string) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

const DEG = Math.PI / 180;
const FOV = 33;
/** Fraction of the half-viewport the default hero framing may fill. */
const FILL = 1.0;
/** Extra pull-in so the default 3/4 view feels like a product hero shot. */
const FRAME_SCALE = 0.84;
const RESET_DURATION_MS = 380;
const AUTO_ROTATE_SPEED = 1.0;

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface SphericalTriple {
  radius: number;
  phi: number;
  theta: number;
}

export class AircraftScene {
  private readonly container: HTMLElement;
  private callbacks: SceneCallbacks;

  private canvas: HTMLCanvasElement | null = null;
  private renderer: any = null;
  private scene: any = null;
  private camera: any = null;
  private controls: any = null;

  private envTarget: any = null;
  private keyLight: any = null;
  private rimLight: any = null;
  private fillLight: any = null;
  private shadowPlane: any = null;
  private extraDisposables: any[] = [];

  private aircraftRoot: any = null;
  private built: BuiltAircraft | null = null;
  /** Monotonic token that invalidates stale async model builds. */
  private buildToken = 0;

  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;

  private disposed = false;
  private initialised = false;
  private contextLost = false;
  private visible = true;
  private running = false;
  private readyFired = false;
  private autoRotate = false;

  /** Unit vector from the orbit target toward the camera for the default hero view. */
  private defaultDir: any = new THREE.Vector3(0.6, 0.31, 0.74).normalize();
  private defaultDistance = 10;
  private lastDefaultDistance = 0;
  private halfExtents: any = new THREE.Vector3(5, 2, 5);
  private modelRadius = 6;

  private tween: {
    startTime: number;
    duration: number;
    from: SphericalTriple;
    to: SphericalTriple;
  } | null = null;
  private lastTime = 0;

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────

  init(): void {
    if (this.initialised || this.disposed) return;

    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;';
    this.container.appendChild(canvas);
    this.canvas = canvas;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer = renderer;

    const coarse =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const compact = Math.min(window.innerWidth || 1280, window.innerHeight || 800) < 820;
    const maxDpr = coarse || compact ? 1.75 : 2;
    renderer.setPixelRatio(Math.max(1, Math.min(window.devicePixelRatio || 1, maxDpr)));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    // Three r188 removed PCFSoftShadowMap; PCFShadowMap with a soft radius is the supported path.
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    this.scene = scene;

    // Studio image-based lighting for PBR paint reflections.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTarget = pmrem.fromScene(room, 0.035);
    room.dispose?.();
    pmrem.dispose?.();
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.85;
    this.envTarget = envTarget;

    const camera = new THREE.PerspectiveCamera(FOV, 16 / 10, 0.1, 1500);
    camera.position.copy(this.defaultDir).multiplyScalar(30);
    this.camera = camera;

    // Three-point studio rig + soft sky fill.
    const hemi = new THREE.HemisphereLight('#d9ecff', '#152334', 0.55);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff2dd', 2.5);
    key.castShadow = true;
    const shadowRes =
      !coarse && !compact && (renderer.capabilities.maxTextureSize || 2048) >= 4096 ? 2048 : 1024;
    key.shadow.mapSize.set(shadowRes, shadowRes);
    key.shadow.bias = -0.0004;
    key.shadow.radius = 3;
    scene.add(key);
    scene.add(key.target);
    this.keyLight = key;

    const rim = new THREE.DirectionalLight('#8ecdff', 1.55);
    scene.add(rim);
    this.rimLight = rim;

    const fill = new THREE.DirectionalLight('#bcd6ff', 0.55);
    scene.add(fill);
    this.fillLight = fill;

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.9;
    controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
    controls.autoRotate = false;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI - 0.12;
    controls.target.set(0, 0, 0);
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.addEventListener('start', this.handleControlStart);
    this.controls = controls;

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.handleResize);

    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          this.visible = entry ? entry.isIntersecting : true;
          this.updateLoop();
        },
        { threshold: 0.01, rootMargin: '80px' },
      );
      this.intersectionObserver.observe(this.container);
    }
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.initialised = true;
    this.resize();
  }

  async setAircraft(spec: AircraftModelSpec, registration: string | null): Promise<void> {
    if (!this.initialised || this.disposed || !this.scene || !this.renderer) return;
    const token = ++this.buildToken;

    // Wait for bundled airline logos / tail art for this livery. The loader
    // never rejects; missing assets resolve to null and the builder falls back
    // to its typographic title / painted tail.
    const assets = await loadAirlineAssets(spec.livery?.key ?? null);
    if (
      token !== this.buildToken ||
      this.disposed ||
      !this.initialised ||
      !this.scene ||
      !this.renderer
    ) {
      return;
    }

    this.clearAircraft();
    this.cancelTween();

    const built = buildAircraft(spec, registration, {
      maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      assets,
    });
    const rootGroup = new THREE.Group();
    rootGroup.name = 'aircraft-root';
    rootGroup.add(built.group);
    rootGroup.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(rootGroup);
    const size = box.getSize(new THREE.Vector3());
    const half = size.multiplyScalar(0.5);
    this.halfExtents.copy(half);
    this.modelRadius = Math.max(0.5, half.length());

    this.scene.add(rootGroup);
    this.aircraftRoot = rootGroup;
    this.built = built;

    this.configureStage();
    this.applyFraming();
    this.updateLoop();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.buildToken += 1;
    this.stopLoop();

    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    if (this.controls) {
      this.controls.removeEventListener('start', this.handleControlStart);
      this.controls.dispose();
      this.controls = null;
    }

    this.clearAircraft();
    if (this.shadowPlane && this.scene) {
      this.scene.remove(this.shadowPlane);
    }
    this.shadowPlane = null;
    for (const disposable of this.extraDisposables) disposable?.dispose?.();
    this.extraDisposables = [];

    if (this.envTarget) {
      this.envTarget.dispose?.();
      this.envTarget = null;
    }
    if (this.scene) {
      this.scene.environment = null;
      this.scene = null;
    }
    if (this.renderer) {
      const renderer = this.renderer;
      this.renderer = null;
      try {
        renderer.setAnimationLoop(null);
      } catch {
        /* ignore */
      }
      renderer.dispose?.();
      try {
        renderer.forceContextLoss?.();
      } catch {
        /* ignore */
      }
    }
    if (this.canvas) {
      this.canvas.remove();
      this.canvas = null;
    }
    this.camera = null;
  }

  // ── Public controls ──────────────────────────────────────────────────────

  setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
    if (this.controls) this.controls.autoRotate = enabled && !this.tween;
  }

  /** Reset the camera to the default 3/4 hero framing (tweened unless `instant`). */
  resetView(instant: boolean): void {
    if (!this.initialised || !this.controls || !this.camera || !this.aircraftRoot) return;
    this.tween = null;
    if (instant) {
      this.applyDefaultCamera();
      if (!this.running) this.renderOnce();
      return;
    }
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const fromSpherical = new THREE.Spherical().setFromVector3(offset);
    const targetOffset = this.defaultDir.clone().multiplyScalar(this.defaultDistance);
    const toSpherical = new THREE.Spherical().setFromVector3(targetOffset);
    let dTheta = toSpherical.theta - fromSpherical.theta;
    while (dTheta > Math.PI) dTheta -= Math.PI * 2;
    while (dTheta < -Math.PI) dTheta += Math.PI * 2;
    this.controls.target.set(0, 0, 0);
    this.tween = {
      startTime: -1,
      duration: RESET_DURATION_MS,
      from: { radius: fromSpherical.radius, phi: fromSpherical.phi, theta: fromSpherical.theta },
      to: { radius: toSpherical.radius, phi: toSpherical.phi, theta: fromSpherical.theta + dTheta },
    };
  }

  /** Orbit by yaw/pitch increments (radians) — used by keyboard controls. */
  orbitBy(deltaTheta: number, deltaPhi: number): void {
    if (!this.initialised || !this.controls || !this.camera) return;
    this.cancelTween();
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta += deltaTheta;
    spherical.phi = clampNum(
      spherical.phi + deltaPhi,
      this.controls.minPolarAngle + 0.001,
      this.controls.maxPolarAngle - 0.001,
    );
    offset.setFromSpherical(spherical);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update(0);
    if (!this.running) this.renderOnce();
  }

  /** Scale the orbit distance (factor < 1 zooms in). */
  zoomBy(factor: number): void {
    if (!this.initialised || !this.controls || !this.camera) return;
    this.cancelTween();
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const distance = clampNum(
      offset.length() * factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    offset.setLength(distance);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update(0);
    if (!this.running) this.renderOnce();
  }

  resize(): void {
    if (!this.initialised || this.disposed || !this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth || 1);
    const height = Math.max(1, this.container.clientHeight || 1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    if (this.aircraftRoot && this.controls) {
      if (this.controls.enabled && this.defaultDistance > 0) {
        const oldDefault = this.lastDefaultDistance || this.defaultDistance;
        const newDefault = this.computeFitDistance(this.camera.aspect);
        if (!this.tween) {
          const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
          const zoomRatio = oldDefault > 0 ? offset.length() / oldDefault : 1;
          const newDistance = clampNum(newDefault * zoomRatio, newDefault * 0.42, newDefault * 2.4);
          offset.setLength(newDistance);
          this.camera.position.copy(this.controls.target).add(offset);
        }
        this.defaultDistance = newDefault;
        this.lastDefaultDistance = newDefault;
        this.controls.minDistance = newDefault * 0.42;
        this.controls.maxDistance = newDefault * 2.4;
        this.camera.near = Math.max(0.05, newDefault * 0.01);
        this.camera.far = Math.max(200, newDefault * 12);
        this.camera.updateProjectionMatrix();
        if (!this.running) this.renderOnce();
      }
    }
  }

  // ── Internals ────────────────────────────────────────────────────────────

  private clearAircraft(): void {
    if (this.aircraftRoot && this.scene) {
      this.scene.remove(this.aircraftRoot);
    }
    this.built?.dispose();
    this.built = null;
    this.aircraftRoot = null;
    this.readyFired = false;
  }

  private configureStage(): void {
    const r = this.modelRadius;
    const he = this.halfExtents;
    const scene = this.scene;

    if (this.keyLight) {
      const key = this.keyLight;
      key.position.set(0.62, 1.05, 0.45).normalize().multiplyScalar(r * 3.2);
      key.target.position.set(0, 0, 0);
      key.target.updateMatrixWorld();
      const sc = key.shadow.camera;
      sc.left = -r * 1.15;
      sc.right = r * 1.15;
      sc.top = r * 1.15;
      sc.bottom = -r * 1.15;
      sc.near = Math.max(0.1, r * 0.4);
      sc.far = r * 7.5;
      sc.updateProjectionMatrix();
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = Math.max(0.01, r * 0.012);
    }
    if (this.rimLight) {
      this.rimLight.position.set(-0.85, 0.5, -0.9).normalize().multiplyScalar(r * 3.4);
    }
    if (this.fillLight) {
      this.fillLight.position.set(-0.5, 0.15, 0.95).normalize().multiplyScalar(r * 3.0);
    }

    if (!this.shadowPlane) {
      const geometry = new THREE.CircleGeometry(1, 56);
      geometry.rotateX(-Math.PI / 2);
      const material = new THREE.ShadowMaterial({ opacity: 0.3, transparent: true });
      const plane = new THREE.Mesh(geometry, material);
      plane.receiveShadow = true;
      plane.castShadow = false;
      plane.renderOrder = 0;
      this.extraDisposables.push(geometry, material);
      this.shadowPlane = plane;
      scene.add(plane);
    }
    this.shadowPlane.scale.setScalar(r * 2.6);
    this.shadowPlane.position.set(0, -he.y - r * 0.045, 0);
  }

  private computeFitDistance(aspect: number): number {
    const tanV = Math.tan((FOV * DEG) / 2);
    const tanH = tanV * Math.max(0.2, aspect);
    const forward = this.defaultDir.clone().negate();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(forward, up).normalize();
    const upCam = new THREE.Vector3().crossVectors(right, forward).normalize();
    const he = this.halfExtents;
    let distance = 0;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const corner = new THREE.Vector3(sx * he.x, sy * he.y, sz * he.z);
          const xc = corner.dot(right);
          const yc = corner.dot(upCam);
          const zc = corner.dot(forward);
          distance = Math.max(
            distance,
            Math.abs(xc) / (tanH * FILL) - zc,
            Math.abs(yc) / (tanV * FILL) - zc,
          );
        }
      }
    }
    return Math.max(distance * FRAME_SCALE, this.modelRadius * 1.05);
  }

  private applyFraming(): void {
    if (!this.camera || !this.controls) return;
    const aspect = this.camera.aspect || 16 / 10;
    const distance = this.computeFitDistance(aspect);
    this.defaultDistance = distance;
    this.lastDefaultDistance = distance;
    this.controls.minDistance = distance * 0.42;
    this.controls.maxDistance = distance * 2.4;
    this.camera.near = Math.max(0.05, distance * 0.01);
    this.camera.far = Math.max(200, distance * 12);
    this.camera.updateProjectionMatrix();
    this.applyDefaultCamera();
  }

  private applyDefaultCamera(): void {
    if (!this.camera || !this.controls) return;
    this.tween = null;
    this.camera.position.copy(this.defaultDir).multiplyScalar(this.defaultDistance);
    this.controls.target.set(0, 0, 0);
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update(0);
    this.controls.enableDamping = damping;
    this.controls.autoRotate = this.autoRotate && !this.tween;
  }

  private cancelTween(): void {
    this.tween = null;
  }

  private updateLoop(): void {
    if (!this.initialised || this.disposed || this.contextLost || !this.renderer) {
      this.stopLoop();
      return;
    }
    const hidden = typeof document !== 'undefined' && document.hidden;
    const shouldRun = this.visible && !hidden && this.aircraftRoot !== null;
    if (shouldRun && !this.running) {
      this.running = true;
      this.lastTime = 0;
      this.renderer.setAnimationLoop(this.tick);
    } else if (!shouldRun && this.running) {
      this.stopLoop();
    }
  }

  private stopLoop(): void {
    this.running = false;
    if (this.renderer) {
      try {
        this.renderer.setAnimationLoop(null);
      } catch {
        /* ignore */
      }
    }
  }

  private renderOnce(): void {
    if (this.disposed || this.contextLost || !this.renderer || !this.scene || !this.camera) return;
    if (!this.aircraftRoot) return;
    this.controls?.update(0);
    this.renderer.render(this.scene, this.camera);
    this.notifyReady();
  }

  private notifyReady(): void {
    if (this.readyFired || this.disposed || this.contextLost) return;
    this.readyFired = true;
    this.callbacks.onReady();
  }

  private tick = (now: number): void => {
    if (this.disposed || this.contextLost || !this.renderer || !this.scene || !this.camera) return;
    const dt =
      this.lastTime > 0 ? clampNum((now - this.lastTime) / 1000, 0, 0.06) : 1 / 60;
    this.lastTime = now;

    if (this.tween) {
      const tw = this.tween;
      if (tw.startTime < 0) tw.startTime = now;
      const raw = clampNum((now - tw.startTime) / tw.duration, 0, 1);
      const eased = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      const spherical = new THREE.Spherical(
        lerpNum(tw.from.radius, tw.to.radius, eased),
        lerpNum(tw.from.phi, tw.to.phi, eased),
        lerpNum(tw.from.theta, tw.to.theta, eased),
      );
      const offset = new THREE.Vector3().setFromSpherical(spherical);
      this.camera.position.copy(this.controls.target).add(offset);
      if (raw >= 1) this.tween = null;
    }

    this.controls.autoRotate = this.autoRotate && !this.tween;
    this.controls.update(dt);

    if (this.built) {
      for (const spinner of this.built.spinners) {
        spinner.object.rotation[spinner.axis] += spinner.speed * dt;
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.notifyReady();
  };

  private handleControlStart = (): void => {
    this.cancelTween();
  };

  private handleResize = (): void => {
    this.resize();
  };

  private handleVisibilityChange = (): void => {
    this.updateLoop();
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed) return;
    this.contextLost = true;
    this.updateLoop();
    this.callbacks.onContextLost();
  };

  private handleContextRestored = (): void => {
    if (this.disposed) return;
    this.callbacks.onContextRestored();
  };
}
