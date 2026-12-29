# Brief: KMRY tower cab

Issue TC3D-747 (Bring in DN's tower cab for KMRY), part of TC3D-715 (Bring in DN's tower cabs for KSFO, KSJC, KSMF, KLAX and KMRY). The inside of Monterey's tower cab: DN's textured original, cut to a budget and fitted into our measured tower. It is the third cab, after [Oakland's](koak-cab.md) and [San Jose's](ksjc-cab.md).

Read first: [the way a cab is brought in](../README.md#bringing-in-another-authors-tower-cab), [what Oakland's taught](../koak.md#tower-cab), the [look guide](../../scenery-art-direction.md), and the [record of the owner's choices](../../plans/canvases/tc3d-716-tower-cab/README.md). Where this brief differs from them, this brief wins. What those two briefs settled is named here by its section and holds.

- **Basis letters:** **D** is measured on DN's file for this brief, **T** is taken from `scripts/scenery/kmry/tower.py` or its GLB, **W** is worked out from the two, **C** is chosen here and listed under "Chosen here". A number without a letter in a table has that of its column or row.
- **This model is an interior:** San Jose's brief says at its head which rules of the look guide do not hold for it.
- **The credit is "Tower cab by DN"** in every file, comment and picture. DN's full name is written nowhere.
- **Shared code:** this brief builds on San Jose's first stage (commit 169f4ba9). This tree must have it before stage 1 begins.

| | |
|---|---|
| Scripts | `scripts/scenery/kmry/cab_cut.py` (reads DN's file) and `scripts/scenery/kmry/cab.py` (builds, measures, stills, installs) |
| Output in `scenery/KMRY/` | `cab.glb`, `role: cab` |
| Source | `mry-atct.glb` in the folder `derived` that the issue names: 42,665,572 bytes, SHA-256 `ceb6084cd41a7ae0b90f9528cdea7255a06dda89c0f66339ee8ae331d388fb6b` |
| Origin | On the cab's axis, at the top of the carpet |
| Triangles, size | Aim 88,000, limit 145,000 (ruled); aim 6 MB, limit 8.5 MB |
| Pieces meant to float free | None. The five lamps end in the ceiling, the light gun hangs on a cord |

**The source is untrusted and stays outside the repo,** as in San Jose's brief. The package holds a second tower by another maker, `mry-atct-orbx.glb` and `OrbxATCT.BGL`. It is never opened, measured or used.

# The seven findings that shape the work

1. **Every face is wound the wrong way round,** as in both other files (D). Swap two corners of every triangle and drop the stored normals. Writing then reads right, so the room is not mirrored.
2. **Faces lie on each other** (D): 242,059 are stored twice, 104,500 once, about 13,000 more often. 2,993 are under 1e-9 square metres. The back paint of large faces is a clear one, `_0117_GhostWhite` with alpha 0.
3. **The room is Monterey's own** (D). Its information screen says "MONTEREY ATCT". It has eight sides, wood on every desk, consoles on three sides, a raised corner with a desk and a high partition. Only the devices repeat: see "Used again".
4. **DN's cab fits ours better than San Jose's did, but it is too large** (W). At the height of our glass foot his glass stands 0.46 m farther out on a long side and 0.57 m on a short one. The room is cut off 0.18 m inside his lining. No desk moves; eight things move inward by 0.04 to 0.20 m, and both orange radios and the light gun get a new place. No shelf is needed.
5. **His windows begin at the desk and end 0.79 m over ours** (D, T): from 0.76 to 4.10 m over the carpet, ours from 1.16 to 3.31. An upright board 0.38 m high fills the wall between desk and sill, and the ceiling, at 4.13, is built anew at 3.35.
6. **Of 687,326 triangles about 168,500 show from the room or from outside,** 37,600 of them from the eye (D). Five chairs, three office monitors and one keyboard hold three fifths of the file.
7. **One picture is a duty board with a person's name** (439), and one is the installation drawing of the cab's radar equipment, cut into ten pieces (427 to 436). Both are out.

# Place

**Cab coordinates,** used for every number here and equal to the model's own in Blender, in metres:

- X = source x + 4.59; Y = 4.59 - source z; Z = source y - 0.63. Z 0 is the carpet (D). The axis is the middle of his eight leaning panes, true to 4 mm.
- In `cab_cut.py` that is `ORIGIN = -4.59, 4.59, 0.63` and `AXIS_BEARING = 292.6`.
- The compass bearing of a point is 292.6 - atan2(Y, X). +X looks to 292.6, -Y to 22.6 (the runways), -X to 112.6, +Y to 202.6.
- **a** is the distance from the axis square to a long side, on bearings 22.6, 112.6, 202.6 and 292.6. **b** is the same to a short side, on 67.6, 157.6, 247.6 and 337.6.
- On our tower b is a + 0.36 at the glass foot and a + 0.35 at its head (T). **Take 0.35 everywhere:** `FARTHER` is 0 and 0.35 in turn.
- **The cab's axis is not the tower's.** It lies 0.85 m from the shaft's middle, toward 22.6. In the stills X = -u and Y = 0.85 - v, with u and v of the tower.

```json
{
  "id": "cab",
  "role": "cab",
  "author": "DN",
  "modelFile": "cab.glb",
  "scale": 1,
  "position": { "lat": 36.58746607, "lon": -121.85312435, "height": 16.34, "rotation": 292.6 }
}
```

- **Eight places after the point** (measured in the app): with six the cab stood 0.03 m east of the tower's axis. Our posts then showed beside their casings, and a line of sky over the glass on the west side.
- The entry has no `replaces`. `cameraPosition` stays as it is: height -7.4, `heightAboveGround` 18.1, heading 97.6. It stands within 0.03 m of the cab's axis.
- **The eye stays at 18.1 m** (T): 0.60 over our glass foot and 1.55 under its head. Nothing measured speaks against it.
- **The carpet at 16.34 m** (C), 1.76 under the eye as in both other cabs. The [dossier](../dossiers/kmry.md#eye-height) infers a floor at 16.6 m, without a source. There the board over the desks would be 0.12 m high instead of 0.38, but the radar monitors would rise from 8.8 to about 4.4 degrees under the horizon, level with the near edge of runway 10R/28L (W).
- **Version 1.1.0** (C). KMRY has never been published: the scenery releases hold KOAK, KSJC and KSMF at 1.1.0 and no KMRY. Its manifest stands at 1.0.0. The cab gets a number of its own, so that it stays right if 1.0.0 is published first. `author` becomes "TowerCab 3D. Tower cab by DN".

| Level | Above ground | Z | Basis |
|---|---|---|---|
| Lowest stair tread | 15.62 | -0.72 | D |
| Corner decks outside | 16.15 | -0.19 | T |
| Carpet | 16.34 | 0 | C |
| Carpet of the raised corner | 16.48 | 0.135 | D |
| Desks, counter, stair parapets | 17.10 | 0.764 | D |
| Ridge of the sloped consoles; desk in the raised corner | 17.41 | 1.069 | D |
| **Our glass foot,** a 3.30 | 17.50 | 1.16 | T |
| **New sill,** top | 17.52 | 1.18 | C |
| Partition of the raised corner | 17.86 | 1.522 | D |
| Highest monitor | 17.91 | 1.572 | D |
| **The eye** | 18.10 | 1.76 | T |
| **Our glass head,** a 3.85 | 19.65 | 3.31 | T |
| **New ceiling,** underside | 19.69 | 3.35 | C |
| Edge of our tower's own dark ceiling, a 3.25 | 19.72 | 3.38 | T |
| DN's window head and ceiling, which go | 20.44, 20.47 | 4.10, 4.13 | D |

## Turn

His sides lie within 0.4 degrees of right angles to X and Y (D). Both cabs repeat every 90 degrees, so four turns fit our posts equally well and the posts cannot decide. The runways lie on bearings 320 to 105.

| +X looks to | Radar screens, of 4, that stand toward the field (bearings 290 to 109) | Voice panels, of 4 | The stair stands toward | Kitchen counter |
|---|---|---|---|---|
| **292.6** | **3** | **4** | 145, away from the runways | 207, up the hill |
| 22.6 | 3 | 2 | 235 | 297, before runway 10R's end |
| 112.6 | 1 | 0 | 325, before runway 10R's end | 27, before the runway |
| 202.6 | 1 | 2 | 55, before the runway | 117 |

- **Built with +X on 292.6** (C). The long console then looks square at runway 10R/28L.
- The package's own heading, 23.2, less 90 gives 293.2, by the reading that gave 4.2 at San Jose.

**DN's posts against ours** (W), all of which are replaced by ours:

| Post | His bearing, from a long side's middle | Ours | Apart at Z 1.16 | At Z 3.31 |
|---|---|---|---|---|
| Eight corners | 30.6 degrees | 29.6 degrees | 1.0 degree, 0.58 m, nearly all of it outward | 1.3 degrees, 0.65 m |
| Middle of the four long sides | in the middle, within 0.05 m | in the middle | 0.7 degrees at most, 0.46 m | 0.51 m |

## Our tower from inside

- **Posts: they show already.** Eight corner bars 0.15 m wide and four middle bars 0.10 m wide run from the deck past the glass to the ceiling's edge (T).
- **They run on under the glass inside our wall.** From the deck to Z 1.3 the corner bars reach in to r 3.625 and the middle ones to r 3.175 (T). They would come through the new board, so each gets a casing: see "Refitting".
- **Header: only its lower edge shows.** Between the glass head, 22 degrees up, and the edge of our dark ceiling, 26 degrees up, one sees the sky. The closing strip fills that.
- **`tower.py` needs one thing:** `set_panes_apart` on its finished GLB and `measure_panes(report, whole, 16, 13)` (16 faces of the panes, D; 12 materials now), with every other measure on `without_clear_panes(whole)`. Its material is named `cab_glass` already. No post, eye or camera changes.

## What the controller sees from 18.1 m

The camera opens on bearing 97.6. Bearings and distances come from `src-tauri/resources/runways.csv` (W). "Level" is the angle below the horizon over level ground at the tower's height. "Real" takes the thresholds' heights from the same file and the eye at 84.3 m: with terrain flattening off the field lies below the tower.

| Direction | What | Distance | Level | Real |
|---|---|---|---|---|
| 320.1 | Runway 10R, west end | 541 m | 1.9 | 3.9 |
| 22.7 | Runway 10R/28L at its nearest, near edge | 225 m | 4.6 | 7.9 |
| 80.2 | Runway 10L, west end | 738 m | 1.4 | 1.9 |
| 99.4 | Runway 28R, east end | 1,735 m | 0.6 | 0.2 |
| 105.1 | Runway 28L, east end | 1,865 m | 0.6 | 0.3 |
| 93.7 | Old terminal | 251 m | 4.1 | |
| 109.1 | New terminal | 616 m | 1.7 | |
| 331.6 | Del Monte hangar | 123 m | 8.4 | |
| 320.6 | Del Monte terminal | 169 m | 6.1 | |
| 12 to 28 | North-side hangars | 522 to 629 m | 2.0 to 1.6 | |

- **Sight ends at the new sill** (W): 10.0 degrees down in the middle of a long side, 9.1 on a short one, 8.7 at a corner. That is 103, 114 and 118 m away on level ground.
- **On bearings 296 to 236, through north, no device rises higher than 8.8 degrees below the horizon** (D): the two radar monitors, on 338 and 35 to 48. Both runways are clear along their whole length, with flattening on and off.
- **On bearings 236 to 292, away from the runways, three things stand over the sill** (D): the two office monitors of the raised corner to 5.0 and 6.1, the partition to 4.2, a chair's back to 8.1.
- The rail of the corner decks shows just over the sill on the east, west and south sides, and lies hidden under it before the runway (T).
- The nearest monitor from the eye is 2.0 m away (bearing 245, W), the long console 2.9 to 3.1 m. One metre at 3 m covers 550 pixels.

# What goes and what stays

## Goes

| Part | How to find it (D) |
|---|---|
| Outer wall, header, roof, valance | Materials `__AUTO_1` (picture 0) and `PBR0216_10_DOWNLOAD600_741`, whole |
| Ceiling | `PBR0216_10_DOWNLOAD600`; built anew |
| Window posts | `_0129_WhiteSmoke` with a over 3.5 |
| His sill ring | `__0136_Charcoal_1` at Z 0.76 with a over 3.3 |
| Window shades and their rods | `_0103_Blue`, and all of the shades' `Color_009` and `__Silver_` over Z 3.7 with a over 3.3 |
| Lining under his windows, with the small door, the storey sign and all else beyond the cut | Everything with a over 3.24 or b over 3.59; what crosses is cut there |
| Back paint | `_0117_GhostWhite`, alpha 0, whole |
| Installation drawing | Pictures 427 to 436, whole: they lie back to back with carpet, desks and fronts |
| Clear glass | Every material with alpha under 1. The lamps' lenses are built opaque |
| The propeller with a flag, X -1.40 to -1.06, Y 1.49 to 1.93 | `METAL_ALUMINUM_ANODIZED*` and picture 484 there. It hangs in the air 0.9 m from any wall |
| The round mounts of the two radar monitors | `__0136_Charcoal_` at -0.97, -3.29, 0.82 and 2.83, -2.50, 0.83, each 0.18 across |
| Two flat rings before the open cabinet of the raised corner | Middles at 1.43, 0.34 and Z 0.587 and 0.802, 0.044 across. They hang in the air 0.04 m from anything |
| Poster and arrow sign on the stair wall | Pictures 828 and 362. They are part of the wall, so they are painted as it; left out they leave holes (D) |
| All letters made of triangles | Single flat pieces under 0.06 by 0.03 m and 0.6 mm thick: 24,269 triangles in all |

**Where the letters are** (D): knob units 10,554 and voice panels 2,326, `Color_009`; the speaker's label 1,524; both radios 1,388; clock plates 1,976; wind displays 1,388; information screen 1,554; fire alarm 1,628, with a maker's name; radar monitors and keyboards 1,832; the backs and fronts of the office monitors and the copier's front, makers' names too. No letters are built in their place.

## Stays, and what it may cost

"Seen" counts what shows from 64 places in the room or from 36 outside, after the moves below, with our walls, sill and board in the drawing. The budget is a limit for each row. **15,000 more are a reserve,** first for the chairs, then for the consoles. Boxes are DN's, before anything is moved.

| Group | Box in X; Y; Z | Stored | Seen | Budget | How |
|---|---|---|---|---|---|
| **Chairs, 5** | Table below | 205,278 | 61,131 | 46,500 | Oakland's chair, 9,300 each |
| Office monitors, 3 | 1.21 to 1.54; 1.28 to 1.65; 1.06 to 1.54, then 1.66 to 2.03; 0.76 to 1.13; 1.06 to 1.58, then 2.71 to 3.15; -0.23 to 0.31; 0.76 to 1.27 | 101,341 | 26,084 | 2,700 | Oakland's, two of them larger |
| Radar monitors, 2 | 2.27 to 2.87; -2.80 to -2.27; 0.76 to 1.25, then -1.46 to -0.92; -3.16 to -2.87; the same | 4,092 | 1,673 | 1,600 | Oakland's deep radar monitor, a block each |
| Flight data screen | 2.60 to 2.99; -2.31 to -1.78; 0.75 to 1.13 | 98 | 42 | 100 | Keep, close its back |
| Flight data keyboard | 2.42 to 2.71; -2.26 to -1.73; 0.76 to 0.81 | 104,674 | 10,023 | 900 | Oakland's |
| Radar keyboards, 2 | 1.89 to 2.37; -2.60 to -2.13; 0.76 to 0.85, then -1.32 to -0.89; -2.70 to -2.43; the same | 14,342 | 3,444 | 2,100 | Oakland's, the ball on the right |
| Computer keyboards and mice, 2 | 1.74 to 2.13; 0.89 to 1.31; 1.06 to 1.09, then -0.14 to 0.34; -2.67 to -2.54; 0.76 to 0.79 | 5,076 | 1,415 | 1,400 | Oakland's |
| Voice panels, 4 | In "Small screens" | 12,168 | 4,980 | 800 | Rebuild one, place four |
| Knob units, 4 | In "Panels" | 18,120 | 6,912 | 1,600 | Rebuild one, place four |
| Radar knob panel | -2.92 to -2.79; 0.09 to 0.43; 0.78 to 0.91 | 4,964 | 2,461 | 700 | Oakland's |
| Runway lights panel | -3.05 to -2.88; -1.15 to -0.87; 0.88 to 1.05 | 4,394 | 1,846 | 900 | Oakland's panel with this photo |
| Lights screen | -3.06 to -2.74; -0.80 to -0.27; 0.77 to 1.07 | 116 | 58 | 100 | Keep its frame; its screen is a monitor |
| Information screen | -0.09 to 0.31; -3.04 to -2.78; 0.77 to 1.07 | 1,904 | 633 | 400 | Keep the housing; eight plain keys below the screen |
| Recorders, speaker, fire alarm | -3.04 to -2.90; -0.10 to 0.45; 0.93 to 1.07 | 13,744 | 4,551 | 1,000 | Photo on a plate; speaker with its slots; alarm as box, handle and dial |
| Wind displays 2, wind dials 4, altimeters 3, clocks 3 | In "Panels" | 13,065 | 6,353 | 2,500 | Plates and bezels; pictures |
| Visual range panel | -2.37 to -2.10; -2.69 to -2.43; 0.88 to 1.00 | 1,682 | 472 | 500 | Plate, keys as boxes, photo |
| Handset, pale | 0.57 to 0.65; -2.97 to -2.77; 0.84 to 0.98 | 3,872 | 973 | 900 | Cut |
| Handset, black, with its unit | 2.74 to 2.94; -0.72 to -0.45; 0.67 to 0.95 | 24,357 | 3,784 | 1,600 | Cut |
| Telephone | 1.40 to 1.61; 0.85 to 1.10; 1.06 to 1.15 | 12,448 | 4,627 | 4,000 | Cut |
| Orange radios, 2 | -0.76 to -0.50; -3.46 to -3.16; 0.96 to 1.15, then 0.77 to 1.04; -3.37 to -3.07; 0.99 to 1.19 | 3,038 | 959 | 1,000 | Oakland's |
| Strip printers, 2 | 2.32 to 2.84; -1.78 to -1.54; 0.76 to 0.97, then 1.82 to 2.02; -2.97 to -2.46; the same | 3,196 | 1,103 | 1,000 | Keep box and chute, grey (owner); drawn dark front |
| Strip holders, 2 | 2.84 to 3.06; -1.80 to -1.69; 0.76 to 1.05, then 1.84 to 1.92; -3.21 to -2.99; the same | 616 | 285 | 300 | Keep |
| Copier | -0.91 to -0.51; 2.48 to 2.84; 0.76 to 1.23 | 1,400 | 506 | 600 | Keep, no name |
| Sink with tap | 0.62 to 1.01; 2.89 to 3.28; 0.58 to 0.97 | 34,397 | 8,552 | 3,000 | Oakland's cut |
| Extinguisher | -3.13 to -2.98; 0.58 to 0.69; 0.14 to 0.45 | 3,638 | 1,511 | 900 | Oakland's cut, on its red board |
| Clipboard on the partition | 2.70 to 3.02; 0.27 to 0.31; 0.81 to 1.03 | 39,228 | 2,266 | 300 | Rebuild: a plate and a clip |
| Hand cleaner, thermostat, timer, light switch, label holder | -2.05 to -1.96; 1.43 to 1.54; 0.49 to 0.71, then -2.56 to -2.35; -2.57 to -2.36; 0.99 to 1.11, then -2.56 to -2.47; -2.24 to -2.14; 0.97 to 1.08, then 1.86 to 1.88; 0.32 to 0.40; 1.34 to 1.48, then -2.61 to -2.44; -1.87 to -1.63; 0.76 to 0.81 | 696 | 462 | 450 | Keep, plain; the timer is one piece with the voice panel it sits on, so it is built anew |
| Papers, 7 | In "Panels" | 14 | 14 | 14 | Keep the sheets, drawn pictures |
| Jack panels, 4 | Under the desk's edge: "Panels" | 584 | 153 | 600 | The shared panel with this photo |
| Light gun | 3.59 to 3.91; -2.54 to -2.22; 2.68 to 3.11 | 296 | 134 | 150 | Keep, with a cord |
| **Room:** carpet, desks, consoles, fronts, raised corner with partition, stair, parapets, counter | All that is left | 11,429 | 6,451 | 8,000 | Keep; the carpet on a grid of 0.25 m |
| Lamps, 5 | Table below | 41,052 | 9,376 | 650 | San Jose's lamp |
| Board, sill, casings | "Refitting" | | | 700 | New |
| Ceiling and closing strip | "Refitting" | 26 | | 100 | New |
| Monitors, 8 | "Monitors" | | | 16 | New |

A row whose box takes in a neighbour's pieces is set apart by the order of the list, as in Oakland's `GROUPS`. Clocks, clipboard, thermostat, timer and mounts are joined to the room in the file, so tell them apart by box and paint.

**Chairs** (D): the middle of the foot ring, its height, and the bearing the sitter faces. Take the fourth as the master.

| X | Y | Floor | Faces | | X | Y | Floor | Faces |
|---|---|---|---|---|---|---|---|---|
| -0.399 | 1.780 | 0 | 15.7 | | **1.262** | **-1.242** | **0** | **345.5** |
| -0.723 | 1.216 | 0 | 225.1 | | -0.969 | -1.743 | 0 | 30.5 |
| 2.578 | 1.762 | 0.135 | 60.5 | | | | | |

The third is given where it stands after its move. The fifth stands 0.21 m lower in the file and has a blue seat. Build it as high as the others and paint seat and cushion `#7A9CB4`, San Jose's blue (C).

**Lamps** (D, lowered by 0.77 with the ceiling): the middle of the lens, the way it looks, and how far behind the lens the neck meets the ceiling.

| X, Y, Z | Way | Neck |
|---|---|---|
| -1.987, -1.190, 3.165 | -0.014, 0.020, -1.000 | 0.190 |
| -1.048, -1.814, 3.153 | -0.008, 0.012, -1.000 | 0.202 |
| -0.157, -1.876, 3.153 | -0.019, -0.264, -0.964 | 0.209 |
| 0.764, -1.875, 3.152 | 0.072, -0.142, -0.987 | 0.206 |
| 1.703, -0.937, 3.117 | 0.065, -0.128, -0.990 | 0.240 |

There are no rails. `build_lamps` takes one neck for each call: call it once for each lamp.

## Moved

Everything else stays where DN put it. The numbers are added to his (C, to the clearances of W).

| Thing | X, Y, Z | Why |
|---|---|---|
| Radar monitor on bearing 338 | -0.141, 0.141, 0 | Its back stood 0.21 m past our wall |
| Radar keyboard before it | -0.05, 0.05, 0 | Room for the monitor. Its front stays on the desk |
| Flight data screen | -0.06, 0.06, 0 | Its corner stood 0.05 m past the cut |
| Strip printer on bearing 347, and the holder behind it | 0, 0.11, 0, and 0, 0.14, 0 | A post's casing stands behind them. The chute ends at the desk's edge |
| Office monitor on bearing 292 | -0.04, 0, 0 | Clear of the sill |
| Sink | 0, -0.06, 0 | The tap stood in our wall |
| Chair in the raised corner | -0.085, -0.085, 0 | Its back stood in our wall |
| Light gun | -1.75, 1.12, 0.20 | It hung outside our glass. Its lowest point is now 25 degrees over the horizon, clear of the window |
| Orange radio on bearing 33 | Foot of its back edge at -1.650, -3.085, 0.764; looks to 201.2, leans back 23.3 | It hung in the air behind the console, in our wall. It stands on the free desk beside the radar |
| Orange radio on bearing 6 | Foot of its back edge at 0.147, 3.100, 0.764; looks to 22.6, leans back 23.3 | The same. It stands on the kitchen counter, between copier and sink |

## Panels

The consoles stay as DN made them; the plates below lie 0.004 m over them, square to their slope. DN's own bearings, in the table, are up to 7 degrees off it. The screens of the wind displays and the wind speed dial beside the fold lie 0.012 m over. Three slopes carry nearly all of it (D): normal and distance from the origin.

| Slope | Box in X; Y; Z | Normal; distance |
|---|---|---|
| Long console, bearing 22.6 | -0.92 to 1.63; -3.17 to -2.74; 0.764 to 1.069 | 0, 0.578, 0.816; -0.957 |
| Bearing 292.6 | 2.72 to 3.15; -1.51 to -0.29; the same | -0.578, 0, 0.816; -0.948 |
| Bearing 67.6 | -2.99 to -1.90; -2.85 to -1.75; the same | 0.459, 0.446, 0.769; -1.441 |
| Bearing 112.6 | -3.09 to -2.73; -1.45 to 0.47; the same | 0.691, -0.015, 0.723; -1.341 |
| Between the last two | -3.09 to -2.72; -2.00 to -1.45; the same | 0.687, 0.125, 0.716; -1.538 |

| Panel | Middle X, Y, Z (D) | Wide by high | Faces, up |
|---|---|---|---|
| Knob units, 4: a speaker plate over a plate with six knobs, each 0.118 wide | 1.129, -2.924, 0.901; -0.295, -2.924, 0.901; 2.902, -1.065, 0.898; -2.797, -1.896, 0.900 | 0.118 by 0.294 on the slope | As its slope; the last lies on that of bearing 67.6 |
| Wind displays, 2: the housing | 0.866, -2.902, 0.892; -2.915, -1.639, 0.944 | 0.200 by 0.156 | 202.6, 50.5; 282.6, 44.9 |
| Wind direction dials, 2 | 0.908, -2.789, 0.808; -2.792, -1.671, 0.825 | 0.114 by 0.114 | 202.6, 54.9; 282.0, 44.9 |
| Wind speed dials, 2 | 0.793, -2.789, 0.808; -2.825, -1.459, 0.830 | 0.114 by 0.114 | the same |
| Altimeters, 3 | 1.010, -2.777, 0.802; -2.836, -1.027, 0.845; 2.977, -0.505, 0.964 | 0.062 by 0.062 | 199.0, 52.0; 297.1, 47.8; 124.6, 55.5 |
| Clock plates, 3 | 0.867, -3.082, 1.013; 3.063, -0.516, 1.010; -3.009, -1.648, 1.027 | 0.204 by 0.050 | 202.6, 54.7; 112.6, 54.7; 282.6, 45.0 |
| Runway lights panel | -2.963, -1.009, 0.962 | 0.282 by 0.225 | 294.4, 45.9 |
| Radar knob panel | -2.836, 0.261, 0.864 | 0.338 by 0.101 | 293.4, 44.8 |
| Recorders | -2.983, -0.028, 0.997 | 0.117 by 0.133 | 293.8, 46.3 |
| Visual range | -2.234, -2.560, 0.944 | 0.240 by 0.166 | 248.9, 50.1 |
| Unit beside the black handset | 2.841, -0.671, 0.853 | 0.081 by 0.103 | 113.1, 53.6 |
| Jack panels, 4: the photo's face looks into the room | 1.593, -2.359, 0.711; -0.223, -2.359, 0.711; 2.433, -0.987, 0.711; -1.831, -2.190, 0.720 | 0.242 by 0.071 | 202.6, 0; 202.6, 0; 112.6, 0; 249.1, 0 |

**Papers** lie on the desk, 0.002 m over it (D): plans at 1.09, -2.54, 0.36 by 0.24, then 0.68, -2.54, 0.31 by 0.24, then 1.53, -2.53, 0.27 by 0.20. Tables at -0.32, -2.53, 0.31 by 0.22, then -0.71, -2.60 and -0.71, -2.47, each 0.19 by 0.10, then 2.57, -1.18, 0.22 by 0.13, read from bearing 112.6.

**Keyboards,** for the shared builders (D, moved where the table above says so): the middle of the key plate's foot and the bearing it looks to, that of the person before it.

| Keyboard | X, Y, Z | Looks to |
|---|---|---|
| Radar, bearing 338 | 2.120, -2.260, 0.764 | 155.6 |
| Radar, bearing 45 | -1.048, -2.567, 0.764 | 202.1 |
| Flight data | 2.564, -1.995, 0.764 | 123.6 |
| Computer, the middle of the dark top | 1.947, 1.079, 1.084 and 0.139, -2.604, 0.780 | 247.6 and 202.6, both 86.8 up |

## Used again

Each thing was laid over the same thing of Oakland's or San Jose's by 4,000 points on its surface, and the share within 2 mm counted, both ways (D). 678 of 942 pieces of more than 8 faces also have a twin of Oakland's by count, area and edge length.

| Thing | Same surface | So |
|---|---|---|
| **Chair** | 100 and 100 percent, 41,078 faces each | `build_chairs`, `seat_and_back` |
| **Voice panel** | 100 and 100 | `voice_core`, `framed`, `small_screen` |
| **Orange radio** | 100 and 100 | `build_radio` |
| **Sink** | 100 and 100, 34,397 faces each | Oakland's cut and its plates round the bowl |
| **Lamp** | 100 and 100 with San Jose's, 56 and 68 with Oakland's | `build_lamps`, as San Jose calls it |
| **Flight data keyboard** | 96 and 98 | `build_flight_keyboard` |
| **Computer keyboard and mouse** | 94 and 94 | `build_keyboards_and_mice` |
| **Office monitor on bearing 245** | 93 and 92, 33,149 faces each | `build_office_monitors`, neck 0.311 |
| Office monitors on 265 and 292 | under 45 | The same kind, larger: frame 0.470 by 0.400, screen 0.4295 by 0.3595, foot 0.303 under its middle |
| **Radar keyboard** | 74 and 74, 6,914 faces each | The same plates and keys, but **the ball stands to the right of the keys,** its middle 0.196 to the right |
| Deep radar monitor | 62 and 86 | The same housing with a mount that goes: `radar_monitor`, `foot_of` |
| Radar knob panel | 82 and 42 | The same front, no box behind: `panel` |
| Extinguisher | 85 and 85, equal areas | Taken as the same, as at San Jose |
| Light gun, strip holder | 89 and 93 with San Jose's | Kept as they are |
| Wind display | 94 and 53 | The same front: `small_screen` over a plate |
| Strip printer, copier, telephone, knob unit, information screen | under 70 | Different |

## Cutting, in this order

San Jose's six steps before "Smooth shading" hold, with these numbers:

1. Read, move into cab coordinates, swap two corners of every triangle, drop faces under 1e-9 square metres.
2. Drop what "Goes" names. Move what "Moved" names. Cut the room off at a 3.24 and b 3.59, the partition too.
3. Drop the letters by paint and size, group by group.
4. Drop what nobody sees, with the eye at 1.76, a grid of -2, -1, 0, 1, 2 inside r 2.4 at Z 1.16, 1.76 and 2.46, and the same 36 views from outside. Our walls in the drawing: at Z -0.19 a 3.30, at 1.16 a 3.30, at 3.31 a 3.85, at 3.83 a 4.00. **Board, sill and stair floor belong in it too.**
5. Drop the back paint (`two_sided`).
6. Replace what is built anew. Weld, then cut, one object and one paint at a time.
7. Smooth shading with hard edges over 38 degrees, new normals. Join all copies into the meshes of their material.

A cut piece that shows a tear, a hole or a spike is rebuilt or gets the reserve.

## Refitting

- **Board:** one closed run of eight upright faces looking inward, a 3.24, b 3.59, from Z -0.86 to 1.14. It replaces his lining: over the desks it is 0.38 m high, in the raised corner, the open corner beside the counter and the stair it shows down to the floor. Paint `#707276`, its own and the casings': a little lighter than the housings (owner).
- **Sill:** one closed eight-sided ring. In section: 3.17, 1.14; 3.285, 1.14; 3.285, 1.18; 3.17, 1.18 (a, Z), b = a + 0.35. Paint `#5A5D60`, a 0.005 m bevel on the inner top edge. It stands 0.02 m over our glass foot, as in both other cabs, and 0.015 m inside the glass.
- **Casings,** a box round each of our posts under the sill, from the board's foot (Z -0.86) to Z 1.18, in the board's paint. Eight at the corners, on bearings 52.2, 83.1, 142.2, 173.1, 232.2, 263.1, 322.2 and 353.1: inner face at r 3.60, 0.19 wide. Four on 22.6, 112.6, 202.6 and 292.6: inner face at r 3.14, 0.14 wide. Each runs back into the board. Our posts stand on them. **The eight at the corners lean as the posts do:** under the glass a post's foot goes 0.038 m a metre toward the short side, 0.13 m off the corner's line at Z -0.21 (T). Upright, 0.19 m wide, they let the post show beside them.
- **Partition:** it runs on over the sill to a 3.24 and is closed there by an upright face from Z 1.18 to 1.522.
- **Consoles:** their back slopes are cut at a 3.24 too, and close against the board.
- **Counter:** cut at a 3.24, its splash boards go. The sink's hole moves with the sink; close the old one.
- **Ceiling:** one level face looking down at Z 3.35, eight-sided, a 3.20. From its edge a **closing strip** falls outward to a 3.835 at Z 3.305, 0.015 m inside our glass head. At Z 3.32 a line of sky showed under our header (W). Our own ceiling lies 0.03 m over the new one.
- **The light gun** gets a cord 0.01 m thick, six sides, from 2.00, -1.26, 3.30 to the ceiling.
- **No part of the cab comes through our tower:** up to Z 1.16 every corner stays inside a 3.29, from there to 3.31 at least 0.01 m inside a = 3.30 + 0.256 (Z - 1.16), b = a + 0.35. Nothing is higher than Z 3.36.

**Devices that hang in the air** (D, from rays straight down after the moves; contact at the side is not measured). Those standing 1 to 5 mm over the desk are let down onto it.

| Thing | Gap down | Do |
|---|---|---|
| Radar monitors, 2 | rebuilt; the housing ends 0.017 and 0.006 over the desk | A block each, `foot_of` |
| Radar keyboard on bearing 45 | 0.013 | Let down |
| Information screen | 0.013 to the slope | Let down |
| Radar knob panel, speaker | none: their nearest points lie 0.001 and 0.003 over the slope, measured square to it | Rebuilt where they lie, square to the slope and 0.004 over it. Straight down their plates would sink into the wood |
| Pale handset | 0.043 to the slope | Let down |
| Lamps | their necks end 0.03 to 0.07 under the ceiling | Neck as in the table |
| Extinguisher and hand cleaner | hang on their board and their post | Keep |

**Holes** (D, from the eye with nothing new in place), all closed by the board and one floor:

- The slot between desk and wall, 10 to 17 degrees down, on all bearings. The board closes it.
- The corners on bearings 150 to 180 and 225 to 240, 14 to 30 degrees down, where his lining stood. The board closes them.
- **The stair, bearings 120 to 150, 10 to 45 degrees down.** Between its last tread, the parapet and the counter DN has a gap to the sky. Close it with one level floor at Z -0.86 under stair and gap, out to the board, paint `#17191B`, and an upright face under the counter's edge down to it.

With these in place no ray from the eye or from 1.5 m beside it on X and Y finds the sky below the sill (W).

# Monitors

**Eight monitors, each a mesh and a material of its own, both with the name below.** Each is one flat rectangle of two triangles, 1 mm before its housing, texture corners at 0 and 1, upright as the person before it sees it. "Faces" is the bearing it looks to, "up" how far it leans back.

| Name | Middle X, Y, Z (D, moved) | Wide by high | Faces, up | Picture |
|---|---|---|---|---|
| `monitor_020_info` | 0.1075, -2.8841, 0.9215 | 0.2922 by 0.2262 | 202.2, 38.5 | info |
| `monitor_045_radar` | -1.2059, -2.9675, 1.0297 | 0.3981 by 0.3329 | 201.6, 15.0 | radar |
| `monitor_102_lights` | -2.9067, -0.5334, 0.9122 | 0.4065 by 0.2950 | 293.8, 46.3 | lights |
| `monitor_245_desk` | 1.3424, 1.4615, 1.3800 | 0.3307 by 0.2768 | 112.6, 0 | desk |
| `monitor_265_radar` | 1.8442, 0.9519, 1.3718 | 0.4295 by 0.3595 | 247.6, 0 | radar |
| `monitor_292_radar` | 2.9948, 0.0086, 1.0670 | 0.4295 by 0.3595 | 112.6, 0 | radar |
| `monitor_328_flight` | 2.7886, -1.9463, 0.9434 | 0.4215 by 0.3370 | 120.4, 15.0 | flight |
| `monitor_338_radar` | 2.3565, -2.3649, 1.0409 | 0.3981 by 0.3329 | 155.0, 15.0 | radar |

- Four radars share one image: eight materials, five images.
- From the eye one sees the back of 265, and 245 from the front.
- `monitor_020_info` is the one that nothing may stand before.

**Small screens** in the material `screens` (D). Voice panels are laid square to their case.

| Kind | Middle X, Y, Z; faces, up | Wide by high |
|---|---|---|
| Voice, 4 | -0.551, -2.860, 0.939; 202.6, 28.1. 1.406, -2.860, 0.939; 202.6, 28.1. 2.878, -1.310, 0.882; 112.6, 54.9. -2.576, -2.039, 0.937; 249.2, 23.7 | 0.190 by 0.146 |
| Wind, 2 | 0.866, -2.906, 0.893; 202.6, 50.5. -2.918, -1.639, 0.945; 282.6, 44.9 | 0.157 by 0.114 |
| Clock, 3 | In the middle of the three plates | 0.120 by 0.024 |
| Visual range, 1 | On its panel, 0.027 over its middle | 0.199 by 0.052 |
| Printer, 2 | 2.601, -1.615, 0.926; 123.1, 18.4. 1.948, -2.621, 0.930; 202.6, 18.4 | 0.068 by 0.015 |

# Pictures

The file holds 829, all used. **Out in any case:** marks and names of picture agencies and makers, the installation drawing, the duty board, airline data, other airports' names and runways, real weather and notices, serial and phone numbers.

"Turned" means mirrored in the file: it is turned over from left to right in the cut. **Boxes to paint over are in the file's own picture, before it is turned,** left, top, right, bottom, from 0 to 1, as `PHOTOS` takes them.

| Number | What it is | Do |
|---|---|---|
| 0, 440, 441 | Outer walls and roof; ceiling | Go; `ceiling` drawn |
| 1 to 7, 415 to 420 | Striped and brushed metal | `cab_metal` |
| **8, 98** | Wood, named like a texture library's | Out; `wood` drawn; the desk's front edge plain `#6E4A38` |
| 9 to 91, 489 to 825 | Single keycaps, crops and photos of the radar keyboard | Out; `radar keys` drawn |
| **92** | Front of the radar knob panel | **Keep,** 768 by 230 px. Paint over the tags at 0.005, 0.010, 0.101, 0.130 and 0.485, 0.812, 0.542, 0.962 in `#141517` |
| 93, 411, 438 | Its knobs | Plain `#232426` |
| 94 | Hand cleaner with its maker's name | Out; plain `#D9DAD8` |
| 95, 96 | Carpet; stair covering | `carpet` drawn; plain `#17191B` |
| 97, 126, 127 | Makers' names | Out, with their plates |
| **99, 100** | **Screw heads, 100 with an agency's mark** | **Out;** `#9EA3A6` |
| 101, 102, 104, 129, 374, 453, 454 | Papers on the desk: spacing tables, airport diagram, departure procedures, ILS and safety areas, runway distances | Out; `paper plan` and `paper table` drawn |
| **103** | **Colourbox mesh** on the speakers | **Out;** plain `#2A2C2E` |
| 105 to 121, 421 to 426 | Emergency radio with its maker's plate and phone number | Out; plain orange |
| 122 to 125, 128 | Strip printer | Out; front `#2A2C2E`, window from `screens` |
| **133** | Recorder panel, turned | **Keep,** 176 by 200 px. No name on it |
| 130 to 132, 134 to 137 | Scraps of it | Out |
| **138** | Altimeter | **Keep,** 96 by 96 px |
| 139 to 200, 202 to 346, 348, 350 to 358, 367 to 372, 376 to 408, 446 to 449, 456 to 483, 486, 488 | Scraps of the panels' sides; one with a handwritten note (446), one marked "POSITION 1" (204) | Out; sides as their panel |
| **201** | Front of the jack panels | **Keep** 0.025, 0.33, 0.585, 0.585, at 254 by 58 px |
| 347, 485 | Second photos of the wind dials | Out; 349 and 487 serve both pairs |
| **349** | Wind direction dial | **Keep,** 144 by 144 px |
| **487** | Wind speed dial | **Keep** 0.02, 0.01, 0.97, 0.96, at 144 by 144 px. Paint over the maker's name at 0.29, 0.69, 0.75, 0.785 and the model at 0.38, 0.255, 0.64, 0.325 in `#1B1C1E` |
| 359, 827, 451 | Timer; thermostat with another's display | Out; `#9EA3A6`; box `#D9DAD8` with a display `#8E9AA6` |
| 360, 437 | Flight data screen with a maker's name | Replace: `flight` |
| 361 to 363, 373, 828 | Extinguisher's label, arrow, storey sign, door, poster | Out; label a plain `#D9DAD8` band |
| 364 to 366 | Back of the radar monitors | Out; Oakland's back |
| **375** | Wind display | **Keep** the screen alone, 0.11, 0.11, 0.89, 0.84, at 220 by 160 px. The maker's name lies outside that crop |
| **409** | Unit beside the black handset | **Keep,** 90 by 114 px. Paint over the maker's name at 0.14, 0.85, 0.46, 0.945 and the model at 0.08, 0.055, 0.43, 0.115 in `#0A1725` |
| 410 | Monterey's information screen with weather and a notice | Replace: `info` |
| **412** | Computer keyboard | **Keep,** 488 by 148 px, with the three boxes of Oakland's picture 385: it is the same picture |
| 413, 414 | Small marks on the devices | Out |
| **427 to 436** | **Installation drawing of the cab's radar equipment** | **Out** |
| **439** | **Duty board with a person's name** | **Out;** `desk` |
| 442 | Clipboard | Plain `#A98A66` |
| 443 | Voice panel with frequencies and lines of Los Angeles | Replace: in `screens` |
| 444 | Visual range panel of another airport, parts blanked | Out; 455 lies under it |
| **445** | Runway lights panel, turned | **Keep,** 480 by 383 px. Paint the three paper tags of another airport over at 0.922, 0.160, 1.0, 0.240, then 0.922, 0.330, 1.0, 0.410 and 0.922, 0.490, 1.0, 0.570, each `ROUND_ABOUT` |
| 450 | Airfield lights screen of Sacramento | Replace: `lights` |
| 452 | Another map, back paint of the radars | Out |
| **455** | Visual range panel, turned, set to runways 02 and 20 of another airport | **Keep,** 300 by 208 px. Paint the display over at 0.085, 0.185, 0.915, 0.495 in `#0A0C14`; its digits come from `screens` |
| 484 | Flag on the propeller | Goes with it |
| **826** | **Monterey's radar map with the coast. No callsigns; small figures at its rim** | **Keep,** worked over: `radar` |

The kept list is **92, 133, 138, 201, 349, 375, 409, 412, 445, 455, 487, 826** and no other. All boxes were tried on the pictures and read (W).

## What the script draws

The rules of Oakland's brief hold: brightness lies in the picture, **no channel passes `#A8A8A4`,** capitals from strokes, a bar where a letter would be under 6 px high.

| Image, px | Content |
|---|---|
| `radar` 1024 by 1024 | Picture 826, cut to 0.16, 0.03, 0.80, 0.99. Paint the top 0.03, the left 0.02 and the foot 0.02 of that part black, so that no figure of the rim is left. A pixel whose brightest channel is over 30 is line: at 40 the large circles had gaps, and at 30 nothing new comes up; brought to 1024 by 1024 a line is 3 px wide. Lines `#7E8A80` on `#050606`. Five targets as Oakland's, without callsigns, at 590, 520; 690, 540; 830, 575; 380, 300; 650, 730 |
| `info` 1024 by 1024 | `draw_info` with "MONTEREY ATCT", 13 letters, narrowed as San Jose's |
| `lights` 512 by 512 | `draw_lights` with the two runways below, fitted into 0.10 to 0.75 across and 0.20 to 0.85 down |
| `desk` 512 by 512 | `draw_desk` |
| `flight` 512 by 512 | Black `#050606`. Nine rows of green bars `#3C7A34`, 0.012 high, from 0.06 to 0.55 down, each of three to five bars; one level line at 0.86; one short bar under it. No letters |
| `screens` 512 by 512 | Voice panel, wind display from 375, clock "12:00:00", printer's window, and the visual range: "10R 6500" over "28L 6500" in `#8FA0A4` on `#0A0C14` |
| `pictures` 1024 by 1024 | The kept photos but 375 and 826, `radar keys`, `paper plan`, `paper table`; 6 px of its own edge round each |
| `carpet` 512, 1.0 m | As San Jose's |
| `wood` 512 by 1024, 0.45 by 0.90 m | Long, slightly waving grain in `#70533D`, 5 L\* up and down, no knot and no mark that repeats at 3 m. Upright on fronts, along the edge on desks |
| `ceiling` 256, 0.61 m | As Oakland's |

Ten images. No `laminate`: every desk here is wood.

**Runway ends from the tower,** bearing and metres (W): 10R at 320.1, 541 and 28L at 105.1, 1,865; 10L at 80.2, 738 and 28R at 99.4, 1,735.

**`paper plan`:** white `#D9DAD8`, the two runways as strokes from the ends above, 5 and 3 px, `#3A3C3E`, a frame line, three grey bars at the lower right. **`paper table`:** the same white, a frame, five rows by six columns of grey bars `#8F9498`. Both are paint and give no light.

**Keys of the radar keyboard:** San Jose's table of colours holds (D: the same rows here).

**Places in `pictures`,** left, top, wide, high (C): radar panel 6, 6, 768, 230; paper plan 786, 6, 226, 150; paper table 786, 168, 96, 68; radar keys 6, 248, 512, 480; lights 530, 248, 480, 383; computer keys 530, 643, 488, 148; visual range 6, 740, 300, 208; recorders 318, 803, 176, 200; wind direction 506, 803, 144, 144; wind speed 662, 803, 144, 144; altimeter 818, 803, 96, 96; handset unit 926, 803, 90, 114; jack panel 506, 959, 254, 58.

**Places in `screens`:** voice 6, 6, 330, 253; wind 6, 271, 220, 160; clock 348, 6, 158, 37; visual range 348, 55, 158, 40; printer 348, 107, 158, 63.

# Materials and light

Fifteen materials, all opaque, single-sided, metallic 0, reflection 1: `cab_plain`, `cab_metal`, `pictures`, `carpet`, `wood`, `ceiling`, `screens`, with the roughness of Oakland's table, and the eight monitors.

| His paint | Seen area (D) | Ours (C) |
|---|---|---|
| Wood, picture 98, `#663C15` | 31 m² | `wood`, `#70533D` |
| `#838383` chair shells and arms, copier | 6.2 m² | `#838486` |
| `#C0D7F1` stair walls, parapets, counter's front | 5.0 m² | `#9CA9B5`: his pale blue, darker |
| `#000000` chair backs, frames, knobs | 3.3 m² | `#232426` |
| `#FFFFFF` plates, paper, small housings | 2.9 m² | `#D9DAD8` |
| `#686868`, `#656565` housings, skirting | 4.2 m² | `#6A6C6E` |
| Board and casings, new | | `#707276` |
| `#9D9D9D`, `#999999` office monitors, keyboards | 2.5 m² | `#9EA3A6` |
| `#8FBDDB` seat and cushion of the fifth chair | 0.5 m² | `#7A9CB4` |
| `#FF8E00` radios | 0.2 m² | `#C8622A`, as Oakland's |
| `#DA6666` extinguisher's board | 0.2 m² | `#A5292B` |
| `#F0DDC0` knob units | 0.1 m² | `#CFC6B2` |
| Any other colour | under 0.5 m² each | Same hue; C\* at most 40, L\* from 25 to 85 |

- **The wood `#7A5A42` and the walls `#A9B7C4` first chosen came out too light in the app,** at L\* 39.5 and 75 in the sun; both paints are darker by about a sixth in linear light now.
- **The wood is lighter and greyer in the file than DN's.** The app's tone curve darkens a dark brown and makes it stronger: his `#663C15` would show at C\* 37, ours at about L\* 30, C\* 30 (W, by the look guide's curve and Oakland's measured desks).
- Corner shading as Oakland's: reaching 0.6 m, spread from 0.60 to 1.0, in the vertex colour.
- **What glows:** the eight monitors and `screens`, by day and by night. Lamps are off, lens `#8F9498`. The lit keys of 445 and 92 and the altimeters' digits are paint.

**In the app,** medians over a patch, at noon and at night with darkening on. Oakland's ranges but for the rows marked (C), whose surfaces its room does not have:

| Surface | Noon, L\* | Night, L\* |
|---|---|---|
| Desk tops, consoles, fronts: wood (C) | 22 to 36, C\* at most 34 | 3 to 11, C\* at most 14 |
| Counter by the south window (C) | up to 48, a sheen | as the wood |
| Board, casings and sill | 20 to 40 | 3 to 12 |
| Carpet | 12 to 26 | 2 to 8 |
| Stair walls and parapets (C) | 50 to 70 | 7 to 18 |
| Ceiling | 8 to 22 | 2 to 8 |
| Lightest part of any screen | 60 to 70 | 60 to 70 |

By day the sunlit ground outside is at least 15 L\* lighter than the consoles, where the ground allows it. At night no neutral surface passes C\* 8; the wood is not neutral.

# Seen from outside

Oakland's section holds. Here in particular: the radar monitors, the flight data screen, the voice panels and the information screen are closed behind. The partition's end and the backs of the consoles stand 0.05 m or more behind our glass. Sill and closing strip meet it within 0.03 m.

# Building and judging

San Jose's section holds, with `.tmp/routed/kmry-cab` as the folder. The memory limit of 6 GB holds too: a table of all distances between points of two pieces is what broke it.

The stills draw `tower.glb` with the cab, the cab at height 16.34, 0.85 m from the tower's origin toward 22.6, and turned by 180 degrees against the tower's axis of 112.6.

## Stills

Day is noon, sun on bearing 180 at 50 degrees; "low" is bearing 255 at 6 degrees; night has only the screens.

| Still | Camera, in cab coordinates | Judged on |
|---|---|---|
| **1. As the app opens,** day, low, night | Eye 0, 0, 1.76; bearing 97.6, 4 down; 60 wide, 16 by 9 | The main view: board, sill, posts on their casings, runways free |
| **1b. The runway,** day, night | The same eye, bearing 22.7, 4 down | No device before 10R/28L |
| **2. At the desk,** day, night | The same eye, bearing 22.7, 27 down | Long console, papers, chair, carpet |
| 3. Full turn | The same eye, 12 stills every 30 degrees from 22.6, 12 down, 62 wide | No hole, torn piece, back paint or name |
| 4. Straight down and around | Bearings 0, 90, 180, 270, 50 down, 80 wide | Stair closed, gap beside the counter closed |
| 5. Up | Bearings 67 and 247, 30 up, 80 wide | Ceiling, strip, posts, light gun; no sky over the glass |
| 6. Chair, close | Eye 0.20, -1.40, 1.26; aimed at 1.26, -1.24, 0.5; 55 wide | Foot ring round, post whole |
| 7. Corner on bearing 338 | Eye 1.50, -1.40, 1.70; aimed at 2.60, -2.50, 0.85; 75 wide | Monitor, both keyboards, printers, nothing through the wall |
| 8. Raised corner | Eye 0.60, 0.40, 1.80; aimed at 1.70, 1.00, 0.90; 70 wide | Backs without names, telephone, partition |
| 8b. Behind it | Eye 2.90, 2.00, 1.85; aimed at 1.80, 0.80, 0.80; 80 wide | Radar screen, keyboard, chair on its floor |
| 9. Kitchen | Eye 0.10, 1.30, 1.80; aimed at 0.10, 3.00, 0.70; 80 wide | Sink, radio, copier, board |
| 10. Bearing 112 | Eye -1.70, -0.40, 1.70; aimed at -3.10, -0.40, 0.80; 80 wide | Panels, alarm, no letters |
| 10b. Corner on bearing 68 | Eye -1.60, -1.60, 1.70; aimed at -2.70, -2.60, 0.85; 75 wide | Visual range, thermostat, dials |
| 10c. Stair | Eye -0.60, 1.00, 1.80; aimed at -2.70, 1.60, 0.30; 80 wide | Treads, floor, board, extinguisher |
| 11. From outside, day and night | From 40 m on bearings 20, 110, 200, 290 at the eye's height, and on 22 from 300 m, 50 m over ground | Backs closed, sill and head tight, no dashes on the fascia |
| 12. Plan | Straight down from Z 2.7, 8 m wide, ceiling hidden | Every group in its place |
| 13. The sheets | `pictures`, `screens` and the five monitor images, full size | No name, real paper, callsign or watermark |

**For the owner, from the app:** 1 by day and night, 1b, 2 by day, 8, and 11 from 40 m.

## Gates: the build fails without them

On the GLB read back from disk. The numbers are Oakland's.

1. At most 145,000 triangles and 8.5 MB; at most 15 materials and 10 images; no side over 1024 px.
2. Every material single-sided, opaque, metallic 0; no required extension; no normal map.
3. Each group at or under its budget, reserve named where it was spent.
4. No face under 1e-9 square metres, no corner normal turned against its face, no equal face stored twice.
5. **Winding:** a ray straight down at 0, 0 meets `carpet` at Z 0; one straight up there meets `ceiling` at Z 3.35; one level outward from the axis on bearing 22.6 at Z 0.3 meets `wood` at r 2.630 within 0.02.
6. **Closed downward:** from the eye, rays every degree round and every degree from 10.2 to 89 down all hit the cab; from 1.5 m beside it on X and Y, from 20 to 89 down.
7. **Free outward:** from the eye, rays every degree round from 4.0 down to 17.5 up hit nothing of the cab, and on bearings 296 to 236 through north from 8.4 down.
8. **Closed upward:** from the eye, rays from 22.2 to 89 up all hit ceiling, strip, lamps, light gun or cord, none of them under Z 2.85.
9. Inside our tower: the limits under "Refitting"; the sill's outer edge a 3.285 and b 3.635 at Z 1.18 within 0.005; ceiling 3.35 within 0.005; nothing over 3.36.
10. Sight: the lowest free ray lies 10.0 degrees down on bearings 22.6, 112.6 and 202.6, and 9.1 on 67.6 and 157.6, each within 0.15.
11. **Monitors:** exactly the eight names, each one mesh with one material of its name used nowhere else; place, size, texture and rays as at Oakland; no ray from the eye to `monitor_020_info` meets anything else.
12. Light only in `monitor_*` and `screens`, factor 1; no pixel over `#A8A8A4` in any channel.
13. Five chairs, 5 lamps, two radar keyboards, three office monitors, two deep radar monitors, four voice panels, two radios, four jack panels, each within 0.02 m of its place.
14. Vertex shading between 0.60 and 1.0.
15. **Pictures:** the list opened and kept is 92, 133, 138, 201, 349, 375, 409, 412, 445, 455, 487, 826 and no other.
16. No person's or maker's name in the text of the GLB, both scripts, the shared `cab_*.py` and `manifest.json`. `cab-names.txt` gets the hash of the surname on picture 439.
17. `manifest.json` after all KMRY scripts install, in any order: `cab` right after `tower`; the entry above; the author; version 1.1.0; `heightAboveGround` 18.1 and `height` -7.4; `removes` unchanged; every GLB but cab and tower byte for byte the same. `check_scenery.py --strict scenery/KMRY` passes.
18. **Five gates are proved by breaking them:** leave out the swap of the winding (5 must fail); leave out one side of the board and sill (6 or 10); give one monitor its neighbour's material (11); leave out a lamp (13); open picture 439 as well (15).
21. **Casings:** a level ray from the axis at Z 1.10 on each of the twelve bearings of the posts meets the cab at r 3.61 or nearer at a corner and r 3.15 or nearer in the middle of a side, so that no post of the tower comes through. On all but 52.2, 263.1 and 292.6, where two chairs and a monitor stand before it, what it meets is the casing; on those three a ray from 0.02 m before the casing meets it. From eight places in the room no ray reaches the inner edges of a post under the sill.

Gates 19 and 20 are Oakland's alone: here are no keys of that kind and no microwave.

**No gate reads letters made of triangles.** Look at every device from half a metre: the fire alarm, the knob units, the backs of the office monitors, the copier, the radar monitors and the speaker's label first.

## Stages

Each run ends with a build that passes its gates and a note of what is open. About 100 calls each at most.

| Run | Build | Judged on |
|---|---|---|
| **1. Cut and place** | `tower.py` with its second glass; `cab_cut.py`; `cab.py` with room, moves, board, sill, casings, ceiling, plain paints, chairs, all that is kept | Oakland's and San Jose's `cab.glb` byte for byte the same; stills 1 to 6, 9, 10c, 12; gates 2, 4 to 10, 21 |
| **2. Rebuild** | Monitors, keyboards, voice, knob and other panels, lamps, radios, blocks, backs, budgets | Stills 3, 4, 7, 8, 8b, 10, 10b, 11; gates 1, 3, 11, 13 |
| **3. Pictures and paint** | The kept photos, all drawn images, materials, shading, light | Stills 1, 2, 7, 10, 13; gates 12, 14 to 16 |
| **4. Install and look** | Manifest, `CREDITS.md`, proofs by breaking, stills in the app, lessons in `docs/modelling/kmry.md` | Stills in the app; gates 17, 18; the table of L\* |

### Shared functions this cab uses

- **`cab_source.py`:** `Source`, `Lookout`, `place`, `pieces`, `cut_plane`, `step_down`, `our_tower`, `seen_from_anywhere`, `seen_alone`, `two_sided`, `seat_and_back`, `outer_bowl`, `RadarMap`, `write_photos`.
- **`cab_devices.py`:** `build_chairs`, `chair_collars`, `radar_monitor`, `foot_of`, `block_under`, `build_office_monitors`, `voice_core`, `framed`, `small_screen`, `build_radar_keyboards`, `build_flight_keyboard`, `build_keyboards_and_mice`, `panel`, `build_radio`, `build_lamps`, `lowered`. Not `build_printer`, `build_microwave` and `build_radar_panel`.
- **`cab_parts.py`:** `Frame` with sides at two distances, `on_ring`, `halved`, `build_carpet`, `plates_round`, `sill_ring`, `ceiling_and_strip`, `shared_parts`, `pegs`, and the rest of the building kit.
- **`cab_screens.py`:** `draw_info`, `draw_lights`, `draw_desk`, `draw_screens`, `draw_tiles`, `draw_pictures`, `draw_visual_range`, `build_monitor`.
- **`cab_gates.py` and `cab_glass.py`** whole.

### What `common/` takes for this cab

All of it is there, and Monterey's scripts pass their own values:

1. **Radar keyboards:** `build_radar_keyboards` takes a `RadarKeyboards`, whose `ball_right` puts the ball on the right. Oakland's and San Jose's is on the left.
2. **Office monitors:** `build_office_monitors` takes an `OfficeShape`: `outer` and `inner`, half as wide and high as frame and screen, and `neck`.
3. **Chairs:** a place of `build_chairs` is X, Y, the turn and the floor under the chair, over the carpet. `chair_collars` takes the same places.
4. **Radar map:** `write_photos` and `radar_lines` take a `RadarMap`, with the part that is used, what of it is painted black, and `shrink` for a map that is not twice as wide as it is drawn.
5. **The sink:** `outer_bowl` in `cab_source.py` takes the bowl's middle and rim, and `plates_round` in `cab_parts.py` makes the plates round its hole.
6. **Sill and ceiling:** `sill_ring` and `ceiling_and_strip` in `cab_parts.py` take the frame and their levels. The sill's section is its inner foot, outer foot, outer head and inner head, and the bevel is an argument.
7. **The visual range's digits:** `draw_visual_range` in `cab_screens.py`, on the sheet that `draw_screens` gives back.

**`CREDITS.md`,** beside Oakland's section: `scenery/KMRY/cab.glb`; "Tower cab by DN, used and changed with the author's permission"; changed by TowerCab 3D: cut from 687,326 triangles, fitted into the measured tower, screens and signs redrawn; recreated by `scripts/scenery/kmry/cab.py` from the author's file, which is not published.

# In the app

- The app needs no change. The six points in Oakland's brief, "What the app is taken to do", hold.
- **Check with terrain flattening on and off.** The app draws the ground 14 m lower with it on ([what the tower taught](../kmry.md#the-ground-and-the-eye)); the eye must stand 18.10 m over the model's origin in both, and the cab with it.
- Look at runway 10R/28L from 320 to 105 in both cases: no device before it.
- Look at the twelve casings, by day and at night: the tower and the cab get different light, so a post that comes through shows as a strip of another tone.
- Look at the ceiling's edge for flicker: ours lies 0.03 m over it.
- Take the L\* of "Materials and light" from the app, never from Blender.

# Chosen here

No source settles these. Each can be changed without touching the rest.

1. **The carpet at 16.34 m,** 1.76 under the eye, with an upright board of 0.38 m between desks and sill. At 16.6 m, which the dossier infers, the radar monitors would reach up to the near edge of the runway.
2. **San Jose's shelf is not taken:** there DN's room was too small, here it is too large. The room is cut at a 3.24 instead, desks and consoles stay in place, and the things under "Moved" go inward.
3. Turn 292.6: from the runways, the stair and the package's heading, not confirmed by DN.
4. The ceiling at Z 3.35, 0.78 lower than his, with the closing strip, as at San Jose; the lamps lowered with it. It is lower over the carpet than in the other cabs, since our measured tower has no more room.
5. Casings round our posts under the sill, in the board's paint. **The owner ruled on 29 December 2026:** the grey board stays, a little lighter, and the strip printers stay grey as built. Hence the board's own `#707276`, while the housings keep `#6A6C6E`.
6. The two orange radios on the desk beside the radar and on the kitchen counter; the light gun inside our glass, on a cord.
7. The propeller with the flag, the small door, the storey sign, the poster and the arrow sign go. Extinguisher, hand cleaner and clipboard stay.
8. The fifth chair as high as the others, with a blue seat.
9. Version 1.1.0, though 1.0.0 is not published.
10. All budgets by group and the reserve; an aim of 88,000 triangles, well under the ruled figure, since nothing here needs more.
11. Eight screens count as monitors, named by bearing and kind; "flight" is a new kind.
12. All screens redrawn but the wind display and the radar map, which carries no callsign and shows Monterey's own coast.
13. The visual range shows Monterey's main runway: 10R and 28L.
14. Papers stay on the desk as drawn sheets without words.
15. Wind dials, altimeters, runway lights panel and handset unit keep DN's photos, painted over where named.
16. The wood `#70533D`, lighter and greyer in the file than his; the pale blue of the stair walls darker; the L\* ranges for both.
17. The side of each picture in its sheet, and the sizes of the kept photos.
18. The extinguisher taken as Oakland's, on equal counts and areas.
19. b = a + 0.35 on every level, though our glass foot has 0.36.
