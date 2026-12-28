# Brief: KSFO Harvey Milk Terminal 1 with Boarding Areas B and C

Issue TC3D-697 (Model KSFO: Harvey Milk Terminal 1 with Boarding Area B). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Terminal 1" chapter of the KSFO dossier](../dossiers/ksfo.md#terminal-1). Read [the modelling guide](../README.md) and [the KSFO lessons](../ksfo.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M and F are the dossier's: published, lidar, NAIP, solved photo, estimate from a photo. **D** is read in the running app for this brief. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L was cut again for this brief** from the scans of September and November 2023. Rims and decks hold within 0.05 m, edges within 0.2 m. A wall of panel sends returns back and a pane sends none, so the same scan also gives **where each front is glass and where it is closed**, within 1 m along the wall.
- **M** comes from eight photos and film frames whose cameras are under "Stills", each with its error at the near and the far end of what it shows.
- No number comes from Esri, Google or Bing. The app's satellite picture was looked at, never measured.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No airline name, logo, gate number, sign, vehicle, aircraft, person or apron mast. The terminal's own name is left off until the owner answers question 3.

| | |
|---|---|
| Script | `scripts/scenery/ksfo/terminal_1.py`, started from `scripts/scenery/krno/main_terminal.py` (its frame, stills, gates and proofs) |
| Helpers in `scripts/scenery/common/` | `shell.py` (walls with flush cells, roofs), `mesh.py`, `textures.py`, `glb.py`, `measure.py`, `views.py` (`photo`, `still`), `manifest.py` (`install`) |
| Output in `scenery/KSFO/` | `terminal-1.glb`, **one file**, id `terminal-1`, no `role` |
| Origin, u 110, v 110 | **37.614664, -122.385464**, on the kerb front's curve |
| Blender +X is **u**, bearing | 207.8, along Boarding Area B |
| Blender +Y is **v**, bearing | 117.8, toward the runways |
| Manifest `rotation`, and the axis for `views.at` | 207.8 |
| Manifest `height` | 0 |
| Skirt | 5 m below zero, on every wall, column and foot that meets the ground |

# One rule for every point

**All places below are the dossier's u, v and h:** metres, h over 2.6 m elevation. One function places every point and every camera:

`place(u, v, h) = (u - 110, v - 110, h - 0.39)`

- 0.39 is the drawn ground at the origin (D: 2.99 m elevation with terrain flattening on, 3.03 with it off). So every roof stands at its real elevation.
- The ground the app draws with flattening on, in h, is **G(u, v) = 0.31 + 0.00026 u + 0.00047 v**, within 0.04 m at 61 points (D). The real apron lies at 0.5 to 0.7 (L).
- **Contact darkening starts at G,** not at zero: cut the wall rows at G + 0, 0.15, 0.30 and 1.40.
- No vertex colour goes over 1. Every material's base is the lightest colour it carries.

## Why one GLB

- With flattening on, the drawn ground rises by 0.23 m from the south-west end to the end of Boarding Area B. One origin serves all of it.
- With it off, the drawn ground lies between 0.41 m over the origin's (beside the north block) and 0.92 m under it (u 170, v 250). The skirt covers both.
- The whole takes about 28,000 triangles, a fifth of the look guide's limit. Three files would only add seams where roofs run on.

# What the app draws today (D)

Seen in three pairs of stills, two from the tower and one from 800 m straight above, 3D buildings on, flattening on and off, and asked for its ids at 22 points.

| Id | Drawn today | Do |
|---|---|---|
| relation/17538425 | **Yes, on and off:** one glazed block 20 m high over the terminal and **both** boarding areas | hide |
| way/1376645358 | Yes, on and off: the low roof at u -4 to 55, v 206 to 218 | hide, and build it |
| way/941702166, way/1071760352 | No: the app leaves out both building parts | hide all the same, so that they never appear inside the model |
| way/550704743, walkway past the tower | Yes, from 5 to 20 m up, twice too high | keep; TC3D-699 (Model KSFO: Terminal 2 with Boarding Area D) hides it |
| way/1167439555, bridge to the station | Yes, from 10 to 15 m, hanging free | keep |
| way/1071760371, connector to the International Terminal | Yes, a low hut | keep |
| way/220838192, train station | No | nothing |
| way/25373323, International Boarding Area A | Yes, 25 m high | keep |

With the relation hidden, the satellite picture shows the real white roofs lying flat on the ground, up to 10 m beside their real places. The model covers most of it. **What is left beside the walls stays:** report any white strip with a still, add no plate.

# Rulings

| Point | Ruling and reason |
|---|---|
| State | Today's, finished in June 2024. The aerials of 19 September 2026 show no change since the scan |
| Boarding Area C | Built, as it stands: old, gabled, brown. Decided by the orchestrator |
| Lower walls under the upper road | The app draws no raised road. The front goes on down to the ground as a dark storey behind columns, under a kerb slab at the road's height |
| Jet bridges | **Only the fixed walkways,** as at KSJC's Terminal A: they stand still. The round heads and the moving tunnels are left out |
| Obstruction lights | None. The FAA obstacle file has none here, and the red lamps in the night film stand far behind the roof |
| Night, airfield side | Lit by a film of August 2026; see "Night" |

# What a controller and a pilot notice

The cab's eye is at u -79.3, v 180.1, **h 63.4** with flattening on and off: 46 m over these roofs. **It stands 33 m from the building's nearest wall and yet does not see it.** The tower's own crown hides everything nearer than 164 to 226 m, by bearing:

| Bearing | Nearest roof seen at h 17.3 | | Bearing | Nearest roof seen |
|---|---|---|---|---|
| 125 to 145 | 164 to 170 m | | 200 to 215 | 208 to 218 m |
| 150 to 175 | 172 to 188 m | | 220 to 270 | 220 to 226 m |

| Part | Distance | Bearing | Under the horizon | Pixels a metre at 60 degrees, at 15 |
|---|---|---|---|---|
| Boarding Area C, the last 20 m of its ridge | 190 m | 133 | 13.9 | 8.5, 37 |
| **Upper box**, near corner; far corner | 227; 327 m | 201; 188 | 10.3; 7.2 | 7.2, 32; 5.0, 22 |
| Plant house | 271 m | 215 | 8.9 | 6.1, 26 |
| Kerb front, south half, at v 0 | 295 m | 245 | 8.7 | 5.6, 24 |
| South-west end | 368 m | 246 | 7.0 | 4.5, 20 |
| Two wings, ends | 369; 465 m | 202; 203 | 7.1; 5.6 | 4.5, 20; 3.6, 16 |
| End of Boarding Area B | 612 to 624 m | 201 to 202 | 4.3 to 4.7 | 2.7, 12 |

- **From the cab this is a building of roofs.** Between bearings 186 and 249 they fill the ground between the crown's rim and the apron. White membrane, black fields of solar panels with white lanes, rims: these three carry the view.
- The walls it sees are the box's north end and its long wall at a slant, the slanting low wall before it, **Boarding Area B's west side** with the wings' north faces, and the south half of the kerb front.
- **Hidden from the cab:** north block, sawtooth lights, raised block, most of Boarding Area C, the north half of the kerb front, the whole airfield side and the pier's end.
- **From runways 28L and 28R and the taxiways** the airfield side is the building: a long grey pier in two storeys with level bands of dark glass, the box standing over its bend, the sawteeth beside the tower, Boarding Area C's gable in front.

## Ten things that must be right

1. **The solar panels:** black fields that follow the curve in the main roof and run straight on the pier and box, with white lanes between.
2. **The kerb front is a true arc,** radius 154.6 m, two rows of tall panes under a thin pale edge.
3. The plan's one bend: main roof, then the **box at 45 degrees, 4.8 m higher**, then the straight pier.
4. The pier is a stepped section: a high roof 33 m wide, and on the airfield side and the end a lower, wider deck 5.3 m under it.
5. **Two bands of glass, one above the other,** both broken by closed stretches at the places given, never by an even rhythm.
6. **Eight dark louvres in a row on the box's long wall.** They are not windows: they stay dark at night.
7. Two open wells in the pier's roof, each under a white lattice.
8. Five white sawteeth beside the tower, glass toward the airfield.
9. The raised block is **dark grey metal**, all other walls pale grey.
10. Boarding Area C: a brown ribbed gable with one white patch a metre higher, and a plain pale end wall.

# Parts and sizes

## Masses

All L. **Rim** is the top of the edge, **deck** the roof inside it.

| Mass | Outline, u, v | Rim | Deck |
|---|---|---|---|
| **Main** | -9, 196.6; -7, 199; 30, 196.6; 66, 187.7; 71.6, 184.7; 78.6, 198.2; 78.6, 199.4; 139, 199.4; along the box to 252.5, 255.5; 204.3, 207.1; 204.3, 127.3; 214, 127.3; 214, 102.5; 204.3, 102.5; 204.3, 65; 212.5, 65; 218.9, 38.2; 209, 37.0; 209.6, -10; 221.3, -10; 221.3, -36.5; 212.6, -45.2; 177.7, -45.2; 177.7, -23; 152.9, -23; then the arc to 0, 154.6; -2, 154.6; along the north block back to the start | 17.88; 18.18 on the last four sides | 17.25, falling to 17.05 along u 204 to 221 |
| **Arc** | radius **154.6** about u 0, v 0, from angle -8.5 (u 152.9, v -23) to angle 90 (u 0, v 154.6). Angles turn from +u toward +v | 18.10 | see edge F |
| **North block** | -46.3, 196.6; -46.3, 149.2; -2, 149.2; -2, 163.5; -8.7, 163.5; -8.7, 179.7; -12.7, 179.7; -12.7, 196.6 | 16.45 | 16.30 |
| **Raised block** | -49, 196.6; -9, 196.6; -9, 229.6; -49, 229.6 | 18.97 | 17.75 |
| Small block | -45.3, 229.6 to 240, over to u -30 | 17.20 | 16.43 |
| **Low strip**, airfield side | -8, 208.5; 128.4, 208.5; 215.4, 295.9, back to the main roof and the box | 12.63 | 11.80, 12.05 along the box |
| **Upper box** | 146.5, 206.6; 229.0, 290.2; 237.9, 290.2; 238.3, 282.0; 236.3, 278.2; 239.7, 274.5; 239.7, 272.5; 244.3, 267.4; 229.7, 251.9; 234.5, 246.3; 228.7, 239.7; 223.0, 245.2; 164.6, 187.4 | **22.70** | 21.80 |
| Its raised end | 231.3, 285.5; 236.9, 285.5; 236.9, 290.0; 231.3, 290.0 | 23.15 | flat |
| **Pier, high roof** | 238.3, 288.35; 528.5, 288.35; 528.5, 255.5; 452.6, 255.5; 452.6, 248.8; 440.6, 248.8; 440.6, 255.5; 428, 255.5; 428, 270; 393.5, 270; wing 2; wing 1; 252.5, 255.5 | **17.88** | 17.25 |
| Wing 1; wing 2 | u 287.8 to 297.5; 383.9 to 393.5; both out to v **216.0** | 17.88 | 17.25, 17.0 at the end |
| Ledges along both sides of the wings | 1.4 m wide, v 217 to 255.5 | 11.65 | flat |
| **Pier, low deck** | 215.4, 295.9; 542.3, 295.9; 542.3, 241.8; 440.6, 241.8 | **12.63** | 12.08 |
| Notch, west side | u 393.5 to 428, v 255.5 to 270 | 12.63 at v 255.5 | 11.94 |
| Garden roof, west side | 242, 227; 258.1, 242.7; 440.6, 242.7, back to the pier's wall at v 255.5 and the slant; without the wings | 5.65 | 5.30 |
| Low roof, south-west | 209, 37; 218.9, 37.5; 220.9, 21.3; 221.3, -10; 209.6, -10 | 12.63 | 11.76 |
| Small low roof | 204.3, 84; 206.3, 82; 207.9, 78.5; 211.8, 65; 204.3, 65 | 12.0 | 11.80 |
| Low roof on the airfield side (way/1376645358) | 55, 208.6; 49.6, 209.9; 45.9, 218; 7.3, 218; 1, 209.7; -3.7, 208.6 | 5.60 | 5.45 |
| **Entrance box** in the curve | 96.5, 104.1; 104.3, 96.3; 113.4, 105.0; 104.4, 114.0 | 18.10 | 17.10 |
| **Link to Boarding Area A** | 219.1, -39.3; 226.1, -46.3; 230.1, -42.4; 221.3, -33.6 | 17.90 | 17.20 |

The real main roof is folded by 0.3 m toward its drains. It is built flat (S): from 160 m and more no fold shows.

## Four kinds of roof edge

**Why:** a deck hidden close behind its wall shows through it as dashes while its angle to the line of sight is above 0 and under d / (2 f b) (look guide, section 5). Worked out for the cab at 60 degrees, f 1663, for each wall it sees. "Slope of sight" is how far the sight line falls for each metre inward from the wall. At 15 degrees the distances needed are a quarter.

| Wall seen from the cab | Distance | Slope of sight | A level deck must begin | Edge |
|---|---|---|---|---|
| Box, north end | 231 to 247 m | 0.22 | 0.34 m in | A |
| Box, long wall | 231 to 330 m | 0.29 | 0.35 | A |
| Low slanting strip | 216 to 321 m | 0.40 | 0.24 | A |
| Pier, west walls; low deck, west | 387 to 614; 526 to 627 m | 0.60; 0.82 | 0.31; 0.23 | A |
| **Wings, north faces,** and every other face toward -u from u 280 on | 372 to 471 m | **0.12 to 0.10** | **0.92 to 1.45** | **B** |
| Kerb front, south half | 274 to 311 m | 0.20 | 0.48 | F |
| North and raised blocks, Boarding Area C | under 190 m | over 1.4 | 0.04 | A |

Flattening moves the cab's eye by 0.03 m against this model, so on and off give the same table.

| Edge | Section inward from the outer face | Where |
|---|---|---|
| **A**, upright | rim level 0.6 m, then straight down to the deck, which begins 0.70 m in (L) | All not named below |
| **B**, leaning | rim 0.4 m, then falling **0.40 a metre** to the deck, 2.0 m in. The fall turns that face away from the cab | Faces toward -u from u 280 on: both wings' north sides, pier at u 428 and 440.6, low deck at u 440.6 |
| **C**, long fall | rim 0.4 m, down 0.10, then falling **0.07 a metre** for 7 m. Where the deck lies lower still, it goes on at that fall until it meets it | Walls the cab never sees and aircraft do: v 208.5, v 288.35, v 295.9, both ends of the pier, the south-west side from u 204.3 on, v -45.2 |
| **F**, front | rim 0.8 m wide at 18.10, then falling 0.62 a metre to 17.10 at radius 157 (L) | The arc |

- Edge C turns the deck away from every eye that looks down by less than 4 degrees: up to 80 m high at 1 km.
- The pier's far edges lie behind their own roof from the cab. They need nothing more.
- Rims fall inward by 0.02 m, so that none is a level face.

## Walls: the bands

Every wall is made of these bands. "Glass" stands 0.25 m behind the face; its sill falls outward by 0.05 m.

| Storey | Band | h | Basis |
|---|---|---|---|
| Foot, airfield side of the pier and the slanting strip, pier's end, low deck's west side | open and dark | ground to **5.20** | L |
| Foot, v 208.5 and the south-west side | the same | ground to **4.60** | L |
| Lower storey | sill | up to 5.65 | L |
| | **glass** | **5.65 to 10.35** | L; M gives 5.8 to 9.8 |
| | panel | 10.35 to the rim at 12.63, or to 11.65 where a wall goes on up | L |
| Upper storey | **glass** | **12.15 to 15.05**; 11.75 to 15.05 on the south-west side | L; M 12.6 to 14.6 |
| | panel | 15.05 to the rim | L |

**The panes stand in the upper part:** bars 0.08 m, in the image, every 1.5 m, one level bar at 0.72 of the height (F, night film).

**Closed stretches.** Everything not named here is glass in its band. Places are u, but for walls that run along v, and "s", metres from the first corner given. L, 1 m; the airfield side also M.

| Wall | Lower storey closed at | Upper storey closed at |
|---|---|---|
| **Pier, airfield side**, v 295.9 and 288.35 | 542.3 to 541.8; 520 to 513; 488 to 469; 437.5 to 430.5; 394 to 387; 352.5 to 346.5; 306.5 to 297; 277 to 275; 264.8 to 250 | 528.5 to 525.8; **459.1 to 275.4**; 240.1 to 238.3 |
| Dark opening, `dark_gap` | 358.5 to 352.5 | doors 425.5 to 424.4 and 284.6 to 283.5, h 12.3 to 14.7 |
| Pier's end, u 542.3 and 528.5 | v 246 to 251.5; 264 to 273; 287 to 290.5 | v 255.5 to 257; 287 to 288.35 |
| Low deck, west, v 241.8 | 474 to 484; 515 to 525 | |
| **Pier, west side**, v 255.5 | 275 to 278; 320 to 345; 356 to 371; 417 to 440 | 275 to 277; 428 to 440; 452.6 to 456 |
| Notch, v 270 and u 428 | | closed |
| Wings, both long sides | none | v 216 to 223; 242 to 255.5 |
| Wings' ends, v 216 | closed | but for the middle 4 m |
| **Slanting strip**, s from 128.4, 208.5 | s 0 to 8; 30.5 to 81; 91.5 to 95; 100 to 107; 114.5 to 119 | |
| Low strip, v 208.5 | -8 to -4; 90 to 98; 120 to 128.4 | |
| Main, v 199.4 | | none; v 199 to 184.7 (u -7 to 78.6) all closed |
| Slant s from 204.3, 207.1 | s 18 to 56 | none |
| South-west wall, u 204.3 | v 153 to 135 | v 143.5 to 134 |
| Jut, u 214 | v 127.3 to 122; 115.5 to 113; 105 to 102.5; both sides | the same |
| Slant s from 212.5, 65 | s 22 to 27.6 | the same |
| u 221.3 | v 20 to -1; -29 to -36.5 | v -29 to -36.5; wall at u 209 none |
| v -45.2; u 177.7; v -23 | closed from 4.60 | closed |

- **Pier, upper airfield wall:** four flush louvres in the panel at tone 0.85, h 12.5 to 14.5: u 452.5 to 445.4, 378.4 to 372.5, 352.4 to 346.5, 336.9 to 331; and a fifth, 324.8 to 321.7 (M, 1 m).
- Upright joints every 3.0 m in all panel walls, a level one at each band's edge, in the image (S).

## Upper box

- **Long wall,** from 146.5, 206.6 to 229.0, 290.2, 117.5 m long. Panel from 15.2 to 22.70, dark glass from 12.2 to 15.2 set 0.4 m back (L; M 13.0 to 14.5).
- **Eight louvres** (M, 0.4 m, from the night film; six of them also show in the photo of September 2025), h **17.8 to 20.1**, s from the first corner: 1.1 to 8.9; 15.2 to 22.6; 28.9 to 36.4; 42.7 to 50.4; 56.6 to 63.9; 69.1 to 77.0; 83.3 to 90.9; 97.1 to 104.6. Flush cells of the panel's paint at tone 0.55, with level blades in the image. In the night film they are never lit.
- **North end, south-west wall and raised end:** plain panel (L; Aerial 01).

## Kerb front

The arc from angle 90 to -8.5, broken by the entrance box between 47.5 and 42.8 degrees.

| Part | Radius | h | Basis |
|---|---|---|---|
| Edge band, pale metal | 154.6, 0.05 proud | 17.95 to 18.10 | M |
| **Upper row of panes** | 154.6 | **13.94 to 17.95** | M, 0.1 m |
| **Lower row** | 154.6 | **9.90 to 13.94** | M, 0.1 m |
| Beam behind the canopy, grey | 154.7 | 9.20 to 9.90 | F |
| Shop glass | 155.6 | 6.15 to 9.20 | M |
| Its kerb, stone tone | 155.5 | 5.65 to 6.15 | M |
| **Kerb slab** | 146.5 to 156.0 | top 5.63, 0.9 m thick, closed | L top; thickness and outer edge S |
| Columns under it | 147.5, 0.8 m thick, every 6 degrees | ground to the slab | S |
| Back wall under it, `dark_gap` | 153.5 | ground to 4.7 | S |

- **Panes are 1.69 m wide** (M): 68 north of the entrance box and 82 south of it. Two panes to one straight piece, 75 pieces: the middle of each is 0.01 m from the arc. Joints 0.06 m wide, dark, in the image.
- **Stripes:** each pane carries upright pale stripes, 0.08 to 0.25 m wide, irregular, 5 L\* between lightest and darkest (M photo). Eight panes in the image, set in changing order.
- **Canopy** (L): closed slab 0.10 m thick, radius **150.2 to 154.5**, top 9.75 at the outer edge and 9.62 at the wall, from angle 90 to 47.5 and 42.8 to -2.3. Steel edge 0.12 m high. Under every second joint, 3.38 m apart, an arm 0.20 m wide and 0.25 high, 4 m long, 0.35 m under the glass, with a light bar 3.0 m long on its underside (F, dusk photo).
- **Doors:** four portals 5.2 m wide, 3.4 high and 0.8 proud, wood tone with a dark opening 3.6 m wide, middles at angles 78, 60, 32 and 12 (first pair S; 12 is the one in the August 2025 photo, F). **Open bays** with counters are drawn as `dark_gap` cells between shop panes: 3 bays beside each portal (S).
- **North block's kerb face,** v 149.2: panel 9.5 to 16.45 with one dark slot, h 13.2 to 14.0, u -32 to -5 (M). Canopy u -46.3 to -2, v 145.3 to 149.2, top 9.40 (L). Shop glass under it as on the arc, on the same slab, whose outer edge is v 143.
- **Entrance box:** panel on its three free sides from 9.9 up, open under it. The map's bridge runs into it: its roof at 12.4 m over the drawn ground stays under this one.

## Roofs' furniture

**Sawtooth lights** (L), u -33.2 to -25.2, each a wedge 7.4 m long along v: its roof rises from 16.45 to **20.58** and drops straight. Upright glass faces at v **158.6, 166.4, 173.6, 181.1 and 188.4**, looking toward +v; the first wedge begins at v 151.0. White, glass in four bays with white bars 0.35 m wide (M, film of September 2026). Curbs at 17.0 between them.

**Pier wells** (L): sunk to the low deck's 12.0, u 281.0 to 317.4 and 404.5 to 428.0, v 274.4 to 287.2. White lattice, top 16.90: bars 0.8 m wide and 0.4 deep, 2.6 m apart both ways, 14 by 5 and 9 by 5 bays. Walls panel, floor `roof_white` at tone 0.55.

**Plant** (L), closed boxes, grey, tops falling 0.05 m to one side:

| Part | Middle u, v | Size, m | Turn | Top |
|---|---|---|---|---|
| **Plant house** | 189.9, 145.5 | 8.8 by 16.2 | 90 | 20.90 |
| Its head | 190.6, 151.2 | 6.0 by 6.4, corners cut | 0 | 23.40 |
| **Skylights**, blue-white glass, on curbs 0.3 m high | 85.9, 162.8; 125.5, 188.4; 176.3, 139.6 | 14.0 by 8.9; 12.2 by 8.5; 13.9 by 9.1 | -27; 90; -52 | 18.90; 18.50; 18.65 |
| Boxes, group east | 118.6, 169.6; 126.0, 164.6; 115.8, 163.2; 119.9, 160.2; 123.1, 157.6 | 7.6 by 3.4; 6.0 by 3.2; three 3.8 by 3.4 | -32 | 18.75 |
| Group south | 173.8, 102.1; 166.5, 98.3; 179.1, 97.1; 173.8, 94.1; 168.5, 91.3 | two 6.8 by 3.1; three 3.8 by 3.5 | -62 | 19.10; 18.9 |
| Group end | 193.0, -12.5; 185.4, -12.5; 193.0, -2.4; 188.6, -2.1; 184.1, -2.2 | 7.2 by 2.8; 5.0 by 2.8; three 3.6 by 3.0 | 90 | 18.95; 18.75 |
| Pair north | 19.2, 190.1; 26.6, 189.2 | 3.6 by 3.4 | 0 | 18.95 |
| Block at the corner | 211.6, -28.6 | 8.6 by 5.2 | -45 | 19.15 |
| On the north block | -16.8, 171.5; -11.0, 161.2 | 10.8 by 8.8; 17.8 by 6.2 | 90; 0 | 20.10; 18.90 |
| On the raised block | -16.0, 213.0; -16.0, 223.6 | 5.4 by 3.6; 3.8 by 3.5 | 0 | 19.80; 20.0 |
| On the wing root | 343, 263.5; 448.5, 252.3 | 7.5 by 5; 5 by 5 | 0 | 18.0 |

Pipes, rails, hatches and the units under 1 m on the low deck are left out.

## Solar panels

- Closed slabs **0.15 m high** on the deck, `solar` on top and sides, sunk 0.1 m into it. The image shows the rows: 1.05 m of black, 0.25 m of a dull grey gap, along the slab's length.
- **Each entry is middle u, middle v, length, width, turn** of the length from +u toward +v, metres and degrees (N, May 2024, 0.6 m; placed by the lidar's roof edges). Where two entries touch, make them one slab.

**Main roof:**

`201.2 -24.6 16.8 4.5 -90; 173.9 -7.3 23.5 7.2 -89; 164.4 -2.9 13.2 7.2 -90; 201.9 10 7 3.2 -90; 193.8 15 13.4 7.3 -86; 201.1 19.8 6.8 3.4 -85; 183.8 19 19.8 7.3 -84; 162.1 24.2 33.6 8 -81; 171.4 26 35.9 8.1 -81; 180.8 37.4 18.4 7.2 -79; 197.6 42.9 17.3 3.7 -77`

`200.7 45.3 8.8 4 -77; 190.9 45.9 7.5 3.6 -78; 206.1 53.2 13.4 6.1 -77; 187.1 57.5 7.3 4.8 -69; 172.8 62.3 11 5.4 -70; 189.7 74.1 37.9 8 -69; 152.4 60.1 34 7.8 -69; 161 63.9 35.8 8.1 -68; 194.7 85 15.4 5.1 -66; 168.1 76.6 19.7 7.5 -65; 176.8 85.3 10.1 3.6 -63`

`159 92.7 8.9 6.2 -58; 191.9 113.8 23 7 -60; 182.5 111.5 16.8 7.5 -58; 196.8 121.4 7.5 4.3 -57; 135.4 91.7 31.8 8.1 -56; 142.9 97.8 34.1 8.1 -56; 149.7 107.9 27.5 7.8 -55; 165.3 119.5 33 7.7 -54; 157.1 114.5 27.5 7.8 -54; 170.2 128 25.2 6.4 -53; 193.8 161.7 10.1 3.3 45`

`192.3 167.2 15.8 3.6 45; 190.9 171 19.2 4 45; 152.4 141.7 7.1 5.6 45; 120.4 112.1 8.2 3.2 -90; 188.8 179.6 27.7 7.5 45; 142.4 137.6 9.5 6.2 -47; 122.4 123.2 20.4 8.2 -45; 168.9 170.3 26.9 4.7 -45; 130.3 131.4 19.2 7.5 -45; 156.2 157.6 25.5 7.8 -44; 163 165.1 27.3 7.6 -44`

`184.4 188.3 33.5 7.6 45; 179.9 196.9 6.6 6.1 -45; 109.7 121.1 7.2 4.8 -66; 130.8 144.7 6.2 4.5 41; 140.2 156.3 8.6 5.5 49; 141.4 172 7.7 5.7 54; 132.8 162.1 10.2 5.2 56; 116.7 143.5 17.8 6.5 -40; 146.6 181.8 9.5 9.3 -43; 147.5 193.6 15.4 3.5 -40; 142.7 188 5.3 5 47`

`133.4 181.8 7.9 7.5 -37; 137.4 190.9 7.4 7.4 50; 98.9 153.1 14.2 3.3 -33; 90.7 146.9 7.4 3.6 -32; 111.1 184.8 34.7 8.1 -31; 95.2 182 39.5 7.6 -28; 79.6 153.4 8.4 3.7 -28; 88.4 174.5 11.3 7.5 -26`

**Main roof, north part:** rows too thin for the list. Slabs 7.2 m long and 1.9 m wide, pointing at u 0, v 0, in two rings, middles at radius **163.6** and **173.8**, every 1.45 degrees from angle 66 to 89 (N, simplified: S). Only an aircraft sees them.

**Pier, high roof:** `257 279.6 33 10.8 0; 269.8 267 9.5 7 -90; 286.9 266.1 17.2 8.2 0; 310.4 266.1 23.8 8.2 0; 324.1 268 9.5 3.8 -90; 330.8 270.4 9.5 4.8 0; 343.6 280.2 44.8 9.5 0; 366.5 266.8 40.6 9.4 -1; 377 279.8 15 9.5 0; 386.2 276.6 3.5 3.2 0; 391.2 277.6 6.5 2.8 0; 454.2 273.6 45 6.8 0; 454.2 264.5 45 7 0; 454.2 282.1 45 5.8 0; 501.8 282.1 43 5.8 0; 501.9 273.5 42.8 7 0; 502 264.5 43 7 0
`

**Upper box:** `165.8 220.2 37 6.1 45; 173.9 214.1 34.5 7.3 45; 195.1 249.6 37 5.9 45; 202.1 242.9 37 7.3 45; 219.4 273.9 23.8 5.9 45; 225.3 265.8 20.6 7.3 45
`

**Low deck:** `469.4 248.5 27.7 7 0; 511.8 248.5 30.5 7 0; 534.4 267.6 44.2 6.8 -90`

## Boarding Area C

| Part | Plan, u and v | h | Basis |
|---|---|---|---|
| Side strips | u -45.2 to -38.0 and -21.0 to -13.1, v 229.6 to **351** | deck 10.92, rim 11.30, rim 0.6 m wide | L |
| **Gable** | from u -38.0 and -21.0, h 11.65, to the ridge at u **-29.5**; v 240 to 364.1 | ridge **16.52** | L |
| **White patch** | the whole gable, v **280.5 to 310.5** | 1.05 higher: ridge 17.55, eaves 12.7, upright ends | L |
| Dark dormer in it, north-east slope | v 292.6 to 300, from the eave up 3.4 m of slope | flush, `dark_gap` | M |
| Two pairs of white bands across both slopes | v 278.2, 275.9 and 322.2, 324.5, each 1.0 m wide | flush | M, 1 m |
| End parts | north-east: -45.2, 341; -48.9, 341; -49.3, 352; -41.9, 364.1; -38, 364.1; the other side mirrored about u -29.2 | deck 8.55, rim 8.90 | L |
| **End wall** | v 364.1, u -38 to -21, plain, the full gable down to 3.75 | | L |
| Long walls | u -45.2 and -13.1, panel | foot 3.75 | L, M |
| **Window slots** in them, 1.75 m high | north-east: v 240 to 279 and 309.5 to 326; south-west: v 240 to 281, 289 to 294 and 300 to 339 | 5.55 to 7.30 | L, M |

- The brown roof has raised ribs along the slope every 0.45 m, in the image. The white patch is smooth.
- Under the foot: columns 0.7 m thick every 9 m, 1.2 m behind the face (F).
- The outside stairs at v 241, 288 and 335 are left out: they lie under the bridges.

## Beside the tower

- **Raised block** (M, L): dark metal. North-east wall, u -49: glass **11.1 to 16.2**, v 199 to 229, with three pale posts 0.35 m wide at v 208.5, 218.5 and 229; dark metal over it and down to 3.6, open and dark below. Its south-west wall is plain.
- The same glass runs on along the small block, u -45.3, to v 239.
- **North block:** pale panel, plain toward the tower.

## Under the storeys

Where the foot is open, the soffit is level with the foot of the panel and rises 0.1 m inward. Back wall `dark_gap` 5 m behind the face. **Floor** `dark_gap` at G + 0.30, out to 0.4 m behind the face, falling outward to G + 0.12, its front running down as the skirt. Columns 0.9 m square, 0.8 m behind the face, every 10.5 m, in the panel's paint (S).

The garden roof has no foot: its walls go down to the ground in `dark_gap` behind the same columns. On it lie grey paving and, flush, eleven dull green triangles with sides of 6 to 10 m, u 262 to 437, v 244 to 252 (N).

## Fixed walkways of the jet bridges

Closed boxes **3.0 m wide, 5.20 to 8.35** (L), from 0.1 m inside the wall to a blunt end where the round head would begin, on one column 0.6 m thick 1 m before that end (F). Pale paint.

| Wall | Middle at | Ends at |
|---|---|---|
| Pier, airfield side | u 264.6, 305.6, 350.5, 392.4, 436.0, 475.4, 518.0 | v 308 |
| Slanting strip | s 32, 93, 102.5, 117 | 9 m out |
| Pier's end | v 248.7, 266.5, 271.5, 290.5 | u 553 |
| Low deck, west | u 477.3 | v 220 |
| Wing 1, end; wing 2, end | u 294.5; 398.0 (v 219) | v 188; v 201 |
| Wings' south-west sides | v 231 | u 315; 403 |
| South-west wall | u 208.8, v 142 down to 128 | v 128 |
| Boarding Area C | v 279, both sides; v 231, north-east side | u -54 and -4; u -68 |

**Pieces that float free of the rest: none.**

# Where this model ends

| Neighbour | The joint |
|---|---|
| **Tower's base building** (in `tower.glb`) | Its wall runs from u -47.92, v 155.9 to u -48.41, v 187.0; its roof is at h 14.85. Between it and the north block at u -46.3 lies a **low roof at 10.35**: build it from u -46.4 to **-48.70**, v 156.2 to 187.0. It ends 0.3 to 0.8 m inside the base, so no two faces share a plane and no gap opens. Its two free ends are closed, panel from 9.3 to 10.35, open below |
| **Walkway past the tower** (drawn by the map today, ending at u -48.2, v 187 to 202) | The same low roof goes on from v 187.0 to 196.6. The raised block's wall at u -49 stands in front of the walkway's end |
| **Terminal 2, TC3D-699** | It hides the map's walkway and brings its own. It **begins at u -48.55**, inside this strip, with its roof at 10.25 or its rim at 10.55, never 10.35. Its walls stop 0.05 m short of u -49 where they meet the raised block. This model never goes past u -49.3, the end parts of Boarding Area C and the bridges aside |
| International Terminal | Untouched. Boarding Area A's face lies 9.6 m off the slanting corner; the link above ends 0.3 m inside it |
| Connector, way/1071760371 | Reaches 0.4 m into the wall at u 177.7. Nothing to do |
| Station bridge, way/1167439555 | Ends inside the entrance box |

Entry in the shared `scenery/KSFO/manifest.json`, written by `install`:

```json
{
  "id": "terminal-1",
  "modelFile": "terminal-1.glb",
  "scale": 1,
  "position": { "lat": 37.614664, "lon": -122.385464, "height": 0, "rotation": 207.8 },
  "replaces": ["relation/17538425", "way/1376645358", "way/941702166", "way/1071760352"]
}
```

- **The version stays 1.1.0.** San Francisco is published as 1.0.0; the file already says 1.1.0 for the hangar, and that number covers the hangar, this model and Terminal 2 together. If 1.1.0 is published before this lands, it becomes 1.2.0.
- The other entries, `removes`, `cameraPosition` and `card.webp` stay as they are.

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All masses, rims and decks; glass set back in its bands; louvre and door cells; arc, canopy, arms, portals, kerb slab; wells with their lattice; sawteeth; plant, skylights, solar slabs; columns, soffits, floors; fixed walkways; Boarding Area C with patch and dormer |
| **Image** | Window bars, joints of front and panels, stripes of the front, ribs of the brown roof and louvre blades, rows of the solar panels, skylight bars, all glow |
| **Left out** | Lettering, gate signs, moving bridges, apron and roof lamps, stairs, ladders, rails, pipes, small hatches, bollards, benches, baggage gear, road, everything inside |

# Materials

Twelve, the guide's limit. All opaque, single-sided, metallic 0. "Also" gives the finished colour of a part: the script divides it by the base in linear light and writes the result as vertex colour.

**L\* in the app** is worked out with the look guide's curve from the factors measured on this airport's hangar and at KMRY: a level roof reaches it at 0.56 of its linear base, 0.80 on a June noon, a sunlit wall at 0.62 to 0.73, a shaded one at 0.185. The same sums give 34 for the International Terminal's unlit white wall at night, and the app shows 34.0.

| Material | Used on | Base colour | Roughness, reflection | L\* in sun; in shade |
|---|---|---|---|---|
| `roof_white` | All white roofs, rims' tops, sawteeth, lattice | `#DCDBD6` | 0.90, 1 | **63 to 69**, never over 80; 34 to 38 |
| `panel_grey` | All pale walls; bridges and rims' outer faces; plant | `#D3D4D0`; **walls also `#C3C6C8`**; plant also `#A9ADAF` | 0.55, 1 | walls **60 to 67**; 27 to 33, C\* under 5 |
| `metal_dark` | Raised block | `#7F8285` | 0.50, 1 | 35 to 42; 8 to 13 |
| `dark_glass` | All glass but the front, canopy and skylights | `#161C20` foot to `#2A3338` head, bars `#7F858A` | 0.15, **factor 0.3, tint 7.667** | 14 to 45 |
| `front_glass` | The two rows of the kerb front | `#A3B2A9`, stripes `#98A79E` to `#A9B8AF`, joints `#3A3C3E` | 0.20, factor 0.3, tint 7.667 | 50 to 61; **20 to 27**, C\* at most 10 |
| `canopy_glass` | Canopy; skylights also `#93A4A8` | `#A6B2AD` | 0.35, 1 | 50 to 60 |
| `solar` | Solar slabs | `#6E737B`, gaps `#9A9DA1` | 0.85, 1 | **28 to 36**, C\* at most 8 |
| `roof_brown` | Boarding Area C's gable; patch, bands and C's flat roofs are `roof_white`, tone 0.88 | `#837E74` | 0.90, 1 | 31 to 38, C\* at most 9 |
| `steel_grey` | Canopy arms and edge, beam, columns of the front | `#9CA1A3` | 0.55, 1 | 45 to 52 |
| `wood` | Door portals | `#6B4C38` | 0.70, 1 | 18 to 28, C\* at most 22 |
| `garden` | Garden roof's paving; planted triangles also `#6F7458` | `#9C9B95` | 0.92, 1 | 44 to 50 |
| `dark_gap` | Undercrofts, floors, dormer, open bays, doors | `#3A3C3E` | 0.90, 0.3 | under 20 |

**Where the colours come from.** No photo is calibrated: they serve for ratios in linear light within one photo.

| Reading | Values | Taken |
|---|---|---|
| Pale walls, shade, September 2025 | box `#7C838B`, north block `#7F868D`, Boarding Area C `#878F90`: L\* 54, 56, 59 | one grey for all three |
| **Raised block** beside them, same direction | `#5B6164`, L\* 41; in the film of September 2026 `#484B52` beside `#7F8083`, L\* 32 and 54: 0.33 to 0.44 of the pale wall | 0.40 |
| Louvres on the box | L\* 42 in a wall of 54: 0.61 | tone 0.55 |
| Brown roof and white patch | `#716D68` and `#CBC4C3`, L\* 46 and 80: 0.27 | 0.27 of the patch |
| Solar panels against white roof, September 2026 | L\* 50 to 55 against 76: 0.40 to 0.46, through haze | 0.24. Fully black (`#23262B`, as in the dossier) comes out at L\* 2 |
| Kerb front | overcast, square on: `#75857E` and `#687870`, L\* 54 and 49; in shade, at a slant: `#2C3D3C`, L\* 24 | `#A3B2A9` gives 54 and 24 |
| Its edge band | `#9CA4A4`, L\* 67, 13 over the glass under it | `roof_white` at tone 0.80 |

- **A roof edge is paler than its wall:** the rim's outer face, 0.35 m high, takes `panel_grey` at its full base, `#D3D4D0`.
- White roofs vary by 2 L\* at most, over 20 m or more, in vertex colour.
- No other surface borrows `front_glass`, `wood` or `garden`.

**Images:** six at most, drawn by the script, none over 1024 px. (1) Dark glass, three storeys' strips, five kinds of pane; (2) its glow; (3) front, eight panes in two rows, stripes and joints, with canopy and skylight strips; (4) its glow, 512 px; (5) panel tile that wraps both ways, 6 by 6 m, joints 0.92 and 0.03 m; (6) sheet with solar rows and rib and blade tones. **Relief is left to these tones: no normal map**, so the count holds.

# Night

Emissive means lit after dusk; values are linear. **Judge night darkening off first, the app's default, then on.** Sources: the [night film](https://www.youtube.com/watch?v=7EQkIXEqOmU) published on 17 August 2026, from 19:40 to 21:25, passes the whole airfield side; the kerb front in [RDH's dusk photo](https://www.rdh.com/our-case-studies/san-francisco-international-airport-harvey-milk-terminal-1-boarding-area-b/).

| Part | Level and colour | On screen, L\*, off; on | Basis |
|---|---|---|---|
| **Front, lower row** | **0.50** of (1.0, 0.74, 0.36), even | 70; 67, C\* 26 to 28 | photo `#C7AD72`, C\* 34: warm behind green glass |
| **Front, upper row** | 0.50 at its foot falling evenly to **0.09** at the head | 70 down to 37 | photo: L\* 71 at the foot, 61, 48, 35 at the head |
| Its joints | 0 | | photo |
| Shop glass and door openings | 0.45 neutral, whole bays | 62 to 66 | photo |
| Light bars under the canopy | 0.80 warm | | photo |
| Canopy, from above | 0.06 warm | 30 to 38 | F |
| **Lower storey glass**, airfield side, slant, pier's end | **0.40** neutral; one opening in four warm 0.35 | 62; 62 | film |
| **Upper storey glass**, both runs, and the strip under the box | 0.45 neutral, unbroken | 66; 66 | film: the brightest glass on this side |
| Main, v 199.4, u 80 to 139 | 0.45 neutral | 66; 66 | film |
| Low strip, u -4 to 54 | **0** | under 12 | film: dark |
| West and south-west glass | as the airfield side | | S |
| Raised block's glass | 0.30 cool, two bays of three | 50 to 56 | S |
| Boarding Area C, slots | 0.30 neutral | 50 to 56 | S |
| **Pale walls toward the airfield** (normal within 80 degrees of +v), Boarding Area C, the box's long wall and the pier's west side | floodlit by the apron masts: **0.045** of (1.0, 0.95, 0.86), even | **34 to 38; 22 to 26**, C\* under 4 | film: these walls are 0.4 to 0.5 as light as the panes |
| Raised block, metal | 0.035 of the same | 17 to 21; 10 to 14 | film: L\* 36 beside walls of 58 to 62, a third of their light |
| North block, kerb side panels, roofs, solar panels, louvres, undercrofts | 0 | | film; S |

**Beside its neighbours,** measured in the app with darkening off and on: the International Terminal's hall glass stands at L\* 74 and 73, its terrace panes at 62 to 67, its unlit white walls at **34 and 15**. A lit map window reaches 53 to 73.

- So the front stays **3 to 7 under the hall glass**, every other pane under 68, and the floodlit walls come out as light as the International Terminal's plain ones with darkening off.
- **A wall the controller looks at stays under C\* 7.** The film's walls are C\* 14 to 20, yellow-green: that is the camera.
- Lit glass comes in the runs given above. No single dark pane inside a run; panes vary by a tenth. Within a pane 1.0 at the head to 0.65 at the sill, but on the front, which is lit from below.
- By day nothing glows. The still at noon proves it.

**The owner sees the night look** before this lands: stills 1 and 2 at night beside the International Terminal, and 6.

# Traps to expect

- **The arc meets straight walls** at the entrance box, the north block and v -23. Give each joint the arc's own point.
- **Every open foot needs its floor,** or the satellite picture's white roof lies in the shade: undercrofts, the space under the kerb slab, the strip beside the tower.
- **The wells:** the lattice's bars end 0.02 m inside the walls. Their floor is level and lies 4.9 m deep, so no eye sees it edge-on.
- **Solar slabs on an edge that falls** (C on the pier, the low deck and the south-west side) follow the fall: tilt the slab with the roof under it. None stands within 2 m of a rim but on the low deck.
- **The mesh is 640 m across.** Test joints in float32, as the GLB stores them.
- `measure.flicker` compares all pairs: sort by bounding box first.
- **Faces toward -u on the pier are the dashes' favourite.** Edge B, and a still from the cab at 60 degrees, before anything else is built on it.

# Budget and stages

| Part | Triangles, aim | | Part | Triangles, aim |
|---|---|---|---|---|
| Masses, rims, decks | 3,000 | | Wells, sawteeth, plant | 3,500 |
| Bands of glass, louvres, doors | 7,000 | | Solar slabs, about 125 | 1,500 |
| Front, canopy, arms, portals, slab | 6,000 | | Boarding Area C, tower joint | 1,500 |
| Undercrofts, columns, garden | 4,000 | | Fixed walkways | 1,000 |

**Aim for 28,000 triangles; the limit is 60,000. The GLB: aim 2.5 MB, limit 5.** Twelve materials, six images.

| Run | Build | Judged on |
|---|---|---|
| **1. Shape** | Every mass with its rim and edge kind, box, front as plain panes, wells, sawteeth, Boarding Area C, tower joint, solar slabs. One grey. Manifest entry | Stills 1 to 5, 9, 11 to 13; gates 1 to 9 |
| **2. Airfield side and west** | Bands, closed stretches, louvres, undercrofts, walkways, garden, raised block | Stills 2 to 5, 7, 8; gates 10 to 14 |
| **3. Kerb side and roofs** | Front, canopy, portals, slab, plant, skylights, link; all paints and images | Stills 1, 6, 9, 10; gates 15 to 17 |
| **4. Night and app** | Glow, install, all stills, proofs, "In the app" | All; gates 18 to 21 |

Each run is meant for about 100 calls. A run that reaches 85 with a part still open reports and stops there.

# Stills

Cameras in u, v, h. **Solved** ones go into `views.photo`: yaw anticlockwise from +u, roll as that function takes it. "Off" is the distance in pixels between this brief's points and the photo at the near end and at the far end.

| Still | Camera | Compare with | Check pixels; off, near and far |
|---|---|---|---|
| **1. From the cab,** 14:00, low sun, dusk, night | Eye -79.3, 180.1, 63.4; bearings 200 and 240, 8 down, 60 wide; bearings 188, 202 and 245, 15 wide, aimed at the box, the pier's end, the front | "What a controller and a pilot notice". **The main view** | |
| **2. From the taxiway, whole pier at night** | Solved: eye 652.00, 672.62, 1.96; yaw -116.13, pitch -4.58, roll 0.32; focal 1701; 1920 by 1080 | Night film at 19:55 | Pier's roof end 711, 334: **1.6**; box's end 1644, 340: **2.9**; a metre is 4.3 and 3.2 pixels |
| **3. Box and main roof at night** | Solved: eye 432.63, 680.20, 3.98; yaw -118.23, pitch -5.22, roll -1.97; focal 1705 | The same at 21:22 | Box's near end 901, 312: 3.8; its north corner 1040, 323: 1.6; mast 250 m farther on: 1.1 |
| **4. Boarding Area C, dark strip, raised block** | Solved: eye 353.30, 667.61, 3.54; yaw -117.67, pitch -4.73, roll -1.26; focal 1673 | The same at 21:24 | Pier's roof 625, 347: 1.8; box corner 852, 340: 4.7; masts beside Boarding Area C: 0.5 to 2 |
| **5. All roofs, from the north** | Solved: eye -6945.17, -4617.34, 3384.87; yaw 33.68, pitch -22.08, roll -0.61; focal 21071; 3648 by 2432; crop 1350, 650, 2250, 1250 | [Aerial 01](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_01.jpg), 19 September 2026 | North block 1494, 1148: **0.1**; box 1634, 969: 1.2; pier's end 2058, 704: **2.6**. Wing 1's end is 7.5 off there: misread, not used |
| **6. The front** | Solved: eye 88.37, 53.12, 19.75; yaw 1.38, pitch -7.83, roll 1.31; focal 5591; 4032 by 3024 | [Photo of 12 August 2025](https://commons.wikimedia.org/wiki/Special:Redirect/page/172433028) | Left 16, right 17, a metre is about 80. Joints and levels only |
| 6b. The front at dusk | Eye 147, -10, 7.6, aimed at 95, 115, 13, 60 wide; dusk and night | RDH's photo, by eye | Glow, stripes, light bars |
| **7. All roofs, from the east** | Solved: eye -7966.13, 2592.44, 2825.09; yaw -17.13, pitch -20.43, roll -0.69; focal 14883; 3648 by 2432; crop 1250, 450, 1950, 950 | [Aerial 03](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg) | Box's far corner 1462, 647: **6.6**; pier's end 1314, 514: 3.2; bend 1460, 671: 1.3; a metre is 1.7 |
| **8. Tower side** | Solved: eye -712.90, 37.16, 67.29; yaw 3.36, pitch -6.46, roll -1.77; focal 3442; 4304 by 2870; crop 700, 1190, 2000, 1450 | [Departing flight](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG), 9 September 2025 | Boarding Area C's ridge 746, 1339: **8.2**; raised block 1533, 1313: 4.2; box's far corner 1433, 1229: 3.6; a metre is 4.9 to 3.6 |
| 8b. Sawteeth and joint | Solved: eye -260.27, 429.95, 5.73; yaw -81.38, pitch 2.72, roll 0.09; focal 1298; 1920 by 1080 | [Landing film](https://www.youtube.com/watch?v=Mz6xSfZz0MA) published on 29 September 2026, at 3:28 | Raised block 101, 535: 2.3; last sawtooth 171, 537: 0.7. **Use it between these two only:** nothing farther right was fitted |
| 9. Plan | Straight down, three of 230 m: middles 40, 150; 180, 60; 400, 250 | NAIP, May 2024: roofs lie 7 m too far east in it | Solar fields, plant, wells |
| 10. South-west corner and link | Eye 262, 0, 12, aimed at 214, -20, 10, 60 wide | | Link, bands, jut |
| **11. Beside the tower** | Eye -30, 105, 20, aimed at -48, 170, 12; eye -95, 240, 16, aimed at -49, 195, 12; both 60 wide, **in the app** | | No gap, no shared face |
| 12. Runway, crawl | Eye 290, 900, 5, aimed at 290, 290, 9, 40 wide; eye 240, 1290 at h 15 and 60, aimed at 240, 290, 9; each again 0.5 m aside | | No dash, no crawl in the bands |
| 13. Across the field | Eye 400, 3200, 30, aimed at 250, 200, 10, 15 wide, as a silhouette | | Long low line, one box, sawteeth by the tower |
| 14. West side; from the air | Eye 340, 160, 8, aimed at 340, 250, 9; eye 420, 60, 60, aimed at 300, 230, 8; eye 430, 480, 70, aimed at 330, 260, 10; all 60 wide | | Wings, garden, wells |

- **Light:** stills 5, 7 and 8 at 13:00, still 6 overcast, stills 2 to 4 at night, 8b at 14:00, the rest at 14:00.
- Frames of the films are sought with `-ss` before `-i`: 1195, 1282, 1284 and 208 seconds. Nothing of them is committed. The dossier's kept photo folder holds them.
- **The free cameras of 6b and 10 to 14 were tried in the app for this brief** with the map's Terminal 1 hidden, but for the one at h 60: none stands in a building or under the ground. Still 6's eye stands over the edge of the map's garage: if its roof cuts off the kerb, judge the panes only. A plan for `shoot.ts` gives `heightM` as h - 29.71.
- **For the owner, from the app:** 1 by day, dusk and night at bearings 200 and 240; 2 to 4 beside the film; 6 beside the photo; 6b; 8 and 11.

# Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 60,000), `flicker` and `hidden_levels`. "Near" is within 0.10 m for L, 0.30 m for M, as built for S. All heights are h.

1. Triangles at most 60,000; GLB at most 5 MB; 6 images, none over 1024 px; 12 materials.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents where there is relief, vertex colours over 1: 0 each.
3. Extent: u -68 to 553, v -46.4 to 364.2, highest point 23.40, lowest -4.61 or deeper.
4. **Rims,** rays down 0.2 m inside the face: box at 188.15, 248.5 and 152.9, 200.1 22.70; pier at 400, 288.15 and 528.3, 270 17.88; low deck at 400, 295.7 and 542.1, 270 12.63; north block at -46.1, 170 16.45; raised block at -48.8, 215 18.97; front at radius 154.8, angles 80, 30 and 0, 18.10.
5. **Decks,** rays down: (200, 235) 21.80; (330, 262) 17.25; (105, 168) 17.25; (490, 247) 12.08; (410, 262) 11.94; (300.5, 280.8) between lattice bars 12.0; (-30, 205) 17.75; (330, 249) 5.30.
6. **Arc:** the outer face at h 16 lies 154.6 m from u 0, v 0 at 20 angles, within 0.03 m, but for the entrance box.
7. **Boarding Area C,** rays down: (-29.5, 260) 16.52; (-29.5, 295) 17.55; (-34, 260) 13.94; (-34, 295) 14.99; (-42, 300) 10.92; (-47, 346) 8.55.
8. **Tower joint:** rays down at u -47.5, v 158, 170, 186 and 195 meet `roof_white` at 10.35. No face of this model lies within 0.05 m of the tower's base walls in their plane. Read both GLBs in one frame.
9. **Dashes.** For the cab's eye at h 63.35 and 63.38, no upward face within 4 m behind an outer wall has an angle to the line of sight above 0 and under d / (2 · 1663 · b), b being its distance behind the wall. Exceptions are listed in the measures with their place.
10. **Lower storey,** level rays at h 8 toward each wall: `dark_glass` at u 530, 500, 450, 410, 370, 320, 285 and 230 on v 295.9, `panel_grey` at u 514.5, 480, 432, 388.5, 347.5, 302 and 257, `dark_gap` at u 355.
11. **Upper storey** at h 13.6 on v 288.35: `dark_glass` at u 490 and 260, `panel_grey` at u 440, 390, 300. At h 16.5 `panel_grey` at u 490 and 260.
12. **West side,** rays from v 242 toward +v: at h 13.6 `dark_glass` at u 262, 320, 360, 480 on v 255.5, `panel_grey` at 276, 434. At h 8 `panel_grey` at u 330 and 363, `dark_glass` at 310.
13. **Box:** at h 19 the long wall is `panel_grey` at tone 0.55 at s 5, 19, 32.6, 46.5, 60.2, 73, 87, 100.8 and at full tone midway between. Exactly eight louvres.
14. **Foot:** level rays at h 2.5, between two columns, meet `dark_gap` behind v 295.9, 208.5 and u 204.3, and the floor lies under G + 0.35 there.
15. **Front:** 68 and 82 panes; level joint at 13.94, foot at 9.90; canopy at radius 150.3 at 9.75 at angles 70 and 20, none at 45 and -5.
16. Counts: 5 sawteeth, 2 wells, 3 skylights, 1 plant house, 4 portals. A ray down at the middle of every listed solar entry meets `solar`.
17. Fixed walkways: 7 on the airfield side, 4 on the slant, 4 at the end. Each touches its wall. **Pieces that float free: none.**
18. **Glow:** none on roofs, `solar`, `roof_brown`, `garden`, `wood`, louvres, or glass at v 208.5, u 0 to 50. Lower row of the front 0.50 within 5 percent in red; upper row at h 17.7 under 0.14. Pale walls at most 0.047 in any channel.
19. Both glasses carry `specularFactor` 0.3 and a colour of 7.667.
20. `manifest.json` after all KSFO scripts install, in any order: every earlier entry kept, `terminal-1` added, version 1.1.0, `removes` and `cameraPosition` unchanged. `check_scenery.py --strict scenery/KSFO` passes. The other GLBs and `card.webp` are byte for byte the same.
21. **Six gates are proved by breaking them:**

| Break | Fails |
|---|---|
| Lay the wings' decks level from 0.7 m behind the north faces | 9 |
| End the strip beside the tower at u -47.0 | 8 |
| Make the front of 20 straight pieces | 6 |
| Space the closed stretches evenly | 10 |
| Light the louvres and the strip at v 208.5 | 18 |
| Take the white patch's extra height away | 7 |

If a gate disagrees with the tables above, the tables win: report it and correct the gate.

# In the app

These are gates, after installing:

1. **Ground first.** Metres of the app's own height, over the ellipsoid; elevation is 32.31 more. Read twice, seconds apart. A miss over 0.10 m is reported before any height is changed.

| Point u, v | On | Off | | Point u, v | On | Off |
|---|---|---|---|---|---|---|
| **110, 110, the origin** | **-29.32** | **-29.27** | | 542, 296, pier's end | -29.16 | -29.43 |
| The tower's origin | -29.36 | -29.32 | | 340, 296 | -29.17 | -29.84 |
| -46, 150, north block | -29.36 | -28.86 | | 170, 250, lowest | -29.23 | -30.19 |
| -49, 230, raised block | -29.32 | -29.10 | | 204, 127 | -29.28 | -30.08 |
| -29, 364, Boarding Area C's end | -29.24 | -29.12 | | 212, -45 | -29.37 | -29.61 |

   `height` stays 0. With flattening off the pier's floors stand up to 0.9 m over the ground: the skirt covers that, and nothing is changed.
2. **Order:** the cab at bearings 200 and 240, 60 and 15 degrees, at 14:00, with the sun under 10 degrees, at dusk, at night with darkening off, then on; bearing 200 with flattening off; stills 2 to 4, 6, 6b, 8, 8b, 10 to 14; straight down with the model off and on.
3. **No line, dash or crawl** on rims, bands, lattice, solar rows and wings from the cab at 60 and 15 degrees and in still 12, two stills 0.5 m apart, flattening on and off. If the solar rows crawl from the cab, bring the gap's tone halfway to the panel's.
4. **Beside the tower:** the slit between base and north block is closed, seen from 20 m up on both sides; no flicker there while the camera moves.
5. No map block shows under or in the model, flattening on and off. The walkway, station bridge, connector and Boarding Area A stand as before, and link and connector meet without a gap.
6. No level surface over L\* 80, low sun included; pale walls at most 8 L\* over the lightest sunlit map wall; every paint within its range under "Materials". A paint outside it is changed once and measured again.
7. **Night:** the front 3 to 7 L\* under the International Terminal's hall glass in the same still; no pane over the brightest map window; floodlit walls 34 to 38 with darkening off and 22 to 26 with it on, C\* under 7.
8. Ground line all round with flattening on and off: no gap, nothing floating, no bright picture under the storeys or the kerb slab.
9. The tower still passes its own view from the cab, since the airport is published as one.

**Calibrations,** measured once and written into `docs/modelling/ksfo.md`; no gate afterward: half the lidar returns within 0.06 m of rims and decks (the scans are in the dossier's kept folder, `lidar/`); largest miss of the outline in every solved still at both ends; L\* and C\* of every paint; triangles by part.

# Chosen here

| Item | Build |
|---|---|
| Origin on the kerb front's curve | u 110, v 110: the ground there moves by 0.05 m between flattening on and off |
| Main roof flat | 17.25; the real one is folded by 0.3 m |
| Edges B and C, and the front's slope as a remedy against dashes | 0.40 a metre; 0.07 a metre over 7 m |
| **Kerb slab, its columns and the dark storey under it** | Slab from radius 146.5 to 156, 0.9 m thick |
| Undercrofts | 5 m deep, columns every 10.5 m |
| Portals at angles 78, 60 and 32; three open bays beside each | As given |
| Window bars every 1.5 m, panel joints every 3.0 m, glass 0.25 m back | As given |
| Fixed walkways end blunt, one column each | As given |
| Solar rows in the north part of the roof | Two rings of even slabs |
| Panels on v -23 and on the entrance box; link closed from 4.6 m up | Plain |
| Garden's paving and triangles | Eleven, sides 6 to 10 m |
| Solar panels lighter than in the dossier | L\* 28 to 36 on screen |
| Night: west and south-west sides, raised block, Boarding Area C's slots, canopy | As given |
| Floodlight of 0.045 on the airfield walls | Until question 1 is answered |

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| 1. **How light are the airfield walls at night?** The film shows them lit by the apron masts, half as bright as the windows | **Softly lit:** as light as the International Terminal's plain walls | As dark as those with darkening on; or twice as light, nearer the film |
| 2. What stands before the kerb front, since the app draws no raised road and the look guide leaves pavements out? | **The pavement alone,** as a slab on columns | Nothing, so the front stands on a dark storey; or the road as well, 20 m wide |
| 3. The terminal's own name on the front, black, 1.35 m high (F)? The look guide allows plain lettering of the building | **Yes,** as the International Terminal has its own. **Left off until answered** | Never |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| West and south-west sides close up: no photo shows them, only the scan's pattern of glass and panel | The scan's pattern in the airfield side's bands |
| Front of the terminal under the road | Dark, with columns |
| Night on every side but the airfield's and the front | See "Chosen here" |
| Whether a new roof for Boarding Area C has been let | The old one |
| Solar panels added since May 2024 | As in NAIP 2024; Aerials 01 and 03 show the same fields |

Nothing here stops the build.
