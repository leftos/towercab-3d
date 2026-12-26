# KSJC: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksjc.md), the sizes in the [brief](briefs/ksjc-tower.md); what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun and at night. It is the present tower: it is replaced when the new one opens.

## Control tower

Built by `scripts/scenery/ksjc/tower.py`: 3,200 triangles, 0.3 MB, 12 materials, 4 images. The base building and the small buildings beside it are part of it.

### Measuring the real tower

- **The outline fits both solved photos.** Rim, fascia, shaft and whips lie within a pixel or two of the photos of February 2024 and of the FAA assessment, and the base building's roof line does in the second.
- **On the west side the walkway looks 0.2 m too low in the 2024 photo.** Rail and edge stand about 3 pixels higher there than in the model. The lidar settles it: half its returns on the deck lie within 0.03 m of 23.4 m on all four sides, and those on the rail at 24.3 to 24.45 m. The assessment's photo agrees with the lidar.
- **The foot of the walkway's edge is less sure than its top.** The 2024 photo puts it up to 0.3 m higher than the 22.9 m built, the assessment's photo about 0.1 m.
- **The west pier ends where the first pane starts,** 1.4 m from the corner. The brief's 1.5 m would cover 0.1 m of that pane.
- **The app draws the ground 0.55 m higher with terrain flattening off.** It lies at 14.63 m with it and 15.19 m without, and the eye at 25.76 and 25.20 m above it.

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

`scenery/KSJC/card.webp` is a still of the app: 125 m from the shaft on bearing 160, 36 m up, aimed at 17 m, field of view 40 degrees, 13:00, no clouds. It is scaled from 1920 by 1080 and saved as lossy WebP at quality 85.

### Still open

- **A one-pixel line crosses the foot of the north face.** From 300 m on bearing 20, 5 m up and at a 15 degree field of view, it lies at the height of the link's roof and runs 1.8 m onto the shaft. That the roof shows through is a guess.
- **With terrain flattening off the bars' feet reach about ten pixels past the deck's inner edge,** since their inner side lies 5 cm inside the wall.
- **Faint dashes along the top of the base building's band.** From 300 m on bearing 230, 5 m up and at a 15 degree field of view, ten pixels in the band's two top rows stand up to 8.8 L\* off it. The likely cause is the roof, which falls 0.27 m behind the band's edge as the lidar has it. From 1 km no dash was seen.
- **The corner bars of the glass are dark, and the photo shows a pale one.** In the photo of 2024 the pale strip at the south-west corner of the fascia runs on down the glass to the sill. The brief's dark bars are built.
- **The soffit of the recess rises 5 cm behind the foot of the band,** and its floor lies close behind the yard's wall and a thin pier. Both are named in `LEVELS_LEFT`. No line was seen there.
- **With terrain flattening off, ground shows under the walkway's inner edge** from 27 degrees below the horizon, through the undrawn shaft. At the default pitch it takes the lowest part of the picture.
- **The roof of the base building is one plain tone,** where the aerial shows rows of paler and darker sheets along its edges and its valley.
