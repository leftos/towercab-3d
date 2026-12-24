# Brief: KSFO control tower

Issue TC3D-466 (Model KSFO scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Control tower" chapter of the KSFO dossier](../dossiers/ksfo.md#control-tower). Where a number here differs from the dossier, this brief says why.

- **Build:** `scripts/scenery/ksfo/tower.py`, giving `tower.glb`, `role: tower`.
- **Origin:** the shell's axis at ground level, 37.615903, -122.383819. Heights are metres above ground.
- **Axis:** Blender +X points to bearing 118, the airfield side, and +Y to bearing 28. Manifest `rotation` is 118.
- **Basis letters** P, L, A, F, I are the dossier's. **D** is measured for this brief from the listed photo; **S** is settled here, to be judged on the stills. **M** was measured while the model was built, on 23 December 2026, and replaces an earlier figure here: see [how](../dossiers/ksfo.md#how-the-photos-were-measured).

## Corrections from the app's stills, 23 December 2026

The shape, the skin, the slots and the masts are approved. This round changes only what is listed, in this order; each value is also in its section. The terminal's list is in [its brief](ksfo-international-terminal.md#corrections-from-the-apps-stills-23-december-2026), and one run does both.

| # | Part | Now | Build | When |
|---|---|---|---|---|
| T1 | Sill of the cab glass | A hair-thin line right round the view, over the aprons | Drum and glass share their 24 points at 62.3 m, no ledge ("Cab") | Must |
| T2 | Crown posts | Dark slate, 32 pixels wide in front of the terminal | `#D9DAD8`, as the June 2025 photo shows | Must |
| T3 | Roof gap in Terminal 2 | Removing way/550704745 leaves the flat satellite picture between two blocks | A plain block 19.0 m high on its outline ("Base building and Terminal 2") | Must |
| T4 | Tower's foot | The shaft stands bare on the ground; the app does not draw the block this brief relied on | The base building, 14.5 m high ("Base building and Terminal 2") | Must |
| T5 | Cab glass at night | Brown, `#201706`, with no joints | Nearly neutral, brighter at the sill, joints black ("Night") | Must |
| T6 | Slot windows at night | Black, `#02080C` | A faint warm light ("Night") | Can stay |

**Judged and left alone:**

- **Cab glass by day.** The app shows `#131E23` to `#13262E`, L* 10 to 14 and C* 6 to 9. The same glass in the photos of 2 June and 12 August 2025 measures L* 7 to 14 and C* 5 to 14.
- **The shell's highlight.** It is bright on the lowest shaft (L* 73) and flat on the flare (L* 55), as in Front's airfield photo, where the flare leans away from the sun. Do not raise the reflection.
- **The ceiling.** L* 5 to 11 and no detail is right. At the new eye height it starts 15 degrees up, almost out of the default view.
- **Navy walls at night.** The app's light causes them. Keep the colours.

**Since then:** the owner approved the model once [three corrections](ksfo-three-corrections.md) are made. C1 and C2 there change the Terminal 2 block's walls, the crown rim's top and `white_deck`, and win over this page.

## Five things that must be right

1. **The cab is off-centre.** Its centre is 5.6 m from the shell's axis towards 118, so on the airfield side it stands almost over the crown's edge and on the landside a wide deck lies open.
2. **The landside is split** from crown to base: a glass ribbon set back between two dark cheeks at every height.
3. **The flare is a curve.** It is narrowest at 26 m, then opens faster and faster. A cone or an even trumpet is wrong.
4. **Both tops tilt,** crown and cab roof, about 4.5 degrees, high on the 118 side. **The window heads do not:** they are level, so the cab's fascia is deeper on the airfield side.
5. **Everything on the skin leans the same way.** Joints and slots climb to the **right** as seen from outside, all the way round.

## Parts and sizes

### Shell

A round shell about a vertical axis, open on the landside.

| Height | Diameter | Basis |
|---|---|---|
| -3 to 14.5 m | 10.9 m | M, lidar at 17.7 m; straight down through the base building and into the skirt, S |
| 20 m | 10.4 m | M, lidar |
| 26 m | 10.0 m | L, M |
| 30 m | 10.2 m | M |
| 35 m | 11.0 m | M |
| 40 m | 12.4 m | M |
| 45 m | 14.35 m | M |
| 50 m | 17.0 m | M |
| 55 m | 20.05 m | M |
| Crown rim: 61.2 m at bearing 118, 59.4 m at 298 | 24.1 m | L |

Run one smooth curve through the table; do not join the points with straight lines.

- **Crown deck** (M, lidar): the rim is the top of a parapet 0.7 m wide that also runs along both cheeks and the ribbon. Behind it the two landside lobes lie 1.5 m below the rim and parallel to it. Between them a strip 7 m wide runs from the ribbon to the cab drum, level with the rim at the ribbon and rising 0.8 m. Plain, with four low plant boxes under 1 m on the lobes.
- **Strip:** a kerb 0.15 m wide and 0.12 m high along both long sides, and the shell's panel tile on top, 1.17 m by 2.49 m (S).
- **Plant boxes:** a lid 0.06 m thick, 0.05 m past the walls all round, in the deck's white. The two long sides carry the louvre strip, one blade every 0.10 m, above a plain foot of 0.12 m (S). The aerial shows grey equipment there, too coarse to copy.
- **Crown posts:** the short pale post on each landside lobe is in both 2025 photos. Each stands 4.5 m towards the ribbon and 7.4 m to the side of the axis, with its top at 61.8 m, 1.8 m above the rim beside it, and is 0.25 m thick (M). Colour `#D9DAD8`: they are the nearest things in the controller's view of the terminal.

### Notch and ribbon

Seen in plan, the notch is a flat back with two flat cheeks opening outward. All M; run smooth curves through the columns.

| Height | Opening, bearings | Glass, distance from axis | Glass width |
|---|---|---|---|
| 14.5 m and below | 274 to 322 | 4.2 m | 2.8 m |
| 30 m | 274 to 322 | 4.2 m | 2.9 m |
| 35 m | 271 to 325 | 4.25 m | 3.1 m |
| 40 m | 268 to 328 | 4.35 m | 3.5 m |
| 45 m | 265 to 331 | 4.5 m | 4.1 m |
| 50 m | 264 to 333 | 4.8 m | 5.0 m |
| 55 m | 262 to 334 | 5.2 m | 6.0 m |
| Crown | 261 to 335 | 5.75 m | 7.2 m |

- The ribbon faces bearing 298. It stands upright on the shaft and leans out with the flare; every pane is flat, and the face bends only at the lines between rows.
- It has two columns of panes, and two rows to each ring of the shell (1.25 m). Above the slots there are two rows of 1.5 m, then a pale strip 0.25 m high up to the rim, which slopes with the crown.
- A dark strip 0.15 m wide runs down each side of the glass.
- **Cheeks:** flat across, from the shell's edge to the dark strip, with ten close horizontal ribs to a ring. The top 1.3 m is plain.

### Skin

All M except where noted.

- **Ring joints:** level, 2.49 m apart, counted down from the slot tops at 56.95 m. Above them come two shorter rings, with one joint at 59.2 m, and only these follow the crown's tilt.
- **Upright joints:** 60 round a full circle, the same number in every ring, so panels are narrow at the waist and wide at the crown. They move one panel round for each ring climbed, 2.4 degrees a metre, towards **decreasing** bearing. One crosses the slot tops at bearing 3.
- **Upper louvre slots:** nine (M), each exactly one panel wide and three rings high, from 56.95 m down to 49.5 m. Tops at bearings 342, 6, 36, 60, 90, 120, 150, 174 and 204. The September 2025 photo from the north shows the one at 60. **None at 234:** the skin from 204 round to the notch is plain.
- The slots at 342 and 6 end in a window over their lowest ring, in a pale frame flush with the skin. The slot at 36 has no window.
- **Long slot:** one, two panels wide, over seven rings: from 42.0 m at bearing 93 down to 24.6 m at bearing 135.

### Cab

Centred at X +5.6, Y 0.

- **Drum:** 10.8 m diameter, from the crown deck up to the sill at 62.3 m. It is round up to 61.9 m; from there it changes to the 24 corners of the glass. The drum's top edge and the glass's bottom edge are the same 24 points, with no cap, lip or gap between them.
- **Check for the sill:** within 7 m of the cab's axis, no face between 61.0 and 64.7 m has its front towards the eye, for eyes at 62, 63 and 64 m. No open edge along the 24 sill edges once drum and glass are welded.
- **Glass:** 24 flat panes leaning out 25 degrees from the sill, up to window heads that are **level** at 64.8 m. Every pane is the same height, 2.76 m along its lean (M; 2.7 m, P).
- **Panes butt together.** Draw each joint as a dark line 0.03 m wide in the base colour, and black in the glow image, 0.05 m wide. There are no mullions, so this cab has none of the guide's closed mullion boxes.
- **Fascia:** from the roof rim, 15.4 m diameter, down to the window heads and in by about 1.0 m. Rim 67.5 m at bearing 118 and 66.3 m at 298, so it is 2.7 m deep on the airfield side and 1.5 m on the landside (M). Its joints lean like the shell's, about 42 round.
- **Roof:** deck at 65.8 m, sunk inside the rim, and a dark ceiling at the window heads. Together they form a closed slab.
- **Masts and fittings** stand on the roof deck at 65.8 m, inside the rim, at this distance from the cab's axis. Positions are solved from the 2 June and 12 August 2025 photos, checked on the dusk photo of 29 April 2018, and hold to about 0.5 m; the two marked S are seen in one photo only. Nothing else goes on the roof.

| Kind | Bearing / distance from the cab's axis, m | Top | Form |
|---|---|---|---|
| Tall masts, eight | 42 / 5.0, 90 / 4.7, 152 / 5.0, 194 / 5.4, 238 / 5.3, 271 / 5.7, 325 / 5.8, 354 / 5.1 | 71.1 m, all | 0.10 m square, `#3A3C3E` |
| Thin whips, four | 20 / 5.2, 35 / 5.5 (S), 256 / 6.1, 338 / 5.5 (S) | 69.4, 70.6, 69.2, 70.3 m | 0.05 m square, `#7F858A` |
| Box on a pole | 321 / 6.6 | 68.1 m | Box 0.25 by 0.15 by 0.60 m, pole 0.06 m |
| Cameras on poles, two | 300 / 6.7, 334 / 6.3 | 67.4, 67.5 m | Box 0.45 by 0.20 by 0.22 m, pole 0.06 m |
| Domes on poles, two | 46 / 5.8, 268 / 6.1 | 69.5, 68.4 m | Ball 0.30 m, pole 0.06 m |

- The lidar's highest return, 71.1 m, is the top of the tall masts. The rods above them, to about 72 m, are too thin to model.

### Base building and Terminal 2

OSM's Terminal 2 outline (way/60500080) covers this ground, but **the app does not draw it**, with the model on or off. It draws only the walkway (way/550704743, from 5 to 20 m up) and three of Terminal 2's parts. So the tower's shaft stood bare on the ground, and showed under the walkway from the airfield. Points here are Blender X, Y.

- **Base building:** a plain block, roof at 14.5 m (L), corners -18.3, 19.7; 11.9, 19.7; 12.8, -30.9; -18.3, -31.5 (D, from the OSM outline and `twr_lidar.png`). It stops 0.15 m or more short of the walkway and of Terminal 1. Skirt 3 m.
- **Its walls:** `#B9BDBF`, roughness 0.55, level joints every 1.2 m in the base colour at 0.92 (S, from `f5.jpg`). Roof `#D9DAD8` with a parapet 0.3 m wide and 0.3 m high (S). No plant.
- **One window band** on the landside face, X -18.3: Y -12.0 to 3.5, 9.5 to 14.0 m, sunk 0.15 m, in the cab's glass, with uprights every 2.6 m (D, `f5.jpg`, about 1.5 m).
- **The shell, cheeks and ribbon run straight down through the block,** unchanged from 14.5 m to 0, then down 3 m. No collar where they meet the roof.
- **Terminal 2 block:** replaces the 40 m block of way/550704745. Roof at 19.0 m, roof as the base building, walls with the window grid of [correction C1](ksfo-three-corrections.md#c1-terminal-2-block), skirt 3 m. Its outline, moved in by 0.10 m so that no wall shares a plane with the 25 and 30 m blocks beside it: -52, 146.2; -46.8, 141.2; -35.5, 129.8; -36.9, 128.4; -26.4, 117.9; -24.6, 119.7; -12.8, 107.9; -8.6, 103.8; -4.7, 107.7; 5, 117.5; -38.6, 159.8; -45, 153.4; -48.3, 149.9.
- The rest of Terminal 2 stays the flat satellite picture, as it is without this model. Build nothing there.

## OSM ids

- **`replaces`:** way/462265110 and way/554547693. Nothing else goes with this model.
- **`removes`:** way/550704745, a 40 m block standing for the old tower on Terminal 2. The real roof there is about 19 m. Removing it left a hole, which the Terminal 2 block above fills.
- **Stay drawn:** way/550704743 and relation/17538425 (Terminal 1). Way/60500080 is not listed anywhere: the app does not draw it.
- **`cameraPosition`:** 37.615878, -122.383762, height 62, heading 118.

## Materials

| Part | Guide row | Colour here |
|---|---|---|
| Shell, fascia, drum | Grey painted panel, metallic-flake note | `#B4B9BE`, roughness 0.35, metallic 0, reflection 3 |
| Crown rim's top, strip to the cab | Grey painted panel, level surface | `#B4B9BE`, roughness 0.85, metallic 0, reflection 1 |
| Cheeks | Grey painted panel | `#5A626B`, roughness 0.55; darker than the row, from the photos |
| Ribbon | Own material; no guide row fits frosted glass | `#6F9CA3`, roughness 0.30, metallic 0, clear-glass reflection |
| Cab glass, slot windows | Clear glass, with the photos' green-blue tint | `#0E2229` at the sill to `#14333D` at the head, roughness 0.10, reflection 2 |
| Louvre slots | Dark gaps, louvres | Blades `#6B7075` over 60 percent of the pitch, gaps `#3A3C3E` |
| Ribbon bars, joints, tall masts | Dark gaps | `#3A3C3E` |
| Crown deck, cab roof, crown posts, base building and Terminal 2 roofs | White metal panel, level surface | `#D9DAD8`, roughness 0.85 |
| Base building and Terminal 2 walls | Grey painted panel | `#B9BDBF`, roughness 0.55 |
| Ceiling | Dark gaps | `#3A3C3E` |
| Thin whips, poles, cameras, domes | Exposed steel, painted | `#7F858A` |

- **The shell must not look like chrome.** Photos show broad soft highlights. Do not make it metallic to get them: in a trial still metallic 1 turned the shaded side a flat dark grey. Reflection is the `reflection` argument of `common/textures.py`'s `material`. In Blender 0.40 and 0.35 look nearly alike, so the shell's final look is settled in the app.
- The ribbon's colour is a documented accent, so it may pass the guide's chroma limit. By day it reads as pale green-blue frosted glass, lighter than the cheeks and never dark like a window.

## Geometry, normal map, left out

- **Geometry:** shell, notch, cheeks, ribbon plane, crown deck and rim, cab, fascia, roof slab, whips. Sink the louvre slots 0.10 m.
- **Normal map and base colour:** panel joints, cheek ribs, louvre blades, ribbon bars.
- **Left out:** lightning cables down the skin, pane cables, rim brackets, small lights on the cheeks, stairs, everything behind the glass.
- **Panel texture:** one tile holding one panel, mapped so a tile is always one panel and the lean comes from the mapping. Its density then varies with the shell's width; keep it within 64 to 256 pixels per metre.

## Triangles

Aim for 30,000; the limit is 60,000.

| Part | About |
|---|---|
| Shell, rim and slots | 14,000 |
| Notch, cheeks, ribbon | 2,000 |
| Cab, fascia, roof | 7,000 |
| Crown deck and posts | 2,000 |
| Whips and cameras | 3,000 |
| Base building, Terminal 2 block | 500 |

Use at least 96 segments round the shell and 48 round the cab roof, with at least 30 rows up the shell, closest together above 40 m.

## Night

- **Ribbon:** soft blue over its full height, `#9CCBFF` scaled to 0.45 of its linear value, even from top to bottom, bars dark. It is the one bright part of the tower. This accent comes from the dossier's dusk photo.
- **Cab glass:** linear (0.044, 0.041, 0.038) at the sill, falling evenly to (0.030, 0.028, 0.026) at the head: `#3B3937` to `#302F2D` in the glow image. Joints 0. On screen that is about `#211D18` to `#16120E`, L* 11 to 6. The [guide](../../scenery-art-direction.md#the-apps-tone-curve-eats-dark-colours) says why the old 0.02 of warm light came out brown.
- **Slot windows:** linear (0.10, 0.085, 0.06), `#595245`, even; about `#473E29` on screen. Front's dusk photo shows one faintly lit, lighter than the louvres above it.
- **Base building window band:** neutral at 0.30, `#958979`, uprights dark (S; the dusk photo shows it lit).
- **Shell, cheeks and the two blocks' walls:** dark; no floodlight and no blue spill painted on them.
- **Obstruction lights:** two, on top of the cab roof rim at bearings 218 and 38, 7.5 m from the cab's axis. Each is a 0.5 m ball with its centre 0.30 m above the rim, on a stub 0.10 m thick, no post. The one at 218 is lit red in the 29 April 2018 dusk photo; the one opposite is an estimate, so one shows from any side.
- They have a material of their own, `obstruction_light`, so the app can find them. The owner has ruled that lamps flash where the real ones do. No source shows whether these flash, so they burn steadily.

## Views

Each still is set beside its photo. The photos are in the dossier's references; the file names are the local copies in `.tmp/scenery-refs/ksfo/`.

| View | Camera | Compare with |
|---|---|---|
| 1. Landside, whole | bearing 324 from the tower, 250 m, nearly level | 12 August 2025, `o_t2.jpg` and its crop `o_t2c.jpg` |
| 2. Landside top, looking up | bearing about 345, 80 m, near ground | 2 June 2025, `o_top.jpg` |
| 3. Airfield side | bearing 122, 500 m, low | Front, about 2015 to 2016, `f2.jpg`: shape and slots only; the old tower beside it is gone |
| 4. South side, looking up | bearing about 200, 80 m, near ground | Front, about 2015 to 2016, `f0.jpg`: skin and slots |
| 5. Plan from above | straight down | aerial of 19 March 2026, `esri_twr.jpg` (its top is displaced by lean), and the lidar plan, `twr_lidar.png` |
| 6. Night, landside | as view 1 | Front dusk photo, `f5.jpg`: ribbon colour only |
| 7. From the cab | `cameraPosition`, full turn, day and night | the guide's test |
| 8. Across the field | 3 km on bearing 118 | outline only |
| 9. South-west side | Solved from the photo: eye -97.9, -121.6, 15.1; yaw 51.52, pitch 9.47, roll 1.34; focal 11777 px on 4000 by 6000 | 29 April 2018, `dusk18.jpg`: two slots and a third on the edge, none beside the notch; eight masts; the red lamp |

**From the cab:** the window heads are level, so the roof edge stands 15 degrees above the horizon all the way round.

## UNCONFIRMED, and what to build meanwhile

| Item | Build |
|---|---|
| Cab floor and eye height | `cameraPosition` height 62. In the stills a height of 63 put the eye at 64 m, so 62 should give 63; measure it in the app. The glass stays put |
| Whether the red lamps flash | Steady |
| The second red lamp | At bearing 38, opposite the one that is seen |
| Masts at 90, 152 and 194 | As listed: each is seen in two photos, its height taken as the others' 71.1 m |
| Today's night colours | The resting blue |
| Bottom of the notch and ribbon | As in the table: measured down to 29 m, assumed below; the base building hides everything below 14.5 m |

## Questions for the owner

None. Everything open is settled above and can be undone after the first stills.
