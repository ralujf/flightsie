/**
 * Client-side loader for bundled airline marks (logos, white logo variants and
 * tail designs) used by the procedural livery textures.
 *
 * The images are rasterised at build time from Soaring Symbols SVGs (and the
 * public pics.avs.io endpoint for Sky Express / SunExpress) by
 * scripts/fetch-airline-assets.mjs. They are trademarks of their respective
 * airlines and are used here only to identify the operating carrier; see
 * docs/AIRLINE_LOGOS.md.
 */
import { AIRLINE_ASSETS, type AirlineAssetUrls } from './airline-assets.generated';

export interface AirlineAssetImages {
  logo: HTMLImageElement | null;
  logoWhite: HTMLImageElement | null;
  tail: HTMLImageElement | null;
}

export const EMPTY_AIRLINE_ASSETS: AirlineAssetImages = Object.freeze({
  logo: null,
  logoWhite: null,
  tail: null,
});

const pendingByKey = new Map<string, Promise<AirlineAssetImages>>();

export function getAirlineAssetUrls(key: string | null | undefined): AirlineAssetUrls | null {
  if (!key) return null;
  return AIRLINE_ASSETS[key.trim().toUpperCase()] ?? null;
}

function loadImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image.naturalWidth > 0 ? image : null);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/**
 * Resolve the bundled logo / tail images for a livery preset. Never rejects:
 * missing or broken assets resolve to `null` so the texture painter can fall
 * back to typographic titles and the geometric tail design.
 */
export function loadAirlineAssets(key: string | null | undefined): Promise<AirlineAssetImages> {
  const urls = getAirlineAssetUrls(key);
  if (!urls) return Promise.resolve(EMPTY_AIRLINE_ASSETS);
  const cacheKey = key!.trim().toUpperCase();
  const existing = pendingByKey.get(cacheKey);
  if (existing) return existing;

  const pending = Promise.all([
    loadImage(urls.logo),
    loadImage(urls.logoWhite),
    loadImage(urls.tail),
  ])
    .then(([logo, logoWhite, tail]) => ({ logo, logoWhite, tail }))
    .catch(() => EMPTY_AIRLINE_ASSETS);
  pendingByKey.set(cacheKey, pending);
  return pending;
}

export function __clearAirlineAssetCache(): void {
  pendingByKey.clear();
}
