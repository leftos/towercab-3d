# KSMF: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksmf.md), the sizes in the [brief](briefs/ksmf-tower.md); what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun and at night, with terrain flattening on and off. It is the present tower, though a new one is planned.

## Control tower

Built by `scripts/scenery/ksmf/tower.py`: about 4,900 triangles, 0.7 MB, 11 materials, 5 images. The base building and the earth bank round it are part of it.

### Measuring the real tower

- **The outline fits both solved photos.** The roof's corners fall about 1 pixel from their places in the photo of October 2026 and 1 to 2 in the FAA assessment's. Along the shaft, the bands and the base building the outline lies on the photo's own edges.
- **On the east side of the photo of October 2026 the cab stands 2 pixels, 0.2 m, outside the model.** On the west side it fits. The brief's numbers are built.
- **The beams under the walkway look too deep.** That photo shows the walkway's lower edge at 37.2 m, as built, and nothing below it. The brief's beams go on to 37.0 m, 3 pixels lower.
- **The walkway's rail leans outward** by about 0.2 m at its top in the same photo. It is built upright.
- **The app's ground is where the brief has it.** It lies at 7.01 m at the axis with terrain flattening on and at 6.79 m with it off, level within 0.07 m at all six points of the bank's rule. The eye is 40.22 and 40.44 m up.

### Building it

- **A five-sided tower needs one helper.** `across` gives any number of points along one side of a level, from its height and its distance to the axis. Shaft, walkway, wall, bands, glass and roof are then strips between two levels, and neighbours share their corners.
- **Cut a slanting band at its drawn joints.** On a side that is wider at the top than at the foot, a joint drawn across two triangles has a kink. The bands are cut into their four panels, and the joints run straight.
- **Do not close a many-sided foot with `flat` when it has points in the middle of its sides.** Rounding makes slivers of them, and 20 edges stay open. Triangles from the middle point leave none.
- **One bar for the eye, three in the model.** A bar on the glass, one over it to the ceiling and one under it to the deck overlap when seen from the axis. The lower one is nearer, so it is made narrower by the same part. Keep them 2 cm apart, or their sides lie in one plane.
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
- **Steel needed a little less light.** The brief's `#665852` measured L\* 29 on the bars in sun, against a limit of 28. `#635753` is built and measures 25 to 28.
- **The bank follows the sun and the picture beside it does not.** At noon the two match on the south side. With the sun under 10 degrees the satellite picture keeps its noon tone, and the bank is 18 to 21 L\* darker. No paint cures both.
- **The west side of the bank looks darker than the pale soil beside it.** The brief's `#BFB7AF` lay 10 L\* under it. `#C8BEB4` is built, and on that side it still measured 12 under in the last load of the app, where the south side stood 2 under. The slope there faces away from the noon sun.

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

- **A few dashes are left on the upper red band** from 1 km off and 40 m up: the roof deck falls to its middle, and its far half faces that viewer. A row of single dots also stays on the beam's west end at 300 m on bearing 215.
- **The default view looks straight at a window bar.** The camera's heading is 27.5 and the middle of a side lies at 28, so a bar 0.15 m wide stands in the centre of the picture. About 18 degrees to either side the view is clear.
- **From inside, the bars' feet reach about 1.5 degrees past the deck's inner edge,** more than 42 degrees under the horizon, where the ground shows through the undrawn shaft.
- **At night the shaft's courses differ slightly in hue,** olive beside brown: so dark a colour has only a few steps on the screen.
- **The base roof is one plain tone,** where the aerial shows grey repair strips and stains.
- **Bushes, stair rails and lamp posts are left out,** as the brief has it, so the bank looks barer than the real one.
