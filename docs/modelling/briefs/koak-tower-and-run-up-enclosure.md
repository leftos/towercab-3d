# Brief: KOAK control tower and ground run-up enclosure

Issue TC3D-576 (Model KOAK: control tower and ground run-up enclosure). What these two models need beyond the [look guide](../../scenery-art-direction.md) and the [KOAK dossier](../dossiers/koak.md). Read [the modelling guide](../README.md) and the lessons from [KDEN](../kden.md#control-tower) and [KLAX](../klax.md#control-tower) before the first script. Where a number here differs from the dossier, this brief says why, and this brief wins.

- **Basis letters** P, L, A, M, F, I are the dossier's. **D** is measured for this brief from the named image or the 2019 lidar. **S** is an estimate settled here: build it as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No logo, no lettering, no flag.
- Both models are complete and installed. The changes made after the first look in the app are under ["Stage 7"](#stage-7-corrections-after-the-first-look), with the results of the second look.

| | Tower | Enclosure |
|---|---|---|
| Script | `scripts/scenery/koak/tower.py` | `scripts/scenery/koak/run_up_enclosure.py` |
| Output in `src-tauri/mods/tc3d-scenery/KOAK/` | `tower.glb`, `role: tower` | `run-up-enclosure.glb`, no role |
| Origin, at ground level | Shaft's axis, 37.719474, -122.221899 | Middle of the pen, 37.711656, -122.222198 |
| Real ground there | 2.85 m elevation | 2.12 m elevation |
| Blender +X is **u**, bearing | 39.9, along the base building | 310.1, out through the open end |
| Blender +Y is **v**, bearing | 309.9, away from the car park | 220.1, toward the marsh |
| Manifest `rotation`, and the axis for `views.at` | 39.9 | 310.1 |

Heights are metres above that model's own ground.

## Rulings

| Point | Ruling and reason |
|---|---|
| One file or two | **Two.** They stand 868 m apart on ground of different height, turned differently. A user's own tower mod replaces the `role: tower` model, and in one file it would take the enclosure away too |
| Tower's paint | **One neutral grey, `#B0AFAA`, for shaft, flare, collar, cab fascia and base walls.** See "Why one grey" |
| Front of the base building | **Built as the rendering shows it.** The lidar and a construction photo confirm its shape; only its red is unproved. See "Front wall" |
| Solar shelters | **Part of the tower's model.** They stand 2 to 24 m from the front wall, share its axis, are used nowhere else, and all five OSM ids are then hidden by one file |
| Enclosure's outer struts | **Every leg, upright, level rail and cross brace, at its real place. No inner zigzag bars.** See "Outer frame" |
| Red lamps | **Four single lamps on the cab rim, steady, none on the shaft.** Steady and rim only are ruled; their number and place stay UNCONFIRMED. See "Night" |
| Entrance frame | **The rendering's dark red**, `entry_red`. Ruled |
| Lidar against this brief | **The lidar wins** where the two differ by more than its error. The number built is then written here |
| Eye height | `cameraPosition.height` **69.0**, not the dossier's 68.3: see "Eye height and manifest" |
| Shaft's level joints | At 10.0, 18.55, 27.1, 35.65, 44.2 and 52.75 m. The dossier's "fittings" at 18.5 and 35.6 m are returns all round the shaft, with a few more at 27.1: a joint every 8.55 m, as the rendering draws them (D) |

### Why one grey

The 2021 photo's cast is taken out by comparing with the white cargo building beside the tower, which is in the same shade and the same haze. Each channel of a part is divided by the same channel of that wall, in linear light (D):

| Part in shade | Red, green, blue over the white wall |
|---|---|
| Shaft | 0.48, 0.47, 0.48 |
| Collar | 0.51, 0.49, 0.50 |
| Cab fascia | 0.51, 0.46, 0.46 |
| Flare, facing down | 0.44, 0.40, 0.39 |

- Equal channels mean **neutral**, and equal parts mean **one paint**: the dossier's darker fascia is the lean of that wall, not another colour. Light does this in the app too, so paint nothing darker.
- About half as light as a white wall (taken as 0.75 in linear light) gives a grey near `#A2A2A2`; the guide's row for raw concrete is `#B5B1A8`. `#B0AFAA` lies between and has C* 2.7. The dossier's `#BDBDB8` is lighter than the photo supports.

## What the three first cameras see

| Camera | What decides the look |
|---|---|
| **In the cab** | Out: clear glass and thin posts, then the collar's parapet from 27 degrees down (13 with terrain flattening off). The base building and its yard show only beyond about 48 degrees down, through the undrawn shaft: its roof with rows of panels, the shelters, the curved wall. The enclosure lies due south, 3.6 to 4.5 degrees down: a pale cap line over a grey lattice |
| **Aircraft on the taxiway off the open end** | The enclosure's inside: two walls with level slots, sloping down toward the camera, the pale round cap, and the curved deflector with its taller middle |
| **On the approach, 1 km out** | The tower's outline: straight shaft, one sudden flare, wide collar, small cab that leans out, a comb of whips. The enclosure is a low grey U with a bright rim |

# The tower

## Five things that must be right

1. **Twelve flat sides,** turned 5.7 degrees from the base building, the same on shaft, flare, collar and cab.
2. **The shaft does not taper,** and the flare is one straight slope, not a curve.
3. **A small cab on a wide collar:** pale fascia over dark glass, two bands and not one.
4. **Fourteen thin whips** standing on the rim.
5. **A front wall wider than the building behind it,** with a dip in its top over the entrance.

## Shaft, flare, collar and cab

Every level is a regular twelve-sided shape. **a** is the distance from the axis to the middle of a side. The sides face 5.7, 35.7, 65.7 degrees and so on anticlockwise from +X (bearings 34.2, 4.2, 334.2 and so on).

| Height | a | What | Basis |
|---|---|---|---|
| 72.4 m | 5.68 | Rim, top of the fascia | L |
| 71.3 m | 5.2 | Roof deck inside the rim | L |
| 70.05 m | 5.3 | Glass head, foot of the fascia | L, M |
| 67.55 m | 4.4 | Glass sill, and top of the sloped roof | L, M |
| 66.6 m | 6.2 | Sloped roof, lower edge | L |
| 65.3 m | 6.3 to 7.77 | Walkway; an upright face joins it to the sloped roof's edge | L |
| 65.85 m | 7.77 to 8.02 | Parapet, top; 0.25 thick (S) | L |
| 59.8 m | 8.02 | Collar wall, foot | L |
| 55.3 m | 4.905 | Flare, foot | M, within 0.4 |
| Ground, and 3 m down as the skirt | 4.905 | Shaft | L |

- **From the skirt to the sill it is one closed shape with the cab and the roof deck, with no floor or cap inside.** Hard edges between the twelve sides at every level.
- **Sill:** glass and sloped roof share their twelve points. No ledge, lip or gap.
- **Panes:** twelve, one flat pane a side (UNCONFIRMED). 2.36 m wide at the sill and 2.84 at the head.
- **Mullions:** closed boxes 0.15 m wide and 0.10 m deep (S) on the twelve corners. From the glass head each runs on to the ceiling's edge as a second box, 0.14 m wide, moved toward the axis so that from the eye the two read as one bar.
- **Rim:** the inner face leans in from a 5.38 at 72.4 m to meet the deck at a 5.2, so that no level face comes close behind the outer wall.
- **Ceiling:** the dark underside of a closed slab. Its edge stands at 70.5 m, a 4.77, 0.60 m back from the fascia. From there it rises to 70.85 m at a 3.80 and on to a point at 71.15 m; the slab's top is at 71.20. Nearer or level, it shows through the fascia in the app as a row of dashes (met at KLAX).
- **Collar windows:** on each of the twelve sides one pair in the middle, 61.7 to 62.8 m: two panes 0.72 m wide with 0.16 m between them, sunk 0.10 m (F; the sides no photo shows are S).
- **Whips:** 14 square bars 0.06 m thick, foot in the rim 5.5 m from the axis. Bearing and tip height: 20, 75.6; 48, 75.2; 80, 75.3; 95, 75.3; 110, 75.3; 140, 76.0; 169, 75.6; 200, 75.4; 230, 75.7; 260, 75.3; 275, 75.2; 290, 75.5; 320, 75.5; 351, 75.7 (L). A bearing b stands at 39.9 - b degrees anticlockwise from +X.
- **Roof box:** 1.5 by 1.0 m, 0.3 m high, 2 m from the axis on bearing 130 (L, place S).
- **Level joints** on the shaft as ruled above. No upright joints.
- **No doors or windows on the shaft.** The openings in a construction photo lie at its foot, inside the base building.

## Base building

| Part | Plan, u and v | Height |
|---|---|---|
| Main block | u -24.1 to 21.35, v -18.0 to -3.5. The north-east face is 21.35, not 21.9 (D, lidar) | Roof 10.12 m (D, lidar) at its edges, 9.98 along the middle; parapet 11.3 m, 0.3 m thick, on the ends and the back only |
| Front wall | u -34.0 to 31.35, outer face v -18.2, 0.3 m thick (S) | 11.95 m; **11.5 m from u -5.45 to 2.7** (D, lidar) |
| Entrance canopy | u -13.0 to 2.7, v -20.4 to -18.2, and u 2.7 to 7.2, v -20.4 to -19.3 | Top 5.2 m, 0.4 m thick (S) |
| Canopy's end wall | u 6.9 to 7.2, v -20.4 to -19.3 | Ground to the canopy (D, lidar) |
| North-west annex, low part | u -16 to -9, v -3.5 to 1.8 | 5.1 m |
| North-west annex, middle | u -15 to -8, v -3.5 to -1.7 | 8.55 m |
| Stair tower | u -19.7 to -16, v -3.5 to 1.7 | Roof 8.7 m, walls 11.3 m, 0.3 m thick |
| Plant yard | Wall u 13.1 to 21.2, v -3.5 to 3.3, 0.15 m thick; inside it two boxes, u 14.6 to 16.9 and 18.8 to 21.0, v -1.5 to 2.2 | Wall 2.5 m, boxes 2.2 m (D, lidar) |

- **The front wall stands free** beyond the block at both ends, so its back is seen from the cab: same concrete, plain.
- The shaft passes into the back of the block. Everything runs down to -3 m, and undersides of blocks that overlap differ in depth by 3 cm.
- **Solar panels on the roof:** six rows **1.5 m deep, one every 1.90 m, the first from v -16.3**, so the last ends at -5.3 (L: 98.7 % of the 8,790 returns lie on rows so placed; the first numbers here were 1.6, 2.0 and -16.6). Each is a closed slab from 9.90 m, below the deck, up, its top rising from 10.50 m at the front to 10.65 at the back.
  - Along u the three rows nearest the front wall run -22.7 to -15.4, -13.8 to -5.75, -2.95 to 1.75, 2.35 to 7.1 and 8.8 to 20.1; in the second of them three ends lie at -14.15, 7.4 and 8.65 (L).
  - The three rows nearest the shaft run on through the gaps at -15 and 8: -22.7 to -5.6, -2.95 to 1.75 and 2.4 to 20.1, and the last one begins its second piece at -1.3 (L).
  - The last row now clears the shaft by itself, so `SOLAR_BACK_AT_SHAFT` in the script goes.

### Front wall

The dossier had this face from the architect's rendering alone. Two sources now check it:

- **The lidar.** Four points of the wall (both ends and both sides of the dip) fix the rendering's scale. Three numbers are fitted to the four, and all agree within 0.02 m.
- **A construction photo** on the [Schuff page](https://www.schuff.com/project/oakland-air-traffic-control-tower/) (`schuff3/o.img`) shows the same dip, the same recesses and the same two windows, in the same order and spacing.

| Part | Build (D, rendering, about 0.2 m) |
|---|---|
| Upright joints | u -30.3, -26.05, -21.85, -17.6, -13.35, -9.1, 6.4, 10.65, 14.9, 19.2, 23.45, 27.75: panels 4.26 m wide |
| Level joint | 7.7 m, right along |
| Recesses | 1.2 m wide, centred on every upright joint but -9.1, from the ground to 7.7 m, sunk 0.20 m (S), plain concrete at the back |
| Windows | In the recesses at u -21.85 and -17.6 only: 5.85 to 7.7 m, two panes wide and three high, `base_glass` |
| Red square | u -9.7 to -8.5, 5.85 to 7.7 m, sunk 0.20 m |
| Entrance frame | `entry_red`, u -5.45 to 2.7, from the ground to 11.2 m, flush with the wall; concrete above it |
| Entrance glass | u -4.2 to 1.4, 0.3 to 4.3 m and 5.3 to 9.7 m, sunk 0.30 m (S). Five panes wide, rows 0.6 m high, pale bars in the texture |
| Red under the canopy | u -13.95 to -5.45, ground to 5.2 m; and the recess at -13.35, whole |

The red stays in those four places. It faces the road, away from the airfield and the cab.

## Shelters and curved wall

| OSM id | Slab, u and v | Front and back edge |
|---|---|---|
| way/468786428 | -46.6 to -8.6, -28.4 to -20.6 | 3.3 and 4.0 m |
| way/468786426 | 5.4 to 38.1, -28.7 to -20.9 | 3.2 and 4.0 m |
| way/468786430 | -46.8 to 35.1, -42.2 to -36.0 | 2.75 and 3.2 m |

- Each is one closed slab 0.25 m thick (S) whose back edge, toward the building, is the higher one. The top is `solar_panel` with a pale grid in the texture, 1.0 by 2.0 m (S); edges and underside `pale_trim`.
- **Posts:** 0.35 m square (S), along the slab's middle line, the first 2 m from each end and the rest evenly spaced at 8 to 9 m.
- **Curved wall:** 0.3 m thick (S), top 2.1 m, **its skirt 5 m deep** since the marsh outside lies 3.5 m lower. One smooth curve from corner to corner through u, v: -69.5, -23.5; -62, -17.21; -55, -11.42; -50, -7.31; -45, -3.23; -40, 0.85; -35, 4.58; -30, 7.58; -25, 9.91; -20, 11.78; -10, 14.29; 0, 15.23; 10, 14.70; 20, 12.66; 30, 9.05; 40, 3.46; 50, -4.35; 55, -8.61; 62, -14.49; 66, -17.89; 73.1, -23.85 (L). The straight walls that run back from both corners are not built.

## View from inside the cab

The shells are closed, their normals point outward and every material is single-sided, so from inside only what faces the eye is drawn. Degrees from the horizon, at the middle of a side:

| Seen | Flattening on, eye 69.73 | Flattening off, eye 67.61 |
|---|---|---|
| Ceiling edge | 9 up | 31 up |
| Glass head | 3 up | 25 up |
| Glass sill | 26 down | 1 down |
| Parapet's inner top edge | 27 down | 13 down |

**Must not be seen between 25 degrees down and 15 up:** any part of the cab's walls or fascia, a line at the sill, the inside of the shaft, flare or collar, the sloped roof, whips through the ceiling. **One exception to the look guide:** the ceiling may be seen from 9 degrees up, since the two eyes stand 2.12 m apart in a band of glass 2.5 m high. The parapet's inner face and the walkway are the outside deck and are right. No cab floor, desks or blinds are modelled.

## Eye height and manifest

The app adds `cameraPosition.height` to its own field elevation, 9 ft (2.74 m). The model stands on the ground the app draws, which at the tower is **2.01 m** with terrain flattening on and **4.13 m** with it off (both measured in the app), not the real 2.85. At the enclosure flattening puts it at 2.19 m (worked out).

| Terrain flattening | Ground at the tower | Eye in the model at height 69.0 |
|---|---|---|
| On (default) | 2.01 m, measured | **69.73 m** |
| Off | 4.13 m, measured | 67.61 m |

- **69.0 is the lowest round number that keeps both eyes in the glass,** 67.55 to 70.05 m. The first number, 67.9, put the eye at 66.51 m with flattening off, 1.0 m under the sill.
- The real eye is 68.2 m, good to 0.3, so by default the controller stands 1.5 m too high. That is the price of one number for two grounds. From there he sees more of the ground near the tower, not less.
- **Not higher either:** from 69.87 m up the sloped roof under the glass turns its face to the eye and would be drawn across the view.
- The look guide's row 18, a metre above and below the eye, cannot be met here. It is judged at these two eyes.

The tower's entry and the enclosure's:

```json
[
  {
    "id": "tower",
    "role": "tower",
    "modelFile": "tower.glb",
    "scale": 1,
    "position": { "lat": 37.719474, "lon": -122.221899, "height": 0, "rotation": 39.9 },
    "replaces": ["way/614131973", "way/468786425", "way/468786426", "way/468786428", "way/468786430"]
  },
  {
    "id": "run-up-enclosure",
    "modelFile": "run-up-enclosure.glb",
    "scale": 1,
    "position": { "lat": 37.711656, "lon": -122.222198, "height": 0, "rotation": 310.1 }
  }
]
```

- `cameraPosition`, written by the tower's script alone: `{ "lat": 37.719474, "lon": -122.221899, "height": 69.0, "heading": 160.7 }`. The heading is the bundled one; the bundled place is 5.6 m off the axis, outside the glass, and its height is the whips' tips.
- **The enclosure hides nothing:** OSM maps no building there. way/1086397785, the pen's floor, stays.
- Use `install` in `scripts/scenery/common/manifest.py`. No `removes` and no `flashingLight`.

## Tower materials

Ten, all opaque, single-sided, metallic 0. Names are those of the KDEN and KLAX towers where the use is the same.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shaft_panel` | Shaft, all base walls, canopy, curved wall | `#B0AFAA` | 0.85 | 1 |
| `body_panel` | Flare, collar, sloped roof, cab fascia | `#B0AFAA` | 0.75 | 1 |
| `matt_top` | Cab roof deck, rim and parapet tops, walkway, base and annex roofs, canopy top | `#C9C8C3` | 0.90 | 1 |
| `cab_glass` | Cab panes only | `#14191C` at the sill to `#2A3338` at the head | 0.10 | 2 |
| `base_glass` | Collar windows, front windows, entrance | `#1E3034`; bars `#B9B9B4` in the texture | 0.15 | 5.5 |
| `solar_panel` | Shelter tops, roof rows | `#666D71`; grid lines `#8F9498` | 0.85 | 1 |
| `pale_trim` | Shelter edges, undersides and posts, plant boxes | `#C3C5C6` | 0.85 | 1 |
| `entry_red` | The four red places, nothing else | `#7D4A49` | 0.75 | 1 |
| `dark_gap` | Mullions, ceiling, whips, lamp posts | `#3A3C3E`; whips and posts `#7F858A` by a lighter strip of the sheet | 0.90 | 1 |
| `obstruction_light` | The lamps, nothing else | `#C4756F` | 0.50 | 1 |

**Judge colour in the app only,** and change only the base that misses. In the app, in sun:

| Surface | Worked out | Pass |
|---|---|---|
| Shaft, collar, base walls | `#7F7E7A`, L* 53, C* 2.6 | L* 48 to 64, C* under 6 |
| Collar against shaft, same facing | equal | Within 3 L* |
| Cab roof, base roof | L* 61 | L* 56 to 78, never over 80 |
| Cab glass | sky decides | L* 5 to 25 |
| Solar panels | `#363E43`, L* 26 | L* 20 to 42, C* under 8. In the March 2026 aerial they measure `#717D7B` with the sky in them, which a matt surface lacks |
| Red frame | `#541A18`, L* 19, C* 31 | C* 31 at most: the rendering's red has C* 26 |

- **Solar panels are matt on purpose.** Real ones are glass, but a level glossy surface flares white under a low sun (look guide, "Level surfaces are matt").
- Contact darkening at the foot as in the guide's section 8. Shaft panels differ by up to 2 L* in vertex colour. Glass and lamps take none.

## Tower images, geometry and what is left out

- **Images, five:**
  - A concrete tile, base and normal, 512 by 1024 px, that wraps both ways and holds one panel: a level joint at its foot and an upright one at its side, both 0.92 of the wall and 0.03 m wide.
  - One trim sheet, base, normal and glow, each at most 2048 px: glass bars, solar grid, plain strips.
- **Shaft:** one tile is one side by one 8.55 m course. Take the width from 0.03 to 0.97 of the tile, so that no upright joint falls on the corners.
- **Front wall:** one tile for each panel, 4.26 m wide, 7.7 m high below the level joint and 4.25 above it. The lines then fall right without a new texture (KDEN's base wall).
- **Collar, flare and fascia** are plain, from the sheet.
- **Left out:** flagpole and light poles (not on the building), the front fence, planters, plants and vehicles, cables and small boxes on the walls, the open hatch in the walkway, door handles and signs.

| Part | Triangles, about |
|---|---|
| Shaft, flare, collar, cab, whips, lamps | 5,000 |
| Base building with its front wall | 5,000 |
| Shelters, roof panels, curved wall | 2,500 |

**Aim for 12,000; the limit is 60,000. The GLB stays under 5 MB, aim 1.5.**

## Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image. **No night photo was found, so all of this is UNCONFIRMED.**

| Part | Light |
|---|---|
| Cab glass | (0.044, 0.041, 0.038), `#3B3937`, at the sill to (0.030, 0.028, 0.026), `#302F2D`, at the head; mullions 0 |
| Entrance glass, lower part only | 0.40 neutral, (0.40, 0.336, 0.256), `#AA9D8A`, bars 0 (S: a tower staffed at night) |
| Everything else, collar windows and shelters included | 0 |

**Red lamps:** the [FAA's rule](https://www.faa.gov/documentLibrary/media/Advisory_Circular/Advisory_Circular_70_7460_1M.pdf) (AC 70/7460-1M) reads two ways for a tower of 249 ft, over 150 and under 350:

- **As a prominent building** (section 5.7): steady red lights on the highest edge, and a second steady level halfway up.
- **As a solid structure** like a chimney (section 5.6): four lights a level for a top 37 ft across, flashing at the top and steady halfway up.

**Build** the number from 5.6 and the steady light from 5.7: four places on the rim, one ball at each, no flash, nothing on the shaft. Why:

- **Place:** bearings 66, 156, 246 and 336, each midway between two whips. In the 2021 photo small dark fittings stand 0.8 m above the rim, 3.9 m left and 3.7 m right of the axis, which is where these four fall, two by two. The lidar has returns up to 73.7 m near all four (I, D).
- **No second level:** no fitting shows on the shaft in 2021, and the KDEN and KLAX dossiers, for towers that are both taller, record red pairs at the top only.
- **Steady:** the look guide burns a lamp steadily where no source shows it flashing.

Each is one ball 0.5 m across, its centre at 73.4 m, 5.45 m from the axis, on a post 0.08 m thick. Material `obstruction_light`, emissive (1.0, 0.05, 0.02).

# The enclosure

## Five things that must be right

1. **A U open at one end,** its two arms bent inward toward the back.
2. **Upright inner walls;** only the frame outside them leans.
3. **A bright half-round cap** along the arms, falling in one straight line to 5.1 m at the open end.
4. **The rear bays and back wall are lower, with no cap.**
5. **A curved deflector** before the back wall, its middle part nearly twice as high.

## Parts and sizes

Both sides mirror each other about v 0. **w** is the distance outward from the inner face of a side wall.

### Walls and cap

| Part | Inner face | Top |
|---|---|---|
| Straight wall | v +-40.7, u -8.7 to 49.7 | 12.3 m to u 30.3, then 1.4 m under the cap's top |
| Angled wall | From v +-40.7 at u -8.7 to +-35.1 at u -28.7 | 12.3 m |
| Rear bay | v +-35.1, u -28.7 to -44.8 | 12.3 m |
| Back wall | u -44.8, v -35.1 to 35.1 | 12.3 m |

- **Walls** are closed, 0.25 m thick (S), one shape round the whole U.
- **Level slots, straight walls only:** the inner face is five sheets, 0 to 4.2, 5.0 to 6.6, 7.5 to 9.1, 9.9 to 10.7 and 11.7 to 12.3 m, with dark slots between them, drawn as flush `dark_gap` cells. The lidar has almost no returns in those gaps, and the 2026 aerial shows dashed level lines there (D). In the sloping part the slots end where the cap cuts them.
- The upper 0.3 m of each sheet leans out by 0.10 m, in the normal map. On angled walls, rear bays and back wall the face is plain, with joints only.
- **Cap:** a half circle of 1.38 m radius centred at w 1.4, springing at 12.3 m and topping out at 13.7. It runs over the straight and angled walls, mitred at the bend, closed underneath and at both ends. From u 30.3 to 49.7 its top falls straight from 13.7 to 5.1 m. At least 12 segments, smooth across the curve.
- **The cap's outer lip lies higher, at 12.6 m and w 2.75** (L: along the level part the cap side has 1 or 2 returns in each 0.1 m below 12.6 and 37 to 85 above it; the marsh side starts at 12.7). The inner lip stays at 12.3.
  - **The underside slants** from that lip down to 12.1 m at w 0.20, inside the wall, and is `dark_gap`. It falls with the cap.
  - Seen from the side it is the strong dark band under the cap of the 2019 photo, 0.5 m high, which the uprights cut into dashes. From the cab, 4 degrees above, about 0.3 m of it still shows.
- **Outer face: plain, with three thin dark lines on both straight walls,** 4.86 to 4.98, 7.36 to 7.48 and 9.12 to 9.24 m, from u 3 to where the cap cuts them. Geometry: three rows of cells of the outer face in `dark_gap`, flush, sharing their edges with the cells above and below. No groove, no texture, no opening through the wall.
  - **Why so thin.** Set against the slotless angled wall and the model's own frame, the photo's lines at 4.9, 7.4 and 9.2 m take away as much light as 0.06 to 0.12 m of black. Each lies inside a slot's height, so the slots are open but show only as a slit from outside (D).
  - **No line at 11.4 m.** The photo shows the same line on the angled wall, which has no slots, and the model's cap already shades that height more than the photo does.
  - **Not in the tile:** the heights are uneven and the tile repeats every 5.0 m.

### Outer frame

**Why nearly all of it is built.** The outside of the north-east wall is the side the cab sees, and in the 2019 photo the lattice is the wall's whole character. All of it costs about 5,000 triangles. From the cab a leg is 0.3 of a pixel wide, 1.3 at full zoom, so there it is only a tone. The risk is shimmer, which is met by colour: legs and panels are close greys. The zigzag bars between frame and wall are in shade behind both and are left out.

| Part | Build |
|---|---|
| Uprights, side walls | w 2.65, from 5.15 m up into the cap's slanting underside (about 12.58 m there, less in the falling part), or to 12.3 m on the rear bays. The top braces end there too. A corner of a leg may stand up to 3 cm proud of the lip |
| Legs, side walls | From the upright's foot at 5.15 m out to w 5.4 at the ground. The dossier's 4.5 is where the laser met them a metre up (D, lidar) |
| Legs, back wall | From the wall's top at u -44.8 out to u -49.3 at the ground (D, lidar) |
| Section of both | 0.15 m wide, 0.20 m deep (S; the lidar's 0.2 m width includes its spot) |
| Places, straight walls | u -8.6 to 44.6, thirty at 1.834 m |
| Places, angled walls | Eleven, 1.83 m apart along the wall, the first 1.61 m from the bend (L) |
| Places, rear bays | u -44.4 to -29.8, nine at 1.83 m |
| Places, back wall | v -34.8 to 34.8, thirty-nine at 1.832 m |
| Level rails, side walls | On the frame's outer face at 1.93, 3.53, 5.17, 7.58 and 10.0 m, 0.15 m high and 0.10 deep (S) |
| Level rails, back wall | On the legs at 2.7, 5.1, 7.55 and 10.0 m |
| Cross braces | Two bars of 0.10 m in every tier, from the ground up to cap, rail or wall top. Each reaches over one space, and both meet on the middle leg, at the tier's lower and upper rail in turn: a V and an upside-down V (L) |
| Middle legs of the braces | Straight walls u -6.8, 17.1 and 39.1; angled walls the second and tenth leg from the bend; rear bays u -42.6 and -31.6; back wall v -33, 0 and 33 (L) |
| Rear bays, top | A cross bar at 12.3 m from wall to upright at each of the nine places, and a rail along the uprights. Open to the sky |
| Sloping sheet behind the legs | u 0.5 to 41, from w 3.6 at 1.55 m up to w 2.4 at 2.85 m, 0.06 m thick (D, lidar, north-east side; the other side S) |

- Legs and uprights stop where the falling cap cuts them. **The rails at 7.58 and 10.0 m run on to 0.11 m past the leg they now just miss: to u 41.04 and 35.54,** as the lower rails end past theirs. The higher lip clears both by 0.18 m or more. Between u 44.6 and 49.7 the wall stands without a frame.
- **End each bar 2 mm inside the one it meets,** so that no two faces lie in one plane.
- Legs end in an upright stub that runs down as the skirt.

### Deflector and lamp arms

- **Deflector:** a curved sheet 0.10 m thick (S), its front through these points (L), smooth in between:

| u | -33.8 | -34.7 | -35.7 | -36.7 | -37.7 | -38.2 | -39.2 | -40.2 | -41.2 | -41.6 |
|---|---|---|---|---|---|---|---|---|---|---|
| Sides, v +-9.2 to +-33.1 | 0.1 | 0.75 | 1.7 | 2.95 | 5.25 | 5.65, top | | | | |
| Middle, v -9.2 to 9.2 | 0.1 | 0.8 | 1.7 | 3.0 | 5.25 | 6.65 | 8.1 | 9.15 | 10.05 | 10.5, top |

- Below 5.25 m both parts are one surface: use the middle's figures. Behind it stand posts 0.2 m square every 3.68 m (S), from the ground to the sheet at u -38.0, and in the middle also at u -41.4.
- **Lamp arms,** nine a side at 12.0 m: u 24.4, 18.8, 11.5, 4.3, -3.0, -10.0, -17.2, -24.1 and -31.5; two a side at 3.9 m: u 20.7 and 6.0 (D, lidar). Each is a bar 0.10 m thick reaching 0.8 m in from the wall, with a box 0.5 by 0.35 by 0.15 m at its end. The dossier lists only six a side, at 12 m.
- **No floor in the pen.** The satellite picture is the pavement (the strip under the north-east cap is in "Stage 7"), and the open end has no sill.
- Walls, posts and stubs run down to -5 m, for the marsh side.

## Enclosure materials, images, limits

Four, all opaque, single-sided and **metallic 0**. The guide's row for galvanised steel is metallic, and is for rails and masts: on walls 100 m long it would mirror the generic sky, where the photos show dull zinc.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `zinc_panel` | Walls, deflector, sloping sheets | `#A3A7AA` | 0.75 | 1 |
| `zinc_cap` | The round cap | `#C3C5C6` | 0.85 | 1 |
| `zinc_frame` | Legs, uprights, rails, braces, posts, arms. No image and no normal map: the colour alone | `#8E9396` | 0.80 | 1 |
| `dark_gap` | Slots, lamp boxes, the cap's underside, the three outer lines, the floor under the north-east cap. No image | `#3A3C3E` | 0.90 | 1 |

| Surface, in the app | August 2022 photo | Worked out, in sun | Pass |
|---|---|---|---|
| Inner wall | `#8E949E`, L* 61, hazy | `#73777A`, L* 50 | L* 45 to 62, C* under 6 |
| Cap | `#D4D9DF`, L* 86 | `#8F9192`, L* 60 upright, more where it faces up | L* 60 to 80, and at least 8 over the wall |
| Frame | dark lines in 2019 | L* 42 | 4 to 14 below the panel behind it |

- **The photo's blue is haze.** The same walls are neutral in the March 2026 aerial. The brown of 2019 is a low sun.
- **The frame keeps `#8E9396`.** It is 8 L* under the panel in the file, and its shadow does the rest. Shrunk to the photo's scale and averaged over 12 legs of the back wall, a leg with its shadow is 18 L* darker than the panel in still 12 and 8.5 in the photo, so a darker paint would overdo it.
  - Only a leg's sunlit face looks as light as the wall, and only from near. If the app draws no shadow there and the leg is less than 4 L* below the panel, use `#82878A` (12 L* under it) and nothing darker.
- **Images, four:** a panel tile, base and normal, 512 px square, 3.66 m wide by 5.0 m high, wrapping both ways, two panels by two with soft joints at 0.92, its upright joints on the legs (from u -8.6); and a sheet, base and normal, 1024 px, with the deflector's level corrugation (0.15 m apart, S), cap ribs every 1.83 m and plain strips.
- Panels differ by up to 2 L* in vertex colour. Contact darkening as in the guide's section 8. No other occlusion is painted: the app draws the real shadows.
- **Aim for 14,000 triangles; the limit is 40,000. The GLB stays under 3 MB, aim 1.3** (the first aim of 1 is given up).
  - It is 12,404 triangles and 0.82 MB without images, and the frame alone is 15,948 of its 18,480 vertices, 40 bytes each. That is the lattice, and it stays.
  - The images may take 0.35 MB together (KDEN's concrete pair takes 0.25). A normal map on the frame would add 0.26 MB of tangents for nothing seen, which is why it has none.
- **Left out:** the zigzag bars, bolts, ladders, the trailers, carts and fenced yard outside, and the signs.
- **Night: dark.** No photo shows the lamps lit, and the obstacle file has no entry. No glow image, no emissive, no red lamp.

# Building and judging

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Tower, block-out | Every level from the skirt to the rim, whips as bars, base blocks, shelters, curved wall. One grey | Views 1, 2, 5, 9 |
| 2. Enclosure, block-out | Walls, cap, deflector; no frame, no slots | Views 10, 11, 14 |
| 3. Tower, detail | Mullions, ceiling, collar and front windows, recesses, frame, canopy, roof panels, posts | Views 1, 3, 4, 6 |
| 4. Enclosure, detail | Frame, slots, sheets, lamp arms, posts | Views 11, 12, 13 |
| 5. Materials and night | Both models' images, colours and glow, in two runs: see "Stage 5" | The stills named there |
| 6. In the app | Install both, measure the grounds, set the height | The app's stills below |
| 7. Corrections | Eye height, hidden level faces, floor under the cap, lamps: see "Stage 7" | The stills named there |

## Stage 5: two modeller runs

Both models do not fit one run of about 120 tool calls: the tower has five images, a glow and six cab stills, and the enclosure has a changed cap. **Run A is the enclosure, about 60 calls; run B the tower, about 90** (estimates). They run one after the other, since both write `docs/modelling/koak.md`. Neither installs into the app; that is stage 6.

**The five changes of shape,** all ruled above: the roof rows' step, the cap's lip with its dark slanting underside, the uprights and top braces that reach it, the two rails' ends, the three thin lines. Nothing else in the tower's stage 3 changes before it gets its colours.

### Run A: enclosure

1. The four changes of shape, with their checks. Stills: 12 (`12_photo`) beside the photo, `12_close_fall`, `12_close_frame`, 13 at 15 degrees.
2. Texture coordinates for `zinc_panel` and `zinc_cap`, tangents on those two only.
3. The panel tile, then the sheet; the upper 0.3 m of each slotted sheet leaning in the normal map.
4. Colours as the table, 2 L* between panels, contact darkening. The checks for images, tangents, size and triangles.
5. Final stills: 10, 11 from both bearings, `11_close_slots`, 12, `12_close_frame`, `12_close_corner`, 13 at 60 and 15 degrees, `15_deflector`, `15_cap_end`, and 11 from bearing 310 at night, where nothing glows.

**To judge:** in 12 the dashed band under the cap reads as in the photo and the three lines are fainter than the band; in 11 no tile pattern shows on the 58 m wall; in 13 a bright cap over an even grey.

### Run B: tower

1. The roof rows, with their check. Stills: 5 and `5_close_roof_rows`.
2. Texture coordinates: shaft by course and side; front wall by panel, counted from u -9.1 to the left and from 6.4 to the right, so that the odd widths fall inside the red frame; trim for the rest. Tangents where there is a normal map.
3. The concrete tile, then the trim sheet with glass bars, solar grid and the two greys of `dark_gap`. `darkened` goes from the script.
4. Colours as the table, 2 L* between shaft panels, contact darkening.
5. The glow image and the lamps. The checks for images, tangents, glow and size.
6. Final stills by day: 1, 3 with `3_front_entrance` and `3_front_recesses`, 4 with `4_close_bars` and `4_close_collar_window`, 5, 7, and 6 whole at 68.64 m, with one still each at 67.79 and 69.64 (the eye before stage 7).
7. By night: 8, 4, 3, and two stills of 6 at 68.64 m.

**To judge:** in 1 one paint on shaft, collar and fascia, with joints barely seen; in 3 the panel lines, the bars in both entrance panes and the solar grid; in 6 nothing new inside the cab; at night a dark cab with black bars, red lamps, and light in the lower entrance glass alone.

Each run ends with its measures passing, its script's header true to what is built, and the points it closes struck from "Still open" in `docs/modelling/koak.md`. If a run nears 100 calls with stills still to come, it commits nothing half done to the images, reports, and the rest is a run of its own.

## Stage 7: corrections after the first look

The look in the app (June and winter stills, both models) passed outline, colours, joints, solar grid, cab, lattice, runway thresholds and cost. **One modeller run, about 60 calls, both models,** makes the changes below. The tables above already hold the new numbers; this section says what to do and what proves it.

| # | Finding | Ruling |
|---|---|---|
| 1 | With flattening off the eye stands 1.0 m below the sill, and the parapet hangs in the view as a black ring | **Build:** `cameraPosition.height` 69.0 |
| 2 | Hidden level faces show through walls as lines and dashes | **Build:** base roof, ceiling, enclosure slots |
| 3 | White strip along the foot of the north-east wall | **Build:** a dark floor under the cap, on that side only |
| 4 | Lamps nearly black by day, in clusters | **Build:** one ball at each of the four places, paler paint |
| 5 | Enclosure almost black from the cab at winter noon | **Leave.** It is the app's shade: the side toward the cab faces north-east, away from that sun. In June the same paint is right, and paler paint would then be too light |
| 6 | Shaft at night L* 21 with night darkening off | **Leave.** It is the app's light. The limit of 17 holds with darkening on, where it passes. No paint is changed for a night value |

### 1. Eye height

- In `tower.py`: `CAMERA` height 69.0, `EYE` 69.73, `EYE_UNFLATTENED` 67.61. `EYE_HIGH` goes: a metre over the eye is now inside the ceiling. The enclosure's script does not touch `cameraPosition`.
- Neither a higher nor a lower number: see "Eye height and manifest".
- **Check:** the rays under "Measured checks". **Stills:** 6 whole at 69.73 m, and two of 6 at 67.61.

### 2. Hidden level faces

A level face seen almost edge-on gets a wrong depth and comes through the wall before it (met at KLAX). Distance behind the wall helps, but the ceiling's level part lies 1.6 m behind the fascia and still draws a line at 1 km. So the faces also **slope down toward the middle of a roof, or up toward the middle of a ceiling**: the near half then turns its back on a viewer at about its own height and is not drawn.

**Base building** (`tower.py`):

- **Front wall over the block's width** (u -24.07 to 21.32): its thicker part, back face at v -17.72, runs up to the wall's own top, 11.95 m and 11.5 in the dip. The level step at 11.28 m goes.
- **The block has no parapet of its own along the front.** Its deck begins at v -17.6, and from there one slanting strip rises forward to 11.0 m at v -17.8, inside the wall. No level strip at 11.3 m is left there.
- **Ends and back of the block, and all four sides of the stair tower:** parapet 0.3 m thick at its top as now, but its inner face leans, so that the deck begins 0.6 m behind the outer face.
- **Block's deck:** 10.12 m along all its edges, falling to 9.98 m on a valley line at v -10.75 from u -17 to 14.3. Four faces, `matt_top`. The stair tower's deck stays level at 8.7 m.
- **Solar rows:** place and tops unchanged; their feet go down to 9.90 m.

**Ceiling** (`tower.py`), from the axis outward: underside 71.15 m at a 0.05, 70.85 at a 3.80, 70.5 at a 4.77; upright edge from there to 71.20; top level at 71.20. The edge the controller sees does not move, nor do the bars.

**Slots** (`run_up_enclosure.py`): the four slots of the inner face become **flush `dark_gap` cells**, at the same heights and between the same ends, built as the three outer lines are. `SLOT_DEEP` goes with every face it made. The leaning normals above each slot stay. At 95 m the 0.15 m of depth was under three pixels.

**Checks:**

| Check | Target |
|---|---|
| Upward faces of block and stair tower within 0.55 m behind an outer wall face, below that wall's top, wall tops apart | 0 |
| Deck at u 0, v -10.75; at u 0, v -17.55; at u 21.35 - 0.65, v -10.75 | 9.98; 10.12; 10.12 m, each within 0.02 |
| Front wall's top at u -20, -1 and 20, at v -18.05 and at v -17.8 | 11.95; 11.5; 11.95 m |
| Ceiling, ray up at 0.2, 2 and 4.7 m from the axis along the middle of a side | 71.14; 70.99; 70.53 m, each within 0.02 |
| Level faces of the enclosure's walls between 1 and 12 m, straight and angled walls | 0 |
| Slots at u 20, heights 4.6, 7.0, 9.5 and 11.2, both sides | `dark_gap`, 0 m behind the inner face |

**Stills:** 3, 7, `5_close_roof_rows`, 4, `11_close_slots`, `11_close_slot_end`, 11 from bearing 310.

### 3. Floor under the cap

The satellite picture shows the real cap there, seen from above, out to about w 1.2 (estimated from the June still). The look guide bans ground plates but asks for a floor where the picture's roof lies under an overhang (section 8), and this is that case.

- **One closed shape on the north-east side only** (v negative), along the straight and the angled wall from u 49.6 to -28.5, mitred at the bend, `dark_gap`.
- **Section:** from w 0.15, inside the wall, to w 1.8. Its top falls outward from 0.60 m at the wall's face, w 0.25, to 0.30 m at w 1.8. It slopes for the reason under 2, for a viewer in the pen. Its front runs down as the skirt, to -4.97 m.
- It stays under the cap, whose lip is at w 2.75, and clear of the legs, which are beyond w 4.9 at that height.
- **Not on the marsh side, the rear bays or the back wall:** the pale ground seen on the marsh side reads as paving.
- **Checks:** top 0.45 m at w 1.025, at u 40, 0 and half way along the angled wall, v negative; nothing there at v positive; no open edge; no two faces in one plane. **Stills:** 13 at 15 degrees, `12_close_feet`, `12_close_bend`.

### 4. Red lamps

- **Number: four single balls,** at bearings 66, 156, 246 and 336, each straight on its post, centre 73.4 m, 5.45 m from the axis. The cross arms go. Four lights a level is what section 5.6 of the FAA's rule gives; the pairs were borrowed from other towers, and the 2021 photo shows only small pale fittings there.
- **Size: 0.5 m stays.** At night, at 1 km, it is the size that reads.
- **Paint: base `#C4756F`,** not `#5A1512`. The app's tone curve darkens a base strongly: by the values worked out for this tower's other paints, `#8A3A34` would still come out near L* 18, and `#C4756F` near `#904840`, L* 40, C* 35 (worked out, not measured). Emissive (1.0, 0.05, 0.02), roughness and name stay.
- **Check:** 4 balls, 0.5 m across, centres at 73.4 m on their bearings; base colour in the GLB. **Stills:** 1, 4, 8.

### What must not change

- Every outline: shaft, flare, collar, cab, fascia, rim, whips, walls, cap, frame, deflector, shelters, curved wall.
- All paints but the lamps', all images, all glow, the panel tones, joints and contact darkening.
- The three outer lines, the cap's dark underside, the frame's colour, the four materials of the enclosure and the ten of the tower.
- Origins, rotations, `replaces`, heading, latitude and longitude of the camera.
- No limit in "Measured checks" is loosened. A check that this section makes wrong is rewritten to its new target, never dropped, but for the eye at 69.64 m.

### Order and end of the run

1. Tower: eye, base, ceiling, lamps; build, measures, stills. 2. Enclosure: slots, floor; build, measures, stills. 3. Both installed into `src-tauri/mods/tc3d-scenery/KOAK/`; `manifest.json` holds 69.0.
4. In `docs/modelling/koak.md`: the measured grounds, the lesson about level faces, and the texts on slots and lamps made true. In the dossier, the line "For the manifest" gives 69.0 and the ground with flattening off.

**Then in the app** (the look's run, not the modeller's), the same cameras as before:

| Still | Pass |
|---|---|
| 6 on bearing 190, flattening on and off | No parapet above 12 degrees down; no ceiling in the default view |
| Front at 1 km, 10 m high; front at 300 m; back | No line or dash along the wall. Two or three single specks are accepted, as at KLAX |
| Fascia at 300 m and 1 km, bearings 120, 161 and 190 | The same |
| Enclosure at 300 m, June | No dashes between the legs; the foot of the wall dark, no white strip |
| 11 from bearing 310 | Slots as dark as before |
| Lamps by day at 60 m, sunlit half | L* 30 to 45, C* 40 at most, red and not black |
| Lamps at night, 1 km, four sides | Red, at least two apart |

If the lamps miss, only their base colour changes. If a line stays on a wall, it is reported with the camera's height and distance, and nothing more is built for it.

**The second look's results.** The console was clean.

| Item | Result |
|---|---|
| Fascia at 300 m and 1 km | Passed: no lines |
| Enclosure's slots | Passed: no dashes, and as dark as before, L\* 14.6 at noon and 16.5 in low sun, on walls at 52 and 59 |
| Floor under the north-east cap | Passed: a dark gap, L\* 9 to 12 |
| Ground contact | Passed: within 0.02 m at every point measured with flattening on; nothing floats with it off |
| Eye with flattening on | 69.74 m |
| Eye with flattening off | Accepted: 67.62 m, where the parapet, about 12.5 degrees below the horizon, crosses the view as a dark band |
| Red lamps by day | Accepted: L\* 41 to 45 in high sun and 47.7 in low sun, a little over the limit of 45 |
| Ceiling in a 1200 by 1000 window | Accepted: it takes 10 percent of the picture's height |
| Base building from 1 km, 15 degrees wide | Left for TC3D-595: faint level lines, 6 to 9 L\* off the wall; see [the lessons](../koak.md#seen-in-the-app) |

## Stills

Photos are local copies in `.tmp/dossier/photos/` and `.tmp/dossier/esri/` of the worktree `X:/dev/towercab-3d.wt/tc3d-542`. That folder is swept after a week, so a missing file is fetched again from its link in the dossier. **Solved** cameras go into `views.photo` as given: eye in that model's own metres, yaw anticlockwise from +X.

| View | Camera | Compare with |
|---|---|---|
| 1. Tower, whole | Solved: eye 346.1, -1062.0, 10.1; yaw 108.42, pitch -2.36, roll 2.35; focal 4589 px on 2048 by 1536. Error 0.6 px | 25 October 2021, `ph3/orig.jpg`. **The main view:** outline, flare, cab, whips. Ignore its blue. The lowest 15 m are hidden there |
| 2. Tower from the air | Solved: eye -2671.4, 2803.5, 1244.7; yaw -54.97, pitch -14.23, roll 1.54; focal 3310 px on 3840 by 2560. Error 1.4 px, 1.7 m | 22 August 2022, `ph7/t3840.jpg`. Masses of base and shaft only |
| 3. Front | Bearing 140, 110 m, 18 m high, aimed at 8 m, 45 degrees wide (estimate) | The rendering, `daly1/o.img`, and `schuff3/o.img`. Front wall and shelters; not their colours, but for the red |
| 4. Collar and cab, close | Bearing 125, 60 m, 60 m high, aimed at 66 m, 40 degrees wide | 2021 photo, enlarged. Two bands, windows, sill |
| 5. Tower, plan | Straight down, 135 m wide | 24 March 2026, `tower19.jpg` |
| 6. From the cab | Eye 0, 0, 69.73: full turn in six stills of 60 degrees, day and night; again at 67.61; one at 60 degrees down | "View from inside the cab" |
| 7. Back | Bearing 330, 90 m, 25 m high, aimed at 10 m, 50 degrees wide | Dossier's table: annexes, yard, curved wall |
| 8. Tower at night | Bearing 160, 1 km, 60 m high, 15 degrees wide | Lamps, dark cab |
| 9. Across the field | 3 km on bearings 270 and 90, 10 m high, as a silhouette | Outline only |
| 10. Enclosure from the air | Solved: eye 3332.9, 2000.5, 1245.4; yaw -144.77, pitch -14.23, roll 1.54; focal 3310 px on 3840 by 2560. Error 1.4 px, 1.7 m | 22 August 2022, `ph7/t3840.jpg`. U, cap, deflector |
| 11. From the taxiway | Bearing 310, 95 m from the middle, 6 m high, aimed at 5 m, 60 degrees wide; again from bearing 340 | Slots, cap's slope, deflector |
| 12. Outside, low sun | Solved, `12_photo` in the script: eye -414.1, -184.1, 4.0; yaw -2.57, pitch -9.76, roll 4.85; focal 1680 px on 1920 by 1440. Error 1 px | 15 March 2019, `ph2/t1920.jpg`. Lattice, rails, the dark band under the cap |
| 13. As the cab sees it | Bearing 1.7, 868 m, 69 m high, aimed at 6 m, 60 and 15 degrees wide | Bright line over an even grey lattice |
| 14. Enclosure, plan | Straight down, 150 m wide | 24 March 2026, `gre19.jpg` |

**In the app,** in this order: view 6; view 11; and a camera 1 km from the tower on bearing 160.7, the line to the runway 30 threshold, 60 m high, at 60 and 15 degrees. It has both models in reach. Then view 13, each model at 40 m, 300 m and 3 km, and both from straight above. Take each at noon, with the sun under 10 degrees and at night, with OSM buildings in frame where there are any. Take the tower's straight-down still once more with the model off, to see what the five ids really draw.

## Measured checks

On each GLB read back from disk, beside `measure.standard` with the limits below. "Near" is within 0.10 m or 1 percent, whichever is larger; M, D and S parts within 0.25 m.

### Tower

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | At most 60,000; 5 MB; 5; 2048 px; 10 |
| Double-sided, not opaque, open edges, inward shapes | 0 of each |
| Bounding box X; Y; height | Near -69.6 to 73.2; -42.2 to 15.4; -5.0 to 76.0 |
| Shaft at 20, 35 and 50 m, across the middles of opposite sides, all six pairs | 9.81 m |
| Direction of the side nearest +X | 5.7 degrees anticlockwise, within 0.2 |
| Flare at 57.55 m; collar at 62 m, beside a window | a 6.46; 8.02 |
| Parapet; walkway; roof deck; rim | 65.85; 65.3; 71.3; 72.4 m |
| Glass, middle of a side, at 67.55 and 70.05 m | a 4.4 and 5.3 |
| Cab panes; edges shared by glass and sloped roof | 12; 12, and no open edge there |
| Whips: count; lowest and highest tip | 14; 75.2 and 76.0 m |
| Collar windows | 24 panes, sunk 0.10 m |
| Rays every 2 degrees round from 69.73 m, 23 below to 89 above the horizon; from 67.61 m, level to 89 above | Hit only `dark_gap` mullions or ceiling, or nothing within 15 m |
| The same from 69.73 m, 27 to 40 below; from 67.61 m, 2 to 25 below | Only parapet, walkway or a mullion, or nothing within 15 m |
| Faces turned to the eye at 69.73 and at 67.61 m, within 6.2 m of the axis, between 55 and 70.4 m, mullions apart | 0 |
| Front wall: top at u -20, -1 and 20 | 11.95; 11.5; 11.95 m |
| Rays at the front wall, height 6.5, at u -21.85, -9.1, -1, 14.9 | `base_glass`, `entry_red`, `base_glass`, `shaft_panel` 0.20 m behind the face |
| Main block parapet, roof's edge and middle; canopy; stair tower | 11.3, 10.12 and 9.98; 5.2; 11.3 m |
| Shelters, front and back edges | As the table |
| `obstruction_light` balls | 4, 0.5 m across, centres at 73.4 m |
| Area of `entry_red` seen from outside | Under 110 square metres |
| Glow image over mullions and bars; materials that give light by factor | 0; `obstruction_light` alone |

### Enclosure

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | At most 40,000; 3 MB; 4; 1024 px; 4 |
| Double-sided, not opaque, open edges, inward shapes, emissive materials | 0 of each |
| Bounding box X; Y; height | Near -49.4 to 49.7; -46.2 to 46.2; -5.0 to 13.7 |
| Clear width at u 20 and at u -31, height 2 | 81.4 and 70.2 m |
| Inner wall at u 20, heights 1 and 3.5 | The same v within 0.02 m: upright |
| Slot, ray outward at u 20, heights 4.6, 7.0, 9.5 and 11.2 | `dark_gap` |
| Cap top at u 0, 30, 40 and 49.5 | 13.7; 13.7; 9.4; 5.2 m |
| Cap's outer lip at u 0 and 40; ray up at w 1.5, u 0 | 12.6 and 8.3 m; meets `dark_gap` at 12.35 m |
| Ray inward at the outer face, u 20, heights 4.92, 7.42 and 9.18; then 4.6, 7.0, 9.5 and 11.4 | `dark_gap`; then `zinc_panel` |
| Ends of the rails at 10.0 and 7.58 m | u 35.54 and 41.04 |
| Rays down on a rear bay between two cross bars | Nothing above the ground but legs and rails |
| Legs: straight, angled, bay, back | 30, 11 and 9 a side; 39 |
| Deflector front at height 3.0 and top, at v 0 and 20 | u -36.7; tops 10.5 and 5.65 m |
| Lamp arms | 22 |

### In the app

| Check | Pass |
|---|---|
| `manifest.json` after both scripts install, in either order | Two entries; rotations 39.9 and 310.1; `cameraPosition` kept |
| Tower with a user's tower mod switched on | The enclosure still stands |
| Frame seen from the cab at 60 and 15 degrees, two stills with the camera moved 1 m | An even tone at 60 degrees, separate legs at 15. No bands that move across the wall |
| Level joint on the shaft, 300 m | At most 3 L* darker than the panel |
| Fascia at 40 m, 300 m and 1 km | No dashes |
| Any level top, low sun | L* 80 at most |
| Night: shaft; cab; enclosure | L* 6 to 17 with C* under 7; L* 5 to 13 with C* under 8; no light of its own |
| Night: lamps at 1 km from four sides | At least two seen apart, red |
| Ground line of the enclosure on the marsh side, and of the curved wall | No gap |

**If the frame shimmers from the cab,** first bring `zinc_frame` closer to `zinc_panel`, by at most 6 L*. If it still does, report it with the two stills. Do not thicken the legs or leave any out.

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Tower's red lamps: number, place, flash, and a level halfway up | Four on the rim, steady; none on the shaft |
| Red of the entrance | The rendering's, held to C* 31 |
| Anything on the base building's front changed since it was drawn | As the rendering, which the lidar of 2019 fits |
| Panes in the cab; collar windows on the unseen sides | One a side; one pair on each |
| Lit windows at night | Lower entrance glass only |
| Walls of the annexes and the block's ends | Plain, no doors |
| Panel joints and slots of the enclosure's walls | As above; slots and thin outer lines on both straight walls. Seen from outside on the north-east wall only |
| Lamps in the pen | Dark |

## Settled questions

The entrance frame is the rendering's dark red, and the red lamps burn steadily on the cab rim only. A later photo of either changes a colour or a row of lamps, not a shape. Nothing is open for the owner.
