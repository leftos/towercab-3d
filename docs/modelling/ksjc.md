# KSJC: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksjc.md), the sizes in the briefs of the [tower](briefs/ksjc-tower.md), of its [cab](briefs/ksjc-cab.md), of [Terminal B](briefs/ksjc-terminal-b.md), of the [hangar row](briefs/ksjc-signature-hangars.md), of [Terminal A](briefs/ksjc-terminal-a.md) and of the [rental-car garage](briefs/ksjc-rental-car-garage.md); what holds for every model is in [the guide](README.md).

Tower, Terminal B and hangar row are complete and installed, and have been seen in the app by day, in low sun and at night. Terminal A and the rental-car garage are complete and installed, and have been seen in the app by day, in low sun and at night. The tower is the present one: it is replaced when the new one opens.

## Control tower

Built by `scripts/scenery/ksjc/tower.py`: 3,200 triangles, 0.3 MB, 12 materials, 4 images. The base building and the small buildings beside it are part of it.

### Measuring the real tower

- **The outline fits both solved photos.** Rim, fascia, shaft and whips lie within a pixel or two of the photos of February 2024 and of the FAA assessment, and the base building's roof line does in the second.
- **On the west side the walkway looks 0.2 m too low in the 2024 photo.** Rail and edge stand about 3 pixels higher there than in the model. The lidar settles it: half its returns on the deck lie within 0.03 m of 23.4 m on all four sides, and those on the rail at 24.3 to 24.45 m. The assessment's photo agrees with the lidar.
- **The foot of the walkway's edge is less sure than its top.** The 2024 photo puts it up to 0.3 m higher than the 22.9 m built, the assessment's photo about 0.1 m.
- **The west pier ends where the first pane starts,** 1.4 m from the corner. The brief's 1.5 m would cover 0.1 m of that pane.
- **The app draws the ground 0.55 m higher with terrain flattening off.** It lies at 14.63 m with it and 15.19 m without, and `height` alone puts the eye at 25.76 and 25.20 m above it. The manifest's `heightAboveGround` of 25.76 holds it there in both.

### Building it

- **A whole cab needs one list of levels.** `eight` gives the corners of a level from its height and its distance to a long and to a short side. Walkway, wall, glass, fascia and coping are then bands between two levels, and nothing can leave a ledge at the sill.
- **Build a turned building on its own axes, then turn it.** The base building stands at 44.5 degrees to the tower. `turned` turns the points and the normals of a finished shape, so every size in the script is the brief's own number.
- **Cut a recess and its piers into one closed shape.** Each side of the base building is a row of lengths, either pier or recess. Both share the points at the pier's edge, so band, floor, soffit and back wall close without an overlap.
- **Cut a link where it enters a slanted wall.** The link's level roof would run on up to 0.8 m inside the shaft, hidden close behind its wall. Its outline follows the shaft's face instead, 3 cm inside it.
- **Cut the hidden end of a post on the slant.** The feet of whips and lamp posts face down and toward the axis, and the heads of the rail's posts slope inside the rail. No level face is left inside the rim or the rail, and none has to be excused in `LEVELS_LEFT`.

- **Run the glass bars down to the walkway.** The cab's wall is not drawn from inside, so bars that end at the sill hang in the air before the controller. Glass and wall lean alike, 0.24 m out for each metre up, so each bar runs straight on and ends 3 cm under the deck. Outside it makes a rib of 5 cm on the wall.

### Seen in the app

- **Glass that stands upright mirrors the sky, whatever its paint.** With a reflection of 5.5 the shaft's windows stood 25 L\* over the dark strip at 300 m and cut the stripe into a ladder. Painted `#14191C` with the cab glass's 2 they stood 8 over it. `shaft_glass` has the same paint and 1: they stand 0.5 to 1.9 over it by day on all three faces at 300 m, and 4 under it in the main photo's view.
- **At a slant the ladder comes back.** Seen from bearing 20, 74 degrees off square, the east windows measure L\* 48 beside a strip of 22. The strip is then 7 pixels wide at 300 m and a field of view of 15 degrees.
- **A roof deck 0.29 m behind the fascia drew a line across it.** The line shows from 1 km off and 40 m up, with the view zoomed to 10 degrees, at night on every side. From 10 m up it does not.
- **The deck now begins 0.64 m behind the fascia and falls 0.1 m to its middle.** The brief had its edge at 4.50 m from the axis; 4.15 m is built. Of a line up to 14 pixels long on each side, 1 to 3 pixels are left, 3.5 L\* off the fascia by day and 1.8 at night.
- **What is left comes from the sides that lie across the view.** The two sectors of the deck beside the near one neither turn away from that viewer nor face him, so their outer corners still draw a dot (worked out, not tested).
- **Look from 40 m up as well as from the ground.** The first stills, taken 5 and 10 m up, passed the same fascia without a line.
- **Bars drawn on reflecting glass vanish.** With a reflection of 5.5, pane and bar measured L\* 19.3 and 19.8 in shade. As flush cells of `dark_gap` the bars measure 3.2 beside panes of 19.3. The shaft's windows keep theirs in the image, where they cannot be seen.
- **White paint comes out lighter than the look guide's factor of 0.58 says.** The brief's `#E4E5E3` was worked out as L\* 70 in sun and measured 74 to 80, about 10 over the OSM walls. `#D3D4D2` measures 68 to 74.
- **The south strip followed the white.** `#A6958B` measured L\* 49 to 54 in sun and `#9C8C82` measures 45 to 51, against a limit of 52.
- **Dark paint did as worked out.** In noon sun the fascia measures L\* 25 and the band 25 to 29. Seen at a slant from the airfield, on bearing 110, the same fascia reaches 33. Facing a low sun squarely, the fascia reaches 31 and the band 34 to 35.
- **The shaft's night value holds with night darkening on only.** It measures L\* 12 to 13 with it and 31 without, against a limit of 17. The [KOAK brief](briefs/koak-tower-and-run-up-enclosure.md) leaves the same difference to the app's light.
- **Brick needs little red.** `#6E5F5D` measures C\* 6 in sun and in shade, but at L\* 7 in shade it reads as dark maroon.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| White tile, colour and relief | `shaft_panel` alone | One panel with the level joint at its foot. The lowest course is stretched, so that no joint falls below 6.05 m |
| Trim sheet, colour and light | `cab_glass`, `base_glass` | The cab's ramp, the lit door, a shaft window with its bars, plain glass |
| Trim sheet, colour only | `strip_panel`, `cab_panel`, `dark_gap`, `shaft_glass` | Two plain strips for each of the first three; the shaft window for the last |
| None | `base_band`, `base_brick`, `matt_top`, `pale_box`, `obstruction_light` | One colour each; `matt_top` has its two tones in vertex colour |

### The card picture

`scenery/KSJC/card.webp` is a still of the app with the tower at the right and Terminal B behind it: from u 120, v -1010, 48 m up in Terminal B's frame, aimed at u 190, v -400, 18 m, field of view 40 degrees, 13:00, no clouds. It is scaled from 1920 by 1080 and saved as lossy WebP at quality 85.

### Still open

- **A one-pixel line crosses the foot of the north face.** From 300 m on bearing 20, 5 m up and at a 15 degree field of view, it lies at the height of the link's roof and runs 1.8 m onto the shaft. That the roof shows through is a guess.
- **With terrain flattening off the bars' feet reach about ten pixels past the deck's inner edge,** since their inner side lies 5 cm inside the wall.
- **Faint dashes along the top of the base building's band.** From 300 m on bearing 230, 5 m up and at a 15 degree field of view, ten pixels in the band's two top rows stand up to 8.8 L\* off it. The likely cause is the roof, which falls 0.27 m behind the band's edge as the lidar has it. From 1 km no dash was seen.
- **The corner bars of the glass are dark, and the photo shows a pale one.** In the photo of 2024 the pale strip at the south-west corner of the fascia runs on down the glass to the sill. The brief's dark bars are built.
- **The soffit of the recess rises 5 cm behind the foot of the band,** and its floor lies close behind the yard's wall and a thin pier. Both are named in `LEVELS_LEFT`. No line was seen there.
- **With terrain flattening off, ground shows under the walkway's inner edge** from 27 degrees below the horizon, through the undrawn shaft. At the default pitch it takes the lowest part of the picture.
- **The roof of the base building is one plain tone,** where the aerial shows rows of paler and darker sheets along its edges and its valley.

## Tower cab

Finished and installed after its [brief](briefs/ksjc-cab.md): 69,141 triangles, 4.1 MB, 19 materials, 10 images, and seen in the app at noon, in low sun and at night. Built by `scripts/scenery/ksjc/cab_cut.py` and `scripts/scenery/ksjc/cab.py`; [the guide](README.md#bringing-in-another-authors-tower-cab) says how a cab is brought in, and [Oakland's page](koak.md#tower-cab) holds what the first one taught. Tower cab by DN.

### What stands

- **The room:** the sill whose top is the shelf round DN's room, the ceiling with its closing strip and the hangers of the rails, the light gun's cord, two walls and the bottom of the stair, the front of each sloped case, and the cupboard door in the stair's wall.
- **Built by the shared functions:** chairs, lamps, deep radar and office monitors, computer and flight data keyboard, emergency radio, strip printer, the microwave's body, the panels with a picture.
- **Built by `cab.py` alone:** voice panels, knob plates, clocks, wind displays, pink units, jack panels, the two knob units, radar keyboards, the microwave's handle, thermostat and fire alarm.
- **DN's, cut to their budget:** red telephone, coffee machine, computer keyboard and mouse, extinguisher.
- **DN's as the cut left them:** the sloped cases, desks and fronts, flat screens, copier, time stamp, binders, cupboards, strip holder, the flight data keyboard's tray.
- **Twelve monitors,** each a mesh and a material of one name from the table `MONITORS`, with their texture corners.
- **`cab_cut.py` writes `cab-cut.npz` and `cab-photos.npz`,** with the same fields as Oakland's; `PHOTOS` names the ten kept pictures and what is painted over on them. `REPLACED` names the groups that go before one looks what can be seen, so that nothing behind them is taken for hidden.
- **Whatever else of DN's a new device replaces goes in `cab.py`.** `rooms` gives for each device its place and the box his lies in, from the table its builder reads. A device that moves takes its box along.
- **`--tower FILE` draws the stills with another tower** than the installed one. The file has to lie in the folder of `--out` to reach the builder.
- **`PAPERS` names two boxes in which white takes the darker `PAPER`:** the shelf of binders, and the leaves in the trough behind telephone and copier. The copier's body has a paint of its own, `COPIER`, `#969795`.
- **`JOINTS` lays a dark strip before two door joints under the desk** that broke into dashes.
- **The stills `14_near_*`** show every device from half a metre. Look at them for letters and scraps after each change.

### Pictures, paint and light

- **`PLACES` says where each picture lies in its sheet:** `pictures`, a JPEG with nine kept photos and four drawn panels, and `screens`, with the wind display from the tenth photo. Drawing, texture corners and gates all read that one table. San Jose keeps no radar map, so it passes `None` for one to `write_photos`.
- **Drawn here:** the radar map, the keys of the radar keyboard, the front of the landing system, the field panels and the louvres. Everything else comes from `common/cab_screens.py` with San Jose's words, runways and paints.
- **Photo and shape fall together** on the knob units, visual range, recorders, message units and jack panels: every knob and raised key covers its own picture.
- **What glows:** the twelve monitors and `screens`. Lamps are off.
- **`cab_paints.json`** holds the paints of the painted materials for gate 14.
- **`shade` darkens the case fronts and the stair's wall as if nothing flat lay on them,** neither panel nor door. Everything else gets the shared corner shading.

### What stays open to the eye

- **The covering of the desks looks like worms from half a metre** and like fine grain from the eye. The noise is the shared `draw_tiles`.
- **The cream knob panels are the lightest things of the cab in the first view,** small as they are. The copier had led there with L\* 83; it has 60 now.

### What the cut taught

- **Corners of unequal sides are worked out, not written down.** `outline` in `common/cab_parts.py` cuts each side's line with the next, from the distances of a long and a short side. Sill, ceiling and strip all take their corners from it, and one loop, in `sill_ring`, builds every side of the sill.
- **The stair has a doorway that leads out of our tower,** beside its landing. It cannot be seen from the eye; the rays from 1.5 m beside it found it. `INNER_WALLS` closes it, and the kitchen's wall, of which DN has only the outer side.
- **Letters let into a surface leave holes in their own shape.** Dropped from the office monitors, the name was as easy to read as before. Fill such letters in the paint round them, or build the front anew.
- **Tell letters by one paint at a time.** By touch, many are part of what they stand on. `LETTERS` says in which groups and paints a flat piece under 0.06 by 0.03 m goes; the stills showed nothing torn by it.
- **`build_chairs` takes the lower corners of the back's shell for a part of the seat,** since they lie under 0.71 m. Rounded with it they came apart from the shell and left a slit at each corner, seen from behind and below. `build_all_chairs` takes them out first and puts them back as they were; the still `14_near_chair_back` shows one. Oakland's chairs have the slits.
- **`build_chairs` leaves a small hole at the foot of the post.** It takes a few faces of the star's hub for a part of the old post, which has the same paint. The collar of `chair_collars`, in `common/cab_devices.py`, covers it.
- **Triangles thinner than a twentieth of a millimetre lose their normals** on the way through Blender's exporter and fail gate 4. `without_needles` drops them.
- **Tall walls need their long edges split as well.** The stair's white walls and the blue front of the supervisor's desk showed the shading of their few corners as wedges.

### What rebuilding taught

- **DN lets his devices into holes in the cases.** A new one of the same size, set 4 mm over the front, shows a slit at its edge. `build_cases` gives each case a new front, one sheet in the outline of his. Rays square to the fronts, 1.5 mm apart, found slits the stills hardly show.
- **The same X and Y on a slope is not the same place.** His panels float up to 19 mm over their fronts. Laid down straight, a panel slides by half of that along the slope, and scraps of his stood out beside it. Correct the place, or make the box wider.
- **Tell a group by its pieces before building it anew.** The group of the thermostat held the fire alarm on the stair's wall; the thermostat hangs under the supervisor's desk. Two switches of the knob unit lay in the copier's box.
- **A plate may be let in or laid on.** Dropped, the makers' plates left a hole in the information screens' frames and in a binder's back, and none in the copier. The first are closed by `PLATE_HOLES`, the binder keeps its plate, blank.
- **San Jose's radar keyboard has its ball on the right and no tray.** The shared one has a tray and the ball on the left. `build_radar_keyboards` in `cab.py` puts the same parts together the other way.
- **`build_microwave` keeps only the metal of the author's handle.** Here half of it is painted, and all of it alone is over the budget. With `kept` at 0 nothing of his stays, and the handle is three boxes.
- **A foot's level head pokes through a leaning screen.** Under the wind display that leans back 40 degrees the foot is 16 mm deep, not 50.
- **Ask what touches what at the end.** With `MOVED` and `pegs`, all but the chairs, the lamps and the light gun is one part. With the feet alone it was 62.

### What painting taught

- **A panel darkens the corners of the sheet it lies on.** Those corners draw a soft wedge from under its edge, however finely the sheet is split. A level grid alone does not cure it; the front has to be shaded without its panels, as `shade` does.
- **`build_carpet` cuts any plane along a square grid.** `gridded` turns a plane level, scales it to the grid it wants and turns it back. Case fronts, stair walls and desk tops go that way, for fewer triangles than the author's split fans took.
- **Look into a hole that carries a picture.** The front of the jack panels' body stood before the sunk field, so the photo of the jacks was never seen, and the plain filler hid it. The body's front has a hole now.
- **Circles on a square picture are ovals on the screen.** The screens are 1.2 times as wide as high. `RADAR_ROUND` narrows the circles in the picture, and DN's photo of the radar shows the same ovals.
- **The cut pushes a body through the plate that lies on it.** Red slivers showed in the black plate round the telephone's dial. What of the body lies under the plate goes before the cut.
- **A photo laid on a wall can hold a thing.** The cupboard door in the stair's wall was two faces of a picture. Painted as the wall it was gone; `wall_door` builds it.
- **A name written twice at the top of a script takes the second value.** `DESK` was a paint and then a height, and a test for the paint never matched.
- **After a rebase build before anything else.** `ball_and_dial` had a new argument in `common/`; no check but the build finds that.

### What the app taught

- **The eye stands at 25.76 m with terrain flattening on and off.** The app draws the ground 0.55 m higher without it, and tower, cab and eye rise together: the inside looks the same, and the sill covers the walkway and its rail in both.
- **White paper outshines everything.** In `#E4E5E3` the binders under the desk on bearings 310 to 330 measured L\* 89 at noon, against 83 for the copier and 53 for the desk. In `#949593` they have 58. The copier's body went from 83 to 60 with `#969795`. DN's paint for it is no pure white but `#FFFFF8`, which was held to L\* 85, so ask the cut what a thing has before working out its new paint. One binder belongs to the group of the cupboards, so the paint goes by place and not by group.
- **Blender's stills cannot settle a paint.** The same binders had 71 there and 89 in the app, the desk 46 and 53, a case front 34 and 39.
- **Lightness follows the paint in linear light,** but for a small part that is reflected sky. From one still one can work out the paint for a wanted L\*: turn both L\* into Y and multiply the paint by their ratio. Desk tops, binders and sill came out within 2 L\* of the figure so found.
- **The pink units drew the eye before the screens at C\* 40.** At 30 they read as labels.
- **Our posts throw no diagonal on the stair's white walls in the app.** What Blender's stills showed at noon is not there.
- **From outside the room reads on all four sides,** with no gap at sill or head, and the cab throws no shadow of its own on the ground. At night one sees two or three screens from bearing 290 and hardly anything from the others.
- **Two stills 0.02 m apart show no flicker.** Shadows on fronts and binders have stepped edges, from the app's shadow map.
- **To put the camera into San Jose's cab:** the eye stands at 8.41 m on the ellipsoid with flattening on, 8.96 m without. A point's height is that plus its Z less 1.76.
- **A probe in a stills plan must not throw.** One error in `prepare` fails the run, and a failed run on the builder brings no picture back. Some models have no place on the globe, so test a place before reading it.

Medians of patches at 12:00 and 22:00 in late December, at night with darkening on at its default strength and with it off:

| Surface | Noon, L\* | Asked | Night, L\* | Asked | Night, darkening off |
|---|---|---|---|---|---|
| Desk tops | 45 to 46 on bearings 340 and 80, 49 by the kitchen, 50 on the supervisor's desk | 34 to 50 | 7.4 to 8.5 | 5 to 14 | 11 |
| Consoles, trough, sill | 27 in the trough, 30 to 39 on the fronts, 41 on one in the sun; sill 38, and 44 on bearing 184 | 24 to 45 | 3.8 to 6.0, trough 2.9 | 2.5 to 12 | 5.3 to 9.0, trough 3.8 |
| Carpet | 13 to 15 | 12 to 26 | 2.9 | 2 to 8 | 3.8 |
| Stair walls | 62 to 63, top of the parapet 72 | 55 to 75 | 17, top of the parapet 21 | 8 to 20 | not taken |
| Ceiling | 17 | 8 to 22 | 2.0 | 2 to 8 | not taken |
| Lightest part of a screen | 67 to 68 | 60 to 70 | 66 | 60 to 70 | not taken |
| Cupboards and shelves | 42 to 43 in shadow, 47 to 56 in the sun | 32 to 58 | 7.4 to 8.5 | 5 to 14 | 12 |

- **Fronts, trough and sill spread wider than Oakland's,** and their range is wider for it, 24 to 45 and 2.5 to 12. No paint narrows them: a lighter one for the night takes more fronts up by day. `SILL_PAINT` at `#525558` brought the sunlit sill only to 42 and the night to 4.2.
- **A door joint drawn in dashes is half hidden.** One lay behind the slanting panel that starts at its edge, one in the same plane as the wall behind the doors. Rays from the eye, a fifth of a millimetre apart, told which face is met; a strip 1 mm before that face drew both whole.
- **The ground outside** has 69 on the apron and 33 on the grass, so concrete is 30 over the consoles and the grass is as dark as they are.

### Proving the gates

`cab_cut.py --leave-out-swap`, then `cab.py`: gate 5 fails, and with it one row of gate 14. `cab_cut.py --also-open 480`: gate 15 fails, and nothing of that picture is kept. `cab.py --leave-out-sill-side`: gate 6 fails. `cab.py --share-a-monitor-material`: gate 11 fails, and with it one row each of gates 12 and 16. `cab.py --leave-out-a-lamp`: gate 13 finds one lamp too few. Use another `--out` for each, with `cab-names.txt` in it, and `--draft`.

### Second glass

`tower.py` gives the cab's panes a second, see-through node, [as Oakland's does](koak.md#second-glass). Against the tower built before, every part and image is the same but for that node and its material. It is installed: with "Tower Cab From Outside" on one looks through it, with the setting off the dark panes stand there as before.

## Terminal B

Built by `scripts/scenery/ksjc/terminal_b.py`: 30,100 triangles, 1.2 MB, 12 materials, 5 images. Hall, concourse, link and interim gates are one model; `INTERIM_GATES` drops the last. The sizes are in the [brief](briefs/ksjc-terminal-b.md).

### Measuring the real terminal

- **Both solved photos fit.** Ridge, lip, gap, low roof, stubs and louvres lie within about 3 pixels of the photos of 2015 and 2025, read by eye with the still's edges laid over them. The mast at u 76 stands about 4 pixels off in the later one.
- **The 2015 photo disagrees with itself at the north end.** North of the glazed bays its ticks stand up to about 10 pixels right of the model, while masts and stubs beside them fit. The 2025 photo, which looks straight at them, puts the ticks where the model has them. The aerial's figures are built.
- **The south wall runs on behind the ridge and falls a little.** Built with the trough's dip it stood about 10 pixels under the 2015 photo; level at h 18.95 it stood 4 pixels too high at the glass. Falling to 18.15 there it meets the photo within 1 pixel at the glass, and lies 1 to 2 pixels under it at the ridge.
- **The end of the hall's overhang reaches about 7 pixels too far south** at its lower tip in the same photo, some 1.3 m.

### Building it

- **Work in the survey's own frame and turn it once.** Every shape is made in u, v and h, as the brief gives them. `climbed` then moves the origin and adds the site's climb to points and normals. Setting the climb to 0 fails the ridge's gate, so it cannot be lost unseen.
- **Give each point of a section its own list of cuts.** `sweep` runs a section along u; the slope's points share a fine list, the trough a coarse one, and a zipper joins them. No crack opened over 930 m.
- **Let hidden backs stand upright or slope.** The front wall's lid falls to the back and the low roof's underside dives inside the slope. A level lid gave hundreds of level faces close behind the end walls.
- **End a veil's rows at the same height beside its foot.** Rows spread evenly down to the skirt on one column and to the edge on the next sheared the leg and showed as a crease. The last row now takes the difference.
- **Let a roof dive inside the wall it ends in.** With the south wall raised, the trough's level roof ended 0.1 m behind its face and failed the gate for hidden levels. Its last 0.65 m now falls 1.2 m inside the wall.
- **Turn the veil's thickness level before its cut edge.** Measured square to the skin, the inner edge hung 0.18 m under the brief's line.

### Seen in the app

- **A hidden top under a white roof takes the roof's paint.** The dark top of the band's glass, 0.6 m under the crown, drew two dashes of 45 pixels on it from 75 m off. Painted `roof_white` it is not seen.
- **The roof's white had to come down.** `#E8E6E2` measured L\* 74 in sun, 11 over the lightest map wall. `#DDDBD7` measures 71, which is 7.5 over it.
- **Teal and wall did as worked out** at noon: the glazed bays L\* 43 and C\* 12, the wall L\* 62.
- **The ticks are greyer than the bays.** The photos show them at C\* 5. Shaded to `#647674` in vertex colour they measure L\* 38 and C\* 7 to 8; in the bays' own paint they stood at C\* 12.
- **An even glow of low light must be nearly grey.** The skylights' (0.080, 0.067, 0.051) came out khaki at night, C\* 8. (0.072, 0.068, 0.062) measures C\* 4 at the same L\* 26.
- **Low sun turns strongly reflecting glass white.** With a reflection of 5.5 the ribbon mirrored the sky at L\* 79 to 87 in the north and 49 in the south. With 2.3, as built, it measures 53 to 59 and 30. At noon it then falls from L\* 28 to 14.9, 0.1 under the brief's lower limit.
- **Ribs finer than two pixels draw false stripes.** At 850 m those of the interim walls lie 1.9 pixels apart. At a depth factor of 0.025 in `draw_panels` they swing 5 to 6 L\*, at 0.010 2.3 to 2.8 from the cab, and at 0.009, as built, 2.1 to 2.4 there and 1.6 to 1.8 at 300 m.
- **The night limits hold with night darkening on only.** White roofs measure L\* 17 with it and 38 without, glazed bays 26 and 32.
- **A white line on the ground runs along the front wall.** It is in the satellite picture and lies outside the low roof's edge. A dark strip under the overhang did not cover it and read as a plinth, so it was taken out.
- **Match a map outline by its coordinates, never by eye in a slanted view.** The slabs that line up with the entrance canopies from the street are way/366017866 to 366017868, the bus shelters on the traffic island 20 m beyond them. They stay.
- **Read the ground before trusting a load.** The origin read 14.07 m in all loads with terrain flattening on but one, taken 4 s after the start and before the tiles were there, and 13.56 m with it off.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Glass sheet, colour and light | `ribbon_glass`, `hall_glass` | Lit ribbon, dark ribbon, one row of the hall's panes, the band's strip, the high windows, plain glass |
| Skylight tile | `skylight` | Four by four panes |
| Panel tile | `metal`, `grey_panel`, `veil`, `sheet` | Four by eight panels in greys, which each material's colour multiplies |
| Relief | `metal`, `grey_panel` | Ribs in the upper half, flat in the lower |

### Still open

- **The ribbon stops over each stub,** where a cream piece 0.4 m high fills the space between the stub's roof and the low roof.
- **At night no window of the interim gates is seen from the field,** since the brief has them on the street side. How the airside is really lit is not known.
- **The parts named in `LEVELS_LEFT`** are roofs and rims that run on inside a neighbour. No line was seen at any of them.
- **An upright line one pixel wide stands by the band's north edge** in `move-05` only, the still from beside the cab with the camera moved 0.5 m. The stills at 0 and 1 m do not show it. The cause is not known.
- **A faint level dash, about 15 pixels long, lies on the band's crown** in `move-0`, `move-05` and `move-1`, the zoomed stills from the cab and from 0.5 and 1 m beside it. The cause is not known.

## Signature hangar row

Built by `scripts/scenery/ksjc/signature_hangars.py`: 13,600 triangles, 0.61 MB, 11 materials, 3 images. Eight hangars under four roofs, the low offices on the street side and the executive terminal are one model. The sizes are in the [brief](briefs/ksjc-signature-hangars.md).

### Measuring the real row

- **The model fits the lidar.** Half the returns lie within 0.03 m of the roofs of hangars 1 to 7, 0.08 m of the door leaves and 0.08 m of the walls. Hangar 8's roof lies 0.14 m under its returns, as the brief says; the number is built.
- **Turn lidar into metres on the ellipsoid, not on the sphere.** Web Mercator divided by the cosine of the latitude is 0.3% too long to the north and 0.1% too short to the east. On this slanting row that looked like walls 0.5 m out of place at both ends, in opposite directions, while every roof fitted. A miss that grows evenly along a building is the frame, not the building.

### Building it

- **Draw low roofs as terraces.** `Terrace` takes a grid seen from above and a height for each cell; upright faces grow wherever two heights differ. Rims, plant pens and roof units then rise out of the roof in one closed shape, with no roof left hidden under them.
- **Let the lines of such a grid bend.** A line may be a function of v. An office's roof then ends exactly along the curved end of the screen that stands on it.
- **Take every upright line's points from all cells round it.** Two faces that meet on a line then always share their points, and no crack opens.
- **Fold a bent cell from its lowest corner.** Split the other way, the corner between two leaning rims became a level triangle at the height of the rim.
- **Hollow out what lies under a skin.** An office's roof under its screen falls away from its edges, and the screen's own foot dives in its middle. A level roof there lay 0.1 to 0.4 m behind the skin.
- **End a post or a vent in a tip inside what carries it.** `column` closes either end with a cone, so no level face is hidden.
- **Build the floor of a recess into the building's closed shape.** `floor` fills each door from the leaves to 0.35 m before the wall, and its front face is the skirt there. The leaves then start on it, which also saved about 1,500 triangles of leaf below it.
- **Give the jamb's line a point at the floor's height.** Where the floor lies at none of the ground's shading rows, the pier's edge otherwise runs past that corner and the shape opens.
- **What stays is named in `LEVELS_LEFT`:** roofs under vents, the last metre of the canopy, and three short edges behind the tips of the screens.
- **The arch of the screens is the brief's table smoothed by at most 0.10 m.** As read, its slope rises and falls again between v -91.8 and -90.2, which showed as two dents.

### Seen in the app

- **The ground meets the climb.** With terrain flattening on the origin reads 13.33 m, and the apron at v -38 lies within 0.19 m of the model's zero from hangar 7 to hangar 8. With it off the origin reads 14.56 m and the apron at hangar 8 lies 0.2 m under the zero; the skirt covers it. The height stays 0.
- **Weaken a relief for the zoomed view.** At the brief's strength of 0.25 the ribs swung by up to 9 L\* from the cab at a 15 degree field of view. At 0.08 they swing by 2.7 at most there and 0.4 at 300 m. At 60 degrees they were flat at either strength.
- **A dark line thinner than a pixel breaks into dashes; a wider, paler one holds.** The roof's line, 0.12 m of `dark_gap`, and the line between the middle leaves, 0.08 m of it, both broke up. Built 0.40 m wide at 0.80 of the roof's paint and 0.16 m at 0.60 of the leaves', they stay whole from the cab.
- **The paints come out 1 to 3 L\* under the brief's range where the sun stands 45 degrees or more off the wall:** band 66, leaves 68, end walls 56 to 63. Roofs measure 68 to 71, the front round the doors 43, the street wall 48. Leaves stand 6 L\* over the lightest OSM wall that faces the same way.
- **At night the walls hold with night darkening on:** band, leaves and roofs L\* 12 to 16, end walls 12 with C\* 4, the front round the doors 5. The terminal's glass measures 54 to 56, Terminal B's ribbon 55 to 61.
- **Read the drawn ground where the part stands, not on the apron before it.** At the doors it lies up to 0.26 m over the zero, and at hangar 7 it climbs from 0.14 m at the near jamb to 0.39 to 0.42 m at the far one. Hangar 7's floor therefore lies at 0.50 m, falling to 0.45; at the others' 0.30 its far half was buried and the white strip still showed. `viewer.scene.globe.getHeight` in a still's `prepare` step reads it.
- **With flattening off hangar 7's floor shows a front face of about 0.7 m.** It measures L\* 16 beside asphalt of 17 and reads as a dark door foot.
- **A floor in the shade of a recess is not shaded in the app,** since a building throws no shadow on itself. `roof_white` at vertex tone 0.18 measured L\* 33 to 36 in June sun, and 0.10 measures 25 to 30. At noon it stays under the leaves.
- **Under a reflection of 1, glass stops mirroring the sky at a slant.** With 2 the leaf windows measured L\* 47 to 58 at noon on leaves of 43 to 45. A value of 1 was not tried; at 0.35, which goes out as `specularFactor`, they stay at least 6 under their leaves from the cab. They do not crawl.
- **A gate on reflection multiplies `specularFactor` by `specularColorFactor`.** Under 1 the exporter writes the first, over 1 the second.
- **To light the north-east fronts, move the app's clock to June.** In December the sun never reaches them squarely. The stills' `prepare` step can take days off `viewer.clock.currentTime.dayNumber`; the sun follows.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Ribs, relief | `band_white`, `end_pale`, `wall_grey` | Sixteen upright ribs; the walls read it turned by a quarter |
| Terminal glass, colour and light | `hall_glass` | Six panes with bars, dark at the sill |

### Still open

- **A thin white line is left on the ground before the piers between the doors and along hangar 8's end wall.** It is the edge of the real roof in the satellite picture, which the floors cover before the doors only.
- **The satellite picture also shows the closed canopy on the ground under the model's,** and a thin white strip along the street walls.
- **At 1 km, zoomed to 15 degrees, two leaf steps still show as broken lines,** 6 L\* off the leaves where black steps stood 9 off. They are seen almost edge-on and fill one of the four anti-aliasing samples, so a paler step makes the line fainter but never whole.
- **At noon the leaf steps are paler than the leaves.** The sun then reaches their side and not the front, and the app draws no shadow of the door on itself: L\* 51 beside leaves of 40 from the cab. In June morning sun they are darker, 45 beside 68, as in the photos. Tone 0.38 measured 44 at noon and 38 in June; black, 13 and 11.
- **Nothing shows how the row is lit at night,** and no ground photo shows hangar 8. Both are built as the brief has them.
- **The street side is plain:** its windows are one dark band without bars, and the curved screens are closed skins where the real ones are slatted.

## Terminal A

Built by `scripts/scenery/ksjc/terminal_a.py`: 17,700 triangles, 0.9 MB, 12 materials, 6 images. Pier, link, main building with tiers and bridge, and the international arrivals building are one model. The sizes are in the [brief](briefs/ksjc-terminal-a.md), and so is what is built differently.

### Measuring the real terminal

- **The outline fits all three frames of the film.** Laid over the picture, fascia, sill's foot, glass wall, corridor and upper windows, the pier's bands and the link's window and underside lie within 1 pixel of the strongest edge beside them, by the median along each. The frame at 49.6 s fits between u -45 and 45 only, as its camera's note says.
- **Two edges give no clear reading there:** the main hall's rim west of the front hall, 4 pixels, and the link's roof, 7. Several edges run side by side at both, and the readings spread over 9 pixels.
- **A strong edge just behind another one reads as a miss.** The tan screen's top and the northern hall's rim stood 4 pixels too low by that test. The white roof edge of the top tier shows 4 pixels above the screen from there, and the street parapet above the rim. Work out what stands behind an edge before moving it.
- **The plan fits NAIP of 2022** to a pixel of 0.3 m all round, plant, screens and walkways with it.
- **The two steps beside the tiers are not glass.** In NAIP 2022 their tops read `#B8B9BA` beside a roof of `#C3C4C6`, and in 2024 both are at the white limit. The walk of 2024 shows red courses on their sides. They are built with `roof_white` tops and red walls, against the brief's `dark_glass`.
- **A thing that begins at a corner may begin behind it.** The film's camera saw the upright from u 60; the hall's corner hid the rest.
- **The skylights interlock.** In NAIP 2022 each triangle is 4.0 m wide at its base and 2.65 m from the next, the outer two pointing to the street and the middle one to the apron. The brief's 2.8 m side by side left them small and apart.

### Building it

- **Draw a wall as one flat face and let the lines cut it.** `wall` hands the wall's outline, its windows and the slanting ground lines to one triangulation. Windows then need no rows or columns of their own, and the darkening at the foot may climb with the ground.
- **Give both walls of a corner the same heights.** `block` collects every window edge that touches a corner and passes it to the wall round the corner. A fold in a roof is passed to the walls in the same way, by `crossings`.
- **Let units, screens and rooms rise out of the roof as one shape with it.** `Boxes`, `Screen` and `Raised` leave a hole in the deck where they stand, so no roof is hidden under them.
- **Cant the deck behind a thin screen.** A level deck 0.15 m behind a panel is a hidden level face. `Screen` raises it 0.12 m at the panel and lets it fall to the deck at 0.65 m.
- **Build a floor's or a ceiling's neighbour into the same shape.** The undercroft's back wall belongs to the hall over it, the shopfront to the canopy, and the set-back ground floor to the fourth tier. As shapes of their own their tops would hide the ceiling 0 to 0.6 m behind a wall.
- **Keep free edges free of extra corners.** Where a row of lines cuts the front hall's section, three corners on one straight edge of its ceiling left slivers and open edges. `join` now runs from the cut line to an edge with its bends only.
- **Shapes that end against one wall side by side need laps of their own.** With one lap for all, their hidden ends share a plane and the gate for flicker reports them. The same goes for the feet of posts and floors, which is why there are two depths of skirt.
- **Make a picture of level lines coarse along the wall.** The app picks a picture's size by the direction in which it is squeezed most, so the lines of the red course washed out on every wall seen at a slant. At 128 instead of 512 pixels over 6 m, the line along the fourth tier's slanting face stands 14 L\* over its panel in `s7.png`, where it stood 7.
- **Hang a course from the wall's real top, falling edges included.** The street steps' tops fall 0.05 m outward. A line of 0.07 m hung from their highest point was cut to 0.02 m at the outer end and broke into dashes. Limit the elevation to the course's top, so that the line follows the edge.
- **Ask whether each shape touches another.** The gate for pieces that touch nothing found a corridor pier that stood wholly inside the main hall.
- **Write a gate's numbers out.** Gates that read the script's own constants passed with the skirt a metre short. They now hold the brief's figures.
- **A run that fails sends no still back from a builder.** `--trial` ends well with failed measures, for looking while shaping.

- **A sunk window's sill is a hidden level face where a box stands before it.** `Cell.risen` lets the back of the sill climb inside each gate stub. As a level ledge it drew a line 12 pixels long on the stub's side.
- **Stop a coloured cell 5 mm under the top of a wall.** A cell that reaches the top puts its corners on the edge the roof shares, and the shape opens.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Glass sheet, colour and light | `dark_glass`, `green_glass` | Nine kinds of glass, four bays of each side by side. Where a strip has a dark bay, it is the fourth |
| Red course | `red_panel` | One course of 1.45 m, two panels long, with a pale line at the top of the panel, so that every tier ends in one; it wraps both ways |
| Panel tile | `wall_cream`, `metal`, `grey_panel` | Four by four panels in greys. The first is pure white, for surfaces without joints |
| Trim sheet, colour and light | `pier_wall`, `tan_screen`; the light alone `canopy_under` | Floodlit wall, ribs, posts and rails, lit soffit, dark spot for the steel posts |

- **Each bay is a face of its own,** which picks one of its strip's four bays. Lit runs then come from the script, not from the picture.
- **A `Look` says where its faces lie on the picture,** from the distance along the wall and the elevation. The course rule is then one line of code for every tier.

### Seen in the app

- **The ground agrees with the brief.** With terrain flattening on the origin reads 13.13 m and Terminal B's 14.07 m; with it off 12.58 and 13.57. The other points lie within 0.01 m. The height stays 0.
- **Turn the app's heights into elevations with its own geoid,** -31.975 m here (`egm96-universal`). A constant taken from an old camera plan made every reading 0.35 m too low, since that plan had lifted its cameras with the model.
- **Read the ground close to the camera.** With flattening off, points 300 m and more away read up to 0.3 m off until finer terrain is loaded.
- **Look for map roofs with the model switched off.** The street canopy of the international building is a building of its own on the map, way/758474944. It hid inside the model's canopy, and came out blue above it with flattening off.
- **A deck has to fall faster than the cab looks down on it.** Falls of 0.10 m over 6 to 8 m drew rows of dashes on the fascia in low sun. At 0.09 m over 4 m two dashes a few pixels long are left at a field of view of 15 degrees.
- **The faces named in `LEVELS_LEFT` draw no line** on the walls before them. They are the undersides of link, corridor and stubs over their posts. They were looked at level, at a field of view of 15 degrees.
- **A 0.1 m rim in the wall's red drew a red line across the white roof.** Over the front hall's deck it is white.
- **The paints came out as worked out.** At noon: fascia L\* 54, sill 43, red 43 with C\* 10, tan 43, pier wall 62, pier roof 60, white roofs 67 to 68.
- **At the joint both terminals measure the same,** L\* 63.9 in sun, 33.0 in shade and 11.8 at night.
- **Glass that leans out reads darkest.** The front hall's lower pane measures L\* 12 to 13 at noon, even with a paler foot; the brief allows it.
- **Seen along the wall, glass turns white unless its `specularFactor` is low.** The colour of the reflection does not help: the app raises every pane to 0.85 at a grazing view. A factor of 0.3 with a colour of 7.667 keeps 2.3 head-on. The front hall's north-west cut fell from L\* 58 to 34 from the cab at noon and from 52 to 38 in low sun, the pier's back window from 65 to 33, the far end of the street bulge from 51 to 36. Glass seen squarely moved by 2 at most.
- **Floodlit walls measure L\* 29 at the top and 26 at the foot** with night darkening on, where a light of 0.07 at the foot gave 20. The glass wall measures 69, its weaker bays 57, lit map windows up to 88.
- **At 3 km on bearing 229 the brief's eye, e 22, lies under the drawn terrain.** From e 60 hangar 8 hides the pier's south end and part of the front hall. From e 90 the three pieces can be told apart.
- **Nothing crawls.** In stills 0.5 and 1 m apart from the cab at 15 degrees the stripes and bars stay whole, judged by eye.
- **Dusk is short in the app.** At 16.9 hours in late December the ground is speckled yellow, and at 17.05 the sky is black.

### Still open

- **A white line runs along the foot of the front hall.** It is the roof's edge in the satellite picture, outside the sill.
- **The bridge's white roof lies on the street** in the satellite picture, under the bridge.
- **The bays under the red walls are low:** 0.9 m from their floor to the brief's head at 13.60. In the frame at 48.2 s parked vehicles hide how far down the dark goes.
- **The street canopy's posts** stand where the brief has them; the walk of March 2026 shows one at the southern end and brackets along the wall.
- **The pier's back and north walls are plain,** since no source shows them.

## Rental-car garage

Built by `scripts/scenery/ksjc/rental_garage.py`: 38,200 triangles, 1.68 MB, 12 materials, 6 images. The sizes are in the [brief](briefs/ksjc-rental-car-garage.md).

### Measuring the real garage

- **The screens fit all three solved views.** Corners, tubes, rails and feet of screens 2 to 8 lie within a few pixels of the photo of October 2025 and of the film of March 2026.
- **The roll of still 3 is +1.11, not -1.11.** With the brief's sign its own check points miss by up to 58 pixels, with the other by 7.
- **The white edge of the rim is the top of the mesh, not the top of the wall.** Cut to 0.05 m, the lidar has the mesh up to 41.00 at v 85.9 and a concrete crest of 41.25 to 41.4 at v 86.3 to 86.5, 0.4 to 0.6 m behind it. The first reading took the crest for the edge.
- **With the edge at 41.00 the photos fit:** within 3 pixels from the airfield and 5 in the film. In the October photo it stands 10 to 30 of 3,428 rows too high.
- **The south end has no mesh, and the lidar has its wall up to 41.25 to 41.3 at the face.** The edge is built at 41.00 there too, so that the rim stays one line; the crest behind it has the real height.
- **The beam over the bays is 0.65 m high, not 1.25.** Its foot lies at 18.1 in the October photo and 17.8 in the film. The pale fascia under it starts there.
- **The street columns stand 0.11 m before the beam** and run up to its top. Corners read in the solved photo and in both film frames fall on one grid of 18.35 m, with a pair of columns at the joint, u 291.
- **North of u 187 the columns follow another grid,** and a closed concrete wall stands at u 149.0 to 162.5.
- **The solar rows lie almost flat.** Folded over their pitch of 1.50 m, the lidar returns show a high edge of 41.0 toward -u and a fall of about 0.15 m over 0.9 m. Each field starts at a phase of its own.
- **The joint covers stand 0.25 to 0.3 m over the deck** in the lidar, not 0.12.
- **The screens are one even bow.** A curve of the fourth degree meets the brief's table within 0.04 m, and run on downward it also meets the lidar under it: the foot of screen 1 leans back to v 85.6 at e 14.4. The brief had it upright there.
- **The braces meet in the middle of a concrete band,** 0.95 m under the parapet's top, and there are four pairs to an edge, not five. Read in the October photo on screen 4 and seen to fit on screens 2 and 3.
- **The rails of screens 2 and 4 are arcs.** Their middles lie up to 0.6 m over a straight line between the brief's ends.
- **The notch ramp's link runs on to the dotted mesh.** Lidar and NAIP show one deck from the ramp to the mesh between u 190.4 and the main block, with a wall round it. The brief stops at v 159.5.
- **Behind the mesh the ramp has 0.2 m of room.** It comes nearest at u 178.8, so no post can stand there. The twelve posts are spread over the rest.
- **The south ramp's top end wall may stand 1 m too far south.** The lidar has it near u 397.5, the brief's ray at azimuth 92 puts it at 398.6 to 398.9.

### Building it

- **Give each stretch of wall a `Kind`, and build the whole block as one shape.** A `Kind` says how far the wall stands out and how it is painted at each height. `Block` takes the outline as a list of stretches and closes corners, steps and jambs itself, so columns, mesh, beams and slits need no parts of their own and nothing is hidden behind them. A new recess or opening is a new `Kind` and two cuts in the outline.
- **Two neighbours of one straight wall must not cross.** One of them has to stand out at least as far as the other at every height, or the jamb between them folds over itself and the build stops with an index error in `fill`.
- **The gap mesh is part of the block,** not a sheet 0.10 m thick. A sheet hides a level soffit 0.4 m behind it. The sides of each panel carry the bands and openings of the deck wall, so the space behind it still reads.
- **Fill a flat face by its outline, with every point its neighbours have on it.** `fill` does it and keeps the points themselves; no edge opened in any build.
- **Give a floor and a ceiling cut into a wall a lean of 9 degrees.** A `Kind` takes a floor as two rows at different heights, the front one and `BAY_KEY` behind it. A column may then stand on it without a level face hidden inside the column.
- **Move the points along a straight side inward by a hair before triangulating.** On the slanted river wall, rounding left some cuts a hair outside the line, and the slivers over them opened thirteen edges along the rim. `hollowed` does it for the triangulation alone; the points themselves stay.
- **Cut both ends of a post on the slant** where they lie inside something, the foot as well as the head. `post` does.
- **Let a cell of another colour run up to a joint between two shapes.** The free mesh's narrow last strip, beside the first slit, lay too close to the block's face for the check of close faces, and diving under it drew a step. The slit now ends at the joint, 0.2 m from its place in the lidar.
- **Split a screw ramp into deck and outer wall.** The deck with the inner wall runs through; the outer wall is a row of separate pieces between the links. No link then has to cut a wall, and the two shapes share stations.
- **Turn a deck up where it meets a wall.** The deck rises 0.10 to 0.20 m over the last 0.8 m before each wall. At the brief's fall of 0.05 m it is still level for the check, which found over 300 places.
- **Give sheet, tube and brace an end plane of their own,** at least 0.02 m apart. All of them end at the screen's edge.
- **Run a build with `--keep-going` while shaping.** The builder does not send back the files of a failed run, so neither the stills nor the measures of a draft that fails a gate arrive without it.
- **Look at the garage behind Terminal B's own model.** The stills marked `terminal` load the installed one and set its zero at elevation 13.7.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Rib tile, colour and relief | `screen` | Four level ribs in 1.2 m, a line at each |
| Gap tile, colour and light | `gap_mesh` | One storey: band and opening of the deck behind the mesh |
| Dotted tile | `dot_mesh` | 19 by 36 dots, one joint at the edge |
| Deck tile, light only | `deck_open` | The glow of one storey's ceiling and one lamp |

- **Begin a storey tile at the parapet's top.** Gap and deck then take their place from the elevation alone, and the opening is the tile's lower part. An opening higher than the rule hangs its picture from its head, so that the lamps stay round.
- **Give the dots one running length along the whole mesh.** `mesh_run` measures it on the outline, over the free stretch too, so block and free mesh meet without a step.
- **Shift the rows of dots a quarter step to either side,** not a half to one side. No dot then lies on the joint at the tile's edge.
- **A joint in a plain wall is a cell inside its face.** `fill` takes smaller loops that end 5 cm short of the face's edges. No neighbour needs a point for them, and no edge opens.
- **A sheet that turns forward needs a normal of its own there.** With the curve's normal the lower screens' short returns to the tubes had tangents that ran against their texture.
- **White parts share two materials.** `placed` gives all that the shapes call `white_steel` the roof's material, tinted to `#D3D4D2`, and the level tops of `road_white` too. `road_white` is lit at night: rails, tubes and braces, and with a darker tint the plain band toward the field. So no thirteenth material is needed.
- **A tint in vertex colour darkens the paint by day and leaves the light alone.** That is how one lit material serves the white rails and the grey band.
- **Give a lit band the roughness of the mesh it replaces.** With 0.60 in place of 0.85 the band caught a sheen where the nose turns away and read L\* 44 for 36, lighter than the dots under it. From the front the two look alike.

### Seen in the app

- **The ground agrees with the brief** within 0.01 m at all nine points, with terrain flattening on and off. The origin reads 14.67 and 14.11 m. The height stays 0.
- **The paints came out as worked out** at 13:00 in late December: screens L\* 59 to 60, lower sheets 43 to 44, plain band 39 to 40, concrete 61, rails and tubes 70 to 72, canopies 66, openings 16. The gap's openings measured 22 with the brief's `#55595B`, against a target of 16, and 18 with `#4C5053`, as built.
- **The dotted mesh measures L\* 44 in sun and 16 to 17 in shade,** 8 and 3 to 4 over the plain band beside it, and 39 in June with the sun along the wall. Its first ground colour made it darker than the plain band, where every photo has it lighter: compare a pattern's mean with the surface beside it. The app averages a picture's stored values as it shrinks it, not its light, so fine pale dots on a dark ground come out darker from afar than their true mean.
- **In winter the river side gets no sun.** Judge it with the clock set to June, at 8:30.
- **Level undersides buried in the roof drew dashes on the rim.** From e 40, the height of their feet, the solar rows showed as a dashed line across the plain band, 9 m in front of them. Every foot on the roof now climbs toward the river by 4 degrees and turns its underside away from the field. A buried face counts as a level face for an eye at its height, however far behind the wall it lies.
- **A joint of 2 mm lets what lies behind it shine through.** Pale concrete drew dashes at the notch's corner by day, and the lit decks a dotted white line at the first slit by night. The strip of wall behind each end of the free mesh is dark now; two single pixels are left at night.
- **Do not run one wall behind another of the same paint.** The ramp's outer wall ran on 3 cm behind the closed stretch, and its foot drew two rows of dashes on it at night. It now ends just inside, and a few faint dots are left.
- **The bays read as deep** once they are dark. They were not deepened.
- **The joints of the plain band stay.** They can just be seen at 300 m and a field of view of 15 degrees, and not at all from the cab. In stills 0.5 and 1 m apart nothing crawls: ribs, braces, joints and rim keep their place, judged by eye.
- **At night, darkening off and on:** gaps L\* 53 and 52 with C\* 34, decks 60 and 59, beside Terminal B's ribbon at 61; screens 37 and 28, lower sheets 31 and 24, the plain band 29 and 24, rails 44 and 32. With darkening off an unlit white wall measures 25 to 30 by itself, so each setting has a target of its own.
- **A light under 0.08 must be nearly grey.** The screens' first light, (0.10, 0.092, 0.080), turned khaki and measured 34 to 42.
- **Light the whole front that the apron lamps reach.** Unlit, the band over the screens and the rails turned into dark lines.
- **Paint what lies under a roof dark.** The app draws no building shadows by default, so covered decks and the strips behind the screens came out as bright as walls in sun.
- **Ask with rays what an opening shows before painting its inside.** From the cab the ramp's openings show mostly the well side of the far inner wall, not the deck. Painted on the deck side alone, they stayed dark at night. The inner wall is `deck_open` on both sides from the second turn down; the top turn stays concrete, or a dark ring stands on the ramp.
- **A lip that stands over a dark floor needs the floor's paint.** The links end 4 cm over the ramp's deck, and in concrete that end drew a pale crooked line across it.
- **No old outline shows.** With the model switched off, way/189013556 is not drawn and the bus shelters are.

### Still open

- **A few dark dots on the ramps' walls,** at the height of the deck behind them, seen from 100 m in the air. The deck ends inside the wall, 0.2 m behind its outer face. From the cab they show at a field of view of 15 degrees as a few dashes a storey, one pixel high.
- **A fine dark line stands in the dotted mesh at the notch's north corner,** seen from 300 m on the river side: the dark strip behind the joint of 2 mm.
- **In the drum's top storey the middle opening is lit over little more than half its width** as the cab sees it, since the top turn behind it is unlit concrete.
- **From the nose at night the light on the plain band ends in a hard upright edge,** at its most northern point. From the field that edge is the outline.
- **The red bus shelter by the entrance** is a map building and hides the canopies in still 9 from the street.
- **The brown wall's true colour in sun** is not known. In shade it reads as a very dark red-brown, as in the drive of September 2026.
- **The antennas are plain boxes on single posts.** The film shows them on frames of pipes, and the southern group about 1 m further north.
- **A small rectangle is missing from the solar field** in the aerial photo, beside the lane at v 138 to 147. The model's rows run through.
- **The low canopy stands on two posts at its front** and touches neither column nor wall. No photo shows how it is held.
- **A run of the stills script leaves its Vite lock file on the builder,** also when it passes. The next run then stops with "Found another Vite dev process" if another program has got the old process number.
