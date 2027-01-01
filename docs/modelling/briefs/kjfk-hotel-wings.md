# Brief: TWA Hotel, Saarinen Wing and Hughes Wing

Issue TC3D-470 (Model KJFK scenery). The two curved hotel blocks behind the Flight Center. What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Hotel wings" section of the KJFK dossier](../dossiers/kjfk.md#hotel-wings). Where a number here differs from the dossier, this brief wins.

- **Build:** `scripts/scenery/kjfk/hotel_wings.py`, giving one `scenery/KJFK/hotel-wings.glb` with both wings. The same modeller run builds the [Constellation](kjfk-constellation.md) after it: two plain jobs, two scripts, two GLBs.
- **Origin and axis:** the Flight Center's: **40.645819, -73.777588** for the app, +X is **u**, bearing **84.8**, +Y is **v**, north. Manifest `rotation` 84.8. Heights **h** over its forecourt, 3.8 m NAVD88.
- **Basis letters:** **O** OSM. **A** NAIP of 2022 and 2024 with the lean taken off, 0.7 m. **P** published. **M** read off a photo, 0.4 m. **S** settled here: build it as given, judged on the stills.
- **The O and A places below are moved onto the scan's frame,** 0.7 m south and 0.2 m east of where OSM has them, as the head house and the tubes show it ([datum](../dossiers/kjfk.md#datum)). So the links meet the tubes. Do not read them from OSM again without that.
- **No scan shows these wings finished,** so no figure here is better than 0.5 m.
- **Owner's ruling:** the height, **23.8 m**, comes from New York City's open building data, with credit to the city. Both wings get it.
- **Exterior only.** No lettering: the letters on the bar's roof and the red stair signs are left out.

## Four things that must be right

1. **Two dark, flat, curved glass walls** holding the white roof between them.
2. **Pale fluted end walls** standing a little proud of the glass, like bookends.
3. **The south roof:** plant, a red bar, a pool, a white block, in that order from the west.
4. **They stay quiet.** Beside the shells they are background: no strong grid, no bright pane.

## Blocks

| | Saarinen Wing, north | Hughes Wing, south | Basis |
|---|---|---|---|
| Inner front, arc: centre u, v; radius | -46.2, 0.55; 85.9 | -39.5, -3.2; 84.5 | O, 0.3 m; 0.1 m moved for the depth |
| Outer front, arc | -46.4, 0.0; 102.9 | -39.3, -3.7; 100.3 | O, 0.4 m; 0.1 m moved for the depth |
| West corners, inner; outer | -44.55, 86.3; -44.0, 102.9 | -29.9, -87.1; -27.6, -103.2 | O |
| East corners, inner; outer | 27.5, 45.4; 41.6, 53.4 | 29.7, -51.5; 42.0, -62.8 | O |
| Depth, half-way along | 16.43 | 16.36 | O, A |
| Panes along the inner; outer front | 65; 78 | 54; 63 | from P, 1.32 m each |
| Link to the tube, plan | 35.4, 49.9; 37.3, 46.8; 40.5, 48.7; 38.6, 51.7 | 39.4, -60.4; 41.3, -58.3; 38.6, -55.9; 36.8, -58.0 | O |
| Link, height | 5.0, plain dark panel, level top | the same | S |

- **Fronts** are smooth arcs in steps of two panes, shaded flat pane by pane.
- **End walls,** four: 0.8 m thick (M), 1.0 m past the glass at each end (A), from the skirt to 23.8 m, square to nothing: along the line between the two corners. Each has one level joint at h 11.9 (M) and upright flutes every 0.20 m, in the normal map and base colour only.
- **Roof** at 23.0 m, matt. The glass runs on as a parapet to 23.8 m, 0.3 m thick, its inner face leaning in. The deck begins 0.6 m behind the glass, falls 0.20 m between there and 1.5 m behind it, steeply enough that no dashes show through the glass, then falls gently to 22.78 m in the middle.
- **Skirt** 5 m.

## Glass fronts

| From h | To h | What |
|---|---|---|
| -5.0 | 1.05 | Plain `plinth` |
| 1.05 | 21.7 | **Seven rows,** each 2.95 m |
| 21.7 | 23.8 | **One short row** along the edge |

- **Eight rows, settled:** seven rows of rooms and a short one above, counted on the November 2020 aerial. The module of 1.32 by 2.95 m is published.
- Upright caps 0.08 m wide in warm pale metal, level joints 0.03 m dark. Both under 0.10 m, so **both go on the glass picture,** without its reflection.
- By day about one pane in five has a pale blind over the top 20 to 60 percent, in groups of two or three as the rooms are, and panes differ by up to 3 L*. Fixed by a seed written in the script.
- No door, canopy or opening is built. The ground-floor doors are flush glass (M).

## Roofs

Places by **s**, the share of the way along the block from its west end, and **d**, metres in from the inner front. Heights over the roof at 23.0 m. All A or M for the place, S for the height unless said.

| North wing | s | d | Height |
|---|---|---|---|
| White box | 0.03 to 0.15 | 2 to 8 | 2.8 |
| White gallery with sixteen dark louvres 1.6 by 1.2 m in its inner side | 0.17 to 0.55 | 2 to 6 | 2.6 |
| Plant yard: six plain grey boxes 3 by 2 by 1.5 m | 0.05 to 0.28 | 9 to 14 | 1.5 |
| Pale box across the block | 0.57 to 0.62 | 3 to 14 | 3.0 |
| Cooling plant: a dark frame with eight round fans in two rows on top | 0.66 to 0.82 | 7 to 14 | 3.5 |
| Five white boxes in a row | 0.66 to 0.92 | 2 to 5.5 | 2.4 |
| White box | 0.88 to 0.95 | 8 to 13 | 3.6 |

| South wing | s | d | Height |
|---|---|---|---|
| Pale screen round the plant yard, 0.2 m thick | 0.03 to 0.26 | 1.5 to 14.5 | 2.2 |
| In it: four grey boxes, two dishes left out | 0.05 to 0.24 | 3 to 13 | 1.5 |
| **Bar,** red roof 0.4 m thick and 0.5 m past its walls | 0.28 to 0.52 | 1.5 to 11 | 3.6 |
| Its outer side: glass from 0.9 to 2.9 m under a white eave | | 11 | |
| Open court in the bar's roof: a pale field flush with the red, about 4.6 by 8.2 m, from 2.5 m inside the bar's west wall and 1.3 m in from its inner wall to over the outer wall | 0.313 to 0.373 | 2.8 to 11 | |
| Bar east of its step, 10.2 m from the west wall, where both long sides stand 2.2 m in: 5.1 m wide against 9.5 | 0.413 to 0.52 | 3.7 to 8.8 | 3.6 |
| **Pool,** 19.2 by 3.6 m (P length), water flush, rim 0.15 m, parallel to the outer front | Middle line along u, v 11.89, -86.07 to 26.83, -74.83 | | 0.9 |
| Pool deck round it, white | 0.52 to 0.77 | 1 to 15.35 | 0.75 |
| White block at the east end | 0.79 to 0.98 | 1.5 to 14.5 | 3.1 |
| Higher part of it | 0.90 to 0.97 | 8 to 14 | 4.6 (M) |

- Boxes under 1 m, ladders, rails, loungers, umbrellas, floodlights, dishes and the thin mast are left out.
- **Hidden levels:** every box top is matt and falls 0.05 m per metre toward the block's middle.

## Ids and the manifest

```json
{
  "id": "hotel-wings",
  "modelFile": "hotel-wings.glb",
  "scale": 1,
  "position": { "lat": 40.645819, "lon": -73.777588, "height": 0, "rotation": 84.8 },
  "replaces": ["way/736809349", "way/736827874"]
}
```

- Neither id covers anything else. **relation/9077350 is the Flight Center's to settle,** never this script's.
- **One GLB:** the wings share one ground, one material set and one night. If it fails to load, both OSM blocks come back.
- **Credit,** in `CREDITS.md` with the install: "Height of the TWA Hotel's wings: building footprints of the City of New York, NYC Open Data."

## Materials

Nine, opaque, single-sided, metallic 0.

| Material | Used on | Base | Roughness | Reflection | In the app |
|---|---|---|---|---|---|
| `hotel_glass` | Fronts, bar windows | `#2B3138`; caps `#8A7A6B`, joints `#1A1C1E`, blinds `#4B4844` | 0.12 | `specularFactor` 0.3, `specularColorFactor` 8 | L* 12 to 32 within 300 m; from 1 km never over 45 |
| `end_wall` | Four end walls | `#D2CEC5` | 0.85 | 1 | Sun L* 58 to 70, C* 2 to 7 |
| `roof_pale` | Decks | `#C3C2BD` | 0.90 | 1 | L* 52 to 68 |
| `box_white` | White boxes, eaves, screen | `#DDDDD9` | 0.88 | 1 | L* 60 to 76 |
| `plant_grey` | Plant | `#9A9EA1` | 0.70 | 1 | L* 36 to 52 |
| `bar_red` | Bar roof and its walls | `#A0545F` | 0.85 | `specularFactor` 0.3 | L* 22 to 33, C* 30 to 42 |
| `pool_water` | Pool | `#6FB3BD` | 0.20 | `specularFactor` 0.5, `specularColorFactor` 4 | L* 45 to 65, C* under 28 |
| `plinth` | Plinth, links | `#6A6D6E` | 0.80 | 1 | L* 24 to 36 |
| `dark_gap` | Louvres, fans | `#3A3C3E` | 0.90 | 1 | under 25 |

- **The red** read `#722331`, L* 27, C* 37, in sun in November 2020. No other surface borrows it.
- **Images, four at most:** one glass sheet, base with the reflection mask and glow, 2048 px, holding 24 panes by 8 rows so that no two neighbouring bays repeat; one flute tile, base and normal, 512 px.

## Night

| Part | Light, linear before the app's 0.65 |
|---|---|
| Rooms | About 15 percent of the rooms (April 2023), each two or three panes wide and one row high, 0.50 warm, the curtain side at half; spread by the seed, never two above each other |
| All other panes | 0 |
| Bar windows | 0.55 warm, even |
| Pool, roofs, end walls, caps | 0. The end walls catch street light in the photo; that is not theirs |

**It must stay under the Flight Center:** its lit panes at most 3 L* over the side windows of the shells in one still.

## Triangles

Aim for 12,000, limit 30,000: fronts 4,000, end walls 200, roofs 7,000. GLB under 3 MB. **Floats free:** none.

**By distance:** at 40 m caps, flutes and joints read; at 300 m rows and blinds; at 1 km a dark curved band, two pale ends and the red spot; at 3 km the band alone.

## Stills

| View | Camera | Compare with |
|---|---|---|
| 1. South-west, high | Bearing 215, 900 m, 220 m high, 8 degrees | 20 November 2025, `air25d.jpg`: both end walls, red bar |
| 2. South, high | Bearing 160, 500 m, 330 m high, 18 degrees | 16 November 2020, `t5full.jpg`: roofs, rows |
| 3. North wing's east end, from the apron | Eye 44, 8, 1.7; target 30, 50, 14; 60 degrees | 13 December 2025, `d25_62.jpg` for caps and end wall |
| 4. Hughes Wing's west end at night | Eye -75, -110, 1.7; target -10, -92, 14; 60 degrees | 20 April 2023, `nt11full.jpg`: flutes, lit rooms, bar |
| 5. Plan | Straight down, 230 m wide | The tables |
| 6. From the cab | Eye -346.5, -336.7, 90.1; target 0, -40, 15; 60 and 15 degrees, day and night | The Hughes Wing's outer front, south roof, north wing behind the shells |

Cameras are estimates: judge shape, not overlay. **In the app:** views 1, 2, 4 and 6, 40 m, 300 m, 1 km and 3 km on bearing 215, straight down with the model on and off; noon, sun under 10 degrees, night; OSM buildings in frame.

## Gates

On the GLB read back from disk, beside `measure.standard`, `flicker` and `hidden_levels`.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | 30,000; 3 MB; 4; 2048 px; 9 |
| Double-sided, not opaque, open edges, inward shapes, missing tangents | 0 |
| Height of parapet and end walls; highest box | 23.8; 27.6 (4.6 over the roof) |
| Foot | -5.0 |
| Level rays at h 12 through both arcs of each wing at s 0.25, 0.5 and 0.75 | On the arc within 0.15 m; glass both sides |
| Depth at s 0.5, north and south | 16.43 and 16.36, within 0.05 |
| End walls | 4; each about 1.0 m past the glass both ways |
| Rows; panes on the four fronts | 8; 65, 78, 54, 63 |
| Row joints, h | 1.05, 4.0, 6.95, 9.9, 12.85, 15.8, 18.75, 21.7 |
| Pool | 19.2 by 3.6 m, `pool_water` |
| Nearest distance to the Flight Center's GLB, links and tubes apart | Over 3 m; no two faces in one plane |
| Lit share of panes; glow on caps, end walls, roofs | 12 to 18 percent; 0 |
| Letters or numbers in any image | None |

**In the app:** colours as in the table; no moving pattern on the fronts when the camera moves 1 m at 1 km; no dashes along the parapets from the cab; no OSM block showing through; no gap at the foot.

**Prove by breaking:** the short row left out; one end wall flush with the glass; the south wing mirrored from the north one; every room lit. Each must fail its gate.

## UNCONFIRMED, and what is built

| Item | Build |
|---|---|
| North wing's height | 23.8 m, as the south one; equal by eye in November 2025 |
| Heights of all roof boxes | As given, 1 m |
| Ground at the wings, lower on their road side | The skirt covers it |
| Links at the tubes | Plain, 5 m |
