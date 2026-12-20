# AGENTS.md — kotikoty

Pastel 8×8 Block Blast puzzle game (Russian UI). Web/PWA deployed to Vercel (`https://kotikoty.vercel.app`) and structured for Capacitor 9 packaging (iOS App Store & Google Play).

## Stack
- **TypeScript 7** (`strict`, `noUnusedLocals`, `noUnusedParameters`)
- **Vite 8** (`base: './'` — required for both Vercel and native WebView)
- **Vitest 5** (unit tests in `tests/`)
- **Capacitor 9** (`@capacitor/core`, `haptics`, `status-bar`, `splash-screen`)

## Commands
```bash
npm run dev          # Vite dev server
npm run typecheck    # tsc --noEmit
npm run test:ci      # vitest run
npm run build        # tsc --noEmit && vite build -> dist/
npm run cap:sync     # build + npx cap sync (after cap add ios/android)
```

## Architecture Boundaries
- `src/core/` (`constants`, `rules`, `balance`, `integrity`): **pure game logic only**. Never import DOM APIs, `window`, or Capacitor here.
- `src/platform/` (`storage`, `nativeBridge`): Web ↔ Native boundary. All persistence, sanitization, and haptics go through here.
- `src/engine/` (`audio`, `fx`, `preloader`): media, dual-canvas soap bubbles/particles, and weighted preloader.
- `src/ui/renderer.ts`: DOM construction via `createElement` + `textContent` only.
- `public/`: static assets loaded with relative `./` paths (`./assets/...`, `./icons/...`, `./manifest.webmanifest`). Do NOT place runtime files in root `assets/`.
- `src/styles/`: imported inside `src/main.ts` in strict order (`tokens` → `board` → `tray` → `modals` → `loader` → `responsive`).

## Non-Obvious Invariants
- **Security / CSP:** `vercel.json` enforces `script-src 'self'; style-src 'self'; upgrade-insecure-requests`. Never add inline `<script>`, inline `style="..."`, `innerHTML`, `eval`, or `window.*` globals.
- **Single version source:** Only edit `"version"` in `package.json` (SemVer `1.x.y`). `vite.config.ts` injects `__APP_VERSION__` automatically into Settings UI. Always run `npm install --package-lock-only` when bumping version.
- **Audio loudness:** Reference is `bgm.mp3` (`-18.42 dBFS` active RMS). `place.wav` is DSP-normalized (`-18.29 dBFS`). BGM & SFX share `sliderToGain(v) = v^1.5` (`0%=-Inf, 1%=-60dB, 50%=-9.03dB, 100%=0dB`). Any new SFX must route through `sfxPreBus` and match `-18.4 ± 1.5 dBFS` active RMS without clipping.
- **Haptics:** Never call `navigator.vibrate` or `@capacitor/haptics` outside `src/platform/nativeBridge.ts` — it enforces the user's toggle, intensity scaling, and anti-fatigue throttle.
- **Visual placement:** `#banner-layer` lives inside `.board-stage` (`top: -32px`) so celebration banners never overlap `.hud`. Keep hot animations GPU-only (`transform`, `opacity`).
- **Per-tile drag shine:** Only tiles of a dragged piece inside a clearable line receive `.will-clear` (`.drag-piece .cat-tile.will-clear`).

## Workflow & Docs
- Follow [docs/VERSIONING.md](docs/VERSIONING.md) (SemVer + Conventional Commits + annotated `vX.Y.Z` tags).
- Update relevant files in `docs/` (`README`, `GAME_DESIGN`, `ARCHITECTURE`, `SECURITY`, `MOBILE_ROADMAP`) and prepend a «было → стало» entry in `docs/CHANGELOG.md` for every change.
- Run `npm run typecheck && npm run test:ci && npm run build && npm audit` before releasing.
- Delete temporary/stray files (`.DS_Store`, unused exports, raw sources) — never commit `dist/`, `node_modules/`, `.vercel/`, or `.env*`.
