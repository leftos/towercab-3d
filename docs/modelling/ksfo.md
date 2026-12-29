# KSFO: what the models taught

Standing in `scenery/KSFO/`: the control tower, the International Terminal, the superbay hangar, Terminal 1 with Boarding Areas B and C, the two United hangars, the large one and the arched pair, the Grand Hyatt hotel, Boarding Areas G and A of the International Terminal, and Terminal 2 with Boarding Area D, finished by day and at night.

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksfo.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/ksfo/tower.py`: 20,910 triangles, 48 of them the [second glass](#our-tower-from-inside), 1.3 MB, 12 materials, 6 images, which is the guide's limit. It carries the plain base building round the shaft. The invented piece of Terminal 2 that stood in it is gone, since [Terminal 2](#terminal-2) is a model of its own.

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

- **Run a flat curtain wall's grid only as far as its glass.** On the old Terminal 2 block, since removed, skirt and fascia were fans from one long edge to the ends of the bays. It took 1,706 triangles; with every bay line running from skirt to parapet, the walls alone would have taken about 2,400.
- **An OSM pane lightens with distance and a model's does not,** so choose a model's glass beside OSM blocks at the distance it is judged from.
- **A sheet can lose its upper half and keep the rest pixel for pixel,** if the relief of the lower half was worked out as its own tile, since `normal_map` wraps. Without the block the trim sheet went from 2048 to 1024 pixels in height: every strip's place up the picture became 2 v - 1, and all other places, normals, tangents and colours stayed the same to the last bit.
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

## Tower cab

DN's tower cab, brought in after its [brief](briefs/ksfo-cab.md); [the guide](README.md#bringing-in-another-authors-tower-cab) says how a cab is brought in, and the pages of [Oakland](koak.md#tower-cab), [San Jose](ksjc.md#tower-cab) and [Monterey](kmry.md#tower-cab) hold what the first three taught. Tower cab by DN.

**What stands:** the tower with its joints, second glass, new eye and raised lid, the shared code, the cut by `scripts/scenery/ksfo/cab_cut.py`, and by `scripts/scenery/ksfo/cab.py` the closed room with every device, its pictures, paints and light. Tower and cab are installed in `scenery/KSFO/`, version 1.1.0.

### Our tower from inside

- **A dark joint 3 cm wide shows at each of the 24 edges between the panes.** `JOINTS` in `tower.py` holds their turns; `build_joints` lays one face that looks in and one that looks out inside the glass, 96 triangles in `dark_gap`. They are flat strips and no closed shapes, so `without_joints` takes them out for the measures of the tower, and `measure_pane_joints` measures them.
- **The panes are a material of their own,** `cab_glass`, and stand in the file a second time as `cab_glass_clear`, [as Oakland's do](koak.md#second-glass). Against the tower before, the images are the same bytes and every other triangle is the same number for number.
- **The eye stands 2.2 m from the cab's axis on bearing 70,** beside the column: `EYE_BEARING` and `EYE_OUT` in `tower.py`, and `CAMERA` for the manifest. `EYE` in `cab_cut.py` is the same place in cab coordinates; the two agree to 1 mm, and `cab-cut.npz` carries it as `eye`.
- **From there the roof's edge lies 15.5 degrees up or more over the runways, bearings 330 to 170, but 11.5 behind the column,** since that edge is 2.2 m farther away. `measure_eye` asks for 15 over the runways and 11 all round.
- **The dark lid of the roof lies over the cab's ceiling,** at 64.90 m, `LID_HEIGHT`, out to a half width of 6.475, `LID_OUT`. It follows the panes 5 mm inside their heads; outside that the old level strip at 64.80 m stays, so nothing changes from outside: of 20,574 triangles the 84 of the old lid are gone, 420 dark ones are new, and the images are the same bytes. Gate 26 holds both numbers against the cab's own, and gate 27 looks up from the eye with tower and cab together.
- **Gates 23 and 25 pass on the tower alone:** of 588 places on the four middle lines the joints hide six, and the nearest joint stands 0.79 degrees beside a threshold, that of 10R. A joint added on bearing 328.5 from the eye fails gate 25 with 0.02 degrees.

The runways' ends from the cab's axis, bearing and metres, for `Runway` in `cab.py` (worked out from `src-tauri/resources/runways.csv`):

| Runway | First end | Second end |
|---|---|---|
| 1L/19R | 168.50; 779 | 44.03; 1,748 |
| 1R/19L | 166.38; 1,037 | 48.21; 1,985 |
| 10L/28R | 330.19; 1,640 | 96.38; 2,377 |
| 10R/28L | 328.58; 1,225 | 101.53; 2,321 |

### What common got for it

- **The eye is one value of three numbers,** `eye` of `Frame` and of `Lookout`: X and Y from the axis, Z over the carpet. Everything that looks from the eye reads it there.
- **`Openings`** says from which places beside the eye gate 6 asks and on which bearings the view must be free. **`Lookout`** leaves out the places of its grid that something fills.
- **`shelf_between`** builds a closed ring whose inner edge follows one outline and whose outer edge another. The shelf here: `shelf_between((his room's frame, FRAME), ((4.20, 0.83), (5.29, 0.83), (5.308, 0.89), (4.20, 0.89)), 0.005, paint, left_out)`, 240 triangles, closed. His room's frame has the eight sides 13 + 45 k.
- **`paint_from_pictures`** reads the colour of each triangle out of its picture. The numbers of the pictures so read stand in `cab-photos.npz` as `read`, beside `opened`, and `gate_pictures` holds both lists.
- **`tower_in_cab`, `joints_of`, `gate_joints` and `gate_runways`** look at our own tower from the eye. `tower_in_cab(path, FRAME, 118, (5.6, 0.0))` brings this one into cab coordinates. The stills need the tower moved the same way, as Monterey's `tower_on_our_axis` does.

### What the cut writes

- **`cab-cut.npz`,** one row a triangle, with the fields of the other cabs. `picture` is -1 where the triangle has only a paint, and `colour` (linear) is that paint. Where a picture was, its number stays, for what `cab.py` lays there, and `colour` holds the plain paint that stands for it until then. No triangle is without a paint.
- **`new`** marks what shows only once the groups in `REPLACED` are gone. Without it a hole would open behind each device that is built anew.
- **Of the groups in `UNREAD` nothing is written,** since `cab.py` builds them from tables alone: lamps, voice panels, all screens, arms, strip printers, copier and clipboard. The other groups it builds anew stay in the file, since each holds a desk, a tray or a bracket of the room.
- **`eye` and `bounds`:** the eye, and shelf, ceiling, strip and stair's floor as the cut drew them. `gate_eye` in `cab.py` holds both against its own tables, and the eye and the cab's place against `tower.py`.
- **Lamps and tracks are already 0.24 m lower.**
- **`cab-photos.npz`:** the surface keyboard, picture 23, and both lists of numbers. Pictures 88 and 119 are refused by the script; 7, 43 and 51 went with what carried them, so they are not read either. All others of the 175 are read for their colour.

Triangles that are seen, before the back paint is dropped, beside the brief's column "Seen":

| Group | Brief | Cut | | Group | Brief | Cut |
|---|---|---|---|---|---|---|
| Chairs | 32,700 | 52,322 | | Desk telephones | 8,900 | 8,556 |
| Lamps | 12,600 | 12,578 | | Black handset | 2,400 | 2,506 |
| Voice panels | 12,500 | 11,566 | | Strip printers | 1,600 | 1,540 |
| Knob units | 30,000 | 17,906 | | Coffee machine | 10,900 | 10,874 |
| Jack boxes | 17,900 | 14,065 | | Microwave | 2,200 | 1,507 |
| Radars | 640 | 647 | | Portable radio | 610 | 626 |
| Surface screens | 4,500 | 2,956 | | Sink | 12,000 | 11,959 |
| Information screens | 600 | 354 | | Copier | 1,600 | 631 |
| Wide screens | 1,500 | 2,187 | | Fire alarm | 1,500 | 1,311 |
| Other screens | 7,000 | 3,008 | | Binoculars | 1,800 | 1,216 |
| Arms | 3,900 | 2,391 | | Clipboard | 2,000 | 1,966 |
| Radar keyboards | 6,500 | 8,799 | | Small devices | 2,500 | 1,876 |
| Surface keyboards | 12,000 | 7,635 | | Strips, small boxes | 1,900 | 2,239 |
| White keyboards | 21,000 | 22,252 | | Louvres | 6,100 | 4,288 |
| Red telephone | 4,900 | 5,382 | | Room and tracks | 19,000 | 7,681 |

- **The chairs' figure in the brief was wrong:** the brief's own drawing gives 52,323 too. The knob units, jack boxes and voice panels lost their letters before the count.
- The rest differs by what counts as whose: the brief went by things that touch, the cut goes by boxes. One chair and the sink are kept as seen from all round.

### What the cut taught

- **A box read off to a centimetre, asked of whole triangles, misses the thing by 2 mm.** The sign on the screen and half of the aerial photo stayed that way. Ask for the piece, or give the box 2 cm, and look at the place.
- **"Plain" is a property of a sheet, not of a triangle.** A triangle on the carpet, on granite or on a paper can lie on seven spots of nearly one colour; it then got a paint of its own, and floor and desks came out as patchwork. `TILED` and `DRAWN_OVER` name the pictures that a surface carries whole.
- **What hangs in the windows is more than the named bars.** Flat strips of the shades and a half drawn one on bearing 245 hung there too. One rule takes them all: longer than 1 m, whole beyond a 4.0, begun over Z 0.86.
- **Two things that overlap in the plan need a border of their own.** The red telephone's box took the other one's receiver. Both desk telephones have the same pieces, which showed what belonged to which.
- **There are three pairs of binoculars, not four,** by pieces of equal size and area.

### The room

- **The shelf, the ceiling and the lining's back close the room.** `LINING` in `cab.py` holds for each of his eight sides how far out a new upright face stands, 4 mm or so behind his own front. One ring of these faces runs down to the stair's floor, with a cap under the shelf and a strip under his ledge. It closes the slits on bearings 80.5, 125.5 and 170.5 and the one along the top of his lining on 308 to 349 without a piece for each.
- **The three uprights are new boxes,** from `UPRIGHTS`. His were loose strips, and those on 204 and 304 were cut open at the plane where his walls end, which shows from outside. The column is his.
- **Built here besides:** chairs, microwave, fire alarm, the 28 pulls of the 14 louvred panels, plates, sheet and case round the sink. The radio has flat discs for speakers. All else that is finished is his, cut to the budget in `CUT_TO`.
- **`GREYS` gives his greys our paints by their lightness,** since the cut reads many greys that differ by a few counts out of his pictures. `PAINT_OF` names the exceptions.
- **`--tower` names the tower for stills and gates 23 and 25.** It has to lie in the folder of `--out` to reach the builder.

### The devices

- **Every device is built from a table in `cab.py`:** its places, then its shape in its own axes, right, forward and up, measured on DN's file. One function builds each kind. A device that moves is moved in its table, and gates and stills follow.
- **`MONITORS` and `UNLIT` hold the 27 monitors and the three dark screens.** `HOUSINGS` has nine flat housings, `SHAPE_OF` and `GROUP_OF` say which of them a screen has and which row of the budget it counts in, `PALER` which are dark grey and not black.
- **What holds a device:** `bar_behind` runs a level bar from inside its back to the lining or the column, as far as a ray says; `stand_under` puts a neck on a plate on the desk or ledge under it, for the rows of `STANDS`; the two screens of `SLIM_ONES` hang on a slim bar that ends in a plate on the column; `POLES` are the four poles with an arm on the column's base and beside the copier. `pegs` joins what is still loose, all groups but the chairs, and prints where.
- **`sort_room` puts right what the cut's boxes took:** `FURNITURE` names desks, trays, brackets and pulls that lie in the box of a device and belong to the room, `NOT_ROOM` and `STAMPS` the devices that lie in the room. A place that no longer matches stops the build.
- **Shared builders:** lamps, radar keyboards without their tray, white keyboards, the frame of every screen, small screens, monitors.
- **Written here, because `common/` was closed:** the flat housings, bars and stands, voice panels, knob units, jack boxes, surface keyboards with their pads, printers, copier, clipboard, and `lamp`, which turns the rim of the shared lamp round.
- **`RESERVE` gives the room 600 triangles,** of which it uses 52, for the desks and trays that the brief had counted with the devices on them.
- **`FLAT_THINGS`** are left out when the room is shaded, or a desk gets a dark wedge from under each paper.

### Pictures, paint and light

- **Eighteen images, the brief's limit:** thirteen for the monitors, `screens`, `pictures`, carpet, granite (material `laminate`) and ceiling. All are drawn in `cab.py` but the photo of the surface keyboard, DN's picture 23.
- **`RUNWAY_ENDS` is the one table of the runways,** for gate 23 and for every map. `field_on` turns metres into pixels from where the tower stands on a map, how many metres that is across and which bearing is up, and takes the shape of the screen, so the runways keep their bearings though the pictures are square. `TERMINALS` is read off the ground plans of our own models; the bay and the taxiways are a scheme.
- **`PICTURE_OF` gives the two lights screens their own pictures,** runways on 178 and taxiways on 153. `picture_of` in `common/` goes by the last word of a monitor's name, so `pictures_for` hands each of the two its own image under that word.
- **A paper shows as much of the plan as has its own shape** (`plan_over`). The plan has wide edges and no frame for that.
- **`WHITE`, `#A9AAA8`, is the lightest paint.** `CREAM` is `#AAA18F`, no other of DN's paints passes L\* 69, and none with a colour 58.
- **The keyboard's photo is calmed as Los Angeles' are:** C\* at most 34, light parts drawn together under L\* 78.
- **The windows of both telephones stay dark and plain,** since `screens` has no place left for them.
- **`cab_paints.json`** holds the paints for gate 14, written with each build.

L\* is measured in the app, [below](#seen-in-the-app). Blender's stills had the ceiling at 22 where the app has 18, and the shelf at 21 where it had 27.

### Installing it

- **`tower.py --no-build --install` first, then `cab.py --no-build --install`,** each on the GLB that was measured. The tower's script gives the camera, the cab's the version and the authors.
- **The cab's entry stands on the tower's own position,** and the GLB holds the cab 5.6 m from its origin: `CAB_FROM_TOWER` in `cab.py`, worked out from `TOWER_OFF` and both bearings. `make` moves the finished cab by it, `read` takes it back, so every gate and table goes on in cab coordinates, and `on_our_axis` does the same for the stills.
- **Gate 26 asks for the entry on the tower's position.** With the entry on the cab's axis it is 5.6 m off and fails.
- **What the move does to the app:** the test whether the camera is inside goes by the loaded model's bounding sphere, which moves with the triangles, and light and rain do not ask for the origin. Only in a copy of this package of one's own does the Reposition tool turn the cab about the tower's middle.

### Seen in the app

- **The eye stands 63.000 m over the tower's origin, the cab 61.430, with flattening on and off:** ground at -29.360 and -29.325 m on the ellipsoid. A point's `heightM` in a stills plan is 32.07 plus its Z with flattening on.
- **An origin on the cab's own axis lets the cab sink.** The app set it on the ground 5.6 m from the tower's. With flattening off that is 0.14 m lower: the shelf lay 0.12 m under the glass foot, and the joints ended in the air. With flattening on it was 4 mm, which nobody sees. Look at a cab with flattening off before it is called done.
- **All four runways are free along their length but for the joints.** The threshold of 10R painted on the ground lies 3 degrees left of where `runways.csv` has it; it is free too, and the joint on 328 stands between the two.
- **A turn round shows the column whole,** nothing of it is cut off by the camera, and from outside sill and head are tight on 20, 110, 200 and 290. The cab changes no pixel of the ground, with "Aircraft Shadows Only" on and off.
- **Rows of dots along a desk's edge and between the slats of the lining are hidden faces** whose edge ends in a visible one. A section through the model at the spot names them. `without_hidden` in `cab.py` asks for each triangle of the room, the louvres and the copier whether anybody sees one of the spots on it from the room or through the glass, and drops 3,608 that nobody does.
- **A ray from behind may miss the front of a double face.** DN stores most faces once for each side in one plane; a ray that meets the back first steps past both, and what lies behind a closed front counts as seen. `covers` asks a second time with each face moved 0.02 mm the way it looks. That opens hair cracks at the edges, so a face stays only when both answers say it is seen.
- **A dashed line across a desk is the wall between two boards** under one level top, glimpsed only from under the desk. `joint_walls` finds these, and they stay only where the controller sees them.
- **A black dash on a desk may be a block that pokes through it.** The desk by the red telephone is 3 mm lower over the front of the jack box's block than over its middle, where the block took its height. `least_over` takes the lowest place over its corners.
- **Look from outside only over the shelf** when asking that. A ring of eyes 1.2 m up looked in through the place of our tower's wall and kept the undersides of the slats.
- **No rain or snow shows inside our glass:** 14 wet stills on bearings 70 to 285, in heavy rain and moderate snow, are clean. The app's dry circle has a radius of 7 m and stands round the middle of the cab that is drawn.
- **Three paints came from a first look in the app.** The shelf in `#3F4245` had 26 to 27 on the north and east side; lining and uprights in shade had 8.2 and 7.4 in `#34373A` and `#2C2F32`.
- **The ledge's edge and the louvres' lower rims are plain paint, `#7C7F82`.** As `cab_metal`, roughness 0.45, the edge glares at L\* 90 to 94 toward the noon sun, over every screen. `halved` must leave it whole: split for the shading, its top shows hair joints.
- **In low sun, 16:15 in late December, nothing in the room passes L\* 80** on bearings 190 and 280 but a glint of a dozen pixels on a chair's foot ring, 88.
- **The red is `#A5292B`,** as DN's cab has it: telephone, jack plates, strip holders and alarm. It is the exception to the limit of C\* 40 that holds for every other colour.
- **The clock's post on 085 and the block of the strip printer on 179** stay: they hide nothing outside.
- **The white crown posts** show over the screens on 353 and behind the coffee machine as short pale stumps, L\* near the terminal roofs behind them; they do not lead.

Medians of patches at 12:00 and 22:00 in late December under a clear sky, night darkening at 0.7 and off:

| Surface | Noon, L\* | Asked | Night, L\* | Asked | Darkening off |
|---|---|---|---|---|---|
| Desk tops | 35 to 39 | 28 to 46 | 4.8 to 5.2 | 4 to 13 | 6.9 to 7.0 |
| Consoles, lining, column, uprights | 9.1 to 15.7 | 9 to 24 | 2.0 to 2.3 | 1 to 5 | 2.3 to 2.8 |
| Shelf | 22 to 25 on the north and east side; 33 to 50 on bearings 145 to 225, C\* 3 to 5 | 18 to 52 | 3.1 | 1 to 5 | 3.7 |
| The ledge's edge; the louvres' lower rims | 41 to 51; 42 | under 60, 8 over the lining | 6.6 | no range | not measured |
| Carpet | 13 to 15 | 12 to 26 | 3.2 | 2 to 8 | 3.8 |
| Stair walls | 12 to 13 | 9 to 24 | not measured | 1 to 5 | not measured |
| Ceiling | 18; the closing strip 36 | 8 to 22 | 2.0; 4.9 | 2 to 8 | 2.6; 12.9 |
| Lightest part of a screen | 68 | 60 to 70 | 66 | 60 to 70 | 66 |
| Copier; wind shear box | 47; 46 | no row | not measured; 14 | no row | not measured |
| Papers; the time stamp's white | 62; 67 | no row | 16; 17 | no row | 22; 24 |
| Reds | 24 to 33, C\* 34 to 54 | no row | 8 to 10, C\* 25 to 31 | no row | 10 to 13 |

- **The shelf's south side is a sheen of the sun,** as San Jose's sill and Sacramento's counter have it: C\* falls to 3, and the darker paint took 2 L\* off it where it took 4 off the north side.
- **Desk tops are over 20 L\* lighter than the consoles,** and the apron with 51 is over 35 lighter.
- **The cab costs no frame time one can notice.** On this PC alone, uncapped, 1920 by 1080, still 1, two rounds of 600 frames: median 16.7 and 16.6 ms, 95th percentile 18.6 and 18.5, against Oakland's 16.7 and 16.6, 18.7 and 18.4. The display's 60 Hz hold both, so read the work inside a frame: 3.5 and 2.4 ms against 4.1 and 2.7, and 0.73 ms of the graphics card against 0.65 and 0.71. Hiding the cab takes away 34 draws and 0.08 ms.

### What the room taught

- **Ask for holes from many places, with the glass as a wall.** Drawing the cab with a closed glass and counting the pixels that show nothing found slits in four places; from the eye alone only two showed. Looking straight down in the plan found the rest: at the corners one saw our own crown deck, which lies higher than the stair's floor.
- **Close a slit all round, not where it was seen.** The lining's sides stand unequally far from the axis, by up to 8 cm; a ring that follows each side meets itself in every corner.
- **Hold two equal chairs against each other point by point.** The brief had the third one turned by 46 degrees and the second one 6 cm off; three of the four stand exactly alike, and the second is turned by 38.5 degrees.
- **A chair turns about its post, not about its foot ring,** whose middle lies 27 mm beside it.
- **A thing sunk into a counter may lie in the counter's own plane.** The sink's lip did, and showed in patches. It stands 2 mm higher now.
- **Look past the counter from outside.** Its fronts have no back, and from bearing 290 one saw the bowl hang in the air. A case round it closes that.
- **Splitting long edges costs most on narrow strips.** The slats of the lining took 6,000 triangles that shade nothing. `LONG_FROM` leaves faces under 0.06 square metres alone.
- **Pale hairs along the edges of uprights and parapets are an effect of Blender's stills,** which move each face off its sheet by a tenth of a millimetre. Look at them again in the app. Those round the column's base were real, see [below](#what-painting-taught-san-francisco).

### What rebuilding the devices taught

- **Dump a device in its own axes, face by face,** with the size, paint and depth of each plane, and draw it from half a metre beside that. Both together gave every shape here without a second look at the source.
- **A box takes what lies in it.** The boxes of keyboards, papers and small devices held three desks, three trays, a shelf, four brackets and two pulls, and the third clock, a time stamp and the foot of a plan had stayed with the room. Look for a thing that is missing by its paint in all groups.
- **A device in the paint of the wall hides.** A third dark screen, on bearing 166, had stayed with the room and got the lining's paint. No gate and no still showed it; a list of the room's loose pieces with their sizes did.
- **A piece found by the middle of its box can be the wrong one.** One key of the old white keyboard has its middle 1 cm beside that of the shelf under it. The peg that then joined it showed the mistake: look where the pegs land.
- **A paper may be the desk.** Some of DN's papers fill a hole of their own shape. Those keep the desk's paint and get the new sheet over them; dropped, they left holes.
- **Two sheets more than 2 mm apart get a peg.** Papers 2.4 mm over their desk each had a white one that stuck out. The sheets lie 1.0 to 1.8 mm over it.
- **A bar behind a screen starts low.** At the height of the screen's middle it would run over the shelf into the glass; 0.14 m lower it meets the lining.
- **A clock that hung in the air stands on nothing DN built.** One got a post, one a short bar to the panel behind it. The strip printer on bearing 179 stands beside its desk, on a block of its own.
- **The rim round the lens of the shared lamp looks the wrong way,** in every cab: `Parts.loft` turns a face away from the middle of its two rings, and for a level ring between two at the same height that says nothing. One looks through a ring 6 mm wide into the lamp.
- **DN's trays have walls of one side.** From above one saw through them; `tray_walls` gives them the other.
- **A name written twice takes the second value,** as at San Jose: `SPEAKER` was the radio's and the knob units'. A short script that lists doubled and unused names takes a second.

### What painting taught (San Francisco)

- **A pale hair may be a hole.** The slats round the column's base leave level slits, and from desk height one saw the far windows through them as white dashes. They had been taken for an effect of the stills. A bundle of fine rays through the spot named what was met; `build_base_back` closes all four sides with eight triangles, and more pegs than that fell away.
- **The cut keeps what is seen from standing height.** Its lowest eye is 1.07 m over the carpet, so an underside that only shows from lower down is gone. Look from half a metre at things that hang under a desk.
- **A square picture on a wide screen turns the runways.** On the lights screens, 1.8 times as wide as high, they would lie up to 16 degrees off. Give the shape of the screen to whatever draws a map, the shared `draw_lights` included: its runways go in stretched the other way.
- **Taxiways that cross a pair of runways go square across it.** Joined at equal parts of two sides of unequal length they lean, and it looks like a mistake.
- **Coarse granite shows pale bits that plain paint had hidden.** Two corners and two strips of the desks kept a pale paint of DN's. A list of all small pale faces at the height of the desks named them, and `SCRAPS` gives them the granite.
- **A name in the script may be taken.** A second `PICTURED` was replaced further down by the older one, and the gate of the shading found no corner to ask. The short script that lists doubled names finds it before the build.
- **What fills a painted-over plate should be the case round about,** with a side and a face for each key laid there. In one dark paint it looks like a hole.
- **Patches of rain with noise at 0.20 are whole;** at 0.32 they are full of holes.

### Proving the gates

`cab.py --one-bright-pixel` makes one pixel of `screens` one count too light: gate 12 fails, no other. `cab_cut.py --also-open 99` opens one picture more, never 88 or 119: gate 15 fails, no other.

`cab.py --no-build --joint-before-a-threshold` adds a joint on bearing 328.5 from the eye: gate 25 fails for 10R. The entry on the cab's own axis: gate 26 fails.

`cab.py --share-a-monitor-material`: gate 11 fails, and with it a row each of gates 12 and 16. `cab.py --leave-out-a-lamp`: gate 13 finds one lamp too few. `cab.py --leave-out-shelf-side` leaves out the side of the shelf before the eye: gate 6 fails. `cab_cut.py --leave-out-swap`, then `cab.py --cut-chairs`: gate 5 fails. The chairs of such a cut cannot be rounded, so they stay as they are. Use another `--out` for each, with `cab-names.txt` and the tower in it, and `--draft`.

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

## United hangar

The large maintenance hangar, built by `scripts/scenery/ksfo/united_hangar.py`: 3,208 triangles, 0.27 MB, 9 materials, 3 images. It is finished and installed: shape, images, tones and night, looked at in the app from the cab, the runways and the air. `--prove` builds known faults and shows that the gate named beside each one fails. The [brief](briefs/ksfo-united-hangars.md) has the numbers; the arched pair beside it is a model of its own.

### Measuring the real hangar

- **Read a joint in film and still with one script.** The brief had the front's joints up to 2.4 m too near the tower, which the author's own overlay did not show plainly. The same profile, run over the frame of 2:07, the one of 2:11 and a still from each camera, puts the still's joints within 0.1 m of where they were built and the film's within 0.3 m of each other.
- **Two frames from different sides also check the depth.** A wrong plane would move the joints by 1.2 m a metre in the one frame and 0.5 in the other. They agree, so the leaves' planes from the lidar hold.
- **Look along the lidar before you build a parapet across.** The brief gave the tips of the beam decks of their own. The returns run from the roof out over both tips without a step.
- **How far the model lies from the lidar.** Half the returns lie within:

| Part | Metres | Part | Metres |
|---|---|---|---|
| Roof outside the wedge | 0.04 | Beam's front | 0.07 |
| Roof beside the beam, and tips | 0.04 | North-east wall | 0.05 |
| Plant | 0.05 | Piers | 0.08 |
| House's roof, which falls on purpose | 0.18 | Its side piece, the same | 0.41 |
| Roof under the wedge | 0.68 | | |

- **The films' beam is 0.2 to 0.5 m deeper than the model's,** at its foot, in all three frames. The lidar's 640 returns there win.
- **Compare lines without a sun.** Blender's sun throws shadows that the app does not draw, and they double a line. The stills `P1_flat` to `P4_flat` are for that.

### Building it

- **Describe a stepped front as columns, and let the steps follow.** `FRONT`, `TOWER_END` and `FAR_END` list what stands under beam and fascia: from, to, plane, and how far the head comes down. `gaps` gives the open space before each column, and `exposed` compares two neighbours. Steps, jambs, heads and the bays' sides come out of that, for any order of the leaves.
- **To close the doors toward the tower,** give `TOWER_END` the three leaves its comment names and `LEAF_LINES` a line for each; gates L5, L9 and L10 count the open state. `LAMP_LEVEL` is the light of all lamps.
- **A dark sheet for an open door reads as painted from 300 m.** Set 7 m behind the fascia, it had no floor and no corner. The front's bay, 25 m deep, shows a strip of floor and a side wall in another light. `bay` builds it on any side from the same rules.
- **Part all faces at a slanting edge at the same depths.** The opening's side turns, and where the wall beside it had a point in the middle of the floor's edge, the fill added a sliver: ten open edges. Edges along an axis do not do that.
- **Put heads of neighbours into one slant where they nearly are.** At the brief's 25.4 m the middle leaf's head left a sliver 2 cm high; at 25.38 it lies in the first leaf's plane.
- **Leave the roof out under every box on it.** As closed boxes standing in the roof, vents and plant left 20 level faces hidden close behind their walls. `cover` cuts the roof round them, and they belong to the hangar's one shape.
- **Cut a sloping edge where its neighbour has a point,** also where the point lies on the line. The fill lost points on a slanting edge and left nine open edges.
- **A look's name may carry a side:** `"wall_white|front"` is lit by the front's normal. `lit_as_told` takes the mark off again.

### Dashes

- **Upright faces draw them too.** The bay beside the pier ends 1.5 m behind the first door toward the tower. Its back wall and its floor are seen almost edge-on from the cab, and both would show through that door: an upright dark line of 78 pixels at 15 degrees and 18 at 60, and a level one near the ground. The brief's table of faces that could draw dashes had neither.
- **Turn such a wall by more than the angle it is seen at.** The bays' back walls turn by 0.05 a metre where the cab sees them at 0.025. The floor rises by 0.035 a metre over its last 6 m, where the cab looks down by 0.028.
- **A door hides the floor behind it.** The cab looks past the door's edge at 0.033 a metre, so beside it a strip of the opening's floor lay hidden, up to 0.8 m wide, and failed gate 3. The opening's side turns away from the door by 0.05 a metre, and nothing is hidden.
- **Gate 3 has two halves.** The first is KOAK's measure of upward faces. The second copies the app's four samples to a pixel, for all faces. What the first names and the second clears stands in `DASHES_LEFT`.
- **Sample a level edge at several heights in its pixel.** With three views the hangar without its wedge passed. With eight, an eighth of a pixel apart, it fails at 60 and 15 degrees, flattening on and off.
- **What is left:** 6 pixels at 15 degrees at the edge of one vent and of one plant box, and 3 at 60 degrees at the foot of the first door, right of what the near arch hides. In the app no line or dash of theirs is to be seen in two stills 0.5 m apart, at 15 and 60 degrees, with terrain flattening on and off and the tower hidden.

  Specks of a single pixel stand at 15 degrees over the left end of the dark line under the fascia and down the edge of the south pier. They keep their places when the camera moves.

  The foot of the first door is seen since the arches stand before it. At 60 degrees two runs of 4 and 3 pixels there are 2 to 4 L\* darker, in the last row over the ground, alike in two stills 0.5 m apart; with flattening off there is none. It reads as the shade at the foot of the wall.

### Seen in the app

- **A stills plan's `hour` is standard time.** 10:00 on a day in September is hour 9. With hour 18.15 for a low sun the still came out at night. Let the page log the sun's bearing and height from `uniformState.sunDirectionWC` in every view.
- **Two builds can be compared in one load of the app.** The `prepare` text of a view loads another GLB from `.tmp/routed/` through Vite's `/@fs/` address, with the installed model's matrix, shader and light, and hides the installed one. Four trial builds were looked at so, none of them installed. The installed file loaded that way looks the same but for its hue: compare tones and lines so, never colours.
- **A trial in the page shows a pale paint too yellow, in sun as well.** The beam, whose paint did not change, read C\* 2.7 in the trial and 1.7 installed, L\* 71.3 in both. Roof and plant grey missed their ranges by 0.3 in the trial and were made a step less yellow. Installed, the roof reads C\* 1.1 where 3.4 stood in the trial: the first paint, `#D1CDC2`, would have done, at about 2 (worked out). Take 1 to 2 off a trial's C\*, or judge hue on the installed file only.
- **Judge the dark lines in the app, not in Blender.** Blender darkens the doors under the fascia by itself, as the sky does not reach there; the app does not. The lines over the tower end's doors measured 1.44, 1.21 and 1.02 m in Blender and 1.19, 0.95 and 0.84 in the app, from the same build. The film has 1.30, 0.80 and 0.75. With the shade under the fascia at 0.90 over 0.8 m they are 1.14, 0.90 and 0.76.
- **The steps between the front's doors were too dark in Blender only.** In the app the brief's tone of 0.55 takes 0.20 to 0.26 of the light in the view of 2:07 and 0.16 to 0.20 in that of 2:11, where the films have 0.22 to 0.34 and 0.05 to 0.13. The tone is now 0.65, between the two: 0.16 to 0.21 and 0.13 to 0.17. The joint in one plane is at 0.50: 0.07 to 0.11, in the films 0.07 to 0.13.
- **Sheets 1 L\* apart show as stripes** on a wall this size, from 300 m and from the air. The real walls are plain. They are 0.4 L\* apart now.
- **The sky takes yellow out of a pale paint.** From the cab the doors measured C\* 3.9 with 7.5 in the file and 5 with 9.1; the roof 1.9 with 5.4 and 3.4 with 7.6. More yellow alone made the roof olive. A base that leans to red a little cured the olive but read as beige from the air. The real roof is nearly neutral: at C\* 5 in the file it measures 1 at the films' hour and 2 at noon.
- **White tops of parapets and vents reach L\* 80 on a June noon.** They have a tone of 0.94.
- **The thin broken line between fascia and roof house is no dash:** it is the crest of the first ridge, one pixel high at 15 degrees, with vents before it.
- **The ground meets the model.** The origin reads -30.33 m with flattening on and -29.52 with it off, as in the brief.
- **What stays from the satellite picture:** the real shadow along the north-east side, and a thin white line along the foot of the front, the tower end and the far end, the edge of the real roof. No plate covers them.
- **The paints, L\* and C\*,** all read from the installed file. Morning is 10:00 on 26 September, noon 14:00, film 15:39, low a sun 7 degrees high. The tower end is read from the cab at 15 degrees, the front from 160 m, the roof from the air:

| Paint | Sun | Low sun | Shade | Night, darkening on; off |
|---|---|---|---|---|
| `wall_white`, tower end | 64, 2 in the morning; 56, 2 at noon | 34, 4, in shade | 44, 2 at the film's hour | 13, 2; 30, 1 |
| `wall_white`, front | 63, 1 at noon; 73, 2 at the film's hour, from the air 71, 2 | 78, 2 | 39, 2 | 14, 3; 31, 3 |
| `leaf_cream` | 61, 6 in the morning; 65, 6 from 300 m | 31, 3, in shade | 42, 3 | 13, 6; 27, 5 |
| `roof_grey` | 62 to 63, 1 at the film's hour; 67, 2 at noon; 73, 2 on a June noon | 47 to 49, 1 | | |
| `plant_grey` | 57, 1 at the film's hour; 49, 0 at noon; 51, 1 from the cab in the morning | | | |
| First plant and its box, `wall_white` | 71, 2 at the film's hour; 62, 1 at noon; 64 from the cab in the morning | | | |
| `foot_blue` | 36, 5 at noon; 44, 5 at the film's hour | 48, 4 | 18, 7 | 4, 3; 11, 4 |
| Opening toward the tower, back wall | 12, 4 in the morning; its floor from 300 m 38, 2 | 5, 6 | | 2, 2; 3, 2 |
| Bays, back wall | 11 to 15, 3 | 16, 3 | 6, 5 | 1, 1; 2, 1 |
| Bays, floor | 38, 1 at the film's hour, from the air 33, 3; 40, 2 at noon | 29, 3 | 36 to 42, 1 | 5, 3; 11, 6 |

- **The lamps at night** read L\* 35 to 42 from the cab at 15 degrees with darkening off, 28 to 34 with it on, and 63 from 160 m. The lit OSM windows around stand at 80 and more. Moved by 0.5 m, no lamp goes out.

### Still open

- **With night darkening off the doors toward the tower read L\* 27,** one under the brief's range.
- **Not built:** both September frames after 2:07 show a faint upright line at u 12 to 13, likely where the last leaf ends before the pier.
- **Look at the south pier in a newer film.** In the frame of 7 March 2026 the place where its side should show, x 976 to 988 and y 326 to 350, holds a dark pattern that runs on to its left like the houses behind. The lidar and both September frames have a solid white pier, and so has the model.

### Ruled by the owner

- **The doors toward the tower stand half open,** as in three of four dated views, and at night weak lamps burn before dark walls.

### Ruled by the art review

- **The roof is a nearly neutral pale grey,** C\* 1 to 3: beige from the air was wrong. It has 0.72 to 0.74 of the beam's light at the films' hour.
- **The front may reach L\* 79 with the sun under 20 degrees.** The limit of 8 L\* over the map's walls stays.
- **Compare with the lightest map wall that faces the same way,** not with the nearest. For the fronts it is the south-west side of the long cargo building, L\* 66 at the films' hour: the beam is 6 over it, the arches 4.
- **The first plant and its box are white, the other plant neutral grey,** as in three film frames. In one blue-grey they stood as a lump on the white beam.

### Beside the arches

- **The pair keeps the brief's order from the cab:** the fascia is the lightest, L\* 64 at 10:00, then the near arch at 63 and the doors at 61. The near arch hides the lowest 12 m of the doors' left end.
- **Pale tops need a tone under 0.95 at `#D9D8D1`,** and every repeated tone step on a long wall under half an L\*.

## United arches

Built by `scripts/scenery/ksfo/united_arches.py`: 8 materials and four images of 512 pixels. It is finished and installed, and was looked at in the app from the cab, the runways and the air. `--prove` builds known faults and shows that the gate named beside each one fails.

### Measuring the real arches

- **The model fits the lidar.** Half the returns lie within:

| Part | Metres | Part | Metres |
|---|---|---|---|
| Both arches | 0.03 | Hoods, front and back | 0.04, 0.08 |
| Gabled middle | 0.04 | Tail doors | 0.09 |
| Strips, far and near | 0.04, 0.02 | Annex, shed | 0.01, 0.04 |
| Boxes on the far strip | 0.10 | Hatch, plant | 0.10, 0.06 |

- **The solved cameras hold at both ends of the pair.** With the visible edges drawn over the three frames, roof edges, hoods, gaps and the hoods behind lie on the picture. The same edges measured in film and still by one script differ by 0.6 m at most on P1, 0.9 on P2 and 1.3 on P3, near end and far. Two readings on P1 are no measure: at u 22 and over the grey panel the script took another edge. The panel itself follows below.
- **Look along a pattern to its end.** The brief had the dark stripes run up to the crown. All three frames show them end 4 to 5 m before it, with a plain, darker band between. The contrast between stripe and gap, taken metre by metre along the arc, shows the place.
- **The grey panel reads smaller in height and wider in the film:** its foot 0.3 to 0.4 m higher, its top 0.3 to 0.9 m lower, its width 13.4 m against 12.7 in the still. The lidar has its top at 14.35, so it stays as the brief has it.
- **A thirteenth lamp stands on the hood of arch 2 behind,** at u 68.35, v 30.2, top 9.9: four returns, beside the eight of the lamp at v 31.7. The brief counts twelve, and twelve are built.
- **Compare two paints on slopes that face the same way.** The middle's roof beside arch 2 at 11 m from its crown has the same light, so the ratio in the film is the ratio of the paints: 1.01 and 1.05, in the model 1.08.
- **The near strip is about as light as the gables** in all three frames, 0.9 to 1.1 of them and 1.0 to 1.3 times the middle's roof. The model has both in one paint, as the brief asks: no paint here is both that light and matt.

### Building it

- **Make a box on a curved roof a part of the roof.** The hatch as a block of its own left the crown lying hidden under it, which the gate on hidden levels finds. Now the roof has a hole there and the box's sides start from the arc's own points.
- **A low roof with gaps is easiest on a grid.** `deck` takes the lines along u and v and the cells to leave out, and puts a wall wherever a cell has no neighbour. Plant and boxes then stand in gaps, down to their own feet.
- **Neither ends flush nor ends 3 cm in is right everywhere.** Two walls that face the same way in one plane flicker even when one runs only 3 cm past the other: each needs 2 cm of its own. Where a strip only touches the end of a hood, ending exactly there is right.
- **A tone paler than the paint goes into the picture, not into the tone.** The pale lines are 1.12 of the sheet. The picture holds the sheet at 1 / 1.12 and the tone makes up for it, so nothing passes 1. What a tone then lacks goes into a lighter paint.
- **Check a line's width times its strength against the photo.** Lines 0.40 m wide at 1.05 of the sheet held a tenth of what the photos show: 0.3 to 0.5 L\* along v, where film and NAIP have 3 to 6. At 1.40 m and 1.12 it is 2.7 to 3.0 from the air and 2.6 to 3.1 from the cab.
- **Two patterns in one picture need tall halves.** With rows 8 pixels high the renderer mixes them once it has shrunk the picture 16 times, from about 300 m, and arch 1 would take on the stripes' tone. At 256 rows each they stay apart past 3 km (worked out, not seen in the app).
- **One paint has one roughness.** Tops that need 0.90 wear `middle_white` in a tint: exact for the plant's grey, a little darker than the gables for the cream. The paint is as light as the hoods need, and the low roofs between the arches wear it in a warm tint.
- **An edge that shall not show slants.** The roof stands 0.15 m past the gable. One face slants back to it over 0.40 m and is lit as the gable, and no rim shows.

### Dashes

- **From the cab none shows** in a copy of the app's sampling: 60 and 15 degrees, terrain flattening on and off, five places of the eye each. It finds only single pixels on the edges of the lamp posts. Gate 3 finds 17 faces at too small an angle all the same; they are named in `DASHES_LEFT`.
- **From the runways one showed.** From 1 km before the front the strips lie edge-on behind the hoods' ends, and drew a dash 10 pixels long at 15 degrees. Rising by 0.012 per metre over their last 12 m they leave 2 pixels there, and at 60 degrees 4 instead of 6.
- **Single pixels of the roofs stay possible along the front** where the arc runs lower than the hood. The roof is level along v, so nothing turns it away from both sides.
- **The app's stills confirm it from the cab.** Two stills 0.5 m apart, the tower hidden, at 15 and 60 degrees, with flattening on and off, by day and at night: no line, no dash. The one-pixel strip over arch 1's crown behind the hatch is the roof's own outline.
- **A post before a leaning roof needs the roof's light, not only its paint.** Four posts, 0.12 of a pixel wide at 60 degrees, drew a line 3 L\* dark that came and went as the eye moved. An upright face and a roof that leans to the sky part by 6 to 11 L\*, by another amount at every hour. In the arch's paint, lit in the arc's own direction at h 6, a post is at most 1.2 L\* off the roof at any hour.
- **What is left of the posts:** below h 2.6 they stand before the upright wall and are paler than it, by 6 L\* at 15 degrees and up to 3.2 at 60, at noon and the films' hour; in the morning and at night by 1 at most. Their grey heads are one pixel at 60 degrees, and the one at v 12 is there in one still and not in the next.
- **From 1 km before the front no dash can be seen, because the workshops hide the lower 8 m.** With the map's buildings sunk into the ground one single dark pixel shows on the leaves of arch 2, and a level line 17 pixels long, 2 L\* paler, on the box beside the middle.

### Seen in the app

- **The ground is as in the brief:** -30.46 m at the origin with flattening on, -30.21 with it off.
- **To take the map's buildings out of a still, sink them.** The setting for 3D buildings did not hide them in a stills plan, and a hidden tileset never reports that it has loaded, so the script waits and then refuses. Its `modelMatrix` moved down by 60 m keeps it loading.
- **Compare film and still by the same places, each through its own camera.** One list of places on hoods, gables and roof halves, read as light, gave three ratios that one trial then met:

| Pair, films' hour | Films | Before | Now |
|---|---|---|---|
| Hood to the gable over it | 0.97 to 1.04 | 0.92 to 0.93 | 0.99 to 1.01 |
| Arch 1, north-west to south-east half, views P1 and P2 | 0.63, 0.58 | 0.83, 0.75 | 0.72, 0.65 |
| Large hangar's roof to its beam | 0.61 to 0.76 | 0.58 to 0.59 | 0.72 to 0.74 |

- **Allow for the tone curve when a ratio is set.** It takes about 0.04 off the light of a pale paint in sun, so a paint has to change by a little less than the ratio asks.
- **A white strip lies along the foot of the front,** from the satellite picture. It stays, as at the large hangar, and so does the real shadow behind.
- **The paints, L\* and C\*,** all read from the installed file, with the light of the large hangar's table. Fronts from 120 m, roofs from the air:

| Paint | Film's hour | Noon | Low sun | Shade | Night, darkening on; off |
|---|---|---|---|---|---|
| `arch_cream` | 70, 6 | 61, 5 | 75 to 76, 6 | 37, 2 | 14, 6; 30, 5 |
| `arch_tan`, south-east half | 58, 10 | 64, 11 | 38, 6 | | 14, 10; 27, 11 |
| `arch_tan`, north-west half | 47 to 50, 7 to 8 | 50, 8 | 41, 6 | | |
| `arch_pale` | 61, 6 | 67, 6 | 41, 2 | | 14, 6; 28, 6 |
| Hoods' tops | 69 to 70, 5 | 71 to 72, 5 | 59 to 60, 4 | | 15, 6; 33, 6 |
| `middle_white`, low roofs | 64, 3 | 70, 4 | 44 to 49, 1 to 2 | | 14, 5; 31, 5 |
| `panel_grey` | 61, 1 | 53, 1 | 66, 1 | 31, 3 | 9, 2; 23, 2 |

- **On a June noon** the hoods' tops and the low roofs reach L\* 74, the lightest level surfaces here.
- **The lamps** read L\* 39 to 45 from the cab at 15 degrees, night darkening off, and none goes out when the eye moves by 0.5 m.

### Still open

- **Two things are one line each.** `LAMP_GLOW` is the lamps' level; the owner chose it weak. The gaps between the leaves are the last entry of `FAR` and `NEAR`; no door of the arches faces the tower.
- The shade under the hoods is about twice as deep in Blender's stills as in the film. The still adds the real shadow to the painted one; the app does not.

### Ruled by the art review

- **Arch 1's roof may be brown at night,** C\* to 11: 1.3 m of a sourced accent in sight, darker than what is beside it. A paint quiet at night would cost the tan by day.
- **The low roofs are a warm pale grey,** C\* 3 to 5. In a neutral paint the sky made them blue.
- **The cream fronts stay,** 4 L\* over the lightest map wall that faces their way, and may reach L\* 79 with the sun under 20 degrees.

### Measured

| Part | Triangles |
|---|---|
| Fronts | 832 |
| Strips and their boxes | 644 |
| Arches with the hatch | 584 |
| Lamps | 512 |
| Annex and shed | 160 |
| Middle; plant | 48; 44 |
| **Whole model** | **2,824** |

The GLB is 0.25 MB. Building and measuring take about 6 s on the builder.

## Grand Hyatt

Built by `scripts/scenery/ksfo/grand_hyatt.py` from its [brief](briefs/ksfo-grand-hyatt.md): shape, look and night are done and installed. 18,134 triangles, 1.20 MB, 7 materials, 4 images. A build with its measures takes about 15 s on a builder, and two builds are the same bytes.

### What stands

- **Finished:** the slab with both decks, core and house, both open corners with their columns, the north block, frame and box, fins, the podium on its columns with windows and slots, canopy with mast and stay, the link, the low parts in the west and at the back. Panes, bands, bars, curtains, ribs and slate are on pictures; 33 rooms on the front, 14 on the other walls and the public floors are lit.
- `--prove` builds the slab's deck level, the front straight, the podium's walls down to the ground, the bands 1.0 m high, the bars with the glass's whole reflection, and every sixth room lit at random. Gates 6 and 7, 3, 12, 8, 10 and 11 fail in turn.

### How it is put together

- **A wall is a path, `Arc` or `Line`, and everything on it is a `Cell`** with a place along it, two heights and a look. Curved and straight walls then share all code.
- **Slab, north block, core and house are one closed shape** (`Body`). `rimmed` gives back the line in which a roof meets a higher wall, and the wall begins on that line.
- **What stands out of a wall is a `bump`:** cells with their own depth, closed at the back. Frame and box are one bump, since as two shapes their edges lay in one plane.
- **Cutting a face along a line of nearly straight points adds slivers outside it,** which show as open edges. `swept` takes them out.
- **`ROWS`, `FLOORS` and `rows_of` are the one table of panes and bands.** Builder, picture, light and gates 8, 9 and 11 read it. No second copy.
- **The glass sheet has eight tiles across, each one pane wide, and four storeys, each one floor high.** From its foot they are closed panels, dark panes, lit rooms, public floors. `spot_of` chooses the tile, `light_of` the lit ones from `LIT`.

### Pictures

- **Slate and ribs share one sheet and one relief.** Four images were allowed, and a colour and a relief for each would have made six. Each half repeats along the wall by itself; upward the walls are cut where a half ends (`tiled`). A half holds 3.25 m of slate or 5.89 m of ribs. The whole look added about 1,500 triangles.
- **Both halves are drawn nearly white and equally light,** and the material's own colour makes the paint (`undertone`). Small copies of the sheet mix the halves, and then no seam shows.
- **A face without a picture needs a calm spot on the sheet.** The middle of a shared sheet is the seam between its halves. `CALM` names a spot of each half with no joint, groove or tone, colour and relief alike.
- **A lit tile wants lit neighbours on the sheet.** With one lit tile between dark ones the glass box fell from L\* 33 at 12 degrees to 10 at 60, since the renderer shrinks the sheet and mixes tiles. The public floors now have their tile three times side by side.
- **Rooms too.** With dark tiles between, their brightest pixel at 60 degrees was L\* 44 where the approved picture had 62. With lit ones it is 52, and three times as many pixels are over 30.
- **Dark storeys of the sheet belong together.** More lit tiles made unlit panes glow where a wall is seen edge-on, a golden streak down the north-west corner: such a wall takes the smallest copies, in which two storeys run into one. Closed panels and dark panes now share its lower half, in that order: with the dark panes at the foot, their bands took light from the public floors above by night and lost their lightness by day.
- **A picture stretched over a taller cell thickens its bars.** Bands over 1.2 m high take the tile of the closed panels.
- **Level edges under 0.15 m belong to the picture.** As geometry those of frame and box were a fifth of a pixel high from the cab and broke into dots. The upright ones stay geometry.

### Measured against the sources

- **The frame ends at s 38.2, not 39.2.** Its dark edge stands on a joint of panes in all three photos of July 2019. The brief is corrected.
- **Read again in the photos and corrected in the brief:** the slate box in the north corner, the columns there, a sixth column under the podium, the two air slots, a window in the grey wall north of the entrance, dark glass at the foot of the core's west face, a second dark cell in the south-west.
- **The dark band under the north block is glass, and so is the dark cell beside it.** Enlarged, the July photo shows seven panes with bars, and a window of two panes. Built as dark paint they were the blackest spots in the view from the cab.
- **The wall beside the entrance is smooth.** The photo of May 2022 shows large sheets with fine joints there, no ribs. It is built plain.
- **The second mast on the canopy is a reflection.** In the photo of May 2022 it breaks at every pane joint. The one that is built lies within about 0.3 m of both photos.
- **The panes drift by up to 0.4 m toward both ends** in the long lens photo: 1.32 m each between s 0.9 and 98.3, so the outermost two would be narrower. The other photo does not show the same drift. The brief's 76 equal panes are built.
- **The lidar goes through the glass.** Half the returns from the front lie within 0.17 m of the built wall, most of them behind it, and the box, end and west walls 0.2 to 0.35 m. The brief hoped for 0.06 m. The outermost tenth of the returns at the rim's height lies within 0.06 m of front and back.
- **Low roofs lie at 14.75, not 14.95** (median of 3,000 returns). 14.95 is built. House, link, ledge and canopy agree within 0.05 m.
- **The north photo's camera holds at the foot only:** the slab's top corner lies about 0.7 m beside the model's there. The south and the long lens camera hold within 7 pixels at both ends. In the south photo the shaft's outer corner and the core's top still differ by about half a metre.

### Dashes and specks

- **A rim is seen edge-on where it falls as steeply as the eye looks down.** The brief had all rims fall 0.05 a metre; from the cab the line of sight to podium and link falls 0.049 to 0.051. These rims lean 0.20 a metre inward, and gate 7 looks for rims within 0.01 of edge-on.
- **A top that falls outward faces a viewer above it.** The sunlit tops of the podium's windows drew dashes over the shaded slate. All such tops fall 0.15 a metre away from the cab.
- **A roof's far end can stand over the line of sight across the near rim.** The podium's level deck did so in its last metres, by 0.1 to 0.3 m, and drew the pale pixels over the front window. No face was hidden there, so neither the dash gate nor the predictor named it. The deck now falls 0.08 a metre toward the slab.
- **The top of a box that falls inward uncovers the wall behind it.** The plain wall behind the glass box showed 0.14 m high over its top, as dark dots. The glass now begins where the top meets the wall (`covered`).
- **Paint the inner sides of rims dark.** The cab sees the far rim's inner side over the near one. In the deck's pale paint it was a bright line along the slab and the podium, and a corner of the ledge's roof was the pale chip beside the north-west shaft. A darker tone cured the chip at plan hour 9 only: at 13 and 17.2 it still shone, L\* 41 and 54 on a shaft of 18. In `dark_gap`, which reflects less, it stays within 7 of the shaft, and stands out dark in the morning sun.
- **To find what a speck is, send 64 rays through its pixel** and list material, height and place of what they meet. That named the podium's pale row, the chip and the dots over the box.
- **A level top in frame metal shines white toward a low sun.** The canopy did, L\* 96 from the cab at plan hour 16.2. Its top is matt roof paint in a dark tone now.
- **A deck that falls away from the cab turns toward a viewer behind.** Look from behind and from the air too. The deck, 0.6 m behind the back, west and north walls, drew dashes through their top panels there. Now it begins 4 m in, behind a strip of roof.
- **Such a strip has to turn away from every eye at once.** Begun at one height all round it faced the cab in the north-west. It now keeps its height over the falling deck, and behind a slanting wall it ends on a line along v.
- **A direction without an eye in the gate can get worse unseen.** From the west, at u -220, v 120 and h 61, half a dozen pale dashes now cross the top panels of the north-west and west walls: 47 light pixels, where the deck without a strip drew 9. Gate 7 has no eye there. Take the still from every side again after a change to a deck, and compare it with the one before.
- **The predictor, given the other cameras, named the same six dashes the still shows,** and none where the gate's simpler rule also warned: on the core and on the low roofs. Gate 7 looks at the slab's own roofs from those two eyes.
- **The kept dash predictor saw none of these specks:** it looks for hidden faces, and these are in plain sight. It does find the level deck of `--break deck` at 15 degrees, though not at 60. Look at the stills in shade as well, where a pale top stands out.
- **The slab's front rim passes through edge-on somewhere along its curve,** whatever its slope, because the wall turns away from the cab (worked out, not seen as a fault in the stills).

### Seen in the app

- **A plan's `hour` is mean solar time,** UTC plus the longitude over 15. At San Francisco 10 shows the sun of 11:10 daylight saving time. For a photo's clock time give 1.16 less. The brief's own trials and the first run were taken at plan hours 10 and 14; the last stills at 9 and 13, whose sun stands within 3 degrees of the brief's for 10:00 and 14:00.
- **The ground is where the brief has it** at all 13 places, to 0.01 m: the origin at -29.48 with flattening on and -28.91 with it off. With it off the ground covers the foot at the south end by up to 1.3 m, as expected.
- **The four map buildings are gone, the station and the low house stand,** and the link reaches the station with no gap in sight.
- **No dash from the cab** at 60 and 15 degrees, flattening on and off, also with the eye 0.5 m aside, and none at 12 degrees. The bands do not crawl between the two eyes: each stands as far over its panes in both stills, within 0.3 L\*.
- **A few pale pixels are left at 12 and 15 degrees,** none at 60. In the shade the sunlit rims of the two north-west walls stand at L\* 61 to 68 on 18, about ten pixels, and the edge of the north block's roof in the open corner at 51 to 60, about four. Both are real edges and stood there before. One pixel in the north end's top panel, 49 on 41 at 15 degrees, is new; its cause was not looked for.
- **Colours from the cab.** L\*, C\* and hue in degrees:

  | Part | Sun, plan hour 9 | Flat light, plan hour 13 |
  |---|---|---|
  | Panes, southern two thirds of the front | 33 to 34, 16, 227 | 31 to 32, 16, 228 to 229 |
  | Panes, northern third | 34 to 35, 11 to 12, 227 to 231 | 33, 12, 230 to 232 |
  | Bands at 12 and 15 degrees, southern two thirds | 56 to 58, 10 to 11 | 40, 13 (15 degrees only) |
  | Bands at 60 degrees, southern two thirds | 44, 13 | 34, 15 |
  | Core | 42, 4 | 18, 4 |
  | Podium's front; its north side in shade | 33, 3 to 4; 10, 3 to 4 | 9 to 10, 3 to 4; 9 to 10, 3 to 4 |

  Close up in the sun the slate measures 37 to 40, its lightest sheets 42 to 46, frame metal 41, columns 58 to 60. The slab's deck is 66 from the air and 73 from straight above.

- **Only a pane's share of the reflection tells it from its neighbour, not its paint.** Nine tenths of a pane is reflected sky: paint 3 L\* apart gave a deviation of 0.03 over 17 panes, shares from 0.80 to 1.0 give 0.9 to 1.5. The photo has 1.4 to 1.7.
- **At 60 degrees and plan hour 13 the bands stand 3.0 L\* over the panes** on the southern two thirds of the front, just what was asked, and 4.5 on the northern third. A band is a pixel high there and its two bars take part of it, so on some floors one pixel column in nine has less than 1. In the sun of the morning they stand 11 over and read as even lines.
- **At night, 22:00, from the cab at 12 degrees,** night darkening off, then on:

  | Part | Off | On |
  |---|---|---|
  | Unlit panes | 9 | 5 |
  | Bands | 20 | 10 |
  | Core; podium | 17; 7 | 6; 3 |
  | Lit rooms, upper quarter | 56 | 55 |
  | Box and lower row, upper quarter | 45 | 44 |
  | Entrance, upper quarter | 49 | 49 |
  | Terminal's hall in the same still | 70 to 78 | 70 to 77 |

  Walls stay at C\* 5 or less. An unlit room beside a lit one is as dark as the others: only the pixels on its very edge are lighter.

- **At 60 degrees the rooms are points of L\* 34 to 45,** the brightest 52, the box 29 and the lower row 30 in the middle.
- **The sun makes a bright patch on the glass:** from the drive in the morning, up to L\* 91, and on the south end late in the afternoon. The real glass mirrors the sun too.

### Still open

- **The night is chosen, not sourced:** no photo or film shows the hotel lit.
- **From an eye level with the deck, as in still 9 from behind, faint dashes are left** in the top panel, about half of what there were, and a few dark ones stand beside them. A strip wider than 4 m would cut into the solar fields.
- **From the west, 16 m over the rim, there are more dashes than before the strip:** see "Dashes and specks".
- **The window in the grey wall ends where the photo ends,** at s 22.8. How far it really runs is unknown.

## Boarding Areas G and A

Both built by `scripts/scenery/ksfo/boarding_areas.py` from their [brief](briefs/ksfo-boarding-areas-g-a.md), out of two tables, `AREA_A` and `AREA_G`. The shape, the walls with their pictures and paints, and the night are done, and so are the eight changes of the art review. Four pictures, the same in both files: the piers' panels, the blocks' panels, one sheet with every kind of glass, and that glass's light.

| | A | G |
|---|---|---|
| Triangles; megabytes; materials; images | 11,946; 0.64; 9; 4 | 14,116; 0.72; 9; 4 |
| Building with all roofs and walls | 7,682 | 8,440 |
| Columns; floors | 3,652; 472 | 4,868; 524 |
| Houses, hoods, plant on the main roof | 64; 0; 76 | 112; 108; 64 |

`--prove` builds sixteen known faults and shows that the gate named beside each fails.

### Measuring the real piers

- **Compare every small part with a photo, also where the brief has a number.** The brief had one hood along every bridge box. The photos of 2018 and 2025 show 7 m of it on G, at another end of each box, and none on A. The scan, cut in steps of 1 m along each box and 0.25 m across it, then gave all places at once, and showed that A's boxes have an upper part 1 m higher than the brief's flat top.
- **A median over a box hides its shape.** 9.75 m was the mean of a rim at 10.75, a roof falling from 10.4 to 9.3 and a ledge at 9.15. Cut a scan across a part before giving it one height.
- **A camera solved on one wall holds on that wall.** In still 2 G's near wall fits within 0.2 m, while its far rim, 38 m behind, stands 1.0 m too high and the second oval's far rim 0.6 m. The other side's photo has both rims in place, so the model is right.
- **The manifest's six decimals move a model by up to 0.05 m.** A's zero lies 0.026 m toward the terminal, more than the 0.02 m its strip was to stand off. Work a seam out from the manifest's numbers, not from the frame.
- **The ovals' arcs hold to their ends.** The half widths first noted there were up to 1 m too wide.
- **Test a box on a curved roof at its corners.** Two of G's boxes stuck out of their ovals.
- **Ask the scan whether a window is one.** The step wall's twelve "windows" send 12 to 29 returns back each, and the white wall between two sends 0 to 4: they are closed panels, 0.15 m behind it. The departing flight's photo has them as grey-brown as the closed panels of the end walls. A wall under an eave sends nothing back, glass or not: only a photo answers there. So A's glass storey was built as one band of glass, while the departing flight's photo has 12 m of closed panel in it.
- **Compare a closed panel with the wall beside it in the photo taken from the cab's side.** The same panels were cream in the sun of 2018 and grey in 2025.
- **Look at every window of a family by itself, too.** Five of the piers' small windows have a teal panel behind the glass and the others are dark: `Modules.shut` names them.
- **Compare each wall of a family by itself.** G's two walls differ: on the airfield side a teal row in the first and the last module of a bay and three thin level bars, on the other side no teal and five. A has the teal row and five bars.
- **Measure a bar by its light, not by its edges.** At 5 to 8 pixels a metre a bar has no edges. The light it adds over the glass beside it, divided by the light of the wall, is its width: 0.20 m for the bays' level bars, as in the brief, but 0.12 m upright and 0.14 to 0.22 m level in the blocks, where the brief had 0.08.

### Building it

- **One plan for all roofs, one closed shape** (from Terminal 1): walls stand where neighbours differ in height, and the open storey is cut out of the underside by zones. A zone's outline must pass through the corner of the wall's line, or two feet of unlike height leave open edges.
- **A roof behind rims of a convex outline is cut by half planes:** each place belongs to its nearest side. Insetting the outline instead breaks where short pieces of an arc vanish.
- **Rounding turns thin triangles over.** Cut the rounded places into triangles again until none is, and tell a sliver by its height over its longest side, not by its area: a long one of 0.1 mm passed the area test and stopped the build.
- **What stands at a floor's edge is cut by it.** The square columns stood 5 cm before the dark floor's front and reached the ground over their whole width. Made round, only their foremost strip did, and a stub hung under each one in the apron stills. The floor now begins at the columns' middle (`FLOOR_FROM`). No gate sees it.
- **The mirror is one line:** points and faces turn in `Shell.solid` only.
- **A fall of 0.07 is right for aircraft and wrong for the cab** at the blocks' east ends, where it looks down by 0.09 to 0.12 a metre.
- **Draw each kind of pane once and let the wall repeat and mirror it.** `DRAWINGS` has one piece for each kind, in metres; `glass` lays it between two places on the wall, and the higher one first mirrors it. A bay without a teal row takes other rows of the same piece (`Part.rows`), so it needs no drawing of its own.
- **A sunk pane at 45 degrees stands aside of its opening.** Its places on the picture are counted along t, and 0.10 m behind the wall they have moved by 0.07 m. Without that shift every upright bar of the blocks stood beside its place, and gate 15 read glass where a bar belongs.
- **A picture wrapped at 45 degrees needs its own length.** Counted along s or t, a panel comes out 1.41 times too long; the blocks and the plant on their roof count along u and v.
- **Let a face without a place on its picture stop the build.** It would show one spot of the tile, in whatever colour that has.

### Seen in the app

- **An edge draws dashes, not a face.** Gate 8 asks only where a face begins hidden behind a wall. The places it names were looked at in stills at 15 degrees. From the cab none draws a dash.

  From 1 km at h 60 one does, faintly, at the far end of G's third oval: see below. From h 5 the map's own pier hides G's first oval and block, so those places were not judged.
- **A sill that falls outward is a dotted line.** Under A's bays the sunlit sill, 0.15 m deep, was under half a pixel high at 15 degrees and stood as a row of pale dots along the foot of the glass and on the grey bands. It now falls inward by 0.5 a metre (`SILL_DIP`), more than the cab looks down on the long walls, and the row is gone. The gate does not look at faces narrower than 0.2 m: only the still showed it.
- **A dark tone does not cure a pale line seen at a small angle; a matt paint does.** The ledge under the band of A's bridge boxes at tone 0.25, and the sills of the step wall at 0.35, still drew pale lines from the cab at 15 degrees: at that angle a wall's paint mirrors the bright sky, whatever its own colour. As `dark_gap` the ledge is the photo's dark joint, and as the step roof's matt paint the sills show no mark.
- **One mark at the far end of G's third oval is left,** from 1 km at h 60 and 15 degrees: 4 pixels wide and one high, where the oval's roof ends in the dark box. The one at the box's foot is gone since the pier's roof falls on to 18.38 (`G_DECK`), and the rims across the ovals' ends have the roof's paint, which does not glint. The cab sees neither.
- **The joint to Terminal 1 is closed** from three sides and from the cab. Its roof runs under this link's rim.
- **Ground at both origins:** A -29.37 and -29.51, G -29.72 and -29.36 to -29.44 with flattening on and off, as in the brief.

### Paints in the app

L\* and C\*, medians of one surface, late September, night darkening off, terrain flattening on.

| Paint | In sun | In shade | Brief, sun; shade |
|---|---|---|---|
| `white_panel`, east ends; G's step wall | 56, 1 at 10:00; 71, 1 | 40, 3 | 56 to 60, 70 to 74; 38 to 42 |
| the same at 17:00, west ends | 81, 1 | | |
| Pier walls, ovals | 59 to 60, 3 at 10:00 | 33, 6 | 58 to 63; 31 to 35, under 6 |
| Roofs of piers and ovals | 62 to 64, 2 | sun on the horizon 43 to 45 | 60 to 66, under 5 |
| Ribbed ends of the ovals | 45 to 46, 4; seen along them 57 | 24, 6 | 44 to 50; 23 to 29 |
| Bridge boxes | 55, 1 | 30, 4 | 53 to 58; 28 to 32 |
| Bay glass, from the front; along G's wall from the cab | 19 to 20, 7 | 16 to 17, 6; 29 to 30, 5 | 15 to 24; up to 31 |
| Bay's teal row | 40, 15 | 25 to 26, 10 | 36 to 48 |
| Block's dark panes; teal rows | 16, 6; **35, 14** | 15, 6; 27, 11 | 15 to 24; 33 to 46, 51 at 17:00, 11 to 16 |
| Closed panels: east ends; step wall | 44, 1 at 10:00; 53, 1 | | 41 to 46; 48 to 53, C\* under 4 |
| Teal windows: A at 17:00; G on a June morning at 8:00 | 47 to 48, 13 to 14; 36, 14 | G 26, 11 | 34 to 48, 10 to 16 |
| Walkway joint | | 25, 3 | 0.55 to 0.85 of the pier wall's light |
| Open storey | 9 | 4 to 15 | under 20 |

- **The blocks' teal is 35 on the east ends at 10:00** and 51 on the west ends at 17:00. Beside its white wall it has the photo's share of the light, so the paint stays and the brief's range was widened.
- **Beside the neighbours:** in one still at 10:00 the block's white is 56 and the International Terminal's 58, facing the same way. In shade the pier's wall is 31 beside Terminal 1's 34, and the bays' glass 16 beside its 15 to 20.
- With the sun on the horizon the step wall reaches 83 and the west walls 81 at 17:00. Both are upright. On a June noon the roofs of piers and ovals reach 68, the step roof 49.

### The night

**The bays, high strips and pier ends are as bright as the main hall, by the owner's ruling of 28 December 2026:** `BAY_LIGHT` 0.75. He chose it from one picture with the levels side by side in the app; the brief and the modeller had recommended a little under Terminal 1. One module in seven has 0.48 (`DIM_PART`).

- **How it is built.** `DRAWINGS` gives each kind of pane its light at a storey's head, the light's colour and where a storey begins; `draw_light` draws the glass sheet's pieces once more with it, bars dark and teal rows dark or at a third. `PAGE_LIGHT` has one page for dark panes, one for lit and one for dim ones, and `place_light` gives the file the scale and shift. `WALL_GLOW` holds the two paints that glow evenly.
- **Give the picture of the light sides that are powers of two.** CesiumJS stretches any other to the next one (`GltfTextureLoader.js`): three pages of 512 rows would be blurred up to 2,048 and take no less memory. The fourth page is dark, beside the dark first one.
- **One material cannot be lit and dark.** `pier_lit` and `pier_panel` are one paint by day, the first with the masts' light. A flush part of a lit wall takes the wall's own: the grey bands in A's bays were `pier_panel` once and read as dark holes, L\* 23 beside 34.
- **Every pane of the blocks and of the glass storey is a cell of its own,** so that dark panes stand in runs of one and two between three to eight lit ones, and the storey's dark end is 12 m long. It cost 688 and 848 triangles.
- **By day nothing glows:** 46 of 47 day stills are the same as before the light was in the files, but for at most 46 pixels in one of them. In the last, the map behind the piers had other light.

**A level is a different L\* in every view. Say from where a brief's number was read.** The brief expected L\* 54 for 0.55 and 61 for 0.75, from a trial seen at 60 degrees. At 15 degrees and from the apron the same bays came out 8 to 11 higher, so that "a little under Terminal 1" was 3 over it. Bars and panes mix once a pane is about ten pixels high. Compare with the neighbour's glass in one still, at the same patch size, before a level is called brighter or darker.

L\* of a whole bay's panes, night darkening off; Terminal 1's glass has 57 to 60 in the still from 1 km:

| Level | Cab, 60 degrees | Cab, 15 degrees | Apron, 130 m | From 1 km, 15 degrees |
|---|---|---|---|---|
| 0.35 | | 51 | 51 | |
| 0.45 | 50 | 57 | 57 | 55 to 57 |
| 0.55 | 55 | 63 | 63 | 60 to 63 |
| **0.75** | **64** | **70 to 73** | **72** | **69 to 72** |

Along G's wall, seen at 10 degrees, 0.75 comes out at 54 to 55 from the cab.

L\* and C\* at 22:00, night darkening off, then on:

| Part | Off | On | Brief, off; on |
|---|---|---|---|
| Bays; dim module; high strip, from the cab at 15 degrees | 70 to 73, 13; 60, 11; 68, 12 | the same | 72 to 75, C\* under 14 |
| Hall, from the cab; behind the bays in the apron still | 75, 13; 68, 12 | 74, 13; 67, 12 | bays within 5 of it |
| Small windows; dark ones | 46 to 48, 10; 5, 5 | 45 to 48, 10; 3, 3 | 44 to 50 |
| Glass storey | 48, 10; at 60 degrees 46 | 48, 11 | 44 to 50 |
| Blocks' windows: glass; teal rows | 53, 6; 39, 6 | 53, 6; 35, 5 | 50 to 55 |
| Pier walls with A's grey bands; along G's wall | 33 to 34, 0 to 1; 31 | 23, 1; 21 | 33 to 37; 22 to 26 |
| Closed panels of the blocks: east ends; step wall | 23, 2; not measured | 9, 2; 7, 1 | |
| The strip's foot | 5, 5 | 3, 3 | 0 light |
| Blocks' white walls; the International Terminal's beside them | 34, 1; 34, 1 | 15 to 16, 2; 15, 2 | 32 to 36; 14 to 18 |
| Bridge boxes; the walkway joint | 28, 2; 26, 2 | 17, 2; not measured | 26 to 32; 14 to 20 |
| Ovals; roofs | 23; 26, 5 | 9; 12, 5 | |

- **At dusk, with the sun just down, the glass storey and the small windows pass through brown** while the lights fade in, as Terminal 1's do: a dim warm light loses its lowest channel first.
- **At 0.75 no pane clips and no bar is lost** at 15 degrees. At 60 degrees the bars between modules and the heavy level ones hold, and the thin ones fade, as by day.
- **Glass storey, small windows and blocks' windows stand far under the bays and the hall,** in the right order. The art review took their built values into the brief's ranges, all read at 15 degrees.

### Still open

- `DASHES_LEFT` names corners the dash gate finds and a still has cleared. A new roof edge there needs a new still.
- **The end panels of the ovals are plain,** as in the photo of 2025; only A's louvred ones have uprights.
- **From 150 m west and 30 m up the rim of Block A's low west roof is a dotted line.** Its level top is half a pixel high there. The cab and aircraft do not see it.
- **The level tops of the screen on the main roof,** 0.6 m wide, show as a few faint pieces from 60 m up at 1 km.
- A strip of the satellite picture's roofs and jet bridges lies pale on the ground beside Block G's outer wall.

## Terminal 2

Built by `scripts/scenery/ksfo/terminal_2.py` from its [brief](briefs/ksfo-terminal-2.md). **It is finished,** by day and at night. 21,296 triangles, 1.09 MB, 11 materials, 5 images. It is one closed shape, three dark floors and the letters over the kerb.

| Part | Triangles | | Part | Triangles |
|---|---|---|---|---|
| Open storeys of the pier | 4,340 | | Kerb: canopy, arms, ledge, slab, columns | 2,015 |
| Head with folded roof and drums | 3,365 | | North corner, link and corridor | 1,444 |
| Airfield block and terraces | 2,969 | | Pier, neck and boxes | 1,412 |
| Hall, side roofs, wings, courts, yards | 2,308 | | The name over the kerb | 1,212 |
| Walkway, strip, low end, high strip | 2,231 | | | |

`--break origin,drums,round,sheet,panels,glow` builds known faults, one name a run, and shows that gates 8, 9, 7, 6, 10 and 17 fail.

### Measuring the real building

- **Draw the scan as a picture under the brief's outlines.** It showed that the folded roof's outer slopes run on behind the ridge to a straight edge from u 16.5, v 197 to u 35.5, v 218, and that the last 2.2 m of the turned box beside it lie at 13.4 m, not 16.
- **How far the model lies from the photos,** its visible edges drawn over them:

| Still | Near end | Far end |
|---|---|---|
| 2, 5, 6 | 1 to 3 pixels | 3 to 8 pixels |
| 3 | 1 at the south tip and drum | **22 at the folded roof, 45 at the north drum:** use it for the south half only |
| 4 | 1 to 2 at the north tip | 6 at the drum, 15 at the folded roof's south end |
| 8 | **8 to 10 pixels everywhere, 5 m,** always the same way | the same |

- **Still 8's camera is off by that much;** the brief says 2 pixels. The shape fits when the picture is shifted.
- **Look under the building before believing a word for its legs.** "V struts" stood in the brief; enlarged nine times, stills 3 and 4 show two struts that lean from one head outward to the ground, by turns with single columns, a leg every one and a half panels of the wall over them. Panel joints in the same picture gave the scale and the pitch without the camera.
- **A roof's edge with glass under it may be an overhang.** The middle sheet's side reads as a step from far away. The film shows its underside, so the glass stands 2 m behind the edge, and the triangle comes from the slope of the lower roof before it.
- **A wall that looks glazed to its corner is:** at the tips and the bends of the head's front the glass runs on round the corner behind one thin bar.
- **Two frames give a depth without trusting either camera.** Lay both onto the plane of an edge whose ends are known, here the folded roof's front at v 231.2, and correct each by those ends. What lies deeper then moves between the frames: the glass's end posts by 2.71 and 2.61 m for eyes 112 m apart, so it stands 3.82 and 3.67 m behind, not the 2.0 m that had been estimated. The letters came out 0.15 m behind the glass.
- **The same two frames give the bars:** 14 panes of 1.71 m, a level bar at 12.80 in all and one at 13.77 in six of them, the same six in both. The brief had the lower one at 12.6.
- **Enlarge the photo of a front before drawing its joints.** On the kerb every joint stands 0.65 m over the next, half a pane's height, where the brief had 1.15 m. The terminal's name turned out to be eight bold letters and a white disc in which the 2 is cut out.
- **Draw letters over the photo made level.** Four joints of the wall behind them, two uprights far apart, give the picture's slant; stretched until a disc is round, it takes outlines drawn from a table of widths, strokes and gaps. All eight letters fell within 0.03 of the capital's height of the photo at the first try. Compare the front faces only: the lit sides make every stroke look wider.

### Building it

- **Let what hangs before a wall be part of the plan.** Ledge, canopy, arms and pavement slab are masses with an underside, and the columns and the dark wall under the slab stand below them. Nothing ends inside anything, so no hidden face or slit was left to find. The recess of the front is an outline with a step in it, and the wall over it a mass that hangs.
- **An arm may not end on a sunk pane:** the wall is cut into pieces there and the pane no longer fits. It ends on a post.
- **Kerb and wings meet at 45 degrees and end at a wall almost in line with them.** Slab and floor stop 0.10 m short of the wings' ends, or they leave slivers that rounding turns over.
- **One picture for ribs, seams and blades:** each is a column of the sheet that runs on upward, and whatever is to repeat is laid along that direction.
- **Give a paint its own picture by giving it a material that has none.** The kerb's panels need other joints than the pier's. They took over the material `slate`, whose base is now the kerb's pale blue-grey; slate is a tone of it.
- **Eight letters are quicker drawn than bent out of a font.** `letter_shapes` has their outlines from straight sides and parts of ellipses, in capitals' heights; Blender's own font, made bolder, stayed a different typeface and needed 160 triangles more. A hole runs the other way round (`winding`).
- **Let the panels keep step with the glass.** `bars_along` counts a wall's joints from a bar of its longest pane, so every second bar has a joint over it.
- **Let the highest strip win.** Behind each side of an outline lies its own strip of roof, as deep as its edge asks. Where two cross, the plan is cut along that line and the higher one counts (`strips`, `crossing`). Stubs of 6 m and sides of 1.5 m then work with falls 7.75 m deep, which mitred strips cannot do.
- **Give the plan layers.** Over every triangle it holds a list of what is solid, from low to high. What hangs in the air (walkways, the folded roof's front edge) is a mass with an underside, and a wall stands wherever the lists of two neighbours differ. Overhangs then need no shape of their own, and nothing lies inside anything.
- **An underside may be any function of the place,** such as the distance to the outer wall, since each corner is worked out once.
- **Draw no line under a higher roof.** `_lines` cuts each mass's lines at the outlines before it and drops what they cover: 7,000 triangles for the whole terminal.
- **Two blocks that touch in one upright edge are an open edge to the check.** Let one run on a little under the other.
- **Take a joint from the neighbour's manifest entry.** `by_north_wall`, `by_east_wall` and `by_terminal_1` move the brief's points onto lines 0.02 m before the tower's walls and to Terminal 1's own u. The gaps came out at 0.020 to 0.021 m.
- **A deck that is not level begins too near behind an upright rim 0.4 m wide.** There the rim is 0.62 m wide (kind B).
- **Let columns belong to the building's shape.** The underside is triangulated on its own; a column is a square in it that goes down to the ground, a brace fits into a hole of its own outline. Then no column has a head hidden in what it carries, and nothing can float.
- **Two glass walls that meet share the mitred corner** (`round_corner`). Cuts that a roof makes in the wall near such a corner have to move with it, or a pane folds over itself (`TURN_REACH`).
- **Rails and uprights go into the plan too.** As squares 0.12 m wide, flush with the terrace's edge, they need no face inside one another.
- **A slanting edge keeps no rows for the darkening at the ground.** Corners rounded to 0.1 mm there lie too far off the line to be found again, and edges stay open.
- **Judge grey stages in a tinted copy.** A copy of the GLB with the brief's base colours in its materials, rendered with `--no-build --draft --out` another folder, shows glass and panels long before the paints.

### Seen in the app

- **No dash from the cab** at 60 and 15 degrees, terrain flattening on and off.
- **A thin pale bar on dark glass vanishes in shade.** At `#9EA3A6` and 0.07 m the head's bars added the light of 0.004 m of wall, where the film has 0.03 to 0.07. A bar under a pixel wide is mixed with its glass first, and the tone curve then takes the mixture down to the glass's own light. At `#D3D4D0` they add 0.02 m, half of what the film shows; they are `#E4E5E3` and 0.09 m wide now.
- **A sill in its wall's paint is a white line under every pane.** Level and half glossy, it mirrors the sky. It is matt and dark now (`SILL`).
- **A low step in a roof stands on it as a dark wedge,** seen from the air. Such steps are shaded nearly as if level (`even`), and so is the pier's whole roof (`EVEN_ROOF`): the steep side behind its far rims was a broken dark line from 60 m up at 1 km.
- **Without terrain flattening the floors clear the ground now,** also under the kerb's slab, where it rises by up to 0.9 m. `ROUGH_GROUND` holds that ground at every 20 m. South of the pier near the walkway it falls by 1.2 m, and the floor's dark front shows below the edge: in `dark_gap` it reads as shade.
- **At 17:00 the sun stands in the kerb's glass** as a white patch some bays wide, as on any glass that faces it.
- **The map's station bridge** ends before the front at u -4.9 to 3.6, and the canopy stops on both sides of it.
- **From the runway the first build had marks, and a ray through each pixel named their faces:** the falls behind the stubs' own side walls, which run along the sight (upright sides cured it); the north corridor, seen 60 degrees off its wall's way, where 0.07 a metre falls by only 0.035 along the sight (kind E falls by 0.12); the kerb wall's top, half a pixel high (it falls by 0.1 now).
- **From 60 m up at 1 km a far rim shows over the near one,** and its level top is a quarter of a pixel high beside a darker step: a broken line along the airfield block. A long fall in place of the upright step made one even band of it, with two single specks left beside it.
- **A fall counts along the sight, not across the wall.** The north tip's front is seen 60 degrees off its own way, so 0.07 a metre fell by 0.03 there and drew a row of dots. Kind E took them away.
- **Two or three faint dots are left on each drum's head** from that eye, where the sight crosses the cone aslant. A cone twice as steep passed the gate for the runway and failed the one for the cab, so it stays; it was not looked at in the app.
- **The head over sunk glass rises inward by 0.15 a metre.** Falling, as at Terminal 1, it is a sliver under a pixel high for eyes in the air; nearly level, for eyes on the taxiway. Either way it was a row of dots along every pane.
- **A long fall of 0.07 holds for eyes that look down by less than 4 degrees.** From 30 m up at 190 m the walls of the long box show faint dots.
- **The ground reads as in the brief,** within 0.01 m at its eleven places with flattening on and off, so `height` stays 0.
- **The satellite picture's white roof** lies on the ground beside and under walkway, corridors and link, up to 5 m wide.
- **The joints hold** with flattening on and off: no gap at the tower, at Terminal 1 or at Terminal 3's office block. None of the seven buildings of the map is left.

### Paints in the app

L\* and C\*, medians of one surface, late September, 14:00 unless an hour is given, night darkening off. The walls toward the airfield are in shade then.

| Paint | In sun | In shade | Brief, sun; shade |
|---|---|---|---|
| `roof_white`; drums' copings from the cab | 73, 1; 66, 4 | | 66 to 78; 34 to 38; copings 62 to 68 |
| `roof_grey` | 52 to 53, 2; from the cab at 15 degrees 52, 2 | | 43 to 53; 15 to 19 |
| Pale walls | 63, 3; seen slantwise from the cab 52, 2 | 31 to 34, 5 to 6 | 60 to 67; 29 to 35 |
| Walkway, strip | | 25, 5: 0.64 of the pier's wall in the same still, 0.65 in the film | 50 to 55; 22 to 27 |
| Low corners | | 28, 5 | 55 to 61; 25 to 30 |
| `metal_dark` | | 15 to 20, 7 | 35 to 42; 13 to 21 |
| `roof_metal`: sheets; upright edge | 58 to 64, 5; 68 toward the sun | 33, 5 | 55 to 66, up to 72; 31 to 35 |
| `drum_metal` | facing the sun 60 to 63; turning away 49 to 55, 3 | 30 to 33, 5 | 60 to 68, 48 to 60; 27 to 33 |
| Louvres, all | 41, 4 on the end part | 21 to 23, 5: half the light of the wall and the drum they stand in | |
| The long box's slots | | 9: 0.14 of their wall's light, 0.18 in the photo | |
| `dark_glass`: head; kerb | | 15, 7; 18, 7 | 14 to 45 |
| `canopy_glass` | 58, 5 | | 50 to 60 |
| Kerb panel | 61, 7; at 17:00 72, 7 | | walls 60 to 67 |
| Slate | 43, 5 at 17:00 | 29 to 31, 7 in the ledge's shadow | 40 to 46; 27 to 31 |
| North corner's foot | | 10, 10 | under 12 |
| `wood` | not seen in sun | 14 to 18, 10 to 11 | 29 to 35, C\* at most 26 |
| `dark_gap` | | 4 to 10, 4 | under 20 |
| Pavement before the kerb | 41, 3 | 14 to 17, 5 to 6 | |
| The name over the kerb | 69, 1; at 17:00 77, 1 | | |

- **The brief's ranges are those of the art review by day.** In shade the first ones were 1 to 3 too low; Terminal 1's wall stands at 31 in the same still.
- **Name the patch before believing a number.** "Grey roofs 63 from the cab" was the pale wall beside the roof, and drums that measured 55 were seen on the side turning away from the sun.
- **Slate has 0.34 of the kerb panel's light** at 17:00, in the photo of June 2025 0.39.
- **No level surface passes L\* 80.**
- **A roof with one tone from rim to rim dissolves into the roof behind it.** Drum top and deck were the same colour to the digit. The pale coping that the photo shows, 0.95 m deep, gave both drums back from the cab, and no dot came of it from 5 and 60 m up at 1 km.
- **Black is seldom right for a louvre or a slot.** In shade the tone curve takes `dark_gap` down to L\* 4 to 6, where the photo has a third of the wall's light. All louvres are the drum's paint with blades now.
- **A bar and the letters behind it need two paints.** In one paint the level bar at 12.80 struck "SAN FRANCISCO" through.

### The night

- **One picture carries all light,** 256 by 1,024 pixels: the glass's four pages, one over the other, and in the rows they leave free drums, edges, canopy and walls (`LIGHT_ROWS`, `draw_light`).
- **Each material may have a scale and a shift of its own into one picture** (`LIGHT_PLACES`, `KHR_texture_transform`). A scale of 0 gives every place of a material one row, so nothing blurs far off. The pictures by day keep their places.
- **A place on the day's picture has room for a second meaning.**

| Material | What tells its light |
|---|---|
| `dark_glass` | whole numbers up the picture: `USUAL`, `WARMER`, `OTHER`, `UNLIT`; `RUNS` cuts a pane where a run ends |
| `panel_grey` | 32 pages eight tile heights apart, each 0.0015 lighter: any level for any wall, also for a darker paint or the darkening at the ground |
| `drum_metal` | how far to the right a place lies in its column of the sheet: it follows the way the wall looks, so the light fades round the drum |
| `roof_metal` | left in its column the sheets, right the lit edges |
| `canopy_glass` | it has no picture by day, so its places are free |

- **Weak light has to be nearly neutral.** 0.12 of the warm light came out orange: its lowest channel is under 0.08, and the tone curve takes nearly all of that off all three. `PALE` (1.0, 0.94, 0.87) under the folded roof measures C\* 1 to 3.
- **It also comes out lighter,** since nothing is taken off it: the terraces' rooms at 0.16 stand at L\* 43, where the warm light had 36.
- **The light worked out in the brief was within 2 L\* of the app** on walls and glass; the airfield block is 3 lighter.
- **By day nothing glows:** the noon still from the cab is the same as the one before the light was in the file, but for 28 pixels of the map.

L\* and C\* at 22:00, night darkening off, then on:

| Part | Off | On | Brief, off; on |
|---|---|---|---|
| Head's glass: cab at 60 degrees; apron; 7b | 59, 12; 59, 12; 58, 11 | 59; 59; 58, 12 | 60 |
| Its warm runs: cab; apron | 52, 22; 53, 22 | 51, 23; 53, 23 | 52 |
| Pier's band, from the taxiway | 63, 12 | 62, 12 | 64 |
| Walkway; strip by the tower, lower storey; upper storey | 57, 11; 57, 12; 26, 2 | 56, 12; 57, 12; 25, 3 | 58; 58; 22 |
| Airfield block's window strip | 57, 12 | 56, 12 | 60 |
| Terraces' glass rooms | 43, 3 | 42, 3 | 36 to 45 |
| Glass under the folded roof; letters behind it | 30 to 32, 1 to 3; 56, 6 | 31, 3, from the cab 18; 48, 8 | 30 |
| Kerb: four rows; shops; wings | 53, 11; 64, 12; 54, 11 | 53, 11; 64, 13; 54, 11 | 54; 66; 54 |
| Pale walls toward the airfield; drums; folded roof's edge | 35, 1; 35, 1; 36, 1 | 23, 1 to 2 | 33 to 36; 22 to 25 |
| Long walls, head toward the cab | 29 to 30, 0 to 1 | 14, 0 to 1 | 29; 13 |
| Walkway's walls | 25 to 26, 0 to 1 | 15, 1 | 25; 15 |
| Airfield block's metal | 17, 1 | 10, 2 | 14; 7 |
| Canopy from below; from above | 78, 12; 34, 3 | not measured | |
| White roofs; grey; folded roof's sheets | 36 to 37, 1 to 2; 20, 5; 28, 2 | 17, 2; 8, 4; 12, 2 | 31, 14; 12, 4 |
| Kerb panel; slate; the name | 26, 5; 7, 6; 32, 1 | 11, 5; 3, 3; 14, 2 | |
| Terrace wood | 14, 16 | 7, 10 | |

- **At dusk nothing turns brown.** With the sun just down the head has L\* 48, C\* 9 and its warm runs 43, 17; a few minutes later 54.
- **A plan that moves the day keeps the hour of the day it is shot.** With September's date set in December every hour came out one later than September's own clock: low sun was at 17.35, sunset at 18.0, and 18.2 was night.
- **Up close the glass's level bars are soft at night,** most on the kerb's wings: the picture of the light has 10 pixels a metre up the wall.
- **Beside Terminal 1:** its wall 36 where this one has 35, in the same still. Its glass there is Boarding Area C's, meant to be dimmer, 49. Its main windows have 57 to 61 in the table of its own chapter, so the head at 58 to 59 and the pier at 63 are within 4.

### Still open

- **The kerb front under its canopy is a guess,** and so are doors, columns and the wings' kerb side: no photo shows them.
- **The wood of the terrace is orange-brown in shade,** as Terminal 1's first wood was.
- **The folded roof's front edge may be 1.4 m deep,** not 1.25: both film frames have 1.36 and 1.40.
- **White strips of the satellite picture** lie under walkway, corridor and link.
- **From the cab the head's roof is one even tone** but for the drums' copings, since its steps are shaded as if level; the art review let it stand.
- **A short dashed line on the pier's north rim** shows from 73 m up at 500 m (still 5, enlarged), not from the cab. Edge E's fall of 0.12 there made it worse: that eye looks down by 0.13 to 0.16, so the deck lay nearly along the sight over 4 m.
- **At night the north side, the kerb, the canopy and the letters are a choice,** since no film shows them.
