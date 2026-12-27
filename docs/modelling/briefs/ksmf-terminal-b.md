# Brief: KSMF Terminal B

Issue TC3D-648 (Model KSMF: Terminal B). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Terminal B" chapter of the KSMF dossier](../dossiers/ksmf.md#terminal-b). Read [the modelling guide](../README.md) and [the KSMF lessons](../ksmf.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is worked out for this brief from two of those sources together. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- **No number comes from Esri, Google or Bing.** The roof, the walls and the kerbs were measured again on the lidar and the NAIP photos of 2024 and 2022, the fronts on three solved ground photos.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No lettering, no logo, no flag, no sign, no cars. The red rabbit in the hall is an artwork: nothing red, no shape, no glow in its place.
- **The building as it stands today.** The photos of 23 October 2026 show the roof, the louvres and the kerbs as the lidar of 2019 has them.

| | |
|---|---|
| Script | `scripts/scenery/ksmf/terminal_b.py`, started from `scripts/scenery/ksfo/international_terminal.py` |
| Output in `scenery/KSMF/` | `terminal-b.glb`, and a new `card.webp` |
| Origin, at ground level | Middle of the glass spine, 38.691749, -121.591464 |
| Real ground there | 8.25 m elevation: the south plaza. That is 1.10 m over the tower's ground |
| Blender +X is **u**, bearing | 90.7, from Garage 2 toward Garage 1 |
| Blender +Y is **v**, bearing | 0.7, away from the tower |
| Manifest `rotation`, and the axis for `views.at` | 90.7 |
| Manifest `height` | 0. See "In the app" for the ground check |
| Skirt | 5 m, to -5.0, on every wall and column that meets the ground |

Heights are metres above the plaza. "|u|" means both sides, mirrored about u 0. The halves agree within 0.2 m in the lidar.

## Rulings

| Point | Ruling and reason |
|---|---|
| Departures road | **The deck beside the building is part of the model,** v -65.0 to 74.5, both sides. The canopies stand on it, and without it they would hang 11 m up on stilts |
| The road beyond | **Not built.** Both ends of each road are cut square. The ramps and the loop in the north stay in the satellite picture |
| Footbridge to Garage 2 | **Not built:** another item. "Joints left closed" says how the wall is shut |
| Walkway to Concourse B | **Not built:** TC3D-647 (Model KSMF: walkway from Terminal B to Concourse B) |
| Footbridge to Garage 1 | **Built,** with the plain stair tower it ends in, behind one constant `EAST_BRIDGE = True`. No other item has it |
| People mover track | Not built. The station's north end is closed with a dark opening. The cab cannot see the track: the building hides it |
| Roof over the front terrace | **Closed panels on open ribs.** The real one is a fine grating. The laser went through it at 17 of 100 points, so from above it is nearly solid. Its openings are too small to cut |
| Obstruction lights | **None.** The FAA obstacle file has no record for this building |

## What a controller and a pilot notice

The cab's eye is at u 42.35, v -125.93, 39.1 m above this model's ground. It looks down on everything here.

| Part | Distance | Bearing | Below the horizon |
|---|---|---|---|
| Near corner of the east deck | 75 m | 27 | 25 degrees |
| Edge of the front roof, east wing | 82 m | 348 | 10.5 |
| Foot of the glass, east wing | 97 m | 349 | 24 |
| Top of the spine, south end | 97 m | 335 | 6.5 |
| Origin | 138 m | 342 | 16 |
| Far corner of the flat-roofed block | 216 m | 334 | 3.6 |
| End of the station | 233 m | 350 | 3.9 |

- **The front is nearer than the 172 m of the survey,** which runs to the middle of the OSM outline. At 97 m one metre is 17 pixels at 60 degrees, and 75 at 15. The south front, the front roof and the east deck are therefore built to the look guide's "Close" column.
- **The front roof hides the glass above about 21 m.** All eleven louvres show.
- Hidden from the cab: the west, north and east walls, everything under the decks, the station below its roof.

| Order | From the cab | Care |
|---|---|---|
| 1 | Pale arched strips, high and low in turn, with dark window bands between | Exact arcs, crisp edges, true steps |
| 2 | The green glass spine with its pale grid | Grid at its true pitch |
| 3 | The white curved edge of the front roof, and the level louvres under it | Every blade at its height |
| 4 | Folded canopies on the raised deck | Shape and place |
| 5 | White flat roofs behind | Plain, never over L* 80 |
| Plain | West, east and north walls, under the decks, the stair tower | Flat faces, joints in the image |

## Six things that must be right

1. **Each wing is five strips and a front roof.** The high ones are 2.7 m over the low ones, and overhang them.
2. **Every wing arch has its top at |u| 24 to 26,** nearer the spine than its middle. The outer edge is 4.2 to 4.6 m under the top, the inner one 1.1 to 1.4 m.
3. **The spine is higher than both** and has an arc of its own.
4. **The front roof reaches 8 m past the glass** and stops 6 m short of the middle, so the spine's front stands free.
5. **The louvres are broad slanted plates,** 0.62 m of every 0.92 m. They read as pale bands with thin dark gaps, not as wires.
6. **The side walls stand upright to 6.7 m, then lean outward** by 9.5 degrees.

# Parts and sizes

## Arched strips

All L. An arch is a circle: `h = top - R + sqrt(R² - (|u| - c)²)`.

| Kind | c | top | R | Heights at \|u\| 9.4, 15, 20, 30, 40, 49, 52.7 |
|---|---|---|---|---|
| High | 25.62 | 26.55 | 95.0 | 25.16, 25.95, 26.38, 26.45, 25.46, 23.63, 22.61 |
| Low | 23.87 | 23.87 | 94.7 | 22.76, 23.45, 23.79, 23.67, 22.49, 20.47, 19.37 |
| Front roof | 24.09 | 23.78 | 90.7 | 22.58, 23.32, 23.69, 23.59, 22.37, 20.29, 19.15 |

| Strip, south to north | v | Kind | Outer edge, \|u\| | Inner edge, \|u\| |
|---|---|---|---|---|
| Front roof | -47.6 to -39.4 | front | 53.1 | 6.0 |
| 1 | -39.4 to -30.3 | low | 52.7 | 9.4 |
| 2 | -31.2 to -10.75 | **high** | 53.2 | 8.6 |
| 3 | -11.65 to 3.85 | low | 52.7 | 9.4 |
| 4 | 2.95 to 23.35 | **high** | 53.2 | 8.6 |
| 5 | 22.45 to 40.9 | low | 52.7 | 9.4 |

- **From |u| 49.0 outward every strip lies 0.10 m under its arc** (L). Draw a line 0.3 m wide at |u| 49.0 to 49.3, 0.75 of the roof's colour: both NAIP photos show it dark. The slope is one bevel 0.3 m wide, not a step.
- **Cut the arcs at the grid of posts,** every 3.083 m, starting from |u| 7.70. The error is 0.013 m. Shade smooth.
- **Edge band** of high and low strips, on their south and north ends: white, 1.10 m deep (M: 1.02 to 1.21 on three points). It follows the arc. Upright joints at every post line (M).
- **Underside:** parallel to the arc, 1.10 m under it, `white_panel` shaded 0.80.
- **Outer eave:** the side face slopes inward. Its top edge is the strip's edge and its foot is 1.55 m further in, on the underside (M: 1.4 to 1.5 m in three photos). Seen end-on the eave is a wedge with a sharp upper tip.
- **Window band under each high strip,** on both its long sides, from the spine's side wall at |u| 8.6 out to the hall's side wall: glass 0.9 m behind the edge band (S), from the low roof to the high strip's underside, 1.6 m. Posts 0.10 m wide on the 3.083 m grid (M: 26.0, 29.1, 32.1 and 35.3). Low roofs run on under the overhang to that glass, as the table's v figures have it.
- No seams, dots, hatches or gutters as geometry.

## Front roof

- **Rim:** a white frame all round, its top 0.40 m over the arc (L). It takes v -47.6 to -46.9 in front and |u| 51.0 to 53.1 outside (L), and |u| 6.0 to 6.7 inside (S). The front face is 1.20 m deep (M: 1.1 to 1.33), with upright joints on the post grid.
- **Both ends are straight in plan.** An earlier reading had slanted inner ends; the laser has none. Seen from the front, both ends slope in under the tip as the eaves do: 1.55 m outside, 1.0 m inside (S).
- **Panels** inside the rim: one closed skin 0.06 m thick on the arc, v -46.9 to -39.4, `roof_metal` shaded 0.75 on top and `white_panel` shaded 0.85 below.
- **Ribs under the skin** (M): one along v on every post line, 0.15 m wide and 0.35 m deep. Two thinner ones between, 0.08 by 0.15 m, 1.03 m apart. Four along u, 0.08 by 0.15 m, at v -45.4, -43.9, -42.4 and -40.9. All `steel`. Their tops go 0.02 m into the skin, so no two faces share a plane.
- **Dark beam** along v -39.4 to -39.0 under the south end of strip 1: its white edge band stands behind the front roof, 1.10 m deep, shaded 0.60.

## Spine

- **Roof** (L): `h = 28.24 - 43.5 + sqrt(43.5² - u²)`, |u| 0 to 9.35, v -39.8 to 40.1. It is 28.24 m in the middle and 27.22 at the edges. Nothing on the building is higher.
- **Glass grid** (N, both years): pale bars every 1.54 m across, one on u 0, and every 1.45 m along, every second one twice as wide. All of it is drawn in the image, not built.
- **Edge:** white, 0.45 m deep, all round.
- **Side walls:** |u| 8.6, from the wings' roofs up to 26.75 m, `wall_glass` with a bar on every second grid line. Between |u| 8.6 and 9.4 a level white gutter lies at 22.80 m beside low strips (L). High strips run right to the wall.
- **Front:** glass at v -39.3. Up to 22.0 m it is |u| 0 to 5.65; above, it widens to 9.35. A white ledge at 22.0 m, |u| 5.65 to 9.4, v -39.6 to -39.3, closes the step to the wings' glass below. A white frame 0.40 m wide runs up both upper sides and along the arc.
- **North end:** glass at v 39.9 from the link roof up.
- The small stair and rail on the west side of the roof are left out: 0.05 m bars.

## South front

| Part | Value | Basis |
|---|---|---|
| Glass of the wings | v **-39.6**, \|u\| 5.65 to the side wall. An earlier reading of -40.5 was the louvres' front | L |
| Top of the glass | Underside of strip 1: 22.8 m at \|u\| 24 | L, M |
| Posts | 13 a wing, 3.083 m apart, \|u\| 7.70 to 44.70; 0.12 m wide, v -39.95 to -39.6 | M, two photos |
| Side wall at the corner | \|u\| 46.2 from the ground to 6.7 m, then in a straight line to 48.4 at 19.8 m and on to the eave | M |
| Two round columns | \|u\| 5.65, v -39.95, 0.60 m across, ground to 22.0 m, `white_panel` | M |
| Solid grey band | 4.8 to 6.7 m, \|u\| 5.95 to the corner, flush, `spandrel` | M |
| Level bars, wings | 2.95, 4.8, 6.7, 7.8, 9.7, 11.55, 13.4, 15.3 and 17.15 m | M |
| Level bars, spine | 1.2, 3.05, 4.9 and 6.7 m, then every 1.87 m | M |
| Posts, spine | \|u\| 1.54 and 4.62 | M |
| Entrance | \|u\| 0 to 3.1, ground to 2.2 m: three pairs of glass doors, drawn | M, about 0.5 m |
| Pale pier, **west corner only** | u -47.7 to -46.3, v -39.6 to -38.6, to 9.6 m, `concrete` | M |

- Level bars are 0.06 m high and lie in the image and the relief only. The south posts are geometry.
- The dusk photo reads the east wing 1.5 m too far out. The photo of 23 October 2026 has its posts at the mirror image of the west ones, and that is built.

**Louvres.** Each blade is a closed plate 0.08 m thick, its lower edge outside and its upper edge inside.

| | Wings | Spine |
|---|---|---|
| Blades | **11** | **22** |
| Outer lower edge, height | 9.22 + 0.92 k, k 0 to 10: 9.22 to 18.42 m | 7.42 + 0.92 k, k 0 to 21: 7.42 to 26.74 m |
| Outer lower edge, v | -40.57 | -39.95 |
| Inner upper edge | 0.62 m higher, v -40.07 | 0.55 m higher, v -39.45 |
| Along u | \|u\| 7.70 to 44.70 | -4.6 to 4.6 |

- Basis: pitch and slope from 100 laser points on the wings (L), counts from the dusk photo's brightness along the height (M). An earlier count of 19 blades, 1.07 m apart, on the spine was wrong.
- **The top blade of the wings is wider:** its upper edge is at 18.97 m, v -39.80 (L).
- Behind each blade, on every post line, one bracket 0.08 m wide from the post to the plate.
- One piece from end to end. No joints.

## Side walls

- Glass as the south front, on the same lean, |u| 46.2 to 48.4, v -39.6 to 40.9, up to the underside of each strip. West: louvres and glass seen in P-74 and in the dusk photo (M). East: the mirror image, not seen in any photo (I).
- **Louvres here too,** eight blades: heights 11.98 + 0.92 k, k 0 to 7. The outer lower edge stands 0.78 m outside the leaning glass, |u| 47.87 at 11.98 m (L), and the inner one 0.28 m. Along v from -38.5 to 30.9 and from 38.2 to 40.5.
- **The canopy's inner tip comes to |u| 47.9 at 11.8 m,** right under the lowest blade. Keep 0.10 m between them, in height.
- Posts and level bars in the image. Below 6.7 m the wall is behind the deck and plain `concrete`.

## Behind the arches

| Part | Plan | Height | Basis |
|---|---|---|---|
| Link roof | \|u\| 0 to **45.1**, v 40.9 to the block's wall at 49.0 (seen to 48.3) | 18.85 m; over \|u\| under 8 a low hump to 19.12 at u 0 | L |
| Its rims | At \|u\| 45.1, 0.3 m thick; along v 47.4 to 48.3 | 19.7 m; 19.3 m | L |
| Its end walls | \|u\| 45.1, from the ledge up, `white_panel` | | L |
| Ledge outside them | \|u\| 45.1 to 47.8, v 41.5 to 47.8 | 10.5 m | L |
| Flat-roofed block, walls | \|u\| 51.1, v 49.0 to 66.0 | | L |
| Its roof deck | \|u\| to 49.9, v 48.9 to 65.2 | 23.5 m, falling 0.1 m to its middle | L |
| Its raised shelf | From there to \|u\| 51.75, v 47.35 to 66.7 | 24.1 m, up a slope 0.5 m wide | L |
| Its rim | \|u\| 51.75 to 53.15, v 46.9 to 47.65 and 66.35 to 67.2 | Top **25.55 m**; inner face down to the shelf | L |
| Dish on it | Centre u -13.2, v 58.2, 3.4 m across, tilted 40 degrees toward the south, on a post | 24.0 to 27.4 m | L, N |
| Low box | u -16.7 to -13.2, v 48.95 to 52.25 | 24.6 m | L |
| Station, walls | \|u\| 13.1, v 66 to 101.5 | | L |
| Station, roof | \|u\| 14.1, v to 102.6 | 23.2 m at u 0, 23.05 at \|u\| 11, rim 23.45 | L |
| Two skylight boxes on it | 1.6 m square, centres u -4.8 and 4.2, v 89 | 24.05 m | L, N |

- **Rim of the block:** outer face 1.6 m deep (S), then a soffit back to the wall at 22.9 m, rising 1 m. White.
- **Rim of the station roof:** outer face down to 21.9 m (L), then back to the wall.
- **Window band under the block's rim,** west and east walls: 19.2 to 22.9 m, bars at 19.95, 20.85 and 21.8 m. The laser has solid wall up to 19.2 m and only those lines above (L).
- **North wall of the block:** glass from 6.7 to 17.2 m, bars at 8.0, 9.8, 11.7, 14.4 and 16.2 m, |u| 14.5 to 50. The laser has returns at those heights and hardly any between (L; that it is glass is I). White panel above, `concrete` below. An earlier version had plain panels here.
- **Station side walls:** glass from 13.8 to 19.9 m, v 76.4 to 101 (N 2022, east side; west I). The rest white panel. On the west side the walkway's connector now stands in front of it, v 66 to 101.5, from 11.6 to 18.95 m: only the top 0.95 m of that glass still shows, over the connector's roof.
- **Station north end:** white panel with one opening, |u| 0 to 7.3, 11.9 to 19.9 m: a flush face in `dark_gap`.
- **Dock roofs, north-east:** white slab at 5.05 m, u 13.2 to 49.7, v 66.0 to 69.0; second one at 4.70 m by the first, rising to 4.80 outside, u 32.5 to 50.4, v 69.0 to 77.1. Both 0.5 m thick, on a dark wall 1 m behind their edges. The real yard falls to -1.3 m there; the skirt covers it.

## Decks and canopies

Both sides alike.

| Part | Plan | Height | Basis |
|---|---|---|---|
| Kerb, footway | From the building to \|u\| 58.0; south of the building from \|u\| 48.8, north of the block from 50.5 | 6.70 m | L |
| Road | \|u\| 58.0 to 71.6 | 6.47 m at the kerb, falling evenly to 6.25 | L |
| Deck, ends | v **-65.0** and **74.5** | | L |
| Outer wall | \|u\| 71.6 to 72.4 | Top 7.40 m | L |
| End and inner walls | At v -65.0, \|u\| 48.8 to 61.6; at 74.5, 50.5 to 61.6; the inner sides beyond the building; 0.35 m thick | Top 7.50 m | L, M |
| Cut ends of the road | \|u\| 61.6 to 72.4 at both v | No wall across them | S |
| Edge beam | Outer face down to 5.90 m, with a step 0.15 m deep at 6.85; the underside then slopes to 5.40 m in 2.5 m | | M |
| Columns | Round, 1.4 m across; \|u\| 53.0, 62.0 and 70.5; v -63.0, then every 12.5 m to 74.0 | Ground to 5.40 m | Width M; rows S |

- **Two lane lines** on the road: |u| 63.4 and 67.4, 0.15 m wide, 3 m long every 9 m, in `#D4CFC4` (the first M, the second and the lengths S). Cut them into the deck's own faces and colour them by vertex colour. No arrows, no crossings.
- **Floor under the deck:** 0.30 m, `dark_gap`, from the building to |u| 78.2, falling 0.05 m outward, with a front face as skirt.

**Upper canopies.** v -55.6 to 31.0 and 37.8 to 48.0, with a gap for the footbridge (L).

| \|u\| | 47.9 | 49 | 50 | 51 | 52 | 52.8 | 53.5 | 54.5 | 55.5 | 57 | 59.0 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Top, m | 11.85 | 11.66 | 11.50 | 11.30 | 11.05 | **10.90** | 11.17 | 11.40 | 11.55 | 11.72 | 11.82 |

- Closed skin 0.30 m thick at the valley and 0.18 m at both tips (M, about 0.05 m). Edges `white_panel`.
- **Ribs under it,** 0.15 m wide and 0.30 m deep: at both ends and every 7.0 m between, from v -50.4 (M).
- **One row of posts under the valley,** round, 0.50 m: v -55.0 (M), then -43.5, -29.5, -15.5, -1.5, 12.5 and 26.5; north part 39.5 and 46.5 (S).

**Lower canopies.** v -38.4 to 55.6, all in one (L), under the footbridge too.

| \|u\| | 72.4 | 73.0 | 74.0 | 75.0 | 76.0 | 77.0 | 78.6 |
|---|---|---|---|---|---|---|---|
| Top, m | 5.00 | 5.17 | 5.35 | 5.46 | 5.53 | 5.55 | 5.48 |

- Skin 0.20 m thick. Round posts 0.30 m, |u| 76.0, every 12.5 m from v -36 (S).

## East footbridge and stair tower

- **Bridge** (L): v 31.35 to 37.70, u from the side wall to 117.5. Roof 17.60 m at u 56, falling evenly to 17.20 at 117; both long edges 0.2 m higher. Underside 12.3 m, level.
- **Sides** (M, on the west one, which is built the same): white band down to 16.8 m, glass 16.8 to 13.3 m, white band below. Posts every 3.08 m, bars at 14.3 and 16.15 m, in the image. No diagonals.
- **One pair of columns** in the image's gap between the roads: `concrete`, 1.0 m round, u 95.0, v 32.5 and 36.5 (N shows one row at u 95; width S).
- **Stair tower** (L): plain white block, u 118.1 to 125.8, v 25.6 to 47.1, flat roof 20.1 m with a rim to 20.5. It reaches 2.5 m into Garage 1's OSM outline, which hides the joint. If the still from above shows no Garage 1, report it.

## Joints left closed

| Joint | Closed with | Later |
|---|---|---|
| Garage 2's footbridge, west wall, v 31.0 to 38.1 | One flush panel, `louvre`, from 12.3 to 17.8 m, 0.10 m outside the glass and leaning with it. Wall glass goes on above and below. The louvres stop 0.1 m short on both sides | The bridge's end covers 31.35 to 37.70 and 12.3 to 17.8 |
| Walkway to Concourse B, north wall of the block, west of the station | **Nothing marks it:** the north wall's glass and panels run through | Its connector covers u -25.1 to -13.4 from 11.6 to 18.95 m, and the station's west wall up to v 101.5. Its [own model](ksmf-walkway.md) runs into both closed walls; nothing here changes |
| People mover | `dark_gap` face in the station's north end | No item |

- Keep the closed wall one plane from v 31.0 to 38.1 and from u -50 to -14.5, so that either item can butt against it.
- Upper and lower west canopies are complete, with the gap for the bridge as in the east. Under the missing bridge the gap stays open.

# Footprint, neighbours and OSM ids

| Id | What it is | Covered by |
|---|---|---|
| way/133659980 | Terminal B, halls, block and station | Halls, block and station. The outline runs 2.3 m past the station's real north end and 2.9 m past the block's north wall: open ground there |
| way/1342362528 | Lower canopy on the east kerb | East lower canopy |

- **Hide these two and nothing else.** way/133876450, way/1342362529 and way/190865370 are the footbridges and way/196464308 the departures road. None is a building, and none is drawn.
- **Stay drawn:** Parking Garage 1, way/25304315, from u 123; Parking Garage 2, way/1586661031, up to u -95. The model ends at u -78.6.
- **The tower model is 61 m from the nearest corner of the deck.** Its earth bank and this model never touch.

Entry in the shared `scenery/KSMF/manifest.json`, written by `common/manifest.py`. It has no `role`. The tower's entry and `cameraPosition` stay as they are. **The airport's `version` goes from 1.0.0 to 1.1.0:** the published 1.0.0 holds the tower only.

```json
{
  "id": "terminal-b",
  "modelFile": "terminal-b.glb",
  "scale": 1,
  "position": { "lat": 38.691749, "lon": -121.591464, "height": 0, "rotation": 90.7 },
  "replaces": ["way/133659980", "way/1342362528"]
}
```

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All arcs, edge bands, eaves, window bands, rim and ribs of the front roof, spine, south posts, columns, every louvre blade, rims, decks and walls, canopies with ribs and posts, bridge, dish |
| **Relief and colour in a tile** | Level bars, side and north posts, spine grid, panel joints, roof seams, deck joints |
| **Left out** | Rails, roof stairs, vents, hatches, snow guards, gutters, lamp posts, sign bridges, road signs, trees, planters, benches, plaza paving, fences, cars, buses, trains, everything inside |

- A tile is a small picture that repeats. The grating of the front roof falls under the look guide's exception for openings under 0.5 m, and is shown as a closed skin.
- **Distances:** at 100 m blades, posts and ribs read one by one. At 300 m the blades are 5 pixels apart. At 1 km they are 1.5 pixels apart and must merge to one tone. At 3 km only the arches, the spine and the white edge are left.

# Materials

Twelve, the guide's limit. All opaque and single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `roof_metal` | Arched strips, tops of both canopies, front roof's skin shaded 0.75 | `#C3C5C6`, relief from the seam tile | 0.90 | 1 |
| `white_panel` | Edge bands, eaves, frames, rims, round columns, upper canopy posts, bridge bands, walls of block, station and stair tower | `#D9DAD8`, from the panel tile | 0.50 | 1 |
| `flat_white` | Level roofs: block, link, station, bridge, dock, stair tower; level tops of rims; gutters | `#EBEBE8` | 0.90 | 1 |
| `louvre` | All blades, closing panel | `#B4B0A6` | 0.55 | 1 |
| `spandrel` | Grey band in the front | `#8F9498` | 0.50 | 1 |
| `wall_glass` | All upright glass | `#1E3034` at the foot of each pane to `#2A3338` at its head | 0.15 | 5.5 |
| `spine_glass` | Spine's roof only | Same glass; bars `#8E9A97` | 0.20 | 5.5 |
| `concrete` | Decks, deck walls, columns, pier, stair tower's foot | `#C9C5BC`; road and footway unshaded | 0.88 | 1 |
| `steel` | South posts, window posts, ribs, brackets, lower canopy posts | `#7F858A` | 0.55 | 1 |
| `dark_gap` | Floor under the deck, station's opening, dock walls | `#3A3C3E` | 0.90 | 1 |
| `canopy_soffit` | Underside of the upper canopies | `#D9DAD8` | 0.60 | 1 |
| `deck_soffit` | Underside of decks and lower canopies | `#C9C5BC` | 0.88 | 1 |

**Where the colours come from**

| Part | Reading | Taken |
|---|---|---|
| Arched roofs | NAIP 2024: 0.80 of the white flat roof beside them, neutral. NAIP 2022: 0.4 to 0.6 of it and bluish, the sky in a satin surface | L* 79, neutral. An older `#E2E0DE` came from Esri and is dropped |
| Front roof from above | NAIP 2024, seen from the south: L* 53 beside a roof of 73. NAIP 2022, seen from the east: white | Between the two |
| White edges | Photo of 23 October 2026, sun: `#E7E3D7`, L* 90 | The guide's white panel |
| Louvres | Same photo, sun: `#B5B0A2` and `#B7B4A4`, L* 72, C* 8 to 9 | A little lighter and greyer; C* 6 |
| Upright glass by day | Same photo: `#768585`, L* 54, with sky and hall in it | The guide's coated glass. The app adds the sky |
| Grey band | Dusk photo: 0.4 of the white edge beside it | `#8F9498` |
| Deck walls | Same October photo, sun: `#C2BDB2` | The guide's precast |
| Posts | October photo, shade: as dark as the soffit. Dusk photo: mid grey | `#7F858A` |

- NAIP's colours are not calibrated, and its whites are near their limit. So they serve for ratios only.
- **Worked out for the app, sun, by the guide's factor of 0.58:** `roof_metal` L* 60, `white_panel` 70, `flat_white` 72, `louvre` 55, `concrete` 60. Judge colour in the app only, and change only the base that misses.
- **Panes vary** by up to 3 L* in base colour. No blinds: these are halls.
- Contact darkening as in the guide's section 8 on every wall and column that meets the ground. Under eaves and canopies 0.80, fading out in 1.5 m.

## Images

Six, one of them 2048 px on its longer side. All are drawn by the script. No photo is used, not even as a pattern.

| Image | Size | Holds |
|---|---|---|
| Glass, colour | 1024 by 2048 | 12.33 m (four post bays, two and two: see "Night") by 24.0 m, from height 0 up. Bars at the front's heights, panes, sill to head tone |
| Glass, glow | 512 by 1024 | The same layout |
| Panel tile, colour | 1024 by 1024 | 12.33 m by 11.2 m: joints every 3.083 m upright and 1.87 m level, 0.92 of the panel, 0.03 m wide. Wraps both ways |
| Roof seams, relief | 512 by 512 | 4.0 m, a seam every 0.5 m. Seams run along u, down the slope (I: a standing seam has to drain). Strength 0.4 |
| Spine grid, colour | 512 by 512 | 6.16 m across by 5.80 m along. Bars 0.06 m, every second cross bar 0.12 m. Wraps both ways, with an upright bar on u 0 |
| Deck, colour | 512 by 512 | 12 m: joints every 6 m, soft tone differences of 2 L* |

- **Walls whose bars lie elsewhere** (north wall, window bands, bridge) take their height from the same glass image, shifted so that a bar falls within 0.15 m of the listed height. A remaining miss under 0.15 m stays.
- Small parts take one plain spot of an image. Tangents wherever there is relief. Record "drawn by the script" as the source.

# Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image. The one dusk photo sets the order: canopy undersides brightest, then the glass between the grey band and the louvres, then the ground floor, then the slits between the louvres. Its violet cast is not copied. Levels are S.

| Part | Level and tone | Hex |
|---|---|---|
| Ground floor glass, 0 to 4.8 m | 0.55 neutral, 85 percent lit in runs of whole bays | `#C4B5A0` |
| Grey band | 0 | |
| Departures hall, 6.7 to 9.3 m | 0.75 neutral, all lit | `#E1D0B8` |
| Behind the louvres, 9.3 to 19 m | 0.40 warm, even | `#AA906F` |
| Above the louvres to the roof | 0.45 warm: the wood ceiling, lit from below | `#B39876` |
| Window bands under the high strips | 0.35 warm | `#A08869` |
| Spine front | As the wings at the same height | |
| Spine roof | 0.12 neutral, one even factor over glass and bars, without an image | Factor (0.120, 0.101, 0.077) |
| West and east walls | As the south front | |
| North wall, station, block's window band, bridge | 0.40 cool | `#9BA0AA` |
| `canopy_soffit` | 0.70 neutral | Factor (0.700, 0.588, 0.448) |
| `deck_soffit` | 0.50 warm | Factor (0.500, 0.350, 0.200) |
| Everything else | 0 | |

- Each pane is at full level at its head and falls to 0.65 at its sill. Bars and posts stay 0.
- **The cool parts need their own place on the glow image.** Its four bays are two for the halls and two for the cool parts. Cut every glass wall at each second post, and start each piece at its own pair again; the pair's outer edges are bars, so no seam shows.
- **Louvres are dark lines across the glow.** So are the posts. No wall, roof or edge is floodlit.
- By day nothing glows. The still at noon proves it.

# Building and judging

## Traps to expect

- **The app's 4x anti-aliasing draws a hidden edge that touches a wall as dashes through it.** Here that is every roof deck behind a rim, and each low roof under a high strip. Flat roofs fall to their middle, and rims lean inside. The low roofs end at the window glass, 0.9 m behind the edge band.
- **The cab looks along the arches.** Facets on the front edge show there first. Smooth normals across, hard edges along.
- **Blades at 1 km are finer than two pixels.** If they crawl when the camera moves 1 m, first bring glass and blade closer in tone, never thinner blades.
- **Mirroring turns faces inside out.** Build one wing, mirror the points, and turn the order of the corners.
- **Two items meet here.** The west canopy's gap and the closed west wall are the next item's joint. Keep their sizes as named constants.
- `measure.flicker` compares all pairs: sort by bounding box first, as the KSFO script does.

## Budget

| Part | Triangles, about |
|---|---|
| Arched strips, edges, window bands | 5,000 |
| Front roof with ribs | 6,000 |
| Spine and south front | 4,000 |
| Louvres and brackets | 3,000 |
| Block, link, station, dish, dock | 2,000 |
| Decks, columns, walls | 4,000 |
| Canopies | 3,500 |
| Bridge and stair tower | 500 |

**Aim for 28,000; the limit is 150,000. The GLB stays under 5 MB, aim 2.5.** Twelve materials, six images.

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Masses | Strips, front roof as a slab, spine, block, link, station, decks, canopies, bridge. One grey. Manifest entry | Stills 1 to 4, 9, 10; tests 3 to 9 |
| 2. South side and roof | Edge bands, eaves, window bands, ribs, posts, louvres, spine frame | Stills 1 to 6 |
| 3. Kerbs and the rest | Deck walls, columns, canopy ribs and posts, side and north walls, dock, dish, joints | Stills 4, 7, 8 |
| 4. Materials and night | Images, colours, glow | All stills |
| 5. In the app | Install, ground check, colours, card | "In the app" |

## Stills

**Solved** cameras go into `views.photo` as given: eye in this model's metres, yaw anticlockwise from +X. The photos lie in `X:/dev/towercab-3d.wt/tc3d-544/.tmp/dossier/ph/`. That folder goes with its tree, so a missing file is fetched again from its link in the dossier.

| Still | Camera | Compare with |
|---|---|---|
| **1. South front** | Solved: eye -38.02, -121.68, 1.32; yaw 68.26, pitch 0.03, roll 0.10; focal 895 px on 1448 by 814; optical centre at pixel 755.6, 610.2, so `shift` (-0.0218, 0.1403) | `pop/i.jpg`, the dusk photo, undated. **Main view of the front.** Check: tips of the front roof on pixels 169, 354 and 1255, 454; top of the spine 806, 344. Trust the west half; the east half is up to 9 pixels off |
| **2. From the south-west, by day** | Solved: eye -191.55, -302.53, 20.15; yaw 25.70, pitch 1.40, roll -0.80; focal 3818 px on 3704 by 2083; crop 0, 1060, 640, 340 | `p4/i.jpg`, 23 October 2026. **Newest view of the front:** edge bands, window band, posts, louvres in sun, canopy. Sun on bearing 150. Check: tip of the front roof on pixel 427, 1163; end of the canopy's valley 494, 1262; corner of the deck wall 739, 1293. Garage 2 covers the lower left |
| 3. From the south-south-west, above | Solved: eye -89.75, -252.55, 31.15; yaw 107.80, pitch -16.50, roll -1.92; focal 3818 px on 3840 by 2160; crop 3200, 0, 640, 480 | `p74/i.jpg`, 23 October 2026: west deck, both canopies, west louvres. The bridge in it is not built. Check: corner of the deck wall on pixel 3530, 440 |
| **4. From the cab, day and night** | Eye 42.35, -125.93, 39.1; aimed at 0, 0, 16; 60 and 15 degrees wide, and 60 wide aimed at 60, -50, 6 | What is seen, in the order above |
| 5. Plan | Straight down, 260 m wide | NAIP 2024 and 2022, each with its lean: 0.46 m north and 0.28 m west for each metre of height |
| 6. Front roof from below | Eye 30, -70, 1.6; aimed at 30, -43, 23; 70 degrees | `pop`: ribs, cells, dark beam |
| 7. West kerb | Eye -95, -80, 9; aimed at -55, -10, 9; 60 degrees | `pop`, left edge; `p74` |
| 8. North side | Eye -70, 170, 30; aimed at 0, 66, 12; 60 degrees | No photo: closed walls, no gap, no mark |
| 9. Across the field | 3 km on bearings 170 and 260, 10 m high, as a silhouette | Two rows of arches with a taller middle |
| 10. Same field | 300 m and 1 km on bearing 215, 5 m and 40 m high | Edges, merging louvres |
| **11. The card picture** | Eye -90, -270, 50; aimed at 5, -60, 14; 50 degrees wide; sun in the south-west; **640 by 360**, WebP, at most 150 KB | Tower at the right, whole terminal beside it. Replaces the present card |

**For the owner, from the app:** stills 1 (at dusk), 2, 4 by day and by night, 10 at 300 m, and 11.

**To judge:** in 1 and 2 edge bands, louvres and posts within 3 pixels of the photo's on the west half of 1 and all of 2; in 4 the steps between strips as dark bands with posts, no facet on the front edge, blades straight and even; in 6 sky-pale cells between ribs, not a dark lid; in 10 no crawling lines.

## Measured tests

On the GLB read back from disk, beside `measure.standard` (limit 150,000) and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M parts within 0.25 m, S parts as built.

1. Triangles at most 150,000; GLB at most 5 MB; 6 images; longest side 2048 px; 12 materials.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents: 0 of each.
3. Bounding box: u -78.6 to 125.8, v -65.0 to 102.6, height -5.0 to 28.24.
4. Rays down on the high strips at v -20 and 13, |u| 12, 25.6, 40 and 48: 25.57, 26.55, 25.46 and 23.88 m.
5. The same on the low strips at v -35, -4 and 32: 23.12, 23.85, 22.49 and 20.74 m.
6. At |u| 51.5: high 22.86 m, low 19.65 m, both with the 0.10 m drop.
7. Front roof at v -43: 23.78 m at |u| 24.1; its rim at v -47.3: 24.18 m. Nothing met at u 0, v -43 above 0.4 m.
8. Spine: 28.24 m at u 0, 27.75 at |u| 6.5, 27.23 at 9.3.
9. Steps between strips lie at v -31.2, -10.75, 2.95 and 23.35.
10. Rays north at |u| 30 from v -60: heights 2, 5.7, 8 meet `wall_glass`, `spandrel`, `wall_glass` at v -39.6. At 23.2 m the front roof's rim is met first, at v -47.6.
11. **Blades:** a ray north at |u| 20 every 0.02 m from 9 to 19.2 m meets `louvre` in 11 runs, 0.92 m apart, each 0.60 to 0.72 m high. On the spine, 7.2 to 27.4 m at u 0: 22 runs.
12. South posts: 13 a wing, |u| 7.70 to 44.70.
13. Side wall: |u| 46.2 at 3 m on the south corner, 47.1 at 12 m, 48.4 at 19.8 m.
14. Link roof 18.85 m at |u| 30 and nothing at that height at |u| 46; block 23.5, shelf 24.1, rim 25.55; station 23.2 at u 0.
15. Canopies: 10.90 m at |u| 52.8, 11.82 at 58.9; lower 5.55 at 77. Nothing at 8 to 16 m between v 31.1 and 37.7 on the west side from u -79 to -50.
16. Deck 6.70 m at |u| 55, 6.36 at 65; its wall 7.40; its ends at v -65.0 and 74.5; underside 5.40.
17. Bridge roof 17.60 m at u 56 and 17.20 at 117; underside 12.3; its glass 13.3 to 16.8 m.
18. **West joint:** rays east at v 34.5 and heights 12.5 to 17.6 meet `louvre`; the north wall from u -50 to -14.5 has no opening and no step over 0.02 m.
19. No two faces in one plane within 0.02 m, or 0.05 m on faces wider than 20 m.
20. Canopy over west blade: at least 0.10 m apart everywhere.
21. Glow: none on `roof_metal`, `white_panel`, `louvre`, `spandrel`, `steel` and `concrete`. No red pixel in any image: hue between 340 and 20 degrees with C* over 10, count 0.
22. `manifest.json` after both scripts install, in either order: entries `tower` and `terminal-b`, version 1.1.0, `cameraPosition` unchanged.
23. **Two tests are proved by breaking them:** leave out one blade, and turn one mirrored strip inside out. Tests 11 and 2 must fail.

## In the app

24. **Ground first.** Read the drawn ground at nine points, with terrain flattening on and off. The real figures, against the origin, are 0.0 on the plaza, -0.4 west, -0.6 east and -0.1 north. The origin and both south corners of the glass must lie within 0.5 m of each other; then `height` stays 0. A larger miss is reported with its size before any height is changed.

| Point | Latitude, longitude |
|---|---|
| Origin | 38.691749, -121.591464 |
| Glass foot, south-west and south-east | 38.691397, -121.591998 and 38.691387, -121.590941 |
| Deck, south-west and south-east | 38.691171, -121.592301 and 38.691156, -121.590646 |
| Deck, north-west and north-east | 38.692423, -121.592281 and 38.692408, -121.590626 |
| Station, north end | 38.692668, -121.591450 |
| Plaza | 38.691209, -121.591472 |

25. Order: the cab's own view at the manifest's eye, noon, sun under 10 degrees, night with darkening on and off; 40 m, 300 m, 1 km and 3 km on bearing 215; straight down with the model off and on. OSM buildings in frame.
26. In sun: `roof_metal` L* 55 to 72, `white_panel` at most 8 L* over the lightest OSM wall facing the same way, `louvre` 50 to 66 and at least 6 under the edge band. No level roof over L* 80 at any hour.
27. Glass of the south front from the cab at noon L* 15 to 32; from 1 km 25 to 40 with b* -4 to -12. Spine roof C* at most 15.
28. **Movement:** at 300 m and 1 km, stills 0.5 m and 1 m apart. Louvres, spine grid and ribs do not crawl.
29. Night: the brightest pane no brighter than lit OSM windows beside it; louvres and posts dark; with night darkening on, roofs L* under 17 and spine roof under 30, darker than the glass front; with it off, no roof lighter than the OSM roofs in the same still.
30. Ground line all the way round: no gap, no floating column, no edge of the floor under the deck showing as a pale line.
31. **Cut ends of the road,** from the cab and from 300 m: a clean concrete end. Take a still of each for the owner.
32. **In front of the glass,** v -47 to -40, the satellite picture may show the roof's own image on the plaza. Report it with a still. Add no plate.
33. Neither OSM building shows. Garage 1 meets the stair tower without a slit.
34. The tower still passes its own tests 25 and 32, since the airport is published as one.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| East side wall and its louvres | Mirror image of the west |
| North wall: glass or level ledges | Glass, with the laser's lines as bars |
| North ends of strip 5 and of the arches above the link | White panel |
| Setback of the window bands | 0.9 m |
| Depth of the flat block's rim | 1.6 m |
| Fine pattern and openness of the front roof | Closed skin on ribs |
| Direction of the roof seams | Along u |
| Columns under decks, posts of the lower canopies | The spacing given |
| All light levels, and every light north of the halls | As the night table |
| Whether Garage 1 is drawn as OSM has it | Stair tower stands in its edge |

Nothing here stops the build. A later photo changes a rim, a post or a light, not the outline.

# Questions for the owner

Both are built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| Does the footbridge to Garage 1, with its stair tower, belong to this model? | **Yes.** It stands today, no other item has it, and from the cab it is in plain view | `EAST_BRIDGE = False`, and the east wall is closed like the west one |
| Is the raised road cut at both ends of the terminal? | **Yes,** as at KSFO. The ramps and the loop are several hundred metres of road | A later item for the raised road |
