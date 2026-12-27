# Brief: KMRY control tower and base building

Issue TC3D-674 (Model KMRY: control tower and base building). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the [KMRY dossier](../dossiers/kmry.md). Read [the modelling guide](../README.md) and the lessons from [KSMF](../ksmf.md#control-tower) and [KSJC](../ksjc.md#control-tower) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is measured for this brief from the lidar, a solved photo or the running app. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No logo, no lettering, no flag, no sign, no light mast, no company name.
- This item is the tower, its base building, and the hiding of 14 OSM outlines of buildings that are gone. The terminals and hangars are later items.

| | |
|---|---|
| Script | `scripts/scenery/kmry/tower.py`, started from `scripts/scenery/ksjc/tower.py`: a square shaft under an eight-sided cab whose bars run down to the deck |
| Output in `scenery/KMRY/` | `tower.glb`, `role: tower`, `manifest.json` at version **1.0.0**, the airport's first, and `card.webp` |
| Origin, at ground level | Middle of the square shaft, 36.587459, -121.853128 (L) |
| Real ground there | 66.2 m elevation: the car park (L) |
| Blender +X is **u**, bearing | 112.6, along the base building |
| Blender +Y is **v**, bearing | 22.6, toward the runway |
| Manifest `rotation`, and the axis for `views.at` | 112.6 |
| Cab's axis | u 0, v **0.85** (L). The eye stands there, not on the origin |

Heights are metres above the tower's ground.

**Helpers.** From `common/mesh.py`: `Solid`, `box`, `extrude`, `prism`, `ball`, `ground_shade`, `normalised`, `to_object`. All of `glb.py`, `manifest.py` and `views.py`, `textures.py` for the images, and `standard`, `hidden_levels`, `Probe`, `Look`, `lightness` and `farthest` from `measure.py`.

From KSJC's script take `eight`, `around`, `hoop`, `stack`, `leaning`, `rail_post` and `build_bars`, and from KSMF's `pixel` and `measure_photos`. KSJC's cab stands on the origin: here every cab level, bar and "away from the axis" is moved by v 0.85.

## Rulings

| Point | Ruling and reason |
|---|---|
| Eye height | **18.1 m above the ground**, as the orchestrator decided. Inferred: 0.6 m over the foot of the glass |
| Manifest height | **-7.4, below the field elevation, not 6.0.** The app draws the ground at the tower 13.4 m lower than it is (D). See "Eye height and manifest" |
| Terrain flattening off | **The eye is then only 4.2 m up, inside the shaft.** One number cannot serve both. The default is served. Open to the owner |
| Cab levels | Glass from **17.5 to 19.65 m**, 0.05 m under the dossier's. It had measured them on a plane through the shaft's middle, not the cab's (D) |
| East block | **u 5.13 to 17.65.** The dossier's 4 to 16.35 was measured from another zero (D, lidar and photo) |
| Red lamp | **One, steady, on the north rim**, not in the middle. See "Night" |
| Beacon | **Built, and its lens flashes white at night, 30 times a minute.** The app cannot show white and green in turn. Chosen |
| Lit floors | **The corner glass of the top storey is lit at night**, as in the photo of 14 November 2015 |
| Window bars | **Each bar runs from the ceiling down into the deck**, so that none ends in mid-air for the controller |
| Piers above the deck | **Built as fins 1 m deep** (D). They stand in the controller's view from 7 degrees down, and that is right |
| The hill | **Not modelled.** The app's ground is level there by default. No bank, no plinth |

## What a controller and a pilot notice

| Camera | What decides the look |
|---|---|
| **In the cab** | Clear glass, thin pale bars, then rail and pier tops from 6 degrees down and the light deck from 14. The deck is wide to the south, 2.7 m, and narrow to the north, 1 m |
| **Same field** | A sturdy square shaft of upright stripes: dark glass corners, cream piers, a salmon panel in each face. A wide dark cab leans out over it |
| **On the approach, 1 km and more** | A stout post, not a slim one, with a dark head under a crown of tall whips |

## Five things that must be right

1. **Glass corners.** The shaft's corners are dark glass from 2.8 m to the deck, never wall.
2. **Eight cream piers, two on each side,** that stand out from the shaft and rise over the deck.
3. **A cab moved toward the runway,** 0.85 m off the shaft's middle.
4. **Glass that leans out by 14 degrees** under a flat roof edge in two greys.
5. **A tall crown of whips** of uneven height, some 6.7 m over the roof.

# The tower

## Shaft

A square, half width 5.13 (L, M), one plane on each side from the skirt at -3.0 m to the deck at 16.15. All four sides are alike but for the vents (M north, F east from 2015, S south and west).

| Part, on each side | Along the side, from its middle | Height | Basis |
|---|---|---|---|
| Salmon panel | -2.1 to 2.1 | Skirt to 16.15 m | M |
| Piers | 2.10 to 2.55 and -2.55 to -2.10; outer face at 5.48, 0.35 m proud | Skirt to **17.23 m** | M, D, L top |
| Corner glass, three panes | 2.55 to 5.13 at each end, round the corner | 2.83 to 16.05 m | M |
| Wall under the glass, salmon, same plane | As the glass | Skirt to 2.83 m | M |
| Pale strip at the deck's edge | Over the corner glass only, flush; between the piers of a side the salmon runs on to the deck | 16.05 to 16.15 m | D, M |
| Pale line at the foot of the glass | On the corner glass, flush | 2.83 to 2.88 m | M |

- **Above the deck each pier is a fin:** from 5.48 in to 4.45, 0.45 wide (D: lidar returns at 17.2 m over that depth on three sides, and the 2020 photo). Below the deck it ends 0.03 m inside the wall. Build it as one closed shape, and slant the hidden underside.
- **Shaft, deck, cab wall, glass, fascia and roof deck are one closed shape, with no floor or cap inside.**
- **Glass bars:** closed boxes in `pale_metal`, 0.06 m proud, from 2.83 to 16.05 m. 0.10 m wide at 3.3 and 4.13 from the middle, and 0.20 m wide on each corner, one box round it (M place and width, S depth). Twenty in all.
- **Dark floor bands in the glass,** as flush cells: 2.83 to 3.5, 6.1 to 6.75, 9.45 to 10.05, 12.75 to 13.4 and 15.6 to 16.05 m (M; the lowest is D).
- **Joints in the salmon panel:** level at 2.85, 3.5, 6.15, 6.8, 9.5, 10.1, 12.8, 13.45, 15.7 and 16.05 m; upright at 1.3, 0.05 and -1.2 along u (M). The other sides carry the same (S).

| On the shaft | Build | Basis |
|---|---|---|
| Vent, north | Flush cell 0.66 wide, 0.40 high, in 0.68 of `steel`, middle at u -1.0, 12.0 m | M |
| Small vent, north | Flush cell 0.46 by 0.40 in 0.85 of the salmon, middle at u 1.7, 12.3 m | M |
| Two vents, east | Flush cells 0.60 by 0.60 in 0.60 of the salmon, middles at v 1.75, 15.0 and 14.25 m | F, 2015, good to 0.2 m |
| Window air conditioner, north | Pale box u -3.28 to -2.58, 1.96 to 2.50 m, 0.30 m proud; on its face a pale frame 0.06 m wide round a flush cell in 0.68 of `steel` | D, M |

## Cab levels

**a** is the distance from the cab's axis to the middle of a long side, **b** to the middle of a short one. Long sides face u and v, short sides the diagonals. The corners of a level are at (a, c) and (c, a) with every sign, c = 1.414 b - a.

| Height | a | b | What | Basis |
|---|---|---|---|---|
| 20.17 m | 4.00 | 4.35 | Roof edge, top | L, M |
| 19.95 m | 4.00 | 4.35 | Light grey strip above, dark grey below | D |
| 19.65 m | 4.00 | 4.35 | Foot of the fascia | D |
| 19.65 m | 3.85 | 4.20 | Glass head | D |
| 17.50 m | 3.30 | 3.66 | Glass foot | D |
| 17.35 m | 3.30 | 3.66 | Foot of the pale strip under the glass | D |
| 16.15 m | 3.30 | 3.66 | Foot of the salmon cab wall, on the deck | D |

- Heights are good to 0.1 m, plan to 0.1 m. The outline in the 2020 photo fits this plan within 0.12 m on both sides.
- **Glass and wall share their eight points at the sill.** No ledge, lip or gap.
- **Panes:** two on each long side, one on each short side, twelve in all, each flat (M).
- **Soffit:** the 0.15 m between fascia and glass head, level, in the fascia's dark grey. The controller sees it as a thin dark line 22 degrees up. That is right.
- **Ceiling:** the dark underside of a closed slab. Edge at 19.72 m, a 3.25, b 3.55; it rises to 19.85 at a 2.0, b 2.15 and to a point at 19.92. The slab's top is at 19.95 (S).

## Window bars

- **Twelve:** 0.15 m wide on the eight corners and 0.10 m in the middle of each long side (M), all 0.10 m deep on and over the glass (S), closed boxes in `pale_metal`. Both photos show them pale.
- **Each runs in one line for the eye from the ceiling's edge to 0.05 m below the deck's top.** Over the glass head a second box leads in to the ceiling. Below the sill the bar goes on behind the cab wall, a third box as at KSMF, since that wall is upright and the glass leans. This third box is a wedge: 0.03 m deep, with an outer face 0.01 m wide, or its sides show through the wall from outside.
- Aim all three from the cab's axis at 18.1 m. Give their inner faces one level normal toward that axis. Cut every hidden end on the slant.
- They stand 0.03 m proud of the glass outside, and wholly behind the cab wall.

## Deck

The whole square of the shaft at 16.15 m outside the cab wall (L 16.1). Level, light, closed.

| Part | Build | Basis |
|---|---|---|
| Rail | In `pale_metal`, as the posts. Top 17.25 m and one lower rail at 16.72, both 0.05 m, along 5.05 on all four sides, cut at each pier and ending 0.02 m inside it | L, M |
| Posts | 0.05 m square: one on each corner, and at 4.15, 3.3 and 0.72 to both sides of each side's middle. Twenty-eight | D north, S elsewhere |
| Air conditioners | Three boxes in 0.68 of `steel`: u -4.3 to -3.4, v 3.4 to 4.2, top 16.77 m; u 4.0 to 4.65, v 2.7 to 3.5, top 16.85; u -4.6 to -3.8, v -3.9 to -3.1, top 16.85 | D; the third by one lidar return |
| Cabinet | Pale box u 1.2 to 2.7, v -4.4 to -3.0, top 17.2 m | D, lidar |

## Roof

- **Kerb:** a closed ring on the edge, outer face a 3.95, b 4.30, 0.10 m thick, 20.15 to 20.38 m, light grey (D).
- **Roof deck:** from 20.17 m at a 3.85 down to 20.02 at a 3.2 and 20.00 in the middle, so that no level face lies close behind the kerb. The lidar has 20.14 in the middle; nobody sees the difference.
- **Rail:** a 3.85, b 4.20. Rails at 21.42, 21.09 and 20.79 m, the top one 0.06 m thick, the others 0.05. Sixteen posts of 0.06 m, one on each corner and in the middle of each side (M heights, S posts).
- **Brackets:** eight boxes 0.50 wide, 0.20 deep, 20.36 to 20.56 m, on the kerb under the whips marked with a star (D).

**Whips.** Square bars, 0.06 m thick, foot at 20.10 m in the roof deck. Tips are good to 0.3 m, u to 0.2 m. The side of the roof comes from two photos 13 degrees apart, so v is good to about 1 m (D). Each stands on the rail's line.

| u, v | Tip | u, v | Tip |
|---|---|---|---|
| 3.85, 1.9 | 26.8 | -2.95, 3.85 * | 25.2 |
| 2.2, 4.6 * | 24.1 | -2.85, -2.25 | 25.2 |
| 2.85, -2.3 | 25.1 | -3.85, 0.7 | 26.9 |
| 1.3, 4.7 * | 25.1 | -3.3, -1.8 | 26.5 |
| 0.05, 4.7 * | 24.2 | -3.85, -0.7 | 25.4 |
| -0.95, 4.7 * | 26.9 | 3.85, 2.9 | 23.1 |
| -2.05, 4.7 * | 24.1 | 3.85, 1.1 | 22.8 |
| -1.0, -3.0 | 26.9 | 2.65, 4.15 | 22.5 |
| 0.5, 4.7 | 22.3 | -3.35, 3.45 * | 22.3 |
| -1.6, 4.7 | 22.4 | -3.75, 3.0 * | 23.0 |

| On the roof | Build | Basis |
|---|---|---|
| Red lamp | Ball 0.5 m across, centre 22.5 m, on a post 0.06 m thick at u -0.65, v 4.55 | D |
| Beacon table | Four legs 0.08 m square and a plate 1.1 by 1.1 by 0.08 m, top 21.2 m, middle at u 0.1, v 0.85 | D size, S legs |
| Beacon | Red post 0.18 m square to 21.85 m; red drum 0.55 m across from 21.85 to 21.92 and 22.18 to 22.25; between them the lens, eight-sided, 0.50 m across | M place and height, S shape |
| Dish | Drum 1.2 m across and 0.55 deep with a shallow cone 0.35 m high on its face, middle at u 4.2, v 2.5, 21.35 m, just outside the rail, facing bearing 112.6 | D |
| Dish frame | Four uprights 0.08 m at u 3.0 and 3.75, v 2.1 and 2.9, from the deck to 22.2 m, four level bars at the top, and a brace from its top at u 3.0, v 2.5 to the deck at u 2.2 | D |

All of this stands above 26 degrees up from the eye, behind the ceiling.

## Aerial mast at the west corner

Seen in 2020 and, blurred, in October 2025. A lattice in `steel`, bars 0.06 m:

- **Mast:** 0.45 m square, middle at u -6.1, v 6.3, from the skirt to 6.0 m, four legs, a level ring every 0.9 m, one diagonal to each bay and side (D place, S lattice).
- **Two level arms** from the mast to u -4.4 at v 6.3, at 4.75 and 5.65 m (D), and one from the mast to u -6.35, v 3.2 at 5.9 m (L).
- **Three pipes** in `pale_metal`. Two on the arms at u -4.45 and -4.9, from 4.7 m to 7.95 and 7.55 m; the third on the mast's outer side at u -6.38, from 3.4 to 6.35 m, fixed to the leg (D the first, M the others).

# The base building

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| East roof | u 5.10 to 17.65, v -7.75 to 2.45 | 3.39 m, level within 0.03 | L |
| East roof's edge | Flush band: dark 3.20 to 3.39 m, cream 2.75 to 3.20 | Foot 2.75 m | D |
| East walls | 0.5 m inside the roof's edge on the north, east and south; the west end runs 0.03 m into the shaft | Skirt to 2.75 m | D east end, S the others |
| West roof | u -10.4 to -5.10, v -5.2 to 4.85 | 3.25 m | L, D |
| West roof's edge; walls | Cream band 2.95 to 3.25 m; walls 0.3 m inside it | Skirt to 2.95 m | D band, S overhang |
| Low roof, south side | u -2.0 to 1.5, v -7.05 to -5.10, no overhang | 2.67 m at the south edge, one plane down to 2.57 at the shaft | L |

- **Level soffits** under the overhangs, rising 0.05 m to the wall, in the cream shaded to 0.6. No floor strip under them: 0.5 m is too narrow for the picture's roof edge to show.
- The east and the west roof fall 0.10 m from the edge over the first 0.8 m and then run level, so that no level face lies close behind the edge. Start the fall at the edge's own top.
- The part of the east block south of the shaft's corner, v -7.75 to -5.13, closes with a wall at u 5.10.
- Shaft, corner glass and piers run on down through both roofs and inside the blocks. Hidden faces there lie 0.03 m apart.

**Windows,** flush cells with bars in `pale_metal`'s colour drawn in the image, 0.08 m wide. All from 0.80 to 2.45 m with a level bar at 1.25 (D).

| Wall | Panes |
|---|---|
| East block, north, v 1.95 | u 14.8 to 16.9, bar at 15.9; 12.45 to 14.6, bar at 13.5; 11.3 to 12.35; 7.8 to 8.9; 5.85 to 7.65, bar at 6.65 (D) |
| East block, south, v -7.25 | The same five, S, in dark glass. The north ones have pale blinds behind them (M) |
| West block, west, u -10.1 | v -3.6 to -2.0 and 1.6 to 3.2, S |
| Low roof, south, v -7.05 | One glazed entrance u -1.05 to 0.55, from -0.60 m in the skirt to 2.20, bar in its middle, S |

- The wall between u 8.9 and 11.3 on the north is plain: the photo shows a door there in the wall's own colour.

# Left out

| Part | Reason |
|---|---|
| The hill, its trees and bushes | The app's ground is level by default. Trees belong to no building |
| Flagpole, fences, poles, car park lamps | Not on the building, or a flag |
| Electric cabinets and the slab north of the shaft | Under 1 m high, behind bushes |
| Drain pipe on the north pier, cameras, the floodlight on the west side, cables | Under the size test at 40 m, or too blurred to place |
| Skylight domes on the east roof | 0.3 m high, seen from no field view |
| Boxes on the rails of the roof | Under 0.3 m; the brackets carry the look |
| Beacon's turning, its green flash | The app has neither |

# Eye height and manifest

## What the app draws there

Measured in the running app for this brief, on this branch on 26 December 2026 (local time), after its tiles were loaded afresh. Metres above sea level:

| Terrain flattening | At the axis | East and west end of the base | v 15, toward the runway | u, v -40 to 40 |
|---|---|---|---|---|
| On (default) | **52.83** | 53.20 and 52.59 | 52.73 | 51.75 to 53.89 |
| Off | **66.72** | 66.51 and 66.52 | 65.12 | 53.71 to 68.45 |

- **Flattening takes the hill away.** The app lays the airport on a plane between the runway's ends, and the tower's hill lies inside it. The whole neighbourhood comes down with it.
- With it off, the drawn ground is 0.5 m over the lidar's 66.2.
- The base stands on ground that varies by 0.61 m with flattening on. The 3 m skirt covers both cases.

## The app's numbers

The app stands the camera at its field elevation, 257 ft or 78.33 m (`airports.json`), plus `cameraPosition.height`. The model stands on the ground drawn at its origin. With `height` alone, as in this table, the camera does not follow when the ground moves; the manifest's `heightAboveGround` of 18.1 now makes it follow, and the eye stands 18.10 m up with flattening on and off:

| Manifest height | Flattening on: eye over the model's ground | Flattening off |
|---|---|---|
| **-7.4** | **18.10 m** | 4.21 m, inside the shaft |
| 6.0, the dossier's | 31.50 m, 4.6 m over the highest whip | 17.61 m |

- **Build -7.4.** It is worked out as 52.83 + 18.10 - 78.33.
- **What it costs:** the eye is at 70.9 m elevation, 13.4 m under the real one. The runways are drawn at their real height, so the controller looks at them from a lower place than in life.
- **With flattening off the cab is lost.** Shaft walls are not drawn from inside, so the view stays open, but it is a view from 4 m. This breaks the look guide's rule that the eye stays in the glass both ways. No height mends it: the two grounds are 13.9 m apart and the glass is 2.15 m high.
- **Never raise the model** with `position.height` to win back the real height. It would stand on a bare wall 13 m high.
- A later change of the app can tie the eye to the drawn ground. The GLB then stays as it is, and only the manifest changes.

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 36.587459, "lon": -121.853128, "height": 0, "rotation": 112.6 },
  "flashingLight": { "material": "beacon_light", "flashesPerMinute": 30 },
  "replaces": ["way/151707945"]
}
```

- `cameraPosition`: `{ "lat": 36.587466, "lon": -121.853124, "height": -7.4, "heading": 97.6 }`. The heading looks along the runway to the east, midway between two bars, 15 degrees from each. The bundled 105.1 puts a bar 7 degrees right of the middle.
- `removes`: `["way/173373869", "way/24403854", "way/24403855", "way/24403857", "way/24403859", "way/862511706", "way/862511707", "way/862511708", "way/862511709", "way/862511710", "way/862511711", "way/862511712", "way/862511713", "way/871972102"]`.
- Use `install` in `scripts/scenery/common/manifest.py`, with `removes` and `cameraPosition` as its settings. It writes version 1.0.0 by itself. This script owns both settings, and the later buildings' scripts leave them alone.

## OSM buildings

| Id | In the app today (D, stills from straight above) | After |
|---|---|---|
| way/151707945 | Drawn as one grey block, u -11.0 to 17.2, v -7.8 to 5.6 | Hidden and covered, but for a car park strip at u -10 to -2, v -7.8 to -5.2 |
| Six of the fourteen: 173373869, 24403854, 24403855, 24403857, 24403859, 871972102 | **Drawn**, 560 to 820 m east of the tower | Hidden. Bare graded ground shows in the satellite picture until the new terminal is modelled |
| Eight of the fourteen: 862511706 to 862511713 | **Not drawn**, 1.2 to 1.3 km east | Hidden all the same, should the app ever draw them |

The satellite picture shows the cab's white roof lying on the ground just north of the shaft, and the tower's shadow. No model covers a painted roof on open ground. Both stay.

## View from inside the cab

Degrees from the horizon, from 18.1 m on the cab's axis:

| Seen | North | East and west | South |
|---|---|---|---|
| Ceiling edge | 26 up | 26 up | 26 up |
| Glass head | 22 up | 22 up | 22 up |
| Glass foot | 10 down | 10 down | 10 down |
| Top rail | 11 down | 10 down | 8 down, 6 at the corners |
| Tops of the piers | 10 to 12 down | 9 to 11 down | 7 to 9 down |
| Deck's outer edge | 25 down | 21 down | 18 down, 14 at the corners |
| Deck's inner edge | 31 down | 31 down | 31 down |

- **Right to see below the sill:** bars, rails, posts, pier fins, the three air conditioners, the cabinet and the deck. All stand on the deck, and none comes higher than 6 degrees down.
- **Must not be seen between 25 degrees down and 15 up:** any part of cab wall or fascia, a line at the sill, the inside of the shaft, whips, lamp, dish or beacon, the mast.
- Beyond 31 degrees down the ground and the base roofs show through the undrawn shaft. That is accepted, as at the other towers.

# Materials

Twelve, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `salmon_panel` | Shaft panels, cab wall, all base walls | `#C09684` | 0.85 | 1 |
| `cream_pier` | Piers, base roof edges and soffits | `#D2C4B9` | 0.85 | 1 |
| `cab_glass` | Cab panes only | `#14191C` at the foot to `#2A3338` at the head | 0.10 | 2 |
| `shaft_glass` | Corner glass, base windows, entrance | `#33383A`; floor bands `#23282D`; drawn bars `#C3C5C6`; panes of the east block's north wall `#A9AFB4` | 0.20 | 2 |
| `pale_metal` | Window bars, glass bars, strips at sill, deck and foot of the glass, deck's rails and posts, dish, frame of the air conditioner in the wall, cabinet, the mast's pipes | `#C3C5C6` | 0.85 | 1 |
| `fascia_grey` | Fascia, soffit, kerb, brackets | Dark `#7F858A`, light `#A4A8AB` by a strip | 0.85 | 1 |
| `steel` | Roof's rail and posts, whips, frame, beacon's table, lamp's post, mast; by vertex colour at 0.68 the deck's air conditioners, the north vent and the grille in the wall | `#7F858A` | 0.85 | 1 |
| `matt_top` | Cab roof and west roof; by vertex colour the deck, east roof and low roof | `#EBEBE8`; deck `#C9C8C3`; east `#D2CAB9`; low `#CDA98F` | 0.90 | 1 |
| `dark_gap` | Ceiling, dark line on the east roof's edge | `#3A3C3E` | 0.90 | 1 |
| `beacon_red` | The beacon's two drums and its post | `#B5645E` | 0.70 | 1 |
| `beacon_light` | The beacon's lens, nothing else | `#C3C5C6` | 0.50 | 1 |
| `obstruction_light` | The red lamp, nothing else | `#C4756F` | 0.50 | 1 |

**Why the salmon differs from the photo's own colour.** The best colour source is the film of 2 October 2025: an even grey sky, with a grey office wall and cloud of C* 1 beside the tower. The app darkens and strengthens warm paint (look guide, "The app's tone curve"), so the base is lighter and less red.

| Part | Photos (D, medians) | In the app, sun, worked out | Pass |
|---|---|---|---|
| Salmon | 2025: `#B88975`, L* 61, C* 23. 2020, shade: `#866A67`, L* 47, C* 12 | L* 47, C* 20 | L* 44 to 58, C* 15 to 28 |
| Piers | 2025: `#CFB8B0`, L* 76, C* 10. 2020, shade: `#A9AAAB`, L* 70, C* 1 | L* 61, C* 7 | L* 56 to 70, C* 3 to 10, and 10 L* or more over the salmon |
| Fascia, light and dark | 2020, shade: L* 50 and 35 | L* 50 and 37 | 8 to 18 L* apart, C* under 8 |
| Corner glass | 2020, shade: `#404F5B`, L* 33; 2025: L* 51 under cloud | The sky decides | L* 10 to 40 |
| Cab glass | 2020, shade: `#17242D`, L* 13 | The sky decides | L* 5 to 25 |
| East roof | NAIP 2024 `#DFD5BD`, 2022 `#A49F95`: the base lies between | L* 62, C* 9 | L* 56 to 72 |
| West and cab roof | NAIP 2024: white, cut off | L* 72 | Never over 80 |

- **The worked-out column uses the guide's factor of 0.58.** Earlier towers came out 3 to 6 L* lighter than that.
- **Salmon, and faintly the piers, are over the neutral limit of C* 8 by source:** two dated photos and the airport's film.
- **Judge colour in the app only,** and change only the base that misses.

## Images

- **Four:** a salmon tile, colour and relief, 512 px, that wraps both ways; one trim sheet, colour and glow, 1024 px.
- **Salmon tile:** one panel field, a level joint at its foot and an upright joint at one edge, soft mottling of 1 L*. Cut faces at the real joints above and lay one tile on each field. A joint is 0.88 of the wall and 0.04 m wide: the 2020 photo shows them.
- **Trim sheet:** cab ramp, corner glass with floor bands by storey and three tones up to 3 L* apart, base panes with bars, dark and with pale blinds, plain spots with gutters in their own colour.
- Contact darkening as in the guide's section 8 on every wall that meets the ground, and 0.85 fading over 0.5 m where the shaft meets a base roof. Glass, lamp and beacon take none. Tangents wherever there is a normal map.

# Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image.

| Part | Light | Basis |
|---|---|---|
| Cab glass | (0.044, 0.041, 0.038), `#3B3937`, at the foot to (0.030, 0.028, 0.026), `#302F2D`, at the head; bars 0 | Look guide |
| Corner glass, top storey, 13.4 to 15.6 m, all four corners | 0.55 neutral, (0.55, 0.46, 0.35), `#C4B4A0`, at the head, falling to 0.65 of that at its foot | Photo of 14 November 2015 for the south-east and north-east corners, S for the others |
| Corner glass, next storey, 10.05 to 12.75 m, north-east corner only | 0.40 neutral, (0.40, 0.336, 0.256), `#AA9D8A`, with the same fall | The same photo |
| Entrance on the south side | 0.40 neutral, bar 0 | S |
| Everything else, floor bands and glass bars included | 0 | |

- **Red lamp:** one, steady, emissive (1.0, 0.05, 0.02). The obstacle file says lit red. The photo of 2020 shows one red lamp on a post, and the film of July 2025 shows it again. Seen from two sides it stands on the north rim, not in the middle, and in the 2015 photo a faint red light burns at that place (D). Whether it flashes, no source shows.
- **Beacon:** emissive (1.0, 1.0, 0.95), 30 flashes a minute through `flashingLight`. The photo of 2015 shows it lit white. A lighted land airport's beacon shows white and green in turn, 24 to 30 flashes a minute (FAA Aeronautical Information Manual, 2-1-9). The app flashes one material, on for half of each period, so the green is left out (S).
- **By day** neither lamp nor beacon gives light.
- The salmon must not glow at night, and no wall is painted lit.

# Building and judging

## Budget

| Part | Triangles, about |
|---|---|
| Shaft, piers, cab, glass bars, window bars | 2,500 |
| Deck, both rails, roof, whips, dish, beacon, lamp | 2,500 |
| Aerial mast | 900 |
| Base building | 600 |

**Aim for 6,500; the limit is 60,000. The GLB stays under 5 MB, aim 1. Twelve materials, four images, none over 1024 px.**

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Block-out | Shaft, piers, cab, base masses. One grey | Stills 5, 6, 10, 11 |
| 2. Detail | Bars, ceiling, deck, rails, roof, mast, windows | Stills 1 to 7 |
| 3. Materials and night | Images, colours, glow, lamp, beacon | All stills |
| 4. In the app | Install, measure ground and eye | "In the app" |

## Stills

**Solved** cameras go into `views.photo` as given: eye in the model's metres, yaw anticlockwise from +X. The photos lie in `X:/dev/towercab-3d.wt/tc3d-546/.tmp/dossier/ph/`: `web/mcw_tower.jpg` and `o7/051.png`. That folder goes with its tree, so a missing file is fetched again from its link in the dossier.

| Still | Camera | Compare with |
|---|---|---|
| **1 to 4. From the cab** | Eye 0, 0.85, 18.1; bearings 97.6, 7.6, 277.6 and 187.6; 10 degrees down, 60 wide. Day, dusk and night | "View from inside the cab" |
| **5. The photo's own view** | Solved: eye -80.29, 371.62, -13.88; yaw -76.21, pitch 3.42, roll 0.40; focal 9046 px on 1762 by 1176; crop 960, 140, 1300, 800, drawn three times as large | Photo of 2020. **The main view:** outline, piers, glass corners, cab, whips. Bushes hide the lowest 2 m. Sun on bearing 200, 30 high: the north side is in shade |
| 6. Second photo | Solved: eye -71.43, 155.85, -10.84; yaw -84.07, pitch -3.40, roll -2.54; focal 3205 px on 3840 by 2160; crop 560, 160, 960, 940 | Film of July 2025. Outline and pier tops, good to 0.3 m |
| **7. 300 m by day** | Bearing 22.6, 300 m, 5 m high, aimed at 13 m, 10 degrees wide; and from bearing 262 | The tower from the field, and with the sun on it |
| **8. Dusk and night** | Bearing 22.6, 300 m, and bearing 112.6, 1 km, 40 m high, 10 degrees wide | Lit top storey, dark cab, one red lamp, the beacon on and off |
| **9. Close up** | Bearing 340, 45 m, 14 m high, aimed at 11 m, 50 degrees wide; and the cab from bearing 340, 25 m, 20 m high, 35 wide | Edges, bars, deck, roof |
| 10. Plan | Straight down, 60 m wide | The table of the base building, NAIP of 2024 |
| 11. Across the field | 3 km on bearings 22.6 and 292.6, 10 m high, as a silhouette | Stout post, wider head, whips |
| **12. The card picture** | From the app: bearing 300, 70 m, 22 m high, aimed at 12 m, 50 degrees wide, sun in the south-west; **640 by 360**, lossy WebP, at most 150 KB | Whole tower and west block, foot not cut off. Widen the view before moving the camera |

- **The cameras of stills 5 and 6 lie below the tower's ground,** since they stood at the foot of the hill. Hide the ground plane there and draw them under the overcast sky.
- In Blender dusk is the sun 5 degrees high on bearing 240. In the app it is the sun 3 to 6 degrees under the horizon, when windows are lit and walls still show.
- **For the owner, from the app:** stills 1 to 4, 5 (without its roll), 7, 8, 9 and 12. The others are the reviewer's.
- The app's default ground is level, so still 5 in the app shows no hill, and its camera, 13.9 m under the tower's foot, would be underground. Take it from the same bearing and distance at 5 m height.

**To judge:** in 1 to 4 nothing but bars, rails, posts, pier fins, boxes and deck, and every bar standing on the deck; in 5 the outline within 2 px of the photo's, 5 on the shaft's right corner; in 7 salmon that does not find the eye before the outline does; in 8 the cab darker than the storey under it; in 9 piers that stand out from the glass.

## Gates

Each must pass before the model is installed. On the GLB read back from disk, beside `measure.standard` and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; F, D and S parts within 0.25 m.

1. Triangles at most 60,000; GLB at most 5 MB; 4 images; largest side 1024 px; 12 materials.
2. Double-sided, not opaque, open edges, inward shapes: 0 of each.
3. Height from -3.0 to near 26.9 m. In plan near u -10.4 to 17.65 and v -7.75 to 6.55.
4. Shaft at 8 and 15 m, both ways, on the corner glass: 10.26 m, the same at both within 0.01. North face at 1, 8 and 15 m: v 5.13.
5. Piers: eight, outer face at 5.48, 0.45 m wide, top 17.23 m, inner end at 4.45 above the deck.
6. Deck 16.15 m; top rail 17.25; 28 posts.
7. Cab, from its own axis at v 0.85: glass a 3.30 at 17.50 m and 3.85 at 19.65; b 3.66 and 4.20. Twelve panes. The four long sides agree within 0.01 m.
8. Fascia a 4.00 from 19.65 to 20.17 m. The colour changes at 19.95. Roof rail 21.42.
9. The long sides look along bearings 22.6, 112.6, 202.6 and 292.6 with `rotation` 112.6, within 0.5 degrees.
10. **Twelve bars. Each is met by a ray from the eye at 16.3, 17.0, 17.6, 18.6 and 19.5 m, and each ends within 0.06 m of the deck's top.** No gap over 0.01 m along any of them, up to the ceiling's edge.
11. Rays every 2 degrees round from the eye, 3 below to 14 above the horizon: only bars, or nothing within 10 m.
12. The same, 4 to 25 below: only bars, rails, posts, piers, the three air conditioners, the cabinet or deck, or nothing within 10 m. **Nothing but a bar higher than 6 degrees down.**
13. Faces turned to the eye within 4.6 m of the cab's axis, 16.2 to 19.6 m, apart from bars, rails, posts, piers and the boxes on the deck: 0.
14. Rays 28 to 88 degrees up, every 2 degrees round: every one meets the ceiling.
15. Whips: twenty, highest tip 26.9 m, lowest 22.3.
16. Red lamp: one, 0.5 m across, centre 22.5 m, at u -0.65, v 4.55. Beacon's lens: one, 21.92 to 22.18 m.
17. Base: east roof 3.39 m and its east edge at u 17.65; west roof 3.25; low roof 2.67 at its south edge. Ten panes on the east block, two on the west, one entrance.
18. No level face lies within 0.02 m of another face.
19. Glow: the table of "Night" within 5 percent; bars, floor bands and all other glass 0. `obstruction_light` and `beacon_light` are the only materials that give light by factor.
20. Solved views: the shaft's corners at 16.15 m fall within 3 px of these places. Still 5: (5.13, 5.13) on 987, 409 and (-5.13, 5.13) on 1228, 406. Still 6: 643, 390 and 845, 377.
21. The manifest passes `python src-tauri/resources/check_scenery.py --strict scenery/KMRY`: version 1.0.0, one id in `replaces`, fourteen in `removes`.
22. **Two tests are proved by breaking them:** end one bar at the sill, and build the cab on the shaft's middle, v 0. Test 10 and test 7 must fail.

## In the app

Order: stills 1 to 4; the tower at 40 m, 300 m, 1 km and 3 km on bearing 22.6; straight down with the model off and on. Each at noon, with the sun under 10 degrees, at dusk and at night, OSM buildings in frame. Terrain flattening on, unless a line says otherwise.

**Gates in the app:**

23. Eye above the model's ground: 18.10 m, within 0.15. If the ground has moved, the height is worked out again as ground + 18.10 - 78.33, reported and written here.
24. View from the cab as in its table; no line at the sill; every bar stands on the deck.
25. Colours as in the pass column of "Materials".
26. Shaft beside the lightest sunlit OSM wall facing the same way: at most 8 L* lighter.
27. Glass bars and piers at 300 m and 1 km: no dashes, no flicker with the camera moved 0.5 and 1 m.
28. Night: salmon L* 6 to 17 with night darkening on; cab L* 5 to 13, C* under 8, and darker than the lit storey; the lamp seen, red, at 1 km from four sides; the beacon on and off twice within 4 s, and dark at noon.
29. No outline of way/151707945 or of the fourteen shows.
30. Ground line, all the way round, flattening on and off: no gap, nothing floating.

**Calibration, measured once and recorded in `docs/modelling/kmry.md`. None of these fails the model:**

- The ground at the axis, at u, v (16, -7), (-10.5, 4.5) and (0, 15), flattening on and off, against the table above.
- The eye with flattening off, expected 4.21 m, and one still of what the controller then sees.
- The factor from base colour to screen for salmon, cream and pale metal in sun and in shade.
- The still beside the 2020 photo at the whips: how many pixels each tip is off.
- How the bare ground of the removed hangars looks from the cab, for the brief of the new terminal.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Eye height and cab floor: no source gives them | Eye 18.1 m; no floor is modelled |
| South and west sides of the shaft close up | As the north side, without vents |
| Red lamp: steady or flashing | Steady |
| Beacon's shape today | Two red drums and a pale lens |
| Which storeys are lit today; the newest night view is of 2015 | Top storey on four corners, one more on the north-east |
| South and west walls of the base building | Windows as the north wall but dark, one entrance under the low roof |
| Whips: which side of the roof | As the table |
| Aerial mast's lattice | Square, as given |

Nothing here stops the build. A later photo changes a colour, a lamp, a window or a whip, not the outline.
