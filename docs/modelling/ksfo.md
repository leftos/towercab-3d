# KSFO: what the models taught

Standing in `scenery/KSFO/`: the control tower, the International Terminal, the superbay hangar and Terminal 1 with Boarding Areas B and C.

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

## Terminal 1

Built by `scripts/scenery/ksfo/terminal_1.py` from its [brief](briefs/ksfo-terminal-1.md): 12 materials, 6 images. All four runs and the first round of the art review are done.

Triangles by part, of 27,866 in all; the GLB has 1.65 MB:

| Part | Triangles | | Part | Triangles |
|---|---|---|---|---|
| Walls, roofs, glass, plant, solar fields | 14,202 | | The name | 1,340 |
| Columns | 2,920 | | Canopy | 580 |
| Walkways | 2,196 | | Kerb slab | 484 |
| Grids over the wells | 2,424 | | Its columns | 440 |
| Canopy arms | 1,600 | | Portals | 112 |
| Floors | 1,556 | | Floor beside the tower | 12 |

`--break` builds known faults and shows that their gates fail. Several names go in one run, with commas; `front` needs a run of its own.

### Measuring the real building

- **A photo from the air leans with height.** The solar fields read from NAIP and placed by the roof's edge lay 1 to 2 m off on the main roof and the pier, 4.6 m on the box. The scan settles it: a field stands 0.12 m over the roof beside it, and sliding each outline until that step is largest finds its place.
- **Lay the GLB's own edges over the photos, not the brief's outlines.** That showed four solar fields missing beside and under the box, and sawteeth whose glass stood 0.3 to 0.5 m too far back.
- **The plant house is long along v.** "8.8 by 16.2, turn 90" could be read both ways; the scan's returns run from v 137.6 to 151.6.
- **Lay the photo flat on the wall.** With a solved camera every point of a wall can be fetched from the photo, which gives a front view with a scale in metres. On it the wide posts in the glass stood out, and in two frames and both storeys they lie on one grid of 13.72 m.
- **Count the scan's returns by height, in steps of 0.2 m, over the glass alone.** Panel begins at 10.15 m over the lower glass and at 15.0 under the box, not at 10.35 and 15.2, and Boarding Area C's wall begins at 3.4, not 3.75. Photos agree within 0.3 m.
- **Check every wall called closed against the scan's returns, also those marked plain:** one of them was glass. The wall at the kerb front's south end, v -23, has 0 to 2 returns in each cell of 2.5 m, as at every pane; the closed wall beside it has 8 to 13.
- **Judge a grid from the side as well as from above:** its share of solid comes from the scan, its darkness from the depth of its bars. Over the wells, bars 0.8 m wide read as a white grid at half the roof's light; 0.35 m wide and a metre deep they come to 0.26 to 0.30 from the air and 0.32 to 0.36 from the cab.
- **Read edges in photo and still alike:** same camera, the still shrunk to the photo's pixels, the edge where the light is halfway between both sides. At 3 to 5 pixels a metre the panel over the lower glass is 2.6 to 2.8 m high in the photos and 2.5 in the model, the one over the upper glass 3.0 to 3.3 and 2.8.
- **The model's corners fall on the brief's check points** within 1.6 pixels, worked out through the solved cameras of stills 2, 3, 5, 7 and 8. What is left against the photos is the cameras' own miss:

| Still | Near end, pixels | Far end, pixels | Largest, in metres |
|---|---|---|---|
| 2, 3, 4 | 1.6; 3.8; 1.8 | 2.9; 1.6; 4.7 | 1 to 1.5 |
| 5, 7, 8 | 0.1; 6.6; 8.2 | 2.6; 3.2; 3.6 | 4 in still 7, 2 in still 8 |
| 6 | 16 | 17 | 0.2 |

- **NAIP leans by height.** The garden at 5.3 m lies 1.9 m too far along u where the roofs at 17 m lie 1 m short. Fit each level on its own edges.

- **Newer than the scan means placed by photos.** The solar fields along the front's northern half are missing in the scan of 2023, and NAIP of May 2024 has only their first rows. Both aerials of 2026 show whole fields. Rows and fields share their outlines, so the sharper photo gave the edges and the newer ones what fills them.
- **Unroll a round building before reading it.** Laid out by angle and radius, all three photos show the fields as straight bands, and lanes and ends can be read off a scale. The front, unrolled from its solved photo, gave the name, the door and the shop glass in metres.
- **A solved photo also corrects the brief it was solved for.** The door read by eye at angle 12 stands at 16.6, 12 m farther north, and is 7.9 m wide, not 5.2.
- **Plot the scan's heights as a picture before reading walkways as lines.** It showed bends, the wide halls by the wall and where a bridge's round head sits: from there on two scans show the tunnel in two places, so it moves.

### Building it

- **One plan for all roofs.** `Plan` cuts every roof into triangles once and sets a wall wherever two neighbours differ in height. Slabs and plant belong to it too: as boxes standing in the roof, they left a level deck hidden behind their sides, and the dash gate found over two thousand places.
- **Give all edges of a roof the same four heights.** The strips behind an upright, a leaning and a long edge then meet in straight mitres. Two sides in one line need square ends instead.
- **A step between two rim heights at a corner hides a level face.** Let the rim climb evenly along one side (`Ramp`).
- **Cut lines must cross a slab's edge, not end on it.** A line that ended on the edge turned a sliver over by rounding; 0.05 m beyond it, none does.
- **The underside has triangles of its own.** The open storeys (`FEET`) are cut out of it along the building's outline, so their edges do not cut roofs and solar slabs. `Plan.stretch` finds the outline between two corners in the finished plan.
- **Give a sunk pane its shift from the wall's own line, not from each piece of wall.** Short pieces have rounded corners, and their directions differ enough to open edges between two neighbours.
- **A sunk pane ends 0.65 m before a corner.** Nearer than that its head lies hidden close behind the next wall.
- **A walkway ends 5 mm inside its wall.** At 0.06 m the hidden end of its level top was found by the dash gate.
- **A slab over an open storey needs room for its columns' heads.** With a foot of 5.20 they came through the garden's deck at 5.30; its foot is 4.60.
- **Look for the roof line from the eye, not from the wall.** A ray from inside a closed shape meets no face turned to it, so column heads inside the building counted as seen.
- **Let a column's head fall away from the tower and the airfield,** or it lies nearly edge-on inside what it carries.
- **A walkway of a jet bridge has a height of its own.** One box from 5.22 to 8.35 for all 24 looked right from the film. The aerials showed the first wing's walkway beside its bridge, and the scan says why: it leaves from the upper storey, at 13.45. Read the scan along each one's middle in steps of 2 m; most fall by 0.4 to 0.9 m toward their end.
- **A storey's back wall can be the shop front.** `Plan.cut` takes cells for its back wall, so shop glass, doors and open bays need no shape of their own, and the wall goes on down as the dark storey under the slab.
- **Panes of several kinds side by side need a cell each,** since the picture's fifth pane is a door. The cells of one row share one opening (`Cell.frame`), so that no side closes between two of them (`hall_parts`).
- **Take a point that two parts share from one source.** The front's corner worked out twice differed by 0.01 mm, which left a triangle without width.
- **A slab that passes behind a wall must stop just behind it.** Where the kerb front's ends go down to the ground, the pavement slab ran 1 m into the building, and the dash gate found its hidden top.
- **Bars on glass need the picture's alpha channel.** `dull_bars` writes it after the export, since Blender's exporter cannot: a bar keeps a tenth of the reflection.
- **A sheet with two patterns needs both equally light in the mean.** Solar rows and roof ribs share one picture; far away the renderer blends its halves, and an equal mean keeps that from showing.
- **A break must still build after the next run.** The open storey looked for the corner that `strip` takes away, so the break ended in an error, which proves nothing. Read a break's log for the gate it names, never its exit code alone.

### Seen in the app

- **The cab at 60 and 15 degrees shows no dash** of a hidden face on any wall, rim, band of glass or walkway, terrain flattening on or off. One lit line is not clean: at 15 degrees the rim on the second wing's north side is under a pixel high and breaks into faint pieces, which shift when the eye moves by 0.5 m.
- **A rim that falls away from the eye loses half its height on the screen.** That wing's rim is 0.4 m wide and falls by 0.02 m, 3 of the 6 degrees at which the cab looks down on it. Measure a rim in pixels, not only by the dash gate, which passes it.
- **Move the eye in small steps to prove a joint.** Four stills 0.25 m apart on each side of the joint beside the tower show no slit and no flicker.
- **Two stills of one view can differ in a neighbour's light alone.** At dusk the International Terminal came out grey once and bluish three times, while Terminal 1 did not change. Each model has its own sky light in the app, so compare a neighbour's colour only between stills where it has settled.
- **A few short marks on the main roof are no dashes.** Where one solar field's end meets the next at a small angle, the side behind it shows through a wedge narrower than a metre, and is under a pixel high. Rays through those pixels met the slabs' own sides. The last one, a row of fourteen dark pixels, was the end of a field seen in a pocket under 0.2 m wide between two fields that meet near u 180.6, v 119.6. A small piece of field fills the pocket, and the outlines stay (`POCKET`).
- **To find what a speck is, send a ray through its pixel** and list every face up to some metres behind the wall whose angle to the ray is under the limit of the look guide. That named the lattice in the wells at once.
- **A rim that falls by 3 degrees is a dotted line for an eye that looks down by 3 degrees.** The slanting strip's rim fell by 0.02 over 0.4 m, and from 60 m up at 1 km that is exactly the angle of sight. At 0.04 it turns away, and the line is even. The wings keep 0.02: the cab looks along their rims at 6 degrees.
- **A level head over a window does the same** for an eye at its height. It falls inward by 0.02 m.
- **Bars that point at the eye tick; shorter ones do not.** Ended at the last cross bar, 3.7 m behind the pier's wall, the lattice's bars along v no longer show from the runways.
- **The tone curve turns a warm dark paint orange in shade.** The wood of the doors at `#6B4C38` read C\* 12 there, and a concrete grey with a yellow tinge came out olive. Dark paints are made nearly grey.
- **The lattice's level underside drew grey specks through the pier's wall** for eyes at 2 to 4 m, 400 to 500 m away: from below it is a hidden level face too. A fall of 0.04 a metre toward the airfield turns it away from every eye on the ground beyond about 350 m.
- **A steeper fall is no better.** At 0.06 the bars' upright sides, seen end-on at 15 degrees, drew ticks of 15 pixels instead of 6. An upright side along the line of sight cannot be turned away from every eye.
- **A gate for one eye does not clear the others.** With upright rims, clean from the cab, the app drew rows of dots along the box and the slanting strip from 1 km and level dashes along the pier from 3 km. Long falls (edge C) on every wall the airfield sees, and wells tilted by 0.03 a metre, took them away.
- **Long falls cost height.** Half the scan's returns lie within 0.02 to 0.2 m of most roofs, but the model stands 0.4 to 0.5 m over the scan on the strip at v 208.5, the south-west part of the main roof and the low roof beside it.
- **The ground reads as in the brief,** within 0.01 m at its ten points, so `height` stays 0.
- **A dark floor has to clear the ground of both settings.** Without terrain flattening the drawn ground beside the tower and under Boarding Area C rises by up to 0.5 m, and the satellite picture's white roof came up through the floors under the raised block and the north end of the pavement. The floors there lie over both grounds now (`ROUGH_GROUND`, `floor_level`), cut in pieces of 20 m.

### Paints in the app

L\* and C\*, medians of one surface, night darkening off. Sun is 14:00 unless an hour is given.

| Paint | In sun | In shade | Brief, sun; shade |
|---|---|---|---|
| `roof_white` | 68, 1.7; sun under 10 degrees 37 | | 63 to 69 |
| Pale walls | 62, 1.4; at 10:00 61 | 27, 1.1 | 60 to 67; 27 to 33 |
| Raised block | 38, 2.0 at 10:00 | 13, 2.0 | 35 to 42; 8 to 13 |
| `dark_glass` | 12, 4.7 | 12, 1.6 | 10 to 45 |
| `front_glass` | 51, 8.0 at 17:00 | 23 to 28, 4.4 to 6.0 | 50 to 61; 20 to 27 |
| Pavement | 44, 0.6 under cloud | 23 to 25, 0.8; from the cab 43 | the art review's: 41; 22, each within 3 |
| Canopy | 53 to 54, 3.6 to 4.3 | underside 27, 2.6 | 50 to 60 |
| Skylights | 48, 4.1 from the cab; 64 at 17:00 toward the sun | sides 15, 5.1 | 46 to 66 |
| `solar` | 28 from above, 38 from the cab, 3 to 5; sun under 10 degrees 16 to 18 | | 26 to 40 |
| `roof_brown` | 36, 3.8 at 10:00; 31, 3.9 at 13:00 | 16, 3.6 | 31 to 38 |
| `wood` | 28, 9.3 at 17:00 | 8, 7.2 | 18 to 28 |
| Steel | 50, 2.0 at 17:00 | 14, 2.0 | 45 to 52 |
| Garden paving | 46, 3.0 | 20, 3.4 with the sun on the horizon | 44 to 50 |
| Undercrofts | 8, 2.7 | | under 20 |

A paint seen at a low angle comes out lighter than from above: the solar fields by 10. No level surface passes L\* 80: on a June noon the roofs reach 76.

Sunlit pale walls are as light as the lightest sunlit map walls in the same still: 59 beside 59 to 62, 61 beside 61 to 64, 56 beside 57.

**Before a paint is called too dark, compare the pale wall beside it with the same photo.** The kerb front is 28 L\* under its photo of an overcast day, and so is every upright wall: the app adds no cloud light to upright faces.

**One paint change could be worked out from one reading.** The light that falls on a paint follows from its L\* in the app through the tone curve; the same light on the new colour gave wood, steel, the brown roof and the front within 1 L\* in the same light.

### The night

- **One picture of light can hold more states than the picture of the day.** All storeys share three strips of dark glass, yet some openings are warm, some dim and some dark. A pane adds a whole number to its place up the picture: the day's picture wraps and does not notice, and the light's own scale (`KHR_texture_transform`, one over the number of pages) turns that number into a page of the light picture (`PAGES`, `place_light`). No material and no vertex is added.
- **Keep the light picture's pixels a metre alike both ways.** The renderer shrinks a picture by its denser direction. At 68 pixels a metre along the wall and 25 up it, panes from 600 m took light from the strips beside them; at 34 and 25 the upper storey gained 8 L\*.
- **Put a dark page or strip beside a dark one.** Far off the edges mix: the usual page lies between two lit ones.
- **A strip that repeats once a metre on a sheet 1024 pixels wide is shrunk to the mean of the whole sheet.** The skylights glowed yellow from the cab for that reason, with no light of their own, and were 17 L\* too light by day. Eight bays side by side cured both.
- **A sunlit gloss shows only at the right hour.** Skylights of roughness 0.35 were in range at 14:00 and shone white at 17:00 seen toward the sun. At 0.85 none does.
- **A paint that glows lights all it is used on.** The dark posts in the unlit strip had the raised block's metal; they are wall paint in its tone now, and the soffit under it is `dark_gap`.
- **Read the lit openings off the film before choosing a rhythm.** With the solved camera, places on the wall can be written onto the frame: the two warm openings are the fourth and the twelfth from the pier's end, so "every fourth" needs no other choice, and the dark strip ends at u 71, not 54.
- **A paint that glows brings its gloss along.** The pavement first took `panel_lit`, whose tint and light were right, and by day it stood at L\* 53 under cloud where the matt stone had 42. It now has a strip of its own in the front's picture, whose material is as matt as stone.
- **The light worked out on paper was within 2 L\* of the app** for walls and front. Glass came out 5 to 6 under it from far off, where bars and panes mix.

L\* and C\* at 22:00, night darkening off, then on. "Hall" is the International Terminal's glass in the same still.

| Part | Off | On | Brief, off; on |
|---|---|---|---|
| Front, lower row, from the cab | 70, 26 | 67, 28 | 70; 67 |
| Front, upper row, a third up, two thirds, head | 62, 52, 40 | 58, 47, 34 | 61, 48, 35 in the photo |
| Hall | 72 to 77, 12 to 13 | 69 to 76, 12 to 13 | the front 3 to 7 under it |
| Pale walls toward the airfield, box, slant, pier | 36, 0.8 | 24, 1.4 to 2.0 | 34 to 38; 22 to 26 |
| The International Terminal's plain wall | 34, 1.2 | 15, 1.4 | |
| Lower glass from the taxiway | 57, 12 | 57, 12 | 62 |
| Warm openings | 52, 22 | 52, 22 | |
| Upper glass from the cab and the taxiway | 60 to 61, 12 | 59 to 61, 12 | 66 |
| Shop glass | 63 to 64, 12 | 63 to 64, 12 | 60 to 65 |
| The glass at v -23 | 61 to 63, 12 | 61 to 63, 12 | 60 to 65 |
| Open bays; their counters | 55 to 57, 11; 29 to 30, 2 | 54 to 56, 12; 20 to 21, 2 | 48 to 58; counters 26 to 38 |
| Pavement | 24 to 25, 2 | 17 to 18, 3 | 24 to 31; 17 to 24 |
| Canopy from above | 33 to 35, 9 | 25, 14 | 30 to 38 |
| Raised block, metal; its glass | 21, 0.7; 56, 5.5 | 15, 2.2 | 17 to 21; 10 to 14; glass 50 to 56 |
| Boarding Area C's slots | 52, 11 | | 50 to 56 |
| Dark strip at v 208.5 | 3 | 2 | under 12 |
| Roofs; solar panels; louvres | 37; 10; 15 | 17; 4; 5 | |

### Still open

- **The louvres have no blades:** they are cells of the wall's paint, whose tile has no room for them.
- **Three short walkways round Boarding Area C's end** are in the scan and not built.
- **At dusk, while the lights fade in, the windows pass through dark orange,** as the map's own windows do: the tone curve takes the lowest channel off a dim light.
- From 3 km one short dash is left near u 75, and a few dots along the box's head.
- **The satellite picture's white roof edges show on the ground beside the walls,** 1 to 3 m wide: along the low deck's west side, at both wings' ends and beside the walkway past the tower. Under the open storeys none is left, since each has its floor.

### Ruled by the art review

- **The kerb front by day stays as dark as it is:** L\* 20 to 27 in shade is right. The gap to the photo is the app's light on upright faces, and more light under cloud is work on the app, for all models.
- **The second wing's north rim stays.** At full size it is one unbroken line; a level or wider rim would bring the hidden deck back for no visible gain.
- **Bays, counters and pavement are lit at night,** the pavement far under the photo's L\* 60 on purpose: the front stays the brightest thing there.
- **Shop glass is at 0.40.**

