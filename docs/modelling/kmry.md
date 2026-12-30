# KMRY: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kmry.md), the sizes in the [tower's brief](briefs/kmry-tower.md); what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun and at night, with terrain flattening on and off. It is the present tower; no plan to replace it is known.

The old terminal, the new terminal, the Del Monte hangar and the Del Monte terminal are complete and installed too, and have been seen in the app in the same ways. What is still wrong with each stands under its "Still open". The four north hangars are complete and installed as well: A (the storage building), B (the tall flat-roofed one), C (the arch) and D (the gable). With them all that [the brief](briefs/kmry-hangars.md) asks for stands.

## Control tower

Built by `scripts/scenery/kmry/tower.py`: about 7,000 triangles, 0.6 MB, 12 materials, 4 images, and a thirteenth material for the see-through copy of the [cab's glass](#second-glass). The base building and the aerial mast are part of it. The hill, its trees and the flagpole are left out.

### Measuring the real tower

- **The solved cameras hold.** In the file the shaft's north corners fall 1.0 and 1.1 pixels from their places in the photo of 2020, and 0.2 and 0.4 in the film of 2025.
- **Measure a cab on the plane of its own axis.** This one stands 0.85 m toward the runway from the shaft's middle. Read on a plane through the shaft, its glass came out 0.05 m too high and too narrow.
- **A camera at the foot of a hill lies below the model's ground.** The still has to be drawn without a ground plane, or it shows the plane's underside.

### The ground and the eye

- **Terrain flattening takes the hill away.** The app draws the ground at the origin at 52.83 m with it on and at 66.72 m with it off; the lidar has 66.2 m.
- **`heightAboveGround` of 18.1 holds the eye in the glass in both.** It stands 18.10 m over the model's origin with flattening on and off, between the sill at 17.50 and the window heads at 19.65 m. With `height` alone, -7.4, it would be 4.2 m up with flattening off, inside the shaft.
- **The first view of a stills plan loads before the terrain is flattened.** Its origin stood at 66.73 m, 13.9 m too high, and a camera meant to be 5 m over the ground was 8.9 m under it. Put a view first that is thrown away.
- **The first view after flattening is switched off is not settled either:** the ground under the tower read 69.30 m there and 66.72 m in the next one. The model and the eye already stood right.
- **`heightM` in a stills plan counts from the ellipsoid, not from sea level.** Sea level lies 34.30 m under the ellipsoid here, so `heightM` is the elevation less 34.30 m. A camera h metres over the tower's ground needs h + 18.53 with flattening on.
- **Real ground rises east and south of the tower.** A camera 5 m up at 300 m on bearing 112.6 stood inside the hill; 30 m is clear. From 1 km on bearing 195, 60 m up, OSM buildings still hide the shaft, and the lamp shows over them.

### Building it

- **Taper the hidden pieces of a bar, so that their sides share no plane.** Each window bar is three boxes in one line for the eye: over the glass, on it and behind the cab wall. On the upper one each edge of the outer face draws in by 8 mm, which the eye cannot see; without it its sides lie in one plane with the middle one's.
- **Make a bar behind a wall a shallow wedge.** As a box 0.10 m deep, 0.02 m behind the cab wall, its sides were edge-on to a viewer outside and drew two upright lines through the wall, 4 and 8 L\* over it. At 0.03 m deep, with an outer face 0.01 m wide, the wall is even.
- **Turn the hidden end of a wall away from the viewer.** The base building's walls ended 3 cm inside the shaft, square to it. Seen from the runway that end is edge-on, and the app drew it as a pale line down the shaft's north-west corner. Its north corner now lies 0.25 m deeper than its south one.
- **Turn the wall alone, not the roof over it.** Turned as well, the roof's edge ran on 0.25 m behind the glass and showed as a tick two pixels long beside the corner. It ends square, 3 cm inside the shaft.
- **Give a soffit its rise at the shaft too.** Level there, its corner lay hidden close behind the glass and failed the gate for level faces.
- **Aim bars from the cab's axis, not the origin.** Every level, bar and "way out" of the cab is moved by 0.85 m. The gate for the glass measures from that axis and fails when the cab is built on the shaft's middle.

### Seen in the app

- **The pale line was the hidden end of the west block's walls.** At 1 km, 10 m up and 10 degrees wide it showed in two of three stills, taken 0.5 m apart. With only that end changed, the same three cameras show none, nor do two more places and a view in afternoon sun.
- **Colours in noon sun came out as worked out.** On the south side salmon measures L\* 54 and C\* 18, the piers L\* 67 and C\* 6, the cab glass 10 and the corner glass 18 to 21. The deck's rail measures 31 in shade before salmon of 22, and its air conditioners 11. The fascia's two greys measure 57 and 44, the west roof 73 and the east roof 63. The lightest OSM wall facing the same way measures 60, so the piers stand 7 over it.
- **The runway sees the shaded side.** At noon and in low sun of a winter day the north side has no sun on it. At noon salmon measures L\* 22 there and C\* 11, the piers 31, the corner glass 13, the cab glass 7.
- **Night holds with night darkening on.** Salmon measures L\* 11, the cab glass 11 to 12 at C\* 3 to 4, the lit top storey 65 and the one below 57. With darkening off the salmon is 20 and the cab glass 12.
- **Read a flashing lamp's rhythm from the shader, not from pixels.** `u_lampOn`, which `sceneryLight.ts` sets on the model's `customShader`, changed every 1.0 s over 16 s: 30 flashes a minute, lit half the time. A still only shows one moment of it.
- **All fifteen outlines are hidden,** the tower's own and the fourteen of buildings that are gone.
- **From the cab the removed hangars leave a tan, graded field** behind the old terminal, with rows of parked cars before it. It reads as a building site, which it is.
- **The ground line is closed all round,** with flattening on and off.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Salmon tile, colour and relief | `salmon_panel` alone | One panel field with a level joint at its foot and an upright one at its left edge. The lowest field is stretched to the skirt |
| Trim sheet, colour and light | `cab_glass`, `shaft_glass` | The cab's ramp, the two lit storeys, plain glass, floor bands, the base building's panes, dark and with pale blinds, and its door |
| None | The other nine | One colour each; roofs, the fascia's two greys and the darkening at the ground are in vertex colour |

### The card picture

`scenery/KMRY/card.webp` is a still of the app from bearing 300, 70 m from the tower and 22 m up, looking along 120 degrees and 8.1 down, with a field of view of 50 degrees, at 15:00 without clouds. It is scaled from 1920 by 1080 to 640 by 360 and saved as lossy WebP at quality 85.

### Still open

- **OSM buildings on the slopes hang in the air with flattening on.** South of the tower the app lowers the ground and leaves some of them at their old height. They stand right with it off. That is the app's, not the model's.
- **The whip at u 2.85, v -2.3 is 0.32 m off its tip in the photo of 2020.** Of the others, eighteen fall within 0.15 m; the one at u -3.3, v -1.8 merges with its neighbour there. In v all are good to about 1 m.
- **The north windows of the base are lighter than aimed for.** With `#A9AFB4` they measure L\* 30 at noon, where the art review asked for 23 to 28. They are lighter than the wall at 22 and darker than their bars at 34.
- **The aerial mast's first pipe ends 0.17 m under its tip in the photo of 2020,** 4 pixels. The other two are within 1.5.
- **Single dots stay on the inner edge of the north-west corner bar** at 300 m and a 15 degree field of view. They change with the camera's place, and none is seen at 1 km.
- **The arms of the aerial mast fade before the corner glass:** thin grey bars on dark glass. The photo of 2020 shows them so too.
- **South and west sides, the lit storeys and the lamp's steadiness rest on old or missing photos,** as the brief's list says.

## Tower cab

Finished after its [brief](briefs/kmry-cab.md) and installed as `cab.glb`, with Monterey at version 1.1.0; the tower has its [second glass](#second-glass). Built by `scripts/scenery/kmry/cab_cut.py` and `scripts/scenery/kmry/cab.py`; [the guide](README.md#bringing-in-another-authors-tower-cab) says how a cab is brought in, and the pages of [Oakland](koak.md#tower-cab) and [San Jose](ksjc.md#tower-cab) hold what the first two taught. Tower cab by DN.

### What stands

- **The room:** board, sill, the twelve casings, the ceiling with its closing strip, the light gun's cord, the stair's floor, the counter's side at the stair, the partition's end, a sheet of wood behind each plate that DN let into a slope, the post and collar of each chair.
- **Built by the shared functions:** chairs, lamps, deep radar and office monitors, radar, flight data and computer keyboards, orange radios, and the flat panels with a picture.
- **Built by `cab.py` alone:** voice panels, knob units, wind displays, dials, altimeters, clocks, the speaker, the fire alarm, the timer, the clipboard, papers, the printers' fronts, the keys of the information screen, the double knobs of the radar panel.
- **DN's, cut to their budget:** telephone, both handsets, sink with a sheet of its paint under the bowl, extinguisher, computer keyboards and mice.
- **DN's as the cut left them:** what of the room is no large plane, copier with a dark sheet behind the slots in its front, frame of the lights screen, housings of the information and the flight data screen (closed behind), strip printers but for their fronts, strip holders, thermostat, light switch, label holder, hand cleaner, light gun.
- **Eight monitors,** each a mesh and a material of one name from the table `MONITORS`, with their texture corners.
- **`REPLACED` in `cab_cut.py` names the groups that go whole,** before one looks what can be seen. Only the unit beside the black handset and the fronts of the printers go in `cab.py`, by `beside`.
- **All of DN's that moves is moved in `cab_cut.py`,** by `MOVES`, and `COUNTER` holds the corners of the counter that go with the sink. What is built anew stands where its table in `cab.py` says.
- **Whatever lies on a slope is placed by `on_slope`:** square to it, so far over it, its middle moved there square to the slope.
- **The stills draw the installed tower;** `--tower` names another, which has to lie in the folder of `--out` to reach the builder. `cab.py` draws a copy moved by 0.85 m, since the shared stills turn the tower about its own origin.
- **The stills `14_near_*` show every device from half a metre,** square to its face, `14_back_*` the backs of the office monitors. Their eyes come from the devices' own tables, so they move with them. Look at them for letters and scraps after each change.

### Pictures, paint and light

- **`cab_cut.py` writes `cab-photos.npz` beside the cut:** the eleven kept photos and the lines of the radar map. `PHOTOS` and `RADAR_MAP` say which part of each is used and what is painted over. `READ` in `cab.py` is the list that gate 15 holds them against.
- **`PLACES` says where each picture lies in its sheet:** `pictures`, a JPEG with ten photos, the keys of the radar keyboard and two papers, and `screens`, with the wind display from the eleventh photo. Drawing, texture corners and gates all read that one table.
- **Drawn here:** the flight data screen, both papers, the keys of the radar keyboard and the wood. Information, lights and desk screen, voice panel, clock, the visual range's digits, the printer's window, carpet and ceiling come from `common/cab_screens.py` with Monterey's words, runways and paints. The visual range has two pictures: `visual range` is the photo of the panel, `range` the digits on the small screen before it.
- **`level_planes` cuts each large plane of the wood and of the stair's walls along a square grid,** slopes in steps of 0.07 m, all else of 0.21. All grids start at the cab's axis, so two planes that meet are cut at the same points of their edge. The desk that runs round the room falls into one sheet for each side of the tower, mitred where two meet.
- **`grained` lays the wood:** upright on fronts, along the edge on slopes and desks, and along the two caps in `CAPS`, which run out from the wall. The shared `laid` lays carpet and ceiling.
- **`shade` darkens the wood as if the groups named in `FLAT` were not there.** Everything else gets the shared corner shading.
- **What glows:** the eight monitors and `screens`. Lamps are off.
- **`cab_paints.json`** holds the paints of the painted materials for gate 14.

### Installing it

- **`tower.py --no-build --install` first, then `cab.py --no-build --install`,** each on the GLB that was measured. No other script of this airport names a version, so `OTHERS_VERSION` is the 1.0.0 a manifest starts with.
- **The cab's `position` has eight places after the point.** `ENTRY` is worked out from the tower's own: 0.85 m along bearing 22.6. Rounded to six places it stood 3 cm east. The gates measure the cab against numbers and never saw it; in the app a pale strip of each post showed beside its casing, and a line of sky over the glass on the west side.

### Seen in the app

- **The eye stands 18.10 m over the tower's origin with flattening on and off:** 36.639 against 18.539 m on the ellipsoid, and 50.532 against 32.432. Both runways are free from 320 to 105 in both.
- **The app sets the cab on the ground under the cab, not under the tower.** 0.85 m apart that is 6 mm lower with flattening on and 26 mm with it off. Neither sill nor closing strip opens by it. A cab farther from its tower's origin, on a slope, would.
- **A level face hidden under a sloped one shows as dashes along their common edge.** DN's desk runs on in white under the consoles, 0.6 mm behind the edge of the slope. `build_room` gives it the wood's paint. Blender's stills showed nothing.
- **What ran on behind the board showed through the tower's wall from outside.** The sides of the casings ended 4 cm behind that wall and less, and drew upright lines on the salmon at 40 m. They end at the board now, 6 cm behind it. From bearing 20 a few faint ticks stay on that wall, up to 0.25 m long in a view 20 degrees wide and about 0.2 m in one of 60: the desk and one casing end 6 cm behind it, and that is still too near.
- **The shared `build_chairs` opens a slit at the lower corners of a chair's back:** it takes what of the shell lies under 0.71 m for the seat and rounds it, so it no longer meets the rest. `shell_corners` tells those faces by how far behind the middle they lie, since seat and shell have one paint here. They are kept as DN made them. In the blue chair they had been painted blue with the seat.
- **No stray shadow lies on the ground** with **Building Shadows** off. With it on the tower casts its own.
- **The sill's bevel and the rim of the lights screen hold steady** in two stills 0.02 m apart: thin lines, no dashes.
- **The bands on the stair's wall by day are the sun's shadow** through posts and rails; at night the wall is even.
- **To look at one thing from close by,** a point's `heightM` is 34.87 plus its Z with flattening on.

Medians of patches at 12:00 and 22:00 in late December under a clear sky, night darkening at 0.7 and off:

| Surface | Noon, L\* | Asked | Night, L\* | Asked | Darkening off |
|---|---|---|---|---|---|
| Wood: desks, slopes, fronts | 30 to 36 on the north and west side, 23 to 26 on the south and east side; C\* 13 to 22. The counter by the south window 47, C\* 8 | 22 to 36, C\* at most 34; that counter up to 48 | 7.9 to 9.6, C\* 11 to 13 | 3 to 11, C\* at most 14 | 9.8 to 12.0 |
| Board | 37 to 38 on the north side, 31 on bearing 68, 22 to 27 on the south and east side | 20 to 40 | 3.3 to 4.2 | 3 to 12 | not measured |
| Casings; sill's top | 29 in shade, 39 in the sun; 30 | 20 to 40 | 4.6; 10.6 | 3 to 12 | not measured; 26.9 |
| Carpet | 14 | 12 to 26 | 2.9 | 2 to 8 | 3.5 |
| Stair walls, parapets | 70 in the sun, 51 in shade | 50 to 70 | 14 | 7 to 18 | 19 |
| Ceiling | 18 | 8 to 22 | 2.0 | 2 to 8 | 2.6 |
| Lightest part of a screen | 68 | 60 to 70 | 66 | 60 to 70 | 66 |

- **Wood and stair walls got darker paints after the first look,** `#70533D` for `#7A5A42` and `#9CA9B5` for `#A9B7C4`. In the sun they had measured 39.5 and 75. To foretell such a change, take the screen's colour back through the look guide's curve, multiply it by the ratio of both paints in linear light, and send it forward again: it came out within 1 L\*.
- **Board and casings have a paint of their own,** `BOARD_PAINT` `#707276`, since the owner wanted the board a little lighter and `CONSOLE` also paints housings. In the corner on bearing 338 it stays 4 L\* under the radar monitor's frame; much lighter, the two would run together.
- **The counter by the south window is a sheen,** not paint: its chroma falls to 8. Oakland's desk does the same there.
- **The corner on bearing 338:** monitor 42, printers 39 to 40, board 37 to 38. The printers stay grey, by the owner's ruling: their pale tops over dark fronts show the shape, and wood parts them from the monitor. In dark paint their chutes lose it.
- **Two dividers of the strip pockets on bearing 68 had a black face in the plane of the wooden one,** in DN's file, and showed dark with ragged edges. `POCKETS` drops the black ones. The gate on doubled faces finds equal triangles only, not two that overlap in one plane.

### Still open

- **Dark plain labels lie on both wind speed dials and on the unit beside the black handset,** where a maker's name and a model were. From half a metre they are seen, from the eye they are not.
- **The top of the radar map's large circle has a gap** on both sides of a tick. At the threshold of 30 the one on the left closed; this one is in DN's picture.
- **From below a chair shows no underside of its seat:** the cut dropped it, since nobody stands so low.

### What the cut taught

- **A post can show beside its casing though the ray along its middle meets the casing.** Under the glass our corner posts lean sideways, so that they look straight from the eye. The stills showed them as bright wedges; `gate_posts` now looks at the posts' own edges from eight places.
- **A face whose three corners lie beyond the room may still cross it,** when they lie beyond different sides. Dropped as a whole it left a hole in the raised corner's carpet. `whole_beyond` asks for one side that all three are past.
- **Measure a gap to a sloped console square to the slope.** Straight down, the lowest edge of a plate that lies on it seemed to hang 13 to 18 mm high, and let down by that much the plate sank into the wood.
- **Signs painted on a wall are part of the wall.** Left out they leave holes in their shape, as letters do.
- **Keep the sink as seen from all round.** From standing height nobody sees the near wall of its bowl, so the cut drops it, and any view from higher up looks through.
- **Move the corners of a hole instead of closing it.** The counter's hole and its splash board needed no new face: their corners moved.
- **Letters that touch nothing are 24,269 triangles,** in any paint. What is let into a body is not among them: look at the alarm, the copier and the monitors from close by.
- **The size rule for letters takes small flat keys too.** The eight white keys under the information screen went with the letters on them; `INFO_KEYS` brings them back plain.

### What rebuilding taught

- **A monitor moves with its housing.** The brief gave the information screen's middle from the file, while the cut lets its housing down by 13 mm. The new back then came through the housing's front. What the cut moves is moved in every table that names its place.
- **Fit a plane to DN's own plate before choosing its slope.** The knob unit beside the voice panel on bearing 68 lies on the slope of that bearing, not on the one between it and the next. Distance and angle to every slope, printed for each plate, told it at once.
- **The copier is hollow,** and two slots at the foot of its front show the counter behind it. One dark sheet inside closes them; the still from half a metre showed it, no gate asks.
- **A plate near a fold needs a deeper body.** The wind speed dial on bearing 85 reaches 5 cm past the fold, where the next slope rises by 10 mm. It lies 12 mm over its own slope and is 16 mm deep, so no corner sinks in and none hangs.
- **A thing stuck on another may be one piece with it.** The timer went with the voice panel it sits on. Compare the stills of the stage before with the new ones, device by device: no gate counts it.
- **Two flat rings hang before the open cabinet of the raised corner,** 4 cm from anything. `pegs` had put a white bar to each, which one noticed first. `SCRAPS` drops them. Look where the pegs land, not only how many there are.
- **The shared deep radar monitor is less deep than DN's.** On bearing 338 its farthest corner lies at a 3.171, 0.07 m before the board, so neither the monitor nor the unit on its back had to change.
- **The handle of the shared radio ends 1 to 2 mm over the height it is told.** `RADIO_FEET` tells it 2.5 mm less than the desk's.

### What painting taught

- **The shared grain follows the longest free edge of a face, and a sheet cut along a grid has none inside.** `laid` would run the grain along the diagonals there. `grained` takes the way from what the face is: front, slope or desk.
- **Streaks up to 7 cm wide that bend by 5 pixels look like a zebra from the desk.** Finer ones with a bend of 3 pixels look like wood, both from the eye and from half a metre. Look at the wood on a whole front, not at its picture.
- **A pale hair along an edge can be a face.** White slivers 1 to 2 mm wide lay in the round corner of the raised desk, where they had been taken for an effect of the stills, and along the foot of the console's end at the stair. `WHITE_HAIRS` gives them the wood round them. A bundle of fine rays through the spot names the face that is met first.
- **The dark specks in the sink were slits in the bowl,** as wide as a hair, which the cut to its budget had opened. One saw the dark of the cupboard through them. A sheet under the bowl in the sink's own paint closes them for two triangles.
- **Lay each photo out with the shapes of its panel drawn on it.** It takes a minute and showed that the lower row of the radar panel's knobs stood 1 mm low, and that dimmer and lamp of the runway lights panel stood under their pictures. The photos show such knobs from the side, so a shape has to cover the picture's cap as well.
- **The part of the radar map that is used has the screen's own shape,** 1.2 times as wide as high. Brought to a square picture its circles are ovals, and on the screen they are round again.

### Proving the gates

`cab_cut.py --also-open 439`, then `cab.py`: gate 15 fails, and nothing of that picture is kept. `cab_cut.py --leave-out-swap`, then `cab.py`: gate 5 fails. Faces that are else hidden come to light then, so `PICTURES` needs a paint for theirs too. `cab.py --leave-out-sill-side` leaves out one side of board and sill: gate 6 fails. With `POST_LEAN` at 0 the last row of gate 21 fails. `cab.py --share-a-monitor-material`: gate 11 fails, and with it one row of gate 16. `cab.py --leave-out-a-lamp`: gate 13 finds one lamp too few. Use another `--out` for each, with `cab-names.txt` in it, and `--draft`.

### Second glass

`tower.py` gives the cab's panes a second, see-through node, [as Oakland's does](koak.md#second-glass). Against the tower built before, the block of numbers and images is the same byte for byte; new are the node and the material `cab_glass_clear`, 16 triangles, and `cab_glass` stands on a node of its own.

## Old terminal

Built by `scripts/scenery/kmry/old_terminal.py`: about 10,000 triangles, 0.7 MB, 12 materials, 6 images. Sizes are in [its brief](briefs/kmry-terminals.md), with what the photos and the app corrected.

### How it is put together

- **A roof and the walls under it are one closed shape, made by `Mass`.** Each side is a *rim* or a *dive*. At a rim the roof has an edge, and the wall stands under it or behind a soffit. At a dive the roof meets a higher wall: it runs on 0.3 m into that wall and slopes away there, so no level face lies hidden behind it.
- **Two roofs at the same height dive into each other.** Both keep their full height at the joint and fall only inside the other, so the stills show no gap. In the app two street walls end to end at u 40.3 drew a hairline, and drew it still when one ran 0.05 m in behind the other. Now one plate is the street wall of both blocks, and the line is gone from 1.7 m and 4 m up.
- **A dive needs room for the edge of the roof beside it.** Where a side is shorter than the rim and the fall next to it, the outline crosses itself. `Mass` stops the build then; give that roof a shorter fall.
- **Give each shape its own hidden planes.** Undersides step by 3 cm and dives by 2 cm from one shape to the next. The first build had one depth for all, and the measure for faces in one plane found 242 pairs.
- **Two shapes that share a corner line count as badly joined.** Keep them 0.8 mm apart (`TOUCH`).
- **Let the plate over two walls pass the end of both.** It ended 0.02 m short of the south-east block's end, and that sunlit strip drew an upright line at the corner. The block's own wall now stands 0.045 m behind its roof's edge, 0.025 m inside the plate's end; at 0.03 m the measure for faces in one plane failed.
- **A thin roof cannot dive as far as a thick one.** The north-east part is 0.35 m thick at its edge; its top falls 0.06 m where the others fall 0.15.

### What the photos corrected

- **The hall's west wall is pale under a narrow dark edge.** Three frames show it: the traveller's film at 0:07 and the take-off film at the same wall. Only its street and ramp sides are dark. This is the side the controller sees.
- **The glass corner stands in the hall's own plane,** v -18.7, not at v -20. Read on the wrong plane, every height on it came out 0.35 m too low. Its west glass ends at v -21.4, where the picture shows a wall facing the street.
- **The main block's west wall stands 0.75 m behind its roof,** as its north wall does.
- **The wall beside the last fin lies as deep as the windows.** It is in shade in the news film while the fins are in sun. So there are twelve windows, one between each two fins. The pale half of a bay is the fin's own side, seen aslant.
- **Under the east ramp roof the glass reaches the soffit,** with a level bar at 3.50. The two eastern bays under the parking reach up to the fascia.
- **The awning's front edge is at 2.98,** 0.2 m over the brief; the lidar has the same.
- **The link's door stands beside the hall,** and a closed parapet comes down with the stair in front of the hall's corner.
- **Lidar of 2018 is not today's roof plant.** One box on the north-east roof is lower now, another narrower.

### Measuring it

- **Lay the edges of the shaded still over the photo, not the outline alone.** The corners the brief gives fitted within 2 pixels while the glass corner stood 1.3 m off and the fins had a window too many.
- **A height read from a photo is only as good as the plane it is read on.** Check the plane first with a corner that two walls share.
- **A film has lens distortion.** Two frames of one turning camera, solved together with one distortion term and points tied between them, moved the fins 1.3 to 1.7 m and halved the bay window. A camera that fits four corners in the middle of a picture says nothing about its edges.
- **On the lidar, half the returns lie within 0.16 m of the roofs,** not the 0.05 hoped for. The model is the lower one nearly everywhere: the brief lets each deck fall 0.10 m to its middle, and a deck has to lie 0.05 m under its rim, which costs the main block another 0.08. The tilted decks cost 0.02 more: with the fall to the middle it was 0.13.
- **The parking wall is 0.25 m higher than in the film** and its edge toward the ramp about 11 pixels higher at the far east end. Built as the brief has it.
- **The far-east ramp roof shows 1 m more of its neighbour's end wall than the film.** The lidar agrees with the model, so it stays.

### Seen in the app

- **A level roof far behind a wall shows through it at 1 km.** Left level from 3 m in, the hall's deck drew a pale line across the whole dark wall. A ray through that pixel met the wall first and the deck some 15 m behind it.
- **Tilt the whole deck away from the viewer.** The wide roofs first fell all the way to their middle, at 0.009 to 0.014, more than the camera looks down on them. The short pieces near both ends were the deck's side slopes, level along the line of sight. A deck must fall away from the viewer at its sides too, so the whole deck is tilted.
- **A deck shows through when it leans less than the camera looks down.** From the cab the west canopy's deck, falling 0.10 m over 2.4 m, drew a dash through the canopy's end. Over 1.2 m it draws none.
- **A soffit a little above its band's foot shows through the band** to an eye at its own height. Make it level with the foot.
- **A joint between two walls inside a pane shows as a hairline.** Put a bar on it.
- **Turn the hidden head of a post away from every eye, also from below.** The fins' heads, inside the low wing's slab, leaned 8.5 degrees to the street. An eye 3 m up and 30 m off saw them 1.6 degrees off edge-on, and each drew a dot through the fascia. They lean to the west by 27 degrees now, and no dot is left.
- **Check a hidden head against the deck above it, not the rim.** The low wing's deck lies at 6.72 behind its edge, so fins 6.75 high came 3 cm out of the roof; only the still with flattening off, from 29 m up, showed it. No measure looks for it.
- **Trace a dash before mending it.** A ray through its pixel, listing every face it meets in the finished GLB, tells a hidden face from a real edge. The dash on the hall's west wall is real: it is the sunlit rim of the block in front of it.
- **The white duct was a block.** The lidar has a rim round a lower roof there, and the canopy's roof below. Built down to that roof in the wall's paint, it no longer floats.
- **The yard's side wall read as a loose post.** The take-off film shows no wall of that height, so it is now as low as the yard's own.
- **The hidden level faces left on purpose were looked at** and draw no line: floors under the east canopy and in the bays, the yard fence's top rail, the screens' foot rails, the treads of the deck's stair, the undersides of plant. The stair under the east canopy shows one short dash on its underside at 3 m eye height, not traced to a face.
- **White paint on a level top mirrors the sky at a slant.** From 300 m and 40 m up the plant's tops were near white at roughness 0.60; at 0.90, as `white_top`, they measure L\* 70.
- **`dark_gap` seen from above needs less reflection.** At 1 the canopy's floor measured L\* 22 and blue; at 0.3 it is 13.
- **The ground is where the brief has it:** 23.30 m at the origin with terrain flattening on and 21.31 with it off, and equal at four more points.
- **With flattening off the hill rises over the street east of the building.** Cameras at u 125 and u 75, 5 m up, stood inside it, so the foot of that end was not seen then.

| Part, by day | L\* measured | Brief |
|---|---|---|
| Pale walls, sun; shade | 67; 29.5 to 31 | 62 to 68; 28 to 38 |
| Canopy bands, sun | 60 to 61 | 57 to 62 |
| Hall, sun; shade | 41 to 44; 14 | 35 to 41; 8 to 15 |
| Awning, sun | 23; from the cab 27 | 22 to 28 |
| Wall under the west canopy | 55 to 57, its band 60 | 54 to 59 |
| Ramp bands, shade | 23 | 16 to 24 |
| Roofs; deck; parking | 60; 58; 47 | 58 to 64; 56 to 62; 44 to 50 |
| Glass, ramp side; street side from the cab | 13; 44 | 12 to 45 |

- **One paint at two slants measures 4 L\* apart.** The awning reads 23 from the street and 27 from the cab, so `#544A4B`, worked out for both, came out at 28.2 from the cab and `#514748` took its place.
- **Four wall paints were darkened once after stills:** the first figures of the brief came out 3 to 10 L\* too light in sun. From the cab the hall now stands 23 under the pale walls. The lightest OSM wall facing the same way measures 68, so the pale walls do not stand out.
- **At night with darkening on:** pale walls L\* 11, roofs 14, the hall 4, under the 5 to 12 asked for, and unlit glass 2, under the look guide's 3 to 12. Lit panes measure 42 to 67, and the brightest lit OSM window in the same still 79.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Sheet of marks | `wall_pale`, `band_warm`, `panel_grey`, `parking` | Strips that wrap along the wall: joints, gaps of the parking wall, ribs, stone courses, louvres, slats; the parking's stalls |
| Hall's sheet | `hall_grey` | The name, the level joint, plain paint |
| Glass, colour and light | `glass` | One pane of each kind with its bars, lit and dark |
| Roof seams, colour and relief | `roof_pale` | A seam every 3 m |

- **A pane takes its bars from the picture,** so `panes()` spreads one drawing over each cell. Panes are counted by the bars between them.
- **Read the phase of a joint, not only its step.** Seven to twelve joints in a solved photo, laid on the wall's plane, agree within a few centimetres on where the first one falls. Each roof edge has its own start.
- **The gate for the name reads letters.** It compares the first and the last letter in the file with every letter of the name, mirrored ones too, so a mirrored name fails.

### Still open

- **The glass corner south of v -21.4.** NAIP 2024 has a roof there; the news film of 2025 shows a sunlit wall facing the street at v -21.4. Built as a closed pale wall to v -23.4.
- **One upright tick on the wall behind the east canopy,** seen from the street. Not traced.
- **The low wing's ramp side behind the tents.** A door and three panes are measured, u -8.7 to -14.4; west of that the wall is plain.

## New terminal

Built by `scripts/scenery/kmry/new_terminal.py`: about 4,500 triangles, 0.3 MB, 7 materials, 5 images. It is the building of 12 November 2026, closed, finished and unlit. Sizes are in [its brief](briefs/kmry-terminals.md).

### How it is put together

- **It uses `common/shell.py` with the old terminal.** A script gives that file its drawn ground and its `Rules` for roof edges once, and builds with `mass`, `block` and `edge`.
- **Let one shape stand in another instead of ending two at one line.** The low block's edge stands 0.6 m in over the black box, the raised roof's walls go down to the ground, and each retaining wall runs into the building's end.
- **One plate is the concrete base of the whole south side.** Three walls end to end drew a line at both corners of the courtyard. A plate 0.025 m in front still showed them from 90 m; at 0.12 m they are gone.
- **Three traps of `Mass`, each stopped by the build or a gate.** A `taper` as wide as the rim folds the end of a dive and leaves open edges: the terrace has 0.45 beside a rim of 0.5. A second fall that ends along a dive needs a corner in the outline there. A slab 0.45 m thick has room for 0.07 m of fall beside its dive.
- **A lower deck can open a slit in the wall beside it.** The black box's soffit climbs to 3.38 at its back; with the terrace's deck at 3.34 there, the undercroft showed through the box's west wall. A plate behind that wall closes it.

### What the photos corrected

- **The terrace's front beam is black,** in line with the box's panels (photo 154); the brief has concrete.
- **Window D has braces too,** in its western 18 panes (photo 154). At 1.5 times the glass the app showed none, so they are 2.5 times.
- **The box's north-east corner is black down to its foot** (photo 160), and the concrete retaining wall goes on 1.6 m under it, to u 77.5.
- **The undercroft's walls stand 0.3 m back,** at v -3.1, their piers 0.15 m (photos 154 and 157); the brief had 0.8 m.
- **Eight of the ten columns stand 2 m farther east** than the brief had them: read on the ground line of three photos, within 1 m.
- **The groove in the retaining walls runs 1.0 m under the top,** not 0.55 (photos 154 and 160).

### Seen in the app

- **A hidden face shows when it is seen nearly edge-on close behind a wall.** The app takes a pixel's depth at its middle. It shows while the angle to the line of sight is above 0 and under d / (2 f b): d the distance, b how far behind the wall it begins, f 1663 pixels at 60 degrees and 7292 at 15. So: a steep drop behind the rim, a deck that begins 1.5 m back, and a fall greater than the cab's look down.

  The stills confirm it. The three big roofs have a rim 1.0 m wide that falls 0.166, a drop from 1.2 to 1.5 m, and a deck that falls 0.008 a metre away from the cab, which looks down on it by 0.0032. All dashes the rule traced on both terminals are gone, and so are two upright lines.
- **With terrain flattening off the cab's eye stands 10.3 m higher over this building,** 19.8 m over its origin, and looks down on the roofs by 0.022. Decks that lean 0.008 then show as five dashes, 7 to 10 pixels long, on the west end at 15 degrees. A fall of 0.023 over 12 m would end most of them by the same rule, and draw more from an eye 2 m higher.
- **A sliver of deck that is really in sight draws the same dots as a hidden one.** From still 13 the last 0.03 m of the east canopy's deck showed over its edge. The canopies fall 0.014 over 5 m, which hides it.
- **The ground is where the brief has it:** 27.16 m at the origin with terrain flattening on, 30.74 with it off, and equal at four more points.
- **At noon the west end is in shade,** so black and white stand 23 L\* apart from the cab; the brief asks for 20 then and 30 at dusk. At dusk they stand 36 apart.
- **In late December the app is dark at 17:00;** dusk stills were taken at 16.6 hours.

| Part | L\* measured | Brief |
|---|---|---|
| White panels, sun; shade | 72; 34 | 65 to 73; 32 to 42 |
| Black panels, sun; shade | 32; 11 | 27 to 33; 5 to 12 |
| Concrete, sun; shade | 55; 21 | 51 to 57; 19 to 28 |
| Pale metal, sun | 63 | 58 to 63 |
| Roofs | 68 | 67 to 73 |
| Glass; undercroft | 13; 6 | 12 to 45; under 30 |
| Night, darkening on: white; roofs; glass | 13; 15 to 17; 2 | 11 to 17; 11 to 17; 2 to 12 |

- **Four paints were darkened once after stills:** `black_panel` to `#606365`, `white_panel` to `#D4D5D3`, `concrete` to `#A7A39B`, `pale_metal` to `#B6B8B9`.

### Still open

- **Five dashes on the west end from the cab at 15 degrees with terrain flattening off,** on the walls under the roof edges and on the base below the terrace. With it on, only dots of 1 or 2 pixels are left.
- **The decks lie up to 0.56 m under the brief's levels** at their far ends, the price of the two falls.
- **The west end of the black box and the start of the west wall** stand about 1 m farther west in photo 154, 17 pixels in still 15. Only that photo shows them; check on the next NAIP photo.
- **Place and wall ends are good to 2 to 4 m and 10 m.** Check them on the next NAIP photo, and finish the model from photos once the building opens.

## Del Monte hangar

Built by `scripts/scenery/kmry/del_monte_hangar.py`: about 2,200 triangles, 0.2 MB, 8 materials, 3 images. Sizes are in [its brief](briefs/kmry-hangars.md#del-monte-hangar), corrected where this build measured something else. The doors stand shut, as in October 2025.

### How it is put together

- **Walls, roof, front and door are one closed shape,** made face by face with `Shell`. No two walls meet end to end, so there is no joint to draw a line. Only the shed, the lamps and the rod are shapes of their own.
- **A face with marks on it is cut by one triangulation,** `painted()`, which also holds the lines where the darkening at the ground changes. Cut afterwards, those lines left slivers with no area and the build stopped.
- **Do not round the corners of a mark before that.** `split` rounds to five decimals. On a slanting edge that lies off the line by a hair, and the triangulation made slivers of it.
- **Bars inside another shape end at 45 degrees,** top and foot. As level discs the rod's and the stem's ends failed the gate for hidden faces.

### What the photos corrected

- **The pylons carry a lattice, not two boxed crosses.** Between the two crosses stands one diamond. No dark line runs where the lower cross would have its top edge, in four frames. All lines run at 45 degrees and the arms are 0.55 m wide, not 0.9.
- **The stepped band is sunk between two faces of one plane.** The strip at the building's corner runs from the ground to the top without a step.
- **The east pylon is the west one mirrored, 0.15 m higher** and 0.17 m farther out, as its door head and wall top are.
- **A street lamp's head stands on the east corner,** where the brief had a second flood lamp by symmetry.
- **The lines under sunk edges are far darker than a shade of 0.85.** They have 0.34 to 0.49 of the wall's light. They are built at 0.60, the look guide's limit.
- **Read a wall's chroma beside something known to be grey.** In the film of October 2025 the east wall measures C\* 7 to 13, and the concrete apron in the same frame 10.

### Seen in the app

- **The app's sun shines through the building into its own recesses.** Its shadows are those of aircraft only by default. The west jamb and the ends of the leaves, which look along the wall, drew pale upright lines on a front that has no sun all winter. Such faces are at tone 0.60 and 0.30 now.
- **A threshold is painted as the door it stands under.** In a lighter paint it read as a pale sill 0.3 m high, which no film shows; the darkening at the ground then draws the dark foot line the film has.
- **A vertex tone does not dim a reflection.** The floor's top, seen edge-on toward the sun, stayed a pale line of L\* 35 to 42 at tone 0.16 and of 34 to 37 at 0.06, and the ends of the leaves drew a pale hairline. Only the material's reflection takes them away: `door_grey` has reflection 0, the floor's top is painted with it at tone 0.30, and both lines are gone. The price is a door 3 L\* darker and a little less blue.
- **Seen from the runway, the roof shows through the crown.** From 1 km, 15 m up and 15 degrees wide, five dashes 6 to 8 pixels long and one high stand on the crown, up to 16 L\* over it, and a broken pale line runs along the front's top. They stay in place when the camera moves 0.5 m.
- **From 300 m, 5 and 40 m up, no dash shows, and from 3 km none can be picked out by eye.** **Accepted in the review.** The predictor says no rise of the roof under the front's measured top ends them: 96 pixels as built, 62 to 83 with a wedge behind the crown, 19 with the last 10 m of the whole roof rising 0.06 m. It also expects them from 300 m with the eye 14 m up, where no still was taken.
- **A relief of 0.012 m on a wall the noon sun grazes swings 8 L\* from rib to rib** and beats at 3 pixels a rib. Check such a wall at noon from the cab, not in low sun. At 0.005 m the east wall swings 4.
- **From the cab no edge draws a dash,** at 25 and 15 degrees with flattening on, and at 25 and 15 with it off.
- **The ground is where the brief has it:** 16.15 m at the origin with flattening on and 17.40 with it off, and equal at five more points.
- **The outline of OpenStreetMap is gone,** with flattening on and off, and both neighbours stand as before.

| Part | L\* measured, C\* | Brief |
|---|---|---|
| Back wall, sun; low sun; dusk | 62, 6; 63, 5; 29, 2 | 58 to 65 |
| Front, shade; its back from the cab, sun | 30, 10; 63, 18 | 24 to 31; 58 to 65 |
| Door leaves, shade; its ribs and grooves; the dark lines | 22, 1; 24 and 16; 4 to 12 | 17 to 25 |
| Door's floor, shade: front; top, seen edge-on | 13 to 14; 17 to 21 | no lighter than the leaves |
| Box lamps, shade | 13 to 22 | under the wall's 30 |
| Roof, sun; low sun; flattening off | 68; 55; 72 | 64 to 72, never over 80 |
| Roof edge, sun; red lamp, sun | 38; 44 | 30 to 38; 30 to 45 |
| Night: back wall; front's back; roof | 22, 6; 25, 16; 37 | under C\* 7 from the cab |
| Night, darkening on: the same | 10, 6; 14, 14; 17 | 8 to 17 |
| Night: flood lamp; box lamps | 79; 60 | under the lit OSM windows, 87 to 91 |

- **The metal walls were changed once,** from `#C8B3A2` to `#C2B5A9`: the first measured C\* 9.6 at night from the cab.
- **The leaves are 8 L\* under the front,** the far end of the photo's 2 to 8.

### Measuring it

- **The solved cameras hold at both ends.** At 2:52 the east corner falls 5 pixels from its place in the film, the crown 3 and the west corner 11; at 2:54 the west corner 7. Laid over the straightened frames, the lattice runs along the film's lines.
- **Turn the photo, not the app's camera.** A stills plan has no roll. Straighten the frame, turn it by the solved roll about its middle, and lay the still over it.
- **Half the lidar returns lie within 0.023 m of the roof,** and within 0.021 without its last 3 m before the front, which lie 0.08 m lower.
- **A model hidden in one view of a stills plan stays hidden in all later ones.** Put that view last.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Ribs, colour and relief | `side_metal`, `door_grey` | Sixteen upright ribs, 0.30 m apart, on a tile 4.8 m wide and 40 m high. Lower half for walls, relief 0.005 m; upper half for the door, grooves at tone 0.65 and relief 0.012 m |
| Lattice, relief alone | `front_tan` | The seven sunk fields of one pylon; the east one reads it mirrored |

### For the terminal's runs

- **The hangar's west edge stands at u 21.3 in the terminal's frame,** 0.7 m from its eave at 20.6. It runs from v -20.1 to 14.5, and its roof is 10.4 to 12.0 m over the hangar's zero, which lies 0.5 m higher.
- **`front_tan` can be used as it is.** It measures what the table above says; at night it is C\* 16, so a wall the controller sees needs a paler one or an exception.
- **Shade under eaves, in arches and beside balconies has to be painted:** the app's sun lights them through the roof.

### Still open

- **The shed's roof is 0.06 m higher than the lidar has it,** at the brief's figure.
- **The back wall, the number of leaves and their depth** rest on no measured photo.

## Del Monte terminal

Built by `scripts/scenery/kmry/del_monte_terminal.py`: about 10,200 triangles, 0.4 MB, 10 materials, 5 images. Sizes are in [its brief](briefs/kmry-hangars.md#del-monte-terminal), corrected where this build measured something else.

### How it is put together

- **All roofs and walls are one closed shape, made by a boolean union.** Each roof is a slab whose top is the lowest of a few planes, each mass a block under the same planes. Blender's exact solver cuts the valleys, eaves and walls where they meet, so nothing lies hidden behind a wall and no two walls meet end to end.
- **A face carries its paint through the union as a material slot.** Tone, tile coordinates, the darkening at the ground and the shade under the eaves are worked out afterwards, from where each face lies.
- **Faces inside the building have a paint of their own, `INSIDE`,** and the build stops when one is left in sight. That found every hollow between two roofs.
- **Check that each shape is closed before the union.** An open one does not fail: the solver keeps the faces it should take away.
- **Two roofs of one sloped plane touch, and never overlap.** Overlapping, they left slivers. `SEAM` is that line for the slope behind, and the east wing's two roofs are cut along their hip and valley.
- **Cut triangles, not hollow faces.** `bisect_plane` across a face with a notch joined the wrong corners and left open edges. `parted()` makes triangles first.
- **Shade the cut shape in triangles.** A cut leaves a corner on the slanting edge of the face beside it, and `Shell` then filled in a triangle without area there, which opened the shape. `shaded()` ends with `triangulate`.
- **A pit is one more step of the union,** a `DIFFERENCE`: the block's sides become the pit's sides and its foot the floor, each with its own paint. The plant's wells are made so.
- **An end that is lit as a level face has to lean back.** The gate for normals refuses an upright face with an upward normal, so a cap's end leans 0.35 m a metre.
- **Caps, lanterns, roof lights and the chimney are shapes of their own,** so the gates can count them. A cap's foot is a V and a lantern's lid hangs at its rim, since level faces there fail the gate for hidden levels.

- **Panes are cells of the wall, and so are their frames and bars.** The films show dark timber round panes as light as the wall. `pane()` lays the timber first and one cell of glass for each pane on it, so only the glass reflects. It costs triangles, and no bar needs a picture.
- **The glass picture has one column for each kind of light,** dark at the sill and lighter at the head. A pane carries its window's foot and head, so the fall runs over the whole window, and every leaf is lit or dark as a whole.
- **A cut for a tone needs room at the corners.** The lines where the tiles change their shade left slivers beside the hips, whose texture direction was wrong. `cut` now lets a corner within 0.08 m take the line.

### What the photos corrected

- **Solve the cameras on both buildings at once.** Solved on the terminal alone they fitted its roofs within 6 pixels, yet put the hangar's back corner 55 pixels off and every wall behind the fronts 0.8 m too near. With the hangar's corners in the solution, the points used in both front frames fall within 4 pixels, each free to move by its own error and with one reading (the far eave corner at 2:54) left out. Corners as they stand in the file miss by 3 to 16.
- **The middle has depth.** The brief had arches, gallery and glass nearly flush. The posts stand 0.5 m before the arches, and glass and gallery wall 1.05 m behind them, in one plane. **Measure depth from something whose place is known in the same frames.** Three frames 50 m apart put the arches anywhere from v 7.8 to 8.4, but always 2.4 m before the roof lights, whose place two aerial photos give. The slant from east to west is the cameras', since the roof lights show it too.
- **The west side is in the film,** from 2:59 to 3:02, two seconds after the frames the brief used. A room stands out under the low roof there, with its door facing the ramp.
- **The low roof has a hip at both ends.** The lidar's returns fall to the eave's height at v 11.9 and -0.8.
- **The roof lights lie 0.75 m farther down the front slope.** Two aerial photos laid on the eaves agree, and so does the film.
- **Look at both sides of a court.** The brief had one inner wall's windows; the frames taken from the other side showed the second wall's.
- **Seventeen lanterns, not seven,** each 0.30 by 0.53 m. They show best on the walls seen at an angle.
- **Eaves are 0.18 m thick,** as the brief has them: 0.18 to 0.22 on five eaves. Posts, chimney and lanterns were not as thick as it said.

- **Lay the film on the wall's plane to read bars.** With the solved cameras each frame gives a flat picture of a wall at 100 pixels a metre. The wide windows have four leaves of two panes, three high, where the brief had six panes; the west windows are plain sheets, but for one of three.
- **The panes are as light as the wall beside them,** L\* 37 and 35, from the bright apron and sky before them. At the brief's reflection of 2 they measured 15 in the app under a wall of 30; at 5 they measure 30. **Only those that face the open apron.** On the inner and west walls the film's glass is dark; there reflection 2 is right.
- **The balcony's bars stand 0.104 m apart,** the same in three readings from two frames.

### Seen in the app

- **A pale line from a flat face is reflection, not paint.** The gallery's floor drew one from 300 m, 40 m up: L\* 47 between 14 and 19. With no reflection at all, in `tan_matt` tinted to the timber's colour, it measures 19 under a beam of 30. A darker tone alone had only taken it from 50 to 47.
- **Give the same matt paint to walls seen along their length.** The wings' sides toward the arches and the east wing's outer side mirrored the sky and drew pale upright strips. In `tan_matt` the outer side measures 30, as the front does. Without the sky's blue the tan turns ochre, C\* 13 beside 10; a tint of 0.76, 0.80, 0.90 takes it back.
- **Relief cannot draw barrels on a slope the sun runs along.** The channel's own tone has to: at 0.90 the north slopes swing 2.5 L\* seen from the ramp, at 0.70 5.5, at 0.60 7.3. From 173 m at 60 degrees they swing 2 at most; at 15 degrees 22, alike in two stills 0.5 m apart.
- **Dark timber needs little reflection too.** `#4A4744` at full reflection measured L\* 21 in sun and turned blue at a flat angle. `#504C48` at 0.3 measures 19 in sun and 4 in shade.
- **A tile picture seen flat blurs in both directions.** From the ramp the slopes are squeezed five times, and the renderer picks the smaller picture for both ways, so the barrels vanished. A picture of 256 by 64 pixels, fewer up the slope, keeps them in sight from the ramp, and from 173 m the roof is calm in two stills 0.5 m apart.
- **Only a cap's crest is pale.** Lit as a level face all round, caps drew bands 0.25 m wide and 15 L\* over the tiles. The film has one thin pale line between two dark ones. The sides need a paint without reflection: at tone 0.60 in the tiles' own paint they still mirrored the sky, L\* 63. That paint needs a greyer tint as the walls do, or the caps draw an orange line round the roofs.
- **A hip need not run into the corner of the eaves.** On the west wing it meets the eave of u -0.75 before the front one, and a cap ended by v alone hung before the timber as a ball. `hip_end()` stops at the first eave.
- **A cap's foot has to go well under the tiles.** Upright, its lowest 4 cm drew a dark line along the ridge; flared and ending 1 mm under them, a dotted one. It ends 2 cm under them.
- **From the cab only the south-west corner shows,** as the brief worked out, with flattening on and off. With night on, one lit window of the south wall is in sight.
- **The hangar hides the terminal from bearing 137,** where the brief has the tiles judged from afar. They were judged from the same distance at u -62, v -162, which no building stands before.
- **The ground is where the brief has it:** 15.26 m at the origin with flattening on and 17.09 with it off, and within 0.01 at four more points.
- **The outline of OpenStreetMap is gone,** with flattening on and off.

| Part | L\* measured, C\* | Brief |
|---|---|---|
| South wall, sun; front, shade | 62, 17; 28 to 30, 10 | 58 to 65; 24 to 31 |
| Tiles, sun; from the air; north slopes from the ramp | 57, 18; 62, 22; 52, 12 | 50 to 64, C\* 20 to 30 |
| Tiles in low sun, from the cab | 53, 17 | under 80 |
| Timber, sun; shade | 19; 4 | 9 to 18; under 8 |
| Wall behind the gallery; inside the arches | 22; 22, 9 | none |
| Wings' inner sides, shade | 27, 9 | C\* 7 to 11 |
| Beam under the gallery; the wall under it | 30; 26 | 30; 24 to 27 |
| Ridge caps from the ramp: crest; sides and ends | 62; 44 | crest at most 3 pixels over 60 |
| Balcony's middle | 16, 0 | 11 to 18, C\* under 6 |
| Panes, front; south; east and west | 30; 32; 15 to 16 | 15 to 32 within 300 m; 12 to 20 |
| Lanterns by day, sun; shade | 62; 29 | 55 to 65 |
| Night: lanterns; lit panes; half lit | 69; 54; 37 | under the lit OSM windows, 87 to 89 |
| Night: front; south wall from the cab; tiles | 24, 16; 25, 16; 28, 20 | 8 to 17 |
| Night, darkening on: front; south wall from the cab; tiles | 13, 14; 14, 14; 16, 17 | 8 to 17 |
| Unlit side panes at night, darkening off; on | 4; 2 | 2 to 12 |

- **Loaded from a stills plan, without installing it.** A view's `prepare` imports `/utils/groundedModel.ts` and hands `addGroundedModel` the GLB as a data URL. Such stills run about 10 L\* darker in the shade than the installed model, whose fronts measured 28 to 30 without a change of paint: judge tones only after the install.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Tiles, colour and relief, 256 by 64 | `tile_clay` | Four rows of barrels by three courses; caps and tiled edges sit on the top of one barrel |
| Glass, colour and light, 512 by 64 | `glass` | One column for each kind of light |
| Rail, 256 by 16 | `rail` | Eight bars, tan between them, since nothing may be seen through |

### Still open

- **The far north-east eave tip** stands 16 pixels from its place at 2:56. The lidar has it where it is built.
- **The south side** rests on no photo.
- **Left out:** the lamp on an arm at the west wing's corner, downpipes, vents on the roofs, and the thin bars of the gallery's rail.

## North-side hangars

Built by `scripts/scenery/kmry/north_hangars.py`, one GLB for each hangar. A has about 1,050 triangles, 8 materials and 3 images, B about 870, 8 and 2, C about 1,710, 4 and 2, D about 1,470, 7 and 3, and the largest has 0.1 MB. Sizes are in [the brief](briefs/kmry-hangars.md#the-four-north-hangars), corrected where this build measured something else.

### How they are put together

- **A and B are one closed shape each, made face by face with `Shell`.** A lower roof ends at the higher wall, and that wall begins at the roof's line, so nothing lies hidden inside. Only lamps and roof plant are shapes of their own.
- **C and D are a closed shape for each part,** since theirs meet at many heights. A part runs on by `JOIN`, 12 mm, into the one it meets. Without it `measure.shells` welds the corners that two parts share and reports open edges; with 50 mm a roof already lay hidden behind a wall.
- **Two outer walls that meet stand 0.03 m apart in depth.** Where they shared one plane over those 12 mm, the app drew a dotted line down the joint, and the build's own test for faces in one plane did not find it.
- **`massing()` makes a part under several roof planes** that meet in ridges and valleys, and finds its outer walls by itself: they stand under each edge that only one plane has.
- **Two planes meet cleanly only at corners that both name.** A corner of one lying on the side of another left open edges on the hood's ends and under a pier's cap. The faces are cut there now.
- **`rounded()` shades a round roof smooth** after `Shell` has made it flat.
- **`banded()` makes a wall and the flush band along its head,** also under a sloping roof. **`side_part()` makes a lean-to** whose roof stands out over its outer wall, with the soffit level at the edge's foot, since a soffit higher than that shows through the edge.
- **`dark_room()` makes an opening:** back wall, jambs, ceiling, floor and the front under the floor. The wall it stands in leaves the place open with a cell whose look is `None`.
- **A lit pane is a material of its own with a plain glow,** cut inside its bars, over the same picture as the dark ones. It saves the picture of the light.
- **Count panes by the picture.** Each pane spreads its picture once, so the areas of its triangles in the picture add up to 1, however they are cut.

### What the lidar and the films corrected

- **A has a parapet.** The brief said that no roof of the six had one. In the lidar 96 returns lie at 10.23 m, up to 1.2 m over the roof, in a line round the office, the east side and the back as far as u 12.5. In all three films it is the pale strip over the front slope, left of the office. **Look at the lidar's returns over a fitted roof plane, not only at the plane:** a fit throws a parapet out as noise.
- **A dark spot under a lamp may be its shadow.** A's lamp boxes were 0.9 m high in the brief. In the film of August 2026, with a high sun, box and shadow together measure that; in December and November the shadow lies to the side and the box is 0.28 m high. The same shadows give the reach of a lamp: 0.85 m on B, and 0.12 m for A's eave.
- **The lidar holds lamps.** Three of B's four have one or two returns each, on top of their heads. The brief's places were 0.1 to 0.3 m off, since they took the shadow in.
- **B's west wall stands at u -24.7, not -25.1.** Its corner fell 7, 4 and 6 pixels west of its place in three films while the east corner fitted within 3. With the wall moved it falls 4.0, 0.7 and 0.7 pixels off. Along B and A the lidar's outermost returns lie 0.15 to 0.7 m outside the walls.
- **B's side roofs stand out 0.5 m over their east walls,** in both films that show them.
- **A has seven green doors.** A small hangar hides the first in two films; the frame of November 2025 shows it.
- **C's beam is a small roof.** The brief had a level bar. In the lidar 127 returns climb from 9.62 m at its front edge to 10.15 m, 1.6 m farther back, and in the film of November 2025 its top is lit over a darker front. With that shape its ends fall 1 to 4 pixels from their places in three films.
- **The shadow of a roof edge tells how deep the doors under it stand.** C's hood throws a shadow 0.5, 1.3 and 2.1 m long on its leaves, the same in two frames, so they run on three tracks. The brief had two, in another order. The lengths give the order and the even steps, not the metres.
- **D's office has a shingled edge 3.5 m high** round a flat roof sunk to 2.8 m. A fit of the roof alone hid 70 returns, as A's parapet was hidden. Two small ridges behind the hall came out in the same way, by drawing the returns in section.
- **D's piers are 2.5 m deep, not 0.7.** The lidar has their tops from v -18.4 to -16.0, and the August film shows the west face of the east one.
- **NAIP says which roof is which.** D's back is brown shingle in all four years, but only the back slope of the small gable beside it.
- **Solve a camera once more in the frame of the building behind.** The camera of C's film frame, turned into D's frame, gave the office's windows and door from 550 m.
- **Three films from three places beat one good camera.** What stays in one place on the wall in all of them is on the wall; what moves is a shadow or stands before or behind it.

### Seen in the app

- **A roof that lies along the line of sight draws a dash through whatever stands far before it.** From the cab, 15 degrees wide, one dash 10 pixels long stood on the box at A's front edge. The back slope behind the ridge, 17 m farther back, fell 0.018 a metre along a sight line that falls 0.021.
- **Gate 3 cannot find it,** since it looks 3 m behind a wall; the dash predictor named the face at once. The roof now falls 0.045 over the first 1.2 m behind the ridge and a little less after it, at most 0.03 m under the lidar's plane. The predictor and the stills find none since, from the cab with flattening on and off and from 300 m and 1 km.
- **Compare the stills with the model's own faces to look for dashes.** Draw the GLB with the still's camera, keep the pixels well inside one face and above the ground, and look there for rows lighter or darker than those beside them. Of the many rows a plain search finds, only real ones and the edges of neighbours are left.
- **D's grey east roof did the same,** through the pier and the open door 6 m before it: it lay within 0.007 of the line of sight. It falls 0.02 a metre to the back now, 0.11 m off the lidar at most. The predictor finds no run of three pixels on any of the four, in nineteen views each: from the cab at 15, 25 and 60 degrees with flattening on and off, and from the runway.
- **Behind a parapet a roof has to climb to it.** A's roofs rise 0.10 m over their last 0.6 m, and the office's 0.24 m toward its front. At the office's east side such a strip would turn toward the cab, so there is none; its roof is as pale as the parapet before it.
- **A tone that changes at a line without a joint shows as a crease.** A's west wall had two tones that met under the ridge, seen from 75 m. Walls without pipes now change their tone gradually (`swell()`).
- **Ribs of 0.005 m with sides at tone 0.97 showed three to ten times stronger than in the films.** They are 0.002 m and 0.985 now. Measure the tone from column to column in film and still.
- **A climb against dashes shows its own free side from elsewhere.** Lean it and give it the roof's paint. Beside D's piers the upright sides stood as dark wedges, from the runway and in a film's own frame.
- **A leaning side has to run on under the roof it comes down to.** Its first foot ended level with the roof, and the top of the wall under it showed as a row of dashes along that line. The dash predictor did not find them, since it leaves out the edges between faces; the close stills did. It ends 0.05 m lower now, and three faint dots are left in the still beside the office.
- **The hangars stand 1.16 to 1.56 m apart in height, each from the next, with flattening on,** so one still cannot be laid over the film for both. Take the film's camera once in each hangar's own frame.
- **The ground is where the brief has it:** 17.25, 18.81, 20.15 and 21.31 m at the four origins with flattening on, 15.36, 15.13, 14.83 and 14.50 with it off, and within 0.03 at sixteen more points.
- **The bars between panes read once they lose the glass's reflection.** The alpha of the pane's picture keeps a tenth of it on them (`dull_bars()`); before, A's bars were there and could not be seen.
- **A warm wall turns brown at night through the tone curve, and a trace of the missing colour cures it.** The curve takes the lowest channel off all three. A's and B's walls give off (0, 0.004, 0.010) and (0, 0.012, 0.020), which the app keeps off by day: C\* fell from 11 to 6 and from 16 to 8, and by day both read the same as before. At (0, 0.014, 0.022) B had the right C\* and was blue-green with darkening on.

  Blue alone reached the same C\* and made B plum-coloured, violet with darkening on. Work the tint out with the curve's own formula for darkening on and off, and look at the hue as well as at C\*.
- **All four outlines of OpenStreetMap are gone,** with flattening on and off, and the small hangars before them stand as before.

| Part | L\* measured, C\* | Brief |
|---|---|---|
| A: ribbed walls, sun; from the cab | 57, 10; 55, 10 | 54 to 61 |
| A: office; pale edges; doors | 63, 6; 72, 5; 36, 8 | 61 to 68; 70 to 76; 30 to 38 |
| A: roof, sun; low sun | 65 to 67; 54 | 60 to 72, never over 80 |
| A: office panes | 30 to 31, 7 | 15 to 32 within 300 m |
| B: front, sun; from the cab | 57, 16; 56, 17 | 56 to 63, C\* under 26 |
| B: opening; its west jamb | 11, 4; 4 | 4 to 16 |
| B: red roof and brown roofs from above; seen at a slant | 46 and 42; 54 and 47 | 40 to 47 |
| B: roof edge; wide door | 42; 71 | 36 to 48; 70 to 76 |
| C: leaves and gable, sun; from the cab | 62 to 63, 2; 61, 2 | 61 to 68 |
| C: back, middle and front leaf under the hood, h 8.9 | 52; 55; 60 | 37; 39; 45 in the film of August 2026 |
| Ribs, deviation from column to column in L\*: C's gable, twice; B's front | 0.25 and 0.18; 0.13 | 0.05 and 0.11; 0.09 in the films |
| C: roof; hood and rim | 58 to 64, 4; 42 to 48, 7 | 55 to 68; 36 to 48 |
| D: walls, sun; rail and caps | 62 to 63, 5; 71 | 61 to 68; 70 to 76 |
| D: white roofs, sun; low sun | 68 to 69; 55 | 60 to 72, never over 80 |
| D: shingles, front; west; office panes | 35, 3; 31, 2; 28, 6 | 25 to 37; 15 to 32 |
| C and D: openings | 11, 4 | 4 to 16 |
| Lamp heads of A and B | 19 to 21, 3 | near black in the films |
| Night, from the cab: A; B; C; D | 21, 6; 23, 8; 24, 3; 25, 5 | at most C\* 7 in the look guide, 7.8 for B |
| Night, darkening on: A; B; C; D; openings | 8, 1; 11, 1; 10, 3; 11, 5; 2 | 8 to 17; 0 to 5 |
| Night: lamps; lit panes | 76; 54 | under the lit OSM windows, up to 91 |

### Measuring them

- **Half the lidar returns lie within 0.022 m of A's roofs,** within 0.011 of B's, 0.015 of C's and 0.017 of D's.
- **The solved cameras hold at both ends.** Corners in the finished files miss their places by 1.2 and 1.3 pixels in A's film of December, 2.2 and 4.0 in August, by 0.7 to 4.0 for B in three films, by 1.4 to 4.1 for C in three frames and by 1.4 to 2.6 for D in three.
- **The camera of December probably stands farther west than solved** (a guess). From its solved place A's back box should show beside the front one, as in the August film, and it does not. Readings on the front's plane are not touched by that.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Ribs, colour and relief, 512 by 64 | `rib_tan`, `salmon`, `panel_pale`, `wall_cream` | Sixteen upright ribs, 0.30 m apart |
| Office pane, 128 by 128 | `glass`, `glass_lit` | One pane, darker at the sill, with half of each bar round it; the alpha is how much reflection each spot keeps |
| Office pane of D, 128 by 128 | `glass_porch` | The same for smaller panes |

### Still open

- **C's leaves carry a soft darkening under the hood,** since the app draws no shadow on a scenery model.
- **How far apart C's tracks stand** is chosen, 0.35 m, to fit between the hood's edge and the wall.
- **B's low dark opening** is seen in one film alone, over a fence.
- **Left out on C and D:** the poles on C's hood and the lamps inside it, the small vent on D's roof, the lamp under its gable, the masts on its low roof, the fences and the brown planting along the office.
- **C and D may have changed after August 2026,** and their doors slide.
- **How far A's first door reaches to the west** is hidden in every film; it is built 1.0 m wide.
- **Backs and east sides** rest on no photo.
