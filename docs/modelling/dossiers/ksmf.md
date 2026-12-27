# KSMF modelling dossier

Sacramento International as it stands: the control tower with its base building (1967), Terminal B (2011) and Parking Garage 2 (opened November 2026). Issue TC3D-544 (Model KSMF scenery: control tower and key buildings).

The pedestrian walkway from Terminal B to Concourse B has its own chapter. It stands, but was not open when this was written.

## Read this first

- **The tower has five sides.** It is one of the FAA's standard towers by I. M. Pei. Shaft, catwalk, cab and roof are all regular pentagons, turned the same way.
- **The base building is sunk in an earth bank.** Only its north-west front is open. On the other sides the ground rises to the roof, about 3.5 m. The federal terrain model leaves the bank out, and so does the ground the app draws, so the tower model has to bring it.
- **The published cab eye level cannot be right.** The FAA gives 125 ft. The window sill is 1.4 m above that.
- **Terminal B's roof is not two arches.** Each wing is a row of strips, alternately high and low by 2.7 m, on both sides of a glass spine. A flat-roofed block and the train station stand behind them.
- **OSM draws the garage 43 m too short.** The whole south block, with the panel wall the tower sees, is missing from the outline.
- **The garage has three glass lift towers on the side facing Terminal B**, with sloping roofs above the top deck. The survey names none of them.
- **The walkway to Concourse B is mostly hidden from the cab.** Terminal B's roofs cover the connector and the southern bridge. The hub's curved roof and the northern bridge's far half show.

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **N** is read in a NAIP aerial photo, **A** is measured on another aerial (the garage only), **M** is measured in a photo whose camera was solved, **F** is estimated from a photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_NoCAL_Wildfires_B5a_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_CA_NoCAL_Wildfires_B5a_2018/ept.json). The name says 2018, but the points here were flown on **10 February 2019**, by their own time stamps. It holds about 4 returns a square metre and is the only public survey found for the airport.
- **The garage is newer than the lidar.** Every garage height is M, tied to the lidar through its neighbours.
- **The laser hardly saw the tower's walls**: about 200 returns on the shaft, and none on the cab glass.
- **Elevations** are in the lidar's own datum, NAVD88 by 3DEP practice.
- **Aerial photos of the tower, its base building and Terminal B**: the federal NAIP program, public domain, 0.6 m pixels, [26 June 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/38121/m_3812120_nw_10_060_20240626.tif) and [21 June 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/38121/m_3812120_nw_10_060_20220621.tif). Both lie within 0.5 m of the lidar on the ground.
- **Tall things lean in both.** In 2024 a point is drawn 0.46 m too far north for each metre of its height, in 2022 0.28 m too far west. Never read a position off a roof without taking that out.
- **OSM** ids, tags and geometry were read on 25 December 2026, for the walkway on 26 December.
- **For the walkway P also covers sizes read off the county's scaled construction drawings.** They show the design; where a photo of 2025 or 2026 shows the same part, the part is marked P, M.

### How the photos were measured

| Photo | Used for | Misfit |
|---|---|---|
| [P-4, garage corner and tower from the south-west, 23 October 2026](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-4.jpg) | cab levels, shaft, whips, garage; Terminal B's front, east half | 1.5 pixels, about 0.1 m at the tower |
| [P-74, garage from the south-south-east, 23 October 2026](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-74.jpg) | lift towers, east wall, ramp; Terminal B's west side | 5 pixels, 0.2 to 0.5 m |
| [P-1, garage south face, 23 October 2026](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-1.jpg) | south face, west ramp | 2 pixels, about 0.1 m |
| Tower from the north car park, figure 1-2 of the [FAA assessment](https://www.faa.gov/sites/faa.gov/files/SMF_Draft_ATCT_Supplemental_EA_03April2026_508.pdf), published April 2026 | second check of the cab, vents, base front | 1.5 pixels, about 0.05 m |
| [Terminal B at dusk](https://populous.com/uploads/2025/07/SMF_Populous_Fentress.jpg), undated, before the garage was built | glass front, louvres, night look | 2 pixels along the roof edges, more at their inner ends. The east half reads up to 1.5 m too far out |
| [Airport time-lapse](https://www.youtube.com/watch?v=L3j9kMLV0bc), last frames, by 16 April 2026 | walkway: hub, stair tower, southern bridge, piers | 1 pixel, heights within 0.25 m |
| [Hub and southern bridge from the south](https://www.onsiteobserver.com/construction-continues-at-sacramento-international-airport-as-major-projects-advance/), January 2026 | walkway piers | 2 to 3 pixels, about 1 m along the bridge |
| [Hub from the people mover](https://commons.wikimedia.org/wiki/File:TerminalB_Ped_Walkway.jpg), 15 October 2025 | height of the hub's lift tower | poor, 0.7 m |

The three garage photos carry their date in the file name only. Their cameras were solved together, with one focal length. The cameras are under "Silhouette check".

## Control tower

### Present state

- Newest views: photo P-4 of 23 October 2026 and the FAA figure of April 2026. Both agree with the lidar.
- In use since 1967. The FAA assessment recommends tower and base building as eligible for the National Register.
- **It is to go.** The FAA's plan is to take it out of service and demolish it with its base building once the new tower works. See "Planned works".

### Local frame

- **u** runs along the base building's front at bearing **46.0**, and **v** along 316.0, toward the car park. Zero is the shaft's axis. Zero height is the car park in front, **7.15 m** elevation.
- The pentagon's flat faces look along bearings **28, 100, 172, 244 and 316**, so one face is parallel to the front. Its corners lie at 64, 136, 208, 280 and 352. Shaft and roof rim give the same angle within 1 degree.

### Tower dimensions

"Half width" is the distance from the axis to the middle of a flat side. A side is 1.45 times as long, and a corner 1.24 times as far out.

| Part | Height | Half width | Basis |
|---|---|---|---|
| Whips on the roof, five seen, tips | 45.5 to 46.3 m | | M |
| Small five-sided box in the middle of the roof, top | 43.45 m | about 1 | L |
| Roof rim, top of the upper red band | **43.1 m** | 4.75 | L, M |
| Roof deck inside the rim | 42.75 m | | L |
| Glass head, foot of the upper red band | 41.8 m | 4.33 | M |
| Glass sill | **39.55 m** | 3.70 | M |
| Foot of the lower red band | 38.7 m | 3.55 | M |
| **Cab floor** | **38.7 m**, taken as the foot of that band | | I |
| Catwalk rail, top | 38.4 to 38.6 m | 5.2 | L, M |
| Catwalk deck, open steel grating | **37.35 m** | 5.1 | L, M |
| Shaft, top | 37.2 m | 3.15 | M |
| Shaft, where the flare begins | about 32.5 m | 2.95 | M |
| Shaft, from there down | | **2.9** | L 2.90, M 2.97 |
| Shaft, near the base roof | 7 m | 3.0 | M |

- The flare at the top is slight and curved: 0.2 m on each side over the last 5 m.
- The glass leans outward by about 15 degrees. The bands above and below follow the same slope.
- **Two panes to a side**, with one post in the middle and posts at the corners. The upper band has four panels to a side.
- Between the deck and the lower band, 1.35 m, there is a set-back wall, partly concrete coloured (F).
- **Level joints** run round the shaft every 2.6 m: at 36.3, 33.75, 31.1, 25.95, 23.4, 15.65, 13.05, 10.45 and 7.8 m, with those between not read. One upright joint runs down the middle of each side (M).
- **Four small vents** with hoods stand on the north-west side at 28.0, 22.9, 17.6 and 12.3 m (M).
- At least three more whips stand on the catwalk rail, tips at 39.3 to 40.6 m (M).

### What the published heights mean

| Source | Figure | What it is |
|---|---|---|
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), record 06-028026, code 1A | 152 ft above ground, 175 ft above sea level: 46.3 and 53.3 m | the tips of the whips: 46.3 m and 53.5 m elevation in the photo |
| [FAA assessment](https://www.faa.gov/sites/faa.gov/files/SMF_Draft_ATCT_Supplemental_EA_03April2026_508.pdf), April 2026, and the airport's master plan | "175 feet" above ground | **the sea-level figure, misread as height above ground** (I) |
| The same assessment | cab eye level 125 ft, 38.1 m | not the eye: the sill is at 39.55 m. Close to the cab floor (I) |
| [Airport release, 2023](https://flysmf.gov/articles/smf-receives-faa-funding-for-relocation-of-air-traffic-control-tower) (as given in the survey and a search extract) | 130 ft, 39.6 m | the window sill, if anything |
| The assessment | cab 350 sq ft, 32.5 sq m | a pentagon of half width 2.99 m, which fits inside the cab's foot |

**The lidar and the photos win.** They agree with the obstacle file and with each other.

### Eye height

**Use 40.2 m above the tower's ground, 47.35 m elevation.** It is good to about 0.5 m.

- It is the inferred floor and the 1.52 m the FAA uses for siting (the source is in the [KDEN dossier](kden.md)). The eye is then 0.65 m above the sill and 1.6 m below the glass head.
- With the floor at the published 125 ft the eye would be at 39.6 m, level with the sill, so the true value is not lower than that.
- **For the manifest: 39.0 m.** The app adds that to its own field elevation, 27 ft or 8.23 m, and stands the model on the ground it draws: 7.01 m at the axis with terrain flattening on and 6.79 m with it off, measured in the app on 25 December 2026. The eye is then 40.22 m or 40.44 m up in the model. The older 39.15 was worked out from the real ground, 7.15 m, and the published 26.9 ft ([AirNav](https://www.airnav.com/airport/KSMF)).
- The tower's ground lies 1.05 m below the field elevation.
- Put the eye on the shaft's axis.

### Base building and bank

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main roof | u -17.2 to 17.0, v -5.6 to 22.65 | a flat ridge: 3.67 m along u 0, 3.45 m from u 13 outward on both sides | L, N |
| Concrete roof beam along the front | u -16.1 to 16.1, front at v 22.8; its ends turn back to the raised blocks | from 2.25 (M) to **4.35 m** (L, and 4.2 to 4.4 M) | L, M |
| Handrail on that beam | the same, posts every 2.4 m | 4.7 m | M |
| Raised concrete blocks at both ends of the front | u -17.2 to -15.1 and 14.9 to 17.0, v 8.3 to 19.9 | 5.6 m | L |
| Recess under the beam, with glass between four concrete piers | back wall 1.4 to 2.4 m behind the beam's front; piers at u 6.85, 0.6, -5.7 and -12.0 | 2.3 m | M |
| Low box beside the shaft | u -1.3 to 0.7, v 3.6 to 7.5 | 5.6 m | L |
| Plant on the roof | u -15 to -9, v 2 to 6 | 5.2 m | L |
| Small box on the south corner of the roof | u -17.2 to -15.25, v -5.4 to -3.5 | 4.0 m | L |

- The shaft stands in the south-east part of the roof, 5.6 m from its edge.
- **The roof's back edge shows in the laser's brightness, not in its heights.** The earth behind it is only 0.1 m higher. The white roof ends at v -5.4 to -5.7 by brightness, and at -5.6 and -5.95 in the two NAIP photos, which lean different ways.
- **The other three sides are good to about 0.4 m.** The tolerance is 1 percent, 0.34 m along u and 0.28 m along v. The sources lie on both sides of the west and east figures: the lidar has the edges at -16.8 to -16.9 and 16.6, NAIP at -17.3 and at 17.1 to 17.3.
- At the front NAIP has the white's edge at 22.25 and 22.6. The laser's outermost returns on the beam itself reach 22.8 to 22.9, and they win.
- **The bank**: level with the roof at 3.4 to 3.6 m out to about 15 m from the axis on the east and 24 m on the west. To the south and south-east it falls gently from 12 m out, to 2.9 m at 18 m and 2 m at 24 m. It meets the car parks 26 m off in the south and 32 m off in the south-west.
- On the east it runs level into the wall of the flyover, which follows the line v = u - 27: 19 m off at bearing 90 and 27 m at bearing 46. A height table is in the [brief](../briefs/ksmf-tower.md).
- Outside stairs climb the bank beside both raised blocks (F).
- Bushes 1.5 to 2 m high stand on the bank. They are not part of the model.

### Position

| Point | Value | Basis |
|---|---|---|
| Shaft axis at ground level: use this as the origin | **38.690610, -121.590995** | L, good to 0.2 m |
| Bearing of the front, for `rotation` | 46.0 | L |
| Ground, car park side | 7.15 m | L |
| Terrain model at the axis, [USGS point service](https://epqs.nationalmap.gov/v1/docs) | 7.3 m, and 7.3 m on the bank too: **the bank is missing from it** | 2 November 2019 |
| Ground the app draws, at the axis | 7.01 m with terrain flattening on, 6.79 m with it off. Level within 0.05 m for 40 m round: **no bank there either** | measured in the app, 25 December 2026 |

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/940722021 | man_made=tower, no height | a five-sided outline of the tower | centre **8.9 m** west of the real axis: traced from a leaning roof |
| way/399084361 | building=yes, no height | base building only | edges within 1.5 m |

**Hide** both. Neither covers anything else. The app draws only the base building today; the tower's outline does not appear in a still from straight above.

### Materials and colours

Photo P-4 is close to neutral: sunlit white paint in it reads `#E8E9DB`, a little short of blue. The FAA figure has no white surface in plain sun, so use it for contrast only.

| Part | P-4, 23 October 2026 | FAA figure | Build with (F) |
|---|---|---|---|
| Shaft, cast concrete with board marks | `#BBA68C` sun, `#5E6467` shade | `#B4AB97` sun, `#585A58` shade | warm pale beige `#B8AA94` |
| Red bands | `#E29787` sun, `#5F4F4D` shade | `#8B5D56` sun, `#50312C` shade | faded brick red `#A8685C` |
| Glass | `#29363B`, `#37474F` | `#3A576C`, `#12273E` | dark, slightly green `#24302F` |
| Catwalk and rail | `#2F353E` | `#433D3E` | dark rusty brown `#3E3634` |
| Base building walls | | `#C1B59C` sun, dark streaks | the shaft's beige, stained |
| Base roof | | | white `#EBEBE8`, from NAIP |
| Cab roof and rim | rim in low sun `#E1D0C9`, the roof itself unseen | | `#BDB4A9`, from NAIP |
| Earth bank | `#7B5A3A` where red, `#5E5542` where dull | | see below |

- The paint of the red bands is worn and blotchy. In low sun they are the brightest thing on the tower.

**Colours read in NAIP.** Its colours are not calibrated, so each photo is scaled by the concrete tops of the raised blocks (`#A99E8D`) and the car park's asphalt (`#565352`, read beside the sunlit shaft in the FAA figure), with the deepest shadow as black. Good to about 6 L\* and 4 in a\* and b\*.

| Part | 2024 | 2022 | Taken |
|---|---|---|---|
| Base roof | at the photo's white limit, so at least L\* 78 | L\* 88 to 94, near the limit too, neutral | `#EBEBE8`, L\* 93 |
| Cab roof with rim | L\* 72 to 74, b\* 8 to 11 | L\* 74 to 77, b\* 10 to 11 | `#BDB4A9`, L\* 74, b\* 7 |
| Bare soil of the bank | L\* 53 to 58, b\* 15 to 20 | L\* 52 to 59, b\* 15 to 18 | read as `#978167`, but not built: see the [brief](../briefs/ksmf-tower.md) |

### At night

- The obstacle file lists the tower as lit red (code R). No night photo was found. Number, place and flash of the lamps are UNCONFIRMED.

### What a controller would notice

1. The slim five-sided shaft with hardly any flare, and a cab wider than the shaft in two faded red bands.
2. The dark catwalk ring, wider than the cab.
3. From inside, only the rail is near: its top is 1.0 m below the sill and 1.5 m outside it, so it hardly shows.

## Terminal B

Every figure here comes from the lidar, NAIP or a ground photo. Roof, walls and kerbs were measured again on them, and nothing rests on Esri's pictures any more. The [brief](../briefs/ksmf-terminal-b.md) has the full tables.

### Present state

- The roof is the same in the lidar of 2019 and in NAIP of 2022 and 2024. Its south-east end, the front's louvres, the west side's louvres and the west canopies show in the photos of 23 October 2026, unchanged.
- **New since the lidar**: the pedestrian walkway now meets the building's north side, west of the station. Neither NAIP photo has it. Its place and the joint are in [its own chapter](#walkway-to-concourse-b).
- Opened in October 2011 (search extract). Corgan with Fentress ([Building Design + Construction](https://www.bdcnetwork.com/home/news/55161184/long-span-steel-roof-framing-provides-airport-with-open-spaces-evokes-natural-wonders)).

### Local frame

- **u** runs across the building at bearing **90.7**, from the Garage 2 side to the Garage 1 side, and **v** along 0.7, away from the tower. Zero is the middle of the glass spine. Zero height is the south plaza, **8.25 m** elevation.
- The arched halls mirror each other about u 0 within 0.2 m. From the tower's cab the origin is 138 m off, the edge of the front roof 82 m and the foot of the glass 97 m.
- Origin: **38.691749, -121.591464**, 133 m from the tower at bearing 342. `rotation` is 90.7.
- Ground: the streets on both sides lie 0.4 m lower than the plaza.

### Arched halls

All L. Each arch is a true circle arc over the width of one wing; every strip fits one within 0.04 m.

| Strip, south to north | v | Kind |
|---|---|---|
| Slatted sun roof beyond the glass | -47.5 to -39.4 | low, 0.1 m lower than the others |
| 1 | -39.4 to -30.5 | low |
| 2 | -31.2 to -10.6 | **high** |
| 3 | -10.6 to 2.9 | low |
| 4 | 2.9 to 23.4 | **high** |
| 5 | 23.4 to 40.9 | low |

| Arch | Outer edge | Top | Inner edge at the spine | Radius |
|---|---|---|---|---|
| High | u 53.1, height 22.25 | u 25.6, height **26.55** | u 10 to 11, height 25.3 | 93.3 m |
| Low | u 52.6, height 19.35 | u 23.9, height **23.9** | u 10 to 11, height 22.9 | 93.8 m |

- The numbers are for the east wing. The west wing is the same with u negative.
- The high strips overhang the low ones on both sides. The step between them, 2.7 m, holds an edge band 1.1 m deep and a strip of windows 1.6 m high, with a post every 3.08 m (M). The laser saw the low roofs for 0.5 to 0.8 m under the overhang; how far back the windows stand is not known.
- **Outside |u| 49** every strip lies 0.1 m lower than its arc, along a dark line that both NAIP photos show.
- **Glass spine**: u -9.35 to 9.3, v -39.8 to 40.1. Its top is an arc of radius 43.8 m: 27.15 m at the edges and **28.25 m** in the middle. Nothing else on the building is higher.
- **The spine's grid**: bars every 1.54 m across and 1.45 m along, every second one along stronger (N, both years).
- **The sun roof's edge band is 1.2 m deep** (M, two photos: 1.1 to 1.33), and its rim stands 0.4 m over the panels inside (L). Inside, it is a fine grating on ribs: 17 of 100 laser points went through. Its inner ends are straight at |u| 6.0 (L). All eaves slope in under their tip, by about 1.5 m (M).

### Glass front

From the solved dusk photo (M) and the lidar.

| Part | Value |
|---|---|
| Glass plane | v **-39.6** (L); the louvres stand in front of it, out to -40.57 |
| West front | u -46.2 to -5.65; the outer edge is upright to 6.7 m, then leans out by 9.5 degrees to -48.4 at 19.8 m |
| East front | the mirror image |
| Round columns beside the spine | u -5.65 and 5.65, 0.6 m across |
| Upright posts | every 3.08 m, \|u\| 7.7 to 44.7; both photos agree within 0.1 m |
| Solid grey band, the edge of the departures floor | 4.8 to 6.7 m |
| Louvres on the wings | 11 slanted blades, 0.92 m apart, lower edges at 9.2 to 18.4 m, each 0.62 m high, \|u\| 7.7 to 44.7 (L, M) |
| Louvres on the spine | **22** blades, **0.92 m** apart, lower edges at 7.4 to 26.7 m, u -4.6 to 4.6 (L, M) |

- The corner strip outside the louvres, 1.5 m wide at the foot, is bare glass.
- The west wall leans outward with that edge and carries the same louvres above the canopies, lower edges at 12.0 to 18.4 m (L, M). The east wall shows in no photo.

### Behind the arches

All L.

| Part | Plan, u and v | Height |
|---|---|---|
| Low link roof, with a low hump in the middle | \|u\| to **45.1**, v 40 to 48.3 | 18.85 m, hump 19.1 m |
| Ledges beside it | \|u\| 45.1 to 47.8, v 41.5 to 47.8 | 10.5 m |
| Flat-roofed block, walls | u -51.1 to 51.1, v 49 to 66 | |
| Its roof deck, with a raised shelf along the edges | | 23.5 m, shelf 24.1 m |
| Lines of bars in its north wall: glass, by the look of them (I) | \|u\| 14.5 to 50, v 66 | 6.7, 8.0, 9.8, 11.7, 14.4 and 16.2 m |
| Window band under the rim, west and east | | 19.2 to 22.9 m |
| Its raised rim, a thin frame standing out past the walls | u -53.1 to 53.1, v 46.9 to 67.2 | **25.55 m** |
| Dish on that roof | u -15 to -11.5, v 56.5 to 60 | up to 27.4 m |
| Train station, roof; its walls at \|u\| 13.1 | u -14.1 to 14.1, v 66 to 102.6 | 23.1 m |
| Glass in its east wall (N 2022) | v 76.4 to 101 | 13.8 to 19.9 m |
| Dock roofs in the north-east | u 13.2 to 51.2, v 66 to 77.1 | 5.05 and 4.75 m |

### Kerbs and canopies

All L; both sides alike.

| Part | Plan | Height |
|---|---|---|
| Departures road deck, wide part | from the building out to u 72.4, v -65.0 to 74.5 | road 6.47 m inside to 6.25 outside, footway 6.7 m, walls 7.4 to 7.5 m |
| Upper canopies, V-shaped with a valley | u 47.3 to 59.0, valley at 52.8, v -55.6 to **48.0** with a gap at the footbridges, v 31 to 37.8 | tips 11.8 to 11.85, valley 10.9 m |
| Lower canopies over the outer kerb | u 72.4 to 78.6, v -38.4 to 55.6 | 5.55 m outside, 5.0 m inside |
| Footbridges to the garages | v 31.35 to 37.7, west to u -99, east to u 117 | roof 17.6 m at the terminal, 17.2 m at the east end, floor 13.3 m |
| Stair tower at the east bridge's end | u 118.1 to 125.8, v 25.6 to 47.1 | 20.1 m |

- The road deck falls south of v -60: 5.7 m at v -105.
- **The model brings the departures deck** over v -65 to 74.5. The canopies stand on it, and OSM has it only as a road.

### Published figures

- Roof girders span 120 ft, 36.6 m (P, Building Design + Construction). The wings are 43 m wide between spine and edge, which fits.
- No published height was found.

### Position in OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/133659980 | building=yes, aeroway=terminal, building:levels=3 | halls, flat-roofed block and station | sides within 0.3 m of the roof edge; it stops at the glass, 8 m short of the slatted roof; station arm 1 to 2.5 m off |
| way/1342362528 | building=yes, amenity=shelter, layer=1 | the lower canopy on the east kerb | within 1 m |

- **Hide** both. Nothing else is inside them.
- The west canopies, both upper canopies and the footbridges are not mapped as buildings. The model must bring the canopies.
- way/1342362529 (man_made=bridge) and way/133876450 are the east footbridge, and way/190865370 the west one. None is a building.

### Materials and colours

| Part | Measured | What it is |
|---|---|---|
| Arched roofs, from above | NAIP 2024: neutral, 0.80 of the white flat roof beside them; 2022: 0.4 to 0.6 of it, bluish | pale satin metal, build with `#C3C5C6`; its seams are not resolved |
| Flat roofs | near NAIP's white limit in both years | white, `#EBEBE8` as on the tower's base roof |
| Spine from above | NAIP 2024, not calibrated: `#7F918E`, grid and sky included | green-grey glass in a pale grid |
| Roof edge in sun | `#E7E3D7`, 23 October 2026 | white-painted metal |
| Louvres in sun | `#B5B0A2` and `#B7B4A4`, 23 October 2026 | pale warm grey metal |
| Front glass by day | `#768585`, 23 October 2026 | grey-green, sky and hall in it |
| Under the overhang | `#3B4048`, 23 October 2026 | in shade |
| Departures deck, wall in sun | `#C2BDB2`, 23 October 2026 | concrete |

### At night

From the dusk photo. It has a strong violet cast: its sky reads `#DBD8F6` and the white roof edge `#AB92AA`.

- The halls glow warm from inside, most of all at the two passenger floors. The wood ceiling under the arches is lit from below.
- The undersides of the road deck and the upper canopies are the brightest surfaces, warm white (`#D9AE78` and `#D8C1A1`).
- The louvres stay as dark lines across the glow. The outside of the roof is not lit.
- No obstacle record exists for the building, and no obstruction light was seen.

### What a controller would notice

1. It fills the view to the north, from 75 to 233 m off, and **the controller looks down on it**. The spine's top is 11 m below the eye.
2. The rows of white arches with dark gaps between them, and the dark glass spine down the middle, matter more than the glass front.
3. The slatted roof edge on the near side, 9 to 14 degrees below the horizon, hides the glass above about 21 m. All the louvres show.
4. The big red rabbit in the hall, "Leap", and the other works inside are art. Leave them out.

## Parking Garage 2

### Present state

- Opened on 19 November 2026 ([KCRA](https://www.kcra.com/article/new-sacramento-international-airport-parking-garage-higher-parking-rates-this-week/74453901), date as given in the survey; [Parsons](https://www.parsons.com/2026/11/advancing-smforward-a-major-milestone-at-sacramento-international-airport/), 24 November 2026, reports the opening). The newest views are three contractor photos of 23 October 2026, when frame, panels and lift towers were nearly done.
- The January 2026 aerial shows the south block as bare columns and no lift towers. Do not copy its roof.
- **An older lift tower with the footbridge stays** at the north-east corner, inside the garage's outline.

### Local frame

- **u** runs along bearing **90.7** and **v** along 0.7, the same directions as Terminal B. Zero is the middle of the outline. Zero height is the garage's ground, **7.8 m** elevation.
- Origin: **38.690907, -121.593409**, 213 m from the tower at bearing 279. `rotation` is 90.7.
- To change to Terminal B's frame, take 168.0 from u, 95.6 from v and 0.45 m from the height.

### Outline

| Edge | Where | Basis |
|---|---|---|
| East wall | u 69.1, v -78.7 to 132 | M |
| West wall | u -69, v about -80 to 55 | A |
| North wall | v 132, u 6 to 69 | P length, A within 1.5 m |
| Cut north-west corner | a straight wall from 6, 132 to -69, 55 | A |
| South block, south face | v **-132.6**, u -35.8 to 40.7 | M |
| South block, east side | u 40.7, from the south face to the ramp | M |
| East ramp, round | centre 57.0, -101.5, outer radius **14.6** | M |
| West ramp, round | centre -53.3, -101.5, outer radius 14.6 | M |
| Open eye of each ramp | radius about 5.7 | A |

- **Published size**: 453 by 868 ft ([Otto](https://www.ottoconstruction.com/project/smf-terminal-b-parking-garage/)), 138.1 by 264.6 m. Measured: 138 by 266 m. The north wall is the weak one: the leaning aerial puts it at v 133.4, and the table takes 132 from the published length.
- The ramps stand in the notches at the two south corners, outside the walls. The south block runs on 16 m past them.

### Levels

| Level | Height of the deck | Basis |
|---|---|---|
| 1 | 0 | |
| 2 to 6 | 3.45, 6.9, 10.3, 13.75 and **17.2 m** | M; the same as the landings of the old lift tower in the lidar |
| Top of walls and panels | **18.45 m** | M |
| Light poles on the top deck, tips | about 25 m | M, within 1 m |

- Floors are 3.43 m apart. Panel joints in the photos fall on the floor levels within 0.15 m.
- Columns stand 5.8 m apart along the south face, with rows 17.2 m apart (A, M).
- The frame is square openings between flat beams and columns, painted white. It is in view on the east side of the south block and at the ramps.

### Ramps

- Each is a continuous spiral that climbs one floor, 3.43 m, a turn. The two are mirror images: seen from above, the east one climbs anticlockwise and the west one clockwise.
- The outer beam is about 1.2 m deep, with a dark rail of three bars above it. At the south point of each ramp its top is at 16.8, 13.35, 9.95 and 6.5 m.
- Few columns: they stand 40 to 45 degrees apart on the outer ring.

### Panel walls

- **South face**: four rows of flat perforated panels from 3.4 to 18.45 m, over a concrete base with dark openings. The panels are 3 ft wide and 11 ft high (0.91 by 3.35 m; P [Cornell](https://aap.cornell.edu/news/stories/sacramento-international-airport-commissions-art-chair-paul-ramirez-jonas-to-create-permanent-public-installation/), read as a search extract), and the photo agrees.
- **East wall**: the same height, down to about 2.4 m, over a tan base. In raking light it looks finely ribbed.
- **Which sides**: panels cover three sides ([Airport Improvement](https://airportimprovement.com/article/sacramento-international-airport-announces-new-public-artwork-for-parking-garage/)). The photos show the south and east faces. The third is probably the north (I, from the [contractor's rendering](https://www.ottoconstruction.com/wp-content/uploads/2024/04/v05-scaled.jpg)). UNCONFIRMED.
- The panels carry a named artwork, "The Trip Around the Block is the Trip Around the World" by Paul Ramírez Jonas. **Use a plain perforated pattern**, not its pictures or words.

### Lift towers on the east wall

Three alike, their south sides at v **-38.3, 19.8 and 77.9**. The first two are measured; the third is placed at the same step of 58.1 m, and its roof fits (M).

| Part of one tower | Value | Basis |
|---|---|---|
| Plan at the ground | u 69.3 to 73.9, about 13 m long in v | M, length F |
| Outer glass face | upright to 10.4 m, then leans out to u 75.7 at 20 m | M |
| Roof | a slab 0.5 m thick from u 64 to 78.4, curved a little, falling outward | M |
| Roof, west and east end | top 22.75 m; underside 19.65 m | M |
| Room on the top deck | glass, u 65.9 to 69, under the high end of the roof | M |
| Grey solid panels on the south side | u 69.3 to 72.4, from 3.3 to 18.35 m, two wide, joints at each floor | M |

- The third tower has a plain concrete shaft, about 4.5 m wide, standing up through its roof to about 22.5 m (F).

### Old lift tower and footbridge

- Two boxes, all L: u 59.5 to 68.6, v 113.9 to 133.6, top 22.9 m; and u 59.5 to 67.6, v 105.6 to 113.9, top 21.65 m.
- The footbridge to Terminal B leaves it at v 127 to 133.3, roof 18.0 m.

### Top deck

- Grey concrete with white stall lines. White column stubs about 1.1 m high stand in rows, every fourth or so yellow.
- **Three long white parapets** run east to west beside narrow open slots, at v about -39, 20 and 78, from u -18 to 46 (M, within 3 m).
- A white box about 4 by 4 m stands near the head of the east ramp, at 46, -80 (F).

### Neighbours that came with it

None is in OSM. Bring them or leave them out as one decision.

| Part | Where | Basis |
|---|---|---|
| Parking office, flat roof, beige | south of the south block, its south-west corner at 5, -164 | roof 5.7 m, M; its east end not seen |
| West toll canopy, white and grey, orange end | v about -166, u -59 to -15 | top 4.9 m, M |
| East toll canopy, the same | u 60 to 82, v -179 to -171 | M |

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/1586661031 | building=yes, parking=multi-storey, no height | the garage without its south block and most of the ramps, and the old lift tower | **43 m short in the south**; its north edge follows a leaning roof, 6 m too far north |

- **Hide** it. The old lift tower goes with it, so the model must bring that tower, and the west footbridge.
- node/11237517173 is only the name label.

### Materials and colours

In P-74 white paint in shade reads `#B3B8BB`, close to neutral.

| Part | Measured, 23 October 2026 | Build with (F) |
|---|---|---|
| Frame and ramps, white paint | `#E8E9DB` sun (P-4), `#A8B0B7` shade (P-74) | white `#E6E7E3` |
| Panels, south face | `#BCBCB7` (P-1), `#C7C9BD` (P-4) | pale grey, half transparent look over a darker frame |
| Panels, east wall | `#CACAC4` | the same |
| Concrete base, south | `#979085`; its openings `#4C4636` | |
| Tan base, east | `#967C58` | |
| Lift tower solid panels | `#B1B1AD` | mid grey metal |
| Lift tower roof edge | `#9BA4AE` | blue-grey metal |
| Lift tower glass | `#5E706C` | green-grey glass, stairs showing behind |
| Top deck | `#666562`, wet in places | grey concrete |
| Yellow stubs | `#CAAB2A` | |
| Toll canopy ends | `#ED5E19` | orange |

### At night

- Lights inside the garage shine through the panels (read as a search extract from the artist's university). No night photo was found.
- The lift towers will glow: the [contractor's rendering](https://www.ottoconstruction.com/wp-content/uploads/2024/04/v04-scaled.jpg) shows it, but that is not a photo. UNCONFIRMED.
- It has no obstacle record, and no obstruction light was seen on its poles.

### What a controller would notice

1. It takes up the whole west side, from bearing 240 to 320, 140 to 290 m off. The top deck is 22 m below the eye, so the controller sees **all of the deck**: pole rows, stubs, stall lines, parapets.
2. The long pale east wall with the three glass towers and their sloping roofs, which are the only parts that break its line.
3. The east spiral ramp at the near left corner, seen from above into its open eye.
4. The south face is seen at a slant only. Its pattern matters little from the cab.

## Walkway to Concourse B

Two enclosed bridges that meet in a tall glass hub: from the third floor of Terminal B, down one floor inside the hub, to the second floor of Concourse B. The people-mover track runs beside it on the east.

### Present state

- **Standing, closed outside, not open.** It was 85 % complete in late October 2026, and opening has moved to early 2027 ([Sacramento Bee](https://www.sacbee.com/news/local/transportation/article317739105.html), [airport](https://flysmf.gov/smforward)). The steel was topped out in July 2025.
- **Newest view: photo P-74, 23 October 2026.** At its upper edge it shows the hub's roof and south-west side and the southern bridge, with their panels on. Next are a [news film](https://www.youtube.com/watch?v=YF9CKaRF5p0) published on 24 September 2026, at night, and the last frames of the airport's [time-lapse](https://www.youtube.com/watch?v=L3j9kMLV0bc), which ends on 16 April 2026.
- **The plan comes from the county's drawings.** Sheets A-010 and A-110 (issued for construction, 4 December 2024) and four finish plans (30 September 2024) by DWL Architects were attached to [county bid 41016](https://bidscopeai.com/opportunities/e684936f-9057-4ff9-b11b-47dab861222a). They are used for sizes only, and never copied into the repo.
- **It was built as drawn.** 49 window posts of the hub and the southern bridge lie about 1 pixel from the drawn ones in the time-lapse's April 2026 frame, 3 at most. Sentinel-2 of 11 November 2026 has the same shape in the same place, within one 10 m pixel.
- The renderings of 2023 are out of date: they show windows in groups with wide solid piers. The real bands of glass run through.
- NAIP has no flight of California after 2024 in [the public store](https://naipeuwest.blob.core.windows.net/naip?restype=container&comp=list&prefix=v002/ca/2026/) (read 26 December 2026), and no newer laser survey was found.

### Local frame

- **u, v and heights are Terminal B's**: bearing 90.7 and 0.7, zero height the south plaza at 8.25 m elevation.
- The hub and the southern bridge stand at 45 degrees to it. They have their own axes: **s** runs along them at bearing **135.7**, toward Terminal B, and **t** across at bearing 45.7, toward the people mover.
- Zero of s and t is the middle of the hub's tall north glass: u -116.7, v 218.1, or **38.693727, -121.592774**. To change: u = -116.7 + 0.7071 (s + t), v = 218.1 + 0.7071 (t - s).
- The drawing was laid on the lidar with eight walls of Terminal B and Concourse B and both edges of the people-mover track. Most fit within 0.2 m, the worst within 0.55 m. It is turned by 0.02 degrees.

### Plan line

All P, read off the scaled drawings. Outer faces of the walls, good to about 0.3 m.

| Part | Where | Width |
|---|---|---|
| Terminal connector | u -25.1 to -13.4, v 66 to the bend; it runs along the station's west wall up to v 101.5 | 11.7 m |
| Bend at Terminal B, 45 degrees | corners at u -25.1, v 116.3 and u -13.4, v 125.0, where the wall lines meet | |
| Southern bridge | s 38 to the bend, about s 137; t -7.2 to 7.2 | **14.4 m** |
| Hub | s -16 to 38, t -10 to 10 | **20.0 m** |
| Bend at the hub, 45 degrees | corners at u -137.2, v 228.0 and u -126.2, v 238.2, where the wall lines meet | |
| Northern bridge | u -137.2 to -126.2, v from the bend to 340 | **11.0 m** |
| Concourse connector | u -137.2 to -125.2, v 340 to 372; it fills the corner between the concourse's hall and its low west part | 12.0 m |

- Along its middle line it is about 353 m long. The published 1,100 ft are 335 m.
- The roof bands stand about 0.6 m outside the glass on both sides of the bridges (P).

### Heights

| Level | Published | Above the plaza | In the photos |
|---|---|---|---|
| Top of the southern bridge | 90 ft | 19.18 m | 18.9 to 19.05 m |
| Floor of the southern bridge | 72 ft | 13.70 m | foot of the glass 13.55 m |
| Top of the northern bridge | 61 ft | 10.34 m | not seen |
| Floor of the hub and the northern bridge | 43 ft | 4.86 m | foot of the hub's glass 4.35 m |
| Floor at Concourse B | 41 ft 6 in | 4.40 m | not seen |

- The feet are elevations printed on the art drawings of [bids 41015](https://govtribe.com/file/government-file/sd-05-smf-pedestrian-walkway-hub-flight-paths-bird-mounting-locations-dot-pdf) and 41016.
- **Build 0.2 m under the converted figures**: 18.95, 13.5, 10.15, 4.65 and 4.2 m. The photos read lower, and the lidar has Terminal B's own decks about 0.3 m under the same drawings. Good to 0.25 m.
- P-74 agrees with 18.95 m within about 0.2 m, once its camera is corrected on the roofs of Concourse B.

### Southern bridge and terminal connector

| Part, from the top | Height | Basis |
|---|---|---|
| Solid band round the roof | 17.2 to 18.95 m | M |
| Dark set-back strip | 16.55 to 17.2 m | M |
| Continuous glass | 13.55 to 16.55 m | M |
| Solid band under the glass | 11.6 to 13.55 m | M |
| Concrete girders and pier heads below it | down to about 9.6 m | M, within 0.3 m |

- **Window posts** stand 1.22, 1.83, 2.44 or 3.05 m apart, in no simple rhythm. South-west side, s: 48.3, 50.8, 53.8, 55.1, 58.1, 59.3, 62.3, 64.8, 66.0, 68.4, 71.6, 72.7, 75.8, 77.0, 79.4, 80.6, 83.0, 86.1, 87.3, 90.4, 92.8, 94.0, 96.5, 97.7, 100.1, 101.3, 104.4 (P, M). The north-east side has them at the same places (P).
- Beyond s 104 the drawing goes on in the same way: 105.8, 108.6, 111.1, 112.3, 114.7, 115.9, 118.1, 119.6, 122.7, 123.9, 126.9, 129.3, 130.6, 133.0, 134.2.
- **It crosses no taxi lane.** Under it lie the arrivals road, two other roads and the departures loop. The solid band is 11.2 to 12 m above the ground, and about 5 m above the deck of the departures loop, which passes under the bridge near the bend at 6.4 m (L).

### Hub

| Part | Plan | Height | Basis |
|---|---|---|---|
| Ground floor, solid wall | s -16 to 38, t -10 to 10 | ground to 4.35 m | P, M |
| Low north part, glass | s -16 to 0 | 4.35 m to the roof | P, M |
| Low roof, one curve | s **-18.2** to 0.6, t -11.5 to 11.5 | see below | P, M |
| Tall glass, south-west side | s 0 to 24 | 4.35 m to the roof; cross-bar at 13.26 m | P, M |
| Beside it: glass above, solid below | s 24 to 38 | solid to 13.3 m | M |
| High roof, an S-curve | s **-3.7** to 38, t about -11.5 to 11.5 | see below | M, width I |
| Tall north glass over the low roof | s 0, t -10 to 10 | 14.3 to 20.6 m | P, M |
| Stair tower, south-west corner | s 38 to 46.9, t **-11.4** to -7.5 | ground to **18.65 m** | P, M |
| Stair and lift tower, north-east side | s 8.85 to 27.3, t 10 to **14.3** | about 15.9 m, within 0.7 | P, M |
| Open stair to the ground, south-west side | s 9.5 to 17.4, t -15.6 to -10 | door at 4.65 m | P |

Top of the roof's edge, at t -11.5 (M):

| Roof | Heights at s |
|---|---|
| High | -3.7: 21.4; 0.4: 21.55; 4: **21.6**; 9.5: 21.45; 15.3: 21.0; 21.2: 20.2; 27: 19.4; 32.9: 18.85; 38: 18.6 |
| Low | -13.6: 13.1; -7.8: 13.7; -2: 14.1; 1.3: 14.25. At the tip, s -18.2, about 12.2 |

- Edge band 1.0 to 1.1 m deep on both. The high one tapers to a thin tip in the north.
- Both roofs curve along s only. Across, in t, they are level.
- Window posts, south-west side, s: -14.4, -11.9, -8.9, -5.8, -2.8, -0.3, 0.9, 3.3, 6.4, 8.8, 10.0, 11.9, 14.6, 16.4, 17.7, 19.5, 22.2, 24.0; above the solid part 25.3, 27.7, 30.7, 33.2, 34.7, 35.9 (P, M).

### Northern bridge and concourse connector

- The outer panels are seen in no photo. Take the southern bridge's section, one storey lower (I).
- From the scaled section, P: floor 4.65 m, glass from 4.95 to 7.75 m, top 10.15 m, underside of the girders 3.8 m.
- **The ground there lies 0.25 to 0.6 m under the plaza** (L), so there are about 4.4 m clear at the service road, v 278 to 285. The drawings show no taxi lane under it.
- The floor falls 0.46 m from the bridge to the concourse, and the glass with it.
- Each span is 24.4 m, with joints at v 340, 315.5, 291.2, 266.9 and 242.5 (P).
- An open stair to the ground stands on the west side at the connector: v 337 to 349, u -140.4 to -137.2 (P, within 0.5 m).

### Supports

| Where | What | Basis |
|---|---|---|
| s 45.3 | two round concrete columns, t -4.1 and 4.1, 2.1 m across | P, M |
| s 71.7 | the same | M |
| s 87.5 | one round column in the middle, about 2 m, under a wide pier head | M, within 1 m |
| s 118 | one thick round column in the middle, about 3 m | M, within 1.5 m |
| Terminal connector | two round columns, about 2.2 m, outside the west wall at u -26.5, v 75.1 and 104.3, with heavy beams going in under the floor; the builder's model in Engineering News-Record shows a second row on the east side | P, F |
| Northern bridge | five pier heads as wide as the bridge, at the joints | P, F; how many columns carry each is UNCONFIRMED |

### Joints

- **Terminal B**: the connector meets the north wall of the flat-roofed block at v 66, u -25.1 to -13.4, 11.6 to 18.95 m. Both the block (23.5 m) and the station (23.1 m) stand higher, so its roof ends against their walls.
- It covers the station's west wall from v 66 to 101.5 at the same heights, so the glass Terminal B's chapter puts there is inside now.
- **Concourse B**: it ends at the wall of the low west part, v 372, u -137.2 to -125.2. That roof is at 8.65 m (L), 1.5 m lower than the connector's.
- On its east side it touches the hall, whose curved eave overhangs to u -125.7 and rises from 9.6 m at v 338 to 12.7 m at v 365 (L). How the two roofs meet is UNCONFIRMED.

### Position

| Point | Value | From the tower |
|---|---|---|
| Middle of the joint with Terminal B | 38.692346, -121.591676 | 202 m at bearing 343 |
| Bend at Terminal B, west and east corner | 38.692809, -121.591736 and 38.692881, -121.591600 | 253 and 258 m |
| **Zero of s and t**: use this as the origin | **38.693727, -121.592774** | 379 m at 336 |
| Middle of the hub | 38.693656, -121.592685 | 369 m at 336.5 |
| Bend at the hub, west and east corner | 38.693827, -121.593008 and 38.693912, -121.592881 | 398 and 402 m |
| Middle of the joint with Concourse B | 38.695115, -121.592924 | 527 m at 341.5 |

- `rotation` is 135.7 for a model along s, or 90.7 for one in Terminal B's frame.

### OpenStreetMap

| Id | Tags | What to do |
|---|---|---|
| way/1212941342 | landuse=construction, construction=bridge, "Pedestrian Walkway construction 2025" | the building site as a surface, not a building. Nothing to hide |
| way/133659981 | building=yes, aeroway=terminal, building:levels=2: Concourse B | **keep.** The hall's west side is drawn about 2 m too far out, so 88 sq m of it lie inside the connector |
| way/133659980 | Terminal B | hidden with Terminal B's model. The connector covers 115 sq m of it |

- The walkway itself is not mapped as a building, so the model must bring all of it. Read on 26 December 2026.

### Materials and colours

In P-74 white paint in shade reads `#B3B8BB`. The time-lapse and the night film have a blue cast.

| Part | Measured | Build with (F) |
|---|---|---|
| Hub's high roof | `#A4AAAF`, October 2026, seen at a flat angle | pale grey metal, `#C3C5C6` |
| Edge band of the hub's roofs | `#9A9F9D`, October 2026 | light grey metal |
| Solid panels, sun | `#CCCCC5`, October 2026 | light warm grey, flat, with fine joints |
| The same in shade | `#6D798F`, October 2026 | |
| Glass | `#4E5B72`, October 2026, in shade; `#2E3A58`, April 2026 | dark, blue-grey; pale posts |
| Hub's ground floor | `#77737B`, April 2026 | mid grey, unfinished then |
| Piers | `#726D63`, April 2026 | plain concrete |
| Roofs of the bridges | white in Sentinel-2 and beside the hub in P-74 (`#F5F6EE`) | white, `#EBEBE8` as on Terminal B's flat roofs |

- **The hub's roof is not plain white.** From above, in Sentinel-2, it is as bright as the bridges' roofs or brighter, so "pale" matters more than "grey".
- The ribs on the stair tower in the time-lapse are the frame under the panels. In October 2026 the panels are flat.
- Birds, hanging glass and brass plants inside are art. Leave them out.

### At night

- The film of September 2026 shows it **dark outside**: work lamps inside, and the hub's roof edge lit only by the apron's floodlights. No red lamp was seen on it.
- Once open, the floors will glow through the glass like Terminal B's (I). The ceiling plan shows a row of round lamps under the roof's west overhang at the concourse connector (P).
- By the look guide's rule it is built in its last proven state: glass unlit, until a photo after the opening.

### What a controller would notice

1. **Terminal B hides most of it.** The eye is at 39.1 m, and the terminal's roofs stand in between. The connector, the southern bridge and the stair tower's lower part cannot be seen: at the southern bridge the line of sight passes at 17.7 to 21.8 m, and the bridge ends at 18.95 (worked out from the lidar).
2. **The hub's high roof with its S-curve** is what shows, over the terminal's north-west part at about bearing 336, 340 to 390 m off: the top 1 to 6 m, seen from above.
3. **The northern half of the northern bridge** shows beyond it, from about v 285 on, 450 to 530 m off: a straight pale roof with a dark band of glass, beside the track.
4. The low north part of the hub is just hidden.
5. Pilots and a camera flown up see all of it. From the apron in the west it is in plain view.

## Planned works

| What | When | Source |
|---|---|---|
| New control tower, 1.35 km north of this one | contract of 19 September 2026; building from summer 2027 to February 2030 | [airport](https://flysmf.gov/articles/faa-awards-contract-for-new-air-traffic-control-tower-at-sacramento-international-airport) |
| **Demolition of this tower and its base building** | after the new tower takes over, about 2030; no date given | [FAA assessment](https://www.faa.gov/sites/faa.gov/files/SMF_Draft_ATCT_Supplemental_EA_03April2026_508.pdf), a draft of April 2026; no final decision was found |
| New tower's height | 190 ft in the assessment; 205 ft wanted by the county | [Sacramento Bee, reprinted](https://www.aviationpros.com/airport-business/airport-infrastructure-operations/news/55417236/sacramento-airport-may-pay-up-to-25-million-to-raise-new-control-tower-height), November 2026; the board's vote was not found |
| Lease of the new tower's land | notice filed 18 November 2026 | [state register](https://ceqanet.lci.ca.gov/2026110571) |
| Walkway from Terminal B to Concourse B, standing | opening in early 2027 | [Sacramento Bee](https://www.sacbee.com/news/local/transportation/article317739105.html), October 2026 |

No planned demolition or rebuilding of Terminal B or Garage 2 was found.

## Silhouette check

Longitude and latitude, elevation, focal length and image size in pixels. The picture centre is the optical centre unless a shift is given. "Lean" is how far an upright line tips to the right in the picture.

| Photo | Camera | Elevation | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower, whole outline**: [P-4](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-4.jpg) | 38.689045, -121.593708 | 28.4 m | bearing 65.0, 1.4 up | 3818, 3704 x 2083 | -0.8 |
| **Tower, cab and base front**: figure 1-2 of the [assessment](https://www.faa.gov/sites/faa.gov/files/SMF_Draft_ATCT_Supplemental_EA_03April2026_508.pdf), PDF page 12 | 38.691048, -121.591073 | 8.6 m | bearing 180.7, 16.6 up | 1262, 1214 x 1275; centre shifted 19 right, 82 down | -0.7 |
| **Garage, from above**: [P-74](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-74.jpg) | 38.689484, -121.592531 | 39.4 m | bearing 342.9, 16.5 down | 3818, 3840 x 2160 | -2.0 |
| **Garage, south face**: [P-1](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-1.jpg) | 38.688649, -121.594016 | 15.3 m | bearing 8.7, 0.6 up | 3818, 3689 x 2075 | 0.1 |
| **Terminal B, south front**: [dusk photo](https://populous.com/uploads/2025/07/SMF_Populous_Fentress.jpg) | 38.690657, -121.591919 | 9.6 m | bearing 22.5, level | 895, 1448 x 814; centre shifted 32 right, 203 down | 0.1 |
| **Walkway, south-west side**: [time-lapse](https://www.youtube.com/watch?v=L3j9kMLV0bc), 90 s in | 38.692917, -121.593210 | 14.8 m | bearing 48.9, 1.7 up | 1324, 1920 x 1080; bowed lines, see below | -0.8 |
| **Walkway piers**: [January 2026](https://www.onsiteobserver.com/construction-continues-at-sacramento-international-airport-as-major-projects-advance/) | 38.692349, -121.591842 | 20.0 m | bearing 0.7, 2.3 down | 807, 1200 x 850 | 2.8 |

- **Walkway**: the time-lapse for the hub and the southern bridge. Its lens bows straight lines: shrink a point's distance r from the centre by the factor 1 - 0.034 r², with r in focal lengths. Check: the tall glass's south-west corner on pixel 243, 348 and the stair tower's right edge on 1036, 375. P-74 checks the roof, 12 pixels lower at the concourse than its camera gives.
- **Tower**: P-4 for the outline, since the whole shaft and cab stand against the sky. The lowest few metres are behind a tree. The FAA figure then checks the cab from below and from the other side.
- **Garage**: P-74 and P-1 together. P-4 shows the south-east corner and the east ramp too.
- **Terminal B**: the dusk photo for the west half of the front, P-4 for the east half by day and P-74 for the west side. For the roof lay the plan over the NAIP photos.

## Where sources disagree

| Point | Sources | Which wins |
|---|---|---|
| Tower height | 130 ft (airport), 152 ft (obstacle file), 175 ft (FAA assessment, master plan, Bee) | **152 ft to the whips**, 43.1 m to the roof rim |
| Eye level | 125 ft (FAA assessment); sill measured at 39.55 m | the photos; two views from opposite sides give the same sill |
| Tower position | OSM, 8.9 m off; obstacle file, 0.9 m off | lidar |
| Garage length | OSM 230 m; Otto 264.6 m; aerial and photos 266 m | Otto, which the photos support |
| Garage floors | "five floors" (county notice of 2023); six levels (Otto, Parsons) | six decks, the ground included |
| Garage spaces | 5,512 (Otto page), 5,537 (Otto's head and Vanir) | does not matter for the model |
| Walkway length | 1,100 ft (Vanir), "quarter-mile" (contractor), 353 m along the middle line | the drawings |
| Walkway windows | grouped, with solid piers (renderings of 2023); continuous (photos) | the photos |
| Walkway hub's place | 396 m at 338 degrees (survey), 369 m at 336.5 | the drawings, laid on the lidar |
| New tower | 192 ft (airport 2023), 190 ft (assessment), 205 ft (county 2026) | open, and not modelled |

## UNCONFIRMED

| Open point | Build meanwhile |
|---|---|
| Tower: cab floor and eye height | floor 38.7 m, eye 40.2 m above the tower's ground |
| Tower: number, place and flash of the red lamps | two steady red lamps on opposite corners of the roof rim |
| Tower: the wall between catwalk and lower red band | concrete coloured, half width 3.2 m, one door |
| Tower: south and east sides of the shaft | plain, with the same joints and no vents |
| Terminal B: east wall behind the canopies | the mirror image of the west one, louvres included |
| Terminal B: north side of the flat-roofed block | glass from 6.7 to 17.2 m, white panel above; the walkway covers u -25.1 to -13.4 from 11.6 to 18.95 m |
| Garage: west, north-west and north walls, seen in no photo | open white frame on the west and north-west, panels on the north |
| Garage: depth of the lift towers, and the third one's lower part | 13 m, all three alike |
| Garage: roof as finished, with signs, solar panels or cars | empty deck |
| Garage and lift towers at night | a soft white glow behind the panels and in the glass |
| Walkway: outside of the northern bridge and the concourse connector, seen in no photo | the southern bridge's bands, one storey lower: glass 4.95 to 7.75 m, top 10.15, solid band down to 3.7 m; within 0.6 m |
| Walkway: how its roof meets the concourse's hall and low roof | flat roof at 10.15 m ending against the hall's wall, no gap |
| Walkway: columns of the northern bridge and east side of the terminal connector | one round column, 2 m, in the middle of each pier head; none on the east side |
| Walkway: hub's north-east side, above and beside the lift tower | glass like the south-west side, flat panels on the tower |
| Walkway: finished colours of the hub's ground floor, and ribs on its roof | mid grey; seams along s |
| Walkway at night | unlit |

- Read only as search extracts: the airport's 2023 release (130 ft) and the Cornell page (panel size, night light). No dimension used here rests on them alone.

## References

Links only. The photos are under their owners' rights and are not committed.

| Link | Shows | Date |
|---|---|---|
| [USGS lidar CA_NoCAL_Wildfires_B5a_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_CA_NoCAL_Wildfires_B5a_2018/ept.json) | tower, base building, Terminal B, old lift tower | 10 February 2019 |
| NAIP aerial photos of [2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/38121/m_3812120_nw_10_060_20240626.tif) and [2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/38121/m_3812120_nw_10_060_20220621.tif) | base building's outline, Terminal B, colours of roofs and soil | 26 June 2024 and 21 June 2022 |
| [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) | plan of the garage only, to be measured again | 24 January 2026 and 28 February 2022 |
| [Photo P-4](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-4.jpg) | **newest view and best outline of the tower** | 23 October 2026, by file name |
| [Photo P-74](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-74.jpg) | **garage from above**, lift towers, east ramp | 23 October 2026, by file name |
| [Photo P-1](https://www.parsons.com/wp-content/uploads/2026/11/OTTO-10-23-2026-SMF-parking-garage-P-1.jpg) | garage south face, west ramp, toll canopy, office | 23 October 2026, by file name |
| [FAA draft assessment](https://www.faa.gov/sites/faa.gov/files/SMF_Draft_ATCT_Supplemental_EA_03April2026_508.pdf) | tower up close, its figures, the demolition plan | 3 April 2026 |
| [Terminal B at dusk](https://populous.com/uploads/2025/07/SMF_Populous_Fentress.jpg) | **best view of the south front**, night look | undated |
| [Severud Associates](https://www.severud.com/?p=4395) | the standard tower's design: five-sided cab and shaft, control building below grade | 17 September 2019 |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) | tower's tip height and lighting code | file of 22 December 2026 |
| [AirNav KSMF](https://www.airnav.com/airport/KSMF) | field elevation | read 25 December 2026 |
| [Airport on the new tower](https://flysmf.gov/articles/faa-awards-contract-for-new-air-traffic-control-tower-at-sacramento-international-airport) | contract and dates | September 2026 |
| [Sacramento Bee, reprinted](https://www.aviationpros.com/airport-business/airport-infrastructure-operations/news/55417236/sacramento-airport-may-pay-up-to-25-million-to-raise-new-control-tower-height) | height change, dates | 10 November 2026 |
| [Otto Construction](https://www.ottoconstruction.com/project/smf-terminal-b-parking-garage/) | garage size and structure, renderings | undated |
| [Parsons](https://www.parsons.com/2026/11/advancing-smforward-a-major-milestone-at-sacramento-international-airport/) | garage opening | 24 November 2026 |
| [Airport Improvement](https://airportimprovement.com/article/sacramento-international-airport-announces-new-public-artwork-for-parking-garage/) | the artwork and its three sides | 15 September 2025 |
| [County notice on the garage](https://ceqanet.lci.ca.gov/2005082017/17) | approval, link to the old lift tower | July 2023 |
| [Building Design + Construction](https://www.bdcnetwork.com/home/news/55161184/long-span-steel-roof-framing-provides-airport-with-open-spaces-evokes-natural-wonders) | Terminal B's roof girders | undated |
| [County bid 41016](https://bidscopeai.com/opportunities/e684936f-9057-4ff9-b11b-47dab861222a) with sheets A-010, A-110, A-121 to A-123, A-133 and the art drawings | **walkway plan**, section of the northern bridge, levels | drawings of September and December 2024 and May 2025; bid of October 2026 |
| [County bid 41015](https://govtribe.com/file/government-file/sd-05-smf-pedestrian-walkway-hub-flight-paths-bird-mounting-locations-dot-pdf) | walkway levels and tops of both bridges; read as extracted text only | drawing of July 2025 |
| [Industry day slides](https://flysmf.gov/assets/pdf/smforward_ped_walkway_cmar_industry_day_20230419-(1).pdf) | walkway layout and early renderings | 19 April 2023 |
| [Airport time-lapse](https://www.youtube.com/watch?v=L3j9kMLV0bc) | **hub and southern bridge from the south-west** | February 2025 to 16 April 2026 |
| [ABC10 news film](https://www.youtube.com/watch?v=YF9CKaRF5p0) | **hub with its panels on, at night** | 24 September 2026 |
| [Onsite Observer](https://www.onsiteobserver.com/construction-continues-at-sacramento-international-airport-as-major-projects-advance/) | southern bridge and piers from Terminal B | January 2026 |
| [Engineering News-Record](https://www.enr.com/articles/62113-making-connections-at-sacramento-airport) | hub's glass, steel frame from the air | 8 December 2025 |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:TerminalB_Ped_Walkway.jpg) | hub's north-east side, bare sheathing | 15 October 2025 |
| [Vanir](https://www.vanir.com/projects/sacramento-international-airport-terminal-b-new-pedestrian-walkway/) | builders, length | undated |
| Copernicus Sentinel-2, scene S2A_10SFH_20261111 | shape and brightness of the roofs, 10 m pixels | 11 November 2026 |
