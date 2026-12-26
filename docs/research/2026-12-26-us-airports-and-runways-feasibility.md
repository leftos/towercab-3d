# Can we build all US towered airports, and level and light every runway?

Date: 2026-12-26

The evaluation asked for by TC3D-636, of two proposals: TC3D-634 (Build all 534 US towered airports in 3D from public laser scans) and TC3D-635 (Level and light every runway in the world). Seven trials and studies on one day; nothing of them is in the app. Pictures: [canvas](../plans/canvases/tc3d-636-feasibility/index.html).

## Verdicts

- **TC3D-634: yes to the eye heights, a smaller version for the buildings.** A script can correct the camera at 294 of 534 towers now, to about 1 m. The script that turns a laser scan into buildings works, but its bare walls look worse than the app's own buildings until they carry the app's windows and doors.
- **TC3D-635: yes to the level runways, in the form already settled as TC3D-210; lights after the night look.** The ground, the wheels and the insets can agree within 2 cm. Lights cost almost no graphics time, but cannot look right before TC3D-185 darkens sky and ground together.
- **The proposals' four and three days hold for a first working version of each, not for the whole.** Judged from this repository's own items: 10 to 25 working days for TC3D-634, 12 to 23 for TC3D-635, without the waits for the owner.
- **No licence stops either,** as long as no shipped figure comes from Cesium's terrain, Google, Bing or Esri.

## TC3D-634: all US towered airports

| Question | Found |
|---|---|
| Are the shipped eye heights wrong? | Yes, and more than claimed: at the 294 clear fields the camera stands a median 10.8 m above the estimated eye. The FAA figure counts the antennas, and the app adds it to the field elevation instead of the tower's own ground |
| Can a script correct them? | 294 fields are clear, 179 need a person, 25 give no result, 36 have no survey. Error at the four clear towers whose eye is known: 0.5 m or less. Wrong roofs at KDEN and KLAX were flagged unclear |
| What must be shipped? | The eye's elevation less the app's field elevation, and the tower's corrected position (the listed point is a median 2.7 m off) |
| Survey to model by script | KSJC, then KHGR without a change: 186 of 195 and 61 of 62 buildings of 60 m² or more. Withheld points lie 0.07 and 0.05 m from the mesh (median), 0.60 and 0.44 m (95%) |
| Towers | Both miss the 1 m goal at 95%. A tower fitted one roof layer wrong still scored well, so the score alone does not catch a wrong tower |
| Look | Better heights, roofs and tower outline; worse walls: no windows, hangar doors or edge lines, and corners that wander |
| Size | 4.4 to 7.0 MB an airport, so 2.3 to 3.7 GB for all. The signed list holds 4 MiB: enough with a few files an airport, not with one file a building |
| Collisions | TC3D-461 (approved one by one, as the airport stands today, no jet bridges, masts or signs) and the name "official TowerCab 3D scenery" would need the owner's exemption for a generated tier |

## TC3D-635: every runway level and lit

| Question | Found |
|---|---|
| Runway heights in the data | 1,742 runways at 1,497 airports with pavement data have no end height in the bundled file, closed ones included. The file the app downloads and uses has 6,598 open ones at 6,027 airports. An empty height is drawn as sea level: 20 airports with a tower are hit, KORD, KHLN, KMGE and KDPG among them. For a true height: FAA records, then the USGS elevation model (0.04 m median error), then Copernicus (about 1 m), then the field elevation |
| Pavement extractor | It loses exactly one paved area at practically every airport (597 of 600 sampled), and airports with a single area vanish: about 5,700, five tower fields among them (KHQZ, KPOC, KPOU, KRHV, KSAC). The claim that taxi lines became holes does not hold today; it would come true if only the lost area were fixed, so both halves land together |
| One height for ground, wheels and insets | KORD 09C/27C: from 204 m apart to 1.1 cm. YMML 16/34: from 26 m to 1.9 cm. With the greenfield surface of TC3D-210, insets sharing the main view's surface |
| The tower camera | Does not join by itself: its height comes from the field elevation. KORD's stays 4.4 m too high over the new ground |
| True height | The settled design keeps Cesium's level: KORD ends up about 2 m off the 2022 US survey. True height everywhere is a data project of its own |
| The camera lift of the TC3D-210 spike | Explained: Cesium's collision guard pushes the camera over a coarse tile. `feat/custom-scenery` already turns the guard off |
| Time to fit an airport | 12 to 21 s on the PC in the page, in a worker later; an iPad is estimated at 40 to 60 s and was not measured |
| Lights at KSFO | 8,542, for less graphics time than the timer's scatter of 0.03 ms (RTX 4090); ten times as many for about 0.03 ms |
| Where the lights stand | The shipped runway ends are 13 to 216 m off the FAA's at KSFO, so US lights need the FAA's data: it has positions for 2,461 of 2,490 ends at the app's tower airports |
| How to draw them | One instanced Cesium command after the weather stage. Cesium's points go grey in fog and are cut by the ground |

## Terms

| Source | May we ship what is made from it? |
|---|---|
| USGS surveys, FAA obstacle and airport records, OurAirports, NAIP photos | Yes, with a credit line |
| Copernicus elevation | Yes, with its two fixed notices |
| OpenStreetMap | Yes, under the ODbL: light positions as an open file, buildings with their footprint table |
| X-Plane's apt.dat, its lights included | Yes, under the GPL with its copyright line. Never merged into one table with OpenStreetMap data |
| Heights sampled from Cesium's terrain | No. The terms forbid storing or redistributing them |
| Google, Bing and Esri imagery | No, by a person or a model |

Two things found beside the question concern what the project does today: the shipped pavement file lacks apt.dat's copyright line, and the dossiers of the official scenery measured on Esri's imagery, which Esri's terms do not allow for published work without permission.

## What the owner decided

- Eye heights at the 294 clear towers go into the current release.
- Generated buildings become the base layer of all US airports, under the official scenery, with the app's own windows and doors: the walls and 20 airports first, then the rest. The owner approves the method and the sample; checks and an agent's look release the others.
- The two data faults go into the current release, the TC3D-210 surface into the next, the lights after the night look.
- Official scenery is measured on free photos and laser scans from now on; the airports already published stay as they are.
- apt.dat's copyright line and credit come with the pavement fix.

## Not checked

- Any iPad, frame time with generated airports, and the lights against dated night photos.
- Eye heights at small towers, whose true value nobody publishes.
- GitHub's limit on creating many releases in a row; 534 may take hours.
- USGS wording and Cesium's rules on AI use of rendered stills, which Cesium should be asked about.

## Repeating it

The scripts are beside the pictures ([README](../plans/canvases/tc3d-636-feasibility/README.md)). The eye heights come from the public survey tiles (`usgs-lidar-public`) in a 140 m square around each tower: the lowest solid roof layer of 25 to 250 m² within 15 m of the listed point, less 3.0 m. The buildings come from the same tiles inside OpenStreetMap footprints.
