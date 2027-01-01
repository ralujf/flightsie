/**
 * Minimal ambient typings for the subset of Three.js used by the viewer.
 *
 * The project does not depend on `@types/three` (dependencies are frozen for
 * this feature branch), so we declare the runtime API surface we actually
 * touch. Members are intentionally permissive — the geometry builders are
 * validated at runtime and by `next build`, not by hand-written 3D types.
 */

declare module 'three' {
  export class Object3D {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class Scene extends Object3D {}
  export class Group extends Object3D {}
  export class Mesh extends Object3D {}
  export class PerspectiveCamera extends Object3D {}
  export class DirectionalLight extends Object3D {}
  export class HemisphereLight extends Object3D {}
  export class AmbientLight extends Object3D {}
  export class WebGLRenderer {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class Box3 {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class Vector2 {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class Vector3 {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class Spherical {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class Color {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class Texture {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class CanvasTexture extends Texture {
    constructor(...args: any[]);
  }
  export class BufferGeometry {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class LatheGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class CylinderGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class SphereGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class BoxGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class PlaneGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class CircleGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class ConeGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class TorusGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class CapsuleGeometry extends BufferGeometry {
    constructor(...args: any[]);
  }
  export class Float32BufferAttribute {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class Material {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class MeshStandardMaterial extends Material {
    constructor(...args: any[]);
  }
  export class MeshPhysicalMaterial extends Material {
    constructor(...args: any[]);
  }
  export class MeshBasicMaterial extends Material {
    constructor(...args: any[]);
  }
  export class ShadowMaterial extends Material {
    constructor(...args: any[]);
  }
  export class SplineCurve {
    [key: string]: any;
    constructor(...args: any[]);
  }
  export class PMREMGenerator {
    [key: string]: any;
    constructor(...args: any[]);
  }

  export const ACESFilmicToneMapping: number;
  export const SRGBColorSpace: string;
  export const DoubleSide: number;
  export const PCFShadowMap: number;
  export const LinearMipmapLinearFilter: number;
  export const LinearFilter: number;
  export const AdditiveBlending: number;
  export const MOUSE: { [key: string]: number };
  export const TOUCH: { [key: string]: number };
  export const MathUtils: {
    degToRad(degrees: number): number;
    radToDeg(radians: number): number;
    clamp(value: number, min: number, max: number): number;
    lerp(x: number, y: number, t: number): number;
    [key: string]: any;
  };
}

declare module 'three/examples/jsm/controls/OrbitControls.js' {
  export class OrbitControls {
    [key: string]: any;
    constructor(camera: any, domElement?: any);
  }
}

declare module 'three/examples/jsm/environments/RoomEnvironment.js' {
  export class RoomEnvironment {
    [key: string]: any;
    constructor(...args: any[]);
  }
}
