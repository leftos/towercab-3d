# KOAK modelling dossier

Oakland as it stands: the control tower with its base building and solar car shelters (dedicated 22 November 2013), the ground run-up enclosure (2002) and the Oakland Maintenance Center hangar (1973). Issues TC3D-576 (Model KOAK: control tower and ground run-up enclosure) and TC3D-577 (Model KOAK: Oakland Maintenance Center hangar).

## Read this first

- **The tower has twelve sides, not eight.** A regular twelve-sided plan fits the lidar within 0.02 m; an eight-sided one misses by 0.10 m, and the edges in the 2021 photo agree with twelve.
- **The enclosure's walls stand upright on the inside.** Only the struts behind them lean, and the blast deflector in front of the back wall curves.
- **The hangar's trusses do not fan out.** Eleven parallel truss planes, in four groups, run straight across the roof from door side to door side.
- **The hangar is to be demolished and not replaced.** The airport's environmental report of October 2024 says so. It still stood on 24 March 2026.
- **The Commons aerial labelled March 2026 is from March 2025.**

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **A** is measured on the aerial, **M** is measured in a photo whose camera was solved from the lidar, **F** is estimated from a photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_AlamedaCo_2_2021](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_AlamedaCo_2_2021/ept.json). The name says 2021, but the points over all three subjects were flown on **14 August 2019**, by their own time stamps. [NOAA's record](https://www.fisheries.noaa.gov/inport/item/71712) calls this work unit the 2019 part of the survey. It holds 29 to 38 returns a square metre.
- The older [ARRA-CA_SanFranCoast_2010](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/ARRA-CA_SanFranCoast_2010/ept.json) (12 and 13 June 2010) has 2.4 returns a square metre. It predates the tower. It gives the hangar's middle roof 0.06 m lower and the enclosure's wall tops 0.06 m higher. No newer public survey covers the airport.
- Heights are good to about 0.1 m. A roof edge can read a little too wide, since the laser spot is broad.
- **The laser saw the tower from the east.** The shaft's west side, the flare under the collar and most of the cab glass have no returns. The hangar's south-west doors have almost none.
- **Elevations** are in the lidar's own datum, NAVD88 by 3DEP practice. Distances were corrected for the stretch of Web Mercator.
- **Aerial**: [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), **24 March 2026**, 0.34 m pixels, stated accuracy 8.5 m. Zoomed in to its closest level it is an older image, of 7 March 2025.
- **OSM** ids, tags and geometry were read from the OSM API on 24 December 2026.

### How the photos were measured

| Photo | Used for | Misfit |
|---|---|---|
| [Tower from the east-south-east, 25 October 2021](https://commons.wikimedia.org/wiki/File:Oakland_Interrnational_Airport_in_California,_Oct_2021.jpg) | flare, cab, whole tower outline | 0.6 pixel, 0.15 m |
| [Whole airport from the west, 22 August 2022](https://commons.wikimedia.org/wiki/File:Oakland-International-Airport-Aerial.jpg) | all three subjects at once | 1.4 pixels, 1.7 m |
| Hangar from the north-west, 5 February 2018, photograph 6 in [Appendix H](https://www.iflyoak.com/wp-content/uploads/2024/10/Appendix-H_Cultural-Resouces-Inventory-and-Evaluation.pdf) (PDF page 107) | gables, trusses, doors | 1.4 pixels, about 0.4 m |

The cameras are under "Silhouette check".

## Control tower

### Present state

- Newest views: the aerial of 24 March 2026, the [aerial photo of 12 March 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_KOAK_airport_on_Bay_Farm_Island.jpg), and the two photos above. Form, whips, base building and car shelters are the same in all of them and in the 2019 lidar.
- It replaced two older towers. The obstacle file still lists one at 37.712484, -122.214428; the airport's own record says the Terminal 1 tower was removed in 2013.

### Local frame

- **u** runs along the base building at bearing **39.9**, and **v** along 309.9, away from the car park. Zero is the shaft's axis. Zero height is the ground at the shaft, **2.85 m** elevation.
- The shaft, collar and cab are regular twelve-sided shapes about that axis. Their flat faces look along bearings **4.2, 34.2, 64.2** and so on every 30 degrees, and their corners lie at 19.2, 49.2 and so on. That is 5.7 degrees off the base building, and it is real: shaft and collar give the same angle separately.

### Tower dimensions

"Half width" is the distance from the axis to the middle of a flat side.

| Part | Height | Half width | Basis |
|---|---|---|---|
| Whips, tallest of 14 | 76.0 m | | L |
| Whips, most of them | 75.2 to 75.7 m | 5.5 | L |
| Cab rim, top of the fascia | 72.4 m | 5.68 | L |
| Cab roof deck inside the rim | 71.3 m | 5.2 | L |
| Glass head | 70.05 m | 5.3 | L, M |
| Glass sill | 67.55 m | 4.4 | L, M |
| **Cab floor** | **66.7 m** | | P 218 ft 9 in |
| Sloped roof round the cab, top and lower edge | 67.55 and 66.6 m | 4.4 and 6.2 | L, slope 27 degrees |
| Walkway behind the collar's parapet | 65.3 m | 6.3 to 7.8 | L |
| Collar parapet, top | 65.85 m | 8.02 | L |
| Collar wall, foot; the flare starts here | 59.8 m | 8.02 | L |
| Flare, foot | 55.3 m, within 0.4 | 4.9 | M |
| Shaft, down to the ground | | **4.905** | L, 3,000 returns |

- The shaft does not taper: 4.90 m near the base roof, and 4.90 just under the flare. Each flat side is 2.63 m wide.
- The flare is one straight slope, about 35 degrees from upright (M).
- **Whips** stand on the rim 5.5 m from the axis. Bearing and tip height (L): 20, 75.6; 48, 75.2; 80, 75.3; 95, 75.3; 110, 75.3; 140, 76.0; 169, 75.6; 200, 75.4; 230, 75.7; 260, 75.3; 275, 75.2; 290, 75.5; 320, 75.5; 351, 75.7.
- The roof deck is close to flat and nearly empty: one low box, 0.3 m high, at 2 m from the axis (L).
- A hatch in the walkway stands open down to 64.3 m at bearing 321 to 333 (L).

### What the published heights mean

| Source | Figure | What it is |
|---|---|---|
| [Recovery Act award record](https://projects.propublica.org/recovery/item/20120630/90091) (read as a search extract) | 218 ft 9 in, 66.7 m, "control cab height" | **the cab floor**: the sill in the lidar is 0.88 m above it |
| [Leo A Daly](https://leoadaly.com/project/oaklandatct), 6 September 2024 | 219 ft, 66.75 m | the same figure, rounded |
| [Schuff](https://www.schuff.com/project/oakland-air-traffic-control-tower/), [Devcon](https://www.devcon-const.com/projects-home/oakland-air-traffic-control-tower), [FAA fact sheet](https://www.iflyoak.com/press_release/oakland-tower-goes-green-fact-sheet/) | 236 ft, 71.9 m | the cab roof, between the deck at 71.3 and the rim at 72.4 |
| OSM height=72 | 72 m | the 236 ft, rounded |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), record 06-021928, code 1A | 249 ft above ground, 257 ft above sea level: 75.9 and 78.3 m | the tips of the whips: 76.0 and 78.8 m in the lidar |

**The lidar wins, and all of them agree with it.** None contradicts another: each measures to a different level.

### Eye height

**Use 68.2 m above the tower's ground, 71.05 m elevation.** That is the published floor and the 1.52 m the FAA uses for siting (the source is in the [KDEN dossier](kden.md)). It is good to about 0.3 m.

- **For the manifest**: 71.05 less the published field elevation of 9 ft (2.74 m, [AirNav](https://www.airnav.com/airport/KOAK), 24 December 2026) would be 68.3 m. **Use 69.0 m.** The app draws the ground at the tower at 2.01 m with terrain flattening on and 4.13 m with it off, and at 69.0 the eye lies between sill and glass head in both. The reasons are in the [brief](../briefs/koak-tower-and-run-up-enclosure.md#eye-height-and-manifest).
- The tower's real ground is 0.1 m above the field elevation, but the ground the app draws is 0.73 m under it with terrain flattening on.
- Put the eye on the shaft's axis, not on the obstacle file's point, which lies 5.7 m west of it.

### Base building

All L unless marked. Heights are above the tower's zero.

| Part | Plan, u and v | Height |
|---|---|---|
| Main block | u -24.1 to 21.35, v -18.0 to -3.5 | roof 10.0 to 10.7 m, parapet 11.3 m |
| Front screen wall, wider than the block | u -34.0 to 31.3, v -18.2 | 11.95 m |
| Rows of solar panels on the roof | u -22.5 to -6 and 3 to 20, v -17 to -7 | tops 10.6 m |
| Entrance canopy | u -13.0 to 7.2, v -20.8 to -18.6 | 5.2 m |
| North-west annex, low part | u -16 to -9, v -1.3 to 1.8 | 5.1 m |
| North-west annex, middle | u -15 to -8, v -3.1 to -1.7 | 8.55 m |
| North-west stair tower | u -19.7 to -17, v -3.2 to 1.7 | 8.7 m, walls 11.3 m |
| Fenced plant yard | u 13.1 to 21.2, v -2.8 to 3.3 | 2.5 m |
| Flagpole | u -1.6, v -26.5 | at least 10.4 m |
| Curved perimeter wall | from u -62, v -17 through 0, 15.4 to u 62, v -14.5 | 2.05 m |

- The shaft stands half into the back of the main block. It rises past the roof at v -3.5 and is open to the ground on its north side.
- The land inside the wall is level within 0.3 m. The marsh outside it lies about 3.5 m lower.
- Walls are cast-in-place concrete, the shaft precast blast panels, and the cladding above insulated metal panels (P Devcon).

### Solar car shelters

| OSM id | Plan, u and v (L) | Height, front and back edge |
|---|---|---|
| way/468786428 | u -46.6 to -8.6, v -28.4 to -20.6 | 3.3 and 4.0 m |
| way/468786426 | u 5.4 to 38.1, v -28.7 to -20.9 | 3.2 and 4.0 m |
| way/468786430 | u -46.8 to 35.1, v -42.2 to -36.0 | 2.75 and 3.2 m |

- **There are three, not one.** Each is a single flat slab, tilted 4 to 5 degrees and higher on the side toward the building. Panels cover the whole top.
- Light poles 6.3 to 6.6 m tall stand at u, v: -49.2, -27.2; -7.3, -27.0; 4.1, -27.1; 40.0, -27.3; 40.4, -19.2; 41.0, -44.8; 53.2, -39.3; 34.3, -4.2.

### Position

| Point | Value | Basis |
|---|---|---|
| Shaft axis at ground level: use this as the origin | 37.719474, -122.221899 | L, good to 0.3 m between shaft and collar |
| Bearing of the base building, for `rotation` | 39.9 | L |
| Ground at the tower | 2.85 m, between 2.55 and 3.0 within 15 m | L |

### OpenStreetMap

| Id | Tags | Covers | Residual against the lidar |
|---|---|---|---|
| way/614131973 | building:part=yes, man_made=tower, height=72 | the shaft drawn 10.5 m across at full height | centre 1.1 m off |
| way/468786425 | building=yes, no height | base building only, with the shaft cut out of its outline | edges within 1.5 m |
| way/468786426, way/468786428, way/468786430 | building=roof, layer=1, solar | one car shelter each | within 1.7 m |

**Hide** all five. None covers anything else. The perimeter wall, plant yard, front screen wall and canopy are not mapped, so the model must bring them.

### Materials and colours

The 2021 photo has a strong blue cast, probably from tinted glass: its sky reads `#90C5E4`. Use the measured values for contrast between parts and the last column for the paint.

| Part | Measured, 25 October 2021 | Build with (F) |
|---|---|---|
| Shaft, precast concrete | `#A6C5D3` lit edge, `#6A849D` second face, `#466383` shade | neutral grey `#B0AFAA` |
| Collar, metal panels | `#A1C2C8` lit, `#476485` shade | the same grey, slightly smoother |
| Flare | `#425B76`, always in its own shade | the same grey |
| Cab fascia | `#5D7493` second face, `#47617F` shade | the same grey: only the lean of that wall makes it darker |
| Cab glass | `#334A69` | dark neutral `#1E252B` |
| Cab roof, from above | `#C9CCCC` (22 August 2022) | near white |

- **Collar windows**: one small pair in a flat side, about 1.6 m wide, from 61.7 to 62.8 m (F, 2021). Three sides show it clearly. The drawing on the Leo A Daly page has one on every side it shows.
- Fascia and glass read as two bands, pale over dark, not as one black band.
- **The front of the base building is known from that drawing only.** It shows pale concrete with tall narrow windows and a dark red frame round a two-storey glass entrance at u about -2. The page's picture is a rendering, not a photo.

### At night

- The obstacle file lists the tower as lit red (code R). No night photo or video was found, so number, place and flash of the lamps are UNCONFIRMED.

### What a controller would notice

1. A plain straight shaft with one sudden flare to a wide collar, and a small cab that leans outward on top.
2. The ring of 14 thin whips, 15 to 32 degrees apart.
3. From inside the cab, only the sloped roof, the collar's parapet 1.7 m below the sill, and the whips are near.

## Ground run-up enclosure

### Present state

It stands unchanged on the aerial of 24 March 2026, with an airliner parked behind it. The walls match the 2010 and 2019 lidar and the photos of 2019, 2022 and 2025.

### Local frame

- **u** runs along bearing **310.1**, out through the open end, and **v** along 220.1, toward the marsh. Zero is the middle of the pen. Zero height is its pavement, **2.12 m** elevation, level within 0.1 m.
- The two sides mirror each other within 0.3 m, so the table gives distances from the middle line.
- Origin: **37.711656, -122.222198**, 868 m from the tower at bearing 181.7. `rotation` is 310.1.

### Dimensions

| Part | Plan | Height | Basis |
|---|---|---|---|
| Overall | 99.4 m long by about 90 m wide over the struts | | L |
| Side walls, straight part, inner face | 40.7 m from the middle, u -8.7 to 49.7 | | L, upright |
| Rounded cap on those walls | centred 42.1 m out, 2.75 m wide, half round | top **13.7 m**, springing 12.3 | L |
| Cap slopes down to the open end | u 30.3 to 49.7 | 13.7 falling straight to 5.1 m | L |
| Angled part of the side walls, same cap | from 42.1 m out at u -8.7 to 36.7 m out at u -28.7 | 13.7 m | L |
| Rear bays, inner face | 35.1 m from the middle, u -28.7 to -44.6 | 12.3 m, open flat frame on top, no cap | L |
| Back wall, inner face | u -44.8, 70 m long | **12.3 m** | L, upright |
| Struts behind the back wall | foot at u -48.8, meeting the wall at the top | 1.85 m apart | L |
| Struts behind the side walls | foot 5.4 m outside the inner face at the ground (the laser met them 4.5 m out, a metre up), leaning in to 5.1 m high, then upright | | L |
| Slab edge at the back | u -49.7 | | L |

**Blast deflector**, a curved sheet standing in front of the back wall (L):

| u | -33.8 | -34.7 | -35.7 | -36.7 | -37.7 | -38.2 | -39.2 | -40.2 | -41.2 | -41.6 |
|---|---|---|---|---|---|---|---|---|---|---|
| Side parts, height | 0.1 | 0.75 | 1.7 | 2.95 | 5.25 | 5.65, top | | | | |
| Middle part, height | 0.1 | 0.8 | 1.7 | 3.0 | 5.25 | 6.65 | 8.1 | 9.15 | 10.05 | 10.5, top |

- It is 66.2 m long, v -33.1 to 33.1. The taller middle part is 18.4 m long, v -9.2 to 9.2.
- **Lamps on short arms** stand 1 m inside the walls at 12 m height, on both sides, nine a side: u 24.4, 18.8, 11.5, 4.3, -3.0, -10.0, -17.2, -24.1 and -31.5. Two more a side stand at 3.9 m, u 20.7 and 6.0 (L).

### Published figures

The [Port of Oakland release of 2 May 2002](https://www.portofoakland.com/?p=41985) gives a "325-by-264 feet rectangular area", walls "from 19 to 40 feet", "sloping zinc-coated steel" panels, builder Blast Deflectors, Inc.

- 325 ft is 99.1 m: the overall length, 99.4 m in the lidar. 264 ft is 80.5 m: the clear width between the straight walls, 81.4 m.
- 40 ft is 12.2 m: the back wall and the frame. **The rounded cap rises 1.4 m higher, and the release does not count it.**
- 19 ft is 5.8 m, close to the side parts of the deflector and to the low ends of the walls. Which one is meant is not stated.
- **The lidar wins** in each case.

### Materials and colours

| Part | Measured, 22 August 2022 | What it is |
|---|---|---|
| Inner walls in sun | `#8E949E` | zinc-coated steel panels, dull, in a grid of joints |
| Back wall in shade | `#404B5E` | the same |
| Deflector, side parts | `#718095` | corrugated steel |
| Deflector, middle part | `#8192A7` | the same; it catches the light and stands out from far off |
| Rounded cap | `#D4D9DF` | bright metal, the lightest part |
| Floor | `#C3BEB7` | pale concrete, no roof |

- The [photo of 15 March 2019](https://commons.wikimedia.org/wiki/File:Hawaiian_A330_preparing_to_take_off_from_Oakland_International_IMG_2924_%2847497352201%29.jpg) shows the outside at ground level in low sun: an open lattice of struts and level rails in front of the panels, `#88755F` in that light.
- The cap runs along the straight and angled walls only.

### At night

The lamp arms suggest working lights inside the pen. No photo shows them lit, and the obstacle file has no entry for the enclosure. UNCONFIRMED: leave them dark.

### What a controller would notice

All worked out from the plan and heights (I); no photo from the cab was found.

1. It lies due south, 870 m off and about 3.6 degrees below the horizon. The nearest part is the **outside of the north-east wall**, with its lattice of struts, seen at a slant.
2. That wall hides nearly all of the pale floor. Over it shows only the top 7 m or so of the far wall's inner face.
3. The bright line of the rounded caps, and their straight slope down at the open end, on the right.
4. The outside faces matter more here than the inside, which shows from the air and from aircraft view.

### OpenStreetMap

No building is mapped, so there is nothing to hide. way/1086397785 (aeroway=apron) is the pen's floor and stays: its outline follows the inner walls within about 2 m.

## Oakland Maintenance Center hangar

### Present state

- It stands on the aerial of 24 March 2026. The NAIP photo of 20 May 2024, a free source, shows roof, trusses and ducts as the lidar has them. The Port calls it building M110, and also the George P. Miller Aircraft Maintenance Hangar.
- **It is to go.** The [Final EIR](https://www.iflyoak.com/wp-content/uploads/2024/10/241017_FEIR_OAK-Terminal-Development.pdf) of October 2024, section 2.6.1, says it "would be demolished and would not be replaced". The Port approved the project on [21 November 2024](https://ceqanet.lci.ca.gov/2021050164/3). No date for the demolition was found.
- It is empty: "currently not leased or occupied" in [Appendix J](https://www.iflyoak.com/wp-content/uploads/2024/03/Appendix-J_Phase-I-ESA_v4_Part1.pdf) of 2023. Paint is peeling and metal rusting on the lower walls.

### Local frame

- **u** runs along the trusses at bearing **48.4**, from the south-west doors to the north-east doors, and **v** along 318.4, toward the airfield side. Zero is the middle of the hangar roof. Zero height is **2.76 m** elevation.
- The hangar is a mirror image of itself about u 0, within about 0.1 m.
- Origin: **37.717844, -122.209389**, 1,118 m from the tower at bearing 99. `rotation` is 48.4.
- Ground: 2.7 m elevation along both door sides, 3.1 m on the airfield side, 2.9 m by the car park.

### The roof

One cross-section runs the whole 133.2 m from v -66.6 to 66.6 (L):

| Distance from the middle, u | 78.8 | 76.4 | 54.5 | 44.7 | 17.8 |
|---|---|---|---|---|---|
| Height | 25.0, drip edge | 27.75, eave | **29.65**, ridge | 26.95 | 19.6, edge over the core |

- Straight lines join those points. From the ridge it falls gently outward to the doors and more steeply inward to the core.
- **Middle roof**: between v 13.3 and 40.9 the inner slope stops at 26.95 m and a flat roof bridges the core from side to side.
- **Core roof** elsewhere, between u -17.7 and 17.0: flat at 16.3 m. It carries plant up to 24 m high, most of it at v -66 to -55 and -5 to 12.
- **Two long duct boxes** lie just outside the ridges: u 60.2 to 61.5, v -30.6 to 30.6, and u -63.7 to -62.3, v -30.6 to 34.6. Both stand 1.4 m over the roof. A fat bent duct leaves the eastern one at v 0 and the western one at v 2, and both reach the core at v -9.65. All are plainly visible from above.

### The trusses

- **Eleven planes**, all parallel to u, at v = 58.9, 49.8, 40.7 | 13.4, 4.1, -5.0 | -14.2, -23.4 | -41.6, -50.7, -59.8 (L). The spacing inside a group is 9.15 m, 30 ft.
- They sit in four groups of 3, 3, 2 and 3. Level cross members tie the planes of a group; none was found from one group to the next.
- **Top chord** (L): level at **34.3 m** from u -18.3 to 18.3, then a straight fall to the roof ridge at u -54.5 and 54.5, 29.65 m. There it goes into the roof. The kink is slight, about 7 degrees.
- **They meet the roof along the inner slope.** The roof surface is the line of the lower chord, so the open height is 14.7 m at u 18.3, falling to nothing at the ridge.
- **Posts** at u -18.3 and 18.3 rise from the roof's lower edge to the top chord.
- **Two diagonals in each plane** run from the middle of the top chord, u 0 at 34.2 m, down to the core's edges at u -17.3 and 17.3, about 17.2 m. From the side the trusses show a large upturned V.
- **Lesser members**: ties from plane to plane at u 0, 9.2, 18.3, 27.4, 36.4 and 45.4 on both sides, a zigzag of diagonals between one pair of planes in each group, and inclined struts near u 37 (L).
- **Thickness**: chords 0.60 m, posts 0.35 m (L, the laser's spot included). In the photo of 5 February 2018 chords read as 0.35 m and diagonals as 0.45 m (M).
- The survey form in Appendix H calls the system a "Baltimore truss".
- **Masts** 36.3 to 36.6 m high stand at u -46.3 and 46.3, v -60.1, 3.8 and 59.3 (L).

### Walls and doors

| Part | Where | Basis |
|---|---|---|
| Gable walls | v -66.6 and 66.6, following the roof line | L |
| North-east doors | u 77 to 78.2, v -66.4 to 66.4 | L |
| Six leaves, each 22 m wide | joints at v -44.3, -22.35, -0.3, 21.8 and 43.55 | L; the joint at -0.3 is I |
| Leaves are staggered | outer pair at u 76.9, next pair 77.6, middle pair 78.2 | L |
| South-west doors | the same, mirrored | M shows the same joints; otherwise I |
| Office block, four storeys | u -18.7 to 18.5, v -89.0 to -66.6, roof **20.4 m** | L |
| Recess in the office front | u -7.75 to 7.75, 1.2 m deep | L |
| North-west annex | u -18.6 to 18.5, v 59.8 to 81.4, 7.5 m high | L |

- The doors run up under the sloping drip edge to about 24 m (M). A pale band covers the lowest 3 m or so of each leaf (F).
- Each gable carries one straight dark line, from 17.7 m at the core to 25.0 m at the doors (L, M). It is not parallel to the roof. The wall above it stands 0.17 m further in, at v ±66.40, and is built so.
- **Not built: the laser puts that upper wall further out.** Its returns above the line lie at |v| 66.68 to 66.71 (medians over the four gables, 162 to 324 returns each), against 66.40 built. The lower wall fits: 66.55 to 66.63 against 66.57. So the upper sheet seems to lap about 0.1 m over the lower one. The photos fit either reading. A later rebuild should take the laser's number, and turn the ledge over with it.
- The north-west gables have two outside stairs, and a blue-grey skirt 3.1 m high (L, M).
- The office front has four bays between plain pale piers, with four rows of small windows over grey-green panels (P, F).
- **Published size**: about 304,000 sq ft of floor, P Final EIR and Appendix J. The hangar and the office block cover about 21,800 sq m of ground, 235,000 sq ft, so the figure counts several floors.

### Materials and colours

| Part | Measured in Appendix H, 5 February 2018 | What it is |
|---|---|---|
| Gable in full sun | `#EFEFEF` | white painted corrugated steel, streaked |
| Gable in shade | `#71787F`, `#5D666D` | the same |
| Door leaves in shade | `#6F7378`, `#61656E` | pale grey flat sheet; `#D1D6DE` in sun, August 2022 |
| Skirt on the airfield side | `#475461` in shade | blue-grey paint |
| Office panels | `#B1BAB8` in sun | grey-green |
| Roof | `#D0D1D6`, August 2022 | off-white, blotched with dark patches on its eastern half |

- The trusses are painted white, like the walls.
- **Billboards** fill much of the north-east doors, the office's side and the south-east gable, with rows of lamps on arms over them. Their pictures change. Leave the pictures out, and give the panels a plain mid grey if the size is wanted.

### At night

- Appendix J says the power "is used primarily to light the billboards" facing incoming traffic, so the north-east and south-east sides are lit. The airfield side is not known to be.
- **Obstruction lights**: six masts carry something at the top, but no photo shows a lit lamp, and the obstacle file has no entry for the hangar. UNCONFIRMED.

### What a controller would notice

1. From the cab it lies due east, 1.1 km off, and everything is below the horizon: the truss tops by 1.7 degrees, the ground by 3.8.
2. The western corner points at the tower, so two sides show about equally: the airfield side with its two gables on the left, and the south-west doors under their white sloped eave on the right.
3. The white trusses, seen at a slant of about 50 degrees, as a fine low tangle over the middle of the roof.
4. The dark gap between the two gables.

### OpenStreetMap

way/23631695 (building=hangar, no height) covers the hangar **and the office block**, and nothing else. **Hide it.**

- Its edges lie within 1.2 m of the lidar, except the north-east door side, which is drawn 3.5 m short.
- The north-west annex and the sheds beyond it are not in it. The model must bring the annex.

## Silhouette check

Longitude and latitude, height above sea level, focal length and image size in pixels, picture centre as the optical centre. "Lean" is how far an upright line tips to the right in the picture.

| Photo | Camera | Height | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower**: [25 October 2021](https://commons.wikimedia.org/wiki/File:Oakland_Interrnational_Airport_in_California,_Oct_2021.jpg) | 37.71573, -122.21014 | 13 m | bearing 291.5, 2.4 down | 4589, 2048 x 1536 | 2.4 |
| **Hangar**: photograph 6, [Appendix H](https://www.iflyoak.com/wp-content/uploads/2024/10/Appendix-H_Cultural-Resouces-Inventory-and-Evaluation.pdf), 5 February 2018 | 37.71837, -122.21147 | 4.7 m | bearing 104.9, 13.0 up | 564, 706 x 472 | 0.5 |
| **Enclosure, and all three**: [22 August 2022](https://commons.wikimedia.org/wiki/File:Oakland-International-Airport-Aerial.jpg), 3840-pixel copy | 37.7172, -122.2657 | 1,248 m | bearing 94.9, 14.2 down | 3310, 3840 x 2560 | 1.5 |

- **Tower**: the focal length comes from the photo's own data (79 mm equivalent) and the height was assumed, so distance is not known on its own. It does not affect the outline. The lowest 15 m of the tower are hidden behind the cargo building.
- **Hangar**: use this photo for the trusses. Lidar lines laid over it follow the top chords, posts and diagonals of the nearest three planes.
- **Enclosure**: one pixel is 1.2 m, so this checks shape and position, not detail. For plan, lay the model over the aerial of 24 March 2026.

## Where sources disagree

| Point | Sources | Which wins |
|---|---|---|
| Sides of the tower | brief says eight; lidar and photo say twelve | twelve |
| Tower height | 219, 236 and 249 ft | all right, for floor, roof and whips |
| Enclosure walls lean | Port says "sloping"; lidar shows upright inner faces | lidar |
| Enclosure wall height | 40 ft published, 13.7 m measured with the cap | lidar |
| Trusses fan out from a core | the brief; the lidar shows parallel planes | lidar |
| Date of the hangar | 1973 (Appendix H); 1972 (National Academies, search extract) | 1973, and it changes nothing |
| Date of the [Commons aerial](https://commons.wikimedia.org/wiki/File:Aerial_view_of_KOAK_airport_on_Bay_Farm_Island.jpg) | text says 12 March 2026; camera data say 12 March 2025, and it was uploaded on 13 March 2025 | 2025 |

## The owner's tower mod

[leftos/tc3d-mod-koak-tower](https://github.com/leftos/tc3d-mod-koak-tower): only its README and manifest were read. **It holds no dimensions.**

- Its model stands at 37.719446, -122.221944, 5.1 m south-west of the real axis, at `height` 61 and `rotation` 0.
- Its camera is at 37.721315, -122.220953, height 76.0 m. That is 221 m north-north-east of the tower and near the whips' height, so it is not a cab position. Do not copy it.

## UNCONFIRMED

| Open point | Build meanwhile |
|---|---|
| Tower: number, place and flash of the red lamps | two steady red lamps on opposite sides of the cab rim |
| Tower: windows and red entrance of the base building, seen only in a rendering | pale concrete, narrow windows, the red frame kept small |
| Tower: number of panes and mullions in the cab | one pane to each flat side, posts at the twelve corners |
| Tower: collar windows on the sides no photo shows | one on every side |
| Tower: joints of the shaft panels | faint level joints every 8.55 m, from 10.0 to 52.75 m; the returns once read as fittings at 18.5 and 35.6 m are two of them |
| Tower: true paint colours, since the best photo is tinted | the greys above |
| Enclosure: lamps lit or not; panel joint spacing | dark; a faint grid |
| Hangar: south-west doors in detail | mirror the north-east ones; the photo of 5 February 2018 fits the mirror image at two of the joints |
| Hangar: obstruction lights | none |
| Hangar: demolition date | build it, and check a newer aerial first |
| The terrain height the app draws at all three | compare with the ground elevations above |

- Pages that refused a direct fetch: the National Academies chapter (no figure here rests on it but the 1972 date) and the Recovery Act record, whose 218 ft 9 in was read only as a search extract. The lidar's sill supports that figure.
- The Devcon page was read as a text copy. The Commons originals of the 2022 and 2025 aerials were rate-limited, so the 3840-pixel copies were used.

## References

Links only. The photos are under their own licences and are not committed.

| Link | Shows | Date |
|---|---|---|
| [USGS lidar CA_AlamedaCo_2_2021](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_AlamedaCo_2_2021/ept.json) | all plan and height figures | 14 August 2019 |
| [USGS lidar ARRA-CA_SanFranCoast_2010](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/ARRA-CA_SanFranCoast_2010/ept.json) | cross-check of enclosure and hangar | June 2010 |
| [NOAA record of the lidar](https://www.fisheries.noaa.gov/inport/item/71712) | work units and dates | |
| [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) | **newest view** of all three, from above | 24 March 2026 |
| [Tower from the east-south-east, Commons](https://commons.wikimedia.org/wiki/File:Oakland_Interrnational_Airport_in_California,_Oct_2021.jpg) | **best tower outline** | 25 October 2021 |
| [Airport from the west, Commons](https://commons.wikimedia.org/wiki/File:Oakland-International-Airport-Aerial.jpg) and [a second frame](https://commons.wikimedia.org/wiki/File:Oakland-International-Airport-Aerial-2.jpg) | **all three subjects**, colours in sun | 22 August 2022 |
| [Airport from the north-west, Commons](https://commons.wikimedia.org/wiki/File:Aerial_view_of_KOAK_airport_on_Bay_Farm_Island.jpg) | all three, overcast | 12 March 2025 |
| [Enclosure from the ramp, Commons](https://commons.wikimedia.org/wiki/File:Hawaiian_A330_preparing_to_take_off_from_Oakland_International_IMG_2924_%2847497352201%29.jpg) | outside lattice at ground level | 15 March 2019 |
| [Appendix H, cultural resources](https://www.iflyoak.com/wp-content/uploads/2024/10/Appendix-H_Cultural-Resouces-Inventory-and-Evaluation.pdf) | **hangar from every side**, with 15 photos | 5 February 2018 |
| [Appendix J, site assessment](https://www.iflyoak.com/wp-content/uploads/2024/03/Appendix-J_Phase-I-ESA_v4_Part1.pdf) | hangar's state and use (search extract) | 21 June 2023 |
| [Final EIR](https://www.iflyoak.com/wp-content/uploads/2024/10/241017_FEIR_OAK-Terminal-Development.pdf) | demolition plan | October 2024 |
| [Notice of Determination](https://ceqanet.lci.ca.gov/2021050164/3) | project approval | 26 November 2024 |
| [Port of Oakland release](https://www.portofoakland.com/?p=41985) | enclosure figures | 2 May 2002 |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) | tower's tip height and lighting code | read 24 December 2026 |
| [AirNav KOAK](https://www.airnav.com/airport/KOAK) | field elevation | 24 December 2026 |
| [Leo A Daly](https://leoadaly.com/project/oaklandatct) | 219 ft, rendering | 6 September 2024 |
| [Schuff Steel](https://www.schuff.com/project/oakland-air-traffic-control-tower/) | 236 ft, construction photos | |
| [Devcon](https://www.devcon-const.com/projects-home/oakland-air-traffic-control-tower) | 236 ft, materials | completed 2012 |
| [Recovery Act award record](https://projects.propublica.org/recovery/item/20120630/90091) | cab height 218 ft 9 in | 1 October 2012 |
| [FAA fact sheet](https://www.iflyoak.com/press_release/oakland-tower-goes-green-fact-sheet/) | 236 ft, solar roofs | October 2010 |
| [FAA dedication release](https://web.archive.org/web/20201029232931/https:/www.faa.gov/news/press_releases/news_story.cfm?newsId=15455) | opening date | 22 November 2013 |
