# Brief: the two pushback tugs, second build

Issue TC3D-931 (Model the two pushback tugs). The owner saw the plain models and asked for more effort, photo references and more detail. This brief replaces the first one whole. The rulings are in [pushback-tug.md](../../plans/pushback-tug.md), the general look in the [look guide](../../scenery-art-direction.md).

- **Build:** `scripts/ground-vehicles/tugs.py`, run by `scripts/scenery/blender-job.ps1` through the gate as in the [modeller overlay](../../agents/modeller.md), with `--out .tmp/scenery/ground-vehicles`.
- **Output:** `src/renderer/public/tug-towbar.glb` and `src/renderer/public/tug-towbarless.glb`, written by a second run with `--no-build --install`, so that the file measured is the file installed.
- **Credit:** two lines in `CREDITS.md`: our own work, no third-party part.
- **References:** names in `code` without a path, such as `tmx150-side`, are pictures in `X:/dev/towercab-3d.wt/_kept/tug/refs/`; `refs.md` there lists page and licence. Open each before building its part.
- **Use of the references:** massing, proportions, where parts sit, typical details and colours of the class. Nothing is traced, no picture becomes a texture, none is committed, and no maker's cab outline, lamp group, lettering, logo or livery is copied.
- **Basis of the numbers:** sizes named after a picture were read by eye off it, scaled by the machine's known length, good to about 0.05 m. Figures from `ast1x-sheet-2` are the maker's. The rest is chosen here to fit both.

## What was wrong with the first models

| Fault | What real ones do |
|---|---|
| Tow-bar tug: cab in the middle of the body, a level box before and behind it. That is a pickup | The cab stands at one end, over the hitch, ahead of the front axle. Behind it lies one long low deck that falls to the rear (`tmx150-side`) |
| Low tug: both axles under the slab, thin wedges as arms. That is a flat car | The rear wheels stand at the ends of the arms, beside the aircraft's nose wheel (`ast2-above`, `ast1x-sheet-2`) |
| Low tug: the cab grows out of the bonnet across the full width | The cab is a narrow box of its own, with open platforms either side and its front down to the bumper (`ast1-front`, `ghh-front`) |
| A thick yellow line at mid height, like a car's trim | A thin line over the arches, or a coloured sill (`tmx150-side`, `tpx500-side`) |
| Plain hubs, windows as dark patches, smooth decks | Deep dished rims with nuts, windows in dark frames with a seat behind them, decks of plates and louvres |

## Fixed for both

- **Sizes:** 4.50 x 2.00 x 2.00 m and 9.50 x 4.50 x 1.65 m, everything included, mirrors and beacon too.
- **Look:** white body, dark glass and bumper, one yellow accent. No logo, letter, number or maker's mark, and nothing in their place.
- **Axes:** metres, Z up, `scale` 1. **x** runs along Blender +X, **y** to the left of it, **h** is over the ground. +X points away from the aircraft.
- **Origin:** the hitch on the ground, the middle of the nose wheel's axle, h 0.
- **Every node keeps an identity transform,** its geometry in the model's own coordinates. The app turns and moves nodes about the pivots below.
- **Both sides alike,** but for the driver's seat, steering wheel and wipers.

| File | Node | Pivot (x, y, h) | Moved by the app | Materials |
|---|---|---|---|---|
| `tug-towbar.glb` | `bar_head` | 0, 0, 0.36 | Stays | `body` |
| | `bar_tube` | 0.80, 0, 0.36 | Stretched along x | `body` |
| | `bar_eye` | 4.50, 0, 0.36 | Moved along x | `body` |
| | `tug` | 4.50, 0, 0 | Moved along x, turned | `body`, `glass`, `lamps`, `beacon` |
| | `wheels_front` | 6.05, 0, 0.38 | With `tug`, rolled about y | `body` |
| | `wheels_rear` | 8.05, 0, 0.38 | The same | `body` |
| `tug-towbarless.glb` | `tug` | 0, 0, 0 | Turned | `body`, `glass`, `lamps`, `beacon` |
| | `wheels_front` | 5.84, 0, 0.53 | Rolled about y | `body` |
| | `wheels_rear` | 0.34, 0, 0.53 | Rolled about y | `body` |
| | `gate_left` | -0.70, 1.12, 0.42 | Turned about h, 90 degrees outward to -X when the tug lets go | `body` |
| | `gate_right` | -0.70, -1.12, 0.42 | The same, mirrored | `body` |

- **Front** means the end with the white lamps: the hitch end of the tow-bar tug, the cab end of the low one.
- **Draw parts:** 9 and 8. Twenty tow-bar tugs are 180, a little more than one built-in B738 (145).
- **The bar's length L** runs from the nose wheel's axle to the hitch pin, 4.50 in the file. For another L, `bar_tube` is stretched by k = (L - 1.20) / 3.30, and `bar_eye`, `tug` and its wheels move by L - 4.50. L runs from 2.6 to 6.3.

## The tow-bar tug

**t** is the distance from the hitch pin, so x = 4.50 + t. Parts stand in the order in which they are read from afar.

### 1. Massing

| Part | Value | From |
|---|---|---|
| Side outline of the whole | High at the hitch end, low behind: roof h 1.86 to t 1.50, then side walls h 1.14, falling behind t 2.90 to 0.94 at t 4.34 | `tmx150-side` |
| Axles | t 1.55 and 3.55, a wheelbase of 2.00, a front overhang of 1.55 | `tmx150-side` measures 1.55, 1.99 and 0.95 |
| Tyres | 0.80 across, 0.26 wide, outer face at y 0.97, middle at h 0.38 | `tmx150-side` 0.74, `challenger150-side` 0.75; larger here, so that they read at 200 m |
| Cab | t 0.16 to 1.42, 1.60 wide: 0.20 narrower on each side than the body, so that it stands on it as a box of its own | `tmx150-pair` |
| Cab's underside | Rises toward the hitch, from h 0.24 at t 1.05 to 0.42 at t 0.16 | `tmx150-side` |
| Side walls | Two, y 0.80 to 0.98, t 1.02 to 4.38, foot at h 0.24 | `tld-rear-above` |
| Top edge of the side walls | Points (t, h): 1.02, 1.14; 2.90, 1.14; 3.30, 1.12; 3.70, 1.07; 4.05, 1.01; 4.34, 0.94, joined by a smooth curve | `tmx150-side` |
| Arches | Round, 0.96 across, dark inside, with a white lip 0.03 wide that stands out to y 1.00 | `tmx150-still-side` |

### 2. Cab

| Part | Value | From |
|---|---|---|
| Front plate | White, t 0.16, h 0.42 to 0.98, upright corners rounded at 0.15 m radius | `tmx150-still` |
| Windscreen | From t 0.20 at h 1.02 to t 0.40 at h 1.72; 1.36 wide, one pane, in a dark frame 0.05 wide | `schopf-front` |
| Corner posts | White, 0.09 wide outside the dark frames, leaning with the windscreen | `challenger150-front` |
| Door, each side | t 0.42 to 1.28, h 0.40 to 1.74, a groove 0.02 wide and 0.02 deep round it, a dark handle 0.14 long at h 0.94, two hinges at the front edge | `challenger150-side` |
| Door window | h 1.02 to 1.70, following the front post's lean, dark frame 0.04, one dark upright bar at t 0.95 | `challenger150-side` |
| Rear window | 1.30 wide, h 1.40 to 1.70 over the bonnet, down to 1.18 beside it | `tld-rear-above` |
| Lamp band | h 1.74 to 1.79, all round, 0.03 behind the roof's edge | The owner's ruling |
| Roof | h 1.79 to 1.83 at the edge, crowned to 1.86 in the middle; t 0.34 to 1.50, 1.60 wide; corners rounded at 0.12 m radius; one dark hatch 0.50 x 0.36, 0.02 proud | `tmx150-pair` |
| Beacon | On a dark foot 0.24 across, h 1.86 to 1.89, at t 1.25, y 0.45. Drum 0.20 across, h 1.89 to 2.00 | `challenger150-side` |
| Inside | Floor h 0.44, dark walls; two seats at y 0.36 and -0.36 with backs to h 1.42 and headrests to 1.60; dashboard t 0.42 to 0.62, top h 1.00; steering wheel 0.40 across, rim 0.04, at y 0.36, t 0.72, h 1.10, leaning 30 degrees | `tld-rear-above`, `challenger150-front` |

### 3. Deck behind the cab

| Part | Value | From |
|---|---|---|
| Bonnet, steel grey | y -0.36 to 0.36. Top points (t, h): 1.42, 1.38; 2.00, 1.34; 2.60, 1.24; 3.10, 1.17; 3.70, 1.10; 4.30, 0.98. Upper edges rounded at 0.05 | `tmx150-side`, `tld-rear-above` |
| Side decks, dark | y 0.36 to 0.80, 0.05 below the side walls' edge, each in three plates parted by grooves 0.02 wide | `tld-rear-above` |
| Louvres on the bonnet | Two fields of 6 slots at t 3.15 to 3.45, slot 0.03 wide, 0.02 deep, pitch 0.055 | `tld-rear-above` |
| Chequer plate | On the bonnet, t 3.50 to 4.20: rows of raised studs 0.06 x 0.02, 0.01 high, 40 in all, part of the bonnet's own shape | `tld-rear-above` |
| Tray | In the left side deck, t 1.55 to 2.35, 0.36 wide, rim 0.08 high, empty | `tld-rear-above` |

### 4. Ends

| Part | Value | From |
|---|---|---|
| Bumper at the hitch end | Dark, t 0.08 to 0.16, h 0.30 to 0.56, two halves from y 0.22 to 0.72, ends cut back at 45 degrees; yellow stripes on its face | `schopf-front` |
| Hitch jaw | Steel. A back plate 0.26 wide, h 0.24 to 0.62, t 0.13 to 0.16. Three plates 0.16 wide, t -0.035 to 0.14, front ends rounded: h 0.27 to 0.30, 0.42 to 0.45, 0.55 to 0.58 | `challenger150-side`, `tmx150-still` |
| Hitch pin | At t 0, 0.05 thick, h 0.23 to 0.62, with an upright ring 0.09 across on top | `tmx150-pair` |
| Rear plate | White, t 4.38, 1.76 wide, h 0.60 to 0.92 | `challenger150-rear` |
| Bumper at the far end | Dark, t 4.38 to 4.46, 1.70 wide, h 0.32 to 0.58, yellow stripes on its face | `tld-rear-above` |
| Second jaw | Two plates and a pin, t 4.40 to 4.50, h 0.34 to 0.56 | `tld-rear-above` |

### 5. What hangs on it

| Part | Value | From |
|---|---|---|
| Head lamps, two | Hitch end, y 0.58, h 0.80: dark housing 0.24 x 0.17 with a rim 0.03 deep, lens 0.13 across, face at t 0.14 | `challenger150-front` |
| Tail lamps, two | Far end, y 0.68, h 0.76: housing 0.20 x 0.14, lens 0.11 across, face at t 4.41 | `challenger150-rear` |
| Mirrors, one each side | Dark, 0.16 wide, 0.30 high, 0.07 deep, y 0.84 to 1.00, h 1.10 to 1.40, t 0.36 to 0.43, on an arm 0.04 thick from the front post | `challenger150-side` |
| Wipers, two | Dark, 0.03 wide, 0.50 long, 0.02 above the windscreen | `challenger150-side` |
| Step under each door | Dark tread with 5 cross ribs, t 0.34 to 1.00, y 0.80 to 0.97, h 0.30 to 0.36, on a white edge | `challenger150-side`, `tmx150-still-side` |
| Grab rail | One each side on the cab's rear post, upright, 0.04 thick, h 1.00 to 1.55, 0.05 off the post | `challenger150-still` |
| Louvre in the side wall | Behind the door, t 1.06 to 1.22, h 0.92 to 1.08, 4 slats | `tmx150-still` |
| Service panel | Between the arches, t 2.18 to 2.92, h 0.36 to 0.80, groove 0.02, two dark latches 0.09 x 0.05 | `challenger150-side` |
| Tie-down eyes | Two a side at h 0.32, t 2.08 and 3.02: a ring 0.09 across, 0.02 proud | Class detail, `jbt-above` |

## The bar

Level, its middle at h 0.36. Nothing of it over h 0.50, so the box and spring sit low.

| Node | Part | Value | From |
|---|---|---|---|
| `bar_head` | Tongue, steel | x 0.06 to 0.56, 0.08 wide, 0.10 high, with a groove along its middle so that it reads as two plates | `bar-b737-head` |
| | Two pins on it | Upright at x 0.18 and 0.44, 0.04 thick, up to h 0.46; the shear pin at 0.44 has a hexagon head | `bar-b737-head`, `bar-shear-still` |
| | Flange, yellow | x 0.56 to 0.61, 0.27 across, 8 bolt heads 0.03 across on its tug side | `bar-b737-head` |
| | Neck, yellow | x 0.61 to 0.84, 0.19 across | `bars-stored` |
| `bar_tube` | Tube, yellow | x 0.76 to 4.14, 0.15 across, 20 sides, nothing on it, since it is stretched | `bars-stored` |
| `bar_eye` | Sleeve, yellow | x 3.20 to 4.36, 0.19 across, two dark clamps 0.06 wide at x 3.32 and 3.72 | `bars-stored` |
| | Flange, yellow | x 4.36 to 4.40, 0.27 across, 8 bolt heads on its aircraft side | `bars-stored` |
| | Eye, steel | A ring round the pin, 0.18 across, hole 0.07, h 0.335 to 0.385, on a short neck from the flange | `bars-stored` |
| | Transport wheels | Two, 0.30 across, 0.08 wide, at x 3.45, y 0.30 either side, middle at h 0.18, so 0.03 off the ground | `bar-decoupling-4`: the wheels hang free while hitched |
| | Their frame, dark | An A of two arms 0.05 thick from the clamp at x 3.72 down to an axle 0.04 thick | `bar-neo-still` |
| | Spring, steel | Beside the sleeve at y 0.13, h 0.42, x 3.40 to 3.80, 0.06 across, 8 rings | `bars-stored` |
| | Pump box, dark | x 3.86 to 4.06, 0.14 wide, h 0.44 to 0.50, its lever laid flat along the sleeve | `bars-stored` |

**The fittings sit on `bar_eye`, not in the bar's middle,** because the tube between is stretched and would squash them. At L 2.6 the tube still shows from x 0.84 to 1.30.

## The towbarless tug

### 1. Massing

| Part | Value | From |
|---|---|---|
| Extent along x | -0.75 to 8.75 | The owner's size |
| Axles | x 0.34 and 5.84, a wheelbase of 5.50; 1.09 behind the rear one, 2.91 ahead of the front one | `ast1x-sheet-2`: 5.50, 1.09, 2.90 |
| Tyres | 1.10 across, 0.44 wide, outer face at y 2.20, middle at h 0.53 | `ast1x-sheet-2`, code 17.5-25: 0.44 wide and about 1.4 across. Smaller here, so that the mudguard stays under h 1.20 |
| Slot | Open at the back and the top, 2.20 wide, from x -0.75 to a front wall at x 1.15 | The first brief |
| Low arms | x 1.04 to 2.55, y 1.66 to 2.22, reaching in to y 1.05 from x 1.15 on; top at h 0.90, foot at h 0.22 | `ast2-above` |
| Rise | Top edge from h 0.90 at x 2.55 to 1.30 at x 3.40, a straight slope | `ast2-above`, `ast1x-sheet-2` |
| Side housings | y 1.05 to 2.22, x 3.40 to 6.85, level top at h 1.30, outer upper edge bevelled 0.06 | `ast1x-sheet-2` |
| Front arches | Round, 1.24 across, dark inside, with a dark surround 0.08 wide | `ast1x-sheet-1` |
| Centre deck | y -1.05 to 1.05, sunk between arms and housings: h 0.70 at x 1.15, 0.86 at x 2.60, 0.95 at x 2.90, then level to x 6.90 | `ast2-above` |
| Cab | x 6.98 to 8.62, 2.10 wide, clear of the housings by 0.13 | `ast1x-side-still` |
| Platforms | Either side of the cab at h 0.36 to 0.42, x 6.85 to 8.62, out to y 2.22 at x 7.40 and 1.90 at x 8.62 | `ast1-front`, `ghh-front` |

### 2. The holding end

| Part | Value | From |
|---|---|---|
| Rubber mudguards | Dark, over each rear wheel: inner radius 0.62, 0.04 thick, y 1.73 to 2.25, from level with the axle in front to 15 degrees below it behind, close to the lamp box; edge rolled 0.03 | `ast2-above`, `jbt-above` |
| Inner beams, steel grey | y 1.10 to 1.66, x -0.62 to 1.15, h 0.20 to 0.72 | `jbt-above` |
| Stub axles | Part of `tug`: 0.24 across, from the beam to the wheel, y 1.66 to 1.78 | `jbt-above` |
| Lamp boxes at the arm ends, white | x -0.73 to -0.36, y 1.22 to 2.20, foot at h 0.24, top sloping from h 0.92 at the wheel to 0.80 at the end; a striped band h 0.26 to 0.40 on the end face | `jbt-a380`, `ast3-night` |
| Rams, one on each beam | Barrel, steel, 0.12 across, x 0.25 to 1.10, y 1.36, h 0.80; bright rod 0.06 across, x -0.50 to 0.25, running into the lamp box; an end block 0.16 at the front end | `jbt-above` |
| Hoses | Two a side, dark, 0.05 thick, 8 sides, an S from the ram's front end to the slot's front corner | `cradle-closed` |
| Scoop | Dark, on the slot's front wall, a plate leaning from x 1.02 at h 0.12 to x 1.13 at h 0.50, 1.50 wide, with 6 upright ribs | `cradle-night` |
| Two pads over it | Yellow, 0.42 wide, 0.12 thick, at y 0.36 either side, h 0.55 to 0.68, x 1.03 to 1.15 | `cradle-night` |
| Gates | From the hinge to y 0.04. Hinge barrel 0.10 across, h 0.22 to 0.62; beam h 0.34 to 0.50; plate from y 0.80 to 0.04, h 0.24 to 0.62. All of it between x -0.75 and -0.68 when closed, but the barrel. Steel grey, one striped band on the plate's outer face | `cradle-closed`, `jbt-a380` |
| Hinge recess | In the arm's inner corner, 0.11 along x and 0.10 along y, for the gate's full turn | Worked out by the modeller |

### 3. Cab

| Part | Value | From |
|---|---|---|
| Front | White, from h 0.50 to 0.84, x 8.62, corners rounded at 0.15 m radius | `ghh-front` |
| Windscreen | From x 8.58 at h 0.88 to 8.36 at h 1.41, 1.80 wide, one pane, dark frame 0.05 | `ast1x-push` |
| Window surround | The window belt, posts included, dark from h 0.86 up to the lamp band; the front corner posts 0.08 | `kalmar-tbl180` |
| Door, each side | x 7.20 to 8.10, h 0.46 to 1.42, groove 0.02, window from h 0.88 to 1.38, one upright bar, a handle | `kalmar-tbl180` |
| Quarter window | Ahead of the door, following the windscreen's lean | `kalmar-tbl180` |
| Rear window | 1.70 wide, h 1.02 to 1.40, looking down the centre deck | `jbt-above` |
| Lamp band; roof | h 1.43 to 1.48; h 1.48 to 1.52 at the edge, crowned to 1.55; roof x 7.00 to 8.46, 2.10 wide, one dark hatch 0.60 x 0.40 | `ast2-above` |
| Beacon | At x 7.30, y 0, on a foot 0.26 across, h 1.55 to 1.57. Drum 0.22 across, h 1.57 to 1.65 | The first brief |
| Inside | Floor h 0.46; two seats with backs to h 1.18 and headrests to 1.34; dashboard top h 0.86; steering wheel as in the other tug, at y 0.45, x 8.00, h 0.94 | `ghh-front` |

### 4. Decks, sides and front

| Part | Value | From |
|---|---|---|
| Centre deck plates | Six plates two by three, parted by grooves 0.03 wide at x 2.60 and 4.60: the two that slope up from the slot steel grey, the four behind dark | `ast2-above`, `jbt-above` |
| Hatch on the deck | Dark, x 3.60 to 4.60, y -0.35 to 0.35, 0.04 proud, upper edge bevelled 0.02, with two sunk lift handles | `ast2-above` |
| Louvres on top of each housing | 8 slots, 0.70 long, 0.04 wide, pitch 0.08, at x 3.70 to 4.30, so midway between the grooves at 3.40 and 4.60 | `ghh-front`, `ast1x-sheet-1` |
| Louvre in each housing's front face | At x 6.85, y 1.25 to 2.00, h 0.80 to 1.14, 6 slats | `ast1x-push` |
| Side panels | Grooves 0.02 wide at x 1.90, 2.55, 3.40 and 4.60 and one level groove at h 0.72; four latches a side; one slat field x 3.60 to 4.40, h 0.80 to 1.10, 6 slats | `ast1x-sheet-1`, `ast3-night` |
| Yellow sill | Each side, h 0.22 to 0.34, x 1.04 to 5.12 and 6.56 to 6.85 | `tpx500-side` |
| Platform floor | Dark grating: ribs 0.03 wide, pitch 0.09, 0.02 high, on the plate; a striped edge 0.06 high round the outside | `ast1-front`, `kalmar-tbl180` |
| Hoop rail | One each side at the platform's rear, dark, 0.05 thick, from h 0.42 to 1.15, 0.45 long, at y 2.10 | `ast1-front` |
| Bumper | Dark, x 8.63 to 8.75, 3.80 wide, h 0.24 to 0.50, yellow stripes on its face, one small two-plate jaw in the middle, flush with x 8.75 | `ast1x-push` |
| Head lamps, two | Each in a dark upstand that grows out of the bumper: x 8.58 to 8.72, y 1.15 to 1.75, h 0.48 to 0.81, upper outer corner cut off by 0.12. Lens 0.18 across at y 1.45, h 0.65, face at x 8.72, rim 0.03 deep | `ast1-front`, `ast2-above` |
| Tail lamps, two | On the lamp boxes, y 1.90, h 0.66, lens 0.14 across, face at x -0.745, dark rim | `jbt-a380` |
| Mirrors | Dark, 0.20 wide, 0.36 high, 0.08 deep, y 1.55 to 1.75, h 1.02 to 1.38, x 8.20, on an arm 0.05 thick from the front post | `ghh-front` |
| Wipers, two; tie-down eyes, two a side | As in the other tug; eyes at h 0.30, x 2.20 and 4.60 | `ast1-front` |

## Wheels, both tugs

They turn, so the hub must show it (`challenger150-front`, `ast2-above`, `tpx500-side`). One wheel, made once and scaled:

- **Tyre:** 32 segments, rounded shoulders, two grooves 0.02 wide and deep round the tread. No tread blocks: at 30 m they are one pixel.
- **Rim:** steel, 0.52 of the tyre's height across, sunk 0.09 m behind the sidewall, with a raised pale edge 0.02 wide.
- **Hand holes:** five round dark holes in the rim's disc, each 0.08 of the tyre's height across, sunk 0.02. They show the turning at 30 m.
- **Hub:** a drum 0.20 of the tyre's height across, standing out to 0.02 m behind the sidewall, with 8 six-sided nuts 0.035 across round it.
- **Nothing on a wheel stands outside the tyre's outer face,** and everything but holes and nuts is round about the axle. Tyres reach h -0.02; nothing else does.

## Materials

Four, single-sided, no images. Colours are sRGB; write them linear.

| Material | Used on | Base colour | Roughness | Metallic | Emissive |
|---|---|---|---|---|---|
| `body` | Everything not below | White, times the vertex colour | 0.95 | 0 | None |
| `glass` | Cab panes | `#161C20`, alpha 0.60, alpha mode `BLEND`, `specularColorFactor` 2 | 0.12 | 0 | None |
| `lamps` | Head and tail lenses, lamp band | 0.60 grey (linear), times the vertex colour | 0.40 | 0 | 1, 1, 1 |
| `beacon` | The beacon's drum alone | `#E88A1A` | 0.40 | 0 | 1.0, 0.45, 0.05 |

| Paint on `body` | Colour | On |
|---|---|---|
| White | `#DEDFDD` | Body, cab, roof, arms, lamp boxes |
| Dark | `#3A3C3E` | Bumpers, frames, arches, deck plates, mudguards, mirrors, wipers, inside of the cab |
| Tyre | `#2D3034` | Tyres, steering wheel, hoses |
| Steel grey | `#7F858A` | Bonnet, the low tug's two sloping deck plates, beams, gates, jaws, rams, rims, dashboard |
| Pale metal | `#9EA3A6` | Rim edges, nuts, ram rods, pins, spring |
| Yellow | `#E0A81C` | Bar, thin line, sill, stripes, cradle pads |

- **Tow-bar tug's thin line:** yellow, each side, h 0.90 to 0.96, t 1.30 to 4.10, unbroken above the arches.
- **Stripes:** yellow on dark at 45 degrees, each 0.18 m wide, as faces cut into the part's own surface.
- **Panes** are one face each, looking outward, sunk 0.02 in their frames. They are left out of the open-edge check.
- **Vertex colours are the paint only.** Soft darkening is allowed under the body, in arches, slot and louvres, never below 0.75 of the paint. No painted sun, dirt or wear, and nothing at the ground, since the tug moves.

**Why the glass is see-through.** In every photo the light behind the cab, a seat back and the steering wheel make it a cab, not a painted block. It costs no draw part: the panes are one already, and the inside is `body`.

At alpha 0.60 two panes in a row let 16% of the background through, so the glass stays dark, as the owner ruled. The look guide's rule against it protects the controller's own view and panes that sort wrongly; here all panes share one tint, so their order hardly shows.

**If the app draws it wrongly** (panes gone while the tug fades, or no reflection), `glass` goes back to `OPAQUE`. That is one value in the script, and the inside may stay.

## Lamps and beacon

By day nothing glows. Values are linear light.

| Light | Vertex colour |
|---|---|
| Head lamps, white | 0.90, 0.756, 0.576 |
| Tail lamps, red | 0.80, 0.04, 0.016 |
| Lamp band, warm | 0.35, 0.294, 0.224 |

- The material's emissive is plain white; TC3D-933 (Light the tugs' lamps and beacon at night) multiplies it by the vertex colour. The script adds the same link for its own stills.
- The beacon is a closed, smooth, slightly domed drum. The app finds it by its material's name and flashes it. No animation in the file.

## Triangles

About 34 bytes a triangle, by the modeller's measure of the first build, so 15,000 are about 510 KB, under the limit of 600 KB. A part may go over its line while the whole stays under the limit. When short, cut from the bottom of the detail list.

**Tow-bar tug**

| Part | Triangles |
|---|---|
| Four wheels, tyre, rim, hub, nuts (1,050 each) | 4,200 |
| Body shell: side walls, arches, front plate, rear plate, underside, shut lines | 2,300 |
| Cab: posts, roof, doors, window frames, floor | 1,500 |
| Glass | 120 |
| Seat, steering wheel, dashboard | 700 |
| Bonnet, deck plates, louvres, tray | 900 |
| Hitch jaws and pins, both ends | 500 |
| Lamp housings, lenses, lamp band | 500 |
| Mirrors with arms | 350 |
| Wipers, handles, latches, tie-down eyes | 350 |
| Steps and grab rails | 250 |
| Beacon and foot | 180 |
| Bar, all three nodes | 1,650 |
| **Aim** | **13,500** |
| **Limit** | **15,000** |

**Towbarless tug**

| Part | Triangles |
|---|---|
| Four wheels (1,050 each) | 4,200 |
| Side housings, arches, louvres, shut lines | 2,500 |
| Arms, inner beams, lamp boxes, slot walls | 1,200 |
| Rubber mudguards | 450 |
| Cab: posts, roof, doors, window frames, floor | 1,300 |
| Glass | 120 |
| Seat, steering wheel, dashboard | 700 |
| Centre deck plates | 450 |
| Cradle scoop, pads, two gates | 750 |
| Rams and hoses | 550 |
| Platforms and hoop rails | 450 |
| Bumper, hitch, lamp boxes, lenses, lamp band | 600 |
| Mirrors with arms | 300 |
| Wipers, handles, latches, tie-down eyes | 300 |
| Beacon and foot | 150 |
| **Aim** | **14,020** |
| **Limit** | **15,000** |

## Detail, by what it gives

At 30 m, the follow view, one metre is 55 pixels, so 0.02 m is one pixel. "Shows to" is where the part's smaller side falls to about two pixels.

| Detail | Triangles, a tug | Shows to |
|---|---|---|
| Window frames, posts and the dark belt | 500 | 40 m; as a dark block to 600 m |
| Dished rims with hand holes | 1,400 | 100 m |
| Mudguards, deck plates, bonnet | 900 | 400 m |
| Mirrors | 300 to 350 | 130 m |
| Bumper stripes | 150 | 150 m |
| Seats, dashboard, steering wheel | 700 | 100 m |
| Louvres, grating | 400 | 30 m |
| Lamp housings with rims | 300 | 100 m |
| Rams, hoses | 550 | 50 m |
| Jaws, pins, flanges | 500 | 40 m |
| Steps and rails | 250 to 450 | 40 m |
| Grooves, latches, handles | 400 | 16 to 40 m |
| Wipers | 60 | 25 m |
| Nuts, bolt heads | 600 | 30 m |
| Studs, tie-down eyes | 350 | 20 m |

**Calm at 200 m.** There one metre is 8 pixels.

- White, dark and yellow stay in large areas: white sides without small dark parts but the louvres, dark decks, one yellow line or sill.
- Grooves, louvres and grating are relief in the surrounding paint, darkened to 0.75 at most, never black lines on white.
- Rails and arms are 0.04 to 0.05 m thick and dark in front of dark parts where they can be.
- Two frames from a tower, the camera moved 1 m, show no crawling stripes, slats or rails. Stripes that crawl are first made 0.24 m wide, then cut to half their contrast.

## Geometry

- Shapes that face the same way lie 0.02 m or more apart, or are one shape. Relief finer than that is part of the body's own surface.
- Bevels 0.02 to 0.05 m on the long edges of body, cab and housings.
- **A new helper in `scripts/ground-vehicles/`** makes what the shared ones cannot: the crowned roof (rise 0.03, 6 strips each way), the falling side wall and bonnet (the points above, 10 strips), rounded cab corners (radius 0.12 to 0.15, 4 segments), the mudguard (16 segments).
- The wheels are closed shapes of their own. Between tyre and arch stay 0.04 m or more, all round.

## What may not happen

| Rule | Measure |
|---|---|
| The bar stays under a nose whose underside is 1.5 m up | All three bar nodes at h 0.50 or lower |
| The tow-bar tug stays 0.4 m ahead of the nose tip | Nothing of `tug` under t -0.035, which only the jaw's tips and the pin reach |
| The cab, now at the hitch end, keeps clear when the tug turns | With the tug turned 40 degrees about the pin on a straight bar, nothing of it over 0.40 m nearer to the aircraft than the pin |
| The low tug fits under a wide-body's nose | Highest point 1.65; everything at x under 1.42 at h 1.20 or lower |
| The nose wheels never touch the slot, up to 60 degrees | An empty upright cylinder of radius 1.00 round the origin, gates open, from h 0 up |
| Opened gates let the wheels out | With both gates at 90 degrees, a clear lane 2.10 wide from the slot to x -1.80 |
| Tug and bar bend without meeting | No contact but eye, pin and jaw, at 0, 30 and 60 degrees each way, transport wheels included |
| The stretched bar never opens a gap | At L 2.6, 4.5 and 6.3 both tube ends lie inside neck and sleeve |
| A wheel turns freely | At eight angles of a turn no contact with arch, mudguard or beam |

**Accepted:** with the gates closed, a B777's pair of wheels touches the plate from about 16 degrees between wheels and tug, worked out from wheels 1.09 m across and 0.42 m wide. It happens only on models whose nose wheel cannot steer, and dark meets dark.

**Not covered:** beyond 40 degrees the cab's corner passes the plane of the nose tip, by 0.12 m at 60 degrees, 0.7 m to the side. Real noses are round there; the app's stills with a CRJ7 are the check.

## Stills

Blender stills judge shape and faults, not final tone. **Each still in the first table is laid beside its photo in one picture,** at the same size. The aim is the same kind of machine, not the same machine.

**Stand-ins,** rendered, never exported: grey apron `#A9A69D`, nose wheels as dark cylinders on a leg, the nose as a plain block.

| Set-up | Nose block | Nose wheels |
|---|---|---|
| **N**, narrow, L 4.50 | x -6.0 to 4.10, 3.8 wide, h 1.5 to 5.0 | 0.68 across, 0.20 wide, middles at y 0.22 |
| **S**, short nose, L 2.60 | x -6.0 to 2.20, 2.7 wide, h 1.5 to 4.0 | 0.46 across, 0.12 wide, middles at y 0.14 |
| **W**, wide, towbarless | x -6.0 to 5.90, 6.0 wide, h 2.6 to 8.0 | 1.09 across, 0.42 wide, middles at y 0.36 |

| Still beside a photo | Photo | Camera |
|---|---|---|
| A. Tow-bar tug and bar, side | `tmx150-side` | Without perspective, 9 m wide, from -y |
| B. Tow-bar tug, front quarter | `challenger150-front` | Eye 1.5, -5.5, 1.7; target 6.3, 0, 0.9; 40 degrees |
| C. Tow-bar tug, rear from above | `tld-rear-above` | Eye 12.5, -3.5, 4.5; target 6.6, 0, 0.8; 40 degrees |
| D. Bar's head at the wheel | `bar-b737-head` | Eye 2.0, -1.6, 1.4; target 0.45, 0, 0.35; 40 degrees |
| E. Bar's wheels, spring and eye | `bars-stored` | Eye 3.0, -2.2, 1.3; target 4.0, 0, 0.35; 40 degrees |
| F. Low tug, side and above | `ast2-above` | Eye 7.5, -11, 7.5; target 4.0, 0, 0.6; 45 degrees |
| G. Low tug, cab end | `ast1-front` | Eye 13.5, -4.5, 1.9; target 7.6, 0, 0.8; 40 degrees |
| H. Low tug, holding end, no aircraft, gates open | `jbt-above` | Eye -4.5, -4.5, 3.8; target 1.0, 0, 0.5; 45 degrees |
| I. Low tug, gates closed on the wheel | `cradle-closed` | Eye -3.2, 0.4, 1.3; target 0.3, 0, 0.5; 50 degrees |
| J. One wheel of each tug | `challenger150-still` | 1.5 m off its hub, 40 degrees |

| Other still | Set-ups | Camera | Light |
|---|---|---|---|
| 1. Follow view | N, S, W | Eye 18.6, -23.4, 2.6; target 6.9, 0, 2.2; 46 degrees; 1200 x 675 | Day: sun turned -75, 42 up |
| 2. Near view, the one the owner judged | N, W | Eye 15, -15.5, 4.2; target 4.6, 0, 1.35; 40 degrees | Day |
| 3. Side, front, back, plan | Each tug alone | Without perspective, 10 m wide | Day |
| 4. Clearance, side on | N, S, W | Without perspective, 14 m wide, block see-through | Day |
| 5. Bent: bar 30 degrees, tug 30 more | N, S | As 1, and straight down 14 m wide | Day |
| 6. Turned 60 degrees; gates open at 0 | W | The same | Day |
| 7. Longest bar, L 6.30 | N, block to x 5.90 | As 1 | Day |
| 8. Wheels at 0 and 36 degrees | N, W | As 1 | Day |
| 9. From the tower, 200 m, 600 m, 1 km, 2 km | N, W | Eye 60 m up, bearing -55 degrees from +X; 480 x 270 px, 16.4 degrees | Day |
| 10. Low sun, ahead and behind | N, W | As 1 | Sun 8 degrees up |
| 11. Night, beacon on and off | N, W | As 1 and 2 | Night |
| 12. Night from the tower, 200 m and 1 km | N, W | As 9; at 200 m also from bearing -125 degrees without the nose | Night, beacon on |
| 13. Before and after | N, W | Still 2 beside `X:/dev/towercab-3d.wt/_kept/tug/final-stills/2_near_N.png` and `2_near_W.png` | Day |

**In the app,** once TC3D-932 (Draw the tug at the nose, and turn the nose wheels with it) can place them: B738, A320, CRJ7 and B77W, straight and at 30 degrees, noon, low sun and night, at 30 m, 200 m and 1 km, and one frame in mid-fade for the glass.

## Gates

On each GLB read back from disk, written to a JSON file, beside `measure.standard` with its `flicker`.

| Check | Tow-bar tug | Towbarless tug |
|---|---|---|
| Triangles; file size | 15,000; 600 KB at most | The same |
| Nodes | Exactly the six of the table | Exactly the five |
| Draw parts | 9 | 8 |
| Images; materials | 0; exactly `body`, `glass`, `lamps`, `beacon` | The same |
| Alpha mode | `BLEND` on `glass` alone | The same |
| Node transforms; animations; skins; required extensions | 0 | 0 |
| Double-sided, open edges (panes left out), inward shapes, zero-area faces, planes closer than 0.02 m | 0 | 0 |
| Extent of `tug`, x, within 0.02 | 4.465 to 9.00 | -0.75 to 8.75 |
| Extent, y, within 0.02 | 1.00 either side | 2.25 either side |
| Extent, h, within 0.02 | -0.02 to 2.00 | -0.02 to 1.65 |
| Left and right alike, inside of the cab and wipers left out | Within 0.01 m | Within 0.01 m |
| Each row of "What may not happen" | Met | Met |
| Lowest point but the tyres | `tug` 0.20 or higher; bar 0.03 or higher | 0.10 or higher |
| Wheels' axles, within 0.01 | At their pivots | At their pivots |
| Head lamps; tail lamps; beacons | 2; 2; 1 | 2; 2; 1 |
| Emissive on `body` and `glass` | 0 | 0 |
| Pieces of a node that touch nothing | 0 | 0 |
| Centre deck under the top of arm or housing beside it, x 1.15 to 3.40 | None | 0.03 or more |
| Yellow, as a share of the painted area seen from the side, bar left out | 12% at most | 12% at most |

**On the stills**

- No level white face over L* 83 in still 10.
- The cab's glass in still 1 measures L* 15 to 40, and 35 or more below the white beside it.
- In still 9 at 200 m the bar is an unbroken line, and nothing crawls between two frames.
- In stills A to J nobody can name the maker.
- Asked cold what still 2 shows, a person says an airport tug, not a pickup or a car. The art review puts that question to a fresh reader.

**Prove the gates by breaking:** a gate left closed in the lane test; the roof 0.10 m higher; the sleeve left behind at L 6.3; the transport wheels 0.40 m nearer to the pin; a wheel 0.05 m off its pivot; the beacon without its material's name. Each must fail its own gate. The deck's gate failed on the build before it, where the deck stood 0.04 m over the arm.

## As built, where a figure differs

| Part | Brief | Built | Why |
|---|---|---|---|
| Hitch-end lens faces | t 0.14 | t 0.115 | The housing's floor keeps 0.02 m from the cab's front |
| Windscreen, tow-bar tug | 1.36 wide | 1.32 | Its frame ends where the corner posts begin to turn |
| Door, tow-bar tug | Straight to t 1.28 | Steps back to t 0.99 under h 0.985 | The side wall covers the rest |
| Rear plate | 1.76 wide, t 4.38 | 1.59 wide, t 4.355 | It stands between the side walls, not in one plane with their ends |
| Studs on the bonnet | 40 | 20 | Triangles; the last item but one on the detail list |
| Wheel nuts | 0.035 across | 0.025 and 0.034 | Scaled with the wheel, so that they keep 0.02 m apart |
| Mudguards | From y 1.73 | From y 1.69 | They meet a steel plate behind the wheel, which carries them |
| Tail lenses, low tug | x -0.745 | x -0.735 | Their rim stands at x -0.755 |
| Side alike | All but driver's things | Also but the beacon, the tray, the bar's spring and pump | Their own rows put them on one side |
| Lamp boxes, low tug | End at x -0.73 | x -0.685 | Lens and rim stand out to x -0.755. The top still falls to h 0.80 at the end |
| Hatch on the deck | x 3.60 to 4.60 | x 3.55 to 4.55 | Its edge would lie in the groove at x 4.60 |
| Fault "transport wheels" | 0.40 m nearer | 0.70 m nearer | At 0.40 m they still pass the bumper |

**Added:** a steel plate behind each rear wheel of the low tug, a sun visor in the tow-bar tug, and one shallow panel groove in the front of each cab.

## The modeller's choice

- Bevel widths and segment counts within the ranges above; how grooves, arches and recesses are cut.
- Where the soft darkening goes, and the curve between given points.
- Shapes of latches, handles, seats, hinges, lever and end blocks, plain and unlike any one maker's.
- Any detail's place by up to 0.05 m where two parts would meet. Not free: sizes, axles, tyre sizes, node names and pivots, paints, and every row of "What may not happen".

**Left out:** driver, number plates, antennas, fire extinguisher, cones, chocks, stickers, cables to the aircraft, chains, exhaust, dirt. **Floats free:** the bar's nodes, wheels and gates against `tug`. Nothing else.

## What this changes elsewhere

- **TC3D-932:** rolls four wheel nodes and turns two gates about the pivots above.

## Not confirmed

- **No film was watched.** YouTube asked for a sign-in, so only its open preview stills were used. How a gate moves is read off stills.
- **The tow-bar tug's sizes** are read off photos, since the maker gives only length, width and height.
- **See-through panes on a fading model** were not tried in the app.

## Decided by the owner

Chosen from stills of both ways, and the only look the scripts build.

- **One can look into the cab,** through dark tinted glass, with seats and a steering wheel behind it.
- **Yellow and dark warning stripes** on the bumpers, the low tug's platform edges, lamp boxes and gates only.
- **The yellow on the sides** is a thin line over the arches of the tow-bar tug and a yellow sill on the low one. The thick line at mid height made them look like cars.
- **Steel grey is the fourth tone,** on bonnet, rims, beams, gates and the low tug's two sloping deck plates.
