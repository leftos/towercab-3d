# Brief: KIAD old control tower, with the south wing and the lounge docks

Issue TC3D-469 (Model KIAD scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Saarinen tower" part of the KIAD dossier](../dossiers/kiad.md#the-saarinen-tower). Read [the modelling guide](../README.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Build:** `scripts/scenery/kiad/old_tower.py`, giving `scenery/KIAD/old-tower.glb`. **No `role`:** the tower closed in 2007, and the camera stands in the [other one](kiad-tower.md).
- **Origin and axes:** as the [Main Terminal](kiad-main-terminal.md): the tower's axis, 38.951985, -77.447816, at apron level. **u** is Blender +X, bearing 90.65; **v** is +Y, bearing 0.65; **h** is Z. Manifest `rotation` 90.65.
- The tower is even about both axes. "Half size" is given as u by v.
- **Basis letters** L, M, P, N, D, F, I are the dossier's. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exterior only.** No logo, seal, lettering, flag, sign or photo texture.
- **There is no choice left in this brief.** What this brief decided is listed under "Rulings".

## Rulings

| Point | Ruling |
|---|---|
| The tower's inside | Nobody looks out of it: its cab glass is plain dark glass, and closed caps are allowed inside |
| Cab glass at night | Dark. The tower is not in use |
| Shaft's floodlight | Pale green, as on 13 November 2026, within the guide's limit. The strong green of November 2024 is not built |
| Foot of all walls | Runs down to h 0. The real yard round the north half lies at 1.6 m, which the app does not draw |
| Mobile lounges at the docks | Vehicles, left out. The dock openings are built shut and dark |
| Rod on the ball | Built to h 60.4, the obstacle file's top |
| Small things on the decks: ring antennas, cameras, yellow box, ladders | Left out, but for four whips |

## Five things that must be right

1. **Two dark galleries set crosswise:** the upper one long from east to west, the lower one from north to south.
2. **The shaft's waist:** slim at two thirds of its height, flaring quickly under the galleries and slowly to the foot.
3. **The dark cab with leaning glass** and cut corners, and the white ball on it.
4. **The wide thin hat** at the shaft's foot, like a brim, over a dark set-back band.
5. **Dark on pale on dark:** galleries, shaft, lounge floor. It stands in front of the white roof as seen from the cab.

## The tower

### Shaft

Square, corners sharp, one closed shape. Half size by h (L to 27, M above): 11.0, 4.55; 12, 4.38; 14, 4.20; 17, 3.98; 20, 3.76; 23, 3.55; 25, 3.43; 27, 3.35; 29, 3.30; 30, 3.32; 31, 3.42; 32, 3.62; 33, 3.98; 34, 4.42; 35.1, 4.80.

- One smooth curve, 24 steps or more, smooth normals up the curve, hard corners. A dark gap 0.15 m high parts it from the gallery.
- Faint level joints every 3.0 m in the texture (photo of February 2020). It goes on down inside the podium to h 7.

### Galleries

Each is a stack: a leaning lip, a ledge, a window band, a second ledge, a wall sloping in, a flat underside.

| Part | Upper gallery: h, half size | Lower gallery: h, half size | Basis |
|---|---|---|---|
| Roof, inside its rim | 44.0, 10.2 by 6.6 | 39.35, 6.6 by 10.2 | L |
| Roof edge | 43.65, 12.2 by 8.45 | 39.1, 8.4 by 12.2 | L |
| Lip, foot | 42.8, 12.35 by 8.55 | 38.25, 8.6 by 12.5 | L, M |
| First ledge, 0.12 m thick, outer edge | 42.65, 12.5 by 8.65 | 38.2, 8.75 by 12.65 | L |
| Window band | 42.5 to 41.7, 12.0 by 8.2 | 38.05 to 37.15, 8.25 by 12.1 | M |
| Second ledge, 0.12 m thick, outer edge | 41.65, 12.2 by 8.4 | 37.1, 8.45 by 12.3 | L |
| Sloping wall, top | 41.4, 11.9 by 8.1 | 36.95, 8.15 by 12.0 | M |
| Sloping wall, foot, and the flat underside | 39.6, 11.1 by 7.35 | 35.1, 7.3 by 11.1 | M |

- **Window bands:** panes 1.26 m wide between dark posts 0.15 m wide (M). In the texture: posts, and one pane in five as a pale louvre.
- The upper gallery's underside meets the lower one's roof: 39.6 over 39.35 leaves a dark gap.

### Small deck, cab, ball

| Part | Build | Basis |
|---|---|---|
| Small deck | Top 46.3, half 5.7 each way; lip to 45.6, ledge out to 6.0; window band 45.5 to 44.85, half 5.5; wall to 44.0, half 5.5 | L, M |
| Stem of the cab | 46.3 to 47.4, half 3.85; ledge 47.4 to 47.55 out to 4.1; wall to the sill at 48.5, half 3.75 | M |
| Cab glass | 48.5 to 50.75, half 3.75 at the sill and 4.35 at the head; corners cut so that a main side is 4.6 m wide at the sill and 5.0 at the head | M |
| Its panes | 12: two on each main side, one on each corner. Posts 0.15 m wide, closed boxes | M |
| Soffit | From the head out to half 4.9 at 51.4, corners filling out to a square | M |
| Fascia | 51.4 to 52.4, half 4.9; lip out to 5.25 at 52.4; roof edge 52.8, half 5.1 | L, M |
| Cab roof | Rises from 52.85 at half 4.3 to 54.0 at half 2.25, flat inside; seams 0.6 m apart in the normal map | L |
| Neck | Round, radius 2.2, 54.0 to 55.2 | L, M |
| Ball | Radius 2.75, centre 57.1, cut off by the neck; eight thin upright seams in the texture | L |
| Rod | 0.08 m square, from the ball to 60.4 | D |
| Whips | 0.08 m square, 46.3 to 49.0, at u, v -3.4, -5.6; -1.7, -5.6; 1.7, -5.6; 5.6, 0 | M, S |

### Hat and podium

| Part | Build | Basis |
|---|---|---|
| Hat | Square, half 11.4; top 10.7 at the edge, 11.0 from half 9.5 inward; 0.35 m thick at the edge | L |
| Set-back band under it | Half 9.8 at the top, 9.4 at the foot, dark, 7.9 to 10.35; in the middle third of each side a dark glass strip 8.4 to 9.8 | M |
| Floodlights | A row of sixteen dark boxes 0.5 by 0.3 by 0.35 m high on the hat, 0.9 m off each face of the shaft, four a side | M |
| Podium roof | u -18.6 to 18.6, v -18.6 to 18.4; 7.75, and 7.9 within 15.5 of the axis | L |
| Podium walls | Fascia 7.75 down to 6.9, out at the roof's edge; glass 5.0 to 6.9, 1.2 m further in; concrete below, 0.4 m further in | M on the east block |

## South wing

From the podium north to v 44.35, 0.05 m short of the terminal. The terminal carries on the same section.

| Part | u | h | Basis |
|---|---|---|---|
| Side roofs | \|u\| 9.7 to 13.4 | 7.75 | L |
| Raised strips | \|u\| 4.6 to 9.6 | 8.8 | L |
| Glass roof with teeth | -4.5 to 4.5 | Valleys 8.0, peaks 9.2 | L |
| Low side wings, v 19 to 44.35 | \|u\| 13.4 to 16.8 | 4.3, their outer wall 4.7 and 0.5 m thick | L |

- **Teeth:** peaks at v 20.3, 26.4, 32.5, 38.6 and 44.7, 6.1 m apart (the last one goes on in the terminal). The south side of each rises from the valley in 1.6 m, the north side falls over 4.5 m.
- **Terminal's part** has the teeth's peaks at v 44.7 and 50.8.
- **Walls** at u -13.4 and 13.4: fascia 0.8 m, glass 5.0 to 6.9, concrete below.

## Lounge docks

| Block | u | v | Roof | Basis |
|---|---|---|---|---|
| Side blocks beside the podium | -31.0 to -18.6; 18.6 to 30.8 | -6.5 to 9.8; -5.8 to 9.9 | 4.65 | L |
| West block | -45.2 to -17.0 | -58.1 to -21.2 | 7.65, parapet 7.8 | L |
| Canopy on its south side | -44.0 to -27.0 | -61.5 to -58.1 | 3.5, 0.2 m thick, on five posts | L, M |
| Middle docks | -17.0 to 15.1 | -39.4 to -23.5 | 7.42 | L |
| Hood over their south face | -15.0 to 14.0 | -41.6 to -39.4 | 6.1, 0.3 m thick | L |
| Low link behind them | -17.0 to 15.1 | -23.5 to -18.6 | 4.4 | L |
| East block | 15.1 to 30.9 | -34.8 to -5.8 | 8.62 | L |

- **West block, south face** (M): one window u -43.7 to -34.4, h 3.0 to 5.2, three panes. An outside stair is left out. Dark grey panels, joints 1.2 by 3.0 m.
- **Middle docks, south face** (M): four dark openings 4.5 m wide, h 1.9 to 5.6, centred at u -9.8, -3.3, 3.2 and 9.7, each with a pale frame 0.25 m wide.
- **East block** (M): fascia 7.7 to 8.62, glass 5.05 to 7.05 on the south and east faces from u 18.5 on, set in 1.0 m under the fascia; below it a pale concrete wall whose foot stands 0.65 m further out than its top at 4.7.
- **Roof boxes** (L): on the west block u -39 to -35.5, v -51 to -46, and u -33 to -24, v -42 to -38, both to 9.3; on the east block u 23.5 to 26, v -25 to -21, to 10.2.
- **Skirt:** 5 m on every outside wall. Undersides of blocks that overlap differ in depth by 3 cm.

## Manifest

```json
{
  "id": "old-tower",
  "modelFile": "old-tower.glb",
  "scale": 1,
  "position": { "lat": 38.951985, "lon": -77.447816, "height": 0, "rotation": 90.65 },
  "replaces": ["way/61120922"]
}
```

- That id takes the tower's five parts, way/1112600051 to way/1112600055, with it (read in the running app on 30 December 2026). The app never drew the wing and the docks.
- **Stays drawn:** way/61120913, the Z Gates, from u 30.8 on. The east block touches it.
- No `flashingLight`; no `cameraPosition`.

## Materials

Ten, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shaft_concrete` | Shaft, concrete walls of podium and east block | `#C9C5BC` | 0.88 | 1 |
| `gallery_metal` | Galleries, deck, cab, neck | `#6A6D6E`; undersides 0.75 of it by vertex colour | 0.65 | 1 |
| `gallery_top` | Roofs of galleries, deck, cab and hat | `#7F858A` | 0.90 | 1 |
| `ball_white` | The ball | `#E4E5E3` | 0.60 | 1 |
| `dark_glass` | Cab glass, window bands, podium and block glass | `#1E3034` | 0.15 | 5.5 |
| `panel_grey` | Walls of the west block, fascias, dock face | `#6A6D6E` | 0.60 | 1 |
| `low_roof` | Podium, wing and dock roofs | `#DAD6CB` | 0.90 | 1 |
| `skylight` | The teeth | `#7FA09C` | 0.20 | 2 |
| `dark_gap` | Posts, set-back band, dock openings, floodlights, gaps; whips and rod `#7F858A` from a lighter strip | `#3A3C3E` | 0.90 | 1 |
| `obstruction_light` | The lamps, nothing else | `#C4756F` | 0.50 | 1 |

**Pass in the app,** noon, sunlit: shaft L* 56 to 74, C* under 8 (the photos of February 2020 show more yellow, through tinted glass: never match that); galleries L* 28 to 45, C* under 6; ball 65 to 80; west block's walls 28 to 45; no level top over 80. Contact darkening as in the guide's section 8.

## Left out, and at which distance details end

- **To 100 m:** window posts, seams, joints, floodlights. **To 1.5 km:** window bands, hat, dock openings. **Beyond:** the stepped outline, pale shaft, white ball.
- **Left out at every distance:** antennas and cameras but for the whips, railings, the outside stair, vents and ducts, lounges, the jet bridge at the east block, signs and numbers.

## Budget

Aim for 25,000 triangles; the limit is 60,000. GLB at most 3 MB. Five images: concrete tile, base and normal, 1024 px, wrapping both ways; one trim sheet, base, normal and glow, at most 2048 px. Tower about 13,000, podium and wing 6,000, docks 6,000.

## Night

| Part | Light (linear) |
|---|---|
| Shaft | Pale green (0.07, 0.13, 0.08) from the hat up to h 20, falling evenly to 0.7 of it at 35.1. The lamps stand at its foot |
| Undersides of both galleries | The same green, 0.25 of it within 4 m of the shaft, fading out |
| Ball | Warm, (0.22, 0.154, 0.088) at the neck, falling to 0.4 of it at the top |
| Cab, galleries, hat, deck | 0 |
| Podium, wing and east block glass | Cool 0.45, (0.37, 0.40, 0.45), on 60 percent of the panes in runs of 4 to 10 (S) |
| West block's window | Cool 0.40 |
| Teeth of the glass roof | Cool 0.12 (S) |
| Dock openings | Neutral 0.10 in the two middle ones (S) |

**Lamps:** four closed balls 0.5 m across at the corners of the cab roof, u and v -4.9 and 4.9, h 53.3, on posts 0.08 m thick, steady, emissive (1.0, 0.05, 0.02). Three of the four are seen lit on 1 November 2024.

## Stills

**Solved** cameras go into `views.photo` as given; they are the terminal's, in the same frame. Local copies of the photos lie in `.tmp/refs/wiki/` and `.tmp/refs/present/` of the worktree `X:/dev/towercab-3d.wt/tc3d-469` until the sweep. Set the Main Terminal's GLB beside this one once it exists.

| View | Camera | Compare with |
|---|---|---|
| 1. South-east | Solved: eye 274.94, -348.09, 7.22; yaw 118.402, pitch 2.624, roll -0.345; focal 2726.6 px on 1920 by 1080; crop x 370 to 630, y 320 to 740. Error 1.7 px, 0.25 m | 22 February 2020, `w22.jpg`. **The main view:** every level, waist, hat, east block |
| 2. South, straight on | Solved: eye 32.61, -367.7, -0.93; yaw 96.232, pitch 3.743, roll 0.260; focal 4468.6 px on 1920 by 1081. Error 3 px; below h 15 it reads 1 m low | 22 February 2020, `w23.jpg`. Galleries, cab, docks |
| 3. North-west, night | Solved: eye -364.13, 206.36, 12.85; yaw -24.575, pitch 1.331, roll -1.441; focal 2782.3 px on 1920 by 1080. Error 3.4 px | 1 November 2024, `w12.jpg`. Lamps, ball, which parts are dark; its green is stronger |
| 4. From below | Eye 45, 60, 6; target 0, 0, 38; 60 degrees (estimate) | `w20.jpg`. Undersides, flare |
| 5. From the cab, day and night | Eye -61.1, -1432.9, 93.1; target 0, 0, 30; 60 and 15 degrees | By eye |
| 6. Plan | Straight down, 130 m wide | NAIP, August 2025 |
| 7. Across the field | 3 km on bearings 180 and 90, 10 m high, 15 degrees wide, as a silhouette | Outline only |
| 8. Close | 40 m south-east of the east block, h 6, day and night | Docks, foot |

**In the app** take view 5, 300 m and 1 km on bearing 150, 40 m, 3 km and straight down, each at noon, with the sun under 10 degrees and at night, with OSM buildings in frame, and the foot once with terrain flattening off.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 60000 and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M, F and S parts within 0.25 m.

1. Triangles, GLB, images, side, materials: at most 60,000; 3 MB; 5; 2048 px; 10. Double-sided, not opaque, open edges, inward shapes: 0.
2. Bounding box u -45.2 to 30.9 (a foot to 31.6), v -61.5 to 44.35, h -5.0 to 60.4, near.
3. Shaft's half size at h 12, 17, 23, 29 and 34: 4.38, 3.98, 3.55, 3.30, 4.42, on all four sides; its narrowest place between h 28 and 30.5.
4. Gallery roof edges 43.65 and 39.1, half sizes 12.2 by 8.45 and 8.4 by 12.2; undersides 39.6 and 35.1.
5. Small deck 46.3, half 5.7; cab eave 52.8, half 5.1; cab roof 54.0.
6. Cab: 12 panes; the glass leans out 15 degrees within 1.
7. Ball: radius 2.75, top 59.85; rod 60.4.
8. Hat: half 11.4, edge 10.7; under it an open brim 1.6 m deep.
9. Roofs by rays: podium 7.75, wing 7.75 and 8.8, teeth 8.0 and 9.2, side blocks 4.65, west 7.65, middle 7.42, link 4.4, east 8.62.
10. Nothing of the model north of v 44.35.
11. Four `obstruction_light` balls at h 53.3; that material alone gives light by factor.
12. Glow image: gallery walls, cab and posts 0; the shaft within 3 percent of the table, no hard edge in it.
13. Still 1 within 3 px of its photo at the galleries', cab's and hat's corners.
14. Manifest: `check_scenery.py --strict` passes; rotation 90.65; one id; the other KIAD entries kept.
15. **Prove two of them by breaking the model:** swap the two galleries, and make the shaft straight. Checks 4 and 3 must fail.

**In the app:** none of the OSM tower's blocks shows; the joint with the terminal at v 44.35 shows no gap and no flicker from 40 m, terrain flattening on and off; at night the shaft reads pale green and is darker than the terminal's glass; ball L* under 60; lamps red at 1 km; no level top over L* 80.

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| How green the floodlight is tonight, and how bright | Pale, as in November 2026 |
| The fourth red lamp | Built |
| North and west faces of podium and docks, close up | As the south and east ones, without openings |
| Anything on the airside since February 2020, but for the roofs (August 2025) | As in February 2020 |

Nothing here stops the build.
