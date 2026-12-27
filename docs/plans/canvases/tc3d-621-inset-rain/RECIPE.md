# Rain and snow in insets: graphics cost

TC3D-621, "Draw rain and snow in insets, fewer drops as they get smaller". The limit is 2 ms of graphics time a frame in each window in heavy rain at 1080p.

## Result

Heavy rain and heavy snow at KSFO, 1920x1080, quality High, Precipitation Intensity 1, one PC, headless Edge. No window's difference reaches 2 ms.

Each cell is median / p95 of `gpuCesiumMs`. "Difference" is on less off of those figures. "Per block" is the median, over the on blocks, of a block's median less the mean of the off blocks beside it. `one-default` and `four-default` are insets of the app's default size (0.24 by 0.3 of the main view), `one-half` is one inset of 0.75 by 0.75.

| Weather | Case | Window | Drops | On, ms | Off, ms | Difference, ms | Per block, ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rain | one-default | main | 150000 | 2.68 / 4.43 | 2.35 / 4.94 | +0.34 / -0.51 | +0.34 |
| rain | one-default | inset 1 | 37500 | 0.14 / 0.55 | 0.14 / 0.55 | +0.00 / +0.01 | +0.00 |
| rain | one-half | main | 150000 | 2.67 / 5.38 | 2.36 / 5.02 | +0.30 / +0.36 | +0.43 |
| rain | one-half | inset 1 | 150000 | 0.76 / 1.52 | 0.69 / 1.39 | +0.06 / +0.12 | +0.09 |
| rain | four-default | main | 150000 | 2.92 / 8.61 | 2.44 / 8.19 | +0.48 / +0.42 | +0.37 |
| rain | four-default | inset 1 | 37500 | 0.15 / 1.06 | 0.14 / 0.99 | +0.00 / +0.06 | +0.00 |
| rain | four-default | inset 2 | 37500 | 0.15 / 3.44 | 0.14 / 3.09 | +0.01 / +0.35 | +0.01 |
| rain | four-default | inset 3 | 37500 | 0.14 / 2.74 | 0.14 / 2.91 | +0.00 / -0.17 | +0.01 |
| rain | four-default | inset 4 | 37500 | 0.13 / 0.76 | 0.12 / 1.00 | +0.00 / -0.24 | +0.00 |
| snow | one-default | main | 200000 | 2.76 / 4.52 | 2.51 / 4.67 | +0.25 / -0.15 | +0.36 |
| snow | one-default | inset 1 | 50000 | 0.14 / 0.55 | 0.14 / 0.49 | +0.00 / +0.06 | +0.00 |
| snow | one-half | main | 200000 | 2.83 / 5.48 | 2.52 / 5.10 | +0.31 / +0.38 | +0.39 |
| snow | one-half | inset 1 | 200000 | 0.79 / 1.60 | 0.62 / 1.43 | +0.17 / +0.18 | +0.12 |
| snow | four-default | main | 200000 | 2.98 / 8.01 | 2.45 / 7.99 | +0.53 / +0.02 | +0.33 |
| snow | four-default | inset 1 | 50000 | 0.14 / 1.86 | 0.14 / 2.25 | +0.00 / -0.38 | +0.00 |
| snow | four-default | inset 2 | 50000 | 0.14 / 2.69 | 0.14 / 2.86 | +0.00 / -0.17 | +0.01 |
| snow | four-default | inset 3 | 50000 | 0.13 / 0.77 | 0.13 / 1.17 | +0.00 / -0.40 | +0.00 |
| snow | four-default | inset 4 | 50000 | 0.14 / 0.67 | 0.14 / 0.64 | +0.00 / +0.03 | +0.00 |

The main view's figures include the droplets on the cab glass, held fully wet. Wet ground is held dry, so its cost is left out. The p95 of the insets in `four-default` swings by milliseconds with rain off too, since five WebGL contexts share the card. No case made the insets draw by turns.

## Stills

`rain-one-default.webp` and `rain-one-half.webp`: heavy rain in the main view and in an inset.

## Measuring again

An inset times no graphics work, so for the measurement only, take `if (!isInset)` off `beginCesiumGpuFrame` and `publishGpuTimings` in `src/renderer/hooks/useFrameListeners.ts`, and put it back afterwards.

Start `pnpm exec vite --mode headless --port 5190 --strictPort` in the tree and check that `/api/dev-health` answers `"ionToken":true`. Then, once for `rain` and once for `snow`:

```bash
pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/cost-rain.log --timeout 600 --slot critical --alone --local --reason "graphics cost of rain in insets" -- uv run --no-project --with playwright==1.64.1 python -B docs/plans/canvases/tc3d-621-inset-rain/measure.py .tmp/cost-rain.json rain one-default,one-half,four-default
```

`--stills DIR` in place of the measurement saves a JPEG of each case.
