# Moving the published airports onto WGS84

The guide's rule is "Two datums" in [the modelling guide](../../modelling/README.md). "Offset" is OSM minus model, so a model that must move north-west has an offset north and west.

## The shift

EPSG 6319 (NAD83(2011)) to EPSG 9989 (ITRF2020), pyproj, epoch 2020, against NOAA's HTDP 3.6.0, asked with points rounded to 0.01 degree.

| Airport | pyproj | HTDP, both dates 2020.0 | HTDP, 2010.0 to 2020.0 |
|---|---|---|---|
| KIAD | 0.971 N, 0.586 W | 0.971 N, 0.586 W | 0.963 N, 0.569 W |
| KJFK | 1.058 N, 0.499 W | 1.058 N, 0.499 W | 1.040 N, 0.481 W |

With one date the two agree to the millimetre. With NAD83's own date, 2010.0, HTDP adds the ground's motion against the plate: nothing in the east, up to 0.46 m at Monterey. NCAT refuses ITRF2020 as an output frame, so HTDP is the second source.

The scans' stated positions are taken as epoch 2010.0, the reference date of NAD83(2011). No scan's own report was read for it.

| Airport | pyproj, 2020 | HTDP, 2010.0 to 2020.0: recommended | Added to latitude, longitude |
|---|---|---|---|
| KAPC | 0.25 N, 1.48 W | **0.43 N, 1.60 W** | +0.0000038, -0.0000183 |
| KDEN | 0.57 N, 1.23 W | **0.57 N, 1.21 W** | +0.0000052, -0.0000142 |
| KLAX | 0.27 N, 1.43 W | **0.57 N, 1.68 W** | +0.0000051, -0.0000182 |
| KMRY | 0.25 N, 1.47 W | **0.63 N, 1.74 W** | +0.0000057, -0.0000194 |
| KOAK | 0.25 N, 1.48 W | **0.51 N, 1.65 W** | +0.0000046, -0.0000187 |
| KRNO | 0.31 N, 1.45 W | **0.38 N, 1.50 W** | +0.0000034, -0.0000175 |
| KSFO | 0.25 N, 1.48 W | **0.56 N, 1.68 W** | +0.0000051, -0.0000191 |
| KSJC | 0.25 N, 1.47 W | **0.50 N, 1.66 W** | +0.0000045, -0.0000187 |
| KSMF | 0.27 N, 1.47 W | **0.36 N, 1.56 W** | +0.0000033, -0.0000179 |
| KSTS | 0.25 N, 1.48 W | **0.50 N, 1.65 W** | +0.0000045, -0.0000189 |

KSFO tells the two apart: its seven outlines with a good fit lie 0.52 to 0.68 m north and 1.65 to 1.84 m west, median 0.64 and 1.71. HTDP says 0.56 and 1.68, pyproj 0.25 and 1.48.

## The models

L is the laser scan, M a photo whose camera was solved, P drawings, O OSM. No published model has its place from OSM.

| Airport | Model | Source of its place | Offset of OSM, metres | Now | Recommended |
|---|---|---|---|---|---|
| KAPC | tower | L | 0.33 N, 1.60 W; good | 38.207644, -122.279118 | 38.2076478, -122.2791363 |
| KAPC | atlantic-hangar | M: film cameras solved on scan points, 0.5 to 1 m | no OSM outline | 38.216782, -122.272491 | 38.2167858, -122.2725093 |
| KAPC | skyservice-hangar | M: film cameras solved on scan points, 0.5 to 1 m | no OSM outline | 38.218293, -122.273387 | 38.2182968, -122.2734053 |
| KAPC | cameraPosition | the tower's | with the tower | 38.207644, -122.279118 | 38.2076478, -122.2791363 |
| KDEN | tower | L | 1.7 W from two opposed walls; north not measurable, other shape | 39.862451, -104.673677 | 39.8624562, -104.6736912 |
| KDEN | jeppesen-terminal | L | 0.05 S, 0.05 E; only the north wing has the same edges | 39.849364, -104.67383 | 39.8493692, -104.6738442 |
| KDEN | westin-hotel | L, the terminal's origin | about 1.3 N, 1.8 W; OSM is 2 to 3 m smaller | 39.849364, -104.67383 | 39.8493692, -104.6738442 |
| KDEN | cameraPosition | the tower's | with the tower | 39.862451, -104.673677 | 39.8624562, -104.6736912 |
| KLAX | tower | L | not the same shape: base blocks only | 33.944001, -118.403819 | 33.9440061, -118.4038372 |
| KLAX | cab | the tower's | with the tower | 33.944001, -118.403819 | 33.9440061, -118.4038372 |
| KLAX | theme-building | L | 0.24 N, 0.76 W; good | 33.944139, -118.402479 | 33.9441441, -118.4024972 |
| KLAX | cameraPosition | the tower's | with the tower | 33.944001, -118.403819 | 33.9440061, -118.4038372 |
| KMRY | tower | L | 0.0 N, 0.5 W; weak, four sides | 36.587459, -121.853128 | 36.5874647, -121.8531474 |
| KMRY | cab | the tower's | with the tower | 36.58746607, -121.85312435 | 36.5874717, -121.8531438 |
| KMRY | del-monte-hangar | L | 0.23 N, 1.62 W; good | 36.58844, -121.853776 | 36.5884457, -121.8537954 |
| KMRY | del-monte-terminal | L | 0.30 N, 1.45 W; good | 36.588642, -121.854321 | 36.5886477, -121.8543404 |
| KMRY | new-terminal | M: photo cameras solved on the scan, pulled toward Sentinel-2; 2 to 4 m | no OSM outline | 36.5856526, -121.8466181 | 36.5856583, -121.8466375 |
| KMRY | north-hangar-a | L | 0.44 N, 1.44 W; good | 36.592061, -121.851865 | 36.5920667, -121.8518844 |
| KMRY | north-hangar-b | L | about 0.2 S, 0.8 W along its length only; canopy differs | 36.592178, -121.851083 | 36.5921837, -121.8511024 |
| KMRY | north-hangar-c | L | not the same shape | 36.592376, -121.850424 | 36.5923817, -121.8504434 |
| KMRY | north-hangar-d | L | not the same shape | 36.592466, -121.849809 | 36.5924717, -121.8498284 |
| KMRY | old-terminal | L | 0.35 N, 1.00 W; good | 36.5873208, -121.8503234 | 36.5873265, -121.8503428 |
| KMRY | cameraPosition | the tower's | with the tower | 36.587466, -121.853124 | 36.5874717, -121.8531434 |
| KOAK | tower | L | 0.51 N, 1.45 W; good | 37.719474, -122.221899 | 37.7194786, -122.2219177 |
| KOAK | cab | the tower's | with the tower | 37.719474, -122.221899 | 37.7194786, -122.2219177 |
| KOAK | aviation-museum | L | 0.28 N, 0.84 W; good | 37.733177, -122.212173 | 37.7331816, -122.2121917 |
| KOAK | maintenance-hangar | L | about 0.8 S, 0.1 E; weak, sides disagree by 2 m | 37.717844, -122.209389 | 37.7178486, -122.2094077 |
| KOAK | north-field-hangar-a | L | not the same shape: door side differs by 5 to 10 m | 37.735334, -122.216664 | 37.7353386, -122.2166827 |
| KOAK | north-field-hangar-b | L | not the same shape: door side differs by 2 to 6 m | 37.73411, -122.215655 | 37.7341146, -122.2156737 |
| KOAK | run-up-enclosure | L | no OSM outline | 37.711656, -122.222198 | 37.7116606, -122.2222167 |
| KOAK | terminal-1 | L | 0.38 N, 0.81 W; good | 37.71228, -122.214484 | 37.7122846, -122.2145027 |
| KOAK | cameraPosition | the tower's | with the tower | 37.719474, -122.221899 | 37.7194786, -122.2219177 |
| KRNO | tower | L | 0.55 N, 1.21 W; good | 39.499343, -119.762855 | 39.4993464, -119.7628725 |
| KRNO | concourses | L | 0.00 N, 1.16 W; good | 39.5058311, -119.7743783 | 39.5058345, -119.7743958 |
| KRNO | grand-sierra | L | OSM 15 m west, traced from the leaning roof | 39.522728, -119.7795 | 39.5227314, -119.7795175 |
| KRNO | main-terminal | L | 0.10 S, 0.15 E; good fit, so OSM has it at the NAD83 place | 39.5058311, -119.7743783 | 39.5058345, -119.7743958 |
| KRNO | cameraPosition | the tower's | with the tower | 39.499343, -119.762855 | 39.4993464, -119.7628725 |
| KSFO | tower | L | not the same shape | 37.615903, -122.383819 | 37.6159081, -122.3838381 |
| KSFO | cab | the tower's | with the tower | 37.615903, -122.383819 | 37.6159081, -122.3838381 |
| KSFO | boarding-area-a | L | 0.62 N, 1.71 W; good | 37.613951, -122.388628 | 37.6139561, -122.3886471 |
| KSFO | boarding-area-g | L | 0.64 N, 1.84 W; good | 37.617218, -122.389899 | 37.6172231, -122.3899181 |
| KSFO | grand-hyatt | L | 0.68 N, 1.74 W; good | 37.612894, -122.393908 | 37.6128991, -122.3939271 |
| KSFO | international-terminal | L; lower walls O | 0.05 S, 0.05 E: its lower walls were built to the OSM outline; the roof is L | 37.61555, -122.38925 | 37.6155551, -122.3892691 |
| KSFO | superbay-hangar | L | about 3.0 N, 1.0 W; OSM's own error, known in the dossier | 37.626549, -122.376466 | 37.6265541, -122.3764851 |
| KSFO | terminal-1 | L | 0.52 N, 1.66 W; good | 37.614664, -122.385464 | 37.6146691, -122.3854831 |
| KSFO | terminal-2 | L | 0.64 N, 1.77 W; good | 37.616704, -122.383013 | 37.6167091, -122.3830321 |
| KSFO | united-arches | L | 0.60 N, 1.69 W; four sides | 37.634144, -122.39343 | 37.6341491, -122.3934491 |
| KSFO | united-hangar | L | 0.64 N, 1.65 W; good | 37.636153, -122.393676 | 37.6361581, -122.3936951 |
| KSFO | cameraPosition | the tower's | with the tower | 37.61588609, -122.38373958 | 37.6158912, -122.3837586 |
| KSJC | tower | L | 0.21 N, 0.41 W; good | 37.35967, -121.931657 | 37.3596745, -121.9316757 |
| KSJC | cab | the tower's | with the tower | 37.35967, -121.931657 | 37.3596745, -121.9316757 |
| KSJC | rental-garage | L | 0.9 S, 2.3 W by the fit, 0.2 S, 1.8 W by opposed sides; round corners differ | 37.3650933, -121.9234533 | 37.3650978, -121.9234720 |
| KSJC | signature-hangars | L | 1.5 N, 0.9 W; hangars scatter by 2 m | 37.362245, -121.935747 | 37.3622495, -121.9357657 |
| KSJC | terminal-a | L | 0.0 N, 0.47 W; good | 37.3677999, -121.9285454 | 37.3678044, -121.9285641 |
| KSJC | terminal-b | L | 0.32 N, 1.14 W; 44% of the edge matches | 37.365727, -121.925976 | 37.3657315, -121.9259947 |
| KSJC | cameraPosition | the tower's | with the tower | 37.35967, -121.931657 | 37.3596745, -121.9316757 |
| KSMF | tower | L | 0.0 N, 0.8 W; weak, a third of the edge | 38.69061, -121.590995 | 38.6906133, -121.5910129 |
| KSMF | cab | the tower's | with the tower | 38.69061, -121.590995 | 38.6906133, -121.5910129 |
| KSMF | garage-2 | M: photo cameras solved on the scan; west and north walls read on an aerial marked for re-measuring | not the same shape: OSM lacks the south block | 38.690907, -121.593409 | 38.6909103, -121.5934269 |
| KSMF | terminal-b | L | about 1.3 N, 1.3 W; weak, a quarter of the edge | 38.691749, -121.591464 | 38.6917523, -121.5914819 |
| KSMF | walkway | P drawings and M, set in Terminal B's scan frame | no OSM outline | 38.693727, -121.592774 | 38.6937303, -121.5927919 |
| KSMF | cameraPosition | the tower's | with the tower | 38.69061, -121.590995 | 38.6906133, -121.5910129 |
| KSTS | tower | L | 0.69 N, 1.45 W; good | 38.509885, -122.805465 | 38.5098895, -122.8054839 |
| KSTS | butler-hangar | L | 0.3 S, 1.8 W; one end differs | 38.50782, -122.801939 | 38.5078245, -122.8019579 |
| KSTS | terminal | L | 0.15 N, 1.67 W; half the edge | 38.510096, -122.805898 | 38.5101005, -122.8059169 |
| KSTS | vine-jet-hangar | L | 0.43 N, 1.60 W; good | 38.509428, -122.804742 | 38.5094325, -122.8047609 |
| KSTS | cameraPosition | the tower's | with the tower | 38.509885, -122.805465 | 38.5098895, -122.8054839 |

## How the offset was measured

- `outline.py` draws the GLB's outline from above, everything over 0.5 m, by the manifest's place and rotation. A sample every 0.5 m on the OSM outline takes the nearest model edge of like direction (12 degrees).
- Its distance along the edge's normal is fitted as a shift plus one growth, so an overhang all round does not count as a shift. Leaving out one edge at a time shows how firm the fit is. `sides.py` lists the long sides one by one where the fit is weak.
- OSM came from Overpass, base 31 December 2026. One outline is good to about 1 m, since the satellite pictures it was traced from have errors of their own.
- No Esri, Google or Bing picture was measured.

## KJFK

| Outline, OSM minus scan of 2017 | North | East |
|---|---|---|
| Head house | +0.65 | -0.18 |
| Two tubes, by their middle lines | +0.85 | -0.20 |
| Tower base and bridge | +0.52 | -0.13 |
| OSM minus the city's footprint: head house | -0.07 | -0.40 |
| the same: Hughes Wing | -0.14 | -0.80 |
| the same: tower base | -0.28 | -0.27 |

So OSM follows the city's data here and lies between NAD83 and WGS84. `kjfk.py`, `wings.py`, `ends.py` and `ov.py` hold the working.

## How the move is made

- Every model, cab and `cameraPosition` of one airport moves by the same step in degrees, to the "Recommended" column. No airport is moved by its OSM offset.
- The positions are repeated in the build scripts, neighbour copies included, and in the briefs and dossiers: all follow in the same change.
- No GLB changes. Each airport's manifest gets the next patch version.
- KSFO is looked at first in the app, straight down, before the others.
- KSFO's International Terminal has walls built to OSM and a roof built to the scan; after the move the walls stand up to 1.7 m off OSM. That is accepted.
