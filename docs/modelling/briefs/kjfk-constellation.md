# Brief: Lockheed Constellation at the TWA Hotel

Issue TC3D-470 (Model KJFK scenery). The airliner parked on the apron behind the Flight Center, N8083H, a Lockheed L-1649A Starliner of 1958. What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["On the apron" section of the KJFK dossier](../dossiers/kjfk.md#on-the-apron). The Short Solent in the [KOAK North Field brief](koak-north-field.md#solent) and its functions in `scripts/scenery/koak/aviation_museum.py` are the pattern for the skins.

- **Build:** `scripts/scenery/kjfk/constellation.py`, giving `scenery/KJFK/constellation.glb`. The run that builds the [hotel wings](kjfk-hotel-wings.md) builds this second.
- **Origin:** the fuselage's axis over the middle of the wing, at apron level, **40.645644, -73.777085** for the app (A, 0.7 m): 40.645635, -73.777079 in NAD83, moved by the [dossier's datum shift](../dossiers/kjfk.md#datum), as the Flight Center is.
- **Axis:** Blender +X points to the **nose, bearing 344.8** (A, two photos, 1 degree). +Y is the port side, toward the Flight Center. Manifest `rotation` 344.8.
- **s** runs back from the nose tip, so X = 15.2 - s. **y** is the distance from the axis; both sides alike. **h** is over the apron.
- **Basis letters:** **P** published ([Wikipedia](https://en.wikipedia.org/wiki/Lockheed_L-1649_Starliner), after Francillon). **A** NAIP of 2022 and 2024, 0.5 m. **M** scaled in photos of May 2019 and December 2025, 0.3 m. **S** settled here from the photos' look: build it as given.
- **C** measured with the solved cameras of May 2019, April 2023 and December 2025, 0.3 m in height and 0.5 m along the body. The cameras were solved together, on the aircraft's own points, the wheels on the ground and the Flight Center's model. These figures took the place of older ones after the first massing was laid beside the photos.
- **Owner's ruling:** plain metal, without the airline's paint. **No name, letter, number, stripe, flag or registration,** and nothing in its place.
- **Its black parts stay:** nose cone and rubber leading edges are the maker's, not the airline's.

## Five things that must be right

1. **Three fins,** oval, on one level tail.
2. **The fuselage is one long curve,** fish-like: it arches over the wing, droops to the nose and falls to the tail, which turns up again at its very end. Never a straight tube.
3. **A very long, thin, straight wing,** 45.7 m, low on the body.
4. **It stands high on thin legs,** propellers clear of the ground.
5. **Four big three-bladed propellers.**

## Sizes

| Part | Value | Basis |
|---|---|---|
| Length; span | 35.41; 45.72 m | P |
| Height over the middle fin | 7.5 m | P 24 ft 9 in; M 7.8 |
| Fuselage, widest | 3.53 m | S, M agrees |
| Propellers | 5.13 m across, three blades | P |
| Tail, span | 15.2 m, with the round stubs outside the fins | A |

**Fuselage,** round sections, smooth shaded, 32 points:

| s | 0 | 0.4 | 1.2 | 2.5 | 4.5 | 7 | 10 | 18 | 21 | 24 | 27 | 30 | 33 | 34.4 | 35.2 | 35.4 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Middle, h | 3.50 | 3.53 | 3.60 | 3.67 | 3.88 | 3.97 | 3.95 | 3.65 | 3.51 | 3.42 | 3.43 | 3.52 | 3.72 | | | 3.85 |
| Radius | 0.05 | 0.45 | 0.69 | 1.07 | 1.43 | 1.67 | 1.765 | 1.765 | 1.72 | 1.55 | 1.25 | 0.90 | 0.50 | 0.38 | 0.22 | 0.08 |

- One smooth curve through them. Heights C, and radii C as far as s 7; the radii from s 10 on are S, and C confirms them within 0.05 m. **The end is blunt** and lies under the rear edge of the middle fin, as in May 2019: no spike stands out behind it. The first 1.1 m is the black nose cone.
- **Cockpit:** seven flat dark panes in one band round the front, s 2.7 to 3.9, 0.45 m high at the sides, following the skin, bars 0.05 m on the picture (M). The skin slopes so gently there that the front panes rise 0.3 m only.
- **Cabin windows,** flush dark cells 0.40 by 0.48 m with round corners, middle 0.35 m over the fuselage's middle, at s 5.25, 6.05, 6.85, 7.7, 8.65, 11.0, 11.85, 12.75, 13.6, 14.75, 15.75, 16.5, 17.9, 18.95, 20.15, 23.5 and 24.6 on the starboard side (C). The port side has the thirteen from s 8.65 on: the door takes the place of the first four. Its last two are as on starboard, since no photo shows them.
- **Doors** and the belly opening with its hoses are not shown.

**Wing,** from the axis to the tip:

| y | 0 | 6.1 | 11.8 | 18 | 22.0 | 22.86 |
|---|---|---|---|---|---|---|
| Front edge, s | 14.4 | 14.4 | 14.4 | 14.4 | 14.4 | 15.0 |
| Rear edge, s | 19.6 | 18.9 | 18.1 | 17.3 | 16.8 | 16.4 |
| Middle, h | 2.95 | 3.35 | 3.75 | 4.15 | 4.45 | 4.50 |
| Thickness | 0.85 | 0.72 | 0.58 | 0.40 | 0.25 | 0.06 |

- Plan A, 0.3 m; heights M; thickness S. **The front edge is straight and square to the body,** and all the taper is at the rear. Rounded front, sharp rear edge 0.05 m thick, round tips. A soft fillet 0.8 m wide at the body, which covers no window.
- **Black leading edge** 0.35 m deep from y 2.7 to 21.5 (C; the aerial photo of 2024 shows it too).
- **Engines,** at y 6.1 and 11.8 (M): round bodies 1.50 m across, front face at s 11.2 inner and 12.0 outer (A, 0.5 m), running into the wing at s 17.8. Middle h 3.15 and 3.60 (C). A dark front disc 0.25 m inside a ring; a scoop 0.4 m wide on top; the inner bodies hang on behind as the gear's housing, 1.1 m wide, to s 19.0.
- **Propellers:** disc 0.8 m before the front face. Pointed hub 0.6 m across. Blades 0.50 m wide (C), 0.06 m thick, grey, the last 0.12 m paler. The outer two stand with one blade up; the inner two turned 40 degrees (M).

**Tail:**

- **Tail plane** at h 4.35 (C), on top of the body with a soft fillet, y to 6.9, front edge s 31.7 at the body to 32.4 outside, rear edge 34.7 to 34.4 (A, 0.3 m), 0.30 m thick at the root and 0.15 outside. Its rear edge is 0.04 m thick, at the body too. Outside each fin it goes on as a round stub to y 7.6.
- **Outer fins,** at y 6.9: ovals 4.55 m high and 2.9 m long (C), h 2.95 to 7.5, widest at 0.4 of their height, middle at s 33.9 (A; the three photos together give 33.6 to 34.2), 0.20 m thick in the middle.
- **Middle fin:** the same oval's part above the body, top at **7.5**.
- Black leading edge 0.25 m deep on fins and tail plane. On the fins it runs out to nothing over its last 0.45 m at both ends.

**Gear:** nose leg 0.18 m thick, its wheels at s 3.0 (C, weak: the photos give 2.5 to 3.8), leaning back to the body, with two wheels 0.85 m across, 0.30 m wide, 0.5 m apart; main legs 0.25 m thick at s 16.0 (they move with their housing; May 2019 agrees within 0.3 m), y 6.1, each with two wheels 1.25 m across, 0.42 m wide, 0.8 m apart. A drag brace 0.10 m thick on each. Wheel hubs pale. Wheels go down to h -0.4, the only skirt.

**Left out:** stairs, carts, tug, hoses, props under the tail, aerials but one mast 0.06 m square and 0.9 m high at s 4.7 (C), panel lines, exhaust stains. **Floats free:** none.

## Materials

Six, opaque, single-sided.

| Material | Used on | Base | Roughness | Metallic | In the app, noon |
|---|---|---|---|---|---|
| `bare_metal` | Fuselage, engines, fins, legs, the undersides of wing and tail plane | `#D0CABF` | 0.70 | 1 | L* 45 to 72, C* under 6 |
| `metal_top` | Tops of wing and tail plane | `#D0CABF` | 0.88 | 1 | L* 45 to 75, never over 80 |
| `black_rubber` | Nose cone, leading edges, tyres, engine discs | `#2D3034` | 0.85 | 0 | L* under 12 |
| `aircraft_glass` | Cockpit, cabin windows | `#161C20` | 0.12 | 0, reflection 2 seen squarely | L* 4 to 25 |
| `blade_grey` | Blades | `#8F9498` | 0.60 | 0 | L* 34 to 48 |
| `pale_part` | Wheel hubs, blade tips | `#C3C5C6` | 0.70 | 0 | L* 55 to 70 |

- **The metal's own colour is warm because it mirrors the sky.** With the neutral `#B9BDC1` it came out at C* 7 to 14 at noon.
- **The glass** has `specularFactor` 0.3 and `specularColorFactor` 6.67. At 1 and 2 the cockpit's panes, which lie back, mirrored the whole sky.
- The bare metal of the real one read L* 50 on the belly, 69 on a fin and 75 on the wing, C* 5 at most (May 2019).
- **The fuselage has one roughness, 0.70, from keel to crown.** With 0.50 at the sides and 0.88 on the crown, blended over 0.5 m, a band of 13 to 15 L* ran along it. The level tops of wing and tail plane keep 0.88: with 0.70 they came out at L* 92 toward the sun. No roughness picture is needed.
- **Images, one:** the sheet with the metal and the glass, 1024 px. No text of any kind in it.
- **Night:** `bare_metal` and `metal_top` give light, `emissiveFactor` 0.066 on all three channels, with no picture; nothing else does. Lamps on the apron light the aircraft in April 2023, where it is the palest thing there. Without it the metal mirrors a nearly black sky and the whole aircraft is a black cut-out. In the still from 300 m body and wing read L* 19 to 24, C* under 5, never lighter than the tube beside them. Dark windows are right.

## Manifest

```json
{
  "id": "constellation",
  "modelFile": "constellation.glb",
  "scale": 1,
  "position": { "lat": 40.645644, "lon": -73.777085, "height": 0, "rotation": 344.8 }
}
```

- It hides no OSM building. If the manifest check asks for `replaces`, give an empty list.
- **An entry of its own,** so it stands on the ground under itself and can be taken out alone. The satellite picture shows the real aircraft beneath: if a pale rim shows round the model from above, report it with a still and change nothing.

## Triangles

Aim for 14,000, limit 25,000: body 3,500, wing and tail 3,000, engines 3,500, propellers 1,200, gear 2,000. GLB under 1.5 MB.

**By distance:** close, everything above; at 300 m windows, blades and black edges read; from 1 km the cross and the three fins. The controller hardly sees it: the Hughes Wing stands before it. It is for flown cameras.

## Stills

| View | Camera (X, Y, h) | Compare with |
|---|---|---|
| 1. From behind, port side to the hotel | Eye -45, -28, 9; target 0, 0, 4; 40 degrees | 21 May 2019, `con19.jpg`: fins, curve of the body |
| 2. Nose on | Eye 41, 1, 1.6; target 0, 0, 3.5; 70 degrees | 13 December 2025, `d25_59.jpg`: stance, propellers |
| 3. Port quarter at night, through the Flight Center's rear window | Eye 32, 22, 1.7; target 0, 0, 4; 65 degrees | 20 April 2023, `n4.jpg` |
| 4. Plan | Straight down, 60 m wide | The tables |
| 5. From the roof of the south wing | Eye -30, 5, 26; target 0, 0, 3; 60 degrees | Three fins, long wing |

Cameras are estimates: judge shape. **In the app:** view 1, 2 and 5, 40 m and 300 m, straight down with the model on and off; noon, low sun, night; Flight Center and wings installed.

## Gates

On the GLB read back from disk, beside `measure.standard` and `flicker`.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | 25,000; 1.5 MB; 1; 1024 px; 6 |
| Double-sided, not opaque, open edges, inward shapes, missing tangents | 0 |
| Extent X; Y; h | 15.2 to -20.2; +-22.86; -0.4 to 7.5, each within 0.05 |
| Fuselage width at s 10 and 18; 33, 34.4 and 35.2; middle at s 1.2, 18, 24 and 33 | 3.53; 1.00, 0.76, 0.44; h 3.60, 3.65, 3.42, 3.72 |
| Wing and tail plane, s of both edges at each y, on each half; wing tips | The tables, within 0.05 |
| Wing's front edge from y 2.6 to 22, on each half | Square to the body, within 0.05 |
| Tail plane's rear edge beside the body, on each half | 0.04 thick, within 0.01 |
| Black edge of each fin: halfway through its run-out; over its end | Half as deep; none |
| Foot of each cabin window seen from the side | Clear of the wing's fillet |
| Fuselage behind s 1.1, window cells apart | `bare_metal` only |
| Wing thickness at y 6.1, 11.8, 18 and 22, on each half; height of its middle there | 0.72, 0.58, 0.40, 0.25 within 0.02; h 3.35, 3.75, 4.15, 4.45 within 0.03 |
| Tail plane thickness at y 1.1, 3.85 and 6.9, on each half; height of its middle | 0.293, 0.225, 0.15 within 0.02 (straight from 0.30 at the root to 0.15 outside); h 4.35 |
| Each tail plane tip, from the axis | 7.6 |
| Mast: length and width; height over the crown | 0.06; 0.9 |
| Scoop of each engine: width; how far it stands out over the engine's top | 0.40; over 0.1 |
| Each gear housing: width; s of its end | 1.10; 19.0 |
| Drag brace of each leg: thickness | 0.10 |
| Height of each engine body's middle | 3.60 outer, 3.15 inner |
| Width of each blade | 0.50 |
| Colour of the corners | Grey; no darker than `ground_shade` gives at their height |
| Glass on the sheet, each cabin window | L* under 25, mask 1 |
| Glass on the sheet, each cockpit pane | L* under 25 inside; along each edge 0.025 of bar in the metal's colour, within 0.004, mask 0.10; mask 1 inside |
| Mask on the sheet's metal | 1 |
| `flight-center` and `hotel-wings` in the manifest | Both listed |
| Counts: fins; engines; blades; wheels; windows to starboard and to port | 3; 4; 12; 6; 17 and 13 |
| Lowest blade tip, outer; inner | Over 1.0 m; over 0.7 m |
| Wing tips in the Flight Center's frame, u, v | 18.1, -27.0 and 63.1, -19.0 within 0.5 |
| Nose tip there | 38.0, -8.2 within 0.5 |
| Clear of the Flight Center and the hotel's wings | Over 0.5 m, every part |
| Letters, numbers, stripes; any red | None |
| Light at night | From `bare_metal` and `metal_top` alone: 0.066 on each channel, no picture |
| Pieces that touch nothing | 0 |

**In the app:** L* and C* as in the table; no level top over L* 80 in low sun; all six wheels on the ground, none over 0.1 m above it.

**Prove by breaking:** middle fin left out; model turned by 180 degrees; one engine left out; one wheel left out; one blade left out; one window left out; a stripe painted on the sheet, red and grey; a stripe by material; a stripe and a tint by vertex colour; the front edge of one wing set back to a sweep of 1.9 m; the wing thin; the wing low; the tail plane thick; the tail plane short; mast left out, and thick and short; a scoop left out, the scoops narrow, and sunk in the cowling; a gear housing left out, and both narrow and short; a drag brace left out, and the braces thick; blades narrow; engine bodies high; the sheet without glass; cockpit bars thin, not metal-coloured, and without their mask; the mask over glass and metal; black parts lit; wing tops unlit; the fillet over the windows; a wedge at the tail root; the fins' black edge square; an outer fin 1 m forward; a wheel against the Flight Center; `flight-center` and `hotel-wings` missing from the manifest. Each must fail its gate.

## UNCONFIRMED, and what is built

| Item | Build |
|---|---|
| Height, 7.5 m | One source; other tables give less. Good to 0.4 m; the solved cameras give 7.3 to 7.5 |
| Nose wheels at s 3.0 | Weak: one photo gives 2.5, another 3.8 |
| How far the inner propellers are turned | 40 degrees here; the photo of December 2025 shows about 16 to starboard and 54 to port. At 40 the lowest tip stands 0.73 m over the apron |
| The last two windows on the port side | As on starboard |
| Cabin windows from s 14.75 back | At the places of the first solved camera. Solved again with the tail where the aerial photos have it, the photo of May 2019 puts those at s 16.5 to 24.6 by 0.5 to 0.75 m farther back, and those ahead of the wing 0.2 to 0.3 m |
| Wing thickness | S, judged on still 1 |
| Whether it still stands after August 2026 | It does here |
