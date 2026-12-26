# Cloud types from the METAR

The record of the look, the share of the sky and the cost of drawing each cloud layer as the type its cover, height and CB or TCU suffix call for (TC3D-332).

## What to judge

Pairs in `img/`, `<view>-before.webp` (main) and `<view>-after.webp`, same camera, hour and weather, all at KSFO without wind at High quality:

| View | Weather | Drawn as |
|---|---|---|
| `few-cumulus` | FEW035 | cumulus |
| `sct-cumulus` | SCT030 | cumulus |
| `ovc-stratus` | OVC008 | stratus |
| `bkn-stratocumulus` | BKN035 | stratocumulus, as before |
| `sct-tcu` | SCT030TCU | towering cumulus |
| `cb-under-bkn` | FEW025CB BKN090 | cumulonimbus cut off under stratocumulus |
| `cb-open` | FEW030CB | cumulonimbus with its anvil |
| `above-sct` | SCT030 from 3,500 m | cumulus |
| `above-cb` | SCT030CB from 12,000 m | cumulonimbus |
| `cb-dusk` | FEW030CB at 16:18 | cumulonimbus |
| `inset-cb` | FEW030CB, main view and an inset | cumulonimbus |

`cb-flash-after.webp` is a flash of lightning inside the cumulonimbus at night; it has no picture before.

## The rule

| Layer | Base | Type |
|---|---|---|
| CB, any cover | any | cumulonimbus, 8,000 m thick |
| TCU, any cover | any | towering cumulus, 3,000 m |
| BKN, OVC | below 2,000 ft | stratus, 300 and 400 m |
| BKN, OVC | from 2,000 ft | stratocumulus, 450 and 600 m |
| FEW, SCT | below 6,500 ft | cumulus, 500 and 700 m |
| FEW, SCT | from 6,500 ft | flat patches of stratocumulus, 250 and 350 m |

The top of a cumulonimbus, towering cumulus or cumulus stays under the next layer's base; cumulus keeps at least 250 m.

## Cost

GPU time per frame of the clouds at 1920x1080, RTX 4090, in milliseconds, both trees measured with `cost.json` on the same browser:

| View | High before | High after | Medium before | Medium after |
|---|---|---|---|---|
| `tcu-four`, the worst | 1.08 | 1.48 | 0.59 | 0.76 |
| `storm-four` | 0.93 | 1.17 | 0.51 | 0.66 |
| `four-layers` | 0.93 | 1.19 | 0.51 | 0.69 |
| `above-sct` | 0.58 | 1.03 | 0.38 | 0.61 |
| `sct-cumulus` | 0.48 | 0.92 | 0.34 | 0.55 |
| `cb-under-bkn` | 0.74 | 0.72 | 0.45 | 0.46 |
| `sct-tcu` | 0.54 | 0.67 | 0.36 | 0.45 |
| `above-cb` | 0.70 | 0.55 | 0.42 | 0.42 |
| `cb-open` | 0.51 | 0.49 | 0.34 | 0.41 |

## Share of the sky

Percent of the picture more than half covered, looking straight down from 40 km. The baseline is that of [the noise change](../tc3d-335-clouds/RECIPE.md).

| Cover | Drawn as | High | Medium | Low |
|---|---|---|---|---|
| FEW | baseline | 9.8 | 9.4 | 9.0 |
| FEW | cumulus | 9.4 | 9.5 | 9.5 |
| FEW | flat patches | 8.9 | 8.4 | 9.3 |
| FEW | towering cumulus | 10.5 | 10.6 | 9.4 |
| FEW | cumulonimbus | 10.6 | 10.8 | 11.3 |
| SCT | baseline | 39.3 | 39.8 | 38.6 |
| SCT | cumulus | 39.3 | 39.2 | 39.5 |
| SCT | flat patches | 39.4 | 39.2 | 40.5 |
| SCT | towering cumulus | 39.3 | 38.9 | 39.2 |
| SCT | cumulonimbus | 40.1 | 39.7 | 39.7 |
| BKN | baseline | 73.4 | 75.0 | 74.4 |
| BKN | stratus | 73.0 | 73.2 | 73.9 |
| BKN | stratocumulus | 74.1 | 74.4 | 75.1 |
| BKN | towering cumulus | 73.1 | 72.8 | 73.3 |
| BKN | cumulonimbus | 71.8 | 72.1 | 73.4 |
| FEW | cumulonimbus cut off by a layer above | 9.5 | 9.9 | 9.6 |
| SCT | cumulonimbus cut off | 37.7 | 40.5 | 40.1 |
| BKN | cumulonimbus cut off | 74.2 | 74.1 | 74.4 |
| SCT | towering cumulus cut off | 40.0 | 40.0 | 41.9 |
| BKN | towering cumulus cut off | 75.1 | 73.9 | 76.1 |
| OVC | baseline | 100.0 | 100.0 | 100.0 |
| OVC | stratus, stratocumulus, towering cumulus | 100.0 | 100.0 | 100.0 |
| OVC | cumulonimbus | 99.9 | 99.9 | 99.9 |

The rows cut off were measured under a FEW layer, whose own share is taken out by assuming the two overlap at random.

Cumulus, towering cumulus of SCT and BKN, and broken stratus are from four times as many pictures. The shares from 6 km scatter by up to 7 points, since a near picture holds few clouds: flat SCT, whose noise formula did not change, gives 33.7 at High there against 38.7. Judge a change by the shares from 40 km. A cumulonimbus is wider than a near picture, so it has none.

## Repeating it

"Before" is a tree at `a6a7a341`, "after" a tree with the change.

Stills, from the tree to picture; copy `plan.json` into a tree that does not have it:

```bash
pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/stills.log --timeout 1200 --slot heavy -- node scripts/dev/stills/shoot.ts docs/plans/canvases/tc3d-332-cloud-types/plan.json --out .tmp/routed/stills/after
```

Shares: copy `drive.mjs`, `plan.json` and `cost.json` to `.tmp/routed/clouds/`, then, with the cases of `CASES` in `drive.mjs` to measure (all when left out) and how many times as many pictures:

```bash
pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/fraction.log --timeout 1200 --slot heavy -- node .tmp/routed/clouds/drive.mjs fraction .tmp/routed/clouds/fraction.json 'cumulus FEW,cb SCT' 4
```

Cost, on the PC whose cost is asked; `TC3D_TREE` names another tree to serve:

```bash
pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/cost.log --timeout 600 --slot critical --alone --local --reason "GPU cost of the clouds, on/off blocks" -- node docs/plans/canvases/tc3d-332-cloud-types/drive.mjs cost .tmp/cost.json high,medium
```

After a change of `CLOUD_CELLS`, `CLOUD_SHEETS` or `CLOUD_CELL_FILL` in `src/renderer/constants/weather.ts`, or of the cell map, measure the shares again.