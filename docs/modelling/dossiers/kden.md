# KDEN modelling dossier

Denver International as it stands: the control tower beside Concourse C (built 1991 to 1992) and the Jeppesen Terminal with its tent roof (opened 28 February 1995). Issue TC3D-468 (Model KDEN scenery).

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **A** is measured on the aerial, **M** is measured in a photo whose camera was solved from the lidar, **F** is estimated from a photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar, two surveys that agree within 0.03 m in height**: [USGS 3DEP CO_Eastern_B2_QL1_Central_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CO_Eastern_B2_QL1_Central_2018/ept.json), flown over both buildings on **9 May 2018**, and [CO_DRCOG_2_2020](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CO_DRCOG_2_2020/ept.json), flown on **31 May 2020**. They hold about 12 to 14 and 4 returns a square metre. No newer survey was found in the public set.
- The 2018 file marks everything above about 66 m on the tower as noise (class 18). Those 5,900 returns are good and are used here: anyone who filters them out loses the tower's top.
- **A roof edge reads up to about 0.3 m too wide in the lidar**, since the laser spot is that broad. Heights are good to about 0.1 m.
- **Aerial**: [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), Vantor image of **8 November 2025**, 0.34 m pixels, stated accuracy 8.5 m. Zoomed in to its 15 cm level it is an older one, of 9 June 2025.
- **Web Mercator is stretched**: distances taken from the lidar files were corrected for the ellipsoid (0.14% east-west, 0.26% north-south). Without that the mast spacing comes out at 18.33 m, not 18.29.
- **Elevations** are in the lidar's own datum, NAVD88 by 3DEP practice.
- **OSM** ids, tags and geometry were read from Overpass on 24 December 2026.

### How the photos were measured

| Photo | Used for | Misfit |
|---|---|---|
| [Tower top from the south-south-east, 11 December 2016](https://www.flickr.com/photos/kenjet/37627450995) | cab, skirt, balcony, flare | about 1 pixel, 0.05 m |
| [Tower from the south, March 2018](https://commons.wikimedia.org/wiki/File:DEN_Air_Traffic_Control_Tower.jpg) | shaft joints, base building | about 1 pixel, 0.1 m |
| [Terminal from the west-south-west, 3 September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_Jeppesen_Terminal,_Denver_International_Airport_%282025%29.jpg) | caps, spires, west front, north wing | about 2 pixels, 0.25 m |
| [Terminal from the hotel, 29 September 2019](https://commons.wikimedia.org/wiki/File:Denver_International_Airport_Main_Terminal_at_dusk_1.jpg) | south glass walls | 0.3 to 0.5 m |

- The two tower photos check each other: they put one panel joint at 73.12 and 73.13 m and the radome's crown at 101.8 and 101.6 m, against 101.6 m in the lidar.
- Older photos give shape only. The present state is judged from the 2025 and 2026 views named below.

## Control tower

### Present state

- Newest views: [whole tower from the south, 25 June 2026](https://www.flickr.com/photos/ian_e_abbott/55455033092/), nearly the same standpoint as the 2018 photo; [dusk, 8 December 2025](https://www.flickr.com/photos/200617218@N06/55012016942/); [from the south-east, 20 September 2025](https://www.flickr.com/photos/orange27/54941930662/); the aerial of 8 November 2025.
- **Nothing outside has changed.** Form, cladding, radome and antennas in June 2026 match 2016, 2018 and 2022.
- The FAA's [modernization contract](https://sam.gov/opp/21fbb076df274e6c9ad82edacd9f1a74/view) (amended August 2022) is nearly all interior. Its one outside item near the top is "repair and refinishing of the exterior soffit at the ATCT Junction Level". No scaffold shows in any photo since.
- Concourse C beside it is unchanged at the tower. Its next extension, 11 gates at the far west end, is [in design](https://cdn.flydenver.com/app/uploads/2026/12/08085120/26-10-27_508_DEN-Executive-Summary_Final_v9_ADA.pdf) (Master Plan summary, September 2026).

### Local frame and overall form

**u** runs east and **v** north from the shaft's axis. Zero height is the pavement at the tower, 1635.87 m.

A plain eight-sided concrete shaft flares near the top into a collar. The collar holds a dark ring of balconies under a sloping concrete skirt, and a small dark eight-sided cab stands on the skirt with a white bowl-shaped radome on top. The tower is close to symmetrical about both axes.

Every level is a square with cut corners: four **main sides** (north, east, south, west) and four narrower **corner sides**. In the table, "half width" is axis to main side and "half length" is half the length of a main side.

### Dimensions

| Part | Height | Half width | Half length | Basis |
|---|---|---|---|---|
| Whip antennas, tallest | 102.2 m | | | M |
| Radome crown | 101.6 m | | | L, both surveys |
| Radome, widest | 101.0 m | radius 2.85 | | L, M |
| Radome foot and neck | 100.0 to 98.7 m | radius 2.1 | | M |
| Penthouse roof | 98.65 m | 3.9 | 1.8 | L, M |
| Cab rim, top of the dark fascia | 96.9 m | 6.0 | 3.6 | L height; M width |
| Cab roof deck inside the rim | 95.9 m | 5.1 | | L |
| Glass head | 94.6 m | 5.47 | 3.4 | M |
| Glass sill | 92.2 m | 5.04 | 3.15 | M |
| Foot of the cab, at the skirt | 91.5 m | 4.9 | | M |
| Skirt, top edge | 91.5 m | 6.0 | 4.0 | L, M |
| Walkway hidden behind that edge | 90.4 m | | | L |
| Skirt, lower edge of the slope | 89.1 m | 9.4 | 4.05 | L, M |
| Skirt fascia, foot | 88.2 m | 9.35 | 4.1 | M |
| Balcony parapet, top | 85.5 m | 9.05 | 4.15 | L, M |
| Balcony parapet, foot; the flare starts here | 84.5 m | 9.0 | 4.1 | M |
| Shaft, 74 m down to the ground | | 5.13 | 4.2 | L, 1,033 returns |

- **Published height**: 327 ft (99.7 m), [Pueblo Chieftain, 3 July 1994](https://www.chieftain.com/story/special/1994/07/03/waiting-in-wings/9060969007/) and [Skyscraper Center](https://www.skyscrapercenter.com/building/dia-control-tower/11812). It lies between the penthouse roof and the radome crown, and its end points are not stated. Use the lidar.
- The FAA obstacle file gives 337 ft (102.7 m) above ground, 5,704 ft above sea level, accuracy 1A, record 08-000781 in the [Daily DOF](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP). That is the tips of the whips.
- **Two widths for the top**: the lidar gives 6.23 m for the rim and 9.56 m for the skirt, the photos 5.96 and 9.35. The photos are nearer, because the laser widens an edge.

**The flare**, half width of a main side by height (M, mean of the west and east outlines, which agree within 0.1 m):

| Height, m | 84.5 | 84 | 83 | 82 | 81 | 80 | 79 | 78 | 77 | 76 | 75 | 74 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Half width, m | 9.0 | 8.55 | 7.85 | 7.3 | 6.8 | 6.35 | 6.0 | 5.75 | 5.55 | 5.35 | 5.25 | 5.13 |

- The main sides keep their length all the way up (half length 4.1 to 4.2 m). Only the corner sides widen, from 1.3 m to 6.9 m, so the flare is made of eight curved strips, not a cone.

### Cab

- **Glass is only the lower half of the dark band.** Above the heads a dark panelled fascia goes on to the rim in nearly the same slanting plane. From across the field the whole band reads as black.
- **Panes**: 16. Three on each main side, one on each corner side (2016 and 2025 photos). The mullions on a main side stand at u -1.05 and 1.0. Metal posts mark the eight corners.
- **Lean**: outward, 0.43 m over 2.4 m of height, about 10 degrees (M).
- A plain dark strip about 0.6 m high runs under the glass down to the skirt.
- **Roof gear** (June 2026 photo): two pale air-conditioning units, each 1.0 by 0.7 m, on the south side of the penthouse; whips on the rim.
- **Whips** to about 102.2 m at u, v: -5.7, -3.0; -3.4, -5.6; 3.4, -5.6; 5.5, -3.3; 5.5, 3.8. Shorter ones to 100 m at -3.0, -5.6 and 5.6, -2.3 (M). The north side was not seen.

### Balcony ring

- The four main sides are open: a recess from 85.5 to 88.2 m with a dark window wall at the back and a glass railing up to 86.4 m (M). Cameras, small dishes and two white panel antennas stand in it.
- The four corner sides are closed with smooth near-black panels, set back slightly from the concrete.
- An antenna frame reaches about 3 m out from the west and the east side, between 84 and 88 m.

### Shaft

- Precast concrete panels: over cast concrete up to 240 ft (73 m), over steel above that, P FAA contract. The line at 73.1 m is where the flare begins.
- **Level joints** every 3.65 m (12 ft) (M). A stronger dark line, a cable on small brackets, runs round the shaft at 73.1, 55.1, 36.9 and about 18.6 m.
- **Upright joints** on each main side at 0, 1.7 and 3.4 m either side of the middle, with a narrow edge strip beyond. Each corner side has one in the middle (M).
- Panels differ slightly in tone. A pale upright mark stands on the south side at u 0.4, from 77.0 to 80.8 m.
- The shaft has no windows on the south, east or west side. The north side was not seen.

### Base building

| Part | Value | Basis |
|---|---|---|
| Main block | u -12.8 to 12.7, v -31.6 to -8.2; roof 12.25 m, parapet 13.0 m | L |
| Glass band round it | 9.3 to 12.8 m, three rows, panes 2.43 m wide; the lowest row is split in two | M |
| Wall below | plain precast, small square windows 1.1 m wide from 5.6 to 6.7 m | M |
| Plant block on the south side | u -6.9 to 7.3, v -38 to -31.6, 5.6 m high; the middle, u -1.6 to 4.6, 7.0 m | L, M |
| Plant yard wall | round u -13.1 to 11.9, v to -40.5; 3.4 m high | L, M |
| Low deck round the shaft | u -9.6 to 9.6, v -8 to 9.5; 3.9 m high, corners cut on the north side | L |

- The shaft rises straight through the low deck, behind the main block and clear of it.
- **Concourse C** stands just north of the deck: its white wall begins at v 9.5 to 10 with a roof 12.7 m high (L). The gap to the shaft is 4.5 m.

### Position

| Point | Value | Basis |
|---|---|---|
| Shaft axis at ground level: use this as the origin | 39.862451, -104.673677 | L, good to 0.3 m: the two surveys put it 0.4 m apart |
| Main axis | 0 degrees (true north) within 0.6 | L; the base building fits -0.1, the shaft 0.1 |
| Cab centre | on the shaft axis within 0.2 m | L, M |
| Ground at the tower | 1635.87 m, between 1635.75 and 1636.07 within 30 m | L; the FAA obstacle file implies 5,367 ft (1635.9 m) |
| Field elevation | 5,433.8 ft (1656.2 m), surveyed | P FAA data of 24 December 2026, on [AirNav](https://www.airnav.com/airport/KDEN) |

**The tower's ground is 20.3 m below the field elevation.** The app stands the camera on the field elevation and the model on the terrain, so this gap must come off the camera height. At KSFO it was 1.0 m and at KLAX 6.8 m. The app's own airport table holds 5,431 ft (1655.4 m), which makes the gap 19.5 m there.

### Eye height

**Use 92.8 m above the tower's ground, 1728.7 m elevation.** The estimate is good to about 0.5 m.

- The glass sill is at 92.2 m (M). With a sill 0.9 m above the floor (I) the cab floor is at 91.3 m.
- The FAA sets observer height at 5 ft (1.52 m) above the cab floor for siting, in [Order 6480.4C](https://www.faa.gov/documentLibrary/media/Order/Order_6480.4C.pdf).
- Cross-check: at 91.3 m the cab's outline encloses about 88 sq m. The published cab floor is 850 sq ft (79 sq m, Pueblo Chieftain and the [electrical contractor](https://ludvikelectric.com/project/dia-faa-control-tower/)), which fits inside it with walls 0.25 m thick.
- **For the manifest**: 1728.7 less the field elevation is **72.5 m** on the published 5,433.8 ft, or 73.3 m on the app's 5,431 ft.
- The bundled 102.7 m is the obstacle file's 337 ft, and the older table's 99 m is the published height. Both are wrong for eye level.
- **The bundled position is wrong too**: 39.862428, -104.673633 is the obstacle file's point, 4.6 m south-east of the axis. That is at the cab's glass. Put the eye on the axis.
- No published cab floor or eye height was found.

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/1121488193 | building=yes, man_made=tower, tower:type=aircraft_control, height=99 | the tower as a round post 6 m across, 4.9 m north-north-west of the real axis |
| way/1121488192 | building=yes, no height | the base building only, u -14.9 to 11.7, v -29.7 to -5.4: 2 m too far north |

- **Hide** both. Neither covers anything else.
- The low deck and the plant yard are not mapped, so the model must bring them.

| Neighbour that stays | What it is | Distance |
|---|---|---|
| way/81294907 | Concourse C, building:levels=2, no height; the whole concourse | OSM begins it at v 11.5, the real wall at v 9.5 to 10 |

- Nothing overlaps the model. A strip of open ground 1.5 to 2 m wide will show between the deck and the drawn concourse. The model's deck can run on to v 11.5 to close it.
- The real concourse steps up behind the tower to about 24 m (L). OSM will draw it flat.

### Materials and colours

Hex values are judged from photos under mixed light, not measured colour.

| Part | Material | sRGB |
|---|---|---|
| Shaft, flare, skirt, base walls | smooth precast concrete, **warm tan-beige**, fine dark joints | `#A8978A`; `#86766A` in the overcast June 2026 photo, `#C3B3A9` in the sun of July 2022 |
| Skirt slope, facing the sky | the same | `#A28D7D`, overcast |
| Cab fascia, penthouse | ribbed dark brown-grey metal | `#35383A`; `#475755` in sun, `#1E2029` overcast |
| Balcony corner panels | smooth, near black | `#2B2D30` |
| Cab glass | dark, neutral to blue-green | `#1E252B`; it mirrors the sky from some sides |
| Base building glass | dark blue-green, thin pale mullions | `#1F292A` |
| Radome | white | `#E8EAE8` |
| Base roof | beige-grey | `#90867B` |
| Plant block | grey metal louvres | `#626568` |

The [2018 photo](https://commons.wikimedia.org/wiki/File:DEN_Air_Traffic_Control_Tower.jpg) shows the concrete neutral grey, but its colours are heavily processed. The photos of 2016, 2022, 2025 and 2026 all show it warm.

### At night

- **The shaft is not floodlit.** On 8 December 2025 only the lowest 15 m catch yellow light from the apron, and the rest is dark brown against the sky.
- The cab is dark, with one or two small white lights inside. The base building's glass band has a few lit panes.
- **Obstruction lights**: red twin lamps on short poles at the corners of the penthouse, about 99.8 m up. Two are placed by both photos: u -2.9, v -2.8 and u 2.8, v -2.8 (M). A third stands near u 2.8, v 3.4, and a fourth at the north-west corner is likely (I).
- Three red lamps are lit at once in the December 2025 photo. Two show, the first time faintly, in stills of [18:57:50](https://commons.wikimedia.org/wiki/File:Denver_International_Airport_Main_Terminal.jpg) and [18:58:45](https://commons.wikimedia.org/wiki/File:Denver_International_Airport_Main_Terminal_at_dusk_1.jpg) on 29 September 2019. The obstacle file lists the tower as lit red.
- That points to steady lamps, but stills cannot prove it, and no video was found. Whether they flash is UNCONFIRMED. Burn them steadily, as the look guide says.

### What a controller would notice

1. The black cab, small and sharp, over a wide pale collar: dark, light, dark, light from the top down.
2. The white bowl of the radome on top.
3. The flare: a straight shaft for three quarters of its height, then a quick curve out to nearly twice its width.
4. The warm tan of the concrete beside the white concourse.
5. From inside the cab, only the skirt's edge and the whips are near. The terminal's tents stand due south, 1.45 km off and with their tops 40 to 50 m below eye level.

## Jeppesen Terminal

### Present state

- Newest outside views: [the whole roof and the hotel from the east, 11 October 2026](https://www.flickr.com/photos/geoclio/55677139718/); the aerial of 8 November 2025; [oblique aerial of 3 September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_Jeppesen_Terminal,_Denver_International_Airport_%282025%29.jpg). Inside: [4 August 2026](https://commons.wikimedia.org/wiki/File:Denver_Int%27l_August_2026.jpg).
- **The outside is complete and unchanged.** All 17 pairs of peaks stand, white and clean, with no scaffold, crane or cover in any of these views. They match the 2018 and 2020 lidar.
- **The Great Hall works are inside.** They run to the [end of 2027](https://www.flydenver.com/press-release/denver-international-airport-unveils-newly-transformed-north-end-and-returns-iconic-artworks-to-the-great-hall/) (release of 22 October 2026, read as a search extract). West Security opened in February 2024 and East Security in [August 2025](https://en.wikipedia.org/wiki/Denver_International_Airport), the north end in October 2026.
- The last phase had spent 58% of its budget by December 2026 ([dashboard of 7 December 2026](https://cdn.flydenver.com/app/uploads/2026/12/07132914/DEN-Great-Hall-Dashboard_2026-12-07.pdf), an extract). Nothing found says that the shell, the glass walls or the kerb canopies change.
- **The fabric is the original, over 30 years old, and due for replacement.** The airport's own contract papers say it ["must be replaced"](https://denver.thebadger.news/articles/2026-08-27-denver-airport-roof-contract-aging-fabric-repair-sequence) (August 2026). The work is [projected for 2027 to 2030](https://www.lhvc.com/story/2026/04/01/news/denver-international-airport-securing-the-future-for-its-iconic-roof/11852.html) (April 2026). No sign of it shows in the October 2026 photo.
- A **North Terminal Expansion** is planned: a [management contract was let in 2026](https://www.newswire.ca/news-releases/joint-venture-atkinsrealis-and-h-j-russell-amp-company-selected-to-advance-denver-international-airport-north-terminal-expansion-809470015.html), with building from about 2028. There is nothing to model yet.

**What stands round it:**

- **Hotel and transit centre** at the south end, finished and standing in both lidar surveys. They were being built in 2014, when the two southern tips of the roof got [new anchors and foundations](https://www.birdair.com/birdair-contributes-once-more-to-denver-international-airport/). Do not use older photos for the south end.
- **A-Bridge** to Concourse A: standing and in use in October 2026 (the same release). Its [checkpoint is closed](https://www.9news.com/article/travel/denver-international-airport/tsa-dia-no-bridge-security/73-e78fbaaf-eeb6-43a2-b193-e0db73cf0118), which changes nothing outside.
- **East garage canopy**: at its south-east corner the fabric is off and the steel shows, in the November 2025 aerial. It is outside this model.
- Black hoarding boards with the airport's logo stood on the west departures road in September 2025. They are temporary: leave them out.

### Local frame and zero height

- **u** runs along bearing 90.53 (east), **v** along 0.53 (north). Zero is the middle of the main roof, half way between the two rows of masts and under the ninth pair.
- **Zero height is 1640.00 m elevation.** The ground is not level, so no single ground figure would serve. Heights below are metres above that zero, and some are negative.
- The mast pairs stand at v = 18.288 n, with n from -8 (south) to 8 (north).

| Surface | Height | Elevation |
|---|---|---|
| Departures road, Level 6, beside both long sides | 10.6 m | 1650.6 m |
| South plaza and arrivals road, Level 5 | 5.5 and 4.4 m | 1645.5 and 1644.4 m |
| Low decks beside the north end | 4.6 m | 1644.6 m |
| Lower commercial road, Level 4, seen through gaps in the side roof | -4.7 m | 1635.3 m |
| Earth beside the north wing | -6.3 to -4.8 m, rising to 5 m away from it | 1634 to 1645 m |
| Earth at the south-west and south-east corners | -11.5 m | 1628.5 m |
| Station level under the plaza | -14.4 m | 1625.6 m |

### The tent roof

- **34 masts in 17 pairs**, 60 ft (18.29 m) apart along the hall and 150 ft (45.7 m) across, P [Severud](https://www.severud.com/special-structures/denver-international-airport-jeppesen-terminal-roof/) and [IIBEC](https://iibec.org/publication-post/a-fabric-roof-for-denvers-new-airport-terminal-ten-years-later/). The lidar fits 18.28 m.
- **Eight peaks are taller, in two groups of four**: pairs n = -3 and -2, and n = 2 and 3. Both end pairs, n = -8 and 8, are lower. Severud's text says "two pairs" are tall. The lidar and every photo show four.
- The roof is a mirror image of itself both ways, within about 0.3 m.

| Peak | Pairs | Cap top | Spire tip | Basis |
|---|---|---|---|---|
| Typical | n = -7 to -4, -1, 0, 1, 4 to 7 | 39.05 m, sloping to 38.4 on the outer side | 42.3 m | L; spire M |
| Tall | n = -3, -2, 2, 3 | 45.05 m, sloping to 44.1 on the outer side | 48.4 m | L; spire M |
| End | n = -8, 8 | 33.3 m, flat | 34.9 m | M |

- Published heights are 106 and 126 ft (32.3 and 38.4 m) from the terminal floor to the mast tops, P IIBEC. From Level 5 that gives 37.8 and 43.9 m here, about 0.5 m under the lidar's outer cap edges. Severud's 88 and 104 ft are the masts themselves.
- The FAA obstacle file gives 5,539 ft (1688.3 m) for the roof, record 08-022338. That is 48.3 m here and confirms the tall spires.

**Ridge line**: height over the line through a pair of masts, by distance from the middle (L).

| u, either side | 0 | 4 | 8 | 12 | 16 | 18 | 19 | 20 to 25 | 26 | 28 | 30 | 32 | 34 | 36 | 38 | 40 | 42 | 44 | 46 | 48 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Typical | 29.5 | 29.9 | 30.5 | 31.7 | 33.75 | 35.1 | 36.4 | cap | 33.8 | 30.8 | 28.35 | 26.1 | 24.3 | 22.7 | 21.2 | 20.0 | drum | | | |
| Tall | 35.1 | 35.5 | 36.25 | 37.4 | 39.3 | 41.0 | 43.25 | cap | 42.0 | 36.4 | 34.0 | 31.7 | 29.7 | 27.85 | 26.0 | 24.5 | 23.2 | 21.9 | 20.7 | 19.6 |
| End | 23.8 | 24.0 | 24.5 | 25.6 | 27.2 | 28.4 | 29.1 | cap | 27.5 | 24.9 | 22.6 | 20.6 | 18.75 | 17.2 | 15.8 | 14.6 | drum | | | |

- The four typical pairs next to a tall one (n = -4, -1, 1 and 4) stand higher in the middle: 30.85 m at u 0, not 29.5. Pairs n = -7 and 7 are at 29.0 m.

**Valley lines**, half way between two pairs (L). The valley curves the other way, highest in the middle:

| Valley between | u 0 | 6 | 12 | 18 | 22.9 | 26 | 30 | 32 | 34 |
|---|---|---|---|---|---|---|---|---|---|
| two typical pairs | 27.2 | 27.0 | 26.6 | 25.6 | 23.9 | 22.6 | 20.8 | 19.75 | 19.35 |
| a typical and a tall pair | 31.2 | 31.05 | 30.7 | 29.45 | 26.8 | 24.8 | 21.9 | 20.35 | 19.5 |
| two tall pairs | 32.6 | 32.35 | 31.7 | 30.0 | 27.4 | 25.5 | 22.6 | 20.8 | 19.75 |
| the end pair and the next | 24.75 | 24.65 | 24.3 | 23.5 | 21.8 | 20.5 | 18.6 | 17.65 | 17.25 |

**The surface between ridge and valley**, by distance along the building from the mast line (L):

| Typical, u | 0 m | 1.5 | 3.0 | 4.6 | 6.1 | 7.6 | 9.14 |
|---|---|---|---|---|---|---|---|
| 0 | 29.5 | 29.1 | 28.7 | 28.3 | 27.9 | 27.5 | 27.2 |
| 8 | 30.5 | 30.0 | 29.3 | 28.7 | 28.0 | 27.4 | 26.9 |
| 16 | 33.75 | 32.6 | 31.3 | 29.9 | 28.6 | 27.2 | 26.1 |
| 20 | cap | 35.6 | 33.0 | 30.5 | 28.5 | 26.4 | 25.0 |
| 22.9 | cap | cap | 32.3 | 29.5 | 27.4 | 25.5 | 23.95 |
| 26 | 33.7 | 32.6 | 30.1 | 27.7 | 25.85 | 24.1 | 22.6 |
| 30 | 28.3 | 27.4 | 26.3 | 25.1 | 23.5 | 22.0 | 20.8 |
| 34 | 24.3 | 23.5 | 22.6 | 21.5 | 20.5 | 19.55 | 19.3 |
| 38 | 21.2 | 20.5 | 20.1 | open | open | open | open |

| Tall, u | 0 m | 1.5 | 3.0 | 4.6 | 6.1 | 7.6 | 9.14 |
|---|---|---|---|---|---|---|---|
| 0 | 35.1 | 34.9 | 34.4 | 33.9 | 33.45 | 33.0 | 32.6 |
| 8 | 36.25 | 35.7 | 35.0 | 34.25 | 33.5 | 32.8 | 32.2 |
| 16 | 39.3 | 38.25 | 36.8 | 35.3 | 33.9 | 32.3 | 31.0 |
| 20 | cap | cap | 38.3 | 35.5 | 33.2 | 30.9 | 29.0 |
| 22.9 | cap | cap | 37.65 | 34.1 | 31.65 | 29.2 | 27.4 |
| 26 | 41.9 | 37.9 | 34.4 | 31.5 | 29.25 | 27.2 | 25.3 |
| 30 | 34.0 | 32.1 | 30.2 | 27.9 | 25.9 | 24.0 | 22.6 |
| 34 | 29.7 | 28.0 | 26.1 | 24.2 | 22.5 | 20.6 | 19.8 |
| 38 | 26.0 | 24.6 | 22.95 | 21.2 | 20.5 | open | open |
| 42 | 23.2 | 21.7 | open | open | open | open | open |

The tall table is for the side toward the other tall pair. Toward a typical pair the fabric runs down to the lower valley line above: 31.2 m, not 32.6, at u 0, and 26.8, not 27.4, at u 22.9.

**Side edge of the fabric**: a row of scallops, by distance along the building from the mast line (L):

| | 0 m | 0.75 | 1.5 | 2.25 | 3.0 | 4.5 | 6.0 | 7.5 | 9.14 |
|---|---|---|---|---|---|---|---|---|---|
| Typical, u of the edge | 40.2 | 40.1 | 39.5 | 38.5 | 37.75 | 36.5 | 35.5 | 34.75 | 34.4 |
| Typical, its height | 19.9 | 19.9 | 19.8 | 20.0 | 20.1 | 20.0 | 19.8 | 19.3 | 19.2 |
| Tall, u of the edge | 49.0 | 48.5 | 45.7 | 43.8 | 42.0 | 39.4 | 37.4 | 35.6 | 34.5 |
| Tall, its height | 19.4 | 19.6 | 20.3 | 20.5 | 20.8 | 20.75 | 20.45 | 19.9 | 19.5 |

- **A typical point ends blunt at u 40.2,** 1.2 m wide along the building. Lidar returns further out, to u 42.0 at about 19.0 m, come from the drum that stands beyond it.
- **The drum** is a white, flat-topped head 1.3 m across, its middle at u 41.05 and its top at 19.95 m, on a steel post that stands on the flat roof. It takes the edge cables (L, 2019 photo). Tie cables run on from it to the roof, too thin to model.
- **The tall points have no drum.** A short dark fitting joins each to the shed's wall at 19.3 m.
- **Under each valley** there is no drum either, only a pale post against the outside of the clerestory.

**The two end canopies** hang outside the glass end walls, over the plaza in the south and over the north wing's roof in the north. By distance outward from the end mast line, v 146.3 (L, both ends agree within 0.3 m):

| u | 0 m | 1.5 | 3.0 | 4.5 | 6.0 | 7.5 | 9.0 | 10.5 | 12.0 | 13.5 |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 23.7 | 22.7 | 21.75 | edge | | | | | | |
| 8 | 24.5 | 23.4 | 22.1 | 21.0 | edge | | | | | |
| 16 | 27.2 | 25.65 | 23.9 | 22.3 | 20.8 | 19.2 | edge | | | |
| 20 | 29.9 | 27.5 | 25.5 | 23.5 | 21.6 | 19.9 | 18.25 | 16.7 | edge | |
| 22.9 | cap | 29.7 | 26.45 | 24.1 | 22.05 | 20.3 | 18.5 | 16.9 | 15.4 | drum |
| 26 | 27.5 | 25.15 | 23.2 | 21.45 | 19.6 | 17.9 | 16.4 | 15.1 | edge | |
| 30 | 22.6 | 21.1 | 19.3 | 17.8 | 16.3 | edge | | | | |
| 34 | 18.75 | 17.5 | 16.05 | 15.4 | edge | | | | | |
| 38 | 15.8 | 14.8 | edge | | | | | | | |

- **Points of the outline**: middle of the end arch u 0, v 150.2 at 21.5 m; tips u 22.9, v 159.4 at 14.45 m; side corners u 40.2, v 146.3 at 14.55 m. Between them the edge is a smooth inward curve.
- **Drums stand beyond the tips and the corners,** as at the long sides: at a tip its middle is at v 160.25 and its top at 14.45 m, at a corner at u 41.1 and 14.5 m. Lidar returns out to v 160.5 and u 42 come from them, not from the fabric. The corner drums have no post: they hang in cables.
- **Ties**: from each side corner a cable falls straight outward to a concrete pier, and the two ends differ: in the north to u 66.0 at 8.7 m, in the south to u 76.5 at 8.1 m (L, read again for the brief).
- **Southern tips**: each rests on a white head carried by a steep pair of white steel struts, which run inward under the canopy to u 20.1, v -157.2 and u 29.0, v -157.0. A long pair of tie rods runs outward to two anchors on the plaza, u 20.5, v -170.4 and u 28.9, v -170.5 (L, M, read again for the brief).
- The outer half of each end mast stands in the open as a thick pale column from the plaza to the fabric. It is the only place where a mast shows from outside.

### Caps, spires and seams

- **Typical cap**: a white tapered metal hood. Top about 4.3 m across the building by 2 m along it; foot at 35.3 to 35.8 m, about 7.5 by 4.5 m, rounded at the ends (L, M). It is centred at u 22.6. A dark opening lies in the inner half of its top, beside the spire.
- **Tall cap**: the same shape in white from 44.1 down to 41.85 m, then a **glazed ring** of dark upright panes down to 39.6 m, then the fabric (M). Along the building it is 2.2 m wide at the top, 3.6 at the ring's head and 4.7 at its foot (F, night photo).
- **End cap**: a small round tapered hood, 33.3 m down to 32.35, with a flat top 1.5 m across and a foot of 2.2 m (M, 29 September 2019). The fabric under it is a narrow neck, about 2.4 m across at 31.0 m, and flares from there.
- **Spires**: one thin white cone on each cap, 3.3 m tall, about 0.45 m thick at its foot, on the middle of the cap (M). On an end cap it is a cone 0.28 m thick up to 34.1 m, then a thin rod to 34.9 m.
- **Seams that show**: one ridge cable from each cap out to the point; two broad double bands from each cap down to the valley anchors on either side; thin panel seams fanning from the cap. The bands show as pale blue lines at dusk and as dark ones when the roof is lit from inside.
- The fabric is two skins: an outer one 0.7 mm thick and an inner liner that stops at the clerestory, P IIBEC. So a pointed triangle over each clerestory window lets more light through than the rest.

### Glass walls under the roof

- **Clerestory** along both long sides: glass from the flat side roof at 15.7 m up to the fabric, on a line at about u 33.5 (M). Under each mast pair it rises to a point, about 24.5 m at a typical pair and 30 m at a tall one. It sits well under the fabric's edge, so from outside only a low strip shows, as pale frames over dark or lit glass.
- **South wall**: 60 ft (18.3 m) tall, P Severud, from the plaza at 5.5 m to the first valley line. That line is the wall's curved top: 24.7 m in the middle, 17.25 m at u 34. It stands at about v -136 (L, 12 returns).
- The [2017 view from the plaza](https://commons.wikimedia.org/wiki/File:Denver_Intl_Airport_From_The_Transit_Center_%28202847461%29.jpeg) shows its frames: heavy uprights about 6 m apart, a lighter one between them, level rails, cable-braced tube masts behind, and a door block in the middle.
- **North wall**: the same line at about v 136, but only half as tall, since it starts on the north wing's roof. No photo of it was found.

### Side buildings, east and west

Both sides are alike within 0.3 m. All figures are L unless marked.

| Part | Height | Plan, either side of the middle |
|---|---|---|
| Flat roof beside the tents | 15.7 m; a few low plant decks at 17.4 m | u 34 to 50 |
| Three long shed roofs, sloping down outward | 20.4 m at u 49.6 to 15.9 m at u 66 | v -132.6 to -51.2, -39.8 to 40.9, 52 to 132.6 |
| Flat cross-links between them | 15.6 m | v -51 to -40 and 41 to 52 |
| Flat strip below the sheds | 15.9 m | u 66 to 70 |
| Four plant boxes a side | 19.25 m | u 66 to 76.9; v -138 to -131, -51.5 to -39.9, 39.9 to 51.6, 127.3 to 141.3 (the last at 19.5 m) |
| Roof bays over the kerb front | 15.9 and 14.7 m | u 70 to 77 |
| Openings in those bays, down to the lower road | | u 70 to 77; 12 a side, 7.5 to 8 m long |
| End walls of the side buildings | parapet 16.35 m | v -138.7 and 138.5 |

- **Openings** at v -123.5 to -116, -103 to -95, -87.5 to -79, -65 to -58.5, -32.5 to -25, -11.5 to -4, and the same mirrored to the north. Between the first and second, the third and fourth, and the fifth and sixth lies a lower roof at 14.7 m with rounded ends.
- **South glass walls**, u 35 to 66 at v -138.7 (M): white parapet 16.4 m; black glass to 14.9; clear glass to 11.5, with rails at 14.3, 13.7 and 12.7; black to 9.25, with a rail at 10.4; clear to the plaza at 5.6, with rails at 8.4, 7.4 and 6.5. Uprights every 2.25 m.
- **Corner blocks**, u 66 to 79 at v -139.4 (M): black glass from 16.1 m to the ground, with one clear band from 13.3 to 11.1 m and rails about 1.25 m apart. A round outside stair stands at the east one.
- **Kerb front** on Level 6, 10.6 to 15.7 m (M): dark glass at u 77 to 78 between round pale columns. Grey entrance boxes stand forward in the middle of each third. At v 40 to 52 a taller glass front with white frames shows between the two tall canopies.
- Gable ends of the shed roofs, roof plant and boxes are flat grey-beige panels.

### Kerb canopies

One long fabric canopy a side, over the departures kerb, u 76 to 88. **27 small peaks**, 9.14 m apart (L):

- at v 0, 9.1, 18.3 and 27.4, then 64.0, 73.2, 82.3, 91.4, 100.6, 109.7, 118.9 and 128.0, and the same to the south: tops 21.9 m;
- at v 36.6 and 54.9, and the same to the south: four **taller** ones, 24.3 m. There is no peak half way between them, at 45.7: the fabric dips there to 17.7 m at u 79.5 and 18.5 at u 84.

| u | 76 | 77 | 78 | 79 | 79.5 | 80 | 81 | 82 | 84 | 86 | 88 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Through a peak, typical | 17.2 | 18.1 | 19.2 | 21.4 | 21.9 | 20.6 | 19.8 | 19.2 | 18.3 | 17.55 | 17.0 |
| Half way between peaks | | 17.4 | 16.8 | 16.6 | 16.65 | 16.75 | 17.1 | 17.3 | 17.3 | 17.2 | edge |
| Through a tall peak | 18.9 | 20.2 | 21.5 | 23.9 | 24.3 | 23.0 | 22.0 | 21.2 | 20.05 | 19.1 | 18.4 |

- The outer edge swings between u 88.1 at a peak and 87.5 between peaks, and out to 89.3 at the tall ones. Each peak ends in a small cone with a short rod.
- Each peak stands on a round pale column about 0.9 m thick, u 79.5, from the kerb up, with three pipe struts at its head, P Severud. Published length 880 or 900 ft: the lidar's 262 m is 860 ft.

### North wing

Part of the same OSM building, and the part nearest the tower.

| Part | Height | Plan | Basis |
|---|---|---|---|
| Two flat wings | 11.05 m, edge 11.3 | u 7.7 to 33.3, v 157 to 253.8 in the east; to 220.8 in the west | L |
| Raised spine between them, the walkway to the bridge | 15.9 m, edge 17.7 | u -7.7 to 7.7, v 150 to 237 | L |
| Cross block at its north end | 22.15 m, 24.3 in the middle; a sunk well on each side, floor 19.9 m | u -17.8 to 17.8, v 237 to 248; wells u 12.0 to 17.5 either way, v 244.4 to 247.6, the western one reaching further south | L |
| Bridge beyond | 22.1 m | u -10 to 10, north from v 248 | L |
| Low decks beside the canopy | 4.6 m | u 33.3 to 53, v 140 to 156.7 | L |
| Low deck north of the west wing | 4.95 m | u -33 to -19, v 221 to 252 | L |

- **Walls** (M, west side): the spine is glass from the wing roof to its edge, rails about 1.6 m apart, uprights 2.4 m. The wing is glass from 11 down to about 6 m over a tan masonry base. Both are blue-green with white frames.
- The east side was not seen in any photo, and is taken as the mirror (I).

### Position

| Point | Value | Basis |
|---|---|---|
| Middle of the main roof, zero of the frame: use this as the origin | 39.849364, -104.673830 | L |
| Middle of the OSM outline | 39.849779, -104.673819 (v 46.1) | OSM |
| Manifest rotation, model +X along v (the long axis, north) | 0.53 | L, fitted to all 34 peaks |
| Terrain at the origin | 1632.4 m | [USGS elevation service](https://epqs.nationalmap.gov/v1/docs), survey of 2021. The building hides the ground there, so it is filled in from the sides |
| Model zero above that terrain | 7.6 m | the manifest `height` if the app's terrain agrees |
| Field elevation above the model zero | 16.2 m | P, L |

- It stands 1,453 m due south of the tower, whose axis lies on the terminal's own: u -0.3 in this frame.
- **The ground at the foot of the walls varies by about 14 m**, from -14.4 m in the south to about 0 beside the north corners. By the look guide's rule every outside wall should reach at least -16.5 m.
- What terrain the app draws here was not measured.

### OpenStreetMap

**relation/4428836** (outline way/206608379): building=yes, aeroway=terminal, building:levels=6, layer=2, name "Jeppesen Terminal", no height. It covers 58,070 sq m, u -89.8 to 90.8, v -160.6 to 252.9:

- the tents with both end canopies, both side buildings and both kerb canopies, scallop by scallop;
- the north wing and its low decks;
- a strip of open deck, not building, at u 33 to 69, v 234 to 253, about 5 m up at its edge.

**Hide** it. The model must therefore bring the north wing up to v 253, or a hole is left between the tents and the office building. No building:part ids lie inside it.

Neighbours that stay:

| Id | What it is | Where it meets the model; real heights (L) |
|---|---|---|
| way/81468355 | building=yes, bridge=yes, layer=1: the link to the office building | **touches** at v 252.6 to 264.8, u -8.6 to 11.6; real roof 22.1 m |
| way/81468339 | building=yes, aeroway=terminal: the Airport Office Building | from v 264.7; west half 33.5 m, east half 12.8 m |
| way/461365914 | man_made=bridge, bridge=covered, no building tag: "Bridge to A Gates" | **overlaps** the model from v 183 north. The app may not draw it: look before relying on it |
| way/589135822 | building=roof, glass, layer=1: the glass vault between terminal and hotel | **overlaps** the south end canopy: it runs from v -147.7 to -228.8, u -18.6 to 20.2; real crown 17.2 m, passing under the fabric |
| way/348668321 | building=yes, building:levels=14, layer=2: the Westin hotel | v -186.4 to -210.8; 26 m from the southern tips |
| way/348668325 | building=roof, layer=1: glass roof over the station | **hidden** with the terminal, which models it, by the [corrections](../briefs/kden-westin-hotel-corrections.md): from v -213.7 to -272.4 |
| way/318989106, way/318989615 | building=roof: west and east garage canopies | from u -117 and 118, 29 m clear; real roofs 11.4 to 12.4 m |
| way/206629422, way/206629411, way/563582811, relation/19318569 | Garage West, two parts of Garage East, and a relation that joins the two parts | from u -150 and 149 |
| way/413443140 | building=yes, small | v 207 to 239, u -88 to -61, 27 m from the west wing |

Findings that would look wrong:

1. **The hotel**: its roof is a deep saddle, 40.4 m at the ends, 42.9 at u 36 and 31.3 in the middle. OSM draws a plain box. It stands right in front of the south end in any view from the south, and behind the tents from the tower.
2. **The glass vault**: with no height tag it is drawn at a guessed height and may cut through the end canopy. Hiding way/589135822 with the model, and building the vault or leaving it out, are the choices.
3. **The elevated roads are not buildings.** Levels 4, 5 and 6 pass both sides as decks, tagged as highway and man_made=bridge. If the app draws none, the side walls under 10.6 m stand bare for up to 22 m, where in reality the roads hide them.
4. The link way/81468355 has a height only by guess, so a step will show at v 253.

### Materials and colours

Hex values are judged from photos under mixed light, not measured colour.

| Part | Material | sRGB |
|---|---|---|
| Roof fabric and canopies | white PTFE-coated glass fibre, matt | `#E5E6DE` in sun, `#D6D7D2` turned away from it (September 2025) |
| Caps and spires | painted metal, slightly creamier than the fabric | `#EEEDDA` |
| Glazed rings on the tall caps | grey-green glass, pale upright bars | `#909C99` from afar, `#5E6B68` close |
| Shed roofs and flat roofs | white membrane | `#CBCCCD`; edges `#E1E0D8` |
| Plant boxes, gable walls | warm pale grey panels | `#DED6C4` in sun |
| Black glass bands | opaque glass | `#14191C` |
| Clear glass, west and south | dark blue-green | `#3F4D51`; `#536362` with sky in it |
| Kerb entrance boxes | grey panel | `#7D7F7B` |
| Columns | painted, pale stone colour | `#C1B9AC` |
| Base of the north wing, road parapets | tan masonry and concrete | `#C7B497` |

- The fabric is dull: no gloss and no visible weave. Faint darker streaks run down from some caps.
- **No logo and no name** was seen on the outside of the terminal in any photo.

### At night

- **The whole roof glows from inside.** The best night view is a [photo of one long side, 9 June 2016](https://commons.wikimedia.org/wiki/File:Pre-Sunrise_at_Denver_International_Airport_%282016%29.jpg): dim amber, about `#845A37` near the foot falling to `#4B321B` higher up, every ridge, seam and band drawn as a dark line.
- Over each clerestory a **paler triangle** shows, grey-brown about `#5E4E39` with lighter streaks, and the shadows of the window frames in it.
- The **glazed rings** of the eight tall caps are lit clearly brighter, a pinkish warm white, about `#966E4D` through the bars. Caps and spires are only faintly touched.
- **Kerb canopies** are lit from below in a cool blue-green to green, about `#3A666F` to `#46836F` on the fabric, with bright uplights on the columns. From above they are dark.
- In September 2019, at dusk, the roof was still much dimmer than the sky, with a faint warm patch on each tent. The south glass walls showed strong yellow light on both floors.
- **Whether the colour is still amber is UNCONFIRMED.** The Great Hall has been rebuilt inside since 2018 and its lamps may be white now. No night photo of the outside later than 2019 was found.
- No coloured show lighting was found, and **no obstruction lights** on the roof: none shows in the 2016 photo, and the obstacle file gives its lighting as unknown.

### What a controller would notice

1. From the cab it lies due south, end on: two rows of white peaks running away, 1.3 to 1.6 km off and below the horizon.
2. The rhythm of heights: low end pair, four equal pairs, two tall, three equal, two tall, four equal, low end pair.
3. The dark rings on the eight tall peaks.
4. The thin spires. They break the outline against the ground or the sky.
5. The long swags between the peaks and the scalloped edge along the sides.
6. In front of it, from the tower, the north wing, the dark office building and the bridge. Behind it, the hotel's saddle, about as high as the tall peaks.

## Points for the art director

- **The hotel** is a separate OSM building and outside this brief, but its saddle roof is half of the airport's best-known view. A plain box there will be noticed first.
- **The glass vault** way/589135822 cannot stay as OSM draws it without touching the south canopy: hide it, or build a simple one.
- **The side walls below the departures road**, up to 22 m tall if the app draws no road decks: plain wall, a dark recess, or a simple deck and columns.
- **Night colour of the roof**: amber as in 2016, or the look guide's neutral hall light. The guide's fabric level (0.05 to 0.20, brightest near the base) fits the 2016 photo.
- **Transparency of the fabric**: the pale triangles and dark seams could be painted into the night image. By day neither should show from the tower.
- **Tie cables, edge posts and struts**: the southern struts are thick enough to model. The cables are under 0.05 m.
- **The tower's lamps**: steady until footage shows otherwise.

## UNCONFIRMED

- Tower: published cab floor and eye height; whether the red lamps flash, and the fourth one; whips on the north side; anything on the shaft's north side.
- Terminal: today's night colours; the north glass wall and the east side of the north wing, which no photo shows; the exact line of the clerestory and of both end walls (within about 0.5 m); the frame spacing of the south wall.
- Both: the terrain height the app draws; anything changed outside after 11 October 2026 at the terminal and 25 June 2026 at the tower.
- The pages of flydenver.com, 9news.com, newswire.ca and chieftain.com refused a direct fetch and were read only as search extracts.

## References

Links only. The photos are copyrighted or under their own licences and are not committed.

| Link | Shows | Date |
|---|---|---|
| [Tower from the ramp tower, Flickr](https://www.flickr.com/photos/ian_e_abbott/55455033092/) | **newest whole tower**, square on from the south, true colours | 25 June 2026 |
| [Tower at dusk, Flickr](https://www.flickr.com/photos/200617218@N06/55012016942/) | three red lamps lit, dark cab, no floodlight | 8 December 2025 |
| [Tower from the south-east, Flickr](https://www.flickr.com/photos/orange27/54941930662/) | panel joints, base building, balcony corners | 20 September 2025 |
| [Tower from below, Flickr](https://www.flickr.com/photos/redripper24/52263721471) | flare and skirt from underneath, in sun | 30 July 2022 |
| [Tower top close up, Flickr](https://www.flickr.com/photos/kenjet/37627450995) | cab, radome, whips, lamps, balcony | 11 December 2016 |
| [Tower from the south, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:DEN_Air_Traffic_Control_Tower.jpg) | base building and plant yard in detail; colours processed | March 2018 |
| [Terminal and hotel, Flickr](https://www.flickr.com/photos/geoclio/55677139718/) | **newest outside view**: whole east side, all 17 pairs | 11 October 2026 |
| [Terminal from the air, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Aerial_view_of_Jeppesen_Terminal,_Denver_International_Airport_%282025%29.jpg) | **whole west side**, caps, kerb canopies, south tip, hotel | 3 September 2025 |
| [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) | both from straight above | 8 November 2025 |
| [Terminal from the hotel, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Denver_International_Airport_Main_Terminal_at_dusk_1.jpg) | caps, seams, edge posts, side roofs, south glass walls; tower with lamps lit | 29 September 2019 |
| [The same, looking west](https://commons.wikimedia.org/wiki/File:Denver_International_Airport_Main_Terminal_at_dusk_5.jpg) | the whole south end canopy, its arch and tips | 29 September 2019 |
| [Terminal at night, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Pre-Sunrise_at_Denver_International_Airport_%282016%29.jpg) | glow, glazed rings, clerestory triangles, canopies from the side | 9 June 2016 |
| [South wall from the plaza, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Denver_Intl_Airport_From_The_Transit_Center_%28202847461%29.jpeg) | frames of the south glass wall, black and white | before 13 March 2017 |
| [Great Hall looking south, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Jeppesen_Terminal_at_DEN_Airport,_south_view,_Aug_2014.jpg) | clerestory and south wall from inside | 7 August 2014 |
| [Great Hall, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Denver_Int%27l_August_2026.jpg) | fabric, masts and clerestory from inside today | 4 August 2026 |
| [Bridge and office building, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Jeppesen_Terminal_-_Concourse_A_passenger_bridge_%26_Airport_Office_Building,_DIA_2019-11-15.jpg) | what stands between the terminal and the tower, from the north-west | 15 November 2019 |
