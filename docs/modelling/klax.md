# KLAX: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/klax.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/klax/tower.py`: 17,100 triangles, 1.3 MB, 11 materials, 5 images. The sheet's strip `white` (136 pixels high) holds one plain colour and has room for a drawing.

### Measuring the real tower

- **Two numbers for one edge: work out which one the photo has before building.** The first brief gave the gable's foot as 65.9 m at the corners and 64.9 m in the middle. With the camera of the February 2007 photo, the change of tone right across the gable lies at 65.9 m, so the soffit is one level curve from face to face.
- **How deep a slot is can be read from below.** In the October 2008 photo the slot's front edge and the top of the glass at its back lie 34 pixels apart (of 2592). At 65.7 m that is 1.75 m of ceiling: the slot runs back to the shaft, not 0.6 m.
- **Ask the raw lidar about a place where two roofs meet.** A grid of medians over the crossing showed the east-west vault standing 0.75 m above the other one at the north and south edges, which neither the dossier's table nor the first brief had. The dark lens in the 2008 photo and the dark strip in the 2026 aerial are that step.
- **A flat drawing on a wall can be read square on from a slanting photo.** With the solved camera, every point of the oval's plane was looked up in the July 2019 photo. The result is a front view from which the wires were traced in metres. The wires seem to stand proud of the wall: the photo's mesh sits about 0.4 m left and 0.65 m high of the plate and was moved back.
- **Lay the outline still over its photo as a red line,** cut out of the silhouette still. It showed at one look that body, vault, struts and cab were right within a few pixels, and that the upper balconies were 0.65 m too deep.
- The October 2008 camera puts the cab about 0.4 m too far west against its photo while the body's edges fit. The other two solved cameras agree with the model, so the cab stayed on the axis.

### Building it

- **A leaning body with a curved foot is one relief, bent afterwards.** `relief` in `common/mesh.py` draws an upright block with straight rows, and `bend` moves each point: the gables lean, the foot takes the soffit's curve and the head the roof's. Recesses, windows and louvres need no special case, and no edge stays open. The two blocks of the base use the same trick to reach up to their round roofs.
- **Points come back from Blender's triangulation as 32-bit numbers.** A height looked up by a rounded coordinate was never found until the coordinate was turned into an ordinary number first; every cap came out as a separate flat sheet.
- **A cap hidden under a thin roof sags on purpose.** Only its rim follows the roof, 8 cm down; its inside points lie metres lower, so no triangle can come out through the roof.
- **A roof cut at a coincidence.** A step whose place fell 3 mm from a regular one made two sliver faces with no area. The number of steps along the vault is chosen to avoid it.
- **Look over the ribs at 1 km twice, 1 m apart.** Sixteen ribs to a 512 pixel tile do not crawl.

### In the app

- **A hidden level face near an outer wall comes through it as a row of dashes.** The dark ceiling, 5 cm behind the fascia, showed from 300 m and from 1 km. Seen nearly edge-on, such a face seems to get a depth wrong by a metre or more at its rim (the cause is worked out, not proved; moving it back 10 cm did not help). A rim 0.35 m back, from which both faces of the slab rise steeply before they go level, left a few specks at 250 m and 1 km; 0.60 m leaves two or three at 250 and 300 m, and none seen at 1 km. The lower balcony's floor did the same 0.12 m behind its fascia, and is clean at 0.45 m.
- **A curve's smooth normals must not be taken past its ends.** The bay's curve is constant outside its table, so the slope there came out level, and head and foot of the glass mirrored a low sun as white bands of L* 96 to 98. With the slope held to the range 57 to 64 m the same glass stays under L* 57.
- **A light line one pixel wide on the vault's edge, straight below the cab's corner,** shows at 300 m in low sun, 4 to 5 L* lighter than the edge. Raising the hidden foot of the cab's band by 0.6 to 0.9 m shortened it from 9 pixels to 7 and did not remove it, so the band seems to be part of the cause, not proved.
- **A round lip on a roof's edge belongs to the roof's own shape.** As a tube laid into the slab, its hidden back came through the roof in the same way. Drawn as a bead between roof and end face, it does not.
- **Two roofs that run into each other need an edge between them.** Where hood and vault met at the same height, their facets took turns and the line was wavy from the controller's eye. The hood now stands 4 cm proud.
- **A dark satin wall reflects more light than its paint.** The body's `#6A6D6E` at roughness 0.50 measured L* 39 on the sunlit south face, where the sum in the look guide gives 26. `#656666` at 0.75 gives 32 in full sun, 25 in low sun and 6 in shade.
- **The ground the app draws is where the brief worked it out:** 34.17 m above sea level at the tower with terrain flattening on, against 34.15 m. At `height` 74.0 the eye stands 77.93 m up in the model, and 79.13 m with flattening off. Both lie between sill and window heads.
- **Render a still at the app's own time.** `scene.render()` without a time draws the sun of this minute; `scene.render(viewer.clock.currentTime)` draws the hour that is set.
- **Glass changes colour from one load of the app to the next,** between green and blue, because the sky it reflects is made when the app starts. Compare two builds on more than one load.

### Still open

- Whether the red lamps flash, and what whips and dishes stand there today.
- The ground storey, and the walls under the saddle roof: no photo shows them.
- The light line on the vault's edge, and the last specks on the cab's fascia (see "In the app").
- Unlit bay glass and skylights are dark teal at night (L* 8 to 10, C* 9 to 10) since the glass took the stronger blue-green its daylight needs.

## Theme Building

Built by `scripts/scenery/klax/theme_building.py`: 33,500 triangles, 1.5 MB, 9 materials, 5 images. The violet light is material `uplit`, picked from two gradients on the glow image.

### Measuring the real building

- **The arch is a kite, not a flat-topped box.** Ask the lidar how height changes *across* a thin part before giving it a section: on all four legs the top falls 0.43 m within 0.88 m of the middle line near the crown, and 1.1 to 1.2 m from r 32 out. The photos of 2007 and 2019 and the 2026 aerial show the same two tones split by a ridge. The first brief had read the upper face alone as the whole depth: 0.5 m, where the photo of 23 February 2007 gives 1.2 m.
- **Lidar makes a thin part look wider than it is.** It gave 1.9 m near the crown, where the photo and the aerial both show about 1.3 m. The beam's own spread is the likely cause (not proved).
- **Test a solved camera on the part you will judge with it.** The dossier's camera for the July 2019 photo fits disc, glass and core, yet shows the arches 10 to 14 pixels (0.6 to 0.85 m) too high. Solved again on the arch's lidar line it fits that within 2 pixels: eye -32.45, 140.04, 6.7, yaw -77.03, pitch 4.49, roll -1.46, focal length unchanged. The core's top then lies about 9 pixels off, so the two do not fully agree.
- **The nose of the eye bulges.** In the 2007 photo the far outline of the opening lies 0.7 m further in than the near edge, more than perspective explains, so its middle stands out from its edges.

### Building it

- **Find the edges that run on into one another, and hang the sheets between them.** The eye's edge runs from the crown under the arch, round the nose and on as the upper edge of the disc's lip. With that, the leg's side and the lip are one sheet, and arches, webs and disc become three sheets and a ridge, with no blend to model.
- **Draw the smallest part that repeats, and mirror it.** An eighth is drawn, mirrored and turned. Points on the lines of symmetry are set exactly on them first, or the seams stay open.
- **Take smooth normals from the finished faces, group by group.** A sheet's end then has the sheet's own slope, and the white band of the tower's bays cannot come up. A narrow rounded edge takes its normals from the two sheets beside it.
- **Turn faces the right way by walking from one to its neighbour,** not by guessing where outside is: a guess failed on the nose.
- **A rounded edge between two faces that meet at a sharp angle needs the same reach on both.** With an uneven reach the narrow face leaned past one of them, and its normals pointed through it.
- **Fade a drawn step in the normal map itself, not in its height.** A step whose height died away left a visible tilted patch on the disc's top.
- **A post under a beam ends in a point inside it,** and wall and beam are one shape, so no level face lies hidden behind the beam's side.

### In the app

- **OSM draws the round base.** way/476168322 has no building tag, and yet a white wall with windows, about 3 m high, stood in the entrance and in the west opening. Seen from straight above with the model off, the dome of way/37891817 covers it: look from the ground, with the model on. Both ids are replaced.
- **Ground:** 34.09 m above sea level with terrain flattening on and 33.14 m with it off, taking the tower's 34.17 m as the reference. The skirt covers both.
- **Now and then a load leaves every model on the unflattened ground:** 0.94 m under the levelled globe, in one load of nine or so. Stills from two loads then do not match. Compare the model's height with the globe's at the end of a run, and load again when they differ.
- **The tower's own roof hides more than half of it from the east window,** at the height the brief gives. The undersides cannot be seen from there at all, so nothing of the violet light shows from the tower.
- **Bearing 320 at 120 m stands against an OSM garage.** The night still from the ground was taken from 80 m, 80 degrees wide.
- **A glow gradient needs a wide margin on the sheet.** Two strips of 40 pixels, 16 apart, bled into each other and into the black beside them wherever the app drew a shrunk copy of the sheet: the middle of the bowl measured L* 29 in front and 32 at its sides, though both are drawn alike. In panels 232 pixels high, with the gradient over 512 pixels in place of 2048, it is L* 33 all round. Blender's stills never showed it.
- **A light that stops at a rounded edge makes a ring there.** At one strength over the whole rim, the bowl's rim measured L* 41 against 33 beside it. With the glow falling to 0.40 over the last 0.7 m it is L* 25, and the edge reads as round.
- **The drawn holes hold:** separate dots at 125 m, one even tone at 1 km at 60 degrees, and still dots at 15 degrees. Nothing crawled when the camera moved 1 m.
- **A sloping white face passes the wall limit.** The arches' upper faces lean to the sky and measure L* 76 to 78 at noon, beside upright OSM walls at 68 to 70. Upright white walls of the same model measure 72.
- **Shade is darker than in photos:** the disc's underside comes out at L* 11 to 12 at noon, and about 44 in the photo of November 2025. That is the app's light, as on the tower.

### Still open

- Whether the 2026 demolition shows outside, whether the new uplights are lit, and whether the lamps flash.
- The entrance recess, the doors in the core and the south end of the loading bay: only words and one photo from the side.
