# Brief: KOAK North Field: twin vaulted hangars, Aviation Museum and Short Solent

Issues TC3D-579 (Model KOAK North Field: twin vaulted hangars, Aviation Museum and the Solent flying boat) and TC3D-742 (Model KOAK: hangar B on its own, and the number 8 on hangar A). What these models need beyond the [look guide](../../scenery-art-direction.md) and the dossier's two chapters ["North Field"](../dossiers/koak.md#north-field-twin-vaulted-hangars).

Read [the modelling guide](../README.md) and [the KOAK lessons](../koak.md) before the first script. Where a number here differs from the dossier, this brief wins. Read "Both models", then the part for yours.

- **Basis letters** P, L, M, F, I are the dossier's: published, lidar, solved photo, estimate from a photo, inferred. **N** is NAIP. **D** is read in the running app for this brief. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was fitted again for this brief on the flight of 14 August 2019. Half the returns lie within 0.05 m of the roofs given here, and within 0.03 m on most.
- **M** comes from three ground photos of 8 October 2017, one frame of the FAA film (published 26 August 2021) and three film frames of 15 March 2026. Their cameras were solved again; "Stills" gives the error at both ends of each building.
- **No number comes from Esri, Google or Bing.** The app's satellite picture was looked at, never measured.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No name, letter, number, logo, flag or registration, and nothing in its place, but for the 8 on hangar A. No vehicle, container, fence, plant or aerial. No aircraft but the Solent.

# Both models

## Three GLBs, three places

| | Twin hangars | Museum with Solent |
|---|---|---|
| Script in `scripts/scenery/koak/` | `north_field_hangar.py` | `aviation_museum.py` |
| GLB in `scenery/KOAK/` | `north-field-hangar-a.glb`, `north-field-hangar-b.glb` | `aviation-museum.glb` |
| Ids | `north-field-hangar-a`, `north-field-hangar-b` | `aviation-museum` |
| Origin, u 0, v 0 | A **37.735334, -122.216664**; B **37.734110, -122.215655** | **37.733177, -122.212173** |
| Blender +X is **u**, bearing | 56.8, from the runway side to Earhart Road | 69.9, along the hangar toward the road |
| Blender +Y is **v**, bearing | 326.8 | 339.9 |
| Manifest `rotation`, and the axis for `views.at` | 56.8 | 69.9 |
| Real elevation of h 0 | 0.95 m | 2.60 m |
| Manifest `height`; `scale` | 0; 1 | 0; 1 |
| Skirt | All outside walls to h -5.0 | The same; the Solent's wheels to h -0.6 |

- **The hangars' origin is 0.27 m farther to v negative than the dossier's.** With it the roof is a mirror image in v as well as in u (L). "|u|" and "|v|" mean both sides.
- **Why two GLBs from one script:** the vaults of A and B agree within 0.05 m, and so do hoods and door leaves. What differs is in one table: annexes, windows and doors of the long sides, louvres, the paint of the south-east doors, the number.
- The ground drawn under the two differs by 0.04 m with flattening on and 0.14 m with it off.
- **Why museum and Solent share one:** the drawn ground under them differs by 0.03 m at most, flattening on and off, and the Solent's tail hangs over the hangar's eave. Build the Solent in functions of its own, so that it can be taken out alone.
- **Each hangar's entry names its own file.** Ids, places and `replaces` stay as they are. The shared `north-field-hangar.glb` goes to the recycle bin with `trash` once both new files are installed, and nothing names it afterwards.

## The drawn ground

Read in the app at 13:00, metres above the ellipsoid, the same from the cab at 15 degrees and from straight above (D).

| Place | Flattening on | Off |
|---|---|---|
| **A, origin** | **-30.57** | **-30.87** |
| A, four corners | -30.58 to -30.56 | -31.14 to -30.98 |
| **B, origin** | **-30.53** | **-30.73** |
| B, four corners | -30.54 to -30.51 | -31.13 to -30.91 |
| **Museum, origin** | **-30.40** | **-29.45** |
| Museum, five points along the walls | -30.42 to -30.38 | -29.46 to -29.35 |
| Solent, nose, middle and tail | -30.40 | -29.47 |

- **With flattening on everything here is level.** With it off the twin hangars' corners lie up to 0.40 m under the origin: the skirt shows there, and nothing may float.
- In the wide view of the cab at 60 degrees the app reads a coarser ground, up to 0.4 m off these figures at the corners with flattening on and 1.1 m with it off. Gate on the figures above, from a view of 15 degrees.
- A camera's `heightM` in a stills plan is h - 30.57 for A, h - 30.53 for B and h - 30.40 for the museum.

## What a controller and a pilot see

The controller's eye is at 39.71 m with flattening on, the default, and at 41.83 m with it off (D).

| | Cab at u, v | Eye h, on; off | Middle: distance, bearing | Width in the view, 60 and 15 degrees | Pixels per metre |
|---|---|---|---|---|---|
| Hangar A | -1350.0, -1220.3 | 70.28; 72.70 | 1,820 m, 14.7 | 109 and 479 px | 0.92 and 4.0 |
| Hangar B | -1350.1, -1057.9 | 70.24; 72.56 | 1,714 m, 18.7 | 114 and 500 px | 0.98 and 4.3 |
| Museum | -1327.6, -1133.9 | 70.11; 71.28 | 1,746 m, 29.4 | 70 and 306 px | 0.96 and 4.2 |
| Solent | the same | the same | 1,710 m, 29.0 | 33 and 145 px | 0.97 and 4.3 |

- All of it lies 1.7 to 2.5 degrees below the horizon.
- **A post of the cab stands before hangar B,** on bearings 18.4 to 20.0 (D). It hides most of B's south-east front from the default place. A is clear of every post, so **A is the hangar the controller knows.** Of B the post leaves free the runway side with its taller box, all but its last 8 m, and the outer two thirds of the eastern red door, bearings 20.0 to 20.6 (worked out from D).
- **The museum and the Solent stand in plain view in the app.** In reality sheds hide them up to 6 or 7 m. The app draws those sheds about 3 m high, and only what is under h 1 to 2 is hidden (D). What the dossier says of the real view does not hold in the app.
- **Seen from the cab:** runway sides, south-east fronts, all roofs but their far slopes; the museum's west gable, south wall and roof. **Never:** the hangars' north-west fronts and road sides, the museum's north and east sides.
- **A pilot** at the place of still T2, on the taxiway by the parallel runways, sees B from 540 m and A from 640 m, runway side and south-east front together.

| Order | From the cab | From the taxiways |
|---|---|---|
| 1 | Two white groups of humps, four large vaults each | The arched fronts with dark red rims |
| 2 | One dark red door on A, the edge of another on B | A's red door, 39 m wide, beside a white one; two red ones on B |
| 3 | A low bow with a stripe of roof light, and a white cross before it | The white runway side in two steps, with a dark red line at each |
| 4 | The Solent's fin | The Solent, once past the sheds |

## Rules against dashes

The look guide's rule: the edge of a hidden face shows through what hides it while the face's angle to the line of sight is above 0 and under d / (2 f b). Here d / (2 f) is 0.50 to 0.53 m at 60 degrees and 0.11 to 0.12 m at 15. From the cab the eye looks down by 0.034 to 0.041, flattening on and off.

| Face | Angle to the sight line, on and off | Hidden by, b | Without a remedy | Build |
|---|---|---|---|---|
| **Middle roof behind a hood,** u negative | 0.098 to 0.106 | The hood, 2.5 m | Dashes at 60 degrees: limit 0.20 | **Wedge 1** |
| The same, u positive | -0.028 to -0.031 | | Faces away | The same, by symmetry |
| **Runway side's lean-to behind the hood's end** | 0.089 to 0.096 | The end wall, 2.5 m | Dashes at 60 degrees | **Wedge 2** |
| Small vault behind a large one | 0.035 at the crown, 0.35 at the eave | The large vault, 16 to 21 m | None: limit 0.025 to 0.033 | As it is |
| Middle roof behind a large vault | 0.10 | 30 m | None: limit 0.018 | As it is |
| Folded roof's first slope, A | under 0 | | Faces away | As it is |
| B, taller box, outer and inner slope | 0.100 and 0.130 | Nothing within 6 m; the south vault's corner beyond 12 m | None: limit 0.04 | As it is |
| B, strip beside the box | 0.090 | The low part before its corner, 1.4 to 2.9 m; else the south vault, 7 m and more | Inside the limit at the corner, 0.17 to 0.37 | **As it is:** grey behind the same grey. The stills show no mark, and the corner is in `DASHES_LEFT_B` |
| B, low part, inner | -0.027 to -0.028 | | Faces away | As it is |
| **B, low part, outer, level** | 0.039 to 0.041 | The lean-to's roof before it, 0.34 m higher at the wall: at most 3.3 m | Inside the limit, 0.15 | **As it is:** a white roof behind a white roof. The stills clear it, and its place is in `DASHES_LEFT_B` |
| **B, shelter's roof** | 0.000 as measured, a fall of 0.0684 | The low part's edge | On the limit | **Fall 0.0763,** as in the table: -0.007 to -0.008, faces away, and nowhere over 0.03 m off the lidar |
| B, all roofs of the road side | | The vaults, over 6 m | None | As it is |
| Museum, dormer roof | under 0 | | Falls inward | As it is |
| Museum, bow, roof light | | No parapet, no rim | None | As it is |

- **Wedge 1,** at both hoods: the strip |u| to 5.0 starts at the hood's inner edge as a level line at h 10.42 and falls in straight lines to the middle roof 6.0 m farther in, at |v| 27.85. Its angle is then -0.08 to 0.02, so it hides no edge.
- **Wedge 2,** at three of the four ends of the lean-tos, on A and B alike: the roof rises toward the hood's back wall by 0.20 per metre over its last 4.0 m, |v| 29.85 to 33.85. The outer 0.3 m along the eave, from |u| 49.9, stays as it is, so the red eave line is straight; a steep small face, |u| 49.6 to 49.9, joins the two. With 1.0 m left level, 0.7 m of roof stayed behind the end wall. Angle -0.03 to -0.05.

  Not at the north end of the runway side: the cab sees that lean-to whole on both hangars, and a wedge there stood out as a paler patch at 15 degrees. The stills from the cab at 60 and 15 degrees show no dash without it.
- Both wedges are `roof_white`. They stand where nobody sees the real roof but from the air. That is accepted (S).
- **No parapet and no upstand anywhere:** the lidar shows none. Every roof plane begins at the top of its own wall.
- **B needs no third kind of wedge.** The angles above are worked out for flattening on and off, eye h 70.24 and 72.56; gate 3 measures them on the file.
- **No roof runs on under or behind another mass.** Where a lower roof meets a higher wall it ends 0.03 m inside. The small vaults and the middle roof end so in the large vaults' inner gables; the bow is cut out under roof light and dormer.
- What ends inside another shape goes on down to its own foot under the ground.

# Twin hangars

What stands here holds for A and B alike unless a line names one of them.

## Ten things that must be right

1. **Four large vaults in pairs, two smaller ones between them,** and a very low roof in the middle. From above an H of humps, not a row.
2. **Flat arcs:** each large vault rises 5.3 m over 40 m. Never half circles, never an ellipse.
3. **A dark red line on every edge:** arches, eaves, hoods, annexes. It is thin, and it is what draws the building from 300 m.
4. **The hood over the doors slopes outward,** 0.55 m over 1.7 m, and runs straight across the whole front.
5. **South-east front: on A the runway-side door is dark red and the other one white, on B both are dark red.**
6. Two openings of 39.5 m, one centred under each vault, white wall between them and at both ends.
7. **Eight leaves in each opening, stepping back to the middle and out again.**
8. The runway side goes up in two steps: a low white annex, then the long wall under the vault's eave.
9. **Between the two low annexes, on A, the roof is folded:** two small gables and a tiny third one toward the runway. **On B a taller white box stands there,** and beside it the wall is bare down to the ground.
10. Ribbed sheet everywhere, upright, 0.305 m from rib to rib. **On A a white 8 on a red square at each end of both fronts.** B has none.

## Roofs

All L.

| Part | Plan | Height | Fit: half the returns, A and B |
|---|---|---|---|
| **Four large vaults** | \|u\| 5.0 to 45.0, \|v\| 14.3 to **34.5** | Arc about \|u\| 25.0, h -25.22, radius **40.50**: crown **15.28**, 10.00 at both feet | 0.03 and 0.03 m |
| **Two small vaults** | \|u\| 15.5 to 34.2, \|v\| to 14.3 | Arc about \|u\| 24.85, h -6.94, radius **19.20**: crown **12.26**, 9.83 at both feet | 0.02 and 0.03 |
| **Middle roof** | \|u\| to 15.5, \|v\| to 14.3 | 9.72 - 0.081 \|u\| to 8.55 at \|u\| 14.4, from there level but for a rise of 0.05 to the wall | 0.02 and 0.04 |
| **Strips to both fronts** | \|u\| to 4.2, \|v\| 14.3 to 33.85 | 9.72 - 0.076 \|u\| | 0.01 and 0.02 |
| Slants beside them | \|u\| 4.2 to 5.0 | From 9.40 up to the vault's foot, 10.00 | |
| **Hoods** | \|u\| to 50.0, \|v\| 33.85 to **35.55** | **10.45 inside, 9.90 outside** | 0.02 and 0.04 |

- **Vaults:** 24 pieces for a large one and 16 for a small one, smooth shaded, hard at the gables. The middle of a piece then lies within 0.01 m of the arc.
- Over |u| 5.4 to 44.6 the hood ends at the arch's wall, |v| 34.5. Between the vaults and beyond them it ends at |v| 33.85 in an upright back wall.
- The strips' first 6 m behind each hood are wedge 1.
- Vents, pipes, a ladder with its cage at the north-west front, aerials, a tan panel 1.35 m square on the north-west front's road end, downpipes and cables: left out. All but the panel are under 0.6 m or thin.

## Walls and red lines

| Part | Place | Basis |
|---|---|---|
| Arched front walls | \|v\| 34.5, from the hood up to the arc | L |
| Arched inner walls | \|v\| 14.3, from the roofs below up to the arc | L |
| Long walls under the large vaults | \|u\| 44.9 | L |
| Outer walls of the small vaults | \|u\| 34.05 | L |
| Inner walls of the small vaults | \|u\| 15.55 | L |
| **End walls and middle wall of the fronts** | \|v\| **35.43**; \|u\| 44.6 to 49.9, and to 5.1 | L; the openings M |
| Ends of the fronts | \|u\| 49.9, \|v\| 33.85 to 35.43, up to the hood | L |
| Back walls of the ends | \|v\| 33.85, \|u\| 45 to 49.9, from the lean-to up to the hood | L |

| Red line, `trim_red` | Height | Basis |
|---|---|---|
| On the four arches over the hoods | A band **0.40 m** deep along the arc, 0.05 m proud | M, 0.37 to 0.47 on three places |
| On the four inner arches | The same, **0.24 m** deep | M on T4 and T5, six places |
| Eaves of the large vaults, \|u\| 45 | 10.00 down to 9.67 | M, two photos |
| Eaves of the small vaults, \|u\| 34.2 and 15.5 | 9.83 down to 9.50 | M outside; S inside |
| **Fascia of the hoods over the openings,** \|u\| 5.1 to 44.6 | 9.90 down to **9.57** | M |
| Over the end and middle walls, and along the hood's sloped ends | **0.22 m** deep | M, 0.20 to 0.30 in three photos; 0.12 at first |
| Eaves of all annexes | 0.27 m deep | M |
| Foot of the road side's northern lean-to, of the road end's side wall beside it and of the north-west front's end walls | A flush band from h 0.52 down, over the skirt | M on two photos. The runway side, the south-east front and the rest of the road side have none: film of 2021, h14.jpg, h13.jpg |

- **Red lines are geometry only where they stand proud:** arches 0.05 m, hoods 0.12, annexes 0.25. The others are flush cells of the wall.
- No line is widened for the view from the cab. At 0.4 of a pixel the rims tint the edge there, and that is right.

## Doors

Two openings in each front, |u| **5.1 to 44.6** (M, 0.4 m on both fronts).

| Leaf, from the outer end | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| \|u\| from | 44.60 | 39.66 | 34.72 | 29.79 | 24.85 | 19.91 | 14.97 | 10.04 |
| to | 39.66 | 34.72 | 29.79 | 24.85 | 19.91 | 14.97 | 10.04 | 5.10 |
| Face at \|v\| | 35.12 | 34.90 | 34.69 | **34.48** | **34.48** | 34.69 | 34.90 | 35.12 |

- Joints M, 0.3 m, on both fronts; faces L, medians over A and B, 0.05 m.
- **Shut,** as in the photos of 2017. In the film of 2021 some stand open: they move, and no inside is modelled.
- Each step and jamb is an upright face in the leaf's paint, **lit by the normal of the front**, at tone 0.30 in the south-east front and 0.55 in the north-west one, since the app's sun shines through the building.
- In the photos each joint of the near half is a dark line 0.15 to 0.2 m wide. Leaves 4 and 5 meet in one plane: a line 0.10 m wide at tone 0.72, as dark in all as the 0.05 m at 0.45 of the photos, which broke up from 1 km.
- Leaves run up 0.05 m behind the fascia's foot, to the hood's underside, and down into the skirt. The underside rises 0.1 m inward. Soft shade under it: tone 0.65 at the head, gone 0.7 m lower on leaves 1 and 8, 1.3 m on 4 and 5.
- **Paint:** the south-east opening at u negative is `door_red` on both, the one at u positive on B alone. The others are `wall_white`, ribbed like the wall. On the film of 2021 both of B's have L\* 37 to 41 beside a wall at 72, like A's.
- One small door, 1.0 by 2.65 m, in the north-west front, u 43.4 to 42.4, a flush `dark_gap` cell at tone 1.3 (M on A). B gets the same: no photo shows its north-west front (S).

**In the arches of the south-east front only.** On A a long louvre in each, h 12.1 to 13.1, u 22.1 to 28.2 and u -26.7 to -23.1 (M, 0.2 m). **On B one alone, in the runway-side arch,** h 12.8 to 13.8, u -27.2 to -22.6 (M on the film, 0.4 m).

All alike: a dark line, 0.18 m wide above and below and 0.10 m at the sides, round a field in the wall's paint at tone 0.68, with a thin line across it. Flush cells. In the photo of 2017 the field is as pale as the wall; in the film of 2021 all three are darker than their arch, by 15 L\* on A and 13 on B. B's other arch is plain there: 73 to 74 all over.

**Lamps over the doors,** north-west front: nine over each opening, at |u| 5.6 to 44.4 every 4.85 m, middle at h 9.75, |v| 35.7 (M, 0.2 m). A box 0.45 m wide, 0.29 high and 0.27 deep, `plant_grey`, its lower front edge a lens 0.45 by 0.25 m. In the photo the nearest heads are pale, 0.35 to 0.55 m wide and as high as the fascia. The south-east front has only specks there: left out. B gets the same eighteen (S).

## Annexes of hangar A

| Part | Plan, u and v | Roof | Basis |
|---|---|---|---|
| **Lean-tos, runway side** | u -49.9 to -45, \|v\| 14.3 to 33.85 | 4.90 - 0.079 (\|u\| - 45): 4.90 to 4.49 | L, 0.02 |
| **Folded roof, runway side** | u -49.9 to -34.05, \|v\| to 14.3 | Table below, the same along u | L, 0.05 |
| Lean-to, road side, south | u 45 to 49.9, v -33.85 to -14.3 | as the runway side | L, 0.01 |
| Lean-to, road side, north | u 45 to 49.9, v 19.2 to 33.85 | the same | L |
| Low roof, road side | u 34.05 to 49.9, v -14.3 to 14.7 | 5.45 - 0.0755 (u - 34.2): 5.45 to 4.26 | L, 0.04 |
| **Yard cut into it** | u 40.9 to 49.9, v -3.5 to 3.5 | open to the ground | L |
| Yard between | u 45 to 49.9, v 14.7 to 19.2 | open to the ground | L |

| \|v\| | 0 | 2.2 | 6.3 | 9.6 | 14.3 |
|---|---|---|---|---|---|
| Folded roof, h | 4.16 | 3.79 | **5.63** | 4.46 | 4.87 |

- Eaves stand 0.30 m out, to |u| 50.2, with a flat underside that rises 0.05 m to the wall. The folded roof's front wall follows the folds.
- Containers and sheds along A's runway side are left out: NAIP shows them changing between 2018 and 2024.

**Windows of hangar A,** flush cells of `glass` with a frame 0.08 m wide in the image, h 1.35 to 2.60:

| Side | Middles, 1.05 m wide unless said | Basis |
|---|---|---|
| Runway side | v -5.4, -8.7, -26.4, -31.7 | M, 0.6 m, FAA film |
| Runway side, north half | v 5.4, 8.7, 26.4, 31.7 | S: parked vehicles hide it |
| Road side, north lean-to | v 23.1, 27.7 and 31.8, the last 1.35 m wide from h 1.02 | M, 0.3 m |
| Road side, over its door | v 25.8, 1.2 m wide, h 2.85 to 4.0, a `wall_white` cell at 0.75 | M |
| Road side, low part | v 5.8, 8.25, 10.4, 12.55, h 0.95 to 2.65 | M, 0.3 m |
| Road side, south lean-to | v -27.4 and -25.2; a red door 3.0 m wide, 2.75 high, at v -22.1 | M on hangar B, whose lean-to is the same |

- Road side: a door 1.0 by 2.1 m at v 26.0 under a small canopy, v 24.9 to 26.7, 1.0 m out, 0.10 m thick, its top at h 2.75 at the wall and 2.50 outside (M).
- Every other wall is plain. No window is invented on a wall the cab sees but the four mirrored ones.

## The number on hangar A

**Four badges, one on each end wall of both fronts** (M: two on `h14.jpg`, two on `h16.jpg`). Each is a white 8 on a dark red square.

| | Build | Read, four badges |
|---|---|---|
| Square | **1.83 m** wide and high | 1.76 to 1.93 wide, 1.81 to 1.93 high |
| Its middle | \|u\| **47.35**, h **7.90** | \|u\| 47.27 to 47.40, the farthest 47.85; h 7.83 to 7.97 |
| The 8 | 1.10 wide, 1.42 high, in the middle | 1.08 to 1.11; 1.42 and 1.43 |
| Its stroke | 0.23 level, 0.25 at the sides | 0.20 to 0.25; 0.24 to 0.27 |

- **Shape:** two rounded rectangles 1.10 by 0.825 m with corners of radius 0.40, middles 0.2975 m over and under the badge's, so that they share the middle stroke. Two holes 0.60 by 0.365 m, corners 0.18, on the same middles. It is its own mirror image both ways, so no front can show it reversed.
- **A flush cell of the end wall with a picture on it, not raised and not cut.** The real one is a flat panel, under 0.01 m proud, which the look guide's size test puts in the colour. Its strokes as geometry would be 0.7 of a pixel from the cab at 15 degrees and crawl.
- **Picture:** 512 pixels for 2.00 m, 256 a metre. The red fills it to its edges, and the cell shows the middle 1.83 m, so a shrunk picture mixes red with red at the border. No ribs, no relief.
- **Material `badge`,** used on nothing else: the picture, roughness 0.60, reflection 0.3 like the other reds, tone 1. Red in the picture `#B15A5C`, the trim's. White `#D2D3D1`, which is `wall_white` at 0.94, as light as ribbed wall on average.
- **Targets in sun:** red L\* 26 to 38, C\* 30 to 45, within 4 L\* of the red door; the 8 within 4 L\* of the wall beside it. In shade red 9 to 18, never paler than the fascia over it.

  The photos bear out one paint for both: on `h16.jpg` the badge has L\* 12 to 13 where rim and fascia have 15 to 18, on `h14.jpg` 37 to 39 with the fascia at 42. Its bluer red there is the photo's own, whose colour is coarser than its light.
- **From the cab only the two on the south-east front are seen.** Worked out with the app's four samples to a pixel:

| | 60 degrees | 15 degrees |
|---|---|---|
| Size | 1.2 by 1.7 pixels | 5 by 7.5 |
| It reads as | A faint red speck | A red square with a pale middle, not as a number |
| Darkest pixel under the wall, L\*, over 32 places of the pixel grid | 8 to 18, so it never vanishes | 22 to 34 |
| Largest change of a pixel, eye 0.5 m aside | 10 | 2.5 |
| The same with the 8 cut as cells | 29 | 17 |

- Nothing is enlarged for the cab. At 15 degrees a stroke of the 8 is 4 pixels wide from 400 m and 1.7 from 1 km.

## Hangar B's own annexes

Everything under "Roofs", "Walls and red lines" and "Doors" stands on B too. Its annexes, built up from the lidar of B alone. Half its returns lie within 0.03 m of each roof given here, and within 0.05 m of the lean-tos, which keep A's fall.

| Runway side | Plan, u and v | Roof, h | Wall under it |
|---|---|---|---|
| **Taller box** | edge u -45.1, to -34.05; v -5.6 to 14.35 | **6.63** at u -45, **7.09** at -39.3, **7.73** at -34.05, straight between; the same along v | u -44.87; south v -5.45 |
| Strip beside it | u -45 to -34.05; v -9.7 to -5.45 | 4.43 at u -45 to 5.13 at -34.05 | none of its own in sight |
| Low part, inner | u -45 to -34.05; v -14.3 to -9.7 | along v 4.90 at -14.3 to 4.28 at -9.7, at u -39.6; along u 0.022 per metre higher toward the middle | none in sight |
| Low part, outer | edge u -50.2; v -14.3 to -9.45 | **4.56**, level | u -49.87 |
| **Shelter** | edge u -49.8, to -45; v -9.45 to -4.6 | 4.16 at v -9.45 to 3.79 at -4.6 | u -49.72; north v -4.75 |
| Lean-to, south | v -33.85 to -14.3 | A's | A's |
| Lean-to, north | v **19.35** to 33.85 | A's | A's; south end v 19.4 |

- **The long wall stands free from v 14.35 to 19.35,** u -44.9, from the ground to the eave at 9.67. North of the shelter the box's own wall comes down to the ground.
- **The box's roof is seen whole from the cab,** and its two slopes are no step: one soft bend at u -39.3.

| Road side | Plan, u and v | Roof, h | Wall under it |
|---|---|---|---|
| Lean-to, north | v **19.35** to 33.85 | A's | A's |
| Canopy | u 44.95 to 46.85, v 14.4 to 17.75; 0.10 m thick | 2.96 at the wall, 2.49 outside | at its north end one, v 17.6 to 17.7, to the ground |
| Low roof, north | edge u 42.1; v 9.65 to 14.35 | along v 4.43 to 5.11 | u 41.9 |
| **Low roof, middle** | edge u 41.3, v -4.4 to 3.9; edge **42.3**, v 3.9 to 9.6 | 5.56 - 0.0805 (u - 34.2): 4.99 and 4.91 at the edges | u 40.87; 41.88 |
| Low roof, south | edge u 41.0; v -9.4 to -4.4 | 4.84 - 0.0533 (u - 34.2): 4.48 at the edge | u 40.87 |
| Low roof beside the lean-to | u 34.05 to 45; v -14.3 to -9.4 | along v 5.09 at -14.3 to 4.14 at -9.4 | north v -9.25, from u 40.87 to 45 |
| Lean-to, south | v -33.85 to **-9.35** | A's | A's; north end v -9.3 |
| **Booth** | u 47.3 to 50.2, v -9.35 to -6.5 | 3.13 at u 47.3 to 2.87 at 50.2 | u 49.95, north v -6.65 |
| Link between booth and yard | u 45 to 47.3, v -9.35 to -7.3 | 2.69, level | north v -7.3 |

- **Open to the ground:** u 42.3 to 50 from v -6.5 to 19.35, but for the canopy. The long wall stands free there from v 14.35 to 19.35, at u 44.9. NAIP and the lidar show parked cars, a fence with tanks and switch boxes, v 10 to 18: left out.
- **Red eaves** 0.27 m deep on every edge of these roofs that is in sight, the box's south edge and the slanting east edge of the north roof among them. Booth 0.20 m. The canopy has none: a plain pale edge.
- **Red foot band:** on the road side's northern lean-to and the end wall beside it, to h 0.52 (M, 0.53 to 0.60 on `h13.jpg`), and on the north-west front's end walls as on A (S). Nowhere else on B: film and photo show white to the ground.

**The runway-side roofs of B are greyer than the rest.** Box, strip, low part, shelter and southern lean-to have 0.75, 0.93, 0.83 and 0.78 of the light of the middle roof in the NAIP pictures of 2018, 2020, 2022 and 2024. On A the same parts have 0.95 to 1.11, and so has B's northern lean-to. Build them in `roof_white` at tone **0.83**, about 5 L\* darker.

**Openings of hangar B,** flush cells. Panes of `glass` have their frame in the picture.

| Where | What | Basis |
|---|---|---|
| Runway side, southern lean-to and low part | **Seven** windows 1.05 m wide, h 1.35 to 2.60, middles v -31.5, -27.3, -25.0, -22.8, -20.5, -14.7, -10.7 | M on the film, 0.5 m; h as on A. A truck hides v -19 to -16 |
| Runway side, northern lean-to | **Two** windows 1.05 m wide, h 1.35 to 2.60, middles v 23.4 and 28.3 | The first M on the film, 0.5 m, in four frames; the second F, a fainter and wider mark at the same place in all four |
| Box, under its eave | **Three**, 1.05 m wide, h 4.70 to 5.95, middles v -2.2, 3.1, 7.8 | M, 0.5 m |
| Box, low down | One, h 0.95 to 2.20, middle v 3.1 | M, 0.5 m |
| Box, south wall over the strip | Two, 1.05 m wide: middle u -43.9, h 4.95 to 6.20; u -38.8, h 5.10 to 6.35 | F, two blurred dark fields |
| **Shelter, front** | `dark_gap` at tone 2.0, v -8.5 to -6.2, h 1.85 to the eave; white below it and on both sides | M, 0.5 m; what it is F |
| Road side, northern lean-to | Windows, h 1.40 to 2.65, middles v 22.95, 26.2 and 27.3; one 1.35 m wide, h 1.08 to 2.66, middle 31.4 | M, 0.15 m |
| Low roof, middle | Flat windows, h 1.98 to 2.65: 1.15 m wide at v -3.15 and -1.7; 2.30 wide at v 2.4 and, in the wall at u 41.88, at v 7.8. A door 0.8 m wide, h to 2.3, at v 0: `wall_white` at 0.75 | M, 0.2 m |
| The same, u 41.88 | A double door v 4.75 to 6.35, h to 2.32, `wall_white` at tone 0.20: steel blue in `h13.jpg`, L\* 20 where the windows have 1. Over it a hood v 4.3 to 6.45, 0.5 m out, 0.10 m thick, top 2.65 at the wall and 2.55 outside, `wall_white` | M; how far out S |
| Low roof, south | Flat windows 1.15 m wide, h 1.92 to 2.59, at v -7.95 and -5.4 | M, 0.2 m |
| Road side, southern lean-to | A's two windows at v -27.4 and -25.2 and its red door at -22.1, all measured on B. A shut hatch v -12.6 to -11.6, h 1.70 to 2.50, `wall_white` at 0.50 | M, 0.2 m; bush hides v -20.5 to -14 |
| Booth | East wall, v -8.3, 0.95 m wide; north wall, middle u 48.7, 2.05 wide; both h 1.27 to 2.37 | M, 0.2 m |

- **The shelter is a closed body with a dark field, not a hollow one.** The real one is open under its roof, with something pale and 1.5 to 2 m high in it. The app's sun shines through roofs, so a true hollow would show a lit wall where the film has the darkest spot of the runway side: L\* 32 beside 80.
- A small dark mark under the eave at the box's north end may be a fourth window or a pipe: left out. A's door, canopy and pale field on the northern lean-to are not on B.
- **No number on B.** The film shows a dark square on both ends of its south-east front, where A has its 8, but no picture lets it be read. Nothing stands in its place.

# Museum with Solent

## Ten things that must be right

1. **A bow with swept-out skirts:** round over the middle, then two straight, flatter slopes to low eaves. Not a half circle, not a gable.
2. A long roof light like a small house on the ridge, over the western half only, with a band of windows on both sides.
3. The eastern half is cut off on the south, and a tall dormer stands over that cut.
4. The east end is a separate low white block.
5. The west gable is one pale ribbed sheet with a thin dark edge.
6. **The Solent stands nose toward the tower,** 46.5 degrees off the hangar's line, its tail over the eave.
7. **A deep, narrow hull and a high wing** as wide as the hull is long and a quarter more.
8. **A tall round-topped fin that grows out of the hull in one curve.** It is the highest thing here, 11 m.
9. White above, blue below, with the line between them rising to the nose.
10. **No floats under the wings.** The films of March 2026 show both wings whole and bare, though the type once had them.

## Hangar

All L unless marked. Half the returns lie within 0.04 m of the bow and 0.02 m of the roof light.

| v | -4.6 | -3 | -1 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Bow, h** | 3.27 | 3.68 | 4.22 | 4.75 | 5.12 | 5.60 | 6.09 | 6.45 | 6.78 | 7.02 | 7.21 | 7.35 | 7.42 | **7.47** |

| v | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 24 | 26.6 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Bow, h** | 7.41 | 7.33 | 7.20 | 7.02 | 6.78 | 6.45 | 6.09 | 5.63 | 5.18 | 4.81 | 4.55 | 4.01 | 3.36 |

- Smooth shaded, but for a soft crease at v 1 and v 21, where the skirts begin.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Western half | u -46.1 to 0.9, v -4.6 to 26.6 | the bow | L |
| Eastern half | u 0.9 to 39.7, v 1.2 to 26.6 | the bow, cut upright at v 1.2 | L |
| Step wall | u 0.9, v -4.45 to 1.2 | up to the bow | L, M |
| **Roof light** | u -39.8 to -5.6, v 8.85 to 13.15 | gable, ridge **9.55** at v 11.0, eaves 8.90 | L |
| **Dormer** | u 10.4 to 29.4, v 1.2 to 5.0 | roof **7.43** in front, falling 0.245 per metre inward into the bow | L |
| **East end** | u 39.7 to 48.6, v -4.8 to 26.7 | very low gable along v: ridge **4.60** at u 44.3, falling 0.19 per metre to both sides | L |
| Flue | u -44.6, v 7.45, 0.28 m across, eight sides | from the bow to **8.70**, a cap 0.40 m wide on it; `gable_metal` | M |

- **Walls:** south v -4.45, north 26.5, west gable u -46.1, east 48.5. The roof's edges stand 0.05 to 0.15 m out, as the plans give them. Under the eaves a dark flat line, 0.15 m deep, `trim_dark`.
- **Edge of the west gable:** a flush band 0.17 m deep in `trim_dark` (M, 13 px at three places in M3 with the hangar's camera).
- **Roof:** seams from ridge to eave every **1.05 m** (M, 0.1), in the image. Seven pale roof lights on the northern slope, flush cells 3.2 by 1.8 m, middle v 17.7, u 3.7, 9.3, 14.9, 20.6, 26.4, 31.8 and 37.4 (N, 0.6 m): `roof_metal` at tone 1.12, the fifth and sixth at 0.80.
- **At the step a white wall stands over both skirts,** u 0 to 0.93, with a level top at h 5.32: on the south from v -4.45 to 2.4, on the north from v 19.7 to 26.5 (L; M4 shows the southern one). It was first taken for a duct on the northern slope.

**Openings,** flush cells:

| Wall | What | Basis |
|---|---|---|
| South wall, west part | Small-paned windows, h **1.25 to 2.90**. Three side by side: u -45.53 to -43.96, -43.74 to -42.21, -41.99 to -40.48. Singles 1.4 m wide, middles u -38.8, -35.75, -33.35, -30.6. Three more: u -28.4 to -23.7 | M, 0.2 m |
| South wall, east part | Singles at u -21.0, -18.3, -15.7; three from u -13.6 to -9.0; singles at -6.6, -4.0 and -0.7 | The last two M, 0.5 m; the rest F: the film shows the pattern go on |
| West gable | A window v -2.2 to -0.95, h 1.1 to 2.9; a dark door v 6.4 to 7.5, h to 2.45; a wide window v 3.6 to 5.6, h 1.7 to 2.5; a door v 9.5 to 12.5, h to 2.4 | M, 0.3 m; the last F |
| Dormer front, v 1.2 | A row of dark windows, h 2.7 to 4.0, each 2.0 m wide, 0.4 m apart, u 12.8 to 27.0. Under them four sliding leaves, u 12.5 to 27.5, `gable_metal` at 0.85 with dark joints. White above h 4.4 | Three windows M, 0.7 m; the rest S |
| West of the leaves, v 1.2 | A dark opening u 8.8 to 11.9, h to 4.3, half of it under the dormer; `dark_gap` | M in M4, 0.3 m |
| East of the dormer, and east end | Two windows as in the south wall in each stretch; a door 1.0 by 2.1 m in the east wall, v 8 | S |
| North wall | Plain | S |
| Roof light, both long sides | A band of windows h 7.50 to 8.60, 1.45 m wide every 1.60 m with white posts of 0.15 m; after every three a sheet of `light_teal` 0.65 m wide, one at each corner; both ends in `light_teal` | M in M4, south side; S, north |

- All window panes are one image: four by three small panes with dark bars. Seven in the south wall show grey curtains, `#646766`, over the whole height (M): the first five from the west, which M2 shows with curtains, and the ones at u -18.3 and -4.0 (S). They read L\* 28 in M2, within 4. The roof light's windows have none (M4).
- **Frames and bars under 0.10 m are drawn on that image, not cut as cells:** 0.08 m for a frame, 0.045 m for a bar. The wide posts between three windows are cells of `trim_dark` at tone 0.47, as dark as the frames beside them (M in M2).
- The name boards on gable and dormer, a flagpole, wall lamps: left out.

## Solent

Distances **x** run back from the nose, **b** to the side of the axis, h from the ground. In the hangar's frame the nose is at **u -43.96, v -23.28**, and the axis runs to the tail along **+46.5 degrees** from +u, so a point is u = -43.96 + 0.688 x - 0.725 b, v = -23.28 + 0.725 x + 0.688 b. Length 26.7 m, span 34.5 (L; published 26.72 and 34.38).

**Hull,** a smooth closed skin through these sections, round on top, narrowing upward from the blue line, a V below it:

| x | 0 | 1 | 2 | 3.4 | 4.2 | 6 | 7 | 10 | 11.5 | 13 | 15 | 17 | 19 | 22 | 25 | 26.7 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Top | 3.36 | 4.18 | 4.55 | 4.77 | 5.43 | 5.71 | 5.77 | 5.72 | 5.68 | 5.60 | 5.53 | 5.47 | 5.41 | 5.35 | 5.25 | 5.0 |
| Keel | 2.85 | 1.72 | 1.22 | 0.91 | 0.80 | 0.66 | 0.62 | 0.90 | 0.91 | 0.92 | 0.94 | 0.97 | 1.05 | 2.9 | 3.6 | 4.6 |
| Half width, at the widest | 0.36 | 1.09 | 1.33 | 1.56 | 1.62 | 1.68 | 1.70 | 1.70 | 1.70 | 1.68 | 1.54 | 1.52 | 1.40 | 1.10 | 0.65 | 0.25 |
| Half width at h 4 | | 0.42 | 0.73 | 0.98 | 1.12 | 1.35 | 1.44 | 1.46 | 1.47 | 1.45 | 1.50 | 1.48 | 1.36 | 1.08 | 0.40 | |
| Blue up to | 3.05 | 2.35 | 2.01 | 1.74 | 1.63 | 1.40 | 1.36 | 1.65 | 1.81 | 1.81 | 1.74 | 1.61 | ends at 20.5 | | | |

- Top and half width L. **Keel M in M2 and M4, 0.15 m:** lowest at 0.59 just before the step, which stands at x 9.5 and rises 0.31 m. Behind x 20.5 the bottom ends and the stern rises steeply. The published height of 10.45 m over that keel gives the fin's 11.04.
- What the lidar has as the lowest returns is the edge of the bottom, not the keel. The blue line runs on that edge: L to x 7, M behind it, 0.2 m.
- **The hull is widest at the blue line, 3.4 m, and narrowing upward; 2.9 m at h 4 under the wing.**
- **Windscreen:** x 3.5 to 4.9, from h 4.75 to 5.35, wrapped round on both sides: eight dark panes, a bar on the axis; the rise runs from x 3.5 to 4.1 (L). Pale bars 0.04 m wide (M, 2.5 to 3.8 px in M2), drawn on the image; a level bar parts the two outer panes on each side at 0.78 of their height (M in M2 and M4).
- **Windows,** flush dark cells with round corners in the image. Lower row, h 2.72, 0.60 by 0.38 m: x 3.9, 4.7, 6.1, 6.9; h 2.88, 0.26 by 0.46 m: x 8.7; h 2.80, 0.42 by 0.40 m: x 10.4, 11.3; h 3.27, 0.30 by 0.50 m: x 13.1, 14.1, 14.6, 15.1, 15.6. Upper row, h 4.80, 0.40 by 0.36 m: x 5.9, 17.1, 17.8, 19.2, 19.9. A narrow upright one at x 1.95, h 3.32, 0.16 by 0.45 m (M in M2, starboard). Both sides alike (M on the port side, 0.3 m).
- **A dark opening on top of the nose,** x 0.40 to 0.82, h 3.71 to 4.07, 0.56 m wide on the axis (M in M2).

**Wing:**

| b | 1.6 | 5.8 | 8.5 | 10 | 12 | 14 | 15.5 | 16.5 | 17.25 |
|---|---|---|---|---|---|---|---|---|---|
| Front edge, x | 7.7 | 8.1 | 8.5 | 8.8 | 9.0 | 9.3 | 9.7 | 10.1 | 11.2 |
| Rear edge, x | 13.6 | 13.6 | 13.35 | 13.3 | 13.05 | 12.9 | 12.6 | 12.2 | 11.2 |
| Highest point, h | 5.44 | 5.46 | 5.47 | 5.48 | 5.50 | 5.52 | 5.51 | 5.50 | 5.40 |
| Rear edge, h | 4.10 | 4.28 | 4.45 | 4.60 | 4.75 | 4.85 | 4.98 | 5.10 | 5.40 |
| Thickest, m | 1.05 | 0.95 | 0.85 | 0.80 | 0.68 | 0.55 | 0.45 | 0.35 | 0.05 |

- Outline and upper side L, both wings within 0.1 m; thickness F. The highest point lies a quarter of the way back. The tips are round in plan.
- **Four engines** at |b| 4.1 and 8.1 (L): round bodies, dark front 1.24 m across, body 1.50; an air scoop on each, 0.36 m wide, top h 6.15 (M in M2); middle h 5.30 (M in M2 and M4), front at x 6.1, **the outer ones 0.45 m farther back** (L, and M in all three photos), running into the wing at x 10.5. Their front ring is dark for 0.35 m, with a dark disc 0.25 m inside.
- **Propellers:** hub at x 5.75, h 5.30, the outer ones 0.45 m farther back; four blades each, 1.70 m from hub to tip (M in M2, six pairs of opposite tips, 1.66 to 1.81), 0.28 m wide, 0.06 m thick. Tip: 0.12 m blue, then 0.15 m red (M). The starboard outer one stands with a blade upright, the inner ones are turned by 20 degrees and the port outer one by 35 (M).
- **Tail wing:** b to 6.6; front edge x 22.5 at the hull, 23.3 at b 4.5, 23.9 at 6.5; rear edge 25.55, 25.3 and 24.9; h 4.95 rising to 5.27; 0.30 m thick at the root (L; thickness F).
- **Fin** on the axis: front edge through x, h 18.5, 5.5; 20.7, 6.0; 22.0, 6.7; 22.8, 7.5; 23.4, 9.2; 23.9, 10.6; top **11.04** at 24.5; rear edge x, h 25.35, 10.8; 25.75, 10.5; 26.1, 9.3; 26.4, 6.5; 26.55, 5.0 (front L, rear M in M3). 0.35 m thick at the foot, 0.15 at the top.
- **The tail clears the roof** by 0.6 m or more. It floats over the eave and touches nothing.
- **Gear:** a pale strut 0.25 m thick on each side from the wing root, x 8.2, b 1.70, h 4.75, to a pair of wheels at x 7.1, |b| 1.9, 0.70 m from middle to middle, 1.0 m across, 0.35 m wide each (M in M2 and M4 together); a small pair 0.5 m across under a strut at x 18.5 (M, F). They hold the hull: nothing floats free.
- Left out: aerials, flags, stairs, exhausts, name, arrow, registration, panel lines.

# Materials

All opaque and single-sided, metallic 0. "Sun" and "shade" are L\* on the app's screen at 13:00, worked out with the guide's 0.58 for sun and 0.185 for shade through the tone curve. At this airport the same white paint measured 70 and the same roof 60 to 65. Judge colour in the app only, and change only the base that misses.

**Twin hangars: eight on B, nine on A, which has `badge` besides ("The number on hangar A")**

| Material | Used on | Base | Rough | Sun | Shade |
|---|---|---|---|---|---|
| `wall_white`, ribbed | All walls, white doors; B's double door at 0.20 | `#D8D9D7` | 0.55 | 60 to 73 | 30 to 42; double door 7 to 13 |
| `roof_white` | Vaults, roofs, wedges; hoods at 0.62 | `#D9DAD8` | 0.90 | 60 to 72, never over 80; hoods 48 to 60 | |
| `trim_red` | Red lines, foot band at 0.80, road-side door | `#B15A5C` | 0.60 | **26 to 38, C\* 30 to 45** | 9 to 18 |
| `door_red` | The red doors, one on A and two on B | the same | 0.60 | the same | the same |
| `glass` | Windows | `#161C20`, frames `#8F9498` | 0.15 | 4 to 25 | |
| `dark_gap` | Louvres, small door, B's shelter | `#3A3C3E` | 0.90 | under 12; shelter 14 to 24 | |
| `plant_grey` | Lamp boxes | `#B9BDBF` | 0.65 | 50 to 60 | |
| `lamp_lens` | Lenses | `#D9DAD8` | 0.40 | | |

**Museum with Solent: eleven**

| Material | Used on | Base | Rough | Sun | Shade |
|---|---|---|---|---|---|
| `gable_metal`, ribbed | Walls of the hangar | `#C6C7C6` | 0.55 | 52 to 64 | 24 to 34 |
| `roof_metal` | Bow, dormer roof, roof light's roof | `#ACABA6` | 0.88 | 50 to 60, and **8 to 14 under** the twins' roofs | |
| `roof_white` | East end, wall at the step, dormer front, posts of the roof light | `#CECFCD` | 0.90 | 60 to 72, its south walls at most 66 | |
| `light_teal` | Sheets and both ends of the roof light | `#87A1AA` | 0.75 | 40 to 54, C\* at most 20 | |
| `trim_dark` | Gable edge, eave line, joints | `#6B7274` | 0.75 | 26 to 36 | |
| `glass` | All windows, windscreen | `#161C20`, bars `#4A4E50` | 0.15 | 4 to 25 | |
| `solent_white` | Hull, wings, blades, struts | `#CFD0CE` | **0.88** | 62 to 74, never over 80 | 30 to 42 |
| `solent_blue` | Hull bottom, blade tips | `#5D7FA4` | 0.60 | 28 to 38, C\* at most 31 | 12 to 22 |
| `tip_red` | Blade bands | `#9C5853` | 0.60 | 26 to 36 | |
| `engine_dark` | Engine fronts, tyres | `#2D3034` | 0.85 | under 10 | |
| `dark_gap` | Doors | `#363839` | 0.90 | under 10 | |

- **Six of the museum's paints were darkened once, from the app's readings.** The first ones came out at L\* 63 on the roof, 70 on the white south walls beside the OSM walls' 58, 82 on the Solent, 37 on the red bands and 11 on the darks.
- **Reflection is 1, but 0.3 on `glass`, both darks and the hangar's two reds:** at 1 a red face seen edge-on came out paler than the shaded wall. For glass, seen along a wall at 1 the panes mirror the sky. `GLASS_FACTOR` in `scripts/scenery/ksjc/terminal_a.py` shows how, with the reflection's colour made up by the tint.
- **No tone over 1 in the file.** Where this brief asks for 1.12, 1.3 or 2.0 of a paint, give that part a lighter base in the image and tone the rest down.
- Contact darkening as in the guide's section 8 on every wall that meets the ground; none on glass and none on the Solent but its wheels.

| Where the colours come from | Reading |
|---|---|
| Red door | In sun `#A43C43`, L\* 40, C\* 47, beside white wall at 98 (2017). In the hazy film 0.20 of the light of the wall beside it. The base is worked back so that it stands as far under the app's white, L\* 70 |
| Red trim | L\* 18 in shade beside wall at 49; the same paint as the door |
| **The red is the darkest and strongest edge, and never paler than the shaded wall** | Read in all three photos. At other airports edges came out paler than the wall; not here |
| White doors against walls | In sun equal. In shade 0.80 of the arch, which is the hood's shadow |
| Hood's top | 0.56 of the light of the vault behind it (2017) |
| Vaults | NAIP 2018 to 2022: L\* 82 to 88, C\* 1 to 3 |
| Museum roof | 0.74 to 0.80 of the light of the twins' roofs in the same NAIP pictures of 2020 and 2022 |
| Museum's west gable | `#C3C6C6` (March 2026) |
| East end; Solent from above | As light as the twins' roofs, NAIP, all four years |
| Hull bottom | `#1A4C70`, L\* 31, C\* 26 (March 2026) |

- **Trap: the sign's red is not the trim's red in a small picture.** Read a line of 0.4 m only where it is over 5 pixels wide; at 3 pixels sky and wall mix in, and it reads L\* 42 with C\* 19.
- Before trusting a bar's width or a trim's tone, measure it in photo and model with the same camera, column by column.
- Weathering: soft tone differences of 2 L\* at most from sheet to sheet. The rust specks on B's vault at the east corner and the dark line along the crown of its south one, which NAIP shows, are left out: the look guide allows no rust and no hard-edged stain.

## Images

All drawn by the script; record that as the source.

| GLB | Images, 512 px | On them |
|---|---|---|
| Hangar | 4 | Ribs, relief: 16 upright ribs in 4.88 m, strength 0.18 (0.25 at most); ribs, colour, walls only: the groove at 0.84 of the crest, on the sheets; sheets, colour, roofs only: 0.98 m wide, 1.5 L\* apart; window with its frame |
| Museum | 4 | Ribs, relief: 16 ribs in 1.22 m, strength 0.40; the same ribs in the walls' colour, the groove at 0.84 of the crest; roof seams, colour: 4 seams in 4.20 m, 0.03 m wide at 0.92; one sheet with every window of the museum and the Solent, since one material reads one image |

- **Hangar A has a fifth image, the number.** Its other four stay byte for byte as they landed.
- **Hangar B has four.** Its window image holds, in the quarter where A has the tall window that B lacks, a flat one of 1.15 by 0.67 m: one dark pane with an upright bar in the middle and the same frame. A window 2.30 m wide is two of them side by side.
- Sixteen ribs halve evenly down to flat, and at 4 pixels a metre from the cab they must be flat. If stripes crawl there, weaken the relief, never the count.
- Tangents on the two ribbed materials alone. `door_red` has no relief: the photos show flat sheet.

# Night

**No night view of any of these buildings was found.** All levels are S and are shown to the owner.

| Part | Level |
|---|---|
| Eighteen lamps over the north-west doors | `lamp_lens`, cool, **0.35: (0.29, 0.31, 0.35)** |
| Everything else: windows, doors, museum, Solent | **0** |

- **Beside the finished buildings:** Terminal 1's lit bands measure L\* 49 to 56, its brightest OSM neighbours 62, and the maintenance hangar is wholly dark. These lamps are under 2 pixels wide at 300 m and the cab never sees them, so from the cab the North Field stays as dark as the maintenance hangar.
- No obstruction light: the FAA obstacle file has no record for either hangar or the museum.
- No pool of light on wall or ground. By day nothing glows.
- Expected with darkening on: white walls L\* 11 to 17, roofs under 18, red 3 to 8 with C\* under 20. **A white wall seen from the cab stays under C\* 7.** With darkening off about 31 to 36, as at the maintenance hangar.

# OpenStreetMap and the manifest

| Id | `replaces` | `position` |
|---|---|---|
| `north-field-hangar-a` | `way/244726085` | 37.735334, -122.216664, height 0, rotation 56.8 |
| `north-field-hangar-b` | `way/244726086` | 37.734110, -122.215655, height 0, rotation 56.8 |
| `aviation-museum` | `way/96757032` | 37.733177, -122.212173, height 0, rotation 69.9 |

- **The app draws all three today** as flat grey blocks about 3 m high, flattening on and off (D). Both twins are drawn 5 m short on the road side and 2 m short at the north-west front, where the satellite picture's white roof shows as a strip. The model covers both.
- **Nothing else is hidden.** These stay: way/244726084, the hangar west of A; way/468796762, a small building 80 m from A at the road; way/468788404 and way/468788439, the sheds before the museum; way/468788389. The museum's ground, way/1293222528, is no building.
- **The satellite picture shows the museum's other aircraft flat on the ground,** with their shadows, and the Solent under the model, where it fits. Accepted; report it with a still.

**Version:** main holds **1.3.0** since the twin hangars landed, and it is not published. The museum and the two hangars of their own share that number as long as nothing was published between. If 1.3.0 is public by then, or the manifest you land on holds a higher number that is, raise the middle number by one. `install` never lowers a version, so give the script the new one. See [scenery publishing](../../scenery-publishing.md).

Every other entry, the GLBs beside them, `cameraPosition` and `card.webp` stay byte for byte. In the two hangars' entries only `modelFile` changes.

# Building

**Hangars:** `north_field_hangar.py` stays one script. It builds, measures, renders and installs A and B in one run. What differs goes into one record per hangar: annexes, cells, red openings, louvres, canopy, badges, places left to gate 3. No function asks for a hangar's name.

**On hangar A nothing moves.** Beside the landed file each triangle outside the four end walls is the same, in place, normal, picture coordinates, tone and material, and so are the four images.

**Start from** `common/shell.py`: `profile` for vaults, bow, folds and hoods, `block` with heights as functions for the lean-tos, `wall` for flush cells. `prism` and `pillar` in `common/mesh.py` serve engines, wheels and flue; the hull is a stack of rings, as `stack` in `scripts/scenery/koak/tower.py` does it. `common/` stays unchanged; a missing helper goes into the building's script.

## Traps to expect

- **Mirroring turns faces inside out.** Mirror the points and turn the order of the corners. Annexes, red doors, louvres and windows are not mirrored, on neither hangar.
- **`Annex` knows one wall and one edge.** It takes the wall from `ANNEX_WALL` and the eave from `ANNEX_EDGE`. B's roofs have five edges, so each strip needs its own two. Where two roofs meet at u 45 at different heights, build two shapes and let the inner one end 0.02 m inside the lean-to, since at 0.10 m it hides a level strip of the lean-to's roof: one section cannot hold an upright step.
- **Two shapes that share a whole edge fail the check for open edges.** Large and small vaults, hoods and lean-tos all meet in edges: let one end 0.03 m inside the other.
- **The rim is 0.05 m proud on a wall 0.65 m behind the hood's inner edge.** Its feet end inside the hood.
- **Leaf steps of 0.21 m** are 0.8 of a pixel at 15 degrees from the cab. If they crawl, bring the step's tone closer to the leaf, never leave the step out.
- **The wing passes through the hull, the engines through the wing.** Let each end inside on a slant; no two level faces within 0.02 m.
- **Propeller blades 0.06 m thick may flicker beyond 300 m.** They are exempt there like whips.
- **The Solent's tail lies over the hangar's roof.** `flicker` and `hidden_levels` see two shapes above each other: 0.6 m apart is right.
- **`hidden_levels` looks 0.6 m behind a wall only.** Gate 3 below does the rest.

## Budget

| GLB | Triangles, aim; limit | MB, aim; limit | Materials | Images |
|---|---|---|---|---|
| Hangar A | 5,900; 40,000 | 0.5; 2 | 9 | 5 |
| Hangar B | 6,500; 40,000 | 0.5; 2 | 8 | 4 |
| Museum with Solent | 9,000, of them the Solent 5,500; 40,000 | 0.8; 2 | 11 | 4 |

# Stills

Cameras in u, v, h of the building named. **Solved** ones go into `views.photo`: yaw anticlockwise from +u, roll as that function takes it. Where a **shift** is given, add `"shift"` to the dictionary that `photo` returns: that picture was cropped or straightened, and without it the camera misses by 10 to 25 pixels.

The pictures lie in `X:/dev/towercab-3d.wt/_kept/koak-578/dossier`. Nothing of them is committed.

**Twin hangar**

| Still | Camera | Compare with; error near and far |
|---|---|---|
| **T1. From the cab, day, dusk, night** | A: eye -1350.0, -1220.3, 70.28, aimed at 0, 0, 6, 60 and 15 wide; B: eye -1350.1, -1057.9, 70.24, aimed at 0, 0, 6, 15 wide; **both: A's eye, aimed at 0, -81, 6, 15 wide** | The ten things. **The main view** |
| **T2. Both from the taxiway** | Solved: A: eye -444.1, -462.3, 1.2; B: eye -444.1, -299.9, 1.2. Yaw 13.56, pitch 6.67, roll 1.83; focal 2046; 3840 by 2160; crop 280, 1180, 1420, 1340 | [FAA film](https://www.youtube.com/watch?v=cj-ifgjw68w), `vids/faan2.mp4` at 3.8 s. B, near: foot of the south corner 1154, 1299: 4 px; far end 1377, 1269: 1. A, near: 541, 1237: 2; far: north-west top 308, 1233: 5; red door's edges 560 and 691: 3 and 2. 3.4 to 4.3 px a metre |
| **T3. South-east front** | Solved, A: eye 86.28, -146.54, 3.37; yaw 119.77, pitch 4.07, roll 0.06; focal 1458.1; 1200 by 800; crop 0, 350, 1000, 560 | `mur/h14.jpg`, 8 October 2017. Near end, hood 903, 421: 3 px; far end, hood 39, 446: 1, foot 39, 529: 4. Arches, 15 points: 3 at most. **The two badges:** middles within 0.12 m |
| **T4. North-west front and road side** | Solved, A: eye 74.03, 72.83, 1.62; yaw -126.79, pitch 0.70, roll 1.20; focal 958.4; 1200 by 800; shift 0.1152, 0.1368 | `mur/h16.jpg`. Far ends: hood 1170, 514 and 31, 488: 1 px each. **Near corner: 7 px at the hood 395, 401, 9 at its foot 400, 607:** the photo was straightened by hand. Trust the far two thirds. The near badge there is 0.1 m larger than built |
| **T5. Road side of B** | Solved, B: eye 109.09, 33.78, 2.53; yaw -151.50, pitch 5.78, roll 0.11; focal 1102.0; 1200 by 800; shift 0.0786, 0.0059 | `mur/h13.jpg`. Near end, hood 1139, 363: 4 px, 1103, 352: 5; far end 84, 422: 1. **The whole road side of B:** yard, booth, canopy, windows, all within 0.2 m |
| T6. Same field | A: bearing 192, 300 m, h 5 and 40, 25 wide; bearing 195, 1 km, h 40, 15 wide; bearing 207, 3 km, h 40, 15 wide, as a silhouette (on bearing 195 the control tower stands before it); aimed at 0, 0, 6; each again 0.5 m aside | Humps, red lines, no dash, no crawl |
| T7. Close | A: eye -95, -20, 3, aimed at -48, 2, 5; eye -22, -78, 3, aimed at -15, -35, 6; eye -20, 80, 3, aimed at -10, 35, 6; 60 wide. **Badge:** eye 47, -60, 4, aimed at 47, -35, 7; 40 wide. **B:** eye -95, -30, 3, aimed at -46, 0, 4; eye -75, -40, 14, aimed at -45, -6, 5; eye 72, 12, 12, aimed at 44, 2, 3; 60 wide | Folds, leaf steps, hood, lamps, the 8's shape; B's box, shelter and bare wall, B's yard. The four new ones were not tried in the app |
| T8. From the air | A and B: eye -120, -120, 90, aimed at 0, 0, 5, 60 wide; straight down, 130 m wide | NAIP 2020 and 2022: the H of humps, wedges hardly seen, B's greyer runway side |

**Museum**

| Still | Camera | Compare with; error near and far |
|---|---|---|
| **M1. From the cab, day, dusk, night** | Eye -1327.6, -1133.9, 70.11, aimed at -20, 0, 4, 60, 15 and 6 wide | **The main view.** Bow, stripe of the roof light, white cross with its fin |
| **M2. Gable, south wall, Solent's nose** | Solved: eye -59.27, -34.61, 1.04; yaw 55.53, pitch -9.73, roll -3.02; focal 1722; 1920 by 1080; shift 0.0755, 0.2089 | `fr/mu_20.jpg`, 15 March 2026, [film](https://www.youtube.com/watch?v=uwgElOkyo2Q) at 20 s. Hangar's near corner 457, 545 and 470, 725: 2 and 4 px; hubs 713, 328; 1008, 308; 1655, 255: 6, 1, 1; far: roof light 420, 348: 3, tail wing's tip 938, 461: 2. Gable: 12 px at 330, 472, where bushes and the wing cover it |
| M2, for the Solent | Solved again: eye -55.88, -30.34, 1.47; yaw 47.88, pitch -9.11, roll -3.87; focal 1421.7; shift -0.0399, 0.1512 | The same frame. Wing tip, tail wing, fin, wheels: 6 px at most; hubs 9; blade tips 25; gable 12 |
| **M3. West gable and fin** | Solved: eye -76.43, 7.63, 0.17; yaw -22.28, pitch 25.59, roll -3.95; focal 2082; 1920 by 1080; shift 0.0573, -0.2318 | `fr/mus2603_118.jpg`. Gable's edge, 8 points: 4 px at most; fin's top 610, 612: 1; far: nose 1775, 858: 2, hubs 1 and 3. The parked aircraft before it is not built |
| M3, for the wing | Solved again: eye -65.44, 6.31, 2.46; yaw -23.05, pitch 29.43, roll -4.88; focal 1454.2; shift 0.1244, -0.2031 | The same frame. Wing tip 4 px, where the first camera misses it by 75; fin and nose 13, hubs 12; the gable's openings 75, so judge those with the first one |
| M4. Port side | Solved again: eye -33.13, -31.39, 1.65; yaw 80.42, pitch -7.47, roll -4.75; focal 858.2; 1920 by 1080; shift -0.0028, 0.1149 | `fr/mu_70.jpg`. Far: roof light's **near eave** 1352, 472, dormer 1785, 449, step corner 1737, 537, tail wing 1217, 490: 5 px at most. Near: the hull's windows, hubs and wheels lie 30 to 45 px to the left, about 0.3 m. For windows, engines and the clean wing |
| M5. Close | Eye 8, -32, 3, aimed at 18, 1, 4; eye 85, -35, 12, aimed at 30, 10, 3; 60 wide | Dormer, step wall, east end |
| M6. From the air | Eye -95, -75, 50, aimed at -15, 0, 3, 60 wide; straight down, 110 m wide | NAIP 2024: roof lights, white end, cross |
| M7. Same field | Bearing 209, 300 m, h 40, 25 wide; again 0.5 m aside; 3 km as a silhouette | From h 5 the sheds hide everything |

- **Light:** day is 13:00, sun on bearing 185 to 195, 28 to 45 up. T2 has a low sun on the runway side, from about bearing 240 (F). T3 has sun on the front, T4 and T5 have it behind the building. Dusk is bearing 255 at 6 degrees. Night has no sun.
- **Tried in the app for this brief (D):** the cab views, T2, T3, T5 to T8 but the third close one, and M2 to M7. None stands in a building or under the ground. **T4 stands beside way/468796762, which covers the left third of it in the app:** judge T4 in Blender, and take the north-west front in the app from T7's third camera.
- **T2 judges B's** box, shelter, windows, single louvre and two red doors. Along its runway side the film is up to 2 px wider than the camera gives, and at the northern lean-to it lies 3 to 4 px farther left.
- Begin each stills plan with a view that is thrown away.
- **For the owner, from the app:** T1 and M1 by day, dusk and night, darkening on and off; T2, T3, M2 and M3 beside the photo; T8 and M6.
- **For the owner on TC3D-742, four pictures:** T2 beside the film, both hangars; T3 of A beside `h14.jpg`, with its two badges; T5 of B beside `h13.jpg`; T1 with both hangars at 15 degrees, by day.

# Gates: the build fails without them

On each GLB read back from disk, beside `measure.standard`, `flicker` and `hidden_levels`. "Near" is within 0.05 m for L, 0.15 for M, as built for F and S. If a gate disagrees with a table above, the table wins: report it and correct the gate.

**Both**

1. The budgets above; largest side 512 px. Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1, faces within 0.02 m in one plane: 0 of each.
2. No writing: no image holds a letter, a number or a badge. **One exception:** the image `badge` of hangar A, read by the material `badge` alone. B has neither. All other images pass the test for a plain pattern as before.
3. **No upward face within 6 m behind the wall or roof that hides its edge** has an angle to the cab's line of sight, flattening on or off, above 0 and under d / (2 f b), with f 1663 and 7292. For each hangar its own cab place counts, flattening on and off. What is left is listed with its place, and only what a still has cleared stays.
4. Glow: `lamp_lens` alone, 18 lenses on each hangar, none at v negative. No `obstruction_light`.
5. After all KOAK scripts install, in any order: the entries that were there, unchanged, and the three new ones; the two hangars each name their own file, `north-field-hangar.glb` is gone and nothing names it; the version as under "Version"; `check_scenery.py --strict scenery/KOAK` passes; the other GLBs are byte for byte the same.

**Hangars.** Run on each file. A gate without a letter is the same for both.

- **H1.** Extent: u -50.2 to 50.9 on A (the canopy), to 50.2 on B; v -35.55 to 35.8 (the lamps), h -5.0 to 15.28.
- **H2.** Rays down at |u|, |v|: 25, 24: 15.28; 10, 24 and 40, 24: 12.40; 24.85, 0: 12.26; 32, 0: 10.88; 0, 0: 9.72; 10, 5: 8.91; 0, 25: 9.72; 47, 35: 10.08; all in the four or two mirrored places.
- **H3, A.** Annexes: -48, ±24: 4.66; -42, 0: 4.16; -42, ±2.2: 3.79; -42, ±6.3: 5.63; -42, ±9.6: 4.46; 38, 0: 5.16; 46, 9: 4.56; 47, 25: 4.74. At 46, 0 and 47, 17 nothing over the ground.
- **H3, B.** Runway side: -48, ±24: 4.66; -47, -12: 4.56; -47.5, -7: 3.97; -40, -12: 4.58; -40, -7.5: 4.75; -44, 4: 6.71; -41, 4: 6.95; -36, 4 and 12: 7.49. Road side: 47, 25, -20 and -12: 4.74; 40, -12: 4.64; 38, -7: 4.64; 38, 2: 5.25; 41.8, 7: 4.95; 38, 12: 4.77; 48.7, -8: 3.00; 46, -8.3: 2.69; 46, 16: 2.71.
- **H3, B, open ground:** nothing at -47, -2; -47, 10; -47, 17; 47, 0; 47, 10; 48.5, 16. Level rays at h 3 from u -60 at v 1 and 17 meet the wall at u -44.87 and -44.9, and from u 60 at v 16 and h 5 at 44.9, each within 0.05.
- **H4. Leaves:** level rays toward the front at h 4 through the eight middles of each opening meet the eight depths of the table within 0.03; `door_red` at v negative and u negative on both and at v negative and u positive on B, `wall_white` in the others. At |u| 2 and 47 they meet the wall at 35.43.
- **H5. Hood:** at |v| 34.0 and 35.4, u 0: 10.40 and 9.95. Fascia `trim_red` at h 9.63 over the openings, wall at h 9.63 over |u| 2 and 47.
- **H6. Arcs:** on each large vault the skin at 24 places lies within 0.02 m of the arc. The rim is 0.40 m deep over the hoods and 0.24 m on the inner arches, within 0.03.
- **H7.** Counts on both: 32 leaves, 18 lamps, 3 wedges at the lean-tos, 2 behind the hoods. A: 2 louvres, 18 windows with the one over the door. B: 1 louvre, at u negative, and **29 windows:** 7, 4, 2 and 2 on the runway side; 4 and 2 in the road side's lean-tos, 6 flat ones, 2 in the booth. A pair side by side counts as one.
- **H8, A. Foot band:** level rays at h 0.3. `trim_red` from u 60 toward -u at v 25.0 and 34.5, and from v 60 toward -v at |u| 47. `wall_white` from u -60 toward +u at v -34.5, -24, 0, 24 and 34.5, from v -60 toward +v at |u| 47, and from u 60 toward -u at v -30, -10 and 10.
- **H8, B.** `trim_red` at the same places as on A. `wall_white` from u -60 at v -34.5, -24, -12, -7, 5, 17, 24 and 34.5, from v -60 at |u| 47, and from u 60 at v -30, -12, -8, -5, 2.4, 8 and 12.
- **H9. Door steps:** the 32 upright faces of leaf steps and jambs, and no other face, are lit as the front they stand in.
- **H10. Badges:** on A four pieces of `badge`, each 1.83 m wide and high within 0.01, middles at |u| 47.35, h 7.90 on |v| 35.43 within 0.02, none on B. On each, the picture where a level ray meets it is white at the middle, 0.60 over and under it and 0.42 beside each hole's middle, and red in both holes' middles, 0.2975 over and under, and at 0.80 to the side.
- **H11. A against the landed file:** triangles outside the end walls equal, one by one, and four images equal byte for byte. Write the count of both into the measures.
- **H12, B. Grey roofs:** tone 0.83 on every upward face of the box, strip, low part, shelter and southern lean-to of the runway side, 1 on the northern one.

**Museum**

- **S1.** Extent without the Solent and the flue: u -46.1 to 48.6, v -4.8 to 26.7, h -5.0 to 9.55. With it u -48.9, v -27.3 and h 11.04.
- **S2.** Rays down at u -43 and v -3, 2, 5, 11, 16, 20, 24: the bow's table within 0.05; at u 20, v 16: 6.78; at u -20, v 11 and 9: 9.55 and 8.95; at u 20, v 2 and 4: 7.23 and 6.74; at u 44.3 and 47, v 10: 4.60 and 4.09; at u 5, v -2 nothing.
- **S3. Solent:** rays down at x, b: 6, 0: 5.75; 9.5, ±3: 5.44; 11, ±12: 5.35 within 0.15; 24.5, 0: 11.04; 24.3, ±5: 5.20 within 0.1. Wing tips at u, v -48.8, -3.3 and -23.8, -27.0 within 0.2.
- **S4.** A level ray across the axis at x 14, h 4 finds the hull 2.93 m wide; at x 5, h 3.2 it finds 2.85, both within 0.15.
- **S5.** Counts: 4 engines, 16 blades, 2 main legs, 7 roof lights, 0 floats. Pieces that touch nothing: none.
- **S6.** The tail's lowest point over the roof is 0.6 m or more above it.
- **S7.** The hull is `solent_blue` at x 5, h 1.2 and `solent_white` at x 5, h 2.2.

**Proved by breaking, in one run for each GLB:**

| Break | Fails |
|---|---|
| Windows of the hangar that give light | Gate 4 |
| All leaves in one plane | H4 |
| **The 8 left out of its picture** | H10 |
| **B with A's folded roof in place of the box** | H3, B |
| **B's eastern door left white** | H4, B |
| **B with a badge** | Gate 2 and H10 |
| Large vaults as half ellipses of the same crown | H6 |
| Wedges left out | Gate 3 |
| Yards roofed over | H3 |
| Foot band on the runway side | H8 |
| Door steps lit from their own side | H9 |
| Skirts of the bow made one straight slope from v 5 to the eave | S2 |
| Solent turned to 0 degrees | S3 |
| Two floats hung under the wings | S5 |

# Stages

Four runs of at most 100 calls each. The two scripts share no file but the manifest and `docs/modelling/koak.md`, so runs 1 and 3 may go side by side, each in its own tree. The second to land takes main's manifest and runs its own install on it.

| Run | Build | Judged on |
|---|---|---|
| **1. Hangar, shape** (landed) | Every mass, red line, leaf, wedge, annex, window cell and lamp, in plain greys and red | T1 to T8 in Blender; gates 1 to 3, H1 to H7 |
| **2. Hangar, look and app** (landed) | Images, colours, tones, night; both entries installed; lessons | All its stills; all its gates and breaks; "In the app" |
| **3. Museum and Solent, shape** | Hangar with openings, then the Solent, in plain greys | M1 to M7 in Blender; gates 1 to 3, S1 to S7 |
| **4. Museum, look and app** | Images, colours; installed; lessons; the whole North Field looked at | All its stills; all its gates and breaks; "In the app" |
| **5. TC3D-742: B of its own, the 8 on A** | One run of at most 100 calls. First split the script into two records and prove H11 with no badge in place. Then the badge on A; B's annexes, doors, louvre, cells and grey roofs; both files installed, the shared one gone; `docs/modelling/koak.md` | T1 to T3, T5, T7, T8; all gates; the four new breaks, two at least with the full gates of both files; "In the app" for both hangars |

A run that reaches 80 calls with a part still open reports and stops there. Run 5 may stop between the badge and B's annexes, with nothing installed.

# In the app

Gates, after runs 2, 4 and 5:

1. **Ground at the origins** within 0.12 m of the bold figures, flattening on and off, read from the cab at 15 degrees. A larger miss is reported before any height is changed.
2. **Order:** the cab at 60 and 15 degrees at 13:00, with the sun under 10 degrees, at dusk, at night with darkening off and on; then 3 km, 1 km, 300 m and close; then straight down with the models off and on; then flattening off, cab and one close view.
3. **No line, dash or crawl** through hoods, end walls, vaults, bow and dormer, from the cab at 60 and 15 degrees and from T6 and M7, two stills 0.5 m apart, flattening on and off.
4. Sun: the ranges under "Materials". White walls at most 8 L\* over the lightest OSM wall facing the same way. No level surface over L\* 80 at any hour: **vaults and wings in low sun first.**
5. **Badges:** from the cab at 15 and 60 degrees, two stills 0.5 m apart with the tower hidden, flattening on and off, both south-east badges show in each still, their darkest pixel 6 L\* or more under the wall. At 15 degrees 95 percent of their pixels change by under 6 L\*. From T3's place red and white meet their targets, and no pale or dark line runs round the square.
6. The red door is found from the cab at 15 degrees, and at 60 degrees the outline comes first.
7. Ground line all round: no gap, nothing floating, no pale picture inside a yard or beside the north-west fronts.
8. None of the three OSM outlines shows; every neighbour named above stands.
9. Night: from the cab nothing here glows; walls under C\* 7. The 18 lamps show from the north-west alone, each no brighter than a lit OSM window.
10. The tower's own view from the cab passes again, since the airport is published as one.

**Calibrations,** measured once and written into `docs/modelling/koak.md`, no gate afterward. A paint outside its range is changed once, measured again, and stands:

- L\* and C\* of every paint in sun and shade, in one load of the app.
- Distance from the lidar's returns to the nearest face, by part: half within 0.05 m on every roof (`lidar/nf_2021.npz`; frames in `py/nfc.py`, the hangars' v 0.27 m less).
- The largest miss in T2 to T5 and M2 to M4 at the points given, at both ends.
- Triangles by part, GLB sizes, build times.

# Chosen here

| Item | Build |
|---|---|
| Three GLBs, museum and Solent in one | The drawn ground allows it |
| Origin of the hangars moved by 0.27 m | The roof is then symmetric |
| Hangars A and B from one script, one GLB each | They share all but annexes, openings, louvres, one door's paint and the number |
| **Four badges on A,** not only the two of the south-east front | `h16.jpg` shows the same 8 on both ends of the north-west front |
| Badge as a picture on a flush cell, in the trim's red | Strokes cut as geometry crawl from the cab; both photos allow one paint |
| The 8's corners | Radius 0.40 outside, 0.18 in the holes, drawn after `h16.jpg` |
| B's number | None. The film shows that B has badges, too small to read |
| **B's shelter** | A closed body with a dark field over a white foot. The film shows a dark opening; that it is an open shelter is F |
| B's north-west front | A's: white doors, small door, eighteen lamps, red foot. No photo shows it |
| Heights of the windows on B's southern lean-to | A's, since the film is 0.2 to 0.3 m unsure there; it has them about 0.2 m lower |
| B's grey runway-side roofs | Tone 0.83, the mean of four NAIP pictures from 0.75 to 0.93 |
| Shelter's roof falls 0.0763 per metre, not 0.0684 | It then faces away from the cab |
| B's hood over the double door | 0.5 m out |
| Wall under B's canopy | `wall_white`; the photo has it tan, seen from the road alone |
| All doors shut | They move; photos of 2017 |
| Two kinds of wedge against dashes | As given; seen only from the air. None at the north end of the runway side |
| Windows of the runway side's north half | Mirrored from the south half |
| Containers along A's runway side, ladder, vents, rust and the dark crown line on B, tanks and fence in B's yard | Left out |
| Red in the app | L\* 26 to 38, C\* 30 to 45: as far under the app's white as in the photo, not the photo's own value |
| Night: eighteen lamps at 0.35, all else dark | No night view exists |
| Museum: dormer's leaves, north and east walls, half of the south wall's windows | As given |
| Solent: thickness of wing and tail, keel behind the step, gear, blade angles | As given |
| Solent's wheels end at h -0.6, not at a skirt | A wheel 5 m deep would show nothing more |
| Other aircraft of the museum | Left out; the satellite picture shows them flat |

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| **Hangar B's number.** The film shows a badge on both ends of its south-east front, too small to read | **None,** until a photo or the owner names it | The owner names the number, and B gets A's badges with it; or red squares without a number |

**Settled by the owner:** the night stays dark, with weak lamps over the north-west doors only; hangar B is a model of its own, with both south-east doors red and its taller side box; hangar A carries its number, the white 8 on a red square.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Door colours after the film published in August 2021 | As in it |
| Newest close view of the twin hangars: NAIP of May 2024. Both still stood on 14 December 2026 | As given |
| True L\* of the red under the app's light | The range above |
| Museum's north wall and east side | Plain |
| Hangar B's north-west front, and its southern lean-to on the road side between v -20.5 and -14, behind a bush | As on A; plain |
| What the dark opening on B's runway side is | A shelter, as given |
| Height of the solved eye in M3, which lies lower than a standing viewer's | As solved: the pixels fit |

Nothing here stops the build. Before publication look for a dated source newer than December 2026.
