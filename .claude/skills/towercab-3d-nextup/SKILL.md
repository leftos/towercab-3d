---
name: towercab-3d-nextup
description: Profile for the user-level `nextup` skill in the towercab-3d repo (with its sibling towercab-3d-vnas) — loaded by `nextup` at its step 0 for this project's plan convention, traps, concurrency, docs map, changelog and ship rules; its orchestration rules are in `docs/agents/orchestrator.md`. Not a loop of its own; invoke `/nextup`.
---

# towercab-3d profile for `nextup`

The generic loop is the user-level `nextup` skill; this file supplies only what is towercab-3d-specific.

siblings: ../towercab-3d-vnas
linear: towercab-3d

## Plan and tracker

- The plan lives in Linear: every task is a Linear issue in team TC3D, per `~/.claude/docs/plan-operations.md`; `docs/plans/MAIN.md` is its generated snapshot, never edited by hand. The queue is worked in project order. First come `Babylon to Cesium migration` (the owner's #1, design `docs/plans/babylon-to-cesium.md`) and `OSM buildings` (#2, design `docs/plans/osm-buildings.md`).

  Then `vNAS` (the YAAT room join, hardening, dual-source and reconnect), `MSFS model converter`, `Aircraft motion model`, `Remote server hardening` and `Settings drawer` (on `feat/settings-drawer`, design `docs/plans/settings-drawer.md`).

  After them: `Tower mods`, `On-plane cameras`, `Cinematic camera`, `Documentation`, `Tooling and CI`, `Dependency updates`, `Design track` (items that need a design before they take a project slot), then `Cleanup singles`.

  There is no "Current focus" project: Urgent and High priority and the release plan decide what runs first. Blocked issues are read before dispatching anything.
- In the private crate, functional work comes before edge cases and hardening (owner steer). The owner is the crate's only user, so new crate behaviour outranks security hardening and fixes for edge cases no real use hits today.

  Such a crate item, and such a finding from a review or an invariant pass, is **add**ed with no priority (in its project, else `Backlog`) and never raised to Urgent or High; when ordering the queue or cutting a slice, a functional item goes first. A defect that breaks or blocks normal use is not an edge case, and a flaky or timing-out test stays Urgent. The app itself is public with real users, so this rule does not cover host or frontend work.
- `../towercab-3d-vnas` (the private vNAS crate, default branch `main`) has no plan or changelog of its own: team TC3D plans it, and its open work is the Testing Checklist at the end of its `docs/vnas-udp-integration-plan.md`, the project `vNAS dual-source and reconnect`.
- Pre-loop hook: **trade lessons on driving the app and on tests with the other projects.** Run the user-level `conventions-sync` skill once with `--stack driving,testing,ts`, before the queue is read. When it changed anything, `docs/DRIVING_CONVENTIONS.md`, `docs/TESTING_CONVENTIONS.md` and `docs/TS_CONVENTIONS.md`, each with its ledger `docs/.conventions-sync-<stack>.json`, land on main as their own `docs:` commit, staged by name, before the first worktree is cut; the skill commits its side of `~/.claude` itself.
- An item **land**s after its commit; a finished subplan moves to `docs/plans/archive/`. Review findings the item does not fix get an **add**, in the project that shares their files, else in `Cleanup singles`.
- Tracker: **triage** as plan-operations says (GitHub issues reach the team through Linear's sync; an untriaged one is top-level with no project), each placed in the project that shares its files, else in `Cleanup singles`.

  Crate work cites towercab-3d issues with `Refs https://github.com/leftos/towercab-3d/issues/N`, never a closing word: GitHub closes a cross-repo issue a pushed commit names with one, and here an issue closes only when it is **land**ed (Done, closed on GitHub through the sync).
- Releases: the owner plans several releases ahead in `docs/plans/releases.md` (`vNext`, `vNext+1`, `vNext+2`, …, each a theme and its issues); an issue joins with `linear release add towercab-3d <ID>...`, or `--next` for `vNext+1`.

  Release membership is the record of what the cut waits on, as plan-operations' "Release fence" says, and it follows that plan: work the owner authorizes joins the release the plan names for it (`vNext` when the plan names none), never a whole project at once. A review finding booked while an item is built joins `vNext+1`, unless it blocks a `vNext` item's merge or is a security or data-loss bug, which join `vNext`.
- Release blockers: whenever an **add**, a **split** or a ruling makes an open issue wait on another (a sub-issue of an issue in the open release, or a fix that issue needs first), the blocker joins `vNext` too, and the relation is recorded with `linear edit <blocker ID> --blocks <release issue ID>`.
- Pull requests: `gh pr list --repo leftos/towercab-3d --state open --json number,title,author`, and the same with `--repo leftos/towercab-3d-vnas`.
- Hotspots (two items touching one wait on each other): `src/renderer/types/settings.ts` (every setting, and `DEFAULT_SETTINGS`), `src/renderer/stores/settingsStore.ts` (the persisted `version` and the migration repair list), `src/renderer/stores/viewportStore.ts`, `src/renderer/stores/vnasStore.ts`, `src-tauri/src/vnas/`, `src-tauri/src/lib.rs` (the `generate_handler!` list), `src/renderer/hooks/useBabylonOverlay.ts`, `src/renderer/components/CesiumViewer/CesiumViewer.tsx`.

## Agents, gates and landing

The orchestration rules (agents, reviewers, gate commands, app checks, landing) are in the orchestrator overlay, [`docs/agents/orchestrator.md`](../../../docs/agents/orchestrator.md).

## Traps

- A request for yaat-server work (a hub method, an ordering fix, a contract change) goes to the **yaat** repo's inbox (`inbox.ps1 send -To yaat`), never `-To yaat-server`: only yaat sessions work on both repos (owner ruling).

- A cargo check, clippy or test in a fresh checkout or worktree runs with `TC3D_CHECK_BUILD=1` (gate: `--env TC3D_CHECK_BUILD=1`), which skips the Tauri build script's need for `dist/` and `src-tauri/resources/fsltl_converter.exe` (`.claude/rules/src-tauri.md`).

  A build that runs the app (`pnpm run dev`, `cargo build` for the dev app) still needs both: run `pnpm run vite:build` once per fresh tree, after `pnpm install --frozen-lockfile`, and copy the exe from the main checkout's `src-tauri/resources/`.
- The host's `cargo test --features vnas` binary does not start on this machine (`0xc0000139`, TC3D-240): host tests under `cfg(feature = "vnas")` cannot be run locally until that is fixed; say so in the report rather than retrying.
- A `vnas.js` run that is killed (a stopped `pnpm run dev:vnas`) skips its `Cargo.lock` restore: check the diff is only the crate's dependencies, then `git checkout -- src-tauri/Cargo.lock`. `Cargo.lock` never lands carrying the private crate.
- `cargo fmt` over the whole crate rewrites `lib.rs` and files under `src-tauri/src/msfs/`, which are unformatted at HEAD (backlogged): format only the files the item touches (`rustfmt --edition 2021 <file>`).
- Some tests in `src-tauri/src/msfs/tests/` read an installed Community folder at a fixed `X:\Games` path and pass without checking anything where it is absent: `test_parse_aig_aircraft_cfg`, `test_parse_fsltl_generic_model` and `test_parse_icao_type` (`parsing.rs`), `test_fsltl_indexing_end_to_end` and `test_aig_shared_model_crj200_via_unified_indexing` (`resolve.rs`). A green run on the builder does not cover them.
- Windows: never `2>nul` in a command (it creates a file named `nul`; `.claude/hooks/block-windows-nul-redirect.cjs` blocks it).

## Concurrency

- Worktrees: a towercab-only item gets one worktree, an item that touches the crate gets the pair (the `orchestrator` skill's `landing.md`, "Worktrees"); `vnas.js` builds a pair's host half against its crate half, the sibling.
- Slots: the user-level ceiling of five heavy runs (the `orchestrator` skill's "Concurrency") is split into two main slots and three rotating (owner): the main slots go to the `Babylon to Cesium migration` and `OSM buildings` projects, the rotating slots to every other queued item in turn. A main slot whose project has no item ready takes the next queued item.

  A review or fix round of an item near landing goes before a new item. Each worktree compiles the Tauri app into its own `target/` (minutes cold), and most items share a hotspot above.
- Context: read `bash ~/.claude/tools/context-usage/context-usage.sh` at every landing; past 600K the loop stops refilling, per the user-level `nextup`.
- Depends on, where file lists hide it: a crate API one item adds and a host (`src-tauri/src/vnas/`) item consumes; a Tauri command one item adds and a frontend item invokes; two items that each bump the settings `version` (the second rebases its bump).

## Docs map

| What changed | Owning docs |
|---|---|
| Anything a user sees or does | `CHANGELOG.md` (rules in [`changelog.md`](changelog.md)), `USER_GUIDE.md` |
| A keyboard shortcut | `src/renderer/components/UI/KeyboardCheatsheet.tsx`, `USER_GUIDE.md` shortcuts section |
| A dev command, workflow, convention or trap | `CLAUDE.md` when every session needs it, else the `.claude/rules/` file whose `paths:` cover it |
| An app-driving lesson (the `window.__tc3d` hook, driving through the Playwright MCP servers) | the rule in `docs/DRIVING_CONVENTIONS.md` |
| A lesson about tests that would hold in another repo | the rule in `docs/TESTING_CONVENTIONS.md` (any language) or `docs/TS_CONVENTIONS.md` (Vitest, the browser) |
| A store, hook, data flow or rendering stage | the area's doc in `docs/architecture/`, its Tasks table for a new kind of change; `docs/architecture.md`, the index, for what crosses areas (hook order, the list of stores, a new area); `docs/coordinate-systems.md` for transforms |
| A mod manifest field or model requirement | `MODDING.md` |
| Remote-browser behaviour or an HTTP endpoint | `docs/remote-access-architecture.md` (overview, startup, diagrams), `docs/remote-server.md` (endpoints, access, settings sync, proxy), `docs/remote-sockets.md` (WebSockets), `docs/remote-browser.md` (browser side) |
| A vNAS environment, URL or connection step | the crate's `.claude/rules/environments.md` and `docs/ARCHITECTURE.md` |
| A term used in a project-specific sense | the glossary in `docs/README.md` once it exists (an open issue); until then, a comment on that issue |
| An item finished | its issue **land**ed after the commit |

## Changelog

Read by the user-level `changelog-and-commit`: the rules live in [`changelog.md`](changelog.md) beside this file. Read that file whole before Step 0; `nextup` never needs it.

## Ship

Read by the user-level `ship-to-main`; each rule names the phase it adds to or overrides.

- Sibling (Phase 0): towercab-3d-vnas, shipped by the same phases. Source: the `towercab-3d-vnas` beside the worktree when on the same branch, else the main checkout's sibling. Target: always the main checkout's sibling, landing on its `main`.
- Push (Phase 4): towercab-3d is public and pushes at each landing. The crate is metered (private, with workflows), so it is pushed only at the `/nextup` checkpoint, a release, or when the owner asks. CI and release builds compile against the crate's GitHub `main` (local `cargo` and `tauri dev` use the sibling checkout), so a host change pushed before the crate API it calls breaks CI even when local checks pass.

  Once a landing that needs unpushed crate commits is on towercab-3d's `main`, towercab-3d stops pushing too until the checkpoint, where the crate is pushed first, then towercab-3d.
- Gate (Phase 3), in towercab-3d's main checkout after a real cherry-pick: `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/check.log --timeout 900 --slot heavy -- pnpm run check` (`check.js` runs its cargo steps with `TC3D_CHECK_BUILD=1`, so a checkout without `dist/` passes); a crate change also the crate gates in the orchestrator overlay's Gates (`docs/agents/orchestrator.md`), in the crate's main checkout.
- Additive conflict files (Phase 2): `CHANGELOG.md`, `USER_GUIDE.md`. A conflict on the snapshot `docs/plans/MAIN.md` takes either side and runs **snapshot** again.
- Issues (Phase 5): the issue repository is always `leftos/towercab-3d`, also for a crate-only fix. Ship **land**s the issue: it goes to Done and joins `vNext`, `land` posts the comment naming the landing sha, and the sync closes it on GitHub. `linear release complete` later files it under the version without changing its state.
