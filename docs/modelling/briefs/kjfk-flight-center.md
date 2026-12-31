# Brief: TWA Flight Center with its flight tubes

Issue TC3D-470 (Model KJFK scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["TWA Flight Center and hotel" chapter of the KJFK dossier](../dossiers/kjfk.md#twa-flight-center-and-hotel). Read [the modelling guide](../README.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Build:** `scripts/scenery/kjfk/flight_center.py`, giving `scenery/KJFK/flight-center.glb`: the four shells, their piers and glass, both side wings, the flat annexe and both tubes. The hotel wings and the airliner have briefs of their own.
- **Origin:** the plate where the shells meet, at the forecourt's ground, **40.645819, -73.777588** for the app: the scan's own mirror line, 40.645810, -73.777582 in NAD83, moved by the [dossier's datum shift](../dossiers/kjfk.md#datum). Heights **h** are over that ground, 3.8 m NAVD88.
- **Axis:** Blender +X is **u**, bearing **84.8**, from the forecourt to the apron. +Y is **v**, bearing 354.8, north. Manifest `rotation` is 84.8, and so is the axis for `views.at`.
- **Basis letters:** **L** laser scan of 2017, checked on 2013-14, 0.1 m. **D** the measured drawings HABS NY-6371, 0.15 m, sheet named. **O** OSM. **M** from a photo. **S** settled here: build it as given, judged on the stills.
- **Every u and v here lies in the scan's frame.** The O figures of the rear edges have been moved 0.7 m south and 0.2 m east onto it; the canopy edge fits the scan as given. Do not read them from OSM again without that.
- **The head house is a mirror image about v 0.** Every v below stands for both sides. The tubes, the wings' rear edges and the annexe are not mirrored.
- **Do not trace the drawings or the photos into a texture.** The drawings' figures are used, never their picture.
- **Owner's rulings:** the red TWA sign is built in plain letters and lit at night. No other lettering or logo, no photograph.

## Six things that must be right

1. **Four thin white shells** on four points, with sky-dark slots between them. Two rise outward like wings, a narrow one points down over the entrance, a wide one opens to the apron.
2. **The two peaks** at v +-47 stand higher than the middle by 4 m: the bird.
3. **The rims** are crisp, upturned and thin, far out past the glass: 5 m at the peaks.
4. **All glass leans outward going up,** dark by day.
5. **The piers** are Y-shaped sculpture with an oval hole, growing out of the shells without an edge.
6. **Side wings:** a low curved canopy flowing into a hollow wall, ending in an upswept fin.

## Shells

The skin's top, L, both halves averaged. Heights at u down and v across. Lay one smooth surface through each table; empty cells lie outside that shell.

**Front shell**

| u | 0 | 3 | 6 | 9 | 12 |
|---|---|---|---|---|---|
| -6 | 11.93 | | | | |
| -9 | 11.77 | 11.14 | | | |
| -12 | 11.61 | 10.97 | | | |
| -15 | 11.42 | 10.80 | 10.03 | | |
| -18 | 11.13 | 10.53 | 9.60 | | |
| -21 | 10.71 | 10.12 | 9.23 | | |
| -24 | 10.16 | 9.56 | 8.67 | 7.43 | |
| -27 | 9.51 | 8.86 | 7.96 | 6.67 | |
| -30 | 8.64 | 8.00 | 7.11 | 5.84 | 6.36 |
| -33 | 7.52 | 6.92 | 5.96 | 6.09 | |
| -36 | 6.19 | 5.57 | 5.67 | | |
| -39 | 4.56 | 5.14 | | | |

**Rear shell**

| u | 0 | 3 | 6 | 9 | 12 | 15 | 18 | 21 | 24 |
|---|---|---|---|---|---|---|---|---|---|
| 3 | 12.37 | | | | | | | | |
| 6 | 12.97 | 12.56 | 12.02 | | | | | | |
| 9 | 13.23 | 12.82 | 12.29 | 11.62 | 10.79 | 9.86 | | | |
| 12 | 13.25 | 12.83 | 12.29 | 11.62 | 10.82 | 9.94 | 8.93 | 7.82 | |
| 15 | 13.05 | 12.62 | 12.07 | 11.42 | 10.66 | 9.80 | 8.79 | 7.50 | |
| 18 | 12.64 | 12.23 | 11.68 | 11.03 | 10.26 | 9.40 | 8.46 | | |
| 21 | 11.97 | 11.55 | 11.00 | 10.36 | 9.58 | | | | |
| 24 | 10.99 | 10.55 | 10.17 | | | | | | |

**Side shells**

| u | 7 | 11 | 15 | 19 | 23 | 27 | 31 | 35 | 39 | 43 |
|---|---|---|---|---|---|---|---|---|---|---|
| -27 | | | | 7.67 | 9.23 | 10.49 | | | | |
| -24 | | | 7.88 | 9.05 | 10.40 | 11.40 | 12.14 | | | |
| -21 | | | 9.65 | 11.05 | 12.17 | 13.03 | 13.65 | 14.11 | | |
| -18 | | 10.15 | 11.41 | 12.57 | 13.55 | 14.30 | 14.86 | 15.17 | 15.30 | 15.27 |
| -15 | | 11.42 | 12.70 | 13.80 | 14.66 | 15.29 | 15.75 | 15.95 | 16.00 | 15.49 |
| -12 | | 12.54 | 13.70 | 14.68 | 15.44 | 16.00 | **16.37** | 16.18 | 15.63 | 14.90 |
| -9 | 12.18 | 13.35 | 14.42 | 15.31 | 16.00 | 16.17 | 15.94 | 15.52 | 14.90 | 14.15 |
| -6 | 12.92 | 13.95 | 14.90 | 15.45 | 15.53 | 15.42 | 15.14 | 14.65 | 13.91 | |
| -3 | 13.43 | 14.10 | 14.42 | 14.61 | 14.63 | 14.45 | 14.05 | 13.46 | 12.59 | |
| 0 | 12.95 | 13.25 | 13.46 | 13.57 | 13.47 | 13.19 | 12.67 | 11.97 | 11.22 | |
| 3 | | | 12.20 | 12.23 | 12.05 | 11.62 | 10.97 | 10.00 | | |
| 6 | | | | 10.57 | 10.24 | 9.67 | 8.74 | | | |
| 9 | | | | | | 8.33 | 7.02 | | | |

- **Folds:** the front and rear shells crease softly on v 0; each side shell on the line from the plate to its peak. Round the crease over 1.5 m.
- **Centre plate:** level at 12.40 m, u -1.5 to 3.5, v +-1.5, corners rounded into the four shells.
- **Thickness:** 0.18 m at the rims' inner foot, growing evenly to 1.1 m at the plate (P). The underside follows the skin.

**Rims,** the outer top edge as u, v, h (L):

| Shell | Points |
|---|---|
| Front, from the spout to the notch | -41.0, 0, 4.6 (D); -38.3, 5.3, 5.5; -36.6, 7.55, 5.9; -34.8, 9.8, 6.25; -33.4, 11.7, 6.6; -31.8, 13.1, 6.8; -30.3, 14.7, 7.05 |
| Side, front edge | -29.9, 15.9, 7.2; -29.5, 20.1, 8.6; -28.9, 24.1, 9.9; -27.9, 28.3, 11.25; -26.6, 32.4, 12.6; -24.7, 36.7, 14.0; -22.2, 41.5, 15.2; -20.0, 44.75, 15.8 |
| Peak | **-17.65, 47.1, 16.2** |
| Side, rear edge | -15.5, 46.9, 15.9; -13.0, 46.5, 15.6; -11.0, 45.9, 15.2; -8.5, 45.4, 14.6; -5.2, 44.0, 13.8; -1.8, 42.45, 12.7; 1.3, 40.6, 11.7; 4.1, 38.7, 10.7; 6.7, 36.85, 9.6; 9.3, 35.0, 8.5; 11.1, 33.5, 7.8; 12.7, 31.5, 7.2 |
| Rear, from the notch to the middle | 15.2, 29.0, 7.8; 17.2, 25.9, 8.5; 19.65, 21.8, 9.1; 21.5, 18.2, 9.6; 23.0, 14.5, 10.0; 24.4, 10.9, 10.3; 25.35, 7.3, 10.5; 26.2, 3.7, 10.6; 26.8, 0, 10.7 |

- **Rim lip:** over the outer 1.7 m the top turns up in a wedge, 0.5 m higher at the edge than at its inner foot. The underside there is level. The edge face is upright, 0.6 m high (D sheets 13 and 15). The spout's lip rises 0.35 m.
- **Skylight slots,** four: straight strips from the plate to the notches. Middle lines from 0.1, 0.3 to -28.4, 14.0 and from 0.5, 0 to 13.0, 31.5. Glass 0.9 m wide, slightly domed, between the shells' turned-up edges, each 0.7 m wide.

| Distance from the plate | 4.5 | 7.5 | 10.5 | 13.5 | 16.5 | 19.5 | 22.5 | 25.5 | 28.5 | 31.5 |
|---|---|---|---|---|---|---|---|---|---|---|
| Front slot, glass | 12.70 | 12.63 | 12.45 | 12.17 | 11.80 | 11.33 | 10.65 | 9.88 | 9.00 | 8.05 |
| Front shell beside it | 11.84 | 11.48 | 11.07 | 10.60 | 10.05 | 9.29 | 8.39 | 7.38 | 6.36 | 6.30 |
| Side shell beside it | 12.40 | 12.31 | 12.04 | 11.60 | 11.19 | 10.60 | 10.04 | 9.27 | 8.43 | 7.57 |
| Rear slot, glass | 12.72 | 12.67 | 12.54 | 12.25 | 11.87 | 11.40 | 10.85 | 10.10 | 9.20 | 8.19 |
| Rear shell beside it | 12.06 | 11.86 | 11.44 | 10.80 | 10.08 | 9.30 | 8.31 | 7.10 | 6.63 | 7.25 |
| Side shell beside it | 12.38 | 12.31 | 12.05 | 11.63 | 11.22 | 10.74 | 10.25 | 9.70 | 8.97 | 8.10 |

- The shells turn up to 0.05 m under the glass's edge over the last 0.8 m beside it. In the glass picture a thin bar every 1.2 m.
- **Mesh:** cells of about 1.2 m, smooth shaded, with hard edges at rims and slots alone. The middle of a cell lies within 0.06 m of the surface.

## Glass

Flat panes between lines ruled from foot to head. All frames near black.

| Window | Foot, at h | Head, under the shell |
|---|---|---|
| **Side,** rear half | u, v 7.8, 31.7; 2.9, 35.2; -2.3, 37.8; -7.5, 39.7; **-14.9, 40.8** at 4.6 (D sheet 12) | Leans out so that at the corner it stands at -16.7, 45.2, h 15.0; the lean shrinks to nothing at the pier |
| **Side,** front half | -14.9, 40.8; -17.9, 37.8; -20.5, 33.7; -22.0, 30.6; -23.8, 26.4; -25.1, 21.1 at 4.6 | The same corner, then along the shell to -27.0, 18.5, h 6.6 |
| **Rear,** a lying oval | 22.6, 0; 20.5, 7.8; 18.2, 13.5; 15.2, 22.0 at 1.85 | 25.8, 0, h 10.0, falling along the shell; widest at h 4.7, v +-22.2 |
| **Front** | -24.0, 0 bowing to -24.5, 13.5 at 0.3 | -26.3 at every v; h 8.4 at v 0 falling in a flat arch to 4.5 at v 11.5 |

- **Side window:** panes about 1.85 m wide, 13 on the rear half and 12 on the front. Level bars at h 6.9, 9.65 and 12.4 (D sheet 13).
- **Rear window:** 22 panes. Level bars at 4.1, 6.9 and 9.6. The wall round the oval is the shell's own plaster, curving down into the piers; under it a plain wall to the ground.
- **Front window:** 13 panes. Level bars at 2.45 and 5.2. Two flush pairs of doors, 3.9 m wide and 2.45 high, middles at v +-9.0 (D sheet 8).
- **Uprights** 0.12 m wide, 0.12 m deep, geometry. Level bars 0.06 m, on the glass picture.
- Nothing behind the glass is built.

## Piers

Smooth plaster, no hard edge but at the ground. Each is two arms that meet, with an oval hole between them; the notch between two shells opens above the hole.

| | Front pier | Rear pier |
|---|---|---|
| Arm to the front or rear shell, section at h 4.6 | Triangle -25.9, 10.6; -28.3, 13.0; -30.6, 9.2 | Quadrilateral 15.2, 22.0; 13.6, 26.8; 12.7, 26.8; 12.0, 22.4 |
| Arm to the side shell, section at h 4.6 | Triangle -25.1, 15.3; -27.1, 18.2; -27.7, 15.8 | Triangle 11.3, 31.6; 8.3, 28.2; 7.6, 31.8 |
| Foot at the ground | -27.6, 12.6; -32.0, 13.2; -33.2, 19.3; -27.8, 16.5 | Inner: v 25.7 to 27.2 along the wall under the oval. Outer: a buttress running out to 17.0, 35.9 |
| Hole, seen along u | Middle v 14.2, h 4.3; 2.7 wide, 3.5 high | Middle v 28.7, h 2.9; 6.3 wide, 4.0 high; the tube passes through it |

- Basis D sheets 8, 12, 13 and 14. The arms run up into the shells' undersides, tangent, by h 6.5.

## Side wings and annexe

- **Roof:** level at **4.78 m** (L), white, matt, from the canopy line back to the rear edge.
- **Rear edge, north wing** (O): -56.2, 73.8; -56.9, 75.5; -54.5, 76.5; -50.3, 77.0; -45.9, 76.7; -41.2, 75.7; -36.8, 74.4; -31.6, 71.9; -26.7, 69.3; -22.4, 66.2; -17.9, 62.4; -13.7, 58.1; -9.0, 52.9; -4.6, 47.5; -1.6, 43.3; 2.8, 39.6; 8.3, 35.5; 12.6, 31.9.
- **Rear edge, south wing with the annexe** (O, v as signed): 12.8, -31.9; 8.9, -34.6; 2.8, -39.7; 16.4, -52.0; 12.5, -56.2; 6.8, -61.2; 1.4, -65.4; -4.2, -68.5; -8.3, -70.6; -13.5, -67.6; -16.1, -72.2; -19.7, -70.5; -24.3, -77.5; -29.4, -75.0; -30.5, -77.1; -37.0, -73.5; -38.6, -74.9; -42.0, -76.1; -45.9, -76.8; -49.1, -77.3; -52.8, -77.1; -56.9, -75.9.
- **The annexe has the roof's height** (M, November 2025: one level surface). Its walls and all rear walls are plain plaster, no windows (S).
- **Canopy edge** (O), both sides: -57.0, 75.2; -55.4, 72.2; -51.4, 67.1; -47.2, 60.6; -43.5, 53.6; -40.0, 46.2; -37.5, 39.9; -35.3, 32.8; -33.5, 26.2; -32.7, 23.4; -30.9, 20.7. From there it runs in behind the front pier.

**One section** square to the canopy edge, carried along it (D sheet 18). d is the distance in from the edge:

| Top | d 0 | 1 | 2 | 3 | 4 | 5.8 |
|---|---|---|---|---|---|---|
| h | 2.95 | 3.35 | 3.8 | 4.1 | 4.4 | 4.78 |

| Below | d 0 to 0.9 | 1.2 | 1.9 | 2.85 | 3.9 | 4.6 | 5.1 | 5.4 | 5.35 | 4.95 |
|---|---|---|---|---|---|---|---|---|---|---|
| h | 2.75 | 3.15 | 3.4 | 3.5 | 3.35 | 2.95 | 2.3 | 1.4 | 0.7 | 0.25, then straight down |

- **Door bays,** four on each side, middles at v 24.8, 34.5, 43.4 and 52.8 (D): a flush `cove_door` cell 2.0 m wide and 2.4 m high, between two rounded ribs 0.4 m wide that follow the hollow and stand 0.5 m out of it.
- **No glass porches:** they were taken away (M, April 2023).
- **End fin:** the last 11 m of the roof's rear edge rises as a thin wall, 0.3 m thick: h 4.8 at u -46, 5.05 at -48, 5.55 at -50, 6.15 at -52, 6.85 at -54, **7.5** at -57 (L). Canopy, hollow and roof run up into it.

## Tubes

| | North | South | Basis |
|---|---|---|---|
| Start, u, v | 14.35, 30.4 | 14.2, -30.75 | L |
| End, u, v, about 1 m inside the lift towers OSM draws | 63.1, 60.4 | 67.1, -80.1 | L, O |
| Direction from +u | 31.7 | -43.0 | L |
| Top, h, at 0, 8, 16, 24, 32, 40, 48, 56 m along | 5.28, 5.78, 6.37, 6.87, 7.36, 7.70, 7.82, 7.81 | 4.93, 5.50, 6.02, 6.45, 6.72, 6.92, 7.01, 7.06; 6.90 at 68 | L |
| Height; width outside | 3.66; 5.4 | 3.76; 5.4 | D sheets 19 and 24 |
| Collar at | 6.8 m | 4.4 m | D |
| Columns at | 13.7, 29.0 and 44.3 m | 13.6, 29.0, 44.3 and 59.6 m | D; one or more of each seen in 2019 to 2025 |

- **Section:** a rounded oval on its side, nearly flat above and below: a superellipse of exponent 2.8, 32 points, smooth.
- **Before the collar** the tube is 4.4 m wide and 3.4 m high, its top 0.13 m lower. At the collar the wide part ends in a rounded lip 0.35 m thick with a dark gap line behind it.
- The start runs 3 m on inward, through the rear pier's hole, and ends inside the head house. The far end is a closed face inside the drawn lift tower, so no gap opens where OSM and the scan part.
- **Columns:** round in plan, 1.9 m across at the foot, 1.6 m at 60 percent of the height, flaring to 4.4 m along the tube and 3.0 m across it at the top. Off-white plaster.
- No window, no seam but the collar.

## TWA sign

- **Place:** on the rear rim, v 0, its face at u 26.6, looking along +u. Letters from h 11.15 to 12.60, together 5.0 m wide (D sheet 14, M May 2019).
- **Letters:** T, W, A as upright block capitals of one even stroke, 0.30 m wide, 0.25 m deep, 0.25 m apart. Draw them as polygons. **Not** the airline's slanted lettering, no outline, no disc.
- **Frame:** two level rails 0.08 m thick behind the letters at h 11.3 and 12.4, on four posts to the shell. Pale.

## Neighbours, ids and the manifest

```json
{
  "id": "flight-center",
  "modelFile": "flight-center.glb",
  "scale": 1,
  "position": { "lat": 40.645819, "lon": -73.777588, "height": 0, "rotation": 84.8 },
  "replaces": ["way/284907419", "way/1556624966", "way/1556624967"]
}
```

- **Stay drawn:** way/284907689 (Terminal 5), way/284907731 (Yellow garage), way/1556624971 (Terminal 6).
- **relation/9077350 is the trap:** one outline over the head house, Terminal 5 and the garage together. Settle it in the app before the first still is judged, with a trial manifest and four pictures from one load each, weather and hour held:

| Picture | `replaces` | Look for |
|---|---|---|
| T0 | No KJFK scenery | What stands on the five ways and on the relation |
| T1 | The three ways above | A flat block 13.6 m high through the shells: the relation is drawn |
| T2 | The same and relation/9077350 | Terminal 5 and the garage still whole |
| T3 | The relation alone | Which outlines vanish with it |

  Cameras: straight down, 350 m wide, and bearing 264, 250 m off, 60 m high, aimed at the origin.

- **Then:** no block in T1, leave the relation out. A block in T1 and both neighbours whole in T2, add the relation. A block in T1 and a neighbour gone in T2, leave the relation out, stop and report: the app must learn to hide one part of an outline. Write the result into `docs/modelling/kjfk.md`.
- If the tiles hold no way for a tube, its id stays in the list; it does no harm.
- **Skirt** 5 m on every wall, pier and column. No forecourt, kerb, lawn or apron is built.

## Materials

Nine, opaque, single-sided, metallic 0.

| Material | Used on | Base | Roughness | Reflection | In the app, sunlit |
|---|---|---|---|---|---|
| `shell_white` | Shell tops, rims, wing roofs, annexe roof | `#E6E3DC` | 0.88 | 1 | L* 64 to 78, never over 80, C* under 5 |
| `plaster` | Undersides, piers, hollow walls, rear walls, wall under the oval | `#DAD6CB` | 0.85 | 1 | L* 58 to 70, C* under 7 |
| `tube_plaster` | Tubes, columns | `#D3CFC6` | 0.85 | 1 | L* 56 to 68, 2 to 6 under the shells |
| `green_glass` | All windows | `#1E3034`, 3 L* from pane to pane | 0.12 | 5.5 | L* 15 to 32, a* and b* under 0 |
| `skylight` | Slots | `#2B3138` | 0.15 | 5.5 | L* 12 to 34 |
| `frame_dark` | Window frames, collar gap | `#2A2C2E` | 0.85 | 1 | L* under 14 |
| `cove_door` | Doors | `#8F9498` | 0.55 | 1 | |
| `sign_red` | Letters | `#C23A48` | 0.60 | 1 | L* 25 to 36, C* 45 to 59 |
| `pale_steel` | Sign frame | `#B9BDBF` | 0.60 | 1 | |

- **The red** read L* 27, C* 54 in May 2019. It has a material of its own.
- The shells are clean. Plaster and tubes carry faint cloudy streaks, 3 L* at most (December 2025), in the base colour.
- Ambient darkening in vertex colour: 0.75 at the deepest of the hollow wall and round the piers' holes; ground darkening as in the guide.
- **Images, four at most:** plaster tile, base and normal, 1024 px, wrapping both ways; glass sheet, base and glow, 1024 px.

## Night

The light comes from inside (April 2023). The shells' tops are dark.

| Part | Light, linear before the app's 0.65 |
|---|---|
| Side windows | 0.60 warm at the head to 0.40 at the foot, every pane |
| Rear and front window | 0.50 warm, the same fall |
| Hollow walls of the side wings | 0.40 warm on the soffit, falling to 0.20 at the foot, a little stronger at each door |
| Doors | 0.60 warm |
| Undersides of the shells outside the glass | 0.06 of their own colour, gone 5 m from the glass |
| Skylights | 0.10 warm |
| Letters | (0.60, 0.03, 0.04), even; the frame 0 |
| Shell tops, piers, tubes, everything else | 0. No floodlight: none is proven |

## Triangles

Aim for 65,000; the limit is 150,000. Shells 30,000, glass and frames 12,000, piers 8,000, side wings 9,000, tubes 5,000, sign 300. GLB under 5 MB, aim 3.

**Left out at every distance:** the hall inside, lamps, handrails, benches, luggage carts, roof hatches, the standing road sign, vehicles, planting. **Floats free:** none; the sign stands on its posts.

## Stages

| Stage | Builds | Done when |
|---|---|---|
| 1 | Ids settled in the app; shells, rims, slots, tubes, flat colours; the entry | Height gates pass; T0 to T3 reported |
| 2 | Piers, glass, side wings, annexe | Every still in shape; no open edge |
| 3 | Materials, sign, night, notes in `docs/modelling/kjfk.md` | All gates; installed |

## Stills

| View | Camera (h over the forecourt) | Compare with |
|---|---|---|
| 1. Forecourt, square on | Bearing 264.8, 120 m, 2 m high, aimed at 7 m, 60 degrees | HABS sheet 13, west elevation: outline by eye, sizes by the gates |
| 2. Apron, square on | Bearing 84.8, 90 m, 2 m high, aimed at 7 m, 60 degrees | HABS sheet 14, east elevation |
| 3. From the south-west, high | Bearing 215, 900 m, 220 m high, 8 degrees | 20 November 2025, `air25d.jpg` |
| 4. From the south, high | Bearing 160, 500 m, 330 m high, 18 degrees | 16 November 2020, `t5full.jpg`: slots, tubes |
| 5. Along the apron | Eye 52, -14, 7; target 15, 5, 8; 70 degrees | 21 May 2019, `con19.jpg`: rim, oval, sign, slot |
| 6. Tube and pier | Eye 4, 44, 1.7; target 20, 33, 4; 65 degrees | 13 December 2025, `d25_61.jpg`, `d25_62.jpg` |
| 7. Side wing at night | Eye -62, 46, 1.7; target -25, 38, 6; 75 degrees | 20 April 2023, `n8.jpg`, `nt58.jpg` |
| 8. Plan | Straight down, 190 m wide | The tables |
| 9. From the cab | Eye -346.5, -336.7, 89.8; target 0, 0, 8; 60 and 15 degrees, day and night | What the controller sees: roofs, the south shell and its window |
| 10. Across the field | 3 km on bearings 264.8 and 84.8, 20 m high, 15 degrees, as a silhouette | Two peaks and a low middle |

Views 3 to 7 are estimates of the photographer's place: judge shape, not overlay. **In the app:** views 3, 5, 7, 9 and 10, 40 m on bearing 240, 300 m and 1 km on bearing 215, straight down with the model on and off, each at noon, with the sun under 10 degrees and at night, OSM buildings in frame, hotel wings installed or their two ids hidden for the still.

## Gates

On the GLB read back from disk, beside `measure.standard` (150,000 triangles) and `flicker`.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | 150,000; 5 MB; 4; 1024 px; 9 |
| Double-sided, not opaque, open edges, inward shapes, missing tangents | 0 |
| Extent u; v; h | -57.0 to 67.1 (0.3 m); -80.1 (2 m, the tube's corner) to 77.0; -5.0 to 16.4 |
| Rays down at every filled cell of the three tables | Within 0.10 m; the half of them within 0.05 |
| Highest point of the shells | 16.37 within 0.08, near u -12, v +-31 |
| Every rim point | Within 0.15 m in plan and height |
| Rim lip at v 0, u 26.8 and 25.1; edge face at the peak | 0.5 higher outside; 0.6 high |
| Slot glass at the ten distances | Within 0.10 m; `skylight` |
| Mirror test: skin at u, v and u, -v | Equal within 0.01 m |
| Glass at the side window's corner, h 4.6 and 15.0 | v 40.8 and 45.2, both sides |
| Rear oval: foot, head, half width | 1.85, 10.0, 22.2 |
| Pane counts: side, rear, front | 25 each side; 22; 13 |
| Ray along u through each front hole at h 4.3, v +-14.2, from u -45 to -26 | No hit |
| Tube tops at the listed distances; width at 20 and 40 m | Within 0.08; 5.4 |
| Columns | 3 north, 4 south, all reaching h -5 |
| Wing roof at -40, 60; -20, -55; 5, -50 | 4.78 |
| Fin tips | 7.5 at u -57 |
| Letters | 3, 1.45 m high, 5.0 m wide over all, no slanted edge but in W and A |
| Glow on shell tops, tubes, piers | 0 |
| Pieces that touch nothing | 0 |
| Install after any other KJFK script, in any order | The other entries unchanged |

**In the app** (medians): colours as in the table; windows L* 15 to 32 within 300 m at noon; no level top over L* 80 in low sun; side windows at night no brighter than lit terminal glass; shell tops L* 11 to 17 at night; slots unbroken at 1 km; no gap at the foot; no OSM roof through the model.

**Prove by breaking:** one shell lowered 0.3 m; the lip left out; glass upright; the south tube mirrored from the north one; the annexe left out. Each must fail its gate.

## UNCONFIRMED, and what is built

| Item | Build |
|---|---|
| What the app draws for relation/9077350 and the tubes | Settled by T0 to T3 |
| Annexe's height and walls; rear walls of the wings | 4.78 m, plain |
| Which tube columns stand beyond those seen | All seven |
| Floodlight on the shells | None |
| Forecourt after the road works | Nothing is built there |
