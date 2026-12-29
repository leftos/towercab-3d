# KLAX modelling dossier

Los Angeles International as it stands: the control tower (in service since 1996) and the Theme Building. Issue TC3D-467 (Model KLAX scenery).

## How to read the numbers

- **P** is published, **L** is measured in the USGS lidar, **A** is measured on the aerial, **M** is measured in a photo whose camera was solved from the lidar, **F** is estimated from a photo scaled by the lidar, **I** is inferred. Anything whose present state no source shows is marked UNCONFIRMED.
- **Lidar**: [USGS 3DEP CA_LosAngeles_1_B23](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_LosAngeles_1_B23/ept.json), points over both buildings flown on 3 and 4 December 2023, about 16 returns a square metre. An older survey, [flown on 13 December 2015 and 24 January 2016](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_CA_LosAngeles_2016_LAS_2018/ept.json), agrees with it on both tops to 0.1 m.
- **Aerial**: [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), Nearmap image of **9 April 2026**, 0.07 m source pixels, stated accuracy 0.26 m. It is the newest view found of either building.
- **Heights** are metres above local ground. Zero is 32.16 m at the tower and 32.15 m at the Theme Building in the lidar's own datum (NAVD88 by 3DEP practice).
- **OSM** ids, tags and geometry were read from Overpass on 24 December 2026.

### How the photos were measured

- **Cameras**: the place and direction of five photos were solved from lidar points, with the lens length taken from each file. They are:
  - [23 February 2007, tower from the east](https://commons.wikimedia.org/wiki/File:LAX_ATCT_%282145687750%29.jpg)
  - [the same day, both buildings](https://commons.wikimedia.org/wiki/File:LAX_Tower_and_Encounter_%282144896695%29.jpg)
  - [20 October 2008, tower from the south](https://commons.wikimedia.org/wiki/File:LAX_ATCT_Closeup_%282970224921%29.jpg)
  - [5 July 2019, tower from the north-east](https://commons.wikimedia.org/wiki/File:Los_Angeles_International_Airport_Air_Traffic_Control_Tower_2019.jpg)
  - [5 July 2019, Theme Building from the north](https://commons.wikimedia.org/wiki/File:Theme_Building_Los_Angeles_International_Airport_2019.jpg)
- **Errors**: the misfit is about 0.12 m for the first, 0.25 m for the 2008 photo and 0.2 to 0.35 m for the rest. The tower's 2007 and 2008 photos agree on the cab glass within 0.25 m.
- **The both-buildings photo reads 0.65 m high at the Theme Building.** Its figures there are lowered by that much, after which they match the 2019 photo to 0.1 m.
- The 2007 and 2008 photos are used for shape only. The present state is judged from November 2025 and April 2026.

## Control tower

### Present state

- Newest views: aerial of 9 April 2026; [ground photo of 1 November 2025](https://www.flickr.com/photos/wallyg/54922452711/) from the south-east, showing the whole upper tower and the Theme Building.
- No rebuild or re-cladding was found. The 2025 photo matches 2007, 2008 and 2019 in form and cladding.
- **The rope X is gone.** Twelve ropes once crossed over the east face, part of the artwork [XX Marks the Spot](https://www.sheilaklein.com/projects/xx-marks-the-spot/xx-marks-the-spot.html). They show in photos of 2007 and [10 August 2011](https://commons.wikimedia.org/wiki/File:Control_tower_at_LAX_%286030868843%29.jpg).
- Photos of the same face of [20 May 2018](https://commons.wikimedia.org/wiki/File:Los_Angeles_International_Airport,_Air_Traffic_Control_Tower_1_2018-05-20.jpg) and July 2019 show none, and neither does the April 2026 aerial. The November 2025 photo is too small to settle it alone. Do not model them.
- **The oval of the same artwork is still there**, on the east face, in the November 2025 photo.
- [Contract papers of 2025 and 2026](https://cityclerk.lacity.org/onlinedocs/2023/23-0550-S4_misc_4_5-18-26.pdf) include "restoration of the FAA Tower's exterior artwork". Whether that work has begun, and whether the ropes return, is UNCONFIRMED. Completion is [expected by the end of 2027](https://la.urbanize.city/node/25503).
- The former tower of 1961, square and lower, still stands about 540 m to the east. It is a different building.

### Local frame

**u** runs along bearing 83.3 (east), **v** along bearing 353.3 (north), from the shaft's axis. The tower is close to symmetrical about both. "East" below means the +u side, and so on.

### Overall form

A square shaft carries a wide dark body with two crossed vaulted roofs, and the cab stands on the crossing. The north-south vault overhangs on slanted struts. A low base building with its own vaulted roofs surrounds the foot.

### Dimensions

| Part | Value | Basis |
|---|---|---|
| Overall height, without antennas | 277 ft (84.4 m) | P [Aviation Week, 29 May 1995](https://ngstage.aviationweek.com/new-lax-tower-open-1996); L gives 84.3 m at the penthouse roof and 84.7 m at its centre cap |
| Top of the main mast | 87.9 m, at u 4.3, v 1.1 | L |
| Penthouse on the cab roof | round, 4.0 m radius, roof 84.3 m; cap 1.6 m radius | L |
| Railing round the penthouse roof | top 85.4 m, radius 4.2 m | L |
| Cab parapet | octagon, top 82.5 m; flat to flat 12.4 m across the main sides, 13.9 m across the corner sides | L |
| Main and corner sides at the parapet | 7.3 m and 3.7 m long | L |
| Cab roof deck behind the parapet | 81.6 m | L |
| Cab fascia | from 82.5 m down and in to 80.2 m | L, M |
| Cab glass head | 80.2 m, main sides 5.65 m from the axis | M |
| Cab glass sill | 77.65 m, main sides 4.97 m from the axis | M |
| Cab glass lean | outward, 0.68 m over 2.55 m of height, about 15 degrees | M |
| White band under the glass | from the sill down to the vault roof | M |
| Crossing of the two vaults, highest point | 76.85 m | L |
| Shaft | square, 9.7 m a side, constant from the base to the body | L |

- **Panes**: 16. Three on each main side and one on each corner side (2019 photo). Head width of a main side is 6.9 m, sill width 6.35 m (M).
- **Four curved arms** run from the penthouse out over the parapet, one on the middle of each main side: 4 m from the axis at 84.0 m, curving down to 7.2 m from it at 82.5 m, 0.8 m wide (M, the photos of 2007 and 2008; lidar gave 6.9 m at 82.75 m and 1.4 to 1.7 m wide). They are white boxes, open to the sky between.
- **Whips**: eight or more on the roof edge, tops 85.7 to 87.5 m (M). The 2025 photo is too small to recount them.
- The FAA obstacle file gives 282 ft (86.0 m) above ground and 389 ft above sea level, accuracy code 1A, record 06-036238 in the [Daily DOF](https://aeronav.faa.gov/Obst_Data/DAILY_DOF_CSV.ZIP). It fits the railing and lamps, not the roof. OSM's 85.8 m is the same figure. Use 84.3 m for the roof.

### The two vaults

| Part | Value | Basis |
|---|---|---|
| North-south vault, plan | u -6.8 to 6.8, v -14.85 to 14.85 | L |
| Its top at v 0, 4, 8, 10, 12, 14, 14.8 | 76.85, 76.4, 75.4, 74.6, 73.6, 72.2, 71.7 m | L; a circle of 24 m radius fits |
| Its thickness at the edge | about 0.9 m, square-cut dark fascia | M |
| East-west vault, plan | u -12.8 to 12.8, v -6.7 to 6.7 | L |
| Its top along the middle at u 8, 10, 12, 12.5 | 75.4, 74.6, 73.5, 73.25 m | L |
| Its top at v 6.4, same u | 74.6, 73.8, 72.75, 72.55 m | L |

- The east-west vault curves both ways: its side edges lie 0.7 to 0.85 m below its middle line. The north-south one curves one way only.
- Both roofs have standing seams running up the slope (2007 and 2008 photos).
- **Skylight** in each end of the east-west roof: eight panes, v -4.9 to 4.9, from the gable edge up to u 10.7 (M). It reads as a pale strip above a dark window of eight panes in the gable below, 71.65 to 73.2 m.

### The dark body

- **North and south faces** are flat, at v 6.6 and -6.6. The top follows the vault, down to 72.4 m at the tips, u 12.8 (M).
- The sides slope in from there to u 10.3 at 65.9 m. The lower edge is a shallow curve: 64.2 m in the middle, 64.6 m at u 6.8, 65.9 m at u 10.3 (M).
- **East and west gables** lean in from u 12.5 at the window to u 10.3 at the foot, one level line at 65.9 m. Below the window is a large black louvre, down towards the soffit (M).
- **Slot**: a notch 1.2 m wide in the north and south faces, up to 65.7 m, takes the top of the glass strip (M).
- **Pipe walkway**: a ring of tube at 70.4 m, at u 12.5 and v 6.9, with a bracket reaching out to u 13.9 in the middle of each gable (L).

### Shaft

- Four faces of vertical ribs, 0.2 m apart (F), with level joints every 3.61 m: 25.9, 29.5, 33.1, 36.7, 40.3, 43.9, 47.5, 51.1 m and so on up (L, M).
- **Glass strip** up the middle of the north and south faces, 0.7 m wide, full height, cut by frames every 1.5 to 2.1 m (M).
- **Curved glass bay** on the east and west faces, under the body:

| Height | Distance from the axis | Half width |
|---|---|---|
| 64.8 m, at the soffit | 6.7 m | 4.3 m |
| 61.4 m, heavy transom | 6.2 m | 4.1 m |
| 57.8 m, heavy transom | 5.5 m | 3.8 m |
| 55.0 m, lower corners | 4.9 m | 3.45 m |
| 54.25 m, foot, curved | 4.9 m | 0 |

- The bay is eight panes wide: six even ones and a narrow one at each side, which shrink as it tapers. All its figures are M.
- **Louvre** 1.2 m wide in the east face from 49.5 down to 46.6 m, and a small square one in the north face at 53.4 m, u -1.9 (M).
- **Oval artwork** on the east face: a dark ring round a pale mesh with dots, 6.5 m wide and 5.0 m tall, centre at 32.3 m and v 0.2, leaning up towards the north (M). The artist gives an egg-shaped frame over two floors with 250 runway lights, P.
- **West face**: a vertical riser of white pipes with a bracket at each joint, from the base to 51 m, u -7.0 to -4.9, v -1.1 to 0.8 (L, and the August 2011 photo).

### Balconies, struts and frames

| Part | Value | Basis |
|---|---|---|
| Upper balconies, east and west | floor 58.4 m, u 7.0 to 11.8, v -2.5 to 2.6; tapered box, 0.45 m deep at the tip and 0.9 m at the shaft | L, M |
| Lower balconies, east and west | floor 51.3 m; bowed fascia 49.1 to 50.8 m, at u 7.0 in the middle and 5.6 at the tips, v 7.5 and -7.5 | L, M |
| Lower balcony returns | wrap each corner onto the north and south faces, to about u 4.0 and -4.0 | L |
| Main struts, four | u 3.6 and -3.6, from v 5.6 at 57.5 m out to v 12.0 at 72.5 m; 0.65 m thick | L, M |
| Outer branch of each | leaves the main strut near 62 m, reaches u 5.9, v 9.6 at the vault | L, M |
| Inner branch of each | leaves near 68.3 m, reaches u 1.1, v 9.8 at the vault | M |
| Cross tubes at the strut feet | level, along u, 1.6 to 5.3; 0.68 m thick, centre 58.3 m, v 6.5 | M |
| Fins under the feet | u 4.35, from v 6.2 at 59.2 m tapering to v 5.5 at 51.9 m | M |
| A-frames, east and west | apex u 13.5 at 70.9 m, feet u 6.9, v 4.2 and -4.2 at 50.5 m; crossbar 61.65 m; tube 0.32 m | M, L |

- All of these mirror to the opposite side.
- Dishes and drums stand on the balcony rails. They change over the years; add one or two per upper balcony at most.

### Base building

| Part | Value | Basis |
|---|---|---|
| East block, vaulted roof | u 13.8 to 30.1, v -21.6 to 21.8; crown 24.35 m along v 0, eaves 18.5 m; a circle of 43 m radius fits | L |
| East block, walls | east at u 29.2, west at u 14.7, north and south at v 15 and -15 | L |
| Saddle roof round the shaft | u -10.2 to 13.8, v -8.2 to 8.2, rising from 13.7 m in the west to 19.5 m in the east | L |
| Sunken deck in it | 18.8 m, u 5 to 13.8, v -2.7 to 2.7 | L |
| East canopy | u 29.2 to 35.2, v -8.3 to 8.3, falling from 16.5 m at the wall to 13.7 m | L |

- The saddle roof and the canopy also arch across v: their side edges are about 1 to 2 m below the middle.
- Under the vault the walls are pale ribbed metal, set back 6 to 7 m from the eaves at north and south. The [February 2007 photo](https://commons.wikimedia.org/wiki/File:LAX_Tower_and_Encounter_%282144896695%29.jpg) shows leaning tubes from the wall foot to the eaves at the east corners.
- The east wall returns start at about 5.7 m, so the ground storey is recessed or open there (L). Its layout is UNCONFIRMED. The aerial shows cars parked under and beside the west end.

### Position

| Point | Value | Basis |
|---|---|---|
| Shaft axis at ground level: use this as the origin | 33.944001, -118.403819 | L |
| Manifest rotation, model +X along u | 83.3 | L |
| Cab centre | on the shaft axis within 0.1 m | L |
| Ground at the tower | 32.0 to 32.5 m elevation, taken as 32.16 m | L; the obstacle file implies 107 ft (32.6 m) |
| Field elevation | 127.8 ft (38.95 m) | P FAA data of 24 December 2026, on [AirNav](https://airnav.com/airport/KLAX) |

**The tower's ground is 6.8 m below the field elevation.** The app stands the camera on the field elevation and the model on the terrain, so this gap must come off the camera height. At KSFO it was 1.0 m. The app's own airport table holds 125 ft (38.1 m) for KLAX, which makes the gap 5.9 m there.

### Eye height

**Use 78.4 to 78.9 m above the tower's ground.** Five feet over the floor below gives 78.43 m, good to about 0.25 m; the [cab's brief](../briefs/klax-cab.md#the-eye) proposes 78.86 m.

- The glass sill is at 77.65 m (M). The February 2007 photo was laid over again and gives sill, glass head and parapet within 0.05 m; the October 2008 photo reads about 0.25 m higher.
- The FAA puts the sill 29 inches (0.74 m) above the cab floor, P [Order 6480.7D](https://www.faa.gov/documentLibrary/media/Order/6480.7D.pdf), paragraph 150. The order is of 2004 and the tower opened in 1996, so its use here is I. The cab floor is then at **76.91 m**, just above the crossing of the vaults at 76.85 m. The earlier figure, 0.9 m, had no source.
- The FAA sets observer height at 5 ft (1.52 m) above the cab floor for siting, in [Order 6480.4C](https://www.faa.gov/documentLibrary/media/Order/Order_6480.4C.pdf).
- Cross-check: the sill octagon encloses about 92 sq m. Aviation Week gives 850 sq ft (79 sq m) of cab floor, which fits inside it with walls 0.35 m thick.
- **For the manifest**: `heightAboveGround` holds the eye over the model's ground. The 77.95 m it had was no measurement: it is what a `height` of 74.0 gives with terrain flattening on, chosen when only that number placed the eye.
- The bundled 86.0 m is the obstacle file's 282 ft. It is above the cab roof and wrong for eye level.
- No published cab floor or eye height was found.

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/413226266 | building=yes, name "LAX Control Tower", ele=30, no height | the base building: u -10.8 to 28.4, v -14.6 to 16; 824 sq m |
| way/534332717 | building:part=control_tower, height=85.8, name "LAX Control Tower" | the tower as one octagonal prism 12.4 m across, from the ground |
| way/1372242249 | building=roof, layer=1 | the east canopy, u 28 to 34; 93 sq m |

- **Hide** all three. None covers anything but the tower and its base.
- The real vaulted roof reaches 5 to 7 m further north and south than way/413226266, over open ground.

Neighbours that stay:

| Id | What it is | Distance and height |
|---|---|---|
| way/1447844650, with parts way/1447844651 and way/1447844652 | central utility plant, height=18.6, parts 18.6 and 22.9 | its real east wall is at u -15.0, 4.7 m from the saddle roof; OSM draws it 2 m further west. Real roofs 20.6 and 22.7 m (L) |
| way/1372242211 | SkyLink station "Terminals 2, 5, & 6", no height | from v 30, about 8 m north of the vault eaves; real roof 27.6 m, higher than the base (L) |
| way/413226908 | service building, height=5.1 | from u 36, 0.8 m from the east canopy; real roof 4.4 m (L) |

Nothing overlaps the model, but the canopy and way/413226908 nearly touch.

### Materials and colours

Hex values are judged from photos under mixed light, not measured colour.

| Part | Material | sRGB |
|---|---|---|
| Shaft | ribbed pale beige-grey panels | `#BDB4A5`; `#ACA192` in the overcast 2025 photo, `#E6D8BA` in warm sun |
| Dark body | smooth large panels, charcoal, thin joints | `#383B3C`; `#292D2C` in shade, `#56574E` in sun |
| Gable louvres | black | `#2A2B2D` |
| Vault roofs | seamed metal, warm grey | `#BDB6AC` on the April 2026 aerial |
| Vault edge fascia, lower balcony fascia | dark blue-grey | `#3F434C` |
| Cab fascia, arms, band under the glass | off-white panels | `#D9D4C8` |
| Struts, tubes, A-frames | white paint | `#ECE9E1` |
| Cab glass | dark green | `#24312F` |
| Glass bay and strip | blue-green | `#3F6468` |
| Skylight panes | pale green, from sky reflection | `#AFC7C5` |
| Base vault roof | grey standing seam | `#8E8E86` |

### At night

- [Photo of 1 January 2011](https://commons.wikimedia.org/wiki/File:Control_Tower_at_LAX,_January_1st,_2011_%285315025155%29.jpg): the glass bays and the strip glow a greenish white from inside, about `#D8EFD8`, with a few strip panes dark. The window under the vault shows a few lit panes. The cab is dim.
- That photo has an orange cast from the apron lamps. No floodlight on the shaft can be made out.
- **Obstruction lights**: four twin red fittings on the penthouse roof, at about u 3 and -3, v 3 and -3, lamps at 84.6 to 85.3 m (M). Several are lit red in the 2011 photo. The obstacle file lists the tower as lit red.
- Whether they flash is UNCONFIRMED: only still photos were found. Burn them steadily, as the look guide says.
- The artist describes the oval as a 60-second show of 250 blue, red, yellow and white lamps. The contract calls for its restoration, so it is probably dark now. Its state is UNCONFIRMED.
- No night photo later than 2013 was found.

### What a controller would notice

1. The wide dark body with its bat-wing roofs, crossed at right angles, on a thin pale shaft.
2. The small white-rimmed cab standing on top of it, not merged into it.
3. The white struts splaying from the shaft to the north and south eaves.
4. The blue-green bays and the thin glass strip.
5. From inside the cab, the vault roofs fall away below the windows on all four sides, with the four arms overhead out of view.

## Theme Building

### Present state

- Newest views: aerial of 9 April 2026; ground photos of 1 November 2025 from the [south](https://www.flickr.com/photos/wallyg/54922452711/) and [close by](https://www.flickr.com/photos/wallyg/54922707309/). They show it complete, white and clean, with no scaffolding.
- The restaurant [closed in 2013 and the observation deck in September 2018](https://lamag.com/transportation/what-happened-to-laxs-staple-theme-building/), and its next use is undecided (page of 31 July 2026). Some restaurant panes carry printed film in November 2025.
- **The core is taller than in old photos.** The retrofit that [began in 2007 and ended in June 2010](https://www.lawa.org/media/16771) "added five feet of height to the central reinforced concrete core", P [LAWA preservation plan, 2016](https://www.lawa.org/media/12376). The 2007 photo here shows the lower core.
- **Demolition inside, perhaps outside**: airport traffic notices of [October](https://www.flylax.com/sites/lax/files/2026-10/Ground%20Transportation_10.25.26.pdf) and [December 2026](https://www.flylax.com/sites/lax/files/2026-12/Ground%20Transportation_12.20.26.pdf) list "Theme Building Plaza Level and Restaurant Kitchen Demo", running to 30 June 2028. They were read only as search extracts, since the site refused a direct fetch.
- Whether that work shows from outside in December 2026 is UNCONFIRMED. Model the April 2026 state.

**What has been built round it:**

- **SkyLink**, the people mover, passes north of it on a concrete guideway, top about 19.5 m, 66 m from the centre at the nearest. A covered walkway passes to the west, roof 16.1 m, 58 m from the centre (L). Both stood by December 2023.
- SkyLink is [not open to passengers](https://en.wikipedia.org/wiki/SkyLink_%28Los_Angeles_International_Airport%29); tests have run since April 2026.
- **Plazas and planting** are to replace the parking lots round it, [by 2027](https://la.urbanize.city/node/26955). The April 2026 aerial still shows parking to the north and five white modular buildings, 4 m tall, to the south-east.
- **Terminal 5**, to the south-west, is down: the aerial shows bare earth where its head house stood.

### Local frame

Radius **r** is measured from the centre. The arches cross at right angles, with their legs on bearings 83.0, 173.0, 263.0 and 353.0. Called east, south, west and north legs here.

### Dimensions

| Part | Value | Basis |
|---|---|---|
| Overall height, arch crown | 40.3 m | L; published as 135 ft (41.1 m), P [LAWA](https://www.lawa.org/media/15829) |
| Arch feet, outer toe | r 52 m, so 104 m across | L |
| Core | 5.2 m radius, from the base roof to 30.9 m | L, M |
| Vent cap on the core | 1.0 m radius, 31.5 m | L |
| Observation deck, sunk floor | 24.25 m, r 5.2 to 13.2 | L |
| Deck kerb and railing | kerb 25.1 m at r 13.4; rail top 26.4 m at r 13.5, about 82 posts | L, M |
| Disc edge between the legs | r 23.95 m, top 23.2 m, lip about 0.5 m thick | L, F |
| Restaurant glass, head | r 17.0 m at 21.7 m | M |
| Restaurant glass, sill | r 15.4 m at 18.9 m | M |
| Restaurant glass, lean and panes | outward, 1.6 m over 2.8 m, 30 degrees; 60 panes of 6 degrees | M |
| White rim under the glass | down and in to r 14.7 m at 18.1 m, rounded | M |
| Underside of the saucer | shallow cone from the rim to 17.0 m at the core | M |

A planning text gives [340 ft (103.6 m) across the base](https://waterandpower.org/Museum2/Theme_Building_LAX.html), which the lidar confirms.

### Arch curve

Top surface on the centre line, median of the four legs (L). The four agree within 0.6 m.

| r | Top | r | Top | r | Top |
|---|---|---|---|---|---|
| 0 | 40.26 | 20 | 34.37 | 40 | 16.94 |
| 4 | 40.01 | 24 | 31.90 | 42 | 14.35 |
| 8 | 39.30 | 28 | 28.98 | 44 | 11.77 |
| 12 | 38.10 | 32 | 25.58 | 46 | 8.85 |
| 16 | 36.45 | 34 | 23.58 | 48 | 6.16 |
| 18 | 35.43 | 36 | 21.45 | 50 | 3.03 |
| 19 | 34.86 | 38 | 19.23 | 51 | 1.67 |

The parabola 40.3 - 0.0146 r² stays within 0.2 m out to r 40, then runs up to 0.8 m high at the foot. Use the table.

**Width across the arch** (L, the whole section):

| r | 0 to 22 | 24 | 26 | 28 | 30 | 32 | 34 | 36 | 38 to 40 | 42 to 44 | 48 to 51 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Width, m | 1.9 | 2.2 | 3.7 | 5.3 | 4.5 | 3.9 | 3.5 | 3.0 | 2.55 | 2.25 | 1.75 |

The wide part is the web low down, where arch and disc join. The top edge itself stays 1.8 to 2.0 m wide.

**Depth**, measured straight down from the top (M):

| r | 0 to 10 | 15 | 32 | 34 | 37 | 39 to 50 |
|---|---|---|---|---|---|---|
| Depth, m | 0.5 | 0.7 | 3.8 | 2.6 | 1.8 | 1.5 |

- **The eye**: between about r 13 and r 29 the arch and the disc are apart, and the gap ends in a round nose. Points on the nose: r 26.6 at 23.6 m, 28.1 at 24.2, 29.0 at 25.6, 28.2 at 27.0, 26.8 at 28.2 (M). Under it the web is solid.
- The underside flows from the disc into the leg with no break, through r 32 at 21.7 m, r 34 at 21.0 m and r 37 at 18.5 m.
- **Pinnacle**: a small vent, and a short forked bracket with a pair of red lamps, about 1 m above the crown (F).
- **Stay cables**: on each leg, two fittings under the arch at r 11.2 and r 20.8, each with two thin cables down to the rim of the core (M). They are thinner than 0.05 m, so the look guide leaves them out.

### Disc

Outline, as radius by angle from the nearest leg (L, the same in all four quarters):

| Angle | 0 | 5 | 10 | 15 | 20 to 45 |
|---|---|---|---|---|---|
| r, m | joins the leg | 30.4 | 25.4 | 24.2 | 23.95 |

Top surface between the legs (L):

| r | 13.4 | 14 | 16 | 18 | 20 | 22 | 23.9 |
|---|---|---|---|---|---|---|---|
| Top, m | 25.1 | 24.9 | 24.5 | 24.15 | 23.8 | 23.45 | 23.2 |

- The top is a shallow cone, not flat. Along each leg's line it stays higher, 23.7 m at r 26, and runs up into the arch.
- The underside falls from the lip, about 22.7 m, to 21.7 m at the glass head (F).

### Base and surrounding wall

| Part | Value | Basis |
|---|---|---|
| One-storey round base | r 31.5 m, roof 6.3 m, parapet 7.45 m | L |
| Screen wall | r 36.65 m, top 9.05 m, with a flat beam about 1 m wide along the top | L |
| Wall pattern | rounded square holes, 0.59 m apart both ways, in upright panels | M |
| Ground between base and wall | about 1.1 m on the east, 0 on the west | L |

- **The beam runs all the way round; the pattern does not.** It has a gap of about 6 m at the east, north and south legs, and a wide one on the west from bearing 241 to 288 (OSM, and L for the west).
- In the west gap the beam stands on posts at about bearings 246, 258, 268 and 280 (L). Behind it the base is an open loading bay under a plain white band, as the December 2017 photo below shows.
- The main entrance is on the east: a wedge-shaped forecourt cut into the base, P LAWA. It is behind the wall and under the disc.
- The base roof is a plain terrace with small plant boxes.

### Position

| Point | Value | Basis |
|---|---|---|
| Centre at ground level: use this as the origin | 33.944139, -118.402479 | L |
| Manifest rotation, model +X along the east leg | 83.0 | L |
| Ground within 60 m | 31.8 to 33.2 m elevation, higher in the planted ring; taken as 32.15 m | L |
| Below the field elevation of 38.95 m by | 6.8 m | L, P |

It stands 124.8 m from the tower's axis.

### OpenStreetMap

| Id | Tags | Covers |
|---|---|---|
| way/37891817 | building=commercial, name "Theme Building", height=41, layer=2, roof:shape=dome | the disc and the four legs in plan, r 23.8 to 53.1; 2,189 sq m |
| way/476168322 | man_made=tower, building:levels=1, layer=1, no building tag | the round base, r 30.8 to 32.5; 3,122 sq m |

- **Hide** both. Neither covers anything else. Drawn at its tags, the first is a solid 41 m block shaped like a cross.
- way/476168322 has no building tag, so the app may not draw it at all. Look before relying on it.
- The screen wall is mapped as barriers, not buildings: way/1372190636, way/1372190637, way/1372190638 and way/1372190639, height=8. The app's buildings should not hold them.
- **Nothing touches the model.** The nearest drawn things are way/1372509505 (walkway, building=bridge) at 58 m and way/1372242213 (guideway, man_made=bridge) at 66 m, against 52 m to the arch toes.

### Materials and colours

| Part | Material | sRGB |
|---|---|---|
| Arches, legs, disc top | smooth cement plaster, near white | `#ECE9E0`; `#EAE3D0` to `#F7F7F5` in sun |
| Disc underside, saucer | the same plaster, duller and faintly stained | `#CFC9BA`; reads `#888574` in shade |
| Core, lower and upper | horizontal ribbed cladding, ribs 0.6 m apart, strong blue | `#1F3F86`; `#0E2246` in shade |
| Restaurant glass | clear, dark, thin pale mullions | `#24282A` |
| Deck railing | clear panels, dark posts | `#4A5054` |
| Deck floor | grey-brown | `#858276` |
| Base roof | grey | `#9E9C8C` |
| Screen wall and beam | white concrete | `#E2DFD6` |

The blue is a real accent: it shows in every photo from 2007 to November 2025, and the April 2026 aerial shows a blue rim on the core. It goes above the look guide's neutral limit with these photos as the source.

### At night

- **Now**: a [photo of 22 November 2024](https://commons.wikimedia.org/wiki/File:LAX_Departures.jpg) shows no coloured floodlighting. The arches are grey-beige from street light, about `#615B54`, the core dark blue, and the restaurant faintly lit, warm, behind its glass.
- **Before**: violet and blue floodlight on the undersides of the disc and saucer, in photos of 2013 and [21 July 2016](https://commons.wikimedia.org/wiki/File:LAX_Theme_Building_and_moon_from_northwest_2016-07-21.jpg).
- "Add new Theme building exterior up-light restoration" is in the [2025 contract scope](https://cityclerk.lacity.org/onlinedocs/2023/23-0550-s3_misc_3_11-17-25.pdf). Whether it is lit in December 2026 is UNCONFIRMED. No newer night photo was found.
- **Obstruction lights**: one pair of red lamps on the pinnacle, lit in the 2016 photo. They cannot be made out in the 2024 one. Whether they flash is UNCONFIRMED. The building has no record of its own in the obstacle file.

### What a controller would notice

1. From the cab, 125 m away and about 38 m above the crown, it is seen from above: a white cross over a white disc, with the blue core in the middle.
2. The eye-shaped gaps where each arch leaves the disc.
3. Across the field, the two thin arches against the sky, with the disc hung between them.
4. The blue core, the only strong colour near the tower.
5. The patterned white ring round its foot.

## Points for the art director

- **The rope X**: absent today, so left out here. It was part of the tower's design and may come back with the restoration.
- **Theme Building at night**: dark, as last seen in 2024, or violet as in 2016 and as the contract intends.
- **The pinnacle lamps** and the tower's four pairs: steady until footage shows otherwise.
- **The holes in the screen wall**: 0.59 m apart, too fine for geometry beyond close range. Texture or geometry changes the triangle count a great deal.

## UNCONFIRMED

- Tower: published cab floor and eye height; whether any lamp flashes; whether the oval is lit; whether its restoration has begun; the ground storey of the base building; today's exact set of whips and dishes.
- Theme Building: whether the 2026 demolition shows outside; whether the new uplights are on, and in what colour; whether the pinnacle lamps are lit or flash.
- Surroundings after 9 April 2026: the modular buildings, the parking lots and the new plazas.

## References

Links only. The photos are copyrighted and are not committed.

| Link | Shows | Date |
|---|---|---|
| [Both buildings, Flickr](https://www.flickr.com/photos/wallyg/54922452711/) | **newest ground view of both**, from the south | 1 November 2025 |
| [Theme Building, Flickr](https://www.flickr.com/photos/wallyg/54922707309/) | whole building close up, screen wall and legs | 1 November 2025 |
| [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) | both from straight above | 9 April 2026 |
| [Tower from the north-east](https://commons.wikimedia.org/wiki/File:Los_Angeles_International_Airport_Air_Traffic_Control_Tower_2019.jpg) | full height, bays, struts, oval | 5 July 2019 |
| [Theme Building from the north](https://commons.wikimedia.org/wiki/File:Theme_Building_Los_Angeles_International_Airport_2019.jpg) | whole elevation, underside, core | 5 July 2019 |
| [Tower from the south, close up](https://commons.wikimedia.org/wiki/File:LAX_ATCT_Closeup_%282970224921%29.jpg) | cab, body, struts, ribs, glass strip | 20 October 2008 |
| [Tower from the east, close up](https://commons.wikimedia.org/wiki/File:LAX_ATCT_%282145687750%29.jpg) | cab, gable, A-frame, bay, balconies | 23 February 2007 |
| [Both, from the east and above](https://commons.wikimedia.org/wiki/File:LAX_Tower_and_Encounter_%282144896695%29.jpg) | base vault, disc from above; core still at its old height | 23 February 2007 |
| [Tower from the south-west](https://commons.wikimedia.org/wiki/File:Control_tower_at_LAX_%286030868843%29.jpg) | west riser, skylight; ropes still there | 10 August 2011 |
| [Tower from the north side](https://commons.wikimedia.org/wiki/File:Los_Angeles_International_Airport,_Air_Traffic_Control_Tower_1_2018-05-20.jpg) | base building with the tower | 20 May 2018 |
| [Theme Building from below](https://commons.wikimedia.org/wiki/File:LAX_USO_%284030910%29.jpeg) | underside, screen wall, open west side, cables | December 2017 |
| [Theme Building at night](https://commons.wikimedia.org/wiki/File:LAX_Departures.jpg) | unlit arches behind the guideway | 22 November 2024 |
| [Theme Building at night, floodlit](https://commons.wikimedia.org/wiki/File:LAX_Theme_Building_and_moon_from_northwest_2016-07-21.jpg) | violet light, red pinnacle lamps | 21 July 2016 |
| [Tower at night](https://commons.wikimedia.org/wiki/File:Control_Tower_at_LAX,_January_1st,_2011_%285315025155%29.jpg) | lit bays and strip, red lamps | 1 January 2011 |
