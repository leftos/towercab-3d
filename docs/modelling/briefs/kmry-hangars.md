# Brief: KMRY Del Monte buildings and four north hangars

Issues TC3D-677 (Model KMRY: Del Monte Aviation terminal and hangar) and TC3D-678 (Model KMRY: four north-side hangars). What these six buildings need beyond the [look guide](../../scenery-art-direction.md) and the dossier's chapters ["Del Monte Aviation"](../dossiers/kmry.md#del-monte-aviation) and ["North-side hangars"](../dossiers/kmry.md#north-side-hangars).

Read [the modelling guide](../README.md) and [the KMRY lessons](../kmry.md) before the first script. Where a number here differs from the dossier, this brief wins. Read "All six buildings", then the part for yours.

- **Basis letters** P, L, N, M, F, I are the dossier's: published, lidar, NAIP, solved photo, estimate from a photo, inferred. **D** is read in the running app for this brief. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was fitted again for this brief. Half the lidar returns of each roof plane lie within 0.02 m of the numbers below, unless a line says otherwise.
- **M** comes from nine film frames whose cameras were solved again, each checked at both ends of its building; see "Stills".
- **No number comes from Esri, Google or Bing.** The app's satellite picture was looked at, never measured.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No company name, letter, logo, sign or house number, and nothing in its place. No vehicle, aircraft, tree, plant, fence, flag, aerial or furniture.

# All six buildings

## Six GLBs, two groups

| | Issue | Script in `scripts/scenery/kmry/` | GLB in `scenery/KMRY/`, and its id | Origin, u 0, v 0 | `rotation`, bearing of +X = **u** | Real elevation of h 0 |
|---|---|---|---|---|---|---|
| Hangar | TC3D-677 | `del_monte_hangar.py` | `del-monte-hangar.glb` | 36.588440, -121.853776 | 111.7 | 51.1 m |
| Terminal | TC3D-677 | `del_monte_terminal.py` | `del-monte-terminal.glb` | 36.588642, -121.854321 | 111.7 | 50.6 m |
| A, storage building | TC3D-678 | `north_hangars.py` | `north-hangar-a.glb` | 36.592061, -121.851865 | 76.1 | 49.0 m |
| B, tall flat-roofed | TC3D-678 | the same | `north-hangar-b.glb` | 36.592178, -121.851083 | 75.7 | 49.0 m |
| C, arch | TC3D-678 | the same | `north-hangar-c.glb` | 36.592376, -121.850424 | 76.0 | 48.8 m |
| D, gable | TC3D-678 | the same | `north-hangar-d.glb` | 36.592466, -121.849809 | 75.8 | 48.6 m |

- **Why not one GLB for four hangars:** with terrain flattening on, the app lays the ground at D 4.06 m higher than at A; with it off, 0.86 m lower. One model would sink or float one end by metres. Each building stands on its own origin.
- **Why two for Del Monte:** the ground under the terminal is 0.89 m lower than under the hangar with flattening on, and 0.31 m lower with it off.
- Blender +X is **u**, +Y is **v**, 90 degrees to its left. v points to the ramp at Del Monte; at the north hangars the fronts face **v negative**. h is height over the origin. Manifest `height` is 0 for all, `scale` 1.
- **Every outside wall goes down to h -5.0** as the skirt.
- Each script starts from `common/shell.py`: `profile` for gables and arches, `block` with heights as functions for lean-tos, `Shell.add` face by face for the hipped roofs. `Mass` is not needed: none of these roofs has a parapet all round. `common/` stays unchanged; if a helper is missing, it goes into the building's script.
- `north_hangars.py` takes `--only a,b,c,d` and writes a separate measures file for each GLB. The four share paint names and one painter for ribs, never a GLB.

## Order

- **Del Monte first**: the hangar begins 87 m from the controller. Then the terminal, then A with B, then C with D.
- **The two groups may be built at the same time,** each in its own tree. They share no script, GLB or image, only `scenery/KMRY/manifest.json` and `docs/modelling/kmry.md`. The second to land takes main's manifest, runs its own `install` on it, and adds its own chapter.
- **Version stays 1.0.0**, which is unpublished. `tower.glb`, both terminals, `removes`, `cameraPosition` and `card.webp` stay byte for byte.

## Where the controller stands

Read in the app (D): the eye is at 36.64 m over the ellipsoid with flattening on, the default, and 50.53 m with it off. Add 34.30 for elevation above sea level.

| Building | Cab at u, v | Eye h, flattening on | Off | Look down on its roof, on; off (rise over run) |
|---|---|---|---|---|
| Hangar | 94.2, -78.8 | **20.49** | 33.13 | 0.063 to 0.113; 0.16 to 0.26 |
| Terminal | 147.8, -81.7 | **21.38** | 33.44 | 0.076; 0.145 |
| A | -231.8, -467.9 | **19.39** | 35.17 | 0.021; 0.053 |
| B | -306.1, -461.6 | **17.83** | 35.40 | 0.008; 0.041 |
| C | -366.3, -470.3 | **16.49** | 35.70 | 0.003 to 0.012; 0.035 to 0.046 |
| D | -423.7, -465.2 | **15.33** | 36.03 | 0.009; 0.042 |

- **The 33 m of the dossier is the real world, and the app with flattening off.** By default the controller stands 13 m lower and sees roofs at half that angle or less.

| Part from the cab, flattening on | Distance | Bearing | Degrees below the horizon | Pixels per metre at 60 and 15 degrees |
|---|---|---|---|---|
| Hangar, nearest roof corner | 87 m | 337 | 6.4 | 19 and 83 |
| Hangar, ridge, near and far end | 113 and 134 m | 325 and 337 | 4.3 and 3.6 | 15 and 65; 12 and 54 |
| Terminal, south-west eave | 173 m | 317 | 5.9 | 9.5 and 42 |
| A, front west corner; office's east corner | 493 and 517 m | 11 and 16 | 1.2 and 1.1 | 3.4 and 15 |
| B, front, west and east corner | 532 and 554 m | 18 and 21 | 0.4 | 3.1 and 14 |
| C, beam's west end; crown; east end | 568, 585 and 600 m | 23, 25 and 27 | 0.7, 0.1, 0.6 | 2.8 and 12 |
| D, front pier; ridge | 607 and 618 m | 28 and 29 | 0.7 and 0.5 | 2.7 and 12 |

- **A cab window bar stands on bearing 22.1, 1.6 degrees wide,** over B's east end and the west end of C's front. Another stands on 321.3 over the hangar's back wall.

## The drawn ground

Read in the app at 13:00, metres above the ellipsoid; the same from the cab and from straight above, within 0.12 m (D).

| Point u, v | On | Off | Point u, v | On | Off |
|---|---|---|---|---|---|
| **Hangar 0, 0** | **16.15** | **17.40** | **B 0, 0** | **18.81** | **15.13** |
| -32, 17 and 32, 17 | 15.48 and 16.62 | 17.19 and 17.58 | -25, -9.5 and 28, -9 | 18.30 and 19.48 | 15.20 and 14.96 |
| -32, -17 and 32, -17 | 15.75 and 16.85 | 17.04 and 17.66 | -25, 12.7 and 28, 12.7 | 18.22 and 19.37 | 14.82 and 14.75 |
| **Terminal 0, 0** | **15.26** | **17.09** | **C 0, 0** | **20.15** | **14.83** |
| 14.6, 14.4 and -5, 14.4 | 15.37 and 15.08 | 17.05 and 16.77 | -25, -15 and 25.7, -15 | 19.69 and 20.77 | 14.81 and 14.65 |
| -9, -8 and 20, -9 | 15.21 and 15.64 | 16.79 and 17.11 | -9, 20 and 12, 17 | 19.86 and 20.31 | 14.46 and 14.57 |
| **A 0, 0** | **17.25** | **15.36** | **D 0, 0** | **21.31** | **14.50** |
| -22, -21 and 28, -21 | 16.83 and 17.92 | 15.31 and 15.11 | -20.5, -20 and 22, -17 | 21.02 and 21.84 | 14.59 and 14.49 |
| -22, 12 and 24, 18 | 16.76 and 17.72 | 15.26 and 15.05 | -17, 20 and 14, 20 | 20.86 and 21.47 | 14.43 and 14.35 |

- **Buildings are level, the drawn ground is not.** With flattening on it climbs along u. **Contact darkening follows it:** G(u) = 0.0175 u at the hangar, 0.0120 u at the terminal, 0.0219 u at A, 0.0223 u at B, 0.0213 u at C, 0.0193 u at D. Wall rows are cut at G + 0, 0.15, 0.30 and 1.40.
- **A floor under an opening lies at G(u) + 0.30** and falls 0.05 outward. Its front runs down as the skirt. With flattening off its west end then dips to the ground and its east end stands up to 0.6 m clear; accepted (S).
- Doors run straight down into the skirt.

## Hidden faces: what each roof must do

The look guide's rule: a hidden face shows through the wall before it while its angle to the line of sight is above 0 and under d / (2 f b), with d the distance, b how far behind the wall it begins, f 1663 pixels at 60 degrees and 7292 at 15.

1. **No parapet and no rim on five of the six,** but for the crown and corner blocks of the Del Monte hangar's front. Each roof plane begins at the top of its own wall, so nothing hides it. **A has a parapet round its east part (run 4):** see its table. The roofs behind it climb to it over their last strip. **D's office has a shingled edge 0.9 m high round its free sides (run 5):** its sunk roof falls 0.10 a metre away from the cab.
2. **B's roofs turn their backs to the cab.** The main roof falls 0.0202 away from it and the eye looks down 0.008. Its side roofs fall 0.07 along the line of sight against 0.050 to 0.057 with flattening off. Only the main roof comes into view, with flattening off, and then openly.
3. **A's front slope faces the cab openly.** Its back slope is edge-on beyond the ridge. **That was not harmless (run 4):** it drew a dash through the box on the front edge, 17 m before it. It falls faster over its first 1.2 m now.
4. **C's low side roofs stand 0.5 m behind the fixed screens,** and at D parts of the side roofs stand right behind the two front piers. There a plain roof would draw dashes. **Their first 3.0 m behind the screen or pier rise toward it by 0.20 per metre.** Along the line of sight that falls 0.070 or more, against 0.052 with flattening off. It is 0.6 m of roof nobody sees. At D only the piece that the pier hides from the cab rises. The free side of each climb leans out 0.15 m in the roof's paint, or it stands as a dark wedge from the runway.

   **D's east side, front part, falls 0.02 a metre to the back too (run 5).** In the lidar's plane it lay within 0.007 of the line of sight, and the dash predictor drew it through the pier and the door 6 m before it.
5. **The tops of C's hood and D's door rail slope outward,** 0.27 and 0.18 a metre as in the lidar (run 5; 0.10 m in all before). A level top would be a sliver of 1 to 2 centimetres on the screen.
6. **No roof runs on under or behind another mass.** Where a lower roof meets a higher wall it ends 0.3 m inside on a slope, at least 0.15 m down. A's roof is cut out under its two boxes.
7. **Ceilings of openings** are level with the head at the front and rise 0.10 m inward.
8. **The hangar's crown and blocks** are free slabs with two faces, seen from behind by the controller. From 300 m over the runway and 40 m up the roof strip behind the crown may draw a dash: look at still D7 and report it. From about 1 km over the ramp side the roof draws short dashes through the crown. Accepted in the review: no wedge under the measured heights ends them.

## Openings: which are deep, which are flat

| Opening | Drawn as | Why |
|---|---|---|
| B's hall, 36.5 by 7.8 m | **A dark room 2.0 m deep,** back wall, jambs, ceiling and floor | It is the largest thing on the building. Flat, it reads as a black panel from the taxiway at 60 m. Two metres give the head its shadow and the jambs their edges; deeper, and the sun lights a floor no film shows |
| C's two open bays; D's door | **The same, 2.0 m behind the leaves** | One dark wall behind the whole door line; leaves are closed slabs in front of it |
| Del Monte's door | **Shut,** leaves 0.4 m behind the front | As in the film of October 2025. In the July film it stands open; it moves |
| Doors and windows everywhere else | Flush cells | Under 0.10 m deep, or not known |
| The terminal's four arches | Glass 1.05 m behind the wall (M, three frames) | Over the look guide's 0.10 m, and the first thing a pilot parked there sees |

- **Dark rooms use `dark_gap` with reflection 0.3.** At 1 it measured L\* 22 and blue at the old terminal, at 0.3 it measured 13. Films show B's hall at L\* 8 to 18, the walls beside it at 64 to 87.

## Rules for walls

- **Ribbed metal walls:** a tile that wraps, one rib every 0.30 m, relief 0.005 m at Del Monte and **0.002 m at the north hangars**, base colour within **1 L\* there** and 2 L\* at Del Monte (S; ribs show in the films, their step does not). Downpipes and strips are flush cells in the same direction.
- **The Del Monte door's ribs are far stronger:** grooves 0.10 m wide at tone 0.65 (M, October 2025).
- A blank wall longer than 15 m gets vertex tones of 1.5 L\* at most from bay to bay, never a stain.
- Roof edge trims are flush bands on the wall unless a depth is given.

# Del Monte hangar

**Built** by `del_monte_hangar.py` and installed. What was measured on it, and what its terminal can take from it, is in [the KMRY lessons](../kmry.md#del-monte-hangar). Figures below marked "run 1" were corrected by that build.

## Ten things that must be right

1. **A wide, very low white roof:** 1.4 to 1.6 m of rise over 32 m on each side. Never flat, never a pitched barn.
2. The ridge runs from the ramp to the street, across the short side.
3. The back wall, 64.6 m long, is calm, pale, ribbed metal. It is the largest surface of any model at this airport for the controller.
4. **Four rows of twelve roof lights,** barely darker than the roof, short bars across the slope.
5. The front is a flat painted wall, warmer than the metal sides, with a stepped crown in the middle and a raised block at each corner.
6. The crown's shoulders are hollow quarter rounds.
7. Seen from the cab, the crown and the blocks stand over the far edge of the roof as three thin tan pieces.
8. Eight ribbed grey door leaves, shut.
9. Two crosses, one above the other with a diamond between them, in relief on each corner.
10. **A red lamp on a rod** in the middle of the crown. No letters.

## Roof and walls

| Part | Place | Basis |
|---|---|---|
| Walls | u -32.3 to 32.3, v -17.2 to 17.22 | L |
| Roof, west half | h = 12.03 + 0.0491 u, so 10.44 at the wall | L, 0.013 |
| Roof, east half | h = 12.03 - 0.0436 u, so 10.62 at the wall | L, 0.013 |
| Last 3 m before the front | falls 0.01 per metre more; **left out** | L |
| Roof edge on the back, east and west walls | a dark band, 0.30 m deep, flush; roof overhangs 0.05 m | M (east wall, October 2025); S for the back |
| **Roof lights** | flush cells 3.0 m along u by 1.0 m along v; middles at u **-22.2, -6.95, 6.3, 21.5**; twelve in a row, v from **-15.8 to 14.0 every 2.71** | N, 0.4 m |
| Ridge vents | four flush cells, 0.4 m wide, 2.6 m long, middles u -0.3, v -13.5, -5.3, 2.5, 10.0 | N, 0.5 m |
| **Shed at the east wall** | u 32.4 to 37.3, v 11.7 to 15.8, h 3.37 falling 0.013 per metre to v 15.8 | L |

- **The front wall's top** stands 0.10 m over the roof line, h = roof + 0.10, so 10.54 and 10.72 at the corners (M and L, 0.1). It is 0.35 m thick, with a back face.
- **The wall ends flush with the roof elsewhere.** No gutter, no parapet.

## Back and sides: what is proved and what is chosen

| Question | Answer |
|---|---|
| Shape of the back, height, roof edge | Proved: L, one plane to v -17.2 |
| Large openings in it | **None** (I): NAIP of 2018, 2020, 2022 and 2024 shows cars parked nose to the wall; no stretch of it stays clear in all four |
| Its cladding | The east wall's (S): pale ribbed metal with dark downpipes, seen in October 2025 |
| Doors | **Three plain steel doors** 1.0 by 2.1 m, u -24, 3 and 27, in the wall's paint at tone 0.80 (S) |
| Downpipes on it | 0.12 m wide, from the band to the ground, every 8.6 m from u -25.8 to 25.8, tone 0.70 (S, from the east wall) |
| East and west wall | Downpipes at v -8.6 and 8.6 (M, east wall, 1 m). Company signs and lamp arms left out |

- No window band is invented. A plain wall that a photo later corrects costs one image; a wrong row of windows is a wrong building.

## Front

All M, 0.1 m, on the plane v 17.22, unless marked. Measured on the west pylon; the east one is its mirror image within 0.2 m.

| Part | u | h |
|---|---|---|
| **Crown** | top from -6.4 to 6.6 | **12.50** |
| Shoulders | step out to -7.2 and 7.4 | 11.90; a hollow quarter round of 0.5 m up to the crown |
| Corner blocks | -30.95 to -26.65 and 26.85 to 31.1 | 11.17 west, 11.35 east |
| **Door opening** | -25.4 to 25.6 | head **8.72** at the west jamb, rising in a straight line to **8.87** at u 0, level from there |
| Lamp row over the crown's foot | twelve bars from 9.5 to -8.7, each 1.3 m long with gaps of 0.2, 0.10 m deep | 10.90 |
| Box lamps, brown, the lens dark by day | -28.65, -13.1, 13.6 and 29.25 (run 1; 28.65 before), each 0.55 by 0.25 m, 0.25 m out | 9.65 |
| Flood lamp at the west corner | -31.15, head 0.6 by 0.45 m, 0.4 m out | 9.95 |
| Street lamp's head on the east corner's top (run 1; a second flood lamp before) | from 32.0 to 33.0, on a stem 0.2 m high | 10.9 to 11.5 |

**Relief on each pylon,** in the wall's paint, drawn by geometry only where it says so. West side; the east one is its mirror image, 0.17 m farther east and 0.15 m higher (run 1).

| Piece | Outline, u; h | Depth |
|---|---|---|
| Upper stepped frame | from -25.4; 9.12 to -27.6; 9.12, up to -27.6; 10.65, across to -29.95; 10.65, down to -29.95; 9.12, out to -32.0; 9.12 | the field above it stands 0.10 m proud, and so does the pylon under the lower line; the band between them is the plane of the front (run 1). The band is at tone 0.80; it has 0.78 to 0.83 of the field's light in the films (M) |
| Lower line, parallel | the same path at 8.72, -27.95, 10.25, -29.6 | a real edge, 0.10 m (run 1; a groove in the image before) |
| Lattice of two crosses (run 1) | box u -26.93 to -30.60, h 7.95 to 1.27; all lines at 45 degrees, arms 0.55 m wide, middle at -28.765 | seven sunk fields 0.05 m deep: normal map, a line 0.10 m wide at tone 0.60 under their upper edges, 0.07 m at 0.85 beside the upright ones |
| Its fields: top; upper sides; diamond | top edge 2.21 m wide at 7.95; sides 7.95 to 5.01; peak 6.08, 3.03 m wide and high | |
| Lower sides; foot | 4.09 to 1.29; peak 2.30, 2.06 m wide at its foot | there is no edge between the diamond and the lower cross |

- **Doors:** eight leaves of 6.37 m across the opening, faces in turn at v 16.80 and 16.65, ribs every 0.30 m (F for count and depth), dark joints 0.20 m wide (M: 0.23 to 0.25 in October 2025), **a dark line 0.25 m high under the head** (M in both films), and no sill: the floor's front is painted as the leaves.
- **Red lamp:** rod 0.06 m, u 0.0, v 17.05, h 12.5 to 12.8; lens 0.5 m, middle h **12.9**. The FAA obstacle file has it: record 06-025870, a building lit red, 210 ft above sea level or h 12.9, at u -1, v 16 (P). Both frames of the take-off film show its head at the same place (M).

# Del Monte terminal

**It is built and installed** by `del_monte_terminal.py`; what it taught is in [the KMRY lessons](../kmry.md#del-monte-terminal). Figures below marked "run 2" and "run 3" were corrected by that build: six frames of the take-off film, 2:54 to 3:03, also show the west side.

## What is seen of it, and by whom

**The hangar hides it from the cab.** Worked out with all masses in place: with flattening on the controller sees its south-west corner alone, a piece of tiled roof and the tan wall under it, west of u -3. With flattening off the west wing's roof also rises over the hangar's edge. The roof lights and the chimney stay hidden.

So the tiles are judged first **from the ramp and from the air**: pilots park 30 to 80 m before the front, and a camera flown up sees all roofs. The cab's piece is the south-west one, 173 m off, at 9.5 pixels per metre.

## Ten things that must be right

1. **Two hipped wings toward the ramp, a lower roof between them.** All of it tiled, all at one slope.
2. The east wing is wider behind than in front, so it has **two ridges**, the southern one higher.
3. Behind, one long slope runs down from the middle's ridge to a single storey.
4. The eaves stand 0.85 to 1.15 m out over dark timber.
5. Each wing front: a balcony with dark rails before a pair of glass doors, a wide window below.
6. **Four round arches** between the wings, 1 m deep, under an open gallery: dark posts and a rail before a tan wall with four window bands (run 2); dark boards close the gallery's two ends.
7. Tan plaster, dark brown timber, clay tiles. Nothing white but the plant in the roof wells.
8. Four roof lights in a row on the front slope, four behind the ridge, two small grey ones below.
9. One brick chimney at the inner side of the east wing.
10. Two low walls before the arches, open in the middle.

## Roofs

All L; half the returns within 0.01 to 0.02 m. Eaves are the lower edges.

| Roof | Plane, h | Eave |
|---|---|---|
| **East wing**, west slope | 2.996 + 0.3273 u | u 10.9, h 6.57 |
| East slope, northern part, north of v 8.4 | 12.498 - 0.3215 u | u 18.4, h 6.58 |
| East slope, southern part | 13.458 - 0.3345 u | u 20.6, h 6.57 |
| Hip to the north | 11.40 - 0.3179 v | v 15.15 |
| Hip of the southern part, to the north | 6.57 + 0.33 (8.4 - v) | v 8.4, from u 18.4 to 20.6 |
| Hip to the south | 9.20 + 0.3266 v | v -8.07 |
| **West wing**, west; east slope | 9.586 + 0.3269 u; 6.375 - 0.3322 u | u -9.2; u -0.75 |
| Hips, north; south | 11.27 - 0.3094 v; 7.00 + 0.3276 v | v 15.2; v -1.3 |
| **Middle**, front slope | 8.23 - 0.2673 v | v 9.7, h 5.64 |
| **Middle and south**, one slope | 6.25 + 0.3285 v | v -8.1, h 3.59 |
| Hip at the south-west | 6.649 + 0.3303 u | u -9.1, h 3.64 |
| Entrance gable | 4.90 + 0.3335 u and 4.96 - 0.3163 u | u -3.8 and 3.9; its end at v -9.3 |
| Lean-to along the south-east | 5.856 + 0.2822 v | v -9.35, h 3.22; u 8.6 to 21.3, up to v -8.0 |
| Low roof on the west side | 6.51 + 0.2749 u, with a hip of 0.33 at both ends (run 2, L) | u -10.4, h 3.65; v -1.1 to 12.0, up to the wall |

**Points to check the planes by:** east wing's ridges u 14.64, h **7.79**, v 11.4 to 4.7, and u 15.81, h **8.17**, v 3.55 to -3.2; west wing's ridge u -4.89, h **7.98**, v 10.6 to 3.0; middle's ridge v 3.31, h **7.35**; entrance gable's ridge u 0.1, h 4.93, running into the slope at v -4.0.

- **Build each roof as a closed slab 0.18 m thick,** its top the plane above. The edge is dark timber. Its underside is parallel to the top, dark, and closed against the wall.
- **Ridge and hip caps:** closed half-round strips of five faces, 0.26 m wide, 0.12 m high, in the tiles' paint. One face along the crest, 0.08 m wide, at tone 0.92; the sides and the ends at 0.60, all lit as level faces. The sides are `tan_matt` at a tint of 0.62, 0.65, 0.78, since in the tiles' paint they mirrored the sky and measured L\* 63. In the film a cap is one thin pale line between two dark ones. They run along every ridge and hip. Valleys get none.
- **The gap to the hangar,** 0.7 m wide, stays open. The lidar has something low in it, seen by nobody.

## How the tiles are drawn

- **One tile that wraps both ways,** 1.16 m across the slope (four rows of barrels at **0.29 m**) by 1.20 m down it (three courses at **0.40 m**). Both steps are measured on the straightened film frame (M). Image 256 px across the slope and 64 up it (run 3; 256 before, which blurred the barrels away from the ramp).
- The barrels run **down the slope** on every plane: texture u along the eave, v up the slope.
- **Relief** in the normal map, round barrels 0.05 m high at strength 0.6. No geometry, not even at the eaves.
- **Colour within the tile:** crown 1.05, channel 0.60 (review: the 5 L\* asked for before left the north slopes flat, since the sun runs along their barrels; its 0.70 gave them a swing of 5.5 where it asks for 7), 3 L\* between single tiles, and a shade of 0.92 at each course's lower end (run 3, S). The deep black-and-white of the film is low sun; the app's sun draws it from the relief.
- **Why it holds at a distance:** at 60 degrees from 173 m one barrel is 2.8 pixels, the size at which stripes crawl. The tile's mean is the paint itself, so the smaller images fade to one plain clay tone. If still D9 crawls, halve the relief first, then the colour; never coarsen the step.
- Patches of three to five tiles differ by up to 2 L\* in vertex colour, over 4 m or more, so that no plane is one flat orange.

## On the roof

| Part | Place | Drawn as | Basis |
|---|---|---|---|
| **Four roof lights, front slope** | middles u **0.2, 3.55, 6.9, 10.15**; v 4.65 to 5.95 (run 2; 3.9 to 5.2 before); 1.3 m wide | closed boxes 0.15 m over the tiles, parallel to the slope: pale grey rim 0.08 m, glass top | M, N, 0.2 m |
| Four behind the ridge | the same u; v 0.75 to 2.05 (run 2) | the same | N, 0.4 m |
| Two small ones | u 0.1 and 3.5, v -2.5 to -1.6 (run 2), 0.9 m wide | the same, grey instead of glass | N, 0.4 m |
| **Two wells with plant** | u -5.0 to -2.5 and 8.2 to 10.6; v -3.4 to -1.6 | sunk to a level pale floor at h 4.83, sides dark | L, N |
| **Chimney** | u 12.3, v 3.7; 0.42 (run 2) by 0.65 m; top h **8.9** | brick block from the tiles up, dark cap 0.10 m high, 0.05 m out | M in two frames, N |

## Walls

| Wall | Place | Basis |
|---|---|---|
| East wing, front | v **14.4**, u 11.8 to 17.25 | M |
| East wing, west; east side | u 11.8; u 17.25 north of v 7.6, then u 19.75 (run 2) | M |
| West wing, front | v **14.4**, u -8.35 to -1.7 | M |
| West wing, sides; south | u -8.35 and -1.7; v -0.8 | M; M, run 2 |
| **Room under the low roof** | u -9.5, v -0.95 to 9.5 | M, run 2 |
| Middle, arches; wall behind them and the gallery | v 8.35; v 7.30 | M, three frames, 0.2 m; the 1.07 m between them 0.05 m |
| Single storey | west u -8.35, south v -7.6, to u 19.75 | M, run 2, at its west corner |
| Under the entrance gable | closed gable wall at v -8.7, u -3.2 to 3.3 | S |

**Wing fronts,** M, 0.1 m; east wing first:

| Part | East wing, u | West wing, u | h |
|---|---|---|---|
| Upper windows, two panes wide, three high | 16.45 to 15.6; 13.5 to 12.65 | -3.1 to -4.0; -6.1 to -7.0 | 4.70 to 6.12 |
| Glass doors, two leaves | 15.4 to 13.65 | -4.2 to -6.0 | 3.67 to 6.12 |
| **Balcony**, v 14.4 to 15.5 | 16.75 to 12.3 | -2.7 to -7.45 (run 2) | floor slab 3.26 to 3.67, rail top 4.72 |
| Lower window, four leaves of two panes, three high (run 3) | 16.45 to 12.6 | -3.1 to -7.0 | 1.45 to 3.0 |
| Wall lanterns, 0.30 by 0.53 m, 0.22 m out (run 2) | 16.95 and 12.2 | -2.6 (run 2) and -7.5 | 2.45 to 2.98 |

- **Ten more wall lanterns** of the same size and height (run 2; the inner sides M, three frames): u 11.8 at v 10.4 and 13.55, u -1.7 at v 9.5 and 13.0; u 17.25, v 9.3; u 19.4, v 7.6; and on the west side u -8.35, v 10.85 and -6.95, and u -9.5, v 3.45 and -0.76.

- **Balcony rails** are three closed panels 0.06 m thick, upright bars 0.104 m apart drawn in the image (run 3), corner posts 0.15 m (run 2), and a second post at the wall. The middle, before the door, is the same picture at a tint of 0.45, 0.55, 0.70. The lidar has returns on them at v 15.5, h 4.7.
- **West wing's inner side,** u -1.7: a window at v 10.6 to 12.6 (run 2), h 4.6 to 6.2, and one below, h 1.55 to 3.05 (M). The east wing's outer side, u 17.25: a window at v 11.2 to 12.85, h 4.6 to 6.2, and one below at v 11.85 to 13.2, h 1.45 to 3.05 (M, run 2).
- **East wing's inner side,** u 11.8: windows at v 11.4 to 13.3, h 4.6 to 6.2 and 1.5 to 3.05. A dark door 2.70 m high beside the arches on both inner sides, v 8.45 to 9.35 in the east and to 9.2 in the west (M, frames 057 to 064; the west one 0.7 m).

**Middle,** M, 0.1 m along u and h. The depths: posts and rail at v 8.85, beam at 8.80, arches at 8.35, everything behind them at 7.30 (M, three frames).

| Part | u | h |
|---|---|---|
| **Arches**, 2.5 m wide, half round | middles 10.24, 7.03, 3.75, 0.47 | top **3.22**, springing 1.97 |
| In arches 1 and 4: windows | | sill 0.95 |
| In arches 2 and 3: double doors under a level bar, with glass beside and over them (run 3) | bars at 0, 0.46 and 0.92 m from the arch's middle | panes from 0.95, bars at 1.36, 1.77, 2.18 and 2.68; timber below |
| Pale beam over them, the wall under it at tone 0.80 | -1.7 to 11.8 | 3.37 to 3.75 |
| **Gallery**, open: a floor, a tan wall 1.5 m behind the posts, darker boards under the windows, a rail at h 4.68 to 4.76 (run 2) | -1.4 to 11.8 | 3.75 to 5.64 |
| Its four window bands, six panes wide | 11.55 to 8.9; 8.35 to 5.7; 5.1 to 2.4; 1.85 to -0.85 | 4.20 to 5.40 |
| Its posts, 0.18 m (run 2) | 8.6, 5.28, 1.96, -1.3 and 11.74 | 3.30 to the eave |
| Lanterns on the piers, 0.2 by 0.6 m (run 2) | 8.6, 5.28, 1.96 | 2.45 to 3.05 |
| **Low walls**, v 14.0 to 14.4 | 11.8 to 6.95, and 3.25 to -1.7 (run 2) | 1.25; a pier 0.45 m wide at each end, 1.42 |

- Garlands, wreaths, tables and the small sign in the film are left out. Between the low walls and the arches the satellite picture is the ground.

**South,** seen in no photo from the ground (S), **and west** (M, run 2, 0.15 m, in the take-off film from 2:59 to 3:02):

| Wall | Build |
|---|---|
| Under the entrance gable | A double glass door, u -1.0 to 1.0, head 2.3 |
| South wall, v -7.3 | Windows 1.2 m wide, h 1.0 to 2.3, middles u -7.0, -5.0, 6.0, 8.0; plain east of u 10 |
| West wall, u -8.35, under the low roof | h 1.40 to 2.95. In the wing's wall v 11.2 to 13.15 and a door at v 9.8 to 10.5; in the room's v 5.5 to 8.25 and -0.55 to 2.2; in the single storey's v -6.1 to -3.4. The room's north end has a dark door, u -9.4 to -8.55. Doors to h 2.93 |
| Upper west wall | Four windows, h 4.60 to 6.12: v 11.3 to 13.2, 6.85 to 8.7, 3.0 to 4.85 and -0.3 to 1.5 |
| Upper south walls of both wings | One window in the east wing, u 15.05 to 15.95, h 4.7 to 6.1. The west wing has room for none: the roof before it reaches h 5.99 (run 2) |

- NAIP shows cars nosed up to the south side and planting at both corners, so doors stand only under the gable. The cab sees the first two windows of the south wall.

# The four north hangars

## What a controller and a pilot notice

| From | |
|---|---|
| **Cab** | Four different outlines in a row, 9 degrees wide, just under the horizon. **The arch of C and the tall salmon box of B** stand over the other two. Black openings under pale walls. Then A's long tan wall with its white lid and window corner, last D's white low gable |
| **Runway and taxiway** | The fronts square on, 90 to 250 m off: B's black hall, C's leaves under one dark beam, D's white rail over its door |
| **Never seen from the cab** | Backs, east sides, C's back hall, B's side roofs |

- The rows of small hangars before A stay as the map's buildings. Those before B are drawn only with flattening off; then they hide the foot of B's hall.

## Ten things that must be right

1. **C's roof is one true arc** from wall to wall, radius 40.5 m. Not an ellipse, not a gable with a round top.
2. **A straight dark beam** runs under C's arch and on past both sides of the hall.
3. C's front is wider than its hall: a screen at each end with nothing behind it but a low shed.
4. **C's leaves stand in steps, two openings among them,** one narrow, one twice as wide.
5. **B is a plain salmon box over one wide black opening:** 5.9 m of blank wall above 7.8 m of dark.
6. B's roof is red, its lower roofs are brown, none of its edges has a rim.
7. B's east side goes down in two steps, both leaning outward.
8. **A is long and low with a cream corner,** two bands of dark windows on it, and a box on its front edge.
9. D is a low white gable between two upright piers, with a white rail across.
10. D's door has **one leaf in the middle,** dark on both sides.

## A, storage building

| Part | Plan, u and v | h | Basis |
|---|---|---|---|
| Main roof, ridge along u at v -1.5 | u -22.1 to 24.6, v -21.4 to 18.4, corner cut from (-22.1, 12) to (-14, 18.4) | 9.46 - 0.0203 times the distance from the ridge: 9.06 at both eaves | L, 0.012 |
| **Office corner** | u 21.9 to 27.9, v -21.42 to -11.9 | 9.20 + 0.0245 u: 9.73 to 9.88 | L, 0.007 |
| Roof strip behind it | u 21.9 to 24.6, v -11.9 to -3.5 | 9.40 + 0.0161 u | L |
| Box on the front edge | u 2.05 to 5.9, v -21.4 to -17.1 | 10.80 | L, M |
| Box on the back edge | u 1.5 to 5.7, v 14.2 to 18.4 (run 4; its own wall is the building's) | 10.75 | L |
| Small plant on the office | u 23.55 to 24.85, v -18.2 to -17.2 (run 4) | 10.78 | L, M |
| **Parapet, 0.25 m thick (S), run 4** | round the office and the strip behind it, along the whole east side, and along the back from u 24.6 to 12.5 | **10.23** | L, 96 returns; M, three films |

**Front,** v -21.4, M in two films, 0.1 m:

- Pale band along the eave, 9.06 to 8.69, over ribbed tan. It stands out 0.12 m (run 4: its shadow in August 2026) and runs on across the office. The boxes have a pale top band 0.25 m deep.
- **Pale downpipes** 0.15 m wide (run 4; 0.22 before) at u **-14.55, -5.37, 3.6 and 12.75**, from the band to the ground.
- **Dark green doors** in pale frames 0.2 m wide: u -8.25 to -7.25, -2.1 to -1.15 (head 2.20), -0.6 to 1.8, 5.55 to 6.4, 6.95 to 9.4, 9.95 to 12.25. Heads 2.45. **A seventh at -9.85 to -8.85 (run 4),** seen in November 2025; its left end may lie farther out. The first two and the last three share one pale surround each, 0.35 m over the heads.
- Two brown lamp boxes, 0.45 m wide, 0.28 high and 0.38 out, u -10.3 and 13.9, h 5.86 to 6.14 (run 4: what reads 0.9 m high in August is the box and its shadow).
- **Office:** cream. Window bands u 22.1 to 27.45, h **7.25 to 8.65** and **4.20 to 5.60**, four panes each, bars at 23.45, 24.8 and 26.15. The lettering above is left out. Pale uprights at both ends, u 21.9 to 22.1 and 27.6 to 27.9 (run 4).
- **Office's east side:** the same two bands, v -20.5 to -13 (S). All other sides plain ribbed tan with the pale band. Back: three green roller doors 3.0 by 3.0 m, u -12, 0 and 12 (S; -15 before run 4, over the cut corner).

## B, tall flat-roofed hangar

| Part | Plan, u and v | h | Basis |
|---|---|---|---|
| **Main hall** | u **-24.7** (run 4: M, three films; -25.1 before) to 13.5, v -9.5 to 6.4 | 13.55 - 0.0202 v: **13.74** in front, 13.42 at the back | L, 0.009 |
| Two-storey side | u 13.5 to 20.2, v -9.3 to 12.7 | 9.63 - 0.1262 u: 7.93 to 7.08 | L, 0.009 |
| Low side | u 20.2 to 27.9, v -9.0 to 12.7 | 7.35 - 0.1210 u: 4.91 to 3.97 | L, 0.010 |
| Low back | u -24.7 to 13.5, v 6.4 to 12.7 | 7.00 - 0.2469 v: 5.42 to 3.86 | L, 0.011 |

- **Opening:** u **-24.0 to 12.5**, head **7.80** (M, three frames). Dark room to v -7.5. Its scaffolds and boxes are left out.
- **Edge band** all round the main roof, 0.35 m deep, grey-brown (M).
- **The two side roofs stand out 0.5 m over their east walls,** which are at u 19.7 and 27.4 (run 4: M, December 2026 and November 2025). Their edges are brown bands 0.15 m deep.
- Four flood lamps on short brackets: heads 0.50 by 0.34 m, 0.42 to 0.85 m out, at u -24.1, -11.67, 0.45 and 12.9, h 9.82, 10.26, 10.10 and 9.78 (run 4: L on three, M). A fifth, never seen lit, under the edge band at u 10.8, h 13.2. A sixth, never seen lit, under the edge band at u -24.25, h 13.2 (M, three films). A dark field on the west pier, h 4.95 to 6.9 (both run 4: M, three films). Two small vents, 0.5 by 0.25 m, dark flush cells, at u 4.55, h 13.0, and u 4.25, h 10.65.
- **Two-storey side, front:** dark windows u 13.75 to 14.65 and 16.25 to 18.25, h 5.1 to 6.9 (M). Between them two short vents, u 14.95 to 15.5, h 6.29 to 6.42 and 6.84 to 6.97 (run 5: M, both films). Below, a low dark opening, u 13.6 to 16.7, head 2.45 (run 5: M, November 2025 alone; a small hangar hides it in December). A third dark field, u 18.6 to 19.35, h 5.3 to 6.95 (M, two films).
- **Low side, front:** a wide white door, u 20.1 to 25.5, head 3.0 (M). Beside it a small window, u 25.65 to 26.5, h 2.20 to 2.95 (run 5: M, December 2026 and November 2025). A dark slit, u 24.4 to 25.55, h 3.77 to 3.93 (M, two films). The dark wedges on this front are painted decoration and left out.
- West wall plain, a little paler than the front (M). Back: a door every 7 m, 1.0 by 2.1 m, five of them from u -20 (S). East side plain (S).

## C, the arch

| Part | Plan, u and v | h | Basis |
|---|---|---|---|
| **Hall** | u -19.6 to 20.2, v -14.9 to 5.5 | arc about u 0.39, h -25.57, radius **40.53**: crown **14.96**, 9.69 at the west wall, 9.79 at the east | L, 0.012 |
| **Beam, a small hood (run 5)** | u **-25.1 to 25.7**, v **-16.05** to -14.9; over the screens on to v -13.95 | foot 9.25; top 9.64 in front, climbing 0.27 a metre to 10.03 at v -14.6 | L, 127 returns; M, three films |
| Low shed, west | u -25.0 to -19.6, v -14.7 to 5.4 | 6.15 + 0.0766 u: 4.24 to 4.65 | L |
| Low shed, east, front part; back part | u 20.2 to 25.7, v -14.7 to 0; 0 to 5.5 | 4.72 - 0.0677 u: 3.35 to 2.98; 6.30 - 0.0819 u: 4.65 to 4.20 | L |
| **Back hall**, a smaller arc | u -9.2 to 9.5, v 5.5 to 20.0 | about u 0.32, h -7.39, radius 19.34: crown 11.95 | L, 0.012 |
| Block beside it | u 8.9 to 12.3, v 6.8 to 17.6 | 9.24 + 0.2619 u: 11.57 to 12.46 | L |
| Low part beside that | u 12.3 to 17.1, v 5.5 to 17.7 | 7.61 - 0.2480 u: 4.56 to 3.37 | L |

- Arcs: at least 24 pieces over the hall and 16 over the back hall, smooth shaded. The middle of a piece is then within 0.01 m of the arc.
- **The beam is no level bar (run 5).** Its top is a small roof that falls outward: the lidar climbs from 9.62 at v -16.17 to 10.15 at -14.6, and in November 2025 the sun lies on its top over a darker front. With it the beam's four ends fall 1 to 4 pixels from their places in three films.
- **Rim of the front arch:** a band 0.35 m deep along the arc, in the beam's paint, 0.10 m proud (M).
- The beam hides the arc's ends: in the films it meets the beam's top at u -18.7 and 19.4.

**Front,** M from three films, 0.15 m. State of **August 2026**, the newest that shows it; the leaves slide, and in November 2025 they stood otherwise.

| u, from | to | What | Face at v |
|---|---|---|---|
| -25.0 | -19.4 | fixed screen | -15.90 |
| -19.3 | -14.2 | leaf | -15.75 |
| **-14.2** | **-9.6** | **open** | |
| -9.6 | -4.6 | leaf | -15.05 |
| **-4.6** | **5.2** | **open** | |
| 5.2 | 9.9 | leaf | -15.05 |
| 9.9 | 14.9 | leaf | -15.40 |
| 14.9 | 19.85 | leaf | -15.75 |
| 20.0 | 25.6 | fixed screen | -15.90 |

- Leaves are closed slabs 0.12 m thick, up into the beam and down into the skirt. Screens are 0.15 m thick, with a back face. Dark back wall at v -13.2, floor from there to -15.95, in the two open bays alone (run 5); behind the leaves the wall is dark at v -14.9. A dark post stands behind the slit beside each screen.
- **The order of depth is measured (run 5; an estimate before):** in both frames of August 2026 the hood's shadow on the leaves is 0.5, 1.3 and 2.1 m long, on the outer two, the middle one and the inner two. Three tracks, evenly spaced; how far apart follows from the room between the hood's edge and the hall's front. The leaves darken softly under the hood, over 0.5, 1.1 and 1.5 m, to tones 0.85, 0.72 and 0.60.
- The lamps seen burning inside are left out. Sides and backs plain ribbed. Back hall's north side: one door 8 m wide, 6 m high, in leaves, middle u 0.3 (S).

## D, the gable

| Part | Plan, u and v | h | Basis |
|---|---|---|---|
| **Hall**, ridge along v | u -11.2 to 13.95, v -16.9 to 14.5 | 9.603 + 0.1527 u and 10.0 - 0.1523 u: ridge **9.80** at u 1.3, eaves 7.89 and 7.88 | L, 0.016 |
| West side | u -17.0 to -11.2, v -17.0 to 14.5 | 5.26 + 0.1161 u: 3.28 to 3.96 | L |
| Its north end (run 5) | u -17.0 to -11.2; a ridge along u at v 17.5 | 4.48 at the ridge, falling 0.36 a metre to the front and 0.41 to the back, to v 20.6; white in front, shingled behind | L, N |
| **Office before the west side (run 5): walls** | u -20.35 to -17.0, v -19.9 to -1.9, and on to u -13.1 before the pier | eaves 0.5 m farther out | L, M |
| **Its shingled edge** | on the west, south, north and east; 0.90 m wide, 0.15 m on top | white fascia 2.38 to 2.60, then up to **3.50** | L, 70 returns; M |
| Its sunk roof | behind the edge | 2.97, falling 0.10 a metre inward; 2.82 in the lidar | L |
| Box, west | u -21.3 to -17.0, v 7.5 to 14.5 | 4.05 | L |
| East side, back; middle; front | u 13.95 to 21.9; v 2.2 to 14.5; -6.0 to 2.2; -17.0 to -6.0 | 3.31 - 0.0148 u; 5.36 - 0.0193 u; 3.38 - 0.0189 u, tilted by 0.02 a metre along v about v -11.5 (run 5, against dashes) | L |
| Back | u -11.2 to 13.95, v 14.5 to 20.5 | 11.66 - 0.412 v: 5.69 to 3.21; a ridge along v at u -9, h 5.72, falling 0.31 a metre to both sides, as far as v 20.6 (run 5); all of it shingled | L, N |

**Front,** M from two films, 0.15 m. The dossier had the door only.

- **Two piers (run 5),** closed boxes 2.5 m deep, v **-18.5** to -16.0: u **-13.8 to -10.95** and **13.05 to 15.85** (L, 32 returns; M). Beside the door the west one steps back to v -17.75, as far as u -10.1. Pale caps 0.15 m high stand out 0.10 m and fall outward by 0.09 a metre; their tops are at 7.54 in front. They stand higher than the roof beside them.
- **White rail,** u -10.1 to 13.05, v -17.7 to -16.9, h 5.83 to 6.22, its top climbing to 6.37 at the wall (L, 52 returns).
- **Door,** head 5.80: dark from u -9.6 to 1.3, one leaf **1.3 to 7.2** at v -17.1, dark to 11.6, a leaf edge from there to the pier. Dark back wall at v -15.1.
- Gable wall over the rail plain. Trim along the gable 0.25 m deep, a little darker. Letters and the small sign on the west wall are left out.
- **The office's windows and door (run 5: M, the frame at 5:14 of August 2026; an estimate before).** Front: one window two panes high, u -18.1 to -16.2, h 1.10 to 2.05, and a dark door, u -15.05 to -13.9, head 2.05. West side: a large one, v -19.4 to -17.5, h 1.20 to 2.10, and five small high ones, h 1.60 to 2.10, v -15.9 to -14.5, -13.8 to -12.9, -11.6 to -10.5, -9.9 to -8.7 and -6.2 to -5.0.
- Sides, back and east side plain; two doors 1.0 by 2.1 m in the back, u -4 and 8 (S).

# Materials

Working back through the app's tone curve with the factors measured on this airport's terminals: a sunlit wall reaches it at 0.73 of its linear base, a shaded one at 0.185, a level roof at 0.56. Ranges are screen values at noon in late December. **Photo** is the measured value the paint comes from.

**Del Monte**

| Material | Base | Rough | Photo | L\* aimed at, sun; shade |
|---|---|---|---|---|
| `front_tan`: hangar front, terminal walls | `#CFB294` | 0.80 | `#C8A98C`, overcast, October 2025 | 58 to 65; 24 to 31, C\* under 25 |
| `side_metal`, ribbed: back and sides, shed | `#C2B5A9` (run 1; `#C8B3A2` gave C\* 9.6 at night from the cab) | 0.60 | `#C4AF9E`, the same film | 58 to 65; 23 to 31 |
| `door_grey`, ribbed, reflection 0 | `#ACA5A0` | 0.60 | `#A9A29D` to `#8E8984` | 52 to 60; 17 to 25 |
| `roof_white` | `#DDDBD7` | 0.92 | white in four NAIP years | 64 to 72, never over 80 |
| `tile_clay` | `#D9AD8A` | 0.88 | NAIP: 14 to 16 L\* under the white roof, C\* 12 to 31 | 50 to 64, C\* 20 to 30 |
| `timber_dark`: eaves, gallery, rails, frames and bars | `#504C48`, reflection 0.3 (run 3; `#4A4744` at 1 measured 21 in sun) | 0.90 | `#2F363C`, shade | 9 to 18; under 8 |
| `trim_dark`: roof edge, downpipes, chimney at its own tint | `#7A7068` | 0.75 | dark line in both films | 30 to 38 |
| `tan_matt`, `front_tan` without reflection (run 3): sides toward the arches and the hangar, inside the arches, and as timber on the gallery's and the arches' floors. Tints: toward the arches 0.76, 0.80, 0.90; toward the hangar 0.855, 0.90, 1.0; inside the arches 0.57, 0.60, 0.67; the sides of ridge caps 0.62, 0.65, 0.78 | `#CFB294` | 0.95, reflection 0 | | as `front_tan` in shade |
| `rail`: the balconies' panels (run 3) | image, `front_tan` and `timber_dark` | 0.80 | | |
| `glass` | image, `#14191C` to `#2A3338` | 0.15, specular 0.3 with a tint of 5 over 0.3 (run 3; 2 before) | panes L\* 37 beside a wall of 35, frame 063 | look guide |
| `glass_side`, windows facing east and west | as `glass` | 0.15, specular 0.3 with a tint of 2 over 0.3, no light | L\* 5 to 16 in walls of 22 to 42 | 12 to 20 |
| `lamp_lens`; `lamp_lens_low`, the hangar's box lamps | `#C9CBC9`, the terminal's `#AEB0AE` (run 3; the first measured 71 in sun); `#7A7068`, never lighter than the wall by day | 0.50 | | 55 to 65 |
| `obstruction_light` | `#C4756F` | 0.50 | | 30 to 45 |

- **The dossier's `#C9805E` for the tiles is too red and too strong.** It came from one shaded film frame. In all four NAIP years the tiles are a pale clay, close in colour to the walls.
- Roof lights and vents on the hangar are `roof_white` at tones 0.90 and 0.60, the brick is `trim_dark` under a red vertex tint, C\* at most 20.
- **The front faces north and has no sun all winter.** L\* 24 to 31 there is right.

**North hangars**

| Material | Used on | Base | Rough | Photo | L\* aimed at, sun |
|---|---|---|---|---|---|
| `rib_tan`, ribbed | A | `#B8AA94` | 0.60 | `#B8AA94`, 22 December 2026 | 54 to 61 |
| `office_cream`; `edge_pale` | A | `#C3BEAE`; `#DDD8CB` | 0.70 | `#C0BBAA`; `#D2D1C8` | 61 to 68; 70 to 76 |
| `door_green` | A | `#66756A` | 0.70 | `#4A574B` | 30 to 38 |
| `salmon` | B | `#CCAB8F` | 0.75 | `#CBAA8E`, 22 December 2026 | 56 to 63, C\* under 26 |
| `roof_red`; `roof_brown` | B; B and D | `#C88A77`; `#988980` | 0.90 | 25 L\* under a white roof, NAIP 2022 | 40 to 47; 40 to 47 |
| `gutter_brown` | B's edge; on lamp heads and arms of A and B at tone 0.25 (run 5); C's hood and rim have `beam_brown`, `#908275`, which is its tone 1.1 (run 5) | `#8A7C70` | 0.75 | `#7E7871` | 36 to 48 |
| `panel_pale`, ribbed | C | `#C1BFB8` | 0.65 | `#A5A4A0`, August 2026 | 61 to 68 |
| `roof_grey` | C | `#C1C5C4` | 0.90 | 8 to 13 L\* under a white roof | 55 to 68 |
| `wall_cream`, ribbed; `rail_white` | D; D and B's wide door | `#C4BFB2`; `#DAD8D0` | 0.70 | `#B9B5AA`; `#D6D2CA` | 61 to 68; 70 to 76 |
| `roof_white` | A at tone 0.93, D | `#DDDBD7` | 0.92 | NAIP | 60 to 72 |
| `shingle` | D's office | `#6D6861` (run 5; `#7C766E` measured 41 in sun) | 0.92 | `#413F40`, shade | 25 to 37 |
| `dark_gap`, reflection 0.3 | openings of B, C, D | `#3A3C3E` | 0.90 | `#181818` to `#2A2B36` | 4 to 16 |
| `glass`, on D `glass_porch`; `lamp_lens` | A, B, D | as Del Monte; B's lenses `#7A7068` (run 4), dark by day in all films | | | look guide |

- The lightest sunlit OSM wall facing the same way measured 68 at this airport. No wall is more than 8 over it; `edge_pale` and `rail_white` are the ones to check.
- B's panes are one flat colour, `#1C2226`, without an image, as `glass_plain`. A's lit panes are `glass_lit`, with `glass`'s image and a plain glow, so that A keeps to three images (run 4). D's grey east roof, front part: `roof_white` at tone 0.80 (N).
- **A's and B's walls give off a trace of green and blue at night,** (0, 0.004, 0.010) and **(0, 0.012, 0.020)**, so that the tone curve does not turn them brown (run 5). It is no light, and by day the app keeps it off.
- **The bars between panes have a tenth of the glass's reflection,** through the alpha of the pane's picture (run 5).
- No material is shared between a wall and a roof. A level face has roughness 0.88 or more.

## Images

| GLB | Images | What is on them |
|---|---|---|
| Hangar | 3, 512 px | Rib tile, colour and relief; pylon sheet, relief only |
| Terminal | 5, 512 px; tiles 256 | Tiles, colour and relief, 256 by 64 (run 3); panes, colour and light, their bars being cells of the wall (run 3); balcony rail |
| A | 3, 512 px | Rib tile, colour and relief; office panes |
| B, C | 2 each | Rib tile, colour and relief |
| D | 3 | Rib tile, colour and relief; one pane of the office's windows |

## Night

No night photo of any of the six was found. **Lamps are built where a film shows a lamp, lit weakly; rooms stay dark unless a line says otherwise** (S). Levels multiply the look guide's colours.

| Part | Light | Level |
|---|---|---|
| Red lamp on the hangar's crown | `obstruction_light`, (1.0, 0.05, 0.02), steady | full |
| Hangar: flood lamp and street lamp; four box lamps | `lamp_lens` and `lamp_lens_low`, cool | 0.60; 0.35 |
| Hangar: row of twelve over the sign that is left out | none | 0 |
| **Terminal, ground floor:** arches and both wing windows | warm | 0.35, the fourth arch and one leaf in four of the windows at half (run 3; one pane in three before) |
| Terminal: gallery and upper windows | warm, the two middle gallery bands, the east wing's door | 0.20 |
| Terminal: wall and hanging lanterns | `lamp_lens`, warm | 0.50 |
| Terminal: south and west windows | warm, the first of the south wall alone | 0.20 |
| B: four flood lamps | `lamp_lens`, cool | 0.60 |
| A: office bands | cool, one pane in four | 0.30 |
| C, D, every opening | none | 0 |

- No pool of light on any wall or on the ground. At night, with darkening on, unlit walls measure L\* 8 to 17, dark openings 0 to 5. B's front may reach C\* 7.8 from the cab with darkening off; with it on it is neutral, C\* at most 1.3.

# OpenStreetMap

| Entry | `replaces` |
|---|---|
| `del-monte-hangar` | `way/24403860` |
| `del-monte-terminal` | `way/151681769` |
| `north-hangar-a`, `-b`, `-c`, `-d` | `way/151681748`, `way/151681734`, `way/151681713`, `way/151681730` |

- **With flattening on the app draws only A of the four north ones today.** The outlines of B, C and D lie under the lifted ground; with it off they stand there (D). Hide all four all the same.
- **Nothing else is hidden.** These stay as they are: way/871972099 and way/871972100, the two open roofs east of the Del Monte hangar; the small hangars way/559075669 to way/559075688 before A and B; way/151681725 behind B; way/151681703 east of D.
- **Known, reported with a still and not mended:** the satellite picture's own roofs lean out by about 2 m, before Del Monte's front and east of B.

# Stills

Cameras in u, v, h of the building named. **Solved** ones go into `views.photo`: yaw anticlockwise from +u, roll as that function takes it. Errors are the distance in pixels between this brief's points and the photo.

**The three Del Monte frames have lens distortion,** which `views.photo` does not know. Straighten the frame before laying the still over it: the pixel at q from the picture's middle is read at q (1 + 0.0669 r²), r being q's length over 3620. At the picture's sides that is 36 pixels.

| Still | Camera | Compare with; error near and far |
|---|---|---|
| **Del Monte** | | |
| **D1. From the cab, day, low sun, night** | Hangar: eye 94.2, -78.8, 20.49; bearing 326, 9 down, 60 wide; bearing 322, 6 down, 25 wide | "Where the controller stands". Once with flattening off: h 33.13, 14 and 10 down |
| **D2. Hangar front** | Hangar: eye -8.49, 87.03, 2.32; yaw -85.60, pitch -1.92, roll -1.38; focal 3620; 3840 by 2160 | [Take-off film](https://www.youtube.com/watch?v=O7v8XcAoEcA) at 2:52. East corner's top 110, 567: 5; west corner's top 3481, 466: 9; crown 1407, 446: 3 |
| **D3. Both buildings** | Hangar: eye -24.99, 87.22, 1.91; yaw -85.56, pitch -1.61, roll -1.40; the same focal and size. In the terminal's frame the eye is 28.64, 84.36, 2.41 | The same at 2:54. Hangar's west corner 2571, 501: 8; terminal's east hip 2921, 671: 15; roof lights 3202, 732 and 3587, 725: 6 and 12 |
| **D4. Terminal front** | Terminal: eye 12.67, 84.66, 2.34; yaw -86.05, pitch -1.60, roll -1.45; the same | The same at 2:56. East hip 2067, 700: 6; chimney 2181, 676: 2; west hip 3063, 657: 17; far eave 3341, 702: 14; hangar's back corner 1860, 678: 5 |
| D5. Ramp | Hangar: eye -20, 75, 3, aimed at -20, 17, 5, 60 wide | [Landing film](https://www.youtube.com/watch?v=dCzVI7-sPpQ) from 55:20, by eye: doors, colours |
| D6. Close, terminal | Terminal: eye 20, 45, 3, aimed at 4, 10, 3.5, 60 wide | Arches, balconies, tiles |
| **D7. Runway** | Hangar: eye -20, 300 at h 5 and 40, 25 wide; -20, 1000, 15 and -20, 3000, 60, 15 wide; aimed at -20, 17, 5; each again 0.5 m aside | No crawl, no dash behind the crown |
| D8. From the air, street side | Hangar: eye -75, -80, 45, aimed at -25, 0, 3, 60 wide; straight down, 110 m wide | NAIP: roof lights, wells, hips, gable |
| **D9. Tiles from afar** | Terminal: eye -45, -50, 8, aimed at 0, 0, 3, 60 wide; and from 173 m on bearing 137, h 21, 60 and 15 wide, twice, 0.5 m apart | One calm clay tone, no stripes crawling. From bearing 137 the hangar hides the building; run 3 took the far pair from u -62, v -162, h 21, also 173 m |
| **North hangars** | | |
| **N1. From the cab, day, low sun, night** | A: eye -231.8, -467.9, 19.39; bearing 20, 1.5 down, 60 and 25 wide; bearing 17, 25 wide. Once with flattening off: h 35.17, 3 down | "What a controller and a pilot notice" |
| **N2. A and B** | A: eye 16.19, -528.90, 11.60; yaw 91.96. B: eye -58.54, -524.31, 11.60; yaw 91.56. Both: pitch -1.69, roll -0.04; focal 4635; 1920 by 1080 | [Film of 22 December 2026](https://www.youtube.com/watch?v=Af8sle6zjBg) at 3:42. A's west corner 767, 427: 2; its office's east corner 1227, 416: 3; B's front 1395, 386 and 1736, 384: 8 and 1; B's low side 1866, 472: 2 |
| **N3. A alone** | A: eye 16.68, -527.67, 11.80; yaw 93.72, pitch -1.93, roll -0.22; focal 8080 | [Film of August 2026](https://www.youtube.com/watch?v=hEM-JEChLWI) at 10:30. West corner 866, 311: 1; office 1666, 294: 2 |
| **N4. B, C and D** | B: eye -43.70, -529.04, 11.59; yaw 81.66. C: eye -103.50, -536.33, 11.79; yaw 81.96. Both: pitch -2.79, roll 1.22; focal 6090 | The same at 5:14. B's front 299, 204 and 748, 215: 5 and 2; C's beam, east end 1591, 277: 5; D's ridge, back end 1858, 286: 2. For D (run 5): eye -161.14, -532.17, 11.99; yaw 81.76, the rest the same: 2 |
| **N5. C and D** | C: eye -103.19, -536.05, 12.25; yaw 74.90. D: eye -160.84, -531.89, 12.45; yaw 74.70. Both: pitch -0.54, roll -0.30; focal 8026 | The same between 10:10 and 10:20, the frame with C's beam from 35, 507 to 788, 501. Errors there 1 and 5; D's ridge 1133, 500 and 1265, 504: 2 and 2 |
| N6. D's front | D: eye -163.52, -528.99, 12.07; yaw 70.16, pitch -1.46, roll 1.32; focal 8107 | The same at 10:12. Hall's back corner 373, 380: 3; east pier 895, 399: 1; C's beam 199, 347: 3 |
| N7. B and C in sun | B: eye -34.37, -529.30, 11.79; yaw 84.17. C: eye -94.17, -536.55, 11.99; yaw 84.47. Both: pitch -3.17, roll 1.05; focal 6890 | [Film of November 2025](https://www.youtube.com/watch?v=O_mz938--Ts) about 13:47, the frame with B's front from 393, 122 to 897, 133. Errors there 5 and 3; C's beam 1210, 189 and 1863, 203: 3 and 3. C's leaves stand otherwise in it |
| N8. Close | A: eye 0, -60, 3, aimed at 0, -21, 5. B: eye 20, -60, 3, aimed at 0, -9, 6. C: eye 5, -85, 4, aimed at 0, -15, 6. D: eye -15, -55, 3, aimed at 0, -17, 5. All 60 wide | Leaf steps, dark rooms, strip |
| **N9. Runway** | C: eye -40, -300 at h 5 and 40, 40 wide; -260, -250, 6, 40 wide; -40, -1000, 40, 15 wide; aimed at -40, -15, 5; each again 0.5 m aside | No crawl, no dash; four outlines |
| N10. From the air; far | C: eye -40, 120, 60, aimed at -40, -5, 5, 75 wide; eye -2900, 300, 60, aimed at -40, -5, 5, 15 wide, as a silhouette | Backs, roofs; arch and box named by outline |

- **For the terminal use run 2's cameras,** solved on both buildings at once; corners in the finished file miss by 3 to 16 pixels: D3 eye 29.13, 84.11, 2.66, yaw -85.89, pitch -1.86, roll -1.51; D4 eye 12.25, 84.41, 2.55, yaw -85.67, pitch -1.83, roll -1.59; the west side at 3:00, 3 to 11 pixels, eye -36.29, 83.91, 2.27, yaw -83.51, pitch -3.10, roll -1.43. Focal 3590.4, distortion 0.0783 in place of 0.0669.
- **C's arc ends are no check points:** the beam hides them.
- **Light:** the three Del Monte frames have low sun from bearing 190, about 25 up (F); D5 overcast. N2 and N7 have sun from bearing 225, 25 to 35 up (F). N3 to N6 high sun through haze. Otherwise 13:00.
- **In a stills plan** `heightM` is h plus the origin's "On" figure in "The drawn ground". Begin each plan with a view that is thrown away. The free cameras were tried in the app for this brief, flattening on: none stands in a building or under the ground.
- **A black patch opens in the app's ground** about 60 m before C, seen from 3 to 4 m up at u -30 to 0, v -60, with flattening on (D). It is the app's, not the model's. N8's camera for C stands clear of it.
- **For the owner, from the app:** D1 and N1 by day, dusk and night, D2 to D4 and N2, N4, N5 beside the photo, D6, D8.

# Gates: the build fails without them

On each GLB read back from disk, beside `measure.standard`, `flicker` and `hidden_levels`. "Near" is within 0.05 m for L, 0.15 m for M, as built for F and S. Rays come from outside.

**Every GLB**

1. Budgets of the table under "Budget". Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1: 0 each.
2. No writing: no image holds a letter. Skirts end at h -5.0.
3. No upward face within 3.0 m behind an outer wall has an angle to the cab's line of sight, with flattening on or off, above 0 and under d / (2 f b), b being its distance behind the wall that hides it. Exceptions are listed in the measures with their place.
4. After all scripts have installed in any order: nine entries, the older three unchanged, `removes`, `cameraPosition` and version 1.0.0 unchanged; `check_scenery.py --strict scenery/KMRY` passes.

**Hangar**

- **GH1.** Extent: u -32.35 to 37.3, v -17.25 to 17.7, h -5.0 to 13.15.
- **GH2.** Rays down at (-20, 0), (0.1, 0), (20, 0), (35, 14): 11.05, 12.03, 11.16, 3.39.
- **GH3.** Level rays along -v from v 40: at u 0, h 12.3 meets `front_tan` at v 17.22; at u 10, h 12.3 passes; at u -29, h 11.0 meets; at u -32, h 11.0 passes.
- **GH4.** At h 4 and the eight leaves' middles the same ray meets `door_grey` at v 16.80 and 16.65 in turn.
- **GH5.** Counts: 48 roof lights, 4 vents, 8 leaves, 12 bars, 4 box lamps, 2 lamps with `lamp_lens` (the flood lamp and the street lamp), 1 `obstruction_light` at h 12.9.

**Terminal**

- **GT1.** Rays down at (12.5, 0), (18, 0), (-7, 6), (-3, 6), (5, 7), (5, -5), (-7, -6), (15, -9), (-9.8, 5): 7.09, 7.44, 7.30, 7.37, 6.36, 4.61, 4.28, 3.32, 3.82.
- **GT2.** Ridges: highest points of the wings 7.79 at v 8, 8.17 at v 0, 7.98 at u -4.89, each less than 0.14 below the cap's top.
- **GT3.** Level rays along -v from v 30, h 2.0: at u 10.24, 7.03, 3.75, 0.47, each 0.25 aside of the middle bar (run 3), `glass` at v 7.30; at u 8.6, 5.4, 2.1 `front_tan` at v 8.35. At h 1.0, u 9 the low wall at v 14.4; at h 1.0, u 5 nothing before v 8.35.
- **GT4.** Counts: 4 arches, 4 gallery bands, 2 balconies, 10 roof lights, 1 chimney, 17 lanterns.
- **GT5.** The tile's u runs along the eave on every sloped face, within 1 degree; one barrel is 0.29 m, one course 0.40 m, within 2 percent.

**North hangars**

- **GA1.** Rays down at (0, -1.5), (0, -15), (25, -15), (4, -19), (-20, 17): 9.46, 9.19, 9.81, 10.80, nothing. **GA2.** Counts: 4 downpipes, 7 green doors in front (run 4; 6 before), 8 office panes in front.
- **GB1.** Rays down at (-5, 0), (17, 0), (24, 0), (-5, 10): 13.55, 7.48, 4.44, 4.54. **GB2.** Level rays along +v at h 4: at u -20, 0, 12 `dark_gap` at v -7.5; at u -24.5 and 13 `salmon` at v -9.5; at u 0, h 8.0 `salmon` at v -9.5.
- **GC1.** Rays down at u 0.39, 10.39, -14.61, v -5: 14.96, 13.71, 12.08; at (0.3, 12) 11.95; (10.5, 12) 11.99; (-22, 0) 4.47; (23, -6) 3.16; (23, 3) 4.42. **GC2.** Level rays along +v at h 5: `panel_pale` at the seven middles of the table, at its depths; `dark_gap` at v -13.2 at u -12 and 0. **GC3.** At h 9.5 the hood at every u from -25 to 25.6; its top at (-22, -15), (0, -15.5) and (23, -14.7): 9.92, 9.79, 10.00 (run 5).
- **GD1.** Rays down at (1.3, 0), (-6, 0), (8, 0), (-14, 0), (-19, 11), (18, -2), (18, 8), (5, 17): 9.80, 8.69, 8.78, 3.63, 4.05, 5.01, 3.04, 4.66. **GD2.** Level rays along +v at h 4: `wall_cream` at u -12 and 14.5 at v -18.5 (run 5) and at u 4 at v -17.1, `dark_gap` at v -15.1 at u -5 and 9. **GD3 (run 5).** Rays down at (-14, 17.5), (-9, 17), (-19.9, -10), (-16, -19.4): 4.48, 5.72, 3.48, 3.48.
- **G5.** Glow only on `lamp_lens`, the hangar's `lamp_lens_low`, `obstruction_light`, the images of `glass` and A's `glass_lit`, and the trace on `rib_tan` and `salmon` (run 5); none on C and D.

**Proved by breaking, three for each group:**

| Group | Break | Fails |
|---|---|---|
| Del Monte | Make the hangar's roof level at 11.3 | GH2 |
| | Take the crown away | GH3 |
| | Turn the tiles by 90 degrees on one slope | GT5 |
| North | Make C's roof two straight slopes to 14.96 | GC1 |
| | Close B's opening with a wall at v -9.5 | GB2 |
| | Lay C's west shed roof level behind its screen, without the rising strip | Gate 3 |

If a gate disagrees with the tables above, the tables win: report it and correct the gate.

# Budget and stages

| GLB | Triangles, aim; limit | MB, aim; limit | Materials | Images |
|---|---|---|---|---|
| Hangar | 3,000; 30,000 | 0.5; 2 | 8 | 3 |
| Terminal | 8,000; 40,000 | 0.8; 2 | 10 | 5 |
| A | 1,200; 20,000 | 0.4; 1.5 | 8 | 3 |
| B | 1,200; 20,000 | 0.3; 1.5 | 8 | 2 |
| C | 2,000; 20,000 | 0.3; 1.5 | 4 | 2 |
| D | 1,500; 20,000 | 0.4; 1.5 | 8 | 3 |

| Run | Build | Judged on |
|---|---|---|
| 1 | Hangar complete, day and night, installed | D1, D2, D5, D7, D8; gates GH; "In the app" |
| 2 | Terminal: roofs, walls, arches, balconies in plain paints | D3, D4, D8; GT1 to GT4 |
| 3 | Terminal: tiles, panes, night, installed | D1, D4, D6, D9; GT5; "In the app" |
| 4 | A and B complete, installed | N1 to N4, N7, N8; gates GA, GB; "In the app" |
| 5 | C and D complete, installed | N1, N4 to N10; gates GC, GD; "In the app", all four together |

Each run is meant for 100 calls at most. A run that reaches 80 with a building still open reports and stops there. Runs 1 to 3 and runs 4 to 5 may go side by side.

# In the app

These are gates, after each installing run:

1. **Ground at the origins** within 0.12 m of the bold figures under "The drawn ground", flattening on and off. A larger miss is reported before any height is changed.
2. **Order:** the cab at 60, 25 and 15 degrees at 13:00, with the sun under 10 degrees, at dusk, at night with darkening on and off; then D5 to D9 or N8 to N10; straight down with the model off and on; then flattening off, cab and one close view.
3. **No line, dash or crawl** on roofs, screens, beam, piers, crown and tiles from the cab at 60 and 15 degrees and from D7, D9 and N9, two stills 0.5 m apart, flattening on and off. Except the Del Monte hangar's crown and front top in D7 from 1 km, accepted.
4. No gap, no floating edge, no pale picture inside an opening, all the way round, flattening on and off.
5. No level surface over L\* 80, low sun included. **The hangar's white roof is the first to check.** By day nothing glows. At night no pane is brighter than the brightest lit OSM window.
6. None of the six OSM outlines shows, flattening on and off; every neighbour named above stands as it does without the models.
7. The tower's own view from the cab passes again, since the airport is published as one.
8. **All six in one evening still from the cab:** nothing of them finds the eye before the lit old terminal.

**Calibrations,** measured once and written into `docs/modelling/kmry.md`; no gate afterward. A paint outside its range is changed once, measured again, and stands:

- L\* and C\* of every paint, sun and shade, in one load of the app.
- The largest miss of the outline in each solved still, in pixels, at both ends. Expect up to 17 in D2 to D4, where 46 pixels are a metre, and up to 8 in N2 to N7, where 9 to 15 are.
- Half the lidar returns within 0.03 m of the roofs (`lidar/pts.npy` in the dossier's working folder).
- Triangles by part, GLB sizes, build times.

# Chosen here

| Item | Build |
|---|---|
| Six GLBs, one for each building | As given; the app's ground demands it |
| Hangar: doors shut | October 2025. In the July film open |
| **Hangar: back wall** | Plain ribbed metal like the east wall, downpipes every 8.6 m, three doors, no window |
| Hangar: number and depth of the door leaves, rib step | Eight, 0.15 m, 0.30 m |
| Hangar: roof's last 3 m, 3 cm lower in the lidar | Left out |
| Terminal: south walls | Entrance door under the gable; windows as listed. The west walls are measured since run 2 |
| Terminal: thickness of eaves, ridge caps | As given |
| Wall along the ramp east of the hangar, tan, 2.4 m high; yard walls and floodlight poles | Left out: site works, not building |
| B: dark room 2.0 m deep, empty | The scaffolds and boxes in it move |
| C: leaves as in August 2026 | Two openings. November 2025 had three |
| C: how far the three tracks of the leaves stand apart | 0.35 m |
| All: backs and far sides of the north hangars | Plain, few doors |
| C's and D's roofs rise behind screens and piers | 0.20 per metre over 3.0 m, against dashes |
| Floors follow the drawn ground with flattening on | G(u) + 0.30 |
| Night: every level but the red lamp's place | As given |
| Red lamp burns steadily | The record says red, not how |

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| **What is on the hangar's back wall?** It fills the controller's nearest view and no photo shows it | **Plain pale metal** with downpipes and three doors | A photo from the cab or the street settles it; or a row of small high windows |
| How lit is the terminal at night? | **Weakly:** ground floor warm, lanterns on | All dark but the lanterns; or lit like the old terminal |
| C's and D's sliding doors stand partly open, as filmed | **As filmed in August 2026** | All shut, which loses the black openings a controller knows |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Del Monte after October 2025; C and D after August 2026 | As filmed |
| Whether the crown's red lamp burns today: the record is of 2013, its head stands in the film | Lit |
| Lens distortion of the take-off film: one term, from three frames | As given |
| Colour of C under white light: pale grey in haze, cream in low sun | Between the two |

Nothing here stops the build.
