# Rebuilding the cloud lighting mock

`index.html` compares four ways of lighting the clouds for TC3D-335 (Replace the cloud value noise and one-sample lighting with Perlin-Worley noise and multi-scattering), its lighting half. The stills come from the headless dev page with `shader.patch` applied, a throwaway change that is not in the source.

The pictures are over 1 MB together, so they are not in git; this file rebuilds them under `.tmp/mocks/tc3d-335-cloud-lighting-src/img/`. The page in this folder shows no pictures without them.

## Stills

In a tree at c6f8aa6e with its dependencies installed:

```bash
git apply docs/plans/canvases/tc3d-335-cloud-lighting/shader.patch
mkdir -p .tmp/routed/tc3d-335
cp docs/plans/canvases/tc3d-335-cloud-lighting/{drive.mjs,plan.json} .tmp/routed/tc3d-335/
pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/final.log --timeout 1200 --slot heavy -- node .tmp/routed/tc3d-335/drive.mjs .tmp/routed/tc3d-335/final all
git apply -R docs/plans/canvases/tc3d-335-cloud-lighting/shader.patch
```

One browser and one held clock shoot every view, so within a view the lanes share the camera, the hour, the weather and the grain of the march. `drive.mjs` writes WebP at quality 88, 1920 x 1080, and `report.json` with the hour, the sun's height and bearing, and the lane, visibility and flash read back from the cloud pass.

For a view with `sunElevation` the script looks for the afternoon hour at which the sun stands that high, so another day gives another hour and the same light. The page's stills were taken with the sun of 26 December.

| View | Weather | Sun, degrees | Hour, solar | Sun's bearing | Heading | On the page |
| --- | --- | --- | --- | --- | --- | --- |
| `sct-noon` | SCT030 | 29.0 | 12:00 | 180 | 300 | yes |
| `bkn-low-toward` | BKN035 | 8.0 | 15:54 | 232 | 232 | yes |
| `bkn-low-away` | BKN035 | 8.0 | 15:54 | 232 | 52 | yes |
| `sct-sunset-toward` | SCT030 | 0.0 | 16:43 | 240 | 240 | yes |
| `bkn-sunset` | BKN035 | 0.0 | 16:43 | 240 | 300 | yes |
| `ovc-day` | OVC008 | 29.0 | 12:00 | 180 | 205 | no |
| `cb-day` | FEW030CB | 29.0 | 12:00 | 180 | 120 | yes |
| `bkn-haze` | 3SM BKN020 | 29.0 | 12:00 | 180 | 110 | no |
| `bkn-haze-sunset` | 3SM BKN020 | 0.0 | 16:43 | 240 | 300 | yes |
| `sct-dusk` | SCT030 | -4.0 | 17:06 | 243 | 243 | yes |
| `cb-night-flash` | SCT030CB | -60.5 | 22:00 | 290 | 253 | no |

All at KSFO from 46.5 m above the ellipsoid at the tower, field of view 60, no wind, weather quality High.

Left out of the page, because the lanes look the same there: `cb-night-flash` and `ovc-day`. Pictures of both taken as PNG (a fourth argument, `png`) differ between A, B and C by more than 2 levels of 255 only on the ground, never on the clouds; D changes the overcast by an amount that does not show. `bkn-haze` differs by a slightly lighter lit side in C and D; `bkn-haze-sunset` takes its place.

## Lanes

The patch reads `window.__tc3dMock` every frame; an empty object draws today's clouds. `{ lane: 1 }` is B, 2 is C and 3 is D. The other fields replace the constants, and the third argument of `drive.mjs` takes a file of such objects, `[{ "name": "c2", "mock": { "lane": 2, "phase": [0.65, 0.2, 0.3, 0.5] } }]`.

| Field | Meaning | Value |
| --- | --- | --- |
| `table` | sun colour and sky colour by the sun's elevation, linear between the rows, before today's darkening toward night | `MOCK_TABLE` in the patch, also on the page |
| `phase` | asymmetry of the forward and of the back lobe, share of the back lobe, share of the lobes against an even phase | 0.55, 0.2, 0.35, 0.35 |
| `octaves` | what each of the three octaves keeps of the optical depth, of the light and of the asymmetry; the knee of the roll-off | 0.6, 0.4, 0.5, 0.9 |
| `powder` | strength, and how fast it fades with the density | 1, 4 |

- **B:** the sky colour goes to the fog tint between a coverage of 0.5 and 1 (BKN a third of the way, OVC all of it), and between a visibility of 12,000 and 4,000 m; at night it is today's fog grey. A layer under higher cover takes the sky colour on both sides.
- **C:** the lobes are scaled to 1 at right angles to the sun, so only the view toward the sun and the one away from it change. The octaves fade out between a sine of the sun's height of 0 and -0.1, and between a coverage of 0.7 and 1, since they would lift the underside of an overcast off the colour of the haze.
- **C, roll-off:** light over the knee bends toward 1 on its strongest channel and keeps its hue. It works on the light of a sample, before the flash is added, so the flash stays as it is.
- **D:** the direct light is dimmed by `strength * exp(-fade * density)` with the density at the sample; the strength falls to 0 between a cosine to the sun of -0.2 and 0.9.

Tried and dropped:

- Lobes at a share of 0.5 and more with an asymmetry of 0.65: the lit edges run together into flat orange patches at sunset.
- Octaves of 0.5 and 0.5: the underside of an overcast gets visibly lighter than today.
- Powder from the depth of the light sample, the textbook form: it turns every lit face grey, since there is only one light sample.
- Powder at a fade of 1.5: a strong speckle on a cumulonimbus. At 4 a faint one is left.

Do not take the cost from the mock: a branch at run time carries every lane's work.

## Review copy

```bash
SRC=.tmp/mocks/tc3d-335-cloud-lighting-src
mkdir -p $SRC/img
cp docs/plans/canvases/tc3d-335-cloud-lighting/index.html $SRC/
for v in sct-noon bkn-low-toward bkn-low-away sct-sunset-toward bkn-sunset cb-day bkn-haze-sunset sct-dusk; do cp .tmp/routed/tc3d-335/final/$v-[a-d].webp $SRC/img/; done
uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py $SRC/index.html .tmp/mocks/tc3d-335-cloud-lighting
cp .tmp/mocks/tc3d-335-cloud-lighting/index.html .tmp/mocks/tc3d-335-cloud-lighting.html
```
