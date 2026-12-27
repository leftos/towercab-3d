# Brief: KSJC Terminal B with its concourse

Issue TC3D-663 (Model KSJC: Terminal B with its concourse). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Terminal B" chapter of the KSJC dossier](../dossiers/ksjc.md#terminal-b). Read [the modelling guide](../README.md) and [the KSJC lessons](../ksjc.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, M, F, I are the dossier's. **N** is measured on the NAIP photos of 29 May 2024 and 19 May 2022. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **No number comes from Esri, Google or Bing.** Everything the dossier took from the Esri aerial was measured again on the lidar and NAIP. Both photo cameras were solved again on the lidar alone.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No lettering, logo, flag, sign, vehicle or aircraft.

| | |
|---|---|
| Script | `scripts/scenery/ksjc/terminal_b.py`, started from `scripts/scenery/ksfo/international_terminal.py` (a roof as a curve, cut at stations, with underside and edges) |
| Helpers in `scripts/scenery/common/` | `mesh.py` (`Solid`, `strip`, `extrude`, `box`, `pillar`, `tube`), `textures.py`, `glb.py` (`export`), `measure.py` (`standard`, `Probe`, `hidden_levels`), `views.py` (`photo`, `still`, `at`), `manifest.py` (`install`) |
| Output in `scenery/KSJC/` | `terminal-b.glb`, and a new `card.webp` |
| Origin | 37.365727, -121.925976: on the apron, u 0, v -40 |
| Blender +X is **u**, bearing | 138.85, toward the interim gates |
| Blender +Y is **v**, bearing | 48.85, toward the street |
| Manifest `rotation`, and the axis for `views.at` | 138.85 |
| Height 0 | 13.7 m elevation, the apron at the front wall at u 0 (L) |
| Skirt | 5 m, to -5.0, on every wall, post and foot that meets the ground |

# One rule for every point: the tilt

The ground and every roof climb evenly toward the south-east, 0.305 m in 100 m (L: ridge, low roof, crown, interim roofs and apron all fit it within 0.1 m). **All heights below, called h, are given without that climb.** One function places every point:

`place(u, v, h) = (u, v + 40, h + 0.00305 u)`

- Upright edges stay upright. Normals of level roofs may stay straight up: the climb is 0.17 degrees.
- The 40 moves the origin out of the building. u and v are the dossier's: v 0 is the ridge. Every test and camera uses u, v too. **Cameras take the 40, never the climb.**

# Rulings

| Point | Ruling and reason |
|---|---|
| Interim gates 29 to 36 | **Part of this model,** behind one constant `INTERIM_GATES = True`. They stood in NAIP of May 2024 and in the photo of August 2025, and shops there were in use in August 2026. OSM has them in one outline with the terminal, so leaving them out leaves a hole of 370 m |
| Origin outside the footprint | **On the apron, not in the middle.** With terrain flattening off, the app's ground has a pit under the building: 7.5 m elevation at u 0, v 0 and 8.4 at u 171, against 13.7 in front of the wall. A model placed there would sink 6 m |
| Moving jet bridges | **Not built** (look guide, section 5). The fixed stubs are |
| Masts on the stubs and on the interim roof | **Built:** they stand on the building and are part of its outline |
| Tall lot lights and bus shelters across the road, the approach road's ramp | Not built: not on the building |
| Veil and end overhangs of the hall | **Closed skins.** The real ones are perforated metal; the holes fall under the look guide's exception |
| Street sheets | **Four long sheets,** from the lidar's profiles. The cab never sees them |
| Obstruction lights | **None:** the FAA obstacle file has no record for this building |

# What a controller and a pilot notice

The cab's eye is at u 175.0, v -861.3, 26.3 m above this model's zero with flattening on (40.40 m elevation against drawn ground of 14.07 at the origin). The whole building lies below the horizon.

| Part | Distance | Bearing |
|---|---|---|
| Raised band, front | 844 m | 50 |
| Last stub, u 259 | 836 m | 55 |
| Interim gates, middle | 864 m | 64 |
| Interim gates, south end | 953 m | 78 |
| Link, north end | 965 m | 20 |

At 845 m one metre is 2 pixels at 60 degrees and 8.7 at 15. In order:

1. A white slope 520 m long that steepens to a sharp ridge, with pairs of dark ticks every 18.3 m.
2. Two groups of teal bays: five in the concourse, three at the south end.
3. The raised band, the one break in the ridge line.
4. Level stripes under the slope: pale lip, dark gap, pale low roof, dark glass, cream wall.
5. Twelve cream stubs, each with a thin mast; dark open bays between them.
6. The long low interim gates with four raised boxes.

## Six things that must be right

1. **The slope is a hollow curve,** nearly flat at the foot and 47 degrees at the ridge. Never a straight pitch.
2. **A true dark gap** between the lip and the low roof.
3. **The band is one smooth wave.** It lies under the slope beside it from v -11 to 1, and over the hall from v 3 on.
4. **Each tick is a pair** with a pale bar between.
5. **The teal is quiet:** the strongest colour here, and still under C* 17 on screen.
6. **The climb.** Without it the south end is 1.9 m too low.

# Parts and sizes

## Plan

| Part | u | v | Basis |
|---|---|---|---|
| Link to the international building | -293.0 to -261.0 | -17.3 to -3.2 | L |
| Concourse | -261.0 to 100.7 | -18.2 to 14.3 | L |
| Hall | 100.7 to 261.4 (street roof to 266.0) | -18.2 to 36.0 | L |
| Raised band | see its table | -18.2 to 37.6 | L |
| Interim gates | 261.4 to 636.6 | -27.7 to -0.4 | L |

The street of bay lines is **B(k) = 60.3 + 18.29 k**, k -17 to 11 (L, N).

## Front slope and trough, u -261.0 to 261.4 (not across the band)

All L, median of many bays, 0.05 m.

| v | -12.4 | -12.0 | -11.6 | -11.0 | -10 | -9 | -8 | -7 | -6 | -5 |
|---|---|---|---|---|---|---|---|---|---|---|
| h | 11.90 | 12.40 | 12.90 | 13.39 | 13.60 | 13.74 | 13.95 | 14.23 | 14.61 | 15.08 |

| v | -4 | -3 | -2 | -1 | -0.5 | **0** | 0.5 | 1.0 | 1.5 | 2.0 | 3.0 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| h | 15.67 | 16.39 | 17.25 | 18.31 | 18.90 | **19.03** | 18.87 | 18.60 | 18.18 | 17.72 | 17.17 |

- Smooth across v from -11.0 to -0.5, hard edges at -11.0 and at the ridge.
- **Lip:** the first three points are its face, in `metal`; a sloped underside runs from (-12.4, 11.90) back to (-11.2, 11.80).
- **Trough roof:** h 17.15, v 3.0 to 9.5, with a raised ledge of 17.95 from v 7.4 to 9.2 on the concourse. Two open wells, v 3.2 to 7.3: u -220 to -96 and u -56 to 44. Give each a `dark_gap` floor at h 14.0 falling 0.1 m to its middle, no plant (S; the real floor lies at 10.8 to 11.8). The ridge hides it from the cab.
- **Hall trough boxes,** v 5.1 to 8.4, top h 18.7, 2.6 m long (L), middles u 105, 113, 122.5, 151.5, 161.5, 170.5, 179, 211.5, 219.5, 235, 251; one of 6 m at 228. `metal`.

## Skylights

- **Ticks** at every bay line, k -17 to 7, except where glazed bays or the band take their place: two strips 1.35 m wide, middles 1.6 m either side of B(k), v -9.0 to -0.7 (N, L). One more single strip at u -258.5 (N). On the first line of a glazed group only the outer strip is drawn, k -6 and -1; on k 7 only the north one.
- **Glazed bays:** full width between pale bars, from B(k) + 0.85 to B(k+1) - 0.85, v -9.0 to -0.7. Five from k -6 to -2, three from k 8 to 10 (N, both years).
- Strips and bays are cells of the slope, flush, in `skylight`; a pane grid of 1.5 m along u and 1.2 m along v in the image (S).

## Low roof, blade and front wall

| Part | v | h | Basis |
|---|---|---|---|
| Low roof | -18.2 to -11.2 | 9.97 at the edge, 10.05 at -16, 10.20 at -14, 10.33 at -11.2 | L |
| Its fascia | -18.2 | 9.97 down to 9.10, upright, then a soffit rising 0.1 m to the glass | L top; M foot, 0.2 m |
| **Dark gap** | wall at -11.2 | 10.33 to 11.80, `dark_gap` | L |
| **Sun blade** | -18.9 to -17.1 | Closed plate 0.15 m thick, outer edge h 8.05, inner edge 8.60 | L |
| Glass ribbon | -17.0 | 5.30 to 9.15; teal band under it, 4.90 to 5.30 | M; L foot |
| Wall | -17.2 | Ground to 4.90, with a ledge 0.2 m deep on top | L |

- **Mullions** every 1.5 m (M: a period of 1.50 m in the 2015 photo), 0.08 m wide, in the image.
- **Two pale uprights** cross the ribbon at u -49.4 and 96.9, 1.2 m wide, `metal` (M).
- **Open baggage bays,** `dark_gap`: u -67.4 to 59.9, head h 3.3; and u 198.5 to 260.8, head h 2.6 (M). Piers 0.8 m wide on the lines 60.3 + 9.145 n. Recess 1.5 m deep (S) with a floor at 0.30 m falling outward, its front running down as the skirt, and a soffit rising inward.
- **Louvres** over them and on to u 175: 4.8 by 0.45 m, h 3.45 to 3.90, middles at 64.87 + 9.145 n for u over -56, `dark_gap`, flush cells (M). None over the hall's bays.
- **Low windows,** h 1.3 to 2.6: u -213.2 to -205.7, -194.3 to -187.6, -157.2 to -151.2, -111.7 to -107.5 (M). Door u 181.3 to 184.2, h 0 to 2.6, flush, `grey_panel`.

## Stubs and masts

- **Twelve stubs,** middles u -243.97, -216.58, -161.73, -116.01, -70.28, -24.52, 30.3, 76.06, 121.74, 167.2, 213.0, 259.0 (L; the last three to 0.3 m). Each 4.2 m wide, v -30.45 to -17.0.
- Roof h 8.70 at v -20, 8.52 at -26, 8.75 at -30.45 (L). The north one is 0.5 m lower. Underside 4.4 m (M, 0.4 m), closed.
- Two round posts under each, 0.6 m, at v -29.0 and u -1.4 and 1.4 from the middle (S). **Service landing** beside its end: u -3.7 to 0.6, v -34.0 to -30.45, top h 5.15, 0.4 m thick, on four posts 0.15 m (L; posts S). Stairs left out.
- **Mast** on each: v -29.9, foot on the roof, 0.25 m thick, top h 18.35 (L), with one crossbar 3.6 m long along u and 0.35 m square at its top.

## Hall, street side of the trough, u 101.0 to 266.0

| v | 10.75 | 12 | 14 | **16.5** | 19 | 21 | 23 | 25 | 27 | 29 | 31 | 32 | 33 | 34 | 35 | 35.5 | 35.9 | 36.0 | 35.5 | 35.0 | 34.8 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| h | 18.54 | 18.93 | 19.19 | **19.29** | 19.16 | 18.88 | 18.43 | 17.82 | 17.02 | 16.02 | 14.78 | 14.19 | 13.51 | 12.42 | 10.90 | 9.5 | 8.0 | 6.5 | 4.0 | 2.0 | 0 |

- All L; the last three from few returns, 0.2 m. `roof_white` to v 32, `veil` from there on: a joint shows there in the lidar.
- An upright step from the trough roof, 17.15 up to 18.54, at v 10.7.
- **Skin 0.6 m thick** (S), its underside in `grey_panel` shaded 0.80.
- **Ends curve in plan** (L). North: u 101.0 up to v 21, 100.6 at 27, 100.1 at 31, 99.5 at 35. South: 266.0, 265.6, 265.1 and 264.5 at the same v.

**The veil's lower edge** rises from a foot in the north to an arch in the south, on each of the three parts (L):

| North hall | u | 100.7 to 104.5 | 106 | 114 | 118 | 122 | 126 | 130 | 134 | 138 | 142 | 146 | 150 | 154 | 160 | 166 | to 183 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| | h | 0 | 5.0 | 5.6 | 6.4 | 7.4 | 8.0 | 8.7 | 9.3 | 10.0 | 10.5 | 10.9 | 11.4 | 11.8 | 12.1 | 12.3 | 12.4 |

| South hall | u | 211 to 215 | 216.5 | 222 | 226 | 230 | 234 | 238 | 242 | 246 | 250 | 254 | 258 | 264.5 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| | h | 0 | 5.0 | 5.6 | 6.4 | 7.2 | 8.1 | 9.0 | 9.8 | 10.5 | 11.0 | 11.3 | 11.4 | 11.6 |

| Band | u | 176 to 180 | 182 | 186 | 190 | 194 | 198 | 202 | 206 | 210.5 |
|---|---|---|---|---|---|---|---|---|---|---|
| | h | 0 | 6.0 | 6.6 | 7.8 | 9.0 | 10.2 | 10.8 | 11.1 | 11.2 |

- Cut the skin along these edges with a rim 0.35 m deep in `veil` (S).

**Glass behind the veil:** foot v 30.9 at the ground, head v 32.0 at h 13.5 on the hall; foot 33.9, head 34.5 at h 15.2 on the band (L at the canopies' inner ends; M in the architect's section). `hall_glass`, bars 2.4 m apart along u and 1.9 m in height, in the image (F).

**End walls** (L, M):

| Wall | Build |
|---|---|
| South, u 261.5 | `wall_cream` from v -17.2 to 10.87, under the slope's own curve as far as the ridge, then in one straight line from h 18.95 at v 0.4 down to 18.15 at the glass, v 10.87 (M, photo of 2015: the edge meets it within 1 pixel at the glass and lies 1 to 2 pixels under it at v 0.4). The trough roof behind it stays at 17.15. One dark slot, v -4.9 to -3.9, h 4.9 to 12.3. From v 10.9 to 31, glass to the underside of the roof |
| North, u 103.6 | Glass from v 14.5 to 31; `grey_panel` from there back to the concourse |
| Concourse, north, u -261.0 | `metal` under the curve |

## Raised band

| v | -18.2 | -16 | -14 | -12 | -10 | -8 | -6 | -4 | -2 | 0 | 2 | 4 | 6 | 8 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| h | 10.45 | 10.57 | 10.77 | 11.13 | 11.67 | 12.40 | 13.34 | 14.54 | 15.92 | 17.15 | 18.21 | 19.10 | 19.81 | 20.40 | 20.85 |

| v | 12 | 14 | **16** | 18 | 20 | 22 | 24 | 26 | 28 | 30 | 32 | 34 | 36 | 37 | 37.4 | 37.6 | 37.1 | 36.5 | 35.4 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| h | 21.18 | 21.37 | **21.44** | 21.38 | 21.19 | 20.85 | 20.36 | 19.72 | 18.91 | 17.90 | 16.71 | 15.43 | 13.12 | 10.87 | 9.0 | 7.0 | 5.0 | 3.0 | 0 |

| v | -17 | -14 to 2 | 4 to 10 | 13 to 19 | 25 | 28 | 31 to 34 | 37 |
|---|---|---|---|---|---|---|---|---|
| North edge, u | 187.5 | 188.0 | 186.5 | 185.5 | 185.0 | 184.5 | 183.3 | 181.5 |
| South edge, u | 207.0 | 206.5 | 208.0 | 208.5 | 209.0 | 209.5 | 210.3 | 210.5 |

- All L. `roof_white` to v 32, `veil` after. Skin 1.1 m thick at the sides (F), closing down onto its neighbours.
- **Where it stands over the hall,** v 4 to 31, a strip of `hall_glass` 0.9 m high lies under its rim on both sides, set back 0.6 m (F, night photos).
- **Where it lies lower,** v -11 to 1, the slope's cut ends beside it are closed upright faces in `metal`.

## Street side of the concourse

The cab sees none of it. Plain faces; budget last.

| h | 18.6 | 18.3 | 17.3 | 16.3 | 15.3 | 14.3 | 13.3 | 12.3 | 11.3 | 10.3 | 9.3 | 8.3 | 7.3 | 6.7 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Sheets at u -222 to -50 | 10.5 | 11.0 | 11.6 | 12.1 | 12.5 | 12.9 | 13.15 | 13.35 | 13.5 | 13.6 | 13.7 | 14.0 | 14.25 | 14.3 |
| Sheet at u -50 to 52 | 10.4 | 10.9 | 11.4 | 11.9 | 12.35 | 12.75 | 13.0 | 13.2 | 13.4 | 13.5 | 13.8 | 14.4 | 14.7 | 14.7 |

- The numbers are v (L, 0.05 m). North of u -222, up to -266: 1.0 m further out at every height down to h 15, then 14.3 down to h 12, where the sheet ends. From u 52 to 100.7: the second row, but upright at v 13.6 from h 10 down to 6.7.
- Neighbouring sheets overlap by 0.5 m along u, the northern one 0.15 m outside. `sheet`, joints every 3.05 m along u and 1.0 m in height (F).
- Behind and below them a wall at v 13.4, `grey_panel` shaded to `#3F403F`, to the ground.
- **Three low blocks** before it, same dark grey, roofs h 3.45: u -260.8 to -246.3, -49.5 to -36.6 and 64.4 to 93.8, v out to 21.3 (L).
- **Entrance canopies** (L): u 114.5 to 174.2, v 31.2 to 39.35; u 186.2 to 209.8, v 34.4 to 40.95; u 224.2 to 262.6, v 31.2 to 39.4. Top h 4.65 at the inner edge rising to 4.95. 0.35 m thick, posts 0.30 m every 9.145 m at v 36.5 (S).

## Link

Flat roof h 9.40 in the middle, 9.45 at v -16 and 9.80 at v -4 (L). One box, u -292 to -283, v -11.5 to -8.5, top h 11.8 (L). `wall_cream`, with the ribbon carried on at the same heights (F). It ends square against the international building, which OSM draws and which stays.

## Interim gates

All L but where marked.

| Part | u | v | Roof h |
|---|---|---|---|
| Corner | 261.6 to 276.5 | -27.4 to -0.4 | 8.85 |
| Raised corridor | 276.5 to 371.0 | -27.4 to -18.6 to u 314; -26.5 to -18.6 beyond | 8.85 |
| Lower link | 371.0 to 399.5 | -27.7 to -21.7 | 7.40 |
| Its street half | 371.0 to 399.5 | -21.7 to -18.4 | 5.20 |
| Long corridor | 399.5 to 636.6 | -27.7 to -18.4 | 5.25 |
| Four raised boxes | 416.2 to 426.4, 461.9 to 472.2, 507.6 to 517.9, 553.4 to 563.6 | -26.1 to -18.45 | 7.42 |
| Four low blocks, street side | 472.5 to 481.8, 481.9 to 491.0, 491.1 to 498.2, 518.2 to 526.0 | -17.9 to -10.3 | 4.10 |
| Fifth low block | 527.3 to 534.8 | -18.0 to -14.6 | 4.15 |
| Two short stubs | middles 304.5 and 357.8, 4.2 m wide | -30.4 to the wall | 8.75 |
| Two screens on the street edge | 360.8 to 371.0; 599.2 to 609.2 | -19.2 to -18.4 | 10.15; 8.05 |
| Roof units, 2.6 m long | middles 432, 450, 477.5, 502, 541.5, 569, 596.5, 630 | -24.8 to -21.8 | 6.7 |

- Rims 0.2 m over the roofs, `roof_white` inside. Level decks fall 0.05 m to their middle.
- **Walls:** ribbed metal in broad light and dark fields (P, the architect's release of December 2018): dark `grey_panel` to h 2.6, light `metal` above (split S). **The high windows are on the street side** (P), h 3.9 to 4.7 on the long corridor and 7.2 to 8.2 on the raised one (S). The airside is plain but for one dark door, 2.0 by 2.4 m, at each jet bridge: u 418, 463, 509, 559, 605 (L place, S size).
- Masts at v -27.5, u 304.5 and 358 (v -29.4), 418, 463, 508.4, 553.7, 599.7: tops h 18.2, 18.0, then 17.8 to 17.6 (L), each as on the stubs.
- The covered walk beyond u 636.6 is left out: an open ramp under a jet bridge.

# Footprint, neighbours and OSM ids

- **Hide way/95002414 and nothing else.** It covers link, concourse, hall, stubs and all interim gates in one outline (seen drawn in the app on this branch). The model covers it but for an entrance notch at u 261 to 276, v -0.4 to 10, which is open ground in the lidar.
- **Stay drawn:** the international building, way/95002423, from u -293; the plant block, way/95002422; the garage, way/189013556.

Entry in `scenery/KSJC/manifest.json`, written by `common/manifest.py`. The tower's entry and `cameraPosition` stay as they are. **The airport's `version` goes from 1.0.0 to 1.1.0:** a new building raises the middle number.

```json
{
  "id": "terminal-b",
  "modelFile": "terminal-b.glb",
  "scale": 1,
  "position": { "lat": 37.365727, "lon": -121.925976, "height": 0, "rotation": 138.85 },
  "replaces": ["way/95002414"]
}
```

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All curves, lip, gap, low roof, blade, bays with piers, stubs, masts, band, veil edges, ends, sheets, canopies, interim masses and rims; strips, louvres and doors as flush cells |
| **Image** | Mullions, pane grids, panel joints, ribs |
| **Left out** | Moving bridges, stairs, rails, plant in the wells, ladders, vents, hoses, signs, trees, planters, fences, vehicles, everything inside |

# Materials

Twelve, the guide's limit. All opaque and single-sided; metallic 0 but for `sheet`.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `roof_white` | Slope, trough, hall, band, interim roofs | `#E8E6E2` | 0.90 | 1 |
| `metal` | Lip, low roof, fascia, blade, uprights, light interim walls | `#C3C5C6` | 0.85 | 1 |
| `veil` | Hall and band from v 32 | `#D9DAD8` | 0.55 | 1 |
| `sheet` | Street sheets | `#C3C5C6`, metallic 1 | 0.45 | 1 |
| `skylight` | Ticks and glazed bays | `#648A83`, bars `#8FA39F`; the ticks shaded to `#647674` | 0.35 | 2 |
| `ribbon_glass` | Front ribbon, low windows, interim windows | `#14191C` foot to `#2A3338` head; teal band `#4F6B66` | 0.15 | 2.3 |
| `hall_glass` | Hall front and ends, band's strips | `#1E3034` to `#2A3338` | 0.12 | 5.5 |
| `wall_cream` | Front wall, stubs, south wall, link | `#C9C5BC` | 0.88 | 1 |
| `grey_panel` | Undersides, dark interim walls, street wall, doors | `#8F9498` | 0.60 | 1 |
| `dark_gap` | Gap, bays, louvres, wells | `#3A3C3E` | 0.90 | 1 |
| `canopy_under` | Underside of the entrance canopies | `#E4E5E3` | 0.70 | 1 |
| `steel` | Masts, posts, landings | `#7F858A` | 0.55 | 1 |

**Where the colours come from:** the 2015 photo is in clear sun and near neutral (white slope C* 1.6), the 2025 one overcast. Brightness is given against the white slope in the same photo.

| Part | 2015, sun | 2025, overcast | Taken |
|---|---|---|---|
| Glazed bays | `#548482`, C* 17, 0.24 | `#6F8A93`, C* 11, 0.31 | 0.29, C* about 14. The dossier's `#6B8A86` is a little too pale and grey |
| Low roof | `#B7C0BD`, 0.62 | 0.67 | 0.70 |
| Front wall | `#C8C6BA`, 0.67 to 0.72 | 0.41, in shade | 0.71 |
| Dark gap | 0.12 | 0.08 | Guide's dark gap |

- NAIP's whites are at their limit, so it gives places, not colours.
- **Worked out for the app, sun, factor 0.58:** `roof_white` L* 72, `metal` 62, `wall_cream` 62, `skylight` 43 before its reflection. Judge colour in the app only and change only the base that misses.
- Contact darkening as in the guide's section 8. White panels vary by 1.5 L* at most in vertex colour, by whole bays.

**Images:** five, drawn by the script, none over 1024 px: ribbon and hall glass, colour and glow; skylight grid; panel tile with ribs, colour and relief. Small parts take one plain spot. Tangents wherever there is relief.

# Night

Emissive means lit after dusk; values are linear. Two night photos published in 2011 show the street side. **No airside night photo was found: those levels are S.**

| Part | Level and tone |
|---|---|
| Hall glass, front and ends | 0.60 warm, head 1.0 to sill 0.65, all lit; bars 0 (F) |
| Band's strips | 0.45 warm (F) |
| `canopy_under` | 0.75 neutral, factor (0.750, 0.630, 0.480) (F) |
| Front ribbon | 0.45 neutral, 85 percent lit in runs of whole bays |
| Teal band, bars | 0 |
| `skylight` | 0.07 neutral, one even factor (0.072, 0.068, 0.062) |
| Interim high windows | 0.35 cool |
| Baggage bays, low windows, masts, everything else | 0 |

- **Mast lamps stay dark.** They light the apron, not themselves, and their replacement is due from late 2026.
- By day nothing glows. The still at noon proves it.

# Building and judging

## Traps to expect

- **Hidden level faces.** The low roof runs 1 m under the lip to the gap's wall: keep its fall outward. Trough and interim roofs lie behind rims: fall to the middle. Name in `LEVELS_LEFT` only what a still has cleared.
- **Thin stripes at 850 m.** Blade, gap and lip are 1 to 3 pixels high. If they crawl when the camera moves 0.5 m, bring their tones closer; never drop the gap.
- **Bay lines and band edges cut one surface.** Give all pieces of the slope the same list of u and v cuts, so no crack opens.
- **The mesh is 930 m long.** Test joints in float32, as the GLB stores them.
- `measure.flicker` compares all pairs: sort by bounding box first.

## Budget

Slope, trough and ticks 6,000 triangles; hall, band and veil 9,000; front wall, bays and louvres 4,000; stubs and masts 5,000; street side 4,000; interim gates 3,000. **Aim for 31,000; the limit is 150,000. The GLB stays under 5 MB, aim 2.**

## Stages

| Stage | Build | Judged on |
|---|---|---|
| 1. Masses | All roofs, walls, band, stubs, interim. One grey. Manifest entry | Stills 1, 2, 4, 5; tests 3 to 9 |
| 2. Front | Gap, blade, bays, louvres, ticks, masts | Stills 1 to 4 |
| 3. Street side and ends | Veil edges, glass, canopies, sheets, interim walls | Stills 6, 7, 8 |
| 4. Materials and night | Images, colours, glow | All stills |
| 5. In the app | Install, ground check, colours, card | "In the app" |

## Stills

Cameras in u, v and metres above zero. **Solved** ones go into `views.photo`: yaw anticlockwise from +u. The photos are fetched from their links; nothing of them is committed.

| Still | Camera | Compare with |
|---|---|---|
| **1. From the south-west, sun** | Solved, 1.2 px: eye 509.2, -647.2, 74.2; yaw 126.04, pitch -2.61, roll -0.82; focal 4019 px on 2776 by 1695; crop 330, 880, 2776, 1170 | [27 March 2015](https://commons.wikimedia.org/wiki/File:San_Jose_CA_airport_terminal_photo_Don_Ramey_Logan.jpg), new to this dossier. **The main view.** Check: mast tops on pixels 584, 929; 1458, 960; 2389, 992. The interim gates are newer |
| **2. From a departing aircraft** | Solved, 1.3 px: eye -103.9, -306.8, 35.5; yaw 85.13, pitch -4.67, roll 0.85; focal 1048 px on 1352 by 1013; crop 0, 455, 1352, 570 | [19 January 2025](https://commons.wikimedia.org/wiki/File:SJC_Terminal_B_(January_2025).jpg). Check: mast tops on 142, 483; 712, 486; 1232, 490 |
| **3. From the cab, day, dusk and night** | Eye 175.0, -861.3, 26.3; aimed at 170, 0, 8; 60 and 15 degrees wide; 15 wide aimed at -20 and at 480 too | The order above |
| 4. Same field | 300 m and 1 km on bearing 229 from u 200, v 0; 5 m and 40 m high | Stripes, ticks, no crawl |
| 5. Plan | Straight down, three of 330 m, middles u -130, 170, 470 | NAIP 2024 and 2022 |
| 6. Hall from the street, dusk | Eye 330, 95, 6; aimed at 200, 25, 9; 60 degrees | [ArchDaily](https://www.archdaily.com/159529/norman-y-mineta-san-jose-international-airport-terminal-b-fentress-architects), view from the south |
| 7. Street side, north | Eye -330, 60, 3; aimed at -180, 12, 9; 60 degrees | [11 September 2012](https://commons.wikimedia.org/wiki/File:San_Jose_International_Airport_-_Terminal_B.jpg) |
| 8. Close, front | Eye 235, -70, 12; aimed at 215, -10, 10; 60 degrees; and the same at u 470 | Lip, gap, blade, bays; interim walls |
| 9. Across the field | 3 km on bearing 229, 10 m high, as a silhouette | Long ridge, one raised band |
| **10. The card picture** | Eye 120, -1010, 48; aimed at 190, -400, 18; 40 degrees wide; 13:00, no clouds; scaled from 1920 by 1080 to 640 by 360, WebP, at most 150 KB | Tower at the right, terminal behind. Replaces the present card |

**For the owner, from the app:** stills 3 by day, dusk and night, 1, 4 at 300 m, 6 and 10.

## Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 150,000) and `hidden_levels`. "Near" is within 0.10 m; M and F parts within 0.25 m, S parts as built. Heights are h: add the climb.

1. Triangles at most 150,000; GLB at most 5 MB; at most 6 images and 12 materials; largest side 1024 px.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents: 0 of each.
3. Extent: u -293.0 to 636.6, v -34.0 to 40.95, lowest point 5.0 m under the ground.
4. Rays down at u 10 and v -11, -8, -5, -2, 0: 13.39, 13.95, 15.08, 17.25, 19.03.
5. **The climb:** ridge at u -250 and 250 differ by 1.525 m, within 0.03.
6. Hall at u 140 and v 12, 16.5, 25, 31: 18.93, 19.29, 17.82, 14.78.
7. Band at u 197 and v -14, -6, 2, 16, 30: 10.77, 13.34, 18.21, 21.44, 17.90.
8. Low roof 10.05 at v -16; level rays along +v at u 10, h 11.2 meet `dark_gap` at v -11.2.
9. Interim roofs at u 270, 340, 385, 450, 512, 600, v -24: 8.85, 8.85, 7.40, 5.25, 7.42, 5.25.
10. Rays along +v at u 100 and h 2, 7 and 9.5 meet `wall_cream` at -17.2, `ribbon_glass` at -17.0, `metal` at -18.2.
11. `skylight` along u at v -5, u -262 to 262: 40 narrow runs, 8 wide ones of 16.6 m.
12. Stubs 12, interim stubs 2, masts 19; open bays 14 and 7; veil's lowest edge at u 150 is 11.4 and at u 250 11.0.
13. No two faces in one plane within 0.02 m, or 0.05 m on faces wider than 20 m.
14. Glow: none on `roof_white`, `metal`, `veil`, `sheet`, `wall_cream`, `dark_gap`, `steel`; `skylight` (0.072, 0.068, 0.062). Reflection: `ribbon_glass` 2.3, `hall_glass` 5.5, `skylight` 2.
15. `manifest.json` after both scripts install, in either order: `tower` and `terminal-b`, version 1.1.0, `cameraPosition` unchanged.
16. **Two gates are proved by breaking them:** set the climb to 0 and drop one tick. 5 and 11 must fail.

If a count in 11 or 12 disagrees with the tables above, the tables win: report the count and correct the gate.

## Calibration: measured once and recorded

17. Stills 1 and 2 over their photos: ridge, lip, low roof, ticks and masts, expected within 3 pixels. Record the misses.
18. Triangles by part, build time, GLB size.
19. In the app, sun: `roof_white` at most 8 L* over the lightest OSM wall and never over 80; glazed bays C* at most 17; `wall_cream` L* 55 to 68.
20. Ribbon from the cab at noon L* 14.5 to 45; at night no brighter than lit OSM windows, unlit white roofs under L* 17, glazed bays under L* 30.
21. **Movement:** from the cab at 15 degrees, stills 0.5 m and 1 m apart. Note any stripe or tick that crawls.

## In the app

22. **Ground first, and a gate.** Measured on this branch for this brief, metres elevation:

| Point u, v | Flattening on | Flattening off |
|---|---|---|
| -290, -19 | 13.22 | 12.73 to 12.91 |
| -100, -19 | 13.77 | 12.72 to 12.93 |
| 0, -19 | 14.07 | 13.70 |
| 200, -19 | 14.68 | 13.79 |
| 370, -30 | 15.19 | 14.94 |
| 630, -30 | 15.85 | 15.86 |
| 0, -60 | 14.07 | 13.46 |
| **0, -40, the origin** | 14.07 (not read; from u 0 at v -19 and -60) | **13.57** |
| 400, -40 | 15.27 (read at v -10) | 15.02 |

- **One load did not flatten:** a later run with the setting on gave the figures of the right column. So read several points, and trust a load only when u 0, v 0 lies near 14.07 and not in the pit.
- With flattening on, that is the model's own climb within 0.13 m, 0.37 m over the real ground throughout, and `height` stays 0. Measure the origin again after installing: 14.07 within 0.10 with it on. With it off the model must stand within 0.5 m of the apron at u 0; the skirt covers the pits elsewhere. A larger miss is reported before any height is changed.

23. Order: cab at noon, sun under 10 degrees, dusk, night with darkening on and off; 40 m, 300 m, 1 km, 3 km on bearing 229; straight down with the model off and on. OSM buildings in frame.
24. Ground line all round with flattening on and off: no gap, nothing floating.
25. The OSM building does not show. The link meets the international building without a slit.
26. The tower still passes its own view from the cab, since the airport is published as one.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Interim gates: wall colours, height of the split and the windows | Dark below, light above, windows on the street side |
| Everything lit on the airside | Ribbon 0.45, skylights 0.07 |
| Depth of the baggage bays; posts under stubs and canopies | As given |
| Street sheets: where they part | Four, from the lidar's change of profile |
| Pane grids of skylights and hall glass | 1.5 by 1.2 m; 2.4 by 1.9 m |
| State after August 2026 | As described; look for newer footage before release |

Nothing here stops the build. When the interim gates go, `INTERIM_GATES` is set to False, the south wall is already closed behind them, and the version is raised again.
