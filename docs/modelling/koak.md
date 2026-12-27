# KOAK: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/koak.md), the sizes in the briefs for [tower and enclosure](briefs/koak-tower-and-run-up-enclosure.md) and for the [hangar](briefs/koak-maintenance-hangar.md); what holds for every model is in [the guide](README.md).

All three models are complete and installed, and have been seen in the app. Tower and enclosure have the corrections their first look asked for: the camera's height, no hidden level faces, a dark floor under the enclosure's north-east cap, single lamps in a paler red.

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
- **A whip's foot at 71.7 m lies inside the rim on every bearing.** At 5.5 m from the axis the place is 5.32 to 5.50 m out as the sides count it, and the rim is a leaning wedge there: higher up a foot near a corner comes out of its inner face, lower down one near a side's middle comes out of the fascia.

### Seen in the app

- **Measure the drawn ground with terrain flattening on and off before setting the eye.** At the tower the app draws it at 2.01 m with flattening and 4.13 m without, against 2.85 m in the lidar. `height` counts from the field elevation in both cases, so it alone gives two eyes 2.12 m apart. The first height, 67.9, put one of them a metre under the sill; 69.0 keeps both in the glass, measured in the app at 69.74 m with flattening and 67.62 m without.

  The manifest's `heightAboveGround` of 69.73 holds the eye there in both once the ground is known.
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
