# Brief: KDEN control tower

Issue TC3D-468 (Model KDEN scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Control tower" chapter of the KDEN dossier](../dossiers/kden.md#control-tower). Read [the modelling guide](../README.md) and the [KSFO tower lessons](../ksfo.md#control-tower) before the first script. Where a number here differs from the dossier, this brief says why, and this brief wins.

- **Build:** `scripts/scenery/kden/tower.py`, giving `src-tauri/mods/tc3d-scenery/KDEN/tower.glb`, `role: tower`. The base building, the low deck and the plant yard are part of it.
- **Origin:** the shaft's axis at ground level, 39.862451, -104.673677. Heights are metres above that ground (1635.87 m elevation).
- **Axis:** Blender +X is the dossier's **u** (east) and +Y is **v** (north). Manifest `rotation` is 90, and so is the axis for `views.at` and `views.turn_of`.
- **Basis letters** P, L, A, M, F, I are the dossier's. **D** is measured for this brief from the named image. **S** is an estimate settled here: build it as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exterior only.** No airline or company logo; none was seen on the building.
- **There is no owner choice in this brief.** Everything in it can be built now.

## Rulings

| Point | Ruling |
|---|---|
| Two widths for the top (lidar 6.23 and 9.56 m, photos 5.96 and 9.35) | The photos' widths, as in "Levels". The laser widens an edge |
| Red lamps | Four twin pairs, steady. Three are seen lit in December 2025, the fourth is inferred; nothing shows them flashing |
| Colour of the concrete | Warm tan, a sourced accent just over the guide's C* 8 (see "Materials"). The grey 2018 photo is processed: never match its colour |
| Yellow light on the lowest 15 m at night | Left out: it is spill from apron lamps, not floodlighting on the building |
| Walkway behind the skirt's top edge | Built at 91.35 m, not the real 90.4 m: see "View from inside the cab" |
| Low deck | Runs on to v 11.6, just inside the concourse as OSM draws it (v 11.5), so no strip of ground shows between them |
| Eye height | 92.8 m in the model; `cameraPosition.height` 69.6, not the dossier's 72.5 or 73.3 (see "Eye height and manifest") |

## Five things that must be right

1. **Dark, light, dark, light from the top down:** black cab, pale sloping skirt, dark balcony ring, pale shaft. This is the tower at 1 km.
2. **The flare:** a straight shaft for three quarters of the height, then a quick curve out to nearly twice the width, made of eight curved strips, never a cone.
3. **The small black cab** leans outward and stands well inside the wide collar.
4. **The white radome** on top: a bowl, narrow at the foot and widest just under a low dome.
5. **Warm tan concrete** beside the white concourse.

## Parts and sizes

Every level is a square with cut corners. **a** is the distance from the axis to a main side (north, east, south, west) and **c** is half the length of a main side. The eight corner points of a level are therefore (+-a, +-c) and (+-c, +-a).

### Levels

| Height | a | c | What | Basis |
|---|---|---|---|---|
| 98.65 m | 3.9 | 1.8 | Penthouse roof | L, M |
| 96.9 m | 5.96 | 3.6 | Rim, top of the dark fascia | L, M |
| 95.9 m | 5.1 | 3.1 (S) | Roof deck inside the rim | L |
| 94.6 m | 5.47 | 3.4 | Glass head | M |
| 92.2 m | 5.04 | 3.15 | Glass sill | M |
| 91.5 m | 4.9 | 3.05 (S) | Foot of the cab | M |
| 91.5 m | 6.0 | 4.0 | Skirt, top edge | L, M |
| 89.1 m | 9.4 | 4.05 | Skirt, foot of the slope | L, M |
| 88.2 m | 9.35 | 4.1 | Skirt fascia, foot | M |
| 85.5 m | 9.05 | 4.15 | Balcony parapet, top | L, M |
| 84.5 m | 9.0 | 4.1 | Parapet foot, head of the flare | M |
| 74 m to the ground | 5.13 | 4.2 | Shaft | L |

### Shaft and flare

- **Shaft:** the last row of the table, constant from the ground to 74 m, and 3 m down as the skirt.
- **Flare,** a by height (M): 74 m 5.13, 75 5.25, 76 5.35, 77 5.55, 78 5.75, 79 6.0, 80 6.35, 81 6.8, 82 7.3, 83 7.85, 84 8.55, 84.5 9.0. One smooth curve through them, at least 16 steps, smooth normals up the curve, a hard edge between the eight strips.
- **c** runs evenly from 4.2 at 74 m to 4.1 at 84.5 m. Only the corner sides widen, from 1.3 to 6.9 m.
- **Parapet band,** 84.5 to 85.5 m: stands 0.05 m proud of the flare's head (D, 25 June 2026).
- **Level joints** every 3.64 m down from 73.1 m, in the texture (M gives 3.65; 3.64 brings the four strong lines within 0.2 m of where they were measured).
- **Strong lines** at 73.1, 54.9, 36.7 and 18.5 m, every fifth joint: 0.06 m wide in the texture, `#7E756C`. The brackets are left out.
- **Upright joints:** main sides at 0, +-1.7 and +-3.4 m from the middle; corner sides one in the middle (M). They run on up the flare and bend with it.
- **Pale mark** on the south side: u 0.4, 77.0 to 80.8 m, 0.25 m wide (S), 3 L* lighter than the wall.
- **Panels** differ by up to 2 L* in vertex colour, one shade a panel, no two neighbours the same.
- No windows and no doors on the shaft. Build the unseen north side as the south one, without the pale mark.

### Collar

- **Skirt slope** from 89.1 m up to 91.5 m, one flat face a side, upright joints as on the shaft. Below it an upright fascia down to 88.2 m.
- **Underside** level at 88.2 m, back to the balcony wall.
- **Balcony,** the four main sides: an open recess between c +-4.1, 85.5 to 88.2 m, 1.5 m deep (S), with a floor at 85.5 m. Back wall `base_glass`, six panes with thin upright bars in the texture (S).
- **Railing:** one flat closed panel of `base_glass` 0.06 m thick, 85.5 to 86.4 m, in the plane of the parapet's outer face less 0.10 m, with a rail 0.06 m thick on top.
- **Corner sides** closed, smooth, near black, 0.15 m behind the parapet's face (S).
- **Two white panel antennas** in the south recess at u 2.7 and 3.7, 86.6 to 87.6 m, 0.35 m wide, 0.15 m deep (D, 25 June 2026, about 0.3 m). No other gear.
- **Antenna frames,** east and west, at v 0 (S): a boom 0.08 m thick at 86.2 m from the parapet out to u +-11.7, with uprights at u +-10.7 and +-11.7 from 84.1 to 87.2 m (D, 25 June 2026, about 0.3 m).

### Cab

- **Foot:** from 91.5 up to the sill at 92.2 m, dark, one flat face a side. Foot and glass share their eight points at the sill: no ledge, lip or gap.
- **Panes:** 16. Three on each main side, one on each corner side, flat.
- **Mullions:** closed boxes 0.12 m wide and 0.10 m deep (S), centred on the glass, at the eight corners and at +-1.03 m from the middle of each main side. The corner ones are 0.18 m wide.
- **Fascia** from the glass head out to the rim, dark ribbed metal, ribs every 0.6 m in the normal map (S).
- **Rim:** 0.3 m thick, its inner face leaning in to meet the roof deck, so that no level face comes close behind the outer wall.
- **Ceiling:** the dark underside of a closed slab. Its edge stands at 95.3 m, 0.60 m back from the fascia, and from there it rises 0.35 m inward. Nearer or level, it shows through the fascia in the app as a row of dashes (met at KLAX).
- **Penthouse:** dark metal, straight up from the roof deck to 98.65 m. **Two pale boxes** on its south side, 1.0 m wide, 0.7 m high, 0.3 m proud, centred at u -0.75 and 0.75, 97.4 m up (size P photo, place D, 25 June 2026).
- **Radome:** round, 24 segments. Foot radius 2.1 from 98.65 to 100.0 m, the lowest 0.5 m dark; then a bowl out to radius 2.85 at 101.0 m; then a low dome to 101.6 m.
- **Whips,** 0.06 m square, dark grey, from the rim: to 102.2 m at u, v -5.7, -3.0; -3.4, -5.6; 3.4, -5.6; 5.5, -3.3; 5.5, 3.8. To 100 m at -3.0, -5.6 and 5.6, -2.3 (M). None on the north side: nobody has seen one there.

### Base building

| Part | Build |
|---|---|
| Main block | u -12.8 to 12.7, v -31.6 to -8.2; parapet 13.0 m, 0.3 m thick; roof 12.25 m (L) |
| Glass band | All four sides, 9.3 to 12.8 m, flush. Three rows with pale bars at 10.5 and 11.65 m; panes 2.43 m wide, and a half pane in the middle of the south side; the lowest row split in two (M; the middle D, 25 June 2026) |
| Wall below | Plain precast, the shaft's colour, joints every 2.43 m across and 1.8 m up (S) |
| Small windows | 1.1 m square, sunk 0.10 m, 5.6 to 6.7 m. South side at u -9.8 and 9.8. East side six, in pairs, at v -28.4, -26.0, -21.1, -18.7, -13.8 and -11.4 (D, 20 September 2025, about 0.3 m). West side as the east (S) |
| Doors, east side | A roller door 3.3 m wide and 3.2 m high at v -19.85, a door 0.9 by 2.9 m at v -23.3, and two louvres 2.4 m wide from 0.5 to 2.8 m at v -25.8 and -13.7. All grey, sunk 0.12 m (D, the same photo, about 0.3 m). No other doors |
| Plant block | u -6.9 to 7.3, v -38 to -31.6, 5.6 m; its middle, u -1.6 to 4.6, 7.0 m. Grey louvres in the normal map, pale edges (L, M) |
| Yard wall | Along u -13.1 and 11.9 and v -40.5, from the block's south face, 3.4 m high, 0.3 m thick, with a floor at 0.3 m inside it (S) |
| Low deck | u -9.6 to 9.6, v -8.0 to 11.6, top 3.9 m; both northern corners cut from v 6 to u +-6 (S). Plain concrete |
| Roof gear | Two flat round skylights, 2 m across, 0.3 m high, at u -8 and 8, v -12; one box 1.5 m each way at u -3, v -10 (D, 25 June 2026, about 1 m) |

- The shaft passes through the low deck and stands 3 m clear of the main block.
- Everything runs down to -3 m. Undersides of blocks that overlap differ in depth by 3 cm.
- The white trailer, the skips and the bollards in the photos are not part of the building.

## View from inside the cab

The controller's eye is on the axis at 92.8 m. The model's shells are closed, their normals point outward and every material is single-sided, so from inside nothing is drawn but what faces the eye.

**What the controller may see,** degrees from the horizon at the eye:

| Angle | On the main sides | On the corner sides |
|---|---|---|
| Ceiling edge | 27 up | 23 up |
| Glass head | 18 up | 16 up |
| Glass sill | 7 down | 6 down |
| Skirt's top edge, the nearest thing outside | 12 down | 10 down |

**What must not be seen between 25 degrees down and 15 up:**

- any part of the cab's walls, foot, fascia, or a line at the sill;
- the inside of the shaft, the flare or the collar. Build them as one shell from the ground to the skirt's top edge, with **no cap or floor inside it**: a cap facing up is hidden from outside and plain to the controller;
- the penthouse, the radome or the whips through the ceiling;
- consoles, a cab floor, stairs or blinds: none is modelled.

**A second eye, at 89.1 m.** With terrain flattening switched off the eye ends up there, below the sill and inside the collar (next section). The view must stay clear there too, since a user can choose it. That is why the walkway is raised to 91.35 m: at its real 90.4 m the inner face of the skirt's edge would hang across the view from 12 to 22 degrees up. At 91.35 m it is a thin line 20 degrees up.

## Eye height and manifest

The app adds `cameraPosition.height` to its own field elevation for KDEN, 5,431 ft (1655.4 m). The model stands on **the ground the app draws**, and that is not the real 1635.87 m: with terrain flattening on, the default, the app levels the airport between its runway thresholds. Worked out from its code and its runway table, the ground at the tower is then **1632.2 m**.

| Terrain flattening | Ground | Eye in the model at height 69.6 |
|---|---|---|
| On (default) | 1632.2 m, worked out, not yet measured in the app | **92.8 m**, the real eye |
| Off | about 1635.9 m, the real ground | 89.1 m, 3.1 m below the sill |

- The two grounds lie 3.7 m apart and the glass is 2.4 m high, so **no single height puts the eye behind the glass in both cases.** The default is right, and the other case has a clear view from a place slightly too low.
- The dossier's 72.5 or 73.3 m would stand the default eye at 95.7 or 96.5 m, above the ceiling.
- **Measure it in the app before the stills:** take the model's ground from `window.__tc3d.scenery` (its `modelMatrix`), and set height = 92.8 + ground above sea level - 1655.4. If that differs from 69.6 by more than 0.3 m, report it. Write both measured grounds into `docs/modelling/kden.md`.

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 39.862451, "lon": -104.673677, "height": 0, "rotation": 90 },
  "replaces": ["way/1121488193", "way/1121488192"]
}
```

- `cameraPosition`, written by this script alone: `{ "lat": 39.862451, "lon": -104.673677, "height": 69.6, "heading": 332.8 }`. The heading is the bundled one; the bundled place is 4.6 m off the axis, at the glass, and is not used.
- Use `install` in `scripts/scenery/common/manifest.py`. No `removes`, and no `flashingLight`: the lamps are steady.
- **Stays drawn:** way/81294907, Concourse C. OSM draws it flat; the real one steps up behind the tower to about 24 m. That is not this model's to mend.

## Materials

Eleven, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `tan_concrete` | Shaft, flare, skirt, parapet band, base walls, yard wall | `#D0C0B3` | 0.85 | 1 |
| `matt_top` | Skirt's top edge and walkway, base roof, low deck, balcony floors, skylights | `#C2B8AD` | 0.90 | 1 |
| `cab_metal` | Fascia, cab foot, penthouse, roof deck, radome's neck | `#54585B` | 0.75 | 1 |
| `corner_panel` | The four closed corners of the balcony ring | `#4A4E50` | 0.75 | 1 |
| `cab_glass` | Cab panes only | `#14191C` at the sill to `#2A3338` at the head | 0.10 | 2 |
| `base_glass` | Glass band, small windows, balcony back walls and railings | `#1E3034`; bars `#B9B2A6` in the texture | 0.15 | 5.5 |
| `radome_white` | Radome, panel antennas | `#E8EAE8` | 0.60 | 1 |
| `louvre_grey` | Plant block walls, doors | `#8E9295` | 0.60 | 1 |
| `pale_trim` | Penthouse boxes, plant block edges and tops, base parapet's top | `#C3C5C6` | 0.85 | 1 |
| `dark_gap` | Mullions, ceiling, whips, antenna frames, rails, recess undersides | `#3A3C3E`; whips, frames and rails `#7F858A` by a lighter strip of the sheet | 0.90 | 1 |
| `obstruction_light` | The lamps, nothing else | `#5A1512` | 0.50 | 1 |

### Each colour's target

Photo colours are medians over one surface, in CIE Lab. The app shows a sunlit wall at about 0.58 of its linear base, less 0.04, so a base is worked back from the photo and looks too pale in Blender. **Judge colour in the app only,** and change only the base that misses.

| Surface | In the photos | Worked out for the app, in sun | Pass in the app, in sun |
|---|---|---|---|
| Shaft and base walls | `#A8978A`, L* 64, C* 10 (2016, sun); `#C3B3A9`, L* 74, C* 8 (July 2022, sun); `#86776B`, L* 51, C* 9.5 (June 2026, overcast) | `#9B8D82`, L* 60, C* 8.5 | L* 52 to 68, C* 6 to 11, hue between red and yellow (a* 2 to 5, b* 6 to 10) |
| Skirt slope | `#A28D7D`, L* 60, C* 13 (June 2026) | as the shaft | L* 55 to 72, never over 80 |
| Fascia, penthouse | `#24252B`, L* 15 (June 2026); `#35383A`, L* 23 (2016) | `#23292D`, L* 16 | L* 14 to 30, C* under 6 |
| Corner panels | `#2B2D30`, L* 18 (2016) | `#192023`, L* 12 | L* 9 to 25, C* under 6, darker than the fascia |
| Cab glass | `#1F242B`, L* 14 (June 2026) | sky decides | L* 5 to 25 |
| Base glass | `#131E21`, L* 10 (June 2026) | sky decides | L* 8 to 32, b* under 0 |
| Radome | `#A1A2A5`, L* 67 (June 2026, overcast) | `#AFB1AF`, L* 72 | L* 65 to 80, C* under 3 |
| Base roof | `#90867B`, L* 57, C* 8 | `#8F867C`, L* 56, C* 7 | L* 50 to 66 |
| Plant louvres | `#626568`, L* 43 | `#606467`, L* 42 | L* 34 to 50 |

- **The tan is a sourced accent.** Its base has C* 9.3, over the guide's 8 for neutral materials. Photos of 2016, July 2022 and June 2026 agree on C* 8 to 10, and it is what sets the tower off from the white concourse. No other material goes over 8 but the lamps.
- The dossier's own hex values are how the parts look, not bases. Used as bases they would come out far too dark.
- Contact darkening at the foot as in the guide's section 8. Lamps and glass take none.

## Geometry, texture, left out

- **Geometry:** everything with a size above.
- **Texture:** joints, strong lines, the pale mark, fascia ribs, louvre blades, thin glass bars.
- **Left out:** cables and brackets round the shaft, cameras and small dishes, ladders, pipes and tanks in the yard, bollards, vehicles, the trailer, signs, the concourse.
- **Images, five:** a shaft tile, base and normal, 1024 px, that wraps both ways and is 3.4 m wide by 3.64 m high; one trim sheet, base, normal and glow, each at most 2048 px.
- On the corner sides and the flare the tile's upright joint is laid by hand through the texture coordinates: name points by strip and joint, not by angle.

## Triangles

Aim for 20,000; the limit is 60,000. The GLB stays under 5 MB, aim 2.

| Part | About |
|---|---|
| Cab, penthouse, radome, whips, lamps | 6,000 |
| Collar, balconies, frames | 4,000 |
| Shaft and flare | 3,000 |
| Base building, plant block, deck | 6,000 |

## Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image.

| Part | Light |
|---|---|
| Cab glass | (0.044, 0.041, 0.038), `#3B3937`, at the sill to (0.030, 0.028, 0.026), `#302F2D`, at the head; mullions 0. The cab was dark in December 2025 |
| Base glass band, lowest row only | 0.40 cool, (0.328, 0.352, 0.40), `#9BA0AA`; about 25 percent of the panes in runs of two to four, the rest dark (the photo shows a few; share S) |
| Small windows, balcony glass, everything else | 0 |

**Lamps:** four pairs, on the penthouse's corner sides at u, v -2.85, -2.85; 2.85, -2.85; 2.85, 2.85; -2.85, 2.85. Each pair is two balls 0.5 m across, centres 0.6 m apart along the side, at 99.8 m, on one post 0.08 m thick. Material `obstruction_light`, emissive (1.0, 0.05, 0.02), steady.

## Stills

File names are local copies in `.tmp/dossier/ph/` of the worktree `X:/dev/towercab-3d.wt/tc3d-468`; that folder is swept after a week, so a missing file is fetched again from its link in the dossier's references. **Solved** cameras go into `views.photo` as given: eye in Blender metres, yaw anticlockwise from +X.

| View | Camera | Compare with |
|---|---|---|
| 1. South, whole, today | Solved: eye 7.5, -362.5, 44.5; yaw 90.13, pitch 1.99, roll -0.22; focal 1770 px on 1024 by 683. Error under 1 px, 0.2 m | 25 June 2026, `r26_o.jpg`. **The main view:** outline, collar, colours, base |
| 2. South, sharper | Solved: eye 3.3, -365.27, 47.34; yaw 90.50, pitch -1.41, roll -0.19; focal 3294 px on 3755 by 2816 | March 2018, `tw18_o.jpg`. Joints, base building, yard; **ignore its colours** |
| 3. Tower top, south-south-east | Solved: eye 110.86, -405.92, 5.33; yaw 105.45, pitch 11.04, roll 1.27; focal 8930 px on 1024 by 768 | 11 December 2016, [Flickr](https://www.flickr.com/photos/kenjet/37627450995), at 1024 px wide. Cab, panes, skirt, whips |
| 4. South-east, from the apron | Solved: eye 117.0, -123.7, 3.7; yaw 136.72, pitch 14.35, roll 0.72; focal 1640 px on 560 by 1023. Error 3 px, 0.4 m; the radome 9 px | 20 September 2025, `x1_o.jpg`. Flare from below, east side of the base |
| 5. From below | Bearing 160, 60 m, 2 m high, aimed at 85 m, 40 degrees wide (estimate) | 30 July 2022, [Flickr](https://www.flickr.com/photos/redripper24/52263721471). Flare and collar in sun |
| 6. Dusk | Bearing 125, 260 m, 3 m high, aimed at 50 m, 30 degrees wide (estimate) | 8 December 2025, `d25_o.jpg`. Lamps, dark cab, which panes glow |
| 7. Plan | Straight down, 80 m wide | 8 November 2025, `a_tower.png`: base roof, yard; the shaft leans in that picture |
| 8. From the cab | Eye 0, 0, 92.8, full turn in six stills of 60 degrees, day and night; again at 91.8, 93.8 and 89.1 | The table in "View from inside the cab" |
| 9. Across the field | 3 km on bearings 180 and 90, 10 m high, 15 degrees wide, as a silhouette | Outline only: collar, small cab and flare must read |

**In the app** take 300 m and 1 km on bearing 170, 40 m on bearing 135, 1 km zoomed to 15 degrees, straight down, and view 8, each in the morning, with the sun under 10 degrees and at night, with OSM buildings in frame. Take the straight-down still once more with the model off, to see what the two ids and Concourse C really draw.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 60000 as the triangle limit. "Near" is within 0.10 m or 1 percent, whichever is larger; M, D and S parts within 0.25 m.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | At most 60,000; 5 MB; 5; 2048 px; 11 |
| Double-sided, not opaque, open edges, inward shapes | 0 of each |
| Bounding box, X | Near -13.1 to 12.7 |
| Bounding box, Y | Near -40.5 to 11.6 |
| Bounding box, height | -3.0 (to -3.1) to near 102.2 |
| Shaft at 20, 45 and 70 m: rays along both axes | 10.26 m across |
| The same along both diagonals | 13.19 m across |
| Flare at 78, 81 and 84 m, main sides | a 5.75, 6.8, 8.55 |
| Skirt: slope's foot; fascia's foot; top edge | a 9.4 at 89.1 m; 9.35 at 88.2; 6.0 at 91.5 |
| Walkway | 91.35 m |
| Recess: ray north at u 0, height 87, from v -20, above the railing | `base_glass` near v -7.55 |
| Ray at 87 m toward the axis from 20 m out on bearing 135 | `corner_panel` |
| Rim; roof deck; penthouse; radome crown | 96.9; 95.9; 98.65; 101.6 m |
| Radome radius at 99.5 and 101.0 m | 2.1 and 2.85 |
| Glass, middle of the main sides, at 94.6 and 92.2 m | 5.47 and 5.04 m from the axis |
| Cab panes; edges shared by foot and glass at the sill | 16; 8, and no open edge there |
| Rays every 2 degrees round: from 92.8 m, 5 below to 15 above the horizon; from 91.8 m, level to 15 above | Hit only `dark_gap` mullions, or nothing within 15 m |
| The same from 92.8 m, 7 to 25 below | Only the skirt's edge, the walkway or a mullion |
| The same from 93.8 m, level to 7 above | Only mullions |
| The same from 89.1 m, 15 below to 15 above | Nothing within 8 m. Railings and balcony floors further down are outside deck |
| Faces turned to the eye at 92.8 m, within 8 m of the axis, between 84 and 95 m; walkway, skirt edge, balcony, mullions apart | 0 |
| Base: parapet; roof; plant block; yard wall; low deck | 13.0; 12.25; 5.6 and 7.0; 3.4; 3.9 m |
| `obstruction_light` balls | 8, 0.5 m across, centres at 99.8 m |
| Glow image: over mullions; over lit base panes | 0; within 3 percent of the table |
| Materials that give light by factor | `obstruction_light` alone |
| Manifest after both KDEN scripts install, in either order | Entries kept; rotations 90 and 0.53; `cameraPosition` kept |

**In the app's stills** (medians over one surface), beside the colour table above:

| Surface | Pass |
|---|---|
| Shaft joints from 250 m or more | No row or column of pixels more than 3 L* darker than its panel; nothing crawls when the camera moves 1 m at 1 km |
| Any level top, low sun | L* 80 at most |
| Night: shaft; cab; radome | L* 6 to 17 with C* under 9; L* 5 to 13 with C* under 8; L* 11 to 17 with C* under 3 |
| Night: lamps at 1 km from four sides | At least two pairs seen, red |
| Noon with the lights authored | Nothing glows |

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Cab floor and eye height | Eye 92.8 m in the model; no published figure |
| The app's ground at the tower | 1632.2 m, worked out; measured in the first app run |
| Whether the lamps flash, and the fourth pair | Steady; built |
| North side of the shaft, whips there | As the south side; no whips |
| Depth and back wall of the balconies | 1.5 m, dark glass |
| Foot of the shaft and use of the low deck | Plain concrete, no doors |
| Anything changed after 25 June 2026 | As in June 2026 |
