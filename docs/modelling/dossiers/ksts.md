# KSTS modelling dossier

Charles M. Schulz-Sonoma County Airport, Santa Rosa, as it stands: the control tower (1962), the terminal (enlarged 2022), the Vine Jet hangar beside the terminal, and the Butler Hangar (1943, new roof 2025). Issue TC3D-547 (Model KSTS scenery: control tower and key buildings).

## Read this first

- **The hangar beside the terminal is OSM way 611738441, not 611738450.** The survey gave the second id to the hangar with the "Vine Jet" name. That name stands on 611738441, 81 m from the tower. 611738450 is the Sonoma Jet Center's hangar, 161 m away.
- **The tower stands about 4 m below the published field elevation**: 35.15 m against 39.2 m. A height set above the field elevation is 4 m too much above the tower's ground.
- **The cab floor has been surveyed**, at 175.2 ft above sea level. That fits the photos within 0.1 m.
- **The Butler Hangar's roof is blue.** The aerial photo of May 2024 and every older one show it cream. The new sheets went on in 2025.
- **The glass entrance pavilion is newer than the laser scan.** It is measured in photos only, and OSM leaves it out.
- **The terminal has two dark gabled halls at right angles**, on a low block of white flat roofs. The controller looks down on all of it.
- **A canopy along the terminal's airfield side is due to be built from January 2027.** It does not stand yet.

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **N** is read in a NAIP aerial photo, **M** is measured in a photo whose camera was solved, **F** is estimated from a photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_NorthernCA_1_B22](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_NorthernCA_1_B22/ept.json), flown here on **20 and 21 October 2022** by its own time stamps, about 21 returns a square metre. Flat roofs repeat within 0.05 m and edges are good to about 0.15 m.
- **What the lidar cannot show**: the entrance pavilion, the link canopy at the terminal's north-west corner and the Butler Hangar's new sheets. All came later.
- **Elevations** are in the lidar's own datum, NAVD88 by 3DEP practice.
- **NAIP**, public domain, 0.6 m pixels: [22 May 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/38122/m_3812226_se_10_060_20240522.tif) and [21 May 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/38122/m_3812226_se_10_060_20220521.tif). Used for the pavilion's plan and as a check. White roofs are burnt out in 2024.
- **OSM** outlines were read in data of 25 December 2026, and versions and tags again on 26 December.
- The airport's layout plan drawings were not used for any size. The cab floor comes from the report's text.

### How the photos were measured

| Photo | Used for | Misfit |
|---|---|---|
| ZFA [photo 1](https://www.zfa.com/wp-content/uploads/2025/02/So-Co-Airport-1.jpg) and [photo 2](https://www.zfa.com/wp-content/uploads/2025/02/So-Co-Airport-2.jpg), at dusk, undated, pavilion finished | cab, whips, north faces of the tower, pavilion, east wing | solved together; mostly under 1 pixel, about 0.05 m at the tower |
| [Landing film, 2 December 2026](https://www.youtube.com/watch?v=G9m2eQTnwG0), at 208 s and 222 s | tower from the west and south, both halls, Vine Jet front | 2 to 3 pixels, about 0.2 m |
| [Butler Hangar from a drone, 15 December 2025](https://www.pressdemocrat.com/wp-content/uploads/2025/12/TPD-L-MADMADWORLD-121325-CC001.jpg) | trusses, present state | 5 to 15 pixels, up to 0.25 m, but 0.7 m on one short piece of the near arch |
| [Butler Hangar from the east, March 2011](https://commons.wikimedia.org/wiki/File:Mad1.jpg) | trusses; the steel is the same today | 2 pixels, about 0.1 m |

- The sill, the glass head and the upper window rows come out alike from the dusk pair and from the 2026 film, within 0.1 m.
- The cameras are under "Silhouette check".

## Control tower

### Present state

- Newest views: the film of 2 December 2026 from the airfield, and [ABC7](https://www.youtube.com/watch?v=cBC8wsM92HI) of 30 April 2026 from the road. Both agree with the lidar.
- In use since 1962 ([123ATC](https://123atc.com/facility/STS)). The FAA runs it.
- Relocation is only an idea. See "Planned works".

### Local frame

- **u** runs along bearing **67.6**, toward the road, and **v** along 337.6, toward the terminal. Zero is the shaft's axis. Zero height is the ground at the tower, **35.15 m** elevation.
- The four faces look along 67.6 (road), 157.6 (car park), 247.6 (airfield) and 337.6 (terminal). The terminal has the same direction and uses this frame too.

### Tower dimensions

Everything is square. "Half width" is from the axis to the middle of a side.

| Part | Height | Half width | Basis |
|---|---|---|---|
| Whips on the roof, four tallest, tips | 25.8 to **27.4 m** | | M |
| Twin red lamps on a pole, north corner | 23.95 to 24.2 m | at u 3.8, v 3.8 | M |
| Beacon in the middle of the roof, top | 23.25 m | about 0.28: 0.37 and 0.56 m across in two photos | L, M |
| Roof rail, top | 22.85 m | 3.75 | M |
| Roof rim, top of the blue band | **21.95 m** | 3.95 | L, M |
| Roof deck inside the rim | 21.65 m | | L |
| Glass head, foot of the blue band | **21.2 m** | 3.7 | M |
| Glass sill | **19.3 m** | 3.13 | M |
| Wall under the glass | 17.35 to 19.3 m | 3.05 to 3.1 | L, M |
| **Cab floor** | **18.25 m** (53.40 m elevation) | | P |
| Catwalk rail, top | 18.35 m | 4.4 | M |
| Catwalk deck, top of the lower blue band | **17.35 m** | 4.5 | L, M |
| Lower blue band | 17.12 to 17.35 m, not from 16.9: four solved frames show it 0.21 to 0.25 m high | 4.47, and 4.62 over the bay | M |
| Shaft, straight all the way down | 0 to 17.12 m | **4.32** beside the bay and 4.47 on it | L |

- The glass leans out by about 16 degrees and the blue band above goes on in the same slope.
- **Three panes to a side**, with posts 1.25 m either side of the middle and at the corners.
- **A flat bay on each face**, 4.1 m wide and 0.15 m proud, holds the windows. The strips beside it are ribbed metal.

### Windows and fittings on the shaft

| Part | Where | Basis |
|---|---|---|
| Four rows of windows on each face | tops at **15.85, 12.45, 9.2 and 5.85 m**, each 1.2 m high, from 1.8 m left to 1.8 m right of the middle | M |
| Each window | four lights, with a cross-bar low down and a thin hood over the top | F |
| Caged ladder | terminal face, u 2.9 to 3.7, cage out to v 5.35 between two photos, up to the catwalk; cage top 18.6 m | M |
| Second ladder, catwalk to roof | road face, v 0.36 to 0.84, top 23.3 m | M |
| Duct box | road face, v 2.65 to 3.30, 16.25 to 16.80 m | M |
| Round fan beside it, lower down | road face, 0.65 m across, centre v 3.65 at 15.7 m | M |
| Cabinet on the roof | u 2.7 to 3.2, v 3.0 to 3.7, top 22.8 m | L, M |
| Louvre, 0.5 m | airfield face, v 2.73 to 3.25, 16.2 to 16.75 m | M |
| Louvre in the cab wall | terminal face, u -0.6 to -1.05, 17.9 to 18.2 m | M |
| Canopy over the door | car park face, u -3.0 to 2.5, out to v -6.1, 3.3 m high | L |
| Canopy over the second door | road face, v -1.05 to 2.1, about 1.4 m deep and 2.85 m high; the 4 m seen earlier is the cooler beside it | L, M |

- The lowest rows show only on the car park face and in a [walk round the terminal of 6 July 2025](https://www.youtube.com/watch?v=mhd3l5s0zXQ). On the airfield face trees hide the two lowest.
- Window air conditioners stick out of several windows, and the top airfield window has a dark louvre in its south light. They differ between photos.

### Whips

| Place, u and v | Tip | Basis |
|---|---|---|
| 3.8, -3.55 (east corner) | 27.4 m | M |
| -3.6, 3.8 (west corner) | 27.4 m | M |
| 1.35, 3.8 | 26.1 m | M |
| 3.8, 1.4 | 25.8 m | M |
| 3.8, 0.4 | 24.4 m | M |
| 0.05, 3.8 and -1.2, 3.8 | 23.7 m | M |

- More stand on the south-west half of the roof, among them two masts with small round heads. The dusk pair does not show their feet. Four are placed from the film of December 2026: 0.8, -3.75 to 26.0 m; -2.8, -3.75 to 25.6; -3.8, 1.2 to 23.6; -3.8, -1.3 to 23.7 (M).

### What the published heights mean

| Source | Figure | What it is |
|---|---|---|
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), record 06-001958, accuracy 1A | 88 ft above ground, 201 ft above sea level: 26.8 and 61.3 m | the tips of the whips |
| [Airport layout plan report, 2023](https://sonomacountyairport.org/wp-content/uploads/STS-ALP-REPORT-FULL-DOCUMENT.pdf), chapter 5 | cab floor **175.2 ft** above sea level, from a survey of 2018 | 53.40 m, 18.25 m above the tower's ground |
| The same | eye **180.2 ft**, the floor and 5 ft | 54.92 m |
| The same, a sight-line drawing | eye 180.5 ft | 0.1 m more; not used |
| 123ATC | about 88 ft | repeats the obstacle file |

### Eye height

**Use 19.75 m above the tower's ground, 54.9 m elevation.** The source is a survey, so it is good to about 0.1 m if its datum is the lidar's.

- It lies 0.45 m above the sill and 1.45 m below the glass head.
- **For the manifest: `heightAboveGround` 19.73 m, and `height` 16.3 m**, since the app draws the ground 0.44 m higher than it is with terrain flattening on. The app adds that to its own field elevation, 128 ft or 39.01 m.
- **The ground the app draws at the tower's axis** lies at 35.59 m with terrain flattening on. With it off it is at 35.32 m as drawn from the cab, and at 35.13 m seen from 200 m above.
- Put the eye on the shaft's axis.

### Position

| Point | Value | Basis |
|---|---|---|
| Shaft axis at ground level: use this as the origin | **38.509885, -122.805465** | L, good to 0.15 m |
| `rotation` | 67.6 | L, OSM; within 0.5 |
| Ground | 35.05 to 35.2 m, level within 0.1 m all round | L |
| Terrain model at the axis, [USGS point service](https://epqs.nationalmap.gov/v1/docs) | 35.30 m | dated March 2024 |

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/531505320 | building=yes, man_made=tower, tower:type=aircraft_control, building:levels=7 | the shaft only | centre 1.6 m to the north-west; 9.2 by 9.5 m drawn, 8.7 m real |

- **Hide** it. Nothing else is inside it. Seven levels is not what stands: there are four window rows and the cab.

### Materials and colours

In the film of 7 June 2026 the sun is low behind the camera, and white paint reads a little yellow.

| Part | 7 June 2026, sun | 2 December 2026, shade | Build with (F) |
|---|---|---|---|
| Shaft, white paint on ribbed metal | `#F6F2DF` | `#8C9398` | white `#D3D4D2`; `#E4E5E3` came out too light in the app at KSJC |
| Flat window bays | `#F8F2DE` | | the same white, smooth |
| Blue bands | `#8294A1` | `#37445F` | greyed blue `#7F90AB` |
| Cab wall | `#FCF8E9` | `#B4B5BA` | the shaft's white |
| Cab glass | `#121720` | `#36393E` | clear glass, dark |
| Posts between the panes | | | white, from the dusk photos |
| Ladders and rails | | | galvanised grey |

- The dusk photos show the blue far stronger, with a violet cast over everything. Do not take a colour from them.
- The white is worn: faint streaks under the sills and round the ribs.

### At night

- The obstacle file lists the tower as lit red (code R).
- **Twin red lamps** on the pole at the north corner are lit in the dusk photos. A [photo of September 2017](https://commons.wikimedia.org/wiki/File:2017-09-11_STS_tower.jpg) shows a red lamp on the south corner. Steady or flashing: UNCONFIRMED.
- **The airport beacon** stands on the tower ([master plan of 2012](https://sonomacountyairport.org/wp-content/uploads/Mater-Plan-2012.pdf)). The drum in the middle of the roof is taken to be it (I). No source shows it lit.
- In the dusk photos the cab and the shaft's windows are dark.

### What a controller would notice

1. The blue band over the outward-leaning glass, and the white square shaft with its stacked windows.
2. The crown of whips, rail and beacon, which breaks the outline against the sky.
3. From inside, only the catwalk rail is near. Its top is 1.4 m below the eye and 1.3 m outside the sill.

## Terminal

### Present state

- The new halls opened on 16 November 2022 ([local paper](https://markwest.org/wp-content/uploads/2023/01/Lark-Oct-Nov-Dec-2022.pdf)). The lidar was flown four weeks earlier, with the halls complete outside.
- Newest views: the film of 2 December 2026 shows the whole airfield side, ABC7 of 30 April 2026 the road side.
- **The tent beside it still stands** ("Gates 5-8", a fabric hall): it is in the film of 2 December 2026. It is not part of the owner's list.

### Frame

- **It uses the tower's frame**: u along 67.6, v along 337.6, zero on the tower's axis, zero height 35.15 m elevation.
- Origin for the model: u -26, v 36, which is **38.510095, -122.805898**, 44 m from the tower at bearing 302. `rotation` is 67.6.
- The ground is level within 0.15 m on the airfield side and in the courtyard. The kerb on the road side lies 0.4 to 0.5 m lower.

### Halls

All L unless marked. Both roofs slope at 1 to 3.

| Part | Plan, u and v | Height |
|---|---|---|
| **South hall**, roof | u -66.9 to -23.4, v 10.5 to 27.5 | eaves 6.65, ridge along v 18.98 at **9.4 m** |
| **North hall**, roof | u -60.6 to -38.8, v 31.2 to 59.2 | eaves 7.0 m |
| Skylight along its ridge | u -50.9 to -48.3, v 31.2 to 59.1 | from 10.3 m at the edges to **10.85 m** |
| Skylight bars | every 2.25 m along v, 12 panels | M |
| Louvred window in the north hall's tower-side gable | u -50.0 to -48.3 | 5.56 m to the roof's edge, brown level louvres, M |
| Box against its south gable, gone by July 2025: do not build it | u -51.2 to -47.8, v 29.3 to 31 | 9.75 m |
| Roof seams | about 0.45 m apart | F |

### Low roofs

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main block, white flat roof | u -66.9 to -23.9, v 27.5 to 63.6 | 5.05 to 5.2, parapet 5.65 m | L |
| Notch in its south-west corner | u -66.9 to -65, v 27.5 to 31 | 3.95 m | L |
| Upstand along its east edge | u -24.2 to -23.5, v 31 to 63 | 6.4 m | L |
| Two plant boxes on it | u -33.7 to -24, v 40.5 to 43.4 and 51 to 53.3 | 8.27 m | L |
| Ticket hall, south slope | u -23.4 to -2.1, v 30.6 to 51 | falls from 5.55 at the south to 3.88 m | L |
| Ticket hall, north part | the same u, v 51.5 to 63.5 | 5.0 to 5.15 m; step of 1.4 m at v 51.5 | L |
| East wing | u -2.1 to 14.05, v 9.0 to 52.2 | 3.95 at the edges, 4.08 at u 4.5, rim 4.1 m | L |
| Its lower west eave | u -4.2 to -2.1, v 10 to 29 | 3.35 to 3.85 m | L |
| Its north end | u -0.4 to 7.4, v 52.2 to 58.4 | 4.2 to 4.35 m | L |
| Lean-to roof on the courtyard | u -23 to -2.5, v 27.1 to 30.3 | 3.2 to 3.42 m | L |
| Lean-to roof on the north side | u -21.7 to -1.8, v 63.6 to 66.3 | 3.05 m | L |
| **Gate canopy**, airfield side | u -71.5 to -66.9, v 26.3 to 63.4 | 3.5 outside, 3.85 m at the wall | L |
| Link canopy to the tent | u about -71.5 to -66, v 63.5 to 71 | 3.1 m | M, N |

- **Plant on the east wing**, u, v and top (L): 2.5 to 7, 13 to 17.5, 5.95 m; 6 to 8.5, 22 to 27.5, 5.2 m; 12 to 14, 24.5 to 27.5, 5.45 m; 0 to 5, 40.5 to 42.5, 5.25 m; 1 to 3, 43 to 46, 5.4 m; 5.5 to 7.5, 45.5 to 48.5, 5.4 m.

### Airfield side

From the film of 2 December 2026 (M).

| Part | Where |
|---|---|
| **South hall's west gable**, glazed bay | v 15.6 to 22.1, from the ground up to the roof |
| Clear glass in it | v 17.5 to 20.2, with posts at 17.5, 17.9, 18.9, 19.8 and 20.2 |
| Brown slats beside the glass | v 15.6 to 17.5 and 20.2 to 22.1, above 3.8 m |
| Solid band | 3.45 to 3.8 m |
| Doors and glass under it | up to 3.1 m |
| Rest of the gable | ribbed metal, one level joint at about 3.8 m |
| **South hall's south wall**, windows under the eave | 5.4 to 6.2 m over the whole length; brown level louvres before the glass; the courtyard side has none |
| Hung canopy on that wall | u -65.8 to -23.3, top 3.75 m, 0.25 m thick, about 2 m deep, on slanting rods |
| Wall under it | dark recess 2.7 to 3.55 m, then a plain wall with doors |
| **North hall's side windows**, west side | 5.7 to 6.7 m, v 32.1 to 58.7 |
| **Main block's front** under the gate canopy | dark glass from 1.1 to 3.3 m over a solid foot, posts every 4.5 m |
| Solid band over the canopy | 4.05 to 5.6 m |

- The south hall's east gable, on the courtyard, has the same bay: glass to the roof, slats beside it, doors below ([Mead & Hunt, 2023](https://meadhunt.com/wp-content/uploads/6sonoma.jpg)).

### Entrance pavilion and road side

From the dusk pair (M). NAIP of 2024 has the roof within 0.7 m of this.

| Part | Plan, u and v | Height |
|---|---|---|
| Pavilion roof | u 12.5 to 19.2, v 27.0 to 41.45 | top **5.55 m** at the road, 5.05 m at the back; a gutter stands out about 0.1 m behind its back edge |
| Its edge | | 0.4 m deep |
| Glass box, road front | u 18.4, v 27.9 to 40.75 | 0.4 to 4.85 m |
| Cross-bars in the front | | 0.97 and 3.84 m |
| Posts in the front, v | 28.05, 28.4, 29.3, 29.55, 30.65, 31.75, 32.0, 33.1, 34.1, 34.4, 35.5, 36.55, 36.9, 38.0, 39.05, 39.35, 40.2, 40.5 | |
| Glass box, side with the doors | v 40.75, u 14.65 to 18.4, posts at 17.35, 16.45 and 15.5 | up to about 4.6 m |
| Door canopy | u 14.55 to 18.2, v 40.6 to 43.05 | 3.1 to 3.33 m, two posts, u 18.0, v 42.5 and u 14.84, v 42.52 |
| Concrete foot | under the glass | from the pavement, -0.05 to -0.2, to 0.4 m |
| Six round lamps under the eave | u 19.2; v 29.3, 31.05, 33.4, 35.7, 38.2 and 40.0 | |
| East wing's glass wall, north of the door | u 13.6, v 42.0 to 50.9; bays start at 43.4, 45.95 and 48.5 | 1.0 m cross-bar, 3.0 m cross-bar, head 3.9 m |
| Beam ends under the eave | v 44.2, 46.6, 49.0 and 51.45 | 3.3 to 3.65 m |
| East wing's wall, south of the pavilion | u 13.4, v 9 to 28, plain | under the eave |
| Walled bench shelter | wall u 18.05, v 12.2 to 18.8 | wall 2.45, roof 2.85 to 3.0 m |

- A concrete ramp with steel rails runs along the front to the doors. The two bronze heads on a stone base are Peanuts figures: leave them out, with the airline signs and the round airport sign.

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/28612111 | aeroway=terminal, building=yes, no height | halls, main block, ticket hall and east wing | 1.4 m to the north-west as a whole; without the pavilion and the gate canopy |
| way/1020704460 | building=shelter, amenity=shelter | the white shelter in the courtyard, 5.9 by 11.5 m, 3.55 m high (L) | 1.8 m to the west |
| way/755796731 | aeroway=terminal, name "Gates 5-8" | the tent and its links | touches the terminal's outline |
| way/1020703316 | building=yes | the low building north of the east wing | |

- **Hide** way/28612111. The model must bring the pavilion and the gate canopy.
- **Keep** the other three. The shelter is 20 m from the cab, so look at it in the app.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Ribbed wall panels | `#CDC3A6` sun, June 2026; `#616166` shade, December 2026 | warm grey `#A79F8E` |
| Hall roofs | `#95959A` between dark seams, and `#2D323C` at a flat angle, December 2026 | dark grey metal `#848584`, as calibrated in the app |
| Slats | `#60432B` and `#71462C` sun, June 2026 | rust brown `#6B4630` |
| Main block's front | `#595E62` shade, December 2026 | the wall colour, smooth |
| South wall | `#D6CDBB` sun, December 2026 | pale beige `#B3AB9C`, as calibrated in the app |
| Gate canopy | `#C8CBC8`, ribbed, December 2026 | pale grey metal |
| Flat roofs | burnt out in NAIP 2024 | white `#EBEBE8` |
| Skylight | green-white in NAIP 2024 | pale green-grey glass |
| Pavilion's concrete foot | `#AF9F8F`, dusk | concrete |
| Pavilion's roof edge | the walls' brown-grey, dark top line, dusk | `#A79F8E`, top `#5F656C` |

### At night

- From the dusk photos: the pavilion glows from inside, pale and slightly green through its glass, and is the brightest thing on the road side.
- The six lamps under its eave and two under the door canopy are warm white. Wall lamps light the plain wall south of it.
- The glass wall of the east wing is dark. No night view of the airfield side was found.

### What a controller would notice

1. It is directly below: the south hall's nearest corner is 26 m off, and its ridge there lies 22 degrees under the horizon. **Every roof is seen from above.**
2. Two dark gabled roofs at right angles on a field of white, with the pale skylight line on the north one.
3. The plant on the white roofs, and the shelter in the courtyard.
4. The glazed gable faces the airfield, away from the cab. It matters for a camera on the apron.

## Vine Jet hangar, beside the terminal

### Present state

- Standing, with its name on the front, in the film of 2 December 2026, doors open. The [film of 7 June 2026](https://www.youtube.com/watch?v=G4t1X10SkmU) shows it with the doors shut.
- **Which hangar the owner meant**: the survey described "Vine Jet", a cream gabled hangar beside the terminal, from a photo of 2017. The lettering in that photo and the solved camera of 2026 both put it at way 611738441. Its place and size in the survey belong to another hangar.

### Local frame

- **u** runs from the apron front to the back at bearing **89.6**, and **v** along 359.6, toward the terminal's road. Zero height is the apron in front, **34.97 m** elevation.
- Origin: **38.509428, -122.804742**, 81 m from the tower at bearing 129. `rotation` is 89.6. The nearest corner is 49 m from the tower.

### Dimensions

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Hall, walls | u -22.6 to 23.5, v -23.7 to 22.9 | eaves **10.4 m** | L |
| Roof, slope 1 to 6 | ridge along v -0.4 | **14.25 m** | L |
| Rows of solar panels, south slope | v about -20.5, -17, -13, -10.5, -7.5 and -4 | 0.3 m above the roof; 1.5 to 1.65 m wide (L) | L, N |
| Door opening, front | v **-21.7 to 14.9** | head **8.55 m** | M |
| Six door leaves | each 6.1 m wide; faces at u -21.75, -21.33, -20.90, -20.45, -19.98 and -19.5 from the north, 0.44 m apart | | L, M |
| North wing | u 2 to 22.3, v 22.9 to 50.3 | roof falls from 7.3 to 3.95 m | L |
| Its west part | u -5.5 to 2, v 22.9 to 30 | the same slope | L |
| Recess under the west part | u -5.3 to 2.3, v 27.4 to 29.4, open to the north and the west | upper storey's foot 2.95 m | L, M |
| South wing | u -4.3 to 23, v -31.2 to -23.7 | roof falls from 5.2 to 3.9 m | L |
| Shed at the north-west corner | u -32.3 to -25, v 14.9 to 22, gabled | ridge 4.37 m, eaves 3.4 m; a flat link 2.57 m high joins it to the front | L, M |
| Ten skylights, both slopes | u -10.9, 4.7 and 19.5 at 17 m from the ridge, u -2.3 and 12.4 at 5.4 m; 0.9 by 2.6 m | flush | N |

- **High windows**: small ones, each under a flat awning at 9.35 m that is 3.25 m wide and stands out about 1.2 m. On the north wall at u -12.3, -6, 0.5, 7 and 13.3; the south wall alike; on the back wall at v -16.5, -9.5, 8.5 and 16.5 (L; the windows F).
- **North wing**: a deep ribbed grey band over a glass shopfront at its north end, with an overhang. The upper storey of its west part stands out over a glazed ground floor with a door, partly behind a bush. A bakery is in it. It was added in 2017 ([layout plan report](https://sonomacountyairport.org/wp-content/uploads/STS-ALP-REPORT-FULL-DOCUMENT.pdf)).

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/611738441 | building=yes, no height | hall, both wings | 1.5 m to the west |

- **Hide** it. The shed is not mapped, and it is small.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Front and doors, ribbed metal, ribs 0.31 m apart | `#F1EACB` and `#F2EBCB` in low sun, 7 June 2026, where the tower's white reads `#F2EDDA`; `#AEB0AF` at noon, 6 July 2025 | pale cream `#CBC7B9` |
| North wall | greyer than the front, 6 July 2025 | the same cream |
| Roof | white in NAIP 2024 and Sentinel-2 | white metal `#E4E5E3` |
| North wing's band | mid grey, 6 July 2025 | `#7F858A` |
| Inside, through open doors | almost black, December 2026 | doors shut |

- The shed has the hall's ribs on its gable, and lines 0.31 m apart on its roof (walk of July 2025, 252 and 266 s).
- Build it with the doors shut. The name and the emblem on the gable are a company's: leave them out.
- No night view was found.

### What a controller would notice

1. Its roof fills the view to the south-east, from 49 to 110 m off, white, with the ridge only 4 degrees under the horizon.
2. The gable and doors face the apron and show at a slant. The north wing with its falling roof is nearest.

## Butler Hangar

### Present state

- **Re-roofed in 2025**, with the steel frame kept ([museum](https://pacificcoastairmuseum.org/exhibits/), [Press Democrat, 16 December 2025](https://www.pressdemocrat.com/2025/12/16/how-santa-rosa-became-the-site-of-a-legendary-movie-stunt/)). The museum's photos show the bare frame, then blue sheets going on.
- Newest ground views: 15 December 2025, and a [sketcher's photos](https://corvidsketcher.com/2026/01/03/its-a-mad-mad-mad-mad-aircraft-hangar/) of December 2025.
- **Still blue in 2026**: Sentinel-2 shows a blue block there on 22 December 2026, and a white one on 30 June 2024.
- **Both ends are open.** There are no doors and no end walls, and one looks straight through.

### Local frame

- **u** runs along the ridge at bearing **89.25**, and **v** along 359.25. Zero is the middle. Zero height is the floor, **36.14 m** elevation.
- Origin: **38.507820, -122.801939**, 383 m from the tower at bearing 127. `rotation` is 89.25.

### Shell

- Length u **-25.2 to 25.2** (L). Width at the ground **40.1 m**, v -20.05 to 20.05 (L). Top **9.95 m** (L).
- The curve is the same on both sides within 0.1 m and does not change along the length. It is flat on top and turns down sharply at the sides:

| v | 0 | 3 | 5 | 7 | 9 | 11 | 13 | 15 | 16 |
|---|---|---|---|---|---|---|---|---|---|
| Height | 9.96 | 9.84 | 9.64 | 9.35 | 8.93 | 8.41 | 7.79 | 7.05 | 6.6 |

| v | 17 | 17.5 | 18 | 18.5 | 19 | 19.25 | 19.5 | 19.75 | 20.05 |
|---|---|---|---|---|---|---|---|---|---|
| Height | 5.95 | 5.55 | 5.05 | 4.45 | 3.7 | 3.2 | 2.65 | 2.0 | 0 |

- These heights are of the **old** sheets. The new ones lie on the same frame, and the drone photo fits the old curve within 0.25 m, except at the north foot of the east end.
- The new sheets are deep ribs that run over the arch, **0.41 m apart** (M, drone photo, over 48 m of the south side). A narrow pale blue cap follows the ridge, and a blue strip about 0.35 m deep closes the edge at both ends (F).

### Trusses

- **Nine arched trusses, 6.125 m apart**, at u -24.5 to 24.5. The end ones stand 0.8 m inside the shell's edge: the lidar's returns from under both edges lie there (L). Nine lower chords can be counted in a [photo of the east end](https://www.pressdemocrat.com/wp-content/uploads/2025/12/TPD-L-MADMADWORLD-121325-CC003.jpg), and the [interior photo](https://corvidsketcher.com/wp-content/uploads/2025/12/img_5584.jpg) fits this spacing best (M).
- The upper chord follows the shell just under it. The lower chord is a chain of straight pieces between these points, the same on both sides (M, two photos that agree within 0.7 m along v and 0.2 m in height):

| v | 19.7 | 18.5 | 16.8 | 14.8 | 12.2 | 9.6 | 6.95 | 4.25 | 1.5 | 0 |
|---|---|---|---|---|---|---|---|---|---|---|
| Height | 0 | 1.33 | 3.33 | 4.78 | 5.72 | 6.58 | 7.47 | 8.09 | 8.65 | meets the ridge at 9.5 |

- **The clear bends are at 16.8 and 14.8.** From there to the middle the chord is nearly straight.
- **A plate joins the bars at each lower point,** about 0.60 m along the chord and 0.28 m high, on the chord's outer side, seen as a dark knot in every photo (M). They are built at the points from 1.5 to 18.5, on both sides of every truss.
- From each lower point one upright and two slanting bars go up to the upper chord. Bars are 0.06 to 0.09 m thick and the lower chords 0.09 to 0.10 m deep (M, CC001 and CC003).
- Straight beams run the length of the hall on the trusses, about 1.5 m apart (M), with a double one at the ridge. Slanting tubes brace the trusses along the hall.
- **The cameras of the drone photo and of the 2011 photo** are in the [brief](../briefs/ksts-hangars.md#stills), solved with the points of both end trusses. The drone, held within 8 m of the position its photo carries, fits the trusses at both ends within 6 pixels, 0.1 m.

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/493526818 | aeroway=hangar, building=hangar, name "Butler Hangar", no height | the hangar only | 1.8 m to the west; 1.5 m too short |

- **Hide** it. The museum aircraft and the containers beside it are not mapped as buildings and are left out by the owner's ruling.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Shell outside | `#5987BB` clear sun from above, 2025; `#1D436B` dull light, 15 December 2025 | mid blue `#6A97CC`: in the app L\* 55, C\* 31 on the sunny flank, as in the photo |
| Shell inside | `#A3A79D`, December 2025 | pale grey, almost white `#C3C5C6` |
| Trusses | `#A0A59B` lit, `#53626F` in shade | painted grey `#A9ADAF` |
| Floor | `#918E89` outside it | grey concrete |

- The blue is an accent. Match it on the screen as the art direction says, against the photos in sun.
- At night: no source shows it lit. Two lamp boxes stand on the lower chord of each end truss, 4.5 to 5.6 m either side of the ridge (M).

### What a controller would notice

1. A blue curved back over the hangar rows, 383 m off. Its top is 1.4 degrees under the horizon.
2. The west end faces the cab at a slant, so trusses and the far inner side show in it. A closed shell would look wrong at once. Daylight through both ends is seen along the hall only, not from the cab.
3. Rows of hangars stand in front: the lower part is probably hidden (I).

## Planned works

| Work | State and date | Source |
|---|---|---|
| Airline apron, phases 1 and 2 | done; two new parking positions finished in November 2026 | [Construction Equipment Guide, 22 December 2026](https://www.constructionequipmentguide.com/granite-construction-reachers-third-phase-of-sonoma-county-airport-project/73056) |
| **Phase 3 with a walkway canopy at the terminal** | board vote expected in December 2026, start in **January 2027**, done about **September 2027**. Whether the vote was taken was not found | the same |
| Larger terminal, new road loop | study only, no date or money | [Press Democrat, 21 August 2026](https://www.pressdemocrat.com/2026/08/21/sonoma-county-airport-noise-reduction-expansion-construction-airlines/) |
| New fire station | design contract approved on 15 September 2026 | [Press Democrat](https://www.pressdemocrat.com/2026/09/15/sonoma-county-airport-construction-noise-growth/) |
| Moving the control tower | three sites named in the layout plan of 2023, a site study in "5-10 years" | [report](https://sonomacountyairport.org/wp-content/uploads/STS-ALP-REPORT-FULL-DOCUMENT.pdf) |

No planned demolition of any of the four buildings was found.

## Silhouette check

Longitude and latitude, elevation, focal length and image size in pixels. The picture centre is the optical centre unless a shift is given. "Lean" is how far an upright line tips to the right in the picture.

| Photo | Camera | Elevation | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower, south and west faces; Vine Jet front; south hall**: [film](https://www.youtube.com/watch?v=G9m2eQTnwG0) at 208 s | 38.508627, -122.807455 | 39.1 m | bearing 54.9, 0.1 down | 2905, 1920 x 1080 | 1.0 |
| **Terminal, airfield side; tower**: the same at 222 s | 38.509517, -122.807939 | 39.9 m | bearing 64.7, 0.6 down | 2859, 1920 x 1080 | -0.2 |
| **Tower's cab, pavilion**: ZFA [photo 1](https://www.zfa.com/wp-content/uploads/2025/02/So-Co-Airport-1.jpg) | 38.510490, -122.805301 | 35.8 m | bearing 213.3, level | 1638, 1920 x 1000; centre shifted 56 right, 297 down | -0.2 |
| **Pavilion, close**: ZFA [photo 2](https://www.zfa.com/wp-content/uploads/2025/02/So-Co-Airport-2.jpg) | 38.510467, -122.805438 | 36.1 m | bearing 196.7, 0.3 up | 1905, 1920 x 1000; centre shifted 72 right, 225 down | -0.1 |

- The tables' sizes were drawn over the photos above with these cameras. Tower, halls, pavilion and Vine Jet lie on their edges to the eye.
- **Check points, 208 s**: shaft corner at the catwalk deck 814, 353; roof rim 713, 292 and 812, 292; south hall's ridge 103, 422 and its eave 246, 474; Vine Jet's ridge 1614, 416 and its north eave 1346, 461.
- **Check points, 222 s**: south hall's ridge 1604, 416; north hall's eave 1345, 469 and 835, 471; roof rim 1661, 271 and 1773, 270; catwalk deck 1655, 334 and 1779, 334.
- **Check points, ZFA 1**: north corner of the roof rim 348, 201; of the sill 353, 288; of the deck 341, 326; pavilion roof's corners 914, 473 and 347, 554.
- **Check points, drone**: top of the east arch 2200, 1254; its edge at 1100, 1600 and 3200, 1515; far end of the ridge 1350, 1197.
- **The drone photo is the weak one.** Its solved place is 33 m from the position it carries, since distance and focal length trade off. The far arch fits within 5 pixels, but the north foot of the near arch stands 1.2 m further out in the photo than in the model. The reason was not found. Use the photo of 2011 for the shape and this one for the look.

## Where sources disagree

| Point | Sources | Which wins |
|---|---|---|
| Hangar beside the terminal | survey: way 611738450, 160 m off; photos: "Vine Jet" on way 611738441 | the photos |
| Butler Hangar's roof | cream in NAIP 2024, blue in photos of 2025 and in Sentinel-2 of 2026 | blue |
| Tower's levels | OSM 7; photos four window rows and the cab | the photos |
| Tower's height | 88 ft (obstacle file) | right for the whips; the roof rim is at 21.95 m |
| Eye level | 180.2 ft in the text, 180.5 ft on a drawing of the same report | the text |
| Terminal's outline | OSM without the pavilion | photos and NAIP 2024 |
| Tent beside the terminal | survey: not confirmed | it stands, 2 December 2026 |

## UNCONFIRMED

| Open point | Build meanwhile |
|---|---|
| Tower: red lamps steady or flashing, and the south corner's lamp today | two steady red pairs, north and south corners |
| Tower: beacon lit, its colour and turn | an unlit faded red drum, 0.85 m across, from 22.4 to 23.25 m |
| Tower: lowest window rows on the airfield face, behind trees | the same rows as on the other faces |
| Terminal: north walls of the main block and the ticket hall, seen in no photo | plain wall panels |
| Terminal: north hall's east windows from outside | windows as on the west side |
| Terminal: airfield side at night | a soft warm glow in the glazed gable and under the gate canopy |
| Vine Jet: back wall and south wing, seen in no photo | cream ribbed metal, high windows as on the north wall |
| Vine Jet and Butler Hangar at night | unlit |
| Butler Hangar: rib depth | 0.08 m deep, as a normal map; the spacing is measured |
| Butler Hangar: one short piece of the near arch, up to 0.7 m further out in the drone photo than in the lidar | the lidar's curve, the same on both sides |
| Butler Hangar: sheets over the last metre above the floor | down to the floor |

## Sonoma Jet Center hangar, not in the set

It was measured before the mix-up with way 611738450 came to light. It is kept here in case the owner wants it. All L.

- Frame: u along bearing 88.9, zero at 38.508570, -122.804697, 161 m from the tower at bearing 155. Ground 35.09 m elevation.
- Hall: u -12.75 to 13, v -19.2 to 19.2, ridge along v 0 at 11.95 m, eaves 11.45 m, almost flat.
- Front with the doors: u -14.6 to -12.75, v -23.4 to 23.4, 8.3 m high.
- Lean-to at the back: u 13 to 17.9, v -19 to 18.9, from 5.0 down to 3.2 m. Two low annexes stand on the south side.

## References

Links only. The photos are under their owners' rights and are not committed.

| Link | Shows | Date |
|---|---|---|
| [USGS lidar CA_NorthernCA_1_B22](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_NorthernCA_1_B22/ept.json) | all four buildings | 20 and 21 October 2022 |
| NAIP aerial photos of [2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/38122/m_3812226_se_10_060_20240522.tif) and [2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/38122/m_3812226_se_10_060_20220521.tif) | roofs, the pavilion's plan | 22 May 2024 and 21 May 2022 |
| [Landing film](https://www.youtube.com/watch?v=G9m2eQTnwG0) | **newest view: tower, terminal's airfield side, Vine Jet**, from 200 s on | 2 December 2026, by its title |
| [Departure film](https://www.youtube.com/watch?v=G4t1X10SkmU) | **the same in low sun, best for colours**, 84 to 164 s | 7 June 2026, by its title card |
| [Walk round the terminal](https://www.youtube.com/watch?v=mhd3l5s0zXQ) | road side, foot of the tower, Vine Jet's north side | 6 July 2025, by its title card |
| [ABC7](https://www.youtube.com/watch?v=cBC8wsM92HI) | tower and pavilion from the road, Vine Jet from the hills | 30 April 2026 |
| [ZFA](https://www.zfa.com/work/sonoma-county-airport-terminal-expansion/) | **tower's cab and pavilion**, dusk; halls inside | undated |
| [Mead & Hunt](https://meadhunt.com/project/schulz-sonoma/) | road side, courtyard gable | undated |
| [FAA "From the Flight Deck"](https://www.youtube.com/watch?v=Dtv8kjU8SZo) | tower's airfield and car park faces with the beacon, at 333 s | published 14 January 2020 |
| [Tower from the apron](https://commons.wikimedia.org/wiki/File:2017-09-11_STS_tower.jpg) | tower, Vine Jet's name | 11 September 2017 |
| [Layout plan report](https://sonomacountyairport.org/wp-content/uploads/STS-ALP-REPORT-FULL-DOCUMENT.pdf) | cab floor and eye, north wing of 2017, tower sites | 2023 |
| [Master plan](https://sonomacountyairport.org/wp-content/uploads/Mater-Plan-2012.pdf) | beacon on the tower | January 2012 |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) | tower's tip height and lighting code | file of 22 December 2026 |
| [AirNav KSTS](https://www.airnav.com/airport/KSTS) | field elevation | read 26 December 2026 |
| [Press Democrat](https://www.pressdemocrat.com/2025/12/16/how-santa-rosa-became-the-site-of-a-legendary-movie-stunt/) | **Butler Hangar from the air, from the ground and inside** | photos of 15 December 2025 |
| Museum's roof photos: [from the air](https://pacificcoastairmuseum.org/wp-content/uploads/2026/01/bh-8.jpg), [new sheets](https://pacificcoastairmuseum.org/wp-content/uploads/2026/01/bh-5.jpg), [bare frame](https://pacificcoastairmuseum.org/wp-content/uploads/2026/01/bh-2-rotated.jpg) | the new roof and the frame | 2025 |
| [Corvid Sketcher](https://corvidsketcher.com/2026/01/03/its-a-mad-mad-mad-mad-aircraft-hangar/) | Butler Hangar inside | December 2025 |
| [Butler Hangar, 2011](https://commons.wikimedia.org/wiki/File:Mad1.jpg) | trusses square on | March 2011 |
| [Construction Equipment Guide](https://www.constructionequipmentguide.com/granite-construction-reachers-third-phase-of-sonoma-county-airport-project/73056) | apron phases, canopy dates | 22 December 2026 |
| Copernicus Sentinel-2, scenes S2C_10SEH_20261222 and S2B_10SEH_20240630 | colour of the Butler Hangar's roof, 10 m pixels | 22 December 2026 and 30 June 2024 |
