# Brief: KSJC Terminal A with the international arrivals building

Issue TC3D-685 (Model KSJC: Terminal A). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Terminal A" chapter of the KSJC dossier](../dossiers/ksjc.md#terminal-a). Read [the modelling guide](../README.md) and [the KSJC lessons](../ksjc.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, M, F, I are the dossier's. **N** is read in the NAIP photos of 29 May 2024 and 19 May 2022. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was cut again from the 2020 lidar for this brief. **M** comes from the film of 14 December 2025, whose frame at 48.2 s was solved for this brief (2.3 pixels, about 0.4 m).
- No number comes from Esri, Google or Bing. Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No lettering, logo, flag, sign, vehicle or aircraft, and no airline name.

| | |
|---|---|
| Script | `scripts/scenery/ksjc/terminal_a.py`, started from `terminal_b.py` beside it (its frame, its joint, its stills) |
| Helpers in `scripts/scenery/common/` | `mesh.py` (`Solid`, `strip`, `extrude`, `box`, `pillar`), `textures.py`, `glb.py` (`export`), `measure.py` (`standard`, `Probe`, `hidden_levels`), `views.py` (`photo`, `still`), `manifest.py` (`install`) |
| Output in `scenery/KSJC/` | `terminal-a.glb`. The card picture stays |
| Origin | 37.3677999, -121.9285454: on the apron before the international building, u 200, v -60 |
| Blender +X is **u**, bearing, and the manifest's `rotation` | 138.85, toward Terminal B |
| Blender +Y is **v**, bearing | 48.85, toward the street |
| Model zero | **12.76 m** elevation |
| Skirt | Down to elevation 5.8, 5 m under the lowest street, on every wall, post and foot that meets the ground |

# One rule for every point: level roofs on a sloping field

**All heights below, called e, are elevations.** One function places every point, and every camera:

`place(u, v, e) = (u - 200, v + 60, e - 12.76)`

- **No climb is added.** Terminal B's roofs climb 0.305 m in 100 m; this building's do not. Along u the fits give 0.02 m in 100 m or less on every main roof (L).
- The ground does climb. The app draws it, in this brief's e and with terrain flattening on, at **G(u) = 12.29 + 0.0022 u**, within 0.10 m.
- **Contact darkening starts at G(u), not at the model's zero.** `extrude` in `mesh.py` darkens at z 0: cut the wall rows at G + 0, 0.15, 0.30 and 1.40 and shade from there.
- Terminal A's u is Terminal B's U plus 523; v is the same.

# Rulings

| Point | Ruling and reason |
|---|---|
| International arrivals building, gates 15 and 16; car park across the street | The first is **part of this model** (owner), the second **stays the map's** |
| Origin 200 m from the middle | The joint decides it. Terminal B stands 0.37 m above its true height with flattening on and 0.13 m below it with flattening off. At u 200, v -60 this model gets 0.37 above and 0.18 below, so the two never part by more than 0.05 m. The price: with flattening on, the drawn apron covers the lowest 0.6 m of the front, and the drawn street up to 1.4 m of the street side. No height is changed for it |
| Four fixed walkways, the corridor at the pier's north end, two gate stubs | **Built:** they stand still and are part of the outline |
| Moving jet bridges with their round heads; apron masts; obstruction lights | **Not built** (look guide, sections 5 and 7). Each mast stands on the apron, 0.4 m or more off the wall. No lamp on the building is proven |

# What a controller and a pilot notice

The cab's eye is at u 698.0, v -861.3, e 40.0. The whole building lies below the horizon and no building stands before it; only the tower's own corner bar hides 1.7 degrees at bearing 4 (still taken from the cab for this brief).

Joint with Terminal B: 965 m, bearing 20. Glass wall: 1,008 m, 16. Front hall: 1,080 m, 9. Pier's north end: 1,284 m, 358. At 1,080 m one metre is 1.5 pixels at 60 degrees and 6.8 at 15.

It reads as a long low building in three pieces: off-white pier, dark glass front, pale block with a big dark window. The main roof is brilliant white between two duller ones. The front hall is level stripes: grey fascia, green glass, black glass, grey sill, black undercroft, with a tan screen above and dull red walls on either side. Pale walkways slant out from the corners.

## Ten things that must be right

1. **The tan band is a screen round the roof plant, not the wall behind it.** Its edge lies at u 36.7, v -21.8 (M, where two frames cross), on the corner of the frame in the lidar. In dusk film of 2021 one sees through it.
2. **The wall behind the screen is dull red over its whole width.**
3. **The front glass is a wedge:** the lower pane leans out as it rises, the upper one leans back.
4. **The red cladding follows one rule** of 1.45 m a course, and each roof tier is one course.
5. **The slanting link climbs** toward the main building: roof 1.35 m, window and underside 1.2 m.
6. The pier has **five low plant screens**, with units showing inside.
7. The international building's glass wall is one field of 3.04 m bays between white edges.
8. The corridor's black window lies at 17.8 to 19.0, and a second one above it at 22.0 to 23.2.
9. The low sheds on the apron side are open and dark in front, under a white edge.
10. **The two terminals' pale walls match at the joint.**

# Parts and sizes

Roofs: a **rim** is a flat edge 0.3 m wide at the given height. The **deck** begins 0.6 m behind the outer face and falls 0.10 m to its middle. The lidar shows drains that swing 0.1 m either way: not built.

## Front hall over the gates

Outline (L): (±42.3, -37.6), (±59.2, -20.7), (±59.2, -17.6). It is closed against the main hall.

Section, the same along the front and both 45 degree cuts. "Out" is measured square to the wall, from the roof edge at 0; plus is outward.

| Part | e | Out | Basis |
|---|---|---|---|
| Rim, deck | 22.50, 22.00 | 0 | L |
| Fascia | 22.50 to 20.50 | 0 | L top; M foot |
| Soffit | 20.50, rising 0.1 inward | 0 to -2.0 | S |
| **Upper pane,** leaning back | 18.85 to 20.50 | -0.2 to -2.0 | L to 19.5; S above |
| **Lower pane,** leaning out | 16.30 to 18.85 | -1.6 to -0.2 | L at both ends |
| Sill deck | 16.05 at the edge, 16.30 at the glass | 1.0 to -1.6 | L |
| Sill face | 16.05 to 14.85 | 1.0 | L edge; M foot |
| Undercroft | 14.85 to its floor | front at 0.8, back wall at -3.0 | M; depth S |

- The sill's underside rises 0.1 m inward. Undercroft floor at G + 0.30, out to 0, falling outward, its front running down as the skirt.
- **Columns** in the undercroft, round, 0.6 m, at out -0.6, every 8.7 m from u ±4.35 (S), `wall_cream`.
- Panes 1.5 m wide on both rows (S), bars 0.08 m in the image. Two pale uprights 0.25 m wide cross the lower pane at u ±43.5 (M). One lower pane, u -5.5 to 0.5, is plain green (M).

**Tan screen** (L plan and top, N): a closed panel 0.10 m thick on the line (±36.3, -19.5), (±36.3, -22.1), (±25.9, -32.5), open toward the street. Foot 0.02 m into the deck, top 25.10. Posts every 2.4 m (F) and three level rails, 0.08 m, are drawn in the image.

**Plant inside it** (L), `metal`:

| Unit | u | v | Top e |
|---|---|---|---|
| West unit | -23.0 to -11.6 | -26.9 to -21.8 | 25.36 |
| Its ducts | -20.0 to -12.5; -20.0 to -18.7; -13.7 to -12.0 | -20.8 to -19.8; -30.8 to -26.9; -31.5 to -26.9 | 24.2 |
| East unit | 10.8 to 22.1 | -28.4 to -24.0 | 25.34 |
| Its ducts | 10.8 to 12.6; 17.3 to 25.5 | -24.0 to -19.2; -32.0 to -30.4 | 24.4 |
| Frame over the joint | 14.8 to 24.0; 15.8 to 17.2; 15.8 to 24.8 | -21.0 to -18.2; -18.2 to -12.2; -13.4 to -12.2 | 24.2 |

## Main hall and end blocks

Outline (L): (±59.2, -17.6), (±82.0, -17.6), (±95.3, -4.9), (±95.3, 7.7), (±82.9, 7.7), (±76.6, 1.9), and the middle block between. Rim 22.10, deck 21.95.

- **Sunk strips:** u ±51.5 to ±76.6, v -3.9 to 1.9, deck 20.65 (L), open to the street.
- **Two fans of three skylights** (L, N), middles u ±41.5: three triangles 2.8 m wide side by side from v -8.5 to -5.8, points toward the middle, 22.00 rising to 22.55. `dark_glass`, unlit.
- **Lift block, west end:** u -101.1 to -95.3, v -3.1 to 0.5, rim 21.75, `wall_cream` to the ground (L; use I).

**Airside walls, u ±59.2 to ±82.0 and round both 45 degree corners** (M, 0.3 m):

| e | Look |
|---|---|
| 22.10 to 21.75 | Pale lip, `metal`, 0.10 m proud |
| 21.75 to 20.10 | Red, one dark strip from 21.05 to 20.65 |
| 20.10 to 17.00 | `dark_glass` with a pale level bar every 0.50 m |
| 17.00 to 13.60 | Red, one thin dark line at 15.25 |
| Below 13.60 | Open bays, u ±62 to ±75 and ±77 to ±81.5, 1.5 m deep (S), floor at G + 0.30; red between them |

**A pale upright** joins the front hall's side, u 59.2 to 61.3 and -61.3 to -59.2, e 15.5 to 21.75, a flush cell in `metal` (M, frames at 48.2 and 49.6 s). No red shows between it and the hall.

The end walls at u ±95.3 are red courses down to 16.50 and `wall_cream` below (S).

## Middle block and tiers

**The course rule:** red panels with their top edge at e = 20.65 + 1.45 n, 1.05 m high, then a dark strip 0.40 m high. A pale line 0.07 m high runs along the top of every panel, so along the top edge of every tier, and along the top of every dark strip. It gives 25.00, 23.55, 22.10 and 20.65, which are the four tiers' own edges in the lidar (24.9 to 25.05, 23.5, 22.1, 20.65). So each tier shows exactly one course above the next.

| Tier | Rim | Outline, right half; mirror it (L) |
|---|---|---|
| Top | 25.00, deck 24.80 | (47.0, -4.8), (47.0, 1.9), (39.0, 1.9), (30.1, 10.8), (12.8, 10.8), (0, 24.0) |
| Side step | 23.50 | u 47.0 to 51.5, v -4.8 to 1.9 |
| Second | 23.55 | (23.2, 10.8), (19.3, 14.7), (14.6, 14.7), (0, 29.2) |
| Third | 22.10 | (19.3, 14.7), (0, 34.2) |
| Fourth | 20.65 | (42.4, 1.9), (31.0, 13.3), (31.0, 19.2), (26.6, 23.8), (15.7, 23.8), (4.3, 35.2), then the bridge |

- **Two glass steps** on each side (L): (31.0, 13.3), (34.0, 10.3), (34.0, 16.2), (31.0, 19.2) at 19.20; (34.0, 10.3), (36.5, 7.8), (36.5, 13.7), (34.0, 16.2) at 17.85. `dark_glass` tops, unlit, falling 0.05 m outward.
- Decks of the three lower tiers lie 0.05 m under their rims. The airside wall at v -4.8, 22.0 to 25.0, is red courses.
- The fourth tier's wall goes down to **15.20**. Under it the ground floor stands 3 m back (S): `dark_gap`, with `wall_cream` piers 1.2 m wide every 8 m, floor at G + 0.30.

**Bridge** (L; underside P, OSM's 4.2 m clearance): u -4.3 to 4.3, v 35.2 to **52.6**, rim 20.65, underside 15.20. Red courses, and one long dark window on each side, v 38.0 to 49.5, e 16.85 to 19.40 (F). It ends 0.2 m inside the map's car park (wall at v 52.4), under the landing the map draws there.

## Kerb canopies and stairs

- **Canopies** (L): u ±83.0 to the fourth tier's edge, v 1.9 to 25.5, front edge from u ±83.0 to ±25.2. Top 16.70, with a rim of 17.00 along the kerb. Front edge 1.5 m high, down to 15.40 (F), `metal` with a joint every 1.5 m. Soffit 15.45, `canopy_under`, level but for a rise of 0.1 m to its middle.
- **Shopfront** under them at v 20.9 (I, OSM's split line), ground to 15.4: `dark_glass`, bays 3.0 m, one in four `wall_cream`.
- **Pavement** under the overhang, v 20.9 to 25.3: a floor at G + 0.15 in `grey_panel`, falling outward, its front running down as the skirt. It hides the bright roof edge in the satellite picture (S).
- **Columns** at v 23.6, round, 1.1 m, `steel`, every 9.0 m from u ±32 to ±77 (F).
- **Roof units** (L), top 18.75: u ±66.7 to ±70.4 and ±53.5 to ±57.7, v 3.4 to 8.5.
- **Open stairs** (L): u ±83.0 to ±95.0. Landing e 16.50 from v 7.7 to 10.1; steps down to 14.85 at 12.5; landing to 13.4; steps down to 11.30 at 19.0. Steps 0.15 m, cut as geometry; closed below. `wall_cream`. Rails are left out.

## Northern pier

Outline (L): (-290.7, -40.9), (-125.2, -40.9), (-125.2, -13.6), (-169.0, -13.6), (-169.0, -26.9), (-252.5, -26.9), (-252.5, -13.6), (-290.7, -13.6).

- Rim 20.15, 0.25 m wide. **Roof with a ridge along v -27.0:** 19.66 at v -40.3, 20.20 at the ridge, 19.66 at v -14.2. `roof_grey`.
- Front box u -263.8 to -259.4, out to v -45.1, top 19.80. Door box u -294.7 to -290.7, v -28.0 to -22.7, top 20.40.
- Lean-to behind the waist, u -250 to -197, v -26.9 to -25.3, top 14.35. A ramp beside it, u -197 to -169.5, v -26.9 to -18.7: 12.4 at u -197 rising to 15.2 at -169.5, closed (L).
- **Screens** (L), closed panels 0.15 m thick, top 22.00, `wall_cream`, upright ribs in the image; with **units** inside, `metal`, top 22.00:

| Screen | u | v | Units: u; v |
|---|---|---|---|
| 1 | -278.0 to -258.8 | -37.5 to -17.0 | -276.5 to -273.5; four, 4 m long, from -36.5, -31.8, -27.0, -22.0. -264.5 to -261.5; -31.0 to -26.5 and -23.5 to -20.0 |
| 2 | -247.5 to -240.6 | -35.7 to -27.7 | -245.5 to -243.0; -34.0 to -30.0 |
| 3 | -223.1 to -191.9 | -35.7 to -27.7 | -221.5 to -218.5; -34.5 to -30.0. -207.5 to -205.0; -32.5 to -29.0. -197.5 to -194.5; -34.0 to -30.5 |
| 4 | -168.3 to -161.3 | -37.4 to -27.7 | -167.0 to -164.5; -36.0 to -32.0 |
| 5 | -157.7 to -137.0 | -34.7 to -15.4 | -155.4 to -152.0; -24.0 to -20.5. -147.5 to -145.0; -20.0 to -16.5. -150.0 to -147.0; -26.0 to -22.0. -143.0 to -140.5; -26.0 to -22.5. -148.5 to -146.0; -33.0 to -29.5 |

One more unit stands outside them: u -161.0 to -157.8, v -26.5 to -24.0.

**Walls:** `wall_cream`. Windows are flush cells of `dark_glass`, bars every 3.0 m in the image:

| Opening, front | u | e | Basis |
|---|---|---|---|
| Upper band | -186.0 to -150.5; -147.5 to -144.0; -197.0 to -191.5 | 14.90 to 17.40 | M |
| Upper band at the link | -132.0 to -125.2, and round the corner to the link | 14.90 to 17.40 | M |
| Upper band, north | -257.0 to -230.5; -288.0 to -279.0 | 14.90 to 17.40 | F right end, 3 m; S |
| Ground band | -180.0 to -150.0; -142.0 to -132.5 | 11.90 to 13.40 | M |
| Door | -130.5 to -128.5 | to 13.50 | M |

Back and north walls: plain, with one upper band on each head, -285 to -258 and -160 to -135 (S). The lowest 0.6 m of ground band and door lies under the drawn apron: that is right.

**North corridor** (L): u -309.0 to -290.7, v -43.1 to -37.9, top 17.60 at u -291 falling to 16.85 at -309; a leg u -292.6 to -290.7, v -37.9 to -28.0, top 17.60. Underside 2.9 m lower. `wall_cream`. Two posts 0.5 m at u -306.

## Slanting link to the main building

- Front edge (L): (-125.2, -34.5), (-114.3, -34.5), then at 45 degrees to (-89.5, -9.7). Back edge 7.3 m behind: (-125.2, -26.9), (-117.4, -26.9), then to (-94.6, -4.4). It ends 0.3 m inside the main building's corner.
- **It climbs,** evenly between the stations given, which are u of the front edge; the back edge has the height of the point square behind it.

| | u -125 to -113 | u -100 | u -90 | Basis |
|---|---|---|---|---|
| Roof, no rim | 19.65 | 20.40 | 21.00 | L |
| Window, ends at u -100.0 | 14.90 to 17.50 | 16.15 to 18.75 | | M |
| Underside | 13.80 | 15.00 | 15.00 | M |

- Roof unit in the middle of the link at (-107.5, -23.6), 3.2 by 2.6 m, turned with it, top 21.90 (L).
- **Open beneath,** `dark_gap` underside in shade, on `wall_cream` piers 0.9 m wide every 4.0 m along both edges (M). A floor at G + 0.30 inside the piers.

## Fixed walkways

Boxes 2.4 m wide and 2.9 m high, `wall_cream`, roof `roof_grey` (L; height M). Each starts 0.5 m inside the building and ends square. One round post, 0.7 m, `pier_wall`, 6.5 m before the outer end (M, frame at 49.6 s, 1.5 m; seen on the walkway east of the front hall, the other three alike).

| Walkway | From | To | Top e, falling |
|---|---|---|---|
| East of the front hall | (61.0, -18.5) | (78.5, -35.5) | 19.05 to 18.60 |
| Corner, east | (84.0, -16.5) | (109.5, -29.0) | 19.07 to 18.80 |
| West of the front hall | (-60.7, -18.0) | (-60.7, -38.0) | 19.05 to 18.45 |
| Corner, west | (-83.8, -16.2) | (-99.8, -34.7) | 19.07 to 18.50 |

## International arrivals building

All L but where marked.

| Part | u | v | Rim, deck |
|---|---|---|---|
| Main block, north; one roof with the next | 103.6 to 190.4 | -6.8 to 10.0 | 26.05 (street side 26.65, 1.0 m wide), 25.45 |
| **Main block, south** | 146.2 to **230.2** | -17.4 to **-3.1** | 26.10, 25.45 |
| Corridor to the main hall | 88.5 to 146.2 | -11.5 to -6.8; to -5.3 west of 103.6 | 21.65, 21.10 |
| Bulging street front | 118.7 to 190.4 | from 10.0 out to its curve | 21.80, 21.12 |
| Street canopy | 152.8 to 187.0 | to 21.6 | top 16.65, 0.5 m thick |
| Shed 1 | 103.8 to 119.2 | -17.4 to -11.5 | 16.50 |
| Shed 2 | 119.2 to 146.4 | -25.1 to -11.5 | 16.50 at the back, 16.10 at the front |
| Shed 3 | 146.4 to 165.4 | -22.1 to -17.4 | 16.50 |
| Shed 4, passing under 3 | 152.3 to 170.0 | -25.2 to -17.4 | 15.65 |
| Gate stubs | 171.3 to 174.7; 226.1 to 229.5 | -29.9 to -17.4 | 20.30, 20.07; underside 16.00 |

**The street front's curve,** v at u: 118.7 is 15.05; 127 is 15.8; 135 is 16.55; 143 is 17.05; 151 is 17.4; 159 is 17.55; 167 is 17.5; 175 is 17.3; 183 is 16.9; 190.4 is 16.05.

**Rooftop rooms,** `wall_cream` with `roof_grey` tops:

- Two low rooms, u 106.9 to 120.0 and 174.2 to 187.1, v 1.7 to 8.7, top 26.82. Two high ones, u 114.2 to 120.0 and 174.2 to 180.1, v -4.7 to 1.7, top 27.80.
- Two pens open above the deck, u 106.9 to 114.2 and 180.1 to 187.1, v -4.7 to 1.7, walls 0.25 m thick, top 26.80. A round tank in the south one, middle 184.5, -2.8, 3.0 m across, top 28.70.

**Airside walls** (M, 0.3 m), `wall_cream`:

| Opening | u | e |
|---|---|---|
| **Glass wall** | 146.9 to 229.0, 27 bays of 3.04 m | 17.30 to 23.90; level bars at 19.0, 20.5, 22.0, 23.3 |
| Low row of panes under it | 188.0 to 224.0, 1.5 m panes | 14.30 to 15.40 |
| Wall below that row | 170 to 226.1 | shaded to 0.75 |
| Upper window, north block | 125.5 to 143.7 | 22.00 to 23.20 |
| Corridor window | 104.5 to 143.7, a pale post every 3.0 m | 17.80 to 19.00 |

- The glass wall sits 0.15 m behind the wall's face, with that reveal cut as geometry.
- **Corridor:** underside 15.85. West of u 103.6 it is open beneath, with two piers at u 92 and 98. A white box stands under it, u 97.0 to 103.6, e 13.5 to 15.3 (M).
- **Sheds:** a white edge 1.0 m high at the front, open and dark below, 3 m deep (S), a low white kick 0.7 m high above G. Sides closed.

**Street side** (F, October 2024 and March 2026):

- Bulge: green glass from 16.60 to 21.60 in seven rows, bays 2.9 m, pale bars; rim `metal`. Under it a `dark_gap` band 0.5 m high, then `grey_panel` to the ground, with dark entrance glass from u 150 to 188, up to 15.4.
- Upper wall and north end: `wall_cream`, large panels 3.0 by 1.5 m, joints in the image. One dark louvre strip, u 119 to 150, e 21.9 to 23.2.
- Canopy: `metal` edge, `canopy_under` below, four round posts 0.8 m at v 20.5.
- Back wall of the south block, v -3.1: one window strip, u 193 to 228, e 21.4 to 22.9.

# The joint with Terminal B

Terminal B's link ends in a closed, square face at u 230.0 (its U -293.0), v -17.3 to -3.2, roof at e 22.2 to 22.6.

- **This building's south wall stands at u 230.20.** The link runs 0.20 m into it, behind a closed wall 3.5 m taller. So rounding of either position (0.05 m) opens no slit.
- **No two faces share a plane:** v -17.4 against -17.3 in front, -3.1 against -3.2 behind, 0.10 m each. The glass ribbon of the link stands 0.2 m further back.
- **Same paint:** `wall_cream` here is Terminal B's `#C9C5BC`, roughness 0.88, no image and no glow. In the film the two walls differ by 6 L* at most, and this one is the lighter.
- The second gate stub ends at u 229.5, clear of Terminal B's first at u 276.9.
- Terminal B's model and script are not touched.

# Footprint, neighbours and OSM ids

- **Hide** way/157607670, way/1065764165, way/1065764146, way/1091758232, way/95002423 and way/758474944. The first five are drawn in the app today, with their parts (seen for this brief). The sixth is the roof of the international building's street canopy, u 152 to 187, v 16 to 21. It stood inside the model's canopy and showed over it with flattening off.
- **Stay drawn:** the car park, way/25356322, with its landing at the bridge; the plant block, way/95002422, u 207 to 240, v 2.5 to 21, which clears the south block by 5.6 m.
- The model covers all six outlines.

Entry in `scenery/KSJC/manifest.json`, written by `common/manifest.py`. The other entries and `cameraPosition` stay. **The airport's `version` stays 1.2.0,** the number the hangar row brought: the row, Terminal A and the rental-car garage are published together, once.

```json
{
  "id": "terminal-a",
  "modelFile": "terminal-a.glb",
  "scale": 1,
  "position": { "lat": 37.3677999, "lon": -121.9285454, "height": 0, "rotation": 138.85 },
  "replaces": ["way/157607670", "way/1065764165", "way/1065764146", "way/1091758232", "way/95002423", "way/758474944"]
}
```

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All masses, rims, tiers, glass steps, the front's wedge and sill, undercroft with columns, tan screen, plant and pier screens, walkways, stubs, link, sheds, canopies, stairs, bridge, glass wall's reveal; windows and doors as flush cells |
| **Image** | Red courses with their strips and lines, pane bars, screen posts and rails, panel joints, ribs |
| **Left out** | Moving bridges, masts, aerials, rails, ladders, wall lamps, pipes, bollards, planters, flagpoles, signs, trees, vehicles, everything inside |

# Materials

Twelve, the guide's limit. All opaque, single-sided and metallic 0. Reflection is `specularColorFactor`.

| Material | Used on | Base colour | Roughness, reflection | Sun target, L* |
|---|---|---|---|---|
| `roof_white` | Front hall, main hall, tiers, canopies, sheds | `#DDDBD7`, as Terminal B | 0.90, 1 | 71 |
| `roof_grey` | Pier, link, walkways; international roofs shaded 0.88 in vertex colour | `#C0BCB3` | 0.90, 1 | 59 |
| `wall_cream` | International building, stairs, ends | `#C9C5BC`, as Terminal B | 0.88, 1 | 62 |
| `pier_wall` | Pier, link, walkways, pier screens: the same paint with a floodlight glow | `#C9C5BC` | 0.88, 1 | 62 |
| `metal` | Fascia, lips, canopy edges, plant | `#A6AAAC` | 0.60, 1; its level tops are painted `roof_grey` | 52 |
| `grey_panel` | Sill, street podium, pavement | `#868A8C` | 0.85, 1 | 39 |
| `red_panel` | Courses; strips in the image `#2B3138`, lines `#E4E5E3` | `#A18380` | 0.60, 1 | 40 on a panel, C* at most 18 |
| `tan_screen` | Screen on the front hall | `#968D83`, posts 0.80 of it | 0.90, 1 | 42, C* at most 8 |
| `green_glass` | Upper pane, one lower pane; street bulge in `#7E9A95` | `#3F5753` | 0.15, 2.3 | 20 to 45 |
| `dark_glass` | All other glass | `#14191C` foot to `#2A3338` head, bars `#7F858A` | 0.15, 2.3. The strength 2.3 is a `specularFactor` of 0.3 times a colour of 7.667, so that glass seen along the wall does not turn white | 14 to 45 |
| `dark_gap` | Undercroft, open bays, sheds, louvres | `#3A3C3E` | 0.90, 1 | under 30 |
| `canopy_under` | Soffits; columns and posts by vertex colour in `#7F858A`, unlit | `#E4E5E3` | 0.70, 1 | in shade only |

- Where "Parts and sizes" says `wall_cream` on pier, link, walkway or north corridor, take `pier_wall`. Where it says `steel`, take `canopy_under` shaded as above: a glow image with a dark spot keeps the posts unlit.
- **Where the colours come from:** the film of December 2025 is overcast and hazy, so only each part's brightness against the international wall counts, with the haze taken off: fascia 0.63, tan screen 0.38, sill 0.33, red walls 0.24 with their dark strips. The roofs' ratio is NAIP's of 2022, 1.4 to 1. The bases are worked back from the targets by the guide's 0.58 rule.
- The street film of 2024 gives the red panels L* 44 to 46 and C* 13 to 15 in sun. The `#7E544F` seen in photos would come out near black as a base.
- White measured 2 to 4 L* over the rule on Terminal B. Judge colour in the app only, and change only the base that misses. White panels vary by 1.5 L* at most in vertex colour, by whole bays. Contact darkening as in the guide's section 8, from G(u).

**Images:** six at most, drawn by the script, none over 1024 px: glass sheet, colour and glow; red course tile, one course high; panel tile (joints, ribs, screen posts); floodlight glow; relief for ribs. Tangents wherever there is relief.

# Night

Emissive means lit after dusk; values are linear. Sources: film of a night landing, May 2025; dusk film published in April 2021.

| Part | Level and tone | Basis |
|---|---|---|
| `pier_wall` | Floodlit by the apron masts: 0.12 of its own colour at the top of the wall falling to 0.11 at the ground, soft, neutral: (0.071, 0.067, 0.060) at the top | F; level S |
| Pier and link glass | 0.45 warm, 70 percent lit in whole bays | F |
| **International glass wall** | 0.60 warm in 90 percent of the bays and 0.40 in the rest; no bay is dark; head 1.0 to foot 0.65, bars 0: the brightest part | F |
| Front hall, lower pane | 0.30 warm, 60 percent lit in runs of whole bays | F |
| Front hall, upper pane | 0.05 neutral, even: (0.050, 0.047, 0.043) | S |
| Corridor and upper window | 0.35 neutral | S |
| Street bulge | 0.45 neutral | F |
| `canopy_under`, shopfronts, entrances | 0.60 neutral | F |
| Bridge window | 0.45 neutral | S |
| Red walls, tan screen, sheds, undercroft, skylights, roofs, `wall_cream` | 0 | |

By day nothing glows. The still at noon proves it.

# Building and judging

## Traps to expect

- **Hidden level faces.** The main deck lies 0.1 m behind the front hall's; tiers hide behind tiers. Keep the falls given. Name in `LEVELS_LEFT` only what a still has cleared.
- **Thin stripes at 1,080 m.** Fascia, panes and sill are 2 to 4 pixels high at 60 degrees. The pale lines of the red courses are a tenth of a pixel: let the image's smaller sizes blend them, and lower their contrast if they crawl.
- **The front's wedge turns the 45 degree corners.** Build its section once as "out" and e on mitred outlines, so no crack opens at u ±42.3.
- **The mesh is 540 m long.** Test joints in float32, as the GLB stores them.
- `measure.flicker` compares all pairs: sort by bounding box first.

## Budget and stages

Front hall 3,000 triangles; main hall, tiers and bridge 4,000; canopies and stairs 4,000; pier with screens and units 4,000; link and walkways 2,000; international building 6,000. **Aim for 23,000; the limit is 150,000. The GLB stays under 5 MB, aim 2.**

- **Run 1, shape.** First all masses in one grey with the manifest entry, judged on stills 1, 2, 5 and 11 and gates 1 to 11. Then every part and flush cell, judged on stills 1 to 4 and 7 to 13 and on all gates but 14 and 15.
- **Run 2, look.** Images, colours and glow, all stills and gates; then the app: install, ground, colours, joint.

## Stills

Cameras in u, v, e. **Solved** ones go into `views.photo`: yaw anticlockwise from +u. Frames are fetched from the [film](https://www.youtube.com/watch?v=giqxkGjzjQk), 1920 by 1080; nothing of it is committed. Cameras 7 to 13 and 4 were tried in the app for this brief: none stands in a building or behind one.

| Still | Camera | Compare with |
|---|---|---|
| **1. From a departing aircraft, south part** | Solved, 2.3 px: eye 146.8, -313.2, 25.9; yaw 92.17, pitch 6.50, roll -7.45; focal 1816; crop 0, 560, 1920, 1000; overcast | Frame at 48.2 s. **The main view.** Check: roof corners on pixels 527, 829 (60, -17.6, 22.2); 803, 769 (103.8, -6.8, 26.05); 1572, 668 (230.5, -17.4, 26.1) |
| 1b. The same, front hall | Eye 5.1, -328.2, 33.8; yaw 89.38, pitch 6.30, roll -10.62; focal 1854; overcast. True for u -45 to 45 only; at the ends it reads up to 1 m low | Frame at 49.6 s |
| **2. The same, pier** | Eye -182.6, -306.7, 53.6; yaw 87.85, pitch 7.02, roll -12.17; focal 1858; crop 900, 740, 1920, 1080; overcast | Frame at 51.6 s |
| **3. From the cab, day, dusk and night** | Eye 698.0, -861.3, 40.0; aimed at 0, -20, 17; 60 and 15 degrees wide; 15 wide aimed at -210 and at 180 too | The order above |
| 4. Same field | Eye 60, -337, at e 17.3 and 52.3, aimed at 0, -10, 19; and 1 km on bearing 229 from u 0, 15 wide | Stripes, screen, no crawl |
| 5. Plan | Straight down, two of 330 m, middles u -150 and 100 | NAIP 2024 and 2022 |
| 6. Across the field | 3 km on bearing 229, e 22, as a silhouette | Low line, a step up in the middle, a taller block at the right |
| 7. Street, main building | Eye 85, 46, 16.3; aimed at -10, 20, 20.3; and from -120, 46, 16.3 at -20, 22, 20.3 | [Walk of 2024](https://www.youtube.com/watch?v=ZCg540IwePk) at 360 s |
| 8. Street, international building | Eye 205, 46, 17.3; aimed at 140, 12, 20.3; and from 88, 46, 16.3 at 135, 12, 20.3 | The same walk at 344 s; [walk of March 2026](https://www.youtube.com/watch?v=rdvvwXz2fjU) at 80 to 100 s |
| 9. Close, front | Eye 35, -105, 26.3; aimed at 5, -30, 20.3 | Wedge, sill, screen |
| 10. Close, pier and link | Eye -190, -110, 24.3; aimed at -215, -35, 19.3; and from -70, -75, 22.3 at -105, -20, 18.3 | [Dusk film](https://www.youtube.com/watch?v=j_pMzvOY3X0), first 100 s |
| **11. The joint** | Eye 250, -70, 26.3 at 226, -14, 20.3; eye 250, 32, 32.3 at 228, -4, 21.3; eye 240, -20, 52.3 at 229, -8, 22.3. By day and at night, **in the app** with Terminal B installed | No slit, no flicker, one paint |
| 12. Tiers | Eye 40, 75, 57.3; aimed at 0, 10, 21.3 | Four steps of one course each |
| 13. North end | Eye -345, -60, 24.3; aimed at -280, -25, 18.3 | Corridor, door box |

**For the owner, from the app:** stills 3 by day, dusk and night, 4 low, 7, 8, 9 and 11.

## Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 150,000) and `hidden_levels`. "Near" is within 0.10 m; M and F parts within 0.25 m, S parts as built. Values are e.

1. Triangles at most 150,000; GLB at most 5 MB; at most 6 images and 12 materials; largest side 1024 px.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents: 0 of each.
3. Extent: u -309.0 to 230.2, v -45.1 to 52.6, lowest point e 5.8, highest 28.7.
4. Rays down at u 0 and v -34, -13, 0, 18, 27, 31.5, 40: 22.00, 21.95, 24.80, 24.80, 23.50, 22.05, 20.60.
5. **Level:** the main deck at u -70 and 70, v -12, differs by at most 0.02.
6. Rays down at (64, 0), (60, 15), (89, 9), (89, 13), (-89, 17): 20.65, 16.70, 16.50, 14.85, 12.6 within 0.15.
7. Pier at u -230 and v -40, -27, and at (-255, -20): 19.67, 20.20, 19.90. Screens' tops 22.00 at five places.
8. **The link climbs:** roof at (-118, -31) 19.65 and at (-98, -14) 20.65; underside at the same points 13.80 and 15.00.
9. International building at (150, 0), (200, -10), (120, -9), (150, 14), (170, 20), (130, -20): 25.45, 25.45, 21.10, 21.12, 16.65, 16.25.
10. **The wedge:** level rays along +v at u 10 and e 21.5, 19.3, 18.6, 16.5, 15.5 meet v -37.6, -36.9, -37.3, -36.1, -38.6, and in this order `metal`, `green_glass`, `dark_glass`, `dark_glass`, `grey_panel`.
11. **The joint:** with `scenery/KSJC/terminal-b.glb` read in at its own place, its least u is 230.00 within 0.06, this wall stands at 230.20, and no face of one lies within 0.05 m of a parallel face of the other. Rays along -u from u 240, v -17 to -3.5, e 23 to 26, meet this wall at 230.20. Rays along +v at u 230.1 and 229.9 from v -25, e 13 to 22, meet it at -17.4.
12. A ray along +v at u 0 and e 24 meets `tan_screen` at v -32.5; at u 42 it passes and meets `red_panel` at v -4.8.
13. Counts: 5 pier screens, 16 units inside, 4 walkways, 2 stubs, 4 tiers, 6 skylights, 27 bays in the glass wall.
14. Red tile: on the fourth tier strips start at 19.60, 18.15 and 16.70, within 0.03.
15. Glow: none on `wall_cream`, `red_panel`, `tan_screen`, `roof_white`, `roof_grey`, `metal`, `dark_gap`; `pier_wall` at most 0.075 in any channel. Both glasses reflect 2.3. The strength 2.3 is a `specularFactor` of 0.3 times a colour of 7.667, so that glass seen along the wall does not turn white.
16. `manifest.json` after all KSJC scripts install, in any order: every earlier entry kept, `terminal-a` added, version 1.2.0, `cameraPosition` unchanged; `check_scenery.py --strict scenery/KSJC` passes.
17. **Three gates are proved by breaking them:** move the south wall to u 229.5 (11 fails), drop the tan screen (12 fails), make the link level (8 fails).

If a count or a height here disagrees with the tables above, the tables win: report it and correct the gate.

## Calibration: measured once and recorded

18. Stills 1, 1b and 2 over their frames: roof edges, sill, windows, screen, tiers, expected within 4 pixels. Record the misses.
19. Triangles by part, build time, GLB size.
20. In the app, sun: the targets under "Materials", each within 4 L*; `roof_white` at most 8 L* over the lightest OSM wall and never over 80.
21. **At the joint, sun and shade:** this wall and Terminal B's link differ by at most 2 L* and 2 C*.
22. Glass from the cab at noon L* 14 to 45, the front hall's lower pane 11 to 45 since it leans out, in low sun never over 65. At night no pane is brighter than a lit OSM window; pier walls L* 25 to 40 and under every lit pane; unlit white roofs under L* 17 with night darkening on.
23. **Movement:** from the cab at 15 degrees, stills 0.5 m and 1 m apart. Note any stripe that crawls.

## In the app

24. **Ground first, and a gate.** Read on this branch for this brief, metres elevation as the app draws it:

| Point u, v | Flattening on | Flattening off |
|---|---|---|
| **200, -60, the origin** | **13.13** | **12.58** |
| 523, -40, Terminal B's origin | 14.07 | 13.57 |
| -290, -60 | 12.12 | 11.12 |
| 0, -60 | 12.64 | 11.71 |
| 0, 42, the street | 12.68 | 10.80 |
| 229, -30 | 13.21 | 12.87 |

- Read both origins on every load, and trust the load only when both are near these figures. `height` stays 0. A miss over 0.10 m is reported before any height is changed.
- With flattening off the street side stands free down to its skirt. That is right.

25. Order: cab at noon, sun under 10 degrees, dusk, night with darkening on and off; 40 m, 300 m, 1 km, 3 km on bearing 229; straight down with the model off and on.
26. Ground line all round with flattening on and off: no gap, nothing floating, no bright roof picture in the undercroft, under the link or under the canopies.
27. None of the six OSM buildings shows. The car park still does, and the bridge meets it without a gap.
28. The tower still passes its own view from the cab, since the airport is published as one.

# Built differently

| Point | Built, and why |
|---|---|
| Steps beside the tiers | `roof_white` tops and red walls, not `dark_glass` (NAIP 2022, walk of 2024) |
| Skylights | 4.0 m wide, 2.65 m apart and interlocking (NAIP 2022) |
| Front hall's short sides | Closed `metal` walls; the glass stops 0.62 m short |
| Undercroft floor | Out to 0.9 m, not 0, still under the sill: it hides more of the white roof edge in the satellite picture |
| Decks of the four large roofs | They fall 0.09 m within 4 m of the edge, not 0.10 m to the middle. From the cab, 1 degree above them, the slower fall drew dashes on the fascia |
| Lower pane, front hall | `#262E33` at the foot, not `#14191C`: it leans out and mirrors the ground, and measured L* 10.8 |
| Low row of panes under the glass wall | `green_glass` in the street bulge's colour: the film shows them pale. Unlit |
| Shading under that row | It ends behind the southern gate stub, so that the wall keeps its paint at the joint |
| Panel tone | White panels vary by 0.6 percent of their colour, not 1.5 L* |
| Street canopy | A pavement under it like the kerb's, v 16.9 to 21.4 |
| Ground floor next to the shopfront | Grey panels, not dark wall with piers (walk of 2024) |
| Rim of the main hall over the front hall | White, not red |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Pier windows north of u -200 | Two bands as given; the northern one is chosen |
| Back and north walls of the pier; end walls of the main building | Plain, one band on each head; red over `wall_cream` |
| Upper pane above e 19.5: angle | Goes on at the measured slope |
| Pane widths of the front; depth of undercroft, open bays and sheds; ground floor under the tiers; shopfront | As given |
| True colours in clear light, airside | From the film's ratios |
| Strength of the floodlight; how much glass is lit | 0.12 to 0.11; as in the night table |
| State after March 2026 | As described. The street works until 2028 change islands and shelters, not the building. Look for newer footage before release |
