# Brief: the two pushback tugs

Issue TC3D-931 (Model the two pushback tugs). Two small vehicles the app draws at the nose of an aircraft being pushed back. The rulings are in [pushback-tug.md](../../plans/pushback-tug.md); the general look is the [look guide](../../scenery-art-direction.md), written for buildings, so this brief says where a vehicle differs.

- **Build:** one script, `scripts/ground-vehicles/tugs.py`, run by `scripts/scenery/blender-job.ps1` through the gate as in the [modeller overlay](../../agents/modeller.md), with `--out .tmp/scenery/ground-vehicles`. It takes its helpers from `scripts/scenery/common/`.
- **Output:** `src/renderer/public/tug-towbar.glb` and `src/renderer/public/tug-towbarless.glb`, beside the built-in aircraft. Written by a second run with `--no-build --install`, so that the file measured is the file installed. No manifest and no scenery check: these are not scenery.
- **Credit:** two lines for `CREDITS.md`: our own work, no third-party part.
- **Basis letters:** **D** the design's ruling. **G** the [Goldhofer AST-1X data sheet](https://www.goldhofer.com/fileadmin/downloads/BRO_AT/Data_Sheets/DSH_AST-1X_EN.pdf). **T** the [TLD TMX-150 listing](https://aviaco-gse.com/ground-support-equipment/aircraft-pushback-tractors/tld-tmx-150-9). **P** the rough tug on the picture page the owner chose from (`docs/plans/canvases/tc3d-363-tug/build/lib.py`). **C** chosen here.
- **Facts only from G and T.** Their pictures are never traced, copied or used as a texture. Neither maker's panel lines, grilles, lamp groups or cab outline are reproduced.

## Where the design is not met as written

Two rulings of the design cannot be met as written. What is built instead changes nothing in the look.

1. **Four draw parts, or three bar nodes.** A draw part is one node with one material. The towbarless tug has four: body, glass, lamps, beacon. The tow-bar tug has those four plus `bar_head`, `bar_tube` and `bar_eye`: **seven**.

   Built: seven for the tow-bar tug. Twenty of them are 140 parts, still under the 145 the design counts for one built-in B738. Holding to four would need a skinned mesh with the bar's nodes as its joints, which the shared exporter and measuring code do not handle.
2. **One `lamps` material, no textures, two lamp colours.** A material has one emissive colour, so white head lamps and red tail lamps cannot both come from it.

   Built: each lens's colour is in its vertex colour and the material's emissive is plain white. TC3D-933 (Light the tugs' lamps and beacon at night) then multiplies the emissive by the vertex colour in the tug's shader, before the test that tells red lamps from white. Without that line, tail lamps glow white.

## Six things that must be right

1. **Two kinds at a glance.** The first is short and upright, a box with a cab on it. The second is a wide, low slab, more than twice as long.
2. **The tow bar is a separate, thin, yellow line** between nose wheel and tug.
3. **The towbarless tug has two low arms** either side of an open slot, and the nose wheel stands in the slot.
4. **Nothing reaches into the aircraft** (see "What may not happen").
5. **White, dark, one yellow.** No other colour but the lamp lenses.
6. **No logo, letter, number, hazard stripes or maker's mark,** and nothing in their place.

## Axes, origin and nodes

Metres, Z up, `scale` 1. **x** runs along Blender +X, **y** to the left of it, **h** is over the ground.

- **Origin:** the hitch, on the ground: the middle of the nose wheel axle, h 0. The design's terms make the hitch the nose wheel, for both kinds (D).
- **+X points away from the aircraft.** The aircraft's body lies toward -X and its nose tip at about +2.2 to +5.9.
- **Every node keeps an identity transform,** its geometry in the model's own coordinates. The shared GLB reader refuses anything else, and the app moves a node about the pivots below.

| File | Node | Pivot (x, y, h) | Materials in it |
|---|---|---|---|
| `tug-towbar.glb` | `bar_head` | 0, 0, 0.36 | `body` |
| | `bar_tube` | 0.80, 0, 0.36 | `body` |
| | `bar_eye` | 4.50, 0, 0.36 | `body` |
| | `tug` | 4.50, 0, 0 | `body`, `glass`, `lamps`, `beacon` |
| `tug-towbarless.glb` | `tug` | 0, 0, 0 | `body`, `glass`, `lamps`, `beacon` |

**The bar's length L** runs from the nose wheel axle to the tug's bumper face. The file has L = 4.50, which fits a B738 (nose tip 4.1 m ahead of its wheel, and 0.4 m of air). For another L the app does this:

- `bar_head` stays.
- `bar_tube` is stretched along x about its pivot by k = (L - 1.20) / 3.30: 0.424 at L 2.6, 1 at 4.5, 1.545 at 6.3.
- `bar_eye` and `tug` move by L - 4.50. The tug also turns about its own pivot, so that tug and bar bend against each other.

## The tow-bar tug

**t** is the distance from the bumper face, so x = 4.50 + t. Both sides alike.

| Part | Value | Basis |
|---|---|---|
| Length, width, height, all told | 4.50 x 2.00 x 2.00 m, beacon included | D, after T: 4.50 x 2.00 x 1.99 |
| Body | t 0.03 to 4.47, 1.94 wide, h 0.32 to 1.04 | P |
| Dark skirt under it | t 0.30 to 4.30, 1.86 wide, h 0.24 to 0.40 | P |
| Body's corners in plan | Cut off by 0.20 m at the hitch end, 0.12 at the far end | C, so that a turned tug keeps clear |
| Bumper, hitch end | t 0 to 0.16, 1.60 wide, h 0.24 to 0.72, dark | C, wider and deeper than P |
| Bumper, far end | t 4.38 to 4.50, 1.70 wide, h 0.32 to 0.60, dark | C |
| Notch for the bar's eye | In the hitch bumper's middle: 0.50 wide, 0.14 deep, h 0.22 to 0.56 | C |
| Hitch pin | Upright at t 0, 0.07 thick, h 0.24 to 0.50 | C |
| Axles | t 0.95 and 3.55, a wheelbase of 2.60 | P; T gives none |
| Tyres | 0.86 across, 0.24 wide, outer face at y 1.00 | P |
| Wheel arches | Dark, 0.98 across round each axle | P |
| Cab | t 1.45 to 3.25, 1.64 wide, from the body's top to h 1.88 | P |
| Cab glass | h 1.36 to 1.78, all four sides; the pane toward the hitch leans back 0.12 m | P |
| Lamp band | h 1.78 to 1.83, round the cab between glass and roof, set back 0.03 m from the roof's edge | C, see Lamps |
| Roof | h 1.83 to 1.88, a closed slab | C |
| Beacon | On the roof at t 2.90, 0.24 across, h 1.88 to 2.00 | C: wider than P so that it survives farther off, and inside the 2.00 m |
| Dark deck | On the body's top, t 0.35 to 1.30, 1.40 wide, 0.03 m proud | P |
| Yellow line | Each side, t 0.22 to 4.32, h 0.78 to 0.90, broken by the arches | P |

**The bar,** level, its middle at h 0.36 (C: about the height of the real axles, 0.23 to 0.38 in P):

| Node | Shape | Basis |
|---|---|---|
| `bar_head` | A dark tongue x 0.06 to 0.50, 0.08 wide, 0.10 high, then a yellow jaw x 0.50 to 0.84, 0.24 wide, 0.16 high, tapering to 0.17 | C: the tongue passes between the tyres, 0.16 m apart on a CRJ900 in P |
| `bar_tube` | A yellow round tube 0.12 across, x 0.76 to 4.14, its ends hidden in the jaw and the sleeve | C, after 0.11 in P |
| `bar_eye` | A yellow sleeve x 4.10 to 4.40, 0.17 across, then a dark flat ring round the pin, 0.18 across, 0.05 high | C, after P |

- The transport wheels, chains and shear pins of a real bar are left out.
- On an aircraft whose nose wheels do not steer, the tongue may pass through a tyre when the bar stands at an angle. It is dark on dark for that reason, and accepted.

## The towbarless tug

Both sides alike. The aircraft's nose wheels stand on the ground at x 0; the tug does not lift them (D).

| Part | Value | Basis |
|---|---|---|
| Length, width, height, all told | 9.50 x 4.50 x 1.65 m, beacon included | D, after G: 9.49 x 4.50, 1.65 with the cab down |
| Extent along x | -0.75 to 8.75 | P |
| Slot for the nose wheel | Open at the back and the top; 2.20 wide, from x -0.75 to a front wall at x 1.15 | C, see "What may not happen" |
| Arms, one each side | x -0.73 to 1.42, y 1.10 to 2.20; top at h 0.46 at x -0.73, 0.80 at 0.60, 1.20 at 1.42; foot at h 0.15 | P's taper; the foot after G's clearances of 0.135 and 0.205 |
| Cradle | A dark beam on the slot's front wall, x 1.05 to 1.15, h 0.12 to 0.45 | C |
| Folded grips | A dark flat bar on each arm's inner face, x -0.60 to 0.60, h 0.18 to 0.38, 0.05 thick | C |
| Body | x 1.15 to 8.73, 4.46 wide (the yellow line's faces make the 4.50), h 0.20 to 1.20, a level deck to x 7.70 | P, 0.11 higher so that the wheels fit under it |
| Far end | The deck falls from h 1.20 at x 7.70 to 0.80 at 8.73; corners cut off by 0.45 m in plan | C |
| Axles | x 2.05 and 6.85, a wheelbase of 4.80 | C. G has 5.50, with overhangs of 2.90 and 1.09 |
| Tyres | 1.10 across, 0.42 wide, outer face at y 2.20 | C. G's 17.5-25 tyre is 17.5 inches (0.44 m) wide by its code and about 1.4 m across, read by eye off the sheet's drawing |
| Wheel arches | Dark, 1.24 across round each axle | C |
| Cab | x 6.60 to 8.45, 3.20 wide, up to h 1.55 | C, after P |
| Cab glass | Sides and back h 1.26 to 1.44; windscreen, facing +X, from h 0.92 to 1.44, leaning back 0.20 m | C |
| Lamp band; roof | h 1.44 to 1.49; h 1.49 to 1.55 | C |
| Beacon | On the roof at x 7.20, y 0, 0.24 across, h 1.55 to 1.65 | C |
| Dark deck | On the body's top, x 1.90 to 6.10, 2.60 wide, 0.03 m proud | P |
| Bumper, far end | x 8.63 to 8.75, 3.40 wide, h 0.24 to 0.50, dark | C |
| Yellow line | Each side, x 1.35 to 8.20, h 0.78 to 0.90, broken by the arches | P |

**The slot stays open behind the wheels.** A closed gate there would be dragged through the nose wheels when the tug backs off, and nose wheels differ in size from type to type. The grips are therefore drawn folded against the arms.

**Our own shapes:** G's machine has a narrow raised cab, side platforms with rails, and tall housings over its rear wheels. Ours has a full-width low slab, sloped arms and a flush cab, with none of those.

## Wheels

**The wheels stand still.** They are part of `body`, not nodes, and neither turn nor steer: the design asks for neither. The hub is a plain pale disc with no bolts, spokes or marks, half the tyre's height across, so that nothing on it shows that it is not turning. Tyres go 0.02 m below h 0 and are the only thing that does.

## Materials

Four, opaque, single-sided, no images. Colours are sRGB; write them linear.

| Material | Used on | Base colour | Roughness | Metallic | Emissive |
|---|---|---|---|---|---|
| `body` | Everything not below, the bar included | White, times the vertex colour | 0.75 | 0 | None |
| `glass` | Cab panes | `#161C20`, `specularColorFactor` 2 | 0.12 | 0 | None |
| `lamps` | Head lamps, tail lamps, lamp band | 0.60 grey (linear), times the vertex colour | 0.40 | 0 | 1, 1, 1 |
| `beacon` | The beacon alone | `#E88A1A` | 0.40 | 0 | 1.0, 0.45, 0.05 |

**Vertex colours on `body`:**

| Paint | Colour | On | Basis |
|---|---|---|---|
| White | `#DEDFDD` | Body, cab, roof, arms | Look guide's white panel row |
| Dark | `#3A3C3E` | Bumpers, skirt, arches, decks, cradle, grips, tongue, ring | Look guide, the darkest opaque surface allowed |
| Tyre | `#2D3034` | Tyres | The Constellation's rubber |
| Hub | `#9EA3A6` | Hubs, hitch pin | P |
| Yellow | `#E0A81C` | The line along each side, the bar | P, the yellow the owner saw |

- **One roughness for the whole body,** since a second one costs a draw part. 0.75 lies between paint and rubber and keeps the white roof from flaring under a low sun.
- **Vertex colours are the paint only.** Soft darkening is allowed under the body and in the arches and slot, never below 0.75 of the paint. No painted sun, shadow, dirt or wear.
- **No contact darkening at the ground,** unlike a building: the tug moves.

## Lamps and beacon

By day nothing glows. Values are linear light, before the app's own 0.65 on lamps that are not red.

| Light | Where, tow-bar tug | Where, towbarless tug | Vertex colour |
|---|---|---|---|
| Two white head lamps | Hitch end, face at t 0.01, y 0.70, h 0.84, 0.16 across | Cab end, x 8.75, y 1.70, h 0.62, 0.18 across | 0.90, 0.756, 0.576 |
| Two red tail lamps | Far end, y 0.70, h 0.80, 0.14 across | Arm ends, y 1.65, h 0.32, 0.12 across | 0.80, 0.04, 0.016 |
| Lamp band | Round the cab, under the roof | The same | 0.35, 0.294, 0.224 |

- **The lamp band is the "lit cab roof" of the design.** From a tower the view is nearly level, so a band under the roof's edge shows where a lit roof top would not.
- **The beacon** is a closed, smooth, slightly domed drum. The app finds it by its material's name and flashes it once a second; the model holds no animation.
- Lenses stand at most 0.02 m proud and stay inside the extents above.
- No light is painted on the body or the ground.

## What may not happen

| Rule | Measure |
|---|---|
| The bar stays under a nose whose underside is 1.5 m up (the CRJ7's lowest, D) | Everything of the three bar nodes at h 0.50 or lower |
| The tow-bar tug stays 0.4 m ahead of the nose tip, since at 2 m it cannot stand under a narrow-body's nose (D) | Nothing of `tug` at t below 0, but the pin's 0.035 m |
| The towbarless tug fits under a wide-body's nose, which is 2.6 m or more up from 1.6 m ahead of the wheel (D) | Highest point 1.65, which leaves 0.95 m |
| Close to the nose gear, where the design gives no height, it stays low | Everything at x below 1.42 at h 1.20 or lower |
| The nose wheels never touch the slot, at any angle up to the design's 60 degrees | An empty upright cylinder of radius 1.00 round the origin, from h 0 up |
| Tug and bar bend against each other without meeting | No contact but ring and pin, at 0, 30 and 60 degrees each way |
| The stretched bar never opens a gap | At L 2.6, 4.5 and 6.3 both tube ends lie inside the jaw and the sleeve |

- The B777's pair of nose wheels turns inside a circle of 0.79 m radius, from the sizes in P. **The A380's was not looked up;** 1.00 m leaves room for a larger pair.
- The underside of wide-bodies closer than 1.6 m to the wheel, gear doors included, is unmeasured. The app's stills with a B77W are the check.

## By distance

A tower cab looks from 200 m to 2 km, the follow view from about 30 m. At the default 60 degree view on a 1920 px window:

| Distance | Tow-bar tug, long x high | Towbarless tug | What must read |
|---|---|---|---|
| 30 m, follow view | 249 x 111 px | 527 x 91 px | Everything in the tables: cab, glass, bumper, bar with jaw and eye, arms round the wheel, yellow line. Round wheels, no facets on their outline |
| 200 m | 37 x 17 px | 79 x 14 px | Which kind it is; white body, dark glass, dark wheels; the bar as a thin line, 1 px |
| 600 m | 12 x 6 px | 26 x 5 px | A white vehicle at the nose, dark at its foot; low and long, or short and tall |
| 1 km | 7 x 3 px | 16 x 3 px | A pale mark apart from the nose |
| 2 km | 4 x 2 px | 8 x 1 px | Something stands there. Nothing flickers |

At night, 200 m: both white lamps, both red ones and the beacon as separate points. At 1 km the beacon is under half a pixel and may vanish; that is accepted, and it is not enlarged further.

## Triangles

| | Aim | Limit |
|---|---|---|
| Tow-bar tug with bar | 3,000 | 5,000 |
| Towbarless tug | 3,500 | 5,000 |

- Spend them on wheels (24 segments or more), the cab's outline and the arms.
- **The 200 KB limit is a vertex limit.** With 8-bit vertex colours and no texture coordinates or tangents, about 5,500 vertices fit. Call `glb.slim`, and share vertices across smooth faces.
- Bevels: one narrow one, 0.02 to 0.05 m, on the body's and cab's long edges.

## Constraint, or the modeller's choice

| Fixed | Free |
|---|---|
| Overall sizes, origin, axes, node names, pivots, bar formula | Bevel widths and segment counts |
| Every row of "What may not happen" | How the arches, notch and slot corners are cut |
| Four materials, their names and values, the paints | Where the soft darkening goes |
| Axles, tyre sizes, cab place and size, within 0.05 m | Cab posts (0.06 to 0.10 m, white), one or two panes a side |
| The yellow line and the yellow bar, nothing else yellow | At most three shut lines a side as real grooves, 0.03 m wide, or none |
| Wheels still, hubs plain | The far end's exact slope, for a good outline |

**Left out:** mirrors, wipers, door handles, steps, rails, hoses, a driver, seats, exhaust, number plates, cones, tow hooks at the far end. **Floats free:** the bar's nodes and the tug, which only touch at ring and pin. Nothing else.

## Stills

Blender stills judge shape, proportion and faults, not final tone. Everything but the tug is a stand-in: rendered, never exported.

**Stand-ins:** grey apron `#A9A69D`; nose wheels as plain dark cylinders on a leg; the nose as a plain block. Three set-ups:

| Set-up | Nose block | Nose wheels |
|---|---|---|
| **N**, narrow, L 4.50 | x -6.0 to 4.10, 3.8 wide, h 1.5 to 5.0 | 0.68 across, 0.20 wide, middles at y 0.22 |
| **S**, short nose, L 2.60 | x -6.0 to 2.20, 2.7 wide, h 1.5 to 4.0 | 0.46 across, 0.12 wide, middles at y 0.14 |
| **W**, wide, towbarless | x -6.0 to 5.90, 6.0 wide, h 2.6 to 8.0 | 1.09 across, 0.42 wide, middles at y 0.36 |

The blocks' undersides are the design's lowest figures, flat; real noses rise toward the tip.

| Still | Set-ups | Camera | Light |
|---|---|---|---|
| 1. Follow view | N, S, W | Eye 18.6, -23.4, 2.6; target 6.9, 0, 2.2; 46 degrees; 1200 x 675 | Day: sun turned -75, 42 up |
| 2. The page's near view | N, W | Eye 15, -15.5, 4.2; target 4.6, 0, 1.35; 40 degrees | Day |
| 3. Hitch, close | N, W | Eye 3.5, -3.4, 3.7; target 0.75, 0.3, 0.35; 40 degrees | Day |
| 4. Side, front, back, plan | Each tug alone | Without perspective, 10 m wide | Day |
| 5. Clearance, side on | N, S, W | Without perspective, 14 m wide, the block see-through | Day |
| 6. Bent: bar 30 degrees, tug 30 more | N | As still 1, and straight down 14 m wide | Day |
| 7. Turned 60 degrees | W | As still 1, and straight down 14 m wide | Day |
| 8. Longest bar, L 6.30 | N, block to x 5.90 | As still 1 | Day |
| 9. From the tower, 200 m, 600 m, 1 km, 2 km | N, W | Eye 60 m up at a bearing of -55 degrees from +X; 480 x 270 px at the app's scale | Day |
| 10. Low sun | N, W | As still 1 | Sun 8 degrees up, behind the camera and then ahead of it |
| 11. Night, beacon on | N, W | As stills 1 and 2 | Night |
| 12. Night, beacon off | N, W | As still 1 | Night |
| 13. Night from the tower, 200 m and 1 km | N, W | As still 9 | Night, beacon on |
| 14. Beside the rough tugs | Both | Still 2 beside `2_ours_n` and `2_ours_w` of the page | Day |

- `common/views.py` does not multiply emissive by the vertex colour. The script adds that link for its stills, so that they show the lamps as TC3D-933 will.
- The view for still 9 is twice the arctangent of 240 / 1662.8, 16.4 degrees, as on the picture page.

**In the app,** once TC3D-932 (Draw the tug at the nose, and turn the nose wheels with it) can place them: B738, A320, CRJ7 and B77W, straight and at 30 degrees, noon, low sun and night, at 30 m, 200 m and 1 km.

## Gates

On each GLB read back from disk, written to a JSON file, beside `measure.standard` (which includes `flicker`).

| Check | Tow-bar tug | Towbarless tug |
|---|---|---|
| Triangles; file size | 5,000; 200 KB | 5,000; 200 KB |
| Draw parts (node and material pairs) | 7 | 4 |
| Images; materials | 0; exactly `body`, `glass`, `lamps`, `beacon` | The same |
| Nodes | Exactly `bar_head`, `bar_tube`, `bar_eye`, `tug` | Exactly `tug` |
| Node transforms; animations; skins; required extensions | 0 | 0 |
| Double-sided, not opaque, open edges, inward shapes, zero-area faces, planes closer than 0.02 m | 0 | 0 |
| Extent of `tug`, x, within 0.02 | 4.465 (the pin) to 9.00 | -0.75 to 8.75 |
| Extent, y, within 0.02 | 1.00 either side | 2.25 either side |
| Extent, h, within 0.02 | -0.02 to 2.00 | -0.02 to 1.65 |
| Left and right alike | Within 0.01 m | Within 0.01 m |
| Each row of "What may not happen" | Met | Met |
| Lowest point but the tyres | 0.20 or higher | 0.10 or higher |
| Wheels; head lamps; tail lamps; beacons | 4; 2; 2; 1 | 4; 2; 2; 1 |
| Emissive on `body` and `glass` | 0 | 0 |
| Pieces of `tug` that touch nothing | 0 | 0 |
| Yellow, as a share of the painted area seen from the side | 12% at most, bar left out | 12% at most |

**On the stills:** in still 9 at 200 m the bar is an unbroken line, and two frames with the camera moved 1 m show no dashes. In still 10 no level white face is over L* 80. In stills 1 and 2 nobody can read a maker into the shape.

**In the app** (proposed): the sunlit white is within 8 L* of a white aircraft's body beside it in the same still, and at night within 5.

**Prove the gates by breaking:** a closed gate across the slot; the roof 0.10 m higher; the tube stretched for L 6.3 with the eye left behind; one beacon without its material's name. Each must fail its own gate.

## Not confirmed

| Item | What is built |
|---|---|
| The TMX-150's wheelbase, tyres and cab place | Not found in T or on [the maker's page](https://www.tld-group.com/product/tmx-150/). Ours follow the picture page |
| Tow bar thickness and fittings | No data sheet read. Chosen for what reads at 30 m |
| How a real towbarless tug grips the wheel | Not studied on film. The design wants the picture page checked against a video of each kind; none was watched for this brief either |

## OPEN DECISIONS

What the rulings leave open and the owner would see. Each default is what this brief builds; the finished stills go to the owner with these four questions.

1. **Which end of the towbarless tug is its front?** The design has both tugs back off, reverse through a quarter turn and then drive away, which would send this one off with its red lamps leading.
   - **Default:** the cab end is the front, with the white lamps, and TC3D-932 lets this tug leave cab first, turning forward instead of backing. The tow-bar tug keeps the design's way: its front is the hitch end.
   - Otherwise: white lamps at the arm ends, and the design's movement for both.
2. **Do the wheels turn?** They stand still while the tug pushes and drives off at up to 3 m/s.
   - **Default:** still, with plain hubs, so that it hardly shows at 30 m and not at all from a tower.
   - Otherwise: turning wheels, at one more node and draw part for each axle at least, and work in TC3D-932.
3. **What glows as the "lit cab roof"?**
   - **Default:** a thin warm band under the roof's edge, all round the cab.
   - Otherwise: the roof's top glows faintly, which shows from above but hardly from a tower.
4. **Is the slot behind the nose wheels open?**
   - **Default:** open, with the grips folded against the arms, so nothing passes through the wheels as the tug leaves. Close up, the wheel stands in the slot without being held.
   - Otherwise: a closed gate behind the wheels, which looks right while pushing and cuts through them on leaving, unless it becomes a moving part.
