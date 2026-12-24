# Building brightness at night (TC3D-423)

**Question:** how dark should 3D buildings get at night, once the sun no longer lights them from below the horizon?

**Options:** today's look, with the sun shining up from below; as bright as the ground, dimming only when night darkening dims the ground; half way, one step darker than the ground; near black, with little left but the lit windows.

**Answer:** as bright as the ground. Recorded on TC3D-423 (Stop the sun lighting building walls from below the horizon at night).

**Reading:** the four differ most on roofs and on plain walls. With night darkening off, the two darker options leave dark roofs on bright pavement.

**Rebuild:** the page and its stills are not in git. Drive `pnpm run vite:headless` at KSFO with 3D buildings on, from the default tower position, at fixed hours 22 and 17, with night darkening off and on at 0.7. For each option set the buildings tileset's `lightColor` and `imageBasedLighting.imageBasedLightingFactor` in a `scene.preRender` listener: today is an undefined light colour and a factor of 1. The others have no direct light and a factor of `cabNightFactor` times 1, 0.6 or 0.3.
