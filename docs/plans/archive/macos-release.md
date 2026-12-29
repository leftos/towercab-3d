# macOS Redistributable — Remaining Checks

Apple Silicon only (`aarch64-apple-darwin`): Intel, Rosetta and universal binaries are out of scope. How the signed build works is in [macos-code-signing.md](../../macos-code-signing.md).

## After the first signed release

- [ ] Once a signed release is out, delete `.github/workflows/release-macos.yml` (the unsigned fallback) and, with it, the install note about older unnotarized releases in `README.md`.

## Runtime checks on Apple Silicon hardware

Each is a human check: run the released `.dmg` build on a Mac.

- [ ] `tc3d://` deep link opens the app. macOS registers the scheme from the bundle's `Info.plist` (the runtime `register_all()` is `#[cfg(any(windows, linux))]`).
- [ ] Tray icon, single-instance, and window-state persistence behave.
- [ ] Auto-updater installs an update from `latest.json`.
- [ ] Remote browser access from another device reaches the Mac host.
- [ ] Convert a real FSLTL/AIG livery copied from a Windows install; textures look correct.
