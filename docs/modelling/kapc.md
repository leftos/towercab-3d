# KAPC: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/kapc.md), the sizes in the [brief](briefs/kapc-tower.md) of the tower; what holds for every model is in [the guide](README.md).

The tower is complete and installed, and has been seen in the app by day, in low sun, at dusk and at night, with terrain flattening on and off. Skyservice and Atlantic have no model yet.

## Control tower

Built by `scripts/scenery/kapc/tower.py`: 2,600 triangles, 0.4 MB, 10 materials, 3 images. It stands alone on its car park: what looks like a base building from above is the sloping foot of its shaft.

### Measuring the real tower

- **The outline lies on the film of June 2026.** Roof corners, deck, corner slots, windows and ground floor fall within about a pixel of the film's own edges, one pixel being 0.14 m there. The corners of roof and sill lie within a pixel of their places in both solved pictures, the other one being the sharp photo of about 1965.
- **The lidar agrees.** Half the returns lie within 0.05 m of the walls, 0.04 m of the deck and 0.02 m of the roof and of its cap. By side the walls' median is -0.02 to 0.05 m off.
- **The whips fit less well than the outline.** Of the seven in the film three end within a pixel of their place, three 2 pixels off, and the one at u 3.17, v -0.20 ends 4 pixels too far left and 2 too low.
- **The lidar shows small parts that no photo of today shows, and they are built.** On the car park side a ledge 0.18 m high stands 0.35 m out at 2.82 to 3.00 m, under the louvres. On the south-west side one stands 0.20 m out at 2.47 to 2.65 m, and a wall lamp at s 0.70 to 1.30, 4.62 to 4.87 m. How far down the ledges reach is a guess.
- **Read every film of an airport for each wall.** The taxi film of April 2026 showed the north-west side almost square on, while the brief had copied the north-east side onto it: seven black slots where the wall has one dark and four paler ones, and a canopy 0.8 m too long.
- **The film of June 2026 shows the east side's ground floor too.** Two uprights, 0.55 m wide, at s 0.00 and 1.02 from 0.50 to 1.45 m, and a lintel from s 2.05 to 3.40 at 1.35 to 1.75 m, are built as flush cells at 0.55 of the wall's colour.
- **The app's ground is where the brief has it:** 6.50 m at the axis with terrain flattening on and 6.04 m with it off. The manifest's `heightAboveGround` holds the eye 16.50 m over it in both. With `heightAboveGround` taken out of the manifest, `height` alone puts it 16.47 and 16.93 m up, both within the glass.

### Building it

- **Cut a wall into cells with one triangulation.** `side_faces` puts the outline, the rows where the shade changes and every window into `delaunay_2d_cdt` as edges, and each triangle then asks which cell holds its middle. Windows, louvres and joints stay in the wall's plane, and no edge opens.
- **Give both sides of a corner the same heights.** Every height at which a point lies on a side's edge is in `EDGE_ROWS`, and the narrow cut corners use the same list.
- **Drop the slivers between points of one straight edge.** The triangulation makes them where rounding pushes a point off the line, and the neighbour does not have them.
- **Let the inner face of a window bar widen with its distance.** The bar on the glass leans outward. With one width all the way up it looks narrower at the head, and where the next piece takes over a notch shows. `Sight.width` gives all three pieces one angle as seen from the eye, so their edges are one straight line.
- **Narrow the hidden pieces toward the back** by 4 cm. Then none of their sides shares a plane with the bar on the glass.
- **A pit under a box on the deck can show from inside.** The deck is open under the air conditioner, so that its level face does not show through the box. At 0.8 m deep the pit's point hung in view under the deck's inner edge. At 0.4 m it is hidden, and its sides are still steep.
- **Measure the distance behind the band's own face, not behind the roof's edge.** The band leans outward by 0.26 m for each metre. A roof deck 0.62 m behind the edge is only 0.51 m behind the band at its own height, and the test for hidden levels finds it. So the deck begins at a 3.56, not at the 3.65 first planned.

### Seen in the app

- **A narrow ledge draws dashes from above.** The beam's top is 0.15 m deep and level. From 300 m off and 40 m up it is thinner than a pixel, and it broke into a row of pale dashes, 26 L\* over the wall in shade. It is now lit as the beam's front, and no dash is left at 300 m or 1 km.
- **A beam in the wall's own paint needs a soft shadow.** The app casts no shadow of the model on itself, and the beam could not be told from the wall. The wall now darkens to 0.80 under it and to 0.90 over it, in vertex colour.
- **A ledge needs the same shadow, or only its end is seen.** Without it both ledges vanished in the sunlit wall, and their short ends hung there as small marks by themselves. `side_shade` now gives each the beam's darkening over its own length, and fades it out over 0.30 m past the ends, so that it reads as a shadow and not as a stripe.
- **A slot with its blind down is the wall's own material at 0.55.** On a shaded wall of L\* 35 it measures 22, beside 9 for a dark slot. The panels that cross the corner slots, at 0.60, measure 23 beside 6 in the slot. At night both stay unlit.
- **Light the sides of a bar as its outer face.** Bars stand 3 cm proud of the glass, less than a pixel from 35 m. Lit by themselves their sides caught the sun on the shaded side of the cab, as bright dashes along the glass.
- **Paint what is closed in under the roof like the band before it.** The white underside of the raised cap drew a pale dash through the sunny band from 55 m and from the ground. In the cab's dark paint it is gone. The pit under the cap and the ceiling's top have that paint too.
- **The roof edge's inner side leans into the sun.** It measured L\* 83, over the limit of 80. At 0.85 of the roof's white it measures 77, beside 70 on the roof and 74 on the cap.
- **The colours came out as worked out.** Sunlit walls measure L\* 63 to 71 and C\* 4 to 5, and 32 to 39 in shade. The first black band, `#6A6763`, reached 33.7 in sun against a limit of 33; `#676460` measures 29 to 32. The corner slots measure 5 to 13.
- **At noon the wall is 7 L\* lighter than the lightest map wall** in the view from bearing 240. At 15:00, when it faces the sun squarely, it is 11 to 13 lighter than those in the card picture.
- **Glass seen at a slant turns pale,** L\* 35 to 42. Panes seen square on measure 8 to 12. The brief now allows 25 square on and 45 at a slant. The slots of the ground floor and the entrance do the same from the side.
- **At night with darkening on** the walls measure L\* 13 and C\* 5, the cab 11 and C\* 4, the entrance 56. With darkening off the walls measure 29.
- **Night darkening is a graphics setting.** In a stills plan it goes under `graphics`, not under `cesium`, where it is taken without a word and does nothing.
- **A model hidden by a stills script stays hidden in the views after it.** Put the view without the model last in the plan.
- **At dusk the app's sky is already black.** With the sun 4.6 degrees down the cab is lighter than the sky behind it, so a dark cab against a bright sky cannot be judged there.
- **Set the field of view of a free camera in `prepare`,** with `window.__tc3d.camera.set({ fov })`. A plan's camera with a place of its own has no field for it.

### Images

| Picture | Read by | What is on it |
|---|---|---|
| Wall tile, colour | `shaft_wall` alone | Soft mottling and faint upright streaks, 8 m. Each side starts elsewhere in it |
| Sheet, colour and light | `cab_glass`, `shaft_glass` | The cab's ramp, a window with a thin pale frame, a ground floor slot, the entrance with its bars |
| None | the other seven | One colour each; `matt_top` has its two tones in vertex colour |

### The card picture

`scenery/KAPC/card.webp` is a still of the app: 55 m from the axis on bearing 265, 16 m up, aimed at 10.5 m, field of view 58 degrees, 15:00, no clouds. It is scaled from 1600 by 900 and saved as lossy WebP at quality 85. Take it again when Skyservice and Atlantic have their models.

### Still open

- **Two short dashes are left on the black band** from 1 km off and 40 m up, zoomed to 10 degrees: up to 7 pixels and 9 L\* in shade, 12 pixels and 4 L\* in sun, 14 pixels and 3 L\* at night. By day they lie in the pixel row of the ceiling slab's top, at 18.30 m, not in those of the roof deck. They are accepted. At 300 m, from 5 and from 40 m up, no dash is seen.
- **The car park and south-west sides are as in about 1965, with the ledges and lamps of the lidar,** since no close view of today shows them. A photo of either settles the entrance, the louvres and the ledges above.
- **The small dark things on the real roof are left out.** The film shows about five, under 0.5 m, beside the feet of the whips.
- **The satellite picture shows the real tower's shadow, two trailers and the cars** round the foot, all flat.
