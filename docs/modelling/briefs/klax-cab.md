# Brief: KLAX tower cab

Issue TC3D-749 (Bring in DN's tower cab for KLAX), part of TC3D-715 (Bring in DN's tower cabs for KSFO, KSJC, KSMF, KLAX and KMRY). The inside of Los Angeles' tower cab: DN's textured original, cut to a budget and fitted into our measured tower. It is the fifth cab, after [Oakland's](koak-cab.md), [San Jose's](ksjc-cab.md), [Monterey's](kmry-cab.md) and [Sacramento's](ksmf-cab.md).

Read first: [the way a cab is brought in](../README.md#bringing-in-another-authors-tower-cab), [what Oakland's taught](../koak.md#tower-cab), the [look guide](../../scenery-art-direction.md), and the [record of the owner's choices](../../plans/canvases/tc3d-716-tower-cab/README.md). Where this brief differs from them, this brief wins. What the four briefs settled is named here by its section and holds.

- **Basis letters:** **D** is measured on DN's file for this brief, **T** is taken from `scripts/scenery/klax/tower.py` or its GLB, **W** is worked out from the two, **C** is chosen here and listed under "Chosen here". A number without a letter in a table has that of its column or row.
- **This model is an interior:** San Jose's brief says at its head which rules of the look guide do not hold for it.
- **The credit is "Tower cab by DN"** in every file, comment and picture. DN's full name is written nowhere.
- **The eye stands at 78.86 m and the carpet at 77.10 m:** the owner's ruling, choice A of "The eye". The other choices stay there as the reasons for it.

| | |
|---|---|
| Scripts | `scripts/scenery/klax/cab_cut.py` (reads DN's file) and `scripts/scenery/klax/cab.py` (builds, measures, stills, installs) |
| Output in `scenery/KLAX/` | `cab.glb`, `role: cab` |
| Source | `lax-atct.glb` in the folder `derived` that the issue names: 114,013,156 bytes, SHA-256 `d9b248d70d0bc3ae13313b2d8dfdc51bf529293686b8dd8ac187ab1efb58367c` |
| Origin | On the tower's axis, at the top of the carpet |
| Triangles, size | Aim 131,000, limit 145,000 (ruled); aim 7.5 MB, limit 8.5 MB |
| Pieces meant to float free | None. The 44 lamps end in their tracks |

**The source is untrusted and stays outside the repo,** as in San Jose's brief.

# The eight findings that shape the work

1. **Our eye is the wrong height, not our sill.** See "The eye".
2. **His cab fits ours almost exactly** (D, T). Both have eight sides, long and short in turn, with three panes and one. At the glass foot his glass stands 0.06 m inside ours on a long side and 0.11 m on a short one, at the head 0.29 and 0.26 m. His window is 2.50 m high, ours 2.55. No desk moves.
3. **Every face is wound the wrong way round,** as in the other files (D). Swap two corners of every triangle and drop the stored normals. Writing then reads right, so the room is not mirrored.
4. **Faces lie on each other** (D): 902,573 are stored twice, 129,924 once, about 34,000 more often, some over a thousand times. 51,568 are under 1e-9 square metres.
5. **The room is Los Angeles' own** (D): its screens show its runways and its own weather line, and its plan repeats in no other file. Only devices repeat: see "Used again".
6. **Of 2,267,757 triangles about 504,000 show from the room or from outside,** 81,000 of them from the eye (D). The louvres of the cupboard doors hold 498,000, the lamps 351,000, one white coffee machine 329,000.
7. **His devices hide a third of runway 07L/25R,** its east threshold too (W). Most of them hang 0.07 to 0.14 m over the desk. Let down onto it, with the dark screen on bearing 102 gone, three of the four runways are free.
8. **Our tower's own roofs run through under the cab,** up to 76.89 m (T). They lie 0.21 m under the new carpet, and the stair has to end above them.

# The eye

Today the eye stands at 77.95 m, 0.30 m over the glass foot. The other towers have 0.6 to 1.0 m.

| Height | Value | Source | Error |
|---|---|---|---|
| Glass foot | 77.65 m | The [dossier](../dossiers/klax.md#control-tower)'s photo of 23 February 2007, its solved camera laid over the photo again for this brief: foot, head at 80.20 and parapet at 82.50 all lie on the picture's edges | 0.05 m there; the photo of 20 October 2008 reads about 0.25 m higher |
| Floor under the foot | 0.74 m (29 inches) | [FAA Order 6480.7D](https://www.faa.gov/documentLibrary/media/Order/6480.7D.pdf), paragraph 150, of 2004: "The cab windowsill shall be 29 inches above the cab floor" | The tower was opened in 1996, before this edition; that it was built to the same figure is inferred |
| **Floor, from those two** | **76.91 m** | W | about 0.25 m |
| Eye over the floor | 1.52 m | The same order's glossary: "CAB EYE LEVEL. Five feet above cab floor height" | None |
| The present eye | 77.95 m | No measurement. [The tower's brief](klax-tower.md#eye-height-and-manifest) took what `height` 74.0 gives with terrain flattening on, so that the eye stayed in the glass with it off as well. Since `heightAboveGround` holds the eye in both cases, that reason is gone | Too low by 0.5 to 0.9 m |

- No published height of the cab's floor was found, and no photo from inside that shows the horizon in the window.
- **What the low eye costs today** (W): in the middle of a side the sill would end the view 3.5 degrees down. The nearest parts of all four runways lie 4.9 to 7.1 degrees down. They show today only because the tower's band is not drawn from inside; with any room in place they vanish.

| | **A, recommended** | B | C | D |
|---|---|---|---|---|
| | Eye 78.86, floor 77.10 | Eye 78.67, floor 76.91 | Eye 77.95, floor 76.19 | Eye 77.95, floor 77.10 |
| Sill over the floor | 0.55, as DN has it | 0.74, as the order has it | 1.46 | 0.55 |
| Sight | Over the desks, 10.6 degrees down | The same | Ends at the sill, 3.5 down: no runway's near part | Eye 0.85 m over the floor, behind the desk's edge |
| Glass head from the eye | 13.3 degrees up | 15.2 | 21.7 | 21.7 |
| Our roof, 76.89 m | 0.21 m under the carpet | 0.02 m under it | Comes through the carpet by up to 0.70 m | 0.21 m under it |
| New ceiling, underside | Z 3.14 | Z 3.33: lamps, tracks and strip rise by 0.19 more | | |
| Room | Fits | A board 0.19 m high between his ledge and our sill, on the sides without a desk | | |
| | Stands | Stands | Out | Out |

- **Moving our sill is out:** it would have to go down by about 0.7 m, nearly three times what the photos allow, and the tower would look different from outside.
- **A over B:** the two differ by 0.19 m, less than the error. In A his windows, ledge and ceiling fit ours without a board, and the carpet clears our roof.
- **Under B these numbers change:** `height` of the entry 76.91; `heightAboveGround` 78.67; `cameraPosition.height` 74.7; glass foot Z 0.74, sill 0.76, glass head 3.29, ceiling 3.33; every Z of a lamp or track 0.19 higher; the limits under "Refitting" and gates 5, 7, 8 and 9 with them. Desks, devices and monitors keep their Z.

# Place

**Cab coordinates,** used for every number here and equal to the model's own in Blender, in metres:

- X = source x + 5.90; Y = 5.65 - source z; Z = source y - 2.24. Z 0 is the carpet (D). The axis is the middle of his outer walls and of his eight panes, true to 5 mm.
- In `cab_cut.py` that is `ORIGIN = -5.90, 5.65, 2.24` and `AXIS_BEARING = 83.3`.
- The compass bearing of a point is 83.3 - atan2(Y, X). +X looks to 83.3, -Y to 173.3, -X to 263.3, +Y to 353.3. **X and Y are the tower's own u and v,** so in the stills the cab is not turned.
- **a** is the distance from the axis square to a long side, on bearings 83.3, 173.3, 263.3 and 353.3. A short side, on 38.3, 128.3, 218.3 and 308.3, stands 0.79 farther out at the glass foot and 0.78 at its head (T). **Take 0.79 below Z 1 and 0.78 above.** `FARTHER` is 0 and 0.79 in turn.

```json
{
  "id": "cab",
  "role": "cab",
  "author": "DN",
  "modelFile": "cab.glb",
  "scale": 1,
  "position": { "lat": 33.944001, "lon": -118.403819, "height": 77.10, "rotation": 83.3 }
}
```

- The entry has no `replaces`. `heightAboveGround` becomes **78.86**, `height` **74.9** (C), heading stays 102. 74.9 puts the eye at 78.83 m with terrain flattening on and at 80.03 with it off, until the app knows the ground (W, from the ground heights in the tower's brief). Both lie in the glass.
- **Version 1.1.0** (C). 1.0.0 is published; the manifest stands at 1.0.1, which is not. `author` becomes "TowerCab 3D. Tower cab by DN". `theme_building.py` gives no version to the install and checks for none, so it does not fail after the cab.

| Level | Above ground | Z | Basis |
|---|---|---|---|
| Our roof under the cab, highest | 76.89 | -0.21 | T |
| New floor of the stair | 76.96 | -0.14 | C |
| Carpet | 77.10 | 0 | C |
| Carpet between the two middle desks | 77.34 | 0.24 | D |
| **Our glass foot,** a 4.97 | 77.65 | 0.55 | T |
| **New sill,** top | 77.67 | 0.57 | C |
| Rear part of the window desks, on which most devices stand | 77.96 | 0.86 | D |
| Front part of the window desks, kitchen counter | 78.06 | 0.96 | D |
| Middle desks | 78.21 | 1.11 | D |
| Back wall of the kitchen counter | 78.27 | 1.17 | D |
| **The eye** | 78.86 | 1.76 | C |
| DN's window head and ceiling, which go | 80.15 | 3.05 | D |
| **Our glass head,** a 5.65 | 80.20 | 3.10 | T |
| **New ceiling,** underside | 80.24 | 3.14 | C |
| Edge of our tower's own dark ceiling | 81.00 | 3.90 | T |

**The eye stands on the raised carpet,** 1.52 m over it: the five feet of the FAA's order.

## Turn

His sides lie within 0.1 degrees of right angles to X and Y (D). Both cabs repeat every 90 degrees, so four turns fit our posts equally well. The runways lie on bearings 283 to 14 and 102 to 231.

| +X looks to | Radar monitors at the windows, of 9, toward a runway | Strip screens, of 6 | Voice screens at the windows, of 11 | Stacked screens | Stair, kitchen |
|---|---|---|---|---|---|
| **83.3** | **7** | **4** | **8** | **85, between the runways** | 265 and 285, between the runways |
| 173.3 | 6 | 2 | 6 | 175, before 07L/25R | 355 and 15, before 06R/24L |
| 263.3 | 7 | 5 | 7 | 265 | 85 and 105, before the east thresholds |
| 353.3 | 4 | 2 | 5 | 355, before 06R/24L | 175 and 195, before 07L/25R |

- **Built with +X on 83.3** (C). 263.3 is as good for the radars, but the coffee machine would stand before the threshold of 25R. The package's own heading, 171.6, less 90 gives 81.6, by the reading that gave 4.2 at San Jose.

**DN's posts against ours** (W), all of which are replaced by ours:

| Post | His bearing from a long side's middle | Ours | Apart at the glass foot | At the head |
|---|---|---|---|---|
| Eight corners | 32.2 degrees | 32.6 degrees | 0.11 m | 0.29 m |
| Two on each long side | a third of the side | the same | 0.07 m | 0.29 m |

## Our tower from inside

- **Posts: they show already.** Sixteen bars 0.15 m wide run from the glass foot past its head, and on to the ceiling's edge (T). None goes on under the glass, so no casing and no move is needed.
- **Header: only its lower edge shows.** Between the glass head, 13.3 degrees up, and the edge of our dark ceiling, 22.3 degrees up, one sees the sky (T). The closing strip fills that.
- **`tower.py` needs three things.** Glass, bars, band and everything seen from outside stay.
  1. `EYE` 78.86 and `EYE_UNFLATTENED` 80.03, and `CAMERA` with `height` 74.9. The eyes of its rays, now `EYE`, 79.0, 79.95 and 77.0, become 77.95, `EYE`, 79.5, 80.03 and 77.0. The glass is then looked through from both ends.
  2. The second glass: `set_panes_apart` on the finished GLB and `measure_panes(report, whole, 16, 12)` (16 faces of the panes, T; 11 materials now), with every other measure on `without_clear_panes(whole)`. The material is named `cab_glass` already.
  3. The heights in the "View from inside the cab" stills follow `EYE`. The tower's roofs then begin 16 degrees under the horizon, not 9.

## What the controller sees from 78.86 m

The camera opens on bearing 102. Bearings and distances come from `src-tauri/resources/runways.csv` and `scenery/KLAX/manifest.json` (W), angles are below the horizon over level ground.

| Direction | What | Distance | Angle |
|---|---|---|---|
| 10.6; 282.7 | Runway 24R, 06L, thresholds | 914; 2,576 m | 4.9; 1.8 |
| 352.9 | 06L/24R at its nearest, near edge | 848 m | 5.3 |
| 13.7; 275.9 | Runway 24L, 06R, thresholds | 708; 2,898 m | 6.4; 1.6 |
| 352.8 | 06R/24L at its nearest, near edge | 638 m | 7.1 |
| 101.7; 237.0 | Runway 25R, 07L, thresholds | 2,249; 1,672 m | 2.0; 2.7 |
| 172.8 | 07L/25R at its nearest, near edge | 704 m | 6.4 |
| 110.5; 231.1 | Runway 25L, 07R, thresholds | 2,055; 1,803 m | 2.2; 2.5 |
| 173.0 | 07R/25L at its nearest, near edge | 921 m | 4.9 |
| 83.0 | Theme Building, its middle | 125 m | 32 |

- **Sight ends at the back edge of the desks,** 10.6 degrees down in the middle of a side and 9.1 on a short one, not at the sill (W). On bearings 263 to 320, without a window desk, it ends at the counter's back wall, 8.9 down, or at the new sill, 11.2 down on the short side.
- **What of each runway's middle line is hidden,** asked every 20 m (W):

| Runway | As DN placed his devices | As this brief places them |
|---|---|---|
| 06L/24R | 18 of 135 | 0 |
| 06R/24L | 33 of 153 | 22: pieces between bearings 325 and 9 |
| 07L/25R | 61 of 181, with the threshold of 25R | 8 single places; the threshold is free |
| 07R/25L | 0 | 0 |

- **Runway 06R/24L stays partly hidden** by the tops of the devices on the north side. It lies 6 to 7 degrees down, so close that only an empty desk would show all of it. The threshold of 06R is free. So are the first 40 m of 24L, edge to edge; at 50 and 60 m the voice screen on 8 hides three of six points asked (W).
- The Theme Building, 32 degrees down, lies hidden under the desk. From the eye it shows today.
- A picture at the default pitch, 60 degrees wide on a 16 by 9 screen, reaches from 14 degrees up to 22 down: windows, devices, desks, the fronts beneath them.
- The nearest screens stand on the two middle desks, 1.5 to 1.7 m away; the others 3.3 to 5.2 m. One metre at 4 m covers 415 pixels.

# What goes and what stays

## Goes

| Part | How to find it (D) |
|---|---|
| **The life-size person** | Everything with X 0.85 to 1.50, Y 0.50 to 0.72, Z 0.20 to 2.05: 1,948 triangles. Picture 689 is the face |
| Balcony, rail, outer walls, posts, roof, fascia | `__AUTO_6`, `__AUTO_7`, `__AUTO_10`, `__AUTO_11`, `__AUTO_12`, whole |
| Panes and blue shades, with their rolls | `Glass_Basic_01`, `__0103_Blue_1`, and all else of the room over Z 1.95 but lamps, tracks, four light panels and two discs |
| Ceiling | `PBR0216_10_DOWNLOAD600` and `__auto_13` over Z 2.9; built anew |
| White ledge and lining under the windows | `_0128_White` with a over 4.60, Z 0.40 to 0.80; what crosses a 4.93 is cut there |
| Stair under Z -0.14 | Cut there: our tower's roof runs through it |
| Small figure on the post on bearing 162 | X 0.95 to 1.20, Y under -5.05, Z 2.15 to 2.40 |
| Extinguisher's arrow sign, on DN's post | Picture 108 |
| **The dark screen on bearing 102** | Picture 279, with its arm. The wall clock over it stays and takes its place |
| Joke sign on the screen on bearing 85, notebook page, papers, the food in the toaster | "Pictures" |
| Clear glass | Every material with alpha under 1. The coffee machine's jar, the tape dispenser and the lamps' lenses are built opaque |
| Letters made of triangles, single flat pieces under 0.06 by 0.03 m and 0.6 mm thick | On keyboards, jack plates, coffee machines, telephone. None is built in their place |

## Stays, and what it may cost

"Seen" counts what shows from 64 places in the room or from 36 outside, with our walls, sill and ceiling in the drawing. The budget is a limit for each row. **14,000 more are a reserve,** first for the chairs, then for the doors.

| Group | Box in X; Y; Z, or place | Stored | Seen | Budget | How |
|---|---|---|---|---|---|
| **Chairs, 6** | Table below | 246,500 | 71,000 | 45,000 | Oakland's chair, 7,500 each |
| **Louvred doors, 39 leaves in 20 cupboards,** 920 slats | Under the desks: a 4.10 to 4.22, Z 0 to 0.86; middle desks: Y 1.15 to 1.26 and -1.41 to -1.30, Z 0.24 to 1.09 | 497,800 | 166,000 | 17,000 | Rebuild: a flat leaf, each slat a half-round of 12 triangles, handle and lock as boxes. The slats are the pieces of 400 triangles |
| **Lamps, 44** | Table below | 351,200 | 73,900 | 5,300 | Oakland's, 115 each |
| Tracks 10, light panels 4, discs 2 | Z 2.95 to 3.08 | 12,300 | 1,800 | 500 | Rebuild; the discs as pillars of 16 sides |
| Strip screens, 6 | "Monitors" | 3,800 | 900 | 900 | Rebuild: frame, flat back, foot |
| Radar monitors, 11 | "Monitors" | 14,600 | 4,900 | 2,800 | Rebuild one flat housing 0.47 by 0.39 by 0.06 m; the two on the middle desks with their stands |
| Surface screens, 8; camera screens, 2 | "Monitors" | 11,400 | 3,200 | 2,500 | Rebuild one housing 0.445 by 0.367 by 0.05 m |
| Information screens, 7; taxi screens, 3; flow and weather, 3 | "Monitors" | 33,700 | 11,300 | 2,400 | Rebuild flat frames, post and plate |
| Briefing screen, scales screen | -2.53 to -2.07; 4.36 to 4.60; 0.86 to 1.36, and 4.43 to 4.54; 0.26 to 0.63; 0.86 to 1.70 | 65,200 | 7,500 | 1,800 | Oakland's office monitor with these sizes, the second on a post 0.5 m high |
| Clearance screens, 2 | -3.27 to -3.18; -1.25 to -0.84; 0.96 to 1.34, and -3.20 to -3.11; -0.32 to 0.09; 0.96 to 1.41 | 10,400 | 2,300 | 500 | Rebuild |
| Voice screens, 16 | "Small screens" | 52,600 | 13,500 | 4,200 | New here: a pale box 0.33 by 0.29 by 0.12 m with a dark frame, two rows of dark slots at one side, a grey stand |
| Wall clock | 4.26 to 4.43; -1.74 to -1.19; 1.36 to 1.50 after the move | 200 | 120 | 60 | Keep the housing |
| Wind displays, 2 | On bearings 33 and 131 | 4,500 | 1,500 | 300 | A bezel 0.20 by 0.16 m on a short post |
| Radar keyboards, 7 | Table below | 46,000 | 11,800 | 7,400 | Oakland's, the ball on the right |
| Surface keyboards, 6, each with a ball pad | Table below | 49,200 | 11,400 | 3,300 | New here: one flat body, keys as one picture on a raised plate, the pad with a half ball |
| White keyboard | -3.20 to -3.00; -0.78 to -0.29; 0.98 to 1.02 | 101,600 | 15,000 | 900 | Oakland's flight data keyboard |
| Computer keyboards 6, mice 6 and one with a ball | "Keyboards" | 9,800 | 2,100 | 1,400 | Oakland's |
| Visual range panels, 2 | 3.97 to 4.21; -3.16 to -2.91; 0.94 to 1.09, and 3.80 to 4.00; 3.09 to 3.33; 0.88 to 1.05 | 3,500 | 1,100 | 900 | Plate, photo, keys as boxes |
| Wind shear boxes, 2 | 2.41 to 2.73; 4.11 to 4.40; 0.96 to 1.26, and 2.12 to 2.48; -4.54 to -4.31; the same | 2,600 | 1,200 | 300 | Rebuild plain |
| Desk telephone; paper tray | -1.11 to -0.91; -1.41 to -1.29; 1.11 to 1.33, and -0.89 to -0.54; -1.36 to -1.10; 1.11 to 1.21 | 8,100 | 4,500 | 2,650 | Cut; keep |
| Strip printers, 2, and holders, 2 | 4.16 to 4.40; -0.59 to -0.41; 0.96 to 1.21, and -3.43 to -3.13; -0.04 to 0.40; the same | 2,200 | 1,400 | 1,100 | Oakland's printer; keep the holders |
| Clearance rack, three panels | -3.42 to -3.22; -0.76 to -0.31; 0.96 to 1.11 | 4,900 | 1,900 | 900 | Photos on plates, keys as boxes |
| Toaster oven | -3.30 to -3.05; 0.52 to 0.99; 0.95 to 1.19 | 1,200 | 220 | 400 | As Sacramento's: box, dark window, handle, three knobs |
| Coffee machine | -3.40 to -2.88; 1.12 to 1.34; 0.96 to 1.62 | 74,600 | 14,500 | 4,000 | Oakland's cut. What stands over Z 1.45, a loose spare part in the air, goes |
| Sink with tap | -3.40 to -3.02; 1.46 to 1.84; 0.77 to 1.15 | 34,400 | 11,400 | 3,000 | Oakland's cut |
| White coffee machine | -3.27 to -3.15; 4.01 to 4.26; 0.96 to 1.23 | 338,600 | 22,900 | 1,500 | Rebuild from lathes and boxes, no part under 0.01 m |
| Switch plates, soap dispenser, fire panel | On bearings 317 and 293 | 15,700 | 2,100 | 850 | Rebuild plain |
| Extinguisher | -4.77 to -4.67; 2.90 to 3.02; 0.19 to 0.50 | 7,000 | 1,000 | 900 | Oakland's cut |
| Computer case; microwave; blue bin | -2.69 to -2.60; 4.38 to 4.69; 0.86 to 1.15, then -1.53 to -1.07; 0.48 to 1.24; 0.45 to 0.87, then -0.47 to 0.05; 1.95 to 2.24; 0 to 1.03 | 10,400 | 2,500 | 800 | Box; box; keep |
| Clipboard; binoculars; light gun | On bearings 71, 2 and 358, 103 | 52,000 | 4,000 | 900 | Monterey's plate; cut; cut |
| Pens, tape dispenser, desk lamp | 1.36 to 1.90; -1.44 to -1.02; 1.11 to 1.32, and -3.06 to -2.94; -1.46 to -1.27; 0.96 to 1.31 | 24,100 | 9,500 | 1,700 | Cup as a pillar of 12 sides with six pens; rest rebuilt |
| Jack plates 10, small plates 20, pink labels 7 | Under the desks' front edge, Z 0.86 to 0.93 | 17,000 | 7,000 | 2,600 | Rebuild one of each |
| **Room:** carpet, desks, counter, fronts, middle desks, stair, parapet | All that is left | 54,600 | 16,000 | 12,000 | Keep; the carpet on a grid of 0.25 m |
| Sill, lining, ceiling, strip, stair's floor | "Refitting" | | | 900 | New |
| Monitors, 44 | "Monitors" | | | 88 | New |

Stored and seen are rounded to a hundred. A row whose box takes in a neighbour's pieces is set apart by the order of the list, screens before keyboards, as in Oakland's `GROUPS`.

**Chairs** (D): the middle of the foot ring, the floor under it, and the bearing the sitter faces. Take the third as the master. All have a pale blue seat.

| X | Y | Floor | Faces | | X | Y | Floor | Faces |
|---|---|---|---|---|---|---|---|---|
| 3.545 | 0.047 | 0 | 77 | | -0.877 | -2.627 | 0 | 167 |
| 3.048 | -2.840 | 0 | 129 | | -2.569 | 2.917 | 0 | 352 |
| **0.105** | **-2.430** | **0** | **167** | | -0.268 | 0.478 | 0.24 | 352 |

**The sixth stands under the eye** and hides part of the raised carpet. It stays.

**Lamps** (D, raised by 0.09 with the ceiling): the middle of the lens, and the way it looks. Tops at Z 3.04, 3.10, 3.12 and 3.15; the tracks carry them.

| X, Y, Z | Way | | X, Y, Z | Way |
|---|---|---|---|---|
| 1.33, 4.11, 2.82 | 0.15, -0.21, -0.97 | | 0.42, -0.52, 2.90 | 0.33, -0.04, -0.94 |
| 2.57, 4.28, 2.82 | 0.01, 0.04, -1.00 | | 3.28, -4.62, 2.82 | -0.26, 0.04, -0.97 |
| 3.15, 3.61, 2.82 | -0.27, -0.19, -0.94 | | 0.86, -1.67, 2.82 | 0.06, 0.32, -0.94 |
| 0.41, 0.39, 2.90 | 0.21, 0.15, -0.97 | | 2.26, -4.81, 2.82 | 0.02, -0.03, -1.00 |
| 3.98, 3.78, 2.88 | 0.04, 0.00, -1.00 | | 1.37, -4.74, 2.82 | 0.06, 0.32, -0.94 |
| 3.42, 3.08, 2.88 | -0.24, 0.23, -0.94 | | 0.37, -1.42, 2.90 | -0.03, -0.02, -1.00 |
| 2.97, 2.33, 2.90 | 0.04, 0.00, -1.00 | | 0.45, -4.72, 2.82 | -0.14, 0.22, -0.97 |
| 3.80, 2.96, 2.82 | -0.05, -0.26, -0.97 | | -0.10, -4.76, 2.82 | 0.02, -0.03, -1.00 |
| 2.42, 1.63, 2.90 | -0.24, 0.23, -0.94 | | -0.06, -1.65, 2.82 | -0.14, 0.22, -0.97 |
| 4.46, 2.32, 2.82 | 0.03, 0.02, -1.00 | | -0.99, -4.69, 2.82 | 0.06, 0.32, -0.94 |
| 1.89, 0.87, 2.90 | -0.26, 0.00, -0.97 | | -1.91, -4.67, 2.82 | -0.14, 0.22, -0.97 |
| 4.42, 1.43, 2.82 | -0.33, 0.04, -0.94 | | -3.34, -4.47, 2.82 | -0.00, -0.04, -1.00 |
| 1.85, 0.39, 2.90 | 0.21, 0.15, -0.97 | | -3.97, -3.84, 2.82 | 0.25, 0.21, -0.94 |
| 4.43, 0.51, 2.82 | -0.21, -0.15, -0.97 | | -4.66, -3.23, 2.82 | 0.03, 0.26, -0.97 |
| 4.50, -0.12, 2.82 | 0.03, 0.02, -1.00 | | -3.68, -1.14, 2.93 | -0.22, -0.15, -0.97 |
| 4.46, -1.02, 2.82 | -0.33, 0.04, -0.94 | | -3.68, -0.22, 2.93 | -0.32, 0.05, -0.94 |
| 1.86, -0.52, 2.90 | 0.33, -0.04, -0.94 | | -3.61, 0.67, 2.92 | 0.03, 0.02, -1.00 |
| 4.48, -1.93, 2.82 | -0.21, -0.15, -0.97 | | -2.84, 4.16, 2.82 | -0.02, 0.03, -1.00 |
| 4.58, -3.36, 2.82 | 0.04, -0.00, -1.00 | | -1.95, 4.11, 2.82 | -0.05, -0.33, -0.94 |
| 1.81, -1.42, 2.90 | -0.03, -0.02, -1.00 | | -1.03, 4.11, 2.82 | 0.15, -0.21, -0.97 |
| 1.75, -1.74, 2.82 | 0.02, -0.03, -1.00 | | -0.48, 4.16, 2.82 | -0.02, 0.03, -1.00 |
| 3.92, -3.96, 2.82 | -0.20, 0.26, -0.94 | | 0.41, 4.11, 2.82 | -0.05, -0.33, -0.94 |

**Tracks,** 0.05 m wide and 0.02 m high (D, raised by 0.09), ends as X, Y; Z of the underside:

- Z 3.04: -3.13, 4.15 to 1.58, 4.15; -2.17, -4.74 to 2.55, -4.79; -0.32, -1.72 to 2.04, -1.72; 4.47, 2.61 to 4.52, -2.19.
- Z 3.12: 0.37, 0.65 to 0.37, -1.70.
- Z 3.12, against the ceiling: -3.63, 0.95 to -3.63, -1.40, and one that DN left out, through the tops of its lamps: 1.80, -1.72 to 1.80, 0.66, then to 2.79, 2.05.
- Z 3.04, across the corners: 2.36, 4.48 to 4.02, 2.82; 3.14, -4.84 to 4.78, -3.15; -4.89, -3.10 to -3.12, -4.65. Z 3.10: 2.80, 2.09 to 4.14, 4.02.
- Hangers to the ceiling as at Oakland, two to a track.

**Light panels** (D): four, 0.77 by 1.59 m, flat in the ceiling, middles at -3.07, 1.77; 2.99, -2.47; 2.99, 0.79; 0.15, 2.05, the first and the last long in X. They are off: `#8F9498`, 2 mm under the ceiling.

## Used again

Each thing was laid over the same thing of the other cabs by 4,000 points on its surface, and the share within 2 mm counted, both ways (D).

| Thing | Same surface | So |
|---|---|---|
| **Chair** | 100 and 100 percent with Oakland's | `build_chairs`, `seat_and_back` |
| **Radar keyboard** | 96 and 95 with Monterey's | `build_radar_keyboards` with the ball on the right |
| **White keyboard** | 98 and 100 with Oakland's flight data keyboard | `build_flight_keyboard` |
| **Sink, extinguisher** | 100 and 100 each with Oakland's | Oakland's cuts, and its plates round the bowl |
| **Coffee machine** | 90 and 100: Oakland's lies in it whole, with a loose part added | Oakland's cut |
| **Clipboard** | 92 and 85 with Sacramento's | Monterey's plate and clip |
| Briefing and scales screens | 33 and 32 with Oakland's office monitor, 32,685 and 33,149 faces | `build_office_monitors` with sizes of its own |
| Toaster 68 and 74, clearance screens 42 and 45 with Sacramento's; telephone 64 and 62 with Monterey's | | Like in kind, built from this table |
| Radar monitors, voice screens, visual range, wind displays, printers | under 50 | New sizes |
| Surface keyboards; information screens | 100 and 100 with each other | Build one, place all |

The lamp was compared with a wrong cut of Oakland's, so its likeness is not measured. Oakland's `build_lamps` is taken for it (C).

## Cutting, in this order

1. Read, move into cab coordinates, swap two corners of every triangle, drop faces under 1e-9 square metres.
2. Drop what "Goes" names. Cut the room off at a 4.93, and under Z -0.14. Let down and raise what "Refitting" names.
3. Drop the letters by paint and size, group by group.
4. Drop what nobody sees, as in Oakland's brief, "Cutting", step 3, with the eye at 1.76, a grid of -3, -1.5, 0, 1.5, 3 inside r 3.4 at Z 1.16, 1.76 and 2.46, and the same 36 views from outside. Our walls in the drawing: at Z -0.60 a 4.97, at 0.55 a 4.97, at 3.10 a 5.65, at 5.40 a 6.20. Sill, lining, ceiling and stair's floor belong in it too.
5. Drop the back paint (`two_sided`).
6. Replace what is built anew. Weld, then cut, one object and one paint at a time.
7. Smooth shading with hard edges over 38 degrees, new normals. Join all copies into the meshes of their material.

**After step 4 only 504,000 faces are left. Free the rest at once:** drawn whole with its pictures, this file passed 5.8 GB.

A cut piece that shows a tear, a hole or a spike is rebuilt or gets the reserve.

## Refitting

- **San Jose's shelf is not needed.** Between the desks' back edge, a 4.76, and our glass lie 0.2 m. One closed eight-sided ring fills them. In section: 4.70, 0.53; 4.945, 0.53; 4.955, 0.57; 4.70, 0.57 (a, Z), short sides 0.79 farther. Paint `#5A5D60`, a 0.005 m bevel on the inner top edge. It stands 0.02 m over our glass foot and 0.015 m inside the glass. Our posts stand in it.
- **Lining:** upright faces looking inward at a 4.90, from Z -0.14 to 0.53, on all eight sides. It shows on bearings 285 to 325 only. Paint `#6A6C6E`.
- **Ceiling:** one level face looking down at Z 3.14, eight-sided, a 5.30. From its edge a **closing strip** falls outward to a 5.639 (short sides 6.419) at Z 3.104, 0.013 m inside our glass and a little over its head, so that no slit of sky shows from outside. Our leaning bars vanish in the ceiling, which is right.
- **Lamps, tracks, panels and discs** rise by 0.09 with the ceiling. The lamps still hang up to 3 degrees into the window's upper edge, no lower than 10 degrees over the horizon.
- **Stair:** the two top treads stay. A floor in `#17191B` closes it over our tower's roof: level at Z -0.14 out to a 4.66, on the stair's side to 4.72, then rising to the lining at a 4.90, Z -0.02. Level to 4.93, it showed as dots on our wall from outside. From the eye the counter hides the opening.
- **No part of the cab comes through our tower:** under Z 0.55 every corner stays inside a 4.96, from there to 3.10 at least 0.01 m inside a = 4.97 + 0.267 (Z - 0.55). Nothing is higher than Z 3.17, nothing lower than -0.15.

**Let down onto the desk** (D, from rays straight down; the numbers are the gaps). The tables of places have it already.

| Thing, by bearing | Down by |
|---|---|
| Radar monitors 135, 158, 30, 110, 340, 63, 223, 189, 13 | 0.085, 0.090, 0.044, 0.090, 0.068, 0.074, 0.103, 0.095, 0.028 |
| Surface screens 183, 69, 152, 347, 20, 213 | 0.103, 0.104, 0.103, 0.096, 0.096, 0.077 |
| Voice screens 142, 177, 353, 8, 106 | 0.142, 0.069, 0.099, 0.044, 0.044 |
| Information screens 196, 332, 359; taxi screens 203, 127; briefing screen: their posts made shorter (C). Information screen 170 | 0.10 each. 0.07 |
| Wind displays 33, 131: their posts made shorter (C) | 0.20 each |
| Wall clock, into the dark screen's place (C) | 0.39 |
| Keyboards, pads, machines and small things: each stands on the desk under it (C) | |

**What still hangs** gets a foot or a block, as at San Jose:

| Thing | Gap down |
|---|---|
| Stacked screens on 85 and 94, scales screen on 78 | On posts from the desk, 0.03 m square |
| Strip screen on 85 | 0.118: a foot |
| Strip screens on 143, 166, 183 | They overhang the desk's front edge: a wedge under the rear half |
| Strip screens on 22 and 343 | 0.027 and 0.047: a wedge |
| Voice screens on 43, 44, 122, 123 | On the middle desks' stands, 0.044 to the desk: let down, each on a stand of its own; the one on 44 upright (C) |
| Visual range on 120 | 0.087: a block |
| Strip printers; desk lamp | On the desk; the one on 90 with a block under the part over the desk's step, its chute cut short before the blue keyboard; the one on 266 0.016 m farther from the clearance screen (C) |
| Extinguisher | 0.19 to the floor: a bracket on the lining |

**Holes:** with sill, lining and floor in place no ray from the eye or from 1.5 m beside it on X and Y, 14 and 24 degrees down or more, finds the sky (W).

# Monitors

**Forty-four monitors, each a mesh and a material of its own, both with the name below.** Each is one flat rectangle of two triangles, 1 mm before its housing, texture corners at 0 and 1, upright as the person before it sees it. "Faces" is the bearing it looks to, "up" how far it leans back. ↓ marks those let down.

| Name | Middle X, Y, Z (D) | Wide by high | Faces, up | Picture |
|---|---|---|---|---|
| `monitor_013_radar` | 1.901, 4.454, 1.166 (C: over the keyboard under it, and 0.27 to the right of DN's place, clear of the threshold of 24L; its post behind that keyboard, on an arm of 0.33) | 0.432 by 0.324 | 123.4, 2.7 | radar ↓ |
| `monitor_020_surface` | 2.162, 4.328, 1.044 | 0.414 by 0.336 | 165.3, 15.0 | surface ↓ |
| `monitor_022_strips` | 2.153, 3.906, 1.098 | 0.577 by 0.378 | 180.2, 70.6 | strips |
| `monitor_030_radar` | 2.926, 3.921, 1.218 (C: over the ball pad under it) | 0.432 by 0.324 | 209.8, 6.9 | radar ↓ |
| `monitor_041_taxi` | 3.744, 3.449, 1.218 | 0.509 by 0.266 | 222.0, 10.0 | taxi |
| `monitor_047_info` | 4.118, 3.049, 1.218 | 0.545 by 0.316 | 233.3, 0.0 | info |
| `monitor_063_radar` | 4.240, 1.556, 1.174 | 0.432 by 0.324 | 281.4, 8.4 | radar ↓ |
| `monitor_069_surface` | 4.090, 1.074, 1.158 (C: over the clipboard) | 0.414 by 0.336 | 263.7, 4.9 | surface ↓ |
| `monitor_078_scales` | 4.442, 0.442, 1.547 | 0.331 by 0.277 | 263.3, 4.2 | scales |
| `monitor_085_flow` | 4.435, -0.119, 1.551 | 0.660 by 0.278 | 263.3, 0.0 | flow |
| `monitor_085_strips` | 4.340, -0.103, 1.190 | 0.577 by 0.378 | 263.3, 30.0 | strips |
| `monitor_094_info` | 4.276, -0.819, 1.529 | 0.545 by 0.316 | 264.5, 0.0 | info |
| `monitor_096_flow` | 3.978, -0.880, 1.165 | 0.588 by 0.247 | 253.1, 0.0 | flow |
| `monitor_104_weather` | 4.004, -1.475, 1.159 | 0.605 by 0.265 | 275.4, 0.0 | weather |
| `monitor_110_radar` | 4.347, -2.195, 1.082 | 0.432 by 0.324 | 254.9, 6.6 | radar ↓ |
| `monitor_118_cameras` | 4.038, -2.742, 1.219 | 0.414 by 0.335 | 255.4, -10.5 | cameras |
| `monitor_127_taxi` | 3.618, -3.403, 1.046 | 0.509 by 0.266 | 293.3, -5.0 | taxi ↓ |
| `monitor_135_radar` | 3.134, -4.017, 1.083 | 0.432 by 0.324 | 305.4, 6.6 | radar ↓ |
| `monitor_143_strips` | 2.296, -3.923, 1.148 | 0.577 by 0.378 | 353.3, 60.0 | strips |
| `monitor_152_surface` | 1.677, -4.358, 1.045 | 0.414 by 0.336 | 7.8, 15.0 | surface ↓ |
| `monitor_158_radar` | 1.189, -4.309, 1.076 | 0.432 by 0.324 | 15.1, 7.2 | radar ↓ |
| `monitor_164_surface` | 0.250, -1.507, 1.387 | 0.414 by 0.336 | 355.7, 15.0 | surface |
| `monitor_166_strips` | 0.520, -3.923, 1.148 | 0.577 by 0.378 | 353.3, 60.0 | strips |
| `monitor_170_info` | 0.222, -4.415, 1.057 (C: over the keyboard before it) | 0.545 by 0.316 | 17.0, 0.0 | info ↓ |
| `monitor_183_radar` | -0.245, -1.502, 1.405 | 0.432 by 0.324 | 353.3, 7.8 | radar |
| `monitor_183_strips` | -0.664, -3.923, 1.148 | 0.577 by 0.378 | 353.3, 60.0 | strips |
| `monitor_183_surface` | -0.727, -4.444, 1.045 | 0.414 by 0.336 | 355.7, 15.0 | surface ↓ |
| `monitor_189_radar` | -1.222, -4.439, 1.071 | 0.432 by 0.324 | 353.3, 7.8 | radar ↓ |
| `monitor_196_info` | -1.825, -4.411, 1.027 | 0.545 by 0.316 | 8.3, 0.0 | info ↓ |
| `monitor_203_taxi` | -2.406, -4.306, 1.074 | 0.509 by 0.266 | 8.3, 10.0 | taxi ↓ |
| `monitor_208_cameras` | -1.185, -1.701, 1.314 | 0.414 by 0.335 | 21.0, -0.0 | cameras |
| `monitor_213_surface` | -3.284, -4.015, 1.078 (C: over the keyboard before it) | 0.414 by 0.336 | 40.9, 12.7 | surface ↓ |
| `monitor_223_radar` | -3.949, -3.335, 1.070 | 0.432 by 0.324 | 38.6, 5.5 | radar ↓ |
| `monitor_235_info` | -3.334, -1.825, 1.214 | 0.545 by 0.316 | 89.5, 0.0 | info |
| `monitor_245_clearance` | -3.183, -1.045, 1.202 | 0.388 by 0.249 | 84.1, 0.0 | clearance |
| `monitor_261_clearance` | -3.116, -0.111, 1.276 | 0.388 by 0.249 | 83.3, 0.0 | clearance |
| `monitor_326_desk` | -2.296, 4.489, 1.059 | 0.430 by 0.360 | 158.3, 0.0 | desk ↓ |
| `monitor_332_info` | -1.691, 4.294, 1.114 | 0.545 by 0.316 | 179.2, 0.0 | info ↓ |
| `monitor_333_surface` | -0.574, 1.532, 1.315 | 0.414 by 0.336 | 179.9, -0.6 | surface |
| `monitor_340_radar` | -1.043, 4.455, 1.084 | 0.432 by 0.324 | 123.4, 2.7 | radar ↓ |
| `monitor_343_strips` | -0.721, 3.918, 1.118 | 0.577 by 0.378 | 174.1, 70.7 | strips |
| `monitor_347_surface` | -0.521, 4.506, 1.044 | 0.414 by 0.336 | 171.6, 15.0 | surface ↓ |
| `monitor_350_radar` | -0.081, 1.485, 1.326 | 0.432 by 0.324 | 177.6, -7.8 | radar |
| `monitor_359_info` | 0.430, 4.294, 1.114 | 0.545 by 0.316 | 179.2, 0.0 | info ↓ |

- Eleven radars share one image, as do eight surface, seven information, six strip, three taxi and two each of flow, cameras and clearance. Forty-four materials, eleven images.
- **DN's radars and surface screens lean sideways by up to 4.5 degrees.** Build them level, housing and picture.
- **Toward a runway no screen rises higher than 4.0 degrees under the horizon** (W). The upper row on bearings 78 to 94 reaches the horizon, where no runway lies.

**Small screens** in the material `screens` (D). Voice panels are 0.189 by 0.145 m, laid level.

| Kind | Middle X, Y, Z; faces, up |
|---|---|
| Voice, at the windows, 11 | -3.529, -3.511, 1.100; 34.6, -2.8. 3.298, 3.662, 1.105; 214.5, -2.8. 2.510, -4.205, 1.094; 312.3, -2.8. -0.293, -4.275, 1.031 (C: over a keyboard); 347.6, -2.8. -0.051, 4.312, 0.999; 167.9, 1.4. 4.196, 2.014, 1.105; 274.1, -13.9 |
| Voice, the rest of them | 4.186, -1.759, 1.098; 274.1, -13.9. 4.196, 2.403, 1.105; 274.1, -13.9. 1.118, 4.225, 1.100; 167.9, 1.4. 0.712, -4.275, 1.100; 347.6, -2.8. -3.192, -2.273, 1.202; 57.3, -2.8 |
| Voice, counter and middle desks, 5 | -3.228, -0.591, 1.267; 82.7, -2.8. 2.121, 1.735, 1.290; 69.3, 26.3. 1.803, 1.489, 1.275; 171.7, -2.8 (C: his leaned forward by 18.4). 1.690, -1.338, 1.295; 347.6, -2.8. 2.014, -1.643, 1.281; 83.7, 21.1 |
| Wind, 2, 0.156 by 0.113 | 3.270, 3.905, 1.113; 218.3, 0. 3.425, -3.720, 1.078; 300.8, 0 |
| Wall clock, digits 0.36 by 0.09 (C) | 4.366, -1.494, 1.414; 265.0, 8.0: the middle of the housing's dark face after the move |
| Visual range, 2, 0.196 by 0.050 | In the upper third of the two panels, whose middles are 4.084, -3.029, 1.023; 308.4, 32.7, on its block, and 3.883, 3.209, 0.965; 226.3, -1.2 |
| Wind shear, 2, 0.115 by 0.138 and beside it 0.047 by 0.138 | 2.598, 4.185, 1.171; 198.8, 14.1. 2.192, -4.327, 1.178; 346.7, -0.9 |
| Printers, 2, 0.060 by 0.024 | As Oakland's |

**Keyboards** (D):

| Keyboard | Middle X, Y, Z; looks to |
|---|---|
| Radar, 7: middle of the key plate; on the desk | 1.628, 4.474; 171.2. 3.164, 3.502; 212.0. 3.985, 1.829; 256.1. 4.038, -2.254; 260.7. 2.892, -3.816; 311.2. 1.151, -3.990; 352.7. -0.069, -1.357; 352.7 |
| Surface, 6, 0.292 by 0.169; on the desk | -0.597, 4.348; 173.3. 2.801, 3.699; 215.7. 0.443, -1.443; 354.0. 1.535, -3.932; 354.0. -0.682, -4.294; 354.0 (C: clear of the monitor behind it, on a block). -3.187, -3.983; 39.3 |
| Ball pads, 6, 0.185 by 0.122, right of each; on the desk | -0.357, 4.319; 2.901, 3.906; 0.191, -1.431; 1.598, -4.153; -0.940, -4.319; -3.349, -3.781 |
| Computer, 0.395 by 0.120 | 3.929, 0.472, 0.979; 263.3. 3.985, -0.112, 0.979; 251.8. 3.904, -1.054, 0.978; 263.3. -2.513, 4.216, 0.974; 169.3. -0.120, -4.339, 0.881; 353.3 |
| The blue one, on a white case 0.42 by 0.16 | 3.871, -0.591, 0.990; 260.5 |

**Jack plates,** 0.32 by 0.05 m, upright on the desk's front edge, a small plate 0.33 m to each side of the bay's middle (D), X and Y: -2.75, -0.48; -1.42, 3.78; -1.29, -3.78; 0.13, 3.78; 1.54, 3.78; 1.56, -3.78; 3.32, -3.04; 3.32, 3.04; 3.78, -1.53; 3.78, 1.50; Z 0.89.

# Pictures

The file holds 770, all used. **Out in any case:** faces, marks and names of picture agencies and makers, internal papers, airline flights and aircraft numbers, frequencies, real weather and notices, stock and part numbers.

"Turned" means mirrored in the file. Boxes are in the file's own picture, before it is turned, left, top, right, bottom, from 0 to 1, as `PHOTOS` takes them.

| Number | What it is | Do |
|---|---|---|
| 0 to 4 | Outer walls, roof, balcony | Go |
| 5 to 9, 11, 12, 276 to 278, 351 | Brushed metal | `cab_metal` |
| 13, 274, 282, 766 | Light panel's mesh, metal board, ceiling, stair covering | Plain; `ceiling` drawn; `#17191B` |
| 14 to 96, 371 to 688 | Single keycaps and crops of the radar keyboard | Out; `radar keys` drawn |
| **97** | Voice panel with frequencies and lines | Replace: in `screens` |
| **98** | Los Angeles' surface radar with flights | Replace: `surface` |
| 99, 101 | Dark granite; carpet | `granite`, `carpet` drawn |
| 100, 193 to 211, 280, 285 to 316 | Product photos of monitors with makers' names, two with a measure drawn in red | Out; `#2A2C2E` |
| **102** | **Screw head with an agency's mark** | **Out;** `#9EA3A6` |
| 103, 189, 696 | Jack plates, one with a drawing | Out; plate `#AAA18F`, four dark discs, one ring |
| 104 to 107 | Joke sign | Goes |
| 108, 214, 268, 275 | Arrow sign; extinguisher's label; mesh; switches | Goes; plain |
| 109 | Taxi map with a maker's name | Replace: `taxi` |
| **110** | Surface keyboard | **Keep,** 448 by 258 px. Paint over the property plate at 0, 0, 0.215, 0.135 and the ringed key at 0, 0.135, 0.125, 0.345 in `#1A1B1D`, and lay two plain keys there, `#D9DAD8` and `#3C9A44` |
| 111 to 154 | Its sides; the ball pads | Out; pad `#232426` with a block of twelve plain keys, green and black, ball `#AAA18F` |
| 155 to 159 | The small figure | Goes |
| 160 to 163 | Strip printer | Out; drawn front |
| 164, 262, 281, 350, 767 | **Papers:** checklist, departure distances, a note, a neighbour tower's rules, a separation table | **Out;** `paper plan` and `paper table` drawn; the note and the checklist go |
| 165 | Computer case | Out; as San Jose's |
| **170** | Recorder panel, turned | **Keep,** 176 by 200 px. No name on it |
| **175** | Broadcast unit, turned | **Keep,** 136 by 200 px. No name on it |
| **182** | Message unit, turned | **Keep,** 312 by 160 px. Paint over the tag with a stock number at 0.40, 0, 0.64, 0.165 in `#1B1C1E` |
| 166 to 169, 171 to 174, 176 to 181, 183 to 188 | Scraps of the three | Out |
| 190 | San Jose's broadcast | Replace: `clearance` |
| 212, 213, 279 | Clock's digits, dark screen | Digits from `screens` |
| **207, 208** | Strip screens with flights | Replace: `strips` |
| **215 to 217, 218, 219** | **An agency's pictures,** one with its mark and a photographer's name: the backs of the voice and information screens | **Out;** `#2A2C2E`, dark slots as parts |
| 220 | Scales screen with flights | Replace: `scales` |
| **221** | Wind display | **Keep** the screen alone, 0.11, 0.11, 0.89, 0.84, at 220 by 160 px. The maker's name lies outside that crop |
| 222 to 258 | Scraps of its frame | Out |
| 259 | Clearance list with flights | Replace: `clearance` |
| 260, 261, 697 | Keyboards, blue and brown | Out; 263 serves for both |
| **263** | Computer keyboard | **Keep,** 488 by 148 px, with San Jose's three boxes for its picture 454 |
| 264 | Los Angeles' information screen with weather | Replace: `info` |
| 265 to 267 | Wind shear digits | In `screens` |
| 269 to 273, 283, 352 to 370, 768 | White keyboard, telephone, pens, clipboard, wood | Plain |
| 284 | Another airport's radar as back paint | Out |
| **318** | Visual range panel, stored upside down, set to runways of another airport | **Keep,** 300 by 205 px. Paint the display over at 0.09, 0.505, 0.915, 0.815 in `#0A0C14`; its digits come from `screens` |
| 317, 319 to 348 | Scraps of it | Out |
| 349 | Fire panel with its maker's name | Out; `#AAA18F`, window `#A9AAA8` |
| **689** | **The person's face** | **Out.** `cab_cut.py` never opens it |
| 690 to 692 | A room's photo as back paint | Out |
| **693, 694** | Photos of the ramp with aircraft and gate numbers | Replace: `cameras` |
| 695 | Los Angeles' radar with flights | Replace: `radar` drawn |
| 698, 699 | Traffic map | Replace: `flow` |
| 700 to 764 | Toaster oven with maker's name and food | Out; plain |
| 765 | Weather map of the country, with flights and a telephone number | Replace: `weather` |
| 769 | Weather service's page | Replace: `desk` |

The kept list is **110, 170, 175, 182, 221, 263, 318** and no other. The boxes were tried on the pictures and read.

- **No picture with a password or a log was found.** The large ones were looked at in full, the scraps under 0.01 m² as thumbnails.
- `cab-names.txt` gets the hashes of the photographer's name on picture 219 and of the first name in the person's paints.

## What the script draws

The rules of Oakland's brief hold: brightness lies in the picture, **no channel passes `#A8A8A4`,** capitals from strokes, a bar where a letter would be under 6 px high. **Runways everywhere are the four of the table above, by bearing and metres from the tower, north up.**

| Image, px | Content |
|---|---|
| `radar` 1024 by 1024 | Lines `#7E8A80`, 3 px, on `#050606`, from "Radar map" below. Six targets as Oakland's, without callsigns, at 510, 350; 660, 410; 720, 380; 560, 520; 300, 660; 860, 590 |
| `surface` 1024 by 1024 | Ground `#4F576D`. Everything in it as from the tower, 3,900 m across, the tower at 0.55, 0.45: four runways as black bars 14 px wide, taxiways `#2F6FA4` 8 px wide on both sides of each pair and six across, terminals as blocks of the same blue between the pairs. Two empty white-rimmed fields at the foot. Eight targets of 8 px, `#A8A8A4` |
| `taxi` 512 by 512 | The same map in `#3A3E42` on `#0C0D0E`, runways `#6A6E70`, ten dots of 4 px, `#5C8CA0` and `#A89A30` |
| `info` 1024 by 1024 | `draw_info` with "LOS ANGELES ATCT", 16 letters, narrowed to fit |
| `strips` 1024 by 1024 | A black border of 0.010 m, since the screen has no frame. Ground `#5C5E60`. A dark blue head band 0.05 high, under it three columns with pale heads "PENDING", "PROPOSED", "TAXI". In the middle one 18 pale rows, each a grey bar and a small field, `#A86624` or `#3C64A0`. A row of 24 pale keys at the foot. No flight |
| `flow` 512 by 512 | Ground `#1C2A36`. A pale coast line from 0.05, 0.52 by 0.22, 0.58 and 0.40, 0.75 to 0.52, 1.0; four thin courses meeting at 0.30, 0.50; twelve green dots of 4 px. Right third: an empty field and two upright scales with coloured ticks |
| `weather` 512 by 512 | Ground `#0A0C10`. A net of thin lines `#4A5256` like a map's squares, no country's outline; patches of `#2C7A34` with cores of `#A89A30` along the top and at the lower right |
| `scales` 512 by 512 | `draw_flow`: Oakland's image is this device |
| `cameras` 512 by 512 | One view in greys from `#2E3234` to `#7A7F80`: an empty apron with a long low terminal and five blank stands. No aircraft, no number, no writing |
| `clearance`, `desk`, 512 by 512 each | `draw_clearance`, `draw_desk` |
| `screens` 512 by 512 | Voice panel, wind display from 221, clock "12:00:00", visual range "24R 6500" over "25L 6500" in `#8FA0A4` on `#0A0C14`, wind shear in `#A82A22` on `#120606`: "24R", "24L", "25R", "25L" under each other, each with "250 08"; printer's window |
| `pictures` 1024 by 1024 | The kept photos but 221, `radar keys`, `paper plan`, `paper table`; 6 px of its own edge round each |
| `carpet` 512, 1.0 m | As Oakland's, in `#1E252B`, `#2D363E`, `#414B54` |
| `granite` 256, 0.5 m | `#5A5D60` with flecks of 1 to 3 mm, 5 L\* up and down. In the material `laminate` |
| `ceiling` 256, 0.61 m | As Oakland's |

Sixteen images. No `wood`: this room has none.

**Radar map,** in parts of the picture from the left and the top, read off picture 695 with a ruler, good to about 0.03:

- Two parallel approach courses, dashed, with a cross stroke 0.02 long every 0.05: from 0.27, 0.62 to 0.97, 0.27 and from 0.27, 0.67 to 0.97, 0.33. Between them two dotted lines.
- Runways as two pairs of short strokes, 0.03 long, at 0.26, 0.64.
- Lines: 0.24, 0.24 to 0.20, 0.50; 0.05, 0.30 to 0.20, 0.50; 0.20, 0.50 to 0.27, 0.64; 0.27, 0.64 to 0.35, 0.85; 0.35, 0.85 to 0.44, 0.92; 0.05, 0.67 to 0.27, 0.62.
- Small rings: 0.20, 0.51; 0.36, 0.89; 0.56, 0.44; 0.78, 0.92.
- Short strokes 0.04 long, half as bright, scattered: 0.30, 0.40; 0.45, 0.30; 0.55, 0.66; 0.62, 0.80; 0.75, 0.68; 0.88, 0.50; 0.70, 0.20; 0.12, 0.80.

**`paper plan`, `paper table`:** Monterey's, with these four runways. **Keys of the radar keyboard:** San Jose's table of colours holds (D: the same rows here).

**Places in `pictures`,** left, top, wide, high (C): computer keys 6, 6, 488, 148; surface keys 506, 6, 448, 258; visual range 6, 166, 300, 205; recorder 318, 166, 176, 200; message unit 506, 276, 312, 160; broadcast unit 830, 276, 136, 200; radar keys 6, 488, 512, 480; paper plan 530, 488, 222, 148; paper table 764, 488, 96, 68.

**Places in `screens`:** voice 6, 6, 330, 253; wind 6, 271, 220, 160; clock 348, 6, 158, 37; visual range 348, 55, 158, 40; wind shear 348, 107, 158, 96; printer 348, 215, 158, 63.

# Materials and light

Fifty-one materials, all opaque, single-sided, metallic 0, reflection 1: `cab_plain`, `cab_metal`, `pictures`, `carpet`, `laminate`, `ceiling`, `screens`, with the roughness of Oakland's table, and the forty-four monitors.

| His paint | Seen area (D) | Ours (C) |
|---|---|---|
| `#E4E4E4` cupboard doors, fronts, counter | 69 m² | `#8A8D8F`, as San Jose's cupboards |
| `#606060` rear desks, insides, middle desks' ends | 59 m² | `#6A6C6E` |
| Granite, picture 99: desk tops and edges | 36 m² | `granite` |
| `#FFFFFF` voice screens' boxes, ledges, paper, foot rings | 26 m² | `#A9AAA8`: at `#D9DAD8` they outshone every screen; foot rings `cab_metal`; the stair's walls and parapet `#BBBCBA`, the panel before it, `#B2B2B2` in his file, `#B4B9BC` |
| `#000000` arms, frames, desk edges | 23 m² | `#232426` |
| `#686868`, `#838383` housings, stands | 25 m² | `#6A6C6E`, `#838486` |
| `#383838` lamps, screens | 8 m² | `#3A3C3E` |
| `#ACC4DD` seats and backs | 4.5 m² | `#8DA3B5` |
| `#0000FF` bin | 3.2 m² | `#2F4F86` |
| `#FFFFF8`, `#F5ECCB` keyboards, jack plates | 1.2 m² | `#AAA18F` |
| Any other colour | under 1 m² each | Same hue; C\* at most 40, L\* from 25 to 85 |

- Corner shading as Oakland's: reaching 0.6 m, spread from 0.60 to 1.0, in the vertex colour.
- **What glows:** the monitors and `screens`, by day and by night. Lamps, light panels and the lit keys of the photos are off.
- **Forty-four screens light this cab more than fourteen lit Oakland's.** They glow in their picture alone and throw no light, so nothing else grows brighter. The ground of `strips` is dark, `#5C5E60`: at `#8A8C8E` one saw them first at night, with the information screens (C).

**In the app,** medians over a patch, at noon and at night with darkening on. Oakland's ranges but for the rows marked:

| Surface | Noon, L\* | Night, L\* |
|---|---|---|
| Desk tops (C: Oakland's have 34 to 50. His are nearly black, and light where they mirror the sky) | 23 to 53 | 3 to 12 |
| Desk edges, rear desks, sill, lining (C) | 23 to 42 | 3 to 12 |
| Cupboards and fronts, San Jose's row | 32 to 58 | 5 to 14 |
| Carpet | 12 to 26 | 2 to 8 |
| Stair walls (C) | 46 to 75 | 8 to 20 |
| Ceiling | 8 to 22 | 2 to 8 |
| Lightest part of any screen | 60 to 70 | 60 to 70 |

By day the sunlit ground outside is at least 15 L\* lighter than the fronts, where the ground allows it. At night no neutral surface passes C\* 8.

# Seen from outside

Oakland's section holds. Here in particular: nearly every screen turns its back to the glass, on all sides but the west. All housings are closed behind and carry no maker's plate. Sill and closing strip meet our glass within 0.03 m.

# Building and judging

San Jose's section holds, with `.tmp/routed/klax-cab` as the folder. The memory limit of 6 GB holds too: no table of all distances, no ray from every corner to every face; work by drawing or in blocks.

The stills draw `tower.glb` with the cab at height 77.10, both in the same axes.

## Stills

Day is noon, sun on bearing 180 at 50 degrees; "low" is bearing 255 at 6 degrees; night has only the screens.

| Still | Camera, in cab coordinates | Judged on |
|---|---|---|
| **1. As the app opens,** day, low, night | Eye 0, 0, 1.76; bearing 102, 4 down; 60 wide, 16 by 9 | Stacked screens under the horizon, threshold of 25R free, posts |
| **1b. North runways,** day, night | The same eye, bearing 353, 4 down | 06L/24R free along its length |
| **1c. South runways,** day | The same eye, bearing 173, 4 down | Both free over the devices |
| **2. At the desk,** day, night | The same eye, bearing 173, 27 down | Middle desk, keys, telephone |
| 3. Full turn | The same eye, 12 stills every 30 degrees from 83, 12 down, 62 wide | No hole, torn piece, back paint or name |
| 4. Straight down and around | Bearings 0, 90, 180, 270, 50 down, 80 wide | Raised carpet, chair, doors of the middle desks |
| 5. Up | Bearings 60 and 240, 28 up, 80 wide | Ceiling, strip, lamps on their tracks; no sky over the glass |
| 6. Chair, close | Eye 1.05, -3.30, 1.26; aimed at 0.10, -2.43, 0.5; 55 wide | Foot ring round, post whole |
| 7. East desk | Eye 2.60, -0.30, 1.62; aimed at 4.00, -0.45, 1.12; 75 wide | Stacked screens, posts, keyboards, clock |
| 8. North-east corner | Eye 2.05, 2.05, 1.62; aimed at 3.05, 3.00, 1.12; 75 wide | Ball on the right, visual range, wind |
| 9. Kitchen | Eye -1.45, 0.75, 1.62; aimed at -2.70, 1.35, 1.10; 75 wide | Sink, toaster, coffee machine, no loose part |
| 9b. Stair | Eye -2.60, 2.90, 1.76; aimed at -4.25, 1.40, 0; 80 wide | End of the counter, gate before the stair, lining, extinguisher |
| 9c. Stair from above | Eye -4.30, -0.20, 2.30; aimed at -4.30, 1.70, -0.05; 80 wide | Two treads, floor, no roof of our tower |
| 10. South desk | Eye 0.40, -2.60, 1.62; aimed at 0.60, -3.95, 1.12; 75 wide | Strip screens on wedges, voice screens |
| 10b. Counter | Eye -1.65, -0.40, 1.62; aimed at -3.00, -0.55, 1.12; 75 wide | Rack, white keyboard, clearance screens |
| 11. From outside, day and night | From 40 m on bearings 20, 110, 200, 290 at the eye's height, and on 173 from 300 m, 50 m over ground | Backs closed, sill and head tight |
| 12. Plan | Straight down from Z 2.7, 11 m wide, ceiling hidden | Every group in its place |
| 13. The sheets | `pictures`, `screens` and the eleven monitor images, full size | No name, real paper, callsign or mark |

**For the owner, from the app:** 1 by day and night, 1b, 1c, 2 by day, and 11 from 40 m.

## Gates: the build fails without them

On the GLB read back from disk. The numbers are Oakland's.

1. At most 145,000 triangles and 8.5 MB; at most 51 materials and 16 images; no side over 1024 px.
2. Every material single-sided, opaque, metallic 0; no required extension; no normal map.
3. Each group at or under its budget, reserve named where it was spent.
4. No face under 1e-9 square metres, no corner normal turned against its face, no equal face stored twice.
5. **Winding:** a ray straight down at 0, 0 meets `carpet` at Z 0.24 within 0.01; one straight down at 2.5, 1.0 meets `carpet` at Z 0; one straight up at 0, 0 meets `ceiling` at Z 3.14; one level outward from the axis on bearing 83.3 at Z 0.6 meets `cab_plain` at r 4.15 within 0.02.
6. **Closed downward:** from the eye, rays every degree round and every degree from 14 to 89 down all hit the cab; from 1.5 m beside it on X and Y, from 24 to 89 down.
7. **Free outward:** from the eye, rays every degree round from 2.0 down to 9.5 up hit nothing of the cab, but for the stacked screens on bearings 74 to 101, which stay under the horizon, and the coffee machine on 280 to 290.
8. **Closed upward:** from the eye, rays from 14.8 to 89 up all hit ceiling, strip, tracks, lamps, light panels or discs, none of them under Z 2.75.
9. Inside our tower: the limits under "Refitting"; the sill's outer edge a 4.955 at Z 0.57 within 0.005; ceiling 3.14 within 0.005; nothing over 3.17.
10. Sight: with every device taken out, the lowest free ray lies 10.6 degrees down on bearings 83, 173 and 353 and 9.1 on 38 and 128, each within 0.2.
11. **Monitors:** exactly the forty-four names, each one mesh with one material of its name used nowhere else; place, size, texture and rays as at Oakland, but from 0.2 m before the four with a strip screen or the telephone before them, on 20, 183, 208 and 347, and from 0.06 m before the radar on 13, which has the surface screen on 20 0.083 m before its right part; no ray from the eye to `monitor_183_radar` and `monitor_164_surface` on the middle desk meets anything else.
12. Light only in `monitor_*` and `screens`, factor 1; no pixel over `#A8A8A4` in any channel.
13. Six chairs, 44 lamps, seven radar keyboards, six surface keyboards, 16 voice screens, 39 door leaves, two printers, each within 0.02 m of its place.
14. Vertex shading between 0.60 and 1.0.
15. **Pictures:** the list opened and kept is 110, 170, 175, 182, 221, 263, 318 and no other.
16. No person's or maker's name in the text of the GLB, both scripts, the shared `cab_*.py` and `manifest.json`.
17. `manifest.json` after both other KLAX scripts install, in any order: `cab` right after `tower`; the entry above; the author; version 1.1.0; `heightAboveGround` 78.86, `height` 74.9 and heading 102; `theme-building.glb` byte for byte the same. `check_scenery.py --strict scenery/KLAX` passes.
18. **Five gates are proved by breaking them:** leave out the swap of the winding (5 must fail); leave out one side of the sill (6); give one monitor its neighbour's material (11); leave out a lamp (13); open one more plain picture, such as 99, never 689 (15).
23. **Runways free:** rays from the eye to points every 20 m on each middle line, at ground level. Hidden at most: 06L/24R 0, 07R/25L 0, 07L/25R 10 and none within 300 m of its east end, 06R/24L 32. **The threshold of 24L:** rays to both edges and the middle of the runway, every 10 m from the threshold to 60 m along it. Of these 21 points at most 3 are hidden, and none within 40 m.
24. **Our roof stays under the floor:** no face of `tower.glb` within a 4.9 lies between Z -0.14 and 0.55.

Gates 19 to 22 belong to the other cabs.

**No gate reads letters made of triangles.** Look at every device from half a metre: keyboards, jack plates, voice screens, both coffee machines, telephone and backs of the screens first.

## Stages

Each run ends with a build that passes its gates and a note of what is open. About 100 calls each at most.

| Run | Build | Judged on |
|---|---|---|
| **1. Tower, cut and place** | `tower.py` with its eye and second glass; "Still missing in common"; `cab_cut.py`; `cab.py` with room, sill, ceiling, plain paints, chairs, kitchen, all that is kept | The landed cabs' GLBs byte for byte the same; the tower's own measures; stills 1 to 6, 9, 9b, 12; gates 2, 4 to 10, 24 |
| **2. Rebuild the screens** | All housings, stands and posts, the 44 monitors, voice screens, what is let down | Stills 1, 1b, 1c, 3, 7, 8, 10, 11; gates 11, 23 |
| **3. Rebuild the rest** | Doors, lamps and tracks, keyboards, jack plates, machines, small things, letters out, budgets | Stills 3, 5, 7 to 10b; gates 1, 3, 13 |
| **4. Pictures and paint** | The kept photos, all drawn images, materials, shading, light | Stills 1 to 2, 7 to 10b, 13; gates 12, 14 to 16 |
| **5. Install and look** | Manifest, `CREDITS.md`, proofs by breaking, stills in the app, lessons in `docs/modelling/klax.md` | Stills in the app; gates 17, 18; the table of L\* |

### Shared functions this cab uses

- **`cab_source.py`:** `Source`, `Lookout`, `place`, `pieces`, `cut_plane`, `our_tower`, `seen_from_anywhere`, `seen_alone`, `two_sided`, `seat_and_back`, `write_photos`. `our_tower` was run with these eight sides for this brief.
- **`cab_devices.py`:** `build_chairs`, `build_office_monitors`, `framed`, `small_screen`, `build_radar_keyboards`, `build_flight_keyboard`, `build_keyboards_and_mice`, `panel`, `build_printer`, `build_lamps`, `foot_of`, `block_under`, `lowered`, `key`. Not `radar_monitor`, `voice_core`, `build_radar_panel`, `build_radio` and `build_microwave`.
- **`cab_parts.py`:** `Frame` with sides at two distances, `on_ring`, `halved`, `build_carpet`, `shared_parts`, `pegs`, and the rest of the building kit.
- **`cab_screens.py`:** `draw_info`, `draw_flow`, `draw_clearance`, `draw_desk`, `draw_screens`, `draw_tiles`, `draw_pictures`, `build_monitor`, and `Sheet` for the rest.
- **`cab_gates.py` and `cab_glass.py`** whole.

### Still missing in common

- **`kept_photo`: a picture stored upside down,** beside the turned one.
- **Gate 23,** the runways' lines against the cab. `gate_runways` in `cab.py` takes the ends as an argument, so that it can move there; every cab can use it.

There by now, to be called: the side of the ball (`RadarKeyboards`), the floor under each chair (`build_chairs`), the frame of an office monitor (`OfficeShape`), `outer_bowl` and `plates_round`, `sill_ring` and `ceiling_and_strip`, `write_photos` without a radar map, and `draw_visual_range`.

**`CREDITS.md`,** beside Oakland's section: `scenery/KLAX/cab.glb`; "Tower cab by DN, used and changed with the author's permission"; changed by TowerCab 3D: cut from 2,267,757 triangles, fitted into the measured tower, screens and signs redrawn; recreated by `scripts/scenery/klax/cab.py` from the author's file, which is not published.

# In the app

- The app needs no change. The six points in Oakland's brief, "What the app is taken to do", hold.
- **Check with terrain flattening on and off** that the eye stands 78.86 m over the model's origin in both, and the cab with it.
- Look along all four runways, and at the threshold of 25R beside the stacked screens.
- **Measure the frame time in the cab** against Oakland's: this one has 51 materials where Oakland's has 22, so more than twice the draws.
- Look at the middle desks, 1.5 m from the eye: nothing of them may be cut off by the camera.
- Take the L\* of "Materials and light" from the app, never from Blender.

# Chosen here

No source settles these. Each can be changed without touching the rest.

1. `height` 74.9. Eye and carpet are the owner's ruling.
2. **San Jose's shelf is not taken:** the gap is 0.2 m, so a narrow sill closes it. San Jose's ceiling is: ours, with a closing strip; here it lies 0.09 m higher than DN's, not lower, and lamps and tracks rise with it.
3. Turn 83.3: from the runways, the stair and the package's heading, not confirmed by DN.
4. **The dark screen on bearing 102 goes and the wall clock takes its place,** since the pair hid the threshold of 25R.
5. **Devices that hung are let down, and seven screens and two wind displays get shorter posts.** Runway 06R/24L stays hidden in places.
6. The stair closed at Z -0.14, over our tower's roofs. The other way, a hole in the roofs, would change the tower for something the eye does not see.
7. The small figure, the joke sign, the arrow sign, the note, the food and the coffee machine's loose part go. Binoculars, light gun and pens stay.
8. Version 1.1.0, though 1.0.1 is not published.
9. **Forty-four screens count as monitors,** each with a material of its own; "strips", "taxi" and "scales" are new kinds.
10. All budgets by group and the reserve; chairs at 7,500, which Oakland tried and found to hold.
11. All screens redrawn but the wind display. Los Angeles' own runways on every map; the weather map shows no country; the camera screens an empty apron.
12. The visual range shows 24R and 25L.
13. Cupboards `#8A8D8F` and granite `#5A5D60`: his doors are nearly white and his desks nearly black, and the app's light would drive both further apart. The L\* range of the desks.
14. Screens built level where his lean sideways.
15. The papers as drawn sheets without words, at his places.
16. The lamp taken as Oakland's.
17. The side of each picture in its sheet, the sizes of the kept photos, and the picture places read by eye in "Radar map".
