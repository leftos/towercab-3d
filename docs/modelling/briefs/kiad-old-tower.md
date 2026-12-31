# Brief: KIAD old control tower, with the south wing and the lounge docks

Issue TC3D-469 (Model KIAD scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Saarinen tower" part of the KIAD dossier](../dossiers/kiad.md#the-saarinen-tower). Read [the modelling guide](../README.md) before the first script. Where a number here differs from the dossier, this brief wins.

- **Build:** `scripts/scenery/kiad/old_tower.py`, giving `scenery/KIAD/old-tower.glb`. **No `role`:** the tower closed in 2007, and the camera stands in the [other one](kiad-tower.md).
- **Origin and axes:** as the [Main Terminal](kiad-main-terminal.md): the tower's axis, 38.951985, -77.447816, at apron level. **u** is Blender +X, bearing 90.65; **v** is +Y, bearing 0.65; **h** is Z. Manifest `rotation` 90.65.
- The tower is even about both axes. "Half size" is given as u by v.
- **Basis letters** L, M, P, N, D, F, I are the dossier's. **S** is chosen here: no source shows it, it is built as given, and it is judged on the stills.
- Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.
- **Exterior only.** No logo, seal, lettering, flag, sign or photo texture.
- **There is no choice left in this brief.** What this brief decided is listed under "Rulings".

## Second build: what changes

The first build (30 December 2026) stands but for this list. Rows below that changed carry the same mark, **[C1]** to **[C12]**; every number in them replaces the old one. Sources: the scan of 2022 (`nv22`), the aerial photo of August 2025, the photos of 22 February 2020. Everything unmarked is kept as built.

| Mark | Change | Shows |
|---|---|---|
| C1 | Tops of galleries, small deck, hat and the cab's flat eave are white, not grey | From above, thin white lines from the cab |
| C2 | Window bands: black panes between grey posts, louvres in runs of three | To 300 m, and zoomed from the cab |
| C3 | Middle docks: five openings and five short awnings, no pale frames, no long hood | From the cab |
| C4 | West block: parapet 8.3, stepped outline, panels 3.15 by 0.75, window higher, canopy shorter and deeper | From the cab, close |
| C5 | Roof plant: six grey boxes on the west block, a smaller grey one on the east block; none white | From the cab |
| C6 | East block: a ledge round the foot of the fascia, wall with a lip, a neck and a plinth, upright joints | To 300 m, and from above |
| C7 | Podium's inner deck and the side blocks' roofs are tan | From above |
| C8 | Side blocks end at v 6.4; a low block added behind the west block | From above, from the north-west |
| C9 | Raised strips narrower, with a gutter beside the glass roof | From above |
| C10 | Eleven floodlights a side, not four | To 300 m |
| C11 | Neck and cab roof catch the ball's light at night | Zoomed from the cab |
| C12 | Low concrete walls get upright joints instead of the level one | Close |

**Looked at and kept:** the climb of 0.15 m in the podium's roof (the scan has it, h 7.76 to 7.9 between 16.4 and 15.1 from the axis; the light strip is sunlight on a real slope, and C7 now ends the white there); the ragged west end of the east block's sunlit wall (a shadow, not a shape); the outside stair, left out.

## Third build: last corrections

Ruled on the app's stills of 31 December 2026. Rows that changed carry **[D1]** to **[D4]**; everything else is kept as built. Pass ranges are medians in the app, from the cab at 15 degrees, at noon and with the sun under 10 degrees unless a row says otherwise.

| Mark | Change | Pass |
|---|---|---|
| D1 | West block's window and east block's glass: painted in the bands' colours, `#14191C` at the foot to `#181F23` at the head, not in those of `dark_glass` | L* 8 to 17, C* at most 7 (built: C* 8 to 10, teal). Lit at night as before, L* 40 to 50 |
| D2 | Cab glass: `band_glass` in the same colours, not `dark_glass`. Its posts stay `dark_gap` | L* 8 to 18, C* at most 7, and at least 12 L* darker than the cab's fascia (built: 12 darker at noon, 4 **lighter** in low sun). At night L* 2 to 12, no light of its own |
| D3 | The two lit dock openings: neutral 0.22, not 0.10, which the tone curve turns to brown paint | Night: L* 30 to 42, C* at most 13, darker than the west block's window (built: L* 20, C* 9) |
| D4 | Plant grey at 0.66, not 0.80, on plant, awnings and the canopy's edge | Sunlit fronts of the plant 10 to 20 L* darker than the roof beside them; awning fronts at least 8 L* lighter than the wall (built: 7 and 21 at noon) |

**Looked at and left:**

- **Pale dashes on the cab roof's edge** at 1 km from 10 m up: 7 L*, and not there from the cab, where the eave is one steady line.
- **Green of the galleries' undersides at night:** not in sight from the cab or from the air, and the photo of 1 November 2024 shows them green.
- **White flash of the wing's glass teeth** from straight above at noon: glass does this, and neither the cab nor a view from 30 m up shows it.

## Rulings

| Point | Ruling |
|---|---|
| The tower's inside | Nobody looks out of it: its cab glass is plain dark glass, and closed caps are allowed inside |
| Cab glass at night | Dark. The tower is not in use |
| Shaft's floodlight | Pale green, as on 13 November 2026, within the guide's limit. The strong green of November 2024 is not built |
| Foot of all walls | Runs down to h 0. The real yard round the north half lies at 1.6 m, which the app does not draw |
| Mobile lounges at the docks | Vehicles, left out. The dock openings are built shut and dark |
| Rod on the ball | Built to h 60.4, the obstacle file's top |
| Small things on the decks: ring antennas, cameras, yellow box, ladders | Left out, but for four whips |

## Five things that must be right

1. **Two dark galleries set crosswise:** the upper one long from east to west, the lower one from north to south.
2. **The shaft's waist:** slim at two thirds of its height, flaring quickly under the galleries and slowly to the foot.
3. **The dark cab with leaning glass** and cut corners, and the white ball on it.
4. **The wide thin hat** at the shaft's foot, like a brim, over a dark set-back band.
5. **Dark on pale on dark:** galleries, shaft, lounge floor. It stands in front of the white roof as seen from the cab.

## The tower

### Shaft

Square, corners sharp, one closed shape. Half size by h (L to 27, M above): 11.0, 4.55; 12, 4.38; 14, 4.20; 17, 3.98; 20, 3.76; 23, 3.55; 25, 3.43; 27, 3.35; 29, 3.30; 30, 3.32; 31, 3.42; 32, 3.62; 33, 3.98; 34, 4.42; 35.1, 4.80.

- One smooth curve, 24 steps or more, smooth normals up the curve, hard corners. A dark gap 0.15 m high parts it from the gallery.
- Faint level joints every 3.0 m in the texture (photo of February 2020). It goes on down inside the podium to h 7.

### Galleries

Each is a stack: a leaning lip, a ledge, a window band, a second ledge, a wall sloping in, a flat underside.

| Part | Upper gallery: h, half size | Lower gallery: h, half size | Basis |
|---|---|---|---|
| Roof, inside its rim | 44.0, 10.2 by 6.6 | 39.35, 6.6 by 10.2 | L |
| Roof edge | 43.65, 12.2 by 8.45 | 39.1, 8.4 by 12.2 | L |
| Lip, foot | 42.8, 12.35 by 8.55 | 38.25, 8.6 by 12.5 | L, M |
| First ledge, 0.12 m thick, outer edge | 42.65, 12.5 by 8.65 | 38.2, 8.75 by 12.65 | L |
| Window band | 42.5 to 41.7, 12.0 by 8.2 | 38.05 to 37.15, 8.25 by 12.1 | M |
| Second ledge, 0.12 m thick, outer edge | 41.65, 12.2 by 8.4 | 37.1, 8.45 by 12.3 | L |
| Sloping wall, top | 41.4, 11.9 by 8.1 | 36.95, 8.15 by 12.0 | M |
| Sloping wall, foot, and the flat underside | 39.6, 11.1 by 7.35 | 35.1, 7.3 by 11.1 | M |

- **Window bands [C2]:** panes 1.26 m wide between posts 0.15 m wide (M). The panes are `band_glass` and read black. The posts are **lighter than the panes**: `gallery_metal`'s `#6A6D6E` at 0.75 (linear), never `dark_gap`.
- **Louvres [C2]:** three panes side by side in every eleven, on the upper gallery and the small deck only; the lower gallery has none. Slats and gaps between 0.6 and 0.75 of `#6A6D6E` (linear), matt: darker than the wall, never paler. On the long sides the photo of the south side shows them at the panes 1, 2 and 8 to 10 of 17, counted from the west.
- **Tops [C1]:** the roofs of both galleries and the small deck, from the upper edge of the lip inward, are `low_roof`. The lip's face stays `gallery_metal`.
- The upper gallery's underside meets the lower one's roof: 39.6 over 39.35 leaves a dark gap.

### Small deck, cab, ball

| Part | Build | Basis |
|---|---|---|
| Small deck | Top 46.3, half 5.7 each way; lip to 45.6, ledge out to 6.0; window band 45.5 to 44.85, half 5.5; wall to 44.0, half 5.5 | L, M |
| Stem of the cab | 46.3 to 47.4, half 3.85; ledge 47.4 to 47.55 out to 4.1; wall to the sill at 48.5, half 3.75 | M |
| Cab glass | 48.5 to 50.75, half 3.75 at the sill and 4.35 at the head; corners cut so that a main side is 4.6 m wide at the sill and 5.0 at the head | M |
| Its panes | 12: two on each main side, one on each corner. Posts 0.15 m wide, closed boxes | M |
| Soffit | From the head out to half 4.9 at 51.4, corners filling out to a square | M |
| Fascia | 51.4 to 52.4, half 4.9; lip out to 5.25 at 52.4; roof edge 52.8, half 5.1 | L, M |
| Cab roof **[C1]** | Rises from 52.85 at half 4.3 to 54.0 at half 2.25, flat inside; seams 0.6 m apart in the normal map; this slope stays `gallery_top`. The flat eave from half 4.3 to 5.1 is `low_roof` | L, aerial photo |
| Neck | Round, radius 2.2, 54.0 to 55.2 | L, M |
| Ball | Radius 2.75, centre 57.1, cut off by the neck; eight thin upright seams in the texture | L |
| Rod | 0.08 m square, from the ball to 60.4 | D |
| Whips | 0.08 m square, 46.3 to 49.0, at u, v -3.4, -5.6; -1.7, -5.6; 1.7, -5.6; 5.6, 0 | M, S |

### Hat and podium

| Part | Build | Basis |
|---|---|---|
| Hat **[C1]** | Square, half 11.4; top 10.7 at the edge, 11.0 from half 9.5 inward; 0.35 m thick at the edge. The top is `low_roof`, the edge's face and the underside stay grey | L, aerial photo |
| Set-back band under it | Half 9.8 at the top, 9.4 at the foot, dark, 7.9 to 10.35; in the middle third of each side a `band_glass` strip 8.4 to 9.8 **[C2]** | M |
| Floodlights **[C10]** | Dark boxes 0.5 by 0.3 by 0.35 m high on the hat, 0.9 m off each face of the shaft, eleven a side, 0.94 m apart, centred on the axis (-4.7 to 4.7) | M, counted on the south side |
| Podium roof **[C7]** | u -18.6 to 18.6, v -18.6 to 18.4; 7.75, climbing from 16.4 to 7.9 at 15.1 from the axis, as built. Outside 15.1 it is `low_roof`; inside 15.1, up to the set-back band, it is the tan deck colour | L, aerial photo |
| Raised roof between hat and wing | u -9.5 to 9.5, v 9.4 to 18.0; top 8.75, plain walls down to the podium's roof, `low_roof`. The wing's raised strips run into it without a step at v 18.4; in the middle a gutter at 8.0 parts it from the first tooth | L (scan of 2022) |
| Podium walls | Fascia 7.75 down to 6.9, out at the roof's edge; glass 5.0 to 6.9, 1.2 m further in; concrete below, 0.4 m further in | M on the east block |

## South wing

From the podium north to v 44.35, 0.05 m short of the terminal. The terminal carries on the same section.

| Part | u | h | Basis |
|---|---|---|---|
| Side roofs | \|u\| 9.7 to 13.4 | 7.75 | L |
| Raised strips **[C9]** | \|u\| 5.5 to 9.55 | 8.8 | L |
| Gutters beside the glass roof **[C9]** | \|u\| 4.5 to 5.5 | 7.92, `low_roof`, with the strip's plain wall on the outer side | L |
| Glass roof with teeth | -4.5 to 4.5 | Valleys 8.0, peaks 9.2 | L |
| Low side wings, v 19 to 44.35 | \|u\| 13.4 to 16.8 | 4.3, their outer wall 4.7 and 0.5 m thick | L |

- **Teeth:** peaks at v 20.3, 26.4, 32.5, 38.6 and 44.7, 6.1 m apart (the last one goes on in the terminal). The south side of each rises from the valley in 1.6 m, the north side falls over 4.5 m.
- **[C9]** The raised roof between hat and wing keeps its full width; the two gutters end against its north wall at v 18.0. The terminal must carry the gutters on in the same places.
- **Terminal's part** has the teeth's peaks at v 44.7 and 50.8.
- **Walls** at u -13.4 and 13.4: fascia 0.8 m, glass 5.0 to 6.9, concrete below.
- **[C12]** The low concrete walls of podium, wing and side blocks show no level joint: the concrete tile is turned a quarter there and stretched, so that its joints stand upright, 3.5 m apart.

## Lounge docks

| Block | u | v | Roof | Basis |
|---|---|---|---|---|
| Side blocks beside the podium **[C7, C8]** | -31.0 to -18.6; 18.6 to 30.8 | -6.5 to 6.4; -6.0 to 6.4 | 4.65, tan deck colour | L |
| West block **[C4]** | Outline under this table | | 7.7, parapet 8.3 | L |
| Canopy on its south side **[C4]** | -45.0 to -30.6 | -62.0 to -58.1 | 3.45, 0.2 m thick, its edge in the plant grey, on five posts | L, M |
| Middle docks **[C4]** | -15.2 to 15.1 | -39.4 to -23.9 | 7.42 | L |
| Five awnings on their south face **[C3]** | Centres -12.2, -6.1, 0, 6.1, 12.2, each 4.4 wide (photo 4.3, scan 4.5) | -41.6 to -39.4 | 6.1, 0.45 m thick | L |
| Low link behind them | -24.0 to 15.1 | -23.9 to -18.6 | 4.4 | L |
| Low block behind the west block **[C8]** | -35.0 to -18.6 | -21.1 to -15.2 | 4.5, plain `panel_grey` walls, `low_roof` top; it meets the link without a gap | L |
| East block **[C6]** | 15.1 to 30.5 | -34.65 to -6.0 | 8.62 | L |

- **West block, outline [C4]** (L), corners in u, v: -45.0, -58.1; -17.0, -58.1; -17.0, -43.8; -15.2, -41.8; -15.2, -23.9; -24.0, -23.9; -24.0, -21.1; -45.0, -21.1. The parapet is 0.3 m thick and 8.3 high all round, but 8.0 along the middle docks (u -15.2).

  The low stretch turns both of its corners by the depth of the parapet, so that its top does not lie hidden behind the higher one. The lean inner face of the parapet takes the tan tone: in the roof's own it is a white line from the cab.

- **West block, south face [C4]** (M): one window u -43.7 to -34.25, h 3.75 to 6.0, three panes. An outside stair is left out. Dark grey panels **3.15 m wide and 0.75 m high**: level joints at every multiple of 0.75 up to 8.25, upright joints at u -43.7 and every 3.15 m east of it, so that the window fills whole panels. The other faces of the block and the east wall of the middle docks take the same panels, from their west or south corner.
- **Middle docks, south face [C3]** (L, M): five dark openings **3.6 m wide, h 2.5 to 5.15** (photo of 22 February 2020: 3.55 m between the jambs, head at 5.16), centred under the awnings, each with two thin upright bars 0.77 m from its middle. A frame in the wall's own `#6A6D6E`, 0.35 m wide at the sides, 0.15 m at head and foot, no pale one.

  Awnings: front, ends and underside in the plant grey (see Materials), top `low_roof`.
  Between two awnings the wall is bare, with one upright joint halfway (u -9.15, -3.05, 3.05, 9.15) and level joints every 0.75 m.
- **East block, fascia and ledge [C6]** (L): fascia upright at the roof's edge, 7.8 to 8.62. At its foot a ledge runs out 1.35 m, h 7.4 to 7.8: on the south from u 15.1 to 31.9, out to v -36.0; on the east out to u 31.9, from v -36.0 to -6.0; from v -18 on it runs into the drawn Z Gates, which is right. Ledge top `low_roof`, front and underside `panel_grey`.
- **East block, glass [C6]** (M): 5.05 to 7.05, **flush with the fascia, at v -34.65 and u 30.5** (first build: v -33.8 and u 29.9), on the south face from u 15.4. Posts on the south at u 18.4, 21.9, 25.4, 28.9 and the corner; on the east every 3.5 m from the corner. Posts in `#6A6D6E` at 0.75.

  Both photos of 22 February 2020 show the glass's corner under the fascia's, and the ledge's shadow only on the top of the posts.
- **East block, wall [C6]** (L, M), the same section on south and east, given as v on the south and (u on the east): lip 4.75 at -35.05 (30.9); neck 3.9 at -34.8 (30.65); straight out to 0.8 at -35.8 (31.65); then an upright plinth to the ground and the skirt. A level top runs from the lip back to the glass.
- **East block, joints [C6, C12]** (M): upright only, 0.04 m wide, 0.88 of the wall's colour, in line with the glass posts; no level joint. Turn the concrete tile a quarter on this wall and stretch it so that its joints stand 3.5 m apart.
- **East block, west end of the south wall [C6]** (M): the lip runs on to u 15.1. Under it, from u 15.1 to 20.0, the leaning wall gives way to an upright `panel_grey` wall at v -34.8.
- **Roof plant [C5]** (L), closed boxes, sides and top in the plant grey. West block, u, v, top: -33.0 to -25.8, -30.0 to -27.2, 9.6; -33.0 to -24.4, -39.7 to -37.1, 9.25; -33.0 to -24.4, -51.9 to -49.3, 9.25; -39.7 to -37.0, -36.3 to -32.0, 9.1; and one L of -40.7 to -35.8, -47.9 to -44.9 with -40.5 to -38.0, -51.9 to -47.9, 9.6. East block: 23.4 to 25.4, -23.7 to -21.3, 10.2.
- **Skirt:** 5 m on every outside wall. Undersides of blocks that overlap differ in depth by 3 cm.

## Manifest

```json
{
  "id": "old-tower",
  "modelFile": "old-tower.glb",
  "scale": 1,
  "position": { "lat": 38.951985, "lon": -77.447816, "height": 0, "rotation": 90.65 },
  "replaces": ["way/61120922"]
}
```

- That id takes the tower's five parts, way/1112600051 to way/1112600055, with it (read in the running app on 30 December 2026). The app never drew the wing and the docks.
- **Stays drawn:** way/61120913, the Z Gates, from u 30.8 on. The east block touches it.
- No `flashingLight`; no `cameraPosition`.

## Materials

Eleven, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shaft_concrete` | Shaft, concrete walls of podium and east block | `#C9C5BC` | 0.88 | 1 |
| `gallery_metal` | Galleries, deck, cab, neck | `#6A6D6E`; undersides 0.75 of it by vertex colour | 0.65 | 1 |
| `gallery_top` **[C1]** | The cab roof's slope and its flat middle, nothing else | `#7F858A` | 0.90 | 1 |
| `ball_white` | The ball | `#E4E5E3` | 0.60 | 1 |
| `dark_glass` **[C2]** | Podium and wing glass **[D2]** | `#1E3034` | 0.15 | 5.5 |
| `band_glass` **[C2]**, new | Panes of the galleries, the small deck and the hat's band; the cab glass **[D2]**; the west block's window and the east block's glass, in the bands' own colours **[D1]** | `#161C20` | 0.15 | 0.5: at 2 the app showed the bands only 12 to 14 L* darker than the wall at noon, and 5 to 6 in low sun |
| `panel_grey` | Walls of the west block, fascias, dock face | `#6A6D6E` | 0.60 | 1 |
| `low_roof` **[C1, C7]** | Podium's rim, wing and dock roofs; tops of galleries, small deck, hat and the cab's eave. **Tan deck colour:** the same material at 0.66 (linear) by vertex colour, which gives `#B5B1A8` | `#DAD6CB` | 0.90 | 1 |
| `skylight` | The teeth | `#7FA09C` | 0.20 | 2 |
| `dark_gap` | Posts of the cab, set-back band, dock openings, floodlights, gaps; whips and rod `#7F858A` from a lighter strip | `#3A3C3E` | 0.90 | 1 |
| `obstruction_light` | The lamps, nothing else | `#C4756F` | 0.50 | 1 |

**Plant grey [C3, C5, D4]:** the sheet's pale strip `#B9BDBF` at 0.66 (linear) by vertex colour, which gives `#999D9E`; roughness 0.90 on tops.

**Pass in the app,** noon, sunlit: shaft L* 56 to 74, C* under 8 (the photos of February 2020 show more yellow, through tinted glass: never match that); galleries' walls L* 28 to 45, C* under 6; panes of the bands at least 12 L* darker than the wall under them **[C2]**; plant boxes and awnings at least 10 L* darker than the roofs, seen from above and on their sunlit fronts **[C5, D4]**; large panes and cab glass as under "Third build" **[D1, D2]**; ball 65 to 80; west block's walls 28 to 45; no level top over 80. Contact darkening as in the guide's section 8.

## Left out, and at which distance details end

- **To 100 m:** window posts, seams, joints, floodlights. **To 1.5 km:** window bands, hat, dock openings. **Beyond:** the stepped outline, pale shaft, white ball.
- **Left out at every distance:** antennas and cameras but for the whips, railings, the outside stair, vents and ducts, lounges, the jet bridge at the east block, signs and numbers.

## Budget

Aim for 25,000 triangles; the limit is 60,000. GLB at most 3 MB. Five images: concrete tile, base and normal, 1024 px, wrapping both ways; one trim sheet, base, normal and glow, at most 2048 px. Tower about 13,000, podium and wing 6,000, docks 6,000.

## Night

| Part | Light (linear) |
|---|---|
| Shaft | Pale green (0.07, 0.13, 0.08) from the hat up to h 20, falling evenly to 0.7 of it at 35.1. The lamps stand at its foot |
| Undersides of both galleries | The same green, 0.25 of it within 4 m of the shaft, fading out |
| Ball | Warm, (0.22, 0.154, 0.088) at the neck, falling to 0.4 of it at the top |
| Neck **[C11]** | (0.10, 0.088, 0.080), even |
| Cab roof's slope **[C11]** | (0.070, 0.063, 0.060) at the neck, falling to 0 at its foot, h 52.85 (photo of 1 November 2024) |
| Cab's walls and glass, galleries, hat, deck | 0 |
| Podium, wing and east block glass | Cool 0.45, (0.37, 0.40, 0.45), on 60 percent of the panes in runs of 4 to 10 (S) |
| West block's window | Cool 0.40 |
| Teeth of the glass roof | Cool 0.12 (S) |
| Dock openings **[C3, D3]** | Neutral 0.22, (0.22, 0.185, 0.141), in the ones at u 0 and 6.1 (S) |

**Lamps:** four closed balls 0.5 m across at the corners of the cab roof, u and v -4.9 and 4.9, h 53.3, on posts 0.08 m thick, steady, emissive (1.0, 0.05, 0.02). Three of the four are seen lit on 1 November 2024.

## Stills

**Solved** cameras go into `views.photo` as given; they are the terminal's, in the same frame. Local copies of the photos lie in `.tmp/refs/wiki/` and `.tmp/refs/present/` of the worktree `X:/dev/towercab-3d.wt/tc3d-469` until the sweep. Set the Main Terminal's GLB beside this one once it exists.

| View | Camera | Compare with |
|---|---|---|
| 1. South-east | Solved: eye 274.94, -348.09, 7.22; yaw 118.402, pitch 2.624, roll -0.345; focal 2726.6 px on 1920 by 1080; crop x 370 to 630, y 320 to 740. Error 1.7 px, 0.25 m | 22 February 2020, `w22.jpg`. **The main view:** every level, waist, hat, east block |
| 2. South, straight on | Solved again for this build, with points of the scan on the docks among those it is fitted to: eye -2.61, -338.10, 4.12; yaw 90.707, pitch 3.347, roll 0.242; focal 4192.0 px on 1920 by 1081. Error 2.6 px over 23 points, 5.5 at the worst. The solution before it met tower and terminal within 1.4 px but put the docks 0.6 m too low and the west block's west end 1.3 m too far west | 22 February 2020, `w23.jpg`. Galleries, cab, docks |
| 3. North-west, night | Solved: eye -364.13, 206.36, 12.85; yaw -24.575, pitch 1.331, roll -1.441; focal 2782.3 px on 1920 by 1080. Error 3.4 px | 1 November 2024, `w12.jpg`. Lamps, ball, which parts are dark; its green is stronger |
| 4. From below | Eye 45, 60, 6; target 0, 0, 38; 60 degrees (estimate) | `w20.jpg`. Undersides, flare |
| 5. From the cab, day and night | Eye -61.1, -1432.9, 93.1; target 0, 0, 30; 60 and 15 degrees | By eye |
| 6. Plan | Straight down, 130 m wide | NAIP, August 2025 |
| 7. Across the field | 3 km on bearings 180 and 90, 10 m high, 15 degrees wide, as a silhouette | Outline only |
| 8. Close | 40 m south-east of the east block, h 6, day and night | Docks, foot |

**In the app** take view 5, 300 m and 1 km on bearing 150, 40 m, 3 km and straight down, each at noon, with the sun under 10 degrees and at night, with OSM buildings in frame, and the foot once with terrain flattening off.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 60000 and `hidden_levels`. "Near" is within 0.10 m or 1 percent, whichever is larger; M, F and S parts within 0.25 m.

1. Triangles, GLB, images, side, materials: at most 60,000; 3 MB; 5; 2048 px; 11. Double-sided, not opaque, open edges, inward shapes: 0.
2. **[C4, C6]** Bounding box u -45.0 to 31.9, v -62.0 to 44.35, h -5.0 to 60.4, near.
3. Shaft's half size at h 12, 17, 23, 29 and 34: 4.38, 3.98, 3.55, 3.30, 4.42, on all four sides; its narrowest place between h 28 and 30.5.
4. Gallery roof edges 43.65 and 39.1, half sizes 12.2 by 8.45 and 8.4 by 12.2; undersides 39.6 and 35.1.
5. Small deck 46.3, half 5.7; cab eave 52.8, half 5.1; cab roof 54.0.
6. Cab: 12 panes, of `band_glass` **[D2]**; the glass leans out 15 degrees within 1.
7. Ball: radius 2.75, top 59.85; rod 60.4.
8. Hat: half 11.4, edge 10.7; under it an open brim 1.6 m deep.
9. Roofs by rays: podium 7.75, raised roof 8.75 with its edges at u -9.5, 9.5 and v 18.0, no step over 0.03 m to the wing's strips, wing 7.75 and 8.8, teeth 8.0 and 9.2, side blocks 4.65, west 7.7, middle 7.42, link 4.4, east 8.62.
    - **[C3 to C9]** New rays: gutters 7.92 at u -5.0 and 5.0, v 30; west parapet 8.3 at u -44.85, v -40; ledge 7.8 at u 25, v -35.5; low block 4.5 at u -28, v -18; yard bare at u 25 and -25, v 8; six plant boxes at their tops; awnings 6.1 at their five centres, and between them (u -3.05, v -40.5) the ground.
10. Nothing of the model north of v 44.35.
11. Four `obstruction_light` balls at h 53.3; that material alone gives light by factor.
12. Glow image: gallery walls, the cab's walls, glass and posts 0; neck and cab roof as in the table **[C11]**; the shaft within 3 percent of the table, no hard edge in it.
13. Still 1 within 3 px of its photo at the galleries', cab's and hat's corners.
14. Colours read off the GLB: gallery roofs, small deck and hat `low_roof`; podium at u 13, v 0 and both side blocks `#B5B1A8` within 3; no roof box in `low_roof`; no `dark_gap` post in a window band **[C1, C2, C5, C7]**; plant `#999D9E` within 3 **[D4]**.
15. Manifest: `check_scenery.py --strict` passes; rotation 90.65; one id; the other KIAD entries kept.
16. **Prove two of them by breaking the model:** swap the two galleries, and make the shaft straight. Checks 4 and 3 must fail.

**In the app:** none of the OSM tower's blocks shows; the joint with the terminal at v 44.35 shows no gap and no flicker from 40 m, terrain flattening on and off; at night the shaft reads pale green and is darker than the terminal's glass; ball L* under 60; lamps red at 1 km; no level top over L* 80.

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| How green the floodlight is tonight, and how bright | Pale, as in November 2026 |
| The fourth red lamp | Built |
| North and west faces of podium and docks, close up | As the south and east ones, without openings |
| Anything on the airside since February 2020, but for the roofs (August 2025) | As in February 2020 |

Nothing here stops the build.
