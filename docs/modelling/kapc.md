# KAPC: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kapc.md), the sizes in the briefs of the [tower](briefs/kapc-tower.md) and of the [two hangars](briefs/kapc-hangars.md); what holds for every model is in [the guide](README.md).

The tower, Atlantic and Skyservice are complete and installed, and have been seen in the app by day, in low sun, at dusk and at night, with terrain flattening on and off.

## Control tower

Built by `scripts/scenery/kapc/tower.py`: 2,600 triangles, 0.4 MB, 10 materials, 3 images. It stands alone on its car park: what looks like a base building from above is the sloping foot of its shaft.

### Measuring the real tower

- **The outline lies on the film of June 2026.** Roof corners, deck, corner slots, windows and ground floor fall within about a pixel of the film's own edges, one pixel being 0.14 m there. The corners of roof and sill lie within a pixel of their places in both solved pictures, the other one being the sharp photo of about 1965.
- **The lidar agrees.** Half the returns lie within 0.05 m of the walls, 0.04 m of the deck and 0.02 m of the roof and of its cap. By side the walls' median is -0.02 to 0.05 m off.
- **The whips fit less well than the outline.** Of the seven in the film three end within a pixel of their place, three 2 pixels off, and the one at u 3.17, v -0.20 ends 4 pixels too far left and 2 too low.
- **The lidar shows small parts that no photo of today shows, and they are built.** On the car park side a ledge 0.18 m high stands 0.35 m out at 2.82 to 3.00 m, under the louvres. On the south-west side one stands 0.20 m out at 2.47 to 2.65 m, and a wall lamp at s 0.70 to 1.30, 4.62 to 4.87 m. How far down the ledges reach is a guess.
- **Read every film of an airport for each wall.** The taxi film of April 2026 showed the north-west side almost square on, while the brief had copied the north-east side onto it: seven black slots where the wall has one dark and four paler ones, and a canopy 0.8 m too long.
- **The film of June 2026 shows the east side's ground floor too.** Two uprights, 0.55 m wide, at s 0.00 and 1.02 from 0.50 to 1.45 m, and a lintel from s 2.05 to 3.40 at 1.35 to 1.75 m, are built as flush cells at 0.55 of the wall's colour.
- **The app's ground is where the brief has it:** 6.50 m at the axis with terrain flattening on and 6.04 m with it off. The manifest's `heightAboveGround` holds the eye 16.50 m over it in both. With `heightAboveGround` taken out of the manifest, `height` alone puts it 16.47 and 16.93 m up, both within the glass.

### Building it

- **Cut a wall into cells with one triangulation.** `side_faces` puts the outline, the rows where the shade changes and every window into `delaunay_2d_cdt` as edges, and each triangle then asks which cell holds its middle. Windows, louvres and joints stay in the wall's plane, and no edge opens.
- **Give both sides of a corner the same heights.** Every height at which a point lies on a side's edge is in `EDGE_ROWS`, and the narrow cut corners use the same list.
- **Drop the slivers between points of one straight edge.** The triangulation makes them where rounding pushes a point off the line, and the neighbour does not have them.
- **Let the inner face of a window bar widen with its distance.** The bar on the glass leans outward. With one width all the way up it looks narrower at the head, and where the next piece takes over a notch shows. `Sight.width` gives all three pieces one angle as seen from the eye, so their edges are one straight line.
- **Narrow the hidden pieces toward the back** by 4 cm. Then none of their sides shares a plane with the bar on the glass.
- **A pit under a box on the deck can show from inside.** The deck is open under the air conditioner, so that its level face does not show through the box. At 0.8 m deep the pit's point hung in view under the deck's inner edge. At 0.4 m it is hidden, and its sides are still steep.
- **Measure the distance behind the band's own face, not behind the roof's edge.** The band leans outward by 0.26 m for each metre. A roof deck 0.62 m behind the edge is only 0.51 m behind the band at its own height, and the test for hidden levels finds it. So the deck begins at a 3.56, not at the 3.65 first planned.

### Seen in the app

- **A narrow ledge draws dashes from above.** The beam's top is 0.15 m deep and level. From 300 m off and 40 m up it is thinner than a pixel, and it broke into a row of pale dashes, 26 L\* over the wall in shade. It is now lit as the beam's front, and no dash is left at 300 m or 1 km.
- **A beam in the wall's own paint needs a soft shadow.** The app casts no shadow of the model on itself, and the beam could not be told from the wall. The wall now darkens to 0.80 under it and to 0.90 over it, in vertex colour.
- **A ledge needs the same shadow, or only its end is seen.** Without it both ledges vanished in the sunlit wall, and their short ends hung there as small marks by themselves. `side_shade` now gives each the beam's darkening over its own length, and fades it out over 0.30 m past the ends, so that it reads as a shadow and not as a stripe.
- **A slot with its blind down is the wall's own material at 0.55.** On a shaded wall of L\* 35 it measures 22, beside 9 for a dark slot. The panels that cross the corner slots, at 0.60, measure 23 beside 6 in the slot. At night both stay unlit.
- **Light the sides of a bar as its outer face.** Bars stand 3 cm proud of the glass, less than a pixel from 35 m. Lit by themselves their sides caught the sun on the shaded side of the cab, as bright dashes along the glass.
- **Paint what is closed in under the roof like the band before it.** The white underside of the raised cap drew a pale dash through the sunny band from 55 m and from the ground. In the cab's dark paint it is gone. The pit under the cap and the ceiling's top have that paint too.
- **The roof edge's inner side leans into the sun.** It measured L\* 83, over the limit of 80. At 0.85 of the roof's white it measures 77, beside 70 on the roof and 74 on the cap.
- **The colours came out as worked out.** Sunlit walls measure L\* 63 to 71 and C\* 4 to 5, and 32 to 39 in shade. The first black band, `#6A6763`, reached 33.7 in sun against a limit of 33; `#676460` measures 29 to 32. The corner slots measure 5 to 13.
- **At noon the wall is 7 L\* lighter than the lightest map wall** in the view from bearing 240. At 15:00, when it faces the sun squarely, it is 11 to 13 lighter than those in the card picture.
- **Glass seen at a slant turns pale,** L\* 35 to 42. Panes seen square on measure 8 to 12. The brief now allows 25 square on and 45 at a slant. The slots of the ground floor and the entrance do the same from the side.
- **At night with darkening on** the walls measure L\* 13 and C\* 5, the cab 11 and C\* 4, the entrance 56. With darkening off the walls measure 29.
- **Night darkening is a graphics setting.** In a stills plan it goes under `graphics`, not under `cesium`, where it is taken without a word and does nothing.
- **A model hidden by a stills script stays hidden in the views after it.** Put the view without the model last in the plan.
- **At dusk the app's sky is already black.** With the sun 4.6 degrees down the cab is lighter than the sky behind it, so a dark cab against a bright sky cannot be judged there.
- **Set the field of view of a free camera in `prepare`,** with `window.__tc3d.camera.set({ fov })`. A plan's camera with a place of its own has no field for it.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Wall tile, colour | `shaft_wall` alone | Soft mottling and faint upright streaks, 8 m. Each side starts elsewhere in it |
| Sheet, colour and light | `cab_glass`, `shaft_glass` | The cab's ramp, a window with a thin pale frame, a ground floor slot, the entrance with its bars |
| None | the other seven | One colour each; `matt_top` has its two tones in vertex colour |

### The card picture

`scenery/KAPC/card.webp` is a still of the app: 55 m from the axis on bearing 265, 16 m up, aimed at 10.5 m, field of view 58 degrees, 15:00, no clouds. It is scaled from 1600 by 900 and saved as lossy WebP at quality 85. Take it again when Skyservice and Atlantic have their models.

### Still open

- **Two short dashes are left on the black band** from 1 km off and 40 m up, zoomed to 10 degrees: up to 7 pixels and 9 L\* in shade, 12 pixels and 4 L\* in sun, 14 pixels and 3 L\* at night. By day they lie in the pixel row of the ceiling slab's top, at 18.30 m, not in those of the roof deck. They are accepted. At 300 m, from 5 and from 40 m up, no dash is seen.
- **The car park and south-west sides are as in about 1965, with the ledges and lamps of the lidar,** since no close view of today shows them. A photo of either settles the entrance, the louvres and the ledges above.
- **The small dark things on the real roof are left out.** The film shows about five, under 0.5 m, beside the feet of the whips.
- **The satellite picture shows the real tower's shadow, two trailers and the cars** round the foot, all flat.

## Atlantic Aviation

Built by `scripts/scenery/kapc/atlantic_hangar.py`: 3,808 triangles, 0.45 MB, 10 materials, 5 images. The terminal is 994 triangles, hangar 832, shops 720, piers 468, lamps 320, beam ends 252 and drive canopy 222. A build with its gates takes about a minute and a half.

### Measuring the real building

- **The solved cameras hold in Blender.** Each check pixel of the brief's four photos falls within 0.6 pixel of the miss the brief gives, and none needed solving again.
- **Draw the model's visible edges over the photo, part by part, at four times its size.** The outline fitted at once, and every gate passed. Even so the dusk photo showed the canopy's cross bars 0.8 m out of place, the lamps under the shops' eave 0.2 m too low and the piers 0.18 m too wide.
- **Which way a wall's lines converge tells which wall it is.** The stone wall beside the entrance narrows to the right in the dusk photo, so it runs away from the road and faces the canopy. That puts the road wall at u 20.0 with its corner at v 49.1. The brief's u 18.0 and v 50.7 missed that corner by 60 pixels.
- **A part measured on the wrong plane moves sideways.** The stone under the chimney stands 0.6 m before the outer wall. Read as part of the wall it seemed to stand 4 m west of the chimney; on its own plane it lies right under it, in both photos.
- **What hides a window hides its edge.** That same stone covers the first half of the last window group in the dusk photo. The photo of October 2025 shows the group from the other side, and it is 4.8 m wide like the others (its edge at pixel 4020, 1590).
- **The film from the taxiway squeezes heights at the terminal.** There the stone line, windows and lamps lie 4 to 5 pixels higher than the model's, about 0.5 m, while the film from the runway has them where the brief does. Judge heights there on the runway film.
- **An open leaf explains the door joint that missed.** In the film from the runway the joints at v 20.7 and 13.8 lie on its lines. The line at v 23.3, which fits no even spacing, stands within 0.7 m of where the northern leaf ends when it is pushed 3.6 m open, as it was. In the film from the taxiway the jamb and the joints at -27.6 and -20.7 lie on the lines too, and the next one stands 0.8 m off. The leaves are 6.9 m each.
- **Two points on two known planes settle a slanted or shifted edge from one photo.** The start of the terminal roof's road edge lies on the hangar's north wall, its corner on the roof's own slope. They gave u 22.16 and 21.94, so the edge is straight and stands at 22.1, not at 21.5.

### Building it

- **One closed shape for walls, roof and what grows out of them.** Terminal, shops and hangar were first walls under a slab, each a shape of its own. The test for hidden level faces then found the walls' tops, the slab's underside and the roof under the ridge cap and in the chimney. As one skin, with nothing across it inside, only open faces beside a hanging bar are left.
- **Cut a wall by one triangulation and give all walls of a shape the same rows.** `panel` takes an outline, rows and cells. Walls that share a corner then have the same points there, and no edge opens.
- **A cell must not touch the outline.** The main door's head at 5.6 m crossed the roof's falling underside, and four edges opened. Doors end 0.1 m over the foot of the skirt for the same reason.
- **Let a cell under a slope follow it.** The main door's level head left a white wedge under the climbing roof, a bright dash from the cab. `Cell` has a `fall` now, and the frame runs 0.02 m under the roof from end to end.
- **Let skirts that stand inside one another end at different depths.** All at -5.0, their undersides lay in one plane and failed the test for flicker.
- **Give what ends inside a roof a pointed top.** A level end lies hidden behind the post's own side.

### Painting it

- **Set pale paints in the app.** The brief's white, roof and stone measured L\* 60, 52 and 50 there, all under their ranges. The paints now in the brief's table came out of two rounds.
- **A step in shade is a black slit, not a grey one.** Leaves step back toward the middle, so half of the step faces look north. At the brief's tone of 0.60 they stood black beside a sunlit leaf. The day photo has L\* 64 on a step beside 88 on the leaf. At 1.0 they now measure about 36 beside 67. The faces that look south keep 0.60: they stand in the sun.
- **A step seen on edge draws broken lines from 1 km.** A flush line 0.14 m wide beside each step holds.
- **Darken the leaves under the door's head** to 0.80 over 1.5 m, as walls under a roof. Without it the door could hardly be told from the wall.
- **Compare a trim's tone with the wall beside it in sun and in shade.** One photo of the shaded side showed ours 28 L\* too dark: 16 where the photo has 44, beside a wall of about the same tone.
- **A large door needs the line at its head.** The rail along the leaves, 0.50 m high at tone 0.55, measures L\* 48 between 68 above and 67 below. It holds as one line from the cab at 15 degrees and from 1 km, where the shade under the head alone dipped by 5 to 6.
- **Read tone from the part and the wall beside it.** The floor before the door, near black, drew a line under the whole door. At 0.16 on top and 0.45 in front it measures L\* 36 between the leaves at 68 and the apron at 47. It is darker than both, but no line.
- **One picture can hold all light at night.** Glass reads its bay in it, and every other part that glows an even spot. A wall away from its lamps rests on one black spot and takes nothing from its neighbours in the picture.
- **Two sets of texture coordinates save images.** Ribs and stone lie by the metre in the first, light in the second. The exporter writes both for every material; `tidy_places` takes out the one that is not read, since a file may not hold the second without the first.
- **Write weak lights nearly neutral.** The app's curve takes the lowest channel off a weak light, and the warm row came out as mustard, C\* 29 on the main door's board. The file now has them nearly neutral, and the board measures C\* 11 to 12, also at twice its first level.
- **Give a wash the wall's own white,** not the lamp's colour. The white walls then stay under C\* 1 at night.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Ribs, relief | `white_ribbed` | Sixteen upright ribs in 4.88 m |
| Stone, colour and relief | `stone` | Blocks of 0.40 by 0.20 m in 4.80 m |
| Glass, colour | `glass_lit` | A bay for each kind of window, with frames and bars, and two plain panes for the shops' doors |
| Light | `glass_lit`, `lamp_lens`, `white_ribbed`, `stone`, `timber`, `beam_dark` | The same bays lit, two washes, and even spots |

### Seen in the app

- **The ground is where the brief has it:** -23.86 at the origin with terrain flattening on, -22.47 with it off. No gap and nothing afloat at the feet, on or off.
- **The place holds by its corners.** Turned into the camera of the film from the taxiway, the hangar's three corners lie 1 to 3 pixels sideways from the film's, 0.1 to 0.4 m, and the roof's tip 6 pixels, worked out from its place in the model. In the film from the runway eaves and ridge lie 1 to 3 pixels off.
- **Lift the eye of A4 and A5 over the drawn ground.** As solved it lies 0.7 to 0.8 m under it, since the app's ground does not fall toward the runway as the real one does. The first stills looked up at the skirt. From 2 m over the hangar's floor only heights shift, and the test is sideways.
- **The satellite picture lies 0.5 to 0.7 m north of NAIP at the taxiway,** by the yellow line. Close to the eye that is 32 pixels, over the limit of 15, while the line in NAIP fits the film within 9. The building is measured on NAIP, so it stands.
- **By day in sun,** walls and leaves measure L\* 67 to 69 and C\* 1, stone 58 to 60, C\* 7, the roofs 54 to 58, the roofs' edges 54 close by and 49 to 51 from the cab at 15 degrees, C\* 2, the timber 28. In shade the walls measure 36 to 39, stone 27 to 28, the roofs' edges 23 toward the road and 26 to 31 on the outer side.
- **In low sun, 10 degrees up,** the door front measures 79, 7 over the lightest map wall in the view.
- **At night with darkening off,** which is how the app comes, the walls measure 35, stone 28, a lit map window 70 to 79. The terminal's glass toward the road and on the outer side measures 56 to 62 at C\* 12, the ramp windows 21 to 25 at C\* 1, the board over the main door 37. With darkening on the walls measure 15.5, the ramp windows 20 to 24 and the board 34.
- **Give glass a weak reflection with a strong colour.** With a reflection of 3.5 the panes took the sky's grey at a slant, and from the road the shops' doors stood at L\* 27 to 40 beside a wall of 38 to 40. Written as `specularFactor` 0.3 with a colour of 3.5 / 0.3 they measure 15 to 18, the outer wall's windows 15 to 18 and the high windows 14 to 17. Seen square on they still measure 15.
- **No line or dash** on the two roofs without a rim, on trims, beams or leaves: from the cab at 15 degrees, from 300 m and from 1 km, each in two stills 0.5 m apart.
- **Runs of 3 pixels or more that were looked at and stay:** the near drive beam's own underside and top from about 20 m; the feet of the shops' roof edge and of the terminal's beams from the road; the thin strip of dark soffit under the terminal's road edge at night from the road; stair steps of the front gable's trim at 300 m and of the terminal's ramp edge from the cab; the chimney cap's edge at 300 m; the joints of the stone picture close up.
- **Before calling a mark a hole, hide the model.** A grey mark of two pixels stood on a leaf in every still from the cab. The ray through it meets the middle of one triangle. With the model hidden it is still there, with one sample to a pixel it is gone, and with the eye 0.5 m aside it moves. It belongs to the app, not to the model.
- **`scene.drillPick` in a view's `prepare`** names what lies under a pixel, and `scene.pick(...).primitive.show = false` hides the model there. Put that view last in the plan.
- **The satellite picture is older than the building.** The old terminal's roof lies beside the new terminal, and an old hangar's roof with parked aircraft before the doors.

### Still open

- **No photo shows the two posts at the shops' open end** or the south wall close up. They stand as the brief settled them.
- **The ground at the drive canopy lies lower than the hangar's floor,** so in the still A2 the piers look shorter than in the photo.

## Skyservice

Built by `scripts/scenery/kapc/skyservice_hangar.py`. It has ten materials and four images of 512 pixels, and is installed. What is still wrong is under "Still open at Skyservice".

### What is built

- **Eight closed bodies carry it:** hangar with its door recess, ridge cap, block, entrance box, wing with its roof, two parts of the deck, road canopy. Lamps, posts, rails, stair and aerial are small closed shapes that go into them.
- **Everything in a wall is a flush cell:** windows, doors, louvres, downpipes, the block's joints and coping, the line between the middle door leaves, the dark band under the door's head.
- **Borders and bars are cells too:** a bar painted on glass takes the glass's reflection and vanishes by day. `TILES` holds every window with its bars, the dark reveal of its wall and its light; `glazed` lays them out, and each pane keeps its place in the pictures.
- **The block's road end steps back** by 3.7 m at v 37.5. The wing's road wall, its roof and the road canopy begin at the step.

### Measuring

- **The five solved cameras hold in Blender.** The worst check pixel misses by 4.4 (S2), 2.4 (S3), 2.2 (S4), 1.8 (S5) and 6.1 (S6), each under twice the brief's error. The brief's roll goes into `views.photo` as it stands.
- **Draw the visible edges of the GLB over the photo, not the table's boxes.** That showed what every gate had passed: three lamps missing on the deck's edge, posts and feet at nearly twice their size, the stair 1.2 m too far toward the ramp and 0.4 m too narrow, a post missing under its head, the ground floor's glass 0.9 m too short.
- **Match posts between two photos by crossing their lines of sight.** Two unknown posts in each photo can be paired in two ways. One pairing put them at (-37.6, 52.8) and (-35.85, 53.5), where nothing needs a post; the other under both corners of the stair's head.
- **A ray at the middle of each door leaf does not count the leaves.** Built with nine wider leaves on purpose, the hangar passed all ten rays of the brief's gate, for each still met the right depth. Rays 0.25 m inside both sides of each leaf fail it by 0.40 m.
- **A straight camera is good only where it was fitted.** At one spot the photos disagree by 0.3 m in height: the low windows' heads lie at 2.35 m in the company photo, about 0.15 m lower in the photo of October 2025 and 0.25 m lower in the drafter's photo from the air. The brief's height is built.
- **The terminal's windows seem to sit back from the wall by about 0.2 m** (worked out from two photos, not measured directly). From the north they appear too far south and from the south too far north. They are built flush, so a miss of 4 to 11 pixels at their edges is expected in S2 and S3.
- **The block's south face seems to lie at v 30.8,** in both close photos, 0.35 m farther north than built, and with it the two windows in it. It is built at 30.45 as the brief has it, since it has to go into the hangar's wall at 30.48.

### Building it

- **Lay walls out in rectangles that need not share corners, and mend the corners at the end.** `Shape.closed` puts every corner of a shape into each edge it lies on, then cuts each outline into triangles by ears. No window needs its cuts carried over to the next wall, and no edge was open once every face pointed the right way.
- **An ear may be cut off only if the rest is still a real outline.** With several points on one straight edge the last triangle can come out flat. `ear_worth` refuses such a cut.
- **One closed shape for the wing and its roof** leaves no wall top hidden in the slab. Its ramp wall lies in one plane with the block's, so it steps 0.03 m into the block at the joint, and the two never overlap.
- **The block's underside at the ramp goes on from the deck's soffit** and rises by 11 degrees to the ground floor's wall. Level, it would be a hidden face inside the deck.
- **Posts end in a point inside what they enter,** and a post's foot has a top that falls outward by 10 degrees. Both would otherwise be level faces close behind an edge.
- **The entrance box's top falls to one point inside it.** Level, it showed as a line of 41 pixels through the deck's edge from 300 m. The half nearer the viewer now turns away.
- **A lamp's head and its hanging lens are one closed shape.** As two boxes, one 0.03 m inside the other, both hidden level faces failed the search for such faces.
- **A rail's lower bar runs 0.025 m beside the posts' middle.** Bars and posts of nearly one width have sides almost in one plane.
- **The block's roof has its slope:** 0.23 m steep, then 17 degrees down to a deck that begins 1.5 m behind the face. There was room for it on all four sides.

### Skyservice's images

| Picture | Read by | What is on it |
|---|---|---|
| Ribs, relief | `bronze_ribbed` | Upright ribs, 0.305 m apart |
| Boards, relief | `block_boards`, `wing_boards` | Level boards, each leaning a little of its own; the wing has the tile at twice the size |
| Glass, colour | both glasses | Every kind of window; its bars and reveals lie under the dark cells |
| Light | both glasses, `lamp_lens`, `bronze_ribbed` | The same windows lit, a lamp's wash, even spots |

- **Ribbed walls read the light through a second set of texture coordinates,** since the ribs take the first. The exporter writes both sets for every material; `tidy_places` takes out the unread one.
- **Lay a wall of the photo out square on to read its bars.** Two solved photos from opposite sides move a pane that sits behind its wall to opposite sides, here by 0.25 to 0.3 m. The middle of the two is its place. That gave the wing seven lights upstairs and six below, where the brief had five, and a level bar at 6.66 m instead of 6.4.
- **Take a paint's tone as a ratio, in linear light, to the wall beside it in the same photo.** Bars measure 0.15 to 0.21 of the block's boards, the low windows' frames 0.5 of the leaf, the edge of the wing's roof 0.5 to 0.8 of its wall, posts 0.02 to 0.2 of the block.

### Skyservice in the app

- **The brief's paints would have come out too dark.** At 13:00 on the page's winter day a wall in sun shows at 0.5 to 0.6 of its base here, less the tone curve's own cut. The brief now has the paints as built.
- **By day** the hangar's front measures L\* 32.5, its south wall 34.7, the block 54 and 57, the wing 30, the roof 65; in low sun the front 40.9, the block 64.8 and the roof 54.
- **At night** the front measures L\* 9.6 with darkening off and 4.1 with it on, the block 24.5 and 10.9, all under C\* 5. Close up the panes upstairs measure 54, C\* 27, hue 62, those of the ground floor 32 to 33 and the low windows 38, beside lit map windows of 72.
- **Glass and frames:** panes measure L\* 24 to 26 square on, 26 to 36 on the wing's outer side and at most 40 along a wall; borders and bars 12 to 15. The reflection has `specularFactor` 0.3 and gets its head-on strength back in its tint.
- **The lamps over the door are the brightest points,** L\* 79 to 81 from the cab at 15 degrees, where the brightest pane has 53, and 25 to 39 at 60 degrees on a wall of 10.
- **A lens 0.25 m deep was too small.** From the cab at 15 degrees it covered 1.5 pixels and four of seven lamps stayed at L\* 55 to 60; at 60 degrees two fell between the samples of a pixel. It is now as wide and long as the head and 0.50 m deep.
- **The dark band under the door's head** measures L\* 9 to 11 from the cab, from 300 m and from 1 km, unbroken, on leaves of 33.
- **A dark soffit drew a row of dashes along the foot of the roof's edge** over the wing, from the cab at 15 degrees. In the edge's own paint and tone none is left. Its hidden face touches the edge, as the pit under the tower's cap did.
- **The hangar's roof behind its trim, the floor before the leaves and the deck's top draw no dashes** from the cab, from 300 m or from 1 km. No steep drop behind the edge was needed.
- **Runs of pixels that are visible parts and stay:** the lower bar and the posts of the deck's rail from 300 m, 1 km and the taxiway; the lamps and the coping's edge from the cab; the boards' joints and the darkening at the foot close up; the aerial from 1 km.
- **The floor before the leaves is roof white at 0.38 on top and 0.55 in front.** No row of pixels under the leaves is darker than the foot of the leaves by day.
- **Lamplight on the leaves looked wrong twice.** Carried on from the wall it stood beside each lamp, since the leaves lie 0.9 to 2.5 m deeper; as a weak patch of its own it read as a second row of lamps. Only the front takes the wash now.
- **A comb of single pixels** ran down the corner between block and hangar in one still with terrain flattening off, where the block's pale wall goes on inside the hangar. The hidden part now has the hangar's paint, and none is left.
- **The place fits the taxiway film sideways:** the corners of block and hangar lie on those of the film to the eye. The eye of still S6 lies under the ground the app draws there; 2 m higher it is free, and sideways nothing changes.

### Still open at Skyservice

- **The taxiway's yellow line does not settle the place.** Its far end lies about 33 pixels left of the film's, against 15 allowed, but it stands outside the part of the frame that the straight camera fits, and was seen from an eye 2 m higher.
- **From 300 m the two windows on the block's south side** are seen at 6 degrees to their wall. Their borders are narrower than a pixel there and mix with the pale wall.

### Lessons from its art review

- **Before darkening glass that looks too pale, measure pane, frame and wall in the photos.** Here the panes are paler than the wing's wall in every photo, and only the frame was wrong.
- **A lamp whose lens looks down is not seen from the cab.** Give it a hanging lens that is dark by day, and size it by the pixel: at least two pixels high at 15 degrees to be a point, and at least 0.65 pixels each way at 60 degrees, or one of the four samples of a pixel may miss it.
- **Read the brightest pixel of a small light, not a median,** in the still and in the film. A median over a wider spot made the film's lamps 20 L\* too weak.
- **Average the rows under a door's head and compare them with the wall over it.** A gradient can hide a band: the leaves darkened as in the photo, and the black strip over them went unseen.
- **A pattern of light painted on a wall is read once a pixel.** From the cab at 60 degrees a narrow wash (half its light at 0.5 m) added 3 to 6 L\*, one of 0.75 m about 10.
