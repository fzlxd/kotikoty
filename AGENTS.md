# AGENTS.md — kotikoty

Cardboard edition of the 8×8 puzzle game (Russian UI, v2.0.0). Preserve the original artwork and four-mode build in main history at 5c1f40c (archive/v1.8.0, tag v1.8.0). Web/PWA deployed to Vercel (`https://kotikoty.vercel.app`) with automatic idle/refresh seamless updates (`sw.js` + `version.json`), two global Top-10 leaderboards (`Upstash Redis` `fra1` via `/api/leaderboard`), RU/EN profanity filter, and structured for Capacitor 9 packaging (iOS App Store & Google Play).

## Stack
- **Node.js 26 LTS** (see .nvmrc), npm ci. Keep build and CI on the same major.
- **TypeScript 7** (`strict`, `noUnusedLocals`, `noUnusedParameters`)
- **Vite 8** (`base: './'`, build-generated `dist/version.json` & `dist/sw.js`)
- **Vitest 5** (unit tests in `tests/`)
- **Capacitor 9** (`@capacitor/core`, `android`, `ios`, `haptics`, `status-bar`, `splash-screen`)
- **Vercel Functions + Upstash Redis** (`@upstash/redis`, `@vercel/functions`)

## Commands
```bash
npm run dev          # Vite dev server (SW disabled in DEV for clean HMR)
npm run typecheck    # tsc --noEmit
npm run test:ci      # vitest run
npm run build        # tsc --noEmit && vite build -> dist/ (+ version.json & sw.js)
npm run check        # unit tests, typed build, layer/cycle, size and release checks
npm run cap:check    # temporary Android/iOS sync and iOS plist round trip after build
npm run test:browser # muted Chrome, all modes, plus classic without storage or canvas
npm run test:layout  # 20 viewports in muted Chrome, Firefox and WebKit after build
npm run test:audio   # muted Chrome with a signal meter on the real mix bus
npm run test:perf    # muted Chrome on local preview, 1x and 6x CPU slowdown
npm run cap:sync     # build + npx cap sync (after cap add ios/android)
```

## Architecture Boundaries
- `src/core/` (`match`, `journey`, `leaderboard`, `constants`, `rules`, `balance`, `integrity`, `playerName`, `profanity`): **pure game logic only**. Never import DOM APIs, `window`, or Capacitor here (`profanity.ts` is shared between client and `api/`).
- `api/` (`leaderboard.ts`, `_leaderboardLogic.ts`, `_leaderboardStore.ts`): Node.js Vercel Functions backed by Upstash Redis (`KV_REST_API_URL` / `KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_*`). Underscore-prefixed helpers are not HTTP routes.
- `src/platform/` (`player`, `storage`, `nativeBridge`, `updater`, `leaderboardApi`): Web ↔ Native boundary. All persistence, sanitization, reset epoch, haptics, global API sync, and seamless update lifecycle go through here.
- `src/engine/` (`audio`, `soundEffects`, `gameTimers`, `preloader`): media, pausable delays and weighted preloader.
- `src/main.ts` connects the features. Keep match transitions in `core/match.ts`, pointer input and previews in `ui/board/`, profile and leaderboard views in `ui/dialogs/`, and background handling in `ui/lifecycle.ts`.
- `src/ui/renderer.ts`: DOM construction via `createElement` + `textContent` only.
- `public/`: static assets loaded with relative `./` paths (`./assets/...`, `./icons/...`, `./manifest.webmanifest`). Do NOT place runtime files in root `assets/`.
- `src/styles/`: imported inside `src/main.ts` in strict order (`tokens` → `board` → `tray` → `modals` → `loader` → `responsive`).

## Three-Tier Guardrails (Mandatory)

### NEVER (Immediate Violation)
- **Never ship test, mock, demo, or pre-seeded user data** (fake leaderboard rows, dummy profiles, debug fixtures) into `src/`, `public/`, `index.html`, or `dist/`, and **never leave QA test records in live Upstash Redis** (always clean up QA IDs in `finally`; never wipe real players unless explicitly asked). *(Learned from v1.0–v1.1.1 regression where `STARTER_LEADERBOARD` leaked into production.)*
- **Never force-reload or swap active game bundles mid-match.** Active games must finish uninterrupted.
- **Never re-introduce `#update-toast` (bottom update bar) or `#haptics-slider` (vibration intensity slider).** Vibration is ON/OFF switch only (`role="switch"`). Updates install automatically on refresh/idle and show `#settings-update-dot` + `#settings-update-btn` strictly when a newer version ships mid-match.
- **Never run automated browser tests with audible sound** — always pass `--mute-audio` to headless Chrome/browsers.
- **Never leave stray/garbage files** (`.DS_Store`, unused exports, dead CSS, raw unoptimized audio/images, temp scripts) in the repo or commit `dist/`, `node_modules/`, `.vercel/`, or `.env*`.
- **Never violate CSP or security invariants:** `vercel.json` enforces `script-src 'self'; worker-src 'self'; style-src 'self'; upgrade-insecure-requests`. No inline `<script>`, inline `style="..."`, `innerHTML`, `eval`, or `window.*` globals.
- **Never call `navigator.vibrate` or `@capacitor/haptics` outside `src/platform/nativeBridge.ts`**, and never register browser Service Workers inside native Capacitor (`isNative === true`).
- **Never re-introduce heavy `backdrop-filter: blur(...)` or per-tile `filter: drop-shadow(...)`** on hot game surfaces/sprites — use pre-baked sprites and 3D clay CSS borders/shadows for smooth mobile GPU performance.

### ASK FIRST
- Changing `localStorage` key schemas in a backwards-incompatible way or triggering a full user reset (`USER_RESET_EPOCH` + Upstash Redis wipe).
- Adding or upgrading native Capacitor plugins (breaks OTA JS compatibility with already-installed App Store / Google Play binaries; requires raising `MIN_NATIVE_VERSION`).
- Adding new external dependencies, analytics, or backend endpoints.

### ALWAYS
- Preserve the local Fredoka 700 wordmark and Nunito UI, WOFF2 preloads, offline cache and both OFL notices. Keep original portraits on main in docs/artwork/v1.8.0, outside the web bundle. Use solid colours and geometric placeholders in the cardboard edition. See [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) and [docs/ASSETS.md](docs/ASSETS.md).
- Keep Redis record updates atomic. Scope profiles and both boards to USER_RESET_EPOCH. Reject submissions from earlier epochs. A user-authorized full reset includes settings and checkpoints. Test competing writes on an isolated local Redis socket. Do not log request data, credentials or raw storage errors. Use official vibration APIs only. See [docs/TESTING.md](docs/TESTING.md) and [docs/PERFORMANCE.md](docs/PERFORMANCE.md).
- **Read `AGENTS.md` and the relevant `docs/` files before editing** so changes stay consistent with established naming (`camelCase` TS, `kebab-case` CSS, `UPPER_SNAKE_CASE` docs), module boundaries, CSS order, and existing mechanics.
- **Isolate test fixtures strictly inside `tests/`** — never import test helpers or fake records from `src/`.
- **Single version source:** Only edit `"version"` in `package.json` (SemVer `X.Y.Z`) and run `npm install --package-lock-only`. `vite.config.ts` injects `__APP_VERSION__` and emits `dist/version.json` + `dist/sw.js` automatically.
- **`api/` Node ESM imports (`"type": "module"`):** Always use explicit `.js` extensions on relative imports inside `api/` (`./_leaderboardLogic.js`, `../src/core/profanity.js`) so Vercel Node ESM never throws `ERR_MODULE_NOT_FOUND`.
- **Core product invariants:** Centered text `kotikoty` in the silent two-button menu, named SVG box layers, five marked circular avatars (`storageKey('kotikoty_player_avatar_v1')`); two global Top-10 leaderboards (`Upstash Redis` `fra1`, `#11+` own row under `•••`, offline fallback); RU/EN + translit + evasion profanity filter (`src/core/profanity.ts`) enforced on both client and server; whole-slot `.tray-slot` `pointerdown` capture, magnetic drag snap (`<= 0.65` cells), `e.buttons === 0` off-screen release guard, `contextmenu` block on board/tray, and `invalid` tap feedback.
- **Input and profile regressions:** Keep the game shell inert during splash and modal dialogs. Tap placement must cover the tapped cell. Cancel stale drags on lost mouse buttons and keep the last row reachable on short screens. Measure touch clearance from the bottom of the piece (up to 104 CSS px) and use the same position for the sprite, preview and drop. Preserve the local best score and max combo when renaming a profile, and label offline ranks «Локально».
- **Modes.** Classic starts empty and ranks by score and combo. Journey collects up to three types simultaneously. Save settled turns per level. Never restore a checkpoint into classic. Confirm active classic restarts and exits. Settle each accepted clear once. In the level ranking, order equal completed levels by most recent first and give them the same rank. Replays and profile edits preserve the completion order. See [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md).
- **Pause regression checks.** During a game, keep `#pause-dialog` modal until «Продолжить». Preserve underlying dialogs and volume settings. Cancel pending drags and freeze gameplay delays through `GameTimers`. Focus, Escape and unrelated touches must leave audio suspended. Check mid-clear and game-over delays, SFX-only mode and combined music + SFX peaks at 100%.
- **Audio loudness & background pause:** Reference is `bgm.mp3` (`-18.42 dBFS` active RMS). `place.wav` is DSP-normalized (`-18.29 dBFS`). BGM & SFX share `sliderToGain(v) = v^1.5` (`0%=-Inf, 1%=-60dB, 50%=-9.03dB, 100%=0dB`). New SFX must route through `sfxPreBus` and match `-18.4 ± 1.5 dBFS` active RMS without clipping. Always pause BGM and suspend `AudioContext` on `visibilitychange` (`hidden`), `blur`, `pagehide`, and `freeze` (`suspendForBackground` / `resumeFromBackground` + `resume` event, gated by the active screen). Use unified behavior-based recovery for all browsers/devices (no UA sniffing): loading ends automatically in a silent menu. The mode button `click` calls `audio.unlockFromGesture()` synchronously (trusted activation for iOS Safari), unlock listeners only on trusted activations `touchend`/`click`/`keydown` (never `pointerdown`/`touchstart`/`pointerup`), 1-sample primer on every unlock gesture, feature-detect `navigator.audioSession.type = 'playback'`, universal 1-sample primer, delayed `150ms` `suspend()→resume()` kick guarded by `isPerformingPipelineKick` and clock progress, `260ms` `currentTime` clock watchdog, synchronous recreation on gesture for `'interrupted'`/`'closed'`/frozen-`'running'` contexts (`600ms` cooldown), preserve BGM offset, arm unlock even when only SFX is enabled, clear failed decode promises, and keep `if (req.headers.has('range')) return;` in `sw.js`.
- **Visual placement, perf & cross-browser invariants:** `#banner-layer` lives inside `.board-stage` over the lower flap; per-tile drag shine uses `.drag-piece .tile.will-clear`; keep hot animations GPU-only (`transform`, `opacity`). Keep double-tap/pinch zoom permanently disabled (`touch-action: manipulation` on `html, body, button, input, label`, `touch-action: none` on board/tray/loader, `touch-action: pan-y` on scrollable modal lists, Safari `gesture*` / multi-touch / `dblclick` guards, `visualViewport` resize invalidation). Provide `vh` fallbacks before `dvh` (`@supports (height: 100dvh)`), `button, input { font-family: inherit }`, `font-size >= 16px` on text inputs (prevents iOS Safari zoom), `-webkit-text-fill-color: transparent` + `text-shadow: none` on gradient text, standard `font-weight` (`700/800/900`), `-webkit-clip-path`, `::-moz-range-track`, guard `ctx.roundRect`, and separate `"any"` / `"maskable"` entries in `public/manifest.webmanifest`.
- **Docs & silent verification before releasing:** Follow [docs/VERSIONING.md](docs/VERSIONING.md), update `README.md`, `AGENTS.md`, and affected files in `docs/`, prepend a «было → стало» entry in `docs/CHANGELOG.md`, run `npm run typecheck && npm run test:ci && npm run build && npm audit`, run `npm run verify:release` + `npm run cap:check`, check `dist/version.json` + `dist/sw.js`, and verify the live site silently (`--mute-audio`) with positive + negative/edge-case tests, screenshot inspection, and clean Redis (zero QA entries left).
- **Single-trunk architecture & zero dead code:** Keep dependencies unidirectional (`types`/`core` → `platform` → `engine` → `ui` → `main.ts`), prefer feature/behavior detection over UA sniffing in `src/engine/`, integrate every change cleanly into existing pipelines, and remove dead parameters, duplicates, unused exports, and stray files immediately.
