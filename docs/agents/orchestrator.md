# Orchestrator overlay: towercab-3d

Read by the user-level `orchestrator` skill before the first brief in this repo. Its rules add to the skill's; the `towercab-3d-nextup` profile holds the `/nextup` loop's own fields.

## Agents and reviewers

- Explore starts from `docs/architecture.md` (its Areas table), then the doc of the area it names (its Tasks table), then the crate's `docs/ARCHITECTURE.md` for vNAS work. A Rust second opinion is `rust-engineer`.
- `aviation-sim-expert` may run on Fable under `~/.claude/skills/orchestrator/model-escalation.md`, on the same triggers and budget check as the user-level agents: after an Opus run comes back unresolved or shown wrong, or up front for a costly-to-undo decision about how aircraft motion is drawn.
- Reviewers beside `code-review`: `tauri-settings-bridge-reviewer` whenever `GlobalSettings` in `src/renderer/types/settings.ts` or `src-tauri/src/settings.rs` changes, and `css-token-auditor` whenever a `.css` file or a `.tsx` with styling changes.
- A new setting follows the project skill `add-setting`; a release follows `prepare-release`.

## Gates

Each runs as `pwsh -NoProfile -File tools/gate.ps1 run --log <log> --timeout <n> --slot <slot> -- <command>`. From a worktree add `--cd <worktree root>` and give `--log` as an absolute path under that root, since a relative `--log` resolves against the shell's folder, not `--cd`.

- Frontend: `pnpm biome check src/ tests/` (`light`, 300), `pnpm run typecheck` (`heavy`, 300), `pnpm vitest run` (`heavy`, 300; the item's test file during a step, the whole suite once at the end). The tests load Cesium's one-file build; `--env TC3D_TEST_CESIUM=source` makes them load its source files, as the app and the full run before a release do.
- Rust: `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` and `cargo nextest run --manifest-path src-tauri/Cargo.toml --cargo-profile test-release` (`heavy`, 900; a filter goes after it), each with `--env TC3D_CHECK_BUILD=1` (`.claude/rules/src-tauri.md`). The gate routes both to its builder, taking a frontend build's `dist/` and the converter exe along as inputs when present.
- Converter Python: `uv run --no-project --python 3.12 --with "numpy>=1.24,<2.0" --with "pillow>=11.3" python -m unittest discover -s scripts/shipping/conversion -p "test_*.py" -v` (`light`, 600; `.claude/rules/msfs-conversion.md`).
- Scenery checker Python: `uv run --no-project --python 3.12 python -m unittest discover -s scripts/scenery -p "test_check_scenery.py"` (`light`, 600).
- vNAS build of any change to `src-tauri/src/vnas/` or the crate: `node scripts/shipping/build/vnas.js cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --features vnas -- -D warnings` (`heavy`, 900); from a pair it builds against the pair's crate half, the sibling `vnas.js` picks by default.
- Crate changes, in the crate root through its own `tools/gate.ps1`: `cargo nextest run --cargo-profile test-release`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`, and `cargo doc --no-deps` with no warnings.
- Scratch tests and scripts (a probe, a mutation run, an oracle script) go under `.tmp/routed/<name>/`, never elsewhere in `.tmp/` nor in the session's scratchpad; a brief or review prompt that may lead to one names the folder.

  That folder is sent to the builder with each routed run of the worktree and what the run writes there comes back, so they need no `--local` (`pnpm vitest run --config .tmp/routed/<name>/vitest.config.ts`, `node .tmp/routed/<name>/<script>.mjs`).

  A scratch Rust test reads its input files from there too, by a path from `env!("CARGO_MANIFEST_DIR")`, and is then routed like any other test. A stills plan that measures in its own `prepare` script, with `cost` in its path there, may run in a critical slot on the Windows builder.

  Write their paths relative to the file (`import.meta.dirname`), put an old version of a file there instead of reading git history, keep big data out, never put a token there, and delete the folder when it is done with. `pnpm install` and `tauri dev` stay on this PC. A debug app build (`pnpm exec tauri build --debug --no-bundle …`) and the converter (`pnpm run build:converter`) are routed like a test run, and their output comes back into the tree; only the step that starts the app is `--local`.

  A script meant for the Mac mini (Metal) goes under `.tmp/routed/mac/` or `.tmp/routed/metal/` and runs with `--os macos`; elsewhere under `.tmp/routed/` it goes to the Windows builder. The stills script asks for Direct3D 11 and a Windows browser path, so stills on Metal need a copy of it there with `--use-angle=metal` and `TC3D_BROWSER` set.

  A browser a scratch script starts keeps its profile outside `.tmp/routed/`, in the system's temp folder (`mkdtemp`): a profile is large, and its locked files break the transfer.

  The one exception: a scratch script that needs this PC's logins or tools (`gh`, a browser sign-in, a local app) goes under `.tmp/<name>/`, outside `.tmp/routed/`, since the builder has none of them. A read-only `gh` probe of a few seconds runs bare, without the gate.

  A profiling or timing run holds a builder alone in a critical slot when it can run there (owner): `--slot critical --alone --os windows --reason "<why>" --timeout <at most 600> -- pnpm exec node .tmp/routed/<name>/<script>`; gate allows the pattern `pnpm exec node .tmp/routed/*` for it. Only what needs this PC stays on it: `--slot critical --alone --local` with a `--reason`.

  Either way a run takes 5 to 10 minutes. Build before, in a heavy slot, so the critical slot holds measuring alone, and cut the cases until a run fits.

  A measuring series that may run on a builder (memory, counts) passes `--os windows` on every call, so that no run falls back to this PC unseen, and starts each run after the one before it has ended.

  A run that draws the globe on the Windows builder (a set of stills) goes through `scripts/dev/gate-with-ion-token.ps1` in place of `tools/gate.ps1 run` (`docs/DRIVING_CONVENTIONS.md`, the headless rule).

  A scratch script that drives the headless app goes the same way, never with `--local`: the script and every file it reads under `.tmp/routed/<name>/`, relative paths only, then `gate-with-ion-token.ps1 … -- pnpm exec node .tmp/routed/<name>/<script>.ts`. A comparison with `main` is a second run from a worktree of `main`. A brief that asks for an app check says so. Lidar scripts and their cut data go under `.tmp/routed/<name>/` too; only the first cut of the raw tiles stays on this PC.

  App stills are taken there too: `pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log <log> --timeout 1200 --slot heavy -- pnpm exec node scripts/dev/stills/shoot.ts <plan.json> [--only <view>,<view>]` (`docs/DRIVING_CONVENTIONS.md`, "Take app stills with the tracked script"). It starts with `pnpm exec`, since the builder installs the packages only before a command whose first word is a package runner.
- A Blender run through `scripts/scenery/blender-job.ps1` carries neither `--desktop hidden` nor `--local`, `--install` included. A review brief that lets the reviewer render says so, and that a scratch script goes under `.tmp/routed/<name>/`.
- A commit, whose prek hook runs Biome on staged files: `--log .tmp/commit.log --timeout 300 --slot light -- git commit -F .tmp/msg-<slug>.txt`. A push runs bare (`git push`), never under the gate: its pre-push hooks run their type check and clippy through the gate themselves (clippy with `TC3D_CHECK_BUILD=1`), and a nested gate is refused.

## App checks

- A user-visible change is proved in the running desktop app through the `tauri-app` MCP, launched with `pnpm --dir <tree> run dev -- --agent` so no window shows; the recipe and its rules are in `docs/DRIVING_CONVENTIONS.md`. A visible run (without `--agent`) tells the user "hands off" first, and the app is stopped when done.
- vNAS work against a local YAAT server and CRC runs through the `yaat-client-driver` MCP (`yaat-server/docs/client-driver-mcp.md`).

## Landing

- Plan and docs-only commits go straight to `main` and are pushed.
