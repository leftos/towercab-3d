# Cloud types from the METAR

The record of the look, the share of the sky and the cost of drawing each cloud layer as the type its cover, height and CB or TCU suffix call for (TC3D-332).

## What to judge

The stills are not in git; "Repeating it" draws them again as pairs, `<view>-before.webp` (main) and `<view>-after.webp`, same camera, hour and weather, all at KSFO without wind at High quality:

| View | Weather | Drawn as |
|---|---|---|
| `few-cumulus` | FEW035 | cumulus |
| `sct-cumulus` | SCT030 | cumulus |
| `ovc-stratus` | OVC008 | stratus |
| `bkn-stratocumulus` | BKN035 | stratocumulus, as before |
| `sct-tcu` | SCT030TCU | towering cumulus |
| `cb-under-bkn` | FEW025CB BKN090 | cumulonimbus that rises through stratocumulus |
| `cb-through-bkn` | FEW025CB BKN030 | cumulonimbus, whose tower the deck hides |
| `cb-level-bkn` | FEW030CB BKN030 | the same with both bases at one height |
| `above-cb-through-bkn` | SCT030CB BKN035 from 12,000 m | cumulonimbus over the deck it rises through |
| `cb-open` | FEW030CB | cumulonimbus with its anvil |
| `cb-far` | FEW030CB, a storm some 46 km away | cumulonimbus, whole in the picture |
| `cb-sct` | SCT030CB | cumulonimbus |
| `cb-cut-off` | FEW025CB BKN110 | cumulonimbus cut off by the layer above |
| `above-sct` | SCT030 from 3,500 m | cumulus |
| `above-cb` | SCT030CB from 12,000 m | cumulonimbus |
| `cb-dusk` | FEW030CB at 16:18 | cumulonimbus |
| `inset-cb` | FEW030CB, main view and an inset | cumulonimbus |

`cb-far`, `cb-sct`, `cb-cut-off`, `cb-through-bkn`, `cb-level-bkn` and `above-cb-through-bkn` have no picture before. Without wind and with the clock held, two pictures of one view still differ by the grain of the march.

`cb-flash-after.webp` is a flash of lightning inside a cumulonimbus at night (SCT030CB); it has no picture before.

## The rule

| Layer | Base | Type |
|---|---|---|
| CB, any cover | any | cumulonimbus, 8,000 m thick |
| TCU, any cover | any | towering cumulus, 3,000 m |
| BKN, OVC | below 2,000 ft | stratus, 300 and 400 m |
| BKN, OVC | from 2,000 ft | stratocumulus, 450 and 600 m |
| FEW, SCT | below 6,500 ft | cumulus, 500 and 700 m |
| FEW, SCT | from 6,500 ft | flat patches of stratocumulus, 250 and 350 m |

The top of cumulus stays under the next layer's base, but cumulus keeps at least 250 m. A cumulonimbus ends under the lowest layer that leaves it at least 2,000 m, a towering cumulus under the lowest that leaves it 1,000 m; they rise through nearer layers. Only the four layers drawn count as cutting a cloud off. A layer is shaded from the sun by any BKN or more whose base is at least 30 m higher, a CB or TCU only by one whose base is at or above the middle of its slab; every reported layer shades.

A cumulonimbus is a storm of a map of its own, `src/renderer/public/cloud-noise/storms-512.bin`: a body of turrets that end the lower the farther out they stand, and a flat anvil on top that leans east and thins into a veil at its rim. The anvil is measured in the height of its own storm, so the weak, low storms have one too. The map tells a point how far it is from the middle of its storm and how strong that storm is; the cell map of the other clouds does not tell how large a cloud is, and weak clouds would get an anvil with no body under it. One that a layer above cuts off has no anvil, and stands closer to the next. Under an overcast the bodies close into a full base.

A ray gathers from all layers in the order of distance: it goes on through the layer whose march has come least far, until that has passed the next one. Layers that do not overlap are marched one after the other. Between two stations, an altitude band is CB when the stations that report CB hold at least half of its weight, else TCU when those that report either do; it is then drawn as a storm layer and, where there are any, one layer of the others.

A flash moves into a storm of the highest cumulonimbus layer drawn that stands 2 to 20 km from the camera within 30 degrees of the flash's bearing and is strong enough to hide it; without one it stays where it fell.

Between two stagings a layer's base, type, thickness and whether it is cut off are held, matched to a layer of its kind (CB, TCU or neither) less than 500 ft away. A layer hardly past a limit of the table (0.04 of cover or 150 ft) keeps its type. A CB or TCU keeps the room of 2,000 or 1,000 m off by 150 ft, and stays cut off or not while the room is within 150 ft of its full thickness. 

All that is held is dropped when the clouds are switched off, the airport changes or the debug panel takes or releases the weather. An inset does not learn of the debug panel.

## Cost

GPU time per frame of the clouds at 1920x1080, RTX 4090, in milliseconds, measured with `cost.json` on one browser. "First" is `71544399`, the first build of the cloud types, before layers were drawn in the order of distance and before the storms; "now" is the tree with both.

| View | High first | High now | Medium first | Medium now | Low first | Low now |
|---|---|---|---|---|---|---|
| `tcu-four` | 1.25 | 1.34 | 0.78 | 0.82 | 0.44 | 0.45 |
| `cb-through-decks` | 0.81 | 1.25 | 0.50 | 0.61 | 0.36 | 0.39 |
| `four-layers` | 0.95 | 1.02 | 0.44 | 0.48 | 0.40 | 0.41 |
| `storm-four` | 0.94 | 1.02 | 0.42 | 0.45 | 0.40 | 0.41 |
| `above-sct` | 0.79 | 0.86 | 0.37 | 0.39 | 0.38 | 0.39 |
| `sct-cumulus` | 0.67 | 0.73 | 0.31 | 0.34 | 0.36 | 0.37 |
| `cb-under-bkn` | 0.47 | 0.56 | 0.21 | 0.22 | 0.34 | 0.41 |
| `sct-tcu` | 0.44 | 0.48 | 0.22 | 0.24 | 0.35 | 0.35 |
| `above-cb` | 0.31 | 0.42 | 0.18 | 0.22 | 0.33 | 0.37 |
| `cb-open` | 0.25 | 0.27 | 0.16 | 0.13 | 0.34 | 0.38 |

Two runs of the first build around the run of the new one differ by 0.02 at most. A run can be in a state in which every High and Medium figure is 0.25 higher, for part of its views or for all: `tcu-four` at High was 1.50 there for the first build. Compare figures of one state only, by a run of the old tree before and after that of the new.

What a sample needs at once decides the price of the whole pass: a second place in the shader that gathers light, or noise whose loop the compiler unrolls, made every view a third dearer, also those that never ran it. `fbm` in `cloudStage.glsl.ts` is written as it is for that reason.

## Share of the sky

Percent of the picture more than half covered, looking straight down from 40 km. The baseline is that of [the noise change](../tc3d-335-clouds/RECIPE.md).

| Cover | Drawn as | High | Medium | Low |
|---|---|---|---|---|
| FEW | baseline | 9.8 | 9.4 | 9.0 |
| FEW | cumulus | 9.4 | 9.5 | 9.5 |
| FEW | flat patches | 8.9 | 8.4 | 9.3 |
| FEW | towering cumulus | 10.5 | 10.6 | 9.4 |
| FEW | cumulonimbus | 9.7 | 9.1 | 8.9 |
| SCT | baseline | 39.3 | 39.8 | 38.6 |
| SCT | cumulus | 39.3 | 39.2 | 39.5 |
| SCT | flat patches | 39.4 | 39.2 | 40.5 |
| SCT | towering cumulus | 39.3 | 38.9 | 39.2 |
| SCT | cumulonimbus | 38.8 | 39.6 | 39.5 |
| BKN | baseline | 73.4 | 75.0 | 74.4 |
| BKN | stratus | 73.0 | 73.2 | 73.9 |
| BKN | stratocumulus | 74.1 | 74.4 | 75.1 |
| BKN | towering cumulus | 73.1 | 72.8 | 73.3 |
| BKN | cumulonimbus | 74.3 | 74.6 | 74.6 |
| FEW | cumulonimbus cut off by a layer above | 10.6 | 9.6 | 10.2 |
| SCT | cumulonimbus cut off | 40.8 | 40.8 | 39.9 |
| BKN | cumulonimbus cut off | 73.4 | 73.1 | 72.9 |
| SCT | towering cumulus cut off | 40.0 | 40.0 | 41.9 |
| BKN | towering cumulus cut off | 75.1 | 73.9 | 76.1 |
| OVC | baseline | 100.0 | 100.0 | 100.0 |
| OVC | stratus, stratocumulus, towering cumulus | 100.0 | 100.0 | 100.0 |
| OVC | cumulonimbus | 100.0 | 100.0 | 100.0 |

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

After a change of `CLOUD_CELLS`, `CLOUD_SHEETS`, `CLOUD_CELL_FILL`, `CLOUD_STORM` or `CLOUD_STORM_FILL` in `src/renderer/constants/weather.ts`, or of the cell map or the storm map, measure the shares again.

The storm map comes from `cloudStormMap` in `src/renderer/utils/cloudNoise.ts`; after a change there write it, and the other noise files with it, with `node scripts/dev/cloudNoise.ts`. `tests/cloudNoise.test.ts` fails while the files and the module disagree.