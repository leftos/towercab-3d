# KSJC modelling dossier

San Jose Mineta as it stands, part 1: the control tower with its base building (1994), Terminal B with its concourse (2010) and the interim gates (2017 and 2019), and the Signature hangar row (2016, with a later eighth hangar). Issue TC3D-543 (Model KSJC scenery: control tower and key buildings). Terminal A and the rental-car garage are part 2.

## Read this first

- **The tower is to be replaced and then demolished.** The contract for the new one was awarded on 27 August 2026 and runs to 31 August 2029. The old tower stays in use until the new one is commissioned.
- **158 ft is not the tower's height above ground.** It is close to the obstacle file's height above sea level, 159 ft. The whips end 33.4 m above the ground, the roof rim 29.9 m.
- **The field elevation is 4.3 m above the tower's ground.** An eye height taken from the ground and put on the field elevation stands 4 m too high.
- **The published "cab eye level", 23.88 m, lies about 1 m under the glass.** It fits the cab's floor. The eye is at about 25.4 m: see "Eye height".
- **Shaft and cab have different plans.** The shaft is a plain square. Cab and walkway have eight sides, four long and four short, not a regular octagon.
- **There are eight Signature hangars, in five blocks, and the nearest stands 130 m from the cab.** The published count of seven leaves out the last one, which the lidar caught unfinished in April 2020.
- **Terminal B's roof and ground both climb to the south-east**, by 0.3 %: about 1.4 m over the main building.
- The 2020 Commons photo titled "San Jose International Airport Terminal B, June 3, 2020" shows another airport, with signs in Spanish. Do not use it.

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **A** is measured on the aerial, **M** is measured in a photo whose camera was solved from the lidar, **F** is estimated from a photo, **I** is inferred. What no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_SantaClaraCounty_2020](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SantaClaraCounty_2020/ept.json), flown over all three subjects on **14 April 2020** in the afternoon and evening, by its own time stamps. It holds 24 to 29 returns a square metre. It is the only project in the public USGS index that covers the airport, so nothing newer was found.
- **Elevations** are in the lidar's own datum, NAVD88 by 3DEP practice. Distances were corrected for the stretch of Web Mercator. Heights are good to about 0.1 m; a roof edge can read a little too wide.
- **Every L row dates from 14 April 2020, every A row from 28 November 2024.** Other rows name their source.
- **Aerial**: [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), Santa Clara County imagery of **28 November 2024**, 0.076 m pixels, stated accuracy 0.076 m. It has a yellow cast: white roofs read cream.
- **OSM** ids, tags and geometry were read from the OSM API on 25 December 2026.

### How the photos were measured

| Photo | Used for | Misfit |
|---|---|---|
| [Tower from the south-west, 28 February 2024](https://commons.wikimedia.org/wiki/File:San_Jose_International_Airport_-_Air_Traffic_Control_Tower_2024-02-28.jpg) | cab, whips, joints | 2.3 pixels, 0.14 m |
| Tower from the west, Figure 1-2 of the [FAA assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_ATCT_Final_EA_120225.pdf.pdf) (PDF page 15), undated, published December 2025 | cab, windows, joints, base building | 1.8 pixels, 0.1 m |
| [Terminal B from a departing aircraft, 19 January 2025](https://commons.wikimedia.org/wiki/File:SJC_Terminal_B_(January_2025).jpg) | airside front | 5.5 pixels; heights good to about 0.5 m |
| Hangar 2 from the street, first photo on the [Nucor page](https://www.nucorbuildingsystems.com/project-gallery/signature-flight-hangar/), page of 29 November 2018 | wall bands | 5.3 pixels; heights good to about 0.3 m |

The two tower photos were solved separately and agree within 0.1 m on every wall joint. Both were fetched again and laid over the new lidar cut: shaft, rim, glass head and whips fall within about 2 pixels. The cameras are under "Silhouette check".

## Control tower

### Present state

- Newest view: the [airliner photo of 8 August 2025](https://commons.wikimedia.org/wiki/File:2025-08-09_02_13_11_UTC_View_of_San_Jose_Mineta_International_Airport_in_San_Jose,_Santa_Clara_County,_California_from_an_airplane_heading_for_San_Francisco_International_Airport.jpg) shows the tower, the eight hangars and the whole of Terminal B with the interim gates, all standing. It is too far off for detail.
- Newest close views: the aerial of 28 November 2024 and the assessment's photo. Form, whips and base building are the same in both, in the 2024 photo and in the lidar.
- The obstacle file still lists a second tower, 06-001596, 79 ft, at 37.363889, -121.923889. **Nothing stands there**: the spot is open apron beside Terminal B in the lidar and on the aerial.

### Local frame

- **u** points to bearing **94.0** and **v** to bearing **4.0**. Zero is the shaft's axis. Zero height is the ground at the shaft, **14.66 m** elevation (L; 14.5 to 14.9 within 16 m).
- Shaft, walkway and cab share this frame. The base building does not: see its own table.
- Origin: **37.359670, -121.931657** (L, good to 0.1 m). For `rotation`, the shaft's u axis is 94.0.

### Tower dimensions

"Half width" is from the axis to the middle of a long side. Heights are above the tower's ground.

| Part | Height | Half width | Basis |
|---|---|---|---|
| Whips, tallest | **33.4 m** | on the rim | M; P 109 ft, 33.2 m |
| Cab rim, top of a coping band | **29.9 m** | 5.1; 5.53 to a short side | L |
| Coping band, foot: stands 0.2 m out from the fascia | 29.45 m | 5.22; 5.65 to a short side | L, M |
| Roof deck inside the rim | 28.6 m | 4.55 | L |
| Boxes and platform on the roof, L-shaped in plan | 29.7 to 30.0 m | within 4.0 | L |
| Fascia, foot; glass head | 27.4 m | 4.5 | M, both photos |
| **Glass, foot** | **24.9 m**, between 24.8 and 25.2 | 3.9 | M: 25.0 to 25.2 in the 2024 photo, 24.8 to 24.9 in the assessment's |
| Cab wall at the walkway | 23.5 to 24.8 m | 3.4 rising to 3.87 | L |
| Walkway rail, top | 24.4 m | 5.45; 5.87 to a short side | L |
| Walkway deck | 23.4 m | 5.3 | L |
| Walkway edge, foot | 22.9 m | 5.4 | M |
| Soffit meets the shaft, corners included | 22.8 m | 4.04 | M: the sunlit south-west corner runs up to it in the 2024 photo |
| Shaft, down to the ground | | **4.04**, square | L, median misfit 0.03 m |

- **Cab**: eight flat walls in one straight lean, about 13 degrees outward, from the walkway to the rim. At the rim the long sides are 5.45 m and the short ones 3.35 m (L).
- **Shaft**: 8.07 m square with sharp corners and no taper. Each face seen has one upright strip in the middle, 1.1 to 1.3 m wide (L, M), from the walkway to the base roof or the ground. The south strip lies in the plane of its wall (L); no photo shows a step on the others.
- **Level joints** in the shaft at 6.05, 9.1, 12.2, 15.3, 18.3 and 21.6 m (M, both photos), every 3.08 m.
- **Windows in the west strip**, one a floor, at 7.1 to 8.5, 10.3 to 11.6, 13.4 to 14.7, 16.5 to 17.8 and 19.4 to 20.6 m (M). The panels between them are opaque. The north strip has a window on each floor too (F, assessment photo). The south strip shows one only, at 19.4 to 20.6 m; below 9 m it is hidden (F, 2024 photo).
- **Panes**: one mullion in the middle of a long side, none in a short side (F, both photos).
- The rail is made of tinted, see-through panels between posts, with a post at each corner and one near the middle of a long side (F).

**Whips** stand on the rim. u, v and tip height above ground (M). All were found in both photos except the two at u -1.3 and 1.6, seen in the 2024 photo only:

| u, v | Tip | u, v | Tip |
|---|---|---|---|
| -2.6, 4.9 | 33.4 | -4.8, -2.6 | 33.2 |
| -4.75, 2.7 | 33.4 | -3.8, -3.8 | 31.1 |
| -4.9, 1.5 | 31.9 | -2.65, -4.7 | 33.1 |
| -4.95, -0.1 | 32.6 | 2.6, -4.8 | 33.1 |
| -4.9, -1.4 | 31.2 | -1.3, -4.85 | 31.8 |
| 1.6, -4.85 | 31.8 | | |

Two small wind sensors stand among them, at -4.85, 0.5 (30.6 m) and about -0.2, -4.85 (31.0 m). The east side was not seen. Four more whips were found in one photo each, good to about 0.5 m along the rim: -3.7, 3.9 (31.9 m), -1.5, 4.9 (31.3), 2.6, 4.8 (33.1) and 3.6, -4.0 (31.8). The lidar caught no whip: its highest return is 30.3 m.

### What the published heights mean

| Source | Figure | What it is |
|---|---|---|
| [FAA assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_ATCT_Final_EA_120225.pdf.pdf), December 2025, page 1 | cab eye level 78 ft 4 in, 23.88 m above ground | **not the eye as built:** it lies about 1 m under the glass and fits the cab's floor. The only published figure for the cab |
| The same, page 1 | eight levels plus the cab; cab 560 sq ft, 52 m² | the rim's outline encloses about 93 m², so this is the floor inside |
| The same, visual effects section | "approximately 158 feet AGL" | **wrong as height above ground**; the top above sea level |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), 06-028177, code 1A, record of 2013 | 109 ft above ground, 159 ft above sea level: 33.2 and 48.5 m | the whips: 33.4 and 48.1 m measured |
| [Signature addendum](https://www.flysanjose.com/sites/default/files/Consult_Report_2013.pdf), October 2013 | 109 ft | the same |
| OSM height=29.80, ele=43.74 | 29.8 m | the rim: 29.9 m in the lidar |

**No published figure was found for the cab floor or for the roof.** The floor is inferred from the "eye level", the roof comes from the lidar.

### Eye height

**Use 40.1 m elevation, 25.4 m above the tower's ground** (I, good to about 0.3 m).

- The assessment's "cab eye level", 23.88 m, cannot be the eye. The glass begins at 24.9 m (M, both photos), and the lidar has solid returns from the cab's wall up to 24.8 m.
- Read as the **cab floor** it fits: 0.5 m above the walkway deck, with the glass head 3.5 m above it. The FAA siting height of 5 ft over the floor (see the [KDEN dossier](kden.md)) then gives 23.88 + 1.52 = 25.4 m.
- The 38.5 and 39.1 m given here before both took 23.88 m for the eye, on two different grounds. Both lie under the glass.
- **For the manifest**: the app's own field elevation is 62 ft, 18.90 m ([AirNav](https://www.airnav.com/airport/KSJC) has 62.3 ft), so the true eye is at 21.2 m.
- The app draws the ground at the tower at **14.64 m** with terrain flattening on and **15.19 m** with it off (measured in the app). The manifest takes **21.5 m**, which keeps the eye in the glass on both: see the [brief](../briefs/ksjc-tower.md#eye-height-and-manifest).

### Base building

It has its own axes: **u** to bearing **49.5**, **v** to bearing 319.5, zero at the shaft's axis. Heights are above the tower's ground. All L unless marked.

| Part | Plan, u and v | Height |
|---|---|---|
| Main block, one storey | u -30.4 to -8.7, v -10.4 to 11.5 | parapet 4.4 m, roof 4.1 m along the middle |
| Link to the shaft | u -8.7 to -3, v 1.4 to 5.3 | 4.3 m |
| Rooftop unit | u -12.9 to -11.7, v -5.1 to -3.8 | 5.7 m |
| Walled plant yard | u -25.5 to -14.7, v -17.3 to -11 | wall 1.7 to 2 m, one unit 2.7 m |
| Small shed | u -6.0 to -2.2, v -8.1 to -5.2 | 2.6 m |
| Shed or generator | u 0.4 to 4.3, v -15.2 to -11.4 | 2.8 to 3.1 m |
| Bin enclosure by the car park | u -2.6 to 4.0, v 25.4 to 29.2 | 1.5 to 2.4 m |
| Fence along the southern apron | u -40 to 6.2 and beyond, v -23.6 | 4.0 to 4.8 m |

- The roof has a flat rim and no parapet: it falls from 4.4 m along both v edges to 4.13 m in a valley at v 1.1. The two corners at u -30.4 have a notch about 1 m deep (L).
- The block is a dark band, 2.5 to 4.4 m, over recessed walls and windows, with dark red-brown piers at the ends (M, assessment photo, about 0.15 m).
- North-west side: six panes at u -29.0 to -21.9, the entrance at -21.9 to -19.9, two panes to -17.8, then plain wall. Panes 1.35 to 2.5 m. South-west side: panes from v 6.1 to about 0, the rest behind a tree (M). No photo shows the other two sides.
- Two satellite dishes, top 5.4 m, and a mast with a yagi aerial, 6.2 m, stand on its roof near u -9, v 8 to 10 (F, L).
- Published floor area: 4,370 sq ft, 406 m² (P assessment). The roof covers about 475 m² with its overhang.

### OpenStreetMap

| Id | Tags | Covers | Residual against the lidar |
|---|---|---|---|
| way/614129592 | building=control_tower, height=29.80 | the walkway's outline, drawn at full height | centre 0.7 m off |
| way/614129590 | building=yes, height=3.85 | base building and its link | within 0.5 m |
| way/758476470, way/758476473, way/758476474 | building=yes | a unit in the plant yard, the generator, the small shed | within 1 m |
| way/758476471 | building=yes | the bin enclosure | within 1 m |

**Hide** way/614129592 and way/614129590. Hide the four small ones only if the model brings them. None covers anything else.

### Materials and colours

The FAA's white sign in the 2024 photo reads `#EEF0F3`, so **that photo is nearly neutral** in sun; its shade is strongly blue. The assessment photo looks into the light and has a blue cast: a white van reads `#4D5F72`.

| Part | Measured, 28 February 2024 | Build with (F) |
|---|---|---|
| Shaft panels | `#ECEFF4` in sun, `#4F6785` in shade | white `#E6E6E3` |
| Strip, opaque panels | south `#A59184` in sun; west `#051024` in shade, darker than that taupe would be | taupe on the south, nearly black on the others; paints in the [brief](../briefs/ksjc-tower.md#materials) |
| Strip, windows | `#3F4A52` in sun | dark grey glass `#2E363C` |
| Cab fascia | `#434447` in sun, `#151922` in shade | dark brown-grey `#454341` |
| Cab glass | `#060C15`, and `#344753` where it reflects | dark neutral `#1E252B` |
| Rail panels | `#3C5163` in shade | blue-green tinted glass, drawn opaque |
| Base building, band | `#151C24` against the light, 0.09 of the white shaft beside it, neutral | dark grey; true colour UNCONFIRMED |
| Base building, piers and recessed walls | `#16181F`, slightly redder than the band | dark red-brown brick; true colour UNCONFIRMED |
| Base roof | cream on the aerial | light beige |

### At night

- The obstacle file lists the tower as lit red (code R). No night photo was found, and no lamp can be told from the whips by day. Number, place and flash are UNCONFIRMED.
- The tower works 18 hours a day (P, assessment, page 1).

### What a controller would notice

1. From outside: a white square shaft with a dark stripe up each face, a black-brown cab wider than the shaft, and a crown of whips.
2. From inside the cab: the walkway rail and deck close below, and the near corner of hangar 8 at 130 m. The deck hides the ground nearer than about 60 to 70 m, and the base building with it.

## Terminal B

### Present state

- On the aerial of 28 November 2024 the main building and the interim gates stand as in the 2020 lidar. The photo of 19 January 2025 shows the airside front unchanged.
- The [Airport Commission slides of 10 August 2026](https://www.flysanjose.com/sites/default/files/commission/2026-08-10%20Airport%20Commission%20Slides.pdf) name shops at gates 19 and 33, so the interim concourse was still in use then.
- The airport calls the long part the North Concourse, the wide part the hall. They are one building under one roof line.

### Local frame

- **U** runs along bearing **138.85**, toward the interim gates. **V** points to bearing 48.85, toward the street. V 0 is the airside ridge of the concourse roof, which runs straight within 0.15 m over 500 m.
- Origin: **37.365964, -121.925636** (L), 879 m from the tower at bearing 37.4. U 0 is the middle of the main building. For `rotation` use 138.85.
- Zero height: the apron at the wall under U 0, **13.7 m** elevation.
- **The site slopes.** Apron at the wall 13.2 m at U -190, 13.7 at U -10, 14.3 at U 125, 14.5 at U 225, 15.5 at U 600. The ridge follows: elevation = 32.73 + 0.00305 x U.

### Plan

| Part | U | V | Basis |
|---|---|---|---|
| Whole OSM outline | -293 to 635 | | 928 m |
| Low link to the international building | -293 to -262 | -17.3 to -3 | L, roof 22.2 to 22.7 m |
| Concourse, long tube | -262 to 100.6 | -18.3 to 15 | L |
| Roof overhang at the north end, street side | -266 to -262 | 9 to 12 | L |
| Hall with barrel roof | 100.6 to 266.2 at the crown, 99.5 to 265 at the foot | -18.3 to 36.5 | L |
| **Raised band** over the hall | 185.8 to 208.6 at the crown | whole depth | L |
| Interim gates 29 and 30, corner | 261 to 276 | -27 to -0.6 | L |
| Interim gates, long corridor | 263 to 635 | -27.6 to -18.6 | L |

The raised band flares toward the street: 184.0 to 209.5 at V 31, 182.2 to 210.8 at V 36. It narrows to 188 to 206 at the apron edge.

### Cross-sections

Elevations in metres (L); take off 13.7 for the height above zero. Shift the tube's column by 0.00305 m for each metre of U.

| V | Concourse, U -10 | Hall, U 225 | Raised band, U 196 |
|---|---|---|---|
| -18 | 23.75 | 24.5 | 25.2 |
| -16 | 23.7 | 24.4 | 24.9 |
| -13 | 23.9 | 24.6 | 25.2 |
| -12 | lip 26.0, low roof 24.0 | lip 26.7, low roof 24.7 | 25.4 |
| -11 | 27.0 | 27.7 | 25.7 |
| -8 | 27.65 | 28.4 | 26.7 |
| -5 | 28.8 | 29.5 | 28.2 |
| -3 | 30.2 | 30.8 | 29.5 |
| -1 | 32.4 | 32.9 | 30.85 |
| **0, ridge** | **32.7** | **33.4** | 31.4 |
| 2 | 31.4 | 32.1 | 32.5 |
| 4 | 30.7 | 31.55 | 33.4 |
| 7 | 30.7, or open well to 25.5 | 31.6 | 34.4 |
| 10 | 32.3, top of the street skin | 31.7 | 35.15 |
| 12 | 29.5 | 33.3 | 35.5 |
| 14 | 22.3 | 33.6 | 35.7 |
| **16.5** | | **33.7, crown** | **35.74, crown** |
| 20 | | 33.4 | 35.5 |
| 24 | | 32.55 | 34.7 |
| 28 | | 30.95 | 33.2 |
| 31 | | 29.2 | 31.6 |
| 33 | | 28.0 | 30.3 |
| 34 | | 26.9 | 29.75 |
| 35 | | 25.3 | 28.85 |
| 36 | | 21.8 | 27.5 |
| 37 | | | 25.4 |

- **Seen from the airside** the roof is a wave: a flat low roof over the gates, an upright dark gap, a curved white slope rising ever steeper to the ridge, then a drop to the plant trough behind it.
- **The trough** (V 2 to 10) holds the plant. It is open to 24 to 25.5 m elevation at U -220 to -95 and -55 to 45, and roofed elsewhere.
- **The raised band is one smooth wave** from the street to the apron, without the ridge or the gap. The architect's section drawing on the [ArchDaily page](https://www.archdaily.com/159529/norman-y-mineta-san-jose-international-airport-terminal-b-fentress-architects) shows the same.

### Skylights

- **Bay**: 18.29 m, 60 ft (L, A).
- **Pairs of narrow strips** cross the white slope at every bay line, centred on U 60.3 + 18.29 k. Each strip is about 1.4 m wide, 1.6 m either side of the line, from the ridge to V -9 (L, A, M).
- **Fully glazed bays**: five from U -50 to 42 and three from U 208 to 260. In them the bay lines are pale and the field is green (L, A).

### Airside front

Elevations at U -95, where the apron is 13.4 m (M, good to 0.5 m; L where marked).

| Band | Elevation | Look |
|---|---|---|
| White roof, foot | 25.7 (L) | a pale gutter band under it, about 1 m |
| Upright gap | 23.6 to 25 | dark clerestory windows |
| Low roof over the gates | 23.4 to 23.8 (L) | pale metal, its edge a rounded fascia down to 21.7 (L) |
| Glass | 18.5 to 21.0 | one dark ribbon, mullions every 1.5 m |
| Wall | ground to 18.5 | plain pale grey-beige, with scattered dark doors |

- The wall stands back at V -16.6, about 1.7 m behind the low roof's edge.
- **Gate stubs**: twelve boxes, 4.3 m wide, from the wall to V -30, roof 22.0 m elevation, floor clear of the ground. Middles at U -243.9, -216.5, -161.7, -116.0, -70.2, -24.4, 30.2, 76.2, 121.9, 167.6, 213.3 and 259.0 (L). The published count is twelve too (P, South Concourse assessment).
- **A light mast** stands at the end of each stub, V -30, 31 to 33 m elevation, 18 m above the apron (L).
- The jet bridges beyond the stubs move. Leave them to the apron, or draw them in one parked position.

### Street side

- **Concourse**: overlapping curved metal sheets hang from the edge at V 10, elevation 32. At U -142 the profile runs V 10.8, 32.2; V 13.5, 27.5; V 14.2, 22; V 14.7, 20 (L).
- The sheets' lower edges rise and fall in long arcs, and their ends part to show a dark wall behind (F, [September 2012](https://commons.wikimedia.org/wiki/File:San_Jose_International_Airport_-_Terminal_B.jpg)). Dark grey plinth below, about 4 m high.
- **Hall**: the white roof comes down in front of a slanting glass wall as a perforated metal veil, and lands on white tubular feet at the raised band (F, ArchDaily).
- **Entrance canopies**: flat, U 114 to 174, 186 to 210 and 224 to 262, V 34 to 39.5, 18.9 to 19.4 m elevation, 5 m above the pavement (L).
- The cab sees none of this side.

### Interim gates

| Part | U | Roof elevation | Basis |
|---|---|---|---|
| Corner, gates 29 and 30 | 261 to 276 | 23.4 | L |
| Raised corridor | 263 to 368, V -27.3 to -18.7 | 23.4 to 23.7 | L |
| Lower link | 370 to 397, V -27.7 to -21.9 | 22.25 | L |
| Long corridor | 397 to 635, V -27.6 to -18.6 | 20.15 rising to 20.9, 5.2 m above ground | L |
| Four raised boxes | about 416 to 426, 461 to 470, 509 to 518, 553 to 562, V -26.1 to -18.4 | 22.4, 22.5, 22.7, 22.8 | L |
| Five low boxes on the street side | 471 to 497 and 517 to 534, V -18.6 to -11 | 19.4 | L, OSM |

- It is a steel modular building with corrugated metal panels and clerestory windows (P, [South Concourse assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_Terminal_B_South_Concourse_Final_EA_Main_Doc_April2023.pdf), April 2023). No close photo was found.

### OpenStreetMap

| Id | Covers | Residual against the lidar |
|---|---|---|
| way/95002414, building=yes, no height | link, concourse, hall, gate stubs **and all the interim gates**, in one outline | within 1.5 m along the front; the south end 1 to 2 m short |

**Hide it, and the model must cover all 928 m**, or a hole is left. The international building (way/95002423), the plant block beside it (way/95002422) and the garage (way/189013556) are separate ids and stay.

### Materials and colours

The January 2025 photo is overcast and close to neutral: the white roof reads `#E5E1DF`, very slightly warm.

| Part | Measured, 19 January 2025 | Build with (F) |
|---|---|---|
| White slope and hall roof | `#E5E1DF` | warm white `#E8E6E2` |
| Skylight strips | `#747C85`, pale bar between them `#BDC4C6` | grey-green glass `#6F7E80` |
| Glazed bays | `#6E8791` | green glass `#6B8A86`; greener in the [2010 aerial](https://commons.wikimedia.org/wiki/File:SJC_Terminal_A%2BB.jpg) |
| Low roof over the gates | `#B1B9BE`, edge `#868E96` | pale metal `#B8BDBF` |
| Clerestory gap | `#3F4648` | `#3A4042` |
| Gate glass | `#262D33` | `#22292E` |
| Airside wall | `#9B9C9B` | light grey-beige `#B5B2AB` |
| Stubs and bridges | `#A2A19F`, `#BABEBC` | off-white |
| Street sheets, 11 September 2012 | `#DAD6CF` in low sun; dark plinth `#403F41` | brushed aluminium |

### At night

- Seen from the street, the hall glows **warm yellow-white** through its glass and through the veil, with bright spots at the feet (ArchDaily night photos, published August 2011).
- No airside night photo was found. The gate ribbon and the glazed bays are lit from inside (I): give both a dim warm glow, the ribbon stronger.
- The apron masts carry floodlights. The Commission slides say their replacement starts in late 2026.
- The obstacle file has no entry for the terminal, so no obstruction light is documented.

### What a controller would notice

1. The whole airside front, 845 m off at the nearest, from bearing 20 to 78, seen nearly square on at the hall. All of it lies below the horizon: the raised band by 0.3 degrees, the apron by 1.8.
2. A long white wave with regular dark tick marks, and green bays in two places.
3. The raised band, the only break in the roof line, at bearing 50.
4. The dark glass ribbon, the row of pale stubs and the masts in front.
5. The garage's upper bulk behind the hall.

## Signature hangar row

### Present state

- Eight hangars on the aerial of 28 November 2024: three pairs under one roof each (hangars 1 to 6), an extra one joined to the first pair, and the large hangar 7 at the far end.
- **The extra one, here "hangar 8", was unfinished on 14 April 2020**: the lidar has a gap of 7 m between it and hangar 1. In 2024 the two roofs meet. No document about it was found.
- Published: opened in November 2015 ([Airport Improvement](https://airportimprovement.com/article/san-jose-intl-gains-second-fixed-base-operator/)), completed February 2016 ([Weitz](https://www.weitz.com/projects/signature-flight-san-jose/), read as a search extract).

### Local frame

- **u** runs along the row at bearing **139.05**, toward the tower. **v** points to bearing 49.05, toward the apron.
- The frame's zero is a survey point at **37.363000, -121.936000**, on the apron, not on a building. Use the centres below as model origins, all with `rotation` 139.05.

| Hangar | Centre of the roof | u | v | Ground | From the tower |
|---|---|---|---|---|---|
| 8 | 37.359884, -121.933566 | 363.9 to 441.1 (A) | -83.0 to -44.6 | 14.3 m | 171 m at 278 |
| 1 and 2 | 37.360671, -121.934424 | 209.5 to 363.9 | -83.3 to -44.5 | 14.35 m | 269 m at 294 |
| 3 and 4 | 37.362033, -121.935903 | 9.6 to 163.9 | -83.2 to -44.5 | 14.1 m | 459 m at 305 |
| 5 and 6 | 37.363160, -121.937128 | -156.1 to -1.7 | -83.2 to -44.4 | 13.75 m | 620 m at 309 |
| 7 | 37.364106, -121.938410 | -283.9 to -181.3 | -110.7 to -51.0 | 13.45 m | 775 m at 309 |

### Dimensions

Heights are above each hangar's own ground. All L; published figures in the next table.

| Part | Hangars 1 to 6 and 8 | Hangar 7 |
|---|---|---|
| Roof | 154.3 x 38.7 m a pair, 77.2 x 38.4 m for hangar 8 | 102.5 x 59.7 m |
| Roof edge on the apron side | **14.4 m** | **26.2 m** |
| Roof edge on the street side | 12.8 m | 23.8 m |
| Roof shape | one flat plane, falling 2.2 degrees to the street | the same |
| Overhang | 1.0 m front, 1.1 m back, 0.8 m at the ends | the same |
| Door opening, middle of the front | 66.4 m wide, 8.4 m high | 92 m wide, 19.0 m high |
| Leaves | eight of 8.3 m, on four tracks | eight of 11.5 m, on four tracks |
| Track depth | the outer pair 1.0 m behind the front wall, the inner pair 2.2 m | 1.0 m to 2.6 m |

- **The leaves step back toward the middle**, two by two, so a closed door is a shallow stepped recess.
- In each pair the openings start 5 to 7 m from the outer ends and leave about 10 m of wall between them (L).

### Smaller parts

Elevations in metres (L).

| Part | u | v | Roof |
|---|---|---|---|
| Offices behind each of hangars 1 to 6 | 33 m long: -141 to -108, -50 to -17, 25 to 57, 116 to 150, 224 to 257, 316 to 349 | back to -91.5 | 18.3, with a screened plant pen 11 m long up to 20.7 |
| Entry blocks between offices | -87 to -71, 78 to 95, 278 to 295 | back to -88 | 18.3 |
| Entry block, hangar 8 | 363 to 375 | back to -88.5 | about 18.5 |
| Offices behind hangar 8 | 385 to 439 | back to -92 | 18.8, plant to 21.1 |
| **Curved screens** over the office ends at 139 to 150 and 224 to 235 | with a tail to 134 and 240 | -92 to -83 | a quarter arch: 18.4 at the front, 23.4 at v -88, 24.0 at the wall |
| Curved screen over hangar 8's office | 385 to 404, with a tail to 411 (A) | back to -95 (A) | after the lidar; height UNCONFIRMED |
| Executive terminal, west wing | 177.8 to 188 | -74 to -40 | 19.8 |
| Executive terminal, east wing | 188 to 202.7 | -79.6 to -40.5 | 19.3, rim 20.8 |
| Entrance canopy, open grid | 164 to 178 | -96.7 to -74 | 20.6 to 21.4, tipping up to 23.9 at the street edge |
| Entrance canopy, closed half | 178 to 188 | -96.7 to -74 | the same curve |
| Hangar 7, offices | -183.7 to -167.5 | -92.3 to -45 | 18.2, plant pen to 20.5 |
| Hangar 7, equipment shop | -181 to -167.5 | -110 to -101 | 18.3 |

### Published figures

| Source | Figure | Against the lidar |
|---|---|---|
| [Environmental addendum](https://www.flysanjose.com/sites/default/files/Consult_Report_2013.pdf), October 2013 | six hangars 48 ft high, 14.6 m | 14.4 m |
| The same | hangar 7 86 ft high, 26.2 m | 26.2 m |
| The same | terminal 40 ft, 12.2 m | 6.7 m at the rim, 9.9 m at the canopy's tip: built lower |
| The same | shops 20 ft, 6.1 m | 4.2 m, 6.6 m with the plant pens |
| [Nucor](https://www.nucorbuildingsystems.com/project-gallery/signature-flight-hangar/), 29 November 2018 | each door 28 ft high, 8.5 m | 8.4 m for the six; **not true of hangar 7**, 19.0 m |

The addendum shows a proposal: its elevations differ from what was built, the canopy above all. Its scale bar is also wrong against its own 48 ft. **The lidar wins.**

### Materials and colours

Neither Nucor photo holds a white surface to judge by, and both have a blue sky cast. White is taken from the aerial.

| Part | Measured on the Nucor photos | Build with (F) |
|---|---|---|
| Roof | cream-white on the aerial | white `#EDEDEA`, fine ribs across the short way |
| Lower wall, level ribbed metal | `#878F9D` in sun, `#74859A` in shade | light silver grey `#A3A7AB` |
| Upper band, white ribbed metal | `#BBBDC1` | `#DADBDA` |
| Clerestory panels in the same band, near the street corners and along the back | `#7E95B5`, milky and see-through | pale blue-grey `#B9C4CC` |
| Roof edge and soffit | white; soffit `#9E978C` | `#E6E4DE` |
| Curved screens | `#808E9B` | silver slats |
| Door leaves | `#87A7C3` | near white, one small window each |
| Front wall round the doors | `#486881` in shade | mid grey, darker than the ends |

- **The band's foot is level**, 11 m above the ground, while the roof climbs: the band is 1.5 m high at the street and about 3 m at the apron (M).
- The street wall has drainpipes about every 15.6 m, starting at the end of the first bay (M).
- The apron front, from the small photo in [Airport Improvement](https://airportimprovement.com/article/san-jose-intl-gains-second-fixed-base-operator/) (January 2016): pale band on top, grey wall, near-white doors, each leaf with a low dark window (F).
- **Leave the company name and its emblem off.**

### At night

No night photo was found, and the obstacle file has no entry for any hangar. UNCONFIRMED: build a few small lamps over the doors and no obstruction lights.

### What a controller would notice

1. The near end wall of hangar 8, 130 m off at bearing 273, its roof 5 degrees below the horizon. The white roof planes lie open to view and hide the street side completely.
2. The apron fronts run away at a slant, all doors in one line, to hangar 7.
3. **Hangar 7 alone reaches the horizon**: its front edge is within 0.1 degree of the eye's level at 720 to 820 m.
4. The gaps between the pairs at u 0 and 170 to 205, the second one with the low executive terminal.

### OpenStreetMap

| Id | Covers |
|---|---|
| way/564793910 | hangar 7 **with its offices and equipment shop** |
| way/564793911 | hangars 5 and 6 with offices and entry block |
| way/564793912 | hangars 3 and 4, the same |
| way/564793913 | hangars 1 and 2, the same |
| way/953636595 | hangar 8, the hangar only |
| way/564793914 | both wings of the executive terminal |
| way/564795107, building=roof | the closed half of the entrance canopy only |

**Hide all seven.** All are drawn 1.5 to 3 m too far to the north-west against the lidar, and none has a height. The open half of the canopy and hangar 8's offices are not in any of them.

## Silhouette check

Longitude and latitude, elevation, focal length and image size in pixels. "Lean" is how far an upright line tips to the right. The optical centre is the picture's centre unless given.

| Photo | Camera | Elevation | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower**: [28 February 2024](https://commons.wikimedia.org/wiki/File:San_Jose_International_Airport_-_Air_Traffic_Control_Tower_2024-02-28.jpg) | 37.358901, -121.933230 | 16.4 m | bearing 34.7, 3.3 down | 2780, 2852 x 1622 | 0.2 |
| **Tower, second view**: [assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_ATCT_Final_EA_120225.pdf.pdf), Figure 1-2 | 37.359867, -121.932604 | 16.5 m | bearing 108.3, 7.7 up | 1738, 1184 x 942 | 1.5 |
| **Terminal B**: [19 January 2025](https://commons.wikimedia.org/wiki/File:SJC_Terminal_B_(January_2025).jpg) | 37.364834, -121.928956 | 47.3 m | bearing 53.0, 4.5 down | 1032, 1352 x 1013 | 0.6 |
| **Hangar 2**: [Nucor](https://www.nucorbuildingsystems.com/project-gallery/signature-flight-hangar/), first photo | 37.360985, -121.935396 | 16.1 m | bearing 89.4, 0.5 up | 581, 1000 x 550, optical centre 447, 402 | 1.6 |

- **Tower**: use the 2024 photo. The solved spot lies 6 m from the position stored in the photo. The lowest 6 to 8 m are hidden by trees and a shed.
- **Terminal B**: the position stored in the photo is 1.3 km out, so the camera rests on the lidar and on taxiway marks from the aerial. One pixel is about 0.3 m. Use it for the airside bands and the roof wave between U -260 and 130.
- **Hangar 2**: the picture was straightened after it was taken, hence the shifted optical centre. It shows the street side, which the cab never sees. For the apron side, lay the model over the lidar figures above.
- For all plans, lay the model over the aerial of 28 November 2024.

## Planned works and demolition

| What | Dates | Source |
|---|---|---|
| **New control tower**, 185 ft, about 400 ft west of the old one, with a one-storey base building | contract signed 27 August 2026, ends 31 August 2029 | [USAspending](https://www.usaspending.gov/award/CONT_AWD_697DCK26C00217_6920_-NONE-_-NONE-) |
| Start of its construction | estimated January or February 2027 | [Commission slides](https://www.flysanjose.com/sites/default/files/commission/2026-08-10%20Airport%20Commission%20Slides.pdf), 10 August 2026; the FAA papers of December 2025 say June and December 2026 |
| **Old tower and base building demolished** | after the new one is commissioned; up to 30 months of building and 6 of commissioning | [FAA assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_ATCT_Final_EA_120225.pdf.pdf), [decision](https://www.flysanjose.com/sites/default/files/jwilson/SJC_ATCT_FONSI_ROD_120925.pdf) |
| Radio site (four lattice masts in a walled yard) west of the tower moved to new ground east of the new tower's site | before the new tower is built | FAA assessment |
| **Interim gates demolished step by step** and Terminal B extended by 16 gates | was planned for 2023 to 2028; no start found | [South Concourse assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_Terminal_B_South_Concourse_Final_EA_Main_Doc_April2023.pdf), April 2023 |
| The extension in the city's plan | "part complete", with only the interim gates built | [council document](https://sanjose.legistar.com/View.ashx?GUID=934FEEAA-F16B-493B-A455-9EC0BD00EBA6&ID=15428129&M=F), May 2026 |
| Taxiway V, next part, on the apron side of tower and hangars | from late 2026 | Commission slides |

The Commission's project list of August 2026 has no Terminal B extension in it.

## Where sources disagree

| Point | Sources | Which wins |
|---|---|---|
| Tower height | 158 ft above ground (assessment); 109 ft (obstacle file, addendum) | 109 ft: the lidar and photos give 33.4 m |
| Ground at the tower | 50 ft, 15.24 m (obstacle file); 14.66 m (lidar) | lidar |
| Cab eye level | 23.88 m (assessment); glass from 24.9 m up (both photos, and wall returns in the lidar up to 24.8 m) | the photos and the lidar: 23.88 m is read as the floor |
| Start of the new tower | June 2026, December 2026, early 2027 | early 2027, the latest source |
| Number of hangars | seven (Nucor, Weitz, addendum); eight on the aerial | eight |
| Length of hangar 8 | 69.5 m (lidar, unfinished); 77 m (aerial) | aerial |
| Interim gates | "31 to 36" in older notes; eight gates, 29 to 36 (assessment) | eight: two of 2017, six of 2019 |
| Old second tower | listed in the obstacle file; absent in lidar and aerial | absent |

## UNCONFIRMED

| Open point | Build meanwhile |
|---|---|
| State after 8 August 2025 | as described; look for a newer aerial before release |
| Tower: eye height, inferred from the floor | 40.1 m elevation |
| Tower: east and north faces of shaft and cab, whips on the east side | repeat the north face; three more whips |
| Tower: red lamps, number, place and flash | two steady red lamps on opposite corners of the rim (chosen) |
| Tower: colour and windows of the base building in good light | dark grey band, dark brick, windows on the two sides seen |
| Terminal: airside at night | dim warm ribbon and glazed bays |
| Terminal: outline of each street sheet | three or four long overlapping sheets, from the 2012 photo |
| Interim gates: colour and windows | light grey ribbed metal, a thin high window band |
| Hangars: apron front in detail; colours in neutral light | the bands and greys above |
| Hangar 8: door, screen and band heights | as hangar 1 |
| Hangars: lamps | a few over the doors |
| The terrain height the app draws at all three | compare with the ground elevations above |

- The Weitz page refused a direct fetch and was read only as a search extract. No figure here rests on it but the completion date.
- The assessment's photo taken from the tower (Figure 1-3) is no check on the eye height. Its best fit is a camera about 19.5 m above the ground, at the top window of the shaft's west strip, not in the cab. The fit is poor, 6 pixels.
- The Airport-Data page refused a direct fetch (error 403) when the photos were fetched again, so nothing in the tower's figures rests on it.

## References

Links only. The photos are under their own licences and are not committed.

| Link | Kind | Shows | Date |
|---|---|---|---|
| [USGS lidar CA_SantaClaraCounty_2020](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SantaClaraCounty_2020/ept.json) | survey | all plan and height figures | 14 April 2020 |
| [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) | aerial | **newest close view** of all three from above | 28 November 2024 |
| [Tower, Commons](https://commons.wikimedia.org/wiki/File:San_Jose_International_Airport_-_Air_Traffic_Control_Tower_2024-02-28.jpg) | photo | **best tower outline**, colours in sun | 28 February 2024 |
| [Terminal B from the air, Commons](https://commons.wikimedia.org/wiki/File:SJC_Terminal_B_(January_2025).jpg) | photo | **airside front** | 19 January 2025 |
| [Terminal B street side, Commons](https://commons.wikimedia.org/wiki/File:San_Jose_International_Airport_-_Terminal_B.jpg) | photo | overlapping sheets, north end | 11 September 2012 |
| [Terminals A and B, Commons](https://commons.wikimedia.org/wiki/File:SJC_Terminal_A%2BB.jpg) | photo | roof from above, green bays | 7 February 2010 by its own data |
| [Airport from the west, Commons](https://commons.wikimedia.org/wiki/File:2025-08-09_02_13_11_UTC_View_of_San_Jose_Mineta_International_Airport_in_San_Jose,_Santa_Clara_County,_California_from_an_airplane_heading_for_San_Francisco_International_Airport.jpg) | photo | **newest view**: all three standing; too far for detail | 8 August 2025 |
| [ArchDaily](https://www.archdaily.com/159529/norman-y-mineta-san-jose-international-airport-terminal-b-fentress-architects) | photos and drawings | section, plans, **night views** of the hall | August 2011 |
| [Nucor](https://www.nucorbuildingsystems.com/project-gallery/signature-flight-hangar/) | photos and text | hangar street side, canopy, door height | 29 November 2018 |
| [Airport Improvement](https://airportimprovement.com/article/san-jose-intl-gains-second-fixed-base-operator/) | article | small photo of the apron doors | January 2016 |
| [Airport-Data](https://airport-data.com/airport/photo/003713) | photo | tower and base building from the airfield | 16 May 2007 |
| [FAA tower assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_ATCT_Final_EA_120225.pdf.pdf) | official document | eye level, areas, photos, replacement | December 2025 |
| [FAA decision](https://www.flysanjose.com/sites/default/files/jwilson/SJC_ATCT_FONSI_ROD_120925.pdf) | official document | demolition, dates | December 2025 |
| [South Concourse assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_Terminal_B_South_Concourse_Final_EA_Main_Doc_April2023.pdf) | official document | interim gates, extension | April 2023 |
| [Environmental addendum, Signature](https://www.flysanjose.com/sites/default/files/Consult_Report_2013.pdf) | official document | hangar heights, site plan, elevations | October 2013 |
| [Airport Commission slides](https://www.flysanjose.com/sites/default/files/commission/2026-08-10%20Airport%20Commission%20Slides.pdf) | official document | project status | 10 August 2026 |
| [Council document on the master plan](https://sanjose.legistar.com/View.ashx?GUID=934FEEAA-F16B-493B-A455-9EC0BD00EBA6&ID=15428129&M=F) | official document | list of future projects | May 2026 |
| [Contract for the new tower](https://www.usaspending.gov/award/CONT_AWD_697DCK26C00217_6920_-NONE-_-NONE-) | official record | award, end date | 27 August 2026 |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) | official record | tower tip, lighting code | read 25 December 2026 |
| [AirNav KSJC](https://www.airnav.com/airport/KSJC) | database | field elevation | 25 December 2026 |
| [Weitz](https://www.weitz.com/projects/signature-flight-san-jose/) | company page | completion of the hangars | February 2016 |
