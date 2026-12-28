# KMRY modelling dossier

Monterey Regional as it stands in December 2026: the control tower, the old terminal, the new terminal as an unfinished shell, Del Monte Aviation (terminal and hangar) and four hangars on the north side. Issue TC3D-546 (Model KMRY scenery: control tower and key buildings).

## Read this first

- **The tower's shaft is square, and its corners are glass.** Each side has a flat salmon panel between two cream piers. The cab is an eight-sided box, set 0.85 m toward the runway from the middle of the shaft.
- **The tower stands 12 m below the field elevation.** With terrain flattening on, the app draws its ground lower still, so the manifest's camera height is **-7.4 m**, not 18.
- **The old terminal is no longer tan and terracotta.** It is now pale grey, with navy bands and a dark check-in hall. The survey describes a photo of 2015.
- **The new terminal is two shapes**: a long black box, 152 m, along the apron, and behind it a white block with a raised roof round a courtyard. It is good to 2 to 4 m only. Everything else here is good to about 0.3 m.
- **Of the four north hangars only one has a curved roof.** One is a flat-roofed storage building with offices, one a tall flat-roofed hangar, one a plain gable.
- **Company names stand on Del Monte's hangar and on the gabled north hangar.** Leave them off.

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **N** is read in a NAIP aerial photo, **M** is measured in a photo whose camera was solved, **F** is estimated from a photo, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_FEMA_Z4_B1_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_FEMA_Z4_B1_2018/ept.json), flown on **19 March 2018** by its own time stamps, about 5 returns a square metre. No newer public survey was found. The four older buildings show the same shape in photos of 2025 and 2026; the new terminal is not in it.
- **Edges** in the lidar are good to about 0.2 m, levels to 0.05 m. Elevations are in its own datum, NAVD88 by 3DEP practice.
- **Aerial photos**: the federal NAIP program, public domain, 0.6 m pixels, [29 May 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/36121/m_3612126_nw_10_060_20240529.tif) and [19 May 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/36121/m_3612126_nw_10_060_20220519.tif). Roofs lean in both, so no position is read off a roof there.
- **OSM** ids and outlines were read on 27 December 2026 (UTC).
- **No size here comes from construction drawings.** Drawings exist: HOK's design set for the new terminal, named in the airport's board papers. Its numbers were not looked up.
- **Frames**: **u** runs along the bearing given, **v** 90 degrees to its left. Heights in the tables are above the zero named for that building.

### How the photos were measured

| Photo | Used for | Misfit |
|---|---|---|
| [Tower from the north](https://www.montereycountynow.com/blogs/news_blog/monterey-regional-airport-control-tower-will-operate-with-reduced-hours-to-protect-faa-employees-during/article_e325194e-8681-11ea-bd33-37d0241f9f53.html), article of 24 April 2020 | every tower height and the cab | 1 to 7 pixels, 0.05 to 0.3 m; levels agree with the lidar within 0.1 m |
| [Take-off film](https://www.youtube.com/watch?v=O7v8XcAoEcA), published 24 July 2025 | tower, Del Monte, old terminal's ramp side | 1 to 10 pixels, 0.1 to 0.3 m; a few far corners up to 30 |
| [Traveller's film](https://www.youtube.com/watch?v=6P3Y5bU3xIE), published 24 December 2025 | old terminal's ramp side | 2 to 10 pixels, 0.05 to 0.2 m |
| [KSBW news](https://www.youtube.com/watch?v=-V3JTU3ly0w), 9 November 2025 | old terminal's street front | 2 pixels, 0.05 m |
| [Planespotting film of 22 December 2026](https://www.youtube.com/watch?v=Af8sle6zjBg) | storage building, flat-roofed hangar | 3 pixels, 0.3 m |
| [Planespotting film](https://www.youtube.com/watch?v=hEM-JEChLWI), published 22 August 2026 | curved and gabled hangar | 3 to 16 pixels, 0.3 to 1 m |
| Ten drone photos from the airport's [gallery](https://www.montereyairport.com/gallery) and [board papers](https://montereyairport.specialdistrict.org/files/af90d60b3/20261112+Packet.pdf), August to November 2026 | new terminal | 1 to 8 pixels; see its chapter |

A film's date is the day it was published, unless its title gives another. The cameras are under "Silhouette check".

## Control tower

### Present state

- In use, opened in 1962 ([123ATC](https://123atc.com/facility/MRY); the airport's ordinance for building it is of 7 June 1961, in the [board papers](https://montereyairport.specialdistrict.org/files/af90d60b3/20261112+Packet.pdf)).
- **Newest views**: the take-off film (July 2025) and a [landing film](https://www.youtube.com/watch?v=dCzVI7-sPpQ) of 2 October 2025. Shape, vents and glass are those of the 2020 photo, and roof rail, glass and piers measure within 0.45 m of it.
- No plan to replace it was found. "ATC Control Tower" stands as an open point in the board's goals of November 2026, without details.

### Local frame

- **u** along bearing **112.6**, the long side of the base building, and **v** along 22.6, toward the runway. Zero is the middle of the shaft. Zero height is the car park, **66.2 m** elevation. The bearing is good to 1 degree.

### Tower dimensions

| Part | Height | Plan | Basis |
|---|---|---|---|
| Tallest whips, three of them | 26.9 m, good to 0.3 | u -0.95, -1.0, -3.85 | M |
| Next two whips | 26.8 and 26.5 m | u 3.85, -3.3 | M |
| Fifteen shorter whips | 22.3 to 25.4 m | places in the [brief](../briefs/kmry-tower.md#roof) | M |
| Red lamp on a post, on the north rim | middle 22.5 m | u -0.65, v 4.55 | M |
| Rotating beacon, red housing | 22.1 m | u 0.3 | M |
| Round dish on a frame, at the east corner | middle 21.5 m | u 4.6 | M |
| Rail round the roof, top | **21.45 m** | | L, M |
| Roof slab | **20.2 m** | half width 4.1 | L, M |
| Head of the glass, foot of the grey roof edge | 19.65 m | half width 3.85 | M |
| **Foot of the glass** | **17.50 m** | half width 3.30 | M |
| Rail of the corner decks, top; middle bar | 17.25; 16.7 m | | L, M |
| Tops of the piers | 17.25 m | | M |
| **Corner decks, top of the shaft** | **16.15 m** | half width 5.13 | L 16.1, M 16.2 |
| Foot of the corner glass and of the panels | 2.8 m | | M |

- **Cab plan**: eight sides, centred on u 0, v **0.85** (L). At the head the four long sides are 4.2 m and the four short ones 2.4 m; at the foot 3.75 and 1.95 m. Long sides have two panes, short sides one. The glass leans out by 15 degrees (M).
- **Shaft**: 10.25 m square (L, M). On each side two piers stand 0.2 m proud of the wall, u 2.1 to 2.6 and -2.0 to -2.55 (M), and rise 1.1 m above the deck.
- **Corners**: glass wraps each corner, three panes to a face, bars 0.8 m apart, with white upright bars. Dark bands mark the floors at 15.6 to 16.15, 12.75 to 13.4, 9.45 to 10.05 and 6.1 to 6.75 m (M).
- **Salmon panels** have joints at the same levels and three upright ones at u 1.3, 0.05 and -1.2. A dark vent stands at u -1.0, 12.0 m, and a small one at 1.7, 12.3 m (north side, M).
- **A lattice mast** for aerials leans on the west corner, u -4.6 to -6.5, up to 6 m (M).
- A drain pipe with collars runs up the north side's west pier (F).

### Base building

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| East block | u 5.13 to 17.65, v -7.8 to 2.25 | 3.4 m | L |
| West block | u -10.6 to -5.1, v -5.3 to 4.7 | 3.25 m | L |
| Lower roof on the south side | u -2.5 to 1, v -7.3 to -5.4 | 2.6 m | L |

- One storey, salmon walls, thin pale roof edge, a band of windows on the east block's north side (F). The ground falls away steeply to the north, 15 to 20 m from the shaft.

### What the published heights mean

| Source | Figure | What it is |
|---|---|---|
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), record 06-025888, checked 2013, code 1A | 92 ft above ground, 28.0 m | the tips of the whips: 26.9 m in the photo |
| The same | 301 ft above sea level, 91.7 m | 1.4 m under the tallest tip, 93.1 m. It implies a ground of 63.7 m, which is the slope, not the car park (I) |
| 123ATC | about 92 ft | the same figure |

### Eye height

**Use 18.1 m above the tower's ground, 84.3 m elevation**, good to about 0.5 m.

- No source gives the cab floor. With the floor level with the corner decks (16.15 m) and the FAA's 1.52 m, an eye would be 0.1 m above the foot of the glass, which is too low to look down on the ramp.
- 18.1 m puts it 0.6 m above the foot of the glass and 1.55 m under its head, so the floor would be at 16.6 m (I).
- **For the manifest: -7.4 m.** The app draws the ground at 52.83 m there with terrain flattening on, and adds the figure to its field elevation, 257 ft or 78.33 m. The published one is 256.6 ft ([AirNav](https://www.airnav.com/airport/KMRY)).
- **Measure the app's own ground first**: the model stands on what the app draws at the axis, 52.83 m with terrain flattening on and 66.72 m with it off. The federal terrain model gives 66.34 m there ([USGS point service](https://epqs.nationalmap.gov/v1/docs)).
- Put the eye on the cab's middle, not the shaft's.

### Position

| Point | Value | Basis |
|---|---|---|
| Middle of the shaft: use this as the origin | **36.587459, -121.853128** | L, good to 0.2 m |
| Middle of the cab, for the camera | 36.587466, -121.853124 | L |
| `rotation` | 112.6 | L |

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/151707945 | building=yes, name=Flight Control Tower | base building and shaft in one | within 1.5 m, turned by 2 degrees |

**Hide** it. Nothing else is inside.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Panels and base walls | `#B98A75`, dull sky, 2025; `#866A67`, shade, 2020 | salmon `#B98A75` |
| Piers | `#B4A099`, 2025; `#AAABAD`, shade, 2020 | cream `#D0C3B2` |
| Corner glass | `#3A4C5A`, shade, 2020 | dark blue-grey, thin white bars |
| Cab glass | `#2A3641`, shade, 2020 | clear glass by the look guide |
| Roof edge | `#495661`, shade, 2020 | mid grey `#6B737A` |
| Cab roof | white in both NAIP photos | `#EBEBE8` |
| East block's roof | `#DDD3BB`, NAIP 2024 | pale tan |

### At night

- The obstacle file lists it as lit red (code R). The photo shows **one** red lamp, on the post at 22.5 m.
- The beacon on the roof turns at night. A dawn photo of [14 November 2015](https://commons.wikimedia.org/wiki/File:Sunrise_over_MRY_(22996551122).jpg) shows it lit and the floors behind the corner glass lit too. Its colours, white and green at a civil airport, are I.

### What a controller would notice

1. From inside, eight corner posts and four posts in the middle of the long sides, and nothing close below: the corner decks lie 2 m under the eye.
2. The whips and the dish stand above the roof, out of sight.

## Old terminal

### Present state

- **Standing and in use** on 21 December 2026 ([KSBW](https://www.youtube.com/watch?v=MOz1z9bCKFY)). The dark hall wall with the airport's name shows in it.
- **Repainted**: tan with terracotta bands in 2015 and tan still in [October 2021](https://www.youtube.com/watch?v=R-C7d3IS87U), pale grey with navy in July 2025.
- It loses the airlines when the new terminal opens. See "Planned works".

### Local frame

- **u** along **112.6**, **v** along 22.6, toward the ramp. Zero is a point in the check-in hall, **36.587321, -121.850323**, 251 m from the cab at bearing 94. Zero height is the street front, **55.3 m** elevation. The ramp lies at 55.0 to 56.0 m, rising to the east.

### Roofs

All L, checked by M. Good to 0.3 m in plan.

| Part | Plan, u and v | Roof | Top of the edge |
|---|---|---|---|
| Check-in hall | u -7.9 to 13.75, v -18.75 to 4.55 | 9.4 m | **9.7 m** |
| Restaurant wing | u -48.5 to -29.2, v -7.8 to 5.6 | 8.15 m | |
| Low wing beside the hall | u -29.2 to -7.9, v -10.2 to 5.55 | 6.9 m | |
| West wing | u -57.6 to -41.3, v -14.75 to -6.1 | 7.45 m | |
| Main block | u 20.4 to 40.3, v -25.3 to 5.35 | **10.15 m** | |
| Main block, south-east | u 40.3 to 49, v -25.3 to -11.8 | 10.05 m | |
| Main block, north-east | u 40.3 to 50.5, v -11.8 to 1.6 | 9.35 m | |
| Link between hall and main block | u 13.75 to 20.4, v -17.25 to 2.8 | 8.65 m | |
| Roof deck over the gates | u -10 to 16.5, v 5 to 20.4 | 3.4 m | 3.6 m |
| Gates, west part | u -40.1 to -10, v 5.6 to 20.85 | 3.7 m | 3.95 m |
| Gates, far west | u -69.2 to -40, v -9.5 to 8.9, and to v 14 from u -50 | 3.45 m | |
| Street canopy, west | u -41.4 to -10, v -16.9 to -10 | 3.35 m | |
| Street canopy, east | u 19 to 49, v -33.5 to -25.3 | 5.1 m | |
| Ramp roof, east | u 16.5 to 46.9, v 5.3 to 13.1; u 46.9 to 58.4, v 1.6 to 6.3 | 5.05 m | 5.5 m |
| **Parking on the roof** | u 50 to 83, v -31.8 to 1.4 | 5.3 m | wall 5.9 m |

- **Beside the hall,** u -9.6 to -7.9, v -15.3 to -9.4, a closed block with a rim at 8.05 m round a roof at 7.7 to 7.8 m stands on the street canopy's roof (L, N).
- Roof plant: long white ducts on the restaurant wing, u -38.5 to -30.7, top 9.8 m (M); a box at u 41.8 to 44.7, v about -5, top 11.3 m (L, M); boxes at u 14 to 20, v -25 to -20, top 10.5 m (L).

### Ramp side

All M, looking from the ramp; u falls to the right.

| Part | Where | Height |
|---|---|---|
| Navy coping, then a grey panel band | along the whole ramp front | coping 0.35 m deep, panels down to 2.45 m |
| Small ramp roof's coping | u 16.5 to 20, level with the east ramp roof's (M, L) | 5.5 m |
| Panel joints | every **1.88 m** | |
| Glass of the gates | set back 0.8 m | 0.65 to 2.4 m on the deck part; about 0 to 1.95 m further west |
| Navy piers, 0.8 m wide | u 14.2, 8.8, 3.55, -1.73, -6.85, -10.2, -15.65, -21.4, -27.2 (east edges) | ground to the band |
| Double door | u 14.2 to 16.7 | 0.1 to 2.4 m |
| Glass screen on the deck | v 17.2, u -8 to 15.9; posts every 1.9 to 2.0 m | top **5.45 m** |
| Glass screen, west | **v 8.6**, u -30.0 to -9.7, at the back of its roof (L, M); posts every 1.95 m | top **5.66 m** |
| Hall wall, plain navy, one joint at 7.5 m, four small lamps at 7.25 m | u -7.9 to 13.75 | to 9.7 m |
| Airport's name on it, white letters | u -2.4 to 8.1 | 8.35 to 8.9 m |
| Main block's window band | groups of three panes: u 39.1 to 33.4, 33.1 to 27.4, 27.2 to 21.5 | 6.4 to 8.2 m |
| Main block's dark roof edge | stands 0.75 m out from the wall | 9.75 to 10.15 m |
| Louvres, four | u 45.0 to 50.0, each 1.05 m wide | 6.2 to 8.0 m |
| Restaurant's glass, seven panes | u -47.2 to -33.3, bars every 1.95 m, cross-bar at 4.5 m | 3.75 to 7.05 m |
| Fenced plant box, ribbed | u 51 to 57.6, v 6 | top 6.8 m |

- **White tents**, six in a row, stand on the west deck, tips at about 6.9 m (M). They are movable but show in July and December 2025.
- The far-west gates, the baggage side under the parking and the ground floor east of u 16 are plain walls, roller doors and dark openings (F).

### Street side

- **Hall**: plain dark grey wall. A three-sided bay window stands out of it at u 1.12 to 3.88, 0.45 m deep, from 3.8 m, its white cap from 8.22 to 8.70 m, white bars at 6.45, 7.05 and 7.63 m (M).
- **The hall's west wall is pale,** with a dark edge 0.36 m deep along its top (M: traveller's film at 0:07, take-off film).
- **Dark brown awning** over the full width, from 4.2 m at the wall to 2.98 m, 1.95 m out, with a valance to 2.76 m (M, L). The valance carries the airport's name in small letters.
- Under it five pale piers, 0.5 m wide, at u -7.9, -2.8, 2.65, 8.1 and 13.3; doors in the outer bays, glass in the middle ones, head at 2.5 m (M).
- **East**: a two-storey glass corner with a cream band beside the hall, in the hall's own plane, v -18.7; its west side is glass to v -21.4 and closed south of that (M). Then the lobby under the high canopy (F).
- **Ramp side of the link:** a white door beside the hall, u 13.95 to 15.16, 5.40 to 7.80 m, and a stair with a closed parapet down to the deck (M).
- **West**: a low canopy, its pale band from 4.1 down to 2.97 m, on eight dark square posts 3.74 m apart (M). Its roof is tan in NAIP 2024. Over it thirteen upright fins, 1.92 m apart, u -39.35 to -16.31, under a dark fascia from 6.45 to 6.95 m, with a dark window in each of the twelve bays between them; the pale half of a bay is the fin's side, seen aslant (M).
- **Under the west canopy:** a plain wall with a strip of high windows, u -38.0 to -26.7, 2.35 to 2.80 m, and a dark door, u -15.9 to -15.0, 2.33 m high (M), and a stretch of pale stone facing (F, 2021).

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/150871199 | building=yes | the whole terminal with the roof parking | within 1.5 m |

**Hide** it. The model must bring the roof parking: the outline covers it. East of u 83 the parking meets the ground.

### Materials and colours

| Part | Measured | Build with (F) |
|---|---|---|
| Walls | `#AFB1B2`, shade, 2025; `#E7D4C7`, sun, 2025 | warm pale grey `#D3CEC6` |
| Panel band | `#848685`, shade, 2025 | grey `#A5A5A2` |
| Hall, ramp side; coping; piers | `#535B67`, `#3C4249`, `#33383F`, shade, 2025 | navy grey `#4A515C` |
| Hall, street side | `#6C6F79`, sun, 2025 | the brief has the paints, set in the app |
| Awning | `#3E3437`, sun, 2025 | dark brown |
| Roofs | `#D7D5C4`, NAIP 2024; far-west gates and west canopy more tan, `#DDD0B2` | pale warm grey |
| Deck over the gates | pale blue-grey, NAIP 2024 | `#B9BDBF` |
| Roof parking | blue-grey, NAIP 2024 | `#8F9498` with white stall lines |

### At night

- The dawn photo of 2015 shows the gates and the hall lit through the glass, small wall lamps and tall lamp posts. No photo of the repainted building at night was found.

### What a controller would notice

1. It is the nearest big building, 183 to 325 m off, and **the cab looks at its street side and west end**, not at the ramp side. In reality the eye is 29 m over its ground and the roofs show. With terrain flattening on, the app has the eye 13.3 m over it, and the roofs are nearly edge-on.
2. The rooftop car park at the far end.

## New terminal

### Present state

- **A shell, not open.** Newest dated views: the airport's photos of [2 November 2026](https://www.montereyairport.com/sites/main/files/main-images/dji_0160.jpg) and one in the [papers for 12 November](https://montereyairport.specialdistrict.org/files/af90d60b3/20261112+Packet.pdf). On 10 December the board met without a report on it. Satellite pictures of 14 and 19 December 2026 show a white roof with the courtyard cut in from the south.
- **Black walls and glass stand on the apron side.** White panels are on the west and east ends. The raised roof stood on open framing behind plastic sheets, with white roofing half laid.
- By the look guide's rule, build the last proven state: glass in, no boarding bridges, no lettering. Whether the scaffolding and plastic are modelled is a question for the owner; the table under UNCONFIRMED says what to build meanwhile.

### How it was measured

- **It is newer than the lidar and NAIP, and OSM has no outline.** Ten photos were solved together: 30 corners of the building, tied to the ground by hangar corners in the lidar and by runway markings in NAIP.
- **The place was pulled toward Sentinel-2**, which put it 7 m further west than the photos alone. The two were weighted; the result lies between them.
- **Errors**: 2 to 4 m along u, 2 m in v, 0.7 m in height, 3 percent in size. Differences between neighbouring parts are better than that.
- **A check**: the plan holds 4,400 square metres on the upper floor. The published figure is 48,500 sq ft, 4,506 square metres, in a consultant's letter in the [September papers](https://montereyairport.specialdistrict.org/files/33624eb2d/20260924+Packet.pdf).

### Local frame

- **u** along **112.5**, parallel to the runway, **v** along 22.5, toward the runway. Origin: **36.585653, -121.846618**, 616 m from the cab at bearing 109. Zero height is the apron at the wall, **61.0 m** elevation. The ground on the land side is **3.7 m** higher.

### Plan and heights

All M.

| Part | Plan, u and v | Height |
|---|---|---|
| **Black box along the apron** | u **-73.3 to 79.1**, v -14.7 to -2.8 | roof edge **7.9 m**, foot of the black wall 2.9 m |
| **Low block behind it** | u -79.6 to 27.6, v -44.2 to -14.7 | 8.0 m |
| Courtyard, open to the south | u -45.4 to -6.2, v -44.2 to -29.6 | ground 3.7 m |
| **Raised roof** | u -68.1 to 16.5, v -40.2 to -14.1, with the courtyard cut out | **9.8 m** |
| Flat canopy, west | u -75.4 to -43.0, out to v -47.5 | 7.3 m |
| Flat canopy, east | u -8.2 to 23.3, out to v -47.5 | 7.3 m |

- **Published height**: about 35 ft, 10.7 m, from the apron to the highest roof (P, the same letter). The photos give 9.8 m, within their error. **Build 10.2 m** for the raised roof and keep the others. The decks inside the edges are built at 7.71 on the black box, 7.83 on the low block and 9.98 on the raised roof, before their falls.
- The raised roof overhangs its glazing by about 1.5 m and has a black edge about 0.6 m deep (F). The strip under it is a band of windows about 1.2 m high.

### Apron side

- Black flat panels. **Long windows**, from 3.8 to 6.8 m: three of 23.5 m, u 71 to 47.7, 39.7 to 16 and 8.3 to -15.8, and one of **40 m, 30 panes, u -23.4 to -63.6** (M, two more of the airport's photos solved on it).
- **Narrow windows** about 1.3 m wide, from 3.8 to 6.0 m, at u 75, 43.8, 12.2, -19.6 and -66.4 (M). None stands near -51.
- Slim dark upright bars, about 1.7 m apart; pale diagonal braces show behind the glass (F).
- **Under the black wall**: concrete walls 0.3 m back, their piers 0.15 m (M, photos 154 and 157), at u 45 to 62, -11.7 to 5.5 and -65.2 to -47.3 (M). Between them dark openings with round columns, 8 m apart, at u 40, 32, 24, 16, -15, -23, -31 and -39, within 1 m (M).
- **The east end is an open black frame**, like a picture frame, 11.9 m wide, with the inside set back about 3 m (F).

### Ends and land side

- **West end**: black from v -14.7 to -22.8 with a door at -17 to -18.6, then white panels to the corner (M). The panels are four rows high and 2.7 m wide.
- **East end of the low block**: white panels from v -41.4 to -22.3, joints every 2.7 m, black at both sides (M).
- **South front**: dark glass and black panels under the canopies (F). The courtyard has tall glass on its north side with timber columns behind.

### Concrete walls

- A concrete wall carries on from both ends of the black box and holds the higher ground. It stands at v -3.0. **Its top is at 5.0 to 5.4 m in the east and 4.9 m in the west** (M). A groove runs 1.0 m under the top. In the east the wall goes on 1.6 m under the black box. East: about 86 m; west: about 48 m, then it turns north for some 36 m, stepping down (M, good to 10 m).
- **Bring them with the model.** The app draws flat ground at apron level on both sides of the building, with terrain flattening on and off: the higher ground is not there.

### OpenStreetMap

- **No outline of the new terminal.** The buildings that stood there are still drawn. See "Buildings that are gone".

### Materials and colours

Photos of 2 November 2026 unless named.

| Part | Measured | Build with (F) |
|---|---|---|
| Black panels | `#24292C`, `#1F2428` | built `#606365` |
| White panels | `#D7D8DA` sun; `#AFB0AF` shade | built `#D4D5D3` |
| Glass | `#47544F`, `#293835` | dark green-grey |
| Roof | `#EEF1F6` | white, built `#DDDBD7` |
| Concrete | `#79858C`, shade | built `#A7A39B` |

### At night

- No night photo was found. Unfinished and closed: build it dark.

### What a controller would notice

1. The black band with its long windows, end-on beyond the old terminal, and the white roofs above it.
2. **Trees on the slope hide part of it.** From above its east end only the tower's cab and the top of the shaft show over them, so the cab sees the upper parts (I).

## Del Monte Aviation

### Present state

- Hangar and terminal both show in the films of [July](https://www.youtube.com/watch?v=O7v8XcAoEcA) and [October 2025](https://www.youtube.com/watch?v=dCzVI7-sPpQ), unchanged from the lidar. They still sell fuel in the airport's accounts of autumn 2026. No newer picture of the front was found.

### Hangar

- **Frame**: u along **111.7**, v toward the ramp. Origin **36.588440, -121.853776**, the middle of the building, 123 m from the cab at bearing 332. Zero height is the ramp in front, **51.1 m** elevation.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Walls | u -32.3 to 32.3, v -17.2 to 17.2 | | L |
| Roof, a shallow gable with its ridge along v | ridge at u 0 | ridge **12.0 m**, sides 10.4 m west, 10.6 m east | L |
| Front wall's top line, following the roof | v 17.2 | 10.5 m at the west corner, 10.7 m at the east | L, M |
| Raised middle of it, with a quarter-round step at each end | u -6.4 to 6.6, the step out to -7.2 and 7.4 | **12.5 m**; the step at 11.9 m | L, M |
| Raised blocks at the corners | u 26.9 to 31.1 and -26.7 to -31.0 | 11.35 m east, 11.15 m west | M |
| Door opening | u -25.4 to 25.6 | 8.7 m west, 8.9 m east | M |
| Shed at the east wall | u 32.4 to 37.3, v 11.7 to 15.8 | 3.4 m | L, N |
| Red obstruction lamp on a rod | u 0, v 17 | 12.9 m | P, M |

- **Doors**: eight ribbed grey metal leaves, shut in the October film and open in July. Grooves have about two thirds of the ribs' light, the joints are 0.23 to 0.25 m wide and dark, a dark line 0.2 to 0.25 m high runs under the head, and the leaves reach the apron without a sill (M).
- **Corner towers**: on both sides of the door a stepped band at the top, sunk between the field over it and the pylon under it, and below it a lattice of two crosses with a diamond between them, all at 45 degrees (M, both film frames). The sunk band is a fifth darker than the fields beside it (M).
- Sign: red letters and a square logo. **Leave them out.** A row of small lamps runs above them at 10.9 m.
- Four rows of roof lights run along v (N).

### Terminal

- A Spanish-style house of two storeys, on the hangar's west side. **Frame**: u along **111.7**, v toward the ramp. Origin **36.588642, -121.854321**, 169 m from the cab at bearing 321. Zero height is the ramp, **50.6 m** elevation.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| East wing, hipped roof | u 10.9 to 18.4, v -8 to 15.2; to u 20.6 south of v 8.4 | two ridges: 7.8 m at u 14.6 in the north, **8.2 m** at u 15.8 in the south; eaves 6.6 m | L |
| West wing, hipped roof | u -9.2 to -1, v -1.5 to 15.2 | ridge 8.1 m at u -5; eaves 6.65 m | L |
| Middle, sloped roof | u -1 to 10.9, v 0 to 9.8 | ridge 7.5 m at v 3.5; north eave 5.8 m | L, M |
| South part, one storey | u -9 to 11, v -8 to 0; a porch to v -9.2 at u -4 to 3 | from 4.0 m at the eave up to about 5.4 m | L |
| Low roof on the west side, hipped at both ends | u -10.4 to the wall, v -1.1 to 12 | 3.65 m at the eave | L, M |

- **Wing fronts** (v 14.4): a wide window below, 1.6 to 3.0 m; above it glass doors to 6.1 m behind a balcony 1 m deep, its rail at 4.75 m and its foot at 3.35 m (M).
- **Middle**: four round arches, 2.5 m wide, middles at u 10.24, 7.03, 3.75 and 0.47, tops at 3.22 m, in a wall at v 8.35. Over them an open gallery with dark posts at v 8.85, a rail at 4.7 m and four bays of windows; dark boards close both ends of the gallery. Its back wall and the glass in the arches stand at v 7.30 (M, 0.2 m, three frames tied to the roof lights).
- **West side** (M, the same film from 2:59 to 3:02): four upper windows; under the low roof a room 1.15 m before the wall, v -0.95 to 9.5, with two windows and a dark door in its north end; one window and a door north of it, one window south of it.
- **Inner sides** (M): on both wings an upper and a lower window, a lantern on each side of the lower one, three small hanging lamps, and a dark door beside the arches.
- **Lanterns**: fourteen on the walls and three on the piers between the arches (M).
- **Panes** (M, the same frames laid on each wall's plane): dark frames and bars round panes as light as the wall in shade. The wide windows have four leaves of two panes, three high; the upper ones two by three; the gallery's bands six by three; the west windows are plain sheets, but for one of three. Windows on the inner and west sides are dark, 0.16 to 0.46 of the wall's light.
- Balcony bars 0.104 m apart (M).
- Two rows of four roof lights on the middle roof, their middles at v 5.3 and 1.4 (N, the pictures of 2020 and 2022); a brick chimney at u 12.25, v 3.7, top 8.9 m (N, M).
- The south side shows in no ground photo. Its roofs are known from lidar and NAIP; the [brief](../briefs/kmry-hangars.md#roofs) has every plane.

### OpenStreetMap

| Id | Tags | Covers | Residual |
|---|---|---|---|
| way/24403860 | building=hangar | the hangar | within 1.5 m |
| way/151681769 | name=Del Monte Aviation | the terminal | within 1 m, 2 m too far west |

**Hide** both. **Keep** way/871972099 and way/871972100, two open roofs east of the hangar with their tops at 5 to 6 m.

### Materials and colours

| Part | Measured, October 2025 | Build with (F) |
|---|---|---|
| Hangar front | `#C1A68A` | warm tan `#C9AE88` |
| Hangar doors | `#938A85` | grey metal `#A3A09C` |
| Hangar roof | near NAIP's white limit in 2024 | white `#EBEBE8` |
| Terminal walls | `#8E765C`, shade | the hangar's tan, a little yellower |
| Tiles | `#D59C87`; pale clay in four NAIP years, C\* 12 to 31 | pale clay `#D9AD8A` |
| Timber and window frames | dark brown to black, L\* 5 to 18 in shade | `#504C48` with little reflection |

### At night

- **The hangar carries a red obstruction lamp** in the middle of its front: obstacle file, record 06-025870, lit red, 210 ft above sea level (64.0 m). The take-off film shows its head there.
- A flood lamp hangs at the hangar's west front corner, on in the film. At the east one a street lamp's head stands on the wall's top instead (M, the take-off film at 2:52; also in the film of October 2025). Wall lanterns on the terminal (F). No night photo was found.

### What a controller would notice

1. **The nearest building of all**: the hangar's white roof and its long back wall. The eye is 33 m above its ground in reality, and in the app with terrain flattening off; with it on, 20.5 m.
2. **The hangar hides nearly all of the terminal.** Only the south-west corner of its tiled roof shows beside the back wall; the west wing's roof rises over the hangar with flattening off.
3. The decorated fronts face the ramp, away from the cab.

## North-side hangars

They face the cab across the runway, 520 to 630 m off. All stand in the lidar and in the films of 2026. **u** runs to the east-north-east and the fronts face **v negative**, toward the runway.

| Building | OSM way, hide it | Origin | Bearing of u | Ground | From the cab |
|---|---|---|---|---|---|
| A, storage building with offices | 151681748 | 36.592061, -121.851865 | 76.1 | 49.0 m | 522 m at 12 |
| B, tall flat-roofed hangar | 151681734 | 36.592178, -121.851083 | 75.7 | 49.0 m | 554 m at 19 |
| C, curved roof | 151681713 | 36.592376, -121.850424 | 76.0 | 48.8 m | 596 m at 24 |
| D, gable | 151681730 | 36.592466, -121.849809 | 75.8 | 48.6 m | 629 m at 28 |

### A, storage building

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main roof, ridge along u at v -1.5 | u -22.1 to 24.6, v -21.4 to 18.4; the north-west corner is cut from -22.1, 12 to -14, 18.4 | 9.45 m, edges 9.05 m | L |
| Office end | u 21.9 to 27.85, v -21.4 to -12 | **9.85 m** | L, M |
| Two boxes on the edges | u 2.1 to 6, v -21.3 to -17; u 1.5 to 5.7, v 14 to 18.6 | 10.8 m | L, M |
| Parapet round the office, the east side and the back from u 12.5 to 24.6 | about 0.25 m thick (F) | **10.23 m** | L, M |

- **Front**: tan ribbed walls, pale upright strips every 9.1 m from u -14.5, pale edge at the top. A row of seven dark green doors, 2.5 m high, at u -9.85 to 12.3 (M).
- **Office end**: cream, two bands of four dark windows, u 22.1 to 27.45, at 4.3 to 5.65 and 7.3 to 8.7 m (M).

### B, flat-roofed hangar

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main hall | u -24.7 to 13.5, v -9.5 to 6.3 | front **13.75 m**, back 13.45 m | L |
| Two-storey side | u 13.5 to 20.2, v -9.3 to 12.7 | 7.7 falling to 7.15 m | L, M |
| Low side | u 20.2 to 27.9, v -9 to 12.7 | 4.85 falling to 3.9 m | L |
| Low back | u -24.7 to 13.5, v 6.3 to 12.7 | 5.3 falling to 3.9 m | L |

- **Front**: a plain salmon wall over one opening, u -24.0 to 12.5, 7.75 m high, open and dark in every film (M). Small lamps at 9.8 to 10.3 m (L, M), and **two unlit heads at 13.2 m, near both ends**.
- Side: **three** small dark fields at 5.3 to 6.9 m, a dark slit under the low roof at u 24.4 to 25.55, and a wide white door, u 19.9 to 25.2 (M).

### C, curved roof

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Hall, round arch across u | u -19.6 to 20.2, v -14.9 to 5.4 | **14.95 m** at u 0.3, 9.85 m at the sides; radius 41 m | L |
| Door hood, a small dark roof that falls outward | v -16.05 to -14.6, u -25 to 25.7 | foot 9.25 m, top 9.65 m in front, 10.1 m behind | L, M |
| Low sides | u -25 to -19.6; u 20.2 to 25.7 | 4.3 to 4.6 m; 3.1 to 3.3 m, 4.5 m north of v 2 | L |
| Back hall, a smaller arch | u -9.2 to 8.5, v 5.4 to 19.7 | 11.95 m at u 0, 9.65 m at the west side | L |
| Block beside it | u 8.5 to 12.2, v 6 to 17.5 | 11.6 to 12.1 m | L |
| Low part beside that | u 12.2 to 17, v 5.4 to 17.5 | 4.4 falling to 3.6 m | L |

- **Front**: pale panels 5 m wide that slide past each other behind the beam. Two or three stand open: in August 2026 u -14.2 to -9.6 and -4.6 to 5.2 (M). They run on three tracks: the hood's shadow on them is 0.5, 1.3 and 2.1 m long. The outer 5 m on each side are fixed screens as high as the hood, with nothing behind them but the low sides (M, F).

### D, gable

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Hall, ridge along v | u -11.2 to 13.9, v -16.9 to 14.5 | ridge **9.85 m** at u 1.4, eaves 7.9 m | L |
| West side | u -17 to -11.2, v -17 to 15 | 4.0 falling to 3.3 m | L |
| Small gable at its north end, ridge along u | u -17 to -11.2, v 15 to 20.6 | ridge 4.5 m at v 17.5, eaves 3.6 and 3.2 m; brown shingles on the back slope alone | L, N |
| Office in front of the west side | u -20.7 to -17, v -20.2 to -1.4, and on to u -12.6 before the pier | flat roof 2.8 m, sunk behind a shingled edge **3.5 m** high | L, M |
| Box | u -21.3 to -17, v 7 to 14.5 | 4.0 m | L |
| East side | u 13.9 to 21.9, v -17 to 14.5; higher from v -6 to 2 | 3.1 m; 5.0 m | L |
| Back, brown shingles | u -11.2 to 13.9, v 14.5 to 20.6 | 5.7 falling to 3.2 m; a ridge across it at u -9, 5.7 m | L, N |

- **Front**: two piers, u -13.8 to -10.1 and 13.05 to 15.85, 7.6 m high and 2.5 m deep to v -18.5, stand before the gable (L, M), with a white rail between them, 5.8 to 6.4 m. Under it the door, u -9.6 to 12.8, half open, one leaf at u 1.3 to 7.2 (M, L). The office's shingled edge climbs from 2.6 to 3.5 m over a white board (M, L). In its front are one window and a dark door, in its west side six windows, five of them small and high (M). Red letters on the gable: leave them out.

### Colours

| Part | 22 December 2026 | August 2026 | Build with (F) |
|---|---|---|---|
| A, walls | `#B8AA94` | | `#C6B9A3` |
| B, walls | `#CCAA8E` | `#B3977C` | salmon tan `#CCAA8E` |
| B, main roof | red, `#C48570` in NAIP 2024 | | `#A8685C` |
| B, side roofs | dark brown to grey, NAIP | | `#6B5F58` |
| C, front and arch | | `#A09F9B` | pale grey-green `#CFCEC6` |
| C, roof | `#D7DBD9` in NAIP 2024 | | `#C3C5C6` |
| D, walls | | `#938F89` | cream `#CFC9BC` |
| D, roof; A, roof | white, NAIP 2024 | | `#EBEBE8` |

- **At night**: no night photo was found. Lamps on B's front as above.
- The backs of all four show only from above. Rows of small hangars stand in front of A and B and stay as OSM draws them.

### What a controller would notice

1. The arch of C and the tall red-roofed B, which stand 4 to 5 m above the others.

## Buildings that are gone

OSM still draws these. **Hide them all.** Checked in NAIP of 29 May 2024, which shows bare ground or other buildings there.

| OSM way | Was | Now |
|---|---|---|
| 173373869 | fire station | apron and parking |
| 24403854 | long row of hangars | **the new terminal** and its apron |
| 24403859 | hangar | graded ground, parking |
| 24403855, 24403857 | rows of hangars | long-term parking |
| 871972102 | hangar | graded ground |
| 862511708 to 862511713 | six small hangars, north-east | a new hangar and paving over them |
| 862511706, 862511707 | flying club, office | the new fire station and its yard |

- **Hiding the last two rows leaves a gap**: two new rows of hangars, two large hangars and the fire station of 2023 stand there and OSM has none of them. They are 1.2 km from the cab and not on the owner's list.

## Planned works

| What | When | Source |
|---|---|---|
| New terminal opens | summer 2027; construction to June 2027 | [Monterey Peninsula Post](https://montereypeninsulapost.com/articles/monterey-airport-s-98-million-terminal-targets-summer-2027-opening-mx3qxbqn), 30 November 2026; [airport slides](https://public.destinyhosted.com/pacifdocs/2026/CC/20260520_2325/6405_14A_MRY_Update.pdf), May 2026 |
| Old terminal: **demolition or a new use, not settled** | proposals to the board in April 2027 | the airport's [programme page](https://www.montereyairport.com/transform) says it must go for Taxiway A; the board's goals of November 2026 ask for new uses |
| Taxiway A moves 52.5 ft south, "phase 4" | being designed, no date found | [board papers](https://montereyairport.specialdistrict.org/files/af90d60b3/20261112+Packet.pdf) |
| Rental car lot beside the new terminal | grading began October 2026 | the same |
| Tower, Del Monte, north hangars | nothing found | |

## Silhouette check

Longitude and latitude, elevation, focal length and image size in pixels. The picture centre is the optical centre unless a shift is given. "Lean" is how far an upright line tips to the right.

| Photo | Camera | Elevation | Looks along | Focal length, image | Lean |
|---|---|---|---|---|---|
| **Tower, sharp**: [article photo](https://www.montereycountynow.com/blogs/news_blog/monterey-regional-airport-control-tower-will-operate-with-reduced-hours-to-protect-faa-employees-during/article_e325194e-8681-11ea-bd33-37d0241f9f53.html), 2020 | 36.590829, -121.852360 | 52.3 m | bearing 188.8, 3.4 up | 9046, 1762 x 1176 | 0.4 |
| **Tower and Del Monte, 2025**: [take-off film](https://www.youtube.com/watch?v=O7v8XcAoEcA), 2:48 | 36.589003, -121.853195 | 55.4 m | bearing 196.7, 3.4 down | 3205, 3840 x 2160 | -2.5 |
| **Del Monte hangar**: the same, 2:52 | 36.589197, -121.853505 | 53.4 m | bearing 197.3, 1.9 down | 3620, 3840 x 2160; distortion 0.067 | -1.4 |
| **Both Del Monte buildings**: the same, 2:54 | 36.589253, -121.853675 | 53.0 m | bearing 197.3, 1.6 down | the same | -1.4 |
| **Del Monte terminal**: the same, 2:56 | 36.589309, -121.853840 | 52.9 m | bearing 197.8, 1.6 down | the same | -1.4 |
| **Old terminal, ramp side**: [traveller's film](https://www.youtube.com/watch?v=6P3Y5bU3xIE), 0:07 | 36.588063, -121.850091 | 57.7 m | bearing 194.4, 2.8 up | 2694, 1920 x 1080; centre 120 left, 3 up | 0.9 |
| **Old terminal, east part**: the same, 4:06 | 36.587758, -121.849361 | 60.9 m | bearing 207.8, 2.5 down | 2750, 1920 x 1080 | 1.4 |
| **Old terminal, street**: [KSBW](https://www.youtube.com/watch?v=-V3JTU3ly0w), 0:04 | 36.587001, -121.850403 | 58.4 m | bearing 11.7, 1.9 up | 777, 1280 x 720 | 0.2 |
| **New terminal, apron side**: [2 November 2026](https://www.montereyairport.com/sites/main/files/main-images/dji_0160.jpg) | 36.585419, -121.845476 | 76.3 m | bearing 267.5, 15.2 down | 1496, 1920 x 1280 | -0.1 |
| **New terminal, land side**: [October 2026](https://www.montereyairport.com/sites/main/files/main-images/dji_0143.jpg) | 36.585394, -121.848841 | 88.7 m | bearing 105.8, 13.3 down | 1488, 1920 x 1280 | -0.3 |
| **Hangars A and B**: [22 December 2026](https://www.youtube.com/watch?v=Af8sle6zjBg), 3:42 | 36.587494, -121.850287 | 60.8 m | bearing 344.2, 1.7 down | 4624, 1920 x 1080 | -0.1 |
| **Hangars B, C and D**: [August 2026](https://www.youtube.com/watch?v=hEM-JEChLWI), 5:14 | 36.587473, -121.850133 | 61.1 m | bearing 354.4, 2.9 down | 6024, 1920 x 1080 | 1.2 |

- **The take-off film's frame at 2:48** is the weakest: a phone behind an aircraft window, solved without lens distortion. Use the middle of the frame, not the edges.
- **The three Del Monte frames were solved together,** with one focal length and one distortion term: a point q from the middle is read at q (1 + 0.067 r²), r being q's length over the focal length. They fit within 17 pixels, 0.4 m, at both ends of both buildings.
- **The hangar films were shot from the old terminal's roof deck.** That place was assumed within 8 m, since distance and focal length cannot be told apart so far off.
- **Every camera is in the lidar's and NAIP's own coordinates.**

## Where sources disagree

| Point | Sources | Which wins |
|---|---|---|
| Tower height | 92 ft (obstacle file, 123ATC); 21.45 m to the roof rail (L, M) | both: 92 ft is to the whips |
| Tower's ground | 63.7 m from the obstacle file; 66.2 m in the lidar | lidar |
| Old terminal's colour | tan and terracotta (2015, 2021); grey and navy (2025, 2026) | the newer films |
| Old terminal's future | to be demolished (programme page); offices, restaurant and deck stay (FAQ); new uses sought (board) | open |
| New terminal's cladding | pale (renderings of 2024); black toward the apron, white panels at the ends (photos) | the photos |
| New terminal's height | 10.7 m (consultant); 9.8 m (photos) | build 10.2 m |
| New terminal's length | about 150 m (survey, from the pad); 152 m (photos) | the photos |
| New terminal's place | photos alone; Sentinel-2, 7 m further west | in between |
| Curved roofs on the north side | two (survey); one (lidar, films) | one |

## UNCONFIRMED

| Open point | Build meanwhile |
|---|---|
| Tower: cab floor and eye | floor 16.6 m, eye 18.1 m above the tower's ground |
| Tower: ground the app draws | measured: 52.83 m with terrain flattening on, 66.72 m with it off |
| Tower: south, east and west sides close up | the north side repeated, without vents |
| Tower: lamps today | one steady red lamp and a turning beacon |
| Old terminal: street side of the main block since the repaint | glass and pale grey walls under the canopy, grey posts |
| Old terminal: tents | leave them out: they are movable |
| New terminal: everything after 12 November 2026 | the state of the November photos |
| New terminal: plastic, bare framing, stacks and railings on the roof | leave them out: dark glazing under the raised roof, all roofs white |
| New terminal: ends of the concrete walls, good to 10 m | u 165 in the east, -128 in the west |
| Del Monte: south side of both buildings | plain tan walls, a few small windows |
| North hangars: backs and west sides | plain walls in the front's colour |
| Night look of every building but the tower | lit where glazed, except the new terminal |

## References

Links only. The photos are under their owners' rights and are not committed.

| Link | Shows | Date |
|---|---|---|
| [USGS lidar CA_FEMA_Z4_B1_2018](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_FEMA_Z4_B1_2018/ept.json) | tower, old terminal, Del Monte, north hangars | 19 March 2018 |
| NAIP of [2024](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/36121/m_3612126_nw_10_060_20240529.tif) and [2022](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2022/ca_060cm_2022/36121/m_3612126_nw_10_060_20220519.tif) | roofs, buildings that are gone | 29 May 2024 and 19 May 2022 |
| Copernicus Sentinel-2, scenes S2B_10SFF_20261214 and S2C_10SFF_20261219 | new terminal's shape and place, 10 m pixels | 14 and 19 December 2026 |
| [Monterey County Now](https://www.montereycountynow.com/blogs/news_blog/monterey-regional-airport-control-tower-will-operate-with-reduced-hours-to-protect-faa-employees-during/article_e325194e-8681-11ea-bd33-37d0241f9f53.html) | **best view of the tower** | 24 April 2020 or earlier |
| [Take-off film](https://www.youtube.com/watch?v=O7v8XcAoEcA) | **old terminal, tower and Del Monte from the ramp** | published 24 July 2025 |
| [Landing film](https://www.youtube.com/watch?v=dCzVI7-sPpQ), 55:20 on | tower and Del Monte's front | published 2 October 2025 |
| [Traveller's film](https://www.youtube.com/watch?v=6P3Y5bU3xIE) | **old terminal's ramp side** | published 24 December 2025 |
| [KSBW news](https://www.youtube.com/watch?v=-V3JTU3ly0w) | **old terminal's street front** | 9 November 2025 |
| [KSBW news](https://www.youtube.com/watch?v=MOz1z9bCKFY) | old terminal in use | 21 December 2026 |
| [Walk through the old terminal](https://www.youtube.com/watch?v=R-C7d3IS87U) | street side before the repaint | 30 September and 2 October 2021 |
| [Dawn photo](https://commons.wikimedia.org/wiki/File:Sunrise_over_MRY_(22996551122).jpg) | tower and old terminal lit, old colours | 14 November 2015 |
| [Planespotting film](https://www.youtube.com/watch?v=Af8sle6zjBg) | **hangars A and B, newest view** | 22 December 2026, by its title |
| [Planespotting film](https://www.youtube.com/watch?v=hEM-JEChLWI) | hangars B, C and D | published 22 August 2026 |
| [Planespotting film](https://www.youtube.com/watch?v=O_mz938--Ts), 13:48 | hangars B and C in sun | published 27 November 2025 |
| [Airport gallery](https://www.montereyairport.com/gallery) | **new terminal from the air** | August to November 2026 |
| [Board papers, 12 November 2026](https://montereyairport.specialdistrict.org/files/af90d60b3/20261112+Packet.pdf) | new terminal's west end, plans, tower ordinances | 5 November 2026 |
| [Board papers, 24 September 2026](https://montereyairport.specialdistrict.org/files/33624eb2d/20260924+Packet.pdf) | new terminal's height, area and materials | 17 September 2026 |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) | tower's height and lighting code | downloaded 24 December 2026 |
| [AirNav KMRY](https://www.airnav.com/airport/KMRY) | field elevation | read 26 December 2026 |
