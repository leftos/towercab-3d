# Cloud edges and grain: before and after

The stills for TC3D-334 (Upscale the cloud pass temporally with a depth-aware upsample): the clouds' edges held to the scene's at High, a plain bilinear upsample at Medium and Low, and a grain that stands still.

`plan.json` holds the views, all at KSFO without wind. "Before" is a tree at `a80c92fd`, "after" a tree with the change; each needs its dependencies installed, on the builder too. The pictures are not in git.

## Stills

```bash
pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/after.log --timeout 1200 --slot heavy -- node scripts/dev/stills/shoot.ts docs/plans/canvases/tc3d-334-cloud-edges/plan.json --out .tmp/routed/stills/after
```

`--only edge-tower,cab-bars` takes some views. Judge crops at full size or enlarged without smoothing: the differences are one to a few pixels wide.

| View | What to look at |
| --- | --- |
| `edge-tower` | the tower's cab and shaft, the terminal roof and the hills against cloud |
| `hills-ovc` | hills in a low overcast, and the grain over the horizon, the strongest of all views |
| `aircraft-cloud` | wing tips and fin against cloud |
| `grazing-bkn` | long steps through a broken layer near the horizon |
| `edge-tower-medium` | the edge view at Medium, with the bilinear upsample |
| `no-clouds` | haze without clouds: before and after differ no more than two runs of one tree do, which is a few single bytes by one level, and now and then a stretch of ground that loaded differently |
| `still-00` to `still-11` | one camera, the weather clock 17 ms on in each: the grain changes before, not after |
| `pan-00` to `pan-11` | the camera turns one degree a frame |
| `cab-bars` | bars 3 m from the camera and two masts 300 m off |

The builder has no tower cab model, so the `cab-bars` view adds its bars and masts as boxes from its `prepare` script. It stays the last view, since the boxes stay in the scene.

## Upsample on and off in one run

The depth-aware part is read every frame from the preset, so the page can switch it:

```js
const { WEATHER_STAGE_PRESETS } = await import('/constants/weather.ts')
WEATHER_STAGE_PRESETS.high.depthAwareUpsample = false
```

That compares it with the bilinear upsample. The shader before the change needs its own tree.

## Choices

- **Likeness:** a cloud texel counts in full up to a gap of 5 percent between its scene distance and the pixel's, and not at all from 10 percent.
- **Grain:** a hash of the pixel. Interleaved gradient noise drew regular stripes in `hills-ovc`; the hash leaves a speckle without a pattern. Where a sheet still speckles near the horizon at High, the march's steps are held short (`stepCap` in `WEATHER_STAGE_PRESETS`); the jitter is unchanged.

## What remains

- An edge pixel that the scene's antialiasing has mixed with sky keeps a trace of the sky's blue, one pixel wide, since the scene has one depth for it.
- A mast thinner than a small cloud texel can be missed by all four of them. There the cloud is drawn over it, as before, in shorter gaps.
