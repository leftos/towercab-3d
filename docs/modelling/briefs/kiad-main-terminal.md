# Brief: KIAD Main Terminal, with its two roads

Issue TC3D-469 (Model KIAD scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Main Terminal" chapter of the KIAD dossier](../dossiers/kiad.md#main-terminal). Read [the modelling guide](../README.md) and the lessons on [curved roofs at KDEN](../kden.md#jeppesen-terminal) before the first script. Where a number here differs from the dossier, this brief wins.

- **Build:** `scripts/scenery/kiad/main_terminal.py`, giving `scenery/KIAD/main-terminal.glb`. No `role`.
- **Frame:** the dossier's. **u** is Blender +X, bearing 90.65 (east); **v** is +Y, bearing 0.65 (north); **h** is Z. Manifest `rotation` is 90.65, and so is the axis for `views.at`.
- **Origin: the axis of the old tower,** 38.951985, -77.447816, at apron level, 88.0 m elevation (L, with the datum shift). It lies 86 m south of the roof's middle, on the centre line. [The old tower](kiad-old-tower.md) has the same origin, so the two meet exactly whatever the terrain does.
- **The model is even about u 0,** but for the east block and the ends of the terraces.
- **Basis letters** L, M, P, N, D, F, I are the dossier's. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exterior only.** No logo, seal, lettering, flag, sign or photo texture.
- **There is no choice left in this brief.** What this brief decided is listed under "Rulings".

## Rulings

| Point | Ruling |
|---|---|
| Origin outside the building | Kept, against the guide's "centre of the footprint". The app draws the ground there at 88.0 m with terrain flattening on and 88.15 off; under the roof's middle it would drop 1.1 m with flattening off |
| The two roads | Simple decks from u -195.65 to 195.65, cut off square. No ramps (owner). The real ones are level just that far |
| Canopies | The seven over the arrivals kerb are built. Those beyond the arrivals deck are left out: the app has no lower road, so they would lie on the ground |
| Paved yard on the airside, 1.6 m up | Not built. The app draws the ground level at h 0, so walls run on down to it |
| Sawtooth skylights in that yard | Left out: 0.75 m high, not drawn by the app, and in the aerial picture already |
| East block, not in OSM | Built as one plain block, or the hall's east end would stand 4.75 m in the air |
| Z Gates and Arrivals Building | Stay OSM (orchestrator). Nothing of the planned expansion is built |
| Column repairs, tendered in 2026 | Columns whole, no scaffold |
| Column lean | Two faces with two angles, as below. No single published angle is used |
| Roof stains and flaking of 2020 | Left out: gone in the aerial photo of August 2025 |
| Door boxes on the kerb | One in every second bay (S) |

## What is seen from where

| Camera | What decides the look |
|---|---|
| **The cab,** 1.5 km south, h 93 | The white sheet sagging between two raised edges; two rows of 32 fins; the dark glass band under the south edge, broken by pale columns; the white strip of the corridor |
| **Across the field** | The long wing line, 391 m by 24, tipped up to the north |
| **A flown camera at the kerb** | Leaning columns, the lip, the daylight in the slots, the curved glass between columns |

## Five things that must be right

1. **The hanging curve:** lowest at v 77.3, not in the middle, and the north edge 6.9 m over the south one.
2. **The two edges curl up** into a rounded lip. They are never cut off square.
3. **The columns pierce the roof** and bend over it as fins, 32 a side, 12.19 m apart.
4. **Columns taper and lean outward** on both sides; the glass stands back between them.
5. **A smooth white top.** No ribs, no facets, no joints but three.

## The roof

**Top surface** (L), the same at every u from -195.65 to 195.65. A smooth curve through these points, middle of every chord within 0.03 m:

| v | h | | v | h | | v | h | | v | h |
|---|---|---|---|---|---|---|---|---|---|---|
| 53.20 | 17.40 | | 59.5 | 14.85 | | 81 | 12.87 | | 107 | 18.38 |
| 53.45 | 17.55 | | 61 | 14.52 | | 83 | 12.99 | | 109 | 19.17 |
| 53.80 | 17.30 | | 63 | 14.08 | | 85 | 13.15 | | 111 | 20.00 |
| 54.0 | 16.50 | | 65 | 13.76 | | 87 | 13.38 | | 112.5 | 20.40 |
| 54.5 | 16.10 | | 67 | 13.48 | | 89 | 13.65 | | 113.5 | 20.70 |
| 55.0 | 15.86 | | 69 | 13.24 | | 91 | 13.97 | | 114.5 | 21.15 |
| 55.5 | 15.45 | | 71 | 13.05 | | 93 | 14.35 | | 115.5 | 21.55 |
| 56.5 | 15.10 | | 73 | 12.92 | | 95 | 14.77 | | 116.5 | 22.20 |
| 57.5 | 14.95 | | 75 | 12.83 | | 97 | 15.25 | | 117.5 | 22.90 |
| 58.5 | 14.90 | | 77 | 12.80 | | 99 | 15.78 | | 118.1 | 24.00 |
| | | | 79 | 12.81 | | 101 | 16.35 | | 118.4 | 24.45 |
| | | | | | | 103 | 16.98 | | 118.65 | 24.30 |
| | | | | | | 105 | 17.65 | | | |

- **Fit a smooth curve, do not join the points:** they are rounded, and ripples show in low sun. Within 0.05 m of each, 0.10 m in the two lips.
- **Underside:** 0.65 m under the top, from v 59 to 111 (M).
- **North lip, outside** (M, S between): v, h 111, 19.35; 113, 19.7; 115, 20.3; 116.5, 21.0; 117.6, 21.9; 118.3, 23.0; 118.65, 24.30.
- **South lip, outside** (M, S between): v, h 59, 14.2; 57, 14.0; 55.5, 14.2; 54.3, 14.8; 53.6, 15.6; 53.2, 16.6; 53.2, 17.40.
- **Ends:** an upright edge 0.95 m deep, square to the top (M). The extra 0.30 m runs back to nothing over 2.0 m inward.
- **Three joints** at u -97.5, 0 and 97.5: 0.05 m wide, in the texture, on top, lip and underside.
- **Smooth normals** across the whole curve; a hard edge only at the ends and at the slots.

**Slots:** 64, one at each column, 1.2 m wide, through the shell. North from v 113.0 to 116.9, south from 58.2 to 54.9, the outer end a half circle (M length, S width). Daylight must show through from the kerb.

## Columns and fins

Centres at u = -188.95 + 12.19 k, k 0 to 31, on both sides. All sections lie in the plane of v and h.

| | North, v at h | South, v at h | Basis |
|---|---|---|---|
| Outer face | 113.5 at 19.7; 112.75 at 17; 111.95 at 14; 111.15 at 11; 110.1 at 8; 109.9 from 6.2 to 5.3; 110.1 at 4.75 | 57.8 at 14.0; 58.6 at 11; 59.4 at 8; 59.9 from 6.2 to 5.3; 59.7 at 4.75 | M, 0.35 m; L at the heads |
| Back | 111.1 at 19.3, straight to 104.4 at 4.75 | 59.6 at 13.3, straight to 64.0 at 4.75 | M, 0.35 m |

- **Width in u:** 1.0 m from the fin down to h 8, growing to 1.6 m at 4.75. The back third of the depth narrows evenly to 0.5 m at the back edge.
- **Fin, upper line** (L), north, v, h: 111.9, 20.4; 112.2, 21.6; 112.7, 22.3; 113.2, 22.85; 113.7, 23.25; 114.7, 23.95; 115.7, 24.35; 116.7, 24.57; 117.4, 24.62; 118.1, 24.6. South: 59.8, 14.9; 59.2, 15.7; 58.7, 16.25; 58.2, 16.7; 57.7, 17.05; 57.2, 17.3; 56.2, 17.6; 55.2, 17.72; 54.2, 17.74; 53.6, 17.6.
- **Fin, lower line** (M, S), over the slot: north from the outer face at 113.5, 19.7 by 114.3, 21.6 and 115.4, 22.7 to the lip at 117.6, 23.2; south from 57.8, 14.0 by 57.2, 15.6 and 56.2, 16.4 to the lip at 53.9, 16.7.
- Column and fin are one closed shape, 1.0 m thick, hard edges along the outer face. It ends 0.05 m inside the lip.
- Everything under h 4.75 is hidden in the base; the columns end at 4.70.

## Glass

- **Between the columns,** 31 bays a side: the glass starts at the back edge of each column and curves inward in plan by 0.6 m at mid-bay (M), leaning as the back edges lean, from h 4.75 to the underside. Eight flat strips a bay or more.
- **Its frames** (M): five uprights a bay, evenly spaced, and level bars at h 7.6, 11.25 and 15.05 in the north, 7.6 and 11.1 in the south. A head bar 0.25 m high follows the underside. All are closed boxes 0.12 m wide and 0.15 m deep, half of it proud of the glass.
- **Ends,** u -188.95 and 188.95: one flat wall between the last two columns, from 4.75 to the underside. Uprights every 2.15 m along v, their lean going evenly from the north columns' back edge to the south columns'. Every second one is a pair 0.45 m apart; its lacing is left out. Level bars at 11.25 and 15.05.
- **Door boxes** (S): in bays 2, 4, 6 and so on of the north side, a flat-topped glass box 4.5 m wide, 3.0 m high, out to v 112.0, dark frame 0.15 m wide.
- **Lamps in the soffit:** six in each north and south bay on a line 2.0 m outside the glass, flush discs 0.35 m across (M; six in the photo of 7 September 2023).

## Base, corridor, terraces, roads

| Part | u | v | h | Basis |
|---|---|---|---|---|
| Base block under the hall | -195.65 to 195.65 | 44.4 to 110.0 | top 4.75 | L |
| Terraces, its open south ends | \|u\| 127.6 to 195.65 | 44.4 to the hall's glass | 4.75; an edge band 0.55 m high, and under it a dark wall 0.6 m further in | L, photo of February 2020 |
| Terrace rail | same | v 44.6 | rail at 5.85, posts every 3.0 m, all 0.06 m thick | M |
| Corridor | -127.6 to 127.6 | 44.4 to 57.0 | roof 9.33 at v 44.4, 9.0 at 50, 8.8 at 57 | L |
| Its skylights, three rows | \|u\| 14.5 to 126 | 47.5 to 49.2; 50.4 to 51.8; 52.6 to 53.6 | tops 9.6, 9.35 and 9.05; cut every 12.19 m by a white strip 1.0 m wide | L |
| Middle of the corridor | -13.4 to 13.4 | 44.4 to 57 | goes on with [the old tower's south wing](kiad-old-tower.md#south-wing), the same section, to v 57 | L |
| Departures deck | -195.65 to 195.65 | 110.0 to 134.7 | 4.75 at v 110; 4.67 at 115.9; kerb down to 4.50 at 116.2; 4.19 at 133; kerb 4.35 to 134.3 | L |
| Its parapet | same | 134.3 to 134.7 | 5.35 | L |
| Wall down to the arrivals road | same | 134.7 at the top to 135.4 at the foot | 4.3 to 1.35 | L |
| Canopies, seven | centres -146.4, -97.6, -48.8, 0, 48.8, 97.6, 146.4 | 134.5 to 139.4 | top 4.7 at the wall, 5.08 at the edge, 0.25 m thick; 25.8 m long at the wall, 22.5 at the edge | L, length at the edge S |
| Arrivals deck | -195.65 to 195.65 | 135.4 to 158.4 | 1.35, falling to 1.20 at v 140 and 0.90 at 156.6; kerb 1.04 | L |
| Its parapet | same | 158.0 to 158.4 | 2.05 | L |
| East block | 195.70 to 258.8 | 60.4 to 119.4 | roof 4.75, plain | L |

- **Corridor, south face:** upright dark fascia from 9.33 down to 8.4, glass 5.2 to 8.4 flush, panes 1.75 m, concrete below. Its ends at u -127.6 and 127.6 are plain dark panel.
- **Where models meet:** the corridor's south face ends at u -13.45 and 13.45. The old tower's wing stops at v 44.35, 0.05 m short of this model.
- **Skirt:** 5 m, on every outside wall. The real ground varies by 4.4 m here, but the app levels it.
- Level tops turn 3 cm down toward the outside within their last metre.

## Manifest

```json
{
  "id": "main-terminal",
  "modelFile": "main-terminal.glb",
  "scale": 1,
  "position": { "lat": 38.951985, "lon": -77.447816, "height": 0, "rotation": 90.65 },
  "replaces": ["way/22739577"]
}
```

- That one id takes the roof, the 64 fins and the arrivals entrances with it: the app gives a part its parent's id (read on 30 December 2026).
- **Stay drawn:** way/61113895 (Arrivals Building, against the west end), way/61120913 (Z Gates), way/1023796709 (shed).
- Use `install` in `scripts/scenery/common/manifest.py`. `cameraPosition` stays as the tower's script writes it.

## Materials

Eleven, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `roof_white` | Roof top inside the lips, corridor roof | `#E6E5DF` | 0.90 | 1 |
| `shell_paint` | Lips, underside, end edges | `#E3E1DA` | 0.80 | 1 |
| `column_concrete` | Columns, fins | `#BDB8AE` | 0.90 | 1 |
| `hall_glass` | All hall glass, door boxes | `#1E3034`, to `#2A3338` at the head | 0.15 | 5.5 |
| `frame_dark` | Every bar and frame, terrace rails | `#3A3C3E` | 0.85 | 1 |
| `airside_grey` | Corridor fascia, ends, dark walls under the terraces | `#6A6D6E` | 0.60 | 1 |
| `low_glass` | Corridor glass, skylights (`#7FA09C` by vertex colour on a pale strip) | `#2B3138` | 0.20 | 2 |
| `deck_concrete` | Terraces, road decks, kerbs, east block's top | `#B5B1A8` | 0.90 | 1 |
| `wall_concrete` | Base walls, road walls, parapets | `#BDB8AE` | 0.88 | 1 |
| `canopy_grey` | Canopies | `#8F9498` | 0.90 | 1 |
| `soffit_lamp` | Lamps in the soffit | `#C3C5C6` | 0.60 | 1 |

- **No level white over L* 80** in any still. If the roof passes it, darken `roof_white` alone.
- **Concrete** has a fine tooled grain in the normal map and a level joint every 3.4 m, both faint (photo of 7 September 2023). Columns differ by up to 2 L*.
- Road decks carry lane lines nowhere. Occlusion under the shell goes into vertex colour, not under 0.75.

**Pass in the app,** noon, sunlit: roof L* 66 to 80, C* under 4; lip 62 to 78; columns 55 to 70, C* under 8, at least 5 under the lip; glass 8 to 32 within 300 m and b* under 0; corridor fascia 28 to 45.

## Geometry, texture, left out

- **Geometry:** everything with a size above. **Texture:** joints, tooled grain, corridor panes, skylight ribs.
- **Beyond 300 m** the bars of the glass merge to a tone; **beyond 1.5 km** fins, lips, glass band and white sheet remain. Nothing is modelled that serves only beyond.
- **Left out at every distance:** the hall's inside, the row of small anchor blocks and the small boxes along both edges, lightning rods, gutters, rooftop plant, parked lounges, jet bridges, the covered walkway to the garages, planters, signs, gate numbers, cars, lamp posts, trees, ramps.

## Stages and budget

Three runs, each ending with a GLB that passes `measure.standard`.

| Stage | Builds | Triangles | Views |
|---|---|---|---|
| 1. Masses | Shell with slots, columns and fins, base, corridor, decks; flat colours; manifest | 65,000 | 1, 2, 3, 4, 7 |
| 2. Glass and frames | Bays, ends, door boxes, skylights, canopies | 45,000 | 2, 3, 5 |
| 3. Colour and night | Textures, night light, notes in `docs/modelling/kiad.md` | 0 | All, day and night |

Aim for 110,000 triangles; the limit is 150,000. GLB at most 5 MB, aim 4. Five images: concrete tile, base and normal, 1024 px, wrapping both ways; one trim sheet, base, normal and glow, at most 2048 px.

## Night

Linear values. Emissive means lit after dusk.

| Part | Light |
|---|---|
| Hall glass, sides and ends | Cool, 0.60 average: (0.49, 0.53, 0.60) at the head falling to 0.65 of it at the sill; all 62 bays and both ends lit, bars 0. The photo of 1 November 2024 shows one even white hall |
| Underside outside the glass, north and ends | Neutral, 0.20 of its own colour at the glass, 0.12 at the lip's foot |
| North lip, outside | Neutral, 0.12 at its foot fading to 0.03 at the top edge |
| Underside and lip, south | Half of the north's (S) |
| Soffit lamps | Neutral, 0.80 |
| Door boxes; corridor glass | Neutral 0.70; cool 0.45 on 60 percent of the panes in runs of 5 to 12 (S) |
| Wall under the departures deck; canopies' undersides | Neutral, 0.12 of its own colour; 0.50 (night photo) |
| Skylights of the corridor | Cool, 0.12 (S) |
| Roof top, fins, columns, decks, terraces, east block | 0 |

No red lamp: none was seen on this roof. From the cab only the glass band and a rim of light under the south lip show, and the white sheet stays dark.

## Stills

**Solved** cameras go into `views.photo` as given. Photos are linked in the dossier; local copies lie in `.tmp/refs/wiki/` of the worktree `X:/dev/towercab-3d.wt/tc3d-469` until the sweep.

| View | Camera | Compare with |
|---|---|---|
| 1. From the cab, day and night | Eye -61.1, -1432.9, 93.1; target 0, 85, 12; 60 and 15 degrees | Nothing dated; by eye |
| 2. **North-west, night and day** | Solved: eye -364.13, 206.36, 12.85; yaw -24.575, pitch 1.331, roll -1.441; focal 2782.3 px on 1920 by 1080. Error 3.4 px, 0.3 m | 1 November 2024, `w12.jpg`. **The main view:** lip, columns, glass, light |
| 3. South-east, airside | Solved: eye 274.94, -348.09, 7.22; yaw 118.402, pitch 2.624, roll -0.345; focal 2726.6 px on 1920 by 1080. Error 1.7 px, 0.2 m | 22 February 2020, `w22.jpg`. East end, south columns, fins. Ignore flaking paint and vehicles |
| 4. From the south, straight on | Solved: eye 32.61, -367.7, -0.93; yaw 96.232, pitch 3.743, roll 0.260; focal 4468.6 px on 1920 by 1081. Error 3 px | 22 February 2020, `w23.jpg`. Fins and columns in step |
| 5. West end at the kerb | Eye -225, 131, 6.3; target -150, 112, 13; 70 degrees (estimate) | 7 September 2023, `w25.jpg`. Slots, lamps, curved glass. Ignore the walkway and the scaffold |
| 6. Plan | Straight down, 420 m wide | NAIP, August 2025 |
| 7. Across the field | 3 km on bearings 180 and 100, 10 m high, 15 degrees wide, as a silhouette | Outline only |
| 8. Close | 40 m from the south-east corner, h 8, day and night | Terrace, foot |

**In the app** take view 1, 300 m and 1 km on bearing 150 and on 330, 40 m at the north-west corner, 3 km, and straight down with the model off and on, each at noon, with the sun under 10 degrees and at night, with terrain flattening on; the foot once more with it off.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 150000 and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M parts within 0.35 m, S parts within 0.05 of what is written.

1. Triangles, GLB, images, side, materials: at most 150,000; 5 MB; 5; 2048 px; 11. Double-sided, not opaque, open edges, inward shapes: 0.
2. Bounding box u -195.65 to 258.8, v 44.4 to 158.4, h -5.0 to 24.62, near.
3. Roof top by rays down at u -180, -100, 5, 100 and 180, between columns, at every v of the table: within 0.05 m, 0.10 in the lips.
4. Lowest line at v 77.3 within 0.5; north edge less south edge 6.9 m within 0.1.
5. Middle of every chord of the shell within 0.03 m of the curve; no two neighbouring faces of the top turn by more than 4 degrees between v 60 and 110.
6. 32 fins a side; first and last 377.9 m apart; steps 12.19 m within 0.02; tops near 24.62 and 17.74.
7. Outer faces at h 8, 11, 14 and 17 (north) and 8 and 11 (south) as in the table; angle of the outer face between h 11 and 17, north, 14 to 17 degrees; back 24 to 26 north, 26 to 28 south.
8. Slots: 64. A ray up from v 115.6, h 16, in the middle of each north column, meets the fin and not the shell; a ray up through the slot beside the fin meets nothing.
9. Glass: 62 bays and two ends; at mid-bay 0.6 m further in than at the columns, within 0.05; five uprights a bay.
10. Corridor roof 9.33 at v 46; terraces 4.75; departures deck 4.29 at v 128; arrivals 1.09 at v 146; parapets 5.35 and 2.05; seven canopies.
11. Nothing of the model south of v 44.4, and nothing between u -13.4 and 13.4 within 0.04 m of it.
12. Glow image: bars, roof top and columns 0; hall glass within 3 percent of the table. `soffit_lamp` alone may give light by factor.
13. Views 2 and 3 against their photos: roof corners within 6 and 4 px.
14. Manifest: `check_scenery.py --strict` passes; rotation 90.65; one id; the other KIAD entries kept.
15. **Prove two of them by breaking the model:** move the lowest line to the middle, and leave one slot closed. Checks 3 and 8 must fail.

**In the app:** the ground at the origin 88.0 m within 0.3, flattening on; no OSM roof, fin or wall shows through; at night the hall's average pane no more than 3 L* over the brightest lit OSM window; no level top over L* 80; from 1 km no dashes along the lips or the corridor; no gap at the foot, flattening on and off.

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| State of the column repairs | Finished: whole columns |
| Shape of the lips' outside between the measured points | As in the table |
| Number and places of the door boxes | Every second bay |
| Corridor's south face today, close up | As in February 2020 |
| Night light on the south side | Half of the north's |

Nothing here stops the build.
