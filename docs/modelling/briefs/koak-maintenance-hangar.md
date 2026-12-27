# Brief: KOAK Oakland Maintenance Center hangar

Issue TC3D-577 (Model KOAK: Oakland Maintenance Center hangar). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Oakland Maintenance Center hangar" chapter of the KOAK dossier](../dossiers/koak.md#oakland-maintenance-center-hangar). Read [the modelling guide](../README.md) and [the KOAK lessons](../koak.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, M, F, I are the dossier's. **N** is measured on a NAIP photo (public domain, 20 May 2024 or 18 May 2022). **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- **No number comes from Esri, Google or Bing.** Every size was measured again for this brief on the lidar of 14 August 2019 and on four solved ground photos of 5 February 2018.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No lettering, no logo, no advertising picture, no vehicles.
- **Built although it is to go.** The environmental report of October 2024 says it will be demolished and gives no date. The owner ruled on 25 December 2026 to model it. The NAIP photo of 20 May 2024 shows roof, trusses and ducts as the lidar has them, and an air photo of 12 March 2025 shows it standing.

| | |
|---|---|
| Script | `scripts/scenery/koak/maintenance_hangar.py`, started from `scripts/scenery/koak/run_up_enclosure.py` |
| Output in `scenery/KOAK/` | `maintenance-hangar.glb`, no `role` |
| Origin, at ground level | Middle of the hangar roof, 37.717844, -122.209389 |
| Real ground there | 2.76 m elevation |
| Blender +X is **u**, bearing | 48.4, along the trusses, from the south-west doors to the north-east doors |
| Blender +Y is **v**, bearing | 318.4, toward the apron on the north-west side |
| Manifest `rotation`, and the axis for `views.at` | 48.4 |
| Manifest `height` | 0. See "In the app" for the ground check |
| Skirt | 5 m, to -5.0, on every wall and post that meets the ground |

Heights are metres above the origin. "|u|" means both sides, mirrored about u 0: the halves agree within 0.1 m in the lidar.

**The words used here.** A *wing* is one of the two halls. The *core* is the low part between them. The *gables* are the four end walls of the wings. The *middle roof* is the flat roof that bridges the core. A *leaf* is one sliding door panel. The *office* is the four-storey block at the south-east end, the *annex* the low one at the north-west end.

## Rulings

| Point | Ruling and reason |
|---|---|
| Trusses | **Every bar is built,** 324 of them, at its real place. They are what the hangar is known by, and all cost about 4,000 triangles |
| Billboards | **Left out,** with their frames and lamp arms: advertising that changes, never seen from the cab. See "Questions for the owner" |
| Plant on the core's roof | **Plain boxes and ducts only,** from 1.5 m above the deck up. The cab sees none of it; an aircraft does |
| Dark blotches on the roof | **Soft patches, at most 5 L\* darker.** The real ones are about 25 darker, but the look guide stops weathering at 6 |
| Outside stairs on the north-west gables | **Built** as landings, flights and posts: from the cab they are the only marks on those walls |
| Obstruction lights | **None.** The FAA obstacle file has no record for this building (read 24 December 2026) |
| Night | **Dark.** It is empty, and the only known light is that of the billboards |
| Card picture | **Stays.** It shows the tower, the airport's own mark. The hangar stands 1.1 km from it, and no picture of 640 by 360 holds both well |

## What a controller and a pilot notice

The cab's eye is at u -704.7, v 867.6, about 69.0 m above this model's ground. It looks down on everything here, from the north-west.

| Part | Distance | Bearing | Below the horizon |
|---|---|---|---|
| Western corner, foot | 1,018 m | 100 | 3.9 degrees |
| South-west eave, near end | 1,016 m | 100 | 2.5 |
| Top of the nearest truss | 1,073 m | 97 | 1.9 |
| Annex roof | 1,056 m | 97 | 3.3 |
| Foot of the northern corner | 1,119 m | 94 | 3.5 |
| Foot of the southern corner | 1,125 m | 105 | 3.5 |

- **At 1,050 m one metre is 1.6 pixels at 60 degrees, and 7 at 15.** The building is about 300 pixels wide there. A top chord is 0.7 of a pixel, a post half of one: the trusses are a pale tangle, and their colour matters more than their thickness.
- **Seen from the cab:** the two north-west gables, the annex, the south-west doors under their sloped eave, the western wing's outer slope, a strip of the middle roof, about 40 percent of the eastern wing's inner slope, and all trusses against roof and ground.
- **Never seen from the cab** (worked out on the lidar): the core's roof and all its plant, the office, the north-east doors, the south-east gables. An aircraft on approach or taxiing sees them.

| Order | From the cab | Care |
|---|---|---|
| 1 | Two tall white gables with a dark gap between them | Roof line exact |
| 2 | The long pale door side under a bright sloped eave, with two dark upright lines | Eave shape; leaf steps |
| 3 | White trusses over the middle | Every bar straight, no crawling |
| 4 | Blue-grey skirt and two dark stairs on the gables | Tone only |
| Plain | Office, north-east doors, core | Right shapes, few triangles |

## Six things that must be right

1. **The wings' roofs are not even gables.** The ridge lies near the doors, at |u| 54.55. Outward it falls 2 m, inward 10 m.
2. **The eave is a broad slanted face,** from 27.70 m down and out to 24.75 m, not an edge.
3. **The trusses stand above the roof:** eleven parallel planes in groups of 3, 3, 2 and 3.
4. **The middle roof bridges the core between two groups only,** v 12.55 to 41.40. Elsewhere the core lies open, 10 m lower.
5. **The door leaves step outward toward the middle,** by 0.65 m twice.
6. **One straight dark line crosses each gable,** from the core's edge at 17.7 m to the doors' head at 25.0 m. It is not parallel to the roof.

# Parts and sizes

## Wings

One section, carried from gable to gable. All L.

| \|u\| | 17.60 | 44.40 | 54.55 | 76.50 | 78.75 |
|---|---|---|---|---|---|
| Top | 19.62, inner edge | 26.92, meets the middle roof | **29.69**, ridge | 27.70, eave | 24.75, drip edge |

- Straight lines join the points. Between 17.60 and 54.55 the roof is `14.83 + 0.2723 |u|`.
- **Ends of the roof:** v -66.75 and 66.75. Its edge there is a white band 0.30 m deep (S).
- **Inner edge:** a face 0.30 m deep at |u| 17.60 (S), and an underside back to the wall at |u| 18.0.
- **Eave:** the slanted face is roof, not wall. From the drip edge a flat underside at 24.75 m runs in to the doors.
- **Inner walls:** |u| 18.0, from the core's roof up to the underside of the roof. North of v 59.45 they run down to the annex roof (L).

### Gables

| Part | Value | Basis |
|---|---|---|
| Lower wall | v ±66.57, \|u\| 18.0 to 76.95 | L |
| Dark line | `h = 15.50 + 0.1235 \|u\|`: 17.72 m at \|u\| 18, 21.68 at 50, 25.01 at 77 | L, M on three photos |
| Upper wall, above the line | v ±66.40, 0.17 m further in | L |
| Skirt band | Ground to 3.1 m, `skirt_blue`, flush | M: 2.7 to 3.2 on the north-east wing; the others F |
| Upright dark strip at the doors | \|u\| 76.10 to 76.45, ground to the line, flush `dark_gap` | M, within 0.4 m |

- **Build the line as the step itself:** the lower wall ends 0.20 m under the line with a top that slants outward and down by 0.05 m. The 0.20 m of upper wall just above that ledge is one row of `dark_gap`.
- **Six lamp clusters** on the north-west gables only: middles at |u| 69.5, 47.2 and 25.5, heights 24.8, 21.8 and 20.15 m (L). Each is a bar 3.4 m long and 0.08 m thick, 0.6 m out from the wall, on two arms, with four boxes 0.45 by 0.35 by 0.30 m (S). `plant_grey`, unlit.
- No other openings, vents or pipes on the gables.

### Doors

| Leaves | v | Outer face, \|u\| | Basis |
|---|---|---|---|
| Outer pair | ±66.1 to the next leaf | 76.95 | L |
| Second pair | -44.3 to -22.35, and 21.8 to 43.55 | 77.60 | L |
| Middle pair | -22.35 to 21.8 | 78.25 | L |

- The north-east side is measured. **The south-west side mirrors it:** the photo of 5 February 2018 puts its two north steps on the mirror image, within its error of 0.4 m (M).
- **Each step is an upright face 0.65 m deep in `dark_gap`,** from the ground to the underside of the eave. Seen from the north-west only the two at v 43.55 and 21.8 face the viewer. The photos of 2018 and 2022 show just these two dark lines.
- **At v -0.3 the two middle leaves meet in one plane.** Draw a line 0.05 m wide in the image (I).
- Leaves run up to 24.75 m. Their face is flat sheet, with drawn upright joints every 3.66 m and a level one at 2.6 m (level M, spacing S). Below 2.6 m the leaf has its full colour, above it 0.95 of that (F).
- At v ±66.1 to ±66.57 the gable's end closes the corner.

## Middle roof

- **Top:** 26.92 m, v 12.55 to 41.40, |u| to 44.40, where it runs into the slopes (L). It falls 0.05 m to both long edges.
- **Edge:** 0.30 m deep, white (S). Underside back to the walls.
- **Walls under it:** v 12.85 and 41.05, white corrugated sheet, from the core's roof and the wings' slopes up to the underside (M for the north one, within 0.3 m; the south one I).
- **Slanting struts outside both walls** (L), `truss_white`, 0.25 m square. All seven at each wall:

| u | At the wall | Lower end |
|---|---|---|
| 0, ±9.15 | 23.4 m | Core deck, v 49.3 and 4.55 |
| ±24.7 | 26.4 m | Wing roof, v 49.4 and 4.5 |
| ±31.9 | 26.3 m | Wing roof, v 48.8 and 5.1 |

## Trusses

All L unless marked. **The planes lie at `v = 58.94 - 9.145 k`,** k 0, 1, 2, 5, 6, 7, 8, 9, 11, 12, 13:

| Group | Planes, v | Braced bay: far plane **a**, near plane **b** |
|---|---|---|
| 1 | 58.94, 49.80, 40.65 | a 40.65, b 49.80 |
| 2 | 13.22, 4.07, -5.08 | a 13.22, b 4.07 |
| 3 | -14.22, -23.37 | a -23.37, b -14.22 |
| 4 | -41.66, -50.80, -59.95 | a -41.66, b -50.80 |

### In every plane

| Bar | From, \|u\| and height | To | Section |
|---|---|---|---|
| Top chord, one bar | 56.0, 29.30, inside the roof | 18.30, 34.10, level across to the other side | 0.45 wide, 0.40 high; its top is at 34.30 |
| Post | 18.30, the roof | 18.30, 34.10 | 0.30 |
| Diagonal | 17.25, 17.15 | 0, 34.10 | 0.40 |
| Outer strut | 39.10, 25.45 | 36.50, 31.75 | 0.25 |
| Core strut | 9.45, the core deck | 12.15, 22.10 | 0.25 |

- Heights are the bars' middle lines. A bar ends where it meets roof, deck or wall, 0.05 m inside.
- **The planes at 40.65 and 13.22 stand in the middle roof's edge.** There only what is above 26.92 m is built: no core struts, and diagonals from |u| 7.3 up.

### Between the planes

| Bars | Places | Section |
|---|---|---|
| Level ties in all seven bays, on the top chord | \|u\| 0, 9.15, 18.30, 27.45, 36.50, 45.55 | 0.22 |
| Level ties lower down | \|u\| 18.30 at 25.65 m; 6.10 at 28.05; 12.15 at 22.00 | 0.22 |
| Zigzag on the top chord, braced bays | \|u\| 0 b, 9.15 a, 18.30 b, 27.45 a, 36.50 b, 45.55 a, 54.0 b | 0.22 |
| Upright K at \|u\| 18.30, braced bays | From a, 25.70 m, up to b, 34.0 and down to b, 19.9 | 0.25 |
| Zigzag on the diagonals, braced bays | 0 a, 34.1; 6.10 b, 28.05; 12.15 a, 22.0; 17.25 b, 17.15 | 0.22 |
| Brace on the outer struts, braced bays | \|u\| 36.50 b, 31.7 to 39.10 a, 25.4 | 0.22 |

- **No bar runs from one group to the next.**
- **Sections:** the lidar shows chords 0.60 m wide and small bars 0.38, its spot included; the photo of 2018 shows chords as 0.35 and diagonals as 0.45 m. The table lies between them, good to 0.1 m. All bars are square boxes.
- **Count:** 95 in the planes, 119 ties, 96 braces, 14 struts at the middle roof: **324.**
- **Six masts** at |u| 46.4, v 59.3, 3.9 and -60.1, from the roof to 36.4 m (L), 0.10 m square (S), `truss_white`.
- No gusset plates, no bolts, no cables.

## Core and plant

- **Deck:** |u| to 18.0, v -65.7 to 59.45. 16.38 m at the walls, falling to 16.25 m at u 0 (L).
- **North wall:** v 59.45, |u| to 18.0, from the annex roof to 16.5 m (L). Three flush dark windows, 1.3 by 0.9 m (S), at u -10.0, 6.2 and 12.9, middle at 14.2 m (M, within 1 m).
- **Every box and duct below goes down to the deck,** so nothing floats. The real ducts stand on legs.

| Part | Plan, u and v | Top | Basis |
|---|---|---|---|
| Four fan units, v -1.9 to 4.2 | u -9.2 to -6.3; -3.9 to -0.6; 0.0 to 3.4; 4.8 to 7.8 | 19.75; 20.5; 20.5; 19.75 | L |
| Cross ducts, north | u -17.5 to -1.5 and 1.2 to 17.5, v 10.8 to 12.4 | 19.3 | L |
| Their links | u -3.4 to -1.5 and 1.2 to 3.0, v 4.2 to 10.8 | 19.3 | L |
| Cross ducts, middle | u -17.5 to -6.5 and 5.5 to 17.5, v 5.0 to 6.4 | 19.35 | L |
| Duct, south-east | u 1.0 to 17.5, v -4.9 to -3.2; then u 15.9 to 17.5, v -10.4 to -4.9 | 19.8 | L; the bend simplified |
| Duct, south-west | u -17.5 to -2.0, v -10.4 to -8.8; then u -3.4 to -1.7, v -8.8 to -1.9 | 19.2 | L |
| Box by the office | u -5.3 to 0.0, v -62.2 to -57.4 | 21.0 | L |
| Two boxes beside it | u -8.1 to -5.4, v -63.3 to -57.5; u -14.0 to -9.6, v -65.0 to -62.6 | 19.05; 19.2 | L |
| Lone box | u -9.0 to -6.6, v -23.5 to -19.7 | 18.9 | L |
| Three coolers | u 8.5 to 14.0; v -21.8 to -19.3, -16.7 to -14.3, -12.2 to -9.5 | 18.15 | L |
| Their hoods, round, 2.6 m across | Middles 16.7, v -20.3, -14.8 and -10.7 | 23.1 | L |

Hoods: a pipe 1.2 m across from the deck or roof (S), a flat cone 0.5 m high on it.

### Ducts on the wings

| Part | East | West | Basis |
|---|---|---|---|
| Ridge duct, plan | u 60.2 to 61.5, v -30.6 to 30.6 | u -63.7 to -62.3, v -30.6 to 34.6 | L |
| Its top above the roof | 1.40 m | 1.37 m | L |
| Cross duct, its middle line | From the ridge duct at v 0.0 level to u 43; then to u 32, v -9.65; then level to u 17.6 | From the ridge duct at v 2.0 to u -45; then to u -32, v -9.65; then level to u -17.6 | L |
| Its width, and its top above the roof | 1.6 and 1.55 m | 1.6 and 1.50 m | L |

- Closed box sections that follow the roof's slope, with their foot 0.05 m inside it. At the core they join the south ducts.
- **Bends are plain mitres.** From the north-west the ducts are hidden but for their ends.

## Office

All heights within 0.15 m (M) unless marked. The front looks along v -; its middle is u 0.

| Part | Value | Basis |
|---|---|---|
| Block | \|u\| 18.55, v -89.05 to -65.7, roof 20.42 m, flat, no parapet | L |
| Recess in the front | \|u\| to 7.75, face at v -87.85 | L |
| Outer bays | \|u\| 9.6 to 16.8, ground to 19.5 m, glass and panels at v -88.25 | M |
| Inner bays | \|u\| 0.65 to 5.70, ground to 19.7 m, glass and panels at v -87.75 | M |
| Rows of windows | 1.6 to 3.1 m (outer bays only), 8.4 to 9.9, 13.0 to 14.5, 17.2 to 18.7 m | M |
| Panes | Six in an outer bay, 1.20 m each; four in an inner bay, 1.26 m | M |
| Between the rows | `office_panel` | F |
| Entrance glass | Inner bays, 0 to 3.35 m, four panes each | M |
| Canopy | \|u\| to 7.2, v -90.2 to -87.85, 3.4 to 4.4 m, `canopy_blue` | L, M |

- Piers, side walls and the band above 19.7 m are `plain_white`, with block courses drawn every 0.6 m (S).
- **Three round pipes** on the north-east side: 0.6 m across, u 19.1, v -67.4, -68.8 and -70.2, from the ground to 21.5 m (L, M; number S).
- The step from 20.42 m down to the core's deck at v -65.7 is a plain wall.

## Annex, stairs and sheds

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| Annex | \|u\| 18.6, v 59.45 to 81.15 | 7.46 m, flat | L |
| Its skirt band | All round, ground to 1.5 m, `skirt_blue` | | F |
| Roller doors, north-east side | v 73.0 to 76.9 and 77.7 to 80.8 | Ground to 5.4 m | M, within 0.7 m |
| Roller doors, north-west side | u -9.5 to -4.9 and -0.9 to 2.7 | Ground to 5.4 m | M, within 1 m |
| Box on its roof | u -1.9 to 3.5, v 63.2 to 66.4 | 9.9 m | L |
| Two hoods as above | Middles -6.5, v 61.3 and 64.1 | 14.2 m | L |
| Shed at the western wing, south-east side | u -53.0 to -22.5, v -69.2 to -66.57 | 4.0 m | L |
| Shed at the eastern wing, north-west side | u 26.4 to 34.8, v 66.57 to 71.9 | 3.8 m | L |

Roller doors are flush faces in `plant_grey`, running down into the skirt.

**Stairs** (L): three flights, 3.0 m a flight, on four posts 0.15 m square (S).

| | Western stair | Eastern stair |
|---|---|---|
| Plan | u -49.5 to -41.4, v 67.0 to 69.8 | u 40.3 to 43.3, v 67.0 to 74.6 |
| Landings at 12.1 and 6.3 m | u -43.6 to -41.4 | v 67.0 to 69.0 |
| Landings at 9.3 and 3.2 m | u -49.5 to -47.4 | v 72.2 to 74.6 |
| Flights | Between the landings, side by side, each 1.2 m wide (S) | The same |

- Landings and flights are slabs 0.20 m thick. A closed rail panel is left out; one rail 0.08 m thick runs 1.05 m above each outer edge.
- The lowest flight goes from 3.2 m down to the ground.

# Footprint, neighbours and OSM ids

| Id | What it is | Covered by |
|---|---|---|
| way/23631695 | Hangar and office, `building=hangar`, no height | Wings, core and office. Its edges lie within 1.2 m of the lidar, but for the north-east side, which is drawn 3.5 m short |

- **Hide this one and nothing else.** Read again from the OSM API on 26 December 2026.
- **Stay drawn:** way/467161380 and way/467161381, small buildings by the car park, from u 116. The model ends at u 78.75.
- The annex, stairs and sheds are not in OSM, so the model brings them.
- The sheds and containers beyond v 84, the tanks, pipe racks and trailers by the car park are separate things and are not built.

Entry in the shared `scenery/KOAK/manifest.json`, written by `install` in `common/manifest.py`:

```json
{
  "id": "maintenance-hangar",
  "modelFile": "maintenance-hangar.glb",
  "scale": 1,
  "position": { "lat": 37.717844, "lon": -122.209389, "height": 0, "rotation": 48.4 },
  "replaces": ["way/23631695"]
}
```

- **The airport's `version` goes from 1.0.0 to 1.1.0:** a new building raises the middle number. `install` keeps the number it finds, so write it into the file by hand.
- The entries `tower` and `run-up-enclosure`, `cameraPosition` and `card.webp` stay as they are.

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | Roofs with their edges, eaves, walls, the step at the dark line, leaf steps, every truss bar, ducts, plant boxes, hoods, office recesses and canopy, stairs, sheds, lamp clusters |
| **Flush cells of another material** | Skirt bands, dark strips, roller doors, windows |
| **Relief and colour in an image** | Corrugation, sheet joints on the doors, block courses, window bars, roof patches |
| **Left out** | Billboards with their frames and lamps, bolts, ladders, vents, thin pipes, whips on the trusses, flagpoles, fences, containers, tanks, plant lower than 1.5 m above its deck, everything inside |

At 300 m a post is 1.7 pixels and a tie 1.2, and they read one by one. At 1 km they merge to a tone. At 3 km only the two gables and a pale haze between them are left.

# Materials

Ten, all opaque and single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `roof_white` | All roofs, decks, eaves, tops of ducts and boxes | `#D9DAD8` | 0.90 | 1 |
| `wall_white` | Gables, inner walls, walls under the middle roof, core's north wall, annex, sheds: corrugated | `#E4E5E3` | 0.55 | 1 |
| `plain_white` | Door leaves, office piers and sides, roof edges, undersides shaded 0.80 | `#DFE0DE` | 0.60 | 1 |
| `truss_white` | Trusses, struts, masts. No image | `#D9DAD8` | 0.60 | 1 |
| `skirt_blue` | Bands at the foot of gables and annex. No image | `#98A3AF` | 0.65 | 1 |
| `plant_grey` | Ducts' sides, plant, hoods, pipes, roller doors, lamps; stairs shaded 0.50. No image | `#B9BDBF` | 0.65 | 1 |
| `office_panel` | Panels between the windows. No image | `#A7ACAB` | 0.55 | 1 |
| `office_glass` | Windows and entrance | `#1E3034` at the sill to `#2A3338` at the head; bars `#8F9498` | 0.15 | 5.5 |
| `canopy_blue` | Canopy, nothing else. No image | `#7389AA` | 0.60 | 1 |
| `dark_gap` | Line and strips on the gables, leaf steps, core windows. No image | `#3A3C3E` | 0.90 | 1 |

**Where the colours come from.** The photos are not calibrated, so they serve for ratios.

| Part | Reading, 5 February 2018 | Taken |
|---|---|---|
| Gable in sun | `#EFEFEF`, neutral, near the photo's limit | The guide's white panel |
| Doors against gable, same shade | `#6F7479` and `#6F767C`: equal within 1 L\* | One white paint, a little lower for flat sheet |
| Skirt against gable, same shade | 0.40, 0.46 and 0.56 of it in linear light | The white times that ratio, C\* 8 |
| Office panels against piers, in sun | 0.44 to 0.56 of them | The white times 0.50, 0.53, 0.53 |
| Canopy | `#475C7A` on the screen | Worked back through the app's tone curve. A documented accent |
| Roofs | NAIP 2022: all roofs L\* 82 to 85, C\* 3 to 4. NAIP 2024 is overexposed | One white for all, a step under the walls |

- **Worked out for the app, sun, by the guide's factor of 0.58:** `wall_white` L\* 70, `plain_white` 69, `roof_white` and `truss_white` 67, `plant_grey` 57, `office_panel` 52, `skirt_blue` 48. Judge colour in the app only, and change only the base that misses.
- Contact darkening as in the guide's section 8 on every wall that meets the ground; `ground_shade` does it. Under the eaves 0.80, fading out in 1.5 m.
- **Roof patches:** soft-edged, 2 to 8 m across, at most 5 L\* darker, on a tenth of the surface. NAIP shows them on the eastern wing, the middle roof and the core, hardly any on the western wing. That wing stays clean. Set them by vertex colour or by the choice of tile, and never let one repeat in sight.

## Images

Five, none over 1024 px, all drawn by the script. No photo is used, not even as a pattern.

| Image | Size | Holds |
|---|---|---|
| Corrugation, relief | 512 by 512 | 4.8 m, sixteen upright ribs 0.30 m apart (S), each beginning at mid-height, strength 0.25. Wraps both ways |
| Corrugation, colour | 512 by 512 | The same 4.8 m: sheets 1.2 m wide that differ by up to 1.5 L\*. No dark joints |
| Plain sheet, colour | 1024 by 1024 | Two strips: door sheets 3.66 m wide with joints at 0.92; block courses 0.6 m high at 0.95 |
| Roof, colour | 1024 by 1024 | 16 m, laps every 2 m at 0.96, soft patches. Wraps both ways |
| Office glass, colour | 512 by 512 | Six panes with bars 0.06 m wide, sill to head tone; one pane in five with a pale blind |

- Only `wall_white` has relief, so only its faces need tangents.
- Record "drawn by the script" as the source.

# Night

**Nothing gives light.** No glow image, no emissive factor, no red lamp. The state is as last known: Appendix J of the environmental report (2023) calls the building empty, and says its power lights the billboards. No night photo was found, so this is UNCONFIRMED.

- From the cab the hangar is then a large dark shape against lit car parks. That is right, and is not to be mended with window light.
- Walls L\* 11 to 17 and roofs under 17, C\* under 3, is the app's light.

# Building and judging

## The script and its helpers

**Start from `run_up_enclosure.py`:** it stands at the same airport, it has `--draft`, and it already builds hundreds of closed bars that end 2 mm inside each other without flicker.

| Need | Use |
|---|---|
| Wings, middle roof, ducts | Its `carry`: one section along a line, with mitred bends |
| Truss bars | Its `chain`, one ring at each end of a bar and one at each kink of a top chord |
| Blocks, sheds, plant | `box` and `extrude` in `common/mesh.py` |
| Office front | `relief` in `common/mesh.py`: bays and rows as sunk cells |
| Pipes and hoods | `pillar` in `common/mesh.py`, and `prism` between two rings for the cone |
| Level white tops in the matt roof paint | The idea of `matt_top` in `scripts/scenery/ksfo/international_terminal.py` |
| Export, checks, stills, install | `export` in `glb.py`; `standard`, `hidden_levels`, `Probe` and `Look` in `measure.py`; `photo`, `at`, `still` in `views.py`; `install` in `manifest.py` |

`carry` and `chain` would then be needed by two models. The modelling guide puts such helpers in `common/`: move both there, let the enclosure's script import them, and prove that its GLB stays the same byte for byte. `close`, which `carry` calls, reads the enclosure's own texture spots: hand those in as an argument.

## Traps to expect

- **Truss bars meet in one plane.** Ties, zigzags and chords all lie at the top chord's height. Give ties and zigzags different depths under the chord's top (0.10 and 0.14 m), and end each 2 mm inside the bar it meets.
- **The app's 4x anti-aliasing draws a hidden edge that touches a wall as dashes through it.** Here that is the core's deck behind its north wall, the underside of the eaves, and the ledge on the gables. The deck falls to its middle for this reason.
- **Two shapes that share a whole edge fail the check for open edges.** End the office 3 cm inside the wings' gables, and the annex 3 cm inside the core.
- **A low block opens up at its foot rows.** The guide's trap on boxes under 1.4 m does not bite here; everything is higher.
- **Mirroring turns faces inside out.** Mirror the points and turn the order of the corners.
- **Thin bars far away may crawl.** First bring `truss_white` closer to the roof behind it, by at most 6 L\*. Never thicken or drop bars.

## Budget

| Part | Triangles, about |
|---|---|
| Wings, middle roof, walls, doors | 900 |
| Trusses, struts, masts | 4,200 |
| Core, plant, ducts | 1,200 |
| Office | 1,000 |
| Annex, stairs, sheds, lamps | 1,500 |

**Aim for 9,000; the limit is 40,000. The GLB stays under 3 MB, aim 1.5.** Ten materials, five images.

## Stages

Each stage is judged on its stills before the next begins.

| Stage | Build | Judged on |
|---|---|---|
| 1. Masses | Wings, middle roof, core, office, annex. One grey. Helpers moved | Stills 1, 2, 5, 9; gates 3 to 8 |
| 2. Trusses | All bars and masts | Stills 1, 2, 3, 6; gates 9 to 12 |
| 3. Detail | Line, leaf steps, office front, ducts, plant, stairs, lamps, sheds | Stills 1 to 8 |
| 4. Materials | Images, colours, patches | All stills, by day, at dusk and at night |
| 5. In the app | Install, version, ground, colours | "In the app" |

## Stills

**Solved** cameras go into `views.photo` as given: eye in this model's metres, yaw anticlockwise from +X. The photos are photographs 1, 2, 4 and 6 of [Appendix H](https://www.iflyoak.com/wp-content/uploads/2024/10/Appendix-H_Cultural-Resouces-Inventory-and-Evaluation.pdf), pages 104 to 107 of the PDF, 5 February 2018. `pdfimages -f 104 -l 114 -j` takes them out under the file numbers below. Copies lie in `X:/dev/towercab-3d.wt/tc3d-577/.tmp/dossier/ph/h/` until that folder is swept.

| Still | Camera | Compare with |
|---|---|---|
| **1. From the cab, day, dusk and night** | Eye -704.7, 867.6, 69.0; aimed at 0, 0, 14; 60 and 15 degrees wide | What is seen, in the order above. **The main view** |
| **2. Western corner** | Solved: eye -97.22, 164.55, 1.57; yaw -56.56, pitch 13.32, roll 0.64; focal 559.9 px on 706 by 471 | `p-037.jpg`, photograph 6. Error 1.9 px. Check: ridge ends on pixels 449, 221 and 109, 269; kinks of the first truss 320, 228 and 213, 245; far end of the eave 661, 306 |
| **3. Northern corner** | Solved: eye 102.01, 143.60, 5.41; yaw -130.61, pitch 6.89, roll 3.39; focal 581.0 px on 706 by 472 | `p-033.jpg`, photograph 4. Error 2.3 px. Check: ridge 267, 145; dark line's outer end 125, 144; kinks 399, 170 and 503, 200 |
| 4. Eastern corner | Solved: eye 128.20, -136.78, 2.23; yaw 134.10, pitch 9.19, roll -1.22; focal 843.3 px on 1054 by 702 | `p-024.jpg`, photograph 1. Error 3.0 px. Check: eave 638, 241; ridge 493, 263; office corners 183, 356 and 88, 383. The billboards in it are not built |
| 5. Office front | Solved: eye 3.51, -135.04, -1.41; yaw 90.41, pitch 17.29, roll 0.44; focal 708.6 px on 707 by 472. **Draw the ground at -2,** since the solution lies below 0 | `p-031.jpg`, photograph 2. Error 1.7 px. Check: outer corners 49, 134 and 569, 138; recess 198, 133 and 418, 135 |
| **6. From the air, west** | Solved: eye -3760.1, 3242.8, 1245.2; yaw -46.47, pitch -14.23, roll 1.54; focal 3310 px on 3840 by 2560; crop 1500, 1220, 1700, 1300, drawn ten times larger | [22 August 2022](https://commons.wikimedia.org/wiki/File:Oakland-International-Airport-Aerial.jpg). Error about 2 px, 2.5 m. Eave, two leaf steps, dark core, ducts |
| 7. Plan | Straight down, 200 m wide | NAIP 2024 and 2022. Both lean: the gables' tops lie about 4.5 m toward v - of their true place |
| 8. Core from the air | Eye -60, -170, 110; aimed at 0, -5, 18; 60 degrees | Dossier's lidar: plant, ducts, trusses, no gap at any wall |
| 9. Across the field | 3 km on bearings 279 and 200, 10 m high, as a silhouette | Two humps with a fine arch between |
| 10. Apron | Bearing 318, 300 m, 5 m and 40 m high, aimed at 14 m, 60 degrees; again 1 m to the side | Straight bars, no crawling |
| 11. Close | Eye -60, 100, 6; aimed at -45, 67, 9; 60 degrees | Stair, skirt, line, lamps |

**Light:** day is noon, sun on bearing 180 at 50 degrees; dusk is bearing 255 at 6 degrees; night has no sun. Take 1, 2 and 10 in all three, the others by day.

**For the owner, from the app:** still 1 by day, at dusk and at night, both widths; 10 at 300 m; 2; 6.

**To judge:** in 2 and 3 roof lines, truss kinks and dark line within 3 pixels of the photo's; in 1 two gables and a pale tangle, the eave brighter than the doors; in 6 the two leaf steps and no others; in 8 no bar that ends in the air.

## Gates

**These must pass, or the build is not done.** On the GLB read back from disk, beside `measure.standard` (limit 40,000 triangles) and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M parts within 0.25 m, S parts as built.

1. Triangles at most 40,000; GLB at most 3 MB; 5 images; longest side 1024 px; 10 materials.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents, faces within 0.02 m in one plane: 0 of each.
3. Bounding box: u -78.75 to 78.75, v -90.2 to 81.15, height -5.0 to 36.4.
4. Rays down on both wings at v -32, |u| 20, 30, 50, 54.55, 65 and 76.5: 20.28, 23.00, 28.45, 29.69, 28.74 and 27.70 m.
5. Eave: 26.39 m at |u| 77.5; nothing above the ground at |u| 78.9. A ray up at |u| 78.5 from 1 m meets the underside at 24.75 m.
6. Middle roof 26.92 m at u 0 and |u| 40, v 27; core deck 16.25 m at u 0, v -32; annex 7.46 m at u 10, v 75; office 20.42 m at u 10, v -80.
7. Gables, rays along v at |u| 40 from outside: at 2 m `skirt_blue` and at 10 m `wall_white`, both at v ±66.57 (at 2 m on the south-western gable the ray runs at u -60, since the shed stands before the wall at u -40); at 20.34 m `dark_gap` and at 23 m `wall_white`, both at ±66.40.
8. Leaves, rays along u at 12 m: |u| 76.95 at v ±55, 77.60 at ±33, 78.25 at ±10, on both sides.
9. **324 truss bars and struts and 6 masts** as separate closed shapes in `truss_white`.
10. Planes: rays down at u 25 every 0.05 m along v from -62 to 61 meet `truss_white` at 33.45 m, within 0.05, in 11 runs, 0.45 m wide, their middles within 0.05 m of the table. The zigzags lie 0.14 m lower and do not count.
11. Top chord: its top at 34.30 m at u 0 and |u| 17, 33.45 at |u| 25, 31.54 at 40.
12. Nothing above 27.3 m between the groups at u 0: v -40 to -25, -12.5 to -7 and 15 to 39.
13. Wing ducts: tops 1.40 m over the roof at u 60.9 and 1.37 at u -63.0, v 20; nothing over it at v 33 in the east, a duct at v 33 in the west.
14. Office: rays along v at height 9.1: `office_glass` at u 13 and 3; at 11.5 `office_panel`; at u 8.7 `plain_white` at v -89.05; at u 6.8 the same at v -87.85.
15. Glow: no emissive factor and no emissive image. No `obstruction_light`.
16. No red pixel in any image, and no lettering: hue between 340 and 20 degrees with C\* over 10, count 0.
17. `manifest.json` after all three KOAK scripts install, in any order: entries `tower`, `maintenance-hangar` and `run-up-enclosure`, version 1.1.0, `cameraPosition` unchanged. `check_scenery.py --strict scenery/KOAK` passes.
18. `run-up-enclosure.glb` is the same file as before the helpers moved.
19. **Two gates are proved by breaking them:** leave out one tie, and turn one mirrored wing inside out. Gates 9 and 2 must fail.

## Calibrations

**Measured once, written into `docs/modelling/koak.md`, and no gate afterward.** A miss is reported with its size.

| What | Expected |
|---|---|
| Distance from the lidar's returns to the nearest face: roofs, gables, top chords | Half within 0.05 m, 0.05 m and 0.15 m |
| Pixel misses of stills 2 to 6 at their check points | As the errors in the table |
| Drawn ground, below | Real figures in the table |
| L\* and C\* of each paint in the app | "Worked out for the app" |
| Tone of the truss field from the cab, two stills 1 m apart | Same within 2 L\* |
| Triangles, GLB size, frame time beside a load without the model | Recorded |

## In the app

1. **Ground first.** Read the drawn ground at these points, with terrain flattening on and off. The three points the cab sees best (western corner, south-west doors, northern corner) must lie within 0.5 m of the origin; then `height` stays 0. A larger miss is reported before any height is changed.

| Point | Latitude, longitude | Real ground against the origin |
|---|---|---|
| Origin | 37.717844, -122.209389 | 0 |
| Western corner | 37.717832, -122.210544 | 0.0 |
| Northern corner | 37.718753, -122.209237 | -0.1 |
| Eastern corner | 37.717856, -122.208234 | -0.1 |
| Southern corner | 37.716935, -122.209541 | 0.1 |
| South-west doors, middle | 37.717376, -122.210052 | -0.1 |
| Office front | 37.717244, -122.208718 | 0.2 |
| Annex, north-west end | 37.718391, -122.210000 | 0.5 |

2. Order: the cab's own view at the manifest's eye, 60 and 15 degrees, at noon, with the sun under 10 degrees, and at night with darkening on and off. Then across the field at 3 km, then 1 km, 300 m and 40 m on bearing 318. Then straight down with the model off and on. OSM buildings in frame where there are any.
3. In sun: `wall_white` and `plain_white` at most 8 L\* over the lightest OSM wall facing the same way; `roof_white` L\* 60 to 78, no level surface over 80 at any hour; `skirt_blue` C\* at most 12; canopy C\* at most 23.
4. **Trusses:** at 1 km and 300 m, stills 0.5 m and 1 m apart. No crawling, no bar that breaks into dashes at 300 m.
5. No line or dash through the gables, the eaves or the core's north wall at 300 m and 1 km.
6. Night: no light of its own; walls within the guide's section 7.
7. Ground line all the way round: no gap, no floating stair or post.
8. way/23631695 does not show. The satellite picture may show the real roof beside the walls, since it leans; report it with a still and add no plate.
9. The tower still passes its cab view, and the enclosure is unchanged.
10. **Before the airport is published,** look for a dated source newer than March 2026. If the hangar is gone, stop and ask the owner.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Any light at night | None |
| South-west doors beyond the two steps the photo shows | Mirror image of the north-east |
| South wall under the middle roof | Mirror image of the north one |
| True thickness of the truss bars | The table, good to 0.1 m |
| Rib and joint spacing of the sheets | 0.30, 1.2 and 3.66 m |
| Skirt band on the south-east gables and the western wing | As on the northern one |
| Lamps on the gables: lit or not | Unlit |
| Demolition date | None published; built as it stands |

Nothing here stops the build.

# Questions for the owner

Built as recommended until the owner says otherwise.

| Question | Recommended, and built | Otherwise |
|---|---|---|
| Should the billboards show as blank panels? | **No.** They cover much of the north-east doors, but they change, their pictures may not be shown, and a blank grey field looks like a fault. The cab never sees them | Plain mid-grey panels 0.10 m proud, sizes to be measured on photograph 1 |
| Is the building dark at night? | **Yes.** It is empty, and the billboards that are lit are left out | A few dim lamps over the stairs, as an estimate |
