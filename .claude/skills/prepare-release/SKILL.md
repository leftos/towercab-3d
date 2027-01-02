---
name: prepare-release
description: Prepare a new TowerCab 3D release. Walks through version bump, CHANGELOG promotion, pre-release checks, signed build, commit/tag/push, post-release notes editing, and the leftos.dev page. Interactive — asks for confirmation at the draft-review checkpoint before any push.
---

# Prepare a TowerCab 3D Release

Walk through these steps interactively. Pause at the draft checkpoint (Step 6) for user approval — do not push, tag, or commit before that approval.

The TowerCab 3D release is driven by `.github/workflows/release.yml`, which fires on `v*` tags. The workflow currently uses `generate_release_notes: true` (auto-generated from PR titles) and creates a **draft** release. After CI publishes the build artifacts, this skill overwrites the auto-generated body with curated highlights + the full CHANGELOG section via `gh release edit`.

## Step 0: Pre-flight

Run these checks before touching anything. If any fail, stop and surface the issue to the user.

1. **Branch + clean tree** — `git status -sb` and `git rev-parse --abbrev-ref HEAD`. Must be on `main`. The only modifications allowed at this point are `src-tauri/Cargo.lock` (the signed build will refresh it) — anything else means uncommitted feature work that should land first.
2. **Signing key present** — `Test-Path x:\dev\.tauri\towercab-3d.key`. The signed build script (`build-signed.ps1`) reads this file. If missing, warn the user; they can either generate one (`npx tauri signer generate -w x:\dev\.tauri\towercab-3d.key`) or skip the signed-build step (Step 7.4) and let CI handle signing.
3. **vNAS source preference** — ask: build with vNAS (private repo, default) or `-NoVnas` (public). This is only relevant for the local pre-flight build; CI builds use whatever the workflow configures.

4. **Mac signing** — `Test-Path ./build-signed-macos.ps1` in the main checkout (untracked, like `build-signed.ps1`), and the private crate's checkout `../towercab-3d-vnas` clean and equal to its `origin/main` after a fetch: the Mac build takes the crate from there. A release goes public only with its signed Mac files, so say at once when the script, the crate or the Mac builder is missing.

## Step 1: Read current version

Read these files and confirm they all match (release-blocking if they don't):

- `package.json` — top-level `"version"` field
- `src-tauri/tauri.conf.json` — top-level `"version"` field
- `src-tauri/Cargo.toml` — `[package].version`

If they're out of sync, that's a prior release-prep mistake. Surface it; the user decides whether to repair before continuing.

## Step 2: Find previous release

Run `git tag --sort=-v:refname | head -5` to show the recent tag history. This grounds the version suggestion in actual practice (the project has been bumping patch on `0.0.X-alpha`).

## Step 3: Ask for new version

Suggest the next version (typically a patch bump, e.g. `0.0.46-alpha` → `0.0.47-alpha`). Ask the user to confirm or override. Strip any leading `v` from user input — the version field uses `0.0.47-alpha`, the git tag uses `v0.0.47-alpha`.

## Step 4: Locate the unreleased CHANGELOG section

Read `CHANGELOG.md`. Find the topmost `## ` heading (ignoring the `# Changelog` file title). Cross-check against `git tag --sort=-creatordate | head -10`:

- **Topmost heading matches a released tag** (e.g. `## [0.0.46-alpha] - 2026-04-04` and `v0.0.46-alpha` exists) → CHANGELOG is stale relative to HEAD. **Offer to write it inline now by `/changelog-and-commit`'s rules** (Step 3 opens `## Unreleased` and consolidates it as the difference from the last release; Step 4 words the bullets), then re-read the file. Do not proceed past this step until the topmost section is unreleased. Do not fall back to scraping `git log`.
- **Topmost heading is `[Unreleased]`** → that is the unreleased section. Capture its full body (everything from the heading up to but not including the next `## ` heading).
- **Topmost heading is an untagged version** (e.g. `## [0.0.47-alpha]` with no matching tag) → treat it as the unreleased section.

## Step 5: Pick highlights from the CHANGELOG section

Read the unreleased section captured in Step 4. Select **3-4 user-impactful items** to surface as highlights:

- Prefer items from `### Added` and `### Changed`. `### Fixed` items only if a fix is something users were waiting on.
- Skip purely internal items even if they made it into the changelog (refactors, test infra, build plumbing).
- Tighten each chosen bullet to a short, scannable one-liner — drop sub-clauses about how it works internally. The full detail stays in the Changelog section below the Highlights.
- No marketing language (no "significantly", "robust", "comprehensive", etc.). State the change.
- **Write for users, not developers.** The audience is VATSIM controllers running TowerCab 3D, not contributors. Drop implementation jargon: framework/library names (Cesium, Babylon, Zustand, Tauri), class/method names, exception types, internal subsystem names. Lead with what the user sees and does. Keep user-vocabulary names for actual UI elements (e.g. the "Settings" modal, the bookmark manager).
  - Bad: *"useBabylonOverlay now syncs ENU transforms each frame, fixing label drift on tilt change."*
  - Good: *"Aircraft labels stay glued to their aircraft when you tilt the camera."*

## Step 6: Present draft release notes (CHECKPOINT)

Show the user the draft — the highlights you derived **plus the full unreleased CHANGELOG section verbatim**:

```
## Highlights
- [3-4 derived bullets]

## Changelog
[full body of the unreleased section from CHANGELOG.md, sub-headings included]
```

Also show the **CHANGELOG heading promotion** that will happen on commit. Match the existing file style by inspecting an already-released sibling section (e.g. `## [0.0.46-alpha] - 2026-04-04`). The towercab-3d convention is `## [VERSION] - YYYY-MM-DD` with bracketed version and a date suffix.

```
CHANGELOG.md heading change:
  before: ## [Unreleased]
  after:  ## [0.0.47-alpha] - 2026-05-03
```

If the current heading is `## [Unreleased]`, replace it entirely with the new version heading; do **not** keep an `[Unreleased]` placeholder in this commit (the user will reintroduce one when they next start logging changes).

**Ask the user to review.** Apply any requested edits to the highlights or to the unreleased section in CHANGELOG.md before continuing. Do not proceed to Step 7 without explicit approval.

## Step 7: Ship it (after user approval)

Once the user approves, execute these steps in order. Stop on any failure.

First, in PowerShell, set `$env:TC3D_VNAS_SOURCE='main'`: a release checks and ships GitHub main, so every vNAS step below (`pnpm run check`, the signed build) patches in the private crate's GitHub `main` instead of the sibling checkout `../towercab-3d-vnas`. The gated `pnpm run check` and signed build below also pass it with `--env TC3D_VNAS_SOURCE=main`, and run `--local`, since fetching the private crate from GitHub may not work on a gate builder. Unset it with `$env:TC3D_VNAS_SOURCE=$null` after 7.6, or when you stop on a failure.

### 7.1 Bump version in the version files

Update the version string in all of these files. They must match exactly (no leading `v`, no quotes around the number, etc.):

- `package.json` — `"version": "X.X.X-alpha"` (top-level field)
- `src-tauri/tauri.conf.json` — `"version": "X.X.X-alpha"` (top-level field)
- `src-tauri/Cargo.toml` — `version = "X.X.X-alpha"` (in `[package]`)
- `src-tauri/Cargo.lock` — the `version` of the `towercab-3d` package entry, by hand: `vnas.js` restores this file after a vNAS build, so the signed build never writes it

### 7.2 Update CHANGELOG.md

1. **Promote the heading** — `Edit` the `## [Unreleased]` line to `## [X.X.X-alpha] - YYYY-MM-DD` (today's date, ISO format).
2. **Insert the approved highlights** as a `### Highlights` subsection at the top of the version's section, immediately after the heading and before the first existing subsection (typically `### Added`). Use the bullets verbatim as approved in Step 6.

### 7.3 Run pre-release checks

Run `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/release-check.log --timeout 900 --slot heavy --local --reason "fetches the private crate from GitHub" --env TC3D_VNAS_SOURCE=main -- pnpm run check`. This runs Biome, TypeScript, and Rust (`cargo check` / `clippy` / `fmt --check`). If issues surface (the failure lines in `.tmp/release-check.log`):

- Auto-fixable lints/format → run `pnpm biome check src/ --fix` and `cargo fmt`, then re-run the gated check.
- Anything else → stop and surface the failure to the user. Do not commit a release with failing checks.

Then run the full test suites. GitHub's check does not run the Rust tests, so this run is the only one a release is sure to get. All must pass before the version is tagged; on a failure, stop and surface it.

1. The frontend tests:

   `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/release-vitest.log --timeout 900 --slot heavy --env TC3D_TEST_CESIUM=source -- pnpm vitest run`

   `TC3D_TEST_CESIUM=source` makes the tests load Cesium's source files, as the app does; without it they load the package's one-file build, which is faster.

2. The Rust tests:

   `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/release-cargo-test.log --timeout 900 --slot heavy --env TC3D_CHECK_BUILD=1 -- cargo nextest run --manifest-path src-tauri/Cargo.toml --cargo-profile test-release`

3. The converter and scenery checker tests, in Python:

   `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/release-conversion-tests.log --timeout 600 --slot light -- uv run --no-project --python 3.12 --with "numpy>=1.24,<2.0" --with "pillow>=11.3" python -m unittest discover -s scripts/shipping/conversion -p "test_*.py" -v`

   `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/release-scenery-tests.log --timeout 600 --slot light -- uv run --no-project --python 3.12 python -m unittest discover -s scripts/scenery -p "test_check_scenery.py"`

### 7.4 Run the signed build (optional but recommended)

Run `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/release-build.log --timeout 900 --slot heavy --local --reason "fetches the private crate from GitHub" --env TC3D_VNAS_SOURCE=main -- pwsh ./build-signed.ps1` (with `-NoVnas` after the script per Step 0.3). This:

- Verifies the release builds cleanly with the signing key
- Confirms the installer is created locally before the tag fires CI

If the build fails, stop and read the failure lines in `.tmp/release-build.log`. Investigating locally is much faster than waiting for CI to fail.

If the user opted to skip this step in Step 0, skip ahead.

### 7.5 Build the signed Mac app

Run `pwsh -NoProfile -File ./build-signed-macos.ps1 -AllowDirtyApp` bare from the main checkout: it starts its own gate run on the Mac builder, pinned there, and waits for Apple's notarization, so give it an hour. `-AllowDirtyApp` is needed here because the version files are changed and not yet committed; nothing else may be. It refuses a private crate that is not at its `origin/main`.

It ends with three files in `.tmp/macos-release/`, named with the new version: the `.dmg`, the `.app.tar.gz` and its `.sig`. They are uploaded in Step 8. The script has checked the signature, the notarization, the converter inside the app and the updater key; a failure names which. Stop on one: nothing has been committed yet. [docs/macos-code-signing.md](../../../docs/macos-code-signing.md) says what each means.

A change to any file after this build means building again, so that the Mac app holds what the tag holds.

### 7.6 Commit, tag, push

Stage **only** the files this release touched — do not `git add -A`:

- `package.json`
- `src-tauri/tauri.conf.json`
- `src-tauri/Cargo.toml`
- `src-tauri/Cargo.lock`
- `CHANGELOG.md`

Then:

```
git commit -m "release: vX.X.X-alpha"
git tag vX.X.X-alpha
git push origin main
git push origin vX.X.X-alpha
```

The tag push triggers `release.yml`. Then unset the release switch: `$env:TC3D_VNAS_SOURCE=$null`.

## Step 8: Watch CI, then patch the release notes

The workflow creates a **draft** release with auto-generated notes (PR-title-derived). To replace those with the curated highlights from Step 6:

1. **Wait for the workflow to finish.** Poll `gh run list --workflow=release.yml --limit=1` until the run completes. The Windows installer build typically takes 10–20 minutes. If it crosses 25 minutes without finishing, surface the run URL (`gh run view <id> --web`) so the user can investigate, and stop.
2. **If the run failed**, surface the failed step and the run URL. Do not retry automatically — release failures usually indicate something the user needs to look at.
3. **If the run succeeded**, put the Mac files on the draft: `node scripts/shipping/release/upload-macos.ts --tag vX.X.X-alpha --dry-run` first, read what it prints, then the same without `--dry-run`. It uploads the three files of Step 7.5, adds the Mac entries to `latest.json` beside the Windows ones, and reads both back. It refuses a published release and one whose Windows build has not finished.
4. **Take the comparison pictures.** Every release shows its major visual changes beside the release before it and beside `v0.2.0-alpha`.

   - Views: the fixed views of `scripts/dev/stills/plans/release.json`, plus one view added to it for each new visual feature in the version's CHANGELOG section, each with a `caption`.
   - Builds: `v0.2.0-alpha`, the previous release and this one, in that order, each labelled with its version. Every view is taken in all three, so a new feature shows beside its absence. A view with a `since` is left out of the builds before that label, which must be one of the three.
   - Take and join them as `docs/DRIVING_CONVENTIONS.md`, "Compare builds with the compare script", says.
   - Look at every joined `<view>.png` and read `report.json` for `problems`, `thrown` and `missing`. Retake a wrong picture before going on.
   - Upload the joined pictures to the draft: `gh release upload vX.X.X-alpha <folder>/<view>.png ...`.

5. **Build the release body** locally:

   ```
   **Watch the video of this release:** [YouTube link; leave the line out when the release has no video]

   ## Highlights

   - [highlight 1]
   - [highlight 2]
   - ...

   ---

   ## What it looks like

   ![[caption of view 1]](https://github.com/leftos/towercab-3d/releases/download/vX.X.X-alpha/[view 1].png)

   [caption of view 1]

   [... each view the same way]

   [one line crediting CesiumJS and the imagery providers]

   ---

   ## Changelog

   [full unreleased-section body verbatim, preserving sub-headings]

   ```

   Apply the body via `gh release edit vX.X.X-alpha --notes-file <path>` (write to a temp file under `.tmp/` to avoid quoting issues). The Mac app is notarized, so the notes carry no macOS install warning.

   Uploaded pictures show inline in published notes. Their address may not work while the release is a draft, so a picture missing there is no fault: look again after publishing. One still missing then becomes a link, `[caption](<asset URL>)`, with the URL from `gh release view vX.X.X-alpha --json assets`.

6. **Publish the release**, only once `gh release view vX.X.X-alpha --json assets` lists the Windows setup with its `.sig`, the Mac `.dmg`, `.app.tar.gz` and `.app.tar.gz.sig`, and `latest.json`: a release stays a draft until both platforms are on it. First show the owner the joined pictures, unless they have already seen these, and after publishing check again that each shows or links in the published notes.

   `release.yml` leaves it a draft, so users are offered the update only from this step on: `gh release edit vX.X.X-alpha --draft=false --latest`, then check that `gh release view vX.X.X-alpha --json isDraft` says false.

   Publishing also posts the notes' `## Highlights` and the release link to the TowerCab 3D Discord (`.github/workflows/discord-release.yml`), so the notes must be final before this step, and nobody dispatches that workflow as well. Check that its run is green (`gh run list --workflow=discord-release.yml --limit=1`).

   A red run posted nothing, or says what Discord answered: fix the cause, then run it by hand with `gh workflow run discord-release.yml -f tag=vX.X.X-alpha`. Add `-f dry_run=true` to only print the message in the run's log.
7. **Complete the Linear release — no confirmation.** This runs without asking once the release is published, from the repo root:

   ```
   uv run --project ~/.claude/tools/linear python -m linear release complete towercab-3d --version vX.X.X-alpha --sha $(git rev-parse vX.X.X-alpha^{commit}) --repo-root .
   ```

   Each Done issue of `vNext` whose landing commit (its `Landed <sha>` comment) is in the tag's history moves into a new release named `vX.X.X-alpha` and gets the comment `Released vX.X.X-alpha`; that release is completed. No issue changes state: each went to Done, and its GitHub issue closed, when it was landed.

   The rest stay in `vNext`, every issue of `vNext+1` moves up into `vNext`, and both placeholders keep their ids (`~/.claude/docs/plan-operations.md`, **release**). Report the lines it prints per issue. If it exits 2 with `LINEAR_OAUTH_CLIENT_ID is not set`, the shell predates the user variables: run it from PowerShell after `$env:LINEAR_OAUTH_CLIENT_ID = [Environment]::GetEnvironmentVariable('LINEAR_OAUTH_CLIENT_ID','User')` and the same for `LINEAR_OAUTH_CLIENT_SECRET`.

8. **Update the website, leftos.dev.** Every release ends with its page brought up to date, in the site's own repo, `X:/dev/leftos.dev`. Read that repo's `CLAUDE.md` first: no third-party scripts or embeds, WebP pictures at most 2064 px wide, root-relative links, and a higher `?v=` on every page when the stylesheet or script changes. Check `git status` there, and keep any work of another session.

   - `towercab-3d/index.html`: the version in the pill, the trailer (its YouTube link, and a poster from the film without captions), and the **New in vX.X.X** section, replaced whole: four pictures with a short text each, a card for the rest, and the link to the release notes. A release without a video keeps the last trailer, named by its version.
   - The rest of that page: read every claim against `USER_GUIDE.md` and the CHANGELOG section, and correct what the release changed. Replace a screenshot that shows an old screen or an old look.
   - `index.html`: the version and the picture on the TowerCab 3D card.
   - `privacy-policy.html`: when the release changed what the app sends, stores or shares, with its "Last updated" date.
   - Pictures come from this version: the new build's stills of item 4 (`<folder>/<label>/<view>--<label>.png`), the film's takes, or a fresh still. New pictures get new file names, since browsers and Cloudflare keep the old ones; delete the files no page uses.

   Serve the folder on `127.0.0.1` and look at both pages in light, dark and at 390 px wide: no broken picture, no sideways scroll. Show the owner the preview, and quote every changed sentence of `privacy-policy.html` in the same question, since a preview of the product page does not show them. Then commit and push there, and deploy with `bash ./deploy.sh`. The deploy deletes nothing on the server, so name the files left there to the owner.

   Then open https://leftos.dev/towercab-3d/ and check the version, the trailer link and the new pictures.

## A hotfix

A hotfix ships the issues of `vHotfix` ahead of `vNext`, from the last release tag (`~/.claude/docs/plan-operations.md`, "Hotfix"). The steps above hold, with these differences. `<tree>` is the worktree of the branch `hotfix/v<version>`, which is cut from that tag.

- **Steps 0.1 and 1:** the work is done in `<tree>`, on the hotfix branch, with the fixes committed. The version is the last release's with its last number raised.
- **Step 0.4 and 7.5, the Mac app:** the script builds `-Tree <tree>` and takes the private crate from the folder beside it, so put one there first: `git -C ../towercab-3d-vnas worktree add --detach ../towercab-3d.wt/towercab-3d-vnas origin/main`. Run the script from the main checkout, which alone has it, and copy the three files from `<tree>/.tmp/macos-release/` to where Step 8.3 looks.
- **Step 4 and 7.2, the changelog:** the tag has no `[Unreleased]` section. Write the version's own section above the last release's. The bullets are those main's `[Unreleased]` has for the same fixes.
- **Step 7.3:** run the checks of the tag, not main's: a command, profile or switch main has gained since may not exist there. The branch gets no CI before the tag, since `build.yml` runs for main alone.
- **Step 7.4:** in `<tree>`, run the main checkout's `build-signed.ps1` by its full path.
- **Step 7.6:** push the branch, then the tag.
- **Step 8.4, the pictures:** ask the owner whether the page shows any.
- **Step 8.7:** add `--hotfix`. Without it the command cuts `vNext`.
- **Step 8.8, the website:** the version, the link to the notes and what the fix changes in the page's claims. The **New in** section stays that of the last full release.
- **After publishing:** on main, move the version's section into `CHANGELOG.md` under `[Unreleased]` and take the same bullets out of `[Unreleased]`, so that the next release does not announce them again. Delete the branch here and on GitHub, and the two worktrees.

## Errors and recovery

- **Pre-flight fails (Step 0):** Stop, report, don't proceed. No state mutated yet.
- **Checks fail (Step 7.3):** Stop. Auto-fix what you can; surface the rest. Nothing has been committed yet.
- **Signed build fails (Step 7.4):** Stop. Nothing has been committed yet. The version-file edits and CHANGELOG promotion are still on disk — the user can inspect, fix, and re-run from Step 7.3.
- **Mac build fails (Step 7.5):** Stop. Nothing has been committed yet. A refusal by Apple prints its log; a 403 from `notarytool` usually means an agreement the user has to accept at Apple. The release waits for the Mac build; publishing without it is the user's decision.
- **Tag push succeeds but CI fails:** The git tag is now on the remote. Do not delete it without user approval — re-tagging after a fix is the cleaner path. Surface the failure and let the user decide.
- **Tag already exists locally or remote:** Likely the previous attempt half-shipped. Inspect `git tag` and `git ls-remote --tags origin` to see where the inconsistency is, then ask the user how to proceed (delete and re-tag, or bump version).

## Notes

- Never `git push --force` to `main`. If something needs to be undone, talk to the user first.
- The `src-tauri/Cargo.lock` modification you may see in pre-flight is normal — it's commonly modified by the local cargo patch redirect for the private vNAS crate. The signed build will refresh it; commit it as part of the release.
