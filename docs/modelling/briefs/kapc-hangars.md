# Brief: KAPC Skyservice and Atlantic Aviation, terminals and hangars

Issues TC3D-695 (Model KAPC: Skyservice terminal and hangar) and TC3D-696 (Model KAPC: Atlantic Aviation terminal and hangar).

What these models need beyond the [look guide](../../scenery-art-direction.md) and the chapters ["Skyservice"](../dossiers/kapc.md#skyservice) and ["Atlantic Aviation"](../dossiers/kapc.md#atlantic-aviation) of the KAPC dossier. Read [the modelling guide](../README.md) and [the KAPC lessons](../kapc.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Two groups, two scripts, two GLBs.** They stand 92 m apart and share nothing but the airport's manifest. Read "Both groups", then the part for yours.
- **Basis letters** P, L, N, M, F, I are the dossier's. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **M was measured again for this brief,** in one solution of sixteen photos and film frames of October 2025 to December 2026. It is held to lidar corners of the older neighbours, the tower, and the taxiway's centre line and hold bars in NAIP of 2024. Without another figure M is good to 0.3 m here.
- **No number comes from Esri, Google or Bing.** The app's satellite picture was looked at, never measured.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size, and build the number meanwhile.
- **Exteriors only.** No company name, emblem, house number, "Welcome" lettering, flag, vehicle, aircraft, fence, light mast, bollard, planter, tree or furniture. Nothing is put in a name's place.

| | Skyservice | Atlantic |
|---|---|---|
| Script | `scripts/scenery/kapc/skyservice_hangar.py` | `scripts/scenery/kapc/atlantic_hangar.py` |
| Started from | `scripts/scenery/ksjc/signature_hangars.py`: gable, stepped leaves, door lamps, gates | the same |
| Output in `scenery/KAPC/` | `skyservice-hangar.glb` | `atlantic-hangar.glb` |
| Manifest `id` | `skyservice-hangar` | `atlantic-hangar` |
| **Origin, u 0, v 0:** middle of the hangar | **38.218293, -122.273387** | **38.216782, -122.272491** |
| Blender +X is **u**, bearing | 62.8, from the ramp to the road | 62.8 |
| Blender +Y is **v**, bearing | 332.8, toward the terminal | 332.8 |
| Manifest `rotation`, and the axis for `views.at` | 62.8 | 62.8 |
| Height 0, called h | the ramp before the doors, 9.45 m elevation | the hangar floor, 9.7 m |
| Manifest `height` | 0 | 0 |
| Skirt | to h -5.0, all outside walls, piers and posts | the same |
| Limit and aim | 40,000 and 6,000 triangles; 2 MB and 0.6 | 40,000 and 8,000 triangles; 2 MB and 0.7 |

The place of a point is u, v, h as it stands: no shift, no tilt.

# Both groups

## Order, and building them at the same time

- **Atlantic first,** if only one is built: it is the nearest, the largest and the white one, and nothing in the cab stands before it. A window post hides most of Skyservice, see below.
- **They may be built at the same time,** each in its own tree. Neither changes `scripts/scenery/common/`; a helper is copied, not imported from another airport's script.
- **Two files are shared:** `scenery/KAPC/manifest.json` and `docs/modelling/kapc.md`. `install` keeps every other entry. The second to land takes main's manifest, runs its own `install` on it, and adds its own chapter to the page.
- **Version:** both scripts give `install` 1.1.0. If 1.1.0 with one group is published before the other lands, the second gives 1.2.0.
- Neither script gives `removes` or `cameraPosition`: the tower's script owns them. `tower.glb`, its entry and `card.webp` stay as they are.

## OpenStreetMap

- **No outline covers either group,** so neither entry has a `replaces` key.
- **Hidden already,** by `removes`: way/470726190 and way/470726191, the two buildings gone from before Atlantic's doors. They lie 8 and 18 m from the model.
- **Nothing else is hidden.** No other outline comes within 45 m of either model. The row of low hangars south of Atlantic, ways 470726184 to 470726189, stays, and so do way/226874100 and way/263908309 beside Skyservice.

## Place on the ground

- **How sure it is.** One group of pictures after another was left out of the solution. Skyservice moved by 1.3 m at most. Atlantic moved by 1.7 m at most, but by 4.4 m to the east without the helicopter film. The satellite's 10 m pixels put the centres 2.0 and 2.8 m from these.
- **What is left:** 1.5 m for Skyservice. For Atlantic 1.7 m across the line from the taxiway and up to 4 m along it. The bearing is good to 0.2 degrees.
- **The app's satellite picture cannot settle it.** It is older than both groups: car parks, a tank and small buildings lie where Skyservice stands, and the old county terminal and an old hangar where Atlantic stands. Do not shift a model to fit a roof in that picture.
- **Set it like this, before the owner sees it.** Take stills S6 and A4 in the app, straightened as given there. Compare only sideways, in the photo's pixels: Skyservice's four corners, and Atlantic's hangar corners and roof tip. **Put the eye 2 m over the drawn ground:** as solved, those of A4 and A5 lie under it, and the still shows the hangar from below.
- **Pass:** each corner within 10 pixels, which is 1.5 m there. The yellow line of the taxiway must cross the picture where it does in the film, within 15 pixels.
- **Atlantic passes by its corners:** 1 to 3 pixels off, the roof's tip 6. The satellite picture's own line does not pass: it lies 0.5 to 0.7 m north of the line in NAIP, 32 pixels at 60 m before the eye. The line in NAIP fits the film within 9 pixels there.
- **If all corners of one model miss to the same side** by more than that, report the shift in metres with the two pictures laid over each other. The orchestrator decides; the modeller moves nothing.

## What the drawn ground does

Read in the app for this brief, metres over the ellipsoid. Elevation is 31.64 more.

| Skyservice: u, v | Flattening on | Off | | Atlantic: u, v | Flattening on | Off |
|---|---|---|---|---|---|---|
| **0, 0, the origin** | **-24.21** | **-22.05** | | **0, 0, the origin** | **-23.86** | **-22.47** |
| -30.5, 30.5 and -30.5, -30.5 | -24.31 and -24.23 | -22.35 and -22.78 | | -22.9, 39.6 and -22.9, -39.6 | -24.00 and -23.76 | -22.50 and -22.35 |
| 30.5, 30.5 and 30.5, -30.5 | -24.18 and -24.12 | -21.97 | | 22.9, -39.6 | -23.72 | -21.96; -21.59 from the cab |
| -42, 31 and -42, 54, deck posts | -24.33 and -24.35 | -22.39 and -22.32 | | 31, 27 and 31, -31, shops | -23.90 and -23.74 | -22.43 and -22.01; -21.53 from the cab |
| 1, 47, road canopy | -24.25 | -22.04 | | 38, 52, drive canopy | -23.95 | -22.37 |
| | | | | -26, 63, roof tip | -24.06 | -22.54 |

- **Both stand on the drawn ground at their origin,** so `height` stays 0. With flattening on that is about 2 m lower than in reality; the grass and the apron before them sink with them.
- **With flattening on the ground is level to 0.2 m** under either model. With it off it lies up to 0.9 m too high at Atlantic's shops, seen from the cab, and hides the feet of their doors. That is right.

## What the controller sees

The eye stands 15.58 m over Skyservice's h 0 and 15.23 m over Atlantic's with flattening on, and 12.95 and 13.37 m with it off. It is at u -986.7, v -821.9 in Skyservice's frame and at u -979.9, v -636.9 in Atlantic's.

| Part | Distance | Bearing | Below the horizon, on and off | Pixels per metre at 60 and at 15 degrees |
|---|---|---|---|---|
| Skyservice, wing's outer eave | 1,291 m | 20.1 | 0.34 and 0.22 | 1.3 and 5.7 |
| Block, both ramp corners | 1,284 and 1,277 m | 20.5 and 20.9 | 0.19 and 0.07 | 1.3 and 5.7 |
| Hangar, south corner of the front | 1,241 m | 23.2 | 0.22 and 0.10 | 1.3 and 5.9 |
| South wall's far end | 1,289 m | 24.9 | 0.21 and 0.10 | 1.3 and 5.7 |
| **Atlantic,** ramp roof's tip | 1,183 m | 26.5 | 0.47 and 0.38 | 1.4 and 6.2 |
| Hangar, north corner of the front | 1,172 m | 27.5 | 0.21 and 0.12 | 1.4 and 6.2 |
| Hangar, south corner of the front | 1,128 m | 30.8 | 0.22 and 0.13 | 1.5 and 6.5 |
| South wall's far end | 1,167 m | 32.0 | 0.21 and 0.12 | 1.4 and 6.3 |

- **The tower's own window post covers bearings 21.2 to 24.0** from the exact eye: Skyservice's whole door front. From there only its terminal and the back half of its south wall show. A controller leans aside, so the stills move the eye 0.5 m toward bearing 112.6, to **38.2076419, -122.2791126**. The post then stands left of both groups.
- **Seen:** the door fronts at 40 and 33 degrees off square, the south walls at 50 and 57, the ramp ends of both terminals, and a sliver of each roof with flattening on. **Never:** the road sides, the shops, the drive canopy, the north walls.
- **A controller notices first** two long low gables side by side, the left one dark, the right one white; then the pale block between two dark masses; then the lamps over the doors at dusk.
- **A pilot on the taxiway or landing** meets both door fronts square on from 250 to 900 m, as in the films: the leaves' steps, the low windows, the orange or timber front of the terminals. From the air the road side shows: Atlantic's row of high windows over the shops.

# Skyservice

State: as in the films of August and December 2026. The photo of October 2025 has a sheet and boards over windows; build the windows of the January 2026 clip.

## Ten things that must be right

1. **A dark hangar** beside a pale block beside a dark wing: three masses, three tones.
2. The gable is very low: the ridge is 1.27 m over eaves 61 m apart.
3. The block stands 6.1 m before the door front, 0.8 m under the ridge's height and 0.5 m over the eaves.
4. The wing's roof is one thin slab that falls away from the block, and its high end laps 1.1 m over the block's face.
5. **Ten door leaves in steps,** deepest at the middle pair.
6. The door is not in the middle: 9.1 m of wall to its north, 5.9 m to its south.
7. One long low window in every leaf, all in one line.
8. The dark deck on thin posts, its southern part 2.4 m farther out.
9. Two wide window walls upstairs, warm at night.
10. No writing and no orange mark.

## Hangar

| Part | Place | Basis |
|---|---|---|
| Outline | u **-30.48 to 30.48**, v **-30.48 to 30.48** | P, 40,000 sq ft and square; M 0.4 m |
| Eaves, along both sides | v -30.48 and 30.48, h **10.83** | M, 0.1 m |
| Ridge, along u | v 0, h **12.10** | M, 0.1 m |
| Slopes | h = 12.10 - 0.0417 \|v\| | M |
| Ridge cap | 0.6 m wide, 0.12 m high, closed ends on the gables, in the roof's white: it is pale in the helicopter film | F |
| Trim at the roof's edge | upright, 0.35 m high, 0.06 m proud, on all four sides | M |
| Door opening | v **-24.55 to 21.35**, head **8.53** | P height; M |
| Joints between the ten leaves | v **16.75, 12.16, 7.56, 2.96, -1.63, -6.23, -10.83, -15.42, -20.02** | M, 0.1 m |
| Leaves' faces behind the front, from each jamb to the middle | **0.89, 1.28, 1.68, 2.07, 2.46 m** | M, 0.15 m |
| Lamps over the door | v 24.4, 19.2, 8.7, -1.4, -11.8, -21.8, -27.4, h 8.96 | M |

- **The dossier's nine leaves are ten:** the ninth joint stands at v -20.02, and 4.5 m of door follow it (M, two photos).
- **Each step between two leaves** is an upright face in the bronze at tone 0.45, with a flush line 0.20 m wide at 0.50 beside it on the deeper leaf (M). The line between the middle pair is a flush cell 0.12 m wide at tone 0.55.
- **A flush band 0.45 m high** in `dark_gap` runs over every leaf and step under the head (M, drafter's photo and dusk film). **The leaves darken** to 0.60 within 1.6 m under the head, below that band (M).
- **The head's underside** is level and in `dark_gap`, and runs back to each leaf.
- **Low windows,** h 1.60 to 2.35, flush cells with a frame of 0.10 m in the bronze at 0.50 (M): v 17.65 to 20.80, 12.95 to 16.10, 8.35 to 11.45, 3.75 to 6.80, -0.10 to 2.70, and the same five mirrored about v -1.63 (M).
- **A lamp** is a closed arm 0.12 m thick, 1.0 m out from the wall, its last 0.5 m a flat head 0.30 m wide with the lens below (M length, F shape). The seven over the door carry a hanging lens, 0.30 by 0.50 by 0.50 m, as wide and long as the head, dark by day, lit on all its sides.
- **Floor before the leaves** (S): from the leaves out to u -30.60, h 0.30 falling to 0.25, jamb to jamb, its front running down as the skirt. `roof_white` at tone 0.38 on top and 0.55 in front, so that it draws no dark line under the door. The satellite picture has a white roof there.
- **North of the door:** a window v 28.0 to 29.9, h 0.95 to 2.70, and a door v 26.85 to 28.0, h up to 2.1, the bronze at 0.78 (M). A box lamp as on the terminal over it, v 27.7, h 4.5, unlit (M).

**The other walls:**

| Wall | What stands there | Basis |
|---|---|---|
| Road, u 30.48 | **Four windows,** 1.55 m wide, h 5.2 to 7.2, middles v 4.6, 1.25, -2.05, -5.35 | M from the air and from a photo of the inside |
| The same | Two louvres, 1.4 by 0.9 m, middles v 9.9 and -9.1, h 5.7; a door v -29.2 to -28.2, h up to 2.1 | M from the inside, 0.5 m |
| South, v -30.48 | Three lamps as over the door, u -24.6, -13.6 and -6.1, h 9.1 | M, 1 m |
| North, v 30.48, east of the block | Plain | M from the air |

- **Ribs** upright on every wall and leaf, 0.305 m apart (F).

## Terminal

| Part | Plan | Height | Basis |
|---|---|---|---|
| **Block** | u **-36.55 to -4.3** for v 30.45 to 37.5, to **-8.0** beyond, to v **41.8** | top **11.33** | M; road end M, helicopter film, 0.6 m |
| Its ground floor, ramp side | wall set back to u -35.5, v 30.8 to 38.3 | to 3.70, the deck's soffit | M, 0.5 m |
| **Wing,** walls | ramp wall u -36.55, v 41.8 to 52.45; outer wall v 52.45, u -36.55 to -12.6 | under its roof | M |
| **Wing's roof,** one slope | v **40.7 to 53.3**; ramp edge u **-37.4** | **9.62 at v 40.7, 8.00 at v 53.3**, 0.50 m thick | M |
| Its road edge | straight, from u -8.05 at the block to u -12.4 at v 53.3; road wall 0.4 m inside it | | M, 2 m |
| **Deck, south part** | u **-41.8** to the block, v 30.7 to 41.8 | 3.72 to **4.42** | M |
| **Deck, north part** | u **-39.4** to the wing, v 41.8 to 54.0; past the wing's outer wall it ends at u **-36.25** | 3.68 to 4.38 | M |
| Posts under the deck, seven | u -41.65: v 31.05, 36.45, 41.75; u -39.3: v 47.9, 53.85; (-36.7, 53.85) and (-36.75, 52.6) | **0.15 m** square; the first four on feet **0.32 m** square, h 0.45 | M |
| Lamps on the deck's edge | three as over the door: v 47.7 on the north part, 40.05 and 32.65 on the south part | h 4.05 | M, 0.4 m |
| Rail | on the deck's outer edges and both ends | top 5.56 | M |
| Outside stair | v 52.55 to 53.97, u -36.3 down to -29.2 | from the deck to the ground; its rail 0.95 m over the slope, a post every 0.7 m | M upper end, width and slope; F foot |
| Road canopy | outline from (-4.3, 39.5) by (0.3, 41.0), (1.2, 47.2), (-1.5, 53.4) back to (-11.5, 53.4), curved in front; it reaches back to u -8.0 beside the block's step | 3.9 to 5.0 | M, 2 m |
| Its posts | (-0.6, 41.6), (0.2, 47.2), (-2.4, 52.8), 0.25 m square | | S |
| Aerial on the block | u -31.6, v 34.5, 0.08 m thick | to 13.1 | M |

- **Block's roof** (S): rim 0.30 m wide all round; behind it a drop of 0.23 m, then a slope of 17 degrees to the deck, which begins 1.5 m behind the outer face at 10.75 and falls 0.1 m away from the ramp and from the south. A dark coping line 0.12 m high round the top, flush (M).
- **Two upright joints** in the block's ramp face at v 38.1 and 34.5 (M).
- **The wing's roof overhangs** its walls by 0.85 m on the ramp and the outer side. Its soffit is level with the slab's foot and rises 0.05 m to the wall. A gutter needs no shape of its own.
- **The deck's edges are ribbed** upright like the hangar. Its underside is closed and dark.
- **Rail:** posts 0.06 m thick every 1.5 m, a top bar 0.06 m, one middle bar 0.05 m. The wires are left out.
- **Stair:** two closed stringers with one closed sloped slab between them in `dark_gap`, no steps, rail as above.
- **Block's south wall** goes on inside the hangar. There it has the hangar's own paint up to h 10.80, or single pale pixels show down the corner.
- **Entrance box:** its top falls from h 4.05 at its walls to one point at 3.55, in `dark_gap`. Level, it drew a line through the deck's edge from 300 m.

**Windows and doors,** all flush cells. **Borders, reveals and bars are flush cells in `dark_gap`; only the panes are glass.** The leaves' windows, the hangar's road windows and the block's two road windows are one pane each.

| Where | Place | Height | Basis |
|---|---|---|---|
| **Block, upstairs, ramp** | v **32.4 to 40.4**, eight lights | 4.42 to **6.97** | M |
| **Wing, upstairs, ramp** | v **41.9 to 48.3**, seven lights, uprights at v 42.93, 43.35, 44.43, 45.54, 46.65 and 47.66, a level bar at h 6.66 | 4.42 to **7.25** | M |
| Wing, square window | v 49.85 to 51.4, a level bar at 6.7 | 5.45 to 7.25 | M |
| Block, south side | u -34.62 to -32.80 | 5.40 to 7.27, and 1.15 to 2.95 | M |
| Block, road wall, two | v 32.5 to 33.7 | 4.4 to 6.3, and 0.6 to 2.4 | M, helicopter film, 0.6 m |
| Block, ground floor, ramp | v 31.75 to 33.45, and 35.55 to 36.8 | 0.98 to 2.90 | M |
| **Entrance box,** glass on three sides | u -39.2 to -35.5, v 38.3 to 41.7; on its sides the glass ends at u -36.75 and boards follow | glass 0 to 2.85, plain pale band to the deck | M |
| Wing, ground floor, ramp | v **42.7** to 48.6, six lights, a level bar at h 2.3 | 0 to 2.85 | M, 0.3 m |
| Wing, outer side, five | u -18.6 to -16.65, -23.85 to -21.9, -27.8 to -25.85, -31.35 to -29.4, -35.55 to -33.6 | 5.3 to 7.5 | M |
| Wing, road side, four and a glass door | windows 1.5 m wide at equal steps, h 5.3 to 7.0; door 2 by 2.4 m under the canopy | | S; the air view shows about four |

- **Wall lamps** on the terminal's ramp side: boxes 0.25 by 0.15 by 0.35 m, v 48.95, 43.9, 38.95, 33.9, h 7.75 (M).
- **Downpipes** on the outer side: flush dark lines 0.12 m wide at u -18.9 and -28.2 (M).

# Atlantic

State: as in the films of August and December 2026 and in the company's dusk photo.

## Ten things that must be right

1. **The largest white wall on the field:** 79 m of clean white under a low gable.
2. The ridge is 2.5 m over the eaves, twice as steep as Skyservice's.
3. **The door fills most of the front:** 5.1 m of wall at each end.
4. **Ten door leaves in steps,** deepest at the middle pair, and no window in them.
5. The terminal is one long thin roof that falls from the hangar and **reaches 7 m past the hangar's front.**
6. Under that roof the ramp end is white above, stone below, with the brown main door at its left.
7. The dark beam ends under the roof's outer edge, evenly spaced.
8. **Eight windows** in one row high on the road side.
9. The shops: a low lean-to with doors, open at its south end.
10. No writing, no number, no blue mark.

## Hangar

| Part | Place | Basis |
|---|---|---|
| Outline | u **-22.86 to 22.86**, v **-39.62 to 39.62** | P, 39,000 sq ft as 260 by 150 ft; M length 0.3 m |
| Eaves | v -39.62 and 39.62, h **10.95** | M, 0.15 m |
| Ridge, along u | v 0, h **13.45** | M, 0.15 m |
| Slopes | h = 13.45 - 0.0631 \|v\| | M |
| Ridge cap | 0.6 m wide, 0.12 m high | F |
| Trim | upright, 0.30 m high, 0.06 m proud, on all four sides, grey | F |
| Door opening | v **-34.5 to 34.5**, head **8.53** | M; I height, 28 ft |
| Joints between the leaves | every **6.90 m** from v 27.6 to -27.6, nine | M: of five joints seen three fit within 0.6 m, the others miss by 0.8 and 1.7 m |
| Leaves' faces behind the front, from each jamb to the middle | 0.60, 1.00, 1.40, 1.80, 2.20 m | F steps, S depths |
| Lamps over the door | v **27.65, 10.2, -7.9, -26.5**, h 9.35, boxes 0.6 by 0.45 by 0.2 m | M |
| Grey louvre | v -36.8 to -35.6, h 6.5 to 7.6 | M |

- **Doors shut** (S). In August and December 2026 the northern leaf stood open by 3.6 m. They move, and no inside is modelled.
- **Stone beside the door,** at both ends of the front, h up to **3.05**, flush (M at both ends: the south end in the day photo, the north end in the taxiway film at 630 s, pixels 3004 to 3039 by 1042 to 1064).
- **Rail along the top of every leaf,** 0.50 m high, `white_plain` at tone 0.55 before the shade under the head, over the steps too (M, day photo and both films).
- **Steps, head and floor before the leaves** as at Skyservice; the floor runs out to u -22.98. Step faces and jambs that look south at tone 0.60, those that look north at 1.0: they lie in shade nearly all day, and the day photo has them pale.
- **A line 0.14 m wide at tone 0.70 at every joint** between leaves, half on each: the day photo has one at each, and bare steps draw broken lines from 1 km.
- **The floor's top at tone 0.16 and its front at 0.45** of the wall's white. The head's underside at 1.0: the pale apron lights it.
- **A small wall lamp on the north wall** at u 22.0, h 3.60 (M, dusk photo, pixel 599, 268).
- **Road side,** all on u 22.86: **eight windows** 4.73 m wide, h **6.0 to 7.95**, the first from v -30.2 to -25.47, then every 7.93 m, each with four lights and one level bar (M). A louvre v 19.4 to 20.3, h 9.0 to 9.95 (M).
- **Downpipes** on the north wall above the terminal: flush lines 0.25 m wide at u 20.8, 5.8, -7.0 and -21.5, tone 0.85 (M).
- **South wall:** plain. No picture shows it close up (S).
- **Base of stone** on the road side from the shops to the terminal: v 24.5 to 39.62 and round the corner to the terminal, h up to 2.75, 0.10 m proud, its top falling outward. A door in it at v 37.3 to 38.3, h up to 2.15 (M).

## Shops

| Part | Place | Basis |
|---|---|---|
| Wall | u **29.7**, v **-23.8 to 24.5** | M, 0.5 m |
| Roof | from u 22.86, h 4.40, to u **31.0**, h **3.95**; v **-32.0 to 27.7**; 0.30 m thick | M, 0.5 m |
| Open end | v -32.0 to -23.8 under the same roof, on two posts 0.2 m square at u 30.6, v -31.6 and -27.8 | M that it is open, S posts |
| Stone base | h up to 0.95, 0.05 m proud, so in the relief image only | M |
| Nine doors, h up to 2.1: a dark leaf in `dark_gap` with a pane from 0.44 to 0.90 of its width, h 0.25 to 2.00 | v -18.6 to -17.3, -9.9 to -8.5, -6.8 to -5.6, -2.2 to -1.3, 2.3 to 3.1, 10.0 to 10.9, 14.5 to 15.3, 18.9 to 19.7, 20.25 to 21.0 | M |
| Lamps under the eave | u 29.7, v -21.8, -3.6, 11.5, 22.0, h **3.52**, right under the eave: their light stands at 3.6 to 3.8 in the dusk photo | M |
| One more on the north end wall | u 26.4, v 24.5, h 3.50 (dusk photo, pixel 369, 268) | M |

## Terminal

| Part | Plan | Height | Basis |
|---|---|---|---|
| **Roof,** one slope | u **-30.05 to 22.1**, v 39.62 to **61.5**; ramp end runs on to v **38.0** before the hangar's front | h = 7.35 - 0.0686 (v - 39.62): **7.35** at the hangar, **5.85** at the outer edge | M |
| Roof's edge | upright, 0.65 m deep, all round | | M |
| **Beam ends** under the outer edge | u **20.0, 13.8, 7.6, 1.4, -4.8, -11.0, -17.2, -23.4, -29.6**, heads 0.35 m wide, their faces at v 61.60, 0.10 m before the roof's edge | heads from h 5.69 down to 4.90; behind them a bar 0.31 m wide back to the wall | M, 0.1 m |
| Outer wall | v **59.5**, u -24.5 to 13.2 | to the roof | M, 1 m |
| **Ramp wall** | u **-24.5**, v 38.8 to 59.5, its south end closed back to the hangar | to the roof | M, 1 m |
| Road wall | u **20.0**, v 39.62 to **49.1**; from its corner a wall back to u 13.5; then the entrance at u 13.5, v 49.1 to 59.5 | to the roof | M, from the dusk photo alone and as good as the entrance's u 13.5: the corner stands at pixel 778, 289, its foot at 778, 362 |
| **Chimney** | u -16.7 to -11.7, v 58.6 to 60.1 | top **7.7**, a dark cap 0.35 m high under a hip of 0.2 m, stone below | M, 0.4 m |
| Pier at the ramp corner | (-29.5, 59.0), 1.22 m square under a slab of 1.32 m, 0.10 m thick | stone to 3.1, dark post 0.45 m to the roof | M, 0.6 m |
| Pier at the road corner | (20.85, 59.5), the same size | stone to 2.9, the same post | M |

- **The roof closes on the hangar's wall** and dives 0.03 m into it. Its underside is dark and level with the foot of its edge, rising 0.05 m inward.
- **Floor under the ramp end's overhang** (S): u -30.0 to -24.5, v 38.0 to 61.4, h 0.30 at the wall falling to 0.22 outside, in the tones of the floor before the leaves. The satellite picture shows the old terminal's pale roof there.

**Ramp wall,** from the north (M, 0.4 m):

| v | What stands there |
|---|---|
| 59.5 to 56.8 | White ribs over stone, stone up to h 1.3 |
| **56.8 to 50.6** | **Main door,** 0.5 m deep: brown frame 0.5 m wide, a brown board h 4.30 to 5.05, dark glass below it; its frame runs up to 0.02 m under the roof's underside |
| 50.6 to 48.9 | White ribs over stone |
| 48.9 to 38.8 | White ribs above h **3.05**, stone below; windows v 45.8 to 47.9 and 39.4 to 45.1, h **1.30 to 3.00**; two wall lamps v 44.6 and 39.2, h 4.05 |

**Outer wall** (M, 1 m in u, 0.2 m in height):

| u | What stands there |
|---|---|
| 12.9 to 8.1; 0.4 to -4.4; -6.0 to -10.8; **-18.4** to -23.2 | Glass in two rows, h 0.9 to 3.65 and 3.95 to 4.80, lights 1.2 m wide |
| 6.5 to 1.5 | Glass in the lower row only |
| **-11.7 to -16.7**, out to v 60.1 | Stone from the ground to the roof, under the chimney and in line with it |
| the rest | White ribs over stone, stone up to h 0.90 along this wall and the entrance's; lamps at u 7.0, 0.9, -4.9 and -11.3, h 3.9 |

**Road wall:** stone up to h 2.65, white ribs above; a window v **43.15 to 47.4**, h 0.7 to 2.6 (M). The entrance, v 50.6 to 56.35: glass doors v 50.9 to **54.7**, h up to 3.1, a plain dark board to **4.0**, glass above it to 4.85, and a narrow light v 55.2 to 56.35, h 0.9 to 3.65 (M). Behind that glass a brown ceiling is painted as a tone (F).

## Drive canopy

| Part | Place | Height | Basis |
|---|---|---|---|
| Four stone piers, 1.22 m square under a slab of 1.32 m, 0.10 m thick | u 24.1 and 37.65, v 51.6 and 57.5 | top **1.85** | M |
| Dark posts on them, 0.45 m square | the same | to 3.75 | M |
| Two dark beams, 0.4 m wide | along u from 23.0 to 39.3, v 51.6 and 57.5 | 3.72 to 4.23 | M |
| Roof, a low fold along u | u **22.9 to 39.0**, v **50.0 to 59.3** | edges **4.74**, fold at v 54.6 **5.08**, 0.30 m thick | M, 0.5 m |

- The ground there really lies 0.5 m under the hangar's floor, so the piers look lower in the app than in the photo. That is right.
- Cross bars under the roof: five closed bars along v from edge to edge, 0.15 m wide and 0.37 m deep, so that they rest on the beams, u **23.3, 26.75, 30.2, 33.65, 37.1** (M, their ends in the dusk photo).
- **Corrected by the modeller of the shape,** on the dusk photo and the photo of October 2025: road wall, entrance, stone under the chimney, the outer wall's last window and stone, piers, bars and shop lamps. What each pixel showed is in [the lessons](../kapc.md#atlantic-aviation).

# Materials

Base colours start from the photos and are worked back through the app's tone curve at 0.58 to 0.66 of the base. **Sun** and **shade** are the L\* wanted in the app at 13:00. The nearest map walls measured here are L\* 65 in sun and 37 in shade, 58 on the low hall behind Atlantic.

## Skyservice: ten

| Material | Used on | Base colour | Roughness | Reflection | Sun | Shade |
|---|---|---|---|---|---|---|
| `bronze_ribbed` | Hangar walls, leaves, deck's edges | `#7D7772` | 0.70 | 1 | **26 to 35**, C\* under 8 | 7 to 14 |
| `bronze_plain` | Trim, steps, wing's roof edge and soffit, both at 0.70, canopy edge, the leaves' window frames, canopy's posts | the same | 0.75 | 1 | the same | the same |
| `wing_boards` | Wing's walls, level boards | `#7A7673` | 0.75 | 1 | 26 to 34, C\* under 6 | 7 to 14 |
| `block_boards` | Block, entrance's band | `#C4BDB2` | 0.80 | 1 | **50 to 58** on the ramp side, up to 63 on the south side, C\* 4 to 7 | 22 to 30 |
| `roof_white` | Hangar's roof, block's deck, canopy's top, floor before the leaves | `#D3D4D2` | 0.90 | 1 | 60 to 72, never over 80 | |
| `roof_grey` | Wing's roof | `#C9CDCF` | 0.90 | 1 | 55 to 66 | |
| `glass_terminal` | All windows of the terminal | image, `#232B30` to `#2A3338` | 0.12 | 3.5 head-on, as `specularFactor` 0.3 | 12 to 30 square on, at a slant at most 45; panes may be paler than the wing's wall, as in every photo | |
| `glass_dark` | Leaves' windows, road windows, hangar's north window | the same image | 0.15 | the same | the same | |
| `dark_gap` | Undersides of deck and canopy, road door, louvres, rail, deck's posts, lamps, aerial, stair, window borders and bars, the door's head and the band under it | `#3A3C3E` | 0.90 | 1 | 5 to 13 | |
| `lamp_lens` | All lamps' lenses | `#3A3C3E` | 0.40 | 1 | | |

- **The photo's bronze is `#666265` under cloud, L\* 42.** The app's curve would make that nearly black, so the base is lighter.
- **The tones are what tells the three masses apart:** at 13:00 the block is 20 to 28 L\* over the hangar, in the photo of January 2026 it is 38 over it in light and 10 in shade.

## Atlantic: ten

| Material | Used on | Base colour | Roughness | Reflection | Sun | Shade |
|---|---|---|---|---|---|---|
| `white_ribbed` | Hangar, leaves, shops, terminal's upper walls | `#EAEBE9` | 0.55 | 1 | **66 to 74**, C\* under 3 | 34 to 42 |
| `white_plain` | Steps, head, downpipes, floors | the same | 0.60 | 1 | the same | the same |
| `roof_grey` | All roofs | `#CACED1` | 0.90 | 1 | **54 to 64**, never over 80 | |
| `trim_grey` | Hangar's trim, roofs' edges, louvres | `#B6B4B0` | 0.60 | 1 | 47 to 56 | 22 to 32 |
| `stone` | Bases, piers, chimney | `#DBD3C4`, image | 0.90 | 1 | 53 to 61, C\* 5 to 8 | 25 to 32 |
| `beam_dark` | Beams, posts, soffits, chimney's cap, frames | `#6A6662` | 0.70 | 1 | 21 to 30 | 5 to 12 |
| `timber` | Main door's frame and board | `#86664F` | 0.70 | 1 | 26 to 34, **C\* at most 27** | 10 to 17 |
| `glass_lit` | High windows, shops' doors, terminal's glass | image, `#232B30` at the sill to `#2A3338` | 0.12 | 3.5 head-on, as specularFactor 0.3 | 12 to 30 square on; at a slant at least 10 L\* under the wall beside it | |
| `dark_gap` | Shops' door leaves, door in the corner stone, main door's sill | `#3A3C3E` | 0.90 | 1 | 5 to 13 | |
| `lamp_lens` | All lamps' lenses | `#D9DAD8` | 0.40 | 1 | | |

- **White, roof, stone and glass were set in the app.** The first colours, `#D3D4D2`, `#B4B8BB`, `#BDB5A8` and a reflection of 2, came out under their ranges there.
- **Timber is the one accent.** In the film of December 2026 the board measures `#9C765E`, C\* 22.
- **White against its neighbours:** at most 8 L\* over the lightest map wall that faces the same way.

**Both:** contact darkening as in the guide's section 8 on every outside wall and pier, by `ground_shade`; on glass none. Walls darken to 0.80 within 1.5 m under the deck, the terminal's roofs and the shops' eave, and so do Atlantic's door leaves under the head.

## Images

| Model | Image | Holds |
|---|---|---|
| Both | Ribs, relief, 512 by 512 | Sixteen upright ribs in 4.88 m, strength 0.25 |
| Skyservice | Boards, relief, 512 by 512 | Level boards 0.15 m high on the block; the same tile scaled to 0.30 m on the wing |
| Skyservice | Terminal glass, colour and light, two of 512 by 512 | One window wall with frames 0.08 m, lights up to 3 L\* apart; the same lit, frames black |
| Atlantic | Stone, colour and relief in one tile each, 512 by 512 | Blocks 0.40 by 0.20 m, joints at 0.92, blocks up to 2 L\* apart |
| Atlantic | Glass, colour and light, two of 512 by 512 | A high window of four lights and a terminal bay |

- All images are drawn by the script. Tangents only on the ribbed, boarded and stone materials.
- From 300 m the ribs are 1.7 pixels wide at 60 degrees. If stripes or crawl show, weaken the relief, never the count.

# Night

Newest proof: the dusk film of December 2026 for both ramp sides, and Atlantic's dusk photo for its road side. Colours are the look guide's rows, linear.

| Light | Build | Basis |
|---|---|---|
| **Skyservice, both window walls upstairs and the square window** | **0.50 of orange (1.0, 0.55, 0.32)** at the head falling to 0.65 of that at the sill, all lights lit | M colour and level, dusk film |
| Entrance box, ground floor glass, glass door on the road side | 0.16 of neutral | M, dusk film |
| Other windows of the terminal | two in five at 0.25 of the same orange; the block's two south windows dark (M, dusk film), its two road windows and the rest 0 | S |
| Low windows in the leaves | 0.20: (0.20, 0.18, 0.152) | M, dusk film |
| Seven lamps over the door | lens 0.80 of neutral, the brightest points of the building | M that they burn. All other lamps on arms and the one over the north door show no light in the film and stay dark |
| Wash round each of the seven, on the front alone | nearly neutral, 0.20 at the lamp, half of it 0.75 m away, 0 at 2.5 m, 1.5 m above it | M, dusk film |
| Four box lamps on the terminal | 0.50 of warm | F |
| **Atlantic, eight high windows** | **0.45 of cool**, two lights in 32 at 0.45 of warm, in the third and the fifth window from the south | F, photo |
| Four lamps over the door | lens 0.80 of warm, wash 0.12 as above | M |
| Two lamps on the ramp wall, four on the outer wall, four under the shops' eave, one on the shops' north end, one on the hangar's north wall | lens 0.80 of neutral, wash 0.15; 0.60 of that on stone | F, photo |
| Terminal's glass on the outer and road side, entrance | 0.50 of neutral | F, photo |
| Ramp windows | 0.10, nearly neutral | M, film of December 2026 |
| **Main door to the ramp** | board 0.60 of warm on the timber's colour, glass 0.15 of warm | M that it glows |
| Shops' doors | the northern three of nine at 0.25 of neutral | F, photo |
| Drive canopy's underside | 0.12 of warm, six flat lenses at 0.60 | F, photo |
| Everything else | 0 | |

- **Atlantic's weak lights are nearly neutral in the file:** the main door's glass and board, the canopy's underside and the brown ceiling, each no stronger in red than its level above. The app's curve turned the warm row to mustard there. Its washes are nearly the wall's own white.
- **Left out:** the lit signs, and the four bright lamps on a stand at Atlantic's north jamb, which are a mobile floodlight.
- **No obstruction light:** the FAA file has no record for either group, and none is seen.
- No pane is brighter than the lit map strip in the cab's view, L\* 72. Expected with darkening on: white walls L\* 12 to 18, bronze 4 to 9, map walls 19.
- By day nothing glows. The still at noon proves it.

# Building and judging

## Traps to expect

- **Roofs that end on a wall:** let the wing's, terminal's and shops' roofs run 0.03 m into the wall they meet and dive there.
- **The block stands 0.03 m inside the hangar's wall.** No face of the two may lie in one plane.
- **The wing's roof laps over the block's ramp face.** Cut it at the block's wall: only the part before u -36.55 runs on to v 40.7.
- **Decks and soffits** are hidden level faces close behind an edge. Give each the rise or fall stated. The terminal's soffit and the canopy's need 0.05 m at least.
- **Beam ends, posts and piers** meet the roof 0.03 m inside it. Nothing floats.
- **Ribs on short faces:** steps, posts and frames take the plain material, or one rib is stretched over them.

## Budget

| Skyservice | Triangles, about | Atlantic | Triangles, about |
|---|---|---|---|
| Hangar with leaves and windows | 1,600 | Hangar with leaves and windows | 1,500 |
| Block, wing, their windows | 1,500 | Terminal with beams, piers, chimney | 3,000 |
| Deck, posts, rails, stair | 1,700 | Shops | 1,000 |
| Lamps, canopy, ridge cap | 1,200 | Drive canopy, lamps | 1,500 |

## Stages

Four runs, each of at most 100 calls.

| Run | Build | Judged on |
|---|---|---|
| **S1. Skyservice, shape** | Every mass, opening, leaf, window cell, deck, post, lamp, in plain greys, with the manifest entry | Stills S1 to S9; gates 1, 2, GS1 to GS8 |
| **S2. Skyservice, look and app** | Images, colours, tones, night; install; place; lessons | All its stills and gates; "In the app" |
| **A1. Atlantic, shape** | The same | Stills A1 to A9; gates 1, 2, GA1 to GA9 |
| **A2. Atlantic, look and app** | The same | All its stills and gates; "In the app" |

## Stills

Cameras in u, v, h of each group's own frame. **Solved** ones go into `views.photo`, with the key `shift` added to what it returns: yaw anticlockwise from +u, roll as that helper takes it. Films are read at the given second with `-ss` before `-i`. Nothing of them is committed.

- **The films' lenses bend the picture.** The cameras below are straight ones fitted to the building's part of the frame, true to 0.7 pixel there (3.5 in A4). Judge nothing outside the crop.
- **Near and far** give the miss in pixels between the camera and the photo at the building's nearest and farthest known corner.
- **Sun:** the photo's hour is not needed for the outline. Day is 13:00, sun on bearing 190 at 45 degrees; low sun on bearing 250 at 8. Night has no sun.

**Skyservice**

| Still | Camera | Compare with | Near, far |
|---|---|---|---|
| **S1. From the cab** | Eye -986.7, -821.9, 15.58, or in the app the place beside the post; aimed at 0, 10, 5; 60 and 15 wide. Day, dusk, night | The ten things. **The main view** | |
| **S2. Terminal and doors** | Solved: eye -72.94, 68.23, 0.82; yaw -40.22, pitch 3.50, roll -0.68; focal 2793; size 4032 by 3024; crop 550, 950, 3500, 1850. Backlit | [Photo of 20 October 2025](https://www.pressdemocrat.com/wp-content/uploads/2025/10/NBJ-L-Skyservice-102725-04.jpg). Check: block 1807, 1036; wing's low tip 1144, 1153; ridge 2908, 1259; south eave 3405, 1377, its foot 3411, 1693 | block 2.5; south eave 4.5 |
| **S3. Door front and deck** | Solved: eye -77.26, -7.97, 0.91; yaw 25.06, pitch 1.68, roll -0.49; focal 1268; shift 0.0104, 0.1351; size 1920 by 960; crop 60, 400, 1920, 860. Low sun | [Company photo, April 2026](https://www.skyservice.com/wp-content/uploads/2026/04/napa-hangar.jpg). Check: ridge 1283, 464; block 330, 554; deck's corner 417, 687 | ridge 1.6; block 1.6 |
| **S4. Door front, square on** | Solved: eye -108.90, 2.68, 9.54; yaw -2.08, pitch -1.58, roll 0.11; focal 1789; shift -0.0424, -0.0272; size 1010 by 697; crop 0, 190, 1010, 500. Overcast | [The third photo of the drafter's page](https://mpdrafting.com/insights/skyservice-napa-hangar-aep-span-metal-panel-shop-drawings/), taken from the air. Check: door's north head 53, 294; ridge 545, 213; joints 163, 269, 373, 475, 579, 681, 783, 885, 990 | north jamb 1.0; ninth joint 2.0 |
| **S5. From the air, road side** | Solved: eye 627.12, 266.57, 101.81; yaw -152.84, pitch 2.27, roll 3.66; focal 2164; shift -0.3406, -0.1222; size 3840 by 2160; crop 3200, 960, 3600, 1070 | [Helicopter film](https://www.youtube.com/watch?v=LLFCXvdY71I&t=1396s) at 1396 s. Check: road eaves 3230, 995 and 3416, 1021; far south eave 3312, 977 | north eave 1.8; far south eave 1.2 |
| **S6. From the taxiway, dusk** | Solved: eye -351.21, -91.69, -0.66; yaw 15.53, pitch -4.65, roll 0.57; focal 2318; shift 0.0098, 0.0466; size 3840 by 2160; crop 1480, 950, 2180, 1080 | [Landing film](https://www.youtube.com/watch?v=E3TFD5r_JII&t=630s) at 630 s. Check: block 1582, 988; ridge 1873, 980; south front eave 2077, 985; south back eave 2148, 997. **Sets the place** | front 4.7; back 6.3 |
| S7. Plan | Straight down, 110 m wide, middle -3, 10 | The tables | |
| S8. Close | Eye -75, 62, 7; aimed at -36, 36, 4; 60 wide | S2: deck, rail, posts, windows | |
| **S9. Same field** | Bearing 242.8 from the origin, 300 m, 5 and 40 m high, 25 wide; again 0.5 m aside; 1 km, 40 m high, 15 wide; 3 km as a silhouette | Leaf steps, no crawl | |

**Atlantic**

| Still | Camera | Compare with | Near, far |
|---|---|---|---|
| **A1. From the cab** | Eye -979.9, -636.9, 15.23, or beside the post; aimed at 0, 10, 5; 60 and 15 wide. Day, dusk, night | The ten things. **The main view** | |
| **A2. Road side, dusk** | Solved: eye 49.78, 75.28, 3.30; yaw -134.50, pitch -4.87, roll 0.35; focal 940; shift 0.0573, 0.0716; size 1600 by 480 | [Company photo](https://www.atlanticaviation.com/media/m52lbcko/01v2_apc_front_exterior_dusk.png). Check: eaves 130, 198 and 584, 107; ridge 269, 138; far ramp eave 1046, 181; roof's tip 1389, 241 | north road eave 0.7; far ramp eave 2.9; south road eave 1.4 |
| **A3. From the air, road side** | Solved: eye 543.19, 244.24, 90.35; yaw -152.76, pitch 2.39, roll 2.08; focal 2164; shift -0.3465, -0.1159; size 3840 by 2160; crop 3150, 970, 3630, 1110 | [Helicopter film](https://www.youtube.com/watch?v=LLFCXvdY71I&t=1402s) at 1402 s. Check: road eaves 3186, 1015 and 3456, 1044; ridge 3319, 1020 and 3385, 1004; roof's corners 3540, 1075 and 3604, 1050 | north road eave 0.1; far south eave 3.3 |
| **A4. From the taxiway, dusk** | Solved: eye -344.55, 93.61, -1.54; yaw 3.40, pitch -0.91, roll 0.44; focal 2832; shift -0.1113, 0.0124; size 3840 by 2160; crop 2740, 940, 3740, 1080 | [Landing film](https://www.youtube.com/watch?v=E3TFD5r_JII&t=630s) at 630 s. Check: front eaves 2997, 978 and 3722, 981; back eave 2936, 988; ramp roof's outer tip 2815, 1015. **Sets the place** | terminal's tip 7.0; south eave 2.9 |
| **A5. From the runway, day** | Solved: eye -775.67, 182.95, -1.35; yaw -21.34, pitch -12.99, roll -1.91; focal 2009; shift 0.1475, 0.0201; size 3840 by 2160; crop 860, 650, 1190, 710 | [Jet landing](https://www.youtube.com/watch?v=FImj3fDXhw0&t=580s) at 580 s. Check: front eaves 951, 672 and 1160, 665; ridge 1055, 663 | north eave 0.2; south eave 1.1 |
| A6. Ramp end, close | Eye -70, 75, 6; aimed at -24, 48, 3; 60 wide | [Company's day photo](https://www.atlanticaviation.com/media/sq4b0jq2/02_apc_back_exterior_day.png): stone, ribs, roof's edge, door steps | |
| A7. Plan | Straight down, 130 m wide, middle 4, 14 | The tables | |
| A8. Shops | Eye 75, -20, 4; aimed at 29, 0, 3; 60 wide | A2 and A3: doors, open end, high windows | |
| **A9. Same field** | As S9; from 300 m aimed at v 10 | Leaf steps, white wall without crawl | |

- The app cameras of S1, A1, S8, S9, A6, A8 and A9 up to 1 km were tried in the app for this brief: none stands in a building or behind one. S6 and A4 are near the one tried on the taxiway. 3 km was not tried.
- **For the owner, from the app:** S1 and A1 by day, dusk and night in both widths, one still from the cab with both groups, S2, S3, A2, A5, A6.

## Gates

On the GLB read back from disk, beside `measure.standard` and `hidden_levels`. A failed gate stops the installation. "Near" is within 0.10 m of the table for every M and P part, as built for S.

**Both**

1. Triangles at most 40,000; GLB at most 2 MB; ten materials; at most five images, largest side 512 px.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1, faces within 0.02 m in one plane: 0 of each.
3. No writing: no image holds a pixel over C\* 15, but for the two of lit glass. **Pieces that float free: none.**
4. `manifest.json` after all KAPC scripts install, in any order: `tower` and whichever groups stand; `removes` and `cameraPosition` unchanged; `tower.glb` and `card.webp` byte for byte the same. `check_scenery.py --strict scenery/KAPC` passes.

**Skyservice**

- **GS1.** Extent: u -41.8 to 30.6, v -31.5 to 54.05, h -5.0 to 13.1. The lamps on the deck's south part reach out to u -42.8.
- **GS2.** Rays down at u 10 and v 0.5, 15, -15, 29: 12.08, 11.47, 11.47, 10.89. Block's rim at u -20, v 41.7 and at u -36.45, v 36: 11.33. At u -6, v 40 the road canopy: 5.0.
- **GS3.** Rays down on the wing's roof at u -25 and v 44, 48, 52: 9.20, 8.68, 8.17. At u -37.0, v 41.2: 9.56.
- **GS4. Leaves:** level rays along +u from u -60 at h 7 and v 19, 14.4, 9.9, 5.3, 0.7, -3.9, -8.5, -13.1, -17.7, -22.3 meet `bronze_ribbed` at u -29.59, -29.20, -28.80, -28.41, -28.02, -28.02, -28.41, -28.80, -29.20, -29.59, within 0.03. So do rays 0.25 m inside both sides of each leaf, without which nine leaves pass. At v 22 and -25 they meet the wall at -30.48. At h 8.3 all ten leaves, the eight steps and both jambs are `dark_gap`, and so is the head's underside.
- **GS5.** Rays down from h 3, 0.2 m before each leaf, meet the floor at 0.25 to 0.30, `roof_white`.
- **GS6.** Deck: rays down at (-40, 36) and (-38.5, 48): 4.42 and 4.38; at (-40.5, 48) nothing above the ground.
- **GS7.** Counts: 10 leaves, 10 low windows, 4 road windows, 7, 3 and 3 lamps on arms, 5 box lamps, 7 deck posts, 5 windows on the outer side, 7 windows and doors on the terminal's road side. Middles of the seven lenses over the door at h - 0.31.
- **GS7, glass.** In every window with bars or a border the box round all panes is the window less its borders, within 0.10, and it has the panes its bars make; no pane lies outside every window. Both glasses: `specularFactor` 0.3, times the colour 3.5.
- **GS8.** Level rays along +u at h 6.0 meet `glass_terminal` at v 36 and 45, u -36.55; `block_boards` at v 31.5; `wing_boards` at v 49.2. Level rays along -u from u 60 at h 8 meet `block_boards` at u -4.3 for v 34 and at u -8.0 for v 40; one along +v at u -31, h 8 meets it at v 30.45.
- **GS9.** Glow: `glass_terminal`, `glass_dark`, `lamp_lens` and the wash on `bronze_ribbed`, its brightest place 0.17 to 0.20. Window walls and square window 0.50, side windows 0.25, low windows 0.20, entrance, ground floor and glass door 0.16; the block's south and road windows 0. The seven lenses burn below and on their fronts. No `obstruction_light`.
- **GS10. Three gates are proved by breaking them:** nine leaves of 5.1 m (GS4 fails), the wing's roof level (GS3 fails), both deck parts in one line (GS6 fails).

**Atlantic**

- **GA1.** Extent: u -30.1 to 39.35, v -39.7 to 61.55, h -5.0 to 13.57.
- **GA2.** Rays down at u 5 and v 0.5, 20, -20, 38: 13.42, 12.19, 12.19, 11.05.
- **GA3.** Rays down on the terminal's roof at u 0 and v 42, 50, 61: 7.19, 6.64, 5.88. At u -26, v 38.5: 7.43. At u 21.95, v 50: 6.64; at u 22.25, v 50 no roof.
- **GA4. Leaves:** level rays along +u from u -60 at h 7.5 and v 31, 24, 17, 10, 3.4, -3.4, -10, -17, -24, -31 meet `white_ribbed` at u -22.26, -21.86, -21.46, -21.06, -20.66, -20.66, -21.06, -21.46, -21.86, -22.26, within 0.03. At v 36 and -35.2 the wall at -22.86. At h 8.3 all ten meet the rail, `white_plain`, and on leaves and steps alike it is at most 0.60 as pale as the face under it.
- **GA5. Beams:** nine closed heads with their faces at v 61.60, found at h 5.05 and at h 5.50, middles within 0.05 of the table, foot 4.90.
- **GA6. High windows:** level rays along -u from u 60 at h 7 meet `glass_lit` at the eight middles v -27.84 and every 7.93, and `white_ribbed` between them.
- **GA7.** Shops: rays down at (30, 0) and (30, -28): 4.01 each; a level ray along -u at h 1.5, v -26 passes under the roof to the hangar's wall at 22.86. Nine doors at h 1.5: `glass_lit` with its middle at 0.67 of the width, `dark_gap` at 0.20. `glass_lit` has a `specularFactor` of 0.3, times its colour 3.5.
- **GA8.** Drive canopy: rays down at (30, 54.6), (30, 50.2), (30, 59.1): 5.08, 4.75, 4.75. A level ray along v at u 31, h 2.5 meets nothing from v 47 to 70. Four piers.
- **GA9.** Ramp wall: level rays along +u at v 43: `white_ribbed` at h 4.5, `glass_lit` at h 2, `stone` at h 0.8, u -24.5. At v 53.7, h 4.7 and at v 51, h 5.85: `timber`.
- **GA10.** Glow: `glass_lit`, `lamp_lens`, `timber`, the canopy's soffit and the washes, each at most its level under "Night", compared in the strongest channel: outer wall, entrance and road window 0.50 of neutral, ramp windows 0.10 of (1, 0.98, 0.94), the board 0.60 of warm. On those five panes blue beside red too. 22 lamps. No `obstruction_light`. Broken by twice the light of the washes.
- **GA11. Three gates are proved by breaking them:** all leaves in one plane (GA4 fails), the shops closed at their south end (GA7 fails), beams every 5 m (GA5 fails).

If a count or height here disagrees with the tables above, the tables win: report it and correct the gate.

## Calibrations

**Measured once, written into `docs/modelling/kapc.md`, and no gate afterward.** One outside its range changes that paint or tone once, is measured again, and is recorded as it stands.

- L\* and C\* of every paint in sun and shade, in one load of the app.
- The outline's largest miss in each solved still, in pixels, at the near and at the far end.
- The sideways miss of each corner in S6 and A4 in the app, in pixels and metres.
- Triangles by part, GLB size, build time.

## In the app

1. **Ground first, and a gate.** Skyservice's origin -24.21 with flattening on and -22.05 with it off; Atlantic's -23.86 and -22.47. Each within 0.10. A larger miss is reported before any height is changed.
2. **A camera's `heightM`** in a plan for `shoot.ts` is h - 24.21 for Skyservice and h - 23.86 for Atlantic, with flattening on. The cab's place beside the post has `heightM` -8.63.
3. **Place,** by the rule under "Place on the ground". Then the order: the cab beside the post at 60 and 15 degrees at noon, with the sun at 5 to 10 degrees, at dusk, and at night with darkening on and off; then once from the exact eye; then 40 m, 300 m, 1 km and 3 km; then straight down with the model off and on.
4. **The page's date is a winter day:** at hour 16.6 the sun is already down. Read the sun's height before a low-sun still.
5. Sun: the ranges under "Materials". No roof over L\* 80 at low sun, when both door fronts face the sun squarely: `white_ribbed` then at most 80, bronze at most 42.
6. **Both groups in one still from the cab:** the white and the dark each within range, and neither found by its colour before its outline.
7. No line, dash or crawl on roofs, trims, leaf steps, deck, beams or ribs from the cab, at 300 m and at 1 km, two stills 0.5 m apart.
8. Ground line all round, flattening on and off: no gap, nothing floating.
9. **Known, reported with a still, not mended:** the old satellite picture. It shows a tank 7 m before Skyservice's doors and the edge of a white roof 2 m before its south leaves; at Atlantic the old county terminal's roof north of the new terminal, up to v 105, an old hangar's roof 10 to 21 m before the doors, and parked aircraft.
10. The two removed buildings do not show. The low hangars south of Atlantic do.
11. At night no pane is brighter than a lit map window, and the washes have no edge.
12. The tower still passes its own view from the cab, since the airport is published as one.

# Chosen here

| Item | Build |
|---|---|
| Order | Atlantic first; both may be built at once |
| Both: doors shut; dark floor before the leaves; no obstruction light | As given |
| Skyservice: road side of the wing: windows, door, canopy's posts, wall | Four windows, a glass door, three posts, slanting in plan |
| Skyservice: block's roof behind its rim; roof units left out | Deck 0.58 m under the rim, 1.5 m behind the outer face |
| Skyservice: stair and rail simplified, wires left out | As given |
| Skyservice: levels of light; two in five side windows lit | 0.50 orange upstairs, 0.25 at the sides, 0.20 in the low windows, 0.16 on the ground floor, 0.80 in the lamps over the door |
| Atlantic: hangar 45.7 m deep, from the published area; the films alone see it 0.4 m deeper, within 0.6 | 45.72 m |
| Atlantic: leaves of one width, depth of their steps | Ten of 6.9 m, 0.60 to 2.20 m |
| Atlantic: south wall plain; posts at the shops' open end | As given |
| Atlantic: glass of the outer wall below h 2, behind a fence in every photo | Down to h 0.9 |
| Atlantic: floor under the ramp end's overhang | h 0.30, in the tones of the floor before the doors |
| Atlantic: levels of light, three shop doors lit | As under "Night" |
| Both: place kept as measured, never fitted to the old satellite picture | See "Place on the ground" |
| State after December 2026 | As described. Look for a newer NAIP photo or film before release |

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| Do the wide windows upstairs at Skyservice glow at night? | **Warm, at a middle level.** They glow in the film of December 2026, though the restaurant behind them was still to let in April | Dark but for the entrance; or as bright as a terminal's hall |
| Are Atlantic's shops and high windows lit at night? | **As in the company's dusk photo, but weaker** | High windows dark; or all as bright as in the photo |
