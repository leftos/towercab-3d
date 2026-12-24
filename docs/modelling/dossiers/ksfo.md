# KSFO modelling dossier

San Francisco International as it stands: the control tower (in service since October 2016) and the International Terminal. Issue TC3D-466 (Model KSFO scenery).

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **A** is measured on the aerial, **F** is estimated from a photo scaled by the lidar, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_CaliforniaGaps_3_B23](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_CaliforniaGaps_3_B23/ept.json), points over the terminals flown between 18 September and 28 November 2023. Solid roofs are good to about 0.1 m in height and 0.3 m in plan. Vertical faces, glass and whip antennas return few points.
- **Aerial**: [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), Vantor image of **19 March 2026**, 0.34 m pixels, stated accuracy 8.5 m. It is the newest view of both structures from above.
- **Heights** are metres above local ground. Ground is 3.0 m at the tower (2.9 airside, 3.2 kerbside) and 2.5 m at the International Terminal, in the lidar's own datum (NAVD88 by 3DEP practice). Add the ground figure to get elevation.
- **OSM** ids, tags and geometry were read from Overpass on 23 December 2026.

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
- Put the eye at the cab roof centre above, not on the shell axis. The view is 270 degrees by HNTB and ENR, 235 by the FAA.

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
- No night photo later than 2016 was found, so today's colour programme is UNCONFIRMED.

### What a controller would notice

1. The cab is off-centre: pushed 5.6 m towards the airfield, over the edge of the shell.
2. The landside is split open from crown to base, with the glass ribbon set back between two cheeks.
3. The torch flare: more than twice as wide at the crown as at the waist, with a curved profile, not a cone.
4. Both the crown and the cab roof tilt, high on the airfield side.
5. The panel joints and dark slots lean and spiral.

## International Terminal

Renamed for Senator Dianne Feinstein; it opened in December 2000.

### Present state

- Newest imagery: aerial of 19 March 2026; [Webcor's project photos](https://www.webcor.com/projects/sfo-international-terminal-building-itb-roof-upgrade-project), undated on the page and uploaded about June 2026 by their file ids.
- **The roof is new, and older pictures are wrong for it.** A project [launched in May 2024](https://www.flysfo.com/about/media/press-releases/sfo-launches-project-upgrade-roof-senator-dianne-feinstein-international) replaced the roofing, added solar panels and restored the exterior steel and mullion caps. The old roof was dark grey; the new one is white with black panels.
- The west front stood behind scaffolding in four phases. The March 2026 aerial shows none that can be made out, and both wings are finished. SFO [expected completion in mid-2026](https://www.flysfo.com/about/media/press-releases/sfo-celebrates-quarter-century-international-terminal). No completion notice was found, so the finish is UNCONFIRMED. Model it without scaffolding.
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
| Two service cores | 35.6 m, tops 36.9 m | 8.3 by 14 m each, at u -74 and 66 | L |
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
- An interim walkway (way/550704742 and way/1339740188) runs round the site from Block G to the Boarding Area F rotunda. A second (way/1339740182) runs from Terminal 3 East to the rotunda. Both were standing in March 2026.
- The low connector along the north guideway, v 72 to 135, was still there in March 2026. SFO now [sends people walking to the International Terminal outdoors](https://www.flysfo.com/about/construction/terminal-3-construction) (page dated 19 October 2026), so its present state is UNCONFIRMED.
- The Terminal 3 AirTrain station (way/220838193) has been [closed since 4 November 2025](https://www.flysfo.com/about/media/press-releases/sfo-outlines-changes-coming-next-phase-terminal-3-west-project) until 2027. It was still standing in March 2026.
- **The Courtyard 4 Connector (C4C)** will fill the gap, centred near 37.6173, -122.3884. Its [November 2025 drawings](https://media.api.sf.gov/documents/251117_CRDC_CD_Phase_III_C4C.pdf) give a roof 38.2 m and a plant room top 44.3 m above ground, taller than the International Terminal, with a lower wing along Block G's end.
- SFO plans to open the main expansion in autumn 2027 and the six-storey building in early 2028. How far C4C had risen by December 2026 is UNCONFIRMED. The latest view shows no building, so leave it out.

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
| Solid walls, Blocks G and A, stations | smooth white panels with dark joints | `#F2F3F0` |
| Roofs of Blocks G and A | grey-beige | `#AEAF9F` |

### At night

- The hall glows from within. Lamps on the ticket islands light the underside of the roof, which throws a soft light back down, P [SOM](https://www.som.com/?p=44104). So the west glass and the centre skylights glow warm white, about `#FFE9C8` (I).
- A computer-controlled colour lighting system is fitted to the front, P [Aviation Pros, 2015](https://www.aviationpros.com/article/12146472/sfos-air-traffic-control-tower). Whether it still runs after the façade work, and in which colours, is UNCONFIRMED.
- The obstacle file gives the lighting of both roof records as unknown. No obstruction light was identified in photos: UNCONFIRMED.
- No dated night photo of the exterior was found.

### What a controller would notice

1. The three-part roof line: two wide wings with a shorter arch between them, dipping where they meet.
2. The roof running well past the glass at both ends as an open trellis.
3. The white roof with black solar strips and five blue-green pointed ovals across the middle.
4. White open trusses standing outside the glass on tall paired columns.
5. The two long flat white blocks of G and A at either end, lower than the hall, with AirTrain running through the slots.

## UNCONFIRMED

- Tower: published cab floor and eye height; louvre slot count; where the red lamps sit; today's night colours.
- International Terminal: that the roof and front work is finished; colour lighting on the front; obstruction lights; whether both end trellises still look the same after the work (the north one reads glassy and the south one solid in the March 2026 aerial).
- Joints: how far the Courtyard 4 Connector had risen by December 2026; whether the north guideway connector still stands.

## References

Links only. The photos are copyrighted and are not committed.

| Link | Shows | Date |
|---|---|---|
| [Tower top, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_-_June_2025_-_Sarah_Stierch_02.jpg) | cab, crown, notch and louvres from the landside | 2 June 2025 |
| [Tower whole, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_-_June_2025_-_Sarah_Stierch_01.jpg) | full height from the landside | 2 June 2025 |
| [Tower over the Terminal 2 AirTrain station](https://commons.wikimedia.org/wiki/File:2025-08-12_09_12_06_View_of_AirTrain_SFO%27s_Terminal_2_station_and_the_control_tower_at_San_Francisco_International_Airport_in_San_Mateo_County,_California.jpg) | nearly level view of the ribbon and profile | 12 August 2025 |
| [Front, tower gallery](https://front.global/project/sfo-control-tower/) | airfield side, dusk glow, view up the ribbon | about 2015 to 2016 |
| [Webcor, roof project](https://www.webcor.com/projects/sfo-international-terminal-building-itb-roof-upgrade-project) | new roof close up; whole west front, part scaffolded | uploaded about June 2026 |
| [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) | both structures from above | 19 March 2026 |
| [West front from the kerb, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_IT_%2835656942334%29.jpg) | trusses, columns, shield and lettering, looking along the front; before the roof work | 10 August 2017 |
| [Great hall, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:2025-08-12_09_20_15_View_of_the_G_gate_side_of_the_International_Terminal_at_San_Francisco_International_Airport_in_San_Mateo_County,_California.jpg) | columns, trusses and skylights from inside | 12 August 2025 |
| [Terminal G AirTrain station, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SFO_Airtrain_International_Terminal_G_station,_September_2017.jpg) | the slot between hall and station, white panels | 22 September 2017 |
| [Courtyard 4 Connector drawings](https://media.api.sf.gov/documents/251117_CRDC_CD_Phase_III_C4C.pdf) | what will fill the north-east joint; renderings and elevations | November 2025 |
| [Terminal 3 West update](https://media.api.sf.gov/documents/260518_SFO_T3W_CDRC_UPDATE.pdf) | the extra storey added on Terminal 3 West's airside | 18 May 2026 |
