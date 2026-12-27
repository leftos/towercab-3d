# Brief: KRNO control tower and base building

Issue TC3D-690 (Model KRNO: control tower). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the [KRNO dossier](../dossiers/krno.md). Read [the modelling guide](../README.md) and the lessons from [KSJC](../ksjc.md#control-tower), [KSMF](../ksmf.md#control-tower) and [KOAK](../koak.md#control-tower) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is measured for this brief from the laser scans, a solved photo or the running app. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No logo, no lettering, no flag, no sign, no light mast, no company name.
- This item is the tower, its base building with the link between them, and one OSM outline of a building that is gone. Terminal, concourses and hotel are later items.
- **The tower as it stands in December 2026.** Newest view: the live camera's frame of 26 December 2026.

| | |
|---|---|
| Script | `scripts/scenery/krno/tower.py`, started from `scripts/scenery/ksjc/tower.py`: a square shaft, an eight-sided cab, a base building beside it |
| Output in `scenery/KRNO/` | `tower.glb`, `role: tower`, `manifest.json` at version **1.0.0**, the airport's first, and `card.webp` |
| Origin, at ground level | The shaft's axis, 39.499343, -119.762855 (L) |
| Real ground there | 1341.78 m elevation (L) |
| Blender +X is **u**, bearing | 89, toward the base building |
| Blender +Y is **v**, bearing | 359 |
| Manifest `rotation`, and the axis for `views.at` | 89 |
| The eye | On the axis, u 0, v 0, at **54.9 m** |

Heights are metres above the tower's ground. The faces are named **east** (+u), **north** (+v), **west** (-u) and **south** (-v).

**Helpers.** From `common/mesh.py`: `Solid`, `box`, `extrude`, `prism`, `ball`, `inset`, `ground_shade`, `normalised`, `to_object`. All of `glb.py`, `manifest.py` and `views.py`, `textures.py` for the images, and `standard`, `flicker`, `hidden_levels`, `Probe`, `Look`, `lightness` and `farthest` from `measure.py`.

From KSMF's script take `bar`, `build_bars` and `measure_bars` (one bar for the eye made of three boxes), and `pixel` and `measure_photos`. KSJC runs its bars straight down a leaning wall; that does not work here, since the wall under this glass is a shelf that slopes outward.

## Rulings

| Point | Ruling and reason |
|---|---|
| Eye height | **54.9 m** above the ground: cab floor 53.3 m (P) and 1.52 m to the eye |
| Manifest | **`heightAboveGround` 54.9 and `height` 51.8**, not the dossier's 50.9. The app draws the ground 0.83 m higher than it is, and 50.9 would put the eye under the sill (D) |
| Shelf round the cab's foot | **Steeper than the real one:** its outer edge is 0.2 m lower. The real slope of 11 degrees lies in the plane of the eye and would draw a white line round the whole view (D) |
| Window bars | **Each bar runs from the ceiling down to the walkway's deck,** behind the shelf. The shelf is not drawn from inside, so a bar that stopped at the sill would hang in mid-air |
| Panes | **Two on each long side, one on each short side,** twelve in all. The dossier counted three on a long side: its outermost post is the next corner (D) |
| Screen on the base roof | **Top 8.75 m, not 7.3.** The 7.3 is the platform inside it (D) |
| Red lamps | **Two, steady,** 1.5 m apart, as in the recording of November 2026. One ball for the pair, as at KSTS, would be wrong: these are seen as two |
| Beacon | **Flashes white, 24 times a minute.** The real one shows white and green in turn; the app flashes one colour. Chosen |
| Windows of the base building | **Dark at night.** No source shows them. Chosen |
| Gone building | **way/1053384799 goes into `removes`.** The dossier lists none; this one was found for the brief (D) |

## What a controller and a pilot notice

| Camera | What decides the look |
|---|---|
| **In the cab** | Clear glass, twelve dark bars, then the parapet of the walkway from 10 to 13 degrees down. Everything beyond is runways |
| **Same field** | A plain tan post under a head in two steps: tan box between two red-brown flares, then a small dark cab under a third flare with a white rim |
| **On the approach, 1 km and more** | A tall slim post, 59 m, with a wide head and four thin whips, alone on the east side of the field |

## Five things that must be right

1. **A straight, plain shaft** with narrow cut corners, 9.9 m wide, from the ground to 41.4 m.
2. **Two brown flares that lean outward,** one under the box and one over it, each at its own slope.
3. **A cab clearly narrower than the box,** set back 2.2 m behind the parapet.
4. **Glass that leans out by 13 degrees,** with the brown band above it going on in the same slope.
5. **The head's stripes in order:** tan, brown, tan, brown, white, dark glass, brown, thin dark line, thin white rim.

# The tower

## Levels

Every level is a square with cut corners. **a** is the distance from the axis to the middle of a long side. **k** is half the length of that side, so the corners are at (a, k) and (k, a) with every sign.

| Height | a | k | What | Basis |
|---|---|---|---|---|
| 59.0 m | 5.55 | 2.95 | Roof rim, outer edge | L |
| 59.0 m | 5.05 | 2.68 | Roof rim, inner edge | L |
| 58.1 m | 4.80 | 2.55 | Roof deck, outer edge | L |
| 58.0 m | 0 | 0 | Roof deck, middle | L |
| 58.7 m | 5.51 | 2.95 | Foot of the white rim, head of the dark line | D |
| 58.35 m | 5.45 | 2.95 | Foot of the dark line, head of the brown band | M, D |
| 56.4 m | 5.00 | 2.78 | Glass head, foot of the brown band | M |
| 54.25 m | 4.50 | 2.50 | Glass foot, inner edge of the shelf | M |
| 53.65 m | 5.60 | 3.70 | Shelf, outer edge | a L, height S |
| 52.50 m | 5.60 | 3.70 | Foot of the shelf's wall, inner edge of the walkway's deck | L |
| 52.55 m | 6.10 | 4.65 | Walkway's deck, outer edge | L, a S |
| 53.45 m | 6.50 | 5.10 | Parapet, inner edge | L |
| 53.45 m | 6.75 | 5.35 | Parapet, outer edge | L, M |
| 53.35 m | 6.73 | 5.33 | Foot of the white coping | D |
| 50.8 m | 6.25 | 4.95 | Foot of the middle brown band, top of the tan box | D |
| 44.45 m | 6.25 | 4.95 | Foot of the box, head of the lower brown band | D |
| 41.4 m | 4.95 | 3.75 | Foot of the lower brown band, top of the shaft | D |
| Ground, and 3 m down as the skirt | 4.95 | 3.75 | Shaft | L |

- **From the skirt to the roof deck it is one closed shape, with no floor or cap inside.** Hard edges everywhere.
- Heights are good to 0.15 m, plan to 0.15 m. Two solved photos fit these levels, one from the south with 0.7 pixels and one from the north-north-west within 2.
- The dossier's box and shaft top were 0.1 to 0.2 m lower: 44.3, 50.7 and 41.2 m. Both photos show them higher.
- **Glass and shelf share their eight points at the sill.** No ledge, lip or gap.
- **The parapet's inner face leans,** and the deck begins 0.65 m behind its outer face. At KSJC a deck 0.29 m behind a fascia was drawn through it as a line.
- **Ceiling:** the dark underside of a closed slab. Edge at 56.50 m, a 4.42, k 2.46. It rises to 56.62 m at a 2.0, k 1.11, and to a point at 56.68. The slab's top is at 56.80 (S).
- **Glass head's k** is 2.78, 0.08 m more than measured, so that each corner bar keeps one bearing from the eye.

## Window bars

- **Twelve:** one on each of the eight corners, 0.20 m wide, and one in the middle of each long side, 0.15 m wide (D within 0.1 m). All 0.10 m deep (S), closed boxes in `bar_dark`. Both photos show them dark.
- **Bearings from the eye:** 359, 28, 60, 89, 118, 150, 179, 208, 240, 269, 298 and 330.
- **Each is three boxes that read as one line,** as at KSMF. The first lies on the glass, 0.03 m proud. The second leads from the glass head in to the ceiling's edge. The third leads from the sill down and outward to the walkway.
- **The third box lies wholly inside the shelf's wedge.** Its inner end starts at the sill 0.03 m behind the glass foot, and its foot is 0.10 m behind the shelf's wall, at a 5.50 and 52.45 m, 0.05 m under the deck. In between it runs straight, 61 degrees steep, and falls away from the shelf at once.
- Aim all three from u 0, v 0, 54.9 m. Give their inner faces one level normal toward the axis. Make the nearer box narrower by the same part, and cut every hidden end on the slant.
- **From outside nothing of the second and third box shows.**

## On shaft and box

All are flush cells. Places are good to 0.15 m. The east face was seen in no photo close up: build it plain (S).

| Part | Along the face | Height | Basis |
|---|---|---|---|
| Louvre, box, south | u 1.55 to 3.40 | 48.2 to 49.9 m | D |
| Tall slot, box, south | u -3.90 to -3.40 | 46.3 to 47.3 m | D |
| Flat slot, box, south | u -1.95 to -0.70 | 46.3 to 46.9 m | D |
| Slot, box, south-west corner face | 0.50 wide, in its middle | 46.3 to 47.3 m | D |
| Faint plate over it | 0.65 wide, in its middle | 48.7 to 49.35 m | D |
| Plate, box, north | u -2.50 to -0.80, with a dark slot u -2.175 to -1.125 | 46.4 to 46.95 m | D |
| Small plate, box, north | u -1.70 to -0.85 | 48.0 to 48.45 m | D |
| Plate, box, west | v 3.15 to 4.50 | 46.8 to 47.5 m | D |
| Plate, box, west | v 0.80 to 2.65, with a dark slot v 1.11 to 2.29 | 46.5 to 47.05 m | D |
| Louvre, shaft, south | u 2.40 to 3.60 | 24.0 to 25.1 m | D |
| Louvre, shaft, south | u 0.85 to 1.95 | 12.4 to 13.45 m | D |
| Door, shaft, south, over the link's roof | u -0.70 to 0.30 | From the roof to 8.2 m | D |

- Slots and louvre gaps are `dark_gap`; plates are the wall's paint at 0.85; louvres at 0.80 with dark slats drawn at 0.15 m; the door is `brown_band` at 0.7.
- **Joints on the shaft:** level at 5.9, 11.9, 17.9, 23.9, 30.5 and 36.7 m (D within 0.4 m, the lowest S); one upright in the middle of each long side (D south, S elsewhere). The dossier had 17.2, 23.4, 30.4 and 36.2 m.
- **Joints on the box:** one upright in the middle, level at 45.2 and 49.8 m (D south, S elsewhere).

## Roof

| Part | Build | Basis |
|---|---|---|
| Beacon | Post 0.20 m square on the axis from the deck to 59.2 m; lens, eight-sided, 0.70 m across, 59.2 to 59.7; a flat cap 0.05 m over it | Place and top L, D; shape S |
| Red lamps | Two balls 0.5 m across, centres 59.85 m, at u -0.66, v -0.35 and u 0.66, v 0.35, each on a post 0.06 m thick from the deck | D: apart by 1.5 m seen from bearing 331; their depth S |
| Hatch | Box u 0.4 to 1.3, v 1.8 to 2.6, top 58.5 m | L |
| Two small fittings | Posts 0.10 m thick at u -4.7, v 3.5 to 60.3 m and u 1.8, v -4.85 to 59.9 m | L |

**Whips:** square bars 0.06 m thick, foot at 58.15 m inside the rim's wedge. Four.

| u, v | Tip | Basis |
|---|---|---|
| -4.9, -2.5 | 63.7 m | L |
| 5.1, 3.1 | 63.6 m | L |
| -2.7, 5.2 | 63.7 m | L |
| 2.6, -4.85 | 64.0 m | M, about 2010; in neither laser scan |

- The fourth whip stands in the builder's photo only. It is built (S): a thin bar is easily missed by a scan, and it costs nothing if wrong.
- All of this stands over 28 degrees up from the eye, behind the ceiling.

# The base building

Walls run down to -3.0 m.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main block | u 10.85 to 36.95, v -33.45 to 4.90 | Parapet **7.4 m** | L, D |
| Link, west part | u -2.3 to 0.85, from the shaft to v -13.7 | Parapet 7.4 m | D |
| Link, corner | u 0.85 to 4.1, v -13.7 to -7.75 | Parapet 7.4 m | D |
| Link, corridor | u 4.1 to 10.85, v -13.7 to -10.5 | Parapet 7.4 m | D |

- **Parapets** are 0.30 m thick at the top, and their inner faces lean so that the roof begins 0.7 m behind the outer face.
- **Main roof:** 5.95 m at the west and east walls, 6.45 along u 22.5, falling evenly between (D). **Link's roof:** 6.15 m, the corridor's 5.95 (D). Each falls 0.05 m from its edges to its middle.
- **Link and main block are one closed shape.** The link runs 0.03 m into the shaft. The shaft goes on down inside it.
- The dossier had the corner's north wall at v -8.4 and the corridor's at -10.9.

**Walls, from the top:** smooth tan parapet to 5.75 m, a flush dark brown band from 5.75 to 5.45 m, the tan paint at 0.20 (D, December 2026), ribbed panels below it (D).

| Openings | Build | Basis |
|---|---|---|
| Main block, south | Eight windows 1.25 m wide, 0.95 to 2.80 m, starting at u 12.9, 16.6, 19.55, 22.9, 25.8, 28.7, 31.5 and 34.4 | D |
| Link, south | Three windows of the same size, starting at u 0.3, 2.4 and 4.55 | D |
| Every window | Flush cell: dark glass 0.85 m wide and 1.40 m high in a pale frame, a dark line 0.05 m wide round it | D |
| Doors under the awnings | Flush cells in `brown_band` at 0.7, 2.0 m wide on the north and the west, 1.1 m elsewhere, to 2.25 m, straight down into the skirt | S: awnings L, no photo shows the doors |
| Main block, north | Roll-up door u 32.95 to 34.95, to 3.10 m, down into the skirt; louvres u 31.45 to 32.30 and 25.50 to 26.20, 2.55 to 3.45 m; all `dark_gap` | D |
| West and east walls, and the north wall otherwise | Plain | S |

**Awnings,** closed slabs 0.15 m thick. The gabled ones have their ridge square to the wall.

| Where | Along the wall | Out to | Eaves, ridge | Basis |
|---|---|---|---|---|
| Main, north | u 16.1 to 18.9, 21.9 to 24.7, 26.3 to 29.0; from 29.0 to 30.3 flat | v 6.75 | 3.3, 3.65 m | L |
| Main, east | v 1.0 to 3.9, -5.2 to -2.3, -12.8 to -10.0, -29.6 to -26.8 | u 38.65 | 3.3, 3.65 m | L |
| Link, south | u -2.45 to 0.5 | v -15.4 | 3.3, 3.65 m | L |
| Corridor, north | v -10.5 to -8.7 on the main block's west wall | u 8.0 | One slope: 4.0 m at the wall, 3.3 outside | L |
| **Main entrance, west** | v -26.4 to -21.2 | u 6.4 | 3.5, 4.25 m; two posts 0.20 m square at u 7.95, v -25.9 and -21.7 | L, posts M |

- Awnings are red-brown, as the one on the link is in the photo; the entrance is grey (N, F).

**On the main roof:**

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Dark screen, four walls 0.10 m thick | u 11.4 to 31.85, v -12.3 to -0.8, outside | From 7.0 m to **8.75 m**, clear of the roof, open on the north side from u 20.4 to 23.6 | D |
| Platform in it | 0.6 m inside the screen, closed down into the roof | 7.35 m | D |
| Unit | u 12.5 to 18.9, v -5.4 to -2.8 | 8.75 m | D |
| Unit | u 12.5 to 18.9, v -11.0 to -8.3 | 8.75 m | D |
| Unit | u 24.8 to 30.4, v -10.6 to -7.8 | 8.95 m | D |
| Two low units | u 20.4 to 24.75, v -4.5 to -3.0 and -7.3 to -5.9 | 8.15 m | D |
| White ball 1.4 m across, in the opening of the north screen | Centre u 21.2, v -1.0, 9.20 m, on a post 0.10 m thick (post S) | Top 9.90 m | L, D |
| Eight rods 0.06 m thick, on the screen | u 14.1, 18.7, 23.5 and 30.3, at v -12.25, inside the south screen, and -1.2 | 9.8 m | D |
| Roof box | u 16.7 to 18.3, v -0.1 to 2.1 | 7.25 m | D |
| Roof hatch | u 31.5 to 33.1, v -20.6 to -18.2 | 6.95 m | D |

- Under every box the roof falls into a pit, as at KSMF, so that no level face lies hidden behind its walls.

# Left out

| Part | Reason |
|---|---|
| Yard east of the building: wall, sheds, generator, tanks | Separate and under 3 m high; the satellite picture shows them |
| Trees, planting, paths, fences, car park lamps, flagpole | Not on the building, or a flag |
| Shed 15 m north and the car park shelters | Stay as OSM buildings |
| Two small lamps by the cab's foot at night | No fitting is seen by day there. They may be desk lamps behind the glass |
| Slanting marks on the box's south side, cameras, cables, conduits | Under the size test, or too blurred to place |
| Thin aerials near the main roof's east edge, about u 34, v -6 and -8 | Under 0.1 m, unseen in any photo |
| Beacon's turning and its green flash | The app has neither |
| A rail on the walkway | None is seen in any photo; the parapet is the rail |

# Eye height and manifest

## What the app draws there

Measured in the running app for this brief on 26 December 2026 (local time), after its terrain was loaded afresh, at 19 points. Metres above sea level:

| Terrain flattening | At the axis | Round the base building | Within 60 m |
|---|---|---|---|
| On (default) | **1342.61** | 1342.46 to 1342.59 | 1342.33 to 1342.69 |
| Off | **1341.46** | 1341.28 to 1341.48 | 1341.16 to 1341.65 |

- With flattening on, the ground is 0.83 m higher than the real one; with it off, 0.32 m lower. The skirt of 3 m covers every point both ways.

## The app's numbers

The app's own field elevation is 4415 ft, 1345.69 m (`airports.json`).

| Number | Flattening on: eye over the model's ground | Flattening off |
|---|---|---|
| **`heightAboveGround` 54.9,** used once the ground is known | **54.90 m** | **54.90 m** |
| **`height` 51.8,** used until then | 54.88 m | 56.03 m |
| 50.9, the dossier's | 53.98 m, **under the sill** | 55.13 m |

- 51.8 is 1342.61 + 54.9 - 1345.69. Both numbers keep the eye in the glass, 54.25 to 56.4 m, in both cases.
- The eye is then at 1397.5 m elevation, 0.8 m over the real one.

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 39.499343, "lon": -119.762855, "height": 0, "rotation": 89.0 },
  "flashingLight": { "material": "beacon_light", "flashesPerMinute": 24 },
  "replaces": ["way/887026091", "way/887026092"]
}
```

- `cameraPosition`: `{ "lat": 39.499343, "lon": -119.762855, "height": 51.8, "heightAboveGround": 54.9, "heading": 284 }`. The heading looks over both long runways at the terminal, midway between the bars at 269 and 298 (S). Runway 08/26 lies to the south, at 164.
- `removes`: `["way/1053384799"]`.
- Use `install` in `common/manifest.py` with `removes` and `cameraPosition` as its settings. It writes version 1.0.0 by itself. This script owns both settings; the later buildings' scripts leave them alone.
- **The bundled camera for KRNO stands at the old tower** across the field (`tower-positions/KRNO.json`). This scenery's camera comes before it. Leave that file alone.

## OSM buildings

| Id | In the app today (D) | After |
|---|---|---|
| way/887026091 | A grey prism 58 m high as wide as the box, u -8.0 to 5.6 | Hidden |
| way/887026092 | Base building and link with two rows of windows | Hidden |
| **way/1053384799** | An L-shaped block 3 m high, 14 by 11 m, 520 m north of the tower at 39.50397, -119.76422 | Hidden: bare asphalt and gravel in the NAIP photos of 14 June 2022 and 11 June 2024 |

- **No other outline on the airport is of a building that is gone.** All outlines on the field were laid over NAIP 2024 (N), and the large ones over a Sentinel-2 picture of 16 December 2026 (contains modified Copernicus Sentinel data 2026). Every one has its roof.
- **Keep** way/1053351727 (shed), 1053351729, 1053351737 and 1053351738, the old tower way/887355508, and the terminal and concourses.
- **Expect the satellite picture round the foot:** the tower's shadow to the north-west, and likely its leaning roof. No plate covers either.

## View from inside the cab

Degrees from the horizon, from 54.9 m on the axis:

| Seen | Middle of a long side | Middle of a corner side |
|---|---|---|
| Ceiling edge | 20 up | 18 up |
| Glass head | 17 up | 15 up |
| Glass foot | 8 down | 7 down |
| Parapet, top | 12 to 13 down | 10 down |
| Deck, outer edge | 21 down | 17 down |
| Deck, inner edge | 23 down | 20 down |

- **Right to see:** bars, the parapet's top and inner face, the deck. Nothing but a bar higher than 9 degrees down.
- **Must not be seen between 25 degrees down and 15 up:** the shelf, a line at the sill, any band or wall of the cab, the inside of shaft or box, whips, lamps, beacon.
- Under the deck's inner edge the ground and the base roof show through the undrawn shaft. That is accepted, as at the other towers.
- **The shelf stays unseen up to 55.9 m at the corners' middles and higher elsewhere,** so the check 1 m above the eye passes, and so does the 56.03 m of the table above. Do not make it flatter.

# Materials

Twelve, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `tan_panel` | Shaft, box, base parapets; plates, louvres and the band on the base by vertex colour | `#C0B49C` | 0.85 | 1 |
| `base_ribbed` | Base walls under the dark band | `#AFA28C` | 0.80 | 1 |
| `brown_band` | Three brown bands, awnings, doors | `#8C6A5E` | 0.80 | 1 |
| `white_trim` | Roof rim, coping, window frames of the base, the ball | `#D3D4D2` | 0.75 | 1 |
| `cab_glass` | Cab panes only | `#14191C` at the foot to `#2A3338` at the head | 0.10 | 2 |
| `base_glass` | Glass of the base windows | `#2B3138` | 0.20 | 2 |
| `bar_dark` | Window bars | `#55585A` | 0.85 | 1 |
| `matt_top` | Level tops, by vertex colour | Cab roof, main and link roof `#EBEBE8`; shelf `#D3D4D2`; walkway `#C9C8C3`; units and entrance `#B9BDBF`; platform `#7F858A`; parapet's inner face `#C0B9AC` | 0.90 | 1 |
| `dark_gap` | Ceiling, slots, line under the roof rim, screen, roll-up door and louvres of the base | `#3A3C3E` | 0.90 | 1 |
| `steel` | Whips, posts, rods, fittings | `#7F858A` | 0.85 | 1 |
| `beacon_light` | The beacon's lens, nothing else | `#C3C5C6` | 0.50 | 1 |
| `obstruction_light` | The two red lamps, nothing else | `#C4756F` | 0.50 | 1 |

| Part | Photos | In the app, sun, worked out | Expect |
|---|---|---|---|
| Tan | December 2026, dull: `#A19985`, L* 63, C* 12. About 2010, sun: `#B1A187`, L* 67, C* 16 | L* 55 to 59, C* 13 | L* 52 to 64, C* 9 to 18 |
| Brown | December 2026, dull: `#492B28`, L* 21, C* 16. About 2010, full sun: `#925D31`, L* 44, C* 38 | L* 29 to 33, C* 20 | L* 26 to 40, C* 14 to 30, and 18 L* or more under the tan |
| Base walls | December 2026, dull: `#958B7C`, L* 58, C* 9 | L* 49 to 53, C* 13 | L* 46 to 58, C* 9 to 18 |
| White rim | White in both | L* 65 to 70 | L* 62 to 76 |
| Roofs | NAIP: white, cut off | L* 72 to 78 | Never over 80 |
| Cab glass | Dark | The sky decides | L* 5 to 25 |

- **Worked out with factors of 0.58 and 0.68** and the guide's tone curve: the two ends that earlier towers measured.
- **Why the brown is greyer than the dossier's `#6E3F2A`.** The app's curve darkens and strengthens dark warm paint: that one would show as L* 19 to 21 and C* 33 to 35, a glowing red-brown darker than any sunlit photo.
- **Tan and brown are over the neutral limit of C* 8 by source:** two dated photos each.
- **Judge colour in the app only,** and change only the base that misses.

## Images

- **Five at most:** a tan tile, colour, 512 px; a relief tile for `base_ribbed`, 512 px; one trim sheet, colour and glow, 1024 px. That makes four; a relief for the tan tile is allowed, not asked for.
- **Tan tile:** one field of the shaft, a level joint at its foot and an upright joint at one edge, soft mottling of 1 L*. Cut the faces at the real joints and lay one tile on each field. A joint is 0.92 of the wall and 0.03 m wide.
- **Relief tile:** sixteen ribs, 6.4 m wide, each 0.4 m (F) and 0.02 m deep (S). Sixteen halve evenly as the app shrinks the image. Strength at most 0.4.
- **Trim sheet:** cab ramp, base windows, louvre slats, the north slot, plain spots with gutters in their own colour.
- **Weathering:** faint upright streaks under the coping and the louvres, 3 L* at most.
- Contact darkening as in the guide's section 8 on every wall that meets the ground, and 0.85 fading over 0.5 m where the shaft meets the link's roof. Glass, lamps and beacon take none. Tangents wherever there is a normal map.

# Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image.

| Part | Light | Basis |
|---|---|---|
| Cab glass | (0.044, 0.041, 0.038), `#3B3937`, at the foot to (0.030, 0.028, 0.026), `#302F2D`, at the head; bars 0 | Look guide; dark on 14 November 2026 |
| Two red lamps | (1.0, 0.05, 0.02), steady | Recording of 14 November 2026 |
| Beacon's lens | (1.0, 1.0, 0.95), 24 flashes a minute through `flashingLight` | The same: one flash about every 2.5 s, white and green in turn |
| Dark slot in the north face of the box | 0.40 neutral, (0.40, 0.336, 0.256), `#AA9D8A` | The same |
| Everything else, base windows and doors included | 0 | Shaft dark on that date; the base S |

- **By day** nothing gives light. No wall is painted lit, and brown and tan must not glow.
- The beacon's green is left out, since a model flashes one material in one colour. The app lights it for half of each period.

# Building and judging

## Budget

| Part | Triangles, about |
|---|---|
| Shaft, flares, box, parapet, cab, bars, ceiling | 1,800 |
| Roof, lamps, beacon, whips | 900 |
| Base building, link, windows, awnings | 1,800 |
| Screen, plant, rods | 500 |

**Aim for 5,000; the limit is 60,000. The GLB stays under 5 MB, aim 1. Twelve materials, at most five images, none over 1024 px.**

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Block-out | Every level, base masses, screen. One grey | Stills 5, 6, 10, 11 |
| 2. Detail | Bars, ceiling, openings, awnings, plant, roof | Stills 1 to 7, 9 |
| 3. Materials and night | Images, colours, glow, lamps, beacon | All stills |
| 4. In the app | Install, measure ground and eye | "In the app" |

## Stills

**Solved** cameras go into `views.photo` as given: eye in the model's metres, yaw anticlockwise from +X. The pictures lie in `X:/dev/towercab-3d.wt/_kept/krno/dossier/` (read only): `ph/20_airtrafic.jpg` and `vid/dvr/137_3298514.jpg`. The second cannot be fetched again.

| Still | Camera | Compare with |
|---|---|---|
| **1 to 4. From the cab** | Eye 0, 0, 54.9; bearings 284, 344, 44 and 164; 10 degrees down, 60 wide. Day, dusk and night | "View from inside the cab" |
| **5. The builder's photo** | Solved: eye -61.48, -251.09, 53.98; yaw 76.771, pitch -4.661, roll -0.524; focal 1617.5 px on 1200 by 767; crop 540, 180, 940, 660, drawn three times as large. Sun on bearing 110, 40 up | Photo of about 2010. **The main view:** outline, bands, cab, base building |
| 6. The live camera | Solved: eye -1407.59, 2563.71, 103.05; yaw -62.371, pitch -1.753, roll 0; focal 30382 px on 1920 by 1080; crop 240, 20, 480, 560, drawn four times as large. Overcast | Frame of 26 December 2026, 11:21. Its caption hides the left half of the cab |
| **7. 300 m by day** | Bearing 262, 300 m, 5 m high, 22 degrees wide, aimed at 33 m; and from bearing 340, 30 m high, since a hangar stands in the way | The tower from the taxiway, and its shaded side |
| **8. Dusk and night** | Bearing 262, 300 m, and bearing 331, 1 km, 40 m high, 10 degrees wide | Dark cab, two red lamps, the beacon on and off, the slot |
| **9. Close up** | Bearing 215, 60 m, 1.7 m high, aimed at 18 m, 60 wide; and the head from bearing 215, 45 m, 60 m high, aimed at 52 m, 35 wide | Joints, windows, awnings; bands, shelf, bars |
| 10. Plan | Straight down, 80 m wide, centre u 16, v -14 | The base tables, NAIP of 2024 |
| 11. Across the field | 3 km on bearings 262 and 331, 10 m high, as a silhouette | Slim post, two-step head |
| **12. The card picture** | From the app: bearing 215, 155 m, 40 m high, aimed at 31 m, 45 degrees wide, 14:30, no clouds; **640 by 360**, lossy WebP at quality 85, at most 150 KB | Whole tower with whips and base building. Move back before cutting anything off |

- **Both cameras were solved for this brief** and hold on the tower and its base only. The dossier's rounded angles miss the tower by about 50 pixels in the live camera's frame.
- In Blender dusk is the sun 5 degrees high on bearing 240. In the app it is the sun 3 to 6 degrees under the horizon.
- Still 5 in the app: bearing 192.8 from the tower, 258.5 m, 54 m above its ground, without the roll.
- **For the owner, from the app:** stills 1 to 4, 5, 7, 8, 9 and 12. The others are the reviewer's.
- **To judge:** in 1 to 4 nothing but bars, parapet and deck, and every bar standing on the deck; in 5 the outline within 2 pixels of the photo's; in 7 an outline that finds the eye before the brown does; in 8 a cab darker than the slot under it.

## Gates

A failed gate stops the installation. On the GLB read back from disk, beside `measure.standard`, `flicker` and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; F and S parts within 0.25 m.

1. Triangles at most 60,000; GLB at most 5 MB; at most 5 images; largest side 1024 px; 12 materials.
2. Double-sided, not opaque, open edges, inward shapes: 0 of each.
3. Height from -3.0 to near 64.0 m. In plan near u -6.75 to 38.65 and v -33.45 to 6.75.
4. Shaft at 10, 25 and 40 m, both ways: 9.90 m, alike within 0.01 m. Corner sides: 6.15 m from the axis.
5. Box at 47.5 m: 12.50 m both ways. Flares: a 4.95 at 41.4 m to 6.25 at 44.45, and 6.25 at 50.8 to 6.73 at 53.35.
6. Parapet 53.45 m, outer edge a 6.75; deck 52.55 at a 6.10; no level face within 0.6 m behind the parapet's outer face, its own top apart.
7. Glass: a 4.50 at 54.25 m and 5.00 at 56.4; the brown band above lies in the glass's plane within 0.03 m. Twelve panes, each flat.
8. Roof rim 59.0 m at a 5.55; dark line 58.35 to 58.7; roof deck 58.1 at a 4.80; ceiling's edge 56.50 at a 4.42.
9. The long sides look along bearings 89, 179, 269 and 359 with `rotation` 89, within 0.5 degrees.
10. **Twelve bars. Each is met by a ray from the eye at 9, 15 and 20 degrees down, level, and 10 and 16 up, and each ends within 0.06 m of the deck's top, 0.05 to 0.15 m behind the shelf's wall.** No gap over 0.01 m along any of them, up to the ceiling's edge.
11. Rays every 2 degrees round, 6 below to 14 above the horizon from 54.9 m, and 6 below to 6 above from 55.9 m: only bars, or nothing within 10 m. From 55.9 m the ceiling's edge is 8 degrees up, and that is right.
12. The same from 54.9 m, 6 to 25 below: only bars, parapet or deck, or nothing within 10 m. **Nothing but a bar higher than 9 degrees down.**
13. Faces of the shelf turned to an eye at 54.9, 55.9 or 56.03 m on the axis: 0.
14. Rays 21 to 88 degrees up, every 2 degrees round: every one meets the ceiling.
15. Whips: four, tips 63.6 to 64.0 m, each foot inside the rim's wedge.
16. Red lamps: two, 0.5 m across, centres 59.85 m, 1.5 m apart. Beacon's lens: one, on the axis, 59.2 to 59.7 m.
17. Base: parapet 7.4 m; walls at u 36.95, v -33.45 and v 4.90; link's walls at u -2.3 and v -13.7; roof 6.45 m at u 22.5, v -22. Screen 8.75 m, its foot 7.0 m, open from u 20.4 to 23.6; ball's top 9.90 m. Eleven windows, ten awnings; roll-up door and two louvres on the north wall.
18. No two faces of different shapes in one plane within 0.02 m.
19. Glow: the table of "Night" within 5 percent; bars, base windows and doors 0. `obstruction_light` and `beacon_light` are the only materials that give light by factor.
20. Solved views: these corners fall within 2 pixels. Still 5: box foot 592.9, 313.3 and 654.4, 312.1; rim 575.4, 220.4 and 652.1, 219.3; main block 746.1, 576.9 and 914.9, 567.2. Still 6: box foot 274.0, 219.4 and 437.4, 218.8; parapet 443.9, 125.3; roof rim 421.0, 68.0.
21. The manifest passes `python src-tauri/resources/check_scenery.py --strict scenery/KRNO`: version 1.0.0, two ids in `replaces`, one in `removes`, both camera heights.
22. **Two tests are proved by breaking them:** end one bar at the sill, and raise the shelf's outer edge to 53.95 m. Gates 10 and 13 must fail.

The corners of gate 20, in order. Still 5: (-4.95, -6.25, 44.45), (4.95, -6.25, 44.45), (-5.55, 2.95, 59), (5.55, -2.95, 59), (10.9, -33.45, 7.4), (36.9, -33.45, 7.4). Still 6: (6.25, 4.95, 44.45), (-6.25, -4.95, 44.45), (-6.75, -5.35, 53.45), (-5.55, -2.95, 59).

## In the app

Order: stills 1 to 4; the tower at 40 m, 300 m, 1 km and 3 km on bearing 262; still 9; straight down with the model off and on. Each at noon, with the sun under 10 degrees, at dusk and at night, OSM buildings in frame. Terrain flattening on, unless a line says otherwise.

**Gates:**

23. Eye above the model's ground 54.90 m, within 0.05, flattening on and off. At `height` alone it lies between 54.4 and 56.3 m both ways; if the ground has moved, `height` is worked out again, reported and written here.
24. View from the cab as in its table, flattening on and off; no line at the sill; every bar stands on the deck.
25. No gap and no floating edge at the foot, all the way round, flattening on and off.
26. Neither OSM outline of the tower shows, nor way/1053384799. The shed and the shelters stand.
27. Parapet, coping, roof rim and base parapet at 300 m and 1 km, from 5 and from 40 m up, two stills 0.5 m apart: no lines or dashes. Whips and rods are exempt.
28. By day nothing glows. At night both red lamps are seen at 1 km from four sides, and the beacon goes on four times in 10 s, 2.5 s apart within 0.1 s, lit for half of each period. It is timed from its lamp's light in the running app, not from stills.

**Calibration, measured once and recorded in `docs/modelling/krno.md`.** One outside its range changes that paint or number once, is measured again, and is then recorded as it stands:

- The ground at the axis: 1342.61 m with flattening on, 1341.46 m with it off.
- The colours of the table under "Materials", in sun and in shade, in one load of the app.
- Shaft beside the lightest sunlit OSM wall facing the same way: at most 8 L* lighter.
- Night: tan L* 8 to 17 with night darkening on; cab L* 5 to 13, C* under 8.
- Half the laser returns on walls, decks and roofs within 0.10 m of the model, the shelf apart. The cuts are `lidar/twr.npz` and `twr23.npz` in the kept dossier folder.
- Outline against stills 5 and 6: the largest miss in pixels, and where.
- What the satellite picture shows round the foot with the OSM buildings hidden.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| East face of shaft and box | Plain, with the south side's joints |
| Panes on the north, west and east sides of the cab | As on the south |
| Fourth whip | Built |
| Red lamps' places in depth | Square to the line of sight of the camera that saw them |
| Doors and walls under the awnings | One door each |
| Lights of the base building | None |
| Beacon's shape | Eight-sided lens on a post |
| Colour of the walkway and of the parapet's inner face | Pale grey and a greyed tan, so that it stays under C* 7 at night |

Nothing here stops the build. A later photo changes a colour, a lamp, a window or a door, not the outline.
