# The mock of snow on the ground and of clouds behind aircraft

Two pages of the running app with a trial version of the snow: pictures of the cover, and 18 clips of the clouds and the spray. They settled the look for TC3D-786 (Build up rain and snow on the ground, and let taxiing and departing aircraft kick it up). The answers stand in [the design](../../ground-snow-and-water.md), "Decided".

## What was asked and answered

| Question | Shown | Answer |
|---|---|---|
| How white should lying snow be? | 5, 30 and 200 mm at Minneapolis and Denver, noon, dusk and night | As in the pictures |
| How strong should the traces on a cleared runway be? | Faint, middle, strong | Middle |
| How strong should the clouds be on open snow? | Restrained, and strong at twice that | Strong |
| What of cleared runways and taxiing, where they hardly show? | Both strengths | Make them stronger |
| Is the mist on a wet runway right? | Takeoff and landing in moderate rain | Good as it is |
| Water from the wheels looks like puffs | A takeoff through standing water | A shape of its own, in the first build |

## Where it lies

- **The trial code** is the branch `tc3d-787-clouds` on GitHub, cut from 9709ca28: the cover and the clouds. It is scratch code to read figures and shader terms from, never to be merged. The clouds are in `src/renderer/hooks/useGroundPlumes.ts`, `src/renderer/hooks/weather/groundPlume.glsl.ts` and `src/renderer/utils/groundPlumes/`.
- **Pictures, clips and the scripts that made them** are on the owner's PC in `X:/dev/towercab-3d.wt/_kept/ground-snow/`; `resume/RESUME.md` there has the exact commands.

## Make it again

1. Check out the branch, and copy `resume/scripts/` to `.tmp/routed/snow/`.
2. Pictures and clips are taken on the Windows gate builder: `pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log {log} --timeout 2700 --slot heavy --os windows -- pnpm exec node .tmp/routed/snow/film.ts film {clip names}`. The clock is held and stepped by 1/30 s a frame, so a slow machine does not change a clip.
3. Build the page with `page.mjs`, and its review copy with `embed_media.py`.

## Learned on the way

- Snow at 16.75 h stands under a black sky; 16.2 h shows the dusk.
- The app's own weather refresh after five minutes replaces the staged visibility in a long take, so the film script stops it.
- A fixed brightness for the cloud is darker than the cover at dusk: it has to follow the snow's own light.
