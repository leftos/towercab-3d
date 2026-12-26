# Brief: corrections to the KDEN hotel and the glass roofs beside it

Issue TC3D-624 (Fix the end wall and glass roof of the KDEN Westin hotel). One pass over the two models that `scripts/scenery/kden/jeppesen_terminal.py` builds. Where a number here differs from the [terminal's brief](kden-jeppesen-terminal.md) or the [dossier](../dossiers/kden.md#jeppesen-terminal), this page wins. Everything it does not name stays as built.

- **Frame:** the terminal's. u is metres east of the middle line, v metres north, z metres above 1640.00 m. In Blender X = v and Y = -u. Both files keep their one place in the manifest.
- **Basis letters:** **L** is measured in the raw lidar of 9 May 2018 and 31 May 2020, **M** in a photo, **S** is an estimate settled here. L and M are measured; S is not, and is judged on the stills.
- **No hotel name and no logo.** The real south and north faces carry one. Leave it out.

## What is wrong

| Owner's point | Today | Really |
|---|---|---|
| End wall | One dull grey: L\* 20, C\* 1.5 in the close still. It borrows the long faces' image, whose bars vanish, and its reflection hides its own colour | Teal and near-black glass, L\* 19, C\* 9, behind a strong pale grid: 7 bays, 9 rows of windows, a dark row on top |
| Glass roof | One roof is drawn, and only 20 m of it stand clear of the hotel. South of it the satellite picture lies flat on the ground | **Two glass roofs.** The second, over the rail station, runs 59 m out from the wall and is missing altogether |

### The two glass roofs

| | Plaza roof | Station roof |
|---|---|---|
| OSM id | way/589135822 | way/348668325 |
| Runs | From under the south tent canopy, beneath the hotel, to its point at v -229.3 (L) | From the podium's south wall, v -213.5, to its point at v -272.4 (L) |
| Crown | 17.0 m in the north, 17.2 m in the south (L) | 5.73 m, level all the way (L) |
| Drawn today | Yes, in the **terminal's** file: `build_vault`, `build_vault_feet` and the `VAULT_` constants | No. No code draws it, and no still shows an OSM shape there |

**The plaza roof's shape is already right.** Its built point lies 0.5 m short of the lidar, its crown within 0.2 m. From the camera of the aerial of 3 September 2025 the installed model shows the same long sharp point as the photo. Both roofs are round in plan: the sharp point is what a curved front edge looks like from the side.

The three approval cameras stand south of the hotel, where that point comes towards the viewer and shrinks to a hump. From there the long point is the station roof's. Do not stretch the plaza roof to make one.

## Corrections

### 1. End walls, east and west alike

In the hotel's file: `build_hotel_ends`, with an image of its own in place of `draw_facade`'s. The wall's lean, corners and size stay.

- **Bays** (M, aerial of 3 September 2025; the photo of 28 July 2016 shows the same seven on the east end): 3.5, 3.0, 3.0, 2.2, 3.0, 3.0 and 3.5 m. Uprights at v -191.3, -194.3, -197.3, -199.5, -202.5 and -205.5. The raw readings lie within 0.3 m.
- **Rows:** nine of windows, each 1.94 m high, feet at 13.19 + 2.93 k for k 0 to 8, so that the lines meet the long faces' at the corner. Between them dark bands of 0.99 m.
- **Top:** no windows over 38.57 m. Dark glass to the roof, with one rail at 39.5 (M). Today a tenth row of windows stands there.
- **Known miss:** the real lowest row sits 0.8 m lower (M). It stays on the long faces' line.
- **Rails:** a level bar at the foot and the head of every window row, 0.15 m high (M, 0.14 to 0.17) and 0.15 m proud (S; the photo of 23 April 2016 shows their ends against the sky).
- **Uprights:** 0.10 m wide and 0.10 m proud, from 12.2 m to the roof. The real ones measure about 0.07 m (M); the rest is there so that they hold at 300 m.
- **Corner posts:** 0.4 m wide at the south edge, 0.2 m at the north, as proud as the uprights (S, from the photos of 2016 and 2025).
- All bars are closed shapes in `hotel_metal`. Draw the same bars in the image underneath, so that the grid outlives the geometry in the distance.
- **Teal in the windows** (M, west end): curtains and side walls behind the glass, in upright strips over the whole window height. Measured from the north edge they lie at 0 to 0.9 m, 7.0 to 8.4, 9.9 to 11.3, 12.8 to 13.7 and 20.2 to 21.2.
- Move each strip by up to 0.2 m from row to row. One window in five is teal from side to side (S). No blinds in `#6B6862` on this wall.

### 2. Station roof, new

In the **terminal's** file, beside the plaza roof, so that it shares its glass, lines, white edge and night light. Same way of building: a closed shell 0.25 m thick, cut to a curved plan.

**Height by distance from the middle line** (L, 5,485 returns, half of them within 0.04 m; both surveys agree within 0.02 m). It is the same all along v:

| u either way | 0 | 2 | 4 | 6 | 8 | 10 | 12 | 14 | 16 | 18 | 20 | 22 | 24 | 26 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| z | 5.73 | 5.62 | 5.42 | 5.08 | 4.58 | 3.93 | 3.11 | 2.12 | 0.94 | -0.42 | -1.97 | -3.99 | -6.54 | -9.07 |

**Outline in plan** (L, both sides alike within 1 m). A smooth curve with a round nose at the south, no corner:

| u either way | 0 | 4 | 8 | 12 | 16 | 20 | 22 | 24 | 27.2 |
|---|---|---|---|---|---|---|---|---|---|
| South edge, v | -272.4 | -271.9 | -270.5 | -268.2 | -264.4 | -259.0 | -255.4 | -251.3 | -239.0 |
| North edge, v | wall | wall | wall | wall | wall | -218.2 | -221.5 | -225.8 | -239.0 |

- **North end:** within u +-17 it runs into the podium's wall and ends at v -213.4, 0.1 m inside it. The north edge leaves the wall at u +-17 and passes +-18 at v -215.5 (L). Its crown between v -226.8 and the wall is inferred: the plaza roof hides it from the laser.
- **Widest place:** u +-27.2 at v -239, mean of lidar and OSM, good to 1 m. It lies below the app's ground.
- **Foot:** the app's ground lies near -7.6 m, so the glass meets it at about u +-24.5. Carry the shell down along its own curve to u +-27.2, then straight down to -16.5 m.
- **Supports:** none stand free. The photo from inside, 23 April 2016, shows a clear span with the edge beam running down to the ground on both sides.
- **Edge beam:** as in correction 3, all along the outline except at the wall.
- **Floor:** a level floor inside the outline at z -7.0, its front face running down to -16.5 m. It hides the satellite picture of this very roof. Use `road_deck`, with vertex colour 0.75 at the south edge falling to 0.55 at the wall (S).
- **Back wall:** a flat panel at v -213.6 in `coated_glass`, from the floor up to 0.2 m under the roof's curve, out to u +-24 (S; the photos of 2016 show glass there).
- **Left out:** the steel lattice under the glass, platforms, tracks, the flat platform shelter, wires, the glass wall's parts outside the roof.

### 3. Edge beam of both roofs

- **Depth:** 1.1 m, measured square to the glass, against 0.4 m today (M, aerial, good to 0.2 m). Width stays 0.5 m.
- **Colour:** `cap_paint` with a vertex colour that gives `#C3C5C6`. In the aerial the beam stands at L\* 75 beside tents at 89.
- On the plaza roof this is the only change. Its outline, curve, walls, posts and glass stay. Keep the deeper beam's faces 0.02 m or more off the faces of the two walls it stands on.

## Materials

| Material | File | Used for | Base colour | Roughness | Reflection |
|---|---|---|---|---|---|
| `hotel_end_glass`, new | Hotel | End walls | Image, tones in the build script | 0.15 | 0.35, tinted teal |
| `hotel_metal` | Hotel | Bars, as it is | `#B9BDBF` | 0.85 | 1 |
| `vault_glass` | Terminal | Station roof, as it is, bars along v every 3 m round the curve | `#647174` | 0.15 | 3 |
| `coated_glass`, `road_deck`, `cap_paint` | Terminal | As above | As they are | As they are | As they are |

All glass is `OPAQUE`. Every material is single-sided.

**Tones of the end wall.** The west end reads as shade in the close and card stills, so its colour is worked back from the shade, through the app's tone curve. These are starting values: the readings on screen decide.

| Tone | Image | Expected on screen, shade | Photo of 2025, sun |
|---|---|---|---|
| Dark bands and top row | `#16343A` | `#162226`, L\* 12 | `#081F27`, L\* 10 |
| Windows | `#2C5355` | `#1B3034`, L\* 19 | Between the two |
| Teal strips | `#4F7672` | `#284243`, L\* 26 | `#415F5E`, L\* 38, C\* 11 |
| Bars | `#B9BDBF` | L\* 44 | L\* 37, blurred with the glass |

- The reflection is weak and tinted: an untinted one greys the wall, and a teal held by the base colour alone glows at night. [The modelling notes](../kden.md) give the numbers as built.
- The teal strips and the windows are lighter than the look guide lets tinted glass be. They stand for curtains behind the pane, as its pale blinds do. Their C\* stays at the guide's 15 or less.
- In shade the real wall is nearly black: L\* 3 to 14 on the east end, 28 July 2016. The brief aims at its look in sun, which is what the owner asked for.

**Night:** the end walls keep their share of lit rooms (0.40), colour and strength, laid out on the new bays; the top row is dark. The station roof takes the plaza roof's 0.15 neutral. Both are estimates: the one night photo seen is black and white.

## OSM and clearances

- **Hide way/348668325** as well, in the **terminal's** `replaces`. Nothing of it shows in today's stills, but a later change of the app could draw it through the glass.
- The dossier and the terminal's brief list that id among those that stay drawn. This page overrules them.

| Between | Clearance |
|---|---|
| Station roof's crown and podium top (5.8) | 0.07 m lower, and in front of it, never in one plane |
| Station roof's crown and the underside of the plaza roof's beam at its point | 10.2 m |
| Plaza roof's beam and podium top, at u +-18.5 | About 2.0 m |
| Plaza roof and tent canopy at v -150 | 4 m or more, as measured today |
| Floor and the app's ground | At least 0.3 m over the highest ground under the roof. Measure that ground first: it was not read here. Raise the floor if need be |

## Must not change

- The hotel's outline, roof, long faces, their two images, ledges, columns and podium.
- The tents, kerbs, decks, plaza, wings and every image of the terminal. The owner has approved them: prove it triangle by triangle, as [the modelling guide](../README.md) says, with only the plaza roof's edge and the new parts differing.
- The manifest's positions and scales, and the approval cameras.

## Budget

| | Today | After, aim | Ceiling |
|---|---|---|---|
| Hotel, triangles | 2,672 | 4,000 | 5,000 |
| Hotel, file | 0.18 MB | 0.30 MB | 0.40 MB |
| Hotel, images | 2 | 4: colour and glow for the end wall, both ends sharing them | 1024 px a side |
| Terminal, triangles | 128,310 | 132,000 | 134,000 |
| Terminal, file | 4.18 MB | 4.35 MB | 4.61 MB, the script's own limit |
| Terminal, images and materials | As they are | No new one | |

The roof's cross section needs 24 steps, as the plaza roof has.

## Views to render

**In the app,** 1920 by 1080, local hour 13, no weather. The model's zero stands at 1621.56 m above the ellipsoid there.

| View | Latitude, longitude, height | Heading, pitch, view angle |
|---|---|---|
| Close | 39.8462394, -104.6777236, 1696.56 | 65.755, -8.735, 42 |
| Other side | 39.8449352, -104.6716629, 1666.56 | 327.298, -3.466, 45 |
| Card | 39.8455314, -104.6794849, 1716.56 | 48.15, -7.626, 49 |
| Night | The close camera at hour 21 | |

**In Blender,** the same three cameras. View angles are across the picture:

| View | Eye (X, Y, Z) | Yaw, pitch |
|---|---|---|
| Close | -350.0, 330.1, 75.0 | -65.2, -8.7 |
| Other side | -490.0, -189.9, 45.0 | 33.2, -3.5 |
| Card | -429.9, 480.1, 95.0 | -47.6, -7.6 |

Also `2_west_air` over the 2025 aerial, `24_vault_from_south`, `30_hotel_west`, and two new ones: the station roof from the south at eye height above the app's ground, and straight down on both roofs.

## How it is judged

1. **Close and card stills:** the end wall reads as teal glass behind a pale grid at first sight. Its median is L\* 15 to 25 and C\* 7 to 12, hue 190 to 235 degrees, against L\* 20 and C\* 1.5 today.
2. **Grid:** in the close still the rails stand at least 15 L\* over the dark bands beside them. Seven bays and nine window rows can be counted.
3. **At 1 km, camera moved 1 m:** the grid does not flicker or break into dashes. If it does, thin the geometry before the image.
4. **Close, card and other side:** a glass roof runs from the podium to a long point, and covers its own picture on the ground. No pale rim of that picture shows round it.
5. **Shape, measured in the GLB:** crown 5.73 at v -230 and -265; height within 0.10 m of the table; south point at v -272.4 within 0.25; half width within 0.6 m of the outline; edge beam 1.1 m deep.
6. **Over the 2025 aerial:** both points and both edge beams lie on the photo. The solved camera drifts there by about 18 px at the hotel, so line up the hotel's corners first.
7. **Glass of the two roofs:** within 5 L\* of each other on faces that look the same way.
8. **Noon:** nothing glows. **Night:** the end wall is no brighter than the long faces, and the station roof no brighter than the plaza roof.
9. **Ground line round the station roof:** no gap, no floating edge, no ground through the floor, with terrain flattening on and off.

The measured checks change to match: the terminal's southern bounding box to v -272.4, the plaza roof's beam, the hotel's images, materials and end walls, and new checks for the station roof.

## Sources

Links only; the photos are under their own licences and are not committed.

| Photo | Date | Shows |
|---|---|---|
| [Terminal and hotel from the air](https://commons.wikimedia.org/wiki/File:Aerial_view_of_Jeppesen_Terminal,_Denver_International_Airport_%282025%29.jpg) | 3 September 2025 | **West end wall in sun,** both glass roofs and their points |
| [Hotel from the south-east](https://commons.wikimedia.org/wiki/File:Westin_Hotel_DIA,_SE_view.jpg) | 28 July 2016 | **East end wall in shade:** the same bays and rows, corner post |
| [Hotel from the station](https://commons.wikimedia.org/wiki/File:Denver_Airport_Station,_view_of_Westin_hotel,_16-04-23.jpg) | 23 April 2016 | Station roof from below, the end wall's rails against the sky, glass wall under the podium |
| [Station from the hotel side](https://commons.wikimedia.org/wiki/File:Denver_Airport_RTD_Station,_from_Westin_Hotel.jpg) | 23 April 2016 | **Station roof from inside:** clear span, edge beam down to the ground |
| [Plaza roof from the plaza](https://commons.wikimedia.org/wiki/File:Westin_Hotel_plaza,_canopy,_16-04-23.jpg) | 23 April 2016 | Edge beam and its depth, lattice |
| [Train at the platform](https://commons.wikimedia.org/wiki/File:Denver_Airport_Station,_4028,_16-04-23.jpg) | 23 April 2016 | Station roof's edge against the podium |

Lidar: [CO_Eastern_B2_QL1_Central_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CO_Eastern_B2_QL1_Central_2018/ept.json) and [CO_DRCOG_2_2020](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CO_DRCOG_2_2020/ept.json).
