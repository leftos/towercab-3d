# Billowing cloud shapes and torn edges

The record of the look and cost check for clouds shaped from 3D noise (TC3D-623; the folder is named for TC3D-335).

## Question and answers

Does the new noise look good enough to land, and should Medium quality have torn edges?

- Owner: the look is good, land it.
- Owner: torn edges at Medium too, if it costs no more than before. It does not (see Cost). Low has none.

## Results

GPU time per frame of the clouds in the worst view (four layers) at 1920x1080, RTX 4090, in milliseconds. Low was measured before the last fixes to the noise shader.

| Quality | Before | After |
|---|---|---|
| High | 2.56 | 0.99 |
| Medium | 1.17 | 0.52 |
| Low | 0.64 | 0.32 |

The share of sky covered is within 3 points of before for every cover code and quality; the furthest is BKN at Medium from 6 km, 76.1 to 73.4.

The shares before the change, the baseline for a later change, in percent of the picture more than half covered:

| Cover | Quality | From 40 km | From 6 km |
|---|---|---|---|
| FEW | High | 9.8 | 10.7 |
| FEW | Medium | 9.4 | 7.3 |
| FEW | Low | 9.0 | 8.9 |
| SCT | High | 39.3 | 38.7 |
| SCT | Medium | 39.8 | 39.2 |
| SCT | Low | 38.6 | 41.4 |
| BKN | High | 73.4 | 72.9 |
| BKN | Medium | 75.0 | 76.1 |
| BKN | Low | 74.4 | 77.3 |
| OVC | High | 100.0 | 100.0 |
| OVC | Medium | 100.0 | 100.0 |
| OVC | Low | 100.0 | 100.0 |

Known: far clouds band horizontally near the horizon, which is older than this change.

## Repeating the measurements

"Before" is a tree at `03685eac`, "after" a tree with the change. Take both on the same machine and browser.

### Files

- `plan.json`: the eight views, all at KSFO without wind, High quality, for the stills script. `extra.json`: one look straight down, for repeats of the noise, and the first view at Medium and Low.
- `drive.mjs`: a headless browser of its own on the dev server, for what the stills script cannot do: the share of sky covered, the GPU cost and a clip. `TC3D_TREE` names another tree to serve.

### Stills

From the tree to picture:

```bash
pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/stills.log --timeout 1200 --slot heavy -- node scripts/dev/stills/shoot.ts docs/plans/canvases/tc3d-335-clouds/plan.json --out .tmp/routed/stills/after
```

The same with `extra.json` gives the extra pictures.

### Share of sky covered, and the clip

The gate sends a script to its builder only from `.tmp/routed/`, so copy `drive.mjs` and `plan.json` to `.tmp/routed/clouds/` first:

```bash
pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/fraction.log --timeout 600 --slot heavy -- node .tmp/routed/clouds/drive.mjs fraction .tmp/routed/clouds/fraction.json
pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/clip.log --timeout 600 --slot heavy -- node .tmp/routed/clouds/drive.mjs clip .tmp/routed/clouds/clip
ffmpeg -framerate 30 -i .tmp/routed/clouds/clip/%03d.jpg -c:v libx264 -crf 20 -preset slow -pix_fmt yuv420p -movflags +faststart .tmp/routed/clouds/clip.mp4
```

A share is read from the alpha of the cloud pass, looking straight down: from 40 km, the mean of 24 pictures, and from 6 km, the mean of 36. After a change of the noise or of `CLOUD_NOISE` in `src/renderer/constants/weather.ts`, each cover code has to stay within 3 points of the baseline above.

### Cost

On the PC whose cost is asked, alone:

```bash
pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/cost.log --timeout 600 --slot critical --alone --local --reason "GPU cost of the clouds, on/off blocks" -- node docs/plans/canvases/tc3d-335-clouds/drive.mjs cost .tmp/cost.json
```

Clouds on and off take turns in blocks of 30 frames; the cost is the median over 8 pairs of the block with clouds less the mean of the two beside it without. A last word names the presets to measure, `high,medium`.
