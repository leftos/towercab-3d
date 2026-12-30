# Natural light from day to night

The design for TC3D-185 (Design night and dusk lighting that follows natural light across the whole scene), built on `feat/natural-light` and merged when whole. It ships in `vNext`; the cut and the showcase video wait for it.

## Why

Every layer follows a curve of its own today. The ground stays at day brightness all night by default, the sky goes dark and olive long before sunset, and one night curve gets brighter again after nautical twilight. The whole map of today's light, layer by layer, is [light-map.md](canvases/tc3d-185-natural-light/light-map.md).

## The look (owner)

- The target is [target.md](canvases/tc3d-185-natural-light/target.md), shown in [target-preview.jpg](canvases/tc3d-185-natural-light/target-preview.jpg), **with stronger colours**: a deeper orange and red near the horizon toward the sun. The owner sees it in the running app before it lands.
- At night the ground keeps 17% of its daylight brightness while the app draws no runway and apron lights, and about 12% once it does ([floor-test.jpg](canvases/tc3d-185-natural-light/floor-test.jpg)).
- Natural light is on for everyone. The switch **Night-Time Darkening** goes, and a slider, **Night Brightness**, sets how dark the night gets.
- The sky is a shader of our own, drawn in place of CesiumJS's, with an orange and red toward the sun that are stronger still than in the trial and reach higher.
- Also in this release: a few clear stars of our own, a smaller and softer sun, and calmer lit windows.

## The rule

One value drives every layer: the light outside, worked out from the sun's height. Ground, terrain, buildings, scenery and aircraft take the same share of it; sky, clouds, haze and cab follow from it; only lamps and windows do not dim. The formula is in `target.md`; its constants are Table 9.34.1 of the *Explanatory Supplement to the Astronomical Almanac* (1992). Under a full overcast the light is about 0.3 of clear from +10 degrees down and 0.2 with a high sun.

## Order

TC3D-558 (Light OSM buildings from the airport's sky, not the Earth's centre) is on the branch.

1. TC3D-820 (Darken ground, buildings, scenery, aircraft and cab by one light from the sun's height) and TC3D-821 (Draw a sky of our own from day to night, with stronger sunset colours), side by side.
2. TC3D-822 (Let clouds, haze, rain, far hills and the sea follow the evening sky), TC3D-823 (Let shadows soften as the sun sinks, so the ground does not jump brighter at sunset), TC3D-824 (Draw a few clear stars of our own at night), TC3D-825 (Draw a smaller, softer sun) and TC3D-826 (Calm the lit windows at night).
3. TC3D-827 (Replace the Night-Time Darkening settings with one Night Brightness slider), last.

Trial code to build from is on the branches `nl-curve` and `nl-sky-own`. CesiumJS's own sky was tuned as far as its parameters go and cannot draw an orange sunset: at dusk it is partly see-through over black.

TC3D-59, TC3D-509 and the night-boost half of TC3D-58 are part of this. TC3D-71 (airport lighting) stays its own issue and follows it.

The photographs the target was measured from are kept outside the repo, in `X:/dev/towercab-3d.wt/_kept/dusk-185/` (`sheet.jpg` puts them beside the app), since they belong to others.
