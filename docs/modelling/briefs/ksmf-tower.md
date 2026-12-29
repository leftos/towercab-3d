# Brief: KSMF control tower and base building

Issue TC3D-628 (Model KSMF: control tower and base building). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the [KSMF dossier](../dossiers/ksmf.md). Read [the modelling guide](../README.md) and the lessons from [KOAK](../koak.md#control-tower) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is measured for this brief from the lidar, a solved photo or the running app. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No logo, no lettering, no flag, no sign.
- **The present tower, though a new one is planned** for about 2030. This is the orchestrator's decision of 25 December 2026, after the owner's choice in the same case at KSJC. It is open to the owner.
- This item is the tower, its base building and the earth bank. Terminal B and Parking Garage 2 are later items.

| | |
|---|---|
| Script | `scripts/scenery/ksmf/tower.py`, started from `scripts/scenery/ksjc/tower.py` on the branch `tc3d-543` |
| Helpers | That script needs `Look`, `lightness` and `farthest` in `scripts/scenery/common/measure.py`, which only `tc3d-543` has so far. Take that branch's file as it is, never a second version |
| Output in `scenery/KSMF/` | `tower.glb`, `role: tower`, and `card.webp` |
| Origin, at ground level | Shaft's axis, 38.690610, -121.590995 |
| Real ground there | 7.15 m elevation: the car park in front |
| Blender +X is **u**, bearing | 46.0, along the front of the base building |
| Blender +Y is **v**, bearing | 316.0, toward the car park |
| Manifest `rotation`, and the axis for `views.at` | 46.0 |

Heights are metres above the tower's ground.

## Rulings

| Point | Ruling and reason |
|---|---|
| Eye height | **40.2 m above the ground.** Inferred: cab floor 38.7 m and the FAA's 1.52 m from floor to eye. See "Eye height and manifest" |
| Manifest height | **39.0**, worked out from the ground the app draws (D), not the dossier's older 39.15 |
| Earth bank | **Part of this model.** The app's terrain is flat there with flattening on and off (D), so nothing clashes. See "The earth bank" |
| Red lamps | **Two, steady, on the roof corners at bearings 64 and 208.** Chosen. See "Night" |
| OSM buildings | **Hide way/399084361 and way/940722021.** The app draws only the first (D) |
| Window bars | **Each bar runs in one line for the eye from the ceiling to under the sill of the [tower cab](ksmf-cab.md),** and ends at 38.76 m behind the cab's lining, so that none ends in mid-air for the controller. Lesson from KSJC's review |
| Dark glass beside dark wall | **The shaft has no windows and no strip.** The lesson from KSJC's review goes to the recess under the front beam: its glass reflects little and lies at most 6 L* from the wall beside it |
| Walkway deck | **A closed plate,** though the real one is open grating. Cut holes would flicker and cost the budget |
| Front beam | **4.35 m is the top of the beam,** and the handrail stands at 4.7 m. The dossier had taken the beam for the rail (D) |

## What a controller and a pilot notice

| Camera | What decides the look |
|---|---|
| **In the cab** | Clear glass with thin bars, the rail 18 degrees down and the deck from 29. The deck hides the ground from 45 to 73 m away. Base building and bank show only beyond 42 degrees down, through the undrawn shaft |
| **Same field and car parks** | A slim beige five-sided shaft and a wider cab in two faded red bands with dark glass between them, over a dark ring |
| **On the approach, 1 km and more** | A pale post with a dark and red head |

## Five things that must be right

1. **Five sides everywhere:** shaft, walkway, cab and roof, all turned the same way.
2. **A shaft that hardly flares,** 0.25 m on each side, over its last 5 m only.
3. **Two faded red bands with the glass between them,** the upper one half as high again as the lower.
4. **A dark walkway ring wider than the cab.**
5. **A base building sunk to its roof in earth,** open only at the front.

# The tower

## Levels

**a** is the distance from the axis to the middle of a side. The five sides look along bearings 28, 100, 172, 244 and 316. A corner lies 1.236 a from the axis, at bearings 64, 136, 208, 280 and 352. In u and v the corners lie on (0.951, -0.309), (0, -1), (-0.951, -0.309), (-0.588, 0.809) and (0.588, 0.809).

| Height | a | What | Basis |
|---|---|---|---|
| 43.1 m | 4.75 | Roof rim, outer edge, top of the upper red band | L, M |
| 43.1 m | 4.60 | Roof rim, inner edge | S |
| 42.75 m | 4.00 | Roof deck, outer edge | L, a S |
| 42.65 m | 0 | Roof deck, middle | S |
| 41.8 m | 4.33 | Foot of the upper red band, glass head | M |
| 39.55 m | 3.70 | Glass foot, top of the lower red band | M |
| 38.7 m | 3.55 | Foot of the lower red band | M |
| 38.7 m | 3.20 | Head of the set-back wall | F |
| 37.35 m | 3.20 | Foot of the set-back wall, on the deck | F |
| 37.35 m | 5.20 | Walkway deck, outer edge | L, M |
| 37.2 m | 5.20 | Foot of the deck's edge | M, within 0.1 m |
| 37.2 m | 3.15 | Soffit meets the shaft | M |
| 36.0, 35.0, 34.0, 33.0 m | 3.08, 3.02, 2.97, 2.93 | The flare, a soft curve | M at both ends |
| 32.0 m | 2.90 | Flare begins | M |
| 7 m | 2.95 | Shaft | L, M |
| Ground, and 3 m down as the skirt | 2.95 | Shaft | L |

- **From the skirt to the roof deck it is one closed shape, with no floor or cap inside.** Hard edges between the five sides, smooth shading up and down the flare.
- **Glass and lower band share their five points at the sill.** No ledge, lip or gap.
- **Ceiling:** the dark underside of a closed slab. Its edge stands at 42.2 m, a 3.85, and it rises to 42.35 m at a 2.4 and to a point at 42.45. The slab's top is at 42.55, under the roof deck.
- **Panes:** two on each side, ten in all, each flat (M).

## Window bars

- Ten: one in the middle of each side, 0.15 m wide (M, 0.12 to 0.19), and one on each corner, 0.10 m wide (F: both photos show hardly any corner post). All 0.10 m deep, closed boxes in `steel_brown`.
- **Each runs in one line for the eye, from the ceiling's edge to 38.76 m, behind the lining of the tower cab.** Over the glass head a second box leads on to the ceiling, moved toward the axis as at KSJC. Below the sill the bar goes on behind the lower red band, between it and the cab's lining: a middle bar at a 3.47, from 38.76 to 39.505 m, a corner bar by the same formula, at r 4.27. Further in, or down to the deck, they would come up through the cab's consoles.
- The controller sees through band and wall, since their backs are not drawn. A bar that stopped at the sill would hang in the air there. From outside, band and wall hide the lower part.
- A middle bar has a pale strip 0.09 m wide in `#A59A89` up its outer face, between two edges of steel (M: pale in both photos). Corner bars are plain steel.
- Over the sill the middle bars stand 0.03 m proud of the glass and the corner bars 0.01 m. Below it they lie wholly behind band and wall. No level end lies close behind either: cut the foot on the slant.

## Bands and set-back wall

- **Upper band:** four panels to a side, level joints none, upright joints 0.04 m wide in the image (M). **Lower band:** the same four.
- **Pale lines:** a strip 0.08 m high in `#A59A89` at the foot of the upper band and at the top of the lower one, as flush cells (M: both photos show a thin pale line along the glass).
- **Set-back wall:** plain concrete with two upright joints to a side. The photos show panels, openings and a door there that cannot be told apart. No door is modelled (S).

## Walkway

| Part | Build | Basis |
|---|---|---|
| Posts | Thirty, 0.06 m square: one on each corner and five between on each side, 1.25 m apart, a 5.15 | D, FAA figure |
| Rails | Top rail 0.06 m at 38.5 m; one lower rail 0.05 m at 37.95 m | L, M; the real one has four or five thin rods |
| Beams under the deck | Under each post, 0.10 m wide, from 37.2 down to 37.12 m (37.09 at the corners), from the shaft to a 5.05, shaded to 0.6 | D, FAA figure; depth and shade chosen |

- The deck runs in to the set-back wall and shares its foot. Undersides of deck and beams keep 0.03 m apart from every other level face.
- The pale boxes, floodlights and cables on the walkway are left out.

## Shaft faces

- **Level joints** all round at 36.3, 33.75, 31.1, 28.5, 25.95, 23.4, 20.8, 18.2, 15.65, 13.05, 10.45 and 7.8 m. Those at 28.5, 20.8 and 18.2 are filled in from the even step (I), the others are M. The 36.3 is new here (D, both photos, within 0.25 m).
- **One upright joint** down the middle of each side, with a photo as its source: 0.88 of the wall's colour, 0.04 m wide.
- **Four vents** on the north-west side, middle at u -0.25, just right of the upright joint for a viewer in front. Centres at 28.0, 22.9, 17.6 and 12.3 m (M). Each is a small hood 0.65 m wide and 0.5 high, standing out 0.35 m, its top falling outward (D, FAA figure).
- The other four sides have no vents (S for south and east). No door or window.

## Roof

- **Five-sided box** in the middle, a 1.0, from the deck to 43.45 m, sides the same way as the roof (L).
- **Whips:** square bars 0.06 m thick, feet inside the rim's wedge or in the deck. Good to about 1 m in plan (D from the photo of October 2026, F for which side of the roof).

| u, v | Tip | u, v | Tip |
|---|---|---|---|
| -3.4, 4.0 | 45.6 | 3.1, -3.2 | 46.2 |
| -4.3, 1.3 | 45.9 | -3.6, -2.9 | 45.8 |
| 3.5, 1.1 | 45.9 | | |

- **Whips on the walkway's posts,** 0.05 m thick, foot on the deck: at u, v 3.75, 5.15 to 40.2 m; -2.0, 5.15 to 39.7; -5.4, -0.8 to 40.1; 6.05, -1.95 to 39.7; -3.75, 5.15 to 39.9 (D, tips within 0.4 m). Move each to the nearest post. All end below the controller's horizon.

# The base building

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main roof | u -17.2 to 17.0, v -5.6 to 22.15 | A ridge along u 0: 3.67 m there and 3.45 at u -13 and 13. From v 14.15 it rises toward the front beam, by up to 0.24 m, and outward of u -13 and 13 slightly toward the blocks | D, lidar; the back edge L and N; the rises chosen |
| Front beam | Face at v 22.8, u -16.1 to 16.1, 0.3 m thick at the top; its ends turn back to the raised blocks at v 19.9 | 2.25 to 4.35 m | L top, M foot |
| Handrail on the beam | 0.05 m, posts every 2.42 m from u 15.1 | Top 4.7 m | D |
| Raised blocks | u -17.2 to -15.1 and 14.9 to 17.0, v 8.3 to 19.9 | 5.6 m, a level joint at 4.35 | L, M |
| Low box beside the shaft | u -1.3 to 0.7, v 3.6 to 7.5 | 5.6 m | L |
| Plant | u -14.7 to -12.2, v 1.7 to 5.1 | 5.25 m | L |
| Lower plant | u -11.4 to -9.0, v 1.8 to 4.9 | 4.85 m | L |
| Small box on the south corner, wholly on the roof | u -17.15 to -15.25, v -5.4 to -3.5; its west side is -17.23 in the lidar, built just inside the wall | 4.0 m | L |

- **The shaft comes through the roof.** Cut the roof along the shaft's outline and end it 0.03 m inside the shaft's wall.
- **The beam's inner face leans,** from 0.3 m behind its front at the top to 0.65 m at the roof. So the roof begins 0.65 m behind the front. The roof also rises toward the beam, in two steps, which turns its edge away from the viewer, so that the app's anti-aliasing draws fewer dashes through the beam (look guide, section 5).
- Where two boxes overlap, their hidden faces differ by 0.03 m.
- The orange-red box on a post on the east block, wall lamps, pipes, cameras and cables are left out.

## The front

The recess under the beam, seen from the car park. Places along u are good to 0.5 m.

| Part | Build | Basis |
|---|---|---|
| Soffit | From the beam's foot at 2.25 m to 2.30 at the back | M, S |
| Back wall | v 20.9, 1.9 m behind the beam's face, from u -14.9 to 14.9 | D, 1.4 to 2.4 m |
| Four piers | Upright concrete fins 0.4 m wide, front at v 22.4, to the back wall, centres at u 6.85, 0.6, -5.7 and -12.0 | D |
| Glass | In the four eastern bays, 2.9 m wide, 0.3 to 2.05 m, each with one upright bar in its middle: u 7.85 to 10.75, 1.4 to 4.3, -5.0 to -2.1 and -11.5 to -8.6 | D |
| Rest of the back wall | Concrete behind the first bay east of u 10.75, dark elsewhere | D |
| Floor | `dark_gap`, 0.30 m at the back falling to 0.25 at v 22.8, its front running down as the skirt | Look guide, section 8 |
| Side door | Brown double door, flush, in the east block's side at u 17.0, v 17.4 to 19.2, up to 2.25 m | M |

- **Glass and dark wall read as one dark band.** The glass has reflection 1 and roughness 0.60, and its tone lies at most 6 L* from the dark wall beside it in every still. KSJC's first strips failed this: glass that reflects 22 percent stood out as pale windows. The bars are flush cells of their own.
- The dossier had put the wall "about 1 m or more" back. The frames fall between the piers only with 1.4 to 2.4 m.

## Stairs

- Two, up the bank beside the raised blocks (L for the slope, F for the width). Each climbs from the ground at v 17.4 to 3.5 m at v 9.5.
- **East:** u 17.03 to 20.0. **West:** u -21.3 to -19.0.
- Closed shapes with 21 equal steps, in `base_concrete`, standing 0.08 m proud of the bank at their foot. No handrails.

# The earth bank

## What the app draws there

Measured in the running app for this brief, on the main branch's build of 25 December 2026 after its tiles were loaded afresh, at 255 points from u -40 to 40 and v -40 to 30, above sea level:

| Terrain flattening | At the axis | Everywhere on that field |
|---|---|---|
| On (default) | **7.01 m** | 6.99 to 7.03 m |
| Off | **6.79 m** | 6.73 to 6.83 m |

- **The app's terrain has no bank, on or off.** The federal height service agrees: 7.3 m on the axis and on the bank (dossier). So the model brings the bank, and there is only one.
- The satellite picture there is flat too: the bank's earth, its bushes and the flyover are painted on level ground.

## Build

One closed shape in `bank_earth`, round three sides of the base building. Heights from the lidar with the bushes taken out, in metres. A dash is the building.

| v | u -28 | -24 | -20 | -16 | -12 | -8 | -4 | 0 | 4 | 8 | 12 | 16 | 20 | 24 | 28 | 32 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 16 | 0 | 0.3 | 0.3 | - | - | - | - | - | - | - | - | - | 0.6 | 1.0 | 1.0 | 0.7 |
| 12 | 0.1 | 2.0 | 2.1 | - | - | - | - | - | - | - | - | - | 2.4 | 2.5 | 2.2 | 1.4 |
| 8 | 0.9 | 3.3 | 3.4 | - | - | - | - | - | - | - | - | - | 3.4 | 3.4 | 3.1 | 1.5 |
| 4 | 2.2 | 3.2 | 3.4 | - | - | - | - | - | - | - | - | - | 3.4 | 3.4 | 1.5 | 0 |
| 0 | 2.2 | 3.3 | 3.4 | - | - | - | - | - | - | - | - | - | 3.4 | 1.5 | 0 | 0 |
| -4 | 2.0 | 3.3 | 3.4 | - | - | - | - | - | - | - | - | - | 2.4 | 0 | 0 | 0 |
| -8 | 0.1 | 2.0 | 3.1 | 3.4 | 3.4 | 3.4 | 3.4 | 3.4 | 3.4 | 3.4 | 3.4 | 2.4 | 0 | 0 | 0 | 0 |
| -12 | 0 | 0.1 | 2.0 | 2.9 | 3.1 | 3.2 | 3.3 | 3.3 | 3.4 | 3.3 | 1.5 | 0 | 0 | 0 | 0 | 0 |
| -16 | 0 | 0 | 0.1 | 1.7 | 2.5 | 2.7 | 2.9 | 3.0 | 3.1 | 1.5 | 0 | 0 | 0 | 0 | 0 | 0 |
| -20 | 0 | 0 | 0 | 0.2 | 1.8 | 2.1 | 2.4 | 2.6 | 1.2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| -24 | 0 | 0 | 0 | 0 | 0.2 | 1.5 | 1.7 | 0.8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| -28 | 0 | 0 | 0 | 0 | 0 | 0.3 | 0.5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

- **Toe, where it meets the ground:** u, v (-23.5, 17.5), (-29, 12), (-31.5, 4.6), (-31.8, -3), (-27.1, -9.5), (-18.2, -18.2), (-14, -22.1), (-10, -29), then along the flyover v = u - 27 to (38, 11), and back by (34.2, 18.5) to (22.5, 19.18) (L). In front of the side door it is cut back to the stairs' foot, so that the door is not buried (chosen).
- **Against the walls** it stands at 3.35 m, 0.1 m under the roof's edge, and goes 0.03 m into the wall. At the raised blocks it follows the stairs.
- **At the flyover it slopes to the ground over 5 m** (S). In truth it runs level into the flyover's wall, 19 m from the axis at bearing 90. The app draws no flyover, so a level bank would end there in a cliff.
- **At the building's east corner the flyover is only 3.1 m off.** There the toe goes 0.4 m out past the line v = u - 27, from u 14 to 25, and the bank stands at 2.4 m at (16, -8) and (20, -4), so that the slope stays under 45 degrees (S). The lidar has 3.4 to 4.4 m at both.
- Smooth shading over the slopes, lit as if they sloped half as much: each normal lies halfway between the slope's own and upright. At most 600 triangles. No bushes, fences, lamp posts, kerb or paving.
- **This is the one ground piece the look guide's section 8 does not foresee.** It is raised earth with a lidar source, not a plate: nothing of it lies flat on the ground outside the toe.

## The rule for one bank, whatever the terrain does

1. **The slope goes on below zero** at its own steepness to -0.5 m, and from there a wall runs straight down to -3.0. Whatever the drawn ground is, within 0.5 m, it cuts a slope and not an edge.
2. **Model zero is the car park, never the bank.** The app sets the model on its ground at the axis. That is right only while the ground there is as low as the car park.
3. **Measure before installing, flattening on and off:** the ground at the axis, at u, v (0, -12) and (-24, 0) on the bank, and at (0, 28), (-36, 0) and (-24, -24) on the car parks.
4. **All within 0.3 m of each other: keep the bank.** That is the case today, in both settings.
5. **Bank points over 0.3 m higher than the car parks: the terrain has gained a bank.** Then build with the bank left out by one switch at the top of the script, `BANK = False`, and set `position.height` to the car park's ground less the axis' ground. Report it. Never ship both.

# Eye height and manifest

## Why 40.2 m

- **The FAA assessment's "cab eye level" of 125 ft, 38.1 m, cannot be the eye.** The glass begins at 39.55 m in two photos from opposite sides (M).
- Taken as the floor, as at KSJC, it gives an eye at 39.6 m: level with the sill. So the floor is higher.
- **The floor is taken as the foot of the lower red band, 38.7 m** (I). With the FAA's 5 ft from floor to eye that gives 40.2 m, 0.65 m over the sill and 1.6 m under the glass head. Good to 0.5 m.

## The app's numbers

The app adds `cameraPosition.height` to its own field elevation, 27 ft (8.23 m, `airports.json`).

| Terrain flattening | Ground at the tower | Eye in the model at height 39.0 |
|---|---|---|
| On (default) | 7.01 m | **40.22 m** |
| Off | 6.79 m | **40.44 m** |

- Both lie in the glass, 39.55 to 41.8 m, with 0.67 m to spare below and 1.36 above.
- The drawn ground lies 0.14 m under the real one by default and 0.36 m with flattening off. The skirt covers both.
- Measure both again on this branch when the model is installed.

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 38.690610, "lon": -121.590995, "height": 0, "rotation": 46.0 },
  "replaces": ["way/399084361", "way/940722021"]
}
```

- `cameraPosition`: `{ "lat": 38.690610, "lon": -121.590995, "height": 39.0, "heading": 2.0 }`. The heading looks between two window bars, with the eye on the axis: the bundled 27.5 looks straight at the bar at bearing 28. The bundled height, 46.3 m, is the tip of the whips and is not used.
- Use `install` in `scripts/scenery/common/manifest.py`. It writes a new `scenery/KSMF/manifest.json`. No `removes`, no `flashingLight`.

## OSM buildings

| Id | In the app today (D, still from straight above) | Model |
|---|---|---|
| way/399084361, base building | Drawn as a grey block with windows, its edges on the real building within 1.5 m | Covers it: walls, front beam and recess floor |
| way/940722021, tower outline | **Not drawn** | Hidden all the same: its outline lies 8.9 m west of the shaft, so a second tower would stand there if the app ever drew it |

Neither covers anything else. The satellite picture shows the cab lying on the roof and on the bank's edge, and roof and bank cover it. The tower's painted shadow on the flyover stays.

## View from inside the cab

Degrees from the horizon at the middle of a side:

| Seen | Flattening on, eye 40.22 | Flattening off, eye 40.44 |
|---|---|---|
| Ceiling edge | 27 up | 25 up |
| Glass head | 20 up | 17 up |
| Glass foot | 10 down | 13 down |
| Top rail | 18 down | 21 down |
| Deck's outer edge | 29 down | 31 down |
| Deck's inner edge | 42 down | 44 down |

**Must not be seen between 25 degrees down and 15 up:** any part of the bands or the set-back wall, a line at the sill, the inside of shaft or soffit, whips or lamps through the ceiling. Bars, rails, posts, the walkway's whips and the deck are right.

# Materials

Eleven, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shaft_concrete` | Shaft | `#B4A997` | 0.90 | 1 |
| `base_concrete` | Set-back wall, beam, blocks, piers, stairs, base walls | `#A99E8D`; pale lines at the glass `#A59A89` by a strip of the sheet | 0.90 | 1 |
| `red_band` | Both bands | `#A8746A`, joints `#5F453F` | 0.75 | 1 |
| `cab_glass` | Cab panes only | `#151B1B` at the foot to `#283432` at the head | 0.10 | 2 |
| `base_glass` | Glass in the recess | `#33383A` | 0.60 | 1 |
| `steel_brown` | Window bars, deck, its edge and beams, posts, rails, side door | `#635753` | 0.85 | 1 |
| `matt_top` | Roofs | Base roof `#EBEBE8`; cab roof and rim `#BDB4A9` by vertex colour | 0.90 | 1 |
| `pale_box` | Plant, low boxes, vents, handrail | `#B9BDBF` | 0.85 | 1 |
| `dark_gap` | Ceiling, recess soffit, dark back wall and floor, whips, lamp posts | `#3A3C3E`; whips and lamp posts `#7F858A` by a strip | 0.90 | 1 |
| `bank_earth` | The bank | `#DDD3C8` | 0.95 | 1 |
| `obstruction_light` | The lamps, nothing else | `#C4756F` | 0.50 | 1 |

**Why these differ from the photos' own colours.** The app darkens dark paint strongly (look guide, "The app's tone curve"). Each base is worked back from its tone beside white or concrete in the same photo and light. The worked-out column uses the guide's factor of 0.58; KSJC's white came out lighter than that, so expect 3 to 5 L* more.

| Part | Photos, sun | In the app, sun, worked out | Pass |
|---|---|---|---|
| Shaft | `#BBA68C`, L* 69, C* 17; `#B4AB97`, L* 70, C* 11 | L* 51, C* 10 | L* 48 to 62, C* 7 to 13 |
| Red bands | `#E29787`, C* 33; `#8B5D56`, C* 21 | L* 35, C* 26 | L* 30 to 46, C* 18 to 30, at least 10 L* under the shaft |
| Steel | `#433D3E` | L* 19, C* 11 | L* 10 to 28, C* 13 at most |
| Cab glass | `#29363B` in shade | The sky decides | L* 5 to 25 |
| Bank | App's own picture beside it: `#8F8481`, L* 56, and `#9E918A`, L* 61 | L* 56, C* 5 | Within 6 L* of the picture beside the toe at noon, 10 in low sun |
| Base roof | White in NAIP | L* 65 to 70 | Never over 80 |

- **Shaft and bands are over C* 8 by source:** two photos from two dates and cameras show a warm beige and a faded brick red. The two photos disagree on how red the bands are, and the paint sits between them.
- **Judge colour in the app only,** and change only the base that misses.
- **The bank's colour is chosen to sit beside the drawn ground. It is not a measurement.** NAIP reads the bare soil as about `#978167`. Built so, the bank stands at L* 42 to 43 beside ground at 63 to 69, with a hard seam all along its foot.
- The base roof and the cab roof are read in NAIP (dossier, "Materials and colours").

## Images

- **Five:** a shaft tile, colour and relief, 512 px, that wraps both ways; one trim sheet, colour and glow, 1024 px; an earth tile, colour, 512 px.
- **Shaft tile:** one half of a side by one course of 2.6 m, a level joint at its foot, the upright joint at one edge, faint level board marks in the relief. Rows are cut at the real joint heights. The course below 7.8 m is stretched to the skirt, so that no joint nobody has seen is drawn there.
- **Earth tile:** 8 m, soft mottling in two sizes with amplitudes 0.18 and 0.13, a standard deviation of 2.3 to 2.6 L* on the screen, like the soil in the satellite picture the app draws. NAIP has 3.2 on bare soil. No single mark can be picked out at 300 m.
- **Streaks:** faint upright ones under the tops of beam and blocks, 5 L* at most, on the sheet. The photo's are far stronger; the look guide's limit on weathering wins.
- Contact darkening as in the guide's section 8 on walls that meet the ground. **None on the bank, and none where a wall meets the bank's top** but a fade of 0.85 over 0.5 m. Glass and lamps take none. Tangents wherever there is a normal map.

# Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image. **No night photo was found: all of this is chosen, not measured.**

| Part | Light |
|---|---|
| Cab glass | (0.044, 0.041, 0.038), `#3B3937`, at the foot to (0.030, 0.028, 0.026), `#302F2D`, at the head; bars 0 |
| One bay of glass in the recess, u 1.4 to 4.3, taken as the entrance | 0.40 neutral, (0.40, 0.336, 0.256), `#AA9D8A`, bar 0 |
| Everything else | 0 |

- **Red lamps.** The obstacle file says only that the tower is lit red. Neither day photo shows a lamp that can be told from the other small things on the roof.
- **Build two,** each one ball 0.5 m across, centre 44.0 m, on a post 0.08 m thick, on the roof's corners at bearings 64 and 208: u, v 5.0, -1.6 and -5.0, -1.6. Both clear the middle box, so from afar at least one shows from every side. Steady, emissive (1.0, 0.05, 0.02).
- The red bands must not glow. They are the brightest paint by day and among the darkest walls at night.

# Building and judging

## Budget

| Part | Triangles, about |
|---|---|
| Shaft, cab, bars, walkway, rails | 3,500 |
| Whips, lamps, roof | 700 |
| Base building, stairs, front | 2,000 |
| Earth bank | 600 |

**Aim for 7,000; the limit is 60,000. The GLB stays under 5 MB, aim 1. Eleven materials, five images, none over 1024 px.**

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Block-out | Every level, base masses, bank. One grey | Stills 1, 2, 9, 10 |
| 2. Detail | Bars, ceiling, walkway, recess, stairs, whips, vents | Stills 1 to 6 |
| 3. Materials and night | Images, colours, glow, lamps | All stills |
| 4. In the app | Install, measure grounds and eye | "In the app" |

## Stills

**Solved** cameras go into `views.photo` as given: eye in the model's metres, yaw anticlockwise from +X. The photos lie in `X:/dev/towercab-3d.wt/_kept/ksmf-544-dossier/ph/p4/i.jpg` and `ph/fig/i.jpg`. A missing file is fetched again from its link in the dossier.

| Still | Camera | Compare with |
|---|---|---|
| **1. The photo's own view** | Solved: eye -290.47, 38.99, 21.29; yaw -19.02, pitch 1.40, roll -0.78; focal 3818 px on 3704 by 2083; crop 940, 780, 1260, 1500 | Photo P-4, 23 October 2026. **The main view:** outline, bands, glass, walkway. A tree hides the lowest metres. Sun on bearing 150. Check: the roof corners at bearings 280 and 208 fall on pixels 1025, 852 and 1118, 851 |
| 2. Second photo | Solved: eye 28.94, 39.68, 1.48; yaw -134.72, pitch 16.55, roll -0.67; focal 1262 px on 1214 by 1275; optical centre at pixel 626, 719, so `shift` (-0.0155, 0.0673) | FAA assessment, figure 1-2. Underside of the walkway, vents, block, stairs, beam, piers. Ignore its blue. Sun on bearing 80. Check: the roof corners at bearings 352 and 64 fall on pixels 464, 60 and 334, 119 |
| **3 to 6. From the cab** | Eye 0, 0, 40.22; bearings 27.5, 117.5, 207.5 and 297.5; 10 degrees down, 60 wide | "View from inside the cab" |
| **7. 300 m by day** | Bearing 215, 300 m, 5 m high, aimed at 20 m, 15 degrees wide | The tower as seen from the open side |
| **8. Night** | Still 7's camera at night, and bearing 290, 1 km, 40 m high, 10 degrees wide | Two red lamps, dark cab, one lit bay |
| 9. Plan | Straight down, 80 m wide | The NAIP photos and the lidar's outline: base outline, stairs, toe of the bank |
| 10. Across the field | 3 km on bearings 215 and 305, 10 m high, as a silhouette | Slim post, wider head, whips |
| 11. The bank | Bearing 170, 60 m, 12 m high, aimed at 0, -8, 2 m, 60 degrees wide | Earth up to the roof, soft slopes, no cliff |
| **12. The card picture** | Bearing 290, 105 m, 25 m high, aimed at 21 m, 50 degrees wide, sun in the south-west; **640 by 360**, WebP, at most 150 KB | Whole tower, front and bank in one picture. Taken again when Terminal B stands |

**For the owner, from the app:** stills 1 (without its roll), 3 to 6, 7, 8 and 12. The others are the reviewer's.

**To judge:** in 1 the outline within 2 px of the photo's; in 2 the shaft's foot, the beam and the piers in their places; in 3 to 6 nothing but bars, rails, posts, whips and deck, and every bar in one line from the ceiling to its foot at 38.76 m, 23 degrees down, which the tower cab hides; in 7 red bands that do not find the eye before the outline does; in 11 one body of earth, not a skirt round a box.

## Measured tests

On the GLB read back from disk, beside `measure.standard` and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; F, D and S parts within 0.25 m.

1. Triangles at most 60,000; GLB at most 5 MB; 5 images; largest side 1024 px; 11 materials.
2. Double-sided, not opaque, open edges, inward shapes: 0 of each.
3. Height from -3.0 to near 46.2 m. In plan near u -32 to 38 and v -29 to 22.8.
4. Shaft, axis to the middle of each of the five sides: 2.95 m at 7 m, 2.92 at 20, 2.90 at 32 and 3.15 at 37.2. The five agree within 0.01 m.
5. The five sides look along bearings 28, 100, 172, 244 and 316 with `rotation` 46, within 0.5 degrees.
6. Roof rim 43.1 m at a 4.75; roof deck 42.75; middle box 43.45.
7. Glass, middle of each side: a 3.70 at 39.55 m and 4.33 at 41.8. Ten panes.
8. Walkway deck 37.35 m, outer edge a 5.20; top rail 38.5; thirty posts.
9. **Ten bars. Each is met by a ray from the eye at 38.9, 39.3, 40.5 and 41.6 m, and each ends within 0.03 m of 38.76 m, at an a of 3.40 to 3.52.** No gap over 0.01 m along any of them from 38.8 m up. Seen from 40.22 m alone, where the manifest holds the eye.
10. Rays every 2 degrees round from 40.22 and 40.44 m, 3 below to 14 above the horizon: only bars, or nothing within 10 m.
11. The same, 4 to 25 below: only bars, rails, posts, walkway whips or deck, or nothing within 10 m.
12. Faces turned to either eye within 5 m of the axis, 37.5 to 42.1 m, bars and rails apart: 0.
13. Whips: five on the roof, lowest and highest tip 45.6 and 46.2 m; five on the walkway, highest tip 40.2.
14. Vents: four, on the side at bearing 316 only, centres 28.0, 22.9, 17.6 and 12.3 m.
15. Base roof 3.67 m at u 0 and 3.45 at u 13. Beam from 2.25 to 4.35 m, its face at v 22.8. Handrail 4.7. Blocks 5.6.
16. Recess: back wall 1.9 m behind the beam's face; four piers; four panes with one bar each.
17. **Recess glass and the dark wall beside it differ by at most 6 L* in base colour,** and the glass has reflection 1.
18. Bank: at every point of the height table within 0.25 m. At the walls 3.35 m, and always under the roof's edge beside it.
19. **Bank below zero:** a ray down on the toe line plus 0.5 m outward meets it between -0.2 and -0.6 m, and no face of it but the skirt stands steeper than 45 degrees.
20. No level face of the bank or the roof lies within 0.02 m of another face.
21. Lamps: two, 0.5 m across, centres 44.0 m. Glow over bars 0. `obstruction_light` is the only material that gives light by factor.
22. **Two tests are proved by breaking them:** end one bar at the sill, and give the recess glass a reflection of 5.5. Tests 9 and 17 must fail.

## In the app

Order: stills 3 to 6; the tower at 40 m, 300 m, 1 km and 3 km on bearing 215; still 11; straight down with the model off and on. Each at noon, with the sun under 10 degrees and at night, OSM buildings in frame.

23. The ground at the six points of "The rule for one bank", flattening on and off: within 0.10 m of 7.01 and 6.79 m. A larger miss is reported, and heights are worked out again so that both eyes stay 0.3 m or more over the glass foot.
24. Eye above the model's ground: 40.22 and 40.44 m.
25. View from the cab as in its table; no line at the sill; no bar shows an end over the sill of the tower cab.
26. Colours as in the pass column of "Materials".
27. Recess at 40 and 100 m, sun and shade: glass and dark wall at most 6 L* apart.
28. Shaft beside the lightest sunlit OSM wall facing the same way: at most 8 L* lighter.
29. Bands and beam at 300 m and 1 km, from 5 and from 40 m up: no lines or dashes.
30. **Bank, all the way round, flattening on and off:** no gap, no floating edge, no flicker with the ground, no cliff, no piece of a second bank.
31. Night: shaft L* 6 to 17 with night darkening on; cab L* 5 to 13, C* under 8; bank no lighter than the ground beside it by more than 5; at least one lamp seen, red, at 1 km from four sides.
32. Neither OSM building shows; no bare patch, no white strip of the old roof beside the walls.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Eye height and cab floor: no source gives them plainly | Eye 40.2 m real, 39.0 in the manifest; floor 38.7 |
| Red lamps: number, place, flash | Two, steady |
| Everything lit at night | Cab glow, one bay |
| Set-back wall: panels, openings, door | Plain concrete |
| South and east sides of the shaft | Joints, no vents |
| Glass and wall of the recess below 1.5 m, hidden behind cars | Glass down to the floor, a plain wall |
| West end of the front | As the east, without a door |
| Whips: which side of the roof | As the table |
| Colour of the bands in good light | Between the two photos |

Nothing here stops the build. A later photo changes a colour, a lamp or a whip, not the outline.
