# KDEN: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kden.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/kden/tower.py`: 11,500 triangles, 1.3 MB, 11 materials, 5 images. Its [brief](briefs/kden-tower.md) holds the sizes, and the [corrections](briefs/kden-tower-corrections.md) made after its two reviews win over it.

### Measuring the real tower

- **The outline fits all three solved photos.** Laid over them as a red line (June 2026, December 2016 and September 2025), shaft, flare, collar and cab lie within a pixel or two.
- **Look for the level joints on the flare too.** The photo of 11 December 2016 shows two faint ones at about 76.7 and 80.4 m, which is the shaft's own spacing carried on upward. The pale mark on the south side fills the panel between them.

### Building it

- **Shaft, flare, collar and cab are one closed shape.** The walkway's inner edge is the cab's foot, and the roof deck closes the top. With no cap anywhere inside, the view is clear from the real eye and also from 3.7 m lower, where terrain flattening off puts it.
- **A line that repeats every fifth tile goes on the sheet, not into the mesh.** A row of faces 0.06 m high would come and go at a distance. A band of wall 0.6 m high is drawn on the trim sheet instead, copied from the tile's own rows, inside a strip of plain concrete wide enough for the renderer to shrink. The seam does not show at any distance. The band belongs to `pale_trim`, which has the concrete's roughness and reflection, so it costs no material.
- **Draw a wall's tile lighter than its paint when something on it must be lighter still.** A vertex colour cannot go over 1. The tile is the paint divided by 0.91 and every face is shaded back by that, which leaves room for the pale mark.
- **Give uneven courses one tile each.** The base wall's level joints stand 1.2 to 2.2 m apart. The wall is cut at every joint and `base_uv` counts one tile for each course, so the lines fall right with no new texture. A joint is then drawn thinner on a low course than on a high one.
- **Give uneven panels half a tile each.** The plant block's joints stand 1.24 to 1.35 m apart, under the louvre posts. Each piece of its foot counts the tile by its own number, half a tile a piece, not by metres, and every joint measured within 0.01 m of its post. The line scales with the piece: it is 0.03 m wide here, against 0.06 m on the main wall's panels of 2.43 m.
- **Measure a wall that stands behind another by rays that start 1 cm in front of it.** Started outside, they stop at the yard's walls; so started, they read the foot from corner to corner.
- **The second round moved almost nothing.** Only the roof box's 12 triangles had moved, and only the texture of the plant block's foot had changed; the images were the same bytes. Stills before and after, drawn on one builder, then only confirm it.
- **Build a wall that steps down as one closed shape.** The yard's eastern wall drops from 3.4 to 1.6 m in one plane. Two boxes end to end would overlap in that plane, or share corners, which the check for open edges reads as one badly joined shape (worked out from the checks, not tried).
- **End a thin bar 2 mm inside the surface of the one it meets.** Run to the other's middle, some of the antenna frame's bars would lie within the 0.02 m that the flicker check allows (worked out, not tried). Ended so, all pass.
- **Let the bars over the glass follow the line from the eye.** The ceiling's edge lies well inside the fascia, so each mullion runs on to it as a second bar. Moved straight inward, that bar showed a kink; moved toward the axis, it looks like one bar from the eye.
- **A ray test for such a bar aims at the bar itself,** not at the fascia behind it, and a little beside its middle: along the middle it runs on the edge between two triangles and finds nothing.

### In the app

The app has since given the shaded sides of models more light. Every L\* and C\* below was read in the old light, unless its line says "new light". The [corrections page](briefs/kden-tower-corrections.md#measured-again-once-scenerys-daylight-changes) has the readings in the new light, and no surface needed a new colour.

- **The two grounds,** above sea level at the tower: **1632.15 m** with terrain flattening on (the brief worked out 1632.2) and **1636.08 m** with it off (about 1635.9). At `height` 69.6 the eye stands 92.85 m and 88.92 m up in the model.
- **The concrete's colour came out as worked out:** `#D0C0B3` measures L* 63, C* 7.4 on the south face at noon, against L* 60, C* 8.5.
- **The same model has two colours, and the load of the app decides which.** In three of five loads the shaft measured C* 7.4 and the radome 1.2; in the other two everything stood under a bluer sky light, with the shaft at C* 5.3, the radome at 3.7 and the base glass at L* 33 instead of 25. Take the readings of one load together, and compare two builds on several loads.
- **What a joint costs in L\* at a true 300 m** (1920 px wide, 60 degrees, 5.5 pixels a metre), south face at noon. A strong line 0.06 m wide drops 3.2 to 3.6 in `#A0968B` (3.7 in a third load of the app), over the look guide's 3, and 2.6 to 3.0 in `#A99F94`, which is built. In the new light the built line drops 2.98 at most. The 6 to 8 of the first build was a darker line, `#7E756C`, seen at 42 degrees.
- **An upright joint costs less:** 0.04 m wide at 0.88, it drops 0.5 to 1.4 in the same view, about 1.1 on average, which the second review accepts as it is. The plant block's, 0.03 m wide, drop 0.4 to 0.8 (new light) and do not crawl at 1 km when the camera moves 1 m.
- **Read a joint against the mean of both its sides,** 2 to 4 pixels away. Panels differ by up to 2 L\*, as much as an upright itself costs, so one side alone misleads.
- **Louvres of roughness 0.60 come out lighter than the sum in the look guide,** as KLAX's satin body did: `#8E9295` measured L* 52 where the sum gives 42. `#777B7E`, worked back from that one reading, gives 45, and 46 to 47 in the new light.
- **`cab_metal` on a sunlit south face stands at L\* 28.5** (new light, noon, 70 m): the front of the roof box, which was at 44 in the louvres' grey. It now reads as a low dark box and no longer breaks the roof line at 300 m.
- **The ceiling 0.60 m behind the fascia is clean.** No dashes were seen on the fascia at 40 m, 300 m or 1 km.
- **Whips 0.06 m thick come and go at 1 km.** At the default 60 degree view they are a tenth of a pixel wide: with the camera moved 1 m, they show in one still and not in the other. The review keeps them so: thick enough to hold, they would look wrong at 40 m. The antenna frames, 0.06 to 0.10 m thick, do the same, and the second review exempts them too.
- **The mast of each frame shows from the cab** when the controller looks about 24 degrees or more down to the east or west. The real collar hides it, but the model's is not drawn from inside. The review accepts it: an inner face on the collar would hide the gates as well.
- **The roof hatches can glint white,** but only from more than 50 degrees above them, by the review's angles. That is the sun in sloped glass, not paint.
- **Shadows on small parts are ragged at 40 m.** Those of whips and lamps on the radome and the penthouse have stepped edges. That is the app's shadow map, not the mesh.

### Still open

- **The low deck's west side.** Its columns and back wall are built like the east's, with plain concrete behind them. The corrections call them an estimate.
- **The plant block's joints on its east and west faces** follow the louvre posts as on the south. The corrections call them an estimate.
- **A faint pale shape above the roof box** in the photo of June 2026 is not identified and is left out.
- Whether the red lamps flash, and what the north side looks like.
