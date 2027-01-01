# Brief: KJFK control tower

Issue TC3D-470 (Model KJFK scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Control tower" chapter of the KJFK dossier](../dossiers/kjfk.md#control-tower). Read [the modelling guide](../README.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Build:** `scripts/scenery/kjfk/tower.py`, giving `scenery/KJFK/tower.glb`, `role: tower`. The base building, its plant block and the whole bridge to Terminal 4 are part of it.
- **Origin:** the shaft's axis at ground level, **40.642518, -73.781309** for the app: the scan's middle, 40.642508, -73.781303 in NAD83, moved by the [dossier's datum shift](../dossiers/kjfk.md#datum). Heights **h** are metres above that ground, 3.71 m NAVD88.
- **Axis:** Blender +X is **u**, bearing 150.7, toward the bulging front. +Y is **v**, bearing 60.7. The dossier's b is minus v. Manifest `rotation` is 150.7, and so is the axis for `views.at` and `views.turn_of`.
- **Basis letters:** **L** laser scan of 2017, checked on 2013-14, 0.1 m. **M** solved photo, 0.2 m. **P** published, **O** OSM, **S** settled here because no source shows it: build it as given, judged on the stills.
- **The model is a mirror image about v 0** except where a line says otherwise.
- Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exterior only.** No logo, no lettering, no photograph. There is no owner choice in this brief.

## Rulings

| Point | Ruling |
|---|---|
| Radome | As it stands today, although the radar is to be replaced from January 2027 |
| Violet light on the rear face | Left out: one night's evidence |
| Red light on the radome | Built: it is the lamps' own light on the white bowl |
| Warm light on the undersides | Left out: spill from the apron |
| Hoist mast of 2019, the paler panel of 2024 | Left out: the mast is gone, the panel is a repair |
| Undersides of bulge and ramp floor | **Level.** They only look bowl-shaped from below |
| Gutter walk behind the coping, 88.0 m | Not built: the coping's top runs level to the glass |
| Rail infill | None: posts and one rail |

## Last build

The first build passed all its measured checks. The art review of its stills asks for these changes and no others, in one run, in order of worth. The changed rows further down carry the same marks and already hold the new numbers. Tune only where a row says so.

| Mark | Seen from | Change | Pass in the app |
|---|---|---|---|
| **[C1]** Glass of bulge, ramp floor, base, bridge and roof light | Every distance. The photos show dark glass between pale bands. Built, glass and bands are one grey (bulge front at 300 m: L* 33 to 36 on bands of 35), side panes reach 51 at 1 km, and one pane a floor turns white at noon (96 to 99) | `bulge_glass`: `#1E252A`. `base_glass` keeps `#1E3034`. Both: roughness 0.60, `specularFactor` 0.3 with `specularColorFactor` 5.0 (1.5 seen squarely), as KIAD's `band_glass` ended. Pane tones, drawn bars and their alpha stay | Noon, 40 m to 1 km: L* 8 to 28, b* under 0; no pane over 35, the one that mirrors the sun included. Bulge glass at least 10 L* under the band beside it, in sun and in shade. Low sun: at least 15 under the band. Night, unlit: 2 to 12. One correction allowed: `specularFactor` down to 0.15 at the same product |
| **[C2]** Bulge, narrower toward its foot | Outline, to 3 km, from the front, the rear and the quarters | New half widths cv in the table of the bulge: 12.5 at the deck as before, 9.75 at the underside, not 10.25, one set fitted to all three solved photos. f, cu, the ends of the side arcs and their radius stay | Near corners within 0.35 m in views 1, 2 and 3, or the worst named: 0.40 at 77.9 m in view 3, 0.36 in two others. Far corners in view 3 within 0.55 m |
| **[C3]** Radome at night | To 1 km. Grey bowl with four red patches; the photo of October 2026 has it red almost all round | One red ring on the bowl in place of the patches, as in the table of the night | From 300 m on bearing 230: facing a lamp L* 36 to 48, C* 42 or more; midway between two lamps C* 20 or more; no grey part on the bowl; the lamps stay the brightest red |
| **[C4]** Rails | To 300 m, and the nearest thing outside the cab. Dark lines on the sky (L* 35); in both photos of 2012 they are pale, with a post at every pane | The rails' strip, with what else reads it (rail and lamp posts, the box, the radar's post): `#B9BDBF`. Posts of the bulge's and the ramp floor's rails at every pane joint, not every second | Noon: sun L* 56 to 70, shade 40 to 56. Night, from the cab: 24 at most |
| **[C5]** Shaft and rear block | To 1 km. Warm concrete against cool metal is weaker than in the photos: C* 3 to 3.5 on the shaft, 0.7 to 1.8 on the rear block | `shaft_concrete`: `#D1C8B5`. `rear_panel`: `#BAB1A0` | Noon, sunlit: shaft L* 54 to 68, C* 4 to 9; rear block C* 2 to 8. Low sun: C* 11 at most. Night: C* 7 at most |
| **[C6]** Floor of the open parking | 40 m to 1 km. A pale floor (L* 47 to 52) under a dark back wall (6); the photo is dark throughout | The recess floor takes `dark_gap`, not `matt_top` | L* 30 at most, noon and low sun |

**Kept, after looking:**

- **Underside of the ramp floor: level at 34.0 m.** A camera solved from the photo of July 2012, which looks up at it from near the ground, puts the far lower corner at 33.5 to 34.1 m, the near one at 34.0 to 34.1 and the line on the shaft at 33.6 to 34.1. The 1.2 m read in March 2024 is that camera's error, and so is the 1.3 m sideways, which the bulge's far corner shows as well.
- **Lamps and dark panels in the sun.** L* 47 to 50 and 47 to 48 do not show beside their neighbours. Their ranges are widened below; no colour moves. The lamps' base is the look guide's for every airport.
- **Base building.** From under 30 m it is plain, and so is the real one in July 2012: flat panels with thin joints. No detail is added.
- **Cab glass, day and night.** At night its panes measure L* 7 to 8 seen squarely, close by and from 300 m, and the one sliver seen along the wall 13.5, against 5 to 13.
- **Undersides, fascia, whips, radar bar, lit panes, louvres, bridge and coping** stay as built.

**Checks that change with it:** the corners of the bulge, the colours of shaft and rear block, the bowl's light, the posts of the two rails, the paint of the recess floor, and roughness and reflection of both glasses, where strength is `specularFactor` times `specularColorFactor`. All others stay and must pass; the look guide's 5.5 for coated glass does not hold for this model.

**Stills to take again in the app:** bulge and ramp floor from 40 to 45 m, base from 75 m, 300 m on bearings 105 and 240, 1 km at 15 degrees on bearings 60, 150 and 240, each at noon; 300 m on bearing 150 and 1 km on bearing 240 in low sun; 300 m on bearing 230 and 1 km on bearing 240 at night; from the cab on headings 75 and 315, day and night. Aim the night still from bearing 105 at the tower: the last one shows only Terminal 4.

## Six things that must be right

1. **The lopsided top:** the glass bulge to one side, the blank block to the other, the small cab above both.
2. **The bulge** is three glazed storeys between four pale bands, a wide arc with two sharp corners, narrowing downward.
3. **The bands run on as thin fins** along the shaft after the glass has stopped.
4. **The shaft** is square, straight and sharp-edged, with no taper.
5. **The small eight-sided cab** leans outward, its blank grey fascia as tall as its glass, with the flat white radome on top.
6. **The single ramp floor** a third of the way up, with the same sharp plan.

## Shaft and cab

Every level of the cab is a square with cut corners: **A** is from the axis to a main side, **C** half a main side's length. Its eight points are (+-A, +-C) and (+-C, +-A). The main sides face 60.7, 150.7, 240.7 and 330.7.

| Height | A | C | What | Basis |
|---|---|---|---|---|
| 97.8 | | | Radome crown | L |
| 97.2 | radius 2.95 | | Radome's widest line | L |
| 95.45 | 4.15 | 1.8 | Ring, top; the radome's foot has radius 2.4 | L, M |
| 93.73 | 5.80 | 3.07 | Eave, top of the fascia | L |
| 92.95 to 92.60 | 5.2 to 4.15 | 2.8 to 1.8 | Roof deck inside the eave, falling inward to the foot of the ring. The scan has it level at 92.72 m; level, it would draw dashes through the fascia | L, slope S |
| 91.3 | 5.11 | 2.70 | Glass head | M |
| 88.95 | 4.45 | 2.35 | Glass foot, on the coping's top | L, M |
| 88.95 to -3.0 | square, 5.08 | | Shaft | L |

- **Shaft:** four flat sides, hard corners, one shell from the skirt to the coping, no cap or floor inside.
- **Shaft joints,** in the texture: level pairs 0.66 m apart, the middle of each pair at 71.15 m less 3.72 m times 1, 2, 3 and so on, and one pair at 71.15 m (M). One single line at 87.8 m. Upright joints at 0.95 and 2.9 m each side of the middle, on all four sides (M on one).
- **Coping:** level, from the shaft's faces in to the glass foot. Coping and glass share their eight points: no lip, ledge or gap.
- **Glass and fascia** lie in one slanting plane a side, from the foot out to the eave.
- **Panes:** 12. Two on each main side, one on each corner side.
- **Mullions:** closed boxes 0.12 m wide, 0.10 m deep (S), in the middle of the main sides; 0.18 m wide at the eight corners. From 88.95 to 91.3 m.
- **Fascia joints:** one in the middle of each side, in the texture.
- **Eave:** 0.25 m thick at the top, its inner face leaning in and down to the roof deck.
- **Ceiling:** the dark underside of a closed slab, its edge at 91.45 m and 0.6 m inside the fascia, rising 0.35 m inward.
- **Ring:** eight upright walls. Its top 0.45 m is a paler band.
- **Drum:** left out, since no photo after 2012 shows it.
- **Radome:** round, 32 segments. Foot radius 2.4 at 95.45, 2.75 at 96.4, 2.95 at 97.2, then a low dome by radius and height: 2.8, 97.26; 2.4, 97.35; 2.0, 97.50; 1.6, 97.61; 1.2, 97.68; 0.8, 97.73; 0, 97.80 (L).
- **Whips,** 0.06 m square, foot on the eave at u, v, top at h (M, 0.3 m): dark at -5.6, 0.9, 97.5; -2.7, 5.5, 98.4; 2.3, 5.75, 98.4; 5.0, 4.1, 98.1; -5.2, 3.9, 97.7; white at -5.6, -1.3, 98.4; -5.8, 3.0, 97.5; 4.6, -4.0, 98.5; 2.5, -5.8, 96.3; 2.7, -5.7, 97.9. These ten are not mirrored.
- **Lamps:** four pairs on posts 0.08 m thick from the ring's top, at u +-3.0, v +-2.8 (M, 0.4 m; the 2012 photos and the night photo of October 2026 together show all four). Each pair is two balls 0.5 m across, centres 0.6 m apart along v, at 96.9 m.

## Front bulge

In plan each level is an arc through the front point (f, 0) and both corners (cu, +-cv), and on each side an arc of radius 27.5 m from the corner back to the shaft's side at v +-5.08, bulging outward.

| Height | What | f | cu | cv **[C2]** | Side arc ends at u | Basis |
|---|---|---|---|---|---|---|
| 85.85 | Band 1, top, and the deck | 14.6 | 11.85 | 12.5 | -3.9 | L, M |
| 85.2 | Band 1, foot | 14.6 | 11.7 | 12.4 | -3.9 | M |
| 82.2 | Band 2, top | 14.5 | 11.3 | 11.9 | -3.5 | M |
| 81.55 | Band 2, foot | 14.4 | 11.15 | 11.75 | -3.4 | M |
| 78.6 | Band 3, top | 14.0 | 10.75 | 11.1 | -2.4 | M |
| 77.9 | Band 3, foot | 13.8 | 10.6 | 10.9 | -2.3 | M |
| 74.95 | Band 4, top | 12.9 | 10.1 | 9.95 | -0.4 | M |
| 74.2 | Band 4, foot, and the underside | 12.6 | 9.9 | 9.75 | 0.0 | M |

- **The widths cv below the deck** are one set fitted by least squares to the solved photos of April 2012, July 2012 and March 2024, each weighted by its camera's error and the near corners held to 0.35 m, good to 0.3 m **[C2]**. The photos disagree: April 2012 and March 2024 alone give 10.2 at the underside, the near corner of July 2012 alone 9.15 to 9.3.
- **Between two levels** the skin is ruled straight, so each storey is one lean and the whole curves in going down.
- **Glass stops at u 0.8** on both sides, on every storey (M). From there a dark return wall, `bulge_glass`, runs parallel to v straight in to the shaft.
- **Behind u 0.8 only the bands go on,** each as a closed plate as high as its band, level above and below, tapering to nothing at the shaft. Two neighbouring plates have open air between them.
- **Bands** stand 0.05 m proud of the glass.
- **Bars** in each storey: two level ones, 0.55 m under the band above and 0.65 m over the band below. Uprights divide the front arc into **14** equal panes (M, about) and each side, from the corner back to u 0.8, into **6** (M). They are pale, 0.12 m wide and 0.10 m deep: geometry. The level bars go on the glass picture, without its reflection.
- **Corner posts:** 0.25 m wide, pale, over the full height.
- **Deck** at 85.85 m, matt. **Rail** at 86.95 m, 0.08 m thick, 0.25 m inside the edge, a post at every pane joint **[C4]**.
- **Underside** level at 74.2 m, panel joints every 1.9 m in the texture.

## Ramp control floor

The same build with one storey (L for the plan, M for the levels).

| Height | What | f | cu | cv | Side arc ends at u |
|---|---|---|---|---|---|
| 38.6 | Upper band, top, and the deck | 15.05 | 12.05 | 13.05 | -4.5 |
| 37.9 | Upper band, foot | 15.05 | 11.9 | 13.0 | -4.5 |
| 34.75 | Lower band, top | 14.6 | 11.6 | 12.25 | -3.7 |
| 34.0 | Lower band, foot, and the underside | 14.4 | 11.45 | 12.15 | -3.5 |

- Glass stops at u -0.8. Panes and bars as on the bulge. Rail at 39.7 m, posts as on the bulge **[C4]**.
- **Radar bar:** 3.4 m long, 0.25 m high, on a post 0.15 m thick at u 7.5, v -5, its middle at 41.7 m (M, 2012). It stands still.
- Everything else on this deck is left out.

## Rear block

| Height | Rear face at u | Basis |
|---|---|---|
| 85.85, deck | -17.2 | L |
| 77.95, underside | -15.45 | M |

- Sides upright at v +-5.12, flush with nothing: 0.04 m proud of the shaft. Bands of pale panel at 85.85 to 85.15, 82.2 to 81.55 and 78.65 to 77.95 m, going round all three faces and on along the shaft to the fins, flush there (M).
- Two rows of tall blank panels between them, upright joints at u -15.1, -13.3, -11.45, -9.6, -7.8 and -5.95 (M); on the rear face at v +-3.1 and 0 (S). No window.
- **Underside:** from u -10.7 outward a dark louvre, flush, with four level pale bars; inside that, panel (M).
- **Deck:** two flush dark cells, v +-4.2, u -15.9 to -13.2 and -12.9 to -10.8 (L). Rail at 86.95 m as on the bulge.
- **On the rail:** four whips 0.06 m square to 88.4 m at u -16.8, v +-4.8 and u -9.5, v +-4.6 (L), and one flat box 0.8 by 0.5 by 0.4 m, its middle at 88.3 m, u -9.2, v 0 (M).

## Base building and bridge

| Part | Plan | Heights | Basis |
|---|---|---|---|
| Upper block | u -2.8 to 19.5, v +-16.9; its front bows out to u 20.9 at v 0 | roof 13.8, parapet 14.15 | L |
| Terrace block | on to u 25.6, straight | roof 9.55, parapet 9.9 | L |
| Rear wings | u -13.1 to -4.6, v +-18.5 | roof 6.2, parapet 6.8 on all sides, the front one too | L |
| Trough behind them | u -4.6 to -2.8, v +-18.5, and on to u 0.5 outside v +-16.9 | roof 4.7, parapet 6.8 on the outer sides | L |
| Raised roofs on the wings | u -12.7 to -6.9, v 3.3 to 6.4 on both sides of the bridge | 7.1 | L |
| Annexe at the wings' back wall | u -17.0 to -13.1, v -17 to -3: a plain closed block | 3.8 | L, 2014 and 2017; NAIP 2024 |
| Box on the upper roof | u 3 to 6, v 12 to 14 | 15.35 | L |
| Plant block | u 25.6 to 33.3, v +-6.6 | roof 4.95, parapet 5.3 | L |
| Unit on the plant block | u 26.7 to 29.8, v -4.0 to 1.9 | 7.0 | L |
| Foot of the shaft, rear | u -6.9 to -5.08, v +-5.1 | 15.45 | L |
| Roof light, upper roof | u 12 to 15, v -3 to 3 | 16.2 | L for front edge, sides and top; its 3 m length M |
| Bridge | u -68.7 to -6.9, v -2.65 to 2.65 | eaves 13.3; roof 13.3 from the far end to u -34.5, 13.7 from there to the tower, a plain step between | L; end O |
| Box at the far end of the bridge | u -70.0 to -62.5, v +-2.2 | 15.95 | L |

**Walls of the upper and terrace blocks,** from the top (M, 0.3 m):

| Height | Wall |
|---|---|
| 14.15 to 13.0 | Pale band |
| 13.0 to 12.0 | Dark panel |
| 12.0 to 10.3 | One long band of dark glass, joints every 1.85 m |
| 10.3 to 9.9 | Dark panel |
| 9.9 to 8.55 | Pale band, on the terrace's front too |
| 8.55 to 5.2 | Dark panel, blank |
| 5.2 to 4.0 | Pale band, on the plant block too |
| under 4.0 | Open parking: a recess 5 m deep with a dark back wall and a floor at 0.3 m, both `dark_gap` **[C6]** |

- **The recess** runs along both sides from u -1.5 to 25.6 and along the front beside the plant block. Round columns 0.9 m across at v +-16.3, u 24.5, 17.5, 10.5 and 3.5 (M on one side, 0.7 m).
- **Rear wings and plant block:** plain dark panel; the plant block's front has two louvres 5 m wide, 0.6 to 3.6 m, flush.
- **Rails:** at 14.9 m on the upper parapet, 10.65 m on the terrace. Vehicles, tanks and bollards are left out.
- **Bridge walls:** pale fascia 13.3 to 12.85; dark strip to 11.6; clear glass to 9.1; dark strip to 8.2; pale beam to 7.45 (M, 0.3 m). Bars every 1.5 m on the picture. Roof rails at 14.4 m.
- **Bridge columns:** 0.9 m round at u -24, -36, -48 and -60, v 0, each under a crosshead 0.8 by 4.6 m and 0.7 m high (S for the places).
- **The bridge ends inside Terminal 4's outline,** 1.2 m past the wall OSM draws. Its last face is closed.
- Every outside wall and column runs down to h -3.0.

## View from inside the cab

The eye is on the axis at **90.2 m**. The model is closed, single-sided shells with outward normals.

90.2 m is chosen and good to 0.5 m: it is the scan's crown, 97.80 m, less the 30 ft of the control cab, which gives a floor of 88.66 m, and 5 ft over that. Counted from the published 320 ft the eye comes to 89.9 m, which fits as well; 90.2 m is taken because from it the coping does not hide the Flight Center.

| Angle from the horizon | Main sides | Corner sides |
|---|---|---|
| Glass head | 12 up | 11 up |
| Glass foot | 16 down | 15 down |
| Outer edge of the coping, the nearest thing outside | 14 down | 10 down at the shaft's corner |

- **From the coping's edge to 12 degrees up** only mullions, whips' feet, and, just over the coping, the rail of the rear deck and a line of the front bulge's rail may be seen. The decks themselves lie under the coping's line.
- **Never seen:** any wall, foot or fascia of the cab, the inside of the shaft or the bulge, a line at the glass foot.
- **What a controller sees of the Flight Center:** it lies 483 m off on bearing 41, where the coping's edge is 13 degrees down, so the whole building stands over it, foot included.
- **Second eyes** at 89.1 and 90.9 m must be as clear.

## Manifest

```json
{
  "id": "tower",
  "role": "tower",
  "modelFile": "tower.glb",
  "scale": 1,
  "position": { "lat": 40.642518, "lon": -73.781309, "height": 0, "rotation": 150.7 },
  "replaces": ["way/284907735"]
}
```

- `cameraPosition`, written by this script alone: `{ "lat": 40.642518, "lon": -73.781309, "height": 90.2, "heightAboveGround": 90.2, "heading": 75 }`. The heading looks through a pane, between two posts, at the runways to the east (S).
- **`height` serves only until the app knows the ground.** It is set from the ground the app draws, and `height` alone stands the eye within 0.1 m of 90.2 m with flattening on and off. The sum 3.71 + 90.2 - 3.96 would stand it about 0.25 m lower, and the coping would then hide part of the Flight Center.
- Measure the model's ground in the app (its `modelMatrix`) with flattening on and off. The eye must stay between 89.1 and 91.1 m either way.
- Use `install` in `scripts/scenery/common/manifest.py`. No `removes`, no `flashingLight`: nothing shows the lamps flashing.
- **The id covers base, plant block and bridge as one block 84.9 m high.** It has no building tag, so the app may not draw it at all. Take the straight-down still with the model off to see. Hide it in both cases.
- **Stays drawn:** relation/22764807, Terminal 4.

## Materials

Twelve, opaque, single-sided, metallic 0. The base is worked back through the app's tone curve. Judge colour in the app only.

| Material | Used on | Base | Roughness | Reflection | In the app, sunlit |
|---|---|---|---|---|---|
| `shaft_concrete` **[C5]** | Shaft, bridge columns | `#D1C8B5` | 0.85 | 1 | L* 54 to 68, C* 4 to 9, warm |
| `pale_band` | All bands, pale bars and posts, bridge fascia | `#B9BDBF` | 0.55 | 1 | L* 50 to 64, C* under 6 |
| `rear_panel` **[C5]** | Rear block, undersides | `#BAB1A0` | 0.60 | 1 | L* 46 to 60, C* 2 to 8 |
| `cab_fascia` | Fascia, ring | `#8F9498` | 0.60 | 1 | L* 34 to 48 |
| `dark_panel` | Dark walls of the base, louvres | `#888B8F` | 0.60 | 1 | L* 32 to 48 |
| `matt_top` | Coping, decks, roofs | `#BDB8AE` | 0.90 | 1 | L* 50 to 66, never over 80 |
| `cab_glass` | Cab panes only | `#14191C` at the foot to `#2A3338` at the head | 0.10 | 2 | L* 5 to 25 |
| `bulge_glass` **[C1]** | Bulge, ramp floor, return walls | `#1E252A` | 0.60 | 1.5, as 0.3 times 5.0 | L* 8 to 28, b* under 0 |
| `base_glass` **[C1]** | Base band, bridge, roof light | `#1E3034` | 0.60 | 1.5, as 0.3 times 5.0 | L* 8 to 28, b* under 0 |
| `radome_white` | Radome, white whips, radar bar | `#E4E5E3` | 0.85 | 1 | L* 65 to 80, C* under 3 |
| `dark_gap` | Mullions, ceiling, recess and its floor **[C6]**, deck cells, dark whips, rails by a pale strip (`#B9BDBF`) **[C4]** | `#3A3C3E` | 0.90 | 1 | L* under 25; recess floor 30 at most; rails 56 to 70 in sun, 40 to 56 in shade |
| `obstruction_light` | The lamps, nothing else | `#C4756F` | 0.50 | 1 | L* 30 to 52 |

- The shaft read `#EBE3D5` in full sun (July 2012), C* 8. No other material goes over C* 8 but the lamps.
- **Images, five at most:** a shaft tile, base and normal, 1024 px, that wraps both ways and holds one joint pair (3.72 m high) and one side's width; one white panel tile with a joint on its edges, which the painted panels multiply by their colours; one trim sheet, base and glow, 2048 px at most.
- The upright joints of the shaft are drawn at their places on that tile, which is as wide as one side, 10.16 m.

## Night

Linear values, before the app's own 0.65.

| Part | Light |
|---|---|
| Cab glass | The guide's: (0.044, 0.041, 0.038) at the foot to (0.030, 0.028, 0.026) at the head; mullions 0 |
| Bulge, middle storey | 0.45 cool on eight neighbouring panes from the v negative corner, five on the front and three on the side; the rest 0 (night photo, October 2026) |
| Ramp floor | 0.40 neutral on six panes round the v positive corner (March 2024) |
| Base glass band | 0.40 cool, a third of the panes, in runs of three to five (S) |
| Bridge, clear glass | 0.45 neutral, even |
| Radome's bowl **[C3]** | Red (0.42, 0.012, 0.006), an unbroken ring: 1.0 facing each lamp pair, falling smoothly to 0.45 midway between two pairs. Upward 0.50 at the foot, 95.45 m, rising to 1.0 at 96.4 m and on to the widest line; none on the dome |
| Lamps | (1.0, 0.05, 0.02), steady |
| Everything else | 0. No violet and no floodlight |

## Geometry, texture, left out

- **Geometry:** everything with a size above.
- **Texture:** joints, louvres, level bars, bars under 0.10 m, bridge bars.
- **Left out:** cameras, dishes and boxes on the rails, the drum on the ring, cables, ladders, doors, stairs, vehicles. At 1 km whips and rails may break up; nothing else may.
- **Floats free:** none.

**Triangles:** limit 60,000; the model takes about 12,700. GLB under 5 MB, aim 2.

## Stills

Photos are local copies in `.tmp/refs/photos/` of the worktree, swept after a week; the dossier's references have the links. **Solved** cameras go into `views.photo`: eye in Blender metres, yaw anticlockwise from +X. If the picture comes out tilted the wrong way, the roll's sign is the cause.

| View | Camera | Compare with |
|---|---|---|
| 1. Side, square on | Solved: eye -3.9, 137.9, 20.1; yaw -89.25, pitch 2.81, roll 1.18; focal 1187 px on 1920 by 1440. Error 0.2 m | 10 March 2024, `tw24a.jpg`. **The main view:** outline, levels, fins, base, bridge. Not its colours |
| 2. Rear quarter | Solved: eye -100.0, -211.7, 36.9; yaw 65.71, pitch 0.98, roll -0.68; focal 5765 px on 2736 by 3648. Error 0.15 m | 13 April 2012, `tw12cfull.jpg`. Cab, rear block, panes |
| 3. Front quarter **[C2]** | Solved: eye 91.4, 113.3, 7.9; yaw -127.24, pitch 15.27, roll -0.24 (the other sign puts the near corners 0.3 m off); focal 3750 px on 1686 by 3000. Error 0.3 m at the bulge | 16 July 2012, `tw12full.jpg`. Width of the bulge, level undersides, base building, colours |
| 4. Plan | Straight down, 130 m wide | Figures above |
| 5. Night | Bearing 230, 400 m, 2 m high, aimed at 85 m, 8 degrees (estimate) | October 2026, `pries.jpg`. Red bowl, lamps, one lit storey |
| 6. From the cab | Eye 0, 0, 90.2, a full turn in six stills of 60 degrees, day and night; again at 89.1 and 90.9 | The table above |
| 7. Across the field | 3 km on bearings 60 and 150, 10 m high, 15 degrees, as a silhouette | Outline only |

**In the app:** 40 m on bearing 105; 300 m and 1 km on bearings 60 and 240; 1 km at 15 degrees; 3 km on bearing 60; straight down with the model on and off; view 6. Each at noon, with the sun under 10 degrees and at night, OSM buildings in frame.

## Gates

On the GLB read back from disk, beside `measure.standard` (60,000 triangles), `flicker` and `hidden_levels`. L within 0.05 m, M and S as built within 0.02 m of this page.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | 60,000; 5 MB; 5; 2048 px; 12 at most |
| Double-sided, not opaque, open edges, inward shapes, missing tangents | 0 |
| Extent u; v; h | -70.0 to 33.3; -18.5 to 18.5; -3.0 to 98.5 |
| Shaft across, both ways, at 20, 45, 60 and 72 m | 10.16 |
| Rays down at u, v: 0, 0; 13, 0; 10, 11; -8, 0; 13, 0 from 60 m | 97.80; 85.85; 85.85; 85.85; 38.6 |
| Rays up at 9, 0 from 45 m and from 20 m; -13, 0 from 45 m | 74.2; 34.0; 77.95 |
| Corners at 85.85, 78.6 and 74.2 m **[C2]** | (11.85, +-12.5), (10.75, +-11.1), (9.9, +-9.75) |
| Level ray toward the axis from u 20, v 0.9 (v 0 is a bar) at 83.7, 80.1, 76.4 and 36.3 m; at 81.9 m | `bulge_glass`; `pale_band` |
| Level ray along -v from v 20, u -1.5, at 83.7 m; at 82.0 m | The shaft, v 5.08; a fin |
| Panes: cab; front of each storey; each side | 12; 14; 6 |
| Rail posts over the pane joints of the bulge, and of the ramp floor **[C4]** | 27 on each |
| Cab glass A at 91.3 and 88.95 m; edges shared by glass and coping | 5.11 and 4.45; 8 |
| Radome radius at 95.45, 97.2 m | 2.4, 2.95 |
| Roofs: upper; terrace; rear wings; plant; bridge, both parts | 13.8; 9.55; 6.2; 4.95; 13.3 and 13.7 |
| Trough; annexe; both raised roofs; box; roof light, each by a ray down | 4.7; 3.8; 7.1; 15.35; 16.2 |
| Edges of those parts and the bridge roof's step, by level rays | As in the table of the base, within 0.05 |
| Rays every 2 degrees round from 90.2 m, from just over the coping's edge (13.5 below at most) to 12 above | Only mullions, whips, rails, lamps' posts; nothing else within 20 m |
| Rays every 0.1 degree from the eye that meet the Flight Center, placed as in the manifest, above its ground | The tower's coping lies before 1% of them at most |
| Faces turned to the eye within 6 m of the axis, 80 to 95 m, coping, ceiling and mullions apart | 0 |
| `obstruction_light` balls | 8, centres at 96.9 m |
| Glow over mullions; materials that give light by factor | 0; `obstruction_light` alone |
| Bowl's light at 96.8 m, red channel, facing a lamp pair and midway between two; lowest round the ring there, and at the foot, 95.5 m **[C3]** | 0.42 and 0.19, within 0.02; 0.17; 0.09 |
| Ray down into the recess at u 15, v 14, from 3 m **[C6]** | `dark_gap` at 0.3 m |
| Pieces that touch nothing | 0 |

**In the app:** eye 90.2 m above the model's ground within 0.05, flattening on and off; colours as in the table; cab at night L* 5 to 13; lamps red at 1 km from four sides; nothing glows at noon; no level top over L* 80 in low sun; no gap or floating edge at the foot, and none where the bridge meets Terminal 4.

**Prove by breaking:** undersides sloped to 70 m; fins cut at u 0.8; one cab pane flipped; base left out; the eye set to 89.9 m. Each must fail its gate.

## UNCONFIRMED, and what is built

| Item | Build |
|---|---|
| Cab floor and eye | Eye 90.2 m, chosen, good to 0.5 m ("View from inside the cab"); no published figure |
| Two main sides of the cab, the shaft's rear joints | As the sides that were seen |
| Exact pane count of the front | 14 |
| Bridge columns, base's v negative side | S as above |
| Undersides of bulge and ramp floor | Level. For the ramp floor the photo of July 2012 confirms it within 0.5 m ("Last build", "Kept") |
| Radome after March 2027 | As in October 2026 |
