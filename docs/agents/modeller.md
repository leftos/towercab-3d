# Modeller overlay: towercab-3d

Read by the user-level `modeller` agent before its first edit in this repo. It says where this repo differs from the agent's own definition.

## What is modelled here

Exterior scenery for the custom scenery mods: control towers and airport landmarks, drawn by CesiumJS as glTF models. Only the outside is modelled.

Read in this order: [scenery-art-direction.md](../scenery-art-direction.md) (the look, which takes the place of `docs/design/art-direction.md`), [the modelling guide](../modelling/README.md), the airport's dossier in `docs/modelling/dossiers/`, then the brief.

**The models show the airport as it stands today.** The dossier's newest dated source wins over anything older, your own memory of the building included. A shape the dossier marks UNCONFIRMED is checked against recent footage before it is built, or reported.

**Measure official scenery only on free sources:** NAIP aerial photos (public domain), public laser scans and FAA records. Sizes and colours may be read off ground photos; the picture itself is never used, neither as a texture nor as traced artwork. Never measure Esri, Google or Bing imagery: their terms do not allow publishing data taken from it.

## Running Blender

This repo has no `tools/shared/blender`. A job is a Python script under `scripts/scenery/`, run headless by `scripts/scenery/blender-job.ps1` through the gate from the worktree root:

```powershell
pwsh -NoProfile -File tools/gate.ps1 run --cd <WT> --log <WT>/.tmp/<name>.log --timeout 1200 --slot heavy -- pwsh -NoProfile -File scripts/scenery/blender-job.ps1 scripts/scenery/<airport>/<model>.py --out .tmp/scenery/<airport>
```

- The gate sends it to a builder, so it leaves this PC's graphics card alone. Paths after `--` are relative to the worktree, and everything under `.tmp/scenery/` comes back.
- A run with `--install` writes `scenery/{ICAO}/`. It goes through the gate like any other run, without `--local`, and the files it changed come back. Run it as a second step with `--no-build --install`, so that the GLB that was measured is the one installed.
- A scratch script (a probe, a measurement, a review's test render) goes under `.tmp/routed/{name}/` and runs the same way, `scripts/scenery/blender-job.ps1 .tmp/routed/{name}/{script}.py --out .tmp/routed/{name}/out`, without `--local`: that folder is sent to the builder and what the run writes there comes back. Nowhere else in `.tmp/` is.
- The log's `CYCLES DEVICE` line says what drew the stills. Noise differs between graphics cards, so compare only stills drawn on one machine.

- Build scripts: `scripts/scenery/{airport}/{model}.py`, sizes as named constants at the top, each with its dossier source in a comment. Helpers two models share live in `scripts/scenery/common/`.
- Trial builds, renders and measures go to `.tmp/scenery/{airport}/`. The finished GLB goes to `scenery/{ICAO}/` at the repo's root, beside that airport's `manifest.json`. That folder is tracked and not bundled with the app.
- To see an installed model in the desktop dev app, run `node scripts/scenery/dev-store.ts put {ICAO}`, which copies the folder into the dev app's scenery store as version 0.0.0, then reload the app's window. The dev app shows no official scenery otherwise until a release is published.
- Installing the listed version replaces the dev copy.
- Whoever lands a changed model of a published airport raises the `version` in its `manifest.json`: the last number for a correction, the middle for a new or rebuilt building, the first for a new look of the whole airport. One airport whose files changed without a raised version stops the whole publication ([scenery-publishing.md](../scenery-publishing.md)).
- The headless dev server needs no copy: it serves the `scenery/` of the tree it runs in.
- The GLB is only ever the output of its script. The script runs on a clean Blender with no add-on and no file outside the repo.

## What every run measures

Written to a JSON file, each beside its target: the bounding box in metres, the origin, the triangle count, the texture count and largest side, the GLB's size, non-manifold and zero-area counts, materials marked double-sided, and faces whose normal points inward.
