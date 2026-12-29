# KLAX: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/klax.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/klax/tower.py`: 17,100 triangles, 1.3 MB, 12 materials with the second glass, 5 images. The sheet's strip `white` (136 pixels high) holds one plain colour and has room for a drawing.

### Measuring the real tower

- **Two numbers for one edge: work out which one the photo has before building.** The first brief gave the gable's foot as 65.9 m at the corners and 64.9 m in the middle. With the camera of the February 2007 photo, the change of tone right across the gable lies at 65.9 m, so the soffit is one level curve from face to face.
- **How deep a slot is can be read from below.** In the October 2008 photo the slot's front edge and the top of the glass at its back lie 34 pixels apart (of 2592). At 65.7 m that is 1.75 m of ceiling: the slot runs back to the shaft, not 0.6 m.
- **Ask the raw lidar about a place where two roofs meet.** A grid of medians over the crossing showed the east-west vault standing 0.75 m above the other one at the north and south edges, which neither the dossier's table nor the first brief had. The dark lens in the 2008 photo and the dark strip in the 2026 aerial are that step.
- **A flat drawing on a wall can be read square on from a slanting photo.** With the solved camera, every point of the oval's plane was looked up in the July 2019 photo. The result is a front view from which the wires were traced in metres. The wires seem to stand proud of the wall: the photo's mesh sits about 0.4 m left and 0.65 m high of the plate and was moved back.
- **Lay the outline still over its photo as a red line,** cut out of the silhouette still. It showed at one look that body, vault, struts and cab were right within a few pixels, and that the upper balconies were 0.65 m too deep.
- The October 2008 camera puts the cab about 0.4 m too far west against its photo while the body's edges fit. The other two solved cameras agree with the model, so the cab stayed on the axis.

### Building it

- **A leaning body with a curved foot is one relief, bent afterwards.** `relief` in `common/mesh.py` draws an upright block with straight rows, and `bend` moves each point: the gables lean, the foot takes the soffit's curve and the head the roof's. Recesses, windows and louvres need no special case, and no edge stays open. The two blocks of the base use the same trick to reach up to their round roofs.
- **Points come back from Blender's triangulation as 32-bit numbers.** A height looked up by a rounded coordinate was never found until the coordinate was turned into an ordinary number first; every cap came out as a separate flat sheet.
- **A cap hidden under a thin roof sags on purpose.** Only its rim follows the roof, 8 cm down; its inside points lie metres lower, so no triangle can come out through the roof.
- **A roof cut at a coincidence.** A step whose place fell 3 mm from a regular one made two sliver faces with no area. The number of steps along the vault is chosen to avoid it.
- **Look over the ribs at 1 km twice, 1 m apart.** Sixteen ribs to a 512 pixel tile do not crawl.

### In the app

- **A hidden level face near an outer wall comes through it as a row of dashes.** The dark ceiling, 5 cm behind the fascia, showed from 300 m and from 1 km. Seen nearly edge-on, such a face seems to get a depth wrong by a metre or more at its rim (the cause is worked out, not proved; moving it back 10 cm did not help).

  A rim 0.35 m back, from which both faces of the slab rise steeply before they go level, left a few specks at 250 m and 1 km; 0.60 m leaves two or three at 250 and 300 m, and none seen at 1 km. The lower balcony's floor did the same 0.12 m behind its fascia, and is clean at 0.45 m.
- **A curve's smooth normals must not be taken past its ends.** The bay's curve is constant outside its table, so the slope there came out level, and head and foot of the glass mirrored a low sun as white bands of L* 96 to 98. With the slope held to the range 57 to 64 m the same glass stays under L* 57.
- **A light line one pixel wide on the vault's edge, straight below the cab's corner,** shows at 300 m in low sun, 4 to 5 L* lighter than the edge. Raising the hidden foot of the cab's band by 0.6 to 0.9 m shortened it from 9 pixels to 7 and did not remove it, so the band seems to be part of the cause, not proved.
- **A round lip on a roof's edge belongs to the roof's own shape.** As a tube laid into the slab, its hidden back came through the roof in the same way. Drawn as a bead between roof and end face, it does not.
- **Two roofs that run into each other need an edge between them.** Where hood and vault met at the same height, their facets took turns and the line was wavy from the controller's eye. The hood now stands 4 cm proud.
- **A dark satin wall reflects more light than its paint.** The body's `#6A6D6E` at roughness 0.50 measured L* 39 on the sunlit south face, where the sum in the look guide gives 26. `#656666` at 0.75 gives 32 in full sun, 25 in low sun and 6 in shade.
- **The ground the app draws is where the brief worked it out:** 34.17 m above sea level at the tower with terrain flattening on, against 34.15 m. The manifest's `heightAboveGround` holds the eye at 78.86 m in the model with flattening on and off; until the app knows the ground, `height` 74.9 puts it at 78.83 m with flattening on and 80.03 with it off (worked out, not measured). Both lie between sill and window heads.
- **Render a still at the app's own time.** `scene.render()` without a time draws the sun of this minute; `scene.render(viewer.clock.currentTime)` draws the hour that is set.
- **Glass changes colour from one load of the app to the next,** between green and blue, because the sky it reflects is made when the app starts. Compare two builds on more than one load.

### Still open

- Whether the red lamps flash, and what whips and dishes stand there today.
- The ground storey, and the walls under the saddle roof: no photo shows them.
- The light line on the vault's edge, and the last specks on the cab's fascia (see "In the app").
- Unlit bay glass and skylights are dark teal at night (L* 8 to 10, C* 9 to 10) since the glass took the stronger blue-green its daylight needs.

## Tower cab

Finished after its [brief](briefs/klax-cab.md) and installed as `cab.glb`, with Los Angeles at version 1.1.0; the tower has its [new eye and second glass](#eye-and-second-glass). Built by `scripts/scenery/klax/cab_cut.py` and `scripts/scenery/klax/cab.py`; [the guide](README.md#bringing-in-another-authors-tower-cab) says how a cab is brought in, and the pages of [Oakland](koak.md#tower-cab) and [San Jose](ksjc.md#tower-cab) hold what earlier ones taught. Tower cab by DN.

### What stands

- **Built anew:** sill, lining, ceiling with its closing strip, the stair's floor, the plates round the sink's hole, the post and the collar of each chair, every screen with its housing and what it stands on, and all of the author's things but those of the next two lines.
- **DN's, cut to their budget:** chairs, desk telephone, sink, coffee machine, extinguisher, binoculars, light gun.
- **DN's as they are, in plain paints:** both carpets, desks, counter, fronts, the stair with the gate before it, wall clock, paper tray, strip holders, blue bin.
- **By the shared functions:** chairs, lamps, office monitors, radar keyboards, the white keyboard, the plates that carry a photo. By `cab.py` alone: doors, jack plates, surface keyboards with their ball pads, computer keyboards and mice, printers, wind shear boxes, rack, toaster oven, white coffee machine, microwave and all small things.
- **Three tables in `cab_cut.py` hold the groups.** `TO_REBUILD` and `TO_REBUILD_LAST` name what is built anew and goes whole, before one looks what can be seen; `KEPT` names what stays. The first box that holds a piece wins, so small things have tight boxes and the wide ones, tracks, stands and doors, are asked last. A rebuilt group keeps its boxes there, or its pieces would fall to the room.
- **All of DN's that moves is moved in `cab_cut.py`:** the wall clock takes the dark screen's place, and `LET_DOWN` brings telephone, a strip holder and the light gun down to the desk.
- **One table for a thing's place,** with its middle in the plan and the bearing it is read from. `standing` puts it on the highest desk under it; builder, gate 13 and near still read the same row. What hangs on a wall goes by `on_wall`: the wall's bearing, how far out, how far to the left, how high.
- **`CUPBOARDS` places every door:** twenty cupboards, each with a tall door on the left and a short one on the right, but for one whose tall door is hidden behind its neighbour. `DOORS` has the shape of each kind.
- **One table for a screen's place.** `MONITORS`, `VOICES`, `WINDS` and `RANGES` hold middle, bearing and lean; housing, picture, stand, near still and gates all read them. `HOUSINGS` has the shape of each kind, `STANDS` what each kind stands on, with a row by name for one that stands otherwise.
- **The height of a desk is asked, never written down.** `Desks` shoots a ray onto the finished room, and a foot goes down to the lowest desk under its plate: the window desks have a step of 0.10 m between their front and their rear part, and several screens stand over it. What spans the step, a keyboard and a printer, has a block under the part that hangs over.
- **The stills draw the installed tower,** and the gate on our roofs reads the same file. `--tower` names another, which has to lie in the folder of `--out` to reach the builder.
- **`cab-bare.glb`** is the room without its devices, for the gate on the sight over the desks: here a device stands before every one of them.

### Pictures, paint and light

- **`cab_cut.py` writes `cab-photos.npz` beside the cut:** the seven kept photos, by their number. `PHOTOS` says which part of each is used, whether it is stored mirrored and what is painted over. `READ` in `cab.py` is the list that gate 15 holds them against.
- **One photo is stored with its foot at the top,** that of the visual range. `UPSIDE_DOWN` in `cab.py` names it, since the shared `kept_photo` turns left and right alone. Its boxes in `PHOTOS` count in the picture as it is stored.
- **`PLACES` says where each picture lies in its sheet:** `pictures`, a JPEG with six photos, the keys of the radar keyboard and two papers, and `screens`, with the wind display from the seventh. Drawing, texture corners and gates all read that one table.
- **Drawn by `cab.py`:** radar, surface, taxi, strips, flow, weather, cameras, the wind shear's lines, the keys of the radar keyboard, both papers, granite. By `common/cab_screens.py`: information, scales, clearance and desk screen, voice panel, clock, the visual range's digits, the printer's window, carpet and ceiling.
- **`RUNWAYS` draws every map** and is asked by the gate on the free runways too. `draw_field` puts taxiways and terminals round it for the surface and the taxi screens.
- **Every monitor image is square and no screen is.** `shape_of` gives how many times as wide as high the screens of a kind are; maps, rings, dots and rain are drawn narrower by it and come out true.
- **The strip screens' black border is in their picture,** 0.010 m wide, since they have no frame.
- **`calmed` holds the kept photos to the room:** chroma at most 34, and what is lighter than L\* 55 drawn together to under 78.
- **`covered` lays the tiles.** Granite on an upright face is laid upright. The shared `laid` runs its pictures along Y, and on a face that looks along Y all corners would fall on one spot of the picture.
- **`shade` darkens the room as if nothing flat lay on it,** see `FLAT_THINGS`.
- **What glows:** the forty-four monitors and `screens`. Lamps, light panels and the lit keys of the photos are off.
- **`cab_paints.json`** holds the paints of the painted materials for gate 14.

### Installing it

- **`tower.py --no-build --install` first, then `cab.py --no-build --install`,** each on the GLB that was measured. No other script of this airport names a version, so `OTHERS_VERSION` is the 1.0.0 a manifest starts with.
- **Cab and tower share one origin,** so the cab's entry repeats the tower's latitude and longitude digit for digit. If either is ever moved, both get eight decimals of a degree: with six, Monterey's cab stood centimetres off its tower.
- **All near stills with 128 samples do not fit into twenty minutes:** run `14_` and `15_` with fewer samples in runs of their own. A still takes 2 to 15 seconds.

### Seen in the app

- **The eye stands 78.86 m over the tower's origin with flattening on and off:** 77.142 against -1.718 m on the ellipsoid, and 75.934 against -2.926. The cab goes with it.
- **To look at one thing from close by,** a point's `heightM` is 75.382 plus its Z with flattening on.
- **The stair's floor drew a row of dots on the tower's wall from outside,** at 40 m on bearings 110, 200 and 290. It lay level and ended 4 cm behind that wall. Its level part ends at a 4.66 now, and a rim rises from there to the lining, turned away from whoever stands outside.
- **The rim has to be steep.** From a 4.40 it rose by 13 degrees and still drew fine dots on the sides seen aslant; from 4.66 it rises by 27 and draws none in the same stills.
- **From bearing 263, 60 m off, two or three faint short lines are left on the wall under the glass.** One sees them in the still enlarged three times. They were not traced to a face.
- **The panel before the stair has a paint in the file that nothing else in the room has.** As `PALE` it measured 50 at noon, too dark for a stair wall; in `#B4B9BC` it has 57 in shade and 74 in the sun. `STAIR` does not paint it.
- **Before changing a paint, ask which face one looks at.** The wall under the sill on bearing 308 was taken for the lining. A new paint for the lining changed nothing in the still: DN's own wall stands before it.
- **The surface screens' ground, `#4F576D`, has L\* 29 at night and 32 to 35 at noon,** where the information screens have 66 and the screens' own blue terminals 43. Two of these screens stand 1.5 m from the eye and are the largest light area there: in still 1b at night one gives a quarter of the picture's light. With `#77809A`, L\* 49, it gives nearly half and leads before the information screens.
- **The slats read in both views.** From the eye there is a dark line under each; from steeply above the line is hidden, and one sees the pale hood itself.
- **The thresholds of 25R and 24L are free,** the first between the information screen and the clock, the second to the left of the radar on 13. That radar stands 0.27 m to the right of DN's place, where it hid the threshold. The voice screen on 8 still hides the middle of 24L at 50 and 60 m and its near edge at 60 m.
- **What the radar on 13 pays for it:** from the eye the surface screen on 20 covers a hundredth of its picture, from 0.8 m before its keyboard a twentieth, and from 0.6 m straight before it half.
- **The cab throws no shadow of its own on the ground,** with "Aircraft Shadows Only" on or off, and no bright line shows at sill, posts or ceiling. The sill's bevel holds steady in two stills 0.02 m apart.
- **A joint on the counter's end beside the stair, 0.76 m up, is drawn in dashes.** It shows from beside the stair, 3 m from the controller's place.

Medians of patches at 12:00 and 22:00 in late December under a clear sky, night darkening at 0.7 and off:

| Surface | Noon, L\* | Asked | Night, L\* | Asked | Darkening off |
|---|---|---|---|---|---|
| Desk tops | 35 to 37, 42 in the sun on the middle desk, 45 to 52 looking south | 23 to 53 | 4.8 to 5.2 | 3 to 12 | 6.6 to 7.4 |
| Their edges | 23.6 to 25.5 | 23 to 42 | 3.8 | 3 to 12 | 5.2 |
| Sill | 35 to 37 | 23 to 42 | 4.8 to 4.9 | 3 to 12 | 6.6 to 6.9 |
| Cupboards, fronts, DN's walls | 40 to 42 in shade, 52 to 58 in the sun | 32 to 58 | 7.6 to 8.5 | 5 to 14 | 11.5 to 12.6 |
| Carpet | 15 to 16 | 12 to 26 | 3.4 to 3.5 | 2 to 8 | 4.2 |
| Panel before the stair | 57 in shade, 74 in the sun | 46 to 75 | 16 | 8 to 20 | 22 |
| Ceiling | 18 | 8 to 22 | 2.0 | 2 to 8 | 2.6 |
| Lightest part of a screen | 67 | 60 to 70 | 66 | 60 to 70 | 66 |
| White tops: voice screens, tray, pad | 64 to 66 | none | 16 to 17 | none | 23 to 24 |
| White keyboard; cream plates | 52; 50 to 51 | none | 12; 15 | none | 17; 20 |

- **Lining and rear desks were not measured apart:** the lining is hidden from every place the stills stand in.
- **The white tops are as light as a screen at noon** and far darker at night. The apron outside has 67, the brown grass 44.
- **Fifty-one materials cost next to nothing.** Beside Oakland's cab, at 1920 by 1080 and uncapped, both hold the display's 60 frames: median 16.6 ms, 95th percentile 17.8. Work on the processor is 2.0 to 2.1 ms a frame against 1.9, on the graphics card 0.95 to 0.97 against 0.66 to 0.71. Without the cab Los Angeles' own scene already takes 0.86 to 0.88 there.

### What the shapes rest on

- **The six raised rows of a surface keyboard,** `SURFACE_ROWS`, carry the photo from above, as do the radar keys, whose rows are spread evenly over their picture. The raised keys and knobs of the rack's units, in `RACK_PANELS`, stand where DN's stood in front of his photos. All cover their own picture.
- **"computer keys" serves two shapes:** the whole top of five keyboards, and the raised plate of the blue one, which is a little deeper.
- **The wind shear's picture is one field** over both parts of DN's screen: left the runway, right the numbers.
- **The radar keyboard on bearing 13 lies half under its monitor,** turned to its reader and not to the monitor, as DN has it.
- **The voice screen on bearing 253 stands on the clearance rack:** `RACK_TOP` is that one's height.
- **`JOINED` takes the jack plates, their labels, three switch plates and three papers from the desk,** face by face, since they are one piece with it in the file. A plate's own frame has the desk's paint: there only faces under 0.06 m are taken.
- **Each chair has about 9,600 triangles where the brief has 7,500.** Seat, back and foot ring are rounded as at Monterey. The reserve of 14,000 covers it.
- **Three tracks lie against the ceiling.** Raised by 0.09 m the one at X -3.63 would lie over it. One of the three is not in DN's file, though five of his lamps hang along its line.
- **The gate before the stair ends 0.07 m over the carpet.** That is DN's, and the dark line under it is the stair.

### What the cut taught

- **A thing's box may take in its neighbour's parts and shift its measure.** The place of the chair on bearing 126 had been read from a box that also held slats of the doors behind it, and came out 0.4 m off. The foot ring alone, found by its number of triangles and its size, gives all six.
- **Seat, shell and cushion of these chairs have one paint.** `build_chairs` tells the cushion by its paint, so the cut gives cushion and shell colours of their own, and `cab.py` paints one step of blue apart.
- **`build_chairs` takes the shell's lower corners for the seat,** since they too lie under 0.71 m, and rounds them apart from the rest of the shell. That leaves a hole at each corner, which shows as a dark sickle from the eye on the chair below it. `WithoutCorners` in `cab.py` keeps these faces from it, and `build_all_chairs` adds them as they are. The other cabs use the same function; whether they have the hole was not checked.
- **Cut the room along a grid instead of halving its long edges.** DN's flat faces come in slivers, and `halved` splits each again: the room had 16,700 triangles. `on_grid` puts flat faces together and cuts them along planes 0.5 m apart, which cut both faces at an edge alike: 7,300, evenly shaded.
- **Faces read by `dissolve_limit` need their normals first.** On a new `bmesh` nothing is dissolved until `normal_update` has run.
- **The ends of his shades hang behind the desks as thin dark rods,** in two paints that also belong to the ceiling's edge. One of them is also an air grille in the wall by the extinguisher, under 0.56 m, and that stays.
- **His window desks have white backs,** which only somebody outside sees, and in the sun they were the lightest thing behind the glass. They have the desks' paint.

### What rebuilding the screens taught

- **A gap measured straight down is a gap to the desk, not to what lies on it.** Let down by the measured gap, five monitors and a voice screen stood in the keyboards, the pad and the clipboard under them: DN had hung them there for that reason. Cross every new device with every old one before looking at a still; from the eye it looked right.
- **Ask what a housing hides behind it.** A stand that is right for one monitor pierced a keyboard under another, and a post went through the screen before it. Posts stand 0.10 m and more behind such a picture, with an arm.
- **A leaning screen's place holds for its middle only.** DN's roll of up to 4.5 degrees had one corner on the desk. Built level, the same middle leaves the lower edge up to 20 mm over it, which the foot has to fill.
- **A pole may belong to the room or to its neighbour's group.** One was one piece with the desk and in the room's own paint, one lay in the box of the strip printer. Look over the tops of the new screens for stubs.
- **A place read off a picture may be off from the housing.** The brief's middle of a visual range panel had been let down already, though its table asks for a block: the two rows were compared in the panel's own axes.
- **The gate that looks at a monitor from half a metre meets what stands before it.** Five of these have a strip screen, the telephone or another monitor nearer than that. `CROWDED` says from how near each of them is asked: 0.2 m for four, 0.06 m for the radar on 13. `Nearer` leaves the rest as they are.
- **A count of points along a runway passes with the threshold hidden.** `gate_threshold` asks the first 60 m of 24L for themselves, at both edges and the middle.
- **A device that moves takes its post into what lies on the desk.** Moved as it was, the radar on 13 stood with its post in the radar keyboard at every place from 0.05 m on. Its arm is 0.33 m long, so the post stands between the keyboard and the desk's back edge, and its plate is narrower than a usual one: 0.015 m clear of the first and 0.006 m of the second.

### What rebuilding the rest taught

- **Look at the author's thing before believing its name.** What was called a metal board is a microwave, one light gun was the ball of a mouse with a ball on top, and nineteen doors were nineteen pairs and a single one. A flat lit picture of the cut arrays, drawn on this PC in two seconds, shows each group alone and from any side.
- **Fit the plan of a keyboard instead of reading its bearing.** The narrowest rectangle round its corners gives middle and bearing to a tenth of a degree. The bearing in the brief was off by up to 74 degrees for the one that lies under its monitor.
- **A thing over the desk may lie on another thing.** Let down onto the desk, DN's printer drove its chute through the keyboard the chute had lain on. Cross each thing with its neighbours after letting it down.
- **Ask for the highest desk under a thing, and look what the lowest is.** Where the two differ by the step, the thing hangs over. A keyboard, a pad and a strip holder did so by 0.10 m and looked right from the eye.
- **Plates and papers that are one piece with the desk leave holes in it.** The new plate has to stand before the hole and be larger, and the height of the desk is asked beside a paper, not under it: there the ray falls through.
- **A corner of a flat door under a slat is black.** Cut evenly, each door had two dark clouds. `DOOR_GRID` cuts between the slats, and `shade` takes the room's shading as if nothing flat lay on it.
- **A hood 7 mm deep in the paint of its door is not seen.** Once the dark clouds were gone, so were the slats: the light in the cab is nearly even. Their lower face has the paint of an opening now, `SLAT_UNDER`, and the rows read from the eye.
- **A joint round a door is a line before its front, not a gap.** Let in by the door's thickness, half of it hides from the eye and breaks into dashes, as at San Jose.
- **White in a joint between two desks is the end of a desk.** From the eye it draws a bright line across dark granite; `EDGES` gives it the desks' paint.

### What painting taught

- **The brief's white was the lightest thing in the room.** Held to its rows, the voice screens' boxes and the white keyboard stood before every screen, as San Jose's copier did. `WHITE` and `CREAM` are about 15 L\* darker, and now a screen is what one sees first.
- **A kept photo is a paint too.** Its white and lit keys are lighter and more vivid than anything the paints may be, and next to plain green keys at C\* 26 the photo's own had drawn the eye. `calmed` treats all of them alike.
- **The limit of a screen holds for each channel.** A blue or an orange from a brief may pass `#A8A8A4` in one of them alone; gate 12 finds it. Darken the whole colour, or its hue shifts.
- **Two bands of flecks look like granite, one looks like worms.** The second is about three times as coarse, with a little less weight.
- **Patches of rain from noise need a mask that multiplies it.** Added to the noise, the mask left specks all over the map.
- **A new plate must cover the whole hole of the old one.** Beside the long jack plates 5 mm of DN's hole stayed open, and from half a metre daylight stood in it. While the pictures were plain it had not been noticed. The plate is 6 mm longer now.
- **Enlarge the glass head in the stills from outside.** The closing strip ended 10 mm under it, and on the short sides a slit of sky showed as white dashes from 300 m and as a line from 40 m. The strip ends 4 mm over the head now, behind our header. From inside nothing changes: over the glass one sees the same sky.
- **Letters stay readable on the photos of keyboards and panels.** They name keys, no maker and no person.

### Proving the gates

- `cab.py --one-bright-pixel` makes one pixel of the wind display lighter than is allowed: gate 12 fails, and only its row on the lightest pixel.
- `cab_cut.py --also-open` with the number of any other picture, then `cab.py`: the first row of gate 15 fails. Nothing of that picture is kept. Take a plain one such as 99, never 689.
- `cab.py --leave-out-a-lamp`: gate 13 finds one lamp too few.
- `cab.py --one-door-too-many` lays the slats of a tall door over another's: gate 3 fails, and only the doors' row.
- `cab_cut.py --leave-out-swap`, then `cab.py`: gate 5 fails.
- `cab.py --leave-out-sill-side` leaves out sill and lining on bearing 308, the one side no desk hides: the last row of gate 6 fails. The rays from 14 degrees down pass without the sill, since they meet DN's own wall behind it; `gate_sill` asks from 11.8, where only the sill lies.
- `cab.py --share-a-monitor-material` gives one monitor its neighbour's: gate 11 fails.
- `cab.py --raise-a-stacked-screen` puts one of the stacked screens 0.3 m higher, stand and all: gate 7 fails.

Use another `--out` for each, with `cab-names.txt`, the cut and the tower in it, and `--draft`.

### Eye and second glass

`tower.py` has the eye at 78.86 m, 1.76 over the cab's floor, and `height` 74.9; both are in the manifest. The view is measured from 77.95, 78.86, 79.5 and 80.03 m; from the new eye no ray down to 15 degrees meets the vaults, which from 77.95 begin at 9.

The panes have a second, see-through node, [as Oakland's have](koak.md#second-glass). Against the unedited tower from the same builder, the block of numbers and images is the same byte for byte; new are the node and the material `cab_glass_clear`, 16 triangles, and `cab_glass` stands on a node of its own. The installed file differs from that builder's in one part: some of the red lamps' faces are cut along their other diagonal.

## Theme Building

Built by `scripts/scenery/klax/theme_building.py`: 33,500 triangles, 1.5 MB, 9 materials, 5 images. The violet light is material `uplit`, picked from two gradients on the glow image.

### Measuring the real building

- **The arch is a kite, not a flat-topped box.** Ask the lidar how height changes *across* a thin part before giving it a section: on all four legs the top falls 0.43 m within 0.88 m of the middle line near the crown, and 1.1 to 1.2 m from r 32 out. The photos of 2007 and 2019 and the 2026 aerial show the same two tones split by a ridge. The first brief had read the upper face alone as the whole depth: 0.5 m, where the photo of 23 February 2007 gives 1.2 m.
- **Lidar makes a thin part look wider than it is.** It gave 1.9 m near the crown, where the photo and the aerial both show about 1.3 m. The beam's own spread is the likely cause (not proved).
- **Test a solved camera on the part you will judge with it.** The dossier's camera for the July 2019 photo fits disc, glass and core, yet shows the arches 10 to 14 pixels (0.6 to 0.85 m) too high. Solved again on the arch's lidar line it fits that within 2 pixels: eye -32.45, 140.04, 6.7, yaw -77.03, pitch 4.49, roll -1.46, focal length unchanged. The core's top then lies about 9 pixels off, so the two do not fully agree.
- **The nose of the eye bulges.** In the 2007 photo the far outline of the opening lies 0.7 m further in than the near edge, more than perspective explains, so its middle stands out from its edges.

### Building it

- **Find the edges that run on into one another, and hang the sheets between them.** The eye's edge runs from the crown under the arch, round the nose and on as the upper edge of the disc's lip. With that, the leg's side and the lip are one sheet, and arches, webs and disc become three sheets and a ridge, with no blend to model.
- **Draw the smallest part that repeats, and mirror it.** An eighth is drawn, mirrored and turned. Points on the lines of symmetry are set exactly on them first, or the seams stay open.
- **Take smooth normals from the finished faces, group by group.** A sheet's end then has the sheet's own slope, and the white band of the tower's bays cannot come up. A narrow rounded edge takes its normals from the two sheets beside it.
- **Turn faces the right way by walking from one to its neighbour,** not by guessing where outside is: a guess failed on the nose.
- **A rounded edge between two faces that meet at a sharp angle needs the same reach on both.** With an uneven reach the narrow face leaned past one of them, and its normals pointed through it.
- **Fade a drawn step in the normal map itself, not in its height.** A step whose height died away left a visible tilted patch on the disc's top.
- **A post under a beam ends in a point inside it,** and wall and beam are one shape, so no level face lies hidden behind the beam's side.

### In the app

- **OSM draws the round base.** way/476168322 has no building tag, and yet a white wall with windows, about 3 m high, stood in the entrance and in the west opening. Seen from straight above with the model off, the dome of way/37891817 covers it: look from the ground, with the model on. Both ids are replaced.
- **Ground:** 34.09 m above sea level with terrain flattening on and 33.14 m with it off, taking the tower's 34.17 m as the reference. The skirt covers both.
- **The tower's own roof hides more than half of it from the east window,** at the height the brief gives. The undersides cannot be seen from there at all, so nothing of the violet light shows from the tower.
- **Bearing 320 at 120 m stands against an OSM garage.** The night still from the ground was taken from 80 m, 80 degrees wide.
- **A glow gradient needs a wide margin on the sheet.** Two strips of 40 pixels, 16 apart, bled into each other and into the black beside them wherever the app drew a shrunk copy of the sheet: the middle of the bowl measured L* 29 in front and 32 at its sides, though both are drawn alike. In panels 232 pixels high, with the gradient over 512 pixels in place of 2048, it is L* 33 all round. Blender's stills never showed it.
- **A light that stops at a rounded edge makes a ring there.** At one strength over the whole rim, the bowl's rim measured L* 41 against 33 beside it. With the glow falling to 0.40 over the last 0.7 m it is L* 25, and the edge reads as round.
- **The drawn holes hold:** separate dots at 125 m, one even tone at 1 km at 60 degrees, and still dots at 15 degrees. Nothing crawled when the camera moved 1 m.
- **A sloping white face passes the wall limit.** The arches' upper faces lean to the sky and measure L* 76 to 78 at noon, beside upright OSM walls at 68 to 70. Upright white walls of the same model measure 72.
- **Shade is darker than in photos:** the disc's underside comes out at L* 11 to 12 at noon, and about 44 in the photo of November 2025. That is the app's light, as on the tower.

### Still open

- Whether the 2026 demolition shows outside, whether the new uplights are lit, and whether the lamps flash.
- The entrance recess, the doors in the core and the south end of the loading bay: only words and one photo from the side.
