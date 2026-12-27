# Brief: KSMF walkway to Concourse B

Issue TC3D-647 (Model KSMF: walkway from Terminal B to Concourse B). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Walkway to Concourse B" chapter of the KSMF dossier](../dossiers/ksmf.md#walkway-to-concourse-b). Read [the modelling guide](../README.md) and [the KSMF lessons](../ksmf.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is worked out here from two of those together. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- **The drawings give numbers only** (owner ruling). They are the architect's sheets attached to county bid 41016, cited in the dossier. No sheet, crop, tracing or file made from one goes into the repo, an image of the model, or a release. The window posts and solid walls marked P here were read off sheets A-110, AI121 to AI123 and AI133 for this brief.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No lettering, no signs, no lamps, no jet bridges, no masts. The birds, glass and brass inside are art: leave them out.
- **The walkway as it stands today:** closed outside and not yet open. Yellow sheathing, scaffolds, roof guard posts and fences of the building site are left out.

| | |
|---|---|
| Script | `scripts/scenery/ksmf/walkway.py`, started from `scripts/scenery/ksmf/terminal_b.py` |
| Output in `scenery/KSMF/` | `walkway.glb`, and a new `card.webp` |
| Origin | 38.693727, -121.592774: the middle of the hub's tall north glass |
| Zero height | Terminal B's: the south plaza, 8.25 m elevation. The laser's ground at the origin is 0.03 m under it |
| Blender +X is **u**, bearing | 90.7 |
| Blender +Y is **v**, bearing | 0.7, toward Concourse B |
| Manifest `rotation`, and the axis for `views.at` | 90.7 |
| Manifest `height` | From test 21. Expected 0 |
| Skirt | 5 m, to -5.0, on every wall and column that meets the ground |
| Against Terminal B's frame | The same axes and heights. x = u + 116.7, y = v - 218.1 |

**Every u, v and height below is Terminal B's,** cameras included. Write them so in the script, and subtract the origin (-116.7, 218.1) in one place.

**Hub and southern bridge have axes of their own.** s runs at bearing 135.7 toward Terminal B, t at 45.7 toward the people mover, both zero at the origin: u = -116.7 + 0.7071 (s + t), v = 218.1 + 0.7071 (t - s). One helper turns them. "South-west side" is t negative, "north-east side" t positive.

From `terminal_b.py` take `paint`, `add`, `bar`, `rings`, `rod`, `walls`, `Plan`, the image drawing, the measures and the stills. Copy what is needed; do not import. From `common/`: `mesh`, `textures`, `glb.export`, `glb.slim`, `manifest.install`, `measure` and `views`.

## Rulings

| Point | Ruling and reason |
|---|---|
| Frame | **Terminal B's axes, not the hub's.** Three of the five parts lie along them, and the joint is then exact |
| Concourse B in OSM | **It stays, and the connector runs into it.** See "Joint with Concourse B" |
| Terminal B's model | **Not changed.** The connector's end and side go into its closed walls |
| Outside of the northern bridge | **The southern bridge's bands, one storey lower** (orchestrator decision). No photo shows the finished outside. Its window posts are the drawing's |
| Roof at Concourse B's hall | **Flat, ending against the wall** (orchestrator decision) |
| Floor's fall of 0.46 m to the concourse | **Left out: bands and roof run level.** Where it falls is not shown, and 0.46 m at 500 m is under two pixels |
| Columns nobody has seen | One round column under the middle of each northern pier head; three thin ones on the connector's west side; a second row under the terminal connector. See "Supports" |
| The two open stairs to the ground | **Not built, and no door drawn.** In April 2026 the hub's door stood open in the wall without a stair, and no source shows the northern one. The look guide builds a part in its last proven state |
| Panes the drawing hatches, v 299.4 to 315.6 | **Plain glass.** The sheet does not say what the hatching means |
| Raised strip along the low roof in sheet AI133 | **Left out.** Its height is not given, and no photo shows it |
| Roof boxes in the flyover film of 2023 | **Left out.** The film is out of date |
| Night | **Unlit** (orchestrator decision). It was dark outside in September 2026 |
| Obstruction lights | **None:** none seen |

## What a controller notices

The cab's eye is at u 42.35, v -125.93, 39.1 m up.

| Part | Distance | Bearing | Below the horizon | From the cab |
|---|---|---|---|---|
| Roof at Terminal B's wall | 201 m | 343 | 5.7 degrees | Roof in view over Terminal B's block |
| Southern bridge, middle | 298 m | 342 | 3.9 | Roof in view over Terminal B's block |
| Stair tower's top | 337 m | 337 | 3.5 | Top in view |
| Hub, south end of the high roof | 344 m | 338 | 3.4 | In view |
| Hub, top of the high roof | 375 m | 336 | 2.7 | **In view** |
| Low roof's tip | 396 m | 335 | 3.9 | Just hidden |
| Northern bridge, v 285 | 446 m | 338 | 3.7 | **In view from here on** |
| Northern bridge at Concourse B | 497 m | 340 | 3.3 | In view |

One metre is 4.4 pixels at the hub and 3.3 at the far end, at 60 degrees; 4.4 times that at 15.

| Order | What | Care |
|---|---|---|
| 1 | **The hub's S-shaped roof** over Terminal B's north-west part | Exact curve, thin tip, pale and matt |
| 2 | The northern bridge: a straight pale roof over a dark band of glass | Straight, bands at their heights |
| 3 | From the apron and a camera flown up: tall dark glass, two roofs, the plain stair tower | Posts at their places |
| Plain | Undersides, piers, north-east side, the connector's east wall | Flat faces, joints in the image |

# Parts and sizes

## Bridges

One section for all of it, at two heights. Offsets are out from the wall face.

| Band, from the top | Southern bridge and terminal connector | Northern bridge and concourse connector | Face | Material |
|---|---|---|---|---|
| Roof band | 17.2 to **18.95** m | 8.4 to **10.15** m | 0.70 m out | `panel` |
| Dark strip | 16.55 to 17.2 | 7.75 to 8.4 | 0.30 m in | `dark_gap` |
| Glass | 13.55 to 16.55 | 4.95 to 7.75 | 0.10 m in | `wall_glass` |
| Lower band | 11.6 to 13.55 | 3.7 to 4.95 | 0 | `panel` |
| Underside | 11.6 | 3.7 | | `panel` shaded 0.75 |
| Basis | M | I, sizes P | Roof band P, rest S | |

| Part | Wall faces | Basis |
|---|---|---|
| Terminal connector | West u **-25.1**, east u **-13.4**, v 65.6 to the bend | P |
| Southern bridge | t **-7.2** and **7.2**, s 37.7 to the bend | P |
| Neck, between hub and northern bridge | t **-7.5** and **7.5**, from s -15.7 to the bend | P |
| Northern bridge | West u **-137.2**, east u **-126.2**, v from the bend to 340 | P |
| Concourse connector | West u -137.2, east u **-125.2**, v 340 to **372** | P |

- **Work the bends out: a corner is where two faces meet.** At Terminal B that is (-25.1, 116.3) and (-13.4, 125.0), at the hub (-137.2, 228.0) and (-126.2, 238.2). The dossier read them up to 1.1 m farther north. All bands and rims are mitred there.
- **Roof:** a rim 0.35 m wide at the top height. The deck begins 0.60 m behind the outer face, 0.25 m under the rim, and falls 0.10 m to the middle line. The rim's inner face leans between the two.
- **The strip's soffit** (underside of the roof band) rises 0.05 m outward. The ledge between lower band and glass falls 0.03 m outward.
- **The roof band's overhang stops** 0.3 m inside what it meets: Terminal B's block, the hub, the stair tower. On the terminal connector's east side it begins at v 102.8, past the station's roof, with a closed end. The concourse connector's east side has none: its roof band is flush with the wall.

**Solid stretches,** where `panel` runs from the lower band to the roof band, flush with the lower band and without a dark strip:

| Where | Stretch | Basis |
|---|---|---|
| Terminal connector, west | v 65.6 to 74.5 | P |
| Terminal connector, east | v 65.6 to 105.6 | P |
| Southern bridge, north-east side | s 38 to 42 | P, about 0.5 m |
| Southern bridge, south-west side | Behind the stair tower, to s 47.2 | P, M |
| Neck, both sides, round to the bends | All of it: plant rooms stand behind | P |
| Northern bridge, east | v **327.2 to 340** | P |
| Concourse connector, east | All of it, v 340 to 372: the hall stands there | P |
| Concourse connector, west | v 369.5 to 372 | P |

### Window posts

Pale posts, 0.10 m wide, from the foot to the head of the glass, flush with the lower band and so 0.10 m proud of the glass. Geometry: they stand in no even rhythm, so no tile can hold them.

| Wall | Places | Basis |
|---|---|---|
| Southern bridge, both sides, s | 48.3, 50.8, 53.8, 55.1, 58.1, 59.3, 62.3, 64.8, 66.0, 68.4, 71.6, 72.7, 75.8, 77.0, 79.4, 80.6, 83.0, 86.1, 87.3, 90.4, 92.8, 94.0, 96.5, 97.7, 100.1, 101.3, 104.4 | P, M |
| The same, farther on | 105.8, 108.6, 111.1, 112.3, 114.7, 115.9, 118.1, 119.6, 122.7, 123.9, 126.9, 129.3, 130.6, 133.0, 134.2 | P |
| The same, north-east side only | 42.0 and 45.2 | S |
| Terminal connector, west, v | 74.5, 75.7, 78.2, 81.2, 82.5, 84.9, 86.1, 89.1, 91.6, 92.8, 95.3, 98.3, 99.5, 102.0, 103.2, 105.5, 108.7, 111.1, 112.3, 115.3 | P |
| Terminal connector, east, v | 105.6, 108.7, 111.1, 112.3, 115.4, 117.8, 120.8, 123.3 | P |
| **Northern bridge, both sides** | From each joint J southward: J less 0.6, 3.05, 5.5, 6.7, 9.15, 11.6, 12.8, 15.25, 17.7, 18.9, 21.35 and 23.8, with J at v 340.0, 315.6, 291.2 and 266.8 | P |
| The same, south of v 242.4 | West 241.8, 239.35, 236.9, 235.7, 233.25, 230.8; east 241.8, 239.35 | P |
| Concourse connector, west, v | 340.6, 343.05, 345.5, 346.7, 349.15, 351.6, 352.8, 355.25, 357.65, 358.85, 361.3, 363.75, 364.95, 367.4, 369.5 | P |

- Leave out every post inside a solid stretch; the one at its edge, v 327.2 on the east, stays. That makes 42 posts on the southern bridge's south-west side and 44 on the other; 69 on the northern bridge's and connector's west side and 44 on the east.

## Hub

| Part | Plan | Height | Basis |
|---|---|---|---|
| Ground floor, `base_grey` | s -16 to 38, t -10 to 10 | Ground to 4.35 m | P, M |
| Low north part, glass on three sides | s -16 to 0 | 4.35 m to the low roof | P, M |
| Tall part, glass, both sides | s 0 to 24 | 4.35 m to the high roof | P, M; north-east P |
| Behind it, both sides: solid below, glass above | s 24 to 35.9 | Solid to 13.3 m | M; north-east P |
| Solid end of both sides | s 35.9 to 38 | To the roof | M |
| South end wall, whole width | s 38, t -10 to 10; the bridge and its girders go into it | Ground to the roof | P |
| Tall north glass over the low roof | s 0, t -10 to 10 | Low roof to high roof | P, M |
| Stair tower, plain | s 37.8 to **46.9**, t **-11.4** to -7.0 | Ground to **18.65 m** | P, M |
| Stair and lift tower, plain | s **8.85 to 27.3**, t 9.7 to **14.3** | Ground to **15.9 m** | P; top M, 0.7 m |

- **Glass** stands 0.10 m behind the solid faces: |t| 9.9 and s -15.9. The tall north glass stands at s 0.
- **Cross-bar** on both sides of the tall part: 13.18 to 13.34 m, s 0 to 24, flush with the posts (M).
- **Posts** as on the bridges, both sides, s: -14.4, -11.9, -8.9, -5.8, -2.8, -0.3, 0.9, 3.3, 6.4, 8.8, 10.0, 11.9, 14.6, 16.4, 17.7, 19.5, 22.2 and 24.0; above the solid part 25.3, 27.7, 30.7, 33.2, 34.7 and 35.9 (P, M; north-east P where it could be read).
- On the north-east side posts and glass behind the lift tower begin at its roof.
- Posts of the tall north glass: t 0, 2.4, 4.8 and 7.2 on both sides. Posts of the low north wall: t 0, 2.8, 5.6 and 8.5 on both sides, the inner ones from the neck's roof up (S).
- **Corner posts** 0.20 m square at s -16 and at s 0.
- Both towers have flat roofs like the bridges', 0.25 m under their rims, `flat_white`.

### The two roofs

Both curve along s only; across they are level (M). Each is a closed slab, t **-11.5 to 11.5**.

| Roof | Height of the top edge at s |
|---|---|
| **High,** s -3.7 to 38 | -3.7: 21.4; 0.4: 21.55; 4: **21.6**; 9.5: 21.45; 15.3: 21.0; 21.2: 20.2; 27: 19.4; 32.9: 18.85; 38: 18.6 |
| **Low,** s -18.2 to 0.6 | -18.2: 12.2; -13.6: 13.1; -7.8: 13.7; -2: 14.1; 0.6: 14.22 |

- **One smooth curve through the points,** with no bend at any of them. Cut it every 2.0 m at most and shade it smooth.
- **Edge band 1.05 m deep** on all sides, `edge_metal`, a hard edge above and below. Underside parallel to the top, `edge_metal` shaded 0.75.
- **Thin north tips:** the tip's own edge is 0.30 m high, and the full depth is reached 2.0 m behind it on the high roof (M) and 1.0 m on the low one (S, by the night film).
- The top is one closed skin without a rim. Its seams run along s, 0.40 m apart (P), in the relief only.
- **The low roof ends inside the tall part at s 0.10 where |t| is under 9.9.** Only its overhangs run on to s 0.6, with closed ends. A roof edge farther inside would show through the glass as dashes.
- The southern bridge's roof stands 0.35 m over the high roof's end: a plain step. P-74 shows it white behind the grey edge.
- The low roof passes 1.4 m over the neck's roof at s -16. The neck's roof runs under its tip.

## Supports

All `concrete`, round columns of 16 sides, skirt to -5.0. Heads and girders end a little over the underside they carry, so nothing hangs free.

| Where | Columns | Head | Basis |
|---|---|---|---|
| s 45.3 and s 71.7 | Two, t -4.1 and 4.1, 2.1 m across | t -6.5 to 6.5, 2.4 m along s, 9.6 to 11.65 m | P, M; head F |
| s 87.5 | One, t 0, 2.0 m | t -7.0 to 7.0, 2.4 m along s, 9.6 to 11.65 | M, 1 m; head F |
| s 118 | One, t 0, 3.0 m | t -7.0 to 7.0, 3.0 m along s, 9.6 to 11.65 | M, 1.5 m; head F |
| Girders between them | | Two, t -4.1 and 4.1, 1.5 m wide, 9.95 to 11.62, s 37.8 to 134 | M, F |
| **Terminal connector** | West row u **-26.5**, east row u **-19.5**, both at v **75.1 and 104.3**, 2.2 m across | u -28.2 to -14.4, 2.6 m along v, 9.6 to 11.65 | West P; east row and heads F, 1.5 m |
| Its girders | | Two, u -26.5 and -19.5, 1.6 m wide, 9.75 to 11.62, v 72.5 to 107 | F |
| Northern bridge, v 340, 315.6, 291.2, 266.8, 242.4 | One, u -131.7, **2.0 m** | u -137.0 to -126.4, 2.4 m along v, 2.55 to 3.75 | Places P; column and depth S |
| Concourse connector, west side only | Three, u -136.2, v 349.7, 357.0 and 364.3, 0.90 m | None | Places P; shape S |

- **The terminal connector's columns stand 1.5 m east and 2.1 m south of the dossier's places.** They were read again on sheet A-110 against the connector's own west wall, 1.1 m from it. The second row is in the builder's model published by Engineering News-Record.
- The west girder and heads stand out past the connector's wall. Their tops fall 0.05 m from the wall outward.
- About 4.3 m stay clear under the northern bridge at the service road, v 278 to 285. No girder is drawn there.

## Joint with Terminal B

**`terminal_b.py` and `terminal-b.glb` stay as they are.**

- **South end:** the connector runs to v 65.6, 0.4 m inside the block's north wall at v 66.0, and is closed there. The block's rim passes 3.9 m over it.
- **East side:** from v 65.6 to 101.2 the whole section, roof and underside included, runs on to u **-12.8**, 0.3 m inside the station's wall at -13.1. Without that a slot 0.3 m wide would be left. At v 101.2 it steps back to -13.4, inside the station's north end at 101.5.
- No rim and no overhang on that stretch: the roof's deck ends against the station's wall.
- **Of the station's west glass, 13.8 to 19.9 m, a strip 0.95 m high shows over the connector's roof,** v 76.4 to 101. It is lit at night in Terminal B's model. It is right as far as is known, and only a camera in the west sees it.
- The block's north glass runs on behind the connector's end. Nothing shows of it there.

## Joint with Concourse B

**way/133659981 is not hidden:** it is the whole concourse. OSM draws the hall's west wall 2.3 to 2.6 m too far west, so 88 sq m of the hall lie inside the connector, v 340 to 371.1. The low west part's south wall, v 371.0, crosses the connector 1 m before its end.

| Seen from | What the overlap looks like |
|---|---|
| West | Nothing over 3.7 m: the connector's closed wall stands 9.5 m in front of the hall's. Below, the hall's wall shows in the shade under the connector, 2.5 m too far west |
| Above, if OSM draws the hall lower than 10.15 m | The hall's roof ends at the connector's plain east wall |
| Above, if it draws the hall higher | The hall's wall rises out of the connector's roof, 2.4 m in from the edge |
| North | The connector's end shows over the low part's roof as a closed panel |

How high the app draws it was not measured. Every case is a clean crossing of closed faces, so **no wall is cut to fit the outline.**

**So that no wall flickers:** no face of this model may lie parallel to one of OSM's walls within 0.30 m of it. OSM's planes here:

| OSM wall | Place |
|---|---|
| Hall, west | u -127.5 at v 339.3 to u -127.8 at v 371.1 |
| Hall, south | v 339.3 to 339.4, from u -127.5 eastward |
| Low part, south | v 370.9 to 371.1, u -138.1 to -127.8 |

- This model's faces there are u -125.2 and -126.2, v 338.8, 340.0, 341.2 and 372.0. All pass.
- Level faces: test 22 compares the OSM roof with 3.7, 9.8 to 9.9 and 10.15 m.
- The connector's end at v 372.0 is closed, `panel` over its whole height. The roof has a rim there and on the east side.

# Manifest and OSM

Entry in the shared `scenery/KSMF/manifest.json`, written by `common/manifest.py`. No `role`. The other entries and `cameraPosition` stay. **The version stays 1.1.0** (owner ruling: Terminal B, Parking Garage 2 and this walkway are published in it once, together).

```json
{
  "id": "walkway",
  "modelFile": "walkway.glb",
  "scale": 1,
  "position": { "lat": 38.693727, "lon": -121.592774, "height": 0, "rotation": 90.7 },
  "replaces": []
}
```

- **It hides nothing.** The walkway is no building in OSM. way/1212941342 is the building site, a surface, and is not drawn.
- The satellite picture may show the ground before or during the works. Add no plate over it. Report it with a still.

# How much detail

| Distance | What is seen there | What it gets |
|---|---|---|
| 340 to 530 m, the cab | Hub roof, northern bridge | Curve, bands, dark strip and overhang as geometry |
| 100 to 340 m, flown up | Everything | Posts, cross-bar, piers, girders, thin roof tips as geometry |
| 20 to 100 m | Any one part | Panel joints, level bars of the hub's glass and roof seams in the image |

**Left out:** open stairs, doors, rails, roof guard posts, hatches, vents, gutters, lamps under the eaves, the escalators and all else inside, people-mover track, roads, fences, plants.

# Materials

Eight. All opaque and single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `panel` | Bands, solid walls, both towers, undersides | `#C2C2BC`, from the panel tile | 0.55 | 1 |
| `flat_white` | Roofs and rims' tops of bridges and towers | `#EBEBE8` | 0.90 | 1 |
| `hub_roof` | Tops of the hub's two roofs | `#C3C5C6`, relief from the seam tile | 0.90 | 1 |
| `edge_metal` | Edge bands and undersides of the hub's roofs, posts, cross-bar | `#B9BDBF` | 0.55 | 1 |
| `wall_glass` | All glass | `#20272C` at the foot of a pane to `#2A3338` at its head | 0.15 | 5.5 |
| `base_grey` | Hub's ground floor | `#9A9A98` | 0.85 | 1 |
| `concrete` | Columns, heads, girders | `#BDB8AE` | 0.88 | 1 |
| `dark_gap` | Dark strip under the roof bands | `#3A3C3E` | 0.90 | 1 |

| Part | Reading | Taken |
|---|---|---|
| Panels | P-74, sun: `#CCCCC5`, 0.75 of the light of the garage's white frame in sun, `#E8E9DB` in P-4 | The same share of that frame's `#D9DAD8` (D). So the walkway is a step darker than Terminal B's white |
| Bridge roofs | P-74: `#F5F6EE`, and white from above in Sentinel-2 | Terminal B's flat roofs |
| Hub roof | P-74 at a flat angle: `#A4AAAF`. From above as bright as the bridges' roofs or brighter | Terminal B's pale metal. Pale matters more than grey |
| Edge bands | P-74: `#9A9F9D` | The guide's grey painted panel |
| Glass | P-74 in shade: `#4E5B72`; April 2026: `#2E3A58`, blue cast | The guide's coated glass, neutral. The app adds the sky |
| Ground floor | April 2026: `#77737B`, unfinished | Raised for the app's tone curve, and neutral: `#8F9498` in shade turned dark blue on Terminal B |

- **No accent colour anywhere.** Every base stays under C* 8, the guide's limit for neutral materials.
- Panes vary by up to 3 L* in base colour. No blinds.
- Contact darkening as in the guide's section 8 on hub, towers and columns. Under the bridges' roof bands and the hub's eaves 0.80, fading out in 1.5 m.

## Images

Three, all drawn by the script. No photo and no drawing is used.

| Image | Size | Holds |
|---|---|---|
| Glass, colour | 512 by 512 | Four panes side by side and two rows, each 1.485 m high: foot to head tone, pane differences, and one level bar 0.06 m high at the foot of each row, for the hub (row height F) |
| Panel tile, colour | 512 by 256 | 6.10 by 3.05 m: upright joints every 1.525 m, level ones every 1.525 m, 0.92 of the panel, 0.03 m wide (S). Wraps both ways |
| Roof seams, relief | 256 by 256 | 1.6 m, a seam every 0.40 m along s. Strength 0.4 |

- **Cut every glass wall at its posts;** each pane takes one pane of the image, whatever its width. The seam lies behind the post.
- **The bridges' glass has no level bars** (M). It takes the part of a row above the bar.
- On the hub the rows start at 4.35 m, so that the seventh bar falls on the cross-bar.
- Small parts take one plain spot. Tangents wherever there is relief.

# Night

**No material glows; the file holds no emissive factor and no emissive image.** The film of September 2026 shows work lamps inside and a dark outside. A photo after the opening, due in early 2027, changes this in a later version.

- Terminal B beside it is lit. The contrast is right while the walkway is closed.
- Glass must read as unlit glass, not as a hole: L* 1.5 to 12, with the posts visible.

# Building and judging

## Traps to expect

- **Hidden level edges draw dashes through a wall.** Decks begin 0.60 m behind the outer face; no floor is drawn inside; the low roof stops at the tall glass.
- **Two sets of axes.** Build hub and southern bridge in s and t and turn the points, never the finished object, so that normals and tangents stay right. The two systems have the same handedness: nothing is mirrored, and no order of corners is turned.
- **Posts at 400 m are 0.4 pixels wide.** If they crawl when the camera moves, bring post and glass closer in tone. Never make them wider.
- **The long roof bands are seen nearly edge-on.** A band is one straight piece between two bends; no joint is geometry.
- **Two GLBs meet.** Test 13 loads `terminal-b.glb` beside this one, at (116.7, -218.1) in this model's metres.

## Budget

**Aim for 9,000 triangles; test 1 fails over 25,000. The GLB stays under 2 MB, aim 1.** The guide's limits are 150,000 and 5 MB; Terminal B has about 25,000 and 1.5 MB. Posts 3,500, columns and heads 2,000, bridges 1,500, hub 1,500, the rest 500.

## Stages

| Stage | Build | Judged on |
|---|---|---|
| 1. Masses | Bridges, bends, neck, hub, both roofs, towers, piers. One grey. Manifest entry | Stills 1 to 5; tests 3 to 14 |
| 2. Detail | Bands, dark strips, rims, thin tips, posts, cross-bar | Stills 1 to 8 |
| 3. Materials | Images and colours | All stills |
| 4. In the app | Install, height, OSM hall, colours, card | "In the app" |

## Stills

**Solved** cameras go into `views.photo`: eye in u, v and height, yaw anticlockwise from +X. The photos lie in `X:/dev/towercab-3d.wt/tc3d-647/.tmp/dossier/`; P-74 in `X:/dev/towercab-3d.wt/_kept/ksmf-544-dossier/ph/p74/`. A missing one is fetched again from its link in the dossier.

| Still | Camera | Compare with |
|---|---|---|
| **1. South-west side** | Solved: eye -153.54, 127.69, 6.52; yaw 41.80, pitch 1.69, roll -0.76; focal 1324 px on 1920 by 1080 | `out/tl_2790.png`, April 2026. **Main view.** In the still the tall glass's top corner falls on pixel 241, 350, the stair tower's right top on 1035, 375, the glass foot at s 104.4 on 1904, 459. The photo's lens bows lines: up to 17 pixels inward at its left and right edge, nothing in the middle |
| **2. From above, over the garage** | Solved: eye -89.75, -252.55, 31.15; yaw 107.80, pitch -16.50, roll -1.92; focal 3818 px on 3840 by 2160; crop 2500, 0, 3500, 150 | `p74/i.jpg`, October 2026. **Newest view:** roof, bands, colours. The photo lies up to 12 pixels lower at the concourse than this camera gives |
| 3. Piers | Solved: eye -33.71, 66.18, 11.79; yaw 89.98, pitch -2.27, roll 2.84; focal 807 px on 1200 by 850 | `ph/w9/1.jpg`, January 2026. About 1 m along the bridge |
| **4. From the cab, day and night** | Eye 42.35, -125.93, 39.1; aimed at -114, 215, 18; 60 and 15 degrees wide; and 15 wide aimed at -131, 330, 8. **With `terminal-b.glb` loaded** | The order above |
| 5. Plan | Straight down, 340 m wide, over u -75, v 219 | The tables above |
| 6. Hub, close | Eye -165, 215, 2, aimed at -120, 222, 12; and from the other side eye -70, 250, 20, aimed at -108, 215, 10; 60 degrees | Night film frame `out/ns9c.png`; `ph/commons/a.jpg`, both without their colours |
| 7. Joint with Terminal B | Eye -70, 130, 32, aimed at -20, 82, 15; and eye -45, 85, 3, aimed at -20, 80, 11; 60 degrees. With `terminal-b.glb` | No slot, no gap, nothing cut off in the air |
| 8. Joint with Concourse B | Eye -185, 335, 22, aimed at -130, 356, 6; and eye -120, 300, 30, aimed at -130, 356, 9; 60 degrees. OSM's outline as `views.block`, once 6 m and once 13 m high | Clean crossings, no wall in two colours |
| 9. Same field and across | 300 m and 1 km on bearing 260, 5 m and 40 m high; 3 km on bearings 260 and 330 as a silhouette | S-curve and low step known by outline; no crawling posts |
| **10. The card picture** | Eye -300, 330, 120; aimed at -3, 62, 5; 60 degrees wide; sun in the west-south-west; **640 by 360**, WebP, at most 150 KB | Walkway in front, Terminal B in the middle, tower behind it, garage at the right edge. If the tower is cut or hidden, raise the eye, up to 160 m |

**For the owner, from the app:** stills 2, 4 by day and night, 8, 9 at 300 m, and 10.

**The card:** it replaces the one of Parking Garage 2 if that has landed, since only this view shows all of release 1.1.0. Whichever of the two models lands second makes it, with all four models installed.

## Gates

On the GLB read back from disk, beside `measure.standard` (limit 25,000) and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M and F parts within 0.25 m, S parts as built. A miss fails the build. Places are in u, v or s, t as named.

1. Triangles at most 25,000; GLB at most 2 MB; 3 images, longest side 512 px; 8 materials.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents: 0 of each.
3. Bounding box: u -137.9 to -12.7, v 65.6 to 372.0, height -5.0 to 21.6.
4. Rays down on the high roof at t 0 and at t 11: s 4 at 21.60 m, 9.5 at 21.45, 21.2 at 20.20, 32.9 at 18.85.
5. The same on the low roof, from 18 m down, since the high roof's tip reaches over it: s -13.6 at 13.10 m, -7.8 at 13.70, -2 at 14.10.
6. The high roof's slope along s, sampled every 0.5 m, changes by at most 1.5 degrees from one sample to the next, and turns from falling more to falling less exactly once.
7. Rims: 18.95 m at (s 88, t 7.7) and at (-25.6, 90); 10.15 m at (-137.7, 280) and (-125.4, 356). Decks 18.60 m at (s 88, t 0) and 9.80 m at (-131.7, 280).
8. **Southern bands:** rays from t -40 toward +t at s 89 meet `panel` at 18.0 m on t -7.9, `dark_gap` at 16.9 on -6.9, `wall_glass` at 15.0 on -7.1, `panel` at 12.5 on -7.2, `concrete` at 10.6 on -4.85.
9. **Northern bands:** rays eastward at v 281 meet `panel` at 9.5 m on u -137.9, `dark_gap` at 8.1 on -136.9, `wall_glass` at 6.0 on -137.1, `panel` at 4.3 on -137.2, and nothing at 3.0.
10. **Hub, south-west side,** rays toward +t: at s 13 `base_grey` at 2 m on t -10, `wall_glass` at 8 and 17 m on -9.9, `edge_metal` at 20.7 m on -11.5; at s 31 `panel` at 8 m, `wall_glass` at 15 m.
11. Hub, north-east side, rays toward -t at s 15: `panel` at 8 m on t 14.3, `wall_glass` at 17 m on 9.9. Tower tops 15.9 m at (s 9.0, t 12), stair tower 18.65 m at (s 46.7, t -9.5). Stair tower's face on t -11.4 at 10 m.
12. **Solid stretches:** rays at the glass's middle height meet `panel` at (-13.4, 104) from the east, (-126.2, 334) from the east, (-137.2, 371) from the west and at s -19 on t -7.5 and 7.5. Post counts 42, 44, 69, 44 on the bridges, 20 and 8 on the terminal connector, each within 0.05 m of its list.
13. **Joint, with Terminal B loaded:** rays down on a grid of 0.05 m over u -13.7 to -12.95, v 66.3 to 101.0, from 21 m, meet nothing under 18.5 m. The same over u -25.0 to -13.2, v 65.9 to 66.2. No face of the two models lies within 0.02 m of another in one plane.
14. **OSM's outline:** no face of this model lies within 5 degrees of parallel to one of the three OSM walls and within 0.30 m of it, over the length they share, from -5 to 25 m.
15. The connector is closed toward the hall: rays westward from u -120 at v 345, 356 and 368, heights 4, 6 and 9.5 m, meet `panel`.
16. Columns: a level ray at 1 m meets each of the 18 named columns at its place, within 0.05 m. Rays up at (-131.7, 281) from 0 m meet nothing under 3.65 m.
17. No two faces in one plane within 0.02 m, or 0.05 m on faces wider than 20 m.
18. **Unlit:** no material has an emissive factor over 0 or an emissive image.
19. `manifest.json` after all scripts present have installed, in any order: `walkway` with an empty `replaces`, every other entry as before, version 1.1.0, `cameraPosition` unchanged. `terminal-b.glb` is byte for byte the same. `python src-tauri/resources/check_scenery.py --strict scenery/KSMF` passes.
20. **Two tests are proved by breaking them:** end the connector's east side at u -13.4 all along, and move its east wall to u -127.6. Tests 13 and 14 must fail.

## In the app: measured once and recorded

These are calibrations. Write the figures into [the KSMF lessons](../ksmf.md). A miss changes the one number named, or is reported.

21. **Height first.** Read the drawn ground at both origins, this one and Terminal B's (38.691749, -121.591464), with terrain flattening on. **Set `height` to Terminal B's ground minus this one's,** rounded to 0.01. Terminal B's was 7.07 m. If it falls outside -0.8 to 0.8, report before installing. With flattening off, record how far the roofs then miss Terminal B's joint, and change nothing.
22. **OSM's hall.** Read the height of its roof and of the low west part's roof over this model's zero, with flattening on. If either lies within 0.10 m of 3.7, 9.80 to 9.90 or 10.15 m, raise the roof of the concourse connector, v 340 on, by 0.15 m and say so. Take stills from the west, from above and from the north, and two more with the camera moved 0.5 m: no wall flickers.
23. Ground at the corners, against the origin; the laser's figures in brackets. Hub north-west 38.693767, -121.592984 (-0.18), hub south-east 38.693545, -121.592386 (-0.62), pier at s 87.5 38.693162, -121.592072 (0.30), pier at v 291.2 38.694387, -121.592935 (-0.60), connector 38.695052, -121.592974 (-0.14). No foot shows a gap.
24. In sun: `panel` 3 to 10 L* under Terminal B's `white_panel` facing the same way, C* under 6; `hub_roof` L* 55 to 72; no level face over L* 80. Change only the base that misses.
25. Glass of the hub at noon L* 15 to 32 from 300 m, with posts visible; at 1 km no flat navy.
26. From the cab: say which parts show over Terminal B, with a still at 15 degrees. The hub's roof and the northern bridge from about v 285 on are expected. A part that shows and is called hidden above is reported.
27. Movement: at 300 m and 1 km, stills 0.5 m and 1 m apart. Posts, bands and roof edges do not crawl.
28. Night: glass L* 1.5 to 12 with darkening on and off; walls L* 6 to 17 with darkening on, at most 28 with it off; C* under 3 (concrete under 7); nothing glows. Terminal B's strip of lit glass over the connector's roof: a still from the west for the owner.
29. Straight down with the model off and on: which works the satellite picture shows beside it. The tests of tower, Terminal B and garage still pass.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Outside of the northern bridge and the concourse connector | The southern bridge's bands, one storey lower |
| Columns of the northern bridge, columns under the concourse connector | One of 2.0 m a head; three of 0.90 m |
| East row under the terminal connector | u -19.5 |
| Offsets of glass and dark strip, joints of the panels | 0.10 and 0.30 m; 1.525 m |
| Hub's north-east side: finished panels and glass | As the south-west side; plain towers |
| Hatched panes, v 299.4 to 315.6 | Plain glass |
| Finished colour of the hub's ground floor | Mid grey |
| Height of OSM's hall in the app | Test 22 |
| Open stairs, night light | Left out, unlit |

Nothing here stops the build. A photo after the opening changes a colour, a stair or the light, not the outline.

# Questions for the owner

All are built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| Are the two open stairs to the ground left out? | **Yes.** No photo shows either of them standing, and from the cab neither can be seen | Built from the drawing's plan, as closed blocks of steps |
| Does the card of KSMF show the airport from the north-west? | **Yes.** From the south Terminal B hides the walkway | The garage's card from the south stays |
