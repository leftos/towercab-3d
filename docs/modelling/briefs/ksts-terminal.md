# Brief: KSTS terminal

Issue TC3D-680 (Model KSTS: terminal). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Terminal" chapter of the KSTS dossier](../dossiers/ksts.md#terminal). Read [the modelling guide](../README.md) and the lessons from [KSJC](../ksjc.md), [KSMF](../ksmf.md) and [KOAK](../koak.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's. **D** is measured for this brief from the lidar, NAIP, a solved photo or the running app. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- **No number comes from Esri, Google or Bing,** nor from a construction drawing.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No lettering, logo, airline or airport sign, house number, flag, figure, light mast, jet bridge, boarding ramp, vehicle or aircraft.
- **The terminal as it stands in December 2026.** Newest views: the film of 2 December 2026 (airfield side) and ABC7 of 30 April 2026 (road side).

| | |
|---|---|
| Script | `scripts/scenery/ksts/terminal.py`, started from `scripts/scenery/ksmf/garage_2.py` for its section and plan tools: `run`, `sweep`, `block`, `Plan`, `settled`, `harmless` |
| Also from `scripts/scenery/koak/maintenance_hangar.py` | The gabled hall (`roof`, `under`, `Wing`), `draw_corrugation` and `Gates` |
| Helpers in `scripts/scenery/common/` | `mesh` (`Solid`, `box`, `extrude`, `prism`, `pillar`, `chain`, `ground_shade`, `to_object`), `textures`, `glb.export`, `measure` (`standard`, `flicker`, `hidden_levels`, `Probe`, `Look`), `views` (`photo`, `still`, `at`), `manifest.install` |
| Output in `scenery/KSTS/` | `terminal.glb`, and a new `card.webp` |
| Origin, at ground level | u -26, v 36: 38.510096, -122.805898 (D) |
| Blender +X is **u**, bearing | 67.6, toward the road |
| Blender +Y is **v**, bearing | 337.6, away from the tower |
| Manifest `rotation`, and the axis for `views.at` | 67.6 |
| Height 0 | 35.15 m elevation, the apron and the tower's ground (L) |
| Skirt | 5 m, to -5.0, on every wall, post and foot that meets the ground |

**All sizes are in the tower's own frame,** with u 0, v 0 on the tower's axis. One function places every point: `place(u, v, h) = (u + 26, v - 36, h)`. Tests and cameras use u, v, h too and go through it.

Sides are named **airfield** (-u, bearing 247.6), **road** (+u, 67.6), **tower** (-v, 157.6) and **north** (+v, 337.6).

# Rulings

| Point | Ruling and reason |
|---|---|
| Walkway canopy along the airfield side | **Left out.** It is planned for January 2027 and does not stand. The older, lower gate canopy does stand and is built |
| Apron building site, barriers, boarding ramps, carts | Left out: not on the building |
| Fabric hall "Gates 5-8" | **Not part of this model.** The app goes on drawing it from way/755796731, with its short link to the terminal's north wall |
| Courtyard shelter | Stays drawn by the app, way/1020704460 |
| Second door canopy of the pavilion | **Built.** The pavilion is alike on both sides: the dossier has the north canopy only, but Mead & Hunt's third photo and NAIP 2024 show one on the tower side too (D) |
| Obstruction lights | **None:** the FAA obstacle file has no record for this building (D) |
| Hall roofs | **Lighter and greyer than the dossier's paint.** See "Materials" |
| Ramps and rails on the road side | Landing and ramps as plain wedges, rails left out: the cab never sees them |
| Rooftop plant | Boxes with a place in the lidar are built. Loose things of October 2022, when the roof was a building site, are not |

# What a controller and a pilot notice

**The building begins 26 m from the controller's eye.** The eye lies 19.79 m above this model's zero with terrain flattening on and 20.34 m with it off (D). The tower's own catwalk hides whatever lies more than about 20 to 27 degrees down.

| Part | Distance | Bearing | Degrees down | Pixels per metre at 60 and at 15 degrees |
|---|---|---|---|---|
| South hall, ridge, near end and middle | 30 and 49 m | 287 and 271 | 19 and 12 | 55 and 241; 34 and 149 |
| North hall, ridge, near and far end | 59 and 77 m | 280 and 298 | 9 and 7 | 28 and 124; 22 and 94 |
| Upstand between main block and ticket hall | 51 m | 310 | 15 | 33 and 143 |
| Ticket hall, middle | 43 m | 321 | 19 | 39 and 171 |
| East wing, north end | 54 m | 353 | 16 | 31 and 135 |
| Entrance pavilion | 38 m | 3 | 21 | 44 and 193 |
| Gate canopy | 82 m | 281 | 11 | 20 and 89 |

- **Seen from the cab:** the south hall's near slope and its long wall with windows and rods; the north hall's east slope, east windows and tower-side gable; the skylight; every flat roof beyond about 31 m; the top of the pavilion.
- **Hidden from the cab:** the far slope of both halls, the south hall's courtyard gable below 7.6 m, the near half of the east wing, courtyard, road-side walls and doors, and everything on the airfield side but the roof of the gate canopy.
- **From the apron and on the taxiway,** 90 to 250 m: the glazed gable between brown slats, the long low front with its canopy, the dark seamed roof and the skylight over it.

**Where the detail goes:** first the roofs, since they are nearest and fill the view; then the airfield front; the road side last. The north side and the courtyard stay plain.

## Six things that must be right

1. **Two dark gabled roofs at right angles** on a field of white, with the pale skylight along one ridge.
2. **The levels of the white roofs:** main block 5.1, upstand 6.42, ticket hall falling to 3.9, east wing 4.0 m. From above they part the building.
3. **Low slopes,** 18 degrees. Never a steep barn roof.
4. **The glazed gable,** narrow and tall, glass in the middle and slats on both sides, right up to the roof.
5. **The airfield front in level bands:** window row, lapped wall, pale canopy, dark gap, pale low wall.
6. **Quiet colour:** taupe walls, grey roofs. Brown is the only accent and stays small.

# Halls

All L, checked again on the lidar for this brief: half the returns lie within 0.03 m of these roofs. Heights in the tables are the top of the roof.

| Part | Plan | Roof |
|---|---|---|
| **South hall** | u -66.9 to -23.45, v 10.55 to 27.6 | h = 9.37 - 0.327 times the distance from v 19.05. Eaves 6.59 |
| Its walls | u -66.6 and -23.7, v 10.8 and 27.35 | |
| **North hall** | u -60.75 to -38.7, v 31.2 to 59.2 | h = 10.43 - 0.321 times the distance from u -49.72. Eaves 6.89 |
| Its walls | u -60.4 and -39.05, v 31.45 and 58.95 | |
| **Skylight** on its ridge | u -50.8 to -48.6, v 31.6 to 58.9 | Upright kerb from the roof to 10.35, then a low glass gable to 10.82 at u -49.7 |
| Louvred window in its tower-side gable | u -50.0 to -48.3, in the wall at v 31.45, two leaves with one pale upright | 5.56 up to the roof's edge; level brown louvres 0.10 m apart (M, film of 2 December 2026 at 216 s, foot 0.15 m, place 0.5 m; Mead & Hunt photo 2 from inside). **No box stands before it:** the films of 6 July 2025 at 100 s and 2 December 2026 at 222 s show open air there, and the lidar of 2022 only scattered returns |

- **Roof edge:** 0.36 m high, the upper 0.08 in `roof_dark` and the rest in `wall_plain` (M). Soffits rise 0.10 m inward.
- **Seams** run down the slopes, 0.41 m apart (D, two films), as dark lines in colour and as relief. A ridge cap 0.4 m wide on the south hall, plain.
- **Skylight:** 12 panes a side, bars every 2.275 m and 0.08 m wide, pale kerb and pale end caps (M, N).
- **The louvred window** is a flush `slat_brown` cell. The film at 208 s shows only its top over the south hall.

## South hall, both gables

Alike at both ends (M; the courtyard end from Mead & Hunt's sixth photo). Everything below is flush, drawn in the image.

| Part | v | h |
|---|---|---|
| Bay | 15.65 to 22.07 | Ground to 0.35 under the roof's top |
| Upper glass | 17.6 to 20.2; bars at 17.6, 17.95, 18.9, 19.88, 20.2; cross-bar at 4.85 | From 3.80 up |
| Slats beside it | 15.65 to 17.6 and 20.2 to 22.07 | From 3.65 up |
| Band | whole bay | 3.42 to 3.80, `wall_plain` |
| Lower glass | bars at 15.65, 16.62, 17.6, 17.93, 18.87, 19.87, 20.18, 21.14, 22.07; transom at 3.10 | 0.60 to 3.42 |
| Foot | whole bay | Below 0.60, `concrete`; 0.20 on the courtyard side (F) |
| Rest of the gable | both sides | `wall_ribbed`, upright ribs, one level joint at 3.80 |

- Bars 0.08 m wide, pale. The 0.33 m strips between two close bars are dark glass, not wall.

## South hall, tower side, v 10.8

**The controller's nearest wall.** M, film of 2 December 2026 at 208 s, 0.2 m.

| Part | Where |
|---|---|
| Window row | u -65.5 to -23.9, h 5.40 to 6.20; posts 0.20 m wide at both ends and every 5.94 m between, seven windows. The posts are dark, `wall_plain` shaded to 0.20 (M, film of 2 December 2026 at 208 s) |
| In each window | Brown level louvres over dark glass, 0.10 m apart, and two thin bars, drawn in `slat_brown`, not in glass, which mirrors the sky at a slant |
| Wall under it | `wall_plain` down to 3.40, upright joints every 2.98 m under the rod heads |
| **Hung canopy** | u -65.8 to -23.3, out to v 8.85, 3.50 to 3.75 m, closed, its top falling 0.05 outward, pale |
| Its rods | 14, from the wall at u -63.9 + 2.98 n, h 5.20, straight out and down to v 8.95, h 3.75. Square, 0.05 m, dark: `pale` shaded to 0.30 (M, film of 2 December 2026 at 208 s) |
| Dark strip | h 2.70 to 3.40, over the whole length, a flush `dark_gap` cell |
| Lower wall | `wall_plain`. Three pale doors 1.2 m wide, h 0 to 2.3, middles at u -64.8, -58.7, -52.4; one roller door u -57.5 to -55.6, h 0 to 2.8 |

- **The dossier's canopy, u -61.7 to -18.6 and 1.2 m deep, was read on the wrong plane.** The feet of 13 rods put its front at v 8.9, and NAIP 2024 shows the strip from u -66 to -24.
- **Courtyard side, v 27.35:** a window row of the same size, clear dark glass between pale posts, no louvres and no canopy (M: film of 6 July 2025, ZFA photo 3).

## North hall, walls

- **Windows, both long sides:** 12 bays of 2.25 m from v 31.75 to 58.75, h 5.65 to 6.64, posts 0.15 m, clear glass, no louvres (M west; east S, the same).
- **The east row faces the cab at 60 m.** Its glass begins at the roof, 5.15 m.
- North gable `wall_ribbed`, plain (M: the film of 6 July 2025 shows it, which the dossier had as unseen); the tower-side one has the louvred window.

# Low roofs

All L, white and flat unless said. Half the returns lie within 0.07 m on the main block, which has shallow falls to its drains, and within 0.05 m elsewhere.

| Part | Plan | Height |
|---|---|---|
| **Main block** | u -67.0 to -24.1, v 31.2 to 63.65 | Deck 5.08; rim 5.65 on the airfield and north sides, and on the tower side as far as u -61 |
| Lane beside the south hall | u -65.0 to -24.1, v 27.6 to 31.2 | 5.03, 4.90 at u -62, no rim toward the hall |
| **Upstand** | u -24.1 to -23.45, v 27.6 to 63.65 | 6.42 |
| **Ticket hall, sloped part** | u -23.4 to -1.4, v 30.1 to 51.2 | 5.53 at v 30.1 falling to 3.87 at 50.3, level after it |
| **Ticket hall, north part** | u -23.4 to -1.4, v 51.2 to 63.7 | Deck 5.03; rim 5.65 on the three free sides |
| **East wing** | u -1.4 to 14.15, v 9.0 to 52.3 | 4.07 along u 4.75, falling to 3.95 at u -1.4 and 3.93 at u 13.5; rim 4.10 |
| Its north end | u -0.4 to 7.4, v 52.3 to 58.3 | 4.36 falling to 4.25; the wing's rim before it 4.37 |
| Its low west eave | u -4.2 to -2.1, v 9.5 to 29.0 | 3.35 rising to 3.85 |
| Lean-to on the courtyard | u -23.4 to -4.2, v 27.15 to 30.1 | 3.20 rising to 3.42 |
| Lean-to on the north | u -21.7 to -1.8, v 63.7 to 66.0 | 3.06 |

- **Rims are 0.6 m wide,** so that every deck begins 0.6 m behind the outer face, and their tops fall 0.10 m inward, so that no camera 300 m off or farther and 40 m up sees them. The upstand and the wing's rim stay level. Decks fall 0.13 m over 2.4 m behind a rim. The main deck does not rise again at the upstand, and the lane falls the same way behind the brown panel and is back at its height at u -52.
- **The step at v 51.2,** 1.8 m high, faces the cab: `wall_plain`. So is the upstand's face to the ticket hall.
- **Lean-tos and west eave** are closed blocks: walls 0.3 m behind the edge, `wall_plain` (S).

**On the roofs** (L; plan good to 0.25 m). `pale` boxes unless said, their undersides sunk into the roof as a pit:

| Where | Boxes: u, v, top |
|---|---|
| Main block | -33.8 to -24.3, 40.5 to 43.4, 8.25; -33.8 to -24.3, 50.6 to 53.4, 8.25. None at u -64, v 56: the films of 6 July 2025 at 112 s and 2 December 2026 at 222 s show only a small vent there, and the lidar a flat deck |
| Ticket hall | -21.5 to -20.5, 38.8 to 40.0, 6.05; -20.5 to -18.8, 43.5 to 44.8, 5.95; -22.0 to -20.8, 53.0 to 54.0, 6.55; -21.8 to -20.8, 57.5 to 59.0, 6.8 |
| East wing | 2.5 to 4.6, 13.0 to 17.5, 5.7; 4.6 to 6.8, 13.0 to 15.3, 5.9; 6.2 to 8.2, 22.0 to 27.2, 5.15; 11.0 to 12.2, 19.8 to 20.8, 5.45; 10.0 to 12.8, 22.2 to 23.5, 4.95; 11.0 to 13.5, 24.5 to 27.0, 5.2 |
| East wing, north half | 0.2 to 4.8, 40.8 to 42.5, 5.25; 1.0 to 2.8, 43.2 to 45.8, 5.4; 5.5 to 7.2, 45.8 to 48.2, 5.4 |
| Low kerbs, in `roof_white` | 4.05 to 4.75, 23.5 to 40.7, 4.36; 0 to 6.2, 23.0 to 23.9, 4.33 |

- Left out: vents under 0.6 m, dishes, whips, cameras, ladders, and the yellow gas pipes.

# Airfield front

M, two frames of the film of 6 July 2025, solved for this brief, and the film of 2 December 2026; 0.3 m.

| Part | Build |
|---|---|
| **Lapped wall** | u -67.0, v 31.2 to 63.65, h 3.88 to 5.65. Level laps 0.245 m high; upright joints at v 58.5 - 4.5 n. It turns the corner and runs along the north side |
| **Brown panel** | u -65.0, v 27.4 to 31.2, h 4.02 to 5.22, `slat_brown`, plain. It closes the lane toward the airfield |
| **Gate canopy** | u -71.5 to -66.95, v 26.3 to 63.55. Top 3.52 at the outer edge, 3.88 at the wall (L); over v 27.6 to 31.2 it runs on to u -65.0, h 4.02. 0.12 m thick, ribbed across |
| Its posts | u -71.0, 0.15 m square, at v 26.9, 31.9, 36.35, 40.75, 45.15, 49.6, 54.1, 58.55, 63.0 |
| **Low wall** | u -71.3 to -71.05, v 26.9 to 63.5, top 1.13, `concrete`. **It stands under the canopy's outer edge,** 4 m in front of the building, not at its foot |
| Slat screens on the low wall | u -71.0, h 1.13 to the canopy, 0.06 m thick closed panels: v 62.6 to 61.0, 60.5 to 58.8, 58.3 to 56.6, 56.1 to 54.4, 35.9 to 34.3, 33.9 to 32.3 |
| One closed bay | v 40.6 to 36.5: `wall_plain` to h 2.2, two dark windows from there to 3.1 (F, film of 7 June 2026) |
| Back wall, u -66.95 | Dark glass v 54.1 to 40.75, h 0.3 to 3.14, bars every 1.9 m; sliding doors v 27.8 to 31.1, head 2.83, four leaves; elsewhere `dark_gap` |
| Floor under the canopy | 0.30 m, `dark_gap`, falling outward from the wall, behind the low wall |

- **North-west link:** a flat canopy u -71.5 to -66.5, v 63.7 to 71.4, top 3.10 falling 0.1 outward, 0.12 thick, on four posts at its corners (M, N). Nothing under it.
- **Joint with the fabric hall's link:** the app draws that link up to v 64.3, 0.65 m short of the real wall. Close it with a plain block u -49.0 to -45.6, v 63.6 to 64.6, h 3.0, `wall_plain` (D).

# Entrance pavilion and road side

M. Corners fixed from both dusk photos at once, with a miss of at most 0.07 m (D).

| Part | Plan | Height |
|---|---|---|
| **Pavilion roof** | u 12.7 to 19.15, v 27.05 to 41.5 | Top 5.60 at the road, 4.94 at the back; edge 0.41 high, upper 0.14 dark, rest `wall_plain` |
| Glass, road side | u 18.37, v 28.0 to 40.55 | 0.37 to the soffit; cross-bars 0.97 and 3.84; posts at the dossier's v |
| Glass, both door sides | v 40.65 and 27.9, u 14.7 to 18.37 | Over the canopy, four panes to the soffit; doors under it, four leaves, head 2.75 |
| Lapped piece beside the doors | the same v, u 13.4 to 14.7 | To the soffit, `wall_ribbed` with level laps |
| Back, over the wing's roof | u 13.2 | `wall_plain` |
| **Door canopies** | u 14.7 to 18.16, v 40.6 to 43.1, and mirrored v 25.45 to 27.95 | 3.10 to 3.33; two posts 0.15 m at u 18.0, v 42.5 and u 14.84, v 42.52, mirrored |
| Concrete foot and landing | u 13.4 to 18.5, v 25.3 to 43.2 | 0.35, down to the skirt |
| Ramps | u 14.6 to 17.8, v 43.2 to 51.5, and v 25.3 to 19.2 | 0.35 falling to 0 |

- **The east wing's road wall stands at u 13.4** (L), and its window frames at u 13.6 (D, triangulated within 0.05 m). The dossier's 12.6 is 1 m too far in. The eave reaches 14.15, 0.33 m high: dark 0.12, then `wall_plain`.
- **Window wall north of the doors** (D): three bays, v 44.1 to 46.5, 46.6 to 48.95 and 49.05 to 51.36, h 0.55 to 3.60, one upright in the middle, cross-bars at 0.95 and 2.85. Pale posts 0.15 m. A pale door v 42.95 to 43.95, head 2.75, glass over it.
- Beam ends under the eave at v 44.2, 46.6, 49.0 and 51.45, 0.2 m wide, h 3.30 to 3.65.
- **South of the pavilion,** v 9.0 to 25.3: plain wall. North ends, wing's tower side and north side: plain (S).
- **Bench shelter:** wall u 17.9 to 18.05, v 12.1 to 18.8, h 2.45, turning back along v 18.8 to u 15.0; roof u 14.6 to 18.5, v 11.1 to 19.3, h 2.85 to 3.05, on four posts 0.12 m (M; the west edge S).

# Footprint, neighbours, manifest

- **Hide way/28612111 and nothing else.** The app draws it as one flat box, u -68.6 to 12.7 and v 10.4 to 64.3 (D), 1.4 m off to the north-west. The model covers it but for two strips of open ground: 1.7 m before the south hall's airfield gable and 0.65 m along the north wall.
- **Stay drawn:** the fabric hall, way/755796731; the low building to the north, way/1020703316, from v 64.3; the courtyard shelter, way/1020704460, u -16 to -9.9 and v 13.6 to 24.9, which touches nothing here.
- **The tower:** its shaft and ladder cage end at v 5.2, this model begins at v 8.85. Build nothing between them.
- **The app's satellite picture** shows the terminal while it was being built: a bare steel frame where the south hall stands, and building material before it (D). The model covers the frame; the rest stays, and no plate hides it.

```json
{
  "id": "terminal",
  "modelFile": "terminal.glb",
  "scale": 1,
  "position": { "lat": 38.510096, "lon": -122.805898, "height": 0, "rotation": 67.6 },
  "replaces": ["way/28612111"]
}
```

- The tower's entry and `cameraPosition` stay as they are; `install` gets neither. No `removes`, no `flashingLight`.
- **Version:** a new building raises the middle number of what stands on the branch when this lands, so 1.1.0 over the tower's 1.0.0. Whoever lands it settles the figure.
- **Ground drawn by the app** (D), metres elevation:

| Point u, v | Flattening on | Flattening off |
|---|---|---|
| **-26, 36, the origin** | **35.52** | **34.97** |
| -72, 10 and -72, 63 | 35.60 and 35.47 | 35.32 and 35.14 |
| -45, 10 | 35.58 | 35.10 |
| -10, 20 | 35.55 | 35.46 |
| 14, 28 and 14, 50 | 35.52 and 35.47 | 35.56 and 35.31 |
| 19, 36 | 35.50 | 35.19 |

- With flattening on it is level within 0.08 m of the origin at every one of 48 points, so `height` stays 0. With it off the ground stands 0.35 m up the airfield front and 0.6 m up the pavilion, over its concrete foot. That is accepted.
- The real kerb lies 0.35 m under the apron; the app draws it level. So foot, landing and ramps show 0.35 m, not the 0.6 of the photos.

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All roofs with their edges, rims, upstand, steps, skylight, box, plant, kerbs, canopies with posts and rods, low wall, slat screens, pavilion, landing, ramps, shelter, beam ends |
| **Flush cells** | Windows, louvres, slats in the gables, bands, doors, dark strips |
| **Image and relief** | Seams, ribs, laps, bars, slat lines |
| **Left out** | Signs, figures and their stone base, house number, rails, wall lamps and cameras, pipes, fences, planters, bins, seats, trees, everything inside |

# Materials

Twelve, the guide's limit. All opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `roof_dark` | Hall roofs, upper roof edges, pavilion roof | `#848584` | 0.90 | 1 |
| `roof_white` | Flat roofs, rims' tops, kerbs | `#DDDBD7` | 0.90 | 1 |
| `wall_ribbed` | Gables, lapped walls | `#A79F8E` | 0.75 | 1 |
| `wall_plain` | Tower-side wall, edges, bands, steps, east wing | `#B3AB9C`; east wing and shelter shaded to 0.80 | 0.80 | 1 |
| `concrete` | Low wall, gable feet, landing, ramps | `#CFC7B5` | 0.88 | 1 |
| `slat_brown` | Slats, screens, brown panel, louvres | `#7D5F52`, gaps `#3A3C3E` | 0.75 | 0.5: at 1 the louvres turn grey at a slant |
| `hall_glass` | Gables, window rows, back wall | `#14191C` foot to `#2A3338` head, bars `#B9BDBF`; the north hall's panes one even `#2A3338` | 0.12 | 2 |
| `green_glass` | Pavilion, wing's windows, doors, lamps | `#1E3034` foot to `#2A3338` head, bars `#B9BDBF` | 0.12 | 2 |
| `skylight` | Skylight panes | `#8FA8A0`, bars `#C3C5C6` | 0.35 | 2 |
| `canopy_metal` | Gate canopy, north-west link, lean-tos, west eave | `#B0AEA8` | 0.88 | 1 |
| `pale` | Hung canopy, rods, posts, plant, skylight kerb and caps, pale doors | `#BFBBB1` | 0.85 | 1 |
| `dark_gap` | Dark strip, back wall, floor | `#3A3C3E` | 0.90 | 1 |

**Colours measured for this brief (D).** The tower's white wall in the same sun, L* 95, is the yardstick: the app shows it at about L* 70.

| Part | Photos, sun | In shade, December 2026 | In the app, sun, expect |
|---|---|---|---|
| Hall roofs | `#898886`, L* 57, July 2025 | L* 63 between dark seams | L* 36 to 46, C* under 4 |
| Ribbed gable | `#BBB5A3`, L* 74, C* 9.5 | `#636569`, L* 43 | L* 45 to 54, C* 7 to 12 |
| Lapped wall | `#C4BEAC`, L* 77, C* 9.8 | `#595D62`, L* 39 | L* 45 to 56 |
| Tower-side wall | `#D3CBB9`, L* 82, C* 9.8, December | | L* 50 to 62, C* 6 to 12 |
| Slats and brown panel | `#543D2C` and `#5D3724`, L* 28, C* 16 and 24 | L* 3 | L* 22 to 32, C* 14 to 24 |
| Low wall | `#EBE3D1`, L* 90 | `#575B5C`, L* 38 | L* 58 to 68 |
| Skylight | `#848E90` from the side; pale green in NAIP 2024 | | L* 44 to 60, C* 5 to 13 |
| White roofs | Burnt out in NAIP 2024 | | L* 64 to 76, never over 80 |

- **The dossier's roof paint, `#5F656C`, would come out at L* 22 to 26,** far darker than the photos have it beside the tower. Its south wall, `#CFC7B5`, would come out too pale.
- **The taupe is over C* 8 by source:** two films, both suns.
- **"In the app" is worked out with factors of 0.58 to 0.68** and the guide's tone curve; the higher one gave back the bands measured at KSMF. Judge colour in the app only, and change only the base that misses.
- White roofs: the ticket hall and the east wing are older than the main block and shaded to 0.96 (S, after NAIP 2022).
- Contact darkening as in the look guide's section 8. Glass takes none.

**Images:** five, none over 1024 px. Tangents wherever there is relief.

| Image | Read by | What is on it |
|---|---|---|
| Seam tile, relief, 512 px | `roof_dark` | Eight seams, 3.28 m; seams 0.05 m wide, strength at most 0.5 |
| Seam tile, colour, 512 px | `roof_dark` | The same eight seams, 0.06 m wide, at 0.40 of the light |
| Rib tile, relief, 512 px | `wall_ribbed`, `canopy_metal` | Sixteen ribs. Gables: 0.138 m each, upright (D). Laps: turned a quarter, 0.245 m each. Canopies: 0.20 m each. Strength at most 0.3 |
| Sheet, colour, 1024 px | both glasses, `slat_brown`, `skylight`, `wall_plain` | One drawing per kind of window, slats 0.135 m apart, louvres, plain spots, seam line at 0.88 for the skylight's bars |
| Sheet, glow, 1024 px | both glasses, `skylight` | The same places |

- Eight and sixteen halve evenly as the app shrinks the image, so no false stripes appear from afar (KOAK's lesson).
- No drawing's edge lies on the edge of its area in the sheet.
- **Weathering:** white roofs vary by 3 L* at most in soft patches some 6 m wide, in vertex colour. From 40 m a perfectly even white field reads as paper. No stains.

# Night

Emissive means lit after dusk; values are linear. **Only the road side has a night source,** the two dusk photos. No night view of the airfield side was found: those levels are S.

| Part | Level and tone | Basis |
|---|---|---|
| Pavilion, all three glass sides | 0.70, factor (0.66, 0.70, 0.52): pale, slightly green; head 1.0 to foot 0.75, all lit | M look, S level |
| Six lamps under its eave | Flush discs 0.25 m across in the soffit at u 18.8, v 29.3, 31.05, 33.4, 35.7, 38.2, 40.0: (1.0, 0.70, 0.40) | M |
| Two lamps under each door canopy | The same, at v 41.8 and 26.75, u 15.6 and 17.2 | M north, S south |
| South hall, both gables, glass | 0.45 warm, (0.45, 0.315, 0.18), all lit | S; warm lamps hang there by day (M) |
| South hall, window rows | 0 | S |
| North hall, window rows | 0.40 neutral, (0.40, 0.336, 0.256), 10 of 12 bays lit, the dark two side by side | S |
| Back wall under the gate canopy, glass and doors | 0.45 neutral | S |
| Skylight | (0.072, 0.068, 0.062), one even value | S, KSJC's measured value |
| East wing's window wall | 0 | M: dark in the dusk photos |
| Bars, slats, brown panel, walls, roofs, wall lamps | 0 | |

- **No lamp flashes,** and none is red.
- **The cab comes first:** the hall windows are 25 to 60 m from the controller. Nothing here may be brighter than the lit OSM windows in the same still, and the skylight stays under them all.
- By day nothing glows. The still at noon proves it.

# Building and judging

## Traps to expect

- **You look down on everything.** A level face hidden behind a rim shows as dashes from 8 to 27 degrees above. Rims 0.6 m wide, decks that fall inward, pits under every box.
- **Roofs that run into walls.** The lane ends at the south hall's courtyard wall, the ticket hall at the upstand, the pavilion over the wing. Let each dive 0.3 m or more inside its neighbour on a slope, never level.
- **Planes that nearly meet:** lane 5.03 beside deck 5.08; wing 3.95 beside ticket hall 3.87; canopy 3.88 beside the lapped wall's foot. Keep steps upright, 0.02 m apart at least, 0.05 on faces wider than 20 m.
- **The skylight's bars and the seams near the cab** are 2 to 12 pixels wide. Look for crawl with stills 0.5 m apart.
- **Rods and posts** are boxes of 0.05 m and more. End the rods inside wall and canopy, cut on the slant.

## Budget

| Part | Triangles, about |
|---|---|
| Halls with edges, skylight and box | 900 |
| Low roofs, rims, plant, kerbs | 1,600 |
| Airfield front, canopies, posts, screens, rods | 1,500 |
| Pavilion, wing, landing, ramps, shelter | 1,500 |

**Aim for 6,000; the limit is 150,000. The GLB stays under 5 MB, aim 1. Twelve materials, five images.**

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Masses | Every roof, wall, canopy and box. One grey | Stills 1 to 8, gates 3 to 9 |
| 2. Fronts | Window rows, gables, slats, rods, posts, pavilion bars | Stills 1 to 9 |
| 3. Materials and night | Images, colours, glow | All stills |
| 4. In the app | Install, ground, colours, card | "In the app" |

## Stills

Cameras in u, v and h, put through `place`. **Solved** ones go into `views.photo`: yaw anticlockwise from +u, size 1920 by 1080 unless said. A `shift` is added to the dictionary it returns. Photos are taken from their links; none is committed.

| Still | Camera | Compare with |
|---|---|---|
| **1. From the cab, west** | Eye 0, 0, 19.79; bearing 283, 14 degrees down, 60 wide | **The main view.** Both halls, skylight, white roofs |
| **2. From the cab, north** | The same eye; bearing 335, 16 down, 60 wide | Ticket hall, upstand, east wing, pavilion |
| 3. From the cab, zoomed | The same eye; bearing 281, 9 down, 15 wide; and bearing 297, 13 down, 15 wide | Seams, skylight bars, east windows |
| **4. Airfield front** | Solved, 2.1 px: eye -149.84, 71.40, 3.90; yaw 1.90, pitch 2.32, roll -1.25; focal 1704; crop 1150, 450, 1920, 710. Sun on bearing 268, 43 up | [Departure film of 6 July 2025](https://www.youtube.com/watch?v=beaj5sGiR_E) at 112 s, new to this dossier. Check: skylight 1226, 485 and 1703, 472; rim's corner 1179, 567 |
| **5. South hall's gable** | Solved, 1.9 px: eye -156.60, 43.68, 3.05; yaw -3.83, pitch 3.59, roll -1.75; focal 1862; crop 560, 480, 1540, 720. The same sun | The same film at 100 s. Check: ridge 1339, 514; eave 1509, 568; feet of the slats 1281, 631 and 1407, 630 |
| 6. Newest state | Solved: eye -215.03, 44.44, 4.78; yaw 2.93, pitch -0.59, roll -0.26; focal 2859; crop 700, 390, 1800, 640. Sun on bearing 150, 25 up | [Landing film of 2 December 2026](https://www.youtube.com/watch?v=G9m2eQTnwG0) at 222 s. Check: ridge 1604, 416; eave 835, 471 and 1345, 469 |
| 7. Tower side of the south hall | Solved: eye -213.70, -62.92, 3.92; yaw 12.70, pitch -0.10, roll 0.95; focal 2905; crop 0, 390, 560, 600. The same sun | The same film at 208 s. Check: ridge 103, 422; eave 246, 474; window row's upper ends 250, 482 and 525, 492 |
| 8. Pavilion, dusk | Solved: eye 38.82, 56.70, 0.63; yaw 214.33, pitch 0.01, roll -0.23; focal 1638 on 1920 by 1000; shift -0.029, 0.155; crop 320, 440, 1920, 880 | ZFA photo 1. Check: roof's corners 918, 471 and 347, 554 |
| 9. Pavilion, close | Solved: eye 26.76, 58.81, 0.91; yaw 230.95, pitch 0.31, roll -0.16; focal 1905 on 1920 by 1000; shift -0.038, 0.117; crop 100, 200, 1920, 900 | ZFA photo 2. Check: roof's corners 512, 249 and 1042, 384; the pixel 1047, 391 is the gutter's end |
| **10. 300 m by day** | Bearing 247.6 from the origin, 300 m, 5 m high, aimed at 5 m, 25 degrees wide | Level bands, gable, no crawl |
| **11. Dusk and night** | Stills 1, 2 and 10 with the sun 2 degrees under the horizon, and at night | Levels against OSM windows |
| 12. Across the field | 1 km and 3 km on bearings 230 and 290, 10 m high; the 3 km ones as silhouettes | Two low gables, one with a raised ridge |
| 13. Plan | Straight down, 105 m wide, middle u -26, v 38 | NAIP 2024 and 2022, lidar |
| 14. Close | Eye -88, 8, 1.7; aimed at -60, 24, 4; 60 degrees wide | Gable, canopy end, brown panel |
| **15. The card picture** | From the app: eye -150, -35, 22; aimed at -50, 21.6, 8; 45 degrees wide; 14:30, no clouds; scaled to 640 by 360, WebP at quality 85, at most 150 KB | Halls at the left, tower at the right. **It replaces the tower's card** |

- Height in a stills plan counts from the ellipsoid: add 4.73 m to h with flattening on. The cab's eye is 24.52 m there.
- **For the owner, from the app:** stills 1 to 3 by day, 1 and 2 at dusk and at night, 4 and 5 without their roll, 10, 14 and 15.
- **To judge:** in 1 the roofs first and no line, dash or repeating mark on them; in 4 to 9 edges within 3 pixels of the photo's; in 14 metal walls that do not look like stripes painted on card.

## Gates

A failed gate stops the installation. On the GLB read back from disk, beside `measure.standard` (limit 150,000), `flicker` and `hidden_levels`. "Near" is within 0.10 m; M parts within 0.25 m, S parts as built.

1. Triangles at most 150,000; GLB at most 5 MB; 5 images; largest side 1024 px; 12 materials.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents: 0 of each.
3. Extent: u -71.5 to 19.15, v 8.85 to 71.4, h -5.0 to 10.82.
4. **South hall,** rays down at u -45 and v 12, 15, 19.05, 23, 26: 7.06, 8.05, 9.37, 8.08, 7.10. The same at u -65 and -25, within 0.02 of each other.
5. **North hall,** at v 45 and u -58, -54, -49.7, -44, -40: 7.77, 9.06, 10.82, 8.59, 7.31.
6. **Low roofs,** at u, v: -30, 35: 5.05; -45, 29: 5.03; -23.8, 45: 6.42; -12, 32: 5.37; -12, 40: 4.72; -12, 50.8: 3.87; -12, 57: 5.0; 8, 34: 4.02; 3, 55: 4.31.
7. Rims, at u -66.7 and v 50: 5.65; at u -40, v 63.4: 5.65; at u 13.9, v 47: 4.10.
8. Gate canopy at v 45 and u -71.3, -69, -67.2: 3.54, 3.72, 3.86. Low wall: a level ray along +u at v 47, h 0.8 meets `concrete` at u -71.3.
9. Pavilion roof at v 34 and u 19, 13: 5.58, 4.97. Both door canopies 3.33. Mirrored about v 34.28 within 0.02 m, lamps and all.
10. Level rays along +u at h 5.0 meet the gable's glass at v 18.4 and 19.4, slats at v 16.5 and 21, `wall_ribbed` at v 13 and 25, all at u -66.6. Level rays along +v from v 29 at u -49.6 meet `slat_brown` at h 5.8, 8.0 and 9.8, and `wall_ribbed` at h 5.4 and at u -50.3 and -48.0, h 8.0, all at v 31.45. Along -v at u -45 they meet `hall_glass` in one even tone over the courtyard row's whole height.
11. Counts: 12 bays in each long wall of the north hall; 7 windows of `slat_brown` on the tower side; 14 rods; 9 gate posts; 4 door posts; 8 dark seams in 3.28 m of either hall's roof; 6 slat screens; 12 skylight panes a side; 18 posts in the pavilion's front.
12. No upward face of a deck within 0.6 m of its outer face, rims apart: the lowest roof 0.3 m behind a rimmed face at least 5.59. Every rim's top but the wing's and the upstand's falls 0.083 m over 0.5 m, within 0.005.
13. **Nothing of the model at v under 8.8,** so the tower and its ladder stay free.
14. Glow: none on `roof_dark`, `roof_white`, `wall_ribbed`, `wall_plain`, `concrete`, `slat_brown`, `canopy_metal`, `pale`, `dark_gap`, nor on the east wing's window wall. Skylight (0.072, 0.068, 0.062).
15. `manifest.json` after tower and terminal install, in either order: both entries, the tower's entry and `cameraPosition` unchanged. `check_scenery.py --strict` passes.
16. **Two gates are proved by breaking them:** raise the south hall's slope to 0.40, and drop one rod. Gates 4 and 11 must fail.

If a count disagrees with the tables above, the tables win: report it and correct the gate.

## In the app

Order: stills 1 to 3; the terminal at 40 m, 300 m, 1 km and 3 km on bearing 247.6; still 14; straight down with the model off and on. Each at noon, with the sun under 10 degrees and at night with darkening on and off, OSM buildings in frame.

**Gates:**

17. Ground at the origin 35.52 m within 0.10 with flattening on, 34.97 with it off. A larger miss is reported before any height is changed. No gap and no floating edge all the way round, either way.
18. The OSM terminal does not show. The fabric hall's link meets the wall without a slit. The shelter stands free.
19. From the cab, and from 5 and 40 m up at 300 m and 1 km on bearings 230 and 290: no line or dash on roofs, rims or edges, two stills 0.5 m apart.
20. No level surface over L* 80 in any still, low sun included.
21. By day nothing glows. At night no pane is brighter than the brightest lit OSM window in the same still.
22. The tower passes its own view from the cab again, since the airport is published as one.

**Calibrations,** measured once on the installed model and recorded in `docs/modelling/ksts.md`. One outside its range changes that paint or level once, is measured again, and is then recorded as it stands:

- The colours of the table under "Materials", in sun and in shade, in one load of the app.
- Lightest wall beside the lightest sunlit OSM wall facing the same way: at most 8 L* lighter.
- Glass at noon: gable and window rows L* 12 to 35 within 100 m, the north hall's shaded east row from 10.
- Night with darkening on: white roofs L* 11 to 17, taupe walls 6 to 13 with C* at most 7, ribbed walls 8, skylight under 30, pavilion the brightest part of the road side.
- Half the lidar returns within 0.03 m of the hall roofs and 0.07 m of the flat ones. The cut is `b22.npz` in the dossier's working folder; a missing one is cut again from the dossier's USGS survey.
- Outline against stills 4 to 9: the largest miss in pixels, and where.
- Triangles by part, build time, GLB size.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Airfield side at night, and which bays are lit | As in "Night" |
| North hall's east windows from outside | As on the west |
| Walls of the lean-tos, the west eave, the wing's tower side and the north side | Plain |
| Gate bays from v 36 to 45, behind a boarding ramp in every photo | One closed bay, one open |
| Doors and lamps on the pavilion's tower side | Mirrored from the north side |
| Small plant changed since October 2022 | As in the lidar |

Nothing here stops the build. When the walkway canopy stands, about September 2027, gate canopy, low wall and slat screens are looked at again and the version is raised.
