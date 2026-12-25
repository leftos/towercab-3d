# Rebuilding the wet ground mock

`index.html` compares four strengths of wet ground (TC3D-336, "Draw wet surfaces and rain splashes on the airport"). Its pictures are over 1 MB, so they are not in git; this file rebuilds them under `.tmp/mocks/tc3d-336-wet-ground-src/`.

Option C was chosen, wet in 60 s and dry in 600 s, and `WET_GROUND_LOOK` holds its values. The pictures show the finished version.

## The options

The numbers are `WetGroundLook` in `src/renderer/constants/weather.ts`. `LANES` in `shoot.py` holds them and sets them on the running page with `__tc3d.wetGround.setLook`; no source file is changed.

| Option | darken | sheen | mirror | puddles |
| --- | --- | --- | --- | --- |
| A | dry (`hold(0)`) | | | |
| B | 0.35 | 0.6 | 0 | 0.4 |
| C | 0.35 | 0.6 | 1 | 0.4 |
| D | 0.45 | 0.85 | 1.7 | 0.9 |

## Stills

Start `pnpm exec vite --mode headless --port 5190 --strictPort` in the tree and check that `/api/dev-health` answers `"ionToken":true`. Follow `docs/DRIVING_CONVENTIONS.md`. From this folder, with `RAW` a scratch folder:

```bash
uv run --no-project --with playwright==1.64.1 python -B shoot.py RAW --extra --flash
```

`drive.py` opens a headless Edge of its own, sets the weather and holds the page's clock still, so every option of a view has the same drops. `VIEWS` in `shoot.py` holds the cameras, hours and visibilities. `--extra` adds light and heavy rain, `--flash` a held flash of lightning at night. Views or options can be named: `shoot.py RAW runway,airliner b,c`.

## Media and review copy

```bash
SRC=.tmp/mocks/tc3d-336-wet-ground-src
mkdir -p "$SRC/img" && cp docs/plans/canvases/tc3d-336-wet-ground/index.html "$SRC/"
for f in RAW/{apron-day,apron-night,runway,airliner,flash}-*.png; do
  n=$(basename "$f" .png)
  case $n in apron-*|flash-*) at=1180:340;; runway-*) at=640:430;; *) at=1080:430;; esac
  ffmpeg -y -i "$f" -c:v libwebp -quality 88 -compression_level 6 "$SRC/img/$n.webp"
  ffmpeg -y -i "$f" -vf crop=640:360:$at -c:v libwebp -quality 92 -compression_level 6 "$SRC/img/$n-cut.webp"
done
uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py "$SRC/index.html" .tmp/mocks/tc3d-336-wet-ground
```

## Cost

```bash
pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/cost.log --timeout 700 --slot critical --alone --local --reason "GPU cost of wet ground, A/B/A" -- uv run --no-project --with playwright==1.64.1 python -B docs/plans/canvases/tc3d-336-wet-ground/cost.py .tmp/cost.json c
```

The last word names the options measured against A; without it B, C and D are. It reads `__tc3d.perf().current.gpuCesiumMs` on every frame while the options take turns in short blocks, with dry ground between every two. Readings of `perf().window` a minute apart drifted by more than the options cost.
