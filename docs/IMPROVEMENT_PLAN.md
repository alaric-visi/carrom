# Carrom — Phased Improvement Plan

_Written 17 Dec 2026, from a full read of the codebase, typecheck/build/audit runs, and hands-on play in desktop, mobile-portrait and mobile-landscape viewports._

**Scope:** codebase quality, refactoring/simplification, gameplay, graphics (a major upgrade), mobile, UX and security.
**Constraints:** the game is cloud-hosted only, so there is **no offline mode, PWA/service worker, installable or downloadable build**. Deployment is owned by you; this plan only changes the codebase.

## Progress

| Phase | Status |
|---|---|
| 0 — Foundations | **Done** (branch `phase-0-foundations`). Differences from the plan: the favicon was pulled forward from Phase 1 so the "no console errors" test needs no exceptions, and removing the unused `'aiming'` phase moved to Phase 1, where it is part of the B2 fix. Metrics: [docs/baseline/](baseline/README.md) |
| 1 — Fixes + security hardening | **Done** (uncommitted, on top of Phase 0). Fixed B1, B2 (meter now overlays the board, so phones get it too), B3, B4, B7, B8, B11, B12, plus two found on the way: coin rims lagged behind moving coins, and a pocketed striker stayed visible. Geometry lives in `src/game/constants.ts`; walls are now the cushions' visible inner face. Security: self-hosted JetBrains Mono (Inter dropped, it was unused), theme script moved to `public/theme-init.js`, and a strict CSP plus headers from one file (`config/securityHeaders.ts`) that becomes a `<meta>` tag, `dist/_headers` and the preview server's headers. See [hosting.md](hosting.md). Differences from the plan: the CSP is stricter (no `data:`, `blob:` or `worker-src`, since nothing needs them; fonts are never inlined, so `font-src 'self'` holds); `lostpointercapture` wasn't needed, as `pointercancel` already ends a drag; `localStorage` needed no new validation, because the one stored value (theme) is already checked against an allow-list. Bundle: 307.9 KB gzipped (from 311.5). Tests: 41 unit, 30 Playwright |
| 2 — Architecture refactor | **Done** (uncommitted, on top of Phase 1). `GameScene.tsx`, `CarromBoard.tsx`, `App.tsx` and `gameUtils.ts` are gone. The code now sits in layers that only depend downwards: `game/` (pure physics and rules) → `state/` (Zustand store) → `input/`, `audio/`, `render/`, `ui/` → `app/`. Physics: fixed 240 Hz steps with render interpolation, drag per second, mass-aware impulses (striker twice a coin's mass), no energy-adding push; it emits `collision`, `cushion`, `pocketed` and `settled` events. Rules: `resolveShot` returns a typed outcome; scores are derived from what has been pocketed, never stored. Fixed B5, B10 and B13, plus minimal fixes for B6 (the striker skips to the nearest free baseline spot) and B9 (last-coin and opponent's-last-coin fouls), and one found on the way: a queen pocketed on a striker-foul shot was lost. New: a Sound on/off button (saved, read back through an allow-list), voice limiting and a soft cushion thud. Differences from the plan: no separate `resolving` phase was needed, since the outcome is resolved in the same step that sees `settled`; rule sets and tuning to a 3:1 mass ratio stay in Phase 3 as planned, so today's casual rules and shot feel are kept. Checks: the board renders pixel-identical to before the split (0.000% difference on all three themes, desktop and phone); every source file is under 160 lines; coverage is 99% on `src/game/` and CI now enforces thresholds on the logic modules. Bundle: 310.0 KB gzipped (Zustand added about 2 KB). Tests: 154 unit, 30 Playwright |
| 3 — Gameplay | **Done** (uncommitted, on top of Phase 2). **Rules:** Casual (as before) and Standard (toss, white breaks, fixed colours, queen only after one of your coins, a penalty coin for every foul, owed if you have none and paid back from your next pots, matches to 25 or 29 with the queen bonus stopping at 22 points); practice mode; multi-board matches. You never answered decision 3, so I went with the recommended Standard + Casual. **Physics:** 3:1 striker-to-coin mass, separate coin and cushion restitution, pocket jaws (fast off-centre coins rattle out), the tight hexagonal break, tuning as runtime data with `leva` sliders in `npm run dev` only (not in production builds). **B6:** a striker touching a coin shows a red ring and a hint, and can't be shot. **Aim assist** (setting: full, basic, off): the real physics run on a copy of the board, giving the striker's path off the cushions, a ghost striker at first contact and the struck coin's direction. **AI** (Easy, Medium, Hard) searches placements, angles and strengths on the real physics and rules, in a Web Worker (allowed by the existing CSP, which falls back to `script-src 'self'`), with a time limit, a minimum "thinking" time and human-like aim and power error; it plays its turn by sliding, drawing back and shooting like a person. **Flow:** a New Game dialog (mode, difficulty, rules, match length, aim guide, shot clock), end-of-board summary, optional 15/30 s shot clock, last-shot replay, local stats with streaks (validated JSON in `localStorage`). Differences from the plan: aim assist strength is a setting rather than tied to difficulty, and the computer's own aim is shown with the basic guide; first load stays a casual two-player game, since Phase 6 owns the full settings screen. Exit criteria: every foul and queen case is unit-tested; Medium beat a random player on 30/30 casual and 20/20 standard boards, Easy on 20/20 (`npm run test:ai`); Easy pots a straight shot at least 8 in 10 times (98% over 50 seeds); measured pot rates are about 45%, 65% and 75% of shots for Easy, Medium and Hard; [playtest checklist](playtest-checklist.md) passed except for the items that need a person. Bugs found and fixed on the way: a cushion bounce could deflect a straight pocket entry (pockets are now checked first), two UI selectors built new objects on every read and froze the page after the first shot, and the aim guide's shaders compiled on the first aim (now at load). Bundle: 321.9 KB gzipped of the 330 KB budget, with the AI in its own 3.8 KB worker chunk; Phase 4's code splitting needs to win back room before Phase 5. Tests: 253 unit, 45 Playwright |
| 4 — Mobile layout, input and performance | **Done** (uncommitted, on top of Phase 3). **Layout:** the canvas fills the screen and the HUD sits around a measured play area (top bar and status panel in portrait, side columns in wide landscape); a camera rig with no drei fits the whole board, frame and pockets included, into that area for any screen, near top-down in portrait and angled in landscape, easing between them; `100dvh`, `viewport-fit=cover`, safe-area padding, no overscroll or double-tap zoom. The secondary buttons (Stats, Board, UI theme, Sound, Fullscreen) moved into a native popover **Menu**. Tap targets are at least 44 px and text at least 14 px. **Touch:** a thumb-reachable striker slider under the board (it flips direction for player 2's view); press anywhere and drag sideways to place, or pull back from anywhere to aim, so a finger never covers the striker; moving slowly turns the aim at 30% for fine adjustment; the prompt says "let go to cancel" until the pull is long enough to shoot; Android vibrations when the shot is armed, on the shot (stronger when harder) and on a pot. **Performance:** the board's 200-plus meshes are merged into a handful of draw calls by colour-agnostic batching with vertex colours (draw order kept, so the coplanar markings still layer correctly); coins are two instanced meshes; draw calls while aiming went from 277 to 28, 25 during a shot, under 25 on the low tier; `frameloop="demand"` draws nothing while the board is still; quality tiers (high: DPR up to 2 and shadows; medium: DPR up to 1.5; low: DPR 1, no shadows) start from the CPU core count and step down when a shot runs under 40 fps; the 3D scene is a lazy chunk behind a loading screen and an error screen with Reload; WebGL context loss shows a message and recovers, offering Reload after 5 s. drei is uninstalled. Differences from the plan: our own small quality governor replaced drei's `PerformanceMonitor`, and the markings were merged as geometry rather than baked into a texture (lines stay sharp; Phase 5's SVG texture can replace them); there is nothing to load with progress, so the loading screen has no percentage; KTX2, Meshopt and the texture budget wait for Phase 5, since there are no textures or models yet; cancelling is "let go near where you started" rather than "drag back onto the striker", because aiming no longer starts on the striker; vibrations follow the Sound setting, and the **left-handed mirror** moves to Phase 6, which adds the settings screen they both need; the physics tuning panel in `npm run dev` now needs `?tuning` on the URL, so it doesn't cover the HUD on small screens. Exit criteria: the whole board is inside the play area at twelve sizes from 320 × 568 to 3840 × 2160, both orientations (`layout.spec.ts`); budgets met (shell 81.4 KB of 100 KB, 3D chunk 242.1 KB of 350 KB, 327.2 KB in all; draw calls and idle frames in `performance.spec.ts`); touch tests for placing by slider and by drag, aiming and shooting from away from the striker, and cancelling pass on Android portrait and landscape (`touch.spec.ts`). Still needs a person: the real-device pass (a low-end Android, an iPhone at 120 Hz, an iPad) and the 60 fps / 30 fps frame-rate targets, which only real phones can show. Metrics: [docs/baseline/README.md](baseline/README.md#after-phase-4). Tests: 289 unit, 82 Playwright |
| 5 — Graphics overhaul | **Done** (uncommitted, on top of Phase 4). The recommended _stylised realism_ look, written up in [art-direction.md](art-direction.md). **Board:** procedural birch grain under a clearcoat lacquer, with ambient occlusion baked in near the cushions and pockets; real pocket holes cut in the surface with brass rims and leather pouches that sag as a piece lands; mitred, bevelled rosewood rails with grain along them, brass corner caps and inlays. **Pieces:** lathe-turned coins with grooves, instanced; white coins carry rings and black coins a dot, so they differ by shape as well as colour; a glossy queen that glows while it waits to be covered; an engraved striker. **Light:** a warm lamp key with a soft shadow map, a cool fill, a home-made "lamp room" for reflections, ACES tone mapping, soft contact shadows under every piece on every tier, and a table fading into a room gradient. The scene follows the UI: lamp-lit evening in dark mode, daylight in light mode. **Effects:** pieces sink into pockets, hard hits kick up a puff of board powder, a fast striker leaves a faint trail, very hard hits shake the camera; none of it plays when the device asks for reduced motion. **Audio:** every sound rebuilt as modal synthesis (a noise burst for the contact plus decaying inharmonic modes), retuned slightly on every hit, the striker ringing lower than coins, a limiter so a break never clips, and audio that resumes after iOS interruptions and pauses while the tab is hidden. **Themes:** rebuilt as material presets (woods, metal, inks, pieces), with two new ones, Teak & Copper and Tournament; unit tests hold all five to contrast rules. **Tiers:** high and medium get lacquer, reflections, shadow maps and powder; low gets none of those, at half the texture size; `?quality=` fixes a tier for testing. Differences from the plan: no files were downloaded or generated (you hadn't picked asset sources, and AI tools cost credits), so wood, the reflection environment and sounds are all made in code, which also keeps the strict CSP untouched; markings stay as sharp vector geometry rather than an SVG texture (no texture memory, crisp at any size); bloom, SMAA, vignette and depth of field were left out, since each needs extra full-screen passes that the phone draw-call budget can't afford, and depth of field blurs the board (the CSS room gradient does the vignette's job, and the canvas's own antialiasing replaces SMAA); AgX was tried and rejected for ACES, as it looked grey on the pale wood; the slow-motion orbit on the winning pot, separate SFX/music volumes and ambient music move to Phase 6 (see there). Exit criteria: visual-regression pictures of every theme, every tier and daylight (`npm run test:visual`, kept per platform, so CI skips them); budgets met on every tier: 21 draw calls on high and medium and 15 on low through a whole shot (40 and 25 allowed), image textures 1.9 MB on high and 0.75 MB on low (3 MB and 1 MB allowed), shell 82.2 KB, 3D chunk 247.1 KB; before/after in [docs/baseline/](baseline/README.md#after-phase-5). Bugs found and fixed on the way: flat quads laid down in `onUpdate` were turned twice (React calls it more than once), so contact shadows and particles stood on edge, invisible. Still needs a person: a listen to the new sounds, and a look on real phones. Tests: 381 unit, 93 Playwright |
| 6 — UX, onboarding and accessibility | **Done** (uncommitted, on top of Phase 5). **Flow:** a title screen (Learn to Play, Play the Computer, Two Players, Practice, How to Play, Settings, Stats) leads into New Game with the mode chosen, which opens with the last game's choices; a **Pause** button (also Escape, P, or leaving the tab) stops the clock, the pieces and the computer, and opens Resume, How to Play, Settings, Stats, Fullscreen, Restart, New Game and Main Menu; leaving a game after its first shot asks first; the board summary offers Rematch (or Next Board), Change Settings and Main Menu. Dialogs stack as native modal dialogs and give focus back where it came from. **Lesson:** Learn to Play sets up practice with one coin near a pocket and coaches five steps (slide, aim, power, shoot, pot), moving on as each is done and reading each out; How to Play covers the shot, keys, queen, fouls and both rule sets. **Celebration:** the shot that wins a board replays at 40% speed while the camera circles the table, then lingers 1.2 s; Skip Replay, and none under reduced motion. **HUD:** player cards (colour chip, score or coins left, match points, dues, queen status, ▶ on the player to shoot), a handover banner, the last shot's result over the board with a ✓/✕ icon, a power ring round the striker that grows from the shot's direction and goes green to red, and a ♛ queen reminder. **Settings sheet** (saved, applied at once): sound, effects volume, vibration (its own switch now), graphics (auto, high, medium, low), board theme, colours (device, day, evening), motion (device, reduced, full), camera (follows turn, stays put, top-down), aim guide, and left- or right-handed controls. **Accessibility:** keyboard play (←/→ place, Shift for small steps, A/D aim, hold Space or ↑/↓ for power, Enter shoots, Escape cancels or pauses), a screen-reader announcer (shot results, turns, board results, the shot clock at 5 s, lesson steps), visible focus everywhere, stronger contrast on messages and borders, results that don't rely on colour, and a `reduce-motion` class for CSS. **Errors:** browsers without WebGL 2 get an explanation instead of a blank board. **Text:** every UI string is in one catalogue ([src/i18n/en.ts](../src/i18n/en.ts)) in ICU MessageFormat, with CLDR plurals and selects, formatted by a small dependency-free formatter; `?pseudo` in `npm run dev` accents every message to show any that were missed. Differences from the plan: there is no music (decision 4 is still open), so the settings offer an effects volume only; handedness moves the striker slider and, in wide landscape, swaps the side panels, while the portrait top bar stays as it is; camera mode and motion are extra settings that weren't listed; the lesson's coin sits for a gentle cut rather than a straight shot, because a dead-straight shot sends the striker into the pocket after the coin (a foul) at 40% power and above; the title screen shows on every visit, not just the first, with Learn to Play leading until the lesson is done. Exit criteria: axe-core WCAG 2.2 AA checks pass on the title screen, the game while aiming, and the pause, settings, how to play, stats and new game dialogs, in daylight and evening colours (`a11y.spec.ts`); keyboard play from the title screen to a shot, Escape through stacked dialogs and back to the board, and a too-gentle shot announced (`keyboard.spec.ts`); the lesson played through by keyboard on desktop and both Android layouts (`lesson.spec.ts`). Still needs people: a whole game to Rematch by keyboard alone, a screen-reader pass, and the usability test with 3-5 newcomers, all set out in the [playtest checklist](playtest-checklist.md). Bugs found and fixed on the way: when a dialog opened from another closed, focus fell to the page and the keyboard handler swallowed the next Escape; a celebration would have counted the winning board in the stats twice. Budgets: shell 90.5 KB of 100 KB, 3D chunk 248.2 KB of 350 KB; 22 draw calls on high and medium and 16 on low through a whole shot (the power ring adds one). `npm audit`: no vulnerabilities. Tests: 668 unit, 140 Playwright |
| 7 — Online play | **Done, but for analytics** (uncommitted, on top of Phase 6). Built: online 1v1 by **invite link** and **quick match**, open to guests, and **accounts with passwordless email sign-in, Elo ratings and a leaderboard**. Everything is in [online.md](online.md). **Server** (`server/`, Node 22 + `ws`): one process, rooms in memory, and it is the only judge: a device sends just where it placed the striker and how it pulled, and the server checks the turn and the shot, plays it out with the same physics and rules (`src/online/engine.ts`, reusing `src/game/` and `src/state/turn.ts`) and sends both players the whole table. It keeps the shot clock, holds a dropped player's seat for 60 s, closes idle rooms, and shuts down cleanly on `SIGTERM`. **Browser:** a reconnecting WebSocket (backoff with jitter, a heartbeat, and a connect time-out, since Chrome never fires `close` on a socket the CSP blocks); the seat token in `sessionStorage`, so a reload rejoins; the opponent's shot shown being placed, drawn back and struck, then the server's table applied; a 3 s catch-up for slow or hidden devices; reconnecting and opponent-away banners; leave, forfeit and rematch flows. The online code is about 12 KB of lazy chunks, and Play Online appears only in a build with `VITE_ONLINE_URL` set. **Accounts** (`server/accounts.ts`, `server/api.ts`, `src/online/account.ts`, `src/ui/account/`): sign in with a 6-digit code emailed to you (one use, 10 minutes, 5 tries, stored only as a hash), no passwords; the first sign-in makes the account. Names are made up ("Brisk Heron 42") and never typed, so there is nothing to moderate. A 90-day session in an `HttpOnly`, `SameSite=Lax`, `__Host-` cookie, also sent with the WebSocket, so the server knows who sits in each seat. Quick matches between two signed-in players are rated (Elo from 1200, K = 32 for the first 30 games, then 20); leaving counts as a loss, and both players see their change at the end. Invite games and games with a guest are never rated. A leaderboard of the top 50 with 5 or more rated games, and your own rank. The account screen shows everything kept, saves it as JSON, and deletes the account for good. Storage is plain PostgreSQL through `DATABASE_URL` (any provider; PGlite in memory for development and tests), email through any SMTP service (`SMTP_URL`), and the server runs guests-only without them. The account screens are a 3.4 KB lazy chunk. **Security:** zod schemas on every message at both ends (exact fields, bounded numbers, 1 KB cap), an `Origin` allow-list, 128-bit room codes and 256-bit seat tokens compared in constant time, per-address and per-connection rate limits, a room cap, a protocol version check (an outdated page is asked to refresh), `wss://` only, and the server's origins added to the CSP's `connect-src` at build time. For accounts: hashed codes and sessions, CORS for the site's origin only, an allowed `Origin` required on every change (with `SameSite` cookies, this stops cross-site request forgery), 1 KB JSON bodies checked by schema, and limits on emails per address and per recipient and on code guesses. **Ops:** structured JSON logs with no IPs, emails, codes or account ids, and room codes only as a hash; database tables made and updated by the server at start-up; expired codes and sessions swept hourly; `/healthz`, a two-stage Docker image run as an unprivileged user, a CI job that builds and health-checks it, and settings checked at start-up. Differences from the plan: **error tracking and analytics are not built**: each needs a third-party service, and analytics a consent prompt. No abuse reporting: there is no chat and no typed name to report. No game histories are kept, only each account's rating and counts, so there is less personal data to hold. No Google or Apple sign-in yet. One server instance only: more would need rooms routed by code and a shared queue such as Redis, which isn't worth it until one instance is full (a shot costs about 1.5 ms of server CPU). Online wins count in the local stats, but a win by forfeit doesn't. Exit criteria: the browser's and the server's playouts of the same shot match to the last bit; two browsers against the real server in Playwright: invite and join, a keyboard shot with the same result on both, reload and resume, leave and win, quick match, cancel, and a dead link (`online.spec.ts`); sign in with an emailed code, a wrong code refused, rename, save the data, stay signed in after a reload, sign out, sign-in offered from Play Online, a rated quick match where the leaver loses 16 points to the winner, and deleting the account (`accounts.spec.ts`); server tests over a real socket for every refusal (origin, path, limits, version, flooding, binary, oversize), drop and resume, replacement, heartbeat and shutdown; the accounts API over real HTTP (CORS, origins, cookies, limits, errors); account storage against a real Postgres (PGlite); and, by hand, the bundled server against PostgreSQL over the network. Coverage: 99% of lines in `src/online/`, 98% in `server/`. Still needs a person: hosting the server, a PostgreSQL database and an email service with their passwords in the host's secret store, the site and the server on one domain (such as `carrom.example.com` and `play.carrom.example.com`) so sign-in cookies work, a privacy policy, real sign-in emails arriving (and not in spam), two real phones on real networks (airplane mode, locking the phone, a slow Android), a screen-reader pass, and building the Docker image (not run here). New dependencies: `pg` and `nodemailer` (server), PGlite (development and tests only). Budgets: shell 95.7 KB of 100 KB. `npm audit`: no vulnerabilities. Tests: 1,101 unit, 150 Playwright. **Added after:** **Google sign-in**, run by the server (OpenID Connect's authorisation-code flow with PKCE, state and nonce; the attempt in a 10-minute `HttpOnly` cookie; the ID token taken straight from Google's token endpoint and its issuer, audience, expiry, nonce and verified email checked), so no Google script runs in the page and the CSP is unchanged. A Gmail or Workspace address links to an existing emailed-code account; any other address that already has one is sent back to the emailed code, since Google can't vouch for it. **Unused accounts are removed:** the last use is noted (to the day), a warning email goes 30 days ahead, and an account is deleted, with its sessions and codes, only once warned; 730 days by default (`ACCOUNT_RETENTION_DAYS`). **Error tracking:** the page reports uncaught errors, failed promises and React's errors to the game server (no cookies; emails, codes, tokens and long numbers scrubbed before sending and again on arrival; 5 per page load; a Settings switch to turn them off), which logs them and, with `SENTRY_DSN`, forwards them and its own errors to any Sentry-protocol tracker (Sentry, GlitchTip, Bugsink), rate-limited and grouped by a fingerprint, so the tracker never sees players' addresses. Tests: a stand-in Google (`e2e/fakeGoogle.ts`) so the whole round trip, cancelling, error reports and the opt-out run in Playwright. Still needs a person: a Google OAuth client and consent screen (published, with the redirect URI), `PUBLIC_URL` on the server's domain, a tracker project if wanted, and checking the warning email arrives. Shell 97.0 KB of 100 KB (the new messages and the reporter). Tests: 1,221 unit, 154 Playwright |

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
| B2 | **Power meter never shows.** It is gated on `gamePhase === 'aiming'`, which is never set. On screens under 640 px wide it is also hidden by CSS (`hidden sm:flex`), so phones get no power feedback at all | `src/App.tsx:227` | Reproduced: footer says "Release to shoot!" while the meter says "Waiting...". Pinned by an expected-failure e2e test |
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
- **Carried over from Phase 5:** a slow-motion orbit round the board on the winning pot, driven by the last-shot replay, and skipped under reduced motion.
- **HUD:**
  - Player cards showing colour chip, coins left, score and queen status.
  - A turn handover banner and toasts driven by typed outcomes.
  - The power ring drawn around the striker instead of in a footer bar.
- **Settings sheet:** sound/music/haptics, quality (auto/low/med/high), board theme, light/dark/system UI, aim-assist level, camera mode, handedness and reduced motion. Carried over from Phase 4: haptics get their own switch (today they follow Sound), and handedness mirrors the HUD and puts the striker slider on the chosen side. Carried over from Phase 5: separate sound-effect and music volumes, once there is music (decision 4).
- **Accessibility (WCAG 2.2 AA):**
  - Contrast, text ≥ 14 px (done in Phase 4), and visible focus.
  - An `aria-live` region that announces outcomes.
  - **Full keyboard play:** ←/→ place, A/D aim, hold Space for power, Enter shoots.
  - Outcomes don't rely on red/green colour alone; colour-blind-safe pieces.
- **Error states:** WebGL unsupported. (Context loss and the error boundary with a reload button were done in Phase 4.)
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

1. **Online play (Phase 7):** built (see [online.md](online.md)), with accounts by **passwordless email** (your choice) on **plain PostgreSQL** (any provider, through `DATABASE_URL`). Since added, as you asked: **Google sign-in**, removing accounts **unused for two years** (after a warning email), and **error tracking** (logs, plus any Sentry-compatible tracker). Still open: which **database, email and error-tracking services** to use, whether to add **Apple sign-in**, and whether to add **analytics** (a third-party service that needs a consent prompt).
2. **Hosting provider** (Vercel, Netlify, Cloudflare Pages, Firebase, S3 + CloudFront …), so Phase 1 can write the right headers/CSP config file.
3. **Rules:** recommended _Standard (ICF-style) + Casual_ toggle. Or keep only the current simplified rules?
4. **Art direction and assets:** CC0 libraries, AI-generated (costs credits), or commissioned art? Phase 5 went with the recommended look and made everything in code, so this is now only about **sampled sounds and ambient music**, which would sit as files in `public/`.
5. **Version control:** OK to `git init` locally in Phase 0 (no remote; you keep control of pushes)?

## 7. Out of scope

- Offline play, service workers, PWA install, desktop/mobile app packaging, downloadable builds.
- Deployment and pushing live (yours). This plan delivers code and config files only.
