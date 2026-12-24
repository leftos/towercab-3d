# Brief: three corrections to the KSFO models

Issue TC3D-466 (Model KSFO scenery). The owner's ruling on the app's stills of 23 December 2026: "Approve once those 3 are fixed". This page changes those three things and nothing else. It wins over the [tower brief](ksfo-tower.md) and the [terminal brief](ksfo-international-terminal.md) where they differ; the look rules are in the [look guide](../../scenery-art-direction.md).

L* and C* are medians over a patch of one surface in a 1920 by 1080 still from the app. "Now" was measured on the stills in `.tmp/look2/`. Values marked S are settled here and judged on the next stills.

| # | Script | Part | Change |
|---|---|---|---|
| C1 | `tower.py` | Terminal 2 block, walls | The curtain-wall grid of its OSM neighbours, lit at night |
| C2 | both | Level surfaces that face the sky | Matt: roughness 0.85 on the tower, 0.90 on the terminal |
| C3 | `international_terminal.py` | Floor of the open recess, east side | `dark_gap` in place of `grey_panel` |

## C1. Terminal 2 block

**What stands there.** No photo shows this wall, because there is none: the block's outline comes from OSM and lies inside Terminal 2. Drawn over the solved photo of 9 September 2025 (`e25.jpg`), its airfield edge crosses a continuous roof. The real fronts further out are pale grey metal with long dark window bands, and dark green glass under a pale fascia. So the wall is made to match what the app draws on both sides of it, not a photo.

**Which walls.** Every wall of the block at least 4 m long, hidden or not. The one that matters is the airfield front, 60.6 m long, from 5, 117.5 to -38.6, 159.8. The two short walls at the landside corner (-52, 146.2) show between the neighbours in still 84. Walls under 4 m stay plain.

**Heights,** the same on every wall:

| Height | Draw | Material |
|---|---|---|
| Skirt to 0.5 m | Plain base | `grey_wall` |
| 0.5 to 17.8 m | Five equal rows of panes, 3.46 m each | `clear_glass` |
| 17.8 to 19.3 m | Plain fascia, up to the parapet's top | `grey_wall` |

**Along a wall:**

- A pier 0.6 m wide at each end, and a fin 0.5 m wide after every seventh bay, both from 0.5 to 17.8 m in `white_deck`. Leave out a fin that would touch an end pier.
- Between them, whole bays as near 1.6 m wide as fits. The airfield front has 36 bays and five fins.
- All of it lies flat in the wall, as the neighbours' grid does: no recess, nothing proud.

**One pane** is one cell of the mesh, one bay by one row, and takes one of seven tiles:

- Glass from `#444340` at the foot to `#575652` at the head (S): slightly warm, which cancels the blue of the reflected sky, so that it comes out neutral in the app.
- A frame in `#A9ACAE` round the edge: 0.05 m at each side and 0.08 m at top and bottom, so two panes share a bar 0.10 or 0.16 m wide. One upright 0.04 m wide in the middle.
- Contact darkening at the ground as on the other walls.

**Night glow.** Six tiles are lit and one is dark. Levels multiply the guide's linear colours; each pane falls from 1.0 at the head to 0.65 at the foot, and frame and middle upright stay 0.

| Tile | Level | Share of panes |
|---|---|---|
| Warm | 0.40 and 0.65 | 8% each |
| Neutral | 0.40 and 0.65 | 17% each |
| Cool | 0.40 and 0.65 | 17.5% each |
| Dark | 0 | 15% |

Pick tiles by a fixed seed, pane by pane, with never more than two dark panes side by side: the neighbours are scattered this way.

**Where the tiles go.** The model already has six images, the guide's limit, so add none. Make the trim sheet 512 by 2048 and put the seven tiles in the new half, each 112 pixels across the bay with a gutter of 16. The old strips keep their pixels. Its three images may all be 2048 long: together they take less memory than one square 2048 image.

**The other plain walls: nothing.**

- **Tower's base building.** The dusk photo `f5.jpg` shows its landside as plain pale panels with level joints and one window band, which is what stands there. No reference shows windows on its north side, and the airfield side lies in shade behind the walkway.
- **The Terminal 2 block's roof** changes only through C2.

**Measure in the app:**

| Still | Now | Pass |
|---|---|---|
| 32, morning, 1.5 km: whole front | L* 59, spread (standard deviation) 0.3 | Mean 30 to 45 and spread 8 to 14. The OSM blocks beside it: 37 to 42 and 10 to 12 |
| 32: the same | C* 4.7 | C* under 6 |
| 83, morning, close: one pane | No panes | Within 10 L* of an OSM pane in the same still (L* 18) |
| 84, evening: the landside corner | L* 44 and 16, plain | Panes within 10 L* of the OSM panes beside them; nothing glows |
| 43, night, 1.5 km: whole front | L* 10 | Median 45 to 60, brightest 5% no higher than L* 82. The OSM blocks: 52 to 55 and 77 to 79 |
| 43: frames, fins, fascia | | L* 15 or less |

Take one more still at 300 m from bearing 73, morning and night: rows and fins read as a grid, and no pane is cut at an end, the ground or the fascia.

## C2. Level surfaces that go white in a low sun

The sun's reflection does this, not the colour. The proof is in still 06: the terminal's slot floors, roughness 0.85, measure L* 65 beside station roofs of roughness 0.45 at 93. `roof_white` at 0.65 still reaches 88 to 90, so 0.65 is not enough.

**Tower:**

- **New material `crown_top`:** the shell's own panel images and base colour `#B4B9BE`, roughness 0.85, metallic 0, reflection 1. It goes on the top face of the crown rim, all round and along both cheeks, and on the top of the strip from the ribbon to the cab. That makes 10 materials.
- **`white_deck`:** roughness 0.50 to 0.85, colour unchanged. The deck behind the rim reaches L* 90 in the same evening view.
- **`shell_panel` does not change** (roughness 0.35, reflection 3): skin, drum, fascia and the rim's inner wall keep their satin.

**Terminal: yes, the same change goes there.**

- **`roof_white`:** roughness 0.65 to 0.90, colour unchanged.
- **Every level or nearly level top now in `white_panel` moves to `roof_white`:** station roofs, white boxes, slot east ends, connectors, plant boxes, core boxes, low boxes, parapet and core tops, kerb canopy. Walls stay `white_panel` at 0.45. The count stays at 12.
- If a top still passes its limit at 0.90, shade it by vertex colour to `#D9DAD8`, no darker, and say so.

**Measure in the app:**

| Still | Surface | Now | Pass |
|---|---|---|---|
| 02, morning | Rim, brightest patch | 98.9 | 72 at most, and at most 12 above the rest of the rim |
| 02, morning | Rim, away from the sun | 54 to 57 | 45 to 65 |
| 06, evening | Rim, left | 93.5 | 75 at most |
| 06, evening | Deck behind the rim | 90 | 78 at most |
| 06, evening | Station roof, tab roof, white boxes | 93 | 78 at most (the OSM roofs: 67) |
| 66, evening | Office roof, roof dips, low box tops | 90 to 96 | 80 at most |
| 23 and 25, morning; 24, evening | Shell and drum | 57, 56; 52 | Within 2 of now |
| 18 and 19, night | Rim, deck, roofs | As they are | Within 3 of now, nothing glows |

In Blender, render the cab's view of the runways with the morning sun before and after: the bright patch on the rim is gone, and the shell from outside looks the same.

## C3. Floor of the open recess

The app lets evening sun reach the floor through the building, so the floor itself has to be dark. Occlusion alone cannot do it: the floor already carries 0.60, the least the guide allows.

- **Material:** `dark_gap` (`#3A3C3E`, roughness 0.90), on its plain swatch, in place of `grey_panel`. **Shade:** 0.60, as now.
- **Where:** the floor at 0.3 m, u -62 to 52, from the back wall to the curve, and its front face down through the skirt. In `build_terrace` that is the one cell under `YARD_FLOOR`; the floor takes its material from it.
- Do not lower, tilt or remove the floor: it hides the bright roof edge in the satellite picture.

| Still | Now | Pass |
|---|---|---|
| 66, evening: floor, brightest patch along its length | 66 at the left, 40 to 53 elsewhere | 30 at most |
| 27, morning | 38 to 41 | 25 at most |
| 38, night | 5 to 6 | 8 at most |
| All three | | No line at the recess's foot is picked out at 250 m before the columns are |

## What must not change

- Every outline, height and position; the sill, the cab glass, the ribbon, the slots, the masts and lamps; the two manifests' entries and OSM ids.
- The night light of everything but the Terminal 2 block.
- The terrace's cream strip stays at least 18 L* lighter than the deck in the morning cab view. It is in `roof_white`, so measure it again after C2.

## Budgets

| | Now | Limit for this round |
|---|---|---|
| Tower, triangles | 20,660 | 24,000 |
| Tower, file | 1.3 MB | 2.0 MB |
| Tower, materials and images | 9 and 6 | 10 and 6 |
| Terminal, triangles | 44,600 | No more than 100 added |
| Terminal, file | 3.0 MB | 3.1 MB |
| Terminal, materials and images | 12 and 4 | 12 and 4 |

## Checks on the GLB

Add these to the scripts' own reports; every check that exists still passes, apart from those that name a material changed here.

- Terminal 2 block: rays at the airfield front find `clear_glass` in every bay at the middle of each row, `grey_wall` at 0.3 and 18.5 m, and `white_deck` on a pier and a fin. Bays 36, rows 5.
- Dark panes on the block: 15% of the glass area, within 3.
- Rim top at bearings 28, 118, 208 and both cheeks, and the strip: `crown_top`. Skin and drum: `shell_panel`, roughness 0.35, reflection 3.
- Roughness: `crown_top` and `white_deck` 0.85, `roof_white` 0.90, `white_panel` 0.45.
- Rays straight down on one of each top listed in C2: `roof_white`.
- Recess floor at u -60, -40, -5, 10, 40 and 50: `dark_gap`, height 0.3 m, shade 0.60.
