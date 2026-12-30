# CLAUDE.md

## Project Overview

TowerCab 3D is a Tauri 2 desktop application that provides a 3D tower cab view for VATSIM air traffic controllers. It displays real-time aircraft positions on a 3D globe with satellite imagery and terrain, featuring smooth camera controls, aircraft following modes, and extensive customization options.

The desktop app serves the frontend to browsers on the local network on port 8765, refusing other addresses unless `server.allowNonLocalClients` is on; global settings are shared with those browsers, but a remote write cannot change host-owned fields; secrets (other than the Cesium token) and host paths stay on the host. Details in `docs/remote-access-architecture.md`.

## Plan

Linear team TC3D, which also plans `../towercab-3d-vnas`; `docs/plans/MAIN.md` is its generated snapshot, and a design for open work lives in `docs/plans/<name>.md`.

## Commands

```bash
pnpm install
pnpm run dev            # desktop app (without vNAS)
pnpm run dev:vnas       # desktop app with vNAS 1 Hz updates (private crate access)
pnpm run build          # production build without vNAS (also builds the MSFS converter: Python 3.12, or `uv` to fetch it)
pnpm run build:vnas     # production build with vNAS
pnpm run vite:dev       # frontend only, port 5173
pnpm run vite:headless  # frontend plus the dev-only /api/*, port 5174
pnpm biome check src/   # lint (--fix to auto-fix)
pnpm run typecheck      # tsc --noEmit: Vite and Biome skip type checks
pnpm run check          # Biome, TypeScript and Rust checks
```

Run `prek install` once per clone: it runs Biome on staged frontend files at commit, and at push of `main` or `feat/*` the type check and clippy on pushed files, at once, both through the gate (`tools/gate.ps1`). The Rust toolchain is pinned in `rust-toolchain.toml`; bump it deliberately, since a new stable can add lints that fail unchanged code.

Cargo in a fresh tree: `TC3D_CHECK_BUILD=1`; vNAS cargo only through `node scripts/shipping/build/vnas.js cargo …` (`.claude/rules/src-tauri.md`).

"Check the logs" means `temp/console.log`; it is large, so read only the part needed.

## Where things are

- Architecture: `docs/architecture.md` is the index (areas, layers, hook order, the list of stores); each area's doc in `docs/architecture/` holds its tasks, detail, file map and footguns (`docs/coordinate-systems.md` for transforms). React 19 frontend; CesiumJS draws globe, terrain and aircraft, a 2D canvas draws labels and leader lines, CesiumJS also draws rain and snow, and the Babylon.js overlay draws nothing; all camera state lives in `viewportStore`; `remoteMode.ts` tells the desktop app from a remote browser. `@/` maps to `src/renderer/`.
- To change something, find its area in the `docs/architecture.md` Areas table, then start from the Tasks table of that area's doc.
- Driving the app (E2E through `playwright-headless`, `tauri-app` or `playwright`; `window.__tc3d`): read `docs/DRIVING_CONVENTIONS.md` first. Never read or print the Cesium ion token, the Google key or `/api/global-settings`; ask `/api/dev-health` whether a token is loaded.
- Settings: add one with the `add-setting` skill; a global setting also needs the Rust struct and `FIELD_CLASSES`.
- Changelog: user-facing changes only; rules in `.claude/skills/towercab-3d-nextup/changelog.md`.
- Release: the `prepare-release` skill.
- Path rules in `.claude/rules/` load with the files they cover: Rust and vNAS builds, MSFS conversion, renderer UI and stores, touch input, motion tests.
