# KSMF: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksmf.md), the sizes in each building's brief; what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun and at night, with terrain flattening on and off. It is the present tower, though a new one is planned.

## Control tower

Built by `scripts/scenery/ksmf/tower.py`: about 5,000 triangles, 0.8 MB, 11 materials and the see-through second glass of its cab, 5 images. The base building and the earth bank round it are part of it.

### Measuring the real tower

- **The outline fits both solved photos.** The roof's corners fall about 1 pixel from their places in the photo of October 2026 and 1 to 2 in the FAA assessment's. Along the shaft, the bands and the base building the outline lies on the photo's own edges.
- **On the east side of the photo of October 2026 the cab stands 2 pixels, 0.2 m, outside the model.** On the west side it fits. The brief's numbers are built.
- **The beams under the walkway are shallow.** That photo shows the walkway's lower edge at 37.2 m, as built, and nothing below it. So they end at 37.12 m and 37.09 at the corners; the FAA figure's depth of 37.0 would have shown.
- **The bar in the middle of each side is pale outside.** That photo shows it at L\* 32 to 38 in shade, beside glass at 21, and at 62 to 69 in sun, beside glass at 29. So its outer face has a strip 0.09 m wide in the pale lines' colour between two edges of steel. The corner bars stay dark.
- **The walkway's rail leans outward** by about 0.2 m at its top in the same photo. It is built upright.
- **The app's ground is where the brief has it.** It lies at 7.01 m at the axis with terrain flattening on and at 6.79 m with it off, level within 0.07 m at all six points of the bank's rule. At `height` alone the eye is 40.22 and 40.44 m up; the manifest's `heightAboveGround` of 40.22 holds it at 40.22 m in both.
- **The plan fits NAIP and the lidar.** The back edge is within 0.2 m of every reading of the laser; NAIP has it at -5.6 and -5.95. The west and east edges lie between the two sources, 0.3 to 0.4 m from the lidar's and 0.1 to 0.3 m from NAIP's. The front stands on the laser's outermost returns.
- **The toe fits the kerb.** On the west and south-west it runs along the inner edge of the pale kerb in both NAIP photos, within about 1 m. The stairs cannot be checked: in both photos shadow or lean hides their edges.
- **Look for an edge in the laser's brightness when the heights do not show it.** The earth behind the roof is only 0.1 m higher than the roof, and that step is easily misplaced by a metre. White roofing against soil is a clear step in brightness, 60 to 49 thousand. Two NAIP photos that lean different ways then settle it.
- **NAIP's whites are cut off.** The base roof is within a few steps of the brightest pixel in both years, so its lightness is a lower limit. Concrete, soil and the cab roof lie well below that.

### Building it

- **A five-sided tower needs one helper.** `across` gives any number of points along one side of a level, from its height and its distance to the axis. Shaft, walkway, wall, bands, glass and roof are then strips between two levels, and neighbours share their corners.
- **Cut a slanting band at its drawn joints.** On a side that is wider at the top than at the foot, a joint drawn across two triangles has a kink. The bands are cut into their four panels, and the joints run straight.
- **Do not close a many-sided foot with `flat` when it has points in the middle of its sides.** Rounding makes slivers of them, and 20 edges stay open. Triangles from the middle point leave none.
- **One bar for the eye, three in the model.** A bar on the glass, one over it to the ceiling and one under it, behind the lower band, overlap when seen from the axis. The lower one is nearer, so it is made narrower by the same part. Keep them 2 cm apart, or their sides lie in one plane. Give the inner faces of all three the same level normal: the bar on the glass leans, and lit by its own slope it stood off the lower one at the sill.
- **The three bars are one from the axis only.** With the eye 0.25 m to the side they come apart into three stepped pieces, and the lower one's head shows in the middle of the view. Move the eye and the bars have to be aimed again.
- **The default view keeps the eye on the axis and turns between two bars.** The manifest's heading is 2, since 27.5 looks straight at the bar at 28. From the axis that bar hides the threshold of runway 17L and its first 120 m at every heading. With the eye 0.25 m toward bearing 118 the threshold is clear, but the bars come apart.
- **Open the roof under a box that stands on it.** The level roof inside the box lies close behind its walls. Under each box it falls into a steep pit instead.
- **A bank is a table, a toe and folds.** The heights and the toe go into one triangulation. The lines beside the stairs are given as edges, so that the bank follows the steps. Smooth normals make 4 m squares look like earth, and the whole bank takes about 460 triangles.
- **Check the steepness where the toe passes close to a point of the table.** Two spots came out over 45 degrees. Moving three heights by 0.1 to 0.2 m cured them, inside the brief's 0.25 m.

### Seen in the app

- **The dashes through a wall come from the app's 4x anti-aliasing.** With `msaaSamples` at 1 every dash on beam and bands was gone; the depth buffer's kind made no difference. At the front edge of a face seen nearly edge-on, a pixel takes a depth from beyond the edge, up to some metres nearer than the face.
- **So the distance behind the wall is only half of it.** What counts is the pixel's size divided by the angle between the face and the line of sight. From 300 m and 5 m up, at a 15 degree field of view, that is 8 m a pixel: a roof 0.65 m behind the beam and one 2 m behind a block both showed.
- **Turn the edge away from the viewer.** The base roof rises 0.24 m toward the front beam, in two steps: 0.9 degrees over 6.5 m for eyes at its own height, 5 degrees over the last 1.5 m for eyes 40 m up at 1 km. A slope near the angle of sight makes the dashes worse, as a first try at 2.6 degrees did.
- **Not every pale line is a fault.** From 40 m up a line crosses each raised block. It is the block's own top, seen edge-on, with the wall of the other block behind it in the same colour. It stays with anti-aliasing off.
- **The colours came out as worked out.** At noon the shaft measures L\* 57 to 58 and C\* 9 in sun, the red bands 40 to 41 and C\* 20, the cab glass 8 to 12.
- **The recess reads as one band.** Glass with reflection 1 and roughness 0.60 stands 1 to 2 L\* over the dark wall beside it, in shade and in low sun, from 40 and from 100 m.
- **Steel needed a little less light.** A first paint of `#665852` measured L\* 29 on the bars in sun, against a limit of 28. `#635753` is built and measures 25 to 28.
- **The bank follows the sun and the picture beside it does not.** With the sun under 10 degrees the satellite picture keeps its noon tone, and the bank is 15 to 17 L\* darker. No paint cures noon and evening both.
- **Light a bank as if it sloped half as much.** Its normals lie halfway between the slope's own and upright. That brings its sides closer together, and it lowers the sunny one, so the paint went up with it, from `#C8BEB4` to `#DDD3C8`. At noon every side is then within 7 L\* of the soil beside it: west 60 to 61 beside 62 to 67, south 65 beside 66, east 59 beside a road at 59.
- **Soft noise shows far less on the screen than its numbers say.** Amplitudes of 0.07 and 0.05 in `draw_earth` gave a standard deviation of 1 L\*, and 0.18 and 0.13 give 2.3 to 2.6, like the soil in the satellite picture. No repeat was seen from above or at 300 m.
- **The two sky colours of the app are 6 to 7 L\* apart on level faces.** The base roof measures 65 under the warm one and 72 under the blue one, and the bank 5 to 7 more under the blue. A range of 5 L\* cannot be met under both.
- **Darken what hangs under a deck.** The app casts no shadow of the walkway on its beams, so their sides stood out pale in the sun, L\* 33 on a shaft of 24. A shade of 0.6 brings them to the shaft's tone.
- **Move the camera by part of a pixel to look for flicker.** At 1 km and 10 degrees wide 1 m is 11 whole pixels, so the two stills show the same raster twice. A third one 0.5 m off shows what crawls.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Shaft tile, colour and relief | `shaft_concrete` alone | Half a side by one course: level joint at the foot, upright joint at the edge, faint boards. The lowest course is stretched to the skirt |
| Sheet, colour and light | `cab_glass`, `base_glass` | The cab's ramp, laid on its side, the lit bay and plain glass |
| Sheet, colour only | `base_concrete`, `red_band`, `dark_gap` | Long rows that wrap from left to right: beam, blocks, both bands, set-back wall. Plain spots for the rest |
| Earth tile, colour | `bank_earth` alone | Soft mottling, 8 m |
| None | `steel_brown`, `matt_top`, `pale_box`, `obstruction_light` | One colour each; `matt_top` has its two tones in vertex colour |

### Should the terrain gain a bank

Measure the ground at the six points in the brief before each new release of the terrain. If the bank's points stand over 0.3 m higher than the car parks, set `BANK = False` at the top of the script and follow the brief's rule. Never ship both.

### Still open

- **A few dashes are left on the upper red band** from 1 km off and 40 m up: the roof deck falls to its middle, and its far half faces that viewer. They stay in their places on the band when the camera moves 0.5 or 1 m sideways, and at 60 degrees wide none is seen. A row of single dots also stays on the beam's west end at 300 m on bearing 215.
- **Without the tower cab, as in an inset window, the bars end about 23 degrees under the horizon,** where the ground shows through the undrawn wall.
- **At night the shaft's courses differ slightly in hue,** olive beside brown: so dark a colour has only a few steps on the screen.
- **The bank's sides differ under the blue sky colour.** There the south side stands 5 L\* over the soil at its toe and 9 over the darker soil farther off.
- **The base roof is one plain tone,** where NAIP shows grey repair strips and stains.
- **Bushes, stair rails and lamp posts are left out,** as the brief has it, so the bank looks barer than the real one.

## Tower cab

Finished after its [brief](briefs/ksmf-cab.md) and installed as `cab.glb`, with Sacramento at version 1.2.0; the tower has its [second glass](#our-tower-for-the-cab). Built by `scripts/scenery/ksmf/cab_cut.py` and `scripts/scenery/ksmf/cab.py`; [the guide](README.md#bringing-in-another-authors-tower-cab) says how a cab is brought in, and the pages of [Oakland](koak.md#tower-cab) and [San Jose](ksjc.md#tower-cab) hold what the first two taught. Tower cab by DN.

### What stands

- **Built anew:** board, sill, ceiling with its closing strip, the floor under the stair, the plates round the sink's hole, the post and collar of each chair, and every device: the fifteen monitors with their housings but the clearance screen's, all keyboards but the computer's, voice panels, speakers and knob plates, both radios, strip printer, fire alarm, both fans, the cords of the pink handsets.
- **DN's, cut to their budget:** chairs, sink, coffee machine, one telephone and one pink handset that each stand twice, the black handset, extinguisher, the computer keyboard and its mouse, the holder behind the printer.
- **Built anew, on the consoles and in their front edges:** runway lights panel, radar knob panel in its black frame, visual ranges, clocks, wind displays, broadcast units with their switch, recorder, landing system, fire panel, silver box, ribbed trays, dark board, jack strips, pink labels and every plain plate. Then toaster oven, cooktop, clipboard and papers. None bears a letter or a maker's name.
- **DN's as the cut left them:** clearance screen, copier, binders, defibrillator's box, the two stone plates with a slot on bearings 28 and 316, and the drawer lock and keyhole beside the trays, which are part of the room.
- **`GROUPS` in `cab_cut.py` holds every group,** and `REPLACED` what of them goes before one looks what can be seen: whole groups, or one thing of a group by the number of its box. A group that is built anew gets its line there, or it stands in the room twice. `JOINED` names what is one piece with the room in the file: plates, fire panel, lights screen, papers, one broadcast unit, the recorder, the defibrillator.
- **One table says where a device stands,** and its builder, its foot, its near still and gate 13 all read it: `MONITORS`, `VOICES`, `SPEAKERS`, `RADIOS`, `TELEPHONES`, `HANDSETS`, `FANS` and the keyboards' tables in `cab.py`, and for the panels `PANELS`, `WINDS`, `CLOCKS`, `JACKS`, `PINKS`, `TRAYS`, `PLATES`, `FIRE`, `SILVER`, `BOARD_PLATE` and `PAPERS`. `HOUSINGS` holds the sizes of all flat monitors.
- **Only the third chair moves in `cab_cut.py`.** Fans and radios are built where they belong.
- **The stills and gate 22 read the installed tower,** with its second glass and its bars behind the lining. `--tower` names another, which has to lie in the folder of `--out` to reach the builder.

### Pictures, paint and light

- **`cab_cut.py` writes `cab-photos.npz` beside the cut:** the eight kept photos. `PHOTOS` says which part of each is used and what is painted over. `READ` in `cab.py` is the list that gate 15 holds them against, and `PHOTO_OF` says which panel each belongs to.
- **`PLACES` says where each picture lies in its sheet.** Drawing, texture corners and gates all read that one table. The runway lights have the place `runway lights`, since `lights` is the image of a monitor.
- **`FACES` holds size, raised keys and knobs of each panel with a photo.** Laid over the photos, every key and knob covers its own picture.
- **A panel is 1 mm larger than DN's on every side,** `HOLE_PAST`, and its picture is stretched with it.
- **Drawn in `cab.py`:** radar map, surface radar, weather, the four empty camera scenes, the landing system's front, both papers, the radar keys and the wood. All else comes from `common/cab_screens.py` with Sacramento's words, runways and paints.
- **The digits of both landing systems and the name on the information screen are written over the shared drawing.** The shared functions draw one pair of digits, and write a name at one width, too wide for "SACRAMENTO ATCT".
- **`paper` keeps the papers' pictures in shape:** a sheet higher than wide shows its picture turned, a very wide one shows it twice, side by side.
- **`level_planes` cuts each large plane of the wood and of the stair's walls along a square grid,** slopes in steps of 0.07 m, all else of 0.21. All grids start at the cab's axis. The desks round the room fall into one sheet for each side of the tower, the middle desk into one of its own. The caps of the stair's parapets keep DN's faces.
- **`grained` lays the wood:** upright on fronts, along the edge on slopes and desks, along the middle desk's front, and round the stair on the caps, piece by piece.
- **`shade` darkens the wood as if the groups named in `FLAT` were not there.** Everything else gets the shared corner shading.
- **`MIDDLE_FRONT`, `CRACK` and `SEAM` close three of DN's seams.** The first is one black sheet for the front of the middle desk's console, in place of a front with a white slot and thin faces round two screws. The second holds both edges of the crack between the two consoles in the corner on 352, over which three strips lie.
- **The third is the seam across the slope of bearing 244, where one console stands 1.8 mm lower than the other:** a strip level with the higher one and its side down to the lower.
- **`inside_a_board` drops what lies hidden inside desks and caps** and would show as dots in the app: the wooden faces at the foot of each board, and the side of the parapet's wall in its cap.
- **`BOARD_PAINT` paints board and lip,** apart from `CONSOLE`, which also paints housings.
- **`MACHINE` paints the white of copier and binders,** in place of `WHITE`: San Jose's copier and binders were the lightest things in the room until they got such a grey.
- **What glows:** the fifteen monitors and `screens`. `cab_paints.json` holds the paints of the painted materials for gate 14.

### Installing it

- **`tower.py --no-build --install` first, then `cab.py --no-build --install`,** each on the GLB that was measured.
- **The cab's position is the tower's own,** six places after the point, since both have one axis. In the app both stand at the same latitude and longitude, the cab 38.460 m over the tower.
- **The airport's other scripts keep their 1.1.0.** The install keeps the higher number, so gate 17 gets the same manifest in every order.
- **`SLOPES` holds every plane that something lies on:** the consoles' slopes and, with `front` in the name, their upright edges. Bearing 28 has three slopes and bearing 316 two that differ by 2 to 4 mm.
- **Two sheets of paper overlap by 1 to 3 mm,** as DN's touch there. Each lies 0.1 mm under the one before it in `PAPERS`.

### What the cut taught

- **Five equal sides need nothing new.** `on_ring`, `half_widths`, `outline` and `gate_place` were held against rings worked out by hand: right to rounding, and a corner 0.03 m outside is found on every side and corner.
- **Do not cut at the board what hangs over it.** The room ends at the board, but the blades of one fan reach 0.22 m past that line high up, where the glass leans out.
- **White lines at the joints of the desks are the bare sides of boards,** which DN painted white under the wood. In the room that white is given the wood's paint; the switch plate beside them is told apart by a box.
- **A corner check alone passes a bar that runs right through the room,** since both its ends lie over and under it. `gate_bars` also cuts the edges at the heights it asks about.
- **A long triangle loses its normals sooner than a short one.** What counts is how narrow it is for its length: at 0.39 m one 0.1 mm wide still failed gate 4. `without_needles` asks for both.
- **Letters that touch nothing are 40,507 triangles,** in any paint, and leaving them out tore nothing.
- **Sun under the kitchen counter is the stills' own.** `common/views.py` makes every face clear from behind, for the sun's light too, and the counter has no underside left. So the noon stills show bright dashes on the shelf and the shadows of binders and coffee pot on the carpet. Counted from both sides, the counter keeps the sun off the whole shelf, and in the app none falls there.
- **Look at a still's own camera first.** A chair's back stood before the brief's eye for the shelf on bearing 145, so it moved.

### What rebuilding taught

- **A device can take its neighbour's parts along.** Groups are sorted by the middle of each piece, so before a group is dropped, print the box, paint and count of its pieces in the device's own axes. That found the eighth jack strip and a speaker counted as part of a telephone.
- **A front that stands 3 mm before its screen hides a strip of the picture** from the eye, which sees the radar on bearing 304 at 60 degrees from the side. 1.5 mm is free.
- **The radar keyboard has no tray here.** The shared builder makes one, and `build_all_radar_keyboards` takes it off again by its paint and moves the ball's plate 17.5 mm aside.
- **A curled cord does not survive the cut.** From 3,225 triangles down to a few hundred it came out as shreds. A tube whose rings are wide and narrow in turn reads as a curled cord for 350.
- **"Hangs over the desk" can mean "hangs inside its console".** The voice panel on bearing 322 needs no foot: its rim lies on the slope, and only its housing hangs in the hollow below.
- **The console's back stands 0.03 to 0.07 m behind the middle of the desk's telephone,** so the block that holds the telephone stands behind that, in the wood's paint.
- **The telephone on bearing 2 lies in a recess of the console.** The steps round it in a still are DN's, not a hole.
- **Two equal things of DN's differ by one turn in space.** Fitted over their corners in the order of the file, the handsets match throughout and the telephones but for a few corners. That gives the copy's place without measuring it.
- **Ask of the finished file what touches what, and shoot fine rays round every screen.** `joined_parts` found the fans' blades hanging 8 mm off their motor, and rays 0.2 mm apart found a slit of sky beside the clearance picture, whose hole in DN's frame is a little askew. No gate and no still had shown either. The bright hairlines round the other screens are the stills' own.
- **DN's office monitors stand with their heads turned on their feet.** The shared foot looks straight ahead, and on bearing 22 it reached 0.13 m over the edge of the middle desk. `OFFICE_FEET` turns each as his stands; he leaves 2 cm of that one over the edge himself.
- **A fan is not the same from every side.** Placed on another bearing its five blades looked right and stood 24 degrees off DN's.
- **Draw the stills in parts,** with `--no-build` after the first. A build with all near stills took 28 minutes on a busy builder, longer than its own time limit.

### What the panels taught

- **DN lets his panels into holes, and a panel dropped from the cut leaves its hole.** Draw all faces of the room in the plane of each slope as a flat picture and lay the new plates over it: what stays open is a hole that nothing covers. That gave the size of an open well beside a plate, and a silver box 3 cm longer than the pieces in its box had shown. Dark patches on the desk were the holes of three sheets of paper that the brief did not name.
- **Then shoot rays along every edge, 0.25 mm apart, straight and from four sides.** A jack strip 4 mm beside its hole and two round corners of the dark board showed that way, and in no still.
- **What stands beside a hole is seen through it.** Once the panels had gone the cut kept 44 more faces, nearly all from inside the consoles, and the room went over its budget. `COVERS` in `cab_cut.py` leaves DN's panels in the drawing of what can be seen, as stand-ins for the new ones, while they are dropped from the cut all the same.
- **Consoles that look alike have slopes of their own.** With the plane of the first console on bearing 28 the panels on the second sank into the wood until only their keys stood out. Fit a plane to the faces under each panel, not to the bearing.
- **A box that takes joined faces has to hold them whole.** Silver box, switch plate and the frame of the lights screen each stuck out of theirs by 1 to 4 cm, and the faces that did stayed in the room under the new device. Ask the new cut for room faces that lie 3 mm to 12 cm over a slope: only the stone plates may be left.
- **A distance from the slope finds a wrong place in a table.** The plate over the dark board lay 32 mm under its slope by the brief's numbers. One coordinate was wrong by 0.145 m.
- **A sheet more than 2 mm over the desk gets a peg,** a white cube at its corner, since `pegs` ties up whatever touches nothing.
- **A block in the wood's paint on a pale plate looks like a hole in the plate.** The switch on bearing 244 is dark for that reason, though DN's is brown.

### What painting taught

- **Draw a plan of all level faces before choosing how the grain runs.** Desks, middle desk and the caps of the stair's parapets lie in one plane, and a rule by plane or by height alone would have mitred the middle desk at the corners of the tower.
- **A white slot in a black front was a face, not a hole.** Drawn flat with the outlines of its triangles, the front also showed why a dark hairline ran to the screw beside it: a fan of faces a millimetre wide. One new sheet cost less than a strip over each.
- **Look for seams in the finished file by plane.** Fill all faces that lie in a slope into a flat picture at 0.5 mm, close it, and what the closing adds is a crack. That found the third seam and showed that no other is left on slopes and fronts. On the desks it also reports every joint that a console's foot covers.
- **Give each field of a divided screen a sheet of its own and paste it in.** Lines then end at the field's edge without being clipped.
- **What is round on a screen 4 by 3 is 4/3 as high as wide in a square picture,** crosses, rings and squares as well as circles.

### Seen in the app

- **The eye stands 40.220 m over the tower's origin with flattening on and off:** 16.769 against -23.451 m on the ellipsoid, and 16.544 against -23.676. The cab goes with it. A point's `heightM` in a stills plan is 15.01 plus its Z with flattening on.
- **Both runways are free along their whole length but for our own posts,** and all ten posts end on the sill, from the eye and from 0.3 m beside it. Terminal B's roofs stand over the sill.
- **A row of dots along an edge means a face ends there from behind.** Three rows came up that no still of Blender's showed: on the cap of the stair, along the counter's front, and from outside on our wall. The first two were hidden faces of the boards; look for wooden faces under a board whose edge lies on its own.
- **The third was the stair's floor,** which ended 3 cm behind our wall. It ends at a half width of 2.40 now, and rays down the stair still meet it.
- **Before a hidden face goes, ask which else lies at its height.** The rail of the iron gate lies at the height of the middle desk's foot and went with it, until the rule asked for wood.
- **A strip over a seam wants the plane and the grain of its neighbour.** Laid slanting from the higher console to the lower, its grain broke and its edge showed as dashes from the eye.
- **No stray shadow lies on the ground** with "Aircraft Shadows Only" on; with it off the tower casts its own.
- **Sill, posts, ceiling and the screens' rims hold steady** in two stills 0.02 m apart: no dashes. The surface radar, 1 m under the eye, shows whole.

Medians of patches at 12:00 and 22:00 in late December under a clear sky, night darkening at 0.7 and off:

| Surface | Noon, L\* | Asked | Night, L\* | Asked | Darkening off |
|---|---|---|---|---|---|
| Wood: desks, slopes, fronts | 19.5 to 32.7, C\* 5 to 15. The counter by the south window 36, C\* 8, from still 9's place; 44 to 66, C\* 2 to 4, from the eye | 16 to 34, C\* at most 28; that counter up to 40, and up to 68 from the eye | 5.3 to 6.8, C\* 7 to 9 | 2 to 10, C\* at most 12 | 6.8 to 7.3 |
| Board | 39 on the north side, 25 to 29 on the east, south and west side | 24 to 40 | 3.9 | 3 to 12 | 5.4 to 5.7 |
| Sill's top | 34 to 40 | 24 to 40 | 4.8 to 5.2 | 3 to 12 | 7.0 |
| Carpet | 13 to 14 | 12 to 26 | 2.9 | 2 to 8 | 3.8 |
| Stair walls | 56 to 58 | 55 to 75 | 15 to 17 | 8 to 20 | 24 |
| Ceiling | 18; the closing strip 20 | 8 to 22 | 2.0 | 2 to 8 | 2.6 |
| Lightest part of a screen | 68 | 60 to 70 | 66 | 60 to 70 | 66 |

- **Wood and sill got darker paints after the first look,** `#634C40` for `#6B5245` and `#575A5D` for `#5A5D60`. In the sun they had measured 35.5 and 40.8. What is left on the level desks and the counter is a sheen, C\* 5 to 8, which no paint takes away.
- **The board keeps `#6A6C6E`.** Here it comes out as light as Monterey's in its lighter `#707276`; in that paint it measured 41 to 42 on the north side, lighter than the sill before it.
- **The white large keyboards are the lightest things of the desks,** 73 to 85 beside an apron of 75. They are small and lie under the line of sight, and at night they stay at 27.
- **The sunlit ground is over 20 L\* lighter than the consoles** on every side.

### Still open

- **The recorder and the broadcast units are small dark panels from the eye.** Their photos are.
- **Dark plain labels lie on the broadcast units,** where a stock number was. From half a metre they are seen, from the eye they are not.
- **The sun's shadows on the counter have stepped edges** from half a metre, in teeth of a few centimetres. They are the app's shadow map; from the eye they read as soft shapes.
- **On the widest camera monitor the scenes are drawn out to twice their width,** since three screens share one picture and the cab has its fourteen images.

### Proving the gates

`cab_cut.py --also-open 348`, then `cab.py`: gate 15 fails, and nothing of that picture is kept. One pixel of a screen a count over the limit: gate 12 fails. `cab_cut.py --leave-out-swap`, then `cab.py`: gate 5 fails. Faces that are else hidden come to light then, so `PICTURES` needs a paint for theirs too.

`cab.py --leave-out-sill-side` leaves out one side of board and sill: gates 6 and 10 fail. `--share-a-monitor-material`: gate 11 fails. `--leave-out-a-fan`: gate 13 finds one fan, and `--leave-out-a-jack-strip` seven strips. A group 200 triangles over its budget: gate 3 fails. With the tower from before its bars moved, gate 22 fails. Use another `--out` for each, with `cab-names.txt` in it, and `--draft`.

### Our tower for the cab

- **`tower.py` gives the cab's panes a second, see-through node,** [as Oakland's does](koak.md#second-glass).
- **Its ten bars under the glass stand behind the cab's lining,** half widths 3.42 to 3.52, and end at 38.76 m. They used to run down to the deck 0.27 m further in and would have come up through the consoles.
- Against the tower built before, only those bars differ, twelve triangles each, beside the new node and its material.

## Terminal B

Built by `scripts/scenery/ksmf/terminal_b.py`: about 25,000 triangles, 1.5 MB, 12 materials, 6 images. The sizes are in its [brief](briefs/ksmf-terminal-b.md).

### Measuring the real building

- **The brief's roof, posts, blades and canopies fit the solved photos.** Laid over the west half of the dusk photo and over the photo of October 2026, their edges fall within about 3 pixels.
- **The raised road's inner side has the same sloping foot as its outer beam.** Both photos show it beside the plaza, though the brief names the outer side only.
- **The canopies' ribs end short of the tips** in the dusk photo. They stop 0.7 m inside them.
- **The app draws the plaza level.** With terrain flattening on, the origin and both glass corners lie within 0.03 m of each other at 7.07 m, and with it off within 0.30 m. So `height` stays 0, and the terminal stands about 1 m lower beside the tower than the real one.

### Building it

- **Four helpers make nearly every part.** `slab` draws a sheet between two profiles, `rings` goes through loops of points, `walls` goes round a path, and `Plan` fills fields seen from above with steps between them.
- **`Plan` needs heights that do not alternate round a corner.** Where two high fields meet only at a corner between two low ones, four walls share one upright edge and the shape counts as open.
- **Ribs follow the sheet's straight pieces, not its circle.** Over a bay of 3.083 m the two differ by 0.012 m, enough to bring a rib's face into another one's plane.
- **Spread a fold's drop over a bay on the underside.** Taken at once, 0.10 m bent the edge band's foot and the ribs.
- **Give the lids inside walls and columns the shape of a pit.** A level lid lies hidden close behind the edge of whatever it carries.
- **Keep each allowance of `hidden_levels` as narrow as its cause.** A range of heights for one harmless face also passed the deck's wall top, which then showed at 1 km as a dashed line along the whole wall.
- **Keep a drawing's edge off the edge of its area in a shared image.** A bar drawn half on each side of the border showed as a broken hairline in the middle of the spine's glass, because the app blends neighbouring pixels. The spine's ground floor starts 0.30 m inside its half, and the drawing goes on past its own middle.
- **Moving a drawing inside the image moves it over the panes' tones.** Each bay has a tone of its own, and the edge between two of them then lay inside a pane. The spine's ground floor has one tone out to its outer post, where a bar hides the change.
- **A check that finds parts by material needs its own limits.** The closed panel is in the blades' material, and its lower edge counted as a blade over the canopy until the check left out its place.

### Seen in the app

- **The winter noon sun lights the south front square on.** White panels of `#E4E5E3` measured L\* 79, beside at most 70 on the OSM walls that face the same way. `#D9DAD8` gives 75.
- **A weak glow needs less than the table says.** The spine's roof at 0.12 measured L\* 34 at night with darkening on; (0.080, 0.072, 0.064) gives 27.
- **Grey in shade turns nearly black.** The tone curve takes most from dark colours. `#8F9498` on the closed panel in the west wall measured L\* 24 to 26 at noon and looked dark blue; the blades' own `#B4B0A6` gives 28 to 30, without the blue. The upper canopy posts measured 37 to 46 in steel, `#7F858A`, and 62 to 74 in `white_panel`.
- **From the cab the tower's own catwalk hides the near end of the east deck.** The west one is in view.

### Still open

- **Glass from 1 km is darker than the look guide's range,** about L\* 30. It measures the same from 5 and from 40 m up, so looking down on it is not the reason.
- **A few faint dashes are left on the front roof's rim and on the spine's front edge** at 300 m and 1 km. The rim's skin runs level at its top and cannot turn away from the viewer.
- **The deck's road is darker than the concrete road in the satellite picture** at both cut ends, about L\* 61 beside 75, though it is unshaded.
- **The lane lines on the deck are faint.** They stand about 3 L\* over the unshaded road, and at 300 m they can hardly be seen.

## Parking Garage 2

Built by `scripts/scenery/ksmf/garage_2.py`: about 43,000 triangles, 2.2 MB, 12 materials, 5 images. The sizes are in its [brief](briefs/ksmf-garage-2.md). The rails of the two ramps, their posts and their road take about half the triangles.

### Building it

- **Draw a wall from section lines.** `run` gives one upright line at each corner and cut of a wall, as a function of the depth behind its face and the height. `sweep` draws a section along them. Panels, parapets, bases, bays and dark back walls are all sections, and corners come out mitred.
- **Make a frame one shape.** Beams and columns that lie in one plane flicker as separate boxes. `frame` cuts the openings out of one closed wall, about 30 triangles each.
- **Give a frame 0.60 m of depth, and let a parapet's inner face lean out to it at the deck.** Every level edge behind the wall then lies as far back as the look guide asks. The ramps' beams lean in the same way.
- **Put a slanting wall's crossing points into the outline before it is cut into strips.** Worked out strip by strip they differ in the fifth decimal, and the deck's edge stays open.
- **Two shapes whose faces only meet edge to edge can count as lying in one plane** when one of them is narrower than about 0.2 m. Set the narrow one 0.03 m back.
- **Lap roads that meet, one 0.03 m lower.** Side by side with 2 mm between them they left a dashed dark line in the app.
- **Light the step between lapped roads as the road.** Lit as an upright wall it drew an arc up to 20 L\* darker than the road, one on each level. Its normal points up, leaning 1.7 degrees to the step's own side: exactly upright it lies in the plane of the step, and `settled` can turn it face down.
- **Whatever carries the deck ends 0.15 m or more under its top.** Dark walls that ended 0.05 m under it showed through as a thin line from 300 m above.
- **Set columns 0.05 m behind the beams they pass.** Then no level edge of a beam touches the outside of a column.
- **Say where a hidden level face is allowed, not only at what height.** On a spiral every height occurs. `harmless` in the script gives the reason for each place.

### Seen in the app

- **`height` is -0.38.** With terrain flattening on, the drawn ground is at -23.46 m at this origin and at -23.39 m at Terminal B's, above the ellipsoid. All corners of the garage lie within 0.09 m of its origin.
- **The app still draws two buildings of the old car park.** `way/399084372` stood in the mouth of the east ramp and showed under it, lit at night, and `way/1342362525` stands inside the block. Today's OpenStreetMap has neither, so a search there does not find them; hide the model in the app and pick what is left. Both are in `replaces`. The app's map data does not hold the garage's own id yet.
- **The camera of a stills plan takes its height above the ellipsoid.** Add the ground's -23.46 m, not the 7 m of sea level.
- **With flattening off the bridge stands 0.53 m too high at the joint.** The ground is then at -22.76 m here and -23.22 m there. The collar's foot no longer covers the lowest 0.4 m of Terminal B's closed panel. From the raised road the canopy hides that strip.
- **The deck and the tan base had to be lighter than the brief's paint.** `#8C8B87` measured L\* 33 on the deck in sun; `#A3A29F` gives 43 to 51. The base in `#B39A78` turned to strong brown in shade; `#C3AF92` gives C\* 9 there and L\* 52, C\* 13 in sun.
- **In sun at 13:00** the ramps' white beams measure L\* 72 to 76, the panels 63 to 67 and the lightest level face 67. The one OSM wall in the same still that faces south measures 61, and the lightest measured beside Terminal B 70.
- **The yellow stubs measure C\* 59,** beside 58 and 62 in the photo from above.
- **At night with darkening on** the panels measure L\* 25 to 37, the lift towers' glass 56 to 58 and Terminal B's ground floor 58.
- **The app casts no shadow of the building on itself,** so floors under cover came out as light as the deck. They are painted 0.60 to 0.65 as dark.
- **Ceilings and ramp undersides measure L\* 46 at night,** with a glow of (0.164, 0.176, 0.200). Twice that glow gave 64, more than the lift towers' glass.
- **The lift towers' corner posts are dark on the side that faces their own glass.** That strip is 0.04 m wide. In the panels' grey it broke into white dashes, 18 L\* over the glass at 300 m, that moved with the camera. Dark, it stays within 5 L\*, and from 40 m it is a fine dark line.
- **No tile and no hole of the panels crawls** at 300 m or 1 km when the camera moves by 0.5 and 1 m. The hole tone stays at 0.90.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Panel, colour and light | `panel` alone | One bay by one storey: six equal panels with holes, and the frame showing softly through |
| Deck | `deck` alone | One bay by 58.1 m, one step of the column rows, with stall lines. Ramps and bays read one plain spot |
| Glass, colour and light | `lift_glass` alone | Four panes each way. The bridge takes one row of panes for each of its three heights |

### Still open

- **The tan base turns brown at night and under the warm sky colour,** since the tone curve takes most from its blue.
- **The narrow bay beside the old lift tower, the west wall and the cut corner are assumptions,** as the brief says. A newer aerial photo settles them.
- **Rails break into short pieces at 300 m and beyond,** where a bar of 0.06 m is a third of a pixel.
- **The ramps' undersides glow evenly at night,** with no lamps to be seen in them. That is accepted, since no source shows the lamps.

## Walkway to Concourse B

Built by `scripts/scenery/ksmf/walkway.py`: about 9,800 triangles, 0.5 MB, 8 materials, 3 images. The sizes are in its [brief](briefs/ksmf-walkway.md). It shows the walkway closed and unlit, as it stood in October 2026.

### Measuring the real walkway

- **The brief's sizes fit the solved photo of April 2026.** The tall glass's top corner, the stair tower's right edge and the last post in view fall within about 3 pixels of the places the brief gives for them.
- **The app's ground is 0.11 m higher at the hub than at Terminal B:** 7.18 m beside 7.07, with terrain flattening on. The manifest's `height` is -0.11, and the two origins then lie within 0.01 m of each other.
- **With flattening off the joint misses by almost a metre.** The ground is 8.31 m at the hub and 7.25 at Terminal B, so the walkway stands 0.95 m too high there.
- **OSM's Concourse B is one flat block,** 7.0 m high over the walkway's zero in the hall and in the low west part alike. No level face of the connector lies within 0.7 m of its roof, and nothing flickers there.
- **The cab sees more of it than the brief worked out.** The roof of the southern bridge and the stair tower's top show over Terminal B's block, not only the hub's roof and the northern bridge.
- **The satellite picture is older than the works.** It shows baggage carts and a field where the hub stands, and nothing of the building site.

### Building it

- **Two helpers make both bridges, the halls and the towers.** `Belt` draws walls round a path in columns and rows, each cell set back by a depth of its own. `Crown` closes it with a rim and a deck, with or without a rim on each side.
- **Cut only the glass at the posts.** The bands above and below stay in one piece, and the ledge between them is a fan of triangles. That halves the triangles of a long bridge.
- **An overhang that ends at a flush wall slides along that wall.** Mitred like any other corner it would flare out past the end. Where the next wall steps outward, as at the hall, the overhang covers the first part of that wall.
- **Fill an outline by cutting off its best-shaped corner, again and again.** The lines at 45 degrees have points in the middle of their sides, and this makes no slivers of them.
- **Do not turn a fan's triangles by where they face.** Where a wall is set back at a corner, the outline runs backwards for a few centimetres as seen from the middle. Turned one by one, those triangles leave open edges. Keep the order of the outline instead.
- **Let a post's foot fall inward.** A level foot sunk into the wall below lies hidden close behind it, once for every post.
- **A post beside a flush panel stands 0.022 m behind its face,** and the panel begins at the post's far side. Otherwise the two share a plane.
- **A ray that meets nothing is a gap, not a pass.** The test of the joint with Terminal B first took a miss for a great height. Moving the wall to open the slot showed it: the test still passed. It now counts the rays that fall through.

### Seen in the app

- **The colours came out as the brief has them.** At noon the hub's roof measures L\* 58 to 62, the bridges' roofs 72 and the hub's glass 23 to 30. The panels stand 6 to 8 L\* under Terminal B's white, in sun and in shade, at C\* 3 or less.
- **Posts, bands and roof edges hold still** when the camera moves 0.5 and 1 m, at 300 m and at 1 km.
- **Unlit glass falls under the look guide's range with night darkening on,** L\* 1.7 to 1.9 beside a floor of 3. With darkening off it is 3.1. The base is already the lightest the guide allows, and the pale posts keep it from reading as a hole.
- **The guide's range for unlit walls holds with night darkening on.** The panels measure 11 with it on and 26 with it off, where Terminal B's white measures 31.
- **A view with terrain flattening off spoils the next one.** Terminal B's origin still stood at 7.25 m in the view after it. Take such a view last, or in a plan of its own.
- **What a view's `prepare` step does to the scene stays for the views after it.** A model hidden for one still was missing from the next two.
- **A stills run that fails sends no pictures back,** and one view that does not settle is enough. They still lie in the builder's work folder, where a small run that copies them into `.tmp/routed/` brings them home.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Glass, colour | `wall_glass` | Four panes by two rows of 1.485 m, up to 3 L\* apart, a level bar at the foot of each row. The bridges take the part of a row between two bars |
| Panel tile, colour | `panel` | 6.10 by 3.05 m, joints every 1.525 m. Wraps both ways |
| Roof seams, relief | `hub_roof` | 1.6 m, a seam every 0.40 m along the hub |

### The card picture

`scenery/KSMF/card.webp` is a still of the app from the north-west. In Terminal B's metres the eye is at u -300, v 330, 120 m up, aimed at -3, 62, 5, with a field of view of 60 degrees, at 12:30 without clouds. All four models are in it. It is scaled from 1920 by 1080 to 640 by 360 and saved as lossy WebP at quality 85.

### Still open

- **No photo shows the outside of the northern bridge and the concourse connector.** They have the southern bridge's bands, one storey lower. The columns under both, and the eastern row under the terminal connector, are estimates too.
- **The two open stairs to the ground are left out,** since no source shows either of them standing.
- **A photo after the opening will change the night,** and perhaps a colour or a stair.
- **A strip of Terminal B's lit glass shows over the connector's roof** at night, from the west only.
