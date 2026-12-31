# Natural light from day to night

The design for TC3D-185 (Design night and dusk lighting that follows natural light across the whole scene), built on `feat/natural-light` and merged when whole. It ships in `vNext`; the cut and the showcase video wait for it.

## Why

Every layer follows a curve of its own today. The ground stays at day brightness all night by default, the sky goes dark and olive long before sunset, and one night curve gets brighter again after nautical twilight. The whole map of today's light, layer by layer, is [light-map.md](../canvases/tc3d-185-natural-light/light-map.md).

## The look (owner)

- The target is [target.md](../canvases/tc3d-185-natural-light/target.md), shown in [target-preview.jpg](../canvases/tc3d-185-natural-light/target-preview.jpg), **with stronger colours**: a deeper orange and red near the horizon toward the sun. The owner sees it in the running app before it lands.
- At night the ground keeps 17% of its daylight brightness while the app draws no runway and apron lights, and about 12% once it does ([floor-test.jpg](../canvases/tc3d-185-natural-light/floor-test.jpg)).
- Natural light is on for everyone. The switch **Night-Time Darkening** goes, and a slider, **Night Brightness**, sets how dark the night gets.
- The sky is a shader of our own, drawn in place of CesiumJS's, with an orange and red toward the sun that are stronger still than in the trial and reach higher.
- Also in this release: a few clear stars of our own, a smaller and softer sun, and calmer lit windows.

## The rule

One value drives every layer: the light outside, worked out from the sun's height. Ground, terrain, buildings, scenery and aircraft take the same share of it; sky, clouds, haze and cab follow from it; only lamps and windows do not dim. The formula is in `target.md`; its constants are Table 9.34.1 of the *Explanatory Supplement to the Astronomical Almanac* (1992). Under a full overcast the light is about 0.3 of clear from +10 degrees down and 0.2 with a high sun.

## Where it stands

It shipped in v0.4.0-alpha.
