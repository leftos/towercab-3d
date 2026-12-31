# Brief: KIAD control tower

Issue TC3D-469 (Model KIAD scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Control tower" chapter of the KIAD dossier](../dossiers/kiad.md#control-tower). Read [the modelling guide](../README.md) and the [KDEN tower lessons](../kden.md#control-tower) before the first script. Where a number here differs from the dossier, this brief wins.

- **Build:** `scripts/scenery/kiad/tower.py`, started from `scripts/scenery/kden/tower.py`, the other eight-sided tower. It gives `scenery/KIAD/tower.glb`, `role: tower`. Base building and yard are part of it.
- **Origin:** the shaft's axis at ground level, 38.939085, -77.448709 (L, with the dossier's datum shift). Heights are metres above that ground.
- **Axis:** Blender +X looks along bearing **95.7**, +Y along **5.7**. Manifest `rotation` is 95.7, and so is the axis for `views.at` and `views.turn_of`.
- **Basis letters** L, M, P, N, D, F, I are the dossier's. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exterior only.** No logo, seal, lettering, flag, sign or photo texture.
- **There is no choice left in this brief.** What this brief decided is listed under "Rulings".

## Rulings

| Point | Ruling |
|---|---|
| Eye | 93.0 m, 0.75 m over the sill (P floor and observer height, M sill) |
| Camera `height` | 86.0, from the ground the app draws, not the dossier's old 88.3 |
| Whips | Eight, one on each corner of the cab rim. Photos of 2006 and 2007 show seven or more at those corners; June 2026 still shows tall ones |
| Radar | Built as a still bar on its mast; the real one turns |
| Red lamps | Four, steady (S places). Photos of 2006 and 2007 show red heads at the rim's east and west and on the penthouse |
| Blotches on the shaft (2017) | Left out; the photo of June 2026 shows none |
| Shaft at night | No floodlight; no photo shows one |
| Base building | On its own axis, 5.05 degrees off the tower's. Never square the two up |
| Parked cars, fences, light poles, flagpole, transformer boxes under 1.5 m | Left out |

## Last build

The first build passed all its measured checks. The art review of 31 December 2026 asks for these changes and no others, in one run. The changed rows further down carry the same marks and already hold the new numbers. Bases were worked back from the app's stills; tune only where a row says so.

| Mark | Seen from | Change | Pass in the app |
|---|---|---|---|
| **[C1]** Glass of strip, balconies and base | Every distance. White at 1 km in a low sun (L* 97), a pale block on the west wall (L* 49 on a wall of 21) | `band_glass`: panes `#1E252A`, roughness 0.50, `specularFactor` 0.3 with `specularColorFactor` 6.667 (2.0 seen squarely), as in KAPC's `skyservice_hangar.py` | Noon L* 8 to 25, b* under 0; low sun at least 10 L* darker than the collar beside it; west band at 1 km L* 35 at most. If low sun misses: roughness 0.60, strength 1.5 (colour 5.0) |
| **[C2]** Cab glass at a slant | 1 km: one pane at the west corner L* 58, the others 13 | `cab_glass`: `specularFactor` 0.3, `specularColorFactor` 6.667. Colours and roughness stay | Every cab pane L* 5 to 30 at 300 m and 1 km |
| **[C3]** Strip's corner panels | To 1 km. Darker than the panes; in the photos clearly lighter | `base_grey` on its plain wall strip (`#6A6D6E`), not `cab_metal` | South side, noon: L* 34 to 46, at least 12 over the panes |
| **[C4]** Balcony posts and railing | Flown camera and ground, to 300 m | Back wall: posts 0.10 m wide in `#54585B`. Railing: a picture of its own, glass `#262E33`, a level bar 0.05 m high along its top and 8 panes parted by posts 0.05 m wide, both `#7F858A` | At 40 m the posts stand 6 to 20 L* over the panes, and the railing's top edge shows against the back wall |
| **[C5]** Balcony ceilings | Ground near the tower, looking up. The photos of March and September 2006 show them pale | The four ceilings, from the parapet's line to the back wall: `dark_gap` on a new plain strip `#5E564B` (the shade is in this colour, since the app lights undersides strongly). The soffit outside that line stays dark | From 60 m, 2 m high, noon: L* 26 to 42, C* under 12 |
| **[C6]** Tan panels | To 1 km at night, where they are the most colourful thing in view | `tan_panel`: `#B2A591` | Noon L* 45 to 60, C* 6 to 11; night C* 8 at most |
| **[C7]** Lit panes | Same field, at night | Light 1.0 of the table at the head, falling evenly to 0.65 at the sill: over the whole band, 7.70 to 4.90 m, and over the strip's height. Three rows lit together stay: they are one storey | Top row L* 44 to 52, bottom row 6 or more under it |
| **[C8]** West wall, ground floor | Same field, from the west | Replace the eight pairs by 20 single windows, one to each bay of 1.53 m from q -49.77 to -19.17: plain dark glass without a pale frame, 1.13 m wide in the bay's middle, 1.65 to 2.50 m. Under them one unbroken flush `pale_top` line, 1.40 to 1.60 m, over the same length | Reads as a row over a pale line at 300 m |
| **[C9]** Upper windows, west | Same field, from the west | The band ends at q -19.17 after 22 whole bays, not at -14.5. New: the same glass and bars on the north-west part's west wall, p -9.6, q 0.65 to 5.85, 5.85 to 7.70 m, 4 panes wide and 2 rows high, unlit. Lit bays: drop the 17th on the west, so 14 of 57 | Over view 3's photo, both ends within 1 m |
| **[C10]** Main roof | 300 m and 1 km: a pale line about 95 pixels long across west and south wall, 0.4 m under their top. It is the roof showing through | The roof stands at 9.55 m where it begins, 0.62 m behind the wall, and falls evenly to 9.20 at 7.6 m behind the wall; level inside that. The other roofs stay | At 1 km, 15 degrees wide, day and night, no row of the wall's top metre is more than 3 L* off the wall. One try; report what is left |
| **[C11]** Dark wedge at the shaft | Flown camera, from the west | No parapet on the north-west part's east side (p -6.0): the roof runs out to that edge at 8.3 m, as in May 2007. West and north parapets stay | No wedge in `c_foot` and view 3 |
| **[C12]** Level seams of the base | To 100 m: black lines, where the photo of September 2006 hardly shows them | Seam colour 0.88 of the wall, not 0.72 | At most 5 L* under the wall |

**Kept, after looking:**

- **The build's own changes are accepted:** west walls of main block and strip both at p -12.90; level joints of the shaft at 0.88 and 0.04 m; the base as one closed plan that ends 5 cm inside the shaft; the band under the middle lip ending 0.12 m lower.
- **Fascia and upper base walls stay without upright joints.** They are hairlines in the two closest photos (`ct-12`, `ct-14`), and the base's do not show in `ct-15`, taken from the car park.
- **Shaft and collar at night,** L* 20 to 23, C* under 1: that is the app's light, and the apron beside them has 36 to 38. Their limit here is L* 24, over the look guide's 17. No base colour moves for it.
- **Cab posts, rails, whips, radar, lamps, louvres, holes and yard stay as built.** The view from the cab passes, day and night.

**As built, after one correction in the app each:** C1 at roughness 0.60 and strength 1.5 (0.3 times 5.0), C2 at factor 0.08 with colour 25, C5 at `#CEC6B8`, since the app lights undersides weakly, C12 at 0.90. Accepted: a dash of 22 pixels on the west wall at 1 km (C10), and the seams 0.2 L* over their range (C12).

**Checks that change with it:** 6 (main roof 9.55 to 9.20), 7 (the diagonal sides still give `band_glass`), 14 (panes against the ramp of [C7]; share 14 of 57 bays), and the table of roughness and reflection, where strength is `specularFactor` times `specularColorFactor`. All others stay and must pass.

**Stills to take again in the app:** head at 40 m, south and west walls at 40 m, 300 m, 1 km at 15 degrees, each at noon, in low sun and at night; the head from 60 m on bearing 160, 2 m high, at noon. Low sun at 3 km was never judged, since a hill hid the tower: take it from the place of the noon still `z3000`.

## Five things that must be right

1. **Dark, light, dark, light from the top down:** dark cab, dark sloping skirt, pale collar with one dark window line, pale shaft.
2. **A long straight shaft:** the flare begins at two thirds of the height, 68 m of 97.
3. **The flare is eight curved strips.** The wide shaft faces turn into the narrower diagonal sides and the thin cut corners open out into the wide straight sides.
4. **Two kinds of side take turns round the head:** tan panel on the straight sides, open dark balcony on the diagonal ones.
5. **The bare white radar bar** on top, no dome.

## Levels

**Straight** sides look along +X, +Y, -X and -Y; their distance from the axis is **a**. **Diagonal** sides lie between them; theirs is **b**. The corner between two sides is at (a, c) with c = 1.4142 b - a, and its mirror images. A straight side is 2c wide, a diagonal one 2 (1.4142 a - b).

| Height | a | b | What | Basis |
|---|---|---|---|---|
| 98.70 | 4.10 | 4.10 | Penthouse roof | L |
| 97.00 | 6.95 | 6.17 | Rim, top of the dark fascia | L |
| 95.83 | 6.10 | 5.40 | Roof deck inside the rim, outer line | L |
| 94.74 | 6.36 | 5.59 | Glass head | M, L |
| 92.25 | 5.70 | 4.95 | Glass sill | M |
| 90.35 | 5.21 | 4.47 | Foot of the cab wall on the walkway, same plane as the glass | L |
| 90.85 | 7.10 | 6.15 | Upstand behind the skirt, top; 0.15 m thick | M |
| 90.40 | 7.10 | 6.15 | Skirt roof, top | L |
| 87.40 | 11.05 | 11.30 | Skirt roof, eave | L |
| 86.85 | 11.05 | 11.30 | Foot of the eave's upright face; soffit | M |
| 84.55 | 10.62 | 10.90 | Parapet, top; 0.55 m thick | L |
| 83.20 | 10.62 | 10.90 | Upper band, above its lip | L |
| 82.85 to 83.20 | 10.72 | 11.02 | Lip | L |
| 81.25 to 82.80 | 10.15 | 10.43 | Window strip | L |
| 79.25 to 81.20 | 10.62 | 10.90 | Middle band | L |
| 78.90 to 79.25 | 10.72 | 11.02 | Lip | L |
| 76.35 to 78.90 | 10.36 | 10.64 | Lowest band | L |
| 76.00 to 76.35 | 10.50 | 10.76 | Lip, head of the flare | L |
| 68.25 | 6.95 | 5.55 | Foot of the flare, over a level ledge | L, M |
| 68.25 to -3 | 6.31 | 4.94 | Shaft and skirt | L |

**Flare** (M, 0.15 m), as height, a, b: 68.6, 6.95, 5.55; 69.7, 7.0, 5.6; 70.4, 7.25, 5.8; 71.2, 7.55, 6.1; 72.0, 7.85, 6.5; 72.7, 8.15, 7.0; 73.5, 8.55, 7.6; 74.2, 9.05, 8.35; 75.0, 9.6, 9.25; 75.6, 10.1, 10.0; 76.0, 10.5, 10.76. One smooth curve through them, at least 16 steps, smooth normals up the curve, hard edges between the eight strips.

- **From the skirt to the cab's roof deck it is one closed shape, with no floor or cap inside.** Lips and bands are steps in it. A cap facing up is hidden from outside and plain to the controller.
- **The bands' level tops** (81.20 and 84.55 m) fall 3 cm outward.

## Shaft and collar in detail

- **Level joints** on the shaft every 3.766 m down from 65.03 m (M). **Upright joints** on the wide diagonal faces at 0.95 and 2.45 m either side of the middle (M); none on the narrow corners. They run on up the flare and bend with it, with one level joint at 73.0 m.
- **Joints in the bands:** upright ones at the middle and at a quarter and three quarters of each side.
- **Panels** differ by up to 2 L* in vertex colour, no two neighbours the same.
- **Round holes** (M): flush dark cells 0.35 m across at 70.85 m, five on each diagonal strip at 0, 1.2 and 2.4 m either side of the middle, one in the middle of each straight strip.
- **Louvres** (M): one on each diagonal side of the lowest band, in the middle, 2.7 m wide, 76.35 to 78.45 m, flush, blades in the normal map.
- **Window strip** (M): 7 panes on a straight side within 4.1 m of the middle, 6 on a diagonal one within 3.6 m, pale posts 0.08 m wide in the texture. The rest of each side, round the corners, is plain grey panel, `base_grey` **[C3]**.
- **Straight sides, 84.55 to 86.85 m:** a closed tan panel at a 10.0, its full width to the corners.
- **Diagonal sides, 84.55 to 86.85 m:** an open balcony, floor 84.10 m, back wall 2.0 m in (S), dark glass with 6 panes and posts `#54585B` in the texture **[C4]**, a ceiling of `#CEC6B8` **[C5]**; at each end a dark upright 0.5 m wide. A glass railing: one closed panel 0.06 m thick, 84.55 to 85.50 m, 0.10 m behind the parapet's inner face, with a top bar and posts in its picture **[C4]**.
- **Eave rail:** a pipe 0.12 m thick at 87.35 m, a 11.42 and b 11.70, on brackets 0.08 m thick every 1.5 m.
- **Skirt roof:** eight flat faces, a ridge 0.10 m wide and high at each corner, seams every 0.5 m in the normal map.
- **Low rail** on the upstand: rails 0.06 m thick at 91.15 and 91.50 m, posts every 1.5 m (M).

## Cab and roof

- **Cab wall, glass and fascia lie in one plane on each side,** leaning out 14.5 degrees. Wall and glass share their eight points at the sill: no ledge, lip or gap.
- **Panes:** 16. One on each straight side, three on each diagonal one, flat.
- **Posts:** closed boxes 0.18 m wide (F, May 2007) and 0.12 m deep, centred on the glass, at the eight corners and at a third and two thirds of each diagonal side. Each runs from the walkway to the ceiling's edge.
- **Rim:** 0.30 m thick at the top, its inner face leaning in to meet the roof deck.
- **Ceiling:** the dark underside of a closed slab. Its edge stands at 95.30 m, 0.60 m back from the fascia's inner side, and rises 0.35 m inward.
- **Penthouse:** a regular octagon, straight up from the deck. **Rail** round its roof at a 4.05: white, rails at 99.3 and 99.95 m, posts every 1.6 m, 0.06 m thick.
- **Radar:** a round platform, radius 2.1, top 99.5 m, 0.15 m thick, on four legs 0.12 m thick; its rail at 100.5 m; a mast 0.5 m across to 101.2 m; the bar 7.2 m long, 0.35 m high and deep, 101.2 to 101.55 m, along X (S).
- **Whips:** 0.06 m square, one 0.25 m inside each rim corner. The one at (-1.78, -6.95) to 103.9 m (D height, S place), the others to 102.6 m (M, 0.5 m).

## Base building and yard

These lie on their own axes: **p** along bearing 90.65, **q** along 0.65, zero at the shaft's axis. A point is X = 0.9961 p - 0.0880 q, Y = 0.0880 p + 0.9961 q.

| Part | Build | Basis |
|---|---|---|
| Main block **[C10]** | p -12.90 to 6.15, q -53.15 to -11.1; parapet 9.85 m, 0.3 m thick; roof 9.55 behind it, falling to 9.20 at 7.6 m from the wall | L |
| North-west part **[C11]** | p -9.6 to -6.0, q -11.1 to 6.5, and p -6.0 to 0.6, q 2.0 to 6.5; roof 8.3, parapet 8.6 on the west and north only. It runs into the shaft | L |
| West strip | p -12.90 to -9.6, q -11.1 to 6.5; roof 5.05, parapet 6.3 | L |
| Low roof by the shaft | p -6.0 to -3.0, q -10.0 to -3.3; 3.2 m | L |
| Plant block | p 11.65 to 17.95, q -31.7 to -18.1; roof 4.45, parapet 5.2 | L |
| Yard walls, 0.3 m thick, 3.1 m high | p 17.5 from q -31.7 to -52.9; q -52.9 from p 6.15 to 17.5 with a gap p 8.0 to 11.0; a pen p 11.8 to 17.5, q -58.8 to -54.8, open to the south between p 13.3 and 16.0 | L |
| North pen | walls 3.5 m high: q -11.1 from p 11.2 to 18.0, p 17.9 from q -11.1 to -15.3 | L |
| Coolers | boxes to 2.4 m: p 8.5 to 11.0 and 13.2 to 15.7, both q -49.5 to -44.4; one to 2.2 m, p 8.7 to 11.0, q -36.1 to -33.8 | L |

- **Upper window band,** 4.90 to 7.70 m, flush: south wall from corner to corner, west wall q -53.15 to -19.17 **[C9]**, east wall q -53.15 to -17 (M). Two rows of four panes on the north-west part's west wall as well **[C9]**. Three rows, pale bars 0.08 m wide at 5.85 and 6.75 m, panes 1.53 m wide.
- **Seams:** level lines at 3.90 and 8.75 m, 0.90 of the wall's colour **[C12]**. Walls below 3.90 on the south and east are dark grey block, courses 0.2 m in the normal map.
- **West wall, lower windows [C8]:** 20 single windows 1.13 m wide, 1.65 to 2.50 m, one to each bay of 1.53 m from q -49.77 to -19.17, over a pale line 1.40 to 1.60 m (M, May 2007, 0.5 m).
- **South wall, ground floor** (F): window p -11.4 to -8.5, 1.0 to 2.3 m; door p -8.2 to -7.2, 2.4 m; grey double door p -5.3 to -2.8, 2.6 m; grey door p 1.0 to 2.2, 2.4 m.
- **Roof:** a dark drain line 0.35 m wide along p -9.6, q -50 to -14, in the texture. No other gear.
- Everything runs down to -3 m. Undersides of blocks that overlap differ in depth by 3 cm.

## View from inside the cab

| Angle at the eye, 93.0 m | Straight sides | Diagonal sides |
|---|---|---|
| Glass head | 15 up | 17 up |
| Glass sill | 7.5 down | 9 down |
| Low rail | 12 down | 14 down |
| Upstand | 17 down | 19 down |

Between 25 degrees down and 15 up nothing may show but posts, the low rail, the upstand and the walkway: no line at the sill, no inside of the collar, and no roof gear through the ceiling.

## Eye height and manifest

| Terrain flattening | Ground the app draws at the axis (read 30 December 2026) | Eye in the model at `height` 86.0 alone | With `heightAboveGround` |
|---|---|---|---|
| On (default) | 88.1 m elevation | 93.0 m | 93.0 m |
| Off | 90.2 m | 90.9 m, under the sill, only until the ground is known | 93.0 m |

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 38.939085, "lon": -77.448709, "height": 0, "rotation": 95.7 },
  "replaces": ["way/1112600056", "way/1112600057", "way/983406424"]
}
```

- `cameraPosition`, written by this script alone: `{ "lat": 38.939085, "lon": -77.448709, "height": 86.0, "heightAboveGround": 93.0, "heading": 345.3 }`. The heading is the bundled one.
- Use `install` in `scripts/scenery/common/manifest.py`, version 1.0.0. No `removes` and no `flashingLight`.

## Materials

Eleven, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shaft_concrete` | Shaft | `#C9C5BC` | 0.85 | 1 |
| `collar_precast` | Flare, bands, parapets | `#D4CFC4` | 0.85 | 1 |
| `tan_panel` **[C6]** | Four panels under the skirt | `#B2A591` | 0.75 | 1 |
| `skirt_metal` | Skirt roof, eave, upstand | `#7F858A` | 0.85 | 1 |
| `cab_metal` | Cab wall, fascia, penthouse, roof deck | `#54585B` | 0.75 | 1 |
| `cab_glass` **[C2]** | Cab panes only | `#14191C` at the sill to `#2A3338` at the head | 0.10 | 2, as factor 0.08 and colour 25 |
| `band_glass` **[C1]** | Window strip, balcony backs and rails, base windows | `#1E252A`; bars `#B9BDBF` in the texture | 0.60 | 1.5, as factor 0.3 and colour 5.0 |
| `base_grey` | Base walls, yard walls, louvre blades | `#6A6D6E`; block walls 0.85 of it by vertex colour | 0.70 | 1 |
| `pale_top` | Base roofs, wall caps, white rails, radar | `#D9D5CB` | 0.90 | 1 |
| `dark_gap` | Posts, ceiling, soffit, louvre gaps, holes; whips and pipe rail `#7F858A` from a lighter strip | `#3A3C3E` | 0.90 | 1 |
| `obstruction_light` | The lamps, nothing else | `#C4756F` | 0.50 | 1 |

**Pass in the app,** noon, sunlit, medians. The photo column is what the bases were worked back from.

| Surface | In the photos | Pass |
|---|---|---|
| Shaft | L* 74, C* 8 (March 2006, sun); L* 63, C* 1 (June 2026, overcast) | L* 56 to 72, C* under 8 |
| Collar | L* 69 to 72, C* 3 to 5 | L* 60 to 75, 2 or more lighter than the shaft |
| Skirt roof | L* 37 (2006), 48 (2007) | L* 32 to 50 |
| Fascia | L* 14 to 21 | L* 14 to 30, C* under 6 |
| Tan panels | L* 54, C* 16 (2006); L* 55, C* 5 (2026) | L* 45 to 60, C* 6 to 11 **[C6]** |
| Base walls | L* 30 (2006), 44 (2026) | L* 28 to 45 |
| Cab glass; other glass | dark; L* 8 to 14 | L* 5 to 30 **[C2]**; 8 to 25 with b* under 0 **[C1]** |

- The tan is a sourced accent, over the guide's C* 8. No other material goes over 8 but the lamps.
- Judge colour in the app only, and change only the base that misses. Contact darkening as in the guide's section 8.

## Left out, and at which distance details end

- **To 100 m:** bars, joints, holes, rails, brackets. **To 1.5 km:** bands, window strip, louvres, tan panels, whips. **Beyond:** outline and three tones.
- **Left out at every distance:** cameras and dishes on the balconies, floodlights and lamps on the base, the caged ladder, the cable on the shaft, lightning rods, vents, doors on the shaft, the sign.

## Budget

Aim for 22,000 triangles; the limit is 60,000. The GLB stays under 5 MB, aim 2. Five images: a shaft tile, base and normal, 1024 px, wrapping both ways; one trim sheet, base, normal and glow, at most 2048 px. Cab, roof and radar about 7,000; collar, balconies and rails 8,000; shaft and flare 3,000; base and yard 4,000.

## Night

| Part | Light (linear) |
|---|---|
| Cab glass | (0.044, 0.041, 0.038) at the sill to (0.030, 0.028, 0.026) at the head; posts 0 |
| Window strip **[C7]** | 0.40 cool, (0.328, 0.352, 0.40), at the head to 0.65 of it at the sill, on 6 of the 52 panes in runs of two or three (S) |
| Base, upper band **[C7]** | The same ramp over the band's whole height, on a quarter of the bays in runs of two to five (S) |
| Balconies, lower windows, everything else | 0 |

**Lamps:** four closed balls 0.5 m across, each on a post 0.08 m thick, steady, emissive (1.0, 0.05, 0.02): centres at X, Y, height -6.5, 0, 97.7; 6.5, 0, 97.7; 0, -3.9, 100.4; 0, 3.9, 100.4.

## Stills

**Solved** cameras go into `views.photo` as given: eye in Blender metres, yaw anticlockwise from +X. Photos are linked in the dossier; local copies lie in `.tmp/refs/mwaa/` and `.tmp/refs/present/` of the worktree `X:/dev/towercab-3d.wt/tc3d-469` until the sweep.

| View | Camera | Compare with |
|---|---|---|
| 1. South, whole | Solved: eye 182.46, -1130.61, 6.71; yaw 97.776, pitch 2.207, roll -0.140; focal 11311.5 px on 2000 by 1333. Error 1.5 px, 0.15 m | March 2006, `ct-13`. **The main view:** every height |
| 2. North-east, today | Solved: eye 334.67, 537.86, -6.72; yaw 232.765, pitch 4.954, roll -1.154; focal 2124.1 px on 1200 by 630. Error 1.6 px, 0.5 m | June 2026, `ltm2.jpg`. Outline, tones, which side carries what |
| 3. From the air | Solved: eye -71.25, -315.86, 79.77; yaw 70.138, pitch -6.382, roll 0; focal 2587.2 px on 2000 by 1328. Error 4.6 px, 0.6 m | May 2007, `ct-20`. Base, yard, roof gear |
| 4. Head from below | Bearing 160, 60 m, 2 m high, aimed at 82 m, 35 degrees (estimate) | March 2006, `ct-12`. Bands, balconies, holes |
| 5. From the cab | Eye 0, 0, 93.0, full turn in six stills of 60 degrees, day and night; again at 92.0 and 94.0 | The table in "View from inside the cab" |
| 6. Same field | 300 m and 1 km on bearing 20, 10 m high, day and night | Bands and tones |
| 7. Across the field | 3 km on bearings 0 and 270, 10 m high, 15 degrees wide, as a silhouette | Outline only |
| 8. Close | 40 m on bearings 140 and 230, day and night | Base, foot, yard |

**In the app** take 40 m, 300 m, 1 km, 3 km, 1 km zoomed to 15 degrees, straight down, and view 5, each at noon, with the sun under 10 degrees and at night, OSM buildings in frame. Take the straight-down still once more with the model off.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 60000 and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M, F and S parts within 0.25 m.

1. Triangles, GLB, images, side, materials: at most 60,000; 5 MB; 5; 2048 px; 11. Double-sided, not opaque, open edges, inward shapes: 0.
2. Height -3.0 (to -3.1) to near 103.9.
3. Shaft at 20, 40 and 60 m: 9.88 m across along both diagonals of the axes, 12.62 along X and Y.
4. a and b of every row in "Levels", by rays, near; the flare at 70.4, 72.7 and 75.0 m within 0.15.
5. Straight sides look along bearings 5.7, 95.7, 185.7 and 275.7 with `rotation` 95.7, within 0.2 degrees. The main block's walls stand on 0.65 and 90.65, within 0.2.
6. Main block corners in p and q near the table; parapets 9.85, 8.6, 6.3 and 5.2; roofs 9.20 in the middle **[C10]**, 8.3, 5.05 and 4.45.
7. Rays at 85.8 m toward the axis from 20 m out: `tan_panel` on the four straight bearings, `band_glass` on the four diagonal ones, 2 m further in.
8. Four louvres in the middle of the diagonal sides; 24 round holes; 52 panes in the strip.
9. Cab panes 16; eight edges shared by wall and glass at the sill, no open edge there; lean 14.5 degrees within 0.3.
10. Rays every 2 degrees round from the eye, 5 below to 14 above the horizon: only posts, or nothing within 10 m. From 8 to 25 below: only posts, rail, upstand, walkway or nothing within 10 m.
11. Faces turned to the eye within 7 m of the axis, 84 to 95.2 m, apart from posts, rail, upstand and walkway: 0.
12. Rays 26 to 88 degrees up, every 2 degrees round: every one meets the ceiling.
13. Four `obstruction_light` balls, 0.5 m across, at the places given. That material alone gives light by factor.
14. Glow image: over posts 0; lit panes within 3 percent of the table's ramp **[C7]**.
15. Still 1 against its photo within 3 px at the rim's, bands' and base's corners.
16. Manifest: `check_scenery.py --strict` passes; three ids; rotation 95.7; both camera heights; every other KIAD entry kept.
17. **Prove two of them by breaking the model:** turn the base onto the tower's axis, and put a cap at 84 m. Checks 5 and 11 must fail.

**In the app:** the eye 93.0 m over the model's ground within 0.05, flattening on and off; the ground within 0.3 m of the table, else `height` is worked out again as ground + 93.0 - 95.1 and reported; none of the three outlines shows; night cab L* 5 to 13 with C* under 8; no level top over L* 80; no gap at the foot, flattening on and off.

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Lamps: number, places, flashing | Four, steady |
| Whips today, one by one | Eight |
| Night look of anything but the cab | As in "Night" |
| Depth of the balconies; the walls behind the shaft | 2.0 m; plain |
| Anything changed after June 2026 | As in June 2026 |
