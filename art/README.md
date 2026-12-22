# ArghBox art

Logo, icons, social images and the "how it works" animation. All art is MIT licensed like the rest of the project. The fonts used for lettering keep their own licence (SIL OFL 1.1, see below).

The ArghBox name and logo are also trademarks of BinaryBanana LLC. The MIT licence covers these files. It does not let you use the logo as the logo of your own product or of a renamed fork. Using it to point at ArghBox is fine. See [TRADEMARKS.md](../TRADEMARKS.md).

The mark: a rounded tile split in half, with "?" on the dark half and "!" on the light-blue half. The "?" says help, and the "!" (the "argh") sets it apart from a site's own help or FAQ icon. It is drawn on a 24 x 24 grid like most icon sets, so it sits well next to other icons at 20 or 24 px.

The pixel cardboard box with a face is the mascot, a character and not the logo. It lives in the animation on [arghbox.com](https://arghbox.com) and in `how-it-works.gif`.

## Files

| File | Use |
| --- | --- |
| `logo-mark.svg` | The mark in its colours, 256 px. |
| `logo-mark-small.svg` | The same mark at 128 px. |
| `logo-horizontal.svg` / `.png` | Mark + "ArghBox" for light backgrounds. PNG is 2x. |
| `logo-horizontal-dark.svg` / `.png` | Same for dark backgrounds (light lettering, transparent). |
| `banner.svg` / `.png` | Banner, 1280x400 (PNG 2560x800), solid rounded background so it works on GitHub light and dark. |
| `how-it-works.gif` | The animated machine (feedback drops into the AI funnel, spam is rejected, a clean list comes out). 959x334, 10 fps, 10 s loop. Used in the README. |
| `how-it-works.png` | A still frame of the same machine, 2084x724. |
| `social-github.png` | GitHub social preview, 1280x640. Upload in repository settings. |
| `tab-icon.svg` | The icon in one colour (`currentColor`), for buttons and headers. The "?" is a real hole, so it works on any background. |
| `src/social.html` | Template for both social images (fonts from `fonts/`). |
| `src/svg-generator/gen.mjs` | Generates the SVGs (see "Provenance"). |
| `src/capture-machine.mjs` | Captures the GIF and still PNG from the arghbox.com home page. |
| `src/capture-demo.mjs` | Records `docs/images/demo.gif`, the hero of the README, from the GitHub Pages demo. |
| `fonts/` | Fonts and licences used for lettering. |

In `art/brand/`: `favicon.svg`, `favicon.ico` (16, 32, 48 px PNGs), `favicon-32.png`, `apple-touch-icon.png` (180), `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (mark inside the 60% safe zone), `site.webmanifest` (theme and background `#FFFFFF`), `og-image.png` (1200x630).

The widget's tab icon and the "Powered by ArghBox" credit mark are the same tile, inlined in `arghbox/arghbox.js` and `arghbox/arghbox-app.js`. `demo/index.html` and `docs/configuration.md` carry the path too: change them together. `favicon.svg` and `arghbox/admin/logo.svg` follow the colour scheme.

## Palette

| Role | Hex (light / dark) |
| --- | --- |
| Page | `#FFFFFF` / `#0E131B` |
| Band | `#EEF2F6` / `#141A24` |
| Card | `#FFFFFF` / `#1A2130` |
| Ink (outlines, text) | `#1E2430` / `#E8EDF5` |
| Muted text | `#5B6475` / `#A3AEC2` |
| Lines | `#E2E8F0` / `#2A3344` |
| Primary, links, "Box" | `#0369A1` / `#7DD3FC` |
| Coral (art), with white text use `#E11D48` | `#F43F5E` |
| Sky (art), soft badge | `#0EA5E9`, `#E0F2FE` |

The mark: tile and "!" `#1E2430`, right half `#7DD3FC`, "?" white. On a dark background the tile turns `#E8EDF5` and the "?" `#1E2430`.

Contrast (WCAG 2.1, computed from the hex values):

| Pair | Ratio | Verdict |
| --- | --- | --- |
| Ink on white | 15.6 : 1 | AAA |
| Ink on band | 13.8 : 1 | AAA |
| Muted on white | 6.0 : 1 | AA |
| Muted on band | 5.3 : 1 | AA |
| Primary on white | 5.9 : 1 | AA |
| Primary on band | 5.3 : 1 | AA |
| Primary on soft badge | 5.2 : 1 | AA |
| White on primary | 5.9 : 1 | AA |
| Rose `#BE123C` on white (highlighted words) | 6.3 : 1 | AA |
| White on `#E11D48` | 4.7 : 1 | AA |
| White on coral `#F43F5E` | 3.7 : 1 | Large or bold text and graphics only |
| Sky `#0EA5E9` on white | 2.8 : 1 | Decoration only |
| Ink "!" on the blue half `#7DD3FC` | 9.3 : 1 | AAA |
| Ink on dark page | 15.8 : 1 | AAA |
| Muted on dark page | 8.3 : 1 | AAA |
| Primary (dark) on dark page | 11.2 : 1 | AAA |
| Primary (dark) on dark card | 9.7 : 1 | AAA |

Light use: white or band background, ink lettering, `#0369A1` for "Box". Dark use: `#E8EDF5` for "Argh", `#7DD3FC` for "Box" (`logo-horizontal-dark.svg`). The dark version also has the light tile.

## Fonts

- **Inter** (wordmark, headings, tagline): SIL Open Font License 1.1, `fonts/OFL-Inter.txt`.
- **IBM Plex Mono** (chips, labels, code): SIL Open Font License 1.1, `fonts/OFL-IBMPlexMono.txt`.
- **Pixelify Sans** (short words inside the machine art only): SIL Open Font License 1.1; it is baked into the captured machine, so it is not shipped here.

All three are from Google Fonts. The wordmark is Inter ExtraBold (800) with letter-spacing -0.03em. In the SVGs all lettering is converted to outlines (paths), so no font is needed to display them. `fonts/` holds Latin subsets of the static weights for the generator (`*.ttf`) and the web fonts for `src/social.html` (`*.woff2`).

## Re-rendering

```
node tools/render-art.mjs
```

Needs `@playwright/test` with Chromium (`npx playwright install chromium`). It renders every PNG from the SVG/HTML sources (2x for the lockups and banner), builds `favicon.ico`, the app icons and both social images. Running it again reproduces them. The GIF and `how-it-works.png` are not part of it because they are captures of a live page: see `src/capture-machine.mjs`.

## Provenance

The SVGs are committed as the source of truth; edit them by hand if you like. `src/svg-generator/gen.mjs` produced them: the mark is four paths on a 24 x 24 grid, and the lettering is turned into outlines with `opentype.js`. To rerun: `npm install --no-save opentype.js`, then `node art/src/svg-generator/gen.mjs` and `node tools/render-art.mjs`. To refresh the animation: `npm install --no-save gifenc pngjs`, then `node art/src/capture-machine.mjs`.
