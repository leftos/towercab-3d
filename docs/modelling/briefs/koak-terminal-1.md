# Brief: KOAK Terminal 1

Issue TC3D-578 (Model KOAK: Terminal 1). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the [KOAK dossier](../dossiers/koak.md#terminal-1). Read [the modelling guide](../README.md) and the lessons of [KOAK](../koak.md) and [KSJC Terminal B](ksjc-terminal-b.md) first. Where this brief differs from the dossier, this brief wins.

- **Basis letters** P, L, A, M, F, I are the dossier's. **N** is measured on the NAIP photos of May 2022 and 2024. **S** is an estimate settled here: build it as given.
- Nothing is measured on Esri, Google or Bing imagery. No airline name, logo, flag or sign.
- A photo miss smaller than the stated error is no reason to change a number. A larger one is reported with its size, and the number is built meanwhile.

| | |
|---|---|
| Script | `scripts/scenery/koak/terminal_1.py` |
| Output in `scenery/KOAK/` | `terminal-1.glb`, no role |
| Origin | Middle of the main block, 37.712280, -122.214484 |
| Zero height | 2.40 m elevation, the apron's level |
| Blender +X is **u** | Bearing 36.8, toward the kerb |
| Blender +Y is **v** | Bearing 306.8, toward the cargo area and the tower |
| `rotation`, and the axis for `views.at` | 36.8 |
| Hides | way/23476550, whole |
| Pieces meant to float free | None |

**The hall's own frame:** centre u 228.33, v -61.85. R is the distance from it, T the compass bearing from it. A point is u = 228.33 + R cos(36.8 - T), v = -61.85 + R sin(36.8 - T).

## Rulings

| Point | Ruling and reason |
|---|---|
| Ticketing hall | **Built.** Its demolition is planned for 2030 and nothing had started by November 2026 |
| Extent | **All that way/23476550 covers:** hall, end vault, joining blocks, main block, wing, concourse |
| Red lamps | **None.** No record or photo proves one |
| Lamp masts on the concourse's edges | **Built, 12.** They stand on the walls and are the tallest things here |
| Boarding bridges | **Left out.** The four fixed corridors they start from are built, since they are part of the building |
| Two trailers behind the hall; signs, street lamps, planters | **Left out.** OSM has the trailers as way/468777903 and way/468777916, and they stay |

# What a controller and a pilot notice

The cab's eye is at u 247.7, v 1001.8, about 69.7 m above this model's zero. All of it lies 3.1 to 4.0 degrees below the horizon. At 950 m one metre is 1.8 pixels at 60 degrees and 7.7 at 15.

| Part | Distance | Bearing |
|---|---|---|
| Wing, north end | 919 m | 142.5 |
| Hall, north-west end | 933 m | 133.1 |
| Hall, back, middle | 966 m | 136.4 |
| Main block, near corner | 990 m | 139.1 |
| End vault | 1,100 m | 136.3 |
| Concourse, far end | 1,103 m | 154.3 |

In order:

1. **A grey fan of ripples** low on the left: the hall's vaults, seen from behind, darker than every roof round it.
2. **The wing, nearest,** with a white roof over blue-grey walls. Two of its sides face the tower: the north-west end with one dark band, and the long side at u 18.2.
3. **The white square of the main block,** with a deep shadow under its eaves and pale ducts on top.
4. **The concourse running off to the right,** pale, bent twice, with dark window bands broken by plain wall.
5. **Twelve thin dark masts** along the concourse.

From the runways a pilot sees the concourse's gabled end and south side, the main block behind. Only a driver sees the kerb front.

## Eight things that must be right

1. **The vaults are waves, not half pipes.** Each is a sine arch with a sharp valley, high at the kerb, lowest at R 164, and up again at the back.
2. **They fan out.** 6.83 m wide at the back, 5.40 m at the kerb. No two are parallel.
3. **The hall is greyer than the white roofs round it,** by 6 to 13 L\*; three of its vaults, k 0, 3 and 4, are paler by about 6.
4. **The concourse's glass leans out at its head,** under a dark sloping panel. In section it is a sideways V that sticks out 1.25 m. The dossier's first text had it the wrong way round.
5. **The main block's roof is a grid of 7 by 7 square umbrellas.** Slits cut its eaves every 10.27 m, and the eaves' underside curves down to the wall.
6. **The wing's walls are blue-grey panel,** much paler than glass, with one dark band.
7. **The ridge is a soft one.** The concourse roof falls only 1.1 m in 13.5 m.
8. **The end vault is one big wave across v,** crosswise to the hall's.

# Parts and sizes

## Ticketing hall, T 216.55 to 275.28

**27 vaults of 2.175 degrees,** one continuous sheet. Valleys lie at T = 216.55 + 2.175 k, k 0 to 27. With w from 0 to 1 across a vault, the top surface is **h = V + (C - V) sin(pi w)** (L; half the returns within 0.03 to 0.06 m).

| R | 142.2 | 144 | 146 | 148 | 150 | 152 | 154 | 156 | 158 | 160 |
|---|---|---|---|---|---|---|---|---|---|---|
| **C**, crown | 7.95 | 7.78 | 7.52 | 7.24 | 6.96 | 6.71 | 6.43 | 6.15 | 5.88 | 5.60 |
| **V**, valley | 6.55 | 6.35 | 5.91 | 5.55 | 5.39 | 5.32 | 5.17 | 5.00 | 4.90 | 4.85 |

| R | 162 | 164 | 166 | 168 | 170 | 172 | 174 | 176 | 177.5 | 179.3 | 180.0 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **C** | 5.33 | 5.25 | 5.29 | 5.44 | 5.59 | 5.76 | 5.92 | 6.05 | 6.16 | 6.30 | 6.35 |
| **V** | 4.82 | 4.80 | 4.77 | 4.74 | 4.74 | 4.76 | 4.77 | 4.85 | 5.14 | 5.58 | 5.75 |

- Smooth along R and across each vault, a hard edge in every valley. At least 12 steps across and 16 along.
- **Two skins,** 0.15 m apart (F). Both free edges show that thickness.
- **Back wall,** R 179.4, up to 2 cm inside the shell, in `shell` at 0.85, all the way up. Under each arch it shows as a shaded half-moon, L\* 33 in photograph 4 against 5 in the yard.

### Behind the hall

| Part | Place | Height | Basis |
|---|---|---|---|
| Roof strip | R 179.8 to 189.6, T 237.5 to 275.38, up to the north-west roofs, and on between shell and square block to the bridge | 5.02 at R 182, 5.10 at 186, 5.17 at 189.6. `shell` at 0.94 to R 186.8, then a pale metal edge in `steel_pale` to R 189.6 | L; its tones N, L |
| Its edge | R 189.6 | A pale band 0.35 m high, `steel_pale` | M |
| **Open yard under it** | Recess 6 m deep in `dark_gap`; floor at 0.30 falling outward; soffit rising inward; closed ends | Head at 4.65 | S |
| **16 white domes** | R 180.9, T = 216.55 + 2.175 (k + 0.5), k 11 to 26 | 1.6 by 1.5 m, 0.42 m high, flat-topped, `roof_white` | L |
| North-west block | Corners 142.3, 92.2; 130.2, 112.0; 127.1, 110.4; 139.2, 90.6 | 4.45 for the 9.9 m nearest the hall, then one step down to 4.10 | L |
| Its lean-to, a low gable | Between that block and the strip's end, 3.4 m wide, from 8.0 to 25.3 m from the block's end at the hall | Ridge 4.55 falling to 3.65, eaves 0.46 lower | L |
| Shelf along the end wall | T 275.4 to 276.4, R 160 to 180 | 4.21, `roof_white` | L |
| **Awning** before it | R 148.2 to 160, 2.5 m out from the end wall | 5.05 at the wall falling 0.30 a metre; `awning_blue` down to 3.75, `dark_gap` below | L, N, photographs 1 and 5 |

These blocks are `shell` at 0.93, their tops `shell`, the shelf's `roof_white`. From the back they are blank.

### Kerb front

No controller sees it: plain, right in rhythm, budget last.

| Part | Place | Height | Basis |
|---|---|---|---|
| Steel canopy, plate 0.10 m thick | R 139.3 to 143.5, the last purlin; T 216.5 to 275.4 | 6.83 at R 139.3, 6.30 at 141.8, then falling as if to 5.60 at 144.8 | L; its end M, photographs 1 and 5 |
| Rafters, 0.20 by 0.35 m | On every valley line, under the plate and on to the concrete column, at both ends to the round post. A bar 0.10 by 0.14 m along the road's edge hides their ends | Follow it | M, photograph 5, film at 34 s |
| Lighter rafters, 0.12 by 0.25 m | One between two valleys, to the last purlin | Follow it | M, photograph 5 |
| Purlins, 0.12 by 0.20 m | R 140.2, 141.8, 143.4 | Under the plate, 1 cm inside the rafters | F |
| Round posts, 0.40 m | R 144.8, at both ends only | To the rafter | M, film at 34 s |
| Concrete columns, 0.6 by 0.7 m, with a bracket to each side | R 147.8, every valley line, 28 | To the valley, 2 cm inside; brackets from 3.85 to 4.97 | M, 0.5 m; brackets photograph 5 |
| Beam from column to column, 0.4 m high | R 147.8 | 4.6 to 5.0 | F |
| One cross brace, two arcs that are one piece 0.37 m deep in the middle | Between the last two columns, T 273.1 to 275.3 | 3.3 to 5.0 | M |
| Glass wall | R 152 | Ground to the shell | I |
| Floor under the canopy, `dark_gap`, which covers the white roof the aerial picture shows there | R 139.6 to 152.05, T 216.55 to 275.28; its front face goes down to the skirt's foot | 0.15 at R 139.6 rising to 0.25 at the glass | S; shaded pavement in photograph 5 |

- Glass: pale rails at h 1.0 and 3.2, bars every 1.4 m, in the image. From R 152 back to R 180 both end walls are `shell` at 0.93, closed up to the shell.
- **The ends** show an edge beam 0.5 m deep along the outer valley line (M).

## End vault and joining blocks

**End vault:** u 52.2 to 81.6. Top over v (L):

| v | -94.8 | -92 | -91 | -90 | -89 | -88 | -87 | -86 | -85 | -84 | **-82.5** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| h | 7.10 | 7.30 | 7.46 | 7.68 | 7.98 | 8.34 | 8.65 | 8.90 | 9.08 | 9.21 | **9.27** |

The other half is its mirror image about v -82.4, and ends at v -69.8.

- `roof_white` at full tone, its underside `shell`, 0.25 m thick, smooth. It is as white as the wing's roof in four NAIP years. Walls 0.6 m inside its edges in `wall_cream`. The kerb end, u 81.0, is glass from the ground to the shell, bars 2.0 m apart (F). The other end is plain (S).
- **It ends free of the kerb canopies** of way/307358539, which start at u 82.9.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Low roof between hall and end vault | 52.0 to 81.4, -69.8 to -61.9 | 4.55 | L |
| **Square block** | Corners 36.0, -0.5; 36.0, 8.0; 44.0, 27.4; 63.0, 19.6; 55.0, -2.6; under the eave it runs on to the main block's wall, up to v 8.0, so that no slot is left | 6.45 along the west side rising to 7.05 along the east | L; S under the eave |
| **Bridge** to the hall, bent a little at u 46 | North side 32.5, -0.35; 46.0, -1.45; 58.0, -3.65. South side 32.5, -10.40; 46.0, -11.72; 56.5, -14.00 | Roof 8.60 along the north side falling to 8.36 along the south, behind a rim at 8.93 | L |
| Duct on it | Along the whole north side, 0.85 to 2.35 m in from it, to u 57 | 9.39 | L |
| Pipe on it | Across the end at the hall, from 52.85, -12.85 to the duct at 54.75, -5.30, 0.95 m wide | 9.25 | L |
| Box on it | Corners 41.5, -8.45; 49.4, -9.60; 49.8, -6.95; 41.9, -5.80 | 10.15 | L |
| Low roof beside it | Corners 40.0, -12.0; 54.0, -15.0; 52.2, -22.5; 38.6, -20.0 | 4.31 | L |
| Low block at the main block's south side | 17.0 to 29.5, -38.4 to -32 | 4.43 | L |

Walls `wall_cream`; the square block's roof `wall_cream`, the low roof beside the bridge `shell`, the others `roof_white`. The bridge runs through the eaves to the main block's wall and has a glass band at h 6.2 to 7.6 on both sides (S).

## Main block

- **Roof:** a square, u -35.9 to 35.9, v -36.1 to 35.4 (L). Top 12.00 at the edge. Behind a rim 0.6 m wide it starts at 11.86 and falls 0.05 m to the middle (S, against a level face).
- **22 slits,** 0.8 m wide and 0.9 m deep (L, 0.15 m). In the edges along u at u -25.7, -15.5, -5.1, 5.3, 15.7, 26.1; in those along v at v -26.4, -16.0, -5.8, 4.7, 15.0, 25.5. The raised L closes the two at v -16.0 and -5.8 on the concourse's side.
- **Fascia:** upright, 12.00 down to 11.50, `steel_pale`, with a line 0.12 m under the top in the image (M, 0.1 m). Its lowest 0.1 m stands back 0.08 m (M, photograph 4).
- **Underside:** curved, by the distance in from the edge (M, 0.2 m). `wall_cream` at 0.70.

| In from the edge | 0 | 1.0 | 2.0 | 2.8 | 3.4 |
|---|---|---|---|---|---|
| h | 11.50 | 11.40 | 11.10 | 10.70 | 10.25 |

- **Walls** stand 3.4 m in, on all sides (M, 0.3 m). Glass band h 7.3 to 10.25, bars every 1.71 m, one level bar at 9.75. `wall_cream` under it.
- In the south-west the roof of way/96845282 runs up to this block. It stays; close the wall behind it.

| On the roof | Plan, u and v | Top | Basis |
|---|---|---|---|
| Plant house | 14.9 to 27.0, 7.8 to 14.7 | 16.0 | L |
| Duct, long | -16.3 to 14.9, 9.8 to 13.2 | 14.2, and 14.8 from u 6.5 on | L |
| Duct, west leg, its corner rounded | -16.3 to -13.0, 0.6 to 9.8 | 14.2 | L |
| Duct, south | 5.8 to 30.6, 3.6 to 5.8 | 16.0 | L |
| Duct, east, joining the south one to the plant house | 28.3 to 30.6, 5.8 to 12.2, then 27.0 to 28.3, 10.4 to 12.2 | 15.75 | L |
| Duct, leg and foot | 10.7 to 13.0, -6.6 to 3.6; 7.0 to 10.7, -6.6 to -4.7 | 14.5; 14.8 | L |
| Pipe run, one low closed box | -35 to 35, -1.0 to 0.6 | 13.2 | L |
| **Raised L** at the concourse | -38.3 to -35.5, -19.8 to 2.9; and -45.2 to -38.3, -19.8 to -13.0 | 12.62 | L |

- Ducts and plant are closed boxes that go down into the roof, in `plant`; the ducts 1.8 m high at least.
- The raised L goes down to the neck's roof in `wall_cream`. Its south-west face has two flush dark slots, h 11.7 to 12.05: u -44.8 to -43.7 and -43.1 to -40.8 (M, 0.3 m).

## North-west wing

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Wide part | -30.4 to 18.2, 32.0 to 87.0 | 7.15 at u -30.4, 7.70 at u -14, 7.25 at u 1.6 | L |
| Narrow part | -20.3 to 18.2, 87.0 to 117.3 | 7.28 at v 88, 6.72 at 116 | L |
| **Upstand,** 0.3 m thick | v 117.3 from u -20.3 to 18.2; u 18.2 from v 86 to 117.3; u -20.3 from v 105 to 117.3 | 8.52 | L |
| Raised edge along the west side | u -30.4 from v 32 to 87, on round the corner to u -20.3 and up to v 105 | 7.70 | L |
| Upper block | 1.6 to 18.2, 42.6 to 86.0 | 9.70, behind a rim at 11.03, 0.45 m wide | L; FAA film |
| Two plant boxes on it | 5.7 to 9.6, 48.7 to 59.1; 5.7 to 9.2, 69.7 to 80.0 | 12.60; 11.62 | L |

- Walls `wing_panel` from the ground to the roof's edge, upright joints every 3.0 m and one level joint at 5.4 (F). Roofs `roof_white`, their rims `steel_pale`, 0.15 m high in the wall's face.
- **North-west end:** one dark glass band, u -20.0 to 7.0, h 2.6 to 5.2. East of it plain panel (M, 0.5 m, FAA film).
- **Long side at u 18.2:** a dark open bay, v 68 to 102, h 0 to 3.2, and two dark openings, v 38 to 41, h 0 to 3.0, and v 55 to 60, h 1.5 to 3.5 (F). All flush cells in `dark_gap`.
- **West side:** glass band h 2.6 to 5.0, v 40 to 84, largely behind the corridor (S).

## Concourse

A soft gable on three straights. By distance from the ridge line (L):

| Distance | 0 | 2 | 4 | 6 | 8 | 10 | 12 | 13.4 |
|---|---|---|---|---|---|---|---|---|
| h | 9.42 | 9.20 | 8.95 | 8.75 | 8.53 | 8.36 | 8.30 | 8.28 |

The outer 0.3 m is a rim, top 8.66. Two raised edges stand over the roof (L):

- **At both ends,** 0.3 m thick, climbing straight from 8.66 at the eaves to 10.04 over the ridge (photograph 10 too).
- **Across the roof 0.95 m beyond the outer bend,** 0.45 m wide, of the same height.

| Straight | Ridge from, to | Walls | Basis |
|---|---|---|---|
| First | -58.0, -5.5 to -104.2, -5.5 | v 8.2 and -19.2 | L |
| Slanted, turned 30 degrees | -104.2, -5.5 to -153.5, 23.1 | 13.5 m either side of the ridge | L |
| Outer | -153.5, 23.1 to -261.7, 23.1 | v 36.5 and 9.8 | L |
| **Neck,** climbing | -58.0, -5.5 to -36.0, -5.5 | v 3.2 and -19.5 | L |

- **Neck:** ridge 8.85 at u -57, 9.45 at -51, 10.05 at -45, 10.45 at -40.5. Across it the roof falls 0.55 m in 6 m, then 0.15 m to the edges. It runs into the raised L and under the eaves to the main block's wall. A step of 0.4 m shows at u -58.
- **Walls** `wall_cream`: full tone from h 4.6 up, 0.93 below. Under the roof's edge a metal rim, 0.30 m high, `steel_pale` (M).
- **Joints:** upright, every 5.6 m, counted from the ridge on the end wall (M, 0.5 m) and from u -261.7 on the sides (F).

### Bays, blocks and corridors

| Part | Plan, u and v | Roof | Basis |
|---|---|---|---|
| North bay | -247.7 to -227.6, out to v 39.75 | 8.00, rim 8.40 | L |
| **Small north bay** | -188.0 to -180.8, out to v 39.1 | 7.43 | L |
| South bay | -241.4 to -214.0, out to v 6.4 | 8.00, rim 8.35 | L |
| Slanted bay | Corners -130.0, 28.5; -112.0, 18.3; and back to the wall | 7.95, rim 8.2 | L |
| **End bay** | -265.0 to -261.7, 10.7 to 18.2 | 7.48 | L |
| **Low block at the end** | -265.1 to -261.7, 25.0 to 31.7 | 3.47, rim 3.93 | L |
| Corridor at gate 3 | -57.8 to -37.0, 5.2 to 7.6 | 6.40 at the west end falling to 5.20 | L |
| Corridor at gate 6 | -107.0 to -99.3, -21.6 to -19.2 | 6.57 | L |
| Corridor at gate 10 | -236.5 to -218.5, 4.0 to 6.4 | 6.62 | L |
| Corridor along the wing | -31.7 to -30.5, 37 to 88.3; -31.7 to -20.8, 87.1 to 88.3; -22.9 to -20.8, 88.3 to 120.5 | 5.77 to v 85; 5.40 at 93; 5.86 at 105; 6.63 at 120 | L |

- **Corridors** are closed boxes 2.7 m high, underside at roof less 2.7 m, on posts 0.3 m thick every 8 m (S). `steel_pale` at 0.93, roofs `roof_white`. Each ends 3 cm inside the wall.
- **The end bay** has two dark panes facing outward, v 13.6 to 18.0, h 4.6 to 6.2, one pale bar between.
- **The low block** has a window facing outward, v 25.8 to 30.8, h 1.1 to 2.7, three panes by two (M).
- **Four plant boxes** across the ridge, `plant` (L): u -239.1 to -236.2, v 19.2 to 27.8, top 11.15; u -165.2 to -162.6, v 18.5 to 28.2, top 10.92; corners -147.2, 15.8; -143.4, 22.3; -145.6, 23.6; -149.4, 17.1, top 10.43; u -62.7 to -60.2, v -8.6 to -0.8, top 10.46.

### Window bands

| h | Out from the wall | What |
|---|---|---|
| 7.10 | 0 | Top of the shade, on the wall |
| 6.22 | 1.25 | Shade's lower edge, a pale bar 0.10 m high (L) |
| 4.60 | 0 | Foot of the glass, on the wall (M, 0.3 m) |

- **Upper face `shade_panel`, lower face `glass_dark`.** Bars every **1.52 m** cross both, in line, 0.08 m wide, pale, in the image (M). Closed triangular ends in `wall_cream`.

| Side | Bands |
|---|---|
| Outer, north | u -261.7 to -247.8; -226.5 to -218.5; -214.6 to -205.5; -201.0 to -188.2; -180.6 to -155.5 |
| Outer, south | u -261.7 to -246.5; -213.8 to -194.0; -187.8 to -167.0 |
| Slanted, north | From -138.3, 30.0 to -132.6, 26.7; and -111.9, 14.7 to -106.9, 11.8, both on the wall |
| Slanted, south | From -153.1, 7.3 to -112.4, -16.2, on the wall |
| First, both sides | u -98.3 to -71.3 |
| End, u -261.7 | v 18.4 to 33.5 |

All L: the shade's returns begin and end there, within 0.5 m. Everything between is plain wall.

**Dark ground floor,** `dark_gap`, flush cells from the ground to h 3.2, with pale piers 0.8 m wide every 6.1 m (F): first straight, both sides, u -100 to -68; slanted bay, whole front; slanted north, under the first band; outer south, u -213 to -168. Elsewhere plain wall. The openings run on down to the foot of the skirt, so that lower ground shows no pale strip.

### Lamp masts

Twelve (L, 0.3 m), at u, v: -261.2, 10.2; -261.1, 36.2; -221.0, 10.2; -221.0, 36.2; -174.0, 10.2; -174.0, 36.2; -150.2, 5.9; -142.9, 31.8; -107.6, -18.7; -100.5, 7.3; -64.6, -18.7; -64.5, 7.4.

- Each stands on the roof's rim. 0.30 m thick at the foot, 0.20 at the top, eight sides, top at **21.9**. A crossbar 2.1 m long along u, 0.35 m square, at the top. `plant` at 0.45, since the film shows them dark.

## Geometry, image, or left out

| | |
|---|---|
| **Geometry** | Shells, strips, domes, canopy, rafters, columns, brace; roofs, slits, eaves, ducts, plant; bays, blocks, corridors, V-shaped window bands; masts |
| **Flush cells** | Open bays of wing and concourse, slots in the raised L |
| **Image** | Glass bars, rails, joints, fascia line, corrugation of the canopy |
| **Left out** | Boarding bridges, antennas, cables, vents, small pipes, stairs, fences, trailers, lamps under the canopy as objects, all signs, everything inside |

# Materials

Twelve, all opaque and single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shell` | Vaults, columns, the hall's back and end walls, strip, low blocks | `#C4C3BD`; valleys 0.90, fading out over a fifth of the width | 0.90 | 1 |
| `roof_white` | Roofs of main block, wing, concourse and end vault; three vaults; shelf; domes | `#E4E5E3` | 0.90 | 1 |
| `awning_blue` | Awning at the hall's north-west end | `#6F86A6` | 0.85 | 1 |
| `wall_cream` | Concourse, main block, end vault's walls, joining blocks, square block's roof | `#CFCCC0` | 0.88 | 1 |
| `wing_panel` | Wing | `#A1ADB1` | 0.50 | 1 |
| `glass_dark` | All glass that is lit at night | `#14191C` foot to `#2A3338` head | 0.12 | 2 |
| `glass_unlit` | Glass that stays dark at night | The same, from the same image | 0.12 | 2 |
| `shade_panel` | Sloping panels over the concourse glass | `#55595A` | 0.60 | 1 |
| `steel_pale` | Fascias, rims, the strip's edge, canopy steel, posts, corridors | `#D0CDC6` | 0.85 | 1 |
| `canopy_under` | Underside of the kerb canopy | `#A39C94` | 0.80 | 1 |
| `plant` | Ducts, plant, masts | `#B9BDBF` | 0.85 | 1 |
| `dark_gap` | Yard, open bays, under the awning, floor under the kerb canopy | `#3A3C3E` | 0.90 | 1 |

**Where the colours come from:**

| Part | Measured | Read as |
|---|---|---|
| Vaults | `#ACA7A4`, L\* 69, in sun (October 2022); 9 L\* under the white roofs (NAIP 2022) | Grey, never cream |
| Concourse end | `#D3CFBB`, C\* 11, in sun (August 2026); `#A8A192` (October 2022) | Warm. The base stays at C\* 6: the film is yellow |
| Shade and glass | L\* 36 and 23 beside that wall at 83 (August 2026) | Two dark tones, not one |
| Wing | L\* 44 beside the concourse's north wall at 51, same light and same direction (FAA film, 2021) | A mid grey-blue, not glass |

- **Worked out for the app, sun, factor 0.58:** `roof_white` L\* 72, `wall_cream` 65, `shell` 62, `wing_panel` 54. Judge colour in the app only and change only the base that misses.
- **Tones of the vaults' upper skin,** in vertex colour (N): 0.98 up to R 148, 0.94 from R 150 to 174, 1.0 from R 176; vaults k 0, 3 and 4 in `roof_white` with these tones times 0.84; between vaults up to 1.5 L\* at random; none over 1.0.
- **Images:** five, drawn by the script, none over 1024 px: glass sheet, colour and glow; concrete tile, colour; wall and panel tile, colour; canopy ribs, relief. Tangents wherever there is relief. The guide's rule on joints holds.

# Night

Values are linear. A traveller's film of the kerb at 4 in the morning (`vids/vlog.mp4`, its file dated 5 October 2024) shows the canopy's underside, the shell over it and the hall's glass brightly and evenly lit in near white. **No view of the airside by night was found: those levels are S.**

| Part | Level and tone |
|---|---|
| `canopy_under` | 0.55 neutral, factor (0.550, 0.462, 0.352) (F) |
| Hall glass | 0.60 neutral, all lit, head 1.0 to foot 0.65; bars 0 (F) |
| End vault's kerb glass | 0.50 neutral (S) |
| Concourse glass | 0.45 neutral, 85 percent lit, in runs of whole bands (S) |
| Main block's band | 0.40 neutral, 85 percent lit (S) |
| Wing's bands | 0.35 cool, half of them (S) |
| Shade panels, yard, half-moons, masts, shell, everything else | 0 |

- **Dark at night** (S): the bridge's band, the wing's west band, one bay in each side of the main block (24 of 152 panes), and three bands of the concourse, 15 percent of their length: outer north u -226.5 to -205.5, outer south u -213.8 to -194.0.
- Mast lamps stay dark: they light the apron, not themselves. By day nothing glows.

# Building and judging

**To build with:** `carry`, `chain`, `pillar`, `box`, `extrude` and `Solid.strip` in `common/mesh.py`; `skin` in `scripts/scenery/ksjc/terminal_b.py` for a roof of two skins; export, checks, stills and install as in `maintenance_hangar.py`. Do not change a file in `common/` in a way that changes another model.

## Traps to expect

- **Two shells meet in every valley.** Build the whole roof as one skin over T with a hard edge at the valleys, never 27 shells side by side.
- **Hidden level faces.** The strip runs under the shell, the neck and the bridge under the eaves, the wing's roof against its upstand. Let each fall away or end 3 to 6 cm inside. Name in `LEVELS_LEFT` only what a still has cleared.
- **A pale roof behind a parapet shows from 1 km as a dash through the wall,** also from more than 0.6 m behind it. Along the north edges of the wing's narrow part and upper block the roof therefore rises from 0.15 m under its height, 1.6 m in, to 0.25 m over it at the edge. The bays' roofs fall toward the wall by 0.14, and their rims inward by 0.2.
- **The slits cut fascia, roof and curved underside.** Give all three the same list of cuts.
- **The V of a window band is thin at its edges.** Let it go 5 cm into the wall, and turn its hidden back.
- **Bars 1.52 m apart are 2.7 pixels from the cab at 60 degrees.** If they crawl, bring their tone closer to the glass; never change the spacing.
- **The kerb lies 1 m over the apron in reality.** The app may draw it level: columns, posts and walls all run on as the skirt, 5 m down.

## Budget

Hall 26,000 triangles, kerb front 7,000, joining blocks and end vault 3,000, main block 6,000, wing 1,500, concourse and masts 7,000. **Aim for 50,000; the limit is 150,000. The GLB stays under 5 MB, aim 3.**

## Stages, in three modeller runs

| Run | Build | Judged on |
|---|---|---|
| **1. Hall and masses** | Every part as a plain mass; hall roof, strip, domes, end vault, joining blocks complete. One grey | Stills 1, 4, 9, 11; gates 1 to 7 |
| **2. Main block, wing, concourse, kerb** | Slits, eaves, ducts, wing, bays, window bands, masts, kerb front | Stills 1, 2, 3, 5 to 8, 10; gates 8 to 15 |
| **3. Materials, night, app** | Images, colours, glow, install, version, ground | All stills; gates 16 to 19; "In the app" |

Each run ends with a build that passes its gates and a note of what is open. The next starts from that script.

## Stills

Cameras in u, v and metres above zero. **Solved** ones go into `views.photo`: yaw anticlockwise from +u. The two report photos are cropped from the [cultural report](https://ceqanet.lci.ca.gov/2021050164); copies of all pictures lie in `X:/dev/towercab-3d.wt/_kept/koak-578/dossier`. Nothing of them is committed.

| Still | Camera | Compare with |
|---|---|---|
| **1. From the cab, day, dusk and night** | Eye 247.7, 1001.8, 69.7; aimed at 0, 40, 5; 60 and 15 degrees wide; 15 wide aimed at 100, 60, 5 and at -180, 25, 5 too | The order above. **The main view** |
| **2. From the air, north** | Solved, 6.3 px, 2 m: eye 381.2, 1137.6, 272.4; yaw -151.61, pitch -28.75, roll 4.72; focal 2032 px on 3840 by 2160; crop 0, 430, 800, 610, drawn three times larger | [FAA film](https://www.youtube.com/watch?v=cj-ifgjw68w), `vids/faa4k.mp4` at 2.5 s. Check: wing's near corner 183, 556; main block's near corner 46, 515. The wing's far corner, 275, 541, misses by 18 px. Trust the wing, not the concourse |
| **3. From the runway** | Solved, 3.1 px: eye -930.9, -437.6, 4.3; yaw 13.99, pitch 1.34, roll 0.13; focal 4681 px on 3840 by 2160; crop 60, 1100, 1260, 1230, drawn three times larger | [11 August 2026](https://www.youtube.com/watch?v=8WWYWP9Dcg8), `fr/dep4k_1.jpg`. Check: ridge 163, 1152; north eave 98, 1158; plant box 222, 1146. The aircraft hide part of it |
| **4. Back of the hall** | Solved, 3.3 px over hall, strip, domes and eave: eye 18.71, 36.86, 10.42; yaw 12.75, pitch -3.96, roll -0.03; focal 563.9 px on 794 by 595 | Photograph 4, `cult/c-007.jpg`. Check: valleys at the back, k 14, 18, 22, on 622, 316; 409, 300; 312, 291, which this camera misses by 4.5 to 8 px. The eave at the right lies within 10 px |
| 5. Kerb from the north | Solved, 2.5 px: eye 186.71, 52.16, 1.88; yaw 166.07, pitch 5.97, roll -0.84; focal 552 px on 794 by 595 | Photograph 1, `cult/c-004.jpg`. Check: crowns of the last, fourth and eighth vault on 353, 262; 215, 285; 78, 302; canopy tip 349, 269 |
| 6. Wing, close | Eye 45, 160, 12; aimed at 0, 90, 5; 60 degrees | Panels, band, upstand, upper block |
| 7. Concourse, north side | Eye -75, 85, 10; aimed at -115, 15, 6; 60 degrees | Bands, slanted bay, dark ground floor |
| 8. Concourse end | Eye -300, 18, 7; aimed at -261.7, 22, 5; 60 degrees | `cult/c-013.jpg` for the V of the glass, the joints and the low block |
| 9. Back of the hall, close | Eye 85, 100, 12; aimed at 97, 61, 5; 60 degrees | Half-moons, domes, strip, dark yard |
| 10. Kerb, close, day and night | Eye 178, 64, 2.6; aimed at 126, 41, 5; 60 degrees | `cult/c-008.jpg`; by night `vids/vlog.mp4` at 31 to 35 s |
| 11. Plan | Straight down, three of 200 m, middles -165, 15; 0, 20; 95, 15 | NAIP 2022 and 2024 |
| 12. Same field | Bearing 320.7 from u 0, v 60: 300 m and 1 km, 40 m high; and again moved by 1 m | Ripples, bands, no crawl |
| 13. Across the field | 3 km on bearings 320 and 200, 10 m high, as a silhouette | Low, long, masts over it |

- **Checked for obstacles:** stills 6 to 9 are free in the lidar on the line to what they show, and no eye stands in or under a building. In 7 the end beyond u -180 is hidden by boarding bridges in reality, not in the app. In 10 nothing but the hall's own canopy stands in the way.
- Do not take still 12 lower than 40 m: the cargo buildings at v 111 to 150, which the app draws, hide the terminal.
- **Light:** day is noon, sun on bearing 180 at 50 degrees; dusk is bearing 255 at 6 degrees; night has no sun.
- **For the owner, from the app:** still 1 by day, dusk and night, both widths; 3; 9; 12 at 300 m.

## Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 150,000) and `hidden_levels`. "Near" is within 0.10 m; M parts within 0.25 m, F and S parts as built.

1. Triangles at most 150,000; GLB at most 5 MB; at most 6 images and 12 materials; longest side 1024 px.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents, faces within 0.02 m in one plane (0.05 m on faces wider than 20 m): 0 of each.
3. Extent, within 0.3 m: u -265.1 to 155.8, the kerb canopy's corner; v -94.8 to 120.5; lowest point -5.0; highest 21.9.
4. **Hall,** rays down at R 144, 152, 166, 170 and 177.5 on the middle of vaults k 3, 13 and 24: 7.78, 6.71, 5.29, 5.59, 6.16. On the valleys beside them: 6.35, 5.32, 4.77, 4.74, 5.14.
5. **27 crowns and 26 inner valleys** along the arc R 146, crowns 2.175 degrees apart within 0.05.
6. Strip 5.10 at R 186, T 245 and 270, and 5.12 at R 187, T 275.3; the roof beside its end 4.14 at R 187, T 275.45, within 0.15; 16 domes at R 180.9, 1.6 by 1.5 by 0.42 m within 0.05; a level ray along R from R 195 toward the hall at T 255, h 2, meets `dark_gap` behind R 189.
7. At R 154 the awning is 4.68 and 4.38 high 1.25 and 2.25 m out from T 275.28; at R 165 the shelf is 4.21 high 1.5 m out. The kerb's floor is 0.16 high at R 141 and 0.24 at R 151, within 0.02, with no place under the canopy left open.

   End vault at u 66 and v -92, -83, -76: 7.30, 9.27, 8.08. Square block 6.45 to 7.05; from u 34, v 20, h 5 a ray along -v meets a wall at v 8.0; low roof 4.55 at u 66, v -66. Bridge: roof 8.50 at u 40, v -5; rim 8.93 at u 40, v -1.1 and u 50, v -12.5; duct 9.39 at u 45, v -3.0; pipe 9.25 at u 53.5, v -10.3; box 10.15 at u 45, v -7.6. North-west block 4.45 at u 139.5, v 94 and 4.10 at u 131, v 108; its lean-to's ridge 4.27 at u 130.4, v 101.7.
8. Main block: 12.00 at the edge; 22 slits; from u 25, v 45, h 9 a ray along -v meets `glass_dark` at v 32.0.
9. Roof plant: 16.0 at u 20, v 11; 14.2 at u -5, v 11.5; 16.0 at u 20, v 4.7; 14.5 at u 11.8, v 0; raised L 12.62 at u -37, v -10 and u -42, v -16.
10. Wing: 7.70 at u -14, v 60; 6.72 at u 0, v 115; 9.70 at u 12, v 65; upstand 8.52. At v 125 looking toward -v, h 4: `glass_dark` at u -10, `wing_panel` at u 12.
11. Concourse, rays down at the ridge and 6 and 12 m from it, on all three straights: 9.42, 8.75, 8.30.
12. **The V:** at u -85 and h 6.22 the north side's outermost point is v 9.45, and at h 4.65 it is 8.2. The same at u -200, v 37.75 and 36.5. The glass normal points down and out, the shade's up and out.
13. Bands: outer north 5, outer south 3, slanted north 2, slanted south 1, first straight 1 on each side, end 1: 14 in all. Ends within 0.25 m.
14. Bays: 8.00 at u -237, v 38.5; 7.43 at u -184, v 38; 8.00 at u -228, v 7.5; 7.48 at u -263.5, v 14; 3.47 at u -264, v 28.
15. 12 masts, tops 21.9, each within 0.3 m of its place.
16. Glow: only in `glass_dark` and `canopy_under`; the latter (0.550, 0.462, 0.352). No `obstruction_light`.
17. No lettering, and `awning_blue` is the one accent, on one shape only; its hue is 215. No other: hue between 340 and 20 or 220 and 270 degrees on the screen's colour wheel (red 0, blue 240) with C\* over 12, 0 pixels in any colour image. Each paint within 6 of 255 of its colour.
18. `manifest.json` after all four KOAK scripts install, in any order: `tower`, `maintenance-hangar`, `run-up-enclosure`, `terminal-1`; version 1.2.0; `cameraPosition` unchanged; the three older GLBs byte for byte the same. `check_scenery.py --strict scenery/KOAK` passes.
19. **Three gates are proved by breaking them:** turn one band's V upside down, leave out one mast, shift the fan by half a vault. Gates 12, 15 and 4 must fail.

If a count disagrees with the tables above, the tables win: report the count and correct the gate.

## Calibrations: measured once and recorded in `koak.md`, with triangles by part, GLB size and build time

| What | Expected |
|---|---|
| Distance from the lidar's returns to the nearest face: hall roof, main roof, concourse roof | Half within 0.06, 0.05 and 0.05 m |
| Pixel misses of stills 2 to 5 at their check points | As the errors in the table |
| Vaults against `roof_white` in one still, sun | 6 to 13 L\* darker |
| Wing against the concourse's north wall in still 2 | 3 to 11 L\* darker |
| Shade panel against glass at 100 m, noon | At least 8 L\* lighter |

# The manifest

A fourth entry: `id` `terminal-1`, `modelFile` `terminal-1.glb`, `scale` 1, `lat` 37.712280, `lon` -122.214484, `height` 0, `rotation` 36.8, `replaces` `["way/23476550"]`. No `role`.

- **Version 1.1.1 becomes 1.2.0:** the middle number, for a new building ([scenery-publishing.md](../../scenery-publishing.md)). If another KOAK building lands first, raise the middle number from what is then in the file.
- Keep all other entries and `cameraPosition`. The card picture stays: it shows the tower.
- **These stay drawn by the app:** way/96845282 (link to Terminal 2), way/23476593 (Terminal 2), way/687314201 and way/307358539 (kerb canopies), way/468777903 and way/468777916 (trailers).

# In the app

1. **Ground first.** With terrain flattening on and off, read the drawn ground at the origin and at u, v: -261, 23; -130, 9; 0, 117; 36, -36; 90, 80; 134, 92; 150, 60; 66, -95. With it on, all within 0.5 m of the origin: then `height` stays 0. Real ground against zero is -0.1 on the apron and 0.9 to 1.1 at the kerb. A larger miss is reported before any height is changed.
2. Order: the cab at noon, with the sun under 10 degrees, at dusk, and at night with darkening on and off, 60 and 15 degrees; then 3 km, 1 km, 300 m and 40 m; then straight down with the model off and on. OSM buildings in frame.
3. In sun: `wall_cream` at most 8 L\* over the lightest OSM wall facing the same way; no level surface over L\* 80 at any hour; `wing_panel` C\* at most 8.
4. **Movement:** from the cab at 15 degrees and at 300 m, stills 0.5 m and 1 m apart. Note any ripple, bar or mast that crawls.
5. No line or dash through the hall's half-moons, the main block's fascia or the wing's upstand at 300 m and 1 km.
6. Night: bands no brighter than lit OSM windows; the hall's back dark; unlit walls within the guide's section 7.
7. Ground line all the way round: no gap, no floating column or corridor post.
8. way/23476550 does not show. The link to Terminal 2 and the kerb canopies meet the model without a gap over 0.5 m; a larger one is reported with a still.
9. The tower still passes its cab view, since the airport is published as one.
10. **Before publication,** look for a dated source newer than December 2026. If work on the hall has begun, stop and ask the owner.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Hall: depth of the glass front and of the baggage yard | R 152; 6 m |
| End vault: both end walls | Glass toward the kerb, plain at the back |
| Main block: glass band on the three sides no photo shows | As on the north-west side |
| Wing: long side and west side in detail; true tone of the panel | As given; the film is tinted |
| Concourse: which parts of the ground floor are open | The four stretches above |
| Corridors: height of the underside, posts | 2.7 m high, posts every 8 m |
| Airside at night | The levels above |
| Drawn ground at the terminal | `height` 0, skirt 5 m |

Nothing here stops the build. When the hall is demolished, its parts must come out alone: keep hall, strip, kerb front and end vault in functions of their own.
