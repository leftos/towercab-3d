# Droplets on the tower cab glass mock

TC3D-337, "Draw rain droplets on the tower cab glass".

## Question

How much of the glass should be under a drop in heavy rain?

## Looks

| Look | Share of the glass under a drop |
| --- | --- |
| B | about 5 percent |
| C | about 13 percent |
| D | about 25 percent |

## Answer

The owner chose C, drying in about 30 s, with its own switch, on by default. `CAB_GLASS_LOOK` in `src/renderer/constants/weather.ts` holds the look.

The drops of the mock were far larger than real ones for a window a few feet away. From lanes at the full size, a half, a third and a fifth, the owner chose the middle between a half and a third: `dropSize` in the same constant, which leaves the share of the glass under a drop as it is.

## Cost

Measured on the spike, C at High, 1920 x 1080: +0.18 ms median, within the noise.

## Pictures

The pictures were taken from the spike. Its looks B and D are gone, so this file cannot rebuild the comparison.
