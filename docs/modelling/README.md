# Building a scenery model

How a landmark goes from its dossier to a GLB the app draws. This is a living page: a trap met or a better way found is written here, and what holds for one building goes on that airport's page. Write only what you met or measured, and mark a guess as one.

The look is [scenery-art-direction.md](../scenery-art-direction.md). The manifest and what the app does with a model are in [MODDING.md](../../MODDING.md).

## Order of work

0. **Look through a film by its keyframes.** For a contact sheet, `ffmpeg -skip_frame nokey -i <film>` decodes only the keyframes, minutes faster on a long film. Where the exact frame matters, seek with `-ss` before `-i`.
1. **Read the dossier's numbers against each other.** Heights that do not add up, or a plan that does not match the OSM footprint, go back before anything is built.

   Official scenery is measured only on free sources: NAIP aerial photos (public domain), public laser scans, FAA records and the measured drawings of the Historic American Buildings Survey (public domain). Where none of them shows a building yet, Copernicus Sentinel-2 pictures may place it and give its outline; a pixel is 10 m, so check it again on the next NAIP photo, and give the credit "Contains modified Copernicus Sentinel data" with its year. Sizes and colours may be read off ground photos; the picture itself is never used, neither as a texture nor as traced artwork. Esri, Google and Bing imagery is never measured, since their terms do not allow publishing data taken from it.
2. **Block out** the whole silhouette from the dossier's sizes, with no detail, and render it from the view of a dated photo. The silhouette is right before any detail goes on. Solve that photo's camera from the model's own corners by least squares, and the photo can then be measured; leave out points on ground at another height if they do not fit. For low, flat-roofed buildings, `scripts/scenery/common/shell.py` has walls with flush windows, blocks, drawn sections, and roofs with their walls.

   Solve several photos together where there are several, with points on the ground and on a neighbour already modelled: at [KJFK](kjfk.md#constellation) one camera alone fitted heights up to 1 m wrong. Lay the massing beside the photo before any detail even when every figure is given.

   Take the plan from above and let a camera only confirm it, since a camera solved on a wrong plan takes the error up. Leave a doubtful part free and solve again, and when a camera changes, read again whatever was read off it.
3. **Detail** from large to small, stopping where the art direction says a distance no longer shows it.
4. **Materials and night lights.** Paint in a pass of its own after the shapes are built: it reads each shape by name and moves no corner, so a change of paint is quick and the shape's proofs stand.

   Light that varies over a wall comes from a ramp on the glow picture: each corner's place on the ramp is its level, so one small cell serves every such wall.
5. **Measure, render and look**, by day and by night, from the cab, from across the field and from close up.
6. **See it in the app** at its real position, beside the OSM buildings that stay; [the modeller overlay](../agents/modeller.md) says how an installed model gets there. After installing a model, run `python src-tauri/resources/check_scenery.py --strict scenery/{ICAO}`.

## Axes, origin and scale

- One Blender unit is one metre, Z up, `scale` 1 in the manifest.
- The origin is the centre of the footprint at ground level. The mesh goes on below it as a skirt, so ground that is not flat shows no gap.
- The building's main axis lies along Blender +X, exported with +Y up. The manifest's `rotation` is then that axis's compass bearing: at `rotation` 0 CesiumJS points the model's +X north, and it turns clockwise. The first two models were built for +X facing east, and stood 90 degrees off in the app.
- A new airport gives both camera numbers. `cameraPosition.heightAboveGround` is the eye's height over the ground the app draws under the tower model (the eye in the model plus `position.height`), so it holds with terrain flattening on and off.
- `cameraPosition.height` is over the field elevation, not over that ground, and places the camera until the app knows the ground. Compare the two at the tower before setting it: at KSFO they are 1.0 m apart.

## Two datums

- **A laser scan, a NAIP photo and an FAA record give positions in NAD83. The app's satellite picture is in WGS84,** today the same as ITRF2020. At our airports a point's WGS84 place lies 1.1 to 1.9 m from its NAD83 one: north-north-west in the east, west-north-west in California.
- **Move the origin before it goes into the manifest,** and name the shift and both positions once in the dossier, as [KIAD](dossiers/kiad.md#datum) does. Only the place changes: sizes, bearings, heights above the ground and offsets within one source stay.
- **The command** takes longitude, latitude, height and epoch, from NAD83(2011), EPSG 6319, to ITRF2020, EPSG 9989:

  ```bash
  uv run --with pyproj python -c "from pyproj import Transformer as T; x, y, *_ = T.from_crs(6319, 9989, always_xy=True).transform(-73.781303, 40.642508, 0, 2020); print(f'{y:.6f}, {x:.6f}')"
  ```

- **Epoch 2020,** since the plate drifts under WGS84 by about 2 cm a year and satellite pictures are some years old. A few years either way change the place by less than 0.1 m.
- **In California and Nevada use NOAA's [HTDP](https://geodesy.noaa.gov/TOOLS/Htdp/Htdp.shtml) instead,** from NAD_83(2011) at 2010.0 to ITRF2020 at 2020.0. The ground there moves against the plate, by up to 0.5 m in those ten years, and the command leaves that out. Farther east the two agree within 0.02 m.
- **EPSG 4326 as the target gives no shift at all,** and no warning: PROJ takes NAD83 and WGS84 as equal there. The public lidar sets in Web Mercator behave as if made that way: models placed from them lie off OSM by the datum's step. Treat their positions as NAD83.
- **OSM is WGS84 only where it was traced from a satellite picture.** Outlines taken over from a city's or county's data can lie in NAD83 or between the two, as at [KJFK](dossiers/kjfk.md#datum). Compare a few with the scan first.
- **One OSM outline is good to about 1 m,** so never slide a model onto it. Several outlines that all lie off by the same step show the datum.
- **Where a model joins scan and OSM figures,** bring the OSM ones onto the scan by the measured difference, then move the whole.
- **The dossiers and briefs of KAPC, KDEN, KLAX, KMRY, KOAK, KRNO, KSFO, KSJC, KSMF and KSTS give the scan's places,** in NAD83. Their scripts and manifests hold the app's, each airport moved by one step; [the table](../plans/archive/scenery-datum-shift.md) has both. Take a neighbour's place from its manifest, never from its brief.
- **All models of an airport move together,** the cab and `cameraPosition` with the tower, or their joints open.

## Traps

- **The controller stands inside the tower model.** Its meshes are closed shells with outward normals and single-sided materials, so from inside they are not drawn and the view stays clear. One double-sided material, or one flipped face, hangs in front of the controller's eyes. Render from the cab eye on every build.
- **A hidden level face close behind a wall shows through it,** and so does a sloped one that falls away less steeply than the camera looks down on it. Set the slope from the highest view that matters; the look guide's geometry rules say how such faces are built.

  To find the face that draws a row of dots, send a ray through one dot's pixel and list what it meets in the GLB. Then work out at what angle each hidden face meets the eye: dots stand where that angle is small and positive, and none where it is negative.

  A pale roof behind a parapet draws such dashes from 1 km even where it begins more than 0.6 m behind the wall, which is as far as `hidden_levels` looks. Let its first metres rise toward the wall, more steeply than the camera looks down, and check stills from 1 km.
- **What stands on a box rises from a hole in its top.** A top that runs on inside the higher part is a hidden level face.
- **Two closed shapes that share corner points or an edge join into one, with badly joined edges.** Shift or shorten one by a few centimetres.
- **The app's 4x anti-aliasing draws a hidden edge that touches a wall as 1-pixel dashes through it.** Turn the hidden edge away from the viewer, or set it back from the wall. With anti-aliasing off the dashes are gone, so a still with `msaaSamples` at 1 tells them from other lines; [KSMF](ksmf.md#seen-in-the-app) has the measurements.
- **Glass is opaque.** Cesium draws both sides of a see-through face, so a transparent cab window would tint the controller's view. The look guide's glass section says how opaque glass still reads as glass. The exceptions are a tower's `cab_glass_clear` pane, hidden whenever the camera is in the cab, and the pushback tugs' cab panes.
- **Glass that lies open to the sky, such as a skylight, turns blue** under the app's tone curve. Give it a neutral dark base and a slightly warm reflection, and lower `specularFactor`: a weaker colour factor alone leaves it light. The Flight Center's: base `#3A3935`, roughness 0.5, `specularFactor` 0.2, `specularColorFactor` 5, 4.5, 4.
- **Upright coated glass mirrors more sky than a leaning pane,** and a reflection of 5.5 alone turns pale along a curve. Give it `specularFactor` near 0.3 with a high `specularColorFactor`: [KJFK](kjfk.md#hotel-wings) has the measurements. Panes that lie back, as a cockpit's do, want the same.
- **Bare metal takes the sky's colour,** so a neutral grey came out at C\* 7 to 14 at noon. Give it a warm base, such as `#D0CABF`, and measure it in the app.
- **One curved body of metal, one roughness.** A change of roughness draws a band along it, however wide the blend.
- **Look at level metal toward the sun** before settling its roughness: at [KJFK](kjfk.md#constellation) 0.70 passed in every other view and gave L\* 92 there, and 0.88 gave 65 to 66.
- **A dark accent colour wants a weak reflection,** such as `specularFactor` 0.3, or the sky greys it.
- **A landmark's white shells may reach L\* 83 where they lean to the sun.** Level roofs stay at 80 at most.
- **A picture laid there and back needs its mirror image round it,** not its edge colour. With the edge carried on, the Flight Center's skylight bars looked three times as wide from the cab.
- **Export tangents.** A material with a normal map needs a tangent (the direction the map's own x runs in) at every vertex. Without them CesiumJS works them out from the texture coordinates, and faces that sit on one spot of the texture come out speckled; Blender's stills never show it. `export` in `scripts/scenery/common/glb.py` writes and mends them, and `measure.standard` fails the build when one is missing, not of unit length, or not at right angles to its normal.

  Faces shaded against their own direction fail it: give them one spot of the tile, and only where they lie hidden inside other shapes.
- **Emissive means lit at night.** The app fades it out by day, so a surface that should glow only after dusk needs nothing else, and one that is merely bright in daylight must not use it.
- **Bare metal is black at night,** since it mirrors a black sky. Where lamps light the real thing, a plain `emissiveFactor` with no picture lifts it: 0.066, worked back through the tone curve, gave L\* 19 to 22.
- **A cab's bytes can differ between the two builders** (three vertex colours one count apart), so compare builds only from the same one, pinned with the gate's `--builder`.
- **The OSM id is hidden whole.** When the dossier says one id covers more than this building, the model covers that footprint too, or a hole is left. Where the tiles draw the outline's buildings as separate features, `replacesParts` hides one alone ([MODDING.md](../../MODDING.md#how-scenery-draws)).

## Checking a build

- **A store of finished parts goes stale when a picture's layout moves,** and then a sound model fails its gates. Rebuild the store.
- **Judge mirrored halves apart in every gate.** One lowest value over both let a whole half without its contact shade pass.
- **Gate every copy of a part at its own place,** and prove it by leaving one out: a count alone passes with one in the wrong spot.
- **After a part moves, look at what its fairing now covers.** No gate saw two windows whose feet a wing's fillet had covered; a close-up did.
- **Look at a still before counting on its distance.** A neighbour can hide the whole building from one bearing at one distance.
- **An outline alone does not check a base building.** At KDEN the yard wall, the roof hatches and the open deck all lay inside the outline and were wrong while the outline fitted. Lay the edges of the shaded still over the photo as well.
- **Compare the two GLBs triangle by triangle to show that nothing else moved.** Compare the images' bytes too. Stills before and after, drawn on one builder, then only confirm it.
- **Fill a level ring between two outlines strip by strip, not by triangulation.** On a cut corner the joints' points lie on one slanting line, and rounding makes slivers of them: `flat` left 40 open edges on the KDEN tower. `Solid.strip` between matching lines left none.
- **A box with its foot below ground and its top under 1.4 m opens up.** `extrude` in `common/mesh.py` adds the rows for the ground darkening at 0, 0.15, 0.30 and 1.40 m even over the top. Start a low block at 0, or cut its walls at the rows under its top only.
- **The load of the app can change a model's colour.** It loads under one of two sky colours. Take the readings of one load together, and compare two builds on several loads.
- **Wait a few seconds between the app's start and choosing the airport.** On a busy machine a script that chose it at once left the model unloaded for ten minutes; after a pause of 4 s it loaded every time.

## Small vehicles

Learned on the two pushback tugs, `scripts/ground-vehicles/`, which are seen from 15 m where a building is seen from 100.

- **Build the massing first, and lay it beside photos from the photo's own side.** The first tugs met every size and still read as a pickup and a flat car: the cab stood over the wrong axle. The second massing read as tugs with no detail on it at all.
- **Cut detail out of closed shapes with Blender's own Boolean, solver `MANIFOLD`.** Arches, windows, grooves, louvres and pockets come out closed every time, and a face number (an integer attribute on the faces) goes with each cutter, so a cut takes the cutter's paint. `tug_shapes.py` does this.
- **Paint lines and stripes on a part's own faces,** by splitting the faces along planes (`repaint` and `striped`). A line laid on a wall needs 0.02 m of air or it flickers; a painted one needs none.
- **`np.asarray` of a vertex's place looks into Blender's memory in 5.3.** After `bm.free()` it holds rubbish, with no error: copy with `np.array`.
- **Most faces that lie too close are hidden ones:** the foot of a bolt, the end of a tube in its flange, a floor just over the one below. Join the two parts, or bury the foot 0.02 m deeper. The note "where faces lie too close" in the measures names the places.
- **Shade corners by the size of the faces round them.** A narrow bevel then catches the light and the large faces stay flat, with no more triangles.
- **Two outlines side by side can cross between their given points.** The low tug's deck and arm each met their figures, and the deck still stood 0.04 m over the arm where one rose before the other. Cast rays down on both every 0.01 m; the gate `deck` in `tug_checks.py` does.
- **A turned part needs air in every hinge.** A pin that touches its barrel counts as a contact at every angle: leave 4 mm, which no view shows.
- **About 38 bytes a triangle** with many small parts, against 34 on plain ones. A wheel with five hand holes and eight nuts takes 1,330 triangles, and four of them a third of a tug.

## Bringing in another author's tower cab

A tower cab is the room inside the control tower, a model with `role: cab`. Where another author has built one, it is cut to a budget and fitted into our measured tower. Oakland is the example: its [brief](briefs/koak-cab.md), its [page](koak.md#tower-cab) and its two scripts in `scripts/scenery/koak/`. The app needs no change for a further cab.

### The steps

1. **Write the art brief,** `briefs/{icao}-cab.md`: cab coordinates, what goes and stays, a triangle budget for each group, monitors, pictures, light, stills and gates. Check from the eye whether our tower shows its window posts and header from inside.
2. **Cut on this PC,** since the source may not leave it. It is an untrusted file that stays outside the repo: run `cab_cut.py` with `python -I`, never open it with Blender's importer, and commit neither it nor a picture cut from it. Only the finished sheets in the GLB are committed.

   The gate call takes `--local` with its `--reason`, and `--desktop hidden`. The cut goes to `.tmp/routed/{icao}-cab/`, where `cab-names.txt` is laid by hand: the SHA-256 of each name of a person or maker that must not appear, in small letters, one a line.
3. **Build on a builder.** `cab.py` runs through `scripts/scenery/blender-job.ps1`, reads the cut alone and writes the GLB, the measures and the stills.
4. **Gates.** Each build measures the GLB read back from disk. Prove the gates by breaking what they guard, as under [Proving the gates](koak.md#proving-the-gates).
5. **Give the tower its second glass.** The tower's script calls `set_panes_apart` on its finished GLB, for which the panes are a material named `cab_glass`, and measures with `measure_panes`. It also owns `cameraPosition`, so the eye's height is set there.
6. **Install** the tower, then the cab with `cab.py --no-build --install`, and run `check_scenery.py --strict`. Add the model to `CREDITS.md`. An airport already published offers the cab only with a raised version.
7. **App stills,** by day and by night. Look at every device from half a metre: the name check reads text, not letters made of triangles.
8. **Art review,** then the **owner's look**.

### The shared modules

All lie in `scripts/scenery/common/`. A method's own numbers, such as weld distances and the rays of the shading, are constants there. Places, sizes, bearings, words and room paints are arguments. A device's shape is constants too, but for the office monitors' size, which each cab gives, and so is a paint that only the device has.

| Module | What it does | Used by |
|---|---|---|
| `cab_source.py` | Reads the source GLB, moves it into cab coordinates, finds a chair's seat and back, cuts it, reads a triangle's paint out of its picture, finds what can be seen, drops the outer shell of a sink's bowl, and writes the kept pictures and the radar map's lines | `cab_cut.py` |
| `cab_parts.py` | Holds the cab's frame and the outline of its sides. Places, makes, welds, cuts down and rounds parts, joins loose ones, moves handles against their panels, builds the carpet, the sill's ring, a shelf between two different outlines, the ceiling with its closing strip and the plates round a sink's hole, halves long edges, paints and shades | `cab.py` |
| `cab_screens.py` | Draws the monitors' pictures, the sheets and the tiles, draws a visual range panel's digits, lays the kept photos in their sheet, and builds the monitors | `cab.py` |
| `cab_devices.py` | Builds what any cab has: chairs, screens, keyboards, panels, radio, printer, lamps, microwave, the collars round the chairs' posts, and the feet and blocks they stand on | `cab.py` |
| `cab_gates.py` | The gates, those that look at the runways past our tower's joints among them, the stills, and the install with its manifest check | `cab.py` |
| `cab_glass.py` | The tower's two glass nodes and their measures | `tower.py` |

### What the airport's own two scripts hold

- **`cab_cut.py`:** the source's SHA-256, where its axis and carpet lie, the bearing of +X, the rules for what goes, the boxes of the groups, our tower's sides, where one looks from, the pictures that are kept with what is painted over on them, and the radar map, if one is kept.
- **`cab.py`:** the frame (the eye as X, Y and Z in one value, carpet, our tower's sides), our glass, the room's limits and openings, the budget, the manifest entry and authors, the paints, the devices' among them, the places of the devices, the monitors and the things to be counted, the sizes and sides a device takes, the sill and ceiling, the tables and pictures the shared modules take, everything built anew or mended, the stills' views, and gates that only this cab needs.

Our tower's sides are the bearings of their middles and how much farther from the axis than the first each stands. Each of the two scripts writes them itself, since `cab_source.py` runs without Blender and cannot take the frame of `cab_parts.py`.

A function Oakland keeps for itself moves to `common/` when a second cab needs it unchanged.

### What holds for every cab

- **Credit:** "Tower cab by DN" wherever the author is credited, and `"author": "DN"` on the cab's manifest entry, which the scenery card names. The full name is written nowhere.
- **Taken out, replaced or painted over:** names, makers' marks, stock-picture marks, internal papers, password and log screens, and recognisable people. Screens are redrawn neutrally, and no company is named.
- **The room is drawn, and a few of the author's small photographs are kept** in its sheets, after the checks above.
- **Our measured window posts and header show from inside.** The author's furniture and ceiling stay, and the sill is refitted to our posts.
- **About 145,000 triangles and 8 MB.** Optimise freely; what counts is the controller's view.
- **Each monitor is a mesh and a material of its own,** named `monitor_{bearing}_{kind}`, its texture corners at 0 and 1. Lamps are off.
- **The cab's manifest entry stands on the tower's own position,** with any offset of the room in its GLB. The app sets each model on the ground under its own origin, so on a slope a cab that stands elsewhere sinks in its tower once **Terrain Flattening** is off. Look at it with flattening off too.
- **A row of dots along an edge is a hidden face whose edge ends in a visible one.** A section through the model names the face; take away what nobody can see, and compare the outside stills by pixel.
- **A floor that ends close behind our wall shows through it as dots.** Let its rim rise steeply to the lining.
- **Ask each runway threshold for itself.** A count of points along a runway passes with its threshold behind a screen.
- **The Orbx file in the Monterey package is never opened or used.**
