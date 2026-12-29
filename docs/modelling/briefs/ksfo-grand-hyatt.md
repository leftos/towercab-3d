# Brief: KSFO Grand Hyatt hotel

Issue TC3D-701 (Model KSFO: Grand Hyatt hotel). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Grand Hyatt hotel" chapter of the KSFO dossier](../dossiers/ksfo.md#grand-hyatt-hotel). Read [the modelling guide](../README.md), [the KSFO lessons](../ksfo.md) and [those of Reno's hotel tower](../krno.md#grand-sierra-hotel-tower) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters.** L is the lidar of autumn 2023, measured again for this brief. M is read in a photo whose camera was solved on lidar corners. F is judged by eye on a photo. D is read in the running app. **S** is chosen here, with no source.
- **The lidar decides** wherever a photo disagrees with it.
- **No name, letter or logo anywhere:** not on the core, the south shaft, the canopy or the stone by the drive. The stone is left out.
- **Exteriors only.** No trees, cars, fences, lamp posts, rails or roof guard lines.

**The words used here.** The *slab* is the tall curved body, the *front* its hollow side toward the airfield. The *core* is the grey block that crosses it. The *podium* is the dark house before the front. A *void* is the open corner under each end of the slab. The *frame* is a field of the front that stands out a little, the *box* a glass bay below it.

| | |
|---|---|
| Script | `scripts/scenery/ksfo/grand_hyatt.py`, started from the facade, picture and gate code of `krno/grand_sierra.py`. `common/` stays unchanged |
| Output in `scenery/KSFO/` | `grand-hyatt.glb`, id `grand-hyatt` |
| Origin | **37.612894, -122.393908**: u 0, v 0, just before the middle of the front, on the ground |
| Blender +X is **u**, bearing 162.8; +Y is **v**, bearing 72.8, toward the airfield | `rotation` 162.8, `height` 0, `scale` 1 |
| Heights | **h**, metres over 2.5 m elevation, as in the dossier. **`place(u, v, h) = (u, v, h - 1.00)`** |
| Skirt | Every wall and column goes down to h **-4.0** |

**Why 1.00:** the real ground lies at h 0.6 to 1.25 (L), 1.0 in the middle.

## Round coordinates

**All curves share one centre: u 83.07, v 60.19** (L: front, back, podium, canopy and back podium fitted together, half the returns within 0.04 to 0.08 m). Points are given as **t, r**: t is the angle from +u toward +v in degrees, r the distance from that centre.

`u = 83.07 + r cos t, v = 60.19 + r sin t`

**s** is metres along the front from its north end: `t = 189.05 + s / 1.7794`. The front runs from s 0 to **99.34**.

# The drawn ground

Read in the app for this brief, metres above the ellipsoid, twice 5 s apart, from the cab at 60 and 12 degrees and from straight above: the same within 0.01 m (D).

| Place u, v | Flattening on | Off | Off, in h with the origin at 1.00 |
|---|---|---|---|
| **Origin** | **-29.48** | **-28.91** | 1.00 |
| North end, -23, 46; link, -34, 34 | -29.49; -29.50 | -29.16; -29.17 | 0.75; 0.74 |
| South end, 36, -39 | -29.46 | **-27.62** | **2.29** |
| South shaft, 30, -49; back, 2, -36 | -29.46; -29.48 | -29.17; -29.22 | 0.74; 0.69 |
| West, -34, -1; -32, -20; -33, 20 | -29.50 | -28.98; -28.66; -28.66 | 0.93; 1.25; 1.25 |
| Podium, 36, -1; 48, -20; 19, 8 | -29.45; -29.45; -29.46 | -28.78; -28.36; -28.70 | 1.13; 1.55; 1.21 |
| Entrance, 12, 6 | -29.47 | -28.86 | 1.05 |

- **With flattening on the ground is level within 0.06 m.** With it off it falls up to 0.31 m under the origin's level, which the skirt covers, and rises up to 1.3 m at the south end, where it covers the foot. Accepted: `height` stays 0.
- In a stills plan `heightM` is **h - 30.48**.

# What the app draws today, and what is hidden

```json
{
  "id": "grand-hyatt",
  "modelFile": "grand-hyatt.glb",
  "scale": 1,
  "position": { "lat": 37.612894, "lon": -122.393908, "height": 0, "rotation": 162.8 },
  "replaces": ["way/628105463", "way/1155132559", "way/1182504365", "way/735435838"]
}
```

| Way | Drawn today (D), flattening on and off alike | Do |
|---|---|---|
| way/628105463, slab, core, back podium | brown wall with a grid of square windows, red-brown lowest floors, 36 m | hide |
| way/1155132559, podium | the same brown, 9 m | hide |
| way/1182504365, canopy | a plate on the ground, 3 m | hide |
| way/735435838, link | a box, 12 m, from u -30.4 to -41.8 | hide |
| **way/735035447, train station** | a long box with window rows, about 15 m, u -41.7 to -51.8, v 25.7 to 95 | **keep** |
| way/681004776, way/24294330 | the low house west of the station; Garage A | keep |

- Hiding the four was tried with a plain trial model (D): they go, no other building comes up, the three neighbours stand.
- **The train's track, the station's white platform roof and the ramps are only the satellite picture**, flat on the ground. They stay so.
- The outlines on the map lie up to 2.5 m further south-west than the building. At the back podium's south corner a strip that wide shows bare ground. Accepted.
- **Version stays 1.1.0:** San Francisco is not published yet, so a new building raises nothing ([scenery-publishing.md](../../scenery-publishing.md)). `removes`, `cameraPosition`, `card.webp` and all other entries stay as they are.

# What a controller and a pilot notice

The eye is at h **64.12** with flattening on and **63.59** with it off, at u -51.5, v 953.6 (D).

| Part from the cab | Distance | Bearing | Degrees under the horizon | Pixels a metre at 60 and 15 degrees |
|---|---|---|---|---|
| Rim, north end; middle; south end | 910; 945; 990 m | 250.7; 249.5; 247.5 | 1.2; 1.2; 1.1 | 1.83, 8.0; 1.76, 7.7; 1.68, 7.4 |
| Core's top | 951 m | 250.9 | 0.9 | 1.75, 7.7 |
| Podium, north and south corner | 952; 974 m | 248.5; 247.0 | 2.9 | 1.75, 7.7; 1.71, 7.5 |
| Canopy | 940 m | 249.5 | 3.6 | 1.77, 7.8 |

- **The cab sees the front on the slant, not square on:** it looks along v within 5 degrees. The south end is turned 30 degrees from square, the middle 55, **the north end 83, almost edge-on.** The 99 m of front fill the width of 52 m: 92 by about 50 pixels at 60 degrees, 400 by 230 at 15.
- A guest floor is 5.2 and 23 pixels high, its pale band 1.0 and 4.6. A pane is 1.9 and 8.4 pixels wide at the south end, 1.3 and 5.7 in the middle, 0.3 and 1.2 at the north end.
- **The front shows down to its foot** beside the podium. The terminal's roof hides only the lower part of the north end wall, the north block and the link. Boarding Area A hides nothing in the app (D).
- **Sun on the front is a morning matter:** late in September it leaves the south end at about 13:20 and the middle at about 14:40 (worked out). At 14:00 it only grazes the wall: bands and panes look nearly alike (D).
- **From the runways** the terminals hide all but the top (D, 3 km, 90 m up). **After take-off from 28 and on the approach road** the whole building shows, the back too.

| Order | From the cab |
|---|---|
| 1 | A wide blue-green glass wall, hollow toward the tower, alone behind the terminal |
| 2 | Even pale lines across it, one a floor, bending with the curve |
| 3 | The grey block standing over its north part |
| 4 | The dark podium at its left foot |

## Ten things that must be right

1. **The curve:** radius 101.95 m, hollow toward the airfield, 99 m long. Never a straight slab.
2. **One height for the whole slab,** h 44.87. Only the core and the small house stand over it.
3. **The core is 4.8 m higher,** north of the middle, and its front end is a sharp prow.
4. **Eight pale bands,** 0.6 m high, 2.945 m apart, and a tall closed panel at the top.
5. The glass is **blue-green and lighter than the podium,** never black and never navy.
6. **The podium is dark, nearly as long as half the front,** and curves with it. It floats on columns over a dark open storey.
7. Its large windows are framed boxes that stand out of the wall.
8. **Both ends of the slab hang free** over an open corner with a round column.
9. The glass box stands out of the front beside the podium, the wide frame over it.
10. **Two grey ribbed shafts** cut the glass at the back: one at the north-west, one at the south end.

# Masses

L, 0.1 m, unless marked. Outlines are walls. A **rim** is 0.3 m wide.

| Part | Outline | Rim or top | Foot |
|---|---|---|---|
| **Slab** | front: r **101.95**, t 189.05 to 244.88; south end: to 35.01, -41.39; 32.28, -40.15; shaft: 28.32, -47.16; 25.14, -45.26; back: r **120.17**, t 241.2 to 214.75; -15.9, -8.1; -20.2, -8.1; -20.2, -16.83; -29.31, -16.83; -29.31, -6.3; core; -29.6, 3.55; -29.6, 24.2; -29.05, 24.2; -29.05, 31.6; -26.41, 32.05; -28.3, 41.91; -17.61, 44.15 | **44.87** | front 5.86; ends 18.55; west and back to the low roofs or the ground |
| **South shaft**, part of the outline above | 32.28, -40.15 to 25.14, -45.26 | **44.25** | ground |
| **Core** | -31.6, -6.3; -16.0, -6.25; -10.6, -5.5; **-8.74, -4.96**; -13.9, 3.5; -31.55, 3.55 | **49.70** | ground |
| **House** beside it | -25.2, 3.55; -14.95, 3.55; -18.5, 12.9; -25.2, 12.9 | **46.90**, no rim | on the deck |
| **Podium** | r **83.68** to the front, t 221.46 to 243.90; its south face runs on under the slab to r 112.8 | **15.30** | **5.55** (M), open below |
| **Back podium** | r 127.1, t 223.24 to 240.1; back to the slab | 14.95 | ground |
| **Low roof** behind the core | -29.45, -11.8; -29.45, -21.4; -16.2, -21.5; -13.0, -19.0; -8.0, -24.3; then the back podium | 14.95 | ground |
| **North block**, under the north end | face r **102.50**, s 0.85 to 10.10; north face along t 189.53 to r 113.4; then -28.3, 41.6; -27.5, 38.35; -31.6, 37.55; -31.6, 30.3 | **15.10**, no rim | ground |
| Low shed | u -31.7 to -29.05, v 24.5 to 30.3 | 10.65 | ground |
| **Ledge** on the west side | u **-31.5** to -29.6, v 3.55 to 24.5 | 18.05 | ground |
| Low strip, west | u -31.2 to -29.3, v -21.4 to -6.3 | 6.40 | ground |
| **Link** | v 32.37 to 36.09, from the slab to u **-41.8** | **18.00** | underside 14.4 (F) |
| **Canopy** | r **91.7** to the front, t 209.25 to 221.46 | **5.55** | underside 5.00 (M) |

- **The link ends at the station the app draws.** The real one ends at u -36.6, where the real platform roof begins (L); the map's way goes on to u -41.8 and the app draws nothing else there.
- **Two masses never share a wall plane or run on inside one another.** What meets a wall ends 0.03 m inside it.
- **Left out:** the plant inside the core, 45.8 to 49.7 m, unseen from anywhere but above; the strips on the slab's deck but its solar fields; one thin mast on the core.
- **Solar fields on the slab's deck:** closed plates in `dark_gap`, tops 0.15 m over the deck and parallel to it. Corners in u, v, read from the satellite picture under the model and fitted on three roof corners within 0.15 m. The public-domain NAIP aerial of 20 May 2024 shows the same seven fields in the same places, within 0.6 m after one shift of the whole roof. Plates that touch are one closed shape, and each is cut back to the strip of roof behind the back.

  | Plate | Corners |
  |---|---|
  | 1 | -18.1, 29.9; -13.7, 19.5; -16.3, 18.2; -20.8, 28.1 |
  | 2 | -13.6, 17.5; -11.2, 11.3; -13.7, 10.2; -17.0, 15.7 |
  | 3 north | -10.8, 9.5; -6.0, 3.75; -8.5, 3.75; -12.1, 7.8 |
  | 3 south | -5.7, 3.35; -4.5, 2.0; -5.9, 0.8; -8.2, 3.35 |
  | 4a | 2.7, -8.9; -4.9, -15.9; -8.9, -11.3; -1.3, -4.1 |
  | 4b | -1.4, -4.1; -7.8, -9.8; -9.5, -7.4; -3.2, -2.0 |
  | 4c | -3.2, -2.0; -5.6, -3.9; -6.8, -0.8; -5.6, 0.8 |
  | 5 | 5.3, -9.8; 7.1, -12.3; -0.4, -19.2; -2.3, -17.0 |
  | 6a | 19.0, -23.4; 17.9, -25.4; 8.0, -18.5; 9.1, -16.4 |
  | 6b | 11.3, -18.1; 6.1, -25.6; 3.7, -24.0; 9.1, -16.6 |
  | 6c | 7.9, -26.4; 6.8, -27.8; 3.1, -25.3; 4.1, -24.0 |
  | 7a | 28.4, -30.9; 22.2, -38.9; 14.9, -33.8; 21.8, -25.6 |
  | 7b | 20.5, -27.1; 14.9, -33.8; 12.5, -31.7; 16.4, -25.0 |
  | 7c | 33.4, -34.2; 32.0, -35.7; 27.0, -32.4; 28.4, -30.9 |

- The lidar has returns 0.4 m before the front's top panel from s 58 to 98, at h 42.97 and 44.5. No photo shows a step there: left out.

## Voids, columns, floors

| Part | Place | Build | Basis |
|---|---|---|---|
| **North void** | s 0 to 5.23, r 101.95 to 111.3, h 15.10 to 18.55 | ceiling and slab foot at **18.55**. Inner wall at s 5.23: glass from r 101.95 to 105, slate from there on | M; depth S |
| The slate in it | a box that comes forward from the inner wall to s 1.83, r 105 to 111.3; behind it the corner is open to the west | `slate` | M, 0.5 m |
| Its columns | s 2.1, r 103.0, 0.75 m thick; a second behind the slate, r 111.95 | `concrete` | M, 0.2 m |
| **South void** | s 94.1 to 99.34, r 101.95 to 112.4, h 14.80 to 18.55 | inner wall at s 94.1: glass from r 101.95 to 104, `shaft_metal` at tone 0.60 from there on | M; depth S |
| Its columns | s 97.4, r 102.6 (M, 0.3 m); r 108.6 (F) | 0.75 m | |
| **Open storey under the podium** | from its outline 6 m inward on the front and the north, h 1.3 to 5.55 | walls `concrete` at tone 0.50, smooth | depth S; M, May 2022 |
| Its south side | the wall stands 2.0 m behind the slate from r 89.7 to **102.4**; there it comes forward to 0.05 m behind the slate and runs on to the south shaft | as above to r 102.4; the flush piece and its return `concrete`, full tone | M, July 2019: a pale smooth wall flush with the slate; the 2.0 m S |
| Columns | r 84.6, t **227.35, 232.20, 236.92** (M); t 222.4, r 84.6 and 88.0; t 243.3, r 89.6 (M, 0.5 m) | 0.70 m thick | |
| **Its floor** | the whole open storey, in the south as far as r 102.4 | `dark_gap`, h 1.30, falling 0.03 a metre outward, its front face running down as the skirt | look guide |
| **Mast of the canopy** | t 213.7, r **95.1**, 0.35 m thick, to h **8.9** | `frame_metal`. One stay, **0.22 m** (0.12 m broke into dots from the cab, D), from its top to u 2.8, v 12.9, h 5.55 | M in two photos, 0.5 m |

Under the canopy the ground stays the satellite picture: it is an open drive there, and the entrance lies 9 m back in shade.

# Glass

**One pane is 1.307 m wide:** 76 equal panes over the front (M: 1.29 to 1.31 in both July photos over 12 and 34 panes). One straight piece per pane is within 2 mm of the curve.

**Two kinds of cell.** A *pane* is a window. A *band* is a closed pale glass panel. Both are cells of the picture, laid on the grid of the tables.

## Rows of the guest floors

L, from the ledges in the scan, and M in three photos: they agree within 0.1 m. The same all round but on the south-west block.

| Floor, from the top | Pane, h | Band under it |
|---|---|---|
| closed top panel | band cell 42.65 to 44.87 | |
| **1** | 39.98 to 42.65 | 39.37 to 39.98 |
| **2** | 37.00 to 39.37 | 36.43 to 37.00 |
| **3** | 34.06 to 36.43 | 33.48 to 34.06 |
| **4** | 31.13 to 33.48 | 30.55 to 31.13 |
| **5** | 28.20 to 30.55 | 27.63 to 28.20 |
| **6** | 25.20 to 27.63 | 24.68 to 25.20 |
| **7** | 22.28 to 24.68 | 21.73 to 22.28 |
| **8** | 19.55 to 21.73 | **18.55 to 19.55** |

**South-west block** (u -29.31 to -20.2, v -16.83 to -6.3): the bands begin at the same lower edge and are 1.0 m high: 39.35 to 40.37, 36.40 to 37.44, and so on, 2.945 m a floor (L).

## Rows of the base

| Where, s | Cells from the top, h | Basis |
|---|---|---|
| **5.23 to 24.85** | pane 15.35 to 18.55; band 14.40 to 15.35 | M |
| **10.46 to 57.7**, to the podium. From 10.10 to 10.46 an upright edge, `frame_metal`, 5.05 to 14.40 | pane 11.20 to 14.40; band 10.20 to 11.20; pane 6.66 to 10.20; band **5.86** to 6.66 | M |
| **43.3 to 94.1** | row 17.90 to 18.55; pane 15.35 to 17.90; band 14.40 to 15.35, from s 57.7 on hidden by the podium's roof | M |
| In that row 17.90 to 18.55, s 45.75 to 48.36, panes 36 and 37 | two dark cells, `dark_gap`, flush: air slots | M |
| **North block,** face and north side, seven panes on the face, eight on the side | band 14.20 to 15.10; pane 11.15 to 14.20; band 10.00 to 11.15; pane 6.57 to 10.00; band 5.05 to 6.57 | M |

**Under the glass** a plain smooth wall of `concrete` runs to the ground from s 10.10 to 37, and round the window under the north block; from s 37 to 46 the entrance, dark glass from the ground to 4.95 with one upright 0.12 m wide every 2.25 m (F); from s 46 to 57.7 `shaft_metal` at tone 0.75. **One window** of two panes, 2.4 m wide and 2.9 high, at s 6.6 to 9.0 under the north block (M).

In the grey wall a window from s 28.8 northward, h 1.6 to 5.2 with a bar at 4.4 (M); the photo ends at s 22.8, and so does the window. Under the glass of the block's north side a second band of glass, seven panes, h 4.64 and down (M: the July photo shows its panes and bars; in `dark_gap` it was the blackest spot in the view from the cab). The wall itself is smooth, without ribs (M, May 2022).

## Parts that stand out

| Part | s | h | Proud of the front | Basis |
|---|---|---|---|---|
| **Frame** | 14.38 to **38.20**, panes 12 to 29 | 18.55 to **43.85** | **0.30 m**, r 101.65 | L, M |
| Its south edge, a dark upright side | 37.86 to 38.20, on the joint of panes 29 and 30 | as the frame | r 101.65 | M, read again in three photos |
| **Box** | **24.85 to 43.30**, 14 panes | **10.14 to 19.45** | **0.90 m**, r 101.05 | L, 0.1 m |

- **Rows of the box:** band 18.50 to 19.45; pane 15.30 to 18.50; pane 14.25 to 15.30; pane 11.15 to 14.25; band 10.14 to 11.15 (M).
- The upright edges of both, 0.12 m wide and as deep as the part, are `frame_metal`, geometry. The level ones are bars of the glass picture: as geometry they were a fifth of a pixel high at 60 degrees and broke into dark dots (D). Tops fall 0.15 a metre away from the cab, so inward on every wall that looks to it, as do those of the podium's windows: at 0.05 outward the sunlit tops broke into dashes (D).

## Ends, back and west

| Face | Build | Basis |
|---|---|---|
| **North end,** 10.9 m | seven panes of 1.25 m from the front; then a fin, 0.40 m wide and 0.25 proud, `frame_metal`, at 8.90 to 9.30; then a strip of one pane and a half pane, 0.15 m back | M |
| **South end,** 10.4 m | the same, mirrored: seven panes of 1.24 m, fin at 8.70 to 9.10, strip | M |
| **Back,** r 120.17, 53 m | 41 panes, the rows of the front | rows L; panes I |
| **West,** u -29.6, 20.6 m | 16 panes | rows L; September 2025, F |
| **North-west,** 10 m | eight panes | F |
| **Shaft at the north-west,** v 24.2 to 32.05 | `shaft_metal`, no opening, from 10.65 to the rim | F |
| **South shaft,** all its faces | `shaft_metal` | M |
| **Core and house** | `shaft_metal`, no opening but the core's west face between h 6.4 and 14.9, dark glass | F; M |
| **South-west block** | eight panes on v, seven on u | rows L |
| Ledge, link, both long sides | band 1.0 m high at the top, panes under it; the link has a second band, h 14.4 to 15.2 (M) | F, S |
| Low shed, low strip, low roof, back podium | `shaft_metal`, tone 0.85. On the west wall two flush dark cells, v -12.8 to -8.3 and -21.0 to -16.4, h 8.7 to 10.1 | F, M |

**What the back looks like:** no photo shows it close up. The only view of the west is the aerial of 9 September 2025, 7.3 pixels a metre. It shows green glass with the same floor lines, cut by two closed grey shafts and the core. Nothing more is invented.

# Podium

Slate-coloured metal sheets in level courses (M, F). The colour is the photo's of July 2019 and May 2022.

| Part | Place | Height | Build |
|---|---|---|---|
| **Front window** | t **223.65 to 236.98** | **5.75 to 12.72** | stands out 0.50 m (L); 12 panes; rows: 11.80, 10.85, 9.90, 6.65 |
| **North window** | r **91.6 to 99.6** on the face t 221.46 | the same | out 0.40 m; five panes; same rows |
| **South window** | r **91.4 to 103.1** on the face t 243.90 | the same | out 0.40 m (L); seven panes; same rows |
| Slot in the north face | r 87.0 to 88.0 | whole height | 0.6 m deep, slate at tone 0.75; in it a pane 6.9 to 11.7 |
| Slot in the south face | r 87.0 to 88.3 | whole height | the same, pane 6.7 to 11.7 |

- Window frames are 0.20 m wide, `frame_metal`, geometry. The top and lowest row of each window are band cells, the rest panes.
- **Courses, in the picture:** heights of 0.38, 0.60, 0.38, 0.85, 0.38 and 0.60 m in turn, sheets 1.2 to 2.0 m long, joints staggered. One sheet in six is a warm grey-brown, `#726D6A`, the rest vary by about 7 L\*. Joints 0.02 m wide, 0.80 of the tone, in colour and relief.

# Rules against dashes

The look guide's rule, section 5: a hidden face shows through the wall before it while its angle to the line of sight is above 0 and under d / (2 f b). **Tried in the app for this brief:** a flat deck that begins right behind the front drew about fifteen pale dashes along the top panel, with flattening on and off alike.

| Roof | Line of sight falls, a metre: on; off | A level roof must begin, behind the wall, at 60; 15 degrees | Build |
|---|---|---|---|
| **Slab's deck,** 18 m deep | 0.0194 to 0.0212; 0.0189 to 0.0206 | 12.9 to 15.7; 3.6 m | **Falls 0.028 a metre toward -v** |
| **Core's roof** | 0.0152; 0.0146 | 19.6; 4.5 m | the same fall |
| **House's roof** | 0.0183; 0.0178 | 15.9; 3.6 m | the same fall |
| **Podium's roof** | 0.0513; 0.0496 | 5.9; 1.3 m | **Falls 0.10 a metre away from the front and the north rim, for 5.2 m,** then level, and from the line 94.6 m from the centre, square to t 232.68, **0.08 a metre** toward the slab and on under it |
| North block, ledge, link, shed | 0.0502; 0.0490 | 5.7; 1.3 m | fall 0.06 a metre toward -v for the first 6 m, then level |
| Back podium, low roof | 0.050 | 5.9 m; the slab hides them from 18 m before | level |
| Canopy's top | 0.0623 | nothing hides it | level |

- **The slab's deck is two planes.** North of v 3.55: h **44.20 at v 44.2**, so 43.06 at v 3.55. South of it: **44.20 at v 3.55**, so 42.82 at v -46. The step between them, 1.14 m high, runs along v 3.55 from the core to the front. The real deck lies at 43.77 (L); the model is 0.4 over to 1.0 under it, and only an aircraft sees that.
- **Core:** 49.45 at v 3.5. **House:** 46.90 at v 12.9. **Podium:** 14.80 behind the rim, 14.28 from 5.2 m on, 13.7 at the slab's front. Level as far as the slab, its last metres stood 0.1 to 0.3 m over the line of sight across the rim and drew a row of pale pixels (D).
- **BACKED walls:** the north end, the north-west walls and shaft, the west wall, the west and south sides of the south-west block, and the back. A deck 0.6 m behind them showed as dashes from behind and from the air (D). There the dark inner side of the rim ends higher and a strip of roof falls from it to the deck, 4.0 m behind the wall.
- **The strip** begins 0.65 m over the deck's plane at the block and the back and falls 0.19 a metre; 0.24 to 0.41 m over it in the north and west, falling 0.07 to 0.12. A strip that began at h 44.35 all round turned toward the cab in the north-west. Behind the slanting north-west wall it begins 0.9 m in and ends on a line along v.
- **Behind the front the deck begins 1.0 m in,** for the view from the air in the north-west.
- **The south shaft has a rim of its own,** 0.40 m wide, 0.30 along the slab, which falls 0.143 a metre inward; its deck lies at 44.05 and falls 0.028 toward -v (S).
- **The inner sides of all rims** are `roof_matt` at tone 0.35, and rims and roofs of link and shed at 0.24. The ledge's rim and roof are `dark_gap`: they still shone toward a low sun (D). The cab sees the far rims' inner sides over the near ones, and a corner of the ledge past the north-west shaft: in the full paint they were pale lines and a pale chip (D). The canopy's top has 0.24 too: in frame metal it shone white toward the low sun of 17:12, L\* over 95 (D).
- **Every deck begins 0.6 m behind the outer face.** The rim tops of slab and core fall 0.05 toward -v, and so turn away from the cab. Those of podium, north block, ledge, link and shed fall 0.20 a metre inward: at 0.05 the cab sees them edge-on, since its line of sight falls by just as much there (D).
- **Eyes beside the cab's:** u -816.8, v 820.0, h 118.0 with a focal length of 4829 pixels, and u -150, v -150, h 61 with 1663. Both look for dashes on the slab's own roofs.
- **What stands on a deck** ends 0.3 m under it with a foot that slants by 0.2 a metre.
- **Undersides** (ends of the slab, box, frame, podium, canopy, link) are seen from the drive only; the cab looks down on all of them. They may be level.
- **Uprights on the glass,** fins and frame edges, have no face in the plane of the glass.

# Materials

All opaque, single-sided, metallic 0. Seven materials. Targets are the app's, late September. *Tried* means measured in the app on the trial model for this brief.

| Material | Used on | Base | Rough, reflection | L\* in sun; in shade |
|---|---|---|---|---|
| `hotel_glass` | all panes and bands | picture | 0.15; **`specularFactor` 0.60, colour (8, 19.5, 25)** | panes **30 to 36**, C\* 14 to 19, hue 220 to 240, sun and shade; bands **50 to 62** in sun, C\* at least 9; in shade 36 to 44, C\* at least 11, and at least 3 over the panes |
| `shaft_metal` | core, house, shafts, walls under the glass | `#9A9EA6`, picture | 0.60, 1 | 34 to 52; 16 to 26, C\* under 5 |
| `slate` | podium | `#6E7077`, picture | 0.50, 1 | 30 to 41; 7 to 14, C\* under 8 |
| `roof_matt` | decks, rim tops, low roofs | `#E4E5E3` | 0.90, 1 | under 80, C\* under 3 |
| `frame_metal` | fins, edges, window frames, canopy, mast | `#6A7076` | 0.55, 1 | 22 to 38; 8 to 18 |
| `concrete` | columns, smooth walls under the glass, walls of the open storey | `#C4C5C6` | 0.85, 1 | 55 to 70; 28 to 40 |
| `dark_gap` | floor, slots, dark cells, undersides of podium and canopy, the ledge's roof, solar fields | `#3A3C3E` | 0.90, 0.3 | under 30 |

## The tint of the glass

| | Pane | Band | Pale cell over dark one |
|---|---|---|---|
| July 2019, 15:41, front in shade, from below in the south (M) | `#175471`, L\* 34, C\* 23, hue 248 | `#487F96`, 51, 21, 239 | 17 |
| July 2019, 15:39, front in shade, long lens, level (M) | `#22779D`, 47, 29, 248 | `#3986AA`, 53, 29, 246 | 6 |
| September 2025, 15:41, cloud, west side (M) | `#364E4E`, 32, 9, 199 | | |
| **App, 10:00, sun, from the cab** (D, tried) | `#2F4B56`, **31, 12, 233** | `#687779`, **49, 6, 209** | 18 |
| **App, 14:00, flat light** (D, tried) | `#2D4853`, **29, 12, 235** | `#3A4C52`, **31, 8, 227** | 2: too little, see the picture |
| App, terminal's hall glass beside it | `#384148`, 27, 6, 251 | | |

- **Nine tenths of what one sees of a pane by day is reflected sky** (D): the same wall with the weak reflection of clear glass measures L\* 7, with this one 31. So the tint sits in the reflection, not in the paint, and goes dark at night.
- **Built between the two photographs:** hue 233, blue in one and green in the other. The app's glass does not turn green under cloud: a still with an overcast set equals the clear one pixel for pixel. With (11, 22, 25) the wall is teal, hue 217; with (11, 18, 25) it is navy, hue 250. **Correct it by the middle number only, 0.5 at a time.**
- **The photos are 2.6 times brighter than the app on the road and only 1.24 times on the glass,** so their lightness is no target. Their colour is: the bands have the glass's own hue.
- **Weaker is right.** At full strength (`specularFactor` 1, colour 5.5) the wall mirrors the pale horizon at a slant and turns grey, C\* 1 at the north end. At 0.5 that end still loses a third of its colour: L\* 33, C\* 8. Accepted, since the real one does too.

## The glass picture

- Pane `#1E3034`, varying by up to 3 L\*. One pane in three has a **strip of curtain** at one side, 0.35 m wide, `#6B7E82`; the photos show them so. Reflection on the panes of the eight tiles: **1.0, 0.85, 0.95, 0.90, 1.0, 0.80, 0.90, 0.97**. It tells one pane from the next; the paint does not. On the entrance's doors 0.25: they are dark by day (M, May 2022).
- Band **`#A4D8DE`**, reflection **1.0**. The trial had 0.75, and in flat light the bands stood only 2 L\* over the panes. The level photo has 6. At 1.0 they come out at 4 to 5 in shade and 51 in sun (worked out).
- **Bars are on the picture,** as the art reviews ask for bars under 0.10 m beside dark or lit panes: `#14191C`, 0.10 m wide, upright at every pane; level ones 0.05 m, at each edge of a row, so that a band keeps its lightness at 60 degrees. They keep **a tenth** of the reflection. All of that stands in the alpha channel of the colour picture, named as `specularTexture`.
- **Ribs of `shaft_metal`:** 0.30 m apart, in the colour (tone 0.93 in the grooves) and in the relief at strength 0.10. A level joint every 2.945 m. A few sheets one storey high at tone 1.04 of the rest, as in the photo of the south shaft, and two in sixteen at 0.97 (M, F): the picture is drawn lighter so that no tone goes over 1.
- **Vertex colour:** contact darkening from h 1.0 as in the look guide; ceiling of the voids 0.75. The undersides of podium and canopy are `dark_gap`.

**Images, four:** glass colour with alpha; glass light; the closed walls' colour, slate on its lower half and ribs on its upper; their relief, laid out alike. Slate and ribs each with a colour and a relief of its own would make six. Largest side 1024 px, 64 pixels a metre or more. A tile of slate is 3.25 m high, so that three make the podium: the courses are 2 percent higher than given.

# Night

**No source shows this building at night.** The [night photo of 2005](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_at_night.jpg) is older than the hotel, and no film kept so far has it. What follows is chosen (S), by what the look guide says of unproved lights, what Reno's hotel does, and how the terminal beside it burns. The obstacle file has no record here: **no red lamp.**

**Three looks were drawn on the trial model and seen from the cab:**

| Look | Rooms lit | Public floors | Seen |
|---|---|---|---|
| **A, recommended and built** | **33 of 200 on the front, about one in six** | dim | Reads as a hotel at once; quieter than the terminal |
| B | ten, one in twenty, as in Reno | dark | A dark wall with a few points; hard to find beside the lit terminal |
| C | about one in three | dim | Busy, a chequered wall that finds the eye before the terminal |

**Why more than in Reno:** that tower stands 2.9 km off, alone; this one 950 m off, beside a hall that is lit from end to end. A new hotel at an airport is awake in the evening.

- **A room is three panes** (the rooms are about 3.9 m wide by the count of curtains, F). Rooms are counted from the north end, 0 to 24; pane 76 belongs to none.
- **Rooms lie in runs of one to three along a floor,** never one right above the other.

| Floor | Lit rooms: warm | Neutral |
|---|---|---|
| 1 | 3, 4, 19 | 13, 20 |
| 2 | 9, 16, 22 | 8 |
| 3 | 1, 12, 13 | 5, 14 |
| 4 | 7, 18, 23 | 17 |
| 5 | 3, 10, 20 | 2 |
| 6 | 6, 14 | 15, 21 |
| 7 | 4, 11, 19 | 18 |
| 8 | 8, 9 | 1 |

| Other faces | Lit rooms, all warm |
|---|---|
| Back, 13 rooms from the south | floor 1: 3; 2: 9, 10; 4: 5; 5: 11; 6: 2, 3; 8: 7 |
| North end, two rooms from the front | floor 3: 1; 6: 0 |
| South end, two rooms from the front | floor 2: 0; 5: 1 |
| West, five rooms from the north | floor 3: 2; 6: 4 |

- **Level:** warm **0.46**, neutral **0.42** of the look guide's colours. **Lit tiles stand beside lit ones on the sheet:** between dark ones the rooms nearly vanished at 60 degrees (D). One pane of each room is at half that, for a drawn curtain: pane (7 x room + 5 x (floor - 1)) mod 3.
- **Public floors:** neutral **0.27**, all panes of the box and of the row 6.66 to 10.20, one bay in eight dark. **Entrance:** neutral 0.30.
- **Dark:** all bands, bars, the podium with its windows, link, voids, shafts, core, canopy.
- **Measured from the cab at 12 degrees** (D, tried): brightest room L\* 60, unlit pane 7 to 8 with night darkening off and 4 to 5 with it on, bands 13 to 19 and 6 to 8, core 17 and 6. The box and the lower row stand at 42 to 46. Beside them the terminal's hall stands at 71 to 73 with its brightest pane at 80, the map's brightest windows at 60 to 86.
- **The look at night is shown to the owner** before the model counts as done.

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | all masses, rims, decks; voids and columns; frame, box, fins; podium windows with frames, slots; canopy, mast, stay; link; entrance uprights; solar fields |
| **Image** | panes, bands, bars with their duller reflection, curtains; slate courses; ribs; lit rooms |
| **Left out** | names, the stone, rails, davits, roof plant and strips, masts, lamps, louvres smaller than the two slots, doors at the back, trees, the drive |

# Stills

Cameras in u, v, h of this brief, solved again for it. Yaw anticlockwise from +u; roll as in `common/views.py`; focal length in pixels; "centre" is how far the lens's middle lies right of and below the picture's middle, since two of the photos are cropped. Pass it to `views.camera` as `shift`: (-right / width, below / width). **Check pixels first;** build nothing by a camera whose check pixels miss by more than the table says.

| Still | Camera | Compare with | Error, near end; far end |
|---|---|---|---|
| **1. From the cab,** 10:00, 14:00, low sun, dusk, night | the tower's own camera, heading 249.5, pitch -1.5, at 60, 15 and 12 degrees | "What a controller notices" | |
| **2. From the south** | eye 120.26, -2.29, 3.46; yaw 192.233, pitch -1.194, roll -0.791; focal 4318.8; 3840 x 2560; centre -670, 977 | [July 2019](https://commons.wikimedia.org/wiki/File:Harvey_Milk_Terminal_1_Community_Day_-_July_2019_%287410%29.jpg). South top 601, 52; north top 3827, 686; podium corners 1430, 1480 and 2508, 1617 | south 0.11 m; north 0.08; podium 0.01 and 0.03; box 0.12 to 0.19 |
| **3. Long lens from the airfield** | eye 669.78, 381.44, 5.85; yaw 209.801, pitch 1.809, roll -0.206; focal 26733.7; 3840 x 2560; centre 0, 0 | [July 2019](https://commons.wikimedia.org/wiki/File:Harvey_Milk_Terminal_1_Community_Day_-_July_2019_%287391%29.jpg). South top 290, 743; north top 3635, 754; prow 1985, 623 | south 0.04 m; north 0.07; core 0.05 to 0.19; podium 0.09 and 0.43 |
| **4. North foot, looking up** | eye 7.69, 77.28, 0.59; yaw 254.380, pitch 19.193, roll 11.727; focal 2719.8; 3840 x 2560; centre 0, 0; lens distortion k -0.0634 | July 2019, [third photo of the set](https://commons.wikimedia.org/wiki/File:Harvey_Milk_Terminal_1_Community_Day_-_July_2019_%287433%29.jpg). Slab's north corner at h 19.58: 2958, 1159; south top 483, 730 | north 0.03 to 0.15 m; south 0.20 |
| **5. Entrance** | eye 9.85, 38.26, 1.88; yaw 260.432, pitch 20.276, roll 2.504; focal 1749.9; 3582 x 2576; centre 132, 120 | [May 2022](https://commons.wikimedia.org/wiki/File:Grand_Hyatt_at_SFO.jpg). Box 3086, 818 and 2171, 1227; podium corner 995, 1786 | box 0.02 to 0.25 m; podium 0.02 to 0.24; south top 0.05 |
| **6. West side from the air** | eye -816.84, 820.04, 117.98; yaw -43.691, pitch -7.724, roll 1.282; focal 8236.8; 2763 x 1842; centre 0, 0 | [9 September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_station,_September_2025.JPG). North corner 1460, 351; block's south corner 1834, 343 | north 0.13 m; south 0.16; **core 0.4 to 1.2**: judge shapes and tones, not places |
| 7. Close | eye 62, 34, 5 at 12, -6, 15; eye 26, 14, 3 at 14, -8, 8; 60 wide | drive, podium windows, open storey, box | |
| **8. Front, middle distance** | eye 170, 125, 21 at 2, -1, 26, 60 wide, 10:00 and 14:00 | curve, bands, tint | |
| 9. From the air and behind | eye 150, 150, 111 at 5, -5, 21; -150, -150, 41 at 0, 0, 26; -220, 120, 61 at -15, 10, 26; 60 wide | decks, back, link to the station | |
| 10. Across the field | eye -900, 2850, 91 at 0, 0, 26, 60 wide; and as a silhouette from the cab | outline and tone at 3 km | |
| 11. Straight down | over the origin, `heightM` 200, heading 162.8, model off and on | cover of the four ways | |

- **For lens distortion** take the picture's pixel at q times (1 + k q² / f²), q from the middle.
- The free cameras 8 to 11 and the first of 7 were tried in the app: none stands in a building.
- **In a stills plan give each hour 1.16 less:** `hour` counts mean solar time, UTC plus the longitude over 15, so 10 shows the sun of 11:10 daylight saving time (D, and the app's code). The ranges marked D in this brief were read at plan hours 10 and 14.
- **Sun, late September:** 10:00 bearing 123 at 32 degrees; 14:00, 203 at 48; 17:12, 251 at 20; 7:36, 97 at 6 for low sun on the front. The three July photos were taken at 15:39 to 15:42, the aerial of 2025 at 15:41, the entrance at 18:19: the front is in shade in all of them, the podium's south side in sun. **Take 2 to 6 at 15:40 beside the photo,** and 2 and 8 again at 10:00.
- **Compare every wall with a photo, also those without a number here.** The still beside its photo, then half over half. What differs is reported with a crop.
- **For the owner, from the app:** 1 at 10:00, dusk and night, both widths; 2 and 5 beside their photos; 8; 9 from behind.

# Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 25,000), `flicker` and `hidden_levels`. "Near" is within 0.05 m for L parts, 0.10 for M parts. Rays from the centre go level outward from u 83.07, v 60.19.

1. Triangles at most 25,000; GLB at most 1.5 MB; at most 4 images, largest side 1024 px; at most 7 materials. Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1, faces within 0.02 m in one plane, pieces that touch nothing: 0 each.
2. **Extent:** u -41.8 to 46.26, v -49.99 to 44.15; lowest point -4.0, highest 49.70.
3. **The curve:** rays from the centre at h 30: s 5, 50, 90: **101.95**; s 25: 101.65. At 24 places along the front the glass lies within 0.03 m of its radius. At h 30, t 230, from outside inward: 120.17.
4. **Base:** the same rays: h 15, s 35: **101.05**; h 12, s 5: 102.50; h 12, s 15: 101.95; h 12, t 232: 83.68 less 0.50, the front window; h 14.5, t 232: 83.68. h 17, s 2.6: passes 101.95 and meets the void beyond r 105.
5. **Tops:** rays down on the rims at s 50 and at -29.45, 15: 44.87; on the core's rim 49.70; shaft 28.8, -43: 44.25; podium rim t 232: 15.30.
6. **Decks:** rays down at -20, 25: **43.66**; 3.3, -10: **43.82**; 28, -35: **43.12**; -25, -10: 43.82; core -25, -1: 49.32; podium t 232, r 86.7: 14.50 and r 95: 14.28. Each within 0.06. The strip behind the back at t 230, half way: 0.32 over the deck's plane; a solar field at 24, -32: 0.15 over the deck.
7. **Dashes:** lines of sight from the cab's eye, flattening on and off, at 60 and 15 degrees, with the measure of `grand_sierra.py`: none. From the two eyes under "Rules against dashes", on the slab's own roofs: none.
8. **Rows:** on front, back, west side and both ends, the edges between cells lie at the heights of the table within 0.03 m, and a band is a band cell on every pane. South-west block by its own rows.
9. **Panes:** 76 on the front, 41 on the back, each 1.307 m within 1 percent; 14 on the box; 12, five and seven in the podium's windows.
10. **Glass picture:** alpha 1.00 in bands, in panes the share of their tile, 0.10 within 0.02 on bars, and named as `specularTexture`. `specularColorFactor` (8, 19.5, 25), `specularFactor` 0.60.
11. **Night:** lit rooms as in the tables and no other, 33 on the front; none right above another; no light on bands, metal, slate, roofs; nothing over 0.46 in any channel.
12. **Open storey:** level rays at h 3 from outside toward the podium's front pass r 83.68 and meet a wall beyond r 89, but at the columns. From the south, the wall 2.0 m behind the slate at r 96 and 0.05 m at r 108. A ray down at t 232, r 86 from h 5: the floor at 1.30, within 0.15.
13. No image holds a letter. No material `obstruction_light`.
14. `manifest.json` after all KSFO scripts install, in any order: every earlier entry, `removes`, `cameraPosition` and version 1.1.0 unchanged; `check_scenery.py --strict scenery/KSFO` passes; the other GLBs and `card.webp` are the same files.

**Proved by breaking, each must fail the gate named:**

| Break | Fails |
|---|---|
| **The slab's deck laid level at 43.77** | 6 and 7 |
| **The front straight between its two ends** | 3 |
| **Every sixth room lit at random** | 11 |
| Bands at 1.0 m instead of 0.6 | 8 |
| Podium walls run down to the ground | 12 |
| Bars given the glass's whole reflection | 10 |

If a gate disagrees with the tables above, the tables win: report it and correct the gate.

# Budget and stages

Aim for 12,000 triangles and 0.9 MB. Each run is meant for about 100 calls at most; one that reaches 80 with a part still open reports and stops there.

| Run | Build | Judged on |
|---|---|---|
| **1. Shape** | all masses, voids, columns, frame, box, fins, podium with windows and slots, canopy, link, decks; plain paints; manifest entry; seen once in the app | Stills 1 to 11 by day; gates 1 to 7, 12 to 14; the breaks of 3, 6, 7 and 12; "In the app" 1 to 5 |
| **2. Look** | glass, slate and rib pictures, tint, night; installed; lessons in `docs/modelling/ksfo.md` | all stills, day and night; all gates; "In the app" whole |

**Beside the others:** Terminal 1 and the United hangars are built in their own trees. This model shares no script, GLB or picture with them, only `manifest.json` and `docs/modelling/ksfo.md`. The later one to land takes main's manifest and runs its own `install` on it.

# In the app

1. **Ground at the origin** within 0.10 m of -29.48 with flattening on and -28.91 with it off, from the cab at 12 or 15 degrees. A larger miss is reported before any height is changed.
2. **Order:** a view that is thrown away; the cab at 60, 15 and 12 degrees at 10:00, 14:00, low sun, dusk, and at night with darkening off and on; stills 8 to 10; flattening off, cab and one close view; straight down with the model on, then off, last.
3. **No line, dash or crawl** along the top panel, the core, the house, the podium: from the cab at 60 and 15 degrees, two stills 0.5 m apart, flattening on and off. The top panel first: that is where the trial drew them.
4. **None of the four ways shows; the station and the low house stand.** The link meets the station's wall with no gap.
5. **Ground line all round,** flattening on and off: no gap, no buried door at the entrance. With it off the south end stands up to 1.3 m deeper: report it with a still, change nothing.
6. **The ranges under "Materials",** in one load of the app, sun and shade. The glass first: hue 220 to 245 on the southern two thirds of the front, no pane under L\* 26 by day.
7. **The bands read as lines at 60 degrees at 10:00,** and never break into dots. If they do, lighten the band by 5 L\*; never leave one out.
8. **Panes at 60 degrees:** the upright bars merge to a tone. If they crawl, narrow them on the picture's smaller copies, never in the first one.
9. **Podium against glass:** at least 12 L\* darker in shade and in sun at most 4 lighter.
10. **Night:** walls under C\* 7; no room brighter than L\* 62; the box and the lower row at least 15 L\* under the terminal's hall (tried: 44 to 46 against 73).
11. Seen from the cab at 60 degrees, the outline comes first and the colour second. If the glass finds the eye first, lower the reflection to 0.45.
12. The tower's own view passes again.

**Calibrations,** measured once and written into `docs/modelling/ksfo.md`, no gate afterward: L\*, C\* and hue of every paint, sun and shade; the largest miss in stills 2 to 6 at both ends; half of all lidar returns within 0.06 m of the walls and of the low roofs (`X:/dev/towercab-3d.wt/_kept/ksfo-700/dossier/lidar/hl.npy`, frame `H_` in `py/lib.py`); triangles, size, build time.

# Chosen here

| Item | Build |
|---|---|
| Zero height at the ground, h 1.00 | no height in the manifest |
| Decks fall away from the cab | up to 0.4 m over and 1.0 m under the real one |
| Podium's roof falls for 5.2 m, and again toward the slab | up to 1.1 m under the real one before the slab, 2.0 in the open corner under it |
| Podium's end wall under the slab | runs from the south shaft, 0.8 m from its inner corner, to the podium's south wall |
| Link carried on to the station the app draws | 5.2 m longer than the real one |
| Depth of the voids and of the open storey; their inner walls | as given |
| Back, west and north-west faces: pane widths, link and ledge walls | the front's pane, or as given |
| Low walls behind: plain grey metal, one dark cell | as given |
| Tint of the glass between the two photos | hue about 233 |
| Curtain strips on one pane in three | as given |
| Bands reflect as strongly as panes | worked out, not tried |
| Slate: sizes of the sheets, one in six brown | by eye on two photos |
| Base colours of slate, frame metal, concrete | from ratios in the photos; slate raised from the trial's. At `#86888F` the podium stood 10 L\* over the panes in the sun of 10:00 |
| **The whole night** | look A |
| Podium's windows dark at night | so that the dark block stays one shape |
| No red lamp | no record, no photo |
| Mast and one stay of the canopy | the photos show no more |
| Plant, roof strips, returns before the top panel | left out |

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| **Night.** No picture exists | **A: about one room in six, public floors dim** | B: one in twenty, all else dark, as in Reno; C: one in three |
| **Colour of the glass.** One photo shows it blue, another green | **Between them, a blue-green** | Bluer, (11, 19, 25); or greener, (11, 22, 25) |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Night | look A |
| Back, close up; the low walls behind; doors there | plain |
| West side, close up | as the aerial of September 2025 |
| Inner walls of the voids: the photos of July 2019 show them unfinished | plain metal, slate |
| Anything changed since September 2025 | as described |

Nothing here stops the build.
