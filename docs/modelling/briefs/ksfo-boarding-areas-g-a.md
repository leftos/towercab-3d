# Brief: KSFO Boarding Areas G and A

Issue TC3D-700 (Model KSFO: Boarding Areas G and A). What these two models need beyond the [look guide](../../scenery-art-direction.md) and the ["Boarding Areas G and A" chapter of the KSFO dossier](../dossiers/ksfo.md#boarding-areas-g-and-a). Read [the modelling guide](../README.md), [the KSFO lessons](../ksfo.md) and, for the closest finished pier, Terminal 1's chapter there once it has landed. Where a number here differs from the dossier, this brief wins.

- **Basis letters.** L is the lidar of autumn 2023, measured again for this brief. M is read in a photo whose camera was solved on it. F is judged by eye on a photo or film. D is read in the running app, most of it on a trial block-out of both piers. **S** is chosen here, with no source.
- **The lidar decides** wherever a photo disagrees with it. A closed panel sends returns back and a pane sends almost none, so it also says **where a wall is glass**.
- **No airline or terminal name, letter, gate number, sign or logo anywhere.** The real boxes and roof edges carry some; here they are plain.
- **Exteriors only.** No moving jet bridges, vehicles, aircraft, masts, fences, stairs or roof lamps.

**The words used here.** The *block* is the long house across the pier's root: a *step* on its terminal side, a *main roof* with a glass *top storey* under its eave, a *lower storey* around it. The *fan* is the low curved roof between block and pier. An *oval* is a raised roof on the pier. A *module* is 15.85 m of pier wall. A *bridge box* is the fixed house from which jet bridges leave.

# Two models, one script

| | Boarding Area A | Boarding Area G |
|---|---|---|
| Script | `scripts/scenery/ksfo/boarding_areas.py`, which builds both | the same |
| Output in `scenery/KSFO/`, and id | `boarding-area-a.glb`, `boarding-area-a` | `boarding-area-g.glb`, `boarding-area-g` |
| Origin, s 0, t 0 | **37.613951, -122.388628** | **37.617218, -122.389899** |
| Blender +X is **s**, outward along the pier | bearing **207.8** | bearing **297.8** |
| Blender +Y | **+t** | **-t** |
| **t**, across the pier toward the airfield | bearing 117.8, left of s | bearing 27.8, **right of s** |
| Manifest `rotation`; `height` | 207.8; 0 | 297.8; 0 |
| Drawn ground at the origin, in h | **0.44** | **0.09** |
| Skirt | to h -5.0 | to h -5.0 |

**Why two files.** The piers stand 370 m apart with the terminal between them. With terrain flattening off the ground under them moves by different amounts, and one origin could serve only one of them.

**h** is metres over 2.5 m elevation, as in the dossier and in the International Terminal's chapter. One function places every point, with `SIDE` 1 for A and -1 for G and `GROUND` 0.44 and 0.09:

`place(s, t, h) = (s, SIDE * t, h - GROUND)`

**Block and fan are given in u and v,** the terminal's frame, for A. For G the same numbers hold with u mirrored: G's real u is -8 - u. Both go through one function:

`pier(u, v) = (0.70711 * ((u - 185.8) - v), 0.70711 * ((u - 185.8) + v))`, giving s and t.

- **With `SIDE` -1 every face turns inside out.** Reverse the order of its points in the one place where faces are made, never part by part.
- Everything that differs between the piers stands in two tables, `A` and `G`. No other branch on the side.

**Check points that catch a mirrored or swapped pier,** read back from the GLB through the manifest's place and rotation, within 0.3 m:

| Point | A | G |
|---|---|---|
| Middle of the first oval's long side toward the airfield | s 61.8, t 12.7: 37.613405, -122.388827 | s 28.0, t 13.35: 37.617442, -122.390109 |
| Dark box on the last oval | s 257.7: 37.611897, -122.389989 | s 311.5: 37.618527, -122.393020 |
| First bridge box, outer side | s -11.5, t 28.5: 37.613923, -122.388281 | s -25.5, t 32: 37.617366, -122.389475 |

# What the app draws today, and what is hidden

Seen for this brief from the cab, from straight above and from both roots, 3D buildings on, flattening on and off (D). Hiding both ways and putting trial models in their place was tried.

| Id | Drawn today | Do |
|---|---|---|
| **way/25373322** | Block G and pier, one dark glazed block 25 m high | **hide** |
| **way/25373323** | Block A, pier and link, the same | **hide** |
| way/550704742, interim walkway | **Yes, once Block G is hidden:** from h 5 to 15, along the block's end to a head at s -40, t 44 | keep; this model brings the piece that joins it |
| way/1339740188, its continuation | yes, a low passage | keep |
| way/221663595, train station; way/24294331 and way/24294330, garages | yes, 20 m | keep |
| relation/17538425, Terminal 1 | yes, until TC3D-697 lands | keep |

- The dossier has way/550704742 as not drawn. It was hidden inside Block G.
- With both ways hidden, the satellite picture shows the real roofs flat on the ground, up to 10 m beside their places, and a dark real shadow along both piers. The models cover most of the roofs. **What is left stays:** report a pale strip with a still, add no plate.

```json
{
  "id": "boarding-area-a",
  "modelFile": "boarding-area-a.glb",
  "scale": 1,
  "position": { "lat": 37.613951, "lon": -122.388628, "height": 0, "rotation": 207.8 },
  "replaces": ["way/25373323"]
},
{
  "id": "boarding-area-g",
  "modelFile": "boarding-area-g.glb",
  "scale": 1,
  "position": { "lat": 37.617218, "lon": -122.389899, "height": 0, "rotation": 297.8 },
  "replaces": ["way/25373322"]
}
```

**The version stays 1.1.0.** `scenery/KSFO/manifest.json` says 1.1.0 and that version is unpublished, so a new building raises nothing ([scenery-publishing.md](../../scenery-publishing.md)). If 1.1.0 is published before this lands, it becomes 1.2.0. All other entries, `removes`, `cameraPosition` and `card.webp` stay.

# The drawn ground

Metres above the ellipsoid, read at 127 places from the cab at 60 degrees and from straight above (D). Add 29.81 for h with flattening on.

| Place s, t | A, on | A, off | G, on | G, off |
|---|---|---|---|---|
| **Origin** | **-29.37** | **-29.51** | **-29.72** | **-29.44** |
| 20, 24; 20, -26 | -29.35; -29.38 | -29.44; -29.45 | -29.76; -29.73 | -28.98; -29.96 |
| 110, 0 | -29.33 | -29.62 | -29.82 | -28.97 |
| 170, 0 | -29.31 | -29.63 | -29.87 | **-28.76** |
| 200, 24 | -29.29 | **-29.35** | -29.91 | -28.94 |
| 290, 0 | -29.28 | -29.67 | -29.96 | -28.90 |
| Pier's end | -29.28 | -29.62 | -30.00 | -28.82 |
| Block, u 145, v -62; v 98 | -29.41; -29.39 | -29.81; -29.60 | -29.69; -29.66 | -29.64; -29.52 |

- With flattening on the ground is level within 0.2 m under A and 0.3 m under G. `height` stays 0.
- **With it off the ground under Pier G rises up to 0.7 m over the origin's.** So the dark floors lie higher there: see "The open storey".
- A tile seen from far away reads up to 0.7 m lower than from near by with flattening off. Read ground heights with the camera over the pier.
- In a stills plan `heightM` is **h - 29.81**.

# What a controller and a pilot notice

The cab's eye stands at **h 63.45** with flattening on, for both models. With it off it is 63.63 for A and 63.21 for G. Its place is s -389.6, t 280.2 in A's frame and s -548.7, t 121.1 in G's.

| Part from the cab | Distance | Bearing | Under the horizon | Pixels a metre at 60 and 15 degrees |
|---|---|---|---|---|
| **Block A, east end** | 375 to 379 m | 244 to 250 | 5.8 | 4.4, 19 |
| A, first, second, third oval | 525, 600, 677 m | 239, 234, 231 | 4.2, 3.7, 3.3 | 3.2, 14; 2.8, 12; 2.5, 11 |
| A, wall at s 0, 150, 297 | 469, 599, 734 m | 242, 234, 229 | 5.9, 4.6, 3.8 | 3.5; 2.8; 2.3 |
| **Block G, east end** | 447 to 469 m | 286 to 290 | 4.8 | 3.7, 16 |
| G, first, second, third oval | 587, 712, 837 m | 287, 289, 290 | 3.8, 3.2, 2.7 | 2.8, 12; 2.3, 10; 2.0, 8.7 |
| G, dark box; pier's end | 868; 897 m | 290 | 2.2; 2.9 | 1.9; 1.8 |

- **A shows its whole airfield wall** over Terminal 1's roof, turned 56 to 69 degrees from square, with all three ovals and the bridge boxes before it. Block A's east end faces the cab square on.
- **G is seen from its root.** Its airfield wall is turned 80 to 83 degrees away: bays and boxes shrink to a row of steps. Block G's step wall and its long glass storey carry the view, two ovals and the dark box stand over them.
- **The sun is on what the cab sees in the morning.** At 10:00 late in September A's wall is lit; at 14:00 it lies in shade.
- **From runways 28L and 28R** the other terminals hide A, and G's wall below h 8 to 13 on their western halves and wholly further east (L, sight lines); ovals and roof line stand over them. From the start of 1L the wall of A shows from h 9 up at s 200. **From the taxiways beside the piers** each long wall is the whole view, 150 to 300 m away at 11 to 5.5 pixels a metre.

## Ten things that must be right

1. **Three raised ovals in a row on each long flat pier,** 5.7 m over its roof: two shallow arcs with ends cut straight, never ellipses.
2. **Huge dark glass bays of four modules, then closed grey panel,** at the places given. Not an even rhythm.
3. The wall ends at h 4.7. Below it all is **open and dark**, on columns.
4. The white blocks stand 10 m over the piers and across their roots.
5. Each block has a **glass storey under a thin flat eave** all round, set back 1.4 m.
6. On A the two middle modules of a bay carry a **grey band** that cuts the glass in two. On G no bay does.
7. The dark box on the last oval of each pier is the highest thing out there.
8. The bridge boxes stand out 9 m from the walls, twice as high as they look from the plan, down to the ground.
9. The roofs are **grey-beige**, not white. The International Terminal's white roof stays the brightest.
10. No gap and no double wall where the blocks meet the terminal, and where Block A meets Terminal 1.

# The block

L, 0.1 m, for A in u and v; G by the mirror. Two rows differ.

| Part | Plan, u and v | Height |
|---|---|---|
| **Step wall** | u **126.1**, v -49.4 to 98.6 | coping 25.95, 1.0 m wide |
| Step roof | u 127.1 to the top storey | 24.55 |
| **Upper walls** | v **98.6** (east), v **-49.4** (west), u **164.7** (outer) | 19.3 to **25.20** |
| **Top storey, glass** | u 136.9 to 163.3, v -48.1 to 97.2 | from the roof at its foot to 28.10 |
| **Eave** | u **135.5 to 164.7, v -49.4 to 98.6** | underside 28.10, edge **28.65** |
| Main roof | inside the eave | see "Roofs and edges" |
| **Lower storey, east** | v **99.5**, u 138.6 to 164.7 | 4.60 to **19.80** |
| Corner beside it | u 126.1 to 138.6, v 98.6 | from the ground up |
| **Lower storey, west** | v **-55.5** on A, **-62.2** on G | 4.60 to **19.80** |
| Lower storey, outer | u 164.7, v 48.5 to 99.5 | the same |
| **Fan** | circle round u 50, v 0, radius **126.0**, from the west wall (angle -26.1 on A, -29.6 on G) to v 48.5 | rim **19.90**, roof 19.30 |

- **Skylights in the step roof** (L, A; the same on G, F): six, u 127.7 to 129.8, 8 m long, middles at v -30.2, -5.9, 18.5, 30.5, 54.9 and 79.4, tops 0.5 m over the roof. `block_glass` on a white curb, its panes pale, `#AEB7BB` (M, April 2018: 2.9 times as light as the roof round them).
- **Skylight in the fan** (M, L), both blocks: a strip along the rim, radius 122.2 to 124.3, from v 0 to 47, top 19.95. A white end 1.0 m wide at v 0. Glass bars every 1.3 m across it.

**Plant on the main roof** (L), closed boxes in `pier_panel`, tops falling 0.05 m to the west:

| Part | u, v | Top |
|---|---|---|
| Long box | 144.0 to 150.0, 35.7 to 52.0 | 31.95 |
| Small box | 144.8 to 150.6, 83.9 to 89.9 | 31.95 |
| Third box, **A only** | 151.0 to 157.0, 38.5 to 50.0 | 32.90 |
| Screen, walls 0.6 m thick, open inside | 143.0 to 151.8, -44.5 to -22.3, its outer side missing north of v -34; with a wing to u 155.8, v -44.5 to -34 | 31.50 |

**Link to Terminal 1, A only** (L): u 164.7 to **172.2**, v 41.0 to **97.64**, foot 4.60, rim **18.90**, roof 18.40; on its outer wall ledges at h 8.3 and 12.9, v 58 to 97, drawn as lines (L), 0.15 m high at 0.70 of the white. See "Where the models end".

**Joint to the interim walkway, G only** (L): the walkway the map draws ends 25 m short of the pier. Two closed pieces in `bridge_box` at tone 0.85, with one dark window on the cut corner and one on the airfield face (F, September 2025), foot 5.0:

- s -53 to -36.1, from the pier's wall to t 36.4, its west corner cut from -53, 24.4 to -45.6, 32.0; roof 18.25. Its windows, flush `dark_gap`: t 30.35 to 31.85, h 13.4 to 15.5 on the cut corner; s -40.2 to -36.6, h 14.1 to 16.0 on the airfield face.
- s -45.7 to -36.2, t 36.4 to 45.0; roof 13.60.
- It is temporary: one constant `WALKWAY_JOINT` drops both.

# The pier

L, 0.1 m.

| Part | A | G |
|---|---|---|
| **Airfield wall; other wall** | t **19.20**; **-19.37** | t **19.15**; **-19.38** |
| Airfield wall begins at | s -49.2, the block's lower wall and the link | s -49.2, Block G's outer wall |
| Other wall begins at | s 15.9 | s 14.4 |
| Root, plain panel | from there along s to t -33.0, then along t = -33.0 to the fan | the same |
| Outer end, a shallow curve | s 297.3 at the corners, **301.0** in the middle | 337.6, **340.6** |
| **Rim** | **18.80** | **19.05** |
| Roof (L) | 18.65 at the sides, 18.90 in the middle | 17.95 at the sides, 18.36 along t -7 |
| **Lower end piece, G only** | | s 337.6 to 345.9 at the corners and **348.9** in the middle, t ±19.3; roof 12.20, rim **12.90** |

## Ovals

| | Ends, s | Side arcs: middle s, radius | Half width in the middle, +t and -t | Half width at the ends |
|---|---|---|---|---|
| **A 1** | **34.45**, 89.20 | 61.8, 73.0 | 12.68, 12.77 | 7.75, 8.44 |
| A 2 | 121.70, 172.35 | 147.0, 62.2 | 12.64, 12.79 | 7.65, 8.50 |
| A 3 | 204.95, 259.45 | 232.3, 72.1 | 12.65, 12.79 | 7.60, 8.16 |
| G 1 | 0.60, 55.50 | 28.0, 61.3 | 13.35, 13.52 | 7.50, 7.95 |
| G 2 | 127.50, 182.25 | 154.9, 61.7 | 13.35, 13.49 | 7.10, 8.27 |
| G 3 | 254.15, 309.05 | 281.6, 61.4 | 13.36, 13.49 | 7.15, 8.10 |

- **The arcs hold to the ends:** the half widths in the last column are not built. The scan has 7.65 to 7.79 m on A at 26.5 m from the middle and fits the arcs within about 0.4 m.
- **Rim 24.60 on A, 24.10 on G.** The ends are straight across. At least 24 pieces an arc, shaded smooth.
- The dossier has A's first oval from s 28.1: that is the link before it.
- **Edge band:** the top 0.45 m of every oval wall, `pier_panel` without joints, flush.
- **End panels** (M): from each end 8.3 m along both long sides, `rib_metal`, h 18.8 to the band. On A the **inner** end panel of the -t side is a louvre with pale uprights every 1.0 m (M, first and second oval): `rib_metal` at tone 0.60.
- **Louvres at the foot** (M, G airfield side, both ends): flush cells 3.1 m long beside the end panels, h 18.2 to 20.5, `dark_gap`. The same on A's airfield side (S). None on the other sides: the photo of 2018 shows none there.
- One upright cell of `rib_metal`, s 138.3 to 139.4, on A's second oval, -t side (M).

## Houses on the piers

| Part | Plan, s and t | Top | Wall |
|---|---|---|---|
| **A, house** | 11.2 to 29.0, from the pier's own wall, t -19.37, to -6.5: one wall from h 4.70 up, no rim before it | 25.95 | `pier_panel` |
| A, link to the first oval | 11.2 to 34.5, -6.5 to 3.5 | 24.05 | `pier_panel` |
| **A, dark box** | 253.0 to 262.5, ±4.8 | **31.80** | `rib_metal` |
| **G, dark box** | 306.9 to 316.2, ±4.6 | **31.00** | `rib_metal` |
| G, box on the first oval | 25.6 to 34.2, -13.1 to -6.6: more would stick out of the oval | 24.90 | `pier_panel` |
| G, box on the third oval | 289.0 to 294.0, 7.8 to 12.0 | 24.90 | `pier_panel` |
| G, small house | 331.0 to 339.5, ±2.2 | 20.90 | `pier_panel` |

**Low plant** (L), closed boxes in `pier_panel`: A 120.2 to 130.0, 13.5 to 16.8, top 20.35; 250.2 to 265.8, 13.2 to 16.8, 20.15; 253.5 to 257.0, -17.0 to -11.2, 19.90. G 61.5 to 68.2, -13.2 to -9.5, 19.75; 88.8 to 93.5, -15.2 to -8.8, 19.90; 211.2 to 221.8, -14.5 to -11.2, 19.35. All else on the roofs is under 1 m or thin pipe and is left out.

**A's roof rail** at 20.35 along both rims is left out: from the cab it is under a pixel high and would crawl.

## Bridge boxes

Closed boxes from the ground up, `bridge_box`. L.

| | s | Out to | Top |
|---|---|---|---|
| **A, airfield side** | -19.45 to -3.45; 59.65 to 75.80; 138.95 to 155.05; 218.30 to 234.30 | t 28.50 | ledge 9.15, upper part 10.75 |
| | 281.60 to 297.70 | t 28.50 | ledge 9.50, upper part 10.75 |
| **A, other side** | 91.50 to 107.50; 138.95 to 155.15; 218.20 to 234.30 | t -28.50 | ledge 9.15, upper part 10.75 |
| | 281.60 to 297.70 | t -28.50 | ledge 9.50, upper part 10.75 |
| **A, annex** | 15.9 to 27.9 | t -28.3 | 9.30 outside, 10.30 at the wall, one slope |
| | 27.9 to 44.5; 44.5 to 64.6 | t -28.7 | 10.15; 6.10 |
| **G, airfield side** | 43.60 to 59.85; 107.15 to 123.30; 186.40 to 202.50; 233.95 to 250.10 | t 28.20 | 9.50 |
| | 313.20 to 330.0 outside and 333.0 at the wall | t 28.20 | 9.50 |
| | -31.70 to -19.40 | t **32.0** | 12.35 |
| **G, other side** | 91.30 to 107.45; 170.55 to 186.70; 234.00 to 250.10 | t -28.25 | 9.50 |
| | 313.20 to 330.0 outside and 333.0 at the wall | t -28.25 | 9.50 |

- **A's boxes are in two parts** (L, and M in April 2018): over the ledge the upper part stands 0.65 m back on its three free sides, with a pale band to its rim. Its real roof falls from 10.4 at the wall to 9.3 behind that rim; it is built flush.
- **A hood** against the pier's wall on every box of G but the first, 1.9 m deep, from the roof to 10.45 at the wall and 9.95 outside (L). By s, airfield side: 46.2 to 53.4, 113.7 to 120.7, 188.9 to 195.9, 240.3 to 247.5, 315.9 to 329.1; other side: 97.4 to 105.0, 173.1 to 180.2, 240.5 to 247.5, 315.9 to 329.1. A's boxes have none.
- **Two dark doors** on each outer face, flush `dark_gap` cells 1.8 m wide, h 5.4 to 8.0, 4.0 m and 9.5 m from the side nearer the root (F, September 2025): the bridges leave there.
- The dossier's depth of 30.9 m on the other sides was read over the tunnels.

# The walls of the pier

**One grid runs along both walls of both piers:** module lines at **s = 12.20 + 15.85 k** (L: roof brackets, bars and bay edges all lie on it, within 0.2 m). Module k reaches from line k to line k + 1.

**Levels,** L, the same on both: foot **4.70**; ledges at **6.20, 9.27, 12.31 and 15.36**; rim.

## Which module is what

| | Airfield side | Other side |
|---|---|---|
| **A, full bays** | k **-1 to 2**; **9 to 12** | k **1 to 4**; **9 to 12** |
| A, of these with the grey band | 0, 1; 10, 11 | 2, 3; 10, 11 |
| **A, high strip** | k **14 to 16** | k **14 to 16** |
| A, low windows | 5, 6, 7; 14, 15, 16 | 6, 7; 14, 15, 16 |
| A, high windows | 3 | none |
| **G, full bays** | k **-2 to 1**; **7 to 10**; **15 to 18** | k **6 to 9**; **15 to 18** |
| G, low windows | 5, 12, 13 | 2, 3, 4, 12 |
| G, high windows | 6, 11 | 4, 10, 12 |

- Basis: L for every bay, strip and window but these: the window at G 13 (F, film of September 2026), A 3 (Aerial 03, F). The two photos show the same modules wherever they look (M).
- **A's third bay is no bay.** On both sides of A the lidar has glass only from 12.4 up there, over low windows. The dossier has a full bay.
- Everything else is closed panel.

## The parts of a bay

Heights h; x is metres from the module's line. M, from both photos after their cameras were corrected, 0.1 m.

| Part | Place | How |
|---|---|---|
| **Glass** | h **6.35 to 16.90**; the bay's outer edges 0.75 m inside its first and last line | cell, 0.15 m behind the wall |
| **Heavy bars,** pale | 0.20 m high at 9.27, 12.31, 15.36 | picture |
| **Teal row** | 11.45 to 12.15, in the first and the last module of a bay alone; none on G's other wall (M, both photos) | picture |
| Thin bars | 0.06 m at 7.00, 10.80, 13.05; on A and on G's other wall also 8.50 and 14.65 (M) | picture |
| Middle upright | x 7.80 to 8.05 | picture |
| Thin uprights | 0.06 m at x 3.40, 4.55, 11.30, 12.45 | picture |
| **Pier between two modules** | 0.44 m wide; over 15.36 it is **1.36 m** wide, in the wall's paint | picture; the wide part a cell of the wall |
| **Grey band,** A only | **9.20 to 12.45** right across the module, in the wall's paint | cell of the wall |
| **High strip,** A 14 to 16 | 12.45 to 16.90, one heavy bar at 15.36, thin uprights every 3.96 m; 0.75 m inside its first and last line | cell, 0.15 m behind |
| The strip's foot | h 4.80 to 6.05 under the same modules: no returns at all in the lidar | `bay_glass`, flush |
| **Low window** | h 6.40 to 9.10, **9.1 m** wide in the module's middle; one upright, a thin one 1.18 m from each end, one thin bar at 6.95; on A and on G's other wall one more at 8.50 (M). **G airfield side 11 to 13 and A other side 6 and 7: a closed teal panel behind the glass,** h 0.55 over the sill up (M) | flush cell |
| **High window** | h 12.45 to 15.20, the same, the teal panel of G 11 too | flush cell |

**The outer ends are glass too** (L: a tenth of a panel's returns), which no photo shows. A: h 6.35 to 16.90, t -11.4 to 15.2, in seven equal fields with the same level bars, and `bay_glass` under it from 4.80 to 6.05. G: the lower end piece h 6.35 to 11.90, t ±15.2, in eight fields; the wall above it 13.2 to 16.9, t ±15.2, one row.

## Panels and joints

- **Pier panel,** both sides, ovals, houses, root (M): upright joints every **7.925 m** on the grid, 0.05 m wide, tone 0.80, and lighter ones halfway, 0.03 m, 0.92. Level joints at the four ledges, 0.05 m, 0.80, and lighter ones halfway between.
- On ovals and houses the grid starts in the middle of each long side; level joints at h 21.4 (strong), 19.9 and 22.9.
- The photo's joints are darker, 0.6 to 0.7 of the wall. The look guide allows 0.88 at 250 m and more; the trial at 0.72 read as a ruled net from the cab (D). 0.80 in the picture comes out near that at 500 m, where a pixel covers 0.36 m.
- **Block panel** (M): 3.03 m by 1.50 m, joints as on the International Terminal: 0.92, 0.03 m.
- All joints and bars are in the colour picture. Relief is left to these tones: **no normal map**.

# The walls of the block

M for the west ends and G's outer side, L for the rest. "Panes" are 3.03 m wide.

| Window | A | G, in mirrored u |
|---|---|---|
| **East, lower,** v 99.5 | u 139.4 to 163.4, h **8.20 to 16.70**, 8 panes | the same |
| East, upper, v 98.6 | u 141.9 to 163.1, h **19.95 to 22.80**, 7 panes | the same |
| East, tan panel, v 98.6 | u 129.5 to 135.7, h 19.95 to 22.80; `#BAB8B3`, 0.55 of the white wall's light (M, September 2025) | the same |
| East, dark slot, v 98.6 | u 127.5 to 128.1, h 5.0 to 24.6 | the same |
| **West, lower** | u 129.7 to 160.0, h 7.90 to 16.70, 10 panes | u 138.8 to 157.8, 6 panes: the train station hides the rest |
| West, upper, v -49.4 | u 141.9 to 163.1, h 19.95 to 22.80, 7 panes | the same |
| West, tan panel and slot | u 129.7 to 135.8, `#DAD3C3` (M, April 2018); 127.6 to 128.1 | the same |
| **Outer, upper,** u 164.7 | v -46.0 to 96.0, h 19.95 to 22.80, 47 panes | the same |
| **Outer, lower,** u 164.7 | none: the link stands there | v 57.5 to 96.5, h 8.20 to 16.70, 13 panes |
| Fan's wall | plain | angle -24.4 to -29.4, h 7.90 to 16.90, 4 panes |
| **Step wall,** u 126.1 | twelve **closed panels**, no glass, 9.1 m wide, 12.2 m apart, middles at v 91.2 down to -43.0, h **21.60 to 23.10**, sunk 0.10 m, `#AAA8A6`, 0.46 of the white wall's light (M, September 2025) | the same |
| **Top storey** | glass all round, but on A a closed panel, v 48.8 to 60.9, on the terminal's side (M, September 2025), in the step wall's panel paint; h to 28.10, uprights every 3.03 m, one bar at a third from the top | the same, all glass: that side of G is not in any photo |

- **Rows of a lower window,** from the top, as shares of its height (M): teal to 0.09; dark to 0.28; pale bar and teal to 0.35; teal to 0.71 with one bar at 0.53; thin dark to 0.79; dark to 0.94; teal to the foot. Pale bars between them: 0.16 m upright, 0.22 m level (M: as much light as 0.12 and 0.14 to 0.22 m of the white wall gives).
- Rows of an upper window: teal to 0.50, dark below. The photos differ from pane to pane; one rhythm is built (S).
- All windows are cells 0.10 m behind the wall. Reveals take the wall's paint.

# The open storey

- **Everything over it ends at h 4.70** (pier) or **4.60** (block, link). Undersides are `dark_gap` and rise 0.10 m inward.
- **Back wall** `dark_gap`, 4.7 m behind the walls (S), 5 m at the pier's ends.
- **Columns** (L, M): round, 1.2 m, twelve sides, `pier_panel`, on every module line of both walls, outer face 0.35 m behind the wall. Under the block every 12 m, 1.0 m square (F, west end). None inside a bridge box.
- **Floor** `dark_gap`, tone 1, from the back wall to 0.95 m behind the wall, which is the middle of the pier's columns, so that they reach the ground before it; its front running down as the skirt, cut in pieces of 20 m:

| | At the back wall | At its front edge |
|---|---|---|
| A, pier and block; Block G | h 0.80 | 0.65 |
| **Pier G** | **h 1.00** | **0.85** |

It has to clear the ground of both settings: the drawn ground reaches h 0.60 under A and 0.81 under Pier G with flattening off. On G the front edge therefore stands 0.7 to 1.0 m over the ground with flattening on, a dark plinth in dark shade. Seen from 150 m in the trial it reads as part of the shadow (D).

# Where the models end

Read in `international-terminal.glb` and in Terminal 1's `terminal-1.glb` for this brief, and in the lidar.

**The International Terminal stands 0.28 m higher in the app than its own numbers:** its zero is the drawn ground at its origin. Heights in this table are h, as the app shows them with flattening on. With it off that joint moves by +0.17 m at A and -0.24 m at G.

| Face | The terminal's model ends | Build |
|---|---|---|
| **G, up to h 19.28,** v -70.8 to 74 | u **-135.50** (mirrored 127.50) | No wall of this model at mirrored u under 127.55 below h 19.2: the lower storey starts at **127.55** from v -62.2 to 74.0 |
| **G, over that** | slab to u -134.0, top 19.98 | step wall at mirrored u 126.10 from h **19.2** up, over the terminal's roof |
| **A, up to h 19.98,** v -55.8 to 74 | u **125.00** | step wall at u 126.10 from the ground up, and **a strip over the gap:** u 125.02 to 126.10, v -55.5 to 73.95, top 20.30 at the wall and 20.22 at its edge, both ends closed down to the skirt |
| Both, v 74 to 98.6 | nothing | leave the slot of 1.1 m (A) and 1.5 m (G) open to the ground |
| Hall roof | u -131.5 and 123.6, from h 33.4 up | clear by 2.5 m |

**Terminal 1.** Its model brings its own half of the link and ends **inside** this one. Nothing is built twice, no gap stays:

| Corner of its link | Terminal 1's frame | u, v | Latitude, longitude |
|---|---|---|---|
| West end | 226.1, -46.3 | **164.34, 97.63** | 37.614396, -122.387643 |
| East end | 230.1, -42.4 | **169.93, 97.57** | 37.614347, -122.387625 |
| Where it meets the terminal | 219.1, -39.3; 221.3, -33.6 | 164.34, 107.53; 169.93, 110.00 | 37.614422, -122.387536; 37.614381, -122.387491 |

- In h: rim 18.00, roof 17.30, foot 4.70. So its roof runs 0.9 m under this model's rim.
- **This link ends at v 97.64,** 1.06 m short of the lidar's edge. Then Terminal 1's roof is hidden for 0.07 m at most. At 98.7 it would lie 1.1 m behind this wall, a level face in the dash zone.
- **The lower storey's east wall ends at u 164.30,** not 164.7, below h 18.1, so that it never stands inside Terminal 1's wall.
- Until TC3D-697 lands the app draws the old block there. Judge the joint in the app only with both models in the manifest.

# Roofs and edges

**The rule** is the look guide's, section 5: a face hidden behind a wall shows through it as dashes while its angle to the line of sight is above 0 and under d / (2 f b). Worked out for the cab, f 1663 at 60 degrees. "Straight in" is measured square to the wall.

| Edge | Distance | Sight falls, a metre straight in | A level roof must begin |
|---|---|---|---|
| Block A, east: coping, 25.20, eave, 19.80 | 375 to 377 m | 0.09 to 0.12 | 1.0 to 1.2 m in |
| Block G, east; its step wall | 458; 500 m | 0.09 to 0.12; 0.14 to 0.16 | 1.2 to 1.5; 1.1 m |
| Pier A, near end; far end | 486; 728 m | 0.17 | 0.9; 1.3 m |
| A's ovals, long sides; inner ends | 524 to 677 m | 0.145; 0.065 | 1.4; 3.0 m |
| A's bridge boxes | 455 to 725 m | 0.21 | 1.0 m |
| Pier G, airfield side | 657 to 885 m | 0.43 | 0.6 m |
| **G's ovals, inner ends** | 687; 812 m | **0.058; 0.049** | **3.5; 5.0 m** |
| **G's dark box** | 864 m | **0.038** | **6.9 m** |

Flattening off moves these by 2 percent or less. At 15 degrees the distances are a quarter.

**Tried in the app** (D): with level roofs 0.1 m behind the rims, dashes stood along the main roof's coping on both blocks, on G over its whole length, with a dotted line on the step wall and at the foot of the glass storey. With the roofs below, those along the coping and on the ovals were gone, flattening on and off. The step wall and the glass storey's foot still had theirs: rules 2 and 3 are the cure.

**A flight eye** at h 60 and 1 km looks down by 0.036 to 0.045 a metre. Edges that aircraft see fall by 0.07.

| # | Roof | Build |
|---|---|---|
| 1 | **Main roof** | From the edge at 28.65 the coping **climbs** to 29.00 in 1.7 m (L), on all four sides. From there the roof goes on climbing as a hip, 0.023 a metre, to a ridge of 29.30 along u 150. Nothing lies lower than what is before it |
| 2 | **Step roof** | Coping 1.0 m wide at 25.95, falling inward by 0.04. Behind it straight down, then the roof from 24.60 falling 0.02 a metre away from the step wall |
| 3 | **Foot of the glass storey** | Roofs end at the glass and never run on under it. The ledges of 1.4 m before it start flush with the wall's top, 25.20, and fall 0.02 a metre toward the glass |
| 4 | **Pier A** | Flush: 18.80 at the edge, climbing evenly to 18.95 along t 0 |
| 5 | **A's ovals** | Flush: 24.60 at the edge, climbing to 24.70 along the middle |
| 6 | **Pier G** | Rim 0.4 m wide at 19.05, falling 0.04; down to 18.95 at 0.6 m; then **0.07 a metre for 8 m,** to 18.38: with 18.45 the roof at the dark box's foot showed over the rim. From both sides on to 18.36 along t -7 |
| 7 | **G's ovals** | Rim as 6 at 24.10; then 0.07 a metre for 6.5 m from all sides, to 23.60; level inside |
| 8 | **Dark boxes, houses, plant** | Flush tops, each climbing 0.05 m to its middle. The dark boxes too: their real rims stand 0.5 m over the roof |
| 9 | **Fan, lower west roofs, G's end piece** | Rim 0.5 m wide; down 0.10; then 0.07 a metre until 19.30 (12.20 at the end piece) |
| 10 | **Link** | As 9: rim 18.90, to 18.45 |
| 11 | **Bridge boxes** | Flush tops, falling 0.03 a metre toward the pier |

- **Cut roof faces along their creases.** In the trial four-cornered faces that were not flat let the coping come up through the roof as a pale wedge.
- Undersides over the open storey climb inward, so no level face lies behind the walls' foot.
- **The heads of sunk cells fall inward by 0.02 m.**
- Two parts that touch without joining stand 2 mm apart, as in the terminal's model.

# Materials

Nine. All opaque, single-sided, metallic 0. L\* targets are the app's, late September, terrain flattening on. *Tried* is what the trial measured.

| Material | Used on | Base | Rough, reflection | L\* in sun; in shade |
|---|---|---|---|---|
| `white_panel` | blocks, link; closed panels by vertex colour: `#DAD3C3` on the west ends (0.89 of the white beside it, April 2018), `#BAB8B3` on the east ends, `#AAA8A6` in the step wall and A's top storey. **The International Terminal's paint:** its row of `white_panel`, reused | `#E6E6E1`, tile | 0.45, 1 | 56 to 60 at 10:00, step wall 70 to 74; 38 to 42 (tried 56, 72, 40; the terminal beside it 57 and 42) |
| `pier_panel` | the piers' root walls, ovals, houses, columns, eave, copings, plant | `#B7BABC`, tile | 0.55, 1 | **58 to 63**; 31 to 35, C\* under 6 (tried `#B4B9BD`: 59, 33, C\* 5 to 6) |
| `pier_lit` | **the same paint, for the walls the apron's masts light at night:** both long walls of each pier and its outer end | as above | as above | as above |
| `roof_pale` | roofs of piers, ovals, boxes, link, main roof | `#B9B4A8` | 0.90, 1 | **60 to 66,** C\* under 5 (tried 62 to 64) |
| | **step roof, fan, west lower roofs**, by vertex colour | also `#7F7B73` | | 38 to 46 (tried `#8F8B82`: 48) |
| `rib_metal` | end panels of the ovals, dark boxes; A's louvre ends at tone 0.60 | `#989CA0` | 0.60, 1 | 44 to 50; 23 to 29 (tried `#8A8F94`: 41, 21, too dark) |
| `bridge_box` | bridge boxes, annex; the walkway joint at tone 0.85 | `#ACACA9` | 0.60, 1 | 53 to 58; 28 to 32 (tried 55, 30) |
| `bay_glass` | bays, strips, windows, pier ends, top storey | picture | 0.15, **`specularFactor` 0.3, colour 7.667** | 15 to 24 seen from the front (tried 15 to 22), up to 31 seen along the wall; C\* under 9; **teal rows 36 to 48** |
| `block_glass` | windows of the blocks, skylights | picture | the same | dark panes 15 to 24; **teal 33 to 46, 51 at 17:00,** C\* 11 to 16 |
| `dark_gap` | open storey, floors, louvres, doors | `#3A3C3E` | 0.90, 0.3 | under 20 |

**Where the colours come from.** Ratios in linear light within one photo:

| Reading | September 2025, overcast | April 2018, sun | Taken |
|---|---|---|---|
| Pier wall | `#999EA2`, L\* 65 | `#99A0A6` and `#B4B5B8`, 65 and 74 | one grey, as light as Terminal 1's pale walls |
| Oval wall | `#9EA4A6`, 67 | `#9DA5A8`, 67 | the same paint |
| End panel | `#737C7E`, 52: 0.54 of the wall | far end `#898A8A`, 57; near end `#3B454E`, 29 | 0.54; the louvre 0.60 of that |
| Roof, pier; oval | `#A9A297`, 67; `#AFA399`, 68 | `#B9B3A6`, 73; `#ACA69A`, 68 | one grey-beige |
| **Step roof and fan** | | `#7B786F`, 50, beside the main roof's 71: 0.43 | 0.43 |
| Bay glass | `#091413` to `#22302F`, 5 to 19 | `#182229`, 13 | the look guide's tinted glass |
| **Teal row** of the bays | `#466868`, 42, C\* 13 | `#527779`, 48, C\* 13 | see below |
| White block; its teal panes | | `#F0EBDF`, 93; `#74928C`, 58, C\* 12 | see below |

- **The teal parts are closed panels behind glass,** lighter than tinted glass may be. Both photos have them, so they are an accent with a source. Base `#4F827F` in the bays, `#5C918B` in the blocks. The trial had `#3F6A68` and `#4F7F7A` and came out at 31 to 33 on the east side at 10:00 and 35 to 44 on the west in the evening, 6 to 10 under the photos.
- **Bars are pale and thin, the glass dark:** they are drawn on the glass picture, `#A8AEB2` in the bays and `#C9CCC9` in the blocks, and keep **a tenth** of the reflection through the picture's alpha channel (`specularTexture`). So do the pale piers.
- Panes of the bays are `#1E3034`, varying by 3 L\* from pane to pane; no blinds.
- The glass of G's airfield wall is seen along the wall from the cab. With this weak reflection it kept L\* 26 to 31, C\* 6, in the trial and did not mirror the sky.
- No tone over 1: every base is the lightest colour its material carries.
- White and pale walls take the look guide's contact darkening from the drawn ground at the origin.

**Images, four:** (1) pier panel tile, 7.925 by 6.10 m, 512 px; (2) block panel tile, 12.12 by 12.0 m, 1024 px, both wrap both ways; (3) glass sheet, 2048 by 1024 px with alpha, 64 pixels a metre; (4) its glow, 1024 by 512 px a page, four pages one over the other. Both files carry the same four.

- **A module's two halves are alike,** so the sheet holds one half, 7.925 m wide, for A and one for G. Beside them stand the strip, the windows, four kinds of block pane and the top storey.
- Dim and dark panes come from pages of the light picture, as Terminal 1's page describes (`PAGES`, `place_light`).

# Night

**The only picture is old:** an [aerial of November 2005](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_at_night.jpg). Roofs and ovals are black, the bays glow faintly, the apron on both sides is floodlit and the pier ends are the brightest walls. White lamps stand along G's roof edges; **they are left out.** What the piers look like today is unknown. The obstacle file has A's house (06-035352) with its lighting unknown: **no red lamp.**

What stands beside them, measured for this brief at 22:00, darkening off and on:

| | Off | On |
|---|---|---|
| International Terminal, hall glass; terrace panes | 73; 62 | 72; |
| Its plain white wall | **34** | **15** |
| Terminal 1, lower glass; upper glass (its own page) | 57; 60 | 57; 60 |
| Terminal 1's floodlit airfield walls | 36 | 24 |

**The owner's ruling of 28 December 2026: the bays, high strips and pier ends are as bright as the main hall,** 0.75. He chose it from a picture of the options in the app. All else stays as option A had it.

| Bays at | L\* of a pane at 15 degrees and from the apron, off | Beside Terminal 1's glass, 57 to 60, and the hall's, 68 to 76 |
|---|---|---|
| **0.75, built** | **72 to 75** | as the hall |
| 0.55, option A of this brief | 63 to 65 | 3 over Terminal 1 |
| 0.45, tried | 57 to 59 | 3 under Terminal 1 |
| 0.35 | 51 to 53 | 9 under it |

This brief first expected 54, 61 and 45 for 0.55, 0.75 and 0.35, from a trial seen from the cab at 60 degrees, where bars and panes mix: there 0.55 gives 55 and 0.75 gives 64.

**What is built:**

| Part | Level and colour | On screen, L\*, off; on |
|---|---|---|
| **Bays, high strips, pier ends** | **0.75** of (1.0, 0.84, 0.64) at a storey's head, whole bays; one module in seven at 0.48, which keeps the ratio of 0.35 to 0.55 | 72 to 75, C\* under 14 |
| Teal rows, teal windows, bars, the strip's foot | 0 | |
| Small windows | 0.30; every third dark | 44 to 50 at 15 degrees |
| **Blocks: top storey** | 0.30 neutral, whole length; the last 12 m at each west end dark, and A's closed panel | 44 to 50 at 15 degrees |
| Blocks: upper and lower windows | 0.40 cool, 80 percent, in runs of three to eight panes; teal rows a third of that | 50 to 55 at 15 degrees |
| **Pier walls, both sides, with A's grey bands, and the outer ends** | 0.045 of (1.0, 0.95, 0.86): the apron's masts | 33 to 37; 22 to 26, C\* under 4 (tried 33 and 23) |
| **Blocks' white walls** | **0** | 32 to 36; 14 to 18, as the terminal's |
| Bridge boxes, walkway joint | 0.030 of the same | 26 to 32; 14 to 20 (unlit in the trial: 20 and 7) |
| Ovals, houses, dark boxes, roofs, link, skylights, open storey, doors | 0 | |

- The trial had the same 0.045 on the blocks: they came out at 41 and 28 beside the terminal's 34 and 15. So they stay unlit.
- The pier's paint is lit on some walls and dark on others: that is what `pier_lit` is for.
- Within a pane 1.0 at the head to 0.65 at the sill, in each storey anew.
- A pale wall seen from the cab stays under C\* 7. By day nothing glows.
- **The owner sees the night with the finished piers.**

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All masses, rims, copings, hips, eaves; glass set back in its cells; grey bands and wide piers as wall cells; ovals; houses; bridge boxes with hoods; columns, floors, back walls; skylight curbs; plant over 1 m |
| **Image** | All bars and uprights, teal rows, joints, glow |
| **Left out** | Moving bridges, A's roof rail, brackets, lamps, pipes, ladders, signs, stairs beside G's end, canopies and sheds under the pier, the masts |

# Budget and stages

**Aim for 14,000 triangles a file; the limit is 30,000. Each GLB: aim 1.2 MB, limit 3.** Nine materials, four images. The trial had 1,600 and 1,750 triangles without cells or columns' detail.

Each run is at most about 100 modeller calls. A run that reaches 85 with a part still open reports and stops there.

| Run | Build | Judged on |
|---|---|---|
| **1. Shape of both** | Tables, mirror, all masses with roofs and edges, ovals, houses, boxes, seams, open storey, link, walkway joint; plain paints; manifest entries; seen once in the app | Stills 1, 2, 5, 6, 8, 9, 12, 13; gates 1 to 11; their breaks |
| **2. Walls** | Cells of bays, bands, strips, windows, ends, blocks; the four pictures; paints | Stills 1 to 10; gates 12 to 16 |
| **3. Night and app** | Glow; installed; every still; "In the app"; lessons in `docs/modelling/ksfo.md` | All stills and gates |

# Stills

Cameras for `views.photo`, in each model's own Blender axes: eye X, Y and h; yaw anticlockwise from +X; roll as that function takes it. For both photos the cameras were **solved again** for this brief on the wall grid and the ovals: the dossier's stood up to 0.6 m off at the far end.

| Still | Camera | Compare with | Miss, near end; far end |
|---|---|---|---|
| **1. From the cab,** 10:00, 14:00, low sun, dusk, night | The tower's own camera: heading 240, pitch -5 and 288, -4 at 60 degrees; 244, -4.5; 232, -4; 288, -3.6 at 15 | "What a controller and a pilot notice". **The main view** | |
| **2. G, airfield side** | Eye 147.92, -603.13, 149.34; yaw 93.587, pitch -9.694, roll 1.795; focal 7384.6; 2763 by 1842 | [Photo of 9 September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_station,_September_2025.JPG), s -12 to 218 | walls at s 20: 0.15 m; at s 210: 0.2 m; ovals 0.4 m |
| **3. A, other side, and Block A's west end** | Eye 714.8, -978.1, 438.71; yaw 135.192, pitch -16.870, roll 0.082; focal 6783.7; 3840 by 2603 | [Aerial of April 2018](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_dllu.jpg) | walls at s 36: 0.1 m; at s 179: 0.2 m; ovals 0.5 m; **block's corner 0.8 m** |
| **4. G, other side, and Block G's west end** | Eye 709.6, 983.2, 438.71; yaw 225.192; the rest as 3 | the same photo | walls at s 20: 0.05 m; at s 194: 0.1 m; ovals 1.0 m; **block's corner 1.3 m** |
| 5. A from the east | [Aerial 03](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg), camera of the dossier's "Silhouette check" | bays of A's airfield side, masses; 1.6 pixels a metre | rows of windows stand 2 m too high there: judge which module, never a height |
| 6. Both from the north | [Aerial 01](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_01.jpg), the same | masses, ovals, roofs; 2.2 to 2.4 pixels a metre | by eye |
| 7. Block A, east end | The [departing flight](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG) with the terminal brief's view 2 | order of bands and windows | **2.4 m at Block A, 5 m at Block G:** order only |
| 8. Apron | A: eye 150, 150, 10, aimed at 120, 20, 10, 10:00. G: s 110, t 150, h 8, aimed at 110, 20, 10, 17:00; 60 degrees | bays, open storey, boxes | |
| 9. Roots | u, v: eye 230, 130, 45, aimed at 150, 60, 15; eye -260, 130, 45, aimed at -150, 50, 15; both real u; 60 degrees; 10:00 | fan, link, joint to the walkway | |
| 10. West ends | Real u, v: eye 40, -190, 30, aimed at 145, -55, 12; and mirrored about u -4; 17:00 | windows, open storey | |
| 11. Slot | Real u, v: eye 131, 150, 40, aimed at 126, 60, 20, 10:00 | seam with the terminal, step windows | |
| 12. Over the field | G: s 150, t 1000, h 60 and h 5, aimed at 150, 20, 12; 40 degrees; each again 0.5 m aside | crawl, dashes | |
| 13. Plan; outline | Straight down over s 40, 520 m wide; 3 km on bearing 60, silhouette | [NAIP](https://planetarycomputer.microsoft.com/dataset/naip) 2024; high roofs lie up to 11 m east there | |

- The free cameras of 8 to 13 but the silhouette were tried in the app: none stands in a building.
- **The frame [runway film, 0:16](https://www.youtube.com/watch?v=VHfOZty2bTc)** shows all of G's airfield side sharper than any photo, with no solved camera: set it beside still 2 and count modules, windows and boxes.
- Lay each still over its photo at half strength, then set them side by side. **Compare every wall with the photos, also those for which this brief has no number.**
- **For the owner, from the app:** 1 at 10:00, dusk and night, both directions, both widths; 2 and 3 beside their photos; 8; 9.

# Gates: the build fails without them

On each GLB read back from disk, beside `measure.standard`, `flicker` and `hidden_levels`. "Near" is within 0.05 m for L and 0.10 m for M. All heights are h.

1. Triangles, size, images and materials within the limits. No material `obstruction_light`.
2. Double-sided, not opaque, open edges, **inward shapes on either pier**, missing tangents where there is relief, tones over 1, faces within 0.02 m in one plane, pieces that touch nothing: 0 of each.
3. **Check points:** the three of "Two models" for each pier, through the manifest's own numbers, within 0.3 m.
4. Extent. A: s -112.0 to 301.0, t -82.2 to 59.5, top 32.90. G: s -112.0 to 348.9, t -85.2 to 55.5, top 31.95. Lowest -5.0 or deeper on both.
5. **Rims,** rays down 0.2 m inside: pier 18.80 and 19.05 at s 100, both sides; ovals 24.60 and 24.10 at the middle of all twelve sides; coping 25.95; eave 28.65; fan 19.90 at v 0; link 18.90.
6. **Roofs,** rays down: A s 105, t 0: 18.95; A s 147, t 0: 24.70; G s 100, t -7: 18.36; G s 155, t 0: 23.60; both u 150, v 0: 29.30; u 131, v 0: 24.5.
7. **Ovals:** 20 places on each arc within 0.03 m of its radius; both ends straight.
8. **Dashes,** by the rule above, for the cab's eye with flattening on and off, and for s 150, t 1000 at h 60 and 5: none within 7 m behind an outer wall, but Terminal 1's link where it enters. Named exceptions stand in the measures with their still.
9. **Seams.** Read together with `international-terminal.glb` and `terminal-1.glb` in one frame: no face within 0.02 m of theirs in one plane; no wall of G at mirrored u under 127.55 below h 19.2 between v -62 and 74; a ray down at u 125.5, v 0 meets the strip at 20.26; a ray along -v from v 103 at u 167, h 18.5 meets this link at v 97.64.
10. **Open storey:** level rays at h 3 toward each long wall midway between two columns meet `dark_gap` 4.7 m behind it. Rays down at 2 m behind each wall meet the floor over h 0.65 on A and 0.85 on G, every 20 m.
11. **Bridge boxes:** 5 and 4 on A, 6 and 4 on G, and the annex's three pieces; tops as in the table.
12. **Modules.** Level rays that start 1 m outside the wall, 1 m beside every module's middle, at h 8, 11 and 14, on all four walls: `bay_glass` or wall exactly as the table of modules says. At h 11: wall at A 0, 1, 10, 11 and glass at A -1, 2, 9, 12 on the airfield side.
13. Outer ends: glass at t 0 and h 8, 11 and 14 on A; at h 8 and 11, and at h 15 above, on G.
14. **Block:** level rays meet glass and panel at every window's middle and 1 m outside each edge. Counts: 12 sunk panels in the step wall, 6 step skylights. Top storey on the terminal's side at h 27: `white_panel` on A at v 50, 55 and 60; `bay_glass` at v 47 and 63, and on G at all five.
15. Both glasses carry `specularFactor` 0.3, colour 7.667 and a `specularTexture`; its alpha is 0.1 on bars, within 0.02.
16. Finished colours of all rows of "Materials" read back from the file.
17. **Glow** only on `bay_glass`, `block_glass`, `pier_lit` and `bridge_box`; bars, teal rows of the bays, teal windows and the strip's foot (h 5.4, both sides and the outer end) 0; walls at most 0.047 in any channel.
18. `manifest.json` after all KSFO scripts install, in any order: every earlier entry kept, the two added, version 1.1.0 or higher, `removes` and `cameraPosition` unchanged. `check_scenery.py --strict scenery/KSFO` passes. The GLBs that were there before, and `card.webp`, are byte for byte the same.

**Proved by breaking, each must fail the gate named:**

| Break | Fails |
|---|---|
| **G built with +Y toward +t** | 3 |
| Faces not turned for G | 2 |
| Level roof 0.5 m behind the rim of G's ovals | 8 |
| Main roof level at 28.80 behind its coping | 8 and 6 |
| Ovals as ellipses of the same length and width | 7 |
| The grey band on G's bays | 12 |
| A's modules 14 to 16 as a full bay | 12 |
| Lower storey of G carried to mirrored u 126.1 | 9 |
| The strip over A's gap left out | 9 |
| G's floor at A's height | 10 |
| A's glass storey without its closed panel | 14 |
| Dark glass where G's windows are teal | 16 |
| Bars with full reflection | 15 |
| The masts' light on the blocks' white walls too | 17 |
| The bays' teal rows lit as their glass | 17 |
| No page given to the picture of the light | 17 |

If a gate disagrees with the tables above, the tables win: report it and correct the gate.

# In the app

Gates, after runs 1 and 3:

1. **Ground at both origins** within 0.10 m of the bold figures, flattening on and off. A larger miss is reported before any height is changed.
2. **Order:** still 1 at 10:00, 14:00, with the sun under 10 degrees, at dusk, at night with darkening off, then on; flattening off at headings 240 and 288; stills 8 to 12; straight down with the models off and on.
3. **No line, dash or crawl** along copings, eave, step wall, foot of the glass storey, ovals and rims, from the cab at 60 and 15 degrees and in still 12, two stills 0.5 m apart, flattening on and off. **The step wall and the glass storey's foot first.**
4. Neither map block shows. The interim walkway meets its joint; station and garages stand as before.
5. **Seams** from still 9 and 11, flattening on and off: no gap, no flicker while the camera moves. The two whites match within 3 L\* where they face the same way.
6. Every paint within its range; roofs also on a June noon and in low sun, never over L\* 80. A paint outside is changed once and measured again.
7. **Ground line all round** with both settings: no gap, nothing floating, no satellite roof in the open storey.
8. **Night,** darkening off first: bays within 5 L\* of the hall's glass in the apron still 8 of A (owner's ruling), C\* under 14; blocks' white walls within 3 of the terminal's; every wall seen from the cab under C\* 7.
9. The tower's own view from the cab passes again, since the airport is published as one.

**Calibrations,** measured once and written into `docs/modelling/ksfo.md`, no gate afterward: L\* and C\* of every paint in one load; half the lidar's returns within 0.10 m of rims, walls and roofs outside the falls (scans and frames: `X:/dev/towercab-3d.wt/_kept/ksfo-700/dossier/`, `lidar/al.npy`, `lidar/gl.npy`, `py/lib.py`); the largest miss of stills 2 to 4 at both ends.

# Chosen here

| Item | Build |
|---|---|
| Two GLBs from one script | Ground and distance ask for it |
| Pier ends' glass: its rows, fields and edges | The lidar says glass and where; nothing shows how |
| The strip's dark foot on A, h 4.80 to 6.05 | Flush glass |
| Louvre cells on A's airfield side | As on G |
| A's end panels on the airfield side: ribbed, not louvred | As on G |
| Low window at G 13 and high window at A 3 | Seen small, in a film and an aerial |
| One rhythm of teal and dark in all block windows | The photos vary |
| G's west window ends where the station hides it | u 138.8 |
| **G's oval roofs without their tilt** | Real roofs tilt by 0.4 m inside the rim. The fall against dashes covers that; no view shows it |
| Roofs over or under the lidar for the falls | Pier G up to 0.5 m over, ovals of G 0.3 m under, others 0.1 |
| Flush tops of dark boxes and bridge boxes | Rims of 0.3 to 0.5 m left out |
| Link 1.06 m shorter than real | Terminal 1's part fills it |
| Joint to the interim walkway | Built, with a constant to drop it |
| Undercroft 4.7 m deep, columns under the blocks every 12 m, floors' heights | |
| Two doors on every bridge box | From one box in one photo |
| A's roof rail, brackets and low pipes | Left out |
| Joints at 0.80 | Between photo and look guide |
| All base colours | Ratios of two photos, set against the trial in the app |
| Night, all but the brightness of the bays, which the owner ruled | As in "Night" |

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| **How bright are the piers' glass bays at night?** No picture newer than 2005 exists | **Answered on 28 December 2026: as bright as the main hall,** 0.75. Recommended was a little under Terminal 1 | |
| **The piece that joins the interim walkway to Pier G.** The walkway goes when Terminal 3 is finished | **Build it:** the map draws the walkway, which would end in mid-air | Leave it out: a gap of 25 m, seen from the air and from Terminal 3's side |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Night on both piers today, lamps on G's roof edges | As in "Night", the bays by the owner's ruling; no lamps |
| Pier ends close up | Glass in the walls' own rows |
| A's airfield side close up: only Aerial 03 shows it, 1.6 pixels a metre | The lidar's pattern in the other side's parts |
| How far Terminal 3's new frame hides Block G today | Nothing is built there, by the owner's ruling for that corner |
| Outer wall of A's link: glass or panel | Panel, with two lines |
| Terminal side of G's glass storey: any closed panel | None, glass all the way |
| Whether the interim walkway still stood in December 2026 | Standing, as on 19 September 2026 |

Nothing here stops the build.
