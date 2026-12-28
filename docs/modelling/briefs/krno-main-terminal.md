# Brief: KRNO main terminal

Issue TC3D-691 (Model KRNO: main terminal). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Terminal" chapter of the KRNO dossier](../dossiers/krno.md#terminal). Read [the modelling guide](../README.md) and [the KRNO lessons](../krno.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was cut again from the 2023 lidar for this brief. **M** comes from the landing film of 8 September 2026, four of whose frames were solved together, lens distortion included (1 to 2 pixels, about 0.4 m, at the front).
- No number comes from Esri, Google or Bing. Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No lettering, logo, sign, vehicle or aircraft. The words on the bridge are 0.3 m high and face away from the field: left out.

| | |
|---|---|
| Script | `scripts/scenery/krno/main_terminal.py`, started from `scripts/scenery/ksjc/terminal_a.py` (its frame, stills and gates) |
| Helpers in `scripts/scenery/common/` | `mesh.py` (`Solid`, `strip`, `flat`, `extrude`, `box`), `textures.py`, `glb.py` (`export`), `measure.py` (`standard`, `Probe`, `hidden_levels`), `views.py` (`photo`, `still`), `manifest.py` (`install`) |
| Output in `scenery/KRNO/` | `main-terminal.glb`. The card picture stays |
| Origin | **39.5058311, -119.7743783**: on the apron before the grey block, u 60, v 0 |
| Blender +X is **u**, bearing 90; +Y is **v**, bearing 0 | The manifest's `rotation` is 90 |
| Skirt | 5 m below zero, on every wall, column and foot that meets the ground |

# One rule for every point

**All heights below, called h, are the dossier's:** metres over 1343.9 m elevation. One function places every point and every camera:

`place(u, v, h) = (u - 60, v, h - 0.20)`

- 0.20 is the height of the real apron at the origin, so the building stands over the drawn apron as it does over the real one.
- The drawn ground, in h and with terrain flattening on, is **G(v) = 0.16 + 0.0012 v**, within 0.06 m at 27 points round the building.
- **Contact darkening starts at G(v), not at zero:** cut the wall rows at G + 0, 0.15, 0.30 and 1.40.
- **No vertex colour and no tint goes over 1.** Every material's base is the lightest colour it carries.

# Rulings

| Point | Ruling and reason |
|---|---|
| Kerb canopy | The one over the ticketing hall's kerb, v -144.7 to -10.5, is **built**: it lies in the hidden outline. Its newer run **south of v -145 is left out** (decided in the issue) |
| Concourses B and C | **Not built.** They are TC3D-692; "The joint" says where the two meet |
| New Concourse A's frame, barriers, ramps, moving jet bridges, apron masts | Not built: a building site, or moving, or on the apron |
| Garage | Stays the map's. The bridge ends in it |
| Obstruction lights | None. The red lamps in the night frames stand on the apron's masts |
| Lift tower's glow | **White.** It changes colour: violet on 7 May 2024, white and blue in the two undated photos of the finished hall. White is the one that adds no accent |

# What a controller and a pilot notice

The cab's eye is at u 1051.1, v -720.4, h 53.2. Grey block: 1,230 m, bearing 306, 2.1 degrees down. Northern link: 1,290 m, 309. Southern link: 1,195 m, 302. Pyramids: 1,340 m, 307. At 1,230 m one metre is 1.35 pixels at 60 degrees and 5.9 at 15.

The cab's own corner bar hides bearings 297.5 to 299.8, so most of the low south block. Concourse B stands before the southern link.

It reads as a long low line of tan and white with a **taller pale-grey block in the middle, ten big dark windows in a row, open and black at its foot**. Behind it lie bright roofs and a row of small green pyramids. The kerb side is seen only by a camera flown there.

## Ten things that must be right

1. **The windows are wider than the piers between them:** 7.5 m of glass, 1.75 m of grey (M).
2. The block's front **steps out twice toward its middle**, 1.5 m each time, and each step falls between two windows.
3. The block stands on columns; behind them it is dark, but for two pairs of slanting braces and one closed pale bay.
4. Grey covers only the block's front part. **Its back part, the links and the low south block are tan.**
5. The links' lower storey stands back under a ledge at 3.3.
6. The middle hall's roof is a field of **ten tent-like caps and a half one**, each square, curved like a saddle, never a plain pyramid.
7. The hall roofs are bright white, the caps a little darker, the block's roof cool grey.
8. The eaves slope down to a dark ribbed fascia with **pale brackets every 9.14 m**, and a second row of them on the parapet above.
9. The nine pyramids are green glass on white upstands.
10. At the concourses the tan wall runs on with no change of tone.

# Parts and sizes

A **rim** is a flat edge 0.3 m wide at the given height. The **deck** begins 0.6 m behind the outer face. It starts 0.25 to 0.37 m over the height given (0.19 on the links) and ends 0.05 m under it, 7 m farther in (4 m on the links): 2.5 to 3.4 degrees, steeper than the cab looks down. With 0.09 m in 4 m the app drew pale dashes through every tan wall. A wall is `tan` where nothing else is said.

## Grey block, front part

Outline (L): (41.7, -42.0), (44.5, -42.0), (44.5, -46.2), (51.6, -46.2), (51.6, -23.5), (53.1, -23.5), (53.1, -14.0), (54.6, -14.0), (54.6, 23.5), (53.1, 23.5), (53.1, 33.5), (51.6, 33.5), (51.6, 51.6), (41.7, 51.6).

- Rim **12.10**. The deck is one plane: 11.80 at u 54.0, falling 0.065 a metre to the west, down to 11.25 at u 45.5 and level from there. Between u 41.7 and 37.7 it runs over into the back part. Inner face of the rim in `grey_panel`.
- `grey_panel` on the east front, both ends and the three short faces of the south-west notch; upright joints every 4.7 m in the image. The west face, over the lower roofs, is tan.
- **Ten windows** (M, 0.3 m), **h 4.20 to 10.25, 7.5 m wide**, middles at v **-37.1, -28.0, -18.6, -9.5, -0.45, 8.7, 17.95, 27.55, 37.3, 46.7**. Glass 0.12 m behind the face, reveal cut as geometry. Bars, 0.08 m, in the image: five panes by three rows (S; the film shows only that they are fine).
- **Band foot at 2.90** (M). The soffit is level with it and runs back 6.0 m (S). From v -46.2 to -42.6 the grey wall goes down to the ground.
- **Columns** (M), square, 0.9 m, `tan` in its cream tint, middles 0.55 m behind the face at v -41.9, -32.6, -23.4, -14.1, -5.0, 4.15, 13.3, 22.75, 32.45, 42.0, 51.1. Those at -23.4, -14.1, 22.75 and 32.45 follow the face that stands farther back.
- **Undercroft:** back wall 6.0 m behind the front, `dark_gap`; its north end, at v 51.6, is open. Floor at G + 0.30, out to 0.3 m behind the column line, falling outward at the front **and at the open end**, each front running down as the skirt.
- **Braces** in the bays v -23.4 to -14.1 and 22.75 to 32.45 (M): two bars 0.35 m square, cream, from the columns' feet up to one point under the soffit in mid-bay, 0.4 m behind the columns.
- **Closed bay** (M, read again in both frames of the film): from v 38.2 to 42.0 a cream wall 0.6 m behind the front, ground to soffit. From v 32.9 to 38.2 only a low cream wall, top 1.30, with dark above it. A flush dark line 0.3 m wide at v 39.7, over the bay's whole height (M).
- **Middle post and low wall** in the two bays with braces (M, read again): a cream post 0.5 m square in mid-bay, and behind the braces a cream wall, top 1.30.

## Block, back part, and its collar

- Block (L): u 23.6 to 41.7, v -18.9 to 32.8, without the notch u 33.2 to 41.7, v -18.9 to -13.4. Rim 12.10, deck from 11.55 down to 11.36. All its walls tan.
- **Collar** (L), a low cool-grey roof round the foot of the block, outer face 0.3 m high or down to the roof beside it:

| Side | Plan, u; v | Height at the outer edge, at the block |
|---|---|---|
| West, ridged like the caps beside it (L, read again) | 19.8 to 23.6; -13.3 to 23.5 | 8.38 at v 14 and -4, falling 0.134 a metre to both sides; 0.045 higher at the block |
| North | 23.6 to 41.7; 32.8 to 37.5; and round the corner u 19.8 to 23.6, v 23.5 to 32.8, cut from (24.2, 37.5) to (19.8, 32.7) (L, read again) | 8.87, 9.05 |
| East strip, north | 38.0 to 41.7; 37.5 to 51.6 | 8.89, 9.01 |
| South, with the notch | 23.6 to 41.7; -23.3 to -18.9, and round the corner u 19.8 to 23.6, v -18.9 to -13.3; and the notch | 8.90, 9.00; in the notch up to 9.21 |
| East strip, south | 38.0 to 41.7; -42.0 to -19.0 | 8.89, 9.01 |

- The south side's corners are cut from (19.8, -18.9) to (23.5, -23.3) and from (33.2, -23.3) to (37.3, -19.0) (L, read again).

- **Two plant boxes** (L), `tan` in its cream tint, upright ribs left to the image: u 28.3 to 32.3 and 43.9 to 47.9, v -5.1 to 6.6, tops 15.10 and 15.40. Each has a wider cross piece, 0.7 m out on both long sides, v -3.0 to -1.0, 0.1 m lower. Platform under each, 1.1 m out on both long sides, v -5.1 to 7.4, h 12.3 to 12.5, `dark_gap`, on its own closed foot down to the deck, in the block's roof tone (live frame of 26 December 2026).
- **Ridge** (L): on the back part only, west of u 41.7, the deck climbs to 11.68 at v 4.4, 0.045 a metre from both sides. In front of that it would show through the wall as dashes.
- Small units (L), in duct grey: u 26.5 to 29.8, v 26 to 28, top 12.55; u 45 to 47, v 28 to 31, 12.55; u 46.7 to 48.3, v -18 to -10.5, 12.45.

## Middle hall: the caps

- Valley level **6.72**, region (L): u -31.3 to 19.8, v -13.3 to 23.5; u -31.3 to -12.7, v -68.5 to -13.3; u -22.2 to -3.7, v 23.5 to 51.7. The higher roofs round it end in plain walls down to it.
- **Ten full caps**, middles (-22, 14), (-4, 14), (14.6, 14), (-22, -4), (-4, -4), (14.6, -4), (-22, -23), (-22, -41.3), (-22, -59.5) and (-13, 33). An eleventh, **(-13, 51.3), is cut in half** by the hall's wall at v 51.7.
- **Shape** (L, fits within 0.03 to 0.08 m): with a and b the distances from the middle along u and v, each to 9.1 m,
  `h = 6.72 + 3.07 (1 - a/9.1) (1 - b/9.1)`.
  Each quarter is a ruled saddle: 6 by 6 cells, shaded smooth inside the quarter, with a crease along both axes. The outer edges are level.
- On each middle a cap 1.3 m square, top 9.88, sides down into the saddle.
- The eastern pair is cut by the collar at u 19.8. Neighbours share the edge at the middle of the gap between them; where that gap is not 18.2 m, stretch a or b to it.

## Baggage hall, north

- Flat roof (L): u -39.2 to 6.4, v 51.7 to 151.9, and u -39.2 to the caps' region, v 14.3 to 51.7. Rim 8.75, deck 8.25. Bright white from u -37 to -4, v 52 to 105; the rest cream-white (N).
- **Sunk square** (L): u -30.4 to -12.6, v 142.7 to 151.4, floor 5.65, a bar 0.5 m wide across it at u -21.7, top 8.20.
- **Nine pyramids** (L, N): middles u **-17.4**, v 56, 64.9, 74, 83, 92.2, 101.5, 110.7, 119.8, 129; white upstand 4.6 m square to 9.00, glass 4.4 m square from there to a tip at **10.70**. Four hip bars and three rafters a side as flush strips 0.10 m wide, 0.03 m proud, `dark_gap`.
- **Eaves** (L), standing-seam metal:

| Side | Edge | Top |
|---|---|---|
| West, v 14.3 to the corner | u -45.1, h 5.78 | u -39.2, h 8.00 |
| North | v 158.4, h 5.78 | v 152.0, h 8.05 |
| East, v 142.2 to the corner | u 12.4, h 5.85 | u 6.4, h 8.05 |
| East, v 51.7 to 142.2 | u 11.3, h 4.65 | u 6.4, h 6.50; wall above it to the rim |

- Corners are mitred. **Fascia** under the three high edges: ribbed, dark, from the edge down to **4.80**, its foot 0.5 m inward (M, 0.2 m). Under the low east edge it is 0.6 m high and upright (S).
- **The soffit is level at the fascia's foot**, 4.80, back to the wall, rising 0.1 m to its middle.
- **Brackets** on the west edge at v **142.5 - 9.14 k**, k 0 to 14, and at v 151.5 (L, checked in the photo of spring 2024 within 0.5 m). **None on the tips of the two north corners** (L, read again; live frame of 26 December 2026): the last ones of each row stand beside them. Pale, 0.8 m wide at the top and 0.5 at the foot, from 6.15 down to 4.55, front at u -46.0 at the top and -45.5 at the foot.
- The same on the north edge at u **-38.7**, -30.7, -21.5, -12.5, -3.3, **5.9**, and on the high east edge at v **142.6 and 151.5** (L, read again). None on the low east edge.
- **Parapet brackets** in line with all of them, with one across each north corner in place of the last ones of the rows: 0.7 m wide, 0.6 deep, astride the rim, top 9.05 (L).
- **Kerb wall** at u -39.4 (F, photo of May 2024; built on the hall's own wall, -39.2), `kerb_lit`, stone to 1.0 m. Its 14 bays between brackets, from the south: blank, blank, window, door, window, window, door, window, window, door, window, window, door, blank (first four F, rest S). Windows and doors are flush cells of `dark_glass`, 5.5 m wide, from 1.0 or the ground to 3.4. At every bracket a stone pier 0.7 m wide, 0.3 proud, to 3.0, and over it a **fin** 0.4 m wide up to the soffit, its lower edge rising from 2.7 at the wall to 3.95 in a blunt end 0.5 m behind the fascia's foot (read again). Pier and fin also stand on the north wall under each bracket (live frame); windows and doors only in the west.
- **Teal strip** (F): a dark box 0.4 m deep and 0.7 high under the soffit, 1.2 m behind the fascia, between the brackets, in `dark_gap`. It is teal only where lamps light it.
- North wall at v 151.7 and east wall at u 6.3: tan. East wall with ten dark doors 4 m wide and 3.4 high, every 8.8 m from v 58 (S).
- **Pavement** at G + 0.15 under the west and north eaves, out to 0.3 m inside the fascia's foot, falling outward and at its open ends, `roof_matt` in a mid grey. It hides the old roof edge in the satellite picture.

## Ticketing hall, south

- Flat roof (L): u -39.2 to -11.7, v -142.2 to -68.5, and u -39.2 to -31.3, v -68.5 to -4.3. Rim 8.80, deck 8.27.
- **Eaves:** west, v -148.6 to -3.6: edge u -45.1, h 6.15, top u -39.2, h 8.35. South: edge v -148.6, h 5.87, top v -142.2, h 8.10, east end at u -15.5, closed upright. Fascia and soffit on the south side as on the baggage hall; two brackets at u **-32.1 and -22.3** (L, read again), with their parapet brackets. East of the eave the tan hall wall shows full height, u -15.5 to -11.7 (F, October 2026).
- Parapet brackets on the west rim at v **-13.5 - 9.14 k**, k 0 to 14 (L).
- **Duct on the roof** (L), white: u -17.0 to -8.5, v -120.3 to -115.2, top 10.45; a slanting end, u -22.0 to -13.0, v -123.3 to -119.3, top 10.6. Within these sides it is two arms with a gap at v -118.3 to -117.3, joined in the west (L, read again), and it comes down on the low block's ducts.
- **Shelter** (L, F): roof u -34.8 to -23.0, v -153.3 to -148.6, top 2.85, 0.2 m thick, open, four posts 0.15 m, no floor.

**Kerb canopy** (L): u **-55.0 to -45.1**, v -144.7 to -10.5, one slope, top **5.30 at the road, 7.05 at the hall**, a closed slab 0.5 m thick. Its rear edge stands 0.4 m clear over the eave; one strut 0.2 m square at every column line joins the two.

- Its underside is `kerb_lit`.
- **Columns** (F, read again in the architect's photos), one at each v -13.5 - 9.14 k, middle **u -49.3**: two stone slabs with a gap of 0.18 m and dark steel in it, together 1.1 by 0.84 m at the foot and 0.9 by 0.72 at the head, to 4.5, on a plain foot 1.2 by 1.0 m and 0.5 high; above it two steel arms 0.25 m thick in one plate, one to each edge of the canopy.
- **Two lamp boxes on each column, on its north and its south face** (read again; none on the road side), 0.3 wide, 0.2 out and 0.2 high, foot at 3.5.
- **Glass wall** at u -44.3 up to 4.50 (P 4.3 m clear), over it a metal panel leaning out to the eave's edge, 6.10 at u -45.0. Closed at both ends by a tan wall.
- Its 14 bays between the columns, from the north: **0** stone, then frosted glass; **1** portal; 2, 3 glass; **4** portal; **5** stone; **6** frosted; 7 frosted in its northern half, then glass (read again); **8** portal; 9, 10, 11 glass; **12** portal; **13** frosted, then stone. Bays 1, 8 and 12 from the photos, 5 and 6 from one of them, 4 by even spacing (S).
- **Portal** (read again): a pale metal frame **8.0 m wide at the ground and 7.6 at the top**, 3.3 high, in the middle of its bay, standing 1.5 m out at the ground and 0.9 at the top, opening 6.6 by 2.5 m, doors in `dark_glass`.
- **Stone blocks** (read again): 4.20 high, front at **u -47.9**, 3.6 m out; v -8.95 to -15.6, -60.6 to -67.2, -136.6 to -142.1. **Frosted blocks:** 3.95 high, front at **u -46.8**, 2.5 m out; v -15.6 to -20.9, -67.2 to -81.5, -132.5 to -136.6. Frosted glass is the lit sheet's plain strip, in panes about 1.5 m wide with a bar at 2.55 and a pale frame between them as flush cells (F, the architect's front view).
- Pavement at G + 0.15 from the glass wall out to u -54.6, falling outward and at both ends: it hides the canopy's own picture on the ground.

## Bridge and lift tower

- **Bridge** (L): u **-86.6** to -53.9, v 2.3 to 9.0. Rim 10.35, deck 10.08, **underside 5.30** (F, read again in two solved photos; 4.80 before). It ends 0.4 m inside the garage as the map draws it, in a closed face.
- **Head** (L): (-53.9, 2.3), (-48.2, -3.6), (-39.2, -3.6), (-39.2, 14.3), (-48.6, 14.3), (-53.9, 9.0), same roof, but **underside 4.80**: it hangs 0.5 m lower than the bridge. Lower part u -39.2 to -31.3, v -4.3 to **14.3** (L, read again), rim 9.50, deck 9.38. Box on it u -41.6 to -38.8, v 3.0 to 7.3, top 11.6.
- Walls `kerb_lit` in its tan tint, two level lines at 5.7 and **9.95** (read again) in vertex colour. **Glass bands 6.70 to 9.20** (F), 0.15 m deep: on both long sides from u -84, one pane on each splay; bars every 1.9 m and two level ones in the image. **Read again: the long glass ends at u -54.3, and each splay leaves only 0.3 to 0.55 m**, built 0.4.
- **Posts** (F, read again; the western pair's place S): **0.6 m** square, tan, on stone feet **0.8 m** wide and 1.1 high, in pairs under both edges at u -54.2, where the head begins, and -71.
- **Lobby** under the head (F, read again): west wall at **u -48.0**, as long as the head, ground to 4.80, stone to 1.0. From the south a door v -2.2 to 1.1 up to 4.70, a window 4.0 to 7.4 from 1.0 to 4.40, a door 10.4 to 12.6 up to 4.55. Before the window hangs a lower ceiling, underside 4.35, out to u -51.0 between v 1.4 and 9.6, its corners cut.
- **Lift tower** (L plan, M heights): u -48.3 to -44.9, v -6.7 to -3.5. Blue panels to 10.40, the south face leaning out 0.9 m down to the ground (M); a dark louvred cornice 0.3 m high, **0.15 out**; above it glass set 0.15 m in, up to the roof. **Roof one slope**, 0.35 m thick, top 12.5 at the south-west and 12.0 at the north-east. **The plan is the roof's own edge** (L, read again), so the roof stands right over the shaft's faces.
- Its south link: u -48.0 to the glass wall, v -8.95 to the tower, top 3.90: **a pane of frosted glass in a pale metal frame, not blue** (F, both photos). What the lidar shows south of v -8.95 is the first stone block. A concrete wall 0.25 m thick on the west side, v -8.4 to -3.5, top 2.3 at the north falling to 1.5 (M, 0.5 m), turns in to the link at its south end.

## Flat roofs, courts and links

| Part (L) | Plan, u; v | Rim, deck |
|---|---|---|
| North flat roof | -3.7 to 38.0; 23.5 to 51.6, less court and collar | 8.55, 8.17 |
| **North court** | -3.4 to 15.3; 23.7 to 33.0 | open to the ground; its floor G + 0.30, `dark_gap`; two units, u -0.8 to 3.0, v 25 to 31.5, and u 6.8 to 13.4, v 26.5 to 30, tops 5.1 |
| South flat roof | -12.7 to 38.0; -50.9 to -13.3, less collar; and -12.7 to 5.4; -68.8 to -50.9 | 8.95, 8.65 west of u 15, falling evenly to **8.25** at u 23 (L, read again) |
| **South court** | -3.5 to 3.5; -48.6 to -26.5 | floor 4.55, planted: left bare, `dark_gap` |
| **Northern link** | 32.8 to **42.6**; 51.6 to **129.9** | 8.80, 8.28 |
| Its stair box, west | 29.6 to 32.8; 108.5 to 115.7 | 8.80, 8.28 |
| **Southern link** | 32.55 to **42.6**; **-111.4** to -42.0 (from u 38.0 north of v -50.9) | 8.80, 8.30 |
| Its stair box, west | 29.0 to 32.55; -97.0 to -89.9 | 8.80, 8.30 |
| **Low south block** | (-11.7, -68.8), (5.4, -68.8), (5.4, -50.9), (21.2, -50.9), (21.2, -109.7), (24.0, -109.7), (24.0, -176.0), (-10.3, -176.0), (-10.3, -143.0), (-11.7, -143.0) | **5.50, 4.95** |

- **Links, lower storey** (M): below the ledge at **3.30** the wall stands 0.30 m back on the east and west sides, with a level soffit at 3.30 and **no floor in front**: the ground is open there. The wall darkens to 0.75 over the last 1.2 m under the ledge, in vertex colour, since the app casts no shadow there and the ledge would not be seen. **Not where a neck meets the link:** there the east wall runs down at u 42.60, from 0.3 m beside the neck.
- Northern link, west side, v 52 to 108: seven dark cells 1.0 m wide to 3.3 between tan piers, at v 54, 62, 70, 81.3, 86, 94, 102 (M for 70 to 94, read again; rest S). North face, upper floor, two slots 0.75 m wide, h 4.55 to 6.35, middles u **41.8 and 40.4**, one at u **33.9**, and a shut tan panel u 35.7 to 38.0, h 4.1 to 6.2, in vertex colour 0.92 (M). Ground: a dark cell u 33.5 to 40.7 to 3.1 (M). These places are corrected on the link's own corner, see still 2.
- East side of both links: plain. No bridge door is built, since no frame shows one clear of an aircraft.
- North face of the flat roof's wall at v 51.6: **an open dark dock**, u 12.0 to 32.6, to 3.55, 3 m deep, floor G + 0.30 with its front falling away (M; west end and depth S).
- Units on the links (L): southern u 36.7 to 38.8, v -73.1 to -64.5; northern u 37.0 to 39.0, v 66.4 to 75.1; both duct grey, h 9.0 to 12.1, on a closed dark red foot 0.4 m narrower.
- South wall of the low block: one dark door u 18.4 to 22.4, to 3.0 (M, October 2026, 0.4 m). Everything else on it plain.

**Units on the low south block** (L), from the deck up. Ducts are white (N, 2022 and 2024: as light as the hall's roof), and so is the box at v -137.6 to -128.0. The other boxes and the round fans are duct grey.

| Unit | u; v | Top |
|---|---|---|
| Duct | -2.5 to 0.2; -84.0 to -69.0. 0.2 to 6.5; -84.0 to -81.2 | 6.45 |
| Box | 7.2 to 10.8; -74.0 to -70.6. 7.2 to 10.8; -78.4 to -74.0 | 6.95; 8.20 |
| Box | 6.5 to 11.0; -83.8 to -80.8. 11.0 to 15.2; -83.8 to -80.8 | 6.95; 8.25 |
| Duct | -8.3 to -3.0; -95.4 to -92.5. -3.0 to 6.5; -93.2 to -91.0 | 7.0 |
| Box | 6.5 to 11.0; -94.0 to -90.6. 11.0 to 15.4; -94.0 to -90.6 | 7.30; 8.85 |
| Box | -4.6 to 0.5; -113.3 to -109.5 | 7.75 |
| Ducts | 0.5 to 20.4; -112.0 to -110.0. 12.2 to 14.3; -132.0 to -112.0. 18.4 to 20.3; -134.4 to -112.0 | 6.70 |
| Ducts | -11.7 to 3.4; -117.0 to -115.3. 1.5 to 3.4; -128.0 to -117.0. -11.7 to -1.0; -120.5 to -118.7. -2.8 to -1.0; -134.0 to -120.5 | 6.90 |
| Box | -0.8 to 4.2; -137.6 to -128.0 | 8.95 |
| Box | 2.6 to 7.5; -147.4 to -145.0. 7.5 to 11.1; -148.7 to -144.6 | 7.40; 7.90 |
| Round, 1.9 m across | (17.9, -138.1), (16.0, -108.5), (18.8, -108.5); (21.5, -162.3) is 2.4 across | 7.40 |

Other roofs (L): duct u -3.4 to -1.5, v 42.0 to 51.5, 9.55, dark red; two units u 0.6 to 3.2, v 40.0 to 43.4 and 43.8 to 47.3, 9.45; u -8.6 to -4.9, v -62.4 to -59.1, 9.75; duct u -10.9 to -9.5, v -71.4 to -47.0, 9.45, but only 8.60 past the roof's edge at v -68.8 (L, read again). Boxes that join end 0.02 m inside each other.

**Edges without a rim** (L, read again): both courts; the northern court has an edge of 7.40 toward the caps, in the west and the south. The flat roofs run on into the links and into the baggage hall without a rim between them.

# The joint with Concourses B and C (TC3D-692)

- **This model draws both links whole, to a closed face at u 42.60.** The southern link's real wall stands at 42.35 (L); it is built at 42.60 so that both joints share one line and the slit to the map's concourse stays under 0.2 m. The necks begin there and belong to TC3D-692: v 114.4 to 130.0 for C, v -111.5 to -103.2 for B.
- TC3D-692 starts its necks at **u 42.40**, 0.20 m inside this wall. Its neck roof and parapet, 8.2 to 8.4, stay under this rim of 8.80.
- **No two faces share a plane:** C's north wall stands at v 130.00 against 129.90 here, B's south wall at -111.50 against -111.40.
- **The passage under C's neck**, real u 41.5 to 49.3 (M), crosses the joint. TC3D-692 draws it from u 42.6 on. Here the wall stays closed; the 1.1 m that lie in the link are not built.
- **One origin for both.** TC3D-692 uses this brief's origin, `place` rule and `height` 0, so the two can never step against each other, whatever the terrain setting.
- **One paint:** `apron_wall`, colour, roughness and glow, is copied as it stands in the script: `#BAB09C`, 0.88, emissive (0.050, 0.0472, 0.0425). So is the darkening under the ledge, `UNDER_LEDGE`, or the ledge changes tone at the joint.
- **Decks fall away behind their parapets** by 3 degrees or more, up to 7 m in, or the app draws them through the wall as dashes.
- Until TC3D-692 lands, the map's two concourses stand there. Their west ends lie at u 42.7 and 42.8, 0.1 to 0.2 m off this wall: that slit is accepted, and a still at the joint is taken with them.

# Footprint, neighbours and OSM ids

- **Hide** way/1034982727 (terminal) and way/1034982643 (bridge). Both are drawn in the app today, the first as a glazed box 11 m high (seen for this brief).
- **Stay drawn:** way/1034982725 and way/31733492 (concourses), way/33452982 (garage), way/1034982687.
- The model covers both outlines but for a strip up to 1.4 m wide on the block's east front, where the map's outline lies too far east.

Entry in `scenery/KRNO/manifest.json`, written by `common/manifest.py`. The tower's entry, `removes` and `cameraPosition` stay. **The version stays 1.0.0:** KRNO's scenery is still under "Unreleased" in the changelog. If it has been published by then, raise the middle number.

```json
{
  "id": "main-terminal",
  "modelFile": "main-terminal.glb",
  "scale": 1,
  "position": { "lat": 39.5058311, "lon": -119.7743783, "height": 0, "rotation": 90 },
  "replaces": ["way/1034982727", "way/1034982643"]
}
```

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All masses, rims, collars, caps, eaves, fascias, brackets, canopy, columns, portals, bridge, lift tower, undercroft, braces, window reveals, pyramids with bars, plant, ducts; doors and small windows as flush cells |
| **Image** | Window bars, joints of the grey panel, ribs of eaves and fascia, stone, lamp glow |
| **Left out** | Masts, aerials, dishes, rails, stairs, ladders, wall lamps, signs, lettering, bollards, generators and fence, trees, vehicles, everything inside; the small fans on the low block near v -147 and -72, the vent high on the north flat roof's wall near u 30, the rail and the purlins of the kerb canopy; the group on the ticketing hall's roof, u -27 to -14, v -137 to -130, which stands in NAIP 2022 and is gone in NAIP 2024 |

# Materials

Twelve, the guide's limit. All opaque, single-sided, metallic 0. "Also" gives the finished colour of a part; the script divides it by the base, in linear light, and writes the result as vertex colour.

| Material | Used on | Base colour | Roughness, reflection | Sun target, L* |
|---|---|---|---|---|
| `roof_matt` | All roofs, the kerb canopy's top, ducts, units, pavements | `#DDDBD7`; others below | 0.90, 1 | 71 in summer, 60 to 66 with the sun at 27 degrees |
| `tan` | Unlit walls: halls, block's back | `#CFC8B6`, the cream; also tan `#BAB09C` | 0.88, 1 | cream 65, tan 57 |
| `apron_wall` | Both links and the low south block, all sides | `#BAB09C` | 0.88, 1 | 57, C* 8 to 14 |
| `grey_panel` | Block's front part | `#B9BDBF`, joints 0.88 of it | 0.55, 1 | 61, C* at most 5 |
| `dark_glass` | All glass but pyramids and lantern | `#1B2226` foot to `#2A3338` head, bars `#7F858A` on the ten windows, `#565E66` on bridge, lobby and baggage hall; ticketing hall and portals bars `#B9BDBF`; frosted `#7F8C87` | 0.15, 2.3 | 14 to 45 |
| `pyramid_glass` | Nine pyramids | `#3A5556` | 0.15, 2.3 | 25 to 50, C* at most 17 |
| `eave_metal` | Eaves, fascias, canopy edge, metal panel | `#9A9A9D`; metal `#918F8B`, baggage hall's eaves `#988F80` and north of v 105 `#8A8889`, ticketing hall's `#99999B`, canopy edge `#6E6C69`, fascia `#5F5C58` | 0.85, 1 | 45 |
| `kerb_lit` | Kerb wall, soffits, bridge, portals, lamps | `#CFC8B6`; also bridge tan `#BAB09C` | 0.88, 1 | 65 |
| `stone` | Columns, blocks, feet, piers | tile round `#A9A096`, stones within 9 L* | 0.90, 1 | blocks 42 to 50, columns 38 to 46 |
| `lift_blue` | Lift tower | `#2A5488`, the one accent | 0.45, 1 | 20 to 28, C* at most 50 |
| `lantern` | Glass on the lift tower | `#B9BDBF` | 0.40, 1 | 55 to 65 |
| `dark_gap` | Undercroft, dock, courts, bars, cornice, doors | `#3A3C3E` | 0.90, 1 | under 30 |

**Roof tones** (N, 2022, each as its share of the bright hall roof in the same photo):

| Part | Colour | | Part | Colour |
|---|---|---|---|---|
| Baggage hall's middle, south flat roof, bridge | `#DDDBD7` | | Low south block; its middle, u -10 to 6, v -135 to -70 | `#B8BCBB`; `#D8D7D3` |
| Rest of both halls | `#D2CFC5` | | Block | `#B1B8BA` |
| Caps and valleys | `#C3C3C3` | | Collar | `#B4BEC1` |
| Links, north flat roof | `#BFBFBE` | | Kerb canopy | `#B5B2AD` |
| Sunk square; pavements | `#A4A9AA`; `#A9A7A1` | | Boxes and fans; ducts; dark red ones | `#8A9094`; `#C9CACA`; `#7D6A68` |

- **Where the wall colours come from:** in the film of September 2026, in sun, grey and tan are equally light; in the live frame of 26 December 2026, dull, grey is 1.13 times the tan beside it; in the photo of October 2026, in shade, 1.0 times. Built 1.15 to 1. The tan is a little darker than the tower's, which came out 3 to 5 L* over its neighbours.
- Column feet `#7F7B76`; low wall by the lift tower `#A29E97`.
- The eaves are 0.53 of the caps' lightness on the west side (N). North of v 105 they are cooler, `#8A8889`: the seam is in the photo of 2024. In the daylight photo of 2024 the baggage hall's eaves are taupe, C* 8. The ticketing hall's were renewed and are paler and bluish (N, 2024).
- **The blue has no daylight photo.** Night photos give C* 44 to 48. The screen tone is worked out with the guide's curve; judge it in the app and change only the base.
- Reflection 2.3 is a `specularFactor` of 0.3 times a colour of 7.667, as at KSJC.
- White panels and roofs vary by 1.5 L* at most, by whole bays.

**Images:** six at most, drawn by the script, none over 1024 px: glass sheet, colour and glow; a sheet of greys with the joints of the block (4.65 m, so that every second one falls in a pier), the ribs of the plant boxes and the panels of the lift tower (1.7 by 1.15 m, F); rib relief, one rib each 0.4 m; stone tile, 2 m, wrapping both ways: courses 7 to 15 cm, stones 0.25 to 0.75 m long, joints 0.72 of the stone; glow of `kerb_lit`. Tangents wherever there is relief.

# Night

Emissive means lit after dusk; values are linear. Sources: live camera of 13 and 14 November 2026; photo of the north entrance, 7 May 2024; the architect's dusk photos of the ticketing hall.

**Judge every level with the app's night darkening off first, its default,** then with it on.

| Part | Level and tone | Basis |
|---|---|---|
| `apron_wall` | Floodlit by the apron masts, nearly neutral: (0.050, 0.0472, 0.0425), even; also on the low south block, which faces the same apron (I). At 0.071 the walls were brighter than the ten windows at their foot | F; the wall measures 0.14 to 0.2 of a lit window beside it, and this is 0.16 |
| `grey_panel` | The same light: (0.048, 0.0467, 0.044) | Its north end F, its front I |
| **Ten windows** | 0.25 neutral at the head falling to 0.65 of that at the foot; panes vary by a tenth; bars 0 | **S: no source shows the front at night** |
| Two slots of the northern link | 0.40 warm | F |
| Bridge glass | 0.55 warm | F |
| Ticketing hall's glass and portals' doors; frosted glass | 0.60 neutral; 0.45 neutral | F |
| Baggage hall's windows and doors | 0.40 warm | F |
| `kerb_lit`: soffit under the eaves | 0.35 neutral in spots of 1.5 m, one a bay, 0.10 between | F |
| Kerb wall | 0.25 neutral at the head falling softly to 0.06 at 1 m | F |
| Canopy's underside | 0.15 neutral, a strip 0.3 m wide along its front edge 0.70 | F |
| Lamp boxes on the columns | 0.80 warm | F |
| Bridge walls, posts, lobby wall | 0.06 of neutral | F |
| **Lantern** | 0.70 cool white, even | F |
| `lift_blue`, stone, pyramids, roofs, `tan`, eaves, `dark_gap` | 0 | Pyramids: S |

- The windows stay brighter than the grey round them and under every lit pane of the kerb side.
- By day nothing glows. The still at noon proves it.

# Building and judging

## Traps to expect

- **Hidden level faces.** Decks lie 0.4 to 0.6 m under rims, collars beside the block, the south court behind a flat roof. Keep the falls given. Name in `LEVELS_LEFT` only what a still has cleared.
- **Every floor that is open at its side falls away there too:** undercroft, dock, pavements, canopy ends. A soffit lies level with the foot of its band.
- **Caps:** where three meet at a valley, make the points once and share them, or slivers open.
- The mesh is 336 m long: test joints in float32, as the GLB stores them.
- `measure.flicker` compares all pairs: sort by bounding box first.

## Budget and stages

Block with undercroft 3,000 triangles; caps 5,000; halls, eaves and brackets 7,000; kerb with canopy, portals and stone 6,000; bridge and lift tower 1,500; flat roofs, links and units 3,500; pyramids 1,500. **Aim for 28,000; the limit is 150,000. The GLB stays under 5 MB, aim 2.**

Three runs of about 100 calls each:

- **Run 1, shape of the field side.** All masses in one grey with the manifest entry; then block, collar, caps, flat roofs, links, low block with units, pyramids. Stills 1, 2, 3, 5, 6, 9, 11; gates 1 to 11.
- **Run 2, shape of the kerb side.** Eaves, fascias, brackets, kerb wall, canopy, portals, bridge, lift tower, pavements. Stills 4, 7, 8, 10; gates 12 to 15, and 1 to 11 again.
- **Run 3, look and app** (done). Images, colours, glow, install, all stills and gates, "In the app".

## Stills

Cameras in u, v, h. **Solved** ones go into `views.photo`: yaw anticlockwise from +u.

**The film's lens bends the picture.** Straighten the frame before laying a still over it: for each pixel at (x, y) from the picture's middle, 960, 540, take the film's pixel at (x, y) times `1 - 0.0767 (x² + y²) / 1225²`. The check pixels below are in the straightened frame.

Frames are fetched from the [film](https://www.youtube.com/watch?v=KPo_3YFmkRw), 1920 by 1080, sought with `-ss` before `-i`; the live camera's frame of 26 December 2026 is in the dossier's kept photo folder, which the run's own brief names. Nothing of either is committed. Cameras 3, 4, 7, 8 and 9 were tried in the app for this brief: none stands in a building or behind one.

| Still | Camera | Compare with |
|---|---|---|
| **1. The block, from a landing aircraft** | Solved: eye 407.2, 28.0, 3.2; yaw 169.10, pitch -9.65, roll -2.18; focal 1225; crop 380, 270, 860, 400; sun | Frame at 621.0 s. **The main view.** Check: roof corners on 429, 318 (51.6, -46.2, 12.1); 694, 309 (54.6, 23.5, 12.1); 795, 306 (51.6, 51.6, 12.1) |
| **1b. The same, with the northern link** | Solved: eye 398.7, -37.2, 3.4; yaw 170.58, pitch -9.30, roll -3.24; focal 1225; crop 660, 250, 1340, 380 | Frame at 622.0 s. Check: 707, 321; 959, 307; 1054, 303, the same corners |
| **2. North side, from the hotel's roof** | Solved: eye -400.7, 1817.7, 101.6; yaw -75.39, pitch -2.92, roll -0.05; focal 55539; size 1920 by 1080; overcast | Live frame, 26 December 2026, 12:41: link's walls and slots, dock, collar, plant, eave corner. True to 0.3 m in height. Across, it is right at the left edge and up to 1.1 m off at the right: the link's corner stands on 1159 in this camera and on 1195 in the frame. Compare distances from the nearest corner |
| **3. From the cab,** day, low sun, dusk, night | Eye 1051.1, -720.4, 53.2; aimed at 0, 0, 5, 60 wide; and at 20, 0, 5 and 20, 110, 5, 15 wide | "What a controller notices" |
| 4. South-west, from the air | Eye -120, -230, 45; aimed at -20, -60, 5 | Roof tones, canopy, caps |
| 5. Plan | Straight down, two of 200 m, middles 0, 75 and 0, -85 | NAIP 2022 and 2024 |
| 6. Across the field | 3 km on bearing 126 from the origin, h 6, as a silhouette | Low line, one step up in the middle |
| 7. Kerb, north and south | Eye -66, 60, 6, aimed at -45, 130, 4; eye -66, -20, 6, aimed at -50, -110, 4 | [North entrance, 2024](https://www.renoairport.com/wp-content/uploads/2024/06/N7A3907-1.jpg); [the architect's page](https://www.rsandh.com/projects/reno-tahoe-international-airport-ticketing-hall/) |
| 8. North-west, from the air | Eye -110, 215, 40; aimed at -20, 80, 5 | [Kerb, spring 2024](https://airportimprovement.com/wp/wp-content/uploads/2024/08/2024_07_Page_11_Image_0002.jpg): seam, brackets, pyramids |
| 9. Close, block | Eye 95, -20, 12; aimed at 50, 5, 6 | Windows, steps, braces, dark foot |
| 10. Close, bridge and lift tower | Eye -66, -24, 5; aimed at -48, 0, 7 | The architect's page |
| **11. The joints** | Eye 75, 95, 14 at 42, 122, 6; eye 75, -80, 14 at 42, -107, 6; by day and at night, **in the app** | No step, one tan |

**For the owner, from the app:** stills 3 by day, dusk and night, 1 and 9 in the app's light, 4, 7, 8 and 10.

## Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 150,000) and `hidden_levels`. "Near" is within 0.10 m; M and F parts within 0.25 m, S parts as built. Values are h.

1. Triangles at most 150,000; GLB at most 5 MB; at most 6 images and 12 materials; largest side 1024 px.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1: 0 of each.
3. Extent: u -86.6 to 54.6, v -176.0 to 159.3 at most, lowest point -4.8, highest 15.40.
4. Rays down on the rims at (54.45, 0), (52.95, 28), (51.45, 45), (51.45, -40): 12.10 each; at (55.5, 0), (54.0, 28), (52.5, 45) nothing above the ground.
5. Rays down at (35, 15), (36, -10), (30.3, 3), (45.9, 3): 11.4 and 11.4 within 0.15, 15.10, 15.40.
6. **Caps:** at (-19, 14), (-16, 14), (-19, 17), (-16, 20), (-22, 14): 8.78, 7.77, 8.10, 7.08, 9.88, within 0.05. The same five round (-22, -23).
7. Flat roofs at (20, 45), (8, -20), (28, -30), (37.5, 100), (37.5, -100): 8.17, 8.65, 8.25, 8.28, 8.30. Low block at (5, -165), (13, -92): 4.95, 8.85. Courts at (4, 31.8), (1.5, -45): 0.50 and 4.55.
8. **Windows:** level rays along -u at h 7 meet `dark_glass` at the ten middles and `grey_panel` at v -32.6, -23.0, -14.3, -5.0, 4.1, 13.3, 22.8, 32.4, 42.0. At v -0.45 the glass begins at 4.20 and ends at 10.25.
9. **Foot:** level rays along -u at h 1.5 meet `dark_gap` 6 m behind the front at v -37, -9.5, 0, 9, `grey_panel` at v -45.10, cream at v 40, and at v 35.5 cream at h 0.9 and `dark_gap` at h 2.2. **Joint:** the wall at u 42.60, v 114.4 to 129.8 and -111.3 to -103.2, h 0.5 to 8.7, is closed, `apron_wall`, with no recess under 3.30. Nothing of the model lies beyond u 42.65 there.
11. Counts: 10 windows, 11 columns, 4 brace bars, 10 full caps and 1 half, 9 pyramids, 2 link units.
12. Eaves: rays down at (-42, 80), (-42, -80), (0, 155), (9, 80), (9, 150): 6.95, 7.30, 6.99, 5.52, 7.10, within 0.12. Fascia foot 4.80 on west and north.
13. Counts: 16 brackets on the west edge, 6 on the north, 2 on the east, 2 on the south; 15 and 15 on the west rims, 4 on the north rim; 15 stone columns, 4 portals. Places within 0.10 m.
14. Canopy at u -54.8 and -45.3, v -50: 5.34 and 7.01; every strut, column and arm touches what it carries. **Pieces that float free: none.**
15. Bridge at (-70, 5.5) 10.05 within 0.10, underside 5.30, its head's 4.80; lift tower 12.5 and 12.0 at its corners; clear under the bridge at u -63, h 0.5 to 5.2.
16. Glow: none on `tan`, `lift_blue`, `stone`, `pyramid_glass`, `roof_matt`, `eave_metal`, `dark_gap`; `apron_wall` and `grey_panel` at most 0.075 in any channel. All three glass strips reflect 2.3.
17. `manifest.json` after both KRNO scripts install, in any order: tower, `removes` and `cameraPosition` unchanged, `main-terminal` added, version 1.0.0; the tower's GLB byte for byte the same; `check_scenery.py --strict scenery/KRNO` passes.
18. **Three gates are proved by breaking them:** make the caps plain pyramids (6 fails), move the northern link's wall to u 42.0 (10 fails), narrow the windows to 6.5 m (8 fails). Four more for the kerb side: `eaves` (12), `families` (13), `struts` (14), `bridge` (15).

If a count or a height here disagrees with the tables above, the tables win: report it and correct the gate.

## Calibration: measured once and recorded in `krno.md`

- Stills 1, 1b and 2 over their frames: corners, windows, band foot, columns, ledge, slots, expected within 4 pixels in the film and 12 in the live frame.
- Distance from the lidar's returns to the nearest face: caps, halls, block, links; half within 0.06 m.
- Triangles by part, build time, GLB size.

## In the app

1. **Ground first, and a gate.** Read for this brief, in metres of the app's own height (over the ellipsoid; 23.6 less than elevation here). Trust a load only when both origins are near:

| Point u, v | Flattening on | Flattening off |
|---|---|---|
| **60, 0, the origin** | **1320.89** | **1320.80** |
| The tower's origin | 1318.98 | 1317.89 |
| 42.6, 122; 42.6, -107, the joints | 1321.04; 1320.77 | 1321.01; 1320.69 |
| 200, 126; 200, -107, the concourses' ends | 1321.13; 1320.77 | 1320.24; 1320.05 |
| -50, 80; -50, -60, the kerb | 1320.93; 1320.75 | 1321.44; 1321.35 |
| -86, 5, the garage | 1320.82 | 1321.60 |

   `height` stays 0. A miss over 0.10 m is reported before any height is changed. With flattening off the kerb lies up to 0.8 m too high on the model and hides the pavements: that is right.
2. A plan for `shoot.ts` gives a camera's `heightM` as 1320.69 + h.
3. Order: cab at noon, sun under 10 degrees, dusk, **night with darkening off, then on**; 40 m, 300 m and 1 km on bearing 126, 3 km on bearing 110, since on 126 the control tower hides the terminal; straight down with the model off and on.
4. Sun: the targets under "Materials", each within 4 L*. `roof_matt` never over 80, walls at most 8 L* over the lightest OSM wall facing the same way.
5. **The grey and the tan in one still:** grey 2 to 6 L* lighter, in sun and in shade.
6. Glass from the cab at noon L* 14 to 45. At night no pane is brighter than a lit OSM window, floodlit walls stand at L* 22 to 38 and under every lit pane.
7. **Movement:** from the cab at 15 degrees, stills 0.5 m and 1 m apart. Note any bracket, bar or pyramid that crawls.
8. No line or dash through the grey band, the links or the hall's rims at 300 m and 1 km.
9. Ground line all round with flattening on and off: no gap, nothing floating, no bright roof picture under eaves, canopy or block.
10. Neither hidden OSM building shows. The garage still does, and the bridge meets it without a gap.
11. The tower still passes its own view from the cab, since the airport is published as one.

# Chosen here

| Item | Build |
|---|---|
| Bars in the ten windows; depth of undercroft and dock | Five by three; 6 m and 3 m |
| **Windows and pyramids at night** | 0.25 neutral; dark |
| Kerb bays of the baggage hall from the fifth on; portal in bay 4 | As listed |
| East doors of the baggage hall; four of the seven cells on the northern link; bridge posts' places | As given |
| Portal frames, stone blocks and frosted panes: sizes; column and post sizes | As given |
| True blue of the lift tower by day | `#2A5488` |
| East sides of the links | Plain |
| State of the kerb side since 2025 | As in the photos. Look for newer ones before release |
