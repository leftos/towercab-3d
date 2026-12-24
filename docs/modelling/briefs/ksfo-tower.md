# Brief: KSFO control tower

Issue TC3D-466 (Model KSFO scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Control tower" chapter of the KSFO dossier](../dossiers/ksfo.md#control-tower). Where a number here differs from the dossier, this brief says why.

- **Build:** `scripts/scenery/ksfo/tower.py`, giving `tower.glb`, `role: tower`.
- **Origin:** the shell's axis at ground level, 37.615903, -122.383819. Heights are metres above ground.
- **Axis:** Blender +X points to bearing 118, the airfield side. Manifest `rotation` is 28.
- **Basis letters** P, L, A, F, I are the dossier's. **D** is measured for this brief from the listed photo; **S** is settled here, to be judged on the stills. **M** was measured while the model was built, on 23 December 2026, and replaces an earlier figure here: see [how](../dossiers/ksfo.md#how-the-photos-were-measured).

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
- **Crown posts:** the short pale post on each landside lobe is in both 2025 photos. Each stands 4.5 m towards the ribbon and 7.4 m to the side of the axis, with its top at 61.8 m, 1.8 m above the rim beside it, and is 0.25 m thick (M).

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
- **Upper louvre slots:** ten (S), each exactly one panel wide and three rings high, from 56.95 m down to 49.5 m. Tops at bearings 342, 6, 36, 60, 90, 120, 150, 174, 204 and 234. The one at 60 is from the earlier brief and the one at 234 continues the spacing; the others are measured.
- The slots at 342 and 6 end in a window over their lowest ring, in a pale frame flush with the skin. The slot at 36 has no window.
- **Long slot:** one, two panels wide, over seven rings: from 42.0 m at bearing 93 down to 24.6 m at bearing 135.

### Cab

Centred at X +5.6, Y 0.

- **Drum:** 10.8 m diameter, from the crown deck up to the sill at 62.3 m.
- **Glass:** 24 flat panes leaning out 25 degrees from the sill, up to window heads that are **level** at 64.8 m. Every pane is the same height, 2.76 m along its lean (M; 2.7 m, P).
- **Panes butt together.** Draw each joint as a dark line 0.03 m wide in the base colour. There are no mullions, so this cab has none of the guide's closed mullion boxes.
- **Fascia:** from the roof rim, 15.4 m diameter, down to the window heads and in by about 1.0 m. Rim 67.5 m at bearing 118 and 66.3 m at 298, so it is 2.7 m deep on the airfield side and 1.5 m on the landside (M). Its joints lean like the shell's, about 42 round.
- **Roof:** deck at 65.8 m, sunk inside the rim, and a dark ceiling at the window heads. Together they form a closed slab.
- **Antennas:** twelve vertical whips evenly round the rim, square in section, 0.08 m thick. Four are tall (4.5 m, tops at about 72 m), four 3 m and four 2 m, mixed. Add four camera or dish shapes under 0.8 m. Nothing else.

### Base building and Terminal 2

**Do not model the base building.** OSM's Terminal 2 (way/60500080) and the walkway (way/550704743) already cover it, and they are drawn 20 m tall where the real roof is at 14.5 m. Anything built there would be buried.

- The shell, cheeks and ribbon run straight down through that block, unchanged from 14.5 m to 0, then down 3 m as a skirt.
- The tower therefore appears to rise from a roof at 20 m, and the lowest 5.5 m of its real visible shaft is hidden. That is accepted. **Do not stretch, lift or shorten the tower to make up for it.**
- **At the 20 m line** keep the skin plain: no trim, collar or roof patch, since the block's drawn height can vary. The guide's contact darkening stays at ground level, where the block hides it.

## OSM ids

- **`replaces`:** way/462265110 and way/554547693. Nothing else goes with this model.
- **Remove without a replacement:** way/550704745, a 40 m block standing for the old tower on Terminal 2. The real roof there is about 19 m. After removing it, check that Terminal 2's own 20 m roof still covers the spot. If a hole shows, put it back and report it.
- **Stay drawn:** way/60500080, way/550704743 and relation/17538425 (Terminal 1).
- **`cameraPosition`:** 37.615878, -122.383762, height 63, heading 118.

## Materials

| Part | Guide row | Colour here |
|---|---|---|
| Shell, fascia, drum | Grey painted panel, metallic-flake note | `#B4B9BE`, roughness 0.40, metallic 0 |
| Cheeks | Grey painted panel | `#5A626B`, roughness 0.55; darker than the row, from the photos |
| Ribbon | Own material; no guide row fits frosted glass | `#6F9CA3`, roughness 0.30, metallic 0, clear-glass reflection |
| Cab glass, slot windows | Clear glass | `#14191C` at the sill to `#2A3338` at the head |
| Louvre slots, ribbon bars, joints | Dark gaps, louvres | `#3A3C3E` |
| Crown deck, cab roof | White metal panel | `#D9DAD8` |
| Ceiling | Dark gaps | `#3A3C3E` |
| Whips, posts, cameras | Exposed steel, painted | `#7F858A` |

- **The shell must not look like chrome.** Photos show broad soft highlights. Do not make it metallic to get them.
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

Use at least 96 segments round the shell and 48 round the cab roof, with at least 30 rows up the shell, closest together above 40 m.

## Night

- **Ribbon:** soft blue over its full height, `#9CCBFF` scaled to 0.45 of its linear value, even from top to bottom, bars dark. It is the one bright part of the tower. This accent comes from the dossier's dusk photo.
- **Cab glass:** 0.03, warm. **Slot windows:** dark. **Shell and cheeks:** dark; no floodlight and no blue spill painted on them.
- **Obstruction lights:** two, on 0.5 m posts on the cab roof rim at bearings 28 and 208, so one shows from any side. They have a material of their own, `obstruction_light`, so the app can find them. Whether the real ones flash is unconfirmed; they burn steadily until it is known.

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

**From the cab:** the window heads are level, so the roof edge stands 15 degrees above the horizon all the way round.

## UNCONFIRMED, and what to build meanwhile

| Item | Build |
|---|---|
| Louvre slot count | Ten, as listed |
| Cab floor and eye height | Eye 63 m. Expect to move it by up to 1 m after the cab view is seen; the glass stays put |
| Slots at bearings 60 and 234 | As listed: no photo shows them clearly |
| Whether the red lamps flash | Steady |
| Place of the red lamps | Two on the roof rim, as above |
| Today's night colours | The resting blue |
| Bottom of the notch and ribbon | As in the table: measured down to 29 m, assumed below; the block hides everything below 20 m |

## Questions for the owner

None. Everything open is settled above and can be undone after the first stills.
