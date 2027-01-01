import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIVERY_PRESETS } from './model';
import { AIRLINE_ASSETS } from './airline-assets.generated';

const publicDir = path.resolve(process.cwd(), 'public');

describe('bundled airline marks', () => {
  it('covers every configured livery preset', () => {
    const presetKeys = LIVERY_PRESETS.map((preset) => preset.key).sort();
    expect(Object.keys(AIRLINE_ASSETS).sort()).toEqual(presetKeys);
  });

  it('points at existing same-origin logo, white-logo and tail PNG files', () => {
    const seen = new Set<string>();
    for (const [key, entry] of Object.entries(AIRLINE_ASSETS)) {
      expect(entry.logo, `${key} logo`).toMatch(/^\/airlines\/logos\/[A-Z0-9]+\.png$/);
      expect(entry.logoWhite, `${key} white logo`).toMatch(/^\/airlines\/logos\/[A-Z0-9]+-white\.png$/);
      expect(seen.has(entry.logo), `${key} duplicate logo URL`).toBe(false);
      seen.add(entry.logo);

      for (const url of [entry.logo, entry.logoWhite]) {
        expect(existsSync(path.join(publicDir, url)), `${key} missing ${url}`).toBe(true);
      }
      if (entry.tail !== null) {
        expect(entry.tail, `${key} tail`).toMatch(/^\/airlines\/tails\/[A-Z0-9]+\.png$/);
        expect(existsSync(path.join(publicDir, entry.tail)), `${key} missing ${entry.tail}`).toBe(true);
      }
    }
  });

  it('ships tail-fin artwork for the expected carriers', () => {
    const withTails = Object.entries(AIRLINE_ASSETS)
      .filter(([, entry]) => entry.tail !== null)
      .map(([key]) => key)
      .sort();
    expect(withTails).toEqual(['AEE', 'DLH', 'EIN', 'ICE', 'ITY', 'KLM', 'RYR', 'SWR', 'THY', 'TRA']);
  });
});
