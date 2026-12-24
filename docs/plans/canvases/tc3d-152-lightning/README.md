# Lightning look (TC3D-152)

**Question:** how should lightning look once Cesium draws it, and how often should it flash?

**Options:** A, today's full-screen white flash, kept out of the cab. B, a flash inside the cloud deck, with the airport left dark. C, the same flash, also lighting terrain, buildings and aircraft from its direction. Rhythm: a flash every 30 to 90 seconds as today, or every 4 to 12 seconds.

**Answer:** C, every 4 to 12 seconds. Recorded on TC3D-152 (Flash lightning without Babylon).

**Reading:** at night C is the only option where the flash lights the airport. A is easy to miss by day. B and C cost at most 0.3 ms while a flash is lit, on the desktop card at 2556x1340.

**Second comparison:** what does a storm show with no cloud layer to light?

**Answer:** the flash lights the ground and adds a soft glow low in the sky, with an even chance of falling within the current view.

**Rebuild:** the page, its clips and the code that drew them are on the branch `spike-cesium-lightning`: `src/renderer/utils/spikeLightning.ts` and `window.__tc3d.lightning` (`setLane`, `trigger`, `setClock`), driven headless against `pnpm run vite:headless` at KSFO from the cab, with broken cloud at 2,500 ft under an overcast at 4,500 ft. The media are not in git.
