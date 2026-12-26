# KSMF: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksmf.md), the sizes in each building's brief; what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun and at night, with terrain flattening on and off. It is the present tower, though a new one is planned.

## Control tower

Built by `scripts/scenery/ksmf/tower.py`: about 5,000 triangles, 0.8 MB, 11 materials, 5 images. The base building and the earth bank round it are part of it.

### Measuring the real tower

- **The outline fits both solved photos.** The roof's corners fall about 1 pixel from their places in the photo of October 2026 and 1 to 2 in the FAA assessment's. Along the shaft, the bands and the base building the outline lies on the photo's own edges.
- **On the east side of the photo of October 2026 the cab stands 2 pixels, 0.2 m, outside the model.** On the west side it fits. The brief's numbers are built.
- **The beams under the walkway are shallow.** That photo shows the walkway's lower edge at 37.2 m, as built, and nothing below it. So they end at 37.12 m and 37.09 at the corners; the FAA figure's depth of 37.0 would have shown.
- **The bar in the middle of each side is pale outside.** That photo shows it at L\* 32 to 38 in shade, beside glass at 21, and at 62 to 69 in sun, beside glass at 29. So its outer face has a strip 0.09 m wide in the pale lines' colour between two edges of steel. The corner bars stay dark.
- **The walkway's rail leans outward** by about 0.2 m at its top in the same photo. It is built upright.
- **The app's ground is where the brief has it.** It lies at 7.01 m at the axis with terrain flattening on and at 6.79 m with it off, level within 0.07 m at all six points of the bank's rule. The eye is 40.22 and 40.44 m up.
- **The plan fits NAIP and the lidar.** The back edge is within 0.2 m of every reading of the laser; NAIP has it at -5.6 and -5.95. The west and east edges lie between the two sources, 0.3 to 0.4 m from the lidar's and 0.1 to 0.3 m from NAIP's. The front stands on the laser's outermost returns.
- **The toe fits the kerb.** On the west and south-west it runs along the inner edge of the pale kerb in both NAIP photos, within about 1 m. The stairs cannot be checked: in both photos shadow or lean hides their edges.
- **Look for an edge in the laser's brightness when the heights do not show it.** The earth behind the roof is only 0.1 m higher than the roof, and that step is easily misplaced by a metre. White roofing against soil is a clear step in brightness, 60 to 49 thousand. Two NAIP photos that lean different ways then settle it.
- **NAIP's whites are cut off.** The base roof is within a few steps of the brightest pixel in both years, so its lightness is a lower limit. Concrete, soil and the cab roof lie well below that.

### Building it

- **A five-sided tower needs one helper.** `across` gives any number of points along one side of a level, from its height and its distance to the axis. Shaft, walkway, wall, bands, glass and roof are then strips between two levels, and neighbours share their corners.
- **Cut a slanting band at its drawn joints.** On a side that is wider at the top than at the foot, a joint drawn across two triangles has a kink. The bands are cut into their four panels, and the joints run straight.
- **Do not close a many-sided foot with `flat` when it has points in the middle of its sides.** Rounding makes slivers of them, and 20 edges stay open. Triangles from the middle point leave none.
- **One bar for the eye, three in the model.** A bar on the glass, one over it to the ceiling and one under it to the deck overlap when seen from the axis. The lower one is nearer, so it is made narrower by the same part. Keep them 2 cm apart, or their sides lie in one plane. Give the inner faces of all three the same level normal: the bar on the glass leans, and lit by its own slope it stood off the lower one at the sill.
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

### The card picture

`scenery/KSMF/card.webp` is a still of the app: 105 m from the shaft on bearing 290, 25 m up, aimed at 20 m, field of view 57 degrees, 14:30, no clouds. At the brief's 50 degrees the front's foot was cut off. It is scaled from 1920 by 1080 and saved as lossy WebP at quality 85.

### Should the terrain gain a bank

Measure the ground at the six points in the brief before each new release of the terrain. If the bank's points stand over 0.3 m higher than the car parks, set `BANK = False` at the top of the script and follow the brief's rule. Never ship both.

### Still open

- **A few dashes are left on the upper red band** from 1 km off and 40 m up: the roof deck falls to its middle, and its far half faces that viewer. They stay in their places on the band when the camera moves 0.5 or 1 m sideways, and at 60 degrees wide none is seen. A row of single dots also stays on the beam's west end at 300 m on bearing 215.
- **From inside, the bars' feet reach about 1.5 degrees past the deck's inner edge,** more than 42 degrees under the horizon, where the ground shows through the undrawn shaft.
- **At night the shaft's courses differ slightly in hue,** olive beside brown: so dark a colour has only a few steps on the screen.
- **The bank's sides differ under the blue sky colour.** There the south side stands 5 L\* over the soil at its toe and 9 over the darker soil farther off.
- **The base roof is one plain tone,** where NAIP shows grey repair strips and stains.
- **Bushes, stair rails and lamp posts are left out,** as the brief has it, so the bank looks barer than the real one.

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
