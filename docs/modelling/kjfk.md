# KJFK: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kjfk.md), the sizes of the tower in its [brief](briefs/kjfk-tower.md); what holds for every model is in [the guide](README.md).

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
- **Ground at the origin:** 28.63 m below the ellipsoid with terrain flattening on. With it off the model stands 0.08 m higher. The eye is 89.90 m over the model either way. The manifest's `height` alone would put it at 89.62 and 89.54 m, still in the glass.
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
