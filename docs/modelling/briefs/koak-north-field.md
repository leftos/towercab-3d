# Brief: KOAK North Field: twin vaulted hangars, Aviation Museum and Short Solent

Issue TC3D-579 (Model KOAK North Field: twin vaulted hangars, Aviation Museum and the Solent flying boat). What these models need beyond the [look guide](../../scenery-art-direction.md) and the dossier's two chapters ["North Field"](../dossiers/koak.md#north-field-twin-vaulted-hangars).

Read [the modelling guide](../README.md) and [the KOAK lessons](../koak.md) before the first script. Where a number here differs from the dossier, this brief wins. Read "Both models", then the part for yours.

- **Basis letters** P, L, M, F, I are the dossier's: published, lidar, solved photo, estimate from a photo, inferred. **N** is NAIP. **D** is read in the running app for this brief. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was fitted again for this brief on the flight of 14 August 2019. Half the returns lie within 0.05 m of the roofs given here, and within 0.03 m on most.
- **M** comes from three ground photos of 8 October 2017, one frame of the FAA film (published 26 August 2021) and three film frames of 15 March 2026. Their cameras were solved again; "Stills" gives the error at both ends of each building.
- **No number comes from Esri, Google or Bing.** The app's satellite picture was looked at, never measured.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No name, letter, number, logo, flag or registration, and nothing in its place. No vehicle, container, fence, plant or aerial. No aircraft but the Solent.

# Both models

## Two GLBs, three places

| | Twin hangar | Museum with Solent |
|---|---|---|
| Script in `scripts/scenery/koak/` | `north_field_hangar.py` | `aviation_museum.py` |
| GLB in `scenery/KOAK/` | `north-field-hangar.glb`, used twice | `aviation-museum.glb` |
| Ids | `north-field-hangar-a`, `north-field-hangar-b` | `aviation-museum` |
| Origin, u 0, v 0 | A **37.735334, -122.216664**; B **37.734110, -122.215655** | **37.733177, -122.212173** |
| Blender +X is **u**, bearing | 56.8, from the runway side to Earhart Road | 69.9, along the hangar toward the road |
| Blender +Y is **v**, bearing | 326.8 | 339.9 |
| Manifest `rotation`, and the axis for `views.at` | 56.8 | 69.9 |
| Real elevation of h 0 | 0.95 m | 2.60 m |
| Manifest `height`; `scale` | 0; 1 | 0; 1 |
| Skirt | All outside walls to h -5.0 | The same; the Solent's wheels to h -0.6 |

- **The hangars' origin is 0.27 m farther to v negative than the dossier's.** With it the roof is a mirror image in v as well as in u (L). "|u|" and "|v|" mean both sides.
- **Why one GLB twice:** the vaults of A and B agree within 0.05 m, and the drawn ground under them differs by 0.04 m with flattening on and 0.14 m with it off.
- **Why museum and Solent share one:** the drawn ground under them differs by 0.03 m at most, flattening on and off, and the Solent's tail hangs over the hangar's eave. Build the Solent in functions of its own, so that it can be taken out alone.
- Whoever installs writes both entries of the hangar, each with `modelFile` `north-field-hangar.glb`. The scenery check and the publisher accept a shared file. `remove` in `common/manifest.py` would delete the file for both: do not call it for one of them.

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
- **A post of the cab stands before hangar B,** on bearings 18.4 to 20.0 (D). It hides most of B's south-east front from the default place. A is clear of every post, so **A is the hangar the controller knows.**
- **The museum and the Solent stand in plain view in the app.** In reality sheds hide them up to 6 or 7 m. The app draws those sheds about 3 m high, and only what is under h 1 to 2 is hidden (D). What the dossier says of the real view does not hold in the app.
- **Seen from the cab:** runway sides, south-east fronts, all roofs but their far slopes; the museum's west gable, south wall and roof. **Never:** the hangars' north-west fronts and road sides, the museum's north and east sides.
- **A pilot** at the place of still T2, on the taxiway by the parallel runways, sees B from 540 m and A from 640 m, runway side and south-east front together.

| Order | From the cab | From the taxiways |
|---|---|---|
| 1 | Two white groups of humps, four large vaults each | The arched fronts with dark red rims |
| 2 | One dark red door on A | The red door, 39 m wide, beside a white one |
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
| Folded roof's first slope | under 0 | | Faces away | As it is |
| Museum, dormer roof | under 0 | | Falls inward | As it is |
| Museum, bow, roof light | | No parapet, no rim | None | As it is |

- **Wedge 1,** at both hoods: the strip |u| to 5.0 starts at the hood's inner edge as a level line at h 10.42 and falls in straight lines to the middle roof 6.0 m farther in, at |v| 27.85. Its angle is then -0.08 to 0.02, so it hides no edge.
- **Wedge 2,** at three of the four ends of the lean-tos: the roof rises toward the hood's back wall by 0.20 per metre over its last 4.0 m, |v| 29.85 to 33.85. The outer 0.3 m along the eave, from |u| 49.9, stays as it is, so the red eave line is straight; a steep small face, |u| 49.6 to 49.9, joins the two. With 1.0 m left level, 0.7 m of roof stayed behind the end wall. Angle -0.03 to -0.05.

  Not at the north end of the runway side: the cab sees that lean-to whole, and a wedge there stood out as a paler patch at 15 degrees. The stills from the cab at 60 and 15 degrees show no dash without it.
- Both wedges are `roof_white`. They stand where nobody sees the real roof but from the air. That is accepted (S).
- **No parapet and no upstand anywhere:** the lidar shows none. Every roof plane begins at the top of its own wall.
- **No roof runs on under or behind another mass.** Where a lower roof meets a higher wall it ends 0.03 m inside. The small vaults and the middle roof end so in the large vaults' inner gables; the bow is cut out under roof light and dormer.
- What ends inside another shape goes on down to its own foot under the ground.

# Twin hangar

## Ten things that must be right

1. **Four large vaults in pairs, two smaller ones between them,** and a very low roof in the middle. From above an H of humps, not a row.
2. **Flat arcs:** each large vault rises 5.3 m over 40 m. Never half circles, never an ellipse.
3. **A dark red line on every edge:** arches, eaves, hoods, annexes. It is thin, and it is what draws the building from 300 m.
4. **The hood over the doors slopes outward,** 0.55 m over 1.7 m, and runs straight across the whole front.
5. **On the south-east front the runway-side door is dark red, the other one white.**
6. Two openings of 39.5 m, one centred under each vault, white wall between them and at both ends.
7. **Eight leaves in each opening, stepping back to the middle and out again.**
8. The runway side goes up in two steps: a low white annex, then the long wall under the vault's eave.
9. **Between the two low annexes the roof is folded:** two small gables and a tiny third one toward the runway.
10. Ribbed sheet everywhere, upright, 0.305 m from rib to rib. No number, no badge.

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
- **Paint:** the south-east opening at u negative is `door_red`. The other three are `wall_white`, ribbed like the wall.
- One small door, 1.0 by 2.65 m, in the north-west front, u 43.4 to 42.4, a flush `dark_gap` cell at tone 1.3 (M).

**In the arches of the south-east front only:** a long louvre in each, h 12.1 to 13.1, u 22.1 to 28.2 and u -26.7 to -23.1 (M, 0.2 m). Both alike: a dark line, 0.18 m wide above and below and 0.10 m at the sides, round a field in the wall's paint at tone 0.68, with a thin line across it. Flush cells. In the photo of 2017 the field is as pale as the wall; in the film of 2021 both louvres are darker than their arch.

**Lamps over the doors,** north-west front: nine over each opening, at |u| 5.6 to 44.4 every 4.85 m, middle at h 9.75, |v| 35.7 (M, 0.2 m). A box 0.45 m wide, 0.29 high and 0.27 deep, `plant_grey`, its lower front edge a lens 0.45 by 0.25 m. In the photo the nearest heads are pale, 0.35 to 0.55 m wide and as high as the fascia. The south-east front has only specks there: left out.

## Annexes, as on hangar A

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
- **Hangar B gets the same annexes.** Its real runway side differs: a taller box, u -45 to -34, v -6 to 14, h 6.7 to 7.7, and no annex north of it. From the cab that is 19 by 3 pixels at 60 degrees, half of it beside the cab's post.
- Containers and sheds along A's runway side are left out: NAIP shows them changing between 2018 and 2024.

**Windows,** flush cells of `glass` with a frame 0.08 m wide in the image, h 1.35 to 2.60:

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
- **Edge of the west gable:** a flush band 0.20 m deep in `trim_dark` (M).
- **Roof:** seams from ridge to eave every **1.05 m** (M, 0.1), in the image. Seven pale roof lights on the northern slope, flush cells 3.2 by 1.8 m, middle v 17.7, u 3.7, 9.3, 14.9, 20.6, 26.4, 31.8 and 37.4 (N, 0.6 m): `roof_metal` at tone 1.12, the fifth and sixth at 0.80.
- A white duct 0.7 m wide lies on the northern slope from v 19 to 26 at u 0.4, 1.0 m high (L, N).

**Openings,** flush cells:

| Wall | What | Basis |
|---|---|---|
| South wall, west part | Small-paned windows, h **1.25 to 2.90**. Three side by side: u -45.5 to -44.05, -43.7 to -42.3, -42.0 to -40.6. Singles 1.4 m wide, middles u -38.8, -35.75, -33.35, -30.6. Three more: u -28.4 to -23.7 | M, 0.2 m |
| South wall, east part | Singles at u -21.0, -18.3, -15.7; three from u -13.6 to -9.0; singles at -6.6, -4.0 and -0.7 | The last two M, 0.5 m; the rest F: the film shows the pattern go on |
| West gable | A window v -2.2 to -0.95, h 1.1 to 2.9; a dark door v 6.4 to 7.5, h to 2.45; a wide window v 3.6 to 5.6, h 1.7 to 2.5; a door v 9.5 to 12.5, h to 2.4 | M, 0.3 m; the last F |
| Dormer front, v 1.2 | A row of dark windows, h 2.7 to 4.0, each 2.0 m wide, 0.4 m apart, u 12.8 to 27.0. Under them four sliding leaves, u 12.5 to 27.5, `gable_metal` at 0.85 with dark joints. White above h 4.4 | Three windows M, 0.7 m; the rest S |
| East of the dormer, and east end | Two windows as in the south wall in each stretch; a door 1.0 by 2.1 m in the east wall, v 8 | S |
| North wall | Plain | S |
| Roof light, both long sides | A band of panes h 8.05 to 8.80, 1.0 m wide with white frames of 0.35 m, over a white sill. On the north side the same | M, south side; S, north |

- All window panes are one image: four by three small panes with dark bars. Some show pale curtains: one in three, `#9A9D9C`, over the lower two thirds (M).
- The name boards on gable and dormer, a flagpole, wall lamps: left out.

## Solent

Distances **x** run back from the nose, **b** to the side of the axis, h from the ground. In the hangar's frame the nose is at **u -43.96, v -23.28**, and the axis runs to the tail along **+46.5 degrees** from +u, so a point is u = -43.96 + 0.688 x - 0.725 b, v = -23.28 + 0.725 x + 0.688 b. Length 26.7 m, span 34.5 (L; published 26.72 and 34.38).

**Hull,** a smooth closed skin through these sections, round on top, straight sides, a V below the chine:

| x | 0 | 1 | 2 | 3.4 | 4.2 | 6 | 7 | 10 | 11.5 | 13 | 15 | 17 | 19 | 22 | 25 | 26.7 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Top | 3.4 | 4.35 | 4.64 | 4.80 | 5.46 | 5.75 | 5.79 | 5.72 | 5.68 | 5.62 | 5.56 | 5.49 | 5.45 | 5.40 | 5.25 | 5.0 |
| Keel | 2.8 | 2.35 | 2.0 | 1.75 | 1.63 | 1.40 | 1.38 | 1.32 | 1.30, step up to 1.60 | 1.65 | 1.72 | 2.05 | 2.6 | 3.5 | 4.2 | 4.6 |
| Half width | 0.35 | 1.10 | 1.33 | 1.38 | 1.40 | 1.50 | 1.55 | 1.75 | 1.82 | 1.88 | 1.82 | 1.66 | 1.40 | 1.10 | 0.65 | 0.25 |
| Blue up to | 3.1 | 2.7 | 2.35 | 2.0 | 1.95 | 1.85 | 1.75 | 1.60 | 1.95 | 2.10 | 2.15 | 2.15 | ends at 18.5 | | | |

- Top, keel to x 7 and half width L; keel and widths behind x 17 F; blue line M, 0.2 m; step F. The chine follows the blue line.
- **The hull is 3.0 m wide at the bow and 3.7 m under the wing,** not 3 m throughout.
- **Windscreen:** x 3.4 to 5.0, from h 4.85 to 5.45, wrapped round to b 1.1 on both sides: seven dark panes with pale bars 0.07 m wide (M).
- **Windows,** flush dark cells with round corners in the image. Lower row, h 2.87, 0.55 by 0.36 m: x 3.9, 4.7, 6.1, 6.9; a door 0.5 by 0.9 m at 8.7; h 3.05: x 10.4, 11.3; h 3.57, 0.33 by 0.48 m: x 13.1, 14.1, 14.6, 15.1, 15.6. Upper row, h 4.90, 0.40 by 0.36 m: x 5.9, 17.1, 17.8, 19.2, 19.9. Both sides alike (M on the port side, 0.3 m).

**Wing:**

| b | 1.6 | 5.8 | 8.5 | 10 | 12 | 14 | 15.5 | 16.5 | 17.25 |
|---|---|---|---|---|---|---|---|---|---|
| Front edge, x | 7.7 | 8.1 | 8.5 | 8.8 | 9.0 | 9.3 | 9.7 | 10.1 | 11.2 |
| Rear edge, x | 13.6 | 13.6 | 13.35 | 13.3 | 13.05 | 12.9 | 12.6 | 12.2 | 11.2 |
| Highest point, h | 5.44 | 5.46 | 5.47 | 5.48 | 5.50 | 5.52 | 5.51 | 5.50 | 5.40 |
| Rear edge, h | 4.10 | 4.28 | 4.45 | 4.60 | 4.75 | 4.85 | 4.98 | 5.10 | 5.40 |
| Thickest, m | 1.05 | 0.95 | 0.85 | 0.80 | 0.68 | 0.55 | 0.45 | 0.35 | 0.05 |

- Outline and upper side L, both wings within 0.1 m; thickness F. The highest point lies a quarter of the way back. The tips are round in plan.
- **Four engines** at |b| 4.1 and 8.1 (L): round bodies 1.50 m across, middle h 5.40, front at x 6.1, running into the wing at x 10.5. Their front ring is dark for 0.35 m, with a dark disc 0.25 m inside.
- **Propellers:** hub at x 5.75, h 5.40 (M); four blades each, 1.90 m from hub to tip, 0.28 m wide, 0.06 m thick. Tip: 0.12 m blue, then 0.15 m red (M). Outer ones stand with a blade upright, inner ones turned by 20 degrees.
- **Tail wing:** b to 6.6; front edge x 22.5 at the hull, 23.3 at b 4.5, 23.9 at 6.5; rear edge 25.55, 25.3 and 24.9; h 4.95 rising to 5.27; 0.30 m thick at the root (L; thickness F).
- **Fin** on the axis: front edge through x, h 18.5, 5.5; 20.7, 6.0; 22.0, 6.7; 22.8, 7.5; 23.4, 9.2; 23.9, 10.6; top **11.04** at 24.5; rear edge 25.4, 10.5 down to 26.6, 5.0 (L). 0.35 m thick at the foot, 0.15 at the top.
- **The tail clears the roof** by 0.6 m or more. It floats over the eave and touches nothing.
- **Gear:** a pale strut 0.25 m thick on each side from the wing root, x 7.6, b 1.9, h 4.2, to a pair of wheels at x 6.8, |b| 2.6, 1.0 m across, 0.35 m wide each; a small pair 0.5 m across under a strut at x 18.5 (M, F). They hold the hull: nothing floats free.
- Left out: aerials, flags, stairs, exhausts, name, arrow, registration, panel lines.

# Materials

All opaque and single-sided, metallic 0. "Sun" and "shade" are L\* on the app's screen at 13:00, worked out with the guide's 0.58 for sun and 0.185 for shade through the tone curve. At this airport the same white paint measured 70 and the same roof 60 to 65. Judge colour in the app only, and change only the base that misses.

**Twin hangar: eight**

| Material | Used on | Base | Rough | Sun | Shade |
|---|---|---|---|---|---|
| `wall_white`, ribbed | All walls, white doors | `#D8D9D7` | 0.55 | 60 to 73 | 30 to 42 |
| `roof_white` | Vaults, roofs, wedges; hoods at 0.62 | `#D9DAD8` | 0.90 | 60 to 72, never over 80; hoods 48 to 60 | |
| `trim_red` | Red lines, foot band at 0.80, road-side door | `#B15A5C` | 0.60 | **26 to 38, C\* 30 to 45** | 9 to 18 |
| `door_red` | The red door | the same | 0.60 | the same | the same |
| `glass` | Windows | `#161C20`, frames `#8F9498` | 0.15 | 4 to 25 | |
| `dark_gap` | Louvres, small door | `#3A3C3E` | 0.90 | under 10 | |
| `plant_grey` | Lamp boxes | `#B9BDBF` | 0.65 | 50 to 60 | |
| `lamp_lens` | Lenses | `#D9DAD8` | 0.40 | | |

**Museum with Solent: ten**

| Material | Used on | Base | Rough | Sun | Shade |
|---|---|---|---|---|---|
| `gable_metal`, ribbed | Walls of the hangar | `#C6C7C6` | 0.55 | 52 to 64 | 24 to 34 |
| `roof_metal` | Bow, dormer roof | `#BCBBB5` | 0.88 | 50 to 60, and **8 to 14 under** the twins' roofs | |
| `roof_white` | East end, roof light, duct, dormer front | `#D9DAD8` | 0.90 | 60 to 72 | |
| `trim_dark` | Gable edge, eave line, joints | `#6B7274` | 0.75 | 26 to 36 | |
| `glass` | All windows, windscreen | `#161C20`, bars `#4A4E50` | 0.15 | 4 to 25 | |
| `solent_white` | Hull, wings, blades, struts | `#E4E5E3` | **0.88** | 62 to 74, never over 80 | 30 to 42 |
| `solent_blue` | Hull bottom, blade tips | `#5D7FA4` | 0.60 | 28 to 38, C\* at most 31 | 12 to 22 |
| `tip_red` | Blade bands | `#A8605A` | 0.60 | 26 to 36 | |
| `engine_dark` | Engine fronts, tyres | `#33363A` | 0.85 | under 10 | |
| `dark_gap` | Doors | `#3A3C3E` | 0.90 | under 10 | |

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
- Weathering: soft tone differences of 2 L\* at most from sheet to sheet. The rust specks on hangar B are left out, since the model serves both.

## Images

All drawn by the script; record that as the source.

| GLB | Images, 512 px | On them |
|---|---|---|
| Hangar | 4 | Ribs, relief: 16 upright ribs in 4.88 m, strength 0.18 (0.25 at most); ribs, colour, walls only: the groove at 0.84 of the crest, on the sheets; sheets, colour, roofs only: 0.98 m wide, 1.5 L\* apart; window with its frame |
| Museum | 4 | Ribs, relief: 16 ribs in 1.22 m; roof seams, colour: 4 seams in 4.20 m, 0.03 m wide at 0.92; panes and curtains; the Solent's windows and windscreen |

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

**Version:** main holds 1.2.0, and the tower cab on `feat/scenery-cab` brings 1.3.0. Read the manifest you land on and raise its middle number by one: **1.3.0** if these land first, **1.4.0** if the cab has. If the museum lands apart from the hangars and nothing was published between, both share one number. `install` never lowers a version, so give the script the new one. See [scenery publishing](../../scenery-publishing.md).

Every other entry, the GLBs beside them, `cameraPosition` and `card.webp` stay byte for byte.

# Building

**Start from** `common/shell.py`: `profile` for vaults, bow, folds and hoods, `block` with heights as functions for the lean-tos, `wall` for flush cells. `prism` and `pillar` in `common/mesh.py` serve engines, wheels and flue; the hull is a stack of rings, as `stack` in `scripts/scenery/koak/tower.py` does it. `common/` stays unchanged; a missing helper goes into the building's script.

## Traps to expect

- **Mirroring turns faces inside out.** Mirror the points and turn the order of the corners. Hangar A is not symmetric: annexes, red door and louvres are.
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
| Hangar, drawn twice | 5,000; 40,000 | 0.6; 2 | 8 | 4 |
| Museum with Solent | 9,000, of them the Solent 5,500; 40,000 | 0.8; 2 | 10 | 4 |

# Stills

Cameras in u, v, h of the building named. **Solved** ones go into `views.photo`: yaw anticlockwise from +u, roll as that function takes it. Where a **shift** is given, add `"shift"` to the dictionary that `photo` returns: that picture was cropped or straightened, and without it the camera misses by 10 to 25 pixels.

The pictures lie in `X:/dev/towercab-3d.wt/_kept/koak-578/dossier`. Nothing of them is committed.

**Twin hangar**

| Still | Camera | Compare with; error near and far |
|---|---|---|
| **T1. From the cab, day, dusk, night** | A: eye -1350.0, -1220.3, 70.28, aimed at 0, 0, 6, 60 and 15 wide; B: eye -1350.1, -1057.9, 70.24, aimed at 0, 0, 6, 15 wide | The ten things. **The main view** |
| **T2. Both from the taxiway** | Solved: A: eye -444.1, -462.3, 1.2; B: eye -444.1, -299.9, 1.2. Yaw 13.56, pitch 6.67, roll 1.83; focal 2046; 3840 by 2160; crop 280, 1180, 1420, 1340 | [FAA film](https://www.youtube.com/watch?v=cj-ifgjw68w), `vids/faan2.mp4` at 3.8 s. B, near: foot of the south corner 1154, 1299: 4 px; far end 1377, 1269: 1. A, near: 541, 1237: 2; far: north-west top 308, 1233: 5; red door's edges 560 and 691: 3 and 2. 3.4 to 4.3 px a metre |
| **T3. South-east front** | Solved, A: eye 86.28, -146.54, 3.37; yaw 119.77, pitch 4.07, roll 0.06; focal 1458.1; 1200 by 800; crop 0, 350, 1000, 560 | `mur/h14.jpg`, 8 October 2017. Near end, hood 903, 421: 3 px; far end, hood 39, 446: 1, foot 39, 529: 4. Arches, 15 points: 3 at most |
| **T4. North-west front and road side** | Solved, A: eye 74.03, 72.83, 1.62; yaw -126.79, pitch 0.70, roll 1.20; focal 958.4; 1200 by 800; shift 0.1152, 0.1368 | `mur/h16.jpg`. Far ends: hood 1170, 514 and 31, 488: 1 px each. **Near corner: 7 px at the hood 395, 401, 9 at its foot 400, 607:** the photo was straightened by hand. Trust the far two thirds |
| **T5. Road side of B** | Solved, B: eye 109.09, 33.78, 2.53; yaw -151.50, pitch 5.78, roll 0.11; focal 1102.0; 1200 by 800; shift 0.0786, 0.0059 | `mur/h13.jpg`. Near end, hood 1139, 363: 4 px, 1103, 352: 5; far end 84, 422: 1. Low parts in the middle differ, since the model has A's |
| T6. Same field | A: bearing 192, 300 m, h 5 and 40, 25 wide; bearing 195, 1 km, h 40, 15 wide; bearing 207, 3 km, h 40, 15 wide, as a silhouette (on bearing 195 the control tower stands before it); aimed at 0, 0, 6; each again 0.5 m aside | Humps, red lines, no dash, no crawl |
| T7. Close | A: eye -95, -20, 3, aimed at -48, 2, 5; eye -22, -78, 3, aimed at -15, -35, 6; eye -20, 80, 3, aimed at -10, 35, 6; 60 wide | Folds, leaf steps, hood, lamps |
| T8. From the air | A: eye -120, -120, 90, aimed at 0, 0, 5, 60 wide; straight down, 130 m wide | NAIP 2020 and 2022: the H of humps, wedges hardly seen |

**Museum**

| Still | Camera | Compare with; error near and far |
|---|---|---|
| **M1. From the cab, day, dusk, night** | Eye -1327.6, -1133.9, 70.11, aimed at -20, 0, 4, 60, 15 and 6 wide | **The main view.** Bow, stripe of the roof light, white cross with its fin |
| **M2. Gable, south wall, Solent's nose** | Solved: eye -59.27, -34.61, 1.04; yaw 55.53, pitch -9.73, roll -3.02; focal 1722; 1920 by 1080; shift 0.0755, 0.2089 | `fr/mu_20.jpg`, 15 March 2026, [film](https://www.youtube.com/watch?v=uwgElOkyo2Q) at 20 s. Hangar's near corner 457, 545 and 470, 725: 2 and 4 px; hubs 713, 328; 1008, 308; 1655, 255: 6, 1, 1; far: roof light 420, 348: 3, tail wing's tip 938, 461: 2. Gable: 12 px at 330, 472, where bushes and the wing cover it |
| **M3. West gable and fin** | Solved: eye -76.43, 7.63, 0.17; yaw -22.28, pitch 25.59, roll -3.95; focal 2082; 1920 by 1080; shift 0.0573, -0.2318 | `fr/mus2603_118.jpg`. Gable's edge, 8 points: 4 px at most; fin's top 610, 612: 1; far: nose 1775, 858: 2, hubs 1 and 3. The parked aircraft before it is not built |
| M4. Port side | Solved, weaker: eye -34.83, -35.08, 0.77; yaw 70.44, pitch -13.84, roll -8.40; focal 1054; 1920 by 1080; shift -0.1026, 0.2172 | `fr/mu_70.jpg`. Near: hubs 385, 316 and 695, 172: 5 and 3 px; far: roof light 1352, 472: 6, dormer 1786, 450: 5, step corner 1737, 535: 2. For windows, engines and the clean wing |
| M5. Close | Eye 8, -32, 3, aimed at 18, 1, 4; eye 85, -35, 12, aimed at 30, 10, 3; 60 wide | Dormer, step wall, east end |
| M6. From the air | Eye -95, -75, 50, aimed at -15, 0, 3, 60 wide; straight down, 110 m wide | NAIP 2024: roof lights, white end, cross |
| M7. Same field | Bearing 209, 300 m, h 40, 25 wide; again 0.5 m aside; 3 km as a silhouette | From h 5 the sheds hide everything |

- **Light:** day is 13:00, sun on bearing 185 to 195, 28 to 45 up. T2 has a low sun on the runway side, from about bearing 240 (F). T3 has sun on the front, T4 and T5 have it behind the building. Dusk is bearing 255 at 6 degrees. Night has no sun.
- **Tried in the app for this brief (D):** the cab views, T2, T3, T5 to T8 but the third close one, and M2 to M7. None stands in a building or under the ground. **T4 stands beside way/468796762, which covers the left third of it in the app:** judge T4 in Blender, and take the north-west front in the app from T7's third camera.
- Begin each stills plan with a view that is thrown away.
- **For the owner, from the app:** T1 and M1 by day, dusk and night, darkening on and off; T2, T3, M2 and M3 beside the photo; T8 and M6.

# Gates: the build fails without them

On each GLB read back from disk, beside `measure.standard`, `flicker` and `hidden_levels`. "Near" is within 0.05 m for L, 0.15 for M, as built for F and S. If a gate disagrees with a table above, the table wins: report it and correct the gate.

**Both**

1. The budgets above; largest side 512 px. Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1, faces within 0.02 m in one plane: 0 of each.
2. No writing: no image holds a letter, a number or a badge.
3. **No upward face within 6 m behind the wall or roof that hides its edge** has an angle to the cab's line of sight, flattening on or off, above 0 and under d / (2 f b), with f 1663 and 7292. For the hangar both cab places count. What is left is listed with its place, and only what a still has cleared stays.
4. Glow: `lamp_lens` alone, 18 lenses, none at v negative. No `obstruction_light`.
5. After all KOAK scripts install, in any order: the entries that were there, unchanged, and the three new ones; the two hangars name one file; the version as under "Version"; `check_scenery.py --strict scenery/KOAK` passes; the other GLBs are byte for byte the same.

**Hangar**

- **H1.** Extent: u -50.2 to 50.9 (the canopy), v -35.55 to 35.8 (the lamps), h -5.0 to 15.28.
- **H2.** Rays down at |u|, |v|: 25, 24: 15.28; 10, 24 and 40, 24: 12.40; 24.85, 0: 12.26; 32, 0: 10.88; 0, 0: 9.72; 10, 5: 8.91; 0, 25: 9.72; 47, 35: 10.08; all in the four or two mirrored places.
- **H3.** Annexes: -48, ±24: 4.66; -42, 0: 4.16; -42, ±2.2: 3.79; -42, ±6.3: 5.63; -42, ±9.6: 4.46; 38, 0: 5.16; 46, 9: 4.56; 47, 25: 4.74. At 46, 0 and 47, 17 nothing over the ground.
- **H4. Leaves:** level rays toward the front at h 4 through the eight middles of each opening meet the eight depths of the table within 0.03; `door_red` at v negative and u negative, `wall_white` in the other three. At |u| 2 and 47 they meet the wall at 35.43.
- **H5. Hood:** at |v| 34.0 and 35.4, u 0: 10.40 and 9.95. Fascia `trim_red` at h 9.63 over the openings, wall at h 9.63 over |u| 2 and 47.
- **H6. Arcs:** on each large vault the skin at 24 places lies within 0.02 m of the arc. The rim is 0.40 m deep over the hoods and 0.24 m on the inner arches, within 0.03.
- **H7.** Counts: 32 leaves, 18 lamps, 2 louvres, 18 windows with the one over the door, 3 wedges at the lean-tos, 2 behind the hoods.
- **H8. Foot band:** level rays at h 0.3. `trim_red` from u 60 toward -u at v 25.0 and 34.5, and from v 60 toward -v at |u| 47. `wall_white` from u -60 toward +u at v -34.5, -24, 0, 24 and 34.5, from v -60 toward +v at |u| 47, and from u 60 toward -u at v -30, -10 and 10.
- **H9. Door steps:** the 32 upright faces of leaf steps and jambs, and no other face, are lit as the front they stand in.

**Museum**

- **S1.** Extent without the Solent and the flue: u -46.1 to 48.6, v -4.8 to 26.7, h -5.0 to 9.55. With it u -48.9, v -27.1 and h 11.04.
- **S2.** Rays down at u -43 and v -3, 2, 5, 11, 16, 20, 24: the bow's table within 0.05; at u 20, v 16: 6.78; at u -20, v 11 and 9: 9.55 and 8.95; at u 20, v 2 and 4: 7.23 and 6.74; at u 44.3 and 47, v 10: 4.60 and 4.09; at u 5, v -2 nothing.
- **S3. Solent:** rays down at x, b: 6, 0: 5.75; 9.5, ±3: 5.44; 11, ±12: 5.35 within 0.15; 24.5, 0: 11.04; 24.3, ±5: 5.20 within 0.1. Wing tips at u, v -48.8, -3.3 and -23.8, -27.0 within 0.2.
- **S4.** A level ray across the axis at x 14, h 4 finds the hull 3.7 m wide; at x 5, h 3.2 it finds 2.85, both within 0.15.
- **S5.** Counts: 4 engines, 16 blades, 2 main legs, 7 roof lights, 0 floats. Pieces that touch nothing: none.
- **S6.** The tail's lowest point over the roof is 0.6 m or more above it.
- **S7.** The hull is `solent_blue` at x 5, h 1.8 and `solent_white` at x 5, h 2.2.

**Proved by breaking, in one run for each GLB:**

| Break | Fails |
|---|---|
| Windows of the hangar that give light | Gate 4 |
| All leaves in one plane | H4 |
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
| **1. Hangar, shape** | Every mass, red line, leaf, wedge, annex, window cell and lamp, in plain greys and red | T1 to T8 in Blender; gates 1 to 3, H1 to H7 |
| **2. Hangar, look and app** | Images, colours, tones, night; both entries installed; lessons | All its stills; all its gates and breaks; "In the app" |
| **3. Museum and Solent, shape** | Hangar with openings, then the Solent, in plain greys | M1 to M7 in Blender; gates 1 to 3, S1 to S7 |
| **4. Museum, look and app** | Images, colours; installed; lessons; the whole North Field looked at | All its stills; all its gates and breaks; "In the app" |

A run that reaches 80 calls with a part still open reports and stops there.

# In the app

Gates, after runs 2 and 4:

1. **Ground at the origins** within 0.12 m of the bold figures, flattening on and off, read from the cab at 15 degrees. A larger miss is reported before any height is changed.
2. **Order:** the cab at 60 and 15 degrees at 13:00, with the sun under 10 degrees, at dusk, at night with darkening off and on; then 3 km, 1 km, 300 m and close; then straight down with the models off and on; then flattening off, cab and one close view.
3. **No line, dash or crawl** through hoods, end walls, vaults, bow and dormer, from the cab at 60 and 15 degrees and from T6 and M7, two stills 0.5 m apart, flattening on and off.
4. Sun: the ranges under "Materials". White walls at most 8 L\* over the lightest OSM wall facing the same way. No level surface over L\* 80 at any hour: **vaults and wings in low sun first.**
5. The red door is found from the cab at 15 degrees, and at 60 degrees the outline comes first.
6. Ground line all round: no gap, nothing floating, no pale picture inside a yard or beside the north-west fronts.
7. None of the three OSM outlines shows; every neighbour named above stands.
8. Night: from the cab nothing here glows; walls under C\* 7. The 18 lamps show from the north-west alone, each no brighter than a lit OSM window.
9. The tower's own view from the cab passes again, since the airport is published as one.

**Calibrations,** measured once and written into `docs/modelling/koak.md`, no gate afterward. A paint outside its range is changed once, measured again, and stands:

- L\* and C\* of every paint in sun and shade, in one load of the app.
- Distance from the lidar's returns to the nearest face, by part: half within 0.05 m on every roof (`lidar/nf_2021.npz`; frames in `py/nfc.py`, the hangars' v 0.27 m less).
- The largest miss in T2 to T5 and M2 to M4 at the points given, at both ends.
- Triangles by part, GLB sizes, build times.

# Chosen here

| Item | Build |
|---|---|
| Two GLBs, museum and Solent in one | The drawn ground allows it |
| Origin of the hangars moved by 0.27 m | The roof is then symmetric |
| Hangar B with A's annexes and one red door | One model used twice. Real B: a taller box on the runway side and both south-east doors red |
| All doors shut | They move; photos of 2017 |
| Two kinds of wedge against dashes | As given; seen only from the air. None at the north end of the runway side |
| Windows of the runway side's north half | Mirrored from the south half |
| Number badges, left out | A number is lettering of the building, which the guide would allow, but B's is not known and one model serves both |
| Containers along A's runway side, ladder, vents, rust on B | Left out |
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
| **How is the North Field at night?** No picture shows it | **Dark,** with weak lamps over the north-west doors | Lamps over the south-east doors too, which the cab would see as a faint row; or wholly dark |
| **Hangar B has two red doors in reality,** A one. One model shows one of the two | **A's, on both.** A cab post hides B's front from the default place | A second GLB for B, with both doors red and its own annexes, for half a modeller's run more |
| Should the hangars carry their number, the white 8 on a red square? | **No.** It is certain on A alone | On A only, which needs the second GLB too |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Door colours after the film published in August 2021 | As in it |
| Newest close view of the twin hangars: NAIP of May 2024. Both still stood on 14 December 2026 | As given |
| True L\* of the red under the app's light | The range above |
| Museum's north wall and east side | Plain |
| Height of the solved eye in M3, which lies lower than a standing viewer's | As solved: the pixels fit |

Nothing here stops the build. Before publication look for a dated source newer than December 2026.
