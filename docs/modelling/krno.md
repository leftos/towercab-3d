# KRNO: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/krno.md), the sizes in the [brief](briefs/krno-tower.md) of the tower; what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun, at dusk and at night, with terrain flattening on and off. Terminal, concourses and hotel are still the app's own OSM buildings.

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
