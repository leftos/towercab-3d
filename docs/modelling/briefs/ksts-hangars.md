# Brief: KSTS Butler Hangar and Vine Jet hangar

Issues TC3D-681 (Model KSTS: Butler Hangar) and TC3D-682 (Model KSTS: Vine Jet hangar beside the terminal).

What these models need beyond the [look guide](../../scenery-art-direction.md) and the chapters ["Vine Jet hangar"](../dossiers/ksts.md#vine-jet-hangar-beside-the-terminal) and ["Butler Hangar"](../dossiers/ksts.md#butler-hangar) of the KSTS dossier. Read [the modelling guide](../README.md) and [the KSTS lessons](../ksts.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Two buildings, two scripts, two GLBs.** They stand 300 m apart and share nothing but the airport's manifest. Read "Both buildings", then the part for yours.
- **Basis letters** P, L, N, M, F, I are the dossier's. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was cut again from the lidar of October 2022 for this brief. **M** comes from photos and film frames whose cameras were solved again for it; the frames are under "Stills" with their error.
- **No number comes from Esri, Google or Bing.** The app's satellite picture was looked at, never measured.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size, and build the number meanwhile.
- **Exteriors only.** No name, emblem, shop sign, house number, flag, vehicle, aircraft, container, fence, tree or furniture. Nothing is put in a name's place.

| | Vine Jet hangar | Butler Hangar |
|---|---|---|
| Script | `scripts/scenery/ksts/vine_jet_hangar.py`, started from `scripts/scenery/ksjc/signature_hangars.py` | `scripts/scenery/ksts/butler_hangar.py`, started from `scripts/scenery/koak/maintenance_hangar.py` for its trusses and gates |
| Output in `scenery/KSTS/` | `vine-jet-hangar.glb` | `butler-hangar.glb` |
| Origin, u 0, v 0 | 38.509428, -122.804742 | 38.507820, -122.801939 |
| Blender +X is **u**, bearing | 89.6, from the apron front to the back | 89.25, along the ridge to the east |
| Blender +Y is **v**, bearing | 359.6, toward the road | 359.25 |
| Manifest `rotation`, and the axis for `views.at` | 89.6 | 89.25 |
| Height 0, called h | the apron in front, 34.97 m elevation | the floor, 36.14 m |
| Manifest `height` | 0 | 0 |
| Skirt | to h -5.0, all outside walls | to h -5.0, both skins of the shell |
| Limit and aim | 40,000 and 5,000 triangles; 2 MB and 0.6 | 40,000 and 13,000 triangles; 2 MB and 0.9 |

The place of a point is u, v, h as it stands: no shift, no tilt.

# Both buildings

## Order, and building them at the same time

- **Vine Jet first,** if only one is built: it begins 49 m from the controller and fills the view to the south-east.
- **They may be built at the same time,** each in its own tree. The scripts, GLBs and images are separate. Neither changes `scripts/scenery/common/`; a helper is copied, not imported from another airport's script.
- **Two files are shared:** `scenery/KSTS/manifest.json` and `docs/modelling/ksts.md`. `install` keeps every other entry. The second to land takes main's manifest and runs its own `install` on it, and adds its own chapter to the page.
- **Version:** the scripts give `install` 1.2.0. If 1.2.0 with one hangar is published before the other lands, the second gives 1.3.0.
- `tower.glb`, `terminal.glb`, their entries, `cameraPosition` and `card.webp` stay as they are. The card shows the other side of the airport.

## What the controller and the pilot see

The cab's eye stands 19.96 m over Vine Jet's h 0 and 19.61 m over Butler's, with terrain flattening on; 20.51 and 19.34 m with it off. It is at u -62.7, v 51.1 in Vine Jet's frame and at u -304.5, v 233.2 in Butler's.

| Part | Distance | Bearing | Below the horizon | Pixels per metre at 60 and at 15 degrees |
|---|---|---|---|---|
| Vine Jet, shed | 47 m | 133 | 18.2 | 35 and 154 |
| Vine Jet, front corner of the roof | 49 m | 125 | 11.1 | 34 and 149 |
| First and last door leaf | 55 and 84 m | 131 and 149 | 16 and 11 | 30 and 134; 20 and 87 |
| North wing, end toward the road | 65 m | 90 | 13.9 | 26 and 113 |
| Ridge, front and back end | 65 and 101 m | 142 and 120 | 5.0 and 3.3 | 25 and 112; 17 and 72 |
| **Butler, top of the west end** | 364 m | 129 | 1.52 | 4.6 and 20 |
| Butler, its foot at the north-west | 351 m | 127 | 3.19 | 4.7 and 21 |
| Butler, top of the east end | 404 m | 124.5 | 1.37 | 4.1 and 18 |

- **The two lie behind each other.** Butler stands on the same bearings as Vine Jet's roof, and its foot is clear of that roof. The blue back rises out of the grey hangar rows just above a wide white roof: no pair of colours at this airport is stronger.
- **Seen from the cab, Vine Jet:** the north slope, the north wall with its five windows, the west side and the roof of the north wing, the front at a slant with its door leaves, the shed. **Never:** the south slope with its solar panels, the back, the south wing, the wing's road side.
- **Seen from the cab, Butler:** the north flank, the west opening with the trusses and the south inner side behind them, and through it the bright ground beyond. The map's hangars in front are drawn 3 m high, so the opening is hidden only below h 1.3 at v -19 and h 2.8 from v 5 to 15. The real ones are 4.6 m high.
- **A pilot** meets Vine Jet's front square on from the apron and taxiway, 60 to 200 m off, and Butler from the air: a blue arch among flat grey roofs.

## What the drawn ground does

Read in the app for this brief, metres elevation. The app's own height over the ellipsoid is 30.42 less.

| Vine Jet: u, v | Flattening on | Off | Real (L) |
|---|---|---|---|
| **0, 0, the origin** | **35.36** | **34.54** | 34.97 at the front |
| -22.6, 23 and -22.6, -23.8, front corners | 35.30 and 35.40 | 34.68 and 34.73 | 35.0 |
| 2, 50.3 and 22.3, 50.3, the wing's end | 35.26 and 35.27 | 34.13 and 34.07 | 34.6 |
| -4.4, -31.5 and 23, -31.5, south wing | 35.43 | 34.69 and 34.71 | 35.0 |

| Butler: u, v | Flattening on | Off, from the cab | Off, from 190 m above | Real (L) |
|---|---|---|---|---|
| **0, 0, the origin** | **35.71** | **35.71** | **35.89** | 36.14 |
| -25.2, 20 and -25.2, -20 | 35.69 and 35.74 | 35.64 and 35.49 | 35.81 and 35.83 | 36.14 |
| 25.2, 20 and 25.2, -20 | 35.68 and 35.74 | 35.82 and 35.74 | 35.81 and 35.83 | 36.14 |

- Both models stand on the drawn ground at their origin, so `height` stays 0. Vine Jet then stands 0.39 m higher than in reality with flattening on, Butler 0.43 m lower. Nobody sees that.
- **With flattening off the ground under Vine Jet's north wing lies 0.4 m lower than at the origin,** as the real one does. Walls and glass there run on down, see "North wing".

# Vine Jet hangar

## Rulings

| Point | Ruling and reason |
|---|---|
| Joint with the terminal | **There is none.** 47 m of road and parking lie between their nearest corners. The map's small building way/1020704180 stands between them and stays |
| Doors | **Shut,** as in the film of 7 June 2026 and in the lidar, which holds the leaves' own faces. In the film of 2 December 2026 they stand open: they move, and no inside is modelled |
| Shed before the front | **Built.** It is not on the map, but it is the nearest part to the cab |
| Solar panels and skylights | **Built:** NAIP of 2020, 2022 and 2024 shows both |
| Name and emblem on the gable, bakery signs, house number | Left out |
| Trees along the wall, planters, bins, plant enclosure, whip on the ridge | Left out |
| Obstruction lights | None: the FAA obstacle file has no record |

## Ten things that must be right

1. **A very low gable:** the ridge is only 3.8 m over the eaves on a front 46 m wide.
2. The north slope is one clean white plane with **five small grey skylights**, three low and two high.
3. **The door is not in the middle:** 7.5 m of wall to its left as seen from the apron, 1.8 m to its right.
4. **Six leaves in steps,** the northern one in front, each next 0.44 m farther back. The southern jamb is a deep ribbed return.
5. The head of the opening throws a shadow that grows toward the south.
6. **The north wing is the dark one:** a deep ribbed grey band whose top falls with the roof and whose foot is level.
7. The band's ends toward the road **lean in at the foot.**
8. Under the band, near the road, almost everything is glass in pale frames.
9. **Five windows with dark awnings** high on the north wall, evenly spaced.
10. No writing anywhere.

## Hall

| Part | Place | Basis |
|---|---|---|
| Ridge | v -0.4, h **14.24** | L |
| Roof edges | u -22.6 to 23.8, v -23.7 to 22.9; eaves **10.41** | L |
| Slopes | north h = 14.24 - 0.1646 (v + 0.4), south the mirror image | L, half the returns within 0.02 m |
| Walls | front u -22.3, back 23.48, north v 22.4, south -23.45 | L |
| Roof edge | one upright trim 0.30 m high all round, on gables and eaves | M |
| Door opening | v **14.9 to -21.7**, head **8.55** | M, 0.15 m |
| Leaves, faces at u | **-21.75, -21.33, -20.90, -20.45, -19.98, -19.5** from the north, each 6.1 m wide | L; the last from one return |
| Lamps over the door | boxes 0.6 by 0.25 by 0.2 m on the front, v **9.25 and -10.0**, middle at h **9.65** | M, three frames within 0.15 m |
| Lamp on the north wall | the same, u -12.4, h 5.4 | M |

- **Soffit** 0.3 m wide under the trim, rising 0.05 m to the wall.
- **Upright ribs** 0.308 m apart on all walls, leaves and jambs (M, from two frames).
- **Each step between two leaves** is an upright face turned to the south, in `cream_plain` at tone 0.55. The line between two leaves has no gap.
- **Leaves** at tone 0.93 of the wall over them, with a dark line 0.08 m wide down the southern edge of each, at 0.55, and one 0.12 m wide beside the southern jamb, at 0.25 (M, two frames of the walk). From the cab and from the front the steps themselves are out of sight, and without the lines the door cannot be told from the wall.
- **Soft shade under the head:** 0.80 on the northern leaf to 0.60 on the southern one and on the southern jamb, gone 0.65 to 1.5 m lower.
- **The head's underside** runs back to each leaf and rises 0.1 m on the way. The leaves end 0.05 m above it. It is as light as the wall, 0.94 in the walk at 266 s: `trim_white` in a cream tint (1.0, 0.97, 0.88), since the wall's own cream at tone 1.0 stays 6 L\* under the wall in the app.
- **Floor before the leaves** (S): from the leaves out to u -22.45, h 0.30 falling to 0.25, jamb to jamb, its front running down as the skirt. The drawn ground there holds the real roof's white edge. It does not run on behind the leaves. Tone 0.16, its front 0.55: the film of June 2026 shows no dark line under the door.
- **Downpipes:** dark upright lines 0.12 m wide, flush, on the north wall at u 9.1 and -8.2 and 0.15 m from both of its corners (M); the same on the south wall (S).

**High windows:** 1.76 m wide, h 8.22 to 9.05, two lights with a pale upright between them. **Awnings:** closed boxes **3.25 m** wide (L 3.2 to 3.5, M 3.1 and 3.2) from the wall outward, 0.35 m high, top 9.38 falling 0.05 outward, dark grey. Their upper 0.06 m is a thin lip; the box under it ends 0.2 m behind the lip's front and 0.1 m inside its ends, since the lidar ends there.

| Wall | Middles of the windows | Middles of the awnings | Awning's front | Basis |
|---|---|---|---|---|
| North | u -12.4, -5.9, 0.6, 7.1, 13.6 | u **-12.35, -5.9, 0.4, 6.8, 13.25** | v 23.65 | M; L for the awnings |
| South | as the awnings | u -12.0, -6.0, 1.0, 7.0, 14.0 | v -24.45 | L; windows I |
| Back | as the awnings | v -16.9, -9.2, 9.1, 16.2 | u 24.65 | L; windows I |

**On the roof:**

- **Ten skylights** (N, 0.3 m), 0.9 m along u and 2.6 m along the slope: u -10.9, 4.7 and 19.5 at 17.0 m from the ridge, and u -2.3 and 12.4 at 5.4 m, the same on both slopes. Flush cells of `roof_white` at tone 0.70.
- **Solar rows on the south slope** (N places, L heights): closed slabs 1.6 m wide along the slope, their top 0.35 m over the roof at the lower edge and 0.45 at the upper, sides down into the roof. Rows at v -4.0, -7.7, -10.5, -12.9, -16.9 and -20.6.
- Rows 1 and 2: u -18.1 to -4.9, -1.6 to 11.6, 13.5 to 18.5. Rows 3 and 6: -18.1 to 18.5. Row 4: -18.1 to -7.0, -5.7 to 18.5. Row 5: -18.1 to -12.2, -8.6 to 3.4, 6.4 to 18.5.

## North wing

One roof plane, h = 7.31 - 0.1253 (v - 23.0), from the hall's wall to the road (L, half within 0.01 m).

| Part | Plan | Height | Basis |
|---|---|---|---|
| Main roof | u **2.05 to 22.2**, v 22.4 to **50.2** | 7.31 at the hall, 6.43 at v 30, 3.96 at the north edge | L |
| Its west part, in the same plane | u **-5.4** to 2.05, v 22.4 to **30.05** | 6.43 at its north edge | L |
| **Band, west and east side** | faces u 2.05 and 22.2 | from the roof down to **2.95**, level | M west, L east |
| **Band, north end** | top v 50.2, foot v **49.95** | to 2.95 | M |
| **Band of the west part** | west face u -5.4; north face top v 30.05, foot v **29.65** | from the roof down to **5.47**, level | M |

- **Band:** upright ribs 0.307 m apart on every side but one: the west part's north face is smooth (M). A plain strip 0.15 m high under the roof, one step lighter, and another 0.17 m wide down both sides of each leaning edge. A pale line 0.05 m high runs along the foot of its west faces, `trim_white` at 0.80 (M, the walk at 300 s).
- **Soffits** at the band's foot, level with it, rising 0.05 m to the wall.
- **Walls under the main band:** west u 2.30, north v 48.75, east u 21.9 (M west and north, L east).

**West side,** all M, 0.15 m:

| v | What stands there |
|---|---|
| 48.75 to 40.75 | **Glass:** uprights at 48.7, 47.3, 46.0, 44.65, 43.3, 42.0 and 40.75; level bars at h 1.83 and 0.53; head 2.80; the lowest row runs down to h -0.45 |
| 40.75 to 38.2 | Ribbed wall, 0.3 m farther back |
| 38.2 to 35.9 | Glass: uprights at both ends and 37.1; level bars at 2.10 and 0.85; foot 0.15 |
| 35.9 to 33.3 | Ribbed wall |
| 33.3 to 27.4 | Glass as before, uprights at 33.3, 32.15, 30.97, 29.8, 28.6 and 27.4. It runs on under the west part to the back of the recess |

- **North side:** glass from u 2.3 to 21.9 in **18 bays of 1.09 m**, with the same two level bars (M: ten of them in the walk at 300 s are 1.08 m wide). A door in the third bay from the west and one in the third from the east, no level bar in it below 2.1.
- **East side:** glass from v 48.75 to 41.9 in five bays (F), then ribbed wall.
- **Corner posts** **0.12 m** square, pale, from the ground to the soffit, at both road corners: their middle 0.15 m before the road front's glass and 0.06 m before the side's (M: 0.10 and 0.11 m wide in two frames).
- **A third post** of the same size on the west part's west wall at v 29.0, from the band's soffit to the ground (M: the walk at 236, 252 and 262 s; below h 3.8 hidden, F).
- **Frames** 0.07 m wide, as pale as the posts by day, drawn in the image.
- **West part under its band:** walls at u -5.3 and v 29.4. Upper windows h 4.47 to 5.35 in a pale frame: north side middles u -0.4, -2.45 and -4.55, 1.0 m wide, one light each; west side v 25.0 to 26.65, two lights (M).
- **Recess under the west part** (L and M): its upper storey ends at h 2.95, level with the main band's foot, and the ground floor stands back to v **27.4**, open to the north and the west. South of v 27.4 the west wall runs down to the ground.
  - The upper storey is smooth from u 0.75 on west, and so is the west wall down to the ground (M, the walk at 236 s).
  - Proof: lidar returns from the ground lie under the storey in to v 27.2. The walk of 6 July 2025 shows the glass front with its door at 236 s (crop 380, 470, 640, 610) and the glass of the west side running on past v 29.4 at 252 s.
  - Its wall: glass from u 2.3 to -1.2, uprights at 1.0 and 0.0, the door between them (0.3 m), level bars as in the small groups; ribbed wall west of that, where a bush hides it (S).
  - Floor in the paint of the one before the door leaves, h 0.30 falling to 0.25 at the open side; ceiling from h 2.95 at both open sides, rising 0.05 m a metre inward (chosen).
- **All glass and walls of the wing run on as skirt.** The real pavement there lies at h -0.3 to -0.45, and the drawn one at -0.1 or -0.4.

## South wing, shed

| Part | Plan | Height | Basis |
|---|---|---|---|
| South wing | u -4.4 to 23.0, v -31.3 to the hall | 5.22 at v -23.7 falling to 3.94, slope 0.1706 | L |
| Its walls | 0.3 m inside the roof's edge, trim 0.25 m high | plain, three doors 1.0 by 2.1 m on the south side at u 0, 9 and 18 | S |
| **Shed** | roof u -32.3 to -25.0, v 14.9 to 22.05, ridge along v 18.45 | ridge **4.37**, eaves 3.41 | L |
| Its roof | 24 lines from ridge to eave, 0.308 m apart and 0.07 m wide, `roof_white` at 0.72 | | M, the walk at 252 and 266 s |
| Its walls | ribbed like the hall (M on the gable, S on the long walls), 0.15 m inside at the eaves, 0.03 m at the gables (M, two frames), dark strips 0.12 m wide at the corners of both long walls (M), a roller door v 17.0 to 20.2, h 0 to 3.1, on the apron side | | M |
| Flat link behind it | u -25.0 to -22.3, v 15.2 to 21.3 | 2.57 | L |

# Butler Hangar

## Rulings

| Point | Ruling and reason |
|---|---|
| State | **As re-roofed in 2025:** blue sheets, both ends open, steel in view. Newest views: 15 December 2025 from the ground and the air, and a satellite's blue block of 22 December 2026 |
| Trusses | **Nine, 6.125 m apart,** not ten: "Trusses" has the proof |
| Doors, end walls | None. One looks straight through |
| Foot of the north side | As the lidar has it, the same on both sides. The 1.2 m of the dossier came from its camera; with nodes of both end trusses in the solve at most 0.7 m is left, on one short piece of the near arch |
| Museum aircraft, containers, fences | Left out by the owner's ruling |
| Floor | **Built,** see below |
| Obstruction lights | None |

## Ten things that must be right

1. **The curve:** flat over the middle, then turning down sharply over the last 4 m. Never a half circle.
2. **Open at both ends,** with daylight and ground seen through.
3. **Blue outside, pale grey inside.**
4. The trusses' lower edge is **a chain of straight pieces with two clear bends** low on each side.
5. The trusses reach the ground as slanting legs that stand off the wall.
6. Webs in threes: from each lower point two slanting bars and a shorter one between them.
7. The end truss stands back inside the shell's edge.
8. **It is dark inside,** darker than the ground outside, and brighter toward both ends.
9. Ribs run over the arch, from ground to ground. None runs along the hall.
10. A narrow pale blue line along the ridge.

## Shell

Length u **-25.3 to 25.3** (L). One closed shape: outer skin, inner skin 0.12 m inside it, both ends closed, both feet carried down to h -5.0.

| \|v\| | 0 | 3 | 5 | 7 | 9 | 11 | 13 | 15 | 16 |
|---|---|---|---|---|---|---|---|---|---|
| h, outer skin | **9.96** | 9.84 | 9.64 | 9.35 | 8.93 | 8.41 | 7.79 | 7.05 | 6.60 |

| \|v\| | 17 | 17.5 | 18 | 18.5 | 19 | 19.25 | 19.5 | 19.75 | 20.05 |
|---|---|---|---|---|---|---|---|---|---|
| h, outer skin | 5.95 | 5.55 | 5.05 | 4.45 | 3.70 | 3.20 | 2.65 | 2.00 | 0 |

- L: the median of the returns lies within 0.03 m of it at every v and along the whole length. Put a smooth curve through the points. At least 48 pieces over the arch, set closer from v 15 outward; smooth shading on both skins.
- **Edge strip** at both ends (M): a closed blue ring 0.33 m deep and 0.10 m thick, from the outer skin inward, its outer face at u 25.3.
- **Ribs** 0.41 m apart (M, drone photo, 48 m of the south side): relief, and in the colour a line 0.06 m wide at 0.80 of the paint. From ground to ground without a break.
- **Ridge line** (N none, F): a flush cell 0.30 m wide along v 0, in `blue_pale`, 7 to 13 L\* lighter than the blue (photo of 2025 from the air).
- Inside, the same ribs as relief only.

## Trusses

**Nine, at u -24.5, -18.375, -12.25, -6.125, 0, 6.125, 12.25, 18.375 and 24.5.**

- **Why nine:** 93 returns of the lidar got in under the edges, and those on the end trusses lie at u 24.5 on both sides. The photo along the hall fits a spacing of 6.1 m best, with 30 percent less misfit than at 5.44, and nine lower chords can be counted in the photo of the east end from 15 December 2025.
- All nine are alike, and alike on both sides.

**Lower chord,** a chain of straight pieces, middle line (L and M, half the returns within 0.05 m):

| \|v\| | 0 | 1.5 | 4.25 | 6.95 | 9.6 | 12.2 | 14.8 | 16.8 | 18.5 | 19.7 |
|---|---|---|---|---|---|---|---|---|---|---|
| h | 9.50 | 8.65 | 8.09 | 7.47 | 6.58 | 5.72 | **4.78** | **3.33** | 1.33 | 0 |
| Point | ridge | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | foot |

**Upper chord** follows the shell, its middle line 0.34 m inside the outer skin, down to the foot.

**Webs.** From each lower point one bar to the fork above on either side, and a middle bar between them. All upper ends lie on the upper chord at these v (M, 0.2 m):

| | Forks A to H | Middle bars from points 1 to 7 |
|---|---|---|
| \|v\| | 2.9, 5.8, 8.7, 11.5, 14.05, 16.85, 18.9 (h 3.0), 19.5 (h 1.35) | 1.45, 4.3, 7.3, 10.1, 12.8, 15.4, 18.1 |

- Point 1 goes to its middle and to A; points 2 to 7 each go to the fork before, the middle and the fork after; point 8 goes to G and H. That makes **22 bars on each side, 396 in all**.
- **Plates** (M, photos B2 and B3): one at each lower point 1 to 8 on both sides of all nine trusses, **144 in all**, in `steel`. Each is a flat closed box 0.60 m along the chord, 0.28 m high and 0.14 m thick along the hall, on the side toward the roof, turned to the chord's mean direction there. They are no trusses in GB4's count.
- **No plate comes out under the chord.** It runs from 0.031 m under the chord's middle line to 0.249 m over it, at point 1 from 0.011 to 0.291 m over it, since the chord bends up on both sides there.
- **The bar from point 7 to fork G is nearly level.** Its outer end lies 0.10 m farther in than the others', 0.41 m inside the outer skin: farther out it drew dots through the blue from 1 km (run 2, app).
- **Sections** (M, measured again on CC001 and CC003): lower chord 0.20 wide and 0.11 deep; upper chord 0.16 square; bars 0.08 square. Build each chord as one closed strip, each bar as a closed box ending inside both chords, cut on the slant.
- Legs run on to h -0.4, below the floor.

**Along the hall:**

- **Purlins** (M): straight beams from u **-24.65 to 24.65** (run 1: nearer the edge their undersides show through the strip), 0.10 wide and 0.18 deep, their upper side 0.01 m into the lining. One pair 0.25 m either side of the ridge, then one every 1.47 m measured along the arch, 15 on each side. **The two on each side that carry struts are deeper,** 0.17 wide and 0.27 deep: the ones at |v| 7.3 and 15.6 (photo of December 2025, run 1). **The lowest one on each side has a level underside,** and is 0.18 m wide where it meets the lining: at right angles to the lining its underside drew a line through the blue from 1 km (run 2, app).
- **Slanting struts** (M; their thickness F): square 0.15 m, from points 3 and 6 of every truss, on both sides, to the deep purlin above **in the middle of the bay**, where they meet the strut of the next truss. One in each direction along the hall, none beyond the end trusses. 64 in all. (Run 1: heads in the photo of December 2025 lie about 3 m from their truss, not 2.0.)
- **Two lamp boxes** 0.35 wide, 0.25 high and 0.30 m along the hall, **standing on** the lower chord of both end trusses, their lens toward the open end: v -4.45 and 4.8 in the east, -5.55 and 5.0 in the west (M, run 1: the photos of 2011 and December 2025 agree within 0.2 m; the brief had them under the chord at 5.3).

**How thick they look.** At 364 m a chord is half a pixel at 60 degrees and 2.2 at 15; a bar 0.4 and 1.6. That is the real thickness and it stays. What keeps them from crawling is tone:

- From the cab one looks down through the arch, so the bars stand before the lining, the floor and the ground beyond, never before the sky.
- **From the third truss on, steel is 3 to 6 L\* darker than the lining behind it.** The end truss is lighter than the hall. The eighth stands 6.9 m from the east end, in its light, and may be as light as the lining or lighter.
- If the field still flickers, bring `steel`'s inner tones closer to the lining. **Never thicken, thin or drop a bar.**

## Floor

**Without a floor the hangar has its own roof inside.** The app's satellite picture shows the cream roof of before 2025 on the ground, L\* 77 under a hall that must be dark.

- A closed slab between the inner skins, u -25.15 to 25.15, its sides at \|v\| 19.90 in the shell, in `floor_grey`: h **0.25** from u -15 to 15, falling to **0.20** at both ends, then from u 24.65 a ramp down to h -0.05 at u 25.15, and from there upright to the skirt.
- **From |v| 19.40 outward it climbs 0.22 m to the wall,** as the kerb in the photos does. A flatter climb showed through the blue foot from 300 m (run 2, app).
- The drawn ground lies between h -0.22 and +0.18 inside and at most +0.14 at the ends, in every setting, so the slab covers it up to the ramp, and the ramp runs into it. An upright front drew a dark band under both openings (app).
- The picture's roof leans out about 3 m before the west opening and shows there as a pale strip. **It stays:** no plate is laid outside the building.

## The light inside

- **The app does not darken the inside by itself.** By default buildings cast no shadow, so by day the sun shines through the roof onto the floor and onto the north side's inner face.
- So the shade is in the paint, as vertex colour, by the distance **d** from the nearer open end and by which way a face looks:

| d | 0 m | 3 m | 6 m | 12 m and more |
|---|---|---|---|---|
| **Sunny faces:** those that look up or south | 0.80 | 0.55 | 0.29 | **0.20** |
| **All others:** down, north, east, west | 1.0 | 0.85 | 0.72 | **0.62** |

- **The sunny row was lowered once in run 2,** from 0.37 and 0.27: in the app floor and north side stood at L\* 31 and 32.
- **Sunny** means that the part of the face's normal toward the sky, less its part toward v +, or its part toward v - is over 0.6; under 0.2 the second row holds, and between the two the tones blend. So the floor is sunny, the crown of the lining is not, and the low part of the north side's lining is.
- **`steel`:** faces that are not sunny take 1.0, 0.85, 0.72 and **0.29**; sunny ones the table's row. With the table's own 0.62 it stood 7 to 8 L\* over the lining deep inside, where every photo has it darker.
- **Purlins take the lining's rows,** though they are `steel`: darker, they drew dots through the blue. Two kinds of faces close behind the blue, which nobody sees, are 0.90 for the same reason: the upper chords' backs, and in the bend the purlins' sides toward the foot.
- **Cut lining, floor and purlins at these distances,** so that the tone can change there. Each truss has the tone of its own place.
- **Why two rows:** the app gives a sunny face 0.54 of its light and a shaded one about 0.20, and its tone curve crushes what is dark. One tone of 0.30 for all would put the shaded lining at L\* 7 beside a floor at 23. With the table floor and lining measure L\* 22 to 30 deep inside, steel 17 to 19 and the floor 47 at the ends, on a clear noon in December.
- **The measure:** deep inside, the photo of 15 December 2025 has lining, floor and steel at 0.09 to 0.12 of the light of the ground outside. The drawn apron measures L\* 61, and a tenth of its light is L\* 20.
- This goes under the look guide's limit of 0.60 for shade in recesses. It is the tone of the paint, as at the leaf steps in KSJC. With building shadows switched on the floor's middle measures L\* 18.
- Neither light nor a sun patch is painted on the floor.

# Footprint, OSM ids and the manifest

| Model | Replaces | Seen in the app for this brief |
|---|---|---|
| Vine Jet | **way/611738441** | One grey box over hall and both wings, 1.2 m too far west |
| Butler | **way/493526818** | One closed grey box, 3 m high |

- **Nothing else is hidden.** The neighbours stay: way/1020704180, way/1436844502 (the bus shelter, 4.5 m from the wing's corner), way/611738451, and the hangar way/493526821, which ends 5.5 m before Butler's west opening.
- The shed and the solar roofs over the parking lot are no part of either outline.

```json
{
  "id": "vine-jet-hangar", "modelFile": "vine-jet-hangar.glb", "scale": 1,
  "position": { "lat": 38.509428, "lon": -122.804742, "height": 0, "rotation": 89.6 },
  "replaces": ["way/611738441"]
},
{
  "id": "butler-hangar", "modelFile": "butler-hangar.glb", "scale": 1,
  "position": { "lat": 38.50782, "lon": -122.801939, "height": 0, "rotation": 89.25 },
  "replaces": ["way/493526818"]
}
```

# Materials

All opaque and single-sided. Metallic 0. "Sun" and "shade" are L\* on the app's screen at noon, worked out with the guide's factor; judge colour in the app only.

## Vine Jet: eleven

| Material | Used on | Base colour | Roughness | Reflection | Sun | Shade |
|---|---|---|---|---|---|---|
| `cream_ribbed` | Walls of hall, south wing and shed, leaves, jambs | `#CBC7B9` | 0.55 | 1 | 60 to 68, C\* 4 to 8 | 32 to 44 |
| `cream_plain` | Leaf steps at 0.55, soffits at 0.80, undersides, link | the same | 0.60 | 1 | the same | |
| `trim_white` | Roof edges, corner posts, uprights of the high windows; head's underside in a cream tint | `#DCDDDA` | 0.60 | 1 | 62 to 70 | |
| `roof_white` | Hall and shed roofs; skylights at 0.70; lines of the shed's roof at 0.72; **floor before the leaves at 0.16, its front at 0.55** | `#DCDDDA` | 0.90 | 1 | 64 to 72 | |
| `roof_grey` | Roofs of both wings, link | `#B4B9BC` | 0.90 | 1 | 50 to 58 | |
| `grey_ribbed` | Band and walls of the north wing | `#777A82` | 0.55 | 1 | 32 to 42, C\* under 8 | 14 to 26 |
| `grey_plain` | Smooth band face, smooth walls, awnings, downpipes, lamp boxes; strips at the band's edges at 1.0, awnings at 0.55, corner strips of the shed at 0.20, lamp boxes at 0.15, all else at 0.85 | `#868A92` | 0.60 | 1 | 34 to 44 | |
| `shop_glass` | All glass of the north wing | `#1E262B` at the foot to `#2A3338` at the head, frames `#C3C7CA` | 0.12 | 2 | 8 to 35 | |
| `hangar_glass` | High windows of the hall, upper windows of the wing's west part. No image | `#161C20` | 0.15 | 0.35 | 6 to 20 | |
| `solar` | Panel rows | `#3A414B` | 0.85 | 1 | 14 to 26 | |
| `door_lamp` | Three lenses | `#D9DAD8` | 0.40 | 1 | | |

| Where the colour comes from | Reading |
|---|---|
| Cream | Film of 7 June 2026: 0.98 of the light of the tower's white wall in the same frame, and 6 more in chroma. The low sun makes both yellow. In noon light on 6 July 2025 the front is `#AEB0AF`, nearly neutral. At noon its chroma is about 1. The dossier's `#E3DCC3` is that evening sun |
| Wing roofs | NAIP 2020 and 2022: 0.67 to 0.71 of the light of the hall roof |
| Grey band | 6 July 2025: 0.28 of the light of the hall's wall facing the same way |
| Shed roof | NAIP: as light as the hall's |

## Butler: seven

| Material | Used on | Base colour | Roughness | Reflection | Sun | Shade |
|---|---|---|---|---|---|---|
| `blue_ribbed` | Outer skin | `#6A97CC` | 0.50 | 1 | **40 to 56, C\* 26 to 36;** crown 40 to 56, C\* 22 to 31 | 16 to 30 |
| `blue_plain` | Edge strips | the same | 0.50 | 1 | the same | |
| `blue_pale` | Ridge line | `#8AB6E8` | 0.50 | 1 | 7 to 13 over the blue beside it, C\* 20 to 36 | |
| `lining` | Inner skin | `#C3C5C6` | 0.65 | 1 | | 16 to 28 deep inside |
| `steel` | Trusses, purlins, struts, lamp boxes | `#A9ADAF` | 0.60 | 1 | 42 to 54 at the ends | 3 to 6 under the lining deep inside |
| `floor_grey` | Floor | `#BDB8AE` | 0.90 | 1 | 42 to 52 at the ends | 16 to 28 deep inside |
| `lamp_lens` | Lamp boxes' lower face | `#C3C5C6` | 0.40 | 1 | | |

- **The blue is the one accent.** Photo in clear sun from above, 2025: `#5987BB`, L\* 55, C\* 32, beside concrete of L\* 59. In dull light on 15 December 2025: `#1C4772`, L\* 29, C\* 29. The base above comes out at L\* 48 to 50 on the crown and 55 on the flank that faces the noon sun, C\* 31 (run 2, app). Lighter would need a base close to pure light blue. On screen the chroma never passes 37.
- The crown is nearly level. Blue paint stays far below L\* 80 at any hour, so it keeps the wall's roughness.
- Contact darkening as in the guide's section 8 on every outside wall and on both skins' feet; `ground_shade` does it. On the wing's glass none.

## Images

| Model | Image | Holds |
|---|---|---|
| Vine Jet | Ribs, relief, 512 by 512 | Sixteen upright ribs in 4.93 m, strength 0.25; read by cream and grey alike |
| Vine Jet | Shop glass, colour, 512 by 512 | Five bays of three panes with their frames, the panes up to 3 L\* apart |
| Vine Jet | Shop glass, light, 512 by 512 | The same bays lit, two of the five at half over their whole height, frames black |
| Butler | Ribs, relief, 512 by 512 | Sixteen ribs in 6.56 m, strength 0.25 |
| Butler | Ribs, colour, 512 by 512 | White with sixteen lines 0.06 m wide at 0.80 |

- Sixteen halves evenly down to flat. All images are drawn by the script. Tangents only on the ribbed materials.
- At 60 degrees one of Butler's ribs is 1.9 pixels wide from the cab. If stripes or crawl show there, weaken line and relief, never the count.

# Night

No night photo shows either hangar. All of it is **S**.

| Light | Build |
|---|---|
| Vine Jet, three wall lamps | Lens 0.4 by 0.15 m on the box's lower front edge, turned 45 degrees down: (0.66, 0.70, 0.80) |
| Vine Jet, shop glass on the west, north and east side | **0.35 of neutral: (0.35, 0.29, 0.22)** at the head falling to 0.65 of that at the foot. Two bays in five at half of it, from head to foot. Frames 0 |
| Vine Jet, glass of the recess | Half the shop front's: 0.175 of neutral on every pane |
| High windows, the west part's upper windows, everything else | 0 |
| **Butler** | **Dark.** Its four lamps are built, but nothing shows them lit. No material glows |

- The shop glass stays under the terminal's pavilion, which has 0.70, and under every lit OSM window, L\* 68 in the cab's view.
- Expected with darkening on: cream walls L\* 10 to 18, roofs 15 to 19, blue 6 to 12 with C\* under 16 (measured in run 2: 12 and 15). The drawn OSM roofs measure 17 and walls 21. Butler reads as a dark hump.
- By day nothing glows. The still at noon proves it.

# Building and judging

## Traps to expect

- **Vine Jet's wings end behind the hall's wall.** Let each roof run 0.03 m into it and dive there, or it draws a line through the cream wall seen from the cab.
- **Awnings and lamp boxes** end 0.03 m inside the wall.
- **The band hangs before the glass.** The soffit is level with the band's foot, and the glass ends 0.03 m inside the soffit.
- **Butler's lining lies 0.12 m under a nearly level roof.** Look for dashes in the blue crown at 1 km and 300 m from 40 m up; the edge strip must cover the lining's end.
- **Many bars meet in one point.** Bars that share a node may cross inside the chord, but never lie in one plane with it: set the web 0.01 m off the chord's middle.
- **`measure.flicker` compares all pairs.** Sort by bounding box first: Butler has over 500 closed shapes.
- **Purlins cross upper chords.** They touch the lining and pass 0.03 m into the chord. Nothing floats.

## Budget

| Vine Jet | Triangles, about | Butler | Triangles, about |
|---|---|---|---|
| Hall, leaves, windows, awnings | 1,600 | Shell with strips | 1,500 |
| Solar, skylights | 300 | Nine trusses; their plates | 9,700; 1,700 |
| North wing with glass and posts | 1,600 | Purlins and struts | 1,400 |
| South wing, shed, link, lamps | 700 | Floor, lamps | 200 |

## Stages

Four runs, each of at most 100 calls.

| Run | Build | Judged on |
|---|---|---|
| **V1. Vine Jet, shape** | Every mass, opening, leaf, band, awning, window cell, slab and post, in plain greys | Stills V1 to V8; gates GV1 to GV9 |
| **V2. Vine Jet, look and app** | Images, colours, tones, night; install; lessons | All its stills; all its gates; "In the app" |
| **B1. Butler, shape** | Shell, strips, floor, trusses, purlins, struts, lamps, in plain greys | Stills B1 to B6; gates GB1 to GB8 |
| **B2. Butler, look and app** | Images, colours, the light inside; install; lessons | All its stills; all its gates; "In the app" |

## Stills

Cameras in u, v, h of each building's own frame. **Solved** ones go into `views.photo`: yaw anticlockwise from +u, size 1920 by 1080 unless said. Films are read at the given second with `-ss` before `-i`. Nothing of them is committed.

The cab cameras, V2 to V5, V7 to V9, B2, B4, B5 and B7 were tried in the app for this brief: none stands in a building. In the app the terminal's bench shelter covers the right third of V2, outside most of its crop. B3 stands inside the hall and is judged in Blender.

**Vine Jet**

| Still | Camera | Compare with |
|---|---|---|
| **V1. From the cab** | Eye -62.7, 51.1, 19.96; aimed at 0, 5, 6, 60 wide; and at -12, 22, 6 and 5, 40, 4, 15 wide. Day, dusk, night | The ten things. **The main view** |
| **V2. North wall and front** | Solved again on the whole building, 6 px: eye -55.42, 87.34, 1.51; yaw -66.06, pitch 1.03, roll -0.02; focal 1754; crop 0, 280, 1300, 600. Sun on bearing 200, 70 up | [Walk of 6 July 2025](https://www.youtube.com/watch?v=mhd3l5s0zXQ) at 252 s. Check: ridge 1061, 333; corner 867, 359; shed's apex 1123, 501 |
| **V3. Leaves and awnings** | Solved again, 6 px: eye -49.59, 68.85, 1.51; yaw -74.37, pitch 1.27, roll -0.32; focal 1714; crop 0, 240, 1000, 560. The same sun | The same film at 266 s. Check: ridge 787, 285; corner 509, 284; south eave 934, 420 |
| **V4. North wing** | Solved again, 5 px: eye -36.83, 59.93, 1.35; yaw -25.97, pitch 1.12, roll -0.18; focal 1760; crop 500, 200, 1920, 800. The same sun | The same film at 280 s. Check: road corner 591, 457; band's south end 1314, 389; west part's corner 1518, 356 |
| **V5. Front, square on** | Solved, 3.3 px: eye -204.43, 20.16, 3.82; yaw 2.84, pitch 2.26, roll -0.36; focal 1720; crop 1000, 480, 1500, 670. Sun on bearing 285, 18 up | [Departure film of 7 June 2026](https://www.youtube.com/watch?v=G4t1X10SkmU) at 116 s. Check: ridge 1241, 508; eaves 1023, 545 and 1467, 542 |
| V6. Plan | Straight down, 100 m wide, middle 0, 9 | NAIP 2020 and 2022: skylights, solar rows, wings |
| V7. Close | Eye -20, 62, 2; aimed at 5, 45, 2.5; 60 wide | The walk at 300 s: leaning band, soffit, frames, post |
| V8. From the air, south-east | Eye 70, -80, 45; aimed at 0, 0, 5; 60 wide | Solar, back, south wing |
| **V9. Same field** | Bearing 270 from the origin, 300 m, 5 and 40 m high, 25 wide; again 0.5 m aside; 1 km and 3 km, the last as a silhouette | Leaf steps, no crawl, low gable |

**Butler**

| Still | Camera | Compare with |
|---|---|---|
| **B1. From the cab** | Eye -304.5, 233.2, 19.61; aimed at -10, 5, 4; 60 and 15 wide. Day, dusk, night | The ten things. **The main view** |
| **B2. East end, square on** | Solved, 3.8 px: eye 91.77, 4.92, 0.67; yaw 183.43, pitch 2.43, roll 0.47; focal 2649; size 2000 by 656. Overcast | [Photo of March 2011](https://commons.wikimedia.org/wiki/File:Mad1.jpg). Check, lower points: 6 at 398, 275 and 1552, 281; far truss 712, 343 and 1388, 350. The steel is the same today |
| **B3. Through the hall** | Solved again in run 1, 14 px with both ends: eye 27.50, 3.36, 1.56; yaw 185.39, pitch 19.37, roll 1.46; focal 2999; size 4032 by 3024. Overcast | [Photo of December 2025](https://corvidsketcher.com/wp-content/uploads/2025/12/img_5584.jpg). It shows eight trusses, all but the easternmost. Check, point 6 of the far truss: 1221, 2347 and 2992, 2378; points 2 and 3 of the nearest one: 2516, 615 and 3336, 776 (the first camera missed these by up to 106 px) |
| **B4. Drone** | Solved again in run 1, 6 px with the nodes of both ends: eye 317.96, -93.60, 16.49; yaw 163.09, pitch -1.20, roll 0.19; focal 19881; size 3900 by 2490; crop 200, 1100, 3600, 1800. Overcast | [Photo of 15 December 2025](https://www.pressdemocrat.com/wp-content/uploads/2025/12/TPD-L-MADMADWORLD-121325-CC001.jpg). Check: lower points 1 at 2130, 1333 and 2310, 1333; points 6 and 7 of the far truss, north side, at 2170, 1472 and 2281, 1555 (the first camera missed that side by up to 40 px). The blue edge lies about 10 px, 0.15 m, under the model's: known |
| B5. West end, close | Eye -60, 40, 25; aimed at -20, 0, 4; 60 wide | Floor, legs, edge strip, tone inside |
| B6. Plan | Straight down, 70 m wide | Lidar: 50.6 by 40.1 m |
| **B7. Same field** | Eye -200, -3, 5, aimed at 0, 0, 5, down the lane between the hangars; 300 m on bearing 309, 40 m high; both 25 wide and again 0.5 m aside. 1 km from eye -1000, -3, 40, 15 wide; 3 km on bearing 270 as a silhouette | **Daylight straight through the arch.** Trusses hold their tone. From 300 m on bearing 309 at 5 m high other buildings hide it |

- **Light:** day is 13:00, sun on bearing 190 at 45 degrees; low sun on bearing 250 at 8. Night has no sun.
- **For the owner, from the app:** V1 and B1 by day, dusk and night in both widths, V4, V5, B2, B5, and one still from the cab with both hangars once both stand.

## Gates

On the GLB read back from disk, beside `measure.standard` and `hidden_levels`. A failed gate stops the installation. "Near" is within 0.10 m for L and N parts, 0.25 m for M and F, as built for S.

**Both**

1. Triangles at most 40,000; GLB at most 2 MB; Vine Jet 11 materials and 3 images, Butler 7 and 2; largest side 512 px.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1, faces within 0.02 m in one plane: 0 of each.
3. No writing: no image holds a pixel over C\* 15.
4. `manifest.json` after all KSTS scripts install, in any order: `tower`, `terminal` and whichever hangars stand; `cameraPosition` unchanged; `tower.glb`, `terminal.glb` and `card.webp` byte for byte the same. `check_scenery.py --strict scenery/KSTS` passes.

**Vine Jet**

- **GV1.** Extent: u -32.3 to 24.65, v -31.3 to 50.2, h -5.0 to 14.24.
- **GV2.** Rays down at u 0, 16 and v 10, -0.4, -9: 12.53, 14.24, 12.82. At v 22.7 and -23.5: 10.44.
- **GV3.** Rays down on the north wing at u 12 and v 30, 40, 49: 6.43, 5.18, 4.05; at u -2, v 26: 6.93. South wing at u 10, v -27: 4.65. Shed at u -28, v 18.45 and 15.5: 4.37 and 3.57. Link at u -24, v 18: 2.57.
- **GV4. Leaves:** level rays along +u at h 4 and v 11.8, 5.7, -0.4, -6.5, -12.6, -18.7 meet `cream_ribbed` at the six faces of the table, within 0.03. At h 8.8 all meet the front at -22.3. At v 16 and -22.5, h 4, the wall at -22.3.
- **GV5.** Rays down from h 5, 0.2 m before each leaf, meet the floor at 0.25 to 0.30.
- **GV6. Band:** level rays along +u at h 3.05 and v 32, 40, 48 meet `grey_ribbed` at u 2.05; at h 2.7, v 47.9 and 37.5 `shop_glass` at u 2.30. Along -v at u 12: band at v 50.18 at h 3.85 and at v 49.97 at h 3.05; glass at v 48.75 at h 2.5.
- **GV7.** West part: along +u at v 26, band at h 5.6, smooth wall at u -5.3 below h 5.4. In the recess at u -2.5, v 28.5: floor at 0.27, ceiling at 3.00; its wall at v 27.4, glass at u 0.5 and ribbed at u -3.
- **GV8.** Counts: 6 leaves, 14 awnings, 14 high windows, 4 upper windows in the west part, 10 skylights, 24 lines on the shed's roof, 13 solar slabs, 3 lamps, 3 posts.
- **GV9.** Nothing of the model at u under -32.4 or v over 50.3.
- **GV10.** Glow: `door_lamp` and the shop glass' image only. No `obstruction_light`. At the head of the shop front (0.35, 0.29, 0.22) or half of it, two bays in five at half, from head to foot; every pane of the recess at half; frames 0.
- **GV11. Four gates are proved by breaking them:** put all leaves in one plane (GV4 fails), make the band's foot follow the roof (GV6 fails), take the floor away (GV5 fails), light the recess like the shop front (GV10 fails).

**Butler**

- **GB1.** Extent: u -25.3 to 25.3, v -20.05 to 20.05, h -5.0 to 9.96 (the ridge line may stand flush).
- **GB2.** Rays down at u -20, 0 and 20 and \|v\| 5, 9, 13, 16, 18, 19.5: the outer skin's table, within 0.04.
- **GB3. Open:** a level ray along +u at v 0, h 5 from u -40 meets nothing up to u 40. So do rays at v 10, h 3 and v -14, h 2.5.
- **GB4. Trusses:** a level ray along +u at v 13.5, h 5.25 passes nine closed shapes of `steel`, their middles at the nine places within 0.02.
- **GB5.** Lower chord: rays up from h 0.5 at u 6.210, where the chord shows beside its plates, and \|v\| 4.25, 9.6, 14.8, 16.8 meet `steel` 0.02 to 0.12 m under the table's h.
- **GB6.** Counts: 396 web bars, **144 plates, 16 on each truss,** 9 upper and 18 lower chords, 32 purlins, 64 struts, 4 lamp boxes. **Pieces that float free: none. Ends of plates that come out under the chord: none.**
- **GB7.** Floor: rays down from h 1 at u 0 and v 0, 10, -18: 0.25; at u 24.5, v 0: 0.203. They meet `floor_grey`.
- **GB8.** Skins: a ray up from h 5 at u 3, v 2 meets `lining` 0.12 m under the outer skin; `lining` faces inward everywhere.
- **GB9.** Tones in the file: at u 1, beside the middle truss, the floor is **0.20** of its paint and the lining at v 0 is 0.62; at h 3 the lining is 0.20 on the north side and 0.62 on the south. At u 25 the floor is at least 0.77 and the lining's end piece at v 0 at least 0.98. The middle truss, met along +u at v 13.5 and h 5.25, is **0.29**. No tone is over 1.
- **GB10.** Nothing glows.
- **GB11. Three gates are proved by breaking them:** ten trusses at 5.44 m (GB4 fails), a wall in the east end (GB3 fails), the floor away (GB7 fails). Two more in run 2: one truss without plates (GB6 fails), the light inside left out (GB9 fails). One more since: the plates at point 1 as far out as the others (GB6 fails).

If a count disagrees with the tables above, the tables win: report it and correct the gate.

## Calibrations

**Measured once, written into `docs/modelling/ksts.md`, and no gate afterward.** One outside its range changes that paint or tone once, is measured again, and is recorded as it stands.

- L\* and C\* of every paint in sun and shade, in one load of the app.
- Distance from the lidar's returns to the nearest face: hall and wing roofs, Butler's shell, expected half within 0.03 m. The cuts are `b22v.npz` and `b22.npz` in the dossier's working folder.
- The outline's largest miss in each solved still, in pixels.
- Tone of Butler's truss field from the cab, stills 0.5 and 1 m apart: the same within 2 L\*.
- Triangles by part, GLB size, build time.

## In the app

1. **Ground first, and a gate.** Vine Jet's origin 35.36 with flattening on and 34.54 with it off; Butler's 35.71 with it on, and with it off 35.71 from the cab and 35.89 from above. Each within 0.10. A larger miss is reported before any height is changed.
2. A camera's `heightM` in a plan for `shoot.ts` is h + 4.94 for Vine Jet and h + 5.29 for Butler, with flattening on.
3. **Order:** the cab at 60 and 15 degrees at noon, with the sun under 10 degrees, at dusk, and at night with darkening on and off; then 40 m, 300 m, 1 km and 3 km; then straight down with the model off and on.
4. **Butler by day, twice:** with building shadows off, as by default, and on. Off: inside L\* 14 to 30, no sunlit patch on the lining or the floor's middle. On: darker still inside is right.
5. Daylight shows through Butler's arch from the lane of still B7, and the bars are seen before it. From the cab no line of sight passes both openings.
6. Sun: the ranges under "Materials". `roof_white` never over 80, low sun included. Cream walls at most 8 L\* over the lightest OSM wall facing the same way; the shaded OSM walls here measure 30 to 34.
7. **White and blue in one still:** neither is over its range because the other stands beside it. From 1 km the outline comes first, then the blue.
8. No line, dash or crawl on roofs, band, leaf steps, ridge or blue crown from the cab, at 300 m and at 1 km, two stills 0.5 m apart.
9. Ground line all round, flattening on and off: no gap, nothing floating, no pale picture under Vine Jet's opening or in Butler's hall.
10. **Known, reported with a still, not mended:** the satellite picture's own roofs lean out 3 to 5 m before Vine Jet's doors and 3 m before Butler's west end.
11. Neither OSM building shows. The neighbours still do.
12. At night no pane of the shop front is brighter than a lit OSM window, and the terminal's pavilion stays the brightest of the airport's own models.
13. Tower and terminal still pass their own views from the cab, since the airport is published as one.

# Chosen here

| Item | Build |
|---|---|
| Vine Jet: shop front lit at night | 0.35 neutral, two bays in five at half, from head to foot |
| Vine Jet: three wall lamps lit | Cool white, as at the KSJC hangars |
| Vine Jet: bays and doors of the road side, glass of the east side | 18 bays (measured since), two doors, five bays |
| Vine Jet: south wing's doors, soffits, its cream walls; high windows on the south and the back wall under the measured awnings | As given |
| Vine Jet: ground floor of the west part | **Recess**, as lidar and film show it, without the bush that hides most of it |
| Vine Jet: floor before the door leaves | h 0.30, dark, to the front's edge |
| Butler: dark at night, though it has lamps | No glow |
| Butler: shade inside held in the paint, under the look guide's limit for recesses | Sunny faces 0.80 to 0.20, others 1.0 to 0.62, steel 1.0 to 0.29 |
| Butler: floor slab over the old roof in the satellite picture | h 0.25, grey concrete |
| Butler: pale strip of the old roof before the west end | Stays |
| Butler: size of struts, ridge line, purlins' depth, thickness of the shell | As given |
| Butler: colour on the screen no lighter than the photo's | L\* 40 to 56 in sun, photo 55 |
| State after December 2025 (Butler) and 2 December 2026 (Vine Jet) | As described. Look for newer dated photos before release |

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| Is the shop front of the Vine Jet hangar lit at night? | **Weakly lit.** It is a glass front beside the terminal's road, 65 m from the cab | All dark; or lit like the terminal's pavilion |
| Is the Butler Hangar lit at night? | **Dark.** Its lamps are proved, but no photo shows them burning | A soft pale glow on the lining at both ends |
