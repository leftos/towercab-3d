# KRNO modelling dossier

Reno-Tahoe International as it stands in December 2026: the control tower (2010), the Howard W. Cannon Terminal, Concourses B and C, and the Grand Sierra hotel tower north of the field. Issue TC3D-545 (Model KRNO scenery: control tower and key buildings).

## Read this first

- **The cab floor is at 175 ft, not 195.** 195 ft is the height of the whole tower. The airport's master plan calls it the cab floor, and the survey repeats that. The laser scans show the roof rim at 59.0 m, which is 194 ft.
- **The tower stands 3.9 m below the field elevation**, and the terminal 1.8 m below it. The manifest's camera height is **51.8 m** over the field elevation, worked out from the ground the app draws ([brief](../briefs/krno-tower.md#eye-height-and-manifest)).
- **The Grand Sierra tower is not a plain slab.** It is a cross: a long slab, 172 m, with two short wings, a raised core and three roof levels. White concrete piers stand between narrow strips of bronze glass.
- **OSM draws the hotel tower 15 m too far west**, traced from its leaning roof.
- **The terminal has a grey, glazed three-storey block facing the runways.** Ten large windows, 7.5 m wide each. It is what the controller sees of the terminal.
- **Both concourses stand at full length.** Building sites touch B along its south side and C along its north side. B is to be pulled down in May and June 2028, C in January and February 2029.
- **New Concourse A's frame hides much of B from the tower** in reality (I, from the live camera's frames). With A left out, by the owner's ruling, B's south wall is in plain view in the app.
- **The airport beacon stands on the control tower.** It flashes white and green in turn.

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **N** is read in a NAIP aerial photo, **M** is measured in a photo whose camera was solved, **F** is estimated from a photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar, 2017**: [USGS 3DEP NV Reno Carson QL1](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_NV_Reno_Carson_QL1_2017_LAS_2018/ept.json), flown on **22 October 2017** by its own time stamps, about 9 returns a square metre. The plans below come from it.
- **Lidar, 2023**: USGS 3DEP NV_USFSR4_D23, [tiles 2004_2082, 2005_2083 and 2005_2085](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/NV_USFSR4_D23/NV_USFSR4_3_D23/LAZ/), flown on **30 and 31 July and 11 September 2023**, 14 to 25 returns a square metre. It is not in the public point-cloud index the other dossiers use.
- **The two flights agree**: every roof of the terminal and concourses is 0.05 to 0.12 m higher in 2023, and so is the apron. Nothing but the new lift tower had changed. Edges are good to about 0.15 m.
- **The 2017 flight files real roofs as noise** (classes 7 and 18): the hotel's top and part of the baggage hall. A cut that drops those classes loses them.
- **Elevations** are NAVD88 metres, stated in the 2023 files and taken by 3DEP practice for 2017.
- **NAIP**, public domain, 0.6 m pixels: 11 June 2024 ([terminal and hotel](https://naipeuwest.blob.core.windows.net/naip/v002/nv/2024/nv_060cm_2024/39119/m_3911926_se_11_060_20240611.tif), [tower](https://naipeuwest.blob.core.windows.net/naip/v002/nv/2024/nv_060cm_2024/39119/m_3911934_ne_11_060_20240611.tif)).
- An older NAIP flight, [14 June 2022](https://naipeuwest.blob.core.windows.net/naip/v002/nv/2022/nv_060cm_2022/39119/m_3911926_se_11_060_20220614.tif), serves for colours, since white roofs are burnt out in 2024. No newer flight of Nevada is in the public store (read 26 December 2026).
- **OSM** was read on 26 December 2026.
- No Esri, Google or Bing picture and no construction drawing was used for any size.

### How the photos were measured

**A live camera on the Grand Sierra's roof watches the airport** ([stream](https://www.youtube.com/watch?v=fFl0qD108sk), by RNO Flights). Frames of **26 December 2026** are the newest view of the tower and both concourses. The stream can be wound back about 12 hours only, so those frames are gone from it by the next day. A [recording of 13 to 14 November 2026](https://www.youtube.com/watch?v=26wRW-uz9cQ) stays online.

| Photo | Used for | Misfit |
|---|---|---|
| Live camera, 26 December 2026, 08:51 (both concourses) and 12:41 (their roots) | camera's own place, walls of C, north side of B | 1 to 2 pixels, 0.2 m, in the first; up to 10 pixels, 0.3 m, in the second |
| Live camera, 26 December 2026, 08:36 and 09:15 | windows of C | heights read 0.7 m high, corrected on the roof edge; places along the wall within 0.5 m |
| Live camera, 26 December 2026, 11:21 (tower) | levels of the shaft and cab; the base's north side. The solved camera is 6 px left and 7.6 px low there: correct on the block's north-west corner | 1 to 5 pixels, up to 0.4 m across, heights 0.1 m |
| [Tower from the air](https://blcbuilders.com/wp-content/uploads/2023/10/airtrafic.jpg), by its builder, undated, new planting: about 2010 | cab glass, whips, south face, base windows | 1 to 5 pixels; heights read 0.35 m high, corrected |
| [Landing film, 8 September 2026](https://www.youtube.com/watch?v=KPo_3YFmkRw), at 620, 621, 622 and 623 s, and 596 s | terminal's east front, the four frames solved together with the lens's distortion; hotel's east side | 1 to 2 pixels at the terminal, 0.4 m; 1 to 5 pixels at the hotel, about 0.5 m |
| [Airport photo, October 2026](https://www.renoairport.com/wp-content/uploads/2026/10/MoreRNO-Concourse-A-Overall-10.26.jpg) | south wall of B, the low south block | 2 to 5 pixels, about 0.3 m |
| [Kerb from the car park, spring 2024](https://airportimprovement.com/wp/wp-content/uploads/2024/08/2024_07_Page_11_Image_0002.jpg) | eaves and brackets | under 1 pixel, but a small picture: 0.3 m |
| [North entrance at night, 7 May 2024](https://www.renoairport.com/wp-content/uploads/2024/06/N7A3907-1.jpg) | lift tower | 10 to 20 pixels of 6720, about 0.3 m |
| [Hotel from the south, 19 January 2010](https://commons.wikimedia.org/wiki/File:Grand_Sierra_Resort_exterior_1.jpg) | glass strips on the south side | 3 pixels in the middle, 40 at the ends: 0.5 m. The 2026 film shows the same walls |

The cameras are under "Silhouette check".

## Control tower

### Present state

- Newest view: the live camera, 26 December 2026. It agrees with both laser flights and with the builder's photo.
- In use since 2010 ([General Aviation News](https://generalaviationnews.com/2010/10/26/faa-dedicates-new-reno-tower)). No plan to replace it was found.

### Local frame

- **u** runs along bearing **89**, toward the base building, and **v** along 359. Zero is the shaft's axis. Zero height is the ground at the tower, **1341.78 m** elevation, level within 0.1 m all round.
- The base building gives the angle within 0.5 degrees. The cab roof alone fits anything from 87 to 89.

### Tower dimensions

Every level is a square with cut corners. "Half width" is from the axis to the middle of a side, "cut" is how much of each side the corner takes away.

| Part | Height | Half width | Cut | Basis |
|---|---|---|---|---|
| Whips, three tallest, tips | **63.7 m** | | | L |
| Beacon in the middle of the roof | up to 59.8 m | about 0.6 | | L |
| Cab roof rim | **59.0 m** | 5.55 | 2.6 | L |
| Cab roof deck inside the rim | 58.1 m | 4.8 | | L |
| Dark line under the rim, foot | 58.4 m | 5.5 | 2.5 | M |
| Upper brown band, foot, and glass head | **56.4 m** | 5.0 | 2.3 | M |
| Glass sill | **54.25 m** | 4.5 | 2 | M |
| White sloping shelf round the cab's foot | 53.6 to 54.1 m, outer edge | 5.6 | 1.5 | L |
| **Cab floor** | **53.3 m** (175 ft) | | | P |
| Walkway deck round the cab | **52.55 m** | from 5.6 to 6.5 | | L |
| Rim of the box, top of the middle brown band | **53.45 m** | **6.75** | 1.4 | L, M |
| Middle brown band, foot | 50.8 m | 6.3 | 1.3 | M |
| Tan box | 44.45 to 50.8 m | 6.25 | 1.3 | L, M |
| Lower brown band, flaring outward | 41.4 to 44.45 m | 4.95 to 6.25 | | M |
| **Shaft**, straight to the ground | 0 to 41.4 m | **4.95** | 1.2 | L, M |

- From bottom to top: tan shaft, brown flare, tan box, brown flare, walkway hidden behind the rim, white shelf, dark glass, brown flare, thin dark line, white rim.
- The glass leans out by about 13 degrees, and the band above goes on in the same slope.
- **The cab has eight sides**, four long and four short. Two panes to a long side and one to a short one, with dark posts: the outermost post first read on the south side is the next corner (D, brief).
- The shaft has fine level joints about every 6 to 7 m: at 36.7, 30.5, 23.9, 17.9 and 11.9 m on the south side (D, brief, 0.4 m). One upright joint runs down near the middle.

### Openings and fittings

| Part | Where | Basis |
|---|---|---|
| North side of the box: a flat dark slot | u -2.3 to -0.5, 46.2 to 46.75 m, with a small plate over it at 48 m. The slot itself is 1.05 m wide, u -2.2 to -1.1 (D, December 2026) | M |
| West side of the box: a square plate and a dark slot | v 0.4 to 4.2, 46.2 to 47.4 m. The slot is 1.18 m wide, v 1.1 to 2.3 (D, December 2026) | M |
| South side of the box: a tall slot, a flat slot | u -3.75 to -3.3 and -1.85 to -0.6, 46.4 to 47.4 m | M |
| South side of the box: a large louvre | u 1.7 to 3.5, 48.1 to 49.8 m | M |
| South-west corner of the box: two small slots | one over the other, about 47 and 49.5 m | F |
| South side of the shaft: two louvres, 1.2 m square | u 2 to 3.1 at 23.8 to 25 m; u 0.2 to 1.3 at 12.3 to 13.5 m | M |
| South side of the shaft: door over the link's roof | u -1.4 to -0.4, 6.3 to 8.1 m | M |
| West side: not seen above the box from near by | | UNCONFIRMED |

### Whips

| Place, u and v | Tip | Basis |
|---|---|---|
| -4.9, -2.5 | 63.7 m | L |
| 5.1, 3.1 | 63.6 m | L |
| -2.7, 5.2 | 63.7 m | L |
| 3, -4.8 | about 64.3 m, in the builder's photo only | M |

- Smaller fittings stand on the rim at -4.8, 3.7 (60.3 m) and at 1.8, -4.9 (59.9 m) (L).

### What the published heights mean

| Source | Figure | What it is |
|---|---|---|
| [FAA construction notice, December 2006](https://samdaily.us/archive/2006/12-December/07-Dec-2006/FBO-01190831.htm) | cab **175 ft above grade**, total height about **195 ft**: 53.3 and 59.4 m; cab 625 sq ft | the floor and the roof rim. The lidar has the rim at 59.0 m. An eight-sided room of half width 4.0 to 4.4 m has that area |
| [Master plan inventory, 2018](https://www.renoairport.com/wp-content/uploads/2022/08/RNO-MP-2018_Inventory-of-Existing-Conditions.pdf) | cab floor 195 ft above ground | **the total height, misread as the floor** (I) |
| General Aviation News | 195 ft | the total height |
| [Builder](https://blcbuilders.com/reno-air-traffic-control-tower/) | 200 ft | rounded |
| OSM | height 58 | about the cab roof deck |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), 22 December 2026 | **no record** within 150 m of the tower | the only "CTRL TWR" at this airport, 32-021328, is the old one across the field |

### Eye height

**Use 54.9 m above the tower's ground, 1396.6 m elevation.** The floor is published, so it is good to about 0.3 m.

- It is the floor and the 1.52 m the FAA uses for siting (the source is in the [KDEN dossier](kden.md)). The eye is 0.6 m above the sill and 1.5 m below the glass head.
- **For the manifest: `height` 51.8 m and `heightAboveGround` 54.9 m** (brief), since the app draws the ground 0.83 m higher than it is; 50.9 m would hold if it drew the real ground. The app adds that to its own field elevation, taken here as the surveyed 4414.9 ft or 1345.7 m ([AirNav](https://www.airnav.com/airport/KRNO)).
- **The ground the app draws at the tower has not been measured.** Measure it, with terrain flattening on and off, before the value is set.
- Put the eye on the shaft's axis.

### Base building

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main block | u 10.9 to 36.9, v -33.45 to 4.85 | parapet **7.4 m** | L |
| Its white roof | inside the parapet | 5.95 at the west and east edges, 6.4 m along the middle | L |
| Dark screen round the plant | u 11.5 to 32, v -12.3 to -0.7 | 7.0 to 8.75 m, clear of the roof and open at the top; open on the north side, u 20.4 to 23.6. The 7.3 m first given is the platform inside it | D |
| White ball in that opening | u 21.2, v -1.0, 1.4 m across | top 9.9 m | L, M |
| Plant inside it | four units, the largest 6 by 2.5 m | 8.7 to 9.1 m | L |
| Link, west part | u -2.3 to 0.8, from the shaft to v -13.7 | roof 6.2, parapet 7.4 m | L |
| Link, corner | u 0.8 to 3.9, v -13.7 to -7.75 | the same | L |
| Link, corridor | u 3.9 to 10.9, v -13.7 to -10.5 | roof 6.0, parapet 7.4 m | L |
| Entrance canopy on the west wall | u 7.2 to 11, v -26.4 to -21 | about 4 m | L |
| North wall | roll-up door u 33.0 to 35.0; louvres u 31.45 to 32.3 and 25.5 to 26.5 | door to 3.1 m; louvres 2.55 to 3.45 m | M |
| Eight windows on the south wall | glass 0.85 m wide and 1.40 m high in a frame about 1.25 m wide; frames start at u 12.9, 16.6, 19.55, 22.9, 25.8, 28.7, 31.5 and 34.4 | 0.95 to 2.8 m | M |
| Three windows on the link's south wall | the same size | | F |

- The walls have a thin dark brown band about 1.3 m under the top, `#3E362A` in December 2026 (M), and ribbed panels below it (F).

### Position

| Point | Value | Basis |
|---|---|---|
| Shaft axis at ground level: use this as the origin | **39.499343, -119.762855** | L, good to 0.15 m |
| `rotation` | 89 | L |
| Terrain model at the axis, [USGS point service](https://epqs.nationalmap.gov/v1/docs) | 1341.82 m | dated 3 August 2023 |

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/887026091 | building=yes, man_made=tower, tower:type=aircraft_control, height=58 | the rim of the box, not the shaft | centre 1.2 m to the west |
| way/887026092 | building=yes, building:levels=1, height=6 | base building and link | edges 1.0 to 1.5 m to the west |

- **Hide** both. Neither covers anything else.
- **Keep** way/1053351727 (a small shed 15 m north), 1053351729, 1053351737 and 1053351738 (car park shelters).

### Materials and colours

The live camera's sky was overcast, and white aircraft in it read `#EEF1F4`. The builder's photo has sun from the right.

| Part | 26 December 2026, dull | Builder's photo, sun | Build with (F) |
|---|---|---|---|
| Shaft and box | `#A19985` north, `#979387` west | `#B1A187`, `#42403B` in shade | warm tan `#B4A78F` |
| Brown bands | `#492B28` | `#472612` in glancing light, `#925D31` full | red-brown `#6E3F2A` |
| Glass | dark | `#181814` | clear glass, dark |
| Shelf and rim | white | white | `#EBEBE8` |
| Base building walls | `#958B7C`, parapet `#A59E8B` | `#908068` | tan `#A89A82` |
| Base roof | | `#F5F3ED` | `#EBEBE8` |

### At night

From 11 s of the recording of 14 November 2026, 05:01.

- **Airport beacon** in the middle of the cab roof, about 59.7 m: white and green flashes in turn, one every 2.5 s or so.
- **Two steady red lamps** close together right above it.
- The cab is dark. Two small white lamps burn at the cab's foot, facing north, at about 54.5 to 55 m, and the slot in the north side of the box glows.
- The shaft is not lit.

### What a controller would notice

1. Nothing of the tower itself but the glass posts. The shelf slopes away under the sill, and the rim is 0.8 m lower than the sill and 2.2 m outside it.
2. From the field, the two-step head: a tan box between two brown flares, wider than the cab.

## Terminal

### Present state

- **The east front** is in the landing film of 8 September 2026 and, from farther off, in one of [3 February 2026](https://www.youtube.com/watch?v=wKTlEvoXGeo). The north end of the airfield side is in the live frames of 26 December 2026.
- **The kerb side** is in the photos of spring 2024, after the ticketing hall was finished in April 2024 ([Airport Improvement](https://airportimprovement.com/article/ticketing-hall-expansion-adds-much-needed-space-reno-tahoe-int-l/)). No later photo of it was found.
- The new ticketing hall stands under the old roof and canopy. NAIP of 2022 and 2024 show the same canopy. Only the lift tower is new above the roofs, and the scan of 2023 has it.

### Local frame

- **u** runs along bearing **90.0**, toward the runways, and **v** along 0.0. Walls fit north within 0.2 degrees. The concourses share this frame.
- Zero is **39.505831, -119.775076**, 1274 m from the tower at bearing 304.4. `rotation` is 90. Zero height is the apron in front of the terminal, **1343.9 m** elevation.
- The kerb lies at 0.3 m. The apron falls toward the runways: -0.3 m along both concourses.

### Roofs

All L.

| Part | Plan, u and v | Height |
|---|---|---|
| **Baggage hall**, north, flat roof | u -39 to 6, v 52 to 152 | 8.2, parapet 8.75 m |
| Its sloping eaves, west and north | from u -45.5 to -39.5; from v 158.4 to 152 | from **5.9** at the edge up to 8.0 m |
| Eave on the east | from u 10.9 to 6.5, v 52 to 142 | from 4.8 to 6.4 m, then a wall up to 8.75 m |
| North-east corner, eave carried farther out | from u 12.3 to 5.8, v 142 to 158.4 | from 5.9 to 8.2 m |
| Sunken square in its roof | u -31 to -13, v 143 to 151 | 5.6 m |
| **Nine glass pyramids** in a row | middle u -17.5; v 56, 65, 74, 83, 92.5, 101.5, 111, 120 and 129 | 4.4 m square, tip **10.7 m** |
| **Ticketing hall**, south, flat roof | u -39 to -12, v -142 to -68; north of that u -39 to -31 | 8.2, parapet 8.8 m |
| Its sloping eaves, west and south | from u -45.1 to -40, v -145 to -5; from v -148.5 to -143, u -45.5 to -15.7 | from 5.9 or 6.1 to 8.0 m |
| **Kerb canopy**, one slope | u -55.0 to -45.1, v -145 to -10.5 | from **5.3** at the road to 7.05 m |
| Middle hall: ten square caps and a half one, 18.2 m each | see below | valleys 6.7, tops 9.9 m |
| Flat roof north of the middle hall | u -4 to 42, v 24 to 52 | 8.15 m |
| Flat roof south of it | u -13 to 42, v -51 to -13; u -13 to 6, v -69 to -51 | 8.0 to 8.6 m |
| Low south block | u -11.5 to 24, v -176 to -109; u -11.5 to 21, v -109 to -69; u 6 to 21, v -69 to -51 | **4.95**, edge 5.5 m |

- **The caps** have their tops at u -22, -4 and 14.6 in two rows, v 14 and -4; then at u -22, v -23, -41.3 and -59.5; and one at u -13, v 33. Half of another stands at u -13, v 51.3, cut by the baggage hall.
- **They are no plain pyramids.** Each quarter is a saddle: the height over the valley is 3.07 m times (1 - a/9.1) times (1 - b/9.1), a and b being the distances from the middle along u and v. That fits the lidar within 0.03 to 0.08 m, a pyramid only within 0.2 m.
- **A cool-grey collar**, 8 to 9 m high and about 4 m wide, runs round the foot of the grey block.
- **Two open courts** cut the flat roofs: u -3 to 14, v 23.5 to 32.5, with plant standing on the ground in it (5.1 m high), and u -3.5 to 3, v -48.5 to -26.5, planted with trees.
- Ducts and boxes stand on the low south block, up to 8.8 m: the long ones lie east to west at v -83, -93 and -111. They are pale blue-grey in the photo of October 2026.
- A group of units, 9.2 to 10.9 m high, stood on the ticketing hall's roof at u -27 to -14, v -137 to -130 (first scan). It is in NAIP 2022 and **gone in NAIP 2024**, where only a white duct is left farther north, at v -123 to -115. Leave it out.

### East block

The grey building between the concourses, in front of everything else.

| Part | Value | Basis |
|---|---|---|
| Front part, plan | u 42 to 51.5 at both ends, v **-46.3 to 51.8** | L |
| Its front steps out toward the middle | u 51.5 to v -24; 52.9 to v -14; **54.4** to v 23.5; 52.9 to v 33.5; 51.5 beyond | L |
| Back part | u 23.5 to 42, v -19 to 33 | L |
| Roof | falls to shallow gutters, 11.1 to 11.5 m | L |
| Edge | **12.1 m** all round | L |
| Two plant boxes, ribbed, cream | u 27.5 to 32.5 and 43 to 48, v -5.3 to 6.4 | tops 15.0 and 15.35 m, L |

- **The front has eleven piers and ten bays**, 9.2 to 9.7 m apart: columns at v **-41.9, -32.6, -23.4, -14.1, -5.0, 4.15, 13.3, 22.75, 32.45, 42.0 and 51.1** (M, within 0.3 m). The steps in plan fall on piers.
- **Ten windows**, one to a bay, 7.5 m wide, from **4.2 to 10.25 m** (M). Dark glass, with fine bars that no photo resolves. An earlier solve without the lens's distortion gave 7.1 m and 3.9 to 10.4 m.
- Below 2.9 m the building is open: a column under each pier, with a dark recess behind. Two bays have slanting braces, v -23.4 to -14.1 and 22.75 to 32.45, and the bay from 32.45 to 42.0 has a pale wall, full height from 38.2 and 1.3 m high south of that. Each braced bay has a post in its middle and a low pale wall.
- **Only the front part is grey.** The back part's walls are tan (live frame of 26 December 2026).
- South of the first pier the wall is plain for 4.3 m. The north and south ends are plain grey panels down to about 7 m and lower.

### Kerb side

| Part | Value | Basis |
|---|---|---|
| Edge of the eaves | dark ribbed fascia from **4.8 to 5.8 m**, its foot about 0.5 m inward | L edge, M foot |
| Pale concrete brackets on that edge | one every **9.14 m**; on the baggage hall at v 142.5, 133.4, 124.2 and so on down to 14.5, and at 151.7; on its north edge from u -38.6 to 5.9; none on the corners' tips; on the parapet of the ticketing hall at v -13.5 down to -141.5. The first solve of the photo had them up to 4 m too far north | L, checked in the photo within 0.5 m |
| The same brackets, smaller, on the parapet above | in line with them | M |
| Baggage hall wall | set back about 6 m, cream, stone up to 1 m, dark glass doors; one slanting beam under each bracket | F |
| Teal strip under the fascia | between the brackets, with signs: leave the signs out | F |
| Canopy of the ticketing hall | a thin dark roof on **stone columns**, about one every 9 m, 5 m before the glass: two tapered stone slabs with steel between them, to 4.5 m, a lamp on the north and the south face | F |
| Wall behind it | glass 4.3 m high (14 ft, P, [RS&H](https://www.rsandh.com/projects/reno-tahoe-international-airport-ticketing-hall/)), broken by stone blocks and four grey metal portals | F |

- **Lift tower** at the bridge's south side: u -48.3 to -44.9, v -6.7 to -3.5 at the top. Its roof is one slope, 12.5 m at the south-west and 12.0 m at the north-east (L).
- Its shaft is blue metal panels up to about 10.4 m, then a lit glass box under the roof. The plan above is the edge of the roof, which stands right over the shaft's faces. The west face widens downward toward the south and ends on a slanting concrete wall, 1.5 to 2.3 m high (M, within 0.5 m).
- A low link, u -48 to -44.7, top 3.9 m, joins it to the ticketing hall (L). It is a pane of frosted glass in a pale frame; south of v -9 the first stone block of the hall begins, 4.2 m high (F).

### Bridge to the garage

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Bridge over the road | u -87 to -54, v 2.1 to 8.9 | roof 10.05, edge **10.35 m**, underside 5.3 m, under the head 4.8 m | L, underside F, read in two solved photos |
| Head, splayed at 45 degrees | from there to u -49.5, v -4.7 to 14.2, and on to u -39 | the same | L |
| Lower part over the hall | u -39 to -31.5 | 9.4 m | L |
| Boxes on it | u -42 to -39, v 3 to 7.5 | 11.5 m | L |

- Cream walls with bands of glass, about 6.7 to 9.2 m (F). It stands on square cream columns, 0.6 m wide, with stone feet of 0.8 m.
- **The bridge ends at the garage**, which stays an OSM building. Build it up to u -87, where the garage's lift tower begins.
- It carries the words "HOWARD W. CANNON TERMINAL" on the south-west splay. The look guide allows a terminal's name as plain lettering.

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/1034982727 | aeroway=terminal, building=transportation, name "Howard W. Cannon Terminal", height=11 | halls, east block, both links to the concourses, the low south block; it stops at the bridge | 0.5 to 1.5 m to the east |
| way/1034982643 | aeroway=terminal, building=terrace, layer=1 | the bridge and its head | within 0.7 m |
| way/33452982 | parking=multi-storey, name "Reno Airport Parking" | the garage | |
| way/1034982687 | building=roof | a roof by the garage's north end | |

- **Hide** the first two. The terminal's outline includes the kerb canopy, so nothing is left out.
- **Keep** the garage and way/1034982687.
- The kerb canopy south of v -145, built between the NAIP photos of 2022 and 2024, is in no outline. It is 10 m wide, pale, and runs south past v -218. It is not part of the building: leave it out unless the owner wants it.
- **No building of this set is mapped but gone.**

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| East block, frame | `#E6ECED` sun, September 2026; `#7D8189` shade, December 2026 | cool light grey panel `#C3C5C6` |
| Grey against tan | equal in sun, September 2026; 1.13 to 1 dull, December 2026; 1.0 to 1 in shade, October 2026 | 1.15 to 1 |
| Its windows | `#263032`, September 2026 | dark, slightly green `#2B3138` |
| Other airfield walls and links | `#F3E6C1` low sun; `#7D7A75` dull | tan `#B3A793` |
| Plant boxes | `#EDE7D7` sun, `#969287` dull | cream `#CFC8B6` |
| Eaves, north part | `#888286`, spring 2024 | grey-brown metal `#8F8A84` |
| Baggage hall's eaves south of v 105 | `#999084`, spring 2024 | taupe metal `#988F80` |
| Ticketing hall's eaves | bluish grey and paler in NAIP 2024 | `#99999B` |
| Brackets | `#C4C1B4` | precast concrete |
| Glass pyramids | `#6D8693` | blue-green glass, dark frame |
| Flat roofs | at the white limit in NAIP 2024, L\* 91 to 94 in 2022 | `#EBEBE8` |
| Middle hall's hips | a little greyer and lilac, L\* 85 in 2022 | `#D9DAD8` |
| Kerb canopy, top | `#C4C1BB` in NAIP 2022, ribbed | `#BDB8AE` |
| Low south block | walls `#79766E` dull, roof pale grey | tan and `#C3C5C6` |
| Lift tower | `#00397B` under its lamps at night | deep blue `#1F4E86`, an accent |
| Ledge stone | `#A6A3AF` under white lamps, May 2024, as light as the tan wall | pale grey and tan `#A9A096`, columns darker |
| Ducts on the low south block | L\* 98 in NAIP 2024, 88 to 91 in 2022 | white `#C9CACA`; the boxes at their ends blue-grey |

- NAIP is not calibrated: compare tones inside one photo only.

### At night

- **Lift tower**: the glass box at the top changes colour: violet in May 2024, white in the architect's photo, blue in the magazine's of 2024. White lamps light the blue panels from above.
- **Kerb**: white downlights under the eaves between the brackets, warm lamps on the stone columns, bright halls behind the glass.
- **Bridge**: warm white light through its glass bands.
- **East block**: its front was not seen at night. UNCONFIRMED; the model has a weak neutral glow, by choice. Its north end is floodlit in the live frames of November 2026. The live camera of 14 November 2026 shows the sides of both concourses lit from the apron's masts and only a few windows glowing.

### What a controller would notice

1. The grey east block with its ten dark windows, 1.23 km off, seen 34 degrees from square on, 1.9 degrees under the horizon.
2. Low tan walls to both sides, with the pale roofs just visible above: the eye is 44 m above them.
3. The row of green pyramids on the north hall. The kerb side faces away and is never seen from the cab.

## Concourses B and C

### Present state

- **Both stand at full length on 26 December 2026**, with aircraft at B's north side and C's south side.
- **B's south side and C's north side have lost their jet bridges.** The doors that led to them are still there, high in the walls. Build them as shut doors.
- **Where the building site touches them**:
  - **B**: the frame of new Concourse A stands along the whole south side. Its last beam went up on 10 November 2026 ([airport](https://www.linkedin.com/posts/reno-tahoe-airport-authority_the-final-steel-beam-is-in-place-at-the-new-activity-7526067614155124736--HJX)). It meets the terminal at B's root, over the low south block. In December its deck and roof were on, partly wrapped in white sheet.
  - **C**: the apron along the north side is dug up behind red barriers, from its east end to its root. Nothing stands there yet.
  - **Covered ramps** on scaffolding, white and red, lead down from the east end of C to the north-east, and from B's end. They hide the last 8 m of C's north wall. They are temporary: leave them out.
- **Leave out** the new frame, barriers, ramps and jet bridges.

### Dimensions

Both use the terminal's frame.

| Part | Concourse B | Concourse C | Basis |
|---|---|---|---|
| Wide part, plan | u **77.45** to **206.75**, v -119.05 to -95.7 | u **68.9** to **207.3**, v 114.2 to 137.5 | L, cut again for the [brief](../briefs/krno-concourses.md) |
| Neck | u 42.6 to 77.45, v -111.7 to -102.9 | u 42.6 to 68.9, v 114.2 to 130.3 | L |
| Roof | a very flat ridge along the middle: 7.9 m, 7.6 at the edges | the same | L |
| Roof falls along the pier | 8.15 at the root to 7.35 m at the east end | 8.2 to 7.4 m | L |
| Parapet | 8.70 at the pier's west end, 7.98 m at the east end, 0.0056 a metre; neck 8.84 to 8.70 | 8.73 to 8.02 m, 0.0051 a metre | L |
| Ground | -0.3 m | -0.35 m | L |
| Link to the terminal | u 32 to 42.6, v -111.8 to -51 | u 32 to 42.6, v 52 to 130.1 | L |
| Link roof, parapet | 8.25, 8.8 m | the same | L |
| Plant box on the link | u 37 to 39, v -73 to -65, top 12.1 m | u 37 to 39, v 66.5 to 75, top 12.1 m | L |
| Stair box on the link's west side | u 29 to 32, v -97 to -90, 8.3 m | u 29 to 32, v 108.5 to 115.7, 8.3 m | L |

- Shallow bays, 2 to 3.4 m deep, stood where bridges met the walls: on B at u 185 to 193 (north) and u 198.6 to 206.5 (south), full height (L). The south one is under the site now (UNCONFIRMED).

### Walls

Two storeys: a smooth upper wall and a recessed-looking lower one, with a dark ledge between them, **5.2 m under the parapet**. Windows sit in flat strips on the upper floor only, 2.3 to 4.15 m under the parapet, doors 2.35 to 4.6 m: all of it falls toward the east with the roof.

**The places below were read again for the [brief](../briefs/krno-concourses.md),** with cameras tied to the lidar's bridges and boxes. The first ones lay up to 5 m too far west on C's north and B's south side, more toward the east end.

| Side | Windows, along u | Height | Basis |
|---|---|---|---|
| **C, north** | 97.2 to 105.3, 116.6 to 123.4, 133.3 to 141.5, 178.7 to 187.2 | T - 4.15 to T - 2.3, T being the parapet | M |
| C, north, doors | 1.4 m wide, at 91.2, 116.0, 145.9 and 194.0 | T - 4.6 to T - 2.35 | M, L |
| C, north, neck | pairs of slots 0.7 m wide at 59.4 and 60.75, 50.3 and 51.65, 41.2 and 42.5; one at 34.2 | 4.7 to 6.5 m | M |
| C, north, ground | openings 78.2 to 86.9, 90.4 to 96.2, 106.4 to 114.3, 120.6 to 123.6, 150.6 to 159.5, 169.0 to 178.0; 128.9 to 131.9 is a door with pale panels above T - 6.9, not an opening | up to 3.0 m in the west, 2.7 in the east | M |
| C, north | a shut brown panel at 195.6 to 196.6 | T - 4.7 to T - 2.5 | M |
| C, neck, ground | open passage right through, 42 to 50.6, with a flat canopy on both sides, top 3.25 m (L); the same canopies on B's neck | up to 3.3 m | M |
| **B, north** | 92 to 95.9 (its west end hidden by a bridge), 115.1 to 123.5 | as above | M |
| B, north, ground | wide opening 145.8 to 150.4; small windows 100 to 125.3 | up to 3.0 m | M |
| **B, south** | 96.9 to 105.3, 115.2 to 122.5, **148.4 to 151.1**, 161.1 to 163.4, 164.6 to 169.5, 188.6 to 197.0 | as above | M |
| B, south, doors | at **79.2**, 110.2, 137.8 and 177.7 | as above | M, L |
| B, south, ground | shaded niches at 96.8 to 105.0 and 125.3 to 131.4; small windows 107 to 120 and 152 to 196 | heads of the niches T - 5.4 and T - 5.5 | M |
| **C, east end**, v | 117.7 to 121.3, 130.4 to 136.4 | as above | M, film of September 2026, three frames |
| **B, east end**, v | -102.8 to -97.1; the rest is behind a bridge | as above | M, two frames |
| C, south | 100.2 to 104.8; plain from 126 to 152 and from 190 on; a gate box with a red-brown roof at 178.6 to 186.2 | as above | M, the same film; box L |

- **Each strip of windows has a dark frame** about 0.1 m wide and thin dark bars, one every 1.2 to 1.35 m, darker than the panes (M: 7, 5, 4 and 2 panes counted in the photo of October 2026 and a live frame).
- **Each door has a pale grey frame** about 0.25 m wide, about as light as the wall but not tan, a pale sill and a darker hood about 2.1 m wide at T - 2.2 to T - 2.0 (M: seven doors in three frames).
- Places are good to about 0.5 m and heights to 0.3 m. A crane hides B's south wall from u 130 to 136, but the wall shows through its lattice, without a window.
- **C's south side** is hidden by aircraft from u 105 to 126 and 152 to 190 in the film (UNCONFIRMED).

### Position

| Building | Middle of the wide part | From the tower | OSM |
|---|---|---|---|
| Concourse B | 39.504863, -119.773681 | 1115 m at bearing 303.4 | way/1034982725 |
| Concourse C | 39.506963, -119.773689 | 1259 m at bearing 312.2 | way/31733492 |

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/1034982725 | aeroway=terminal, name "Concourse B", height=8 | the pier up to the link | 1.3 m to the west |
| way/31733492 | aeroway=terminal, name "Concourse C", height=8 | the pier up to the link | 0.9 m to the west |

- **Hide** both. The two links belong to way/1034982727, so build them with the terminal.
- OSM's letters are today's. The new Concourse A replaces B, and the new Concourse B replaces C.

### Materials and colours

| Part | 26 December 2026, dull and wet | Build with (F) |
|---|---|---|
| Upper walls | `#8F8A84` C, `#928D87` B | tan `#B3A793`, as on the terminal's links |
| Lower walls | behind red mesh in every frame, so not read | the same, 4 L\* darker |
| Windows | `#050E11` | dark neutral glass |
| Doors | `#3F5359`; a fifth to a third of the wall's light | dark teal-grey |
| Door frames | L\* 48 to 58, neutral, beside a wall of 57 | pale grey |
| Roofs | `#A8A6B2`, pale lilac | `#D9DAD8`; the west half of B's is creamier, `#D9D0B6` |

- In sun the walls are far warmer: `#F3E6C1` in the film of September 2026.
- B's roof hatch at u 113 is red-brown like C's (NAIP 2022).
- **At night** a few windows glow warm white or pink, small lamps sit under the ledge, and the apron's masts light the walls (14 November 2026).

### What a controller would notice

1. Two long, low, pale-roofed bars on both sides of the grey block, 2 degrees under the horizon.
2. B lies nearer and is seen from its south-east. In the app its south wall is the most visible wall of the set, since the new frame that hides it is left out.

## Grand Sierra hotel tower

### Present state

- Newest views: the landing film of 8 September 2026, from the east, and one of 3 February 2026. Walls, roof levels and glass are those of 2010, and the 2017 and 2023 scans agree within 0.1 m.
- Opened in 1978, enlarged in 1981 ([Wikipedia](https://en.wikipedia.org/wiki/Grand_Sierra_Resort)). An arena is being built on the resort's land and is to open in 2028 ([iGaming Business](https://igamingbusiness.com/casino/property-development/gsr-arena-progress-october-2026/)). No plan touching the hotel tower was found.

### Local frame

- **u** runs along the slab toward the east at bearing **82.5**, and **v** along 352.5. Zero is **39.522728, -119.779500**, 2965 m from the tower at bearing 331.1. Zero height is the ground south and east of it, **1350.6 m** elevation.
- The ground is 5.5 m higher on the west side. North of the slab lies the casino's roof, at 15 to 18 m, and south-west of it a roof at 14.5 m.
- The coordinates below were cut at 82.3 degrees. The difference is 0.35 m at the far ends.

### Shape

All L. Heights are roof, then parapet.

| Part | Plan, u and v | Height |
|---|---|---|
| **Core** | u -24.5 to 3.9, v -11.8 to 12.2; its west side comes to a point at u **-28.9**, v 0 | 107.1, **108.1 m** |
| **East slab** | u 0 to 59.1, v -12 to 12 | 99.95, 101.15 m |
| **East end**, lower and narrower | u 59.1 to 99, v -9.6 to 11.8 | 93.1, 94.25 m |
| Room on the east end | u 59.1 to 68, v -3.75 to 6.1 | 100.0 m |
| Low spine on the east end | u 67 to 99.6, v -2.8 to 2.4 | 95.7 m |
| **West slab** | u -68 to -24, v -11.6 to 12.1 | 89.1, 90.2 m |
| **North wing** | u -20.8 to 0.4, v 12 to 44.5 | 100.0, 101.05 m |
| **South wing** | u -21 to 0.3, v -44.3 to -12 | 100.0, 101.05 m |

- **Four blank end walls** stand 2 m proud and higher than the roofs behind them:

| End | Plan | Top | Narrow lower part |
|---|---|---|---|
| East | u 98.5 to 100.7, v -11.4 to 13.4 | 95.2 m | v -9.2 to 12.15, as wide as the slab, below 79 m; cut from 81 (M) |
| West | u -71.1 to -68.0, v -13.3 to 14.0 | 92.9 m | head down to 77.4 m, cut to 75.6 (M, read again) |
| North | v 44.5 to 47, u -22.4 to 2.1 | 103.75 m | as the south one (I) |
| South | v -46.7 to -44.3, u -22.6 to 1.8 | 103.75 m | u -20.8 to 0.5, as wide as the wing, below 86.8 m, cut at 45 degrees up to 88.5 m (M) |

- **No bay window:** the cut under each head and the lowest 1.75 m of the head's side are faced in dark red bronze (M, January 2010). From afar that reads as a small bay.
- **The end walls are 2 m thick** in both photos of 2010 (M), 1.8 to 2.1 m. The lidar's tops above read 2.2 to 3.1 m wide, but its decks run on to u 99.1 and -68.7.
- **The east slab ends in a wall** 1.7 m thick, u 57.7 to 59.35, as high as its rims in both scans (L) and about 0.3 m proud of the south face (M).
- The core rises as a plain white box over the west slab, on an overhang (F).
- Masts on the core reach 111 m in the scan of 2023.
- **Published**: 376 ft above ground, 4805 ft above sea level, 114.6 and 1464.6 m, lit red ([obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), 32-000061, dated 2011). That is 5.9 m over the core's parapet: a mast, not seen in the scan of 2023.
- 26 storeys and 27 floors are both published. Floors repeat every **3.43 m** (L).

### Facades

White piers and narrow strips of bronze glass, all the way up. Strips are 2.55 m wide, with a pane of 1.95 and one of 1.48 m to a floor; the storey behind the white band is 0.77 m higher (M, read again on both photos of 2010 for the [brief](../briefs/krno-grand-sierra.md)).

| Face | Strips | Main glass | Upper row |
|---|---|---|---|
| South side, east slab | **12**, starting at u 5.2, then every **4.54 m**; the last ends at 57.7 | 9.5 to 87 m | 90 to 98 m |
| South side, east end | 8, starting at u 64.35, every 4.56 m, and one in the inner corner at 59.8 to 62.3 | 8.8 to 91.4 m | none |
| South side, west slab | 10: one at the end wall up to u -66.6, then starting at -64.2, every 4.65 m | 16.6 to 87.05 m | none |
| South wing, east side | 7: v **-44.6 to -41.0** (wide), then starting at -38.3, -33.7, -29.0, -24.3, -19.8 and -15.0 | 12.6 to 86.5 m | 89.5 to 97.7 m |
| North wing, east side | the same, mirrored: 17.5, 22.2, 27.1, 31.8, 36.5 and 41.0 to 45.3 (wide), and one hidden near 13 | 11.5 to 86.3 m | the same |

- All M, within 0.5 m. Each strip has a low pointed head. The bars between the panes are about 0.12 m wide and nearly black, and a dark line of about 0.10 m follows both slopes of each strip's point (M, photos of 2010 and the approach photo).
- **Between the main glass and the upper row** a white band 2.5 to 3 m high runs round the wings and the east slab.
- **The north side** of the slab and the west sides of the wings were seen in no photo as a whole: build them like their opposite sides (I, UNCONFIRMED). The south wing's west side has the same rhythm in the photo of 2010.
- Below the glass the walls are plain white down to the casino's roofs.

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/587088240 | building:part=hotel, building:levels=26, name "Grand Sierra Resort Hotel" | the tower only, the right shape and size | **15.3 m too far west** |
| way/31711600 | building=yes, amenity=casino, name "Grand Sierra Resort", no height | the whole resort, 65,000 sq m, with the tower's plan inside it | |

- **Hide** way/587088240 and **keep** way/31711600: the casino's roofs, the theatre and the cinema are in it and in no other outline.
- The real tower lies 81 percent inside the resort's outline. **The app does not draw the resort's outline,** neither with the tower shown nor hidden (D, December 2026), so hiding the tower brings nothing else up.
- Relation 8286327 (type=building) only ties the two together: way/31711600 as outline, way/587088240 as part. It has no shape of its own.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Piers and end walls | `#F7F4EB` sun, September 2026; `#DADCE1` shade, 2010 | white painted concrete `#E4E5E3` |
| Glass from afar | `#4B484D` in shade, September 2026 | bronze `#3A2E24` |
| Glass from near by | `#7F605B` to bright copper in low sun, 2010 | the same, with a copper tint in its reflection |
| Roofs | white in NAIP 2024 | `#EBEBE8` |

- **Leave out**: the round red "GSR" sign on each end wall, the diamond pattern of lamps under it, and the large screen on the west wall ([Reno Gazette-Journal, 2014](https://www.rgj.com/story/money/reno-rebirth/2014/07/08/lights-blink-renos-gsr/12369341/)).

### At night

- Coloured floodlights wash the white walls: orange in a [photo of March 2008](https://commons.wikimedia.org/wiki/File:EM_Grand_Sierra_Hotel_and_Casino_%282357197732%29.jpg), other colours by occasion in the report of 2014.
- **Red lamps in the photo of March 2008** (M): two on top of the east end wall, v -8.2 and 11.7, and one on the south wing's east parapet, v -19.9. None on the core.
- **How it is lit today is UNCONFIRMED.** No night photo from outside was found. On 14 November 2026 the antennas beside the live camera, on its south wing, stand in dull pink light.
- The obstacle file lists red lights.

### What a controller would notice

1. The only tall building north of the field, 2.97 km off at bearing 331. Its core stands 1.2 degrees above the horizon and it spans about 3 degrees.
2. It is seen from the south-south-east: the striped south sides of both slabs, the blank white end of the south wing in front of them, and the blank east end at a slant.
3. The stepped roof line: high core, a step down to the east.

## Planned works

| What | When | Source |
|---|---|---|
| New Concourse A, south of B | frame topped out on 10 November 2026; first gates January 2028, complete February 2029 | [airport](https://www.linkedin.com/posts/reno-tahoe-airport-authority_the-final-steel-beam-is-in-place-at-the-new-activity-7526067614155124736--HJX), [programme report, July 2026](https://www.renoairport.com/wp-content/uploads/2026/04/07-2026-Planning-Agenda_packet.pdf) |
| **Demolition of today's Concourse B** | **19 May to 26 June 2028** | programme report, July 2026 |
| New Concourse B, north of C | steel April to November 2027; first gates autumn 2028, complete July 2029 | the same |
| **Demolition of today's Concourse C** | **5 January to 14 February 2029** | the same |
| Police and airport headquarters, south of the terminal | completion summer 2027. The block in yellow board in the film of 8 September 2026 is taken to be it (I) | the survey's sources |
| Ground transportation centre, west of the terminal | 2028 | the survey's sources |
| Arena at the Grand Sierra | walls and foundations in September 2026; opening 2028 | [iGaming Business](https://igamingbusiness.com/casino/property-development/gsr-arena-progress-october-2026/) |

- The dates in the programme report are a working schedule of 1 June 2026, and the airport says they may move. A draft of March 2026 had B gone by 7 June 2028 and C by 20 February 2029.
- No planned change to the terminal building itself was found.

## Silhouette check

Longitude and latitude, elevation, focal length and image size in pixels. The picture centre is the optical centre. "Lean" is how far an upright line tips to the right in the picture.

| Photo | Camera | Elevation | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower, today**: live camera, 26 December 2026, 11:21 | 39.522203, -119.779739 | 1445.5 m | bearing 151.4, 1.8 down | 29854, 1920 x 1080 | 0 |
| **Tower, whole outline**: [builder's photo](https://blcbuilders.com/wp-content/uploads/2023/10/airtrafic.jpg) | 39.496799, -119.763510 | 1406.8 m | bearing 10.7, 6.3 down | 1810, 1200 x 767 | -1.6 |
| **Both concourses**: live camera, 08:51 | as the first | 1445.5 m | bearing 162.8, 2.7 down | 14338, 1920 x 1080 | 0 |
| **Roots of the concourses**: live camera, 12:41 | as the first | 1445.5 m | bearing 165.4, 2.9 down | 55539, 1920 x 1080 | 0 |
| **Terminal, east front**: [film](https://www.youtube.com/watch?v=KPo_3YFmkRw), at 621 s | 39.506083, -119.770342 | 1347.1 m | bearing 280.9, 9.65 down | 1225, 1920 x 1080, with distortion -0.0767, see the [brief](../briefs/krno-main-terminal.md#stills) | -2.2 |
| **Concourse B, south side**: [October 2026](https://www.renoairport.com/wp-content/uploads/2026/10/MoreRNO-Concourse-A-Overall-10.26.jpg) | 39.502920, -119.775505 | 1360.0 m | bearing 30.8, 0.3 up | 3318, 4032 x 3024 | 0.8 |
| **Terminal, kerb**: [spring 2024](https://airportimprovement.com/wp/wp-content/uploads/2024/08/2024_07_Page_11_Image_0002.jpg) | 39.506136, -119.776000 | 1354.0 m | bearing 25.2, 5.4 down | 805, 500 x 271 | 4.0 |
| **Hotel, east side**: [film](https://www.youtube.com/watch?v=KPo_3YFmkRw), at 596 s | 39.523572, -119.770943 | 1455.1 m | bearing 276.7, 11.5 down | 1235, 1920 x 1080 | 1.5 |
| **Hotel, south side**: [January 2010](https://commons.wikimedia.org/wiki/File:Grand_Sierra_Resort_exterior_1.jpg) | 39.520816, -119.780152 | 1352.1 m | bearing 16.7, 15.4 up | 4067, 3240 x 2592 | -1.3 |

- **Tower**: the builder's photo for the outline, since shaft and cab are seen whole. It is about 16 years old, and the live frames show nothing changed. In the live frames the picture's own caption hides the left half of the cab.
- **The live camera's frames of 26 December 2026 cannot be fetched again.** Copies lie in the worktree's scratch folder, `.tmp/dossier/vid/dvr/`, which is not kept. The [November recording](https://www.youtube.com/watch?v=26wRW-uz9cQ) shows the concourses from the same place at night, at 32800 s, and the tower at 34200 s. Its zoom differs, so solve it again from the place given.
- **Terminal, east front**: the film's camera is good to about 8 m along its line of sight, and the picture to 2 pixels.
- **Hotel**: its two cameras together. The film's frames shake a little, so take the frame at 596.0 s.

## Where sources disagree

| Point | Sources | Which wins |
|---|---|---|
| Cab floor | 175 ft (FAA notice of 2006), 195 ft (master plan, survey) | **175 ft**: the lidar has the whole tower at 194 ft |
| Tower height | 195 ft, 200 ft (builder), 58 m (OSM) | the lidar, 59.0 m to the rim |
| Hotel height | 376 ft (obstacle file); 108.1 m to the core's parapet (lidar), 355 ft | the lidar; the file means a mast |
| Hotel's shape | "a plain slab" (owner's list), "angled wings" (survey) | the lidar: a cross at right angles |
| Hotel's place | OSM, 15 m to the west | the lidar |
| Demolition of B and C | "by about 2029" (survey); dates in the programme report | the report |
| Lift tower | unknown to the survey; in NAIP 2024 and the lidar of 2023 | both |
| Concourse roofs | 8 m (OSM); 7.35 to 8.2 m, parapet to 8.4 (lidar) | the lidar |

## UNCONFIRMED

| Open point | Build meanwhile |
|---|---|
| Tower: ground the app draws, and so the manifest's camera height | measured for the brief: 1342.61 m with terrain flattening on, so 51.8 m |
| Tower: west side below the box, and the east side | plain, with the south side's joints |
| Tower: panes on the short sides of the cab | one pane each |
| Terminal: east block at night | dark glass with a weak warm glow, as its last proven state is not known |
| Terminal: the kerb side since May 2024 | as in the photos of spring 2024 |
| Terminal: places of the canopy's stone columns and the four portals | a column at every parapet bracket; three portals placed from photos, the fourth between them |
| Concourse C: south wall where aircraft hide it | one window strip at u 115.5 to 123.3, plain otherwise |
| Concourse B: the bay at u 198.6 to 206.5 | as in the lidar |
| Hotel: north side of the slab, west side of the north wing, west end wall | like the opposite sides |
| Hotel: lighting at night, red lamps | unlit walls, a few lit windows, three steady red lamps where the photo of 2008 has them |

- Read only as search extracts: the Reno Gazette-Journal's report on the hotel's lights and the General Aviation News page. No dimension rests on them alone.
- The lighting row for the hotel is a proposal. The look guide's rule, "the last proven state", would mean orange floodlights of 2008.

## References

Links only. The photos are under their owners' rights and are not committed.

| Link | Shows | Date |
|---|---|---|
| [USGS lidar NV Reno Carson QL1](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_NV_Reno_Carson_QL1_2017_LAS_2018/ept.json) | all buildings but the lift tower | 22 October 2017 |
| [USGS lidar NV_USFSR4_D23](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/NV_USFSR4_D23/NV_USFSR4_3_D23/LAZ/) | the same, the lift tower, the whips | 30 July to 11 September 2023 |
| NAIP aerial photos of 2024 ([terminal and hotel](https://naipeuwest.blob.core.windows.net/naip/v002/nv/2024/nv_060cm_2024/39119/m_3911926_se_11_060_20240611.tif), [tower](https://naipeuwest.blob.core.windows.net/naip/v002/nv/2024/nv_060cm_2024/39119/m_3911934_ne_11_060_20240611.tif)) and [2022](https://naipeuwest.blob.core.windows.net/naip/v002/nv/2022/nv_060cm_2022/39119/m_3911926_se_11_060_20220614.tif) | roofs, canopies, colours | 11 June 2024 and 14 June 2022 |
| [Live camera on the Grand Sierra](https://www.youtube.com/watch?v=fFl0qD108sk) | **newest view of the tower and both concourses** | 26 December 2026 |
| [Recording of the same camera](https://www.youtube.com/watch?v=26wRW-uz9cQ) | tower, beacon and concourses at night, C's site by day | 13 to 14 November 2026 |
| [Landing film](https://www.youtube.com/watch?v=KPo_3YFmkRw) | **terminal's east front, hotel from the east** | 8 September 2026 |
| [Landing film](https://www.youtube.com/watch?v=wKTlEvoXGeo) | the same from the runway; tower against the sky at 266 s | February 2026 |
| [Airport photo of the new Concourse A](https://www.renoairport.com/wp-content/uploads/2026/10/MoreRNO-Concourse-A-Overall-10.26.jpg) | B's south wall, low south block | October 2026 |
| [BLC Builders](https://blcbuilders.com/reno-air-traffic-control-tower/) | **tower and base building from the air** | about 2010 |
| [North entrance](https://www.renoairport.com/wp-content/uploads/2024/06/N7A3907-1.jpg) | bridge, lift tower, baggage hall's kerb | 7 May 2024, from the file |
| [RS&H](https://www.rsandh.com/projects/reno-tahoe-international-airport-ticketing-hall/) and [Airport Improvement](https://airportimprovement.com/article/ticketing-hall-expansion-adds-much-needed-space-reno-tahoe-int-l/) | ticketing hall, kerb canopy | 2024 |
| [Commons, exterior 1](https://commons.wikimedia.org/wiki/File:Grand_Sierra_Resort_exterior_1.jpg) and [exterior 2](https://commons.wikimedia.org/wiki/File:Grand_Sierra_Resort_exterior_2.jpg) | **hotel's facades up close** | January 2010 |
| [FAA construction notice](https://samdaily.us/archive/2006/12-December/07-Dec-2006/FBO-01190831.htm) | cab height, total height, base building | December 2006 |
| [Master plan inventory](https://www.renoairport.com/wp-content/uploads/2022/08/RNO-MP-2018_Inventory-of-Existing-Conditions.pdf) | beacon on the tower; the wrong cab floor | December 2018 |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) | hotel, old tower | 22 December 2026 |
| [AirNav KRNO](https://www.airnav.com/airport/KRNO) | field elevation | read 26 December 2026 |
| [Programme report](https://www.renoairport.com/wp-content/uploads/2026/04/07-2026-Planning-Agenda_packet.pdf) | dates of both demolitions | July 2026 |
| [From the Flight Deck: Reno](https://www.youtube.com/watch?v=fBoNrXT6cq8) | looked at; the buildings are too small to measure | July 2021 |
