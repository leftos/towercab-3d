# Windows through the night: mock record

Issue: TC3D-166 (Light windows at night by building use and local time). The page held rendered stills of KSFO's terminals, Millbrae and Burlingame, and short clips of a slow turn, all from the app with a throwaway shader.

**How should windows empty through the night?** A: quiet night, where offices, houses and flats thin out until little but hotels, terminals and garages is lit by 03:00. B: about twice as many late windows. C: the same windows lit all night.

**Answer:** A.

**How bright should distant lit windows be?** A: no boost. B: a mild boost, an exact box filter over the pane, which looked almost the same as A. C: a strong boost, up to twice that, whose far windows come closest to a render at three times the resolution but twinkle about twice as much.

**Answer:** C.

**How does a window go dark?** At once, like a real light, not with a fade.

The shares by class and hour, the formulas and the measurements are in the build comment on the issue. The page is rebuilt from the shader on the branch `spike-tc3d-166`: serve it with `pnpm run vite:headless` and take the views at 20:00, 23:00 and 03:00.
