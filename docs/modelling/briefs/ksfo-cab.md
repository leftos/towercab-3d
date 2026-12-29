# Brief: KSFO tower cab

Issue TC3D-750 (Bring in DN's tower cab for KSFO), part of TC3D-715 (Bring in DN's tower cabs for KSFO, KSJC, KSMF, KLAX and KMRY). The inside of San Francisco's tower cab: DN's textured original, cut to a budget and fitted into our measured tower. It is the sixth cab and the last.

Read first: [the way a cab is brought in](../README.md#bringing-in-another-authors-tower-cab), [what Oakland's taught](../koak.md#tower-cab), the [look guide](../../scenery-art-direction.md), and the [record of the owner's choices](../../plans/canvases/tc3d-716-tower-cab/README.md).

The briefs of [Oakland](koak-cab.md), [San Jose](ksjc-cab.md), [Monterey](kmry-cab.md), [Sacramento](ksmf-cab.md) and [Los Angeles](klax-cab.md) hold where one is named here by its section. Where this brief differs from them, this brief wins.

- **Basis letters:** **D** is measured on DN's file for this brief, **T** is taken from `scripts/scenery/ksfo/tower.py` or its GLB, **P** is read off a photo of the real cab, **W** is worked out from these, **C** is chosen here and listed under "Chosen here".
- **This model is an interior:** San Jose's brief says at its head which rules of the look guide do not hold for it.
- **The credit is "Tower cab by DN"** in every file, comment and picture. DN's full name is written nowhere.

| | |
|---|---|
| Scripts | `scripts/scenery/ksfo/cab_cut.py` (reads DN's file) and `scripts/scenery/ksfo/cab.py` (builds, measures, stills, installs) |
| Output in `scenery/KSFO/` | `cab.glb`, `role: cab` |
| Source | `sfo-atct.glb` in the folder `derived` that the issue names: 77,301,356 bytes, SHA-256 `d3b8eb3a07963f0ddfcc37d8c27a05daa6e14c587430043eabe2a467bda6ecc0` |
| Origin | The tower's own in the plan, at the height of the top of the carpet. The cab's axis lies 5.6 m from it |
| Triangles, size | Aim 100,000, limit 145,000 (ruled); aim 5 MB, limit 8.5 MB |
| Pieces meant to float free | None. The lamps end in their tracks, the tracks in the ceiling |

**The source is untrusted and stays outside the repo,** as in San Jose's brief. The older `sfo-cab` is not used.

# Ruled by the owner

1. **The column stays, and the default eye stands beside it:** 2.2 m from the cab's axis on bearing 70, at the same height as before.
2. **Dark joints 3 cm wide show at all 24 edges between our panes.** No posts, no pipes.

The owner chose both from the pictures `question-1-column.png` and `question-2-joints.png`, which are kept with the issue's other files outside the repo. The heights below are accepted.

# The nine findings that shape the work

1. **The column is real** (P). A [press photo taken in the cab in October 2016](https://www.kqed.org/news/11133894/sfo-cuts-ribbon-on-new-air-traffic-control-tower), the third picture on the page, shows a dark column from the desks to the ceiling, with screens hung round it. DN's own is 1.4 by 1.4 m, on a base of 1.6 by 1.5 m that ends 1.34 m over the floor (D).
2. **From the new eye all four runways are free along their whole length** (W): of 592 places, one every 20 m, no desk, screen or column hides one. From the middle of the room four places of 1L/19R would be hidden, and the eye would stand in the column.
3. **His heights fit ours** (D, T). His window sill stands 0.87 m over his floor and his window head 3.67; with the floor at 61.43 m our glass foot lies at exactly 0.87 and its head at 3.37.
4. **His room is smaller than our glass.** Its eight sides end at a 4.25, ours at 5.31: 1.06 m apart in the middle of a side and 0.76 at a corner. A shelf fills that, see "Refitting".
5. **His own heading fits our panes to 0.2 degrees** (W): his eight corners meet eight of our 24 joints.
6. **Nearly every face is stored twice, once for each side** (D): 484,383 of 550,192. In 229,000 pairs the two sides carry different paint. Swap two corners of every triangle, as in the other files; then the right paint looks into the room and writing reads right.
7. **Every triangle has a picture, but nearly all of them show one plain colour of it** (D). 97.7 percent of all triangles and 97.3 of those that are seen lie on a spot of a sheet that is one colour. See "Paint out of a picture".
8. **Of 1,097,619 triangles about 244,000 show from the room or from outside,** 49,000 of them from the eye (D). Two flat keyboards hold 172,000, four chairs 164,500, nineteen lamps 163,000.
9. **A person stands on the stair and his face lies in a sheet** (D). Both go, and the sheet is never opened.

# Place

**Cab coordinates,** used for every number here, in metres. The model has their axes, but its origin is the tower's:

- X = source x + 1.515; Y = -4.10 - source z; Z = source y. Z 0 is the carpet (D). The axis is the middle of his window frames, at foot and head, true to 14 mm.
- In `cab_cut.py` that is `ORIGIN = -1.515, -4.10, 0.0` and `AXIS_BEARING = 325.7`.
- The compass bearing of a point is 325.7 - atan2(Y, X). +X looks to 325.7, -Y to 55.7, -X to 145.7, +Y to 235.7. "Bearing" is from the axis unless "from the eye" is said.
- **The eye** is at -0.543, -2.132, 1.57.
- **a** is the distance from the axis square to a side. **Our glass has 24 sides,** the middles on bearings 13 plus 15 k, all equally far: `SIDES` are 13, 28, 43 and so on to 358, `FARTHER` 24 zeros. **His room has eight,** the middles on 13, 58, 103, 148, 193, 238, 283 and 328, each within 0.3 degrees (D).
- The tower's own axes: u = 5.6 - 0.885 X - 0.465 Y; v = 0.465 X - 0.885 Y, u toward 118. In the stills the cab is turned by that against the tower. The eye there is u 7.07, v 1.64.

```json
{
  "id": "cab",
  "role": "cab",
  "author": "DN",
  "modelFile": "cab.glb",
  "scale": 1,
  "position": { "lat": 37.615903, "lon": -122.383819, "height": 61.43, "rotation": 325.7 }
}
```

- **The entry stands on the tower's own position,** and the GLB holds the cab 5.6 m away from its origin on bearing 118, as `CAB_OFFSET` has it. The app sets each model on the ground under its own origin; with terrain flattening off that ground is 0.14 m lower under the cab's axis, and an origin there would let the shelf sink under the glass.
- The entry has no `replaces`. `cameraPosition` becomes `lat` 37.61588609, `lon` -122.38373958; `height` 62, `heightAboveGround` 63.0 and `heading` 118 stay.
- **Version 1.1.0** (C). San Francisco is published at 1.0.0; the manifest stands at 1.1.0, which is not public, so nothing needs raising. `grand_hyatt.py`, `terminal_1.py` and `terminal_2.py` check for 1.1.0 at their install and go on passing. **If 1.1.0 is published before this cab lands,** the version becomes 1.2.0, and those three checks and the `VERSION` of the hangars and arches change with it.
- `author` becomes "TowerCab 3D. Tower cab by DN".

| Level | Above ground | Z | Basis |
|---|---|---|---|
| Our crown deck under the cab, highest within r 5 | 59.60 | -1.83 | T |
| Bottom of his stair | 59.21 | -2.22 | D |
| Our deck where his stair stands | 59.13 | -2.30 | T |
| Carpet | 61.43 | 0 | C, accepted |
| Low plinth round the column | 61.55 | 0.12 | D |
| Ledge along the lining's foot | 61.81 | 0.38 | D |
| Desks at the windows | 62.17 | 0.74 | D |
| Desks and drawers on bearings 190 to 225; round the column | 62.25; 62.36 | 0.82; 0.93 | D |
| **Our glass foot,** a 5.314 | 62.30 | 0.87 | T |
| Top of his lining, his sill | 62.30 | 0.87 | D |
| **New shelf,** top | 62.32 | 0.89 | C |
| Kitchen counter | 62.41 | 0.98 | D |
| Stair's parapets | 62.59 | 1.16 | D |
| Top of the column's base | 62.77 | 1.34 | D |
| **The eye** | 63.00 | 1.57 | ruled |
| **Our glass head,** a 6.480 | 64.80 | 3.37 | T |
| **New ceiling,** underside | 64.85 | 3.42 | C |
| DN's window head and ceiling, which go | 65.10 | 3.67 | D |
| Our roof's deck | 65.80 | 4.37 | T |

## The eye's height

It stays. Three ways lead to it: his sill 0.87 m over the floor puts the floor at 61.43 m; the [dossier](../dossiers/ksfo.md#eye-height) had assumed a sill of 0.9 and found 61.4; the FAA's sill of 29 inches, quoted in Los Angeles' brief, gives 61.56. The FAA's five feet over the floor then give 62.95 to 63.08 m.

**Not measured:** no source gives the height of the real floor. The photos from inside do not settle it, since blue shades hang before the panes and the camera's height is unknown.

The glass foot lies 0.70 m under the eye. The other cabs have the eye 1.76 m over the carpet, this one 1.57.

## Turn

His corners fit our joints at every 15 degrees, so 24 turns fit our glass equally well. The runways lie on bearings 329 to 169.

| +X looks to | Radars at the windows, of 4, toward a runway | Surface screens, of 5 | Information screens, of 3 | Voice panels, of 9 | Stair |
|---|---|---|---|---|---|
| **325.7** | **4** | **5** | **3** | **7** | **265, on the side of the terminals** |
| 10.7 | 4 | 4 | 2 | 6 | 310 |
| 280.7 | 3 | 3 | 2 | 6 | 220 |
| 145.7 | 1 | 1 | 0 | 2 | 85, before runway 28R |

**Built with +X on 325.7** (C). The package's heading, 55.5, less 90 gives 325.5, by the reading that fitted San Jose. Our notch, the tower's landside, looks to 298, and the kitchen, the stair and three thick uprights stand between 202 and 304.

## Our tower from inside

- **Today nothing of it shows:** neither joint nor header, and the drum has no face toward the eye (T). The dark joints drawn on the panes are seen from outside only.
- **The real cab** has glass butted to glass with a narrow dark strip, no posts and no mullions (P): the fourth picture on the page above, SFO's own film "Inside SFO New Control Tower", of which only the preview pictures were seen, and [The Plan](https://www.theplan.it/eng/award-2019-transport/san-francisco-international-airport-replacement-air-traffic-control-tower-and-integrated-facilities-1), whose text, read in a search result only, calls it butt-glazed.

  The strip works out at 0.020 to 0.033 m in the photo.
- **Header:** the new ceiling and its closing strip end in our glass head, so nothing of the roof's hollow shows.

**`tower.py` needs five things.** Everything seen from outside stays, and so does the base building's side toward Terminal 2.

1. **The joints:** 24 flat strips along the edges between the panes, from 62.30 to 64.80 m over the ground, 0.03 m wide, square to the line from the cab's axis. Each has a face looking inward 0.012 m inside the edge and one looking outward 0.006 m inside it: 96 triangles, in `dark_gap`, pinned to the dark strip of the trim sheet as the masts are. They stay in the tower's own node, so they show with either glass.
2. **The second glass.** The cab's panes share the material `clear_glass` with the slots and the base building's window. Give them one of their own named `cab_glass`, with the same images, roughness and reflection. Then call `set_panes_apart` on the finished GLB and `measure_panes(report, whole, 48, 12)` (48 faces of the panes, T; 10 materials now, one more with `cab_glass`, one more with the clear one). Take every other measure on `without_clear_panes(whole)`.
3. **The eye:** `CAMERA` with the `lat` and `lon` above. `measure_eye` and the stills "20_cab" and "7_from_cab" start from u 7.07, v 1.64. Their heights stay.
4. **`measure_sill`:** it wants no face between 61.0 and 64.7 m that shows from inside. Leave the 96 of the joints out by their place, and count them instead: 48 look inward.
5. **The dark lid of the roof** goes up from 64.80 to 64.90 m inside the panes, out to a half width of 6.475, so that the cab's ceiling, strip, tracks and lamps show under it. The strip of it outside the glass stays at 64.80.

## What the controller sees from 63.0 m

The camera opens on bearing 118. Bearings and distances are from the eye, from `src-tauri/resources/runways.csv` and `scenery/KSFO/manifest.json` (W); angles are below the horizon over level ground.

| Direction | What | Distance | Angle |
|---|---|---|---|
| 168.7; 44.0 | Runway 1L, 19R, thresholds | 779; 1,746 m | 4.6; 2.1 |
| 118 | 1L/19R at its nearest, near edge | 460 m | 7.8 |
| 166.5; 48.2 | Runway 1R, 19L, thresholds | 1,037; 1,983 m | 3.5; 1.8 |
| 118 | 1R/19L at its nearest, near edge | 655 m | 5.5 |
| 328.5; 101.6 | Runway 10R, 28L, thresholds | 1,226; 2,319 m | 2.9; 1.6 |
| 27 | 10R/28L at its nearest, near edge | 602 m | 6.0 |
| 330.1; 96.4 | Runway 10L, 28R, thresholds | 1,641; 2,375 m | 2.2; 1.5 |
| 28 | 10L/28R at its nearest, near edge | 842 m | 4.3 |

- **Sight ends at our glass foot:** 12.5 degrees down on bearings 58 to 82, 11.0 on 118, 10.2 on 10, 7.5 on 170 and 330 (W). The nearest ground one sees is 284 m away on bearing 70 and 324 m on 118. From the middle of the room it would be 480 m.
- **A joint is 0.22 to 0.50 degrees wide from the eye** (W). In a picture 1,920 px wide and 60 degrees across that is 6 px on the far side, 14 px on bearings 63 and 87, and 13 px in the main view, on 110. Two joints stand in the main view, on 110 and 130; one more touches each of its edges.
- **No joint covers a threshold.** The nearest stands 0.79 degrees beside that of 10R, on bearing 328; its half width there is 0.16. The next are 10L with 2.3 and 1R with 2.6 degrees. Of 588 places on the middle lines the joints cover six: 1L/19R two, 10L/28R two, 1R/19L one, 10R/28L one.

**What the column and its neighbours hide** (W, from the eye). No runway lies there.

| Bearings from the eye | What stands there | What it hides |
|---|---|---|
| 226 to 268 | The column | Terminal 1's far end and the International Terminal |
| 215 to 222 | First upright | A strip over the south side of Terminal 1 |
| 246 to 253 | Second upright, **wholly behind the column** | Nothing more |
| 281 to 289 | Third upright | A part of Boarding Area G |

- **The three uprights are thick piers of the room,** dark and plain from floor to ceiling: 0.77 by 0.37 m on bearing 248, 0.75 by 0.35 on 204 and 0.76 by 0.45 on 304 (D). They stand inside his walls at the kitchen and the stair, symmetrical about 253, and belong to neither the window frame nor the column.
- **They stay** (C), cut off at the new ceiling. They read as what carries the roof on the closed side: the real cab looks out over 270 degrees, not 360, and the photo with the column shows a second dark upright behind it (P). That these three stand where the real ones do is not proved.
- A picture at the default pitch, 60 degrees wide on a 16 by 9 screen, reaches from 14 degrees up to 22 down: windows, shelf, screens and the back half of the desks.
- The nearest screens stand 1.8 m away, on bearings 50 to 70. One metre at 2 m covers 830 px, so letters and edges there count double.

# What goes and what stays

## Goes

| Part | How to find it (D) |
|---|---|
| **The person on the stair** | Every piece wholly within X 0.05 to 0.85, Y 3.12 to 3.45, Z -0.60 to 1.50: 1,948 triangles |
| Window frames and drawn blue shades | Material `material113`, whole: 3,274 triangles |
| Rolls and lower bars of the shades, lower bars of the frames | Every piece longer than 1 m that lies whole beyond a 4.0 and begins over Z 0.86 |
| Ceiling, roof, fascia | Everything over Z 3.60 but the lamps' tracks, flat pieces at Z 3.64 to 3.66 |
| Outer faces of the walls | What crosses a 4.30 is cut there |
| **The sign with two words on the screen on bearing 13** | X 2.47 to 2.61, Y -3.18 to -3.02, Z 1.01 to 1.21. It stands in the window toward the 28s |
| **The aerial photo on the column** | Picture 43 with its rim, picture 51: X -0.51 to -0.06, Y 0.79 to 1.22, Z 1.32 to 1.95: one piece of 24 triangles |
| Papers with real text or tables | "Pictures" |
| Letters made of triangles | Single flat pieces under 0.06 by 0.03 m and 0.6 mm thick. None is built in their place |
| Screw heads | The 2,332 faces with picture 7; a plain disc of eight sides in `#9EA3A6` each |

No material has an alpha under 1.

## Stays, and what it may cost

"Seen" counts what shows from 61 places in the room or from 36 outside, with our walls, shelf and ceiling in the drawing. The budget is a limit for each row. **14,000 more are a reserve,** first for the chairs, then for the lining.

| Group | Box in X; Y; Z, or place | Stored | Seen | Budget | How |
|---|---|---|---|---|---|
| **Chairs, 4** | Table below | 164,500 | 52,300 | 30,000 | Oakland's chair, 7,500 each |
| **Lamps, 19** | Table below | 163,100 | 12,600 | 2,300 | Oakland's, 120 each |
| Voice panels, 12 | "Small screens" | 22,000 | 12,500 | 3,600 | His housing, cut as Oakland's, with `voice_core` inside; 300 each |
| Knob units, 11 | Table below | 80,000 | 30,000 | 5,000 | New here: a dark plate 0.42 by 0.17 m, a round loudspeaker of 16 sides in the middle, two pale-ringed plates beside it, eight knobs of 10 sides |
| Jack boxes, 8 | Table below | 43,000 | 17,900 | 1,500 | San Jose's pink units: a dark box 0.25 by 0.22 by 0.17 m, a red plate, four dark sockets |
| Radars, 4 | "Monitors" | 2,700 | 640 | 1,200 | Rebuild one flat housing 0.47 by 0.39 by 0.04 m with its foot |
| Surface screens 5, weather, wind; two unlit screens | "Monitors", and "Unlit" below | 36,400 | 4,500 | 1,400 | Rebuild one flat housing 0.448 by 0.371 by 0.04 m |
| Information screens, 5 | "Monitors" | 1,200 | 600 | 900 | Rebuild one: 0.50 by 0.42 m, a bar with nine plain keys under the picture |
| Wide screens, 5: taxi, two of the cameras, flow, large plan | "Monitors" | 6,000 | 1,500 | 700 | Flat frames 0.03 m wider than the picture on all sides, closed backs |
| Desk, clearance, list, lights 2, radar on 308 | "Monitors" | 68,600 | 7,000 | 1,000 | Flat frames. The desk screen alone holds 31,400 |
| Arms, brackets, the rail of the high screens | On the column, Z 1.34 to 2.36; 0.60 to 0.90; -0.10 to 0.35; 1.34 to 1.79; -1.17 to -1.02; 0.08 to 0.34; 1.11 to 1.56; -1.71 to -1.49; 3.79 to 4.01; 0.82 to 1.27 | 38,000 | 3,900 | 1,900 | Boxes and pillars of eight sides |
| Radar keyboards, 5 | Table below | 34,000 | 6,500 | 5,300 | `build_radar_keyboards` |
| Surface keyboards, 6, with ball pads | Table below | 48,000 | 12,000 | 2,000 | As Los Angeles' |
| **White keyboards, 2** | 1.20 to 1.79; 0.10 to 0.46; 0.93 to 0.99, and 0.14 to 0.66; 1.23 to 1.62; 0.83 to 0.87 | 172,000 | 21,000 | 1,800 | `build_flight_keyboard`; the second lies on a shelf under the desk |
| Red telephone | -0.01 to 0.30; -1.01 to -0.61; 1.13 to 1.26 | 18,400 | 4,900 | 2,200 | San Jose's cut |
| Desk telephones, 2 | -0.15 to 0.09; -1.05 to -0.80; 1.13 to 1.31, and 3.22 to 3.39; 1.43 to 1.63; 0.99 to 1.21 | 25,800 | 8,900 | 4,000 | Cut one, place two |
| Black handset | 1.03 to 1.13; 0.13 to 0.36; 0.92 to 1.00 | 10,000 | 2,400 | 500 | Cut |
| Strip printers, 2 | -3.49 to -2.81; 1.97 to 2.29; 0.69 to 1.01, and 0.56 to 1.17; -0.30 to 0.37; 0.92 to 1.27 | 2,100 | 1,600 | 600 | `build_printer` |
| Coffee machine | 2.43 to 2.97; 2.26 to 2.71; 0.98 to 1.46 | 46,600 | 10,900 | 4,000 | Oakland's cut |
| Microwave | 2.72 to 3.34; 1.70 to 2.36; 0.98 to 1.31 | 8,200 | 2,200 | 1,500 | `build_microwave` |
| Portable radio on it | 2.76 to 3.24; 1.71 to 2.27; 1.31 to 1.53, its aerial to 1.88 | 640 | 610 | 640 | Keep, plain; two speaker discs of 16 sides |
| Sink with tap | 1.52 to 2.03; 1.88 to 2.40; 0.80 to 1.17 | 34,400 | 12,000 | 3,000 | Oakland's cut and plates |
| Copier | -0.94 to -0.20; 3.36 to 4.06; 0.82 to 1.52 | 9,900 | 1,600 | 1,200 | Rebuild plain, as San Jose's |
| Fire alarm | 0.60 to 0.68; 2.53 to 2.56; 0.98 to 1.09 | 7,300 | 1,500 | 250 | San Jose's |
| Binoculars, 3 | -2.28 to -1.99; -3.27 to -3.00; 0.74 to 0.85, lying; two standing with their middles at 3.035, -2.250, 0.85 and -1.768, 3.246, 0.95 | 2,900 | 1,200 | 1,600 | Cut one, place three |
| Clipboard | -1.23 to -0.90; -0.34 to 0.01; 0.92 to 0.94 | 17,000 | 2,000 | 200 | Monterey's plate and clip, in `#8A6A44` |
| Clocks 3; wind shear box; time stamps 2; tan radio and orange box beside it | "Small screens"; -2.42 to -2.08; -3.58 to -3.20; 0.68 to 1.02; "By eye" | 5,000 | 2,500 | 1,400 | Rebuild plain |
| Strips, pens, small boxes on the desks | Z 0.73 to 0.79 | 5,600 | 1,900 | 800 | Boxes |
| Louvred panels, 14, with their handles | r 3.40 to 3.95, Z 0.04 to 0.32 | 17,200 | 6,100 | 4,000 | Keep the slats, handles as 12-sided discs |
| **Room:** carpet, lining, desks, legs, counter, stair, parapets, column, uprights | All that is left | 51,000 | 19,000 | 14,000 | Keep; the carpet on a grid of 0.25 m |
| Shelf, ceiling, strip, closings | "Refitting" | | | 1,200 | New |
| Monitors, 27 | "Monitors" | | | 54 | New |

Stored and seen are rounded. Where boxes overlap, the order of the list decides, screens before keyboards, as in Oakland's `GROUPS`. **A group's box takes whole pieces by their middle;** pieces over 1.3 m belong to the room.

**By eye:** the places of the small things without numbers are to be read off the plan still of the source; they were seen in the pictures of this brief, not measured one by one: both time stamps (on bearings 24 and 66, r 3.9), the two boxes on the column's base on bearing 340.

**Unlit screens** (D): one on bearing 166, middle -3.796, 1.423, 0.837, faces 346.8, up 0; one on bearing 173, middle -3.641, 1.895, 0.915, faces 346.8, up 15; one on bearing 220 beside the copier, -1.31 to -0.84; 3.71 to 3.78; 0.89 to 1.29. All three stay dark: a plain face in `#17191B`, no monitor.

**Chairs** (D): the middle of the post and the bearing the sitter faces, both held against his chairs point by point. The foot ring's middle lies 27 mm beside the post. All on the carpet, all dark. Take the first as the master.

| X | Y | Faces | | X | Y | Faces |
|---|---|---|---|---|---|---|
| **1.945** | **-1.959** | **17** | | 1.188 | 1.828 | 17 |
| -0.113 | -2.749 | 55.5 | | 3.002 | 0.511 | 17 |

**The second stands 0.75 m from the eye.** Its back ends 0.43 m under it, so it hides desk, never glass. It stays.

**Lamps** (D, lowered by 0.24 with the ceiling): the middle of the body, and the way it looks.

| X, Y, Z | Way | | X, Y, Z | Way |
|---|---|---|---|---|
| -3.78, -0.41, 3.19 | -0.03, -0.02, -1.00 | | -0.74, 3.91, 3.18 | -0.05, -0.32, -0.95 |
| -3.72, 1.40, 3.19 | 0.21, 0.15, -0.97 | | -0.10, -3.73, 3.19 | 0.05, 0.32, -0.95 |
| -3.72, 0.48, 3.19 | 0.32, -0.05, -0.95 | | 0.79, -3.79, 3.19 | 0.02, -0.03, -1.00 |
| -3.31, 2.36, 3.21 | -0.04, 0.01, -1.00 | | 2.06, -3.21, 3.19 | -0.25, 0.06, -0.97 |
| -3.19, -2.01, 3.18 | 0.07, 0.25, -0.97 | | 2.75, -2.59, 3.19 | -0.18, 0.27, -0.95 |
| -2.61, 2.91, 3.21 | 0.18, -0.27, -0.95 | | 3.45, -2.04, 3.19 | 0.04, -0.01, -1.00 |
| -2.60, -2.72, 3.18 | 0.28, 0.17, -0.95 | | 3.78, -1.27, 3.15 | -0.22, -0.14, -0.97 |
| -2.07, -3.44, 3.18 | -0.01, -0.04, -1.00 | | 3.80, -0.35, 3.15 | -0.32, 0.05, -0.95 |
| -1.93, 3.53, 3.21 | 0.25, -0.06, -0.97 | | 3.87, 0.54, 3.15 | 0.03, 0.02, -1.00 |
| -1.03, -3.73, 3.19 | -0.15, 0.21, -0.97 | | | |

**Knob units** (D), corners of the box: -1.87, 3.62, 1.02 to -1.58, 3.79, 1.19; 0.47, 0.35, 1.37 to 0.85, 0.79, 1.58; 0.38, -0.61, 1.00 to 0.68, -0.33, 1.17.

Then 3.40, -0.24, 0.57 to 3.52, 0.03, 0.77; 3.78, -0.65, 0.56 to 3.92, -0.22, 0.77; 3.06, -2.59, 0.73 to 3.45, -2.22, 0.90; 1.09, -3.99, 0.74 to 1.52, -3.83, 0.91; -1.66, -3.90, 0.74 to -1.23, -3.73, 0.91; -3.35, -2.51, 0.52 to -2.95, -2.09, 0.73; -3.91, -0.25, 0.51 to -3.68, 0.17, 0.73; -3.89, 0.69, 0.58 to -3.60, 0.95, 0.76. Each stands square to the lining or the column behind it.

**Jack boxes** (D), middle of the red plate; faces: -3.595, -0.403, 0.548; 333. -3.595, 1.021, 0.548; 333. -2.886, -2.205, 0.520; 293. -1.308, -3.414, 0.628; 237. 0.780, -0.610, 0.883; 14. 1.362, -3.532, 0.628; 216. 2.149, -2.863, 0.627; 192. 3.586, -0.523, 0.528; 146. The plate stands upright on 333, 293 and 146 and lies across on the others.

**Keyboards** (D), corners of the box in the plan and Z:

| Keyboard | Box; ball |
|---|---|
| Radar, on desks | 0.77 to 1.19; -4.01 to -3.56; 0.74 to 0.78; ball on the left. -1.61 to -1.31; 3.18 to 3.46; 0.80 to 0.85; ball on the right |
| Radar, on trays under desks | -2.78 to -2.34; -2.78 to -2.33; 0.53 to 0.59. 1.79 to 2.14; -3.34 to -2.99; 0.53 to 0.58. 3.04 to 3.48; -2.20 to -1.76; 0.54 to 0.60; ball on the right (C) |
| Surface, 0.321 by 0.164, middles | -3.632, -1.004, 0.631. -2.501, -2.609, 0.630. 1.897, -3.083, 0.630. 3.314, -1.920, 0.633, on trays. -1.69, -3.47, 0.75 and -1.08, 3.41, 0.84, on desks |
| Ball pads, right of each | For the first -3.64 to -3.51; -0.84 to -0.65; for the last -0.94 to -0.73; 3.36 to 3.52. The others the same way |

Each reads for somebody who sits before it with his back to the axis.

## Used again

Each thing was held against the pieces of Oakland's, San Jose's, Monterey's and Sacramento's files by area and by the spread of its surface in three directions, to 0.4 percent and 1.2 mm; the figure is the share of its triangles that found a twin (D). Los Angeles' file was not compared.

| Thing | Twin | So |
|---|---|---|
| **Chairs** | Oakland, all of it, and all others | `build_chairs`, `seat_and_back` |
| **Lamps** | San Jose and Monterey 0.99 | `build_lamps`, as San Jose has it |
| **Sink** | Oakland, all of it | `outer_bowl`, `plates_round` |
| **Radar keyboard; voice panels** | Oakland and Sacramento, all of it | `build_radar_keyboards`; `voice_core` |
| **White keyboards** | Monterey 0.99 | `build_flight_keyboard` |
| Knob units | Oakland 0.95 to 1.00 | Built after San Jose's knob plates |
| Desk telephone | Monterey and Sacramento, all of it | One cut serves |
| Clipboard; fire alarm | Monterey 0.96; San Jose and Monterey 0.97 | As theirs |
| Coffee machine, microwave, radio together | Oakland 0.48, Sacramento 0.59 | The first two as Oakland's, by look (C) |
| Jack boxes | Oakland 0.57 | San Jose's pink units |
| Column, desks, wall screens, copier, desk screen, printers | under 0.1 | San Francisco's own |

## Paint out of a picture

Oakland's `PLAIN` goes by the material's name. Here one material holds a dozen paints, since its sheet does.

1. For each triangle read the colour of its picture at seven places: the middle, near the three corners and in the middles of the three sides.
2. **Where no channel spreads by more than 12 counts of 255, the triangle is plain** and its paint is the mean, rounded to 4 counts. The spread is the standard deviation of the seven. Granite, carpet and stair covering are never plain, nor is a paper or a screen larger than 20 square centimetres: a spot of one colour on them is no paint. That is 237,200 of the 243,900 seen triangles.
3. The other 6,700 belong to screens, keyboards, papers and desk tops. Each of those is drawn anew or listed under "Pictures"; none keeps a sheet of his. The build stops when one is left without a paint.
4. **Pictures 88 and 119 are never opened,** not even for a colour: the first holds the face, the second a log with names. What else hangs on 88, 966 faces without the person's, takes `#9EA3A6` from a table.
5. Write the pictures read for their colour as a list of their own beside the kept ones, so that gate 15 can hold both.

## Cutting, in this order

1. Read, move into cab coordinates, swap two corners of every triangle.
2. Drop what "Goes" names, the person first. Cut at a 4.30 and, on column and uprights, at Z 3.42.
3. Read the paints, as above. Free the pictures at once.
4. Drop the letters by paint and size, group by group.
5. Drop what nobody sees, as in Oakland's brief, "Cutting", step 3. **The eye is at -0.543, -2.132, 1.57.** The grid is -3, -1.5, 0, 1.5, 3 inside r 3.4 at Z 1.07, 1.57 and 2.27, **without its middle, which lies in the column.** Our walls in the drawing: at Z -2.40 a 5.36, at 0.86 a 5.33, at 3.37 a 6.49, at 5.60 a 7.30. Shelf, ceiling and strip belong in it too.
6. Drop the back paint (`two_sided`). Nearly half of what is left goes here.
7. Replace what is built anew. Weld, then cut, one object and one paint at a time.
8. Smooth shading with hard edges over 38 degrees, new normals. Join all copies into the meshes of their material.

A cut piece that shows a tear, a hole or a spike is rebuilt or gets the reserve.

## Refitting

- **The shelf.** Between his lining, whose top ends at a 4.15 to 4.28, and our glass lies a ring 1.06 m wide in the middle of a side and 0.76 at a corner. It becomes one plain level shelf, top Z 0.89, underside 0.83, 0.02 m over our glass foot. **Its inner edge follows his eight sides at a 4.20, its outer edge our 24 at a 5.308,** 0.015 m inside the glass. The lower corner of the outer edge stands at a 5.29, inside our wall.

  A bevel of 0.005 m on the inner top edge. It lies 0.02 m over his lining and closes it at the back.
- **Why a shelf:** his room inside the window's foot has 59.9 square metres; the FAA gives [650 square feet of working area](https://www.aviationpros.com/airport-business/airside-operations-area/press-release/12268072/federal-aviation-administration-faa-faa-sfo-dedicate-new-airport-traffic-control-tower), 60.4 square metres. Moved out by 0.8 m the consoles would tear open by 0.66 m at each of the eight corners, and the room would grow to 85.
- From the eye the shelf shows as a dark band 3 to 5 degrees high under the window, between and over the screens. It holds nothing.
- **On the side of stair and kitchen,** bearings 200 to 305, his lining is missing. The shelf runs on with the same edge. Under it, at a 4.20, an upright face looking inward from Z 0 to 0.83 closes the room, but for the stair, where it reaches down to -2.22.
- **Ceiling:** one level face looking down at Z 3.42, 24-sided, a 6.33. From its edge a **closing strip** falls outward to a 6.45 at Z 3.35, 0.02 m inside our glass. His ceiling lies 0.25 m higher and goes. The joints vanish in the strip.
- **Lamps and tracks** go down by 0.24. The lamps then end at Z 3.13, 12 degrees over the horizon or more, but for one on bearing 194 from the eye, which comes down to 10.
- **Column and uprights** end in the ceiling. The high screens on the column stay where they are; the highest corner is at Z 2.37.
- **Stair:** all seven treads and the walls stay, down to Z -1.72. A floor at Z -2.20, paint `#17191B`, closes it 0.10 m over our deck (T).
- **No part of the cab comes through our tower:** under Z 0.87 every corner stays inside a 5.29, from there to 3.37 at least 0.01 m inside a = 5.314 + 0.4663 (Z - 0.87). Nothing is higher than Z 3.45, nothing lower than -2.22.

**Holes** (D). With shelf, ceiling and floor in place no ray from the eye, 13 to 87 degrees down or 23 and more up, finds the sky; it was asked every second degree. These slits show from other places:

- **At the corners of his lining on bearings 80.5 and 125.5** an upright slit up to 0.03 m wide beside the end of the desk, Z 0.40 to 0.85. Close each with a strip that runs 5 mm under both neighbours. A thin loose sheet stands in the first: it goes.
- The shelves beside the copier, bearings 225 to 235: the shelf's upright face closes them.

**Devices that hang in the air** (D, from rays straight down; contact at the side is not measured):

| Thing | Gap down | Do |
|---|---|---|
| Knob units on 037, 077, 145, 110 | 0.13 to 0.36, to the ledge | Their backs run on to the lining behind them |
| Knob units on 329 and 332, voice panel on 160 | 0.18 to 0.20 | The same |
| Voice panels on 071 and 142 | 0.33 and 0.35, to the ledge | The same |
| Voice panel on 094, on the base's side | 0.22 | The same, to the base |
| Desk screen on 134 | 0.10 over its desk | A foot |
| Unlit screen on 220 | 0.075 | A foot |
| Screen on 009, orange box, radar keyboard on 041 | 0.02 to 0.03 | Let down |
| Clock on 085; bracket on 207 | 0.03 | A post to the ledge; its pole onto the desk |
| Jack boxes, three on the ledge | 0.01 to 0.05 | Let down |
| Knob unit on 008, with the voice panel over it | 0.024 | Let down |
| Strip printer on 179, beside its desk | 0.35, to the ledge | A block of its own |
| Clock on 332 | 0.05 over the knob unit | Let down, with a bar to the voice panel behind it |
| Jack boxes under desks | Under the desk's underside | Their tops run into the desk |
| Weather and list screens on 308 to 323 | 0.30, to the ledge | A post each, 0.03 m square |

# Monitors

**Twenty-seven monitors, each a mesh and a material of its own, both with the name below.** Each is one flat rectangle of two triangles, 1 mm before its housing, texture corners at 0 and 1, upright as the person before it sees it. "Faces" is the bearing it looks to, "up" how far it leans back.

| Name | Middle X, Y, Z (D) | Wide by high | Faces, up | Picture |
|---|---|---|---|---|
| `monitor_009_info` | 0.427, -0.400, 1.538, let down by 0.015 | 0.405 by 0.323 | 14.8, 0.0 | info |
| `monitor_013_surface` | 2.669, -2.918, 0.916 | 0.417 by 0.339 | 193.1, 15.0 | surface |
| `monitor_021_radar` | 2.286, -3.270, 0.953 | 0.432 by 0.324 | 192.1, 15.0 | radar |
| `monitor_028_taxi` | 1.892, -3.661, 0.877 | 0.570 by 0.341 | 190.7, 6.4 | taxi |
| `monitor_050_info` | 0.379, -3.861, 0.914 | 0.407 by 0.325 | 238.2, 7.5 | info |
| `monitor_057_radar` | -0.107, -3.805, 0.952 | 0.432 by 0.324 | 235.7, 7.8 | radar |
| `monitor_062_cameras` | -0.100, -0.922, 1.981 | 0.673 by 0.290 | 10.7, -2.5 | cameras |
| `monitor_065_surface` | -0.626, -3.837, 0.903 | 0.417 by 0.339 | 238.1, 15.0 | surface |
| `monitor_090_wind` | -0.496, -0.724, 2.054 | 0.415 by 0.336 | 91.7, -30.6 | wind |
| `monitor_095_surface` | -2.542, -3.089, 0.865 | 0.421 by 0.344 | 283.4, 30.0 | surface |
| `monitor_102_radar` | -2.850, -2.697, 0.952 | 0.432 by 0.324 | 283.1, 21.8 | radar |
| `monitor_117_cameras` | -3.354, -1.799, 0.617 | 0.673 by 0.290 | 280.7, 12.5 | cameras |
| `monitor_128_info` | -3.961, -1.227, 0.848 | 0.409 by 0.328 | 328.3, 15.0 | info |
| `monitor_134_desk` | -0.984, -0.205, 1.216 | 0.429 by 0.359 | 104.9, 0.0 | desk |
| `monitor_136_surface` | -3.903, -0.701, 0.851 | 0.419 by 0.342 | 328.2, 23.2 | surface |
| `monitor_153_lights` | -1.301, 0.172, 1.381 | 0.442 by 0.242 | 104.7, 0.0 | taxiway lights |
| `monitor_178_lights` | -0.935, 0.585, 1.659 | 0.442 by 0.242 | 191.1, 0.0 | runway lights |
| `monitor_256_info` | 0.368, 1.007, 1.396 | 0.407 by 0.325 | 283.2, -5.3 | info |
| `monitor_308_list` | 3.935, 1.265, 1.234 | 0.413 by 0.335 | 133.0, 0.0 | list |
| `monitor_308_radar` | 3.903, 1.279, 0.849 | 0.418 by 0.341 | 130.0, 19.1 | radar |
| `monitor_315_flow` | 3.875, 0.716, 0.900 | 0.570 by 0.341 | 147.9, 0.0 | flow |
| `monitor_321_clearance` | 1.446, 0.131, 1.200 | 0.380 by 0.288 | 223.7, -1.2 | clearance |
| `monitor_323_weather` | 3.867, 0.180, 0.878 | 0.417 by 0.339 | 165.8, 15.0 | weather |
| `monitor_340_radar` | 3.829, -0.998, 0.950 | 0.432 by 0.324 | 145.7, 0.0 | radar |
| `monitor_347_surface` | 3.867, -1.487, 0.917 | 0.417 by 0.339 | 148.1, 15.0 | surface |
| `monitor_353_info` | 3.777, -1.950, 0.887 | 0.412 by 0.331 | 179.9, 23.8 | info |
| `monitor_354_taxi` | 0.498, -0.267, 2.060 | 1.111 by 0.614 | 14.4, -1.8 | taxi |

- Five radars share one image, as do five surface, five information, two taxi and two camera screens. Twenty-seven materials, thirteen images.
- **Hardly a screen at the windows reaches the sight line over our glass foot** (W): on bearings 310 to 314 and on 344 from the eye one stands a degree over it, still 5.2 degrees down or more. None hides a runway. The three high ones hang behind the eye.
- `monitor_102_radar` is the one nothing stands before as seen from the eye. A time stamp stands before 065.

**Small screens** in the material `screens` (D). Voice panels 0.190 by 0.146 m, laid level.

| Kind | Middle X, Y, Z; faces, up |
|---|---|
| Voice, at the windows, 9 | 2.932, -2.629, 0.887; 194.9, 19.3. 0.924, -3.859, 0.868; 239.9, 19.1. -1.047, -3.776, 0.876; 239.9, 19.1. -3.111, -2.305, 0.906; 291.7, 19.1. -3.821, -0.233, 0.900; 322.7, 14.7. -3.690, 0.931, 0.931; 330.6, 18.7. -2.041, 3.488, 0.976; 357.2, 9.9. 3.511, -0.127, 0.904; 149.8, 10.0. 3.887, -0.492, 0.906; 146.7, 19.1 |
| Voice, round the column, 3 | 0.565, -0.481, 1.301; 13.5, 1.0, let down with the knob unit under it. -0.549, -0.699, 1.292; 102.6, 15.3. 0.798, 0.722, 1.245; 282.1, 12.0 |
| Wind shear, 0.230 by 0.143 | -2.200, -3.373, 0.916; 300.1, 15.0 |
| Clocks, 3, digits 0.091 by 0.029 | -1.965, -3.653, 0.969; 303.8, 16.9. The other two stand on the knob units, in the boxes 1.14 to 1.31; -3.98 to -3.81; 0.91 to 0.97 and 3.78 to 4.03; -0.65 to -0.22; 0.93 to 1.03; each looks the way of its unit |
| Telephones, printers | A plain green field each, as Oakland's printer |

# Pictures

The file holds 175, none missing. **Out in any case:** faces, marks and names of picture agencies and makers, internal papers, airline flights, frequencies, real weather and notices, stock and part numbers.

| Number | What it is | Do |
|---|---|---|
| 0 | Portable radio | Plain |
| 1, 31 | Dark granite | `granite` drawn |
| 2 to 5, 62 to 70, 72, 74 to 86, 109 to 115, 127 to 166 | Sheets and scraps of the radar keyboard's keycaps, plain paints between them | Read for their colour only; `radar keys` drawn |
| 6, 53, 60 | Stair covering, carpet | `#17191B`; `carpet` drawn |
| 7 | Screw head | `#9EA3A6` |
| **8** | **An agency's picture:** the loudspeaker's mesh | **Out;** `#2A2C2E` |
| 9, 10, 20, 30, 41 | Taxi charts, aerial plan | `paper plan` drawn |
| 11 to 19, 71, 94 | Information screen with real weather | Replace: `info` |
| 21, 36, 37, 40, 49, 61, 168 to 170, 173, 174 | **Papers:** agreements, checklists, departure and separation tables | **Out;** `paper table` drawn |
| 22, 57 to 59, 116 | Metal, shades of dirt | Plain |
| **23** | Surface keyboard | **Keep,** 448 by 258 px. The same photo as Los Angeles' 110: its two boxes in the colours of the case round about, with two plain keys there, `#A9AAA8` and `#53C14D` |
| 24, 29, 95 to 101 | The same again, its sides, its ball pads | Out; pad as Los Angeles' |
| 25 to 28 | Surface radar | Replace: `surface` |
| 32, 33 | Printer | Out; `build_printer` |
| 34, 35, 50, 104, 122 to 125 | Keys and marks of makers, backs of screens with measures drawn in red | Out; `#2A2C2E` |
| 38, 39, 87, 89 to 92, 103, 105 | Frames of screens with makers' names, desktops | Out; frames `#232426` |
| 42 | Wind and pressure display | Replace: `wind` |
| **43, 51** | Aerial photo of the region, source unknown | **Goes** |
| 44; 45 | Runway lights; taxiway lights | Replace: `draw_lights`; drawn beside it |
| 46, 118 | Voice panels with frequencies and lines | Replace: in `screens` |
| 47, 48 | Photo of papers under blue light | Out; two `paper table`, two plain sheets |
| 52, 54 | Copier, fax, small devices, with an agency's badge | Plain |
| 55, 56 | Telephone, with a web address | Plain |
| 73, 106 | Red digits; printer's front | In `screens`; drawn |
| **88** | **The person's face** | **Never opened** |
| 93 | Scrap of a keyboard | Colour only |
| **102** | **Ramp cameras** | Replace: `cameras` |
| 107 | Weather radar | Replace: `weather` |
| 108 | Taxi plan with a maker's name | Replace: `taxi` |
| 117 | Clipboard's wood | `#8A6A44` |
| **119** | **A duty log with names** | **Never opened;** `desk` |
| 120, 121 | Video map | Replace: `radar` drawn |
| 126 | Radar with flights | Replace: `radar` |
| 167 | Clearance list with flights | Replace: `clearance` |
| 171; 172 | Traffic map; arrival list with flights | Replace: `flow`; `list` |

The kept list is **23** and no other. Every picture was looked at as a thumbnail, twenty-two of them large. No password was found.

- `cab-names.txt` gets the hashes of the makers' names on pictures 23, 34, 35, 50, 90, 92, 104 and 108 and of the names on picture 119. The orchestrator lays it.

## What the script draws

The rules of Oakland's brief hold: brightness lies in the picture, **no channel passes `#A8A8A4`,** capitals from strokes, a bar where a letter would be under 6 px high. **Runways everywhere are the four of the table above,** taken from `src-tauri/resources/runways.csv` and written into `cab.py` as numbers, north up.

| Image, px | Content |
|---|---|
| `radar` 1024 by 1024 | Lines `#5E9A8C`, 3 px, on `#0A1420`, from "Radar map" below. Six targets as Oakland's, without callsigns |
| `surface` 1024 by 1024 | Ground `#2E3236`. Everything from the tower, 4,600 m across, the tower at 0.42, 0.55: four runways as black bars 14 px wide with a grey rim, water `#24405C` in the north-east half beyond the lines from 19L to 28R and round the ends, terminals as blocks `#4A4F54` at the places in the manifest. Eight targets of 8 px, `#A8A8A4` |
| `taxi` 1024 by 512 | The same map in `#3A3E42` on `#0C0D0E`, turned so that the 28s lie level, runways `#6A6E70`, taxiways 6 px wide on both sides of each pair. A column at the left edge with four fields `#3C9A44`, `#3C64A0`, `#A89A30`, `#A0522D` |
| `info` 1024 by 1024 | `draw_info` with "SAN FRANCISCO ATCT", 18 letters, narrowed to fit |
| `lights` 1024 by 512 | Left half `draw_lights` with the four runways. Right half the taxiways as `#3C9A44` lines on `#12303A`. The two monitors need two images of 512 by 512 |
| `flow` 512 by 512 | As Los Angeles', its coast from 0.18, 0.05 by 0.10, 0.45 to 0.32, 0.95 |
| `weather` 512 by 512 | As Los Angeles' |
| `wind` 512 by 512 | On `#0C0F0E`: a ring at the right top with a needle on 280, "280", "12", "30.02", two rows of bars |
| `cameras` 1024 by 512 | Los Angeles' empty apron four times, from four sides. No aircraft, no number |
| `list` 512 by 512 | On `#08090A` five upright thin lines, along each 14 short bars in `#8A6A3A` and `#4A6A8A`. No letters |
| `clearance`, `desk`, 512 by 512 each | `draw_clearance`, `draw_desk` |
| `screens` 512 by 512 | Voice panel, clock "12:00:00" in red `#A82A22`, wind shear in the same red on `#120606`: "19L", "19R", "10L", "10R" under each other, each with "280 12"; printer's and telephone's window |
| `pictures` 1024 by 1024, its lower half empty | The kept photo, `radar keys`, `paper plan`, `paper table`; 6 px of its own edge round each |
| `carpet` 512, 1.0 m | As Oakland's, in `#1C2228`, `#28303A`, `#38424E` |
| `granite` 256, 0.5 m | `#5E6164` with flecks of 1 to 3 mm, 5 L\* up and down. In the material `laminate` |
| `ceiling` 256, 0.61 m | Dark tiles with a pale grid 0.012 m wide in `#6A6E72`, as the photo shows (P); else as Oakland's |

Eighteen images with the second of `lights`. No `wood`.

**Radar map,** in parts of the picture from the left and the top, read off picture 121 by eye, good to about 0.04. Leave out all of its letters:

- A half ring round 0.45, 0.45, its radius 0.40 of the picture's height, round on the screen, from the way to 0.05, 0.63 over the top to that to 0.80, 0.42.
- A coast line: 0.24, 0.10; 0.17, 0.28; 0.24, 0.42; 0.34, 0.53; 0.52, 0.60; 0.70, 0.75.
- Two parallel dashed courses from 0.05, 0.40 to 0.95, 0.88, 0.05 apart. The four runways as short strokes at 0.36, 0.55.
- A polygon: 0.62, 0.30; 0.88, 0.42; 0.96, 0.62; 0.86, 0.90; 0.55, 0.84; 0.35, 0.72. A line from 0.72, 0.05 to 0.98, 0.28.
- Small rings at 0.23, 0.05; 0.95, 0.15; 0.07, 0.80; 0.90, 0.94.

**Places in `pictures`,** left, top, wide, high (C): surface keys 6, 6, 448, 258; radar keys 466, 6, 512, 480; paper plan 6, 276, 222, 148; paper table 240, 276, 96, 68. **Places in `screens`** are Los Angeles', without its wind display and visual range.

# Materials and light

Thirty-four materials, all opaque, single-sided, metallic 0, reflection 1: `cab_plain`, `cab_metal`, `pictures`, `carpet`, `laminate`, `ceiling`, `screens`, with the roughness of Oakland's table, and the twenty-seven monitors.

**This is the darkest of the six cabs.** Three quarters of what one sees is nearly black in his file, and the photos show a black room with grey desk tops (P). It stays dark, but black is lifted, so that edges read.

| His paint | Seen area (D) | Ours (C) |
|---|---|---|
| `#0C0C0C` lining, consoles, column, uprights, desk edges, fronts | 230 m² | `#393C40`; column and uprights `#333639` |
| `#3C3C3C` louvres, voice panels, arms | 28 m² | `#4A4D50` |
| `#242424`, `#000000` lamps, chairs' backs, keys | 20 m² | `#232426`; chairs' seats and backs `#3A3D40` |
| `#182424`, `#242430`, `#181824` carpet, stair | 26 m² | `carpet`; the stair's treads `#17191B`, their edges `#A8903A` |
| `#485448`, `#606060` chairs' arms, housings | 7 m² | `#54575A` |
| Granite: desk tops, counter, parapets' caps | about 11 m² | `granite` |
| `#B4B4B4`, `#A8A8A8` the ledge's edge, the louvres' lower rims and the room's other pale metal | 3 m² with the next row | `#7C7F82`, plain: as `cab_metal` it glares in the sun |
| The same greys on foot rings, sink, microwave and tracks | | `cab_metal` |
| `#FCFCE4` copier, papers, white keyboards | 1.3 m² | `#AAA18F`; papers `#A9AAA8`, the lightest paint of the room |
| Red: telephone, jack plates, strip holders, alarm | 0.5 m² | `#A5292B`, as DN's cab has it |
| New shelf | | `#36393B` |
| Any other colour | under 1 m² each | Same hue; C\* at most 40, for which the reds are the exception, L\* from 16 to 69, a colour to 58 |

- Corner shading as Oakland's: reaching 0.6 m, spread from 0.60 to 1.0, in the vertex colour.
- **What glows:** the monitors and `screens`, by day and by night. Lamps are off.

**In the app,** medians over a patch, at noon and at night with darkening on. Oakland's ranges but for the rows marked:

| Surface | Noon, L\* | Night, L\* |
|---|---|---|
| Desk tops | 28 to 46 | 4 to 13 |
| Consoles, lining, column (C: worked out from Oakland's row by the ratio of the paints in linear light) | 9 to 24 | 1 to 5 |
| Shelf (C: the sun lays a sheen on its south side) | 18 to 52 | 1 to 5 |
| The ledge's edge and the louvres' lower rims (C) | under 60, and at least 8 lighter than the lining beside them | no range |
| Carpet | 12 to 26 | 2 to 8 |
| Stair walls (C: dark here) | 9 to 24 | 1 to 5 |
| Ceiling | 8 to 22 | 2 to 8 |
| Lightest part of any screen | 60 to 70 | 60 to 70 |

- At noon the desk tops are at least 12 L\* lighter than the consoles round them, and a chair before the lining still shows its outline.
- By day the sunlit ground outside is at least 15 L\* lighter than the consoles. At night no neutral surface passes C\* 8.

# Seen from outside

Oakland's section holds. Here in particular: **the shelf is what one sees first,** a dark ring a metre wide, so it is plain and closed. Through the clear glass one sees the column and, from the landside, the uprights. All housings are closed behind and carry no maker's plate. Shelf and closing strip meet our glass within 0.03 m.

# Building and judging

San Jose's section holds, with `.tmp/routed/ksfo-cab` as the folder, and the memory limit of 6 GB of Los Angeles' brief: no table of all distances, no ray from every corner to every face.

The stills draw `tower.glb` with the cab at height 61.43, 5.6 m along the tower's axis and turned as "Place" says.

## Stills

Day is noon, sun on bearing 180 at 50 degrees; "low" is bearing 255 at 6 degrees; night has only the screens. **E** is the eye, -0.543, -2.132, 1.57.

| Still | Camera, in cab coordinates | Judged on |
|---|---|---|
| **1. As the app opens,** day, low, night | E; bearing 118, 4 down; 60 wide, 16 by 9 | 1L/19R free along its length, two joints, shelf |
| **1b. The 28s,** day, night | E; bearing 28, 4 down | 10R/28L and 10L/28R free |
| **1c. Crossing of the runways,** day | E; bearing 70, 4 down | Both thresholds in the east free, joints on 63 and 87 |
| **1d. Back to the column,** day, night | E; bearing 250, 6 down; 75 wide | Column plain, screens on it, nothing torn |
| **2. At the desk,** day, night | E; bearing 70, 27 down | Desk top, keys, the chair beside the eye |
| 3. Full turn | E; 12 stills every 30 degrees from 10, 12 down, 62 wide | No hole, torn piece, back paint or name |
| 4. Straight down and around | E; bearings 0, 90, 180, 270, 50 down, 80 wide | Carpet, plinth, chair, louvres |
| 5. Up | E; bearings 70 and 250, 32 up, 80 wide | Ceiling grid, strip, lamps on tracks, column's head |
| 6. Chair, close | Eye 0.75, -1.45, 1.26; aimed at 1.945, -1.959, 0.5; 55 wide | Foot ring round, post whole |
| 7. North desk | Eye 1.30, -2.10, 1.57; aimed at 2.30, -3.25, 0.90; 75 wide | Radar, surface screen, knob unit, jack box |
| 8. East corner | Eye -1.50, -2.10, 1.57; aimed at -2.60, -2.95, 0.85; 75 wide | Slits on 80.5 and 125.5 closed, wind shear box |
| 9. Kitchen | Eye 1.70, 0.95, 1.67; aimed at 2.45, 2.25, 1.05; 80 wide | Sink, coffee machine, microwave, radio, third upright |
| 9b. Stair | Eye -0.40, 2.10, 1.67; aimed at 1.20, 3.20, -0.80; 80 wide | Seven treads, floor, no person, no deck of ours |
| 9c. Copier | Eye -0.90, 2.20, 1.67; aimed at -1.10, 3.70, 1.05; 80 wide | Copier plain, unlit screen on its foot |
| 10. Column from the north | Eye 1.60, -2.00, 1.57; aimed at 0.45, -0.45, 1.30; 75 wide | Information screen, large plan, telephones |
| 10b. Column from the south | Eye -2.60, 0.60, 1.57; aimed at -1.00, 0.15, 1.25; 75 wide | Desk screen on its foot, lights, clipboard |
| 11. From outside, day and night | From 40 m on bearings 20, 110, 200, 290 at the eye's height, and on 118 from 300 m, 50 m over ground | Shelf, column, sill and head tight |
| 12. Plan | Straight down from Z 2.7, 11 m wide, ceiling hidden | Every group in its place |
| 13. The sheets | `pictures`, `screens` and the monitor images, full size | No name, real paper, callsign or mark |

**For the owner, from the app:** 1 by day and night, 1b, 1d, 2 by day, and 11 from 40 m.

## Gates: the build fails without them

On the GLB read back from disk. The numbers are Oakland's.

1. At most 145,000 triangles and 8.5 MB; at most 34 materials and 18 images; no side over 1024 px.
2. Every material single-sided, opaque, metallic 0; no required extension; no normal map.
3. Each group at or under its budget, reserve named where it was spent.
4. No face under 1e-9 square metres, no corner normal turned against its face, no equal face stored twice.
5. **Winding:** a ray straight down from the eye meets `carpet` at Z 0 within 0.005; one straight up from it meets `ceiling` at Z 3.42; one level from -0.543, -2.132, 2.60 toward bearing 250 meets `cab_plain`, the column, 1.41 m away within 0.03.
6. **Closed downward:** from the eye, rays every degree round and every degree from 13 to 89 down all hit the cab; from 0.96, -2.13; -2.04, -2.13 and -2.30, 1.50 at the eye's height, from 25 to 89 down.
7. **Free outward:** from the eye, on bearings 292 to 360 and 0 to 213, rays from 4.5 down to 9.5 up hit nothing of the cab.
8. **Closed upward:** from the eye, rays from 24 to 89 up all hit ceiling, strip, tracks, lamps, column, uprights or the screens on the column, none of them under Z 1.60.
9. Inside our tower: the limits under "Refitting"; the shelf's outer edge a 5.308 at Z 0.89 within 0.005; ceiling 3.42 within 0.005; nothing over 3.45.
10. Sight: the lowest free ray from the eye lies 10.1 degrees down on bearing 13, 12.15 on 58, 11.55 on 103 and 8.7 on 148, each within 0.15.
11. **Monitors:** exactly the twenty-seven names, each one mesh with one material of its name used nowhere else; place, size, texture and rays as at Oakland; no ray from the eye to `monitor_102_radar` meets anything else.
12. Light only in `monitor_*` and `screens`, factor 1; no pixel over `#A8A8A4` in any channel.
13. Four chairs, 19 lamps, five radar keyboards, six surface keyboards, two white ones, 12 voice panels, 11 knob units, eight jack boxes, two printers, each within 0.02 m of its place.
14. Vertex shading between 0.60 and 1.0.
15. **Pictures:** the kept list is 23 and no other; 88 and 119 are in neither list, of those kept and of those read for their colour.
16. No person's or maker's name in the text of the GLB, both scripts, the shared `cab_*.py` and `manifest.json`.
17. `manifest.json` after all other KSFO scripts install, in any order: `cab` right after `tower`; the entry above; the author; version 1.1.0; the camera above; the other GLBs byte for byte the same. `check_scenery.py --strict scenery/KSFO` passes.
18. **Six gates are proved by breaking them:** leave out the swap of the winding (5 must fail); leave out one of the shelf's 24 sides (6); give one monitor its neighbour's material (11); leave out a lamp (13); open one picture more, never 88 or 119, which `cab_cut.py` refuses (15); in the test alone, add a joint on bearing 328.5 from the eye, where the threshold of 10R lies (25).
23. **Runways free:** rays from the eye to points every 20 m on each middle line, at ground level. The cab hides none of the 588 that `gate_runways` asks; with the tower's joints at most six.
25. **No joint covers a threshold:** from the eye, each of the eight thresholds stands at least 0.5 degrees beside the middle of the nearest joint. Today the least is 0.79, at 10R. The gate reads the joints out of `tower.glb`.

26. **One value in several scripts:** the eye, shelf, ceiling, strip and stair's floor in `cab.py` and `cab_cut.py`, the eye, the cab's axis and the place of its entry against `tower.py`, and the tower's dark lid over Z 3.45 and out past a 6.45.
27. **Looking up with the tower round the cab:** from the eye, every ray from 24 to 89 up meets the cab before the tower.

Gates 19 to 22 and 24 belong to the other cabs.

**No gate reads letters made of triangles.** Look at every device from half a metre: backs of the radars, voice panels, copier, coffee machine, microwave, information screens, printers and both telephones first.

## Stages

Each run ends with a build that passes its gates and a note of what is open. About 100 calls each at most.

| Run | Build | Judged on |
|---|---|---|
| **1. Tower, shared code and cut** | `tower.py` with joints, second glass, eye; "Still missing in common"; `cab_cut.py` with "Paint out of a picture" | The landed cabs' GLBs byte for byte the same; the tower's own measures and its stills 7 and 20; the plan of the cut |
| **2. Room** | `cab.py` with room, column, uprights, stair, shelf, ceiling, plain paints, chairs, kitchen, all that is kept | Stills 1 to 6, 8, 9, 9b, 11, 12; gates 2, 4 to 10, 23, 25 |
| **3. Rebuild** | Housings, arms, the 27 monitors, voice panels, knob units, jack boxes, keyboards, lamps, copier, small things, feet, letters out, budgets | Stills 1 to 1d, 3, 5, 7 to 10b; gates 1, 3, 11, 13 |
| **4. Pictures and paint** | The kept photo, all drawn images, materials, shading, light | Stills 1 to 2, 7 to 10b, 13; gates 12, 14 to 16 |
| **5. Install and look** | Manifest, `CREDITS.md`, proofs by breaking, stills in the app, lessons in `docs/modelling/ksfo.md` | Stills in the app; gates 17, 18; the table of L\* |

### Shared functions this cab uses

- **`cab_source.py`:** `Source`, `Lookout`, `place`, `pieces`, `cut_plane`, `our_tower`, `seen_from_anywhere`, `seen_alone`, `two_sided`, `seat_and_back`, `outer_bowl`, `write_photos` without a radar map. `our_tower` was run with these 24 sides for this brief.
- **`cab_devices.py`:** `build_chairs`, `chair_collars`, `framed`, `voice_core`, `small_screen`, `build_radar_keyboards` (called twice, once for each side of the ball), `build_flight_keyboard`, `panel`, `build_printer`, `build_lamps`, `build_microwave`, `foot_of`, `block_under`, `lowered`, `key`. Not `radar_monitor`, `build_office_monitors`, `build_radar_panel`, `build_radio` and `build_keyboards_and_mice`.
- **`cab_parts.py`:** `Frame` with 24 sides, `on_ring`, `half_widths`, `halved`, `build_carpet`, `ceiling_and_strip`, `plates_round`, `shared_parts`, `pegs`, and the rest of the building kit.
- **`cab_screens.py`:** `draw_radar`, `draw_info`, `draw_lights`, `draw_clearance`, `draw_desk`, `draw_screens`, `draw_tiles`, `draw_pictures`, `build_monitor`, and `Sheet` for the rest.
- **`cab_gates.py` and `cab_glass.py`** whole.

The shared code has been proved with five, eight and twelve sides. Stage 1 holds `half_widths` and `gate_place` with 24 against a ring 0.01 m inside and one 0.03 m outside.

### Still missing in common

Points 1 to 8 stand in `common/` since stage 1, as [the airport's page](../ksfo.md#what-common-got-for-it) says; point 9 is for stage 3.

1. **An eye beside the axis.** `Frame` holds the eye's height only, and `gate_closed`, `gate_sight`, `before_the_eye`, `from_eye`, `seen` and `Lookout` with `seen_from_anywhere` all look from 0, 0. Give `Frame` and `Lookout` the eye's X and Y; the landed cabs pass 0, 0.
2. **`Openings` by bearing:** the free part of gate 7 is a range of bearings here, and gate 6 asks from given places, not from 1.5 m along X and Y.
3. **`Lookout` without the grid's middle,** which lies in the column.
4. **A ring between two outlines:** `sill_ring` takes one frame for both edges. The shelf has eight sides inside and 24 outside.
5. **The paint out of a picture,** with the list of the pictures read for it, and gate 15 for both lists.
6. **Gate 23,** the runways' lines, new with Los Angeles; here from the eye's place.
7. **Gate 25,** the joints beside the thresholds.
8. **`draw_screens` without a wind photo.** It asks for one now.
9. The flat surface keyboard with its ball pad, new with Los Angeles.

**`CREDITS.md`,** beside Oakland's section: `scenery/KSFO/cab.glb`; "Tower cab by DN, used and changed with the author's permission"; changed by TowerCab 3D: cut from 1,097,619 triangles, fitted into the measured tower, screens and signs redrawn; recreated by `scripts/scenery/ksfo/cab.py` from the author's file, which is not published.

# In the app

- The six points in Oakland's brief, "What the app is taken to do", hold. The camera counts as inside by the cab's bounding sphere, so 2.2 m beside the axis changes nothing there.
- **Look at the far side in rain and snow.** The app's dry circle has a radius of 7 m and stands round the middle of the cab that is drawn; 14 wet stills on bearings 70 to 285, in heavy rain and moderate snow, show nothing inside our glass. From the new eye our glass is up to 7.9 m away at eye height, on bearings 214 to 291: look there that no drop, streak or bead stands inside it.
- Check with terrain flattening on and off that the eye stands 63.0 m over the model's origin, and the cab with it.
- Look along all four runways and at the threshold of 10R beside its joint.
- Turn round once, slowly: the column is 1.3 m from the eye, and nothing of it may be cut off by the camera.
- Measure the frame time in the cab against Oakland's: 34 materials where Oakland's has 22.
- Take the L\* of "Materials and light" from the app, never from Blender.

# Chosen here

No source settles these. Each can be changed without touching the rest.

1. **The ring round his room becomes a plain shelf at sill height,** 1.1 m deep in the middle of a side. His consoles stay.
2. Turn 325.7: from the package's heading, the runways and the stair, not confirmed by DN.
3. **The three uprights on bearings 204, 248 and 304 stay** and end in the new ceiling.
4. The ceiling at Z 3.42, 0.25 lower than his, with the closing strip; lamps and tracks lowered by 0.24.
5. The joints as flat strips inside the glass, in the tower's `dark_gap`, seen from both sides.
6. Shades, their rolls and the frames' lower bars go. The real cab has such blue shades, but drawn they hide the runways.
7. The sign on the screen on bearing 13 and the aerial photo on the column go.
8. The portable radio, the copier and the binoculars stay, plain.
9. The three unlit screens stay unlit and are no monitors.
10. **Twenty-seven screens count as monitors;** "wind" and "list" are new kinds.
11. All budgets by group and the reserve; the aim of 100,000.
12. All screens redrawn; of his photos only the surface keyboard stays.
13. **The room stays dark:** consoles `#393C40`, column `#333639`, shelf `#36393B`, and the L\* ranges for them. The ceiling's pale grid is from the photo.
14. A triangle counts as plain up to a spread of 12 counts.
15. The ball on the right of the radar keyboards under the desks.
16. Coffee machine and microwave taken as Oakland's, by look.
17. The slits in the lining closed by strips; the stair closed at Z -2.20.
18. Version 1.1.0, while it is not public.
19. The side of each picture in its sheet, and the radar map's lines, read by eye.
20. The limits of gates 7, 10, 23 and 25.
