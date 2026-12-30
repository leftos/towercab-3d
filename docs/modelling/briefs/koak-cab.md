# Brief: KOAK tower cab

Issue TC3D-719 (Build the KOAK cab from DN's model), part of TC3D-709 (Merge the OAK tower cab mod into the official KOAK scenery). The inside of Oakland's tower cab: DN's textured original, cut to a budget and fitted into our measured tower.

The rulings are in [the record of the cab's choices](../../plans/canvases/tc3d-716-tower-cab/README.md), the measured facts in the [KOAK dossier](../dossiers/koak.md#tower-cab). Read the [look guide](../../scenery-art-direction.md) and [the modelling guide](../README.md) first. Where this brief differs from them, this brief wins.

- **Basis letters:** **D** is measured on DN's file for this brief, **T** is taken from `scripts/scenery/koak/tower.py`, **W** is worked out from the two, **C** is chosen here (all listed under "Chosen here").
- **This model is an interior**, so four rules of the look guide do not hold for it: no interiors, no photographs, at most 12 materials, at most 6 images. The rest holds, above all: single-sided, opaque, no company names.
- **The credit is "Tower cab by DN"** in every file, comment and picture. DN's full name is written nowhere.

| | |
|---|---|
| Scripts | `scripts/scenery/koak/cab_cut.py` (reads DN's file) and `scripts/scenery/koak/cab.py` (Blender: builds, measures, stills, installs) |
| Output in `scenery/KOAK/` | `cab.glb`, `role: cab` |
| Source | `oak-atct-full.glb` in the folder `derived` that the issue names: 70,558,424 bytes, SHA-256 `e216c25080cb32593280e80a5ce331992ebe455b8292e29f0278705c2671dd83` |
| Origin | On the tower's axis, at the top of the carpet |
| Triangles, size | Aim 132,100, limit 145,000; aim 7.5 MB, limit 8.5 MB |
| Pieces meant to float free | None but the 36 lamps' necks, which end in their tracks |

**The source is untrusted and stays outside the repo.** Neither it nor any picture cut from it but the finished sheet in the GLB is committed. `cab_cut.py` takes its path as an argument, stops when the SHA-256 differs, and reads it with its own reader (the `glb.py` in the record works), never with Blender's importer. `cab.py` never opens it. Run Python that opens it with `-I`, from a folder that is not the source's.

# The five findings that shape the work

1. **Every face of the file is wound the wrong way round** (D). DN painted both sides of many faces, and the file shows the back paint to the room. Swap two corners of every triangle first, and drop the stored normals. That alone cures the green striped screens, the drawing on the console fronts and the missing faces of the mock. The room is not mirrored: writing reads right once the winding is right.
2. **Most of it is never seen** (D). Of 1,085,862 triangles, 232,934 show from anywhere in the room and 271,210 with the view from outside added.
3. **Three kinds of thing hold two thirds of the triangles** (D): 36 ceiling lamps 317,540, seven equal chairs 287,546, three equal office monitors 97,977.
4. **Cutting the sill down gives the controller 60 m more apron.** DN's frame hides the ground out to 385 m, the refitted sill to 323 m (W).
5. **Nothing on the desks rises higher than 4.8 degrees below the horizon,** and only the coffee machine rises over 7.0 (D). Terminal 1, the runways and the enclosure are all clear of the furniture.

# Place

**Cab coordinates,** used for every number here and equal to the model's own in Blender, in metres:

- X = source x - 4.33; Y = -(source z - 2.345); Z = source y - 13.74. Z 0 is the carpet.
- The compass bearing of a point is 19.2 - atan2(Y, X). `views.at` takes 19.2 as the axis.
- **r** is the distance from the axis, **a** the distance from the axis to the middle of a side of a twelve-sided outline.

```json
{
  "id": "cab",
  "role": "cab",
  "author": "DN",
  "modelFile": "cab.glb",
  "scale": 1,
  "position": { "lat": 37.719474, "lon": -122.221899, "height": 66.74, "rotation": 19.2 }
}
```

- The entry's `author` is what the scenery card names: "Includes the tower cab, by DN".
- The entry has no `replaces`. `cameraPosition.heightAboveGround` becomes **68.5** (ruled). `height` stays **69.0**: it only places the eye until the app knows the ground, and it keeps the eye in the glass with terrain flattening on (69.73 m) and off (67.61 m) (T).
- The tower's script owns `cameraPosition`: change `heightAboveGround` in its `CAMERA` to 68.5 as a constant of its own, and add 68.5 to the eyes its checks go through.
- **The tower's panes stand in `tower.glb` twice,** each time as a node of its own: `cab_glass`, dark as before, and `cab_glass_clear`, the same panes in a neutral dark grey that lets 60 percent through. Every other mesh, material and image of the file stays the same.

| Level | Above ground | Z | Basis |
|---|---|---|---|
| Lowest stair tread | 65.52 | -1.22 | D |
| Carpet | 66.74, real floor 66.7 | 0 | D, P in the dossier |
| Desk top | 67.12 | 0.38 | D |
| Top of the raised work tables | 67.48 | 0.74 | D |
| **Our glass sill,** a 4.40 | 67.55 | 0.81 | T |
| Kitchen counter, stair parapets | 67.68 | 0.94 | D |
| DN's window sill, which goes | 67.75 | 1.01 | D |
| **The eye** | 68.50 | 1.76 | ruled |
| DN's window head, which goes | 69.64 | 2.90 | D |
| **Our glass head,** a 5.30 | 70.05 | 3.31 | T |
| **Ceiling, underside** | 70.24 | 3.50 | D |
| Edge of our tower's own dark ceiling, a 4.77 | 70.50 | 3.76 | T |

- **Turn 19.2.** DN's posts stand every 30 degrees and ours on bearings 19.2, 49.2 and so on (D, T): the two agree within 0.7 degrees all round.
- **DN's room is not quite round.** The lining under his windows stands at a 4.04 on bearing 4 and a 4.12 on bearings 94 to 124 (D). The new sill's inner edge takes that up; nothing is stretched.

## What the controller sees from 68.5 m

The camera opens on bearing 160.7. Angles are below the horizon (W, from the repo's runway table and this airport's briefs).

| Direction | What | Distance | Angle |
|---|---|---|---|
| 160.8 | Runway 30 threshold | 2,113 m | 1.9 |
| 219 | Runway 12/30 at its nearest | 1,100 m | 3.6 |
| 268.6 | Runway 12 threshold | 1,682 m | 2.3 |
| 133 to 154 | Terminal 1 | 919 to 1,103 m | 3.1 to 4.0 |
| 181.7 | Run-up enclosure | 868 m | 4.5 |
| 99.3 | Maintenance hangar | 1,116 m | 3.5 |
| 68 to 77 | Thresholds 28R and 28L | 1,601 and 1,435 m | 2.4, 2.7 |
| 341 to 360 | Thresholds 10R and 10L | 1,086 and 1,224 m | 3.6, 3.2 |

- **Sight ends at the sill 12.0 degrees down** in the middle of a side and 11.5 at a post (W). The radar monitors rise to 8.3 degrees down, one or none to a side.
- A picture at the default pitch, 60 degrees wide on a 16 by 9 screen, reaches from 14 degrees up to 22 down: windows, sill, monitors, the raised tables. Floor, chairs and centre desk come in from 27 degrees down.
- **The centre desk stands right under the eye:** its nearest monitor is 1.1 m away, those on the wall desks 3.7 to 4.0 m, the chairs 2 to 3 m. One metre at 3.8 m covers 440 pixels, at 1.1 m 1,500.

# What goes and what stays

## Goes

| Part | How to find it |
|---|---|
| Posts, sill frame, window frames | Material `__AUTO_1`, 882 triangles, whole |
| Window panes | Material `_0104_MediumBlue` and the one drawn with picture 0 |
| Blind drawn down on bearing 275 | `__0128_White_1` with r over 4.3, Z 1.01 to 2.85 |
| Header over the windows | The room piece in `hub_spotlite` between Z 2.90 and 3.57 with r over 4.7. The tracks of the lamps, r 3.9 to 4.15, stay |
| Outer shell, roof, fascia | Everything with r over 4.30 below Z 3.16, everything over Z 3.57, everything reaching past r 5.2 |
| The strip lying on the lining on bearing 63 | Z 0.94 to 0.98, r 4.19 to 4.25 |
| Top of the lining | Every wall piece with r over 3.9 is cut off level at Z 0.81, but for the kitchen, bearings 198 to 272.9. The outer end of the parapet beside it, on bearing 274, is cut off level too, from r 3.85 on |
| All lettering made of triangles | Maker's names on monitors, titles on binders, printing under the radar monitors: single flat pieces under 0.02 m high. The name over the microwave's display goes in the cut, before the microwave is built anew |
| Clear glass | Every material with alpha under 1. The coffee pot, the lamp lenses and the phone's window are built opaque |

## Stays, and what it may cost

"Seen" counts what shows from the room or from outside. The budget is a limit for each row; the 12,900 left over go to the chairs first, up to 9,000 each, then to the wall desks.

| Group | Box in X; Y; Z | Stored | Seen | Budget | How |
|---|---|---|---|---|---|
| **Chairs, 7** | Table below | 287,546 | 108,388 | 52,500 | **Cut one, place seven.** 7,500 holds its shape, 4,500 breaks foot ring, post and castors (tried) |
| **Wall desks:** monitors, voice panels, tables, arms, speakers, printers | r 3.0 to 4.3, Z 0.36 to 1.30, bearings 340 to 205 | 114,160 | 43,276 | 36,000 | Keep; rebuild what "Rebuild" names |
| Radar keyboards, 4 | Centres 3.35, 1.22, 0.76; 3.29, -1.34, 0.76; -3.41, -0.71, 0.76; -0.20, 1.24, 0.83 | 25,532 | 6,306 | 4,200 | Rebuild one, place four; each reads from where its radar monitor looks: 187, 217, 7, 306 |
| Office monitors, 3 | -0.42 to -0.17; 0.54 to 0.83; 0.67 to 1.13 and 0.23 to 0.61; 0.70 to 0.86; 0.81 to 1.27 and -0.38 to 0; -3.89 to -3.69; 0.48 to 1.14 | 97,977 | 23,969 | 2,700 | Rebuild one, place three |
| Flight data keyboard | 0.36 to 0.87; -3.50 to -3.21; 0.66 to 0.70 | 97,112 | 2,155 | 900 | Rebuild |
| Computer keyboards and mice, 3 | Near -0.6, 0.6, 0.68; 0.5, 1.0, 0.82; -2.4, -2.8, 0.39 | 7,610 | 2,064 | 2,000 | Keep |
| Phones, 2 | -3.71 to -3.54; 0.22 to 0.44; 0.95 to 1.16 and 0.37 to 0.60; 0.42 to 0.58; 0.82 to 1.03 | 15,322 | 8,255 | 4,000 | Cut one, place two. 2,000 holds (tried) |
| Panels on the centre desk | 0.30 to 1.10; -0.25 to 0.30; 0.81 to 0.93 and -0.18 to 0.05; 0.20 to 0.40; 0.82 to 0.91 | 4,458 | 2,308 | 900 | Rebuild |
| Radar, lights and voice screens there | -0.90 to 1.10; 0.25 to 1.45; 0.66 to 1.31, less the rows above | 2,118 | 1,375 | 1,400 | Keep |
| Sink with taps | -2.15 to -1.60; 2.65 to 3.20; 0.71 to 1.16 | 34,397 | 13,825 | 3,000 | Cut. 3,000 holds, 1,500 turns the bowl square (tried) |
| Coffee machine | -4.00 to -3.40; 0.80 to 1.20; 0.92 to 1.46 | 34,010 | 9,131 | 4,000 | Cut (tried) |
| Microwave | -3.30 to -2.80; 1.80 to 2.50; 0.92 to 1.31 | 8,214 | 2,075 | 1,500 | Rebuild body, panel, window and display with sharp edges; keep handle and knob |
| Bins, 5 | On the floor, r 3.2 to 3.5, Z 0 to 0.36 | 9,276 | 3,328 | 2,600 | Keep |
| Fire extinguisher | -0.83 to -0.68; 0.75 to 0.90; 0.26 to 0.62 | 3,636 | 1,866 | 900 | Cut |
| Binders in the centre desk | 0.40 to 1.20; -0.32 to 0.20; 0 to 0.32 | 2,486 | 714 | 600 | Keep, no lettering |
| Louvred panels under the desks, their handles | r 3.40 to 3.56, Z 0.04 to 0.34 | 7,040 | 3,338 | 2,400 | Keep the slats, handles as 12-sided discs |
| Air grille | 0.80 to 1.50; 3.80 to 4.10; 0.16 to 0.86 | 1,724 | 775 | 600 | Keep |
| **Room:** carpet, desks, lining, counter, centre desk, stair, parapets | All that is left | 10,650 | 5,810 | 6,700 | Keep; the carpet becomes a grid of 0.25 m for its shading |
| Lamps, 36 on 12 tracks | Z 3.16 to 3.48 | 317,540 | 32,240 | 4,320 | Rebuild one of 120, place 36 |
| Ceiling and its closing strip, tracks | Z 3.32 to 3.55 | 12 | 12 | 500 | Rebuild |
| New sill | "Refitting" | | | 400 | New |
| Shell, as above | | 5,042 | | 0 | Goes |

**Chairs.** The centre of the foot ring, and the bearing the sitter faces (D, 2 degrees). Take the second as the master.

| X | Y | Faces | | X | Y | Faces |
|---|---|---|---|---|---|---|
| 2.63 | 0.69 | 4 | | -0.78 | -2.45 | 124 |
| **2.62** | **-0.93** | **34** | | -2.72 | -0.73 | 193 |
| 2.00 | -1.95 | 64 | | 0.65 | 1.87 | 124 |
| 0.76 | -2.80 | 94 | | | | |

## Cutting, in this order

1. Read, move into cab coordinates, swap two corners of every triangle. Drop triangles under 1e-9 square metres.
2. Drop what "Goes" names.
3. **Drop what nobody sees.** Draw every triangle with its number as its colour, back faces hidden, and keep each one that wins a pixel in any view below. Of two equal faces only one looks at you, so the doubles go too. `moderngl` 5.13.0 draws it in seconds without a window.
   - Inside: six views of 90 degrees at 2048 by 2048 px from each of the 21 points with X and Y in -3, -1.5, 0, 1.5, 3, inside r 3.4, at Z 1.16, 1.76 and 2.46, and from the eye.
   - Outside: 36 views 16 degrees wide from 40 m out, every 30 degrees, 15 m under the eye and 12 and 40 m over it.
4. Replace the groups marked "Rebuild".
5. Weld corners of the same paint within 0.1 mm, and cut the groups marked "Cut" with Blender's Decimate, Collapse, one object and one paint at a time. **Weld before you cut:** unwelded faces tear apart.
6. Smooth shading with hard edges over 38 degrees. Write new normals; never take the file's.
7. Place the copies. All copies of a thing are joined into the meshes of their material: fewer draws count for more here than the bytes.

**If a cut piece shows a tear, a hole or a spike in the stills, it is rebuilt or gets the reserve.** It is not left.

## Rebuild

| Thing | Shape |
|---|---|
| **Office monitor** | Housing 0.36 by 0.31 by 0.03 m, 2 mm bevel, back hump of four sloping faces, neck and three-toed foot as in the file. **The hundreds of vent slits become five flat dark strips on each side.** Its cut at 4,000 and at 2,000 tore the vents and the foot |
| **Radar keyboard** | Tray, two plates, trackball as half a ball of 12 by 4, **a block of keys:** one box per key, five faces, no bevel, top faces from the keyboard picture, sides in the colour of the key's edge. 84 keys in the picture's 9 rows, the third with its four wide ones |
| Flight data keyboard | Same way, 6 rows of plain keys `#E4E5E3`, no picture |
| **Panels on the centre desk** | Each a flat plate with its picture, 0.004 m over the desk; every lit or square button a box of five faces 0.012 m high that takes its colours from the picture; round knobs with 10 sides |
| Knob panel on bearing 193, r 4.06 | Plate 0.33 by 0.09 m with picture 90, 12 knobs with 10 sides |
| Lamp | Neck, body of two steps, rim, lens: 10 sides, 0.25 m long, 0.08 m across, leaning as each one leans in the file |
| Orange emergency radio on bearing 198 | Its box and handle, plain, a pale plate 0.20 by 0.14 m on top |
| Strip printer on bearing 117 | Keep its box and chute; its front is a dark plate with a green window from the sheet of small screens |
| Microwave | One box 0.598 by 0.308 by 0.330 m without bevels, panel, window and display as flat faces 1 mm apart. DN's 1 mm roundings are under half a pixel from the eye and draw as dashes |

## Refitting

- **Sill:** one closed twelve-sided ring, Z 0.79 to 0.83, from a 4.00 to a 4.39, its corners on bearings 19.2 plus 30 each. The glass stands at a 4.407 at that height (T), so 0.017 m stays free. Paint `#5A5D60`, 0.005 m bevel on the inner top edge. Our posts stand in it.
- **Behind the kitchen,** bearings 198 to 273.3, the ring lies at the counter's height, Z 0.92 to 0.96, out to a 4.43, and closes down to the lower ring at both ends.
- **Ceiling:** one face looking down at Z 3.50, twelve-sided, a 4.96. From its edge a **closing strip** falls outward to a 5.28 at Z 3.32, just inside our glass head. It hides the hollow behind our fascia, through which the sky would show from 16 to 19 degrees up. It slopes on purpose: a level face so close behind the fascia would draw dashes on it from outside.
- **Holes in DN's room to close:** the missing front of the desk's rim on bearings 330 to 351, r 3.44 to 3.55, Z 0.35 to 0.38, through which the sky shows; the slit round the sink, up to 0.04 m wide at its back; the crack in the centre desk at 1.10, 0.24; the white sliver on the centre desk behind the office monitor at -0.3, 0.68, in the desk's paint.
- **The stair stays open** down to Z -1.22, with its walls and treads. Its bottom and its far wall are closed.
- **No part of the cab comes through our tower:** up to Z 0.81 inside a 4.39, from there to Z 3.32 at least 0.01 m inside a = 4.40 + 0.36 (Z - 0.81).

# Monitors

**Fourteen monitors, each a mesh of its own with a material of its own, both with the name below** (ruled; which ones is C). Each is one flat rectangle of two triangles, 1 mm in front of its housing, its corners at texture 0, 0 to 1, 1, upright and not mirrored as the person in front of it sees it. A live picture can then be drawn on it by its name.

The number is the monitor's bearing from the axis. "Faces" is the bearing it looks to, "up" how far it leans back.

| Name | Middle X, Y, Z | Wide by high | Faces, up | Picture |
|---|---|---|---|---|
| `monitor_016_info` | 3.77, 0.21, 0.96 | 0.406 by 0.324 | 175, 0 | info |
| `monitor_037_radar` | 3.63, -1.14, 0.97 | 0.398 by 0.333 | 217, 15 | radar |
| `monitor_079_radar` | 1.88, -3.17, 1.02 | 0.432 by 0.324 | 225, 3 | radar |
| `monitor_093_clearance` | 0.98, -3.41, 0.91 | 0.327 by 0.262 | 264, -1 | clearance |
| `monitor_103_info` | 0.41, -3.70, 0.92 | 0.420 by 0.342 | 276, 16 | info |
| `monitor_112_flow` | -0.18, -3.72, 0.95 | 0.331 by 0.277 | 299, 0 | flow |
| `monitor_123_radar` | -0.93, -3.79, 0.97 | 0.398 by 0.333 | 347, 15 | radar |
| `monitor_150_info` | -2.42, -2.78, 0.66 | 0.413 by 0.332 | 290, 14 | info |
| `monitor_183_radar` | -3.61, -1.05, 0.97 | 0.398 by 0.333 | 7, 15 | radar |
| `monitor_259_lights` | -0.58, 1.01, 0.95 | 0.317 by 0.225 | 215, 0 | lights |
| `monitor_265_desk` | -0.30, 0.68, 0.98 | 0.331 by 0.277 | 158, 0 | desk |
| `monitor_287_radar` | -0.04, 1.00, 1.02 | 0.432 by 0.324 | 306, 1 | radar |
| `monitor_317_desk` | 0.43, 0.81, 1.12 | 0.331 by 0.277 | 289, 0 | desk |
| `monitor_356_radar` | 3.55, 1.56, 0.97 | 0.398 by 0.333 | 187, 15 | radar |

- From the eye one sees the backs of 259, 287 and 317, and the front of 265 from the side.
- **The other screens share the material `screens`** and one sheet: seven voice panels (0.190 by 0.146 m, on bearings 2, 43, 74, 96, 135, 190 and at 0.83, 0.48, 0.97 on the centre desk), two wind displays (0.157 by 0.114 m, bearings 58 and 168), five clocks (0.091 by 0.027 m, bearings 16, 59, 90, 149, 197), the displays of the two landing-system panels, the printer's window.
- **Limits:** `check_scenery.py` sets none on the number of materials or images of a cab; it asks for at most 150,000 triangles, 10 MB and 2048 px a side. Six radar monitors share one image, three info monitors one, two desk monitors one, so fourteen materials need six images.

# Pictures

The file holds 796, all used. **Out in any case:** watermarks and names of picture agencies, internal papers, names of persons, passwords, logs, makers' names. What remains in the finished file is the table's "keep" rows and what the script draws.

| Number in the file | What it is | Do |
|---|---|---|
| 0, 1 | Window glass and frames | Goes with them |
| 2 to 6, 390 to 394 | Striped and brushed metal | Replace by plain paint, `cab_metal`. The stripes make the desk's rim look like a barber's pole |
| 7 to 88 | Single keycaps of the flight data keyboard | Out |
| 89 | A private desk with two keyboards | Out |
| **90** | The radar control panel | **Keep,** 768 by 192 px; paint over the white tags "TDW2 DCP" and "RT1" in `#141517` |
| 91 to 94, 384, 402 | Its keys and knobs | Out; knobs plain `#232426` |
| 95 | Stair covering | Plain `#2A2C2E` |
| 96 | Carpet | Draw: `carpet` |
| **97** | **Screw head with 123RF's watermark** | **Out;** screws `#9EA3A6` |
| **98** | **Colourbox mesh** on the speakers | **Out;** plain `#2A2C2E` |
| **99** | **The green stripes: the back paint of the three info monitors** | **Out,** never shown once the winding is right |
| 100 to 116, 395 to 400 | Emergency radio with its maker's plate, serial number and phone number | Out; plain orange |
| 117 | Desk covering | Draw: `laminate` |
| 118 to 121, 126 | Strip printer | Out; drawn front |
| 122, 125, 273 | Makers' names and a branded monitor back | Out; `#2A2C2E` |
| 123 | Buttons under the info monitors | Nine flat squares `#8F9498`, 0.018 m wide and 0.0246 m apart, on a bar in the frame's own paint, no signs |
| 124 | Clock with red digits | Draw in `screens` |
| 127 to 272 | Scraps round the lights panel, among them a runway lights panel with "POSITION 1" and handwritten tape (221) | Out |
| 274 | Extinguisher's label | Plain `#D9DAD8` band |
| 275 to 277, 421 to 455 | Backs and sides of monitors and an amplifier, one with "100m" drawn on it in red | Out; `#2A2C2E`, vents `#17181A` |
| 278 | Departure planning screen of Los Angeles, with airline flights | Replace: `flow` |
| **279** | Wind display | **Keep** the screen alone, texture 0.11 to 0.89 by 0.11 to 0.84, 384 by 512 px. The maker's name lies outside that crop |
| 280 to 382 | Scraps of its frame | Out |
| 383 | Photo of Oakland's own information screen of August 2019, with internal notes | Replace: `info` |
| **385** | Computer keyboard | **Keep,** 488 by 148 px; paint over the maker's name at the top right |
| 386 | Photo of an airfield lights screen of another airport, a railing in front of it | Replace: `lights` |
| 387 to 389 | Small marks, paper notes, the badge of the microwave | Out |
| 401 | **Installation drawing of the cab's radar equipment** | **Out** |
| **403** | **Duty board with a person's name** | **Out;** `desk` |
| 404 | Ceiling panels | Draw: `ceiling` |
| 405 | Voice panel with the lines and frequencies of Los Angeles | Replace: in `screens` |
| **406** | Runway lights panel | **Keep,** 512 by 393 px; paint the paper tags at its right edge over in the panel's own colour, from what lies above and below each; its writing reads right only mirrored, as in the file |
| 407 to 410, 412 to 416 | Sides of the panels, cut from photos that show **typed papers and handwritten notes** | **Out;** `#5C4636` |
| 411 | Landing-system panel set to another airport's runway 35L, with its maker's name | Replace: draw, brown `#2B1F12` with buff lines and green lamps as in the photo, the lamps as paint |
| **417** | Generator panel | **Keep,** 232 by 217 px; no name on it |
| 418, 793 | Clearance screen showing Sacramento's broadcast, and its back paint | Replace: `clearance` |
| 419, 420 | Back paint of the radar monitors | Out |
| 456 to 499, 502 to 599, 601 to 792 | Scraps of the radar keyboard | Out |
| 500, **600** (501 is a cut of it) | The radar keyboard, whole | **Keep 600,** cut to the keys and the trackball plate, 768 by 384 px |
| **794** | Radar map of the Bay, no text | **Keep,** worked over: `radar` |
| 795 | Wood of the parapet caps | Draw: `wood` |

## What the script draws

Texture values are what the screen shows: `emissiveFactor` is 1 and the brightness lies in the picture. **No white in a screen is lighter than `#A8A8A4`,** or it blinds the cab at night. Text is a plain sans in capitals, drawn from strokes; where it is under 6 px high it is a bar.

| Image, px | Content |
|---|---|
| `radar` 1024 by 1024 | Picture 794: brightest channel over 40 counts as line; widen to 6 px across by 3 up, then halve the width. Lines `#7E8A80` on `#050606`. Five targets as squares of 8 px, `#A0A09C`, each with a bar of 30 by 4 px beside it, no callsigns |
| `info` 1024 by 1024 | Ground `#6F6B63`. Left column, 0 to 0.13: ten buttons, `#8A867C`, the first `#24408A`, the sixth `#A83C2C`. Top band 0.09 to 0.18: black, "000/00", "OAKLAND ATCT", "29.92" in `#A89A30`. Two black fields 0.20 to 0.42 with two rows of yellow bars. Four pale fields `#A8A8A4` below, grey bars for lines, one blue strip `#24408A` |
| `flow` 512 by 512 | Black. Left 0 to 0.3: two tables of grey bars. Six upright scales at 0.38, 0.55, 0.70, 0.78, 0.86, 0.94, 0.015 wide, in runs of `#2C6A34`, `#A89A30` and one `#8A2C24` |
| `clearance` 512 by 512 | Ground `#A8A8A4`. Top band 0 to 0.05 dark with five green keys, title band 0.05 to 0.09 `#2C6A34` with "D-ATIS". Ten lines of grey bars |
| `lights` 512 by 512 | Ground `#18284A`. Oakland's four runways as bars 6 px wide, `#8A8A88`, north up, from the table below, fitted into 0.1 to 0.75 across and 0.2 to 0.85 down. Two columns of eight keys at the right in `#A8A8A4` and `#2C7A34`, one red key at the bottom right |
| `desk` 512 by 512 | Plain `#2E4A5E`, a grey bar at the foot 0.04 high, one window `#8F9498` with a table of empty rows |
| `screens` 512 by 512 | Voice panel: 9 columns by 7 rows of keys, `#1C2A7A` with rims `#7E84A4`, green bars `#3C9A44` in columns 4 and 5, numbers 1 to 9 and no frequencies. Wind display from 279. Clock "12:00:00" and landing-system digits "30", `#A82A22` on `#120606`. Printer's window `#3C7A34` |
| `pictures` 1024 by 1024 | The kept photos 90, 385, 406, 417, 600 and the drawn landing-system panel, 6 px of their own edge colour round each |
| `carpet` 512, 1.0 m | Loops of 4 to 8 mm in `#23282D` to `#4A5159`, middle `#363C43`. No mark that repeats at 3 m |
| `laminate` 256, 0.5 m | `#73777B` with flecks of 1 to 2 mm, 5 L\* up and down |
| `ceiling` 256, 0.61 m | `#434547`, one line 0.02 m wide in `#616466` on two sides |
| `wood` 256 by 512, 0.15 by 0.6 m | Long grain in `#7E5138`, 4 L\* up and down |

Runway ends from the tower, bearing and metres (W): 12 at 268.6, 1,682 and 30 at 160.8, 2,113; 10L at 359.6, 1,224 and 28R at 68.3, 1,601; 10R at 340.6, 1,086 and 28L at 77.4, 1,435; 15 at 357.6, 2,313 and 33 at 7.2, 1,334.

Photos are stored as JPEG at quality 90, drawn images as PNG. Twelve images in all. Tangents are not needed: the cab has no relief image.

# Materials and light

Twenty-two materials, all opaque, single-sided, metallic 0, reflection 1.

| Material | Used on | Base colour | Roughness |
|---|---|---|---|
| `cab_plain` | Everything not named below | Vertex colour, by the rule below | 0.80 |
| `cab_metal` | Desk rim, rails, taps, sink, foot rings, microwave | Vertex colour `#9A9C9E`; sink `#B4B6B7` | 0.45 |
| `pictures` | Panels, keyboards | `pictures` | 0.60 |
| `carpet` | Floor | `carpet` | 0.95 |
| `laminate` | Desk tops, tables, counter | `laminate` | 0.70 |
| `wood` | Parapet caps | `wood` | 0.60 |
| `ceiling` | Ceiling | `ceiling` | 0.95 |
| `screens` | The small screens | `#14191C`; light from `screens` | 0.80 |
| 14 `monitor_*` | One each | `#14191C`; light from its image | 0.80 |

**The rule for DN's plain paints** (C), by the hex his file stores:

| His paint | Seen area | Ours |
|---|---|---|
| `#686868` consoles, lining, housings, cabinets | 86 m² | `#6A6C6E` |
| `#838383` chair shells, arms, small housings | 24 m² | `#838486` |
| `#FBFBFB`, `#FFFFFF` stair walls, paper | 22 m² | `#E4E5E3`, the guide's white; the stair's walls and its parapet beside the kitchen `#BBBCBA` |
| `#000000` chair backs, cables, knobs | 5 m² | `#232426`. Darker than the guide's dark gap: a black plastic at arm's length |
| `#0000FF` three bins | 1.7 m² | `#2F4F86` |
| `#FBF0DA` one bin | 0.7 m² | `#CFC6B2` |
| Any other colour | under 1 m² each | Same hue; C\* at most 40, L\* from 25 to 85 |

- **Soft shading in the corners** goes into the vertex colour, since the app has no light that bounces: Blender's ambient occlusion, reaching 0.6 m, held between 0.60 and 1.0, multiplied into the colour of every material but `screens` and the monitors. It is what makes desks stand on the floor. No sun, no lamp and no shadow is baked.
- **What glows:** the fourteen monitors and `screens`, nothing else. The 36 lamps are off, lens `#8F9498`: controllers work in the dark, and the ruled night light is the dimmed light of the whole cab.

## What the app is taken to do (TC3D-718)

This model is built for these six points. If TC3D-718 does otherwise, only the light rules here change, never the geometry.

1. It shows the light of `monitor_*` and `screens` **by day and by night** at full strength. The rule for buildings, off by day, would leave every screen black at noon.
2. It lights the cab from the sky by day more strongly than a building. **The factor 2.2 of the mock is a first guess, not a target:** it was set by eye on a model wound the wrong way, with white back paint in many places. It is set again on this model by the table below. The light from below is 0.17, where a building gets 0.06.
3. At night the cab follows `cabNightFactor`, with up to three quarters more of the sky's light than that leaves, never above full light: 0.26 of the light at full darkening.
4. The tower stays drawn; its posts, header and dark ceiling edge are what the controller sees of the shell.
5. With the setting for the view from outside switched on, it shows our `cab_glass_clear` in place of `cab_glass` and draws the cab.
6. A shadow in the cab takes away the sun's light alone, at the strength the user sets. The cab casts shadows while the camera is inside it; seen from outside it casts only with **Building Shadows** on.

**In the app, with TC3D-718's light** (C). Medians over a patch; change the base only when the others of its row pass.

| Surface | Noon, L\* | Night, darkening on, L\* |
|---|---|---|
| Desk tops | 34 to 50 | 5 to 14 |
| Console fronts and lining | 24 to 40 | 4 to 12 |
| Carpet | 12 to 26 | 2 to 8 |
| Stair walls | 55 to 75 | 8 to 20 |
| Ceiling | 8 to 22 | 2 to 8 |
| Lightest part of any screen | 60 to 70 | 60 to 70 |

- By day the sunlit ground outside is at least 15 L\* lighter than the console fronts, so that the eye goes out of the window. At night no neutral surface passes C\* 8.

# Seen from outside

A setting, off by default. Through clear glass one sees the monitors' backs, the desks, the ceiling and the chairs' tops, from 40 m and more. What that asks of the model:

- **Every housing is closed at the back,** the radar monitors with their hump, the office monitors, the speakers, the voice panels. A single face with nothing behind it is not enough.
- **The sill ring and the closing strip** meet our glass at foot and head within 0.03 m; no gap shows a floor edge or the hollow of the fascia.
- The underside of the ceiling is what shows from the ground; its lamps too.
- What our opaque walls hide, below Z 0.79 behind the lining, stays open. No outer wall is built.

# Building and judging

- `cab_cut.py` runs with `uv run --no-project --python 3.12 --with numpy==2.5.5 --with moderngl==5.13.0 --with pillow==13.0.0 python -I` and writes `cab-cut.npz` to `.tmp/routed/koak-cab`: corners, paint, texture place and group of every kept triangle. It also writes the kept photos there, beside the cut, which stage 3 builds. `cab.py` reads that folder alone.
- **Only `cab_cut.py` runs on this PC,** since the source may not leave it: gate it with `--local --reason "reads the cab source, which is kept outside the repo"` and `--desktop hidden`.
- **`cab.py` goes to a builder,** without `--local` and without `--desktop hidden`, both scripts with `--out .tmp/routed/koak-cab`. That folder is sent with each routed run, and what the run writes there comes back; `.tmp/scenery/` sends only GLB files.
- Use `Solid`, `box`, `prism`, `pillar`, `ball` and `tube` of `common/mesh.py` for what is rebuilt, `material` and `image` of `common/textures.py`, `export` and `slim` of `common/glb.py` with `cab_plain` and `cab_metal` as plain. Change nothing in `common/` that changes another model's file.
- **`measure.standard` does not fit:** DN's pieces are not closed shapes and never will be. `cab.py` has its own checks, the gates below.
- The stills draw `tower.glb` with the cab, both as the app draws them, the cab at height 66.74 and turned by 20.7 degrees against the tower's axis.

## Stills

Cameras in cab coordinates. Day is noon, sun on bearing 180 at 50 degrees; "low" is bearing 255 at 6 degrees; night has no sun and only the screens.

| Still | Camera | Judged on |
|---|---|---|
| **1. As the app opens,** day, low, night | Eye 0, 0, 1.76; bearing 160.7, 4 down; 60 wide, 16 by 9 | The main view: sill line, posts in the sill, monitors, nothing over them |
| **2. At the desk,** day, night | The same eye and bearing, 27 down | Chairs whole, carpet, desk rim plain, screens right |
| 3. Full turn | The same eye, 12 stills every 30 degrees from 4, 12 down, 62 wide | No hole, no torn piece, no back paint, no name |
| 4. Straight down and around | The same eye, bearings 0, 90, 180, 270, 50 down, 80 wide | Centre desk, panels, stair closed |
| 5. Up | The same eye, bearings 100 and 280, 30 up, 80 wide | Ceiling, closing strip, our posts; no sky over the glass |
| 6. Chair, close | Eye 1.42, -0.48, 1.26; aimed at 2.62, -0.89, 0.5; 55 wide | Foot ring round, post whole, castors |
| 7. Radar desk | Eye 2.10, -0.68, 1.76; aimed at 3.55, -1.15, 0.8; 75 wide | Keyboard's letters, map on the monitor, voice panel |
| 8. Centre desk from the east | Eye 0.14, -0.89, 1.96; aimed at 0.11, 0.59, 0.56; 75 wide | Rebuilt monitors, panels, phone |
| 9. Kitchen | Eye -0.97, 0.71, 1.86; aimed at -3.0, 2.4, 0.76; 80 wide | Sink, taps, coffee pot, sill behind the counter |
| 10. Rim on bearings 330 to 351 | Eye 2.08, 0.72, 1.76; aimed at 3.54, 1.23, 0.81; 75 wide | Its front closed |
| 11. From outside, day and night, glass left out | From 40 m on bearings 20, 110, 200, 290 at the eye's height, and on 200 from 300 m, 50 m over ground | Backs closed, sill and head tight, no dashes on the fascia |
| 12. Plan | Straight down from Z 2.7, 9.6 m wide, ceiling hidden | Every group in its place against the same picture of the source |
| 13. The sheets | `pictures`, `screens` and the six monitor images, flat, full size | No name, no paper, no watermark |

**For the owner, from the app:** 1 by day and night, 2 by day, 4 on bearing 270, 11 from 40 m.

## Gates: the build fails without them

On the GLB read back from disk.

1. At most 145,000 triangles and 8.5 MB; at most 22 materials and 12 images; no side over 1024 px.
2. Every material single-sided, opaque, metallic 0; no required extension; no normal map.
3. Each group at or under its budget, reserve named where it was spent. Counts by group go into the measures.
4. Zero faces under 1e-9 square metres; zero corner normals turned against their face; zero equal faces stored twice.
5. **Winding:** a ray straight down at 2.0, 0 meets `carpet` at Z 0; one straight up at 0, 0 meets `ceiling` at Z 3.50; one level outward from r 2.0 on bearing 334 at Z 0.6 meets `cab_plain` at r 4.0 to 4.2. Every hit looks at the ray.
6. **Closed downward:** from the eye, rays every degree round and every degree from 12.2 to 89 down all hit the cab; from the four points 1.5 m from the axis on X and Y at the eye's height, from 19 to 89 down.
7. **Free outward:** from the eye, rays every degree round from 4.5 down to 15 up hit nothing of the cab.
8. **Closed upward:** from the eye, rays from 17 to 89 up all hit `ceiling`, closing strip, tracks or lamps.
9. Inside our tower: every corner within the limits under "Refitting"; the sill's outer edge a 4.39 within 0.005; ceiling 3.50 within 0.005; nothing over Z 3.55.
10. Sight: in the middle of a side without furniture, on bearings 4 plus 30 k, k 2, 5, 9, 10 and 11, the lowest free ray lies 11.9 to 12.2 degrees down.
11. **Monitors:** exactly the 14 names of the table, each one mesh with one material of the same name used nowhere else; two triangles; middle within 0.01 m, sides within 0.005; texture corners 0 and 1 within 0.001; a ray from 0.5 m in front hits it and nothing before it; its texture's right is the viewer's right.
12. Light: only in `monitor_*` and `screens`; factor 1, 1, 1; no pixel of their images over `#A8A8A4` in any channel.
13. Seven chairs, 36 lamps, four radar keyboards, three office monitors, two phones, five bins, each within 0.02 m of its place.
14. Vertex shading between 0.60 and 1.0.
15. **Pictures:** the script names each source picture it reads; the list is 90, 279, 385, 406, 417, 600, 794 and no other.
16. The text of the GLB, both scripts, the shared `common/cab_*.py` and `manifest.json` hold neither a person's name nor a maker's; the generator line is Blender's.
17. `manifest.json` after all KOAK scripts install, in any order: `cab` right after `tower`; the entry above, with its `author` "DN"; `author` "TowerCab 3D. Tower cab by DN"; version 1.3.0; `heightAboveGround` 68.5; the GLBs other than cab and tower byte for byte the same. `check_scenery.py --strict scenery/KOAK` passes.
18. **Four gates are proved by breaking them:** leave out the swap of the winding (5 must fail); take out one side of the sill ring (6 or 10); give one monitor the material of its neighbour (11); add picture 403 to the sheet (15).
19. Each of the three information monitors has nine keys of its own, evenly spaced on its bar, and no other face there in the keys' paint.
20. The microwave, but for handle and knob, has no triangle longer than 0.1 m and thinner than 2 mm.

## Stages

Each run ends with a build that passes its gates and a note of what is open; the next starts from it. About 100 calls each at most.

| Run | Build | Judged on |
|---|---|---|
| **1. Cut and place** | `cab_cut.py`: reader, winding, what goes, what is seen, groups. `cab.py`: room, sill, ceiling, plain paints, everything kept and cut, chairs, sink, coffee machine, phones | Stills 1 to 6, 9, 10, 12; gates 2, 4 to 10 |
| **2. Rebuild** | Office monitors, keyboards, panels, lamps, radio, printer; the 14 monitors with names and texture; backs closed; budgets | Stills 3, 4, 7, 8, 11; gates 1, 3, 11, 13 |
| **3. Pictures and paint** | The kept photos, all drawn images, materials, corner shading, light | Stills 1, 2, 7, 8, 13; gates 12, 14 to 16 |
| **4. Install and look** | Manifest, camera, credits, proofs by breaking, stills in the app with TC3D-718's light, lessons in `docs/modelling/koak.md` | Stills 1 to 4, 11 in the app; gates 17, 18; the table of L\* |

**`CREDITS.md`,** a new section under "Third-party assets": `scenery/KOAK/cab.glb`; "Tower cab by DN, used and changed with the author's permission"; changed by TowerCab 3D: cut from 1.09 million triangles, fitted into the measured tower, screens and signs redrawn; recreated by `scripts/scenery/koak/cab.py` from the author's file, which is not published.

# Chosen here

No source settles these. Each can be changed without touching the rest.

1. **All screens are redrawn** but the radar map and the wind display, and so are carpet, desk covering, ceiling and wood, whose photos come from sources nobody can name.
2. **Makers' names go** from every device, as the look guide has it for buildings.
3. **Fourteen screens count as monitors.** Voice panels, wind displays and clocks are "other screens".
4. Monitor names by bearing and kind.
5. The sill at Z 0.83 with DN's lining cut down to 0.81, the kitchen's sill 0.13 higher, and the closing strip under our header.
6. The blind on bearing 275 goes with the windows, so that every side is open.
7. All budgets by group; the reserve; no copies kept as separate nodes.
8. Lamps off, by day and by night.
9. Screens lit by day; their brightest tone `#A8A8A4`.
10. The paints: blue bins toned down, black lifted to `#232426`, white held at `#E4E5E3`.
11. The L\* table for day and night.
12. Corner shading from 0.60 to 1.0 over 0.6 m.
13. The origin at the carpet with height 66.74, so that the Reposition tool turns the cab about the tower's axis.
14. `height` 69.0 kept beside `heightAboveGround` 68.5.
15. Version 1.3.0; the wording of the author field.
16. Turn 19.2: from the record, not confirmed by DN.
