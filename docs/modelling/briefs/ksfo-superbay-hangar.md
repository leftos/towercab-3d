# Brief: KSFO Superbay hangar

Issue TC3D-698 (Model KSFO: Superbay hangar). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Superbay hangar" chapter of the KSFO dossier](../dossiers/ksfo.md#superbay-hangar). Read [the modelling guide](../README.md), [the KSFO lessons](../ksfo.md) and [those of the KOAK hangar](../koak.md#oakland-maintenance-center-hangar) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters** P, L, M, N, F and I are the dossier's. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **Every L row was measured again for this brief** on the lidar of September and November 2023, and laid over it: half the returns lie within 0.07 m of the folds given here, 0.03 m of the spine and 0.15 m of the end slopes.
- **M rows were read in films and photos whose cameras were solved.** Where several show a part they agree within 0.6 m; a part seen in one only says so. NAIP gives surfaces, never positions of high parts.
- Where a source seems to disagree by less than 0.2 m, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exteriors only.** No lettering, not even the worn ghost on the tan panel. No aircraft, vehicles, fences or masts.

| | |
|---|---|
| Script | `scripts/scenery/ksfo/superbay_hangar.py`, started from `scripts/scenery/koak/maintenance_hangar.py` |
| Output in `scenery/KSFO/` | `superbay-hangar.glb`, one file, no `role` |
| Origin | 37.626549, -122.376466: the middle of the hangar (L) |
| Blender +X is **u**, bearing | 27.8, along the spine, away from the tower |
| Blender +Y is **v**, bearing | 297.8 |
| Manifest `rotation`, and the axis for `views.at` | 27.8 |
| Manifest `height` | 0. The app draws the ground here at 2.50 m, 0.15 m over the lidar's zero height; that is accepted |
| Skirt | 5 m, to h -5.0, on every wall and leaf |

**The words used here.** **h** is metres above the origin. The *spine* is the raised trough along u; its *rims* are its two high edges at v ±15.9. A *fold* is one ridge with its two slopes. The *gable walls* are the closed ends at u ±69; the **south-west** one, at u -69, faces the tower. A *leaf* is one door panel. The *gutters* are the white linings of the valleys. The *lean-to* is the low annex on the south-west wall.

# Rulings

| Point | Ruling and reason |
|---|---|
| State | **As it stands.** Orchestrator's decision: no work of the renovation shows in the films of 26 September 2026 |
| Lattice mast beside the south corner | **Left out,** with its dish and red lamps. Orchestrator's decision |
| Doors | **All closed, four leaves on each side.** Every film shows another opening, so an open door is chance |
| Red lamp on the spine | **None.** The FAA obstacle file calls the hangar lit red. A night film published on 17 August 2026 shows the near end in 78 frames within one minute: no red there, while the red lamps of the lattice mast beside it are plain. Recent footage wins |
| Floodlights | **Built and lit.** The same film shows the wall toward the tower as the brightest thing on that side of the field |
| Symmetry | The east corner lies outside the scan. It mirrors the south one (I); Aerial 03 agrees |

# What the controller sees

The cab's eye is at u -1348.0, v 18.1, h 63.5 (63.0 above the tower's drawn ground at 2.95). It looks along the spine.

- **The wall's corners** stand 1,281 and 1,283 m off on bearings 24.7 and 32.4, the horns (near ends of the rims) at 1,288 m on 27.9 and 29.3.
- Below the horizon lie the horns 1.1 degrees, the fascia 1.6, the wall's foot 2.8.

One metre is **1.3 pixels** at 60 degrees and **5.7** at 15. The wall is 220 pixels wide and 1,000. Behind the roof lies dark water, so **the roof line is the sharpest edge in this view**.

**In order of what is noticed:** the broad pale wall with its tan panel; the roof line, two horns with a dip between; the end slope, cream to the right and patched grey to the left; fascia, dark line and two dark joints; the lean-to. The fire station and shed before the foot are OSM's and stay.

**Hidden from the cab** are the folds, both door sides and the north-east wall. An aircraft on the 28s sees them all.

## Six things that must be right

1. **The roof folds,** 12 m deep at the spine and 1 m at the doors, with white gutters along all fourteen valleys.
2. **The spine is a trough:** two rims at 38.1 m, the middle at 34.2.
3. **At each gable three planes meet:** a flat trapezoid in the middle, narrow at the top and wide at the foot, and a steeper plane on each side.
4. **The tan panel is sunk 0.7 m and ends 4.85 m above the ground.** Below it the wall is beige and sunk further.
5. **The left half of the slope over the tower's wall is patched grey;** the right half is cream with a dark end.
6. **At night the wall is lit** by three bright bars, not evenly.

# Parts and sizes

## Roof

**One closed shape,** symmetrical about u 0 and v 0. Heights are h; between the columns lines are straight.

| Distance from the middle, \|v\| | 15.9 | 25 | 40 | 60 | 75 | 83 | 85.2 |
|---|---|---|---|---|---|---|---|
| **Ridge** (L) | 38.05 | 36.7 | 34.6 | 31.7 | 29.6 | 28.5 | 28.2 |
| **Valley** (L) | 26.0 | 26.1 | 26.2 | 26.5 | 26.8 | 26.95 | 27.0 |

- **Ridges** at u -59.75 + 17.08 k, k 0 to 7. **Valleys** midway, at u -51.21 + 17.08 k, k 0 to 6. Across u every slope is straight; along v it twists a little, so cut it at every column of the table.
- **Gutters:** a white strip 1.0 m wide along each valley, flush, from the spine to the door edge (N, both years).

**Spine,** \|u\| up to 59.75 (L): level at 34.2 across \|v\| up to 4.4, then rising 0.3575 m a metre to the rims, 38.3 at \|v\| 15.9. Its outer faces stand upright at \|v\| 15.9, from the rim down to the folds: 0.2 m at a ridge, 12 m at a valley.

**The ends,** both alike. Past the last ridge, at \|u\| 59.75, everything falls to the gable gutter at \|u\| **68.0**:

- **Over the folds,** \|v\| over 15.9: one plane strip from the last ridge to the gutter.
- **Middle trapezoid:** from 34.2 to 26.2.
- **Side planes:** from the spine's own surface, falling **1.46 m a metre** along u. They meet the trapezoid on a slanting line, from \|v\| 4.4 at the top to about 15.7 at the foot. Work the line out from the two planes.

| \|v\| | 0 to 14 | 25 | 45 | 65 | 80 | 84.5 | 85.8 | Basis |
|---|---|---|---|---|---|---|---|---|
| Gable gutter | 26.2 | 26.35 | 26.6 | 26.9 | 27.15 | 27.2 | 27.25 | L |
| **Rim of the gable fascia** | 26.46 | 26.65 | 26.94 | 27.21 | 27.46 | 27.55 | 27.8 | L |

## Edges

| Part | Gable walls | Door sides | Basis |
|---|---|---|---|
| Fascia face | u **-69.10** and 69.35 | \|v\| 85.8 | L |
| Its top | the rim above | in the folds' rhythm: 28.6 at a ridge, 27.8 at a valley and at the corners | L |
| Its foot | 1.40 m under the rim: 25.06 in the middle, 26.2 at the corners | level, 26.2 | M; L |
| Inside of the rim | falls straight from the top to the gutter, no level face | falls from the top to the roof at \|v\| 85.2 | S |
| Underside | back to the strip below | the head, see "Doors" | L; M |

- **The rims fall inward by 12 degrees or more.** A level rim draws dashes from afar.
- **Under the gable fascia stands a set-back strip of wall,** 0.32 m behind the wall's face: u -68.72 and 68.98, from 24.86 up to the underside (L). Cream, at tone 0.22 in its top 0.4 m: 0.13 to 0.26 of the wall in the February film, the dark line every film shows. The step down to the wall's top at 24.80 slopes outward and has tone 0.25: at the wall's own tone it caught the sun as a pale line.

## South-west wall, the one the tower sees

Cream, face at u **-69.04**, from the ground to 24.80, v -82.95 to 82.95 (L).

| Part | v | h | Build | Basis |
|---|---|---|---|---|
| **Tan panel** | -14.9 to 14.9 | 4.85 up to the fascia's underside | Face at u **-68.35**, cheeks in cream | L |
| **Beige base** under it | the same | ground to 4.85 | Face at u **-68.0**; the panel's foot is `dark_gap`; a floor in the recess, `roof_dark` at tone 0.30, falls outward from h 0.30 to 0.12; both ends | L, M |
| Long dark joint | 69.7, 0.45 wide | ground to 24.8 | Flush cell, `dark_gap` | M, four films |
| Short dark joint | 32.9, 0.55 wide | 18.2 to 24.8 | The same | M, four films |
| Vent | -79.8, 0.9 wide | 20.7 to 22.1 | Flush, `gable_cream` at tone 0.55: 0.66 of the wall in the February film | M, two films |
| Pale blue-grey sheets | 33.4 to 34.6; 44.4 to 46.2; 47.1 to 48.3 | 10.4 to 18.2; 5 to 10.6; 5 to 10.6 | Flush, tone | M, December 2025 |
| Ochre sheets | 52.4 to 53.1; 38.6 to 39.4 | 5 to 10.6 | Flush, tone | M |

- **Tone on the tan panel** (vertex colour, edges fading over 0.8 m): a margin of 1.4 m at both sides at 1.0; between h 18.8 and 22.6 0.80; between 11 and 15.5 0.86; the rest 0.93. These are old dirt. They must not read as letters.
- **Tone on the cream:** the pale sheets (0.87, 0.95, 1.00), the ochre ones (1.00, 0.95, 0.88). They differ from the wall in tint, by under 3 L\*. No streaks.

**The corners.** The wall stops at \|v\| 82.95 and the outer leaf begins at \|u\| 68.2, \|v\| 83.75. Close the notch between with one slanting upright face of `dark_gap`, ground to 24.8 (L, M): the dark upright line at the wall's right end in every film.

**North-east wall:** face at u **69.3**, panel at 68.6, base at 68.2, gutter at 68.2, the same heights (L). No joints, vent or lean-to: nothing shows them.

## Doors

Both sides alike. The south-east side is measured closed in the lidar; the north-west one stood open there, and mirrors it (S).

| Part | u | v | h | Basis |
|---|---|---|---|---|
| Outer leaves | \|u\| 34.3 to 68.2 | \|v\| **83.75** | ground to 24.7 | L |
| Inner leaves | 0 to \|u\| 34.3 | \|v\| **84.62** | ground to 24.7 | L |
| Grey head band, **inner leaves only** | their whole width | flush | 21.7 to 24.3 | M, film of 22 May 2026 |
| Line between the inner leaves | 0, 0.35 wide | flush | whole height | M |
| Step at \|u\| 34.3 | | upright face, 0.87 deep | whole height | L |
| Head, over the leaves | whole width | one slanting face from the leaves' tops out to the fascia's foot at \|v\| 85.8 | 24.7 to 26.2 | M |
| Floor under the eave | \|u\| up to 68.2 | from the leaves to \|v\| 85.6 | 0.30, falling outward to 0.12 | S |

- **The step is `door_pale` at tone 0.45,** not `dark_gap`: seen almost edge-on a black step breaks into dashes (KSJC).
- **The head is `dark_gap`** and slopes, so no level face lies behind the fascia.
- **The floor** is `roof_dark` at tone 0.30. Its front face runs down as the skirt. The satellite picture shows the roof's edge there.

## On the spine

| Part | u | v | h | Build | Basis |
|---|---|---|---|---|---|
| **Four pairs of wells** | -59.35 to -51.4; -25.25 to -17.3; 17.5 to 25.4; 54.2 to 59.35 | -4.0 to -0.45 and 0.45 to 4.0 | floor 31.25 | Sunk boxes with a curb 0.25 m thick to 34.45 round each pair and between the two, and a guard rail 0.06 m thick on it at 35.05. Floors `spine_white` at tone 0.55, sides at 0.45 | L |
| Plant box | 10.6 to 13.3 | -4.2 to 0.6 | 36.5 | Closed box, `steel` | L |
| Small unit; rail frame | -48.7 to -47.5; -51.6 | -1.7 to -0.5; -3.0 to 3.0 | 35.7; 36.1 | Closed box; one rail on four posts, 0.08 thick | L |
| **Aerials** | -55.0; -55.0; -59.2; -58.9; -57.6; -57.0; 57.9 | 0.0; -3.9; 0.7; 3.9; -3.9; 4.1; 4.1 | 40.0; 41.3; 40.3; 39.4; 38.4; 38.3; 38.8 | Poles 0.10 thick; those over a well's edge stand on its curb. The first carries a cross-bar 2.4 m long along v at 39.6 | L, M |
| **Posts on the rims** | at all eight ridges | ±15.75 | 39.4 | 0.12 thick, 16 of them | L |

- **Stain:** the middle of the spine, \|v\| up to 4, is tone 0.88 between u -17 and 17, and 0.95 from there to the wells at -51 and 51 (N). In patches 2 to 4 m long, never as a pattern.
- Curbs and boxes go 0.3 m into the roof, and box tops fall 0.05 m to one side.

## Tones of the roof

| Where | Paint | Basis |
|---|---|---|
| Folds, \|v\| 15.9 to 70.4 | `roof_cream` | N, M |
| **Dark strips,** \|v\| 70.4 to the door edge | `roof_dark`, but the gutters stay white, and a pale cap 0.5 m wide runs along each ridge, `roof_cream` | N, M |
| South-west end slope | v -15.9 to -70.4 `roof_cream`, -70.4 to -85 `roof_dark`, **15.9 to 85 patched,** below | M |
| Slope from the ridge at u -59.75 to the valley at -51.21, v 50 to 85 | `roof_dark`, tone 0.85 | N |
| The same slope, v -34 to -70.4 | `roof_dark`, tone bluish (0.92, 0.95, 1.00) | N |
| North-east end slopes; both trapezoids | `roof_cream`, the slopes' last 15 m dark; tone 0.97 | N |

**The patched half,** in upright bands from edge to edge of the slope. M, read in four films from four places, 0.4 m. "Dark" is `roof_dark`; "pale" is `roof_cream` at tone 0.82; "plain" is `roof_cream` at (0.74, 0.76, 0.78).

| v | Tone | v | Tone |
|---|---|---|---|
| 15.9 to 16.8 | dark | 36.2 to 39.0 | **dark** |
| 16.8 to 19.6 | pale | 39.0 to 41.6 | pale |
| 19.6 to 20.3 | dark | 41.6 to 48.7 | **dark** |
| 20.3 to 22.0 | pale | 48.7 to 51.9 | pale |
| 22.0 to 29.7 | **dark** | 51.9 to 52.4 | dark |
| 29.7 to 30.4 | pale | 52.4 to 55.5 | pale |
| 30.4 to 31.0 | dark | 55.5 to 72.8 | plain |
| 31.0 to 35.2 | pale | 72.8 to 73.3 | dark |
| 35.2 to 36.2 | pale, a dark line 0.3 wide at 35.3 | 73.3 to 85 | plain, tone 0.9 of it |

## Lean-to

A closed block, u -78.7 to 0.03 m inside the wall, v **-79.9 to -24.8** (L).

| Part | Size | Basis |
|---|---|---|
| Roof, white | 7.70 at the wall, falling to 7.05 at the outer edge | L |
| Walls | `lean_grey`, upright ribs; along the top of the three free sides a flush pale band 0.85 m high, `spine_white` at tone 0.80 | M |
| **Roller doors,** outer side | v -48.5 to -53.3; -54.5 to -59.4; -60.6 to -65.5; -66.8 to -71.6; to h 5.0. A fifth, smaller: -73.9 to -76.9, to h 3.9 | M, December 2025 |
| Three dark windows | v -34.4 to -35.9 and -36.9 to -38.3, h 5.1 to 5.7; v -42.2 to -46, h 4.3 to 4.7 | M |

Doors are flush cells of `spine_white` at tone 0.70, the small one 0.86, with a line of `dark_gap` 0.15 m high at the head, all closed. A grey dome over the south end in one film is not the building.

# Footprint, OSM ids and the manifest

- **Hide two:** way/23718381 (the hangar, drawn as a box 40 m high) and way/586738087 (the lean-to). Both were seen drawn in the app for this brief. The model covers both but for the 3 to 4 m by which OSM lies too far along u and v.
- **Keep** way/157225049 (fire station) and way/157165393 (gabled shed). They are drawn before the wall's foot, as in reality.

Entry in the shared `scenery/KSFO/manifest.json`, written by `install` in `common/manifest.py`:

```json
{
  "id": "superbay-hangar",
  "modelFile": "superbay-hangar.glb",
  "scale": 1,
  "position": { "lat": 37.626549, "lon": -122.376466, "height": 0, "rotation": 27.8 },
  "replaces": ["way/23718381", "way/586738087"]
}
```

- **The airport's `version` becomes 1.1.0,** once for this model, Terminal 1 and Terminal 2 together. The file says 1.0.1 today. Give `version="1.1.0"` to `install`, which never lowers a number; if the file already says 1.1.0, it stays.
- The entries `tower` and `international-terminal`, `removes`, `cameraPosition` and `card.webp` stay as they are.

# Geometry, image, or left out

- **Geometry:** roof with folds, spine and ends, rims, fascias, walls, sunk panel, leaves, wells, plant, aerials, posts, lean-to, lamps.
- **Flush cells of another material or tone:** gutters, ridge caps, dark strips, patched slope, joints, vent, odd sheets, head bands, roller doors, windows.
- **In an image:** ribs of the walls, seams of the roof, the floodlight on walls and doors.
- **Left out:** drainpipes, lamps of the lean-to, handrails, wall doors, door rails, vents under 1 m, and what is not the building: lattice mast, telephone mast, white tank and light masts by the west corner, sheds, fences, signs, containers, vehicles.

**Pieces that float free of the rest: none.**

# Materials

Eleven, all opaque and single-sided, metallic 0, reflection 1.

| Material | Used on | Base colour | Roughness |
|---|---|---|---|
| `gable_cream` | Both gable walls, cheeks, strip under the fascia; the base under the panel at (0.70, 0.64, 0.56) | `#D1CAB7` | 0.65 |
| `panel_tan` | Tan panels | `#989077` | 0.70 |
| `door_pale` | Leaves; head bands at tone 0.45, steps 0.45, middle line 0.60 | `#D3D4D0` | 0.60 |
| `fascia_buff` | All fascias and the insides of their rims | `#A5A297` | 0.65 |
| `roof_cream` | Folds, ends, ridge caps, pale bands | `#C9C5B8` | 0.90 |
| `roof_dark` | Dark strips and patches, floors before the doors | `#8E9290` | 0.90 |
| `spine_white` | Spine, gutters, lean-to roof and its pale parts | `#D8D4C7` | 0.90 |
| `lean_grey` | Lean-to walls | `#989C9C` | 0.65 |
| `dark_gap` | Joints, corner notches, heads, windows | `#3A3C3E` | 0.90 |
| `steel` | Plant, aerials, posts, rails, lamp boxes | `#8C9194` | 0.60 |
| `flood_lens` | Lamp lenses only; dark by day, as in two films | `#6F7376` | 0.40 |

**No tone passes 1.** A vertex colour over 1 is cut to 1 in the file.

**Four bases were set on the app's stills:** `gable_cream` and `panel_tan` came out too grey, `roof_dark` too blue, and `spine_white` passed L\* 80 on a June noon.

**Dark roof paint is never `dark_gap`:** that material turns blue-black on a large face. Keep it for lines.

**Where the colours come from.** No photo is calibrated, so they serve for ratios in linear light against the sunlit cream wall beside them.

| Part | Reading, times the wall | Taken |
|---|---|---|
| Cream wall | `#CCC5B7`, L\* 79.7, C\* 7.9 on 6 December 2025. It is a warm paint by source, so it may pass C\* 8 a little | L\* 81 in the file |
| Tan panel | 0.37 to 0.53 on that day; 0.38 to 0.62 in two films of September 2026 | 0.48 |
| Beige base; lean-to | 0.63; 0.55 | 0.63; 0.57 |
| Fascia | 0.58 to 0.63 in September 2026, 0.70 to 0.76 in February | 0.62 |
| Dark, pale and plain sheets of the slope | 0.46 to 0.53; 0.72 to 0.80; 0.68 to 0.74 | 0.50; 0.79; 0.73 |
| Folds, against the spine | 0.88 in sun, 0.65 to 0.72 away from it (NAIP 2022; 2024 is overexposed) | 0.80 |
| Dark strips, against the spine | 0.52 and 0.45 | 0.42: haze lifts dark roofs |
| Doors | In May 2026 as bright as the wall, and neutral | 1.1 |
| Roller doors, large and small | 0.77 and 0.97 on 6 December 2025 | 0.78 and 0.96 |

**Targets in the app,** medians over one surface:

| Surface | In sun, L\* | C\* | In shade, L\* | At night, darkening on, L\* |
|---|---|---|---|---|
| `gable_cream` | 63 to 70 | 6 to 10 | 34 to 46 | see "Night" |
| `panel_tan` | 42 to 50 | 9 to 14 | 19 to 30 | see "Night" |
| `door_pale` | 66 to 73 | under 4 | 37 to 48 | see "Night" |
| `fascia_buff` | 49 to 56 | under 8 | 23 to 34 | 8 to 14 |
| `roof_cream` | 60 to 70 | 4 to 9 | 33 to 46 | 10 to 17 |
| `roof_dark` | 44 to 51 | under 5 | 18 to 30 | 6 to 13 |
| `spine_white` | 67 to 76, **never over 80** | 4 to 9 | 38 to 50 | 11 to 17 |

- **Shade on the tower's side:** the sun reaches that wall from late morning on. At 9:00 it is in shade, and may then be up to 16 L\* lighter than the shed, as a pale wall.
- Judge colour in the app only, and change only the base that misses. The tone between two surfaces matters more than either.
- Contact darkening as in the guide's section 8, by `ground_shade`. Under the fascias 0.80, fading out in 1.5 m.

## Images

Four, none over 1024 px, all drawn by the script. No photo is used, not even as a pattern.

| Image | Size | Holds |
|---|---|---|
| Ribs, relief | 512 by 512 | 5.6 m, **thirty-two upright ribs 0.175 m apart** (M), strength 0.08: at 0.25 a sun along the wall drew stripes 18 L\* deep from 300 m. Wraps both ways. For `gable_cream`, `panel_tan`, `lean_grey` |
| Roof seams, colour | 512 by 512 | 4.8 m, **eight seams 0.60 m apart** (S), running **from ridge to valley** (N). Each 0.92 of the sheet, 0.03 m wide; sheets up to 1 L\* apart |
| Roof seams, relief | 512 by 512 | The same seams, strength 0.30. Both for `roof_cream` and `roof_dark` |
| Floodlight, glow | 1024 by 1024 | Four level strips, each 172 m wide and 32 m high, h -5 to 27: the south-west wall, one door side, and two black ones |

- **Seams need colour as well as relief:** with relief alone they vanished on the roofs built this week.
- **Counts that halve evenly** (32 and 8 in 512) average to flat when they shrink. The wall's ribs are under a pixel from 300 m.
- **The glow needs a scale of its own,** since the ribs repeat and the light does not. Keep one set of texture places in metres, and give the glow image a scale and shift with a Mapping node. The exporter writes it as `KHR_texture_transform`, which CesiumJS reads. The hangar's script sets it itself, since no second script needs it yet.
- **The app applies that transform:** its night stills show three soft lights where they belong.
- Tangents only on the five materials with relief. Record "drawn by the script" as the source.

# Night

Source: a [film of a taxi and take-off](https://www.youtube.com/watch?v=7EQkIXEqOmU) published on 17 August 2026, from 9:12 to 12:00. The levels are read as ratios; the peak is the guide's limit for a floodlit wall, 0.25 of the wall's own colour.

| Light | Build | Basis |
|---|---|---|
| **Three floodlight bars** on the south-west wall | Nine lamps each. Middles at v 54.5, 0 and -54.3. Outer bars: 1.35 m apart, box 1.0 along v, u -70.35 to the wall, h 24.62 to 24.95. Middle bar: 1.25 m apart, u -69.68 to the panel, h 23.6 to 23.9 | L; nine counted in two films |
| Their lenses | The outward face, 0.9 by 0.25 m, and the underside. Glow **(0.90, 0.95, 1.0)** | F |
| **Nine lamps along each door side** | One at each valley's end and one at each corner, u -68.4, the seven valleys, 68.4. A cube of 0.5 m on the fascia, middle at h 26.6, glowing on its five free faces, (0.90, 0.95, 1.0) | M for the north-west side; the south corner's lamp shows too, the rest of the south-east side I |
| **Light on the wall** | The glow image, table below | M |
| Red lamps, windows, roof, lean-to | Dark | |

**Glow on the south-west wall,** linear luminance, set on the app's stills so that wall and panel both meet the values below. The colour is the cream paint's, on the tan panel too: in the tan's own the app showed the panel brown, and the film does not. Mirror in v, blur over 2 m, no hard edge:

| \|v\| | 0 | 8 | 14 | 16 | 26 | 36 | 44 | 50 | **54** | 58 | 64 | 74 | 82 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| h 18 to 24 | 0.120 | 0.100 | 0.080 | 0.052 | 0.056 | 0.064 | 0.080 | 0.108 | **0.135** | 0.125 | 0.088 | 0.058 | 0.054 |
| h 14 | 0.105 | 0.088 | 0.076 | 0.051 | 0.054 | 0.062 | 0.078 | 0.098 | 0.110 | 0.102 | 0.080 | 0.058 | 0.054 |
| h 11 | 0.080 | 0.076 | 0.072 | 0.050 | 0.053 | 0.060 | 0.074 | 0.090 | 0.100 | 0.094 | 0.076 | 0.058 | 0.054 |
| h 4 | 0.076 | 0.074 | 0.072 | 0.050 | 0.053 | 0.060 | 0.074 | 0.090 | 0.100 | 0.094 | 0.076 | 0.058 | 0.054 |
| h 0 | 0.85 of the row above | | | | | | | | | | | | |

- The step at \|v\| 14.9 is sharp to 0.1 m. In the film the panel is as light as the wall at its edges and lighter under its lamps. **Judge with night darkening off first,** the app's default: the panel's edge lies 3 to 6 L\* under the wall there, and level with it with darkening on.
- **Doors:** 0.055 all over, and under each lamp a soft stripe 4 m wide, 0.080 at h 24 falling to 0.055 at h 8.
- **The north-east wall stays dark** (S): no film shows it. It shares `gable_cream` and `panel_tan`, so shift its texture places in h until they fall in a black strip. The ribs are upright and do not change by that.
- **On the screen,** worked out through the tone curve: under the outer bars L\* 39 to 46, between them 25 to 32, at the ends 21 to 28, tan panel 34 to 40 under its lamps and 25 to 31 low down, all under C\* 13. The lenses are white. Everything stays below the terminals' lit glass.
- All steady; nothing flashes, and by day nothing glows. No material named `obstruction_light`, and no light painted on the ground.

# Building and judging

## The script and its helpers

**Start from `maintenance_hangar.py`:** one closed roof shape with undersides and dark lines, leaves, the rib relief with its mirror traps solved, solved photo cameras, `--masses`, `--draft`, `--break` and `--install`. Drop trusses, ducts, stairs and office front. Copy from it what is needed; do not import from it.

- **Roof, walls and leaves are one shape:** `Solid` and `Solid.strip` in `common/mesh.py`, after `Wing` in the start script, on a grid of u (ridges, valleys, both gutter edges, caps) by v (the table's columns and 70.4). The rest is `box`, `extrude` and `pillar`.
- **Images, checks, stills and install** are the helpers of `common/` that the start script already calls; `photo` in `views.py` takes the solved cameras.

## Traps to expect

- **The spine's upright sides meet folded slopes.** At every ridge and valley the side needs the fold's own point, or open edges follow.
- **At the ends the side planes die into the trapezoid.** Cut both where they cross; rounding makes slivers of a triangulated fan.
- **The curbs of the first and last wells** stay inside \|u\| 59.35. **The lean-to's roof** ends 0.03 m inside the wall, no more, or it shows through.
- **Thin poles** may flicker at 1 km; that is allowed. The horns and rims may not.

**Budget: aim for 7,000 triangles,** 2,600 of them in the roof; the limit is 30,000. The GLB stays under 2.5 MB, aim 1.

## Stages

| Stage | Build | Judged on |
|---|---|---|
| 1. Masses | Roof, spine, ends, walls, lean-to. One grey | Stills 1, 3, 9, 10; gates 3 to 8 |
| 2. Walls and doors | Fascias, sunk panel, joints, corners, leaves, floors | Stills 1, 2, 4 to 8; gates 9 to 13 |
| 3. Roof tones and top | Gutters, strips, patches, wells, plant, aerials | Stills 2, 9, 10; gates 14 to 16 |
| 4. Images and night | Ribs, seams, lamps, glow | All stills; gate 17 |
| 5. In the app | Install, version, ground, colours | "In the app" |

## Stills

Cameras in u, v and h. Turns are degrees anticlockwise from +u, as `photo` in `views.py` counts them; a positive roll lifts the picture's right side. Set one roll against the photo's horizon before trusting the sign.

**Checked for obstacles** in the lidar and in the OSM outlines: no line of sight to the parts named is blocked, but for the fire station and shed before the foot of the south-west wall, which stand there in reality too. Put both into stills 1, 2 and 11 as grey blocks: u -143 to -123, v -41 to 25, 5 m high; and u -149 to -123, v 34 to 51, 6 m high.

| Still | Camera | Compare with |
|---|---|---|
| **1. From the cab, day, dusk and night** | Eye -1348, 18.1, 63.5; aimed at -69, 0, 18; 60 and 15 degrees wide | The order under "What the controller sees". **The main view** |
| **2. South-west wall, from the runway** | Eye -432.06, -48.41, 3.91; turn 21.851, pitch -4.318, roll -1.283; focal length 1333.8; 1920 by 1080 | [Film of 3 February 2026](https://www.youtube.com/watch?v=ju0sysSrvog) at 1:48.8, frame 85 of `-ss 92 -vf fps=5`. Misfit 2.1 pixels, 0.6 m. **Lay the still over it** |
| **3. Outline** | 1 km and 3 km on bearing 208 from the origin, 10 m high; the 3 km one as a silhouette | Low corners, two horns, dip |
| 4. West corner, close | Eye -112, 118, 14; aimed at -69, 80, 14; 60 degrees | Fascia, notch, joint at 69.7, lamp |
| 5. South corner, close | Eye -125, -150, 20; aimed at -69, -83, 12; 60 degrees | Lean-to, vent, notch, leaves in two planes |
| 6. North-west doors | Eye 40, 330, 10; aimed at 0, 85, 13; 60 degrees | Leaves, head, scalloped edge |
| 7. South-east doors | Eye -843, -759, 4.3; turn 54.0, pitch 3.1, roll -3.0; focal length 1461; 1920 by 1080 | [Film of 22 May 2026](https://www.youtube.com/watch?v=VHfOZty2bTc) at 4:04. Misfit 1.7 pixels |
| 8. North-east wall | Eye 320, 60, 10; aimed at 69, 0, 15; 60 degrees | Aerial 03 for the tones |
| **9. From the north-east, high** | Aerial 03, the camera in the dossier's "Silhouette check" | Folds, spine, wells, white gutters, dark strips. **The best view of the roof** |
| **10. Plan** | Straight down, 200 m wide, at the origin | NAIP 2022. Its roof lies 7 m toward +v at the eaves and 10 m at the rims |
| 11. After take-off | Eye -621.02, 175.26, 57.12; turn 7.977, pitch -9.745, roll -15.179; focal length 1337.4; 1920 by 1080 | [Film of 26 September 2026](https://www.youtube.com/watch?v=MgWgBnJnHrs) at 1:48.8, frame 78 of `-ss 96 -vf fps=6`. Misfit 2.6 pixels. **The newest view:** patched slope, panel, lean-to |
| 12. Night, from the taxiway | Eye -978, 514, 5; turn -29.8, pitch -3.6, roll -0.2; focal length 1759; 1920 by 1080 | The night film at 10:00. Misfit 1.9 pixels |

**Light:** day is 14:00, sun on bearing 225 at 50 degrees. Morning is bearing 110 at 30, with the tower's wall in shade. Dusk is bearing 245 at 6. Night has no sun. Take 1 in all four, 2 by day and dusk, 6 and 12 at night, the others by day; 9 once more in the morning.

**NAIP** comes from the public `naip` collection of the Planetary Computer; the 2024 file is linked in the dossier. Fetch photos from their links; nothing of them is committed.

**For the owner, from the app:** still 1 by day, dusk and night, both widths; 2; 9; 11; 12.

## Gates

**These must pass, or the build is not done.** On the GLB read back from disk, beside `measure.standard` (limit 30,000) and `hidden_levels`. "Near" is within 0.10 m for L parts, 0.25 m for M and N parts; S parts as built.

1. Triangles at most 30,000; GLB at most 2.5 MB; 4 images; largest side 1024 px; 11 materials.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents, faces within 0.02 m in one plane: 0 of each.
3. Extent: u -78.7 to 69.35, v -86.3 to 86.3 with the lamps, top 41.3. No skirt ends above h -5.0.
4. Rays down on the ridges at u -59.75, -8.51 and 42.73, v ±25, ±60 and ±80: 36.7, 31.7 and 28.91.
5. Rays down on the valleys at u -51.21, 0.03 and 51.27, the same v: 26.1, 26.5 and 26.89, on `spine_white`.
6. Spine at u -35 and 35: 34.2 at v 2; 36.20 at v ±10; 38.24 at v ±15.7.
7. **South-west end, rays down at u -64:** 30.08 at v 0; 31.07 at v ±13; 31.37 at v 25; 29.19 at v 60. At v 0 and ±13 the slopes along u are 0.97 and 1.46.
8. Rims: 26.46 at v 0, 27.21 at v 65 and 27.46 at v -80, 0.05 m behind the fascia's face. Every rim's top face falls inward by 9.5 degrees or more.
9. **Rays along +u from u -100** at h 15: 69.04 at v 40 and -40, 68.35 at v 5. At h 3, v 5: 68.0, on `gable_cream` whose tone, the mean of its three channels, is 0.633 within 0.02, and the same at the north-east end. At h 26.2, v 40: fascia, 69.10. At h 25.2, v 60: 68.72.
10. The same rays meet, at h 21: `dark_gap` at v 69.7 and 32.9; `gable_cream` at v 31 and 72, and at v -79.8 at tone 0.55 within 0.02. The odd sheets carry their tints within 0.02 in each channel. At h 16, v 32.9: `gable_cream`. At h 5.2, v 5: `panel_tan`; the panel's foot is at 4.85.
11. **Leaves,** rays along v at h 10, both sides: 83.75 at u ±50, 84.62 at u ±15. At h 23, u 15: `door_pale` at tone 0.45; at u 50: tone 1.
12. A ray up from h 25, \|v\| 85.3, u 20 meets `dark_gap` by h 26.2. No level face lies between h 24.6 and 26.3.
13. Floors: a ray down from h 5 at \|v\| 85.3, u ±20 meets `roof_dark` between h 0.12 and 0.30. So do rays down from h 5 at u -68.5 and 68.75, v 0, in the recesses.
14. **Roof paints,** rays down: `roof_dark` at v 78, u 4; `roof_cream` at v 60, u 4, and on the ridge at v 78, u 8.57. At u -64: `roof_dark` at v 26, 45, 37.6 and -78; `roof_cream` at v 33, 50, 65 and -50.
15. Counts: 14 gutters, 8 wells, 7 aerials, 16 posts, 5 roller doors (tone within 0.02 of 0.70 or 0.86), 45 lamps.
16. Lean-to: rays down at v -50 give 7.68 at u -69.4 and 7.08 at u -78.3.
17. Glow: `flood_lens`, and the image on `gable_cream`, `panel_tan` and `door_pale`; none elsewhere. Read back through the GLB's own texture places: 0.135 within 10 percent at v 54.5, h 19; 0.125 within 10 percent on the panel at v 0, h 19; under 0.07 at v 82; under 0.001 anywhere on the north-east wall. No `obstruction_light`.
18. No image holds a letter, and none but the reliefs a pixel over C\* 15. `manifest.json` after all KSFO scripts install, in any order: every earlier entry kept, `superbay-hangar` added, version 1.1.0, `removes` and `cameraPosition` unchanged. `check_scenery.py --strict scenery/KSFO` passes. `tower.glb`, `international-terminal.glb` and `card.webp` are the same files as before.
19. **Five gates are proved by breaking them:** make the spine level (gate 6), sink nothing in the wall (9), put all leaves in one plane (11), swap the two halves of the end slope (14), light the north-east wall (17). Each must fail.

If a count or height disagrees with the tables above, the tables win: report it and correct the gate.

## Calibrations

**Measured once, written into `docs/modelling/ksfo.md`, and no gate afterward.** A miss is reported with its size.

- **Distance from the lidar's returns to the nearest face:** half within 0.07 m on the folds, 0.03 on the spine, 0.15 on the end slopes, 0.05 on walls, 0.10 on leaves. The cut lies in `X:/dev/towercab-3d.wt/_kept/ksfo-697/dossier/lidar/sbuv.npy` (u, v, elevation; take 2.35 off).
- **Still 2 laid over its photo:** joints, panel edges, fascia and horns within 0.6 m.
- **L\* and C\* of each paint in the app,** against "Targets in the app". At night L\* along the wall at h 15, darkening on and off: three humps, the outer ones about twice the ends in linear light.

## In the app

20. **Ground first, and a gate.** Measured on this branch for this brief, metres elevation:

| Point | u, v | Latitude, longitude | Flattening on | Off |
|---|---|---|---|---|
| **Origin** | 0, 0 | 37.626549, -122.376466 | **2.50** | 2.79 |
| South-west wall, middle | -71, 0 | 37.625983, -122.376841 | 2.49 | 2.48 |
| West corner | -69, 84 | 37.626351, -122.377673 | 2.46 | 2.44 |
| South corner | -69, -84 | 37.625646, -122.375989 | 2.52 | 2.41 |
| North and east corner | 69, ±84 | 37.627452, -122.376944 and 37.626746, -122.375261 | 2.48 and 2.52 | 2.50 |
| Lean-to, outer side | -79, -52 | 37.625701, -122.376362 | 2.51 | 2.27 |

The page gives heights over the ellipsoid; these are tied to the tower's known ground, 2.95 and 2.98. Read them twice, some seconds apart: with flattening on, all within 0.10 m. Then `height` stays 0. With it off the model stands on the origin's 2.79, so its feet lie 0.3 to 0.5 m over the ground outside; the skirt covers that and nothing is changed.

21. Order: the cab's own view, 60 and 15 degrees, at 14:00, at 9:00, with the sun under 10 degrees, and at night with darkening on and off. Then 300 m, 1 km and 3 km on bearing 208, 40 m at the west corner, and straight down with the model off and on.
22. In sun `gable_cream` is at most 8 L\* over the lightest OSM wall that faces the same way, or the difference is reported: here the fire station is the only one near. No roof surface passes L\* 80 at any hour.
23. Neither OSM box shows. **The satellite picture holds the real shadow** on the ground along the south-east and north-east sides. It stays. Report any white strip along a wall with a still, and add no plate.
24. Ground line all round with flattening on and off: no gap, nothing floating. No line or dash through walls, fascias or rims from the cab, at 300 m and at 1 km.
25. At night from the cab the wall reads as lit by lamps from above, never as a glowing box, and never brighter than the International Terminal's glass.
26. Tower and International Terminal still pass their own cab views, since the airport is published as one.

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Whether outside work has begun since 26 September 2026 | As described; look for a newer dated view before release |
| North-west leaves when closed, and their grey head band | As the south-east ones |
| North-east wall close up and at night; lamps along the south-east doors | Plain, with its panel, dark; as on the north-west side |
| Red lamp on the spine | None. If a dated view shows one: a lens 0.5 m wide at u -55, v -0.3, h 41.5, steady |
| East corner of roof and doors; seam spacing; what stands in the wells | The south corner mirrored; 0.60 m; empty, with a dull floor |
