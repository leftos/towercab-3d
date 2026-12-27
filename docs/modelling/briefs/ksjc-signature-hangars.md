# Brief: KSJC Signature hangar row

Issue TC3D-686 (Model KSJC: Signature hangar row). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Signature hangar row" chapter of the KSJC dossier](../dossiers/ksjc.md#signature-hangar-row). Read [the modelling guide](../README.md), [the KSJC lessons](../ksjc.md) and [those of the KOAK hangar](../koak.md#oakland-maintenance-center-hangar) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, M, F, I are the dossier's. **N** is measured on the NAIP photos of 29 May 2024 and 19 May 2022 (public domain). **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **No number comes from Esri, Google or Bing, or from a drawing.** Every L row was measured again for this brief on the lidar of 14 April 2020. What the dossier took from the Esri aerial (its letter A) was measured again on NAIP.
- Where a source seems to disagree by less than 0.2 m, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No company name, emblem, hangar number or other lettering, no flags, vehicles or aircraft, no light masts, no jet bridges.
- **State of today:** NAIP of May 2024 and an [air photo of 8 August 2025](https://commons.wikimedia.org/wiki/File:2025-08-09_02_13_11_UTC_View_of_San_Jose_Mineta_International_Airport_in_San_Jose,_Santa_Clara_County,_California_from_an_airplane_heading_for_San_Francisco_International_Airport.jpg) show all eight hangars. The FAA assessment of December 2025 names them as standing.

| | |
|---|---|
| Script | `scripts/scenery/ksjc/signature_hangars.py`, started from `scripts/scenery/koak/maintenance_hangar.py` |
| Output in `scenery/KSJC/` | `signature-hangars.glb`, one file for the whole row, no `role` |
| Origin | 37.362245, -121.935747: on the apron in front of hangar 3, u 78, v -38 |
| Blender +X is **u**, bearing | 139.05, along the row toward the tower |
| Blender +Y is **v**, bearing | 49.05, toward the apron |
| Manifest `rotation`, and the axis for `views.at` | 139.05 |
| Manifest `height` | 0 |
| Skirt | 5 m, to h -5.0, on every wall and post that meets the ground |

**The words used here.** A *pair* is two hangars under one roof. The *front* faces the apron, the *street side* is the other. A *leaf* is one sliding door panel. The *band* is the pale upper part of the walls. A *pen* is a screened yard for plant on an office roof. The *terminal* is the low executive terminal between hangars 1 and 4, not Terminal B.

# One rule for every point: the climb

u and v are the dossier's. **Every height below, called h, is above the apron at the foot of that building's own front.** One function places every point:

`place(u, v, h) = (u - 78, v + 38, h + 0.0027 (u - 78))`

- **Why:** the app's apron climbs evenly toward the tower, 1.85 m from hangar 7 to hangar 8 with terrain flattening on and 1.72 m with it off. The real one climbs 0.8 m, most of it before hangar 1. Built on the real levels, hangar 8 beside the tower would stand 0.9 to 1.0 m deep in the drawn apron.
- The climb fits the drawn apron within 0.2 m along the whole row, in both settings. The tilt of 0.15 degrees cannot be seen. Upright edges stay upright.
- **Cameras take the shift, never the climb.**

# Rulings

| Point | Ruling and reason |
|---|---|
| Number of hangars | **Eight.** The published count of seven is older than hangar 8, which NAIP shows complete in 2022 and 2024 |
| Hangars 1, 2 and 8 | **One roof, one closed shape,** 231 m long. The two roofs meet, with 0.1 m between their front edges in the lidar |
| Hangars 1 to 6 and 8 | **One section for all.** Their front edges lie 14.23 to 14.46 m over their own aprons |
| Doors | **All closed.** In the lidar two stand a little open, so the leaves are drawn at their closed places |
| Hangar 8's front | **As the others** (I). Its opening was empty in 2020; the head and the south jamb are measured |
| Slatted roofs | The open half of the entrance canopy is **built blade by blade.** The curved screens are **closed skins** |
| Obstruction lights | **None:** the FAA obstacle file has no record for any hangar |
| Card picture | **Stays.** It shows the tower and Terminal B. The hangars lie outside its view |

# What the controller sees

The cab's eye is at u 531.3, v 48.4 and 27.05 m above the origin with flattening on (40.40 m elevation, drawn ground 13.35). With it off the origin is drawn at 14.45, and the eye stands 25.95 m above it.

| Part | Distance | Bearing | Below the horizon |
|---|---|---|---|
| Hangar 8, roof corner nearest the tower | 130 m | 273 | 5.2 degrees |
| Its foot | 131 m | 273 | 11.2 |
| Hangar 1, middle of the door | 298 m | 301 | 3.5 |
| Terminal, apron end | 353 m | 305 | 3.5 |
| Hangar 4, near front corner | 379 m | 305 | 1.9 |
| Hangar 6, near front corner | 541 m | 309 | 1.4 |
| Hangar 7, near front corner | 719 m | 311 | **0.14** |
| Hangar 7, far front corner | 821 m | 312 | 0.14 |

At 130 m one metre is 13 pixels at 60 degrees and 56 at 15. At 300 m it is 5.5 and 24, at 720 m 2.3 and 10.

| Order | From the cab | Care |
|---|---|---|
| 1 | Hangar 8's end wall and the white roofs behind it, falling away to the street | Edges, colour, the small vents |
| 2 | The fronts in one line, seen at a slant: thin eave, pale band, dark grey, pale doors in steps | Leaf steps, band foot, windows |
| 3 | Hangar 7, twice as high, its front edge almost at the horizon. The upper half of its near end wall shows over the other roofs; of the same walls of hangars 4 and 6 only the top metre | Height and end wall |
| 4 | The gaps at u 0 and 164 to 209, the second with the terminal | Gaps clear, terminal's front end |
| Plain | The whole street side: offices, screens, canopy | Right shapes, few triangles |

**The cab never sees the street side.** An aircraft on approach does, and so does a camera flown there.

## Six things that must be right

1. **Every roof is one flat plane falling to the street.** No ridge, no parapet.
2. **The fronts have three tones:** pale band, dark grey, pale doors.
3. **The leaves step back toward the middle on four tracks,** and the two middle ones lie in one plane.
4. **Hangar 7 is nearly twice as high,** and stands 6.5 m further back.
5. **The roof overhangs every wall by about a metre.**
6. **No name anywhere,** and nothing in its place.

# Parts and sizes

## Hangars

| Block | Hangars | Roof, u | Roof, v | Middles of the door openings, u |
|---|---|---|---|---|
| A | 1, 2 and 8 | 209.45 to 440.6 | -83.25 to -44.45 | 248.7, 324.7, 401.0 |
| B | 3 and 4 | 9.5 to 164.0 | -83.25 to -44.45 | 48.75, 124.75 |
| C | 5 and 6 | -156.15 to -1.65 | -83.25 to -44.45 | -116.9, -40.9 |
| D | 7 | -283.95 to -181.2 | -110.85 to -50.9 | -232.45 |

L, 0.1 m. Hangar 8's end: wall L at u 439.6, overhang as on the others; NAIP puts the finished edge at 440.9, within 0.6 m. A dark line 0.12 m wide crosses block A's roof at u 363.95 (N). It is built as a flush cell of `roof_white`, 0.40 m wide at tone 0.80: thinner and black it broke into dashes from the cab.

| Part | Blocks A to C | Block D | Basis |
|---|---|---|---|
| Roof at the front edge | **14.25** | **26.05** | L |
| Roof at the street edge | 12.65 | 23.63 | L |
| Eave: upright face of the edge | 0.45 | 0.45 | F |
| Front wall, v | -45.55 | -52.0 | L |
| Street wall, v | -82.2 | -110.05 | L |
| End walls, inside the roof's end | 1.0 | 1.0 | L |
| Door opening, wide | 68.5 | 91.9 | L |
| Door opening, head | 8.5 | 19.1 | L; P for A to C |
| Leaves | eight of 8.56 m | eight of 11.49 m | L |
| Leaf faces, v, from the jamb to the middle | -46.5, -46.9, -47.3, -47.65 | -52.95, -53.45, -54.0, -54.5 | L |
| Foot of the band, level all round | 11.0 | 20.1 | M |
| Floor before each door, from the leaves to the wall, and at its outer edge | 0.30, 0.25 | 0.50, 0.45 | S |
| The floor's outer edge, v | -45.20 | -51.65 | S |

- **Soffit** from the eave's foot back to the wall, parallel to the roof.
- **Foot of hangar 7's band:** solved from the roof edges on [Nucor's](https://www.nucorbuildingsystems.com/project-gallery/signature-flight-hangar/) third photo, 19.8 to 20.2 at both corners. The same check on its first photo gives 11.0 for the others.
- **Each leaf step is an upright face in `plain_white` at tone 0.53,** a grey one. In `dark_gap` a step seen almost edge-on broke into dashes at 1 km. The face at the jamb is `wall_grey` in the front's shade. The line between the two middle leaves is flush, 0.16 m wide, at 0.60 of the leaves' paint.
- **A dark floor closes the ground before each door,** jamb to jamb, inside the block's closed shape. The satellite picture shows the real roof's white edge there. The leaves start at the floor, which does not run on behind them, and its front face runs down as the skirt.
- **The floor's paint** is `roof_white` at tone 0.10, its front face and ends at 0.18, since an upright face gets less light in shade. In June sun the floor measures L\* 15 to 31, and it is darker than the leaves at every hour.
- **Hangar 7's floor lies 0.20 m higher,** because the drawn ground does: with terrain flattening on it stands 0.14 m over h 0 at the near jamb and 0.39 to 0.42 at the far one. A floor at 0.30 was buried there and the white strip showed.
- **The head's underside** runs back to the leaves and rises 0.1 m on the way. Leaves end 0.05 m above it.
- **One window in each leaf,** in its middle: 3.2 m wide, from h 1.05 to 2.35, a flush cell of `leaf_glass` (F, both apron photos, 0.3 m). The same on hangar 7 (S).
- **Colours of the walls:** see "Materials". The band is a change of paint, flush: the lidar shows no step that can be told from the shadow of the eave.
- **Clerestory,** street wall only: a flush strip from h 11.3 to 12.1, from 1.5 m inside each end, `clerestory` (M that it is there, S for the size). None on block D and none on the end walls.

**Roof vents,** round, closed, `silver`, eight sides, level tops:

| Block | Middles, u | v | Across | Above the roof | Basis |
|---|---|---|---|---|---|
| A, hangars 1 and 2 | 286.7 and then -64.8, -49.5, -26.9, -11.4, 11.4, 26.9, 49.5, 64.8 from it | -50.4 | 1.0 | 1.5 | L |
| A, hangar 8 | 377.2, 392.3, 400.0, 409.8, 425.2 | -60.0 | 1.0 | 1.5 (S) | N |
| B | The same eight steps from 86.75 | -50.4 | 1.0 | 1.5 | L |
| C | The same eight steps from -78.9 | -50.4 | 1.0 | 1.5 | L |
| D | -278.3, -260.0, -241.7, -223.4, -205.0, -186.8 | -60.0 | 1.7 | 1.6 | L |

The place in the middle, u 286.7, holds no vent: the figures are steps to both sides. That makes 35 vents.

## Low buildings on the street side

All stand against a hangar's wall and end 3 cm inside it. Tops are level but for the climb. All L but where marked.

| Part | u | v, back to | Top, h |
|---|---|---|---|
| Six offices | -141 to -108, -50 to -17, 25 to 57, 116 to 149, 224 to 257, 316 to 349 | -91.9 | 4.4, with a rim 0.3 m wide to 4.95 along the street |
| Three entry blocks | -87 to -71, 78.7 to 94.8, 278.7 to 294.8 | -88.2 | 4.4 |
| Entry block, hangar 8 | 363.2 to 374.9 | -88.4 | 4.5 |
| Office, hangar 8 | 385.3 to 438.8 | -92.0 | 4.4 |
| Four large pens | -130.2 to -119.0, -38.9 to -27.4, 35.3 to 46.7, 326.8 to 338.1 | -87.8 | 6.95 |
| Two small pens | 135.0 to 138.2, 235.0 to 238.2 | -87.7 | 6.95 |
| Two pens, hangar 8 | 404.0 to 410.7, 426.1 to 433.8 (N) | -86.3 (N) | 6.95 (S) |
| Hangar 7, offices | -182.2 to -167.9 | from -92.2 to -45.1, beside the hangar | 4.65, rim to 5.1 on the far side and both ends |
| Its pen | -182.2 to -177.3 | from -82.0 to -64.5 | 7.0 |
| Hangar 7, shop | -182.2 to -167.6 | from -110.0 to -100.8 | 4.75 |

- Pens are plain closed boxes in `silver`. What stands in them is left out.
- **Street windows** (S): one flush band of `leaf_glass`, h 1.0 to 2.8, from 1.5 m inside each corner, on the six offices, hangar 8's office and the long outer side of hangar 7's.

**Three curved screens,** quarter arches in `silver` over an office's end, closed skins on the office roof:

| v | -92.0 | -91.8 | -91.2 | -90.8 | -90.2 | -89.2 | -88.2 | -87.2 | -86.2 | -82.2 |
|---|---|---|---|---|---|---|---|---|---|---|
| h | 4.4 | 5.8 | 6.5 | 7.2 | 7.7 | 8.5 | 9.05 | 9.4 | 9.55 | 9.6 |

| Screen | Straight end, u | Curved end at the hangar, u | Curved end at the street, u | Basis |
|---|---|---|---|---|
| Office at 224 | 223.6 | 234.0 | 240.0 | L |
| Office at 116 | 149.6 | 139.2 | 133.2 | L, the mirror image |
| Hangar 8 | 385.0 | 403.2 | 409.2 | N; the same arch, carried 2.0 m further out to v -94.0 |

- **The curved end in plan:** straight from the hangar to v -86, then out by 6 m times the square of (-86 - v) / 6. Close it with an upright face in `wall_grey`.
- **Hangar 8's screen:** the table's heights, each 2.0 m further out, and level at 9.6 from v -88.2 to the hangar (S). Its curved end begins at v -88 instead of -86. Along the rest of that office a beam 0.3 m square at v -93.9, top h 4.4, u 409.2 to 438.8, with six bars 0.2 m square back to the wall at u 410.2, 414.0, 417.8, 421.7, 432.7 and 436.0, and a closed slab 0.3 m thick between u 424.5 and 430.0 (N places, S sizes).

## Terminal and entrance canopy

Heights above 14.45 m elevation, the ground there. All L but where marked.

| Part | u | v | Top, h |
|---|---|---|---|
| West wing | 177.9 to 188.3 | -74.3 to -39.7 | 5.4, rims 0.5 m wide to 6.0 along both long sides |
| East wing | 188.3 to 202.9 | -79.6 to -40.5 | 4.85, rim 0.3 m wide to 6.3 on the three free sides |
| Canopy over the apron door | 180.2 to 184.4 | -39.7 to -38.5 | 3.35, 0.3 m thick |
| Nine roof units, 0.4 m into the roof | middles 190.7, -73.9; 191.3, -63.3; 191.3, -52.7; 190.7, -48.2; 197.5, -71.0; 197.5, -51.1; 199.9, -63.4; 201.2, -71.0; 201.2, -47.8 | 3.0 by 1.7 m; the first, fourth and last two turned a quarter | 6.4 |

- **Glass** in `hall_glass`, h 0.5 to 3.3: the west wing's apron end from u 178.5 to 187.7, and its long west side from v -73.0 to -41.0. F: a photo from inside shows glass to the apron and along one side. The rest is `wall_grey`.
- **Entrance canopy,** both halves on one curve:

| v | -96.9 | -95.5 | -94.5 | -93.5 | -92.5 | -91.5 | -90.5 | -89.5 | -88.5 |
|---|---|---|---|---|---|---|---|---|---|
| h | 9.45 | 9.05 | 8.6 | 8.2 | 7.9 | 7.55 | 7.3 | 7.0 | 6.8 |

| v | -87.5 | -86.5 | -85.5 | -84.5 | -83.5 | -81.5 | -79.5 | -77.5 | -75.5 | -73.9 |
|---|---|---|---|---|---|---|---|---|---|---|
| h | 6.6 | 6.4 | 6.3 | 6.2 | 6.15 | 6.1 | 6.05 | 6.2 | 6.45 | 6.65 |

- **Closed half:** u 177.9 to 188.3, 0.35 m thick (S), `plain_white`. It runs over the west wing's end.
- **Open half:** twenty blades along u from 164.3 to 177.85, 0.5 m wide and 0.12 m thick (S), middles at v -96.65 and every 1.15 m to -74.8 (L). They lie on three curved beams at u 164.6, 169.2 and 173.9 (L), 0.3 m wide and 0.35 m high (S).
- **Posts** 0.3 m thick (S) under each beam and at u 178.4 and 187.8, at v -95.0 and -83.5; under the three beams at v -75.0 too.

# Footprint, OSM ids and the manifest

- **Hide all seven,** seen drawn in the app for this brief: way/564793910, way/564793911, way/564793912, way/564793913, way/953636595, way/564793914 and way/564795107. The model covers each of them within the 1.5 to 3 m by which OSM is out of place.
- **Everything across the street, the masts' yard beyond u 455 and the open sheds beyond hangar 7 stay.**

Entry in the shared `scenery/KSJC/manifest.json`, written by `install` in `common/manifest.py`:

```json
{
  "id": "signature-hangars",
  "modelFile": "signature-hangars.glb",
  "scale": 1,
  "position": { "lat": 37.362245, "lon": -121.935747, "height": 0, "rotation": 139.05 },
  "replaces": [
    "way/564793910", "way/564793911", "way/564793912", "way/564793913",
    "way/953636595", "way/564793914", "way/564795107"
  ]
}
```

- **The airport's `version` becomes 1.2.0,** once for this model, Terminal A and the rental-car garage together. `install` keeps the number it finds: write 1.2.0 by hand if the file still says 1.1.0, else leave it.
- The entries `tower` and `terminal-b`, `cameraPosition` and `card.webp` stay as they are.

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | Roofs with eaves and soffits, walls, leaf steps, vents, offices, pens, screens, terminal with its units, canopy blades, beams and posts, door lamps |
| **Flush cells of another material** | Band, windows, clerestory, terminal glass, roof line, line between the middle leaves |
| **In an image** | Ribs of the walls, panes of the terminal glass and their light |
| **Left out: under 0.1 m or unseen from the cab** | Drainpipes, gutters, door rails, seams of the roof, slats of the screens, bolts, handles |
| **Left out: not the building, or not proven** | Fences and gates, trees, garden, light masts, parked aircraft, vehicles, ground power units |
| **Left out by ruling** | Names, emblems, hangar numbers, and the dark plate high on the front beside them in the apron photos |

**No roof seams, not even drawn:** from the cab the roofs are seen at 1 to 5 degrees, where a seam every 0.6 m would be under a pixel and crawl. Give the roof sheets a tone of their own by vertex colour every 15.45 m along u, at most 1.5 L\* apart (S).

# Materials

Eleven, all opaque and single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `roof_white` | All hangar roofs, office, pen and terminal tops; **the floors before the doors, shaded 0.10** | `#D9DAD8` | 0.90 | 1 |
| `band_white` | The band on all four sides, upright ribs | `#D3D4D2` | 0.55 | 1 |
| `end_pale` | End walls toward the tower under the band, level ribs | `#CFCBC1` | 0.60 | 1 |
| `wall_grey` | Street walls and the ends away from the tower under the band, level ribs; low buildings; **the front round the doors, shaded 0.74** | `#9FA3A7` | 0.55 | 1 |
| `plain_white` | Leaves, eaves, closed canopy; soffits shaded 0.80, leaf steps 0.53. No image | `#D9DAD8` | 0.60 | 1 |
| `silver` | Vents, pens, screens, units, blades, beams, posts, lamp boxes. No image | `#B4B9BC` | 0.55 | 1 |
| `clerestory` | Strip in the street band. No image | `#B9C4CC` | 0.40 | 1 |
| `dark_gap` | The head's underside. No image | `#3A3C3E` | 0.90 | 1 |
| `leaf_glass` | Windows in the leaves and the offices. No image. With 2 they mirrored the sky in shade and turned paler than their leaves | `#161C20` | 0.15 | 0.35 |
| `hall_glass` | Terminal glass only | `#1E3034` at the sill to `#2A3338` at the head, bars `#8F9498` | 0.15 | 2.3 |
| `door_lamp` | Lamp lenses only. No image | `#D9DAD8` | 0.40 | 1 |

**Where the colours come from.** No photo is calibrated, so they serve for ratios in linear light against the band beside them.

| Part | Reading | Taken |
|---|---|---|
| Band | Pale and neutral in every photo | The tower's white, `#D3D4D2`, which measured L\* 68 to 74 in the app's sun |
| Leaves | 1.13 and 1.0 of the band in the two apron photos of January 2016 | 1.07 of it |
| Front round the doors | 0.39 and 0.30 to 0.53 of the band there | 0.41 of it |
| End walls toward the tower | 1.14 and 1.09 of the band, and 7 b\* warmer | 0.91 of the band and 5 b\* warmer: a step darker than read, so that the wall nearest the cab is not the brightest thing there |
| Street wall and the far end | 0.53 of the band, page of 29 November 2018 | 0.55 of it |
| Roofs | NAIP 2022: all L\* 78 and C\* 2. NAIP 2024 is overexposed | One white for all |
| Screens | NAIP 2022: L\* 67 and 68 beside roofs of 78 | 0.69 of the roof's light |

- **Worked out for the app's sun:** `band_white` L\* 68 to 74, `end_pale` 65 to 71, `plain_white` 69 to 75, `roof_white` 67 to 71, `wall_grey` 52, the front 45. Judge colour in the app only, and change only the base that misses.
- Contact darkening as in the guide's section 8; `ground_shade` does it. Under the eaves 0.80, fading out in 1.5 m. Leaves 0.85 in the top 1.0 m under the head.

## Images

Three, none over 512 px, all drawn by the script. No photo is used, not even as a pattern.

| Image | Size | Holds |
|---|---|---|
| Ribs, relief | 512 by 512 | 4.8 m, **sixteen ribs 0.30 m apart** (S), each beginning at mid-height, strength 0.25. Wraps both ways |
| Terminal glass, colour | 512 by 512 | Six panes 1.5 m wide with bars 0.06 m, sill to head tone, up to 3 L\* apart |
| Terminal glass, light | 512 by 512 | The same panes lit, bars black |

- **Sixteen halves evenly with 512** down to one rib in two pixels, and then averages to flat (KOAK). Band and walls read one relief: turn its place in the image by 90 degrees for level ribs.
- Tangents only on the three ribbed materials. Record "drawn by the script" as the source.

# Night

No night photo was found, so all of it is chosen (S) and UNCONFIRMED.

| Light | Build |
|---|---|
| **Door lamps** | Three over each door: above both jambs and above the middle, 24 in all. A box 0.6 by 0.3 by 0.25 m on the grey front, middle at h 9.75, 1.25 m over the head (hangar 7: 19.6, 0.5 m over it, to stay on the grey). Its outward face is a lens 0.5 by 0.2 m, `door_lamp`, glow (0.66, 0.70, 0.80): cool white at 0.80 |
| **Terminal glass** | Neutral at 0.40: linear (0.40, 0.34, 0.26) at the head, 0.65 of that at the sill, no dark panes |
| Everything else | Dark. No light through leaf windows, clerestory or offices |

- **All steady; nothing flashes.** No red lamp, so no material named `obstruction_light`.
- No light is painted on walls or ground: no footage shows it.
- **Lit parts stay under Terminal B's ribbon,** which is the airport's night mark. By day nothing glows.

# Building and judging

## The script and its helpers

**Start from `maintenance_hangar.py`:** a hangar as one closed shape with stepped leaves, an eave and flush cells, the rib relief with its mirror traps solved, `--masses`, `--draft`, `--break` and `--install`. Drop trusses, ducts, stairs and office front.

| Need | Use |
|---|---|
| Hangars, front with its steps | `Solid` and `Solid.strip` in `common/mesh.py`, after `Wing` in the start script |
| Low buildings, pens, units, lamp boxes | `box` and `extrude` in `mesh.py`; rims after `rimmed` in `ksjc/terminal_b.py` |
| Canopy, beams, screens | `carry` in `mesh.py`; blades with `chain` |
| Vents and posts | `pillar` in `mesh.py` |
| The climb | After `climbed` in `ksjc/terminal_b.py`: every shape is made in u, v, h and moved once |
| Images and materials | `normal_map`, `image` and `material` in `textures.py` |
| Export, checks, stills, install | `export` in `glb.py`; `standard`, `hidden_levels`, `Probe` and `Look` in `measure.py`; `photo`, `at` and `still` in `views.py`; `install` in `manifest.py` |

Copy from the two scripts what is needed; do not import from them.

## Traps to expect

- **Low roofs end behind a hangar's street wall.** Three centimetres, no more, or they show through it.
- **A foot that ends inside another shape draws a line at eye height.** Let offices, pens and units run down below the ground, or end them on the slant.
- **The head's underside and the leaves' tops lie close behind the front.** Slope the one, and let the others end inside it.
- **Flat tops behind rims** (terminal, offices): fall 0.05 m to the middle.
- **The row is 725 m long.** Test joints in float32, as the GLB stores them. The origin near its middle halves the error.
- **Leaf windows are 1.3 m high:** at 720 m three pixels. If they crawl there, lighten hangar 7's to `#2A3338`; never drop them.
- **Ribs** are 4 pixels wide at 130 m and under 2 beyond 280. If they swing by more than 3 L\* from the cab, weaken the relief, not the count.

## Budget

| Part | Triangles, about |
|---|---|
| Four blocks with fronts, leaves and windows | 2,500 |
| Vents | 1,300 |
| Offices, pens, screens | 1,800 |
| Terminal, canopy | 1,800 |
| Lamps | 500 |

**Aim for 8,000; the limit is 40,000. The GLB stays under 2 MB, aim 0.7.** Eleven materials, three images.

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Masses | Blocks, low buildings, terminal, canopy as one slab. One grey, with the climb | Stills 1, 3, 6, 7; gates 3 to 8 |
| 2. Fronts | Openings, leaf steps, windows, band, vents | Stills 1, 2, 4, 5; gates 9 to 12 |
| 3. Street side | Screens, pens, blades, beams, units | Stills 6, 8 |
| 4. Materials and night | Images, colours, lamps, glow | All stills |
| 5. In the app | Install, version, ground, colours | "In the app" |

## Stills

Cameras in u, v and metres above the origin: they take the shift, not the climb.

| Still | Camera | Compare with |
|---|---|---|
| **1. From the cab, day, dusk and night** | Eye 531.3, 48.4, 27.05; aimed at 250, -50, 8, 60 degrees wide; 15 wide aimed at 400, -46, 8 and at -100, -46, 12 | The order under "What the controller sees". **The main view** |
| **2. Fronts along the apron** | Eye 200, 10, 2; aimed at 120, -45, 8; 60 degrees | Both photos in [Airport Improvement](https://airportimprovement.com/article/san-jose-intl-gains-second-fixed-base-operator/), January 2016: band, dark front, leaves, windows. By eye; the views are not solved |
| **3. Across the field** | 1 km and 3 km on bearing 49 from u 78, v -45, 10 m high; the 3 km one as a silhouette | One long low line, one tall block at its north-west end |
| 4. Same field | 300 m on bearing 49 from u 325, v -45, 5 m and 40 m high; again 0.5 m and 1 m to the side | Leaf steps, band, no crawl |
| 5. Close | Eye 455, -20, 6; aimed at 425, -48, 6; 60 degrees | Eave, soffit, steps, end wall, lamp |
| 6. Plan | Straight down, 270 m wide, middles u -170, 80, 330, v -70 | NAIP 2022 and 2024. Its roofs lie 1 to 2.2 m toward u - and v - of their true place |
| 7. Hangar 7 | Eye -120, 20, 3; aimed at -230, -55, 13; 60 degrees | Height against hangar 6, overhang |
| 8. Street side from the air | Eye 300, -190, 60; aimed at 215, -85, 5; 60 degrees | NAIP 2022: canopy halves, screens, offices |
| 9. Over the row | Eye -500, -350, 200; aimed at 80, -70, 0; 50 degrees | The air photo of 8 August 2025: four blocks, gaps, tones |

**Light:** day is 13:00, sun on bearing 200 at 50 degrees, and once on bearing 100 at 35, when it lights the fronts. Dusk is bearing 255 at 6 degrees; night has no sun. Take 1, 2 and 4 in all, the others by day.

**NAIP** comes from the public `naip` collection of the Planetary Computer: items `ca_m_3712141_ne_10_060_20240529` and `ca_m_3712141_ne_10_060_20220519`. Fetch photos from their links; nothing of them is committed.

**For the owner, from the app:** still 1 by day, at dusk and at night, both widths; 2; 4 at 300 m; 7; 8.

## Gates

**These must pass, or the build is not done.** On the GLB read back from disk, beside `measure.standard` (limit 40,000) and `hidden_levels`. Places are u and v; heights are h, so add the climb. "Near" is within 0.10 m, for M, N and F parts 0.25 m, S parts as built.

1. Triangles at most 40,000; GLB at most 2 MB; 3 images; largest side 512 px; 11 materials.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents, faces within 0.02 m in one plane: 0 of each.
3. Extent: u -283.95 to 440.6, v -110.85 to -38.5. No skirt ends above h -5.0.
4. Rays down on blocks A, B and C at u 300, 130 and -100, v -47, -64 and -80: 14.14, 13.44 and 12.79 m.
5. Rays down on block D at u -232, v -55, -80 and -105: 25.88, 24.87 and 23.86 m.
6. **The climb:** the front edge at u 430 and at u -150 differs by 1.566 m in the file, within 0.03.
7. Overhang: a ray up from h 5 meets a soffit at v -45.0 and at v -82.7 (u 288), and at u 440.1 (v -64). Nothing is met at v -44.3 or u 440.8.
8. Gaps: rays down at v -64 meet nothing at u 4 and u -160; at u 206 and v -60 nothing.
9. **Leaves,** rays along v at h 5, at the middle of each of the 64 leaves: the faces in the table, mirrored about each opening's middle. Head: at h 8.4 a leaf, at h 8.6 the front wall at v -45.55. On block D at 19.0 and 19.2. **Floors:** a ray down from h 5 before each leaf, 0.25 m outside the wall and 0.65 m inside it, meets `roof_white` at h 0.25 to 0.30, on block D at 0.45 to 0.50.
10. Tones, rays along v at u 288 from the apron: `wall_grey` at h 5 and 10.8, `band_white` at 11.2. At u -232 `wall_grey` at h 19.9 and `band_white` at 20.3. Rays along u onto the end at 439.6, v -64: `end_pale` at h 5, `band_white` at 12.
11. Counts: 64 leaf windows, 35 vents, 24 lenses, 20 blades, 9 roof units, 9 pens, 3 screens.
12. Vents: tops 1.5 m over the roof on A to C, 1.6 on D.
13. Low roofs: 4.4 at u 40, v -90; 4.4 at u 412, v -90; 4.65 at u -172, v -60; 5.4 at u 183, v -60; 4.85 at u 195, v -58; canopy 9.05 at u 183, v -95.5, and 6.05 at v -79.5.
14. Glow: `door_lamp` (0.66, 0.70, 0.80) and the terminal's light image, and none on any other material. No `obstruction_light`.
15. No lettering and no accent: outside the relief no image holds a pixel over C\* 15.
16. `manifest.json` after all KSJC scripts install, in any order: `tower`, `terminal-b`, `signature-hangars` and whatever else is there; version 1.2.0; `cameraPosition` unchanged. `check_scenery.py --strict scenery/KSJC` passes.
17. `tower.glb`, `terminal-b.glb` and `card.webp` are the same files as before.
18. **Four gates are proved by breaking them:** set the climb to 0, swap two leaves, take the floors away, and put hangar 7's band at 21.6. Gates 6, 9, 9 and 10 must fail.

If a count in 11 disagrees with the tables above, the tables win: report the count and correct the gate.

## Calibrations

**Measured once, written into `docs/modelling/ksjc.md`, and no gate afterward.** A miss is reported with its size. The tables above were laid over the lidar for this brief: roofs of hangars 1 to 7, screens, canopy and low roofs fit it within 0.02 to 0.07 m at the median, hangar 8's roof lies 0.14 m under it.

| What | Expected |
|---|---|
| Distance from the lidar's returns to the nearest face, each block on its own apron: roofs, walls, leaves | Half within 0.05, 0.10 and 0.10 m. Elevation of h 0: 13.53 at hangar 7, 13.83 at 5 and 6, 14.21 at 3 and 4, 14.42 at 1 and 2, 14.30 at 8. The cut, turned to u and v, lies in `.tmp/dossier-sig/` of this branch's worktree until it is swept; `cut.py` beside it makes it again |
| L\* and C\* of each paint in the app | "Worked out for the app's sun" |
| Swing of the ribs from the cab and at 300 m | At most 3 L\* |
| Fronts from the cab, stills 0.5 m and 1 m apart | No leaf step or window that crawls |
| Night: L\* of lamps, terminal glass and walls, darkening on and off | Terminal glass under Terminal B's ribbon |
| Triangles by part, GLB size, build time | Recorded |

## In the app

19. **Ground first, and a gate.** Measured on this branch for this brief, metres elevation, all at v -38:

| u | Latitude, longitude | Flattening on | Flattening off | Real apron (L) |
|---|---|---|---|---|
| **78, the origin** | 37.362245, -121.935747 | **13.35** | 14.45 | 14.17 |
| -232 | 37.364354, -121.938040 | 12.65 | 13.62 | 13.48 |
| -79 | 37.363313, -121.936908 | 12.99 | 13.98 | 13.78 |
| 87 | 37.362184, -121.935680 | 13.37 | 14.48 | 14.17 |
| 190 | 37.361483, -121.934918 | 13.67 | 14.64 | 14.50 |
| 287 | 37.360822, -121.934201 | 13.96 | 14.88 | 14.38 |
| 402 | 37.360040, -121.933350 | 14.35 | 15.14 | 14.25 |
| 440 | 37.359781, -121.933069 | 14.50 | 15.34 | 14.25 |

The origin's two figures are read between the points at u 10 and 87. Read them again: 13.35 within 0.10 with flattening on, and every other point within 0.25 m of the model's h 0. Then `height` stays 0. A larger miss is reported before any height is changed. These points lie on the apron; at the doors the drawn ground is higher, up to 0.42 m over h 0 at hangar 7's far jamb.

20. Trust a load only when two readings some seconds apart agree. On the street side the drawn ground lies 0.3 to 0.7 m over h 0, so feet there are buried a little. That is accepted.
21. Order: the cab's own view, 60 and 15 degrees, at noon, with the sun under 10 degrees, and at night with darkening on and off. Then 300 m, 1 km and 3 km on bearing 49, 40 m at hangar 8, and straight down with the model off and on. OSM buildings in frame.
22. In sun: `band_white`, `plain_white` and `end_pale` at most 8 L\* over the lightest OSM wall facing the same way; `roof_white` never over 80 at any hour, the low sun included; every paint under C\* 8.
23. None of the seven OSM buildings shows. The satellite picture holds the real roofs, and they lie almost under the model's: the floors cover them before the doors. Report any white strip elsewhere with a still, and add no other plate.
24. Ground line all round with flattening on and off: no gap, nothing floating.
25. No line or dash through fronts, eaves or end walls at 130 m from the cab, 300 m and 1 km. One exception: at 1 km, zoomed to 15 degrees, a leaf step seen almost edge-on may show as a broken line up to 7 L\* off the leaf.
26. Tower and Terminal B still pass their own cab views, since the airport is published as one.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Every light at night | Door lamps and a dim terminal |
| Hangar 8: doors, band, end wall. The cab's nearest wall has no ground photo | As on the others |
| End walls toward the tower: pale below the band | As in the two apron photos, which show other hangars |
| Hangar 7: windows, colours | As on the six |
| Hangar 8's screen and pens: heights | As the older ones |
| Rib direction and spacing | Band upright, walls level, 0.30 m |
| Street windows, canopy posts, thickness of blades and slabs | As given |
| State after December 2025 | As described; look for a newer dated photo before release |

Nothing here stops the build.

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| How is the row lit at night? | **Small cool lamps over the doors and a dim lit terminal.** Nothing shows the real lights, and an active apron without any lamp looks like a fault | All dark, as the empty hangar at KOAK |
