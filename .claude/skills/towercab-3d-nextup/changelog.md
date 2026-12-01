# towercab-3d profile: Changelog

Read by the user-level `changelog-and-commit`; each rule names the step it adds to or overrides. Bullet style is that skill's "iterate mode" and "Write the bullets".

- Home: one `CHANGELOG.md` at the towercab-3d root, under `## [Unreleased]` with `### Added` / `### Changed` / `### Fixed` / `### Removed`. The crate has none; its user-visible effects are bulleted here.
- What belongs (Step 2): only what a user notices or cares about (below). A fix to something unreleased folds into its Added bullet; `### Fixed` is only for a bug in a published release.
- Audience (Step 4): VATSIM tower controllers. No framework or crate names (Tauri, Cesium, Babylon, SignalR, Zustand); UI vocabulary stays (Settings → Graphics, the vNAS popover).
- Sibling (Step 0, Step 1): towercab-3d-vnas, snapshotted and scoped like towercab-3d: the `towercab-3d-vnas` beside the current checkout when it is on the same branch (a pair), else the main checkout's sibling.
- Commit order (Step 8): the crate first (its code and tests), then towercab-3d with the changelog, plan and host/frontend changes.

## What belongs

Included: a new feature users can see or use, a bug fix that affects their experience, a change to an existing feature's behaviour, a removed feature or setting, and a performance improvement users will notice.

Left out: internal refactoring and code improvements, TypeScript or compilation fixes (unless they fix a user-visible bug), developer tooling (build scripts, CI), dependency updates (unless they add a user-facing feature), and code quality work (linting, type safety). Not every commit gets a bullet.

## Wording

- Plain language for end users, no developer jargon.
- Active voice: "Added dark mode", not "Dark mode was added".
- Specific but short: "Fixed aircraft labels disappearing when zooming out", not "Fixed label bug".
- The user's benefit, not the technical solution.
