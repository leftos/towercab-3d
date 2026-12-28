# KAPC modelling dossier

Napa County Airport as it stands: the control tower (about 1965), Skyservice's terminal and hangar (opened October 2025) and Atlantic Aviation's terminal and hangar (opened 4 June 2026). Issue TC3D-548 (Model KAPC scenery: control tower and key buildings).

## Read this first

- **Skyservice and Atlantic are on no laser scan and no NAIP photo.** The scan is of 2023, the newest NAIP photo of May 2024. Both buildings are measured in films and photos of 2025 and 2026, whose cameras were solved on older neighbours that the scan does show.
- **Their shape is good, their place less so.** The [brief](../briefs/kapc-hangars.md) measured both again with more photos: sizes hold to about 0.3 m, Skyservice's place to 1.5 m, and Atlantic's to 1.7 m across the view from the taxiway and 4 m along it. The satellite picture in the app is older than both, so it cannot settle them.
- **The tower has five sloping sides.** The shaft narrows from 6.2 m half width at the ground to 4.9 m at the deck. All of it but the cab is measured in the laser scan.
- **The tower's ground is 4.7 m below the field elevation**, 6.1 m against 10.8 m. A height set above the field elevation is that much too high above the tower's ground.
- **Published tower heights are to the tips of the whips.** The obstacle file has 86 ft, 26.2 m. The roof rim is at 19.0 m.
- **OSM has neither new building.** Two old outlines beside the new Atlantic hangar, ways 470726190 and 470726191, are gone in films of 2026 and must be hidden.
- **Both hangars are low gables with nearly flat roofs**, and both turn their doors to the runways. The tower sees those door fronts from 1.2 and 1.3 km.

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **N** is read in a NAIP aerial photo, **M** is measured in a photo or film whose camera was solved, **F** is estimated from a photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_NorthCoastRanges_2_B23](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_NorthCoastRanges_2_B23/ept.json), flown here in **September and December 2023** by its own time stamps, about 15 returns a square metre. An older scan, [CA_NoCAL_Wildfires_B5b_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_CA_NoCAL_Wildfires_B5b_2018/ept.json), was flown here on 25 January 2019 and gives the same tower within 0.1 m.
- **Elevations** are in the lidar's own datum, NAVD88 by 3DEP practice.
- **NAIP**, public domain, 0.6 m pixels: [20 May 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/38122/m_3812254_ne_10_060_20240520.tif) and [18 May 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/38122/m_3812254_ne_10_060_20220518.tif). The public store has no flight of this tile for 2025 or 2026 (read 26 December 2026). Used for the tower and for old outlines only.
- **Sentinel-2** (Copernicus, 10 m pixels), scenes of July to December 2026, was used as a check of where the two new roofs lie. It puts Atlantic about 6 m and Skyservice about 9 m south-west of where the films alone put them, while the old roofs beside them fit within 2 m. It was given a small weight, which moved both by about 3 m. A later solution with more photos puts the centres 2.0 m (Skyservice) and 2.8 m (Atlantic) from the satellite's places, without giving them any weight.
- **Esri, Google and Bing images were not used.** The survey on the issue gave hangar sizes "from imagery" without naming it; they are not repeated here.
- **Drawings that exist and were not measured**: Richard & Richard's north and west elevations of Skyservice, shown on [MP Drafting's page](https://mpdrafting.com/insights/skyservice-napa-hangar-aep-span-metal-panel-shop-drawings/), and the county's [airport layout plan](https://www.napacounty.gov/2559/Airport-Documents). By the owner's ruling no size is taken from them.
- **OSM** outlines, versions and tags were read on 26 December 2026.

### How the photos were measured

| Photo or film | Used for | Misfit |
|---|---|---|
| [Helicopter take-off](https://www.youtube.com/watch?v=EMIW3zDwK0Y&t=852s), 852 s, published 25 June 2026 | tower: cab levels, windows, whips | 1.1 pixels, about 0.15 m |
| [Helicopter arrival](https://www.youtube.com/watch?v=LLFCXvdY71I&t=1402s), six frames from 1389 to 1405 s, published 20 August 2026 | both hangars, roofs and road sides | solved together on up to 14 lidar corners; mostly 2 pixels, 0.5 to 1 m |
| [Jet landing](https://www.youtube.com/watch?v=FImj3fDXhw0&t=593s), 580 to 597 s, published 28 August 2026 | both hangars from the runway | 2 to 3 pixels |
| [Landing at dusk](https://www.youtube.com/watch?v=E3TFD5r_JII&t=630s), 627 and 630 s, published 21 December 2026 | both door fronts, present state, lamps | 5 to 9 pixels, about 1.5 m; the weakest |
| [Skyservice from the north-west](https://www.pressdemocrat.com/wp-content/uploads/2025/10/NBJ-L-Skyservice-102725-04.jpg), 20 October 2025 by the camera's own data | Skyservice's terminal, balcony, door front | under 3 pixels, about 0.05 m, but 9 to 20 pixels at the south door jamb and the ridge |
| [Skyservice door front](https://www.skyservice.com/wp-content/uploads/2026/04/napa-hangar.jpg), company photo uploaded April 2026 | terminal and door front, square on | 3 pixels, about 0.15 m |
| [Atlantic at dusk](https://www.atlanticaviation.com/media/m52lbcko/01v2_apc_front_exterior_dusk.png), company photo, undated, finished building | road side, terminal, drop-off canopy | 1.2 pixels, about 0.1 m |

- The Skyservice photos were scaled by the published door height, 28 ft (P). The scan-based solution gave 8.55 m before that was done, so the two agree.
- A film's date is its publication date. The flights are at most a few weeks older by the state of the grass and the works (I).
- The cameras are under "Silhouette check".

## Control tower

### Present state

- **Newest views**: the take-off film of June 2026 from close by, the [landing film](https://www.youtube.com/watch?v=FImj3fDXhw0&t=560s) of August 2026 and, small and out of focus, the [dusk film](https://www.youtube.com/watch?v=E3TFD5r_JII&t=620s) of December 2026. All agree with the scan of 2023.
- Opened about 1965: the historical society dates a [photo of its steel frame](https://hub.catalogit.app/napa-county-historical-society/folder/entry/control-tower-under-construction-at-the-napa-county-airport-1965.) to about 1965. A newspaper caption that says the 1940s is wrong.
- Damaged in the earthquake of August 2014 and back in use in December 2014, with new cab windows and a repaired roof ([Napa Valley Register](https://napavalleyregister.com/news/quake-repairs-wrapping-up-at-airport-control-tower/article_0cc3c9a1-f34a-5922-8eea-c2e40e023fd8.html)).
- The FAA plans to replace it, without a date. See "Planned works".
- **There is no base building.** What looks like an annex from above is the sloping foot of the shaft, two trailers and a small cabin.

### Local frame

- Zero is the axis. Zero height is the paving round the foot, **6.1 m** elevation.
- The five faces look along bearings **22.6, 94.6, 166.6, 238.6 and 310.6**. The corners lie at 58.6, 130.6, 202.6, 274.6 and 346.6. Shaft and roof rim have the same angle within 1 degree.
- For the model, +X is the face at 22.6, so `rotation` is **22.6**.

### Tower dimensions

"Half width" is the distance from the axis to the middle of a face. A side is 1.45 times as long, and a corner 1.24 times as far out.

| Part | Height | Half width | Basis |
|---|---|---|---|
| Highest whip, by the obstacle file | 26.2 m | | P |
| Whips seen in June 2026, six, tips | 20.8 to 22.6 m | stand 1 to 3 m from the axis | M |
| Small raised cap in the middle of the roof | 18.8 to **19.15 m** | about 1.8 | L |
| Roof rim, top of the dark band | **19.0 m** | **4.27** | L |
| Roof deck inside the rim | 18.55 m | | L |
| Glass head, foot of the dark band | **17.75 m**, within 0.1 | 3.94 | M |
| Glass sill, top of the lower dark band | **15.8 m**, within 0.1 | 3.42 | M |
| **Cab floor** | about 15.0 m | | M |
| Foot of the cab wall on the deck | 13.7 m | about 3.2 | L, F |
| Deck | **13.7 m** | **4.95** | L |
| Shaft, top | 13.4 m | 4.86 | L |
| Shaft at 9 m | | 5.30 | L |
| Shaft at 5 m | | 5.70 | L |
| Shaft at the ground | 0 | **6.2** | L |

- **The shaft is a plain taper**: half width 6.2 m less 0.1 m for each metre of height. The fit is good to 0.05 m on all five faces, in both scans.
- The cab leans outward by 14.8 degrees from about 15.0 m to the rim, in one slope; below that its wall is nearly upright (M).
- The black band over the glass is 1.25 m deep and the dark wall under it 2.1 m. Between them the glass is 1.95 m high.
- **Two panes to a side**, one post in the middle and one at each corner. That is read in the photo of about 1965 (F); the films do not show the posts clearly.
- A thin rail runs round the edge of the deck, about 1 m high (F, 1965 and 2026).

### Shaft

| Part | Where | Basis |
|---|---|---|
| **Dark slot at each corner**, about 0.35 m wide | from the ground to just under the deck, crossed by a pale panel at each floor, at about 4.0, 6.9 and 9.7 m | M; seen at four corners |
| Pair of small windows, face 22.6 | middle of the face, 4.0 to 5.5 m high | M |
| Row of tall dark slots, face 22.6 | at least 0.2 to 2.1 m high, from the corner at 58.6 to the middle and on; a trailer hides the rest. Only the three nearest the corner at 58.6 are dark; the other four are paler, as if a blind were down | M |
| Dark level slit over that row, face 22.6 | 3.0 m high, on the half away from the corner at 58.6 | M |
| Pair of small windows, face 94.6 | 4.45 to 5.15 m, about 2.4 m off the middle | M |
| One small window, face 94.6, on its other half | 7.55 to 8.35 m, about 2.8 m off the middle; first read as on face 166.6 | M |
| Level band at the top of the ground floor | about 3 m | F |

- **The walls look smooth in 2026.** The photo of about 1965 has one face clad in level boards about 0.3 m high, over a glazed entrance with a louvre band above it; the faces beside it were smooth. The films are too coarse to show such boards.
- The entrance is probably on the face at 166.6, toward the car park (I).
- **Face 310.6 is seen nearly square on** in the [taxi film](https://www.youtube.com/watch?v=LDa-4OKsM-Q&t=4232s) of April 2026 (frames at 108 to 114 s of the clip): a small window near its top left, a wall lamp, a dark canopy from s -1.8 to 0.8, one dark slot next to the corner at 274.6 and four paler ones. Face 238.6 shows only as a narrow plain strip.
- **Two ledges show in the lidar alone.** On face 166.6 the scan of 2023 has 16 returns at 2.92 to 3.01 m, s -2.02 to 2.56, 0.13 to 0.37 m out, and that of 2019 has 10 at 2.73 to 2.92 m, s -3.39 to 2.65, 0.17 to 0.47 m out. It is the lip under the louvres in the photo of about 1965. On face 238.6 the scan of 2023 has 9 returns at 2.50 to 2.68 m, s -2.67 to 2.10, 0.09 to 0.23 m out.
- Face 238.6 also has a box like a wall lamp: 3 returns of 2023 at 4.66 to 4.87 m, s 0.74 to 1.53, up to 0.24 m out. The scan of 2019 has no return on that face.
- The box on the deck before face 310.6 is dark in April 2026, as dark as the cab's wall behind it.

### What the published heights mean

| Source | Figure | What it is |
|---|---|---|
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), record 06-001587, accuracy 1A, last changed in 2017 | 86 ft above ground, 106 ft above sea level: 26.2 and 32.3 m | the tips of the whips. The difference, 6.1 m, is the ground in the lidar |
| [123ATC](https://123atc.com/facility/APC), as given in the survey | about 86 ft | repeats the obstacle file |
| Airport diagram, shown in the [FAA film](https://www.youtube.com/watch?v=7j0uN0MBXts&t=291s) of 2021 | tower 110 ft | above sea level, rounded, whips |

- In June 2026 the tallest whip seen ends at 22.6 m. Either the highest one of 2017 is gone or it is too thin for the film. UNCONFIRMED.

### Eye height

**Use 16.5 m above the tower's ground, 22.6 m elevation.** It is good to about 0.3 m, since no source gives the floor directly.

- It lies 0.7 m above the measured sill and 1.25 m under the glass head. The floor is taken 0.8 m under the sill, and the eye 1.52 m above the floor, as the FAA does for siting (the source is in the [KDEN dossier](kden.md)).
- **For the manifest: 12.3 m**, worked out from the ground the app draws. The app adds that to its own field elevation, 35 ft or 10.67 m; the published one is 35.5 ft or 10.8 m ([AirNav](https://www.airnav.com/airport/KAPC)).
- **The ground the app draws at the tower is 6.5 m with terrain flattening on and 6.04 m with it off.** Measure it again when the terrain changes.
- Put the eye on the shaft's axis.

### Position

| Point | Value | Basis |
|---|---|---|
| Axis at ground level: use this as the origin | **38.207644, -122.279118** | L, good to 0.15 m |
| `rotation` | 22.6 | L, within 0.5 |
| Ground | 6.15 m at 8 m from the axis, 5.9 m at 20 m, 5.65 m at 50 m | L |
| Terrain model at the axis, [USGS point service](https://epqs.nationalmap.gov/v1/docs) | 6.22 m | dated 5 November 2023 |
| Obstacle file | 0.7 m from the axis | P |

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/1333554299 | building=yes, man_made=tower, tower:type=aircraft_control, no height | a five-sided outline of the shaft | centre 1.7 m to the west; corners up to 9.2 m out on the west side against 7.7 m real |

- **Hide** it. Nothing else is inside it.
- **Not in OSM, and movable**: a beige trailer 12.5 by 3 m and 2.8 m high, 7 to 13 m north-east of the axis; a red and white box trailer 7.5 by 5 m, 3.6 m high, 9 to 17 m east; and a small cabin beside it. The two trailers stood there in 2019, 2023 and June 2026. None is on the owner's list.

### Materials and colours

The June 2026 film is under an overcast sky. The white parts of the trailer beside it read `#DDD7D5`, so it is close to neutral and a little dark.

| Part | June 2026, overcast | Build with (F) |
|---|---|---|
| Shaft | `#BCB2A4`, `#CCBFB1`, `#D4C5B6` on three faces | warm off-white `#CFC8BC` |
| Dark band over the glass | `#4B4945` | dark brown-grey `#676460`, since the app's tone curve eats dark paint |
| Dark wall under the glass | `#3A3834` | the same, or a little darker |
| Corner slots | about the same dark | dark-gap row, `#3A3C3E` |
| Roof | `#E2D5D1`; white in NAIP | white `#EBEBE8` |
| Glass | the field shows through it | clear glass, dark |
| Whips | red and white | red `#B5483C` and white |

- In the low sun of the August 2026 film the lit face turns yellow. Do not take a colour from it.

### At night

- **The obstacle file gives no lighting for the tower** (code U, unknown). No lamp is seen on it in any film.
- In the dusk film of December 2026 the cab is dark. The tower is manned from 07:00 to 20:00.
- No source shows a red lamp. UNCONFIRMED.
- **The airport beacon is not on the tower.** A green flash shows in the direction of 2000 Airport Road in the dusk film.

### What a controller would notice

1. The dark outward-leaning cab on a pale tapering body, alone in the grass between the runways.
2. From inside, the deck's edge lies 2.5 m under the eye and 1.4 m outside the sill, so the deck and its rail show when looking steeply down.
3. The whips, which are the only thing against the sky.

## Skyservice

### Present state

- Opened on 21 October 2025 ([company](https://www.skyservice.com/news/skyservice-opens-new-fbo-and-hangar-facility-at-napa-county-airport/)); the certificate to use it followed on 31 October ([builder](https://www.linkedin.com/posts/richard-and-richard-construction_rr-construction-is-proud-to-share-that-the-activity-7395356786511339520-n7pE)).
- **Newest views**: the [dusk film](https://www.youtube.com/watch?v=E3TFD5r_JII&t=630s) of December 2026 and the [landing film](https://www.youtube.com/watch?v=FImj3fDXhw0&t=593s) of August 2026 from the ramp, the [helicopter film](https://www.youtube.com/watch?v=LLFCXvdY71I&t=1396s) of August 2026 from above on the road side.
- The photo of October 2025 shows the last works: a sheet over one window, boards on a door and boxes on the balcony. In January 2026 they are gone ([clip](https://www.youtube.com/watch?v=GEMuCrIWBuQ)).
- The upstairs restaurant was still to let in [April 2026](https://www.skyservice.com/blog/hangar-office-and-restaurant-space-for-lease-at-napa-county-airport-kapc/). Whether it has opened was not found.

### Local frame

- **u** runs along bearing **62.8**, toward the road, and **v** along **332.8**, toward the terminal. Zero is the centre of the hangar. Zero height is the hangar floor, **9.55 m** elevation.
- The hangar doors look along 242.8, across the ramp to the runways. The terminal stands at the hangar's north-west end.
- It lies along the airport's own grid: the older hangars nearby have the same direction within 0.3 degrees (L).

### Hangar

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Hangar | u -30.48 to 30.48, v -30.48 to 30.48 | | P, 200 ft square; M, within 0.4 m |
| Eaves, both sides | v -30.48 and 30.48 | **10.83 m** | M |
| Ridge, along u | v 0 | **12.10 m** | M |
| Door opening | u -30.48, v -24.55 to 21.35 | **8.53 m** | P height; M |
| Door leaves, **ten**, in steps, deepest at the middle pair | 4.6 m each, 0.9 to 2.5 m behind the front | the same | M |
| One long window low in each leaf | about 2.7 m wide | 1.65 to 2.3 m | M |
| Wall lamps on arms over the door, seven | v 24.4, 19.2, 8.7, -1.4, -11.8, -21.8, -27.4 | 8.96 m | M |
| Door and small window left of the big door | v about 24.9 to 27.5 | window 1.0 to 2.8 m, door 2.2 m | M |

- **The published 40,000 sq ft ([MP Drafting](https://mpdrafting.com/insights/skyservice-napa-hangar-aep-span-metal-panel-shop-drawings/)) is a square of 61 m,** and seven photos solved together give 61.1 m along the front, within 0.9 m. The terminal's table below was measured before that, up to 3 m off along v; the [brief](../briefs/kapc-hangars.md#terminal) has its sizes again.
- The roof is one low gable, 2.5 degrees, with a pale ridge cap and no plant on it. It projects very little over the walls.
- **Each leaf stands about 0.4 m behind its outer neighbour,** which shows as a dark upright line at each joint (M).
- **A nearly black band about 0.45 m high lies under the door's head,** L\* 4 to 15 beside leaves of 37 (M, drafter's photo). The head's underside is black.
- The wall is ribbed metal. The panels run level by the drafter's text, but every photo shows upright ribs on the hangar (F). The photos win.
- **Road side** (u 29.6): a plain dark wall, seen from the air only. Four windows, 1.55 m wide, stand in a row in the middle, h 5.2 to 7.2 m, as a photo of the inside confirms, and there is a sign near its north-west end.
- **South side** (v -29.8): plain and dark in the January 2026 clip, no openings seen (F).

### Terminal

Two storeys in two parts: a tall pale block beside the hangar, and a lower dark wing with a roof that falls away from it.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| **Tall block** | u **-35.9** to about -4, v 28.2 to 38.8 | flat top **11.4 m** | M; the road end within 4 m |
| **Dark wing**, walls | u -35.9 to -10.3, v 38.8 to **48.9** | under its roof | M |
| Its roof, one slope | u -36.6 to about -10, v 38 to 50.2 | **9.65 m** at the block, falling to **7.95 m** at the outer eave | M |
| **Balcony**, south part | out to u **-41.5**, v 28.6 to 38.9 | deck edge 3.95 to **4.65 m** | M |
| Balcony, north part | out to u -38.9, v 38.9 to 50.5 | the same | M |
| Balcony rail, thin posts and wires | round both parts | 5.75 m | M |
| Posts under the south part, three | u about -41.3, v 28.8, 33.4 and 38.7 | square, on low concrete feet 0.4 m high | M |
| Posts under the north part | at least three | | F |
| Outside stair | north end of the balcony, along the wing's outer wall | from the balcony to the ground | F |
| Canopy on the road side, white curved edge | in front of the wing, v about 37 to 51, out to u about 0 | top about 4.7 m, edge 1.1 m deep | M, within 3 m |

- The block stands **6.3 m proud** of the hangar's door front. Its south face, 6.3 m wide, meets the hangar wall at v 28.2.
- The wing's ramp wall is in one plane with the block's.
- **The block's road end steps back** from u -4.3 to -8.0 at v 37.5. Two windows, one over the other, stand in its road wall (M, helicopter film, two frames).
- The outside stair is black.
- There is a thin aerial mast on the block, about 2.5 m high (F).

### Windows of the terminal

| Where | Part | Height | Basis |
|---|---|---|---|
| Block, ramp side, upstairs | one wide folding window, v 30.0 to 37.7 | from the balcony to 7.2 m | M |
| Wing, ramp side, upstairs | one wide window wall, v 38.9 to 44.8 | from the balcony to 7.4 m | M |
| Wing, ramp side, upstairs | one square window, v 46.3 to 47.8 | 5.6 to 7.35 m | M |
| Ramp side, ground floor | glass from v 39.5 to about 45, a set-back door, and a glass box at v 33.1 to 36.5 | 0.4 to 3.2 m | M |
| Block, ramp side, ground floor | one window, v 30.1 to 31.6 | 1.3 to 3.0 m | M |
| Block, south side | one window upstairs, u -34.2 to -32.4 | 5.6 to 7.35 m | M |
| Block, south side | one window below it | 1.3 to 3.1 m | M |
| Wing, outer side (v 48.9) | five narrow windows upstairs, 1.8 to 2.1 m wide, from u -34.7, -30.2, -26.6, -22.6 and -16.9 | 4.4 to 6.6 m | M |

- **Bars** (M, both close photos): the wing's window wall upstairs has seven lights and a level bar 0.6 m under its head, its glass on the ground floor six, the block's eight and no level bar. The panes sit about 0.25 m behind the wall.
- **In every photo the frames are nearly black and most panes paler than the wing's wall:** L\* 43 to 45 on 20 along the outer side (M).
- Two brown downpipes run down the outer wall between those windows.
- **The road side is seen only from the air.** Its windows, doors and the canopy's posts are UNCONFIRMED. The survey calls the canopy a "round entrance drum"; from above it is a curved canopy.

### Position

| Point | Value | From the tower |
|---|---|---|
| Hangar centre: use this as the origin | **38.218293, -122.273387** | 1,284 m at bearing 23.0 |
| Outer corner of the terminal, u -35.9, v 49 | 38.218555, -122.273986 | |
| `rotation` for a model with +X along u | 62.8 | |
| Ground in 2023, before the building | 9.4 m on the ramp side, 9.6 in the middle, 9.8 m at the road | L |

- The place is good to 1.5 m.

### OpenStreetMap

- **No outline covers it** (read 26 December 2026), so nothing is hidden and the model brings all of it.
- **Keep** way/226874100 (2000 Airport Road, north-west of it) and way/263908309 (601 Airpark Road, behind it). Neither comes within 25 m of the model.
- The old county terminal that stood between the two new buildings was torn down in 2024 ([Napa Valley Register](https://napavalleyregister.com/news/napa-county-airport-terminals-redevelopment-aviation-skyservice/article_0bc0f513-a8e8-4b09-af54-d274d2dabcff.html)). OSM no longer has it.

### Materials and colours

The makers' names come from [MP Drafting](https://mpdrafting.com/insights/skyservice-napa-hangar-aep-span-metal-panel-shop-drawings/), 22 October 2026, which drew the panels.

| Part | Published | Measured | Build with (F) |
|---|---|---|---|
| Hangar walls and doors | AEP Span "Cool Dark Bronze" | `#666265` overcast, `#806E63` low sun, `#2C3543` in blue shade | dark bronze-grey `#6A625C` |
| Hangar roof | Nucor standing seam, "Regal White" | `#9EABBD` under a blue sky | white, a little grey `#D9DAD8` |
| Tall block | NewTechWood composite boards, "Roman Antique" | `#B1ACA5` lit, `#615F5B` shade, overcast | pale grey-brown `#B5AEA4`, level boards |
| Dark wing | the hangar's bronze, laid level | `#64666D` overcast | `#5E5A58` |
| Balcony edge and canopy | the hangar's bronze | `#1D1C21`, in shade | `#4A4441` |
| Wing roof | | `#C0BFC9` | pale grey `#C3C5C6` |
| Window frames, rails, posts | | | near black `#3A3C3E` |

- The film of January 2026 is overcast and close to neutral. The company photo of April 2026 is graded orange: use it for shapes only.
- **Leave out both Skyservice signs**: the lettering over the doors and the orange mark beside them.

### At night

In the dusk film of December 2026:

- the wide upstairs windows of both terminal parts glow **orange**, wall to wall: L\* 55, hue 45 as filmed, about 50 corrected by the pale block;
- **the lamps on arms over the hangar doors are the brightest points,** L\* 93 to 99, 0.75 m wide, nearly white, and wash the wall under them;
- the low windows in the leaves show L\* 39 to 49;
- the ground floor under the balcony is lit more weakly, L\* 28 to 31;
- both windows on the block's south side are dark;
- the hangar behind an open leaf is brightly lit, white.

No obstruction light was seen, and the obstacle file has no record for the building.

### What a controller would notice

1. **The one dark building in a pale row.** At 1,287 m it is about 4.5 degrees wide with the terminal and half a degree high.
2. The pale block between the dark hangar and the dark wing, with the wing's sloping roof beside it.
3. In reality the controller's eye is level with the ridge, within 1.1 m. In the app with terrain flattening on it stands 3.5 m over the ridge, since the drawn ground there lies about 2 m too low, so the roof is a thin pale strip. A post of the cab's glass hides the door front from the exact eye.
4. The door front is seen at 40 degrees off square, the south side at 50. The road side never is.

## Atlantic Aviation

### Present state

- Terminal in use since March 2026 ([Press Democrat](https://www.pressdemocrat.com/2026/04/29/atlantic-aviation-debuts-new-terminal-at-napa-county-airport/)), opened on 4 June 2026 ([company](https://www.atlanticaviation.com/news/atlantic-aviation-celebrates-grand-opening-of-new-fbo-and-hangar-facility-at-napa-county-airport-apc/)).
- The old terminal, 2,000 sq ft, was torn down in March 2026 ([AIN](https://www.ainonline.com/aviation-news/business-aviation/2026-06-05/atlantic-aviation-debuts-new-napa-california-fbo)). The survey had this from a search summary; the article says so.
- **Newest views**: the [dusk film](https://www.youtube.com/watch?v=E3TFD5r_JII&t=630s) of December 2026 from the ramp, the [helicopter film](https://www.youtube.com/watch?v=LLFCXvdY71I&t=1402s) of August 2026 from above on the road side.

### Local frame

- **u** along bearing **62.8**, toward the road, and **v** along **332.8**, toward the terminal, as at Skyservice. Zero is the centre of the hangar. Zero height is the hangar floor, about **9.7 m** elevation, within 0.3.
- The hangar doors look along 242.8. The terminal stands at the north-west end, the shop row along the road side.

### Hangar and shop row

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Hangar | u -22.86 to 22.86, v **-39.62 to 39.62** | | P; M |
| Eaves | v -39.62 and 39.62 | **10.95 m** | M |
| Ridge, along u | v 0 | **13.45 m** | M |
| Door opening, ramp side | u -22.86, v -34.5 to 34.5 | **8.53 m** if the doors are 28 ft | M, I |
| Door leaves | ten, 6.9 m each | | M |
| **Eight windows** high on the road side | u 22.86, each 4.73 m wide, the first at v -30.2 to -25.5, then every 7.93 m | **6.0 to 7.95 m** | M |
| **Shop row** along the road side, a low lean-to, open at its south end | wall v -23.8 to 24.5, 6.8 m out from the hangar; roof v -32 to 27.7 | eave 3.95 m, joins the hangar at 4.4 m | M, within 0.5 m |
| Its eave overhang | about 1.5 m past its wall | | F |
| Doors in the shop row | about nine, single and in pairs | 2.2 m | F |

- **The hangar is 260 by 150 ft, 79.25 by 45.7 m**: that is exactly the published 39,000 sq ft. The films alone give a depth of 46.2 m, within 0.6 m. An earlier solution with fewer photos gave 43.2 m.
- The published 3,100 sq ft of shops and offices are 13 percent under the 48.3 by 6.8 m of the row's outside walls.
- The roof is one low gable, 3.6 degrees, with a pale ridge cap. The published 2,000 sq ft of solar panels were not seen on either roof in August 2026.
- All walls are white upright ribbed metal. The shop row and the terminal stand on a base of split-faced concrete block, about 1.2 m high at the shops. The same block stands beside the hangar door at the front's south end, up to 3.05 m, 5.5 m under the door's head (M, the company's day photo). The dusk film of December 2026 shows the same stone at the north end.
- **A tan-grey rail runs along the top of every door leaf,** 0.45 to 0.65 m high (M, both films). In the day photo it measures L\* 68 beside a leaf of 89.
- **South side** (v -39.7): seen in no usable view. UNCONFIRMED.

### Terminal

One storey under one long roof that falls from the hangar to its outer eave. This table is the first measurement; the [brief](../briefs/kapc-hangars.md#terminal-1) has the parts again, with the drop-off canopy up to 5 m farther out.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| **Roof** | u **-29.2 to 22**, v 39.7 to **62.7** | **7.75 m** at the hangar, **6.35 m** at the outer eave | M |
| Roof edge | | about 0.6 m deep, with beam ends under it every 5 m or so | F |
| Outer wall | v about 60.5, u about -20 to 20 | under the roof | M |
| Overhang at the ramp end | u -29.2 to about -25 | | M, F |
| **Chimney** through the roof | centre u -10, v 61, about 3 by 2.5 m | top **8.05 m**, a flat cap | M; size F |
| Ramp end, wall | u about -25, v 40 to 59 | | M, within 2 m |
| Main doors to the ramp | v about 52, timber-coloured surround, two storeys of glass | up to about 6 m | F |
| Windows beside them, ramp end | v about 41 to 51, tinted, over a block base | 1.2 to 3.5 m | F |

- **Outer wall**: groups of glass between white ribbed bays, in two rows, 2.1 to 4.2 m and 4.5 to 5.3 m high. They stand at u 14.7 to 10.3, 2.7 to -1.8, -3.7 to -8.5 and -10.9 to -19.8 (M). A lower group without the top row stands between the first two.
- **Road end**: a recess with the glass entrance at about u 8, v 47 to 51, block walls beside it, and a deep curved edge of roof over it (F).

### Drop-off canopy

A separate roof over the drive, in front of the entrance.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Four block piers, about 1.6 m square | (31.2, 51.6), (31.0, 43.6), (16.4, 52.5), (16.0, 44.6) | 2.3 m | M; size F |
| Dark steel posts on them | the same | up to about 4.7 m | M |
| Deep dark beams on the posts | along u, past the piers at both ends | 4.7 to 5.6 m | M |
| Roof, thin, slightly folded | u about 13 to 36, v about 42 to 56 | 5.6 to 6.2 m | M, within 2 m |
| Fifth, taller pier under the terminal's own roof corner | (13.7, 55.8) | pier 3.5 m, post to 6.3 m | M |

### Position

| Point | Value | From the tower |
|---|---|---|
| Hangar centre: use this as the origin | **38.216782, -122.272491** | 1,169 m at bearing 29.8 |
| `rotation` for a model with +X along u | 62.8 | |
| Ground in 2023, before the building | 9.1 m on the ramp side, 9.3 m on the road side, 9.9 m at the south end | L |

- The place is good to 1.7 m across the view from the taxiway and to 4 m along it.

### OpenStreetMap

| Id | Tags | Covers | What to do |
|---|---|---|---|
| way/470726190 | aeroway=hangar, building=yes, no height | an old building, 46 by 10.6 m, 5 m high in 2023 (L), 5 m in front of the new doors | **hide: gone** |
| way/470726191 | building=yes, no height | a shed, 8 by 5 m, 16 m off the hangar's south corner | **hide: gone** |
| ways 470726184 to 470726189 | aeroway=hangar, building=yes | hangars south of it | keep. They stand in August 2026 |

- **The new building is not mapped**, so the model brings all of it.
- Both sheds were drawn into the films of August and December 2026 with the solved cameras. Their places are empty apron.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Walls | `#E8E8E7` sun, August 2026; `#53677F` in blue shade; `#DDE5F7` in the company's day photo, which is blue | white `#E4E5E3` |
| Hangar roof | `#B0B6C1`, August 2026 | pale grey `#C3C5C6` |
| Terminal roof | `#B7BAC3` | the same |
| Canopy roof | `#CAD0DD` | the same, or a little lighter |
| Block base, piers | `#CBC2B1` sun | warm grey-beige `#C9C0B0` |
| Beams, posts, soffits | `#585651` | dark bronze-grey `#4A4744` |
| Window frames | | near black `#3A3C3E` |
| Door surround and lobby ceiling | | brown timber `#8A5A3A` |

- **Roof edges:** L\* 63 in sun beside a wall of 89 (day photo); 44 in shade beside 29 to 33 (October 2025); pale warm grey.
- The paints in this table are first guesses. Those set in the app are in the [brief](../briefs/kapc-hangars.md#materials).
- **Leave out the Atlantic signs and the "2100" on the hangar.**
- [Atlantic's day photo](https://www.atlanticaviation.com/media/sq4b0jq2/02_apc_back_exterior_day.png) shows the ramp end of the terminal and the door front from close by. It carries no date.

### At night

- Road side, from the [dusk photo](https://www.atlanticaviation.com/media/m52lbcko/01v2_apc_front_exterior_dusk.png): white lamps under the shop row's eave, evenly spaced; downlights in the canopy; white wall lamps between the terminal's window groups; the lobby glows near white through all its glass.
- Two more lamps burn in the same photo: on the shop row's north end wall at u 26.4, 3.5 m high, and on the hangar's north wall at u 22, 3.6 m high (M).
- The high hangar windows are lit, white and pale yellow. The three northern doors of the shop row show light.
- Ramp side, from the [dusk film](https://www.youtube.com/watch?v=E3TFD5r_JII&t=630s): a row of four warm lamps over the hangar doors, about 9.35 m high and 18 m apart, at v 27.65, 10.2, -7.9 and -26.5 (M); two lamps on the terminal's end wall; an orange glow behind the main doors.
- In the film of December 2026 the ramp windows are nearly dark and the board over the main door is the brightest glow. In the dusk photo the glass is near white with a faint green, hue 118 to 178, and not amber.
- The very bright group of four lamps at the door's north-west jamb looks like a mobile floodlight. Leave it out.
- No obstruction light was seen, and the obstacle file has no record for the building.

### What a controller would notice

1. **The largest white wall on the field**, 79 m long at 1,169 m. Building and terminal together are about 5.5 degrees wide and 0.7 degrees high.
2. The low gable line. In reality the ridge stands about 0.5 m above the controller's eye; in the app with terrain flattening on it lies 1.8 m under it.
3. The terminal is a low dark-edged strip at the left end, half hidden by the hangar. The canopy, the shop row and the road entrance are behind the building and never seen from the cab.
4. Parked jets stand in front of it in every film.

## Planned works

| Work | State and date | Source |
|---|---|---|
| **New control tower** | "planning to replace the aging tower with a new facility designed for better visibility". **No site, height or date found.** Napa is not on the FAA's list of towers pending replacement | [county FAQ](https://www.napacounty.gov/m/faq?cat=145), a version dated 24 October 2025; [FAA list, 15 May 2026](https://www.faa.gov/air_traffic/nas/atc-facility-replacement) |
| The same | named among California towers in poor condition | [Senator Schiff's letter, 23 July 2026](https://www.schiff.senate.gov/news/press-releases/news-sen-schiff-urges-faa-to-deploy-funds-to-update-aging-infrastructure-at-california-airports-prioritize-critical-safety-upgrades/) |
| Both operators' new buildings and fuel farms | complete | [county](https://www.napacounty.gov/2464/Construction), read 26 December 2026 |
| New pavement on the north apron | early spring to summer **2027** | the same |
| Demolition of "1970's era flight training classroom spaces and derelict hangar", with a rebuilt terminal | asked for in the grant plan for 2026, not funded as far as found. Probably 2000 Airport Road, which is not in the set (I) | [grant plan, 20 February 2026](https://govtribe.com/file/government-file/apc-2027-2037-acip-dot-pdf-1), read as a search extract |
| Hangars A1 to A4 and the "1950 hangar": demolition or a new roof | listed for 2028 | [county building plan 2025 to 2030](https://www.napacounty.gov/DocumentCenter/View/3240/Capital-Improvement-Plan-PDF), read as a search extract |

No planned demolition or rebuilding of Skyservice or Atlantic was found, and none of the tower with a date.

## Silhouette check

Longitude and latitude, elevation, focal length and image size in pixels. The picture centre is the optical centre unless a shift is given. "Lean" is how far an upright line tips to the right in the picture.

| Photo | Camera | Elevation | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower**: [take-off film](https://www.youtube.com/watch?v=EMIW3zDwK0Y&t=852s) at 852 s | 38.209607, -122.276632 | 74.6 m | bearing 258.2, 12.7 down | 2098, 3840 x 2160; centre shifted 148 right, 52 up; bowed, see below | -0.3 |
| **Atlantic, from above**: [helicopter film](https://www.youtube.com/watch?v=LLFCXvdY71I&t=1402s) at 1402 s | 38.221017, -122.268219 | 100.5 m | bearing 183.9, 7.7 down | 2097, 3840 x 2160; centre shifted 149 right, 52 up; bowed | -2.4 |
| **Atlantic, road side**: [dusk photo](https://www.atlanticaviation.com/media/m52lbcko/01v2_apc_front_exterior_dusk.png) | 38.217560, -122.272418 | 13.7 m | bearing 202.8, 3.0 down | 894, 1600 x 480; centre shifted 41 right, 73 down | 0.1 |
| **Skyservice, terminal and doors**: [20 October 2025](https://www.pressdemocrat.com/wp-content/uploads/2025/10/NBJ-L-Skyservice-102725-04.jpg) | 38.218525, -122.274432 | 11.4 m | bearing 101.8, 2.6 up | 2791, 4032 x 3024 | 0.2 |
| **Skyservice, door front**: [company photo](https://www.skyservice.com/wp-content/uploads/2026/04/napa-hangar.jpg) | 38.217883, -122.274139 | 11.4 m | bearing 38.8, 1.7 down | 1383, 1920 x 960; centre shifted 25 left, 318 down | -1.0 |
| **Skyservice, from above**: [helicopter film](https://www.youtube.com/watch?v=LLFCXvdY71I&t=1396s) at 1396 s | 38.223052, -122.268383 | 111.1 m | bearing 184.8, 9.3 down | 2097, as at 1402 s | -1.3 |

- **The helicopter's lens bows straight lines.** Multiply a point's distance r from the shifted centre by 1 - 0.254 r² + 0.069 r⁴, with r in focal lengths.
- **Check points, tower, 852 s**: roof rim corner at bearing 346.6 on pixel 874, 974, and at 130.6 on 805, 980; deck corner at 58.6 on 837, 1022; foot of that corner on 847, 1122.
- **Check points, Atlantic, 1402 s**: eaves at the road side 3186, 1015 and 3456, 1044; ridge ends 3319, 1020 and 3385, 1004; terminal roof's outer corners 3538, 1075 and 3603, 1051.
- **Check points, Atlantic, dusk**: eaves 130, 197 and 584, 107; ridge 269, 136; far eave corner 1045, 180; terminal roof's outer corners 1069, 198 and 1389, 241. In this photo the hangar's eaves lie at 20.7 m and the ridge at 23.0 m elevation, 0.2 m under the table.
- **Check points, Skyservice, October 2025**: south eave corner 3404, 1376 and its foot 3411, 1701; ridge 2880, 1256 by the table, 2908, 1263 in the photo; top of the block 1805, 1040 and 2283, 1120; south corner of the balcony deck 2505, 1471.
- **Check points, Skyservice, company photo**: ridge 1223, 479 by the table, 1284, 466 in the photo; top of the block 329, 554 and 516, 535; south corner of the balcony deck 413, 692.
- **Check points, Skyservice, 1396 s**: eaves at the road side 3231, 995 and 3412, 1019; ridge ends 3320, 1002 and 3396, 984; far south eave corner 3312, 978.
- The tables' sizes were drawn over the last five of these photos with these cameras. Eaves, ridges, block, wing, balcony, windows, piers and chimney lie on their edges to the eye. The drop-off canopy's roof is up to 2 m off, and the shop row's north-west end up to 3 m.
- **The cameras of the two groups were solved again for the [brief](../briefs/kapc-hangars.md#stills),** which gives them in each group's own frame. With them the Skyservice ridge lies in the middle in every photo. The check points above belong to the older cameras.
- Drones and helicopters: the Atlantic dusk photo was taken from about 4.4 m above the ground, higher than a person stands. The solution would not fit at eye level.

## Where sources disagree

| Point | Sources | Which wins |
|---|---|---|
| Tower's height | 86 ft (obstacle file); roof rim measured at 19.0 m | both: 86 ft is to the whips |
| Tower's age | 1940s (caption of 2008), 1964 (county brochure, as given in the survey), 1965 (123ATC, historical society) | about 1965 |
| "Low annex" at the tower | survey; lidar shows trailers and a sloping foot | lidar |
| "No ground photo was found" of the tower | survey; two photos of the 1960s and four films show it | the films |
| "No disused older tower found" | survey; a small old cab with aerials stands on the hangar roof at 2000 Airport Road ([clip](https://www.youtube.com/watch?v=GEMuCrIWBuQ); 19.3 m elevation in the lidar) | the clip. Whether it was the field's tower was not found |
| County terminal | survey: demolition not confirmed; Register: pulled down in 2024 | gone |
| Skyservice's size | "60,000 sq ft terminal and 40,000 sq ft hangar" (Press Democrat); 60,000 in all with 40,000 of hangar (company, MP Drafting) | 60,000 in all |
| Skyservice's wall ribs | level (MP Drafting); upright on the hangar in every photo | the photos |
| Atlantic hangar's depth | 46.2 m in the films, within 0.6 m; 45.7 m from the published area | the published area |
| Field elevation | 35.5 ft (AirNav), 11 m (Wikimedia Commons) | the same figure |

## UNCONFIRMED

| Open point | Build meanwhile |
|---|---|
| Tower: ground the app draws, and so the manifest's height | measured: 12.3 m, see "Eye height" |
| Tower: cab floor and eye height | floor about 15.0 m, eye 16.5 m above the tower's ground, within 0.3 |
| Tower: posts and number of panes in the cab today | two panes to a side, one post in the middle |
| Tower: faces at 166.6 and 238.6 close up, and the entrance | smooth, slots at the corners, a ledge and a lamp each, no window; on 166.6 the entrance and louvres of about 1965 |
| Tower: number and place of the whips, and any at 26.2 m | six whips, tips 20.8 to 22.6 m, 1 to 3 m from the axis |
| Tower: any lamp at night | none |
| Both hangars: place on the ground, 1.5 m and up to 4 m | as given, then compared with the films from the taxiway |
| Skyservice: road side of the terminal: windows, door, canopy posts | dark ribbed wall, four windows upstairs, a glass door under the canopy, three posts |
| Skyservice: how far the block reaches back beside the hangar | to u -4 |
| Skyservice: hangar's road and south walls close up | plain ribbed walls, no openings |
| Atlantic: hangar's south wall | plain white ribbed wall |
| Atlantic: rhythm of the door leaves | ten, 6.9 m each |
| Atlantic: ramp end of the terminal in detail | as in the day photo: block base, tinted glass, white ribbed wall above |
| Atlantic: height of the hangar floor above the sea, 9.3 to 9.8 m | 9.7 m |

- **Not modelled by ruling or by choice**: light masts, signs, fences, planting, vehicles, the new fuel farms and the trailers at the tower.
- Read only as search extracts: the county FAQ, the grant plan, the county building plan and the AIN article. No size used here rests on them.

## References

Links only. The photos and films are under their owners' rights and are not committed.

| Link | Shows | Date |
|---|---|---|
| [USGS lidar CA_NorthCoastRanges_2_B23](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_NorthCoastRanges_2_B23/ept.json) | **the tower**, neighbours of the new buildings | September and December 2023 |
| [USGS lidar CA_NoCAL_Wildfires_B5b_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_CA_NoCAL_Wildfires_B5b_2018/ept.json) | the tower, as a check | 25 January 2019 |
| NAIP aerial photos of [2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/38122/m_3812254_ne_10_060_20240520.tif) and [2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/38122/m_3812254_ne_10_060_20220518.tif) | tower's roof and surroundings, old outlines | 20 May 2024 and 18 May 2022 |
| [Bell 429 take-off](https://www.youtube.com/watch?v=EMIW3zDwK0Y&t=852s) | **the tower from close by**, from 841 to 853 s | published 25 June 2026 |
| [Bell 429 arrival](https://www.youtube.com/watch?v=LLFCXvdY71I&t=1402s) | **both new buildings from above**, 1385 to 1406 s | published 20 August 2026 |
| [PC-24 landing](https://www.youtube.com/watch?v=FImj3fDXhw0&t=593s) | both from the runway, 575 s on; tower at 560 s | published 28 August 2026 |
| [Cirrus landing at dusk](https://www.youtube.com/watch?v=E3TFD5r_JII&t=630s) | **newest view: both ramp sides with lamps**, 624 to 644 s | published 21 December 2026 |
| [Clip from the ramp](https://www.youtube.com/watch?v=GEMuCrIWBuQ) | Skyservice's terminal from the south, 2000 Airport Road | published 26 January 2026 |
| [PC-24 taxi](https://www.youtube.com/watch?v=LDa-4OKsM-Q&t=4232s) | the tower's west side, 4222 to 4238 s | published 23 April 2026 |
| [FAA "From the Flight Deck"](https://www.youtube.com/watch?v=7j0uN0MBXts&t=291s) | the tower from the runway, small | published 23 November 2021 |
| [Press Democrat on Skyservice](https://www.pressdemocrat.com/2025/10/21/skyservice-opens-luxury-jet-center-at-napa-county-airport-amid-major-expansion/) | **terminal and door front**, 12 megapixels | photo of 20 October 2025 |
| [Skyservice](https://www.skyservice.com/blog/hangar-office-and-restaurant-space-for-lease-at-napa-county-airport-kapc/) | door front in evening light | 8 April 2026 |
| [MP Drafting](https://mpdrafting.com/insights/skyservice-napa-hangar-aep-span-metal-panel-shop-drawings/) | panel makers and colours, four more photos | 22 October 2026 |
| [Atlantic's Napa page](https://www.atlanticaviation.com/location/APC) | **road side at dusk**, ramp end by day | undated, read December 2026 |
| [Centrex](https://www.centrex.cc/kapc_atlantic) | rendering only, not used | undated |
| [Tower about 1965 to 1970](https://hub.catalogit.app/napa-county-historical-society/folder/entry/control-tower-napa-county-aiport.-1) and [its steel frame](https://hub.catalogit.app/napa-county-historical-society/folder/entry/control-tower-under-construction-at-the-napa-county-airport-1965.) | cab panes, corner slots, entrance | about 1965 |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) | tower's tip height; no record for the new buildings | file of 22 December 2026 |
| [AirNav KAPC](https://www.airnav.com/airport/KAPC) | field elevation, tower hours, beacon | read 26 December 2026 |
| [Grand jury report](https://www.napa.courts.ca.gov/system/files/under-radar-saga-bring-napas-airport-21st-century.pdf) | history of the buildings, the flight school at 2000 Airport Road | 21 June 2022 |
| Copernicus Sentinel-2, scenes of 27 July to 21 December 2026 | where the two new roofs lie, 10 m pixels | 2026 |
