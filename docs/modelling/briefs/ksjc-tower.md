# Brief: KSJC control tower and base building

Issue TC3D-625 (Model KSJC: control tower and base building). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the [KSJC dossier](../dossiers/ksjc.md). Read [the modelling guide](../README.md) and the lessons from [KOAK](../koak.md#control-tower) before the first script. Where a number here differs from an older copy of the dossier, this brief wins.

- **Basis letters** P, L, A, M, F, I are the dossier's. **D** is measured for this brief from the named photo or the lidar. **S** is an estimate settled here: nothing shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No logo, no lettering, no flag.
- **The present tower, though a new one is contracted** (owner's ruling). The model is replaced when the new tower opens.
- This item is the tower and its base building with the small buildings beside it. The terminals, hangars and garage are later items.

| | |
|---|---|
| Script | `scripts/scenery/ksjc/tower.py` |
| Output in `scenery/KSJC/` | `tower.glb`, `role: tower` |
| Origin, at ground level | Shaft's axis, 37.359670, -121.931657 |
| Real ground there | 14.66 m elevation |
| Blender +X is **u**, bearing | 94.0 |
| Blender +Y is **v**, bearing | 4.0 |
| Manifest `rotation`, and the axis for `views.at` | 94.0 |

Heights are metres above the tower's ground.

## Rulings

| Point | Ruling and reason |
|---|---|
| Eye height | **25.4 m above the ground, 40.1 m elevation, not 39.1 or 38.5.** Both of those lie under the glass. See "Eye height and manifest" |
| Foot of the glass | **24.9 m**, not 23.9. Seen in both tower photos (D) |
| Rim | **A coping band stands 0.2 m out from the fascia,** 29.45 to 29.9 m (D, lidar and both photos) |
| Soffit under the walkway | **Flat, 22.9 m at its edge and 22.8 at the shaft, corners included.** The dossier's 21.7 m at the corners was a misreading: the sunlit south-west corner runs up to 22.8 (D) |
| Strips in the shaft | **Flush with the wall.** The lidar has the south strip in the plane of its wall, and no photo shows a step (D) |
| Colour of the strips | **South: taupe. West, north and east: nearly black.** See "The strips" |
| Rail panes | **Left out; posts and top rail only.** The real panes are clear enough to show the sky, and an opaque one would stand before the controller from 14 degrees down |
| Red lamps | **Two, steady, on opposite corners of the rim.** Chosen. See "Night" |
| Small buildings | **Part of this model:** plant yard, shed, generator, bin enclosure. All six OSM ids are then hidden by one file |
| Lidar against this brief | **The lidar wins** where the two differ by more than its error. The number built is then written here |

## What a controller and a pilot notice

| Camera | What decides the look |
|---|---|
| **In the cab** | Clear glass and thin posts, then the walkway's rail 14 degrees down and its deck from 24. The deck hides the ground nearer than about 59 m. The base building shows only beyond 34 degrees down, through the undrawn shaft |
| **Same field,** from taxiway, hangars or Terminal B | A white square shaft with a dark stripe up each face, and a nearly black cab wider than the shaft |
| **On the approach, 1 km and more** | White post, dark head, a crown of whips. In the airliner photo of 8 August 2025 it is a white stroke with a dark cap, and nothing else |

## Five things that must be right

1. **A plain square shaft with sharp corners,** no taper.
2. **One dark stripe up the middle of each face,** 1.2 m wide.
3. **A cab with eight sides, four long and four short,** leaning out in one straight line from walkway to coping.
4. **The upper half of the cab is solid:** a dark fascia as high as the glass under it.
5. **A crown of thin whips** of uneven height.

# The tower

## Shaft, walkway and cab

**a** is the distance from the axis to the middle of a long side, **b** to the middle of a short one. Long sides face u and v, short sides the diagonals. A level's eight corners are at (a, c) and (c, a) with every sign, c = 1.414 b - a.

| Height | a | b | What | Basis |
|---|---|---|---|---|
| 29.9 m | 5.10 | 5.53 | Coping, top | L |
| 29.45 m | 5.22 | 5.65 | Coping, foot | D, lidar |
| 29.42 m | 4.99 | 5.42 | Fascia, top, under the coping | D, lidar |
| 28.6 m | 4.50 | 4.93 | Roof deck inside the rim | L |
| 27.4 m | 4.50 | 4.93 | Fascia foot, glass head | M |
| 24.9 m | 3.90 | 4.33 | Glass foot, on top of the cab's wall | D, both photos: 24.8 to 25.2 |
| 23.4 m | 3.54 | 3.97 | Cab's wall meets the walkway deck | L |
| 23.4 m | 5.40 | 5.82 | Walkway deck, outer edge | L |
| 22.9 m | 5.40 | 5.82 | Walkway, foot of its upright edge | M |
| 22.8 m | 4.04 | square | Soffit meets the shaft | M |
| Ground, and 3 m down as the skirt | 4.04 | square | Shaft | L, 4.06 in the new cut |

- **From the skirt to the roof deck it is one closed shape, with no floor or cap inside.** Hard edges between all sides.
- **The soffit joins eight points to four.** Fill it with flat faces only: each short side is one triangle to the shaft's corner.
- **Glass and wall share their eight points at the sill.** No ledge, lip or gap.
- **Coping:** its narrow underside slopes from 29.45 m outside to 29.42 at the fascia. Its inner face leans in from a 4.95 at 29.9 m to the deck at a 4.50, so that no level face comes close behind the outer wall.
- **Ceiling:** the dark underside of a closed slab. Its edge stands at 27.8 m, a 3.99, 0.60 m behind the fascia. It rises to 28.05 m at a 2.9 and to a point at 28.30; the slab's top is at 28.35.
- **Panes:** two on each long side, one on each short side (F). Twelve in all, each flat.
- **Bars:** closed boxes 0.15 m wide and 0.10 deep (S) on the eight corners, and 0.12 wide in the middle of each long side (D, 2024 photo). From the glass head each runs on to the ceiling's edge as a second box, moved toward the axis so that from the eye the two read as one bar. Down the wall each runs straight on to 23.37 m, 3 cm under the walkway deck, or its end hangs in the air for the controller, who sees no wall.
- **Corner strips on the fascia:** at each corner a paler strip, 0.06 m to either side, from 27.4 to 29.42 m, as flush cells. Both photos show it as a thin light line. No box there: from inside it would hang in the sky.

## Walkway rail

- Top rail at 24.4 m, 0.08 m square, along the deck's edge at a 5.40, b 5.82 (L).
- Posts 0.08 m square at the eight corners and in the middle of each long side: twelve (F).
- No panes, no lower rail. The pale box and the braces on the walkway are left out.

## Shaft faces

| Part | Build | Basis |
|---|---|---|
| Strip | 1.2 m wide, middle of each face, from the skirt to the soffit, flush, as its own cells | L, M |
| Windows, west, north and east strips | One a floor: 7.1 to 8.5, 10.3 to 11.6, 13.4 to 14.7, 16.5 to 17.8 and 19.4 to 20.6 m, full width of the strip | M west; F north; S east |
| Window, south strip | **One only,** 19.4 to 20.6 m | D, 2024 photo; below 9 m it is hidden |
| Level joints | 6.05, 9.1, 12.2, 15.3, 18.3 and 21.6 m, white panels only, in the colour image | M |

- The assessment photo sees the north face at a slant, with a bright window on every floor. The lidar has no returns from the middle of the north and east faces, as glass and dark panels give, but solid returns from the south strip. So east is built like north.
- No upright joints but the strip's own edges. No door is modelled: none is seen above the shed and the trees.

### The strips

- In sun the south strip's panels read `#A59184`, a clear taupe. The west strip, in shade, reads `#051024`, far darker than the same taupe would be beside a white wall in that shade. The assessment photo shows the same dark west strip.
- **One paint cannot give both in the app,** which has neither the photo's contrast nor the panel's sheen. So each side is painted as its photo shows it: the south faces the sun most of the day, the other three are the dark stripes the tower is known by.
- UNCONFIRMED: the west strip in full afternoon sun.

## Roof and whips

**Boxes on the roof** (L, plan to 0.25 m), all from the deck up, closed, corners plain: u -3.5 to -1.0, v -3.0 to 2.0, top 29.95; u -1.0 to 1.0, v 0 to 4.0, top 29.9; u 1.0 to 3.9, v -1.0 to 1.5, top 29.95; u 0 to 1.0, v -3.5 to 0, top 29.8. Where two touch, sink the lower one 3 cm into the other. They hardly rise over the rim: no detail.

**Whips:** square bars 0.06 m thick, foot at 29.5 m inside the coping's wedge. Where a foot would show, move it toward the axis by up to 0.1 m.

| u, v | Tip | Basis | u, v | Tip | Basis |
|---|---|---|---|---|---|
| -2.6, 4.9 | 33.4 | M | 1.6, -4.85 | 31.8 | M |
| -4.75, 2.7 | 33.4 | M | 2.6, -4.8 | 33.1 | M |
| -4.9, 1.5 | 31.9 | M | -3.7, 3.9 | 31.9 | D |
| -4.95, -0.1 | 32.6 | M | -1.5, 4.9 | 31.3 | D |
| -4.9, -1.4 | 31.2 | M | 2.6, 4.8 | 33.1 | D |
| -4.8, -2.6 | 33.2 | M | 3.6, -4.0 | 31.8 | D |
| -3.8, -3.8 | 31.1 | M | 4.85, 2.7 | 33.2 | S |
| -2.65, -4.7 | 33.1 | M | 4.85, -2.7 | 33.2 | S |
| -1.3, -4.85 | 31.8 | M | 4.9, 0 | 32.0 | S |

- Eighteen. The four marked D are each found in one photo only, so their place along the rim is good to about 0.5 m.
- The three on the east side are chosen: no photo shows that side, and the other sides carry a tall whip near each corner.
- The two small wind sensors are left out.

# The base building

## Its own axes

**s** runs to bearing 49.5 and **t** to bearing 319.5, zero at the shaft's axis (the dossier's u and v of the base table). In the model:

- X = 0.7133 s - 0.7009 t
- Y = 0.7009 s + 0.7133 t

## Main block and link

| Part | Plan, s and t | Height | Basis |
|---|---|---|---|
| Roof outline | s -30.4 to -8.7, t -10.4 to 11.5; the two corners at s -30.4 cut back by a notch 1.1 by 0.9 m | 4.4 m along the edges | L |
| Roof deck | Falls from the t edges to a valley at t 1.1 | 4.38 m to 4.13 | L |
| Dark band | All round, flush with the roof's edge | 2.5 to 4.4 m | D, assessment photo, 0.15 m |
| Walls under the band | 0.8 m behind it on all four sides | Ground to 2.5 m | I: roof 475 m², published floor 406 m² |
| Brick piers | Flush with the band, at all four corners: 1.5 m wide on the t sides, 3 m on the s sides, and as deep as the recess | Ground to 4.4 m | D on the west corner; S on the others |
| Link to the shaft | s -8.7 to -3, t 1.4 to 5.3, into the shaft | 4.3 m, plain brick | L; walls F |
| Rooftop unit | s -12.9 to -11.7, t -5.1 to -3.8 | 5.7 m | L |
| Two dishes | On short posts at s -9.4, t 8.4 and 7.8, 0.7 m across, facing south | Top 5.4 m | D, both within 1 m; facing S |

- The roof has no parapet. Its edge is a flat rim, and the deck begins 0.6 m behind it, 3 cm lower, and falls to the valley as four faces. No level face lies close behind the band.
- **The recess under the band** is closed above by a soffit in `dark_gap`, 2.5 m at the edge and 2.55 at the wall. The satellite picture shows the roof there, so the recess gets a floor: top 0.30 m at the wall falling to 0.25 at the edge, `dark_gap`, its front running down as the skirt.

## Windows

| Side | Build | Basis |
|---|---|---|
| North-west, t 11.5 | Six panes, s -29.0 to -21.9, 1.35 to 2.5 m; the entrance, s -21.9 to -19.9, from 0.3 to 2.5 m; two panes, s -19.9 to -17.8, 1.35 to 2.5 m; brick from there to s -8.7 | D |
| South-west, s -30.4 | Four panes, t 6.1 to -1.9, 1.35 to 2.5 m; brick on both sides | D to t 0, then S behind a tree |
| South-east and north-east | Plain brick, no windows | S: no photo shows them |

- The panes lie on the recessed wall as flush cells. Bars 0.08 m wide, in the image, in `dark_gap`'s colour.
- The entrance is two dark glass doors. No canopy, handles or lamps.

## Small buildings

| Part | Plan, s and t | Height |
|---|---|---|
| Plant yard | Wall s -25.5 to -14.7, t -17.3 to -10.4, 0.2 m thick, brick | 2.0 m |
| Unit in the yard | s -25.2 to -22.6, t -16.8 to -12.2 | 2.7 m |
| Shed, low ridge along t | s -6.0 to -2.2, t -8.1 to -5.2 | 2.4 m at the eaves, 2.9 ridge |
| Generator | s 0.4 to 4.6, t -15.2 to -11.0, edges bevelled 0.4 m | 3.1 m |
| Bin enclosure | Wall s -2.6 to 4.0, t 25.4 to 29.2, 0.2 m thick, brick, no gate | 1.7 m |

- All from the lidar, to 0.3 m. Plain closed boxes. The yard and the enclosure are open to the sky, with no floor: the satellite picture is the ground.
- Every outside wall runs down to -3 m. Undersides of shapes that overlap differ in depth by 3 cm.
- **Left out:** the shaft's trees, the fences, the blast fence along the south apron with its white posts, light poles, vehicles, the mast with the yagi aerial on the base roof, small boxes on the walkway, pipes and the other plant in the yard, signs.

# Eye height and manifest

## Why 25.4 m

- The FAA assessment gives a "cab eye level of 78 feet 4 inches", 23.88 m. The dossier took that as the controller's eye.
- **It cannot be the eye.** The glass begins at 24.8 to 25.2 m (D, both photos). The lidar has solid returns from the cab's wall up to 24.8 m. An eye at 23.88 or 24.4 m would look at the inside of that wall.
- **It fits as the floor:** 0.5 m above the walkway deck, with the head of the glass 3.5 m above it. With the FAA's 5 ft from floor to eye that gives **23.88 + 1.52 = 25.4 m**, half a metre over the foot of the glass (I).
- The higher ground of the obstacle file, 15.24 m, which gave the old 39.1, is not used: the lidar measured the ground itself.
- The assessment's photo from the tower does not help. It fits best from a place 19.5 m up, at the west strip's top window, not from the cab.

## The app's numbers

The app adds `cameraPosition.height` to its own field elevation, 62 ft (18.90 m). The ground it draws at the shaft was measured in the app for this brief, above sea level:

| Terrain flattening | Ground at the tower | Eye in the model at height 21.5 |
|---|---|---|
| On (default) | 14.64 m | **25.76 m** |
| Off | 15.19 m | 25.21 m |

- **21.5 keeps both eyes in the glass,** 24.9 to 27.4 m, with 0.3 m under the lower one. The true eye alone would ask for 21.2, which leaves the lower eye level with the sill. By default the controller stands 0.36 m above the real eye.
- Round the tower and the base building the drawn ground runs from 14.56 to 14.70 m with flattening on and 14.67 to 15.19 with it off. The 3 m skirt covers both.
- These were taken with the main branch's build after its tiles were loaded afresh. Measure them again on this branch when the model is installed.

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 37.359670, "lon": -121.931657, "height": 0, "rotation": 94.0 },
  "replaces": ["way/614129592", "way/614129590", "way/758476470", "way/758476471", "way/758476473", "way/758476474"]
}
```

- `cameraPosition`: `{ "lat": 37.359670, "lon": -121.931657, "height": 21.5, "heading": 336.6 }`. The heading is the bundled one, along the runways to the north-west.
- Use `install` in `scripts/scenery/common/manifest.py`. It writes a new `scenery/KSJC/manifest.json`. No `removes`, no `flashingLight`.
- None of the six ids covers anything but these buildings.

## View from inside the cab

Degrees from the horizon at the middle of a long side:

| Seen | Flattening on, eye 25.76 | Flattening off, eye 25.21 |
|---|---|---|
| Ceiling edge | 27 up | 33 up |
| Glass head | 20 up | 26 up |
| Glass foot | 12 down | 4 down |
| Top rail | 14 down | 8 down |
| Deck's outer edge | 24 down | 18 down |

**Must not be seen between 25 degrees down and 15 up:** any part of the cab's wall or fascia, a line at the sill, the inside of the shaft or soffit, roof boxes or whips through the ceiling. Bars, rail, posts and deck are right.

# Materials

Twelve, all opaque, single-sided, metallic 0. The twelfth is `shaft_glass`: with the cab glass's reflection of 2 the shaft windows stood 8 L* over the dark strip at 300 m and broke the stripe up.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shaft_panel` | Shaft, but for the strips | `#E4E5E3` | 0.75 | 1 |
| `strip_panel` | Strips between the windows | South `#A6958B`; west, north, east `#4C4642`: two strips of the sheet | 0.60 | 1 |
| `cab_panel` | Fascia, cab's wall, walkway edge and soffit | `#605E5C`; coping and corner strips `#8F9295` by a lighter strip | 0.70 | 1 |
| `cab_glass` | Cab panes only | `#14191C` at the foot to `#2A3338` at the head | 0.10 | 2 |
| `shaft_glass` | Shaft windows, west, north and east | `#14191C`; bars `#3A3C3E` in the image | 0.10 | 1 |
| `base_glass` | South shaft window, base panes, entrance | `#2B3138`, the shaft window `#14191C`; bars `#3A3C3E` in the image | 0.15 | 5.5 |
| `base_band` | The band round the base building | `#656464` | 0.70 | 1 |
| `base_brick` | Piers, recessed walls, link, yard and bin walls | `#6E5F5D` | 0.90 | 1 |
| `matt_top` | Cab roof deck, walkway deck | `#C9C8C3`; the base roofs `#CFC9BB` by vertex colour | 0.90 | 1 |
| `pale_box` | Roof boxes and units, dishes, shed, generator, yard unit | `#C3C5C6` | 0.85 | 1 |
| `dark_gap` | Bars, ceiling, rail, posts, whips, recess soffit and floor | `#3A3C3E`; whips `#7F858A` by a lighter strip | 0.90 | 1 |
| `obstruction_light` | The lamps, nothing else | `#C4756F` | 0.50 | 1 |

**Why these differ from the photos' own colours.** The app darkens dark paint strongly (look guide, "The app's tone curve"), so each dark colour is worked back from its tone beside the white wall in the same photo and the same light (D):

| Part | Photo | Beside the white wall | In the app, sun, worked out | Pass |
|---|---|---|---|---|
| Shaft | `#EEF0F5` in sun | 1 | `#ACACAB`, L* 70 | L* 62 to 78, C* under 5 |
| Fascia | `#434547` in sun | 0.07, neutral | `#302E2B`, L* 19 | L* 14 to 27, C* under 5 |
| Coping | `#838997` in sun | 0.27 | `#616467`, L* 42 | At least 12 over the fascia |
| South strip | `#A59184` in sun | 0.33 | `#76675D`, L* 45, C* 9 | L* 38 to 52, C* 14 at most |
| Dark strips | `#051024` in shade | under 0.05 | `#231A12`, L* 10 | L* 4 to 18 |
| Band | `#151C24` against the light | 0.09, neutral | `#353434`, L* 22 | L* 16 to 30, C* under 4 |
| Brick | `#16181F` against the light | 0.07 to 0.10, reddish | `#412F2C`, L* 21, C* 9 | Redder than the band beside it, C* 14 at most |
| Cab glass | | | the sky decides | L* 5 to 25 |
| Level tops | | | L* 61 | Never over 80 |

- **Judge colour in the app only,** and change only the base that misses.
- The brick is worked out as `#686062` and built a little redder: the photo shows dark red-brown piers, and the aerial of 2024 shows red-brown edges on the yard and bin walls. Its true colour in good light is UNCONFIRMED.
- The aerial has a yellow cast: the base roof reads `#E1D6B3` there, whites `#F3EDCB`. Hence a light beige, not yellow.
- The dossier's strip `#8C7A6E` and fascia `#454341` were photo colours used as paint, and come out too dark.

## Images

- **Four:** a white panel tile, base and normal, 512 px, that wraps both ways; one trim sheet, base and glow, 1024 px.
- **Shaft tile:** one half of a face between strip and corner, 3.44 m wide, by one floor of 3.08 m. One level joint at its foot, 0.92 of the wall and 0.03 m wide, no upright joint. Rows are cut at the real joint heights, since the top one is 3.3 m.
- No lens dirt, streaks or stains on the white but the guide's faint ones under the walkway, 3 L* at most.
- Shaft panels differ by up to 1.5 L* in vertex colour. Contact darkening as in the guide's section 8. Glass and lamps take none. Tangents wherever there is a normal map.

# Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image. **No night photo was found: all of this is chosen, not measured.**

| Part | Light |
|---|---|
| Cab glass | (0.044, 0.041, 0.038), `#3B3937`, at the foot to (0.030, 0.028, 0.026), `#302F2D`, at the head; bars 0 |
| Entrance doors of the base building | 0.40 neutral, (0.40, 0.336, 0.256), `#AA9D8A`, bars 0 |
| Everything else, shaft windows and base panes included | 0 |

- The tower works 18 hours a day (P, assessment). That supports a dim cab and one lit entrance through the evening, and no more.
- **Red lamps.** The obstacle file says only that the tower is lit red. No lamp can be told from the whips by day in either photo.
- **Build two,** each one ball 0.5 m across, centre 31.0 m, on a post 0.08 m thick, at u, v 3.85, 3.85 and -3.3, -4.25: the north-east side and the south-west one. From every bearing at least one is clear of the roof. Steady, emissive (1.0, 0.05, 0.02).

# Building and judging

## Budget

| Part | Triangles, about |
|---|---|
| Shaft, walkway, cab, rail | 3,000 |
| Whips, lamps, roof boxes | 1,500 |
| Base building and small buildings | 2,500 |

**Aim for 7,000; the limit is 60,000. The GLB stays under 5 MB, aim 1.**

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Block-out | Every level, square shaft, strips as cells, whips as bars, base masses. One grey | Views 1, 2, 5, 9 |
| 2. Detail | Bars, ceiling, rail, windows, recess, piers, notches, small buildings | Views 1, 2, 3, 4, 6, 7 |
| 3. Materials and night | Images, colours, glow, lamps | All views |
| 4. In the app | Install, measure the grounds and the eye | "In the app" |

## Stills

Photos are local copies in `.tmp/dossier/` of the worktree that built the brief: `photo2024/orig.jpg`, `ea/pages/i15-000.png`, `esri/tower60.png`. That folder is swept after a week, so a missing file is fetched again from its link in the dossier. **Solved** cameras go into `views.photo` as given: eye in the model's metres, yaw anticlockwise from +X.

| View | Camera | Compare with |
|---|---|---|
| 1. Main photo | Solved: eye -133.1, -94.9, 1.74; yaw 59.3, pitch -3.3, roll 0.2; focal 2780 px on 2852 by 1622; crop 2480, 30, 2852, 720 | 28 February 2024. **The main view:** outline, fascia, coping, rail, whips, strips. The lowest 6 to 8 m are hidden there |
| 2. Second photo | Solved: eye -85.2, 16.0, 1.84; yaw -14.3, pitch 7.7, roll 1.5; focal 1738 px on 1184 by 942 | The FAA assessment, Figure 1-2. Outline, west windows, band, panes and piers. Ignore its blue |
| 3. From the airfield | Bearing 49, 150 m, 5 m high, aimed at 15 m, 30 degrees wide | No photo: north and east faces, as this brief |
| 4. Cab, close | Bearing 230, 45 m, 24 m high, aimed at 27 m, 25 degrees wide | 2024 photo, enlarged: glass half, fascia half, coping |
| 5. Plan | Straight down, 60 m wide | Aerial of 28 November 2024. The cab's rim lies about 0.5 m north of its real place there |
| 6. From the cab | Eye 0, 0, 25.76: full turn in six stills of 60 degrees, day and night; again at 25.21 by day; one at 50 degrees down | "View from inside the cab" |
| 7. Base building, front | Bearing 300, 45 m, 12 m high, aimed at s -18, t 0, 2 m, 50 degrees wide | Recess, panes, entrance, piers |
| 8. Night | Bearing 230, 1 km, 40 m high, 10 degrees wide; and view 7 at night | Lamps, dark cab, one lit entrance |
| 9. Across the field | 3 km on bearings 319 and 49, 10 m high, as a silhouette | White post, wider head, whips |

**To judge:** in 1 the outline within 2 px of the photo's, and glass and fascia about equally high; in 2 the windows on their floors and the whips in the photo's order; in 4 a coping that reads as a pale line; in 6 nothing but bars, rail, posts and deck; in 9 the wider dark head.

## Measured checks

On the GLB read back from disk, beside `measure.standard` and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; F, D and S parts within 0.25 m.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | At most 60,000; 5 MB; 4; 1024 px; 12 |
| Double-sided, not opaque, open edges, inward shapes | 0 of each |
| Bounding box X; Y; height | Near -29.1 to 13.7; -30.2 to 23.6; -3.0 to 33.4 |
| Shaft at 3, 12 and 21 m, both ways | 8.08 m; the same at all three |
| Coping foot, long and short sides, across | 10.44 and 11.30 m |
| Rim; roof deck; walkway deck; top rail | 29.9; 28.6; 23.4; 24.4 m |
| Glass, middle of a long side, at 24.9 and 27.4 m | a 3.90 and 4.50 |
| Glass, middle of a short side, at the same heights | b 4.33 and 4.93 |
| Cab panes; bars; rail posts | 12; 12; 12 |
| Bars: foot under the walkway deck; how far out from glass and wall | 2 to 5 cm; at most 5 cm |
| Whips: count; lowest and highest tip | 18; 31.1 and 33.4 m |
| Shaft at a corner, ray up along the wall 0.05 m outside it | Meets the soffit at 22.8 m |
| Windows in the strips: west, north, east, south | 5, 5, 5, 1; flush within 0.01 m |
| Rays every 2 degrees round from 25.76 and 25.21 m, 3 below to 14 above the horizon | Only bars, or nothing within 10 m |
| The same, 4 to 25 below | Only bars, rail, posts or deck, or nothing within 10 m |
| Faces turned to either eye within 5.3 m of the axis, 23.5 to 27.7 m, bars, rail and posts apart | 0 |
| Base roof: edge; valley | 4.4; 4.13 m |
| Band: foot; recess behind it | 2.5; 0.8 m |
| Base panes, north-west and south-west; entrance | 8 and 4; one |
| `obstruction_light` balls | 2, 0.5 m across, centres at 31.0 m |
| Glow image over bars; materials that give light by factor | 0; `obstruction_light` alone |

## In the app

Order: view 6 on bearings 49, 139, 229 and 319; the tower at 40 m, 300 m, 1 km and 3 km; view 7; straight down with the model off and on. Each at noon, with the sun under 10 degrees and at night, OSM buildings in frame.

| Check | Pass |
|---|---|
| Ground at the origin, flattening on and off | Within 0.10 m of 14.64 and 15.19 m. A larger miss is reported and the height is worked out again: both eyes stay 0.3 m or more over the glass foot and under its head |
| Eye above the model's ground | 25.76 and 25.21 m |
| View 6 | As "View from inside the cab"; no line at the sill |
| Colours | "Materials", the pass column |
| Shaft beside the lightest sunlit OSM wall facing the same way | At most 8 L* lighter |
| Fascia and band at 300 m and 1 km | No lines or dashes |
| Night: shaft; cab; lamps at 1 km from four sides | L* 6 to 17, C* under 3; L* 5 to 13, C* under 8; at least one seen, red |
| Replaced OSM buildings | None shows; no bare patch |
| Ground line, all round, flattening on and off | No gap, nothing floating |

The owner judges stills 1, 6 and 8 from the app, and the tower at 300 m by day.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Eye height: no source gives it plainly | 25.4 m real, 21.5 in the manifest |
| East face of shaft and cab, and the whips there | As north; three whips |
| Red lamps: number, place, flash | Two, steady |
| Everything lit at night | Cab glow, entrance |
| Colour of the dark strips in sun; of the base building in good light | As above |
| South-east and north-east walls of the base building; three of its four piers | Plain brick; like the west corner |
| Depth of the recess under the band | 0.8 m |
| Rail panes | Left out |

Nothing here stops the build. A later photo changes a colour, a lamp or a whip, not the outline.
