# KSTS: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksts.md), the sizes in the briefs of the [tower](briefs/ksts-tower.md), the [terminal](briefs/ksts-terminal.md) and the [two hangars](briefs/ksts-hangars.md); what holds for every model is in [the guide](README.md).

Tower and terminal are installed, and have been seen in the app by day, in low sun, at dusk and at night, with terrain flattening on and off. So has the Vine Jet hangar. The Butler Hangar is still to be built.

## Control tower

Built by `scripts/scenery/ksts/tower.py`: 6,900 triangles, 0.6 MB, 11 materials, 3 images. It stands free: nothing is built between it and the terminal.

### Measuring the real tower

- **The lower blue band is half as high as first read.** Four solved frames show it 0.25, 0.21, 0.22 and 0.22 m high, so its foot is at 17.12 m, not 16.9. The top at 17.35 m was right.
- **Read a thin band from the original frame, column by column.** The median lightness of thirty columns, row by row, gives its two edges to half a pixel. An enlarged picture only shows that something is off.
- **The outline misses the solved photos by 0.5 to 2.5 pixels, and by 4.4 at one corner.** That is the roof rim's north corner in the walk of July 2025, where the model stands 4.0 pixels to the left and 1.9 too low. In the film of December 2026 the rim's south corner is 2.5 pixels off in one frame and its west corner 2.2 in the other.
- **The lidar agrees.** Half the returns lie within 0.01 m of the catwalk's deck, 0.02 m of the roof deck, and 0.07 m of the walls and of the rim. The walls' own returns scatter by more than that: by face the bay's median is 4.42 to 4.50 m from the axis, built at 4.47, and the ribbed sheets' 4.29 to 4.34, built at 4.32.
- **The app's ground is where the brief has it with terrain flattening on, and 0.19 m higher with it off.** From the cab it lies at 35.59 m at the axis with it on and at 35.32 m with it off. At `height` alone the eye is 19.73 and 20.00 m up; the manifest's `heightAboveGround` of 19.73 holds it there in both, 0.43 m over the sill.
- **The ground without flattening depends on where the camera stands.** From 200 m above, the same point reads 35.13 m, as in the brief. Read it from the cab, in the view it is needed for.
- **Measures that compare with the brief alone do not see a wrong brief.** Duct, cage, beacon, cabinet and louvre stood exactly where the brief had them, every gate passed, and the photos show each of them elsewhere or up to about half that size. The cage's outer edge is now held against its pixel in the photo itself.
- **Compare small parts with the photos one by one.** Lay the still's edges over the photo at five to eight times its size, and read lightness as the difference to the wall beside the part. The outline can fit while a duct is twice too wide and a louvre is a black hole.
- **Two photos can disagree about one part.** The cage reaches v 5.35, between what the film and the walk ask for. In the film its edge is then 2.0 pixels off.

### Building it

- **Aim the three boxes of a window bar by their inner faces.** The controller sees the inner face. With the boxes lined up by their middles, a bar off the middle of its side showed a step of a few pixels where two boxes meet. `Sight` puts the inner faces in one plane through the eye, and each box is as wide as its distance asks.
- **Feet of whips can show under the ceiling's edge.** At the brief's 21.75 m the lower eye saw some of them between 21 and 28 degrees up, outside every band the gates looked at. They now stand at 21.785 m, the lamp poles at 21.80, and a check casts rays from 15 to 31 degrees up.
- **Give a rail and its posts different lines.** With both 5 cm thick and on one line, every joint had faces in one plane. The posts stand 2 cm inside the rail's line and end inside it on a slant, rungs stand 2 cm outside the ladder's rails, and a whip beside a rail post stands 3 cm out of its place.
- **Two bars that touch end to end count as one shape with open edges.** Rail pieces that meet inside a post stop 0.2 mm short of each other.
- **Hold a free-standing ladder to the wall.** The ladder from the ground touched nothing. Three pairs of short brackets hold it, which no photo resolves.
- **Search for pieces that touch nothing.** A scratch job that groups overlapping shapes found the ladder. What is left on its own is meant: the twelve bars under the glass end in the open space behind the cab's wall, and the ceiling hangs on its own bars.

### Seen in the app

- **A roof deck behind a rim needs a slope for each distance.** From 40 m up the camera looks down on it at 1 degree from 1 km and at 4.6 degrees from 300 m. A side that slopes away by about as much as that draws dashes across the blue band.

  | Deck | At 1 km, square on | At 1 km, on the diagonal | At 300 m |
  |---|---|---|---|
  | Falls 0.05 m to its middle | dots at both ends | dashes on both sides | not a line, one side with dots |
  | Falls 0.10 m, as built | a dash of 7 pixels at both ends | faint, 7 L\* at most | clean |
  | Corners 0.10 m higher, falls 0.10 m | clean but for a dot | dashes, the most of all | dots |
  | Corners 0.08 m higher, falls 0.19 m | clean but for a dot | short dashes at the corner | dashes |

- **Paint what is closed in like the wall before it.** The top and edge of the ceiling's slab lie hidden behind the blue band and drew a dark dash through it. Nobody can see them, so they now have the band's paint.
- **The colours came out as worked out.** Facing the noon sun the walls measure L\* 71 to 73, 0 to 1 over the lightest OSM wall that faces the same way, and the blue band 42 and C\* 15. In low sun they measure 73 and 48. In shade the wall is at 34 to 38 and the band at 21.
- **At noon in winter the airfield face lies in raking sun.** Its wall measures L\* 56 and its band 26, under the 38 the brief expects of a sunny band. The faces turned to the sun meet the range, so the paint stays.
- **The beacon follows the light the same way:** L\* 44 and C\* 18 in sun, 28 and 15 in raking sun.
- **At night the walls measure L\* 13 with night darkening on and 31 with it off,** the cab 9 to 12 and the blue band 7. The band keeps C\* 10. Both lamps show red at 1 km from four sides.
- **Glass seen at a slant turns pale.** From bearing 172 the panes of the airfield side mirror the sky, as the photo of July 2025 shows on the same kind of face.
- **An air conditioner shows by its dark front, not by its case.** Case and pale light have nearly one tone. With the front at 0.25 of the case's light it stands 21 to 25 L\* under the pane beside it, and it is seen from 300 m.
- **Grey fittings are the pale paint, shaded.** Louvres, duct and fan at 0.70 of its light stand 10 to 16 L\* under the wall beside them, in sun and in shade. The cooler at 0.35 stands 21 under it. In `dark_gap` a louvre stood 43 under a sunlit wall and read as a hole.
- **Pale lights lie 12 L\* under the bay on the airfield face and 15 on the sunny one,** frames included.
- **A cone needs one level normal to read as a flat disc.** Lit by its own slopes, the fan's grey disc showed sixteen wedges.
- **The ladder to the roof takes about a tenth of the view toward the road.** `ROOF_LADDER` turns it off, and `--without-roof-ladder` builds, measures and installs that version.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Relief tile | `wall_ribbed` alone | Sixteen upright ribs, 3.2 m wide |
| Trim sheet, colour | `wall_plain`, `shaft_glass`, `cab_glass` | The bay with its streaks, with and without its two joints; one light of each kind; the ground row's lights and door; the cab's ramp; plain white |
| Trim sheet, light | `cab_glass` | The cab's ramp at night |
| None | the other seven | One colour each; `matt_top` has its tones in vertex colour, and so do the level joints of the ribbed sheets |

- **The ribs' slope is 0.18.** In raking sun at 300 m they swing 8 L\* from rib to rib, where 0.30 gave 14 and the photos show 5 to 7. In full sun at 45 m 2 L\* are left, and in shade half of one.

### The card picture

`scenery/KSTS/card.webp` is a still of the app with both buildings: eye at u -150, v -35 and 22 m, aimed at u -50, v 21.6 and 8 m, field of view 45 degrees, 14:30, no clouds. It is scaled from 1600 by 900 and saved as lossy WebP at quality 85.

### Still open

- **Dashes on the upper blue band from 1 km off and 40 m up,** zoomed to 10 degrees: 10 to 14 pixels over 2 L\* off it on each side, 10 at most. At 300 m, and from 5 m up, none was seen.
- **The fan's front is a little small and high.** In the walk of July 2025 its left edge lies 2.7 pixels left of the model's and its foot 3 lower. About 0.72 m across, centred at v 3.6 and 15.62 m, would fit.
- **The east whip fits two photos and not the third.** At v -3.55 it is at most 2.5 pixels off in both frames of the film, but 3.6 at its upper end in the walk's view of the terminal face. That view also puts the rim's corner 4 pixels off to the same side.
- **The cooler on the road face ends short.** In the walk its box reaches about 10 pixels farther to the terminal side than the model's.
- **The roof ladder stands without its cage,** though the photos show one. The owner decides about ladder and cage.
- **The lamps are steady,** and that the southern one still burns is not proved.
- **The satellite picture shows the real tower** as a pale patch beside the airfield face and its shadow on the road side.
- **The foot of the airfield and terminal faces is a plain bay,** since trees and a fence hide it in every photo.

## Terminal

Built by `scripts/scenery/ksts/terminal.py`: 4,874 triangles, 0.36 MB, 12 materials, 5 images. The low roofs with all their outer walls take 1,520 triangles and the two halls 880.

### Measuring the real terminal

- **Two boxes of the lidar are not on the building.** One stood before the north hall's tower-side gable, one on the main roof at u -64, v 56. The films of July 2025 and December 2026 show open air and a small vent there. The lidar was flown while the roof was a building site.
- **Look at how returns spread, not only at their highest.** In the first box they lay anywhere between 5 and 9.8 m; a real box gives one level. In the second, five returns stood over a flat deck.
- **Half the lidar returns lie within 0.02 m of both hall roofs,** 0.01 m of the ticket hall's slope, the east wing and the gate canopy, 0.03 m of the skylight, and 0.04 to 0.07 m of the main deck. The pavilion is newer than the lidar.
- **The outline misses the solved photos by 0.1 to 3.8 pixels at sixteen of eighteen points.** The point 14 pixels off in the close dusk photo was the gutter's end; the roof's own corner fits within 0.25 m. The north hall's tower-side eave is 8 pixels off in the film of December 2026, but fits in the film of July 2025.
- **A part seen over a roof is only its top.** The gable window was read as three small openings in one frame; the frame 8 s later shows it 4.6 m tall. Look at every frame that passes a part before it goes in a brief.
- **A band darker in high sun than in shade is in shadow, not painted dark.** The north hall's roof edge is near the roof's grey in July and lighter than the lapped wall in December.
- **The slat screens reach the canopy.** In the film they look half as high, because the canopy shades their upper half.

### Building it

- **Draw all flat roofs as one shape** made of fields seen from above, with upright steps between them. No roof then runs on hidden behind a wall. Two fields whose heights cross along an edge stop the build: put a corner where they meet.
- **Give every edge the corners that lie on it.** `Shell` takes flat faces and does so itself, so walls with cells and roofs with breaks join without open edges.
- **Take a face's normal and its winding from its largest triangle.** A sliver's own normal is noise, and turned a few triangles inside out.
- **A cell that ends under a sloping head needs its own piece of wall,** or it is cut wrongly at the slope. One that runs up to the roof, as the glazed gable and the louvred window do, needs none: give it a head above the roof.

### Seen in the app

- **A deck behind a rim has to fall by 3 degrees.** From 1 km off and 40 m up, a fall of 0.05 m over 2 m drew dashes through the lapped wall. A fall of 0.13 m over 2.4 m removed them.
- **A rim's top that falls inward by 9.5 degrees draws no dashes; shading it does not help.** Level tops, shaded to 0.80, drew a broken line along the lapped wall's head on bearings 230 and 290. With a fall of 0.10 m over 0.6 m it is gone at 1 km and at 300 m.
- **Once the rim is right, look for the next edge behind it.** Two short dashes were left. One came from the main deck, which rose again to its full height at the upstand 15 m behind the rim; the other from the lane, which began level 0.6 m behind the brown panel. The deck now stays low, and the lane falls and comes back over 10 m.
- **A drawing of matt slats in a glass material mirrors the sky.** In glass the louvre row measured C\* 1 to 2 where the film shows 11.
- **Matt paint turns grey at a slant too.** The louvres are seen at about 13 degrees to the wall, and in `slat_brown` with reflection 1 they measured C\* 6 on the apron and 3 from the cab. Reflection 0.5 gave 8.5 and 6.
- **Clear glass turns white-blue at 2 degrees to the wall, whatever is drawn on it.** From 300 m square on to the front, the courtyard windows beside the brown panel measure L\* 70.
- **Seams need colour as well as relief.** The relief alone gave 1 to 3 L\* of contrast; a line 0.06 m wide at 0.40 of the light gives 16 in the zoomed view from the cab, with no crawl between two stills 0.5 m apart and no false stripes at 300 m or 1 km.
- **Ground at the origin:** 35.52 m with terrain flattening on and 34.98 m with it off, as in the brief. No gap shows on the airfield, road and tower sides either way; the fabric hall hides the foot of the north side.

| Part, by day | L\* and C\* measured | Brief |
|---|---|---|
| Hall roofs in sun, between the seams | 36 to 45, C\* 2 to 3; seams 21 from the cab, zoomed | 36 to 46, under 4 |
| Ribbed gable; lapped wall | 52 to 54, C\* 7; 52 to 53 | 45 to 54, 7 to 12; 45 to 56 |
| Tower-side wall | 60 to 61, C\* 5 to 6.5 | 50 to 62, 6 to 12 |
| Hung canopy's front; roof plant | 61 to 66, C\* 3 to 4; 59, C\* 1 | warm, C\* under 8 |
| Louvre row, tower side; louvred window | 24 to 25, C\* 6 to 8.5; 25 to 31, C\* 7 to 9 | 22 to 38, C\* 8 and more; 20 to 35 |
| Brown panel; low wall | 29 to 30, C\* 16; 63 | 22 to 32, 14 to 24; 58 to 68 |
| White roofs; skylight | 65 to 67; 48 to 57, C\* 9 | 64 to 76; 44 to 60, 5 to 13 |
| Glass, gable; north hall's shaded east row; its airfield row | 18; 10 to 14; 20 | 12 to 35, the east row from 10 |

- **Three paints were changed once after stills:** `roof_dark` to `#848584`, since the sky made it too blue, `wall_plain` to `#B3AB9C`, which was too warm at night, and `slat_brown`'s reflection to 0.5.
- **At night with darkening on:** white roofs L\* 17, plain walls 8 to 10 with C\* 6 to 7, ribbed walls 9 with C\* 7.6, skylight 28, unlit panes 2. Lit panes measure 53 to 60 from the cab and the apron and the pavilion 67; lit OSM windows reach 84 to 90.

### Still open

- **The seams fade by 300 m:** 1 L\* of contrast square on from 5 m up, where the films still show them at 100 to 200 m.
- **A few pale dots are left along the ticket hall's north rim** from 1 km off on bearing 290, 40 m up. The lapped wall's head and the brown panel are clean.
- **The louvre row is still greyer than in the film from the cab:** C\* 6 against 11.
- **The louvred window's place along the gable is good to about 0.5 m;** two frames disagree.
- **The courtyard windows mirror the sky from the airfield,** where the film of July 2025 shows them dark.
- **The airfield side at night is a guess,** and so are the dark bays: no photo shows them.
- **When the walkway canopy stands,** look at the gate canopy, the low wall and the slat screens again.

## Vine Jet hangar

Built by `scripts/scenery/ksts/vine_jet_hangar.py`: 2,996 triangles, 0.19 MB, 11 materials, 3 images. The hall with its door takes 824 triangles, the north wing 762, shed and link 510, awnings and lamps 464, the solar rows 156, the south wing 148 and three posts 132. A build with its measures takes about 5 s.

### Measuring the real hangar

- **A part hidden in one frame shows in another.** The brief had a plain wall behind the bushes; the walk shows a recessed glass front with a door 16 seconds earlier, from farther off. Look at every frame of a walk before a part is called hidden.
- **Ground returns under a roof show an open ground floor.** The lidar lies at the ground in to v 27.2 under a storey whose wall stands at v 29.4. A plan of the returns, coloured by height, shows it at a glance.
- **Check a solved camera at the far end of the building.** Those of the views V2 and V3 fit the roof's corners within 3 pixels and miss the southern door leaf by 11 and 14. Solved again with all six leaves and the shed among their points, both fit everything within 6 pixels, so the leaves are right.
- **The camera of view V4 missed the wing's far corner by 49 pixels.** Its points all lay to the right. With both road corners among them it fits within 5 pixels.

  | Frame of the walk | Eye | Yaw, pitch, roll | Focal length |
  |---|---|---|---|
  | 252 s, V2 | -55.42, 87.34, 1.51 | -66.06, 1.03, -0.02 | 1754 |
  | 266 s, V3 | -49.59, 68.85, 1.51 | -74.37, 1.27, -0.32 | 1714 |
  | 280 s, V4 | -36.83, 59.93, 1.35 | -25.97, 1.12, -0.18 | 1760 |

- **Lamps, awnings and posts were up to 1.3 m or two thirds off,** though every gate passed: lamps moved by 0.6 and 1.3 m, awnings 3.25 m wide and not 3.8, posts 0.12 m and not 0.20. The model's edges drawn over the photo at three to four times its size showed each one.
- **The end returns of a small part give its width.** The awnings' outermost returns lie 3.2 to 3.5 m apart on the north side, and two photos give 3.1 and 3.2.
- **The outline misses the solved photos by 0.8 to 4.2 pixels at twelve corners,** with the brief's own cameras.
- **Half the lidar returns lie within 0.01 m of the hall's north slope and of the north wing's roof,** 0.03 m of the south slope with its solar rows, 0.01 m of the south wing and 0.02 m of the shed.
- **The NAIP photo of 2024 bears out the plan.** The whole roof lies about 0.6 m to the back and 0.5 m to the road in it, as a roof 10 to 14 m high leans; less that, skylights and solar rows are within 0.5 m. The dark rows look about 1.1 m wide there; the lidar has them 1.5 to 1.65 m wide. A blurred photo gives a panel's place, not its width.
- **Read a small part's tone as its share of the light of the wall beside it, in two frames.** Awnings came out at 0.21 to 0.26, not the 0.37 of the first paint, lamp boxes at 0.02 to 0.05 and the shed's corner strips at 0.05. The three had one grey in the brief.
- **What is smooth and what is ribbed shows in the frame from farthest off.** At 236 s of the walk the west part's upper storey is ribbed only from the wing to u 0.75.

### Building it

- **Make a door part of the wall's own shape.** The front turns in at the jambs, runs along the head and over the floor to the leaves. Nothing lies hidden behind the front, and the floor needs no edge of its own.
- **One plane for the head's underside is enough.** It climbs 0.10 m to the farthest leaf, so the nearer leaves meet it a little lower. Six planes would leave slivers 4 cm high between them.
- **Let a soffit follow the roof's slope.** The wall then ends at one height below the roof everywhere, and soffits of eaves and gables meet at the corner without a gap. At the eaves they climb 0.09 to 0.13 m instead of 0.05.
- **Slope the top of a post that ends inside a roof.** A level top 0.15 m behind the glass was found by `hidden_levels`; one that falls inward at 17 degrees is not.
- **Undersides need steps too.** Posts and link end 0.03 m above the skirt's foot, or their undersides lie in one plane with the wing's.
- **An awning with a lip is one shape,** its underside a U round the box: no faces in one plane, and the outline stays.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Relief tile, 4.93 m wide | `cream_ribbed`, `grey_ribbed` | Sixteen high ribs, with two low ones in each pan, as the close frame of the walk shows them; steepest slope 0.25 |
| Pane sheet, colour | `shop_glass` | Five bays of three panes with half a frame round each |
| Pane sheet, light | `shop_glass` | The same, two of its five bays at half, from head to foot; frames black |

- **One sheet serves bays of 1.0 to 1.45 m and three sets of level bars.** Each pane of the wall shows one pane of the sheet, stretched over it, so frames come out 0.06 to 0.085 m wide. A bay that is cut in two keeps its picture, since the place on the sheet comes from the bay and not from the face.
- **The recess glows at half without an image of its own:** it shows only the bays that are at half on the sheet.
- **Ribs whose slopes cancel average to flat.** No stripe or false wave was seen at 300 m or 1 km.

### Seen in the app

- **Steps between door leaves do not show from the north or from the front.** They face south, and buildings cast no shadow by default: in the first stills the door could not be told from the wall. A dark line down each leaf's southern edge, leaves at 0.93 and soft shade under the head brought it back from the cab, at 300 m and at 1 km.
- **Ground at the origin:** 35.36 m with terrain flattening on and 34.54 m with it off, as in the brief. No gap shows on any side either way, and nothing pale shows under the door.
- **The satellite picture's own roof shows as a pale strip** 3 to 5 m wide before the door. It stays.
- **Half-lit panes scattered over all rows read as a chessboard;** dim whole bays.
- **A floor at a tenth of white draws a black line under a door 36 m wide,** seen to 1 km. The photo shows none.

| Part, by day | L\* and C\* measured | Brief |
|---|---|---|
| Cream walls, sun | 66 to 69, C\* 4.4 to 5.0 | 60 to 68, 4 to 8 |
| Cream walls, shade; front in raking sun | 34 to 35, C\* 1.4 to 1.8; 46 | 32 to 44 |
| Hall roof, sunny and other slope; wing roofs | 72 and 63; 53 | 64 to 72; 50 to 58 |
| Ribbed band, low sun; shade | 41, C\* 6; 23 to 26 | 32 to 42; 14 to 26 |
| Smooth grey wall, low sun; shade | 44; 22 to 30 | 34 to 44 |
| Shop glass from the cab; from the road | 10 to 12; 14 to 16 | 8 to 35 |
| Frames of the shop glass from the cab | 45 | 42 to 52 |
| Head's underside, and the wall over it (view V3) | 47; 52 | 47 to 54, at most 6 under the wall |
| Floor before the door from the cab; its front from 300 m and 1 km | 30; 25 | 26 to 30; at least 24 |
| Shed's roof and its lines from the cab, noon; low sun | 58 and 50; 48 and 40 | lines 4 to 10 under the sheet |
| Solar rows | 19 | 14 to 26 |

- **Cream, greys and the glass' foot were changed after stills:** cream and grey stood 2 to 4 L\* over their range in full sun. The cream was then made a little weaker for the night, where the leaves stood over C\* 7; its lightness did not move.
- **An underside seen at a flat angle shows more sky than paint.** From tone 0.60 to 1.0 the head's underside rose by 4 L\* only and stayed 6 under the wall. A paler paint in the wall's tint gave 2 more; it is still slightly blue, where the photo has it cream.
- **The darkening at the ground takes a low front with it.** A front 0.3 m high at tone 0.45 measured 22 from 300 m, at 0.55 it measures 25.
- **Lines on a small roof can be strips of the roof itself:** 24 lines cost 288 triangles, no image and no relief. They read from the cab and make no dots at 1 km. At a flat angle, from 300 m or from beside the shed, they melt into a faint fine grain.
- **In low sun the front stands 7 L\* over the lightest OSM wall that faces the same way.** No roof passes L\* 72.
- **At night the cream walls measure L\* 27 with night darkening off and 13 with it on,** C\* 5.4 to 5.8, the leaves 5.9 to 6.0; the roof 38 and 17, the grey band 10 and 4. Lit panes measure 58 at most, those of the nearest OSM building 64 to 92.
- **Dusk is short.** At the end of December the glass glows at 17:00 already, under a black sky.

### Still open

- **The recess is partly a guess:** its uprights are good to 0.3 m, and what stands west of u -1.2 is hidden by the bush.
- **The cream is still slightly warm at night,** under the guide's limit.
- **The hall's roof is plain;** no view from the ground shows lines on it.
- **The solar rows are closed blocks,** heavier than the real panels. They show from the air only.
- **The shed's pale roof edge breaks into dots at 3 km,** zoomed to 15 degrees.
- **The night is a guess:** no photo shows it.
