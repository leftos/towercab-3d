"""KJFK Constellation: every place and size, with no Blender in it.

s runs back from the nose tip, y out from the axis to port, h up from the apron, all in metres. In the model +X points to the nose, so X = NOSE - s.

"brief" is docs/modelling/briefs/kjfk-constellation.md. Its letters: P published, A aerial photo of 2022 and 2024, M scaled in photos, C measured
with the solved cameras of May 2019, April 2023 and December 2025, S settled in the brief; "chosen" was settled here and judged on the stills.
"""

import math
from typing import NamedTuple

import numpy as np

NOSE = 15.2  # X of the nose tip (brief)
LENGTH = 35.41  # P


def spot(s, y, h):
    """A place on the aircraft in the model's axes."""
    return np.array([NOSE - s, y, h])


def smooth(points):
    """A line through points that never swings past them (a monotone cubic), as a function."""
    x, y = np.array(points, float).T
    step, slope = np.diff(x), np.diff(y) / np.diff(x)
    bend = np.r_[slope[0], np.zeros(len(x) - 2), slope[-1]]
    for i in range(1, len(x) - 1):
        a, b = slope[i - 1], slope[i]
        if a * b > 0:
            p, q = 2 * step[i] + step[i - 1], step[i] + 2 * step[i - 1]
            bend[i] = (p + q) / (p / a + q / b)

    def at(place):
        i = int(np.clip(np.searchsorted(x, place, "right") - 1, 0, len(x) - 2))
        t = min(max((place - x[i]) / step[i], 0.0), 1.0)
        far = t * t * (3 - 2 * t)
        return float(y[i] * (1 - far) + y[i + 1] * far + step[i] * (bend[i] * t * (1 - t) ** 2 - bend[i + 1] * t * t * (1 - t)))

    return at


# ---------------------------------------------------------------- fuselage (brief; heights C, radii C before s 10 and S behind it)
BODY_S = (0, 0.4, 1.2, 2.5, 4.5, 7, 10, 18, 21, 24, 27, 30, 33, 35.4)
BODY_MIDDLE = (3.50, 3.53, 3.60, 3.67, 3.88, 3.97, 3.95, 3.65, 3.51, 3.42, 3.43, 3.52, 3.72, 3.85)
RADIUS_S = (*BODY_S[:-1], 34.4, 35.2, 35.4)
BODY_RADIUS = (0.05, 0.45, 0.69, 1.07, 1.43, 1.67, 1.765, 1.765, 1.72, 1.55, 1.25, 0.90, 0.50, 0.38, 0.22, 0.08)  # blunt under the fin: May 2019
BODY_SIDES = 32
BODY_ROWS = (  # the first and the last one close the flat ends
    -0.01, 0, 0.03, 0.1, 0.2, 0.4, 0.7, 1.1, 1.5, 2.0, 2.6, 3.3, 4.0, 4.8, 5.8, 7, 8.4, 10, 12.7, 15.4, 18, 19.2, 20.4, 21.6, 22.8, 24, 25.2, 26.4,
    27.6, 28.8, 30, 31.2, 32.4, 33.5, 34.4, 34.8, 35.2, 35.32, LENGTH, LENGTH + 0.01,
)  # fmt: skip
CONE_END = 1.1  # the black nose cone

body_middle = smooth(list(zip(BODY_S, BODY_MIDDLE)))
_radius = smooth([(math.sqrt(s), r) for s, r in zip(RADIUS_S, BODY_RADIUS)])  # over the root of s the nose comes out round


def body_radius(s):
    shut = min(max(1 - max(-s, s - LENGTH) / 0.01, 0), 1)
    return _radius(math.sqrt(max(s, 0.0))) * shut


# ---------------------------------------------------------------- windows (size M, places C)
WINDOW, WINDOW_ROUND, WINDOW_UP = (0.40, 0.48), 0.11, 0.35  # size; radius of its corners (chosen); how far over the fuselage's middle
# Starboard has all of them. On the port side the door takes the place of the first four; its last two no photo shows, and they are as on starboard.
WINDOWS, PORT_FROM = (5.25, 6.05, 6.85, 7.7, 8.65, 11.0, 11.85, 12.75, 13.6, 14.75, 15.75, 16.5, 17.9, 18.95, 20.15, 23.5, 24.6), 4
# The cockpit's bars from the axis to one side: foot and head, each as s and either the distance from the axis ("y") or the height ("h").
# The brief gives s 2.7 to 3.9 and 0.45 m of height; the side panes have both, and the front ones lie flatter with the skin (chosen on its photos).
COCKPIT = (
    ((2.71, "y", 0.17), (3.50, "y", 0.16)),
    ((2.84, "y", 0.66), (3.54, "y", 0.58)),
    ((3.28, "h", 4.45), (3.64, "h", 4.89)),
    ((3.90, "h", 4.39), (3.90, "h", 4.84)),
)
COCKPIT_BAR = 0.05
MAST = {"s": 4.7, "wide": 0.06, "high": 0.9}

# ---------------------------------------------------------------- wing (plan A; heights M; thickness S)
WING_Y = (0, 6.1, 11.8, 18, 22.0)
WING = {
    "front": (14.4, 14.4, 14.4, 14.4, 14.4), "rear": (19.6, 18.9, 18.1, 17.3, 16.8), "middle": (2.95, 3.35, 3.75, 4.15, 4.45),
    "thick": (0.85, 0.72, 0.58, 0.40, 0.25),
}  # fmt: skip
WING_TIP = (22.86, {"front": 15.0, "rear": 16.4, "middle": 4.50, "thick": 0.06})
WING_ROWS = (1.0, 1.45, 1.62, 1.74, 1.86, 2.0, 2.18, 2.4, 2.7, 3.4, 4.5, 6.1, 7.8, 9.5, 11.8, 15, 18, 20, 21.5, 22.0)
WING_EDGE, WING_BOOT, WING_BOOT_Y = 0.05, 0.35, (2.7, 21.5)  # rear edge's thickness; the black front edge's depth, and from where to where (C)


class Fillet(NamedTuple):
    """How a wing flares into the body: where the two meet, how wide the flare is, and what it has reached there: how far the top is lifted and the
    underside lowered, how far the edges run out before and behind, and how far the rear edge has come down. From the part close of its depth on
    the lowered underside comes up again, and reaches the rear edge with none left."""

    at: float
    wide: float
    up: float
    down: float
    front: float
    rear: float
    sink: float
    close: float


# Its width is the brief's, the rest chosen on May 2019. Its top stays under the windows.
WING_FILLET = Fillet(at=1.74, wide=0.8, up=0.30, down=0.0, front=0.45, rear=1.1, sink=0.0, close=1.0)
# The plane lies on the body; its rear edge comes down to it and stays thin (chosen on May 2019).
TAIL_FILLET = Fillet(at=0.25, wide=0.8, up=0.10, down=0.40, front=0.25, rear=0.10, sink=0.28, close=0.6)

# ---------------------------------------------------------------- tail (plan A, heights C)
# Its plane ends outside the fins in a round stub: the brief's fins stand at 6.9 and its span is 15.2, and the photo of May 2019 shows the stub.
TAIL_Y = (0.8, 6.9)
TAIL = {"front": (31.7, 32.4), "rear": (34.7, 34.4), "middle": (4.35, 4.35), "thick": (0.30, 0.15)}
TAIL_TIP = (7.6, {"front": 33.2, "rear": 33.7, "middle": 4.35, "thick": 0.06})
TAIL_ROWS = (0.06, 0.14, 0.22, 0.31, 0.41, 0.5, 0.6, 0.7, 0.8, 0.92, 1.05, 2.5, 4.5, 6.3, 6.9)
TAIL_EDGE, TAIL_BOOT, TAIL_BOOT_Y = 0.04, 0.25, (0.6, 7.35)
FIN_Y, FIN_S, FIN_LONG, FIN_FOOT, FIN_TOP, FIN_THICK, FIN_EDGE = 6.9, 33.9, 2.9, 2.95, 7.5, 0.20, 0.03  # foot and length C, top P
# The oval is an egg: widest at this part of its height, rounder below than above, its top a little behind its middle (M, May 2019)
FIN_WIDEST, FIN_ROUND, FIN_LEAN = 0.40, (2.6, 1.75), 0.15
FIN_BOOT = (0.10, 0.93)  # parts of the height between which its front edge is black (M, May 2019)
FIN_BOOT_RUN = 0.45  # metres of height in which the black grows from nothing to its full depth, at both ends (brief)
FIN_ROOT = 3.82  # the middle fin begins inside the body

# ---------------------------------------------------------------- engines (M)
ENGINE_ROUND, ENGINE_END = 0.75, 17.8
# Middle C; turn is how far the first blade stands from upright, clockwise as seen from before the nose.
ENGINES = {6.1: {"front": 11.2, "middle": 3.15, "turn": 40}, 11.8: {"front": 12.0, "middle": 3.60, "turn": 0}}
# Behind the front face: depth and radius. The first three rows are the dark disc and the ring's inside (depth brief, the rest chosen).
COWL = ((0.25, 0.0), (0.25, 0.50), (0.06, 0.52), (0.0, 0.56), (0.03, 0.62), (0.18, 0.69), (0.45, 0.74), (0.85, ENGINE_ROUND))
COWL_DARK = 2
NACELLE = ((0.22, 0.75), (0.36, 0.745), (0.50, 0.70), (0.64, 0.60), (0.77, 0.44), (0.89, 0.25), (1.0, 0.06))  # part of the length, and radius
SCOOP = ((0.55, 0.0), (0.55, 0.17), (0.60, 0.20), (1.6, 0.20), (2.6, 0.17), (3.4, 0.08), (3.7, 0.0))  # depth and radius: 0.4 wide (brief)
SCOOP_SUNK = 0.02
HOUSING_Y = 6.1
HOUSING = ((13.0, 3.10, 0.05), (13.6, 3.00, 0.38), (14.4, 2.93, 0.53), (15.4, 2.92, 0.55), (16.4, 2.96, 0.53), (17.4, 3.06, 0.42),
           (18.2, 3.14, 0.27), (18.7, 3.19, 0.17), (19.0, 3.21, 0.06))  # fmt: skip

# ---------------------------------------------------------------- propellers
DISC, BLADE_LONG, BLADES = 0.8, 5.13 / 2, 3  # before the front face; P
HUB = ((-0.62, 0.0), (-0.60, 0.05), (-0.45, 0.14), (-0.22, 0.235), (0.05, 0.29), (0.30, 0.30), (1.10, 0.30), (1.10, 0.0))  # from the disc back
BLADE = (  # distance from the hub's axis, and width (0.5 at most C; the shape M, April 2023)
    (0.15, 0.20), (0.40, 0.26), (0.80, 0.39), (1.25, 0.475), (1.70, 0.50), (2.10, 0.485), (2.33, 0.43), (2.445, 0.36), (2.52, 0.25),
    (2.555, 0.12), (BLADE_LONG, 0.0),
)  # fmt: skip
BLADE_THICK, BLADE_PITCH, BLADE_TIP = 0.06, (38, 14), 0.12  # brief; degrees at hub and tip (chosen); the paler end

# ---------------------------------------------------------------- gear: s, y, radius, width, how far apart (M)
NOSE_WHEEL = {"s": 3.0, "y": 0.0, "radius": 0.425, "wide": 0.30, "apart": 0.5}
MAIN_WHEEL = {"s": 16.0, "y": 6.1, "radius": 0.625, "wide": 0.42, "apart": 0.8}
SKIRT = -0.4
NOSE_LEG, MAIN_LEG, BRACE = 0.18, 0.25, 0.10  # thickness
NOSE_LEG_TOP, MAIN_LEG_TOP = (3.45, 2.75), (16.0, 2.9)  # s and h, inside the body and the housing (chosen)
NOSE_BRACE, MAIN_BRACE = ((3.12, 1.15), (4.25, 2.75)), ((16.0, 1.45), (17.15, 2.8))  # from the leg up and back (chosen on the photos)
AXLE = 0.06  # radius
