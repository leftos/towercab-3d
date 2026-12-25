# Brief: corrections to the KDEN control tower

One pass over the built tower (`scripts/scenery/kden/tower.py`), from the art director's review against the photos of 2016, 2018, 2025 and 2026 and the lidar. Where a number here differs from the [tower's brief](kden-tower.md), this page wins. Everything it does not name stays as built. Heights are metres above the model's ground; u is east, v is north.

## Rulings on the open points

- **Whips stay as built.** Holding steady at 1 km would need about 0.3 m of thickness, which looks wrong at 40 m, so they are exempt from the look guide's flicker row.
- **No base colour moves for the app's warm or cool light,** and none moves for a dark shaded side: that is the app's light.
- **The upright joint spacing of 2.43 m on the base wall is right,** and so are the shaft's panel tones.

## Corrections

### 1. Radome

- Neck: `cab_metal`, radius 2.0, from 98.65 to 99.5, with no white upright part.
- Bowl: `radome_white`, with a closed ring underneath from radius 2.0 to 2.10 at 99.5.
- Bowl radius by height: 99.5 2.10, 99.7 2.23, 99.9 2.42, 100.1 2.54, 100.3 2.64, 100.5 2.75, 100.7 2.80, 101.0 2.85. The dome above stays.
- Proof: radius 2.10 at 99.5 and 2.48 at 100.0; view 3 over the 2016 photo.

### 2. Antenna frames, east and west, v 0

- Mast: 0.10 thick at |u| 10.9, from 84.1 to 87.9.
- Two booms: 0.08 thick at 86.55 and 87.05, from |u| 8.5 to the mast. Raise the balcony post to 87.1.
- Two arms: 0.06 thick at 85.4 and 87.2, out to |u| 11.6.
- Two upright dipoles: 0.06 thick at |u| 11.6, from 85.0 to 86.0 and from 86.7 to 87.8.
- Remove the old boom and both old uprights.
- Proof: views 1 and 3 over their photos.

### 3. Joint lines on the shaft

- Strong lines: `#A99F94`, still 0.06 m wide.
- Upright joints in the concrete tile: 0.88 times the wall, 0.04 m wide. Level joints stay at 0.92 and 0.03 m.
- Proof: a noon still at a true 300 m (5.5 pixels a metre). Strong lines drop at most 3 L*, uprights 1 to 3. Nothing crawls at 1 km when the camera moves 1 m.

### 4. Base wall

- Level joints at 1.50, 3.31, 5.52, 6.78 and 8.02, one tile height per course.
- Proof: views 2 and 4; the two upper joints frame the small windows.

### 5. Yard and plant block

- Plant block: `tan_concrete` from the skirt to 3.0 on all its faces, louvres only above that.
- Front wall: v -40.5, 0.3 thick, top 3.4, only at u -13.1 to -6.55 and u 6.95 to 11.9.
- Returns to the block, top 3.4: u -6.85 to -6.55 and u 6.95 to 7.25, from v -40.5 to -37.95.
- West side: a return at u -13.1 from v -40.5 to -39.5 only, then open.
- East side: a wall at u 11.6 to 11.9, top 1.6, from the front wall to v -33.4.
- East platform: `pale_trim`, u 7.3 to 11.6, v -40.2 to -33.5, top 2.15.
- Remove the yard floor.
- Proof: a downward ray at u 0, v -39.5 meets nothing; view 2 over the 2018 photo.

### 6. Base roof (heights above the 12.25 roof)

- Remove both round skylights.
- Four square hatches, 1.8 a side, at u -7.7 and 8.2, v -15.2 and -27.6. Each has a `matt_top` kerb 0.25 high and a `base_glass` pyramid to 0.65.
- Central unit: `pale_trim`, base u -0.4 to 3.0 and v -27.2 to -24.2, sloping in to a 1.0 square top at 1.2, centred on u 1.3, v -25.7. On it stands a `cab_metal` box 0.8 square, up to 1.9.
- Roof box: u -4.3 to -2.3, v -11.4 to -9.4, 1.55 high.
- Proof: view 7 and a retake of `base_200_noon`.

### 7. Low deck

- Upright faces `tan_concrete`; the top stays `matt_top`.
- East and west sides: open from v -7.7 to 6.0, from 0.3 up to 3.0, back to |u| 7.2, under a 0.9 roof edge. Underside and floor are `dark_gap`, and the floor's front face runs down as the skirt.
- Three columns a side: 0.4 square, `tan_concrete`, outer face at |u| 9.5, at v -3.8, 2.2 and 4.7.
- Back wall: `tan_concrete`; on the east, `base_glass` north of v -0.4. The west side's columns and back wall are an estimate.
- Proof: view 4 over the 2025 photo and a retake of `m300_060_morning`.

The build's measured checks for the radome, yard floor, skylights and deck change to match.

## Measured again once scenery's daylight changes

The app now gives shaded walls more light. Every surface below was read again and **none needs a new colour.** The app loads with one of two sky colours, and each column is one of them.

| Surface | Limit, L* | Bluer load | Warmer load |
|---|---|---|---|
| Shaft, south face, noon, 300 m | 52 to 68 | 66.4 | 65.2 |
| Skirt slope, south face, noon, 40 m | 55 to 72 | 69.2 | 67.5 |
| Louvres, south face, noon | 34 to 50 | 47.0 | 46.2 |
| Shaft, shaded north face, noon, building shadows off | within 10 of a shaded OSM wall (34.4) | 31.3 | 29.6 |
| Corner panel, south-east, noon | 9 to 25 | 18.9 | 18.6 |
| Fascia over the glass, south, noon | 14 to 30 | 25.4 | 24.6 |
| Strong line, largest drop, 300 m | 3 | 2.98 | 2.96 |

In full shade with building shadows on, the shaft stands at L* 20 to 24, and the fascia and corner panels at 5 to 6. No limit covers those: the targets above are for sun.

## Second round

Judged in the new light from the cab, 40 to 90 m, 300 m and 1 km.

### Accepted as built

- **Upright joints on the shaft.** They drop 0.5 to 1.5 L* at 300 m, about 1.1 on average. The target is now 0.5 to 3: a line 0.04 m wide is a fifth of a pixel there, and a darker one would be too strong at 40 m.
- **Antenna frames at 1 km.** They are exempt from the look guide's flicker row, as the whips are. Their bars are under a fifth of a pixel wide and show as faint specks beside the balcony. Thick enough to hold, they would be about three times too heavy at 40 m.
- **The frames' masts from the cab.** At the set eye a mast starts 24 degrees below the horizon, outside the default view. It is a real part in its real place, about half a degree wide. Hiding it would take an inner face on the collar, which would also hide the gates. With terrain flattening off it starts 6 degrees down and crosses the view to the east and west; that eye is 4 m too low in any case, so this is accepted too.
- **White glint on the roof hatches.** It is the sun reflected in sloped glass, not paint. At noon in December it shows only from nearly straight above, and in no still from the ground, 40 to 90 m or 300 m. By the angles, the camera must stand more than 50 degrees above the hatch at any hour.

### 8. Roof box

- Height 0.90 above the roof, not 1.55. Place and plan size stay.
- Upright faces `cab_metal`, top `pale_trim`.
- Why: in the photos of 2018 and June 2026 its dark front is about 0.7 m high and its pale top ends 1.0 to 1.2 m up. Built, it is a pale cube at L* 44 that breaks the roof line at 300 m. The faint pale shape above it in 2026 is not identified and is left out.
- Proof: top at 13.15; view 2 over the 2018 photo; a noon still from 70 m on bearing 178, with the front at L* 20 to 32.

### 9. Plant block, upright joints

- One upright joint at every louvre division, on every face of the concrete foot. On the south face: u -6.9, -5.575, -4.25, -2.925, -1.6, -0.36, 0.88, 2.12, 3.36, 4.6, 5.95 and 7.3.
- The foot is already cut there, so each piece takes half the tile's width and the texture stays. Level joints stay.
- Why: both photos show the joints running straight down from the louvre posts. The other faces are an estimate.
- Proof: each joint within 0.02 m of its division; view 2 over the 2018 photo.

The roof box's measured check changes to match. Nothing else is touched, and no surface in the table above needs reading again.
