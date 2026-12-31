# KIAD: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kiad.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/kiad/tower.py` from its [brief](briefs/kiad-tower.md): 11,800 triangles, 1.1 MB, 11 materials, 5 images. The script is split by part: sizes and paints are in `tower_sizes.py`, what all eight sides share in `tower_sides.py`, then `tower_shell.py`, `tower_base.py`, `tower_paint.py` and `tower_measure.py`. The base building and its yard are part of it. The build with its measures takes about 15 s on a builder, all its stills about 6 minutes.

### Measuring the real tower

- **The photo of March 2006 fits to 2.6 pixels at the worst corner,** about 0.25 m, and most corners to 1.
- **The rim's right corner in that photo is the far one.** The script that solved the camera (`twcam.py`) names it the near corner of the east side. Seen from 9 degrees east of south, the far corner stands further right and is the one on the outline. Named wrongly it misses by 4.7 pixels, named rightly by 1.4. The camera itself is right: every other corner fits.
- **The satellite picture proves the yard.** Straight down in the app, both coolers, the pen, the plant block and the yard's walls lie on their own pictures.

### Building it

- **The tower is a chain of levels.** Each is a height with its two distances, a and b, and `course` or `ledge` joins one to the next, from the foot to the roof deck. Written in the order of the wall, every ledge, soffit and step faces the right way by itself, and the first build had no open edge.
- **Fit one smooth formula to a flare read off a photo.** A curve through all eleven levels of the brief would have carried their reading errors as lumps. A sum of two powers meets every one within 0.08 m, where they are good to 0.15.
- **Give the flare one flat row for its holes.** Between two levels each strip is a plane, so round holes can be cut there by triangulation. The normals still follow the curve, and the row does not show.
- **The base is one plan of zones,** cut into triangles once, as at [KRNO](krno.md#how-it-is-put-together). Each zone gives its height at a place, a wall stands wherever two zones differ, and each wall takes in the corners of the walls beside it. Roofs may slope.
- **End the plan 5 cm inside the shaft.** The shaft's outline is a hole in it, so no roof runs on inside the shaft.
- **Let a roof fall away from its parapet:** the inner face leans to 0.62 m behind the wall, and the roof falls 0.10 m from there to its level part. `hidden_levels` then finds nothing.
- **For the main roof 0.10 m was too little at 1 km.** It showed through the wall as a pale line about 95 pixels long. Falling from 9.55 to 9.20 m over 7 m, it leaves one dash of 22 pixels on the west wall.
- **Compare two GLBs only from one builder.** The Mac and the Windows builder give files that differ in a few bytes from the same script. `--os windows` in the gate call keeps a run on Windows. There the script before and after its split gave the same file, byte for byte.
- **Slope the ends of every post by 0.2.** Feet and heads of rails, whips, lamps and legs end inside other shapes, and 106 of the 122 hidden level faces of the first build were such ends; the other 16 were the walkway, which now rises to its upstand. Sloped, they no longer count, and 1 cm on a post cannot be seen.
- **Set rails 2.5 cm outside their posts.** With both 0.06 m thick on one line, their faces would share a plane.
- **A step of 0.10 m in a dark wall is a bright line in the sun.** The brief has the west walls of main block and strip 0.10 m apart. From 40 m the narrow face between them, lit from the south, drew a pale upright line that no photo has. Both now stand at p -12.90, 0.05 m off either figure.
- **A level soffit 0.36 m wide breaks into dashes at 1 km.** Under the middle lip, seen from 10 m up at 15 degrees, it was 0.18 of a pixel high. The band under it now ends 0.12 m lower, so the soffit falls inward and is about a pixel high there.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Concrete tile, colour and relief | `shaft_concrete`, `collar_precast` | Two courses, nearly white: the lower one with four upright joints, the upper one with none, for the narrow corners and the plain strips of the flare |
| Trim sheet, colour, relief and light | `skirt_metal`, `base_grey`, `pale_top`, `dark_gap`, both glasses | Seams, wall with its level seam, blocks, drain, plain spots, and single pictures for panes, louvre and cab ramp |

- **One white tile serves two paints,** since each material multiplies it. The paint is made lighter by what the tile and the panels' middle tone take off.
- **Joints bend with the flare** because each panel between two joints takes a quarter of the tile, whatever its width.

### Seen in the app

- **The ground at the axis** is at 88.1 m elevation with terrain flattening on and 90.1 to 90.2 m with it off, as the brief has it. The eye stands 93.00 m over it with flattening on and 92.96 to 93.00 m with it off.
- **Colours, noon on 31 December,** medians:

  | Surface | Measured | Range in the brief |
  |---|---|---|
  | Shaft | L\* 58 to 68, C\* 2 to 3 | 56 to 72, under 8 |
  | Collar, south side | L\* 71 to 73 | 60 to 75, 2 over the shaft |
  | Skirt roof | L\* 46 to 48.5 | 32 to 50 |
  | Fascia | L\* 19 to 26, C\* 4 to 5 | 14 to 30, under 6 |
  | Tan panel, south side | L\* 58, C\* 9 | 45 to 60, 6 to 11 |
  | Base walls, south side | L\* 35 to 39 | 28 to 45 |
  | Cab glass | L\* 13 to 21 | 5 to 30 |
  | Other glass | L\* 8 to 23, b\* -4 to -8 | 8 to 25, b\* under 0 |
  | Balcony ceilings, from below | L\* 35, C\* 5 | 26 to 42, under 12 |
  | Base roof | L\* 66.5 | under 80 |
  | Cab at night | L\* 5.5 to 8, C\* 1 to 3 | 5 to 13, under 8 |

- **Glass of reflection 5.5 cannot be made dark by its base.** From `#2B3138` to `#171C21` it fell from L\* 36 to 34 only. The rest is reflected sky, and a low sun square to it turned it white (L\* 97).
- **Dark glass that faces the sun wants a rough, weak reflection.** At roughness 0.50 and strength 2.0 the base's south panes stood at L\* 29 to 34 at noon. At 0.60 and 1.5 they stand at 21 to 23, and in low sun the strip at 22 beside a collar of 64.
- **A pane seen along the wall follows `specularFactor` alone.** At 1 km the cab's pane at the west corner measured L\* 58 at a factor of 1, 35 at 0.3 and 21 at 0.08. The colour is 25 there, so the strength seen squarely stays 2.0.
- **A deep recess mirrors the sky as an open wall does.** The app draws no shadow on a model and no reflection of what is beside it.
- **Undersides are dark in the app, not bright.** Seen from 60 m at noon, a balcony ceiling of `#5E564B` measured L\* 10 and one of `#CEC6B8` 35. In low sun the pale one reaches 45 from there.
- **Joints at 300 m** drop at most 1.8 L\* against the wall on both sides, at 0.88 of its colour and 0.04 m wide.

### Still open

- **A dash of 22 pixels on the west wall,** 0.4 m under its top, seen from bearing 230 at 1 km and 15 degrees wide: 11 L\* over the wall at noon, 6 at night. Its height is that of the main roof's outer part.
- **How deep the balconies are** and what stands on them: 2.0 m, empty.
- **The red lamps:** how many, where, and whether they flash.
- **Upright joints in the fascia and in the base's metal walls** show in the close photos of March 2006 and are not built.

## Old control tower

Built by `scripts/scenery/kiad/old_tower.py` from its [brief](briefs/kiad-old-tower.md): 9,464 triangles, 2.0 MB, 11 materials, 5 images. The podium, the south wing and the lounge docks are part of it. The script is split by part: sizes, paints and lights are in `old_tower_numbers.py`, how faces are laid and painted in `old_tower_faces.py`, then `old_tower_shaft.py`, `old_tower_docks.py`, `old_tower_sheet.py` and `old_tower_checks.py`. The build with its measures takes about 10 s on a builder.

### Measuring the real tower

- **The outline fits the solved photo of 22 February 2020.** Nine corners of galleries and cab roof lie within 2.4 pixels, and the hat's three corners, which took no part in solving the camera, within 1.0.
- **A camera solved on far and high points alone is wrong near the ground.** The south photo's camera met tower and terminal within 1.4 pixels and still put the docks 0.6 m too low and the west block's end 1.3 m too far west. With ten points of the scan on the near blocks added it fits everything within 2.6, but for one point at 5.5. Always put a few low, near points among those a camera is solved on.
- **Lay the photo out flat on a wall's plane before reading sizes off it.** The docks' openings, jambs, joints and panels could then be read in metres.
- **The shadow tells how deep a window lies.** The east block's posts are sunlit almost to their heads under a ledge 1.35 m deep, so the glass stands flush with the fascia. Two photos from different sides put its corner there as well.
- **Cut a profile of the scan along and across every joint between two parts before building.** A table of parts does not tell what lies between them, such as the raised roof between hat and wing.

### Building it

- **One woven shape from the podium's foot to the top of the ball.** Each level is eight lines, four sides and four corners. Lines of equal length give one face a pane, others are joined with `Solid.strip`.
- **A parapet that changes its height hides its low top behind the high part.** Let the low stretch turn the corner by the depth of the parapet; the points at the roof's edge then fall together and nothing is hidden.
- **A flat face whose corner lies on a straight edge falls apart in the triangulation.** Standing that level 2 mm out closed it.
- **Two shapes that run into each other must not share a plane in the overlap,** not even for 5 cm: the raised roof's notch, the docks' north wall and the west end of the east block's wall each stand 3 to 4 cm aside.
- **A step where a wall changes its section needs the inner section's foot as a point of the outer one,** or the underside gets a face without area.
- **Upright joints on concrete:** the tile is turned a quarter and stretched, and the horizontal place is added to the height, so that a level top is not smeared.
- **The shaft reads the sheet's light through a second set of texture coordinates,** as the KAPC hangars do, since its concrete tile wraps.
- **Two proofs guard the measures.** `--break swap` changes the galleries over and fails check 4 (with 13 and 14), `--break straight` makes the shaft straight and fails check 3.

### Seen in the app

- **The ground at the axis** is level with the apron: 54.88 m over the ellipsoid with terrain flattening on, 55.03 m with it off. With it off the ground falls 0.3 m to the docks and 0.7 m to the wing's end, and the skirt covers both.
- **Colours,** medians, noon in late December unless the row says otherwise:

  | Surface | Measured | Range in the brief |
  |---|---|---|
  | Shaft, south side | L\* 69 to 70, C\* 2 to 3 | 56 to 74, under 8 |
  | Galleries' walls, south side | L\* 30 to 34, C\* 2 to 3 | 28 to 45, under 6 |
  | Panes of the bands, under those walls | 21 to 24 darker; 18 to 20 in low sun | at least 12 darker |
  | West block's walls, south side | L\* 38 to 41 | 28 to 45 |
  | West window, east block's south glass, from the cab | L\* 10 to 11, C\* 5 to 7; lit at night L\* 44 to 48 | 8 to 17, at most 7; 40 to 50 |
  | Cab glass | L\* 9, C\* 6; 8 in low sun; 2 at night | 8 to 18, at most 7; 2 to 12 at night |
  | Cab glass under the cab's fascia | 32 darker; 24 in low sun | at least 12 darker |
  | Ball | L\* 72 to 77 as a whole, 79 to 81 where the sun meets it | 65 to 80 |
  | Highest level top | L\* 71 | under 80 |
  | Plant's sunlit fronts against the roof beside them, from the cab | 11 to 12 darker; 17 in low sun | 10 to 20 darker |
  | Awnings' fronts against the wall, from the cab | 16 to 17 lighter; 16 in low sun | at least 8 lighter |
  | Lit dock openings at night | L\* 34, C\* 10, beside the west window's 45 | 30 to 42, at most 13, darker than that window |
  | Shaft at night | L\* 35 to 38, C\* 10 to 11, beside OSM panes of 50 | pale green, darker than the terminal's glass |
  | Ball at night | L\* 42 | under 60 |
  | Red lamps at night, 1 km | L\* 48, C\* 68 | red |

- **The reflection, not the paint, sets how dark a small pane is.** `band_glass` at strength 2 stood at L\* 17 to 20, only 12 to 14 under the wall and 6 in low sun. At 0.5 it stands at 8 to 12 with the same paint.
- **Large panes near black in a photo want the weak reflection too.** At 5.5 the west window and the east block's glass stood at L\* 35 to 37, pale blue on walls of 40; a low sun brought the window to 48 and the glass to 65. They now use `band_glass`.
- **A weak reflection lets the paint's tint out.** With the paint of tinted glass, `#1A2A2E` to `#22363B`, the same two windows went from C\* 7 to 10 and looked teal. In the bands' colours they stand at 5 to 7.
- **Dark leaning glass can turn lighter than the wall over it.** At a reflection of 5.5 the cab's panes were 12 L\* under the fascia at noon and 4 over it in low sun. As `band_glass` they stay dark in both, and the `dark_gap` posts between them now show as thin lighter lines.
- **A dim warm light turns to brown paint.** The lit dock openings at neutral 0.10 stood at L\* 20 and read as brown boards. At 0.22 they read as light, with hardly more chroma.
- **A low winter sun lights upright faces more than roofs.** The plant's fronts were only 7 L\* darker than the roof at noon while its tops were 14 darker, so judge a box on a roof by the side one sees.
- **One material can hold day glass and lit glass.** The panes that moved to `band_glass` kept their light at night, L\* 44 to 48 beside OSM panes of 38 to 54, once that material read the sheet's light as well.
- **The 0.3 m between the floodlights and the shaft shows nothing.** From the cab at 15 degrees no pale dot stands in the boxes, by day, in low sun or at night, nor at 4 degrees by day, though the hat's top runs on behind them.
- **Slanted glass can flash white.** Straight from above at noon the short sides of the wing's teeth mirror the low winter sun at L\* 100. From the cab and from 30 m up they do not.
- **View 4 of the brief cannot be taken in the app beside the OSM terminal:** its eye, u 45 and v 60, stands inside that building. From u 45, v -52 the undersides show as well.

### The joint with the main terminal

- **The wing ends at v 44.35,** the terminal's middle 1 mm north of it and its corridor at 44.4. The raised strips are at 8.8 (|u| 5.5 to 9.55), the gutters at 7.92 (|u| 4.5 to 5.5), the side roofs at 7.72, 3 cm under the podium's 7.75 so that the two do not flicker.
- **The glass roof** stands at 8.94 at v 44.35 and climbs to 9.2 at v 44.7, in the terminal: 8.975 at 44.4.
- **Seen from 40 m** by day, in low sun and at night there is no gap, no flicker and no step in colour, with terrain flattening on and off. The first joint, 0.10 m wide, did show: see [the terminal](#main-terminal).

### Looked at and left

- **Pale dashes along the edge of the cab's roof,** 3 to 5 pixels long and 7 L\* over the fascia, seen from 10 m up at 1 km and 15 degrees wide. They move when the camera moves 1 m. Their height is that of the flat eave behind the lip. From the cab the eave is one steady line.
- **The undersides' green at night** is stronger than the shaft's, C\* 12 at L\* 12, since the tone curve takes the lowest channel off so dark a light. It is not in sight from the cab, and the photo of 1 November 2024 shows them green.
- **The white flash of the glass teeth** from straight above, as under "Seen in the app".

### Still open

- **The fourth red lamp:** the photo of 1 November 2024 shows three lit.
- **The north and west faces** of podium and docks from close by: built as the south and east ones, without openings.

## Main terminal

Built by `scripts/scenery/kiad/main_terminal.py` from its [brief](briefs/kiad-main-terminal.md): 81,340 triangles, 4.8 MB, 12 materials, 5 images. The two road decks, the airside corridor and the block at the east end are part of it. The script is split by part, as `terminal_*.py`: sizes, shapes, pictures, roof, columns, glass, base, checks and stills. The build with its measures takes about 45 s on a builder.

### Measuring the real terminal

- **The photo straight from the south has two cameras.** The first solution counted the northern fins one bay too far west, and showed it only on the southern columns, half a bay off. The brief has one for roof and tower, which lies 0.6 m too low near the ground, and one solved with ten near points as well, for corridor, terraces and base.
- **Check a solved camera on points it was not given, at another distance.** Equal bays let a whole row slip by one without a large error.
- **The kerb photo of 2023 has no good camera.** The best one misses eleven points by 27 pixels, good enough to compare shapes but not sizes.
- **Count a scan's holes over all the slots to get their width.** The slots are 2.0 m wide with a square outer end. Built 1.2 m wide and round, they showed no sky beside the 1.0 m fins.
- **A slot's outer end stands square to the shell.** At v 116.7 below, against 115.65 on top, that wall lay nearly level and showed from the kerb as a pale ledge. At 116.0 there is sky up to the rim, as in the photo of 2023.
- **The corridor's roof runs further in than the wing is wide:** from |u| 11.0 as far as v 48 and from 11.5 beyond, in both scans, while the wing south of it is 13.4 wide.

### Building it

- **Fit top, underside and curb each as a line of its own that begins and ends on a corner,** with a cost on the change of bend. Points that lie too far off pull harder, round by round, until all are inside their tolerance. One closed loop through both lips rounds the tips and cannot give a flat cap.
- **Take the underside's middle from the finished top, not from the table,** or the two lines wander against each other.
- **Check that the lips bend one way by adding up the turns that go back,** not by eye.
- **Give the lowest line a row of its own.** The roof is so flat there that the lowest corner of the mesh stood 0.8 m beside the true low point.
- **A slot has rows of its own on each face of the shell,** the same number on both, so that its walls lean and still close without a loose corner.
- **Let the shell run on into the column at a slot's inner end.** The southern columns taper to their back edge there, so a slot as wide as the column left a hole behind it.
- **Fill the end faces and the curb's inner side by triangulation, with every row's point on the outline.** Joining the two lines pair by pair folds over at the tips.
- **Several sections, one shape.** Terraces, corridor and middle are sections carried along u with the same roads, and a wall closes each step between two of them. Each needs the others' corners on the lines they share, those under the ground too: one left out opened 16 edges.
- **A hard line in vertex colour needs a row of the mesh and one factor for each face,** not one for each corner. The base's dark foot under h 1.6 is made so.
- **The hall's floor sinks 0.4 m behind the glass,** and the kerbs rise 5 cm at the parapets. Level faces there would show through as dashes.
- **A normal map only where something stands out.** Without one, roof, lips and hall glass need no tangents in the file, which took it from 6.6 to 4.6 MB.
- **A thirteenth material can often be a tint.** The canopies are the shell's paint darkened by vertex colour, lit from the sheet, which left room for the glass of the ends.
- **Two proofs guard the measures.** `--break low` moves the lowest line and fails checks 3 and 4, `--break slot` closes a slot in each row and fails check 8.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Concrete tile, colour and relief | `column_concrete`, `column_lit`, `deck_concrete`, `wall_concrete` | 6.8 m with a level joint every 3.4 m; on decks the joints run across the road, on the airside base they stand upright |
| Sheet, colour and light | `roof_white` (colour only), `shell_paint`, `hall_glass`, `end_glass`, `low_glass` | Lit and dark corridor panes, skylights, the glass teeth, twelve hall panes, eight door panes, the shell's joints and its light by place |
| Sheet, relief | `low_glass` | Bars of the corridor, skylights and teeth |

- **The wall under the departures deck is `shell_paint` darkened to the concrete's colour by vertex colour.** It gives light, and the concrete tile has none.
- **The hall's panes lie on the sheet by their height over the apron,** not from sill to head, so that north, south and both ends grow darker toward the floor at the same heights.

### Seen in the app

- **The ground at the origin** is at 54.88 m over the ellipsoid with terrain flattening on, 55.03 m with it off. With it off the corners of the plan stand between 49.5 and 55.3 m, the south-west one lowest. A skirt of 5 m, from the 4.4 m the lidar gives, ended 0.6 m over the ground there, so it goes down 6.5 m. Read the app's own ground at every corner before setting a skirt.
- **Colours,** medians, noon in late December unless the row says otherwise:

  | Surface | Measured | Range in the brief |
  |---|---|---|
  | Roof | L\* 77, C\* 1; 70 in low sun; 82 in June | 66 to 80, under 4 |
  | North lip, inner side, facing the sun | L\* 81 to 82 | 62 to 78 |
  | South lip | L\* 68 to 75 | 62 to 78 |
  | Columns, south side | L\* 56 to 57, C\* 3 | 55 to 70, under 8 |
  | Bays, south side | L\* 25 to 27; 33 in low sun | 8 to 32 |
  | Glass of the ends and doors | L\* 7 to 11, C\* 7 to 8; 15 to 23 in low sun | 8 to 32 |
  | Strips of terminal and wing at the joint | L\* 66.9 and 66.8 | no step |
  | Bays at night, 300 m | L\* 56, beside OSM panes of 60 | at most 3 over them |
  | North lip and columns' sides at night | L\* 46 to 47, and 34, beside panes of 60 | lip at least 8 under the panes |
  | Corridor glass at night | L\* 42 | under the hall's |

- **Upright glass flashes where leaning glass does not.** The hall's bays lean out and mirror the ground, so a reflection of 5.5 suits them. The same glass in the upright ends turned white in a low sun (L\* 99.7 over most of the wall), and the door fronts stood pale at noon. At roughness 0.60 and strength 1 both are dark in either light.
- **That cure takes the bars with it.** At noon the ends stand at L\* 7 to 10 and their `frame_dark` bars at 8, so the grid shows in low sun and at night but hardly by day. A strength between 1 and 5.5, or paler bars, is the next thing to try.
- **A white roof's lightness follows the season.** The same roof measured L\* 79 in December and 85 in June. A `prepare` script that sets `viewer.clock.currentTime` shows the summer in winter.
- **A gap between two models shows the sunlit wall inside it.** 0.10 m between wing and terminal drew a pale line across every roof from 40 m by day, and a dark one at night. At 1 mm it is gone but for faint single pixels at five times enlargement.
- **Glass that goes on from one model to the next needs the same bars.** The teeth had dark bars every 1.17 m beside the wing's pale ones every 1.5 m, and the joint showed by that alone.
- **A face under a pixel wide breaks into dashes unless it is as light as what lies beside it.** The curbs' upright inner sides did so from the cab at 15 degrees. Bent normals, most of the way toward the roof's own, cured it without moving a corner.
- **The end faces do not read as a black rim at night.** Unlit, they stand at L\* 28 between the lit soffit and a sky of 17, so they were left without light.
- **A dark foot that stops at a corner looks like a mistake.** The east block now has the one of the terraces' ends beside it.

### Looked at and left

- **Pale dots beside the heads of the southern columns,** from the cab at 15 degrees: daylight through the slots, as built.
- **The glass teeth flash white from straight above** at noon in winter, on the wing and on the terminal alike.
- **The bars of the hall** are 0.6 of a pixel wide from the cab at 15 degrees and look uneven there at night. They do not vanish.

### Still open

- **The glass of the ends by day,** as above.
- **The north lip's inner side** is a little too light at noon, and roof and lips pass L\* 80 in June, as the OSM roofs do (83).
- **The night light on the south side** is chosen: no photo shows it.
