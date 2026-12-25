# Brief: KLAX control tower

Issue TC3D-467 (Model KLAX scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Control tower" chapter of the KLAX dossier](../dossiers/klax.md#control-tower). Read [the modelling guide](../README.md) and the ["Building it" lessons from KSFO](../ksfo.md#building-it) before the first script. Where a number here differs from the dossier, this brief says why.

- **Build:** `scripts/scenery/klax/tower.py`, giving `src-tauri/mods/tc3d-scenery/KLAX/tower.glb`, `role: tower`. The base building is part of it.
- **Origin:** the shaft's axis at ground level, 33.944001, -118.403819. Heights are metres above that ground.
- **Axis:** Blender +X is the dossier's **u** (bearing 83.3, "east") and +Y is **v** (bearing 353.3, "north"). Manifest `rotation` is 83.3, and so is the axis for `views.at`.
- **Basis letters** P, L, A, M, F, I are the dossier's. **D** is measured for this brief from the named image. **S** is an estimate settled here: build it as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.

## Rulings

| Point | Ruling |
|---|---|
| Rope X on the east face | Left out. Photos of May 2018 and July 2019 and the April 2026 aerial show none |
| Oval artwork | Built, unlit. It is there in November 2025; no source shows it lit since the night photo of 2011, where glare hides it |
| Red lamps | Four pairs, steady: no source shows them flashing |
| Lit glass | As in January 2011, the last proven night state |

## Five things that must be right

1. **A wide dark body on a thin pale shaft,** with two vaulted roofs crossed at right angles. This is the outline at 3 km.
2. **The north-south vault sails past the body** by 8 m at each end, thin-edged, on splayed white struts, with sky between struts and body.
3. **The small white-rimmed cab stands on the crossing,** clear of the vaults, with outward-leaning dark glass.
4. **The two roofs differ in colour.** The north-south one is pale, the east-west one charcoal (see "The two vaults").
5. **The blue-green bays under the body and the thin glass strip** down the north and south faces.

## Parts and sizes

### Shaft

- Square, 9.7 m a side, constant from the ground to the body (L), and 3 m down as the skirt.
- **Ribs** upright, 48 to a face (0.202 m apart, F). **Level joints** every 3.61 m, one of them at 25.9 m (L, M). Both in the texture.
- **Glass strip** in the middle of the north and south faces: 0.7 m wide, sunk 0.10 m, from the base roofs up to 65.7 m, with frames every 1.8 m (M gives 1.5 to 2.1).
- **Slot** in the body above it: 1.2 m wide, up to 65.7 m, open right back to the shaft, 1.75 m deep (M, `t08_o.jpg`: the strip's glass shows at its back up to 65.7 m; corrected from 0.6 m, S).
- **Louvres**, sunk 0.10 m: 1.2 m wide, 46.6 to 49.5 m, in the middle of the east face; 1.2 m square, centred at 53.4 m, u -1.9, in the north face (M).
- **West riser:** four pipes 0.35 m across (S) at u -6.4, v -0.85, -0.4, 0.1 and 0.55, from the saddle roof to 51 m: the outer two white, the inner two grey (`#7F858A`; the August 2011 photo, `t11n_o.jpg`, shows them dark). A bracket 2.0 m wide and 0.25 m high at each level joint ties them to the wall.

### Glass bays, east and west

One curved surface each, through the dossier's table (M). Smooth it; do not join the rows with straight lines.

- Eight panes wide: six even ones and a narrow one at each side.
- Heavy pale transoms at 61.4 and 57.8 m, 0.25 m high and 0.15 m proud. Thin frames in the texture.
- Closed at the sides with the same glass back to the shaft. The curved foot at 54.25 m ends against the shaft.

### Oval artwork

- East face, centre at 32.3 m, v 0.2; 6.5 m by 5.0 m, long axis rising 30 degrees towards the north (M; the angle D, `te07_o.jpg`).
- **An egg, not an ellipse:** the lower south end is the blunter one.
- Geometry: a flat plate 0.12 m proud with a dark ring 0.15 m wide. The pale face and its dots are a drawing on the trim sheet: on a ground of `#BEBBB4`, scattered short diagonal rows of dark dots, 0.18 m across, about 150 of them, and over them 12 curved lines 0.05 m wide in `#3A3C3E`, running rim to rim and crossing as in `t19_o.jpg`. No colour in them.

### Body

- **North and south faces** flat, at v 6.6 and -6.6. Side edges from u 12.8 at 72.4 m in to u 10.3 at 65.9 m. Lower edge a shallow curve through 64.2 m at u 0, 64.6 at 6.8 and 65.9 at 10.3 (M). The top follows the east-west vault.
- **Gables** lean from u 12.5 at 71.65 m in to u 10.3 at 65.9 m, a level foot (M, `t07_o.jpg`, also seen in `t08_o.jpg` and `t19_o.jpg`; corrected from 64.9 m). The soffit runs level from the south face to the north face, so it follows their lower edge: 64.6 m at the bay and 64.2 m at u 0 (corrected from 64.1 m).
- **Gable louvre** is a panel within the gable, not the whole of it: v -5.0 to 5.0, 66.7 to 70.1 m, sunk 0.10 m (D, `t19_o.jpg`, about 0.5 m). The dossier runs it down to the soffit, which older photos in shade seem to show.
- **Gable window:** eight panes, v -4.9 to 4.9, from 71.65 m up to 0.10 m under the roof's edge. The dossier's level head at 73.2 m would come out through the roof at the sides.
- **Recesses under the north-south vault** (D, `t19_o.jpg`, about 0.3 m): on the north face three dark squares 1.1 m wide, 71.5 to 72.75 m, centred at u 2.45, -0.3 and -2.5, and a window u -0.4 to 0.9, 66.9 to 69.0 m. On the south face the three squares only (S). All sunk 0.20 m.
- **Pipe walkway:** one tube 0.20 m across at 70.4 m right round, at u 12.5 and v 6.9, rounded at the corners. In the middle of each gable it reaches out to u 13.9 to meet the A-frame. Brackets back to the wall every 3 m, 0.08 m thick (S).

### The two vaults

- **North-south:** u -6.8 to 6.8, v -14.85 to 14.85, one circle of 24 m radius with its top at 76.85 m. Slab 0.9 m thick, square-cut edges, and a rounded lip 0.35 m across along each tip (D, `t08_o.jpg`). The tips' end faces under the lip are pale, in the roof's own colour (photos).
- **East-west:** u -12.8 to 12.8, v -6.7 to 6.7. Use the dossier's heights for its middle line and its side edges, and a smooth curve between them. It is the body's own roof, with no overhang and an edge 0.15 m thick (S).
- **At the crossing** (u -6.8 to 6.8, v -6.7 to 6.7) the east-west vault has no drop towards its sides: it stands as a dark hood north and south of the cab, 76.8 m at u 0 and 76.0 at u 6, up to 0.95 m above the north-south vault at v 6.7 (L; `t08_o.jpg`; its dark roof in the April 2026 aerial). From the eye at 77.95 m the roofs therefore start 9 degrees below the horizon, not 18.
- Where they cross, the higher surface wins. Cut them against each other: no face of one may lie inside the other within 0.02 m of its top.
- **Skylight** in each end of the east-west roof: eight panes, v -4.9 to 4.9, from u 10.7 to the gable, 0.05 m proud of the roof.
- **Colour:** the April 2026 aerial measures `#BCB6AC` on the north-south vault and `#40403A` to `#454540` on both ends of the east-west one, in full sun. The dossier's single colour is right only for the first. The 2007 photos show both pale, so do not copy them here.
- Standing seams run up the slope, 0.45 m apart, in the texture.

### Cab

Octagon, all centred on the shaft's axis. **Main** sides face u and v; **corner** sides face between. Distances are from the axis to the middle of a side.

| Height | Main side | Corner side | Basis |
|---|---|---|---|
| 82.5 m, parapet top | 6.2 | 6.95 | L |
| 80.2 m, glass head | 5.65 | 6.43 | M; corner sides worked out from the main sides' 6.9 m width |
| 77.65 m, glass sill | 4.97 | 5.76 | M; the same, from 6.35 m |

- **White band** under the glass: straight down from the sill to 76.50 m at the four points with v +-3.17 and 76.20 m at the four with v +-4.97, which is just inside the vaults all round. Band and glass share their eight points at the sill: no ledge, lip or gap.
- **Panes:** three on each main side, one on each corner side. 16 in all, flat.
- **Mullions:** closed boxes 0.15 m wide and 0.10 m deep (D, `t08_o.jpg`), centred on the glass, at the eight corners and twice on each main side. From the glass head each runs on to the ceiling as a second closed box, 0.14 m wide and 0.10 m deep, leaning inward behind the fascia: 0.06 m inside the cab's outside at 80.15 m, 0.68 m inside it at 81.06 m.
- **Fascia** from the glass head out to the parapet top, joints every 1.0 m in the texture. Parapet 0.4 m thick, roof deck at 81.6 m.
- **Ceiling:** the dark underside of a closed slab. Its rim stands at 81.0 m, 0.60 m back from the fascia, and from there the underside rises 0.45 m inward: nearer or level, it shows through the fascia in the app as dashes. It is higher than the window heads on purpose: see "View from inside the cab".
- **Penthouse:** an octagon turned like the cab, 4.0 m from the axis to each side, not the dossier's circle (D, April 2026 aerial and `t08_o.jpg`; the lidar's 4.0 m stands). Dark walls, roof at 84.3 m with a white rim 0.3 m wide, round cap 1.6 m in radius up to 84.7 m.
- **Railing** on its rim: top at 85.4 m, white, eight posts and two rails, 0.06 m thick.
- **Four arms,** white boxes 0.8 m wide (M, `t07_o.jpg`, `t08_o.jpg`) and 0.75 m deep (S), one over the middle of each main side: from 4.0 m out at 84.0 m, curving down to 7.2 m out at 82.5 m (M, `t07_o.jpg`, `te07_o.jpg`, `t08_o.jpg`), cut square at the end.
- **Main mast:** u 4.3, v 1.1, to 87.9 m, 0.10 m square, with a drum 0.35 m across and 0.5 m high on top.
- **Whips:** eight, 0.06 m square, on the deck 5.3 m from the axis, at 20, 65, 110, 155, 200, 245, 290 and 335 degrees anticlockwise from +X, tops at 87.3 and 86.1 m by turns (S; today's set is unconfirmed).

### Struts, frames and balconies

All mirrored to the other side. Tubes have at least 10 sides.

- **Main struts, outer and inner branches, cross tubes, fins, A-frames:** the dossier's table. Each upper end runs 0.1 m into the vault's underside. Branches are 0.45 m thick, inner ones 0.35 m (D, `t08_o.jpg`).
- **Cross tubes** have flat ends and pass in front of the strut's foot; the strut runs on 1.2 m below them and ends in a blunt point.
- **A-frames** also carry a flat pale plate 1.2 m wide at 66.5 m, reaching back to the gable (D, `t19_o.jpg`, about 0.5 m).
- **Upper balconies:** floor 58.4 m, tapered box, 0.45 m deep at the tip and 0.9 m at the shaft (M, `t07_o.jpg`, `t08_o.jpg`, `t19_o.jpg`; corrected from 1.1 m at the tip).
- **Lower balconies:** floor at 51.2 m. Carry the bowed fascia from 49.1 up to 51.3 m: the dossier's photo figure of 50.8 m leaves it 0.5 m short of the lidar's floor.
- **Railings** 1.1 m high on all balconies, posts every 1.5 m and one top rail, 0.06 m thick. No infill.
- **Dishes:** on each upper balcony one, a drum 1.2 m across and 0.4 m deep on a short post, at the outer north corner. No more: they change.

### Base building

| Part | Build |
|---|---|
| East vault | u 13.8 to 30.1, v -21.6 to 21.8, crown 24.35 m along v 0, a circle of 43 m radius, eaves 18.5 m. Slab 0.9 m thick with a dark edge, seams along v |
| East block walls | u 14.7 to 29.2, v -15 to 15, up to the vault. Ribbed as the shaft, level joints every 3.6 m |
| Its ground storey | On the east side, set back 2.0 m from 0.3 to 5.7 m, v -13 to 13, dark, with a floor at 0.3 m and four plain columns 0.8 m across (S). Solid to the ground on the other sides |
| East wall windows | Two, 0.9 m wide and 1.6 m high, sills at 17.8 m, v -2.3 and 0.7 (D, `t18_o.jpg`, about 1 m) |
| End walls | North and south: a middle panel v +-15, u 18.5 to 25.5, 6 to 16 m, of bay glass in a grid of 1.75 m panes (S, from `t18_o.jpg`) |
| Eaves tubes | White, 0.40 m across. At each of the four corners a V from one foot at v +-15.4, 6.0 m high, u 17.0 or 27.0, up to the eaves' underside at v +-20.5, u 1.7 either side of the foot (S, from `t18_o.jpg`) |
| Saddle roof | u -10.2 to 13.8, v -8.2 to 8.2, slab 0.5 m. Middle line 13.7 m at u -10.2, 15.8 at -6, 18.2 at 0, 19.4 at 5 and 19.8 from 10 on (D, lidar plot, 0.3 m). Side edges 1.5 m lower. The shaft passes through it |
| Sunken deck | 18.8 m, u 5 to 13.8, v -2.7 to 2.7 |
| Walls under the saddle | A plain block set in 1.0 m from the roof's edges at u -9.2 and v +-7.2, ribbed; its west end open from 0.3 to 4.0 m and 3 m deep, dark (S) |
| East canopy | u 29.2 to 35.2, v -8.3 to 8.3, 0.35 m thick, falling from 16.5 to 13.7 m, side edges 1.2 m lower, its underside open to the ground |

- Every wall and column runs down to -3 m. Undersides of blocks that overlap differ in depth by 3 cm.
- The canopy stops 0.8 m short of way/413226908 and the block 4 m short of the utility plant. Build nothing in those gaps.

## View from inside the cab

- Closed shells, outward normals, single-sided, opaque glass, as the guide's section 4 says.
- Seen from the eye at 77.95 m the vault roofs fill the view from 18 degrees below the horizon down, on all four sides. That is the outside deck, and it is right. Between the sides the view goes further down.
- The window heads stand 21 degrees above the horizon, and the ceiling 30.
- **Why the high ceiling:** with terrain flattening off the ground lies 1.2 m lower and the eye 1.2 m higher in the model (measured in the app). A ceiling at the window heads would then cut the view 11 degrees above the horizon; at 81.0 m it starts at 20.

## Eye height and manifest

The app adds `cameraPosition.height` to its own field elevation for KLAX, 125 ft (38.1 m), not the published 127.8 ft. The model stands on the ground **the app draws**, and that is not the real 32.16 m: with terrain flattening on, which is the default, the app levels the whole airport between the runway thresholds. Worked out from its code and runway table, the ground at the tower is then **34.15 m**; in the app it measured 34.17 m.

| Terrain flattening | Ground | Eye in the model at height 74.0 |
|---|---|---|
| On (default) | 34.15 m, worked out | 77.95 m |
| Off | 32.97 m, measured in the app | 79.13 m |

- The dossier's eye is 78.3 m, good to 0.5 m. **74.0** keeps both cases between the sill (77.65) and the window heads (80.2). The dossier's 71.5 to 72.4 m would put the eye below the vaults' crossing with flattening on.
- **Measure it in the app before the stills:** take the model's ground from `window.__tc3d.scenery` (its `modelMatrix`), and set height = 77.95 + ground above sea level - 38.1. If that differs from 74.0 by more than 0.3 m, report it.

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 33.944001, "lon": -118.403819, "height": 0, "rotation": 83.3 },
  "replaces": ["way/413226266", "way/534332717", "way/1372242249"]
}
```

- `cameraPosition`, written by this script alone: `{ "lat": 33.944001, "lon": -118.403819, "height": 74.0, "heading": 102 }`. The heading is the bundled one.
- No `removes`, and no `flashingLight`: the lamps are steady.
- **Stay drawn:** way/1447844650 with its two parts, way/1372242211 and way/413226908.

## Materials

Eleven, all opaque, single-sided, metallic 0. Nothing but the guide's limits applies where a cell is silent.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shaft_panel` | Shaft, base walls | `#BCB5A8`, the dossier's `#BDB4A5` brought under C* 8 | 0.80 | 1 |
| `body_panel` | Body faces, soffit, penthouse walls | `#656666` | 0.75 | 1 |
| `seam_roof` | North-south vault with its tips' end faces; by vertex colour the east-west vault and the base roofs | `#BCB6AC`; east-west `#6B6B66`; base vault `#8E8E86`; saddle and canopy `#BCB6AC` | 0.90 | 1 |
| `dark_trim` | Vault and base edges, lower balcony fascia | `#6E7278` | 0.55 | 1 |
| `white_panel` | Cab fascia, band, arms, penthouse rim | `#D9D4C8` | 0.50 | 1 |
| `white_steel` | Struts, tubes, A-frames, the riser's outer pipes, transoms, railing on the penthouse | `#E4E2DB` | 0.50 | 1 |
| `matt_top` | Cab deck, parapet top, penthouse roof, arm tops, balcony floors, sunken deck, fins | `#C9C5BC`; fins about `#BEBAB2` by vertex shade 0.88 | 0.90 | 1 |
| `cab_glass` | Cab panes only | `#14191C` at the sill to `#24312F` at the head | 0.10 | 2 |
| `bay_glass` | Bays, strip, skylights, gable and base windows | `#3A787D` | 0.15 | 5.5 |
| `dark_gap` | Louvres, recesses, mullions, rails, whips, walkway tube, ceiling, the riser's inner pipes | `#3A3C3E`; walkway tube, rails, whips and pipes `#7F858A` by a lighter strip of the sheet | 0.90 | 1 |
| `obstruction_light` | The lamps, nothing else | `#5A1512` | 0.50 | 1 |

- **Why the dark colours are lighter than the photos.** The app shows a sunlit wall at about 0.58 of its linear colour, less 0.04: that reproduces KSFO's measured shell (L* 56) and white walls (L* 71). So `#6A6D6E` was expected to come out as `#3B3E3F`, the body in the photos; at roughness 0.50 it measured L* 39 in the app, because the sun's reflection adds to the paint. `#656666` at 0.75 measured 31. The photo's own colour as a base would come out black. In Blender the body looks too pale: judge it in the app.
- **The bay's blue-green is a sourced accent** (photos of 2008, 2019 and November 2025), C* 20 in the file.
- The lamps and all glass take no contact darkening.

## Geometry, texture, left out

- **Geometry:** everything with a size above.
- **Texture:** shaft ribs and joints, body panel joints (panels 3.0 by 1.5 m, S), roof seams, fascia joints, louvre blades, thin glass frames, the oval's dots and wires.
- **Left out:** the ropes, floodlights, cables, ladders, rails and cameras at the cab's foot, base fittings, cars, the pipework under the balconies.
- **Images, five:** a shaft tile, base and normal, 512 px square, 16 ribs wide by one joint high (3.23 by 3.61 m), wrapping both ways, so three tiles fill a face; and one trim sheet, base, normal and glow, each at most 2048 px.

## Triangles

Aim for 30,000; the limit is 60,000. The GLB stays under 5 MB, aim 2.

| Part | About |
|---|---|
| Vaults and body | 5,000 |
| Cab, penthouse, arms, masts | 6,000 |
| Bays, shaft, oval | 4,000 |
| Struts, A-frames, walkway | 7,000 |
| Balconies, rails, dishes | 4,000 |
| Base building | 4,000 |

## Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image.

| Part | Light |
|---|---|
| Glass bays | (0.38, 0.48, 0.38), `#A6B8A6`, even; frames, transoms and side panes 0. The greenish white is an accent sourced from the January 2011 photo |
| Glass strips | (0.31, 0.39, 0.31), `#97A897`, 75 percent of the panes, the rest dark, never more than two dark ones together |
| Gable windows | Three neighbouring panes of eight at 0.40 neutral, the rest dark. Skylights dark |
| Square recess at u 2.45, north face | 0.40 warm: it is lit in the 2011 photo |
| Cab glass | The guide's row: `#3B3937` at the sill to `#302F2D` at the head, joints 0 |
| Base windows | East pair dark; end panels 0.40 cool, 60 percent of the panes (S) |
| Everything else, the oval included | 0. No floodlight on the shaft: the 2011 photo's orange is apron light |

**Lamps:** four pairs on the penthouse roof at u +-3, v +-3. Each pair is two balls 0.5 m across, centres 0.6 m apart along v at 85.0 m, on one post 0.08 m thick. Material `obstruction_light`, emissive (1.0, 0.05, 0.02), steady, so no rate.

## Stills

File names are the local copies in `.tmp/dossier/ph/` of this worktree; links and dates are in the dossier. A missing one is fetched again from its link. **Solved** cameras go into `views.photo` as given: eye in Blender metres, yaw anticlockwise from +X.

| View | Camera | Compare with |
|---|---|---|
| 1. North-east, whole | Solved: eye 88.4, 138.5, 8.2; yaw -123.16, pitch 11.75, roll -0.20; focal 4903 px on 1920 by 2899 | 5 July 2019, `t19_o.jpg`. Form, struts, bays, oval |
| 2. South, looking up | Solved: eye -20.3, -241.5, 4.3; yaw 85.18, pitch 15.76, roll -0.84; focal 18415 px on 3888 by 2592 | 20 October 2008, `t08_o.jpg`. Cab, struts, slot; shape only |
| 3. East, close | Solved: eye 564.6, -0.8, 73.2; yaw 179.91, pitch -0.82, roll -0.92; focal 38515 px on 2304 by 3072 | 23 February 2007, `t07_o.jpg`. Gable, A-frame, bay; ignore ropes and roof colour |
| 4. East, whole with the base | Solved: eye 507.7, 2.8, 53.2; yaw -179.75, pitch -1.52, roll -0.62; focal 14269 px on 2304 by 3072 | The same day, `te07_o.jpg`. Base vault; ignore ropes |
| 5. South-east, today | Bearing 150, 330 m, 8 m high, aimed at 55 m, 25 degrees wide (estimate) | 1 November 2025, `f25a_o.jpg`. Colours, present state |
| 6. South-south-west | Bearing 205, 900 m, 5 m high, aimed at 50 m, 10 degrees wide (estimate) | 10 August 2011, `t11n_o.jpg`. West riser, skylight; ignore ropes |
| 7. Plan | Straight down, 80 m wide | 9 April 2026, `a_tower.png` in `.tmp/dossier/`: two roof colours, penthouse, arms |
| 8. Base, north-east | Bearing 40, 90 m, 6 m high, aimed at 12 m, 50 degrees wide | 20 May 2018, `t18_o.jpg`, lower part |
| 9. From the cab | `cameraPosition`, full turn in six stills of 60 degrees, day and night; again at eye 79.13 | The guide's test |
| 10. Night | Bearing 20, 600 m, 5 m high, aimed at 55 m, 12 degrees wide | 1 January 2011, `t11c_o.jpg`. Which panes glow, and the lamps |
| 11. Across the field | 3 km on bearings 353 and 83, 10 m high, as a silhouette | Outline only |

**In the app** take 1 km on bearing 173, 300 m on bearing 40, straight down, and view 9, each in the morning, with the sun under 10 degrees, and at night, with OSM buildings in frame. Take the straight-down still once more with the model off, to see what the three ids really draw.

## Measured checks

On the GLB read back from disk, beside `measure.standard`. "Near" is within 0.10 m or 1 percent, whichever is larger; M, D and S parts within 0.25 m.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | At most 60,000; 5 MB; 5; 2048 px; 11 |
| Double-sided, not opaque, open edges, inward shapes | 0 of each |
| Bounding box, u | Near -14.0 to 35.2 |
| Bounding box, v | Near -21.6 to 21.8 |
| Bounding box, height | -3.0 (to -3.1) to near 87.9 |
| Shaft at 20, 35 and 45 m: rays along both axes | 9.7 m across |
| Rays down on the north-south vault at u 0, v 8, 12, 14.8 | 75.45, 73.6, 71.7 m |
| Rays down on the east-west vault at v 0, u 8, 10, 12 | 75.4, 74.6, 73.5 m |
| The same two sets: material and vertex colour | `seam_roof`; pale on the first, `#6B6B66` on the second |
| Rays up at u 0, v 12 and -12, from 60 m | Vault underside near 72.7 m |
| Cab: parapet top; roof deck; penthouse roof | 82.5; 81.6; 84.3 m |
| Glass, middle of the main sides, at 80.2 and 77.65 m | 5.65 and 4.97 m from the axis |
| Cab panes | 16 |
| Edges shared by band and glass at the sill | 8, and no open edge there |
| Rays from eyes at 77.95, 79.0 and 79.95 m, every 2 degrees round, from 15 below to 2 above the horizon; from 77.0 m, from level to 2 above | Hit only `dark_gap` mullions, or nothing within 15 m. The vault roofs are the outside deck: they are counted apart, and stay 9 degrees or more below the horizon |
| The same from 77.95 m, 2 to 15 degrees above | The same |
| Any face with its front to those eyes between 76.9 and 81.0 m, within 8 m of the axis, mullions apart | 0 |
| Ray west at v 0 from u 60, heights 72.4, 68.5, 60, 48, 32.3 | `bay_glass`, `dark_gap`, `bay_glass`, `dark_gap`, the oval's face |
| Rays at the strip, north and south, at 30, 40 and 60 m | `bay_glass` |
| East vault crown and eaves | 24.35 and 18.5 m |
| `obstruction_light` balls | 8, 0.5 m across, centres at 85.0 m |
| Glow image: mean over bay panes; over frames | Within 3 percent of the table; 0 |
| Materials that give light by factor | `obstruction_light` alone |
| `manifest.json` after both KLAX scripts install, in either order | Two entries; rotations 83.3 and 83.0; `cameraPosition` kept |

**In the app's stills** (medians over one surface):

| Surface | Pass |
|---|---|
| Body, sunlit; in shade | L* 22 to 34, C* under 6; L* 6 to 22, C* under 9 |
| North-south vault against east-west vault, straight down at noon | The first at least 25 L* lighter |
| Shaft, sunlit | L* 50 to 64, C* under 8, no rib pattern that crawls when the camera moves 1 m at 1 km |
| Bay glass, sunlit | L* 25 to 45, C* 8 to 22, between green and blue |
| Cab glass, day | L* 5 to 25 |
| Any level top, low sun | L* 80 at most |
| Night: bays; cab; shaft | L* 55 to 72; 5 to 13; 6 to 17 with C* under 7 |
| Night: lamps at 1 km from four sides | At least two pairs seen, red |

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Cab floor and eye height | Eye 77.95 m in the model; no published figure |
| Ground storey and walls under the saddle roof | Plain and dark, as in "Base building" |
| Whips and dishes of today | Eight whips, two dishes |
| Whether the lamps flash | Steady |
| Night light since 2011 | As in 2011 |
| Restoration of the artwork | The oval as it stood in November 2025, no ropes |

## Questions for the owner

None for this model.
