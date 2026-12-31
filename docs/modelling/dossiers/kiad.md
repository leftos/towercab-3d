# KIAD modelling dossier

Washington Dulles as it stands: the FAA control tower south of the concourses (in service since 2007) and the Main Terminal by Eero Saarinen (dedicated 17 November 1962, lengthened to both sides in 1996), with the historic control tower that is joined to it. Issue TC3D-469 (Model KIAD scenery).

## Read this first

- **There are three towers in a line.** The FAA tower to model stands 1.5 km south of the terminal. The Saarinen tower at the terminal closed in 2007 and still stands. A ramp tower stands on Concourse B. News pictures mix them up: Getty's "air traffic control tower" of 29 July 2026 shows the Saarinen tower.
- **The published 1,240 ft is not the length of the roof.** It is the distance between the first and the last column. The roof is 391.3 m (1,284 ft) long.
- **The published column heights, 65 and 43 ft, count from the departures floor to the top of the fins.** The laser scan proves it: 19.9 m (65.1 ft) in the north and 13.0 m (42.5 ft) in the south.
- **The bundled eye height, 103.9 m, is the tip of the antennas.** The eye belongs at 93.0 m, between a sill at 92.25 and a glass head at 94.74 m.
- **The OSM outline of the terminal is far larger than its roof.** It also covers the elevated departures and arrivals roads.
- **The laser scan has been cut and measured** for both towers, the roof, the roads and the low buildings. Where a table below says L, that is the source, and it wins over every F, S and N figure.
- **A place from the scan, NAIP or the FAA is about 1.1 m south-south-east of where the app needs it.** See "Datum".

## How to read the numbers

- **L** is measured in the laser scan of 2022, checked on the scan of 2018. **M** is read off a photo whose camera was solved on L points.
- **P** is published, **D** is from the FAA obstacle file, **N** is measured in the NAIP aerial photo, **S** is scaled from the 1959 section drawing, **F** is estimated from a ground or oblique photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED. Every F, S and I figure is an estimate. L is good to 0.05 m in height and 0.10 m in plan, M to 0.15 to 0.3 m.
- **NAIP**, the federal aerial photo program: [10 August 2025](https://naipeuwest.blob.core.windows.net/naip/v002/va/2025/va_030cm_2025/38077/m_3807705_nw_18_030_20250810.tif), 0.3 m pixels, one tile for both buildings. It is an orthophoto levelled to the ground, so a high roof is drawn displaced: the tower's head lies about 5 m north-west of the FAA's point. Sizes are taken from it, the tower's position is not. White roofs are burnt out.
- Bearings are true. NAIP's grid north lies 1.54 degrees west of true north here, and that is corrected.
- **Obstacle file**: [Daily DOF](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), file dated 28 December 2026.
- **OSM** ids, tags and geometry were read from Overpass on 30 December 2026.
- **Ground** elevations are from the [USGS elevation point service](https://epqs.nationalmap.gov/v1/docs) (1 m raster, acquisition date 3 November 2022 in its reply), read on 30 December 2026.
- No Esri, Google or Bing picture was used.

## Lidar and aerial tiles

All eight tiles were downloaded and cut on 30 December 2026. Both scans were read with every class but the birds and clouds above the roofs.

- **The two scans agree.** The 2018 one lies 0.10 m higher, and 0.22 m east and 0.33 m south of the 2022 one, at both buildings alike. With that taken out, roofs and decks agree within 0.05 m. Figures here are the middle of the two.
- The tiles and cuts are scratch and are not committed; fetch them again from the links.

| Project | Flown | Density | Datum | Tile with the tower | Tile with the terminal |
|---|---|---|---|---|---|
| **VA_NorthernVA_1_B22** (use this) | 9 to 28 December 2022 | 14.0 pulses a sq m, quality level 1 ([report](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/metadata/VA_NorthernVA_B22/VA_NorthernVA_1_B22/reports/VA_NorthernVA_1_B22_LidarMappingReport.pdf), February 2024) | NAVD88, Geoid18, **US feet**, Virginia North | [w1781n7026](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/VA_NorthernVA_B22/VA_NorthernVA_1_B22/LAZ/USGS_LPC_VA_NorthernVA_B22_w1781n7026.laz) | [w1781n7029](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/VA_NorthernVA_B22/VA_NorthernVA_1_B22/LAZ/USGS_LPC_VA_NorthernVA_B22_w1781n7029.laz) |
| **VA_Fairfax_County_2018** (check) | 6 to 26 December 2018 | 12.3 points a sq m, first returns ([report](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/metadata/VA_Fairfax_County_2018_D18/VA_Fairfax_County_2018/reports/20191022_VA_Fairfax_County_Lidar_Report.pdf), 22 October 2019) | NAVD88, Geoid12B, metres, Albers | [e1582n1923](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/USGS_LPC_VA_Fairfax_County_2018/laz/USGS_LPC_VA_Fairfax_County_2018_e1582n1923.laz), overlapped by [e1582n1922](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/USGS_LPC_VA_Fairfax_County_2018/laz/USGS_LPC_VA_Fairfax_County_2018_e1582n1922.laz) | [e1582n1924](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/USGS_LPC_VA_Fairfax_County_2018/laz/USGS_LPC_VA_Fairfax_County_2018_e1582n1924.laz), east end also [e1583n1924](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/USGS_LPC_VA_Fairfax_County_2018/laz/USGS_LPC_VA_Fairfax_County_2018_e1583n1924.laz) |

- **As one point service**, to cut without the tiles: [VA_NorthernVA_1_B22](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/VA_NorthernVA_1_B22/ept.json) and [USGS_LPC_VA_Fairfax_County_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_VA_Fairfax_County_2018/ept.json).
- The 2022 tile ends just north of the terminal. The roads in front are in [w1781n7032](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/VA_NorthernVA_B22/VA_NorthernVA_1_B22/LAZ/USGS_LPC_VA_NorthernVA_B22_w1781n7032.laz). The Arrivals Building's west end is in w1778n7029.
- Older surveys also cover both: Sandy NCR 2014, Loudoun County 2012 and FEMA Region 3 2012. They are thinner or older and not needed.
- At KDEN the tower's top was filed as noise (class 18). Read classes 7 and 18 here as well.
- **NAIP years on offer** for this tile: 2011, 2012, 2014, 2016, 2018, 2021, 2023 and 2025. For the burnt-out roofs try [11 October 2023](https://naipeuwest.blob.core.windows.net/naip/v002/va/2023/va_060cm_2023/38077/m_3807705_nw_18_060_20231011_20240103.tif), 0.6 m pixels.

### Datum

- The scans, NAIP and the FAA's points are in NAD83. The app's imagery and OSM are in the world datum of today, WGS84.
- **At Dulles the second lies 0.97 m north and 0.59 m west of the first,** worked out with the national transformation (EPSG 6319 to 9989, epoch 2020). OSM's outlines of both towers prove it: their middles lie 1.0 to 1.5 m north and 0.2 to 0.5 m west of the scan's.
- Positions marked **for the app** below have the shift in them.

## Control tower

### Present state

- Newest view found: [June 2026, Loudoun Times-Mirror](https://www.loudountimes.com/news/business_and_economy/mwaa-approves-15-5-billion-for-dulles-renovations/article_1f01cc22-0271-4f3b-8858-429d06424c3a.html), from the Concourse E site to the north-east. The whole tower stands clean, with no scaffold.
- Before that: NAIP of 10 August 2025, [oblique aerials of 24 July 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_Dulles_Airport_04.jpg), [12 November 2023](https://www.gettyimages.com.mx/detail/foto/air-traffic-control-tower-washington-dulles-imagen-libre-de-derechos/1802951446).
- **No change of form was found** between the airport's own [photos of 2006 and 2007](https://www.flydulles.com/photos/new-airport-traffic-control-tower) and June 2026. The close detail below rests on those old photos: no close view later than [23 December 2017](https://commons.wikimedia.org/wiki/File:2017-12-23_11_12_56_View_up_towards_the_top_of_the_Air_Traffic_Control_Tower_at_Washington_Dulles_International_Airport_in_the_Dulles_section_of_Sterling,_Loudoun_County,_Virginia.jpg) was found.
- By 2017 the shaft had pale blotches in its lower half, like patches of worn coating. Whether they are still there is UNCONFIRMED.
- **Concourse E**, about 660 m to the north-east, [opened on 10 November 2026](https://www.mwaa.com/news/dulles-international-unveils-concourse-e). NAIP shows it as a building site. A Concourse G is planned beside the tower, with [construction from summer 2027](https://www.flydulles.com/globalgateway). Nothing of it is built.

### History and published facts

- Commissioned by the FAA on [17 September 2007](https://airport-information.com/data/news/washington-dulles-international-airport-gets-new-airport-traffic-contr-15164.html). Shell by Jacobs, built by Smoot from January 2004. The airport calls it [an adaptation of an FAA standard design](https://www.mwaa.com/business/d2-projects-airport-traffic-control-tower).
- **Shaft**: cast in place, 32 ft 5 in (9.88 m) square, with precast panels above the 18th storey; the cab is on floor 25 ([Airport Technology](https://www.airport-technology.com/projects/washingtondulles/), 13 April 2008).
- **Cab**: 850 sq ft (79 sq m), P MWAA. **Base building**: two storeys, 16,440 sq ft (1,527 sq m), steel frame, P [Smoot](https://smootconstruction.com/our-work/airport-traffic-control-tower/).

### Overall form

A plain square concrete shaft with cut corners flares into an eight-sided collar of pale precast bands. A dark sloping metal roof sits on the collar like a skirt, and a dark eight-sided cab stands on it, wider at the top than at the foot. A small dark penthouse carries a white bar-shaped radar that turns, in the open, without a dome.

**Shaft and head are both turned 5.7 degrees clockwise** from true north (L, two scans within 0.05). The base building is not: its long axis lies on bearing 0.65, as the terminal's does.

### Heights

Metres above the ground at the tower, 90.4 m elevation (L). The M rows are read off the near-level [photo from the south, March 2006](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-13_fromsouth_3-2006.jpg), whose camera was solved on nineteen L points with a miss of 0.15 m.

| Part | Height | Basis | Estimate before the scan |
|---|---|---|---|
| Tips of the tallest whips | 103.9 m (341 ft) | D | |
| Radar bar | 101.45 m | L | not found |
| Platform under the radar | 99.5 m, its rail 100.5 | L | |
| Rail round the penthouse roof | 99.95 m | L, M | 100.4 |
| Penthouse roof | 98.7 m | L | 99.1 |
| Cab rim, top of the dark fascia | 97.0 m | L | 97.4 |
| Cab roof deck inside the rim | 95.83 m | L | |
| Glass head | 94.74 m | M; L finds the frame at 94.4 to 94.7 | 95.1 |
| Glass sill | 92.25 m | M | 92.5 |
| Cab floor | 91.4 m (300 ft) | P "to cab level"; that it means the floor is I | |
| Top of the low rail on the skirt | 91.5 m | L, M | |
| Top of the skirt roof, and the walkway behind it | 90.4 m | L | 90.9 |
| Skirt eave | 87.4 m, its underside 86.85 | L, M | 87.6 |
| Balcony parapet, top and foot | 84.55 and 82.8 m | L | 85.0 and 83.6 |
| Window strip, head and sill | 82.8 and 81.25 m | L | 83.0 and 81.8 |
| Lips at the feet of the two bands | 82.85 to 83.2 and 78.9 to 79.25 m | L | 79.4 |
| Louvres, top and foot | 78.45 and 76.3 m | M | 78.5 and 76.4 |
| Foot of the upright collar; the flare starts below it | 76.0 m | L | 76.2 |
| Row of small round holes in the flare | 70.85 m | M | 70.6 |
| Foot of the flare, a small ledge on the shaft | 68.25 m | M; L finds the ledge between 67.6 and 68.4 | 68.2 |
| Base building: parapet and roof | 9.85 and 9.35 m | L | 7.9 |

- **The published 325 ft (99.1 m) is no single part.** The penthouse roof stands at 98.7 m and its rail at 99.95.
- The radar bar and its mast stand higher than the rail, but below the tips of the whips ([May 2007](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-20_aerial_view_5-2007.jpg)). The scans catch the bar as a disc about 7.2 m across.

### Plan sizes

Distances from the axis to the middle of a side. **Straight** sides look along 5.7, 95.7, 185.7 and 275.7 degrees, **diagonal** ones along 50.7, 140.7, 230.7 and 320.7.

| Part | Straight | Diagonal | Basis |
|---|---|---|---|
| Rail outside the eave | 11.42 | 11.7 | L |
| Skirt roof at the eave; at its top | 11.05; 7.1 | 11.3; 6.15 | L |
| Upper and middle band; their lips | 10.62; 10.72 | 10.9; 11.02 | L |
| Lowest band; its lip | 10.36; 10.5 | 10.64; 10.76 | L |
| Cab at 91.85, 94.55 and 97.0 m | 5.6; 6.3; 6.95 | 4.85; 5.54; 6.17 | L |
| Penthouse | 4.1 | 4.1 | L |
| Shaft | 6.31, the narrow cut corners | 4.94, the wide faces | L; P 9.88 m across |

- **Base building:** 19.0 by 42.05 m (L). The two floors give 1,598 sq m, against 1,527 P, which may leave the walls out.

### Cab and collar, side by side

Two kinds of side alternate all the way up. The bearings are where the middle of a side faces (L; which kind faces where also in the photos of 2006, 2007 and June 2026).

| Side | Bearings | Cab | Under the skirt | Window strip | Collar | Shaft |
|---|---|---|---|---|---|---|
| Straight sides | 5.7, 95.7, 185.7, 275.7 | short, 1 pane | plain tan wall panel | 7 panes | plain | narrow cut corner |
| Diagonal sides | 50.7, 140.7, 230.7, 320.7 | long, 3 panes | open balcony, dark window wall behind | 6 panes | one dark louvre 2.7 m wide, in the middle (M; June 2026 the same) | wide face |

- **Panes**: 3 on a long and 1 on a short side, seen on two sides next to each other in the [close photo of March 2006](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-12_tower_cab_3-2006.jpg). That makes 16 in all (I).
- **Posts**: a thick dark one at every joint, seen [from inside, September 2006](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-16_viewinsidecab_9-2006.jpg) and [May 2007](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-19_cabview_5-2007.jpg). Width: 0.18 m (F, May 2007: a fifteenth of the pane beside it).
- **Lean**: the cab wall leans out 14.5 degrees (L). The fascia goes on in the same plane as the glass and is nearly as high.
- **Skirt roof**: standing-seam metal with ridges at the eight corners. A pipe rail on short brackets runs round just outside the eave.
- **Balconies**: a glass railing on the parapet, and a small camera or dish in each.
- **Flare**: the wide faces curve out in one sweep, each with five small round holes near its foot. The narrow faces widen upward.
- **Shaft joints**: level lines every 3.77 m down from 65.0 m (M, fourteen lines), and four upright joints on each wide face. A thin cable runs down one narrow face.

### On the roof

- **Radar**: ASDE-X surface radar, hoisted up on [29 September 2006](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-18_asde_crane_9-29-2006.jpg), commissioned 1 April 2008. NAIP shows a long bar on the roof in August 2025, so it is still there.
- **Whips**: seven in the May 2007 aerial, in pairs at the left and right rim and singly between. They stand on the cab rim. The present count is UNCONFIRMED.
- **Penthouse rail**: white, with a caged ladder on one side.
- **Obstruction lights**: the obstacle file says red. Photos show red lamps by the rim corners and on the penthouse. How many, and whether they flash, is UNCONFIRMED.

### Obstacle file records

| Record | What | Above ground | Above sea level | Light | Accuracy | Position |
|---|---|---|---|---|---|---|
| 51-002134 | FAA tower | 341 ft | 640 ft | red | 1A | 38.939078, -77.448664 |
| 51-000497 | Saarinen tower | 199 ft | 487 ft | red | 1A | 38.951945, -77.447500 |

The second position is about 26 m east of the real tower in NAIP. Do not place anything from it.

### Base building and yard

- **Main block**: 11.1 to 53.15 m south of the shaft's axis along bearing 180.65, from 12.85 m west of that line to 6.15 m east of it (L). Flat pale roof with a drain line along its west side.
- **Walls**: smooth dark grey metal panels. A long window band runs round the upper storey on the west, south and east, three rows of panes high, in pale frames. Below it the wall is plain.
- **Sign**: the FAA seal and "Federal Aviation Administration Airport Traffic Control Tower" in metal letters at the north end of the east wall ([March 2006](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-14_signage_3-2006.jpg)). Leave the seal and the words out.
- **Yard** on the east side: walls of dark grey block with pale caps, a flat-roofed plant block 13.6 by 6.3 m, roof 4.45 and parapet 5.2 m (L), walls 3.1 m high (L), two large cooling units, a steel louvre screen ([September 2006](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-15_towercomplex_9-2006.jpg)).
- A lower part joins the main block to the shaft's west and north-west side: its roof at 8.3 m, and west of that a strip with its roof at 5.05 m behind a parapet of 6.3 (L).

### Position

| Point | Value | Basis |
|---|---|---|
| **Tower's axis, for the app** | **38.939085, -77.448709** | L, with the datum shift |
| The same in NAD83 | 38.939077, -77.448703 | L, two scans within 0.4 m |
| Obstacle file's point | 38.939078, -77.448664 | D; 3.4 m east of the axis |
| Ground at the tower | 90.4 m | L; 90.5 m by the USGS point service |
| Field elevation | 312.3 ft (95.2 m), surveyed | P FAA data of 24 December 2026, on [AirNav](https://www.airnav.com/airport/KIAD) |

**The tower's real ground is 4.7 m below the field elevation, and the app draws it 2.3 m lower still.** Read in the running app on 30 December 2026: 88.1 m elevation with terrain flattening on, the default, and 90.2 m with it off.

### Eye height

**Use 93.0 m above the tower's ground, 183.4 m elevation.** It stands 0.75 m over the sill and 1.74 m under the glass head.

- Cab floor 300 ft (91.44 m), P [MWAA](https://www.mwaa.com/business/d2-projects-airport-traffic-control-tower) and the FAA's release of 2007. Observer height is 5 ft (1.52 m) above the cab floor, P [FAA Order 6480.4C](https://www.faa.gov/documentLibrary/media/Order/Order_6480.4C.pdf), 18 September 2025. Together 92.96 m.
- The glass sill at 92.25 m (M) lies 0.8 m above that floor, which fits: the consoles stand in front of low glass.
- **For the manifest**: `heightAboveGround` 93.0. `height` is over the app's field elevation of 312 ft (95.10 m) and counts from the ground the app draws, so it is 93.0 + 88.1 - 95.1 = **86.0 m**, not the 88.3 that the real ground gives.
- The bundled file `tower-positions/KIAD.json` holds 103.9 m, the obstacle file's 341 ft. That is 10.9 m too high, above the roof. Its position is the obstacle file's point, 3.4 m off the axis.
- No published eye height was found.

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/1112600056 | building=yes, man_made=tower, tower:type=aircraft_control, "IAD Air Traffic Control Tower", no height | the outline of the skirt eave only, 408 sq m, drawn from the ground up |
| node/764636039 | man_made=tower, aeroway=tower | a point at the tower, draws nothing |

| way/1112600057 | building=yes, building:levels=2 | the base building's main block |
| way/983406424 | building=shed | the plant block in the yard |
| way/1112600058, /059 and /060 | building:part=yes, heights 80, 92 and 99 | the shaft, the collar and the cab; they go with way/1112600056 |

- **Hide** way/1112600056, way/1112600057 and way/983406424. The app draws all three, seen from above on 30 December 2026. The first search missed the last two, since it covered buildings only farther north.
- **The walls of the yard and the low parts by the shaft are not in OSM.** The model brings them.

### Materials and colours

Hex values are read off photos under mixed light, not measured colour.

| Part | Material | sRGB |
|---|---|---|
| Shaft | cast concrete, pale warm grey | `#BEB6A9` in sun, `#959597` overcast (June 2026) |
| Collar bands and flare | smooth precast, slightly pinker and lighter | `#D3CCC2` in sun, `#ACABA6` overcast |
| Panels under the skirt | plain, tan | `#8B7961` |
| Skirt roof | blue-grey standing-seam metal | `#52565F`, `#686C77` from above |
| Cab fascia and penthouse | dark grey metal | `#30353B` |
| Cab glass, window strip | dark blue | `#192639`, `#202731` |
| Window strip posts | pale metal | `#C5C8CA`, judged by eye |
| Base building walls | dark grey metal | `#474B4E` |
| Base roof | pale membrane | `#F0E1CC` |

### At night

**No night photo of this tower was found.** Whether the shaft is floodlit is UNCONFIRMED. Until one turns up: dark cab, steady red lamps, no floodlight, as the look guide has it.

### What a controller would notice

1. The dark cab and dark skirt over a pale collar, on a pale shaft.
2. The long straight shaft: the flare begins only at two thirds of the height.
3. The two dark window lines in the collar, and the dark louvre squares under them.
4. The bare radar bar on top, where many towers have a dome.
5. From the cab, the terminal lies 1.5 km away, almost due north, broadside on, behind Concourses C/D and A/B. The eye is about 68 m above its highest edge, so its roof is seen from above.

## Main Terminal

### Present state

- **Newest views**: [13 November 2026, dusk, from the west](https://www.gettyimages.co.nz/detail/news-photo/washington-dulles-international-airport-is-seen-in-virginia-news-photo/2304487562), with the west end, the skylights and the Saarinen tower; [29 July 2026, north front and west end](https://www.gettyimages.at/detail/nachrichtenfoto/the-main-terminal-of-dulles-international-airport-is-nachrichtenfoto/2287518893). From above: NAIP of 10 August 2025.
- **Form complete, no scaffold** in any of the three. A [photo of 2 October 2026](https://www.usmodernist.org/locke/photo/2026/55567043940.html) is listed, but its picture could not be opened.
- **Column repairs, state UNCONFIRMED.** The airport asked for bids to patch the terminal's concrete columns, [due on 19 February 2026](https://www.governmentcontracts.us/government-contracts/opportunity-details/34814476382714499.htm), 234 days of work with an [expected start on 20 April 2026](https://projects.constructconnect.com/details/7384169-concrete-column-repairs-iad-new&find_loc=virginia-20166). No award was found. Model the columns whole, without scaffold.
- **Roof**: photos of [22 February 2020](https://commons.wikimedia.org/wiki/File:2020_Dulles_International_Airport_11.jpg) show the airside upstand flaking and stained.

  A [replacement of parts of the roofing](https://www.mwaa.com/business/ifb-21-20297-terminal-roof-replacement-iad) was tendered in June 2021, and scaffold stood at the south-west corner on [7 September 2023](https://commons.wikimedia.org/wiki/File:Dulles_Terminal_-_2.jpg). NAIP of August 2025 shows it all white, with brown stains only along the gutter. Model it clean. That the 2021 contract did this is I.
- **The ceiling inside** was due for renewal from [18 May to 30 June 2026](https://www.travelersaid.org/dulles/dashboard-dulles/daily-updates/). Nothing outside changes by it.

**What is planned, and not to be modelled:**

- A $19.9 billion programme was [approved in August 2026](https://www.mwaa.com/news/board-approves-budget-dulles-transformation). It lengthens the terminal east and west, adds gates and a link to Concourse A/B, and [keeps Saarinen's building](https://www.flydulles.com/globalgateway).
- **The Z Gates are to be demolished**, and the new gates are planned on the site of the Sky Chefs building to the south-east ([scoping boards, 30 November 2026](https://www.mwaa.com/sites/mwaa.com/files/Public%20Scoping%20Boards_11.30.26_0_0.pdf)).
- The start is given as [spring 2027](https://www.flydulles.com/globalgateway) by the airport, [late 2027](https://www.ffxnow.com/2026/08/20/mwaa-board-oks-additional-15-5-billion-for-dulles-airport-upgrades/) in the press and [December 2027](https://projects.constructconnect.com/details/7641575-washington-dulles-international-airport-revitalization-package-a&find_loc=virginia-20166) in the tender record.

  The environmental review is [due to end on 10 November 2027](https://www.permits.performance.gov/permitting-project/dot-projects/washington-dulles-international-airport-iad-global-gateway-airside). No work on site was found.

### What was built when

| Year | Part | Source |
|---|---|---|
| 1962 | 15 bays with 16 columns a side, 600 ft; south wing and control tower | [Wikipedia](https://en.wikipedia.org/wiki/Dulles_International_Airport_Main_Terminal) (version of 19 October 2026), [Yale](https://archives.yale.edu/repositories/12/archival_objects/1370799) |
| 1978 to 1980 | low corridor, 50 ft deep, along the airside front, by HOK | [Docomomo](https://docomomo-us.org/register/washington-dulles-international-airport-main-terminal) (1980); Wikipedia says two annexes in 1978 |
| 1991 | International Arrivals Building to the west, by SOM | Docomomo |
| 1996 | 8 bays, 320 ft, added at each end in the same section, by SOM; dedicated 6 September 1996 | Wikipedia |
| 2005 | Z Gates, east of the Saarinen tower | [flydulles.com](https://www.flydulles.com/about-airport/history) |
| 2009 to 2010 | two basements with security hall and AeroTrain station, and the sawtooth skylights in the apron over them (that these belong together is I) | Wikipedia |
| 2013 to 2014 | Saarinen tower: concrete cleaned, metal refinished, roofs renewed | [Schlosser](https://wmschlosser.com/dulles-airport-main-terminal-historic-air-traffic-control-tower-exterior-preservation/) |

### Local frame

**u** runs along bearing 90.65 (east), **v** along 0.65 (north). **Zero is the axis of the Saarinen tower,** which lies exactly on the terminal's centre line (L). **h** is the height over 88.0 m elevation, the apron.

| Point | For the app | In NAD83 |
|---|---|---|
| Zero of the frame, the Saarinen tower's axis | **38.951985, -77.447816** | 38.951976, -77.447810 |
| Middle of the main roof, v 85.9 | 38.952759, -77.447805 | 38.952750, -77.447798 |

| Surface | Elevation | h | Basis |
|---|---|---|---|
| Apron south of the lounge docks | 87.9 m | -0.1 to 0 | L |
| Paved yard between docks and terminal, over the train station | 89.4 to 89.8 m | 1.4 to 1.8 | L |
| Departures floor, terraces and the low roofs at both ends | 92.75 m | 4.75 | L |
| Departures road | 92.5 to 92.2 m | 4.5 to 4.2 | L |
| Arrivals road | 89.35 to 88.9 m | 1.35 to 0.9 | L |
| Lowest road on the north side | 85.4 to 85.75 m | -2.6 to -2.25 | L |

**The ground the app draws,** read on 30 December 2026: 88.0 m at the zero with terrain flattening on, level within 0.35 m under the whole building, and 88.15 m with it off. In the middle of the roof it falls to 86.9 m with flattening off, so that point is a poor origin.

### Main roof, plan

| Part | Value | Basis |
|---|---|---|
| Length, edge to edge | 391.3 m, u -195.65 to 195.65 | L |
| Width, edge to edge | 65.45 m, v 53.2 to 118.65 | L; NAIP's 67 to 68 was the height of the edges |
| Columns | 32 on each side | L, N, counted |
| First to last column | 377.9 m, u -188.95 to 188.95: 31 bays of 12.19 m | L; 1,240 ft and 40 ft P |
| Overhang past the last column | 6.7 m at each end | L |
| Joints across the roof | three: u -97.5, 0 and 97.5 | N |

- The west joint lies between the 8th and 9th column from the west, and the east one mirrors it: **8 new bays, 15 old, 8 new**.

### Main roof, section

The laser scan gives the top (L, middle over the whole length, two scans within 0.03 m):

| v | h | | v | h | | v | h |
|---|---|---|---|---|---|---|---|
| 53.2 to 53.8 | 17.55, the south edge | | 73 | 12.92 | | 101 | 16.35 |
| 54 | 16.5 | | 77 | 12.80, **the lowest line** | | 105 | 17.65 |
| 55 | 15.86 | | 81 | 12.87 | | 109 | 19.17 |
| 56.5 | 15.1 | | 85 | 13.15 | | 111 | 20.0 |
| 58 to 59.5 | 14.9 | | 89 | 13.65 | | 113.5 | 20.7 |
| 61 | 14.52 | | 93 | 14.35 | | 115.5 | 21.55 |
| 65 | 13.76 | | 97 | 15.25 | | 117.5 | 22.9 |
| 69 | 13.24 | | | | | 118.65 | 24.45, the north edge |

- **The north edge lies 6.9 m higher than the south one,** 24.45 m above the apron, 112.45 m elevation. The estimate from the drawing was 26.
- **The low line is off centre,** at v 77.3: 24 m from the south edge and 41 from the north one.
- The two long edges turn up into a thick rounded lip, and the outside of the lip is what the kerb and the apron see.
- **Along its length** the low line changes by 0.25 m only, with three low points, at u -150, 0 and 150 (L). Wikipedia's single fall from both ends to one drain in the middle does not show.
- **The shell is about 0.65 m thick** (M, at the glass heads), and its edge at both ends about 1.3 m deep with the curb that stands on it, up to 0.65 m high (L, both scans; M, night photo of 1 November 2024).
- **The published 26 ft for the lowest point is the top of the roof:** 8.05 m over the departures floor. The underside is at about 7.4 m.
- The section drawing of [1959](https://www.loc.gov/item/2008680883/) (no known restrictions) shows the shape, but its edges are 1 to 2 m too high.
- Build: 1,792 precast panels between cables 10 ft (3.05 m) apart, ribs over the cables, P Wikipedia. From outside the top reads as one smooth white sheet.

### Columns

- **They pierce the roof.** Each column passes through a rounded slot in the roof near the edge, bends over inward and ends as a curved fin on top. From the tower the 64 fins and their shadows are the roof's main detail.
- **Fins** (L): 1.0 m thick. In the north they rise from the roof at v 111.9, h 20.4, to 24.62 at v 117.2 to 117.7. In the south from v 59.8, h 14.9, to 17.74 at v 54.2.
- **Both faces lean outward by different angles,** so that a column is about 2 m deep under the roof and 4 to 5.5 m at the floor. The north ones: outer face 16 degrees, back 25. The south ones: 15 and 27 (M, photos of 1 November 2024 and 22 February 2020, set on the scan's points at the heads). The published 10 and 15 degrees fit the outer faces at best.
- **Width along the building:** 1.0 m from the roof down to about 3 m over the floor, then 1.6 m at the foot (L at the fins, M below).
- The outer face turns upright in its lowest 1.5 m. The back third of each side tapers toward the glass.
- North columns 65 ft, south 43 ft, from the floor to the top of the fin (P, proved by L). Concrete, bush-hammered to a coarse face.

### Glazing

- **Long sides**: between each two columns stands a glass wall that leans out with them and **curves inward in plan**. Its top edge hangs as an arc under the roof. Dark thin frames, six panes wide, with level bars at h 11.25 and 15.05 (M) ([7 September 2023](https://commons.wikimedia.org/wiki/File:Dulles_Terminal_-_1.jpg)).
- **Ends**: flat glass walls in the line of the end columns, u -188.95 and 188.95, with mullions every 2.15 m, every second one a double truss, and level bars at h 11.25 and 15.05 (M). The mullions lean with the north columns at one side and with the south ones at the other.
- Small round downlights sit in rows in the soffit outside the glass.
- Glass entrance boxes stand in the bays along the departures kerb.

### What stands round it

| Part | Where | What | Basis |
|---|---|---|---|
| Airside corridor | \|u\| 11.0 (11.5 north of v 48) to 127.6, south face at v 44.4 | low roof at h 9.33 as far as v 47, 9.0 at 50, 8.8 at 57; three rows of long skylights up to 9.5, \|u\| 12.6 to 127.0, cut 1.9 m wide in line with the columns and left out from 85.0 to 92.4; 9 m of it shows beyond the main roof | L |
| Open terraces | from there to u -199.8 and 199.5, same depth | bare concrete deck at h 4.75 | L |
| Sawtooth skylights | south of the corridor, four fields | pointed glass prisms rising 0.75 m from the paved yard | L |
| South wing | u -13.4 to 13.4, from the Saarinen tower to v 44.4; within \|u\| 11.0 it runs on through the corridor to v 57 | side roofs at h 7.75; white strips at 8.8, \|u\| 5.5 to 9.55; gutters at 7.92, 4.5 to 5.5; between them a glass roof with a tooth every 6.1 m, 8.0 to 9.2. Its roofs and the corridor's have the same white in NAIP | L, N |
| Lounge docks | south-west and south of the tower | boxy grey building, white roofs at h 7.4 to 8.6, docks for mobile lounges | L, February 2020 photo |
| Z Gates | u 41 to 180, v -18 to -3.5 | 139 m long, about 14 m deep, white roof, four boarding bridges | N |
| Arrivals Building | west end, wall to wall | low, flat, two fields of 24 pyramid skylights, white roof on its south part | N |
| East block | east end, u 195.7 to 259, v 60.4 to 119.4 | flat roof at h 4.75, plain; not in OSM | L |
| Elevated roads | north side | departures deck to v 134.9, h 4.5 to 4.2, parapet to 5.35; arrivals deck to v 158.4, h 1.35 to 0.9. Both are level from u -195 to 195 and slope beyond. Seven canopies over the arrivals kerb, h 4.7 to 5.1 | L |

### The Saarinen tower

It rises from the south wing, 85.9 m south of the roof's middle (L), and cannot be left out of the view. It has not been in use since 2007.

- **Form**: a pale concrete shaft, square, slim in the middle and flaring out at foot and top. On it sit two wide dark galleries set crosswise, a smaller deck, a dark cab with leaning glass, and a white ball ([20 February 2020](https://commons.wikimedia.org/wiki/File:Airport_Washington_Dulles_05.jpg), [2016](https://commons.wikimedia.org/wiki/File:DullesInternationalAirportTower2016.JPG)).
- **Height** (L): 59.85 m to the top of the ball. D gives 199 ft (60.7 m) to the highest tip, at 487 ft (148.4 m) elevation, which is h 60.4 and fits a thin rod on the ball.

| Part | h | Half size east to west, north to south |
|---|---|---|
| Ball | centre 57.1 | radius 2.75 |
| Neck | 54.0 to 55.2 | radius 2.2 (M) |
| Cab roof | eave 52.8, top 54.0 | 5.1 each way at the eave, 2.25 at the top |
| Small deck | 46.3 | 5.7 each way |
| Upper gallery | 43.65 at the edge, 44.0 inside; underside 39.6 (M) | 12.2 by 8.45 |
| Lower gallery | 39.1 at the edge; underside 35.1 (M) | 8.4 by 12.2 |
| Shaft | 10.9 to 35.1 | 4.55 at the foot, 3.3 at h 29 (M), 4.75 at the top (M) |
| Hat round the shaft's foot | 10.7 at the edge, 11.0 inside | 11.4 each way |
| Roof of the lounge floor | 7.75 | 18.6 each way |
- **Radome**: 5.5 m across (L); 17 ft (5.2 m) P Wikipedia. Whether it still holds a radar is UNCONFIRMED.
- **Lights**: red lamps at the corners of the cab roof, lit on [1 November 2024](https://commons.wikimedia.org/wiki/File:Dulles_International_Airport_01_Nov_2024.jpg).

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/22739577 | building=airport_terminal, building:levels=2, roof:levels=2, roof:shape=skillion, layer=-1, no height | the main roof **and** the departures and arrivals road decks to v 68, **and** the airside corridor and terraces to v -46; 45,135 sq m, of which the roof is about 26,500 |
| way/61120922 | building=yes, aeroway=terminal, layer=1 | the south wing, the building round the Saarinen tower's foot and the lounge docks; 4,404 sq m |
| way/1112600051 to way/1112600055 | building:part=yes, the first named "IAD Historic Air Traffic Control Tower", heights 47 to 58.8 | the Saarinen tower: foot, shaft, two galleries, cab |
| way/1286460034 to /098, way/1061170694 | building:part=yes | the main roof, its 64 fins and the arrivals entrances, all parts of way/22739577 |
| way/61120913 | building=airport_terminal, "Z Gates" | the Z Gates only; 2,117 sq m |
| way/61113895 | building=airport_terminal, "International Arrivals Building" | the Arrivals Building; 17,009 sq m, shares the terminal's west wall |
| way/1023796709 | building=yes, aeroway=building | a narrow shed south-west of the terminal; 743 sq m |

- **Hide** way/22739577 with the terminal, and way/61120922 with the Saarinen tower. The app gives every part the id of its parent building, read in the running app on 30 December 2026, so these two ids take all the parts above with them.
- **The app does not draw the south wing and the lounge docks:** they show only in the aerial picture, since the tower's parts stand in for the whole of way/61120922.
- The terminal's model must bring the corridor, the terraces and the two road decks.
- way/61120913 and way/61113895 may stay. Both touch the model.

### Materials and colours

Hex values are read off photos under mixed light, not measured colour.

| Part | Material | sRGB |
|---|---|---|
| Roof top | white membrane or coating, matt | burnt out in NAIP; take a warm white such as `#E6E5DF`, judged by eye |
| Edge lip | smooth painted concrete, off-white | `#DBC8B9` in evening sun, `#B6B9C0` overcast |
| Columns and fins | bush-hammered concrete, warm grey | `#ECD6BF` in evening sun, `#9C9487` in shade |
| Glass, long sides and ends | dark, blue-green to neutral | `#23343B` |
| Frames | near black | `#1D242E` |
| Saarinen tower shaft | pale warm concrete | `#CCD3B2` through tinted glass, so too green; use the column colour |
| Its galleries and cab | dark grey metal | `#1D3233`, through the same glass |
| Its radome | white | `#C1D7D4`, the same |
| Airside walls and Z Gates | dark grey panels | `#3B3E43` |
| Road decks | tan concrete | not measured |

### At night

- **The hall glows from inside, white and slightly cool**, about `#C4E0EE` on the glass ([1 November 2024](https://commons.wikimedia.org/wiki/File:Dulles_International_Airport_01_Nov_2024.jpg)). The curved ceiling is lit and shows through the glass.
- **The underside of the lip and the soffit are lit** by the small downlights on the kerb side, about `#C1C2B0`. The columns stand darker, about `#73847A`.
- **The roof's top is dark.** From the tower only a rim of light shows under the south lip.
- **The Saarinen tower's shaft is floodlit pale green**, about `#5B9C62` in 2024 and still greenish on 13 November 2026. Its ball is lit from below, warm white. The galleries are dark.
- The skylights of the Arrivals Building glow pale green, `#8F9D79` (13 November 2026).
- No obstruction light was seen on the main roof.

### What a controller would notice

1. The long white sheet of the roof, sagging between two raised edges, seen from above and behind.
2. The row of dark commas along both edges: the column fins with their shadows.
3. The low edge is on the tower's side, so the far, higher edge shows over it.
4. The Saarinen tower in front of the middle, dark on a pale stem, with its white ball.
5. The shaded band of glass under the south edge, broken by the leaning columns.

## Numbers that disagree

| Number | Values | Use | Why |
|---|---|---|---|
| FAA tower, overall | 325 ft (MWAA, Smoot); 341 ft (obstacle file) | 98.7 m for the penthouse roof, 103.9 m for the tallest whips | the scan; 325 ft falls between roof and rail |
| FAA tower, ground | 299 ft, 91.1 m (obstacle file, 640 less 341); 90.5 m (USGS); 90.4 m (scan) | 90.4 m | the file rounds and allows 3 ft |
| FAA tower, 300 ft | cab floor, or foot of the glass | floor | the sill is at 92.25 m, 0.8 m over 300 ft |
| FAA tower, in service | 2006 (Airport Technology); two months before the ceremony ([IFN](https://international-flight-news.com/en/article/faa-dedicates-the-new-control-tower-at-washington-dulles-2007-09-18/)); 17 September 2007 (FAA, MWAA) | 2007 | does not change the model |
| Turn of the tower's head | 6.8 degrees (NAIP eave), 5.8 (NAIP cab), 5.5 (OSM), 5.7 (scan) | 5.7 | the scan, for shaft and head alike |
| Terminal length | 1,240 ft, 378 m (published); 392 m (NAIP); 391.3 m (scan) | 391.3 m for the roof, 377.9 m for the columns | 31 bays of 40 ft make exactly 1,240 ft |
| Terminal length in OSM | 407 m | not used | it follows the road decks |
| Terminal width | 150 ft (Yale); 200 ft (flydulles.com); 160 or 170 ft (roof ribs); 65.45 m (scan) | 65.45 m for the roof | the others measure the hall, the base or the cables |
| Extension | 300 ft each side (as planned in 1962); 320 ft (as built) | 320 ft | 8 bays counted on each side |
| South columns | 40 ft (Wikipedia); 43 ft ([SAH](https://sah-archipedia.org/buildings/VA-01-NV33)); 42.5 ft (scan) | 13.0 m from the floor to the fin's top | the scan |
| Column lean | 10 degrees, 15 degrees (both Wikipedia); 17 (drawing); 15 to 16 for the outer faces, 25 to 27 for the backs (photos on the scan) | the two faces apart | the columns taper, so one angle cannot be right |
| Lowest point of the roof | 26 ft, 28 ft (both Wikipedia); 27 ft (drawing); 26.4 ft to the top (scan) | 8.05 m over the floor for the top, 7.4 m for the underside | the scan, less the shell |
| Low corridor | 1978 (Wikipedia); 1980 (Docomomo, SAH) | either | does not change the model |
| Saarinen tower | 177 ft (Wikipedia, 160 plus the radome); [178 ft](https://www.gettyimages.ca/detail/news-photo/the-178-foot-traffic-control-tower-at-dulles-airport-news-photo/97982490) (Washington Post); 193 ft (flydulles.com); 199 ft (obstacle file); 196.4 ft to the ball (scan) | 59.85 m to the top of the ball, 60.4 m to the rod | the scan; 177 and 178 seem to count from an upper floor (I) |

## Licences and credits

| Source | Terms | Credit line |
|---|---|---|
| USGS 3DEP lidar and elevation service | [public domain, credit asked for](https://www.usgs.gov/information-policies-and-instructions/acknowledging-or-crediting-usgs) | "Lidar point cloud courtesy of the U.S. Geological Survey" |
| NAIP | public domain, by the modelling README; USDA's own wording was not looked up | "USDA National Agriculture Imagery Program" (courtesy) |
| FAA obstacle file and orders | US government work, as in `CREDITS.md` | none needed |
| OpenStreetMap | [ODbL 1.0](https://www.openstreetmap.org/copyright) | "© OpenStreetMap contributors" |
| Section drawing, Library of Congress | "No known restrictions on publication" | "Library of Congress, Prints and Photographs Division, LC-DIG-ppmsca-15485" (courtesy) |
| Wikimedia Commons photos | CC BY-SA 4.0 for most linked here; CC BY-SA 3.0 for the view of July 2007, CC BY 4.0 for the aerials of July 2025 | reference only, never committed, so none |
| Airport, Getty and newspaper photos | copyrighted | reference only, never committed |

Sentinel-2 was not used, since NAIP shows both buildings.

## Points for the art director

- **What the scan could not give:** the undersides, the columns below the roof, the glass and the galleries' windows. They come from the solved photos (M).
- **Glass and thin fins return few points.** Take the fins' outline from the [2020 photo](https://commons.wikimedia.org/wiki/File:2020_Dulles_International_Airport_02.jpg).
- **The road decks**: a simple slab with a plain wall would do, since the tower never sees their front. A visitor's camera does.
- **The sawtooth skylights** lie in the gap between corridor and apron road and outside every OSM building. They are optional.
- **The tan panels and balconies** must land on the right sides: panels to the north, east, south and west, balconies between them.

## UNCONFIRMED

- FAA tower: night look, number and flashing of the lamps, today's whips, the shaft's blotches, post width, anything about its north side close up, any change after June 2026.
- Terminal: state of the column repairs, the airside front since February 2020 from ground level, the roof's top since August 2025, any site fence put up since 13 November 2026.
- How deep the balconies are, and what the tower's shaft looks like behind the base building.
- The number of door boxes along the departures kerb.
- Wikipedia's figures come from period articles that were not read themselves.

## References

Links only. The photos are under their own licences and are not committed.

| Link | Shows | Date |
|---|---|---|
| [FAA tower, Loudoun Times-Mirror](https://www.loudountimes.com/news/business_and_economy/mwaa-approves-15-5-billion-for-dulles-renovations/article_1f01cc22-0271-4f3b-8858-429d06424c3a.html) | **newest whole tower**, true colours, overcast | June 2026 |
| [FAA tower from the south](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-13_fromsouth_3-2006.jpg) | near-level, best for proportions | March 2006 |
| [FAA tower's head close up](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-12_tower_cab_3-2006.jpg) | cab panes, balconies, joints | March 2006 |
| [FAA tower from the air](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-20_aerial_view_5-2007.jpg) | roof, radar, whips, base building | May 2007 |
| [FAA tower and yard](https://www.flydulles.com/sites/flydulles.com/files/legacyfiles/ct-15_towercomplex_9-2006.jpg) | base building's east side | September 2006 |
| [FAA tower from below](https://commons.wikimedia.org/wiki/File:2017-12-23_11_12_56_View_up_towards_the_top_of_the_Air_Traffic_Control_Tower_at_Washington_Dulles_International_Airport_in_the_Dulles_section_of_Sterling,_Loudoun_County,_Virginia.jpg) | flare, joints, blotches | 23 December 2017 |
| [Three towers from the south](https://commons.wikimedia.org/wiki/File:Washington_IAD.jpg) | FAA, ramp and Saarinen towers with the terminal's roof | July 2007 |
| [Terminal at dusk, Getty](https://www.gettyimages.co.nz/detail/news-photo/washington-dulles-international-airport-is-seen-in-virginia-news-photo/2304487562) | **newest terminal view**, night lighting | 13 November 2026 |
| [Terminal's north front, Getty](https://www.gettyimages.at/detail/nachrichtenfoto/the-main-terminal-of-dulles-international-airport-is-nachrichtenfoto/2287518893) | west end, roof lip | 29 July 2026 |
| [Whole airport from the air](https://commons.wikimedia.org/wiki/File:Aerial_view_of_Dulles_Airport_03.jpg) | both subjects at once | 24 July 2025 |
| [Terminal at night](https://commons.wikimedia.org/wiki/File:Dulles_International_Airport_01_Nov_2024.jpg) | **best night view**, whole north front and west end | 1 November 2024 |
| [Kerb at night](https://commons.wikimedia.org/wiki/File:Washington_Dulles_International_Airport_at_night_1_2024-06-27.jpg) | soffit lights, frames | 4 June 2024 by its camera, 27 June by its title |
| [North front](https://commons.wikimedia.org/wiki/File:Dulles_Terminal_-_1.jpg) and [west end](https://commons.wikimedia.org/wiki/File:Dulles_Terminal_-_2.jpg) | glazing, columns, slots, lip | 7 September 2023 |
| [Airside front](https://commons.wikimedia.org/wiki/File:2020_Dulles_International_Airport_02.jpg), [its middle](https://commons.wikimedia.org/wiki/File:2020_Dulles_International_Airport_11.jpg) | fins, south columns, lounge docks, Saarinen tower | 22 February 2020 |
| [Section, Library of Congress](https://www.loc.gov/item/2008680883/) | roof curve, floors, tower; design stage | 1959 |
