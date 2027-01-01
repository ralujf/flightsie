import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'icons');
await mkdir(outDir, { recursive: true });

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0d2238"/>
      <stop offset="0.55" stop-color="#081525"/>
      <stop offset="1" stop-color="#050a13"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#93e8ff"/>
      <stop offset="0.55" stop-color="#2eb8f0"/>
      <stop offset="1" stop-color="#ffb454"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.74" cy="0.2" r="0.8">
      <stop offset="0" stop-color="#2eb8f0" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#2eb8f0" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <rect width="512" height="512" rx="116" fill="url(#glow)"/>
  <g fill="none" stroke="url(#accent)" stroke-linecap="round" opacity="0.55">
    <path d="M66 316c96 46 284 46 380 0" stroke-width="5" stroke-dasharray="3 18"/>
    <path d="M40 262c122 62 310 62 432 0" stroke-width="3.5" opacity="0.5"/>
  </g>
  <circle cx="256" cy="246" r="152" fill="#07121f" stroke="url(#accent)" stroke-width="7"/>
  <path d="M256 112c12.5 0 22.5 10 22.5 22.5v61l113 64.5v27l-113-33v61l33.5 25.5v20L256 342.5l-56 18v-20l33.5-25.5v-61l-113 33v-27l113-64.5v-61c0-12.5 10-22.5 22.5-22.5Z" fill="url(#accent)"/>
  <circle cx="394" cy="118" r="15" fill="#ffb454"/>
  <circle cx="394" cy="118" r="28" fill="none" stroke="#ffb454" stroke-width="4" opacity="0.4"/>
</svg>`;

await sharp(Buffer.from(svg)).png().toFile(path.join(outDir, 'icon-512.png'));
await sharp(Buffer.from(svg)).resize(192, 192).png().toFile(path.join(outDir, 'icon-192.png'));
await sharp(Buffer.from(svg)).resize(180, 180).png().toFile(path.join(outDir, 'apple-touch-icon.png'));
await sharp(Buffer.from(svg)).resize(32, 32).png().toFile(path.join(outDir, 'favicon-32.png'));
await sharp(Buffer.from(svg)).resize(512, 512).png().toFile(path.join(outDir, 'maskable-512.png'));
console.log('Generated icons in', outDir);
