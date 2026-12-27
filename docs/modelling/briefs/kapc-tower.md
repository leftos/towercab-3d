# Brief: KAPC control tower

Issue TC3D-694 (Model KAPC: control tower). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the [KAPC dossier](../dossiers/kapc.md). Read [the modelling guide](../README.md) and the lessons from [KSMF](../ksmf.md#control-tower), [KSJC](../ksjc.md#control-tower) and [KOAK](../koak.md#control-tower) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is measured for this brief from the lidar, a solved photo or the running app. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No logo, no lettering, no flag, no sign, no light mast, no company name.
- This item is the tower, and the hiding of two OSM outlines of buildings that are gone. **There is no base building** (L). Skyservice and Atlantic are later items.
- **The tower as it stands in December 2026.** Newest close view: the take-off film of June 2026. The films of August and December 2026 agree with it.

| | |
|---|---|
| Script | `scripts/scenery/kapc/tower.py`, started from `scripts/scenery/ksmf/tower.py`, the other five-sided tower |
| Output in `scenery/KAPC/` | `tower.glb`, `role: tower`, `manifest.json` at version **1.0.0**, the airport's first, and `card.webp` |
| Origin, at ground level | Tower's axis, 38.207644, -122.279118 (L, 0.15 m) |
| Real ground there | 6.1 m elevation: paving (L) |
| Blender +X is **u**, bearing | 22.6, the middle of a side |
| Blender +Y is **v**, bearing | 292.6 |
| Manifest `rotation`, and the axis for `views.at` | 22.6 |

Heights are metres above the tower's ground.

**Sides** are numbered as `facing(k)` counts them, anticlockwise from above. In that function 18 becomes **0**, so that side 0 looks along +X.

| k | Side looks along bearing | Called | Corner at its left end, seen from outside |
|---|---|---|---|
| 0 | 22.6 | north-east | 58.6 |
| 1 | 310.6 | north-west | 346.6 |
| 2 | 238.6 | south-west | 274.6 |
| 3 | 166.6 | car park | 202.6 |
| 4 | 94.6 | east | 130.6 |

**a** is the distance from the axis to the middle of a side. **s** is the distance along a side from its middle, positive to the right for a viewer who stands outside and faces it.

**Helpers.** From KSMF's script take `facing`, `on_side`, `across`, `five`, `between`, `a_of`, `around`, `hoop`, `convex`, `stick`, `settle`, `bar`, `build_bars`, `build_ceiling`, `post_places`, `measure_bars`, `measure_view`, `pixel` and `measure_photos`. Leave its base building and bank behind.

From `common/`: `Solid`, `box`, `prism`, `ground_shade`, `normalised` and `to_object` in `mesh.py`; all of `textures.py`, `glb.py`, `manifest.py` and `views.py`; `standard`, `hidden_levels`, `Report`, `Probe`, `Look`, `lightness` and `farthest` in `measure.py`.

## Rulings

| Point | Ruling and reason |
|---|---|
| Base building | **None.** The lidar shows a sloping foot and open paving round it. The order named one; the dossier is right |
| Trailers and the small cabin beside the tower | **Left out,** as movable, by the orchestrator's decision. Their picture stays on the ground |
| Eye height | **16.5 m above the ground,** not the dossier's 16.2. The sill is 0.2 m higher than it had, and the cab's floor is now measured at about 15.0 m. See "Eye height and manifest" |
| Cab levels | Glass from **15.80 to 17.75 m**, leaning 14.8 degrees. Measured on the sharp photo of about 1965, whose steel frame still stands, and checked on the film of 2026 (D) |
| Cab windows today | **Two panes to a side,** one bar in the middle and one on each corner. The film of 2026 shows the gap of a middle bar in the north-east side (D) |
| Window bars | **Each bar runs from the ceiling down into the deck,** so that none ends in mid-air for the controller |
| Whips | **Nine, the highest 22.7 m.** Two scans and the film of 2026 show nothing near the obstacle file's 26.2 m, so that one is not built |
| Red lamp | **None.** In the film of December 2026 lamps on the field beside the tower glare, and its roof is dark. See "Night" |
| Beacon | **None.** It stands elsewhere on the airport |
| Window the dossier puts on the car park side | **It is on the east side** (D). The upright dark line beside it is a pipe, not a corner |
| Entrance | **On the car park side,** as in the photo of about 1965. The lidar of 2023 still finds that front's two long ledges there (D) |

## What a controller and a pilot notice

| Camera | What decides the look |
|---|---|
| **In the cab** | Clear glass, ten dark bars, then the rail from 15 degrees down and the pale deck from 25. The field lies 0 to 3 degrees under the horizon and is never covered |
| **Same field,** from the runways and both aprons | A pale five-sided body that narrows upward, thin dark slots up its corners, a dark cab that widens upward |
| **On the approach, 1 km and more** | A pale stump with a dark cap, alone in the grass, and a few thin whips |

## Five things that must be right

1. **Five sloping sides,** from 6.2 m at the ground to 4.9 m under the deck. It is broad and low, not a post.
2. **A dark cab that widens upward in one straight line** from the sill to the roof's edge, with no step between glass and black band.
3. **A dark slot up each corner,** from the ground to just under the deck.
4. **A deck that shows as a pale ledge** round the cab's foot, 1.8 m wide.
5. **Nearly blank walls.** Two pairs and two single small windows, and a busy ground floor. Nothing else.

# The tower

## Levels

| Height | a | What | Basis |
|---|---|---|---|
| 19.00 m | 4.27 | Roof edge, top of the black band | L |
| 19.00 m | 4.12 | Roof edge, inner line | L, S |
| 18.60 m | 3.56 | Roof deck, outer line. The slope between is the edge's inner side | L, 0.05 m |
| 18.52 m | 1.85 | Roof deck, at the raised cap | L |
| 17.75 m | 3.94 | Glass head, foot of the black band | D, 0.1 m |
| 15.80 m | 3.42 | Glass foot, top of the dark wall | D, 0.1 m |
| 15.02 m | 3.21 | Fold in the dark wall | D |
| 13.70 m | 3.17 | Foot of the dark wall, on the deck | D; L about 3.2 |
| 13.70 m | 4.95 | Deck, outer edge | L |
| 13.42 m | 4.95 | Foot of the deck's edge | D |
| 13.42 m | 4.86 | Wall under it | L |
| 0 m | 6.20 | Wall at the ground | L |
| -3.00 m | 6.20 | Skirt, upright | Look guide |

- **The wall is one plane on each side:** a is 6.20 less 0.10 for each metre of height. The fit is good to 0.05 m in both scans.
- **From the skirt to the roof deck it is one closed shape, with no floor or cap inside.** Hard edges everywhere.
- **Glass, wall and band share their points** at the sill and at the glass head. No ledge, lip or gap.
- **The cab's five corners are sharp** (D, photo of about 1965).
- **Panes:** two on each side, ten in all, each flat.

**Cut corners.** From the skirt to the deck's top each corner is cut off 0.28 m from its tip along both sides (D, 0.05 m). Shaft and deck edge are therefore ten-sided: five wide sides, and five narrow ones 0.45 m wide.

**Corner slots.** On each narrow side a flush dark cell 0.35 m wide, in its middle, from the skirt to 13.30 m, with 0.05 m of wall colour left on both sides (M width, D height). The real slot is a deep one; the look guide asks for a flush cell. Three flush crossings of the wall's material at 0.60 break each slot, at 3.85 to 4.20, 6.70 to 7.10 and 9.50 to 9.90 m (D, photo of about 1965; the film of June 2026 still shows them).

## Walls

All of these are flush cells unless a depth is given.

| Part | Side | s | Height | Basis |
|---|---|---|---|---|
| Two windows | north-east | -0.45 to -0.10 and 0.35 to 0.70 | 4.30 to 5.35 m | D, 0.15 m |
| Two windows | east | 1.95 to 2.35 and 2.50 to 2.90 | 4.45 to 5.15 m | D, 0.2 m |
| One window | east | -3.15 to -2.40 | 7.55 to 8.35 m | D, 0.2 m |
| One window | north-west | -2.60 to -1.95 | 10.80 to 11.80 m | D, 0.3 m |
| Pipe, a closed dark bar 0.12 m square on the wall | east | -1.77 at the top, -1.47 at the ground, straight | Skirt to 11.40 m | D |
| Seven tall slots, each 0.55 m wide | north-east | Dark at -3.46, -2.24 and -1.02; half tone (0.55 of the wall) at 0.20, 1.42, 2.64 and 3.78 | 0.50 to 1.75 m | D, film of June 2026, 0.25 m |
| Five tall slots, each 0.55 m wide | north-west | Dark at 3.46; half tone at -3.40, -2.30, 1.05 and 2.15 | 0.50 to 2.45 m | D, film of April 2026, 0.3 m |
| Two uprights, each 0.55 m wide, and a lintel | east | Half tone at 0.00 and 1.02; the lintel, in half tone too, from 2.05 to 3.40 | 0.50 to 1.45 m; the lintel 1.35 to 1.75 m | D, film of June 2026 |
| Dark band under the canopy | north-east and east | As the canopy above it | 2.35 to 3.02 m | D |
| Entrance: two outer panes and a double door | car park | -1.61 to 1.61, bars at -0.95, 0 and 0.95 | Skirt to 2.80 m | D in the photo of about 1965; today I |
| Louvres, five dark lines 0.07 m high | car park | -3.6 to 3.6 | 3.05 to 3.75 m | The same |

- **South-west side: blank** but for the beam, a ledge and a lamp. The taxi film of April 2026 shows it narrow and plain; nothing else does (S).
- **The first 0.5 m stays plain,** and the entrance runs straight down into the skirt.
- The slots of the ground floor really begin at 0.2 m. They start at 0.5 m by the look guide's rule for the ground line.
- **One drawn level joint** at 2.98 m on every side, beside the canopies, 0.03 m wide, 0.92 of the wall (D on three sides). **One drawn upright joint** on the north-east side at s 0.2, from 5.6 to 13.3 m, the same (D, faint in the film).
- **No boards.** The photo of about 1965 has one side clad in level boards. The film of 2026 shows smooth walls.

| Standing out from the wall | Side | Build | Basis |
|---|---|---|---|
| Beam over the ground floor | all five | 3.85 to 4.20 m, 0.15 m proud, from cut corner to cut corner, ends closed | L 0.13 to 0.19 m; D heights |
| Canopy | north-east | s -1.15 to 2.20 | L, 0.2 m |
| Canopy | north-west | s -1.80 to 0.80, front and ends dark | L, D |
| Canopy | east | s 1.75 to 3.70 | L |
| Every canopy | | Closed slab, 0.75 m proud, 3.02 to 3.60 m at the wall; its top falls 0.05 m outward. The north-west one has no dark band under it | L top and depth, D foot |
| Ledge | car park | s -3.40 to 2.70, 2.82 to 3.00 m, 0.35 m proud. The wall beside it darkens softly, see below | L, feet S |
| Ledge | south-west | s -2.70 to 2.10, 2.47 to 2.65 m, 0.20 m proud. The wall beside it darkens softly, see below | L, feet S |
| Air conditioner | north-east | Box in the wall's paint, s -3.35 to -2.45, 4.26 to 4.75 m, 0.60 m proud | L top and depth, S foot |
| Wall lamp | north-west, car park and south-west | Dark box, s -0.10 to 0.50, on the south-west side 0.70 to 1.30, 4.62 to 4.87 m, 0.30 m proud, unlit | L |

- Hidden backs of these parts end 0.03 m inside the wall and are cut on its slope. The windows' foot on the north-east side clears the beam by 0.10 m.
- The canopies' underside is the dark gap colour and rises 0.05 m to the wall.
- **Soft shadow beside the beam and both ledges** (S), in vertex colour, since the app casts none: the wall is 0.80 of its colour right under each and back to 1 over 0.40 m; 0.90 right over it and back to 1 over 0.30 m. Past a ledge's ends it fades out over 0.30 m. The tops of beam and ledges are lit as their fronts, or they draw dashes from above.

## Window bars

- **Ten:** 0.16 m wide in the middle of each side (D, photo of about 1965) and 0.10 m on the five corners (S), all 0.10 m deep (S), closed boxes in the cab's dark paint.
- **Each runs in one line for the eye from the ceiling's edge to 0.05 m below the deck's top.** Over the glass head a second box leads in to the ceiling, 0.15 m behind the glass. Below the sill a third box goes on behind the dark wall. Its axis stands upright at a 3.09, and so does the corner one, 3 cm clear of both walls.
- Aim all three from the axis at **16.5 m**. Give their inner faces one level normal toward the axis. Cut every end on the slant, with none level.
- They stand 0.03 m proud of the glass outside, 0.01 m at a corner, and wholly behind the dark wall.

## Ceiling

A closed dark slab, short of the glass all round (S). Its underside is at 18.05 m at a 3.35, 18.12 at a 2.2 and 18.18 in the middle; its top is level at 18.30. So it ends 0.67 m behind the black band, and no hidden level face draws a line through it. The controller sees its edge 25 degrees up, and 20 at the corners.

## Deck

The ring between the cab's wall and the edge at 13.70 m: level, pale, closed.

| Part | Build | Basis |
|---|---|---|
| Rails | Top rail with its top at 14.90 m, one lower rail at 14.30, both 0.05 m, along a 4.88 with the same cut corners | L, seven returns; D line |
| Posts | Twenty, 0.05 m square: at s 0, -2.30 and 2.30 on each side, and one in the middle of each cut corner | D places, photo of about 1965; that they are still there is I |
| Air conditioner | Dark box on the north-west side, a 3.50 to 4.20, s -0.25 to 0.65, top 14.72 m | L, both scans |

- The rail of 1965 was 0.75 m high and had one bar. The returns of both scans lie higher, so the later one is built.
- Post feet end 0.03 m inside the deck and heads inside the top rail, both cut on the slant.
- **Nothing stands between the eye and the field:** the highest thing on the deck is the top rail, 15 degrees down at its corners.

## Roof

- **Raised cap:** five-sided, a 1.80, its side from the deck to 18.92 m. Its top is at 18.95 m at a 1.70, 19.03 at a 1.0 and 19.20 in the middle (L). It lies under the roof edge until a viewer is 40 m up.
- **Open the roof under it:** inside the cap the deck falls to 18.36 m in the middle, or its level face shows through the cap's side.

**Whips.** Square bars 0.06 m thick. Places are good to 0.2 m where the lidar has them, tips to 0.3 m. Feet stand 0.1 m deep in the deck or in the slope of the edge, cut on the slant.

| u, v | Tip | Basis | u, v | Tip | Basis |
|---|---|---|---|---|---|
| 1.45, 3.50 | 22.6 | L, M | 3.17, -0.20 | 21.5 | L, M |
| -2.62, 1.76 | 22.7 | L, M | -1.15, -3.75 | 21.5 | L, M |
| 1.05, 0.00 | 21.8 | L, M | 1.10, 3.05 | 20.4 | L |
| -1.60, -0.80 | 22.2 | M; place S on its line of sight | 3.45, 2.23 | 20.1 | L |
| -2.67, -2.15 | 21.9 | L, M | | | |

The seven with an M are painted red in the middle third and white above and below (S; the film shows pink and white streaks). The two known from the lidar alone are white.

# Left out

| Part | Reason |
|---|---|
| Two trailers, small cabin | Movable: the orchestrator's decision |
| Entrance slabs, paving, lamp posts, fence, cars | On the ground. The look guide has no ground plate, no light masts |
| Whip of 26.2 m | In no scan and no film since 2018 |
| Small boxes and cable stubs on the roof | Under 0.5 m and too blurred to place |
| Lighter cabinet at the cab's foot, north-east side; a dark thing beside the deck's corner | Seen in one film each, without a shape |
| Thin dark ledge at the sill | One film shows it at one corner. A ledge there draws a line across the controller's field |
| Ladder strips beside the slots | Photo of about 1965 only |
| Stain under the air conditioner | The look guide has no hard stains |
| The new tower the FAA plans | No site, no date |

# Eye height and manifest

- **The real eye:** the white plinth under the cab ends at 15.02 m (D), where the steel frame's photo has the cab's floor beams. With the floor at about 15.0 m, a sill 0.8 m over it and 1.52 m from floor to eye (P, as in the dossier), the eye is at **16.5 m**. That is 0.70 m over the sill and 1.25 m under the glass head. It is good to 0.3 m.
- **The ground the app draws** was measured in the running app for this brief, on this branch, on 26 December 2026, at 17 points within 40 m of the axis. Metres above sea level:

| Terrain flattening | At the axis | On those points |
|---|---|---|
| On (default) | **6.51 m** | 6.36 to 6.66 m |
| Off | **6.04 m** | 5.48 to 7.95 m |

- The skirt of 3 m covers every point. The lidar has 6.1 m.
- The app's field elevation is 35 ft, **10.67 m** (`airports.json`).
- **`heightAboveGround` 16.5** holds the eye there in both cases once the ground is known.
- **`height` 12.3** serves until then: 6.51 + 16.50 - 10.67 = 12.34. The eye is then 16.46 m up with flattening on and 16.93 m with it off. Both lie in the glass, by 0.66 and 0.82 m.
- **The dossier's 11.5 would put the eye at 15.66 m,** 0.14 m under the sill.

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 38.207644, "lon": -122.279118, "height": 0, "rotation": 22.6 },
  "replaces": ["way/1333554299"]
}
```

- `cameraPosition`: `{ "lat": 38.207644, "lon": -122.279118, "height": 12.3, "heightAboveGround": 16.5, "heading": 328.6 }`.
- **The heading** looks midway between the bars at 310.6 and 346.6 (S). The whole field lies between bearings 270 and 60, and this is the pane nearest its middle: runway 1R-19L to the right of the middle, the north end of runway 1L-19R at 3 degrees.
- `removes`: `["way/470726190", "way/470726191"]`.
- No `flashingLight`.
- Use `install` in `scripts/scenery/common/manifest.py`, with `removes` and `cameraPosition` as its settings. It writes version 1.0.0 by itself. This script owns both settings, and the later buildings' scripts leave them alone.

## OSM buildings

| Id | In the app today (D, read from the drawn tiles) | After |
|---|---|---|
| way/1333554299 | Drawn as a low glass box with a flat roof | Hidden. It lies 1.7 m too far west, so up to 1.5 m of it on that side is not covered by the model: paving and shadow in the satellite picture |
| way/470726190 | **Drawn,** 1.2 km off, on the apron before the new Atlantic hangar | Hidden. The satellite picture still shows the old roof lying flat until its publisher renews it |
| way/470726191 | **Drawn,** beside it | Hidden, the same |

- The dossier lists no other outline as gone. None was drawn where Skyservice stands.
- **Do not hide** ways 470726184 to 470726189, which still stand.
- **Expect the satellite picture beside the foot:** the real tower's shadow, both trailers and the cars, all flat. No plate covers them.

## View from inside the cab

Degrees from the horizon, from 16.5 m on the axis:

| Seen | Middle of a side | Corner |
|---|---|---|
| Ceiling edge | 25 up | 20 up |
| Glass head | 18 up | 14 up |
| Runways and aprons | 0.5 to 2 down | |
| Glass foot | 12 down | 9 down |
| Top rail | 18 down | 15 down |
| Lower rail | 24 down | 20 down |
| Deck's outer edge | 29 down | 25 down |
| Deck's inner edge | 41 down | 35 down |

- **Right to see below the sill:** bars, both rails, posts, the deck, and the air conditioner at bearings 300 to 315, from 22 degrees down.
- **Must not be seen between 25 degrees down and 14 up:** any part of the dark wall or the black band, a line at the sill, the inside of the shaft, whips, the roof's edge.
- Beyond 35 degrees down the ground, and the backs of canopies and boxes, show through the undrawn shaft. That is accepted, as at the other towers. The default view ends at 27 degrees down.

# Materials

Ten, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shaft_wall` | Shaft, skirt, deck's edge, beam, ledges, canopies' edges but for the north-west one, air conditioner on the wall, and in a darker tone half-tone slots, lintel and crossings | `#CFC8BC` | 0.85 | 1 |
| `cab_dark` | Black band, dark wall, window bars | `#676460` | 0.75 | 1 |
| `cab_glass` | Cab panes only | `#14191C` at the foot to `#2A3338` at the head | 0.10 | 2 |
| `shaft_glass` | Windows, ground floor slots, entrance with its bars | `#2B3138`; bars `#C3C5C6` | 0.20 | 1 |
| `dark_gap` | Corner slots, bands and undersides of the canopies, front and ends of the north-west one, louvres, ceiling, pipe, wall lamps | `#3A3C3E` | 0.90 | 1 |
| `matt_top` | Roof and cap; by vertex colour the deck and all level tops | `#EBEBE8`; deck and tops `#C9C8C3` | 0.90 | 1 |
| `rail_grey` | Rails and posts | `#B9BDBF` | 0.85 | 1 |
| `deck_box` | The box on the deck | `#676460` | 0.85 | 1 |
| `whip_white` | Whips | `#D3D4D2` | 0.70 | 1 |
| `whip_red` | Middle third of seven whips | `#B5645E` | 0.70 | 1 |

**Colours measured for this brief (D),** in the take-off film of June 2026 under an even grey sky, where a white trailer beside the tower reads L* 86, C* 2:

| Part | Film, medians | In the app, sun, worked out | Pass |
|---|---|---|---|
| Walls | `#BCB2A4` to `#CCBFB1`, L* 73 to 78, C* 9 | L* 61, C* 6 | L* 58 to 72, C* 3 to 9 |
| Black band | `#2C2A24`, L* 17, C* 4 | L* 24, C* 4 | L* 16 to 33, C* under 6, at least 28 L* under the wall |
| Dark wall under the glass | `#383732`, L* 23, C* 3 | As the band | As the band |
| Corner slots | Too narrow to read; darker than `#6D5E4F` | L* 5 | At least 25 L* under the wall |
| Cab roof | `#E3D6D2`, L* 87 | L* 72 | Never over 80 |
| Cab glass | The field shows through it | The sky decides | L* 5 to 25 square on, up to 45 at a slant |

- **The worked-out column uses the guide's factor of 0.58.** Earlier towers came out 3 to 6 L* lighter than that. The dossier's wall colour, `#D4CFC4`, would then stand near L* 70, so the darker one is built.
- **The band's base is far lighter than the film's colour** because the app's tone curve eats dark paint. The dossier's `#4A4744` would come out at L* 9.
- **Judge colour in the app only,** and change only the base that misses.

## Images

- **Three:** a wall tile, colour only, 1024 px for 8 m, that wraps both ways; one trim sheet, colour and glow, 1024 px. No relief, so no tangents.
- **Wall tile:** soft mottling of 1 L* and faint upright streaks of at most 2 L*, no joint in it. Start each side at another place in the tile. The two kinds of joint are narrow flush cells with 0.92 in vertex colour.
- **Trim sheet:** cab ramp, one window, one slot, the entrance with its bars, plain spots with gutters in their own colour.
- Contact darkening as in the guide's section 8 on every wall that meets the ground. The wall is 0.85 under the deck's edge, back to 1 over 0.6 m. Glass takes none.

# Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image.

| Part | Light | Basis |
|---|---|---|
| Cab glass | (0.044, 0.041, 0.038), `#3B3937`, at the foot to (0.030, 0.028, 0.026), `#302F2D`, at the head; bars 0 | Look guide |
| Entrance on the car park side | 0.40 neutral, (0.40, 0.336, 0.256), `#AA9D8A`, at the head, falling to 0.65 of that at its foot; bars 0 | S: no night view of that side exists |
| Everything else | 0 | |

- **No red lamp.** The obstacle file has "unknown" for the lighting. In the film of 21 December 2026, at dusk, four lamps on the field beside the tower show as bright discs, and nothing burns on its roof (M). A flashing lamp caught between two flashes cannot be ruled out.
- **Nothing flashes.** The green flash of the airport's beacon in the same film comes from the direction of 2000 Airport Road.
- **No wall is painted lit,** and no lamp on the wall burns: the film shows none from the north.
- The corner slots are windows behind, and stay dark. The tower closes at 20:00.

# Building and judging

## Budget

| Part | Triangles, about |
|---|---|
| Shaft with slots, windows, beam and canopies | 1,200 |
| Cab, bars, ceiling | 900 |
| Rails and posts | 700 |
| Roof, whips, boxes, pipe | 500 |

**Aim for 3,500; the limit is 60,000. The GLB stays under 5 MB, aim 0.5. Ten materials, three images, none over 1024 px.**

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Block-out | Every level, cut corners, canopies, boxes. One grey | Stills 6, 7, 11, 12 |
| 2. Detail | Bars, ceiling, rails, roof, whips, windows, slots | Stills 1 to 8 |
| 3. Materials and night | Images, colours, glow | All stills |
| 4. In the app | Install, measure ground and eye | "In the app" |

## Stills

**Solved** cameras go into `views.photo` as given: eye in the model's metres, yaw anticlockwise from +X. The pictures lie in `X:/dev/towercab-3d.wt/_kept/kapc/dossier/ph/`; they are only looked at, never used as a texture.

| Still | Camera | Compare with |
|---|---|---|
| **1 to 5. From the cab** | Eye 0, 0, 16.5; bearings 328.6, 40.6, 112.6, 184.6 and 256.6; 10 degrees down, 72 wide. Day; 1 and 2 also at dusk and at night | "View from inside the cab". Together they are the full circle |
| **6. The film's own view** | Solved: eye 284.21, -119.85, 68.24; yaw 157.27, pitch -10.83, roll -7.14; focal 2251 px on 300 by 300, drawn four times as large. Overcast sky | `f_EMIW3zDwK0Y_a_40.png`, June 2026, cut out at 695, 895, 995, 1195. **The main view:** outline, cab, slots, windows, canopies, whips. A trailer hides the foot |
| 7. Cab from below | Solved: eye -23.97, -17.83, 0.40; yaw 37.79, pitch 0.52, roll -0.62; focal 2336 px on 1237 by 2056; `shift` 0.0529, 0.6474. Outline only | `cat1.jpg`, about 1965. **For levels, lean, panes and entrance only.** That it shows the car park side is inferred; the five sides are alike in shape. Rail, boards and whips have changed since |
| **8. 300 m by day** | Bearing 330, 300 m, 5 m high, aimed at 10 m, 12 degrees wide; and from bearing 240 | The tower from the runways |
| **9. Dusk and night** | Bearing 330, 300 m, as still 8; and bearing 165, 300 m; and bearing 25, 1 km, 40 m high, 6 degrees wide | Shape against the sky, a dark cab, one dim entrance on the car park side, no other light |
| **10. Close up** | Bearing 340, 35 m, 12 m high, aimed at 9 m, 50 degrees wide; bearing 120, the same; and the cab from bearing 320, 20 m, 18 m high, aimed at 16 m, 45 wide | Edges, slots, ground floor, bars, deck |
| 11. Plan | Straight down, 30 m wide | Table of levels; NAIP of 2024 |
| 12. Across the field | 1.7 km on bearings 3 and 60, 10 m high, as a silhouette | Broad body, wider cap, whips |
| **13. The card picture** | From the app: bearing 265, 55 m, 16 m high, aimed at 10 m, 50 degrees wide, 15:00, no clouds; **640 by 360**, lossy WebP at quality 85, at most 150 KB | Whole tower with whips and foot, field and hills behind. Widen the view before moving the camera |

- The film's lens bends straight lines. The camera of still 6 is a straight one fitted to it at the tower, and is within 1 pixel of it there and nowhere else.
- In Blender dusk is the sun 5 degrees high on bearing 240. In the app it is the sun 3 to 6 degrees under the horizon.
- **For the owner, from the app:** stills 1 to 5, 6 without its roll, 8, 9, 10 and 13. The others are the reviewer's.

**To judge:** in 1 to 5 nothing but bars, rails, posts, deck and one box, and every bar standing on the deck; in 6 the outline within 2 pixels of the film's; in 8 a body that reads as one pale solid with dark corner lines, not as five loose panels; in 9 a cab darker than the sky behind it.

## Gates

Each must pass before the model is installed. On the GLB read back from disk, beside `measure.standard` and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; F, D and S parts within 0.25 m.

1. Triangles at most 60,000; GLB at most 5 MB; 3 images; largest side 1024 px; 10 materials.
2. Double-sided, not opaque, open edges, inward shapes: 0 of each.
3. Height from -3.0 to near 22.7 m. Nothing of the model lies farther than 7.7 m from the axis.
4. Axis to wall at 0.5, 5, 9 and 13 m: 6.15, 5.70, 5.30 and 4.90 m, on all five sides, alike within 0.01 m. Measure at an s with bare wall.
5. The sides look along bearings 22.6, 94.6, 166.6, 238.6 and 310.6 with `rotation` 22.6, within 0.5 degrees.
6. Cut corners: five, 0.45 m wide within 0.02, from the skirt to 13.70 m. A dark slot 0.35 m wide in each at 1, 8 and 13 m, and the crossings, at 0.60 of the wall within 5 percent, at 4.0, 6.9 and 9.7.
7. Deck 13.70 m, edge a 4.95, foot of the edge 13.42; top of the top rail 14.90; 20 posts.
8. Glass, middle of each side: a 3.42 at 15.80 m and 3.94 at 17.75. The black band above lies in the glass's plane within 0.03 m. Ten panes.
9. Roof edge 19.00 m at a 4.27; roof deck 18.60 from a 3.56 inward, which is 0.60 m behind the band's own leaning face; cap 19.20 in the middle.
10. **Ten bars. Each is met by a ray from the eye at 13.9, 14.6, 15.6, 16.5 and 17.5 m, and each ends within 0.06 m of the deck's top.** No gap over 0.01 m along any of them, up to the ceiling's edge.
11. Rays every 2 degrees round from the eye, 3 below to 14 above the horizon: only bars, or nothing within 10 m.
12. The same, 4 to 25 below: only bars, rails, posts, deck, the air conditioner at bearings 300 to 315, or nothing within 10 m. **Nothing but a bar higher than 14 degrees down.**
13. Faces turned to the eye within 5 m of the axis, 13.75 to 18.0 m, apart from bars, rails, posts and the air conditioner: 0.
14. Rays 26 to 88 degrees up, every 2 degrees round: every one meets the ceiling.
15. Whips: nine, highest tip 22.7 m, lowest 20.1.
16. Windows: two on the north-east side, three on the east, one on the north-west; none on the south-west and car park sides over 4.2 m. Three dark ground slots on the north-east side, one on the north-west, none on the east; four, four and two in half tone, at 0.55 of the wall within 5 percent, and the lintel the same.

    Three canopies, tops near 3.60 m; the north-west one is dark and ends at s 0.80. Both ledges as far out as in the table within 0.02 m, and neither covers the louvres or the entrance from straight in front.
17. No level face lies within 0.02 m of another face. `LEVELS_LEFT` is empty, or each entry is reported with its reason.
18. Glow: the table of "Night" within 5 percent; bars, slots, windows and lamps 0. No material gives light by factor.
19. Band's base colour at least 30 L* under the wall's.
20. Solved views. Still 6, in the 300 by 300 picture, within 3 px: roof corners at bearings 346.6, 58.6 and 130.6 on 179, 80; 138, 88 and 109, 86. Still 7, within 4 px: roof corners on 297, 173; 859, 154; 218, 488 and 958, 466; sill corners on 364, 503 and 800, 490.
21. The manifest passes `python src-tauri/resources/check_scenery.py --strict scenery/KAPC`: version 1.0.0, one id in `replaces`, two in `removes`, both camera heights.
22. **Two tests are proved by breaking them:** end one bar at the sill, and build the shaft upright with a 5.5. Gates 10 and 4 must fail.

## In the app

Order: stills 1 to 5; the tower at 40 m, 300 m, 1 km and 3 km on bearing 330; still 10; straight down with the model off and on. Each at noon, with the sun under 10 degrees, at dusk and at night, OSM buildings in frame. Terrain flattening on, unless a line says otherwise.

**Gates in the app:**

23. Eye above the model's ground: 16.50 m, within 0.05, flattening on and off. With `heightAboveGround` taken out for the test, 15.80 to 17.75 m in both.
24. View from the cab as in its table; no line at the sill; every bar stands on the deck. The same from 1 m above; from 1 m below the eye is under the sill, and the view there is only looked at.
25. Colours as in the pass column of "Materials".
26. Sunlit wall beside the lightest sunlit OSM wall facing the same way: at most 8 L* lighter; it leans up to the sun, so 12 is allowed, and 13 where the sun faces the wall squarely.
27. Slots, rail and deck edge at 300 m and 1 km, from 5 and from 40 m up, two stills 0.5 and 1 m apart: no dashes, no flicker. Thin whips are exempt.
28. Night: walls L* 11 to 17 with night darkening on; cab L* 5 to 13, C* under 8; the entrance seen from bearing 165 and from nowhere north of the tower. By day nothing glows.
29. None of the three outlines shows. Ways 470726188 and 470726189 still do.
30. Ground line, all the way round, flattening on and off: no gap, nothing floating.

**Calibration, measured once and recorded in `docs/modelling/kapc.md`. None of these fails the model:**

- The ground at the axis, flattening on and off, against 6.51 and 6.04 m. If it has moved by more than 0.3 m, `height` is worked out again as ground + 16.50 - 10.67.
- Half the lidar returns on walls, deck and roof within 0.05 m of the model. The cut is `X:/dev/towercab-3d.wt/_kept/kapc/dossier/lidar/tw_b23.npy`: metres east and north, elevation, class. The tower's axis is at 1.592, -0.366 in it, its ground at 6.1.
- The factor from base colour to screen for wall, black band and roof, in sun and in shade, in one load of the app.
- Still 6 beside the film: how many pixels each whip's tip, window and canopy is off.
- How the bare apron of the removed hangar looks from the cab, for the brief of the Atlantic hangar.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Cab floor and eye height, 0.3 m | Eye 16.5 m; no floor is modelled |
| Cab's corner bars since the new windows of 2014 | 0.10 m wide, dark |
| Car park side today, close up | Entrance and louvres as in about 1965, beam, the ledge of the lidar, no window |
| South-west side today, close up | Blank, with the beam, and the ledge and lamp of the lidar |
| Rail today: height from few returns, posts from the old photo | 1.2 m high, twenty posts |
| Whip at u -1.60, v -0.80: how far along its line of sight | As the table |
| Any lamp on the roof at night | None |
| Entrance lit at night | Dim |

Nothing here stops the build. A later photo changes a window, a lamp or a whip, not the outline.
