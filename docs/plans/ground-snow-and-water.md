# Snow and water on the ground, and what aircraft throw up

Design for TC3D-786 (Build up rain and snow on the ground, and let taxiing and departing aircraft kick it up). Sources: [ground-snow-and-spray research](../research/2026-12-29-ground-snow-and-spray.md). The build belongs to the release after the open one. The mock that settled the look: [its record](canvases/tc3d-787-ground-snow/RECIPE.md).

## What the user sees

- Snow settles on grass, roofs and the edges of aprons as it falls, first as a dusting through which the grass shows, then as a closed cover. It is there at once when an airport is opened, as deep as the last day's weather left it.
- Runways and taxiways are cleared: dark and readable, with faint streaks along their length, white shoulders and low banks at the edges. While heavy snow falls they are dusted over and cleared again.
- Long or heavy rain leaves more and larger puddles than a shower does.
- An aircraft that takes off, lands or taxies through loose snow leaves a white cloud behind its engines; on a wet runway it trails mist, and in standing water or slush the wheels throw low sheets to the side.
- Snow melts in patches and leaves the ground wet.

## Decided

By the owner:

- How much lies comes from the weather reports of the last day: snowfall, rain and temperature added up, and the measured snow depth where a US report gives it.
- Pavement is cleared, with traces. Grass, roofs and the edges of aprons turn white; runways and taxiways stay mostly dark and readable, and are dusted again while heavy snow falls.
- Kicked up by the takeoff roll, the landing roll (reverse thrust guessed from the braking) and taxiing. No rotor wash.
- Design and mock now, the build in the next release.
- **How white:** as in the mock. 5 mm lets the grass show through, 30 mm hides it, 200 mm is a closed white cover with low banks beside the pavement.
- **Traces on cleared pavement:** the middle one of the three strengths shown.
- **Snow clouds on open snow:** the strong one. At the end of the braking on a landing only the tail and the wing tips show.
- **On cleared runways and when taxiing** the clouds are made stronger than in the mock, until they read from the cab at a normal zoom, though the research figures give less.
- **Mist on a wet runway:** as in the mock; the separate tufts on a landing are smoothed.
- **Water thrown by the wheels** gets a shape of its own, sheets to both sides and not soft puffs, in the first build.
- **Pools** shine fully after long rain, and are gone once the film of water has dried. Pools that outlast the rain are TC3D-993.

By the orchestrator, open to the owner:

- **One pure function makes the ground state from the reports**, so the desktop, a browser on the network and an iPad at the same airport show the same snow. The desktop fetches directly and a remote browser through the host's proxy, as for today's report; an inset takes the main window's state.
- **The state belongs to a station.** Another airport starts from its own reports, never from the last one's.
- **A failed history request** leaves the state to today's report alone, and it is asked for again with the next refresh.
- **Snow is a second state beside wetness.** Melt feeds the wetness; rain on snow makes slush, then wetness.
- **Pools** are the film's puddles grown by the standing water: as a film's at 0.5 mm, at most half of level ground at 12 mm, their shine rising to full there. The airport on screen alone has them; insets, Low and top-down have none, as with wet ground.
- **The film starts no drier than the reports' wetness,** so ground wet from melt, or from rain before the start, is drawn wet at once.
- **A replay** shows the ground of the live weather, as it shows the live weather today.
- **Weather quality:** cover is drawn at every level, Low included, and in insets, since a white field in one view and a green one in the next reads as a fault. What aircraft throw up is off at Low and in insets, as wet ground is.
- **No new setting.** The cover follows **Rain and snow** and the clouds of spray follow **Weather quality**. One is added only if the mock or a tester shows a need.

## 1. How much lies

`groundStateFrom(reports, now)`, pure, in `utils/groundSnow.ts`. It steps through the reports oldest first, at most an hour a step, and gives: snow water (mm), depth (mm), whether the top is loose, wetness, and standing water. The weather store works the state out from the history request (`metarService.fetchHistory`) and each report, and carries it to the insets.

- **Reports:** the ground is bare and dry before the first one, and none at all gives no state, not a bare one. A report's conditions hold until the next, 75 minutes at most; after that nothing falls, and the last temperature goes on melting. A report without a temperature keeps the last known one. Of two with one time the corrected one counts.
- **Falls:** a rate by type and intensity, which measured amounts replace: the last-hour group first (not that of a SPECI), then the three- and six-hour ones over the time no hourly amount covers. An amount in whose time no precipitation is reported is ignored.

  Snow grains fall at the light snow rate, ice crystals add nothing, and each of a mix counts for its share. Intensity is the report's own sign; visibility is not used, being a poor guide to the snow rate.
- **Snow or rain** by the reported type, never by temperature.
- **Depth** from the water by the density of new snow at the air temperature, settling with age. Ice pellets and small hail pile at a fixed, higher density.
- **Melt** by degree-hours above freezing, faster in rain.
- **Measured depth** (`4/sss`, `SNINCR`) replaces the sum from that report on, at the density of the sum (a fixed one where the sum is bare). A missing group never means bare ground.
- **Loose** when the snow fell dry, below freezing, and since then the air has not been above freezing and neither rain nor ice pellets have fallen. Only loose snow is blown about.
- **Wetness and standing water** come from rain and melt. Standing water drains with a time of 1 hour, which leaves about 1, 4 and 12 mm in steady light, moderate and heavy rain; below freezing there is none, and the ground is not wet unless rain is falling.
- **Ground covered** follows depth softly, so a few millimetres show grass through them and about 30 mm close the cover.

The rates, densities and times are the constants of `utils/groundSnow.ts`; their sources are in the research note, section 3.

## 2. Drawing the cover

The cover is a further term of the composite pass that draws the wet ground (`hooks/weather/compositeStage.glsl.ts`), in a file of its own (`snowCover.glsl.ts`). It has the position and a slope from depth; three things it lacks:

1. **Aircraft must stay clean.** Cesium keeps the depth of terrain and 3D Tiles apart from the depth of the whole scene. Where the two differ, the pixel belongs to a model, and gets no snow. The mock proved it, with one catch: the globe's depth copy does not exist in some frames, and a stage that reads it then stops drawing for good unless it has a stand-in.
2. **Pavement.** One mask an airport, a texture over the field in local metres: runways from the runway ends and widths, taxiways and aprons from the bundled surfaces, with the distance to the nearest edge beside it for banks and shoulders. Taxiways and aprons are one kind in the data, so an apron is told by its breadth.

   An airport without surfaces gets its runways cleared and the rest white. Building the mask blocked the page for 0.4 to 1.5 s in the mock, so it is built in steps or in a worker. The runway ends must be right first: Denver's lie 15 to 18 m too far east.
3. **Water.** Bays and lakes must not turn white. The colour of the imagery does not tell them: at dusk most of the far bay at Boston turned white, and dark woods stayed bare at noon. The terrain's own water mask does it.

**Roofs:** generic buildings are 3D Tiles, so the pass whitens their level roofs with the ground. Hand-made scenery other than the tower and cab stands in the globe's depth copy too, so its roofs turn white in the same pass.

The control tower is not in that copy, and a snow shader of its own whitens it. A model with `takesSnow` false is left out of the copy: it stays clean, and aircraft labels no longer hide behind it.

**Look:** white is never pure: it takes the light of the hour, as the clouds do, and is dimmed at night. Noise at two sizes breaks up thin cover. Beyond the mask, to the horizon, the plain cover goes on and fades into the haze. No sparkle: a glint is far smaller than a pixel from a tower.

**Cleared pavement:** streaks along the runway's or taxiway's length, a white strip along the edges, a bank of at most knee height drawn as light and shade only. In heavy snow a slow cycle of about 40 minutes dusts and clears each runway; it is worked out from the clock and the runway's number, so all viewers agree.

## 3. What aircraft throw up

One new hook beside the rain and snow, `hooks/useGroundPlumes.ts`, with one instanced draw command in the same late pass, so that it hides behind buildings and aircraft by depth. It has to fog and light itself, as the drops do.

No source measures the height or life of these clouds, so the figures below are derived from jet wake drawings and general practice, or are judgement, and are tuned by eye against video in the mock. `k` is the size factor: wingspan / 36 m for jets (a 737 is 1), and 0.6 of that for turboprops.

| Case | What is drawn |
|---|---|
| **Takeoff, loose snow** | Follows thrust, not speed: 0 to full over 4 to 5 s from the first movement. Densest in the first 5 to 8 s: 150 to 250 m long, 10 to 15 m high, 30 to 40 m wide, each times k. Speed then stretches and thins the trail. A denser burst of 1 to 2 s at rotation; the source fades out by 15 to 30 m wheel height |
| **Landing, loose snow** | A tyre puff at touchdown; the reverse cloud from 3 s after it, full at 6 s, 8 to 12 m high times k. Above 90 kt it is swept back beside and behind the wing; it reaches the engines by about 80 kt and the nose by about 60. Idle reverse from 70 kt on, a weak cloud down to 25 |
| **Taxi, loose snow** | Steady: a skirt 1 to 2 m high, wisps on cleared pavement. Breakaway from a stop: 3 to 6 s, 50 m long and 3 to 5 m high, times k. Turboprops a small swirl at breakaway only; light aircraft and pushbacks nothing |
| **Engines, wet runway** | Takeoff: a grey-white trail 100 to 250 m long and 5 to 10 m high, times k. Reverse: a curtain 5 to 8 m high, at half strength. Only with a film of water: rain now or within the last 10 to 15 minutes |
| **Tyres, wet runway** | Mist 1 to 2 m high and 30 to 60 m long, above about 70 kt |
| **Tyres, standing water or slush** | A wedge rising about 20 degrees behind the wheel, thrown 45 degrees outward, nose gear and main gears. Height 2 m x (speed / 24 kt) squared, at most 4 m for regional jets, 6 for narrow-bodies, 8 for wide-bodies; slush 70% of that. In bursts of 0.3 to 1 s, since water lies in patches |

- **Life:** a snow cloud is dense for 5 to 10 s and a thinning veil for 20 to 40 s, half that above 20 kt of wind; mist 3 to 8 s; sheets 1 to 2 s. A trail outlives its source and drifts with the full wind once it has left the jet.
- **Age runs on data time,** so a paused replay holds its clouds. A jump in a replay clears them.
- **On cleared pavement** the cloud comes mostly from the edges: two flanks with a thin middle. Research gives it 20 to 30% of the strength over open snow, and 50 to 60% right after a dusting; that hardly showed in the mock, so it is drawn stronger ("Decided"), and so are the burst and the skirt of a taxiing aircraft.
- **Shade:** the side away from the sun is grey-blue, a little darker than the snow, and follows the snow's own light over the day. Without it a white cloud does not show on white ground; darker and bluer than that it reads as smoke.
- **Water sheets** need their own drawing: soft round puffs read as white balls, not as water thrown sideways.
- **Wet snow** gives no cloud, only tyre spray.
- **Thrust is a value of its own,** read from windowed speed change, never per frame. A takeoff is an aircraft on and aligned with a runway that gains at least 2 kt/s for 2 s, and holds until lift-off or slowing; reports 15 s apart use aligned, rising and the later one at 40 kt or more (60 kt where no runway is known). A fast taxi or a backtrack is idle.
- **Reverse** needs 2 s of slowing at 1.5 kt/s or more, which keeps touch-and-goes clean. A list names the types without reversers (BAe 146, F28, 328JET, light jets, pistons). Tail-mounted engines start their cloud at the tail; propellers at the propellers.
- **A rejected takeoff** is told by `utils/aircraft/takeoffMotion.ts`, only from a takeoff that reported 60 kt. It stops the takeoff cloud within 1 s of being told and raises the reverse one. The model's spoilers and reversers open with it when told above 50 kt and stow at 40 ("Ground contact and gear" in [aircraft-contact.md](../architecture/aircraft-contact.md)).
- **What feeds it:** place, speed, heading, contact and size of each drawn aircraft. No engine positions exist, so the origin comes from length and wingspan.
- **Who gets one:** a few tens at most, the nearest and largest on screen, ranked each second. A takeoff or landing never loses its place to a taxiing aircraft, nor drops out on the roll.

## 4. Cost

The bounds, in graphics time a frame at 1080p on the dev PC, are 0.5 ms for the cover (the owner's ruling) and 0.5 ms for the clouds at a busy field. The iPad runs at Medium, with half the puffs. On the build machine neither the cover nor one aircraft's clouds cost more than the noise (0.1 to 0.4 ms for the clouds); a reading on a quiet PC is still owed for both. Clouds of large soft sprites cost by the area they cover, so the case to measure is a takeoff filling the zoomed-in view.

## 5. Stages

Each is a sub-issue that lands on its own:

1. **Ground state:** the history request, temperature and remarks, `groundStateFrom`, carried to the insets. Shown in the weather debug panel, with a held value for the test hook and the stills script.
2. **Snow cover:** ground and roofs, scenery included, aircraft left clean, water left out.
3. **Cleared pavement:** the mask, streaks, edges, the dusting cycle.
4. **Deeper water:** puddles that grow with the rain of the last hours.
5. **Snow clouds and mist from aircraft.**
6. **Water sheets from the wheels** in standing water and slush.

TC3D-497 (Draw blowing and drifting snow low over the ground) builds on 1 and 5. TC3D-626 (Stop showing the last airport's rain, clouds and fog at an airport without a METAR) should land before 1. TC3D-606 (Tint the sheen on wet ground with the clearing sky) touches the same shader lines as 2.

Found on the way: `types/airportSurfaces.ts` names gravel `r` and snow `n`, but the extractor writes each surface's first letter, so grass and gravel are both `g`. Stage 3 must not rely on that letter to tell them apart.
