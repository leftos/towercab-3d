# Brief: KSTS control tower

Issue TC3D-679 (Model KSTS: control tower). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the [KSTS dossier](../dossiers/ksts.md). Read [the modelling guide](../README.md) and the lessons from [KSJC](../ksjc.md), [KSMF](../ksmf.md) and [KOAK](../koak.md#control-tower) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is measured for this brief from the lidar, a solved photo or the running app. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No logo, no lettering, no flag, no sign, no light mast.
- This item is the tower alone. The terminal, the Vine Jet hangar and the Butler Hangar are later items.
- **The tower as it stands in December 2026.** Newest view: the film of 2 December 2026.

| | |
|---|---|
| Script | `scripts/scenery/ksts/tower.py`, started from `scripts/scenery/ksjc/tower.py`, which has the square shaft, the leaning cab and the whips. Its eight-sided levels become four-sided |
| Also from `scripts/scenery/ksmf/tower.py` | `bar`, `build_bars` and `measure_bars`: one bar for the eye made of three boxes |
| Helpers in `scripts/scenery/common/` | `mesh` (`Solid`, `box`, `prism`, `pillar`, `ball`, `tube`, `ground_shade`), `textures`, `glb.export`, `manifest.install`, `views`, and `measure` (`standard`, `flicker`, `hidden_levels`, `Probe`, `Look`). All are on this branch |
| Output in `scenery/KSTS/` | `tower.glb`, `role: tower`, and `card.webp` |
| Origin, at ground level | Shaft's axis, 38.509885, -122.805465 (L) |
| Real ground there | 35.15 m elevation (L) |
| Blender +X is **u**, bearing | 67.6, toward the road |
| Blender +Y is **v**, bearing | 337.6, toward the terminal |
| Manifest `rotation`, and the axis for `views.at` | 67.6 |

Heights are metres above the tower's ground. The four faces are named **road** (+u, bearing 67.6), **car park** (-v, 157.6), **airfield** (-u, 247.6) and **terminal** (+v, 337.6).

## Rulings

| Point | Ruling and reason |
|---|---|
| Camera height | **16.3 in the manifest,** not the dossier's 15.7. The app draws the ground 0.44 m higher than it is, and 15.7 would put the eye under the sill (D) |
| Foot at the terminal | **The tower stands free.** The terminal's real south edge is 4.7 m from the shaft's wall (L), the outline the app draws 6.0 m (D). Nothing joins them |
| Window bars | **Each bar runs from the ceiling down to the catwalk deck,** so that none ends in mid-air for the controller |
| Ladder from catwalk to roof | **Built, though it stands in the controller's view** toward the road, bearings 56 to 63. It is in every photo of that side, it stands on the deck, and the runways lie the other way. Its cage is left out. One switch, `ROOF_LADDER` |
| Red lamps | **Two, steady, on the roof's north and south corners.** The places are measured (D). Steady is chosen. See "Night" |
| Beacon | **A faded red drum, dark at night.** Chosen: a model can neither turn a beam nor change white and green |
| White paint | **`#D3D4D2`, not the dossier's `#E4E5E3`.** That one came out up to L* 80 in the app at KSJC |
| Whips on the south-west half | **Four, measured.** They replace the dossier's five chosen ones (D) |
| Window air conditioners | **Five, those that stand in two dated photos each.** The dossier left them open |

## What a controller and a pilot notice

| Camera | What decides the look |
|---|---|
| **In the cab** | Clear glass, thin bars, the catwalk rail 17 degrees down and the deck from 28. The terminal's roof begins right behind the deck |
| **Same field,** from the apron and the taxiways | A white square shaft with stacked windows, a blue band over outward-leaning dark glass, a thin blue line under the catwalk |
| **On the approach, 1 km and more** | A white post with a dark and blue head and a crown of whips |

## Five things that must be right

1. **A plain square shaft,** straight all the way, 8.6 m wide, with sharp corners.
2. **The blue band goes on in the glass's own slope,** with no step between them.
3. **A catwalk that hardly stands out:** its edge lies 0.15 m outside the wall.
4. **A smooth bay up the middle of each face** with four rows of windows, ribbed metal on both sides of it.
5. **Tall thin whips of uneven height** over a light rail.

# The tower

## Levels

Everything is square. **a** is the distance from the axis to the middle of a side.

| Height | a | What | Basis |
|---|---|---|---|
| 21.95 m | 3.95 | Roof rim, outer edge, top of the blue band | L, M |
| 21.95 m | 3.80 | Roof rim, inner edge | S |
| 21.65 m | 3.35 | Roof deck, outer edge | L, a S |
| 21.60 m | 0 | Roof deck, middle | S |
| 21.2 m | 3.70 | Glass head, foot of the blue band | M |
| 19.3 m | 3.13 | Glass foot, top of the cab's wall | M |
| 17.35 m | 3.05 | Foot of the cab's wall, on the deck | L |
| 17.35 m | 4.47, and 4.62 over the bay | Deck, outer edge, top of the lower blue band | L, M; the step F |
| 17.12 m | 4.47 and 4.62 | Foot of the lower blue band; the band shows 0.25, 0.21, 0.22 and 0.22 m high in the solved frames `w_58`, `w_214`, `d_222` and `d_208` | D |
| 17.12 m | 4.32, and 4.47 on the bay | Wall under the band | D, lidar |
| Ground, and 3 m down as the skirt | the same | Shaft | D, lidar |

- **From the skirt to the roof deck it is one closed shape, with no floor or cap inside.** Hard edges everywhere.
- **The bay** runs from 2.05 m left to 2.05 m right of the middle (D) and stands 0.15 m proud, from the skirt to the band. Band and deck step out with it by the same 0.15 m.
- **Glass and wall share their points at the sill.** No ledge, lip or gap.
- **Ceiling:** the dark underside of a closed slab. Its edge stands at 21.40 m, a 3.15. It rises to 21.45 m at a 2.0 and to a point at 21.50. The slab's top is at 21.55, under the roof deck.
- **Panes:** three on each side, twelve in all, each flat (M).

## Window bars

- Twelve: one on each corner, and two on each side 1.24 m left and right of the middle at sill and head alike (D, three photos within 0.05 m). Each is 0.12 m wide (F) and 0.10 m deep, a closed box.
- **Each runs in one line for the eye, from the ceiling's edge to the deck.** Over the glass head a second box leads on to the ceiling, moved toward the axis as at KSMF. Below the sill a third box goes on behind the cab's wall at a 3.02 and ends at 17.33 m, cut on the slant.
- The controller sees through the wall, since its back is not drawn. A bar that stopped at the sill would hang in the air there. From outside, the wall hides the lower part.
- Outer face white (M: pale in all photos), sides and inner face `#7F858A` (S: a white bar in the sun would glare in the cab).
- Over the sill the bars stand 0.03 m proud of the glass. Below it they lie wholly behind the wall.

## Catwalk

| Part | Build | Basis |
|---|---|---|
| Posts | Twenty-four, 0.05 m square: one on each corner and five between on each side, 1.47 m apart, a 4.40 | D, step 1.4 m |
| Rails | Top rail 0.05 m at 18.35 m, one lower rail 0.05 m at 17.95 m | M; D |

- The rail runs straight past the bay's step. Where the ladder from the ground arrives, it has no gap (S).
- Left out: the small white floodlights and dishes, the lamps on goosenecks, the grill, boxes and cables.

## Windows

| Row | Head | Foot |
|---|---|---|
| 1 | 15.85 m | 14.65 m |
| 2 | 12.45 m | 11.25 m |
| 3 | 9.2 m | 8.0 m |
| 4 | 5.85 m | 4.65 m |

- **Every row is 3.6 m wide,** from 1.8 m left to 1.8 m right of the middle (D: 3.5 to 3.7 m on three faces; the dossier had 3.9), and stands on all four faces. The two lowest on the airfield side are hidden by trees (S).
- **Four equal lights** with frames 0.06 m wide between and round them and a cross-bar 0.45 m over the foot (D). All of it is drawn in the image, as flush cells in the bay.
- **A hood over each row,** a box 3.9 m wide, 0.06 high, standing out 0.10 m (F).
- **Lights differ, as the photos show them** (July 2025 and December 2026). Left and right are for a viewer in front:

| Face | Row 1 | Row 2 | Row 3 | Row 4 |
|---|---|---|---|---|
| Road | dark | left one pale | left one pale | left one pale |
| Car park | both outer ones louvres, the inner ones pale | pale | right one a louvre, the others pale | pale |
| Airfield | right one a louvre, the others pale | pale | pale | pale |
| Terminal | dark | pale | dark | dark |

- **Air conditioners:** closed boxes 0.65 m wide and 0.5 high that stand out 0.5 m, places good to 0.4 m (D). Car park face, row 2 at u 1.0 and row 3 at u 0.0; airfield face, row 1 at v 1.5; terminal face, row 2 at u -0.3. A smaller one, 0.5 by 0.35 by 0.3 m, on the terminal face, row 1 at u -1.1. Each stands on the foot of its window. Its front is dark, 0.25 of the case's light (M).

## Ribbed walls, joints and small parts

- **Ribbed sheets** fill each face beside the bay: upright ribs 0.2 m apart and 0.025 m deep (F), in the normal map only. The outer 0.25 m at each corner is a flat trim (M).
- **Level joints** in the ribbed sheets at 13.65, 10.3, 6.95 and 3.65 m, on all four faces (D, car park face, 0.1 m).
- **Two upright joints** in each bay, 0.65 m left and right of the middle, between the window rows only (F).

| Part | Build | Basis |
|---|---|---|
| Duct box, road face | v 2.65 to 3.30, 16.25 to 16.80 m, out to u 5.0; 0.70 of the pale paint's light | M; u L |
| Round fan beside it, lower down | A cylinder 0.65 m across, axis along u, centre v 3.65 at 15.7 m, out to u 5.0; its front a dark ring round a grey disc 0.52 m across. Body 0.70 of the pale paint's light, disc 0.60 | M |
| Cooler, road face | Box v 2.7 to 3.5, 3.9 to 4.6 m, out to u 5.65; over it a slanting hood, v 2.85 to 3.75, from 5.58 m at the wall to 4.6 m at u 5.2; both 0.35 of the pale paint's light | D; tone M |
| Louvre, airfield face | v 2.73 to 3.25, 16.2 to 16.75 m, a flush grey cell, 0.70 of the pale paint's light | M |
| Louvre in the cab's wall, terminal side | u -1.05 to -0.6, 17.9 to 18.2 m, a flush grey cell of the same tone | M |

## Ladders

| Part | Build | Basis |
|---|---|---|
| Ground to catwalk, terminal face | Rails at u 3.07 and 3.52, v 4.7, from the skirt to 18.6 m | D |
| Its cage | Half hoops u 2.9 to 3.7, out to v 5.35, every 1.22 m from 2.6 to 18.6 m, and five uprights | D; uprights F |
| Catwalk to roof, road face | Rails at v 0.36 and 0.84, u 4.2, from the deck to 23.3 m | D, 0.3 m |

- All bars are 0.05 m thick, with rungs every 0.3 m. The feet of the upper ladder end in the deck, never above it.
- The dossier had the upper ladder at v -1.5 to 0.3. Two pictures from different sides put it at v 0.6.

## Roof

| Part | Build | Basis |
|---|---|---|
| Rail | Twelve posts at a 3.75, on the corners and 1.25 m either side of the middle; rails at 22.85 and 22.4 m; all 0.05 m | M; lower rail F |
| Beacon | A drum 0.55 m across, 12 sides, 22.4 to 23.25 m, on a post 0.25 m square, at the axis | L, D |
| Cabinet | u 2.7 to 3.2, v 3.0 to 3.7, from 21.75 to 22.8 m; its underside is closed | L, D |
| Lamp poles | 0.08 m thick, at u, v 3.8, 3.8 and -3.8, -3.8, up to the lamps | D, 0.2 m |

**Whips:** square bars 0.06 m thick. Eleven. **Whips, rail posts and lamp poles have their feet at 21.75 m inside the rim's wedge,** or the controller would see them under the ceiling's edge.

| u, v | Tip | Basis | u, v | Tip | Basis |
|---|---|---|---|---|---|
| 3.8, -3.55 | 27.4 | M | 0.05, 3.8 | 23.7 | M |
| -3.6, 3.8 | 27.4 | M | -1.2, 3.8 | 23.7 | M |
| 1.35, 3.8 | 26.1 | M | 0.8, -3.75 | 26.0 | D |
| 3.8, 1.4 | 25.8 | M | -2.8, -3.75 | 25.6 | D |
| 3.8, 0.4 | 24.4 | M | -3.8, 1.2 | 23.6 | D |
| | | | -3.8, -1.3 | 23.7 | D |

- The two at v -3.75 are found in both frames of the 2026 film, whose lines of sight pass within 0.3 m of each other. The two at u -3.8 are seen in one frame each, on the rim's edge.
- Left out: a pale streak over the roof in the frame at 208 s, which the frame at 222 s does not show, and the small sensors.

# The foot

## Doors and canopies

| Part | Build | Basis |
|---|---|---|
| Canopy, car park face | Closed slab, u -3.0 to 2.5, out to v -6.1, 3.0 to 3.3 m, its top falling 0.05 m outward; two posts 0.15 m square at u -2.85 and 2.35, v -5.95 | L; the outer post D, the inner S |
| Canopy, road face | Closed slab, v -1.05 to 2.1, out to u 5.85, 2.72 to 2.85 m; three slanting rods 0.05 m from the wall at 3.85 m, v -0.4, 0.7 and 1.8, to its front | L, D |
| Ground row, road face | Head 2.45 m. Two lights, v -1.8 to 0.2; a white door with a dark pane, v 0.3 to 1.25; one light, v 1.4 to 1.8. Lights from 1.4 m up, white panel under them | D, 0.15 m |
| Ground row, car park face | The same row, mirrored about the middle | S: glass shows there, no photo resolves it |
| Airfield and terminal faces | Plain bay down to the skirt | S: trees and a fence hide them |

- Ground rows are drawn in the image, flush. The door runs straight down into the skirt.
- The dossier had the road canopy 4 m high. That height belongs to the cooler beside it.

## Where it meets the terminal

- **It does not touch it.** The terminal's east wing ends at v 9.0 (L), and the app draws its OSM outline, way/28612111, from v 10.4 between u -6.6 and 12.7 (D). The ladder's cage reaches v 5.35.
- So 5.05 m of open ground stay between cage and drawn terminal today, and 3.65 m when the terminal has its own model. **Build nothing there:** no link, no roof, no fence, no paving.
- Do not hide or change way/28612111 in this item.
- **Expect the satellite picture beside the foot.** It shows the real tower leaning over the ground to the west, a pale patch beside the airfield face, and its shadow on the road side (D). No plate covers either.
- Left out: the timber fence and the slatted fence, trees, vehicles, wall lamps, pipes, cameras, signs.

# Eye height and manifest

- **The real eye is 19.77 m above the real ground:** cab floor 53.40 m elevation from a survey (P) and 5 ft to the eye (P). That is 0.47 m over the sill and 1.43 m under the glass head.
- The app adds `cameraPosition.height` to its own field elevation, **128 ft, 39.01 m** (`airports.json`). The dossier took 128.7 ft.
- The ground it draws was measured in the running app for this brief, at 19 points within 40 m of the axis, above sea level (D):

| Terrain flattening | At the axis | On those points | Eye in the model at height 16.3 |
|---|---|---|---|
| On (default) | **35.59 m** | 35.50 to 35.64 m | **19.72 m** |
| Off | **35.13 m** | 34.82 to 35.55 m | **20.18 m** |

- Both lie in the glass, 19.3 to 21.2 m, with 0.42 m to spare below and 1.02 m above. The skirt of 3 m covers every point.
- Measure both again when the model is installed.

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 38.509885, "lon": -122.805465, "height": 0, "rotation": 67.6 },
  "replaces": ["way/531505320"]
}
```

- `cameraPosition`: `{ "lat": 38.509885, "lon": -122.805465, "height": 16.3, "heightAboveGround": 19.73, "heading": 248 }`. The heading looks through the middle pane of the airfield side, between two bars, at the runways (S).
- `install` writes a new `scenery/KSTS/manifest.json` with **version 1.0.0**, the airport's first. No `removes`, and no `flashingLight`, since the lamps are steady.
- **way/531505320** is the only id. The app draws it as a box with a glass top, u -5.9 to 3.8 and v -3.4 to 6.0 (D), 1.6 m off to the north-west. Nothing else is inside it.

## View from inside the cab

Degrees from the horizon at the middle of a side:

| Seen | Flattening on, eye 19.72 | Flattening off, eye 20.18 |
|---|---|---|
| Ceiling edge | 28 up | 21 up |
| Glass head | 22 up | 15 up |
| Glass foot | 8 down | 16 down |
| Top rail | 17 down | 23 down |
| Deck's outer edge, over the bay | 27 down | 31 down |
| Deck's inner edge | 38 down | 43 down |

- **Between 25 degrees down and 15 up only these may cross the view:** bars, the catwalk's rails and posts, the deck, the roof ladder at bearings 55 to 64, and the top of the lower ladder's cage at bearings 5 to 18, from 10 degrees down.
- **Must not be seen:** any part of the bands or the cab's wall, a line at the sill, the inside of the shaft, whips, lamps or rail posts through or under the ceiling.

# Materials

Eleven, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `wall_ribbed` | Ribbed sheets | `#D3D4D2` | 0.75 | 1 |
| `wall_plain` | Bays, corner trims, cab's wall, hoods, canopies' edges, door, outer face of the bars | `#D3D4D2` | 0.75 | 1 |
| `blue_band` | Both bands and the soffit under the lower one | `#7F90AB` | 0.70 | 1 |
| `cab_glass` | Cab panes only | `#14191C` at the foot to `#2A3338` at the head | 0.10 | 2 |
| `shaft_glass` | Window rows and ground rows, with frames and louvres | Dark light `#2B3138`, pale light `#A1A6A9`, frame `#B9BDBF`, louvre `#3A3C3E` | 0.30 | 1 |
| `matt_top` | Level tops | Roof deck and canopies `#B9BDBF`, catwalk deck `#8F9498`, by vertex colour | 0.90 | 1 |
| `rail_grey` | Rails, posts, ladders, whips, poles, rods, inner faces of the bars | `#7F858A` | 0.85 | 1 |
| `pale_box` | Duct, fan, cooler, cabinet, air conditioners, the two wall louvres | `#B9BDBF` | 0.85 | 1 |
| `dark_gap` | Ceiling, the ring on the fan's front, undersides of the canopies | `#3A3C3E` | 0.90 | 1 |
| `beacon_red` | The drum, nothing else | `#A0726A` | 0.75 | 1 |
| `obstruction_light` | The lamps, nothing else | `#C4756F` | 0.50 | 1 |

**Colours measured for this brief (D),** and what the app should show:

| Part | Photos | In the app, sun | Expect |
|---|---|---|---|
| White walls | `#D6D7DA`, L* 86, sun, July 2025; `#989DA2`, L* 64, shade, December 2026 | L* 70 | L* 62 to 78, C* under 5 |
| Blue bands | `#6A7D92`, L* 52, C* 14, sun, July 2025; `#384360`, L* 29, C* 19, shade, December 2026 | L* 45, C* 17 | L* 38 to 52, C* 12 to 22, at least 18 L* under the wall |
| Cab glass | L* 15 to 24 in shade | The sky decides | L* 5 to 25 |
| Dark lights | L* 18 to 24 beside a wall of 58, shade | | At least 25 L* under the wall beside them |
| Beacon | Red in July 2025, too small to measure; faded red at sunset, FAA film | L* 38, C* 23 | L* 30 to 46, C* 14 to 30 |

- **"In the app" is worked out with a factor of 0.68** and the guide's tone curve. That factor gives back the red bands measured at KSMF (L* 39 for 40 to 41); the guide's 0.58 comes out too dark.
- **The blue is over C* 8 by source:** two dates, sun and shade. The dossier's `#647F98` would come out darker than the photos show it beside the wall.
- Ribbed and smooth walls have one paint: in four pictures they lie within 4 L* of each other in the same light, but for one in raking sun.
- **Judge colour in the app only,** and change only the base that misses.

## Images

- **Three:** a relief tile for `wall_ribbed`, 512 px, that wraps both ways; one trim sheet, colour and glow, 1024 px.
- **Relief tile:** sixteen ribs, 3.2 m wide. Sixteen halve evenly as the app shrinks the image, so no false stripes appear from afar (lesson from KOAK's hangar). A rib's steepest slope is 0.18, by the photos in raking sun (M).
- The level joints of the ribbed sheets are narrow cells of their own in 0.92 of the wall's colour, 0.03 m high. The shaft has no joint below 3.65 m.
- **Sheet:** one drawing for each kind of light (dark, pale, louvre), the ground row, the cab's ramp, plain spots for the rest. No cell's edge lies on the edge of its area in the sheet.
- **Weathering:** faint upright streaks under the window rows, 4 L* at most, on the bays only.
- Contact darkening as in the look guide's section 8 on the shaft and the canopy posts. Glass and lamps take none. Tangents on `wall_ribbed`.

# Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image.

| Part | Light | Basis |
|---|---|---|
| Cab glass | (0.044, 0.041, 0.038), `#3B3937`, at the foot to (0.030, 0.028, 0.026), `#302F2D`, at the head; bars 0 | Look guide; dark in the dusk photos |
| Two red lamps | (1.0, 0.05, 0.02), steady | Lit in the dusk photos (M); steady S |
| Windows, ground rows, beacon, everything else | 0 | Windows dark in the dusk photos (M); the rest S |

- **Each lamp is one ball 0.5 m across, centre at 24.1 m,** on its pole on the north and on the south corner. The real ones are twin lamps 0.25 m apart. One larger ball stands for the pair, since pairs read as clusters at KOAK.
- Both poles stand in the film of December 2026. The southern one was seen lit in 2017 only, so that it still burns is chosen.
- The lamps by the doors are left out (S). The blue bands and the beacon must not glow.

# Building and judging

## Budget

| Part | Triangles, about |
|---|---|
| Shaft, bays, cab, bars, ceiling | 1,500 |
| Rails, posts, whips, lamps, beacon | 1,800 |
| Two ladders and the cage | 2,500 |
| Hoods, boxes, canopies, rods | 700 |

**Aim for 6,500; the limit is 60,000. The GLB stays under 5 MB, aim 0.5. Eleven materials, three images, none over 1024 px.**

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Block-out | Every level, bays, canopies, boxes. One grey | Stills 1 to 8 |
| 2. Detail | Bars, ceiling, rails, ladders, whips, windows | Stills 1 to 8 |
| 3. Materials and night | Images, colours, glow, lamps | All stills |
| 4. In the app | Install, measure ground and eye | "In the app" |

## Stills

**Solved** cameras go into `views.photo` as given: eye in the model's metres, yaw anticlockwise from +X. The frames lie in `X:/dev/towercab-3d.wt/tc3d-547/.tmp/dossier/work/`. That folder goes with its tree, so a missing one is taken again from its film in the dossier at the same second.

| Still | Camera | Compare with |
|---|---|---|
| **1 to 4. From the cab** | Eye 0, 0, 19.72; bearings 247.6, 337.6, 67.6 and 157.6; 10 degrees down, 60 wide | "View from inside the cab" |
| **5. From the airfield** | Solved: eye -215.03, 44.44, 4.78; yaw 2.93, pitch -0.59, roll -0.26; focal 2859 px on 1920 by 1080; crop 1605, 190, 1795, 460. Sun on bearing 150, 25 up | `d_222.png`, 2 December 2026. **The main view.** Check: roof rim on pixels 1661, 271 and 1773, 270; deck 1655, 334 and 1779, 334. The terminal hides the lowest part |
| 6. From the south-west | Solved: eye -213.70, -62.92, 3.92; yaw 12.70, pitch -0.10, roll 0.95; focal 2905 px on 1920 by 1080; crop 690, 200, 860, 600. The same sun | `d_208.png`, 2 December 2026. Check: rim 713, 292 and 812, 292; deck corner 814, 353 |
| 7. Road and car park faces | Solved: eye 55.23, -21.78, 4.78; yaw 154.34, pitch -2.65, roll 0.22; focal 1478 px on 1920 by 1080; crop 700, 0, 1020, 640. Sun on bearing 200, 65 up | `w_58.png`, walk of 6 July 2025. Check: sill corner at bearing 112.6 on 805, 76; deck corner 784, 116 |
| 8. Terminal and road faces | Solved: eye 26.47, 59.63, 5.85; yaw -123.85, pitch -3.17, roll 0.04; focal 1307 px on 1920 by 1080; crop 590, 0, 880, 400. The same sun | `w_214.png`, the same walk. Check: rim's north corner 686, 101; deck's west corner 853, 225 |
| **9. 300 m by day** | Bearing 247, 300 m, 5 m high, aimed at 14 m, 15 degrees wide | The tower as seen from the taxiway |
| **10. Dusk** | Still 9's camera, sun 2 degrees under the horizon | Shape against the sky, two red points |
| **11. Night** | Still 9's camera at night, and bearing 20, 1 km, 40 m high, 10 degrees wide | Two lamps, a dark cab, no lit window |
| 12. Close | Bearing 112, 45 m, 1.7 m high, aimed at 11 m, 50 degrees wide | Ribs, windows, canopies, cooler |
| 13. Across the field | 3 km on bearings 230 and 320, 10 m high, as a silhouette | Post, wider head, whips |
| **14. The card picture** | From the app: bearing 205, 70 m, 14 m high, aimed at 13 m, 45 degrees wide, 14:30, no clouds; **640 by 360**, lossy WebP at quality 85, at most 150 KB | Whole tower with whips and foot, terminal behind it. Taken again when the terminal has its model |

- The two cameras of July 2025 were solved for this brief on 19 and 17 points of the tower, with misfits of 1.4 and 1.8 pixels. They hold on the tower only, not for the ground round it.
- **For the owner, from the app:** stills 1 to 4, 5 without its roll, 9, 10, 11, 12 and 14. The others are the reviewer's.
- **To judge:** in 1 to 4 nothing but what the view table allows, and every bar standing on the deck; in 5 and 6 the outline within 2 pixels of the photo's; in 9 an outline that finds the eye before the blue does; in 12 a shaft that looks like painted metal and not like concrete.

## Gates

A failed gate stops the installation. On the GLB read back from disk, beside `measure.standard`, `flicker` and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; F, D and S parts within 0.25 m.

1. Triangles at most 60,000; GLB at most 5 MB; 3 images; largest side 1024 px; 11 materials.
2. Double-sided, not opaque, open edges, inward shapes: 0 of each.
3. Height from -3.0 to near 27.4 m. In plan near u -5.0 to 5.85 and v -6.1 to 5.35.
4. Shaft, axis to wall at 1.0, 7.5 and 14 m: 4.32 beside the bay and 4.47 on it, on all four faces, alike within 0.01 m.
5. The faces look along bearings 67.6, 157.6, 247.6 and 337.6 with `rotation` 67.6, within 0.5 degrees.
6. Roof rim 21.95 m at a 3.95; roof deck 21.65 at a 3.35, which is 0.60 m behind the rim; ceiling's edge 21.40 at a 3.15.
7. Glass, middle of each side: a 3.13 at 19.3 m and 3.70 at 21.2. The blue band above lies in the glass's plane within 0.03 m. Twelve panes.
8. Deck 17.35 m, outer edge a 4.47 and 4.62; lower band's foot 17.12 (D, 0.21 to 0.25 m of band in four solved frames); top rail 18.35; twenty-four posts.
9. **Twelve bars. Each is met by a ray from the eye at 17.6, 18.3, 19.0, 20.0 and 21.0 m, and each ends within 0.06 m of the deck's top at a 2.95 to 3.05.** No gap over 0.01 m along any of them.
10. Rays every 2 degrees round from 19.72 and 20.18 m, 3 below to 14 above the horizon: only bars, the roof ladder at bearings 55 to 64, or nothing within 10 m.
11. The same, 4 to 25 below: only bars, rails, posts, deck, the two ladders in their bearings, or nothing within 10 m.
12. Faces turned to either eye within 5 m of the axis, 17.4 to 21.35 m, bars, rails and ladders apart: 0.
13. Whips: eleven, lowest and highest tip 23.6 and 27.4 m, each foot inside the rim's wedge.
14. Window rows: four on each face, heads 15.85, 12.45, 9.2 and 5.85 m, 1.2 m high and 3.6 wide; five air conditioners; louvres at the places of the table.
15. Canopies: car park side 3.3 m high and out to v -6.1, road side 2.85 m and out to u 5.85. Nothing of the model lies beyond v 5.35.
16. Upper ladder's rails meet the deck at 17.35 m within 0.05 m; the cage's lowest hoop at 2.6 m.
17. Lamps: two, 0.5 m across, centres 24.1 m, on the corners at bearings 22.6 and 202.6. Glow over bars, windows and beacon 0. `obstruction_light` is the only material that gives light by factor.
18. Blue band's base colour at least 15 L* under the wall's.
19. **Two tests are proved by breaking them:** end one bar at the sill, and end the upper ladder 0.5 m over the deck. Gates 9 and 16 must fail.

## In the app

Order: stills 1 to 4; the tower at 40 m, 300 m, 1 km and 3 km on bearing 247; still 12; straight down with the model off and on. Each at noon, with the sun under 10 degrees and at night, OSM buildings in frame.

**Gates:**

20. Both eyes, worked out from the ground drawn at the axis, lie at least 0.3 m over the glass foot and 0.3 m under the head, flattening on and off. Else the manifest's height is worked out again.
21. View from the cab as in its table, flattening on and off; no line at the sill; every bar stands on the deck.
22. No gap and no floating edge at the foot, all the way round, flattening on and off.
23. The OSM tower does not show. The OSM terminal stands untouched, with open ground between.
24. Band, rim and deck edge at 300 m and 1 km, from 5 and from 40 m up, two stills 0.5 m apart: no lines or dashes. Thin whips and ladders are exempt.
25. By day nothing glows. At night at least one lamp is seen, red, at 1 km from four sides.

**Calibrations,** measured once on the installed model and recorded in `docs/modelling/ksts.md`. One outside its range changes that paint or number once, is measured again, and is then recorded as it stands:

- The ground at the axis: 35.59 m with flattening on, 35.13 m with it off.
- The colours of the table under "Materials", in sun and in shade, in one load of the app.
- White wall beside the lightest sunlit OSM wall facing the same way: at most 8 L* lighter.
- Night: white walls L* 11 to 17 with night darkening on; cab L* 5 to 13, C* under 8; blue bands no lighter than the wall.
- Half the lidar returns on walls, deck and roof within 0.05 m of the model. The cut is `.tmp/dossier/lidar/b22.npz`, the dossier's USGS survey.
- Outline against stills 5 to 8: the largest miss in pixels, and where.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Red lamps: steady or flashing, and whether the southern one still burns | Two, steady |
| Beacon at night | Dark drum |
| Foot of the airfield and terminal faces | Plain bay |
| Ground row under the car park canopy | As the road side, mirrored |
| Lowest window rows on the airfield face | As the other faces |
| Depth of the ribs | 0.025 m, in the relief only |
| Inner side of the window bars | Grey |

Nothing here stops the build. A later photo changes a colour, a lamp or a window, not the outline.
