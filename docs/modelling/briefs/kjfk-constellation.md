# Brief: Lockheed Constellation at the TWA Hotel

Issue TC3D-470 (Model KJFK scenery). The airliner parked on the apron behind the Flight Center, N8083H, a Lockheed L-1649A Starliner of 1958. What this model needs beyond the [look guide](../../scenery-art-direction.md) and the ["On the apron" section of the KJFK dossier](../dossiers/kjfk.md#on-the-apron). The Short Solent in the [KOAK North Field brief](koak-north-field.md#solent) and its functions in `scripts/scenery/koak/aviation_museum.py` are the pattern for the skins.

- **Build:** `scripts/scenery/kjfk/constellation.py`, giving `scenery/KJFK/constellation.glb`. The run that builds the [hotel wings](kjfk-hotel-wings.md) builds this second.
- **Origin:** the fuselage's axis over the middle of the wing, at apron level, **40.645644, -73.777085** for the app (A, 0.7 m): 40.645635, -73.777079 in NAD83, moved by the [dossier's datum shift](../dossiers/kjfk.md#datum), as the Flight Center is.
- **Axis:** Blender +X points to the **nose, bearing 344.8** (A, two photos, 1 degree). +Y is the port side, toward the Flight Center. Manifest `rotation` 344.8.
- **s** runs back from the nose tip, so X = 15.2 - s. **y** is the distance from the axis; both sides alike. **h** is over the apron.
- **Basis letters:** **P** published ([Wikipedia](https://en.wikipedia.org/wiki/Lockheed_L-1649_Starliner), after Francillon). **A** NAIP of 2022 and 2024, 0.5 m. **M** scaled in photos of May 2019 and December 2025, 0.3 m. **S** settled here from the photos' look: build it as given.
- **Owner's ruling:** plain metal, without the airline's paint. **No name, letter, number, stripe, flag or registration,** and nothing in its place.
- **Its black parts stay:** nose cone and rubber leading edges are the maker's, not the airline's.

## Five things that must be right

1. **Three fins,** oval, on one level tail.
2. **The fuselage is one long curve,** fish-like: it droops to the nose and rises to the tail, never a straight tube.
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
| Tail, span | 15.2 m | A |

**Fuselage,** round sections, smooth shaded, 32 points:

| s | 0 | 0.4 | 1.2 | 2.5 | 4.5 | 7 | 10 | 18 | 21 | 24 | 27 | 30 | 33 | 35.4 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Middle, h | 2.95 | 2.97 | 3.10 | 3.40 | 3.75 | 4.00 | 4.10 | 4.10 | 4.20 | 4.35 | 4.50 | 4.65 | 4.75 | 4.80 |
| Radius | 0.05 | 0.45 | 0.85 | 1.22 | 1.55 | 1.72 | 1.765 | 1.765 | 1.72 | 1.55 | 1.25 | 0.90 | 0.50 | 0.08 |

- One smooth curve through them (S, checked by eye on still 1). The first 1.1 m is the black nose cone.
- **Cockpit:** seven flat dark panes in one band round the front, s 2.7 to 3.9, 0.45 m high, following the skin, bars 0.05 m on the picture (M).
- **Cabin windows,** flush dark cells 0.40 by 0.48 m with round corners, middle 0.35 m over the fuselage's middle, both sides, at s 7.0, 8.1, 9.2, 10.4, 12.6, 13.8, 15.0, 16.2, 17.6, 18.8, 20.0, 22.6 and 23.8 (M, 0.5 m).
- **Doors** and the belly opening with its hoses are not shown.

**Wing,** from the axis to the tip:

| y | 0 | 6.1 | 11.8 | 18 | 22.0 | 22.86 |
|---|---|---|---|---|---|---|
| Front edge, s | 12.6 | 13.1 | 13.6 | 14.1 | 14.5 | 15.2 |
| Rear edge, s | 18.4 | 17.8 | 17.2 | 16.6 | 16.2 | 15.8 |
| Middle, h | 2.95 | 3.35 | 3.75 | 4.15 | 4.45 | 4.50 |
| Thickness | 0.85 | 0.72 | 0.58 | 0.40 | 0.25 | 0.06 |

- Plan A, 0.4 m; heights M; thickness S. Rounded front, sharp rear edge 0.05 m thick, round tips. A soft fillet 0.8 m wide at the body.
- **Black leading edge** 0.35 m deep from y 7.5 to 21.5 (M).
- **Engines,** at y 6.1 and 11.8 (M): round bodies 1.50 m across, front face at s 10.4 inner and 10.9 outer, running into the wing at s 17.0. Middle h 3.75 and 3.95 (M). A dark front disc 0.25 m inside a ring; a scoop 0.4 m wide on top; the inner bodies hang on behind as the gear's housing, 1.1 m wide, to s 18.2.
- **Propellers:** disc 0.8 m before the front face. Pointed hub 0.6 m across. Blades 0.36 m wide, 0.06 m thick, grey, the last 0.12 m paler. The outer two stand with one blade up; the inner two turned 40 degrees (M).

**Tail:**

- **Tail plane** at h 4.75, y to 6.9, front edge s 30.6 at the body to 31.3 outside, rear edge 33.6 to 33.3, 0.30 m thick at the root and 0.15 outside.
- **Outer fins,** at y 6.9: ovals 4.2 m high and 2.5 m long (M for their ratio), h 3.3 to 7.5, middle at s 32.6, 0.20 m thick in the middle.
- **Middle fin:** the same oval's part above the body, top at **7.5**.
- Black leading edge 0.25 m deep on fins and tail plane.

**Gear:** nose leg 0.18 m thick at s 4.4 with two wheels 0.85 m across, 0.30 m wide, 0.5 m apart; main legs 0.25 m thick at s 15.2, y 6.1, each with two wheels 1.25 m across, 0.42 m wide, 0.8 m apart. A drag brace 0.10 m thick on each. Wheel hubs pale. Wheels go down to h -0.4, the only skirt.

**Left out:** stairs, carts, tug, hoses, props under the tail, aerials but one mast 0.06 m square and 0.9 m high at s 6.5, panel lines, exhaust stains. **Floats free:** none.

## Materials

Six, opaque, single-sided.

| Material | Used on | Base | Roughness | Metallic | In the app, noon |
|---|---|---|---|---|---|
| `bare_metal` | Fuselage sides and belly, engines, fins, legs | `#B9BDC1` | 0.50 | 1 | L* 45 to 72, C* under 6 |
| `metal_top` | Crown over 45 degrees, tops of wing and tail plane | `#B9BDC1` | 0.88 | 1 | L* 45 to 75, never over 80 |
| `black_rubber` | Nose cone, leading edges, tyres, engine discs | `#2D3034` | 0.85 | 0 | L* under 12 |
| `aircraft_glass` | Cockpit, cabin windows | `#161C20` | 0.12 | 0, reflection 2 | L* 4 to 25 |
| `blade_grey` | Blades | `#8F9498` | 0.60 | 0 | L* 34 to 48 |
| `pale_part` | Wheel hubs, blade tips | `#C3C5C6` | 0.70 | 0 | L* 55 to 70 |

- The bare metal of the real one read L* 50 on the belly, 69 on a fin and 75 on the wing, C* 5 at most (May 2019).
- The join between `bare_metal` and `metal_top` is blended over 0.5 m in one roughness picture, so no line shows along the body. If the two still part by more than 6 L* there, both take 0.70.
- **Images, two at most:** one sheet, base and metal-roughness, 1024 px. No text of any kind in it.
- **Night:** nothing gives light. Dark windows are right: April 2023 shows it lit from the ground alone.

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
| 3. Port quarter at night | Eye 32, 22, 1.7; target 0, 0, 4; 65 degrees | 20 April 2023, `n4.jpg` |
| 4. Plan | Straight down, 60 m wide | The tables |
| 5. From the roof of the south wing | Eye -30, 5, 26; target 0, 0, 3; 60 degrees | Three fins, long wing |

Cameras are estimates: judge shape. **In the app:** view 1, 2 and 5, 40 m and 300 m, straight down with the model on and off; noon, low sun, night; Flight Center and wings installed.

## Gates

On the GLB read back from disk, beside `measure.standard` and `flicker`.

| Check | Target |
|---|---|
| Triangles; GLB; images; largest side; materials | 25,000; 1.5 MB; 2; 1024 px; 6 |
| Double-sided, not opaque, open edges, inward shapes, missing tangents | 0 |
| Extent X; Y; h | 15.2 to -20.2; +-22.86; -0.4 to 7.5, each within 0.05 |
| Fuselage width at s 10 and 18; middle at s 1.2, 18 and 33 | 3.53; h 3.10, 4.10, 4.75 |
| Counts: fins; engines; blades; wheels | 3; 4; 12; 6 |
| Lowest blade tip | Over 1.0 m |
| Wing tips in the Flight Center's frame, u, v | 18.1, -27.2 and 63.2, -19.2 within 0.5 |
| Nose tip there | 38.0, -8.2 within 0.5 |
| Clear of the Flight Center's rear rim and the south tube | Over 0.5 m everywhere |
| Letters, numbers, stripes; any red | None |
| Light at night | 0 |
| Pieces that touch nothing | 0 |

**In the app:** L* and C* as in the table; no level top over L* 80 in low sun; all six wheels on the ground, none over 0.1 m above it.

**Prove by breaking:** middle fin left out; model turned by 180 degrees; one engine left out; a stripe painted on the sheet. Each must fail its gate.

## UNCONFIRMED, and what is built

| Item | Build |
|---|---|
| Height, 7.5 m | One source; other tables give less. Good to 0.4 m |
| Section heights of the body, wing thickness | S, judged on still 1 |
| Whether it still stands after August 2026 | It does here |
