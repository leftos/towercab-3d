# KMRY: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kmry.md), the sizes in the [tower's brief](briefs/kmry-tower.md); what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun and at night, with terrain flattening on and off. It is the present tower; no plan to replace it is known.

## Control tower

Built by `scripts/scenery/kmry/tower.py`: about 7,000 triangles, 0.6 MB, 12 materials, 4 images. The base building and the aerial mast are part of it. The hill, its trees and the flagpole are left out.

### Measuring the real tower

- **The solved cameras hold.** In the file the shaft's north corners fall 1.0 and 1.1 pixels from their places in the photo of 2020, and 0.2 and 0.4 in the film of 2025.
- **Measure a cab on the plane of its own axis.** This one stands 0.85 m toward the runway from the shaft's middle. Read on a plane through the shaft, its glass came out 0.05 m too high and too narrow.
- **A camera at the foot of a hill lies below the model's ground.** The still has to be drawn without a ground plane, or it shows the plane's underside.

### The ground and the eye

- **Terrain flattening takes the hill away.** The app draws the ground at the origin at 52.83 m with it on and at 66.72 m with it off; the lidar has 66.2 m.
- **`heightAboveGround` of 18.1 holds the eye in the glass in both.** It stands 18.10 m over the model's origin with flattening on and off, between the sill at 17.50 and the window heads at 19.65 m. With `height` alone, -7.4, it would be 4.2 m up with flattening off, inside the shaft.
- **The first view of a stills plan loads before the terrain is flattened.** Its origin stood at 66.73 m, 13.9 m too high, and a camera meant to be 5 m over the ground was 8.9 m under it. Put a view first that is thrown away.
- **The first view after flattening is switched off is not settled either:** the ground under the tower read 69.30 m there and 66.72 m in the next one. The model and the eye already stood right.
- **`heightM` in a stills plan counts from the ellipsoid, not from sea level.** Sea level lies 34.30 m under the ellipsoid here, so `heightM` is the elevation less 34.30 m. A camera h metres over the tower's ground needs h + 18.53 with flattening on.
- **Real ground rises east and south of the tower.** A camera 5 m up at 300 m on bearing 112.6 stood inside the hill; 30 m is clear. From 1 km on bearing 195, 60 m up, OSM buildings still hide the shaft, and the lamp shows over them.

### Building it

- **Taper the hidden pieces of a bar, so that their sides share no plane.** Each window bar is three boxes in one line for the eye: over the glass, on it and behind the cab wall. On the upper one each edge of the outer face draws in by 8 mm, which the eye cannot see; without it its sides lie in one plane with the middle one's.
- **Make a bar behind a wall a shallow wedge.** As a box 0.10 m deep, 0.02 m behind the cab wall, its sides were edge-on to a viewer outside and drew two upright lines through the wall, 4 and 8 L\* over it. At 0.03 m deep, with an outer face 0.01 m wide, the wall is even.
- **Turn the hidden end of a wall away from the viewer.** The base building's walls ended 3 cm inside the shaft, square to it. Seen from the runway that end is edge-on, and the app drew it as a pale line down the shaft's north-west corner. Its north corner now lies 0.25 m deeper than its south one.
- **Turn the wall alone, not the roof over it.** Turned as well, the roof's edge ran on 0.25 m behind the glass and showed as a tick two pixels long beside the corner. It ends square, 3 cm inside the shaft.
- **Give a soffit its rise at the shaft too.** Level there, its corner lay hidden close behind the glass and failed the gate for level faces.
- **Aim bars from the cab's axis, not the origin.** Every level, bar and "way out" of the cab is moved by 0.85 m. The gate for the glass measures from that axis and fails when the cab is built on the shaft's middle.

### Seen in the app

- **The pale line was the hidden end of the west block's walls.** At 1 km, 10 m up and 10 degrees wide it showed in two of three stills, taken 0.5 m apart. With only that end changed, the same three cameras show none, nor do two more places and a view in afternoon sun.
- **Colours in noon sun came out as worked out.** On the south side salmon measures L\* 54 and C\* 18, the piers L\* 67 and C\* 6, the cab glass 10 and the corner glass 18 to 21. The deck's rail measures 31 in shade before salmon of 22, and its air conditioners 11. The fascia's two greys measure 57 and 44, the west roof 73 and the east roof 63. The lightest OSM wall facing the same way measures 60, so the piers stand 7 over it.
- **The runway sees the shaded side.** At noon and in low sun of a winter day the north side has no sun on it. At noon salmon measures L\* 22 there and C\* 11, the piers 31, the corner glass 13, the cab glass 7.
- **Night holds with night darkening on.** Salmon measures L\* 11, the cab glass 11 to 12 at C\* 3 to 4, the lit top storey 65 and the one below 57. With darkening off the salmon is 20 and the cab glass 12.
- **Read a flashing lamp's rhythm from the shader, not from pixels.** `u_lampOn`, which `sceneryLight.ts` sets on the model's `customShader`, changed every 1.0 s over 16 s: 30 flashes a minute, lit half the time. A still only shows one moment of it.
- **All fifteen outlines are hidden,** the tower's own and the fourteen of buildings that are gone.
- **From the cab the removed hangars leave a tan, graded field** behind the old terminal, with rows of parked cars before it. It reads as a building site, which it is.
- **The ground line is closed all round,** with flattening on and off.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Salmon tile, colour and relief | `salmon_panel` alone | One panel field with a level joint at its foot and an upright one at its left edge. The lowest field is stretched to the skirt |
| Trim sheet, colour and light | `cab_glass`, `shaft_glass` | The cab's ramp, the two lit storeys, plain glass, floor bands, the base building's panes, dark and with pale blinds, and its door |
| None | The other nine | One colour each; roofs, the fascia's two greys and the darkening at the ground are in vertex colour |

### The card picture

`scenery/KMRY/card.webp` is a still of the app from bearing 300, 70 m from the tower and 22 m up, looking along 120 degrees and 8.1 down, with a field of view of 50 degrees, at 15:00 without clouds. It is scaled from 1920 by 1080 to 640 by 360 and saved as lossy WebP at quality 85.

### Still open

- **OSM buildings on the slopes hang in the air with flattening on.** South of the tower the app lowers the ground and leaves some of them at their old height. They stand right with it off. That is the app's, not the model's.
- **The whip at u 2.85, v -2.3 is 0.32 m off its tip in the photo of 2020.** Of the others, eighteen fall within 0.15 m; the one at u -3.3, v -1.8 merges with its neighbour there. In v all are good to about 1 m.
- **The north windows of the base are lighter than aimed for.** With `#A9AFB4` they measure L\* 30 at noon, where the art review asked for 23 to 28. They are lighter than the wall at 22 and darker than their bars at 34.
- **The aerial mast's first pipe ends 0.17 m under its tip in the photo of 2020,** 4 pixels. The other two are within 1.5.
- **Single dots stay on the inner edge of the north-west corner bar** at 300 m and a 15 degree field of view. They change with the camera's place, and none is seen at 1 km.
- **The arms of the aerial mast fade before the corner glass:** thin grey bars on dark glass. The photo of 2020 shows them so too.
- **South and west sides, the lit storeys and the lamp's steadiness rest on old or missing photos,** as the brief's list says.
