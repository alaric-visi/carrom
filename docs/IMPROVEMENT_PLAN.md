# Carrom — Phased Improvement Plan

_Written 17 Dec 2026, from a full read of the codebase, typecheck/build/audit runs, and hands-on play in desktop, mobile-portrait and mobile-landscape viewports._

**Scope:** codebase quality, refactoring/simplification, gameplay, graphics (a major upgrade), mobile, UX and security.
**Constraints:** the game is cloud-hosted only, so there is **no offline mode, PWA/service worker, installable or downloadable build**. Deployment is owned by you; this plan only changes the codebase.

---

## 1. Where the game is today

| Area | Finding |
|---|---|
| Stack | React 19, Three.js 0.185, React Three Fiber 9, drei 10, Tailwind 4, Vite 6, TypeScript 5.9 (strict) |
| Size | ~2,100 lines of source in 10 files. `GameScene.tsx` alone is 746 lines (physics, rules, input, rendering, camera and sound together) |
| Health | Typecheck passes · `npm audit`: 0 vulnerabilities · **no tests, no linter, no CI** · **not under version control** |
| Bundle | One 1.19 MB JS chunk (330 KB gzipped), no code splitting |
| Rendering | **277 draw calls per frame** for a static board with 20 pieces. The render loop runs all the time, even when nothing moves |
| Mobile | Portrait: all four pockets and both side edges are off-screen, and the header takes ~25% of the height. Landscape: the header, scoreboard and footer take ~55% of the height. No loading indicator |
| Graphics | Flat untextured primitives. ~190 separate meshes paint the board markings. Metals look dull olive because there's no environment map. A harsh point-light hotspot shows on the frame. Coins vanish when pocketed |

### Confirmed bugs (reproduced or proven from the code)

| # | Bug | Where | Evidence |
|---|---|---|---|
| B1 | **New Game doesn't reset the board.** Scores and turn reset, but coins stay where they were | `src/App.tsx:62`, `src/components/carrom/GameScene.tsx:209` (physics `useRef` is only initialised once) | Reproduced in browser |
| B2 | **Power meter never shows.** It is gated on `gamePhase === 'aiming'`, which is never set | `src/App.tsx:227` | Reproduced: footer says "Release to shoot!" while the meter says "Waiting..." |
| B3 | **The striker can never be pocketed**, so the whole foul branch is dead code. Walls clamp the striker centre to 2.05 but pocket capture needs it within 0.33 of (2.3, 2.3), and the closest it can get is 0.354 | `GameScene.tsx:255, 274-286` | Proven from the geometry |
| B4 | **Pocket capture doesn't match the visible hole.** Coins only drop inside a ~0.06 × 0.06 sliver wedged into the corner, and can sit visibly over the hole without falling | same as above | Proven from the geometry |
| B5 | **Physics depends on frame rate.** Velocity and friction apply per frame and ignore `delta`, so the game runs twice as fast on 120 Hz phones/monitors and slowly on 30 fps devices | `GameScene.tsx:231-248` | Code |
| B6 | **The striker resets on top of coins.** No placement check, so overlapping bodies get violently pushed apart on the next shot | `GameScene.tsx:221-226, 566-571` | Reproduced in browser |
| B7 | Penalty and failed-cover returns drop pieces at exactly (0, 0) on top of whatever is there | `GameScene.tsx:415, 433, 482` | Code |
| B8 | A foul returns a coin but doesn't take back the point already scored for it, so it can be scored twice (hidden today by B3) | `GameScene.tsx:409-426` | Code |
| B9 | Win check lets a player win by pocketing their last coin while the queen is still on the board, and gives the win to the opponent if you pocket their last coin. Both go against standard rules | `GameScene.tsx:539-545` | Code |
| B10 | Turn results read React state written by `setState` inside the frame loop (stale-closure race). Pockets in the settling frame can be lost | `GameScene.tsx:295-315, 386` | Code |
| B11 | There's no pointer capture. Releasing outside the canvas leaves a drag stuck "aiming" | `GameScene.tsx:576-595` | Code |
| B12 | `OrbitControls` fights `CameraController`, which overwrites the camera every frame. Zoom does nothing useful, so the control is dead weight | `GameScene.tsx:178-201, 686-695` | Code |
| B13 | The `shooting → waiting` phase change uses a 50 ms `setTimeout` hack | `GameScene.tsx:655` | Code |

### Code smells (via `detect-code-smells`)

- **God component / long method:** `GameScene.tsx`. The `useFrame` callback alone is ~340 lines mixing physics, rules, scoring, sound and state sync.
- **Two sources of truth:** physics state in `objectsRef` and React `gameState.coins`, synced by hand and only partly.
- **Duplicate code / shotgun surgery:** pocket positions are defined **four times** with two different offsets (`CarromBoard.tsx`, `GameScene.tsx`, `Coin.tsx`, `Striker.tsx`). Magic numbers (1.8, 0.12, 0.1, 2.25, 0.33 …) are scattered everywhere.
- **Dead code:** `Striker.tsx` and `Coin.tsx` (320 lines, never imported), the `lucide-react` dependency, `GameState.striker`, the `'aiming'` phase, `boardRef`, the `nul` file (a stray Windows shell error), and a stale `dist/`.
- **Primitive obsession:** outcomes are free-text strings, and the UI colours them with `lastMessage.includes('Foul')` (`App.tsx:211`).
- **Over-rendering** (via `performance-anti-patterns`): every pointer move while aiming re-renders the whole `App`, including the `<Canvas>` subtree (`App.tsx:66`, `GameScene.tsx:626-628`). `createInitialObjects` allocates 20 vectors on every render, and the result is thrown away.
- **Audio spam:** a new oscillator for every collision, every frame, with no voice limit, master gain or mute (`GameScene.tsx:351`).

### Security posture today

The surface is small: a static single-page app with no backend, auth, user content, `eval`, `dangerouslySetInnerHTML` or secrets, and dependencies are clean. The gaps:

- Google Fonts are loaded from a third-party CDN, which is a privacy/GDPR exposure, an availability dependency and makes a CSP harder (`index.html:8-13`).
- An inline `<script>` blocks a strict Content-Security-Policy (`index.html:14-24`).
- There's no CSP and no security headers, so any site can iframe the game (clickjacking).
- No dependency automation and no `npm audit` gate.

---

## 2. Guiding principles

1. **Pure, deterministic game core.** Physics and rules become plain TypeScript with no React or Three.js inside. That makes them unit-testable, usable by an AI opponent in a Web Worker, replayable, and runnable on a server later if you add online play.
2. **React never re-renders per frame.** The physics world lives outside React, transforms sync imperatively, and React only sees discrete game events.
3. **Mobile-first, with budgets.** Every visual upgrade ships within a draw-call, bundle and frame-time budget, behind quality tiers.
4. **Strangler-style refactor.** The game stays playable after every step, with tests written as each piece is pulled out.
5. **Every phase ends green:** typecheck, lint and tests pass, plus `/code-review` and `/simplify` on the diff and a README update.

### Target architecture

```
src/
  game/                 # pure TS — no React, no three
    constants.ts        # single source of board geometry, radii, masses, restitution
    physics/            # fixed-timestep deterministic 2D world, emits events
    rules/              # resolveShot(match, events) -> { match, outcome }
    ai/                 # shot search (runs in a Web Worker)
    types.ts
  state/                # Zustand store; phase as a discriminated union
  render/               # Board, Pieces (instanced), Striker, AimGuide, Effects, CameraRig, Lighting
  input/                # useShotInput: pointer capture + gesture state machine
  audio/                # AudioEngine: samples, voice limiting, volume, iOS unlock
  ui/                   # HUD, menus, settings, dialogs, shared Button
  app/                  # App shell, screens, lazy-loaded 3D scene
```

---

## 3. Prioritised tech-debt register (via `engineering:tech-debt`)

Scoring: Impact (1-5), Risk (1-5), Effort (1-5). **Priority = (Impact + Risk) × (6 − Effort)**

| Item | I | R | E | Priority | Phase |
|---|---|---|---|---|---|
| Not under version control (no rollback) | 4 | 5 | 1 | **45** | 0 |
| B1 New Game doesn't reset the board | 4 | 5 | 1 | **45** | 1 |
| B5 Frame-rate-dependent physics | 5 | 5 | 2 | **40** | 2 |
| B3/B4 Pocket geometry and capture | 5 | 4 | 2 | **36** | 1 |
| No tests / lint / CI | 4 | 4 | 2 | **32** | 0 |
| Pocket geometry duplicated in 4 places | 3 | 3 | 1 | **30** | 1 |
| B11/B12 Pointer capture, OrbitControls conflict | 3 | 3 | 1 | **30** | 1 |
| Mobile portrait unplayable (camera + layout) | 5 | 4 | 3 | **27** | 4 |
| B2 Dead power meter | 3 | 2 | 1 | **25** | 1 |
| Third-party fonts, inline script, no CSP | 2 | 3 | 1 | **25** | 1 |
| Dual source of truth / stale closures (B10) | 4 | 4 | 3 | **24** | 2 |
| 277 draw calls, always-on render loop | 4 | 3 | 3 | **21** | 4 |
| Stringly-typed outcomes | 2 | 2 | 1 | **20** | 2 |
| God component `GameScene.tsx` | 5 | 4 | 4 | **18** | 2 |
| Outdated toolchain (Vite 6, plugin-react 4) | 2 | 2 | 2 | **16** | 0 |
| Audio node spam, no mute | 2 | 2 | 2 | **16** | 2/5 |
| Dead code and unused dependency | 2 | 1 | 1 | **15** | 0 |

---

## 4. The phases

Effort sizes are rough, for one developer pairing with Claude: **S** ≈ 1 day, **M** ≈ 2-4 days, **L** ≈ 4-7 days, **XL** ≈ 1-3 weeks.

```
Phase 0  Foundations ─┐
Phase 1  Fixes + security hardening ─┐
                      Phase 2  Core refactor ─┬─ Phase 3  Gameplay ──────┐
                                              └─ Phase 4  Mobile + perf ─┴─ Phase 5  Graphics ─ Phase 6  UX + a11y
                                                                                     Phase 7  Online (optional) ─┘
```

Phases 3 and 4 can run in parallel once Phase 2 lands, because they touch different modules.

---

### Phase 0 — Foundations and safety net · **S**

**Goal:** make change safe, measurable and reversible.

- `git init` and commit the current state as a tagged `baseline` (local only; you handle remotes and pushes).
- Delete `nul`, the stale `dist/`, `Striker.tsx`, `Coin.tsx`, `lucide-react`, the unused `StrikerState` / `GameState.striker`, and the `'aiming'` phase placeholder.
- Tooling: ESLint (typescript-eslint strict, react-hooks, react-refresh), Prettier with one indent style (the code currently mixes 2 and 4 spaces), and stricter `tsconfig` (`noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`).
- Tests: Vitest for unit/integration, Playwright for end-to-end, with **desktop + iPhone + Android viewport projects**.
- Scripts: `lint`, `test`, `test:e2e`, and `check` (typecheck + lint + test).
- Upgrade dependencies: three 0.187, latest R3F/drei (clears the `THREE.Clock` deprecation warning), Vite 8 + `@vitejs/plugin-react` 6. Replace the deprecated `PCFSoftShadowMap`. Hold TypeScript 7 until the ecosystem confirms support.
- A CI workflow file (typecheck, lint, test, `npm audit --audit-level=high`, build, bundle-size budget), ready for whichever git host you use.
- Record baseline metrics: draw calls, bundle size, screenshots for each viewport.

**Exit:** `npm run check` is green; baseline commit exists; metrics are recorded.
**Skills:** `developer-experience-patterns`, `review-automation-patterns`, `cicd-pipeline-patterns`.

---

### Phase 1 — Critical fixes and security hardening · **S–M**

**Goal:** a correct, safe game before the deep work, using only fixes that survive the refactor.

Gameplay fixes:
- **B1:** reset the physics world on New Game (remount the scene with a `gameId` key).
- **B2:** drive the power meter from the actual aiming state.
- **B3/B4:** one geometry constants module. Pocket capture matches the drawn hole (a coin drops when its centre passes over the hole), and the striker can be pocketed.
- **B11/B12:** pointer capture with `lostpointercapture` cancel; `touch-action: none` on the canvas; remove `OrbitControls`.

Security hardening (static-site level):
- Self-host fonts with `@fontsource`, or switch to a system font stack, so the app makes **zero third-party requests**.
- Move the inline theme script into a bundled module, or hash it, so the CSP can ban inline scripts.
- A strict **Content-Security-Policy** plus headers, written as a config file for your hosting provider:
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  plus `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/mic/geolocation off), and `Cross-Origin-Opener-Policy: same-origin`.
- Validate anything read from `localStorage` against a schema and fall back to defaults.
- Ensure production source maps aren't public; add a favicon and `theme-color`.
- Dependency automation (Renovate or Dependabot) and the audit gate in CI.

**Exit:** B1-B4, B11 and B12 are fixed and covered by Playwright tests; a production preview shows no CSP violations and no third-party requests.
**Skills:** `security-patterns-code-review`, `/security-review`, `engineering:debug`.

---

### Phase 2 — Architecture refactor: a pure game core · **L**

**Goal:** replace the 746-line god component with small, testable modules, and fix the structural bugs B5-B10 and B13.

Steps, in order (the game stays playable after each):

1. **Physics engine** (`src/game/physics/`), pure TS:
   - Fixed timestep (e.g. 240 Hz sub-steps through an accumulator), so behaviour is identical at 30, 60 or 120 fps (**B5**).
   - Friction as exponential decay per second rather than per frame.
   - Mass-aware impulses with correct restitution `(1 + e)`. The striker becomes heavier than coins.
   - Positional correction without the `+0.01` push that adds energy; sub-stepping so nothing tunnels through at max power.
   - Pocket capture as an explicit model that emits a `pocketed` event.
   - **Emits events** (`collision`, `wall`, `pocketed`, `settled`) instead of calling sounds or `setState` directly.
   - Deterministic: same input, same output. Golden-snapshot tested.
2. **Rules engine** (`src/game/rules/`): a pure `resolveShot(match, events) → { match, outcome }` returning **typed outcomes** (`{ kind: 'foul', reason: 'striker-pocketed' }`). This fixes B7 (free-spot placement search), B8 (point clawback) and B10 (no reads from React state). The UI turns outcomes into text.
3. **State:** a Zustand store (pmndrs, made to pair with R3F, with transient reads inside `useFrame` that cause no re-render). The phase becomes a discriminated union `placing | aiming | simulating | resolving | gameOver`, which replaces the `setTimeout` hack (**B13**).
4. **Rendering split:** `CameraRig`, `Board`, `Pieces`, `Striker`, `AimGuide`, a `PhysicsDriver` (`useFrame → world.step(dt)` with imperative transform sync), and `useShotInput` (a gesture state machine).
5. **Audio engine:** subscribes to physics events, with voice limiting, master gain and mute.
6. **UI split:** `App.tsx` becomes `Header`, `Scoreboard`, `StatusBar`, `PowerMeter` and `WinnerDialog`, plus one shared `Button` in place of the 300-character class string.
7. **Tests** (via `engineering:testing-strategy`):
   - Physics: wall bounce energy, equal-mass head-on exchange, **stopping distance identical at 30/60/120 Hz**, no tunnelling at max power, pocket capture edges.
   - Rules: table-driven, covering every queen and foul case.
   - A determinism golden test of the break shot, and store transition tests.

**Exit:** `GameScene.tsx` is gone; no file is over ~200 lines; ≥ 90% line coverage on `src/game/`; behaviour is identical at every frame rate.
**Skills:** `refactor` (orchestrator), `refactor-composing-methods`, `refactor-moving-features`, `refactor-organizing-data`, `refactor-simplifying-conditionals`, `state-management-patterns`, `type-system-patterns`, `testing-patterns`, `/simplify`, `/code-review`.

---

### Phase 3 — Gameplay · **L**

**Goal:** a game worth playing alone or with friends.

- **Rule sets:** _Casual_ (today's simplified points) and _Standard_ (ICF-style):
  - A toss, and white breaks first, with fixed colours (instead of colours assigned by the first pocket).
  - Board scoring to 25 or 29 points.
  - Fouls: striker pocketed; last coin pocketed before the queen (**B9**); opponent's last coin pocketed.
  - Penalty coins placed at the centre on a free spot.
- **Striker placement rules:** within the baseline, never overlapping a coin (**B6**), with clear legal/illegal feedback that blocks the shot.
- **Break formation:** the standard tight hexagonal pack instead of today's loose rings.
- **Physics feel tuning:**
  - Striker-to-coin mass ratio about 3:1.
  - Separate restitution values for coin-coin and coin-rail.
  - Pocket "jaws", so fast coins can rattle out.
  - A `leva` tuning panel in dev builds only.
- **Aim assist:** a predicted path with rail bounces, a ghost striker at first contact and the struck coin's direction. Strength scales with difficulty.
- **AI opponent (Easy / Medium / Hard):**
  - Searches over placement, angle and power with the deterministic engine, running headless in a **Web Worker** so it never janks the UI.
  - Scores each candidate on own pots, queen and cover, foul avoidance and the position it leaves.
  - Difficulty comes from sample count plus execution noise, with a time limit and a "thinking" cue.
- **Modes:** vs AI, pass-and-play (today's mode), and practice/free play.
- **Match flow:** multi-board matches, end-of-board summary, optional shot clock.
- **Local stats** (wins, streaks) in `localStorage`. No account needed.
- _Nice to have:_ last-shot replay. It's cheap, because determinism means only the shot input needs storing.

**Exit:** the rules test suite covers every foul and queen case; Medium AI beats a random player ≥ 95% of the time; Easy AI reliably takes straight pots; playtest checklist passes.
**Skills:** `testing-patterns`, `concurrency-patterns` (worker messaging), `performance-anti-patterns` (main-thread blocking).

---

### Phase 4 — Mobile-first layout, input and performance · **M–L**

**Goal:** excellent on a phone, which is where most players will be.

**Camera and layout**
- A **responsive camera rig** that fits the whole board, pockets included, to any aspect ratio. Near top-down in portrait, angled in landscape, with smooth transitions.
- **Full-bleed canvas with an overlaid HUD**, replacing the stacked header, scoreboard and footer bars that eat 25-55% of the screen.
- `100dvh`, `viewport-fit=cover`, `env(safe-area-inset-*)`, `overscroll-behavior: none`, no double-tap zoom, and support for both orientations.

**Touch input redesign**
- Placement via a thumb-reachable slider under the board, or by dragging the striker.
- Pull-back aiming **offset from the finger**, so your thumb never covers the striker, plus a slow-drag precision mode.
- Cancel by dragging back onto the striker.
- Android haptics through `navigator.vibrate` (does nothing on iOS), a left-handed mirror, tap targets ≥ 44 px and text ≥ 14 px.

**Performance**
- **Draw calls from 277 to under 40:** bake the board markings into one texture, `InstancedMesh` for the coins, merged frame geometry, shared materials.
- `frameloop="demand"`: render only while pieces move or animate, so an idle board costs ~0 GPU and saves battery. Pause when `document.hidden`.
- DPR clamped to [1, 2]. drei `PerformanceMonitor` drives **quality tiers** (low/med/high) for shadows, post-effects and texture resolution.
- **Code splitting:** a lightweight menu shell loads first, and Three.js/R3F lazy-load behind it with a real loading screen (`useProgress`).
- KTX2-compressed textures, and Meshopt/Draco for any GLB models.
- WebGL context-loss recovery.
- Real-device pass: a low-end Android, a mid-range iPhone (ProMotion at 120 Hz), and an iPad.

**Budgets**

| Metric | Today | Target |
|---|---|---|
| Draw calls / frame | 277 | < 40 high tier, < 25 low tier |
| Initial JS (gzipped) | 330 KB, one chunk | shell ≤ 100 KB; 3D chunk ≤ 350 KB, lazy |
| Idle rendering | continuous | 0 fps when nothing moves |
| Frame rate | frame-rate-dependent | 60 fps mid-range phone, ≥ 30 fps low-end |
| Texture memory | n/a | ≤ 1 MB low tier, ≤ 3 MB high tier |

**Exit:** the full board is visible from 320×568 up to 4K in both orientations; budgets are met; Playwright mobile tests (place, aim, shoot) pass.
**Skills:** `performance-anti-patterns`, `testing-patterns`.

---

### Phase 5 — Graphics overhaul · **XL**

**Goal:** a big visual jump that still runs well on phones.

- **Art direction first:** a short moodboard and choice of look. Recommended: _stylised realism_, a warm lamp-lit tabletop with a lacquered birch board, rosewood rails and brass. It scales down well on low tiers.
- **Board:**
  - Markings drawn as SVG and rasterised into a crisp 2-4K texture, so lines stay sharp and themeable, plus a wood-grain normal map and roughness.
  - `MeshPhysicalMaterial` clearcoat for the lacquer.
  - **Real pocket cut-outs** (a shape with holes, extruded) with net or leather pockets beneath.
  - Bevelled, rounded rails with grain running along them, and brass corner caps.
- **Pieces:** lathe-turned coins with concentric grooves, PBR materials, a glossy queen, and a distinctive engraved striker. All instanced. **Colour-blind-safe markings** (rings vs dots).
- **Lighting:**
  - A small self-hosted CC0 HDRI for reflections (no CDN presets, which would break the CSP).
  - One soft key light, baked ambient occlusion on the static board, contact shadows under pieces, and no blown-out hotspot.
- **Environment:** a table with a softly blurred room or vignette backdrop instead of a flat black or white page.
- **Post-processing, tiered** (`@react-three/postprocessing`): SMAA, subtle bloom on brass and the queen, vignette, AgX/ACES tone mapping, and depth of field on the high tier only.
- **Effects and motion:**
  - Coins **fall into the pockets** with a net bulge.
  - Impact sparks or dust scaled by force, a striker trail at speed, and the queen glows while it needs covering.
  - Gentle camera shake on big hits, slow-motion orbit on the winning pot, and a smooth turn handover.
  - All of it respects `prefers-reduced-motion`.
- **Audio upgrade:** sampled wood clacks, rail thuds, pocket drops and striker flicks with pitch/volume variation, voice limiting, separate SFX/music volumes, optional ambient music, and iOS unlock/resume.
- **Themes** rebuilt as material and texture presets (Classic, Royal, Midnight, plus new ones).
- **Assets:** CC0 sources (Poly Haven, ambientCG, Freesound CC0), self-hosted. Optionally, textures and SFX generated with the connected Flora / ElevenLabs tools, which cost credits and need a licence check.

**Exit:** visual-regression screenshots for each theme and quality tier; Phase 4 budgets still met on every tier; before/after comparison.
**Skills:** `performance-anti-patterns`, `run` (screenshot verification).

---

### Phase 6 — UX, onboarding and accessibility · **M**

**Goal:** easy to pick up for someone who has never played carrom, and usable by everyone.

- **Screen flow:** title → mode (vs AI / pass-and-play / practice) → difficulty and rules → game → pause → results → rematch. Ask for confirmation before New Game mid-match.
- A **first-run interactive tutorial** (place, aim, power, pot) and a "How to play" reference.
- **HUD:**
  - Player cards showing colour chip, coins left, score and queen status.
  - A turn handover banner and toasts driven by typed outcomes.
  - The power ring drawn around the striker instead of in a footer bar.
- **Settings sheet:** sound/music/haptics, quality (auto/low/med/high), board theme, light/dark/system UI, aim-assist level, camera mode, handedness and reduced motion.
- **Accessibility (WCAG 2.2 AA):**
  - Contrast, text ≥ 14 px (today's is 10 px), and visible focus.
  - An `aria-live` region that announces outcomes.
  - **Full keyboard play:** ←/→ place, A/D aim, hold Space for power, Enter shoots.
  - Outcomes don't rely on red/green colour alone; colour-blind-safe pieces.
- **Error states:** WebGL unsupported or context lost, and an error boundary with a reload button.
- Externalise UI strings now, so translation (Hindi, Urdu, Bengali, Tamil …) is easy later.

**Exit:** axe-core checks pass in Playwright; a complete game can be played by keyboard alone; a quick usability test with 3-5 newcomers.
**Skills:** `i18n-l10n-patterns`, `testing-patterns`.

---

### Phase 7 — Online features (optional, your decision) · **XL**

Cloud hosting makes this possible: online 1v1 by invite link, quick match, leaderboards, accounts.

- **Server-authoritative by design:** clients send only shot inputs (position, angle, power). The server runs the *same* deterministic core from Phase 2 and broadcasts results, which makes cheating structurally hard.
- **Transport:** WebSockets or a managed realtime service, with reconnection, turn timers and resume.
- **Security:**
  - Passwordless or OAuth login with HttpOnly, Secure, SameSite cookies, and authorisation checked per room.
  - **zod validation** at every boundary, with bounded numeric ranges.
  - Per-user and per-IP rate limits, WebSocket origin checks, and unguessable room codes.
  - No personal data in logs, abuse reporting, GDPR deletion, and secrets kept in the host's secret manager.
- **Observability:** structured logs, error tracking, and privacy-friendly analytics with consent.

**Skills:** `real-time-communication-patterns`, `auth-authz-patterns`, `api-rate-limiting-throttling`, `data-validation-schema-patterns`, `security-patterns-code-review`, `observability-patterns`, `/security-review`.

---

## 5. Test strategy summary (via `engineering:testing-strategy`)

| Layer | Tool | What | Target |
|---|---|---|---|
| Unit | Vitest | Physics, rules, AI scoring, settings schema | ≥ 90% lines in `src/game/` |
| Integration | Vitest | Store transitions; engine → rules → store | All phase transitions |
| End-to-end | Playwright (desktop, iPhone, Android) | Load, place, aim, shoot, pot, foul, New Game, win | Every critical path |
| Visual | Playwright screenshots | Each theme and quality tier | From Phase 5 |
| Accessibility | axe-core in Playwright | Every screen | 0 serious issues |
| Performance | CI scripts | Bundle size, draw-call count | Budgets in Phase 4 |

Not covered by tests: Three.js and R3F internals, purely decorative components.

---

## 6. Decisions needed from you

1. **Online play (Phase 7):** yes, later, or never? Phase 2 makes the core server-ready either way, at almost no extra cost.
2. **Hosting provider** (Vercel, Netlify, Cloudflare Pages, Firebase, S3 + CloudFront …), so Phase 1 can write the right headers/CSP config file.
3. **Rules:** recommended _Standard (ICF-style) + Casual_ toggle. Or keep only the current simplified rules?
4. **Art direction and assets:** CC0 libraries, AI-generated (costs credits), or commissioned art?
5. **Version control:** OK to `git init` locally in Phase 0 (no remote; you keep control of pushes)?

## 7. Out of scope

- Offline play, service workers, PWA install, desktop/mobile app packaging, downloadable builds.
- Deployment and pushing live (yours). This plan delivers code and config files only.
