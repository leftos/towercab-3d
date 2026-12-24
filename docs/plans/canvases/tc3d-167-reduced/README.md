# TC3D-167: what reduced building quality looks like

The question put to the owner with a rendered comparison: what should 3D buildings look like at the quality iPads and phones start with? Each option was shown at KSFO from the cab at noon and at 22:00, towards the town at 22:00, and close up.

| Option | Look | Graphics time spent on buildings, against Full |
|---|---|---|
| Full | As on a desktop | 100% |
| A | Walls past the fade range turn into a flat tint, day and night; at night the town goes dark | 62 to 81% |
| B | As A with half the range; the nearest terminal is half faded | 58 to 80% |
| C | A without the sky reflection; glass is near black by day | 62 to 78% |
| **A2, chosen** | As A by day, as Full at night | 66 to 84% by day, no saving at night |

Measured on an RTX 4090 at twice the resolution, lanes alternated, 1,440 samples per lane and view. No iPad was measured: if one struggles at night with A2, A at night is the fallback.

The answer is recorded on TC3D-167. To rebuild the pictures, set `u_fade`, `u_fadeStart` and `u_fadeEnd` on the buildings tileset's custom shader in the headless app (`docs/DRIVING_CONVENTIONS.md`).
