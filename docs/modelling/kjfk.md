# KJFK: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kjfk.md), the sizes in the briefs of the [tower](briefs/kjfk-tower.md), the [Flight Center](briefs/kjfk-flight-center.md), the [hotel wings](briefs/kjfk-hotel-wings.md) and the [Constellation](briefs/kjfk-constellation.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/kjfk/tower.py`: about 12,700 triangles, 1.3 MB, 12 materials, 5 images. A build with its measures takes about 10 s on a builder.

The script is split by part: `tower_sizes.py` (every size and paint), `tower_shapes.py`, `tower_head.py`, `tower_base.py`, `tower_pictures.py` and `tower_checks.py` lie beside it, and `tower.py` puts them together. A part imports the others as `kjfk.tower_...`.

### Measuring the real tower

- **Cutting the scan across the joints found six misses on the base** that no view of the top shows: an annexe at the wings' back wall, two raised roofs beside the bridge, a box on the upper roof, a trough at 4.7 m behind the wings' 6.8 m parapet, a step in the bridge's roof, and the roof light, which had been read 7 m from its place. The built sizes are in the brief.
- **A flat top in one scan alone is not a building.** Beside the bridge, on the v positive side, the scan of 2017 has one at 4.05 m, u -19 to -14.8. The scan of 2014 has none there, so it is left out as parked trailers. The annexe stands in both scans and in the aerial photo of 2024.
- **The solved cameras fix the near faces, not the height of the eye.** Solved again from the same points, the eye of March 2024 comes out at 20.0 m, give or take 2.9, and that of April 2012 at 35.5 m, give or take 7. Heights read on the near faces hold within 0.3 m in every variant. What lies behind them moves with the eye.
- **So a far corner in one photo proves nothing.** In the photo of March 2024 the ramp floor's far lower corner seems 1.2 m lower than a level underside gives. The photo of July 2012, taken from near the ground, shows it level at 34.0 m within 0.5 m.
- **Fit a width to all solved photos at once.** The bulge's half width at the underside came out at 10.25 m from two photos and at 9.15 m from the third. Each set was 0.5 to 0.6 m off in the photos it did not come from.

  One set, fitted by least squares with each photo weighted by its camera's error, lies between them at 9.75 m. Its near corners are within 0.36 m in all three, but for one at 0.40 m (77.9 m high, July 2012). The far corners in July 2012 are within 0.54 m.
- **Try both signs of a solved camera's small roll.** For the photo of July 2012 the sign that fits is minus: with plus, the near corners lie 0.3 m to the side.
- **The outline fits the photos of March 2024 and April 2012** within about 0.3 m at cab, rear block and shaft.

### Building it

- **Shaft, bulge, ramp floor, rear block and cab are one closed shape.** The shaft's walls are left open where a floor joins on, so nothing inside turns a face to the controller. `notch` gives the edge both sides share.
- **A tile as wide as one side of the shaft** puts its four upright joints at their real places without a cut in the wall. Above the bulge's foot only one level joint shows, so the wall there reads the stretch of the tile between two joint pairs, there and back.
- **One white tile with a joint on its edges serves all painted panels.** Each material multiplies it by its own colour, and the texture coordinates alone set the spacing.
- **A bar that ends inside another part ends in a point.** A level end there counts as a hidden level face. `stick` in the tower's script closes its ends so.
- **Triangulating a leaning edge with several corners on it can leave slivers** outside the outline, which show up as open edges. `fill` drops triangles under 1e-5 square metres.
- **The middle of the front is a bar,** since it has 14 panes: a test ray at v 0 meets the bar, not the glass.
- **A filter by one coordinate can catch a second place.** The one that kept the rails off the shaft's sides, by v alone, also dropped the middle of the front: no posts there, and the rail cut straight across the arc. It showed in the stills only, so the posts are now counted.

### Seen in the app

- **OSM's outline is drawn although it has no building tag:** a block 85 m high over base and bridge. The model hides it.
- **Ground at the origin:** 28.63 m below the ellipsoid with terrain flattening on. With it off the model stands 0.08 m higher. The eye is 90.20 m over the model either way. The manifest's `height` alone would put it at about 90.22 and 90.14 m, still in the glass.
- **Window posts carried on behind the fascia drew dots through it** when they stood 0.03 m behind. At 0.25 m, moved straight towards the eye, none are left at 40 m, and the controller still sees one post up to the ceiling.
- **The stills' camera by place does not keep the field of view of the view before.** For a zoomed still set `viewer.camera.frustum.fov` in `prepare`. Its `heightM` counts from the ellipsoid.
- **Dark glass under open sky wants a rough, weak reflection.** At roughness 0.15 and a reflection of 5.5 the bulge's glass was as light as the bands beside it (L\* 33 to 41), and one pane a floor turned white at noon (L\* 96 to 99).

  At roughness 0.60, `specularFactor` 0.3 and `specularColorFactor` 5.0 it stands at L\* 9 to 33 beside sunlit bands of 48 to 63. The pane that mirrors the sun is the lightest and no longer stands out.
- **A paint in shade loses more than its table says.** The rails' pale strip gives L\* 60 in the sun and 35 in shade, the same as the bands of that paint.
- **Red light on a white bowl needs its lowest value checked, not only its middle.** Light falling to 0.45 between the lamps and to 0.35 at the foot left a grey patch where both meet (C\* 15). With 0.50 at the foot it is C\* 20.

| Part | L\* and C\* measured | Brief |
|---|---|---|
| Shaft, sun; shade; low sun; night | 57 to 67, C\* 6 to 7; 38; 67, C\* 9; 22, C\* 4 | 54 to 68, C\* 4 to 9; low sun C\* 11 and night 7 at most |
| Pale bands, sun; shade | 48 to 63, C\* 3 to 4; 34 to 41 | 50 to 64, under 6 |
| Rear panels, raking sun; low sun | 50, C\* 5.5; 62, C\* 8 | 46 to 60, C\* 2 to 8 |
| Cab fascia, sun | 45 | 34 to 48 |
| Radome, sun | 69, C\* 1.2 | 65 to 80, under 3 |
| Decks and coping, noon; low sun | 58; 57 to 66 | 50 to 66, never over 80 |
| Cab glass, day; night | 11 to 14; 7 | 5 to 25; 5 to 13 |
| Bulge glass, noon: 42 m; 300 m; 1 km | 9 to 33; 10 to 26; 12 to 23 | 8 to 28, the pane that mirrors the sun 35 |
| Bulge glass, low sun; night, unlit | 11 to 20; 3 | 15 under the band; 2 to 12 |
| Base glass from 75 m and 300 m | 10 to 23, b\* -5 to -8 | 8 to 28, b\* under 0 |
| Rails, sun; shade; night from the cab | 60; 35; 20 to 24 | 56 to 70; 40 to 56; 24 at most |
| Floor of the open parking, noon; low sun | 16 to 23; 17 to 18 | 30 at most |
| Radome's bowl at night: facing a lamp; between two; between two at the foot | 44, C\* 50; 36, C\* 30; 32, C\* 20 | 36 to 48, C\* 42 or more; C\* 20 or more |
| Lamps, sun | 36 to 48 | 30 to 52 |

### Still open

- **The bulge's width below the deck** is good to 0.4 m only: the three photos do not agree better with any one set.
- **Three panes of the bulge's top storey reach L\* 29 to 33** at noon from 42 m on bearing 105, over the 28 of the other panes and under the 35 of the one that mirrors the sun.
- **The rails are 5 L\* darker in shade than the brief.** A paler paint would leave its range in the sun.
- **The far ends of the bridge and the places of its columns** rest on OSM and on the brief's own choice.
- **The radar on the roof is to be replaced in early 2027.** Look at the radome again after March 2027.

## TWA Flight Center

Built by `scripts/scenery/kjfk/flight_center.py`: the four shells with their skylights, the four piers, all windows, both side wings with their fins, the flat annexe, both flight tubes and the red sign. The hotel wings and the airliner are models of their own.

The script is split by part, as `flight_center_...` beside it: `skin` and `shells` (the roof as numbers, then as a mesh), `forms` and `piers`, `rear`, `glass`, `wings`, `tubes`, `sign`, `thin` (takes points out again), `paint`, `pictures`, and the gates in `checks`, `checks_base`, `checks_shape` and `checks_look`.

### Sources

| Part | From |
|---|---|
| Shells, rims, slopes beside the slots, tops of wings and tubes, origin and axis | The public laser scan |
| Piers, windows, door bays, section of the canopy, tubes and their columns | The measured drawings HABS NY-6371, by their written and scaled figures |
| Outline of the wings and the annexe | OSM, moved onto the scan |
| What stands today, colours, light at night, which edges are curves | Photos, read and never traced |

### Measuring the real building

- **Against the scan half of the roof lies within 0.04 m,** and 95 of 100 returns within 0.15 m. The south half was laid on the north one first: the head house is its own mirror image.
- **Fit a tube in a window wider than the tube.** In a window of 2.2 m to each side the middle line came out 0.9 m too far to one side.
- **The rims' points carry the scan's scatter.** A curve of low degree within 0.14 m of each gives the edge; a line from point to point gives a ragged one.
- **The north wing's rear edge is younger than the scan,** which shows another building there. The newer aerial photo and OSM give the curve that is built.
- **The drawings show what has gone:** both gate buildings, the forecourt's canopy and the additions at the back. The photos decide what is left out.

### Building it

- **The roof is one function:** top and underside at any u and v. Mesh and shading are both read off it, and so are the gates.
- **Rows of points along folds and valleys** keep the skyline smooth. Even cells of 1 m across a rounded fold left dents of 0.05 to 0.1 m.
- **The shells are thin, and a straight edge inside one comes out on top** where it crosses a valley. Window heads, the piers' lids and the top of the rear wall all did. Look at the plan still after each change there; a gate finds it too.
- **Piers are merged fields with a skin laid over them,** thinned afterwards by the distance to the planes round each point. The wall round the oval and the rear pier share one surface, so no joint shows.

### Seen in the app

- **OSM draws the head house, Terminal 5 and the garage from one relation.** The manifest's `replacesParts` hides the head house alone; `replaces` would take all three.
- **Glass open to the sky turned blue.** With the blue-grey base `#2B3138`, roughness 0.15 and a reflection of 2.0 the skylights stood at L\* 44 to 59 and C\* 17 from the forecourt: the sky is in the reflection, and the tone curve strengthens any tint in a dark colour.

  The base is now the warm grey `#3A3935`, roughness 0.50, `specularFactor` 0.2 and `specularColorFactor` 5, 4.5, 4. The crossbars no longer show by day.
- **A hidden underside that follows a sloping roof looks edge-on to the tower.** The roof between a fin's two walls drew a row of dark dots through the outer wall, 0.23 m in front of it: its underside faced the cab at 2 degrees. Its sides now run down into the ground.
- **A hidden top inside the shell drew pale dashes under the rear rim,** seen from the apron, where it faced the eye at about 1 degree. It now falls inward by 0.09 m a metre.
- **Terminal 4 hides the building at 1 km on bearing 215** from a low eye, and a tall block at 3 km from the west. From 1 km on bearings 160 and 230, 220 and 150 m up, and from 3 km in the east the view is clear. All four slots are unbroken lines at 1 km, as far as the shells do not hide them.

| Part | L\* and C\* measured | Brief |
|---|---|---|
| Shells, noon: most of them; slopes that face the sun | 64 to 79; 80 to 82, C\* under 2 | 64 to 78; 83 at most |
| Level wing roofs; canopy | 69; 71 | 80 at most |
| Annexe wall; fin | 72; 74, C\* 3 to 4 | 58 to 75, C\* under 7 |
| South tube | 67, C\* 3 | 2 to 4 under the piers |
| Windows, noon; morning sun | 25 to 27, C\* 3; 32, C\* 3 | 15 to 32 |
| Skylights from the cab; from 40 m; from the air | 15 to 17, C\* 2 to 5; 15 to 19, C\* 3 to 5; 12 to 18, C\* 1 to 3 | 12 to 34, C\* 10 at most |
| Door panes from the cab; from 40 m, in the sun and in deep shade | 13 to 16, C\* 3; 15, C\* 3 and 9, C\* 5 | 9 to 20, C\* 4 at most, 6 in deep shade |
| Sign, morning sun; noon, in shade | 31, C\* 47; 18, C\* 32 | 25 to 36, C\* 45 to 59, in the sun |
| Night: shells' tops; Terminal 5's roof; apron | 33; 32; 32 | Within 3 of each other |
| Night: side window, head; foot | 48; 55 | At least 12 over the shells |
| Night: hollow wall; doors; sign | 58; 62; 45, C\* 76 | At least as bright as the windows |

### What differs from the real building

- **The annexe's height and the plain rear walls are chosen.** No source gives them; the annexe has the roof's height, as the newest photo from the air suggests.
- **All seven columns of the tubes stand,** as drawn. Photos confirm some of each tube's only.
- **Nothing is built behind the glass,** and no lamp, handrail, hatch, cart or road sign outside. The brighter wall beside each door stands for the hanging lamps.
- **No floodlight on the shells.** At night they look as light as every roof beside them, since the app lights all roofs and the ground alike.
- **By day the shells are greyer than in photos,** which read L\* 86 to 89. The slopes that face the sun already stand near the brief's limit, and a lighter paint would take them over it.
- **A flat white box at the north wing's roof,** seen in one photo from the air, is left out: it cannot be told whether it stands on the roof or behind it.

### Still open

- **Six faint marks are left on the south fin's wall** in the zoomed view from the cab, 1 to 2 L\* darker than the wall. They come from the edge of the roof between the fin's walls, whose top faces the cab at 1 degree or less. Only another slope of that roof would take them away.
- **The forecourt's present state** is unconfirmed, and nothing is built there.

## Hotel wings

Built by `scripts/scenery/kjfk/hotel_wings.py`: the Saarinen Wing in the north and the Hughes Wing in the south in one file, with their curved glass fronts, the four fluted end walls, the links to the flight tubes and all that stands on the roofs.

The script is split by job, as `hotel_wings_...` beside it: `plan` (every place and size), `rooms` (blinds, lights, and which pane shows which part of the glass sheet), `blocks`, `roofs`, `pictures`, and the gates in `checks` and `checks_look`.

### Sources

| Part | From |
|---|---|
| Arcs, corners and links | OSM, moved onto the scan; no scan shows the wings finished |
| Height of both wings | New York City's building footprints, with the credit in `CREDITS.md` |
| Length with the end walls, places on the roofs, the pool | The NAIP photo of 2024, with the building's lean taken off |
| Panes and rows | The facade maker's published module, counted on the photo of November 2020 |
| Court and step of the red bar, louvres, colours, lit rooms | Photos, read and never traced |

### Measuring the real building

- **The OSM outline holds the whole building:** in the aerial photo each roof is as long as its outline. So an end wall's outer face stands on the line between two corners, and the glass begins 0.8 m inside it.
- **Two points at one height need no correction for lean.** Lengths and depths on a roof can be read straight off one aerial photo; only places need the shift.
- **Solve a photo's camera from the wings' own corners,** the tops of the end walls. With it the massing lay on the photo of November 2025 within a few pixels, and the court in the bar's roof could be measured on the one of November 2020.
- **Feet on the road side do not fit such a camera,** since the ground there is lower. Leave them out of the solution.
- **That camera still put the roof about 1.5 m too far in.** So the court and the step are measured from the bar's own west end and edges.

### Building it

- **Rows of glass are strings of sheet rows.** The sheet holds 24 panes; laid along a front as it is, each lit room would come back every 32 m. Each row of a front strings whole sheet rows together in its own order, and a seeded search keeps lit panes from standing over each other.
- **What stands on a box rises from a hole in its top.** The lower part's top running on inside the higher part is a hidden level face, and `hidden_levels` finds it. The fans, the pool and the white block's higher part are built so.
- **Three corners in one line beside a hole leave slivers open.** The middle point of each box's end stands 0.01 m out.
- **A part that touches another along a shared edge joins its shape,** and the edge counts as badly joined. The bar's eave is 0.1 m shorter than the bar at each end.

### Seen in the app

- **The deck drew faint dashes through the glass from 1 km,** zoomed to 15 degrees, though it began 0.6 m behind it and passed `hidden_levels`. It now falls 0.20 m in the next 0.9 m, more steeply than the cab looks down on it, and is almost level from there. The dashes are gone at 1 km and none show from the cab.
- **Upright coated glass mirrors more sky than a leaning pane.** At a reflection of 5.5 it read L\* 36 to 42 within 300 m and up to 70 along the curve in low sun. `specularFactor` 0.3 with `specularColorFactor` 8 keeps it dark from every side.
- **A dark red loses its colour to the sky's reflection.** At reflection 1 the bar's roof came out at C\* 25; the same paint at 0.3 reaches 30.
- **OSM draws the links as part of the hotel's blocks.** The pale slab under the north tube was one, and it goes with them.

| Part | L\* and C\* measured | Brief |
|---|---|---|
| Glass, noon: 40 m; 300 m; 900 m | 23 to 30; 25 to 30; 21 to 30 | 12 to 32 within 300 m; 45 at most from 1 km |
| Glass where the curve turns away: 40 m, noon; from the cab, noon and low sun | 37; 34 and 40 | The same |
| End wall, sun; shade | 67 to 69, C\* 3 to 4; 40 to 47 | 58 to 70, C\* 2 to 7 |
| Deck, noon; low sun | 62 to 63; 74 | 52 to 68; never over 80 |
| White boxes | 68 to 76 | 60 to 76 |
| Plant, tops | 48 to 52 | 36 to 52 |
| Bar's roof, noon; low sun | 29 to 32, C\* 30 to 32; 30, C\* 28 to 29 | 22 to 33, C\* 30 to 42 |
| Pool, noon; low sun | 60 to 63, C\* 12 to 18; 62 to 65 | 45 to 65, C\* under 28 |
| Night: lit rooms; the Flight Center's side window; the bar's windows | 45 to 47; 52; 52 | At most 3 over the side windows |
| Night: unlit glass; the red | 3; 11, C\* 24 | 2 to 12; C\* 20 |

### What differs from the real building

- **The height of the north wing and of all roof boxes is chosen.** The city's data gives the south wing's height, and both look equally high.
- **Left out:** dishes, pipes, ladders, rails, floodlights, loungers, the mast and all lettering. The plant yards hold plain boxes.
- **The bar is a little longer to the east** than the photo of November 2020 shows it, as the brief has it.
- **A plain grey foot runs under the glass** where the real panes reach the ground, and no door is drawn.
- **No street light falls on the end walls at night,** as it does in the photo of April 2023.

### Still open

- **A row of faint dark dashes on the Hughes Wing's west end wall,** seen from close by on the ground where the eye looks along the outer front. There the glass stands edge-on, 0.8 m behind the wall, and no slope can turn it away.
- **The red keeps C\* 24 at night,** over the guide's 20 for a small accent. A greyer paint would miss the daylight range.
- **From 3 km on bearing 215 Terminal 4 hides all but the upper rows.**

## Constellation

Built by `scripts/scenery/kjfk/constellation.py`: the Lockheed L-1649A Starliner on the apron between the Flight Center and the Hughes Wing, in plain metal. It has an entry of its own in the manifest, hides nothing and can be taken out alone.

The script is split by job, as `constellation_...` beside it: `plan` (every place and size), `forms` (skins drawn over a formula), `body`, `wings`, `engines` (with propellers and gear), `pictures`, and the gates in `checks` and `checks_look`.

### Sources

| Part | From |
|---|---|
| Length, span, height, propellers | Published figures ([Wikipedia](https://en.wikipedia.org/wiki/Lockheed_L-1649_Starliner), after Francillon) |
| Place, bearing, outline of wing and tail from above, engine fronts | The NAIP photos of 2022 and 2024, with the datum shift |
| Heights of body, engines, tail and fins, window places, mast, black edges, the blunt end of the body | Three photos with solved cameras: May 2019, April 2023, December 2025 |
| Thickness of the wing, shape of its fillet, what is left out | The brief, and the look of the photos |

### Measuring the real aircraft

- **Solve several photos together.** One camera alone fitted the brief's first heights and hid that they were up to 1 m too high. Three cameras, solved with the wheels on the ground and points of the Flight Center's model, agreed on a lower engine and tail within about 0.4 m.
- **The body arches.** Its middle is highest at the wing's front, falls toward the tail and turns up again at the very end. With a rising tail it read as another aircraft.
- **The plan comes from above, never from a solved camera.** The first cameras were solved with a tail 1.1 m too far forward and a swept wing. They took both up: every point of the photo lay right, and the fault showed only beside the NAIP photos, turned until the body stood upright.
- **Free the doubtful part and solve again.** With the fins' place left open, the three photos put them at 33.6 to 34.2 m behind the nose tip; the aerial photos give 33.9.
- **Places read off a camera move with it.** The cabin windows stand where the first camera had them. The one solved again puts those behind the wing's middle 0.5 to 0.75 m farther back, and those ahead of it 0.2 to 0.3 m.
- **The wing's front edge is straight and square to the body;** all the taper is at the rear. The body ends blunt under the rear edge of the middle fin.
- **The nose wheels' place is weak.** One photo gives 2.5 m behind the nose tip, another 3.8; they stand at 3.0.
- **Seventeen windows are on the starboard side and thirteen to port,** where the door takes the place of the first four. No photo shows the last two on the port side.

### Building it

- **Every part is one skin over a formula with two numbers,** as on the Short Solent at [KOAK](koak.md). Windows are flush cells cut into that plane, so no pane needs air under it.
- **Lay windows by curves that are whole at every bar.** With straight lines between the bars' ends the cockpit's band had corners in its foot and head.
- **A fillet is a flare of the wing's own section** near the body: edges run out, the top lifts. No second shape is needed, and no joint shows. Look again where it meets the windows when the wing moves: it covered the feet of two, so its top is 0.15 m lower now.
- **A thin edge at a root** needs the lowered underside to come up again before the rear edge, and the edge to sink into the body. Without the first it ends in a wedge.
- **A paint that runs out to a point** is a line cut aslant through the skin's plane, `cuts` in `constellation_forms.py`. The shape keeps its rows.
- **Look for each blade, wheel and window at its own place.** A count alone passes with one in the wrong spot.

### Seen in the app

- **Bare metal takes the sky's colour.** A neutral grey metal came out at C\* 7 to 14. Its own colour is now the warm `#D0CABF`.
- **Two roughnesses on one body draw a band.** With 0.50 at the sides and 0.88 on the crown the sides parted by 13 to 15 L\*, though the change was spread over 0.5 m. The whole body has 0.70.
- **Level metal wants 0.88.** With 0.70 the tops of wing and tail plane stood at L\* 92 seen toward the sun, though they read 55 to 64 in every other view. Look at level metal toward the sun before settling its roughness.
- **Bare metal is black at night,** since it mirrors a black sky: L\* 6 to 10 on an apron of 34. A plain light of 0.066 on the two metals, without a picture, lifts it as the lamps on the apron do in April 2023.
- **Panes that lie back mirror the whole sky.** The cockpit's glass has `specularFactor` 0.3 and `specularColorFactor` 6.67.

| Part | L\* and C\* measured | Brief |
|---|---|---|
| Body, noon: sides; belly in shade; crown | 45 to 58, C\* 2 to 5; 41 to 42; 53 to 75 | 45 to 72, C\* under 6 |
| Wing and tail tops, noon; toward the sun; low sun | 53 to 60, C\* 1; 65 to 66; 55 to 63 | 45 to 75; never over 80 |
| Nose cone, black edges | 5 to 10 | Under 12 |
| Cabin windows; cockpit, noon | 14 to 16, C\* 12; 15 to 22 | 4 to 25 |
| Blades, sun; shade | 50 to 55; 22 to 25 | 34 to 48 |
| Wheel hubs, shade | 33 to 45 | 55 to 70 |
| Night: metal; the tube beside it; apron; black parts | 19 to 22, C\* under 2; 23 to 27; 29 to 35; 2 to 3 | 19 to 24, C\* under 5, never lighter than the tube |

### What differs from the real aircraft

- **No paint of the airline:** no name, letter, number, stripe or flag, by the owner's choice. So the white crown of the real one is metal too.
- **Left out:** stairs, carts, doors, the belly opening, hoses, props, panel lines, exhaust pipes, cowl flaps and all aerials but one mast.
- **The inner propellers are both turned by 40 degrees.** In December 2025 they stood at about 16 and 54. At 40 their lowest tips clear the apron by 0.73 m.
- **The front panes of the cockpit lie flatter and look lower** than in the photo of December 2025.

### Still open

- **The metal reads closer to grey paint than to bare metal** in flat light. A roughness of 0.55 to 0.60 on the whole body would give it more sheen; look for the band again after that.
- **The real aircraft shows beside the model from above,** since the satellite picture holds it: a wing with red letters behind the model's wing, and its shadow. From straight above, a pale strip shows before the tail plane's front edge.
- **The windows behind the wing** may belong 0.5 to 0.75 m farther back, by the camera of May 2019 solved again.
- **Whether it still stands there** is known up to August 2026.
