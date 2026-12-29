# Brief: KSFO Terminal 2 with Boarding Area D

Issue TC3D-699 (Model KSFO: Terminal 2 with Boarding Area D). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Terminal 2" chapter of the KSFO dossier](../dossiers/ksfo.md#terminal-2). Read [the modelling guide](../README.md) and [the KSFO lessons](../ksfo.md) before the first script, and [Terminal 1's brief](ksfo-terminal-1.md) for the joint. Where a number here differs from the dossier, this brief wins.

- **Basis letters** L, N, M and F are the dossier's: lidar, NAIP, solved photo, estimate from a photo. **D** is read in the running app for this brief. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L was cut again for this brief.** Rims and decks hold within 0.1 m, edges within 0.3 m. Where a wall is panel the scan has returns, where it is glass almost none.
- **M** comes from seven pictures whose cameras are under "Stills", each with its error at the near and the far end.
- **The south side is now in a photo.** The [landing film](https://www.youtube.com/watch?v=Mz6xSfZz0MA) published on 29 September 2026 passes it at 115 to 330 m, from 2:36 to 3:29.
- No number comes from Esri, Google or Bing. The app's satellite picture was looked at, never measured.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No airline name, logo, gate number, sign, vehicle, aircraft, person or apron mast.

| | |
|---|---|
| Scripts | `scripts/scenery/ksfo/terminal_2.py`, new, started from `terminal_1.py` of TC3D-697 (its `Plan`, edges, bands, feet, gates and `--break`); `scripts/scenery/ksfo/tower.py`, changed |
| Output in `scenery/KSFO/` | `terminal-2.glb`, **one file**, id `terminal-2`, no `role`; `tower.glb`, built again |
| Origin, u 45, v 63 | **37.616704, -122.383013** |
| Blender +X is **u**, bearing | 162.8, along the kerb front toward the tower |
| Blender +Y is **v**, bearing | 72.8, out along Boarding Area D |
| Manifest `rotation`, and the axis for `views.at` | 162.8 |
| Manifest `height` | 0 |
| Skirt | 5 m below zero, on every wall, column and foot that meets the ground |

If TC3D-697 has not landed when this starts, copy what is needed from its branch and say so in the report: `Plan` moves to `scripts/scenery/common/` only when both are on main.

# One rule for every point

**All places below are the dossier's u, v and h:** metres, h over 2.5 m elevation. South, toward the tower, is +u. One function places every point and every camera:

`place(u, v, h) = (u - 45, v - 63, h - 0.41)`

- 0.41 is the drawn ground at the origin (D). So every roof stands at its real elevation.
- The ground the app draws with flattening on, in h, is **G(u, v) = 0.37 + 0.00072 u + 0.00017 v**, within 0.02 m at 336 points (D).
- **Contact darkening starts at G,** not at zero: cut the wall rows at G + 0, 0.15, 0.30 and 1.40.
- No vertex colour goes over 1. Every material's base is the lightest colour it carries.
- **Tower's model to this frame:** its X, Y in metres about its axis at u 108.87, v -31.28 give `u = 108.87 + 0.7096 X - 0.7046 Y`, `v = -31.28 + 0.7046 X + 0.7096 Y`. Its height 0 is h 0.45.

## Why this origin, and why one GLB

- **The dossier's zero, on the kerb, would break the joints.** With flattening off the drawn ground there rises by 0.66 m, while under the tower it moves by 0.03 m and under Terminal 1's origin by 0.05. The model would climb 0.6 m out of both.
- At u 45, v 63 it moves by 0.01 m or less, and by 0.07 m at most within 5 m (D). So all three models keep their heights to each other with flattening on and off.
- With flattening on, the drawn ground differs by 0.2 m over the whole building. With it off it lies between h -0.84 (u 40, v 85) and **1.69** (u 55, v 75, a hump under the walkway). Skirt and open storeys take both.
- The whole takes about 20,000 triangles, a seventh of the guide's limit. A file each for pier and walkway would only add seams in roofs that run on.

# What the app draws today (D)

Asked for its ids at 34 points from straight above, 3D buildings on, flattening on and off: the answers are the same.

| Id | Drawn today | Do |
|---|---|---|
| way/60500080, "Terminal 2" | Not its own outline; only its three parts below | hide |
| way/550704748 | Yes, 30 m high over the front hall | hide |
| way/550704746, way/550704747 | Yes, 25 m high at the ends of the airfield block | hide |
| way/550704743, walkway past the tower | Yes, from 5 to 20 m up, twice too high | hide, and build it |
| **way/933656604**, corridor to Terminal 3 | **Yes, as a flat slab 3 m high on the ground.** The real one hangs from 4.2 to 10.5 m | hide, and build it |
| **way/933656603**, link in the north corner | The same, 3 m high, inside this model's foot | hide, and build it |
| way/550704745, the old tower's block | No: `removes` holds it | stays there; see "The tower" |
| way/1165569776, bridge to the train station | Yes, 11 to 16 m, up to v -0.8 | keep |
| way/987221399, Terminal 3's office block | Yes, 34 m high | keep |
| way/220838186, train station | No | nothing |
| Most of the terminal and **all of Boarding Area D** | **Nothing: a flat satellite picture** | build |

With all seven hidden in a trial, nothing of Terminal 2 was left but the picture and the tower's own block. The picture's white roof edges lie up to 5 m beside the real walls. Report any white strip with a still, add no plate.

# Rulings

| Point | Ruling and reason |
|---|---|
| State | Today's. The film of September 2026 and the aerials of 19 September 2026 show no change since the scan of autumn 2023 |
| Jet bridges | **Only the seven stubs of the building itself.** At Terminal 2 the moving bridges begin right at the wall, so there are no fixed walkways as at Terminal 1 |
| Walls under the upper road | The app draws no raised road. As at Terminal 1: a dark storey behind columns, under a kerb slab at the road's height |
| "Terminal 2" over the kerb, "SAN FRANCISCO" behind the pier head's front glass | Both built: see "Rulings of the owner" |
| Obstruction lights | None: the obstacle file has none here |

# What a controller and a pilot notice

The cab's eye is at u 112.8, v -27.3, **h 63.45** with flattening on and off. **It does not see the wing at its own foot,** nor the terminal: the tower's crown hides every roof nearer than these distances, at h 10.9 (measured with rays in the tower's GLB):

| Bearing | From | | Bearing | From |
|---|---|---|---|---|
| 0 | 257 m | | 50 | 228 m |
| 20 | 250 | | 60 | 219 |
| 35 | 240 | | 70 | 210 |

Straight down there is only the crown's own deck. So of the whole model **the cab sees the head of Boarding Area D,** at bearings 34 to 68, and the small box before it.

| Part | Distance | Bearing | Under the horizon | Pixels a metre at 60 degrees, at 15 |
|---|---|---|---|---|
| Small box, south wall | 227 m | 46 | 11.8 | 7.2, 31 |
| **Folded roof,** ridge | 271 m | 48 | 9.4 | 6.1, 26 |
| **South drum** | 259 m | 58 | 10.4 | 6.3, 28 |
| North drum | 297 m | 40 | 9.1 | 5.5, 24 |
| South tip | 266 m | 67 | 11.2 | 6.1, 27 |
| Head's front edge | 295 to 338 m | 42 to 63 | 8.8 to 10.1 | 4.9 to 5.6, 21 to 24 |

- **From the cab it is a building of one roof:** a grey-beige arrow with a pale folded sheet between two round drums, just over the crown's rim. The head's south-west walls show as a strip 6 m high, seen from above.
- **From taxiways and runways** it is a long grey ribbon on dark legs: white-grey panel over one tall band of dark glass, both drums over it, the pale folded roof between them, the plain long box behind.
- **From the air** the white airfield block lies across a beige building, and thin white corridors lead from both its corners.

## Ten things that must be right

1. **The folded roof:** three sheets with one ridge across the pier, the middle one 3 m higher, all falling toward the airfield under a deep upright edge.
2. **Two true cylinders,** 21.7 m across, of ribbed pale metal, each with one group of four louvres toward the runways.
3. The head's outline: an arrow with three stubs on its two back sides and two on its front.
4. **One tall band of glass round the head, 3.6 m high, and a thin one, 1.6 m, along the pier.**
5. The closed panels in the glass stand where the photo has them. They are not a rhythm, and north and south differ.
6. The pier stands open and dark under 3.6 m.
7. **White roofs only on the airfield block, the low corners, the corridors and the strip by the tower.** All other roofs are grey-beige.
8. The airfield block is dark, a good third as light as the pier's walls.
9. The walkway: two bends, one square bay with taller glass, then two storeys along the tower's foot.
10. Terrace: a row of white uprights before a glass room and a wood-coloured wall.

# Parts and sizes

## Masses

All L. **Rim** is the top of the edge, **deck** the roof inside it. "Edge" is explained below.

| Mass | Outline, u, v | Rim | Deck | Edge |
|---|---|---|---|---|
| **Front hall** | -46.4, -0.1; 47.25, -0.1; 49.3, 5.4; 47.5, 5.95; 45.8, 1.8; 39.0, 1.8; 24.4, 36.8; -23.9, 36.8; -38.4, 1.8; -45.2, 1.8; -46.6, 5.95; -48.55, 5.7 | 21.48 along the kerb, 1.9 m wide, with both returns; 21.30 on the slanting sides | trough: 20.75 at v 2.5, 19.96 at v 19 to 24, 20.60 at v 36.5 | A |
| **Side roofs** | 39.0, 1.8; 47.7, 1.8; 55.95, 21.6; 30.8, 21.6, and mirrored about u 0.4 | 14.95 | 14.65 at v 11, 14.38 at both ends | A |
| **Low roof and yard, south** | 30.8, 21.6; 55.95, 21.6; 59.9, 31.0; 63.2, 37.4; 66.0, 37.4; 74.1, 57.65; 63.6, 62.0; 50.8, 62.0; 49.2, 63.3; 38.3, 63.1; then along the airfield block back | 11.55 from u 66, v 37.4 round to 38.3, 63.1 | 10.40 | C on the rim |
| **The same, north** | -30.2, 21.7; -55.25, 21.7; -59.0, 31.0; -61.0, 37.6; -65.9, 37.6; -73.3, 57.7; -62.7, 62.2; -50.2, 62.4; -37.6, 63.4; along the block back | 11.55 | 10.30 | C on the rim |
| **Airfield block** | -35.0, 36.8; 31.0, 36.8; 31.0, 42.2; 52.35, 42.2; 46.2, 57.5; 38.3, 57.5; 38.3, 63.1; -37.6, 63.1; -37.6, 57.5; -45.4, 57.5; -51.6, 42.2; -35.0, 42.2 | 20.12 | 19.67 | C at v 63.1 and 57.5 |
| **Terraces** | between the block and u 57.55, v 42.2 to 56.45; to u -56.85 | no rim | 14.90 | uprights |
| **Pier with head** | see below | **10.87** | 9.85 at v 65 to 130, 10.15 at the neck and beside the drums, falling to 9.70 along the head's front. Built level at **10.00** | C |
| **Long box, sides** | -17.6, 72.3; 18.35, 72.3; 18.3, 118; -17.55, 118 | 13.90 | 12.55 | C |
| **Long box, middle** | -9.0, 72.3; 9.8, 72.3; 9.8, 118; -9.0, 118 | 16.80 | 15.80 | C |
| **Its end part** | -17.55, 118; 18.3, 118; 18.15, 140.4; -17.5, 140.3 | 16.80 | 16.40 | C |
| **Small box** | -9.3, 165.6; 10.1, 165.6; 10.0, 182.7; -9.3, 182.7; and a link behind it, u -2.5 to 3, v 182.7 to 189, 13.15 high | 15.95 | 15.55 | A toward v 165.6, else C |
| Turned box | -19.7, 181.5; -13.89, 187.15; -20.99, 194.01; -26.45, 188.2; beyond it a lower part to -12.3, 188.7 and -19.5, 195.6, **13.42** high | 16.35 | 15.95 | A |
| **South wing** | 45.2, -1.85; 77.70, -34.45; 94.05, -18.20; 77.02, -1.05; 78.15, 0.08; 56.45, 21.94; 47.7, 1.8 | 14.05 along the kerb, else 12.75 | 12.75 near the kerb, 12.40 at the inner side | K, A |
| **North wing** | -45.2, -1.85; -82.25, -38.95; -98.9, -22.3; -54.85, 22.3; -47.0, 1.8 | the same | the same | K, A |
| **High strip, south** | 94.05, -18.20; 99.94, -12.35; 82.90, 4.80; 77.02, -1.05 | 15.70 | 15.45 | A |
| **High piece, north** | -66.6, 8.3; -54.4, 20.7; -60.9, 36.2; -77.65, 19.65 | 15.30 | 15.08 | A |
| Court, south | 78.15, 0.08; 82.6, 4.5; 63.1, 24.75; 61.3, 31.5; 59.9, 31.0; 56.45, 21.94 | 11.00 on the side toward the airfield | 9.25 | A |
| Court, north | -66.6, 8.3; -77.65, 19.65; -78.2, 20.4; -109.9, -11.3; -98.9, -22.3 | 10.90 beside the corridor | 9.30 | A |
| **Low roof, south** | 99.94, -12.35; 103.42, -8.90; 107.31, -12.65; 111.35, -8.59; 103.22, -0.25; 100.63, -2.83; 68.2, 29.8; 63.1, 24.75 | 5.60 | 5.20 | A |
| Low roofs under both corners | u 50.8 to 75, v 62 to 66.5; u -63.5 to -50.5, v 62.3 to 66.5 | flat | 5.25 | none |

**Where two outlines overlap, the higher roof wins.** Where they leave a slit under 0.5 m, carry the lower roof on to the higher wall. The ground between walkway and south corner, about u 70, v 61, is really open.

**Pier with head,** outline from the airfield block: -34.8, 63.2; then north side backward from the list's end. South side first:

`35.3 63.1; 35.5 109.7; 21.44 133.9; 21.44 140.0; 26.0 140.0; 26.0 146.5; 21.44 146.5; 21.43 178.3; 34.1 191.0; 38.9 187.3; 43.5 191.9; 38.8 195.7; 55.1 212.1; 59.1 207.5; 64.2 212.6; 59.3 216.5; 74.0 230.8; 78.2 226.5; 88.0 236.5; 61.0 263.6; 49.1 263.7; 27.4 259.7; 26.9 265.7; 20.6 264.5; 21.1 258.1`

`-18.75 258.3; -30.0 260.3; -29.55 266.6; -35.8 267.1; -36.6 261.5; -48.85 263.7; -60.3 263.6; -87.3 236.5; -72.2 221.4; -67.85 225.75; -51.7 209.6; -56.4 205.3; -51.7 201.1; -47.0 204.8; -21.9 179.6; -21.9 146.6; -27.9 146.6; -27.9 140.1; -21.9 140.1; -21.9 132.2; -34.8 109.7`

**The two sides are not mirror images everywhere.** The stubs, the high piece, the courts and the closed panels differ. Build each side from its own numbers.

## The head's folded roof

Three closed sheets, 0.30 m thick, over open air and glass. L, 0.05 m, but for the edge's depth (M).

| Sheet | Plan | Heights along v |
|---|---|---|
| **Middle** | u -15.3 to 16.0 from v 197 to 219, narrowing to -13.9 and 14.7 at v **231.2**; behind v 197 its corners run in to u -6 and 7 at v 187.5 | 13.65 at v 187.5; 16.45 at 198; **18.50 at the ridge, v 218.8**; 15.75 at 231.2 |
| **Sides** | from under the middle sheet to u ±30 at v 218, ±28 at v 229.2; back along a slant to u ±17 at v 197 | 13.85 at v 206; 14.75 at 212; **15.45 at the ridge, v 218**; 13.70 at 229.2 |
| Their outer slopes | from u ±30 on, falling by 0.35 a metre to u ±35.5 at v 218, ±32 at v 226 | 13.4 at the outer edge |

- **Upright edge** along the front of all three: 1.25 m deep, standing-seam metal, seams every 0.9 m (M).
- Underside white, rising inward by 0.05 a metre. It is seen from the apron.
- **Glass under it:** front wall **3.75 m** behind the edge, at v 227.45, from u 12.40 to -11.60, from the deck to the underside, in 14 panes of 1.71 m (M: film frames 2:36 and 2:56, 0.1 m). A level bar runs at h 12.80 through all panes and one at 13.77 in panes 1, 3, 7, 9, 12 and 14, counted from the south (M, both frames).
- **At the sides:** the side sheets' front edges begin at u 13.90 and -13.05 (M); their glass stands in the front glass's line (S). The middle sheet hangs over its sides by 2.0 m as well, with an edge along its slope 0.95 m deep from the ridge back and 1.25 m at the front (M, stills 3 and 4). The step under it is glass, 1.2 m high at the front, highest under the ridge and running out to nothing at v 199 (M). Elsewhere the sheet's edge stands on plain panel.

## Drums

Centres **46.7, 223.0** and **-46.15, 223.0**, radius **10.85** (L, 0.05 m), rim 16.15. The roof is a shallow cone, falling from 15.95 at the rim's inner side to 15.45 in the middle. Ribs run level, one every 0.30 m, in the image (M).

- **Louvres:** four in a row, each 1.35 m wide with a pale post of 0.2 m between them, h 11.3 to 14.15. On the south drum from angle 31 to 61, on the north one from 121 to 148, counted from +u toward +v (M, 0.3 m).
- 72 straight pieces each: the middle of one lies 0.01 m from the circle. Shaded smooth.

## Kinds of roof edge

**Why:** a deck hidden close behind its wall shows through it as dashes while its angle to the line of sight is above 0 and under d / (2 f b) (look guide, section 5). Worked out for the cab at 60 degrees, f 1663, for each wall it sees. At 15 degrees the distances needed are a quarter.

| Wall seen from the cab | Distance | Slope of sight across the wall | A level deck must begin | One falling 0.07 a metre |
|---|---|---|---|---|
| Neck, south | 219 to 231 m | 0.58 | 0.30 m in | 0.35 |
| Head, three south-west walls | 231 to 266 m | 0.25 | 0.40 | 0.56 |
| Head, north-west walls | 314 to 335 m | 1.17 | 0.64 | **0.68** |
| Small box, two walls | 224 to 239 m | 0.46; 0.25 | 0.36 | 0.48 |
| **Drums** | 254; 290 m | 0.19; 0.17 | 0.42; 0.54 | 0.68; **0.93** |
| Folded roof | 225 to 280 m | it leans toward the cab up to the ridge. Behind it the middle sheet falls 0.22 a metre and turns away; the sides fall 0.16 and are still seen, at a graze | nothing hidden | |
| Pier, long box, terminal, wings, walkway | | hidden by the crown | | |

Flattening moves the eye by 0.02 m against this model, so on and off give the same table.

| Edge | Section inward from the outer face | Where |
|---|---|---|
| **A**, upright | rim level 0.4 m, then straight down to the deck, which begins 0.70 m in | As the table of masses says: walls no aircraft and no cab looks across |
| **C**, long fall | rim 0.40 m, then steeply down to **0.49 over the deck** at **0.75 m** in, then falling **0.07 a metre** for 7 m to the deck. Where the rim stands less than 0.61 over the deck, it starts 0.12 under the rim and meets the deck sooner | All walls the airfield sees |
| **D**, drum | rim 0.40 m, down 0.20 to **0.95 m** in, then the cone | Both drums |
| **K**, kerb slope | from 14.05 at the face to 13.45 at 3.0 m in, then down to 12.65 at 3.5 m (L) | Both wings, kerb side |

- **Edge C is what Terminal 1's first run learned:** with upright rims, clean from the cab, the app drew dots from 1 km. It turns the deck away from every eye that looks down by less than 4 degrees: up to 80 m high at 1 km.
- **It starts deeper than Terminal 1's,** which begins 0.10 under the rim and stands up to 0.5 m over the scan: only the fall and its place behind the wall count against dashes, not its depth (S, worked out). So the decks here are at the scan's height 7.75 m in. If the app shows a dash in run 1, start it 0.12 under the rim as there, and report it.
- Rims fall inward by 0.02 m, so that none is a level face. A rim that changes height climbs along one whole side.
- One plan for all roofs, plant included, as in Terminal 1: a deck running on under a box draws dashes at its foot.

## Walls: the bands

"Glass" stands 0.20 m behind the face; its sill falls outward by 0.05 m.

| Wall | From the ground up, h | Basis |
|---|---|---|
| **Head,** all sides | open to **3.65**; panel to 4.95; **glass 4.95 to 8.55**, one level bar at 7.55; panel to the rim | M in five frames, 0.15 m |
| **Neck, taper and pier** | open to 3.65; panel to 5.60; **glass 5.60 to 7.20**; panel to the rim | M, north side |
| **Low corners** | north: dark blue, set back 1.0 m, to 3.65, then plain panel. South: plain from the low roof up | M; L |
| **Airfield block, long front** | from the pier's deck: panel to 11.55; **dark strip 11.60 to 13.60**; panel to 15.80; **glass 15.80 to 18.90** with level bars at 16.80 and 17.70; panel to the rim | L, M |
| Its short returns, u -37.6 and 38.3 | glass from 11.6 to 19.9, dark | M |
| **Terrace walls** under the deck | panel, one dark strip 11.60 to 13.40 | M |
| Long box, end part, small box | plain panel, with slots and louvres below | M |
| Front hall, side roofs, wings toward the airfield, high pieces | plain panel | M |
| **Walkway and corridors** | open to **4.45**; panel to 6.45; **glass 6.45 to 8.60**; panel to the rim | M in three frames, 0.3 m |

**Bars in the glass:** upright every 1.73 m, 0.09 m wide, `#E4E5E3`, in the image; those of the front pane with the letters 0.07 m, `#D3D4D0`. Panel joints every 3.46 m, on every second bar (M). In the walkway every 7.8 m a post 0.25 m wide, no bars (M).

**Closed stretches.** Everything not named here is glass in its band. "s" is metres from the first corner given. M, 0.4 m; those marked S are mirrored.

| Wall | Closed at |
|---|---|
| South tip's front, from 88.0, 236.5 to 61.0, 263.6 | s 3.9 to 6.4; 31.1 to 33.7 |
| Front, south part, 61.0, 263.6 to 27.4, 259.7 | none |
| Front, middle, 21.1, 258.1 to -18.75, 258.3 | s 15.4 to 17.9 |
| Front, north, -18.75 to -30; and from -36.6, 261.5 | all of the first; the first 0.3 m of the second |
| North tip's front, from -60.3, 263.6 to -87.3, 236.5 | s 2.9 to 5.3; 26.8 to 29.3 |
| North tip's back, from -87.3, 236.5 to -72.2, 221.4 | s 16.8 to the end |
| Next to it, -67.85, 225.75 to -51.7, 209.6 | s 0 to 2.5 and the last 2.5 (S) |
| From -47.0, 204.8 to -21.9, 179.6 | s 0 to 10.3 |
| South tip's back and the two walls after it | the last 2.5 m beside each stub (S) |
| From 34.1, 191.0 back to 21.43, 178.3 | none (S) |
| Taper, both sides | the 4.5 m next to v 133 |
| Pier, north | v 85.4 to 63.2: the link stands there |
| Pier, south | v 85.4 to 63.1 (S) |
| Stubs | all plain panel to 3.65, a pale flush door 2.4 by 2.6 m in the blunt end |

- **Long box, slots:** outer walls h **11.20 to 11.90**, v 75.0 to 114.5; middle walls h **13.40 to 14.10**, v 77 to 114.5, on both sides, flush cells (M north; the outer south one is lit in the night film, v 75 to 107).
- **Louvres,** flush cells with level blades: end part, both long walls v 122.5 to 126.4, h 11.2 to 14.9; its front u -1.2 to 5.1, h 11.3 to 14.9; small box, both long walls v 168.0 to 172.3, h 10.7 to 14.9 (M, 0.4 m; both sides seen).

## Terraces

Both ends of the airfield block (M north and south).

- **White uprights** on the deck's edge, 0.12 m square, 14.90 to **17.95**, every 1.45 m along the outer side and every 1.6 m along the front. A flat rail 0.12 m high joins their feet and heads.
- **Glass room** under the block's roof: the block's slanting end wall is glass from 14.95 to 18.60. The last 5 m of it toward v 42 are the **wood-coloured wall**, flush.

## Kerb front

The upper road is not drawn, so the front goes down to a slab.

| Part | Place | h | Basis |
|---|---|---|---|
| Panel, pale blue-grey, joints every **0.65 m** in height and 3.44 m along (M, photo of 2 June 2025) | v -0.1 | 16.05 to 21.48; beside the recess, u 41.3 to 47.25 and mirrored, down to the slab | L, M |
| **Ledge,** closed, pale | v -0.95 to -0.1, u -41.3 to 41.3 | 15.80 to 16.05 | L |
| **Slate band** | v 0.35 | 13.90 to 15.80, one level joint at 15.20 | M |
| **The name,** white, on the slate band, 0.15 m thick | "Terminal" u 31.7 to 38.5, capitals 1.21 m, outlines drawn from the photo (art review by day: a tight, bold grotesque); then a disc of 1.70 m at u 39.85 in which the 2 is cut out | letters 14.36 to 15.57, disc 14.04 to 15.74 | M, 0.15 m |
| **Four rows of panes** | v 0.40, u -41.3 to 41.3, 24 bays of 3.44 m | 8.95 to 13.90, bars at 10.0, 11.3 and 12.6 | M, 0.15 m in height; bay width weak, 0.3 m |
| **Canopy,** green glass, 0.12 m thick | v -6.3 to -0.95, u -46 to -4.9 and 3.6 to 46 | 8.98 at its outer edge, 8.75 at the wall | L |
| Its arms | one under every second joint, 0.2 by 0.25 m | under the glass | S |
| Shop glass and doors | v 0.60 | 5.05 to 8.75, dark openings 3.4 m wide at u -30, -12, 12 and 30 | S |
| **Kerb slab** | v -8.0 to 0.8, along both wings 5 m wide | top 5.05, 0.9 m thick, closed | L top; the rest S |
| Columns, back wall | 0.8 m thick every 10 m at v -7.0; `dark_gap` wall at v -2.0 | ground to the slab | S |

**Wings, kerb side:** edge K over a dark band of glass 9.5 to 13.2, slate to 8.7, shop glass from 5.05 (S: the scan has no returns between 5.2 and 14, so it is glass). Bays 3.44 m.

The map's station bridge runs into the front at u -4.9 to 3.6, 11 to 16 m over the ground. The canopy stops there.

## Walkway and corridors

White roof: rim 10.50 on the airfield side, then from 10.38 at 0.75 m in falling 0.07 a metre to 10.03 at the inner side, which has no rim. Underside level at 4.45, rising 0.1 m inward.

| Piece | Outline, u, v | Notes |
|---|---|---|
| **Walkway** | 111.35, -8.59; 115.43, -4.54; 92.71, 18.34; 92.2, 24.0; 95.5, 27.7; 88.0, 35.6; 80.4, 65.0; 35.4, 78.5; 35.4, 72.0; 76.7, 61.1; 83.6, 31.1; 79.7, 26.5; 86.7, 19.5; 86.9, 16.0 | L, 0.4 m. Columns 0.8 m thick every 13.7 m, 1.0 m behind the outer face |
| **Its square bay,** from 95.5, 27.7 to 88.0, 35.6 | | glass 5.95 to 9.45 in a white frame 0.35 m wide (M) |
| **Strip by the tower,** two storeys | 107.31, -12.65; 115.52, -4.45; 141.20, -30.32; 133.45, -38.02 | deck 14.95, rim 15.40; glass 6.60 to 8.75 **and 11.00 to 14.35**, both unbroken, a post every 6.2 m; panel between (M, 0.3 m; L) |
| Its foot | | panel to the ground with two dark openings, 4.2 m high, s 2.5 to 6.5 and 17 to 21 from 141.20, -30.32; open from s 31 on (M) |
| **Low end toward Terminal 1** | 133.45, -38.02; 141.20, -30.32; 151.38, -31.65; 146.93, -36.08; 146.40, -37.35; 139.64, -44.07 | deck **10.55**, no rim; the wall from 141.20 to 151.38 as the walkway's, open below 4.45 |
| **North link** | -50.2, 62.4; -50.2, 66.3; -37.3, 83.2; -34.8, 83.2; -34.8, 63.2 | deck 10.20, rim 10.75; glass 5.05 to 8.45 (M) |
| **North corridor** | -65.9, 37.6; -70.4, 44.6; -89.9, 19.8; -117.0, -4.2; -110.0, -11.2; -76.1, 22.5; -63.2, 37.0 | rim 10.60 outside; glass 5.20 to 8.70, posts every 9.5 m (M) |

## Under the storeys

As in Terminal 1: soffit level with the panel's foot, rising 0.1 m inward; back wall `dark_gap` 4.7 m behind the face; **floor** `dark_gap` at G + 0.30, out to 0.4 m behind the face, falling outward to G + 0.12, its front running down as the skirt.

- **Columns of the pier:** 0.9 m square, 0.9 m behind the face, every **13.7 m** on the two tips' fronts, 13.0 m from the corner 88.0, 236.5 (M), and at about that distance elsewhere. One stands under each stub (M).
- **Legs of the head's front,** between the corners 61.0, 263.6 and -60.3, 263.6: one every **5.19 m**, one and a half panels of the wall over it, columns and braces by turns, the first column 1.6 m from the corner (M, 0.5 m; stills 3 and 4. The middle front is hidden there: S).
- **A brace** is two struts, 0.45 m thick, that lean from one head outward to the ground: the head 2.7 m wide and 0.6 m deep under the soffit, the feet 4.1 m to each side (M, 0.3 m). A column stands in the shade 1.5 m behind the face under each head. Build them in the front's three walls only.
- Walkway and corridors have no back wall: one looks through. Their floor is the ground.

## Plant

L. Closed boxes in the plan of the roofs, grey, tops falling 0.05 m to one side.

| Part | Middle u, v | Size along u, v | Top |
|---|---|---|---|
| **Lift house** | 21.9, 40.2 | 6.3 by 6.8 | **23.35** |
| Box beside it | 28.0, 40.0 | 5.6 by 5.6 | 21.40 |
| On the block | -33.0, 57.7 | 8.9 by 4.9 | 21.48 |
| On the joint | -25.6, 40.1; -8.6, 39.6; 8.9, 39.6 | 5.8 by 4.2; two 4.0 by 3.2 | 21.45 |
| Two on the front hall | -6.6, 31.1; 7.2, 31.1 | 6.3 by 7.8 | 22.08 |
| On the side roofs | 42.0, 4.2; -41.8, 4.4 | 8.0 by 2.0 | 16.80 |
| In the yards | 52.2, 25.7; -54.0, 26.5 | 5.0 by 5.0 | 12.05 |
| On the head | 32.0, 238.9; -24.2, 233.2; -11.4, 247.9 | 4.6 by 4.6; 4.5 by 2.5; 3.9 by 3.9 | 10.98; 11.0; 11.44 |
| Beside the folded roof | 33.5, 204.9 | 6.6 by 4.7, turned 45 | 11.70 |
| **Three glass domes** on the long box | 0.5, 80.8; 0.4, 99.1; -2.0, 113.6 | 1.8 across, on curbs | 17.30 |

Ducts, pipes, rails, hatches and units under 1 m are left out. So are the thin masts on the drums.

**Pieces that float free of the rest: none.**

# Where this model ends

| Neighbour | The joint |
|---|---|
| **Tower's base building,** north wall, tower's Y 19.70 | South wing and high strip end at the tower's **Y 19.72**, from 77.70, -34.45 to 94.05, -18.20 and on to 99.94, -12.35; the low roof goes on along it to the base's corner at 103.42, -8.90, turns it and ends at the strip by the tower. The base's roof (h 14.95, rim 15.25) stands 2.5 m over the wing and 0.5 m under the strip. West of the tower's X -18.3 the wing's end wall stands free, 6 m wide |
| **Its east wall,** from the tower's 11.9, 19.7 to 12.8, -30.9 | Low roof, strip by the tower and low end stand 0.02 m before it, all along. The base's rim shows 0.30 m high between two white roofs: accepted, the real building has no step there |
| **Terminal 1,** `terminal-1.glb` | Its low roof at h 10.35 (10.45 there, over 2.6 m) ends at its u -48.70. The low end begins at its **u -48.55**, which is the line 139.64, -44.07 to 146.40, -37.35, so it overlaps by 0.15 m with its deck at 10.55. **Compare elevations, not h:** Terminal 1's zero is 0.1 m higher, so its roof lies at 10.45 here and the step is 0.10 m. From 146.40, -37.35 on the wall stops 0.05 m short of the raised block's wall, its u -49 |
| **Terminal 3's office block,** way/987221399 | Its drawn face runs along u + v = -120.9. North wing, court and corridor end 0.2 m inside it, at u + v = -121.2 |
| **Station bridge,** way/1165569776 | Ends at v -0.8, 0.15 m inside the ledge, before the panel. Nothing to do |

The gap of 0.02 m to the tower is under a quarter of a pixel from 100 m, and no two walls share a plane.

# The tower, built again in the same change

**Orchestrator decision:** the plain Terminal 2 block goes, the base building stays.

| In `tower.py` | Change |
|---|---|
| `build_terminal_2`, `grid_columns`, `scatter_panes`, `draw_panes`, `measure_grid` | removed, with every constant only they use: `TERMINAL_2` to `TERMINAL_2_GAP`, `GRID_*`, `PIER` to `BAY`, `PANE_*`, `WARM` to `COOL`, `pane_rng`, `WALKWAY` |
| Views 19, 21 and 22, and the block's lines in `measure_blocks` and `measure_colours` | removed |
| Trim sheet, three images | cut from 512 by 2048 to **512 by 1024**: the upper half held only the block's panes. The strips below keep their pixels |
| `REMOVES`, way/550704745 | moves to `terminal_2.py`, which passes `removes` to `install`. The line in the file stays as it is: an id in `removes` hides its building even if a model fails to load, and the old tower's block is really gone |
| `ENTRY`, `CAMERA` | unchanged |

**What must come out** (counted in today's GLB):

| | Before | After |
|---|---|---|
| Triangles | 22,136 | **20,430** |
| of `clear_glass`, `grey_wall`, `white_deck` | 992, 590, 1,678 | 92, 201, 1,261 |
| Every other material | 18,876 | the same count |
| Materials; images | 10; 6 | 10; 6 |
| Farthest point from the axis | the block, 155 m | the base building, 36 m |

**Proof that the rest stays** (gate 19). Build the script of main and the changed one on the same builder, since a Mac and a Windows builder give other bytes. Drop the 1,706 triangles whose corners all lie at Y over 60 from the first file. The others must be the same, triangle by triangle and in order: places, normals, tangents and vertex colours exactly.

- Texture places are exactly the same on `shell_panel`, `crown_top` and `grey_wall`. On every material of the trim sheet u is the same and v is 2 v - 1 of the old one, counted from the top as glTF does.
- The panel's two images and the wall's are the same byte for byte. The three trim images equal the old ones' lower half pixel for pixel.
- All of the tower's own measures pass, the sill and the view from the cab among them.

Entries in the shared `scenery/KSFO/manifest.json`, written by `install`:

```json
{
  "id": "terminal-2",
  "modelFile": "terminal-2.glb",
  "scale": 1,
  "position": { "lat": 37.616704, "lon": -122.383013, "height": 0, "rotation": 162.8 },
  "replaces": [
    "way/60500080", "way/550704746", "way/550704747", "way/550704748",
    "way/550704743", "way/933656603", "way/933656604"
  ]
}
```

- **The version stays 1.1.0.** San Francisco is published as 1.0.0; the file already says 1.1.0 for the hangar, and that number covers the hangar, Terminal 1 and this model together. If 1.1.0 is published before this lands, it becomes 1.2.0.
- The other entries, `removes`, `cameraPosition` and `card.webp` stay as they are.

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All masses, rims and decks; folded roof with its upright edge; drums; glass set back in its bands; slots, louvres and doors as flush cells; terrace uprights; ledge, recess, canopy, arms, slab; columns, braces, soffits, floors; plant and domes |
| **Image** | Window bars, panel joints, ribs of the drums, seams of the folded roof, louvre blades, all glow |
| **Left out** | Lettering but for the two names, gate signs, moving bridges, apron and roof lamps, stairs, ladders, rails, pipes, ducts, masts, baggage gear, road, everything inside |

# Materials

Eleven. All opaque, single-sided, metallic 0. "Also" gives the finished colour of a part: the script divides it by the base in linear light and writes the result as vertex colour. **Where Terminal 1 has the same paint, its value is taken over unchanged.**

**L\* in the app** is worked out as in Terminal 1's brief: a level roof reaches the tone curve at 0.56 of its linear base, 0.80 on a June noon, a sunlit wall at 0.62 to 0.73, a shaded one at 0.185.

| Material | Used on | Base colour | Roughness, reflection | L\* in sun; in shade |
|---|---|---|---|---|
| `roof_white` | Airfield block, low corners, walkway, corridors, strip by the tower, ledge, uprights, soffits; **the drums' copings,** rim and slope 0.95 m deep, also `#C3C5C6` | `#DCDBD6` | 0.90, 1 | **66 to 78**, never over 80; 34 to 38; copings 62 to 68 |
| `roof_grey` | All other flat roofs, box tops, drum tops | `#9C978D` | 0.90, 1 | **43 to 53**; 15 to 19, C\* at most 8 |
| `panel_grey` | Pale walls; rims' outer faces at full base `#D3D4D0` | `#D3D4D0`; **walls also `#C3C6C8`**, walkway, corridors and strip also **`#A2A5A7`**, low corners also `#B0B3B5`, plant also `#A9ADAF` | 0.55, 1 | walls **60 to 67**, walkway **50 to 55**, low corners 55 to 61; 29 to 35, 22 to 27, 25 to 30 |
| `metal_dark` | Airfield block and its terraces' walls | `#7F8285` | 0.50, 1 | 35 to 42; 13 to 21 |
| `roof_metal` | Folded roof's upright edge; its sheets also `#B4BABD` | `#C3C6C8` | 0.85, 1 | sheets **55 to 66**, the slope toward the sun up to 72; edge in shade 31 to 35 |
| `drum_metal` | Drums; all louvres at 0.70 with their blades | `#C3C5C6`, ribs at 0.90 | 0.45, 1 | 60 to 68 facing the sun, 48 to 60 turning away; 27 to 33 |
| `dark_glass` | All glass but the canopy | `#161C20` foot to `#2A3338` head, bars `#E4E5E3`, in the front pane `#D3D4D0` and its letters `#E4E5E3`, on the kerb `#14191C`; the long box's slots `#6A6D70`, without reflection | 0.15, **factor 0.3, tint 7.667** | 14 to 45 |
| `canopy_glass` | Canopy, domes | `#A6B2AD` | 0.85, 1, as at Terminal 1 | 50 to 60 |
| `slate` | Kerb panel; band over the panes and wings' band also `#5E646C`; the north corner's blue foot also `#2E3A4C` | `#B9C2CC` | 0.55, 1 | 40 to 46; 27 to 31, C\* at most 8; foot under 12 |
| `wood` | Terrace wall | `#8A6B54` | 0.70, 1 | 29 to 35, C\* at most 26 |
| `dark_gap` | Undercrofts, floors, dark openings | `#3A3C3E` | 0.90, 0.3 | under 20 |

**Where the colours come from.** No photo is calibrated: they serve for ratios in linear light within one photo.

| Reading | Values | Taken |
|---|---|---|
| Pale walls in shade, September 2025 | pier's head `#818386`, L\* 55, as Terminal 1's box in the same photo (54) | Terminal 1's grey |
| **Walkway against the head,** both walls facing the same way in one sunny frame | L\* 67 and 80: 0.65 | 0.66 |
| **Airfield block against the pier,** shade | `#54575B`, L\* 37 and 55: 0.41 | 0.40 |
| North corner against the pier | L\* 50 and 55: 0.80 | 0.80 |
| **Grey-beige against white roofs** | aerials L\* 59 and 87: 0.39; September 2025 L\* 64 and 88: 0.46 | 0.43 |
| Folded roof against white roofs | aerial L\* 74 and 87: 0.67 | 0.69 |
| Drum | L\* 51 to 58 beside walls of 54 in shade, 88 with a highlight in sun | as the walls, a little glossier |
| Louvres | on the drum 0.75 of it in light; in September 2025 0.33 of the drum and 0.34 of the boxes' wall, the long slots 0.18 | one look for all: the drum's own paint with blades, 0.6 of its light in all |
| Bars in the glass | pale, seen at 13 pixels a metre in sun: they read as thin white lines, each with the light of 0.03 to 0.04 m of wall | `#E4E5E3`, 0.09 m wide; at `#9EA3A6` they did not show in the app, at `#D3D4D0` and 0.07 m they had half the film's light |

- **A roof edge is paler than its wall:** the rim's outer face, 0.25 m high, at the full base.
- **Measure before trusting a tone or a width:** the bars, the rim's face and the louvre posts are read again in photo and still with the same camera, the still shrunk to the photo's pixels, at half height.
- White roofs vary by 2 L\* at most, over 20 m or more, in vertex colour. No other surface borrows `wood`. The material `slate` is the kerb's: its base is the kerb panel's `#B9C2CC`, and slate and the north corner's foot are darker by vertex colour, since the kerb's panels need a picture of their own.

**Images:** five, drawn by the script, none over 1024 px. (1) Dark glass: strips for head, pier, airfield block, walkway, kerb, shops and slots, five kinds of pane, and one strip for the front glass with its letters; (2) all light at night, of glass, walls, drums, folded roof and canopy.

(3) Panel tile that wraps both ways, 6.92 by 4.6 m, joints 0.03 m, upright ones 0.80, level ones 0.92; (4) sheet with ribs, seams and blades; (5) the kerb's panels, 3.44 by 2.6 m, joints 0.88 and 0.04 m. **No normal map:** relief is left to tones, as in Terminal 1.

# Night

Emissive means lit after dusk; values are linear. **Judge night darkening off first, the app's default, then on.** Source: the [night film](https://www.youtube.com/watch?v=7EQkIXEqOmU) of August 2026 passes the south side from 21:27 to 21:32; frame 21:30 is solved. The dossier had no night picture.

**In it this building is much darker inside than Terminal 1.** Its walls are lit by the apron masts as Terminal 1's are (L\* 56 to 62 in both), but the head's glass is darker than the walls round it: L\* 48 in the middle, 64 at its brightest spots. Only the walkway's band by the tower is as bright as Terminal 1's panes. **For head, pier and airfield block the owner decided otherwise:** see "Rulings of the owner".

| Part | Level and colour | On screen, L\*, off; on | Basis |
|---|---|---|---|
| **Head's glass,** all sides | **0.40** neutral, in runs of three to five whole bays; every fourth run **0.35 warm** | 60; 60 and 52; 52 | owner's ruling: Terminal 1's rule |
| Pier's and neck's band | **0.45** neutral, every fourth run 0.35 warm | 64 from the taxiway | the same |
| **Long box, outer slot, south;** the other slots | 0.30; 0.16 | 54; 38 | film; S |
| **Walkway and corridors** | **0.35** neutral, unbroken | 58; 58 | film |
| Strip by the tower: lower storey; upper storey | 0.35; 0.08 nearly neutral | 58; 26 | film |
| Airfield block: window strip; dark strip; terrace room | **0.45** neutral, every fourth run 0.35 warm; 0; 0.16 nearly neutral, (1.0, 0.94, 0.87) | 60 from the taxiway; under 12; 43 | the same; S |
| **Letters behind the front glass** | 0.20 neutral | | S: no film shows them at night |
| Glass under the folded roof | 0.12 nearly neutral: warm, it came out orange | 30 | S |
| Kerb: four rows of panes; shop glass; wings | 0.30; 0.45; 0.30 neutral, whole bays | 54; 66; 54 | S |
| Canopy, underside; from above | 0.60 neutral; 0.04 nearly neutral | 78; 34 | S |
| **Pale walls and drums toward the airfield** (normal within 80 degrees of +v; the low corners' fronts and the stubs' doors less, as their paint is darker), end part's and small box's sides, folded roof's upright edge | floodlit by the apron masts: **0.045** of (1.0, 0.95, 0.86), even | **33 to 36; 22 to 25**, C\* under 3 | film |
| Pier's, neck's and box's long walls; walkway, corridors, strip | 0.015; 0.030 of the same | 29, 25; 13, 15 | film |
| Airfield block's metal | 0.02 | 17; 10 | S |
| Roofs, plant, louvres, undercrofts, kerb panel, slate, wood | 0 | white roofs 31; 12, grey 14; 4 | |

**Beside its neighbours,** measured in the app with darkening off and on: the International Terminal's terrace panes stand at L\* 62 to 67, its unlit white walls at 34 and 15; Terminal 1's lit panes are meant for 62, its floodlit walls for 35 and 24. The walls match.

- **A wall the controller looks at stays under C\* 7.** The film's walls are C\* 10 to 16, yellow-green: that is the camera.
- Lit glass comes in the runs given above. No single dark pane inside a run; panes vary by a tenth. Within a pane 1.0 at the head to 0.65 at the sill. Bars and posts stay dark.
- Wherever a tone darkens a lit paint, darken the glow too.
- By day nothing glows. The still at noon proves it.

**The owner sees the night look** before this lands: stills 1 and 7 at night, and 10, each with Terminal 1 in the frame if it has landed.

# Traps to expect

- **Two frames with two zeros.** Terminal 1 counts from 2.6 m elevation, this model from 2.5, the tower from the drawn ground, 2.95. Compare models by elevation only.
- **The origin decides the joints.** At any other place flattening off lifts this model against the tower. Gate 8 reads all three GLBs in one frame, but only the app shows the ground.
- **The folded roof has edges in the air.** Every sheet is a closed shape; the middle sheet's side edges overhang the lower sheets by 0.10 m, so that no face is shared.
- **The braces and columns must not come through the soffit:** they are one shape with it and have no heads of their own.
- **Every open foot needs its floor,** or the satellite picture's white roof lies in the shade. Walkway and corridors have none: there the picture shows white strips. Report them with a still.
- **The hump at u 55, v 75** reaches h 1.69 with flattening off, 2.7 m under the walkway. Nothing is changed for it.
- **The mesh is 311 m long.** Test joints in float32, as the GLB stores them.
- **The court, low roofs and yards lie behind high walls.** No eye on the ground sees them; keep them plain.

# Budget and stages

| Part | Triangles, aim | | Part | Triangles, aim |
|---|---|---|---|---|
| Masses, rims, decks | 4,500 | | Kerb front, canopy, slab | 2,000 |
| Bands of glass, closed panels, slots, louvres | 5,000 | | Undercrofts, columns, struts | 3,500 |
| Folded roof, drums | 1,500 | | Terraces, plant, domes | 1,500 |
| Walkway, corridors, strip | 1,500 | | | |

**Aim for 20,000 triangles; the limit is 50,000. The GLB: aim 2 MB, limit 5.** Eleven materials, five images. The tower: 20,430 triangles, at most 1.5 MB.

| Run | Build | Judged on |
|---|---|---|
| **1. Tower and shape** | `tower.py` first, with its proof. Then every mass with its rim and edge, folded roof, drums, walkway, corridors and strip as closed blocks, plant. One grey. Manifest entry | Stills 1 to 6, 8, 9, 11; gates 1 to 9, 19 |
| **2. Airfield side** | Bands, closed panels, slots, louvres, undercrofts, columns, struts, walkway's glass, terraces | Stills 2 to 6, 8; gates 10 to 14 |
| **3. Kerb side and paint** | Front, ledge, slate, panes, canopy, slab, wings; all paints and images | Stills 1 to 4, 10, 12; gates 15, 16 |
| **4. Night and app** | Glow, install, all stills, proofs, "In the app", lessons into `docs/modelling/ksfo.md` | All; gates 17 to 21 |

Each run is meant for about 100 calls. A run that reaches 85 with a part still open reports and stops there.

# Stills

Cameras in u, v, h. **Solved** ones go into `views.photo`: yaw anticlockwise from +u, roll as that function takes it. "Off" is the distance in pixels between this brief's points and the photo, at the near end and at the far end.

| Still | Camera | Compare with | Off, near and far |
|---|---|---|---|
| **1. From the cab,** 14:00, low sun, dusk, night | Eye 112.84, -27.33, 63.45; bearing 50, 10 down, 60 wide; bearings 42, 50 and 62, 9 down, 15 wide | "What a controller and a pilot notice". **The main view** | |
| **2. South side and walkway** | Eye 172.90, 319.52, 3.32; yaw -121.16, pitch 2.95, roll 0.56; focal 1693; 1920 by 1080 | [Landing film](https://www.youtube.com/watch?v=Mz6xSfZz0MA), 3:28.6 | South tip 1396, 521: **0.9**, a metre is 14.7; box corner 1242, 533: **5.8**, 7.2; tower's foot 134 and 306, 554: 3.7 and 0.7, 5.4 |
| **3. Head, front** | Eye 44.21, 385.06, 5.37; yaw -87.36, pitch 1.12, roll -0.34; focal 1540 | The same, 2:56 | South front corner 819, 502: **0.6**, 12.6; south drum 0.8 to 1.1; tower's crown 747, 364: **0.5**, 3.7 |
| **4. Head, north part** | Eye -68.00, 385.74, 4.95; yaw -77.94, pitch -0.75, roll -1.60; focal 1634 | The same, 2:36 | North front corner 1197, 432: **1.2**, 13.5; north drum 981 and 1189: 7.0 and 4.9; tower's crown **1.6**, 3.7. Drum: heights only |
| **5. North side, all of it** | Eye -481.00, 329.10, 73.44; yaw -39.21, pitch -6.63, roll -2.00; focal 3756; 4304 by 2870; crop 0, 1330, 2500, 1830 | [Departing flight](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG), 9 September 2025 | North tip 354, 1705: **1.4**, 10.2; long box 1010, 1482: 1.1; airfield block 1616, 1409: **7.5**; kerb wall 2010, 1363: 3.9, 6.9. **Reads heights 0.4 m too low** |
| **6. From the runway** | Eye 635.33, 713.43, 6.52; yaw -132.57, pitch 5.43, roll -0.77; focal 1767 | [Runway film](https://www.youtube.com/watch?v=VHfOZty2bTc), 2:26 | South front corner 1254, 693: **0.5**, 2.5; box corner 1102, 685: 1.4; tower's crown **0.9**, 2.0 |
| **7. South side at night** | Eye 574.44, 204.68, **-5.18**; yaw -162.71, pitch -4.02, roll -0.41; focal 1690 | Night film, 21:30 | South drum 1592, 343: **0.3**, 3.4; small box 1356, 352: 4.5; long box 1283, 351: 3.5; tower's crown **1.9**, 3.3. The eye comes out under the ground, so its height is wrong: for ratios of light and places along the walls |
| 7b. The same place, free | Eye 574, 205, 4, aimed at 10, 175, 10, 40 wide; night | by eye | Lit bands, walls |
| 8. All roofs, from the east | Eye -3753.16, 7235.60, 2811.98; yaw -62.09, pitch -20.39, roll 0.70; focal 14868; 3648 by 2432; crop 1550, 780, 2050, 1030 | [Aerial 03](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg), 19 September 2026 | Read on the enlarged overlay: south tip and north tip within 2, airfield block within 4; a metre is 1.75 |
| 9. Plan | Straight down, three of 150 m: middles 0, 20; 0, 150; 90, 10 | NAIP, May 2024: roofs lie up to 7 m too far east in it | Which roofs are white |
| 10. Kerb front | Eye 35, -52, 12, aimed at 12, 0, 12; eye 95, -62, 14, aimed at 62, -14, 10; 60 wide; day, dusk, night | [Photo of 2 June 2025](https://commons.wikimedia.org/wiki/File:SFO_-_June_2025_-_Sarah_Stierch.jpg), by eye: its camera does not solve better than 18 pixels | Ledge, slate, four rows |
| **11. The joints,** in the app | Eye 165, 5, 22, aimed at 142, -34, 9 (Terminal 1); eye 128, 22, 24, aimed at 104, -4, 11 (tower); eye -128, 42, 18, aimed at -85, 18, 8 (Terminal 3); eye 190, 150, 30, aimed at 50, 70, 12; 60 wide | | No gap, no shared face, no slab on the ground |
| 12. Terrace | Eye -105, 95, 28, aimed at -50, 50, 15, 60 wide | still 5 | Uprights, wood |
| 13. Runway, crawl | Eye 250, 1230 at h 5 and 60, aimed at 10, 200, 10, 15 wide; each again 0.5 m aside | | No dash, no crawl in bars and ribs |
| 14. Across the field; from the air | Eye 300, 3200, 30, aimed at 0, 150, 10, 15 wide, as a silhouette; eye -150, 330, 90, aimed at 0, 150, 10, 60 wide | | Two drums, folded roof, long low line |

- **Light:** stills 2 to 4 at 14:00, when the sun has left the front and still lies on the south tip, as in the film; 5 overcast, 6 and 8 at 14:00, 7 and 7b at night, the rest at 14:00.
- Frames of the films are sought with `-ss` before `-i`: 208.6, 176 and 156 seconds; 146; 1290. Nothing of them is committed. The dossier's kept photo folder holds the films.
- **Every free camera of 10 to 14 but 7b was tried in the app for this brief,** with the map's Terminal 2 hidden: none stands in a building or under the ground. A plan for `shoot.ts` gives `heightM` as h - 29.81. The app's camera takes no roll.
- **For the owner, from the app:** 1 by day, dusk and night; 2, 3 and 5 beside their photos; 7b; 10; 11.

# Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 50,000), `flicker` and `hidden_levels`. "Near" is within 0.10 m for L, 0.30 m for M, as built for S. All heights are h of this brief.

1. Triangles at most 50,000; GLB at most 5 MB; at most 5 images, none over 1024 px; 11 materials.
2. Double-sided, not opaque, open edges, inward shapes, vertex colours over 1: 0 each.
3. Extent: u -117.0 to 151.4, v -44.1 to 267.1, highest point 23.35, lowest -4.59 or deeper.
4. **Rims,** rays down 0.2 m inside the face: kerb at 0, 0.1 21.48; airfield block at 0, 62.9 20.12; pier at 35.2, 95 10.87; head at 0, 258.0 10.87; long box at 18.1, 95 13.90 and 9.6, 95 16.80; end part at 0, 140.2 16.80; low corner at 57, 61.8 11.55; wing at 60.35, -16.7 14.05.
5. **Decks,** rays down: (10, 20) 19.96; (45, 11) 14.65; (10, 53) 19.67; (55, 50) 14.90; (28, 95) 10.02; (14, 95) 12.79; (0, 130) 16.40; (0, 174) 15.55; (0, 243) and (65, 240) 10.00; (88, -6) 15.45; (-66, 22) 15.08; (85, 10) 5.20.
6. **Folded roof:** (0, 218.8) 18.50; (0, 205) 17.15; (0, 226) 16.90; (24, 212) and (-24, 212) 14.75; (24, 226) 14.20. Behind the middle ridge no face points toward the cab's eye.
7. **Drums:** the outer face at h 14.5 lies 10.85 m from each centre at 24 angles, within 0.03 m. Rays from outside at h 12.7 and angles 34, 42, 50, 58 (south) and 124, 131, 138, 145 (north) meet a louvre, at 0 and 200 the drum's metal.
8. **Joints,** all three GLBs in one frame by elevation: no face of this model within 0.015 m of the tower's base walls in their plane; none farther than 0.025 m from the base's north wall along the wing, the strip and the low roof; a ray down at u 142.5, v -40.5 meets `roof_white` of this model at elevation 13.05; no face in one plane with Terminal 1's. If `terminal-1.glb` is not on main yet, take its branch's file.
9. **Dashes.** For the cab's eye at h 63.43 and 63.47, no upward face within 4 m behind an outer wall has an angle to the line of sight above 0 and under d / (2 · 1663 · b), b being its distance behind the wall. The same for eyes at u 250, v 1230, h 15 and 60. Exceptions are listed in the measures with their place.
10. **Head's glass,** level rays at h 6.5: on the south tip's front `dark_glass` at s 2, 15, 28 and 36, `panel_grey` at s 5 and 32.5; on the north tip's front `dark_glass` at s 1, 15 and 34, `panel_grey` at s 4 and 28; on the middle front `dark_glass` at s 8 and 30, `panel_grey` at s 16.6. At h 4.3 and 9.5 `panel_grey` at all of them.
11. **Pier's band,** rays at h 6.4: `dark_glass` at v 100, 120 and 160 on both sides; at h 5.0 and 8.0 `panel_grey` there.
12. **Slots and louvres:** 4 slots; louvres 3 on the end part, 2 on the small box, 4 on each drum.
13. **Walkway:** rays at h 7.5 meet `dark_glass` on every outer side; at h 5.5 and 9.5 `panel_grey`. The strip by the tower at h 7.7 and 12.7 `dark_glass`, at 9.9 `panel_grey`. A level ray at h 2.5 across the walkway at u 85, v 45 meets nothing of it but a column.
14. **Foot:** level rays at h 2.5, between two columns, meet `dark_gap` behind the head's front and the pier; the floor lies under G + 0.35 there, or, where the ground drawn without flattening is higher, at most 0.3 m over that. No strut or column has a head over the soffit.
15. **Kerb:** 24 bays by 4 rows; ledge at 16.05, v -0.95; canopy at v -6.2 at 8.98 at u -30 and 30, none at u 0.
16. Counts: 2 drums, 3 sheets, 3 domes, 1 lift house, 7 stubs, 2 terraces with at least 16 uprights each. **Pieces that float free: none.**
17. **Glow:** none on roofs, louvres, `wood`, `slate`, undercrofts and the dark strip. No pane over 0.46 at its middle, the shop glass among them. Pale walls at most 0.047 in any channel.
18. `dark_glass` carries `specularFactor` 0.3 and a colour of 7.667.
19. **The tower,** as under "The tower": 1,706 triangles gone, the rest identical, all its own measures pass.
20. `manifest.json` after all KSFO scripts install, in any order: every earlier entry kept, `terminal-2` added, version 1.1.0, `removes` and `cameraPosition` unchanged. No id stands in two places. `check_scenery.py --strict scenery/KSFO` passes. The GLBs of International Terminal, hangar and Terminal 1 and `card.webp` are byte for byte the same.
21. **Seven gates are proved by breaking them:**

| Break | Fails |
|---|---|
| Set the origin at the dossier's zero, u 0, v 0, without changing the manifest | 8 |
| Lay the drums' roofs level at 15.70 from 0.5 m behind the rim | 9 |
| Mirror the south tip's closed panels to the north tip | 10 |
| Make the drums of 16 pieces | 7 |
| Let the folded roof's middle sheet end level behind the ridge | 6 |
| Shift one vertex of the tower's base building by 0.01 m | 19 |
| Leave out where in its picture each material's light lies | 17 |

If a gate disagrees with the tables above, the tables win: report it and correct the gate.

# In the app

These are gates, after installing:

1. **Ground first.** Metres of the app's own height, over the ellipsoid; elevation is 32.31 more. A miss over 0.10 m is reported before any height is changed. `height` stays 0.

| Point u, v | On | Off | | Point u, v | On | Off |
|---|---|---|---|---|---|---|
| **45, 60 and 45, 65, beside the origin** | **-29.40** | **-29.39, -29.41** | | 87, 237, south tip | -29.34 | -30.01 |
| The tower's origin | -29.36 | -29.33 | | -87, 237, north tip | -29.46 | -30.05 |
| 0, 0, kerb front | -29.44 | -28.78 | | 0, 180 | -29.41 | -29.31 |
| 139, -44, low end | -29.34 | -29.02 | | 55, 75, highest | -29.39 | -28.12 |
| -105, -9, corridor's end | -29.53 | -28.92 | | 40, 85, lowest | -29.40 | -30.65 |

2. **Order:** the cab at bearing 50, 60 and 15 degrees, at 14:00, with the sun under 10 degrees, at dusk, at night with darkening off, then on; bearing 50 with flattening off; stills 2 to 6, 7b, 10 to 14; straight down with the model off and on.
3. **No line, dash or crawl** on rims, drums, folded roof, bars and ribs from the cab at 60 and 15 degrees and in still 13, two stills 0.5 m apart, flattening on and off. If the drums' ribs crawl from the cab, bring their tone halfway to the metal's.
4. **The joints** (still 11) with flattening on **and off**: wing and strip against the tower, low end against Terminal 1, wing and corridor against the office block. No gap over 0.03 m, no step that is not in this brief, no flicker while the camera moves.
5. No map block shows under or in the model, flattening on and off: no slab at the north corner, no walkway 20 m high. The station bridge and the office block stand as before.
6. No level surface over L\* 80, low sun included; pale walls at most 8 L\* over the lightest sunlit map wall; every paint within its range under "Materials". A paint outside it is changed once and measured again.
7. **Night:** head, pier and window strip as bright as Terminal 1's main windows in the same still, within 4 L\*; floodlit walls 33 to 36 with darkening off and 22 to 25 with it on, C\* under 7.
8. Ground line all round with flattening on: no gap, nothing floating, no bright picture under the storeys or the kerb slab. With it off, name each place where the ground stands over a floor.
9. **The tower still passes its own view from the cab** and its stills 1 to 4, since the airport is published as one and its file changed.

**Calibrations,** measured once and written into `docs/modelling/ksfo.md`; no gate afterward: half the lidar returns within 0.10 m of rims and decks but for the strips behind edge C (the scans are in the dossier's kept folder, `lidar/`); largest miss of the outline in every solved still at both ends; L\* and C\* of every paint; triangles by part.

# Chosen here

| Item | Build |
|---|---|
| **Origin at u 45, v 63** instead of the dossier's kerb point | Keeps the joints with flattening off |
| One GLB for terminal, pier, walkway and corridors | Budget and ground allow it |
| **Corridor way/933656604 and link way/933656603 hidden and built,** against the dossier's "keep" | Drawn today as slabs 3 m high on the ground |
| way/550704745 stays in `removes`, set by the new script | It would come back if the model failed to load |
| Tower's trim sheet halved | 512 by 1024 |
| Edges C and D against dashes, C starting deep behind the rim | 0.07 a metre from 0.75 m in; cone from 0.95 m |
| Head's deck level | 10.00; the real one swings between 9.70 and 10.30 |
| Folded roof's glass at its sides 2.0 m behind the edge | As given; the front is measured now |
| South pier walls, neck, back of the south tip, upper slot of the long box | North side mirrored; the film shows the same bands where aircraft leave a gap |
| Jet bridges none; stubs with a flush door | As given |
| Undercrofts 4.7 m deep, braces only at the front | As given |
| **Kerb slab, columns, dark storey, shop glass, doors; wings' kerb side** | As given |
| Upright wall fin and pipes at the tower's south-east corner | Left out |
| Night: airfield block, terrace, folded roof, kerb, canopy, north side | As given |

# Rulings of the owner

| Question | Ruling |
|---|---|
| 1. How bright is Boarding Area D at night? | **As bright as Terminal 1's main windows, with a few warmer bays** (29 December 2026). The film shows them darker than the walls; the levels under "Night" follow the ruling |
| 2. The name "Terminal 2" over the kerb | **Yes,** as Terminal 1 carries its own (28 December 2026) |
| 3. "SAN FRANCISCO" in pale letters behind the head's front glass | **Yes,** by day and at night (29 December 2026) |

**The letters** (M, film frames 2:36 and 2:56): capitals 1.45 m high, h 12.15 to 13.60, 18.0 m wide, their middle at u 0.2 on glass at v 227.45, 0.315 m apart, strokes 0.167 m. They are part of the front pane's picture, since every material is opaque.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Kerb front below the canopy, wings' kerb side, colours in sun | See "Kerb front" |
| South wall of pier and neck behind parked aircraft | North side mirrored |
| Night on the north side, the kerb and the airfield block | See "Night" |
| Whether the terrace's glass room reaches the front | Slanting end wall only |

Nothing here stops the build.
