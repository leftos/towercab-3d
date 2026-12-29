# KSFO modelling dossier

The control tower (in service since October 2016), the International Terminal, Terminal 1 with Boarding Areas B and C, the Superbay hangar, Terminal 2 with Boarding Area D, Boarding Areas G and A, the Grand Hyatt hotel, and the United maintenance hangars. Issues TC3D-466 (Model KSFO scenery), TC3D-697 (Terminal 1), TC3D-698 (Superbay hangar), TC3D-699 (Terminal 2), TC3D-700 (Boarding Areas G and A), TC3D-701 (Grand Hyatt hotel) and TC3D-702 (United maintenance hangars).

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **A** is measured on the aerial, **F** is estimated from a photo scaled by the lidar, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_CaliforniaGaps_3_B23](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_CaliforniaGaps_3_B23/ept.json), points over the terminals flown between 18 September and 28 November 2023. Solid roofs are good to about 0.1 m in height and 0.3 m in plan. Vertical faces, glass and whip antennas return few points.
- **Aerial**: [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), Vantor image of **19 March 2026**, 0.34 m pixels, stated accuracy 8.5 m. It is the newest straight-down view. [Oblique aerial photos of 19 September 2026](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_01.jpg) are newer.
- **Heights** are metres above local ground. Ground is 3.0 m at the tower (2.9 airside, 3.2 kerbside) and 2.5 m at the International Terminal, in the lidar's own datum (NAVD88 by 3DEP practice). Add the ground figure to get elevation.
- **OSM** ids, tags and geometry were read from Overpass on 23 December 2026.
- **From the chapter "Terminal 1" on**, nothing is measured on Esri, Google or Bing pictures. There **N** is read in a NAIP aerial photo and **M** is measured in a photo whose camera was solved; the cameras are under "Silhouette check".
- **NAIP** is the federal aerial photo program, public domain, 0.6 m pixels: [20 May 2024, terminals](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/37122/m_3712229_ne_10_060_20240520.tif) and [the same day, hangar](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/37122/m_3712221_se_10_060_20240520.tif). High roofs are drawn too far east, a roof 17 m up by about 7 m, so no position is taken from them. They show surfaces and what lies on a roof.
- **The three new buildings** use the same lidar. Its flights here were on 18 and 21 September and 26 and 28 November 2023. Each has its own zero height, given in its chapter.
- **OSM for those three** was read on 26 December 2026.

## Control tower

### Present state

- Newest imagery: aerial of 19 March 2026; close photos of [2 June 2025](https://commons.wikimedia.org/wiki/File:SFO_-_June_2025_-_Sarah_Stierch_02.jpg) and [12 August 2025](https://commons.wikimedia.org/wiki/File:2025-08-12_09_12_06_View_of_AirTrain_SFO%27s_Terminal_2_station_and_the_control_tower_at_San_Francisco_International_Airport_in_San_Mateo_County,_California.jpg).
- No rebuild, re-cladding or rename of the tower was found. The 2025 photos match the 2016 photos in form and cladding.
- The old tower on Terminal 2 is gone: demolition was [due to start in January 2017](https://airportimprovement.com/article/san-francisco-intl-makes-design-statement-new-control-tower/), and the lidar shows nothing above 23.4 m at its site. Photos taken before then still show it.
- South of the tower, the last phase of Harvey Milk Terminal 1 [opened on 17 June 2024](https://www.flysfo.com/about/media/press-releases/sfo-opens-final-phase-harvey-milk-terminal-1). Photos from before then show an older Terminal 1 front beside the tower.

### Dimensions

| Part | Value | Basis |
|---|---|---|
| Overall height, without antennas | 67.4 m (221 ft) | P [FAA](https://www.aviationpros.com/airport-business/airport-infrastructure-operations/airports-municipalities/press-release/12268066/federal-aviation-administration-san-francisco-international-airport-dedicate-new-airport-traffic-control-tower); L gives 67.5 m at the roof rim's high side |
| Top of the highest antenna the lidar caught | 71.1 m | L; the tallest whip scales to about 72 m, F |
| Cab roof rim | circle, 15.4 m diameter | L |
| Cab roof tilt | rim 67.5 m on the south-east side, 66.3 m on the north-west, about 4.5 degrees | L |
| Cab roof deck, sunk inside the rim | 65.8 m | L |
| Cab fascia, sloping in and down from the rim | foot level at 64.8 m, so 2.7 m deep on the south-east side and 1.5 m on the north-west; in by about 1.0 m | M |
| Cab glass | 24 panes without mullions, leaning out 25 degrees from the sill | P [HNTB](https://www.architectmagazine.com/project-gallery/sfo-airport-traffic-control-tower_o/) |
| Cab glass height | 2.7 m along the pane (HNTB) or 3.35 m ([ENR](https://www.enr.com/articles/40307-airporttransit-best-project---sfo-replacement-airport-traffic-control-tower)) | P; the level window heads and the sill give 2.76 m all round, M, which fits HNTB |
| Cab glass sill | 62.3 m, radius about 5.4 m | F |
| Crown rim, the top of the flared shell | circle, 24.1 m diameter, 61.2 m on the south-east side and 59.4 m on the north-west | L |
| Shell diameter at 55, 50, 45, 40, 35, 30 m | 20.05, 17.0, 14.35, 12.4, 11.0, 10.2 m | M |
| Shell diameter at 26, 20, 17.7 m | 10.0, 10.4, about 10.8 m | L, circles fitted to 50 to 110 returns each |
| Base building roof | 14.5 m | L |
| Base building plan | about 52 by 41 m, long side on bearing 28 | L; three storeys and 44,000 sq ft, P HNTB |

- The shell narrows from the crown to a waist about 26 m up, then widens a little into the base roof.
- **Notch**: the shell is a ring open on the landside. The opening runs from bearing 261 to 335 at the crown, 265 to 331 at 45 m and 274 to 322 at 30 m (M). Its flat back, the ribbon, stands 5.75 m from the shell's axis at the crown, 4.6 m at 44.5 m and 4.35 m at 29.5 m (L), so it is set back 0.4 m or more behind the shell's edge at every height.
- **Crown deck** (L): the rim is a parapet about 0.7 m wide. The two landside lobes lie about 1.5 m below it. A strip 7 m wide between them, from the ribbon to the cab, is level with the rim at the ribbon and rises about 0.8 m.
- **Glass ribbon** in that notch: 147 ft (44.8 m) tall, P FAA. That is the whole distance from the base roof to the crown. Its glass is 7.2 m wide at the top, 5.0 m at 50 m, 4.1 m at 45 m, 3.5 m at 40 m and 2.9 m at 30 m, in two columns of panes with two rows to a ring, 1.25 m each (M).
- **Shell panels**: about 1,500 of them, P [Metal Construction News](https://www.metalconstructionnews.com/?p=1923). Ring joints are 2.49 m apart (L, M). There are 60 upright joints round a full circle; they lean one panel for each ring climbed, about 2.4 degrees a metre, towards decreasing bearing (M).
- **Louvre slots**: dark leaning slots under the crown, one panel wide and three rings high, 49.5 to 56.95 m up (M), two of them ending in a window. One long slot runs down the lower airfield side. The [airfield-side photo](https://front.global/project/sfo-control-tower/) shows five in the upper row. The full count is UNCONFIRMED.
- **Antennas**: about a dozen whips round the cab roof, 2 to 5 m tall, with cameras and small dishes between them (August 2025 photo).
- **Crown rim plane**: fitted again through 905 returns, it lies 60.27 m above ground over the shell's axis and tilts 5.0 degrees; the ends in the table give 4.3.
- [Aviation Pros in 2015](https://www.aviationpros.com/article/12146472/sfos-air-traffic-control-tower) gives 231 ft. The FAA figure and the lidar agree on 221 ft, so 231 is not used.

### How the photos were measured

**M** marks figures measured on 23 December 2026, while the model was built. They replace estimates that scaled a photo by eye.

- **Lidar**: all 33,000 returns within 16 m of the axis were read again. The survey caught two ring joints that stand out from the skin, at 29.5 m and 44.5 m, as full outlines of the shaft with its notch.
- **Cameras**: the place, direction and lens of three photos (2 June 2025, 12 August 2025 and Front's view from the south) were solved by fitting the lidar's crown rim and cab roof rim to their pixels, and for Front's also the two ring joints. The errors are 1.5 to 2.5 pixels, about 3 to 10 cm at the tower.
- **Points**: each pixel was then followed back to the shell, the ribbon or the cab. Joint heights agree within 0.2 m between the photos. Widths from the August photo and from Front's airfield view agree within 0.25 m.
- **Check**: stills of the model from the solved cameras lie on the photos to within about 0.2 m for the June photo and the south one, and 0.4 m for the August one.

### Position

| Point | Latitude, longitude | Basis |
|---|---|---|
| Shell axis at ground level: use this as the origin | 37.615903, -122.383819 | L |
| Cab roof centre | 37.615878, -122.383762 | L |

The cab sits 5.6 m from the shell axis towards bearing 118. The main axis is therefore 118 (airfield) to 298 (glass ribbon). The aerial shows the top displaced by lean, so do not place the tower from it.

### Eye height

**The bundled 74.7 m is wrong for eye level. Use 63 m above ground (about 66 m elevation).** The estimate is good to about 1 m.

- 74.7 m is 245 ft, which is the FAA obstacle file's height for this tower: record 06-323169, 245 ft above ground, 258 ft above sea level, in the [Daily DOF](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP). It is a clearance height with accuracy code 4D (50 ft vertically), above even the antennas the lidar caught.
- Cab floor, first way: HNTB counts 343 steps from Level 1 to the cab. At 178 mm a step (I, the usual code maximum) that is 61.0 m above Level 1.
- Cab floor, second way: the glass sill is at 62.3 m (F). With a sill 0.9 m above the floor (I) the floor is at 61.4 m.
- Eye: the FAA sets observer height at 5 ft (1.52 m) above the cab floor for siting, in [Order 6480.4C](https://www.faa.gov/documentLibrary/media/Order/Order_6480.4C.pdf). 61.4 + 1.5 = 62.9 m.
- No published cab floor or eye height for this tower was found, so both stay derived.
- **A third way agrees:** the inside of the cab as DN built it has its sill 0.87 m over the floor, which puts the floor at 61.43 m and the eye at 62.95 to 63.0 m.
- **The eye does not stand at the cab's centre:** a column fills it (next section). It stands 2.2 m from the cab roof centre above, on bearing 70, by the owner's ruling. The view is 270 degrees by HNTB and ENR, 235 by the FAA.

### Inside the cab

- **A dark column stands in the middle of the room,** from the desks to the ceiling, with screens hung round it: third picture of [KQED, October 2016](https://www.kqed.org/news/11133894/sfo-cuts-ribbon-on-new-air-traffic-control-tower). Its size there is not measured.
- **The panes butt together with a dark strip 0.02 to 0.033 m wide,** no posts and no mullions: fourth picture of the same page, with the camera solved on three joints. The horizon misses that camera by about 55 pixels, so no height is taken from it.
- A grey pipe about 0.03 m thick runs beside one joint there, and beside one in the preview picture of SFO's film "Inside SFO New Control Tower". How many there are is UNCONFIRMED; the owner ruled them out of the model.
- The ceiling has dark tiles in a pale grid, with downlights and a ring of small spotlights at the windows. Transparent blue shades hang before the panes.
- The controllers' working area is 650 square feet (60 square metres), P [FAA](https://www.aviationpros.com/airport-business/airside-operations-area/press-release/12268072/federal-aviation-administration-faa-faa-sfo-dedicate-new-airport-traffic-control-tower). The glass foot encloses 89, so a wide ledge between desks and glass is likely (I).

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/462265110 | building:part=yes, height=60, layer=1 | the shell as a plain 19.5 m cylinder from the ground |
| way/554547693 | building:part=yes, man_made=tower, min_height=60, height=67.36, name "San Francisco International Airport Control Tower" | the cab as a 15.7 m cylinder, about 4 m north-west of the real one |
| way/60500080 | building=transportation, name "Terminal 2", height=20, levels=4 | all of Terminal 2 **and most of the tower's base building**; 29,150 sq m |
| way/550704743 | building=yes, aeroway=terminal, height=20, min_height=5 | the airside walkway from Terminal 2 past the tower to Terminal 1, with the base building's east strip; 1,191 sq m |
| relation/17538425 | building=transportation, name "Harvey Milk Terminal 1", height=20 | Terminal 1; touches the base building on the south-west |

- **Hide** way/462265110 and way/554547693 only.
- **Overlap**: way/60500080 and way/550704743 are tagged 20 m but the base roof is at 14.5 m. Drawn at their tags, they bury the base roof and the lowest 5.5 m of shell and ribbon. Hiding way/60500080 to cure that removes all of Terminal 2.
- **No longer there**: way/550704745 (building:part, height=40) is the old tower's block on Terminal 2. The lidar median there is 19.2 m, so 40 m is stale.

### Materials and colours

Hex values are judged from photos under mixed light, not measured colour.

| Part | Material | sRGB |
|---|---|---|
| Shell and cab fascia | 4 mm aluminium composite in custom "SFO Silver", satin metallic, P Metal Construction News | `#B4B9BE` in sun, `#7E8A96` in shade |
| Notch cheeks | horizontal ribbed metal, darker | `#5A626B` |
| Ribbon glass | translucent blue-green, dark mullions | `#6F9CA3` |
| Cab glass | dark green-blue | `#0F2F3A` |
| Louvre slots | dark grey | `#39424F` |
| Base building roof | white membrane | `#F0F0EC` |

### At night

- The ribbon glows over its full height from LEDs behind it. The resting colour is a soft blue, P [Front](https://front.global/project/sfo-control-tower/); about `#9CCBFF` in Front's dusk photo.
- The colours are programmable and change for holidays and teams, P [Airport Improvement](https://airportimprovement.com/article/san-francisco-intl-makes-design-statement-new-control-tower/). Blue is the safe default.
- The shell is not lit in the dusk photos. The cab is dark.
- The obstacle file lists the tower as lit red. Where the lamps sit is UNCONFIRMED; the cab roof rim is the likely place.
- A [dusk photo of 29 April 2018](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_-_April_2018_%280463%29.jpg) shows the ribbon in a stronger blue, about `#4A90F0`. No later night photo was found, so today's colour programme is UNCONFIRMED.

### What a controller would notice

1. The cab is off-centre: pushed 5.6 m towards the airfield, over the edge of the shell.
2. The landside is split open from crown to base, with the glass ribbon set back between two cheeks.
3. The torch flare: more than twice as wide at the crown as at the waist, with a curved profile, not a cone.
4. Both the crown and the cab roof tilt, high on the airfield side.
5. The panel joints and dark slots lean and spiral.

## International Terminal

Renamed for Senator Dianne Feinstein; it opened in December 2000.

### Present state

- Newest imagery: [aerial photos of 19 September 2026](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg), looking west; aerial of 19 March 2026; [Webcor's project photos](https://www.webcor.com/projects/sfo-international-terminal-building-itb-roof-upgrade-project), undated on the page and uploaded about June 2026 by their file ids.
- **The roof is new, and older pictures are wrong for it.** A project [launched in May 2024](https://www.flysfo.com/about/media/press-releases/sfo-launches-project-upgrade-roof-senator-dianne-feinstein-international) replaced the roofing, added solar panels and restored the exterior steel and mullion caps. The old roof was dark grey; the new one is white with black panels.
- The west front stood behind scaffolding in four phases. The March 2026 aerial shows none that can be made out, and both wings are finished. SFO [expected completion in mid-2026](https://www.flysfo.com/about/media/press-releases/sfo-celebrates-quarter-century-international-terminal). The September 2026 photos show the finished white roof and no scaffold on the roof or the east side; the west front is out of view.
- No completion notice was found, so the finish is UNCONFIRMED. Model it without scaffolding.
- The new Terminal 3 connector is going up against the north-east corner; see "Where the building ends".

### Local frame

Positions below use metres in a frame with its zero at 37.615550, -122.389250. **u** runs along the building towards bearing 162.8 (south), **v** across it towards 72.8 (east, the garage side). The road front faces 252.8.

### Dimensions

| Part | Height above ground | Plan | Basis |
|---|---|---|---|
| Main roof, whole | 33.8 to 40.9 m | 255 by 65.7 m, u -131.5 to 123.6, v -57.0 to 8.7 | L |
| Wing crests | 40.1 m | at u -68 and 61 | L |
| Low points where the wings meet the centre span | 35.8 m | at u -31 and 24 | L |
| Roof tips, north and south | 33.8 m | | L |
| Centre skylight ridges | 40.9 m, valleys 38.8 m | five, 12.2 m apart | L |
| Great hall | up to 25 m (83 ft) inside | 215 by 64 m (705 by 210 ft) | P [SEAONC](https://legacy.seaonc.org/structure/sfo-international-terminal/) |
| Office block behind the hall | 30.9 m | 214 by 29 m, v 9.6 to 38.5 | L |
| Plant boxes on it | 34.0 m | four, in a line at v 10 to 19 | L |
| Two service cores | 35.6 m, tops 36.9 m | 8.3 by 14 m each, v 31.4 to 45.4, at u -74 and 66 | L |
| East terrace, with a concave curved edge | 18.2 m | v 38 to about 51 in the middle, 74 at the ends | L |
| AirTrain station roofs, north and south | 25.7 m | 15.4 by 113 m and 15.3 by 117 m | L |
| Departures road | 13.3 m | v -57 to -85 | L |
| Kerb canopy | 19.0 m | front edge at v -54.5 | L |

- The FAA obstacle file gives this roof 131 and 132 ft (40 m) above ground (06-035315 and 06-035316), which matches the lidar.
- [SOM](https://www.som.com/projects/san-francisco-international-airport-international-terminal/) gives a building height of 144 ft (43.9 m). Its base level is not stated and it does not fit the lidar, so it is not used.
- Overall roof length is published as 860, 840 and 820 ft. The lidar's 255 m is 837 ft.

**Trusses**, P [Modern Steel Construction, 1999](https://bpb-us-e1.wpmucdn.com/blogs.rice.edu/dist/4/872/files/2023/08/AISC_Modern-Steel-Construction-1999_v10_Wings-of-Isolation_Mokha-and-Lee.pdf):

- Five parallel lines run the length of the roof, 12.2 m apart, at v -48.5, -36.3, -24.1, -11.9 and 0.3 (L). The western line stands outside the glass wall.
- Each line has two balanced wing trusses and a centre "football" truss. Centre truss 54.9 m between hinges; inner cantilever 30.5 m; back span between the paired columns 24.4 m; outer cantilever 42.7 m.
- Depth is up to 8.8 m over the back spans and 7.0 m in the centre truss. Verticals and diagonals are 6.1 m apart. Chords are 305 to 508 mm steel tube.
- **20 columns**, four to a line, at about u -86, -62, 54 and 78 (I, from the spans above centred on the lidar roof). They are round-cased, narrowing to a ball joint under the truss.

**West front**, P [SOM](https://www.som.com/?p=44104): a light shield 40 ft (12.2 m) tall of aluminium with thin horizontal glass bands runs along it. Under the centre truss it gives way to patterned white-dot glass. Clear glass fills the space above, up to the roof.

- The centre section carries the letters "SAN FRANCISCO INTERNATIONAL" in one line across the glass.
- The glass wall itself stands at about v -45 (OSM), so the roof overhangs it by about 12 m. Main mullions are 12.2 and 18.3 m apart, P Modern Steel Construction.
- Each roof end beyond the glass, about 19 m long, is an open louvred trellis, not solid roof.

**Roof surface** (A and Webcor's photos): four long strips of black solar panels on each wing, lying between the five truss lines, cut across by white walkways. A narrow glazed skylight follows each truss line. Five pointed-oval skylights of blue-green glass fill the centre. The office block carries panels too.

### East side, the one the tower sees

Read from three sources that agree: a [departing-flight photo of 9 September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG), looking roughly south-west over Terminal 2 with the whole east side in view; [aerial photos of 19 September 2026](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg), looking west; and the 2023 lidar, whose returns show where panel stops and glass starts.

The roof project did not change the east walls: the 2023 lidar and the photos before, during and after it show the same bands. In September 2025 hoists and scaffold towers stood against the office block. In September 2026 none can be seen, so leave them out.

**It steps back in three tiers**: the curved terrace block in front, the office block behind it, and the hall's glass strip and roof edge above that.

**Terrace block**: two main levels standing on columns over an open service yard. Its curved face, from the ground up (L, checked on the photo):

| Height | What it is |
|---|---|
| 0 to 7.0 m | open, dark; round columns at about u -57, -25, -5, 17, 31 and 49, closer together towards the ends |
| 7.0 to 8.5 m | white panel band |
| 8.5 to 12.6 m | one continuous blue-green glass band, with rails at 9.2, 10.7 and 12.2 m |
| 12.6 to 15.2 m | white panel band, ending in a narrow ledge |
| 15.2 to 18.1 m | set-back strip in deep shadow, grey-brown with a few darker glass patches |
| 18.1 m | thin pale roof edge, oversailing the strip |

- The bands run unbroken along the whole curve, u -104 to 100. The last 6 m or so at each end is solid white.
- The edge's plan, u then v: -108, 74.4; -80, 63.3; -60, 57.4; -40, 53.5; -20, 51.3; -4, 50.8; 20, 52.0; 40, 54.9; 60, 59.5; 80, 65.9; 100, 74.4 (L).
- The terrace deck is brown-grey. No railing shows in the photos.

**Office block**: its face is at v 38.4, from 18.2 to 31.4 m. The two service cores cut it into three lengths. Each length is a white frame round a sunken-looking panel:

| Height | What it is |
|---|---|
| 18.2 to 19.9 m | recess in shadow, dark openings between paler lengths |
| 19.9 to 21.7 m | white band |
| 21.7 to 27.0 m | plain mid-grey field, no windows |
| 27.2 to 29.2 m | one long dark window strip, with a pale sill and a rail at 28.6 m |
| 29.2 to 31.4 m | white band and parapet |

- The grey field and the window strip share the same ends: u -105 to -87 north, -62 to 55 in the middle, 79 to 97 south. Between those ends and the cores or corners the wall is solid white, 6 to 9 m wide.
- So the tower sees **one** window strip on the offices, not a stack of floors. How many floors lie behind the grey field is UNCONFIRMED.
- The north end wall carries a matching strip at the same height (September 2025 photo).
- Mullions in the strip are too fine for any image found: spacing UNCONFIRMED.

**Service cores**: white shafts from the terrace to 36.9 m, standing 7 m forward of the office face, to v 45.4. A tall dark glass slot runs their full height on the east face, split by three or four white bars; its width, about 3.6 m, is measured on the September 2025 photo. Low dark-grey boxes with pale tops stand on the terrace at both sides of each core: 8 by 13.4 m, 21.8 m high, at u -87 to -79, -69 to -61, 53 to 61 and 71 to 79 (L).

**Glass strip under the roof edge**: the hall's east wall stands at v 7.6, about 1 m inside the roof edge.

- It is glass from the office roof up to the curved roof, so its top follows the three arches: tallest under the wing crests, almost nothing at u -31 and 24.
- Uprights are 6.1 m apart, with level rails at 34.1 and 36.9 m (L).
- The four plant boxes hide its lower part. From the east the glass shows above 34 m, up to about 39.5 m at the crests, as a dark grey-green band under a thin pale roof edge.
- The plant boxes read as grey walls with bright white tops, at u -105 to -92, -56 to -19, 11 to 48 and 84 to 97 (L).

**Blocks G and A, east ends**: white panel walls with two long window strips one above the other, and a recessed dark glass top storey under a flat roof edge. Block G's lower strip has a larger blue-green pane.

An oblique 3D view dated October 2023, before the project, is on page 6 of [SFO's concept deck](https://www.sf.gov/sites/default/files/2024-02/240214_CDRC_CONCEPT_PHASE.pdf). Use it for shape only, since it shows the old roof.

### Position

| Point | Latitude, longitude |
|---|---|
| Centre of OSM relation/14273628: use this if the model fills that footprint | 37.615621, -122.389227 |
| Centre of the main roof | 37.615520, -122.389525 |
| Centre of the office block | 37.615648, -122.389003 |

Main axis: 162.8 (or 342.8), fitted to both long roof edges to within 0.02 degrees.

### Where the building ends

**North, Boarding Area G.** The terminal ends at u -134, the outer edge of the AirTrain corridor. The long flat block beyond it (u -134 to -173, v -49 to 98, roof 28.9 m, lower step 24.6 m) looks like part of the terminal but in OSM it belongs to Boarding Area G.

**South, Boarding Area A.** The mirror image: the terminal ends at u 126 and the matching block runs from u 126 to 165.

**AirTrain.** The International Terminal G and A stations are inside the terminal's footprint, in the slots between the hall and those two blocks. The guideways leave west at v -71, where way/221663595 (the BART and Garage G station) begins, and leave east at v 74.

**Terminal 1, at the south-east corner.**

- A narrow link at u 164 to 170, v 98 to 107, roof 17.2 m, joins Block A to Terminal 1. It is the walkway [opened on 25 May 2021](https://www.flysfo.com/media/press-releases/next-phase-harvey-milk-terminal-1-opens-sfo). Terminal 1 begins at v 107. Elsewhere there is about 12 m of open ground between them.
- A second, lower connector follows the south guideway from v 72 to 116, then way/1071760371 carries it into Terminal 1.
- Everything on the Terminal 1 side of that line is the rebuilt Harvey Milk Terminal 1, finished in June 2024: white roof, solar panels in curved rows. Older photos show the former South Terminal there.

**Terminal 3, at the north-east corner: a building site.**

- The March 2026 aerial shows bare ground and cranes between Block G and Terminal 3. The old Terminal 3 west end is stripped, with new dark roofs reaching west of its old outline.
- An interim walkway (way/550704742 and way/1339740188) runs round the site from Block G to the Boarding Area F rotunda. A second (way/1339740182) runs from Terminal 3 East to the rotunda. Both were still standing in September 2026.
- The low connector along the north guideway, v 72 to 135, was still there in March 2026. SFO now [sends people walking to the International Terminal outdoors](https://www.flysfo.com/about/construction/terminal-3-construction) (page dated 19 October 2026), so its present state is UNCONFIRMED. The new frame hides it in the September 2026 photos.
- The Terminal 3 AirTrain station (way/220838193) has been [closed since 4 November 2025](https://www.flysfo.com/about/media/press-releases/sfo-outlines-changes-coming-next-phase-terminal-3-west-project) until 2027. It was still standing in September 2026.
- **The Courtyard 4 Connector (C4C)** will fill the gap, centred near 37.6173, -122.3884. Its [November 2025 drawings](https://media.api.sf.gov/documents/251117_CRDC_CD_Phase_III_C4C.pdf) give a roof 38.2 m and a plant room top 44.3 m above ground, taller than the International Terminal, with a lower wing along Block G's end.
- SFO plans to open the main expansion in autumn 2027 and the six-storey building in early 2028. **It is now going up.** The [19 September 2026 photo](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_01.jpg) shows its steel frame and first decks filling the corner against Block G, with columns standing above them and a crane.
- The top deck then sat a little below Block G's roof, so roughly 18 to 24 m up (F). Its height in December 2026 is UNCONFIRMED. Leaving the corner empty matches March 2026, not today; whether to stand in a plain frame there is the owner's call.

### OpenStreetMap

**relation/14273628** covers more than the hall: 31,442 sq m, u -144 to 125, v -71 to 135. Tags: building=transportation, name "International Terminal Main Hall", alt_name "Dianne Feinstein International Terminal", height=40, levels=5. It holds:

- the great hall, the office block and the east terrace;
- both AirTrain station corridors, out to v -71 in the north and -69 in the south;
- the north guideway connector (10.5 by 64 m, to v 135) and the south one (10 by 44 m, to v 116).

It does **not** hold Block G, Block A, or the roof's west overhang beyond v -57.

Building parts inside it, to hide along with it:

| Id | height / min_height | Covers |
|---|---|---|
| way/1164607724 | 41 / 19 | great hall, 215 by 52 m: the glass line, 20 m short of the real roof at each end |
| way/1164607723 | 32 / 19 | office block |
| way/1164338942, way/1164338943 | 38 / 19 | the two service cores |
| way/1164338944, way/1164338950 | 26 / 13 | north and south AirTrain station roofs |
| relation/15731516 | 19 / 13 | departures level |
| relation/15731158 | 13 / 7 | the level below, with the kerb |
| relation/15730417, relation/15730418 | 7 / 0 | ground level, north and south ends |
| relation/15731156, relation/15731157 | 14 / 8 | north and south guideway connectors |

Neighbours that touch it and stay:

| Id | Tags | Covers |
|---|---|---|
| way/25373322 | "International Boarding Area G", height=25 | Block G **and** the whole pier, 461 m long |
| way/25373323 | "International Boarding Area A", height=25 | Block A **and** the whole pier, 415 m long |
| way/221663595 | building=train_station, height=20, min_height=4 | BART and Garage G station, from v -71 west |
| way/23654700 | "Terminal 3", height=20 | Terminal 3; meets the north connector at v 135 |
| way/1071760371 | building=yes, levels=2 | the south connector's last piece into Terminal 1 |
| relation/17538425 | "Harvey Milk Terminal 1", height=20 | Terminal 1; meets Block A at v 98 |

Findings that would leave a hole or an overlap:

1. **Hole**: hiding relation/14273628 also removes the two guideway connectors and both AirTrain stations. The model must include them.
2. **Hole**: the terminal's silhouette seems to include Blocks G and A, but hiding their ids removes two whole piers. Stop the model at u -134 and 126 and leave both ids drawn. They will stand at their 25 m tag, about 4 m too low.
3. **Leftover**: hiding the relation without its parts can leave the parts standing inside the model.
4. **Out of date**: way/23654700 follows the old Terminal 3 outline. The new roofs west of it are not mapped, so there will be a gap there whatever is hidden.
5. **Temporary**: way/550704742, way/1339740188 and way/1339740182 are interim walkways, due to go when Terminal 3 West is finished.

### Materials and colours

Judged from photos and the aerial, not measured colour.

| Part | Material | sRGB |
|---|---|---|
| Roof membrane | white | `#E8E8E3` |
| Solar panels | black, pale frames | `#23262B` |
| Skylights, centre and strips | blue-green glass, grey bars | `#7FB0B0` |
| Trusses and columns | painted off-white steel | `#D9DAD5` |
| Light shield | pale aluminium with thin glass bands | `#C3C9C9` |
| Centre patterned glass | grey-green | `#7E9496` |
| Clear upper glass | darker blue-green | `#4C6468` |
| Roof underside | ribbed grey metal | `#8C8F8C` |
| East side, white bands and cores | smooth white panels, `#B6B6B1` in the overcast photo | `#E6E6E1` |
| East side, office grey field | plain grey panel | `#8A8784` |
| East side, office window strip | dark green-grey glass | `#46534D` |
| East side, terrace glass band | blue-green glass | `#637A7E` |
| East side, terrace shadow strip | grey-brown | `#65636A` |
| East side, glass under the roof edge | dark grey-green | `#5B6162` |
| Plant box walls, boxes by the cores | mid to dark grey | `#706A6B` |
| Solid walls, Blocks G and A, stations | smooth white panels with dark joints | `#F2F3F0` |
| Roofs of Blocks G and A | grey-beige | `#AEAF9F` |

### At night

- The hall glows from within. Lamps on the ticket islands light the underside of the roof, which throws a soft light back down, P [SOM](https://www.som.com/?p=44104). So the west glass and the centre skylights glow warm white, about `#FFE9C8` (I).
- A computer-controlled colour lighting system is fitted to the front, P [Aviation Pros, 2015](https://www.aviationpros.com/article/12146472/sfos-air-traffic-control-tower). Whether it still runs after the façade work, and in which colours, is UNCONFIRMED.
- The obstacle file gives the lighting of both roof records as unknown. Photos show one red lamp on the control tower's cab roof rim at bearing 218, lit at dusk on 29 April 2018, and two at the International Terminal's north end (u -112, v 8.4 and v -56.7). Whether any of them flash: UNCONFIRMED.
- No dated night photo of the exterior was found.

### What a controller would notice

1. The three-part roof line: two wide wings with a shorter arch between them, dipping where they meet.
2. The roof running well past the glass at both ends as an open trellis.
3. The white roof with black solar strips and five blue-green pointed ovals across the middle.
4. White open trusses standing outside the glass on tall paired columns.
5. The two long flat white blocks of G and A at either end, lower than the hall, with AirTrain running through the slots.

## Terminal 1

Harvey Milk Terminal 1: the curved main building, Boarding Area B to the south, and the older Boarding Area C beside the tower.

### Present state

- Newest views: [aerials of 19 September 2026](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_01.jpg) and a [window film taken on the runways](https://www.youtube.com/watch?v=VHfOZty2bTc), uploaded 6 September 2026. The last phase opened in June 2024 (see "Control tower").
- The lidar of autumn 2023 already has every roof of the September 2026 aerials. The two agree within about 1.5 m, so its numbers hold today.
- **Boarding Area C is old and still stands.** It is a long gabled pier with a brown-grey ribbed roof and one white patch. It was not rebuilt with the rest.

### Local frame

- **u** runs along Boarding Area B at bearing **207.8**, **v** at 117.8, toward the airfield. That is the International Terminal's direction turned by 45 degrees.
- Zero is the centre of the curved kerb front, a point over the garage: **37.616003, -122.385985**. The tower stands at u -79.4, v 174.3.
- Zero height is **2.6 m** elevation, the apron and the lower road. The upper road at the front is at 5.6 m.

### Dimensions

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Main roof | see the outline below | 17.1 to 17.5 m, folded very slightly | L |
| Parapet along the kerb front | a circle, **radius 155.7 m** to its inner edge, 1.2 m wide | 18.1 m | L, 0.1 m |
| Front glass | radius about 154.5 m | to 18.0 m | L, M |
| Glass canopy over the kerb | radius 150.2 to 154.5 m | 9.6 m at the wall, 9.75 m at its outer edge | L |
| North block, beside the tower | u -46.3 to -2, v 149.2 to 196.6 | 16.25 m, parapet 16.4 m | L |
| Five sawtooth roof lights on it | u -32.8 to -25.4, v 151 to 190, one every 7.4 m | 16.5 m rising to **20.5 m**; the upright side faces the airfield | L |
| Raised block | u -49 to -9, v 196.6 to 229.5 | roof 17.7 m, parapet 18.8 to 19.0 m | L |
| Small block toward Boarding Area C | u -45 to -30, v 229.6 to 240 | 16.35 m | L |
| Low strip along the airfield side | from v 208.5 inward to the main roof | 11.8 m | L |
| **Upper box** over the start of Boarding Area B | corners 146.5, 206.6; 229, 289.5; 243.7, 267; 164.6, 187.4 | roof 21.8 m, parapet **22.7 m** | L |
| Its raised end | u 232 to 237, v 285 to 290 | 23.1 m | L |
| Boarding Area B, low deck | to u **542.3**, v 241.8 to 295.9; on the west side only from u 440.8 | 12.0 m, parapet 12.6 m | L |
| Boarding Area B, upper roof | u 240 to 528.5, v 255.5 to 288.3 | 17.2 m, parapet 17.8 m | L |
| Two short wings west of it | u 287.8 to 297.5 and 383.9 to 393.5, out to v 216 | 17.1 m, with a lower edge 1.4 m wide at each side | L |
| Notch in the upper roof | u 393.5 to 428, v 255.5 to 270 | floor 11.95 m | L |
| Lower roof between the wings | u about 300 to 380, v 238 to 252 | 5.3 m | L |
| Boarding Area C, side strips | u -45.2 to -38 and -21 to -13.1, v 240 to 351 | 10.9 m | L |
| Boarding Area C, gable | slopes from u -39 and -20 | ridge **16.5 m** at u -29.5 | L |
| Its raised white piece | v 281 to 311 | ridge 17.5 m, slope 1.1 m over the rest | L |
| Its end wall | v 364; the side strips drop to 8.5 m beyond v 351 | 16.5 m | L |

**Outline of the main roof**, u then v (L, straight edges good to 0.1 m):

- Airfield side, from the north: -7, 199; 30, 196.6; 66, 187.7; back out along 71.6, 184.7 to 78.6, 198.2; 78.6, 199.4; 139, 199.4; then the upper box.
- South-west side: 252.5, 255.5; 204.3, 207.1; 204.3, 127.3; 214, 127.3; 214, 102.5; 204.3, 102.5; 204.3, 65; 212.5, 65; 218.9, 38.2.
- South-west end: a strip only 11.75 m high fills u 209 to 221 from v 36 to -11. The full height goes on to 221.3, -10; 221.3, -36; 212.6, -45.2; 177.7, -45.2; 177.7, -23; 154.4, -23, where the curve begins.
- Low strip: -8, 208.5; 128.4, 208.5; 215.4, 295.9; 542.3, 295.9.

### Roof plant

All positions L, surfaces N.

- **Solar panels cover the roof** in blocks that follow the curve, with white walkways between them. On the upper box and the pier they lie in rows along the length. They rise only about 0.1 to 0.4 m over the white roof. The fields along the northern half of the front are younger than the lidar: NAIP of May 2024 shows single rows there, the aerials of September 2026 whole fields.
- **Three large skylights** of blue-white glass, about 8.5 to 12 m wide, at u 124, v 188 (18.5 m), u 86, v 163 (18.9 m) and u 175, v 139.
- **A tall plant house** at u 190, v 146: 9 by 17 m, 20.9 m high, with a box to 23.4 m at its airfield end. It is the only roof object that stands out.
- Four groups of three to five plant boxes, 2 to 3 m wide, tops at 18.7 to 19.1 m: at u 5 to 28, v 180 to 190; u 113 to 126, v 158 to 170; u 164 to 178, v 92 to 103; u 180 to 195, v -2 and -12.
- **Two open wells in the pier's roof,** u 281 to 317.4 and 404.5 to 428, v 274.4 to 287.2, each under a grid of thin grey bars (N): pitch 2.3 m, 26 to 30 percent solid (L). In both aerials of September 2026 they are dark, at 0.24 to 0.36 of the white roof's light.

### Faces the tower sees

From a cab 63 m up, everything here is seen from above. The nearest faces are those of the north block, the raised block and Boarding Area C, but **the tower's own crown hides all three from the cab** but for the last 20 m of Boarding Area C's roof: it covers everything nearer than 164 to 226 m, by bearing. Read with the camera of the [September 2025 photo](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG), 0.6 m misfit.

| Face | What it is | Basis |
|---|---|---|
| Raised block, north-east wall (u -49) | plain panel from 16.3 m to the parapet; **dark green glass from 11.1 to 16.2 m**, running on round the small block to v 239; pale posts at v 208.5, 218.5 and 229. The metal is much darker than every other wall: 0.33 to 0.44 of their light | M |
| North block | plain grey panel; on the kerb end one long slot from 13.2 to 14.0 m, u -32 to -5 | M |
| Boarding Area C, north-east wall (u -45.2) | plain grey panel from 3.4 to 11 m; two dark window slots 5.4 to 6.7 m up, at v 246 to 277 and 309 to 326; open and dark below, with columns | M |
| Boarding Area C, end wall | plain, pale, the full gable, no windows | window film |
| Upper box, wall toward the airfield | grey panel from 15.0 to 22.7 m. **Eight louvres, not windows,** 7.4 to 7.8 m wide, one every 13.7 m, from 17.8 to 20.1 m, the first 1.1 m from the north corner: dark in the night film while the glass strip under them, 12.2 to 15.0 m, is the brightest on this side | L, M |
| Low strip under it | panel, top 12.6 m, with one storey of glass from 5.65 to 10.1 m, closed over long stretches; open and dark below 5.2 m | L, M |
| Boarding Area B, airfield side | **two storeys of glass bands**, 5.65 to 10.1 m and 12.15 to 15.05 m, each broken by closed stretches and by posts of one structural grid, every 13.72 m; open below 5.2 m. The scan shows which stretches are closed: a wall sends returns, a pane none | L, night film |
| Kerb front, south half | glass, seen at a slant above the train track | September 2025 photo |

- The tower stands behind the north end of the curve, so about 80 degrees of the front, from its middle southward, face it. The first 10 to 15 degrees by the north block do not. Of those 80 degrees the crown leaves the southern half in view.

### Faces it does not see

**Kerb front**, from the [August 2025 photo](https://commons.wikimedia.org/wiki/File:2025-08-12_09_08_29_The_front_of_Harvey_Milk_Terminal_1_viewed_from_AirTrain_SFO_at_San_Francisco_International_Airport_in_San_Mateo_County,_California.jpg) and the [architect's photo](https://kuthranieri.com/san-francisco-international-airport-terminal-1c/):

- Two rows of tall glass panes, **1.7 m wide**, with thin dark joints: the upper row from about 13.9 to 18.0 m, the lower from 9.8 to 13.9 m (M, 0.2 m). They carry a pattern of upright pale stripes and look grey-green by day.
- The canopy hangs at the foot of the lower row: pale green glass on arms, one every two panes (3.4 m).
- Under it stands clear glass from 6.1 m, on a kerb. At the doors come brown wood-look portals and open bays with counters.
- A box 11 m wide breaks the curve, with its outer corner at u 95.6, v 104.4. The bridge from the train station enters there; its roof is at 17 m.
- The front carries the terminal's name in dark letters, "Harvey Milk Terminal", in the upper row of panes: 16.1 m long, from 53.2 to 37.1 m along the front counted from u 154.6, v 0; capitals 1.21 m high, their foot at 14.65 m (M, 0.1 m). A smaller second line, "Terminal 1", hangs under it.
- One door portal shows, 7.9 m wide between its outer sides, at angle 16.6 (M, 0.3 m). Seven metres or more of open bays with counters follow it to the south.
- **The wall at the front's south end, v -23, is glass from the ground to 15.3 m,** u 155.5 to 177.05: clear panes every 1.45 m in a near-black metal frame, the lit hall behind them, the train track overhead. An architects' dusk photo shows it (M, 0.4 m); it is kept as `pages/t1/14.jpg` in the dossier's photo folder, and its page was not noted. The scan agrees: 0 to 2 returns in each cell of 2.5 m, as at every pane, where the closed wall beside it, v -45.2, has 8 to 13 (L).

**Boarding Area B, west side and end**: no photo shows them close up. The scan gives the same two bands with other closed stretches (L); they are listed in [the brief](../briefs/ksfo-terminal-1.md). The tower does see the west side and the wings' north faces.

### Position

- From the tower: north block 54 m at 209 degrees, raised block 63 m at 170, end of Boarding Area C 196 m at 133, upper box 282 m at 194, end of Boarding Area B **628 m at 199**.
- Suggested origin: the middle of the kerb front's curve at u 110, v 110, **37.614664, -122.385464**, with `rotation` 207.8.

### Where the building ends

- **Tower.** The base building in the tower's model has its south wall at u -48. The north block starts at u -46.3. The gap is a low roof at **10.35 m**, u -48.2 to -46.4, v 157 to 187: Terminal 1 has to bring it. The raised block reaches u -49, but only from v 196.6 on, 9.6 m past the base building.
- **Airside walkway** (way/550704743): it ends against the north block at u -48.2, v 187 to 202.
- **International Terminal.** Block A's narrow link meets the slanted corner from 212.6, -45.2 to 218.7, -39. The south guideway connector's last piece (way/1071760371) meets the end wall at u 166 to 178. Its roof is at about 9.7 m; what the lidar shows above it at 18.7 m is the train track.
- **Train station bridge** (way/1167439555), roof 16.1 m: it ends at the box in the curve.
- **Terminal 1's own train station** (way/220838192) stands free of it.

### OpenStreetMap

| Id | Tags | Covers | Do |
|---|---|---|---|
| relation/17538425 | building=transportation, name "Harvey Milk Terminal 1", height=20, levels=4, roof:shape=flat | main building, Boarding Areas B **and** C, in one outline | hide |
| way/941702166 | building:part=yes, name "Boarding Area C", no height | Boarding Area C, v 206 to 362 | hide |
| way/1071760352 | building:part=yes, levels=2 | the 11.75 m strip at the south-west end | hide |
| way/1376645358 | building=roof | a low roof beside the airfield side, u -4 to 55, v 206 to 218, 5.5 m high (L) | hide, and build it plain |
| way/1167439555 | building=yes, height=15, min_height=10 | bridge to the train station | keep |
| way/1071760371 | building=yes, levels=2 | connector to the International Terminal | keep |
| way/220838192 | building=yes | train station | keep |
| way/550704743 | height=20, min_height=5 | airside walkway to Terminal 2 | keep until Terminal 2 is modelled |

1. **Hiding the relation removes Boarding Area C too**, so the model must include it.
2. Hiding takes nothing from the International Terminal: Block A and the connectors have ids of their own.
3. The outline lies within about 2 m of the lidar on the straight sides.
4. **The app draws the relation today,** with terrain flattening on and off: one glazed block 20 m high, both boarding areas included. It does not draw the two building parts way/941702166 and way/1071760352.

### Materials and colours

Read from photos, not measured colour. "Build with" is F.

| Part | Read | Build with |
|---|---|---|
| Roof | white in NAIP, at its limit | `#E8E8E3`, as on the International Terminal |
| Solar panels | dark grey-blue | `#23262B` |
| Wall panels | `#818487` to `#8D8F91` in shade | pale grey metal `#BFC2C4` |
| Front glass by day | `#7E8E86`, overcast | grey-green `#7E8E86` with stripes 4 to 6 L* apart |
| Canopy glass | `#85938F` | `#85938F` |
| Airfield glass | `#353F3E` | `#2F3A39` |
| Boarding Area C, ribbed roof | `#736E65` | `#7A756B` |
| Its white patch | `#CAC4C3` | `#D6D3CE` |

- The airfield glass of Boarding Area B is electrochromic: it darkens by itself in the sun, P [Airport Improvement, 2020](https://airportimprovement.com/digital-edition/pdfs/airportimprovement_202007.pdf). Dark glass by day is right.

### At night

- **The whole front glows warm**, both rows of panes, evenly from behind; the striped pattern stays visible and the joints stay dark. Read at dusk in [RDH's photo](https://www.rdh.com/our-case-studies/san-francisco-international-airport-harvey-milk-terminal-1-boarding-area-b/), undated: the panes read `#BBAB76` to `#CDAF72`. Use the look guide's warm tint.
- A white light bar sits under each canopy arm.
- **The open bays beside the doors are lit,** their counters nearly white (L\* 86 in RDH's photo), and the pavement lies in warm light, L\* 60 to 61. No photo has a dark bay.
- The glass wall at v -23 shows the lit hall: L\* 71 at the top, 41 low down, in a frame of 7 to 15.
- **The airfield side at night** is in a [taxi and take-off film](https://www.youtube.com/watch?v=7EQkIXEqOmU) published on 17 August 2026, from 19:40 to 21:25: both window bands lit nearly white, the upper one unbroken, a few openings warm; the pale walls lit by the apron masts, 0.4 to 0.5 as light as the panes; the raised block a third of that; the glass at u -4 to 54 dark.
- The obstacle file has no light on this building.

### What a controller would notice

1. The great curve of dark solar panels on white, opening away from the tower.
2. The upper box, the one tall straight block in the middle, with its row of dark louvres.
3. The five white sawtooth roof lights beside the tower, from the airfield: the tower's own crown hides them from the cab.
4. Boarding Area C's brown gable with one white patch, running out to the left.
5. At night, the gold band of the kerb front.

## Superbay hangar

A hangar for four wide-body aircraft, built in 1969 ([builder](https://www.nibbi.com/market/aviation/sfo-superbay-hangar-renovation/)). It stands alone north of the 28 runways.

### Present state

- Newest views: a [window film of a take-off on 26 September 2026](https://www.youtube.com/watch?v=MgWgBnJnHrs), from 1:38 to 1:52, and [aerials of 19 September 2026](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg). No scaffold, crane or new roof can be seen in either.
- **A renovation is coming but had not reached the outside by then.** See "Planned works".
- The east part of the roof (u over 10, v under -20) lies outside the lidar's flight line. The building is symmetrical everywhere else, and the photos show that corner alike.

### Local frame

- **u** runs along the central spine at bearing **27.8**, away from the tower. **v** points along 297.8. The two door sides face along v, the two closed gable walls along u.
- Origin, the middle of the hangar: **37.626549, -122.376466**. `rotation` is 27.8.
- Zero height is **2.35 m** elevation. The apron lies 0.15 to 0.3 m above it.

### Dimensions

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Whole roof | u -69.3 to 69.4, v -85.8 to 85.8: **138.7 by 171.6 m** | | L, 0.1 m; the east corner by symmetry |
| Closed walls | u -69 and 69.2 | to the fascia | L |
| Door faces, south-east | inner leaves, u -34.3 to 34.3, at v -84.6; outer ones, to u ±68.2, at v -83.75 | top at 24.7 m | L |
| Door faces, north-west, standing open | v 84.5 to 84.6 | top at 24.7 m | L |
| Fascia on the gable walls | 0.05 m outside the wall below | from 25.1 m in the middle and 26.2 m at the corners up to the rim, 1.4 m deep | L, M |
| Gable wall below it | | top at 24.8 m; a strip set back 0.3 m joins it to the fascia | L |
| Fascia over the doors | v ±85.8 | from 26.2 m to the folded edge | L |
| Roof edge on the gable walls | gutter at u ±68 | 26.2 m in the middle to 27.2 m at the corners; rim 0.3 m higher | L |
| Roof edge over the doors | | 26.9 to 28.5 m, rim to 28.7 m | L |
| **Spine**, outer rims | u -59.7 to 59.7, v -15.9 and 15.9 | **38.1 m** | L |
| Spine, flat middle | v -4.5 to 4.5 | 34.2 m, rising to both rims at 0.36 m a metre | L |
| Mast on the spine, near u -55 | | 41.3 m, the highest point | L |
| Low lean-to on the wall facing the tower | u -78.7 to -69, v -79.9 to -24.8 | 7.7 m at the wall, 7.05 m at the outer edge | L |

**The roof folds.** On each side of the spine eight ridges and seven valleys run from the spine to the doors.

- Ridges at u -59.7, -42.6, -25.5, -8.4, 8.6, 25.7, 42.8 and 59.8: one every **17.08 m**. Valleys lie midway, at u -51.1 to 51.3.
- Both are straight lines, the same on the two sides:

| Distance from the middle, v | 17 | 25 | 40 | 60 | 75 | 83 |
|---|---|---|---|---|---|---|
| Ridge | 37.9 | 36.7 | 34.6 | 31.7 | 29.6 | 28.5 m |
| Valley | 26.0 | 26.0 | 26.2 | 26.5 | 26.8 | 26.9 m |

- So the folds are 12 m deep at the spine and only 1.6 m at the doors. A box, or one plain slope, misses that.
- The spine is a trough: its two rims stand on the ridge ends and its middle is lower.
- **Gable ends**: past the last ridge the roof falls to a gutter at u ±68. Under the spine's end three planes meet: a trapezoid from 34.2 to 26.2 m, 9 m wide at the top and 31 m at the foot, and a steeper plane on each side, falling 1.46 m a metre.
- **On the spine** (L): four pairs of sunken wells, 8 m long and 3.5 m wide, floor 31.25 m, curbs to 34.45 m with a guard rail at 35.05 m, at u -59 to -51, -25 to -17, 17 to 25 and a shorter pair at 54.2 to 59.35, one box at u 12, top 36.5 m, and seven aerials near the ends. A post 1.2 m high stands on both rims at every ridge. What looks dark between the wells is stain (N).
- **The aerial with the cross-bar,** at u -55.0, v 0, is 40.0 m high with its bar at 39.6. Its neighbour at u -55.0, v -3.9 is the highest point, 41.3 m (L, M).
- **Dark strips**: from v 70.4 out to each door edge the roof is a darker grey sheet, 15 m wide, with a thin pale cap along each ridge (M, N). **White gutters** 1 m wide line every valley from the spine to the door edge (N, 2022 and 2024).
- **The outermost slope over the wall the tower sees** is patched on its whole north-west half: upright bands of dark, pale and plain grey sheet from v 16 to 85, the widest dark ones at v 22 to 30 and 42 to 49 (M, four films). Its south-east half is cream.

### Faces

**South-west gable wall, the one the tower sees**, square on. M, from the film and the solved aerial.

- Cream metal with upright ribs 0.175 m apart from the ground to the fascia (M, December 2025).
- **A tall tan panel in the middle**, v -14.9 to 14.9, from 4.85 m up to the fascia, slightly dirty and **sunk 0.7 m** into the wall (L). Below it the wall is beige and sunk 1.0 m. The base is 0.65 of the wall, the panel 0.50. It carries worn lettering, which is left off.
- One dark upright joint at v 69.7, the full height, and a short one at v 32.9, from 18.2 to 24.8 m (M, four films).
- **Three rows of nine floodlights** stand out from it: at v 49 to 60 and -60 to -49 at 24.9 m, and on the panel at v -5 to 5 at 23.7 m (L, M). The fittings are dark by day (February and September 2026).
- A small grey vent, 0.66 of the wall's brightness in the February film, at v -79.8, 0.9 m wide, from 20.7 to 22.1 m (M, films of February and September 2026).
- A grey-brown fascia runs along the top.
- **The lean-to has five roller doors** on its outer side: v -48.5 to -53.3, -54.5 to -59.4, -60.6 to -65.5 and -66.8 to -71.6, 5.0 m high, and a smaller one at -73.9 to -76.9, 3.9 m high; pale: 0.77 of the wall, the small one 0.97 (M, December 2025).
- The lean-to and a row of sheds stand before its foot. The fire station (way/157225049) is a building of its own, 54 m in front.

**North-east gable wall**: the same, with the panel at v -15 to 14 and no lean-to. The tower does not see it.

**Door sides, facing north-west and south-east**: the tower sees both edge on.

- Pale flat door leaves from the ground to 24.7 m, under a dark rail and the fascia.
- **Four leaves on the south-east side,** each 34 m wide, the two inner ones 0.87 m further out (L). The inner ones carry a grey band at the top, from 21.7 to 24.3 m (M, 22 May 2026).
- The north-west side stood open in the lidar and in every film, so its closed state is inferred. Doors standing open are chance.

### Position

- **1,348 m from the tower at bearing 29**; the near wall 1,279 m. It fills about 7.5 degrees of the view, and the cab looks along the spine.
- From 63 m up the cab looks down by about 1 degree, over the spine's rim, so the folds show almost edge on.

### OpenStreetMap

| Id | Tags | Covers | Do |
|---|---|---|---|
| way/23718381 | building=hangar, name "Superbay", height=40 | the hangar, traced from a leaning roof: about 3 m too far along both u and v | hide |
| way/586738087 | building=service, no height | the lean-to, u -77.5 to -66.7, v -78 to -23 | hide, and build it with the hangar |
| way/157225049 | "SFO Fire Station 2" | fire station, u -143 to -123 | keep |
| way/157165393 | building=industrial | gabled shed before the wall, u -148 to -123 | keep |

- Hiding the hangar's id takes nothing else away. No finished model is near.
- **Not part of it**: a red and white lattice mast with a white dish, 32 m high, beside the south corner at u -86, v -88. OSM has no outline there. Leaving it out is the owner's call.

### Materials and colours

| Part | Read | Build with (F) |
|---|---|---|
| Walls | `#C5BFB2`, clear sun, December 2025; `#F9FAEC` in the film, too bright | cream `#D1CAB7` |
| Tan panel | `#838073` in the same photo; `#AEAB97` in the film | `#989077` |
| Roof folds | `#9C9694` in the hazy aerial; cream in NAIP and the film | `#C9C5B8` |
| Dark strips by the doors | `#7F828A`; 0.5 of the sunlit wall in the films | `#8E9290` |
| Spine | `#F0E4D1`, the brightest part | `#D8D4C7` |
| Fascia | `#B1B2A4`; 0.6 of the sunlit wall in September 2026 | `#A5A297` |

- The walls show brown streaks and patches. Keep them within the look guide's 6 L*.
- The wall colours come from a [photo taken from Terminal 2](https://commons.wikimedia.org/wiki/File:N27274_@_SFO,_2025-12-06.jpg) on 6 December 2025, the only sharp one of this wall.

### At night

- **The wall toward the tower is floodlit,** in a [taxi and take-off film](https://www.youtube.com/watch?v=7EQkIXEqOmU) published on 17 August 2026, from 9:12 to 12:00: three bright white bars near its top, the light under the outer two about twice that at the ends. The panel is as bright as the wall beside it at its edges, and about 1.3 times it in the middle at h 15.
- **Nine white lamps** hang along the north-west door edge, one at each valley and corner. The one at the south corner shows as well.
- The obstacle file lists the hangar as **lit red**: record 06-001451, 135 ft above ground, at u -59, v -15. That is 41.1 m, the aerials' top. **The film shows no red lamp there,** in 78 frames within one minute, while those of the lattice mast beside it are plain. Whether one still exists is UNCONFIRMED.

### What a controller would notice

1. A broad pale wall with one tan panel in its middle, alone on the far side of the runways.
2. The roof line: low edges, rising to two horns with a dip between them.
3. The folds, once the camera leaves the cab.

## Terminal 2

Terminal 2 with Boarding Area D: the building beside the tower. It was rebuilt from 2008 on ([contract minutes of August 2008](https://www.flysfo.com/sites/default/files/default/download/about/commission/agenda/pdf/minutes/m081908.pdf) expect it done by 30 September 2010).

### Present state

- Newest views: [aerials of 19 September 2026](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg); the [runway film](https://www.youtube.com/watch?v=VHfOZty2bTc) uploaded 6 September 2026.
- **Head and south side:** the [landing film](https://www.youtube.com/watch?v=Mz6xSfZz0MA) published on 29 September 2026 passes them at 115 to 330 m, from 2:36 to 3:29. The best view of the north side is the [photo of 9 September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG).
- The roofs in all of them match the lidar of autumn 2023. No work on the building is announced.

### Local frame

- **v** runs from the kerb out along Boarding Area D at bearing **72.8**, **u** along the kerb front at 162.8, toward the tower. It is the International Terminal's direction.
- Zero is the middle of the kerb front: **37.616923, -122.383845**, 113 m from the tower at bearing 359. The tower stands at u 108.9, v -31.3.
- Zero height is **2.5 m** elevation. The apron is at 0.55 m, the upper road at 5.0 m.
- **The main masses mirror themselves about u 0** within about 1 m. Bridge stubs, closed panels in the glass, the higher pieces of the wings and the courts behind them do not.

### Dimensions

All L.

| Part | Plan, u and v | Height |
|---|---|---|
| Parapet wall along the kerb | u -47 to 47, v 0 to 1.5 | **21.5 m** |
| Front roof, a shallow trough | u ±39 at v 2, narrowing to ±27 at v 36 | 20.7 m, 20.0 m in the middle at v 20, 20.5 m at v 34 |
| Side roofs behind the parapet's ends | from the front roof out to about u ±55, v 2 to 22 | 14.5 m |
| Yards with plant beside it | u ±28 to ±58, v 22 to 38 | floor 10.4 m |
| **Airfield block** | u ±51 at v 42, u ±47 at v 57.5, then u ±37.8 out to **v 63.1** | 19.7 m, edge 20.1 m |
| Terraces at both its ends | to u ±58, v 42 to 57.6 | deck 14.9 m |
| Lift house on the joint | u 22, v 40, 6.5 by 6.5 m | 23.4 m |
| Low corners beside it | to u about ±75, v 36 to 62 | 10.3 m, rim 11.5 m |
| Boarding Area D, low deck | u ±35 from v 63 to 110, narrowing to ±21.7 at v 132, on to v 179 | 9.9 m, parapet 10.9 m |
| Long roof box on it | u ±17.9, v 72.3 to 118 | sides 12.5 m, rim 13.9; middle (u ±9.4) **15.8 m**, rim 16.8 |
| Its end part | u ±17.9, v 118 to 140.3 | 16.4 m, rim 16.8 |
| Small box | u ±9.7, v 165.6 to 182.7 | 15.55 m, rim 15.95 |
| Pier head, low deck | -21.9, 179.7; -87, 237; -61.5, 262.3; -20, 258.3; 19, 258.3; 61.4, 263.2; 87, 237.5; 21.7, 179 | 10.0 m |
| Raised roof on the head, middle | u -15.1 to 15.8, v 190 to 231 | see below |
| Its two lower sides | out to u about ±37 at v 217 | see below |
| **Two round drums** | centres u ±46.5, v 223, radius **10.8 m** | 15.65 m, rim 16.15 |

- **The head's raised roof** is a folded sheet with its ridge across the pier. The middle rises from 13.7 m at v 188 to 16.45 at v 198 and **18.5 m** at v 219, then falls to 15.75 m at its open end, v 231. The sides follow 3 m lower: 15.2 m at v 215, 13.8 m at v 228.
- Three small glass domes stand on the long box, on its middle line at v 80, 99 and 114, to 17.1 m.
- The pier and its head carry seven bridge stubs, 5 to 7 m wide: three on the south side, two on the north side, two on the front.

**Side wings.**

- Two lower wings follow the bent kerb at 45 degrees on both sides, roof **12.7 m**, with a slope up to 14.05 m along the kerb. The south one runs from u 46, v -4 to u 75, v -33, and meets the tower's base. The north one is its mirror image and runs to Terminal 3's office block.
- A strip along the south wing's airfield side is higher, 15.45 m, for the 24 m next to the tower. **The north wing has none there:** its higher piece, 15.1 m, stands at the other end, beside the main block (u -54 to -78, v 8 to 36). Behind the rest of both lies a court at 9.3 m.
- **The walkway** (way/550704743) is two storeys high along the tower's foot: roof 15.0 m, glass from 6.6 to 8.75 and 11.0 to 14.35 m. From the tower's north-east corner on it has one, roof 10.1 m, rim 10.5, glass 6.45 to 8.6, open below 4.45 (L, M).

### Where it meets the tower's model

The tower's GLB holds two blocks. In that model X points along bearing 118 and Y along 28.

1. **The Terminal 2 block goes.** It is an invented piece, u -31 to 30 and v 34 to 56 in the frame here, roof 19.0 m, set where way/550704745 was. It lies wholly inside the real building, across the joint of front roof and airfield block, whose real roofs are 20.4 and 19.7 m. The tower has to be built again without it, in the same change that adds this model.
2. **The base building stays.** Its north wall is at **Y 19.7** in the model, from X -18.3 to 11.9; that line runs from u 103.4, v -8.9 to u 82.0, v -30.2 here. The real edge is at Y 20.3 (L).
3. **The new model ends on that line.** The low wing (12.7 m) meets it from X -25 to -2, and the higher strip (15.4 m) from X 0 to 7. End both at Y 19.72, so that no wall shares a plane.
4. The base roof is 14.5 m over the tower's ground, about 15.0 m here. So the base stands 2.3 m over the low wing and the strip 0.4 m over the base.
5. West of X -18.3 the wing's end wall stands free, about 6 m wide.
6. **The drawn ground at the zero above rises by 0.66 m when terrain flattening is off,** under the tower by 0.03 m. A model placed there would climb out of the tower; at u 45, v 63 the ground stays.

### Faces

Read with solved cameras: the September 2025 photo for the north side, whose own camera was solved again on this building (it reads heights 0.4 m too low), and frames of the landing film for head and south side, 0.1 to 0.3 m. The cameras are in [the brief](../briefs/ksfo-terminal-2.md).

| Face | What it is | Basis |
|---|---|---|
| Airfield block, long front (v 63.1) | dark grey panel, 0.4 of the pier's light; **one window strip from 15.8 to 18.9 m**, the full length, and a dark strip from 11.6 to 13.6 m under it | L, M |
| Its north return (u -37.5) | dark panel or glass, 11.5 to 20 m | M |
| North terrace | a glass room set back under the roof, with a wood-coloured wall; before it a row of white uprights from 14.9 to 17.95 m on the terrace edge. The south terrace has the same uprights | M |
| Low north corner | plain grey panel, 3.6 to 10.6 m, over a dark blue recessed foot | M |
| High wall of the front roof, north side | plain blue-grey panel | photo |
| Long roof box | two dark slots a side: 13.4 to 14.1 m on the middle part, 11.2 to 11.9 m on the outer wall, v 75 to 115 | M |
| Its end part | plain, with one louvre 4 to 6 m wide on each face, 11.2 to 14.9 m, on the south side too | M |
| Boarding Area D, long sides | grey panel with a dark window band, 5.6 to 7.2 m; open and dark under 3.65 m | M |
| Head | the same panel with **a band of tall dark glass, 4.95 to 8.55 m**, bars every 1.73 m, broken by closed panels 2.5 m wide; under its front braces of two struts that lean from one head outward to the ground, by turns with columns | M |
| Drums | level-ribbed pale metal, a group of four louvres facing the runways | M |
| Under the raised roof | glass, on the front 3.75 m behind the roof's edge, with "SAN FRANCISCO" in pale letters behind it | landing film, M |

**The cab sees only the pier's head.** The tower's own crown hides every roof nearer than 210 to 257 m, by bearing: wing, terminal, long box and neck. The landing film shows the south side close up: plain and grey, with the north side's bands wherever aircraft leave a gap.

**Kerb front**, seen only from the landside: a [June 2025 photo](https://commons.wikimedia.org/wiki/File:SFO_-_June_2025_-_Sarah_Stierch.jpg) shows its lower part. Pale blue-grey panels, a thin pale ledge, a slate band with the terminal's lettering, then large panes in at least four rows. A pale green glass canopy, 8.85 m up, runs the length of the kerb about 1 to 6 m before the wall (L, N).

### Position

- From the tower: main block 125 m at bearing 13, middle of the pier head 278 m at 50, its north tip 332 m at 37.
- The nearest wing begins 20 m from the tower's axis, but the crown hides it from the cab.
- Origin: **u 45, v 63, 37.616704, -122.383013**, `rotation` 162.8. The zero above moves with terrain flattening; see "Where it meets the tower's model".

### OpenStreetMap

| Id | Tags | Covers | Do |
|---|---|---|---|
| way/60500080 | "Terminal 2", height=20, levels=4 | the whole terminal and most of the tower's base building | hide; the app draws only its three parts below, not the outline |
| way/550704745 | part, height=40 | the old tower's block | already removed by the tower's model; move that to this one |
| way/550704746, way/550704747 | parts, height=25 | the main block's ends, u ±31 to ±58, v 41 to 56 | hide, or they stand 5 m out of the roof |
| way/550704748 | part, height=30 | front roof, v 0 to 36 | hide, or it stands 10 m out of the roof |
| way/550704743 | height=20, min_height=5 | the walkway from Terminal 2 round the tower to Terminal 1 | hide and build; see below |
| way/1165569776 | height=16, min_height=11 | bridge to the train station, u ±5, v -60 to -1; real roof 15 to 15.9 m | keep |
| way/933656603, way/933656604 | building=bridge, no height | walkways at the north end, on to Terminal 3 | hide and build: the app draws both as slabs 3 m high on the ground |
| way/220838186 | building=yes | train station | keep |
| way/987221399 | building=office, height=34 | Terminal 3's office block | keep |

- **The walkway way/550704743 is drawn twice too high.** Its real roof is at about 10 m, not 20. It is a narrow white-roofed corridor with a band of glass, open below. Hiding it takes away the link along the tower's base to Terminal 1 at u 150 of this frame, so the model has to bring the whole of it.
- The same kind of corridor leaves the north corner: roof 10 m, green glass from 5.3 to 8.8 m, open under 4.3 m (M). It belongs to way/933656604.

### Materials and colours

| Part | Read, September 2025 | Build with (F) |
|---|---|---|
| Front roof, pier roofs | `#A7A297`, `#ACA49A` | grey-beige `#AFAA9F` |
| Airfield block's roof, corridors | `#E2E1D5` | `#E6E5DE` |
| Raised roof on the head | pale blue-white in NAIP | `#D5DBDC` |
| Grey panels | `#7A7D82` to `#8E8F92` in shade | `#B4B7BA` |
| Airfield block, band walls | `#6B6F6C` in shade | `#8E918F` |
| Dark return, window bands | `#242D31` | `#2A3336` |
| Wood-coloured wall | `#7E6452` | `#8A6B54` |

### At night

- The [taxi and take-off film](https://www.youtube.com/watch?v=7EQkIXEqOmU) of August 2026 passes the south side from 21:27 to 21:32. Apron masts light the walls as brightly as Terminal 1's, but **the head's glass is darker than the walls round it**, with a few bright spots. The outer slot of the long box is lit, and so is the walkway's lower band, as bright as Terminal 1's panes. The kerb and the north side are not in it.
- The obstacle file lists no light on the building.

### What a controller would notice

1. The pier head: a wide arrow with a pale folded roof between two round drums. From the cab it is all there is to see.
2. From the apron, the tall dark band of glass round the head, over an open dark storey.
3. From the air, the long straight main block with its white airfield half and grey kerb half.

## Boarding Areas G and A

The two international piers and the long blocks they grow from. One family: the blocks are mirror images, the piers use the same parts at other places.

### Present state

- Newest views: [aerials of 19 September 2026](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg), the [runway film](https://www.youtube.com/watch?v=VHfOZty2bTc) uploaded 6 September 2026 (0:16, all of G's airfield side), and a [photo of 9 September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_station,_September_2025.JPG), the sharpest of G.
- They match the lidar of autumn 2023 in every mass. The best view of both west sides is an [aerial of April 2018](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_dllu.jpg).
- **G touches a building site.** Terminal 3's new frame rises against Block G's end; see "Where the building ends" under "International Terminal". No change to the piers' outside is announced.

### Local frame

- **Blocks** use the International Terminal's u, v. Block A is given; **Block G is its mirror image, u to -8 - u**.
- **Piers** use **s**, outward along the pier, and **t**, across it toward the airfield.

| Pier | Zero | s along | t along |
|---|---|---|---|
| A | 37.613951, -122.388628 (u 185.8, v 0) | 207.8 | 117.8 |
| G | 37.617218, -122.389899 (u -193.8, v 0) | 297.8 | 27.8 |

- With s ahead, t lies to the left at A and to the right at G. A script that swaps the two mirrors the pier.
- Zero height is **2.5 m** elevation. The apron lies at 0.3 m by A and 0.6 m by G.

### Dimensions: blocks

L. Block A; mirror for G.

| Part | Plan, u and v | Height |
|---|---|---|
| Step toward the terminal | u 126.0 to 135.2, v -49.4 to 98.7 | 24.6 m, rim 25.9 m along u 126.0 to 127.1 |
| Main roof | u 135.2 to 164.7, v -49.4 to 98.7 | 28.7 m at the edges, 29.3 m along its middle, u 151 |
| West end, lower | from v -49.4 out to v -55.5; at G to v -62.2 | 19.3 m |
| Fan toward the pier | from u 164.7 to a circle round u 50, v 0, **radius 126 m** (u 175.8 at v 0) | 19.3 m, curved rim 19.9 m |
| Long plant box | u 144.5 to 150, v 36 to 52 | 31.8 m |
| Small plant box | u 145 to 150, v 84 to 90 | 31.9 m |
| Only on A | u 151 to 157, v 39 to 55 | 32.7 m |
| Plant screen | L-shaped, u 143 to 154, v -45 to -22 | 31.4 m |

### Dimensions: piers

L, 0.1 m. **The oval of Boarding Area A, s 122 to 172, is the one to measure from.**

| Part | A | G |
|---|---|---|
| Pier, wall to wall | t 19.2 and -19.4 | t 19.15 and -19.4 |
| Its outer end, a shallow curve | s 301 in the middle, 297 at the corners | s 340 in the middle, 337 at the corners |
| Roof | 18.9 m in the middle, 18.6 at the sides | 17.9 m on the airfield side, 18.4 at t -7, 17.9 again beyond |
| Rim | 18.8 m; a rail or duct at 20.3 m, t ±17.8 | 19.05 m; none |
| **Three ovals,** s | **34.5** to 89.2, a link before it from 11.2; 121.7 to 172.4; 204.9 to 259.5 | 0.6 to 55.5; 127.5 to 182.3; 254.2 to about 309 |
| Oval's long sides, arcs | radius 73, **62.2**, 72 m | radius 61 to 62 m |
| Oval, half width in the middle, at the ends | 12.7 m, 7.7 to 8.4 m | 13.4 m, 7.0 to 8.3 m |
| Oval roof | 24.4 m, rim **24.6 m** | tilted: 23.9 m at t -7, 23.5 at t 12; rim **24.1 m** |

- So an oval is no ellipse: two flat arcs with ends cut nearly straight across. It stands 5.7 to 6 m over the pier's roof.
- **On A**: a house at s 11.2 to 29, t -19.8 to -6.5, 25.5 m, rim 25.9 m, with a lower link, 24.0 m, to the first oval. A dark box on the third oval's end, s 253 to 262.5, t ±4.8, 31.4 m.
- **On G**: the dark box is at s 307 to 316, t ±4.5, 30.9 m. A small house at s 331 to 340, t ±2.2, 20.9 m. Boxes of 24.5 to 25 m on the first oval (s 26 to 34, t -14 to -7) and the third (s 289 to 294, t 8 to 13).
- **G's end goes on lower**: a curved strip, s 338 to 349, t ±19.5, 12.2 to 12.9 m. A has none.
- Plant on the flat roofs is low, 1 to 2 m, in small groups. NAIP shows nothing else.

### Fixed parts of the jet bridges

Boxes on the pier's sides, two storeys high, with the moving bridges beyond them. L.

| | Depth | Roof, rim | s |
|---|---|---|---|
| A, airfield side | t 19.2 to 28.5 | 9.5 m, the last 10.3; 10.4 against the wall | -19.5 to -3.4; 59.6 to 75.8; 139 to 155.1; 218.2 to 234.3; 281.6 to 297.8 |
| A, other side | t -19.4 to -28.5 | the same | 91.4 to 107.6; 138.9 to 155.2; 218.2 to 234.4; 281.6 to 297.9 |
| G, airfield side | t 19.2 to 28.2 | 9.2 m, rim 9.5; 10.4 against the wall | 43.6 to 59.9; 107.1 to 123.3; 186.4 to 202.5; 233.9 to 250.1; 313.2 to 330 outside, 333 at the wall |
| G, other side | t -19.4 to -28.3 | the same | 91.3 to 107.5; 170.5 to 186.7; 234 to 250.1; 313.2 to 330 outside, 333 at the wall |

- **A's boxes have an upper part** that stands 0.65 m back from the lower walls, over a ledge at 9.15 m (9.5 on the last pair), with a rim at 10.75 m. Its roof falls from 10.4 m at the wall to 9.3 m; on the last pair it is nearly level, 10.4 to 10.3 m.
- **G's "10.4 against the wall" is a hood,** 7 m long and 1.9 m deep, at another place on each box; on the last pair 13 m. The [brief](../briefs/ksfo-boarding-areas-g-a.md#bridge-boxes) has the places.
- A also has a low annex on its other side: s 15.9 to 27.9, falling from 10.3 m at the wall to 9.3 outside; to 44.5 at 10.0 m, rim 10.3; then to 64.6 at 5.9 m, out to t -28.7.
- G has one more box at s -31.7 to -19.4, t 19.2 to 32, 12.3 m.

### Where they meet the International Terminal's model

Read in `international-terminal.glb` and in the lidar.

| Face | The model ends | The real block begins | Do |
|---|---|---|---|
| **G, up to 19.0 m**, v -70.8 to 74 | u **-135.5** | rim at u -134.0 | an overlap of 1.5 m: no wall of the new model in there; start its foot at u -135.55 |
| G, 19.0 to 25.9 m | roof edge at u -134.0, top 19.7 m | u -134.0 | wall at u -134.05 |
| **A, up to 19.7 m**, v -55.8 to 74 | u **125.0** | rim at u 126.0 | a gap of 1.0 m: bring a roof strip at 19.8 to 20.2 m and close both ends |
| Hall roof over both | u -131.5 and 123.6, from 33.1 m up | | clear, 2.4 m |
| Both, v 75 to 98.7 | nothing | open slot 1.5 m wide down to the ground | leave open |

- **Link to Terminal 1**: u 164.7 to 172, v 44 to 98.7, roof 18.4 m, then on to v 107 at 17.2 m. It is inside way/25373323, so this model brings it. Terminal 1's model brings its own part and ends inside, at v 97.6. Two level ledges run along its outer wall, v 58 to 97, at 8.3 and 12.9 m (L); no photo shows that side.
- At Block G's far corner an interim walkway (way/550704742) begins. A piece 18.2 m high, s -53 to -36, t 19 to 36, and one of 13.6 m from there to t 45 join it to the pier (L). They are grey, 0.71 of the pier wall's light, with small dark windows (September 2025). They are not part of the pier.

### Faces

M, from the photo of September 2025 and the aerial of 2018, both cameras solved again on the wall grid (0.1 to 0.2 m on the walls, up to 1.3 m at the blocks' corners), and L: a pane sends almost no returns back.

- **One grid** on both walls of both piers (L): module lines at s = 12.2 + 15.85 k. **Pier walls**: grey metal panels, upright joints every 7.9 m, level ones at 6.2, 9.3, 12.3 and 15.4 m with fainter ones between. The wall ends at 4.7 m; below it is open and dark, on round columns, 1.2 to 1.4 m, at the module lines.
- **Large glass bays**: from **6.35 to 16.9 m**, four modules wide, each module halved by an upright. Between modules stands a pale pier, 0.4 m wide, 1.4 m over 15.4 m. Thin pale bars; in the first and the last module of a bay one row at 11.5 to 12.2 m is lighter teal, but not on G's other wall.

| Bay | s | Basis |
|---|---|---|
| G, airfield side | -19.5 to 43.9; 123.2 to 186.6; 250 to 313.4 | L, M, film |
| G, other side | 107.3 to 170.7; 250 to 313.4 | L, M |
| A, other side | 28.1 to 91.5; 154.9 to 218.3 | L, M |
| A, airfield side | -3.7 to 59.8; 154.9 to 218.3 | L; seen on the 2026 aerial |
| A, both sides | **a high strip only,** 12.4 to 16.9 m, 234.1 to 281.7, over low windows | L |
| Outer ends | A: t -11 to 15; G: t ±15, in both its walls | L, no photo |

- **On A the two inner modules of a bay carry a grey band** from 9.2 to 12.4 m that splits the glass in two. The outer modules, and all of G, do not.
- **Between the bays** the wall is closed but for small green windows, 9.1 m wide in a module's middle, 6.4 to 9.1 m or 12.4 to 15.2 m high up. By module k: G, airfield side, low 5, 12, 13, high 6, 11; other side, low 2, 3, 4, 12, high 4, 10, 12. A, airfield side, low 5, 6, 7, high 3; other side, low 6, 7; and low 14 to 16 on both.

  Behind five of them stands a closed teal panel, over a dark strip at the foot (M): G, airfield side, 11, 12 and 13 (September 2025), and A, other side, 6 and 7 (April 2018). G's 5 and 6 and its other side are dark. No photo shows A's airfield side near by.
- **Oval walls**: pale grey panels in the middle, a darker ribbed panel about 8 m wide at each end, and a dark louvre at its foot.
- **Blocks, west end**: white panels. One window, u 129.8 to 160.2 at A and -165.2 to -146.8 at G, 7.9 to 16.7 m; a narrower one above, 20 to 22.8 m; dark glass under the roof edge, 25.8 to 27.6 m. Open below 4.6 m.
- Blocks, east end: under "International Terminal"; the lower window is 8.2 to 16.7 m, the upper 20 to 22.8 m (L). Block G's outer wall has a window of 8.2 to 16.7 m, v 57.5 to 96.5, and both have one along their whole length at 20 to 22.8 m. Pier ends close up: no photo found.
- **Block A, glass storey, terminal's side**: a closed grey panel, v 48.8 to 60.9 within 1 m, between glass on both sides (M, September 2025). The scan has nothing on this storey, since the eave hides it, and no photo shows that side of G.
- **Blocks, step wall toward the terminal**: twelve closed panels, 9.1 m wide, 21.6 to 23.1 m, sunk about 0.15 m. They are no windows: each sends 12 to 29 lidar returns back, the white wall between two 0 to 4 (L), and in the photo of the [departing flight, September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG) they are as grey-brown as the closed panels of the end walls.
- In the same photo they have 0.46 of the white wall's light, the east ends' closed panels 0.52 to 0.55, both grey.
- **Skylights in the step roof** are pale in the aerial of 2018, about 2.9 times as light as the roof round them; the strip in the fan's rim is dark.

### What the cab sees

Sight lines from the cab over the lidar of 2023; Terminal 3's new frame is not in it.

- **A stands clear**: its airfield wall shows from 5 to 11 m up, seen at 25 to 35 degrees, and all three ovals whole.
- **G is seen nearly end on**, 5 to 15 degrees off its axis. Block G hides the first oval. The second and third and the roof between them show; of the wall only its top.
- Block A shows its whole east end from 10 to 16 m up, Block G from 15 to 20 m.
- All of it is over 370 m away, beyond what the tower's crown hides.

### Position

| Point | Distance | Bearing |
|---|---|---|
| Block A, near corner | 379 m | 244 |
| A, the three ovals | 531, 605, 682 m | 240, 235, 232 |
| A, outer end | 744 m | 230 |
| Block G, near corner | 463 m | 289 |
| G, the three ovals | 589, 714, 839 m | 286, 288, 290 |
| G, outer end | 897 m | 290 |

### OpenStreetMap

| Id | Covers | Drawn today | Do |
|---|---|---|---|
| way/25373322 | Block G and the whole pier | one flat block, 25 m | hide |
| way/25373323 | Block A, the pier and the link to Terminal 1 | the same | hide |
| way/550704742, way/1339740188 | interim walkways at Terminal 3 | the first only once Block G is hidden, 5 to 15 m up; the second yes | keep |
| way/221663595, way/24294330, way/24294331 | station and the two garages | yes | keep |

- So today the blocks stand 4 m too low, the piers 6 m too high, and the ovals are missing. The G outline runs about 2 m too far along s.

### Materials and colours

| Part | Read, overcast, September 2025 | Build with (F) |
|---|---|---|
| Pier walls | `#8E9599` | `#B0B5B9` |
| Oval walls; their ends | `#9BA0A7`; `#76797D` | `#B9BDC2`; `#8F9498` |
| Roofs, piers and ovals | `#AAA299`, `#AFA49B` | grey-beige `#AFAA9F` |
| Bay glass | `#132021` to `#38484D` | `#1E3034` |
| Small windows | `#465D5B` | `#2A3B3A` |
| Bridge boxes | `#858584` | `#A5A5A3` |
| Blocks | white panels, grey-beige roofs | as "International Terminal" |

### At night

- One picture, old: an [aerial of November 2005](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_at_night.jpg). The piers' roofs and ovals are black. White lamps stand in an even row along G's roof edges; on A only a few show. The bays glow faintly, the apron on both sides is floodlit, and the pier ends are the brightest walls.
- No newer view was found: the [night film](https://www.youtube.com/watch?v=7EQkIXEqOmU) of August 2026, looked through at 30 s steps to 25:00, shows neither pier. Whether the lamps still burn is UNCONFIRMED.
- The obstacle file has the house on A (record 06-035352, 85 ft, 25.9 m) with its lighting unknown.

### What a controller would notice

1. Three raised ovals in a row on each long grey pier.
2. Walls that change between huge dark glass bays and closed grey panel, over a dark open storey.
3. The long white blocks across the piers' roots, higher than the piers.

## Grand Hyatt hotel

A curved glass slab beside the airport's entrance roads, opened in October 2019, 351 rooms (P [bond statement, 2026](https://flysfo.com/sites/default/files/2026-06/Series%202026CDE%20OS.pdf)).

### Present state

- Newest view: the [photo of 9 September 2025](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_station,_September_2025.JPG), from the north-east. Best of the front: [July 2019](https://commons.wikimedia.org/wiki/File:Harvey_Milk_Terminal_1_Community_Day_-_July_2019_%287410%29.jpg), just before opening, and [May 2022](https://commons.wikimedia.org/wiki/File:Grand_Hyatt_at_SFO.jpg).
- The three agree with the lidar of autumn 2023. No work on it is announced.

### Local frame

- **u** along 162.8, **v** along 72.8, the International Terminal's directions. Zero is **37.612894, -122.393908**, the terminal's u 160, v -480.
- Zero height is **2.5 m** elevation; the ground is at 0.6 to 1.25 m, 1.0 m in the middle.
- **All curves share one centre: u 83.07, v 60.19** (L, five arcs fitted together). "t" is the angle from +u toward +v seen from there, "s" metres along the front from its north end.

### Dimensions

L unless marked.

| Part | Plan, u and v | Height |
|---|---|---|
| **Slab roof** | see the curves below | 43.8 m, rim **44.87 m** |
| **Front, concave**, facing the terminal | **radius 101.95 m**, t 189.05 to 244.88, from -17.6, 44.2 to 39.8, -32.1: 99.3 m of wall | |
| Back, convex, south part | radius 120.17 m, from -15.7, -8.3 to 25.1, -45.3 | |
| Back, north part | straight pieces: u -29.6 from v 3.6 to 24.2, -29.05 to v 31.6, then slanting from -26.4, 32.05 to the corner -28.3, 41.9; a block to u -29.3, v -16.8 south of the core | |
| Ends | north 10.9 m; south 10.4 m of glass to 35.0, -41.4, then a grey shaft to 28.3, -47.2 | shaft 44.25 m |
| **Dark core**, crossing the slab | u -31.6 to -8.7, v -6.3 to 3.5, its front end a prow at -8.7, -5.0 | **49.4 m**, rim 49.7 m |
| Lower house beside it | u -25 to -17, v 3.7 to 14 | 46.8 m |
| Raised strips on the roof | along the middle | 44.6 m |
| Solar panels | on the slab's deck in seven fields (satellite picture; the same in NAIP, May 2024) | |
| **Dark podium before the front** | radius 83.68 m, t 221.46 to 243.9; it runs on under the south end of the slab | roof 14.8 m, rim 15.3 m, underside 5.55 m (M) |
| Podium behind the slab | a strip 5 to 6 m wide along the south back, with a piece at its north end | 14.8 m |
| Entrance canopy | radius 91.7 m to the front, t 209.25 to 221.46 | 5.55 m |
| Strip on the west side | u -31.5 to -29.6, v 3.6 to 24.5; a lower one, 10.65 m, to v 30.3 | 18.05 m |
| **Link to the train station** | u -36.6 to -28, v 32.4 to 36.1 | roof 18.0 m |
| Train station beyond it | u -51 to -43 | 26.7 m |

### Faces

M, with five cameras solved again; they and their errors are in the [brief](../briefs/ksfo-grand-hyatt.md#stills). Slab corners agree within 0.2 m and the podium's within 0.45 m at both ends; the core in the aerial of September 2025 misses by up to 1.2 m. The camera under "Silhouette check" is replaced by them.

**Front and both ends of the slab:**

- **Eight guest floors, 2.945 m each** (L, M), over a taller base. Counted down from the rim: a closed glass panel to 42.65 m, then windows to 39.98 m, then a pale band 0.6 m and glass 2.35 m, repeated.
- Panes are **1.31 m** wide, 76 over the front, with thin dark bars standing on the glass.
- The slab's underside is at 18.55 m at both ends (L, M). Both corners stand free on round columns: the south one over the podium, s 94 to 99, the north one over a low glass block, s 0 to 5.
- **A framed field** stands out by 0.3 m: s 14.4 to 38.2, 18.55 to 43.85 m high, with a dark upright edge on its south side.
- **A glass box** stands out below it by 0.9 m: s 24.9 to 43.3, 10.1 to 19.45 m high (L), clearer glass.
- Below both, tall clear panes from 5.86 m; under that grey panel.

**Podium:** dark slate-coloured metal in level courses, from 5.55 to 15.3 m, over an open storey with round columns. A large window toward the terminal, t 223.65 to 236.98; one on the south side and one on the north side, all 5.75 to 12.72 m high; a slot beside each of the last two. All have a pale frame. Under its south side a pale smooth wall stands flush with the slate from the shaft to r 102.4 (M, July 2019); the wall behind the columns is smooth and warm grey (May 2022).

**North and west sides**, seen in September 2025: green glass with the same floors, cut by two closed grey shafts of ribbed metal; the core is one of them, from the ground to 49 m.

**The name** stands on the core and on the south-west shaft, and on a stone by the drive. All three are left off.

### What the cab sees

- **The front, on the slant:** the south end turned 30 degrees from square, the middle 55, the north end 83. It shows over Block A's roof from about 5 m up in the middle and 15 m where the podium stands before it. Its north end is seen past the great hall from 20 m up.
- The cab looks down on the roof by 1.2 degrees, so the roof is a line and the core stands over it.

### Position

- **955 m at bearing 250**; north end 910 m at 251, south end 990 m at 248. It fills about 4.5 degrees.

### OpenStreetMap

| Id | Tags | Covers | Drawn today | Do |
|---|---|---|---|---|
| way/628105463 | levels=12, no height | slab, core, back podium | brown wall with small windows, 36 m | hide |
| way/1155132559 | levels=3 | podium before the front | 9 m | hide and build |
| way/1182504365 | building=roof | canopy | 3 m, on the ground | hide and build |
| way/735435838 | levels=4 | link to the station, u -30.4 to -41.8 | 12 m | hide and build |
| way/735035447 | levels=5 | train station | 15 m, u -41.7 to -51.8 | keep |

### Materials and colours

| Part | Read, July 2019 at 15:41, front in shade | Build with (F) |
|---|---|---|
| Window glass | `#497E95`; green in September 2025 under cloud | coated blue-green `#1E3034` |
| Closed bands and top panels | `#45798E`, by eye greener and paler than the panes | the panes' hue, paler: `#A4D8DE` |
| Bars | `#284761` | `#39424A` |
| Core and shafts | `#969EB0` in sun; near `#55555C` in September 2025 | `#777A80` |
| Podium | `#262C39` in shade | `#3C3D42` |

- **The tint is the sky's as much as the glass's**: blue under a clear sky, green under cloud. Base colour stays within the look guide's limit for tinted glass.

### At night

None found.

### What a controller would notice

1. A wide hollow curve of blue-green glass behind the terminal, facing the tower.
2. Even pale lines, one for each floor.
3. The dark block standing over its roof line, and the dark podium at its foot.

## United maintenance hangars

The airline's maintenance base in the north-west: one very large flat hangar and a pair of arched ones south-east of it.

### Present state

- Newest views: the [take-off film of 26 September 2026](https://www.youtube.com/watch?v=MgWgBnJnHrs), 2:04 to 2:22, from 600 m, and the [landing film of 7 March 2026](https://www.youtube.com/watch?v=IshOIwXt7Xs), 1:57 to 2:01, which shows the side the tower sees.
- **Nothing has changed outside between them,** nor since the lidar of autumn 2023: same masses, same roofs, no scaffold or crane at either. No works on them were found in the [bond statement of 2026](https://flysfo.com/sites/default/files/2026-06/Series%202026CDE%20OS.pdf). A small change on the far sides would not show.

### Local frame

- **u** along **156.8**, toward the tower; **v** along 66.8. Zero is the middle of the large hangar, **37.636153, -122.393676**. The arched pair's middle is u 213.5, v -68, **37.634144, -122.393430**.
- Zero height is **2.35 m** elevation. The apron is at 0.3 m by the large hangar and -0.3 m by the arches.

### Dimensions: large hangar

L.

| Part | Plan, u and v | Height |
|---|---|---|
| **Body** | u -114.2 to 115.0, v -51.2 to 51.1: **229 by 102 m** | |
| Front beam, longer than the body; no parapet between its two ends and the roof | u -126 to 124.5, v -51.0 to -46.7 | parapet **35.4 m**, underside 26.35 m; lamp heads on it reach 36.0 to 36.5 m |
| Parapet on both ends, 0.6 m thick | outer faces u 114.9 and -114.05 | 35.45 m; it stands 2.4 m over the roof toward the tower and 1.5 m at the far end |
| North-east edge | v 50.9 | 35.5 m, or 0.4 m over the roof where that is higher: 36.4 m at u -62 |
| **Roof, two very flat gables** | ridges across the building at u **-62** and **68.5** | 36.0 and 35.1 m; valleys 33.1 m at u 26 and -11, 33.0 and 34.0 m at the ends. Behind the front, between u -113 and -22, the roof dips by 0.8 m |
| **Roof house** | u -3 to 17, v -31.8 to 51.2 | 38.9 m, highest 40.2 m |
| Its side piece | u -14 to -3, v 34 to 44 | about 38.9 m |
| Four plant boxes behind the front | u -9.5 to 34, v -47 to -35 | 36.4 to 37.6 m, one to 39.4 m; the first box white, the others grey (M) |

The obstacle file agrees: 116 and 117 ft at the front's corners, 132 ft (40.2 m) on the house.

### Dimensions: arched pair

L. The two are alike within 0.1 m.

| Part | Plan, u and v | Height |
|---|---|---|
| **Arch 1**, a circle's arc | middle u **174.9**, radius **39.7 m**, u 145.6 to 204; v -98.5 to -37.5 | crown **14.95 m**, centre of the circle 24.75 m below zero |
| **Arch 2** | middle u **252.1**, radius **39.6 m**, u 223 to 281.5 | the same |
| The arcs end above the ground | at the outer sides on a wall | 2.2 m |
| Low flat strips between them | u 203.5 to 207 and 220.5 to 223.5 | 3.3 and 3.5 m |
| **Gabled middle** | u 207.3 to 220, ridge at u 213.7 | eaves 6.0 m, ridge 8.0 m |
| **Straight front walls** with a sloping hood, both ends | u 144.7 to 205.2 and 221.9 to 282.2; hood v -100.25 to -98.4 and -37.6 to -35.75 | top 8.15 m at the arch's wall, 7.55 m outside |
| Raised part over the doors, front | u 172.5 to 176.8 on arch 1, u 246 to 258.3 on arch 2 | 14.0 m |
| The same, back | u 168.3 to 181.7 on arch 1, u 249 to 254.7 on arch 2 | 14.1 m |
| Annex at the back | u 205 to 221.5, v -37.5 to -33 | 3.75 m |
| Small shed at the front | u 216 to 224, v -105 to -100 | 3.5 to 4 m |

### Faces

M from four film frames whose cameras were solved on lidar corners: 0.3 to 1.0 m at the near end, 0.3 to 1.7 m at the far one ([brief](../briefs/ksfo-united-hangars.md#cameras-solved-for-this-brief)). Heights and planes are from the lidar where it has them.

**Large hangar, end toward the tower** (u 115):

- A white fascia from 26.5 to 35.4 m, the full width, carrying the airline's name. The name is left off.
- Below it tall flat door leaves in three planes, u 112.8 to 114.35 (L). In March 2026 all were closed, with joints at v -6.3 and 21.3 and the last leaf ending at 49.8 (M, 1 m). In September 2026 v -48 to -6 was closed and -6 to 50 stood open.
- There is no closed pier beside the last leaf. What looks like one in the March film is the long north-east wall, seen on the slant.
- Three small dark windows in the roof house look toward the tower, v -30.5 to -17, just over the parapet (M).
- Two more small dark windows in its side toward the front, u 0.9 to 2.9 and 5.1 to 6.0, 36.4 to 37.6 m (M, 0.7 m, three frames).

**Its front**, facing south-west (v -51): the deep beam on three solid piers.

| Along u | What it is |
|---|---|
| -124.3 to -112.0 | pier, v -50.6 |
| -112.0 to 15.7 | door opening, 26 m high |
| 15.7 to 26.6 | middle pier |
| 26.6 to 111.3 | door opening |
| 111.3 to 122.7 | pier |

- The leaves are white, 10 to 13 m wide, and run in planes 0.7 m apart, v -50.5 to -47.45 (L). In September 2026 they stood closed from u -49.4 to 15.7, joints at -36.2, -26.9, -17.6, -8.0 and 2.9 (M, 0.3 m, two frames), and the rest was open.
- Piers and leaves have a grey-blue foot band about 2 m high (M).
- **Far end:** the same fascia, over one closed plane at u -113.1 (L).
- **North-east side:** one closed plain wall at v 50.9 (L). The March film shows all of it on the slant, cream and without openings (M). No close photo.

**Arched pair, both ends**: cream walls 7.9 m high with sliding doors across them, a plain curved gable above, and a pale grey panel over the middle of arch 2, u 246 to 258, 7.5 to 14 m. In September 2026 each front had one dark gap, u 175.5 to 177.2 and 248.7 to 251.6 (M).

**Doors, how often open**: counted by day of sight, not by picture.

| Doors | Open in | Build |
|---|---|---|
| Large hangar, front | 2 of 2: autumn 2023 by a gap of 6 m, September 2026 about 145 of 210 m | part open is its usual state; the owner's call |
| Large hangar, end toward the tower | 3 of 4: open by half in autumn 2023 (lidar), on 22 May 2026 and in September 2026; closed in March 2026 | half open, as in September 2026: the owner's choice |
| Arched pair, fronts | 1 of 2: in the lidar of autumn 2023 the leaves of arch 2 give almost no return, so they stood open; closed but for the gaps in September 2026 | closed |

### What the cab sees

- **The end of the large hangar, square on, and the arches from their long side.** The arch shape itself faces away: from the tower the near arch is a long low hump, 61 m wide and 15 m high, and it hides the far one but for a line.
- The large hangar stands behind and above them, 102 m wide with its white fascia.
- The cab looks down by 0.7 degrees on the large roof and 1.3 on the arches. No tall building stands in the line; low sheds and trees before them were not measured.

### Position

- Large hangar **2,415 m at bearing 339**, its near end 2,300 m. Arched pair **2,200 m at 337**, near side 2,131 m.
- Together they fill about 4 degrees. At 60 degrees of view a metre is 0.7 to 0.8 pixels, at 15 about 3.3.

### OpenStreetMap

| Id | Covers | Drawn today | Do |
|---|---|---|---|
| way/23718611 | large hangar with the long beam, no height | **a slab 3 m high** | hide |
| way/155793241 | arched pair in one outline, no height | **3 m high** | hide |
| way/43677953, way/155794272 | the base's long workshops | low blocks | keep |
| way/389514646 | long shed north-east of the large hangar | yes | keep |

- This is the largest error of the three buildings: a hangar 35 m high is missing from the skyline. A model cures it, and a plain block of the right height would cure most of it.

### Materials and colours

| Part | Read | Build with (F) |
|---|---|---|
| Large hangar, walls and beam | `#EFF0E9`, sun, September 2026; `#FFF2D0` in low sun, March 2026 | warm white `#DEDBCF` |
| Its doors, end toward the tower | `#C4C4BD` in glancing light | `#D2CFC3` |
| Its roof | `#C9C9C0`, pale grey, nearly neutral, in NAIP cooler than the apron | `#BDBBB1` |
| Both arches, roofs | pale ribs 1.5 to 2 m wide every 5.4 m, 3 to 4 L\* up (NAIP 2024, film 2:07) | the same, flush |
| Arch 1, roof | `#D2CCB5`, tan with streaks | `#BFB69C` |
| Arch 2, roof | `#DEDECE`, paler. Its north-west half has eleven dark bands, one every 5.4 m, in September 2026 and none in NAIP 2024. They end 4 to 5 m before the crown, where a plain darker band begins (M, three frames). They are colour: the lidar has no rib over 0.1 m | `#C4C1B0` |
| Arches' end walls | `#F2F2E3` | cream `#DCD8C6` |
| Inside of open doors | near black | `#3A3C3E` |

- The film is bright: its white walls read L\* 95. Use its order of tones, not its values.

### At night

No picture found. The obstacle file gives the lighting of all three records on the large hangar as unknown.

The lidar shows lamp heads on short arms: 17 along the front parapet, one every 13 m, five along the end toward the tower, and twelve round the arched pair. Whether and how they burn is not known.

### What a controller would notice

1. A broad white block with a deep plain band along its top, by far the largest thing in the north-west.
2. Two low tan humps in front of it.
3. Dark openings, tall and square, when doors stand open.

## Planned works

| What | When | Source |
|---|---|---|
| **Superbay hangar renovation**: roof and outer skin, structure, hangar doors, solar panels. The hangar stays in use | contract awarded 25 August 2026, 1,095 days; the builder expects August 2029. In August 2026 the team was still investigating and planning, and no start on site was fixed | [commission minutes](https://www.flysfo.com/sites/default/files/2026-09/m082526S%20v2.pdf), [builder](https://www.nibbi.com/market/aviation/sfo-superbay-hangar-renovation/), [ENR](https://www.enr.com/articles/63549-historic-hangar-at-san-francisco-international-airport-will-get-upgrade) |
| **Boarding Area C, new roof** and outer skin, with solar panels (contract 11415) | first due to be advertised in early 2025, then in late 2025; still in the capital plan of August 2025. No award was found | [2024 list](https://flysfo.com/sites/default/files/2024-02/SFO%20Construction%20Projects%20Overview%20Presentation.pdf), [2025 forecast](https://www.flysfo.com/sites/default/files/2025-01/ECD%20Business%20Forecast%20-%20Construction%2001.22.25%20v2.pdf), [capital plan](https://www.flysfo.com/sites/default/files/2026-07/FY%2025_26%20Capital%20Improvement%20Plan.pdf) |
| Boarding Area C, full rebuilding | only in the airport's long-term development plan, which is not in the current capital programme | [bond statement, 2026](https://flysfo.com/sites/default/files/2026-06/Series%202026CDE%20OS.pdf) |
| **Boarding Area G, gates**: ageing equipment and infrastructure replaced, $143 million. The text names no change to walls or roof | in the capital plan; no date found | [bond statement, 2026](https://flysfo.com/sites/default/files/2026-06/Series%202026CDE%20OS.pdf) |
| Boarding Area A, Grand Hyatt, United hangars | nothing found | the same |
| Terminal 2 | no work on the building found; the capital plan has repairs to its upper road | [capital plan](https://www.flysfo.com/sites/default/files/2026-07/FY%2025_26%20Capital%20Improvement%20Plan.pdf) |

No demolition of any of these buildings is announced. The works round Terminal 3 are under "International Terminal".

## Silhouette check

Cameras solved for the chapters from "Terminal 1" on. Longitude and latitude, elevation, focal length and image size in pixels; the picture's middle is the optical centre. "Lean" is how far an upright line tips to the right.

| Photo | Use it for | Camera | Elevation | Looks along | Focal length, image | Lean | Misfit |
|---|---|---|---|---|---|---|---|
| [Aerial 03](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg), 19 September 2026 | **all three buildings** | 37.668504, -122.318127 | 2,814 m | bearing 224.9, 20.4 down | 14868, 3648 x 2432 | -0.7 | 4.6 pixels, 2.5 m |
| [Aerial 01](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_01.jpg), 19 September 2026 | **Terminal 1**, roofs and wings | 37.690680, -122.395501 | 3,382 m | bearing 174.15, 22.1 down | 21076, 3648 x 2432 | -0.6 | 3.3 pixels, 1.5 m |
| [Aerial 02](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_02.jpg), 19 September 2026 | hangar from the north | 37.684980, -122.383349 | 3,174 m | bearing 177.9, 23.6 down | 12161, 3648 x 2432 | -3.4 | 6.2 pixels, 3.6 m |
| [Departing flight](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG), 9 September 2025 | **Terminal 2, north side; Terminal 1, near faces** | 37.621940, -122.381896 | 75.9 m | bearing 202.0, 6.6 down | 3756, 4304 x 2870 | -2.0 | 1 to 8 pixels; solved again for Terminal 2's brief. Terminal 1's readings used the older one |
| [Take-off film](https://www.youtube.com/watch?v=MgWgBnJnHrs), 1:48.8, 26 September 2026 | **hangar, the wall the tower sees** | 37.622335, -122.381502 | 59.5 m | bearing 19.8, 9.7 down | 1337, 1920 x 1080 | -15.2 | 2.6 pixels, 1.1 m |
| [Runway film](https://www.youtube.com/watch?v=ju0sysSrvog), 1:48.8, 3 February 2026 | **hangar, the same wall, closer** | 37.622901, -122.378263 | 6.3 m | bearing 5.9, 4.3 down | 1334, 1920 x 1080 | -1.3 | 2.1 pixels, 0.6 m |
| [Kerb front](https://commons.wikimedia.org/wiki/File:2025-08-12_09_08_29_The_front_of_Harvey_Milk_Terminal_1_viewed_from_AirTrain_SFO_at_San_Francisco_International_Airport_in_San_Mateo_County,_California.jpg), 12 August 2025 | Terminal 1's front, pane by pane | 37.615095, -122.385747 | 19.6 m | bearing 197.8, 7.6 down | 5591, 4032 x 3024 | 1.2 | 3 to 6 pixels, 0.1 m |
| [Station aerial](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_station,_September_2025.JPG), 9 September 2025 | **Boarding Area G, airfield side** | 37.623271, -122.388071 | 155 m | bearing 202.6, 9.0 down | 8237, 2763 x 1842 | 1.4 | 3 to 10 pixels, 0.3 to 0.8 m |
| [Aerial from the west](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_dllu.jpg), April 2018 | **Boarding Areas A and G, west sides** | 37.612315, -122.402452 | 453 m | bearing 72.7, 17.1 down | 6929, 3840 x 2603 | 0.1 | 1 to 9 pixels, 0.2 to 1.6 m |
| [Hotel from the south](https://commons.wikimedia.org/wiki/File:Harvey_Milk_Terminal_1_Community_Day_-_July_2019_%287410%29.jpg), July 2019 | **hotel's front**, slab only | 37.611920, -122.393534 | 8 m | bearing 337.1, 10.8 up | 4410, 3840 x 2560 | -2.4 | 0.3 m on the slab; podium ends miss by metres |
| [Take-off film](https://www.youtube.com/watch?v=MgWgBnJnHrs), 2:07, 26 September 2026 | **United hangars** | 37.629190, -122.396757 | 217 m | bearing 39.0, 31.4 down | 1396, 1920 x 1080 | -4.3 | 1 to 7 pixels, 0.5 to 3.5 m |
| The same, 2:11 | United hangars, front | 37.631313, -122.399367 | 245 m | bearing 49.2, 29.2 down | 1372, 1920 x 1080 | -8.4 | 1 to 14 pixels, 0.5 to 6.6 m |

- In all but the kerb front, corners of the lidar were matched to pixels by hand. The aerials' focal lengths were held near the value in the camera's own data.
- **The kerb front's camera is weak along the curve**: every pane is like the next, so it may stand up to 12 m along the train track without a worse fit. Heights and pane widths move by 0.2 m with it.
- For the hangar's folds use Aerial 03. Its spine's far end misses by 8 to 10 pixels, the worst point.

## Where sources disagree

| Point | Sources | Which wins |
|---|---|---|
| Superbay height | 135 ft, 41.1 m (obstacle file, OSM 40 m); lidar roof 38.1 m | **38.1 m to the roof**; 41.3 m is a mast |
| Superbay place | OSM about 3 m off along both axes | lidar |
| Terminal 1 height | OSM 20 m; obstacle file 50 ft, 15.2 m, dated 2013, before the rebuild | lidar: 17.3 m, box 22.2 m |
| Terminal 2 height | OSM 20, 25, 30 and 40 m by part | lidar: 21.5 m at the highest wall, 23.4 m at one lift house |
| Walkway along the tower's base | OSM 20 m | lidar: about 10 m |
| Terminal 2 beside the tower | tower's model: a plain block, 19.0 m | lidar: front roof 20.0 to 20.7 m, airfield block 19.7 m |
| Boarding Areas G and A, height | OSM 25 m for all | lidar: blocks 28.7 to 29.3 m, piers 18 to 19 m, ovals 24.1 and 24.6 m |
| Hotel height | OSM 12 levels, no height; the app draws 36 m | lidar: 44.7 m, core 49.7 m. The photo shows eight guest floors over a tall base |
| United hangars | OSM no height; the app draws 3 m | lidar: 35.45 m and 14.95 m; the obstacle file agrees on the large one |
| Edge between terminal and Blocks G and A | the terminal's model: u -135.5 and 125.0; its chapter: -134 and 126 | lidar: -134.0 and 126.0 |
| Arup's night picture of Terminal 1 | shows a glass end wall and other piers | it is a drawing made before the building; not used |

## UNCONFIRMED

- Tower: published cab floor and eye height; louvre slot count; where the red lamps sit; today's night colours.
- International Terminal: that the roof and front work is finished; colour lighting on the front; whether its two obstruction lights flash; floors behind the office block's grey field; mullion spacing in its window strip. Both end trellises read as the same pale grey in the September 2026 photos.
- Joints: the Courtyard 4 Connector's height in December 2026 (steel was up by 19 September 2026); whether the north guideway connector still stands.
- Terminal 1: openings on Boarding Area B's west side, end and two short wings; window sizes on its airfield side; lights on the airfield side at night; whether the app draws the relation today; whether a contract for Boarding Area C's roof has been let.
- Superbay hangar: the north-east wall close up; whether work outside has begun since 26 September 2026.
- Terminal 2: the south walls of pier and neck behind parked aircraft; the kerb front below the canopy, the wings' kerb side and their colours in sun; the kerb, the north side and the airfield block at night; whether the terrace's glass room reaches the front.
- Boarding Areas G and A: the piers' ends close up; the glass bays marked I; small windows on A; night; how far Terminal 3's new frame hides G today.
- Grand Hyatt: the west side and the back podium close up; night; whether the glass is blue or green by itself.
- United hangars: the arches' back ends; night; how the doors usually stand.

Build meanwhile:

| Open point | Build |
|---|---|
| Boarding Area B, west side and end | the airfield side's window band |
| Superbay doors | all closed, four leaves a side |
| Terminal 2, south side | as [its brief](../briefs/ksfo-terminal-2.md) reads the landing film; the terrace mirrored |
| Boarding Areas, glass bays not seen | as listed, between the bridge boxes |
| United doors | half open toward the tower, the owner's choice |
| Terminal 2, kerb front | panel above, slate band without lettering, four rows of panes |
| Night, all but Terminal 1's front | the look guide's average for terminals; the hangar dark

## References

Links only. The photos are copyrighted and are not committed.

| Link | Shows | Date |
|---|---|---|
| [Tower top, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_-_June_2025_-_Sarah_Stierch_02.jpg) | cab, crown, notch and louvres from the landside | 2 June 2025 |
| [Tower whole, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_-_June_2025_-_Sarah_Stierch_01.jpg) | full height from the landside | 2 June 2025 |
| [Tower over the Terminal 2 AirTrain station](https://commons.wikimedia.org/wiki/File:2025-08-12_09_12_06_View_of_AirTrain_SFO%27s_Terminal_2_station_and_the_control_tower_at_San_Francisco_International_Airport_in_San_Mateo_County,_California.jpg) | nearly level view of the ribbon and profile | 12 August 2025 |
| [Front, tower gallery](https://front.global/project/sfo-control-tower/) | airfield side, dusk glow, view up the ribbon | about 2015 to 2016 |
| [Webcor, roof project](https://www.webcor.com/projects/sfo-international-terminal-building-itb-roof-upgrade-project) | new roof close up; whole west front, part scaffolded | uploaded about June 2026 |
| [Departing flight, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Aerial_view_of_SFO_from_departing_flight,_September_2025.JPG) | **whole east side**, close to the tower's view, looking roughly south-west; hoists of the roof project in place | 9 September 2025 |
| [Aerial 01, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_01.jpg) | terminals from the north-east; new roof, terrace curve, C4C steel | 19 September 2026 |
| [Aerial 03, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg) | east side square on, looking west; no scaffold | 19 September 2026 |
| [Tower at dusk, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_-_April_2018_%280463%29.jpg) | ribbon lit blue, from the south-west | 29 April 2018 |
| [Terminal 3 West concept deck](https://www.sf.gov/sites/default/files/2024-02/240214_CDRC_CONCEPT_PHASE.pdf) | page 6, oblique 3D view of the east side before the roof project | October 2023 |
| [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) | both structures from above | 19 March 2026 |
| [West front from the kerb, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_IT_%2835656942334%29.jpg) | trusses, columns, shield and lettering, looking along the front; before the roof work | 10 August 2017 |
| [Great hall, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:2025-08-12_09_20_15_View_of_the_G_gate_side_of_the_International_Terminal_at_San_Francisco_International_Airport_in_San_Mateo_County,_California.jpg) | columns, trusses and skylights from inside | 12 August 2025 |
| [Terminal G AirTrain station, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_Airtrain_International_Terminal_G_station,_September_2017.jpg) | the slot between hall and station, white panels | 22 September 2017 |
| [Courtyard 4 Connector drawings](https://media.api.sf.gov/documents/251117_CRDC_CD_Phase_III_C4C.pdf) | what will fill the north-east joint; renderings and elevations | November 2025 |
| [Terminal 3 West update](https://media.api.sf.gov/documents/260518_SFO_T3W_CDRC_UPDATE.pdf) | the extra storey added on Terminal 3 West's airside | 18 May 2026 |
| [Kerb front of Terminal 1, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:2025-08-12_09_08_29_The_front_of_Harvey_Milk_Terminal_1_viewed_from_AirTrain_SFO_at_San_Francisco_International_Airport_in_San_Mateo_County,_California.jpg) | the curved front by day, from the train | 12 August 2025 |
| [RDH, Terminal 1 front](https://www.rdh.com/our-case-studies/san-francisco-international-airport-harvey-milk-terminal-1-boarding-area-b/) | **front at dusk**, canopy lights | undated |
| [Kuth Ranieri, Terminal 1](https://kuthranieri.com/san-francisco-international-airport-terminal-1c/) | front square on, at dusk; final phase | page of August 2024 |
| [Runway film](https://www.youtube.com/watch?v=VHfOZty2bTc) | airfield sides of Terminals 1 and 2 and Boarding Area C, 0:25 to 2:40 | uploaded 6 September 2026 |
| [Aerial 02, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_02.jpg) | hangar and Terminal 1 from the north | 19 September 2026 |
| [Take-off film](https://www.youtube.com/watch?v=MgWgBnJnHrs) | **hangar, south-west wall and roof**, 1:38 to 1:52 | 26 September 2026 |
| [Hangar's foot from Terminal 2, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:N27274_@_SFO,_2025-12-06.jpg) | sharp view of wall, panel, sheds and fire station | 6 December 2025 |
| [Terminal 2 kerb, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_-_June_2025_-_Sarah_Stierch.jpg) | panels, ledge, slate band, glass | 2 June 2025 |
| NAIP aerial photos, [terminals](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/37122/m_3712229_ne_10_060_20240520.tif) and [hangar](https://naipeuwest.blob.core.windows.net/naip/v002/ca/2024/ca_060cm_2024/37122/m_3712221_se_10_060_20240520.tif) | roof surfaces, solar panels, skylights | 20 May 2024 |
| [USGS lidar CA_CaliforniaGaps_3_B23](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_CaliforniaGaps_3_B23/ept.json) | every roof in the three newer chapters | September and November 2023 |
| [FAA obstacle file](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP) | hangar's height and lamp | file of 24 December 2026 |
| [Airport Improvement](https://airportimprovement.com/digital-edition/pdfs/airportimprovement_202007.pdf) | Terminal 1's glass, skylights, areas | July 2020 |
| [Superbay builder](https://www.nibbi.com/market/aviation/sfo-superbay-hangar-renovation/) and [ENR](https://www.enr.com/articles/63549-historic-hangar-at-san-francisco-international-airport-will-get-upgrade) | renovation scope and dates | 2026 |
| [Airport Commission minutes](https://www.flysfo.com/sites/default/files/2026-09/m082526S%20v2.pdf) | award of the Superbay contract | 25 August 2026 |
| [Station aerial](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_station,_September_2025.JPG) | **G's airfield side**; hotel from the north-east | 9 September 2025 |
| [Aerial from the west](https://commons.wikimedia.org/wiki/File:Aerial_view_of_San_Francisco_International_Airport_dllu.jpg) | **west sides of both piers**, blocks and hall; older roof, old Terminal 1 | 14 April 2018 |
| [Hotel from the south](https://commons.wikimedia.org/wiki/File:Harvey_Milk_Terminal_1_Community_Day_-_July_2019_%287410%29.jpg) and [from the airfield side](https://commons.wikimedia.org/wiki/File:Harvey_Milk_Terminal_1_Community_Day_-_July_2019_%287391%29.jpg) | **front, podium, panes** | 20 July 2019 |
| [Airport at night](https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_at_night.jpg) | piers' roofs dark, lamps on G's edge | 16 November 2005 |
| [Hotel entrance](https://commons.wikimedia.org/wiki/File:Grand_Hyatt_at_SFO.jpg) | front, glass box, podium | 28 May 2022 |
| [Landing film](https://www.youtube.com/watch?v=IshOIwXt7Xs) | **United hangars from the runway**, 1:57 to 2:01 | 7 March 2026 |
| [Bond statement](https://flysfo.com/sites/default/files/2026-06/Series%202026CDE%20OS.pdf) | gates, hotel, planned works | 2026 |
