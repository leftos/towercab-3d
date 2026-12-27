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
