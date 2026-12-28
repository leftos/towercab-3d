# Brief: KSJC rental-car garage

Issue TC3D-687 (Model KSJC: rental-car garage). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Rental-car garage" chapter of the KSJC dossier](../dossiers/ksjc.md#rental-car-garage). Read [the modelling guide](../README.md) and [the KSJC lessons](../ksjc.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, M, F, I are the dossier's. **N** is read in the NAIP photo of 29 May 2024. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was measured again in the 2020 lidar for this brief. **M** comes from the Commons photo of 7 October 2025 and from frames of two films, solved for this brief on lidar corners; good to 0.5 m unless a row says otherwise.
- No number comes from Esri, Google or Bing. Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No lettering, logo, sign, vehicle or company name, and nothing that recalls the artwork.

| | |
|---|---|
| Script | `scripts/scenery/ksjc/rental_garage.py`, started from `terminal_b.py` beside it (its frame, its stills) |
| Helpers in `scripts/scenery/common/` | `mesh.py` (`Solid`, `strip`, `extrude`, `box`, `pillar`, `tube`), `textures.py`, `glb.py` (`export`), `measure.py` (`standard`, `Probe`, `hidden_levels`), `views.py` (`photo`, `still`), `manifest.py` (`install`) |
| Output in `scenery/KSJC/` | `rental-garage.glb`. The card picture stays |
| Frame | The dossier's U and V, called u and v here: the frame of Terminal B |
| Origin | u 200, v 82, at the kerb: 37.3650933, -121.9234533 |
| Blender +X is **u**, bearing, and the manifest's `rotation` | 138.85, toward the south end |
| Blender +Y is **v**, bearing | 48.85, toward the river |
| Model zero | **14.30 m** elevation |
| Skirt | Down to elevation 8.3, 5 m under the lowest drawn ground, on every wall, column and foot |

# One rule for every point

**All heights below, called e, are elevations.** One function places every point and every camera:

`place(u, v, e) = (u - 200, v - 82, e - 14.30)`

- **No climb is added.** The rim is level within 0.1 m from end to end (L).
- **Why the origin is at the kerb:** there the drawn ground lies 0.37 m over the model's true place with terrain flattening on and 0.18 m under it with it off. Terminal B stands 0.37 over and 0.13 under, so the garage shows as much over that roof as in reality.
- **Contact darkening starts at the drawn ground G, not at zero.** In this brief's e: road side 14.01 at u 100, rising 0.0029 a metre. River side 13.97 at u 91, 13.82 at 145, 13.55 at 199, 14.22 at 300, 13.75 at 402. South end 14.8 at u 384, v 86 to 110, and 13.35 at u 402, v 155. Cut the wall rows at G + 0, 0.15, 0.30 and 1.40.

# Rulings

| Point | Ruling |
|---|---|
| The artwork on the river side | **Not modelled** (owner): an even grid of dots, one every 0.135 m each way |
| Violet light in the gaps | **Built** (decided), all seven gaps |
| Both round ramps | **Built:** they are in no map outline |
| "RENTAL CAR CENTER" and the smaller sign on the two canopies | **Not built:** letters over 1 m high face the road, and Terminal B hides them from the field |
| Panel antennas on the rim | **Built** as plain white boxes: three groups stand in the film of March 2026, and the rim is the skyline |
| Solar array | Built as it stands. Its replacement and a second field are only planned |
| Thin whips, arms with small lamps, roof vents under 1.2 m, cables, hedges, benches | Left out |

# What a controller and a pilot notice

The cab's eye is at u 175.0, v -861.3, e 40.0. The front stands 950 to 970 m off, bearing 43 to 61: one metre is 1.7 pixels at 60 degrees and 7.7 at 15. Terminal B hides everything below e 33 north of u 262. South of it the interim gates hide what lies below e 20.5.

It reads as a long level grey line on the skyline with two pale boxes on it. Under it hang pale curved shields with dark upright gaps between them. At the right the shields end and seven open concrete decks begin, with a round ramp behind.

## Twelve things that must be right

1. **The rim is one level line, 300 m long,** with a thin white edge.
2. **A plain grey mesh band 4 m high** runs over all eight screens, darker than they are. At night it is lit like the screens, never a dark bar.
3. **Each screen bulges toward the road,** most at e 25 to 30, and leans back above and below.
4. **The white rails make one long wave** over the screens: low, high, low, high.
5. **The mesh fills the gaps only.** Behind the screens the decks are bare. They show at both edges of every screen, behind white zigzag braces.
6. **Screen 6 has no rail,** and the rail of screen 8 lies high, at e 28 to 31.
7. The south end has **bands and openings of equal height,** 1.9 and 1.8 m.
8. **The river side drops 4 m over the notch:** from u 163 to 197.5 the dotted mesh stands free and ends at e 37.3, with sky above.
9. **A sloping ledge 1.2 m deep** runs along the foot of the dotted mesh, over a dark brown wall.
10. Two upright slits part the dotted mesh, at u 197.8 and 291.0.
11. The two drums rise like a screw. Their bands climb with the ramp and are never level rings.
12. The dots are the same everywhere. From afar the dotted field is a little lighter than the plain band above it.

# Parts and sizes

**The storey rule.** Parapet tops lie at **P(k) = 37.60 - 3.71 k**, k from 0 to 5: 37.60, 33.89, 30.18, 26.47, 22.76, 19.05 (L). Over each stands an opening **1.80 m** high, then the next band, **1.91 m** high (L and M, 0.15 m). The top band runs from 39.40 to the rim; the lowest ends at 17.20.

## Outline and roof

Outline (L), one closed line:

- **Road side:** v 85.9 from u 86.5 to 384.0.
- **North nose,** round, smooth through: (86.5, 85.8), (83.7, 85.7), (80.4, 86.4), (77.4, 87.9), (75.1, 90.5), (73.7, 93.6), (73.2, 96.9), (73.2, 103.0), (73.6, 105.9), (74.3, 108.7), (75.5, 111.4), (77.0, 113.9), (78.9, 116.2), (81.2, 118.2), (83.9, 119.9), (86.8, 121.3), (91, 123.3).
- **River side,** straight to u 199, then a smooth curve:

| u | 91 | 127 | 163 | 199 | 220 | 240 | 260 | 280 | 300 | 320 | 340 | 360 | 380 | 402.3 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| v | 123.3 | 138.2 | 153.0 | 167.8 | 175.1 | 180.7 | 184.2 | 186.7 | 187.5 | 186.7 | 184.3 | 180.8 | 177.1 | 172.9 |

- **South end:** (384.0, 85.9), (384.0, 141.0), (402.3, 141.0), (402.3, 172.9).
- **Notch,** cut from the roof and all floors: (163.0, 153.0), (174.5, 121.0), (174.8, 109.0), (198.3, 109.0), (198.3, 167.5).

| Part | e | Basis |
|---|---|---|
| Rim, outer edge | **41.00** | L, cut to 0.05 m on the mesh; the October photo and both films agree |
| Rim top | Climbs to a crest of **41.30** at 0.5 m behind the wall, then **falls inward by 9.5 degrees** to 41.22 at 1.0 m, then a leaning inner face down to the deck 1.4 m behind the wall | L; fall from the lessons |
| White edge | The top 0.15 m of the wall, all round, `roof_white`, tinted | F; S height |
| Deck | 40.45 along the edges, falling to 40.25 in the middle | L |

- **Two joint covers** on the deck, u 187.0 (v 87.5 to 107.5) and 291.0 (v 87.5 to 185), 0.9 m wide at the foot and 0.24 at the top, tops at e 40.74 and 40.79 (L), `roof_white` at 0.85 in vertex colour (N).
- **Solar array** (L, N): rows along v, 1.50 m apart. Each row is a closed bar 0.90 m wide, 41.00 high at its -u edge and 40.85 at its +u edge (L), standing on the deck. The first row of each field starts at u 207.08, 216.28, 238.73, 258.32, 292.83, 312.42, 333.43 and 375.58 (L). The lane u 289.5 to 292.5 stays free.

| u | 207 to 217 | 217 to 238 | 238 to 258 | 258 to 289 | 293 to 312 | 312 to 333 | 333 to 375 | 375 to 391.5 |
|---|---|---|---|---|---|---|---|---|
| v | 95 to 155 | 95 to 168 | 110 to 175 | 121.5 to 179 | 121.5 to 179 | 105 to 179 | 95 to 174 | 150 to 167 |

**On the roof** (L), closed boxes from the deck up, tops falling 0.05 m to one side:

| Part | u | v | Top e |
|---|---|---|---|
| **Plant box, north** | 277.7 to 290.5 | 96.3 to 100.9 | 45.80; its last 0.9 m toward the river 46.30 |
| **Plant box, south** | 291.9 to 304.7 | 96.3 to 100.9 | the same |
| Stair head, four corners | (159.0, 138.6), (160.8, 134.0), (164.4, 135.4), (162.7, 140.2) | | 44.45 |
| Units | 253.0 to 254.5; 271.7 to 273.0; 143.8 to 145.0 | 93.7 to 98.1; 107.7 to 110.4; 130.8 to 132.0 | 42.90; 42.55; 42.10 |
| Units beside the plant boxes | 282.4 to 286.3; 296.5 to 300.2; 305.9 to 307.9 | 101.7 to 102.8; the same; 101.7 to 103.7 | 42.70; 42.70; 42.45 |

**Panel antennas** (M, 1 m; they are newer than the lidar), upright white boxes 0.35 by 0.20 m, 1.9 m high, each on a post 0.10 m thick from the rim:

| Group | Places u, v | Top e |
|---|---|---|
| North nose | (78.3, 88.0), (79.6, 87.3) | 43.3 |
| Middle | (278.6, 88.2), (280.3, 88.2), (282.3, 88.2) | 43.9 |
| South | (308.9, 88.2), (311.9, 88.2), (314.3, 88.2) | 44.4 |

## Road side

Three layers, from the back:

1. **Deck wall,** v 86.30, u 92 to 384, e 18.65 to 37.30: the storey rule, bands `concrete`, openings `deck_open` as flush cells. The concrete between e 18.65 and 37.30 is at 0.60 in vertex colour: it lies 2 m behind the screens.
2. **Mesh,** v 85.90. The **band** over the whole length, e 37.30 to 40.85, `road_white` in the band's tone, with an upright joint every 3.66 m, one of them at u 331.7 (M). In the band a dark slot, u 187.35 to 188.50, from the screen's head to e 39.65, a flush cell of `dark_gap` (M, October 2025). The **gap panels** below it, e 18.65 to 37.30, `gap_mesh`, part of the block and not a sheet of their own: their sides carry the deck wall's bands.
3. **Screens.**

| Gap panel | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| u (L) | 141.0 to 145.9 | 179.0 to 183.4 | 210.6 to 215.3 | 246.9 to 251.7 | 283.6 to 288.6 | 321.5 to 326.2 | 358.0 to 363.0 |

So a strip about 1.2 m wide beside the next screen has no mesh: the deck wall shows through.

**The gap image** shows the decks through the mesh: a tile one storey high, 3.71 m, paler where a band lies behind (1.91 m) and darker at the opening (1.80 m), edges soft over 0.15 m, in step with the storey rule. Mesh too fine to draw: no wires.

**Screens,** closed skins 0.12 m thick, following one section (L):

| e | 18.70 | 21.5 | 25 to 30 | 33.0 | 36.0 | 37.30 |
|---|---|---|---|---|---|---|
| v of the outer face | 84.45 | 84.05 | **83.80** | 84.10 | 84.55 | 84.95 |

| Screen | u (L) | White rail, e at u: foot of the upper sheet |
|---|---|---|
| 1 | 92.0 to 141.2 | 15.9 at 92; 14.7 at 96; **14.35 at 99.5**; 15.4 at 105; 17.8 at 111; 20.6 at 120; 22.5 at 126; 24.1 at 132 (L); 26.6 at 141.2 (M) |
| 2 | 147.0 to 179.3 | 27.9 at 147; 29.8 at 157; 30.95 at 164.3; 31.9 at 172.4; 32.2 at 179.3 (M) |
| 3 | 185.0 to 210.9 | 32.7, level (M) |
| 4 | 216.5 to 247.3 | 32.4 at 216.5; 31.95 at 221.4; 31.4 at 226; 30.65 at 231.6; 29.5 at 239.4; 28.2 at 247.3 (M) |
| 5 | 253.0 to 283.9 | 26.9 at 253; 23.7 at 264.5; 21.9 at 270.5; 20.1 at 276.5; 18.70 at 281.5, where it ends (L, M) |
| 6 | 289.6 to 321.9 | **None:** one sheet from top to foot (F) |
| 7 | 327.5 to 358.5 | Starts at 18.70 at 328.5; 23.2 at 345.5; 24.0 at 348.5 (L); 26.7 at 358.5 (M) |
| 8 | 364.0 to 384.4 | 28.0 at 364; 29.7 at 373.7; 31.1 at 384.4 (M) |

- **The section is one curve of the fourth degree** through the table, within 0.04 m of it.
- **Above the rail the upper sheet follows the section. Below it the lower sheet lies 0.25 m deeper** (S), the same paint at 0.57 in vertex colour. It begins 0.3 m above the rail's foot, behind it.
- Screen 1 between u 92 and 112: the upper sheet goes on below 18.70 down to its rail and has no lower sheet there. The section's curve runs on, so the foot leans back to v 85.6 at e 14.4 (L).
- **Rail:** `road_white`, 0.35 m high, standing 0.15 m before the upper sheet, ends square and 0.3 m past the screen's south edge on screens 5 and 7 (M, F).
- **Edge tubes** on both upright edges of every screen, following the section: `road_white`, 0.20 m thick on the south edges, 0.12 on the north ones (F).
- **Zigzag braces** at both edges, from the tube back to v 86.2: two bars a storey, 0.10 m thick, one falling and one rising, meeting 0.95 m under the parapet's top, in the middle of the band, four pairs to an edge (F, October 2025). One strut at e 36.9 that falls 0.2 m to the wall.
- **Ribs:** level, **0.30 m apart** (M, four places within 0.01 m), relief only, plus a line 0.05 m wide at 0.92 of the paint.
- Screen feet close with an underside that rises 0.1 m toward the back.

**Ground floor:**

| Part | Size | Basis |
|---|---|---|
| Concrete beam | v 86.0, e **18.00** to 18.65, u 110 to 384 | M: 18.1 in the October photo, 17.8 in the film |
| Pale fascia under it | v 86.1, e **17.20 to 18.00**, `concrete` at 1.0 | F |
| Open bays | v 87.56, dark, from the fascia to a floor at G + 0.30 that ends at v 86.2 with its front running down as the skirt. Floor and ceiling lean by 9 degrees, so that neither is level | F; depth S |
| Columns | 0.9 m square, **v 85.89** to 86.79, 0.11 m before the beam and up to its top, every 18.35 m with a pair at the joint: u 216.95, 235.30, 253.65, 272.0, 290.35 and 291.55, 309.85, 328.15, 346.45, 364.75; north of that u 125.2, 145.2, 174.5, 185.0, 198.65 | M, solved photo and film |
| Closed wall | u 86.5 to 110, **149.0 to 162.5** and 382.6 to 384.0, `concrete` | L; the second M, October photo; the third S; paint S |
| **North canopy** | u 184.2 to 210.8, **v 82.9** to 86.0, top 18.85, 0.80 m high | L; M height |
| **Main canopy** | u 289.8 to 322.0, the same | L |
| Low canopy | u 330.0 to 342.5, v 82.0 to 85.2, top 16.60, 0.35 m thick, two posts 0.2 m at v 82.3 | L; posts S |
| Entrance glass | behind the main canopy, v 87.5, u 296 to 318, ground to the bay's ceiling, bars every 2.4 m, one level bar at e 16.24 | F |

Canopies are `roof_white`, tinted; soffits rise 0.1 m to v 85.4 and fall again to the beam.

## River side and nose

The mesh stands on the outline (L, within 0.3 m) from u 86.5 on the road side round the nose to u 402.3: 378 m.

| Part | e | Basis |
|---|---|---|
| Plain band | 37.40 to 40.85, `mesh_band`, joints every 3.55 m | L; joints P count |
| Head rail | 37.30 to 37.40, 0.10 m proud, `roof_white`, tinted | F |
| **Dotted mesh** | 18.65 to 37.30, `dot_mesh` | L, P |
| **Ledge** | From the mesh at 18.65 falling to 18.20 at **1.25 m** out, front edge 0.15 m high, underside rising inward to 18.10; `brown_wall` | L, all along |
| **Brown wall** | Ground to 18.1, 0.10 m behind the mesh, `brown_wall` | L place; F look |

- **The free stretch, u 163.0 to 197.5:** no band and no rim. The dotted mesh is a closed panel 0.15 m thick, both faces dotted, top at 37.40, ledge and brown wall below it going on. Twelve posts 0.25 m behind it, 0.3 m thick, `concrete` (S), none near u 178.8, where the ramp passes 0.2 m behind the mesh.
- **Slits:** u 197.7 to 198.3, up to the block's corner (L: 197.5 to 198.1), and 290.75 to 291.20, from the ledge to 37.3, flush cells of `dark_gap` (L: no return there; F).
- **Openings in the brown wall** (L, F), dark, 2.5 m deep, floor at G + 0.30: u 109.0 to 119.5 and **u 142.5 to 160.0**, both up to e 17.6, a concrete pier 0.8 m wide at each side. On the nose at v 108 to 118 two louvred doors 3.0 m wide, 3.6 m high, `mesh_band` at 0.75, between concrete piers 0.8 m wide (F).
- u 86.5 to 92 on the road side is plain mesh from 18.65 up, in the paint of the road side's band.

**The dotted tile, 3.55 by 3.55 m,** 512 px, wraps both ways:

- 19 dots in a row, 0.187 m apart; 36 rows, 0.0986 m apart, every other row shifted by half a step: a quarter to either side, so that no dot lies on the joint. That is one dot to 0.0184 m², which is 0.135 m each way.
- Dots round, 0.051 m across, all alike. One upright joint at the tile's edge, 0.03 m wide at 0.92.
- **No jitter, no gap, no cluster, no gradient, no second tile.** Any change of density starts a picture. Texture offsets on neighbouring faces must join without a step.

## South end

Three faces under the storey rule, `concrete`, openings `deck_open` as flush cells:

| Face | Columns, 0.15 m proud of the bands |
|---|---|
| u 384.0, v 85.9 to 141.0 | v 85.9 to 87.2, then 0.9 m wide at 97.4, 108.4, 119.4, 130.4 (L) |
| v 141.0, u 384.0 to 402.3 | at both ends (L) |
| **u 402.3,** v 141.0 to 172.9 | v 141.0 to 142.2, **151.7 to 152.7, 163.2 to 164.0,** 171.9 to 172.9: three bays (L, M) |

- Columns run from the ground to 40.85, with small brackets left out.
- **White rooms** in the middle bay of the last face, one a level: v 158.1 to 161.2, from 0.02 m in the parapet to P(k) + 1.40, front 0.20 m proud, `roof_white`, tinted, with three dark windows 0.7 by 1.1 m (M; five seen, the sixth S).
- The dotted mesh and its band end in an upright edge on the corner column.
- **Stair block,** closed, `concrete`: u 384.0 to 388.4, v 106.1 to 114.0, top 36.80 to v 109, then falling to 34.90 at v 113 (L).

**Notch walls:** the slanted one, (163.0, 153.0) to (174.5, 121.0), is closed `concrete` (L). The one at u 198.3 follows the storey rule with columns every 11 m. The one at v 109.0 has three openings of double height, e 20.2 to 25.8, 27.6 to 33.2 and 35.2 to 39.4, with a pier at u 186.3 to 187.5 (L).

In the notch stand, all L: stairs, u 194.0 to 198.3, v 114.0 to 122.1, top 36.80 falling to 34.90 at v 115.5; a box, u 175.6 to 179.7, v 111.4 to 116.5, top 39.35, joined to the wall at v 109 by a block with its top at 40.40 (L). Notch floor: none, the ground shows.

## Round ramps

One closed section swept along a screw line (L):

| | South ramp | Notch ramp |
|---|---|---|
| Centre | **399.1, 125.8** | **184.2, 146.3** |
| Deck at azimuth a (degrees from +u toward +v) | 36.72 at a 97, **falling** 3.71 a turn as a grows | 33.06 at a 65, **rising** 3.71 a turn as a grows, to 36.77 |
| Turns, down to the ground | 6 | 6 |
| Link to the building, one a storey | u 388.6 to 396.4, up to v 141.0; deck 36.60 - 3.71 k | v 151.0 to 159.5, up to u 198.3, and at u 190.45 to 198.3 on to 0.8 m behind the dotted mesh, with a wall round it (L, N); deck 36.70 - 3.71 k |

- **Section:** outer wall R 13.55 to **13.90**, inner wall 5.70 to 6.05, both from 0.65 m under the deck to **1.25 m** over it; deck slab 0.35 m thick. The well is open to the ground.
- So each drum shows a band 1.9 m high and an opening 1.8 m high, both climbing.
- **Columns** in the openings of the outer wall, 0.8 m wide, every 36 degrees (F at a 3; the rest S). On the south ramp the outer wall is **closed from a 37 to 72** (M).
- The top turn ends at an upright wall 0.35 m thick, up to 37.90, along the ray at a 92 on the south ramp and 63 on the notch ramp (L).
- Links have side bands like the drums, 0.20 m thick.
- **Paint:** decks, links and the inner faces of both walls are `deck_open` wherever a turn lies above them; on the top turn all is concrete. The inner wall takes it on both sides, toward the deck and toward the well: through the openings the cab sees mostly the well side of the far half. The near end of each link takes it with the link's top, since it stands 4 cm over the ramp's deck.
- 40 steps a turn. Dive the last quarter turn below the skirt's depth.

# Footprint, neighbours and OSM ids

- **Hide** way/189013556 alone. It is drawn today as a block about 8 m high (seen for this brief).
- **Stay drawn:** the bus shelters in the road, way/366017864 to way/366017868, v 58 to 64. Terminal B's model and script are not touched; its canopies end at v 41.
- The model covers the outline. The satellite picture shows both ramps on the ground: the drums stand on them.

Entry in `scenery/KSJC/manifest.json`, written by `common/manifest.py`. The other entries and `cameraPosition` stay. **The airport's `version` stays 1.2.0,** the number the hangar row brought: the row, Terminal A and this garage are published together, once.

```json
{
  "id": "rental-garage",
  "modelFile": "rental-garage.glb",
  "scale": 1,
  "position": { "lat": 37.3650933, "lon": -121.9234533, "height": 0, "rotation": 138.85 },
  "replaces": ["way/189013556"]
}
```

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | Masses, rim, screens with both sheets, rails, tubes, braces, canopies, ledge, free mesh, columns, bands on ramps, links, stairs, white rooms, plant, solar rows, antennas, lamps; openings, slits and windows as flush cells |
| **Image** | Ribs, dots, joints, decks behind the gap mesh, lamps in the decks |
| **Left out** | Letters, signs, whips, cable rails, vents, wires of the mesh, hedge, benches, everything inside |

# Materials

Twelve, the guide's limit. All opaque, single-sided, metallic 0. Reflection is `specularColorFactor`.

| Material | Used on | Base colour | Roughness, reflection | Target L\*: sun; shade |
|---|---|---|---|---|
| `roof_white` | Deck, rim top; all other white parts, tinted to `#D3D4D2`, plant at 0.80 of it | `#DDDBD7`, as Terminal B | 0.90, 1 | 71 |
| `screen` | Upper sheets; lower ones at 0.57 | `#B9BDBF` | 0.45, 1 | 57 to 62, lower 40 to 46; 28 to 36 |
| `mesh_band` | Plain band of the river side and of the nose north of v 100, doors | `#7F858A` | 0.85, 1 | 36 to 42; 12 to 20 |
| `gap_mesh` | Gap panels | bands `#747A7D`, openings `#4C5053` | 0.90, 1 | 32 and 16; never under 6 |
| `dot_mesh` | Dotted mesh | ground `#8C9297`, dots `#E4E5E3`; mean within 2 L\* of `#989CA0` | 0.85, 1 | 40 to 50; 16 to 27, and 2 to 10 over the plain band in the same light |
| `concrete` | Decks, ramps, beams, columns | `#C9C5BC`, as Terminal B | 0.88, 1 | 60 to 64; 30 to 36 |
| `road_white` | Rails, tubes, braces at 1.0; the road side's plain band, and the nose's as far as v 100, at (0.274, 0.299, 0.331) | `#E4E5E3` | 0.85, 1: at 0.60 the band caught a sheen on the nose and came out lighter than the dots | 68 to 74, the band 36 to 42 |
| `deck_open` | Openings of decks; on the ramps all that lies under a turn, and the ceilings | `#45484A` | 0.90, 1 | under 25 |
| `dark_gap` | Slits, ground-floor bays, entrance glass, windows | `#3A3C3E` | 0.90, 1 | under 25 |
| `brown_wall` | Ledge and wall under the dots | `#6B5C57` | 0.85, 1 | 18 to 24, C\* at most 12 |
| `solar` | Array | `#50565A` | 0.90, 1 | 12 to 20 |
| `obstruction_light` | Five lamps | `#C4756F` | 0.40, 1 | 30 to 45 |

- **Where the colours come from:** in sun in the photo of October 2025 the screen reads `#ADB7C3` and the mesh `#828B94`, half as bright. In the film of March 2026 the gap reads L\* 36 to 44 where a band lies behind and 14 to 25 at the openings, and the lower sheets 0.3 to 0.5 of the upper ones. Bases are worked back with the guide's factor of 0.58; the brown and the solar paint are S.
- **Dark paint in the gap turns blue-black** under the app's curve: a base of `#3A3C3E` comes out at L\* 5. That is why the gap's paints are lighter than the photo. Change them only from an app still.
- White measured 2 to 4 L\* over the rule on Terminal B. Judge colour in the app only, and change only the base that misses.
- No level surface passes L\* 80. Vertex colour varies screens by at most 1.5 L\*, by whole screens.

**Images:** six at most, drawn by the script, none over 512 px: rib tile (colour), rib relief, gap tile (colour), gap tile (glow), dotted tile, deck tile (glow). `mesh_band` takes its joints as flush cells 0.03 m wide at 0.92, or none if they crawl.

# Night

Emissive means lit after dusk; values are linear. Sources: [night film of May 2025](https://www.youtube.com/watch?v=Lp67Ag3VSes), seconds 140 to 156; a [dusk film](https://www.youtube.com/watch?v=j_pMzvOY3X0) put online in April 2021, seconds 400 to 430, which shows the same violet-blue in three gaps. So two films four years apart agree.

The app comes with night darkening off, so that column is judged first.

| Part | Level | L\* with darkening off | L\* with it on |
|---|---|---|---|
| Gap panels | (0.25, 0.225, 0.50) at the openings, 0.35 of it at the bands, soft over 0.6 m: five steps, one a storey, foot to top; hue of `#7E77B5`, C\* 30 to 40 | 50 to 55 | 50 to 55 |
| Screens, upper | (0.066, 0.062, 0.057) | 34 to 40 | 25 to 31 |
| Screens, lower | the same | 28 to 34 | 21 to 27 |
| Rails, tubes, braces | the same | 0 to 8 over the upper sheet | the same |
| Plain band, road side and nose to v 100 | the same | 24 to 33 | 18 to 27 |
| South end, notch, ramps under a roof: `deck_open` | Ceiling glow (0.50, 0.43, 0.34), fading to half at the parapet, a lamp spot 0.4 m across at (1.0, 0.88, 0.73) every 5.5 m. The ramps take one even spot of it; openings of double height have no lamp | 58 to 64; ramps 55 to 64 | the same |
| Dotted mesh, brown wall, river band, roof, plant, canopies | 0 | unlit white under 31 | unlit white under 17 |

- The violet is the only accent. **Its chroma is no higher than the photo's plus 5, so at most 40.** It lies on `gap_mesh` alone; no violet falls on screens or concrete.
- **Five obstruction lights,** steady, lenses 0.5 m across on posts 0.12 m thick: (202.0, 86.4) at e 41.75 (day photo, October 2025); (284.2, 98.8) and (298.3, 98.8) at 47.0 on the plant boxes; **(383.9, 86.4) at 42.4 and (402.0, 172.6) at 42.4** (L: posts on both corners; F: lit in May 2025).
- By day nothing glows. The still at noon proves it.

# Building and judging

## Traps to expect

- **The rim is the skyline.** A level top draws dashes from afar: keep the 9.5 degrees all round, on the ramps' walls too.
- **Ribs 0.30 m apart are 2.3 pixels high from the cab at 15 degrees and half a pixel at 60.** Start the relief at a depth factor of 0.010 in `draw_panels` terms; at most 3 L\* of swing from the cab and at 300 m.
- **Dots a quarter of a pixel wide at 300 m** must melt into one tone. If the smaller image sizes show stripes, average them in linear light; never thin the dots.
- **Clear glass seen at a slant mirrors the sky.** The only glass here is the entrance, painted `dark_gap` with reflection 1.
- **Hidden level faces:** deck slabs behind the drums' walls, link decks, ledge underside, screen heads. Let slabs fall 0.05 m inward. Name in `LEVELS_LEFT` only what a still has cleared.
- **Screw surfaces crack** where a link cuts the wall. Give wall, slab and link the same stations.
- Mesh, deck wall and beam lie 0.1 to 0.4 m apart over 300 m: keep the distances given.

## Budget and stages

Screens with braces 5,000 triangles; ramps 8,000; solar 1,500; walls, bands and ledge 3,500; the rest 2,000. **Aim for 20,000; the limit is 150,000. The GLB stays under 5 MB, aim 1.5.**

- **Run 1, shape.** Masses, screens, ramps and south end in one grey with the manifest entry, judged on stills 1, 2, 4 and 6 and gates 1 to 12. Then every part, judged on stills 3 to 9 and all gates but 13 to 15.
- **Run 2, look.** Images, colours and glow, all stills and gates; then the app.

## Stills

Cameras in u, v, e. **Solved** ones go into `views.photo`: yaw anticlockwise from +u. Frames are fetched from their links; nothing of them is committed.

| Still | Camera | Compare with |
|---|---|---|
| **1. From the cab, day, dusk and night** | Eye 175.0, -861.3, 40.0; aimed at 240, 90, 32; 60 and 15 degrees wide | The order above. **The main view** |
| **2. From the airfield** | Solved, 2 px: eye 291.0, -328.0, 28.2; yaw 91.15, pitch 3.3, roll -2.03; focal 1858 | [Film of 14 December 2025](https://www.youtube.com/watch?v=giqxkGjzjQk) at 40.4 s. Check: (384.2, 86, 41.00) on pixel 1419, 573; (277.8, 96.4, 45.75) on 941, 571 |
| **3. Screens 2 to 4** | Solved, 5 px: eye 285.3, 61.9, 16.8; yaw 159.97, pitch 8.03, roll +1.11; focal 5429; size 2636 by 3428, optical centre 1297, 2142 | [Commons, 7 October 2025](https://commons.wikimedia.org/wiki/File:Screen_walls_at_the_SJC_parking_garage.jpg). Check: (247.3, 85, 37.3) on 2346, 490; (216.5, 85, 37.3) on 1172, 1402 |
| **4. Screens 5 to 8** | Solved, 6 px: eye 273.6, 37.3, 17.1; yaw 51.36, pitch 2.09, roll 1.28; focal 1687 | [Film of March 2026](https://www.youtube.com/watch?v=Hn_Hzo3M7QI) at 44 s. Check: (327.5, 85, 37.3) on 1259, 131; (384.2, 86, 41.00) on 1842, 247 |
| 4b. The same, screens 4 to 8 | Solved, 3 px: eye 230.5, 33.5, 18.0; yaw 48.46, pitch 1.40, roll 1.69; focal 1685 | The same film at 28 s: braces, wave, screen 6 without a rail |
| 5. South end | By eye: eye 438, 196, 16.5; aimed at 395, 145, 27 | [Drive](https://www.youtube.com/watch?v=GrA98JpP0PQ) at 188 and 190 s: bands, rooms, drum |
| 6. Nose | Eye 25, 60, 17; aimed at 90, 95, 28 | The drive at 238 s: end of the dots, screen 1 |
| 7. River side | Eye 300, 222, 17 at 230, 178, 28; eye 120, 170, 17 at 190, 164, 27 | The drive at 194 to 214 s, for ledge, wall, slits and openings **only** |
| 8. From the air | Eye 90, 225, 70 at 190, 140, 26; eye 480, 60, 60 at 385, 125, 26 | NAIP 2024: notch, both screws, solar fields |
| 9. Close, front | Eye 215, 50, 30 at 200, 86, 28; eye 250, 50, 16.5 at 330, 86, 27 | Section, braces, canopy |
| 10. Same field | Eye 228, -215, 60 at 228, 86, 30; eye 640, -450, 45 at 330, 100, 30, 30 wide | Ribs, no crawl |
| 11. Plan | Straight down, 360 m wide, middle u 235, v 135 | NAIP 2024 |
| 12. Across the field | 3 km on bearing 229, e 30, as a silhouette | Long level block, two boxes |

**In the app** use 1, 2 and 5 to 11: each was tried there for this brief and stands clear. **3 and 4b do not work in the app:** they stand under a bus shelter's roof and Terminal B's canopy; compare them in Blender. In a stills plan `heightM` is e - 31.61 with flattening on.

**For the owner, from the app:** stills 1 by day, dusk and night, 2, 5, 6, 7, 8 and 9.

## Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 150,000) and `hidden_levels`. "Near" is within 0.10 m; M and F parts within 0.25 m, S parts as built. Values are e.

1. Triangles at most 150,000; GLB at most 5 MB; at most 6 images and 12 materials; largest side 512 px.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents: 0 of each.
3. Extent: u 71.9 to 413.0, v 82.0 to 188.8, highest 47.25, lowest 8.3. No skirt ends over 8.4.
4. **Rim:** rays down 0.05 m behind the wall at u 100, 200, 300 and 380 on the road side: 41.03, all four within 0.02 of each other. 0.9 m behind the wall: 41.23 within 0.02. The white edge is `roof_white`, the band under it `road_white`.
5. Deck: rays down at (120, 110), (230, 92), (396, 160): 40.25 to 40.46.
6. **The bulge:** level rays along +v at u 200 and e 19, 27, 36 meet `screen` at v 84.65 (lower sheet), 84.05 and 84.55; at u 300 and e 27, 83.80.
7. Rays along +v at e 30, at the middle of each gap panel, meet `gap_mesh` at 85.85; 0.6 m before each next screen they pass it and meet the deck wall at 86.30.
8. Counts: 8 screens, 7 rails, 7 gap panels, 16 edge tubes, 6 white rooms, 2 plant boxes, 8 antennas, 5 lamps, 2 slits.
9. **The notch mouth:** a level ray along -v at u 180, e 39, from v 200 meets nothing before v 110. At e 37 it meets `dot_mesh` at v 160.0.
10. Ledge: rays down 0.6 m out from the mesh at u 130, 220 and 340: 18.42.
11. **The storey rule:** level rays along -u onto u 402.3 at v 147: `concrete` at e 36.6, 32.9, 29.2, 25.5; `deck_open` at 38.5, 34.8, 31.1, 27.4.
12. **The screws:** rays down at R 10: south ramp at a 180, 270, 0: 35.86, 34.94, 34.01; notch ramp at a 90, 180, 270: 33.32, 34.25, 35.17.
13. **Even dots:** in the dotted tile count the dots in each of 6 by 6 squares: the greatest and the least differ by at most **3** (a sixth of a row of 19 holds 3 or 4 dots, so 2 cannot be met), and all dots have one size within 1 px. The tile's mean is within 2 L\* of `#989CA0`.
14. **Glow:** only `gap_mesh`, `screen`, `road_white`, `deck_open` and `obstruction_light`. No pixel of `gap_mesh` over (0.25, 0.225, 0.50).
15. No image but the gap's glow holds a pixel over C\* 12.
16. `manifest.json` after all KSJC scripts install, in any order: every earlier entry kept, `rental-garage` added, version 1.2.0, `cameraPosition` unchanged; `check_scenery.py --strict scenery/KSJC` passes. Every other GLB and `card.webp` keep their bytes.
17. **Four gates are proved by breaking them:** make the rim top level (4 fails), carry the band over the notch (9 fails), turn one ramp's screw round (12 fails), leave out a row of dots in one corner of the tile (13 fails).

If a count or a height here disagrees with the tables above, the tables win: report it and correct the gate.

## Calibration: measured once and recorded

18. Stills 2, 3, 4 and 4b over their pictures: rim, screen corners, rails, plant boxes, expected within 8 pixels in 3 and 4, 4 in 2. Record the misses.
19. Triangles by part, build time, GLB size.
20. In the app, sun and shade: the targets under "Materials", each within 4 L\*. The screens at most 8 L\* over the lightest OSM wall that faces the same way.
21. Night with darkening on and off: L\* and C\* of gaps, screens and decks beside Terminal B's ribbon.
22. **Movement:** from the cab at 15 degrees, stills 0.5 m and 1 m apart; the same at 300 m. Note any rib, brace or dash on the rim that crawls.

## In the app

23. **Ground first, and a gate.** Read twice on this branch for this brief, the same both times. Metres elevation as the app draws it:

| Point u, v | Flattening on | Flattening off |
|---|---|---|
| **200, 82, the origin** | **14.67** | **14.12** |
| 0, -40, Terminal B's origin | 14.07 | 13.57 |
| 100, 82 | 14.38 | 13.76 |
| 380, 82 | 15.18 | 13.89 |
| 91, 125 | 14.34 | 13.96 |
| 199, 170 | 13.93 | 13.90 |
| 300, 189.5 | 14.59 | 14.59 |
| 404, 155 | 13.72 | 13.64 |
| 399, 110 | 15.22 | 13.73 |

- Put a view first that is thrown away, one again after flattening is switched off, and read with the camera over the garage. Trust a load only when both origins are near these figures. `height` stays 0. A miss over 0.10 m is reported before any height is changed.
- With flattening on, the drawn pavement covers up to 0.8 m of the road side's foot. That is right.

24. Order: cab at noon, sun under 10 degrees, dusk, night with darkening on and off; then the stills above; straight down with the model off and on.
25. Ground line all round with flattening on and off: no gap, nothing floating, no bright roof picture in the bays, and the painted ramps covered by the drums.
26. The outline way/189013556 does not show; the five shelters do.
27. The tower still passes its own view from the cab, since the airport is published as one.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Violet: hours, and whether the colour changes | Violet in all seven gaps, all night |
| Red lights: whether they flash. Two more posts stand on the notch's corners in the lidar, (163, 152.7) and (174.8, 111); no lamp is seen there | Five steady lamps; the two posts left out |
| Ramp walls beyond the part seen in the drive | Columns every 36 degrees, one closed stretch |
| Rail of screen 3 between the points given | Level; the October photo reads 32.4 at its south end and about 32.9 further north |
| How far the lower sheet lies behind the upper | 0.25 m |
| Panel antennas: exact place, 1 m | As given |
| River side at night after 2010 | Mesh unlit; the decks behind it do not show |
| Brown wall: true colour in sun, never filmed lit | `#6B5C57` |
| Ground floor of the road side north of u 110 | Closed concrete |
| State after March 2026, the newest dated view | As described; the drive put online in September 2026 shows the same. Look for newer footage before release |
