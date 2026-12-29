# Brief: KSMF tower cab

Issue TC3D-748 (Bring in DN's tower cab for KSMF), part of TC3D-715 (Bring in DN's tower cabs for KSFO, KSJC, KSMF, KLAX and KMRY). The inside of Sacramento's tower cab: DN's textured original, cut to a budget and fitted into our measured tower. It is the fourth cab, after [Oakland's](koak-cab.md), [San Jose's](ksjc-cab.md) and [Monterey's](kmry-cab.md).

Read first: [the way a cab is brought in](../README.md#bringing-in-another-authors-tower-cab), [what Oakland's taught](../koak.md#tower-cab), the [look guide](../../scenery-art-direction.md), and the [record of the owner's choices](../../plans/canvases/tc3d-716-tower-cab/README.md). Where this brief differs from them, this brief wins. What the three briefs settled is named here by its section and holds.

- **Basis letters:** **D** is measured on DN's file for this brief, **T** is taken from `scripts/scenery/ksmf/tower.py` or its GLB, **W** is worked out from the two, **C** is chosen here and listed under "Chosen here". A number without a letter in a table has that of its column or row.
- **This model is an interior:** San Jose's brief says at its head which rules of the look guide do not hold for it.
- **The credit is "Tower cab by DN"** in every file, comment and picture. DN's full name is written nowhere.

| | |
|---|---|
| Scripts | `scripts/scenery/ksmf/cab_cut.py` (reads DN's file) and `scripts/scenery/ksmf/cab.py` (builds, measures, stills, installs) |
| Output in `scenery/KSMF/` | `cab.glb`, `role: cab` |
| Source | `smf-atct.glb` in the folder `derived` that the issue names: 80,045,928 bytes, SHA-256 `4dd245650c305a9a6b703d082828b82422fa754f815a9f02dddce98a51ac6b67` |
| Origin | On the tower's axis, at the top of the carpet |
| Triangles, size | Aim 111,000, limit 145,000 (ruled); aim 6.5 MB, limit 8.5 MB |
| Pieces meant to float free | None. Both fans end in the ceiling |

**The source is untrusted and stays outside the repo,** as in San Jose's brief.

# The seven findings that shape the work

1. **The plan is regular.** His room and our tower are both five-sided, two panes to a side: ten panes, five sides 72 degrees apart (D, T). His lining stands 3.39 m from one axis on all five sides, within 2 mm. The survey took the panes for ten sides of different length.
2. **Every face is wound the wrong way round,** as in the other files (D). Swap two corners of every triangle and drop the stored normals. Writing then reads right, so the room is not mirrored.
3. **Faces lie on each other** (D): 482,486 are stored twice, 139,270 once, about 32,000 more often. 9,306 are under 1e-9 square metres. The back paint of large faces is `__Translucent_Glass_Gray_1`, alpha 0.5, which is also his glass.
4. **His cab fits ours best of the four** (W). At our glass foot his glass stands between 0.01 m inside and 0.26 m outside ours, his lining 0.31 m inside. No desk or console moves, and of the devices only the two orange radios, by 0.02 and 0.07 m. A sill 0.30 m deep and a board of 0.34 m over the desks close the ring.
5. **Our tower's own window bars would come up through his consoles.** Under the glass they run on 0.27 m inside his lining (T). `tower.py` moves them outward, into the gap behind it.
6. **Of 1,323,051 triangles about 300,400 show from the room or from outside,** 67,900 of them from the eye (D). Four large keyboards, five chairs and the housings of five screens hold three fifths of the file.
7. **The stray shapes in the sky are five ceiling fans,** 7,660 triangles, 90 m up and 124 to 147 m away (D). They go. The two fans in the room are other meshes and stay.

# Place

**Cab coordinates,** used for every number here and equal to the model's own in Blender, in metres:

- X = source x - 0.192; Y = -(source z + 0.155); Z = source y. Z 0 is the carpet (D). The axis is the middle of his five lining walls.
- In `cab_cut.py` that is `ORIGIN = 0.192, -0.155, 0.0` and `AXIS_BEARING = 214.0`.
- The compass bearing of a point is 214.0 - atan2(Y, X). +X looks to 214, -Y to 304, -X to 34, +Y to 124.
- **a** is the distance from the axis square to a side, on bearings 28, 100, 172, 244 and 316. The corners lie on 64, 136, 208, 280 and 352, 1.236 times as far out (T).

```json
{
  "id": "cab",
  "role": "cab",
  "author": "DN",
  "modelFile": "cab.glb",
  "scale": 1,
  "position": { "lat": 38.69061, "lon": -121.590995, "height": 38.46, "rotation": 214.0 }
}
```

- The entry has no `replaces`. `cameraPosition` stays as it is: height 39.0, `heightAboveGround` 40.22, heading 2.0.
- **The eye stays at 40.22 m** (T): 0.67 over our glass foot and 1.58 under its head. It stands at the head of the stair, inside the ring of the middle desk, 0.5 m from the nearest screen in plan. Nothing measured speaks against it.
- **The carpet at 38.46 m** (C), 1.76 under the eye as in the other cabs. The [dossier](../dossiers/ksmf.md#eye-height) infers a floor at 38.7. There the eye would stand 1.52 over the carpet, and the radar monitors would rise from about 11 to about 7 degrees under the horizon, over the sill.
- **Version 1.2.0** (C). 1.1.0 is published. The manifest stands at 1.1.1, which is not. `author` becomes "TowerCab 3D. Tower cab by DN".
- `terminal_b.py`, `garage_2.py` and `walkway.py` give 1.1.0 to the install, which keeps the higher number. None of them checks for a version of its own, so none fails after the cab.

| Level | Above ground | Z | Basis |
|---|---|---|---|
| Walkway deck outside | 37.35 | -1.11 | T |
| Lowest stair tread | 37.89 | -0.57 | D |
| Carpet | 38.46 | 0 | C |
| **Our band's foot:** a 3.20 under it, 3.55 over it | 38.70 | 0.24 | T |
| Desks, counter, middle desk | 39.19 | 0.73 | D |
| Ridge of the sloped consoles, a 3.29 | 39.53 | 1.07 | D |
| **Our glass foot,** a 3.70 | 39.55 | 1.09 | T |
| **New sill,** top | 39.57 | 1.11 | C |
| Highest thing on a desk: the orange radio | 39.69 | 1.23 | D |
| **The eye** | 40.22 | 1.76 | T |
| DN's window head and ceiling, which go | 41.77 | 3.31 | D |
| **Our glass head,** a 4.33 | 41.80 | 3.34 | T |
| **New ceiling,** underside | 41.84 | 3.38 | C |
| Edge of our tower's own dark ceiling, a 3.85 | 42.20 | 3.74 | T |

## Turn

His sides lie within 0.25 degrees of ours (D). Both cabs repeat every 72 degrees, so five turns fit our posts equally well and the posts cannot decide. The runways lie on bearings 229 to 335 and 28 to 130.

| +X looks to | Radar monitors, of 3, that stand toward a runway | Voice panels along the windows, of 5 | Kitchen | Lights screen and landing-system panels |
|---|---|---|---|---|
| 70 | 1 | 2 | 29, before runway 17L's end | 106, 117 |
| 142 | 2 | 3 | 101, before runway 17L/35R | 178, 189, away from both runways |
| **214** | **3** | **4** | **173, between the runways** | **250, 261, before runway 17R/35L** |
| 286 | 1 | 4 | 245, before runway 17R/35L | 322, 333 |
| 358 | 2 | 3 | 317, toward Terminal B | 34, 45 |

- **Built with +X on 214** (C). The package's own heading, 303.0, less 90 gives 213, by the reading that gave 4.2 at San Jose and 293.2 at Monterey.

**DN's posts against ours** (W), all of which are replaced by ours:

| Post | His bearing | Ours | Apart at Z 1.09 | At Z 3.34 |
|---|---|---|---|---|
| Corners 64, 136, 208, 280, 352: he has none, his panes meet | 65.6, 135.6, 206.5, 279.3, 353.4 | as named | 0.27, 0.30, 0.21, 0.06, 0.13 m | 0.16, 0.18, 0.13, 0.05, 0.07 m |
| Middles 28, 100, 172, 244, 316 | 30.1, 100.8, 169.9, 242.4, 316.8 at the foot | as named | at most 2.1 degrees | at most 1.5 degrees |

## Our tower from inside

- **Posts: they show already.** Five middle bars 0.15 m wide and five corner bars 0.10 m wide run past the glass to the ceiling's edge (T).
- **Header: only its lower edge shows.** Between the glass head and the edge of our dark ceiling, 20 to 27 degrees up in the middle of a side, one sees the sky. The closing strip fills that.
- **The third bars, under the glass, have to move** (T, W). From the deck to Z 1.39 they stand at a 3.07 to 3.17 in the middle of the sides and at r 3.79 to 3.89 in the corners. His lining stands at a 3.39 and r 4.19: they would come up through the consoles, the lights screen and the cooktop, beside a voice panel and in all five corners.

**`tower.py` needs two things.** Eye, camera, glass, bands and everything seen from outside stay.

1. **The third bars go into the gap between his lining and our band** (C), each from Z 0.30 to 1.105 inside the new sill:
   - `UNDER_A` 3.47 for the middle ones. For the corner ones the same formula with `BAND_FOOT` in place of `WALL_FOOT`, which gives r 4.27. That leaves 0.035 m to our band and to his lining at every height.
   - `UNDER_FOOT` 38.76 and `UNDER_TOP` 39.505, which with the present slanting cut puts the inner edge at 39.565, just inside the sill. The corner bars need all of that, or a gap of a tenth of a degree opens over them. Their width follows from the formula, so the eye still reads one bar.
   - The measures of the bars follow: they end at 38.76 and not in the deck, a foot lies between a 3.40 and 3.52, the sample heights are 38.9, 39.3, 40.5 and 41.6 m, and the run without a gap starts at 38.8. Measure the bars from 40.22 m alone: the manifest holds the eye there with terrain flattening on and off.
   - Without the cab, as in an inset window, the bars now end 23 degrees under the horizon and not 42.
2. **The second glass:** `set_panes_apart` on the finished GLB and `measure_panes(report, whole, 20, 12)` (20 faces of the panes, T; 11 materials now), with every other measure on `without_clear_panes(whole)`. The material is named `cab_glass` already.

## What the controller sees from 40.22 m

The camera opens on bearing 2.0. Bearings and distances come from `src-tauri/resources/runways.csv` and `scenery/KSMF/manifest.json` (W), angles are below the horizon over level ground.

| Direction | What | Distance | Angle |
|---|---|---|---|
| 334.8 | Runway 17R, north end | 2,047 m | 1.1 |
| 270 | Runway 17R/35L at its nearest, near edge | 847 m | 2.7 |
| 228.6 | Runway 35L, south end | 1,160 m | 2.0 |
| 27.6 | Runway 17L, north end | 2,065 m | 1.1 |
| 90 | Runway 17L/35R at its nearest, near edge | 934 m | 2.5 |
| 129.5 | Runway 35R, south end | 1,240 m | 1.9 |
| 342 | Terminal B, its origin | 133 m | 16.8 |
| 279 | Parking Garage 2, its origin | 213 m | 10.7 |
| 336 | Walkway to Concourse B, its origin | 379 m | 6.1 |

- **Sight ends at the new sill** (W): 10.0 degrees down in the middle of a side and 8.1 at a corner. That is 228 and 283 m away on level ground.
- **Only two things on the desks stand over the sill's line,** both by less than a degree (D): the coffee machine on bearing 188 and the orange radio on 234, each to 9.3 degrees down. All fifteen monitors end at 10.6 or lower, so they lie under the sill.
- **Both runways are clear along their whole length.** The foot of Terminal B, 133 m away, shows today and goes under the sill with the cab. Its upper parts stand over it; how much, the app has to show.
- The walkway's rail, 18 degrees down, and its deck lie hidden under the desks.
- A picture at the default pitch, 60 degrees wide on a 16 by 9 screen, reaches from 14 degrees up to 22 down: windows, sill, consoles, monitors. Chairs and carpet come in from 27 degrees down.
- The radar monitors are 2.9 to 3.6 m from the eye, the surface monitor under it 1.0. One metre at 3 m covers 550 pixels.

## Blinds and fans

- **The blinds go** (C). They hang drawn down before both halves of sides 28 and 100 and one half of 172, on bearings 9 to 151, to Z 1.87, 2.04, 2.07 and 2.27 (D). From the eye they begin 1.4 to 6.6 degrees over the horizon and cover all the sky above, over the whole of runway 17L/35R, where the traffic is. They are see-through in his file, which a cab must not be.
- **The two fans stay and stand still** (C). They hang on bearings 87 and 274, 27 and 19 degrees up, and no blade comes lower than the edge of the closing strip beside it (W). They show only when one looks up. The app moves nothing in a model, and a still fan is right. Their glass bowls are built, opaque and unlit: they give no light by day or by night.

# What goes and what stays

## Goes

| Part | How to find it (D) |
|---|---|
| Five fans in the sky | Materials `__AUTO_152` and `__AUTO_152_740`, whole |
| Outer walls, bands, posts, walkway, railing, roof, roof gear, antennas | `__AUTO_4` (picture 3), `__AUTO_2` (2) and `__AUTO_5` (4), whole. None of them occurs in the room |
| Panes and back paint | `__Translucent_Glass_Gray_1`, whole |
| Blinds | `__0103_Blue_2`, whole, and what else lies over Z 1.6 but the two fans |
| Ceiling | `PBR0216_10_DOWNLOAD600`; built anew |
| His lining, five walls from Z 0 to 0.82, and the pale ledge on it | Everything of the room with a over 3.373, and `__Color_000_1` over Z 0.80 with a over 3.25; what crosses is cut at a 3.385. The low upright lip before it stays, `Color_C01` on top and mostly wood in front: it closes the desks' back edge |
| What lies in our set-back wall | Everything under Z 0.24 with a over 3.17; what crosses is cut there |
| Clear glass | Every material with alpha under 1. The coffee machine's jar and the fans' bowls are built opaque |
| Papers on the desks, a written note under blue tape, a poster with people, a job-search page, a staff schedule, three pictures of security cameras | "Pictures" |
| The label plates of the monitors' and devices' makers | "Pictures" |

**Letters made of triangles** (D), single flat pieces under 0.06 by 0.03 m and 0.6 mm thick, 40,507 triangles in all. All go; none is built in their place.

| Where | Material | Triangles |
|---|---|---|
| Print on speakers and knob plates | `__Color_000_1` | 14,556 |
| Voice panels, the maker's name under each screen too | `__Color_000_1`, `__Color_009_1` | 9,944 |
| Both pink handsets | `F6004FOR1`, `__Color_009_1` | 5,900 |
| Clocks, wind displays, visual range, alarm, plates on bearings 217 to 285 | `_0136_Charcoal`, `__Color_009_1`, `__0136_Charcoal_1` | 6,600 |
| Radar monitors, telephones, backs of the office monitors, the copier's front | `__Color_000_1` and others | the rest |

## Stays, and what it may cost

"Seen" counts what shows from 64 places in the room or from 36 outside, with our walls, sill, board and ceiling in the drawing. The budget is a limit for each row. **15,000 more are a reserve,** first for the chairs, then for the consoles.

| Group | Box in X; Y; Z | Stored | Seen | Budget | How |
|---|---|---|---|---|---|
| **Chairs, 5** | Table below | 205,678 | 61,324 | 46,500 | Oakland's chair, 9,300 each |
| Radar monitors, 3, flat, each on a pole with an arm | -3.45 to -2.88; 1.49 to 1.97; 0.73 to 1.13, then -1.95 to -1.29; -3.00 to -2.52; 0.74 to 1.17, then -0.21 to 0.12; -3.22 to -2.56; 0.75 to 1.15 | 2,932 | 1,304 | 900 | Rebuild at his sizes: a flat frame closed behind, an arm, a pole with a round foot on the desk |
| Surface monitor on the middle desk | -0.72 to -0.32; -0.11 to 0.30; 0.72 to 1.09 | 78 | 41 | 300 | Rebuild: a frame with a flat back and a foot |
| Radar keyboards, 3 | -3.06 to -2.64; 1.38 to 1.83; 0.73 to 0.79, then -1.75 to -1.32; -2.52 to -2.23; the same, then 0.19 to 0.64; -2.94 to -2.59; the same | 20,524 | 5,341 | 3,300 | Oakland's without its tray, the ball on the right, 0.02 m from the keys (D) |
| Information screens, 2 | -2.66 to -2.28; 1.93 to 2.15; 0.73 to 1.05, then -1.23 to -0.84; -2.64 to -2.44; the same | 226 | 98 | 700 | Rebuild the housing at his sizes; five plain keys below each |
| Clearance screen | -2.87 to -2.77; -1.54 to -1.16; 0.74 to 1.09 | 192 | 77 | 100 | Keep, close its back, on a flat plate: it hangs 0.010 m over the desk |
| Weather screen | -2.83 to -2.69; -0.84 to -0.49; 0.73 to 0.99 | 78 | 49 | 100 | Rebuild at his sizes: a frame closed behind and a foot |
| Office monitors, 3 | -2.92 to -2.65; -0.54 to -0.18; 0.73 to 1.20, then -1.20 to -0.85; -0.02 to 0.29; the same, then -0.86 to -0.61; -0.30 to 0.03; the same | 97,023 | 24,773 | 2,700 | Oakland's |
| Camera monitors, 3 | -2.29 to -1.98; 2.17 to 2.30; 0.73 to 1.00, then -1.77 to -1.24; 2.55 to 2.79; 0.73 to 1.13, then -1.22 to -0.86; 2.75 to 2.86; 0.73 to 1.04 | 67,840 | 4,493 | 900 | Rebuild: flat frames; the middle one, slightly curved, on its foot |
| **Large keyboards, 4** | -2.73 to -2.47; -1.55 to -1.04; 0.73 to 0.78, then -0.91 to -0.39; -2.65 to -2.33; the same, then -2.52 to -2.00; 1.68 to 2.05; the same, then -1.67 to -1.15; 2.05 to 2.42; the same | 418,636 | 65,791 | 3,600 | Oakland's flight data keyboard, 900 each |
| Computer keyboard and mouse | -1.28 to -0.79; -0.40 to 0.20; 0.73 to 0.75 | 3,700 | 1,210 | 700 | Oakland's |
| Telephones, 2 | -1.11 to -0.76; 0.44 to 0.79; 0.97 to 1.18, then -2.91 to -2.72; -1.83 to -1.62; 0.84 to 1.01 | 26,724 | 9,529 | 8,000 | Cut one, place two |
| Pink handsets, 2 | -3.12 to -2.87; 0.55 to 0.70; 0.83 to 0.96, then -0.96 to -0.60; -2.87 to -2.60; 0.79 to 0.92 | 34,064 | 10,243 | 1,800 | Cut one, place two; no print, the label pink, the curled cord built anew |
| Black handset on its hook, behind the desk monitors | -1.04 to -0.80; -0.20 to -0.05; 0.72 to 1.01 | 24,010 | 9,556 | 1,600 | Cut, as Monterey's |
| Voice panels, 6 | In "Small screens" | 26,214 | 7,359 | 1,200 | Rebuild one, place six |
| Speakers with knob plates, 6 sets | In "Panels" | 32,078 | 12,017 | 2,400 | Rebuild |
| Lights screen: its raised black frame | 0.597 by 0.468 m, 0.021 over the console | 88 | 44 | 42 | Rebuild; from the reserve |
| Short bars between what stands off its neighbours | Worked out by the script | 0 | | 240 | New; from the reserve |
| Orange radios, 2 | -3.31 to -2.91; -1.29 to -0.91; 0.78 to 1.08, then 2.98 to 3.33; -1.35 to -1.00; 1.00 to 1.23 | 3,300 | 1,600 | 1,000 | Oakland's |
| Strip printer | -2.88 to -2.52; -1.10 to -0.80; 0.73 to 0.99 | 1,200 | 498 | 500 | Oakland's |
| Copier on the middle desk | -0.23 to 0.24; 0.61 to 1.07; 0.73 to 1.19 | 1,400 | 514 | 600 | Keep, no name |
| Toaster oven | 1.48 to 2.00; 2.36 to 2.87; 0.73 to 0.97 | 726 | 337 | 400 | Rebuild: box, dark window, handle, three knobs |
| Cooktop | 1.75 to 2.42; 1.87 to 2.53; 0.73 to 0.76 | 7,114 | 2,724 | 600 | Rebuild: plate with rounded corners, two flat dark spirals of three rings |
| Sink with tap | 2.47 to 2.98; 1.36 to 1.87; 0.55 to 0.93 | 34,397 | 10,210 | 3,000 | Oakland's cut |
| Coffee machine | 2.69 to 3.18; 0.99 to 1.45; 0.73 to 1.21 | 34,154 | 7,478 | 4,000 | Oakland's cut |
| Extinguisher | 3.28 to 3.38; 0.32 to 0.45; 0.28 to 0.59 | 3,636 | 1,306 | 900 | Oakland's cut |
| Clipboard | -1.66 to -1.30; 0.01 to 0.36; 0.73 to 0.76 | 39,228 | 3,611 | 300 | Rebuild: a plate and a clip |
| Defibrillator's box in the corner on 138 | 0.83 to 1.06; 3.58 to 3.85; 0.73 to 0.95 | 20 | 11 | 150 | Keep: white, a red window, a dark handle |
| **Fans, 2** | -2.00 to -0.71; 1.23 to 2.48; 2.84 to 3.30, then 1.07 to 2.36; -3.55 to -2.31; 2.85 to 3.32 | 47,536 | 30,862 | 3,000 | Rebuild one, place two |
| Runway lights panel | 1.51 to 1.82; -3.27 to -2.93; 0.88 to 0.98 | 4,394 | 1,783 | 900 | Oakland's panel with this photo |
| Radar knob panel | 2.79 to 3.05; -1.26 to -0.92; 0.90 to 1.02 | 4,964 | 2,399 | 800 | Oakland's |
| Visual range panels, 2 | 1.03 to 1.29; -3.44 to -3.24; 0.90 to 0.97, then -3.05 to -2.88; -2.57 to -2.31; 0.99 to 1.06 | 3,364 | 905 | 900 | Plate, keys as boxes, photo |
| Wind displays 3 | In "Panels" | 3,444 | 1,509 | 450 | A bezel each |
| Clocks 3 | In "Panels" | 3,180 | 1,375 | 450 | Plate, the clock's own front on it, digits, three knobs |
| Broadcast units 2, switch 1, recorder 1 | In "Panels" | 1,600 | 500 | 750 | Photo on a plate, keys as boxes |
| Landing-system panels, 2 | 1.95 to 2.24; -2.46 to -2.13; 0.87 to 0.96, then 2.11 to 2.41; -2.56 to -2.23; 0.96 to 1.05 | 64 | 25 | 700 | Drawn front, one knob each |
| Plain plates on bearings 202 to 273 | In "Panels" | 750 | 380 | 500 | Rebuild |
| Red alarm, silver button box, fire panel, switch plate | In "Panels" | 9,400 | 2,800 | 900 | Rebuild plain |
| Grey ribbed trays on the consoles, 4 | In "Panels" | 368 | 360 | 400 | Rebuild one, place four |
| Jack strips 8, pink labels 3, under the consoles' front edge | In "Panels" | 18,342 | 7,634 | 1,200 | Rebuild one of each |
| Binders on their shelf | 0.88 to 1.78; 2.43 to 3.36; 0.31 to 0.60 | 7,250 | 1,519 | 600 | Cut; no titles |
| **Room:** carpet, desks, consoles, fronts, pigeonholes, middle desk, stair, parapets, gate | All that is left | 15,900 | 8,400 | 12,000 | Keep; the carpet on a grid of 0.25 m |
| Board, sill, ceiling, strip, stair's floor | "Refitting" | 30 | | 700 | New |
| Monitors, 15 | "Monitors" | | | 30 | New |

- Stored and seen of a row whose things DN joined to a neighbour's are rounded to a hundred. A row whose box takes in a neighbour's pieces is set apart by the order of the list, as in Oakland's `GROUPS`.
- The binders stand on a shelf under the counter on bearings 143 to 151. They keep their colours and lose their titles.

**Chairs** (D): the middle of the foot ring and the bearing the sitter faces. All stand at Z 0. Take the fourth as the master.

| X | Y | Faces | | X | Y | Faces |
|---|---|---|---|---|---|---|
| -2.196 | 0.583 | 300.1 | | **0.703** | **-2.060** | **297.1** |
| -2.109 | -0.363 | 101.9 | | 0.441 | 2.167 | 349.3 |
| -1.802 | -1.721 | 1.2 | | | | |

The third stands 0.18 m lower in the file. Build it as high as the others (C), as at Monterey. The first has a pale blue seat and cushion.

**Fans** (D): the middle of the bowl at -1.353, 1.811 and 1.717, -2.975; the blades' plane at Z 2.99 and 3.01, five blades to r 0.66, a motor 0.35 across. Raise the first by 0.078 and the second by 0.063, so that both hang on the new ceiling. Blades with rounded ends, 28 triangles each, motor and bowl as lathes of 16 sides, no part under 0.01 m.

## Panels

The consoles stay as DN made them, and the plates below lie 0.004 m over them. All slopes lean back 25.9 degrees, so a plate on them looks 64.1 up. Their distance is -0.474 from the axis on every outer side (D).

| Slope | Box in X; Y | Normal; distance |
|---|---|---|
| Bearing 28, the console from Y -0.33 on | -3.43 to -2.57; -0.33 to 1.29 | 0.434, 0.043, 0.900; -0.475 |
| Bearing 28, the console with the telephone | -3.14 to -2.58; -2.25 to -1.56 | 0.4336, 0.0463, 0.900; -0.476. With the first plane the panels on it sink in by 4 mm |
| Bearing 28, the wedge to the corner on 352 | -3.17 to -2.57; -2.71 to -2.25 | 0.4338, 0.0443, 0.900; -0.472 |
| Bearing 316, three consoles | -3.03 to 1.65; -3.72 to -2.30 | 0.092, 0.426, 0.900; -0.474; the middle one, X -1.19 to -0.55, 0.0884, 0.427, 0.900; -0.472 |
| Bearing 244, one along the whole side | 1.39 to 4.05; -3.72 to 0.42 | -0.377, 0.219, 0.900; -0.473 |
| Corner on 208, facing 351.7 | 3.14 to 4.05; 0.28 to 1.03 | -0.323, -0.294, 0.900; -0.471 |
| Middle desk, facing 351.7 | -1.39 to -0.76; 0.09 to 0.71 | -0.323, -0.294, 0.900; 1.075 |

| Panel | Middle X, Y, Z (D) | Wide by high | Faces |
|---|---|---|---|
| Speakers, 6, each a plate with a round grille | -2.102, -2.802, 1.024; -0.724, -3.092, 1.022; 0.593, -3.358, 1.014; -1.016, 0.539, 1.012; -3.136, -0.164, 0.995; -3.297, 0.997, 1.025 | 0.115 by 0.13 | 136.4, 136.4, 136.4, 350.8, 208.1, 208.4 |
| Knob plates: with six knobs to the left of the first, third and sixth speaker, under the second, to the right of the fourth and fifth; with four, two large and two small, to the right of the first, third and sixth. One frame holds the first speaker with its two plates, another the third | 0.13 along the slope from the speaker's middle; the second's at -0.693, -2.935, 0.945, the fifth's at -3.139, -0.034, 0.992, the sixth's at -3.272, 0.866, 1.022 and -3.301, 1.129, 1.024 | 0.115 by 0.13 | as its speaker |
| Wind displays, 3: the housing | -3.276, 0.632, 1.034; -2.480, -2.713, 1.016; 0.260, -3.305, 1.021 | 0.200 by 0.157 | 208.5, 135.4, 135.7 |
| Clock plates, 3 | -3.268, 0.188, 1.043; 1.116, -3.509, 1.025; -2.776, -2.680, 1.029 | 0.230 by 0.072, the clock's own front on it 0.190 by 0.032 | 208.6, 136.6, 136.6; 62.6 up |
| Visual range, 2 | 1.158, -3.341, 0.937; -2.964, -2.440, 1.026 | 0.237 by 0.162 | 136.2, 208.1 |
| Runway lights panel | 1.663, -3.095, 0.928 | 0.279 by 0.221 | 64.5 |
| Landing system: the upper shows 35L, the lower 17L | 2.258, -2.394, 1.008; 2.093, -2.297, 0.916 | 0.279 by 0.191 | 64.0 |
| Radar knob panel | 2.908, -1.083, 0.968 | 0.335 by 0.087 | 63.1, 59.9 up |
| Broadcast units, 2 | -2.987, -2.068, 1.021; -2.946, 0.823, 0.854 | 0.198 by 0.101 | 208.1 |
| Broadcast switch | -2.857, -2.047, 0.959 | 0.092 by 0.135 | 208.1 |
| Recorder | -3.009, -1.879, 1.019 | 0.076 by 0.099 | 207.9 |
| Fire panel, a flat box 0.016 m high with a pale window | 3.409, -0.206, 0.971 | 0.302 by 0.387 | 64.1 |
| Red alarm; switch plate | 3.154, -0.388, 0.904; 3.350, -0.503, 1.005 | 0.10 by 0.12; 0.08 by 0.12 | 64.1 |
| Silver box with one red button, one grey and one white, 0.05 m high | -3.075, 0.774, 0.948 | 0.08 by 0.13 | 208.4 |
| Ribbed trays, 4 | -2.984, 0.261, 0.916; -2.748, -2.212, 0.925; -2.294, -2.501, 0.907; -2.496, -2.458, 0.907 | 0.204 by 0.320, eleven ribs | 208.4, 208.4, 136.2, 136.2 |
| Dark board with papers | 1.869, -2.655, 0.903 | 0.498 by 0.308 | 64.1 |
| Dark control box; box beside it; a lock beside that | 2.000, -2.898, 1.017; 1.883, -3.095, 1.015; 1.831, -3.212, 1.022 | 0.14 by 0.12; 0.13 by 0.13; 0.03 across | 64.1 |
| Plate over the board | 2.109, -2.679, 1.011 | 0.286 by 0.157 | 64.1 |
| Plates round the radar knob panel, 8; the fourth closes an open well beside its box | 2.956, -1.253, 1.019; 2.708, -1.085, 0.873; 2.806, -1.380, 0.985; 2.811, -0.898, 0.871; 2.609, -1.255, 0.873; 2.653, -1.189, 0.875; 2.776, -1.122, 0.910; 2.862, -1.319, 0.994 | 0.14 by 0.15; 0.12 by 0.12; 0.05 by 0.24; 0.21 by 0.09; 0.08 by 0.09; 0.07 by 0.06; 0.14 by 0.04; 0.03 by 0.04 | 64.1 |
| Plates of the corner console, 6: long, large with three knobs, speaker, three dark | 3.665, 0.751, 1.038; 3.502, 0.731, 0.974; 3.419, 0.551, 0.885; 3.331, 0.690, 0.899; 3.689, 0.563, 0.986; 3.473, 0.450, 0.870 | 0.486 by 0.090; 0.294 by 0.175; 0.172 by 0.171; 0.122 by 0.116; 0.124 by 0.111; 0.037 by 0.046 | 351.7 |
| Plates in the consoles' front edges, 2: grey with a lock, white with a socket | 1.422, -3.043, 0.791; 0.314, -2.895, 0.778 | 0.125 by 0.068 | as their console, level |
| Jack strips, 8 | -2.832, 0.556, 0.770; -2.882, 1.094, 0.768; -2.059, -2.380, 0.776; -1.856, -2.425, 0.779; -0.705, -2.827, 0.888; 0.768, -2.985, 0.783; 1.216, -3.086, 0.783; on the middle desk's console -1.306, 0.260, 0.770 | 0.204 by 0.042 | as its console, level; the fifth lies on its slope |
| Pink labels with a switch, 3 | -2.844, 0.872, 0.774; -2.587, -1.735, 0.784; 0.458, -2.925, 0.784 | 0.141 by 0.043 | as its console, level |

**Papers** lie on the desk, 0.002 m over it (D): plans at 0.969, -2.906, 0.70 by 0.24, and -2.023, -2.239, 0.20 by 0.28. Tables at -2.295, -2.139, 0.13 by 0.13; -2.166, -2.156, 0.10 by 0.14; -2.355, -2.249, 0.21 by 0.075; 0.136, -2.646, 0.16 by 0.15; -2.210, -2.282, 0.09 by 0.11; -2.456, -2.065, 0.05 by 0.09; -2.407, -2.104, 0.06 by 0.11. All are read from bearing 136.

The author let his papers and most of his panels into holes in the desk and the slopes. What stands for one covers its hole.

**Keyboards,** for the shared builders (D): the middle of the key plate's foot and the bearing it looks to, that of the person before it.

| Keyboard | X, Y, Z | Looks to |
|---|---|---|
| Radar, bearing 62 | -2.889, 1.549, 0.731 | 249.5 |
| Radar, bearing 336 | -1.470, -2.381, 0.731 | 132.5 |
| Radar, bearing 294 | 0.480, -2.772, 0.731 | 138.5 |
| Large, 4 | -2.598, -1.294, 0.731; -0.649, -2.491, 0.731; -2.262, 1.865, 0.731; -1.411, 2.236, 0.731 | 206.0; 140.5; 281.0; 281.0 |
| Computer, the middle of the dark top | -1.106, -0.166, 0.746 | 352.8, 86.8 up |

## Used again

Each thing was laid over the same thing of Oakland's or Monterey's by 4,000 points on its surface, and the share within 2 mm counted, both ways (D). Of 1,786 pieces of more than 8 faces, 1,164 have a twin of Oakland's by count, area and edge length, 1,147 one of Monterey's and 639 one of San Jose's. The room itself has none.

| Thing | Same surface | So |
|---|---|---|
| **Chair** | 100 and 100 percent, 41,078 faces each | `build_chairs`, `seat_and_back` |
| **Large keyboard** | 96 and 97 with Oakland's flight data keyboard | `build_flight_keyboard`, called four times |
| **Voice panel** | 100 and 100 | `voice_core`, `framed`, `small_screen` |
| **Sink, coffee machine, extinguisher** | 100 and 100 each with Oakland's, equal areas | Oakland's cuts, and its plates round the bowl |
| **Runway lights panel, radar knob panel** | 100 and 100 each with Monterey's | `panel` |
| **Copier** | 100 and 100 with Monterey's | Kept as it is |
| **Wind display, visual range panel** | 97 and 97; 96 and 96 with Monterey's | `small_screen` over a plate; Monterey's plate and keys |
| **Radar keyboard** | 91 and 80 with Monterey's, 77 and 66 with Oakland's | `build_radar_keyboards` with the ball on the right, less its tray |
| **Office monitor** | 85 and 85, 33,154 and 33,149 faces | `build_office_monitors`, neck 0.311 |
| **Strip printer** | Oakland's lies within it whole | `build_printer` |
| Clipboard | 82 and 90 with Monterey's | Monterey's plate and clip |
| Orange radio | its pieces have Oakland's counts, areas and edges | `build_radio` |
| Both fans | 100 and 100 with each other, no twin elsewhere | New here |
| Telephones | 82 and 75 with each other, under 65 with Monterey's | Cut one, place two |
| Flat radar monitors, information screens, camera monitors, knob plates, handsets | under 55 | Different |

## Cutting, in this order

1. Read, move into cab coordinates, swap two corners of every triangle, drop faces under 1e-9 square metres.
2. Drop what "Goes" names. Cut the room off at a 3.385, and under Z 0.24 at a 3.17. Raise the fans.
3. Drop the letters by paint and size, group by group.
4. Drop what nobody sees, as in Oakland's brief, "Cutting", step 3, with the eye at 1.76, a grid of -2.2, -1.1, 0, 1.1, 2.2 inside r 2.6 at Z 1.16, 1.76 and 2.46, and the same 36 views from outside. Our walls in the drawing: at Z -1.10 a 3.20, at 1.09 a 3.70, at 3.34 a 4.33, at 4.64 a 4.75. Board, sill, ceiling and stair's floor belong in it too.
5. Drop the back paint (`two_sided`).
6. Replace what is built anew. Weld, then cut, one object and one paint at a time.
7. Smooth shading with hard edges over 38 degrees, new normals. Join all copies into the meshes of their material.

A cut piece that shows a tear, a hole or a spike is rebuilt or gets the reserve.

## Refitting

- **Board:** one closed run of five upright faces looking inward, a 3.385, from Z 0.24 to 1.07, a level ledge at Z 0.24 inward to a 3.17, and from there down to Z -0.72. It replaces his lining. Over the desks it is 0.34 m high; under the shelf on bearing 145 it shows down to the floor. Paint `#6A6C6E`, his lip in the same all round, also where its front is wood in the file.
- **Sill:** one closed five-sided ring. In section: 3.385, 1.07; 3.685, 1.07; 3.685, 1.11; 3.385, 1.11 (a, Z). Paint `#575A5D`, a 0.005 m bevel on the inner top edge. It is a **shelf 0.30 m deep,** as San Jose's in kind and under half as deep. It stands 0.02 m over our glass foot and 0.015 m inside the glass. The third bars of our tower end in it, and our posts stand in it.
- **Consoles:** their back slopes end at Z 0.87, a 3.36, just before the board.
- **Ceiling:** one level face looking down at Z 3.38, five-sided, a 4.05. From its edge a **closing strip** falls outward to a 4.315 at Z 3.335, 0.014 m inside our glass head. Our leaning bars pass under the strip and vanish in the ceiling at about a 4.0 (W), which is right.
- **Stair:** a level floor at Z -0.72 under it, out to a 2.40, paint `#17191B`. Out to the wall its edge showed through our tower from outside. Opening, treads, parapets and the iron gate at its head stay.
- **No part of the cab comes through our tower:** under Z 0.24 every corner stays inside a 3.18, from there to 1.09 inside a = 3.54 + 0.176 (Z - 0.24), from there to 3.34 at least 0.01 m inside a = 3.70 + 0.28 (Z - 1.09). Nothing is higher than Z 3.39.

**Devices that hang in the air** (D, from rays straight down; contact at the side is not measured). Those standing 1 to 13 mm over the desk are let down onto it.

| Thing | Gap down | Do |
|---|---|---|
| Radar monitor on bearing 304 | its pole's foot 0.024 over the desk | Let down the pole's foot, not the screen |
| Voice panel on bearing 322 | 0.099 from its housing to the desk, both inside the console | None: its rim rests on the slope, as those of the others |
| Orange radio on bearing 14 | 0.063 to the desk, its back 0.016 past the board | Move by 0.020, 0.002, 0; a block |
| Orange radio on bearing 234 | hangs behind the console's ridge, its back 0.067 past the board | Move by -0.061, 0.035, 0, so that its foot sinks into the ridge; it leans and looks as now, its handle folded up |
| Strip printer | 0.063 to the desk | A block |
| Telephone on the middle desk | rests on the console's edge alone | A block to the desk, 0.075 m behind its middle; nearer to it stands the console's back |
| Extinguisher | 0.28 to the floor | A bracket on the console's front |

**Holes** (D, from the eye with nothing new in place): only the ring over the desks, 10 to 20 degrees down on all bearings. With board, sill and floor in place no ray from the eye or from 1.5 m beside it on X and Y finds the sky below the sill (W).

# Monitors

**Fifteen monitors, each a mesh and a material of its own, both with the name below.** Each is one flat rectangle of two triangles, 1 mm before its housing, texture corners at 0 and 1, upright as the person before it sees it. "Faces" is the bearing it looks to, "up" how far it leans back.

| Name | Middle X, Y, Z (D) | Wide by high | Faces, up | Picture |
|---|---|---|---|---|
| `monitor_008_clearance` | -2.8117, -1.3475, 0.9270 | 0.3272 by 0.2616 | 203.8, -1.0 | clearance |
| `monitor_020_weather` | -2.7421, -0.6808, 0.8651 | 0.2941 by 0.2383 | 219.8, 15.0 | weather |
| `monitor_022_desk` | -0.7421, -0.1573, 1.0417 | 0.3307 by 0.2768 | 352.7, 0 | desk |
| `monitor_027_flow` | -2.7754, -0.3622, 1.0406 | 0.3307 by 0.2768 | 223.6, 0 | flow |
| `monitor_041_desk` | -0.9823, 0.1166, 1.0417 | 0.3307 by 0.2768 | 352.7, 0 | desk |
| `monitor_043_surface` | -0.5052, 0.0816, 0.9078 | 0.4142 by 0.3356 | 258.4, 15.0 | surface |
| `monitor_063_radar` | -3.0304, 1.7040, 0.9464 | 0.4320 by 0.3240 | 246.6, 7.3 | radar |
| `monitor_073_info` | -2.4614, 2.0071, 0.8910 | 0.2919 by 0.2259 | 281.0, 0 | info |
| `monitor_080_cameras` | -2.1339, 2.2335, 0.8649 | 0.2844 by 0.2380 | 289.0, 9.3 | cameras |
| `monitor_094_cameras` | -1.5017, 2.6544, 1.0072 | 0.5384 by 0.2321 | 281.7, 0 | cameras |
| `monitor_104_cameras` | -1.0347, 2.8047, 0.8835 | 0.3307 by 0.2768 | 289.0, 0 | cameras |
| `monitor_250_lights` | 2.4452, -1.8065, 0.9379 | 0.4672 by 0.3391 | 64.1, 64.1 | lights |
| `monitor_304_radar` | -0.0041, -2.7677, 0.9684 | 0.4320 by 0.3240 | 184.0, 0 | radar |
| `monitor_326_info` | -1.0267, -2.5061, 0.8910 | 0.2919 by 0.2259 | 143.1, 0 | info |
| `monitor_334_radar` | -1.5577, -2.6545, 0.9868 | 0.4320 by 0.3240 | 98.1, 8.9 | radar |

- Three radars share one image, three camera monitors one, two information screens one, two desk monitors one: fifteen materials, nine images.
- **From the eye all show whole** but three (D): a chair hides part of `monitor_020_weather`, and the two desk monitors turn their backs.
- `monitor_304_radar` is the one that nothing may stand before.
- `monitor_094_cameras` is flat, though its frame is slightly curved in the file.

**Small screens** in the material `screens` (D). Voice panels are laid square to their case.

| Kind | Middle X, Y, Z; faces, up | Wide by high |
|---|---|---|
| Voice, 6 | -2.052, -2.576, 0.909; 136.4, 63.6. -0.949, -2.968, 0.984; the same. 0.636, -3.144, 0.904; the same. -1.142, 0.337, 0.897; 351.4, 64.3. -2.937, -0.063, 0.895; 208.4, 64.3. -3.047, 1.078, 0.895; 208.4, 64.3 | 0.190 by 0.145 |
| Wind, 3 | In the middle of the three housings | 0.156 by 0.113 |
| Clock, 3: the digits alone | -3.269, 0.177, 1.042; 1.127, -3.513, 1.023; -2.765, -2.683, 1.028 | 0.102 by 0.024 |
| Visual range, 2 | In the upper third of the two panels | 0.196 by 0.050 |
| Landing system, 2 | Upper left of each panel | 0.061 by 0.030 |
| Printer, 1 | As Oakland's | 0.060 by 0.024 |

# Pictures

The file holds 891, all used. **Out in any case:** marks and names of picture agencies and makers, persons' names, pictures of security cameras, papers, airline flights and aircraft numbers, other airports' maps, real weather and notices, stock and serial numbers.

"Turned" means mirrored in the file: it is turned over from left to right in the cut. **Boxes to paint over are in the file's own picture, before it is turned,** left, top, right, bottom, from 0 to 1, as `PHOTOS` takes them.

| Number | What it is | Do |
|---|---|---|
| 0 to 4, 349 | The fans in the sky, outer walls, roof, vehicles' sheet; ceiling | Go; `ceiling` drawn |
| 5 to 9, 103, 335 to 338 | Brushed metal | `cab_metal` |
| 10, 98 | White knit as the stair's walls; the corner console's side | Plain, "Materials and light" |
| 11 to 92, 482 to 818 | Single keycaps, crops and photos of the radar keyboard | Out; `radar keys` drawn |
| 93 | A private desk with two keyboards | Out |
| **94** | Front of the radar knob panel | **Keep,** 768 by 199 px. Paint over the tags at 0.005, 0.010, 0.101, 0.130 and 0.485, 0.812, 0.542, 0.962 in `#141517` |
| 95, 330, 347 | Its knobs | Plain `#232426` |
| 96, 97, 127, 129, 333 | A binder's title, makers' names, a mark | Out, with their plates |
| **99, 100** | **Screw heads, 100 with an agency's number** | **Out;** `#9EA3A6` |
| 101 | Dark wood, named like a texture library's | Out; `wood` drawn |
| **102** | **Colourbox mesh** on the speakers | **Out;** plain `#2A2C2E` |
| **104** | Surface radar of San Francisco, behind two screens | Replace: `surface` |
| 105 to 121, 340 to 345 | Emergency radio with its maker's plate and phone number | Out; plain orange |
| 122 to 125, 130 | Strip printer | Out; drawn front |
| 126, 339 | Cooktop, burner | Plain `#8F9498`, burner `#232426` |
| 128 | Defibrillator with maker's name | Out; plain |
| 131 to 133, 135, 136, 138, 139 | Scraps of the landing-system panels and broadcast units | Out |
| **134** | Broadcast switch, turned | **Keep,** 118 by 174 px. No name on it |
| **137** | Broadcast unit, turned | **Keep,** 288 by 148 px. Paint over the paper tag with a stock number at 0.36, 0.0, 0.64, 0.165 in `#2B2C2D` |
| 140 to 144 | Front of the clocks, turned | Replace: plate `#D9DAD8`, digits from `screens`, two knobs |
| 145 to 288 | Scraps of the lights panel's sides | Out; sides as their panel |
| 289 | Extinguisher's label | Plain `#D9DAD8` band |
| 290, 294 | Stone round the switch plate and trays' ends | Plain `#6A6C6E` |
| 291, 346, 385 to 417 | Product photos of monitors, with makers' names; backs, two with a measure drawn in red | Out; `#2A2C2E` |
| 292, 332, 357, 358, 375, 475 to 481 | **Papers:** checklists, airport list, departure routes, airport diagram, charts | **Out;** `paper plan` and `paper table` drawn |
| 293, 334 | Bowl and blades of the fans | Plain `#B9BCBB`; `#6B4A34` |
| 295 | Carpet | `carpet` drawn |
| 296, 297, 299 to 328 | Scraps of the wind display's frame, its maker's name | Out; `#2A2C2E` |
| **298** | Wind display | **Keep** the screen alone, 0.11, 0.11, 0.89, 0.84, at 220 by 160 px. The maker's name lies outside that crop |
| **329** | Recorder panel | **Keep,** 152 by 200 px. Paint over the model at 0.08, 0.045, 0.42, 0.125 and the maker's name at 0.14, 0.845, 0.46, 0.945 in `#0E1016` |
| **331** | Computer keyboard | **Keep,** 488 by 148 px, with San Jose's three boxes for its picture 454: it is the same picture |
| **348** | **A staff schedule with a person's name,** which its file name holds too | **Out;** `desk` |
| 350 | Clipboard | Plain `#A98A66` |
| 351 | Voice panel with frequencies and lines of Los Angeles | Replace: in `screens` |
| 352 to 355 | A photo of a room as back paint; crops of drawer fronts on the middle desk | Out; fronts as their neighbours, two drawers with handles as boxes |
| 356 | Visual range panel with green digits, turned | Out; 418 serves both |
| 359 | Keys under the information screens | Five flat squares `#8F9498` on the frame's paint, no signs |
| **360** | Runway lights panel, turned | **Keep,** 480 by 380 px. Paint the three paper tags over at 0.925, 0.165, 1.0, 0.255, then 0.925, 0.345, 1.0, 0.435 and 0.925, 0.490, 1.0, 0.585, each `ROUND_ABOUT` |
| 361 to 367 | Papers under a clamp with a handwritten slip, a taped note, a control box | Out; the board `#2A2C2E` with one `paper table`, boxes `#232426` |
| 365, 371, 373, 374 | Photos drawn out until nothing can be read | Out; plates `#A59378` and `#2A2C2E`, knobs as parts |
| 368, 369 | Landing-system panels of runways 35L and 17L, turned, with maker's name and serial number | Replace: `landing` drawn, digits from `screens` |
| 370 | Sacramento's airfield lights screen, with a date | Replace: `lights` |
| 372 | Fire panel with its maker's mark | Out; box `#CFC6B2`, window `#D9DAD8` |
| 376, 819 | Clearance screen with airline flights | Replace: `clearance` |
| 377 | Sacramento's weather screen | Replace: `weather` |
| 378 | Departure planning screen | Replace: `flow` |
| 379 | Sacramento's radar with aircraft and a list of landed flights | Replace: `radar` drawn |
| 380 | Sacramento's information screen with weather and notices | Replace: `info` |
| **381, 382, 384** | **Security cameras:** gates, doors, a lobby, a corridor | **Out;** `cameras` |
| 383 | Poster with people | Out, with its board |
| **418** | Visual range panel, turned, set to runways 02 and 20 of another airport | **Keep,** 216 by 148 px. Paint the display over at 0.085, 0.185, 0.915, 0.495 in `#0A0C14`; its digits come from `screens` |
| 419 to 474 | Scraps of it | Out |
| 820 to 888 | Toaster oven, with maker's name and food behind its window | Out; plain |
| 889 | A job-search page | Out; `desk` |
| 890 | Rubber mat before the stair | Plain `#2A2C2E` |

The kept list is **94, 134, 137, 298, 329, 331, 360, 418** and no other. The boxes were tried on the pictures and read (W), those of 331 but for San Jose's two for its marks.

- The survey names a duty log with surnames, `PXL_20220720_191527709`. In this file only crops of drawer fronts are left of it (353 to 355), and no log can be read in any of the 891.

## What the script draws

The rules of Oakland's brief hold: brightness lies in the picture, **no channel passes `#A8A8A4`,** capitals from strokes, a bar where a letter would be under 6 px high.

| Image, px | Content |
|---|---|
| `radar` 1024 by 1024 | Lines `#7E8A80`, 3 px, on `#050606`, from "Radar map" below. Five targets as Oakland's, without callsigns, at 195, 390; 635, 325; 640, 690; 420, 250; 770, 600 |
| `surface` 512 by 512 | Ground `#0E1719`. The two runways from the ends below as bars 12 px wide, `#59615F`, one taxiway line 3 px wide 26 px inside each and one across between them at the height of the tower, `#3F4745`. Terminal B, garage and tower as plain blocks `#4A5A5F` at their places, the tower drawn 48 m wide so that it can be seen. Five square targets of 6 px, `#A0A09C`, no writing |
| `info` 1024 by 1024 | `draw_info` with "SACRAMENTO ATCT", 15 letters, narrowed to fit |
| `clearance`, `flow`, `desk`, 512 by 512 each | `draw_clearance`, `draw_flow`, `draw_desk` |
| `weather` 512 by 512 | Ground `#0A1430`, a frame `#3C5CA0` 3 px. Over it "SACRAMENTO" in `#A89A30`. In the frame six rows of bars `#8FA0A4` in two columns, one row of longer bars at 0.58. At the lower right a table of three by three empty fields. A row of five bars `#4C8C98` at the foot |
| `cameras` 512 by 512 | Four fields, two by two, seams of 6 px `#050606`. In greys from `#2E3234` to `#7A7F80`: a fence before level ground; a path with a closed gate; a wall with a closed door; an empty corridor in perspective. No person, no writing, no time |
| `lights` 512 by 512 | `draw_lights` with Sacramento's two runways below, fitted into 0.10 to 0.75 across and 0.20 to 0.85 down |
| `screens` 512 by 512 | Voice panel, wind display from 298, clock "12:00:00", landing digits "35L" and "17L", printer's window, and the visual range: "17R 6500" over "17L 6500" in `#8FA0A4` on `#0A0C14` |
| `pictures` 1024 by 1024 | The kept photos but 298, `landing`, `radar keys`, `paper plan`, `paper table`; 6 px of its own edge round each |
| `carpet` 512, 1.0 m | As San Jose's |
| `wood` 512 by 1024, 0.45 by 0.90 m | Monterey's grain in `#634C40`, 4 L\* up and down. Upright on fronts, along the edge on desks and consoles |
| `ceiling` 256, 0.61 m | As Oakland's |

Fourteen images. No `laminate`: every desk here is wood.

**Runway ends from the tower,** bearing and metres (W): 17R at 334.8, 2,047 and 35L at 228.6, 1,160; 17L at 27.6, 2,065 and 35R at 129.5, 1,240.

**Radar map,** in parts of the picture from the left and the top, read off picture 379 with a ruler, good to about 0.01. The screen is 4 by 3, so a circle's radius is given across and is 1.33 times that down:

- Five circles round 0.498, 0.449, radius 0.098, 0.197, 0.297, 0.397 and 0.497, at half the lines' brightness.
- The two runways' courses, dashed: from 0.488, 0.435 to 0.538, 0.705 and from 0.506, 0.432 to 0.555, 0.700, each with a cross stroke 0.015 long at its foot.
- Three dashed courses: 0.633, 0.020 to 0.682, 0.455; 0.640, 0.675 to 0.560, 0.980; 0.793, 0.585 to 0.945, 0.357. Two cross strokes on each.
- Crosses, 0.02 wide: 0.278, 0.388; 0.440, 0.592; 0.792, 0.275; 0.731, 0.593; 0.024, 0.762; 0.048, 0.927; 0.221, 0.870; 0.959, 0.258; 0.624, 0.105; 0.276, 0.027; 0.407, 0.027.
- Small rings with four ticks: 0.506, 0.357; 0.634, 0.437; 0.250, 0.560; 0.291, 0.692; 0.370, 0.740; 0.760, 0.967.
- Small squares: 0.571, 0.629; 0.448, 0.692; 0.669, 0.731.

**`landing`** is `draw_landing` with Oakland's brown `#2B1F12`, buff lines and green lamps as paint, and San Jose's words. Both panels show the same picture; only the digits differ.

**`paper plan`, `paper table`:** Monterey's, with Sacramento's two runways.

**Keys of the radar keyboard:** San Jose's table of colours holds (D: the same rows here).

**Places in `pictures`,** left, top, wide, high (C): radar panel 6, 6, 768, 199; recorder 786, 6, 152, 200; radar keys 6, 218, 512, 480; lights 530, 218, 480, 380; landing 530, 610, 352, 240; switch 894, 610, 118, 174; paper table 894, 796, 96, 68; computer keys 6, 710, 488, 148; visual range 6, 870, 216, 148; broadcast unit 234, 870, 288, 148; paper plan 534, 870, 222, 148.

**Places in `screens`:** voice 6, 6, 330, 253; wind 6, 271, 220, 160; clock 348, 6, 158, 37; visual range 348, 55, 158, 40; digits 35L 348, 107, 100, 49; digits 17L 348, 168, 100, 49; printer 348, 229, 158, 63.

# Materials and light

Twenty-two materials, all opaque, single-sided, metallic 0, reflection 1: `cab_plain`, `cab_metal`, `pictures`, `carpet`, `wood`, `ceiling`, `screens`, with the roughness of Oakland's table, and the fifteen monitors.

| His paint | Seen area (D) | Ours (C) |
|---|---|---|
| Wood, picture 101, `#180E0C` | 49 m² | `wood`, `#634C40` |
| `#C38E4D` cupboards' insides, the binders' shelf | 25 m², most of it behind fronts | `#634C40`, plain |
| Knit, picture 10, `#EFEDE7`: the stair's walls | 10 m² | `#BBBCBA`, as Oakland's stair |
| `#000000` consoles' front edges, the gate, chair backs, knobs | 9.1 m² | `#232426` |
| `#838383` chair shells and arms, screens' frames, copier | 8.2 m² | `#838486` |
| `#686868` stair's floor, housings, trays | 4.3 m² | `#6A6C6E` |
| `#FFFFFF` plates, binders, foot rings, the copier's front | 3.5 m² | `#D9DAD8`; foot rings `cab_metal`; binders and copier `#A4A5A3` |
| `#FFF3E7` and wood: the lip behind the desks | 2.3 m² | `#6A6C6E` all round, as the board |
| `#999999`, `#A5A5A5`, `#BCBCBC` office monitors, machines | 2.3 m² | `#9EA3A6` |
| `#E7FFFF` seat and cushion of the first chair | 0.5 m² | `#9DB3BA` |
| `#FF0000` alarm, binder, extinguisher | 0.3 m² | `#A5292B` |
| `#FF8E00` radios | 0.3 m² | `#C8622A`, as Oakland's |
| Pink handsets and labels | under 0.1 m² | `#B98A8C` |
| Any other colour | under 0.4 m² each | Same hue; C\* at most 40, L\* from 25 to 85 |

- **The wood is far lighter in the file than DN's.** His has L\* 5, which the app's tone curve would turn to black, by day too, and half the room with it. `#634C40` measures L\* 20 to 33, C\* 5 to 15 in the app: dark brown wood, darker than Monterey's.
- Corner shading as Oakland's: reaching 0.6 m, spread from 0.60 to 1.0, in the vertex colour.
- **What glows:** the fifteen monitors and `screens`, by day and by night. The fans' bowls are unlit. The lit keys of 94, 134, 137 and 360 are paint.

**In the app,** medians over a patch, at noon and at night with darkening on. Oakland's ranges but for the row marked (C):

| Surface | Noon, L\* | Night, L\* |
|---|---|---|
| Desk tops, consoles, fronts: wood (C) | 16 to 34, C\* at most 28; the counter by the south window up to 40 from still 9's place and up to 68 from the eye, a sheen | 2 to 10, C\* at most 12 |
| Board and sill | 24 to 40 | 3 to 12, as Monterey's |
| Carpet | 12 to 26 | 2 to 8 |
| Stair walls | 55 to 75 | 8 to 20 |
| Ceiling | 8 to 22 | 2 to 8 |
| Lightest part of any screen | 60 to 70 | 60 to 70 |

By day the sunlit ground outside is at least 15 L\* lighter than the consoles; the counter by the south window, with its sheen at noon, is left out. At night no neutral surface passes C\* 8; the wood is not neutral.

# Seen from outside

Oakland's section holds. Here in particular: the flat radars, voice panels, camera monitors, clearance and weather screens are closed behind. Sill and closing strip meet our glass within 0.03 m. The middle desk with the backs of its monitors is what shows from the south.

# Building and judging

San Jose's section holds, with `.tmp/routed/ksmf-cab` as the folder. The memory limit of 6 GB holds too; this is the largest file so far, and a ray from every corner to every face takes minutes, so work in blocks or by drawing.

The stills draw `tower.glb` with the cab, the cab at height 38.46 and turned by 168 degrees against the tower's axis of 46.0. X = u cos 168 - v sin 168, Y = u sin 168 + v cos 168, with u and v of the tower.

## Stills

Day is noon, sun on bearing 180 at 50 degrees; "low" is bearing 255 at 6 degrees; night has only the screens.

| Still | Camera, in cab coordinates | Judged on |
|---|---|---|
| **1. As the app opens,** day, low, night | Eye 0, 0, 1.76; bearing 2.0, 4 down; 60 wide, 16 by 9 | The main view: sill, posts in the sill, consoles, nothing through them |
| **1b. The west runway,** day, night | The same eye, bearing 270, 4 down | No device before 17R/35L |
| **1c. The east runway,** day | The same eye, bearing 90, 4 down | Board, camera monitors, no device before 17L/35R |
| **2. At the desk,** day, night | The same eye, bearing 316, 27 down | Consoles, radars, chairs, carpet |
| 3. Full turn | The same eye, 12 stills every 30 degrees from 28, 12 down, 62 wide | No hole, torn piece, back paint or name |
| 4. Straight down and around | Bearings 0, 90, 180, 270, 50 down, 80 wide | Middle desk, backs of its monitors, stair closed |
| 5. Up | Bearings 85 and 273, 28 up, 80 wide | Ceiling, strip, posts, both fans; no sky over the glass |
| 6. Chair, close | Eye -0.20, -1.60, 1.26; aimed at 0.70, -2.06, 0.5; 55 wide | Foot ring round, post whole |
| 7. Radar desk | Eye -1.30, -1.80, 1.60; aimed at -1.50, -2.70, 0.85; 75 wide | Keys, ball on the right, radar, pole on the desk |
| 8. Bearing 45 | Eye -2.35, 0.70, 1.60; aimed at -3.15, 0.75, 0.88; 80 wide | Handset, broadcast unit, clock, no letters |
| 8b. Corner on 352 | Eye -2.10, -1.70, 1.70; aimed at -2.80, -2.35, 0.90; 80 wide | Recorder, visual range, trays, papers without words |
| 9. Kitchen | Eye 1.40, 1.00, 1.70; aimed at 2.50, 1.95, 0.75; 85 wide | Sink, cooktop, toaster, board |
| 9b. Shelf on 145 | Eye 1.10, 1.50, 1.25; aimed at 1.30, 3.00, 0.45; 80 wide | Binders without titles, board down to the floor |
| 10. Lights and landing panels | Eye 1.50, -1.80, 1.65; aimed at 2.15, -2.30, 0.92; 80 wide | Screen, both digits, lights panel |
| 10b. Corner on 208 | Eye 2.60, 0.40, 1.60; aimed at 3.45, 0.55, 0.92; 80 wide | Plain plates, fire panel, no name |
| 10c. Stair | Eye 0.20, 0.35, 1.80; aimed at 0.90, -0.60, 0.20; 90 wide | Treads, gate, floor |
| 11. From outside, day and night | From 40 m on bearings 20, 110, 200, 290 at the eye's height, and on 270 from 300 m, 50 m over ground | Backs closed, sill and head tight |
| 12. Plan | Straight down from Z 2.7, 9 m wide, ceiling hidden | Every group in its place |
| 13. The sheets | `pictures`, `screens` and the nine monitor images, full size | No name, real paper, callsign or watermark |

**For the owner, from the app:** 1 by day and night, 1b, 2 by day, 5 on 85, and 11 from 40 m.

## Gates: the build fails without them

On the GLB read back from disk. The numbers are Oakland's.

1. At most 145,000 triangles and 8.5 MB; at most 22 materials and 14 images; no side over 1024 px.
2. Every material single-sided, opaque, metallic 0; no required extension; no normal map.
3. Each group at or under its budget, reserve named where it was spent.
4. No face under 1e-9 square metres, no corner normal turned against its face, no equal face stored twice.
5. **Winding:** a ray straight down at 0, 0 meets `carpet` at Z 0; one straight up there meets `ceiling` at Z 3.38; one level outward from the axis on bearing 316 at Z 0.4 meets `wood` at r 2.791 within 0.02.
6. **Closed downward:** from the eye, rays every degree round and every degree from 10.4 to 89 down all hit the cab; from 1.5 m beside it on X and Y, from 20 to 89 down.
7. **Free outward:** from the eye, rays every degree round from 7.9 down to 16.2 up hit nothing of the cab.
8. **Closed upward:** from the eye, rays from 20.3 to 89 up all hit ceiling, strip or fans, none of them under Z 2.85.
9. Inside our tower: the limits under "Refitting"; the sill's outer edge a 3.685 at Z 1.11 within 0.005; ceiling 3.38 within 0.005; nothing over 3.39.
10. Sight: the lowest free ray lies 10.0 degrees down on bearings 28, 100, 172, 244 and 316, within 0.15.
11. **Monitors:** exactly the fifteen names, each one mesh with one material of its name used nowhere else; place, size, texture and rays as at Oakland; no ray from the eye to `monitor_304_radar` meets anything else.
12. Light only in `monitor_*` and `screens`, factor 1; no pixel over `#A8A8A4` in any channel.
13. Five chairs, two fans, three radar keyboards, four large keyboards, three office monitors, six voice panels, two radios, two telephones, eight jack strips, each within 0.02 m of its place.
14. Vertex shading between 0.60 and 1.0.
15. **Pictures:** the list opened and kept is 94, 134, 137, 298, 329, 331, 360, 418 and no other.
16. No person's or maker's name in the text of the GLB, both scripts, the shared `cab_*.py` and `manifest.json`. `cab-names.txt` gets the hash of the name on picture 348.
17. `manifest.json` after all KSMF scripts install, in any order: `cab` right after `tower`; the entry above; the author; version 1.2.0; `heightAboveGround` 40.22, `height` 39.0 and heading 2.0; every GLB but cab and tower byte for byte the same. `check_scenery.py --strict scenery/KSMF` passes.
18. **Five gates are proved by breaking them:** leave out the swap of the winding (5 must fail); leave out one side of the board and sill (6 or 10); give one monitor its neighbour's material (11); leave out a fan (13); open picture 348 as well (15).
22. **Our bars stay out of the room:** no corner of `tower.glb`'s `steel_brown` lies inside a 3.40 between Z 0.25 and 1.11.

Gates 19 to 21 belong to Oakland, San Jose and Monterey.

**No gate reads letters made of triangles.** Look at every device from half a metre: voice panels, backs of the office monitors, copier, handsets, knob plates and toaster first.

## Stages

Each run ends with a build that passes its gates and a note of what is open. About 100 calls each at most.

| Run | Build | Judged on |
|---|---|---|
| **1. Tower, cut and place** | `tower.py` with its bars and second glass; "Still missing in common"; `cab_cut.py`; `cab.py` with room, board, sill, ceiling, plain paints, chairs, kitchen, all that is kept | Oakland's `cab.glb`, and San Jose's and Monterey's if landed, byte for byte the same; the tower's own measures; stills 1 to 6, 9, 9b, 10c, 12; gates 2, 4 to 10, 22 |
| **2. Rebuild the devices** | Monitors, keyboards, voice panels, speakers, telephones, radios, printer, fans, feet and blocks, backs | Stills 3, 4, 5, 7, 11; gates 1, 11, 13 |
| **3. Rebuild the panels** | Everything under "Panels", plain machines, letters out, budgets | Stills 8, 8b, 10, 10b; gates 1, 3 |
| **4. Pictures and paint** | The kept photos, all drawn images, materials, shading, light | Stills 1, 1b, 2, 7, 8, 10, 13; gates 12, 14 to 16 |
| **5. Install and look** | Manifest, `CREDITS.md`, proofs by breaking, stills in the app, lessons in `docs/modelling/ksmf.md` | Stills in the app; gates 17, 18; the table of L\* |

### Five sides in the shared code

**`Frame` and `our_tower` fit without a change,** so no stage is spent on them. They take the bearings of the sides' middles, 28, 100, 172, 244 and 316, and `FARTHER` as five zeros. Each step rests on two neighbouring sides under 90 degrees apart, and ours are 72 (W, from the code).

`our_tower` was run with these numbers for this brief; the others have been proved with eight and twelve sides only, so stage 1 holds `on_ring`, `half_widths` and `gate_place` against a ring 0.01 m inside and one 0.03 m outside.

### Shared functions this cab uses

- **`cab_source.py`:** `Source`, `Lookout`, `place`, `pieces`, `cut_plane`, `our_tower`, `seen_from_anywhere`, `seen_alone`, `two_sided`, `seat_and_back`, `write_photos`.
- **`cab_devices.py`:** `build_chairs`, `build_office_monitors`, `framed`, `voice_core`, `small_screen`, `build_radar_keyboards`, `build_flight_keyboard`, `build_keyboards_and_mice`, `panel`, `build_radio`, `build_printer`, `foot_of`, `block_under`, `lowered`. Not `radar_monitor`, `build_radar_panel`, `build_lamps` and `build_microwave`.
- **`cab_parts.py`:** `Frame`, `on_ring`, `halved`, `build_carpet`, `shared_parts`, `pegs`, and the rest of the building kit.
- **`cab_screens.py`:** `draw_info`, `draw_clearance`, `draw_flow`, `draw_desk`, `draw_lights`, `draw_landing`, `draw_screens`, `draw_tiles`, `draw_pictures`, `build_monitor`.
- **`cab_gates.py` and `cab_glass.py`** whole.

### Still missing in common

Monterey's brief lists what its cab needs. Of that list this cab needs the four below. If Monterey's stage has landed when this one begins, call them; if not, write them in `common/` so that the other cabs keep their bytes.

1. **`build_radar_keyboards`:** the side on which the ball stands.
2. **The sink:** Oakland's `outer_bowl` and the plates round its hole, with the bowl's middle and rim as arguments.
3. **Sill, board and ceiling:** a ring from a section and a frame, and a ceiling with its strip.
4. **The visual range's digits,** drawn on the sheet that comes back.

New with Sacramento:

5. **`write_photos`:** no radar map to work over. It asks for one now. San Jose's cab needs the same.
6. **A second place for landing digits,** drawn on the sheet that comes back.

**`CREDITS.md`,** beside Oakland's section: `scenery/KSMF/cab.glb`; "Tower cab by DN, used and changed with the author's permission"; changed by TowerCab 3D: cut from 1,323,051 triangles, fitted into the measured tower, screens and signs redrawn; recreated by `scripts/scenery/ksmf/cab.py` from the author's file, which is not published.

# In the app

- The app needs no change. The six points in Oakland's brief, "What the app is taken to do", hold.
- **Check with terrain flattening on and off** that the eye stands 40.22 m over the model's origin in both, and the cab with it.
- Look at the foot of all ten posts from the eye and from 0.3 m beside it: no bar stands before the sill.
- Look at both runways along their whole length, and at Terminal B over the sill between bearings 320 and 5.
- Look down at the surface monitor, 1 m from the eye: nothing of it may be cut off by the camera.
- Take the L\* of "Materials and light" from the app, never from Blender.

# Chosen here

No source settles these. Each can be changed without touching the rest.

1. **The carpet at 38.46 m,** 1.76 under the eye. At 38.7 m, which the dossier infers, the monitors would stand over the sill's line.
2. **San Jose's answer for the ring holds in small:** a sill 0.30 m deep, with a board of 0.34 m under it. No desk or console moves; the two orange radios move inward by 0.02 and 0.07 m.
3. **Our tower's third bars move out behind the lining** and end at 38.76 m, so that in an inset, which draws no cab, they end 23 degrees down.
4. The axis on the middle of his lining and not of his glass, which stands 0.10 to 0.15 m off it, since his glass goes.
5. Turn 214.0: from the runways, the kitchen and the package's heading, not confirmed by DN.
6. The ceiling at Z 3.38, 0.06 higher than his, with the closing strip.
7. The blinds go. The two fans stay and stand still, their glass bowls built but unlit.
8. Version 1.2.0, though 1.1.1 is not published.
9. All budgets by group and the reserve; an aim well under the ruled figure, since nothing here needs more.
10. Fifteen screens count as monitors, named by bearing and kind; "surface", "weather" and "cameras" are new kinds.
11. **The camera monitors show four drawn, empty scenes** and no real place.
12. All screens redrawn but the wind display. The radar map is drawn from its lines, since the photo is full of flights.
13. The surface monitor, blank in his file with San Francisco's map behind it, shows Sacramento.
14. The visual range shows 17R and 17L; the landing panels keep his runways, 35L and 17L.
15. Papers stay on the desk as drawn sheets without words. Poster, taped note and the food in the toaster go.
16. The panels whose photos cannot be read, as plain plates with knobs.
17. The wood `#634C40`, far lighter in the file than his, and its L\* range; the pale blue, pink, red and orange toned down.
18. The third chair as high as the others.
19. The orange radio on bearing 234 set into the console's ridge. It stands 0.12 m over the sill, 7 degrees under the end of runway 35L.
20. The side of each picture in its sheet, and the sizes of the kept photos.
