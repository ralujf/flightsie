/**
 * Downloads and pre-renders airline brand marks for the Three.js livery textures.
 *
 * Logo and tail artwork comes from Soaring Symbols (https://soaringsymbols.org)
 * where available; Sky Express and SunExpress fall back to the public
 * pics.avs.io airline logo endpoint. Marks remain the trademarks of their
 * respective airlines — see docs/AIRLINE_LOGOS.md before redistributing or
 * using this project commercially.
 *
 * Usage: npm run airline-assets
 * Outputs:
 *   public/airlines/logos/<KEY>.png (+ <KEY>-white.png)
 *   public/airlines/tails/<KEY>.png (when a tail design exists)
 *   src/lib/aircraft/airline-assets.generated.ts
 */
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logoDir = path.join(root, 'public', 'airlines', 'logos');
const tailDir = path.join(root, 'public', 'airlines', 'tails');
const manifestPath = path.join(root, 'src', 'lib', 'aircraft', 'airline-assets.generated.ts');

const CARRIERS = [
  { key: 'DLH', iata: 'LH', slug: 'lufthansa' },
  { key: 'EWG', iata: 'EW', slug: 'eurowings' },
  { key: 'RYR', iata: 'FR', slug: 'ryanair' },
  { key: 'EJU', iata: 'U2', slug: 'easyjet' },
  { key: 'WZZ', iata: 'W6', slug: 'wizz-air' },
  { key: 'AUA', iata: 'OS', slug: 'austrian-airlines' },
  { key: 'SAS', iata: 'SK', slug: 'scandinavian-airlines' },
  { key: 'KLM', iata: 'KL', slug: 'klm' },
  { key: 'AFR', iata: 'AF', slug: 'air-france' },
  { key: 'BAW', iata: 'BA', slug: 'british-airways' },
  { key: 'SWR', iata: 'LX', slug: 'swiss-international-air-lines' },
  { key: 'LOT', iata: 'LO', slug: 'lot-polish-airlines' },
  { key: 'THY', iata: 'TK', slug: 'turkish-airlines' },
  { key: 'IBE', iata: 'IB', slug: 'iberia' },
  { key: 'TAP', iata: 'TP', slug: 'tap-air-portugal' },
  { key: 'FIN', iata: 'AY', slug: 'finnair' },
  { key: 'VLG', iata: 'VY', slug: 'vueling' },
  { key: 'TRA', iata: 'HV', slug: 'transavia' },
  { key: 'NOZ', iata: 'DY', slug: 'norwegian-air-shuttle' },
  { key: 'SEH', iata: 'GQ', slug: null },
  { key: 'AEE', iata: 'A3', slug: 'aegean-airlines' },
  { key: 'BEL', iata: 'SN', slug: 'brussels-airlines' },
  { key: 'ITY', iata: 'AZ', slug: 'ita-airways' },
  { key: 'EIN', iata: 'EI', slug: 'aer-lingus' },
  { key: 'ICE', iata: 'FI', slug: 'icelandair' },
  { key: 'EXS', iata: 'LS', slug: 'jet2com' },
  { key: 'SXS', iata: 'XQ', slug: null },
];

await mkdir(logoDir, { recursive: true });
await mkdir(tailDir, { recursive: true });

async function fetchBuffer(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'flightsie-asset-builder' } });
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

function withSvgSize(svg, size) {
  return svg.replace(/<svg\b([^>]*)>/, (_match, attrs) => {
    const cleaned = attrs.replace(/\s(width|height)=("[^"]*"|'[^']*')/g, '');
    return `<svg${cleaned} width="${size}" height="${size}">`;
  });
}

async function renderSvg(raw, size) {
  const svg = withSvgSize(raw.toString('utf8'), size);
  return sharp(Buffer.from(svg), { density: 96 }).png().toBuffer();
}

async function trimAndFit(png, maxWidth, maxHeight) {
  let trimmed;
  try {
    trimmed = await sharp(png).trim({ threshold: 6 }).png().toBuffer();
  } catch {
    trimmed = png;
  }
  const meta = await sharp(trimmed).metadata();
  if (!meta.width || !meta.height) return null;
  return sharp(trimmed)
    .resize({ width: maxWidth, height: maxHeight, fit: 'inside', withoutEnlargement: false, kernel: 'lanczos3' })
    .png()
    .toBuffer();
}

async function whiteVersion(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

const manifest = {};
const report = [];

for (const carrier of CARRIERS) {
  const entry = { logo: `/airlines/logos/${carrier.key}.png`, logoWhite: `/airlines/logos/${carrier.key}-white.png`, tail: null };
  let logoPng = null;
  let source = '';
  let tailPng = null;

  if (carrier.slug) {
    const base = `https://raw.githubusercontent.com/soaring-symbols/soaring-symbols/main/airlines/${carrier.slug}`;
    const logoSvg = await fetchBuffer(`${base}/logo.svg`);
    if (logoSvg) {
      const rendered = await renderSvg(logoSvg, 768);
      logoPng = await trimAndFit(rendered, 1024, 240);
      source = `Soaring Symbols / airlines/${carrier.slug}/logo.svg`;
    }
    const tailSvg = await fetchBuffer(`${base}/tail.svg`);
    if (tailSvg) {
      tailPng = await renderSvg(tailSvg, 768);
      const tailMeta = await sharp(tailPng).metadata();
      tailPng = await sharp(tailPng).resize(768, 768, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      void tailMeta;
    }
  }

  if (!logoPng) {
    const avs = await fetchBuffer(`https://pics.avs.io/200/50/${carrier.iata}.png`);
    if (avs) {
      logoPng = await trimAndFit(avs, 1024, 240);
      source = `pics.avs.io / ${carrier.iata}.png`;
    }
  }

  if (!logoPng) {
    report.push(`${carrier.key}: NO LOGO FOUND`);
    continue;
  }

  await writeFile(path.join(logoDir, `${carrier.key}.png`), logoPng);
  await writeFile(path.join(logoDir, `${carrier.key}-white.png`), await whiteVersion(logoPng));

  if (tailPng) {
    await writeFile(path.join(tailDir, `${carrier.key}.png`), tailPng);
    entry.tail = `/airlines/tails/${carrier.key}.png`;
  }
  manifest[carrier.key] = entry;
  report.push(`${carrier.key} (${carrier.iata}): logo ${logoPng.length}B${entry.tail ? `, tail ${tailPng.length}B` : ', no tail design'} — ${source}`);
}

const lines = [
  '// AUTO-GENERATED by scripts/fetch-airline-assets.mjs — do not edit by hand.',
  '// Marks belong to their respective airlines; see docs/AIRLINE_LOGOS.md.',
  'export interface AirlineAssetUrls { logo: string; logoWhite: string; tail: string | null; }',
  '',
  `export const AIRLINE_ASSETS: Readonly<Record<string, AirlineAssetUrls>> = ${JSON.stringify(manifest, null, 2)};`,
  '',
];
await writeFile(manifestPath, lines.join('\n'));
console.log(report.join('\n'));
console.log(`\nWrote ${Object.keys(manifest).length} carriers to ${path.relative(root, manifestPath)}`);
