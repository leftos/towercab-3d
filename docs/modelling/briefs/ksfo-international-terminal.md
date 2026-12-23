# Brief: KSFO International Terminal

Issue TC3D-466 (Model KSFO scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["International Terminal" chapter of the KSFO dossier](../dossiers/ksfo.md#international-terminal).

- **Build:** `scripts/scenery/ksfo/international_terminal.py`, giving `international-terminal.glb`.
- **Origin:** the zero of the dossier's local frame, 37.615550, -122.389250, at ground level. It is about 8 m from the footprint's centre; using it keeps every **u** and **v** in the dossier equal to Blender X and Y.
- **Axis:** +X is u, bearing 162.8 (south). +Y is v, bearing 72.8 (east). Manifest `rotation` is 72.8.
- **Basis letters** P, L, A, F, I are the dossier's. **D** is measured for this brief from the listed image; **S** is settled here, to be judged on the stills. Heights are metres above ground; the lidar plots show elevation, 2.5 m more.

## The side that matters

**Controllers see the east side, not the famous west front.** The tower's cab is at about u 108, v 473, 435 m from the office block's east wall and looking down on the roof by under 3 degrees.

From there the terminal is, top to bottom: the three-wave roof edge, a strip of glass under it, the long white office block with two service cores, the curved terrace, and an AirTrain station at each end. The roof surface is a thin sliver. The west front is for flown cameras.

## Five things that must be right

1. **The roof line:** two wide wings with a shorter arch between, dipping sharply where they meet. It is seen from both sides and from across the field.
2. **The roof runs 20 m past the glass at each end** as an open trellis with sky showing through.
3. **The roof is white,** with black solar strips on the wings and five pointed blue-green ovals in the middle. The dark grey roof in older photos is gone.
4. **The east side is stepped:** office block, cores and terrace at their true heights, in clean white panels.
5. **On the west, white trusses stand in front of the glass** on tall round columns.

## Parts and sizes

### Main roof

One profile along u, the same at every v, from v -57.0 to 8.7 (L).

| u | Height | | u | Height |
|---|---|---|---|---|
| -131.5 | 33.8 | | -3.5 | 38.8 |
| -110 | 36.5 | | 24 | 35.8 |
| -90 | 38.9 | | 40 | 38.7 |
| -68 | 40.1 | | 61 | 40.1 |
| -50 | 38.9 | | 85 | 38.7 |
| -31 | 35.8 | | 123.6 | 33.8 |

Tips, crests, dips and the centre are the dossier's lidar figures. The rest are read off `itb_long.png` to about 0.3 m. Use a smooth curve on each of the three spans and a sharp crease at the two dips.

- **Edge:** 0.6 m thick, white, with a slim dark line under it. The underside is ribbed grey.
- **Trellis ends:** u -131.5 to -111.5 and 103.5 to 123.6. Fine louvres run parallel to the end edge (along v). Every 3 m across, an open slot 0.4 m wide runs along u, so sky shows. The five truss lines carry on beneath to the tip.
- Build both ends the same (S). The September 2017 photos show the open slots.

### Roof surface

Measured on the aerial of 19 March 2026 (D, about 0.5 m).

- **Solar:** four bands on each wing, 8.5 m wide, one between each pair of truss lines, centred at v -42.4, -30.2, -18.0 and -5.8. Each band is five black strips 1.2 m wide with pale gaps.
- **Along the wings** each band is cut into three blocks by white cross-walks: u -110 to -87, -84 to -62 and -57 to -35; then 27 to 49, 53 to 76 and 78 to 101.
- **Strip skylights:** 1.2 m wide, raised 0.3 m, along each of the five truss lines on both wings, stopping at the dips.
- **Plain white margins** along both long edges, about 5 m wide.
- **Ovals:** five, u -30 to 22, 9.8 m wide at the middle and pointed at both ends, centred on the truss lines. Each has a ridge along its length at 40.9 m and slopes down to the roof on both sides. White roof lies between them.

### West front

- **Glass wall:** v -45, from u -112 to 103, up to the roof. It is opaque dark glass by the guide, so nothing behind it is built.
- **Light shield:** pale aluminium with thin horizontal glass bands, 19.0 to 31.2 m, from u -106 to -47 and 28 to 94.
- **Centre glass:** grey-green, from u -47 to 28, same height. Clear glass fills the space above both, and the strips at either end.
- **Lettering:** SAN FRANCISCO INTERNATIONAL in one line of plain wide capitals, 2.9 m tall, base at 26.4 m, from about u -41 to 22, raised 0.15 m, dark grey. No logo.
- These u limits come from one oblique photo (D, about 4 m). Overlay the render on `w2c.jpg` and move them to match.
- **Kerb canopy:** thin flat slab at 19.0 m, v -54.5 to -45. **Below it,** dark shopfront glass from 13.3 to 19.0 m.
- **Departures level:** slab top at 13.3 m, out to the edge of relation/15731158 (v -57 at the ends, bowing to -63). Under it a plain concrete wall runs down to the ground. The road beyond is not a building; leave it out.

### Trusses and columns

- **Outer line, v -48.5, full detail:** round tubes, chords 0.45 m and web members 0.25 m, bays 6.1 m. Lower chord at 31.3 m between the paired columns, rising to 34.8 m at each dip and to 0.8 m under the roof at each tip. Under the centre arch it sags to 31.8 m.
- **The centre truss is three-dimensional:** one lower chord, with members fanning up to both edges of the oval above. The kerb photos show this clearly. Do not build it flat.
- **Columns:** four, at u -86, -62, 54 and 78. White round casing 2.0 m across up to 29 m (F), then a taper to the joint at the lower chord, with struts fanning up to the roof.
- **The other four lines** (v -36.3, -24.1, -11.9 and 0.3) are built only under the two trellis ends, where they show. Inside the hall they are left out.

### East side

- **Clerestory** (the strip of glass under the roof edge): v 8, from the office roof at 30.9 m up to the main roof, u -112 to 103. White bars every 3 m. Its curved top edge is what makes the wave read from the tower.
- **Office block:** roof 30.9 m, u -112 to 103, v 9.6 to 38.5. White panels with dark joints. The four plant boxes at 34.0 m stand at v 12 to 19: u -106 to -86, -62 to -12, 5 to 54 and 77 to 97. Black solar panels in a broken band at v 21 to 31.
- **Service cores:** at u -74 and 66, 8.3 m along u and 14 m along v, v 31 to 45, tops at 36.9 m. Plain white panels, no windows.
- **Terrace:** roof 18.2 m, from the office block to the curved edge: v 51 in the middle, 74 at the ends. A cream strip 4.5 m wide follows the edge; the rest is grey-beige.
- **Boxes on the terrace:** four at 22.0 m (u -87 to -79, -70 to -61, 53 to 61 and 71 to 79; v 40 to 54) and three low ones at 20.2 m (u -47 to -40, -8 to 0 and 32 to 40).
- **Terrace wall:** white panels with one ribbon window. Roads pass under the middle, so between u -62 and 52 the wall stops 7 m up over a dark recess set back 6 m, with round columns every 12.2 m. Beyond that it reaches the ground.

### Ends and AirTrain slots

- **Hall end walls,** u -112 and 103: dark glass with a white grid, panes about 1.2 m high.
- **Stations:** roof slab 25.7 m, u -130 to -115 and 107 to 123, v -62 to 51; white on top, ribbed below. White panelled boxes at both ends, to 27.8 m. Between them a glazed screen, 20.5 to 24 m, solid and dark by the guide.
- **Guideway decks:** at 19.7 m, 4 m wide, on both sides of each station. They end square at v -71 and 74, flush with a white wall face. Track beyond the footprint is left out.
- **Floor of the slots:** closed, plain grey, 19 m. **East end:** a plain roof at 21.0 m from v 55 to 74.
- **Low connectors:** plain boxes with a flat pale roof and one window strip. North: 10.5 m wide, centred on u -124, to v 135. South: 10 m wide, centred on u 114, to v 116. Roofs 11.5 m at v 75, falling to 10.5 m.

## Footprint and neighbours

The model covers all of relation/14273628, plus the roof's west overhang.

| Edge | Stop at | Meets |
|---|---|---|
| North | u -134 | Block G, way/25373322. OSM draws it 25 m tall, about 4 m low; leave it |
| North-west tab | out to u -144, only between v -63 and -71 | BART and Garage G station, way/221663595, at v -71 |
| South | u 126 | Block A, way/25373323, also about 4 m low |
| North connector | v 135 | Terminal 3, way/23654700 |
| South connector | v 116 | way/1071760371, into Terminal 1 |

- End the walls facing G and A 0.1 m short of those limits, so faces never share a plane. Those walls are plain white panel: with G and A drawn too low, the top of the slot shows above them.
- **`replaces`:** relation/14273628 and all its parts: way/1164607724, way/1164607723, way/1164338942, way/1164338943, way/1164338944, way/1164338950, relation/15731516, relation/15731158, relation/15730417, relation/15730418, relation/15731156 and relation/15731157.
- **Stay drawn:** the neighbours above and the interim walkways way/550704742, way/1339740188 and way/1339740182.
- **Remove without a replacement:** nothing here.
- **Not built:** the Courtyard 4 Connector, scaffolding, the kerbside sculpture, the departures road.
- **Skirt:** 5 m, as the guide says, on every wall and column that reaches the ground.

## Materials

| Part | Guide row | Colour here |
|---|---|---|
| Roof membrane | White metal panel; roughness 0.65 | `#E8E8E3` |
| Solar strips | Coated glass, neutral | `#23262B`, roughness 0.20 |
| Ovals and strip skylights | Own material; daylit from inside, so no guide row fits | `#7FB0B0`, roughness 0.20, coated-glass reflection |
| Trusses, columns, bars | Exposed steel, painted | `#D9DAD5` |
| Light shield | White metal panel, lower end | `#C3C9C9`, roughness 0.45 |
| Centre glass | Own material, printed glass | `#7E9496`, roughness 0.25 |
| Clear glass, clerestory, end walls, shopfronts | Coated glass, blue-green | `#1E3034` to `#2F4448`, sill to head |
| Wall panels, cores, stations | White metal panel | `#EBEBE8`; the dossier's `#F2F3F0` is past the guide's white limit |
| Roof underside, station undersides | Grey painted panel | `#8C8F8C` |
| Terrace and slot floors | Precast concrete, smooth | `#AEAF9F`; cream strip `#D4CFC4` |
| Lower west wall | Precast concrete, smooth | `#BDB8AE` |
| Recess, lettering, joints | Dark gaps | `#3A3C3E` |

That is the guide's limit of twelve; share, do not add. The dossier's `#4C6468` for clear glass is how it looks with sky in it. The app adds the sky, so the base is darker.

## Geometry, normal map, left out

- **Geometry:** roof, trellis slots, ovals and their ridges, strip-skylight kerbs, outer trusses, columns, lettering, canopy, all the blocks and boxes, clerestory bars.
- **Normal map and base colour:** panel joints, louvres, roof ribs, shield bands, fine glass bars, solar cells, the bars on ovals and skylights.
- **Solar strips** are thin raised boxes 0.15 m high, so their edges show from flown cameras.
- **Left out:** roof railings, small vents, pipes, gutters, cables, trains, platform doors, the diagonal wind braces at the foot of the west glass, planting, signs, everything inside the hall.

## Triangles

Aim for 90,000; the limit is 150,000.

| Part | About |
|---|---|
| Outer trusses, columns, truss ends | 35,000 |
| Roof, trellis, ovals, skylights, solar | 20,000 |
| East side | 12,000 |
| Ends, stations, connectors | 12,000 |
| West front and lettering | 11,000 |

Tubes have eight sides, or six for web members. The roof has at least 24 steps per span.

## Night

- **West glass:** the upper clear glass and the centre glass at 0.60, neutral. The light shield at 0.20, brighter in its glass bands. Shopfronts at 0.75, warm.
- **Clerestory:** 0.60, neutral, along its whole length. From the tower this glowing wave **is** the building at night, so its bars must stay dark and its top edge crisp.
- **Ovals:** 0.30, neutral. **Strip skylights:** 0.20.
- **Roof underside** outside the west glass and at both trellises: 0.06 of its own colour, fading out within 8 m of the glass.
- **Office ribbon windows:** about 40 percent lit in runs, cool, at 0.50. **Station screens:** 0.60, cool. **Connector windows:** 0.40, cool.
- **Dark:** solar, cores, terrace, trusses, lettering (it reads as a silhouette against the centre glass).

## Views

Each still is set beside its image. File names are the local copies in `.tmp/scenery-refs/ksfo/`; links and dates are in the dossier's references.

| View | Camera | Compare with |
|---|---|---|
| 1. From the tower's cab, day and night | u 108, v 473, 63.5 m high, at 60 and 15 degrees | No photo exists. Judge against the lidar heights, `itb_cross.png` and `itb_long.png` |
| 2. Plan from above | straight down | aerial of 19 March 2026, `esri_itb.jpg`; lidar, `itb_h.png` |
| 3. West front, whole | high, from the north-west | Webcor, uploaded about June 2026, `w2c.jpg`; ignore the scaffolding |
| 4. Across the roof | on the wing, 3 m above it, looking along u to the ovals | Webcor, uploaded about June 2026, `w5.jpg` |
| 5. Along the west front | at the kerb, looking along the building | 10 August 2017, `cm0.jpg`: trusses and columns only; the roof has changed |
| 6. Trellis end from the slot | on the guideway | September 2017, `n3.jpg`: trellis, end glass and white boxes |
| 7. North slot from the east | on the guideway at v 74, looking west | `g0.jpg`, undated here: office corner, station roof, white panels |
| 8. Across the field | 3 km on bearing 72.8 | outline only |

## UNCONFIRMED, and what to build meanwhile

| Item | Build |
|---|---|
| **The office block's east wall.** No reference shows it whole; `g0.jpg` shows only its north corner: blank white panels over a dark window strip at terrace level | That strip along the full length, and two more ribbon windows 1.5 m high at 23.5 and 27.5 m, stopping 8 m short of each corner. Keep them in their own object, so they can be changed alone |
| The terrace wall's windows and the recess below | One ribbon window 1.5 m high at 14 m; recess as above |
| Roof and front work finished | Finished: no scaffolding |
| Both trellis ends alike after the work | Alike, open. The aerial shows the north one glassy and the south one pale; do not copy that |
| Colour lighting on the front | Off; neutral white |
| Obstruction lights | None |
| North connector still standing | Standing, as its own object so it can be dropped |
| Courtyard 4 Connector's progress | Nothing built |
| Column width and casing height | 2.0 m and 29 m, checked against `cm0.jpg` |

## Questions for the owner

None. The east wall needs a photo, not a decision: any dated view from the central garage, the AirTrain or the tower side would settle it.
