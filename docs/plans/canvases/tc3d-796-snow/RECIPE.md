# Snow on the ground: pictures for TC3D-796

The page asks the open questions of TC3D-796 (Draw snow lying on the ground and on roofs). Its pictures total over 1 MB, so they are not in git. They come from the running app with the trial code of the branch `tc3d-796`; two things in them are not the app's own:

- The clear runways of question 2 are painted in: `remake/paint.py` puts the bare still over the white one where the airport's surfaces and runways lie.
- The vehicles of question 4 are boxes made by `remake/vehicles.py`, since the bundled scenery has none.

## Make them again

From the trial's worktree, with `remake/` copied to `.tmp/routed/snow/`:

1. `git apply remake/trial-scenery.patch`: it adds the vehicles to Denver's scenery, and the knobs that turn the tower white and leave the vehicles clean.
2. `python .tmp/routed/snow/vehicles.py .tmp/routed/snow/vehicles.glb` through the gate, then copy the file to `scenery/KDEN/trial-vehicles.glb`.
3. The stills, once with `page.json` and once with `retake.json`: `pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log {log} --timeout 2400 --slot heavy -- pnpm exec node scripts/dev/stills/shoot.ts .tmp/routed/snow/{plan}.json`. The order of the views matters: a scenery knob set in one view takes effect when the next airport loads.
4. `uv run --no-project --python 3.12 --with pillow --with numpy python .tmp/routed/snow/assets.py` through the gate: it paints the runways and writes the page's pictures to `.tmp/routed/snow/img/`.
5. Put `index.html` and `img/` into `.tmp/mocks/tc3d-796-snow-src/` and run `embed_media.py` on that page for the review copy.
6. Undo the patch and trash the vehicles.

`remake/cost.ts` is the timing script; it runs from `.tmp/routed/cost/` in a critical slot of the Windows builder. Its case without the snow's code needs the composite's shader text switched by `__tc3dPlain` in `createStage`.
