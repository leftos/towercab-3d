# Building a scenery model

How a landmark goes from its dossier to a GLB the app draws. This is a living page: a trap met or a better way found is written here, and what holds for one building goes on that airport's page. Write only what you met or measured, and mark a guess as one.

The look is [scenery-art-direction.md](../scenery-art-direction.md). The manifest and what the app does with a model are in [MODDING.md](../../MODDING.md).

## Order of work

1. **Read the dossier's numbers against each other.** Heights that do not add up, or a plan that does not match the OSM footprint, go back before anything is built.
2. **Block out** the whole silhouette from the dossier's sizes, with no detail, and render it from the view of a dated photo. The silhouette is right before any detail goes on.
3. **Detail** from large to small, stopping where the art direction says a distance no longer shows it.
4. **Materials and night lights.**
5. **Measure, render and look**, by day and by night, from the cab, from across the field and from close up.
6. **See it in the app** at its real position, beside the OSM buildings that stay.

## Axes, origin and scale

- One Blender unit is one metre, Z up, `scale` 1 in the manifest.
- The origin is the centre of the footprint at ground level. The mesh goes on below it as a skirt, so ground that is not flat shows no gap.
- The building's main axis lies along Blender +X, exported with +Y up. The manifest's `rotation` is then that axis's compass bearing less 90, since at `rotation` 0 the model's +X faces east.

## Traps

- **The controller stands inside the tower model.** Its meshes are closed shells with outward normals and single-sided materials, so from inside they are not drawn and the view stays clear. One double-sided material, or one flipped face, hangs in front of the controller's eyes. Render from the cab eye on every build.
- **Glass is opaque.** Cesium draws both sides of a see-through face, so a transparent cab window would tint the controller's view. The look guide's glass section says how opaque glass still reads as glass.
- **Emissive means lit at night.** The app fades it out by day, so a surface that should glow only after dusk needs nothing else, and one that is merely bright in daylight must not use it.
- **The OSM id is hidden whole.** When the dossier says one id covers more than this building, the model covers that footprint too, or a hole is left.
