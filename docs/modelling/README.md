# Building a scenery model

How a landmark goes from its dossier to a GLB the app draws. This is a living page: a trap met or a better way found is written here, and what holds for one building goes on that airport's page. Write only what you met or measured, and mark a guess as one.

The look is [scenery-art-direction.md](../scenery-art-direction.md). The manifest and what the app does with a model are in [MODDING.md](../../MODDING.md).

## Order of work

0. **Look through a film by its keyframes.** For a contact sheet, `ffmpeg -skip_frame nokey -i <film>` decodes only the keyframes, minutes faster on a long film. Where the exact frame matters, seek with `-ss` before `-i`.
1. **Read the dossier's numbers against each other.** Heights that do not add up, or a plan that does not match the OSM footprint, go back before anything is built.

   Official scenery is measured only on free sources: NAIP aerial photos (public domain), public laser scans and FAA records. Where none of them shows a building yet, Copernicus Sentinel-2 pictures may place it and give its outline; a pixel is 10 m, so check it again on the next NAIP photo, and give the credit "Contains modified Copernicus Sentinel data" with its year. Sizes and colours may be read off ground photos; the picture itself is never used, neither as a texture nor as traced artwork. Esri, Google and Bing imagery is never measured, since their terms do not allow publishing data taken from it.
2. **Block out** the whole silhouette from the dossier's sizes, with no detail, and render it from the view of a dated photo. The silhouette is right before any detail goes on. For low, flat-roofed buildings, `scripts/scenery/common/shell.py` has walls with flush windows, blocks, drawn sections, and roofs with their walls.
3. **Detail** from large to small, stopping where the art direction says a distance no longer shows it.
4. **Materials and night lights.**
5. **Measure, render and look**, by day and by night, from the cab, from across the field and from close up.
6. **See it in the app** at its real position, beside the OSM buildings that stay; [the modeller overlay](../agents/modeller.md) says how an installed model gets there. After installing a model, run `python src-tauri/resources/check_scenery.py --strict scenery/{ICAO}`.

## Axes, origin and scale

- One Blender unit is one metre, Z up, `scale` 1 in the manifest.
- The origin is the centre of the footprint at ground level. The mesh goes on below it as a skirt, so ground that is not flat shows no gap.
- The building's main axis lies along Blender +X, exported with +Y up. The manifest's `rotation` is then that axis's compass bearing: at `rotation` 0 CesiumJS points the model's +X north, and it turns clockwise. The first two models were built for +X facing east, and stood 90 degrees off in the app.
- A new airport gives both camera numbers. `cameraPosition.heightAboveGround` is the eye's height over the ground the app draws under the tower model (the eye in the model plus `position.height`), so it holds with terrain flattening on and off.
- `cameraPosition.height` is over the field elevation, not over that ground, and places the camera until the app knows the ground. Compare the two at the tower before setting it: at KSFO they are 1.0 m apart.

## Traps

- **The controller stands inside the tower model.** Its meshes are closed shells with outward normals and single-sided materials, so from inside they are not drawn and the view stays clear. One double-sided material, or one flipped face, hangs in front of the controller's eyes. Render from the cab eye on every build.
- **A hidden level face close behind a wall shows through it,** and so does a sloped one that falls away less steeply than the camera looks down on it. Set the slope from the highest view that matters; the look guide's geometry rules say how such faces are built.

  A pale roof behind a parapet draws such dashes from 1 km even where it begins more than 0.6 m behind the wall, which is as far as `hidden_levels` looks. Let its first metres rise toward the wall, more steeply than the camera looks down, and check stills from 1 km.
- **The app's 4x anti-aliasing draws a hidden edge that touches a wall as 1-pixel dashes through it.** Turn the hidden edge away from the viewer, or set it back from the wall. With anti-aliasing off the dashes are gone, so a still with `msaaSamples` at 1 tells them from other lines; [KSMF](ksmf.md#seen-in-the-app) has the measurements.
- **Glass is opaque.** Cesium draws both sides of a see-through face, so a transparent cab window would tint the controller's view. The look guide's glass section says how opaque glass still reads as glass. The one exception is a tower's `cab_glass_clear` pane, hidden whenever the camera is in the cab.
- **Export tangents.** A material with a normal map needs a tangent (the direction the map's own x runs in) at every vertex. Without them CesiumJS works them out from the texture coordinates, and faces that sit on one spot of the texture come out speckled; Blender's stills never show it. `export` in `scripts/scenery/common/glb.py` writes and mends them, and `measure.standard` fails the build when one is missing, not of unit length, or not at right angles to its normal.
- **Emissive means lit at night.** The app fades it out by day, so a surface that should glow only after dusk needs nothing else, and one that is merely bright in daylight must not use it.
- **The OSM id is hidden whole.** When the dossier says one id covers more than this building, the model covers that footprint too, or a hole is left.

## Checking a build

- **An outline alone does not check a base building.** At KDEN the yard wall, the roof hatches and the open deck all lay inside the outline and were wrong while the outline fitted. Lay the edges of the shaded still over the photo as well.
- **Compare the two GLBs triangle by triangle to show that nothing else moved.** Compare the images' bytes too. Stills before and after, drawn on one builder, then only confirm it.
- **Fill a level ring between two outlines strip by strip, not by triangulation.** On a cut corner the joints' points lie on one slanting line, and rounding makes slivers of them: `flat` left 40 open edges on the KDEN tower. `Solid.strip` between matching lines left none.
- **A box with its foot below ground and its top under 1.4 m opens up.** `extrude` in `common/mesh.py` adds the rows for the ground darkening at 0, 0.15, 0.30 and 1.40 m even over the top. Start a low block at 0, or cut its walls at the rows under its top only.
- **The load of the app can change a model's colour.** It loads under one of two sky colours. Take the readings of one load together, and compare two builds on several loads.
- **Wait a few seconds between the app's start and choosing the airport.** On a busy machine a script that chose it at once left the model unloaded for ten minutes; after a pause of 4 s it loaded every time.
