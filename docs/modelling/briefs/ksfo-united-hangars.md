# Brief: KSFO United maintenance hangars

Issue TC3D-702 (Model KSFO: United maintenance hangars). What these two models need beyond the [look guide](../../scenery-art-direction.md) and the ["United maintenance hangars" chapter of the KSFO dossier](../dossiers/ksfo.md#united-maintenance-hangars). Read [the modelling guide](../README.md), [the KSFO lessons](../ksfo.md) and [those of KOAK's North Field hangars](../koak.md#north-field-hangars) before the first script. Where a number here differs from the dossier, this brief wins.

- **Basis letters.** L is the lidar of autumn 2023, measured again for this brief. M is read in a film whose camera was solved on lidar corners. N is the NAIP aerial photos of 2022 and 2024. F is judged by eye on a film. D is read in the running app. **S** is chosen here, with no source.
- **The lidar decides** wherever a film disagrees with it. Films give what the lidar has no return for: door joints, windows, colours.
- **No company name, letter, logo or ghost of one,** on the fascias, doors or roofs. The real fascias carry the airline's name at both ends of the large hangar; here they are plain.
- **Exteriors only.** No aircraft, docks, vehicles, containers, fences or trees.

**The words used here.** **h** is metres above the apron, which is each model's zero. The *tower end* is the large hangar's end at u 115; the *far end* is at u -114. The *front* faces south-west, bearing 246.8. The *beam* is the deep band over the front doors; its *tips* are the parts that reach past the body. A *leaf* is one door panel. A *hood* is the low sloping box over the doors of an arch. The *tail door* is the raised panel in the middle of an arch's gable.

# Both models

## Two GLBs, two places

| | Large hangar | Arched pair |
|---|---|---|
| Script in `scripts/scenery/ksfo/` | `united_hangar.py` | `united_arches.py` |
| Output in `scenery/KSFO/` | `united-hangar.glb` | `united-arches.glb` |
| Id in the manifest | `united-hangar` | `united-arches` |
| Origin | 37.636153, -122.393676 | 37.634144, -122.393430 |
| Blender +X is **u**, bearing | 156.8, toward the tower | 156.8 |
| Blender +Y is **v**, bearing | 66.8, away from the front | 66.8 |
| Manifest `rotation`; `height` | 156.8; 0 | 156.8; 0 |
| Zero height, elevation | **2.70 m** | **2.00 m** |
| From the dossier's numbers | h less 0.35; u and v the same | h plus 0.35; u less 213.5, v plus 68 |
| Skirt | to h -5.0 | to h -5.0 |

**Why two.** The ground drawn under the hangars differs by 0.13 m with terrain flattening on and by 0.69 m with it off; the real aprons differ by 0.70 m. In one file the arches would stand 0.57 m in the ground in one of the two modes. In two files both stand right in both.

## The drawn ground

Read in the app for this brief, metres above the ellipsoid, twice 5 s apart, from the cab at 15 degrees and from straight above: the same within 0.05 m (D). Add 32.31 for elevation.

| Place | Flattening on | Off |
|---|---|---|
| **Large, origin** | **-30.33** | **-29.52** |
| Large, tower end; far end | -30.39; -30.28 | -29.62; -29.56 |
| Large, front; north-east side | -30.35; -30.32 | -29.57; -29.69 |
| Large, tips of the beam, south and west | -30.41; -30.29 | -29.84; -29.63 |
| Large, east and north corner | -30.37; -30.27 | -29.63; -29.68 |
| **Arches, origin** | **-30.46** | **-30.21** |
| Arches, four corners | -30.50 to -30.41 | -30.32 to -30.16 |
| Arches, before and behind the doors | -30.49 to -30.43 | -30.40 to -30.24 |

- With flattening on both sites are level within 0.08 m. With it off the ground falls up to 0.32 m under the large hangar's origin and 0.19 m under the arches': the skirt shows there.
- In the wide view of the cab at 60 degrees the app reads a coarser ground, up to 1.4 m off these figures. Gate on a view of 15 degrees.
- A camera's `heightM` in a stills plan is h - 30.33 for the large hangar and h - 30.46 for the arches.

## What a controller and a pilot see

The controller's eye stands at 33.64 m with flattening on and 33.68 with it off (D).

| | Cab at u, v | Eye h, on; off | Nearest part | Width in the view, 60 and 15 degrees | Height |
|---|---|---|---|---|---|
| **Large hangar** | 2413.1, -82.9 | 63.97; 63.20 | tower end, 2,298 m | 74 and 323 px | 25 and 111 px |
| **Arches** | 2199.6, -14.9 | 64.10; 63.89 | arch 2, 2,132 m | 50 and 219 px | 12 and 52 px |

- One metre is **0.72 pixels at 60 degrees and 3.2 at 15** on the large hangar, 0.78 and 3.4 on the near arch.
- The app draws nothing before them but low blocks that hide none of it. No part of the cab stands before them (D). In reality trees and sheds stand before the tower end; how much of it they hide from the cab was not measured.
- **The cab sees** the tower end square on, a strip of roof behind its parapet, the roof house over it, and the arches from the side as two humps one behind the other. The near arch hides the lowest 12 m of the tower end between v -51 and about -32.
- **The cab hardly sees the front:** it looks along it at 0.8 degrees, and 240 m of front are 2 to 3 pixels wide.
- **Never from the cab:** the far end, the north-west halves of both arches but for a line, all doors of the arches.

| Order | From the cab | From the runways and after take-off |
|---|---|---|
| 1 | A broad pale block, by far the largest thing in the north-west | The front, 250 m long: a deep white band on three piers |
| 2 | The white fascia over warmer doors, with a dark line between | Tall black openings beside closed white doors |
| 3 | A tan or pale hump low before it | Two shallow arches, one tan, one pale, with cream fronts |
| 4 | The roof house, a flat step on the skyline, three small dark windows at its left end | The roof house and its plant |

## Ten things that must be right

1. **The large hangar's height, 35.1 m,** over 102 m of width. Today it is 3 m high in the app.
2. **The fascia is 9.1 m deep, white, unbroken, and stands 0.55 to 2.1 m in front of the doors.** The line under it is dark and gets thinner from left to right.
3. **The beam is longer than the body:** it sticks out 9.6 m at the tower end and 12 m at the far one.
4. **The roof house** stands 3.5 m over the parapet, off the middle, from v -31 to the north-east wall.
5. The front has **three solid piers and two openings,** not a row of doors.
6. In the front the leaves **step back one behind the other,** 0.7 m each, from the opening to the middle pier.
7. **The arches are flat:** 15.3 m high over 58 m. Arcs of a circle, never half circles.
8. **The arches' fronts are straight walls 8 m high** that run past the arcs on both sides, with a sloping hood.
9. **Arch 1 is tan, arch 2 is paler,** and its north-west half is striped.
10. The two arches are joined by a **low gabled middle,** not by a flat roof.

## Rules against dashes

The look guide's rule: the edge of a hidden face shows through what hides it while the face's angle to the line of sight is above 0 and under d / (2 f b). From the cab d / (2 f) is 0.69 m at 60 degrees and 0.16 m at 15 for the large hangar, 0.64 and 0.15 for the arches.

| Face | Angle to the sight line, flattening on and off | Hidden by, b | Without a remedy | Build |
|---|---|---|---|---|
| **Roof behind the tower end's parapet,** rising inward by 0.049 per metre | 0.061 and 0.061 | The parapet, from 0.6 m | **Dashes at 60 degrees up to 11 m behind it,** at 15 up to 2.6 m | **Wedge,** below |
| The wedge, falling inward by 0.060 | -0.047 and -0.048 | The same | Faces away | As given |
| The roof from the wedge's low line on | 0.061 | The parapet, 12.5 m | None: limit 0.055 and 0.013 | As it is |
| **Tops of all parapets, if level** | 0.0126 and 0.0122 | Nothing; they are a pixel thin | A broken line | **Fall inward by 0.13 over 0.6 m** |
| Roof past the first ridge, u 68.5 to 26 | under 0 | | Faces away | As it is |
| Far gable's near slope | 0.054 | The first ridge, 86 m | None: limit 0.008 | As it is; it is seen over h 33.2 |
| Far gable's far slope, far parapet | under 0 | | Faces away | As it is |
| **Roof of the house, if level** | 0.0107 | Nothing | A line under a pixel | **Falls 0.018 per metre away from the tower** |
| Arches near the crown | 0 at the crown | Nothing: it is the outline | None | As it is, smooth |
| Arch 1 behind arch 2 | | Arch 2, over 60 m | None: limit 0.011 | As it is; seen over h 13.6 |
| Low strips beside the middle | -0.009 to -0.017 with a fall of 0.03 to 0.04 toward the far end (L) | Arch 2 | Faces away | That fall |
| Hoods, seen along their length | 0.026 | Nothing | None | As they are |
| Annex behind the arches | 0.026 | Hood, 60 m | None: limit 0.011 | As it is |
| Ceiling of the open bays, for eyes under 26 m | above 0 if level | The closed leaves beside it, seen on the slant | Dashes from 1 km | **Rises inward by 0.10,** and ends at the bay's own sides |

- **The wedge:** over the whole width, the roof falls to h 33.15 at u 102.4 and rises again to 33.86 at the parapet's inner foot, u 114.3. There it lies 1.2 m over the real roof. It stays 1.2 m under the parapet, so only an aircraft sees it. Accepted (S).
- **Inside of the front parapet and of the north-east one:** the inner face leans, so that the roof begins 1.5 m behind the outer face. From the low runways every roof here faces away.
- **Nothing runs on under another mass.** Where a lower roof meets a wall it ends 0.03 m inside. What ends inside another shape goes on down to its own foot under the ground.
- **From an aircraft** close above, some angles are inside the limit whatever is built. That is accepted, as at KMRY; report what the 1 km stills show.

# Large hangar

One closed shape for body, beam, tips, piers and leaves, with the two open bays as notches. House, plant and vents belong to it, with the roof left out under them (run 1); only the lamps stand in it as shapes of their own.

## Roof

**Heights along u,** the same at every v but in the dip below. L; of 201,000 returns outside the wedge half lie within 0.04 m of it, nine in ten within 0.08.

| u | -113.5 | -106 | -100 | **-62** | -22 | -16 | -11 | -2.3 | 20 | 26 | **68.5** | 102.4 | 114.3 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| h | 33.62 | 33.84 | 34.09 | **35.65** | 34.04 | 33.52 | 32.75 | 32.88 | 32.82 | 32.75 | **34.80** | 33.15 | 33.86 |

- Two very flat gables across the building, slopes of 0.04 and 0.05. Straight between the points; no smoothing.
- **Dip behind the front, far gable only** (L): between u -113.5 and -22 the roof lies 0.78 m lower from v -45 to the front, and climbs back between v -45 and -39. It fades out between u -22 and -11.
- **Decks of the tips** (L, measured again in run 1): no parapet stands between them and the roof. Behind the beam, up to v -47.3, the roof runs out over both tips: h 33.15 at u 102.4, 32.78 at 111, 33.17 at 124.0; 32.84 at -113.45, 32.88 at -125.5.

| Edge | Outer face | Top, h | Basis |
|---|---|---|---|
| Tower end's fascia | u **114.90** | **35.10** | L |
| Far end's fascia | u **-114.05** | 35.10 | L |
| Beam, front | v **-51.00**, u **-126.0 to 124.5** | 35.10 | L, 0.07 m |
| Tips, back | v -46.7 | 35.10 | L |
| North-east wall | v **50.90** | **35.15, or the roof plus 0.40 where that is higher:** 36.05 at u -62 | L |

- **Parapets are 0.6 m thick,** the tips' too: a roof begins at least 0.6 m behind a wall's face. In the films no other line shows on them: no coping, no gutter, no pale rim. **Give them none.** The pale strip along the north-east edge is the parapet's sunlit inner face.
- **Foot of the beam and of both fascias: h 26.00** (L, 640 and 208 returns within 0.1 m).

**On the roof**

| Part | u | v | Top, h | Basis |
|---|---|---|---|---|
| **Roof house** | -2.3 to 16.95 | -31.4 to 50.9 | **38.60** at the tower side, falling 0.018 per metre to 38.25 | L, but for the fall: the real roof is within 0.3 m |
| Its side piece | -13.9 to -2.3 | 33.7 to 43.0 | 38.20 | L, lowered 0.3 with the house |
| Its three windows, side toward the tower | 16.95 | **-30.5 to -27.2; -25.2 to -21.6; -19.0 to -17.1** | h 36.5 to 37.6 | M in March 2026, 1 m; September 2026 agrees within 2 m |
| Its two windows, side toward the front | **0.9 to 2.9; 5.1 to 6.0** | -31.4 | h 36.0 to 37.2 | M in three frames, 0.7 m |
| Plant 1, with a tail | -9.4 to -1.5; -9.4 to -6.7 | -44.7 to -38.6; -47.2 to -44.7 | 36.25 | L |
| Box on it | -5.5 to -3.4 | -44.3 to -42.4 | **39.10** | L |
| Plant 2 | -0.3 to 4.5 | -38.7 to -34.8 | 35.95 | L |
| Plant 3 and 4 | 5.2 to 9.2; 11.6 to 15.8 | -46.6 to -42.7 | 37.10 | L |
| Plant 5 | 30.0 to 33.6 | -47.2 to -40.0 | 36.80 | L |
| Plant 6 | -7.9 to -5.5 | -29.0 to -24.3 | 36.15 | L |

**Fifteen vents,** closed pale boxes 2.4 m square, their tops 1.25 m over the roof (L). Middles at u, v: -70.5, -36; -53.2, -36.3; -70.2, 23.7; -63.2, -8.3; -36, 19.2 (4.5 m long in u, 1.0 m high); 48.8, -33.8; 77.8, -33; 45.8, -1.3; 92, -1.3; 87.2, 32; 63.5, -5; 67.2, -5; 56.3, 27.5; 60, 27.5; 27, 12. The four at u 56 to 67 are 1.7 m square.

Tops of plant and vents fall 0.05 m away from the tower. Everything standing on the roof ends 0.3 m inside it.

## Tower end

**Half open,** by the owner's choice: as on 26 September 2026, the last leaf has slid before the first and the doorway behind stands open. Everything under the fascia stands behind it: that step is what draws the line.

| Part | v | Face at u | Basis |
|---|---|---|---|
| Pier of the beam, side view | -50.6 to -47.9 | runs out to 122.7 | L |
| **Leaf A** | **-47.9 to -34.5** in sight | **112.8** | plane L |
| **Leaf C,** before it | **-34.5 to -6.3** | **114.35** | plane L; edges M, 1 m |
| **Opening** | **-6.3 to 49.8** | notch, back wall at **89.4** | edges M, 1 m; depth S |
| End of the north-east wall | 49.8 to 50.9 | 114.90 | M |

- **No closed pier at the right end.** What looks like one in the film of March 2026 is the long north-east wall, seen on the slant. The dossier had this wrong.
- **Head:** from the fascia's foot one slanting dark face runs back and down to each leaf: to h 25.0 on A, 25.7 on C. That is the dark line, 1.0 and 0.3 m thick (M). No level underside before a leaf.
- **Joints** at the ends of A and C: flush line 0.35 m wide, the leaf's paint at tone 0.80. The step between the planes is lit as the leaves are (its normal points along +u, with a twentieth of its own direction), tone 0.60.
- **The opening is a notch like the bays of the front,** 25 m deep, with their floor, ceiling and dark walls. As a flat dark sheet 7 m behind the fascia it read as painted from 300 m. Its floor begins flush with leaf C. Its side at v -6.3 turns away from the leaf by 0.05 a metre: straight in, a strip of the floor lay hidden behind the leaf and drew dashes from the cab.
- **Closed,** as on 7 March 2026: A -47.9 to -6.3 at u 112.8, a leaf B -6.3 to 21.3 at 113.6, C 21.3 to 49.8 at 114.35, heads down to 25.0, 25.4 and 25.7.
- Leaves reach the ground and run on as the skirt. No foot band here: no picture shows one on this side.

## Front

| u | What | Face at v | Basis |
|---|---|---|---|
| -124.3 to -112.0 | **Pier** | -50.60 | L |
| **-112.0 to -49.4** | **Open bay 1** | notch, below | right edge M, 0.5 m, in three frames |
| -49.4 to -36.2 | Leaf 1, flush with the piers | -50.55 | joints M, 0.3 m, read again in run 1 in P1 and P2; planes L |
| -36.2 to -26.9 | Leaf 2 | -49.80 | the same |
| -26.9 to -17.6 | Leaf 3 | -49.10 | the same |
| -17.6 to -8.0 | Leaf 4 | -48.40 | the same |
| -8.0 to 15.7 | Leaves 5 and 6, joint at 2.9 | -47.45 | the same |
| 15.7 to 26.6 | **Pier** | -50.60 | L |
| **26.6 to 111.3** | **Open bay 2** | notch | L |
| 111.3 to 122.7 | **Pier** | -50.60 | L |

- The state is that of 26 September 2026, the newest view. **Piers are 2.7 m deep** where they stand free, under the tips (L). The tips' undersides are level at h 26.00; no wall stands before them.
- **Heads** as at the tower end: down by 0.3, 0.5, 0.7, 0.9 and 1.0 m from the first leaf to the last (S).
- **Steps between leaves:** upright faces lit by the front's own normal, `wall_white` at tone 0.65 (run 2: between the two films). Joint lines 0.25 m wide at tone 0.80, the one at u 2.9, which has no step, at 0.50.
- **Foot band:** grey-blue, h 0 to **2.25,** on the three piers, their sides, and the closed leaves. The lidar has a small ledge all along at h 2.27; two films show the colour from the ground to 2.0 to 2.4 (M). **Nowhere else:** not on the ends, not on the north-east wall.

**The open bays** are notches **25 m deep,** to v -25.5, as wide as the opening, no wider. Their back walls turn away from the tower by 0.05 a metre, about u -80 and 70, and the floors rise by 0.21 over their last 6 m toward the tower: edge-on, both drew dashes through leaf A (run 1).

| Part | Build | Basis |
|---|---|---|
| Floor | `hangar_floor`; h 0.12 at the front edge, 0.30 from 1 m behind it; its front face runs down as the skirt. Tone 1.0 at the front, falling evenly to 0.60 at the back | colour M; the rest S |
| Ceiling | `dark_gap`, from h 26.00 behind the beam at v -47 rising 0.10 per metre to the back wall. The beam's own underside before it is level at 26.00 | S |
| Sides and back | `dark_gap`; the first 2.7 m of a side beside a pier is the pier, white | S |

- In the films sun lies on the floor as far as v -16 to -18 and all behind it is black, in three frames alike. The sun of that hour does that, so no wall stands there. The app draws no shadow of the building, so **a deeper notch would show a lit hall.**
- **Nothing stands in the bays,** and the white leaf ends that show at their left jambs are left out.

## Far end and north-east side

- **Far end** (L): fascia at u -114.05 as at the tower end; under it one closed plane at u **-113.10,** v -46.7 to 49.9, head down to h 25.6. No joints. Films show it only in shade, with the airline's name on the fascia: left out. Paint as the tower end's leaves (F).
- **North-east side** (L): one plain wall at v 50.90 from end to end: of 5,600 returns nine in ten lie within 0.15 m of one plane, and no opening was found. The film of March 2026 shows all of it on the slant: plain, cream, the same paint as the leaves (M). **Nothing is mirrored and nothing invented.** The dossier's "no photo" does not hold.
- The house's wall goes on up from it in one plane, with no line between.

# Arched pair

The two arches mirror each other about u 0; the doors do not. Each end is alike but for its tail door.

| Part | Plan, u and v | Height | Basis |
|---|---|---|---|
| **Arch 1, far one; arch 2, near one** | middles u **-38.6** and **38.6**, \|v\| to 30.55 | arc of radius **39.70** about h **-24.40**: crown **15.30** | L, half the returns within 0.03 m on both |
| Outer foot of each arc | \|u\| **67.75** | 2.60, on an upright wall to the ground | L |
| Inner foot, arch 1; arch 2 | u -10.4; 10.8 | 3.5; 3.9 | L |
| Low strip, far side | u -10.4 to -6.0 | 3.54 at -10.4 to 3.68 at -6.0 | L |
| Low strip, near side | u 6.55 to 10.8 | 3.80 at 6.55 to 3.97 at 10.8 | L |
| **Gabled middle** | u -6.0 to 6.55, \|v\| to 30.8 | eaves 6.45 and 6.40, ridge **8.33** at u 0.25 | L |
| Its flat pieces over the far strip | u -8.85 to -6.0; v -30.8 to -24.4, and 24.1 to 27.0; v 27.0 to 30.6 | 5.50; 7.05 | L |
| Plant on the near strip | u 6.6 to 9.5, v 17.0 to 24.5 | 5.50 | L |
| Hatch on arch 1's crown | u -39.4 to -37.8, v 19.4 to 24.4 | 15.65, grey | L, N |
| Annex behind | u -8.6 to 8.7, v 30.6 to 34.8 | 4.15 at the wall, 4.05 outside | L |
| Shed before | u 3.8 to 11.4, v -37.2 to -30.8 | 4.60 at the wall, 3.00 outside | L |

- **28 pieces for an arc:** the middle of a piece lies within 0.02 m of the circle. Smooth shaded, hard at the gables.
- **The strips rise toward both ends,** 0.012 per metre from |v| 18.4 on, so 0.14 m over the lidar at the fronts: level, they drew dashes through the front from 1 km.
- **No ribs in the shape.** The lidar has none over 0.1 m. What shows as ribs in pictures is colour: see "Images".
- **No rim.** In four frames the gable's cream reaches the roof's edge with no line between. Give the edge none.

**Fronts,** the same at v negative (toward the front) and v positive:

| Part | Plan | Height | Basis |
|---|---|---|---|
| **Gable wall** under each arc | \|v\| **30.40** | hood to arc | L |
| **Hoods** | u -68.8 to -8.3 and 8.4 to 68.7; from \|v\| 30.40 out to **32.25** | top **8.50** at the gable, **7.90** outside | L |
| Hood's fascia | \|v\| 32.25 | 7.90 down to 7.20 | L; foot M, 0.3 m |
| Corner walls, 7.3 m at each end of each hood | \|v\| **31.75** | ground to hood | L |
| **Leaves** between them | \|v\| **31.40** | ground to 7.0; head slants out to the hood's foot | L, planes between 31.0 and 31.45 |
| Middle's own wall | \|v\| 30.80 | ground to gable | L |

**Tail doors:** the hood is cut out over their width, and an upright panel stands in the gap at \|v\| **31.20,** from the hood's foot up.

| | u | Top, h | Paint | Basis |
|---|---|---|---|---|
| Arch 1, front | -41.0 to -36.7 | 14.30 | cream | L |
| **Arch 2, front** | **32.5 to 44.8** | **14.35** | **grey** | L; film within 1.3 m |
| Arch 1, back | -45.2 to -31.8 | 14.45 | cream | L; colour S |
| Arch 2, back | 35.5 to 41.2 | 14.50 | cream | L; colour S |

- Each panel has closed sides back to the gable wall and a top falling inward by 0.2.
- **One dark gap in each front,** as seen on 26 September 2026: flush cells of `dark_gap` from the ground to h 7.0, u **-38.0 to -36.3** and **35.2 to 38.1** (M, two frames, 0.5 m). The backs have none: no picture shows them.
- No other joint, window or door is drawn. None can be made out at 2 pixels a metre, which is the best picture there is.
- Outer walls at \|u\| 67.75: plain, cream, 2.6 m high.

# Materials

All opaque and single-sided, metallic 0, reflection 1. No tone passes 1. Contact darkening as in the look guide's section 8, by `ground_shade`; under fascias, hoods and beam 0.80, fading out in 1.5 m; on the leaves of the tower end 0.90 and 0.8 m, so that the dark lines keep the film's thickness (run 2).

| Material | On | Base colour | L\*, C\* in the file | Roughness |
|---|---|---|---|---|
| `wall_white` | Large: beam, fascias, parapets, piers, front leaves, house, vents, first plant and its box | `#D9D8D1` | 86, 3.7 | 0.60 |
| `leaf_cream` | Large: leaves of the tower end, far end, north-east wall | `#D3CEBD` | 83, 9.1 | 0.65 |
| `roof_grey` | Large: roof at tone 0.92; strip between the house and u 30 at 1.0 | `#D1CDC4` | 82, 5.0 | 0.90 |
| `foot_blue` | Large: foot band | `#808389` | 55, 3.6 | 0.60 |
| `hangar_floor` | Large: floors of the bays | `#77756A` | 49, 6.5 | 0.90 |
| `plant_grey` | Large: plant but the first. Arches: plant, hatch at tone 0.6. Both: lamp heads and arms | `#ADACA8` | 70, 2.2 | 0.60; tops 0.90 |
| `arch_cream` | Arches: gables, hoods, leaves, walls, annex, shed | `#D6D3C4` | 84, 8.0 | 0.65; tops 0.90 |
| `arch_tan` | Roof of arch 1: south-east half tone 0.87, north-west half 0.632; the posts beside it | `#C7BDA2` | 77, 15.0 | 0.90 |
| `arch_pale` | Roof of arch 2, tone 0.87; the posts beside it | `#CCC9B7` | 81, 9.6 | 0.90 |
| `middle_white` | Tops of the hoods; the low roofs (gabled middle, strips, annex, shed) in the tint (1.0, 0.963, 0.896) | `#CDCCC5` | 82, 3.7 | 0.90 |
| `panel_grey` | Tail door of arch 2, front | `#B7B7B2` | 74, 2.7 | 0.60 |
| `dark_gap` | Heads, gaps, bays, house windows | `#3A3C3E`; large hangar `#3B3C3D` | 25, 1.6; 0.8 | 0.90 |
| `lamp_lens` | Lenses only | `#6F7376` | | 0.40 |

Nine materials for the large hangar, eight for the arches.

**Where the colours come from.** The film of September 2026 is overexposed: its whites are clipped. The colours serve as ratios in linear light, not as values. Where the beam is the reference, it is taken as 1.25 times what the clipped film shows (F).

| Pair | Read | Taken |
|---|---|---|
| Tower end's leaves to fascia | 0.94 in March, 0.93 in September, 0.84 on 22 May 2026; and yellower by C\* 3 to 9 | 0.91, C\* 3.8 more |
| Roof to beam, turned to one light | 0.73 | 0.74 |
| Arch 1 to beam, south-east half | 0.75; C\* 11 to 12 | 0.69; tan by source, so it may pass C\* 8 |
| Arch 2 to arch 1, south-east halves | 1.11 and 1.16 in NAIP, the second overexposed; 1.09 in the clipped film | 1.13 |
| Arch 1, north-west to south-east half | 0.85 turned to one light; 0.58 to 0.66 in the films as they are lit | 0.73, which gives 0.64 to 0.71 in the app (run 4) |
| Foot band to the white over it | 0.31 to 0.44, C\* 0 to 2, a trace of blue | 0.34 |
| Bay floor to beam, turned to one light | 0.31 or less | 0.26 |

**Targets in the app,** medians over one surface:

| Surface | In sun, L\* | C\* | In shade, L\* | At night, darkening on; off, L\* |
|---|---|---|---|---|
| `wall_white` | 62 to 72; to 79 with the sun under 20 degrees | under 5 | 36 to 47 | 11 to 17; 30 to 37 |
| `leaf_cream` | 3 to 6 under the fascia beside it | 5 to 9 | 33 to 45 | 10 to 16; 28 to 36 |
| `roof_grey` | 54 to 70; on a June noon to 76 | 1 to 3; on a June noon to 4 | 30 to 44 | 9 to 16; 27 to 37 |
| `foot_blue` | 36 to 47 | under 7 | 12 to 24 | 5 to 11 |
| `arch_cream` | 62 to 71; to 79 with the sun under 20 degrees | 5 to 10 | 35 to 46 | 11 to 17; 30 to 37 |
| `arch_tan` | 52 to 66; north-west half 45 to 52 | 10 to 17 | 28 to 42 | 9 to 16; C\* to 11 |
| `arch_pale` | 55 to 68 | 6 to 11 | 31 to 44 | 10 to 17 |
| Bays, back wall; floor | under 20 in shade, 30 in sun; 25 to 42 | under 5; under 8 | | under 6; under 12 |

- **No level surface over L\* 80 at any hour.** No sunlit wall more than 8 L\* over the lightest sunlit OSM wall that faces the same way: for the fronts, the south-west side of the long cargo building.
- **A pale wall stays under C\* 7 at night from the cab.** `leaf_cream` is the one to watch. The exception is arch 1's roof, a small piece of a sourced accent: 1.3 m of it shows over arch 2, darker than what is beside it.
- **The order counts more than the values:** fascia over leaves, arch 2 over arch 1, roof under fascia. Change only the base that misses, once.
- **When each side is lit,** on 26 September: the tower end (it faces 156.8) from the morning until about 16:30, best at 10:00 to 14:00; the front (246.8) from noon until dusk. Judge the tower end at 10:00 and the front at the films' hour.

## Images

All drawn by the script; no photo is used, not even as a pattern.

| Image | Size | For | Holds |
|---|---|---|---|
| Sheets, colour | 512 by 512 | `wall_white`, `leaf_cream`, `arch_cream` | 4.8 m, four upright sheets 1.2 m wide, at most 0.4 L\* apart: at 1 they showed as stripes on both buildings; joint 0.04 m wide at 0.94 (S). Wraps both ways |
| Sheets, relief | 512 by 512 | the same three | The same joints, strength 0.15 |
| Roof, colour | 512 by 512 | `roof_grey`, `middle_white` | 9.6 m, soft clouds of 0.5 to 3 m, at most 2 L\* apart (N) |
| Bands of the arches | 512 by 512 | `arch_tan`, `arch_pale` | One step of 5.40 m along v, below |

- **The relief is never alone.** Relief without the joint in the colour vanishes in shade.
- **Bands of the arches:** each row of pixels is one kind; the texture place runs along v only and is held on the middle of its row, so nothing mixes and no tangent is needed. One file in two halves of 256 rows: rows 8 pixels high mix as soon as the renderer has shrunk the picture 16 times, which is from about 300 m at 60 degrees.
  - **Plain with a pale line,** 1.40 m wide, 1.12 of the sheet: both halves of arch 1, the south-east half of arch 2 (N, both years). Lines at v -29.3 + 5.40 k, k 0 to 11.
  - **Striped, the north-west half of arch 2:** dark bands 2.8 m wide, middles at v -26.6 + 5.40 k, k 0 to 10, tone **0.55,** edges soft over 0.3 m (M, two frames 7 s apart, 0.3 m). They end **4.3 m before the crown;** from there to it lies a plain band at tone 0.75 (M, three frames). It is new since NAIP 2024.
- **How dark the stripes are is not settled:** the frame at 2:18 has them at 0.18 of the pale ones, the one at 2:11 at 0.85, in the same sun. 0.55 is chosen. The cab does not see them.
- **Crown line,** 0.5 m wide on both arches, flush, tone 0.916 on the picture's pale line (L, N, M).
- **Streaks on the large roof** (N): tone 0.96 over u -75 to -45, v 15 to 50, and in a band 1 m wide along the ridge at 68.5, soft over 3 m.

# Night

**No night picture of either hangar was found.** The obstacle file gives the lighting of all three records on the large one as unknown. What is known is that lamps are there: the lidar shows their heads.

| Lamps | Where | Basis |
|---|---|---|
| **17 along the beam** | u -93.4, -80.3, -67.4, -53.9, -41.2, -28.1, -15.2, -2.1, 10.7, 24.0, 37.1, 50.3, 63.1, 76.3, 89.2, 102.2 and -114.9; v -51.4 to -51.9; tops h 35.75, the last 36.1 | L |
| **5 along the tower end** | v -3.7, 8.0, 23.7, 37.3, 48.6; u 115.05 to 115.6; tops 35.8 | L |
| 8 on the ends of the arches' hoods | front u -67.9, -9.3, 9.2, 68.0, v -32.4; back u -62.3, -15.0, v 32.4, and 68.3, v 31.6; one more at u 68.4, v -30.4; tops h 10.1, but 9.45 at v 31.6 | L |
| 4 beside the arches | u -69.0 and 69.2, v 12.0 and -12.0; tops h 9.4 | L |

**Decided by the owner:** these lamps burn weakly, all else is dark.

- **Head:** a box 0.8 m wide, 0.5 deep, 0.3 high, `plant_grey`, on an arm 0.15 m thick that ends 0.3 m inside the parapet or hood. The four beside the arches stand on posts 0.15 m thick from the ground, in the arch's own paint and lit as its roof.
- **Lens:** the outward face, 0.7 by 0.25 m, and the underside, `lamp_lens`, glow **(0.32, 0.34, 0.36),** steady. The tops fall outward by 0.05 m.
- **No light painted on the walls or the ground,** no lit bay, no lit window, no red lamp, no material named `obstruction_light`.
- **What the owner then sees:** beside the Superbay hangar, whose wall is lit, two dark shapes at L\* 10 to 17 with a dotted line of faint points under the roof. From the cab at 60 degrees a lens is a quarter of a pixel, so the five of the tower end hardly show.
- Every lens stays under the lit OSM windows. By day nothing glows.

# OpenStreetMap and the manifest

Looked at in the app for this brief, buildings on, flattening on and off (D).

| Id | Drawn today | Do |
|---|---|---|
| **way/23718611**, large hangar | a slab 3 m high | **hide,** with `united-hangar` |
| **way/155793241**, arched pair | a slab 3 m high | **hide,** with `united-arches` |
| way/43677953, workshops to the west | 9 m | keep |
| way/389514646, shed to the north-east | 3 m | keep: it stands free, 16 m off the wall |
| way/155794272, workshop to the north-west | a low block in the still from the cab | keep |

```json
[
  {
    "id": "united-hangar",
    "modelFile": "united-hangar.glb",
    "scale": 1,
    "position": { "lat": 37.636153, "lon": -122.393676, "height": 0, "rotation": 156.8 },
    "replaces": ["way/23718611"]
  },
  {
    "id": "united-arches",
    "modelFile": "united-arches.glb",
    "scale": 1,
    "position": { "lat": 37.634144, "lon": -122.393430, "height": 0, "rotation": 156.8 },
    "replaces": ["way/155793241"]
  }
]
```

- **The airport's `version` stays 1.1.0.** The file says so and that version is not published. Give `version="1.1.0"` to `install`. If 1.1.0 has been published when this lands, it becomes 1.2.0.
- Every other entry, `removes`, `cameraPosition` and `card.webp` stay as they are. The KSFO terminals are being built in other trees: the second to land takes main's manifest and runs its own install on it.

# Building

- **`united_hangar.py` starts from `superbay_hangar.py`:** one closed shape on tables, leaves in planes, floors, lamps, solved cameras, `--prove`.
- **`united_arches.py` starts from `koak/north_field_hangar.py`:** vaults, hoods, leaves, and its `dashes` measure, which the large hangar takes too.
- Copy what is needed; do not import one building's script into another's.

**Pieces that float free of the rest: none.**

**Traps to expect**

- **Three planes under one fascia:** give fascia foot, head and leaves the joints' points, or open edges follow.
- **The beam meets the body at the tips.** Fascia and beam share one upright edge at each corner; build tips and body as one outline.
- **Leaf steps and jambs** go pale in shade and black at night when lit from their own side. Use the front's normal.
- **The hood is cut for the tail doors:** close its cut ends, and slope the hidden tops.
- **A notch open to the sun:** floor, sides and back need their own feet, so that no face lies in the plane of the skirt.
- **Two level feet in one plane** flicker: 3 cm between each.

**Budget**

| | Aim | Limit | GLB |
|---|---|---|---|
| Large hangar | 3,500 triangles | 15,000 | under 1.5 MB |
| Arches | 3,500 triangles | 15,000 | under 1.5 MB |

**Left out:** letters, door rails, drainpipes, ladders, roof hatches under 1 m, the small half-height boxes on the tips' decks, the porch and the containers before the middle, leaf ends in the bays, cables, stains.

# Stills

## Cameras solved for this brief

Solved on lidar corners at the building's near and far end, five to fifteen each. Turns are degrees anticlockwise from +u, as `photo` in `views.py` counts them. **Set the sign of one roll on a still before trusting it.** For the arches take 213.5 off u, add 68 to v and 0.70 to h. All 1920 by 1080.

| Film frame | u, v, h | Turn, pitch, roll | Focal length | Miss, near end | Miss, far end | Worst |
|---|---|---|---|---|---|---|
| **P1.** [Take-off, 26 September 2026](https://www.youtube.com/watch?v=MgWgBnJnHrs), 2:07 | 644.64, -598.04, 232.54 | 119.41, -30.12, -5.18 | 1550.1 | 0.3 m at 642 m | 0.6 m at 855 m | 1.7 m, the south pier's round corner |
| **P2.** The same, 2:11 | 349.64, -778.26, 274.14 | 109.22, -27.01, -8.93 | 1641.2 | 0.4 m at 712 m | 1.7 m at 942 m | 1.9 m, ridge on the far roof |
| **P3.** The same, 2:18 | -278.30, -865.75, 327.12 | 89.83, -25.03, -8.45 | 1612.3 | 1.0 m at 830 m | 0.3 to 1.0 m at 955 m | 1.1 m |
| **P4.** [Landing, 7 March 2026](https://www.youtube.com/watch?v=IshOIwXt7Xs), 1:59, zoomed | 1857.60, 243.39, 5.60 | 189.73, -1.614, 1.780 | 5445.5 | 0.6 m at 1,756 m | 0.5 m at 1,974 m | 1.1 m, the ridge |

- These replace the dossier's readings, which were 1 to 3 m off and 6.6 m at worst. That came from pier feet taken where the white ends, 2 m above the ground, and from a scale of the lens held too tight.
- P4 looks along a line 8 degrees off the hangar's axis. Its distance rests on the lens it is given, so use it for places across the tower end and for heights, not for depth.
- The frames lie in `X:/dev/towercab-3d.wt/_kept/ksfo-700/dossier/frames` as `MgW_127`, `MgW_131`, `MgW_138` and `Ish_119`. Nothing of them is committed.

## What to take

| Still | Camera | Judged on |
|---|---|---|
| **1. From the cab** | Eye 2413.1, -82.9, 64.0, aimed at 115, -20, 15; 60 and 15 degrees; both models | The order under "What a controller and a pilot see". **The main view** |
| **2. Tower end over P4,** whose film has the doors closed | P4, crop 960 to 1380 by 280 to 375 | Fascia, dark line over the leaves, house, windows, the north-east wall beyond the corner |
| **3. Both over P2** | P2, crop 500 to 1340 by 180 to 380 | Piers, bays, leaf joints, house and plant, both arches, hoods, tail doors |
| **4. Large over P3** | P3, crop 1180 to 1920 by 220 to 420 | Far end, house and side piece, tips, stripes of arch 2 |
| **5. Both over P1** | P1, crop 170 to 860 by 60 to 310 | Beam and pier at the south corner, arches, middle, foot band |
| 6. Outline | 1 km and 3 km on bearing 157 from the large origin, 10 m and 90 m high, as silhouettes | Block with a step; two humps before it |
| 7. Front, close | Eye -20, -210, 12, aimed at -20, -50, 15; 60 degrees | Leaf steps, heads, band, bays |
| 8. South corner, close | Eye 190, -130, 18, aimed at 118, -48, 20; 60 degrees | Tip, pier, fascia against beam |
| 9. North-east side | Eye 60, 330, 12, aimed at 0, 51, 18; 60 degrees | One plain wall; house flush with it |
| 10. Arches, front, close | Arches' frame: eye 10, -150, 10, aimed at 0, -30, 7; 60 degrees | Hoods, leaves, gaps, grey panel, middle, shed |
| 11. Arches, back | Arches' frame: eye -20, 150, 14, aimed at 0, 30, 7; 60 degrees | Tail doors, annex |
| 12. Plan | Straight down, 450 m wide, at u 80, v -20 | [NAIP](https://planetarycomputer.microsoft.com/dataset/naip) 2024 and 2022. The large hangar's roof lies about 11 m toward +v and 5 m toward +u there, the arches' about 3 m toward +v |

**Light,** worked out for 26 September: 10:00, sun on bearing 122 at 33 degrees; 14:00, bearing 203 at 48; the films' hour, bearing 232 at 36.5, from the edge of the sun in the bays; low sun, bearing 259 at 11; night without a sun. **A stills plan's `hour` is standard time:** 10:00 is hour 9, 14:00 is 13, the films' hour 14.65. Take 1 in all of them, 2 at 10:00, 3 to 5 at the films' hour, 7 and 10 at 14:00, 7 and 10 also at night, the rest at 10:00.

**For the owner, from the app:** 1 at 10:00, at dusk and at night, both widths; 3 beside its photo; 5; 7 by day and at night; 10.

# Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` and `hidden_levels`. "Near" is within 0.05 m for L parts and 0.10 m for M parts. S parts as built.

**Both**

1. Triangles and size within the limits; at most 4 images, largest side 512 px; at most 9 materials for the large hangar and 8 for the arches.
2. Double-sided, not opaque, open edges, inward shapes, missing tangents, faces within 0.02 m in one plane, pieces that touch nothing: 0 of each. No skirt ends above h -5.0. No material `obstruction_light`.
3. **Dashes,** by the measure of `north_field_hangar.py`, from the cab's eye with flattening on and off, at 60 and 15 degrees: none, or named in `DASHES_LEFT` with the still that clears it.
4. No image holds a letter. No tone over 1.
5. Glow on `lamp_lens` only, every channel at most 0.36.
6. `manifest.json` after all KSFO scripts install, in any order: every earlier entry kept, the two added, version 1.1.0, `removes` and `cameraPosition` unchanged. `check_scenery.py --strict scenery/KSFO` passes. The GLBs that were there before, and `card.webp`, are the same files.

**Large hangar**

- **L1.** Extent without lamps: u -126.0 to 124.5, v -51.0 to 50.9, top 39.10.
- **L2. Rays down at v 5:** u -100, -62, -40: 34.09, 35.65, 34.77. u 44, 68.5, 90: 33.62, 34.80, 33.75. **u 102.4 and 108: 33.15 and 33.49.** At u -62: v -48 gives 34.87, v -42 gives 35.26.
- **L3.** Rays down on the house at u 16, 7, -1.5, v 0: 38.58, 38.42, 38.27. On plant 1, 3 and 5: 36.25, 37.10, 36.80, each within 0.06.
- **L4.** Every parapet's top face falls inward by 10 degrees or more. At the north-east edge the top is 36.05 at u -62 and 35.15 at u 90.
- **L5. Tower end,** rays along -u from u 135 at h 15: v -40, -30, -10: **112.8, 114.35, 114.35**, on `leaf_cream`; **v 0, 10, 40: 89.4**, on `dark_gap`. At h 30, v -40, 0, 45: 114.90, on `wall_white`. At h 25.5: `dark_gap` at v -40 and 10, `leaf_cream` at v -30.
- **L6. Far end,** rays along +u from u -135: h 15, v 0: -113.10; h 30: -114.05. **North-east,** rays along -v from v 70 at h 10 and 30, u -90, 0, 90: 50.90.
- **L7. Front,** rays along +v from v -60 at h 15: u -118, 21, 117: -50.60; -42: -50.55; -31: -49.80; -21: -49.10; -10: -48.40; 0 and 10: -47.45; **-80 and 70: -25.5**, on `dark_gap`. At h 30 all of them, and u -125 and 124: -51.00.
- **L8. Foot band:** rays at h 1.2 meet `foot_blue` at u -118, -42, -10, 21, 117; at h 2.6 `wall_white`. From both ends and from the north-east at h 1.2 none meets `foot_blue`.
- **L9.** Floors: rays down from h 10 at u -80 and 70, v -30: 0.30, `hangar_floor`. Rays up from h 10 at v -46 and -26: the ceiling at 26.1 and 28.1, within 0.1. Toward the tower, at v 20: floor 0.30 at u 100, ceiling 26.09 at u 110 and 27.99 at u 91.
- **L10.** Leaf steps, heads and jambs are lit as the front they stand in. Counts: 3 windows toward the tower and 2 toward the front, 15 vents, 22 lamps, 2 bays, 1 opening toward the tower, 8 leaves.

**Arches**

- **A1.** Extent without lamps: u -68.8 to 68.7, v -37.2 to 34.8, top 15.65.
- **A2. The skin at 24 places on each arc** within 0.03 m of radius 39.70 about h -24.40. Rays down at v 0: u ±38.6: 15.30; ±58.6 and ±18.6: 9.89; ±65.6: 4.70.
- **A3.** Middle: 8.33 at u 0.25, 6.75 at u -5, 6.88 at u 5. Strips: 3.60 at u -8.5, 3.90 at u 9, both within 0.05.
- **A4.** Hoods, rays down at \|v\| 31.3, u ±20 and ±60: 8.21. Rays along v at h 7.5: 32.25.
- **A5.** Rays along +v from v -45 at h 4: u ±65: -31.75; ±25: -31.40; -37.2 and 36.5: `dark_gap`. At h 11: u -39, 40: -31.20; u -50, 25: -30.40.
- **A6.** The panel at u 40, h 12 on the front is `panel_grey`, and it is the only one.
- **A7.** Bands: read back through the GLB, the north-west half of arch 2 has 11 dark bands at tone 0.55 within 0.03, the other three halves none.
- **A8.** Counts: 4 tail doors, 2 gaps, 12 lamps. Both ends' steps lit as the fronts they stand in.

**Proved by breaking, each must fail the gate named:**

| Break | Fails |
|---|---|
| **The wedge left out:** roof rises from u 68.5 straight down to the parapet's foot | 3 and L2 |
| **The opening toward the tower closed by a leaf** | L5 and L10 |
| Both leaves of the tower end in one plane | L5 |
| **Foot band carried round the ends** | L8 |
| Bays closed by leaves | L7 |
| Leaf steps lit from their own side | L10 |
| Arcs as half ellipses of the same crown | A2 |
| Stripes on arch 1 instead of arch 2 | A7 |
| The grey panel on arch 1 | A6 |
| A lamp's glow at 1.0 | 5 |

If a count or height disagrees with the tables, the tables win: report it and correct the gate.

# Stages

Each at most about 100 modeller calls. A run that reaches 80 with a part still open reports and stops there. Runs 1 and 3 may go side by side, each in its own tree.

| Run | Build | Judged on |
|---|---|---|
| **1. Large hangar, shape** | Roof with its wedge, parapets, beam and tips, both ends, leaves, bays, house, plant, vents, lamps, in plain paints | Stills 2 to 9 without images; gates 1 to 3, L1 to L10; its breaks |
| **2. Large hangar, look and app** | Images, tones, night; installed; lessons in `docs/modelling/ksfo.md` | All its stills; all gates; "In the app" |
| **3. Arches, shape and look** | Everything of the arches with images and lamps | Stills 3 to 5, 10 to 12; gates 1 to 5, A1 to A8; its breaks |
| **4. Arches, app, and the two together** | Installed; colours; lessons; the whole base looked at | Still 1 and the owner's set; gate 6; "In the app" |

# In the app

Gates, after runs 2 and 4:

1. **Ground at both origins** within 0.12 m of the bold figures, flattening on and off, from the cab at 15 degrees. A larger miss is reported before any height is changed.
2. **Order:** the cab at 60 and 15 degrees at 10:00, 14:00, with the sun under 10 degrees, and at night with darkening off and on; then 300 m and 1 km on bearings 157 and 247, 3 km on 157 from 90 m up; then straight down with the models off and on; then flattening off, cab and one close view.
3. **No line, dash or crawl** on the tower end's fascia, its doors, the beam or the arches' skin, from the cab at 60 and 15 degrees, two stills 0.5 m apart with the tower hidden, flattening on and off. **The fascia first:** it is where the roof behind it would show.
4. The dark line over the two leaves and the open doorway read from the cab at 15 degrees, and at 60 the block's outline comes first.
5. The ranges under "Targets in the app". The roof and the arches' crowns in low sun first.
6. Neither OSM slab shows. The three neighbours stand.
7. **Ground line all round:** no gap, nothing floating, no buried door. The satellite picture holds the real shadow along the north-east side and the real roof beside the front. They stay: report a pale strip with a still, add no plate.
8. The bays read as dark at 10:00, 14:00 and in low sun: no lit back wall, no picture of the real roof on the floor.
9. Night: walls under C\* 7, nothing brighter than the lit OSM windows, no lens that flashes on and off between two stills 0.5 m apart at 15 degrees.
10. The tower's own cab view passes again, since the airport is published as one.

**Calibrations,** measured once and written into `docs/modelling/ksfo.md`, no gate afterward: L\* and C\* of every paint in one load of the app; distance from the lidar's returns to the nearest face, by part, expected half within 0.05 m on walls, arches and the roof outside the wedge, and 0.10 on the hoods behind the arches (`X:/dev/towercab-3d.wt/_kept/ksfo-700/dossier/lidar/ul.npy`, frame `U_` in `py/lib.py`); the largest miss of stills 2 to 5 at both ends.

# Chosen here

| Item | Build |
|---|---|
| Two GLBs, two scripts | The drawn ground asks for it |
| Zero height at each apron, not the dossier's zero | No height in the manifest, ground darkening where the ground is |
| Wedge behind the tower end's parapet | 11.9 m long, up to 1.2 m over the real roof |
| House's roof falls away from the tower | Up to 0.3 m off the lidar |
| Opening toward the tower | A notch 25 m deep, as the front's bays |
| Front as on 26 September 2026: both bays open, five leaf planes closed between them | The newest view |
| Bays 25 m deep, dark, empty, with a floor | |
| Leaf ends at the bays' jambs | Left out |
| Thickness of the dark heads on the front | 0.3 to 1.0 m |
| Foot band up to h 2.25 | The ledge in the lidar; the films have 2.0 to 2.4 |
| Far end without joints, in the leaves' cream | |
| Backs of the arches: tail doors cream, no gaps | |
| Two gaps in the arches' fronts | As seen; the only opening there |
| Upright sheets of 1.2 m on all walls | No picture is sharp enough to show any |
| Stripes of arch 2 at tone 0.55 | Between two frames that disagree |
| Lamps: size of the heads, that they burn, how strongly | See "Night" |
| All base colours | From ratios, set against what KSFO's and KOAK's hangars measured in the app |

# Questions for the owner

Both are answered by the owner, on 28 December 2026.

| Question | The owner's answer, and built | Not taken |
|---|---|---|
| **Doors toward the tower.** They stood open by half in three of the four dated views: autumn 2023, 22 May 2026 and 26 September 2026; closed on 7 March 2026 | **Half open:** a dark field from v -6.3 to 49.8, 41 by 19 pixels at 60 degrees | Closed |
| **Night.** No picture exists; the lidar proves the lamps | **Weak lamps,** walls dark | All dark; or the fascia and beam washed by the lamps, as on the Superbay hangar's wall |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Anything changed outside since 26 September 2026 | As described; look for a newer dated view before release |
| Night, both hangars | Weak lamps, the owner's choice |
| Joints and doors of the far end | None |
| Backs of the arches: colours, door state | Closed, cream |
| What the stripes on arch 2 are; a coat half laid would be gone in a year | Striped |
| True depth and inside of the bays | 25 m, dark |
| Whether the tower end's foot has the blue band: trees and sheds hide it | None |
| Which lamps are for the letters and which for the apron | All alike |
