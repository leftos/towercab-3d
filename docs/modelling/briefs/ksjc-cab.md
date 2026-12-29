# Brief: KSJC tower cab

Issue TC3D-746 (Bring in DN's tower cab for KSJC), part of TC3D-715 (Bring in DN's tower cabs for KSFO, KSJC, KSMF, KLAX and KMRY). The inside of San Jose's tower cab: DN's textured original, cut to a budget and fitted into our measured tower. It is the second cab, after [Oakland's](koak-cab.md).

Read first: [the way a cab is brought in](../README.md#bringing-in-another-authors-tower-cab), [what Oakland's taught](../koak.md#tower-cab), the [look guide](../../scenery-art-direction.md), and the [record of the owner's choices](../../plans/canvases/tc3d-716-tower-cab/README.md). Where this brief differs from them, this brief wins. What it does not repeat from Oakland's brief is named by its section there and holds here.

- **Basis letters:** **D** is measured on DN's file for this brief, **T** is taken from `scripts/scenery/ksjc/tower.py`, **W** is worked out from the two, **C** is chosen here and listed under "Chosen here". A number without a letter in a table has that of its column or row.
- **This model is an interior.** No interiors, no photographs, at most 12 materials and at most 6 images do not hold for it. The rest of the look guide does: single-sided, opaque, no company names.
- **The credit is "Tower cab by DN"** in every file, comment and picture. DN's full name is written nowhere.

| | |
|---|---|
| Scripts | `scripts/scenery/ksjc/cab_cut.py` (reads DN's file) and `scripts/scenery/ksjc/cab.py` (builds, measures, stills, installs) |
| Output in `scenery/KSJC/` | `cab.glb`, `role: cab` |
| Source | `sjc-atct.glb` in the folder `derived` that the issue names: 42,159,188 bytes, SHA-256 `9403c4c31a6cdbd254e8674f0bf79e778f84fffe2e6995d420a35de3350f6132` |
| Origin | On the tower's axis, at the top of the carpet |
| Triangles, size | Aim 91,000, limit 145,000 (ruled); aim 6 MB, limit 8.5 MB |
| Pieces meant to float free | None. The 12 lamps end in their rails, the light gun hangs on a cord |

**The source is untrusted and stays outside the repo.** `cab_cut.py` takes its path as an argument, stops when the SHA-256 differs, and reads it with `common/cab_source.py`, by `python -I`. `cab.py` never opens it. Neither it nor a picture cut from it is committed; only the finished sheets in the GLB are.

# The six findings that shape the work

1. **Every face is wound the wrong way round,** as in Oakland's file (D). The carpet's photo faces down and the ceiling's faces up. Swap two corners of every triangle and drop the stored normals. Writing then reads right, so the room is not mirrored.
2. **Nearly every face is stored twice, back to back** (D): 285,125 faces lie there twice, 66,078 once and about 7,900 more often. The moire patch in the preview comes from that. No face is under 1e-9 square metres.
3. **The room is San Jose's own, not a copy of Oakland's** (D). It has eight sides, long and short in turn as our tower has, sloped consoles under four windows, a supervisor's desk before the stair, and "SAN JOSE ATCT" on its information screens. Only the devices repeat: see "Used again from Oakland".
4. **DN's cab is 0.72 m too small all round** (W). His glass foot stands 3.18 m from the axis in the middle of a long side and ours 3.90; on a short side 3.80 and 4.33. A shelf fills the ring between.
5. **His windows end 0.80 m over ours** (D, T): glass from 0.93 to 4.20 m over the carpet, ours from 0.90 to 3.40. His ceiling, at 4.27, would stand in our roof. It is built anew at 3.60.
6. **Of 686,149 triangles about 175,000 show from the room or from outside,** 47,000 of them from the eye (D). Three chairs, one keyboard, twelve lamps, three office monitors and one telephone hold two thirds of the file.

# Place

**Cab coordinates,** used for every number here and equal to the model's own in Blender, in metres:

- X = source x + 5.744; Y = -(source z - 3.262); Z = source y. Z 0 is the carpet (D). The axis is the middle of his eight panes, true to 1 mm.
- In `cab_cut.py` that is `ORIGIN = -5.744, 3.262, 0.0` and `AXIS_BEARING = 4.0`.
- The compass bearing of a point is 4.0 - atan2(Y, X). +X looks to 4, -Y to 94, -X to 184, +Y to 274.
- **a** is the distance from the axis square to a long side, on bearings 4, 94, 184 and 274. **b** is the same to a short side, on 49, 139, 229 and 319. On our tower b is a + 0.43 on every level (T).

```json
{
  "id": "cab",
  "role": "cab",
  "author": "DN",
  "modelFile": "cab.glb",
  "scale": 1,
  "position": { "lat": 37.35967, "lon": -121.931657, "height": 24.0, "rotation": 4.0 }
}
```

- The entry has no `replaces`. `cameraPosition` stays as it is: height 21.5, `heightAboveGround` 25.76, heading 336.6.
- **The eye stays at 25.76 m** (T): 1.76 over the carpet, as at Oakland, and 0.86 over the glass foot. Nothing measured speaks against it.
- **The carpet at 24.00 m** (C) puts his sill 0.03 m from ours. The published 23.88 m, which the [dossier](../dossiers/ksjc.md#eye-height) reads as the floor, would leave 0.15 m.
- **Version 1.3.0** (C). 1.1.0 is published. The manifest stands at 1.2.0 with the hangars, Terminal A and the garage, which are not. The cab gets a number of its own, as at Oakland, so that it stays right if 1.2.0 is published first. `author` becomes "TowerCab 3D. Tower cab by DN".

| Level | Above ground | Z | Basis |
|---|---|---|---|
| Lowest stair tread | 22.86 | -1.14 | D |
| Walkway deck outside | 23.40 | -0.60 | T |
| Carpet | 24.00 | 0 | C |
| Trough behind the desk, on which the devices stand | 24.76 | 0.76 | D |
| **Our glass foot,** a 3.90 | 24.90 | 0.90 | T |
| Desk top | 24.91 | 0.91 | D |
| **New sill,** top | 24.92 | 0.92 | C |
| Stair parapets | 25.10 to 25.19 | 1.10 to 1.19 | D |
| Top of the sloped consoles | 25.22 | 1.22 | D |
| Highest monitor | 25.40 | 1.40 | D |
| **The eye** | 25.76 | 1.76 | T |
| **Our glass head,** a 4.50 | 27.40 | 3.40 | T |
| **New ceiling,** underside | 27.60 | 3.60 | C |
| Edge of our tower's own dark ceiling, a 3.99 | 27.80 | 3.80 | T |
| DN's window head and ceiling, which go | 28.20, 28.27 | 4.20, 4.27 | D |

## Turn

His sides lie within 0.35 degrees of right angles to X and Y (D). Both cabs repeat every 90 degrees, so four turns fit our posts equally well and the posts cannot decide.

| +X looks to | Radar monitors, of 5, that stand toward the runways (bearings 329 to 127) | Voice panels, of 9 | The stair stands toward |
|---|---|---|---|
| **4** | **4** | **6** | 184, away from the runways |
| 94 | 1 | 2 | 274 |
| 184 | 0 | 2 | 4, along the field |
| 274 | 3 | 6 | 94, before the ends of runways 30L and 30R |

- **Built with +X on 4** (C). The package's own heading, 94.2, less 90 gives 4.2, by the reading the survey made on Oakland's. There it was 17 degrees off the posts, so it is a hint and no proof.
- Kitchen counter, coffee machine and microwave then look west, away from the runways, as one would lay them out.

**DN's posts against ours** (W), all of which are replaced by ours:

| Post | His bearing, from the axis | Ours | Apart, at the glass foot | At Z 3.40 |
|---|---|---|---|---|
| Eight corners | 34.5 degrees to either side of a long side's middle | 29.7 degrees | 4.8 degrees, 0.72 m | 4.6 degrees, 0.74 m |
| Middle of the long sides on 4, 94, 184, 274 | 0.05, 0.07, 0.05, 0.06 m off the middle | in the middle | 1.3 degrees at most, 0.72 m | 1.1 degrees |
## Our tower from inside

- **Posts: they show already.** Eight corner bars 0.15 m wide and four middle bars 0.12 m wide run from under the walkway's deck past the glass to the ceiling's edge (T), and nothing of the cab stands before them but the sill they stand in.
- **Header: only its lower edge shows.** The fascia is not drawn from inside, so between the glass head, 20 degrees up, and the edge of our dark ceiling, 27 degrees up, one sees the sky. The cab's closing strip fills that.
- **`tower.py` needs one thing:** `set_panes_apart` on its finished GLB and `measure_panes(report, whole, 32, 13)` (32 faces of the panes, D; 12 materials now), with every other measure on `without_clear_panes(whole)`. Its material is named `cab_glass` already. No post, eye or camera changes.

## What the controller sees from 25.76 m

The camera opens on bearing 336.6. Bearings and distances come from `src-tauri/resources/runways.csv`, angles below the horizon are W, over level ground at the tower's height.

| Direction | What | Distance | Angle |
|---|---|---|---|
| 329.5 | Runway 12R, west end | 1,807 m | 0.8 |
| 336.5 | Runway 12L, west end | 1,855 m | 0.8 |
| 48.7 | Runway 12R/30L at its nearest, near edge | 317 m | 4.6 |
| 48.7 | Runway 12L/30R at its nearest | 568 m | 2.6 |
| 119.0 | Runway 30R, east end | 1,687 m | 0.9 |
| 126.5 | Runway 30L, east end | 1,616 m | 0.9 |
| 47.3 | Old runway 11/29, closed, at its nearest | 122 m | 11.9 |
| 36.8 | Terminal B | 840 m | 1.8 |
| 308 | Signature hangars, nearest corner | 130 m | 11.2 |

- **Sight ends at the new sill** (W): 12.2 degrees down in the middle of a long side, 11.0 on a short one, 10.6 at a corner. That is 119, 133 and 138 m away. The walkway's rail, 14.1 down, and its deck lie hidden under it.
- **No device rises higher than 6.7 degrees below the horizon** (D): the radar monitor on bearing 44. The others rise to 7.8 to 8.5 on bearings 0 to 10 and 75 to 150, the copier to 8.2 on 315, the two office monitors on the west side to 8.6 and 9.4.
- **Both runways are clear of the desks along their whole length.** The monitors hide ground nearer than 170 to 220 m. Of the closed runway they hide its nearest part behind bearings 20 to 110; between the devices it shows.
- A picture at the default pitch, 60 degrees wide on a 16 by 9 screen, reaches from 14 degrees up to 22 down: windows, sill, devices, desk tops. Chairs and carpet come in from 27 degrees down.
- The nearest monitor, on the supervisor's desk, is 2.1 m away, the radars 2.7 to 3.2 m. One metre at 3 m covers 550 pixels.

# What goes and what stays

## Goes

| Part | How to find it (D) |
|---|---|
| Posts, frames, roof, roof gear, antennas, railing ring | Materials `__AUTO_` (picture 0), `_0136_Charcoal` and `material`, whole. None of the three occurs in the room |
| Panes and the blue wall under them | Material `FORMICA_BLUEA`, whole. `FORMICA_BLUEAx` is the skirting of the stair and stays |
| Window shades and their rods, twelve | `_0103_Blue`, and all else over Z 3.84 but lamps and rails |
| Wall clock on the post on bearing 240 | Picture 101, Z 3.59 to 4.03 |
| Ceiling | `PBR0216_10_DOWNLOAD600`; built anew |
| Outer edge of the trough | Everything with a over 3.18 and b over 3.60; what crosses is cut there, inside the new sill |
| Back paint of the room, an installation drawing | Material `SJC`, picture 480: it lies back to back with the carpet, the desks and the trough. The four faces that show are painted: see "Pictures" |
| Clear glass | Every material with alpha under 1. The coffee machine's jar, the telephone's dial and the lenses of the lamps are built opaque |
| Letters made of triangles | Below |

**Letters made of triangles** (D), single flat pieces under 0.06 by 0.03 m and 0.6 mm thick, 36,925 triangles in all:

| Where | Material | Do |
|---|---|---|
| Print on the knob panels, consoles and voice panels | `__0137_Black_2` | Out: 22,088 triangles. The knob panels are built anew |
| Print on switches and labels on bearings 55 to 60 | `Color_A01` | Out; the row of six switches keeps a plain white plate |
| The safe and the backs of the binders, bearings 310 to 330 | `hub_spotlite`, `__0137_Black_2`, `__LightGray_` | Out: maker's name and titles |
| Coffee machine, microwave, thermostat, jack panels | `Color_001`, `METAL_CORROGATED_SHINY_175`, `material_1`, `__Color_007_1` | Out; both machines and the thermostat get plain fronts |

## Stays, and what it may cost

"Seen" counts what shows from 64 places in the room or from 36 outside, the back paint included where it wins a pixel. The budget is a limit for each row. **15,000 more are a reserve,** first for the consoles, then for the chairs.

| Group | Box in X; Y; Z | Stored | Seen | Budget | How |
|---|---|---|---|---|---|
| **Chairs, 3** | Table below | 123,084 | 41,065 | 27,900 | Oakland's chair, 9,300 each |
| **Consoles** with their panels, wind displays, clocks | See "Consoles" | 57,863 | 25,318 | 18,000 | Keep the cases; panels anew |
| Voice panels, 9 | In "Small screens" | 22,041 | 7,786 | 1,800 | Rebuild one, place nine |
| Radar monitors, 4 | 2.50 to 3.00; -0.17 to 0.36; 0.86 to 1.40, then -0.47 to 0.07; -3.03 to -2.64, then 0.43 to 0.96, the same, then 2.17 to 2.81; -2.33 to -1.78 | 8,590 | 3,131 | 3,000 | Oakland's deep radar monitor |
| Office monitors, 3 | -0.80 to -0.35; 2.56 to 2.76, then -2.71 to -2.46; -1.83 to -1.54, then 1.23 to 1.55; 2.56 to 2.79; all 0.91 to 1.30 | 89,752 | 8,257 | 2,700 | Oakland's |
| Other flat screens, 5 | Two information monitors, clearance, lights, and the flat radar on bearing 137 | 702 | 312 | 900 | Keep, close their backs |
| Radar keyboards, 3 | -0.44 to -0.05; -2.54 to -2.30, then 0.54 to 0.92, the same, then 2.33 to 2.57; -0.30 to 0.08; all 0.91 to 0.98 | 20,398 | 5,373 | 3,150 | Oakland's, keys in San Jose's colours |
| Flight data keyboard on its tray | -2.47 to -2.05; -1.34 to -0.77; 0.75 to 0.84 | 88,732 | 17,738 | 1,300 | Oakland's keys, his tray |
| Red telephone | 1.69 to 1.96; 2.38 to 2.65; 0.91 to 1.04 | 52,300 | 9,573 | 4,000 | Cut |
| Coffee machine | -2.35 to -2.10; 2.31 to 2.50; 0.91 to 1.19 | 36,346 | 3,977 | 2,500 | Cut |
| Microwave under the counter | -1.65 to -1.10; 2.69 to 3.02; 0.51 to 0.82 | 7,832 | 1,458 | 300 | Rebuild with sharp edges |
| Copier | 1.96 to 2.39; 2.05 to 2.46; 0.92 to 1.29 | 1,448 | 581 | 600 | Keep |
| Computer keyboard and mouse | -0.80 to -0.32; 2.55 to 2.70; 0.91 to 0.94 | 3,157 | 732 | 600 | Cut |
| Knob units, 2 | 2.30 to 2.62; 1.88 to 2.17; 0.91 to 1.04, then 2.75 to 2.91; -1.87 to -1.52; 0.76 to 0.89 | 10,552 | 5,127 | 2,400 | Oakland's knob panel on his boxes |
| Orange emergency radio | 2.57 to 2.86; -0.40 to -0.14; 0.87 to 1.03 | 1,642 | 795 | 500 | Oakland's |
| Strip printer, strip holder | 2.56 to 2.80; 1.33 to 1.51; 0.92 to 1.12, then 2.83 to 3.04; 1.34 to 1.42; 0.92 to 1.20 | 880 | 690 | 500 | Oakland's printer; keep the holder |
| Time stamp | 1.88 to 2.07; -2.17 to -1.98; 0.91 to 1.05 | 1,034 | 538 | 540 | Keep |
| Thermostat, with the fire alarm on the stair's wall | The alarm -1.72 to -1.64; 0.78 to 0.80; 0.96 to 1.07, the thermostat under the supervisor's desk -1.48 to -1.44; 0.60 to 0.77; 0.71 to 0.83 | 7,342 | 1,686 | 60 | Rebuild both as boxes; the figures are the alarm's |
| Extinguisher | -2.06 to -1.92; -0.51 to -0.41; 0.52 to 0.83 | 3,636 | 1,724 | 900 | Oakland's cut |
| Binders and safe | 1.75 to 2.68; 1.71 to 2.81; 0.45 to 0.73 | 8,190 | 2,278 | 1,600 | Keep without letters |
| Jack panels under the desk's edge, 8 | In "Consoles" | 1,384 | 612 | 1,600 | Cut one, place eight; four more lie in the room's row |
| Light gun | 0.62 to 0.92; -2.93 to -2.63; 2.92 to 3.33 | 296 | 138 | 150 | Keep, with a cord |
| Cupboards, louvred doors, drawers, computer case | r over 1.49 under Z 0.87, and 2.44 to 2.61; 1.54 to 1.94; 0.91 to 1.20 | 6,843 | 2,647 | 3,000 | Keep; the louvres become a picture |
| **Room:** carpet, desks, trough, fronts, supervisor's desk, stair, parapets | All that is left | 21,518 | 10,409 | 11,000 | Keep; the carpet on a grid of 0.25 m |
| Lamps, 12, on two rails | Table below | 105,422 | 23,516 | 1,500 | Rebuild one of 115, place 12 |
| Ceiling and closing strip | "Refitting" | 13 | | 100 | New |
| New sill | "Refitting" | | | 200 | New |
| Monitors, 12 | "Monitors" | | | 24 | New |

Rows whose box takes in a neighbour's pieces are set apart by the order of the list, as in Oakland's `GROUPS`. The computer keyboard's and the mouse's row counts what lies in its box, some of it also in the row of the office monitors.

**Chairs** (D): the middle of the foot ring and the bearing the sitter faces. Take the second as the master.

| X | Y | Faces |
|---|---|---|
| 0.319 | 1.983 | 147.5 |
| **1.023** | **-0.639** | **27.5** |
| -0.813 | -1.000 | 87.5 |

**Lamps** (D, lowered by 0.67 with the ceiling): the middle of the lens and the way it looks.

| X, Y, Z | Way | | X, Y, Z | Way |
|---|---|---|---|---|
| -1.167, -1.545, 3.360 | -0.009, -0.007, -1.000 | | 0.043, -1.959, 3.360 | -0.015, -0.243, -0.970 |
| -1.106, 0.267, 3.359 | 0.111, 0.057, -0.992 | | 0.962, 0.441, 3.359 | 0.057, -0.111, -0.992 |
| -1.105, -0.655, 3.360 | 0.243, -0.015, -0.970 | | 0.964, -1.958, 3.359 | 0.057, -0.111, -0.992 |
| -0.851, 0.503, 3.360 | -0.007, 0.009, -1.000 | | 1.187, -1.593, 3.360 | -0.009, -0.006, -1.000 |
| -0.848, -1.897, 3.360 | -0.007, 0.009, -1.000 | | 1.249, 0.220, 3.359 | 0.111, 0.057, -0.992 |
| 0.040, 0.440, 3.360 | -0.015, -0.243, -0.970 | | 1.250, -0.702, 3.360 | 0.243, -0.015, -0.970 |

The two rails together make a rectangle from X -1.18 to 1.22 and Y -1.93 to 0.52. They hang at Z 3.571 to 3.589 and get hangers to the ceiling as at Oakland.

## Consoles

Five sloped cases stand on the trough, and one on the supervisor's desk. Each front leans back about 60 degrees from upright and runs from Z 0.95 to 1.22 (D). Keep case and front, and lay the panels on the front 0.004 m over it.

| Case | Box in X; Y | Front's normal; distance from the origin | On it |
|---|---|---|---|
| Bearings 345 to 357 | 2.56 to 3.05; 0.36 to 0.93 | -0.4904, 0, 0.8715; -0.4319 | Voice, knobs, clock, message unit, two handsets |
| Bearings 12 to 26 | 2.56 to 3.05; -1.18 to -0.38 | the same | Voice, knobs, clock, wind, visual range, handset |
| Bearings 50 to 76, three facets | 0.98 to 2.32; -3.07 to -2.21 | -0.3338, 0.3461, 0.8768; -0.5952, then -0.1778, 0.4821, 0.8579; -0.6809, then 0, 0.4904, 0.8715; -0.4440 | Voice twice, knobs twice, clock twice, wind, two handsets, pink unit |
| Bearings 103 to 117 | -1.13 to -0.50; -3.04 to -2.54 | 0, 0.4844, 0.8749; -0.4044 | Voice, knobs, wind on top, visual range, handset, pink unit |
| Bearings 155 to 171 | -3.06 to -2.58; -1.53 to -0.71 | 0.5005, 0, 0.8657; -0.4743 | Voice, knobs, clock, wind, recorders, broadcast unit, broadcast switch, message unit, handset |
| Supervisor's desk | -2.15 to -1.66; -0.40 to 0.34 | 0.4844, 0, 0.8749; 0.0259 | Voice, knobs, landing system, two field panels |

**Middles of the panels** (D; right, up, wide and high as one sees them; each lies on its case's front):

| Panel | Middle X, Y, Z | Wide by high |
|---|---|---|
| Knobs, 7 plates in pairs of a speaker and six knobs, four large and two small | 2.66, 0.53, 1.01 and 2.79, 0.52, 1.07; 2.90, -0.53, 1.14; 2.13, -2.61, 1.17; 1.21, -2.97, 1.17; -0.72, -2.65, 1.01 and -0.72, -2.77, 1.07; -2.89, -1.46, 1.13 and -2.89, -1.34, 1.13; -1.71, -0.02, 0.98 and -1.83, -0.02, 1.05 | 0.12 by 0.14 a plate, the joined ones 0.24 by 0.14 |
| Visual range, 2 | 2.777, -0.902, 1.067; -0.963, -2.922, 1.156 | 0.237 by 0.162 |
| Recorders | -2.966, -0.796, 1.169 | 0.117 by 0.133 |
| Broadcast unit | -2.729, -1.006, 1.038 | 0.092 by 0.135 |
| Message unit, 2 | 2.881, 0.747, 1.130; -2.717, -0.827, 1.023 | 0.198 by 0.102 |
| Broadcast switch | -2.732, -1.158, 1.034 | 0.052 by 0.059 |
| Handsets, 7 | 2.992, 0.810, 1.197 and 2.992, 0.635, 1.197, both lying; 2.943, -1.091, 1.168; two side by side at 1.754, -2.686, 1.087; -0.580, -2.620, 0.995; -3.002, -1.448, 1.195, lying | 0.081 by 0.122 |
| Landing system | -1.797, 0.167, 1.047 | 0.234 by 0.160 |
| Field panels, 2 | -1.991, 0.068, 1.135; -1.991, -0.219, 1.133 | 0.278 by 0.220 |
| Pink units, 2 | 1.87, -2.78, 1.17; -0.58, -2.86, 1.13 | 0.15 by 0.04 |

**Jack panels** hang under the desk's front edge, Z 0.77 to 0.84, 0.30 wide and 0.20 deep. Their middles are 2.40, 0.74; 2.40, -0.82; 1.76, -2.21; 1.24, -2.39; 0.25, -2.39; -0.66, -2.39; -2.03, -1.88; -2.43, -0.65 (D). Four of them are stored as part of the room's largest piece.

## Used again from Oakland

Each thing was laid over Oakland's by 4,000 points on its surface, and the share within 2 mm counted, both ways (D). The functions named here are in `common/cab_devices.py`, and `seat_and_back` in `common/cab_source.py`.

| Thing | Same surface | Triangles here, there | So |
|---|---|---|---|
| **Chair** | 100 and 100 percent | 41,026, 41,078 | The same mesh in other paints: `build_chairs` with `chair_post`, `inside_of`, and `seat_and_back` |
| **Voice panel** | 100 and 100 | 1,730, 1,444 | The same: `voice_core`, `framed`, `small_screen` |
| **Strip printer** | 100 and 100 | 622, 624 | The same: `build_printer` |
| **Computer keyboard** | 100 and 100 | 2,416, 2,582 | The same: `build_keyboards_and_mice` |
| **Extinguisher, emergency radio** | 85 and 76; equal areas to three figures | 3,636, 3,636; 1,642, 1,650 | Taken as the same, the overlay stopped at a wrong turn: `build_radio`, and Oakland's cut of the extinguisher |
| **Deep radar monitor** | 90 and 92 | 1,330, 2,714 | The same housing and fans, other small parts: `radar_monitor` |
| **Radar keyboard** | 80 and 66 | 6,796, 6,914 | The same keys and ball, but the ball on the right and no tray: put together in `cab.py` from `radar_keys`, `ball_and_dial` and their plates |
| **Office monitor** | 65 and 65 | 29,520, 33,149 | The same screen and foot, the neck 0.078 m shorter: `build_office_monitors`, `office_foot` |
| Knob unit | 76 and 53 | 5,301, 5,491 | The same front on another box: `panel`, `build_radar_panel` |
| Wind display | 73 and 83 | 2,559, 1,443 | The same front |
| Flight data keyboard | 36 and 82 | 88,732, 99,240 | The same keys on a tray: `build_flight_keyboard` |
| Microwave | 70 and 59 | 7,832, 8,236 | Another size: `build_microwave` with its box and faces as arguments |
| Lamp | 56 and 68 | 8,778, 8,826 | Other steps, one lamp in both: `build_lamps` with this table |
| Coffee machine, telephone, information monitor | under 66 | | Different |

## Cutting, in this order

1. Read, move into cab coordinates, swap two corners of every triangle.
2. Drop what "Goes" names. Cut the room off at a 3.18 and b 3.60.
3. Drop the letters by paint and size, group by group.
4. **Drop what nobody sees,** as in Oakland's brief, "Cutting", step 3, with the eye at 1.76, a grid of -2.2, -1.1, 0, 1.1, 2.2 inside r 2.6 at Z 1.16, 1.76 and 2.46, and the same 36 views from outside. Our own walls belong in the drawing, eight-sided: at Z -0.60 a 3.54, at 0.90 a 3.90, at 3.40 a 4.50, at 5.42 a 4.99.
5. Drop the back paint (`two_sided`).
6. Replace what is built anew. Weld, then cut, one object and one paint at a time.
7. Smooth shading with hard edges over 38 degrees, new normals. Join all copies into the meshes of their material.

A cut piece that shows a tear, a hole or a spike is rebuilt or gets the reserve.

## Refitting

- **Sill:** one closed eight-sided ring. In section: 3.10, 0.74; 3.845, 0.74; 3.885, 0.92; 3.10, 0.92 (a, Z). On short sides its outer corners lie at b = a + 0.43 and its inner ones at b 3.52. Paint `#5A5D60`, a 0.005 m bevel on the inner top edge.
- It is a **shelf 0.78 m deep,** of which 0.71 lies beyond his trough. From the eye it fills 3 degrees, from 15.2 to 12.2 down. Its inner face closes the trough at the back. It stands 0.02 m over our glass foot, as at Oakland, and 0.015 m inside the glass. Our posts stand in it.
- **On the stair's side,** bearing 184, the ring runs on behind the stair's back wall, which stands at a 3.10 to 3.18 from the lowest tread up to Z 0.91. Close the wall up to the ring.
- **Ceiling:** one level face looking down at Z 3.60, eight-sided, a 4.25. From its edge a **closing strip** falls outward to a 4.48 at Z 3.40, 0.02 m inside our glass head. Our leaning bars pass under the strip and vanish in the ceiling at about a 4.13 (W), which is right.
- **Lamps and rails** go down by 0.67 with the ceiling.
- **The light gun stays at its height** and gets a cord 0.01 m thick, six sides, from 0.845, -2.70, 3.32 to the ceiling. Its lowest point is 21.9 degrees over the horizon, clear of the window.
- **No part of the cab comes through our tower:** from Z -0.60 to 3.40 every corner stays 0.01 m inside a = 3.90 + 0.24 (Z - 0.90), b = a + 0.43. Under Z -0.60 it stays inside a 3.90. Nothing is higher than Z 3.65.

**Devices that hang in the air** (D, from rays straight down; contact at the side is not measured). Those standing 1 to 8 mm over the desk are let down onto it.

| Thing | Gap down | Do |
|---|---|---|
| Radar monitors, 4 | 0.096 to 0.110 m to the trough | A block each, as Oakland's `foot_of` |
| Voice panels on bearings 89 and 144, which stand free | 0.203 to the trough, 0.042 to the desk | A foot each |
| Information monitor on bearing 32 | 0.187 to the trough | A foot |
| Clearance and flat radar, bearings 128 and 137 | 0.073 and 0.038 to the desk | A foot each |
| Information monitor on bearing 119 | 0.116 to the desk, 0.269 to the trough | A foot, since its picture keeps its place |
| Emergency radio | 0.106 to the trough | A block |
| Strip holder behind the printer | 0.159 to the trough | A block |
| Computer case on bearing 330 | 0.071 at its back edge | A block |
| Flight data keyboard's tray | hangs under the desk | Its two slides end in the desk's front |
| Lights monitor on the supervisor's desk | None: its lower edge is sunk 0.036 into the desk | A low plinth round that edge at -1.86, 0.57 |

**Holes** (D, from the eye with the sill in place), all to be closed:

- Under the kitchen counter on bearings 240 to 270, 30 to 45 degrees down: no wall behind the microwave's shelf and beside the drawers. A wall at a 3.10 from Z 0 to 0.76.
- The slot between trough and sill, 14 to 20 degrees down, on nearly all bearings. The sill's inner face closes it.
- The stair keeps its opening, treads and walls down to Z -1.14. Close its bottom.

# Monitors

**Twelve monitors, each a mesh and a material of its own, both with the name below.** Each is one flat rectangle of two triangles, 1 mm before its housing, texture corners at 0 and 1, upright as the person before it sees it. "Faces" is the bearing it looks to, "up" how far it leans back.

| Name | Middle X, Y, Z (D) | Wide by high | Faces, up | Picture |
|---|---|---|---|---|
| `monitor_002_radar` | 2.6211, 0.0941, 1.1886 | 0.3981 by 0.3329 | 186.5, 15.0 | radar |
| `monitor_032_info` | 2.6634, -1.3952, 1.1211 | 0.2950 by 0.2298 | 185.7, 31.2 | info |
| `monitor_044_radar` | 2.4243, -2.0246, 1.1750 | 0.3981 by 0.3329 | 233.9, 15.0 | radar |
| `monitor_080_radar` | 0.6872, -2.7518, 1.1432 | 0.3981 by 0.3329 | 271.6, 15.0 | radar |
| `monitor_098_radar` | -0.2050, -2.7518, 1.1432 | 0.3981 by 0.3329 | 271.6, 15.0 | radar |
| `monitor_119_info` | -1.2042, -2.5391, 1.1936 | 0.2925 by 0.2267 | 287.3, 2.3 | info |
| `monitor_128_clearance` | -1.6086, -2.3521, 1.1723 | 0.3267 by 0.2620 | 308.8, -1.0 | clearance |
| `monitor_137_radar` | -2.0015, -2.1541, 1.1407 | 0.4171 by 0.3392 | 321.6, 15.0 | radar |
| `monitor_151_flow` | -2.5903, -1.6801, 1.1462 | 0.3307 by 0.2768 | 324.7, 0 | flow |
| `monitor_201_lights` | -1.8884, 0.5681, 1.0560 | 0.3119 by 0.2583 | 359.7, 13.8 | lights |
| `monitor_261_flow` | -0.6025, 2.6773, 1.1473 | 0.3307 by 0.2768 | 89.7, 0 | flow |
| `monitor_301_flow` | 1.3896, 2.6780, 1.1473 | 0.3307 by 0.2768 | 124.0, 0 | flow |

- Five radars share one image, three flow monitors one, two information monitors one: twelve materials, five images.
- DN's picture of `monitor_119_info` lies askew on its screen. Ours fills the frame.
- `monitor_098_radar` is the one that nothing may stand before.
- The voice and wind screens, clocks and digits share the material `screens`.

**Small screens** (D; where his lie up to 2 degrees askew they are laid square to their case):

| Kind | Middle X, Y, Z; faces, up | Wide by high |
|---|---|---|
| Voice, 9 | 2.714, 0.751, 1.041; 184, 60.8. 2.714, -0.566, 1.036; 184, 60.8. 1.996, -2.476, 1.066; 229, 61.3. 1.186, -2.786, 1.061; 274, 60.8. 0.229, -2.664, 1.110; 274, 3.8 | 0.190 by 0.146 |
| Voice, the rest | -0.943, -2.699, 1.039; 274, 60.8. -2.279, -1.880, 1.101; 322, 4.3. -2.713, -1.364, 1.025; 4, 60.0. -1.774, -0.235, 1.014; 4, 60.8 | the same |
| Wind, 4 | 2.946, -0.942, 1.184; 184, 60.6. 1.626, -2.890, 1.168; 254, 59.1. -0.701, -2.918, 1.249; 273, 40.1. -2.969, -0.965, 1.169; 4, 60.0 | 0.157 by 0.114 |
| Clock, 5: the digits alone, left of the middle of a plate 0.190 by 0.032 | Plates at 2.876, 0.488, 1.129 and 3.007, -0.569, 1.198; 184, 60. 2.230, -2.627, 1.209; 231, 60. 1.143, -3.051, 1.208; 274, 61. -2.823, -0.944, 1.085; 4, 60 | 0.103 by 0.024 |
| Visual range, 2 | In the upper third of the two panels | 0.194 by 0.049 |
| Landing system, 1 | Upper left of its panel | 0.061 by 0.030 |
| Printer, 1 | As Oakland's | 0.060 by 0.024 |

# Pictures

The file holds 833, all used. No picture shows a person, a password or a log. **Out in any case:** marks and names of picture agencies and makers, the installation drawing, airline flights, callsigns, aircraft numbers, real weather and notices, part and serial numbers.

"Turned" means mirrored in the file: it is turned over from left to right in the cut. Boxes are left, top, right, bottom, from 0 to 1, on the picture as it reads right.

| Number | What it is | Do |
|---|---|---|
| 0, 330, 474 | An aerial photo as back paint; panes; ceiling | Goes; `ceiling` drawn |
| 1 to 7, 102, 459 to 463 | Striped and brushed metal | `cab_metal` |
| 8 to 90 but for 39 and 90, 481 to 819 | Single keycaps and crops of the radar keyboard | Out; `radar keys` drawn |
| 39, 90 | A private desk with two keyboards | Out |
| **91** | Front of the knob units | **Keep,** 512 by 131 px. Paint over the tag at 0.005, 0.01, 0.10, 0.13 and the tag at 0.485, 0.82, 0.54, 0.96 in `#141517` |
| 92 to 95, 453, 473 | Its keys and knobs | Plain `#232426` |
| 96, 128, 129, 130, 332, 457, 471, 832 | Makers' names | Out, with their plates |
| **97, 98, 99** | **Screw heads, 99 with an agency's watermark** | **Out;** `#9EA3A6` |
| **100** | **Colourbox mesh** on the speakers | **Out;** plain `#2A2C2E` |
| 101 | Wall clock, a shop's product photo | Goes |
| 103 to 106 | Time stamp with maker's name and a date | Out; its display plain `#24408A` |
| 107 to 123, 464 to 470 | Emergency radio with its maker's plate and phone number | Out; plain orange, as at Oakland |
| 124 to 127, 131 | Strip printer | Out; drawn front |
| 132 to 134, 136 to 138 | Scraps of the landing-system panel | Out |
| 135 | Landing-system panel on runway 30L, with maker's name and serial number | Replace: `landing` drawn |
| **146** | Recorder panel, turned | **Keep,** 176 by 200 px. No name on it |
| **151** | Broadcast unit, turned | **Keep,** 136 by 200 px |
| **157** | Message unit, turned | **Keep,** 296 by 152 px. Paint over the part number at 0.36, 0.0, 0.60, 0.155 in `#1B1C1E` |
| **161** | Broadcast switch | **Keep** the plate, 0.28, 0.19, 0.73, 0.95, at 80 by 90 px |
| 162, 164 to 167 | Scraps | Out; plain `#9EA3A6` |
| **163** | Front of the clocks, turned | Replace: plate `#CFC6B2`, digits from `screens`, two knobs |
| **168** | Handset's cradle, turned | **Keep,** 100 by 152 px. Paint over the tag at 0.20, 0.83, 0.79, 0.94 in `#0D0E10` |
| **169** | Front of the jack panels | **Keep** 0.03, 0.40, 0.60, 0.67 at 288 by 75 px |
| 170 | San Jose's airfield lights screen, turned | Replace: `lights` |
| 171 to 321 | The two field panels and scraps of them, drawn out until nothing can be read | Out; `field panel` drawn |
| 322, 822 | Clearance screen, 822 with a list of airline flights | Replace: `clearance` |
| 323 to 327, 446, 447 | San Jose's information screen with weather and crane notices, its keys, a kitchen timer | Replace: `info`; timer plain `#9EA3A6` |
| 328 | Extinguisher's label | Plain `#D9DAD8` band |
| 329 | Skirting of the stair | Plain `#455F93` |
| 331 | Edge of the supervisor's desk | Plain, as its front |
| 333 | Backs of the radar monitors, with a maker's plate | Out; Oakland's back |
| 334 to 339 | Digits of the switch row | Plain `#D9DAD8` |
| 340, 826 | Carpet; stair covering | `carpet` drawn; plain `#17191B` |
| 341 | Planning screen | Replace: `flow` |
| **373** | Wind display | **Keep** the screen alone, 0.11, 0.11, 0.89, 0.84, at 220 by 160 px. The maker's name lies outside that crop |
| 342 to 372, 374 to 445 | Scraps of its frame, and one of a room | Out; `#2A2C2E` |
| 448 to 452, 478 | San Jose's radar with callsigns, a list of airline arrivals and aircraft numbers; another map as its back paint | Replace: `radar` drawn |
| **454** | Computer keyboard | **Keep,** 488 by 148 px. Paint over the maker's name at 0.90, 0.08, 0.97, 0.19 and the two marks at 0.08, 0.84, 0.11, 0.95 and 0.488, 0.83, 0.52, 0.96, each in the middle colour of its box |
| 455, 456, 458 | Telephone's dial and its card | Dial plain `#E4E5E3` ring on `#232426`, card blank |
| 472 | Computer case, a maker's product photo | Out; `#2A2C2E` with four dark slits |
| 475 | Voice panel with frequencies and lines of Los Angeles | Replace: in `screens` |
| 476 | Desk covering | `laminate` drawn |
| 477 | White stone on the parapets | Plain white, "Materials and light" |
| **479** | Visual range panel, turned; set to runways 02 and 20 of another airport | **Keep,** 300 by 205 px. Paint the display at 0.09, 0.19, 0.91, 0.49 over in `#0A0C14`; the digits come from `screens` |
| **480** | **Installation drawing of the cab's radar equipment** | **Out.** Where it shows: desk leaf `#838486`, fronts as their neighbours |
| 820, 821 | Front of the supervisor's desk, drawn out over it | Plain `#5F6C93`; his handles and knobs stay |
| 823 | Thermostat with maker's name | Out; box `#D9DAD8`, display `#8E9AA6` |
| 825 | Louvres of the cupboard doors | `louvre` drawn into `pictures`: slits `#4A4D4F` on the door's grey |
| 824, 828 to 831 | Coffee machine's print | Out; plain |
| 827 | Stair wall with a cupboard door and three posters | Door plain `#8F9498`; posters out |

The kept list is **91, 146, 151, 157, 161, 168, 169, 373, 454, 479** and no other. Oakland's radar map and lights panel are not used again.

## What the script draws

The rules of Oakland's brief hold: brightness lies in the picture, **no channel passes `#A8A8A4`,** capitals from strokes, a bar where a letter would be under 6 px high.

| Image, px | Content |
|---|---|
| `radar` 1024 by 1024 | Lines `#7E8A80`, 3 px, on `#050606`, traced as shapes from "Radar map" below. Five targets as Oakland's, without callsigns, at 485, 495; 560, 575; 690, 700; 300, 420; 660, 250 |
| `info` 1024 by 1024 | `draw_info` with "SAN JOSE ATCT", 13 letters, narrowed to fit |
| `flow` 512 by 512 | `draw_flow` |
| `clearance` 512 by 512 | `draw_clearance` |
| `lights` 512 by 512 | `draw_lights` with San Jose's runways below, fitted into 0.10 to 0.75 across and 0.20 to 0.85 down |
| `screens` 512 by 512 | Voice panel, wind display from 373, clock "12:00:00", landing digits "30L", printer's window, and the visual range: "12R 6500" over "30L 6500" in `#8FA0A4` on `#0A0C14` |
| `pictures` 1024 by 1024 | The kept photos but 373, `landing`, `field panel`, `radar keys`, `louvre`; 6 px of its own edge round each |
| `carpet` 512, 1.0 m | As Oakland's, in `#1C2225`, `#2C3338`, `#3E464C` |
| `laminate` 256, 0.5 m | `#76797B`, flecks 5 L\* up and down |
| `ceiling` 256, 0.61 m | As Oakland's |

Ten images. No `wood`: this room has none.

**Runway ends from the tower,** bearing and metres (W, from `src-tauri/resources/runways.csv`): 12L at 336.5, 1,855 and 30R at 119.0, 1,687; 12R at 329.5, 1,807 and 30L at 126.5, 1,616. Runway 11/29 is marked closed there and is not drawn.

**Radar map,** in parts of the picture from the left and the top, read by eye off picture 448, good to about 0.02. A radius is in parts of the height: the circles are round on the screens, which are 1.2 times as wide as high, so in the picture they are 0.84 times as wide as high.

- Solid outline: an arc round 0.445, 0.47 with radius 0.222, from its top anticlockwise by the left and the foot to 0.59, 0.61, then straight by 0.612, 0.521, 0.574, 0.493, 0.594, 0.452 and 0.505, 0.335 back to its start.
- Dashed circles: round 0.21, 0.40, radius 0.19; round 0.64, 0.47, radius 0.12.
- The approach course: from 0.41, 0.45 to 0.92, 0.94, dashed from 0.55, 0.59 on, with a cross stroke 0.05 long every 0.04.
- Runways at 0.44, 0.47: two parallel strokes 0.04 long on the course's line.

**Keys of the radar keyboard** (D). The rows and the four wide keys are the device's `KEY_ROWS` and `WIDE_KEYS` in `common/cab_devices.py`, the rows as far and near edge; where they lie in San Jose's picture is `cab.py`'s own `KeyPicture`. G is green `#3A7348`, W cream `#D8D5C8`, B blue `#5B8FBF`, Y yellow `#CDB93A`, R red `#A5292B`. One grey bar for the word on each, from the far row to the near one:

| Row | Colours, left to right |
|---|---|
| 1, 2 | GGGG WW GGGG, both |
| 3, wide | Y, Y, Y, R |
| 4 | GGGGGGGG WW |
| 5 | GGGGG W GG WW |
| 6 | WWWWWWW BBB |
| 7 | WWWWWWW BBB |
| 8 | WWWWWGW BBB |
| 9 | GWWWGGW W B W |

**Places in `pictures`,** left, top, wide, high (C): computer keys 6, 6, 488, 148; knob unit 506, 6, 512, 131; radar keys 6, 166, 512, 480; landing 530, 166, 352, 240; handset 894, 166, 100, 152; switch 894, 330, 80, 90; field panel 530, 432, 360, 285; louvre 902, 432, 110, 110; visual range 6, 658, 300, 205; recorders 318, 658, 176, 200; broadcast unit 530, 729, 136, 200; message unit 678, 729, 296, 152; jack panel 6, 875, 288, 75.

**Places in `screens`:** voice 6, 6, 330, 253; wind 6, 271, 220, 160; clock 348, 6, 158, 37; visual range 348, 55, 158, 40; digits 348, 107, 100, 49; printer 348, 168, 158, 63.

- **`landing`** is Oakland's `LandingPanel` with San Jose's face: ground `#3A464E`, lines and words `#C3CBD0`, lamps yellow `#C9B82A`. Words: "ILS REMOTE STATUS", "RUNWAY", "NORMAL", "ALARM", "BYPASS", "TEST", "SILENCE", "LOCALIZER", "GLIDESLOPE", "DME", "ON", "OFF".
- **`field panel`:** ground `#828C8A`, five rows of one long and two short dark slots `#3F4648`, six screws down each side, one green lamp `#3C9A44` and one black knob at the top, both as parts. It is paint and gives no light.

# Materials and light

Nineteen materials, all opaque, single-sided, metallic 0, reflection 1: the seven of Oakland's table without `wood` (`cab_plain`, `cab_metal`, `pictures`, `carpet`, `laminate`, `ceiling`, `screens`), with its roughness, and the twelve monitors.

| His paint | Seen area (D) | Ours (C) |
|---|---|---|
| `#686868` consoles, trough, desk's edge, housings, door panels | 51 m² | `#6A6C6E`, as Oakland's |
| `#B2B6B8` cupboards, shelves, fronts of the west and south sides | 29 m² | `#8A8D8F` |
| `#FFFFFF` stair walls, parapets, paper | 6.5 m², and picture 477 | `#BBBCBA` for all of the stair and its parapets, `#949593` for the binders and the leaves in the trough, `#969795` for the copier's body, else `#E4E5E3` |
| `#838383` chair shells and arms, small housings | 5.9 m² | `#838486` |
| `#000000` knobs, frames of the voice panels | 1.9 m² | `#232426` |
| `#8FBDDB` seats and backs of the chairs | 1.6 m² | `#7A9CB4`, San Jose's blue, a little darker |
| `#5656B1` binders | 0.7 m² | `#4A4F86` |
| `#FF0000` telephone, fire alarm, one binder | 0.4 m² | `#A5292B` |
| `#F0DDC0` knob panels | 0.2 m² | `#CFC6B2` |
| Any other colour | under 1 m² each | Same hue; C\* at most 40, the two pink units 30, L\* from 25 to 85 |

- Corner shading as Oakland's: reaching 0.6 m, spread from 0.60 to 1.0, in the vertex colour.
- **What glows:** the twelve monitors and `screens`, by day and by night. Lamps are off, lens `#8F9498`.

**In the app,** medians over a patch, at noon and at night with darkening on. The ranges are Oakland's but for the two marked C: its room has no cupboards, and San Jose's consoles, trough and sill spread wider, which was accepted in the app:

| Surface | Noon, L\* | Night, L\* |
|---|---|---|
| Desk tops | 34 to 50 | 5 to 14 |
| Consoles, trough, sill (C) | 24 to 45 | 2.5 to 12 |
| Carpet | 12 to 26 | 2 to 8 |
| Stair walls | 55 to 75 | 8 to 20 |
| Ceiling | 8 to 22 | 2 to 8 |
| Lightest part of any screen | 60 to 70 | 60 to 70 |
| Cupboards and shelves (C) | 32 to 58 | 5 to 14 |

- **The desks are darker than DN's.** His photo has `#C3C5C6`, L\* 79, which would outshine the ground outside by day. Oakland's `#73777B` measured 34 to 41 there. `#8B8E90` came out at 53 to 57 in the app; `#76797B` gives 45 to 50 and stays paler than the consoles.
- By day the sunlit ground outside is at least 15 L\* lighter than the consoles, where the ground allows it. At night no neutral surface passes C\* 8.

# Seen from outside

Oakland's section holds. Here in particular: the radar monitors, voice panels, consoles and flat screens are closed behind, for five of the eight sides show their backs. The sill and the closing strip meet our glass within 0.03 m. The shelf is what one sees first through the glass from above, so it is plain and closed.

# Building and judging

- `cab_cut.py` runs on this PC alone, by `python -I`, through the gate with `--slot heavy --local --reason "the source file may not leave this PC" --desktop hidden`. It writes to `.tmp/routed/ksjc-cab`, where `cab-names.txt` is laid by hand.
- **It never holds more than 6 GB.** The whole file is under 200 MB as numbers; a table of all distances between points of two pieces is not. Use a tree or work in blocks.
- `cab.py` runs on a builder and reads that folder alone. Everything else as in Oakland's section of this name.
- The stills draw `tower.glb` with the cab, the cab at height 24.0 and turned by 90 degrees against the tower's axis of 94.0.

## Stills

Day is noon, sun on bearing 180 at 50 degrees; "low" is bearing 255 at 6 degrees; night has only the screens.

| Still | Camera, in cab coordinates | Judged on |
|---|---|---|
| **1. As the app opens,** day, low, night | Eye 0, 0, 1.76; bearing 336.6, 4 down; 60 wide, 16 by 9 | The main view: sill, posts in the sill, runways free |
| **1b. The runways,** day, night | The same eye, bearing 48, 4 down | No device before 12R/30L |
| **2. At the desk,** day, night | The same eye, bearing 80, 27 down | Desk, consoles, chairs, carpet |
| 3. Full turn | The same eye, 12 stills every 30 degrees from 4, 12 down, 62 wide | No hole, torn piece, back paint or name |
| 4. Straight down and around | Bearings 0, 90, 180, 270, 50 down, 80 wide | Stair closed, under the counter closed |
| 5. Up | Bearings 48 and 228, 30 up, 80 wide | Ceiling, strip, posts, light gun; no sky over the glass |
| 6. Chair, close | Eye 0.10, -1.10, 1.26; aimed at 1.02, -0.64, 0.5; 55 wide | Foot ring round, post whole |
| 7. Radar desk | Eye 1.20, 0.10, 1.75; aimed at 2.90, 0.10, 0.95; 70 wide | Keys, radar, radio, both consoles |
| 8. Supervisor's desk | Eye -0.60, 0.10, 1.90; aimed at -2.20, -0.10, 0.85; 75 wide | Panels, lights monitor, front |
| 9. Kitchen | Eye 0.30, 1.20, 1.80; aimed at -0.60, 3.00, 0.80; 85 wide | Wall under the counter, microwave, sill |
| 10. Corner on bearing 49 | Eye 1.00, -1.00, 1.80; aimed at 2.50, -2.40, 0.95; 75 wide | Three facets, switches, no letters |
| 10b. Corner on bearing 319 | Eye 0.90, 1.20, 1.80; aimed at 2.20, 2.50, 0.90; 75 wide | Telephone, copier, binders without titles |
| 11. From outside, day and night | From 40 m on bearings 20, 110, 200, 290 at the eye's height, and on 48 from 300 m, 50 m over ground | Backs closed, sill and head tight |
| 12. Plan | Straight down from Z 2.7, 8 m wide, ceiling hidden | Every group in its place |
| 13. The sheets | `pictures`, `screens` and the five monitor images, full size | No name, paper, callsign or watermark |

**For the owner, from the app:** 1 by day and night, 1b, 2 by day, 9, and 11 from 40 m.

## Gates: the build fails without them

On the GLB read back from disk. The numbers are Oakland's.

1. At most 145,000 triangles and 8.5 MB; at most 19 materials and 10 images; no side over 1024 px.
2. Every material single-sided, opaque, metallic 0; no required extension; no normal map.
3. Each group at or under its budget, reserve named where it was spent.
4. No face under 1e-9 square metres, no corner normal turned against its face, no equal face stored twice.
5. **Winding:** a ray straight down at 0, 0 meets `carpet` at Z 0; one straight up there meets `ceiling` at Z 3.60; one level outward from the axis on bearing 94 at Z 0.6 meets `cab_plain` at r 2.515 within 0.02.
6. **Closed downward:** from the eye, rays every degree round and every degree from 12.4 to 89 down all hit the cab; from 1.5 m beside it on X and Y, from 19.6 to 89 down.
7. **Free outward:** from the eye, rays every degree round from 6.4 down to 17.5 up hit nothing of the cab.
8. **Closed upward:** from the eye, rays from 20.4 to 89 up all hit ceiling, strip, rails, lamps, light gun or cord, none of them under Z 2.90.
9. Inside our tower: the limits under "Refitting"; the sill's outer edge a 3.885 and b 4.315 at Z 0.92 within 0.005; ceiling 3.60 within 0.005; nothing over 3.65.
10. Sight: the lowest free ray lies 12.2 degrees down on bearings 184 and 274, and 10.8 on 218, each within 0.15.
11. **Monitors:** exactly the twelve names, each one mesh with one material of its name used nowhere else; place, size, texture and rays as at Oakland; no ray from the eye to `monitor_098_radar` meets anything else.
12. Light only in `monitor_*` and `screens`, factor 1; no pixel over `#A8A8A4` in any channel.
13. Three chairs, 12 lamps, three radar keyboards, three office monitors, four deep radar monitors, nine voice panels, eight jack panels, each within 0.02 m of its place.
14. Vertex shading between 0.60 and 1.0.
15. **Pictures:** the list opened and kept is 91, 146, 151, 157, 161, 168, 169, 373, 454, 479 and no other.
16. No person's or maker's name in the text of the GLB, both scripts, the shared `cab_*.py` and `manifest.json`.
17. `manifest.json` after all KSJC scripts install, in any order: `cab` right after `tower`; the entry above; the author; version 1.3.0; `heightAboveGround` 25.76 and `height` 21.5; every GLB but cab and tower byte for byte the same. `check_scenery.py --strict scenery/KSJC` passes. The checks of `terminal_a.py` and `rental_garage.py` expect the manifest at 1.3.0, by their `MANIFEST_VERSION`, and pass when either is built again after the cab.
18. **Five gates are proved by breaking them:** leave out the swap of the winding (5 must fail); leave out one side of the sill (6 or 10); give one monitor its neighbour's material (11); leave out a lamp (13); open picture 480 as well (15).
20. The microwave has no triangle longer than 0.1 m and thinner than 2 mm.

Gate 19 is Oakland's alone: here no keys lie under the information monitors.

**No gate reads letters made of triangles.** Look at every device from half a metre, the binders, the safe, the knob panels and both machines first.

## Stages

Each run ends with a build that passes its gates and a note of what is open. About 100 calls each at most.

| Run | Build | Judged on |
|---|---|---|
| **1. Shared code,** done | The devices and what else two cabs share, in `common/`, called by Oakland's scripts. Nothing of San Jose yet | Oakland's `cab.glb` and `tower.glb` byte for byte the same; its gates pass; Oakland's cut on this PC gives the same `.npz` |
| **2. Cut and place** | `tower.py` with its second glass; `cab_cut.py`; `cab.py` with room, sill, ceiling, plain paints, chairs, all that is kept | Stills 1 to 6, 9, 12; gates 2, 4 to 10 |
| **3. Rebuild** | Monitors, keyboards, voice, knob and other panels, lamps, radio, printer, microwave, feet and blocks, backs, budgets | Stills 3, 4, 7, 8, 10, 11; gates 1, 3, 11, 13, 20 |
| **4. Pictures and paint** | The kept photos, all drawn images, materials, shading, light | Stills 1, 2, 7, 8, 13; gates 12, 14 to 16 |
| **5. Install and look** | Manifest, `CREDITS.md`, proofs by breaking, stills in the app, lessons in `docs/modelling/ksjc.md` | Stills in the app; gates 17, 18; the table of L\* |

### What stage 2 takes from common

Stage 1 is done. The devices are in `common/cab_devices.py`; `cab_parts.py`, `cab_screens.py` and `cab_source.py` took what else two cabs share, as [the shared modules](../README.md#the-shared-modules) list.

- **The sides.** `Frame` and `our_tower` take the bearings of the sides' middles, rising, and how much farther than the first each stands: eight here, and 0, 0.43 in turn. Both of San Jose's scripts write them.
- **Sill and ceiling are shared.** `sill_ring` and `ceiling_and_strip` in `common/cab_parts.py` take their corners from `outline`, which cuts each side's line with the next, since ours lie 29.7 degrees from a long side's middle, not halfway between two sides.
- **`gate_sight` runs twice,** once for the long sides and once for the short, since the sides of one call stand equally far out.
- **Office monitors:** `neck`, a field of `OfficeShape`, is how far the foot's underside lies under the middle of the screen, here 0.233 m.
- **Lamps:** `build_lamps` takes one neck a call, and the rails lie 0.211 to 0.229 m over the lenses: call it once for each length.
- **Visual range:** `draw_screens` draws none. Draw it with `draw_visual_range` on the `Sheet` that comes back.
- **A front's slider** is drawn by `build_radar_panel`, not by `panel`.
- **Still in `scripts/scenery/koak/`,** and perhaps wanted here: `RADAR_ROOM`, `RADIO_ROOM`, `PRINTER_ROOM` and `RADAR_PANEL_ROOM` (what of the author's goes for a new device), `RADAR_FOOT`, `RADAR_FOOT_HEAD`, `VOICE_FOOT`, `FOOT_RING_BOX` (gate 13), and the `"radar panel"` entries of `BUTTONS` and `KNOBS`.

**`CREDITS.md`,** beside Oakland's section: `scenery/KSJC/cab.glb`; "Tower cab by DN, used and changed with the author's permission"; changed by TowerCab 3D: cut from 686,149 triangles, fitted into the measured tower, screens and signs redrawn; recreated by `scripts/scenery/ksjc/cab.py` from the author's file, which is not published.

# In the app

- The app needs no change. Its six points in Oakland's brief, "What the app is taken to do", hold.
- Check with terrain flattening on and off that the eye stands at 25.76 m and the sill covers the walkway's rail.
- Look from the eye at the closed runway 11/29 between the monitors, and at the hangars on bearing 308 over the copier.
- Take the L\* of "Materials and light" from the app, never from Blender.

# Chosen here

No source settles these. Each can be changed without touching the rest.

1. **The ring between his room and our glass becomes a shelf at sill height,** 0.71 m deep beyond his trough. His desks and consoles stay where he put them.
2. Turn 4.0: from the runways, the stair and the package's heading, not confirmed by DN.
3. The carpet at 24.00 m, so that eye and desk are as far apart as at Oakland.
4. The ceiling at Z 3.60, 0.67 lower than his, with the closing strip; lamps and rails lowered with it.
5. Window shades and the wall clock go with his header. The light gun stays, on a cord.
6. Version 1.3.0, though 1.2.0 is not published yet.
7. All budgets by group and the reserve; an aim of 91,000 triangles, well under the ruled figure, since nothing here needs more.
8. Twelve screens count as monitors, named by bearing and kind.
9. All screens redrawn but the wind display. The radar map is drawn from its lines, not worked over from the photo, which is full of callsigns.
10. The visual range and the landing system show San Jose's runways: 12R and 30L.
11. The radar keyboard's keys in his colours with bars for words.
12. The field panels, whose photos cannot be read, as plain drawn plates.
13. Posters on the stair wall out; the cupboard door stays, plain.
14. Desk tops `#76797B` and cupboards `#8A8D8F`, both darker than his; the carpet a little lighter; the chairs' blue and the telephone's red toned down.
15. The L\* ranges for cupboards and shelves, and for consoles, trough and sill.
16. The side of each picture in its sheet, and the sizes of the kept photos.
17. The extinguisher and the radio taken as Oakland's, on equal counts and areas.
18. The bearings of the shelf, cord and feet in "Refitting" where DN's file has nothing to measure.
