# Brief: KDEN Jeppesen Terminal

Issue TC3D-468 (Model KDEN scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Jeppesen Terminal" chapter of the KDEN dossier](../dossiers/kden.md#jeppesen-terminal). Read [the modelling guide](../README.md) and the [KSFO lessons](../ksfo.md) first, and build it after [the tower](kden-tower.md), whose helpers it can share. Where a number here differs from the dossier, this brief says why, and this brief wins.

- **Build:** `scripts/scenery/kden/jeppesen_terminal.py`, giving `src-tauri/mods/tc3d-scenery/KDEN/jeppesen-terminal.glb`. No `role`.
- **Origin:** the middle of the main roof, 39.849364, -104.673830. **Zero height is 1640.00 m elevation**, not the ground: the ground lies 7.6 m lower at the origin. Heights below zero are real.
- **The dossier's frame:** **u** is metres east of the middle line (bearing 90.53), **v** metres north (bearing 0.53).
- **Axis:** the long side lies along Blender +X, so **X = v and Y = -u**. +X points north and +Y west. Manifest `rotation` is 0.53, and so is the axis for `views.at` and `views.turn_of`. All sizes below are in u and v; put the change of axes in one function and use it everywhere.
- **Mast pairs** stand at v = 18.288 n, with n from -8 (south) to 8 (north).
- **Basis letters** P, L, A, M, F, I are the dossier's. **D** is measured for this brief from the named photo or the raw lidar. **S** is an estimate settled here: build it as given, and it is judged on the stills.
- A miss against a photo larger than the stated error is reported with its size, and the number is built meanwhile.
- **Exterior only, no logo and no lettering.** None was seen on the outside in any photo.

## Owner choices

Four things would look different on the owner's screen and are **not settled**. Build everything else first. Each choice is one switch at the top of the script, so that a still of every option comes from the same build. Until the owner answers, the installed GLB uses the "until then" column.

| Switch | OWNER CHOICE | Recommended | Fallback | Until then |
|---|---|---|---|---|
| `ROOF_GLOW` | **1. The roof at night:** `amber`, as photographed on 9 June 2016, with dark seams and pale triangles; `neutral`, the same drawing in the guide's neutral hall light; `plain`, neutral with no seams or triangles | `amber` | `neutral` | `amber` |
| `HOTEL` | **2. The Westin hotel** behind the tents: the plain OSM box, or a simple model with its saddle roof | A simple model, as a third GLB of its own | The OSM box | `False`: OSM box |
| `DECKS` | **3. The raised ground:** walls bare for 18 m under the departures kerb, or simple road decks and the south plaza | `decks` | `recess`: bare walls with two dark level bands | `recess` |
| `VAULT` | **4. The glass vault** under the south canopy: a simple one, or none | `True` | `False`: nothing there | `True` |

Details, with what can go wrong with each, are in "The four choices in full". Stills for the owner are listed there too.

## Rulings

| Point | Ruling |
|---|---|
| Fabric due for replacement from 2027 | Built as it stands: white, whole, no scaffold |
| Size of a typical cap | Foot 6.8 by 4.2 m, not 7.5 by 4.5; top 2.6 m along the building, not 2 (D, see "Caps and spires"). The dossier's cap would stand clear of its own ridge line |
| Glazed ring of a tall cap | A band of the surface itself, between 39.6 and 41.85 m |
| West wing | Does not end at v 220.8: its inner strip, u -18 to -7.7, runs on to v 237 at 11.05 m (D, lidar) |
| Obstruction lights | None: no photo shows one, and the obstacle file gives the lighting as unknown |
| Night light of the kerb canopies | Blue-green from below, as in 2016, the last proven state |
| Tie cables | Left out, under 0.05 m. The struts and rods at the two southern tips are built |
| Hoarding on the west departures road, September 2025 | Left out: temporary |
| Bare steel at the east garage canopy | Outside this model |

## Six things that must be right

1. **The rhythm of the peaks,** 17 pairs: a low end pair, four equal, two tall, three equal, two tall, four equal, a low end pair. Two lines of white peaks against the plain.
2. **The curve of the fabric.** It hangs: steep and hollow under each cap, flat towards the edge. A cone, or a straight line from cap to edge, is wrong.
3. **The valleys curve the other way,** highest in the middle of the hall. Every peak is a saddle, not a tent on its own.
4. **Dark glazed rings** on the eight tall peaks, and a thin white spire on every one of the 34.
5. **The scalloped edge** along both long sides, reaching out to a point at each mast pair and furthest at the tall ones.
6. **The two rows of small kerb peaks,** 27 a side, half the spacing of the big ones.

## Parts and sizes

The building is a mirror image of itself east to west, and the tents also north to south. Build a quarter of the roof and mirror it, then weld the seams.

### The tent roof

Use the dossier's tables as they stand: ["Ridge line", "Valley lines", "The surface between ridge and valley" and "Side edge of the fabric"](../dossiers/kden.md#the-tent-roof) (all L, good to 0.1 m in height). Put them in the script as named constants. How they fit together:

- **Ridge and valley rule.** At each u the roof runs from the ridge height, at the mast line, to the valley height, 9.144 m along. The "surface between" tables give only the shape in between: take from them the share of the drop at each distance, and apply it to the ridge and valley heights of the bay in hand.
- **Which table:** the "Tall" shape for both sides of the pairs n = +-2 and +-3, the "Typical" shape for all others, the end pairs included (S for those).
- **Smooth curves** through all points, both ways, with smooth normals. Only the edge, the caps and the valley cable are hard edges.
- **Middle of the hall, u 0:** 29.5 m at n = 0, +-5 and +-6; 30.85 at +-1 and +-4; 35.1 at +-2 and +-3; 29.0 at +-7; 23.8 at +-8. Blend the odd ones into the typical ridge line by u 16.
- **Side edge:** the dossier's two rows of scallops. Between the end pair and the next, the edge follows the typical row in plan, and its height runs from 14.5 m at the corner (u 42, v +-146.3) to 17.25 m at the valley (S).
- **Two sides that differ:** the bays between a tall and a typical pair have a tall scallop on one half and a typical one on the other. They meet at the valley, u 34.45.
- **Thickness 0.12 m,** a closed shape. The underside is needed only outside the glass: from the edge back to u 33.5 along the sides, and under both end canopies. Roof, clerestory, end walls and flat roof together then close one body, with nothing inside.
- **Edge:** a rounded white border 0.12 m high.
- **Clearance:** the points of the tall pairs reach u 49.0 at 19.4 m, 0.6 m from the wall of the shed roof beside them, which is higher. They must not touch.
- **Valley cable:** a soft fold in the fabric 0.4 m wide, in the texture.

**End canopies,** north and south alike: the dossier's table by distance outward from v 146.3, with the outline through (u 0, v 150.2, 21.5 m), (22.9, 160.5, 14.3) and (42, 146.3, 14.5), a smooth inward curve between them.

**Posts under the points** (S from the 2019 photo): under each side point a post 0.25 m thick from the flat roof, with a white drum 0.9 m across and 0.7 m high just below the fabric. Under each valley the same, 0.6 m lower and 0.6 m further in. Dark undersides.

### Caps and spires

Measured again for this brief from the lidar and from the June 2016 photo, where one metre is 45 pixels.

| Part | Typical, 22 peaks | Tall, 8 peaks | End, 4 peaks |
|---|---|---|---|
| Top | 39.05 m on the inner side to 38.4 on the outer; u 20.3 to 24.4; 2.6 m along | 45.05 to 44.1 m; the same u; 2.3 m along | 33.05 m, 1.9 m across |
| Foot of the white hood | 35.8 m inside to 35.5 outside; u 18.8 to 25.6; 4.2 m along | 41.85 m; u 18.4 to 26.05; 3.65 m along | 32.3 m, 3.0 m across |
| Glazed ring under it | none | down to 39.6 m; u 16.8 to 26.85; 4.8 m along | none |
| Spire tip | 42.3 m | 48.4 m | 34.9 m |

- **Shape:** a tapered hood with rounded ends, its sides slightly hollow. Its foot stands 0.08 m proud of the fabric all round, with a dark line under it, and no gap.
- **Opening:** a flat dark patch, 1.2 by 1.4 m, in the inner half of the top, beside the spire (size S).
- **Ring:** glass in upright panes 0.45 m wide with pale bars, in the texture; flush with the fabric below.
- **Spire:** a cone of at least 10 sides, 0.45 m thick at its foot, on the middle of the cap at u 22.4 (D: with that place four photos fit). Its tip is 0.06 m, never a point.

### Glass under the roof

- **Clerestory** along both sides at u 33.5: from the flat roof at 15.7 m up to the fabric's underside, so it rises to a point at each mast pair, about 24.5 m at a typical and 30 m at a tall one. Pale frames in the texture: uprights every 2.29 m (S), rails every 2.0 m (S).
- **South wall** at v -136, u -34 to 34, from 5.5 m to the fabric (24.7 m in the middle, 17.25 at the ends). Heavy uprights 0.30 m wide and 0.15 m proud every 6.1 m (spacing from the 2017 photo, width S), one of them at u 0. A lighter one between them and rails every 1.6 m in the texture. A door block 14 m wide, 3.5 m high and 2 m deep in the middle, grey, with dark glass.
- **North wall** at v 136, the same, from the wing roof at 11.05 m. No photo of it exists.
- The cable-braced tubes behind the south glass are inside: left out.

### Side buildings, east and west

Build the dossier's table ["Side buildings"](../dossiers/kden.md#side-buildings-east-and-west) as it stands (L). What it leaves open:

- **Flat roof** 15.7 m from u 33.5 to 50, matt white, with a parapet 0.3 m high at its open ends. **Plant decks** at 17.4 m: two a side, 8 by 6 m, at v -124 and 124, u 38 to 46, grey (S).
- **Shed roofs:** flat faces, an upright wall 4.7 m high along u 49.6 facing the tents, triangular gables. Seams across the slope in the texture.
- **Openings to the lower road:** closed pits u 70 to 77 with dark walls and a dark floor at 4.0 m (S): real ones go down to -4.7 m, but nobody looks in.
- **South glass walls** and **corner blocks:** the dossier's bands, flush, with bars in the texture and the parapet as geometry. The same at the north end, v 138.5 (S). The round stair at the south-east corner is left out.
- **Kerb front,** 10.6 to 15.7 m at u 77.5: dark glass, bars every 3.0 m (S). In front of it grey entrance boxes u 78 to 82, 3.2 m high, 14 m long, at v -92, 0 and 92 (length S). At v +-40 to 52 a glass front with white frames up to 17.5 m at u 78.
- **Below the kerb,** from 10.6 m down: choice 3.

### Kerb canopies

One a side, 27 peaks, by the dossier's table (L): 23 at 21.9 m and four at 24.3 m.

- A closed fabric shape 0.10 m thick with smooth normals, scalloped along the outer edge between u 88.1 and 87.5, out to 89.3 at the tall ones.
- **Peaks** end in a cone 0.5 m high and a rod 0.08 m thick and 0.8 m tall (S).
- **Columns** at u 79.5 under each peak, round, 0.9 m, from the kerb up to 16.0 m, and three struts 0.15 m thick from there to the fabric (S).
- **Kerb slab, in every option:** u 77 to 90, v -139 to 139, top 10.6 m, 0.8 m thick, a tan edge. The columns stand on it, so none hangs in the air. With `decks` the road deck takes its place: never both, or two tops lie in one plane.

### North wing

The part nearest the tower, and the face the controllers see. Build the dossier's table ["North wing"](../dossiers/kden.md#north-wing) (L), with these changes:

| Part | Build |
|---|---|
| Both wings | Begin at v 136 under the canopy, not at v 157, where the lidar first sees them |
| West wing | u -33.3 to -7.7 to v 220.8; from there only u -18 to -7.7, on to v 237, at the same 11.05 m (D) |
| Low deck in that corner | u -33.3 to -18, v 220.8 to 253, 4.95 m |
| Bridge | u -10 to 10, v 248 to 253.0, 22.1 m, walls down to 11 m, a plain dark end where the OSM link takes over |
| North-east deck | u 33.3 to 69, v 245 to 253, top 5.05 m; on it a grey box 7.4 m high, u 58 to 67, v 239 to 248 (D). It fills the last corner of the hidden outline |

- **Walls:** spine and cross block glass with white frames; wings glass from 11.0 to 6.0 m, a white edge up to 11.3 m, tan masonry below. Bars every 2.4 m, rails every 1.6 m, in the texture.
- **Masonry:** plain, with a row of small dark squares 0.6 m across every 4 m at 2.5 m height (S, from the office building beside it, 15 November 2019).
- **Roof gear** on the spine: eight grey boxes 2.5 by 2.5 by 1.5 m, in pairs at u +-5.5, v 162, 186, 210 and 232 (D, aerial of 8 November 2025; heights S).

### Southern tips

- **End masts:** a round pale column 1.0 m thick (S) at u +-22.9, v -146.3, from the ground to the fabric. The only place where a mast shows outside. At the north end the same, from the wing roof.
- **Struts:** at each southern tip a white head 0.9 m across at 14.0 m, on two white tubes 0.4 m thick running down to u +-20.4 and +-25.4, v -163, at 5.5 m. Two tie rods 0.10 m thick run from the head to u +-28, v -169 at 5.5 m, 1 m apart (M for the places, thicknesses S).
- **Blocks:** 2 by 2 m of concrete under each foot, top 5.9 m, straight down as the skirt.
- **Northern tips:** a post 0.25 m thick from the wing roof to the head.

### Foot

- **Every outside wall and column runs down to -16.5 m.** The real ground at the walls lies between -14.4 and 0 m; the ground the app draws lies near -7.6 m all round. The drop is far more than the guide's usual 5 m because of that.
- Contact darkening, as the guide's section 8 has it, belongs at -7.6 m here, not at zero.

## The four choices in full

### 1. The roof at night

The best proof is ten years old: a photo of a whole long side on [9 June 2016](https://commons.wikimedia.org/wiki/File:Pre-Sunrise_at_Denver_International_Airport_%282016%29.jpg). The hall has been rebuilt inside since, and its lamps may be white now. The guide's rule for fabric lit from inside is 0.05 to 0.20, brightest where footage shows it.

| Part | In the photo | `amber`, linear and glow hex | `neutral`, linear and glow hex |
|---|---|---|---|
| Fabric at the foot | `#845A37` | (0.20, 0.14, 0.08), `#7C6950` | (0.20, 0.168, 0.128), `#7C7264` |
| Fabric under the caps | `#4B321B` | (0.08, 0.056, 0.032), `#504332` | (0.08, 0.067, 0.051), `#504940` |
| Pale triangle over each clerestory | `#5E4E39` | (0.152, 0.116, 0.081), `#6D6050` | (0.160, 0.134, 0.102), `#736757` |
| Seams, bands, ridge and valley cables | dark | 0.25 of the fabric beside them | the same |

- On the screen the amber foot comes out at about `#6F5938`, L* 39, C* 23, the neutral one at `#6F6454`, L* 43, C* 11.
- **Triangle:** its tip on the ridge line at u 33.5, its base along the edge from valley to valley, with a dark border 0.4 m wide and faint slanting shadows of the frames. No triangle on the end canopies, which are dark but for a glow of 0.3 of the fabric's near the glass.
- **Why amber:** it is the only colour anyone has photographed, and the airport is known by it.
- **What can go wrong with amber:** the app's tone curve strengthens dark warm light, so the upper half may read as brown paint, and today's lamps may be white. With `neutral`: a grey-beige roof that no photo shows. With `plain`: large lampshades with no scale.
- **Stills for the owner:** views 5 and 7 at night, one of each option, side by side. Only the glow image changes, so this is the cheapest of the four.

### 2. The hotel

way/348668321 stands 26 m south of the tents. Its real roof is a deep saddle; OSM draws a flat box. From the tower it stands behind the tents and as high as the tall peaks. From the south it hides them.

- **Until the owner answers, build nothing.** For the stills, draw it with `views.fixture` in both forms, never exported.
- **Its sizes** (L, measured for this brief): v -209.0 to -187.8. Roof by distance from the middle, both ways alike: u 0 31.3 m, 10 32.7, 20 37.9, 30 42.2, 40 42.9, 50 42.6, 60 42.2, 70 41.7, 80 41.2, 96.5 40.5.
- **End walls lean outward:** u +-83.4 at 14 m, +-87 at 22 m, +-96.5 at the roof. **Podium** to 10.4 m, u +-99.7, on columns. Colours in the photo of 3 September 2025: end glass `#1E3338`, long sides `#5A6162`, roof `#C3C8CC`.
- **If chosen,** it becomes a third model, `westin-hotel.glb`, with its own short brief and its own budget (aim 8,000 triangles) and `replaces: ["way/348668321"]`. No hotel name or logo on it. Its window grid and the podium still have to be measured.
- **What can go wrong:** with the box, the best-known view of the airport shows the wrong building in front of the right one. With the model, one more building to build, review and keep.
- **Stills for the owner:** view 6, and the cab view zoomed to 15 degrees, each with the box and with the saddle, both as plain grey fixtures.

### 3. The raised ground

The real terminal stands among elevated roads: Level 6 at 10.6 m, Level 5 and the south plaza at 4.4 to 5.9 m, Level 4 at -4.7 m. The app is not expected to draw any of them. Its own ground lies near -7.6 m, so without decks the walls stand bare for 18 m on both long sides, and the south glass wall for 13 m.

| Option | Build |
|---|---|
| `recess`, the fallback | Tan wall at u 77 from the kerb slab down. Two dark bands sunk 2 m: 5.0 to 9.4 m and -4.2 to 3.4 m, v -131 to 131, with a pier 1.5 m wide every 9.144 m under the canopy's columns. The south side below 5.5 m plain tan |
| `decks`, recommended | The same wall, and in front of it **a road deck** a side: u 77 to 113, v -131 to 131, top 10.6 m, 1.2 m thick, with a tan parapet 1.1 m high along u 113, on round columns 1.2 m thick at u 95 and 111 every 18.288 m. **The plaza:** u -77 to 77, v -186.0 to -136, top 5.6 m, 1.2 m thick, closed down to the skirt on its sides (heights and widths L, columns S) |

- Decks are plain `road_deck` grey: no lane lines, cars, signs or lamps. No ramps: the real ones curve off to north and south.
- **The decks stop short** of the garage canopies (from u 117) and the hotel (v -186.4).
- **What can go wrong with `decks`:** four road ends cut off in the air, 18 m up, and a blank grey slab over the roads the satellite picture shows. With `recess`: a tall blind wall that no traveller would know, with canopies 25 m above the grass.
- From the tower's cab both long sides are seen edge-on and hardly differ. It matters to cameras flown to the terminal.
- **Before the stills,** look in the app at the west side with the model off, to see whether any road or bridge is drawn. If one is, report it: the choice may fall away.
- **Stills for the owner:** view 8, once with each option.

### 4. The glass vault

way/589135822 runs from under the south canopy, beneath the hotel, to v -228.8. OSM's shape has no height tag and may cut the canopy, so it is hidden either way.

- **The vault** (L, measured for this brief): a round barrel along v, crown 17.05 m at u 0.3, circle of 21.5 m radius. By distance from the crown: 3 m 16.85, 6 16.3, 9 15.2, 12 13.4, 15 11.1, 18 9.7.
- **In plan** a leaf: half width 0 at v -148.5, 7.5 at -155, 10 at -160, 13.5 at -165, 16 at -175, 18.5 at -184 to -212, 13 at -222, 0 at -228.8. White edge 0.5 m wide and 0.4 m deep all round. Closed, 0.25 m thick.
- **It clears the canopy** by 4.5 m at the middle arch. Its feet at v -184 to -212 stand on two plain walls at u +-18.5; under the canopy it is held by nothing visible, so give it four white posts 0.4 m thick at u +-9, v -162 and -176 (S).
- **Glass** `coated_glass`, bars across it every 3 m in the texture. At night 0.15 neutral.
- **What can go wrong with it:** from above it must show as teal glass between canopy and hotel; too dark, it reads as a hole. Without it, the plaza is empty where the satellite picture shows a pale oval.
- **Stills for the owner:** view 4, with and without it.

## Manifest

```json
{
  "id": "jeppesen-terminal",
  "modelFile": "jeppesen-terminal.glb",
  "scale": 1,
  "position": { "lat": 39.849364, "lon": -104.673830, "height": 7.6, "rotation": 0.53 },
  "replaces": ["relation/4428836", "way/589135822"]
}
```

- **Height 7.6** lifts the model's zero from the ground at the origin to 1640.0 m. The real ground there is 1632.4 m. With terrain flattening on, the default, the app's ground works out at 1632.3 m at the origin and 1632.0 to 1632.8 m round the building, so one height serves both cases. Measure both in the app; more than 0.5 m off is reported.
- `cameraPosition` belongs to the tower's script; this one leaves it alone.
- **Look straight down in the app with the model off** before relying on a neighbour. Report what is drawn for way/461365914 ("Bridge to A Gates", which has no building tag and overlaps the wing from v 183) and for way/589135822. If a slab is drawn for the first, add its id to `replaces`.
- **Stay drawn:** way/81468355, the link that touches the model at v 252.6, way/81468339, the office building, way/348668325, the station roof, way/318989106 and way/318989615, the garage canopies, the garages, and way/348668321, the hotel, unless choice 2 says otherwise.

## Materials

Eleven, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `fabric` | Tents and end canopies | `#EEEDE6`; undersides 0.80 by vertex colour | 0.85 | 1 |
| `kerb_fabric` | Kerb canopies | `#EEEDE6` | 0.85 | 1 |
| `cap_paint` | Hoods, spires, cones, drums, struts, heads, white frames; columns by vertex colour `#CFC8BC` | `#EDEADF` | 0.60; the tops of hoods 0.85 by a strip of the sheet | 1 |
| `flat_roof` | Shed roofs, flat roofs, wing roofs, box tops, parapet tops | `#D9DAD8` | 0.90 | 1 |
| `panel` | Plant boxes, gables, wall panels | `#D6D1C6` | 0.65 | 1 |
| `grey_panel` | Entrance boxes, plant, door block, roof gear | `#AEB0AC` | 0.60 | 1 |
| `tan_masonry` | Wing base, walls below the kerb, deck edges and parapets | `#CDBFAA` | 0.85 | 1 |
| `road_deck` | Low decks, plaza and road decks, kerb slab's top, concrete blocks | `#9A9692` | 0.90 | 1 |
| `clear_glass` | Clerestory, end walls, side walls, corner blocks, kerb front | `#14191C` at the foot to `#2A3338` at the head; black bands `#14191C`; bars `#C6C5BE` | 0.12 | 2 |
| `coated_glass` | North wing, bridge, vault, rings of the tall caps | `#1E3034`; rings `#2A3338`; bars `#C6C5BE` | 0.15 | 5.5 |
| `dark_gap` | Pits, recess bands, cap openings, undersides | `#3A3C3E` | 0.90 | 1 |

### Each colour's target

Photo colours are medians over one surface, in CIE Lab, from the photo of 3 September 2025 in sun unless another is named. The app shows a sunlit wall at about 0.58 of its linear base, less 0.04, so no white in it reaches a photo's brightness: **match the order of the tones, not the photo's L\***. Judge colour in the app only, and change only the base that misses.

| Surface | In the photo | Worked out for the app, in sun | Pass in the app, in sun |
|---|---|---|---|
| Tent fabric | `#E3E4DC`, L* 90, C* 4; turned away `#D6D7CF`, L* 86 | `#B4B3AD`, L* 73, C* 3 | L* 66 to 80, C* under 6; in shade 12 to 35 darker, neutral to slightly blue |
| Caps, spires | `#EDECDB`, L* 93, C* 9 | `#B3B1A7`, L* 72, C* 5 | Within 4 L* of the fabric, C* 3 to 8, creamier than it |
| Shed and flat roofs | `#CCCDCD`, L* 82, C* 0 | `#A2A3A1`, L* 67, C* 1 | 4 to 12 L* darker than the fabric in the same light, never over 80 |
| Plant boxes, gables | `#DED6C4`, L* 86, C* 10 | `#A09B92`, L* 64, C* 5.5 | L* 56 to 72, C* 3 to 8 |
| Tan masonry | `#C7B497`, L* 74, C* 17 | `#988C7A`, L* 59, C* 11.5 | L* 50 to 66, C* 8 to 15 |
| Entrance boxes | `#7D7F7B`, L* 53 | about `#7D7F7B`, L* 53 | L* 45 to 60 |
| Columns | `#C1B9AC`, L* 76, C* 8 | `#9A9489`, L* 61, C* 6 | L* 53 to 69 |
| Road deck | `#716B66`, L* 46 | `#6B6764`, L* 44, C* 3 | L* 38 to 54 |
| Clear glass, south and west | `#3F4D51`, L* 32; `#536362`, L* 41, with sky in it | sky decides | L* 15 to 45, b* under 0 |
| Black bands | `#14191C`, L* 8 | sky decides | Darker than the clear glass beside them |
| Rings of the tall caps | `#909C99` from afar, L* 63; `#5E6B68` close, L* 44 | sky decides | At least 15 L* darker than the cap above them at 1 km |

- **The tan is a sourced accent,** C* 12 in the file: the photos of 15 November 2019 and 3 September 2025 show it. No other material goes over C* 8.
- **White stays white.** The Great Hall photos of 2026 show the fabric yellowish from below. That is the light inside; outside it measures C* 4.
- The dossier's hex values are how the parts look, not bases.

## Geometry, texture, left out

- **Geometry:** everything with a size above.
- **Texture:** seams and bands of the fabric, glass bars, ring panes, panel joints (3.0 by 1.5 m, S), roof seams, small squares in the masonry.
- **Left out:** tie cables, lamps, stairs, railings on roofs, cars, signs, hoarding, planting, the plaza's two service boxes and vents, the station below, everything inside.
- **Seams by day** are barely there: thin seams 0.97 and the broad double bands 0.94 times the fabric's colour, soft. No weave and no stains. Two faint streaks a cap, 2 L*, are allowed.
- **Fabric pattern** (D, June 2016 photo): from each cap one line down the ridge to the point; a double band 0.5 m wide each side of it, running out to the valley anchors; thin seams fanning from the cap about 1.5 m apart at the edge; three thin level lines across the panel between the bands.

**Images, six:**

| Image | Size | Holds |
|---|---|---|
| Fabric, base and glow | 2048 by 1024 each | Half a bay: 9.144 m along, and from the hall's middle to the edge across. Mirrored for the other half. Run the texture by share of the distance to the edge, so one drawing fits typical, tall and end bays |
| Trim sheet, base, normal and glow | 1024 square each | Everything else, the kerb canopies' glow included |
| Wall panel tile, base only | 512 square | Wraps both ways |

- The fabric sheet has about 45 pixels a metre across the hall, under the guide's 64. That is allowed here: it holds only soft lines, and a second sheet would cost more than it shows.
- On the trim sheet, fill the gutters with the colour of the strips beside them, half to each.

## Curves

The guide's limit is 0.06 m between a segment and its true curve. On the tents that asks for steps of about 0.8 m in u from the cap's foot out to u 30, 2 m elsewhere, and 8 steps from ridge to valley, closer together near the ridge. Caps need 24 segments round, kerb peaks 10 steps across and 8 to a half bay, the vault 24.

## Triangles

Aim for 75,000; the limit is 150,000. **The file size binds first:** the GLB stays under 5 MB, and KSFO's terminal took 3.1 MB for 44,600 triangles, so share the corners of all smooth faces.

| Part | About |
|---|---|
| Tents and end canopies | 30,000 |
| Caps, rings, spires, posts | 12,000 |
| Kerb canopies with columns and struts | 20,000 |
| Side buildings, walls | 7,000 |
| North wing | 3,000 |
| Decks, vault, tips | 3,000 |

If the size runs over, halve the struts of the kerb canopies first, then the steps of the fabric between u 0 and 16. The outline of the peaks is not touched.

## Stages

Three runs. Each ends with a GLB that passes `measure.standard`, its stills looked at, and a commit-ready script.

| Stage | Builds | Done when |
|---|---|---|
| 1. Masses | Roof with caps, rings and spires, end canopies, kerb canopies, all blocks, flat colours, the manifest entry | Size checks pass; stills 1 and 2 blend over their photos within 1 m |
| 2. Surfaces | Texture sheets, glass, columns, struts, tips, vault, `recess` and `decks` | All checks but night pass |
| 3. Night and choices | Glow images, all three roof options, the owner's stills, notes in `docs/modelling/kden.md` | Everything passes and the GLB is installed |

## Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image. The roof is choice 1.

| Part | Light |
|---|---|
| Rings of the tall caps | 0.35 of the roof's own tone: amber (0.35, 0.245, 0.14), `#A08869`; neutral `#A09482`; bars 0. The brightest thing on the roof |
| Clerestory strip under the edge | 0.30 of the same tone, `#957E61` or `#958979`; frames 0 |
| South end wall | 0.50 warm, `#BCA07C`, falling to 0.65 of that at the foot; frames 0. North wall the same |
| Side buildings, south and north glass | 0.55 warm, `#C4A781`, on the clear bands, 85 percent lit in runs of whole bays; black bands 0 (2019 photo) |
| Kerb front | 0.45 neutral, 85 percent lit |
| Kerb canopies, underside | (0.066, 0.150, 0.135), `#486C67`, brightest at the columns and falling to a third half way between; on the screen about `#2E5E58`. An accent from the June 2016 photo |
| Kerb canopies, top | 0.25 of the underside's light within 2 m of the peak, else 0. From above they are dark |
| North wing and bridge | 0.40 cool, `#9BA0AA`, 60 percent lit in runs (S: no night photo shows it) |
| Vault, if built | 0.15 neutral, `#6C6357` |
| Caps, spires, side roofs, panels, masonry, decks | 0 |

No obstruction lights, so no `obstruction_light` material and no `flashingLight`.

## Stills

File names are local copies in `.tmp/dossier/ph/` of the worktree `X:/dev/towercab-3d.wt/tc3d-468`; that folder is swept after a week, so a missing file is fetched again from its link in the dossier's references. **Solved** cameras are given in Blender axes (X = v, Y = -u), for `views.photo`: eye in metres, yaw anticlockwise from +X.

**Two photos are crops, so their lens centre lies outside the picture.** They need `shift`, which `views.camera` takes and `views.still` does not yet pass on: add that key to `still`, default (0, 0). The numbers are parts of the picture's width, right and up positive.

| View | Camera | Compare with |
|---|---|---|
| 1. **Whole, from the south-east, today** | Solved: eye -884.1, -1173.9, 0.2; yaw 54.55, pitch 3.15, roll 0.09; focal 3775 px on 1024 by 421. Error about 1.5 px, 0.6 m | 11 October 2026, `p26_o.jpg`. Outline, all 17 pairs, rings, kerb peaks, hotel |
| 2. **Whole west side, from the air** | Solved: eye -389.8, 1156.2, 118.3; yaw -78.14, pitch 1.26, roll 0.88; focal 11202 px on 4413 by 1949; shift -0.2109, -0.2605. Error 2 px, 0.25 m | 3 September 2025, `aer25_o.jpg`. Everything on the west side, colours |
| 3. South end, from the hotel | Solved: eye -192.75, -70.1, 34.6; yaw 19.26, pitch -19.84, roll -1.15; focal 3436 px on 4032 by 3024. Error 0.3 to 0.5 m; the lens bends the corners by up to 80 px, so judge the middle | 29 September 2019, `dusk1_o.jpg`. Caps, seams, posts, sheds, south glass, which bands glow |
| 4. South canopy and vault | Solved roughly: eye -192, -70.9, 34.2; yaw 45.1, pitch 1.5, roll 0.6; focal 3442 px on 4032 by 3024. Error up to 20 px, 0.5 m | 29 September 2019, `dusk5_o.jpg`. End canopy, its arch and tips, vault. **Owner's stills, choice 4** |
| 5. One long side, night | Solved: eye 59.7, 294.8, 4.6; yaw -91.79, pitch -0.52, roll -0.12; focal 12111 px on 5722 by 2394; shift 0.0397, 0.3209. Error 4 px, 12 at one spire, 0.3 m. Taken as the west side; the two sides look alike | 9 June 2016, `pre16_o.jpg`. Glow, seams, triangles, rings, kerb light. **Owner's stills, choice 1** |
| 6. From the south | Eye -900, 0, 20; target 0, 0, 20; 20 degrees wide | No photo: hotel against tents. **Owner's stills, choice 2** |
| 7. From the tower's cab, day and night | Eye 1453, 0.3, 85.0; target 0, 0, 25; 60 and 15 degrees wide | "What a controller would notice" in the dossier. With flattening off the eye is about 0.2 m from there |
| 8. West side, low | Eye 40, 330, 5; target 0, 80, 5; 60 degrees wide, a plain ground at -7.6 m | The lower half of `aer25_o.jpg`. **Owner's stills, choice 3** |
| 9. North end | Eye 420, 150, 40; target 190, 0, 10; 40 degrees wide | `br19_o.jpg`, 15 November 2019, for the glass and masonry of the neighbours only |
| 10. Plan | Straight down, 460 m wide, centred on X 46, Y 0, north at the top | 8 November 2025, `a_term.png`, `a_termN.png` and `a_termS.png` in `.tmp/dossier/` |
| 11. Across the field | 3 km on bearings 90 and 0, 10 m high, 15 degrees wide, as silhouettes | Outline only: the rhythm of the peaks must count out |

`views.ground` lies at zero: for this model move it to -7.6 m, or it hides the foot.

**In the app** take view 7, 300 m and 1 km on bearing 270, 40 m on bearing 200, 1 km zoomed to 15 degrees, and straight down, each in the morning, with the sun under 10 degrees and at night, with OSM buildings in frame. Take the straight-down still once more with the model off.

### What the controller must not see from the tower's cab

The eye is 1,453 m away, level with nothing here: the tallest spire tip is about 37 m below it. In view 7 there must be:

- no dark gap or sky between caps and fabric, and no hole where the wing meets the canopy;
- no flicker between roof layers when the camera moves 1 m;
- no OSM outline of the terminal showing through, and no bare strip at the link, v 253;
- no roof brighter than L* 80, and no single roof that finds the eye before the row of peaks does;
- by night, no lit window brighter than those of the OSM concourses in front, and no visible glow from the kerb canopies' tops.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 150000 as the triangle limit. Sizes in u and v. "Near" is within 0.10 m or 1 percent, whichever is larger; M, F, D and S parts within 0.25 m.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | At most 150,000; 5 MB; 6; 2048 px, two of that size; 11 |
| Double-sided, not opaque, open edges, inward shapes | 0 of each |
| Bounding box, v | Near -169.7 to 253.0; with the vault from -228.8 |
| Bounding box, u | Near -89.3 to 89.3; with `decks` -113 to 113 |
| Bounding box, height | -16.5 (to -16.6) to 48.4 |
| Spires | 34: 22 at 42.3 m, 8 at 48.4, 4 at 34.9, at v = 18.288 n |
| Rays down at u 0, n = 0, 1, 2, 5, 7, 8 | 29.5, 30.85, 35.1, 29.5, 29.0, 23.8 m |
| Rays down on the ridge n = 5 at u 8, 16, 28, 34, 40 | 30.5, 33.75, 30.8, 24.3, 20.0 m |
| Rays down on the ridge n = 2 at u 8, 16, 30, 36, 44 | 36.25, 39.3, 34.0, 27.85, 21.9 m |
| Rays down in the valleys at u 0 and 30 | Typical 27.2, 20.8; tall and typical 31.2, 21.9; two tall 32.6, 22.6; end 24.75, 18.6 m |
| Rays down half way, 4.6 m from n = 5, at u 8, 26, 34 | 28.7, 27.7, 21.5 m |
| Edge at n = 5 and n = 2; at the valley between typical pairs | u 42.0 and 49.0; 34.4 |
| Mirror: the same rays at -u and at -n | Within 0.02 m |
| End canopies, north and south: arch; tips | v 150.2 at 21.5 m; u 22.9, v 160.5 at 14.3 m |
| Typical cap at 38 m and 35.6 m | Near 4.6 and 6.7 m across |
| Rays inward from u 60 at 40.7 m, 0.8 m along from n = 2 and from n = 5 (clear of the spires) | `coated_glass`; no hit on that row |
| Tall points to shed wall | At least 0.5 m apart |
| Kerb peaks | 27 a side; 23 at 21.9 m, 4 at 24.3; fabric at v 45.7, u 79.5: 18.5 m (0.4 m) |
| Kerb slab; flat roof; shed ridge; plant boxes | 10.6; 15.7; 20.4; 19.25 m |
| Wings; spine; cross block; bridge; low deck | 11.05; 15.9 with its edge at 17.7; 22.15; 22.1; 4.95 m |
| Ray down at u -13, v 229 and at u -26, v 229 | 11.05; 4.95 m |
| Ray down at u 50, v 250 | 5.05 m |
| Vault crown at v -165 and -200; gap to the canopy at v -150 | 17.05 m; 4 m or more |
| Lowest point of every outside wall and column | -16.5 m |
| Glow image: seams against the fabric beside them | 0.25, within 0.05 |
| Materials with C* over 8 | `tan_masonry` alone |
| Manifest after both KDEN scripts install, in either order | Entries kept; rotations 90 and 0.53; `cameraPosition` kept |

**In the app's stills** (medians over one surface), beside the colour table above:

| Surface | Pass |
|---|---|
| Any roof, any sun | L* 80 at most |
| Tent fabric by day | No seam more than 3 L* darker than its panel from 300 m; no pattern at 1 km |
| Tent outline at 100 m | No corners along ridges, scallops or caps |
| Night, `amber`: foot; under the caps | L* 32 to 46 with C* 15 to 26; L* 15 to 28 |
| Night, `neutral`: foot; under the caps | L* 35 to 48 with C* under 14; L* 15 to 28 |
| Night: seams | At least 10 L* darker than the fabric beside them at 300 m |
| Night: rings | The brightest part of the roof, L* 46 to 62 |
| Night: kerb underside | L* 25 to 42, C* 10 to 22, between green and blue |
| Night: side roofs, panels | L* 6 to 17, C* under 3 |
| Noon with the lights authored | Nothing glows |

## UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| Night colour of the roof today | Choice 1, amber |
| Kerb canopies' night colour today | As in June 2016 |
| North glass wall, east side of the north wing | As the south wall; mirror of the west side |
| Line of the clerestory and of both end walls | u 33.5, v +-136, good to 0.5 m |
| Whether the app draws roads, bridges or the vault | Assumed not; looked at in the first app run |
| The app's ground here | 1632.3 m, worked out; measured in the first app run |
| Anything changed outside after 11 October 2026 | As in that photo |
