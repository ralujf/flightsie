# Airline logos and tail art

Flightsie applies **real airline brand marks** to the procedural aircraft models so a flight is identifiable at a glance. The geometry remains generated at runtime; the marks are pre-rendered PNG overlays bundled with the app.

## What is used where

- **Fuselage:** the carrier's full-colour logo (or a white silhouette on dark/saturated bodies such as easyJet orange) above the window row. Registration is placed above the window row near the tail.
- **Tail fin:** the carrier's actual tail-fin design where one is available; otherwise a brand-colour fin carrying the real airline logo. A geometric emblem is kept only as a last-resort fallback when no mark can load.
- **Representative:** the registration text and cheatlines are generated from the flight record; a logo/livery combination identifies the operating carrier but does not guarantee the exact paint scheme of the physical airframe.

| Preset key | Airline | Logo / tail source |
|---|---|---|
| DLH | Lufthansa | Soaring Symbols `airlines/lufthansa` (logo + tail) |
| EWG | Eurowings | Soaring Symbols `airlines/eurowings` |
| RYR | Ryanair | Soaring Symbols `airlines/ryanair` (logo + tail) |
| EJU | easyJet | Soaring Symbols `airlines/easyjet` (white logo variant on orange body) |
| WZZ | Wizz Air | Soaring Symbols `airlines/wizz-air` |
| AUA | Austrian Airlines | Soaring Symbols `airlines/austrian-airlines` |
| SAS | Scandinavian Airlines | Soaring Symbols `airlines/scandinavian-airlines` |
| KLM | KLM | Soaring Symbols `airlines/klm` (logo + tail) |
| AFR | Air France | Soaring Symbols `airlines/air-france` |
| BAW | British Airways | Soaring Symbols `airlines/british-airways` |
| SWR | SWISS | Soaring Symbols `airlines/swiss-international-air-lines` (logo + tail) |
| LOT | LOT Polish Airlines | Soaring Symbols `airlines/lot-polish-airlines` |
| THY | Turkish Airlines | Soaring Symbols `airlines/turkish-airlines` (logo + tail) |
| IBE | Iberia | Soaring Symbols `airlines/iberia` |
| TAP | TAP Air Portugal | Soaring Symbols `airlines/tap-air-portugal` |
| FIN | Finnair | Soaring Symbols `airlines/finnair` |
| VLG | Vueling | Soaring Symbols `airlines/vueling` |
| TRA | Transavia | Soaring Symbols `airlines/transavia` (logo + tail) |
| NOZ | Norwegian Air Shuttle | Soaring Symbols `airlines/norwegian-air-shuttle` |
| SEH | Sky Express | `pics.avs.io/200/50/GQ.png` (no Soaring Symbols entry) |
| AEE | Aegean Airlines | Soaring Symbols `airlines/aegean-airlines` (logo + tail) |
| BEL | Brussels Airlines | Soaring Symbols `airlines/brussels-airlines` |
| ITY | ITA Airways | Soaring Symbols `airlines/ita-airways` (logo + tail) |
| EIN | Aer Lingus | Soaring Symbols `airlines/aer-lingus` (logo + tail) |
| ICE | Icelandair | Soaring Symbols `airlines/icelandair` (logo + tail) |
| EXS | Jet2 | Soaring Symbols `airlines/jet2com` |
| SXS | SunExpress | `pics.avs.io/200/50/XQ.png` (no Soaring Symbols entry) |

Tail-fin designs were available for 9 of the 27 carriers at generation time; the other fins use the carrier's brand colours with its real logo on the fin.

## Attribution and trademark notice

- [Soaring Symbols](https://soaringsymbols.org) is a curated collection of 1,300+ airline logos, icons and tail designs. Its source code and catalogue are MIT-licensed; **the marks themselves are not**. Its [disclaimer](https://github.com/soaring-symbols/soaring-symbols/blob/main/DISCLAIMER.md) explains that marks remain the intellectual property of their airlines and may require the owner's permission for some uses. Most marks were drawn from airlines' own brand material or Wikimedia Commons files; CC-BY attributions, where applicable, are recorded in Soaring Symbols' `airlines.json`.
- Sky Express and SunExpress marks come from the public [pics.avs.io](https://pics.avs.io) airline logo endpoint because they were not present in Soaring Symbols.
- All airline names, logos and tail designs are trademarks and/or copyrighted works of their respective owners. Flightsie is not affiliated with, sponsored by or endorsed by any airline. The marks are used only to identify the operating carrier of a flight, not to suggest partnership or approval.
- The marks are not sold or sublicensed by this project. If you fork or reuse Flightsie commercially, review each carrier's brand guidelines and the Soaring Symbols disclaimer yourself. Rights holders can request removal or replacement of a mark; remove the corresponding files under `public/airlines/` and entry in the generated manifest or adjust `scripts/fetch-airline-assets.mjs`.

## Regenerating assets

```bash
npm run airline-assets
```

The script (`scripts/fetch-airline-assets.mjs`):

1. fetches `logo.svg` / `tail.svg` from Soaring Symbols raw GitHub for each mapped carrier (falling back to `pics.avs.io` for Sky Express/SunExpress);
2. rasterises logos to trimmed transparent PNGs (max 1024×240) and generates a white silhouette version for dark bodies;
3. rasterises tail designs to transparent 768×768 PNGs;
4. writes `public/airlines/logos/<KEY>.png`, `<KEY>-white.png`, `public/airlines/tails/<KEY>.png` and `src/lib/aircraft/airline-assets.generated.ts`.

The app loads these same-origin images before building a model (`src/lib/aircraft/assets.ts`) and caches them. If an image fails to load, the texture painter falls back to a typographic airline title and geometric tail design, so the viewer never breaks offline.
