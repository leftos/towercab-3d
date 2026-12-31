# KDEN: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kden.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/kden/tower.py`: 11,500 triangles, 1.3 MB, 11 materials, 5 images. Its [brief](briefs/kden-tower.md) holds the sizes, and the [corrections](briefs/kden-tower-corrections.md) made after its two reviews win over it.

### Measuring the real tower

- **The outline fits all three solved photos.** Laid over them as a red line (June 2026, December 2016 and September 2025), shaft, flare, collar and cab lie within a pixel or two.
- **Look for the level joints on the flare too.** The photo of 11 December 2016 shows two faint ones at about 76.7 and 80.4 m, which is the shaft's own spacing carried on upward. The pale mark on the south side fills the panel between them.

### Building it

- **Shaft, flare, collar and cab are one closed shape.** The walkway's inner edge is the cab's foot, and the roof deck closes the top. With no cap anywhere inside, the view is clear from the real eye and also from 3.7 m lower, where terrain flattening off puts it.
- **A line that repeats every fifth tile goes on the sheet, not into the mesh.** A row of faces 0.06 m high would come and go at a distance. A band of wall 0.6 m high is drawn on the trim sheet instead, copied from the tile's own rows, inside a strip of plain concrete wide enough for the renderer to shrink. The seam does not show at any distance. The band belongs to `pale_trim`, which has the concrete's roughness and reflection, so it costs no material.
- **Draw a wall's tile lighter than its paint when something on it must be lighter still.** A vertex colour cannot go over 1. The tile is the paint divided by 0.91 and every face is shaded back by that, which leaves room for the pale mark.
- **Give uneven courses one tile each.** The base wall's level joints stand 1.2 to 2.2 m apart. The wall is cut at every joint and `base_uv` counts one tile for each course, so the lines fall right with no new texture. A joint is then drawn thinner on a low course than on a high one.
- **Give uneven panels half a tile each.** The plant block's joints stand 1.24 to 1.35 m apart, under the louvre posts. Each piece of its foot counts the tile by its own number, half a tile a piece, not by metres, and every joint measured within 0.01 m of its post. The line scales with the piece: it is 0.03 m wide here, against 0.06 m on the main wall's panels of 2.43 m.
- **Measure a wall that stands behind another by rays that start 1 cm in front of it.** Started outside, they stop at the yard's walls; so started, they read the foot from corner to corner.
- **The second round moved almost nothing.** Only the roof box's 12 triangles had moved, and only the texture of the plant block's foot had changed; the images were the same bytes. Stills before and after, drawn on one builder, then only confirm it.
- **Build a wall that steps down as one closed shape.** The yard's eastern wall drops from 3.4 to 1.6 m in one plane. Two boxes end to end would overlap in that plane, or share corners, which the check for open edges reads as one badly joined shape (worked out from the checks, not tried).
- **End a thin bar 2 mm inside the surface of the one it meets.** Run to the other's middle, some of the antenna frame's bars would lie within the 0.02 m that the flicker check allows (worked out, not tried). Ended so, all pass.
- **Let the bars over the glass follow the line from the eye.** The ceiling's edge lies well inside the fascia, so each mullion runs on to it as a second bar. Moved straight inward, that bar showed a kink; moved toward the axis, it looks like one bar from the eye.
- **A ray test for such a bar aims at the bar itself,** not at the fascia behind it, and a little beside its middle: along the middle it runs on the edge between two triangles and finds nothing.

### In the app

The app has since given the shaded sides of models more light. Every L\* and C\* below was read in the old light, unless its line says "new light". The [corrections page](briefs/kden-tower-corrections.md#measured-again-once-scenerys-daylight-changes) has the readings in the new light, and no surface needed a new colour.

- **The two grounds,** above sea level at the tower: **1632.15 m** with terrain flattening on (the brief worked out 1632.2) and **1636.08 m** with it off (about 1635.9). At `height` 69.6 alone the eye stands 92.85 m and 88.92 m up in the model. The manifest's `heightAboveGround` of 92.8 holds it at 92.8 m with flattening on or off.
- **The concrete's colour came out as worked out:** `#D0C0B3` measures L* 63, C* 7.4 on the south face at noon, against L* 60, C* 8.5.
- **The same model has two colours, and the load of the app decides which.** In three of five loads the shaft measured C* 7.4 and the radome 1.2; in the other two everything stood under a bluer sky light, with the shaft at C* 5.3, the radome at 3.7 and the base glass at L* 33 instead of 25. Take the readings of one load together, and compare two builds on several loads.
- **What a joint costs in L\* at a true 300 m** (1920 px wide, 60 degrees, 5.5 pixels a metre), south face at noon. A strong line 0.06 m wide drops 3.2 to 3.6 in `#A0968B` (3.7 in a third load of the app), over the look guide's 3, and 2.6 to 3.0 in `#A99F94`, which is built. In the new light the built line drops 2.98 at most. The 6 to 8 of the first build was a darker line, `#7E756C`, seen at 42 degrees.
- **An upright joint costs less:** 0.04 m wide at 0.88, it drops 0.5 to 1.4 in the same view, about 1.1 on average, which the second review accepts as it is. The plant block's, 0.03 m wide, drop 0.4 to 0.8 (new light) and do not crawl at 1 km when the camera moves 1 m.
- **Read a joint against the mean of both its sides,** 2 to 4 pixels away. Panels differ by up to 2 L\*, as much as an upright itself costs, so one side alone misleads.
- **Louvres of roughness 0.60 come out lighter than the sum in the look guide,** as KLAX's satin body did: `#8E9295` measured L* 52 where the sum gives 42. `#777B7E`, worked back from that one reading, gives 45, and 46 to 47 in the new light.
- **`cab_metal` on a sunlit south face stands at L\* 28.5** (new light, noon, 70 m): the front of the roof box, which was at 44 in the louvres' grey. It now reads as a low dark box and no longer breaks the roof line at 300 m.
- **The ceiling 0.60 m behind the fascia is clean.** No dashes were seen on the fascia at 40 m, 300 m or 1 km.
- **Whips 0.06 m thick come and go at 1 km.** At the default 60 degree view they are a tenth of a pixel wide: with the camera moved 1 m, they show in one still and not in the other. The review keeps them so: thick enough to hold, they would look wrong at 40 m. The antenna frames, 0.06 to 0.10 m thick, do the same, and the second review exempts them too.
- **The mast of each frame shows from the cab** when the controller looks about 24 degrees or more down to the east or west. The real collar hides it, but the model's is not drawn from inside. The review accepts it: an inner face on the collar would hide the gates as well.
- **The roof hatches can glint white,** but only from more than 50 degrees above them, by the review's angles. That is the sun in sloped glass, not paint.

### Still open

- **The low deck's west side.** Its columns and back wall are built like the east's, with plain concrete behind them. The corrections call them an estimate.
- **The plant block's joints on its east and west faces** follow the louvre posts as on the south. The corrections call them an estimate.
- **A faint pale shape above the roof box** in the photo of June 2026 is not identified and is left out.
- Whether the red lamps flash, and what the north side looks like.

## Jeppesen Terminal

Built by `scripts/scenery/kden/jeppesen_terminal.py`: 129,800 triangles, 4.25 MB, 12 materials, 5 images. Its [brief](briefs/kden-jeppesen-terminal.md) has four stages, and all are built. The same run makes the hotel beside it, `westin-hotel.glb`: 3,300 triangles, 0.26 MB. The [corrections](briefs/kden-westin-hotel-corrections.md) to the hotel's end walls and the two glass roofs win over the brief.

**The four switches at the top of the script hold the owner's choices:** amber roof, hotel, decks, vault. `--choices` builds every side and renders the owner's stills; `--roof`, `--no-hotel`, `--ground` and `--no-vault` build one other side for one run, and refuse to install it. With `recess` the terminal is 4.05 MB.

### The script's regions

In file order, each under a `# ----` or `# ====` banner, with the symbols it begins with:

- Owner choices: `ROOF_GLOW`, `Choice`.
- Dimensions, one banner per part: `AXIS` (where it stands), `PITCH` (tent roof), `SPIRE_U` (caps), `DRUM`, `END_V` (ties and southern tips), `HOLLOW` (hoods), `KERB_PITCH`, `SIDE_U`, `ROAD_DECK`, `VAULT_CURVE`, `STATION_CURVE`, `WING_V`, `HOTEL_V`.
- Looks, images and night light: `MATERIALS`, `FILE_MB`, `WARM`.
- Axes: `place`, `Quarter`.
- Smooth sheets: `spline`, `Sheet`.
- Tent roof as a function: `edge_line`, `bay_sheet`.
- Hall (roof, glass walls, floor): `Skin`, `Hall`.
- Caps and spires: `loft`, `build_cap`.
- Drums, fittings and posts: `tinted`, `build_drum`.
- Ties, piers, end masts, southern tips: `build_ends`.
- Kerb canopies: `kerb_away`, `KerbSpan`.
- Blocks on plan lines: `Edge`, `terraces`.
- Side buildings: `recesses`, `build_side`.
- Glass vault: `vault_height`, `build_vault`.
- Station roof: `StationEdge`, `build_station`.
- North wing: `wing_cell`, `build_north_wing`.
- Images: `stripe`, `draw_fabric`.
- Whole model: `make_materials`, `build`.
- Hotel: `hotel_curves`, `build_hotel`.
- Measuring: `Shape`, `measure_terminal`.
- Stills: `bearing`, `render`.
- Mod folder and command line: `ENTRY`, `make`, `main`.

### Measuring the real terminal

- **Fit a smooth sheet to the tables; do not join their points.** The tables are rounded to 0.05 or 0.1 m, and a curve through every one of them ripples in low sun. `Sheet` costs bending, and with the stiffness raised about forty times the roof lost its ripples and came no further from the lidar (0.37 m root mean square, against 0.38).
- **Fabric under a cap is a cusp.** Splines alone round it off. Three terms that fall away from the cap's foot (a logarithm, 1/r and 1/r³) gave the steep, hollow neck. The end caps need a fourth, 1/r⁹, for the almost upright 1.3 m under the hood.
- **A mirrored surface has to be level across its mirror line as a whole.** With only the splines held level at u 0, the cusp terms left a dip 0.4 m deep in the middle of the end pair's ridge line. It showed on the arch of the end canopy first.
- **The typical shape is too fat for the end pair.** Put between the end ridge and its valley, as the brief estimates, it stands 0.7 to 0.9 m above the lidar near the cap. The end pair has a table of its own, read from the lidar.
- **So do the bays between a tall and a typical pair.** Each half has its own table in the brief. Against the typical and tall shapes stretched onto the shared valley, they bring those bays from about 0.46 m of the lidar (root mean square) to 0.28 to 0.34 m.
- **The last lidar returns at a point of the roof are the drum, not the fabric.** The fabric ends blunt at u 40.2 and at v 159.4 at the canopies' tips. The drums beyond reach to u 41.7 and v 160.9. The photo of 29 September 2019 shows the gap between them.
- **The small end caps are tapered hoods with a flat top** on a narrow neck of fabric, by the photos of 29 September 2019. From the air the rod of the spire is too thin to show, and its cone looks like a short stub.
- **Lay the struts and rods over two photos before trusting their feet.** The brief had the southern tips' struts leaning outward, to v -163, and both rods going to one anchor. In the lidar the struts run inward under the canopy, to v -157, and the rods outward to two anchors 8 m apart; the photos of 29 September 2019 and 3 September 2025 show the same. A line fitted through the drum and the returns gave the feet, 0.25 to 0.29 m root mean square. The inner strut rests on 8 returns only, near its foot, but it falls within about 0.3 m of both photos once each photo's own miss at the drum is taken off.
- **The vault is even about u 0,** not about the 0.3 m the brief gives. Its curve fits the lidar with a middle miss of 0.08 m on the west side and 0.03 m on the east about u 0, and of 0.23 and 0.16 m about 0.3. South of the hotel it stands about 0.2 m higher than north of it; the model has one curve.
- **The vault's tips are blunter than the table.** At v -154.5 the lidar's half width is 9 m, at -152 it is 7.2; the model has 7.2 and 5.4.
- **The kerb fabric is lowest half way between the two tall peaks:** 17.7 m at v 45.7, u 79.5, in the lidar, and 18.5 at u 84. It hangs only just above the glass front there, so the inner edge of the canopy swings out past the front (chosen; the lidar does not show that edge).
- **The kerb canopy runs out to a point** 6.4 m beyond its last peak, at u 79.5 and about 17 m. The tables stop at the last peak.
- **The northern plant box is stepped:** outside u 75 it begins at v 131.3, not 127.3. Built whole, it would cut the last kerb peak.
- **A camera solved on far points misses near ones.** With the brief's cameras the kerb peaks stand 0.7 to 0.9 m off on average, up to 1.5 m, and the caps and spires 0.2 to 0.3 m. Solved again on both together, the kerb peaks come to 0.30 m in the aerial and 0.14 m from the south-east, and the caps stay where they were. The model was right, so check a miss against the lidar before moving a part.

### Building it

- **Put rings round each cap into the grid of the roof.** A plain grid cut the cap's foot into teeth. A block of cells round the cap now gives way to rings that shrink to the foot's own outline, and the dark line under the hood is even.
- **Begin the cusp where the fabric ends, not at the hood's foot.** The fabric ends 0.08 m inside the foot. With the cusp counted from the foot itself, the last ring lay level and the neck stood as wide as its hood.
- **Set the height of the innermost ring by hand** and let the correction die out over the next rings. The sheet does not meet the foot exactly, and that alone made the line wander.
- **Give a narrow neck rings of its own:** one at its foot, one half way up and the rest closest together where it begins to flare. Evenly spread rings cut a corner of 0.12 m there.
- **A blunt end needs a mesh line at each of its corners.** The rows at 0.6 m from the mast line and the columns 0.6 m either side of the tip are there for that. At the end corners all rows but the last fall together, so that the end is one straight piece.
- **Keep the bar between fabric and drum 3 cm under both tops.** At 1 cm the flicker check found it.
- **Cut all walls that meet at a corner at the same heights.** `terraces` turns a height for each cell of a plan into one closed shape and does this by itself. It breaks where two high cells touch only at a corner: move a plan line then.
- **End a hidden foot just under the surface that hides it.** The dark collars under the hoods ran 0.9 m down inside the fabric. In the app their flat bottoms, seen almost edge-on, showed through it as short dark dashes between 100 and 300 m, and went away with anti-aliasing off. They now end 3 cm under the fabric's edge. That this cures it is likely, not yet seen in the app.
- **Two shapes must not share a corner point,** or the check for open edges reads them as one badly joined shape. The side decks end 5 cm inside the side building.
- **Floors below ground count as flicker too.** Hall, side buildings and north wing overlap there, so they end 2 cm apart, from -16.50 to -16.54 m.
- **`extrude` and `pillar` darken at height 0,** not at this model's ground of -7.6 m. Use `foot_shade` or `block` for anything that runs down to the skirt.
- **A key made by rounding splits points that lie on the rounding edge.** The underside is looked up by its roof corner's place, and corners at 34.2125 m went both ways. An odd offset before rounding cured it.
- **8-bit vertex colours and shared corners took 0.52 MB off, and nothing can be seen of it.** `glb.slim` runs after the export: colours as bytes (0.33 MB), no texture coordinates on the two materials without an image (0.05), and corners that are then the same in every number made one (0.15). Read back, no corner or normal had moved, and no colour was off by more than an eighth of a step in 255. The tower's script does not call it, and its GLB came out byte for byte the same.
- **A strut that ends in the middle of thin fabric comes through it.** The kerb canopy is 0.10 m thick and its struts 0.15 m. They end with their top, not their axis, in the middle of the thickness, on the mesh's own line through the peak.
- **Struts that start at one point share corners.** Three round bars from one place in one plane have the two corners on the line across that plane in common, and the checks read them as one shape. Start them 2 cm apart.
- **Sink bands into a wall as part of the wall.** `terraces` lets a band in when its look is `"sunk"`; the piers across it are plain boxes set in behind, 3 cm back from the wall's face, so that nothing lies in one plane.
- **Fit the square of a leaf's half width,** not the width: the tips then come out round without points of their own. The table's rounded numbers give the vault a waist unless the fit is a soft one, which misses them by up to 0.5 m and lies nearer to the lidar.
- **A ray aimed along a mast line slips through the fabric's joints** and finds the mast inside. Move the ray 1 or 2 cm to the side.
- **A curve fitted to a table curls up past the table's last point.** The valley beside a tall tent ends in the table at u 34, the fabric at 34.45. There the fitted line rose while the sheet beside it fell: a pale streak, 4.3 L\* lighter than the fabric 1 m to either side. The points stayed. The normals now follow the sheet alone from u 31.2 outward, with their slope taken over 3 m, which leaves 1.9 L\* at most.
- **Even the normals along a ring, not the ring.** A narrow neck under an end cap showed lumps of light where two sheets meet. Three rounds of turning each normal towards its neighbours cleared them, and no corner of the roof's upper face moved. The underside is set off along the normals, so it moved by up to 2 cm.
- **White fabric needs a darker still.** At full exposure it is pure white and hides every fault; all views of this model are taken one stop down.

### Images

- **Give each wall a run, and fit whole bays to the run.** `terraces` joins the pieces of one flat wall that look alike, and `fit` stretches the bays to it, so a bar stands at every corner. The clerestory has 120 bays, not the 119 that lie nearest to 2.29 m: with an even number a bar stands at every valley post.
- **Black bands belong on the sheet, not in the mesh.** With the tints gone, the walls need no cuts at the bands, and the clear glass lost 300 triangles.
- **Check that every face lies on a strip of its own material.** It found two faults that no other measure did. The end walls reach 0.36 m over their strip, into the gutter, so the first strip needs a whole gutter of its own colour over it. A wall behind the northern plant box ran 3.4 m past the corner glass, into the next strip.
- **A clear band that starts as dark as the black one is lost.** On the side and corner glass each clear band begins at 0.6 of the way to its full tone (chosen).
- **Polar places on a coarse mesh lose their turning points.** On the end canopies the place along the sheet rises and falls between two ridge lines. Laid out to 0.45 of the bay, the double band and the outer seams came back as pointed loops round the cap. The canopies now stay inside the third thin seam and reach their furthest place early.
- **A seam between two mesh lines vanishes.** The canopies' seam to the tip shows only since it follows the mesh line 0.6 m beside the middle.
- **One sheet for three sizes of cap must begin under the smallest.** A tall cap ends at 0.55 of the way to the edge, a typical one at 0.64. Begun beside the typical cap, band and seams hung 3 m below the tall ones. Begun further in, they are hidden there and right here.
- **A share of a tone is a share of its sRGB numbers,** as on the tower. At 330 to 380 m in the still the ridge seam and the double band are about 2.3 L\* darker than the fabric beside them, under the brief's 3.
- **A narrow strip with a pattern along it turns into its neighbours from afar.** The shed roofs lay on a strip 32 rows high and read L\* 40 from the cab beside a plain roof of 77. The plain roof lay on a strip of 16 rows and kept its colour, for each of its faces sits on one spot of the sheet, which is read unshrunk.
- **Shrink the sheet to 1/8 and 1/16 to find such a strip.** `measure_shrunk` compares the colour in the middle of each narrow strip with its own. A strip needs 36 rows, its half of both gutters included, to come through 1/16 clean (worked out).
- **Fewer pixels a metre along a strip help as much as more rows.** The renderer picks the shrunken copy by the denser direction. The rings' strip held 16 panes at 142 pixels a metre along and 21 upward; with 64 panes and 112 rows it holds 36 and 50.
- **Put plain spots side by side in one strip.** Three of them took 84 rows with their gutters and now take 28, which paid for the rings.
- **After rewriting a measure, look for its lines in the log.** A lost call dropped eight checks, and the run still passed.

### Night

- **A glow image can differ from the colour image under one set of texture places.** The end canopies share the fabric's sheet with the hall, but stay dark. Their places lie past the sheet's edge: the colour image repeats there as in a mirror, and the glow image is held at its last column, which is black but for a fade beside the glass. No further material and no second set of places was needed.
- **Make tents of two sizes share their places inside the glass.** Counted as a share of the way to the edge, the pale triangle began 7 m too far out on the tall tents. Inside the glass they now take a typical tent's places, so it begins over the clerestory on both, as in the photo of June 2016. By day the seams moved with it, and nothing else.
- **By night the seams decide the look.** At 0.25 of the fabric beside them they show far more than by day, and the day drawing was wrong for it: its thin seams run between ridge and band, where the photo has none. The glow draws the band dark from side to side and puts the thin seams outside it, down to the valley.
- **Give a small glow room on the sheet.** From afar the renderer reads a shrunken copy of the image, where neighbours mix. The kerb canopies' underside and top first lay 16 pixels apart; the top would have caught the light below. They now lie half a sheet apart, at 13 pixels a metre in place of 102. Averaged in the same way (worked out), the top beyond 2 m from a peak stays dark from the cab too.
- **The rings of the tall caps lost light from afar.** The first look measured L\* 44 close up, 29 at 300 m and 28 from the cab, under the fabric's 41. Their strip was too low and too dense along its length (see "Images"). On the new one, bars and panes together stay at L\* 50 at 1/8, 1/16 and 1/32 of the sheet, against 44 for the fabric at its foot (worked out from the glow image, before the app's tone curve).
- **Take night stills through the app's tone curve.** Blender 5.3 has it, "Khronos PBR Neutral". With it the amber foot reads L\* 45 to 47, C\* 19, and under the caps 29. That includes light from other surfaces and Blender's sky, which the app may not add: the glow alone gives L\* 39.
- **Blender lights the caps from the rings and the fabric below them; the app does not.** The brown sheen on the hoods in the stills will not be there.
- **Glass that no photo shows by night stays dimmer than the roof.** At 0.40 in cool white the north wing measured L\* 53 in the app, 14 over the tents, and was seen before them. At 0.22 in the hall's neutral tone its lit panes went from L\* 54.5 to 38.8 in the still from the cab, and from C\* 6 to 11.
- **Dark blocks of several bays make a chessboard; a dark line at every floor makes ribbons.** Each storey of 3.2 m is lit for 2.7 m, and one bay in eight is dark. The lines run on level round the corners and over the joint between wing and bridge.
- **A sheet cannot keep dark bays apart where two walls meet.** On the sheet none stands over another, but each wall counts its bays from its own end. Under the bridge, whose glass starts anew at 11 m, a dark bay of the wall below touches one of the bridge's.

### In the app, first look

- **The ground** at the origin measures 1632.28 m with terrain flattening on, and 1631.95 to 1632.70 m round the building.
- **A floor that hides the ground goes over the highest ground beside it, not over the ground at the origin.** The dark floor under the road decks first lay at -7.3 m, 0.3 m over the ground at the origin. At the south end of the east deck the ground came 1 to 5 cm through it, with a white roof of the satellite picture. It now lies at -7.0 m, 2.8 m under the nearest dark band in the wall behind it.
- **The fabric in the sun** measures L\* 81 to 84, so its limit is 84. Darkening it to reach 80 would worsen its shaded side, which is already about 50 L\* darker.
- **From the cab the white tents are slate grey at every hour in December.** That is the app's light on faces turned from the sun, and not the model. In September they read white.
- **Coated glass seen from above is navy.** The vault, `#1E3034` at reflection 5.5, came out at L\* 26, C\* 14, for it shows more sky than itself. It now has a material of its own, six times as bright at reflection 3, worked out at L\* 39. The real glass in the satellite picture has L\* 53, sky included.
- **A wall that no OSM building covers needs a look of its own.** The bridge's north end was plain dark, for a link that the app draws lower down. It stood there as a black rectangle of 20 by 11 m, facing the tower.

### What Blender can say about the look guide's 0.58

- **The factor does not depend on the colour.** In the aerial still (sun 35 degrees high, on the west side) five tan, grey and cream walls stand at 1.18 to 1.26 times their linear base in red, whatever their tone. The factor's size is that of Blender's lamp, so it says nothing about the app's 0.58.
- **It does depend on the way a face looks.** Against a sunlit wall, the tents stand at 1.0, the hoods of the caps at 1.2, the shed roofs at 0.9 and the hotel's roof at 0.75, in that one sun.
- **The app agrees.** Measured there, walls stand at 0.57 to 0.58 of their linear base, the tents at 0.67 to 0.73 and the hoods at 0.69. No hood came out more than 4 L\* lighter than the fabric.

### The hotel

- **The lidar gives its foot, not only its roof.** The body ends at 11 m, on columns, over a plaza at 5.8 m. The slab the brief calls a podium, at 10.4 m, is a ledge along both long sides. What stands at u 94 to 107 is the road that passes, at 8 to 9 m.
- **Straighten a photo on four corners of a wall to count its windows.** The aerial gives seven bays and ten storeys of 2.93 m on the west end. The photo of October 2026 gives the same storeys on the south face, and four dark upright stretches, at 28.5 to 37.5 and 58.5 to 70.5 m either side of the middle.
- **The roof falls more steeply than the brief's table.** At u 20 the lidar reads 37.2 m, and the first table had 37.9. With 37.2 built, the curve lies within 0.45 m of the lidar from u 0 to 40; before, it was up to 0.9 m too high at u 16 to 18.
- **One image serves both long faces, and its rooms must not come back.** With 8 storeys in the image and three stretches a side starting at the same bays, the cab saw the same block of lit rooms four times. The image now holds 16 storeys, and every run of bays between two cuts starts at a bay and a storey of its own.
- **Count the repeats, do not judge them by eye.** `blocks_again` reads the lit rooms off the finished file and counts the blocks of 5 by 5 that come back, mirrored ones too: over 160 on each face before, none now. The image's last four bays are blank, for the dark stretches.
- **Two models that belong together take one place in the manifest.** The app asks for its ground at each model's own spot. With terrain flattening off, the hotel's spot lay 9.7 m lower than the terminal's, and the vault stood out of the hotel. The hotel's offset of 198.4 m is now in its mesh, and both entries hold the same position.

### The hotel's end walls and the station roof

- **The app's ground under the station roof** lies between -7.5 and -7.3 m with terrain flattening on, but for a hollow beside the podium (-8.7 m). Its highest point is at -7.297 m, and the floor lies 0.3 m over that, at -6.99 m. With flattening off the railway's cutting is there: -17.6 to -19.9 m, and -21.5 m in the coarse tiles that far cameras load.
- **Skirts at -16.5 m end in the air there with flattening off.** The station's floor, back wall and beam run down to -22 m instead. From outside the roof then stands on a grey drum 11 m high.
- **With flattening off the app draws way/348668325** as a pale round slab over the station. With flattening on that slab is buried, which is why no still showed it. The terminal hides it now.
- **Lay a roof that is one curve across in strips along it.** Every strip between two lines of equal u is flat, so the whole station roof costs 820 triangles, and the bars drawn along v stay straight whatever the plan's edge does. The plaza roof's fan of cells needs 3,150.
- **Rectify the satellite picture to see what a roof has to cover.** Seen from above in the app and laid out in u and v, the picture of the real roof lies inside the new outline all round, but for a thin grey line 1.3 m outside it on the west side.
- **A tone worked back through the app's curve still has to be read there.** The end wall's first tones came out at C\* 4.6 in place of 7 to 12. In the shade the app shows about 0.15 of a base colour's linear light, not the 0.33 the brief took, and adds neutral light on top.
- **Give the reflection the teal, not only the base colour.** An untinted reflection greys the wall: at 3 no base colour within the look guide's C\* 15 reaches the target (worked out from the readings).

  At a weight of 0.35 and a colour of (4.1, 6.0, 6.4), about half of the teal lies in the reflection. The end wall then measures L\* 16, C\* 8 in the close still and L\* 17, C\* 8 in the card's.
- **The exporter keeps the two specular numbers apart** while the strength is 1 or less: it goes out as `specularFactor`, and the tint, over 1 or not, as `specularColorFactor`. A strength over 1 is multiplied into the colour, and the factor stays 1.
- **An upright's sunlit side is what makes it show from afar.** In the close still, on one and the same glass, uprights 0.10 m proud stand 24 L\* over it and uprights 0.03 m proud only 11. At 1 km they are no steadier for being flatter. On the darker glass that is built they stand 28 over it.
- **A tint in the reflection goes dark at night; one in the base colour does not.** The app cuts reflections to a tenth then, while its night light falls on the base colour. With the teal shared between the two, the end wall's unlit windows measure L\* 9, the strips of curtain 10. The end wall's lamps burn at 1.02 of the long faces' to look as bright.

### Still open

- **The end wall seen almost along its face is a slate blue-grey,** L\* 23, C\* 6, as from the south-east, where a photo of 28 July 2016 reads L\* 3 to 14. The weight of 0.35 is what keeps it that dark, for it also limits what glass seen that flat reflects: with an untinted reflection of 1.5 the wall reads L\* 40.
- **The end wall's unlit windows are a little lighter by night** than the long faces', L\* 9 against 4, and still teal. Both lie within the look guide's 3 to 12.
- **In the aerial of September 2025 the station roof's point lies about 30 pixels, 3 m, further south** than the model's, once the camera is fitted to the hotel's corners. The lidar of two years puts it where it is built, and that end of the photo lies beyond every point the camera was fitted to.
- **From the cab the road decks show plainly,** 36 m out on either side. The brief expected them hardly to differ.
- **How the hotel looks at night is an estimate:** 40 percent of its rooms lit, warm. No photo was measured.
- **The hotel's dark upright stretches do not show by day.** The sky in the glass covers them in the stills.
- **The corrections after the first look have not been seen in the app.** Whether the dashes are gone, the rings read from the cab and the vault is pale enough is worked out or judged on Blender's stills.
- **The dark floor under the decks shows from the cab** as a dark strip through the open north end of each deck. It ends inside the deck's edges.
- **The higher dark floor and the wing's new light have not been seen in the app.** Both are measured in the GLB and judged on Blender's stills.
- **With terrain flattening off the terminal stands 2.9 m too high,** for the app's ground at its origin is then 1635.31 m.
- **The level lines on the fabric waver** by a few pixels close up, where the scalloped edge bends at a ridge. They follow the brief's rule, a share of the way to the edge.
- **Without the plaza the ends stand on stilts.** With `recess`, the other side of choice 3, the blocks under the southern struts, the south piers and the vault's walls rise 13 to 16 m out of the app's ground. The brief accepts it; `decks` hides it.
- **The valleys beside the end pairs have no post.** They lie at v 137.2 either way, beyond the end walls, where there is neither clerestory nor flat roof to stand on.
