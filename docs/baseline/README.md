# Baseline metrics

Recorded at the end of Phase 0 (17 Dec 2026), before any gameplay, rendering or layout changes. Later phases compare against these numbers; [After Phase 4](#after-phase-4) has the mobile and performance results, and [After Phase 5](#after-phase-5) the new look.

To refresh the screenshots and draw-call counts:

```bash
CAPTURE_BASELINE=1 npx playwright test baseline
```

## Bundle (production build, JavaScript, gzipped)

| Build | Size |
|---|---|
| Original (`baseline` tag, Vite 6) | 321.8 KB, one chunk (1,192 KB minified) |
| After Phase 0 (Vite 8, three 0.187, lucide-react removed) | 311.5 KB, one chunk (1,186 KB minified) |
| Budget enforced by `npm run check:bundle` | 330 KB. Phase 4 targets a ≤ 100 KB shell plus a lazy 3D chunk |

## Rendering

| Viewport | Size | Draw calls / frame |
|---|---|---|
| Desktop Chrome | 1280 × 720 | 277 |
| Android portrait (Pixel 7) | 412 × 839 | 224, lower only because much of the board is cropped off-screen |
| Android landscape (Pixel 7) | 863 × 360 | 277 |

The render loop runs continuously, even when nothing on the board is moving. Phase 4 targets fewer than 40 draw calls on the high quality tier and no rendering when the board is idle.

## Screenshots

- [Desktop Chrome](desktop-chrome.png)
- [Android portrait](android-portrait.png): all four pockets and both side edges are off-screen
- [Android landscape](android-landscape.png): header, scoreboard and footer take over half the height

## Tests

- Unit (Vitest): 13 tests on the starting coin layout and the board themes.
- End-to-end (Playwright, production build, desktop + Android portrait + Android landscape):
  - loads with no console errors
  - shows the controls and scoreboard
  - fires a shot and resolves the turn
  - power meter: **expected failure** marking bug B2
- The iPhone (WebKit) project runs in CI, or locally with `PW_WEBKIT=1` after `npx playwright install webkit`.

## After Phase 4

Captured with `CAPTURE_BASELINE=phase-4`, into [phase-4/](phase-4/).

| Metric | Phase 0 | After Phase 4 |
|---|---|---|
| Draw calls while aiming (high tier) | 277 | 28, on all three projects |
| Draw calls during a shot | 277 | 25 |
| Draw calls, low tier | n/a | under 25 (checked by `performance.spec.ts`) |
| Frames drawn while the board is idle | continuous | 0 |
| JavaScript before the page shows (gzipped) | 311.5 KB, one chunk | 81.4 KB shell |
| 3D scene, loaded after the page shows | in the one chunk | 242.1 KB |
| Computer opponent (Web Worker) | n/a | 3.8 KB |
| Board visible on a phone | pockets and edges cut off in portrait | whole board, 320 × 568 to 4K, both orientations |

Screenshots: [Desktop Chrome](phase-4/desktop-chrome.png), [Android portrait](phase-4/android-portrait.png), [Android landscape](phase-4/android-landscape.png).

The merged board renders within 0.006-0.014% of the pixels of the unmerged one, on all three themes; the only differences are at the arrow tips, where the old board had z-fighting speckles.

## After Phase 5

The graphics overhaul. Draw calls were captured with `CAPTURE_BASELINE=phase-5` ([phase-5/](phase-5/)); the pictures come from the gallery capture, which saves every board theme:

```bash
CAPTURE_GALLERY=docs/baseline/phase-5/after SCHEME=dark npx playwright test gallery --project=desktop-chrome
```

| Metric | After Phase 4 | After Phase 5 |
|---|---|---|
| Draw calls while aiming, high tier | 28 | 21, on all three projects |
| Most draw calls in any frame of a shot | 25 | 21 on high and medium, 15 on low |
| Image textures | none | 1.9 MB on high and medium, 0.75 MB on low |
| GPU render targets | shadow map on high | shadow map (2048² high, 1024² medium) and a reflection cube (about 4 MB), neither on low |
| Shell (gzipped) | 81.4 KB | 82.2 KB |
| 3D scene chunk (gzipped) | 242.1 KB | 247.1 KB |
| Frames drawn while the board is idle | 0 | 0 |

Draw calls fell even with the new frame, pouches, shadows and particles, because the board's new parts merge with the rest and every repeated thing is instanced.

### Before and after

Same screen, same daylight UI.

| Before (Phase 4) | After (Phase 5) |
|---|---|
| ![Classic, before](phase-5/before/desktop-chrome-classic.png) | ![Classic, after](phase-5/after/desktop-chrome-classic-light.jpg) |
| ![Royal Mahogany, before](phase-5/before/desktop-chrome-royal-mahogany.png) | ![Royal Mahogany, after](phase-5/after/desktop-chrome-royal-mahogany-light.jpg) |
| ![Midnight Luxe, before](phase-5/before/desktop-chrome-midnight-luxe.png) | ![Midnight Luxe, after](phase-5/after/desktop-chrome-midnight-luxe-light.jpg) |
| ![Classic on a phone, before](phase-5/before/android-portrait-classic.png) | ![Classic on a phone, after](phase-5/after/android-portrait-classic-light.jpg) |

[phase-5/after/](phase-5/after/) also has every theme in the evening look (`-dark`), and on the low tier on a phone (`-dark-low`), including the two new themes, Teak & Copper and Tournament.

