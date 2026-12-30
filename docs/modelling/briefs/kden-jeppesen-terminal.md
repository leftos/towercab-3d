# Brief: KDEN Jeppesen Terminal

Issue TC3D-468 (Model KDEN scenery). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["Jeppesen Terminal" chapter of the KDEN dossier](../dossiers/kden.md#jeppesen-terminal). Read [the modelling guide](../README.md) and the [KSFO lessons](../ksfo.md) first, and build it after [the tower](kden-tower.md), whose helpers it can share. Where a number here differs from the dossier, this brief says why, and this brief wins.

- **Build:** `scripts/scenery/kden/jeppesen_terminal.py`, giving `scenery/KDEN/jeppesen-terminal.glb`. No `role`.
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
| Tie cables | Left out, but for one tie at each of the four end corners, 0.10 m thick, with the concrete pier it runs to ("Ties at the end corners"). Without it the drum there floats. The struts and rods at the two southern tips are built |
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

Use the dossier's tables, with the changes below: ["Ridge line", "Valley lines", "The surface between ridge and valley" and "Side edge of the fabric"](../dossiers/kden.md#the-tent-roof) (all L, good to 0.1 m in height). Put them in the script as named constants. How they fit together:

- **Ridge and valley rule.** At each u the roof runs from the ridge height, at the mast line, to the valley height, 9.144 m along. The "surface between" tables give only the shape in between: take from them the share of the drop at each distance, and apply it to the ridge and valley heights of the bay in hand.
- **Which table:** the "Tall" shape between two tall pairs, the "Typical" shape between two typical ones. Between a tall and a typical pair each half has a table of its own, below. From the end pair to the next, the end table in the script (`SURFACE["end"]`, L).
- **Smooth curves** through all points, both ways, with smooth normals. Only the edge, the caps and the valley cable are hard edges.
- **Middle of the hall, u 0:** 29.5 m at n = 0, +-5 and +-6; 30.85 at +-1 and +-4; 35.1 at +-2 and +-3; 29.0 at +-7; 23.8 at +-8. Blend n = +-7 into the typical ridge line by u 16.
- **Ridge of the pairs beside a tall one,** n = +-1 and +-4 (L): u 0 30.85, 4 31.15, 8 31.7, 12 32.7, 16 34.35, 18 35.45; the typical line from the cap outward.
- **Side edge:** the dossier's two rows of scallops, but **a typical point ends blunt at u 40.2, 19.9 m,** 1.2 m wide along the building (L, and the 2019 photo). The dossier's u 42.0 is the far side of the drum beyond it. From 1.5 m along, its row holds.
- **Edge between the end pair and the next:** the typical row in plan, its height from 14.55 m at the corner (u 40.2, v +-146.3, as blunt) to 17.25 m at the valley (S).
- **Two sides that differ:** the bays between a tall and a typical pair have a tall scallop on one half and a typical one on the other. They meet at the valley, u 34.45.
- **Thickness 0.12 m,** a closed shape. The underside is needed only outside the glass: from the edge back to u 33.5 along the sides, and under both end canopies. Roof, clerestory, end walls and flat roof together then close one body, with nothing inside.
- **Edge:** a rounded white border 0.12 m high.
- **Clearance:** the points of the tall pairs reach u 49.0 at 19.4 m, 0.6 m from the wall of the shed roof beside them, which is higher. The fabric must not touch it.
- **Valley cable:** a soft fold in the fabric 0.4 m wide, in the texture.

**Between a tall and a typical pair** (L, both ends and both sides together). Distance is from the mast line of the pair named; the last column is the valley line both halves share. The script's `NEAR_CAP` heights were read on the other sides: leave them out here.

| Tall, towards a typical pair, u | 0 m | 1.5 | 3.0 | 4.6 | 6.1 | 7.6 | 9.14 |
|---|---|---|---|---|---|---|---|
| 0 | 35.1 | 34.5 | 33.85 | 33.15 | 32.55 | 31.9 | 31.2 |
| 8 | 36.25 | 35.35 | 34.5 | 33.65 | 32.7 | 31.85 | 30.95 |
| 12 | 37.4 | 36.35 | 35.3 | 34.15 | 33.0 | 31.85 | 30.7 |
| 16 | 39.3 | 38.2 | 36.65 | 35.0 | 33.45 | 31.9 | 30.0 |
| 20 | cap | cap | 38.45 | 35.55 | 33.1 | 30.8 | 28.4 |
| 22.9 | cap | cap | 38.0 | 34.2 | 31.55 | 29.25 | 26.8 |
| 26 | cap | 38.4 | 34.75 | 31.95 | 29.45 | 27.05 | 24.8 |
| 28 | 36.4 | 35.0 | 32.8 | 30.2 | 27.65 | 25.5 | 23.4 |
| 30 | 34.0 | 32.45 | 30.6 | 28.3 | 26.0 | 24.0 | 21.9 |
| 32 | 31.7 | 30.3 | 28.35 | 26.35 | 24.3 | 22.2 | 20.35 |
| 34 | 29.7 | 28.3 | 26.45 | 24.4 | 22.55 | 20.5 | 19.5 |
| 38 | 26.0 | 24.75 | 23.1 | 21.2 | open | open | open |

| Typical, towards a tall pair, u | 0 m | 1.5 | 3.0 | 4.6 | 6.1 | 7.6 | 9.14 |
|---|---|---|---|---|---|---|---|
| 0 | 30.85 | 31.0 | 30.95 | 30.85 | 30.8 | 30.75 | 31.2 |
| 8 | 31.7 | 31.7 | 31.4 | 31.1 | 30.8 | 30.5 | 30.95 |
| 12 | 32.7 | 32.45 | 31.95 | 31.4 | 30.8 | 30.25 | 30.7 |
| 16 | 34.35 | 33.7 | 32.8 | 31.85 | 30.9 | 29.9 | 30.0 |
| 20 | cap | cap | 34.0 | 32.05 | 30.25 | 28.6 | 28.4 |
| 22.9 | cap | cap | 33.2 | 30.8 | 28.9 | 27.2 | 26.8 |
| 26 | 33.8 | 32.6 | 30.75 | 28.75 | 27.15 | 25.4 | 24.8 |
| 28 | 30.85 | 30.1 | 29.05 | 27.25 | 25.6 | 24.1 | 23.4 |
| 30 | 28.4 | 27.65 | 26.7 | 25.6 | 24.1 | 22.7 | 21.9 |
| 32 | 26.25 | 25.5 | 24.6 | 23.45 | 22.45 | 21.25 | 20.35 |
| 34 | 24.4 | 23.7 | 22.75 | 21.65 | 20.55 | 19.55 | 19.5 |

**End canopies,** north and south alike: the dossier's table by distance outward from v 146.3, with the outline through (u 0, v 150.2, 21.5 m), (22.9, 159.4, 14.45) and (40.2, 146.3, 14.55), a smooth inward curve between them. The dossier's tip at v 160.5 is the far side of the drum there.

**Drums** (L, and the 2019 photo). They stand beyond the fabric's points, not under them: round, 1.3 m across at the flat top, 1.1 at the foot, 1.15 m high, 12 sides, `cap_paint`. A dark fitting, one bar 0.12 m thick in `dark_gap`, joins each to the blunt end of the fabric.

| Place | Middle of the drum | Top | Carried by |
|---|---|---|---|
| The 22 typical points | u 41.05, on the mast line | 19.95 m | A white post 0.25 m thick down to the flat roof |
| The 4 side corners of the end pairs | u 41.1, v +-146.3 | 14.5 m | One tie to a pier, below |
| The 4 tips of the end canopies | u +-22.9, v +-160.25 | 14.45 m | See "Southern tips" |
| The 8 tall points | No drum | | The fitting alone: a bar at 19.3 m from the fabric's point to the shed wall, u 48.9 to 49.65 |

**Ties at the end corners** (L, read again for this brief at all four corners, and the photo of 29 September 2019). The real drum hangs between the fabric and one straight tie, which runs outward along v +-146.3 to a concrete pier. The two ends of the building differ: the dossier's "u 67 at 8.7 m" is the northern pier only.

| Part, both sides alike | South, v -146.3 | North, v 146.3 |
|---|---|---|
| Tie, start inside the drum | u 41.5, 13.77 m | u 41.5, 13.81 m |
| Tie, end inside the pier | u 76.5, 8.13 m | u 66.0, 8.69 m |
| Pier | A box, u 75.5 to 79.3, v -147.6 to -145.0, top 8.4 m | A fin 1.0 m thick, v 145.8 to 146.8. Its side view (u, height): (60.5, -1.9), (64.8, 8.9), (68.0, 8.9), and straight down from both ends |

- **Tie:** a straight round bar 0.10 m thick, 6 sides, `cap_paint` with the columns' vertex colour `#CFC8BC`. It does not sag: the lidar lies within 0.05 m of a straight line. At 0.10 m, like the rods of the southern tips, it is about 3 pixels wide from the hotel and too thin to see from the tower.
- **Piers:** `road_deck`, plain, down to -16.5 m, in every option of choice 3. With `recess` the southern one stands 16 m out of the app's ground, as the blocks under the southern struts do.
- **Fitting at these four corners only:** `cap_paint` in place of `dark_gap`, 0.5 m wide along the building and 0.35 m deep, with the ends and the top of the bar it replaces. The dark bar does not show against the dark glass behind it, and the gap is half of why the drum floats.
- **Left out:** the thin upright cable from the drum to the plaza, the steel head on the southern pier and the low footing round the northern one.
- **Cost:** 80 triangles for the four ties and under 250 for the piers, about 10 KB (worked out).

**Under the valleys** there is no drum. A pale post 0.3 m square, `cap_paint`, stands against the outside of the clerestory, u 33.45 to 33.8, from the flat roof up into the fabric's thickness. There are **28**: one a side at each of the 14 valleys between n = -7 and n = 7, the last at v +-118.9. The valleys beside the end pairs, v +-137.2, lie outside the end walls and have none.

### Caps and spires

Measured again for this brief from the lidar and from the June 2016 photo, where one metre is 45 pixels; the end caps from the photos of 29 September 2019, at 35 to 60 pixels.

| Part | Typical, 22 peaks | Tall, 8 peaks | End, 4 peaks |
|---|---|---|---|
| Top | 39.05 m on the inner side to 38.4 on the outer; u 20.3 to 24.4; 2.6 m along | 45.05 to 44.1 m; the same u; 2.3 m along | 33.3 m, 1.5 m across, flat |
| Foot of the white hood | 35.8 m inside to 35.5 outside; u 18.8 to 25.6; 4.2 m along | 41.85 m; u 18.4 to 26.05; 3.65 m along | 32.35 m, 2.2 m across |
| Glazed ring under it | none | down to 39.6 m; u 16.8 to 26.85; 4.8 m along | none |
| Spire tip | 42.3 m | 48.4 m | 34.9 m |

- **Shape:** a tapered hood with rounded ends, its sides slightly hollow. Its foot stands 0.08 m proud of the fabric all round, with a dark line 0.05 m high under it, and no gap.
- **End cap:** a small round tapered hood 0.95 m high with a flat top, not a dome; its sides swell by 0.04 m at most. No opening. The fabric below it is a narrow neck, about 2.4 m across at 31.0 m, and flares from there.
- **Opening:** a flat dark patch, 1.2 by 1.4 m, in the inner half of the top, beside the spire (size S).
- **Ring:** glass in upright panes 0.45 m wide with pale bars, in the texture; flush with the fabric below.
- **Spire:** a cone of at least 10 sides, 0.45 m thick at its foot, on the middle of the cap at u 22.4 (D: with that place four photos fit). Its tip is 0.06 m, never a point.
- **End spire:** a cone 0.28 m thick at its foot and 0.10 m at 34.1 m, then a rod 0.08 m thick to the tip at 34.9 m. In the photo from the air the rod is too thin to show, and the cone looks like a short stub.

### Glass under the roof

- **Clerestory** along both sides at u 33.5: from the flat roof at 15.7 m up to the fabric's underside, so it rises to a point at each mast pair, about 24.5 m at a typical and 30 m at a tall one. Pale frames in the texture: uprights every 2.29 m (S), rails every 2.0 m from the foot (S).
- **South wall** at v -136, u -34 to 34, from 5.5 m to the fabric (24.7 m in the middle, 17.25 at the ends). Heavy uprights 0.30 m wide and 0.15 m proud every 6.1 m (spacing from the 2017 photo, width S), one of them at u 0: 11 on each end wall, built as shapes in `cap_paint`. A lighter one between them and rails every 2.0 m from the foot in the texture, so that this wall and the clerestory share one strip. A door block 14 m wide, 3.5 m high and 2 m deep in the middle, grey, with dark glass.
- **North wall** at v 136, the same, from the wing roof at 11.05 m. No photo of it exists.
- The cable-braced tubes behind the south glass are inside: left out.

### Side buildings, east and west

Build the dossier's table ["Side buildings"](../dossiers/kden.md#side-buildings-east-and-west) as it stands (L). What it leaves open:

- **Flat roof** 15.7 m from u 33.5 to 50, matt white, with a parapet up to 16.4 m at its open ends. **Plant decks** at 17.4 m: two a side, 8 by 6 m, at v -124 and 124, u 38 to 46, grey (S).
- **Shed roofs:** flat faces, an upright wall 4.7 m high along u 49.6 facing the tents, triangular gables. Plain, on the plain roof's spot of the trim sheet: a strip with seams turned dark from afar.
- **Openings to the lower road:** closed pits u 70 to 77 with dark walls and a dark floor at 9.6 m (S). Real ones go down to -4.7 m, but at 4.0 m, as first built, the pits would run into the upper dark band of choice 3, which reaches in to u 75.
- **South glass walls** and **corner blocks:** the dossier's bands, flush, with bars in the texture and the parapet as geometry. The same at the north end, v 138.5 (S). The round stair at the south-east corner is left out.
- **Kerb front,** 10.6 to 15.7 m at u 77.5: dark glass, bars every 3.0 m (S). In front of it grey entrance boxes u 78 to 82, 3.2 m high, 14 m long, at v -92, 0 and 92 (length S). At v +-40 to 52 a glass front with white frames up to 17.5 m at u 78. Both are dark at night.
- **Below the kerb,** from 10.6 m down: choice 3.

### Kerb canopies

One a side, 27 peaks, by the dossier's table (L): 23 at 21.9 m and four at 24.3 m.

- A closed fabric shape 0.10 m thick with smooth normals, scalloped along the outer edge between u 88.1 and 87.5, out to 89.3 at the tall ones.
- **Peaks** end in a cone 0.5 m high and a rod 0.08 m thick and 0.8 m tall (S).
- **Columns** at u 79.5 under each peak, round, 0.9 m, 10 sides, from the kerb up to 16.0 m.
- **Struts,** three a column, 0.15 m thick, 6 sides, `cap_paint`, all in the plane of the peak, each starting 0.2 m inside the column's head: one **outward** to u 87.6 (88.8 at the tall peaks), one **inward** to u 76.3 (75.9 at the tall ones), both ending in the middle of the fabric's thickness there, and one **upright** to 21.0 m (23.4 at the tall ones), inside the foot of the cone.
- **Source of the struts:** the photo of June 2016 shows the outward one; the other two are S. The thin ties to the valleys of the scallops are left out.
- **Kerb slab, in every option:** u 77 to 90, v -139 to 139, top 10.6 m, 0.8 m thick, a tan edge. The columns stand on it, so none hangs in the air. With `decks` the road deck takes its place: never both, or two tops lie in one plane.

### North wing

The part nearest the tower, and the face the controllers see. Build the dossier's table ["North wing"](../dossiers/kden.md#north-wing) (L), with these changes:

| Part | Build |
|---|---|
| Both wings | Begin at v 136 under the canopy, not at v 157, where the lidar first sees them |
| West wing | u -33.3 to -7.7 to v 220.8; from there only u -18 to -7.7, on to v 237, at the same 11.05 m (D) |
| Low deck in that corner | u -33.3 to -18, v 220.8 to 253, 4.95 m |
| Bridge | u -10 to 10, v 248 to 253.0, 22.1 m, walls down to 11 m, its north end wing glass like its sides, for no OSM building covers it |
| North-east deck | u 33.3 to 69, v 245 to 253, top 5.05 m; on it a grey box 7.4 m high, u 58 to 67, v 239 to 248 (D). It fills the last corner of the hidden outline |

- **Walls:** spine and cross block glass with white frames; wings glass from 11.0 to 6.0 m, a white edge up to 11.3 m, tan masonry below. Bars every 2.4 m, rails every 1.6 m, in the texture.
- **Cross block's roof:** 22.15 m, with a sunk well on each side, u +-12.0 to +-17.5, v 244.4 to 247.6, floor 19.9 m (L; the real western one runs further south).
- **Masonry:** plain. The row of small dark squares is dropped: it was borrowed from the office building beside it, and from the tower a square is under one pixel.
- **Roof gear** on the spine: eight grey boxes 2.5 by 2.5 by 1.5 m, in pairs at u +-5.5, v 162, 186, 210 and 232 (D, aerial of 8 November 2025; heights S).

### Southern tips

- **End masts:** a round pale column 1.0 m thick, 12 sides (S), at u +-22.9, v -146.3, from the ground to 30.0 m, where it ends unseen in the neck of the fabric. The only place where a mast shows outside. At the north end the same, from the wing roof.
- **Struts:** at each southern tip the drum of the canopy's tip, on two white tubes 0.4 m thick, 10 sides, running from inside the drum's foot, 13.45 m, inward under the canopy, down to u +-20.1, v -157.2 and u +-29.0, v -157.0, at 5.5 m (L, both sides alike, and both photos; thickness S).
- **Tie rods:** two at each southern tip, 0.10 m thick, 6 sides, in the colour of the corner ties, from the drum at 13.9 m outward to two separate anchors, u +-20.5, v -170.4 and u +-28.9, v -170.5, at 5.5 m (L, both sides alike, and both photos; thicknesses S).
- **Blocks:** 2 by 2 m of concrete, top 5.9 m, straight down as the skirt: one under each strut's foot and one under each rod's.
- **Northern tips:** a post 0.25 m thick from the wing roof to the drum.

### Foot

- **Every outside wall and column runs down to -16.5 m.** The real ground at the walls lies between -14.4 and 0 m; the ground the app draws lies near -7.6 m all round. The drop is far more than the guide's usual 5 m because of that.
- Contact darkening, as the guide's section 8 has it, belongs at -7.6 m here, not at zero.

## The four choices in full

### 1. The roof at night

The best proof is ten years old: a photo of a whole long side on [9 June 2016](https://commons.wikimedia.org/wiki/File:Pre-Sunrise_at_Denver_International_Airport_%282016%29.jpg). The hall has been rebuilt inside since, and its lamps may be white now. The guide's rule for fabric lit from inside is 0.05 to 0.20, brightest where footage shows it.

| Part | In the photo | `amber`, linear and glow hex | `neutral`, linear and glow hex |
|---|---|---|---|
| Fabric at the foot | `#845A37` | (0.185, 0.130, 0.074), `#77654D` | (0.185, 0.155, 0.118), `#776E60` |
| Fabric under the caps | `#4B321B` | (0.05, 0.035, 0.020), `#3F3527` | (0.05, 0.042, 0.032), `#3F3A32` |
| Pale triangle over each clerestory | `#5E4E39` | (0.152, 0.116, 0.081), `#6D6050` | (0.160, 0.134, 0.102), `#736757` |
| Seams, bands, ridge and valley cables | dark | 0.25 of the fabric beside them | the same |

- In the app a foot of 0.20 measured L* 48, C* 16, and 0.08 under the caps 33 to 37, both over their limits: hence 0.185 and 0.05.
- **Triangle:** its tip on the ridge line at u 33.5, its base along the edge from valley to valley, with a dark border 0.4 m wide and faint slanting shadows of the frames. No triangle on the end canopies, which are dark but for a glow of 0.3 of the fabric's near the glass.
- **Why amber:** it is the only colour anyone has photographed, and the airport is known by it.
- **What can go wrong with amber:** the app's tone curve strengthens dark warm light, so the upper half may read as brown paint, and today's lamps may be white. With `neutral`: a grey-beige roof that no photo shows. With `plain`: large lampshades with no scale.
- **Stills for the owner:** views 5 and 7 at night, one of each option, side by side. Only the glow image changes, so this is the cheapest of the four.

### 2. The hotel

way/348668321 stands 26 m south of the tents. Its real roof is a deep saddle; OSM draws a flat box. From the tower it stands behind the tents and as high as the tall peaks. From the south it hides them.

- **Until the owner answers, build nothing.** For the stills, draw it with `views.fixture` in both forms, never exported.
- **Its sizes** (L, measured for this brief): v -209.0 to -187.8. Roof by distance from the middle, both ways alike: u 0 31.3 m, 10 32.7, 20 37.2, 30 42.2, 40 42.9, 50 42.6, 60 42.2, 70 41.7, 80 41.2, 96.5 40.5.
- **End walls lean outward:** u +-83.4 at 14 m, +-87 at 22 m, +-96.5 at the roof. **Podium** to 10.4 m, u +-99.7, on columns. Colours in the photo of 3 September 2025: end glass `#1E3338`, long sides `#5A6162`, roof `#C3C8CC`.
- **If chosen,** it becomes a third model, `westin-hotel.glb`, with its own short brief and its own budget (aim 8,000 triangles) and `replaces: ["way/348668321"]`. No hotel name or logo on it. Its window grid and the podium still have to be measured.
- **What can go wrong:** with the box, the best-known view of the airport shows the wrong building in front of the right one. With the model, one more building to build, review and keep.
- **Stills for the owner:** view 6, and the cab view zoomed to 15 degrees, each with the box and with the saddle, both as plain grey fixtures.

### 3. The raised ground

The real terminal stands among elevated roads: Level 6 at 10.6 m, Level 5 and the south plaza at 4.4 to 5.9 m, Level 4 at -4.7 m. The app is not expected to draw any of them. Its own ground lies near -7.6 m, so without decks the walls stand bare for 18 m on both long sides, and the south glass wall for 13 m.

| Option | Build |
|---|---|
| `recess`, the fallback | Tan wall at u 77 from the kerb slab down. Two dark bands sunk 2 m: 5.0 to 9.4 m and -4.2 to 3.4 m, v -131 to 131, with a pier 1.5 m wide every 9.144 m under the canopy's columns, its face 3 cm behind the wall's. The south side below 5.5 m plain tan |
| `decks`, recommended | The same wall, and in front of it **a road deck** a side: u 77 to 113, v -131 to 131, top 10.6 m, 1.2 m thick, with a tan parapet 1.1 m high along u 113, on round columns 1.2 m thick, 8 sides, `road_deck`, at u 95 and 111 every 18.288 m. **The plaza:** u -77 to 77, v -186.0 to -136, top 5.6 m, 1.2 m thick, closed down to the skirt on its sides (heights and widths L, columns S). **A dark floor** a side in `dark_gap`: u 77 to 90, v -131 to 131, top **-7.0 m**, so that no satellite picture shows at the foot of the wall. At -7.3 m, as first built, the app's ground came through its southern end |

- Decks are plain `road_deck` grey: no lane lines, cars, signs or lamps. No ramps: the real ones curve off to north and south.
- **The decks stop short** of the garage canopies (from u 117) and the hotel (v -186.4).
- **What can go wrong with `decks`:** four road ends cut off in the air, 18 m up, and a blank grey slab over the roads the satellite picture shows. With `recess`: a tall blind wall that no traveller would know, with canopies 25 m above the grass.
- From the tower's cab both long sides are seen edge-on and hardly differ. It matters to cameras flown to the terminal.
- **Before the stills,** look in the app at the west side with the model off, to see whether any road or bridge is drawn. If one is, report it: the choice may fall away.
- **Stills for the owner:** view 8, once with each option.

### 4. The glass vault

way/589135822 runs from under the south canopy, beneath the hotel, to v -228.8. OSM's shape has no height tag and may cut the canopy, so it is hidden either way.

- **The vault** (L, read again): a barrel along v, crown 17.05 m at u 0, about which the lidar is even. A smooth curve by distance from the crown, not a circle: 3 m 16.9, 6 16.35, 9 15.2, 12 13.7, 15 12.0, 17 10.5, 18 9.4, 18.5 8.9.
- **In plan** a leaf: half width 0 at v -148.5, 7.5 at -155, 10 at -160, 13.5 at -165, 16 at -175, 18.5 at -184 to -212, 13 at -222, 0 at -228.8. A soft curve that misses these by up to 0.5 m is right: it lies nearer to the lidar and has no waist. White edge 0.5 m wide and 0.4 m deep all round. Closed, 0.25 m thick.
- **It clears the canopy** by 4.5 m at the middle arch. Its feet at v -184 to -212 stand on two plain walls at u +-18.5, 0.5 m thick, `tan_masonry`; under the canopy it is held by nothing visible, so give it four white posts 0.4 m thick, 10 sides, at u +-9, v -162 and -176, up into the glass (S). Walls and posts run down to -16.5 m. The white edge is `cap_paint`.
- **Glass** `vault_glass`, with pale bars in the texture that run **along** the vault (v), every 3 m round its curve, one of them on the crown (D, the photo of 3 September 2025). None across it. At night 0.15 neutral.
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

- **Height 7.6** lifts the model's zero from the ground at the origin to 1640.0 m. The real ground there is 1632.4 m. With terrain flattening on, the default, the app's ground measures 1632.28 m at the origin and 1631.95 to 1632.70 m round the building.

- **With flattening off** the ground at the origin measures 1635.31 m, so the terminal stands 2.9 m too high there. The hotel takes the same place in the manifest, with its offset in its mesh, and so moves with it.
- `cameraPosition` belongs to the tower's script; this one leaves it alone.
- **Nothing is drawn** in the app for way/461365914 ("Bridge to A Gates") or way/589135822 (the vault), looked at with the models off.
- **Stay drawn:** way/81468355, the link that touches the model at v 252.6, way/81468339, the office building, way/318989106 and way/318989615, the garage canopies, the garages, and way/348668321, the hotel, unless choice 2 says otherwise.
- **The station roof replaces way/348668325,** which the terminal hides. The [corrections](kden-westin-hotel-corrections.md) give its shape.

## Materials

Twelve, all opaque, single-sided, metallic 0.

| Material | Used on | Base colour | Roughness | Reflection |
|---|---|---|---|---|
| `fabric` | Tents and end canopies | `#EEEDE6`; undersides 0.80 by vertex colour | 0.85 | 1 |
| `kerb_fabric` | Kerb canopies | `#EEEDE6` | 0.85 | 1 |
| `cap_paint` | Hoods, spires, cones, drums, struts, heads, white frames; columns by vertex colour `#CFC8BC` | `#EDEADF` | 0.85 throughout: a strip of its own for the tops of the hoods would need a seventh image | 1 |
| `flat_roof` | Shed roofs, flat roofs, wing roofs, box tops, parapet tops | `#D9DAD8` | 0.90 | 1 |
| `panel` | Plant boxes, gables, wall panels | `#D6D1C6` | 0.65 | 1 |
| `grey_panel` | Entrance boxes, plant, door block, roof gear | `#AEB0AC` | 0.60 | 1 |
| `tan_masonry` | Wing base, walls below the kerb, deck edges and parapets | `#CDBFAA` | 0.85 | 1 |
| `road_deck` | Low decks, plaza and road decks, kerb slab's top, concrete blocks | `#9A9692` | 0.90 | 1 |
| `clear_glass` | Clerestory, end walls, side walls, corner blocks, kerb front | `#14191C` at the foot to `#2A3338` at the head; black bands `#14191C`; bars `#C6C5BE` | 0.12 | 2 |
| `coated_glass` | North wing, bridge, rings of the tall caps | `#1E3034`; rings `#2A3338`; bars `#C6C5BE` | 0.15 | 5.5 |
| `vault_glass` | Vault | `#647174`, six times as bright as the other coated glass, in the hue of the real vault in the satellite picture; bars `#C6C5BE` | 0.15 | 3 |
| `dark_gap` | Pits, recess bands, cap openings, undersides | `#3A3C3E` | 0.90 | 1 |

### Each colour's target

Photo colours are medians over one surface, in CIE Lab, from the photo of 3 September 2025 in sun unless another is named. The app shows a sunlit wall at 0.57 to 0.58 of its linear base and the tents at 0.67 to 0.73 (measured), so no white in it reaches a photo's brightness: **match the order of the tones, not the photo's L\***. Judge colour in the app only, and change only the base that misses.

| Surface | In the photo | Worked out for the app, in sun | Pass in the app, in sun |
|---|---|---|---|
| Tent fabric | `#E3E4DC`, L* 90, C* 4; turned away `#D6D7CF`, L* 86 | `#B4B3AD`, L* 73, C* 3 | L* 66 to 84, C* under 6; in shade 12 to 35 darker, neutral to slightly blue |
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
- **Texture:** seams and bands of the fabric, glass bars, ring panes, panel joints (3.0 by 1.5 m, S).
- **Left out:** tie cables other than the four at the end corners, lamps, stairs, railings on roofs, cars, signs, hoarding, planting, the plaza's two service boxes and vents, the station below, everything inside.
- **Seams by day** are barely there: thin seams 0.97 and the broad double bands 0.94 times the fabric's colour, soft. No weave and no stains. Two faint streaks a cap, 2 L*, are allowed.
- **Fabric pattern** (D, June 2016 photo): from each cap one line down the ridge to the point; a double band 0.5 m wide each side of it, running out to the valley anchors; thin seams fanning from the cap about 1.5 m apart at the edge; three thin level lines across the panel between the bands.

**Images, five, three of them in stage 2b.** No normal map: it would cost about 0.14 MB with its tangents, and at the distance of the hotel the seams and bars read by colour alone.

| Image | Size in pixels | File, at most | Stage | Used by |
|---|---|---|---|---|
| Fabric, base | 1024 by 512 | 100 KB | 2b | `fabric` |
| Trim sheet, base | 1024 wide, 2048 high | 200 KB | 2b | `flat_roof`, `clear_glass`, `coated_glass`, `vault_glass` |
| Wall panel tile, base | 512 square | 20 KB | 2b | `panel` |
| Fabric, glow | 1024 by 512 | 200 KB | 3 | `fabric` |
| Trim sheet, glow | 1024 wide, 2048 high | 200 KB | 3 | `clear_glass`, `coated_glass`, `vault_glass`, `kerb_fabric` |

What each holds, with its scale and direction, is in "Stage 2b".

## Curves

The guide's limit is 0.06 m between a segment and its true curve. On the tents that asks for steps of about 0.8 m in u from the cap's foot out to u 30, 2 m elsewhere, and 8 steps from ridge to valley, closer together near the ridge. Caps need 24 segments round, kerb peaks 10 steps across and 8 to a half bay, the vault 24.

## Triangles

The limit is 150,000; with every shape built the model has 123,900. **The file size binds first:** the GLB stays under 5 MB, so share the corners of all smooth faces.

| Part | About |
|---|---|
| Tents and end canopies | 55,000 |
| Caps, rings, spires, drums, posts | 15,000 |
| Kerb canopies with columns and struts | 38,000 |
| Side buildings, walls | 6,000 |
| North wing | 2,000 |
| Decks, vault, tips | 4,000 |

**Stage 2 ends at 4.4 MB or less** (4,400,000 bytes), since stage 3 adds the two glow images. **Both sides of choice 3 must fit,** as the owner has not chosen:

| MB | `recess` | `decks` |
|---|---|---|
| Every shape built, no images (measured) | 3.93 | 4.05 |
| No texture coordinates on `cap_paint`, `tan_masonry` and `grey_panel` (counted in the file) | -0.21 | -0.21 |
| Corners split by the new texture coordinates (allowance) | +0.05 | +0.05 |
| Three images, at their limits | +0.32 | +0.32 |
| **End of stage 2b** | **4.09** | **4.21** |
| Room under 4.4 | 0.31 | 0.19 |
| With the two glow images of stage 3, at their limits | 4.49 | 4.61 |

- **Kept from the build of the shapes:** vertex colours as 8-bit numbers, and equal corners made one.
- **No texture coordinates on a material without an image.** `kerb_fabric` keeps its own: it has no image by day but needs them for its glow.
- **Measure both builds.** If one is over 4.4, trim in this order and stop as soon as it fits: the fabric's base as a JPEG at quality 85; the lowest ring of each kerb cone, which is buried, and the kerb rods to 4 sides; the kerb struts to 4 sides with smooth normals; the hall's mesh lines at u 2 and u 6. Still over: stop and report the size by material and by image.
- **The undersides of the kerb canopies stay as they are.** They show from the road and carry the blue-green light at night. With coarser steps they would also come through the top, since the fabric is 0.10 m thick.
- The outline of the peaks is not touched.

## Stages

Four runs. Each ends with a GLB that passes `measure.standard`, its stills looked at, and a commit-ready script.

| Stage | Builds | Done when |
|---|---|---|
| 1. Masses | Roof with caps, rings and spires, end canopies, kerb canopies, all blocks, flat colours, the manifest entry | Size checks pass; stills 1 and 2 blend over their photos within 1 m |
| 2a. Corrected masses | "Stage 2a" below. Built | Done |
| 2b. Surfaces | Ties and piers, glass, columns, struts, tips, vault, `recess` and `decks`: built. Left: the pale streak and the three images | All checks but night pass, and those under "Stage 2b" |
| 3. Night and choices | Glow images, all three roof options, the owner's stills, notes in `docs/modelling/kden.md` | Everything passes and the GLB is installed. Built |
| 4. Last corrections | "Stage 4" below: two changes, after the second look in the app | Its checks pass and the GLB is installed |

### Stage 2a: corrections to the masses

Built. These came first, before any texture: the fabric's sheet runs by share of the distance to the edge, so a later change of the edge moves every seam. Then take stills 1, 2, 3, 4, 14 and 16 again.

1. **Typical points and end corners** drawn back to u 40.2, the canopy tips to v +-159.4 ("Side edge", "End canopies").
2. **Drums, fittings and valley posts** as in the table "Drums".
3. **The bays between a tall and a typical pair** on their own two tables, and the ridge of n = +-1 and +-4 on its own line.
4. **End caps, their necks and spires;** the dark line under all hoods 0.05 m high.
5. **Kerb fabric between the two tall peaks:** 17.7 m at v 45.7, u 79.5.
6. **The two sunk wells** in the cross block's roof.

**Leave these as they are:**

- **The thin dark sliver in the valley beside the end pair,** near u 7.5, v 138. It is the shadow in a real trough, about 1.6 by 0.15 m: under one pixel at 300 m, and not to be seen from the cab.
- **The dark flap under the kerb canopy beside the tall peaks,** near v 32, u 79. It is the underside of the real low point between two peaks, 16.6 m in the lidar, seen beneath the higher outer edge.

### Stage 2b: surfaces

**The shapes are built and reviewed.** They stand as they are, but for one:

**First, before any image: the pale streak on the tall tents.** In still 3 it is 3 to 4 L\* lighter than the fabric 1 m to either side, beside the valley to a typical tent, near the edge, on at least two tall tents. Smooth the surface or its normals there, without moving the edge or the valley line. It passes at 2 L\* or less in still 3 and in low sun (18), **without** the texture. Never paint over it.

**Then the images.** What each material carries:

| Material | Image | Colour | Vertex colour |
|---|---|---|---|
| `fabric` | Fabric sheet, which holds shares of the tone, 0.94 to 1 | `#EEEDE6` on the material | Undersides 0.80 |
| `panel` | Wall tile, which holds shares of the tone | `#D6D1C6` on the material | Ground darkening |
| `flat_roof` | Trim: "plain white" | In the image; material white | Ground darkening |
| `clear_glass` | Trim: by wall, below | In the image; material white | None: the tint for the black bands goes, or they darken twice |
| `coated_glass`, `vault_glass` | Trim: by wall, below | In the image; material white | None: the tint for the rings goes too |
| `kerb_fabric` | None by day; trim glow in stage 3 | On the material | Undersides 0.80 |
| `cap_paint`, `grey_panel`, `tan_masonry`, `road_deck`, `dark_gap` | None | On the material | Columns' tint, ground darkening |

**The fabric sheet** is half a bay, mirrored for the other half. Its 1024 pixels run across the hall, from the middle (0) to the edge (1) by share of the distance to the edge; its 512 run along the building, 9.144 m from the mast line to the valley. One drawing fits typical, tall and end bays.

- **Ridge line:** on the mast line, 0.10 m wide, 0.94. **Valley fold:** the last 0.2 m at the valley, 0.94.
- **Double band:** 0.5 m wide in all, two strokes with a gap, 0.94, from beside the cap (0.60 across, 0.2 of the way along) to the edge at the valley (1, 1), bowed a little towards the ridge.
- **Thin seams:** 0.06 m wide, 0.97, fanning from the cap to the edge, 1.5 m apart there, and in the same way from the cap to the hall's middle. Three thin level lines between ridge and band.
- All lines are soft. The pale triangle belongs to the glow image alone.

**The trim sheet** is a stack of level strips. Each wraps along its length, and 1024 pixels hold a whole number of bays. Stretch the bays so that a whole number fits each wall, with a bar at its corner. Rails count from the foot of the wall's glass; the bands of the side and corner glass stand at the dossier's heights, which count from zero.

| Strip, from the top | Pixels high | Bays in 1024 pixels | Holds | Laid on |
|---|---|---|---|---|
| Hall glass | 540 for 19.25 m | 8, of 2.29 m on the clerestory, 3.05 m on the end walls | Rails every 2.0 m | Clerestory, both end walls. A shorter wall uses the lower part |
| Side glass | 346 for 10.8 m | 8 of 2.25 m | The dossier's bands and rails, from 5.6 m up | South and north glass walls of the side buildings |
| Corner glass | 336 for 10.5 m | 8 of 2.25 m | Black, one clear band from 11.1 to 13.3 m, from 5.6 m up, rails every 1.25 m | Corner blocks |
| Kerb glass | 221 for 6.9 m | 8 of 3.0 m | Rails every 1.7 m (S) | Kerb front (lower 5.1 m), glass front |
| Wing glass, coated | 262 for 10.9 m | 8 of 2.4 m | Rails every 1.6 m | Wings, spine, cross block, bridge |
| Vault | 48 | 16 of 3.0 m | Upright lines only | Vault's top. The strip's length runs round the curve, so the lines run along v |
| Rings | 112 for 2.25 m | 64 of 0.45 m | Upright bars, a bar at head and foot | Rings of the tall caps, a whole number of panes round |
| Kerb glow | 48 | | White by day; two gradients in stage 3 | `kerb_fabric`, by distance from the column: underside and top, half the length each |
| Plain clear, plain vault, plain white | 16, side by side | | Flat colour; white `#D9DAD8` | Door block's glass and small faces; the vault's underside; `flat_roof` |

- **Gutters:** 12 pixels between strips, filled half and half with the edge colours beside them.
- **Glass** runs from `#14191C` at the foot to `#2A3338` at the head of each strip, coated glass is `#1E3034`, rings `#2A3338`. Panes differ by up to 3 L\*. No blinds.
- **Bars** `#C6C5BE`, 0.08 to 0.10 m wide and never under 2 pixels, uprights and rails alike, over the black bands too.
- **Its 28 to 57 pixels a metre lie under the guide's 64.** That is allowed here: the hotel view shows about 29.

**The wall tile** covers 6 by 6 m and wraps both ways: panels 3.0 m along the wall and 1.5 m high, joints 0.03 m wide at 0.92, panels up to 2 L\* apart. Count its height from 0 and its length from the wall's corner.

**How the fabric's sheet lies on the end canopies.** They have no valley, so the half bay is laid round each cap, not along the building:

- Three lines leave the cap's foot: along the mast line to u 0, out to the tip, and along the mast line to the side corner. All three take the sheet's ridge line.
- Between two of them the place along the sheet rises to 0.45 of the half bay half way round, and falls back. So the ridge seam and the thin seams show, and the valley's fold does not.
- Across the sheet, run from the cap's foot to the edge by share of the distance from the cap to the canopy's edge in that direction. Split the texture coordinates along the mast line, where the hall's own begin.

**Stills that prove it,** with the views as named in the script:

| Still | Proves |
|---|---|
| 3 and 18, before the images | The pale streak is gone |
| 3, 4 and 8, each with `recess` and with `decks` | Fabric lines, side and corner glass; both sides of choice 3 |
| 1 and 2 | No pattern from afar; the rings and the vault's lines against the photos |
| 7 at 60 and at 15 degrees, 9, 16 and 23 | The controllers' side: wing glass, north end wall, no roof brighter than the peaks |
| 14 and 15 | Kerb glass, panel tile |
| 12, 17, 18, 20 and 24 | Rings, end wall, seams in low sun, end canopies, vault |

**To look at again, beside the measured checks:**

1. **The four corner drums** in stills 3, 4, 19 and 23: each reads as held between the fabric and its tie. No dark gap shows between fabric and drum, and no tie ends in the air.
2. **The end caps' necks** in still 20: no pale streak more than 2 L\* lighter than the fabric beside it. No sharp darker patch shows under the hoods either, since the app draws no shadow on a scenery model.
3. **The pits beside the kerb** in still 3, now shallower: the floor stays dark, L\* 30 at most, and no light band shows through from choice 3.
4. **The kerb's struts** in stills 14 and 15: none comes through the top of the fabric.
5. **The glass** in stills 3 and 23: black bands darker than the clear ones, bars at the same pitch on both sides of a corner, none cut in half at a wall's end.

### Stage 4: last corrections

From the second look in the running app. **Two changes, and nothing else moves.** Both numbers below win over any older one in this brief.

**1. The dark floor under the road decks goes up to -7.0 m.** `DARK_FLOOR`, top from -7.3 to -7.0, both sides. Its plan stays: u 76.98 to 90, v +-131.02. The app's ground lies 1 to 5 cm over the old top at the south end of the east deck, v -131 to -100, and a white roof of the satellite picture shows there.

- Change the name and level of its check in `measure_floor` as well: 600 of 600 places at -7.0 m.
- The white patch south of v -131 lies outside the deck and stays: it is the ground, not a gap.
- **Proof in the app:** `deckSEA_s12` and `e300_s9` again. No pale ground between the wall and u 90 from v -131 to 131, and the floor's edge is one straight line.

**2. The north wing and the bridge become quiet, level ribbons at night.** Today their lit panes are as bright as the amber side glass (L* 53) and 14 L* over the tents (39), in cool white, with black blocks of 7 by 5 m. From the cab that chessboard is seen before the roof. Only the entry `"wing"` of `LIT` changes, and with it the glow image:

| | Now | Build |
|---|---|---|
| Level | 0.40 | **0.22** |
| Colour | `COOL` | **`NEUTRAL`**, (1.0, 0.84, 0.64) |
| Share left at the foot of a band | 0.65 | 0.65 |
| Bands, metres over the strip's foot, with their dark bays | 0 to 4.8 (5, 6, 7); 4.8 to 9.6 (1, 2, 3); 9.6 to 10.9 (4, 5, 6) | **0 to 2.7 (2); 3.2 to 5.9 (6); 6.4 to 9.1 (3); 9.6 to 10.9 (none)** |

- **Pattern:** a storey is 3.2 m, two rows of panes. The upper 0.5 m of each, under the rail, is dark: that is the floor's edge, and it turns the wall into ribbons. One bay of eight is dark in a storey, never two together and never one above another. No bay is half lit, and none has a colour of its own.
- **Brightness:** 0.22 is under the look guide's 0.40 to 0.80 for windows, on purpose. No photo shows this wing at night, and an estimate must not outshine the roof the airport is known by. Worked out through the app's tone curve, a pane reads L* 45 at its head and 35 at its foot.
- **Checks in the script:** share of the wing's bays lit 0.906 (the mean of 7/8, 7/8, 7/8 and 1); bridge's north end, 22 of its 24 places lit, 0.917; its brightest pane at most 0.23. Show each red on the old glow image first.
- **By day nothing changes:** the colour image stays the same, byte for byte.
- **Proof in the app:** `cab15_night`, `cab60_night`, `bridge_night` and `north_night` again. In the first, the wing meets its row in "In the app's stills", and the eye goes to the tents before the wing. At 60 degrees no black block stands out.

**Looked at and left:**

| Finding | Why it stays |
|---|---|
| Fabric under the tall caps at L* 33.5 by night, over the limit of 28 | The ring above it reads 45 and the foot of the same tent 46, so the fade and the ring both show. Tall and typical tents share one sheet, so darkening it here would darken the typical caps too, which are right at 28. The limit is now 36 there |
| Single darker pixels on the fabric at 1 km | Under one pixel, and not picked out from the cab. The mesh is not at fault as far as measured: no near-equal corners and no slivers in the GLB. The cause is not known; do not look for it in this run |
| Dotted line where the sheds meet the flat roof | Seen at strong zoom only. At 15 degrees from the cab the two roofs meet cleanly |
| Teal pixels on the kerb canopies' tops from the cab at night | About 7 L* over the fabric beside them, one pixel each, seen only in an enlarged still. `kerb_fabric` has no open edge in the GLB, so there is no crack to close. The light from below stays as it is |

**Must not change:** every shape but the dark floor; the tents, their glow and seams; the rings; the side glass, the hall's glass and the vault; the kerb's light; the dark kerb front; the hotel's file; all base colours, materials and the manifest.

**The run, about 40 calls:** change the two entries and their checks, build with the owner's choices, run all measures, compare the old and new GLB (only `dark_gap` moves, and only the trim's glow image differs), look at views 7 and 9 at night, install, and note both lessons in `docs/modelling/kden.md`. The app stills are taken after it.

## Night

Emissive means lit after dusk. Values are linear; the hex is for the glow image. The roof is choice 1.

| Part | Light |
|---|---|
| Rings of the tall caps | 0.35 of the roof's own tone: amber (0.35, 0.245, 0.14), `#A08869`; neutral `#A09482`; bars 0. The brightest thing on the roof |
| Clerestory and both end walls, which share a strip | 0.40 of the roof's own tone, `#AA906F` or `#AA9D8B`, falling to 0.65 of that at the foot of the strip; frames 0 |
| Side buildings, south and north glass | 0.55 warm, `#C4A781`, on the clear bands, 85 percent lit in runs of whole bays; black bands 0 (2019 photo) |
| Kerb front and glass fronts | 0: dark in the photo of June 2016 |
| Kerb canopies, underside | (0.076, 0.1725, 0.155), `#4E736E`, brightest at the columns and falling to a third half way between. An accent from the June 2016 photo |
| Kerb canopies, top | 0.10 of the underside's light within 2 m of the peak, else 0. From above they are dark |
| North wing and bridge | 0.22 neutral, (0.22, 0.185, 0.141), `#817769`, falling to 0.65 of that at the foot of each storey; about 90 percent lit, in level ribbons one storey high (S: no night photo shows it). See "Stage 4" |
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
- no roof brighter than L* 84, and no single roof that finds the eye before the row of peaks does;
- by night, no lit window brighter than those of the OSM concourses in front, and no visible glow from the kerb canopies' tops.

## Measured checks

On the GLB read back from disk, beside `measure.standard` with 150000 as the triangle limit. Sizes in u and v. "Near" is within 0.10 m or 1 percent, whichever is larger; M, F, D and S parts within 0.25 m.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | At most 150,000; 5 MB, and 4.4 at the end of stage 2 with `recess` and with `decks`; 5, of which 3 at the end of stage 2; 2048 px, two of that size at most; 12 |
| Double-sided, not opaque, open edges, inward shapes | 0 of each |
| Bounding box, v | Near -171.5 to 253.0; with the vault from -228.8 |
| Bounding box, u | Near -89.3 to 89.3; with `decks` -113 to 113 |
| Bounding box, height | -16.5 (to -16.6) to 48.4 |
| Spires | 34: 22 at 42.3 m, 8 at 48.4, 4 at 34.9, at v = 18.288 n |
| Rays down at u 0, n = 0, 1, 2, 5, 7, 8 | 29.5, 30.85, 35.1, 29.5, 29.0, 23.8 m |
| Rays down on the ridge n = 5 at u 8, 16, 28, 34, 40 | 30.5, 33.75, 30.8, 24.3, 20.0 m |
| Rays down on the ridge n = 2 at u 8, 16, 30, 36, 44 | 36.25, 39.3, 34.0, 27.85, 21.9 m |
| Rays down in the valleys at u 0 and 30 | Typical 27.2, 20.8; tall and typical 31.2, 21.9; two tall 32.6, 22.6; end 24.75, 18.6 m |
| Rays down half way, 4.6 m from n = 5, at u 8, 26, 34 | 28.7, 27.7, 21.5 m |
| Edge at n = 5 and n = 2; at the end corners; at the valley between typical pairs | u 40.2 and 49.0; 40.2; 34.4 |
| Rays down 4.6 m from n = 2 towards n = 1, at u 26 and 30 | 31.95, 28.3 m (0.3 m) |
| Rays down 7.6 m from n = 1 towards n = 2, at u 12 and 22.9 | 30.25, 27.2 m (0.3 m) |
| Mirror: the same rays at -u and at -n | Within 0.02 m |
| End canopies, north and south: arch; tips | v 150.2 at 21.5 m; u 22.9, v 159.4 at 14.45 m |
| Drums | 30: 22 with tops at 19.95 m, 4 at 14.5, 4 at 14.45; at least 0.15 m clear of the fabric |
| Fittings | 38: 34 in `dark_gap`, the 4 at the end corners in `cap_paint` |
| Ties at the end corners, both sides: rays down at u 50 | 12.45 m at v -146.3, 12.1 at v 146.3 (0.05 m) |
| Piers, both sides: rays down | 8.4 m at u 78, v -146.3; 8.9 at u 67, v 146.3 (0.05 m) |
| Posts under the valleys | 28, from the flat roof into the fabric |
| Pit floors beside the kerb | 9.6 m |
| Typical cap at 38 m and 35.6 m; end cap at 32.4 m | Near 4.6 and 6.7 m across; 2.2 m |
| Rays inward from u 60 at 40.7 m, 0.8 m along from n = 2 and from n = 5 (clear of the spires) | `coated_glass`; no hit on that row |
| Tall points to shed wall | At least 0.5 m apart |
| Kerb peaks | 27 a side; 23 at 21.9 m, 4 at 24.3; fabric at v 45.7, u 79.5: 17.7 m (0.25 m) |
| Kerb slab; flat roof; shed ridge; plant boxes | 10.6; 15.7; 20.4; 19.25 m |
| Wings; spine; cross block and its wells; bridge; low deck | 11.05; 15.9 with its edge at 17.7; 22.15 and 19.9; 22.1; 4.95 m |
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
| Any roof, any sun | L* 84 at most |
| Tent fabric by day | No seam more than 3 L* darker than its panel from 300 m; no pattern at 1 km |
| Tent outline at 100 m | No corners along ridges, scallops or caps |
| Night, `amber`: foot; under the caps | L* 32 to 46 with C* 15 to 26; L* 15 to 28, and up to 36 under the tall caps, where the ring above must be at least 8 L* lighter |
| Night: north wing and bridge, from the cab at 15 degrees | Median of the lit panes L* 33 to 42, C* under 18, and at most 3 L* over the median of the tents in the same still |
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
| Anything changed outside after 11 October 2026 | As in that photo |
