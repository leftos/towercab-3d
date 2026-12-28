# Brief: KMRY old terminal and new terminal

Issues TC3D-675 (Model KMRY: old terminal) and TC3D-676 (Model KMRY: new terminal as a closed shell). What the two models need beyond the [look guide](../../scenery-art-direction.md) and the chapters ["Old terminal"](../dossiers/kmry.md#old-terminal) and ["New terminal"](../dossiers/kmry.md#new-terminal) of the dossier.

Read [the modelling guide](../README.md), [the KMRY lessons](../kmry.md) and "Seen in the app" of [KSTS](../ksts.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is measured for this brief, in the lidar, a solved photo or the running app. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No airline or company name, logo, flag, vehicle, aircraft, tree or plant. The one lettering is the airport's own name on the hall; the same name on the awning's valance is left out as a small sign.

| | Old terminal | New terminal |
|---|---|---|
| Script in `scripts/scenery/kmry/` | `old_terminal.py` | `new_terminal.py` |
| Start from | `scripts/scenery/ksts/terminal.py` (low roofs, rims, canopies, seams) | the same file's rims and flush cells |
| Output in `scenery/KMRY/` | `old-terminal.glb` | `new-terminal.glb` |
| Origin | 36.5873208, -121.8503234 | 36.5856526, -121.8466181 |
| Blender +X is **u**, bearing, and the manifest's `rotation`; +Y is **v**, toward the runway | 112.6; 22.6 | 112.5; 22.5 |
| Model zero, **h 0**, real elevation | 55.3 m, the street front | 61.0 m, the apron at the wall |
| Good to; both skirts end at **h -5.0** | 0.3 m in plan, 0.1 m in height | 2 to 4 m in place, 0.7 m in height, 0.3 m between neighbours |

# Rulings

| Point | Ruling and reason |
|---|---|
| Six tents on the west deck | **Left out** (owner) |
| New terminal: scaffolds, plastic, stacks, roof railings, bare framing, yellow boards | **Left out** (owner: closed shell). Dark glass where the framing was open, all roofs white, all cladding finished |
| **The new terminal's higher ground, 3.7 m above the apron** | **The app does not have it.** It draws flat ground at apron level on both sides, with terrain flattening on and off (D). So every land-side wall goes on below h 3.7 as a plain concrete base. No ground, bank or terrace is modelled |
| Retaining walls beside it | **Built** (owner), as free walls with two faces, straight along the apron. The piece that turns north at the west end is **left out** (S): free of its earth it would stand 4 m high and 36 m wide before the controller, where the real one hides in the slope |
| Old terminal's roof parking | Built. In reality it meets the ground at its east end; the app's ground is 3.9 m lower there. **It ends in a plain closed wall** (S) |
| Glass screens on the deck; cars, chain-link fences, floodlights, whips, small signs | Screens are posts and rails only, as the look guide has it: the hall must show through. The rest is left out |

# What a controller and a pilot notice

**The cab stands on the street side, not the ramp side.** In the old terminal's frame it is at u -237.6, v -81.4; in the new one's at u -614.9, v -36.7. With flattening on, the default, its eye is at **h 13.3** over the old terminal and **h 9.5** over the new one. With flattening off it is at h 29.2 over the old one, and the roofs open up.

| From | Old terminal | New terminal |
|---|---|---|
| **Cab** | 183 to 325 m, bearings 84 to 104. West end and street side: low pale blocks stepping up to a dark grey hall, a row of upright fins, dark posts under a pale band, a brown awning. Roofs at 1 to 3 degrees, nearly edge-on | 535 to 780 m, bearings 108.5 to 113.3. **Its west end**: white panels beside a black end on a concrete base, a thin dark band and a white roof edge over them, at eye height. The cab's corner bar covers bearings 111.9 to 113.6 |
| **Ramp and runway** | A navy line and a grey band over a row of glass and dark piers; the dark hall with white letters; big window groups at the left | A long black box with four long windows over a dark undercroft, concrete walls running on at both ends |

One metre at 190 m is 8.7 pixels at 60 degrees; at 535 m 3.1, and 13.7 at 15 degrees. Nothing stands between the cab and either building (still from the cab, D).

## Ten things that must be right

1. **Old: every level is its own,** from 3.4 to 10.2 m, and the navy line along the ramp steps with them: 3.95, 3.60, 5.50, 5.30, 5.20.
2. **The hall is one plain dark grey box,** the darkest and calmest wall, on both sides. Its bay window is dark glass in white bars, above the awning.
3. **Thirteen upright fins** over the west canopy, with half-dark bays between them, and **eight dark posts** under its pale band.
4. **The west screen stands at v 8.6,** at the back of its roof, not near the front (L and M agree; the dossier had it 10 m too far out).
5. **New: one black box, 152 m long,** with a thin pale line along its top.
6. **Its westernmost window is 40 m long,** the other three 23.5 m, with narrow windows between them.
7. **The east end is a deep black frame,** like a picture frame.
8. **The raised roof floats:** a thin black edge over a set-back dark band.
9. **Concrete walls carry on** in the line of the black box, their tops 1.2 m over the foot of its windows.
10. **White beside black** at the new terminal's west end, which is what the controller sees of it.

# The ground, and how height is given

Read in the app for this brief, elevation in metres above the ellipsoid (add 34.30 for sea level):

| Point u, v | Flattening on | Flattening off |
|---|---|---|
| **Old, 0, 0, the origin** | **23.30** | **21.31** |
| Old, -60, 15 / 30, 20 | 22.09 / 23.83 | 20.10 / 21.66 |
| Old, 30, -36 / 83, -15 | 23.81 / 24.64 | 21.69 / 25.65 |
| **New, 0, 0, the origin** | **27.16** | **30.74** |
| New, -80, 5 / 155, 5 | 26.65 / 28.27 | 29.64 / 32.52 |
| New, -80, -45 / 30, -45 | 26.76 / 27.54 | 30.76 / 31.83 |

- **`height` is 0 for both.** The old terminal's drawn ground climbs along u as the real ramp does, so doors and gates meet it within 0.3 m.
- **Contact darkening follows the drawn ground,** not h 0: G(u) = **0.0177 u** at the old terminal, **0.0067 u** at the new one. Cut the wall rows at G + 0, 0.15, 0.30 and 1.40.
- Floors of undercrofts and canopies lie at G + 0.30 and their front faces run down as the skirt.

# Rules for every roof edge and wall

- **Rim:** 0.5 m wide, its top falling inward by **9.5 degrees**, 0.083 m. A level rim top draws dashes from afar.
- **Deck:** begins 0.6 m or more behind the outer face, 0.05 m or more under the rim, and falls 0.10 m over the first 2.4 m. New terminal: the three big roofs have a rim 1.0 m wide at the same 9.5 degrees, and the deck begins 1.5 m behind the outer face after a drop of 0.15 m over 0.5 m. The canopies and the terrace keep the 0.5 m rim, and their deck begins 1.0 m behind the face.
- **Wide decks:** the main block and the restaurant wing go on falling to their middle, the main block at 0.020, after a first fall over 1.2 m, the restaurant wing at 0.009: left level there, the app drew the deck through the wall as a line at 1 km (run 2). The hall, the west front strip and the far-east ramp roof fall as a whole away from the runway, at 0.012, the deck over the gates at 0.010: a deck's slope along its east or west side is level along v and drew dashes from the runway (review). New terminal: 0.010, 0.008 and 0.006 away from the runway for black box, low block and raised roof; the black box and the low block 0.008 away from the cab over 30 m, the canopies 0.014 over 5 m.
- The tables give a deck's level at the edge. Where a roof meets a higher wall there is no rim: the deck dives 0.3 m into the wall on a slope, never level.
- **Soffits** rise 0.10 m inward. The two street canopies' soffits are level with the foot of their band (review). **Windows and doors** are flush cells unless a depth is given, and no sill depends on the ground line.
- **Roof seams** every 3.0 m across the short side, 0.06 m wide, at 0.90 of the light, relief 0.05 at most (S). Relief alone does not show.

# Old terminal

## Roofs and masses

All L unless marked; edges fitted again for this brief. "Fascia" is the edge's front, from the rim down.

| Part | Plan, u and v | Rim | Deck | Fascia down to |
|---|---|---|---|---|
| **Check-in hall** | -7.9 to 13.75, -18.75 to 4.55 | **9.70** | 9.40 | none: wall to the top |
| Restaurant wing | -48.5 to -29.2, -7.8 to 5.6 | 8.25 | 8.15 | 7.60, navy (M) |
| Low wing | -29.2 to -7.9, -10.15 to 5.55 | 6.95 | 6.87 | 6.45, north and south (M) |
| West wing | -57.6 to -41.3, -14.75 to **-6.1** | 7.65 | 7.45 | 7.25, navy (M) |
| **Main block** | 20.4 to 40.3, -25.3 to 5.35 | **10.20** | 10.15 | 9.75, navy (M) |
| Main block, south-east | 40.3 to 48.9, -25.3 to -11.8 | 10.12 | 10.07 | 9.70 |
| Main block, north-east | 40.3 to 50.5, -11.8 to 1.6 | 9.50 | 9.35 | 9.15 (M) |
| Ledge on its street side (D) | 20.4 to 48.5, -26.4 to -25.3 | 8.62 | | 8.30 |
| Link | 13.75 to 20.4, -17.25 to 2.8 | 8.72 | 8.64 | 8.28 (M) |
| Glass corner, street side (M, run 1) | 15.0 to 20.4, -23.4 to **-18.7** | **9.20** | 8.84 | 8.85 |
| **Deck over the gates** | -10.0 to 16.5, 4.55 to 20.4 | 3.60 | 3.36 | see "Ramp side" |
| Gates, west, front strip | -40.1 to -10.0, 11.2 to 20.9 | 3.95 | 3.75 | see "Ramp side" |
| Gates, west, back lane | -40.1 to -10.0, 5.6 to 11.2 | | 3.45 | |
| Gates, far west | -69.1 to -40.1, -9.7 to 8.9; and -50.0 to -40.1, to v 13.8 | 3.60 | 3.45 | 3.20, navy (M) |
| **West canopy, street** | -41.4 to -7.9, -16.9 to -10.15 | **4.12** | 3.35 | 2.97, `band_warm` (M) |
| **East canopy, street** | 19.0 to 58.4, -33.4 to -25.3 | **5.50** | 5.10 | 4.10, `band_warm` (F) |
| Ramp roof, small | 16.6 to 20.0, 2.8 to 11.0 | 5.50 | 5.12 | 4.50 (M, L) |
| Ramp roof, east | 20.0 to 46.9, 5.35 to 13.1 | 5.50 | 5.05 | 4.52 |
| Ramp roof, far east | 46.9 to 58.4, 1.6 to 6.3 | 5.30 | 5.13 | 4.50 |
| **Roof parking** | 50.5 to 84.5, -23.1 to -0.4; from u 48.9 south of v -11.8 | | **5.38** | |
| Its edge toward the ramp | 50.5 to 84.5, -0.4 to 1.4 | | 5.20 | 4.38 (M) |
| Walkway along its street side | 58.4 to 84.5, -25.9 to -23.3; west of that to u 48.9, to v -25.3 | 5.40 | 5.22 | 4.80 (S) |

- **Parking walls:** north, on v -0.6 to -0.4, u 58.4 to 84.5, top **6.10** (between the lidar's 6.27 and the film's 5.85), in panels 5.9 m long with gaps of 0.08 m drawn dark in the image. South, on v -23.3 to -23.1, u 50.7 to 84.5, top 6.28, plain. The film has the north wall about 0.25 m lower at its east end; it stays as given. East end: closed `wall_pale` wall at u 84.5 from 6.10 to the skirt.
- **Two openings in the east canopy** (L, N): u 45.3 to 49.9 and 51.0 to 55.8, both v -32.0 to -29.6, cut through.
- **A stair rises through them** (L): foot at u 47.4, h 0.85, top at u 55.6, h 5.10, v -31.8 to -29.7, steps 0.17 m, closed underneath parallel to the steps. `wall_pale`. Its rails are left out.

**Roof plant,** `white_metal`, closed boxes with their feet sunk 0.05 m (L). Each is u; v; top:

- **Restaurant wing:** ducts -38.8 to -31.8; 3.4 to 4.8; 9.50, then -37.4 to -35.2; -3.1 to 3.4; 9.50, then -38.8 to -37.6; 0.4 to 3.4; 9.40. A pipe 0.3 m across at -30.8; -1.0; 10.40 (D).
- **Low wing, all to 8.05:** -29.9 to -20.4; 2.2 to 3.6. -21.9 to -19.9; -1.5 to 2.2. -29.9 to -27.2; -4.9 to 0.9. -10.0 to -8.0; -15.2 to -9.4. -9.0 to -8.0; -0.1 to 3.3.
- **West wing:** -52.0 to -44.8; -9.8 to -8.7; 8.50, and -50.4 to -49.0; -12.3 to -9.8; 8.90. **Hall:** 1.8 to 4.3; -7.6 to -5.3; 10.10.
- **Link:** 14.1 to 18.1; -19.1 to -13.3; 10.10. **Glass corner:** 15.4 to 19.0; -23.0 to -20.5; 10.55. **Small ramp roof:** 17.1 to 18.9; 7.2 to 9.0; 5.95.
- **Main block:** 34.6 to 37.7; -11.4 to -9.7; 12.10. 42.9 to 47.3; -1.1 to 1.0; 11.10. 40.8 to 43.6; -7.2 to -3.1; 11.20. A roof pit, 40.3 to 49.0; -11.8 to -7.6, has its deck at 8.70.

**Block beside the hall** (run 2): no duct. The lidar has a rim at 8.05 round a roof at 7.7 to 7.8, and nothing under it but the canopy's roof. Built as a closed `wall_pale` block, u -9.6 to -7.9, v -15.3 to -9.4, standing on that roof.

**Changed after the photos** (run 1): the link's box begins at u 15.6; the box at u 43 is narrower and 10.90 high, the one at u 41 to 43 is 9.95; the low wing's long duct is 7.66 high but for its east end. Three boxes that NAIP 2024 shows in the roof pit are left out.

## Street side, the controller's side

**Hall** (M): one plain face of `hall_grey` from the awning to 9.70. No joint, no lamp. **Its west wall is `wall_pale`** with a dark edge 0.36 m deep along its top (M, run 1).

- **Bay window:** a three-sided box in front of the wall. On the wall u 1.12 to 3.88; its nose at u 2.45, v -19.20, 0.45 m out. Glass to 8.22, a white cap to 8.70. White bars 0.10 m wide at the two wall edges and the nose. Level bars at 4.25, 6.45, 7.05 and 7.63; the uprights go on to the awning (M, review).
- **Awning:** u -7.9 to 13.75. From h 4.20 at the wall down to **2.98** at v -20.7, then a valance down to **2.76** (M and L, run 1). **Both ends are closed and slope:** the front edge runs from u -7.46 to 13.3. One closed wedge.
- **Under it,** at v -18.75: five pale piers 0.5 m wide from u -7.9, -2.8, 2.65, 8.1 and 13.3. Glass from G + 0.25 to 2.50, white head to 2.75. Outer bays are doors: four leaves, a bar at 0.85. Middle bays: four panes, the same bar.

**Low wing over the west canopy** (D, news film of November 2025):

- **Thirteen fins,** 0.15 m wide, from u -39.35 to -16.31 every 1.92 m, front at v -10.0, back at v -9.0, from the canopy's deck to 6.45 (M, review). `wall_pale`.
- Behind them the wall stands at **v -9.0**. In each of the twelve bays between two fins a dark window from 4.30 to 6.40, from 0.15 m east of the fin's middle to the next fin (M, review). The pale half seen in the film is the fin's own side, 1 m deep, seen aslant. The canopy's deck runs in under the fins to that wall. Beside the first and the last fin the wall goes on plain, in the same plane (M, run 1).
- Over them the dark fascia, 6.45 to 6.95. Above it the restaurant wing's own wall shows a strip of dark glass, 7.00 to 7.55, u -41.0 to -29.4, with a pale post every 2.0 m.

**West canopy:** the band has a joint every 1.88 m. Soffit at 2.97, `wall_pale`. Its roof is tinted as the far-west roof (N, review). **Eight posts,** 0.40 m square, `hall_grey` at 0.7, middles at v -15.8, u -11.4, -15.1, -18.9, -22.6, -26.4, -30.1, -33.8, -37.6 (D, spacing 3.74).

- The wall behind stands at v -10.2: `wall_pale` at 0.70 of its light, soft darkening under the soffit, with a strip of dark windows from 2.35 to 2.80, u -38.0 to -26.7, and one dark door, u -15.9 to -15.0, head 2.33 (M, review).
- Floor under the whole canopy, front at v -16.7.

**West wing:** street and west faces plain `wall_pale` from 7.25 to 2.95. Below 2.95 the wall is set back 0.5 m, in `band_warm` at 0.95 with stone courses 0.2 m high in the image (F, 2021 and 2025). One window in its east face, v -11.5 to -10.8, h 5.60 to 6.10 (M, review). The company sign on it is left out.

**Glass corner beside the hall** (D, 2025): two storeys of glass, over the whole of the south face u 13.75 to 15.0 in the hall's own plane, **v -18.7**, and the west face at u 15.0 as far as **v -21.4** (M, review). South of that the wall is closed and pale (film of 2025; NAIP 2024 only shows a roof there).

- From the top (M, run 1): `hall_grey` 9.20 to 8.85; `band_warm` to 8.34; glass to 5.83 with a white bar at 6.52; a white sill to 5.64; `band_warm`, 0.10 m proud, to 4.48; glass to 0.68 with white bars at 4.04, 3.49 and 1.61; `panel_grey` below.
- Its south face, u 15.0 to 20.4 at v -23.4, is a plain `wall_pale` wall (F, 2021).

**Main block, over the east canopy:** `wall_pale` from the canopy to the ledge, one window band 6.40 to 8.10 in five groups of three panes, u 22.75 to 46.75 (S), a bar on u 40.3, where two walls meet. Above the ledge plain. **Under the canopy** (F, 2021; paint S): the wall stands at v -25.3.

- u 21 to 43: glass from G + 0.3 to 3.95 with a white bar at 2.60, bays between seven piers 0.6 m wide, `hall_grey` at 0.7, every 3.6 m from u 21.3. The third and fifth bays are doors.
- u 43 to 58.4: plain `wall_pale`.
- A metal-clad square post, 0.9 m, `panel_grey`, middle at u 19.9, v -28.4, carries the canopy's west corner. Canopy soffit 4.15, `wall_pale`; band joints every 1.88 m.
- Floor under the canopy, front at v -33.2. Under the walkway east of it: a `wall_pale` wall at v -25.3 to the ground, u 58.4 to 84.5.

## Ramp side

All M unless marked; u falls to the right for a viewer on the ramp.

**The two gate fronts**

| Part | Deck front, u -10.0 to 16.5 | West front, u -40.1 to -10.0 |
|---|---|---|
| Navy coping | 3.60 to 3.22, v 20.4 | 3.95 to 3.58, v 20.9 |
| Grey panel band, joints every 1.88 m | 3.22 to 2.46 | 3.58 to 2.46 |
| Wall line under it, soffit at 2.50 | v 19.6 | v 20.1 |
| White panel | 0.65 to 0.33 | 2.46 to 1.94 |
| **Glass** | 2.42 to 0.65 | 1.94 to -0.05 |
| Dark base | 0.33 to the ground | none |
| Piers, 0.8 m wide, east edges, at the coping's line less 0.3 m | 14.2, 8.8, 3.55, -1.73, -6.85 | -10.2, -15.65, -21.4, -27.2, -33.0 (F), -39.3 (F) |
| Panes | 1.97 m | 1.97 m |

- **Double door,** u 14.2 to 16.7, to h 2.40, white frame.
- **A small dark awning,** u -20.0 to -17.6, h 2.52 to 3.05, 0.8 m out.
- The west end wall at u -40.1 is `wall_pale` below the band.

**Screens on the decks,** `white_metal`: posts 0.06 m every 1.95 m, a top rail 0.08 m and a foot rail 0.06 m, 0.10 m over the deck. No panes.

- Front of the deck: v 17.2, u -9.7 to 15.9, top 5.45. Its east side: u 15.9, v 17.2 to 9.5, top 5.50 (L).
- **West lane: v 8.6, u -30.0 to -9.7, top 5.66** (L, M). Between the two: u -9.7, v 8.6 to 17.2, top 5.60 (L).

**Hall:** `hall_grey` from the deck to 9.70, one level joint at 7.50, four white lamps 0.35 by 0.20 m at 7.25, u 10.5, 5.25, 0.0 and -5.2. **The airport's name,** "Monterey Regional Airport", white, one line, capitals 0.55 m high, foot at 8.35, from u 8.1 to -2.4. It is drawn in the image from Blender's own font, stretched to that length. **It must read from the ramp, not mirrored.**

**Link:** wall at v 2.8, `wall_pale`, one louvre u 18.0 to 19.4, h 7.6 to 8.1. A white glazed door, u 13.95 to 15.16, h 5.40 to 7.80, beside the hall. Before it a landing at 5.35, u 13.4 to 16.4, and a stair down to the deck at v 10.8, closed below, with a closed parapet at u 13.4 (M, run 1). Under the small ramp roof a `wall_pale` front at v 11.0 with a louvre, u 18.0 to 19.3, h 3.3 to 4.0, and a window, h 1.3 to 2.6 (F).

**Main block:** `wall_pale`, wall at v 4.6, so the roof stands 0.75 m out.

- Windows in groups of three panes, h 6.40 to 8.20: u 39.1 to 33.4, 33.1 to 27.4, 27.2 to 21.5. White bars.
- North-east part, wall at v 1.0: four louvres 1.05 m wide, h 6.20 to 8.00, from u 50.0, 48.65, 47.3 and 45.95 westward.
- **Fenced plant box:** ribbed, `band_warm` at 0.85, u 51.0 to 57.6, v 1.6 to 6.0, top 6.80, open above; one unit inside, u 53 to 56, top 6.5. Two white vents on it, 0.7 m square, u 54.8 and 55.64, top 7.8 (M, run 1).

**Under the ramp roofs**

- Navy coping 0.33 m high, then `panel_grey` down to 4.52. Wall at v 12.3: glass up to 4.42 with a white bar at 3.50 (M, run 1). Navy piers 0.5 m wide, east edges u 45.5, 39.8, 34.1, 28.4, 22.7.
- **Low wall on the ramp:** v 14.6 to 14.9, u 47.0 to 65.0, top 2.05, `panel_grey` at 0.8. Its fence is left out.
- **Under the parking,** wall at v 0.0, under a navy coping 5.20 to 4.70 and a pale fascia to 4.38, from west to east: `wall_pale` to u 57.8; dark bay to 62.0, head 3.48; navy pier to 62.5; louvre door to 63.6; roller shutter to 67.8, `wall_pale` at 0.9 from 3.88 to 2.70 and dark below; **wide dark bay** to 76.9, head 4.34; pier to 78.4; dark bay to 83.5, head 4.34 (M, run 1). Dark bays are 3.0 m deep with a floor (S).

**Restaurant wing:** wall at v 4.2. Seven panes, u -47.2 to -33.3, bars every 1.95 m, h 3.75 to 7.05, cross-bar at 4.50. The glass turns the corner at u -47.2 for one pane; behind it on the west face three dark windows, v -2.0 to 2.8, h 5.5 to 7.1 (F).

**West wing, north face:** a strip of five small dark windows, h 6.43 to 6.88: u -53.1 to -54.5 in two, -54.8 to -57.1 in three (D). A ladder, u -49.5 to -50.1, is left out.

**Far-west gates:** `wall_pale` under the navy edge. West end: two dark openings, v 4.8 to 8.1 to h 2.35 and v -3.7 to -1.3 to h 2.55, a door between them (D). Yard before them:

- Wall on v 17.6 to 17.9, u -78.0 to -42.0, `hall_grey` at 0.8 to h -0.20; over it a white frame, 1.10 high, bays of **1.44 m**, every third post going on to the ground (take-off film, run 2), filled with one closed dark panel 0.05 m thick (D). Two pale doors as high as the frame, u -54.6 to -53.3 and -76.1 to -74.7. Side wall at u -42.2, from v 13.6, ending in the yard's wall, as low and as dark as the yard's: the film shows no taller one.
- **Two white canopies,** closed slabs 0.12 m thick on four posts each, u -67.2 to -60.3 and -58.4 to -51.4, v 12.2 to 16.0, top 1.05 (N, D).

# New terminal

Everything on the land side stands on the concrete base of the rulings: `concrete`, flush with the wall above, from h 3.70 to the skirt.

## Plan and heights

| Part | Plan, u and v | Top of edge | Basis |
|---|---|---|---|
| **Black box** | **-73.3 to 79.1**, -14.7 to -2.8 | 7.93; foot of its front 2.75 | M |
| **Low block** | -79.6 to 27.6, -44.2 to -14.7 | 8.05 | M |
| Courtyard, open to the south | -45.4 to -6.2, -44.2 to -29.6; its floor and glass run on to v -28.1 | floor 3.65 | M |
| **Raised roof** | -68.1 to 16.5, -40.2 to -14.1, less the courtyard | **10.20**, foot 9.60 | M plan; height P and M |
| Canopy, west | -75.4 to -43.0, -47.5 to -44.2, and along the courtyard, u -45.4 to -43.0, to v -29.6 | 7.30, foot 6.85 | M |
| Canopy, east | -8.2 to 23.3, -47.5 to -44.2, and along the courtyard, u -8.2 to -6.2, to v -29.6 | 7.30, foot 6.85 | M |
| Terrace, west | -79.6 to -73.3, -14.7 to -2.8 | 3.70 | D |

- Decks: black box 7.71, low block 7.83, raised roof 9.98, before their falls; up to 0.56 m lower at the far ends. Black box and low block meet at v -14.7: let the lower deck dive under the other's edge.
- **Raised roof:** a slab with a black edge 0.60 m high. Under it, 1.5 m inside its outline all round, a band of dark glass from 8.00 to 9.70, a bar every 2.7 m (F). Along the courtyard's north side the tall glass takes its place.
- **Two roof units** on the black box, 1.0 m cubes with a hood, top 9.3, at u 46.1, v -11.1 and u 42.9, v -9.8 (D). Small pipes and curbs are left out.

## Apron side

One flat `black_panel` face at v -2.8 (M). No panel joint shows in the photos beyond 40 m: draw none.

| Opening | u | h |
|---|---|---|
| Long window A, 18 panes | 71.1 to 47.6 | 3.90 to 6.80 |
| Long window B, 18 panes | 39.7 to 16.2 | the same |
| Long window C, 18 panes | 8.3 to -15.2 | the same |
| **Long window D, 30 panes of 1.34 m** (D) | **-23.4 to -63.6** | the same |
| Narrow windows | 75.6 to 74.3; 44.6 to 43.3; 13.2 to 11.9; -18.3 to -19.6; **-65.7 to -67.0** (D) | 3.95 to 6.05 |

- Bars are 0.06 m wide, dark, in the image, with a pale line 0.05 m high at the head and 0.10 m at the sill. Pale diagonal braces stand behind windows A, C and D: two V shapes each, 0.25 m wide, at 2.5 times the glass (M, F).
- **Pale metal cap** along the top, 7.93 to 7.75, `pale_metal`, on all four sides of the box. **A pale strip** at the foot, 2.75 to 2.65, from u 46.0 to -61.3 (D). At 535 m the cap is half a pixel: let the image blend it.
- **Undercroft:** the box is open below 2.75. Front of the floor at v -2.8, back wall at v -7.0, `dark_gap` (S). Soffit rises 0.1 inward.
- **Concrete walls** in it, front at v **-3.1**, up to the soffit: u **61.6 to 45.2**, **5.5 to -11.7** and **-47.3 to -65.2** (D). Each has a pier 0.8 m wide, 0.15 m proud, at both ends and at the middle.
- **Return of the east wall:** the retaining wall goes on under the box to u 77.5 (M, photo 160).
- **Round columns,** 0.9 m, `concrete`, middles at v -3.3, on a grid of 8.0 m: u 70.4, 40.4, 32.4, 24.4, 16.4, -15.6, -23.6, -31.6, -39.6, -73.6 (D, within 1 m).

**East end** (M, D): an open black frame. Outer face u 79.1, v -14.7 to -2.8; the box's south side, v -14.7 from there to u 27.6, is plain black. The opening is v -13.6 to -3.1, h 3.75 to 6.65; its lintel and south side splay inward by 1.0 m to a back wall at u 76.1 of dark glass, a bar every 1.5 m. Floor 3.75, falling outward. Below it the concrete base.

**West end** (D): black, plain, u -73.3. The terrace before it has a `black_panel` front beam, h 2.70 to 3.70, v -3.6 to -2.8, open and dark under it.

## Ends and land side

- **West end of the low block, the face the controller sees,** u -79.6: `white_panel` from v -44.2 to -22.8, black from there to -14.7 with one door, v -18.6 to -17.0, h 3.7 to 5.9 (M). Panels 2.7 m wide in four rows of 1.07 m; joints in the image.
- **East end,** u 27.6: white from v -44.2 to -22.3, black to -14.7 (M). The black patches at the corners in the photos are unfinished cladding: build white.
- **South front,** v -44.2, from the west: white to u -76.0; black to -67.4; dark glass to -45.4; courtyard; dark glass from -6.2 to 15.4; black to 24.0; white to the corner (M for the glass, S for the rest). Glass h 3.70 to 6.85, bars every 1.38 m, a pale upright 0.3 m wide every 5.5 m.
- **Courtyard:** north side one tall glass wall, **v -28.1**, 1.5 m under the raised roof (F), h 3.70 to 9.70, bars every 1.5 m, one level bar at 6.6. Behind it **four timber columns** as warm strips 0.5 m wide in the image, u -37.9, -30.0, -22.0, -14.2 (D). Its two side walls are black, with glass in their southern half. Floor `concrete`, falling south, its front the skirt at v -44.2.

## Retaining walls

`concrete`, 0.45 m thick, front face at **v -3.0**, back at -3.45, both faces and ends closed, no rail (D, M). Tops fall 9.5 degrees toward the land side.

- **East:** u 79.3 to **165**, top 5.00 at the box, rising to 5.40 at u 140 and level after it. **West:** u -79.8 to **-128**, top 4.90.
- One shadow line 0.05 m high runs **1.0 m** under the top, upright joints stand every 6.0 m; both in the image. The lengths are good to 10 m.

# Footprint and OSM

- **Hide way/150871199** with the old terminal. It is one flat, glazed block in the app today (still, D). The model covers its outline within 1.5 m.
- **The new terminal hides nothing.** The hangars that stood there are in the manifest's `removes` since the tower. Seen from above, no map building is left on the plot.

Entries in `scenery/KMRY/manifest.json`, written by `common/manifest.py`. The tower's entry, `removes` and `cameraPosition` stay. **The airport's `version` stays 1.0.0.** No KMRY release has been published: tower, both terminals and the other KMRY buildings go out together, once, as 1.0.0. Neither script passes a version.

```json
{ "id": "old-terminal", "modelFile": "old-terminal.glb", "scale": 1,
  "position": { "lat": 36.5873208, "lon": -121.8503234, "height": 0, "rotation": 112.6 }, "replaces": ["way/150871199"] },
{ "id": "new-terminal", "modelFile": "new-terminal.glb", "scale": 1,
  "position": { "lat": 36.5856526, "lon": -121.8466181, "height": 0, "rotation": 112.5 } }
```

# Geometry or image

- **Image:** bars, panel joints, stone courses, louvres, ribs, seams, stall lines, the airport's name, braces, timber strips. Everything else named above is geometry; windows and doors are flush cells.
- **Stall lines** on the parking: white at 0.8, 0.10 m wide, 5.0 m long, every 2.7 m along both long walls, u 58 to 84.
- **Left out:** what the rulings name, and ladders, stair rails, bollards, benches, sensors, small pipes and everything inside.

# Materials

All opaque, single-sided, metallic 0. Reflection is `specularColorFactor`. "Sun" is L* on an upright wall facing the noon sun, or on a roof. The old terminal has twelve materials, the new one seven.

| Material | Used on | Base colour | Roughness, reflection | Sun | Shade |
|---|---|---|---|---|---|
| **Old terminal** | | | | | |
| `wall_pale` | Walls, fins, soffits, stairs | `#C7C3BB` | 0.80, 1 | 62 to 68 | 28 to 38 |
| `band_warm` | Canopy bands, glass corner, plant box | `#B8AFA6` | 0.80, 1 | 57 to 62, C* at most 8 | 24 to 33 |
| `panel_grey` | Ramp bands, clad post, low wall | `#A5A5A2` | 0.70, 1 | 46 to 52 | 16 to 24 |
| `hall_grey` | The hall; **at 0.80 in vertex colour the navy copings, fascias and piers**; at 0.70 the street posts | `#74777D` | 0.70, 1 | 35 to 41, C* at most 7 | 8 to 15 |
| `awning` | Awning | `#514748` | 0.90, 1 | 22 to 28, C* at most 8 | 3 to 8 |
| `roof_pale` | Roofs; far-west roof, back lane and west canopy tinted (1.00, 0.95, 0.88) | `#C6C2B8` | 0.90, 1 | 58 to 64 | |
| `deck_grey` | Deck and west front strip | `#B9BDBF` | 0.90, 1 | 56 to 62 | |
| `parking` | Parking deck | `#969CA1` | 0.92, 1 | 44 to 50 | |
| `glass` | All glass | `#14191C` foot to `#2A3338` head, white bars `#D9DAD8` in the image | 0.15, 2 | 12 to 45 | |
| `white_metal` | Screens, bay window's bars, plant, vents | `#D9DAD8` | 0.60, 1 | 64 to 72 | |
| `white_top` | Level tops of plant, vents and yard canopies (run 2) | `#D9DAD8` | 0.90, 1 | under 80 | |
| `dark_gap` | Undercrofts, open bays | `#3A3C3E` | 0.90, 0.3 | under 30 | |
| **New terminal** | | | | | |
| `black_panel` | Black walls, roof and canopy edges | `#606365` | 0.60, 1 | 27 to 33 | 5 to 12 |
| `white_panel` | Ends | `#D4D5D3` | 0.55, 1 | 65 to 73 | 32 to 42 |
| `roof_white` | All roofs | `#DDDBD7`, as KSJC | 0.92, 1 | 67 to 73, never over 80 | |
| `glass` | All glass | `#14191C` to `#2A3338`, bars `#3A3C3E`; long windows tinted green to `#24332F` at the head | 0.15, 2 | 12 to 45 | |
| `concrete` | Base, retaining walls, columns, courtyard | `#A7A39B` | 0.90, 1 | 51 to 57 | 19 to 28 |
| `pale_metal` | Cap, foot strip, roof units | `#B6B8B9` | 0.60, 1 | 58 to 63 | |
| `dark_gap` | Undercroft | `#3A3C3E` | 0.90, 1 | under 30 | |

- **The old terminal's four wall paints and the reflection of its `dark_gap` were changed once** after the app's stills (run 2); the table has the new ones. What they measure is in [the KMRY lessons](../kmry.md#seen-in-the-app-1).
- **Where the colours come from:** the news film of 9 November 2025 in sun (hall L* 45 to 51, band 86, awning 23 to 25, roof edges 40; whites are burnt out), the traveller's film of December 2025 in shade (wall 68, band 55, hall 33, coping 28, pier 23), the airport's photos of 2 November 2026 (black 16 in shade and 45 in raking sun, white 86, concrete 56 in shade). The bases are worked back by the guide's 0.58 rule.
- **Never paint a black wall, a pier or a post in `dark_gap`:** it comes out blue-black at L* 5. That is why the black panels' base looks grey in the file.
- **Hall and copings are one paint in two strengths:** in sunlight the film shows them 5 to 10 L* apart.
- **Glass at a slant mirrors the sky.** From the cab the windows between the fins and the bay window are seen about 70 degrees off square. Reflection 2, not more; if they pass L* 45 there, go to 1 on those cells' own copy of the material (old terminal's twelfth).
- Judge colour in the app only, and change only the base that misses, once.

**Images:** at most six per model, drawn by the scripts, 1024 px at most: glass sheet in colour, the old one with its glow; tile of joints, courses, louvres and ribs; seam tile in colour and relief; for `hall_grey` alone a sheet of 2048 by 256 with a plain spot, the hall's joint and the name. Tangents wherever there is relief.

# Night

**The new terminal is dark:** no glow in any material (owner). Its glass falls to L* **2** to 12.

**The old terminal** is lit. Basis: a dawn photo of 14 November 2015 shows gates and hall lit through the glass; levels are S. Linear values:

- **0.50 neutral,** (0.50, 0.42, 0.32): glass of the gate fronts, four bays in five, dark ones never side by side. **0.55 neutral:** panes and doors under the awning, glass corner, glass under the east canopy.
- **0.30 warm,** (0.30, 0.21, 0.12): bay window. **0.35 warm:** the restaurant's seven panes.
- **0.40 cool:** the main block's window groups, two in three. **0.35 cool:** four of the twelve windows between the fins.
- Head 1.0 to sill 0.65. Bars, frames, letters, lamps, decks, dark bays and all walls: 0.

No lit pane is brighter than the brightest lit OSM window in the same still. By day nothing glows.

# Building and judging

## Traps to expect

- **Roofs seen edge-on from the cab, at 1 to 3 degrees.** That is where dashes appear: look at 60 and 15 degrees, with flattening on and off.
- **Many roofs end at one wall,** and some nearly meet: 3.35 beside 3.45; 5.05 to 5.13; 7.71 beside 7.83. Keep a rim or a wall between them and give each its own dive.
- **Fins and screens** are 0.5 to 1.3 pixels wide from the cab at 60 degrees. If the screens crawl, make their posts 0.08.
- **The retaining walls** are 86 m long and 0.45 m thick: test joints in float32.

## Budget and stages

Aim for 14,000 triangles for the old terminal and 5,000 for the new one; the limit is 150,000 each. GLB under 5 MB, aim 1. At most 12 materials.

| Run | Build | Judged on |
|---|---|---|
| 1 | Old terminal, all masses in one grey, then every part and cell | Stills 1 to 9, gates 1 to 13 |
| 2 | Old terminal, images, colours, night, install | The same and 10; "In the app" |
| 3 | New terminal, masses to night, install | Stills 11 to 18, gates 14 to 21; "In the app" |

## Stills

Cameras in u, v, h of each model. **Solved** ones go into `views.photo`: yaw anticlockwise from +u, roll as that function takes it. Photos come from their links; none is committed. Every other camera but still 6, on the open ramp, was tried in the app for this brief: none stands in or behind a building.

| Still | Camera | Compare with |
|---|---|---|
| **Old terminal** | | |
| **1. From the cab, day, dusk, night** | Eye -237.6, -81.4, 13.3; bearing 94, 5 down, 60 and 25 wide | "What a controller notices" |
| **2. Hall, street** | Solved, 1.6 px: eye 7.08, -35.47, 3.06; yaw 100.89, pitch 1.94, roll 0.24; focal 777; 1280 by 720. Sun high from the south. Solved without lens distortion, and wrong by tens of pixels at the picture's edges. For places use both frames solved together: eye 7.6, -40.1, 2.2; focal 1036; distortion -0.137; yaw 100.87, pitch 3.77, roll 0.09 | [News film](https://www.youtube.com/watch?v=-V3JTU3ly0w) at 4 s. Check: hall's top corners 180, 119 and 1132, 53 |
| **3. West canopy and fins** | Solved, 5 px: eye 1.52, -39.03, 2.94; yaw 132.81, pitch 1.92, roll -2.67; focal 778; 1280 by 720. Solved without lens distortion, and wrong by tens of pixels at the picture's edges. For places use both frames solved together: eye 7.6, -40.1, 2.2; focal 1036; distortion -0.137; yaw 139.07, pitch 3.81, roll 0.77 | The same film at 6.4 s. Check: hall's corner 878, 130; west wing's corner 279, 340 |
| **4. Ramp, hall and gates** | Solved, 2 to 10 px: eye -12.50, 84.05, 2.37; yaw -81.82, pitch 2.78, roll 0.95; focal 2694; 1920 by 1080, optical centre 840, 537 (`shift` 0.0625, -0.0016) | [Traveller's film](https://www.youtube.com/watch?v=6P3Y5bU3xIE) at 7 s. Check: hall's top 364, 421 and 1071, 423; deck's corner 50, 605 |
| **5. Ramp, east part** | Solved, 5 px: eye 60.92, 77.86, 5.58; yaw -95.17, pitch -2.53, roll 1.37; focal 2750; 1920 by 1080 | The same film at 246 s. Check: ramp roof's corner 1303, 430; main block's 1489, 260 |
| 6. Ramp, west part | Eye -45, 70, 3; aimed at -50, 5, 4; 50 wide | [Take-off film](https://www.youtube.com/watch?v=O7v8XcAoEcA), 2:36 to 2:50, by eye |
| 7. Street, both ends | Eye -85, -48, 3, aimed at -25, -14, 5; eye 75, -70, 4, aimed at 38, -28, 5 | Films above; [walk of 2021](https://www.youtube.com/watch?v=R-C7d3IS87U), first 60 s, for shapes only |
| 8. Close | Eye 22, 46, 3; aimed at 2, 20, 3.5 | Bands, piers, screen |
| 9. From above | Eye -95, -75, 35; aimed at 5, -5, 4; and straight down, 170 m wide | NAIP 2024 and 2022 |
| 10. Runway | Eye 0, 300 at h 5 and 40; 0, 1000 at h 15; aimed at 0, 0, 5; 60 and 15 wide. Eye 0, 3000, 60 as a silhouette | No crawl, no dash; a low line with one box in the middle |
| **New terminal** | | |
| **11. From the cab, day, dusk, night** | Eye -614.9, -36.7, 9.5; bearing 111, level, 15 and 60 wide | White end beside black end |
| **12. East end and apron front** | Solved, 3 px: eye 104.36, 15.14, 15.32; yaw -155.00, pitch -15.23, roll -0.14; focal 1496; 1920 by 1280; overcast | [Photo 160](https://www.montereyairport.com/sites/main/files/main-images/dji_0160.jpg). Check: box's corners 284, 552 and 694, 600; low block's 617, 355 |
| **13. West end and land side** | Solved, 5 px: eye -172.81, -102.60, 27.67; yaw 6.67, pitch -13.28, roll -0.32; focal 1488; 1920 by 1280 | [Photo 143](https://www.montereyairport.com/sites/main/files/main-images/dji_0143.jpg). Check: low block's corner 266, 590; raised roof's 300, 535 |
| **14. Window D and undercroft** | Solved, 1.8 px: eye -70.14, 0.24, 9.51; yaw 3.73, pitch -19.18, roll -0.67; focal 1498; 1920 by 1280 | [Photo 157](https://www.montereyairport.com/sites/main/files/main-images/dji_0157.jpg). Check: window's upper ends 1716, 737 and 1158, 213 |
| 15. Its west end | Solved, 3 px: eye -35.3, 15.0, 10.1; yaw -139.3, pitch -22.7, roll 1.0; focal 1489; 1920 by 1280 | [Photo 154](https://www.montereyairport.com/sites/main/files/main-images/dji_0154.jpg). Check: window D's upper west corner 1203, 183 |
| 16. Land side | Eye -25, -130, 14, aimed at -25, -30, 6; eye -200, -60, 8, aimed at -60, -25, 5 | Base, courtyard, canopies |
| 17. Close and east wall | Eye 60, 32, 4, aimed at 35, -3, 4.5; eye 190, 60, 20, aimed at 60, -10, 4 | Undercroft, wall |
| 18. Runway | As still 10 | No crawl, no dash; one long flat box |

- In a stills plan, height counts from the ellipsoid: with flattening on add **23.30** to the old terminal's h and **27.16** to the new one's. Throw the first view away.
- Photos 12 to 15 show scaffolds and bare parts: compare edges, openings and joints, not finish. In 13 the concrete base replaces the ground.
- **For the owner, from the app:** 1 and 11 by day, dusk and night, 2, 3, 4, 7, 8, 12, 16.

## Gates: the build fails without them

On the GLBs read back from disk, beside `measure.standard` (limit 150,000), `flicker` and `hidden_levels`. "Near" is within 0.10 m; F and S parts as built. Rays come from outside.

Both models: 1 and 2. Old terminal: 3 to 13. New terminal: 14 to 21. Manifest: 22.

1. Triangles at most 150,000; GLB at most 5 MB; materials at most 12; images at most 6, none over 2048 px. Double-sided, not opaque, open edges, inward shapes, missing tangents: 0 each.
2. Every rim's top falls 0.083 m over its 0.5 m, within 0.005. No upward level face within 0.6 m behind an outer face.
3. Extent: u -78.0 to 84.5, v -33.4 to **21.7** (the small awning stands 0.8 m out from v 20.9), h -5.0 to 12.1.
4. Rays down, near, less the deck's fall at that place, the tilts of the hall, the west front strip and the far-east ramp roof (0.012) and of the deck over the gates (0.010) included: (3, 0) 9.4; (-44, 0) 8.15; (-15, -5) 6.87; (-54, -12) 7.45; (30, -5) 10.15; (45, -20) 10.07; (17, -8) 8.64; (3, 12) 3.36; (-25, 16) 3.75; (-20, 10) 3.45; (-60, 0) 3.45; (-25, -14) 3.35; (35, -29) 5.10; (35, 10) 5.05; (70, -12) 5.38.
5. Rays down at (47.5, -31) and (53, -31) pass the canopy and meet stair or floor under h 4.6. At (50.4, -31) they stop near 5.1.
6. Level rays along +v at u 5, h 7.0 meet `hall_grey` at v -18.75; along -v at u 5, h 7.0 meet it at v 4.55. At u 2.2, h 5.0, along +v: `glass` near v -19.11.
7. Counts: 13 fins, 8 posts, 5 piers under the awning, 11 navy piers on the gate fronts, 5 under the east ramp roof, 7 restaurant panes, 9 panes in the main block's ramp side, 4 louvres.
8. Fins: middles at u -39.35 + 1.92 n, within 0.03. Posts: -37.6 + 3.74 n, within 0.05.
9. The west screen's posts stand at v 8.6, their tops near 5.66, and none at v over 10 west of u -10.
10. Coping tops along the ramp at u -25, 3, 30, 52, 70: 3.95, 3.60, 5.50, 5.30, 5.20.
11. A ray along -v at h 5.0, u 3 from v 30 passes between the posts of the front screen and meets `hall_grey`.
12. The name's strip reads "M" at u 8.1 and "t" at u -2.4.
13. Glow: none on any material but `glass`.
14. Extent: u -128.0 to 165.0, v -47.5 to -2.8, h -5.0 to 10.20.
15. Rays down, less the fall: (50, -9) 7.71; (-75, -30) 7.83; (-25, -20) 9.98; (-25, -35) 3.65; (-60, -46.5) 7.30; (-76, -8) 3.70.
16. Level rays along -v at h 5.5: `glass` at u 60, 28, -3, -30, -60 and `black_panel` at u 73, 46, 42, 14.5, 10, -17, -21, -64.6, -70, all near v -2.8. So window D is one piece from -23.4 to -63.6.
17. The same at h 1.5: `concrete` near v -3.1 at u 50, 0, -52; nothing before v -6.9 at u 34, 18, -21, -37.

    17b. At u 78.3, h 1.5 a ray along -v meets `concrete` at v -3.02.
18. Along +u at h 6.0: `white_panel` at v -40 and -25, `black_panel` at v -20, all near u -79.6; at h 2.0 `concrete` there. Along -u at v -8, h 5: `glass` near u 76.1.
19. A level ray along -v at u 0, h 9.0 passes over the black box and meets `glass` near v -15.6; at h 9.9 `black_panel` near v -14.1.
20. Retaining walls: tops at u 90, 150, -100: 5.05, 5.40, 4.90; both faces hit; nothing of the model at v over -2.75.
21. Glow: none anywhere.
22. After tower and both terminals install, in any order: three entries, the tower's entry, `removes` and `cameraPosition` unchanged, version 1.0.0; `check_scenery.py --strict scenery/KMRY` passes.
23. **Four gates are proved by breaking them:** drop one fin (7 fails), move the west screen to v 18.5 (9 fails), split window D at u -51 (16 fails), make one rim level (2 fails).

If a count or a height here disagrees with the tables above, the tables win: report it and correct the gate.

## In the app

Order: stills 1 and 11 with flattening on, then off; 40 m, 300 m, 1 km, 3 km; the street and land sides; straight down with the models off and on. Each at noon, with the sun under 10 degrees and at night with darkening on and off, OSM buildings in frame. These are gates:

24. Ground at both origins within 0.10 m of the table, on every load that counts. A larger miss is reported before any height is changed.
25. No gap, no floating edge, no bright picture under canopies, awning or undercroft, all the way round, flattening on and off.
26. The OSM block does not show. The tower passes its own view from the cab again, since the airport is published as one.
27. No line, dash or crawl on roofs, rims, fins, screens and caps from the cab at 60 and 15 degrees and from stills 10 and 18, two stills 0.5 m apart.
28. No level surface over L* 80, low sun included. By day nothing glows. At night no pane outshines the brightest lit OSM window.

**Calibrations,** measured once and recorded in `docs/modelling/kmry.md`. One outside its range changes that paint once, is measured again and stands:

- The colour ranges under "Materials", sun and shade, in one load. The lightest wall and roof edge are at most 8 L* over the lightest sunlit OSM wall facing the same way; check the new terminal's white end first.
- Contrast from the cab: hall against pale walls at least 20 L*, black end against white end at least **20** at noon, when both are in shade; 30 at dusk.
- Night with darkening on: pale walls L* 11 to 17, hall 5 to 12, new terminal's glass **2** to 12, its roof 11 to 17.
- Outline against stills 2 to 5 and 12 to 15: the largest miss in pixels, and where. Expect up to 8 on the new terminal.
- Half the lidar returns within 0.05 m of the old terminal's roofs (`lidar/pts.npz` in the dossier's working folder). Triangles by part, build time, GLB size.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Old: street side of the main block and under the east canopy, since the repaint | Shapes of 2021, colours of 2025 |
| Old: top of the parking wall; walls under the parking; far-west doors; night windows | As given |
| New: everything after 12 November 2026 | The November state, closed and finished |
| New: place, 2 to 4 m; ends of the retaining walls | As given. Check on the next NAIP photo |
| New: panels of the south front and courtyard sides; undercroft | As given, S |
| New: west end of the black box and start of the west wall, perhaps 1 m further west (photo 154) | As given |

Nothing here stops the build. The new terminal is finished from photos after it opens in summer 2027; the old one is looked at again when its future is settled.
