# Brief: KLAX Theme Building

Issue TC3D-467 (Model KLAX scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Theme Building" chapter of the KLAX dossier](../dossiers/klax.md#theme-building). Read [the modelling guide](../README.md) first, and build it after [the tower](klax-tower.md), whose helpers it can share.

- **Build:** `scripts/scenery/klax/theme_building.py`, giving `src-tauri/mods/tc3d-scenery/KLAX/theme-building.glb`. No `role`.
- **Origin:** the centre at ground level, 33.944139, -118.402479. Heights are metres above that ground; **r** is the distance from the centre.
- **Axis:** Blender +X is the east leg (bearing 83.0) and +Y the north leg (bearing 353.0). Manifest `rotation` is 83.0, and so is the axis for `views.at`. **Turn** below is degrees anticlockwise from +X, so the west leg is at 180.
- **Basis letters** P, L, A, M, F, I are the dossier's. **D** is measured for this brief from the named image. **S** is an estimate settled here: build it as given, and it is judged on the stills.
- A miss against a photo larger than the stated error is reported with its size, and the number is built meanwhile.

## Rulings

| Point | Ruling |
|---|---|
| Night | Violet uplights on, by the owner's ruling of 24 December 2026, in the colours of the 21 July 2016 photo. The last photo, of 22 November 2024, shows them off; new ones are under contract. The restaurant stays faintly lit and the red lamps burn |
| Red lamps | One pair, steady. The dossier could not make them out in 2024, but the full-size photo shows their red light on the arch beside the crown (D, `d24_o.jpg`), so they were working then |
| Holes in the screen wall | Drawn in a texture, not cut |
| Blue core | Kept: a documented accent. Its colour is matched on the screen, not in the file |

**Why the holes are drawn.** There are about 4,300 of them. Cut through, they would take over 150,000 triangles, the whole budget. From 700 m each is a pixel wide, where cut holes flicker and a texture fades evenly to grey. From the tower's cab, 125 m away, a hole is 5 pixels wide, and drawn and cut look alike. Only a camera flown to within about 40 m can tell.

## Five things that must be right

1. **Two thin parabolic arches crossing at the crown,** four slim legs reaching 52 m out. The curve is the building.
2. **The eyes:** at each leg the arch parts from the disc and leaves an opening that ends in a round nose, and below it leg and disc are one smooth web.
3. **The disc hangs between the legs** with a thin edge, over a band of dark leaning glass and a shallow white bowl.
4. **The blue core,** above the disc and below it. It is the only strong colour.
5. **From above, on the tower's side,** it is a white cross over a white disc with a dark ring and a blue spot in it, inside a pale patterned ring. The tower's own roof hides it from the default cab eye; it shows from the east window and from a raised camera.

## Parts and sizes

### Arches

- **Top line:** the dossier's table of 21 points (L), with one smooth curve through them. Do not use the parabola: it is 0.8 m high at the foot.
- **Width:** the lower edge of leg and web follows the dossier's table, from r 28 out. Above the eye the arch is as wide as the section table below says.
- **Depth** of the leg, straight down from the top (M): 1.5 m from r 39 out. Above the eye it is in the section table.
- **Section: a ridge, not a flat top.** A ridge runs along the middle of the top, the two faces fall from it to the side edges, and a second ridge runs along the middle of the underside. Lidar across all four legs, the photos of 23 February 2007 and 5 July 2019 and the aerial of 9 April 2026 agree on it. The ridge is rounded over 0.06 m, the edges by 0.05 m.

| r | Half width at the side edges | Side edges below the ridge | Whole depth in the middle |
|---|---|---|---|
| 0 | 0.70 m | 0.56 m | 1.20 m |
| 5 | | 0.56 | 1.22 |
| 8 | | 0.60 | 1.30 |
| 12 | 0.75 | 0.68 | 1.40 |
| 16 | 0.82 | 0.78 | 1.55 |
| 20 | 0.90 | 0.90 | 1.75 |
| 24 | | | 2.05 |
| 26 | 1.2 | | |
| 26.8 | | 1.7 | 2.5 |
| 30 | 1.4 | | |

- An empty cell lies on the smooth line through its neighbours. From the nose out, the ridge runs on down the leg, and the leg's lower side is flat across.
- **Accepted miss:** over the last 3 m before the nose the arch is up to 5 pixels (about 0.3 m) deeper than in `h19_o.jpg`. Elsewhere the depth agrees within 2 pixels, about 0.1 m.
- **Crossing:** at the crown the ridges meet in one point and the faces in four valleys over the diagonals. No face of one arch lies in the plane of the other's.
- **Feet:** the legs run on at their own slope to the ground, outer toe at r 52, and from there straight down 5 m.

### Web, nose and disc

One surface with the arches: smooth shading, no crease but where one is named.

- **Nose** of each eye (M): r 26.6 at 23.6 m, 28.1 at 24.2, 29.0 at 25.6, 28.2 at 27.0, 26.8 at 28.2. It is a round tube-like edge, as wide as the web there.
- **Web:** solid below the nose, wide where it leaves the disc and drawn in to the leg: the width table from r 24 to 40.
- **Underside line** along each leg: the disc's underside, then r 32 at 21.7 m, r 34 at 21.0, r 37 at 18.5, then the leg's own depth.
- **Disc outline** by angle from the nearest leg (L): 5 degrees 30.4 m, 10 degrees 25.4, 15 degrees 24.2, 20 to 45 degrees 23.95.
- **Disc top** between the legs: 25.1 m at r 13.4, 24.9 at 14, 24.5 at 16, 24.15 at 18, 23.8 at 20, 23.45 at 22, 23.2 at 23.9 (L). Along each leg it stays higher, 23.7 m at r 26.
- **Lip** 0.5 m thick with a rounded edge. Underside from 22.7 m at the lip to 21.7 m at the glass head, r 17.0 (F).
- **Gutter line:** the shallow step on the disc's top near its edge goes in the normal map only.

### Restaurant and bowl

- **Glass:** 60 flat panes of 6 degrees, r 17.0 at 21.7 m down to r 15.4 at 18.9 m (M). One pane is centred on each leg.
- **Mullions:** pale, 0.10 m wide, in the texture. One level bar 0.9 m above the sill (D, `n16_o.jpg`).
- **Rim** under it: rounded, in to r 14.7 at 18.1 m. From there a shallow cone to 17.0 m at the core.
- The printed film on some panes is left out: it is a picture, and it is taped on.

### Core and deck

- **Core:** r 5.2, from the base roof to 30.9 m. Ribs every 0.6 m: 0.08 m deep steps in the normal map and a thin dark line in the base colour. The top 0.5 m is a plain grey band (D, `f25b_o.jpg`).
- **Its top:** level, grey, at 30.9 m, with a cap 1.0 m in radius to 31.5 m. No aerials.
- **Doors:** four recesses in the blue at deck level, 1.2 m wide and 2.2 m high, 0.10 m deep, at turns 30, 150, 210 and 330 (S, from `te07_o.jpg`).
- **Deck:** sunk floor at 24.25 m, r 5.2 to 13.2. Kerb top 25.1 m at r 13.4.
- **Railing:** 82 posts, 0.06 m square, at r 13.5 up to 26.4 m, with one top rail 0.06 m thick. No glass between them.

### Base and screen wall

- **Base:** round, r 31.5, roof 6.3 m, parapet 0.3 m thick up to 7.45 m. Plain white wall. The roof ends 0.60 m inside the parapet's outer face, and the parapet's inner face leans in to meet it: a hidden level face close behind an outer wall shows through it as dashes.
- **Smooth normals at the ends of a curve** come from the slope inside the curve, never from a point past its end. On the tower's bays that mistake gave a white band of L* 96 in low sun.
- **Entrance:** a recess in the base at turn 0, 9 m wide at the wall narrowing to 5 m, 6 m deep, 0.3 to 4.5 m high, dark, with shopfront glass at the back (S; the dossier has its shape only in words).
- **West undercroft:** one continuous dark recess in the base, from turn 152 to 205, from the ground to 4.2 m and 1.0 m deep, under a plain white band up to the parapet. It takes the place of three separate doors: `us17_o.jpg` shows an open loading bay under one unbroken band (D, 0.3 m), running on behind the screen wall at the end that can be seen. The other end is an estimate (S).
- **Screen wall:** centre line r 36.65, 0.30 m thick (S), from the ground to 8.6 m. On it a beam 1.0 m wide, 8.6 to 9.05 m.
- **The beam is a full ring. The wall is not:** openings from turn -4.7 to 4.7, 85.3 to 94.7 and 265.3 to 274.7, and from 155 to 202 on the west.
- **Posts** under the beam in the west opening: 0.5 m square (S), at turns 163, 175, 185 and 197.
- **Pattern:** rounded squares 0.42 m across with 0.14 m corners (D, `us17_o.jpg`, 0.04 m), 0.59 m apart both ways, 14 rows, the lowest centred 0.45 m above ground. A thin upright joint every two columns. Outer and inner face alike.
- Choose the spacing so that each stretch of wall holds whole columns: no hole is cut at an opening.
- **Between base and wall** the satellite picture shows. Build no ground there.

### On the crown

- The lamps' post, 0.08 m thick, from the crown to 41.0 m. The vent under the crown is a dark disc 0.6 m across and 0.15 m deep.
- The wide fork with two pairs in the 2007 photo is gone; the photos of 2016 and 2017 show one pair.

## Materials

Nine, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `shell_white` | Arches, legs, webs, disc, bowl, rim | `#EAE7DE`; underside of disc and bowl `#CFC9BB` by vertex colour, blended over 2 m at the lip and the webs (the dossier's `#CFC9BA` is C* 8.2, over the guide's 8) | 0.90 | 1 |
| `core_blue` | Core, nothing else | `#5070B4` | 0.75 | 1 |
| `dark_glass` | Restaurant, entrance | `#14191C` at the sill to `#2A3338` at the head; mullions `#B8B4A8` | 0.12 | 2 |
| `screen_wall` | Both faces of the wall | `#E2DFD6`; holes `#6E6A61`, their edges soft over one pixel | 0.85 | 1 |
| `white_wall` | Beam, posts, wall ends, base wall and parapet | `#E2DFD6` | 0.85 | 1 |
| `grey_top` | Base roof, deck floor, core's top and band | `#9E9B90`, the dossier's `#9E9C8C` brought under C* 8; deck floor `#858276` by vertex colour | 0.90 | 1 |
| `dark_gap` | Recesses, vent, rails and posts of the deck | `#3A3C3E`; rails `#4A5054` | 0.90 | 1 |
| `obstruction_light` | The two lamps, nothing else | `#5A1512` | 0.50 | 1 |
| `uplit` | Underside of disc, webs and legs; bowl and rim | As `shell_white`, with the same vertex colour; the light is in the glow image | 0.90 | 1 |

- **The blue.** In the photos of 1 November 2025 the core measures `#2A63AF` and `#235199` in light (L* 35 to 42, C* 45 to 47) and `#0E204C` to `#162A5A` in shade (L* 14 to 18, C* 31 to 33). The app darkens and strengthens a dark colour: the dossier's `#1F3F86` as a base would come out about `#012865`, too dark. `#5070B4` comes out about `#1F4684` in sun and `#05244E` in shade. Blender shows it too pale; judge it in the app, and change only this base if it misses.
- **The holes are one flat tone.** No bright edge or shadow is painted in them: the light in the photos comes from the hour.
- **Images, five at most:** one trim sheet, base, normal and glow, each at most 2048 px; the screen-wall tile, base and normal, 256 px square, two holes by two (1.18 m), wrapping both ways.
- The plaster has no joints and no stains. Break up the disc with vertex colour within 2 L*.

## Curves

The guide's limit is 0.06 m between a segment and its true curve. That asks for at least 72 segments round the disc's edge, 60 round the glass (one a pane), 96 round the screen wall, 32 round the core, and 60 steps along each arch from foot to foot, closest together at the nose and the web. The outline of the arch at 100 m shows no corner.

Build one quarter and turn it three times; the lidar's four legs agree within 0.6 m. Weld the seams.

## Triangles

Aim for 50,000; the limit is 150,000. The GLB stays under 5 MB, aim 2.

| Part | About |
|---|---|
| Arches, webs, disc | 26,000 |
| Bowl, glass, core, deck | 7,000 |
| Railing | 5,000 |
| Base, screen wall, beam | 6,000 |

## Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image.

| Part | Light |
|---|---|
| Restaurant glass | (0.100, 0.085, 0.065), `#595248`, at the head, falling to 0.65 of that at the sill; mullions 0. On the screen about `#463D2D`: faint and warm, as in November 2024 |
| Entrance glass, west undercroft | 0 (S) |
| Undersides of disc, webs, legs and bowl | Violet, in the table below |
| Arches, sides of the legs, disc top and lip, core, walls | 0. In the 2016 photo street lamps light them, and the violet that spills on the lower core is about L* 7, too dark to draw |

**Lamps:** two balls 0.5 m across on the crown's post, centres 0.6 m apart at 41.3 m, along the north-south arch. Material `obstruction_light`, emissive (1.0, 0.05, 0.02), steady, so no rate and no `flashingLight`.

**Violet uplights.** They are part of the shipped file: no switch and no second GLB. All of it is material `uplit`, picked by texture coordinate from two gradients on the glow image, since glow cannot come from vertex colour.

| Place | Linear | Glow hex | On the screen, predicted |
|---|---|---|---|
| Disc underside at the glass head, r 17.0 | (0.106, 0.045, 0.309) | `#5C3C97` | `#5B3A95`, L* 33, C* 58 |
| The same at the lip, r 23.95 | 0.70 of it | `#4D3280` | `#4D307E`, L* 27, C* 51 |
| Web and leg underside at r 28, 36 and 44 | 0.30, 0.12 and 0 of it | `#321F56` at 0.30 | L* 18 at 0.30 |
| Bowl, from 5 m outside the core to r 14.7 | (0.144, 0.038, 0.376) | `#6A37A5` | `#6A34A3`, L* 34, C* 68 |
| Rim, r 14.7 to 15.4 | Falls from 1.0 to 0.40 of the bowl's | `#44216C` at 0.40 | L* 22 |
| Bowl at the core, r 5.2 | (0.345, 0.086, 0.145), blending into the bowl's colour over 5 m | `#9F536A` | `#9E5168`, L* 45 |

- These are the photo's colours at about 0.4 of its brightness, worked back through the app's tone curve with its night light on the plaster taken off. The trial's bowl was too pink: hue 320 against the photo's 303 to 317.
- By luminance the light is 0.09 to 0.25 of the plaster's own colour on the disc and bowl, inside the guide's limit for a floodlit wall.
- The edges of the light are the building's: the lip's upper face and the sides of the legs stay unlit.
- Only a camera below about 22 m sees the violet. From the tower's cab and east window the disc hides it, as in reality.

## Manifest

```json
{
  "id": "theme-building",
  "modelFile": "theme-building.glb",
  "scale": 1,
  "position": { "lat": 33.944139, "lon": -118.402479, "height": 0, "rotation": 83.0 },
  "replaces": ["way/37891817", "way/476168322"]
}
```

- `cameraPosition` belongs to the tower's script; this one leaves it alone.
- **way/476168322** (the round base) has no building tag, but the app draws it as a white wall 3 m high across the entrance, so it is hidden too.
- **Stay drawn:** way/1372509505 and way/1372242213, 58 and 66 m away. Nothing touches the model.
- **Ground:** With terrain flattening on, the app's ground measured 34.17 m at the tower, 125 m away, against the real 32.15 m here; with it off, 32.97 m at the tower. Measure it here too. The tower's brief says why. The 5 m skirt covers either case.

## Geometry, texture, left out

- **Geometry:** everything with a size above.
- **Texture:** the wall's holes and joints, core ribs, glass mullions, the disc's gutter line.
- **Left out:** the stay cables (thinner than 0.05 m), planting, plant boxes on the terrace, floodlights, benches, film on the glass, fences, the modular buildings, ramps and stairs outside the wall.

## Stills

File names are the local copies in `.tmp/dossier/ph/` of this worktree; links and dates are in the dossier. A missing one is fetched again from its link. **Solved** cameras go into `views.photo` as given: eye in Blender metres, yaw anticlockwise from +X.

| View | Camera | Compare with |
|---|---|---|
| 1. North, whole | Solved: eye -32.45, 140.04, 6.7; yaw -77.03, pitch 4.49, roll -1.46; focal 2441 px on 1920 by 1272. The arch tops still sit 2 to 8 pixels low | 5 July 2019, `h19_o.jpg`. Arch curve, eyes, disc, bowl, core |
| 2. East, from above | Solved: eye 382.9, 0.3, 53.2; yaw 179.99, pitch -1.52, roll -0.62; focal 14269 px on 2304 by 3072. The camera reads 0.65 m high here | 23 February 2007, `te07_o.jpg`. Disc from above, web; the core was 1.5 m lower then |
| 3. South, today | Bearing 190, 110 m, 2 m high, aimed at 18 m, 60 degrees wide (estimate) | 1 November 2025, `f25b_o.jpg`. Colours, wall, present state |
| 4. Underside | Bearing 285, 75 m, 2 m high, aimed at 20 m, 70 degrees wide (estimate) | December 2017, `us17_o.jpg`. Web, underside, west opening, holes |
| 5. Plan | Straight down, 120 m wide | 9 April 2026, `a_theme.png` in `.tmp/dossier/` |
| 6. From the tower's cab | Eye -120.3, -0.2, 78.0 (the tower's east window); target 0, 0, 20; 60 and 25 degrees wide; morning, evening and night. In the app, set this camera by hand: `cameraPosition` does not see the building. | "Five things", item 5 |
| 7. Night | Bearing 320, 120 m, 2 m high, aimed at 20 m, 60 degrees wide | 22 November 2024, `n16_o.jpg` for the violet, `d24_o.jpg` for the rest |
| 8. Across the field | 1.5 and 3 km on bearing 173, 10 m high, 15 degrees wide; the second as a silhouette | Outline only |

**In the app** take views 3, 6 and 7, 1 km on bearing 173, and straight down, in the morning, with the sun under 10 degrees, and at night, with OSM buildings in frame.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 150000 as the triangle limit. "Near" is within 0.10 m or 1 percent, whichever is larger; M, F, D and S parts within 0.25 m.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | At most 150,000; 5 MB; 5; 2048 px; 9 |
| Double-sided, not opaque, open edges, inward shapes | 0 of each |
| Bounding box, X and Y | Near -52 to 52 both ways |
| Bounding box, height | -5.0 to near 41.6 |
| Arch top on each of the four legs at r 0, 8, 16, 24, 32, 40, 48 | 40.26, 39.30, 36.45, 31.90, 25.58, 16.94, 6.16 m, all within 0.15 m |
| Steepest turn between two neighbouring arch steps | 4 degrees or less outside the nose |
| Width of a leg at r 44 and 50 | 2.25 and 1.75 m |
| Rays sideways through each eye, at r 20 and 25, 0.6 m above the disc | No hit on the arch or web |
| The same at r 31, 24 m | The web |
| Disc edge at 20, 30 and 45 degrees from a leg | r 23.95, top 23.2 m |
| Glass panes | 60; r 17.0 at 21.7 m and 15.4 at 18.9 m |
| Core | r 5.2 at 12 and 28 m; `core_blue` on both; top 30.9 m |
| Deck floor; kerb; rail | 24.25; 25.1; 26.4 m |
| Base roof; parapet; beam top | 6.3; 7.45; 9.05 m |
| Beam | Closed ring, 360 degrees |
| Rays inward at 4 m height from r 45, turns 45, 130, 230, 310 | `screen_wall` |
| The same at turns 90, 175 and 270 | Not `screen_wall` |
| Screen-wall texture coordinates | Whole numbers of tiles or half tiles at every opening |
| `core_blue` area as a share of all area | Report it; no other material has C* over 8 but the lamps |
| `obstruction_light` balls | 2, 0.5 m across, centres at 41.3 m |
| Glow image: value outside the restaurant's panes and the two violet strips | 0 |
| Glow image: brightest value in the violet strips | Red 0.345, green 0.086, blue 0.376, each within 0.01 linear |
| Rays inward at 2 m height from r 34, turns 157, 178 and 200 | `dark_gap` |
| `manifest.json` after both KLAX scripts install, in either order | Two entries; rotations 83.3 and 83.0 |

**In the app's stills** (medians over one surface):

| Surface | Pass |
|---|---|
| Core, sunlit | L* 24 to 44, C* 32 to 50, b* under -30 |
| Core, in shade | L* 8 to 26, C* 16 to 36 |
| Upright walls, sunlit | Within 8 L* of the lightest sunlit OSM wall facing the same way; C* under 8 |
| Arch, sunlit | Within 12 L* of that wall, since its faces lean up to the sun; L* 80 at most; C* under 8 |
| Disc top, any sun | L* 80 at most |
| Disc underside, in shade at noon | L* 12 to 50, C* under 8 |
| Screen wall at 125 m | Holes read as separate dots; no crawling when the camera moves 1 m |
| Screen wall at 1 km | One even tone: no dots, bands or crawling |
| Night: arches and disc top | L* 6 to 20, C* under 4 |
| Night: disc underside beside the glass | L* 28 to 38, C* 48 to 64, hue 300 to 315 |
| Night: middle of the bowl | L* 29 to 39, C* 55 to 73, hue 303 to 318 |
| Night: any violet part | L* 50 at most, darker than any lit terminal window in the still |
| Night: restaurant | L* 15 to 30, darker than any lit terminal window in the still |
| Night: lamps at 1 km | Red, seen from all four sides |
| Noon with the lights authored | Nothing glows |

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Demolition inside, which may show outside by December 2026 | The April 2026 state, complete |
| New uplights | On, by the owner's ruling, in the colours of 2016 |
| Whether the lamps flash | Steady |
| Entrance recess, doors in the core | As above, plain |

## Settled by the owner

**At night the Theme Building is violet** (24 December 2026), though it was last photographed dark in November 2024. The colours and strengths are under "Night".
