# Carrom — 3D Tabletop Board Game

[![CI](https://img.shields.io/badge/CI-Typecheck%20%7C%20Lint%20%7C%20Vitest%20%7C%20Playwright-2ea44f)](.github/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9%20strict-3178c6)](tsconfig.json)
[![React](https://img.shields.io/badge/React-19.3-61dafb)](package.json)
[![Three.js](https://img.shields.io/badge/Three.js-0.187%20%2F%20R3F%209-000000)](package.json)
[![Node](https://img.shields.io/badge/Node-%3E%3D22.12-339933)](.nvmrc)

A deterministic, lamp-lit 3D Carrom board game engineered with **TypeScript**, **React 19**, **Three.js / React Three Fiber**, **Zustand**, **Tailwind CSS 4**, and an optional **Node.js / WebSocket** authoritative multiplayer & accounts server. Designed as a cloud-hosted web application with strict Content Security Policy enforcement, WCAG 2.2 AA accessibility, mobile-first responsive framing, and zero external media assets.

**Tags:** `carrom` · `threejs` · `react-three-fiber` · `typescript` · `react` · `webgl2` · `2d-physics` · `deterministic-simulation` · `web-audio` · `web-worker` · `websocket` · `multiplayer` · `postgresql` · `playwright` · `vitest` · `wcag-aa`

---

## Screenshots

### Title Screen & Active Gameplay (Desktop Evening / Lamp-Lit Mode)

| Title Screen & Mode Selector | Active Gameplay with Physics Aim Guide & Power Ring |
|---|---|
| ![Title Screen](docs/screenshots/title-screen.png) | ![Desktop Gameplay Dark](docs/screenshots/gameplay-desktop-dark.png) |

### Daylight Mode & Settings Sheet

| Daylight Mode (`prefers-color-scheme: light`) | Settings Sheet (Audio, Quality, Themes, Controls) |
|---|---|
| ![Desktop Gameplay Light](docs/screenshots/gameplay-desktop-light.png) | ![Settings Dialog](docs/screenshots/settings-dialog.png) |

### Mobile Responsive Framing (320 × 568 up to 4K)

| Mobile Portrait (`390 × 844`) | Mobile Landscape (`844 × 390`) |
|---|---|
| ![Mobile Portrait](docs/screenshots/gameplay-mobile-portrait.png) | ![Mobile Landscape](docs/screenshots/gameplay-mobile-landscape.png) |

### Board Themes (Procedural Material Presets)

| Classic | Royal Mahogany | Teak & Copper |
|---|---|---|
| ![Classic](docs/baseline/phase-5/after/desktop-chrome-classic-dark.jpg) | ![Royal Mahogany](docs/baseline/phase-5/after/desktop-chrome-royal-mahogany-dark.jpg) | ![Teak & Copper](docs/baseline/phase-5/after/desktop-chrome-teak-copper-dark.jpg) |

| Tournament | Midnight Luxe | |
|---|---|---|
| ![Tournament](docs/baseline/phase-5/after/desktop-chrome-tournament-dark.jpg) | ![Midnight Luxe](docs/baseline/phase-5/after/desktop-chrome-midnight-luxe-dark.jpg) | |

---

## Technical Architecture

### Layered Dependency Graph

The client is structured into strictly downward-depending layers so the simulation, rules, and AI run identically in browser Main Thread, Web Worker, and Node.js server environments without React or Three.js dependencies:

```text
src/
├── game/          Pure TypeScript domain core (no React, no Three.js)
│   ├── constants.ts   Single source of truth for board/piece geometry & 240 Hz step
│   ├── physics/       Deterministic 2D rigid-disc world, pocket jaws, trajectory predict
│   └── rules/         Casual & Standard rulesets, foul/queen/dues state machine
├── ai/            Shot search & positional evaluation running inside a Web Worker
├── state/         Zustand stores (game phase state machine, preferences, announcements)
├── input/         Pointer-capture gesture state machine, keyboard controls, haptics
├── audio/         Modal-synthesis Web Audio engine driven by physics collision events
├── render/        Lazy-loaded React Three Fiber 3D scene (merged board, instanced coins)
├── ui/            HUD, player cards, lesson coach, modal dialogs, accounts & leaderboard
├── i18n/          ICU MessageFormat parser/formatter + complete English catalogue
├── online/        Shared authoritative engine, Zod schemas, reconnecting WebSocket client
└── app/           Shell, localStorage persistence, fullscreen, lazy online loader

server/            Authoritative Node 22 + ws game server, matchmaking, Elo & accounts API
config/            Single-source CSP & security headers (HTML meta, _headers, preview)
```

### 1. Deterministic 240 Hz Physics Engine (`src/game/physics/`)

- **Fixed-Timestep Accumulator (`PHYSICS_STEP = 1 / 240` s):** `advance()` accumulates frame delta clamped to `MAX_FRAME = 0.1` s so backgrounded tabs resume cleanly while shot trajectories remain frame-rate independent across 30 Hz, 60 Hz, and 120 Hz+ displays.
- **Bit-Identical Client & Server Simulation:** Physics uses deterministic arithmetic (`+`, `-`, `*`, `/`, `Math.sqrt`) with a **3:1 striker-to-coin mass ratio** and shared geometry constants (`BOARD_SIZE = 5`, `CUSHION_WIDTH = 0.12`, `COIN_RADIUS = 0.15`, `STRIKER_RADIUS = 0.2`, `POCKET_RADIUS = 0.25`, `POCKET_HOLE_RADIUS = 0.30`).
- **Pocket Jaw & Cushion Ordering:** Pockets are evaluated before cushion bounces (`pocketUnder` → `enterPocket`) so straight pocket entries never falsely deflect off adjacent cushion faces, while fast off-centre shots rattle out (`rattle` event) based on `jawSpeed`.
- **Real-Physics Trajectory Prediction (`predict.ts`):** The aim guide runs the actual physics step on a lightweight world copy to render cushion bank previews, a ghost striker at first contact, and the target coin's post-impact vector.

### 2. Rules Engine & Game Modes (`src/game/rules/`)

- **Pure State Transition (`resolveShot`):** Given a `BoardState` and `Shot` (`pocketed` ids in order + `strikerPocketed`), returns the next immutable `BoardState` and a typed `ShotOutcome` (points, fouls, queen status, penalties, dues paid, turn pass, winner). Scores are derived from pocketed state rather than stored independently.
- **Modes & Rule Sets:**
  - **Casual:** First pocketed coin assigns player colours; 1 point per coin, +3 for covered queen.
  - **Standard (Tournament):** Toss/break rules, fixed colour assignment, queen requires at least one own coin already pocketed, penalty coin returned (or tracked as `dues` when none are pocketed yet, automatically repaid on future pots), and multi-board matches to 25 or 29 points (queen bonus capped at 22 points).
  - **Practice & Interactive Lesson:** Five-step guided onboarding (`slide` → `aim` → `power` → `shoot` → `pot`) and solo clearing practice.

### 3. Web Worker AI Opponent (`src/ai/`)

- Executes off the main thread in a dedicated ES-module Web Worker (`ai.worker.ts`) within the strict `'self'` CSP.
- **Search Strategy (`levels.ts`):** Evaluates baseline placements, power tiers, and random bank/safety shots directly against the real physics & rules engine, with positional leave evaluation (`medium`, `hard`) and perturbation error-sampling on top candidates (`finalists`) to favour shots robust to slight aim noise:
  - **Easy:** 3 placements, `[0.4]` power, 250 ms time cap (~45% measured pot rate).
  - **Medium:** 7 placements, `[0.4, 0.65, 0.9]` powers, 40 random shots, positional scoring, 700 ms cap (~65% pot rate; verified >95% win rate vs random player in `npm run test:ai`).
  - **Hard:** 11 placements, `[0.35, 0.55, 0.75, 0.95]` powers, 120 random shots, positional scoring, 1500 ms cap (~75% pot rate).

### 4. 3D Rendering & Performance Budgets (`src/render/`)

- **On-Demand Frame Loop:** Uses React Three Fiber with `frameloop="demand"`—**0 frames drawn** while the board is idle. Physics transforms update Three.js meshes imperatively outside React state to avoid per-frame React re-renders.
- **Geometry Batching & Instancing:** Over 200 static board/marking meshes are merged by material/vertex colour while preserving draw order, and coins use instanced meshes:
  - **22 max draw calls** per frame on High/Medium tiers (`16` on Low tier).
- **Procedural Assets (Zero External Downloads):**
  - Birch surface, mitred rosewood/mahogany/teak rails, and table textures generated procedurally in `src/render/look/` (`512²` on High/Medium, `256²` on Low) with baked ambient occlusion and clearcoat lacquer.
  - Self-contained "lamp room" reflection cube map, ACES Filmic tone mapping, soft contact shadows on all tiers, plus directional shadow maps (`2048²` High, `1024²` Medium).
  - Coin shapes encode colour accessibly: turned grooves/rings on white coins, central dot on black coins, glowing pulse on uncovered queen, engraved brass rings on the striker.
- **Dynamic Quality Governor & Code Splitting:** Starts from hardware concurrency and steps down if shot frame rates fall below 40 fps (overrideable via `?quality=low|medium|high`). The initial JS shell is **97.0 KB gzipped** (enforced ≤ 100 KB by `npm run check:bundle`), while the 3D scene loads lazily as a **248.2 KB gzipped** chunk (enforced ≤ 350 KB).

### 5. Procedural Modal Web Audio (`src/audio/audioEngine.ts`)

- Zero audio files—all sound effects (coin clacks, striker flicks, rail thuds, pocket drops, jaw rattles) are synthesized in real time using Web Audio filtered noise bursts plus decaying inharmonic sine modes (`mode()` + `burst()`).
- Per-hit pitch detuning (`±7%`), `MAX_VOICES = 12`, `MAX_HITS_PER_FRAME = 3` (loudest impacts win during break shots), master compression/limiting, and automatic pause/resume on visibility change and iOS audio interruptions.

### 6. Authoritative Online Play, Accounts & Ops (`server/`, `src/online/`)

- **Server-Authoritative WebSocket Engine:** Built on Node 22 + `ws` (`server/server.ts`). Clients submit only striker placement and pull vector; the server validates turn ownership, striker clearance, and pull bounds with Zod schemas (`1 KB` max payload), runs `src/online/engine.ts`, broadcasts the exact table state, manages the shot clock, and holds disconnected seats for 60 seconds via `sessionStorage` 256-bit seat tokens (128-bit room codes, constant-time token comparison).
- **Optional Accounts, Ratings & Leaderboard:**
  - **Passwordless Email Codes:** 6-digit single-use codes (10 min expiry, max 5 attempts, SHA-hashed in storage) sent via SMTP (`SMTP_URL` / `MAIL_FROM`) or logged in development.
  - **Optional Google Sign-In:** Server-driven OAuth 2.0 Authorization Code + PKCE + nonce flow—no third-party Google scripts run in the browser, keeping the strict CSP intact.
  - **Persistence & Elo:** Plain PostgreSQL via `pg` (`DATABASE_URL`), or in-memory PGlite (`memory:`) for dev/tests. Rated quick matches compute Elo ratings (starting at 1200, `K = 32` for first 30 games, `K = 20` thereafter) and populate a top-50 leaderboard (`≥ 5` rated games). Includes GDPR-friendly JSON data export, account deletion, and automated 2-year inactivity retention warnings (`ACCOUNT_RETENTION_DAYS = 730`).
- **Privacy-Preserving Error Reporting:** Optional scrubbed client error forwarding (`POST /api/errors`) and server forwarding to any Sentry-compatible DSN (`SENTRY_DSN`).

### 7. Security Posture (`config/securityHeaders.ts`)

Security headers are defined once and emitted simultaneously as a `<meta>` CSP in `dist/index.html`, Netlify/Cloudflare `dist/_headers`, and `vite preview` response headers:

- `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `font-src 'self'` (self-hosted `@fontsource-variable/jetbrains-mono` `.woff2` files, never inlined as `data:` URLs), `object-src 'none'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`.
- When built with `VITE_ONLINE_URL`, `connect-src` expands strictly to that server's WebSocket and HTTP API origins.

### 8. Accessibility, i18n & Responsive Input

- **WCAG 2.2 AA Verified:** Tested in both light and dark modes with `@axe-core/playwright`.
- **Full Keyboard & Screen Reader Support:** `←`/`→` place striker (`Shift` for fine adjustment), `A`/`D` aim, hold `Space` or `↑`/`↓` for power, `Enter` shoots, `Escape` cancels/pauses. Live ARIA announcer (`src/ui/Announcer.tsx`) reads turn changes, shot outcomes, shot clock warnings, and lesson steps.
- **Mobile Touch Ergonomics:** Camera rig fits the full board (`320 × 568` to `4K`, portrait and landscape) inside the measured play area around HUD panels. Players can slide the striker via the bottom bar or drag sideways anywhere, pull back anywhere without obscuring the striker, use slow motion for fine aim, or release near origin to cancel.
- **i18n Ready:** All UI copy resides in [src/i18n/en.ts](src/i18n/en.ts) using ICU MessageFormat (plurals + selects) with `?pseudo` pseudolocalization support in `npm run dev`.

---

## Project Structure

```text
carrom/
├── config/                  # Single-source security headers & Vite CSP plugin
├── docs/                    # Architecture, art direction, hosting, online & baseline metrics
│   └── screenshots/         # UI & gameplay screenshots
├── e2e/                     # Playwright E2E, layout, touch, a11y, keyboard, online & visual specs
├── public/                  # Static assets (favicon, theme initialization script)
├── scripts/                 # Bundle-size budget checker (check-bundle-size.mjs)
├── server/                  # Authoritative online game server, accounts, Postgres/PGlite & API
├── src/
│   ├── ai/                  # Web Worker shot search & difficulty tuning
│   ├── app/                 # App shell, localStorage persistence, fullscreen, lazy online loader
│   ├── audio/               # Procedural Web Audio modal synthesizer
│   ├── dev/                 # Leva physics tuning sliders (?tuning in dev mode only)
│   ├── game/                # Pure 240 Hz physics, constants, pockets, Casual & Standard rules
│   ├── i18n/                # ICU MessageFormat formatter & English message catalogue
│   ├── input/               # Pointer gesture state machine, keyboard handler, Android haptics
│   ├── online/              # Shared deterministic engine, Zod schemas, WebSocket & account client
│   ├── render/              # React Three Fiber scene, procedural wood/metal, effects & quality tiers
│   ├── state/               # Zustand stores (game state, preferences, announcer)
│   └── ui/                  # Title screen, HUD, dialogs, interactive lesson, account & leaderboard
├── Dockerfile               # Multi-stage Alpine container for the Node 22 game server
├── netlify.toml             # Static hosting build configuration
├── playwright.config.ts     # Desktop Chrome, Pixel 7 portrait/landscape & iPhone WebKit projects
├── vite.config.ts           # Client build + Vitest coverage thresholds
└── vite.server.config.ts    # Server bundle build -> dist-server/server.js
```

---

## Getting Started

**Prerequisites:** Node.js `>= 22.12.0` (see [.nvmrc](.nvmrc)) and npm.

### Local Development (Offline / Single-Player & Local Two-Player)

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Helpful dev query flags:
- `?tuning` — opens live physics tuning sliders (`leva`)
- `?quality=low|medium|high` — locks graphics tier
- `?pseudo` — enables pseudolocalized UI text to spot uncatalogued strings

### Local Development with Online Multiplayer & Accounts

In one terminal, start the game server (runs on port `8787` with an in-memory PGlite database and logs 6-digit email sign-in codes to stdout):

```bash
npm run dev:server
```

In another terminal, start the Vite dev server (`.env.development` already sets `VITE_ONLINE_URL=ws://localhost:8787/play`):

```bash
npm run dev
```

### Production Build & Local Preview

```bash
# Build client (omit VITE_ONLINE_URL for static/offline-only play, or set it for online play)
VITE_ONLINE_URL=ws://localhost:8787/play npm run build
npm run check:bundle

# Build and run the production game server
npm run build:server
npm run start:server

# Serve the production client build with full CSP & security headers
npm run preview
```

---

## Scripts & Verification

| Command | Description |
|---|---|
| `npm run check` | Full gate: `typecheck` + `lint` + `format:check` + `test` |
| `npm run typecheck` | Strict TypeScript project references check (`tsc -b --noEmit`) |
| `npm run lint` | ESLint (strict type-aware + React hooks rules) |
| `npm run format` / `format:check` | Prettier write / check |
| `npm test` | Run Vitest unit & integration test suite (`1,221` tests) |
| `npm run test:coverage` | Vitest with V8 coverage thresholds (90%+ lines/stmts/fns on core modules) |
| `npm run test:ai` | AI benchmark over full boards (`vitest.benchmark.config.ts`) |
| `npm run test:e2e` | Playwright E2E suite against production build + live server + fake Google OAuth |
| `npm run test:visual` | Visual regression snapshots across board themes & quality tiers |
| `npm run check:bundle` | Enforce gzipped bundle budgets (`≤ 100 KB` shell, `≤ 350 KB` lazy chunks) |

---

## Deployment

- **Static Site:** Build with `npm run build` and deploy `dist/` to Netlify, Cloudflare Pages, Vercel, or any static host. See [docs/hosting.md](docs/hosting.md) for header configuration details.
- **Game Server (Docker):** Build and run the unprivileged multi-stage container from [Dockerfile](Dockerfile) (listens on port `8787`, health check at `GET /healthz`). See [docs/online.md](docs/online.md) for environment variables (`ALLOWED_ORIGINS`, `DATABASE_URL`, `SMTP_URL`, `MAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PUBLIC_URL`, `SENTRY_DSN`).

```bash
docker build -t carrom-server .
docker run -d -p 8787:8787 -e ALLOWED_ORIGINS=https://carrom.example.com carrom-server
```

---

## Further Documentation

- [docs/art-direction.md](docs/art-direction.md) — Visual design, procedural materials, lighting & quality tiers
- [docs/online.md](docs/online.md) — Multiplayer protocol, server configuration, accounts, Google OAuth & error tracking
- [docs/hosting.md](docs/hosting.md) — Static hosting, CSP & security headers
- [docs/baseline/README.md](docs/baseline/README.md) — Draw-call, bundle-size, and before/after visual metrics
- [docs/IMPROVEMENT_PLAN.md](docs/IMPROVEMENT_PLAN.md) — Phased architecture, refactor & feature log
