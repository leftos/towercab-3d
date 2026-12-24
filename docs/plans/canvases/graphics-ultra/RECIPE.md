# TC3D-501 Ultra comparison: rebuild recipe

`index.html` compares four settings sets for the Ultra graphics level: High, Lean, Table and Max. Its pictures total over 1 MB, so they are not committed; they live in the untracked `.tmp/mocks/graphics-ultra-src/`, and the review copy in `.tmp/mocks/graphics-ultra/` embeds them. The same steps build the pictures of `../inset-terrain/`.

The lanes' values are `LANES` in `shoot/lib.mjs`, the cameras and hours `shoot/shots.json`, the parked aircraft `shoot/aircraft.json`. No tracked source is edited.

## Steps

Run from the root of a worktree with its dependencies installed. An ion token must be in the desktop dev build's settings; the scripts never read it.

1. Driver: `mkdir -p .tmp/driver`, write `{"private":true}` to `.tmp/driver/package.json`, then `npm i playwright-core` in that folder.
2. Server, in the background: `pnpm exec vite --mode headless --port 5176 --strictPort`. `curl http://localhost:5176/api/dev-health` must show `"ionToken":true`.
3. Stills: `node docs/plans/canvases/graphics-ultra/shoot/shoot.mjs .tmp/stills`. It writes the stills and one `readback-<lane>.json` per lane with the values Cesium really uses.
4. Inset stills: `node docs/plans/canvases/inset-terrain/shoot/shoot-inset.mjs .tmp/stills-inset`.
5. Costs, through the gate and alone:

   ```
   pwsh -NoProfile -File tools/gate.ps1 run --cd <worktree root> --log <worktree root>/.tmp/measure.log --timeout 1200 --slot critical --alone --local --reason "TC3D-501 Ultra cost per lane" -- node docs/plans/canvases/graphics-ultra/shoot/measure.mjs .tmp/measure.json high,lean,table,high,lean,table,max,high
   ```

6. Media: `uv run --no-project --with pillow python docs/plans/canvases/graphics-ultra/shoot/to_media.py .tmp/stills .tmp/stills-inset .tmp/mocks/graphics-ultra-src .tmp/mocks/inset-terrain-src`.
7. Review copies: copy each `index.html` into its `-src` folder, then for each name run `uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py .tmp/mocks/<name>-src/index.html .tmp/mocks/<name>`.
8. Stop the server and check that its `vite.js` node process has gone too.

## Notes

- The sun follows the current date: the page's stills are from 24 December. Reshoot every lane together.
- The first load in a fresh browser profile once drew the ground slightly lower than every later load. Check the High stills against Lean: only shadow edges should differ.
- While terrain loads the app can lift the tower camera some 290 m. `settleAt` puts it back and fails when it is not at the tower's height.
- Headless Edge draws on the real graphics card here, with no window. The GPU timer also counts time the card spends waiting for the processor, so the page quotes frame times with the frame limit off.
