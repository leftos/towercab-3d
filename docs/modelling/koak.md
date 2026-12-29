# KOAK: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/koak.md), the sizes in the briefs for [tower and enclosure](briefs/koak-tower-and-run-up-enclosure.md) for the [hangar](briefs/koak-maintenance-hangar.md), for [Terminal 1](briefs/koak-terminal-1.md) and for the [North Field](briefs/koak-north-field.md); what holds for every model is in [the guide](README.md).

Tower, enclosure, maintenance hangar, Terminal 1, the two North Field hangars and the Aviation Museum with its Solent are complete and installed, and have been seen in the app. Tower and enclosure have the corrections their first look asked for: the camera's height, no hidden level faces, a dark floor under the enclosure's north-east cap, single lamps in a paler red.

## Control tower

Built by `scripts/scenery/koak/tower.py`.

### Measuring the real tower

- **Measure the finished GLB against the lidar itself, not only against numbers read from it.** The distance from each return to the nearest face, part by part, checks place, turn and size in one step. Half the returns on the shaft lie within 0.02 m of the model, and on collar, sloped roof, cab roof and shelters within 0.04 m.
- **The photo of October 2021 makes the shaft look 0.9 m too narrow.** At both sides the last face is three pixels wide and as pale as the sky, so an edge finder takes the next corner for the outline. The upright corners between two faces are the better test. The two strong ones on the sunlit side lie within 0.1 m of the model on the collar and 0.4 m to its left on the shaft; the one on the shaft's right lies 0.2 m to the right.
- **OSM lies 1.0 to 1.7 m north-west of the lidar, all five outlines alike.** The model stays where the lidar has it.
- **In the aerial of March 2026 the tower's roof lies about 23 m north-east of its foot.** Judge the plan by the shelters and the curved wall, which are low.
- **Take a curve's points from a line fitted to all the returns, not one by one.** The first table for the curved wall was up to 0.6 m off and gave it a wave. The middle of the returns every 1.5 m, smoothed, gave the present one: half the samples lie within 0.03 m of the model, all within 0.11 m.
- **Print a curve's turn at every step.** A wave of a few centimetres hides in a still, but the turn changes its sign. It also showed an end that curled by 0.7 m: a point asked for past the last sample gets the last sample's value.
- **Look for the end of a thing in a search without a limit.** The curved wall first ended at u -62 and 62, where its table stopped, and then at u 70, where the probe stopped looking. Drawn whole, the returns show a corner at u -69.5, v -23.5 and one at u 73.1, v -23.9. Straight walls run back from both to the road wall at v -41.8; they are not modelled.
- **Read gaps from the returns themselves, row by row, not from counts in bins of 1 m.** The bins put the start of the last two rows of roof panels at u -2 and -1; the returns lie at -2.9 and -1.25. They also show a gap 0.6 m wide at u 2 that the bins hid. Half the returns on the panels now lie within 0.04 m of the model.

### Building it

- **One loop function makes the whole tower.** `stack` joins loops with the same number of points, which may turn inward and down again. Shaft, flare, collar, walkway, cab and roof deck are one list of heights and half widths, and a block with a parapet is the same thing with four corners.
- **Two shapes that share a whole edge fail the check for open edges.** The low annex and the stair tower met in one upright edge at the block's wall. Each annex now ends inside the block, 3 and 6 cm behind its face, and the low one 3 cm inside the middle one.
- **The front wall is a table of rectangles.** `FRONT_PARTS` says what is sunk where, how deep and in what material; the first that holds a point wins. `relief` did not fit: this wall's top dips, and its back is not level either.
- **A recess as deep as its wall needs the wall behind it to give way.** The entrance glass is sunk 0.30 m in a wall 0.30 m thick, and the block's own front, 0.20 m back, would have covered it. The front wall is therefore thicker over the block's width, up to its own top, and the block's front lies inside it.
- **Slope the sill of a window below the controller.** He looks through the undrawn collar at the inside of its windows, and a level sill would float below him as a pale slip. Risen by 0.13 m over 0.10 m of depth, it turns its back to him from both eye heights.
- **Cut the foot of a leaning bar on the slant.** The bar from the glass head to the ceiling showed its cut end as a pale line across the bar. Pushed into the first bar instead, its sides lay 5 mm from the other's and the flicker check failed. A foot that ends 5 cm lower on the controller's side hides the cut.
- **The cab's glass is cut out of the finished file, not built apart.** `set_panes_apart` in `common/cab_glass.py` moves the panes' part of the mesh to a node named `cab_glass` and lays a second node, `cab_glass_clear`, over the same corners. Only the file's lists change, so its block of numbers and images is byte for byte the one from before. Every other measure is taken without the clear panes, or each pane would count twice.
- **A whip's foot at 71.7 m lies inside the rim on every bearing.** At 5.5 m from the axis the place is 5.32 to 5.50 m out as the sides count it, and the rim is a leaning wedge there: higher up a foot near a corner comes out of its inner face, lower down one near a side's middle comes out of the fascia.

### Seen in the app

- **Measure the drawn ground with terrain flattening on and off before setting the eye.** At the tower the app draws it at 2.01 m with flattening and 4.13 m without, against 2.85 m in the lidar. `height` counts from the field elevation in both cases, so it alone gives two eyes 2.12 m apart. The first height, 67.9, put one of them a metre under the sill; 69.0 keeps both in the glass, measured in the app at 69.74 m with flattening and 67.62 m without.

  The manifest's `heightAboveGround` is 68.5, the height ruled for the cab; it holds the eye there in both once the ground is known.
- **With flattening off the parapet shows.** It crosses the view as a dark band about 12.5 degrees below the horizon. This is accepted.
- **The ground meets both models.** With flattening on it lies within 0.02 m at every point measured, and with it off nothing floats. The console is clean.
- **A level face hidden close behind a wall shows through it.** Seen almost edge-on from 300 m or more, the roof's edge and the parapet's step behind the front wall drew a thin line and dashes across it, and the cab's ceiling did so on the fascia from 1.6 m behind.
- **Let a deck begin 0.6 m behind the outer face, and slope what is wide.** A parapet's inner face leans to make the room. A deck that falls to a valley and a ceiling that rises to a point turn their near half away from a viewer at their own height.
- **Search the whole file for such faces, not only the parts you know.** `hidden_levels` in `scripts/scenery/common/measure.py` sends level rays out from every level face and fails the build on a new kind. It also found the tops of annexes and canopy, which ran 0.2 to 0.6 m on inside a wall. They now end 3 to 6 cm inside.
- **Slope a hidden face more steeply than the camera looks down on it.** One that falls away less steeply still draws a line, so set the slope from the highest view that matters. The likely cause of the lines left on the base building (see "Still open") is the deck's front edge at 10.12 m, which falls only 1.2 degrees while the camera there looks down at 2.9.
- **The second look passed the cab's fascia** at 300 m and 1 km, without lines.
- **What stays is named in `LEVELS_LEFT`:** the walkway behind its parapet, the cab's roof deck behind the fascia, a plant box behind the yard's wall, and the heads of the recesses seen from behind the free-standing ends of the front wall. The brief sets their places. If a line stays in the app, look at these first.
- **Four single lamps look like two from the October 2021 photo's place.** Front and back lamp stand almost in line there, one a little over the other. In pairs they make two clusters of four. `--lamp-pairs` builds that version for a comparison only.
- **The paler red is a little over the look guide's limit of L\* 45 by day.** The lamps measure L\* 41 to 45 in high sun and 47.7 in low sun. This is accepted.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Concrete tile, colour and relief | `shaft_panel` alone | One panel with its level and its upright joint. Plain walls lie on one spot in its middle |
| Trim sheet, colour and relief | `solar_panel` | One row of panels with the pale grid |
| Trim sheet, colour and light | `base_glass`, `cab_glass` | Each kind of glass drawn once at its own size, with its bars; the cab's ramp |
| Trim sheet, colour only | `body_panel`, `pale_trim`, `dark_gap` | Plain strips; `dark_gap` has two, for bars and for whips |
| None | `matt_top`, `entry_red`, `obstruction_light` | One colour each |

- **Give no relief to bars drawn on smooth glass.** With 1 cm of it in the normal map, the edges of the entrance's bars caught the sun as broken white dashes. Flat bars read just as well and do not glint, and the glass then needs no tangents.
- **Stretch the lowest course where a tile would put a joint nobody has seen.** Counted down from 10.0 m, the shaft's next joint falls at 1.45 m, and the front wall's at the ground. Both lowest courses are stretched until they reach the skirt's foot without one.
- **Count two halves of a wall apart, each from its own joint.** `panel_across` interpolates between the brief's joints, 4.20 to 4.30 m apart, so each drawn joint lies on its recess. A step of 4.26 m would have drifted 0.1 m by the last one.
- **Let a grid run on into the gutters of its strip.** A shelter's top is cut at every row of panels. With the pattern carried on past the strip's edges, a cut shows no wider line than the one drawn inside a row.
- **Bring rows to whole panes.** The entrance's two glasses are 4.0 and 4.4 m high and the brief's rows 0.6 m. Seven rows in each, 0.571 and 0.629 m, leave no cut pane.
- **Break a check on purpose before trusting it.** With a joint put on the shaft's corners and one at 1.45 m, two new checks still passed: one looked 1 cm too far from the corner, the other began 5 cm too high.

### Still open

- **Faint level lines on the base building (TC3D-595).** Zoomed in from 1 km, at a 15 degree field of view, they stand 6 to 9 L\* off the wall. The likely cause is under "Seen in the app".
- **The ceiling's edge lies 9 degrees over the horizon for the higher eye.** At the default pitch, 10 degrees down, it stays out of a wide window. In a window nearer to square, or with the view level, it shows: in one of 1200 by 1000 the ceiling takes 10 percent of the picture's height. This is accepted.
- **The entrance glass is one tone.** The look guide lets the panes of a large glass wall differ by up to 3 L*; these do not.
- **The annexes, the block's ends and the back of the front wall are blank,** as the brief has them. In still 7 they are the plainest part of the model.

## Ground run-up enclosure

Built by `scripts/scenery/koak/run_up_enclosure.py`.

### Measuring the real enclosure

- **The deflector is one curve, and the side parts simply end on it.** In the lidar their front reaches 5.65 m at u -37.9. The -38.2 in the table is the back of the top edge. A curve drawn through -38.2 would give the sides a lip that bends backward.
- **The cap is cut square across the angled wall.** The end's middle lies at u -28.5 in the lidar, so its outer corner lies further back than its inner one.
- **The photo of August 2022 fits best with the model moved 1.8 m left and 0.9 m down,** within the 1.7 m or so its camera is good for. The lidar shows no such shift: half the returns on cap and deflector lie within 0.1 m of the model.
- **Plot a frame flat on its own face.** Returns within 0.4 m of the legs' face, drawn by place along the wall and height, show every bar as a line. In that drawing the cross braces are no X between two rails: in each tier two bars meet on the middle leg, at its upper and its lower rail in turn. It also showed eleven legs at each angled wall where ten had been guessed, and braces there and at the rear bays.
- **Find a row's first place by trying them all.** Score every start from 0 to one step by how many returns lie on the row. Both angled walls gave 1.61 m from the bend, on their own.
- **The photo of March 2019 can be solved from five corners of the outline.** It gives a camera 453 m off on bearing 106.1, with an error of 1 px: view `12_photo` in the script.
- **From outside, the photo shows thin dark level lines on the straight wall,** at about 4.9, 7.4, 9.1 and 11.4 m, near the slots, and a strong dark dashed one right under the cap. The model has the lower three as flush dark cells, and the band as the cap's own dark underside, which slants up to a lip at 12.6 m.
- **Compare a band's thickness by averaging along it.** The mean brightness of photo and still, step by step across the cap's edge, shows how thick the dark band is: under the level cap about 0.6 m in the photo and 0.9 m in the model.

### Building it

- **A section carried along a line makes walls and caps alike.** `carry` mitres the bends and cuts the ends square, and each point of the section has its own height, so the fall to the open end is only another number.
- **Put the cuts where a falling edge crosses the levels.** The wall's top falls through the ends of the slots. With an upright cut at every place where it meets a slot's edge, each cell is whole, cut from corner to corner, or gone, and no special case is left.
- **Turn each face of a bar away from the middle of the bar.** `chain` does, so one function builds legs, braces and boxes on both sides of a mirrored model without a flipped face.
- **Two bars that meet on a third need a different depth and a different length.** At one depth their faces lie in one plane, and at one length their hidden ends do: 181 pairs in the flicker check. They now differ by 2.5 cm in both.
- **Give each face of a wall its own rows, and join them with strips.** `Walls` cuts the U into lengths; the inner face has rows for the slots, the outer one for the lines. Where a line of many points meets one of few, `Solid.strip` fills the gap, so panels change their tone from 2.5 m up without a cut through slots and skirt.
- **Cut the top of an upright by a plane, not by a level.** The cap's underside slants outward and falls along the wall. Cut parallel to it, all four corners of each upright end 2 mm inside the cap, and none stands more than 3 mm proud of the lip.
- **Under the cap the top braces lie between the uprights.** On the legs' outer face, as the lower ones do, they would stand 7 cm out past the lip.
- **Let the wall stop 3 cm short of the cap's end.** Flush, the two end faces lie in one plane and the flicker check fails.
- **Draw a shallow slot as a flush dark cell.** The slots were recesses 0.15 m deep in a wall 0.25 m thick, and their level sills and heads came through its outer face as dashes between the legs. From the taxiway the depth was under three pixels, and flush cells look the same.
- **A dark cell needs the points of the sheets above and below it.** The sheets are cut where their tone changes. A cell without those cuts leaves open edges along the slot.
- **Give both sides of a carried section the same rows.** Its ends are filled between the two halves of the loop. The floor under the cap first had rows on its front only, and each end got a face without area.
- **The satellite picture shows the cap beside the wall it stands on.** On the north-east side it lay on the ground as a white strip. The dark floor covers it as far as w 1.8, under the cap. It slopes outward, so that a viewer in the pen never meets a level face behind the wall.

### Seen in the app

- **The slots have no dashes and are as dark as before:** L\* 14.6 at noon and 16.5 in low sun, on walls at L\* 52 and 59.
- **The floor under the north-east cap reads as a dark gap,** at L\* 9 to 12.

### Images

- **One material reads one pair of images, so the images decide which faces share it.** The corrugation lies on the sheet and the panels on a tile that wraps, so the deflector uses `zinc_cap`, on a strip with the wall's own colour. A material `zinc_panel` on the sheet would have been a fifth one.
- **A lean at uneven heights does not fit a tile that wraps.** The upper 0.3 m of each sheet between slots leans out in the normals of its corners instead, and shades as a normal map would.
- **Put a joint on every leg by counting in panels, not metres.** `Panels` gives a point's distance from its wall's first leg in steps of that wall, so one tile fits steps of 1.830 to 1.834 m.
- **A strip with two waves to spare takes rows of any length.** Each row of the deflector starts within the strip's first wave, so the corrugation runs on across rows without a cut at every wave.
- **Shades above 1 are lost in the file.** The tile is painted 1/0.965 lighter and the panels' tones run from 0.93 to 1, so their middle is the brief's colour.

### Stills

- **Draw an outline seen from the air under the overcast sky.** Blender's clear sky is black below the horizon, so a black model on it leaves no outline.
- **A plan 130 m wide cuts off both open corners,** since the pen stands at 40 degrees to north. It needs 150 m.

### Still open

- **The rails stand 0.1 m farther out than in the lidar.** The brief puts them on the outer face of the legs; the returns lie level with the middle of the legs.
- **On the part that falls to the open end, the dark underside looks too deep in `12_photo`.** That camera looks up under it and sees its whole width, 2.3 m; the photo shows a dashed band of about 1.3 m there. The brief's shape is built.

## Oakland Maintenance Center hangar

Built by `scripts/scenery/koak/maintenance_hangar.py`.

### Measuring the real hangar

- **The model fits the lidar.** Half the returns lie within 0.02 m of the wings' roofs, 0.03 m of the middle roof, 0.01 m of core deck, office and annex roofs, 0.03 m of the north-east doors and 0.04 m of the top chords. The south-west doors have no returns: they mirror the others.
- **The upper part of the gables does not.** Its returns lie about 0.28 m outside the wall as built. The numbers are in the [dossier](dossiers/koak.md); the difference is accepted.
- **Take a wall's returns apart by height before trusting one median.** All gables together missed by 0.09 m, which looked like noise. Split at the dark line, the lower wall fitted within 0.07 m on three of four gables, and the upper one missed by the same 0.28 to 0.31 m on all four.
- **A corner in a photo may be the edge nearest to the camera.** The office's recess missed its check points by 10.6 and 7.6 pixels when its back wall was projected. With the front edge of the roof, at v -89.05, the misses are 3.1 and 0.7: the photo looks up, and the front edge covers the one behind.
- **The truss shows over the office in still 05, but not in its photo.** The likely cause is that one solved camera, since the truss fits the photo of the eastern corner.

### Building it

- **Give a repeated relief a count that halves evenly with its image, and begin each repeat at mid-height.** The corrugation has sixteen ribs in 512 pixels. Shrunk for a far view until a rib is two pixels wide, it averages to flat, and the gables show no false stripes from the cab in low sun.

  Twelve ribs do not halve evenly: at 16 pixels they turn into four waves 0.9 m apart, which stood up to 10 L\* from trough to crest from the cab.
- **Let whatever ends inside another shape go on down below the ground.** The core's level foot stood at 5.0 m, from 7 m behind the gable on. From an eye at that height it drew a hairline 600 pixels long through the wall. `hidden_levels` only looks 0.6 m behind a wall and passed it. Core, middle roof, plant and hoods now end 4 to 5 m under the ground, 2.5 cm or more apart.
- **Make a rail's uprights 2 cm thicker than the rail on every side.** With both 8 cm thick, or 1 cm apart, sides and tops of rail and upright lay almost in one plane, and the flicker check found every joint. A rail then ends 2 mm inside its upright.
- **Stand a thin level bar on its edge when it runs through boxes.** The lamps' bars had level faces hidden in every box. Turned by 45 degrees they have none, and one bar serves all four boxes.
- **Cut the hidden foot of an upright parallel to what it stands in.** At the foot of a flight that is the flight's own slope; on a landing a fall of a third is enough.
- **End a top chord under the ridge, not beyond it.** Past the ridge its top falls almost as the roof does, and the two lie within 2 cm of each other over about half a metre.
- **Cut a strut's foot by the surface it really stands in.** The first plane's core struts stand in the leaning inner side of the north parapet, not on the deck. A foot cut by the deck left a level face 0.39 m behind the north wall.
- **A check's ray can hit a neighbour.** The shed at the south-western gable stands before the skirt band at u -40; that ray runs at u -60.
- **What stays is named in `LEVELS_LEFT`:** the ends of ties inside chords, in the same paint, and the roofs under the plant and ducts that stand on them. Those roofs run on outside the boxes, so nothing of another colour can come through.

### Seen in the app

- **The ground meets the model.** With flattening on it lies within 0.03 m of the origin at every point measured. With it off the northern corner is 0.55 m lower than the origin and the southern one 0.72 m; the skirt covers both, so the height stays 0.
- **The paints come out as worked out in the brief.** In sun: gables L\* 70, piers 69, doors 65, roofs 60 to 65, skirt 50 with C\* 7, canopy C\* 18. The gables are 7 L\* over the lightest OSM wall that faces the same way.
- **The skirt is the bluest thing at night,** C\* 6 where the brief expected under 3. The tone curve strengthens a dark tint. Walls and roofs are at L\* 13 to 16 with night darkening on, and 31 to 36 with it off.
- **The trusses keep their tone.** Moved by 0.5 and 1 m, the truss field changes by less than 0.1 L\* at 300 m and at 1 km. No bar breaks up at 300 m. Enlarged three times, single pale pixels show along the shaded sides of the chords, and on thin struts at 1 km.
- **Trusses in line with the viewer read as one bar.** Straight from the apron the planes stand behind one another; the tangle of bars shows from the cab, which looks at them on the slant.
- **Frame time did not change measurably:** 5.76 ms of graphics time with the model and 5.79 without it, in one view at 300 m on the builder.

### Still open

- **Corrugation makes faint arcs in low sun** from about 100 m, where a rib is about three pixels wide. The rib count does not cure them. They stand 2.4 L\* from trough to crest at the relief's strength of 0.25, and 3.6 at 0.40.
- **A faint line one pixel high shows under the edge of the core's north wall** from 1 km and 40 m up, zoomed to 15 degrees. It lies 6.5 L\* off the wall, in two stretches 4 m long, and is likely the front edge of the deck. The cab does not see it.
- **The doors' upright joints fade unevenly** across the field, so a few of the equal joints show and others do not.
- **The satellite picture shows a pale strip on the ground** along the foot of the north-west gables and the south-west doors, likely the edge of the real roof. No plate covers it, as the brief asks.

## Terminal 1

Built by `scripts/scenery/koak/terminal_1.py`.

### Measuring the real terminal

- **The brief's sizes fit the lidar.** Half the returns lie within 0.03 m of the model on the hall's roof and the strip behind it, 0.02 m on the end vault, 0.04 m on the concourse, the wing's wide part and the north-west roofs, 0.05 m on the neck and the square block, 0.06 m on the main roof and 0.07 m on the wing's narrow part. The main roof waves a little, which the model leaves out.
- **The kerb photo fits within half a pixel.** Three crowns and the canopy's tip miss their check points by 0.2 to 0.4 pixels.
- **When near things miss a photo and far ones fit, suspect the camera, not the sizes.** With the first camera for photograph 4 the valleys fitted within 1.5 pixels, but the main block's eave missed by up to 85. Solved again with strip, domes and eave included, one camera fits them with 3.3 pixels over all and the eave within 10. The price is the valleys at the back, which now miss their check points by 4.5 to 8 pixels. The brief has that camera; judge the eave by it, and the hall by the lidar.
- **Name the corner before solving with it.** The first attempt took an edge of the slit at u 26.1 for the roof's corner and found no camera that fitted. Enlarged five times, the true corner is the one farthest to the left.
- **Draw the returns as a height map before building the small parts.** At 0.25 m a point, coloured by height, one look showed what the tables had missed: the hollow on the wing, the gables' raised edges, the bridge's rim and duct. Cross-sections of 0.2 m then gave the numbers.
- **Measure every roof on the aerial photos against one known white roof, part by part and in every year.** The end vault was taken for concrete because it is curved; it is as white as the wing.
- **A film from a passing car shows what the solved photo cannot.** At 34 s the traveller's film shows every rafter running on to a concrete column, and no round post between.

Where the sources differed plainly from the brief's first numbers, the model follows the source, and brief and dossier have been corrected.

**Where a source still differs, the brief's number is built:**

| Part | Brief | Source |
|---|---|---|
| Walls of the main block | 3.4 m in from the edge | The corner in photograph 4 lies 15 pixels farther right, about 3.8 m in |
| Fascia of the main block | 0.50 m high | About 0.4 m in photograph 4: its top lies 8 pixels lower at the first slit |
| Pipe run on the main roof | v -1.0 to 0.6 | Single pipes from v -2.4 to 0.8, 12.8 to 13.8 m high |
| Wing's narrow part | One slope | A step down of 0.25 m at v 105.5 |
| Plant on the concourse's ridge | Boxes on the roof | Each stands in a sunken well about 5 by 11 m, 1 m deep |

### Building it

- **Give a wall's flush openings to the wall itself.** A `Cell` names two ends on the wall's line, two heights and a paint. `cut_line` cuts the wall there and nowhere else, so glass bands, dark bays and piers need no shape of their own.
- **Let an opening at the ground run on to the foot of the skirt.** Its low height is -99, so ground that is lower shows more opening and no pale strip.
- **Keep the cuts of a slanting wall out of the underside.** Points on a slanting line leave slivers when an outline is filled, as [the guide](README.md) says of rings. `tray` puts a strip 0.3 m high between the cut wall and an uncut underside.
- **Give one side of the eaves one list of cuts.** `Eaves` builds fascia, lip, underside and the slits' sides from `cuts`, so every row has the same points and nothing is left open. The mitre at a corner only shifts the ends of each row.
- **Write a curve as a formula, not as a table of five points.** The eaves' underside, 0.10 d^2.06, meets the brief's five heights within 0.04 m and has no corners at any number of rows.
- **Hold a cut close to a corner on the mitre.** The wing's glass ends 0.3 m from the corner of a wall 0.85 m thick. Its inner points lay beyond the mitre and folded the wall over; `upstand` now stops them there.
- **Close a gable by pairs.** With a raised edge that climbs straight to the ridge, the end wall is the same on both sides at every height, so level strips between the two halves fill it. The roof falls behind it over 0.64 m.
- **Let one function give the height of a curved roof to everything under it.** `Sheet.underside` serves glass wall, back wall, end walls and columns, so each top ends 2 cm inside the sheet all along its curve.
- **Make a wall under a curved ceiling at least 0.6 m thick, or its top falls short.** With a thin wall whose top leaned away inside, the check for hidden level faces found the ceiling behind it.
- **Give the underside of a sheet fewer rows, but keep every row where the roof bends.** Leaving out R 176 and 179.3 made the sheet 2 cm thick in the valleys at the back.
- **Measure a sheet's thickness at right angles.** The valleys slope by 0.8, so 0.15 m of concrete is 0.19 m upright.
- **Give each shape a foot of its own, and count the feet again when shapes are added.** Feet 2.5 cm apart, taken in turn, keep the hidden undersides of neighbours out of one plane. With twelve the bridge met the back wall's foot again; seventeen are enough.
- **Let each part own the stretch of outer wall it rises from.** Wing, upper block and upstands share walls. Cut in plan, with 1 cm of overlap, no two faces lie in one plane.
- **A hollow hall fools the check for hidden faces.** A roof that ends 3 cm inside a thin wall is reported, since the ray leaves on the hall's side and then meets nothing for 40 m. Those kinds stand in `LEVELS_LEFT` with that reason.
- **Slant what ends hidden in a box.** The heads of the corridors' posts and the foot of the roof's raised edge are cut on the slant, so they are no level faces.
- **Break a check in a way that cannot be made good by chance.** Without its posts the canopy still touched the end beam, and the check for floating pieces passed. Domes lifted by 0.2 m do float.
- **Break several things in one run.** `--break` takes a list, and each gate's lines begin with its number, so eight gates were shown to fail in one job.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Sheet, colour | `glass_dark`, `glass_unlit`, `shade_panel`, `steel_pale` | One strip for each kind of glass, eight panes wide with their bars; the sloping panels; pale steel with the fascia's line |
| Sheet, light | `glass_dark` | The same strips at their night levels, bars dark |
| Concrete tile, 8 m | `shell`, `roof_white` | Soft clouds of 0.2 to 1.3 m, in grey; each paint's colour is multiplied in |
| Panel tile | `wall_cream`, `wing_panel` | Two panels with their upright joints and one level joint, in grey |
| Ribs, relief | `canopy_under` | Sixteen ribs of 0.15 m from the road to the hall |
| None | `plant`, `dark_gap`, `awning_blue` | |

- **Lay the images last, by the name of the shape.** `lay` gives every face its place from its paint, its position and its direction, so the functions that build the shapes did not change. Only cells of glass, the window bands and the vaults bring a place of their own.
- **One grey tile can serve walls with different joints.** The tile is two panels wide and has one level joint at its foot. Each wall scales it to its own step, 5.6 m on the concourse and 3.0 on the wing, and its height decides where the level joint falls: at 4.6 m, at 5.4, or below the ground where there is none.
- **Glass that stays dark at night needs a paint of its own.** The light is in an image, and vertex colours do not dim it. `glass_unlit` uses the same colour image without the light. It is the twelfth material, the most a model may have.
- **Measure a place along a line by projection, never by distance.** The bars of the bands first bent like an S, because the lip's corner is 1.25 m from the band's first point but 0 m along it.
- **Name the colour wheel in a gate on hues.** In CIE Lab a signal red lies at 38 degrees and passed a gate meant for reds; on the screen's wheel it lies at 0.

### Seen in the app

- **The ground meets the model.** With flattening on, all nine points lie within 0.07 m of the origin. With it off they lie from 0.19 to 1.66 m over it, the most at the kerb, so columns and walls stand in the ground and nothing floats. The height stays 0.
- **The paints come out as worked out in the brief or a little darker.** In sun: roofs L\* 70 to 77, vaults 56 to 65, `wall_cream` 52 to 60. The vaults' crowns are 11 to 12 L\* under the white roofs, the half-moons at L\* 33, the awning at 41 with C\* 19. In the shade at noon the wing is at L\* 25 with C\* 7.3, the concourse beside it at 30.
- **A white roof that slopes away from the sun cannot match a level one.** Seen from the cab the end vault is L\* 72.0 at full tone against 77.4 on the wing's roof, though both have the same paint, while its sunny side comes to 79.7 seen from above. A tone over 1.0 is cut off in the file.
- **One tone step moves less than expected.** On a level roof in `shell`, 0.87 to 1.0 is 4 L\* in the app. The strip needed 0.94 where 0.87 had been worked out, and the back wall 0.85 for 0.93.
- **The first view of a stills run is in the darker of the two sky colours.** Straight down, the main roof is L\* 69.8 in the first view and 77.5 in the last, and all differences shrink with it. Take the plan first and last, and give both.
- **The sloping panels are 16 L\* over the glass** at 100 m at noon.
- **At night no lit band outshines the windows beside it:** L\* 49 on the wing, 52 on the main block and 56 on the concourse, against 62 on the lit OSM windows of Terminal 2. With night darkening the walls are at L\* 9 to 13, C\* up to 5.1.
- **A pale roof hidden behind a parapet draws dashes through the wall, also from more than 0.6 m behind it.** From 1 km and 40 m up one dash stood on the wing's north-west wall, 16 pixels long and paler than the wall. The roof began 0.85 m behind the wall and 1.8 m under its top.

  The likely cause: the app writes a depth for each pixel from its middle, and at the edge of a face seen almost edge-on that is metres too near. With `msaaSamples` at 1 the specks on the vaults, which look the same, were gone.
- **Turn the first metres of such a roof away from the viewer, and more steeply than he looks down.** The roof now rises from 1.6 m in to the edge by 0.4 m, and no dash is left from the cab, at 300 m or at 1 km. A first try at 4.6 degrees, less the roof's own fall, met the cab's 3.8 degrees almost exactly and drew five dashes where there had been none.
- **`hidden_levels` does not find these,** for it looks 0.6 m behind a wall. Look for them in stills from the cab at 15 degrees and from 1 km at 60.
- **Two skins close together draw specks through a curved roof.** The bent underside, 0.15 m under the vaults' crests, showed as dark dots from 40 m to 1 km. Where the hall is closed it now hangs level, 0.4 m under the valleys, and the dots are gone but for a few near the kerb.
- **An underside that slopes as steeply as the camera looks down is a dark line.** The foot of the raised L, 0.3 m proud of the neck's wall, showed one. It now slants by 42 degrees and reads as a shaded edge.
- **What `LEVELS_LEFT` names was looked at,** from the cab, at 300 m and from 40 m or nearer. The neck's roof under the raised L and the eaves' lip under it draw no line, nor do the roofs under plant, ducts and bridge, the shelf, the low roof beside the end vault, the corridors and the kerb's steel.
- **Moved by 0.5 and 1 m, nothing crawls.** From the cab at 15 degrees the concourse changes by 0.24 and 0.38 L\* on average once the two stills are laid over each other, the vaults by 0.56 and 0.85, and the concourse at 300 m by 0.24 and 0.31.
- **Way/23476550 does not show,** and with the model hidden the picture has only bare ground there.

### Still open

- **A post of the cab stands before the main block and the wing's near end** in the view the brief asks for. That is the tower's own post, at its real place; the stills aimed at hall and concourse show what it hides but for the middle of the main block.
- **A few pale pixels are left at both ends of the slanted bay's rim** and along the main block's eave from the cab at 15 degrees.
- **A dashed line shows where the square block's roof meets the strip,** and an upright one through the bridge, from 40 m in one view from the south. Both faces are seen edge-on there.
- **The app draws the white of the real roofs on the ground along the walls,** most of all before the yard. It lies outside the overhang there, where the look guide allows no plate.
- **The canopy's ribs hardly show,** for the deck lies in shade by day and glows at night.
- **Slight corners in the valleys every 2 m** show from about 10 m over the roof.

### Measured

| Part | Triangles |
|---|---|
| Hall, with strip, domes, awning and the north-west roofs | 29,190 |
| Kerb front with its floor | 5,216 |
| End vault and joining blocks | 940 |
| Main block and its plant | 2,378 |
| Wing | 1,320 |
| Concourse, corridors and masts | 3,766 |
| **Whole model** | **42,810** |

The GLB is 2.02 MB with its five images. Building and measuring take 15 to 25 s on the builder, and all stills together about 4 minutes. The hall is over its share of the budget, 29,000 triangles for 26,000; the whole is under its aim.

## Tower cab

Built by `scripts/scenery/koak/cab_cut.py` and `scripts/scenery/koak/cab.py` after the [brief](briefs/koak-cab.md), in four stages, all done. It is installed as `cab.glb`, with Oakland at version 1.3.0, and the tower has its [second glass](#second-glass).

### What stands, and what the scripts write

- **DN's, cut:** room, chairs, phones, sink, coffee machine, bins, extinguisher, binders, louvres, air grille, computer keyboards, and most of what stands on the desks along the windows.
- **Built anew from his sizes:** sill, ceiling and lamps, the office monitors, the deep radar monitors, the radar and flight data keyboards, the panels of the centre desk, the knob panel on bearing 193, the orange radio, the strip printer, the chairs' posts, the microwave but for its handle and knob. `REBUILT` in `cab.py` names the groups of which nothing of his is used.
- **Fourteen monitors,** each a mesh and a material of one name, from the table `MONITORS`. They share six images.
- **The code any cab needs, its devices among it, lies in `scripts/scenery/common/cab_*.py`;** KOAK's two scripts hold Oakland's tables and rules, and what is built for Oakland alone. [Bringing in another author's tower cab](README.md#bringing-in-another-authors-tower-cab) says which module does what.
- `cab_cut.py` is the only script that opens DN's file, with the reader of `common/cab_source.py`. It writes `cab-cut.npz` to `.tmp/routed/koak-cab`, one row a triangle: corners, texture place, paint, picture number, colour, transparency, group, which thing of the group, `back` (the lesser side of a sheet seen from both) and `whole` (never cut).
- It also writes `cab-photos.npz`: the seven kept pictures, cropped, painted over and at their final size, with the numbers of all the pictures it opened. No name or tag leaves this PC with them.
- **`cab-names.txt` is laid beside them by hand:** the SHA-256 of each name of a person or maker that must not appear, in small letters, one a line. Gate 16 fails without it.
- `cab.py` reads that folder alone and writes `cab.glb`, `cab_groups.json` (triangles by group), `cab_paints.json`, `cab_measures.json`, every image as `13_*` and the stills there. It runs on a builder.
- `cab.py --no-build --install` puts the measured GLB into `scenery/KOAK/` and checks gate 17: the manifest's entry, version, author and camera, every other file unchanged, and the same manifest whichever model is installed first. Up to five models it tries every order, above that every two models once as the first and the last.
- **The cab's entry has `"author": "DN"`** beside the manifest's own author. The publisher reads the entry's, and the scenery card then says "Includes the tower cab, by DN".
- Both give the same bytes on every run. The GLB was also the same from this PC and from the Mac builder.

### What the cut taught

- **DN painted both sides of nearly every face, so faces lie back to back in one place.** The app hides the one turned away. A ray in Blender does not: Cycles and `ray_cast` step past the first and miss the second, which tears chairs and consoles open in the stills though the file is sound.

  `Probe` in `common/cab_gates.py` therefore also asks for faces at the point it met, and the stills move every corner 0.1 mm along its normal. That opens hairlines at some joints, seen beside the fridge; fine rays show them closed in the file.
- **Drop the back of the paint before cutting.** Of two such faces, the one that wins under a tenth of the other's pixels goes. Left in, it shares the points of its front, and the cut weaves black into grey.
- **Our own walls belong in the drawing of what is seen.** Without them the views from below and outside looked into the cupboards and kept the sink's outer shell, which came through the bowl once cut.
- **Cut the small mechanics of a chair, never its shells.** The seat holds 140 triangles in the source and the star base 3,500. Seat and back stay whole, and 7,500 a chair then looks better than 9,000 cut all over.
- **White print is joined to the housing of the radar monitors.** Tell its pieces apart by paint alone; by touch they are part of the housing.
- **Weld the finished mesh by place and normal together.** Corners left apart come back from Blender with slightly different normals, the file cannot share them, and it was nearly twice as large.
- **A keyboard's trackball plate is a piece of its own,** outside the first boxes. Such a leftover shows in the plan still.

### What the room taught

- **The kitchen reaches bearing 272.9, not 262.** Its counter runs on to the stair's parapet, so the raised sill does too.
- **The parapet beside it ends in the middle of side 274** and stood in the view there. From 3.85 m on it steps down to the lining's height, with a wooden cap.
- **DN's clocks, wind displays, an amplifier and some speakers hang in the air.** `STANDS` gives each a thin post. The dossier shows no real one, so this is a choice.
- **Rounded corners leave slits.** A patch that ends exactly on an edge read off to a millimetre lets rays through. Let it run a few millimetres under its neighbour.

### Proving the gates

- `cab_cut.py --leave-out-swap`, then `cab.py`: gates 4, 5, 6 and 14 fail.
- `cab.py --leave-out-sill-side`: gate 6 fails.
- `cab.py --share-a-monitor-material`: gate 11 fails, and with it one row each of gates 12 and 16. `cab.py --leave-out-a-lamp`: gate 13 finds one lamp too few.
- Gate 16 reads the GLB, KOAK's two cab scripts, `manifest.json` and the shared `common/cab_*.py`. Put a listed name into a copy of the GLB, as a key where no string check looks, and run `cab.py --no-build --draft` on the copy. It counts one name found.
- Gates 19 (keys under the information monitors) and 20 (no long, thin faces on the microwave) fail on a GLB from before both were built anew, with `cab.py --no-build --draft`.
- Use another `--out` for each, with a copy of the cut in it, and `--draft`, so that the run ends well.

### What rebuilding taught

- **Right, forward and up make a left-handed set of axes.** `Parts` describes a device as the person before it sees it, which is easy to measure and to write, and `Soup.placed` swaps two corners of every triangle on the way into the room.
- **Round a coarse shape by its own normals, not by a subdivision that shrinks it.** `rounded` splits only the edges that lie farther than a tolerance inside the curve through both ends, and leaves every old corner where it is. The seat, the cushion and the foot ring lost their straight pieces that way.

  It needs a clean mesh: on the finely divided shell of the chair's back it made a dent, and on the post it made a twisted one. The shell stays as it is, the post is new.
- **Dropping back paint opened a slit in the chair's back.** Behind the cushion's edge one saw the wall through the shell, whose inner side had won too few pixels. `inside_of` in `common/cab_devices.py` puts back only the faces that show past the cushion.
- **Ask what touches what on the finished model.** Many of DN's devices, tables, arms and monitors end some millimetres or decimetres from anything. `LOWERED`, `POLES` and the blocks under monitors hold the large ones; `pegs` joins every part that is still loose to its nearest neighbour by a short bar.

  What is left is one part for the room and one for the ceiling with its lamps, which hangs in our tower.
- **A gap measured from corners alone is too large.** Middles of edges and faces count too, and the drop straight down differs from the nearest distance when a device leans.
- **An edge rounded by less than 2 mm is thinner than a pixel from the eye** and breaks into dashes. Build it sharp.
- **When a rounding goes, look at what stood on it.** The feet of the microwave's handle are open shells that ended 1 mm before the new flat front, on a thin skirt that went with the old one. `MICROWAVE.feet` in `cab.py` lets them run into the body.
- **A row of keys that DN laid on one face as a picture needs keys of its own.** One paint for the picture makes a blank bar of it. His bars under the information monitors also lie up to 3 degrees askew, so `info_keys` turns each row with its bar; level, the outer keys would hang over its edge.
- **The brief's middles are rounded to a centimetre.** A picture placed by them stands beside its frame. `MONITORS` has them to a tenth of a millimetre.

### Pictures, paint and light

- **`PLACES` says where each picture lies in its sheet,** in pixels from the top left: `pictures` 1024 by 1024 (JPEG, the photos and the drawn landing-system panel), `screens` 512 by 512. Every place shows its picture upright and not mirrored. Photo 406 goes in mirrored.
- **All else is drawn by `Sheet` in `common/cab_screens.py`** from boxes, lines and capitals made of strokes. A letter that is missing in `STROKES` stops the build.
- **What glows:** the fourteen monitors and `screens`, by day too. No channel of their images passes `#A8A8A4`, which also rules out a brighter red or blue; gate 12 found two such colours in the brief.
- **The corner shading lies in the vertex colour,** times the paint. Where a picture gives the colour, the vertex colour is the shading alone.

### What painting taught

- **Spread the shading over its range, never cut it off at the darkest.** A wall's foot already sees the floor with half of its rays, so a limit of 0.60 left more than half of all corners alike: bins looked capped and shelves closed. From 0.60, where nothing is open, to 1, where all is, they are hollow again.
- **A large face has only its corners to be shaded by.** The rays therefore start up to 0.15 m inside each face, or a wall that ends in creases is dark all over. And `halved` in `common/cab_parts.py` splits the long edges of desks and shelves at 0.5 m, for 1,027 triangles.
- **Stills must light the cab as the app does.** Cycles darkens a room by its real openings, and at the light that suited the desks everything outside burnt out. `light_as_the_app_does` gives each surface its colour times one factor, adds the sun with its shadows, and lets nothing else light anything. Only so do the stills show whether the baked shading is enough.
- **In those stills the sun shines through the back of single-sided faces.** The small bright dots before the amplifier on bearing 165 come from there. The app's own shadows are not checked yet.
- **Noise with one wavelength looks like worms.** The carpet needs its loops and a finer band of threads laid over them.
- **Blender's exporter puts a packed JPEG into the GLB as it is,** so the quality is the one the file was saved with.
- **The clock on bearing 16 lies on the amplifier on bearing 9 now** and looks its way. No ray from the eye to `monitor_016_info` meets it.
- **A handle can hide in another group.** One louvre handle was counted among the bins and kept its peg until the bins went through `build_with_handles` of `common/cab_parts.py` too.

### Proving the pictures

`cab_cut.py --also-open 403` opens one picture more and keeps nothing of it. Gate 15 of `cab.py` then fails.

### Seen in the app

- **Close stills in the app show what the Blender stills hid.** They found four faults, all mended:
  - The maker's name over the microwave's display, in letters let into its panel. Painted black they still showed, as slits one saw the field through, since the cut tears such small faces. `take_name_off` drops them and the badge and lays a plate over their place.
  - A row of black triangles in the sink's wall. `outer_bowl`, now in `common/cab_source.py`, took every face that looked down even a little for the outside; only what looks down steeply is dropped now.
  - One round plate in the floor lay level with the carpet and flickered through it. It lies 2 mm higher now.
  - A small cube on the microwave's front was the peg that held the badge.
- **A name can be a shape.** Gate 16 reads text and hashes; it cannot see letters made of triangles. Look at every device from half a metre before a build is called free of names.
- **The thin bright lines beside the fridge were an effect of the stills.** In the app only the fridge's own rounded side shows there, a narrow strip no lighter than its top.
- **The sink reads hollow and the shelves of the centre desk read deep,** by the sun's shadow and the baked shading together. Neither got a darker paint or a lower limit.
- **In the cab the app's shadow takes the sun's light alone,** down to 0.7 of it by default. The sky's light and the screens' own light stay, so a screen in shadow is as light as one in the sun. The price is weak shadows: on the carpet they are 0.4 L\* deep, on the desks up to 7.
- **The cab casts shadows only while the camera is inside it,** or with "Aircraft Shadows Only" off, when its shadow falls inside the tower's. So from outside no lone ellipse lies on the ground. From inside, under a sun lower than about 12 degrees, the cab's shadow shows on the pond to the north-east.
- **To look at one thing from close by,** give the stills script a camera with `lat`, `lon` and `heightM` inside the cab. The eye stands at 38.48 m on the ellipsoid; a point's height is that plus its Z less 1.76. `window.__tc3d.camera.set({ fov })` in `prepare` narrows the view.

Medians of patches at 12:00 and 22:00 in late December, the sun 29 degrees high at noon, with night darkening on at its default strength:

| Surface | Noon, L\* | Asked | Night, L\* | Asked |
|---|---|---|---|---|
| Desk tops | 40 to 41 in the sun, 34 to 38 in shadow; 55 by the south window | 34 to 50 | 5.0 to 7.1 | 5 to 14 |
| Console fronts, lining | 39 in the sun, 24 to 28 on the south side | 24 to 40 | 3.6 to 4.2 | 4 to 12 |
| Carpet | 17 to 18 in the sun, 17 in shadow | 12 to 26 | 3.3 | 2 to 8 |
| Stair walls | 71 in the sun, 66 in shadow, 56 on bearing 270 | 55 to 75 | 15 to 17 | 8 to 20 |
| Ceiling | 17 | 8 to 22 | 2.0 | 2 to 8 |
| Lightest part of a screen | 67, and 62 on bearing 270 | 60 to 70 | 66, and 58 on bearing 270 | 60 to 70 |

- **The stair's walls and its parapet beside the kitchen have a paint of their own,** `STAIR_PAINT`, the room's white times 0.64 in linear light. In plain white they had 85 in the sun and 26 at night, and no light mends that, since the desks need all they get. `build_room` gives it to all of the room's white beyond `STAIR_FROM`; the front of the centre desk, paper and small parts stay white.
- **The ceiling, its lines and the closing strip are 1.31 times as light as the look guide's dark grey** in linear light. The 1.18 worked out from the first measure gave 1.8 at night, not 2.0. So dark, one step of the picture's 255 is 0.2 L\*, so aim past the limit and measure again.
- **The screens are matt, roughness 0.80.** At 0.40 a sun 7 degrees high laid a grey veil over those that throw it back to the eye: the dark ground of the wind display on bearing 168 had 41, now 15, and that of the information monitor on bearing 150 had 36, now 12. At noon it takes 4 L\* from the monitor seen edge-on on bearing 270.
- **Fronts and lining lie at the dark edge at night.** A lighter paint would take the front in the sun over its limit by day.
- **The ground outside is not everywhere 15 L\* lighter than the fronts.** The marsh has 44, so 16 or more above the south fronts, but only 5 above the front in the sun.

### Second glass

The panes stand in `tower.glb` twice, each time as a node of its own: `cab_glass`, dark, and `cab_glass_clear`, a grey of 0.02 with alpha 0.40. The [tower's chapter](#control-tower) says how they are made.

- **One pane lets 60 percent through, two 36.** Seen from outside, the room lies behind one, the hills on the far side behind two, and both read well.
- **By day the reflection of the sky decides the glass's tone, not its grey.** The steep panes at both sides look pale, those in front blue and dark.
- **A material with a picture must be given white.** `material` in `common/textures.py` multiplies its colour into the picture, which it did not when this tower was first built. Without white the rebuilt tower came out at half its lightness, and the colour measures caught it.

### Still open

- `terminal_1.py --install` stops with an error once it has written the right manifest: its check expects version 1.2.0.
- `run_up_enclosure.py` gives its pictures a colour too, so a rebuild comes out too dark, fails its colour measures and is not installed. The file in the folder is sound.
- Seven of the eleven monitors that look at the eye are partly hidden from it, mostly by chairs; the note under gate 11 in `cab_measures.json` counts the rays. `monitor_016_info` is free.
- The stands under a clock, a wind display and an amplifier are plain posts.
- Two faint creases lie in the bottom of the sink, seen from half a metre only.

## North Field hangars

Built by `scripts/scenery/koak/north_field_hangar.py`, which makes **a GLB for each hangar** in one run: `north-field-hangar-a.glb` with 9 materials and five images of 512 pixels, `north-field-hangar-b.glb` with 8 and four. They share vaults, middle roof, fronts and lamps. What differs is in one record for each, `HANGARS`: annexes, canopies, red doors, louvres, windows, the number, and what the gates expect.

### Measuring the real hangars

- **The model fits the lidar of both hangars.** Half the returns lie within 0.03 m of the large vaults, 0.04 m of the small vaults, the middle roof, the hoods and the lean-tos, and 0.05 m of the long walls. On hangar A the folded roof is within 0.06 m and the low roof on the road side within 0.04 m.
- **Hangar B's own annexes fit as well:** half the returns lie within 0.02 m of each of their roofs, box, strip, low parts, shelter, booth and canopy alike, and within 0.04 m of its lean-tos. Where the wedges stand, the real roofs are about 0.4 m lower on both hangars.
- **The solved cameras hold at both ends.** With the model's visible edges drawn over the three ground photos and the frame of the film, vaults, hoods, leaf joints, windows and lamps lie on the picture. Two places are off: the near corner of T4, by the 7 to 9 pixels the brief gives, and the far inner arch in T3, which the model draws about 5 pixels low. In T5 the whole road side of hangar B lies on the photo, windows, doors, booth and canopy included, and in T3 the edges of both badges do.
- **Measure a thin band in photo and model with one script, at half height.** The red band over the end walls was 1.6 and 2 times as thick in T5 and T4 as the brief's 0.12 m, and thicker still in the less sharp T3. It is now 0.22 m. The rims of the four inner arches are thinner than those over the hoods, 0.24 m against 0.40, on both hangars.
- **The eaves of the large vaults stay at 0.33 m though the photos disagree:** 0.26 m in T5 and 0.35 in T4. Rims over the hoods, annex eaves and small vaults' eaves agree within half a pixel there.
- **Measure a door against the leaf it stands in.** The small door in the north-west front came out 2.65 m high that way, not 2.2, though the photo's near corner is 8 pixels off.
- **Look at a small opening in every picture of it.** The brief read the louvres as dark fields in a pale frame. At sixteen times its size the photo shows the opposite, a dark line round a pale field, and the newer film shows both louvres darker than their arch.

- **Compare every wall with the film, also those the brief gives no opening.** B's northern lean-to stood blank until the review found two windows in four frames.
- **Look for the post under a canopy before trusting a wall's place.** The wall under B's canopy came out 6 pixels off in T5. Its dark outer edge stands at pixel 783, right under the canopy's corner, so it is at v 17.7 and not 17.4.

### Building it

- **Mirror the points and let the shell turn the faces.** `Part` takes |u| and |v| and a rough outward direction, and `Shell.add` in `common/shell.py` orders the corners by it. No face came out inside out, and one function builds all four vaults.
- **Draw a vault's front back under the hood.** The deepest door leaves stand 2 cm behind the plane of the arch's wall. The arch therefore ends inside the hood, and the wall under it stands 0.55 m farther in.
- **End the hood's top along the line where it meets the vault.** In plan that edge runs on a slant, from |u| 5.86 to 5.48. Behind it the hood's body falls away inward at 57 degrees, so nothing hidden there is seen edge-on.
- **Build neighbouring annexes as strips of one shape.** `Annex` compares the roofs' sections on both sides of a joint and closes what differs. The lines to compare are both tops and both undersides: with the tops alone, one eave that crossed the roof of the next left two open edges.
- **Give each strip its own wall, eave and paints.** B's roofs end at ten different distances from the middle, and `Strip` carries what differs. An eave past the end of an annex is a strip without a wall, whose underside follows its roof (`hangs`).
- **Split one hangar into two with the landed file at hand.** `--landed FILE` compares A with it triangle by triangle. The first split passed every other gate and still gave two small steps under an eave another paint.
- **Put a new cell on a wall without a new corner on its edges.** The badge's rows would have parted the walls beside it. The end wall is parted at 1.40 m, where its neighbours already have a row for the ground's darkening, and the badge is a hole in the upper piece.
- **End a lower roof 2 cm inside the lean-to beside it.** At the brief's 0.10 m it hid a level strip of the lean-to's roof, which `hidden_levels` found, and past the vault's wall it showed 3 cm of its red end.
- **Turn a step of a few centimetres between two walls away from the runways.** The lidar puts the wall of B's box 3 cm behind the long wall beside it, and in low sun that step drew a dark line down the corner. The box's wall now stands 2 cm proud, and its step faces north.
- **Give a step of a few centimetres between two roofs no red edge.** A sliver 3 cm high in `trim_red` drew a dark dash 8 pixels long from 60 m.
- **Take the height of an eave from the arc, not from the table.** The arc ends at 9.997 m where the table says 10.0, and two shapes' corners weld within 0.1 mm only.
- **Bring a lamp's back into what carries it.** By the brief's sizes the boxes hang 5 cm before the fascia. Their backs now end 2 cm inside it.

### Dashes

- **Gate 3 finds more places than show.** It counts every upward face whose hidden edge lies 0.15 to 6 m behind what covers it. A roof that ends 3 cm inside a wall lies up to 0.13 m behind it along a slanting line of sight, so nearer ones are left out.
- **What stays is named in `DASHES_LEFT`:** the folded roof's slopes behind one another, the outer ends of the wedges, and the corners where hood and large vaults meet. A copy of the app's sampling (four samples to a pixel, the depth from its middle) found no mark there in another paint, and stills from the app show none, from the cab at 60 and 15 degrees with flattening on and off, from 300 m and from 1 km.
- **On hangar B two more places stay:** the level roof of the low part behind the lean-to's, and the corner of the strip beside the box, 1.4 to 2.9 m behind the low part. Each is a grey roof behind the same grey, and no still shows a mark there.
- **A small level top far behind a hood counts too.** The lamps' tops were such faces for the cab. They now fall outward by 4 cm.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Ribs, relief | `wall_white` | Sixteen upright ribs on 4.88 m, slope 0.18, each begun at mid-height so that they average to flat |
| Ribs, colour | `wall_white` | The same ribs, groove at 0.84 of the crest, on the sheets below |
| Sheets, colour | `roof_white` | Five sheets on the same 4.88 m, at most 1.5 L\* apart |
| Windows, colour | `glass` | Four kinds of window with frame, rail and small panes, a quarter of the picture each. On B a flat one with one bar stands in the place of the tall one |
| Number, colour, on A alone | `badge` | The white 8 on red, 256 pixels to a metre. The picture is 2.00 m wide and the cell shows its middle 1.83, so a shrunk picture mixes red with red at the edge |

- **Frames and bars are in the picture, not cells.** The frame is 0.08 m wide, and a cell of that width crawls. The four windows meet in their frames, so a shrunk picture mixes frame with frame.
- **`dark_gap` has twice the light of the brief's colour,** so that tones up to 2.0 of it fit in the file. Louvre lines are at 0.5 of it, the small door at 0.65, B's shelter at 1.0. Nothing else wears it.
- **A painted door in shade needs more light than `dark_gap` holds.** At its full tone B's double door measured L\* 6 beside windows of 7. `wall_white` at 0.20 gives 12, with no new material.
- **Small faces and undersides sit on one spot of the picture,** the crest of a rib (`on_spot`), where the relief is flat.

### Seen in the app

| Part | L\* measured, C\* | Brief |
|---|---|---|
| Walls in sun: from the cab; runway side from the air | 60 to 61, 2; 65 | 60 to 73 |
| Walls in shade; in low sun | 34 to 38, 4; 74 | 30 to 42 |
| Ribs, swing from rib to rib: in shade; in sun close by; in sun from 300 m | 3.2 to 3.6; 7 to 9; 3.9 to 4.3, on end walls and inner arches 6 to 7 | the photos have 5 to 7 in shade |
| Vaults in sun; in low sun; hood in sun | 69 to 72, 3; 54 to 65; 59 | 60 to 72; never over 80; 48 to 60 |
| Red in sun; in shade | 30 to 33, C\* 35 to 37; 15 to 16, C\* 26 to 27 | 26 to 38, C\* 30 to 45; 9 to 18 |
| North-west doors, nearest jamb: at 9:00, 13:00 and 16:06; at night | 26 on a wall of 38; 18 on 31 | the photo has 26 to 28 on 43 |
| Badge in sun: red; the 8; the wall beside it | 31 to 32, C\* 37; 64; 65 | red 26 to 38 and within 4 of the door, 32; the 8 within 4 of the wall |
| Badge in shade: red; the 8; the fascia over it | 15, C\* 27; 36; 15 | red 9 to 18, never over the fascia |
| B's grey roofs from the air, runway side; its other roofs | 59 to 63; 64 to 68 | about 5 L\* darker |
| B: walls of the box in sun, in low sun; shelter's dark field in sun | 64, 75; 18 | 60 to 73; 14 to 24 |
| B's double door in shade; the flat windows beside it | 11 to 12; 5 to 7 | 7 to 13, not under the windows |
| Night: walls, roofs, red door | 29, 35, 12.5; walls C\* under 1 | 31 to 36 |
| Night, darkening on: the same | 12, 16, 6 | 11 to 17, under 18, 3 to 8 |
| Night: lenses | 66, C\* 5 | under the lit OSM windows, 91 |

- **The app's sun shines through the building,** since its shadows are those of aircraft only.
- **Light a step in a front by the front's normal.** Lit from its own side it is pale when the front is dark and black at night. `Front.solid` gives steps and jambs that normal, with tone 0.30 in the south-east front and 0.55 in the north-west one, and they stay darker than their leaves at 9:00, 13:00, 16:06 and at night. A twentieth of the face's own direction stays in, since the gate on turned normals refuses a right angle.
- **Relief alone vanishes in the shade.** Walls without direct sun swung 0.4 L\* from rib to rib where the photos have 5 to 7. Draw the groove in the colour too.
- **Look for a band on every side before giving it to all.** Two photos of one corner put a red foot on the whole building.
- **An underside takes the paint of the wall below it.** White over the red leaves drew a pale line along their heads.
- **Red faces seen edge-on were paler than the shaded wall at reflection 1.** A step in the annex's eave measured L\* 45 with C\* 19. At 0.3 it has 35 and 30.
- **Light a hidden wall as the wall beside it.** The back walls of the ends touch the lean-tos' walls in one edge, and in the shade that edge drew a pale upright line. The part behind the lean-to now has the end wall's normal and the ribbed wall's mean tone, 0.94, and the line is gone.
- **A line thinner than half a pixel is better drawn wider and paler.** The seam between the two middle leaves, 0.05 m at tone 0.45, broke up from 1 km. At 0.10 m and 0.72 it takes away the same light and stays whole.
- **The brief's white was too light beside the map's walls:** 70.4 on the runway side, where the lightest OSM wall facing that way has 58.5. `#D8D9D7` with the ribs in its colour measures 64.9, which is 6.4 over where 8 is allowed, and in low sun 74.2 beside 68.7.
- **The louvres are 13 and 10 L\* under their arches on hangar A,** seen from the film's place, where the film has 17 and 11.
- **The red lines do not crawl as a whole, and keep their tone.** From the cab at 60 degrees they are under half a pixel thick and break into single pixels. Two stills 0.5 m apart, tower hidden, rims and eaves only:

| View | Line pixels | Median change, L\* | 95 percent under | Largest | Places over 6 |
|---|---|---|---|---|---|
| 60 degrees, flattening on | 165 | 0.9 to 1.1 | 4.2 to 4.6 | 7.9 | 0 to 2 % |
| 60 degrees, flattening off | 198 | 1.1 to 1.3 | 4.7 to 5.5 | 10.1 | 3 % |
| 15 degrees, flattening on | 1,364 | 0.0 | 1.5 | 4.7 | none |

- **The badges show from the cab and do not crawl.** At 15 degrees each is a red square with a pale middle, not a number: its darkest pixel is 22 to 26 L\* under the wall, and between two stills 0.5 m apart 95 percent of its pixels change by under 2 L\*. At 60 degrees it is a red speck, 9 to 15 L\* under the wall in every still, flattening on and off.
- **Hide the tower for such a pair.** Half a metre aside, a post of the cab covered half of hangar A. A plan's `prepare` can switch off `tower.glb`; it stays off in all later views, so put them last.
- **The north end of the runway side needs no wedge.** Without it neither a patch nor a dash shows from the cab.
- **Pale and dark lines on the ground along the walls are the satellite picture's.** With the models off it shows the real roof about 1 m outside the runway side and the hood of the north-west front, and the hood's shadow before the south-east doors.
- **The drawn ground is where the brief has it:** -30.57 and -30.53 m at the origins with flattening on, -30.86 and -30.73 off, seen from the cab at 15 degrees.

### Trying it

- **Try a model in the app without installing it:** copy `scenery/KOAK` to a folder under `.tmp/routed/`, add GLB and entries there, and give the stills command `--env TC3D_SCENERY_DIR=<that folder>` before its `--`.
- **From bearing 195 the control tower stands before hangar A** at 3 km. Use 207.

### Still open

- **The road-side wedges show from the road** as ramps on the lean-tos' roofs, on both hangars.
- **Hangar B has no number.** The film of 2021 shows a badge on both ends of its south-east front, too small to read.
- **The wall under B's canopy is tan in the photo of 2017** and its double door steel blue. The model has the wall white and the door a neutral grey, paler than the windows, as in the photo.

### Measured

| Part | Triangles, A | B |
|---|---|---|
| Large vaults | 2,024 | 1,956 |
| Fronts with their doors, on A with the badges | 1,652 | 1,620 |
| Annexes and canopies | 1,276 | 1,838 |
| Middle roof | 340 | 340 |
| Lamps | 288 | 288 |
| Small vaults | 240 | 240 |
| **Whole model** | **5,820** | **6,282** |

The GLBs are 0.42 and 0.43 MB. Building and measuring both takes under a minute on the builder.

## Aviation Museum and Solent

Built by `scripts/scenery/koak/aviation_museum.py`. The model is complete and installed, and has been seen in the app.

### What is built

- **The hangar is one closed shape:** bow, dormer, the wall at the step, and every window as flush cells. Under the roof light it has a shaft down to its foot, so that no roof runs on inside another. Roof light, east end and flue end inside it.
- **The Solent is skins over formulas.** `skin` draws a closed shape over any function of two numbers and cuts windows and paint into it as flush cells. Hull, wings, tail, engines, blades and wheels all use it, in distances from the nose; `stand` turns them into place. `build_solent` can be taken out alone.
- **A window is one flush cell with its frame and bars drawn on it.** `SHEET` names every kind of window with its place on one image, its size in metres, its panes and whether it has curtains. The hull's round windows and the windscreen lie on the same image. Only the wide posts between three windows are cells of their own.

| Part | Triangles |
|---|---|
| Hall with dormer and step | 1,966 |
| Roof light, east end, flue | 984 |
| Hull and fin | 4,366 |
| Wings and tail wing | 1,104 |
| Engines with their air scoops, hubs and blades | 4,160 |
| Gear | 480 |
| **Whole model** | **13,060** |

The GLB is 0.60 MB with its four images and eleven materials, and has 67 windows in the hangar and 38 in the Solent. Its triangles are over the brief's aim of 9,000 and far under its limit; the engines have 24 sides, since 16 showed corners from close by. Bars drawn on the windows' image in place of cells saved about 2,500 triangles.

Half the lidar's returns lie within 0.02 m of the model on the roof light, east end and wings, 0.03 m on the dormer and the hull's top, 0.04 m on the bow of the roof, 0.05 m on the tail wing. Along the first 5.5 m of the Solent it is 0.02 to 0.04 m in each of five strips. On the fin, which has 49 returns, it is 0.10 m.

### Measuring the real ones

- **Solve a camera on both things it is to judge.** The brief's cameras for M2 and M3 fitted the hangar and the points they were solved on, and missed the Solent's wing tip by 42 and 75 pixels, its fin by 31 and its wheels by 60. Edges drawn over the photo showed it at one look, where the check points had passed.
- **No one camera fits a whole frame of the phone's film.** Solved again on the Solent, M3 fits the wing within 4 pixels and misses the gable's door by 75. The likely cause is the phone's own steadying, which warps the picture. Both cameras are kept, and each part is judged with the one that fits it.
- **Name the corner a camera sees.** In M4 the roof light's end was taken for its ridge. From below it is the near eave, 0.65 m lower and 2 m nearer. With that point put right, all far points fit within 5 pixels.
- **An error in one number hides in the camera.** The outer engines stand 0.45 m farther back than the inner ones. The first solutions had all four in one row, and the camera took up the difference.
- **The lowest returns on a hull are not its keel.** From above the lidar sees the edge of the bottom at best. The photos show the keel 0.6 to 0.8 m lower, and the published height over it gives the fin's top to 0.01 m.
- **Measure the length of a blade from tip to tip of an opposite pair.** The hub's nose stands before the blades and shifts in a view from below. Six pairs gave 1.66 to 1.81 m, where one tip from the hub had given 1.90.
- **Look along a "duct" in the returns before building one.** Row by row, the white strip at the step has one level top over both skirts: a wall that runs through, not a duct on one slope.

### Building it

- **Keep the sides on a smooth deck line and add a windscreen's rise on top of it.** Sections that took their widest place or their height from the roof carried the rise down both sides, as a dent and then as a hollow and a hump. Now `DECK` leads the sides, and the rise fades out before it reaches them.
- **Let the glass cover the foot of the rise.** A pane's straight foot between two bars cut across the rise and left a white hump of 5 pixels in M2 under it. One more point in the pane's outline (`SCREEN_DIP`) takes it away.
- **Start the side of a hull at a slope over a narrow bottom.** A quarter of an ellipse starts level there, and its underside showed as a dark smear along the blue line.
- **Take a corner's normal a little inside its own face.** `slants` moves each corner 4 percent toward the middle before it asks the formula, so creases such as the edge of the bottom stay hard with no list of them.
- **Give a curve that shows against the sky twice the rows of its table.** The fin's front had one row for each of the brief's points and showed three corners from 15 m.
- **Give a curved body normals from a smooth line, not from its rows.** The engines' bodies joined their rows with straight pieces, and each piece showed as a ring in the app, where Blender's softer light had hidden it. `lathe` now takes the number of the row from which the body is smooth.
- **When two photos disagree on a shape, look at the lidar's returns on it before choosing one.** They showed the whole section too wide and the top 0.05 m too high; one shape then fitted both films.
- **A return beside the hull at the height of the wing's rear edge is the wing.** Taken for the hull, it had made the hull 3.7 m wide there, where it is 2.9.
- **More rows do not cure a line in the shading where a side turns flat.** Four more in the first 3 m of the bow softened it only a little: the hull's width itself stops growing within 1 m there.
- **Ribs drawn in the walls' colour fade with distance, so measure them in the app.** At 4 to 5 pixels a rib the groove at 0.84 added under 1 L\* on the gable. With the relief at 0.40 in place of 0.25 the ribs' amplitude there went from 3.9 to 5.8 L\*, and on the south wall from 0.7 to 1.3. The pairs from the cab and at 300 m did not change.
- **Turn a level axle by 45 degrees.** Between two wheels its level faces were hidden close behind a wall; on edge it has none.

### Seen in the app

- **A scratch copy of the scenery shows a model without installing it.** Copy `scenery/KOAK` into `.tmp/routed/{name}/scenery/`, add GLB and entry there, and give the stills job `--env TC3D_SCENERY_DIR=.tmp/routed/{name}/scenery` before its `--`.
- **No dash and no line** from the cab at 15 and 60 degrees, at 300 m and at 1 km, each from two places 0.5 m apart, the first three with flattening on and off, in the final paints. `DASHES_CLEARED` names what these stills cleared.
- **At 60 degrees the windows change a little as the eye moves.** With the two stills laid over each other, the building differs by 1.6 L\* on average there and 5 to 6 percent of its pixels by more than 6, for a window is one pixel wide. At 15 degrees it is 0.4 L\* and 2 percent.
- **From straight above a faint line runs along the roof light's southern eave and its east end,** one pixel wide from 170 m up, in the colours of the wall under it. It is probably the wall under the eave, seen edge-on. No other view taken shows it.
- **Prove a dash forecast on a planted face first.** The kept predictor reported nothing at all, and nothing for a dark level face put 0.7 m behind the dormer's front either: a filter threw every hit away. Mended, it found that face from the cab at 15 degrees, 4 pixels long, and none of the model's own.
- **The Solent on the satellite picture lies under the model,** shifted toward the viewer as every roof in it is. From the air one sees both.

- **Ground:** at the origin the app draws it at -30.40 m with flattening on and -29.45 m with it off, just as the brief says, and within 0.10 m of that at eight more places round hangar and Solent. No gap, nothing floats.
- **Set the brief's paints a step darker before the first look.** Of ten, six came out too light: white south walls 11 L\* over the OSM walls beside them, the Solent's bow at 82. In the table is what they measure now.
- **The curtains in the south wall are `#646766`** and read L\* 28 from M2's camera, in both rows; the film's shaded windows read 23 to 33. At `#9A9D9C` they read 47. The bars before them are only a little darker, so their grid is faint there.
- **The Solent is grey at its bow in the shade,** L\* 37, where the film has it near white. That is the app's light: the sunlit side is the lightest thing here.
- **Lay an app still over a photo by turning the camera, not by eye.** Taken from the solved place with a wide view, a still can be drawn again in the photo's own frame, since only the direction differs. Roll and shift then need no setting in the app.
- **At 3 km the control tower stands before the museum on bearing 209.** Bearing 202 is clear.

| Paint | Sun, L\* | Shade, L\* | Night, darkening off; on |
|---|---|---|---|
| `gable_metal` | 53 to 55 west gable, 58 south wall | 47 in low sun | 26; 10 |
| `roof_metal` | 57 to 58 | 43 in low sun | 23; 10 |
| `roof_white` | 66, west walls 58 | 50 in low sun | 28; 12 |
| `light_teal` | 50 south, 42 to 45 west end, C\* 10 | | 19; 10 |
| `solent_white` | 66 on the wings, 73 to 75 at the bow | 37 | 29; 13 |
| `solent_blue` | 30, C\* 20 | 19, C\* 15 | |
| `tip_red` | 32, C\* 26 | | |
| `trim_dark` | 34 | | |
| `glass`, `engine_dark`, `dark_gap` | 10 to 14, 10, 9 | | |

In low sun the west walls reach L\* 71 beside OSM walls at 73 to 76, and no roof passes 57. White walls are at most 8 L\* over the lightest OSM wall facing the same way, 66.0 to 58.3 and 58.6. At night no part passes C\* 3 but the roof light's blue-green, C\* 9 at most, and nothing gives light.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Ribs, relief | `gable_metal` | Sixteen ribs in 1.22 m. Flue, foot and shaft lie on the crest of one rib, where the relief is flat |
| Ribs, colour | `gable_metal` | The same ribs in the walls' colour, the groove at 0.84 of the crest |
| Roof seams, colour | `roof_metal` | Four sheets of slightly different tone with a seam between each two, and faint streaks down the slope. The pale roof lights lie on one spot between two seams |
| Windows, colour | `glass` | One field for each kind of window, and the windscreen rolled out flat |

- **One material reads one image,** so the museum's and the Solent's windows share a sheet. A second glass would have been one more material.
- **Roll a windscreen out by its real lengths.** Each bar stands where the hull's own distance from bar to bar puts it, so all bars come out equally wide on panes of different width. `across` finds a place's part of a slanting pane by Newton's method.
- **An image alike in every row, or mirrored in itself, can hold no writing.** Gate 2 checks just that, window by window.
- **Vary a long wall by cells of the same paint in other tones.** The ribs repeat every 1.22 m, so a second image over them would have shown its own repeat.

### Still open

- **Near the camera M4 misses by 30 to 45 pixels, about 0.3 m along the hull.** The windows' heights lie between what the two cameras give, so they are good to 0.15 m.
- **Left out by the brief's rule or as too small:** the exhausts, the holes in the wing's front edge.
