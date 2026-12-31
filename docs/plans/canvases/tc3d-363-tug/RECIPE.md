# Rebuilding the TC3D-363 picture page

The media (`media/`, `push.glb`, `mock-three.js`) total over 1 MB, so only `index.html`, `motion.js`, `build/` and this file are for git. Run everything from the repo root in Git Bash.

1. Put the scripts where the gate sends them to a builder: `mkdir -p .tmp/routed/tug/dl/fg && cp docs/plans/canvases/tc3d-363-tug/build/*.py .tmp/routed/tug/`
2. Turn the built-in aircraft into plain triangles. Sources: `src/renderer/public/a320.glb`, `b738.glb`, `b772.glb`, `crj900.glb`. For each name `m`: `uv run --no-project --with numpy python -I .tmp/routed/tug/conv.py .tmp/routed/tug/$m.npz src/renderer/public/$m.glb`
3. Download `Douglas.ac`, `Douglas.png`, `Goldhofert.ac` and `Goldhofert.png` from <https://gitlab.com/flightgear/fgdata/-/tree/next/Models/Airport/Pushback> into `.tmp/routed/tug/dl/fg/`. For each name `f`: `uv run --no-project --with numpy python -I .tmp/routed/tug/ac.py .tmp/routed/tug/$f.npz .tmp/routed/tug/dl/fg/$f.ac`
4. Render the stills, then the model of the loops, each through the gate:

   `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/routed/tug/stills.log --timeout 1200 --slot heavy -- pwsh -NoProfile -File scripts/scenery/blender-job.ps1 .tmp/routed/tug/stills.py --out .tmp/routed/tug/out`

   The same with `glb.py` in place of `stills.py`.
5. For each still: `ffmpeg -y -i .tmp/routed/tug/out/$n.png -c:v libwebp -quality 86 docs/plans/canvases/tc3d-363-tug/media/$n.webp` (quality 95 for the names ending in `_600`).
6. `node ~/.claude/tools/mock-three/cli.ts new .tmp/routed/tug/scaffold --model .tmp/routed/tug/out/push.glb`, then copy its `mock-three.js` and `push.glb` beside `index.html`.
7. Review copy: `uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py docs/plans/canvases/tc3d-363-tug/index.html .tmp/mocks/tc3d-363-tug`
8. Stills of the loops at chosen moments: `uv run .tmp/routed/tug/moments.py .tmp/mocks/tc3d-363-tug/index.html .tmp/routed/tug/shots/m`

The built-in aircraft have no landing gear, so `lib.py` adds plain gear at the real wheel positions.
