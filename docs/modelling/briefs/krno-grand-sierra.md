# Brief: KRNO Grand Sierra hotel tower

Issue TC3D-693 (Model KRNO: Grand Sierra hotel tower). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the dossier's chapter ["Grand Sierra hotel tower"](../dossiers/krno.md#grand-sierra-hotel-tower). Read [the modelling guide](../README.md) and [the KRNO lessons](../krno.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's: published, lidar, NAIP, solved photo, estimate from a photo, inferred. **D** was read in the running app for this brief. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was cut again from both flights at a bearing of 82.5 degrees; they agree within 0.25 m across and 0.1 m in height. **M** comes from five photos and frames solved again for this brief, each checked at the near and the far end; see "Stills".
- No number comes from Esri, Google or Bing. Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only. No sign, letter or emblem,** no screen, no pattern of lamps on the end walls, and nothing in their place.

| | |
|---|---|
| Script | `scripts/scenery/krno/grand_sierra.py`, started from `common/shell.py` (`block`, `profile`) and the stills and gates of `main_terminal.py`. `common/` stays unchanged |
| Output in `scenery/KRNO/` | `grand-sierra.glb`, id `grand-sierra` |
| Origin | **39.522728, -119.779500**, u 0, v 0: inside the crossing of slab and wings, on the ground |
| Blender +X is **u**, bearing 82.5, along the slab to the east; +Y is **v**, bearing 352.5 | `rotation` 82.5, `height` 0, `scale` 1 |
| Heights | **h**, metres over 1350.6 m, as in the dossier. **`place(u, v, h) = (u, v, h + 1.20)`** |
| Skirt | Every wall goes down to h **-7.2** |

**Why 1.20:** the app draws the ground at the origin at 1325.80 m over the ellipsoid (D), 1.20 m lower than the real 1350.6 m less 23.6. Raised by that, the roof line stands against the mountains where it really stands. The ground here lies outside the flattened field: it is the same with flattening on and off.

**Why 7.2:** the drawn ground runs from h -0.4 before the south wing to -4.4 at the east end, 4.0 m; the look guide asks for that plus 2 m.

# Rulings

| Point | Ruling and reason |
|---|---|
| Shape | The real one: a cross with a raised core and strips of glass (owner) |
| Night | **Dark walls, a few lit windows, no signs** (owner). The orange floodlight of 2008 and the coloured light of 2014 are not built |
| Red lamps | **Three, steady,** where the night photo of March 2008 shows them: two on the east end wall, one on the south wing. The record of the obstacle file says "lit red" (P). None is seen on the core, where the dossier had put two |
| Casino, theatre, porch, pool | Stay the map's or the satellite picture's. The app does not draw the resort's outline at all (D), so the tower stands free, its white foot in full view |
| Arena on the same land | Left out: a building site until 2028 |

# What a controller and a pilot notice

The cab's eye is at h **46.9**, half as high as the tower (D). Everything of it that is seen stands above or beside the horizon.

| Part from the cab | Distance | Bearing | Degrees over the horizon |
|---|---|---|---|
| East end wall, south and north corner | 2,919 and 2,943 m | 332.9 and 333.1 | 0.9 |
| Step from the east slab to the lower east end | 2,933 m | 332.1 | 1.0 |
| Core, east and west edge | 2,953 and 2,975 m | 331.1 and 330.6 | 1.2 |
| South wing's end wall | 2,921 to 2,930 m | 330.4 to 330.8 | 1.1 |
| West end | 2,979 m | 329.8 | 0.9 |
| Foot | 2,943 m | 331.6 | -0.9 |

- **From the set eye the cab's own corner bar hides bearings 329.1 to 331.2** (D): core, south wing and west slab. In view stay the east slab, its step, the lower east end and the end wall. A controller who leans or a camera beside the post sees the whole. Take still 1 from both places.
- At 2,950 m a metre is 0.56 pixels at 60 degrees and 2.5 at 15: a strip with its pier is 2.4 and 10.5 pixels wide.
- The south faces turn 20 degrees from square and have the sun all day in winter. The east faces are in shade after noon.
- Pilots on approach to 17R pass it at 900 m (film of September 2026) and see the east side: the white end wall before a striped wing on each side.

It reads as **a wide, white, finely striped block with stepped shoulders and a plain white box on top, the only tall thing north of the field**.

## Ten things that must be right

1. **A cross, not a slab:** long slab, two short wings, a raised core.
2. **Four levels of roof** from the east: 94, 101, 108 and 90 m. High core, step down to the east, a longer step to the west.
3. **Upright stripes** from the casino's roof to under the parapet: 2.55 m of glass, 2 m of white.
4. The stripes are brown glass, never blue and never black.
5. On wings and east slab a **white band cuts the stripes** at 87.7 to 89.3 m. The west slab and the east end have none.
6. **Four blank white end walls,** higher and wider than what stands behind them, each with a head that steps in at 45 degrees.
7. Beside each end wall of the wings the strip is wider than the rest, 4.3 m.
8. The core's west side is a point that hangs over the lower west roof.
9. Under the stripes the white wall runs down plain.
10. No letters. The end walls are empty.

# Masses

L, 0.1 m, unless marked. Outlines are walls; a **rim** is 0.3 m wide.

| Part | Outline, u; v | Rim | Deck |
|---|---|---|---|
| **Core** | (3.65, -11.55), (3.65, 12.15), (-24.9, 12.15), **(-29.1, 0.3)**, (-24.9, -11.55) | **108.15** | 107.10 |
| **East slab** | 0.5 to 59.35; -11.55 to 12.15; from 57.69 on a wall, 0.3 m proud on both sides and as high as the rims (L, M, read again) | **101.20** | 99.95 |
| **East end** | 59.35 to 98.10; **-9.20** to 12.15 | **94.30** | 93.10 |
| **West slab** | -68.00 to -20.80; -11.55 to 12.15 | **90.20** | 89.10 |
| **North wing** | -20.80 to 0.50; 12.15 to 44.50 | **101.10** | 100.05 |
| **South wing** | -20.80 to 0.50; -44.10 to -11.55 | **101.10** | 100.05 |

- **The core hangs over the west slab:** its underside lies at **97.5** west of u -20.8 (M, 0.7 m). Below it, down to the deck, a smaller body: (-20.8, -8.5), (-23.0, -8.5), (-25.5, 0.3), (-23.0, 9.1), (-20.8, 9.1) (S). One dark cell 2.0 by 4.0 m in it, north of the point (F).
- Core's east face, over the slab's roof: a dark flush cell v -0.7 to 1.2, h 102.3 to 105.5 (M, 0.5 m). Its south face, over the wing's roof: another, u -5.0 to -2.3, h 101.3 to 106.4 (M, two photos, 0.5 m).
- **On the roofs** (L): box 4.5 to 6.4, -5.0 to -0.3, top 103.55; box -9.4 to -3.0, 38.7 to 42.4, top 103.20; box -17.1 to -10.7, -41.6 to -38.1, top 103.15; box -64.3 to -59.7, -7.0 to 1.0, top 92.25.
- **Room on the east end** (L): 59.35 to 66.5, -3.2 to 6.1, then to a point at (69.0, 1.4), top 100.0. **Spine** from there to 98.1, -1.8 to 1.9, top 95.70; small box on it 92.6 to 95.3, -2.5 to -0.1, top 96.60.
- **One mast** (M, L): 0.35 m square, u -22.9, v -11.06, just inside the rim, from the core's rim to 110.2. Thinner ones are left out; the 114.6 m of the obstacle file is a mast no source shows.

## End walls

Closed boxes, each a **head** over a **lower part that is as wide as the building behind it**. The head's lower corners are cut at 45 degrees.

| Wall | Thickness | Head | Head ends at; cut ends at | Lower part | Top |
|---|---|---|---|---|---|
| **South** | v -46.50 to -44.50 | u -22.60 to 2.25 | 88.5; 86.8 | u -20.80 to 0.50 | **103.80** |
| **North** | v 45.00 to 47.00 | u -22.60 to 2.30 | 88.5; 86.8 | the same | **103.80** |
| **East** | u 98.82 to 100.85 | v -11.20 to 13.90 | 81.0; 79.0 | v -9.20 to 12.15 | **95.20** |
| **West** | u -71.10 to -68.95 | v -13.30 to 14.00 | 77.4; 75.6 | v -11.55 to 12.15 | **92.90** |

- Plan and tops L; the cuts M in three photos for south and east, 0.7 m; the west one from one photo; the north one mirrored (I). **All four are 2 m thick** (M, read again while building: 1.8 to 2.1 m in the two photos of 2010; the lidar's top reads 0.8 m too wide).
- **At each lower corner of a head the upright side over the cut, 1.75 m high (M, read again on three heads: 1.7 to 1.9), and the cut itself are red-bronze** (`bay_bronze`). In every photo a small dark red wedge stands there. The dossier's "bay windows" are this.
- Each wall has one upright joint down its middle and, from the foot of each cut, a slanting joint 4.3 m long going on inward at 45 degrees (M). The two rows of little marks below them and the pattern of lamps are left out.

# Facades

**One pane grid for all faces** (M, 0.1 m, read again on both ground photos): a floor is **3.43 m**, a tall pane of 1.95 m over a short one of 1.48 m. The tall panes' heads lie at **85.8 + 3.43 n**. Two panes stand side by side in a strip, four in a wide one.

**The storey of the white band is 0.77 m higher than the others** (M, seven strips in two photos: 0.6 to 0.8). The upper row therefore has its floors at **86.57 + 3.43 n** and begins and ends with a whole short pane. On the east end, which has no band, that storey holds a short pane and two panes of 1.32 m, and a short one closes the strip.

- **Strips** are 2.55 m wide, sunk **0.25 m** (S; the photo shows a clear reveal). Piers and strips are geometry; the panes are in the image.
- **Heads:** the glass ends level; over it a sunk white triangle, 0.7 m high, closes the strip (M). In the upper row the foot has the same triangle pointing down. Along both slopes of every triangle runs a dark frame line, 0.10 m wide (M, in three photos; `dark_gap`), geometry in the triangle's own plane.
- **The first or last strip at an end wall, in the inner corner and at the step is flat,** without a triangle.

| Row | Glass from | to | Where |
|---|---|---|---|
| Main | see "Foot" | **87.05** | wings, both slabs |
| White band | 87.75 | 89.35 | wings, east slab |
| **Upper** | **90.0** | **98.3** | wings, east slab |
| Main on the east end | see "Foot" | **91.4** | one row, no band |

| Face | Strips | Basis |
|---|---|---|
| **South, east slab** | **12**, from u **5.2 + 4.54 k**, k 0 to 11; the last ends at 57.7 | M, two photos 0.85 m apart, middle taken |
| **South, east end** | one in the inner corner, 59.8 to 62.3; seven from u **64.35 + 4.56 k**, k 0 to 6; one from 96.2 to the end wall at 98.82, two whole panes | M, 0.3 m in two photos |
| **South, west slab** | one at the end wall, -68.95 to -66.4, two whole panes; nine from u **-64.2 + 4.65 k**, k 0 to 8 | M, one photo, 0.3 m |
| **South wing, east side** | one of 4.3 m at the end wall, v -44.5 to -40.2; six from v **-38.0 + 4.66 k**, k 0 to 5 | M, 0.3 m in three photos |
| **North wing, east side** | the same, mirrored about v 0.3: six from v 12.7 + 4.66 k; one 40.8 to 45.0 | M, 0.4 m; the first hidden |
| South wing, west side | as its east side | M, upper part, 1 m |
| North wing, west side | as its east side | I |
| North, all three parts | as the south side; on the east end no strip in a corner, since the wall runs on straight | I |

**Foot of the glass** (M where marked, 0.7 m): south side of east slab and east end **8.8** (M); wings' east sides **14.6** (M); south wing's west side 17.0 (M); west slab's south side **16.6** (M). By the roofs beside them (L), S: north wing's west side and west slab's north side 19.0; east slab's north side 15.5 to u 22 and 8.8 beyond; east end's north side 8.8.

**Below the glass the walls are plain white** to the ground. In reality the casino's roofs hide them up to 7 to 18 m; the app does not draw those. Nothing is added there.

# Roofs, soffits and dashes

The rule is the look guide's, section 5: a face hidden behind a wall shows through it while its angle to the line of sight is above 0 and under d / (2 f b), with f 1663 pixels at 60 degrees and 7292 at 15.

- **From the cab no roof can be seen or shine through:** the eye is at h 46.9, 42 m or more under every deck, with flattening on and off. The app draws no face from behind.
- **Undersides are the danger here.** The cab looks up at the core's overhang by 0.017, rise over run, across the south wing, whose wall stands 24 to 35 m before it. The limit at 60 degrees is 0.026 to 0.037: a level underside would draw dashes through the wing's top floors. **It falls 0.06 a metre from its edges inward**, 97.5 at the edge, and so turns away from every eye below 6 degrees.
- **The cuts of the heads** lean 45 degrees and are seen openly.
- **From the air** a camera sees the decks. Behind each rim the inner face leans to 1.5 m behind the outer wall; there the deck begins 0.35 over the height given, falls **0.065 a metre** for 7 m and is level from there. That is clean from every eye that looks down by less than 3.7 degrees and hides nothing else.
- **Behind the wings' west rims** the deck begins only 0.105 over and falls 0.03: at 0.065 it rises along the cab's line of sight almost as that does, and drew dashes through the south end wall.
- **Behind an end wall** a level deck shows to a pilot, so each deck also falls away from the wall before it: the slab 0.015 a metre to the west, the east end 0.03 to the west, the west slab 0.02 to the east, the south wing 0.02 to the north. The heights of the table hold at the places of gate 4.
- Tops of boxes, room, spine and end walls slope 0.08 m outward (at 0.10 the cab sees the east wall's top edge-on), or away from the nearest rim.
- The spine and the room end 0.05 m inside the walls they meet, never flush. **The foot of whatever stands on a deck slants,** 0.2 a metre or more: a level one, 5 to 8 m behind a wall, is seen from below and drew a dash.

# OpenStreetMap

```json
{
  "id": "grand-sierra",
  "modelFile": "grand-sierra.glb",
  "scale": 1,
  "position": { "lat": 39.522728, "lon": -119.7795, "height": 0, "rotation": 82.5 },
  "replaces": ["way/587088240"]
}
```

- **way/587088240** is drawn today as a beige cross with a grid of square windows, one height all over, 15 m too far west. Hiding it was tried (D): the tower goes, and **no other building comes up in its place**.
- **way/31711600, the resort, is not drawn** in the app, neither with the tower shown nor hidden. It is not listed. Should a later version of the map draw it, look again.
- **These stay as they are** (D): the porch south-west, way/1040020843; the roof north-west, way/588263993; the small house by the pool, way/588256338; and the low L-shaped building that begins about 1 m east of the end wall. The model must not touch the last one: still 7.
- The satellite picture shows the real roof and a long shadow on the ground around the model's foot. Accepted.
- **Version stays 1.0.0**, unpublished. Tower, terminal, concourses, `removes`, `cameraPosition` and `card.webp` stay byte for byte.

# Materials

All opaque, single-sided, metallic 0. Targets are the app's, in late December at 13:00.

| Material | Used on | Base | Rough, reflection | L\* in sun; shade |
|---|---|---|---|---|
| `white_wall` | All walls, end walls, core, reveals, triangles | `#E4E5E3` | 0.75, 1 | **68 to 76**; 38 to 48, C\* under 5 |
| `bronze_glass` | All strips | image, `#3A2E24` | 0.15; reflection tinted: `specularFactor` 0.25, colour (25, 13.8, 9.5), corrected in the app: at 0.7 and (7.1, 5.3, 4.1) the wings' glass in shade was blue | **20 to 42**, C\* 5 to 18, hue 30 to 85 |
| `roof_matt` | Decks, tops of rims, boxes, room, spine | `#D2D3D1` | 0.90, 1 | under 80 |
| `bay_bronze` | Corners of the heads | `#7A5A50` | 0.60, 1 | 26 to 38, C\* under 22 |
| `dark_gap` | The two dark cells, the frame lines of the points | `#3A3C3E` | 0.90, 0.3 | under 20 |
| `obstruction_light` | Three lamps | `#C4756F` | 0.50, 1 | 30 to 45 |

- **Where the colours come from:** in the film of September 2026 the walls are `#FBF5EC` in sun and near the picture's limit, so white paint; the glass `#696055` in sun, L\* 41, C\* 8, and `#312E33` in shade beside a pier of `#58545A`. In 2010 the same glass mirrors the evening sky in bright copper. The corners are `#583F39` beside a wall of `#A6A6A3`: a sixth of its light.
- **No wall is more than 8 L\* over the lightest sunlit OSM wall facing the same way.** If it is, darken the base in steps of `#E4E5E3`, `#DCDDDB`, `#D4D5D3`.
- The glass must read **brown beside the blue-grey glass of the terminal**. If the app's sky turns it blue (b\* under 0), raise the red of the reflection, not the base.
- Panes vary by up to 3 L\*, and all are 5 L\* lighter than the base ("In the app", 4). Bars between them `#14191C`, 0.12 m (M, both ground photos), level ones at full strength, upright ones at 1.0 at the sides, 0.8 in the short and 0.6 in the tall pane. A bar keeps a tenth of the glass's reflection: painted alone it vanishes by day.
- **Wall joints,** in the image: a level one at every floor and an upright one in the middle of each pier, 0.03 m, 0.92 of the wall. End walls and core: level ones only. They lie 1.0 m under the heads of the tall panes, and one, at h 89.0, in the white band (M). The upright and slanting joints of the end walls are flush parts of the wall, 0.04 m wide, 0.88 of its tone.

**Images, three:** wall tile, 3.43 m high by 4.54 m, 512 px, wrapping both ways, colour only; glass sheet, colour, 512 px, four strips wide and two floors high, with one column lit, warm below and neutral above; glass sheet, light. The panes sit on the grid by height, never by strip. The glass sheet's alpha channel holds the reflection: 1 on panes, 0.1 on bars (`specularTexture`).

# Night

- **Walls, roofs, bronze corners: 0.** They measure L\* 11 to 17, C\* under 3, like the map's unlit walls.
- **Unlit glass: 0,** L\* 2 to 12.
- **A few rooms are lit.** A room is one tall pane of a strip, both halves, in the lit cell of the sheet; its short pane stays dark. In the photo of 2008 lit rooms look exactly so.
- **They come in short runs along one floor,** two or three neighbouring strips, far apart. Never one here and one there, never a column, never a pattern. About one room in twenty.

Floor n is the tall pane whose head lies at 85.8 + 3.43 n, in the upper row at 86.57 + 3.43 n; floor +1 falls into the white band, so none is lit there. Strips are counted from the west on south and north sides and from the core outward on the wings.

| Face | Lit: floor, strips |
|---|---|
| **East slab, south** (12 strips) | +2: 9, 10. -3: 2, 3, 4. -6: 7, 8. -9: 11, 12. -12: 3, 4. -15: 8, 9, 10 |
| **East end, south** (9 strips) | -2: 3, 4. -7: 5, 6, 7. -13: 2, 3. -17: 4, 5 |
| West slab, south (10 strips) | -4: 3, 4. -8: 6, 7, 8. -14: 2, 3 |
| Each side of both wings (7 strips) | +3: 3, 4. -5: 2, 3. -11: 5, 6. -16: 3, 4 |
| North side | East slab and west slab as in the south, two floors lower; east end as in the south, its strips one less |

- A run whose floor lies under the glass's foot is left out.
- **Light:** runs in turn warm at **0.45** and neutral at **0.40** of the look guide's colours; every third pane at 0.6 of that, for a half-drawn curtain. Beside it the terminal's ten windows burn at 0.25 and its bridge at 0.55.
- At 2,950 m a lit room is 1.4 by 1 pixels at 60 degrees: a point of light. **If the look at 60 degrees twinkles as the camera moves, lower the level first, never the number of runs.**
- **Red lamps** (M): closed lenses 0.5 m across, 0.25 m over the wall's top, at u 99.5, v **-8.2** and **11.7**, h 95.43; and at u 0.35, v **-19.9**, h 101.33, so that each sits in its wall. Emissive (1.0, 0.05, 0.02), steady. No source tells whether they flash.
- **The look at night is shown to the owner** before the model counts as done.

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All masses, rims, decks, end walls with their cuts, strips with reveals and triangles, frame lines of the points, boxes, room, spine, one mast, lamps |
| **Image** | Panes, bars with their duller reflection, wall joints, lit rooms |
| **Left out** | Signs, screen, lamp pattern, the rows of marks on the end walls, rails and thin masts, antennas, the live camera, flood lamps, the casino with all its roofs |

# Stills

Cameras in u, v, h of this brief. **Solved** ones go into `views.photo`: yaw anticlockwise from +u. The lidar gave the corners.

**Most of the pictures have lens distortion,** which `views.photo` does not know; k is given with each. Straighten the picture before laying a still over it: for the pixel at q from its middle, take the picture's pixel at q times (1 + k q² / f²). Check pixels are straightened.

| Still | Camera | Compare with; error near and far |
|---|---|---|
| **1. From the cab,** day, low sun, dusk, night | The tower's own camera, at bearing 331.3, 0.2 up, 60, 15 and 5 wide; and the same 2 m to the right of it, 15 wide | "What a controller notices" |
| **2. East side** | Solved: eye 906.7, -3.6, 104.5; yaw 168.66, pitch -9.13, roll 1.12; focal 1562; 1920 by 1080; k 0.084; crop 540, 260, 760, 480; sun: take it at 10:00 for the comparison with the film, which has the sun on this side | [Film](https://www.youtube.com/watch?v=KPo_3YFmkRw) at 596.0 s. South wall's corner 569, 283 and north wall's 739, 286: 0.4; end wall 632, 301 and 683, 302: 1.0, 0.6 m |
| **3. South side** | Solved: eye -76.3, -197.8, 3.5; yaw 67.09, pitch 15.27, roll -0.65; focal 3898; 3240 by 2592; k -0.114; low sun behind | [January 2010](https://commons.wikimedia.org/wiki/File:Grand_Sierra_Resort_exterior_1.jpg). South wall 1404, 124 and 1884, 229: 2 and 4; east end 2990, 900: 5, 0.35 m; west end 231, 468: 4 |
| **4. From the south-east, looking up** | Solved: eye 155.2, -127.8, -4.4; yaw 133.41, pitch 18.50, roll 0.19; focal 3355; 3221 by 2577; k -0.063; overcast | [Second photo of the same set](https://commons.wikimedia.org/wiki/File:Grand_Sierra_Resort_exterior_2.jpg). East wall 2540, 22 and 2794, 275: 1; south wall 639, 393: 10, 0.5 m; step 7 |
| 5. From the approach | Solved: eye 1015.9, -188.9, 76.8; yaw 170.32, pitch -2.84, roll -0.28; focal 5086; 1600 by 1200; k 0 | [Approach, an older photo without a date in the dossier](https://upload.wikimedia.org/wikipedia/commons/9/9b/Grand_Sierra_Resort_on_Approach_to_Reno%2C_Nevada_%281289571743%29.jpg). End walls and core 0 to 2; south wall's near corner 8, 1.6 m |
| **6. At night** | Solved: eye 210.1, -117.0, 4.3; yaw 147.92, pitch 13.13, roll 0.52; focal 3746; 3872 by 2592; k 0.014 | [March 2008](https://commons.wikimedia.org/wiki/File:EM_Grand_Sierra_Hotel_and_Casino_%282357197732%29.jpg): places of the red lamps, size and spread of lit rooms. Not its orange light. East wall 1; south wing 8; core 28, so it does not judge the core |
| 7. Close and from the air | Eye 60, -75, 6 at 20, -12, 40; 420, -120, 110 at 10, 0, 45; 120, 260, 120 at 10, 0, 45; -330, -130, 60 at -50, 0, 60; straight down, 250 m wide | Reveals, triangles, overhang, step, decks; the gap to the low building in the east |
| **8. Across the field** | In the terminal's frame of `main_terminal.py`: eye 500, 900, 8 aimed at -370, 1876, 60, 30 wide; the same again 0.5 m and 1 m aside; and as a silhouette from the cab | **Stripes must not crawl.** Four roof levels known by outline |

- The free cameras were tried in the app for this brief: none stands in a building or under the ground.
- In a stills plan `heightM` is 1327.00 + h. Begin each plan with a view that is thrown away.
- **For the owner, from the app:** still 1 by day, dusk and **night**, 2 and 3 beside the photo, 8.

# Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 60,000), `flicker` and `hidden_levels`. "Near" is within 0.10 m. Values are h.

1. Triangles at most 60,000; GLB at most 1.5 MB; at most 3 images and 6 materials; largest side 512 px. Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1: 0 each.
2. Extent: u -71.10 to 100.85, v -46.50 to 47.00, lowest point -7.2, highest 110.2, the mast.
3. **Rims:** rays down at (-10, 12.0), (30, -11.4), (80, -9.05), (-45, -11.4), (0.35, 30), (0.35, -30): 108.15, 101.20, 94.30, 90.20, 101.10, 101.10.
4. **Decks:** rays down at (-10, 0), (30, 0), (85, 8), (-45, 0), (-10, 25), (-10, -25): 107.10, 99.95, 93.10, 89.10, 100.05, 100.05, within 0.2.
5. **End walls:** rays down at their middles: 103.80, 103.80, 95.20, 92.90. Level rays along +v from the south at u 1.5 meet the south wall at h 95 and pass it at h 80; at u 0.2 they meet it at both.
6. **Core:** at h 104 a level ray along +u from u -60, v 0.3 meets the core at u -29.1; at h 93 it meets the smaller body at u -25.5. No underside deeper than 0.3 m is level or rises inward.
7. **Stripes:** level rays along +v from the south, h 50, meet `bronze_glass` 0.25 m behind the wall at the middle of each of the 31 strips of the table, and `white_wall` at the middle of each pier. On the wings' east sides the same along -u at h 50 and h 95.
8. **White band:** along the same lines at h 88.5 all is `white_wall` on wings and east slab; at the east end and at u 80 h 88.5 is `bronze_glass` in the strips.
9. **Counts:** strips of the main row 89 (south 31, north 30, wings 28), upper row 52, heads' bronze corners 8, lamps 3.
10. **Pane grid:** a floor is 3.43 m within 1 percent on every strip, and the edge between two floors lies at 85.8 + 3.43 n, in the upper row at 86.57 + 3.43 n, within 0.05 m on all faces. The storey of the band on the east end is left out. `bronze_glass` reads its reflection from the alpha channel of its colour picture: 0.10 within 0.02 on a level bar, 1.00 in every pane.
11. **Night:** lit rooms as in the table and no other; none has a lit one above or below it; no glow on walls, roofs and corners; nothing over 0.45 in any channel but the lamps.
12. No image holds a letter. `manifest.json` after all KRNO scripts install, in any order: the other entries, `removes`, `cameraPosition` and version 1.0.0 unchanged; `check_scenery.py --strict scenery/KRNO` passes.
13. **Points:** 170 with `dark_gap` on both slopes, met by level rays 0.05 m under the middle of each, and white between the two lines.

**Three are proved by breaking:** give the whole building one height of 101.2 (3, 4 and 6 fail); light every fifth room at random (11 fails); lay the overhang's underside level (6 fails).

If a gate disagrees with the tables above, the tables win: report it and correct the gate.

# Budget and stages

Aim for 15,000 triangles and 0.8 MB: about 90 strips with reveals and triangles take most of it.

| Run | Build | Judged on |
|---|---|---|
| 1 | Masses, end walls, core, roofs, strips, in plain paints; manifest entry; seen once in the app | Stills 1 to 5, 7, 8 by day; gates 1 to 9, 12; "In the app" 1 to 4 |
| 2 | Panes, wall joints, tint of the glass, lit rooms, lamps; installed | Stills 1 to 8, day and night; all gates; "In the app" whole |

Each run is meant for 100 calls at most. One that reaches 80 with work left reports and stops there.

**Order with the concourses:** [the concourses](krno-concourses.md) come first, since they stand in the controller's main view. The hotel may be built at the same time in its own tree: the two share no script, GLB or image, only `manifest.json` and `docs/modelling/krno.md`. The second to land takes main's manifest, runs its own `install` on it and adds its own chapter.

# In the app

1. **Ground first, and a gate** (D, metres over the ellipsoid; the same with flattening on and off). Trust a load only when the camera is near the hotel:

| Point u, v | Drawn ground | In h | | Point u, v | Drawn ground | In h |
|---|---|---|---|---|---|---|
| **0, 0, the origin** | **1325.80** | -1.20 | | -10, -47 | 1326.02 | -0.98 |
| 60, 0 | 1324.64 | -2.36 | | -10, 46 | 1325.49 | -1.51 |
| 100, 0; 104, 0 | 1323.01; 1322.61 | -3.99; -4.39 | | 30, -14; 80, -12 | 1325.24; 1325.15 | -1.76; -1.85 |
| -30, 0; -71, 0 | 1325.41; 1325.18 | -1.59; -1.82 | | 30, 14; 80, 15 | 1325.01; 1324.61 | -1.99; -2.39 |

   A miss over 0.15 m at the origin is reported before any height is changed.
2. **Contact darkening** follows that ground: G(u) runs in straight lines through (-71, -1.8), (0, -1.2), (60, -2.3), (85, -2.6) and (100, -4.0). Wall rows at G + 0, 0.15, 0.30 and 1.40.
3. **Order:** the cab at 60, 15 and 5 degrees at 13:00, sun under 10 degrees, dusk, night with darkening off, then on; then stills 7 and 8; straight down with the model off and on; then flattening off, one view from the cab.
4. **Movement:** from the cab at 60 and 15 degrees and in still 8, two stills 0.5 m and 1 m apart. The stripes are the finest regular pattern at this airport. If they crawl at 60 degrees, first bring the strips flush with the wall, then lighten the glass by 5 L\*; never leave out strips.

   **Neither helps:** a flush strip changes nothing at this distance, and glass 5 L\* lighter on its picture is 1 L\* lighter on the screen. At 60 degrees a strip still changes by 10 L\* at most, 4 on average, and all 22 strips stay countable; at 15 degrees a strip changes by 5 L\* at most and 2 on average.
5. No line or dash under the core's overhang, along the rims or the band.
6. Sun: the targets under "Materials", each within 4 L\*. White walls at most 8 L\* over the lightest OSM wall facing the same way; no level surface over 80.
7. **Its colour must not find the eye before its outline does.** From the cab it is a pale striped block against brown hills.
8. **Night:** walls L\* 11 to 17. No lit room brighter than a lit OSM window. The lit rooms read as a handful of short dashes, not as the grid of the map's towers downtown. The three red lamps show at 15 degrees.
9. Ground line all round, no gap at the east end, where the ground falls away. The low building in the east stands clear of the end wall.
10. The map's hotel does not show. The tower's own view from the cab passes again.

**Calibrations,** measured once and written into `docs/modelling/krno.md`: L\*, C\* and hue of wall and glass in sun and shade; the largest miss in stills 2 to 5, in pixels, at both ends; half of all lidar returns within 0.06 m of the roofs; triangles, size, build time.

# Chosen here

| Item | Build |
|---|---|
| Everything 1.20 m higher over its origin than over the real ground | So that the skyline is right; the drawn ground is too low there |
| **Red lamps: three,** as in 2008 | Not on the core, not on the other end walls |
| North side of slabs and west side of the north wing | Mirrored |
| Foot of the glass on the hidden sides | By the roofs beside them |
| **White wall down to the ground** where the casino stands in reality | Plain, no door |
| Smaller body under the core's overhang; its dark cell | As given |
| Reveals 0.25 m deep | As given |
| Underside of the overhang falls inward 0.06 a metre | Against dashes |
| Tint and strength of the glass's reflection | Corrected in the app, as under "Materials" |
| **Which rooms are lit,** about one in twenty, and their levels | The table |
| Rows of marks on the end walls, thin masts | Left out |
| Three thin joints on each end wall | Drawn |

# Questions for the owner

| Question | Recommended, and built | Otherwise |
|---|---|---|
| **How many rooms are lit at night?** | **About one in twenty,** in runs of two or three | One in ten; or none but the red lamps |
| The three red lamps are proved for 2008 only; today's state is not known | **Lit, steady** | Left out |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Lighting of the tower today | The owner's ruling |
| North side, west side of the north wing, west end wall | As their opposite sides |
| Upper windows of the core's west side | One dark cell |

Nothing here stops the build.
