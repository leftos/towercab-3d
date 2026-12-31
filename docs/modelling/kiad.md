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
