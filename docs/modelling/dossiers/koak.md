# KOAK modelling dossier

Oakland as it stands: the control tower with its base building and solar car shelters (dedicated 22 November 2013), the ground run-up enclosure (2002), the Oakland Maintenance Center hangar (1973), Terminal 1 (1962), and on the North Field the twin vaulted hangars, the Aviation Museum's hangar and its Short Solent flying boat.

Issues TC3D-576 (Model KOAK: control tower and ground run-up enclosure), TC3D-577 (Model KOAK: Oakland Maintenance Center hangar), TC3D-578 (Model KOAK: Terminal 1) and TC3D-579 (Model KOAK North Field: twin vaulted hangars, Aviation Museum and the Solent flying boat).

## Read this first

- **The tower has twelve sides, not eight.** A regular twelve-sided plan fits the lidar within 0.02 m; an eight-sided one misses by 0.10 m, and the edges in the 2021 photo agree with twelve.
- **The enclosure's walls stand upright on the inside.** Only the struts behind them lean, and the blast deflector in front of the back wall curves.
- **The hangar's trusses do not fan out.** Eleven parallel truss planes, in four groups, run straight across the roof from door side to door side.
- **The hangar is to be demolished and not replaced.** The airport's environmental report of October 2024 says so. It still stood on 24 March 2026.
- **The Commons aerial labelled March 2026 is from March 2025.**
- **Terminal 1's vaults fan out from one centre.** There are 27, each 2.175 degrees wide, high at the kerb and low in the middle. The tower sees their back.
- **The ticketing hall is to be demolished, but not soon.** The plan of 2024 says 2030, and work had not started in November 2026.
- **The twin hangars are true twins** in their vaults, within 0.05 m. Their low annexes and door colours differ.
- **The Solent is almost hidden from the cab** by the sheds in front of it.

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **A** is measured on the aerial, **M** is measured in a photo whose camera was solved from the lidar, **F** is estimated from a photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_AlamedaCo_2_2021](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_AlamedaCo_2_2021/ept.json). The name says 2021, but the points over all three subjects were flown on **14 August 2019**, by their own time stamps. [NOAA's record](https://www.fisheries.noaa.gov/inport/item/71712) calls this work unit the 2019 part of the survey. It holds 29 to 38 returns a square metre.
- The older [ARRA-CA_SanFranCoast_2010](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/ARRA-CA_SanFranCoast_2010/ept.json) (12 and 13 June 2010) has 2.4 returns a square metre. It predates the tower. It gives the hangar's middle roof 0.06 m lower and the enclosure's wall tops 0.06 m higher. No newer public survey covers the airport.
- Heights are good to about 0.1 m. A roof edge can read a little too wide, since the laser spot is broad.
- **The laser saw the tower from the east.** The shaft's west side, the flare under the collar and most of the cab glass have no returns. The hangar's south-west doors have almost none.
- **Elevations** are in the lidar's own datum, NAVD88 by 3DEP practice. Distances were corrected for the stretch of Web Mercator.
- **Aerial**: [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), **24 March 2026**, 0.34 m pixels, stated accuracy 8.5 m. Zoomed in to its closest level it is an older image, of 7 March 2025.
- **OSM** ids, tags and geometry were read from the OSM API on 24 December 2026.

### Sources of the Terminal 1 and North Field chapters

- **No number in these chapters comes from Esri imagery.** Plan and heights are from the same lidar, flown over both areas on 14 August 2019, with 33 returns a square metre.
- **NAIP**, the free aerial photo of the US farm service, 0.6 m pixels: [20 May 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/37122/m_3712223_nw_10_060_20240520.tif) and [18 May 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/37122/m_3712223_nw_10_060_20220518.tif). White roofs are burnt out in 2024, so roof colours are read in 2022.
- **Sentinel-2**, 10 m pixels, scene S2B_10SEG_20261214: used only to see that each building still stands. Contains modified Copernicus Sentinel data 2026.
- **OSM** was read again from the OSM API on 26 December 2026.

### How the photos were measured

| Photo | Used for | Misfit |
|---|---|---|
| [Tower from the east-south-east, 25 October 2021](https://commons.wikimedia.org/wiki/File:Oakland_Interrnational_Airport_in_California,_Oct_2021.jpg) | flare, cab, whole tower outline | 0.6 pixel, 0.15 m |
| [Whole airport from the west, 22 August 2022](https://commons.wikimedia.org/wiki/File:Oakland-International-Airport-Aerial.jpg) | all three subjects at once | 1.4 pixels, 1.7 m |
| Hangar from the north-west, 5 February 2018, photograph 6 in [Appendix H](https://www.iflyoak.com/wp-content/uploads/2024/10/Appendix-H_Cultural-Resouces-Inventory-and-Evaluation.pdf) (PDF page 107) | gables, trusses, doors | 1.4 pixels, about 0.4 m |
| Terminal 1 from runway 30, 11 August 2026, [film](https://www.youtube.com/watch?v=8WWYWP9Dcg8), 515 s in | concourse end, main block | 3.1 pixels, about 0.6 m |
| Terminal 1's vaults from the main block, October 2022, photograph 4 in the [cultural report](https://ceqanet.lci.ca.gov/2021050164) | back of the hall | 1.4 pixels |
| Terminal 1's kerb from the north, October 2022, photograph 1 in the same report | front of the hall | 2.5 pixels, about 0.2 m |
| [Hangar 8 from the south-east](https://www.airforcebase.net/trips/wander/Oakland_NAS_CA_20171008_14.jpg), 8 October 2017 | doors of the twin hangars | 3.1 pixels, about 0.2 m |
| Museum and Solent from the south, 15 March 2026, [film](https://www.youtube.com/watch?v=uwgElOkyo2Q), 20 s in | Solent, west gable | 4.4 pixels, about 0.1 m |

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

## Terminal 1

### Present state

- **It stands.** A Sentinel-2 picture of 14 December 2026 shows every part of the outline, and [a passenger's film of 11 August 2026](https://www.youtube.com/watch?v=8WWYWP9Dcg8) shows the concourse and the main block from the runway. The roofs match the lidar of 2019 and the NAIP photo of 20 May 2024.
- Four parts, by the Port's numbers: the curved **ticketing hall** (M101, 1962) with its row of thin concrete vaults, the square **main block** (M102) with a wing to the north-west, and the **concourse** (M103), which got its upper floor in the 1980s.
- The old control tower on the main block is gone (2013). Pictures before that, and many after, still show it or its scaffold.
- **The ticketing hall is to be demolished**; the main block and the concourse are to be modernised and kept. See "Planned works and demolition".

### Local frame

- **u** runs along the main block and the concourse at bearing **36.8**, toward the kerb, and **v** along 306.8, toward the cargo area. Zero is the middle of the main block. Zero height is **2.40 m** elevation, about the apron.
- Origin: **37.712280, -122.214484**, 1,032 m from the tower at bearing 140.7. `rotation` is 36.8.
- Ground: apron -0.1 m, kerb road 0.9 to 1.1 m, the yard north-east of the wing 0.7 to 1.9 m.
- **The hall has its own centre**: u 228.3, v -61.9 (37.713594, -122.212371). Its front, back and vaults are all arcs and rays about that point. R is the distance from it, and T the compass bearing from it.

### Ticketing hall

**27 equal vaults, side by side like slices of a ring.** Each is 2.175 degrees wide, from T 216.55 to 275.28, so it is 5.40 m wide at the kerb and 6.83 m at the back (L, regular within 0.05 degrees). The hollow side faces the kerb, north-east.

Every vault runs along its ray from R 142.2, over the kerb, to R 180, over the back wall. It sags in the middle and rises to both ends, more at the kerb (L, middle of three vaults, within 0.1 m):

| R | 142.2 | 145 | 148 | 152 | 156 | 160 | 162.5 | 165 | 168 | 172 | 176 | 179.5 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Crown | **7.95** | 7.6 | 7.2 | 6.65 | 6.1 | 5.6 | 5.3 | 5.25 | 5.45 | 5.75 | 6.0 | 6.3 |
| Valley | 6.5 | 6.2 | 5.5 | 5.4 | 5.1 | 4.95 | 4.9 | 4.9 | 4.85 | 4.9 | 4.9 | 5.7 |

- **Cross-section**: a smooth arch, round at the crown and meeting its neighbour in a sharp valley. At R 143 the heights are 6.65, 7.05, 7.5, 7.8 and 7.9 m at 0.02, 0.1, 0.2, 0.35 and 0.5 of the width (L).
- The last 3 m at the back flatten a little: the valleys climb by 0.8 m to the edge.
- The shell's free edge is thin. 0.15 m would do (F).
- **Steel canopy along the kerb**, R 139.1 to 142, T 216.5 to 275.4: 6.85 m high at the road, falling to 6.2 m at the shell (L). It is a flat corrugated deck on pale steel beams. It hides the feet of the arches from the road, and only the crowns show over it.
- **Flat strip behind**, R 180.5 to 189.6, T 237.5 to 275.4: roof 5.0 to 5.15 m (L). It roofs the baggage yard. Its south-west side is open and very dark, with carts inside.
- **Its outer edge**, R 187 to 189.6, is a pale metal band; the lidar has a small step at R 186.5 to 187 (N, L).
- **Domes**: 16 low white domes stand on that strip at R 180.7 to 181.1, one behind the middle of each vault from T 241.6 on. Each is 1.6 m long along the arc, 1.5 m wide and 0.42 m high (L).
- **Front**: concrete columns with curved brackets at R 147.8, one in each valley, and at both ends of the canopy one round white post at R 144.8 (M, 0.5 m; [film at 34 s](../briefs/koak-terminal-1.md#night)). The other rafters run on to the columns. The canopy's deck ends at R 143.5, under the shell, with one lighter rafter between two valleys (photograph 5). A cross brace of two arcs, one piece 0.37 m deep in the middle, stands between the last two columns in the north.
- **Behind the columns**: a dark glass wall with white rails, set back in the shade. How far back is not known; the laser saw only the canopy.
- **North-west end**: a low block, 3.5 m wide and 23 m long, u 127 to 142, v 91 to 112, 4.45 m high and from 9.9 m on 4.1 m, a low gable 3.4 m wide between it and the strip's end, and a shelf 4.21 m high along the hall's end wall from R 160 on (L).
- **Blue awning before that shelf**, R 148.2 to 160, reaching 2.5 m out from the end wall: 5.05 m high at the wall and falling outward by 0.30 a metre, its lower edge at about 3.75 m, open and dark below (L, N, photographs 1 and 5).

### End vault and joining blocks

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| End vault, one large wave across v | u 52.2 to 81.6, v -94.8 to -69.9 | eaves 7.1 m, crown **9.27 m** at v -82.5 | L |
| Its shape, even about v -82.4 | v -94, -92, -90, -88, -86, -84, -82.5, -80, -78, -76, -74, -72 | 7.13, 7.30, 7.68, 8.34, 8.90, 9.21, 9.27, 9.12, 8.72, 8.08, 7.51, 7.22 m | L |
| Low roof between hall and end vault | u 52 to 81.5, v -69.5 to -62 | 4.5 m | L |
| Square block behind the hall | corners 36.0, -0.5; 36.0, 8.0; 44.0, 27.4; 63.0, 19.6; 55.0, -2.6 | 6.45 m in the west, 7.05 m along the hall | L |
| Bridge from hall to main block | u 36 to 58; north side v -0.6 at u 36 to -3.65 at u 58, south side v -10.7 to -14 | roof 8.6 m in the north to 8.4 m in the south, rim 8.93 m, a duct 1.5 m wide at 9.4 m along the north side, a pipe at 9.25 m across the end at the hall, box 10.15 m at u 42 to 50 | L |
| Low roof under that bridge | u 38.6 to 56, v -24 to -13 | 4.3 m | L |

### Main block and north-west wing

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main block roof, over deep eaves | u -35.9 to 35.9, v -35.9 to 35.4 | **11.8 to 12.05 m**, flat | L |
| Plant house on it | u 14.5 to 27, v 7.5 to 14.6 | 16.0 m | L |
| Large ducts | a loop u -16 to 14, v 0 to 13; a second u 6 to 30.7, v 4 to 12 | 14.2 and 16.0 m | L |
| Pipe run across the roof | u -34 to 36, v -1.5 to 0.5 | 13.0 m | L |
| Raised L at the concourse end | u -38.3 to -35.5, v -19.8 to 2.9, and u -45.2 to -38.3, v -19.8 to -13 | 12.6 m | L |
| North-west wing, main roof | u -30.4 to 18.2, v 35.5 to 87, then u -20.3 to 18.2 to v 117.3 | 7.7 m along u -15, 7.15 m at the west edge, 6.6 m at the north end | L |
| Upstand along its north end, and along the narrow part's long sides | v 117.3; u 18.2 from v 86 on; u -20.3 from v 105 on | 8.5 m | L |
| Upper block on the wing | u 1.6 to 18.2, v 42.6 to 86 | 9.75 m, a hollow behind a rim at **11.03 m**, 0.45 m wide | L, FAA film |
| Raised edge along the wing's west side | u -30.4, then u -20.3 from v 87 to 105 | 7.7 m | L |
| Two plant boxes on that | u 6.2 to 9.6, v 48.7 to 59 and 70 to 80 | 12.6 and 11.6 m | L |
| Closed corridor to the boarding bridge at gate 1, along the wing's west side | 1.2 to 2.1 m wide, from v 37 to past the north end | 5.8 m, dipping to 5.4 m at v 90, 6.6 m at v 120 | L, OSM way/1258970892 |

- **The main block's roof is a grid of 7 by 7 square umbrellas,** each 10.27 m wide. The lidar shows slits 0.8 m wide and 0.9 m deep between them in all four edges, and photograph 9 of the cultural report shows such umbrellas from inside.
- Its eaves have a pale fascia about 0.5 m deep, its lowest 0.1 m set back 0.08 m (M, photograph 4), and a dark underside that curves down to the wall (M, 0.1 m). The walls stand 3.4 m in, with a glass band from about 7.3 to 10.3 m (M, 0.3 m); the laser did not see them.
- The wing is clad in blue-grey panel, only a little darker than the concourse's shaded wall, under a white roof. Its north end has one dark glass band, about 2.6 to 5.2 m high ([FAA film](https://www.youtube.com/watch?v=cj-ifgjw68w)).

### Concourse

A long two-storey building with a low gabled roof, bent twice. The ridge runs along the middle.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Neck, ridge climbing toward the main block | u -58 to -38.5, v -18.5 to 3.4 | ridge 8.8 rising to 10.4 m | L |
| First straight, ridge at v -5.5 | u -104 to -58, v -19.3 to 8.2 | ridge **9.4**, eaves 8.3 m | L |
| Slanted middle, turned 30 degrees | from -107.7, -18.6 and -101, 8.4 to -156, 9.9 and -150.5, 37.2 | the same | L |
| Outer straight, ridge at v 22.9 | u -261.7 to -156, v 9.9 to 36.6 | ridge **9.45**, eaves 8.3 m | L |
| Bay on the north side | u -248 to -227.5, out to v 40.6 | 6.6 to 8.3 m | L |
| Bay on the south side | u -241.4 to -214, out to v 7 | 8.0 m | L |
| Bay on the slanted part | u -130 to -112, 3 m out on the north side | 8.0 m | L, OSM |
| Small bay on the north side | u -188 to -180.8, out to v 39.1 | 7.4 m | L |
| Bay on the outer end | u -265 to -261.7, v 10.7 to 18.2 | 7.5 m | L |
| Low block on the outer end | u -265.1 to -261.7, v 25 to 31.7 | 3.5 m, rim 3.93 m | L |
| Raised edges: both ends, and across the roof 0.95 m beyond the outer bend | 0.3 and 0.45 m wide | straight from 8.66 m at the eaves to **10.04 m** over the ridge | L, photograph 10 |
| **12 lamp masts** on the roof's edges | places in the [brief](../briefs/koak-terminal-1.md#lamp-masts) | 21.9 m, the tallest things here | L |
| Narrow plant boxes across the ridge | u -239 to -235; -165.5 to -162.3; -149 to -143, turned 30 degrees; -63 to -60.2, each about 8 to 9 m long | 11.15, 10.9, 10.45 and 10.45 m | L |

- **The outer end is a gable**: plain pale wall above, a band of dark glass, and a pale lower storey. **The glass leans outward at its head, not at its foot**: it stands on the wall at about 4.6 m (M, 0.3 m) and is 1.25 m out at 6.2 m. A dark sloping panel leads from there back to the wall at 7.1 m (L; photograph 10 of the cultural report, and films from inside).
- The same band runs along parts of both sides, with plain wall between. The brief has the stretches.
- The boarding bridges are not to be built. Where one meets the wall, leave plain wall.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| End vault | as white as the wing's roof in the NAIP photos of 2018, 2020, 2022 and 2024 | `#E4E5E3` |
| Three vaults, k 0, 3 and 4 from the south | 2 to 9 L\* paler than the others in the same four years | the roofs' white, a little darkened |
| Both ends of the vaults | the last 4.5 m at the back 1.5 to 5 L\* paler than the middle, R 142 to 150 1.5 to 2.5 (NAIP) | tones along R |
| Strip behind the hall | 1.6 to 3.4 L\* under the vaults, its outer edge 1 to 6 over it (NAIP) | `#C4C3BD`, darkened; the edge `#D0CDC6` |
| Half-moons under the vaults' back edge | `#544D49` in shade (photograph 4, October 2022), the yard under them L\* 5 | shaded concrete wall, not a hole |
| Awning at the north-west end | `#32507B` in shade (photograph 5); blue in the NAIP photos too | `#6F86A6` |
| Vaults from above | `#DDDBD2` (NAIP 2024, overexposed), `#BCBFC4` (2022), `#BCBCB7` (October 2022, sun) | worn pale grey `#C4C3BD`, darker in the valleys |
| Kerb canopy, steel | `#7E726C` in shade | pale warm grey |
| Hall columns | `#969798` | concrete `#B5B1A8` |
| Main block, wing and concourse roofs | `#D1D4DA` to `#D7D8DF` (2022), burnt out in 2024 | white, `#E4E5E3` |
| Concourse walls in sun | `#CACABD`, `#D1CFC2` (August 2026) | warm off-white `#CFCCC0` |
| Main block walls | `#DCDBD1` (August 2026) | the same, a little lighter |
| Wing walls | `#5F696A` (FAA film, tinted), beside the concourse's shaded wall at `#78787C` in the same frame | blue-grey panel `#A1ADB1` |
| Square block's roof | `#D2D0CF` (2022); in four NAIP years 3 to 9 L\* over the vaults, b\* 3 to 11 over the main roof | pale tan, `#CFCCC0` |

- The hall is **greyer than the white roofs round it**. That difference shows in each picture from the air.

### At night

- Rows of long white lamps hang under the vaults, inside and over the pavement (photograph 6 of the [cultural report](https://ceqanet.lci.ca.gov/2021050164), and a photo inside of 7 November 2022). A soft white glow in the glass under the canopy is supported.
- A traveller's film of the kerb before dawn, its file dated 5 October 2024, shows the canopy's underside, the shell and the hall's glass brightly and evenly lit in near white. No night view of the airside was found. Lit concourse windows are inferred.
- **Red lamps**: none proved. The obstacle file has only the old tower's record (06-001878, 155 ft), which is out of date.

### What a controller would notice

1. Everything is below the horizon, by 3.1 to 4.3 degrees. Nothing stands in the way.
2. **The hall's back, not its front.** The tower lies at bearing 317 from it, so its back shows at a slant, with the north-west end: a grey fan of ripples, 8 m high at most, to the left of the wing.
3. The white-roofed wing with its blue-grey walls is nearest, 920 m off, then the white square of the main block with its ducts.
4. The concourse runs away to the right, 230 m long, seen from its north side, with the slanted glass band, and twelve masts over it.
5. **Not seen**: the kerb canopy's front, the glass entrance and the south side of the concourse.

### OpenStreetMap

| Id | Tags | Covers | What to do |
|---|---|---|---|
| way/23476550 | building=transportation, aeroway=terminal | hall, end vault, joining blocks, main block, wing **and** concourse | **hide**; the model must bring all of them |
| way/96845282 | building=transportation | the link to Terminal 2 along the main block's south side, roof 10.4 m in the lidar | keep; end the model against it |
| way/687314201, way/307358539 | building=roof | the long arched canopies over the kerb roads | keep |
| way/23476593 | building=transportation | Terminal 2 | keep |

- Against the lidar the outline is up to 1.5 m too large at the main block and wing, and within 1 m elsewhere.
- The jet_bridge ways are lines, not buildings.
- **No model that exists already is touched.** The hangar is more than 300 m away, and the tower and the run-up enclosure are further.
- Two trailers with a covered walk stand beside the ramp at u 28 to 66, v 30 to 82, 5.4 m high. OSM has them as way/468777903 and way/468777916; both stay.

## North Field: twin vaulted hangars

### Present state

- **Both stand** on the Sentinel-2 picture of 14 December 2026. Best views: the NAIP photo of 20 May 2024, the [FAA film](https://www.youtube.com/watch?v=cj-ifgjw68w) published on 26 August 2021 and [ground photos of 8 October 2017](https://www.airforcebase.net/trips/wander/wander.html).
- The western one, way/244726085, carries the number 8. They stand on the former naval air station, beside its Hangar 9. Their date was not found.
- No plan to demolish or rebuild either was found. The terminal project does not reach them.

### Local frame

- **u** runs at bearing **56.8**, from the runway side to Earhart Road, and **v** along 326.8. Zero is the middle of the vaulted roof along u. Along v the roof's middle lies at **v -0.27**, on both hangars alike; the [brief](../briefs/koak-north-field.md) puts its origin there. Zero height is **0.95 m** elevation; the ground lies within 0.35 m of it.

| Hangar | Origin | From the tower |
|---|---|---|
| **A**, way/244726085 | 37.735336, -122.216666 | 1,820 m at 14.7 |
| **B**, way/244726086 | 37.734112, -122.215657 | 1,715 m at 18.7 |

- `rotation` is 56.8 for both. **The vaults of the two agree within 0.05 m.** Annexes, windows, louvres and the south-east doors differ, so each has a model of its own.

### Roof

The roof is a mirror image of itself about u 0 and v -0.27 (L).

| Part | Plan, u and v | Height |
|---|---|---|
| Four large vaults, arched across u | u 5 to 45 and -45 to -5, v 14.3 to 34.3 and mirrored | springing 10.0 m, crown **15.28 m** at u 25 |
| Two smaller vaults between them | u 15.5 to 34.2 and mirrored, v -14.3 to 14.3 | springing 9.83 m, crown 12.26 m |
| Middle roof, a very low gable | u -15.5 to 15.5 between the vaults, u -5 to 5 out to both fronts | 9.7 m at u 0, 9.4 at u 4, 8.6 at u 14 |
| Hood along each front, over the doors | u -50 to 50, 1.7 m deep: v 33.6 to 35.3 and -34.1 to -35.8 | **Slopes outward:** 10.45 inside, 9.90 outside |

- Each arch is a part of a circle: radius 40.5 m for the large ones, 19.2 m for the small ones. Half the returns lie within 0.03 m of them.
- Large vaults end in upright arched gables on the front and, 3 m higher than the small vaults, on the inside.

### Annexes

| Hangar | Part | Plan, u and v | Height |
|---|---|---|---|
| Both | Lean-to on both sides of the large vaults | 5 m wide, u 45 to 50 and mirrored | 4.95 m at the wall, 4.45 m outside |
| Both | Low roof by the small vault, road side | u 34.2 to 41, v -14 to 14 | 5.5 falling to 5.0 m |
| A | Runway side, whole length | u -50 to -34.2, v -14.3 to 14.3 | folded roof: ridges of 5.6 m at v 6.0 and -6.6, a small one of 4.2 at v -0.3, valleys of 3.8 between them and 4.4 at v 9.3 and -9.9 |
| B | Runway side, taller box | u -45.1 to -34.2, v -5.9 to 14.1 | 7.7 falling to 6.6 m, a little less steeply from u -39.3 on |
| B | Runway side, low part | u -50 to -34.2, v -14.6 to -4.9 | 3.8 to 5.1 m in four planes; 4.56 m, level, in the south-west |
| B | Road side, low roofs | u 34.2 to 42.3, v -14.6 to 14.1 | 5.6 falling to 4.9 m in the middle, 4.1 to 5.1 m beside it |
| B | Road side, booth in the yard | u 47.3 to 50.2, v -9.6 to -6.8 | 3.1 falling to 2.9 m |

- All L. The lean-to is broken by open yards: on A, road side, at v 14.4 to 18.9 and -3.7 to 3.2; on B, road side, from v -6.8 to 19.1 outside u 42.3, and runway side, from v 14.1 to 19.1. Every plane of B's annexes is in the [brief](../briefs/koak-north-field.md), half its returns within 0.03 m.
- The north part of A's low roof on the road side reaches out to u 50, between its two yards.
- Containers and sheds stand along A's runway side, u -57 to -50, v 14 to 36. NAIP shows them change between 2018 and 2024.

### Doors and walls

Both long fronts have doors under the hoods. Measured on the south-east front of A and again on its north-west front, in two photos of 8 October 2017 (M, within 0.4 m):

- Two openings, one centred under each large vault: |u| **5.1 to 44.6** on both fronts. White wall fills the middle and the ends.
- Doors reach from the ground up behind a dark red band, 9.57 to 9.90 m, which is the hood's front.
- Eight sliding leaves to an opening, 4.94 m wide (M). **They stand in steps** of 0.21 m, the outer ones in front, the two middle ones deepest: 0.3, 0.5, 0.75 and 0.95 m behind the walls beside them (L, both hangars).
- **B has one louvre,** in the western arch, about 4.6 m wide and 12.8 to 13.8 m up (M on the film, 0.4 m). Its eastern arch is plain.
- In A's south-east arches a long louvre, 12.1 to 13.1 m up: 6.1 m wide in the eastern arch, 3.6 m in the western one (M): a dark line round a pale field in the photo of 2017, and both darker than their arch in the film of 2021. The north-west arches have none.
- **The north-west front** has the same arches and leaves, all in one pale colour, with a row of small floodlights along the door head, nine over each opening, one every 4.85 m (M). Their heads are pale boxes 0.35 to 0.55 m wide on the red fascia, not hanging lenses (F).
- Walls are ribbed metal sheet, upright ribs 0.305 m apart (M). The lean-tos have small dark windows, 1.0 by 1.25 m, few and far apart, and a dark red band 0.5 m high along the foot of the northern lean-to on the road side and of the north-west front's ends (M); the runway side and the south-east front have none (film of 2021, photo of 2017).
- On B's runway side the northern lean-to has two windows, at v 23.1 and 28.0 (the first M on the film of 2021, 0.5 m; the second F).
- One of the photos of 8 October 2017 shows **hangar B** from the road (its yard and booth fit the lidar of B alone): the same walls, red lines and windows.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Roofs | `#D2D4D9` (2022), burnt out in 2024 | white; B's vault at the east corner has rust spots |
| Walls and arches in sun | `#FAFAFA`, burnt out (2017); `#D5C6A7` (FAA film, warm) | white `#E4E5E3` |
| Red doors in sun | `#A33A43` (2017) | dark red `#8E2F38` |
| Edges of roofs and arches | the same dark red in shade, L\* 18 beside a wall at 49 | the same red: 0.40 m on the arches, 0.33 on the eaves, 0.27 on the annexes (M) |

- **Which doors are red**, south-east front, FAA film: on A the runway-side opening is red and the other pale grey; on B both are red. Each model shows its own.
- **The number:** a white 8, 1.10 by 1.42 m, on a dark red square of 1.83 m, on all four end walls of A's fronts, middle at |u| 47.35 and 7.9 m up (M, 0.1 m, on two photos of 2017). It is a flat panel in the red of the trim.
- **B has such squares too,** on both ends of its south-east front in the film of 2021. Its number is UNCONFIRMED: no picture lets it be read.
- **B's runway-side roofs are greyer** than its other roofs in all four NAIP pictures from 2018 to 2024: 0.75 to 0.93 of the light of the middle roof. A's are not.

### At night

No night view was found. The floodlights over the north-west doors exist; whether they are lit is UNCONFIRMED. The obstacle file has no entry for either hangar.

### What a controller would notice

1. Two white groups of humps beyond the parallel runways, side by side, 1.7 and 1.9 degrees below the horizon.
2. The south corner points at the tower. The runway side, with the long backs of the vaults, and the south-east doors show about equally.
3. The dark red doors are the only strong colour there.
4. Nothing hides them. In the lidar the lines of sight reach the ground at their feet.
5. **Not seen**: the north-west doors and the road side.

### OpenStreetMap

**Hide** way/244726085 and way/244726086. Each covers its hangar and nothing else, but both outlines stop 5 m short on the road side, at u 45, without the lean-to there. B's is also 2 m short on the runway side. No model that exists already is near.

## North Field: Aviation Museum hangar and Solent

### Present state

- **Both stand.** The roof is on the Sentinel-2 picture of 14 December 2026. [A film of 15 March 2026](https://www.youtube.com/watch?v=uwgElOkyo2Q) shows hangar and aircraft from close by.
- **The Solent has not moved since 2019.** The lidar's position fits the March 2026 film within 0.1 m.
- The other aircraft do move: between 2019 and 2024 several changed place. The museum was asking for donations [in January 2026](https://www.youtube.com/watch?v=yL-lvs6kx4M). No closure or demolition plan was found.

### Local frame

- **u** runs along the hangar at bearing **69.9**, toward the road, and **v** along 339.9. Zero height is **2.60 m** elevation.
- Origin: **37.733177, -122.212173**, 1,746 m from the tower at bearing 29.4. It is the middle of the outline, not of the roof.

### Hangar, Building 621

Built in 1939 or 1940 as a school hangar. All L.

| Part | Plan, u and v | Height |
|---|---|---|
| Western half | u -46.5 to 0.5, v -4.5 to 26.6 | see below |
| Eastern half, cut off on the south | u 0.5 to 39.5, v 1.2 to 26.6 | the same curve |
| Raised roof light on the ridge | u -39.8 to -5.6, v 8.85 to 13.15 | low gable, 9.55 m, eaves 8.9 |
| Dormer over the south door | u 10.4 to 29.4, v 1.2 to 5.0 | 7.43 m in front, falling inward to 6.5 |
| Low white east end | u 39.7 to 48.6, v -4.8 to 26.7 | very low gable: 4.6 at u 44.3, 3.75 at both sides |

The main roof is a **bow with swept-out skirts**: round over the middle, then nearly straight and flatter to both eaves.

| v | -4.5 | -0.5 | 1.5 | 3.5 | 5.5 | 7.5 | 10.8 | 13.5 | 15.5 | 17.5 | 19.5 | 21.5 | 23.5 | 26.5 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Height | 3.3 | 4.4 | 4.85 | 5.85 | 6.6 | 7.1 | **7.45** | 7.25 | 6.9 | 6.2 | 5.35 | 4.7 | 4.15 | 3.4 |

- **West gable**: plain ribbed metal in pale grey, following that curve, with a dark thin edge. One round flue stands on the roof at u -44.6, v 7.45, up to 8.7 m (M). Openings in the gable: a window near its south corner, a dark door at v 7 and a wide window beside it (M).
- **South wall of the western half**: a row of dark small-paned windows, 1.25 to 2.90 m up. Three stand side by side at u -45.5 to -40.6 and again at -28.4 to -23.7, with four single ones between (M); the pattern goes on eastward (F).
- The roof light has a band of windows on each side (M). The roof light's roof is the main roof's grey; its ends and the sheets between its windows are weathered blue-green (M). The dormer's front has a row of dark windows and a name board; what is under them stood behind a tent on 15 March 2026.
- The yellow name board on the west gable is a sign. Leave it out.

### Short Solent flying boat

A four-engined, high-winged flying boat, standing on its beaching wheels. Its nose points along bearing **203.4**, toward the tower.

- **Position**: middle of its length at 37.732955, -122.212493, u -34.9, v -13.4 in the hangar's frame. Axis from nose, u -43.8, v -23.3, to tail.
- Published, Solent 3: length **26.72 m**, span **34.38 m**, height 10.45 m ([Aviastar](https://www.aviastar.org/air/england/short_solent.php), [Wikipedia](https://en.wikipedia.org/wiki/Short_Solent)). The lidar gives 34.5 m of span.

Distances run back from the nose, heights are above the ground (L unless marked):

| Part | Along the hull | Height or size |
|---|---|---|
| Nose tip | 0 | 3.1 m |
| Cockpit roof | 3.4 to 4.1 | rises from 4.76 at x 3.4 to 5.37 at x 4.1 |
| Hull top | 7 to 20 | 5.8 falling to 5.4 m |
| Edge of the hull's bottom | 3 to 7 | 1.6 falling to 1.3 m |
| Keel | 3 to 9.5 | 1.0 falling to 0.6 m (M) |
| Wing, at the hull | 6.5 to 13 | top 5.4 m |
| Wing, 12 m out | 9 to 12.5 | top 5.5 m |
| Wing tips, rounded | about 9.5 to 11.5 | 5.3 m |
| Engines, 4.1 and 8.1 m from the axis | front at 6, the outer ones 0.45 farther back | top 6.1 m, propeller hub 5.3 m (M) |
| Tailplane, 6.2 m to each side | 22 to 25.5 | 5.0 m |
| Fin, with a long curved foot | foot from 19, tip at 24.8 | tip **11.0 m** |

- **Hull**: deep and narrow, widest at the edge of its bottom, 3.4 m, narrowing upward to 2.9 m at h 4 (L); the wider returns at h 4 under the wing are the wing's rear edge. It has a sharp keel and a step under the wing. Its top is round.
- Propellers have four blades, about 3.4 m across (M). **No float hangs under either wing:** the films of 15 March 2026 show both wings whole and bare.
- The windscreen is a row of dark panes round the cockpit, with a level bar through the two outer ones on each side (M). Two rows of small dark windows run along each side (M on the port side).
- **Colours** (15 March 2026, sun and light shade): hull and wings white, `#C1D1E1` in open shade; hull bottom blue, `#2C5275`; engine fronts black; blade tips red, white and blue.
- Leave out the airline's name, the arrow and the registration.
- The keel stands about 0.6 m off the ground before the step (M). The published height of 10.45 m over it gives the fin's 11.0. Pale struts with black tyres under the wing roots are enough (F).

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Hangar roof | `#D9DAD4` (2024), `#B8BEC5` (2022) | grey metal, `#B9BDBF` |
| East end's roof | `#CFD2D7` (2022) | white |
| West gable | `#C8C8C8` (March 2026) | pale grey |

### At night

No night view was found. Leave it dark.

### What a controller would notice

1. **Little.** Sheds at 1,645 to 1,700 m stand in front of it. In the lidar the lines of sight pass 6 to 7 m over the ground at the Solent.
2. Of the Solent only the upper 5 m of the fin and the western wing are above that line. Hull and engines are hidden.
3. **In the app the sheds are drawn about 3 m high** and hide only what is under 1 to 2 m, so the Solent and the south wall stand in plain view of the cab.
4. Of the hangar the west gable shows almost whole, and the top 2 m of the roof with the roof light. The east end is hidden.
5. The Solent stands nose-on to the tower.

### OpenStreetMap

- way/96757032 (building=yes) covers the hangar only, within about 1 m. **Hide it.**
- way/1293222528 is the museum's ground, not a building. It stays.
- **The Solent is not mapped**, so there is nothing to hide. Nor are the other aircraft, which the scenery then lacks.

## Planned works and demolition

| What | When | Source |
|---|---|---|
| Ticketing hall of Terminal 1 (M101), component D-3 | "after construction of replacement facilities"; stage 6, **2030**, in the plan of 2024 | [Final EIR](https://www.iflyoak.com/wp-content/uploads/2024/10/241017_FEIR_OAK-Terminal-Development.pdf), chapter 2 |
| Modernisation of Terminals 1 and 2 | stage 5, 2028 to 2030, in the same plan | the same |
| New terminal north of Terminal 1 | no start announced; the federal review comes first | [airport guide](https://www.sanfranciscoairports.net/oakland/airport-guide), checked 14 November 2026 |
| Restrooms in both terminals, indoors | to spring 2027 | [committee minutes](https://www.iflyoak.com/wp-content/uploads/2026/09/Draft-Minutes_5.18.26.pdf), 18 May 2026 |
| **Oakland Maintenance Center hangar** | bids for clearing hazardous material received on **18 May 2026**; demolition "multi-year" | the same minutes |
| Twin hangars, museum, Solent | nothing found | |

- The years 2028 to 2030 are the plan's own and have probably slipped, since nothing had started by November 2026.
- The maintenance hangar still stood on 14 December 2026 (Sentinel-2).

## Silhouette check

Longitude and latitude, height above sea level, focal length and image size in pixels, picture centre as the optical centre. "Lean" is how far an upright line tips to the right in the picture.

| Photo | Camera | Height | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower**: [25 October 2021](https://commons.wikimedia.org/wiki/File:Oakland_Interrnational_Airport_in_California,_Oct_2021.jpg) | 37.71573, -122.21014 | 13 m | bearing 291.5, 2.4 down | 4589, 2048 x 1536 | 2.4 |
| **Hangar**: photograph 6, [Appendix H](https://www.iflyoak.com/wp-content/uploads/2024/10/Appendix-H_Cultural-Resouces-Inventory-and-Evaluation.pdf), 5 February 2018 | 37.71837, -122.21147 | 4.7 m | bearing 104.9, 13.0 up | 564, 706 x 472 | 0.5 |
| **Enclosure, and all three**: [22 August 2022](https://commons.wikimedia.org/wiki/File:Oakland-International-Airport-Aerial.jpg), 3840-pixel copy | 37.7172, -122.2657 | 1,248 m | bearing 94.9, 14.2 down | 3310, 3840 x 2560 | 1.5 |
| **Terminal 1, airfield side**: [film of 11 August 2026](https://www.youtube.com/watch?v=8WWYWP9Dcg8), 515 s in | 37.703203, -122.216834 | 6.7 m | bearing 22.8, 1.3 up | 4681, 3840 x 2160 | 0.1 |
| **Terminal 1, back of the vaults**: photograph 4, [cultural report](https://ceqanet.lci.ca.gov/2021050164), October 2022 | 37.712614, -122.214692 | 12.8 m | bearing 24.1, 4.0 down | 564, 794 x 595 | 0.0 |
| **Terminal 1, kerb**: photograph 1, the same report | 37.713909, -122.213689 | 4.3 m | bearing 230.7, 6.0 up | 552, 794 x 595 | -0.8 |
| **Twin hangars, A**: [8 October 2017](https://www.airforcebase.net/trips/wander/Oakland_NAS_CA_20171008_14.jpg) | 37.734464, -122.214813 | 3.0 m | bearing 301.7, 4.1 down | 1571, 1200 x 800 | -0.3 |
| **Museum and Solent**: [film of 15 March 2026](https://www.youtube.com/watch?v=uwgElOkyo2Q), 20 s in | 37.732735, -122.212660 | 4.5 m | bearing 20.1, 1.4 up | 1552, 1920 x 1080 | -3.9 |

- **Tower**: the focal length comes from the photo's own data (79 mm equivalent) and the height was assumed, so distance is not known on its own. It does not affect the outline. The lowest 15 m of the tower are hidden behind the cargo building.
- **Hangar**: use this photo for the trusses. Lidar lines laid over it follow the top chords, posts and diagonals of the nearest three planes.
- **Terminal 1**: the August 2026 film for the concourse and the main block, photograph 4 for the vaults. In the kerb photo the north end of the hall fits 10 pixels less well than the crowns, so trust it for the row of crowns only.
- **Twin hangars**: the picture was cut, so its centre is not the true one, and the far back vaults fall about 12 pixels off. Use it for the south-east front. No recent ground photo was found; the FAA film of 2021 shows the pair from the south-west, too small to solve.
- **Solent**: the film shows nose, propellers, one wing tip, the fin and the hangar's west gable at once.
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
| Date of the museum hangar | 1939 (museum), 1940 (Wikipedia), about 1941 (Port, 2001) | 1939, and it changes nothing |
| Height of the Solent | 10.45 m published, 11.0 m to the fin tip in the lidar | lidar, since it stands on wheels |
| Old tower on Terminal 1 | the obstacle file still lists it; the lidar and all recent views lack it | gone |
| When the ticketing hall goes | 2030 in the plan of 2024; no start in any source found by 27 December 2026 | open; build it |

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
| Terminal 1: how far the hall's glass front stands back under the shell | columns at R 147.8, glass at R 152 |
| Terminal 1: walls of the main block under the eaves, on the sides no photo shows | 3.4 m in, pale, with one band of dark glass |
| Terminal 1: openings of the wing's long sides | blue-grey panel with the few dark openings of the brief |
| Terminal 1: south side of the concourse, seen in no close photo | mirror the north side |
| Terminal 1: night look from outside | white glow under the kerb canopy and in the concourse's glass band |
| Twin hangars: B's north-west front, and the number on B's badges | as A's north-west front; no number |
| Twin hangars: door colours after 2021 | as in the FAA film |
| Twin hangars: lamps at night | a weak cool light over the north-west doors, all else dark |
| Museum: south door, north wall and east end | dark sliding door under the dormer; plain ribbed wall |
| Solent: width of the hull, floats and window rows | 3.4 m at the edge of its bottom; as in the film |
| Newest close view of the twin hangars is the NAIP photo of May 2024 | build them; check the next NAIP photo |
| The terrain height the app draws at every building | compare with the ground elevations above |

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
| [NAIP, 20 May 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/37122/m_3712223_nw_10_060_20240520.tif) and [18 May 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/37122/m_3712223_nw_10_060_20220518.tif) | Terminal 1 and North Field from above, roof colours | 2024 and 2022 |
| Copernicus Sentinel-2, scene S2B_10SEG_20261214 | **newest view**: all buildings still stand | 14 December 2026 |
| [Passenger's film, take-off from runway 30](https://www.youtube.com/watch?v=8WWYWP9Dcg8) | **Terminal 1 from the airfield** | 11 August 2026 |
| [FAA, From the Flight Deck: Oakland](https://www.youtube.com/watch?v=cj-ifgjw68w) | Terminal 1 from the air at 245 s, twin hangars from the taxiway at 14 and 172 s; some views in it are drawn by Google Earth | published 26 August 2021 |
| [Cultural resources report](https://ceqanet.lci.ca.gov/2021050164) | **Terminal 1 up close**, history, parts M101 to M103 | survey of October 2022 |
| [Drive along the kerb](https://www.youtube.com/watch?v=O9b444D3LxU) | front of the ticketing hall, 338 to 368 s in | published 26 February 2017 |
| [Committee minutes](https://www.iflyoak.com/wp-content/uploads/2026/09/Draft-Minutes_5.18.26.pdf) | maintenance hangar bids, works in the terminals | 18 May 2026 |
| [Oakland airport guide](https://www.sanfranciscoairports.net/oakland/airport-guide) | no construction start (search extract) | 14 November 2026 |
| [Scott Murdock's page](https://www.airforcebase.net/trips/wander/wander.html) | **twin hangars from the ground**, three photos | 8 October 2017 |
| [Museum open day film](https://www.youtube.com/watch?v=uwgElOkyo2Q) | **Solent and museum hangar** | 15 March 2026 |
| [Museum history](https://www.oaklandaviationmuseum.org/oam-mission-and-history) | hangar built 1939 (search extract) | |
| [Port agenda](https://www.portofoakland.com/wp-content/uploads/pdfs/2001_agenda.pdf) | museum hangar "circa 1941" (search extract) | 9 January 2001 |
| [Aviastar](https://www.aviastar.org/air/england/short_solent.php) and [Wikipedia](https://en.wikipedia.org/wiki/Short_Solent) | Solent's published size (search extracts) | |

## Tower cab

The inside of the cab, as far as it is known. Issue TC3D-719 (Build the KOAK cab from DN's model); what is built is in the [brief](../briefs/koak-cab.md).

**No photo of the real cab was measured.** Everything here describes DN's model of it. **D** is measured on his file, **W** is worked out from it and from the tower's measured sizes above.

### Sources of this chapter

| Source | What it is |
|---|---|
| DN's Oakland cab, `oak-atct-full.glb` | A plain glTF copy of his flight simulator package of May 2024 with its pictures at full size, 70,558,424 bytes, SHA-256 `e216c25080cb32593280e80a5ce331992ebe455b8292e29f0278705c2671dd83`. Kept outside the repo; used and changed with his permission. Public credit: "Tower cab by DN" |
| The older tower mod, [leftos/tc3d-mod-koak-tower](https://github.com/leftos/tc3d-mod-koak-tower) | The same model without its pictures: 1,085,758 triangles |
| `scripts/scenery/koak/tower.py` | Our tower's glass, posts and ceiling |
| `src-tauri/resources/runways.csv` | Runway ends, for what the eye sees |

### State of the file

- **Every triangle is wound the wrong way round** (D). The side it shows is the back paint. With the winding turned, writing reads right and the room is not mirrored.
- 1,085,862 triangles in 922 meshes with a material each; 796 pictures, all used. Without exact doubles 570,450 are left, and 232,934 can be seen from inside the room (D).
- Its axis stands at x 4.33, z 2.345 of its own coordinates, its carpet at y 13.74.

| Where the triangles are | Stored |
|---|---|
| 36 ceiling lamps | 317,540 |
| 7 equal chairs | 287,546 |
| Desks along the windows with all on them | 114,160 |
| 3 equal office monitors | 97,977 |
| One flight data keyboard | 97,112 |
| All else | 171,527 |

### Levels and shape

Heights above the tower's ground with the carpet at 66.74 m, the published 66.7 m within 0.04.

| Part | DN's | Our tower's |
|---|---|---|
| Lowest stair tread | 65.52 m | |
| Carpet | 66.74 | 66.7, published |
| Desk top | 67.12 | |
| Window sill | 67.75, half width 4.26 to 4.35 | 67.55, half width 4.4 |
| Window head | 69.64, half width 4.81 to 4.90 | 70.05, half width 5.3 |
| Ceiling | 70.24 | 70.50 at the edge of the dark slab |
| Lean of the glass | 16.0 to 16.6 degrees | 19.8 |

- **His window band is 1.89 m high, ours 2.50** (D, L). His sill stands 0.20 m too high and his head 0.41 m too low for the measured tower.
- Twelve sides, posts every 30 degrees within 0.7. Half widths differ by up to 0.09 m round the room, so it is slightly oval (D).
- **Which way it faces is not known.** 19.2 degrees is the pick of the [record of choices](../../plans/canvases/tc3d-716-tower-cab/README.md); twelve turns fit the posts, and DN has not confirmed one.

### What stands in it

With the turn of 19.2. Bearings from the axis.

| Bearing | What |
|---|---|
| 340 to 205, along the windows | Desks with six work places: 4 radar monitors of the deep kind, 1 flat one, 3 information monitors, 1 planning and 1 clearance screen, 6 voice panels, 2 wind displays, 5 clocks, speakers, a strip printer |
| 198 to 262 | Kitchen: fridge, coffee machine, microwave, sink |
| 262 to 320 | Stair down, with parapets and a rail |
| Middle, within 1.5 m of the axis | Supervisor's desk: flat radar monitor, 2 office monitors, airfield lights screen, voice panel, phone, panels for runway lights, landing systems and a generator |
| 5, 38, 64, 94, 126, 184 at the windows, 309 at the middle desk | 7 chairs |

### What the controller sees

From the eye at 68.5 m on the axis (W):

- DN's sill hides the ground out to 385 m, one at our glass foot to 317 m, the one of the brief to 323 m.
- Without DN's posts and sill nothing in the room rises above 4.8 degrees below the horizon. The coffee machine is the highest, then microwave and clearance screen at 7.0 and 7.1, then the radar monitors at 8.3 to 8.7.
- Terminal 1 lies 3.1 to 4.0 degrees down, the enclosure 4.5, the thresholds of all runways 1.7 to 3.6: all clear.

### Pictures

- Two carry a stock agency: the screw head (97) shows 123RF's watermark, the mesh (98) has Colourbox in its name.
- Internal or personal: the installation drawing of the radar equipment (401), the duty board with a name (403), typed papers and notes in the scraps 407 to 410, the information screen of August 2019 with working notes (383).
- **From other airports:** the voice panel's lines are Los Angeles's (405), the planning screen too (278), the clearance screen shows Sacramento's broadcast (418), the lights screen (386), the runway 35L of the landing-system panels (411). Only 383 and the scrap 221 are Oakland's own.
- Makers' names stand on the radar monitors, the information and office monitors, the lights screen, a voice panel, the wind displays, the landing-system panels and the emergency radio.

### Open points of the cab

| Point | Build meanwhile |
|---|---|
| Turn of the room | 19.2 |
| Real furniture, colours and carpet | As DN's |
| Which screen shows what at which work place | As DN's, redrawn for Oakland |
| Real blinds | None |
