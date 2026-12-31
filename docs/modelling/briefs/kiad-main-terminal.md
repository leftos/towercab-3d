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

## Second build: what changes

The first build (30 December 2026) stands but for this list. Rows below that changed carry the same mark, **[C1]** to **[C12]**; every number in them replaces the old one. Everything unmarked is kept as built, and the list is one run. Sources: the scans of 2022 and 2018, laid over each other column by column; the photos of 7 September 2023 (`w25.jpg`), 1 November 2024 (`w12.jpg`), 22 February 2020 (`w22.jpg`, `w23.jpg`) and [29 July 2026](https://www.gettyimages.at/detail/nachrichtenfoto/the-main-terminal-of-dulles-international-airport-is-nachrichtenfoto/2287518893).

| Mark | Change | Shows |
|---|---|---|
| C1 | Both lips' outside and underside rise: up to 0.55 m in the north, 0.9 m in the south. The swelling over the columns goes | To 300 m, flown |
| C2 | Lip tips: a square cut with a flat cap, not a round nose | Flown; a crisp line from the cab at 15 degrees |
| C3 | Both ends get a raised curb on the roof, up to 0.65 m high, whose line is one hollow curve. The S-bend goes | From the cab at 15 degrees, flown |
| C4 | Slots 2.0 m wide with a square outer end; sky beside every fin | Flown |
| C5 | Fins are solid down to the roof beyond the slot, and end in a block that stands out over the lip | To 300 m; the blocks from the cab at 15 degrees |
| C6 | The outer face of the columns bends in a smooth curve, not in three corners | Flown |
| C7 | Door fronts fill every odd bay from column to column, set back behind the columns' faces, and are dimmer at night | Flown |
| C8 | Corridor roof `#DAD6CB`, the old tower's roof colour | From above, at the joint |
| C9 | Skylights begin at 12.6 and end at 127.0, cut 1.9 m wide in line with the columns, with one wide gap a side | From above |
| C10 | Base under the corridor: darker below h 1.6, upright joints | From the cab |
| C11 | Night, north: lip and soffit bright and nearly white, a weak light on the columns, road wall and canopies cool | Flown |
| C12 | Night glass: darker toward the sill; the corridor an almost unbroken ribbon, weaker than the hall | From the cab |

**Looked at and kept:** the shallow step in the roof's top near v 58 and v 112 (the scan has it, and the curb now hides it from the ends); the corridor's inner ends at 11.0 and 11.5; the pale colour of the corridor's base (photo of 22 February 2020, west of the docks); the night light in the south, which no photo shows; the row of small anchor blocks at the foot of both lips, 0.4 m high, left out because they would crawl from the cab; the joints of the end edges and the lightning rods, left out.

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
| Door fronts on the kerb **[C7]** | In the odd bays, 1 to 31, counted from the west (photo of 1 November 2024) |

## What is seen from where

| Camera | What decides the look |
|---|---|
| **The cab,** 1.5 km south, h 93 | The white sheet sagging between two raised edges; two rows of 32 fins; the dark glass band under the south edge, broken by pale columns; the white strip of the corridor |
| **Across the field** | The long wing line, 391 m by 24, tipped up to the north |
| **A flown camera at the kerb** | Leaning columns, the lip, the daylight in the slots, the curved glass between columns |

## Five things that must be right

1. **The hanging curve:** lowest at v 77.3, not in the middle, and the north edge 6.9 m over the south one.
2. **The two edges curl up** into a lip with a rounded outside. Only its tip is cut square **[C2]**.
3. **The columns pierce the roof** and bend over it as fins, 32 a side, 12.19 m apart.
4. **Columns taper and lean outward** on both sides; the glass stands back between them.
5. **A smooth white top.** No ribs, no facets, no joints but three.

## The roof

**Top surface** (L), the same at every u from -195.65 to 195.65. A smooth curve through these points, middle of every chord within 0.03 m:

| v | h | | v | h | | v | h | | v | h |
|---|---|---|---|---|---|---|---|---|---|---|
| 53.15 **[C2]** | 17.50 | | 59.5 | 14.85 | | 81 | 12.87 | | 107 | 18.38 |
| 53.60 **[C2]** | 17.40 | | 61 | 14.52 | | 83 | 12.99 | | 109 | 19.17 |
| 53.68 **[C2]** | 17.15 | | 63 | 14.08 | | 85 | 13.15 | | 111 | 20.00 |
| 54.0 | 16.50 | | 65 | 13.76 | | 87 | 13.38 | | 112.5 | 20.40 |
| 54.5 | 16.10 | | 67 | 13.48 | | 89 | 13.65 | | 113.5 | 20.70 |
| 55.0 | 15.86 | | 69 | 13.24 | | 91 | 13.97 | | 114.5 | 21.15 |
| 55.5 | 15.45 | | 71 | 13.05 | | 93 | 14.35 | | 115.5 | 21.55 |
| 56.5 | 15.10 | | 73 | 12.92 | | 95 | 14.77 | | 116.5 | 22.20 |
| 57.5 | 14.95 | | 75 | 12.83 | | 97 | 15.25 | | 117.5 **[C2]** | 23.10 |
| 58.5 | 14.90 | | 77 | 12.80 | | 99 | 15.78 | | 117.95 **[C2]** | 23.65 |
| | | | 79 | 12.81 | | 101 | 16.35 | | 118.05 **[C2]** | 24.27 |
| | | | | | | 103 | 16.98 | | 118.65 **[C2]** | 24.40 |
| | | | | | | 105 | 17.65 | | | |

- **Fit a smooth curve, do not join the points:** they are rounded, and ripples show in low sun. Within 0.05 m of each, 0.10 m in the two lips.
- **Tips [C2]** (L): the cap between v 53.15 and 53.60, and between 118.05 and 118.65, is flat, with a hard edge at both sides. The outside of the lip meets it at a corner.
- **Underside:** 0.65 m under the top, from v 61 to 110 **[C1]** (M).
- **North lip, outside [C1]** (M, 0.15 m, photo of 1 November 2024): v, h 109, 18.5; 111, 19.25; 113, 20.05; 115, 20.85; 116, 21.25; 117, 21.75; 117.7, 22.25; 118.1, 22.7; 118.4, 23.25; 118.6, 23.85; 118.65, 24.40.
- **South lip, outside [C1]** (M, 0.2 m, photos of 1 November 2024 and 22 February 2020): v, h 61, 13.87; 60, 14.05; 59, 14.25; 58, 14.44; 57, 14.64; 56, 14.85; 55, 15.15; 54.3, 15.5; 53.8, 15.95; 53.5, 16.4; 53.25, 17.0; 53.15, 17.50.
- **Both lips bend one way only [C1]:** seen from outside, no hollow and no swelling between the tip and the glass. Glass, head bars, columns and lamps run up to the new underside.
- **Ends [C3]** (L): a curb on the roof along both ends, from \|u\| 195.0 to 195.65, its inner side upright, its top level in u. Its line, v, h: 54.1, 17.40; 54.25, 16.7; 54.75, 16.05; 55.75, 15.6; 57.25, 15.31; 59.25, 14.94; 61.25, 14.60; 63.25, 14.31; 65.25, 14.07; 67.25, 13.88; 69.25, 13.73; 72, 13.60; 76, 13.46; 80, 13.50; 84, 13.72; 88, 14.18; 92, 14.80; 96, 15.53; 100, 16.55; 104.75, 17.95; 106.75, 18.56; 108.75, 19.26; 110.75, 20.01; 112.75, 20.79; 114.75, 21.58; 116.75, 22.55; 117.25, 22.95; 117.6, 23.45; 117.65, 24.30. Beyond 54.1 and 117.65 it is as high as the tips' flat caps, which are that much wider here.
- **The end face [C3]** is one upright face from the curb's line down to the underside, about 1.3 m deep at the lowest place. The underside is not thickened: the 0.95 m edge and its run back are gone. Curb and end face are `shell_paint`.
- **Three joints** at u -97.5, 0 and 97.5: 0.05 m wide, in the texture, on top, lip and underside.
- **Smooth normals** across the whole curve; a hard edge only at the ends and at the slots.

**Slots [C4]:** 64, one at each column, 2.0 m wide, through the shell (L, counted over all 64). On top: north 2.0 m wide from v 113.9 to 115.65, south from 58.0 to 56.0; inward they narrow in a curve to the column's own width at v 112.0 and 59.2.
- **The slots' outer end** is straight, its two corners rounded with a radius of 0.3 m. It leans, square to the shell, so that on the underside it lies at v 116.0 and 55.4 (M; the photo of 7 September 2023 shows sky up to the rim). The walls are `shell_paint`. Beside each fin 0.45 m of sky shows from the kerb.

## Columns and fins

Centres at u = -188.95 + 12.19 k, k 0 to 31, on both sides. All sections lie in the plane of v and h.

| | North, v at h | South, v at h | Basis |
|---|---|---|---|
| Outer face **[C6]** | 113.65 at 20.25; 113.5 at 19.7; 112.75 at 17; 111.95 at 14; 111.15 at 11; 110.3 at 8; 109.95 at 6.2; 109.9 from 5.3 down | 57.65 at 14.55; 57.8 at 14.0; 58.6 at 11; 59.4 at 8; 59.85 at 6.2; 59.9 from 5.3 down | M, 0.35 m; L at the heads |
| Back | 111.1 at 19.3, straight to 104.4 at 4.75 | 59.6 at 13.3, straight to 64.0 at 4.75 | M, 0.35 m |

- **Width in u:** 1.0 m from the fin down to h 8, growing to 1.6 m at 4.75. The back third of the depth narrows evenly to 0.5 m at the back edge.
- **Outer face [C6]:** one smooth curve through the points, at least ten steps between h 11 and 4.75, normals smooth along the height. The hard edges are the two upright ones beside it. The widening to 1.6 m follows the same curve.
- **Fin, upper line** (L), north, v, h: 111.9, 20.4; 112.2, 21.6; 112.7, 22.3; 113.2, 22.85; 113.7, 23.25; 114.7, 23.95; 115.7, 24.35; 116.7, 24.57; 117.4, 24.62; 118.1, 24.6. South: 59.8, 14.9; 59.2, 15.7; 58.7, 16.25; 58.2, 16.7; 57.7, 17.05; 57.2, 17.3; 56.2, 17.6; 55.2, 17.72; 54.2, 17.74; 53.6, 17.6.
- **Fin, lower line [C5]** (M): an arch over the slot only. North from the outer face at 113.65, 20.25 by 113.9, 20.8; 114.4, 21.25 and 115.0, 21.5 to the slot's outer end at 115.65, 21.6; south from 57.65, 14.55 by 57.5, 14.9; 57.1, 15.25 and 56.6, 15.35 to 56.0, 15.2. Beyond the slot the fin is solid down to the roof and goes 0.2 m into it, never through the underside.
- **End block [C5]** (L, M): the fin runs on over the lip's cap and ends as a square block, 1.0 m wide, level on top: north to v 118.95, h 24.0 to 24.55; south to v 52.9, h 17.1 to 17.65. Its outer face is upright, its underside level. It is `column_concrete`.
- Column and fin are one closed shape, 1.0 m thick, hard edges along the outer face.
- Everything under h 4.75 is hidden in the base; the columns end at 4.70.

## Glass

- **Between the columns,** 31 bays a side: the glass starts at the back edge of each column and curves inward in plan by 0.6 m at mid-bay (M), leaning as the back edges lean, from h 4.75 to the underside. Eight flat strips a bay or more.
- **Its frames** (M): five uprights a bay, evenly spaced, and level bars at h 7.6, 11.25 and 15.05 in the north, 7.6 and 11.1 in the south. A head bar 0.25 m high follows the underside. All are closed boxes 0.12 m wide and 0.15 m deep, half of it proud of the glass.
- **Ends,** u -188.95 and 188.95: one flat wall between the last two columns, from 4.75 to the underside. Uprights every 2.15 m along v, their lean going evenly from the north columns' back edge to the south columns'. Every second one is a pair 0.45 m apart; its lacing is left out. Level bars at 11.25 and 15.05.
- **Door fronts [C7]** (M, photo of 1 November 2024): in bays 1, 3, 5 and so on to 31 of the north side, 16 in all. An upright front at v 109.6, 0.3 m behind the columns' outer faces, 11.6 m wide, so that both ends lie inside the columns. Glass from h 4.75 to 7.1 in eight equal panes, posts 0.10 m wide; over it a plain `frame_dark` band from 7.1 to 7.75; a flat `frame_dark` roof from there back to the hall's glass.
- **Lamps in the soffit:** six in each north and south bay on a line 2.0 m outside the glass, flush discs 0.35 m across (M; six in the photo of 7 September 2023).

## Base, corridor, terraces, roads

| Part | u | v | h | Basis |
|---|---|---|---|---|
| Base block under the hall | -195.65 to 195.65 | 44.4 to 110.0 | top 4.75 | L |
| Terraces, its open south ends | \|u\| 127.6 to 195.65 | 44.4 to the hall's glass | 4.75; an edge band 0.55 m high, and under it a dark wall 0.6 m further in | L, photo of February 2020 |
| Terrace rail | same | v 44.6 | rail at 5.85, posts every 3.0 m, all 0.06 m thick | M |
| Corridor | -127.6 to 127.6 | 44.4 to 57.0 | roof 9.33 from v 44.4 to 47, 9.0 at 50, 8.8 at 57; `#DAD6CB` **[C8]** | L |
| Its skylights, three rows **[C9]** | \|u\| 12.6 to 85.0 and 92.4 to 127.0 | 47.5 to 49.2; 50.4 to 51.8; 52.6 to 53.6 | tops 9.5, 9.25 and 9.0; cut by a white strip 1.9 m wide in line with each column, \|u\| 18.3, 30.5, 42.7, 54.9, 67.05, 79.2, 103.6 and 115.8 | L |
| Middle of the corridor | -11.0 to 11.0 up to v 48, -11.5 to 11.5 beyond | 44.45 to 57 | goes on with [the old tower's south wing](kiad-old-tower.md#south-wing), the same section, to v 57: glass teeth to \|u\| 4.5; gutters 4.5 to 5.5, floor 7.92; raised strips 5.5 to 9.55, top 8.8; side roofs 7.72. From there out the corridor's higher roof begins; up to \|u\| 13.45 its south face stands at v 44.45, over the wing's roof | L, measured again in the scans of 2022 and 2018 |
| Departures deck | -195.65 to 195.65 | 110.0 to 134.7 | 4.75 at v 110; 4.67 at 115.9; kerb down to 4.50 at 116.2; 4.19 at 133; kerb 4.35 to 134.3 | L |
| Its parapet | same | 134.3 to 134.7 | 5.35 | L |
| Wall down to the arrivals road | same | 134.7 at the top to 135.4 at the foot | 4.3 to 1.35 | L |
| Canopies, seven | centres -146.4, -97.6, -48.8, 0, 48.8, 97.6, 146.4 | 134.5 to 139.4 | top 4.7 at the wall, 5.08 at the edge, 0.25 m thick; 25.8 m long at the wall, 22.5 at the edge | L, length at the edge S |
| Arrivals deck | -195.65 to 195.65 | 135.4 to 158.4 | 1.35, falling to 1.20 at v 140 and 0.90 at 156.6; kerb 1.04 | L |
| Its parapet | same | 158.0 to 158.4 | 2.05 | L |
| East block | 195.70 to 258.8 | 60.4 to 119.4 | roof 4.75, plain | L |

- **Corridor, south face:** upright dark fascia from 9.33 down to 8.4, glass 5.2 to 8.4 flush, panes 1.75 m, concrete below. Its ends at u -127.6 and 127.6 are plain dark panel.
- **Its base [C10]:** the concrete under the glass stays `wall_concrete` from h 5.2 down to 1.6. Below 1.6, where the real yard begins, it is the same material at 0.60 (linear) by vertex colour, about `#96928A`, with a level hard line at 1.6; contact darkening goes on top of it. The same line on the pale walls of the terraces' ends and of the east block. On these walls the concrete tile is turned a quarter, so that its joints stand upright, 3.4 m apart, with no level joint, as on the old tower.
- **Where models meet:** the corridor's south face at v 44.4 ends at u -13.45 and 13.45; from there to \|u\| 11.0 it stands at 44.45, and within 11.0 the middle runs on to 44.351, 1 mm off the old tower's wing, which stops at v 44.35. With 0.10 m between them the sunlit face in the gap drew a pale line across the roofs from 40 m (app, 31 December 2026).
- **Skirt:** 6.5 m, on every outside wall. The real ground varies by 4.4 m here, but the app levels it. With terrain flattening off its ground at the south-west corner lies 5.6 m under that at the origin, and a skirt of 5 m left a gap.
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

Twelve **[C11]**, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `roof_white` | Roof top inside the lips. The corridor's roof and every white roof beside its middle: the same material times (0.960, 0.930, 0.878), linear, by vertex colour, which gives `#DAD6CB` **[C8]** | `#DEDDD7`; `#E6E5DF` stood at L* 80 in December and 85 in June | 0.90 | 1 |
| `shell_paint` | Lips, underside, end edges; the canopies, which are `#8F9498` by vertex colour | `#E3E1DA` | 0.80 | 1 |
| `column_lit` **[C11]**, new | The north columns' sides, from h 4.70 to the shell, but for the west side of the first and the east side of the last: as `column_concrete`, same images, with light at night | `#BDB8AE` | 0.90 | 1 |
| `column_concrete` | All other faces of columns, fins and end blocks | `#BDB8AE` | 0.90 | 1 |
| `end_glass`, new | Glass of both ends and of the door fronts: the pictures of `hall_glass` times `#FFDDDD`. Upright panes at 5.5 stood pale at noon and turned white in low sun (app, 31 December 2026) | `#1E282C`, to `#2A2B2F` at the head | 0.60 | 1 |
| `hall_glass` | The hall's 62 bays | `#1E3034`, to `#2A3338` at the head | 0.15 | 5.5 |
| `frame_dark` | Every bar and frame, terrace rails | `#3A3C3E` | 0.85 | 1 |
| `airside_grey` | Corridor fascia, ends, dark walls under the terraces | `#6A6D6E` | 0.60 | 1 |
| `low_glass` | Corridor glass, skylights (`#7FA09C` by vertex colour on a pale strip) | `#2B3138` | 0.20 | 2 |
| `deck_concrete` | Terraces, road decks, kerbs, east block's top | `#B5B1A8` | 0.90 | 1 |
| `wall_concrete` | Base walls, road walls, parapets | `#BDB8AE` | 0.88 | 1 |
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
| 2. Glass and frames | Bays, ends, door fronts, skylights, canopies | 45,000 | 2, 3, 5 |
| 3. Colour and night | Textures, night light, notes in `docs/modelling/kiad.md` | 0 | All, day and night |

Aim for 110,000 triangles; the limit is 150,000. GLB at most 5 MB, aim 4. Five images: concrete tile, base and normal, 1024 px, wrapping both ways; one trim sheet, base, normal and glow, at most 2048 px.

## Night

Linear values. Emissive means lit after dusk.

| Part | Light |
|---|---|
| Hall glass, sides and ends | Cool, 0.60 average: (0.49, 0.53, 0.60) at the head falling to 0.80 of it at h 11 and 0.40 at the sill **[C12]**; the south bays run through the same heights; all 62 bays and both ends lit, bars 0. The photos of 1 November 2024 and 13 November 2026 show the white ceiling behind the upper panes and a darker hall below |
| Underside outside the glass, north and ends **[C11]** | Nearly white, (1.0, 0.93, 0.78), 0.45 of its own colour at the glass, 0.36 at the lip's foot, v 113. Along the ends it falls evenly to the south's level at v 61. This is a lit ceiling, not a floodlit wall, so the guide's 0.80 for canopies is its limit |
| North lip, outside **[C11]** | The same colour, 0.36 at its foot fading to 0.22 at the tip. It must stay darker than the glass |
| North columns' sides **[C11]** | `column_lit`, (0.10, 0.105, 0.11), even, by factor |
| Underside and lip, south | As in the first build: 0.10 at the glass, 0.06 at the foot, 0.015 at the tip (S), in the colour above |
| Soffit lamps | Neutral, 0.80 |
| Door fronts **[C7]** | (1.0, 0.93, 0.80), 0.45 on average, the panes between 0.35 and 0.55 |
| Corridor glass **[C12]** | Cool 0.30, on all panes but four dark runs of 3 to 5 a side (S). It stays under the hall's glass |
| Wall under the departures deck; canopies' undersides **[C11]** | Cool white, (0.92, 0.97, 1.0), 0.12 of its own colour; 0.50 (night photo) |
| Skylights of the corridor | Cool, 0.12 (S) |
| Roof top, curbs, fins, south columns, outer faces of all columns, decks, terraces, east block | 0 |

No red lamp: none was seen on this roof. From the cab only the glass band and a rim of light under the south lip show, and the white sheet stays dark.

## Stills

**Solved** cameras go into `views.photo` as given. Photos are linked in the dossier; local copies lie in `.tmp/refs/wiki/` of the worktree `X:/dev/towercab-3d.wt/tc3d-469` until the sweep.

| View | Camera | Compare with |
|---|---|---|
| 1. From the cab, day and night | Eye -61.1, -1432.9, 93.1; target 0, 85, 12; 60 and 15 degrees | Nothing dated; by eye |
| 2. **North-west, night and day** | Solved: eye -364.13, 206.36, 12.85; yaw -24.575, pitch 1.331, roll -1.441; focal 2782.3 px on 1920 by 1080. Error 3.4 px, 0.3 m | 1 November 2024, `w12.jpg`. **The main view:** lip, columns, glass, light |
| 3. South-east, airside | Solved: eye 274.94, -348.09, 7.22; yaw 118.402, pitch 2.624, roll -0.345; focal 2726.6 px on 1920 by 1080. Error 1.7 px, 0.2 m | 22 February 2020, `w22.jpg`. East end, south columns, fins. Ignore flaking paint and vehicles |
| 4. From the south, straight on | Solved: eye -3.26, -354.82, 1.49; yaw 90.595, pitch 3.564, roll 0.037; focal 4349.8 px on 1920 by 1081. Error 1.4 px on roof and tower, but about 0.6 m too low near the ground | 22 February 2020, `w23.jpg`. Fins and columns in step |
| 4b. The same photo, for anything near the ground | Solved with ten near points as well: eye -2.61, -338.10, 4.12; yaw 90.707, pitch 3.347, roll 0.242; focal 4192.0 px on 1920 by 1081. Error 2.6 px over 23 points, 5.5 px at the worst | As view 4. Corridor, terraces, base |
| 5. West end at the kerb | Eye -225, 131, 6.3; target -150, 112, 13; 70 degrees (estimate) | 7 September 2023, `w25.jpg`. Slots, lamps, curved glass. Ignore the walkway and the scaffold |
| 6. Plan | Straight down, 420 m wide | NAIP, August 2025 |
| 7. Across the field | 3 km on bearings 180 and 100, 10 m high, 15 degrees wide, as a silhouette | Outline only |
| 8. Close | 40 m from the south-east corner, h 8, day and night | Terrace, foot |

**In the app** take view 1, 300 m and 1 km on bearing 150 and on 330, 40 m at the north-west corner, 3 km, and straight down with the model off and on, each at noon, with the sun under 10 degrees and at night, with terrain flattening on; the foot once more with it off.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 150000 and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M parts within 0.35 m, S parts within 0.05 of what is written.

1. Triangles, GLB, images, side, materials: at most 150,000; 5 MB; 5; 2048 px; 12 **[C11]**. Double-sided, not opaque, open edges, inward shapes: 0.
2. Bounding box u -195.65 to 258.8, v 44.4 to 158.4, h -6.5 to 24.62, near.
3. Roof top by rays down at u -180, -100, 5, 100 and 180, between columns, at every v of the table: within 0.05 m, 0.10 in the lips. The caps are level within 0.15 m and end in a corner **[C2]**. The curb by rays at \|u\| 195.4: within 0.05 m of its line, and that line never bends the other way between v 57 and 116 **[C3]**. The underside by rays up at u -183 and 183, between columns: within 0.10 m of both lip tables **[C1]**.
4. Lowest line at v 77.3 within 0.5; north edge less south edge 6.9 m within 0.1.
5. Middle of every chord of the shell within 0.03 m of the curve; no two neighbouring faces of the top turn by more than 4 degrees between v 60 and 110.
6. 32 fins a side; first and last 377.9 m apart; steps 12.19 m within 0.02; tops near 24.62 and 17.74.
7. **[C6]** Outer faces at h 8, 11, 14 and 17 (north) and 8 and 11 (south) as in the table; angle of the outer face between h 11 and 17, north, 14 to 17 degrees; back 24 to 26 north, 26 to 28 south.
8. **[C4, C5]** Slots: 64. Rays up from h 12, v 115.2 in the north and 56.6 in the south: in the middle of each column they meet the fin and not the shell; 0.75 m to either side they meet nothing; 1.15 m to either side they meet the shell. Seen from below, the outer end lies at v 116.0 and 55.4 within 0.04 m. A ray along u at v 117, h 23.6, and at v 55, h 16.8, meets every fin: no gap under it.
9. Glass: 62 bays and two ends; at mid-bay 0.6 m further in than at the columns, within 0.05; five uprights a bay.
10. Corridor roof 9.33 at v 46; terraces 4.75; departures deck 4.29 at v 128; arrivals 1.09 at v 146; parapets 5.35 and 2.05; seven canopies.
11. Nothing of the model south of v 44.4 but the middle within u 11.0, which ends at 44.351; nothing between \|u\| 11.0 and 13.4 south of 44.44.
12. Glow image: bars and roof top 0; hall glass within 3 percent of the table. `soffit_lamp` and `column_lit` alone give light by factor **[C11]**. Sixteen door fronts, none in an even bay **[C7]**.
    - **[C8 to C10]** Read off the GLB: corridor roof `#DAD6CB` within 2 a channel; skylights at \|u\| 13 and 126.5, none at 18.3, 42.7, 88 and 115.8; base `#96928A` at h 1.2 but for the contact darkening, `#BDB8AE` at h 3.
13. Views 2 and 3 against their photos: roof corners within 6 and 4 px.
14. Manifest: `check_scenery.py --strict` passes; rotation 90.65; one id; the other KIAD entries kept.
15. **Prove two of them by breaking the model:** move the lowest line to the middle, and leave one slot closed. Checks 3 and 8 must fail.

**In the app:** the ground at the origin 88.0 m within 0.3, flattening on; no OSM roof, fin or wall shows through; at night the hall's average pane no more than 3 L* over the brightest lit OSM window, the north lip at least 8 L* under the panes beside it, the columns readable against both **[C11]**; no step in colour between corridor roof and south wing at v 44.4 **[C8]**; no level top over L* 80; from 1 km no dashes along the lips or the corridor; no gap at the foot, flattening on and off.

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| State of the column repairs | Finished: whole columns |
| Shape of the lips' outside, within 0.2 m | As in the tables |
| What the door fronts look like between the panes | Plain glass |
| Corridor's south face today, close up | As in February 2020 |
| Night light on the south side | As in the first build |

Nothing here stops the build.
