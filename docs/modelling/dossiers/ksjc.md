# KSJC modelling dossier

San Jose Mineta as it stands: the control tower with its base building (1994), Terminal B with its concourse (2010) and the interim gates (2017 and 2019), the Signature hangar row (2016, with a later eighth hangar), Terminal A (1990, rebuilt in 2010) and the rental-car garage (2010). Issues TC3D-543 (Model KSJC scenery: control tower and key buildings), TC3D-685 (Model KSJC: Terminal A) and TC3D-687 (Model KSJC: rental-car garage).

## Read this first

- **The tower is to be replaced and then demolished.** The contract for the new one was awarded on 27 August 2026 and runs to 31 August 2029. The old tower stays in use until the new one is commissioned.
- **158 ft is not the tower's height above ground.** It is close to the obstacle file's height above sea level, 159 ft. The whips end 33.4 m above the ground, the roof rim 29.9 m.
- **The field elevation is 4.3 m above the tower's ground.** An eye height taken from the ground and put on the field elevation stands 4 m too high.
- **The published "cab eye level", 23.88 m, lies about 1 m under the glass.** It fits the cab's floor. The eye is at about 25.4 m: see "Eye height".
- **Shaft and cab have different plans.** The shaft is a plain square. Cab and walkway have eight sides, four long and four short, not a regular octagon.
- **There are eight Signature hangars, in five blocks, and the nearest stands 130 m from the cab.** The published count of seven leaves out the last one, which the lidar caught unfinished in April 2020.
- **Terminal B's roof and ground both climb to the south-east**, by 0.3 %: about 1.4 m over the main building.
- The 2020 Commons photo titled "San Jose International Airport Terminal B, June 3, 2020" shows another airport, with signs in Spanish. Do not use it.
- **Nothing decided replaces or demolishes Terminal A.** The city's plan of May 2026 keeps it, and money goes into its upkeep. The street in front of it is a building site until 2028.
- **Hiding Terminal A's outline is not enough**: the bridge to the car park and the two canopy edges are buildings of their own.
- **The rental-car garage reaches the horizon.** Its rim is level with the cab's eye, and its top shows over Terminal B along 18 degrees.
- **The artwork "Hands" on the garage's river side is not modelled.** A plain, evenly dotted mesh takes its place; the cab never sees that side.
- **The garage's two round ramps are missing from OSM.** The model brings them.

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

The [brief](../briefs/ksjc-signature-hangars.md) measured these again and wins: roof edges 14.25 and 12.65 m (hangar 7: 26.05 and 23.63), openings 68.5 m wide in leaves of 8.56 m, and hangar 8's roof to u 440.6.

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

## Terminal A

Issue TC3D-685 (Model KSJC: Terminal A). Opened in 1990, rebuilt and extended in 2009 and 2010. Gates 1 to 8 are in the northern pier, 9 to 14 in the main building, 15 and 16 in the international building.

### Present state

- **It stands, in the form the lidar has.** The newest airside view is a [film from a departing aircraft, 14 December 2025](https://www.youtube.com/watch?v=giqxkGjzjQk), seconds 45 to 54. The newest street view is a [walk of March 2026](https://www.youtube.com/watch?v=rdvvwXz2fjU), seconds 40 to 130.
- NAIP photos, public domain, 0.6 m pixels, of [29 May 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/37121/m_3712141_ne_10_060_20240529.tif) and [19 May 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/37121/m_3712141_ne_10_060_20220519.tif) show every roof where the lidar has it. **N** below means read in NAIP. No Esri imagery was used for this chapter or the next.
- The street in front has been a building site since spring 2026: see "Planned works and demolition". It changes islands and shelters, not the building (P).
- **"A three-gate Terminal A ground load facility", opened in March 2026, is San Antonio's**, not this airport's. A search for news of Terminal A finds it.

### Local frame

- **The axes are Terminal B's**: u to bearing **138.85**, v to bearing 48.85, toward the street, and the same v 0. Only the zero of u moves: Terminal A's u is Terminal B's U plus 523. The international building ends at u 230, which is U -293.
- u 0 is the middle of the main building, which is symmetrical about it. The point u 0, v 0 is **37.369512, -121.929521**, 1,109 m from the tower at bearing 9.8.
- For a model origin near the middle of the footprint use u -98, v -8: **37.370130, -121.930317**. `rotation` 138.85.
- **Zero height**: the apron before the main building, **11.7 m** elevation. All heights here are elevations.
- **Ground** (L): apron 11.15 at u -280, 11.3 at -150, 11.7 at 0, 12.1 at 90, 12.6 at 180. Street 10.9 to 11.0 before the main building, 11.7 at u 150.

### Main building, plan and roofs

All L, good to 0.1 m in height and 0.3 m in plan.

| Part | u | v | Roof elevation |
|---|---|---|---|
| Front hall over the gates | -43.5 to 43.5 at the front, widening on 45 degree cuts to about ±60 at v -20 | -37.4 to -17.5 | 22.05 to 22.5, highest at the front edge |
| Main hall | ±82 at the front corners, cut at 45 degrees to ±95.3 | -17.5 to -4.8 | 21.8 to 22.2 |
| End blocks | ±76.5 to ±95.3 | -9 to 7.7 | 21.9 to 22.3 |
| **Middle block, top tier** | ±47 | -4.8 to 1.8, then a triangle to a point at u 0, v 24 | **24.9 to 25.05** |
| Step beside the top tier | ±47 to ±51.4 | -4.8 to 1.8 | 23.6 |
| Second tier | a strip about 5 m deep along the triangle | point at v 29 | 23.5 |
| Third tier | the same | point at v 33.6 | 22.1 |
| Fourth tier, over the street entrance | ±31 | to v 23.8, then in to the bridge | 20.7 |
| Sunk strips | ±51.6 to ±76.5 | -3.8 to 1.7 | 20.7 |
| **Kerb canopy**, both sides | ±83, its inner edge running along the triangle | 1.8 to 25.5 | 16.7, with a rim of 17.0 along the kerb |
| Open stairs down to the street | ±83 to ±95 | 7.7 to 18 | falling from 16.5 to 12.6 |
| **Bridge to the garage** | ±4.3 | 35 to 49 | 20.7 |

- **The triangle's sides run at 45 degrees.** The top tier's outline is ±36 at v 4, ±34 at v 6, then steps in to ±12 at v 11 and narrows to the point. The other tiers run parallel to it.
- Along each long side of the triangle lies a sloping glass strip, in two steps at 19.3 and 17.9, down to the canopy.
- The canopy's two halves differ in nothing but the bridge between them. Its slab is thick: the front edge shows about 1.5 m of pale panel (F).
- The bridge is a storey high. Its underside is not in the lidar; OSM has 4.2 m of clearance, which fits the street film.

**Roof plant** (L): on the front hall, two walkway-linked groups near u -23 and 21, v -32 to -12. Their large units are 12 x 4 m, top 25.3, at u -23.5 to -11.5, v -26 to -22 and u 10 to 22, v -28.5 to -24.5. Frames beside them end at 24 to 24.7. **A see-through screen stands round them**, top 25.1, on the line (±36.3, -19.5), (±36.3, -22.1), (±25.9, -32.5) in u and v (L, N). On the canopy, two units each side near u ±69 and ±56, v 6, top 18.8.

### Northern pier

| Part | u | v | Roof elevation |
|---|---|---|---|
| Whole pier | -290.7 to -125.2 | front at -40.9 | 19.7 at the edges, 20.15 along a ridge at v -26 |
| North head | -290.7 to -252.5 | back to -13.4 | the same |
| Waist | -252.5 to -169 | back to -26.8 | 19.8 to 20.2 |
| South head | -169 to -125.2 | back to -13.4 | the same |
| Door box, north end | -294.5 to -290.7 | -27.4 to -22.5 | 21 |
| Front box | -264 to -259.5 | -45.3 to -40.9 | 19.8 |
| Slanting link to the main building | from -125, v -34 to -26.8, to -95, v -10 to -5 | 7.3 m wide, at 45 degrees | **climbs** from 19.65 at u -113 to 21.0 at u -90 |

- **Low plant screens** stand on the roof, tops 21.6 to 22.0, that is 1.8 m high (L). Their boxes: u -278 to -259, v -37 to -17; u -248 to -241 and -223 to -192, v -35.5 to -27.5; u -168.5 to -162, v -37 to -27.5; u -156.5 to -137.5, v -34.5 to -15.5.
- The units inside end level with the screens or a little higher, about 22.0.

### Airside front

This is the side the tower sees, from the front and a little to the right. M values come from the film frames at 48.2 s (camera below), 49.6 s and 51.6 s, good to about 0.5 m in height and 1 m along u; L where marked. The frame at 49.6 s reads up to 1 m low beyond u 60.

**Main building, front hall**, u -60 to 60:

| Band | Elevation | Look |
|---|---|---|
| Roof lip and fascia | 22.1 (L) to 20.5 | plain pale metal, no joints seen |
| Upper glass | 20.4 to 18.6 | **green, opaque-looking**, the brightest band of colour on the building |
| Lower glass | 18.6 to 16.4 | nearly black, some panes green |
| Sill band | 16.3 to 14.8 | mid grey metal; it stands out about 1 m beyond the roof edge (L) |
| Undercroft | 14.8 to the ground | open, black, with columns and parked equipment |

- **Above it** the screen round the roof plant, light tan, 22.2 to 25.1. Its edge crosses in two frames at u 36.7, v -21.8, on the corner of the frame in the lidar; the dusk film of 2021 shows sky through it. The middle block's wall behind it is dark red-brown.
- The airport's own [tenant criteria](https://www.flysanjose.com/sites/default/files/tenant_guidelines/SJC%20Tenant%20Improvement%20Design%20Criteria_2019%200415_with_Exhibits.pdf) say the glass wall "is slanted outward". Measured (L): the lower glass leans out 1.4 m from 16.3 up to 18.85, and the upper glass leans back from there, by about 1.1 m for each metre up.

**Main building, sides**, u ±60 to ±82, wall at v -17.7: dark ribbon windows with level pale lines from 21.8 to about 16.8, then a dark red band to about 14, then open or dark (M). A pale upright, u 59.2 to 61.3, joins the front hall's side from the lip to about 15.5 (M).

**Pier and link**: plain off-white wall from 19.7 down, cut by two bands of black glass.

| Opening | u | Elevation |
|---|---|---|
| Upper band, long run | -186 to -150.5, and -147.5 to -144 | 14.9 to 17.4 |
| Upper band, single window | -197 to -191.5 | 14.9 to 17.3 |
| Upper band, south corner | -132.5 to -125.2, going on round the link to -100 | 14.7 to 17.3 |
| Ground band | -180 to -150 and -142 to -133 | 11.9 to 13.4 |
| Door | -131 to -129 | to 13.5 |

- Under the link it is open, on pale piers about 4 m apart. The wall between u -100 and the main building is blank.
- North of u -200 the same scheme goes on, two more upper windows at least (F, film at 53 s). Their places are UNCONFIRMED.
- **Four fixed walkways** stand still and are built: from (61, -18) to (78.5, -35.5), (84, -16.5) to (109.5, -29), (-61, -18) to (-61, -38) and (-84, -16) to (-100, -35), tops 19.05 falling to 18.5 (L). The one east of the front hall stands on a pale round post about 6.5 m before its outer end (M, 1.5 m). So is the corridor at the pier's north end, u -309 to -291, v -43 to -38, top 16.9 to 17.6.
- **Camera of the frame at 48.2 s**, solved from nine points of the lidar, 2.3 pixels: u 146.8, v -313.2, elevation 25.9, bearing 46.7, 6.5 up, focal length 1816 on 1920 x 1080, lean -7.5.
- Jet bridges leave the front at u -277, -232, -187, -149, -84, -61, -29, 30, 61 and 84 (L, near ends). They are not built.

### Street side

The cab sees none of it. From the [walk of 2024](https://www.youtube.com/watch?v=ZCg540IwePk), its first 30 s and second 360, and the walk of March 2026.

- Walls of the triangle, its tiers and the bridge: **dull red-brown panels in level bands about 1.2 m high**, with pale metal lines and narrow dark glass strips between them. A cream line runs along the top edge of every tier too (F, walk of 2024 at 360 s). Each tier steps back, so the whole reads as stacked slabs. The tiers' edges, 25.0, 23.55, 22.1 and 20.65, lie 1.45 m apart: a panel and a dark strip each (L).
- The bridge has the same bands and one long dark window in the middle.
- Under the canopy: round columns clad in stainless steel, near-white soffit, dark shopfront glass. Canopy edge pale grey panels, shaded blue in the films.
- At u 83 to 95 a wide open stair climbs from the street, beside a white panelled block.

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/157607670 | building=yes, layer=2, name Terminal A, no height | pier, link, main building and the third and fourth tiers; within 1 m of the lidar. It leaves out the stairs and the canopy's outer 4 m |
| parts inside it | way/1065764145, 1065764147 to 1065764164, 1065913031, 1065913032, 1091758231 | roof levels, most within 0.4 m of the lidar. way/1065764159, the pier, has 20.82 for a real 19.9 |
| **way/1065764165** | building=yes, name SkyBridge, 20.53, min_height 4.2 | the bridge, u -16 to 15, v 23 to 53: **a building of its own**, over the road, reaching to the garage |
| way/1065764146 | building=roof, height 4 | canopy edge, u -83 to -25, v 21 to 25 |
| way/1091758232 | building=roof, height 4 | canopy edge, u 25 to 82, v 21 to 25 |

- **Hide** way/157607670, way/1065764165, way/1065764146 and way/1091758232. Hiding the first takes its parts with it, and nothing beside the building.
- **The model must bring the bridge as far as v 53**, or a gap opens between terminal and garage. The bridge's end lies under the garage part way/1091758210 (v 48 to 53, 24.84).
- **Keep** way/25356322, the car park across the street, with its 18 building parts. It has the bridge's landing at u ±12, v 48 to 73.
- **Keep or hide together with it**: way/95002423, the international building. It touches this one at u 88 to 95, v -11 to -5, and Terminal B's model at u 230.
- **Keep** way/95002422, the plant block at u 207 to 240, v 2.5 to 21. It touches nothing of this model.
- **The app draws all of these outlines with their parts**, the car park's too (seen in the app on the branch of TC3D-685).

### The international building beside it

Way/95002423, gates 15 and 16, joins Terminal A to Terminal B. If it is modelled too, these are its roofs (L):

| Part | u | v | Roof elevation |
|---|---|---|---|
| Main block, north | 103.8 to 190 | -6.8 to 10 | 25.4 to 26.0, street parapet 26.7 |
| Main block, south | 146.2 to 230.5 | -17.4 to -3 | 25.5 to 26.1 |
| Rooftop rooms | 107 to 119.8 and 174 to 187 | -4.7 to 9 | 26.8, their inner parts 27.8 |
| Corridor to Terminal A | 89 to 146 | -11.4 to -6.8 | 21.2 to 21.7 |
| Bulging street front | 119 to 190 | 10 to 18 | 21.2 |
| Street canopy | 152 to 187 | to 21.6 | 16.6 |
| Low apron boxes | 104 to 146, and to 170 | to -18 and -25 | 16.5 |
| Two gate stubs | 171 to 175 and 226 to 230 | to -30 | 20.2 |
| Link to Terminal B | 230.5 to 262 | -17 to -3 | 22.4 to 22.7 |

- Airside: off-white panels with one black window strip at u 125.5 to 143.7, elevation 22.0 to 23.2, and one at 17.8 to 19.0 along the corridor. From u 147 to 229 a large blue-grey glass wall, 17.3 to 23.9, in bays of about 3.05 m, with a low row of panes under it at 14.3 to 15.4 (M, film at 48.2 s).
- Street side: pale green glass from 16.6 up, off-white panels above it (F, March 2026).

### The car park behind it

Way/25356322 stays, but it is the terminal's backdrop from the cab. L: two wings at u ±55 to ±164, v 53.6 to 94, roof 26 to 28; a lower middle deck at 21.0 to 21.3; a core at u ±11.7, v 63 to 73, top 29.1. Six stair towers rise to 31.7 to 32, the two at u ±55, v 72 to 33.8.

- The [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) lists the southern one as 06-028178, "tower", 78 ft above ground and 116 ft above sea level, 35.4 m. The lidar's highest return there is 35.5 m. Its lighting code is U, unknown.
- Red-brown parapet bands with white posts between dark openings (F, film). After dark the open decks glow warm ([drive of early 2024](https://www.youtube.com/watch?v=pLvJXMMwwO4)).

### Materials and colours

The December 2025 film looks through haze: its sky reads `#8E9499`, so walls come out far too dark. Use it for contrast between parts. NAIP is not calibrated.

| Part | Measured | Build with (F) |
|---|---|---|
| Main roof | at the white limit in NAIP 2024, `#C3C4C7` in 2022 | white `#EBEBE8` |
| Pier roof | `#DDD8C6` in NAIP 2024, `#A6A6A2` in 2022: clearly darker than the main roof | pale warm grey `#C9C5BC` |
| International building, roof | `#C5BFAE` in NAIP 2024 | warm grey `#B5B1A8` |
| Front fascia | `#6A6D6F` in the film, 0.63 of the international wall's brightness | mid grey `#A6AAAC` |
| Pier and link wall | `#616564` in the film | off-white `#D9DAD8` |
| Upper glass, front hall | `#445555` in the film, bluish green | green glass, tint from the street glass `#9DDAD9` of March 2026, much darker |
| Lower glass | `#363940` in the film | neutral dark glass `#2B3138` |
| Screen on the front hall | `#5F5C5C` in the film, 0.38 of the international wall's brightness | tan `#968D83` |
| Red-brown bands | `#664652` in shade, 2024 walk, blue cast | dull red-brown `#7E544F`, the one colour over the neutral limit |
| Canopy columns | mirror-like steel | stainless row |

### At night

- [Film of a night landing, May 2025](https://www.youtube.com/watch?v=Lp67Ag3VSes), from 168 s: the pier's white walls are **floodlit by the apron masts**, evenly and bright, neutral to slightly warm. The glass bands are lit warm behind them.
- The international building's glass wall shows a warm orange-white glow with bright level strips. The front hall's glass is dimmer than either.
- An older film, [April 2021](https://www.youtube.com/watch?v=j_pMzvOY3X0), shows the upper pier windows dusk-lit with a yellow light and the undercroft with a few yellow lamps.
- Red lights stand over the building in the May 2025 film. The lidar has eighteen masts round the pier and the front, tops 30.8 to 32.1, and the lights may be theirs. **No lamp on the terminal itself is proven.**

### What a controller would notice

1. The airside front from bearing 358 to 13.5, 1,040 to 1,285 m off, seen a little from the right. All of it lies below the horizon: the roof by 0.8 to 1.0 degree, the apron by 1.5.
2. A **long low building in three pieces**: the off-white pier with black window bands on the left, the green and black glass front in the middle, the pale international building on the right.
3. The brilliant white roof of the main building against the duller pier roof.
4. The tan screen on the front hall's roof and the red-brown wall behind it, then the red-brown car park with its stair towers, 0.3 degree under the horizon.
5. The triangle of roof tiers is seen almost edge-on: the top tier hides the others.

## Rental-car garage

Issue TC3D-687 (Model KSJC: rental-car garage). Opened in 2010 across the road from Terminal B. The airport calls it ConRAC or Hourly Lot 3.

### Present state

- **It stands unchanged.** Newest dated views: the [film of 14 December 2025](https://www.youtube.com/watch?v=giqxkGjzjQk) at 40 s, from the airfield; the [walk of March 2026](https://www.youtube.com/watch?v=rdvvwXz2fjU), its first 25 s, from the river side; a [walk to the counters](https://www.youtube.com/watch?v=Hn_Hzo3M7QI), put online in March 2026. A [drive past it](https://www.youtube.com/watch?v=GrA98JpP0PQ) was put online in September 2026; its day is not given.
- Best photo of the screens: [Commons, 7 October 2025](https://commons.wikimedia.org/wiki/File:Screen_walls_at_the_SJC_parking_garage.jpg).
- **The river side carries "Hands", a copyrighted artwork. It is not modelled**: a plain dotted mesh takes its place, given below. No picture of it goes into the repository.

### Local frame

- **Terminal B's frame as it is**: U to bearing **138.85**, V to 48.85, zero at 37.365964, -121.925636. All edges of the building fit it within 0.1 degree.
- Middle of the building, for a model origin: U 228, V 130, **37.365188, -121.922838**, 993 m from the tower at bearing 51.9. `rotation` 138.85.
- **Zero height**: the pavement on the terminal side, **13.7 m** elevation. Heights are elevations.
- **Ground** (L): 13.8 at U 100, 13.6 at 200, 13.8 at 300, 14.0 at 380 on the terminal side; 14.0 to 14.3 on the river side, 14.9 at the east corner.

### Plan

All L, 14 April 2020, good to 0.2 m. The same in NAIP of 29 May 2024.

- **Terminal side**: straight at V 85.9 from U 84 to 384.
- **North nose**: round. Through U 84, V 86; 76, 90; 73.1, 99.5; 76, 111; 79, 116.5; 85, 120.6.
- **River side**, V by U. **Across the mouth of the notch, U 163 to 197.5, the mesh stands free and ends at 37.3**, with no band and no rim (L):

| U | 91 | 109 | 127 | 145 | 163 | 199 | 220 | 240 | 260 | 280 | 300 | 320 | 340 | 360 | 380 | 402 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| V | 123.3 | 130.7 | 138.2 | 145.7 | 153.0 | 167.8 | 175.1 | 180.7 | 184.2 | 186.7 | **187.5** | 186.7 | 184.3 | 180.8 | 177.1 | 172.9 |

- It is dead straight from U 91 to 199, then a long flat curve.
- **South end**: from V 85.9 to 141 at U 384, out to U 402.3, on to V 172.9.
- **Notch on the river side**: from U 163, V 153 to 174.5, 121 and 174.8, 109; along V 109 to U 198.3; back out to V 167. A round ramp stands in it. **The mesh runs on across its mouth**, in front of the ramp.
- The part north of U 187 is the service block, the rest the car decks. A joint in the roof marks the line. Another runs across at U 291.

### Heights

| Part | Elevation | Basis |
|---|---|---|
| Rim, white edge all round | **41.00**, 27.2 m above the pavement; a crest of 41.25 to 41.4 lies 0.4 to 0.6 m behind it | L |
| Roof deck | 40.4 to 40.6 | L |
| Parapets of the levels, south end, tops | 19.05, 22.8, 26.5, 30.2, 33.9, 37.6 | L |
| Openings over them, south end | 1.8 m high, so each concrete band is 1.9 m high | L, M |
| Floor beams, south end, top | 18.4, 22.1, 25.8, 29.5, 33.2, 36.9 | L |
| Storey height | **3.71 m** | L; P 12 ft 2 in, the same |
| Screens, top edge | 37.3 | L |
| Screens, foot | 18.7 | L, M |
| Concrete beam under the screens, foot | 18.00; the pale fascia under it ends at 17.20 | M |
| Mesh, foot and head rail of the dotted part | 18.65 and 37.3 | L |
| Ledge along the mesh's foot, sloping | 18.65 at the mesh, 18.2 at 1.25 m out | L |
| Plant boxes on the roof | 45.8 to 46.0 | L |

- **No published height was found.** Levels are given as seven and eight; the lidar has seven decks with the ground, and the roof, which carries no cars.
- Structure: precast concrete, bays of 36 x 60 ft, 11.0 x 18.3 m (P, [Watry](https://watrydesign.com/project/mineta-san-jose-international-airport-conrac-parking-structure)).

### Roof

- White and flat, falling less than 0.2 m.
- **Solar array**, dark, two fields with a 3 m lane between them at U 289.5 to 292.5. Rows run along V, **1.50 m apart**, tops at about 41.0. The U strips below give each field's V range (L, N):

| U | 207 to 217 | 217 to 238 | 238 to 258 | 258 to 289 | 292 to 312 | 312 to 333 | 333 to 375 | 375 to 391.5 |
|---|---|---|---|---|---|---|---|---|
| V | 95 to 155 | 95 to 168 | 110 to 175 | 121.5 to 179 | 121.5 to 179 | 105 to 179 | 95 to 174 | 150 to 167 |

- **Two plant boxes**, U 277.6 to 290.2 and 291.6 to 304.8, V 96.2 to 100.8, top 45.8 with a rim at 46.0. Pale grey louvred screens (F). They are the highest thing on the building.
- **Panel antennas**, white, in three groups on the rim: on the nose, near U 280 and near U 312, up to 3 m over it (M, film of March 2026). The lidar has none of them.
- Smaller: a box at U 158.6 to 163.8, V 134 to 140, top 44.5; a unit at U 254, V 96, 43.1; one at U 272.5, V 108.5, 42.7. A row of small vents along V 91.5, 0.3 to 1.2 m high, every 9 to 11 m.
- North of U 187 the roof is otherwise bare.

### Terminal side: eight curved screens

This is the side the tower sees. A flat **fine grey metal mesh** at V 85.9, in panels 3.66 m wide (M), runs over all the screens from 37.3 to the rim and fills the gaps between them. **Behind the screens there is none**: the bare decks show past both edges of each screen, and in a strip of about 1.2 m beside the next one (L, M).

| Screen | U | Foot |
|---|---|---|
| 1 | 92 to 141.5 | its outer sheet comes down to 14.6 at U 100 |
| 2 | 147 to 179.5 | 18.7 |
| 3 | 185 to 211 | 18.7, on the "Parking" canopy |
| 4 | 216.5 to 247.5 | 18.7 |
| 5 | 253 to 284.5 | 18.7 |
| 6 | 289.5 to 322 | 18.7, over the main entrance |
| 7 | 327.5 to 358.5 | 18.7. The level surface at 16.6, U 330 to 342.5, V 82 to 85, is a low flat canopy (L) |
| 8 | 364 to 384.5 | 18.7 |

- **Shape in section** (L): bowed toward the road. V 84.3 at the foot, **83.8 at elevation 25 to 30**, 84.1 at 33, 84.5 at 36, 85.0 at the top edge, 37.3. The deepest gap to the mesh is 2.1 m.
- **Level ribs** all the way up, 0.30 m apart (M).
- **Each screen is two sheets**, an upper one over a lower one that sits a little deeper. The upper one's lower edge is a white rail in a long flat arc. The upper sheet looks paler.
- **The arcs make one long wave along the front.** Elevation of the rail: 14.6 at U 100, 20.9 at 120 (L); 26.6 at 141.5, 27.9 at 147, 32.2 at 179.5, about 32.7 at 185 to 211, 32.4 at 216.5, 28.2 at 247.5 (M).
- South of that it falls from 26.9 at U 253 to 18.7 at U 281.5 (L, M). Screen 6 has no rail. On screen 7 it rises from 18.7 at U 328.5 to 26.7 at 358.5, on screen 8 from 28.0 at 364 to 31.1 at 384.4 (L, M; film of March 2026 at 28 and 44 s).
- **A dark upright slot stands in the plain mesh** at the roof's joint, U 187.35 to 188.50, from the head of screen 3 up to 39.65 (M, October 2025).
- **White curved edge tubes** close both sides of each screen, with white zigzag braces back to the concrete, two a storey. In the gaps the concrete floors and rails show, one a storey (F, October 2025).
- **Ground floor**: open and dark, round and square concrete columns about 18 m apart, a pale beam above. Flat white canopies at the two entrances, V 82.9 to 86, top 18.85: U 184 to 211 and U 290 to 322 (L).
- White letters stand on both canopies. They are signs: leave them off.

### River side: the plain dotted mesh

What the artwork is made of, so that a plain screen can take its place:

| Property | Value | Basis |
|---|---|---|
| Run | from U 86.5 on the terminal side (M) round the nose and along the whole river side to U 402, 378 m | L; P 1,250 ft, 381 m |
| Dotted height | 18.65 to 37.3, 18.65 m | L; P 62 ft, 18.9 m |
| Plain mesh band above | 37.3 to 41.00 | L |
| Panels | 107 for the whole run, so about **3.55 m wide**, one panel high | P count; I size |
| Outer layer | chain-link fence, 2 in, 51 mm diamonds | P |
| Dots | round, flat, white plastic, **2 in, 51 mm** across, snapped into the diamonds | P |
| Number | 360,000 or 400,000 | P, two sources |
| Inner layer | a finer mesh, dark grey, close behind | P, F |

Sources: the [artist's page](https://christianmoeller.com/Hands-1), the [national arts register](https://www.americansforthearts.org/by-program/networks-and-councils/public-art-network/public-art-year-in-review-database/hands) and [Stark Insider](https://www.starkinsider.com/2009/07/hands-deserve-hand.html) for the panel count.

- **Even spacing for the plain version**: 400,000 dots over 380 x 19 m are 55 a square metre, one every **0.135 m** each way. They cover 11 percent of the surface (I, worked out).
- **Set them on a regular diagonal grid, the same everywhere.** No cluster, gradient or outline: any change of density begins to draw a picture.
- **Overall tone**, March 2026, in open shade under a blue sky: the whole dotted field averages `#5E6B81`, the bare mesh above it `#405664`, a dot `#A3C1D2` or lighter. The field is thus about 9 L\* lighter than the bare mesh.
- **Build** one tile that wraps both ways: ground `#8C9297`, dots `#E4E5E3`. At 300 m a dot is about a quarter of a pixel, so the far tone is what counts: about `#989CA0`, lighter than the plain band, as in the films of March and September 2026. The relief is under 0.01 m, so colour only.
- Panel joints: fine upright lines, 3.55 m apart. A thin rail at 37.3. Two open slits, U 197.5 to 198.1 and 290.75 to 291.2 (L).
- Below the ledge a **dark brown wall** stands in line with the mesh, partly behind a green hedge (L, F, drive). Openings at U 109 to 119.5 and U 142.5 to 160, the car entrance (L, F).

### South end and round ramps

- **South end**: bare concrete. Seven open levels in three bays, bands 1.9 m deep and openings 1.8 m high, and small white rooms in the middle bay, V 158 to 161, one on each level seen, five in all (M, F, drive). The mesh ends at the corner in a clean upright edge.
- **Two round ramps**, light concrete drums with an open well: outside radius 13.9 m, inside 5.7 m (L).

| Ramp | Centre | Top, rising to the link | Link |
|---|---|---|---|
| In the notch | U 184.2, V 146.3 | deck 33.1 to 36.8, parapet 1.25 m over it | to the main block at U 198 |
| South end | U 399.1, V 125.8 | deck 33.0 to 36.7, parapet 1.25 m over it | to the main block at V 141 |

- Their walls are plain bands with long openings, one a storey. Stair blocks beside them: U 194 to 198, V 113 to 122 and U 384 to 388.5, V 106 to 114, tops about 35, corners to 37.8.

### OpenStreetMap

| Id | Tags | Covers | Residual against the lidar |
|---|---|---|---|
| way/189013556 | amenity=parking, building=yes, multi-storey, no height or levels | the whole block with the notch, **without both round ramps** | within 1.5 m; its terminal side follows the screens |

- **Hide** it. It has no building parts, and nothing beside the garage goes with it.
- **The ramps are in no outline**, so today they are missing from the app. The model brings them: the southern one stands outside the outline.
- **Terminal B's model is not touched.** Its street canopies end at V 39.5, 44 m away. The bus shelters in the road between, way/366017864 to way/366017868, V 58 to 64, are separate roofs and stay.
- Neither way/95002423 nor way/95002422 is near.

### Materials and colours

The October 2025 photo is in sun, slightly blue: concrete reads `#C5C6C8`, the white tubes are burnt out.

| Part | Measured, 7 October 2025 | Build with (F) |
|---|---|---|
| Screens, upper sheet | `#ADB7C3` | light silver grey `#B9BDBF`, matt metallic paint |
| Screens, lower sheet, in glancing light | `#868A91` | `#8F9498` |
| Fine mesh, terminal side | `#828B94` in sun | mid grey `#7F858A`, opaque |
| Gaps, seen from the airfield | `#5F666A` against `#848988` for the screens, December 2025 | dark-gap row `#3A3C3E`, with pale floor edges |
| Tubes, braces, canopies | white | `#E4E5E3` |
| Concrete | `#C5C6C8` | smooth precast `#C9C5BC` |
| Roof | at the white limit in NAIP 2024 | `#EBEBE8` |
| Solar array | `#C8C7C0` in NAIP 2024, mixed with the white between rows | dark blue-grey rows `#2E363C` |

### At night

From the [night film of May 2025](https://www.youtube.com/watch?v=Lp67Ag3VSes), seconds 142 to 158, seen from the airfield.

- **The gaps between the screens glow violet-blue**, floor by floor, from the foot to the top. At least six of the seven are lit. The [dusk film](https://www.youtube.com/watch?v=j_pMzvOY3X0) put online in April 2021 shows the same colour in three gaps, from 400 s on. The colour may change.
- The screens themselves are washed pale and warm, evenly.
- A row of warm points shows just under the rim, probably the top deck's lamps through the mesh.
- The plain band over the screens is as light as the screens (L\* 68 to 70 against 63 to 64).
- **The south end is the brightest part**: seven levels of open deck, warm white, with bright lamps.
- **River side**: small lamps in the decks shine through the mesh, a dozen or so to a stretch of 50 m ([photo of December 2010](https://commons.wikimedia.org/wiki/File:Hands,_San_Jose,_California_2010.jpg)). The mesh itself is not floodlit in it. Nothing newer shows that side after dark.
- **Red obstruction lights are real here.** One stands on the terminal-side rim at U 202, a red lens on a short white post: seen by day in October 2025 and lit in May 2025. Two small fittings on the plant boxes at U 284 and 298 (day, December 2025) fit two red lights in the night film.
- Two more red lights show near the south corner, U 371 and 384 on the front's plane (M, about 5 m). They fit the posts the lidar has on two corners, U 384, V 86 and U 402, V 173, tops 42.4 to 42.6. All burn in every frame looked at; whether they flash is UNCONFIRMED. The FAA obstacle file has no entry for the garage.

### What a controller would notice

1. **The top 6 to 8 m of it, along the horizon behind Terminal B**, from bearing 43 to 61, 950 to 1,060 m off. Its rim is level with the eye, within 0.1 degree. The plant boxes stand 0.3 degree above.
2. Terminal B's hall hides everything below elevation 33, and below 35.4 behind the raised band (I, worked out from the roof table). South of U 285 the view is open down to the interim gates' roof.
3. The rhythm of eight pale screens and seven dark gaps.
4. The open concrete decks and the round ramp at the right-hand end.
5. **Never the river side.** The dotted mesh shows only from a camera flown round, at the nose and from the river.
6. At night the violet gaps, the only strong colour on that side of the field.

## Silhouette check

Longitude and latitude, elevation, focal length and image size in pixels. "Lean" is how far an upright line tips to the right. The optical centre is the picture's centre unless given.

| Photo | Camera | Elevation | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower**: [28 February 2024](https://commons.wikimedia.org/wiki/File:San_Jose_International_Airport_-_Air_Traffic_Control_Tower_2024-02-28.jpg) | 37.358901, -121.933230 | 16.4 m | bearing 34.7, 3.3 down | 2780, 2852 x 1622 | 0.2 |
| **Tower, second view**: [assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_ATCT_Final_EA_120225.pdf.pdf), Figure 1-2 | 37.359867, -121.932604 | 16.5 m | bearing 108.3, 7.7 up | 1738, 1184 x 942 | 1.5 |
| **Terminal B**: [19 January 2025](https://commons.wikimedia.org/wiki/File:SJC_Terminal_B_(January_2025).jpg) | 37.364834, -121.928956 | 47.3 m | bearing 53.0, 4.5 down | 1032, 1352 x 1013 | 0.6 |
| **Hangar 2**: [Nucor](https://www.nucorbuildingsystems.com/project-gallery/signature-flight-hangar/), first photo | 37.360985, -121.935396 | 16.1 m | bearing 89.4, 0.5 up | 581, 1000 x 550, optical centre 447, 402 | 1.6 |
| **Terminal A, main building**: [film of 14 December 2025](https://www.youtube.com/watch?v=giqxkGjzjQk), frame at 49.6 s | 37.367532, -121.932273 | 33.8 m | bearing 49.5, 6.3 up | 1854, 1920 x 1080 | -10.6 |
| **Terminal A, pier**: the same film, frame at 51.6 s | 37.368933, -121.933485 | 53.6 m | bearing 51.0, 7.0 up | 1858, 1920 x 1080 | -12.2 |
| **Garage, screens**: [Commons, 7 October 2025](https://commons.wikimedia.org/wiki/File:Screen_walls_at_the_SJC_parking_garage.jpg) | 37.364395, -121.922991 | 16.8 m | bearing 338.9, 8.0 up | 5429, 2636 x 3428, optical centre 1297, 2142 | 1.1 |
| **Garage from the airfield**: the film, frame at 40.4 s | 37.362045, -121.926262 | 28.2 m | bearing 47.7, 3.3 up | 1858, 1920 x 1080 | -2.0 |

- **Tower**: use the 2024 photo. The solved spot lies 6 m from the position stored in the photo. The lowest 6 to 8 m are hidden by trees and a shed.
- **Terminal B**: the position stored in the photo is 1.3 km out, so the camera rests on the lidar and on taxiway marks from the aerial. One pixel is about 0.3 m. Use it for the airside bands and the roof wave between U -260 and 130.
- **Hangar 2**: the picture was straightened after it was taken, hence the shifted optical centre. It shows the street side, which the cab never sees. For the apron side, lay the model over the lidar figures above.
- **Terminal A, main building**: solved on eleven lidar corners, misfit 4.5 pixels, about 1 m at the front; ten of them fit within 7 pixels. Use it for the front hall between u -60 and 100, the wall above it and the car park's stair towers. The film is taken through a window from a fast aircraft, so straight lines bend by a few pixels.
- **Terminal A, pier**: weaker. The focal length was fixed to that of the other frames, and one of eight corners did not fit. The rest have a median misfit of 4 pixels. Use it for the window bands between u -195 and -100, not for sizes.
- **Garage, screens**: misfit 5 pixels, a few centimetres. The picture was cropped, hence the shifted optical centre. Best check of the screens' curve, arcs and gaps between U 141 and 250.
- **Garage from the airfield**: misfit 2 pixels, about 0.5 m. It is nearly the cab's own view, over Terminal B: check the rim, the plant boxes, the gaps and the south end. The camera's distance and height are loose, since a shorter focal length fits as well: 1138 from 37.363048, -121.924956 at 34.6 m.
- For the tower, Terminal B and the hangars, lay the model over the aerial of 28 November 2024. For Terminal A and the garage, lay it over NAIP of 29 May 2024.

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
| **Terminal A: no replacement and no demolition decided.** The plan amended in May 2026 keeps both terminals and adds gates at Terminal B's south end only | no date | [plan summary](https://www.flysanjose.com/sites/default/files/users/user143716/2026_Master_Plan_Executive_Summary_Final.pdf), [financial report 2026](https://www.flysanjose.com/sites/default/files/financial/Airport%20ACFR%202026_1.pdf) |
| Expansion put off, upkeep of the terminals first | five-year programme from 2026 on; 172 million dollars over ten years for all terminals and the utility plant | [condition report](https://legistar.granicus.com/sanjose/attachments/317f84bf-6fb1-4ada-9d09-1a71d22cd6c5.pdf) and [slides](https://legistar.granicus.com/sanjose/attachments/8e24ccfa-4e83-4520-a5b1-0acc65e2470a.pdf), December 2025 |
| Gate 1 of Terminal A, on the pier's back, moved to the Terminal B extension | only if that is built | [South Concourse assessment](https://www.flysanjose.com/sites/default/files/jwilson/SJC_Terminal_B_South_Concourse_Final_EA_Main_Doc_April2023.pdf), April 2023 |
| **Street islands, shelters and crossings before Terminal A rebuilt** | began in spring 2026, to be done in autumn 2028 | [Commission slides](https://www.flysanjose.com/sites/default/files/commission/2026-08-10%20Airport%20Commission%20Slides.pdf), August 2026; the council paper of October 2025 said October 2027 |
| Driverless link from the main station to Terminal B, with a possible branch to Terminal A | before the council on 15 December 2026; its decision was not found | [Commission slides](https://www.flysanjose.com/sites/default/files/commission/2026-11-09%20Airport%20Commission%20Slides.pdf), November 2026 |
| **Garage: the solar array replaced and a second one laid north of U 187** | tender from autumn 2026, building from late summer 2027; not yet contracted | the same |
| Garage: accessibility works | tender in December 2026 | Commission slides, August 2026 |
| Public car park of up to 5,000 spaces south of the garage | "future", no date | plan summary |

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
| Terminal A, new gates of March 2026 | a "ground load facility" in one person's profile text; it describes San Antonio | nothing new here |
| Terminal A's pier, height in OSM | 20.82 (OSM); 19.7 to 20.15 (lidar) | lidar |
| Street works before Terminal A, end | October 2027 (council paper); autumn 2028 (Commission slides) | autumn 2028, the later source |
| Garage, number of levels | seven (city, press); eight (engineer) | seven decks and an unused roof, counted in the lidar |
| Garage, mesh length | 1,200 ft, 366 m (city); 1,250 ft, 381 m (artist) | 378 m, lidar |
| Garage, number of dots | 360,000 (press, 2009); 400,000 (artist) | 400,000 |
| Garage, solar panels | 4,660 and 4,680 | not needed: rows from the lidar |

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
| Terminal A: how far the front glass leans out | sill 1 m in front of the roof edge as measured; glass upright |
| Terminal A: windows of the pier north of u -200, and its back and north walls | repeat the measured bands; back wall plain with a few windows |
| Terminal A: pane widths of the front glass | mullions every 1.5 m, as on Terminal B |
| Terminal A: true colours in clear light | the build column |
| Terminal A: lamps on the building, red lights | none; warm glass bands, pier walls floodlit |
| Terminal A: roofs after the roofing works of 2024 and 2025 | white as in NAIP 2024 |
| Whether the app draws Terminal A's neighbours, whose outlines have parts | look before the brief is written |
| Garage: whether the red lights flash | steady; one at U 202, two on the south corners, two on the plant boxes |
| Garage: the violet light's hours and whether its colour changes | violet-blue in all seven gaps |
| Garage: river side at night since 2010 | small warm lamps behind the mesh, no floodlight |
| Garage: ramps' openings | one long opening a storey |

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
| [NAIP 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/37121/m_3712141_ne_10_060_20240529.tif) and [NAIP 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/37121/m_3712141_ne_10_060_20220519.tif) | aerial, public domain | roofs of Terminal A, its car park and the garage | 29 May 2024 and 19 May 2022 |
| [Departure film](https://www.youtube.com/watch?v=giqxkGjzjQk) | film | **newest airside view** of Terminal A and of the garage over Terminal B | 14 December 2025, by its title |
| [Walk between the terminals](https://www.youtube.com/watch?v=rdvvwXz2fjU) | film | **newest street view**: international building, bridge, mesh side, south end of the garage | March 2026 |
| [Walk through the airport](https://www.youtube.com/watch?v=ZCg540IwePk) | film | Terminal A's canopy, brick bands and bridge | put online 25 October 2024 |
| [Garage screens, Commons](https://commons.wikimedia.org/wiki/File:Screen_walls_at_the_SJC_parking_garage.jpg) | photo | **screens, ribs, mesh, a red lamp** | 7 October 2025 |
| [Walk to the rental counters](https://www.youtube.com/watch?v=Hn_Hzo3M7QI) | film | garage front from the road | put online 29 March 2026 |
| [Drive to the airport](https://www.youtube.com/watch?v=GrA98JpP0PQ) | film | garage from the river side, south end | put online 15 September 2026 |
| [Night landing](https://www.youtube.com/watch?v=Lp67Ag3VSes) | film | **garage and Terminal A after dark** | May 2025, by its title |
| [Pushback at Terminal A](https://www.youtube.com/watch?v=j_pMzvOY3X0) | film | pier and link from the apron at dusk | put online 15 April 2021 |
| [International building at dusk, Commons](https://commons.wikimedia.org/wiki/File:San_Jose_International_Airport_1_2023-02-11.jpeg) | photo | its street side, lit | 26 December 2022 |
| [Watry](https://watrydesign.com/project/mineta-san-jose-international-airport-conrac-parking-structure) and [Ascent, spring 2011](http://clarkpacific.com/wp-content/uploads/2016/10/SanJoseAirportArticle.pdf) | company page and article | garage: grid, storey height, levels | 2010, 2011 |
| [Artist's page](https://christianmoeller.com/Hands-1) | page | size and dots of the mesh | 2009 |
| [Condition report](https://legistar.granicus.com/sanjose/attachments/317f84bf-6fb1-4ada-9d09-1a71d22cd6c5.pdf) | official document | areas and age of the terminals, planned upkeep | November 2025 |
| [Master plan summary](https://www.flysanjose.com/sites/default/files/users/user143716/2026_Master_Plan_Executive_Summary_Final.pdf) | official document | what is planned for terminals and car parks | May 2026 |
| [Commission slides](https://www.flysanjose.com/sites/default/files/commission/2026-11-09%20Airport%20Commission%20Slides.pdf) | official document | solar plans, station link | 9 November 2026 |
