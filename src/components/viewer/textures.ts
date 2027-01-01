/**
 * Procedural CanvasTexture generators for the Flightsie aircraft viewer.
 *
 * Everything is painted at runtime on <canvas> elements — no external image
 * assets, fonts or texture downloads are required. All models built from
 * these textures are representative procedural approximations; authored
 * GLB/.blend masters are tracked in issue #10.
 */
import * as THREE from 'three';
import type { AirlineAssetImages } from '@/lib/aircraft/assets';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

const FONT_STACK = '"Avenir Next", "Segoe UI", Arial, Helvetica, sans-serif';
const MONO_STACK = '"Cascadia Code", "Segoe UI Mono", Consolas, Arial, monospace';

export function hexToRgb(hex: string): RGB {
  const cleaned = hex.replace('#', '').trim();
  const full = cleaned.length === 3
    ? cleaned.split('').map((c) => c + c).join('')
    : cleaned.padEnd(6, '0').slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (Number.isNaN(value)) return { r: 128, g: 128, b: 128 };
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** Linear blend between two hex colours (t = 0 → a, t = 1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(ca.r + (cb.r - ca.r) * k, ca.g + (cb.g - ca.g) * k, ca.b + (cb.b - ca.b) * k);
}

export function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** WCAG relative luminance (0 = black, 1 = white). */
export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function isLightColor(hex: string): boolean {
  return luminance(hex) > 0.52;
}

/** Readable foreground (dark navy or white) for a coloured surface. */
export function contrastInk(background: string, dark = '#0B1B2E', light = '#FFFFFF'): string {
  return isLightColor(background) ? dark : light;
}

/** Ink colour for fuselage titles: a dark brand colour on white bodies, white on saturated bodies. */
export function titleInk(primary: string, secondary: string): string {
  if (!isLightColor(primary)) return '#FFFFFF';
  return luminance(secondary) < 0.22 ? secondary : '#0E2138';
}

function createCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is unavailable');
  return { canvas, ctx };
}

function toTexture(canvas: HTMLCanvasElement, maxAnisotropy: number): any {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, Math.min(8, maxAnisotropy || 1));
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, value: string): void {
  try {
    (ctx as unknown as { letterSpacing?: string }).letterSpacing = value;
  } catch {
    /* older engines simply ignore tracking */
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Fuselage skin (lathe UV: u = around circumference, v = tail → nose)
//   u = 0 bottom, 0.25 right, 0.5 top, 0.75 left, 1 bottom
// ─────────────────────────────────────────────────────────────────────────────

export interface FuselagePaintOptions {
  primary: string;
  secondary: string;
  accent: string;
  cockpit: 'airliner' | 'heli' | 'none';
}

export function paintFuselageCanvas(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  opts: FuselagePaintOptions,
): void {
  const { primary, secondary, accent, cockpit } = opts;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, W, H);

  // Soft lengthwise sheen: brighter nose (top of canvas = v 1), slightly deeper tail.
  const sheen = ctx.createLinearGradient(0, 0, 0, H);
  sheen.addColorStop(0, 'rgba(255,255,255,0.07)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.75, 'rgba(0,0,0,0.03)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // Belly (bottom of the fuselage is u = 0 and u = 1).
  const belly = mixHex(primary, '#7E8EA3', isLightColor(primary) ? 0.34 : 0.2);
  const bellyHalf = 0.105 * W;
  const bellyFeather = 0.032 * W;
  ctx.fillStyle = belly;
  ctx.fillRect(0, 0, bellyHalf, H);
  ctx.fillRect(W - bellyHalf, 0, bellyHalf, H);

  const featherRight = ctx.createLinearGradient(bellyHalf, 0, bellyHalf + bellyFeather, 0);
  featherRight.addColorStop(0, rgba(belly, 0.95));
  featherRight.addColorStop(0.55, rgba(belly, 0.45));
  featherRight.addColorStop(1, rgba(belly, 0));
  ctx.fillStyle = featherRight;
  ctx.fillRect(bellyHalf, 0, bellyFeather, H);

  const featherLeft = ctx.createLinearGradient(W - bellyHalf, 0, W - bellyHalf - bellyFeather, 0);
  featherLeft.addColorStop(0, rgba(belly, 0.95));
  featherLeft.addColorStop(0.55, rgba(belly, 0.45));
  featherLeft.addColorStop(1, rgba(belly, 0));
  ctx.fillStyle = featherLeft;
  ctx.fillRect(W - bellyHalf - bellyFeather, 0, bellyFeather, H);

  // Cheatline around the equator (u = 0.25 right side, 0.75 left side).
  const yStart = 0.012 * H;
  const yEnd = 0.955 * H;
  const sideU = [0.25, 0.75];
  for (const u0 of sideU) {
    const cx = u0 * W;
    const accentHalf = 0.0085 * W;
    const secondaryHalf = 0.003 * W;
    ctx.fillStyle = accent;
    ctx.fillRect(cx - accentHalf, yStart, accentHalf * 2, yEnd - yStart);
    // Thin pin-stripe just below the main stripe (toward the belly).
    const offset = (u0 === 0.25 ? -1 : 1) * 0.0165 * W;
    ctx.fillStyle = rgba(secondary, 0.82);
    ctx.fillRect(cx + offset - secondaryHalf, yStart, secondaryHalf * 2, yEnd - yStart);
    // Subtle highlight along the top edge of the stripe.
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(cx - accentHalf, yStart, Math.max(1, W * 0.0012), yEnd - yStart);
  }

  // Cockpit glazing painted into the lathe skin (u = around, v = along).
  const poly = (points: Array<[number, number]>, fill: string) => {
    ctx.beginPath();
    points.forEach(([u, v], index) => {
      const x = u * W;
      const y = (1 - v) * H;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const mirror = (points: Array<[number, number]>): Array<[number, number]> =>
    points.map(([u, v]) => [1 - u, v]);
  const glass = '#081522';
  const glassLight = '#17324a';
  const glint = 'rgba(150, 205, 255, 0.34)';

  if (cockpit === 'airliner') {
    // Side cockpit windows (right side + lathe mirror on the left).
    const sideRight: Array<[number, number]> = [
      [0.263, 0.878],
      [0.332, 0.884],
      [0.343, 0.912],
      [0.273, 0.904],
    ];
    // Forward windshield panels reaching toward the crown.
    const windshieldRight: Array<[number, number]> = [
      [0.356, 0.892],
      [0.438, 0.898],
      [0.462, 0.925],
      [0.372, 0.916],
    ];
    for (const pane of [sideRight, windshieldRight]) {
      poly(pane, glass);
      poly(mirror(pane), glass);
      poly(
        pane.map(([u, v]) => [u, v + 0.006] as [number, number]),
        glassLight,
      );
      poly(
        mirror(pane).map(([u, v]) => [u, v + 0.006] as [number, number]),
        glassLight,
      );
    }
    // Glare strokes along the upper frame of the windshield.
    ctx.strokeStyle = glint;
    ctx.lineWidth = Math.max(1.5, W * 0.0018);
    ctx.beginPath();
    ctx.moveTo(0.372 * W, (1 - 0.924) * H);
    ctx.lineTo(0.456 * W, (1 - 0.933) * H);
    ctx.moveTo((1 - 0.372) * W, (1 - 0.924) * H);
    ctx.lineTo((1 - 0.456) * W, (1 - 0.933) * H);
    ctx.stroke();
  } else if (cockpit === 'heli') {
    // Large wrap-around canopy typical of light twin helicopters.
    const sideWindow: Array<[number, number]> = [
      [0.282, 0.56],
      [0.352, 0.59],
      [0.368, 0.79],
      [0.332, 0.87],
      [0.286, 0.84],
    ];
    const windshield: Array<[number, number]> = [
      [0.376, 0.8],
      [0.452, 0.835],
      [0.492, 0.915],
      [0.418, 0.9],
      [0.366, 0.865],
    ];
    const chin: Array<[number, number]> = [
      [0.258, 0.4],
      [0.3, 0.385],
      [0.322, 0.49],
      [0.27, 0.515],
    ];
    for (const pane of [sideWindow, windshield, chin]) {
      poly(pane, glass);
      poly(mirror(pane), glass);
      const inner = pane.map(([u, v]) => [0.25 + (u - 0.25) * 0.82, 0.72 + (v - 0.72) * 0.82] as [number, number]);
      poly(inner, glassLight);
      poly(mirror(inner), glassLight);
    }
    ctx.strokeStyle = glint;
    ctx.lineWidth = Math.max(1.5, W * 0.002);
    ctx.beginPath();
    ctx.moveTo(0.392 * W, (1 - 0.83) * H);
    ctx.lineTo(0.448 * W, (1 - 0.856) * H);
    ctx.lineTo(0.474 * W, (1 - 0.9) * H);
    ctx.moveTo((1 - 0.392) * W, (1 - 0.83) * H);
    ctx.lineTo((1 - 0.448) * W, (1 - 0.856) * H);
    ctx.lineTo((1 - 0.474) * W, (1 - 0.9) * H);
    ctx.stroke();
  }
}

export function createFuselageTexture(opts: FuselagePaintOptions, maxAnisotropy: number): any {
  const { canvas, ctx } = createCanvas(1024, 1024);
  paintFuselageCanvas(ctx, canvas.width, canvas.height, opts);
  return toTexture(canvas, maxAnisotropy);
}

// ─────────────────────────────────────────────────────────────────────────────
// Cabin window strip + airline title + registration decal
// ─────────────────────────────────────────────────────────────────────────────

export interface DecalTextureOptions {
  side: 'left' | 'right';
  primary: string;
  secondary: string;
  accent: string;
  liveryName: string | null;
  registration: string | null;
  /** Physical length of the decal strip along the fuselage (m). */
  stripLengthM: number;
  /** Physical height of the decal strip (m). */
  decalHeightM: number;
  zForward: number;
  zRear: number;
  hasWindows: boolean;
  windowCount: number;
  windowPitch: number;
  zWindowFront: number;
  zRegistration: number;
  maxAnisotropy: number;
  /** Bundled real airline mark images (logo / white logo / tail) for this livery. */
  assets?: AirlineAssetImages | null;
}

export function createDecalTexture(opts: DecalTextureOptions): any | null {
  const {
    side,
    primary,
    secondary,
    accent,
    liveryName,
    registration,
    stripLengthM,
    decalHeightM,
    zForward,
    zRear,
    hasWindows,
    windowCount,
    windowPitch,
    zWindowFront,
    zRegistration,
    maxAnisotropy,
    assets,
  } = opts;

  if (!hasWindows && !liveryName && !registration) return null;

  const widthPx = stripLengthM > 26 ? 3072 : 2048;
  const pxPerM = widthPx / stripLengthM;
  const heightPx = Math.max(96, Math.round(decalHeightM * pxPerM));
  const { canvas, ctx } = createCanvas(widthPx, heightPx);

  ctx.clearRect(0, 0, widthPx, heightPx);

  // s = distance along the decal measured from its left edge in metres.
  const xOfZ = (z: number): number => {
    const s = side === 'right' ? zForward - z : z - zRear;
    return s * pxPerM;
  };
  // t = metres from the bottom of the decal; canvas y is measured from the top.
  const yOfT = (t: number): number => heightPx - t * pxPerM;

  const ink = titleInk(primary, secondary);
  const bodyIsLight = isLightColor(primary);
  // Slightly smaller cabins windows than the first pass: closer to the door-height
  // ovals on real narrowbodies and less likely to read as a dotted line at distance.
  const windowHeightM = Math.min(0.28, decalHeightM * 0.235);
  const windowWidthM = windowHeightM * 0.72;
  const tWindow = decalHeightM * 0.43;
  const yWindowCentre = yOfT(tWindow);
  const winH = windowHeightM * pxPerM;
  const winW = windowWidthM * pxPerM;

  if (hasWindows && windowCount > 0) {
    const glass = ctx.createLinearGradient(0, yWindowCentre - winH / 2, 0, yWindowCentre + winH / 2);
    glass.addColorStop(0, '#22384d');
    glass.addColorStop(0.45, '#0d1c2c');
    glass.addColorStop(1, '#060e18');
    for (let k = 0; k < windowCount; k += 1) {
      const z = zWindowFront - k * windowPitch;
      const cx = xOfZ(z);
      const x = cx - winW / 2;
      const y = yWindowCentre - winH / 2;
      if (x < winW * 0.3 || x + winW > widthPx - winW * 0.3) continue;
      roundRectPath(ctx, x, y, winW, winH, winW * 0.42);
      ctx.fillStyle = glass;
      ctx.fill();
      ctx.lineWidth = Math.max(1, winW * 0.055);
      ctx.strokeStyle = 'rgba(190, 222, 250, 0.22)';
      ctx.stroke();
      // Soft reflection sliver in the upper corner.
      roundRectPath(ctx, x + winW * 0.16, y + winH * 0.1, winW * 0.3, winH * 0.3, winW * 0.14);
      ctx.fillStyle = 'rgba(170, 215, 255, 0.16)';
      ctx.fill();
    }
  }

  // Airline brand mark above the window row. Real bundled logo artwork is
  // preferred; the typographic title remains as a fallback when a carrier has
  // no logo asset yet (or images are unavailable offline).
  if (liveryName) {
    const zTitle = windowCount > 0 ? zWindowFront - ((windowCount - 1) * windowPitch) / 2 : (zForward + zRear) / 2;
    const cx = xOfZ(zTitle);
    const cy = yOfT(decalHeightM * 0.8);
    const maxWidth = widthPx * 0.42;
    const maxHeight = decalHeightM * 0.36 * pxPerM;
    const logoImage = assets
      ? bodyIsLight
        ? assets.logo ?? assets.logoWhite
        : assets.logoWhite ?? assets.logo
      : null;
    let drewLogo = false;

    if (logoImage && logoImage.naturalWidth > 0 && logoImage.naturalHeight > 0) {
      const scale = Math.min(maxWidth / logoImage.naturalWidth, maxHeight / logoImage.naturalHeight);
      const drawW = logoImage.naturalWidth * scale;
      const drawH = logoImage.naturalHeight * scale;
      const x = cx - drawW / 2;
      const y = cy - drawH / 2;
      // Dark fuselage with only a full-colour logo available: use a subtle light
      // plaque so the mark stays legible instead of disappearing into the paint.
      const colourLogoOnDark = !bodyIsLight && logoImage === assets?.logo && logoImage !== assets?.logoWhite;
      if (colourLogoOnDark) {
        const pad = Math.max(3, drawH * 0.16);
        roundRectPath(ctx, x - pad, y - pad, drawW + pad * 2, drawH + pad * 2, Math.min(8, drawH * 0.2));
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fill();
      }
      ctx.save();
      ctx.globalAlpha = 0.97;
      ctx.drawImage(logoImage, x, y, drawW, drawH);
      ctx.restore();
      drewLogo = true;
    }

    if (!drewLogo) {
      const title = liveryName.toUpperCase();
      let fontPx = Math.min(0.4, decalHeightM * 0.27) * pxPerM;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ink;
      setLetterSpacing(ctx, `${(fontPx * 0.07).toFixed(1)}px`);
      ctx.font = `800 ${fontPx}px ${FONT_STACK}`;
      const measured = ctx.measureText(title).width;
      if (measured > maxWidth) {
        fontPx *= maxWidth / measured;
        ctx.font = `800 ${fontPx}px ${FONT_STACK}`;
        setLetterSpacing(ctx, `${(fontPx * 0.07).toFixed(1)}px`);
      }
      ctx.globalAlpha = 0.94;
      ctx.fillText(title, cx, cy);
      ctx.globalAlpha = 1;
    }
  }

  // Registration sits above the window row near the tail so it can never collide
  // with the cabin windows (the first version placed it at window height).
  if (registration) {
    const cx = xOfZ(zRegistration);
    const cy = yOfT(decalHeightM * 0.7);
    let fontPx = Math.min(0.24, decalHeightM * 0.18) * pxPerM;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink;
    setLetterSpacing(ctx, `${(fontPx * 0.04).toFixed(1)}px`);
    ctx.font = `800 ${fontPx}px ${FONT_STACK}`;
    const limit = widthPx * 0.11;
    let measured = ctx.measureText(registration).width;
    if (measured > limit) {
      fontPx *= limit / measured;
      ctx.font = `800 ${fontPx}px ${FONT_STACK}`;
      setLetterSpacing(ctx, `${(fontPx * 0.04).toFixed(1)}px`);
      measured = ctx.measureText(registration).width;
    }
    const margin = Math.max(winW * 0.7, widthPx * 0.012);
    const drawX = Math.min(widthPx - margin - measured / 2, Math.max(margin + measured / 2, cx));
    if (drawX + measured / 2 <= widthPx && drawX - measured / 2 >= 0) {
      ctx.fillText(registration, drawX, cy);
    }
  }

  if (typeof ctx.resetTransform === 'function') {
    ctx.resetTransform();
  }
  const texture = toTexture(canvas, maxAnisotropy);
  return texture;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tail fin texture (u = chord LE→TE, v = root→tip)
// ─────────────────────────────────────────────────────────────────────────────

export interface TailTextureOptions {
  primary: string;
  secondary: string;
  accent: string;
  /** Bundled tail-fin design image for this carrier (if one exists). */
  tailImage?: HTMLImageElement | null;
  /** Full-colour and white airline marks, used on the fin when no tail design exists. */
  logoImage?: HTMLImageElement | null;
  logoWhiteImage?: HTMLImageElement | null;
}

export function createTailTexture(opts: TailTextureOptions, maxAnisotropy: number): any {
  const { primary, secondary, accent, tailImage, logoImage, logoWhiteImage } = opts;
  const size = 512;
  const { canvas, ctx } = createCanvas(size, size);
  const W = size;
  const H = size;

  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, mixHex(secondary, '#ffffff', 0.14));
  base.addColorStop(0.55, secondary);
  base.addColorStop(1, mixHex(secondary, '#000000', 0.22));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Soft sheen band across the fin.
  const sheen = ctx.createLinearGradient(0, 0, W, H);
  sheen.addColorStop(0, 'rgba(255,255,255,0.1)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // Real carrier tail artwork, when bundled. The transparent areas of the
  // artwork intentionally reveal the brand-colour base painted above.
  if (tailImage && tailImage.naturalWidth > 0 && tailImage.naturalHeight > 0) {
    ctx.save();
    ctx.drawImage(tailImage, 0, 0, W, H);
    ctx.restore();
    const rootShade = ctx.createLinearGradient(0, H * 0.72, 0, H);
    rootShade.addColorStop(0, 'rgba(0,0,0,0)');
    rootShade.addColorStop(1, 'rgba(0,0,0,0.2)');
    ctx.fillStyle = rootShade;
    ctx.fillRect(0, H * 0.72, W, H * 0.28);
    ctx.fillStyle = rgba(mixHex(secondary, '#ffffff', 0.5), 0.35);
    ctx.fillRect(0, 0, W, Math.max(2, H * 0.01));
    return toTexture(canvas, maxAnisotropy);
  }

  const ink = contrastInk(secondary, '#0B1B2E', '#FFFFFF');

  // Swept accent band across the lower half of the fin.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, H * 0.68);
  ctx.lineTo(W, H * 0.54);
  ctx.lineTo(W, H * 0.61);
  ctx.lineTo(0, H * 0.75);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.95;
  ctx.fill();
  ctx.restore();

  // Thin contrasting pinstripe below the accent band.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, H * 0.79);
  ctx.lineTo(W, H * 0.65);
  ctx.lineTo(W, H * 0.675);
  ctx.lineTo(0, H * 0.815);
  ctx.closePath();
  ctx.fillStyle = rgba(ink, 0.82);
  ctx.fill();
  ctx.restore();

  // Brand mark on the fin. Prefer the actual bundled airline logo (white on
  // saturated/dark tails, full-colour on pale tails); fall back to a geometric
  // emblem only when no logo asset is available.
  const cx = W * 0.5;
  const cy = H * 0.36;
  const tailLogo = isLightColor(secondary)
    ? logoImage ?? logoWhiteImage
    : logoWhiteImage ?? logoImage;
  if (tailLogo && tailLogo.naturalWidth > 0 && tailLogo.naturalHeight > 0) {
    const maxW = W * 0.7;
    const maxH = H * 0.28;
    const scale = Math.min(maxW / tailLogo.naturalWidth, maxH / tailLogo.naturalHeight);
    const drawW = tailLogo.naturalWidth * scale;
    const drawH = tailLogo.naturalHeight * scale;
    ctx.save();
    ctx.globalAlpha = 0.97;
    ctx.drawImage(tailLogo, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    ctx.restore();
  } else {
    // Geometric fallback emblem: ring + stylised wing/arrow mark.
    const r = W * 0.135;
    ctx.save();
    ctx.strokeStyle = rgba(ink, 0.92);
    ctx.lineWidth = W * 0.026;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.66, cy + r * 0.16);
    ctx.lineTo(cx, cy - r * 0.56);
    ctx.lineTo(cx + r * 0.66, cy + r * 0.16);
    ctx.lineTo(cx, cy + r * 0.44);
    ctx.closePath();
    ctx.fillStyle = rgba(ink, 0.92);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.3, cy + r * 0.1);
    ctx.lineTo(cx, cy - r * 0.22);
    ctx.lineTo(cx + r * 0.3, cy + r * 0.1);
    ctx.lineTo(cx, cy + r * 0.24);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.restore();
  }

  // Top cap highlight.
  ctx.fillStyle = rgba(mixHex(secondary, '#ffffff', 0.5), 0.5);
  ctx.fillRect(0, 0, W, Math.max(2, H * 0.012));

  // A small brand-coloured corner keeps the base (root) from looking flat.
  ctx.fillStyle = rgba(primary, 0.14);
  ctx.fillRect(0, H * 0.9, W, H * 0.1);

  return toTexture(canvas, maxAnisotropy);
}

// ─────────────────────────────────────────────────────────────────────────────
// Turbofan fan disc
// ─────────────────────────────────────────────────────────────────────────────

export function createFanTexture(accent: string, maxAnisotropy: number): any {
  const size = 256;
  const { canvas, ctx } = createCanvas(size, size);
  const c = size / 2;
  const R = size * 0.5;

  const bg = ctx.createRadialGradient(c, c, R * 0.08, c, c, R);
  bg.addColorStop(0, '#1d2833');
  bg.addColorStop(0.55, '#0d141c');
  bg.addColorStop(1, '#05090e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const blades = 20;
  for (let i = 0; i < blades; i += 1) {
    const a = (i / blades) * Math.PI * 2;
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(a);
    const blade = ctx.createLinearGradient(0, -R * 0.22, 0, -R * 0.97);
    blade.addColorStop(0, 'rgba(160, 178, 198, 0.5)');
    blade.addColorStop(0.5, 'rgba(206, 220, 236, 0.78)');
    blade.addColorStop(1, 'rgba(120, 140, 162, 0.42)');
    ctx.beginPath();
    ctx.moveTo(-R * 0.035, -R * 0.2);
    ctx.quadraticCurveTo(R * 0.13, -R * 0.58, R * 0.2, -R * 0.95);
    ctx.lineTo(R * 0.1, -R * 0.97);
    ctx.quadraticCurveTo(R * 0.0, -R * 0.56, -R * 0.035, -R * 0.2);
    ctx.closePath();
    ctx.fillStyle = blade;
    ctx.fill();
    ctx.restore();
  }

  // Spinner swirl.
  ctx.save();
  ctx.translate(c, c);
  const swirl = ctx.createRadialGradient(-R * 0.08, -R * 0.08, R * 0.02, 0, 0, R * 0.24);
  swirl.addColorStop(0, '#ffffff');
  swirl.addColorStop(0.55, mixHex(accent, '#ffffff', 0.35));
  swirl.addColorStop(1, mixHex(accent, '#000000', 0.35));
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.23, 0, Math.PI * 2);
  ctx.fillStyle = swirl;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = R * 0.02;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 14, 22, 0.85)';
  ctx.fill();
  ctx.restore();

  // Outer rim shade.
  const rim = ctx.createRadialGradient(c, c, R * 0.8, c, c, R);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);

  return toTexture(canvas, maxAnisotropy);
}
