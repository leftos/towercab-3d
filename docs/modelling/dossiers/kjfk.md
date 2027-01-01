# KJFK modelling dossier

John F. Kennedy International as it stands: the control tower on the ramp side of Terminal 4 (built 1989 to 1992) and the TWA Flight Center (Eero Saarinen, opened May 1962), now the TWA Hotel, with its two flight tubes and the two hotel wings of 2019. Issue TC3D-470 (Model KJFK scenery).

## How to read the numbers

- **P** is published. **D** is written on, or scaled from, the measured drawings of the Historic American Buildings Survey (HABS). **A** is measured on a NAIP aerial photo. **O** is OSM geometry. **F** is an estimate scaled from a ground photo. **I** is inferred. **R** is a lidar figure this repo already held. Anything no source shows in its present state is marked UNCONFIRMED.
- **L** is cut from the laser scans for the briefs: New York City 2017 first, checked against USGS 2013-14. The two agree within 0.1 m on both buildings. Both show the state before the hotel wings. **M** is measured in a photo whose camera was solved on L points, good to about 0.2 m.
- **R** is the KJFK row of [fields.csv](../../plans/canvases/tc3d-636-feasibility/eyes/fields.csv), cut earlier from the USGS survey.
- **The briefs win over this page** where they give a finer figure: [tower](../briefs/kjfk-tower.md), [Flight Center](../briefs/kjfk-flight-center.md), [hotel wings](../briefs/kjfk-hotel-wings.md), [Constellation](../briefs/kjfk-constellation.md).
- **The HABS drawings are the best source for the Flight Center**: [HABS NY-6371](https://www.loc.gov/pictures/item/ny2019/), 32 measured sheets by Beyer Blinder Belle, drawn before Terminal 5 was built. Scale off the feet bar only: the metric bar on sheets 13 and 14 is about 4% off, and the feet bar is the one that agrees with the written 309 ft.
- **NAIP**, 0.6 m pixels: [2 July 2024](https://naipeuwest.blob.core.windows.net/naip/v002/ny/2024/ny_060cm_2024/40073/m_4007318_se_18_060_20240702.tif), the newest found, and [15 September 2022](https://naipeuwest.blob.core.windows.net/naip/v002/ny/2022/ny_060cm_2022/40073/m_4007318_se_18_060_20220915.tif), dates from the file names. A plan position is good to about 1 m at ground level.
- **Tall things lean in NAIP.** The tower's top stands about 19 m north of its foot in the 2024 photo and about 33 m east of it in the 2022 photo. The hotel roofs lean about 5 m north in 2024. Never place a tower or a roof from one photo.
- **OSM** ids, tags and geometry were read from Overpass on 31 December 2026 (UTC).
- **A place from the scans, NAIP or the FAA is about 1.2 m south-south-east of where the app needs it.** See [Datum](#datum).
- Bearings are true. UTM zone 18 grid bearings here are 0.79 degrees smaller. The Flight Center's axis was first given as 84.0, a grid bearing; the scan's mirror symmetry gives **84.8 true** (L). The a and b figures of that chapter still stand in the first frame.

## Control tower

### Present state

- **Newest views seen:**
  - [night, posted 6 October 2026](https://www.joepriesaviation.net/photoalbum/displayimage.php?album=3&pid=17086): the whole top;
  - [aerial of August 2026](https://www.portauthoritybuilds.com/content/dam/redevelopment/jfk/general/newsletters/Compressed%20JFKR%20Newsletter%2019th%20Edition.pdf.coredownload.pdf), first page of the Port Authority's October 2026 newsletter;
  - [10 March 2024](https://commons.wikimedia.org/wiki/File:At_New_York_City_2024_155.jpg): sharp and nearly square on.
- **Nothing outside has changed in form** between the [July 2012](https://commons.wikimedia.org/wiki/File:ControlTowerJFK-July2012-01.JPG), March 2024, August 2026 and October 2026 views.
- News photos of [24 December 2026](https://www.gettyimages.com/detail/2310714894) exist. Only their captions were read, not the pictures.
- **A hoist or scaffold mast climbed the shaft on [3 August 2019](https://commons.wikimedia.org/wiki/File:View_from_Pool_Deck,_TWA_Hotel,_John_F._Kennedy_International_Airport,_Jamaica,_Queens,_New_York_City,_NY_-_48581173056.jpg).** It is gone in March 2024. Do not model it. One paler panel in the lower row of the rear block shows in March 2024 and not in 2012.
- **The radar on the roof is about to be replaced.** The FAA plans to take the surface radar out of service from 18 January 2027, lift the new antenna by crane in the project's first week, and finish by 18 March 2027 ([report of 18 November 2026](https://www.faa.gov/about/office_org/headquarters_offices/ara/programs/nyapio/delay_reduction_plan/DRP-report.pdf)). Whether the white radome changes shape is not found. Look again after March 2027.
- The same programme puts new equipment racks and displays inside. No outside work on the tower other than the radar was found.
- A [2024 FAA report](https://www.faa.gov/sites/faa.gov/files/DRP%20Report%2020240208.pdf) says replacement of the tower is "on hold". No replacement is under construction.

### Local frame and overall form

- **Origin:** the radome's centre, at ground level. **a** runs along bearing 150.7, towards the bulging glass front; **b** runs to the right of it, along bearing 240.7.
- The axis comes from the base building's walls (O: 150.2 to 151.9). The mapped base is a mirror image about this axis within 0.3 m, which confirms both the bearing and the origin's side position.
- **The tower is directional, not round.** A tall rectangular concrete shaft carries, from the ground up:
  1. a wide, low base building;
  2. the ramp control floor, one storey, bulging out to the front only;
  3. the three-storey glazed bulge, "a segment of a sphere" (P), to the front only;
  4. a closed, panelled block with an open deck on top, the "microwave balcony", to the rear only;
  5. the small eight-sided cab on the very top of the shaft, with the white radome on its roof.

### Heights above the tower's ground

| Part | Height | Basis |
|---|---|---|
| Highest whips | 98.5 m (323 ft) | P, FAA obstacle file, accuracy 1A |
| Radome, crown; its widest line | 97.8 m; 97.2 m | L; P 320 ft (97.5 m) |
| Roof of the ring under the radome | 95.45 m | L |
| Cab eave, widest line | 93.7 m | L |
| Cab roof deck inside the eave | 92.7 m | L |
| Glass head | 91.3 m | M, two photos within 0.1 m |
| Coping of the concrete shaft, where the glass comes into sight | 88.95 m | L |
| Gutter walk behind the coping | 88.0 m | L |
| Decks of the front bulge and the rear block; their rails | 85.85 m; 86.95 m | L |
| Grey bands of the bulge, tops | 85.85, 82.2, 78.6 and 74.95 m, each about 0.7 m high | L and M |
| Front bulge, underside, **level** | 74.2 m | M |
| Rear block, underside | 77.95 m | M, L 78.0 |
| Ramp control floor, deck; rail; underside, level | 38.6 m; 39.7 m; 34.0 m | L; L; M |
| Base building, upper roof; parapet | 13.8 m; 14.15 m | L |
| Base building, front terrace; parapet | 9.55 m; 9.9 m | L |
| Base building, rear wings; parapet | 6.2 m; 6.8 m | L |
| Plant block on the front | 4.95 m, parapet 5.3 m | L |
| Bridge to Terminal 4, roof | 13.3 to 13.6 m | L |

- **The scans replaced every height first scaled from photos.** The eave had been 91 to 92 m, the decks 84.6 to 85.3 m, the base 15 and 10 m. The undersides had been read as sloping, 69 to 73 m: that was a level underside seen from below.

### Plan sizes

| Part | Size | Basis |
|---|---|---|
| Whole top, front of the bulge to the rear block | a -17.2 to 14.6 | L |
| Rear block, width | 10.2 m, as wide as the shaft | L |
| Rear block, reach behind the shaft | 12.1 m at the deck, 10.4 m at the underside | L, M |
| Front bulge, corner to corner | 25.0 m at the deck, 19.5 m at the underside, fitted to three solved photos | L, M |
| Front bulge, reach before the shaft | 9.5 m, to a 14.6; the ramp floor to a 15.05 | L |
| Shaft, typical level | 1,070 sq ft (99.4 sq m) | P, [architect](https://web.archive.org/web/20120223141137/http:/www.pcfandp.com/a/p/8412/s.html) |
| Shaft, sides | 10.16 m each way, the same at every height | L |
| Cab floor | 720 sq ft (67 sq m) | P, the same |
| Cab across the sill | 8.9 m between main sides | M, 0.2 m |
| Cab across the eave | 11.6 m between main sides | L |
| Radome, diameter | 5.9 m | L |
| Ramp control floor | 3,700 sq ft (344 sq m) | P, the same |

### Cab

- **Eight sides:** four main sides facing 60.7, 150.7, 240.7 and 330.7, in line with the shaft, and four narrower corner sides facing 15.7, 105.7, 195.7 and 285.7 (F from the [2012 close view](https://commons.wikimedia.org/wiki/File:JFK_Airport_Tower_02.JPG)).
- **Window posts:** a main side has two panes with one thin post in the middle; a corner side has one pane. That makes 12 panes and 12 posts. Two main sides and three corner sides were seen clearly; the rest is by symmetry (I).
- The glass leans outward going up. A grey panelled fascia, nearly as tall as the glass, goes on above it in the same slant up to the eave; then the roof steps in to a lower ring that carries the radome.
- **The radome** is a flattened white dome on a bowl that narrows downwards. It is not a ball.
- A round drum with a pale face, about 1 m across, stands on the roof ring towards bearing 285 (2012). Its present state is UNCONFIRMED.
- **Antennas:** about ten whips stand round the eave, 2 to 4 m tall (F), some white and thick, some thin and dark. Smaller whips, cameras and a box antenna stand on the rail of the rear deck.

### Bulge, ramp floor and rear block

- **Front bulge:** three glazed storeys between four pale grey bands. In plan it is a wide arc with two sharp corners. In section it curves inwards going down, like the lower part of a ball. The two side faces are curved and glazed for about six panes, then stop short of the shaft, where only the four grey bands run on as thin tapering fins.
- Each storey has one tall row of panes with a low strip of glass above and below it. At least twelve panes show along the front in the 2012 photo; the full count is UNCONFIRMED.
- **Ramp control floor:** the same plan and the same sharp corners, one glazed storey, with a pale grey parapet, rail, whips and a small rotating radar bar (2012).
- **Rear block:** two rows of tall, blank, beige-grey panels between three grey bands, no windows. Its end wall leans outward going up. The outer half of its underside is a dark louvre; the deck above has two louvred openings (A).

### Shaft

- Architectural concrete, warm pale grey, smooth, four flat sides with sharp corners. **It has no taper** in the March 2024 photo: its width is the same from the base roof to the bulge, within the reading.
- Level joints in close pairs, about 4 m apart (F). No windows show on the sides seen.

### Base building

Corners in the local frame, from the OSM outline (O); the NAIP photo of 2024 agrees within about 1 m.

| Part | a | b |
|---|---|---|
| Main block | -13.2 to 25.0 | -16.8 to 16.6 |
| Its north-west third, slightly wider | -13.2 to -1.5 | -18.5 to 18.1 |
| Low plant block on the front | 25.0 to 32.1 | -6.5 to 6.5 |
| Foot of the bridge | -17.4 to -13.2 | -4.7 to 5.2 |
| Bridge to Terminal 4 | -68.6 to -17.5 | -2.3 to 2.0 |

- Published: 10,000 sq ft of base building and 3,300 sq ft (307 sq m) of bridge, P [architect](https://web.archive.org/web/20120223141137/http:/www.pcfandp.com/a/p/8412/s.html).
- **It steps back upwards.** An open, dark parking level on round columns stands at the front (b towards both sides, F about 4 m high); above it a blank dark grey storey; then a set-back storey with one long band of dark glass. The two upper fronts are gently curved (A, 2012 photo).
- **The bridge** is a glazed corridor on columns, dark glass between pale bands, with a rail on its roof (2012, 2024).

### Position

| Point | Value | Basis |
|---|---|---|
| **Shaft's axis and radome centre, for the app: use this as the origin** | **40.642518, -73.781309** | L, with the datum shift |
| The same in NAD83 | 40.642508, -73.781303 | L; R 40.642509, -73.781302 |
| FAA obstacle file, NAD83 | 40.642506, -73.781300 | P, 0.4 m away |
| Main axis | 150.7 degrees, the bulge's side | O, A |
| Ground at the tower | 3.71 m NAVD88 | R |
| Field elevation | 13 ft (4.0 m) | P, FAA data of 1 October 2026 as quoted by [TowerScope](https://towerscope.net/learn/map_layers/faa_facilities/pages/fac_JFK.html); not read at the FAA itself |

- [Structurae](https://structurae.net/en/structures/faa-control-tower-at-jfk-international-airport)'s point, 40 38 32.79 N, 73 46 52.73 W, lies about 7 m south. Do not use it.
- The way's middle in OSM is not the tower: the bridge pulls it north-west.

### Eye height

**Use 90.2 m above the tower's ground, about 93.9 m elevation. The figure is chosen: no floor height is published, so it is good to about 0.5 m.**

- The architect gives 320 ft with a "30-foot-high radar-domed control cab" (P). Counted down from the crown the scans give, 97.80 m, those 30 ft (9.14 m) put the floor at 88.66 m, taken as the cab's floor (I). The scans put the walk outside it at 88.0 m, one step down.
- The FAA sets observer height at 5 ft (1.52 m) above the cab floor for siting, in [Order 6480.4C](https://www.faa.gov/documentLibrary/media/Order/Order_6480.4C.pdf). 88.66 + 1.52 = 90.18, so 90.2 m.
- The same sum from the published total, a cab that begins at 290 ft (88.4 m), gives 89.9 m, which fits as well. 90.2 m is taken because from it the shaft's coping does not hide the Flight Center.
- It lies in the glass, which runs from 88.95 (L) to 91.3 m (M). The first figure, 89.0 m, was only 0.05 m over the coping and would have looked at concrete.
- **For the manifest:** `heightAboveGround` 90.2; `height` over the field elevation 90.2, set from the ground the app draws under the tower ([what was measured](../kjfk.md#seen-in-the-app)).
- **The bundled 98.5 m is wrong:** it is the whips' tips.
- **The repo's own 94.5 m in fields.csv is wrong too.** That table takes 3.0 m off the highest roof it found, and here that "roof" is the radome. 94.5 m lies above the glass and the eave.
- No published cab floor or eye height was found.

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/284907735 | height=84.9, man_made=tower, nycdoitt:bin=4542152; **no building tag** | the **base building, its plant block and the bridge to Terminal 4** as one outline of 1,665 sq m; nothing marks the shaft |
| node/5561856349 | man_made=tower, height=98.4504, ele=103.022, name "JFK Control Tower" | a point on the shaft |

- **Hide way/284907735.** Drawn at its tag it is a solid block 84.9 m high over the whole base and the bridge. The model must bring the base building, the plant block **and the whole bridge**, or a gap is left up to Terminal 4.
- The way had no building tag when it was read (version 4, 21 November 2026). Check whether the app's tiles still draw it.

| Neighbour that stays | What it is | Distance |
|---|---|---|
| relation/22764807 (outer way/284907688) | Terminal 4, height=29.7, the whole terminal with its concourses | the bridge ends at its wall |

- **Obstacle file, record 36-001756:** CTRL TWR, 323 ft above ground, 338 ft above sea level, lit red, accuracy 1A, [Daily DOF](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP), file of 28 December 2026.
- **Record 36-001430 is stale.** It lists a second control tower, 187 ft, at 40.643703, -73.781853. Terminal 4's roof is there in the 2024 NAIP photo, with no tower. It is probably the older tower this one replaced (I).

### Materials and colours

Hex values are medians of small patches in photos under mixed light, not measured colour.

| Part | Material | sRGB |
|---|---|---|
| Shaft | architectural concrete, warm pale grey | `#EBE4D9` in full sun, `#AAAEB1` in shade (July 2012); `#BFA593` in low sun |
| Bands, cab fascia | pale to mid grey metal panels | `#9B9B9F` |
| Rear block panels | beige-grey, between the shaft and the bands | `#9B9B9F` in shade, warmer in sun |
| Bulge, ramp floor and cab glass | dark blue-grey, reflecting | `#374767` under a blue sky |
| Base building, lower storey | dark grey panels | `#585B63` |
| Base building, bands | pale grey panels | `#787D8B` |
| Radome | white | judged, not sampled |

- The March 2024 photo reads much bluer and darker (`#52636B` for the concrete). It was taken through a window at dusk: use it for shape only.

### At night

From the [night photo posted on 6 October 2026](https://www.joepriesaviation.net/photoalbum/displayimage.php?album=3&pid=17086), one still seen from the 240 side:

- **The radome glows red** round its bowl, lit from below or beside (`#370906` in the still).
- **Red twin lamps** stand on short poles beside the radome: two pairs show, both lit.
- **A violet light runs up the shaft's rear face** (`#51348E`) and touches the underside of the rear block. The colour may be a choice of that night: UNCONFIRMED.
- The undersides of the bulge and of the rear block catch warm light from below. The shaft's 240 side is dark.
- The cab glows dimly. One storey of the bulge has lit rooms.
- Whether the red lamps flash is UNCONFIRMED: a still cannot show it, and no film was found. Burn them steadily.

### What a controller would notice

1. The lopsided top: the big glass bulge to one side, the blank block to the other, the small cab above both.
2. The white, flattened radome, seen against the sky from everywhere.
3. The second, single glass floor a third of the way up.
4. The sharp, straight concrete shaft, bright in the sun.
5. From inside the cab, the decks lie 4 m below the eye and are hidden by the shaft's own coping, which cuts the view 14 degrees down on the main sides and 10 toward the shaft's corners. The Flight Center lies 483 m off on bearing 41, all of it over the coping.

## TWA Flight Center and hotel

### Present state

- **Newest views seen:**
  - [aerial of August 2026](https://www.portauthoritybuilds.com/content/dam/redevelopment/jfk/general/newsletters/Compressed%20JFKR%20Newsletter%2019th%20Edition.pdf.coredownload.pdf), from the north-east;
  - [20 November 2025](https://commons.wikimedia.org/wiki/File:Flight_around_New_York_City_2025d.jpg), from the south-west, the best view of the whole;
  - NAIP of 2 July 2024;
  - from inside, through the glass, [22 November 2024](https://commons.wikimedia.org/wiki/File:2024-11-22-TWA_Flight_Center-0916.jpg).
- **All of it stands and is complete in August 2026:** head house, both tubes, both wings, the airliner on the apron. No scaffold shows.
- A guest's [report of 24 August 2026](https://hotel-addict.com/2026/08/24/twa-hotel-at-jfk-is-crazy-man-crazy-cool/) has the hotel and the airliner bar open.

**What was removed or added since older sources:**

| Change | When | Source |
|---|---|---|
| Both gate buildings ("flight wings") demolished, tubes cut short for Terminal 5 | 2000s; Terminal 5 opened 2008 | [Wikipedia](https://en.wikipedia.org/wiki/TWA_Flight_Center) |
| Forecourt canopy, added vestibules and two large rear additions removed | before the hotel | [architect, talk](https://exa.ai/library/podcast/pxqmlbllyrd/episode/n4t97chk43h) |
| Glass and gaskets renewed in the original green tint; dark purple film gone | 2017 to 2019 | [Architect](https://www.architectmagazine.com/project-gallery/twa-hotel_o/) |
| Two hotel wings built, underground event centre under the apron | opened 15 May 2019 | the same |
| Lockheed Constellation parked on the apron as a bar | in place 2020 to 2026 | [2020 aerial](https://commons.wikimedia.org/wiki/File:JFK_Terminal_5_aerial_view.jpg), August 2026 aerial |

- **So the HABS drawings are right for the shells, piers, glass and side wings, and wrong for what stood behind them:** leave out the baggage depot, baggage claim extension, forecourt canopy and both flight wings that they show.
- **A flat white annexe** fills the angle between the south shell and the Hughes Wing (A, November 2025 photo). It is inside the head house's OSM outline. No source for its height or date was found.

**Work beside it:**

- **Terminal 6, phase one, opened on [1 December 2026](https://www.portauthoritybuilds.com/redevelopment/us/en/jfk/news/governor-hochul--port-authority--and-jfk-millennium-partners-cut.html)**, with flights from 3 December. It stands north-west of the hotel and joins Terminal 5. Phase two is due in 2028.
- **The ground north and west of the hotel was a building site** in the 2024 NAIP and is changed again in August 2026: new ramps and a [Terminal 5 exit road opened in January 2026](https://www.linkedin.com/feed/update/urn:li:activity:7420239136403472384). The Terminal 6 arrivals plaza was still being built in October 2026. The forecourt's present state is UNCONFIRMED.

### Local frame

- **Origin:** the plate where the four shells meet, at the forecourt's ground. **a** runs along bearing 84.0, from the forecourt to the apron; **b** runs to the right of it, along bearing 174 (south).
- The head house's two outer tips lie at b -77.1 and 77.1 (O), so the outline is symmetrical about this axis. That confirms the bearing.
- The hotel and the airport call the forecourt side "west" or "landside" and the apron side "east" or "airside".

### Head house: sizes

| Part | Value | Basis |
|---|---|---|
| Whole width, tip to tip | 154.2 m | O; 490 ft (149.4 m) in the 1962 fact sheet |
| Roof shells, tip to tip across b | 309 ft (94.2 m) | D, written on sheet 4 |
| Roof shells, front spout to rear rim | 220 ft (67.1 m) | P, [MIT thesis, 2018](https://dspace.mit.edu/handle/1721.1/119319); 67.6 m scaled on sheet 16 |
| One side shell, front to back | 148 ft 9 in (45.3 m) | D, sheet 4 |
| Skylights between the shells | 3 ft (0.9 m) wide | P, [Landmarks report, 1994](http://s-media.nyc.gov/agencies/lpc/lp/1915.pdf) |
| Shell thickness | 7 in (0.18 m) at the edges, 44 in (1.12 m) at the plate | P, [ENR](https://www.enr.com/articles/61664-may-31-1962-trans-world-airlines-terminal-building-at-jfk-airport) |
| Side shells' overhang past their piers | 75 to 80 ft (23 to 24 m) | P, HABS text and ENR |

### Head house: heights above the forecourt

| Part | Height | Basis |
|---|---|---|
| **Highest line of the two side shells** | **16.4 m** | **L**, D on sheet 13; 15.8 m (51 ft 10 in) in the 1962 fact sheet |
| Outer tips of the side shells | 16.2 m | L; D 15.8 |
| Rear shell, crest | 13.25 m | L |
| Plate at the middle | 12.4 m | L |
| Front shell, crest | 11.9 m | L |
| Rear shell, outer rim on the axis | 10.7 m | L |
| Shell edges where they meet over the piers | 7.1 to 7.2 m | L, on top; D 6.5 m, lower edge |
| Side wings, flat roof; foot of the side windows | 4.8 m; 4.6 m | L; D |
| Side wings, lower edge of the canopy | 2.8 m | D, sheet 13 |
| End fins of the side wings | 7.5 m at the tip | L; D 6.6 to 7.2 |
| Front spout, lowest point | 3.0 to 3.8 m | D, sheets 13 and 16 |

- **The often quoted 75 ft (23 m) height is a misreading.** HABS gives 75 ft as the side shells' overhang. Both scans give 16.4 m, as the drawings do; the forecourt they are measured from lies at 3.8 m NAVD88.
- The fact sheet is a poor scan inside the thesis; "51 feet 10" is legible, a possible fraction of an inch is not.
- Levels on sheet 16: entry 17 ft 2 in, main floor 22 ft 2 in, mezzanine 32 ft 0 in. Their datum is not stated: use the differences only.

### Head house: shape

- **Four shells, no column between them.** Two big side shells rise outwards like wings; a narrow front shell slopes down to a pointed spout over the entrance; a wider rear shell faces the apron. Each has a soft fold along its middle.
- **Four Y-shaped piers** carry them. Each splits into two arms, with an oval hole between the arms. The front pair stands about 29 m apart where the shells meet (96 ft, D sheet 4), the rear pair about 63 m (205 ft 10 in).
- **Side shell outline, seen from the front** (D, sheet 13, height over the forecourt by distance from the axis): 47.1 m, 15.8; 31 m, 16.4; 5 m, 12.4. Its lower edge falls from the tip to 6.5 m at 15.5 m.
- **Side wings:** one storey, curved in plan along the road. The wall is concave and runs up into the overhanging canopy in one curve. Doorways are framed by rounded ribs. Each wing ends in a pointed fin.
- For the plan use way/284907419, and sheets 4, 8 and 12. For the curves use sheets 13 to 16 and 32. The master scans are about 17,000 pixels wide, at `https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2000/ny2019/sheet/000NNa.tif`.

### Glazing

- **Side windows:** the glass leans outward going up, about 4.4 m over 10 m (D, sheet 13). Upright mullions follow the lean; three level bars cross them.
- **Rear window:** a lying oval, 43.8 m wide, from 1.8 to 10.0 m above the apron (D, sheet 14), about 20 mullions and three level bars, leaning outward.
- **Front window:** low, under the front shell, with two flush pairs of doors (D, sheet 8).
- **Glass:** green-tinted, Vitro Solexia, in black gaskets, P [Architect](https://www.architectmagazine.com/project-gallery/twa-hotel_o/). Mullions read as thin dark lines in 2024.
- **Pane counts differ by what is counted:** 238 panels by the architects, 236 on Wikipedia, 486 panes of glass replaced. Build from the drawings, not from a count.
- **A red "TWA" sign** stands on the rear shell above the oval: about 5 m wide and 1.4 m high (D, sheet 14). It is lit at night ([2019](https://kessiworld.com/saarinen-twa-terminal-hotel-a-photo-gallery/)). The art direction says no airline logos: see the owner's choices.

### Flight tubes

| | North tube, No. 1 | South tube, No. 2 | Basis |
|---|---|---|---|
| Bearing from the head house | 53.7 | 127.5 | O |
| Length seen today | 55.6 m | 70.4 m | O |
| Section, height | 12 ft 0 in (3.66 m) | 12 ft 4 in (3.76 m) | D, sheets 19 and 24 |
| Section, inside width | 16 ft 2 in (4.93 m) | 16 ft 1 in (4.90 m) | D |
| Section, outside width | about 5.5 m | about 5.5 m | D, scaled |
| Underside above ground, near end | 4 ft 6 in (1.4 m) | 4 ft 0 in (1.2 m) | D |
| Underside above ground, highest | 13 ft 2 in (4.0 m) | 11 ft 3 in (3.4 m) | D |

- **Smooth, windowless, off-white cement plaster**, a rounded oval lying on its side, rising in a slight bow away from the head house. Flared concrete columns carry them, about 50 ft (15 m) apart (D, scaled).
- **They are not a mirror pair:** the north one leaves the axis by 30 degrees, the south one by 43.
- Each passes the inner end of its hotel wing and ends at a grey lift tower on Terminal 5's side of the road (A, 2025 photo).
- The drawings show the full tubes of 1962 and 1967. Which columns still stand is UNCONFIRMED.

### Hotel wings

The north one is the Saarinen Wing, the south one the Hughes Wing.

| | Saarinen Wing (north) | Hughes Wing (south) | Basis |
|---|---|---|---|
| Corners, a and b: inner west | -43.4, -86.3 | -31.2, 87.2 | O |
| outer west | -42.6, -102.9 | -29.2, 103.3 | O |
| outer east | 42.3, -52.2 | 41.0, 64.0 | O |
| inner east | 28.1, -44.4 | 28.9, 52.5 | O |
| Radius of the inner and outer curve | 88 and 101 m | 84 and 100 m | O, arcs fit within 0.4 m |
| Centre of the curves, a and b | about -46, 0 | about -40, 3 | O |
| Depth of the glazed block | 16.6 m | 16.2 m | O; A in both photos once the lean is taken off |
| Length of the west end wall | 18.6 m | 18.4 m | A; it stands about 1 m past the glass on each side |
| Roof height above ground | **not found** | 78 ft (23.8 m) | P, [city building footprints](https://data.cityofnewyork.us/resource/5zhs-2jue.json), read 31 December 2026 |

- **Seven storeys and 512 rooms in the two together**, P [the wings' architect](https://lcnyc.com/projects/twa-hotel) and [World-Architects](https://world-architects.com/en/architecture-news/products/the-512-quietest-places-at-jfk).
- **Use 23.8 m for both** until something better is found: the November 2025 photo shows them equally high, by eye.
- **Eight rows of glass:** seven full rows of rooms and a short one along the roof edge. Counted on the north wing in the [November 2020 aerial](https://commons.wikimedia.org/wiki/File:JFK_Terminal_5_aerial_view.jpg) at full size; the short top row shows again in [December 2025](https://commons.wikimedia.org/wiki/File:TWA_Flight_Center_Dec_2025_59.jpg).
- **It agrees with the facade maker:** 2,055 units, each 4 ft 4 in wide and 9 ft 8 in (2.95 m) tall ([US Glass, 2018](https://www.usglassmag.com/glazing-complete-on-twa-hotels-north-tower/)). Seven rows of 2.95 m and a top one of 2.1 m leave a base 1.05 m high under 23.8 m.
- **The wings overtop the shells by about 8 m.** The claim that they are "no higher than the original" ([World-Architects, 2019](https://world-architects.com/en/architecture-news/headlines/twa-hotel-opens-at-jfk)) does not fit these figures or the November 2025 photo.
- **Long curved fronts:** flat grey-tinted glass, floor to ceiling, no opaque bands, with thin upright mullion caps in a warm pale metal. From afar the front reads as near black.
- **End walls:** pale precast concrete, finely fluted upright, the full height, no windows (P the wings' architect; 2025 photo).
- **North roof:** crowded with plant, a power station and cooling gear behind pale screens, along nearly the whole length (A; P [World-Architects](https://world-architects.com/en/architecture-news/building-of-the-week/twa-hotel-at-jfk-airport)).
- **South roof:** plant at the west end; then a bar under a **red roof**; then a pool 63 ft (19.2 m) long ([Interior Design](https://interiordesign.net/projects/beyer-blinder-belle-inc-lubrano-ciavarra-and-stonehill-taylor-propel-eero-saarinen-s-twa-flight-center-into-a-21st-century-hotel/)) along the outer edge; then a white block at the east end. The red roof shows in the 2020 and November 2025 photos.

### On the apron

- **The Constellation**, white with red stripes, stands south of the axis with its nose on bearing 345 (A, 2022 and 2024). It is there in August 2026. It is a Lockheed L-1649A Starliner, N8083H, 35.41 m long and 45.72 m across ([Wikipedia](https://en.wikipedia.org/wiki/Lockheed_L-1649_Starliner), after Francillon).
- A square rink with a blue chequered floor, about 17 m a side, lay north of it in July 2024 (A). It serves as an ice rink in winter. It was gone in [December 2025](https://commons.wikimedia.org/wiki/File:TWA_Flight_Center_Dec_2025_63.jpg), so it is not modelled.

### Position

| Point | Value | Basis |
|---|---|---|
| **Plate where the shells meet, for the app: use this as the origin** | **40.645819, -73.777588** | L across the axis, A and D along it, 1.5 m; with the datum shift |
| The same in NAD83 | 40.645810, -73.777582 | the same |
| First origin, from which this chapter's a and b count, NAD83 | 40.645821, -73.777584 | A and D |
| Front spout, as OSM has it | 40.645782, -73.778067 | O |
| Constellation, middle of the wing, for the app | 40.645644, -73.777085 | A, 0.7 m; with the datum shift |
| Main axis | 84.0 degrees | O, A, good to about 0.5 |
| Ground | 10 ft (3.0 m) | P, city building footprints; datum not stated |

- The first origin was set 41.1 m behind the spout, the distance scaled on sheet 16. It falls within 1 m of where the skylights meet in the 2024 NAIP. The 2022 photo shows that point about 4 m further east, by lean.

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/284907419 | building=hotel, height=13.6, name "Eero Saarinen TWA Terminal Building" | the head house with both side wings **and the flat annexe** towards the Hughes Wing; 7,113 sq m |
| way/736809349 | building=hotel, no height, no name | the Saarinen Wing (north); 1,550 sq m |
| way/736827874 | building=hotel, no height, no name | the Hughes Wing (south); 1,287 sq m |
| way/1556624966 | building=bridge, layer=1 | the north flight tube; 309 sq m |
| way/1556624967 | building=bridge, layer=1 | the south flight tube; 384 sq m |
| **relation/9077350** | building=yes, aeroway=terminal, name "Terminal 5" | a second outline over **three** ways at once: the head house, Terminal 5 (way/284907689) and the Yellow garage (way/284907731) |

- **Hide the five ways.** The Flight Center's entry takes the head house and both tubes, and brings the annexe; the two wings' ids belong to the hotel wings' model.
- **The relation is the trap.** The app's tiles draw the head house, Terminal 5 and the garage from it alone, and hold none of the three ways. The manifest hides the head house's part with `replacesParts`; `replaces` would take all three.
- **The ids are young.** The tubes' numbers are recent, and all five ways were edited in November 2026. The app's building tiles may be older and may lack the tubes, or draw them as part of something else; an id the tiles do not hold does no harm in the list.

| Neighbour that stays | What it is |
|---|---|
| way/284907689 | Terminal 5, height=13.6, wraps round the hotel on the north, east and south-east |
| way/284907731 | Yellow parking garage, west |
| way/1556624971 | Terminal 6, north-west; traced from Esri imagery |

### Materials and colours

| Part | Material | sRGB |
|---|---|---|
| Shells, seen from above | white coating over concrete | warm white; `#E2CBAE` in the low sun of November 2025 |
| Piers and the underside of the front shell | bare or painted concrete with the marks of the boards | `#D8C6B4`, seen through the glass, 2024 |
| Side wings' walls, tubes | smooth off-white plaster | near the shells |
| Head house glass | green-tinted | dark green-grey by day |
| Wings, long fronts | grey-tinted glass, flat and dark | `#32343D` |
| Wings, end walls | pale warm precast concrete | `#F4DBB3` in the same low sun |
| Bar roof | red | `#924C50`, hazy; the true red is stronger |

- The November 2025 colours are warmed by a low sun: take the relation between them, not the values. The Landmarks report calls the paint "a range of cream shades" (1994).

### At night

- **The light comes from inside.** On [20 April 2023](https://commons.wikimedia.org/wiki/File:TWA_Hotel_205658.jpg) the side windows glow warm (`#C2A988`) and the concave walls of the side wings are washed with warm light (`#9B8A70`) from recessed lamps in the canopy. The top of the shell is dark.
- The lighting designer said in an [undated article](https://www.arc-magazine.com/twa-flight-centre-us/) that exterior floodlighting was "still in progress". No later photo shows the shells floodlit: UNCONFIRMED.
- The hotel fronts are dark, with single warm rooms lit at random and fluted end walls faintly lit ([same evening](https://commons.wikimedia.org/wiki/File:TWA_Hotel_205611.jpg)).
- No obstruction lights were found, and the FAA file has no record for the building.

### What a controller would notice

1. The white, winged roof, low and bright, held between two dark curved walls.
2. The dark joints that cut the roof into four.
3. The pale end walls of the hotel, like bookends.
4. The red bar roof and the pool on the south wing: the tower sees that side.
5. From the cab the Flight Center lies 485 m off, 74 m below the eye. It sees the forecourt side, the south shell with its leaning window and the roofs. The Hughes Wing stands to the right and hides the apron and the south tube (I, from the plan).

## Lidar and NAIP to cut from

| | USGS 3DEP | New York City 2017 |
|---|---|---|
| Project | NY_New_York_CMGP_SANDY_LiDAR_15, work unit NY_CMPG_2013 | Topographic and Topobathymetric LiDAR, [report](https://gis.ny.gov/system/files/documents/2023/04/new_york_city_2017_topobathymetric_lidar_report_final.pdf) |
| Flown | 6 August 2013 to 21 April 2014; 2014.2 at the tower (R) | 3 to 17 May 2017 (land) |
| Density | quality level 2; 3.3 returns a sq m at the tower (R) | 8 pulses a sq m planned, 10.75 first returns reached |
| Tile, tower | [18TXK030985](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/NY_New_York_CMGP_SANDY_LiDAR_15/NY_CMPG_2013/LAZ/USGS_LPC_NY_New_York_CMGP_SANDY_LiDAR_15_18TXK030985.laz) | [42172](https://gisdata.ny.gov/elevation/LIDAR/NYC_TopoBathymetric2017/42172.las), with the east part of the base in 45172 |
| Tile, Flight Center | [18TXL030000](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/NY_New_York_CMGP_SANDY_LiDAR_15/NY_CMPG_2013/LAZ/USGS_LPC_NY_New_York_CMGP_SANDY_LiDAR_15_18TXL030000.laz) | [45172](https://gisdata.ny.gov/elevation/LIDAR/NYC_TopoBathymetric2017/45172.las) |
| Whole set | [NY_NewYorkCity](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/NY_NewYorkCity/ept.json) | [NYC Open Data](https://data.cityofnewyork.us/City-Government/Topobathymetric-LiDAR-Data-2017-/7sc8-jtbz) |
| Shows | tower, head house, tubes; **no hotel wings** | the same; **wings not finished** (I: their glass went on in 2018) |

- **Use the 2017 survey first:** three times the density, and newer. It is in New York State Plane, Long Island, US survey feet, NAVD88 (GEOID12B). The USGS one is in metres, UTM 18, NAVD88 (GEOID12A).
- **No public lidar shows the finished hotel wings.** The state's Long Island survey of 2024 stops short of both buildings (tile index asked at both points, 31 December 2026).
- **NAIP:** 2024 is the newest found. The years 2011, 2013, 2015, 2017, 2019, 2021 and 2022 are in the [same catalogue](https://planetarycomputer.microsoft.com/dataset/naip). The 2022 and 2024 photos show the finished wings; the others were not opened.
- **Cut for the briefs** from the four tiles above: the tower's heights and plan, the ground at both buildings, the skin and rims of the shells, both tubes and the side wings' roofs.

### Datum

- The scans, NAIP and the FAA's points are in NAD83. The app's satellite picture is in the world datum of today, WGS84. [The modelling guide](../README.md#two-datums) says how the shift is worked out.
- **At Kennedy the second lies 1.06 m north and 0.50 m west of the first** (EPSG 6319 to 9989, epoch 2020; NOAA's HTDP gives 1.04 and 0.48 m). Positions marked **for the app** have the shift in them.
- **OSM lies between the two here.** Against the 2017 scan its outlines stand 0.65 m north and 0.2 m west at the head house, 0.85 and 0.2 m at the flight tubes, and 0.5 to 0.6 m north at the tower's base. They follow the city's own building footprints within 0.1 to 0.8 m, not a satellite picture.
- **So an OSM figure that joins scan figures is first moved 0.7 m south and 0.2 m east,** in the briefs' frame u + 0.1 and v - 0.7. Then the whole frame moves by the datum shift. The hotel wings, which no scan shows, are moved the same way, since they come from the same map.
- NAIP lies on the scan: the tubes and the shells' rims coincide within about 0.5 m once the lean is taken off. So the Constellation, placed from NAIP, keeps its place beside the shells.

## Where the sources disagree

| Figure | Values | Use | Why |
|---|---|---|---|
| Tower height | 320 ft (97.5 m), architect; 321 ft, [3D Warehouse](https://3dwarehouse.sketchup.com/model/24b0630531606d35c8d6725d8c103d3f); 322 ft, SkyscraperPage; 97.8 m, Structurae; 323 ft (98.5 m), FAA; 84.9 m, OSM and the city | 97.8 m to the radome's top, 98.5 m to the whips | lidar and architect agree within 0.3 m; the FAA counts the whips; 84.9 m matches no part of the top |
| Tower's ground | 3.71 m, lidar; 15 ft (4.6 m), FAA file, 338 less 323; 13 ft (4.0 m), city | 3.71 m | measured on the spot |
| Eye height | 98.5 m bundled; 94.5 m in fields.csv; 89.0 m first here; 89.9 m from the published total | 90.2 m | the scans show the coping at 88.95 m, so 89.0 m sees only concrete, and from 89.9 m the coping hides part of the Flight Center |
| Tower built | 1992, architect and Skyscraper Center; 1992 to 1995, Structurae; full FAA use in October 1994, Wikipedia | 1989 to 1992 | the architect's own page |
| Shell crest | 15.8 m, 1962 fact sheet; 16.4 m, HABS elevation; 23 m, Wikipedia; 24 ft, city; 13.6 m, OSM | 16.4 m | both scans and the drawings; 23 m is an overhang misread as a height |
| Shell span | 309 ft, HABS; 310 ft, thesis; 315 ft, Wikipedia; 322 ft, [Metropolis](https://metropolismag.com/projects/eero-saarinen-twa-flight-center-restoration/) | 309 ft (94.2 m) | written on the measured drawing; NAIP gives about 92 m |
| Shell depth | 220 ft, thesis; 222 ft, Metropolis; 67.6 m, HABS scaled; 68 to 72 m, NAIP | 67.1 m | NAIP stretches the raised rim by lean |
| Shell, spout to rear rim | 67.6 m, HABS; 69.3 m, lidar | 67.8 m | the last 1.5 m of returns lie 1 m under the spout's edge, so they are not the shell |
| Whole width | 490 ft (149.4 m), 1962; 154.2 m, OSM | 154.2 m | the outline fits the NAIP photo within 1 m |
| Shell thickness at the middle | 40 in, Wikipedia; 44 in, ENR and thesis | 44 in | two technical sources |
| Tube lengths | 232 and 272 ft, HABS text; 254 and 317 ft summed on sheets 19 and 24; 55.6 and 70.4 m, OSM | OSM | the others are the tubes before they were cut |
| Hotel storeys | 6, plan of 2016; 7, architects; 9, a guest; 14, [Hotel Business](https://hotelbusiness.com/ready-for-takeoff-twa-hotel-opens-at-new-yorks-jfk/) | 7 storeys, 23.8 m, eight rows of glass | 14 is both wings added up (I) |
| North wing's depth | 16.6 m, OSM; about 18 m, NAIP | 16.6 m for the glass, 18.6 m for the end wall | the 18 m was the end wall, which stands proud of the glass |

## Rulings

- **Owner:** the current tower; the Flight Center with its tubes and both hotel wings; the red "TWA" sign in plain letters, lit at night, as an exception to the rule against airline logos; the Constellation in plain metal, without the airline's paint; the wings' 23.8 m from the city's open data, with credit to the city.
- **Orchestrator:** the HABS drawings count as a measured source; the radome is built as it stands today.
- **Bridge to Terminal 4:** its far end must meet a building OSM draws at 29.7 m.
- **The tower's violet light** is one night's evidence and is left out; the red lamps and the red light on the radome stay.

## UNCONFIRMED

- Tower: published cab floor and eye height (not found); the cab's two unseen main sides; the bulge's pane count, about fourteen along the front; whether the red lamps flash; whether the violet light is usual; the radome after March 2027; the shaft's 60 and 330 sides close up.
- Flight Center: the annexe's height and use; the forecourt after the road works; exterior floodlighting; which tube columns stand; the red of the bar roof.
- Hotel wings: the north wing's height, the heights of the roof plant.
- Both: what the app's building tiles draw for the listed ids, and the terrain height the app draws.
- Several web pages were read only as search extracts, among them Structurae, US Glass, SkyscraperPage, World-Architects, Metropolis, Architect and the 2024 FAA report. The HABS catalogue page refuses a direct fetch; its drawings and text were downloaded.
- Anything changed after August 2026 at the Flight Center and October 2026 at the tower.

## Licences and credits

| Source | Terms | Credit line |
|---|---|---|
| NAIP | public domain; credit asked for | USDA Farm Production and Conservation - Business Center, Geospatial Enterprise Operations |
| USGS 3DEP lidar | US government work, public domain | U.S. Geological Survey, 3D Elevation Program |
| New York City lidar 2017 | open data of the city, handed out by the state; [no warranty](https://opendata.cityofnewyork.us/overview/), no licence text found | City of New York, Office of Technology and Innovation; NYS ITS Geospatial Services |
| FAA obstacle file and orders | US government work, public domain | Federal Aviation Administration |
| HABS NY-6371 | [no known restrictions](https://www.loc.gov/pictures/item/ny2019/) on material made by the US government; the sheets ask for this credit when reproduced | Historic American Buildings Survey, National Park Service, the delineator's name, the date of the drawing |
| OpenStreetMap | ODbL | © OpenStreetMap contributors |
| City building footprints | open data, no warranty; the [site's terms](https://www.nyc.gov/main/terms-of-use) reserve rights in its content | City of New York |

- **Photos are reference only and are not committed.** Those from Wikimedia Commons keep their own licences: Antony-22, Rehman Abubakr and Mike Peel, CC BY-SA 4.0; Superbass, CC BY-SA 4.0; Ad Meskens, CC BY-SA 3.0; Quintin Soloviev, CC BY 4.0; Jason Scott, CC BY 2.0; w_lemay, CC0. The licences of the photos added for the briefs stand on their Commons pages and were not read. The night photo is Joe Pries's own, all rights reserved, and the newsletter is the Port Authority's.
- Not used for any measurement: Esri, Google and Bing imagery.

## References

| Link | Shows | Date |
|---|---|---|
| [Tower at night, Joe Pries](https://www.joepriesaviation.net/photoalbum/displayimage.php?album=3&pid=17086) | **newest view of the top**: red radome, lamps, violet light, cab glow | posted 6 October 2026 |
| [Port Authority newsletter](https://www.portauthoritybuilds.com/content/dam/redevelopment/jfk/general/newsletters/Compressed%20JFKR%20Newsletter%2019th%20Edition.pdf.coredownload.pdf) | **newest aerial of both**, first page | photo August 2026 |
| [Tower from Terminal 4, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:At_New_York_City_2024_155.jpg) | the whole tower square on; the source of the F heights | 10 March 2024 |
| [Tower from the ramp, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:ControlTowerJFK-July2012-01.JPG) | **front and base building in sun**, true colours | 16 July 2012 |
| [Tower from the north-west, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:JFK_Airport_Tower_02.JPG) | **cab close up**, rear block, radome, whips | 13 April 2012 |
| [Tower from the hotel roof](https://commons.wikimedia.org/wiki/File:View_from_Pool_Deck,_TWA_Hotel,_John_F._Kennedy_International_Airport,_Jamaica,_Queens,_New_York_City,_NY_-_48581104626.jpg) and [with the mast on the shaft](https://commons.wikimedia.org/wiki/File:View_from_Pool_Deck,_TWA_Hotel,_John_F._Kennedy_International_Airport,_Jamaica,_Queens,_New_York_City,_NY_-_48581173056.jpg) | the view between the two buildings | 3 August 2019 |
| [Flight Center from the air, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Flight_around_New_York_City_2025d.jpg) | **whole hotel from the south-west**: roofs, end walls, tubes | 20 November 2025 |
| [Terminal 5 from the air, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:JFK_Terminal_5_aerial_view.jpg) | the hotel from the south | 16 November 2020 |
| [Entrance from inside, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:2024-11-22-TWA_Flight_Center-0916.jpg) | front glass, piers, skylights | 22 November 2024 |
| [Side wing at night, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:TWA_Hotel_205658.jpg) | glow of the side window, canopy lamps | 20 April 2023 |
| [Hotel end wall at night, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:TWA_Hotel_205611.jpg) | fluted end wall, lit rooms, red roof | 20 April 2023 |
| [Constellation and rear shell](https://commons.wikimedia.org/wiki/File:Constellation_Starliner_Airplane_at_TWA_Hotel_JFK_Airport,_New_York_City_20190521-jag9889.jpg) | **the airliner side on**, the sign on its frame, a skylight | 21 May 2019 |
| [Apron, tubes and wings, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:TWA_Flight_Center_Dec_2025_62.jpg) | **newest close views** (numbers 59 to 66): tube collar and columns, glass and end wall, rear window, airliner | 13 December 2025 |
| [Flight Center at night, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:TWA_Hotel_205626.jpg) | forecourt side lit | 20 April 2023 |
| HABS sheets [4](https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2000/ny2019/sheet/00004a.tif), [13](https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2000/ny2019/sheet/00013a.tif), [14](https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2000/ny2019/sheet/00014a.tif) | plan and the four elevations | before Terminal 5 |
| HABS sheets [16](https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2000/ny2019/sheet/00016a.tif), [19](https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2000/ny2019/sheet/00019a.tif), [24](https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2000/ny2019/sheet/00024a.tif) | long section, both tubes | the same |
| [HABS text](https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2000/ny2019/data/ny2019data.pdf) | description and history | the same |
| [Tower's architect](https://web.archive.org/web/20120223141137/http:/www.pcfandp.com/a/p/8412/s.html) | areas, heights, the parts' names | page of 2012 |
| [Landmarks Preservation Commission](http://s-media.nyc.gov/agencies/lpc/lp/1915.pdf) | structure, glass, paint | 19 July 1994 |
