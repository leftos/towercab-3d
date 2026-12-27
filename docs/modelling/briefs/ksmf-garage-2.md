# Brief: KSMF Parking Garage 2

Issue TC3D-649 (Model KSMF: Parking Garage 2). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Parking Garage 2" chapter of the KSMF dossier](../dossiers/ksmf.md#parking-garage-2). Read [the modelling guide](../README.md) and [the KSMF lessons](../ksmf.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is worked out here from two of those together. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills. **C** is a check on a free satellite picture with 10 m pixels, Copernicus Sentinel-2 of 14 December 2026, 25 days after the opening. It confirms a shape and gives no size.
- **No number comes from Esri, Google or Bing.** The dossier's letter A is not used. Its walls, eye of the ramps and column rows were measured again on photo P-74, whose camera is solved.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No lettering, no level or row marks, no signs, no cars.
- **The panels are a named artwork.** They get the plain pattern below: no flower, tree, word or picture, and no large light or dark shape that could be taken for one.

| | |
|---|---|
| Script | `scripts/scenery/ksmf/garage_2.py`, started from `scripts/scenery/ksmf/terminal_b.py` |
| Output in `scenery/KSMF/` | `garage-2.glb`, and a new `card.webp` |
| Origin | 38.690907, -121.593409 |
| Zero height | 7.80 m elevation, 0.45 m under Terminal B's zero. The laser's ground at eight points lies between -0.43 and +0.29 m |
| Blender +X is **u**, bearing | 90.7, toward Terminal B |
| Blender +Y is **v**, bearing | 0.7 |
| Manifest `rotation`, and the axis for `views.at` | 90.7 |
| Manifest `height` | From test 21. Expected -0.45 |
| Skirt | 5 m, to -5.0, on every wall and column that meets the ground |
| To Terminal B's frame | u - 168.0, v - 95.6, height - 0.45 |

**Start from the terminal's script** for its materials, image drawing, measures and stills, and for `build_bridge`, which is this footbridge's twin. Take over `paint`, `add`, `bar`, `rings`, `rod`, `walls` and `Plan`. Copy what is needed; do not import from `terminal_b.py`.

From `common/`: `mesh` (`Solid`, `prism`, `extrude`, `box`, `tube`, `ground_shade`, `to_object`), `textures`, `glb.export`, `glb.slim`, `manifest.install`, `measure` (`standard`, `flicker`, `hidden_levels`, `Probe`, `Look`) and `views` (`photo`, `at`, `still`).

## Rulings

| Point | Ruling and reason |
|---|---|
| Outline of the west side | **West wall at u -69.0, a straight cut from (-69, 55) to (6, 132).** Drawn into P-74 at the wall's top, it follows the white parapet there. One pixel is 1 to 2 m at that distance, so it is good to about 3 m. The satellite picture shows the same cut corner (C) |
| North wall | **v 132.0,** from the published length of 264.6 m and the south face. P-74 gives 125 to 129 m, within its error |
| What covers the walls | **Panels on the south, east and north; open white frame on the west wall, the cut wall and all sides beside the ramps.** Three sides are published. That the third is the north is read off the contractor's rendering (I) |
| Old lift tower and footbridge | **Both built.** The tower's place is inside the OSM outline that is hidden |
| Parking office and two toll canopies | **Not built.** They are separate buildings, OSM has none of them, and no free source shows the office's east end |
| Inside | **Not built.** Open bays are 8.0 m deep and end in a dark wall. Behind the panels there is nothing |
| Obstruction lights | **None:** no obstacle record, none seen |

## What a controller notices

The cab's eye is at u 210.35, v -30.33, 39.55 m up in this frame. It sees the whole top deck from 22 m above it.

| Part | Distance | Bearing | Below the horizon |
|---|---|---|---|
| East wall, straight ahead | 141 m | 271 | 9 degrees to its top |
| East ramp, middle | 169 m | 246 | 7.5 |
| South-east corner of the south block | 198 m | 240 | 6 |
| North-east corner | 215 m | 320 | 5.6 |
| North-west cut, west end | 292 m | 288 | 4.1 |

1. **The deck:** four dark slots with long white parapets, rows of white and yellow stubs, poles.
2. **The pale east wall and three glass lift towers** with roofs that rise toward the garage.
3. **The east ramp,** seen from above into its open eye.
4. The old lift tower and the footbridge to Terminal B.

Hidden from the cab: west, north-west and south walls, and the west ramp's lower part. Keep them plain and right.

# Parts and sizes

## Outline and levels

| Part | Plan | Basis |
|---|---|---|
| Main block | (69.1, -78.7), (69.1, 132), (6, 132), (-69, 55), (-69, -78.7) | East M; north D; west and cut M, C; south-west corner I, mirrored from the east |
| South block | u -35.8 to 40.7, v -132.6 to -78.7 | M |
| Ramps, round | Centres (57.0, -101.5) and (-53.3, -101.5), outer radius 14.6 | M |
| Open eye of each ramp | Radius **5.8** inside its parapet | M on the east one, about 0.3 m; west I |

- **Decks** at 0, 3.45, 6.9, 10.3, 13.75 and **17.2 m** (M). Walls and panels end at **18.45 m** (M).
- **Column grid along u:** -35.2 + 5.8 k (M). It runs from k -5 (-64.2) to k 17 (63.4).
- **Column rows along v** repeat every 58.1 m: -73.2, -56.8, the slot's edges at -39.4 and -32.6, then the same again. All rows: -131.3, -114.9, -97.5, -90.7, -73.2, -56.8, -39.4, -32.6, -15.1, 1.3, 18.7, 25.5, 43.0, 59.4, 76.8, 83.6, 101.1, 117.5 (M: the first ten within 1 m, the far ones worked out by the step of the lift towers).

## Open frame

On the west wall, the cut wall, the main block's south walls (u 40.7 to 69.1 and -69 to -35.8) and both sides of the south block.

- **Beam at every deck:** from 0.25 m under the deck to 1.25 m over it, so 1.5 m of beam and 1.93 m of opening (M, about 0.15 m). The lowest opening runs from 1.25 m to 3.2 m, with a wall below it.
- **Columns** 0.9 m wide (F), flush with the beams, every 5.8 m. On the cut wall 18 equal bays of 5.97 m (S), on walls along v bays of 5.8 m from the south, the last one taking the rest (S).
- **Behind each opening:** deck and ceiling 8.0 m deep, then a wall in `dark_gap`. Deck and ceiling both slope 0.15 m away from the opening, so that no hidden level edge touches the beam.
- One row of columns 0.7 m wide, 4.0 m behind the face, at every second bay (S).
- **Leave out** the steel braces and stairs that P-74 shows in the south block's bays: work in progress on that day.
- **Floor of level 1:** `dark_gap` at 0.80 m, 0.35 m under the low wall's top. It stays over the drawn ground when the model is lowered by test 21.

## Panel walls

| Wall | Panels | Below them |
|---|---|---|
| South, v -132.6 | 3.4 to 18.45 m, whole width | Concrete, set back 0.30 m, with flush `dark_gap` openings 1.0 to 2.9 m between the columns |
| East, u 69.1, v -78.7 to 105.6 | 2.4 to 18.45 m | Tan base, set back 0.15 m |
| North, v 132, u 6 to 56.5 | 3.4 to 18.45 m (I) | Concrete as in the south, without openings |

- Heights M; set-backs S. The panels are **one closed skin 0.15 m thick.** Level joints at 7.05, 10.45 and 13.9 m (M), in the image.
- **Real panels are 0.914 m wide. Draw them 0.967 m,** six to a bay of 5.8 m, so that one tile holds both.
- **The pattern,** the same in every panel: round holes 0.04 m wide, 0.12 m apart, 0.90 of the panel's colour. Behind it the frame shows softly: the opening between beams and columns is 0.93 of the colour, with an edge 0.15 m soft. P-1 shows this.
- North wall, u 56.5 to 59.5: open bays beside the old lift tower (I).
- The east wall's south end turns the corner: panels from u 65.0 to 69.1 at v -78.7 (M, about 0.5 m).

## Ramps

- **Surface** of the east one: z = 15.55 + 3.43 (180 - a) / 360, with a the bearing in the model from +v, clockwise seen from above. It arrives on the top deck at a 0. The west one is its mirror image: z = 15.55 + 3.43 (a - 180) / 360, arriving at a 360 (M).
- **Five turns** down to the ground. Cut into pieces of 7.5 degrees: the middle of each lies 0.03 m off the circle.
- **Outer beam:** 0.35 m thick, top 1.25 m over the surface, 1.5 m deep. Its top at the south point is 16.8, 13.37, 9.94 and 6.51 m.
- **Inner beam** the same, its road face at radius 6.15.
- **Rail** on both: two bars 0.06 m thick, 0.20 and 0.42 m over the beam, posts every 15 degrees. The real one has three thinner ones.
- **Columns:** outer 0.9 m wide, every 45 degrees from the south point (M: 137 and 181 degrees). Inner four, 0.7 m, at 45, 135, 225 and 315 degrees (S).
- **Slab** 0.25 m thick. Its underside is seen from outside.
- Where the ramp meets the block, at a 330 to 30, the beams stop and the surface joins the deck.

## Lift towers

Three alike, their south sides at v **-38.3, 19.8 and 77.9,** each 13.0 m long in v (F).

| Part | Value | Basis |
|---|---|---|
| Plan at the ground | u 69.3 to 73.9 | M |
| East glass face | Upright to 10.4 m, then leaning out to u 75.7 at 20 m | M |
| Roof | 0.5 m thick, u 64.0 to 78.4, 0.9 m past the walls at both ends in v | M; ends S |
| Roof's top | 22.75 m at u 64, 21.95 at 69, 21.0 at 74, 20.15 at 78.4: a soft curve, falling outward | Ends M, between S |
| Glass room on the deck | u 65.9 to 69.1, from 17.2 m to the roof | M |
| Grey panels, south and north side | u 69.3 to 72.4, 3.3 to 18.35 m, two wide, joints at each floor. The rest is glass | M; north I |
| Glass bars | Level every 1.72 m, upright every 1.45 m; corner posts 0.20 m, geometry | S |
| Shaft at the third tower only | u 65.0 to 69.0, v 87.0 to 91.0, to 23.6 m, `concrete` | F; it has to rise over the roof |

The roof stands on the walls. Its underside follows the top 0.5 m lower, and the walls run 0.05 m into it.

## Top deck

- Deck at 17.2 m, from 0.6 m inside the outer faces, falling 0.10 m to the middle between two column rows. The parapets' inner faces lean from 0.35 m at the top to 0.6 m at the foot.
- **Four slots,** v -39.4 to -32.6 and the same at -97.5, 18.7 and 76.8. **The one in the south block is missing in the dossier.** Main block: u -18 to 46. South block: u -18 to 29 (east end M, west S).
- Each slot: a white parapet along its south edge from u -18 to 18, one along its north edge from u 18 to 46 (south block: to 29), 0.35 m thick, top at 18.45 m. Between them a sloping `dark_gap` face from 17.1 m at the open edge down to 13.8 m at the parapet, closed on all sides (M in P-74, about 1 m; the dark face stands for the ramp below).
- **Stubs:** 0.9 m square and 1.1 m high on every grid point of the rows, where the deck is, but not in slots, lift towers and within 3 m of a wall. **Yellow where k is 3, 7, 11, 15 and -1, -5** (M on two rows), white elsewhere.
- **Poles:** 0.20 m thick, from a stub to **25.9 m** (M: 26.0 and 26.6), with a flat cross-arm 2.4 by 0.30 by 0.12 m on top. On rows -114.9, -73.2, -15.1, 43.0 and 101.1 at k -2, 2, 6, 10 and 14, where the deck is (M at k 10, row -73.2; the rest S). One more on the outer beam of each ramp at its south point, to 24.1 m (M on the east one).
- **White box:** u 44.4 to 48.0, v -81.0 to -77.4, to 20.3 m (M, about 0.5 m).
- **Left out:** kerbs, barriers, bollards, stall numbers, cars, building material. Stall lines are in the image.

## Old lift tower and footbridge

| Part | Value | Basis |
|---|---|---|
| North box | u 59.5 to 68.6, v 113.9 to 133.6; roof 22.25 m, rim 22.9 | L |
| South box | u 59.4 to 67.6, v 105.6 to 113.9; roof 20.9 m, rim 21.65 | L |
| Bridge | v **126.95 to 133.30,** from the box at u 68.6 to Terminal B | L |
| Bridge roof | 17.93 m at u 73, rising evenly to 18.18 at 115; both long edges 0.15 m higher | L |
| Bridge underside | 12.75 m, level | L, M |
| Bridge sides | White band down to 17.25 m, glass to 13.75 m, white band below. Posts every 3.08 m, bars at 14.75 and 16.6 m, in the image | M |

- Boxes: `concrete`, with one strip of `lift_glass` on the east side of the north box, v 116 to 124, 1.0 to 21.0 m (S). No columns under the bridge (S).

## Joint with Terminal B

**This model closes it. `terminal_b.py` is not changed.** Terminal B's west wall keeps its closed panel. In this frame that is v 126.6 to 133.7 and 12.75 to 18.25 m high; its face leans from u 120.76 at the foot to 119.84 at the head.

- **The bridge runs on to u 121.4,** inside the terminal's wall, and ends there in a closed face that nobody sees.
- **A white collar** hides the rest of the panel: v 126.55 to 133.75, 12.65 to 18.35 m, from u 119.3 to 121.4, 0.10 m proud of the bridge at the least. The terminal's louvres begin 0.05 m beside it.
- The gap in the terminal's upper canopy, v 126.6 to 133.4, lies under the bridge, 0.8 m below it at the least.
- **Both models must stand at the right heights to each other.** That is what test 21 sets.

# Manifest and OSM

Entry in the shared `scenery/KSMF/manifest.json`, written by `common/manifest.py`. No `role`. The other entries and `cameraPosition` stay. **The version stays 1.1.0** (owner ruling: Terminal B, this garage and the walkway are published in it together).

```json
{
  "id": "garage-2",
  "modelFile": "garage-2.glb",
  "scale": 1,
  "position": { "lat": 38.690907, "lon": -121.593409, "height": -0.45, "rotation": 90.7 },
  "replaces": ["way/1586661031", "way/399084372", "way/1342362525"]
}
```

- way/1586661031 is the garage without its south block: 43 m short. Its north edge lies 6 m too far north, so a strip of open ground is left there. It is right.
- An older OSM extract lacks this id. The model must look right with nothing to hide.
- way/133876450 is the footbridge. It is no building and is not drawn.

# Materials

Twelve, the guide's limit. All opaque and single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `frame_white` | Frame, ramps' beams, parapets' sides, box, bridge bands, collar, poles | `#D9DAD8` | 0.60 | 1 |
| `white_top` | Level tops of all that, white stubs, bridge roof, old tower's roofs | `#D9DAD8` | 0.90 | 1 |
| `panel` | Perforated walls | `#C3C5C1`, from the panel tile | 0.55 | 1 |
| `concrete` | South and north base, old lift tower, shaft | `#BDB8AE` | 0.88 | 1 |
| `tan_base` | East base | `#B39A78` | 0.88 | 1 |
| `deck` | Top deck, ramps, decks in the bays | `#8C8B87`, from the deck image | 0.92 | 1 |
| `lift_panel` | Grey panels | `#B1B1AD` | 0.50 | 1 |
| `lift_roof` | Roofs of the lift towers | `#A9AFB5` | 0.90 | 1 |
| `lift_glass` | All glass | `#1E3034` at the foot of a pane to `#2A3338` at its head | 0.15 | 5.5 |
| `stub_yellow` | Yellow stubs | `#CAAB2A` | 0.90 | 1 |
| `dark_gap` | Back walls, slots, floor of level 1, rails | `#3A3C3E` | 0.90 | 1 |
| `lit_ceiling` | Ceilings in the bays, undersides of the ramps, pole heads | `#C9C9C5` | 0.90 | 1 |

- **Sources:** P-1, P-4 and P-74 of 23 October 2026, as in the dossier's table. Frame `#E8E9DB` in sun, panels `#BCBCB7` to `#CACAC4`, yellow `#CAAB2A`. The frame takes Terminal B's white, which measured right in the app. The tan `#967C58` and deck `#666562` (partly wet) were photographed dark, and their bases are raised for the app's tone curve (D).
- **Yellow and tan are the only accents.** Yellow stays at most 5 C* over the photo's in the app.
- Contact darkening as in the guide's section 8. Ceilings and ramp undersides shaded 0.75.

## Images

Five, all drawn by the script. No photo is used.

| Image | Size | Holds |
|---|---|---|
| Panel, colour | 1024 by 1024 | 5.8 by 3.43 m: six panels, holes, joints 0.92 and 0.03 m wide, the soft frame behind. Wraps both ways |
| Panel, glow | 256 by 256 | The same layout: opening 1.0, beams and columns 0.45 |
| Deck, colour | 256 by 2048 | 5.8 by 58.1 m, one step of the rows. Grey with soft differences of 2 L*; two stalls a bay, 5.5 m long, on both sides of each row; lines 0.15 m wide, `#D4CFC4` |
| Glass, colour | 512 by 512 | 5.8 by 6.88 m, bars as listed |
| Glass, glow | 512 by 512 | The same layout |

- The deck's 35 pixels a metre is under the guide's 64, on purpose: the cab is 141 m off or more. Ramps and bays take a plain spot of it.

# Night

No photo by night exists. The opening's photo of November 2026 shows white light inside; the artist's university says that light shines through the panels. Levels are S.

| Part | Level and tone | Linear |
|---|---|---|
| `panel` | 0.12 cool, through the glow image | (0.098, 0.106, 0.120) at most |
| `lit_ceiling` | 0.20 cool | (0.164, 0.176, 0.200) |
| `lift_glass`, lift towers and bridge | 0.45 neutral, 1.0 at a pane's head to 0.65 at its foot; bars 0 | (0.450, 0.378, 0.288) |
| Everything else | 0 | |

- The panels stay darker than the glass of the lift towers and of Terminal B in the same still. By day nothing glows.

# Building and judging

## Traps to expect

- **Hidden level edges draw dashes through a wall.** No deck runs behind the panels. In the bays deck and ceiling slope away from the opening.
- **Stubs and poles are thin at 1 km.** A pole is 0.2 pixels wide there and may flicker, as the guide allows for whips. Stubs may not.
- **The deck's image must not shift against the stubs.** Take its coordinates from u and v: u from -35.2, v from -73.2.
- **Mirroring turns faces inside out.** Build one ramp, mirror its points and turn the order of the corners.
- **A spiral's beams cross the deck at the join.** Keep 0.02 m between any two faces in one plane.

## Budget

**Aim for 30,000 triangles; the limit is 150,000. The GLB stays under 5 MB, aim 2.** Ramps with rails 12,000, frame and bays 8,000, stubs and poles 5,000, lift towers 1,500, the rest 3,500.

## Stages

| Stage | Build | Judged on |
|---|---|---|
| 1. Masses | Blocks, ramps as plain spirals, lift towers, old tower, bridge. One grey. Manifest entry | Stills 1 to 5; tests 3 to 12 |
| 2. Detail | Frame, bays, rails, slots, stubs, poles, collar | Stills 1 to 8 |
| 3. Materials and night | Images, colours, glow | All stills |
| 4. In the app | Install, height, colours, card | "In the app" |

## Stills

**Solved** cameras go into `views.photo`: eye in this model's metres, yaw anticlockwise from +X. The photos lie in `X:/dev/towercab-3d.wt/tc3d-649/.tmp/dossier/ph/`; a missing one is fetched again from its link in the dossier.

| Still | Camera | Compare with |
|---|---|---|
| **1. From the cab, day, dusk, night** | Eye 210.35, -30.33, 39.55; aimed at 0, 0, 14; 60 degrees wide. Also 60 wide aimed at 50, -90, 12 and at 60, 110, 14, and 15 wide at the east ramp | The order above |
| **2. From above, south-east** | Solved: eye 78.41, -156.94, 31.61; yaw 107.86, pitch -16.54, roll -2.00; focal 3818 px on 3840 by 2160 | `p74/i.jpg`. **Main view:** ramp, frame, deck, lift towers |
| 3. South face and west ramp | Solved: eye -49.59, -251.35, 7.52; yaw 82.04, pitch 0.58, roll 0.10; focal 3818 px on 3689 by 2075 | `p1/i.jpg`. The artwork on the panels is not compared |
| 4. South-east corner | Solved: eye -23.43, -207.00, 20.64; yaw 25.71, pitch 1.40, roll -0.78; focal 3818 px on 3704 by 2083; crop 0, 1060, 640, 900 | `p4/i.jpg` |
| 5. Plan | Straight down, 300 m wide | The outline above |
| 6. Close | Eye 100, -5, 3, aimed at 72, 25, 12; and eye 85, -135, 8, aimed at 57, -101, 9; 60 degrees | Lift tower, ramp |
| 7. Joint | Eye 95, 95, 10, aimed at 115, 130, 15, 60 degrees; and from the cab, 15 degrees. **With `terminal-b.glb` loaded,** moved by 168.0, 95.6, 0.45 | No panel seen beside the collar, no gap |
| 8. West and north | Eye -170, 150, 30, aimed at -20, 60, 9; 60 degrees | No photo: closed, plain |
| 9. Same field and across | 300 m and 1 km on bearing 130, 5 m and 40 m high; 3 km on bearings 170 and 260 as a silhouette | Edges, no crawling |
| **10. The card picture** | In this frame: eye 148, -234, 75; aimed at 93, 56, 8; 60 degrees wide; sun in the south-west; **640 by 360**, WebP, at most 150 KB | Garage left, Terminal B right, tower at the right edge. Replaces the present card. If the tower is cut, move the eye south, up to 60 m |

**For the owner, from the app:** stills 1 by day and night, 2, 7 from the cab, 9 at 300 m, and 10.

## Gates

On the GLB read back from disk, beside `measure.standard` (limit 150,000) and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M parts within 0.25 m, S parts as built. A miss fails the build.

1. Triangles at most 150,000; GLB at most 5 MB; at most 5 images, longest side 2048 px; 12 materials.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents: 0 of each.
3. Bounding box: u -69.0 to 121.4, v -132.6 to 133.6, height -5.0 to 25.9.
4. Rays down on the deck at (0, -65), (0, 10), (-40, 10) and (0, -122): 17.1 to 17.2 m.
5. Wall tops at the middle of the west, cut, north, east and south walls: 18.45 m.
6. A level ray at 15 m from outside meets the west wall at u -69.0, the cut wall within 0.05 m of its line at (-31.5, 93.5), the north wall at v 132.0 and the south face at v -132.6. On the first two aim at a column.
7. Ramps: outer beam's top at the south point 16.80, 13.37, 9.94 and 6.51 m on both. Surface at a 90 on the east ramp 16.41 m, at a 270 on the west one 16.41 m.
8. Rays down at both ramps' centres meet nothing above 0.85 m.
9. Slots: rays down at u 0 meet `dark_gap` at v -94, -36, 22 and 80.
10. Stubs: tops at 18.3 m at (22.8, -56.8) and (28.6, -73.2); the second is `stub_yellow`, the first `frame_white` or `white_top`.
11. Lift towers at v -32, 26 and 84: roof 22.75 m at u 64.1 and 20.15 at 78.3. Glass at u 73.9 at 5 m and 75.7 at 20 m.
12. Old tower: 22.25 m at (64, 124), rim 22.9; 20.9 m at (63, 110). Bridge roof 17.93 m at (73, 130) and 18.18 at (115, 130); underside 12.75 m at (95, 130).
13. **Joint, with Terminal B loaded:** rays west to east at u 100, on a grid of 0.1 m over v 126.6 to 133.7 and heights 12.75 to 18.25 m, meet this model first, every one. No face of the two models lies within 0.02 m of another in one plane.
14. Panels: rays at 5, 9, 12 and 16 m on the south, east and north walls meet `panel`; at 1.5 m on the east wall `tan_base`.
15. **No picture on the panels:** the tile is the only image on `panel`, and its six panels are equal pixel by pixel but for the soft frame behind.
16. No two faces in one plane within 0.02 m, or 0.05 m on faces wider than 20 m.
17. Glow: none but on `panel`, `lit_ceiling` and `lift_glass`.
18. `manifest.json` after the three scripts install, in any order: `tower`, `terminal-b`, `garage-2`, version 1.1.0, `cameraPosition` unchanged.
19. **Two tests are proved by breaking them:** end the bridge at u 119.0, and turn the mirrored ramp inside out. Tests 13 and 2 must fail.
20. `python src-tauri/resources/check_scenery.py --strict scenery/KSMF` passes.

## In the app: measured once and recorded

These are calibrations. Write the figures into [the KSMF lessons](../ksmf.md). A miss changes the one number named, or is reported.

21. **Height first.** Read the drawn ground at both origins, this one and Terminal B's (38.691749, -121.591464), with terrain flattening on. **Set `height` to Terminal B's ground minus this one's minus 0.45,** rounded to 0.01. Terminal B's was 7.07 m. With the ground level that is -0.45. If it falls outside -1.0 to 0.3, report before installing. With flattening off, record how far the bridge then misses its panel, and change nothing.
22. Ground at the corners, against the origin: (-69, 55) 38.691410, -121.594194; (69, 132) 38.692088, -121.592597; south face 38.689709, -121.593428; west wall 38.690284, -121.594212; ramps 38.689856, -121.592770 and 38.689868, -121.594034; east wall 38.691080, -121.592613. The floor of level 1 shows no drawn ground through it.
23. In sun: `frame_white` at most 8 L* over the lightest OSM wall facing the same way; `panel` 4 to 12 L* under the frame; deck L* 38 to 52; no level face over L* 80. Change only the base that misses.
24. Yellow stubs from the cab: C* at most 5 over the photo's, measured in the same way on P-74.
25. Movement: at 300 m and 1 km, stills 0.5 m and 1 m apart. Panels and stubs do not crawl; the 0.06 m rails may break into pieces from 300 m on. If the holes show as a moving pattern, bring them from 0.90 to 0.95.
26. Night, darkening on and off: panels darker than the lift towers' glass, that no brighter than Terminal B's front.
27. Ground line all the way round, straight down with the model off and on, and Terminal B's west side with the bridge: no gap, no floating column, no OSM garage showing.
28. The tower's own view test and Terminal B's tests still pass, since the airport is published as one.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| West, cut and north walls: what covers them | Open frame on the first two, panels on the north |
| North wall's place, within 3 m | v 132.0 |
| Depth of the lift towers in v, and the third one's shaft | 13 m; the shaft given |
| Old lift tower's walls | Concrete with one glass strip |
| Places of most poles, colour rule of the far stubs | The rule given |
| Slots' west ends and the ramps in them | u -18, one dark slope |
| Deck as finished, solar panels included | Empty deck |
| Everything at night | As the night table |

No free source newer than the opening shows the walls close up. NAIP's newest photo, 26 June 2024, still shows the old car park. The next NAIP flight settles the outline.

# Questions for the owner

All are built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| Do the parking office and the two toll canopies belong to the garage? | **No.** They are small, low and apart from it | A later item, once a free photo shows the office's east end |
| Does the garage glow at night, though no photo proves it? | **Yes, weakly,** 0.12 behind the panels. The artist's university says it does | Panels dark, only bays and lift towers lit |
| Are cars left off the top deck? | **Yes.** The look guide leaves vehicles out | None: a ruling for all models would have to change |
