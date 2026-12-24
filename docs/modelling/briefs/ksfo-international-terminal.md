# Brief: KSFO International Terminal

Issue TC3D-466 (Model KSFO scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["International Terminal" chapter of the KSFO dossier](../dossiers/ksfo.md#international-terminal). Read [the KSFO lessons](../ksfo.md) before the first script.

- **Build:** `scripts/scenery/ksfo/international_terminal.py`, giving `src-tauri/mods/tc3d-scenery/KSFO/international-terminal.glb`.
- **Origin:** the zero of the dossier's local frame, 37.615550, -122.389250, at ground level, so every **u** and **v** here is Blender X and Y. It is about 8 m from the footprint's centre.
- **Axis:** +X is u, bearing 162.8 (south). +Y is v, bearing 72.8 (east). Manifest `rotation` is 162.8. For `views.at` and `views.turn_of` the axis is 162.8.
- **Heights** are metres above ground. The lidar plots show elevation, 2.5 m more.
- **Basis letters** P, L, A, F, I are the dossier's. **D** is measured for this brief from the named image or the OSM outline. **S** is an estimate settled here: build it as given, and it is judged on the stills.
- **Nothing here is left for the modeller to find out.** Where a photo seems to disagree by less than the stated error, build the number. A larger miss is reported with its size, and the number is built meanwhile.

## Corrections from the app's stills, 23 December 2026

The masses, the roof, the bands' heights and the night light are approved. This round changes only what is listed, in this order; each value is also in its section. The tower's list is in [its brief](ksfo-tower.md#corrections-from-the-apps-stills-23-december-2026), and one run does both.

| # | Part | Now | Build | When |
|---|---|---|---|---|
| I1 | Joints on white walls | Every second level joint is 7 to 14 L* darker than its panel, a ruled grid from the cab and still there at 1.5 km | A wall tile of its own that wraps both ways ("Textures") | Must |
| I2 | Terrace's cream strip | 6 to 8 L* over the deck, lost from the cab | `#E4DFD2`, the brightest line on the east side ("East side: terrace") | Must |
| I3 | Shadow strip | Purple and nearly black, L* 26, with a glass patch every 12 m | `#7E7B78`, two patches ("East side: terrace") | Must |
| I4 | Foot of the open recess | A bright line on the ground, day and night: the satellite picture's own roof edge | A dark floor ("East side: terrace") | Must |
| I5 | Recess under the offices | Even dashes, 6 m dark and 4 m pale | Three long dark runs ("East side: offices") | Must |
| I6 | Five shelter roofs at the west kerb | Coloured slabs on the ground against the wall | Hidden, by five more ids in `replaces` | Must |
| I7 | Column heads | A cone to a point, like a pencil | Flat casing top, stepped neck, tapered mast ("Trusses and columns") | Can stay |

**Judged and left alone:**

- **Lighter west centre glass.** It is 13 L* darker than the shield beside it; Webcor's 2026 photo gives 11. The real glass is printed with white dots.
- **White walls with distance.** The panels themselves measure L* 71 at 250 m and 70 at 1.5 km. What darkened was the joints, so I1 cures it.
- **Navy walls at night.** The app's light causes them. Keep the colours.

**Since then:** the owner approved the model once [three corrections](ksfo-three-corrections.md) are made. C2 and C3 there change the level white tops and the recess floor, and win over this page.

## Owner's rulings that bind this model

- "Every model shows the airport as it stands today, from dated recent footage and imagery; where an older source disagrees, the recent one wins."
- "KSFO: the corner where the Courtyard 4 Connector is going up stays empty until the building stands." Build nothing there: no frame, no crane, no site.
- "Models may carry the airport's own logo where the real building has one, drawn as shapes, never as a photo; airline logos stay out." No reference shows a logo on this building, so it has none, only the west lettering.
- "Obstruction lights flash where the real ones flash". This building's lamps are listed under "Main roof"; no source shows whether they flash, so they burn steadily.

## What is seen from the tower

The cab is at u 108.5, v 473.6, 63.5 m above this model's ground: 435 m from the office block's east wall, looking down on the roof by about 3 degrees. The west front is for flown cameras.

| Order | From the cab | Care |
|---|---|---|
| 1 | The three-wave roof edge, thin and pale, with the dark glass strip under it | Exact outline, crisp edge |
| 2 | The office block: white frames, one dark window strip, a plain grey field, two white cores with a dark slot | Every band at its true height |
| 3 | The curved terrace: white, glass, white, shadow, thin pale edge | Every band at its true height |
| 4 | Plant boxes on the office roof, the open trellis ends, the two station roofs | True size, plain faces |
| 5 | The roof surface, as a thin sliver | Correct from above, no small detail |
| Plain | The west front below 19 m, slot floors, connectors, walls facing Blocks G and A, everything under the terrace | Flat faces, joints in the texture only |

## Five things that must be right

1. **The roof line:** two wide wings with a shorter arch between, dipping sharply where they meet.
2. **The roof runs 20 m past the glass at each end** as an open trellis with sky showing through.
3. **The roof is white,** with black solar strips on the wings and five pointed blue-green ovals in the middle. The dark grey roof in older photos is gone.
4. **The east side steps back in three tiers,** each a stack of level bands. The offices have **one** window strip, never a stack of floors.
5. **On the west, white trusses stand in front of the glass** on tall round columns.

## Stages

Four runs, in this order. Each ends with a GLB that passes `measure.standard`, its stills looked at, and a commit-ready script. A later stage does not reopen an earlier one unless a check fails.

| Stage | Builds | Views to render | Done when |
|---|---|---|---|
| 1. Masses | Every block, the roof slab with its true curve, slots, connectors, terrace curve; flat colours; the manifest entry | 1, 2, 3, 8 | All the size checks pass; the still for view 2 blends over its photo within 1.5 m |
| 2. East side | Office bands, cores, terrace bands and columns, plant and terrace boxes, glass strip; the shared texture sheet; their night light | 1 day and night, 2, 7 | Band heights pass; the wave and the window strip both read at 60 degrees |
| 3. Roof and ends | Solar, ovals, strip skylights, trellis slots and louvres, stations, guideway decks, the trusses under the trellis | 1, 3, 5, 6 | Sky shows through both trellises; five ovals with ridges |
| 4. West front and finish | Glass, shield, lettering, canopy, outer trusses, columns; the rest of the night light; notes in `docs/modelling/ksfo.md` | All, day and night | Every check below passes and the GLB is installed |

## Helpers that exist

`scripts/scenery/common/` came with the tower. Use it, and move there what both models need.

- `mesh.py`: `Solid` (faces, strips, flat fills with holes, welded corners), `prism`, `ball`, `to_object`.
- `textures.py`: drawn tiles, normal maps, and `material`, which takes colour, roughness, base, normal and glow images, and `reflection` (2 for clear glass, 5.5 for coated).
- `glb.py`: `export`, and `Glb`, which reads the file back.
- `measure.py`: `Report`, `standard` (pass 150000 as the triangle limit), `Probe` for rays.
- `views.py`: sun, night, cameras, plain OSM blocks, silhouettes, and materials that act as the app draws them.
- **To add, `manifest.py`:** `tower.py --install` writes the whole `manifest.json` with only the tower in it, so it would delete this model's entry. Move the writing to one shared function that replaces only the entry with its own `id` and keeps the others. Use it in both scripts, and prove it by installing one after the other.
- **`measure.flicker` tests every face against every other shape.** With several hundred tubes that is far too slow: compare bounding boxes first, before the first truss is measured.

## Parts and sizes

### Main roof

One profile along u, the same at every v, from v -57.0 to 8.7 (L).

| u | Height | | u | Height |
|---|---|---|---|---|
| -131.5 | 33.8 | | -3.5 | 38.8 |
| -110 | 36.5 | | 24 | 35.8 |
| -90 | 38.9 | | 40 | 38.7 |
| -68 | 40.1 | | 61 | 40.1 |
| -50 | 38.9 | | 85 | 38.7 |
| -31 | 35.8 | | 123.6 | 33.8 |

Tips, crests, dips and the centre are the dossier's lidar figures. The rest are read off `itb_long.png` to about 0.3 m. Run a natural cubic spline through each of the three spans (-131.5 to -31, -31 to 24, 24 to 123.6), with a sharp crease at the two dips and at least 24 steps a span.

- **Edge:** 0.6 m thick, white, with a dark line 0.1 m high under it (S). The underside is ribbed grey.
- **Trellis ends:** u -131.5 to -112 and 103 to 123.6. Louvres run along v, in the normal map. Every 3 m across, an open slot 0.4 m wide runs along u from 0.5 m inside the tip to 0.5 m short of the glass, so sky shows (S, from `n3.jpg`).
- Both ends are the same: the September 2026 photos show both in one pale grey.
- **Obstruction lights:** two, on the roof's edges above the north end wall: u -112, v 8.4 and u -112, v -56.7 (D). `g0.jpg` shows the east one's red head and `w2c.jpg` a red-tipped post at the west one. No lamp shows at the south end of `w2c.jpg`, so none is built there. The dossier says none was identified; these two photos correct it.
- Each lamp is a 0.5 m ball, its centre 1.2 m above the roof (S), on a post 0.08 m thick.

### Roof surface

Measured on the aerial of 19 March 2026 (D, about 0.5 m).

- **Solar:** four bands on each wing, 8.5 m wide, one between each pair of truss lines, centred at v -42.4, -30.2, -18.0 and -5.8. Each band is five black strips 1.2 m wide, 1.8 m apart centre to centre, 0.15 m high.
- **Along the wings** each band is cut into three blocks by white cross-walks: u -110 to -87, -84 to -62 and -57 to -35; then 27 to 49, 53 to 76 and 78 to 101.
- **Strip skylights:** 1.2 m wide, raised 0.5 m (L, `itb_cross.png`), along v -48.5, -36.3, -24.1, -11.9 and 0.3, u -110 to -35 and 27 to 101.
- **Ovals:** five, centred on the same five lines, u -30 to 22. Half width at u is `4.9 * (1 - ((u + 4) / 26)^2)` m. The ridge stands `2.1 * (1 - ((u + 4) / 26)^2)` m above the roof, 40.9 m at its highest, and each side falls flat to the roof. White roof lies between them.

### East side: offices

Bands from the dossier (L, checked on the September 2025 photo). The block is u -112 to 103, v 7.6 to 38.4, from the terrace up.

| Height | Face at v 38.4 |
|---|---|
| 18.1 to 19.9 m | Recess 0.6 m deep, `#8C8A87`, with three dark runs in `dark_gap`: u -58 to -42, -32 to -4 and 8 to 30, each of the last two split by one grey pier 1.0 m wide, at u -18 and 19 (D, `e25_itb.jpg`, about 2 m; hoists hide parts). No dark runs in the two side fields |
| 19.9 to 21.7 m | White band |
| 21.7 to 27.0 m | Plain mid-grey field, sunk 0.15 m (S), no windows |
| 27.0 to 27.2 m | White sill |
| 27.2 to 29.2 m | One dark window strip, sunk 0.15 m (S), with a pale rail at 28.6 m |
| 29.2 to 31.4 m | White band and parapet, 0.3 m thick (S); the roof behind is at 30.9 m |

- **Grey field and window strip** share their ends: u -105 to -87, -62 to 55 and 79 to 97. All the rest of the wall is solid white.
- **Uprights in the strip:** thin, every 1.5 m, in the texture only (S; no image resolves them).
- **End walls,** u -112 and 103: solid white with the same strip, v 11 to 37 (D, `e25_itb.jpg`, for the north; S for the south).
- **Service cores:** u -78.15 to -69.85 and 61.85 to 70.15, v 31.4 to 45.4, from the terrace to 36.9 m. White, except one dark glass slot on the east face.
- **Core slot:** 3.6 m wide, 18.1 to 36.0 m, sunk 0.15 m, with white bars 0.3 m high at 30.4, 26.5 and 22.6 m. It sits towards the building's middle: u -74.3 to -70.7 and 62.7 to 66.3 (D, `e25_itb.jpg`, about 0.5 m). The dossier's "a third of the face" was by eye; use this.
- **Plant boxes:** grey walls and white tops at 34.0 m, v 12 to 19, u -106 to -86, -62 to -12, 5 to 54 and 77 to 97 (L, `itb_h.png`). In front of the glass, v 9.6 to 12, lower parts at 32.5 m: u -105 to -92, -56 to -19, 11 to 48 and 84 to 97. Those last figures are the ones the dossier lists.
- **Lift heads:** two boxes, 35.6 m, u -78 to -70 and 62 to 70, v 24 to 28 (L, `itb_h.png`).
- **Solar on the office roof:** a flat black band 0.15 m high at v 21 to 31, broken at the lift heads: u -106 to -80, -66 to 58 and 74 to 98 (D, aerial).

### East side: glass strip under the roof

- Wall at v 7.6, from the office roof at 30.9 m to the roof's underside, u -112 to 103. Its top follows the three arches.
- White uprights 0.25 m wide and 0.15 m proud every 6.1 m, one of them at u -3.5; level rails 0.15 m high at 34.1 and 36.9 m (spacing and heights L, widths S).

### East side: terrace

The curved edge, u then v (L): -108, 74.4; -80, 63.3; -60, 57.4; -40, 53.5; -20, 51.3; -4, 50.8; 20, 52.0; 40, 54.9; 60, 59.5; 80, 65.9; 100, 74.4. Carry it on to -112, 75.5 and 103, 75.5 (S). Smooth it, in steps of 2.5 m or less.

| Height | Face |
|---|---|
| 0 to 7.0 m | Between u -62 and 52, open: a dark recess 6 m deep (S), with a floor at 0.3 m from its back wall out to the curve, `dark_gap` shaded 0.6, its front face running down as the skirt. Beyond, a plain dark-grey wall 1 m back, to the ground, where OSM shows solid ground floor |
| 7.0 to 8.5 m | White band |
| 8.5 to 12.6 m | Blue-green glass, sunk 0.10 m (S), rails at 9.2, 10.7 and 12.2 m in the texture, uprights every 3 m (S) |
| 12.6 to 15.2 m | White band, ending in a ledge |
| 15.2 to 17.85 m | Strip set back 2.0 m (D, `itb_cross.png`), grey-brown, shaded 0.85, with two glass patches and no more: u -24 to -14 and 6 to 15 (D, `e25_itb.jpg`, about 1.5 m). None at the ends |
| 17.85 to 18.1 m | Pale roof edge, back out at the curve, in the cream strip's colour |

- The glass runs u -104 to 100. Beyond that, both ends are solid white from 7.0 to 15.2 m.
- **Columns:** round, 1.0 m across (S), 1.5 m behind the edge, at u -57, -25, -5, 17, 31 and 49 (L).
- **Deck:** 18.1 m, brown-grey, with a cream strip 4.5 m wide along the edge (D, aerial), in `roof_white` tinted to `#E4DFD2` by vertex colour. In the morning still from the cab the strip is at least 18 L* lighter than the deck: it is a bright line in the aerials of March and September 2026. No railing.
- **Boxes by the cores:** dark grey walls, pale tops, 21.8 m, v 40 to 53.4, u -87 to -79, -69 to -61, 53 to 61 and 71 to 79 (L). **Three low boxes,** 20.2 m, v 40 to 45: u -47 to -40, -8 to 0 and 32 to 40 (L).

### Ends and AirTrain slots

Plain. Build each slot as one solid block with its top at 19.0 m, from the ground:

- **North block:** u -135.5 to -112, v -70.8 to 74. **Tab:** u -143.8 to -135.5, v -70.8 to -63.9, top 19.5 m.
- **South block:** u 103 to 125.0, v -55.8 to 74, and u 103 to 120.5 on to v -68.8.
- **Guideway decks:** tops at 19.7 m, the length of the block, u -134 to -130, -115 to -112, 103 to 107 and 123 to 125. No rails or trains.
- **Station roofs:** 25.7 m, 0.5 m thick, white above, ribbed grey below. North u -130 to -115, v -62 to 51; south u 107 to 123, v -66 to 51 (L).
- **Station screens:** a closed glass box under each roof, 19 to 25.2 m, u -129.5 to -119 and 108.5 to 119, v -45 to 49.8 (D, OSM parts).
- **White boxes,** 27.8 m: u -126.5 to -119.5 and 111 to 118, v 50 to 55; u -128 to -117, v -62 to -57; u 109.5 to 120, v -67 to -57 (L, `itb_h.png`).
- **East end of both slots:** a plain pale roof at 21.0 m from v 55 to 74, u -130 to -115 and 107 to 123, over a white wall at v 74.
- **Hall end walls,** u -112 and 103, v -45 to 7.6, from 19 m to the roof: coated glass with a white grid, panes 3 m wide and 1.2 m high, in the texture.
- **Connectors:** plain white, flat pale roof, one window strip 1.5 m high with its head 1 m under the roof (S). North u -129.2 to -118.7, v 74 to 135.0; south u 109.2 to 119.0, v 74 to 115.8. Underside at 5.5 m, on two rows of plain columns every 12 m (S). Roof 11.5 m at v 75, falling to 10.5 m at the far end.
- **The north connector** has a constant of its own, `NORTH_CONNECTOR = True`, so one edit drops it.

### West front

- **Glass wall:** v -45, u -112 to 103, 13.3 m up to the roof. Nothing behind it is built.
- **Light shield:** 19.0 to 31.2 m, u -106 to -48 and 30 to 96, 0.15 m proud. Thin glass bands every 1.2 m, in the texture. **Centre glass** between them, u -48 to 30, same height. Clear glass above both and at the ends. These u limits come from one oblique photo (D, about 4 m): build them, do not refit.
- **Lettering:** SAN FRANCISCO INTERNATIONAL in one line, 2.9 m capitals, base at 26.4 m, u -42 to 21, raised 0.15 m, dark grey. Take the outlines of Blender's built-in font, at most 8 points a curve, scale them to that length, and build them as closed shapes.
- **Kerb canopy:** slab 0.3 m thick, top 19.0 m, v -54.5 to -45, u -112 to 103. Below it, shopfront glass from 13.3 m.
- **Departures level:** top 13.3 m, from v -45 out to this edge (D, relation/15731158), u then v: -112, -57.3; -90.5, -59.2; -75.4, -60.1; -48, -61.7; -5.7, -63.1; 37.4, -62.0; 64.3, -60.7; 80.4, -59.9; 103, -58.0. A plain concrete wall runs down from it to the ground. The road beyond is not a building.

### Trusses and columns

Round tubes: chords 0.45 m, web members 0.25 m, bays 6.1 m (P gives 305 to 508 mm).

- **Outer line, v -48.5, full length.** Upper chord 0.5 m under the roof's underside. Lower chord through these points, smooth between them with a kink at the dips:

| u | -131.5 | -110 | -86 | -62 | -46 | -31 | -3.5 | 24 | 38 | 54 | 78 | 102 | 123.6 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Height | 32.4 | 31.9 | 31.3 | 31.3 | 32.8 | 34.6 | 31.8 | 34.6 | 32.8 | 31.3 | 31.3 | 31.9 | 32.4 |

  The low points and depths are the dossier's; the rest is S.
- **Wing webs:** an upright at every bay point and one diagonal a bay, turning at each column. From every second bay point, one strut 0.15 m thick runs up to the roof's underside at v -55 (S, seen in `cm0.jpg`).
- **The centre truss is three-dimensional:** one lower chord, with members fanning up from each bay point to both edges of the oval above, v -48.5 plus and minus the oval's half width. Do not build it flat.
- **Columns:** four, at u -86, -62, 54 and 78 on v -48.5. White casing 2.0 m across from 13.3 to 29.0 m (F), ending in a flat top. On it a neck 1.3 m across, narrowing to 1.0 m at 30.6 m, then a collar 1.2 m across and 0.25 m high. From the lower chord a mast goes on up to the upper chord, 1.1 m across narrowing to 0.5 m, in place of the upright there (F, `cm0.jpg`, about 0.2 m). From each head four struts 0.25 m thick rise to the upper chord, 3 and 6.1 m either side.
- **The other four lines** (v -36.3, -24.1, -11.9 and 0.3) are built only under the two trellises, u -131.5 to -112 and 103 to 123.6, with the same chords and webs.

## Footprint, neighbours and OSM ids

| Edge | Stop at | Meets |
|---|---|---|
| North | u -135.5 | Block G, way/25373322, wall at u -135.6. OSM draws it 25 m tall, about 4 m low; leave it |
| North-west tab | u -143.8, v -70.8 | BART and Garage G station, way/221663595, at v -70.9 |
| South | u 125.0 | Block A, way/25373323, wall at u 125.1, also about 4 m low |
| North connector | v 135.0 | Terminal 3, way/23654700 |
| South connector | v 115.8 | way/1071760371, into Terminal 1 |

The limits follow the OSM outlines, up to 1.5 m past the lidar's, so no gap opens and no two faces share a plane. Those walls are plain white panel.

- **Stay drawn:** the neighbours above and the interim walkways way/550704742, way/1339740188 and way/1339740182.
- **Hidden with this model, not rebuilt:** the five bus shelters way/1295095138 to way/1295095142, u -81 to 60, v -81 to -70. They really stand on the raised departures road, which the app does not draw; on the ground they read as loose coloured slabs. They go in `replaces`, so they come back when the model is off.
- **Skirt:** 5 m, as the guide says, on every wall and column that reaches the ground.

This entry goes in `models` of the shared `KSFO/manifest.json`, beside the tower's. It has no `role`; `cameraPosition` and `removes` stay as the tower's script writes them.

```json
{
  "id": "international-terminal",
  "modelFile": "international-terminal.glb",
  "scale": 1,
  "position": { "lat": 37.61555, "lon": -122.38925, "height": 0, "rotation": 162.8 },
  "replaces": [
    "relation/14273628",
    "way/1164607724", "way/1164607723",
    "way/1164338942", "way/1164338943", "way/1164338944", "way/1164338950",
    "relation/15731516", "relation/15731158",
    "relation/15730417", "relation/15730418",
    "relation/15731156", "relation/15731157",
    "way/1295095138", "way/1295095139", "way/1295095140",
    "way/1295095141", "way/1295095142"
  ]
}
```

## Materials

Twelve, the guide's limit. All opaque and single-sided, metallic 0. Never glTF `BLEND`.

| Material | Used on | Colour | Roughness | Reflection |
|---|---|---|---|---|
| `white_panel` | East bands, cores, end walls, walls of stations and connectors; no level top | `#E6E6E1`, from the wall tile; no normal map and no glow image | 0.45 | 1 |
| `roof_white` | Main roof, edge, office roof, every other level white top, the terrace's cream strip and edge | `#E8E8E3`; the strip `#E4DFD2` by vertex colour | 0.90 | 1 |
| `solar` | Solar strips | `#23262B` | 0.20 | 2 |
| `skylight` | Ovals, strip skylights | `#7FB0B0` | 0.20 | 5.5 |
| `white_steel` | Trusses, columns, uprights, rails | `#D9DAD5` | 0.50 | 1 |
| `printed_glass` | Centre glass | `#7E9496` | 0.25 | 5.5 |
| `coated_glass` | Upper west glass, glass strip under the roof, end walls, terrace band, station screens | `#1E3034` at the sill to `#2F4448` at the head | 0.15 | 5.5 |
| `clear_glass` | Office strip, core slots, shopfronts, connector windows | `#14191C` to `#2A3338` | 0.12 | 2 |
| `grey_panel` | Roof and station undersides, office grey field and recess, plant and terrace box walls, light shield | `#8C8A87`; box walls shaded 0.65 by vertex colour; the shield `#C3C9C9`, from its own strip of the sheet, with its night light | 0.55 | 1 |
| `concrete` | Terrace deck, slot floors, lower west wall | `#BDB8AE`; terrace deck shaded 0.75, slot floors 1.0 | 0.85 | 1 |
| `dark_gap` | Recesses, the open recess's floor, shadow strip, lettering, joints | `#3A3C3E`; shadow strip `#7E7B78` from the texture | 0.90 | 1 |
| `obstruction_light` | The two lamps, nothing else | `#5A1512` | 0.50 | 1 |

- **The dossier's glass colours are how glass looks with sky in it** (`#4C6468`, `#46534D`, `#637A7E`, `#5B6162`). The app adds the sky, so the bases above are darker. Do not use the dossier's.
- The dossier's `#F2F3F0` for solid walls is past the guide's white limit; its `#E6E6E1` is used everywhere.
- **Textures:** one shared trim sheet, as the tower has: base colour 2048 px, normal 2048 px, glow 1024 px, all three with the same layout. Beside it the wall tile, 1024 px, base colour only: 12.0 m along (four panels) by 10.8 m up (eight panels), wrapping both ways, so no wall is cut into rows. Nothing larger, and the GLB stays under 5 MB.
- **On the sheet,** fill the gutters with the edge colour of the strips beside them, half to each, not with `#3A3C3E`. The strip the walls leave free stays plain white for the spots that need it.
- **Panel joints** on white walls: panels 3.0 m wide by 1.35 m high (F, `g0.jpg`), joints soft, 0.03 m wide, 0.92 times the wall's colour. No joint shows at all in the photo from about 1 km.

## Geometry, normal map, left out

- **Geometry:** roof, trellis slots, ovals, skylight kerbs, trusses, columns, lettering, canopy, all blocks and boxes, every recess listed above, uprights and rails of the glass strip.
- **Normal map and base colour:** panel joints, louvres, roof ribs, shield bands, fine glass bars, solar cells, bars on ovals and skylights.
- **Left out:** roof railings, vents, pipes, gutters, cables, rails, trains, platform doors, the diagonal braces at the foot of the west glass, planting, signs, the kerbside sculpture, hoists, scaffolding, the hall's inside, small slits on the cores' side faces.

## Triangles

Aim for 90,000; the limit is 150,000. Tubes have eight sides, or six for web members and struts.

| Part | About |
|---|---|
| Trusses and columns | 35,000 |
| Roof, trellis, ovals, skylights, solar | 20,000 |
| East side | 14,000 |
| Ends, stations, connectors | 10,000 |
| West front and lettering | 11,000 |

## Night

Emissive means lit after dusk; the app fades it in. Unlit glass is nearly black. The levels multiply the guide's warm, neutral and cool colours.

| Part | Level | Tone |
|---|---|---|
| Glass strip under the roof, east | 0.60, even along its whole length; uprights and rails dark | Neutral |
| West upper glass and centre glass, hall end walls | 0.60 | Neutral |
| Light shield | 0.20, 0.35 in its glass bands | Neutral |
| Shopfronts | 0.75 | Warm |
| Terrace glass band | 0.45, 85 percent lit in runs of whole bays (S) | Cool |
| Office strip | 0.50, 40 percent lit in runs of 3 to 8 panes | Cool |
| Core slots | 0.40 (S) | Cool |
| Station screens | 0.60 | Cool |
| Connector windows | 0.40 | Cool |
| Ovals, strip skylights | 0.30, 0.20 | Neutral |
| Roof underside outside the west glass and at both trellises | 0.06 of its own colour, fading out within 8 m of the glass | Neutral |

**Dark:** solar, cores, grey field, shadow strip, terrace deck and recess, trusses, lettering, which reads as a silhouette. No coloured light on the front. **Obstruction lights:** (1.0, 0.05, 0.02), steady. From the tower the glowing wave **is** the building at night, so its top edge must stay crisp.

## Measured checks

On the GLB read back from disk, beside `measure.standard`. "Near" is within 0.10 m or 1 percent, whichever is larger.

| Check | Target |
|---|---|
| Bounding box, u | -143.8 to 125.0 |
| Bounding box, v | -70.8 to 135.0 |
| Bounding box, height | -5.0 to 40.9 |
| `obstruction_light` balls | Two, centred 1.2 m above the roof at u -112 |
| Roof top at v -30, u -131.5, -68, -31, 24, 61, 123.6 | 33.8, 40.1, 35.8, 35.8, 40.1, 33.8 |
| Roof edges, v | -57.0 and 8.7 |
| Oval ridge at u -4, on each of the five lines | 40.9 |
| Office roof and parapet; plant boxes; cores | 30.9 and 31.4; 34.0; 36.9 |
| Ray west at v 60, u 0, heights 20.8, 24, 28.2, 30 | `white_panel`, `grey_panel`, `clear_glass`, `white_panel` |
| Ray west from v 100, u 20, heights 3, 7.8, 10, 14, 16.5 | `dark_gap`, `white_panel`, `coated_glass`, `white_panel`, `dark_gap` |
| Terrace edge at u -80, -4, 80 | v 63.3, 50.8, 65.9 |
| Terrace deck; station roofs; canopy; departures level | 18.1; 25.7; 19.0; 13.3 |
| Rays straight up from 28.5 m through each trellis, on a slot's centre line, clear of the trusses | No hit |
| Lettering | 2.9 m tall, u -42 to 21 |
| Column casing | 2.0 m across at 20 m |
| Recess floor, u -5, v 48 | 0.3 m |
| Ray west at height 16.5 from v 100, u -20, 10 and 20 | `coated_glass`, `coated_glass`, `dark_gap` |
| `white_panel` texture coordinates | Repeat past 0 to 1; the image wraps both ways |
| Materials; opaque; double-sided | At most 12; all; none |
| Images; largest side; GLB | At most 4; 2048 px; 5 MB |
| `manifest.json` after both scripts install, in either order | Two entries, `tower` and `international-terminal`; rotations 118 and 162.8; 18 ids in this one's `replaces` |

## Views

Each still is set beside its image. File names are local copies in `.tmp/scenery-refs/ksfo/`; links and dates are in the dossier's references. A missing one is fetched again from its link.

| View | Camera | Compare with |
|---|---|---|
| 1. From the tower's cab, day and night | Eye 108.5, 473.6, 63.5; target 0, 20, 28; 60 and 15 degrees wide | View 2's photo for the bands, `itb_long.png` for the outline |
| 2. **The whole east side** | Solved from the photo: eye -550.7, 928.8, 74.0; yaw -42.24, pitch -5.705, roll -1.346; focal 4270.6 px on 4304 by 2870 (53.49 degrees). Render the crop x 2650 to 3950, y 1080 to 1420 | 9 September 2025, `e25.jpg` and its crop `e25_itb.jpg`; ignore hoists and the crane |
| 3. Plan from above | Straight down, 300 m wide | Aerial of 19 March 2026, `esri_itb.jpg`; lidar, `itb_h.png` |
| 4. West front, whole | Eye -120, -260, 45; target 0, -45, 25; 75 degrees | Webcor, uploaded about June 2026, `w2c.jpg`; ignore the scaffolding |
| 5. Across the roof | Eye -75, -24, 43.5; target 10, -20, 38; 70 degrees | Webcor, uploaded about June 2026, `w5.jpg` |
| 6. Trellis end from the slot | Eye -113.5, 60, 22; target -118, -40, 28; 70 degrees | September 2017, `n3.jpg`: trellis and white boxes only |
| 7. East side from the air | Eye 150, 420, 190; target 0, 10, 25; 35 degrees | 19 September 2026, `s26_03_itb.jpg` and `s26_01_itb.jpg`: massing, roof, no scaffold |
| 8. Across the field | 3 km on bearing 72.8, 20 m high | Outline only |
| 9. Along the west front | Eye -125, -75, 15; target 0, -47, 30; 70 degrees | 10 August 2017, `cm0.jpg`: trusses and columns only; the roof has changed |

The eyes of views 4 to 7 and 9 are estimates for a like-for-like look, not solved cameras. View 2's errors are 1 to 2 pixels at most points and 5 at the north core, 0.3 to 1 m at the building.

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Roof and front work finished | Finished: no scaffolding |
| Floors behind the office grey field | None shown |
| Spacing of the window strip's uprights | 1.5 m, texture only |
| South end wall's strip | As the north one |
| What stands under the terrace's ends | Plain wall |
| Colour lighting on the front | Off; neutral white |
| Obstruction lights | Two at the north end, steady |
| North connector still standing | Standing, behind its constant |
| Column width and casing height | 2.0 m and 29.0 m |
| Night light on the east side | As in the table; no night photo was found |

## Questions for the owner

None.
