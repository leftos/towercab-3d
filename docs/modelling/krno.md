# KRNO: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/krno.md), the sizes in the [brief](briefs/krno-tower.md) of the tower; what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun, at dusk and at night, with terrain flattening on and off. The [main terminal](#main-terminal) is complete and installed too, and has been seen in the app in the same lights. Concourses and hotel are still the app's own OSM buildings.

## Control tower

Built by `scripts/scenery/krno/tower.py`: 3,900 triangles, 0.3 MB, 12 materials, 4 images. The base building and its link to the shaft are part of it.

### Measuring the real tower

- **The outline fits both solved photos.** The ten corners the brief names fall within 2 pixels of their places in the photo of 2010 and in the live camera's frame of December 2026.
- **The coping may stand out a little more.** In the live camera's frame its ends lie 1 to 2 pixels outside the model's, about 0.15 m. The lidar's 6.75 m is built.
- **The lidar agrees.** Half of all returns within 0.6 m of the model lie within 0.05 m of it in both flights. Walkway, roofs, glass and awnings are at 0.02 to 0.08 m; the parapet with the flare under it is the loosest, at 0.10 m in 2017 and 0.13 m in 2023.
- **The cut's zero is not the shaft's axis.** In the kept lidar files the cab's rim is centred on u 1.14, v -0.27. Take that off before comparing, or every part looks a metre too far east.
- **A lidar patch is not a box until a photo says so.** The patch 1.4 m wide and 9.9 m high in the north screen is a white ball, and the "wide, low box" in the photo of 2010 is an opening in the screen beside it.
- **Look at the whole frame of a solved photo.** The live camera's frame was solved for the cab and also held the base's north door, its louvres and the ball.
- **Measure a small opening in the photo and in the model's own still from the same camera.** The base windows' glass read 0.87 m in the photo and 0.50 to 0.61 m in the model, where 0.60 was built: so the method reads true and the glass was too narrow. The two slots on the box were found too narrow in the same way.
- **Judge a louvre by its mean lightness, not by its lines.** In the photo the three louvres stand 16 to 21 L\* under the wall beside them. Gaps 0.03 m wide gave 9 to 10; 0.045 m gives 13 to 14.

### Building it

- **Cut a wall by lines, not by a grid.** `fill` hands the outline, the joints and the edges of all openings to Blender's constrained triangulation and asks for a look at the middle of each triangle. A wall with nine openings needs no cut that runs past an opening, and two walls that share the same rows close without a gap.
- **Lay the tile so that a field's upright joint falls in the middle of the face.** Left and right field run on through the tile's edge, each on 0.98 of its width. The corners then show no half joint.
- **Begin the hidden bars behind the first one.** With the narrow ends of the upper and lower box in front of the bar on the glass, each joint showed as a small knob in the light. They now begin 2 cm or more behind its inner face, half as wide, and no end is seen.
- **Make all three boxes equally wide to the eye where they meet.** Each box is as wide as its distance from the axis asks, counted from the joint. Counted from the middle of the glass, the lower box came out narrower and the bar showed a step.
- **Cut the head of a corner bar low.** With its inner edge 0.16 m over the glass it stuck out through the brown band beside the corner, where the walls fall back. 0.04 m is enough.
- **Build link and main block as one shape, with the link's end open to the shaft.** The parapets run into the shaft and the roof ends 3 cm inside it.
- **Give the underside of a cap that sits on a lens the shape of a cone.** A flat one lies level inside the lens and fails the check for hidden levels.
- **Both tests the brief wanted broken do fail.** `--break bar` ends one bar at the sill and `--break shelf` lays the shelf 0.3 m higher at its edge.
- **A shelf 0.3 m too high is not seen from the set eye,** only from 1 m above it. At 0.45 m the rays from the eye meet it as well, and that proves the test that tells it from the parapet's inner face, which has the same material.
- **Let the rods carry the screen.** It hangs 0.6 to 1 m clear of the roof; four rods inside its south wall run down into the roof, so no part floats. They stand 2 cm behind each face of the wall, which keeps the flicker check clean.
- **Build a wall with an opening as one closed C,** outline and inner line joined at both ends. Its ends are real faces, and no two boxes touch.
- **Measure new gates on the last installed GLB first.** With `--no-build --draft` on a copy of it, each gate for a changed part has to fail; the few that hold there too are broken on purpose in one more draft.

### Seen in the app

- **The ground is where the brief has it:** 1342.61 m with terrain flattening on and 1341.46 m with it off. The eye stands 54.90 m over it in both.
- **Nothing but bars, parapet and walkway is seen from the cab,** with flattening on and off, and no line at the sill.
- **The walkway draws no line through the brown band.** It begins 0.65 m behind the parapet's edge but 0.48 m behind the flare at its own height, under the 0.6 m of the look guide. Seen square on from 40 m up, at 300 m and 1 km (the north side at 1 km only), no pixel of the band stands over 2 L\* off it; on the diagonal at 1 km 4 do.
- **The colours came out as worked out,** in sun, with the sun 18 degrees high:

  | Part | Measured | Range in the brief |
  |---|---|---|
  | Tan | L\* 59, C\* 11 | 52 to 64, 9 to 18 |
  | Brown | L\* 33, C\* 15 | 26 to 40, 14 to 30 |
  | Base walls | L\* 52 to 54, C\* 10 | 46 to 58, 9 to 18 |
  | White rim | L\* 66 to 67 | 62 to 76 |
  | Base roof | L\* 63 | under 80 |
  | Band on the base | L\* 21 on the link's west wall at a slant, 29 square to the sun; C\* 6 to 8, hue about 90 | 17 to 28, 5 to 13, hue 60 to 100, on the west wall |
  | Cab glass | L\* 10 to 18, and 46 where it mirrors the sky at a slant | 5 to 25 |

- **In shade** the tan stands at L\* 27 to 30 and the brown at 12 to 18.
- **The tan is 3 to 5 L\* lighter than the sunlit OSM walls beside it,** against a limit of 8.
- **At night, with night darkening on,** tan is at L\* 12 to 13, brown at 6 and the cab at 11, C\* 4. The parapet's inner face is at L\* 12, C\* 6 to 7; by day in shade at L\* 38, C\* 2.
- **Warm paint stays warm at night.** The tan keeps C\* 10 to 11, over the look guide's 7 for a warm wall. The paint is right by day. The outside is left so, since the frame of November 2026 shows C\* 6 to 7. The parapet's inner face, which has no source, has a greyer paint.
- **Work a night colour out for the 8-bit pixel, and leave a margin.** `#C0B8A8` was worked out at C\* 6 for that face and measured 7.5. `#C0B9AC`, two steps greyer, measures 6.2 to 6.7: on so dark a wall one step of one channel moves C\* by about 1.
- **The beacon keeps its time.** Read from the lamp's value in the running app about 30 times a second, it goes on every 2.48 to 2.52 s and is lit for 1.23 to 1.27 s.
- **The white ball is grey from the north by day,** L\* 36, since that side lies in shade.
- **To see the base's north side,** stand at 39.499583, -119.762395, 12 m over the ground, heading 216, pitch -15, 60 degrees wide. Door, louvres, ball and opening are all in the picture.
- **The ribs of the base walls** swing 2 L\* in full sun, where the photo shows 5, and 5 to 6 on the west side at 300 m and 1 km.
- **From bearing 262 a hangar stands in the way at 1 km and 5 m up,** and from bearing 340 one stands at 300 m. Take those stills from 30 or 40 m up, or from bearing 230.
- **The satellite picture shows the real tower's roof and its shadow** to the north-west. With the model on, a pale edge of it is left round the foot of the shaft.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Tan tile | `tan_panel` alone | One field of the shaft with its level joint at the foot and its upright one at the edge |
| Relief tile | `base_ribbed` alone | Sixteen upright ribs, 6.4 m wide |
| Trim sheet, colour and light | `cab_glass`, `base_glass`, `dark_gap` | The cab's ramp, the lit slot, three louvres, plain glass and plain dark |
| None | the other seven | One colour each; `matt_top` has its tones in vertex colour |

### The card picture

`scenery/KRNO/card.webp` is a still of the app: 155 m from the shaft on bearing 215, 40 m up, aimed at 31 m, field of view 45 degrees, 14:30, no clouds. It is scaled from 1600 by 900 and saved as lossy WebP at quality 85. Take it again when the terminal has its model.

### Still open

- **Rods stand on the south parapet and by the east one** in the photo and are not built.
- **A pale line runs right under the dark band** in the live camera's frame, about as high as the band. It is not built.
- **Small fixtures are left out:** a ladder on the south screen, two fixtures about 0.5 m wide high on the north wall, and a white fitting inside the screen's north-east corner.
- **East side, doors and lights of the base building** are chosen, since no source shows them.
- **A real building stands about 30 m north-west of way/1053384799** in the satellite picture and is missing in OSM.

## Main terminal

Built by `scripts/scenery/krno/main_terminal.py` from its [brief](briefs/krno-main-terminal.md): 26,300 triangles, 1.3 MB, 12 materials, 6 images. The build with its measures takes about 40 s on a builder, all its stills about 7 minutes.

### What stands

- **Finished in shape:** grey block with undercroft, braces and plant, collar, caps, flat roofs, both courts, both links with the joint to the concourses, low block with its units, the halls' roofs with sunk square and pyramids.
- **Finished in shape on the kerb side:** eaves with fascias and brackets, the baggage hall's kerb wall, canopy on its stone columns, the ticketing hall's glass wall with blocks and portals, bridge with head, lobby and posts, lift tower, pavements, shelter.

### How it is put together

- **All roofs and courts lie in one plan** (`Plan`), which is cut into triangles once. Each place has one top and one underside, and a wall stands wherever two neighbours differ. The whole mass is one closed shape: no roof runs on into a wall, no face lies inside, and the first build had no open edge.
- **Put whatever stands on a roof into the plan too.** As boxes of their own, the units left dozens of level faces close behind a wall (their own undersides, and the deck under them). As roofs of the plan they leave none.
- **A `Zone` is a part that is open below:** undercroft, dock, the ledges of the links, the space under the bridge. Its soffit and the walls round it follow from the plan.
- **A parapet belongs to edges, not to a roof.** `rims` lists them. Where two roofs run on into each other neither has one there.
- **No line inside a roof may reach a wall with a sunk window.** It parts the wall there, and the window gets a side in its middle: 14 open edges. End such lines behind the parapet.
- **Two roofs may cross along an edge,** as the half cap does over the hall's parapet. `Plan` then ends each wall at the crossing.

### How the kerb side is put together

- **What stands on posts belongs to the plan too.** The bridge's posts are `Zone`s that go down to the ground, the lobby is the part of the head without a zone, and the lower ceiling is a zone of its own. No post hides a level face in the soffit it carries.
- **`stack` makes any shape out of rings,** one over the other: the lift tower from the ground to its roof is one closed shape of nine rings, and nothing level lies hidden under cornice or lantern.
- **`wedge` makes all brackets,** on the eaves and on the parapets, and `pier_and_fin` what stands under each of them. `stone_column` makes one column with foot, steel, arms, lamps and strut; `portal` and `booth` make the ticketing hall's family.
- **A parapet that is not along u or v** is three roofs, one inside the other, made by `inset`: rim, slope, deck. Their corners are joined by lines, or the slope folds the wrong way.
- **Two shapes that end in one place must not share an edge.** The blocks along the glass wall end 1 cm apart behind it; with one common corner the test for open edges counts four faces on one edge.
- **Give two faces that lean and meet the same corners.** The rows for the darkening are cut on each face by itself. On an edge that one face knows whole and the other in two parts they fell 0.1 mm apart, and the portals had open edges.
- **A head or a foot inside another shape gets a slope of at least 0.16 a metre,** and then no longer counts as level.
- `--break` takes several names at once. `eaves,families,struts,bridge` makes every gate from 12 to 15 fail in one build.

### Images, colours and light

| Picture | Read by | What is on it |
|---|---|---|
| Glass, colour and light | `dark_glass` | A strip for each kind: the ten windows, bridge, baggage hall, portals' doors, ticketing hall, and a plain one for frosted panes |
| Greys | `grey_panel`, `tan`, `lift_blue` | Bands for the block's joints, the plant boxes' ribs and the lift tower's panels. One spot of pure white serves every plain face |
| Seams | `eave_metal` | Relief of four seams, on eaves, fascias and the panel over the glass wall |
| Stone | `stone` | Two metres of ledge stone in courses of 7 to 15 cm |
| Kerb light | `kerb_lit` | One bay of the soffit with its lamp, the wall under it, the canopy with its bright front strip, plain spots for lamps, walls and what stays dark |

- **A `Look` says where a face lies on its picture** (`drawn`), from the corner, the face's normal and its middle. Every such place follows evenly from the corner's place, so the way a face is cut into triangles never bends the picture.
- **One grey picture can serve several paints,** since it only multiplies them. The brief gave the plant boxes and the lift tower no picture; so they have joints without a seventh image.
- **A sunk pane at 45 degrees shifts along its wall.** 0.15 m deep moved the splays' bars 0.11 m aside and left a sliver of a pane. `bridge_glass` takes the shift off.
- **What reads as brick is brown stone with a dark outline.** Pale grey and tan stones, 7 to 15 cm high, with joints hardly darker than themselves, read as ledge stone. Compare its lightness with a painted wall in the same photo before choosing the base.
- **A tint for darker stone is judged beside the paler one in the app.** The columns' tint of 0.82, 0.71, 0.65 left them as light as the blocks and orange, since they stand more in the light. 0.66, 0.61, 0.58 puts them 4 L\* under the blocks and only a little browner.
- **Weak lamp light is nearly white in the file** (`neutral`): the app's tone curve turns a tint under 0.08 brown.
- `--break` also knows `shift`, `few`, `budget`, `unsound`, `light` and `manifest`, which make gates 1 to 5, 7, 9, 11, 16 and 17 fail in one build, and `bright`, which stops the build at a tone over 1. The file holds colours as 8-bit numbers, so a tone over 1 can be caught only before the export.

### Seen in the app

- **The ground is where the brief has it,** at all nine points it names, to 0.01 m, with flattening on and off. `height` stays 0.
- **Decks showed through the walls as pale dashes,** half a metre under every rim, from the cab at 15 degrees and from 1 km. They fell 0.09 m in 4 m, 1.3 degrees, and the cab looks down at 2.1.
  - **What counts is the slope along the line of sight.** The cab sees the front 34 degrees off square, so 2.6 degrees across the wall are only 2.2 toward the viewer.
  - **A roof between two parapets needs a line down its middle.** The deck's lines lay only 0.6 and 7.6 m behind each parapet. Where the block is under 15 m deep, triangles ran from parapet to parapet and lay level: 64 dash pixels in shade. One plane that falls away from the cab ended them. Up to the row under the rim, 3 pixels are left from the cab at 15 degrees, all at the lit south corner, 1 at 1 km at 60 degrees, and none in the other four stills.
  - **The place where the fall ends draws dashes as well,** at 4.6 m behind the wall. The wide roofs now fall for 7 m; links and low block are clean at 1 km.
  - **Count them.** Project the wall into the still and count pixels more than 2 L\* over its middle value. A look at three times the size had passed walls that still had 39. Count up to the row under the rim. A count that stopped 0.35 m below it found 10 of 64.
- **The ledge of the links was not to be seen,** since the app casts no shadow under it. The wall now darkens toward it in vertex colour.
- **Colours in sun,** 6 to 27 degrees high in late December:

  | Part | Measured | Target |
  |---|---|---|
  | Tan | L\* 57, C\* 9 | 57, 8 to 14 |
  | Grey | L\* 60 to 64, C\* 3 | 61, at most 5 |
  | Cream | L\* 63 to 65 | 65 |
  | Bright hall roof | L\* 64 at noon | 71; the sun stands only 27 degrees high |
  | Baggage hall's eaves, south of the seam and north of it | L\* 42, C\* 4, hue 93; L\* 40, C\* 3, bluish | 39 to 46, C\* 2.5 to 7 in the south |
  | Ticketing hall's eaves | L\* 46, C\* 4, bluish | 44 to 50, C\* at most 4 |
  | Canopy's edge | L\* 30 | 28 to 36 |
  | Ledge stone: blocks, columns | L\* 45, C\* 4; L\* 40, C\* 6 | 42 to 50, C\* at most 7; 38 to 46 |
  | Column feet; low wall by the lift tower | L\* 36; L\* 43, C\* 2 | 34 to 44; C\* at most 2.5 |
  | Low block's ducts, straight from above at noon | L\* 59, C\* 4 | 56 to 66, C\* at most 5 |
  | Bridge glass: bars | L\* 31 | 26 to 37 |
  | Lift tower's blue | L\* 23 to 28, C\* 27 to 31 | 20 to 28, at most 50 |
  | Its glass | L\* 54 and 61 | 55 to 65 |
  | Ten windows from the cab at noon | L\* 14.5, 13.6 at the foot | 14 to 45 |

- **Grey stands 3 L\* over the tan** in low sun, in morning sun and in shade.
- **At night the front was brighter than its own windows** at their foot, with darkening off: a floodlight of 0.071 gave L\* 39 beside 34. At 0.05 the grey is at 35 and the tan at 33, and with darkening on both are at 24. The windows go from 34 to 41.
- **No pane outshines the map's:** its brightest measure L\* 84, the lift tower's glass the same, bridge 70, frosted panes 68, baggage hall 56.
- **At dusk, with the sun on the horizon, the app paints far terrain yellow.** That is the app's, not the model's.

### Measured against the sources

- **Film, both frames:** windows, columns, roof corners and the plant box lie 0.5 to 0.7 pixels off across and 0.3 to 0.5 up, half of them less, 2.7 at most. Each spot of the still was slid over the frame until the edges fitted best.
- **Live frame:** measured from the link's corner, slots and shut panel lie within 10 pixels across and 6 in height. The ledge lies 13 pixels lower under the roof's edge than in the frame, 0.4 m, so it may be at 3.7. The film gave the 3.30 that is built.
- **Lidar,** half of all returns within: caps 0.045 m, collar 0.04 to 0.06, links 0.05, baggage hall 0.07, ticketing hall 0.05, block 0.08, north flat roof 0.08, low block 0.09, south flat roof 0.09; eaves 0.04, canopy and bridge 0.06.
- **The block's roof has gutters the model leaves out:** the scans have it at 10.9 m at v 23 and v -13, where the model has the brief's 11.2 to 11.4. The ridge under the plant is built on the back part only.
- **Kerb side in two photos:** the north entrance (May 2024) and the architect's view of the ticketing hall were solved from the bridge's corners, the brackets and the columns. Stills `k_photo_bridge` and `k_photo_hall` stand in their places, `k_photo_eave` in that of spring 2024.
- **The columns fit with 9.14 m between them** to half a pixel, but 1.1 m farther south than the parapet brackets. Eye height and ground trade against that, so they stay in line with the brackets.

### What the first look at the sources had missed

- **Draw the lidar as one coloured plan before building.** Ten metres of grid and a colour step at every roof level showed at a glance which roofs have a parapet, that the collar goes round the block's corners, and that its west side is ridged like the caps.
- **Read a dark ground floor in two frames.** With the solved camera each edge gives its place along the front. Both frames put the closed bay's edge at v 38.2 to 38.4, so 5 m of it are open over a low wall, and both show a post in the middle of the braced bays.
- **A camera that is out across the picture still orders things.** The live frame is squeezed by 15 percent toward the right; stretching the still between two known corners placed the dark cells of the northern link. Count such cells from the end that is seen: the stair box hides the last one.

### What the photos of the kerb side showed

- **Solve a ground photo before trusting sizes read off it.** The first reading had bridge posts twice as thick as they are, portals 5.8 m wide instead of 8.0, the lobby's wall 2 m too far back and lamps on the wrong faces. Two corners of the bridge, the lift tower and a row of evenly spaced members are enough to solve one.
- **An architect's picture is often straightened and cropped.** Its upright lines run parallel, so solve it with no pitch and a free middle.
- **Look at every frame again once the parts stand in it.** Beside the live frame the still showed at once that the north-east corner has no bracket. The scans then gave the true row: it runs on past the brief's last one on all three edges, and the corners' tips are bare.
- **A lidar outline of a roof is the roof's edge,** not the wall under it. The lift tower's roof was to stand 0.3 m outside its plan; in both photos it stands right over the shaft.
- **Look at two scans of different years one by one.** The group on the ticketing hall's roof is in the scan of 2017 and in NAIP 2022, and gone in the scan of 2023 and in NAIP 2024.

### Still open

- **The canopy's front edge begins about 1.5 m farther south than its rear** in both photos, and purlins run under it. A plain slab is built.
- **The frosted run from bay 6 into bay 7** is read from one small photo, and the blocks at the south end mirror the northern ones.
- The western pair of bridge posts and the bridge's far end are in no photo.
- A dark vent 0.75 m wide high on the north flat roof's wall, near u 30, and small fans on the low block at v -147 and -72 are left out.
- The yellow objects on the low wall of the southern braced bay are taken for barriers.
- The hall's east rim is clean: the pixels counted there are the link's parapet in front of it.
- **Louvre hoods, stairs and rails round the northern plant box** are in the live frame and not built.
- **The north wall behind the eave** is plain tan with piers, where the live frame shows it mostly dark.
