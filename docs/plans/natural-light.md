# Natural light from day to night

The design for TC3D-185 (Design night and dusk lighting that follows natural light across the whole scene), built on `feat/natural-light` and merged when whole. It ships in `vNext`; the cut and the showcase video wait for it.

## Why

Every layer follows a curve of its own today. The ground stays at day brightness all night by default, the sky goes dark and olive long before sunset, and one night curve gets brighter again after nautical twilight. The whole map of today's light, layer by layer, is [light-map.md](canvases/tc3d-185-natural-light/light-map.md).

## The look (owner)

- The target is [target.md](canvases/tc3d-185-natural-light/target.md), shown in [target-preview.jpg](canvases/tc3d-185-natural-light/target-preview.jpg), **with stronger colours**: a deeper orange and red near the horizon toward the sun. The owner sees it in the running app before it lands.
- At night the ground keeps 17% of its daylight brightness while the app draws no runway and apron lights, and about 12% once it does ([floor-test.jpg](canvases/tc3d-185-natural-light/floor-test.jpg)).
- Natural light is on for everyone. The switch **Night-Time Darkening** goes, and a slider, **Night Brightness**, sets how dark the night gets.

## The rule

One value drives every layer: the light outside, worked out from the sun's height. Ground, terrain, buildings, scenery and aircraft take the same share of it; sky, clouds, haze and cab follow from it; only lamps and windows do not dim. The formula is in `target.md`, and its constants still need a source.

## Order

1. TC3D-558 (Light OSM buildings from the airport's sky, not the Earth's centre), on the same branch.
2. A spike with app pictures at KLAX and KSFO at the nine sun heights: once with CesiumJS's own sky tuned as far as it goes, once with a sky shader of our own, both with the shared curve. The owner chooses.
3. The split into sub-issues, one per layer that can be reviewed alone, with the settings change last.

TC3D-59, TC3D-509 and the night-boost half of TC3D-58 are part of this. TC3D-71 (airport lighting) stays its own issue and follows it.

The photographs the target was measured from are kept outside the repo, in `X:/dev/towercab-3d.wt/_kept/dusk-185/` (`sheet.jpg` puts them beside the app), since they belong to others.
