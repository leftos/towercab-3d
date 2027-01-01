---
paths:
  - "src-tauri/**"
  - "scripts/shipping/build/vnas.js"
---

# Rust backend and vNAS builds

- **Cargo without a frontend build.** A cargo build normally needs `dist/` and `src-tauri/resources/fsltl_converter.exe`, which a fresh checkout or worktree lacks. With `TC3D_CHECK_BUILD=1` set (exactly `1`; through the gate `--env TC3D_CHECK_BUILD=1`), `src-tauri/build.rs` empties `bundle.resources`, so `cargo check`, `cargo clippy` and `cargo test` run without either.

  Nothing is copied into `target/<profile>/resources/` that way, so run the dev app from a normal build. The switch refuses a `tauri build` (custom-protocol) build.
- **vNAS builds.** The optional `vnas` feature adds 1 Hz updates from the private crate `../towercab-3d-vnas`; without it the app polls VATSIM's feed every second, which VATSIM refreshes about every 15 s.

  `src-tauri/Cargo.toml` depends on the empty in-repo stub `src-tauri/vnas-stub` (same crate name), so the dependency graph never names the private repo and public builds never fetch it.

  Every vNAS cargo command runs through `node scripts/shipping/build/vnas.js cargo …` (for example `node scripts/shipping/build/vnas.js cargo clippy --features vnas -- -D warnings`), which passes cargo a `[patch]` pointing the stub at the private crate and restores `Cargo.lock` afterwards; plain `cargo … --features vnas` compiles the stub and fails. CI writes the same patch to `src-tauri/.cargo/config.toml` with `vnas.js --ci-config` when it has the repo token.
- **Which crate.** `cargo …` and `tauri dev` (so `pnpm run dev:vnas` and `pnpm run check`) build against the sibling checkout `../towercab-3d-vnas` when it holds a `Cargo.toml`, unpushed commits included; `tauri build` and `--ci-config` use the private repo's GitHub `main`. `TC3D_VNAS_CRATE_PATH` names another checkout; `TC3D_VNAS_SOURCE=main`, which the release path sets, forces GitHub `main` for every step (with both set, `vnas.js` stops).
- **YAAT Local sign-in.** `vnas_yaat_local_sign_in` uses the dev server's `/vnas/auth/dev-login` with the stored login's CID or a typed one, and is offered only while `vnas_probe_yaat_local` finds a dev server at the configured URL. The crate's environments are in its `.claude/rules/environments.md`, its connection flow and session states in its `docs/ARCHITECTURE.md` (both under `../towercab-3d-vnas/`).
- **vNAS status events leave under the status lock.** `announce` in `src-tauri/src/vnas/real_impl/state.rs` emits `vnas-state-changed`, `vnas-subscriptions-changed` and `vnas-error` while the writer holds it, and Tauri calls Rust listeners inside `emit`, so a Rust listener that reads the vNAS status deadlocks.
