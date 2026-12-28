# KSFO: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksfo.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/ksfo/tower.py`: 22,100 triangles, 1.5 MB, 10 materials, 6 images, which is the guide's limit. It carries two blocks: the plain base building round the shaft, and the piece of Terminal 2 that the model removes, which has the curtain wall of its OSM neighbours.

### Measuring the real tower

- **Check a brief's numbers against each other before building.** The first notch table put the glass ribbon up to 0.5 m in front of the shell's edge between 20 and 43 m, though the text said it was set back. Nobody sees that until the two are worked out at the same height.
- **Solve the camera of a photo instead of scaling the photo by eye.** The lidar gave two circles that every photo shows, the crown rim and the cab roof rim. Fitting them to their pixels gives the camera's place, direction and lens to a few centimetres. After that any pixel can be followed back to the shell. It corrected the flare by up to 0.8 m in diameter, the slots by 1 m in height and the panel count from 88 to 60.
- **Read the raw lidar, not only its roofs.** Two ring joints stick out of the skin just enough to be caught, so the file holds two complete outlines of the shaft with its notch, at 29.5 and 44.5 m. They also fixed the height of a ring at 2.49 m.
- **A tilted roof does not mean tilted windows.** The first fascia hung parallel to the roof rim and looked too deep beside the August 2025 photo. Three solved photos show its lower edge level.
- **Blend the still over its photo** at half strength. Side by side, a slot 1 m too high passed; blended, it showed at once.
- **Go by a photo that looks straight at a place before guessing what is there.** The first build had a tenth slot at bearing 234 and twelve whips spaced evenly round the rim. One dusk photo from the south-west shows plain skin there, and the masts in their real, uneven places.
- **A solved camera also tells how good a table is.** Seen from the dusk photo's own camera, seven of the eight masts stand within 0.45 m of the real ones and their tops within 0.1 m. The one at bearing 90 cannot be picked out: panel aerials stand where it should show.
- A cropped or straightened photo has its lens centre outside the middle of the picture. The June 2025 photo fitted to 5 pixels with the centre fixed and to 2.4 with it free.

### Building it

- **Name points on the skin by panel and ring, not by angle and height.** The mesh then runs along the leaning joints, a slot is simply a column of cells left out, and one texture tile is one panel everywhere.
- **Let the joints lean with real height.** Where the top two rings tilt, a lean taken from the ring's number put a visible kink in every joint.
- **Two surfaces that meet need the same points on their shared edge.** The skin is cut along the notch where joints cross it; the cheek is built from those same crossings. The report of open edges in `tower_measures.json` found every miss.
- **A level deck inside a leaning wall comes out through the wall** where the wall is tallest. The cab roof deck showed as a black crescent on the fascia until the inner wall leaned in too.

- **No ledge at the sill, not even one that slopes away.** A ledge 4 cm wide showed as a thin arc right round the view, though every ray cast from the eye had missed it. Lifting the glass 2 cm, so that the ledge sloped outward, passed the check for one eye height and still drew the line in the app. Drum and glass now share their 24 points. The script tests every face between 61.0 and 64.7 m from three eye heights and counts the 24 shared edges.
- **The strip to the ribbon ends inside the drum, and that end faces the controller.** It shows from about 20 degrees below the horizon on the landside. The check counts the crown's rim and this strip apart, as outside deck.
- **A block round the shaft hides the shaft from the measuring rays.** Rays towards the shell under 14.8 m start inside the base building, whose walls are not seen from there.
- **Undersides count too.** Shaft and base building both ended at -3.0 m, one inside the other, so their undersides lay in one plane. The block goes 3 cm deeper.

- **Test a flat piece against a round one at its corners, not on the middle line.** The strip from the ribbon reached the cab drum in the middle and stopped a metre short at both sides. Its end now follows the drum, and the script looks for the gap at five places.
- **The inside of a round parapet needs its own normals,** pointing at the axis. With flat faces both parapets showed facets from the controller's eye, 10 m away.
- **A small part in a trim-sheet material needs its texture spot set.** A box made without one takes the middle of the sheet, which here is the cheek's ribs. The masts are pinned to the dark strip, and the script reads the colours back out of the GLB.

- **Run a flat curtain wall's grid only as far as its glass.** On the Terminal 2 block the skirt and the fascia are fans from one long edge to the ends of the bays, and only the corner piers carry the walls' other heights. The block takes 1,706 triangles; with every bay line running from skirt to parapet, the walls alone would take about 2,400.
- **An OSM pane lightens with distance and a model's does not,** so choose a model's glass beside OSM blocks at the distance it is judged from: 1.5 km for the Terminal 2 block.
- **A taller texture sheet leaves the old strips alone only if their relief is worked out on the old part.** `normal_map` wraps, so the lower half of the trim sheet is still computed as its own tile. Comparing the two GLBs, pixel by pixel and triangle by triangle, showed that nothing outside the block had changed but the materials that were meant to.
- **A pane and its gutter fill 128 pixels of the sheet, a power of two,** so that as the renderer halves the sheet each pane should keep whole pixels of its own (a guess: not measured in the app).
- **Blender does show the white glare of a low sun on a level surface.** With the sun of the app's morning still (bearing 104.7, 18.2 degrees up) and 0.7 stops less exposure, the rim's bright patch measured L* 100 at roughness 0.35 and reflection 3, and 57.5 at 0.85 and 1; in the app the first was 98.9. View `20_cab_runways` checks this before the app does.
- **A ray aimed straight at the cab's axis runs along the edge between two facets and can find nothing.** Aim it a little to one side.
- **The ground the app draws under the tower barely moves with terrain flattening:** 2.95 m above sea level with it on, 2.98 m with it off. At `height` 62 alone the eye stands 63.02 m up in the model with flattening on and 62.98 m with it off, both between sill and window heads. The manifest's `heightAboveGround` of 63.0 holds the eye at 63.0 m with flattening on or off.

### Blender 5.3 and glTF

- Specular IOR Level 1.0 on the Principled shader leaves the exporter as `KHR_materials_specular` with a colour factor of 2, which is the look guide's clear glass. The GLB read back from disk confirms it.
- **Blender's tangents need mending.** The exporter writes them for every material, and on a face with one texture spot for all its corners it writes a zero: 291 vertices here, 2,372 on the terminal. `export` in `common/glb.py` gives those any direction along the surface and drops the tangents that no normal map uses.
- The Khronos PBR Neutral view transform turned the slots and the ceiling almost black, darker than their base colour. The stills use Standard.

### Still open

- Whether the red lamps flash, and where the second one sits. The one at bearing 218 is seen lit. Their material is `obstruction_light`.
- The night colours of the cab glass and the slot windows, in the app: Blender's stills lack its tone curve, so there they look brighter than they will be.

## International Terminal

Built by `scripts/scenery/ksfo/international_terminal.py`: all four stages of its brief, 44,600 triangles, 3.1 MB, 12 materials, 4 images. The strip `white` of the sheet is spare: 260 pixels high, for whatever needs a place next.

### Measuring the real building

- **Compare the still with its photo by numbers, not only by a blend.** With the photo's camera solved, a small patch round each edge can be slid over the photo until it fits best. The roof line came out within 0.45 m everywhere, the bands within 0.5 m, the core slots within 0.9 m. A best fit at the end of the search range, or a match under about 0.6, is no measurement: the white north corner against a white wall gave 1.95 m that way, while the window strip on the same wall fitted to 0 m in height and 1.1 m along.
- **Lay the plan still over the lidar plot at the same scale.** It checks every box at once.
- **Work out which way a photo looks before giving it a camera.** `n3.jpg` has the hall's glass on its right, so it looks east from the west end of the north slot; `g0.jpg` looks west from the other end. A still set beside the wrong one shows none of the same parts.
- **Truss bays start at the columns, not at the glass grid.** The published spans (24.4, 30.5, 42.7 and 54.9 m) divide into bays of 6.1 m from each column and hinge, while the hall's 6.1 m glass grid misses the columns by half a bay.
- **The lettering is narrower and wider spaced than Blender's font.** At 1.16 times the font's spacing and 0.89 of its width, with a small `offset` for weight, it matches `w2c.jpg`. At the font's own spacing R and A touched, which the check for close faces found.
- **The lift heads are not white.** The lidar gives their size and no colour; the September 2025 photo shows nothing pale there, so they have grey walls and grey tops.

### Building it

- **A wall with bands is a grid of cells, each with its own depth.** `relief` in `common/mesh.py` takes the wall's path and the band heights, and closes the steps between cells. Offices, cores and terrace all come from it, with no open edge between a band and the next.
- **A deep recess round a sharp corner needs a long first piece.** The 2 m set-back behind the terrace's curve crossed itself at both ends until the corner pieces were 3 m long.
- **Blocks that touch exactly are welded by the check** and reported as badly joined edges. They stand 2 mm apart (`SEAM`). A slab thinner than about 0.3 m needs 20 mm, or its end faces count as lying in the wall below.
- **Pick panes, not tiles.** The sheet holds five terrace bays and ten office panes, some lit and some not, and each pane of the mesh chooses one. The runs of lit windows then never repeat, with no extra texture.
- **White walls have a tile of their own that wraps both ways.** On the shared sheet they had to be cut into rows two panels high, and in the app every cut was a line 7 to 14 L* dark, because the shrunk strip mixes with its neighbours at its edges. On the tile a joint is at most 1.3 L* under its panel at 250 m, worked out from the image in the GLB. The light shield moved to `grey_panel`, whose sheet holds its strip.
- **A step in a relief can be the floor.** The open recess gets its floor by leaving the lowest 0.3 m of the wall unsunk: `relief` then closes the step above it, with no seam at the back wall.
- **Find level tops by their normals, not by a list of parts.** `matt_top` gives every level white face the matt roof white. It also caught what the list of roofs did not name: the 2 m ledge under the terrace deck's edge (440 m²), a white line in the app's evening still, and the sills of the window bands.
- **A check that picks faces by material breaks when a top changes material.** The roof's east edge was found as "white roof above 33 m", and the plant boxes' new tops would have passed for it. It now looks no further east than v 11.
- **Blender cannot show the evening sun on the open recess's floor.** Its shadows are sound, so the floor lies in shade there; the app lets the sun through the building. A Blender still compares the floor's own colour before and after, nothing more.
- **A tint goes into the vertex colour.** A shade in `common/mesh.py` is one number or three (linear red, green, blue), so the terrace's cream strip needs no material and no strip of the sheet.
- **glTF counts v from the top of the image.** The first check of the strip's colour read another strip and failed; the model was right.
- **Judge the east side with a morning sun** (bearing 105). At noon the whole side the tower sees is in shade. The west front needs an evening one (bearing 245).
- **A small slope in the texture does not cure the speckles.** Without tangents in the file, CesiumJS 1.146 works them out in the shader from how v changes across the face (`MaterialStageFS.glsl`). The first cure gave every plain spot of the sheet a slope of 4 pixels, and the grey walls still came out speckled in the app. Tangents in the file are the cure: see [the guide](README.md#traps).
- **Order the sheet's strips by colour and light.** From the cab the renderer shrinks the sheet until neighbouring strips mix, and more so on the roof, seen at 3 degrees. Dark strips lie beside dark, the plain white one beside the white wall, and roof strips are drawn at 68 pixels a metre instead of 137. The gutters are filled with the colour of the strips beside them, half to each, up to the sheet's top row.
- **Cut a glass wall where the roof crosses a row of panes.** With a cut at each crossing no piece spans two rows, so every piece keeps its own part of the strip and all edges meet.
- **A pair of tubes from one point lie in one plane near it.** The centre truss's feet stand 0.1 m either side of the chord's middle, inside the chord.
- **A GLB built on a Mac differs from the same build on Windows.** The installed tower came out byte-identical when rebuilt on the Windows PC and different on the Mac builder, so compare hashes on one system.

### Still open

- The terrace's cream strip against the deck, in the app. Its base colour is 22 L* lighter, but in Blender's morning still from the cab its top is 16 L* lighter (15 before the roof white went matt) and its edge 24 to 26; the brief asks for 18.
- Whether the walls are free of speckles in the app, now that the file holds tangents.

## Superbay hangar

Built by `scripts/scenery/ksfo/superbay_hangar.py`: 7,924 triangles, 0.94 MB, 11 materials, 4 images. All five stages of its [brief](briefs/ksfo-superbay-hangar.md) are done, and it is installed. `--prove` builds known faults and shows that the gate named beside each one fails.

### Measuring the real hangar

- **An edge taken for the wrong corner bends a solved camera without a bad misfit.** The films of 3 February and 26 September 2026 were solved with the south end of the fascia on the point where the wall ends. The misfit was 1.6 and 2.5 pixels, yet everything toward that corner came out up to 1.7 m too far south.

  The lidar has the wall ending at v -82.95. Laid over the film, the model's wall stopped 13 pixels short of the real one, and that showed the fault.
- **Solve a camera on lidar corners only, then read the rest.** On the corners of wall, panel, horns and lean-to the two films agree about the vent within 0.1 m. The brief and the script now use these cameras, given as u, v, h, turn, pitch, roll and focal length:

| Film | Camera | Turn, pitch, roll | Focal length | Misfit |
|---|---|---|---|---|
| 3 February 2026 | -432.06, -48.41, 3.91 | 21.851, -4.318, -1.283 | 1333.8 | 2.1 pixels |
| 26 September 2026 | -621.02, 175.26, 57.12 | 7.977, -9.745, -15.179 | 1337.4 | 2.6 pixels |

- **The frame matters as much as the time.** One frame taken with `-ss 108.8` lay 13 pixels beside the one the camera was solved for. The solved frames are number 85 of `-ss 92 -vf fps=5` (February), number 78 of `-ss 96 -vf fps=6` (September) and the one at `-ss 244` (May).
- **The vent and the lean-to's doors had to move.** The vent stands at v -79.8, the doors 1.0 to 1.7 m nearer the middle than first read. The doors come from the photo of 6 December 2025, where a metre is 26 pixels and both ends of the lean-to show.
- **How far the model lies from the lidar.** Half the returns lie within:

| Part | Metres | Part | Metres |
|---|---|---|---|
| Folds | 0.06 | South-west wall, panel, base | 0.05, 0.04, 0.08 |
| Spine | 0.02 | North-east wall | 0.06 |
| End slopes, south-west and north-east | 0.07, 0.06 | South-east leaves, outer and inner | 0.08, 0.09 |
| Planes under the spine's end | 0.09 | Lean-to's roof | 0.04 |

- **A median hides what stands on only part of a strip: count the returns by height.** The lidar's top returns round the wells lie at 35.05, so the brief had a curb 0.25 m thick that high. On that strip only one return in twenty lies there and most lie at 34.3 to 34.7: a low curb with a thin guard rail.

  The curb built solid stood up as a white block in the dip of the roof line, and the film of February 2026 shows none there. Only the overlay made that plain.
- **The fourth pair of wells is short,** u 54.2 to 59.35, not from 51.4 on. The lidar has level roof as far as u 54.0, and NAIP and the aerial of September 2026 show the same short pair.
- **The aerial with the cross-bar is 40.0 m high and its bar lies at 39.6.** The returns there end at 39.8. Those at 41.3 belong to its neighbour at v -3.7 to -4.2.
- **The curbs do not explain the spine's edge at v 5.4.** They stand inside \|v\| 4.0. The lidar shows a rounded knee: 34.24 m at 4.0, 34.38 at 4.8 and on the straight rise from about 5.2. The film shows where the bend ends, the model has its middle.

### Building it

- **A slope that twists needs its own normals.** Each fold is straight across and turns by 46 degrees between the spine and the doors. With flat faces that showed as a pattern of triangles in every still from above. The normals now follow the tables' slope along v, and the folds shade evenly.
- **The way a twisted piece is cut in two matters.** Cut along the shorter diagonal the folds lay 0.10 m from the lidar, half the returns; cut from the ridge near the spine to the valley further out, with columns 5 m apart, 0.06 m.
- **`Solid.strip` does not fill a scalloped edge from a long straight one.** Its triangles cross where the edge dips. The fascia over the doors has a point on its foot under each ridge and valley, and the head of the panel's cheek is a fan from one point.
- **The gable gutter is level as far as v 15.9, not 14.** Then the side planes under the spine meet trapezoid and end slope in one point, with no slivers; the difference is 0.03 m.
- **An underside that climbs inward is never level.** The fascias' undersides rise by 0.10 m in 0.38, and the panel's foot by 0.06 m.
- **Let each long edge have its own points.** `columns` gives every line from the spine to the doors its own cuts, and `slope` joins two lines whose points differ. The nineteen bands of the patched slope and the dark patches beside it needed no point anywhere else, and no edge opened.
- **Lay the images last, in one pass.** `spread` gives every face its place in the images from its material, position and direction, so the shapes are built without a thought for textures.
- **A lit wall and a repeated relief can share one set of texture places.** The glow image has its own scale and shift, a Mapping node in Blender and `KHR_texture_transform` in the file. Blender's exporter marks that extension as required; the script takes the mark off, because the shared check allows none.
- **A vertex colour over 1 is cut to 1 in the file.** The base under the panel was meant to be lighter than the tan by a tint of 1.14 to 1.20 and came out as plain tan; the gate looked at the material only. Tone a lighter paint down, never a darker one up. The build now stops at any tone over 1.
- **Take a tone from two readings in the same photo,** the part and the wall beside it. The pale sheets were the photo's colour over the file's wall, and came out 5 L\* too dark. As a tint they are now 1.9 under it. Taking red alone out of a warm paint turns it green, not grey, and C\* goes up again: take a little green out as well.
- **A recess open at the front needs a floor of its own.** The base stands 1.04 to 1.10 m behind the wall, and the satellite picture's white roof edge lay in that gap: a line of L\* 72 along the foot of the shaded north-east panel. Under the dark floor it reads 24.
- **A glow does not pass through the vertex colour.** Wherever a tone darkens a lit paint (the grey bands on the doors, the line between the leaves, the strip under the fascia), the glow image has to be darkened too, or the mark is gone at night.
- **A dark, soft glow needs noise of half a step.** Without it the 256 steps of the file showed as bands of alternating tint along the wall. It costs 0.36 MB.
- **The foot of a pole that stands on a curb goes down below the roof.** Ended inside the curb it is a level face hidden 0.08 m behind the curb's side.
- **One floor plane before both rows of leaves.** Two slopes that met at the step left a wedge and a speck of leaf; one plane that the inner leaves simply stand further out on has neither.

### Seen in the app

- **The app applies `KHR_texture_transform`.** The glow image lies on the wall as three soft lights, with its own scale and shift over the ribs' texture places.
- **The night look can be worked out before a build.** Light reaching the tone curve is the glow plus the paint times the night sky, 0.066 with night darkening on and about 0.15 with it off. Put through the look guide's formula, that gave the app's L\* within 0.6. The whole light table was set on paper and needed one correction of 0.5 L\*.
- **A lit dark paint turns brown.** The tone curve takes the lowest channel off all three. With light in the tan's own tint the panel stood at C\* 12 to 13, 9 to 11 L\* under the wall. With the cream's tint it no longer does.
- **The panel is lit as strongly as the wall, or more.** The night film has it as light as the wall at its edges and lighter in the middle, and the first tables left it 8 to 10 L\* too dark with night darkening off, the app's default. Judge that setting first. With it on, the light in the middle is held back by the outer bars: at 0.125 the panel came within 4.5 L\* of them from the cab, at 0.120 it stays 5.4 under.
- **The wall at night, L\* from 160 m,** at \|v\| 80, 54 and 26 and on the panel at \|v\| 14 and at v 0. The outer lights give 2 times the light of the ends at h 15:

| Night darkening | Ends | Under the outer bars, h 19 and 15 | Between | Beside the panel | Panel's edge, h 19 and 9 | Panel's middle, h 19 and 9 |
|---|---|---|---|---|---|---|
| On | 28 | 43, 39 | 28 | 27, 26 | 29, 27 | 37, 29 |
| Off | 39 | 50, 47 | 39 | 38 | 35, 33 | 41, 34 |

- **The paints from the cab, L\* and C\*.** Sun is 14:00 in late September at 41 degrees, low sun is 5 degrees in December, shade is 9:00:

| Paint | Sun | Low sun | Shade | Night, darkening on |
|---|---|---|---|---|
| `gable_cream` | 63, 7 | 68, 7 | 38, 4 | see above |
| `panel_tan`, plain and dirty | 43 and 40, 10 | 47 and 44, 11 | 22 and 20, 8 | see above |
| `fascia_buff` | 50, 4 | 55, 4 | 28, 2 | 8 |
| `roof_cream` | 69, 4 | 62, 4 | lit | 14 |
| `roof_dark` | 50 to 51, 3 | 45 to 46, 3 | lit | 5.9 |
| `spine_white` | 67 to 69, 4 to 5 | 61 to 66, 4 | 46, 2 | 14 |

- **The doors** measure L\* 73 in sun and 37 in shade, C\* 1 and 4.
- **A white roof has to be judged on a June noon.** `#DEDACD` reached L\* 80.1 there while it measured 69 from the cab in September. `#D8D4C7` reaches 79.4 on the slope that faces the sun squarely.
- **Move the app's date in every frame, not once.** The app set the date back in some views. A listener on `preRender` that puts `viewer.clock.currentTime.dayNumber` back holds it. The first view of a run also came out with a black sky, so a spare view goes first. In a short run the second came out black too, so the views that count stand further down the plan.
- **A nearly level step under an eave catches the sun.** The step at the wall's top drew a pale line one pixel high, since the app throws no shadow of a building on itself. At tone 0.25 it is gone from the air and from the cab.
- **A low upright wedge between two slopes drew a line of dots.** It is a quarter of a metre high at the last ridge and runs out to nothing. With the slopes' normals in place of its own it no longer shows.
- **Ribs need a sun along the wall to be judged.** At a strength of 0.25 they swung by 3 L\* at 14:00 and by 18 with the sun 12 degrees off the wall, seen from 300 m at a 15 degree field of view. At 0.08 they swing by 0.8 and 5.6. From the cab they are flat.
- **The ground meets the model.** With terrain flattening on the origin reads 2.50 m and every corner lies within 0.04 m of it. With it off the model stands 0.43 m higher and its feet 0.1 to 0.5 m over the ground outside; the skirt covers that, so the height stays 0.
- **The satellite picture shows a white line on the ground** along the north-west doors and the foot of the south-west wall and lean-to, likely the edge of the real roof. No plate covers it, as the brief asks. The real shadow on the south-east and north-east sides stays too.
- **In shade the wall is 14 L\* lighter than the shed before it,** 38 against 23, though it lies within its own target: accepted, a pale wall. The sunlit wall is 5 over the shed. The shed is the only plain map wall near that faces the same way.
- **From 3 km on bearing 208 the terminals hide the hangar** for a viewer on the ground. The still is taken from 90 m up.

### Still open

- **The gates' rays meet the lamps:** the one on the lean-to starts under them, at 20 m.
- **The joints between the leaves look black, not grey.** In the film of 22 May 2026 there is a black line about 1.5 m wide at u 34, seen from the side on which the step is hidden, and none at u -34. The aerial of 19 September 2026 has black lines at u 34, -34 and, wider, at 0. Likely leaves that stand a little open; the model has them closed and the step grey, and so it stays.
