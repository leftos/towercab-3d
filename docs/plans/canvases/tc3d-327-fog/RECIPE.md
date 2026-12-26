# Rebuilding the fog stills

`index.html` compares the weather stage's fog before and after its optical depth over the reported visibility became ln 20 (`METAR_VISIBILITY_OPTICAL_DEPTH` in `src/renderer/constants/weather.ts`). The stills in `img/` come from `shoot.mjs`, which runs once per tree.

## Source

- Before: a checkout of 527143ac. After: a checkout with `METAR_VISIBILITY_OPTICAL_DEPTH`.
- Both need `pnpm install --frozen-lockfile` and the desktop dev build's settings file with an ion token: `/api/dev-health` answers `"ionToken":true`.

## Steps

Run from the root of the after tree. Each `shoot.mjs` call starts the tree's dev server and one headless Edge on the graphics card, takes the stills and stops both.

```bash
node docs/plans/canvases/tc3d-327-fog/shoot.mjs <before tree> 5186 .tmp/stills/before
node docs/plans/canvases/tc3d-327-fog/shoot.mjs <after tree> 5187 .tmp/stills/after
node docs/plans/canvases/tc3d-327-fog/make-media.mjs .tmp/stills
uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py docs/plans/canvases/tc3d-327-fog/index.html .tmp/mocks/tc3d-327
```

Names after the output folder (`v1-0.5 v2-10`) limit a run to those stills.

## What a run sets

- KBOS, fixed time 13:00, `fogIntensity` 1, `visibilityScale` 1, weather interpolation off, High stage preset, no precipitation.
- V1: the app's own tower camera, heading 119.4 (to the far end of runway 15R/33L), pitch -3, field of view 60. V2: the same place, 500 m above the ground, pitch -10, through `__tc3d.weatherStage.set({ camera })`.
- Visibility 0.25, 0.5, 3, 8 and 10 SM without cloud, and V1 at 0.5 SM with an overcast layer at 600 m.
- The visibility is forced in the weather store before each still, then the run waits 7 s for the fog's ease and for the terrain, and reads the visibility back. Each log line carries the `u_visibility` and `u_fogExtinction` the shader was given.
- The mark in V1 stands on the flat ground at that slant distance from the camera, along the middle of the view. The runway passes 700 m to the side of the tower, so its own points at the short distances lie outside the view or do not exist.
