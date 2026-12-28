# Brief: KRNO Concourses B and C

Issue TC3D-692 (Model KRNO: Concourses B and C). What this model needs beyond the [look guide](../../scenery-art-direction.md) and the dossier's chapter ["Concourses B and C"](../dossiers/krno.md#concourses-b-and-c).

Read [the modelling guide](../README.md), [the KRNO lessons](../krno.md) and the chapter "The joint with Concourses B and C" of the [main terminal's brief](krno-main-terminal.md) before the first script. Where a number here differs from the dossier, this brief wins; where the joint is concerned, the terminal's brief wins.

- **Basis letters** P, L, N, M, F, I are the dossier's: published, lidar, NAIP, solved photo, estimate from a photo, inferred. **D** was read in the running app for this brief. **S** is chosen here: no source shows it, it is built as given and judged on the stills.
- **L** was cut again from the 2023 lidar and checked in that of 2017. **M** comes from cameras solved again for this brief, each checked at the near and the far end; see "Stills".
- No number comes from Esri, Google or Bing. Where a photo disagrees by less than the stated error, build the number. Report a larger miss with its size and build the number meanwhile.
- **Exteriors only.** No lettering, gate number, logo, vehicle or aircraft.

| | |
|---|---|
| Script | `scripts/scenery/krno/concourses.py`, started from `scripts/scenery/krno/main_terminal.py` (its `place`, `Plan`, `Zone`, `Look`, stills and gates). What it needs is copied; `main_terminal.py` and `common/` stay unchanged |
| Output in `scenery/KRNO/` | **One GLB, `concourses.glb`**, id `concourses` |
| Origin | The terminal's: **39.5058311, -119.7743783**, u 60, v 0 |
| Blender +X is **u**, bearing 90; +Y is **v**, bearing 0 | `rotation` 90, `height` 0, `scale` 1 |
| Heights | **h**, metres over 1343.9 m, as in the terminal's brief: `place(u, v, h) = (u - 60, v, h - 0.20)` |
| Skirt | Every wall, post and door that meets the ground goes down to h **-4.8** |

**Why one GLB for two buildings** (D): the ground the app draws under them differs by 0.27 to 0.40 m with terrain flattening on and by 0.17 to 0.33 m with it off. The skirt swallows that. Both also have to meet the terminal, whose origin they share, so nothing can step at the joints.

# Rulings

| Point | Ruling and reason |
|---|---|
| State | As both stand today (owner). The newest sources are the live camera of 26 December 2026 and the airport's photo of October 2026 |
| New Concourse A's frame, barriers, covered ramps, site works | Left out (owner) |
| **Concourse B's south wall** | **As photographed in October 2026:** six window bands and four shut doors, without what stands before it (decided by the orchestrator, open to the owner) |
| Jet bridges | **None is built, no stub either.** On B's south and C's north side they are gone. Where they still stand they move, and the lidar's patch at each wall is the bridge's own round head on its own column. Each gate's door is built, shut |
| **Fixed parts that are built** | The gate box with the red roof on C's south wall, both bays and both boxes on the long walls, the canopies at the four sides of the necks |
| Apron masts and their red lamps, antennas, camera poles, hoses, signs | Left out: on the apron, or under 0.05 m |

# What a controller and a pilot notice

The cab's eye is at u 1051.1, v -720.4, h **53.2** with flattening on and **52.2** with it off (D).

| Part from the cab | Distance | Bearing | Degrees below the horizon |
|---|---|---|---|
| B, south-east corner; north-east corner | 1,037 m; 1,050 m | 305.5; 306.5 | 2.5 |
| B, south-west corner; its neck | 1,144 m; 1,178 m | 301.7; 301.1 | 2.2 |
| C, south-east corner; north-east corner | 1,187 m; 1,203 m | 314.7; 315.5 | 2.2 |
| C, neck at the joint | 1,309 m | 309.6 | 1.9 |

- **The cab sees the south and east walls and the roofs** of both, B's south wall 55 degrees off square, C's 45. The north walls are for pilots and for a camera flown there.
- At 1,040 m a metre is 1.6 pixels at 60 degrees and 7 at 15: a window band is a dark dash of 7 by 3 pixels at 60, clear with its bars at 15.
- **The cab's own corner bar hides bearings 297.5 to 299.8.** Nothing of the concourses lies behind it.
- From runway 17R/35L and its taxiways, h 5 to 9, a pilot sees both east ends almost square on and the walls that face him.

It reads as **two long, low, plain tan bars with pale roofs, a few dark window bands high in the wall, and a shadow line at a third of the height**. Windows are the exception, wall the rule.

## Ten things that must be right

1. **The walls are mostly blank.** Windows sit in short bands on the upper floor only, far apart and not evenly.
2. The whole building **slopes with the apron**: rim, windows and ledge fall 0.7 m from the root to the east end, side by side.
3. The lower storey stands back under a ledge at three eighths of the height.
4. Each concourse is a narrow neck and a wide pier; the wide part begins 9 m farther east on B.
5. The roofs are pale and nearly flat behind a rim of 0.75 m. **B's western half is creamier than all the rest**, with the change at u 142.5.
6. The tan runs on from the terminal's links without any change of tone, by day and at night.
7. The east end has a small window band toward the middle and, on C, a large one beside the north corner.
8. Bay, box and gate box break B's and C's long walls; without them both are plain sheds.
9. The red-brown sloping roof of the gate box on C's south wall is the only colour.
10. No bridge, no frame, no letter.

# Masses

**The rim T falls along the pier** (L, 0.02 m):

- B: **T = 8.70 - 0.0056 (u - 78)**, so 8.70 at the west and 7.98 at the east end.
- C: **T = 8.73 - 0.0051 (u - 69)**, so 8.73 and 8.02.
- Both necks: T = **8.74**, level. The lidar has 8.84 at the root and 8.70 at the pier; 8.74 stays under the link's rim of 8.80 as the joint asks.

| Part | Plan, u; v | Top | Basis |
|---|---|---|---|
| **B, pier** | 77.45 to 206.75; -119.05 to -95.70 | T | L |
| **B, neck** | **42.40** to 77.45; **-111.50 to -103.20** | 8.74 | the joint; the lidar's north side is at -102.9 |
| B, north bay | 184.95 to 193.05; out to -92.35 | T | L |
| B, south bay | 198.60 to 206.50; out to -122.50 | T | L; hidden behind the site in the photo |
| B, box on the south wall | 142.30 to 146.30; out to -121.30 | T | L; its west edge is the dark upright line in the photo |
| **C, pier** | 68.90 to 207.30; 114.20 to 137.50 | T | L |
| **C, neck** | **42.40** to 68.90; **114.40 to 130.00** | 8.74 | the joint; the lidar has 114.2 to 130.3 |
| C, box on the north wall | 147.50 to 151.50; out to 139.65 | T | L, M |
| **C, gate box** | 178.60 to 186.20; 110.20 to 114.20 | roof one slope, 6.66 at the wall, **5.62** at the outer edge | L; film of September 2026 |

- **Bays go down to the ground** and carry the ledge round (S; the lower part is hidden in every frame).
- **The two boxes and the gate box are upper storey only:** underside at T - 5.2 (M for C's box, whose face ends at 3.14; I for the other two). The gate box stands on two posts 0.3 m square, middles u 179.0 and 185.8, v 110.5 (S; the lidar has open ground under it).
- Necks run into the pier: **no rim between neck and pier** (L), and none at u 42.4 to 42.6.
- **Canopies** (L, 0.1 m): flat slabs along both sides of both necks, u **42.90 to 50.60**, 2.4 m out from the wall, top **3.25** at the wall falling to 3.19 (at 3.17 C's northern one lay nearly edge-on for the cab), 0.20 m thick, two posts 0.15 m square at the outer corners (S).

# Roofs, and what they must do against dashes

The rule is the look guide's, section 5: a face hidden behind a wall shows through it while its angle to the line of sight is above 0 and under d / (2 f b), with f 1663 pixels at 60 degrees and 7292 at 15.

**From the cab the eye looks down on the roofs by 0.043 (B's east end) to 0.034 (C's neck), rise over run, with flattening on; 0.001 less with it off.** On its way it crosses B's long walls at 55 degrees and C's at 45, so a slope across the pier counts only 0.58 and 0.70 of itself, and one along it 0.82 and 0.71. The real decks rise gently toward the ridge from right behind the rim: built so, they are hidden, nearly edge-on, and would draw dashes along 130 m of wall.

**Build each pier's deck like this** (worked out along the line of sight behind the south and east rims at three places each, 60 and 15 degrees, flattening on and off: no dash left):

| Zone | Height |
|---|---|
| Rim | flat, 0.3 m wide, at T; its inner face leans in to 0.6 m behind the outer face |
| **South strip**, from 0.6 to 5.6 m behind the south wall | T - 0.33, falling **0.085 a metre** to the north, to T - 0.755 |
| **East strip**, from 0.6 to 7.1 m behind the east wall, over the whole width to the north rim | 0.33 under the east rim, falling **0.060 a metre** to the west until it is as low as the south strip's end. Where both strips meet, the higher one counts: they close without a step, and each alone is steep enough for the cab |
| South of the middle line | from T - 0.755 up toward the middle at 0.035 a metre: 0.21 m higher at the middle. Near the east strip the same slope climbs away from that strip as well |
| North of the middle line | falling 0.023 a metre to 6.2 m from the north wall, from there rising 0.014 a metre to the north rim. With one even fall of 0.010 a pilot on the runway saw dashes in B's north wall |
| Bays and boxes | the strip of their own south or east wall, in to the pier's wall line |

- The middle stands within 0.03 m of the lidar. The north edge is 0.25 m higher than the real one, which falls 0.035: a steeper fall would be edge-on for the cab again.
- **Necks:** a trough. From 0.33 under each rim, 0.6 m behind it, both sides fall 0.085 a metre to the middle: 8.11 on B, 7.80 on C. The real decks stand at 8.25; nobody sees them from the cab.
- The north rims face away from the cab. A camera in the north may see a dash there at 1 km: still 9 shows it. Report it; add no wedge.
- **Undersides** of ledge, boxes and canopies look down and are never seen from the cab. Their edges end flush with the foot of their band.
- Tops of units slope 0.10 m outward.
- **Where the pier's deck meets the neck's there is a low step**, up to 0.35 m. Its sides are lit like the decks: shaded by themselves they were ragged dark dots on the roof from the cab.

**On the roofs** (L, 0.1 m):

| Unit | u; v | Top | Look |
|---|---|---|---|
| B, low box | 145.9 to 147.1; -103.5 to -99.2 | 8.65 | duct grey |
| B, hatch | 112.5 to 113.7; -114.2 to -113.1 | 8.60 | `red` of the terminal's roofs |
| C, low box | 146.3 to 147.2; 117.5 to 121.7 | 8.65 | duct grey |
| C, hatch | 118.6 to 120.5; 119.8 to 121.6 | 8.65 | `red` of the terminal's roofs |

# Walls

- **The ledge is at T - 5.2** along the piers (M: 5.0 to 5.4 in four frames), so 3.50 at the root and 2.78 at the east end. Under it the lower storey stands **0.30 m back**, with a level soffit across. **On the necks it is at 3.30**, as on the terminal's links, so that the line runs through at the joint.
- The lower wall darkens toward the ledge as on the links: `UNDER_LEDGE`, copied. There is no floor before the lower wall: the ground is open there.
- **Contact darkening** follows the drawn ground (D): G = **0.08** at B, G = **0.35 + 0.0006 (u - 45)** at C. Wall rows at G + 0, 0.15, 0.30 and 1.40.
- Walls longer than 15 m between openings get vertex tones of 1.5 L\* at most from bay to bay. No joint is drawn: no frame shows one but C's north wall, faintly.

**Windows and doors hang from the rim:**

| | Head | Foot | Depth | Look |
|---|---|---|---|---|
| **Window band** | T - 2.30 | T - 4.15 | 0.12 m, reveal cut as geometry | panes 1.25 m wide (`dark_glass`) in a dark frame 0.10 m wide, with bars of 0.06 m. The frame's two ends are cells of `dark_gap`; its head, its foot and the bars are drawn on the sheet in `#14191C` without light |
| **Gate door** | T - 2.35 | T - 4.60 | flush cell, 1.40 m wide | door paint |
| **Its pale frame** | T - 2.20 | T - 4.80 | flush cell, 0.25 m wide on both sides | frame paint |
| **The hood over it** | T - 2.00 | T - 2.20 | flush cell, 2.10 m wide | hood paint |
| **Slot** on a neck | 6.50 | 4.65 | flush cell, 0.72 m wide | `dark_glass` |

- A band's length is divided into whole panes near **1.25 m** (M): the photo of October 2026 shows 7, 4 and 2 panes in the bands at 188.6, 164.6 and 161.1 on B's south wall, the live frame of 09:15 shows 5 in C's at 116.75.
- **Frame and hood are read at seven doors** in the photo of October 2026 and two live frames (M, 0.1 m). Where a window band begins beside the door, at C's north door 116.0, both end there.

## Upper storey, places along u or v

| Wall | Window bands | Doors, middles | Basis |
|---|---|---|---|
| **B, south** | **96.9 to 105.3; 115.2 to 122.5; 148.4 to 151.1; 161.1 to 163.4; 164.6 to 169.5; 188.6 to 197.0** | 79.2; 110.2; 137.8; 177.7 | M, 0.3 m in the west, 0.6 in the east; doors set on the lidar's bridges |
| **B, east**, v | **-102.8 to -97.1**; -115.4 to -111.9 | none | M, 0.3 m in two frames; the second I, from C |
| B, north | 88.5 to 95.9; 115.1 to 123.5 | 84.2; 130.7; 147.2; 170.6; 179.0 | M; west end of the first S, behind a bridge; doors at 84.2, 130.7 and 170.6 I, behind bridges |
| B, neck, both sides | slots, middles 50.5, 51.9, 59.7, 61.1, 68.9, 70.3 | none | M south, 0.5 m; north I |
| **C, south** | **100.2 to 104.8**; 115.5 to 123.3 | 98.2; 129.4; 173.0 | first M, 0.6 m; second I, as on the three other long walls; doors L, at the bridges |
| **C, east**, v | **117.7 to 121.3; 130.4 to 136.4** | none | M, 0.4 m in three frames |
| C, north | 97.2 to 105.3; 116.6 to 123.4; 133.3 to 141.5; 178.7 to 187.2 | 91.2; 116.0; 145.9; 194.0 | M, 0.5 m, two frames |
| C, neck, both sides | slots, middles 50.3, 51.65, 59.4, 60.75 | none | M north, 0.3 m; south I |

- **Do not draw the slot pair at u 41.2 and 42.5:** the terminal's link has it already.
- C's north door at 116.0 touches the band beside it: end the band at 116.75.
- C's north wall has one shut panel more, u 195.6 to 196.6, T - 2.5 to T - 4.7, in the wall's paint at tone 0.76 (M).
- **C's south wall is plain from u 126 to 152 and from 190 to its corner** (seen in the film). What aircraft hide, 152 to 172, is built plain (S).
- Downpipes, flush, 0.15 m wide, the wall's paint at tone 0.60, rim to ledge: B south at u 112.9, 124.1, 129.5 and 154.3 (M); C north at 177.6 (M); B east none; C east at v 115.7 and 134.15 (M, read again in the film at 621 and 622 s). A pipe over a window band ends at the band's head: C east at v 134.15 (M; below the window nothing is seen).

## Ground storey

Heights are h. All are flush cells in `dark_gap` on the set-back wall, but for the two dark rooms and the passages.

| Wall | Openings: u from, to; foot, head | Basis |
|---|---|---|
| **B, south** | Small windows, T - 7.1 to T - 6.2: 107.4 to 108.4, 110.5 to 112.8, 113.5 to 114.0, 115.7 to 116.3, 118.4 to 119.5, 139.7 to 140.3, 152.5 to 154.0, 164.4 to 166.5, 167.4 to 168.4, 171.5 to 173.6, 192.6 to 193.7, 194.9 to 196.4. **Dark doors to the ground:** 128.2 to 131.4 and 135.5 to 138.8, head T - 5.5; 148.4 to 151.1, head at the ledge. Pale door 183.0 to 186.6, head T - 6.0, in the wall's paint at tone 1.0 with a dark line round it | M, 0.5 m |
| B, east, v | One small window -99.9 to -98.9, T - 7.8 to T - 6.9 | M |
| B, north | Windows, T - 7.0 to T - 6.0: 75.0 to 76.6 (neck), 100.1 to 102.5, 107.7 to 108.4, 109.6 to 113.1, 115.1 to 116.1, 117.2 to 120.7, 121.9 to 123.0, 124.6 to 125.3. Door 97.2 to 98.2, head T - 6.1. Dark doors 145.8 to 150.4, head T - 5.4; 164.1 to 168.1 and 177.5 to 182.1, head T - 5.8 | M, 0.5 m |
| C, south | Dark doors 105.5 to 111.0 and 152.0 to 158.0, head T - 5.6 (S: none is seen clear) | S |
| C, east, v | Two small windows side by side, 122.8 to 124.0 and 124.4 to 125.6, T - 7.3 to T - 6.2 | M |
| **C, north** | **Dark rooms 150.6 to 159.5 and 169.0 to 178.0, head T - 5.45.** Dark doors 78.2 to 86.9, 90.4 to 96.2, 106.4 to 114.3, 120.6 to 123.6, head T - 5.6. Door 128.9 to 131.9: pale panels in the frame paint from T - 5.6 to T - 7.0, dark below (M). Doors 101.3 to 102.2, 139.3 to 140.1, 140.7 to 141.5, head T - 6.2. Windows, T - 7.3 to T - 6.2: 182.3 to 184.1, 185.3 to 186.4, 188.7 to 192.2, 195.6 to 196.2, 197.4 to 200.9, 201.7 to 203.8 | M, 0.5 m |

- **Shaded niches** at the foot of B's south wall in `#5B5A57`, a tone of `roof_matt`: 96.8 to 105.0, head T - 5.4, with a dark row of windows 101.5 to 104.9 from T - 7.1 to T - 5.95; 125.3 to 128.2, head T - 5.5 (M; below T - 6.6 S).
- Doors to the ground run down into the skirt.
- **Dark rooms** are 2.0 m deep: back wall, jambs and ceiling in `dark_gap`, reflection 0.3. **Their floor is pavement** (`roof_matt` in `#A9A7A1`) at G + 0.15, falling 0.05 outward, its front running down as the skirt. A floor before a door is never near black, and the underside of an opening's head is not shaded: both were faults of finished buildings.
- **Passages through both necks,** u **42.90 to 50.50**, open from wall to wall, head 3.25 (M on C's north side, where daylight shows through; I on B, whose canopies on both sides are the same). Side walls in the wall's paint at tone 0.80, ceiling the same, floor pavement as above, highest in the middle. The 1.1 m of it that lie in the link are not built.

# The joint with the terminal

Decided in the [terminal's brief](krno-main-terminal.md#the-joint-with-concourses-b-and-c-tc3d-692). In short:

- Necks start at **u 42.40**, 0.20 m inside the link's closed wall at 42.60, and end there in a closed face.
- No two faces share a plane: C's north wall is at 130.00 against 129.90, B's south wall at -111.50 against -111.40.
- Neck rims 8.74 stay under the link's 8.80.
- `apron_wall` and `UNDER_LEDGE` are copied as they stand in `main_terminal.py`.

# OpenStreetMap

```json
{
  "id": "concourses",
  "modelFile": "concourses.glb",
  "scale": 1,
  "position": { "lat": 39.5058311, "lon": -119.7743783, "height": 0, "rotation": 90 },
  "replaces": ["way/1034982725", "way/31733492"]
}
```

- Both ways are drawn in the app today as glazed boxes. With both hidden nothing else of them is left (D, flattening on).
- **Nothing else is hidden.** The terminal's outlines are hidden by its own entry. The garage and the hangars north of C stay.
- The satellite picture shows the real roofs, bridges and aircraft flat on the apron. The map's outlines lie 0.9 and 1.3 m too far west (dossier), where the link stands. The pictured bridges stay on the ground: accepted.
- **Version stays 1.0.0**, unpublished. The tower, the terminal, `removes`, `cameraPosition` and `card.webp` stay byte for byte.

# Materials

All opaque, single-sided, metallic 0. "Copied" means the row in `MATERIALS` or `ROOFS` of `main_terminal.py`, unchanged. Targets are the app's, in late December at 13:00.

| Material | Used on | Base | Rough, reflection | L\* in sun; shade |
|---|---|---|---|---|
| `apron_wall`, **copied** | All walls, gate box, posts, canopies' edges | `#BAB09C` | 0.88, 1 | 57, C\* 8 to 14; 24 to 30 |
| `roof_matt`, **copied**, tones as vertex colour | Roofs, rims, canopy tops, units, pavement | `#DDDBD7` | 0.90, 1 | under 80 |
| `dark_glass`, **copied** | Panes of the bands, slots | `#1B2226` foot to `#2A3338` head | 0.15, 2.3 | 14 to 45 |
| `dark_gap`, **copied**, but reflection 0.3 | The two ends of the bands' frames, dark rooms, dark doors, ground windows | `#3A3C3E` | 0.90, 0.3 | under 20 |
| `passage_wall` | Side walls and ceiling of the passages | as `apron_wall`, with a light of its own | 0.88, 1 | as `apron_wall` |
| Door paint, a tone of `roof_matt` | Gate doors | `#4E5D60` | 0.90, 1 | 24 to 34, C\* at most 14 |
| Frame paint, a tone of `apron_wall` | Frames of the gate doors | `#A4A19C` | 0.88, 1 | 3 to 6 under the wall beside it, C\* at most 5 |
| Hood paint, a tone of `apron_wall` | Hoods over them | `#8C8B88` | 0.88, 1 | 8 to 14 under the wall |

| Roof tone | Colour | Source |
|---|---|---|
| **B west of u 142.5, with its neck** | `cream`, `#D2CFC5` | N: L\* 93, C\* 4 beside the terminal's hall at 94 |
| B east of it, all of C, canopies | `links`, `#BFBFBE` | N: L\* 85 in both, the terminal's links 83 to 84 |
| Rims, their flat tops | `hall`, `#DDDBD7` | the coping is the palest line in the live frames, L\* 84 to 96 beside walls of 45 to 58 |
| Low boxes; pavement | `duct`, `#8A9094`; `pavement`, `#A9A7A1` | as on the terminal |
| **Gate box roof** | `#A07A72` | N, 2022: L\* 60, C\* 17 beside a roof of 85. In the app 38 to 48, C\* at most 25 |

- **Frames and bars are darker than the panes.** In the photo of October 2026 the panes read L\* 18 to 24 beside a wall of 57 to 62, the frame round them 4 to 10; in the live frame of 09:15 panes 6 to 15, bars 3 to 5. So only the panes give light.
- **Doors are a tone of `roof_matt`,** so that the passages' light can have the fifth material. Frames and hoods are tones of the wall's paint, since the apron's lamps light them at night as they light the wall.
- **The frame** is as light as the wall or up to 9 L\* darker, 3 in the middle, and neutral where the wall is tan (C\* 1 to 4 beside 3 to 6). The hood is 5 to 14 L\* darker.
- **The doors** are L\* 25 to 31 beside a wall of 57 to 59 (October 2026), 33, 34 and 20 beside 57 at 09:15 on a dull day: a fifth to a third of the wall's light.
- The wall's screen colour is the terminal's own: in the film of September 2026 link and concourse differ by 2.5 L\*.

**Images, two:** one sheet for `dark_glass`, colour and light, 512 px at most, with five strips: the bands that face the cab, the northern bands, the northern slots, the slots that face the cab, and one unlit. No other image.

# Night

Sources: live camera, 14 November 2026, 04:38, C's north side and B's north side. No source shows the walls that face the cab.

| Part | Level and tone | Basis |
|---|---|---|
| `apron_wall` | the terminal's own light, (0.050, 0.0472, 0.0425), even | F: measured 0.10 to 0.33 of the lit bands beside it |
| **C's north bands** | 0.40 warm; panes vary by a tenth | M: all four are lit, L\* 61 to 79 |
| B's north bands | 0.40 warm, the eastern half of the band at 115.1 dark | M |
| **Bands on both south walls and east ends** | **0.28 warm** | S: lit like the others, but held within 3 L\* of the terminal's ten windows at 0.25 |
| Slots on the north sides of the necks | 0.40 warm, as on the terminal's link | M, north side of C |
| **Slots on the south sides** | **0.28 warm**, like the bands beside them | S: at 0.40 they read L\* 50 to 53 from the cab beside the ten windows at 38 |
| Passages: side walls and ceiling | 0.10, nearly white (`SOFT`) | F: the passage is the brightest thing at the foot |
| Doors, ground windows, dark rooms, roofs, gate box roof | 0 | |

- A pane falls to 0.65 of its light at the foot. By day nothing glows.
- **The floodlit wall stays under C\* 7 from the cab.** The terminal's reads L\* 34, C\* 7.2 without darkening and 24, 6.2 with it: the same is right here, more is not.
- The two rows of lit panes the map draws there today go. What takes their place is far darker; that is meant.

# Geometry, image, or left out

| How | What |
|---|---|
| **Geometry** | All masses, rims, decks, ledge, reveals of the bands, dark rooms, passages, canopies, posts, gate box, units |
| **Image** | Tone and light of the panes; the head and foot of the bands' frames and the bars, in `#14191C` without light |
| **Flush cells** | The two ends of the bands' frames, on their sunk face; niches, doors with frames and hoods, slots, ground windows, downpipes |
| **Left out** | Jet bridges, frame, ramps, barriers, masts, lamps under 0.3 m, pipes along the ledge, vents, cameras, ladders, letters |

# Stills

Cameras in u, v, h. **Solved** ones go into `views.photo`: yaw anticlockwise from +u. They were solved for this brief on corners that the lidar gives.

**The film's lens bends the picture.** Straighten the frame before laying a still over it: for the pixel at (x, y) from the picture's middle, 960, 540, take the film's pixel at (x, y) times `1 + 0.084 (x² + y²) / 1562²`. The check pixels below are straightened. These cameras stand 100 m farther off than the terminal's brief has them: only with the concourses' far corners in the solution do the distance and the lens part. For the terminal both fit equally well.

| Still | Camera | Compare with; error near and far |
|---|---|---|
| **1. From the cab,** day, sun under 10 degrees, dusk, night | Eye 1051.1, -720.4, 53.2; aimed at 120, 0, 3, 60 wide; at 130, -107, 4 and at 130, 126, 4, 15 wide | "What a controller notices". **The main view.** Once with flattening off; at night at 60 degrees again 0.25, 0.5 and 1.0 m aside: one place on a band changes by at most 4 L\* |
| **2. B's south wall** | Solved: eye -30.8, -306.5, 15.8; yaw 58.17, pitch 0.48, roll 0.92; focal 3049; 4032 by 3024; crop 1850, 1580, 3250, 1760; shade | [Airport photo, October 2026](https://www.renoairport.com/wp-content/uploads/2026/10/MoreRNO-Concourse-A-Overall-10.26.jpg). Low block and link, near: 1 to 6 pixels, 0.3 m. Door at 177.7, far: 9 pixels, 1 m along the wall, 0.15 m in height |
| **3. C's east end and B beyond** | Solved: eye 496.1, 73.0, 6.4; yaw 177.30, pitch -8.03, roll -2.80; focal 1562; 1920 by 1080; sun | [Film](https://www.youtube.com/watch?v=KPo_3YFmkRw) at 621.0 s. C's north-east corner 1223, 298: 0; block's far corner 444, 324: 1.4 |
| **4. B's east end** | Solved: eye 498.2, -77.5, 5.4; yaw 177.15, pitch -8.36, roll -2.32; the same | The film at 623.0 s. B's north-east corner 773, 304: 0; block's corners 982, 286 and 1323, 272: 0 and 1.1 |
| 5. C's north wall, whole | Solved: eye -339.9, 1722.3, 104.6; yaw -73.74, pitch -2.96, roll -0.39; focal 13053; 1920 by 1080; overcast | Live frame, 26 December 2026, 08:51. C's root 1 pixel, B's east end 1, B's north bay 3: 0.4 m at most |
| 6. C's north wall, east half | The same place; yaw -71.38, pitch -3.13, roll -0.33; focal 49814 | Live frame, 14:51. Bands and door 0.7 pixels; lines 2 |
| 7. C's middle, B's north wall behind | The same place; yaw -73.55, pitch -3.22, roll -0.40; focal 35068 | Live frame, 09:15. B's bay 0.1 pixels, B's corner 7, C's box **19 pixels, 0.9 m**: compare distances from the nearest corner |
| 8. Close | Eye 150, -160, 8 at 150, -119, 4; 120, 172, 7 at 120, 137, 4; 250, -70, 9 at 207, -105, 4; 255, 165, 9 at 207, 128, 4; 56, 98, 4 at 47, 114, 3; all 60 wide | Reveals, ledge, dark rooms, passage |
| **9. From the runway and the north** | Eye 498, 0, 6 at 130, 0, 4, 40 wide; eye 130, 1130, 40 at 130, 126, 5, 15 wide; each again 0.5 m aside | No dash, no crawl |
| 10. From the air; plan | Eye 260, -190, 60 at 130, -107, 4; 270, 190, 60 at 130, 126, 4; straight down, 200 m wide, middles 125, -107 and 125, 126 | NAIP 2022 and 2024: roof tones, bays, gate box |
| **11. The joints** | The terminal's still 11: eye 75, 95, 14 at 42, 122, 6; eye 75, -80, 14 at 42, -107, 6; day and night | One tan, one ledge line, no slit |

- The live frames are in the dossier's kept photo folder, which the run's brief names. Nothing of film, frame or photo is committed.
- The free cameras were tried in the app for this brief: none stands in a building or under the ground.
- In a stills plan `heightM` is 1320.69 + h. Begin each plan with a view that is thrown away.
- **For the owner, from the app:** still 1 by day, dusk and night, 2 to 4 beside the photo, 8, 11.

# Gates: the build fails without them

On the GLB read back from disk, beside `measure.standard` (limit 40,000), `flicker` and `hidden_levels`. "Near" is within 0.05 m for L, 0.15 m for M. Values are h.

1. Triangles at most 40,000; GLB at most 1.5 MB; at most 2 images and 5 materials; largest side 512 px. Double-sided, not opaque, open edges, inward shapes, missing tangents, vertex colours over 1: 0 each.
2. Extent: u 42.40 to 207.30, v -122.50 to 139.65, but for the canopies and the gate box inside it; lowest point -4.8, highest 8.74.
3. **Rims:** rays down 0.15 m inside the wall at B, u 80, 140 and 200 on the south side: 8.69, 8.35, 8.02; C, u 75, 140 and 200: 8.70, 8.37, 8.06; necks 8.74.
4. **Decks:** rays down at B (100, -107.4), (140, -107.4), (140, -114.05), (140, -97), (205.15, -107.4), (60, -107.35): 8.03, 7.81, 7.65, 7.71, 7.59, 8.11. C (100, 125.85), (180, 125.85), (140, 119.2), (205.7, 125.85), (55, 122.2): 8.03, 7.62, 7.66, 7.63, 7.80.
5. **Dashes:** for every upward face hidden behind an outer wall, walk the line of sight from the cab at 60 and 15 degrees, h 53.2 and 52.2: no stretch of 0.2 m or more has an angle above 0 and under d / (2 f b).
6. **B's south wall:** level rays along +v at T - 3.2 meet `dark_glass` 0.12 m behind the wall in the middles of the first, middle and last pane of the six bands, `dark_gap` at the frame's two ends, and at T - 2.35 and T - 4.10 `dark_glass` whose base colour is `#14191C` within 3 of 255; the door paint at the four doors with the frame paint on all four sides; `apron_wall` at u 90, 112, 127, 133, 141, 158 and 182.
7. The same for the other walls at every band, door and slot of the tables, and `apron_wall` on C's south wall at u 126, 140, 152, 165 and 200.
8. **Ledge:** the wall at T - 5.4 stands 0.30 m behind the wall at T - 5.0 at five places on each long wall; on the necks at 3.1 and 3.5.
9. **Passages:** a level ray along v at u 46.5, h 2.0 goes through both necks without a hit; one straight down meets the floor at G + 0.15 to 0.30.
10. **Joint:** nothing lies west of u 42.40; at u 42.5 the neck's walls stand at v -111.50, -103.20, 114.40 and 130.00, rims at 8.74; with `main-terminal.glb` loaded beside it, `flicker` finds no pair.
11. Glow: none on `roof_matt` and `dark_gap`; `apron_wall` exactly (0.050, 0.0472, 0.0425), `passage_wall` (0.100, 0.093, 0.085); no pane over 0.44 in any channel. Every band and slot has its level at the head within 7 percent and 0.65 of it at the foot; the lit panes of a band lie side by side; exactly 3 panes are dark, in B's northern band at 115.1.
12. Counts: 18 window bands (B: 6 south, 2 east, 2 north; C: 2 south, 2 east, 4 north), 92 panes in them (along T - 3.2, every 0.01 m, the stretches of `dark_glass` whose base is lighter than L\* 11), 16 gate doors (B: 4 south, 5 north; C: 3 south, 4 north), 16 frames, 16 hoods, 20 slots, 2 dark rooms, 4 canopies, 4 units. No image holds a letter.
13. `manifest.json` after all KRNO scripts install, in any order: the other entries, `removes`, `cameraPosition` and version 1.0.0 unchanged; `check_scenery.py --strict scenery/KRNO` passes.

**Four are proved by breaking:** double all lights and let the roofs glow (11 fails); build the decks as the lidar has them, rising 0.035 from the rim (5 fails); narrow each band on B's south wall to half (6 and 7 fail); let the neck begin at u 42.60 with its rim at 8.80 (10 fails).

If a gate disagrees with the tables above, the tables win: report it and correct the gate.

# Budget and stages

Aim for 7,000 triangles and 0.5 MB.

| Run | Build | Judged on |
|---|---|---|
| 1 | All masses, rims, decks, ledge, openings, passages, canopies, gate box, in plain paints; manifest entry; seen once in the app | Stills 1 to 7, 9; gates 1 to 10, 12, 13; "In the app" 1, 2 and 3 |
| 2 | Glass sheet, roof tones, night, installed | Stills 1, 8, 10, 11; all gates; "In the app" whole |

Each run is meant for 100 calls at most. One that reaches 80 with work left reports and stops there.

**Order with the hotel tower:** the concourses first, since they stand in the controller's main view beside the finished terminal. [The hotel](krno-grand-sierra.md) may be built at the same time in its own tree: the two share no script, GLB or image, only `manifest.json` and `docs/modelling/krno.md`. The second to land takes main's manifest, runs its own `install` on it and adds its own chapter.

# In the app

1. **Ground first, and a gate** (D, metres over the ellipsoid). Trust a load only when the origin is near:

| Point u, v | Flattening on | Flattening off |
|---|---|---|
| **60, 0, the origin** | **1320.89** | **1320.80** |
| 45, -107; 100, -107; 207, -107 | 1320.77; 1320.78; 1320.77 | 1320.67; 1320.42; 1320.03 |
| 77, -93; 150, -122; 207, -122 | 1320.80; 1320.76; 1320.75 | 1320.53; 1320.20; 1320.01 |
| 45, 122; 100, 122; 207, 122 | 1321.04; 1321.07; 1321.13 | 1321.00; 1320.72; 1320.21 |
| 69, 140; 150, 140; 207, 140 | 1321.08; 1321.12; 1321.15 | 1320.90; 1320.50; 1320.25 |

   A miss over 0.10 m at the origin is reported before any height is changed. With flattening off the ground falls up to 0.7 m below the walls' darkening in the east: that is right, the skirt covers it.
2. **Order:** the cab at 60 and 15 degrees at 13:00, sun under 10 degrees, dusk, night with darkening off, then on; then stills 8 to 11; straight down with the model off and on; then flattening off, cab and one close view.
3. **Count the dashes** on B's and C's south and east walls in still 1 at 15 degrees and in still 9 as `krno.md` describes, up to the row under the rim: at most 3 on each wall.
4. **Links, necks and piers in one still:** the tan within 1 L\* in the same light, day and night.
5. Sun: the targets under "Materials", each within 4 L\*. No level surface over L\* 80.
6. **At night** no band is over the brightest lit OSM window, and the bands seen from the cab are at most 3 L\* over the terminal's ten windows. Walls C\* 7 at most.
7. Ground line all round, flattening on and off: no gap, nothing floating, no bright roof picture in the passages or dark rooms.
8. Neither OSM concourse shows. The tower's own view from the cab passes again.

**Calibrations,** measured once and written into `docs/modelling/krno.md`: L\* and C\* of each paint in sun and shade; the largest miss in stills 2 to 7, in pixels, at both ends; half of all lidar returns within 0.05 m of rims and ridges; triangles, size, build time.

# Chosen here

| Item | Build |
|---|---|
| One GLB for both concourses | The drawn ground allows it, the joint wants it |
| **B's south wall between u 123 and 137** | Plain above. The crane hides u 130 to 136, but wall shows through its lattice and no dark band does; the bands do not follow an even rhythm that would ask for one |
| **A sixth band on B's south wall,** u 148.4 to 151.1, half behind the crane's boom, and a fourth door at u 79.2 | Built: read in the photo, missed in the first reading |
| B's south bay | As in the lidar of 2023; the photo shows no clear edge of it |
| C's south wall where aircraft hide it | Plain from 126 on; the band at 115.5 as on the other three long walls |
| Second band on B's east end | As on C's |
| No bridge stubs | Doors only |
| Gate box: posts, open under it | As given |
| Bays down to the ground, boxes only above the ledge | As given |
| Passage and slots on B's neck, both sides | Like C's |
| Ledge of the necks at 3.30, of the piers at T - 5.2 | The live frame has 3.5 on C's neck, but the link is built at 3.30 |
| Deck of the necks up to 0.45 m under the real one, north half of the piers up to 0.25 m over it | Against dashes |
| Two dark doors on C's south ground floor | As given |
| Bars 0.06 m and frames 0.10 m wide | As given: the photos blur both over 0.1 m |
| Hoods flush with the wall | They stand out in reality, but no photo shows how far |
| Slots without a frame | None shows in the photos, and the terminal's have none |
| **Bands and slots facing the cab lit at 0.28 warm** | As given |

# Questions for the owner

| Question | Recommended, and built | Otherwise |
|---|---|---|
| **Concourse B's south wall:** in reality the new concourse's steel hides most of it from the tower | **As photographed,** with six window bands | A blank wall |
| How awake are the concourses at night, seen from the tower? | **Bands at 0.28**, just over the terminal's windows | Dark but for the floodlit walls; or 0.40, as on the north side, which then outshines the terminal |

# UNCONFIRMED, and what is built meanwhile

| Item | Build |
|---|---|
| B's south bay since the site began | As in 2023 |
| South sides of C and of its neck | As the tables say |
| Lamps on the walls that face the cab | None |

Nothing here stops the build.
