# Target look: day to night, by the sun's height

Proposed by the art director for TC3D-185 (night and dusk lighting that follows natural light across the whole scene). Nothing here is approved until the owner says so. Pictures: `sheet.jpg` (references, today's app and this table side by side), `target-preview.jpg` (this table at every height, both ways), `target-palette.jpg` (the colours), `floor-test.jpg` (how dark the ground may go). The numbers for a program are in `tools/target.json`; the sources are in `references/references.md`.

L* is lightness, 0 black to 100 white. a* and b* are colour: plus a* is red, minus green, plus b* is yellow, minus blue. A share is of linear light against the same surface in the app's daytime picture.

## The table

Clear sky. Values between two rows are blended along the sun's height, never stepped.

| Sun | Light outside, clear, lux | Sky toward the sun, at 1 / 5 / 15 / 45 degrees up | Sky away from the sun, the same | Clouds, lit edge / shadow side | Haze at the horizon, toward / away | Ground: share, tint; concrete / asphalt L* | Pale wall to the glow / away, L* | Aircraft: white / dark blue, L* | Cab inside: share | Windows and lamps | Stars |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **+10** | 11,000 | #E6D5BD / #F0E7D7 / #E6E9E8 / #ABC3E4 | #C6C0B6 / #C8DAE8 / #B0CFF1 / #89ADDF | #F7F0E7 / #ACB1B9 | #C4B6A1 / #A8A49B | **0.94**, a* +1 b* +3; 71 / 44 | 74 / 45 | 88 / 29 | 0.94 | off | none |
| **+5** | 4,500 | #FFDEA9 / #FCE5BE / #E5E6E1 / #AEBFDB | #CAC0B0 / #B9C9CF / #B3CCE9 / #94AFDB | #FFEBD3 / #9EA6B4 | #DABD90 / #ACA396 | **0.78**, a* +1 b* +5; 66 / 40 | 69 / 43 | 82 / 26 | 0.75 | off | none |
| **+2** | 1,900 | #FFCD90 / #FFDDB1 / #E2DFDA / #A9BAD2 | #BDB4AF / #C5C7C4 / #B1C6DA / #8FABCC | #FFDCB9 / #959BAB | #DEAF7A / #A19A95 | **0.66**, a* +1 b* +2; 62 / 37 | 62 / 42 | 76 / 24 | 0.61 | 0.1 | none |
| **+0** | 760 | #FDB879 / #F7D1A3 / #DAD7D0 / #98ADC6 | #9698A5 / #B9ABA9 / #A6B5C5 / #85A0BF | #FEC6A5 / #828696 | #C28D5B / #72737D | **0.56**, a* +0 b* -4; 57 / 34 | 54 / 40 | 71 / 22 | 0.49 | 0.35 | none |
| **-3** | 79 | #EBA869 / #E6BC90 / #C4BDB9 / #8591AC | #757C90 / #898492 / #87879A / #6E7C9E | #D0A093 / #68697D | #B4804F / #585D6D | **0.39**, a* +2 b* -7; 49 / 29 | 46 / 32 | 61 / 18 | 0.30 | 0.8 | none |
| **-6** | 3.4 | #D08852 / #CA9979 / #A29292 / #606F94 | #5C637A / #616781 / #616A88 / #4D6189 | #977372 / #4F5165 | #9F673D / #444A5C | **0.26**, a* +2 b* -10; 41 / 23 | 36 / 26 | 52 / 14 | 0.17 | full | planets only |
| **-9** | 0.12 | #9B6543 / #8C6E61 / #616272 / #364B72 | #454556 / #41485F / #3D4866 / #2E3F64 | #594F59 / #363848 | #764C31 / #333340 | **0.20**, a* +2 b* -10; 37 / 20 | 31 / 24 | 47 / 12 | 0.11 | full | the brightest, 0.35 |
| **-12** | 0.008 | #674635 / #544644 / #34384B / #182540 | #3A3333 / #312F38 / #282B3C / #161F34 | #393335 / #24252E | #4D3326 / #2A2525 | **0.18**, a* +1 b* -7; 34 / 18 | 28 / 25 | 44 / 10 | 0.08 | full | 0.75 |
| **night**, -18 and lower | 0.0006 | #382F28 / #2C2725 / #1E1F25 / #131822 | #382F28 / #2C2725 / #1E1F25 / #131822 | #352C27 / #1C1B1E | #29211C / #29211C | **0.17**, a* +0 b* -4; 33 / 18 | 28 / 28 | 43 / 10 | 0.07 | full | full |

- **The haze colour** is the sky at 1 degree up in the direction of view, times 0.7 by day and 0.55 from sunset on. It covers a hill at 20 km to about half, so hills are grey shapes against the glow and never black.
- **Clouds** are given for the half of the sky toward the sun; away from it the lit edge is 15 L* darker down to -3, and lit edge and shadow side are alike from -6. The lit edge turns orange, then rose, then goes out between -6 and -9. From -12 a low cloud over a town is a little lighter than the sky, from the town's light.
- **The tint** is the shift of a neutral grey at L* 60, and is much weaker than a photograph's, because the eye takes most of it out.

## The one rule

Everything takes its brightness from one number, the light outside, and that number comes from the sun's height alone.

1. **Light outside**, `E`, in lux on flat ground: the second column, computed from the sun's height (`tools/refs_md.py`, `E(h)`). Under full overcast use a tenth of it (published figures for sunset are 400 lux clear and 40 overcast), and blend by cloud cover.
2. **Ground share**: `G = floor + (1 - floor) * min(1, (E / 15000)^(1/4))`, floor 0.16. The real light falls by 200 from 0 to -6 degrees; the eye adapts, and the fourth root is that adaptation. This gives the table's shares: 0.94, 0.78, 0.66, 0.56, 0.39, 0.26, 0.20, 0.18, 0.17.
3. **Ground, terrain, buildings, scenery and aircraft all take `G`.** No layer has a curve, a start or a floor of its own. Upright faces then lean: toward the glow lighter and warmer, away from it darker and bluer, by the table's wall column.
4. **Sky and clouds**: the sky's real brightness against concrete, to the power 0.4, times concrete's own value, held under L* 92. So the sky darkens with the ground, stays above it until about -9 in the glow and -6 away from it, and falls below it after that.
5. **The sun's own light and its shadows** fade together: 0.6 of the ground's light at +10, 0.4 at +5, about 0.1 at +2, nothing at 0. What the sun loses, the sky's soft light replaces in the same step, so the ground never jumps when shadows end.
6. **The cab inside** is `G^1.3` by day and dusk and comes down to the night values the KLAX cab was accepted with in its review (about 0.07 of day). Screens are lamps and follow their own dimming, never above the lightest part of the view outside before -6.
7. **Lamps and windows** do not take `G`. They fade in from +2 to -6 and keep their brightness; it is the scene going dark that makes them stand out.

The app's darkening slider should move the floor and nothing else.

## How dark the ground may go

**Floor 0.16 until the airfield has its own lights** (TC3D-71, runway and apron lights). At 0.17 in the app's KLAX picture a white aircraft is L* 41, concrete 30 and asphalt 14: the aircraft stands 11 above concrete and 27 above asphalt, and the taxiway still shows against the apron. At 0.12 asphalt is L* 11 and at 0.08 it is 7, where an ordinary screen in a lit room shows black and a dark aircraft on a runway is gone. When the lights exist the floor may come down to about 0.12 away from them.

A dark blue aircraft (L* 10 at night) is the weak case at any floor. It is found by its label and its own lamps, not by lighting the ground more.

This is lighter than the truth. In the photographs an unlit runway at night is black, and an apron is bright only because it is floodlit.

## Stage by stage

- **+10, late afternoon.** A clear blue day with long shadows. Pale, almost white sky under the sun; full blue behind you. The sun side of a wall is warm, the ground is not. Nothing says evening yet.
- **+5, golden light.** The horizon under the sun turns yellow for about 10 degrees up, and the rest is still blue. Tails, walls and tower shafts facing the sun glow; flat ground only loses strength. Shadows are long and blue.
- **+2, just before sunset.** Orange at the horizon, gold on upright faces, and shadows losing their edge. The ground is plain grey, two thirds of day. First windows.
- **0, sunset.** The brightest thing is the sky, all of it. Orange low toward the sun, blue high up; away from it a soft pink over a blue-grey line. No shadows, no stars, and the ground is a little over half of day, neutral to cool. A calm, even light in which everything is easy to see.
- **-3, civil twilight.** The blue hour begins. A deep orange band below, violet-blue above, cool ground at under half. Windows read clearly and the lamps are on, but aircraft are still seen by the sky's light.
- **-6, end of civil twilight.** Aircraft against the glow are silhouettes. The sky away from the sun is an even deep blue about as light as the concrete. Lamps and windows now lead. A planet or two.
- **-9, nautical twilight.** A narrow rust-coloured band is left, and the rest is dark navy. The ground is lighter than the sky behind you. The first real stars, high up.
- **-12, last light.** A dim glow in one direction only. The ground is at its floor or close to it.
- **Night.** The sky is nearly black, never quite: a faint warm grey over a town at the horizon, blue-black overhead. The ground is dim, grey and readable; white aircraft are the lightest surfaces and windows the lightest points.

## What was measured

- **The sky outshines the ground at sunset, by a lot.** Against concrete on flat ground, at 0 degrees: 35 times at 5 degrees up toward the sun, 17 at 15 degrees, 4 at 45; away from it 5.5, 6 and 2.7 (medians of 10 clear HDR skies). At -6 the 45 degree values are 4 and 2.4, much the same: the whole scene dims together.
- **Sky colour at 45 degrees** hardly changes from +10 to -3 (b* -14 to -31 at L* 60), then deepens to about b* -25 to -29 at -6 and -9. All the drama is in the lowest 15 degrees. There is no green or olive in any of them: a* never goes below -6 in the medians.
- **Walls**, against flat ground: a wall facing the sun gets 4.4 times its light at +10, 4.9 at +5, 1.3 at 0 and 1.1 at -6. One facing away gets 0.36, 0.38, 0.64 and 0.41. The table shows a softened version, since an app wall that bright would burn out.
- **Clouds** toward the sun: lit edges 8 to 19 times concrete, shadow sides 1.5 to 5 times. Even the shadow side of a cloud is lighter than the ground: 1.5 to 5 times in every group but one, where trees got into the measurement.
- **Real brightness from the photographs** (shutter, aperture and ISO): airfield ground 45 to 95 cd/m2 at +0.2, a pale roof in shade 4 to 6 at -3.0 to -3.4. The sky away from the glow is 9 cd/m2 at -3.4, 0.8 at -5.9 and 0.07 at -9. A camera brings all of these back to a similar picture, so a photograph's exposure cannot be copied; its ratios and colours can.
- **Lamps.** At 0 none read. At -3 lit rooms and lamp points show clearly (Denver). At -5 to -6 they lead the picture (London, Weeze). At -9 a floodlit apron is about 25 times brighter than the sky (Perth).
- **Stars.** None in any picture above -6. One bright point at -7.3, few or none over lit airports even at night. That a full sky needs -12 or lower and no town is common knowledge, not something these pictures show.

**The eye, the camera and the choice.** The eye would see the ground at -6 as clearly dim but usable; a camera on automatic shows it either as day or as black under a bright sky. I chose the eye's version, with the ground about 10 L* lighter than the photographs have it beside the same sky, since a controller has to work in it.

## How today's app differs

Measured in the December pictures of KLAX, looking away from the sun.

| Sun | Sky high in the view, today | Target | Sky at the horizon, today | Target | Apron, today | Target |
|---|---|---|---|---|---|---|
| +1.8 | 67 | about 79 | 56, olive | 74 | 39 in shadow | about 62 |
| 0.0 | 35 | about 72 | 5 | 63 | 39 in shadow | 57 |
| -0.9 | 17, with stars | about 68 | 2 | about 60 | **74** | about 55 |

The sky is as dark at sunset as it should be at about -9, and its horizon is darker than it should ever be, and the apron grows from 39 to 74 in the minutes after sunset, because its shadow is switched off and nothing replaces it. That is the "too dark or too bright". Night darkening is off by default, so for most people the ground then stays at full day.

## What must not happen

1. A star before -6, or any star within 10 degrees of the horizon.
2. A sky darker than the ground while the sun is above -6.
3. Olive, green or brown anywhere in the sky.
4. A black horizon, black hills or black clouds, at any hour. The night horizon is the lightest part of the night sky.
5. The ground getting lighter as the sun goes down, at any moment.
6. A step: no layer changes by more than 1 L* for a tenth of a degree of sun.
7. Shadows ending before the sun's light does, or a shadow with the sun below the horizon.
8. One layer on its own curve: a day-bright roof, wall, aircraft or cab in a dark scene, or the reverse.
9. An orange wash over flat ground. Warm light belongs on what stands upright and faces the sun.
10. Windows lit as if at night while the sun is over +2, or lamps dimmed along with the scene.
11. Blue daylight in glass or paint after -6.
12. Asphalt under L* 12 while the airfield has no lights.

## How sure this is

- Heights from +10 to -3 are well covered. At -6 it is good, and at -9 there are 2 clear HDR skies (one with a moon) and 7 usable photographs. **At -12 the sky colours rest on one lake photograph** (-12.1) and two at -10; the night row is my choice, held to the airport photographs.
- No photograph of an airport at +10 with a place and a time was found; that row rests on HDR skies alone.
- The lux formula was written from memory of the published clear-sky fit. It gives 400 lux at the moment of sunset and 3.4 lux at -6, the known values, and the photographs agree with it within 2 stops down to -9. The builder should check its constants against a source.
- The preview is arithmetic on flat pictures. It has no shadows, no clouds, and the lit windows are taken from the app's own picture. It shows only the lowest 10 degrees of sky.
