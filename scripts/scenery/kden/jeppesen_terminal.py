"""KDEN Jeppesen Terminal: the white tent roof with its 34 peaks, the kerb canopies, the side buildings and the north wing.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kden/jeppesen_terminal.py -- --out .tmp/scenery/kden-terminal

    --out DIR      where the GLB, jeppesen_terminal_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --choices      build both sides of the owner's four choices, each in a folder of its own, and render the stills that show them
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLBs already in --out
    --roof X, --ground X, --no-vault, --no-hotel
                   the other side of a choice for this run alone. Only what the switches below say is ever installed

How it is put together: the hall (fabric, its underside outside the glass, the glass walls under it) is one closed
shape. A quarter of the roof is computed and laid down four times. The fabric is a smooth sheet fitted to the
dossier's tables (class Sheet), so every corner takes its true normal from the sheet and not from the triangles.
Side buildings and north wing are height maps on a grid of plan lines (terraces). Five images are drawn here too: the
fabric's sheet, a trim sheet of level strips for glass and roofs (STRIP_SIZES), the wall panels, and the light at night on
the first two. The hotel beside the terminal is a second GLB from the same run. Both are then read back from disk and
measured.

Axes: the dossier's u (metres east of the middle line), v (north) and height run through the whole script; place()
alone turns them into Blender's X = v, Y = -u. Zero height is 1640.00 m above sea level, 7.6 m over the ground.

Sources in the comments: "brief" is docs/modelling/briefs/kden-jeppesen-terminal.md, "dossier" is
docs/modelling/dossiers/kden.md. L is lidar, M a photo with a solved camera, D measured for the brief, S an estimate
settled in the brief, "L again" lidar read again while building, "chosen" a choice made here.
"""

import argparse
import sys
from collections import Counter
from dataclasses import dataclass, replace
from functools import partial
from itertools import pairwise
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, extrude, ground_shade, normalised, prism, to_object, tube
from common.textures import rgb, to_linear, to_srgb

# ---------------------------------------------------------------- owner choices (brief, "Owner choices")
ROOF_GLOW = "amber"  # "amber", "neutral" or "plain": the roof at night
HOTEL = True  # False: the plain OSM box stands south of the tents; True: a simple model of the hotel, as a GLB of its own
DECKS = "decks"  # "recess" or "decks": what stands under the departures kerb
VAULT = True  # the glass vault under the south canopy


@dataclass(frozen=True)
class Choice:
    """One side of each of the four choices."""

    roof: str = ROOF_GLOW
    hotel: bool = HOTEL
    ground: str = DECKS
    vault: bool = VAULT


# ---------------------------------------------------------------- where it stands
AXIS = 0.53  # bearing of +X, which is v (dossier, L)
LATITUDE, LONGITUDE = 39.8493692, -104.6738442  # middle of the main roof (dossier, L)
GROUND = -7.6  # the ground at the origin (brief)
SKIRT = -16.5  # every outside wall runs down to here (brief)
SIDE_SKIRT, WING_SKIRT = SKIRT - 0.02, SKIRT - 0.04  # neighbours end a little apart, for two floors in one plane count as flicker
GROUND_ROWS = tuple(GROUND + z for z in (0.0, 0.15, 0.30, 1.40))  # heights where the darkening at the ground changes

# ---------------------------------------------------------------- tent roof, ridge lines: u, height (dossier, L)
PITCH = 18.288  # between two mast pairs
BAY = PITCH / 2  # from a mast line to the valley beside it
PAIRS = 8  # pairs n = -8 to 8
TALL_PAIRS = (2, 3)
RIDGE = {
    "typical": ((0, 29.5), (4, 29.9), (8, 30.5), (12, 31.7), (16, 33.75), (18, 35.1), (26, 33.8), (28, 30.8), (30, 28.35), (32, 26.1), (34, 24.3),
                (36, 22.7), (38, 21.2), (40, 20.0), (40.2, 19.9)),
    "tall": ((0, 35.1), (4, 35.5), (8, 36.25), (12, 37.4), (16, 39.3), (28, 36.4), (30, 34.0), (32, 31.7), (34, 29.7), (36, 27.85), (38, 26.0),
             (40, 24.5), (42, 23.2), (44, 21.9), (46, 20.7), (48, 19.6), (49, 19.4)),
    "end": ((0, 23.8), (4, 24.0), (8, 24.5), (12, 25.6), (16, 27.2), (18, 28.4), (19, 29.1), (26, 27.5), (28, 24.9), (30, 22.6), (32, 20.6),
            (34, 18.75), (36, 17.2), (38, 15.8), (40, 14.6), (40.2, 14.55)),
}  # fmt: skip
BESIDE_TALL = (1, 4)  # typical pairs next to a tall one: their ridge stands higher from the middle to the cap (brief, L)
BESIDE_RIDGE = ((0, 30.85), (4, 31.15), (8, 31.7), (12, 32.7), (16, 34.35), (18, 35.45))
MIDDLE = {0: 29.5, 1: 30.85, 2: 35.1, 3: 35.1, 4: 30.85, 5: 29.5, 6: 29.5, 7: 29.0, 8: 23.8}  # ridge at u 0 by pair (brief)
MIDDLE_REACH = 16.0  # the odd middle of n = 7 blends into the typical ridge line by here (brief)

# Valley lines, half way between two pairs (dossier, L)
VALLEY_U = (0, 6, 12, 18, 22.9, 26, 30, 32, 34)
VALLEY = {
    "typical": (27.2, 27.0, 26.6, 25.6, 23.9, 22.6, 20.8, 19.75, 19.35),
    "mixed": (31.2, 31.05, 30.7, 29.45, 26.8, 24.8, 21.9, 20.35, 19.5),
    "tall": (32.6, 32.35, 31.7, 30.0, 27.4, 25.5, 22.6, 20.8, 19.75),
    "end": (24.75, 24.65, 24.3, 23.5, 21.8, 20.5, 18.6, 17.65, 17.25),
}

# The surface between ridge and valley: u, then heights by distance from the mast line (dossier, L)
BETWEEN = (0, 1.5, 3.0, 4.6, 6.1, 7.6, 9.144)
SURFACE = {
    "typical": (
        (0, 29.5, 29.1, 28.7, 28.3, 27.9, 27.5, 27.2), (8, 30.5, 30.0, 29.3, 28.7, 28.0, 27.4, 26.9), (16, 33.75, 32.6, 31.3, 29.9, 28.6, 27.2, 26.1),
        (20, None, None, 33.0, 30.5, 28.5, 26.4, 25.0), (22.9, None, None, 32.3, 29.5, 27.4, 25.5, 23.95),
        (26, 33.7, 32.6, 30.1, 27.7, 25.85, 24.1, 22.6),
        (30, 28.3, 27.4, 26.3, 25.1, 23.5, 22.0, 20.8), (34, 24.3, 23.5, 22.6, 21.5, 20.5, 19.55, 19.3), (38, 21.2, 20.5, 20.1),
    ),
    "tall": (
        (0, 35.1, 34.9, 34.4, 33.9, 33.45, 33.0, 32.6), (8, 36.25, 35.7, 35.0, 34.25, 33.5, 32.8, 32.2),
        (16, 39.3, 38.25, 36.8, 35.3, 33.9, 32.3, 31.0),
        (20, None, None, 38.3, 35.5, 33.2, 30.9, 29.0), (22.9, None, None, 37.65, 34.1, 31.65, 29.2, 27.4),
        (26, None, 37.9, 34.4, 31.5, 29.25, 27.2, 25.3),
        (30, 34.0, 32.1, 30.2, 27.9, 25.9, 24.0, 22.6), (34, 29.7, 28.0, 26.1, 24.2, 22.5, 20.6, 19.8), (38, 26.0, 24.6, 22.95, 21.2, 20.5),
        (42, 23.2, 21.7),
    ),
    # From the end pair towards the next one (L again). The brief's estimate, the typical shape, comes out too fat here.
    "end": (
        (0, 23.8, 24.55, 24.71, 24.62, 24.47, 24.5, 24.75), (8, 24.5, 25.35, 25.22, 24.87, 24.57, 24.4, 24.55),
        (12, 25.6, 26.3, 25.78, 25.19, 24.65, 24.25, 24.3),
        (16, 27.2, 27.6, 26.69, 25.6, 24.7, 23.9, 23.8), (18, 28.4, 28.3, 27.02, 25.85, 24.69, 23.6, 23.45),
        (20, 29.9, 29.04, 27.33, 25.86, 24.42, 23.1, 22.7),
        (24, None, 28.81, 26.52, 24.63, 23.23, 21.9, 21.4), (26, 27.5, 27.07, 25.57, 23.9, 22.43, 21.03, 20.45),
        (28, 24.9, 24.53, 24.03, 22.72, 21.48, 20.16, 19.5),
        (30, 22.6, 22.39, 21.99, 21.44, 20.46, 19.27, 18.6), (32, 20.6, 20.57, 20.07, 19.6, 19.02, 18.35, 17.63),
        (34, 18.75, 18.75, 18.34, 17.77, 17.44, 17.1, 17.25),
        (36, 17.25, 17.04, 16.66, 16.24), (38, 15.8, 15.64, 15.44),
    ),
    # A tall pair towards a typical one, and the typical one towards the tall (brief, L)
    "tall, mixed": (
        (0, 35.1, 34.5, 33.85, 33.15, 32.55, 31.9, 31.2), (8, 36.25, 35.35, 34.5, 33.65, 32.7, 31.85, 30.95),
        (12, 37.4, 36.35, 35.3, 34.15, 33.0, 31.85, 30.7), (16, 39.3, 38.2, 36.65, 35.0, 33.45, 31.9, 30.0),
        (20, None, None, 38.45, 35.55, 33.1, 30.8, 28.4), (22.9, None, None, 38.0, 34.2, 31.55, 29.25, 26.8),
        (26, None, 38.4, 34.75, 31.95, 29.45, 27.05, 24.8), (28, 36.4, 35.0, 32.8, 30.2, 27.65, 25.5, 23.4),
        (30, 34.0, 32.45, 30.6, 28.3, 26.0, 24.0, 21.9), (32, 31.7, 30.3, 28.35, 26.35, 24.3, 22.2, 20.35),
        (34, 29.7, 28.3, 26.45, 24.4, 22.55, 20.5, 19.5), (38, 26.0, 24.75, 23.1, 21.2),
    ),
    "typical, mixed": (
        (0, 30.85, 31.0, 30.95, 30.85, 30.8, 30.75, 31.2), (8, 31.7, 31.7, 31.4, 31.1, 30.8, 30.5, 30.95),
        (12, 32.7, 32.45, 31.95, 31.4, 30.8, 30.25, 30.7), (16, 34.35, 33.7, 32.8, 31.85, 30.9, 29.9, 30.0),
        (20, None, None, 34.0, 32.05, 30.25, 28.6, 28.4), (22.9, None, None, 33.2, 30.8, 28.9, 27.2, 26.8),
        (26, 33.8, 32.6, 30.75, 28.75, 27.15, 25.4, 24.8), (28, 30.85, 30.1, 29.05, 27.25, 25.6, 24.1, 23.4),
        (30, 28.4, 27.65, 26.7, 25.6, 24.1, 22.7, 21.9), (32, 26.25, 25.5, 24.6, 23.45, 22.45, 21.25, 20.35),
        (34, 24.4, 23.7, 22.75, 21.65, 20.55, 19.55, 19.5),
    ),
}  # fmt: skip
# Close to the caps, where the tables only say "cap": u, distance from the mast line, height (L again)
NEAR_CAP = {
    "typical": ((20, 2.5, 33.56), (21.5, 2.5, 33.76), (22.4, 2.5, 33.54), (23.5, 2.5, 32.89), (25, 2.0, 32.66), (25, 2.5, 31.65),
        (26, 2.0, 31.74), (18.5, 0, 35.46)),
    "tall": ((20, 2.5, 39.36), (21.5, 2.5, 39.66), (22.4, 2.5, 39.43), (23.5, 2.5, 38.68), (25, 2.0, 38.5), (25, 2.5, 37.0), (26, 2.0, 36.75)),
    "end": ((21.5, 1.5, 29.4), (21.5, 2.0, 28.59), (22.4, 2.0, 28.52), (22.4, 2.5, 27.76), (23.5, 1.5, 28.98), (23.5, 2.0, 28.07),
        (25, 1.0, 28.62), (25, 0, 29.3), (20.5, 0, 30.54)),
}  # fmt: skip

# Side edge of the fabric: distance from the mast line, u, height (dossier, L; the blunt end of a typical point brief, L)
BLUNT = 0.6  # half the width of the blunt end of a typical point, of a corner and of a canopy's tip (brief, L)
EDGE = {
    "typical": ((0, 40.2, 19.9), (BLUNT, 40.2, 19.9), (1.5, 39.5, 19.8), (2.25, 38.5, 20.0), (3.0, 37.75, 20.1), (4.5, 36.5, 20.0), (6.0, 35.5, 19.8),
                (7.5, 34.75, 19.3), (9.144, 34.4, 19.2)),
    "tall": ((0, 49.0, 19.4), (0.75, 48.5, 19.6), (1.5, 45.7, 20.3), (2.25, 43.8, 20.5), (3.0, 42.0, 20.8), (4.5, 39.4, 20.75), (6.0, 37.4, 20.45),
             (7.5, 35.6, 19.9), (9.144, 34.5, 19.5)),
}  # fmt: skip
EDGE_VALLEY = {"typical": 34.4, "mixed": 34.45, "tall": 34.5, "end": 34.4}  # u where two scallops meet (brief)
SHADED_VALLEY = 31.2  # beyond this u the normals follow the sheet and not the shared valley line, whose flat end would show as a pale streak
SHADED_OVER = ((28.0, 32.0), (0.01, 1.5))  # u, and how far to either side the slope for the normals is taken, so that small swells do not show
CORNER = (40.2, 14.55)  # u and height of the corners at the end pairs (brief, L)

# End canopies by distance out from the end mast line (dossier, L)
OUTWARD = (0, 1.5, 3.0, 4.5, 6.0, 7.5, 9.0, 10.5, 12.0, 13.5)
CANOPY = (
    (0, 23.8, 22.7, 21.75), (8, 24.5, 23.4, 22.1, 21.0), (16, 27.2, 25.65, 23.9, 22.3, 20.8, 19.2),
    (20, 29.9, 27.5, 25.5, 23.5, 21.6, 19.9, 18.25, 16.7),
    (22.9, None, 29.7, 26.45, 24.1, 22.05, 20.3, 18.5, 16.9, 15.4, 14.35), (26, 27.5, 25.15, 23.2, 21.45, 19.6, 17.9, 16.4, 15.1),
    (30, 22.6, 21.1, 19.3, 17.8, 16.3),
    (34, 18.75, 17.5, 16.05, 15.4), (38, 15.8, 14.8),
)  # fmt: skip
ARCH = (3.9, 21.5)  # middle of the outline at u 0: distance out from the end masts, height (brief)
TIP = (22.9, 13.1, 14.45)  # u, distance out, height (brief)
ARCH_BEND = 18.0  # metres: the smaller, the straighter the arch runs out to the tips; so it follows the lidar's edge within 0.4 m (L again)
TIP_SAG = 0.35  # how far the edge from tip to corner hangs inside a straight line, metres (L again)

FABRIC = 0.12  # thickness, and height of the border (brief)
GLASS_U, GLASS_V = 33.5, 136.0  # lines of the clerestory and of the end walls (brief)

CANOPY_RIM = (
    (4, 21.2),
    (8, 20.5),
    (12, 19.1),
    (16, 17.8),
    (20, 15.4),
    (26, 14.8),
    (30, 15.3),
    (34, 15.2),
    (38, 14.8),
    (40, 14.65),
)  # heights along the edge (L again)

# The roof's mesh. A block of cells round each cap gives way to rings that follow the cap's own foot.
COLUMNS = (0, 2, 4, 6, 8, 10, 12, 13.7, 15.4, 16.9, 18.4, 19.9, 21.1, TIP[0] - BLUNT, TIP[0] + BLUNT, 24.7, 26.0, 27.4, 28.9, 30.4, 32.0, GLASS_U)
ROWS = (0, BLUNT, 1.5, 2.6, 3.8, 5.0, 6.3, 7.7, BAY)
WALL_ROW = GLASS_V - 7 * PITCH  # the end wall's line, in the bay between the last pair but one and its valley
OUTER = 8  # steps from the clerestory to the edge
CANOPY_STEPS = 5  # steps of an end canopy beyond the rings
HOLE = (8, 18, 4)  # first and last column and last row of the rings' block
RINGS = 5
NECK_RINGS = 6  # from the foot of an end cap's neck outward, closest together there

# ---------------------------------------------------------------- caps (brief, D)
SPIRE_U = 22.4
SPIRE = (0.225, 0.03)  # radius at foot and tip
SEGMENTS = 24
DARK_LINE = 0.05  # height of the dark line under a hood's foot (brief)
PROUD = 0.08  # the foot of a hood stands this far off what is under it (brief)
RING_SEAT = 1.03  # the fabric ends this far out round a ring's foot, as a share of its size
BURIED = (
    0.03  # a cap's hidden foot ends this far under the fabric's edge. Deeper, its flat bottom showed through the fabric in the app as dark dashes
)
CLEAR = 1.12  # heights read closer to a cap than this, as a share of the line where the fabric ends, are partly the cap's own and are left out


class Cap:
    """One kind of peak. Ellipses are (u inside, u outside, half width along the building, height inside, height outside)."""

    def __init__(self, top, foot, tip, ring=None, egg=0.0, opening=True, neck=None):
        self.top, self.foot, self.tip, self.ring, self.egg, self.opening = top, foot, tip, ring, egg, opening
        self.neck = neck  # radius and height where a narrow neck of fabric begins to flare
        self.base = ring or foot  # what the fabric runs up to
        # Where the fabric ends: share of the size, and metres below the foot.
        self.seat, self.drop = (RING_SEAT, 0.0) if ring else (1 - PROUD / foot[2], DARK_LINE)

    def loop(self, ellipse, grow=0.0, lift=0.0):
        """Points round an ellipse, moved out by grow and up by lift."""
        inside, outside, half, z0, z1 = ellipse
        middle, reach = (inside + outside) / 2, (outside - inside) / 2
        turn = 2 * np.pi * np.arange(SEGMENTS) / SEGMENTS
        x, y = np.cos(turn), np.sin(turn)
        across = (reach + grow) * x
        return np.column_stack([middle + across, (half * self.taper(x) + grow) * y, (z0 + z1) / 2 + (z1 - z0) / 2 * across / reach + lift])

    def around(self, share, lift=0.0):
        """Points round what the fabric runs up to, drawn in to a share of its size on the same plane."""
        inside, outside, half, z0, z1 = self.base
        cut, fall = (outside - inside) / 2 * (1 - share), (z1 - z0) / 2 * (1 - share)
        return self.loop((inside + cut, outside - cut, half * share, z0 + fall, z1 - fall), lift=lift)

    def fabric_top(self, u):
        """Height of the line where the fabric ends under this cap."""
        inside, outside, _, z0, z1 = self.base
        return z0 + (z1 - z0) * (np.asarray(u) - inside) / (outside - inside) - self.drop

    def taper(self, x):
        """How much narrower than an ellipse the outer end is."""
        return 1 - self.egg * np.tanh(x)

    def away(self, u, dv):
        """1 on the line the fabric runs up to, more outside it."""
        inside, outside, half = self.base[:3]
        x = (u - (inside + outside) / 2) / ((outside - inside) / 2)
        return np.hypot(x, dv / (half * self.taper(x))) / self.seat


CAPS = {
    "typical": Cap((20.3, 24.4, 1.3, 39.05, 38.4), (18.8, 25.6, 2.1, 35.8, 35.5), 42.3),
    "tall": Cap((20.3, 24.4, 1.15, 45.05, 44.1), (18.4, 26.05, 1.825, 41.85, 41.85), 48.4, ring=(16.8, 26.85, 2.4, 39.6, 39.6), egg=0.12),
    "end": Cap(
        (SPIRE_U - 0.75, SPIRE_U + 0.75, 0.75, 33.3, 33.3),
        (SPIRE_U - 1.1, SPIRE_U + 1.1, 1.1, 32.35, 32.35),
        34.9,
        opening=False,
        neck=(1.2, 31.0),
    ),
}
END_SPIRE = ((33.28, 0.14), (34.1, 0.05), (34.12, 0.04), (34.9, 0.04))  # height and radius: a cone, then a thin rod (brief)

# ---------------------------------------------------------------- drums beyond the fabric's points, fittings, posts (brief, L)
DRUM = ((0.65, 0.55), 1.15)  # radius at the flat top and at the foot, height
DRUMS = {"typical": (41.05, 19.95), "corner": (41.1, 14.5)}  # u of the middle and top, on the mast line
TIP_DRUM = (TIP[0], PAIRS * PITCH + 13.946, 14.45)  # u, v and top beyond the tips of the end canopies
FITTING = 0.12  # thickness of the bar that joins the fabric to a drum
PALE_FITTING = (0.5, 0.35)  # at the four end corners: its width along the building and its depth, in white
TALL_FITTING = ((48.9, 49.65), 19.3)  # u from and to and height of the bar from a tall point to the shed's wall
DRUM_POST = 0.125  # radius of the post under a typical drum
VALLEY_POST = ((33.45, 33.8), 0.15)  # u from and to, half its width along the building

# ---------------------------------------------------------------- what holds the ends of the roof (brief, "Ties at the end corners", "Southern tips")
END_V = PAIRS * PITCH  # the end mast line
TIES = {-1: ((41.5, 13.77), (76.5, 8.13)), 1: ((41.5, 13.81), (66.0, 8.69))}  # south and north: u and height, inside the drum and in the pier (L)
TIE = 0.05  # radius of the ties and of the rods at the southern tips
SOUTH_PIER = ((75.5, 79.3), (-147.6, -145.0), 8.4)  # u, v, top (L)
NORTH_PIER = ((145.8, 146.8), 68.0, ((60.5, -1.9), (64.8, 8.9)))  # v, its straight side, and its slanting side as u and height (L)
END_MAST = (TIP[0], 0.5, 30.0)  # u, radius, and the height where it ends in the neck of the fabric
TIP_STRUTS = (0.2, 13.45, ((20.1, -157.2), (29.0, -157.0)), 5.5)  # radius, height in the drum, u and v of the feet, their height (L; thickness S)
TIP_RODS = (13.9, ((20.5, -170.4), (28.9, -170.5)), 5.5)  # the same for the tie rods, which run outward where the struts run inward
TIP_BLOCKS = (1.0, (*TIP_STRUTS[2], *TIP_RODS[1]), 5.9)  # half their width, middles, top
UPRIGHTS = (6.1, 5, 0.15, 0.15)  # on both end walls: apart, how many either side of the middle, half their width, how far proud (spacing M, width S)

# ---------------------------------------------------------------- shape of the hoods
HOLLOW = 0.05  # how far the sides of a hood sink in half way (chosen; "slightly hollow" in the brief)
SWELL = 0.04  # the small end caps swell by this much instead (brief)
OPENING = ((20.9, 22.1), 0.7)  # u from and to, half its size along the building (brief: 1.2 by 1.4 m; place chosen beside the spire)

# ---------------------------------------------------------------- kerb canopies
KERB_PITCH = 9.144
KERB_HALF = KERB_PITCH / 2
KERB_LAST = 14  # peaks at 9.144 k, k = -14 to 14 without -5 and 5 (dossier, L)
KERB_TALL = (4, 6)
KERB_MAST = 79.5  # u of the peaks
KERB_FABRIC = 0.10  # thickness (brief)
KERB_U = (76, 77, 78, 79, 80, 81, 82, 84, 86, 87, 88)
# Heights by distance from a peak along the building, then by u (first and last row dossier, L; between them L again).
# None: hidden, beyond the edge, or spoilt by the cone on the peak.
KERB = {
    "typical": (
        (0, 17.2, 18.1, 19.2, None, 20.6, 19.8, 19.2, 18.3, 17.55, 17.2, 17.0),
        (0.8, 17.24, 17.6, 18.56, 19.69, 19.74, 19.29, 18.88, 18.12, 17.46, 17.15),
        (1.7, None, 17.28, 17.8, 18.62, 18.79, 18.6, 18.37, 17.87, 17.33, 17.13),
        (2.3, None, 17.27, 17.4, 17.96, 18.23, 18.17, 18.07, 17.71, 17.28, 17.13),
        (3.0, None, 17.18, 17.11, 17.39, 17.66, 17.75, 17.73, 17.54, 17.22, 17.1),
        (3.8, None, 17.3, 16.89, 16.91, 17.1, 17.31, 17.41, 17.38, 17.19, 17.1),
        (KERB_HALF, None, 17.4, 16.8, 16.6, 16.75, 17.1, 17.3, 17.3, 17.2, 17.1),
    ),
    "tall": (
        (0, 18.9, 20.2, 21.5, None, 23.0, 22.0, 21.2, 20.05, 19.1, 18.73, 18.4),
        (0.8, 18.38, 19.1, 20.1, 21.45, 21.52, 20.88, 20.42, 19.56, 18.81, 18.44),
        (1.7, None, 18.28, 18.98, 19.93, 20.12, 19.83, 19.58, 19.07, 18.52, 18.22),
        (2.3, None, 18.05, 18.25, 18.92, 19.19, 19.19, 19.04, 18.78, 18.3, 18.13),
        (3.0, None, 17.83, 17.77, 18.13, 18.32, 18.51, 18.52, 18.39, 18.14, 18.02),
        (3.8, None, 17.3, 17.4, 17.42, 17.63, 17.83, 18.03, 18.08, 17.95, 17.76),
        (KERB_HALF, None, 17.3, 17.0, 16.6, 16.67, 17.3, 17.57, 17.8, 17.8, 17.63),
    ),
    # Between the two tall ones, lowest in the middle: 17.7 m at u 79.5 (brief, L)
    "gap": (
        (0, 18.9, 20.2, 21.5, None, 23.0, 22.0, 21.2, 20.05, 19.1, 18.73, 18.4),
        (0.8, 19.3, 20.28, 20.95, 21.76, 21.92, 21.82, 21.35, 20.44, 19.41, 18.95, 18.58),
        (1.5, 18.53, 19.3, 20.1, 20.76, 20.88, 20.85, 20.7, 20.16, 19.48, 19.1, 18.76),
        (2.3, None, 18.45, 19.14, 19.77, 20.1, 20.2, 20.16, 19.82, 19.27, 18.97, 18.67),
        (3.0, None, None, 18.4, 19.02, 19.5, 19.7, 19.73, 19.53, 19.12, 18.86, 18.57),
        (4.5, None, None, None, 18.1, 18.6, 18.9, 19.04, 19.05, 18.8, 18.65, 18.43),
        (6.0, None, None, 17.55, 17.6, 18.04, 18.35, 18.58, 18.7, 18.59, 18.47, 18.35),
        (7.5, None, None, 17.5, 17.57, 17.84, 18.1, 18.37, 18.51, 18.44, 18.38, 18.34),
        (KERB_PITCH, None, None, 17.45, 17.56, 17.93, 18.11, 18.3, 18.45, 18.41, 18.34, 18.3),
    ),
    # Beyond the last peak, where the canopy runs out to a point (L again; the brief's table does not cover it)
    "end": (
        (0, 17.2, 18.1, 19.2, None, 20.6, 19.8, 19.2, 18.3, 17.55, 17.2, 17.0), (0.75, None, 17.6, 18.8, 19.9, 20.0, 19.3, 18.8, 17.85, 17.3),
        (1.5, None, None, 18.07, 19.25, 19.3, 18.86, 18.45, 17.56, 17.14), (2.25, None, None, None, 18.76, 18.75, 18.38, 17.96, 17.37),
        (3.0, None, None, None, 18.13, 18.3, 17.92, 17.6), (3.75, None, None, None, 17.7, 17.78, 17.52, 17.34),
        (4.5, None, None, None, 17.42, 17.43, 17.28),
        (5.25, None, None, None, 17.17, 17.15),
    ),
}  # fmt: skip
KERB_END = 6.4  # the point lies this far beyond the last peak, on the line of the peaks (L again)
KERB_TOP = {"typical": 21.6, "tall": 24.0}  # the fabric under the cone, so that the peak as the lidar saw it is at 21.9 and 24.3
KERB_CONE = 0.5  # height of the cone on a peak (S)
KERB_ROD = (0.04, 0.8)  # radius and height of the rod on it (S)
KERB_COLUMN = (0.45, 16.0)  # radius and top (dossier, L; top brief)
KERB_STRUT = 0.075  # radius (brief)
KERB_STRUT_HEAD = 0.2  # they start this far under the column's top (brief)
KERB_STRUT_ENDS = {"typical": (87.6, 76.3, 21.0), "tall": (88.8, 75.9, 23.4)}  # u outward and inward, and height of the upright one (brief)
KERB_OUTER = {"typical": 88.1, "between": 87.5, "tall": 89.3, "gap": 88.5}  # u of the outer edge (brief; gap L again)
KERB_INNER = {"typical": 75.8, "between": 77.3, "tall": 75.4, "gap": 78.15}  # u of the inner edge (L again)
KERB_ACROSS = ((0, 0.35, 0.65, 0.85), (0, 0.07, 0.18, 0.34, 0.55, 0.78, 1))  # steps from inner edge to peak, and from peak to outer edge
KERB_ROWS = {
    "typical": (0, 0.5, 1.2, 2.2, 3.3, KERB_HALF),
    "gap": (0, 0.5, 1.2, 2.2, 3.3, 4.6, 6.0, 7.5, KERB_PITCH),
    "end": (0, 0.5, 1.2, 2.2, 3.3, 4.4, 5.5, KERB_END),
}

# ---------------------------------------------------------------- side buildings, u either side of the middle (dossier, L, unless marked)
SIDE_U = (33.3, 35.0, 50.0, 66.0, 70.0, 75.0, 76.9, 77.0, 79.0)  # plan lines; the first lies inside the hall
NOTCH_V = 135.9  # inside u 35 the side buildings end with the hall's end walls
SOUTH_V, NORTH_V = -138.7, 138.5  # glass walls (M; north S)
SOUTH_CORNER, NORTH_CORNER = (-139.4, -131.0), (131.0, 141.8)  # corner blocks, u 66 to 79 (M; north L again)
FLAT, LINK, STRIP, LOW_BAY, CORNER_TOP, PARAPET = 15.7, 15.6, 15.9, 14.7, 16.1, 16.4
PARAPET_WIDTH = 0.3
PLANT_BOXES = ((-138.0, -131.0, 19.25), (-51.5, -39.9, 19.25), (39.9, 51.6, 19.25), (127.3, 141.3, 19.5))
NORTH_BOX_NOTCH = 131.3  # outside u 75 the northern box begins here, clear of the last kerb peak (L again)
OPENINGS = ((-123.5, -116.0), (-103.0, -95.0), (-87.5, -79.0), (-65.0, -58.5), (-32.5, -25.0), (-11.5, -4.0))  # and mirrored to the north
PIT_FLOOR = 9.6  # just over the upper dark band under the kerb, which reaches in below it (brief, S)
LOW_BAY_ROUND = 3.0  # corner radius of the lower roofs (chosen, from the photo of 29 September 2019)
SHEDS = ((-132.6, -51.2), (-39.8, 40.9), (52.0, 132.6))
SHED_WALL, SHED_FOOT = (49.6, 20.4), (66.0, 15.9)
PLANT_DECKS = ((38.0, 46.0), 3.0, 124.0, 17.4)  # u, half length, v either way, top (S)
KERB_WALL, KERB_FRONT = 77.0, 77.5  # wall below the slab; glass above it (brief)
SLAB = ((77.0, 90.0), 139.0, 10.6, 0.8)  # u, v either way, top, thickness (brief)
ENTRANCES = ((-92.0, 0.0, 92.0), 7.0, (77.3, 82.0), 3.2)  # middle, half length, u, height (brief; length S)
GLASS_FRONT = ((40.0, 52.0), (77.2, 78.0), 17.5)  # v either way, u, top (M)
RECESSES = ((-4.2, 3.4), (5.0, 9.4))  # dark bands sunk into the wall under the kerb (brief, choice 3)
RECESS = 2.0  # how deep
RECESS_PIER = (0.75, 0.03)  # piers across both bands under every column: half their width (brief), and how far they stand back from the wall (chosen)
SOUTH_FOOT = 5.5  # plaza level: glass above, plain wall below (brief)
SOUTH_BANDS = ((5.6, "tan"), (15.9, "side glass"), (99, "white"))  # tops of the bands (M); black and clear glass are on the trim sheet
CORNER_BANDS = ((5.6, "tan"), (CORNER_TOP, "corner glass"), (99, "panel"))  # the plant box over a corner block is panelled down to its roof
DOOR_BLOCK = (7.0, 2.0, 9.0)  # half width, depth, top (S)

# ---------------------------------------------------------------- the raised ground with "decks" (brief, choice 3: L, columns S)
ROAD_DECK = ((77.02, 113.0), 131.05, (9.4, 10.6))  # u, v either way (5 cm past the kerb front's end), underside and top. It starts 2 cm off the wall
ROAD_PARAPET = (0.3, 1.1)  # thickness (chosen) and height
ROAD_COLUMNS = ((95.0, 111.0), 7, 0.6)  # u, how many mast lines either side of the middle, radius
PLAZA = (77.0, (-186.0, -135.9), 5.6)  # half width, v, top
PLAZA_SKIRT = SKIRT - 0.06

DARK_FLOOR = ((76.98, 90.0), 131.02, -7.0)  # u, v either way, top: over the app's highest ground here, -7.25 m, to hide the satellite picture

# ---------------------------------------------------------------- the glass vault south of the hall (brief, choice 4: L): the plaza roof
# Its middle lies at u 0: the lidar's two sides, the walls and the posts are all even about it, not about the brief's 0.3.
VAULT_CURVE = ((0, 17.05), (3, 16.9), (6, 16.35), (9, 15.2), (12, 13.7), (15, 12.0), (17, 10.5), (18, 9.4), (18.5, 8.9))  # from the middle, height
VAULT_PLAN = ((-228.8, 0), (-222, 13), (-212, 18.5), (-198, 18.5), (-184, 18.5), (-175, 16), (-165, 13.5), (-160, 10), (-155, 7.5), (-148.5, 0))
VAULT_ROWS = (0, 0.12, 0.5, 1.1, 2.0, 3.2, 4.8, 6.8, 9.5, 12.5, 16.5, 21.0, 26.0, 31.0, 35.0, 38.5, 43.0)  # from the north tip to where it is widest
VAULT_ROWS_SOUTH = (24.0, 20.0, 16.8, 13.5, 10.5, 8.0, 5.8, 4.0, 2.5, 1.4, 0.6, 0.15, 0)  # and from there to the south tip
VAULT_ACROSS = 24  # steps across
VAULT_GLASS, VAULT_EDGE = 0.25, (0.5, 1.1)  # thickness; width and depth of the pale edge beam (corrections, M). The station roof has the same
VAULT_WALL = ((18.25, 18.75), (-212.0, -184.0))  # u either way, v
VAULT_POSTS = (0.2, 9.0, (-162.0, -176.0))  # radius, u either way, v (S)

# ---------------------------------------------------------------- the glass roof over the rail station, south of the podium (corrections: L)
# From the middle, height. The last pair is chosen: the curve runs on below ground at the slope it has there
STATION_CURVE = (
    *((0, 5.73), (2, 5.62), (4, 5.42), (6, 5.08), (8, 4.58), (10, 3.93), (12, 3.11), (14, 2.12), (16, 0.94)),
    *((18, -0.42), (20, -1.97), (22, -3.99), (24, -6.54), (26, -9.07), (27.2, -10.6)),
)
STATION_SOUTH = ((-272.4, 0), (-271.9, 4), (-270.5, 8), (-268.2, 12), (-264.4, 16), (-259.0, 20), (-255.4, 22), (-251.3, 24), (-239.0, 27.2))
STATION_NORTH = ((-225.8, 24), (-221.5, 22), (-218.2, 20), (-215.5, 18), (-213.4, 17))  # v and half width, as above; the last is at the wall
STATION_WALL = -213.4  # it ends here, 0.1 m inside the podium
STATION_STEPS = (12, 12)  # steps across on either side: beside the wall, and from there out to where it is widest
STATION_FOOT = 24.3  # further from the middle its beam is a wall that runs down to the skirt
# Top: 0.3 m over the app's highest ground inside the outline, -7.30 m with terrain flattening on. How far inside the edge (chosen). Shade at the
# south point and at the wall
STATION_FLOOR = (-6.99, 0.1, (0.75, 0.55))
STATION_BACK = ((-213.6, -213.45), 24.0, 0.2)  # the glass wall behind it: v, half width, how far its top lies under the roof's curve
# Where floor, back wall and beam end. With terrain flattening off the railway's cutting is there, and the ground lies as low as -21.5 m
STATION_SKIRTS = (-22.0, -22.02, -22.04)

# ---------------------------------------------------------------- north wing, u from west to east (dossier, L, unless marked)
WING_V = 135.8  # begins just inside the hall's north wall (brief)
WING_TOP, WING_EDGE, WING_HALF, WING_INNER = 11.05, 11.3, 33.3, 7.7
WEST_END, WEST_STRIP, STRIP_END = 220.8, -17.8, 237.0  # the west wing, and the strip that runs on (brief, D: u -18; here on the cross block's line)
SPINE_TOP, SPINE_EDGE = 15.9, 17.7
CROSS = (17.8, 237.0, 248.0, 22.15)  # half width, v from and to, top
CROSS_CROWN = (10.0, 24.3)  # half width and height of the low vault on it (height L; width L again)
NORTH_END = 253.0
WELLS = ((12.0, 17.5), (244.4, 247.6), 19.9)  # sunk into the cross block's roof: u either way, v, floor (brief, L)
BRIDGE = (10.0, 11.0, 22.1)  # half width, underside, top (brief)
WEST_DECK, SIDE_DECK, EAST_DECK = 4.95, 4.6, 5.05
SIDE_DECKS = (53.0, 156.7)  # u and v of their far corner
DECK_JOINT = (35.05, 138.45)  # u and v where the side decks end, 5 cm inside the side building
EAST_DECKS = (69.0, 245.0)
GREY_BOX = ((58.0, 67.0), (239.0, 248.0), 7.4)  # brief, D
WING_GLASS = (6.0, 11.0)  # glass between these heights, masonry below (M)
GEAR = (5.5, (162.0, 186.0, 210.0, 232.0), 2.5, 1.5)  # u either way, v, side, height (brief)

# ---------------------------------------------------------------- the hotel south of the tents, a model of its own (choice 2)
HOTEL_V = (-209.0, -187.8)  # its south and north face (brief, L)
# Brief, L; at 20 m L again
HOTEL_ROOF = ((0, 31.3), (10, 32.7), (20, 37.2), (30, 42.2), (40, 42.9), (50, 42.6), (60, 42.2), (70, 41.7), (80, 41.2), (96.5, 40.5))
HOTEL_CURB = ((0, 0.57), (8, 0.70), (16, 0.75), (24, 1.05), (88, 1.05), (96.5, 0.5))  # its long edges stand this much over the roof, by u (L again)
HOTEL_CURB_WIDE, HOTEL_RIM = 1.4, 0.4  # width of those edges (L again), and height of the pale line along the top of the glass (chosen)
HOTEL_END = ((83.4, 14.0), (96.5, 40.5))  # u and height of the end walls, which lean outward (brief, L)
HOTEL_FOOT, HOTEL_BAND = 11.0, 12.2  # its underside, and the top of the pale band over it (aerial of 3 September 2025)
HOTEL_CUTS = (*np.arange(0, 45, 1.5), 48.0, 53.0, 58.5, 64.5, 70.5, 76.0, 89.0, 96.5)  # u where the long faces are cut
HOTEL_BAY, HOTEL_STOREY = 3.0, 2.93  # bays S, 7 on an end wall in the aerial; storeys from both photos
HOTEL_WINDOW = (13.19, 1.94)  # foot of the first storey's windows, and how high they are (aerial)
# A long face is laid in runs of whole bays: where each ends, by distance from the middle. Both sides share the first, which lies over the middle.
# The two blank ones show dark blue in place of windows (photos of 2025 and 2026); the image keeps its last four bays for them.
HOTEL_RUNS = (*np.arange(1.5, 30, 3.0), 37.5, 40.5, 43.5, 58.5, 70.5, 96.5)
HOTEL_BLANK = (10, 14)
# Every run begins at its own bay and storey of the image, so that no block of rooms comes back. The broad ones, by side and run, are set by hand
# for the south and the north face; those of one bay are drawn by lot from this seed
HOTEL_BROAD = (
    {(1, 13): (7, 0), (-1, 13): (7, 8), (1, 15): (0, 3), (-1, 15): (3, 11)},
    {(1, 13): (6, 5), (-1, 13): (6, 13), (1, 15): (2, 8), (-1, 15): (1, 0)},
)
HOTEL_ROOMS_SEED = 11
HOTEL_PODIUM = (78.0, (-213.5, -186.05), 5.8)  # half width, v, top (L again)
HOTEL_LEDGES = ((36.0, 76.0), (-213.4, -205.4)), ((24.0, 76.0), (-191.1, -186.4)), (9.6, 10.4)  # u and v south and north, heights (L again; foot S)
HOTEL_LOBBY = ((20.5, 77.0), (-205.5, -191.0))  # the dark ground floor, set back under the body (S)
HOTEL_END_COLUMNS = (79.6, (-208.4, -201.3, -196.1, -188.9), 0.55)  # u, v, half their width (aerial)
HOTEL_COLUMNS = (np.arange(24.0, 79.0, 9.0), (-208.2, -188.6), 0.45)  # the same along both long sides (S)
HOTEL_SHEET = (1024, 16, 16)  # pixels both ways, bays and storeys in it
HOTEL_BLINDS = (0.2, "#6B6862")  # share of the windows with a blind down over 20 to 60 percent, and its colour (look guide, section 4)
HOTEL_LIT = (0.40, (0.25, 0.55), 14)  # share of the rooms with a light on, how bright they are, seed (S: no night photo was measured)

# The end walls (corrections 1). Places across are metres from the north edge, the same on both ends
HOTEL_END_BAYS = (3.5, 3.0, 3.0, 2.2, 3.0, 3.0, 3.5)  # M, aerial of 3 September 2025 and photo of 28 July 2016
HOTEL_END_ROWS, HOTEL_TOP_RAIL = 9, 39.5  # rows of windows, on the long faces' lines, and the one rail over them (M)
HOTEL_RAIL, HOTEL_UPRIGHT = (0.15, 0.15), (0.10, 0.10)  # width and how far proud. At 0.03 the uprights lost half their strength in the close still
HOTEL_POSTS = (0.2, 0.4)  # width of the posts at the north and the south edge (S), as proud as the uprights
HOTEL_OVER = (0.03, 0.06)  # posts and rails reach this far past the corners (chosen), so that no two faces lie in one plane
HOTEL_BAR_SUNK, HOTEL_BAR_TOP = (0.10, 0.06), 40.47  # how deep uprights and rails begin inside the wall, and where the uprights end (chosen)
HOTEL_END_SHEET = (1024, 512, (12.0, 40.8))  # pixels a side of the colour and of the glow image, and the heights they reach from and to
# Set by the app's stills, in the shade. They hold about half of the wall's teal and its reflection the rest: the app's night light falls on these,
# while it dims reflections. The bars are paler than the metal in front of them, for from afar the renderer mixes them with the glass
HOTEL_END_TONES = {"dark": "#0A1B1F", "window": "#2C4D4E", "curtain": "#3E5E5D", "bar": "#E6EAEC"}
HOTEL_END_TINT = (4.1, 6.0, 6.4)  # linear red, green and blue of its reflection, before the strength in HOTEL_MATERIALS
HOTEL_CURTAINS = ((0.0, 0.9), (7.0, 8.4), (9.9, 11.3), (12.8, 13.7), (20.2, 21.2))  # M, west end: from and to
HOTEL_CURTAIN_LOTS = (0.2, 0.2, 5)  # how far they move from row to row, share of the windows drawn shut, seed (S)
HOTEL_END_LIT = 1.02  # of the long faces' light: both are to look equally bright on screen

# ---------------------------------------------------------------- looks: name, colour, roughness, reflection (brief, "Materials")
MATERIALS = {
    "fabric": ("fabric", "#EEEDE6", 0.85, 1.0),
    "kerb": ("kerb_fabric", "#EEEDE6", 0.85, 1.0),
    "paint": ("cap_paint", "#EDEADF", 0.85, 1.0),
    "roof": ("flat_roof", "#FFFFFF", 0.90, 1.0),  # white where the trim sheet holds the colour
    "panel": ("panel", "#D6D1C6", 0.65, 1.0),
    "grey": ("grey_panel", "#AEB0AC", 0.60, 1.0),
    "tan": ("tan_masonry", "#CDBFAA", 0.85, 1.0),
    "deck": ("road_deck", "#9A9692", 0.90, 1.0),
    "clear": ("clear_glass", "#FFFFFF", 0.12, 2.0),
    "coated": ("coated_glass", "#FFFFFF", 0.15, 5.5),
    "vault": ("vault_glass", "#FFFFFF", 0.15, 3.0),  # reflects less than the other coated glass, or it comes out navy in the app
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1.0),
}
COLUMN = tuple(to_linear(rgb("#CFC8BC")) / to_linear(rgb("#EDEADF")))  # tint that turns white paint into the columns' colour
EDGE_BEAM = tuple(to_linear(rgb("#C3C5C6")) / to_linear(rgb("#EDEADF")))  # and into that of the glass roofs' edge beams (corrections 3)
UNDERSIDE = 0.80  # of the fabric's colour (brief)
HOTEL_MATERIALS = {
    "facade": ("hotel_glass", "#FFFFFF", 0.15, 5.5),
    "end": ("hotel_end_glass", "#FFFFFF", 0.15, 0.35),  # its reflection is tinted; one with no tint, at 5.5 and still at 3, makes it grey in the app
    "membrane": ("hotel_roof", "#CFD3D6", 0.90, 1.0),
    "metal": ("hotel_metal", "#B9BDBF", 0.85, 1.0),
    "concrete": ("concrete", "#C9C5BC", 0.85, 1.0),
    "tan": ("tan_masonry", "#CDBFAA", 0.85, 1.0),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1.0),
}
NO_IMAGE = ("paint", "grey", "tan", "deck", "dark")  # the file holds no texture coordinates for these (brief, "Triangles")

# ---------------------------------------------------------------- the images (brief, "Stage 2b"). Shares of a tone are shares of its sRGB numbers
FILE_MB = {"recess": 4.49, "decks": 4.61}  # what the finished file may weigh (brief, "Triangles")
FABRIC_SHEET = (1024, 512)  # pixels from the middle of the hall to the edge, and from a mast line to the valley beside it
TRIM_SHEET = (1024, 2048)
PANEL_TILE = (512, 6.0)  # pixels and metres, both ways alike
# Every image's size in pixels, and the KB it may weigh
IMAGES = {
    "terminal_fabric": (FABRIC_SHEET, 100),
    "terminal_trim": (TRIM_SHEET, 200),
    "terminal_panels": ((PANEL_TILE[0],) * 2, 20),
    "terminal_fabric_glow": (FABRIC_SHEET, 200),
    "terminal_trim_glow": (TRIM_SHEET, 200),
}
GUTTER = 12  # pixels between two strips of the trim sheet
KERB_GLOW_LONG = (
    80.0  # metres in the length of the kerb canopies' strip (chosen: 13 pixels a metre, so that from afar it still stands clear of its neighbours)
)
KERB_GLOW_AT = {"below": 0.25, "above": 0.75}  # where on it a column stands, as a share of its length, for the canopy's underside and its top
# The trim sheet's strips from the top: pixels high, metres high, bays in the sheet's width, width of a bay. One metre stands for "any height".
STRIP_SIZES = {
    "hall": (540, 19.25, 8, 2.29),
    "side": (346, 10.8, 8, 2.25),
    "corner": (336, 10.5, 8, 2.25),
    "kerb": (221, 6.9, 8, 3.0),
    "wing": (262, 10.9, 8, 2.4),
    "vault": (48, 1.0, 16, 3.0),
    "ring": (112, 2.25, 64, 0.45),
    "kerb glow": (48, 1.0, 1, KERB_GLOW_LONG),
}
# From afar the renderer reads the sheet shrunk to 1/16, where 16 rows are one. A strip with a pattern along it needs 36 rows or more to keep its
# colour there, and as few pixels a metre along as up. The plain spots lie side by side in one strip: a face on one spot reads the sheet unshrunk.
PLAIN_HIGH, PLAIN_SPOTS = 16, ("plain clear", "plain vault", "plain white")
HALL_BAYS = (120, 22)  # along the clerestory and along an end wall: 2.27 and 3.05 m, with a bar at every corner and behind every post
RAILS = {  # heights over the foot of the strip (brief; side glass dossier, M)
    "hall": np.arange(0, 19.25, 2.0),
    "side": np.array([5.6, 6.5, 7.4, 8.4, 10.4, 12.7, 13.7, 14.3]) - 5.6,
    "corner": np.arange(0, 10.5, 1.25),
    "kerb": np.arange(0, 6.9, 1.7),
    "wing": np.arange(0, 10.9, 1.6),
    "ring": np.array([0.0, 2.25]),
    "vault": np.array([]),
}
# Clear glass by height over the foot; the rest is black. Each band grows lighter from a share of the way to its full tone (0 brief; 0.6 chosen,
# for with 0 the foot of a clear band is as black as the band under it)
CLEAR_BANDS = {"hall": ((0, 19.25, 0),), "side": ((0, 3.65, 0.6), (5.9, 9.3, 0.6)), "corner": ((5.5, 7.7, 0.6),), "kerb": ((0, 6.9, 0),)}
GLASS_BLACK, GLASS_HEAD = "#14191C", "#2A3338"  # black bands and the foot of clear glass, and its head
GLASS_COATED, GLASS_RING, BARS, ROOF_WHITE = "#1E3034", "#2A3338", "#C6C5BE", "#D9DAD8"
GLASS_VAULT = "#647174"  # six times as bright as the other coated glass, in the hue of the real vault in the app's satellite picture
PANE_TONES = 3.0  # panes lie up to this many L* apart (brief)
BAR, RING_BAR = 0.09, 0.08  # width of uprights and rails, metres (brief: 0.08 to 0.10)
PANEL_JOINT = ((3.0, 1.5), 0.03, 0.92)  # apart along the wall and up it, width, tone (brief)
PANEL_TONES = 0.978  # the darkest panel, 2 L* under the lightest
# Width and tone of the lines on the fabric, both halves of a fold together
RIDGE_SEAM, VALLEY_FOLD, BAND_STROKE, THIN_SEAM = (0.10, 0.94), (0.40, 0.94), (0.15, 0.94), (0.06, 0.97)
SOFT, FOLD_SOFT = 0.05, 0.2  # metres over which a line on the fabric fades out, and the fold in the valley
BAND = ((0.60, 0.20), (0.82, 0.50), (1.0, 1.0))  # middle of the double band across and along the sheet: start, the point it bends towards, end
BAND_ROOT = (0.54, 0.118)  # it runs on inward to here: under a typical cap, and up to the ring of a tall one, which ends further in
BAND_WIDE = 0.5  # over both strokes
FAN = (0.55, 0.01, 0.1)  # where the thin seams begin: middle and reach across the sheet, reach along it. It lies at or under the foot of every cap
FAN_BEND = 0.25  # those to the hall's middle turn level from here on, so that both halves of the hall meet without a corner
FAN_SEAMS = round(BAY / 1.5)  # spaces between them, 1.5 m apart at the edge (brief)
LEVEL_LINES = (0.70, 0.80, 0.90)  # places across the sheet of the thin lines from ridge to band
CANOPY_FOOT, CANOPY_ROUND = 0.585, 0.45  # an end cap's foot on the sheet, and how far along it the end canopies go between two ridge lines (brief)
CANOPY_FLAT = 1.3  # they come to that place before half way round, for the mesh is too coarse there to follow a sharp turn
CANOPY_SEAMS = 3, 0.02  # they stay this far short of the third thin seam: past it the band and the seams would come back as pointed loops

# ---------------------------------------------------------------- light at night, linear (brief, "Night")
WARM, NEUTRAL = (1.0, 0.70, 0.40), (1.0, 0.84, 0.64)  # look guide, section 7
# The roof by choice: the tone of the hall's light, the fabric at its foot and under the caps, and the pale triangle over the clerestory
ROOF_LIGHT = {
    "amber": (WARM, (0.185, 0.130, 0.074), (0.05, 0.035, 0.020), (0.152, 0.116, 0.081)),
    "neutral": (NEUTRAL, (0.185, 0.155, 0.118), (0.05, 0.042, 0.032), (0.160, 0.134, 0.102)),
    "plain": (NEUTRAL, (0.185, 0.155, 0.118), (0.05, 0.042, 0.032), None),
}
ROOF_FADE = (24.0, 34.5)  # heights in a typical bay with the full light of the foot, and with that under a cap (photo of June 2016)
DARK_LINES = 0.25  # what seams, bands and cables keep of the light beside them (brief)
PALE_BORDER = 0.4  # width of the triangle's dark border (brief)
FRAME_SHADOWS = (1.7, 0.45, 0.35, 0.80)  # on the triangle: metres apart, width, slant and tone (chosen after the photo; "faint" in the brief)
VALLEY_SEAMS = (21.0, 24.5, 28.0, 31.5)  # u where the thin seams outside the band meet the valley by night (photo of June 2016)
CANOPY_LIGHT = (0.3, 0.5)  # share of the foot's light on the end canopies beside the glass (brief), and where along the bay it has gone (chosen)
CANOPY_COLUMN = 8  # pixels at the edge of the fabric's sheet that hold it, inside the dark border
# By strip: level, tone (None is the hall's own), share left at the foot of a band, and the bands: from, to (metres over the strip's foot), dark bays.
# The kerb's strip, on the kerb front and the glass fronts, is not here: both are dark in the photo of June 2016.
LIT = {
    "hall": (0.40, None, 0.65, ((0, 19.25, ()),)),
    "side": (0.55, WARM, 0.65, ((0, 3.65, (2,)), (5.9, 9.3, (5,)))),
    "corner": (0.55, WARM, 0.65, ((5.5, 7.7, (6,)),)),
    # Storeys of 3.2 m, dark for 0.5 m under the rail: level ribbons, dim so that the eye goes to the roof first (brief, "Stage 4")
    "wing": (0.22, NEUTRAL, 0.65, ((0, 2.7, (2,)), (3.2, 5.9, (6,)), (6.4, 9.1, (3,)), (9.6, 10.9, ()))),
    "vault": (0.15, NEUTRAL, 1.0, ((0, 1, ()),)),
    "plain vault": (0.15, NEUTRAL, 1.0, ((0, 1, ()),)),  # the vault's underside
    "ring": (0.35, None, 1.0, ((0, 2.25, ()),)),
}
KERB_LIGHT = (0.076, 0.1725, 0.155)  # the kerb canopies' underside at a column
KERB_FADE = (KERB_HALF, 1 / 3)  # metres from the column where it has fallen to this share, which it keeps from there on
KERB_ABOVE = (0.10, 2.0, 1.5)  # the top: share of that light, how far from the peak, and over how many metres it dies away (chosen: no hard ring)


def fan_seam(k, way):
    """Both ends of a thin seam on the fabric's sheet, across and along it: from under the cap to the edge (way 1) or to the hall's middle (-1)."""
    middle, reach, high = FAN
    turn = np.pi / 2 * k / FAN_SEAMS
    return (middle + way * reach * np.cos(turn), high * np.sin(turn)), ((way + 1) / 2, k / FAN_SEAMS)


class Strip:
    """A level strip of the trim sheet. It wraps along its length, which holds a whole number of bays.

    only is the number of the one bay a plain spot takes up, where several share a strip.
    """

    def __init__(self, top, high, metres, bays, bay, *, only=None):
        self.top, self.high, self.metres, self.bays, self.bay = top, high, metres, bays, bay
        self.first = only or 0
        self.columns = slice(0, TRIM_SHEET[0]) if only is None else slice(only * TRIM_SHEET[0] // bays, (only + 1) * TRIM_SHEET[0] // bays)
        self.base = TRIM_SHEET[1] - top - high  # its lowest row, counted from the foot of the sheet
        self.a_metre = high / metres  # pixels
        self.spare = GUTTER if top == GUTTER else GUTTER // 2  # rows of the gutter over it that carry its colour: all of them for the first

    def spot(self, along, up=None):
        """The place on the sheet some bays along the strip and some metres over its foot, or in the middle of its height."""
        rise = self.high / 2 if up is None else up * self.a_metre
        return (self.first + along) / self.bays, (self.base + rise) / TRIM_SHEET[1]

    def holds(self, places, under=0, over=0):
        """Which faces, given as the places of their corners, lie whole on this strip or on some rows of the gutter beside it."""
        across, rows = places[:, :, 0] * TRIM_SHEET[0], places[:, :, 1] * TRIM_SHEET[1]
        inside = (rows > self.base - under) & (rows < self.base + self.high + over)
        if self.columns != slice(0, TRIM_SHEET[0]):
            inside &= (across > self.columns.start) & (across < self.columns.stop)
        return inside.all(1)


def lay_strips():
    strips, top = {}, GUTTER  # a gutter at the head too, for the end walls reach a little past the hall's strip
    for name, size in STRIP_SIZES.items():
        strips[name] = Strip(top, *size)
        top += size[0] + GUTTER
    return strips | {name: Strip(top, PLAIN_HIGH, 1.0, len(PLAIN_SPOTS), 1.0, only=k) for k, name in enumerate(PLAIN_SPOTS)}


STRIPS = lay_strips()
STATION_BACK_SPOT = STRIPS["wing"].spot(0.5, 2.95)  # the middle of a pane in the dark line over a storey, which is unlit by night
PLAIN = {  # where a face lies that shows no pattern: the middle of a panel, or a plain strip
    "panel": (0.25, 0.125),
    "roof": STRIPS["plain white"].spot(0.5),
    "clear": STRIPS["plain clear"].spot(0.5),
    "vault": STRIPS["plain vault"].spot(0.5),
    "kerb": STRIPS["kerb glow"].spot(0.5),
}
LOOKS = {  # names in band tables: material and strip. Any other name is a material
    "side glass": ("clear", "side"),
    "corner glass": ("clear", "corner"),
    "kerb glass": ("clear", "kerb"),
    "wing glass": ("coated", "wing"),
    "door glass": ("clear", None),
    "white": ("roof", None),
}


def fit(start, end, bay):
    """Bays from the start of a wall by place: a whole number fits, so a bar stands at both ends. A wall under half a bay keeps the true width."""
    count = round((end - start) / bay)
    size = (end - start) / count if count else bay
    return lambda at: (at - start) / size


def wall_spot(look, run, foot):
    """Where a wall's point lies on its image, by place along the wall and height; None where the wall shows no pattern."""
    if look == "panel":
        return lambda at, z: ((at - run[0]) / PANEL_TILE[1], z / PANEL_TILE[1])
    strip = STRIPS.get(LOOKS.get(look, (look, None))[1])
    if strip is None:
        return None
    bays = fit(*run, strip.bay)
    return lambda at, z: strip.spot(bays(at), z - foot)


# ================================================================ axes
def place(point):
    """From the dossier's u, v and height to Blender's axes."""
    u, v, z = point
    return np.array([v, -u, z], float)


def unplace(point):
    """From Blender's axes back to u, v and height."""
    x, y, z = point
    return np.array([-y, x, z], float)


class Quarter:
    """Lays faces given for u and v above zero into one quarter of the building."""

    def __init__(self, solid, east, north):
        self.solid, self.sign = solid, np.array([east, north, 1.0])

    def face(self, points, material, facing, normals=None, uvs=None, shade=1.0):
        turned = None if normals is None else [place(self.sign * n) for n in normals]
        uvs = [PLAIN[material]] * len(points) if uvs is None and material in PLAIN else uvs
        self.solid.face([place(self.sign * p) for p in points], material, uvs, turned, shade, place(self.sign * np.asarray(facing, float)))

    def strip(self, left, right, material, facing, shade=1.0, spot=None):
        """spot gives the place on the image of a point (u, v, height)."""
        turned = [[place(self.sign * p) for p in line] for line in (left, right)]
        tone = shade if callable(shade) else lambda p: shade
        uv = (lambda p: spot(self.sign * unplace(p))) if spot else lambda p: PLAIN.get(material, (0.5, 0.5))
        self.solid.strip(*turned, material, place(self.sign * np.asarray(facing, float)), uv, shade=tone)


def quarters(solid):
    return [Quarter(solid, east, north) for east in (1, -1) for north in (1, -1)]


def foot_shade(z):
    return ground_shade(z - GROUND)


# ================================================================ smooth sheets
def spline(x, low, high, pieces, order=0):
    """Cubic B-spline values, or their first or second derivative: one row per x, one column per coefficient."""
    step = (high - low) / pieces
    at = (np.asarray(x, float) - low) / step
    cell = np.clip(np.floor(at), 0, pieces - 1).astype(int)
    f = at - cell
    parts = [
        ((1 - f) ** 3, 3 * f**3 - 6 * f**2 + 4, -3 * f**3 + 3 * f**2 + 3 * f + 1, f**3),
        (-3 * (1 - f) ** 2, 9 * f**2 - 12 * f, -9 * f**2 + 6 * f + 3, 3 * f**2),
        (6 * (1 - f), 18 * f - 12, 6 - 18 * f, 6 * f),
    ][order]
    rows = np.zeros((len(cell), pieces + 3))
    for i, part in enumerate(parts):
        rows[np.arange(len(cell)), cell + i] = part / 6 / step**order
    return rows


HANG = (lambda r: -np.log(r), lambda r: 1 / r, lambda r: 1 / r**3)  # how hanging fabric falls away from a peak
NECK = (*HANG, lambda r: 1 / r**9)  # the same with an upright neck under the cap


class Sheet:
    """The smoothest surface z(u, dv) close to scattered heights, with a cusp round a peak.

    It is a net of cubic splines that costs bending. Stiffness trades the tables' rounded numbers against an even curve:
    softer than this the roof ripples in low sun,
    and it comes no closer to the lidar. The cusp is a sum of terms that fall away from the peak (HANG or NECK).
    away(u, dv) is the distance from the peak, 1 where the fabric begins; inside that the cusp stays level.
    """

    def __init__(self, heights, reach_u, reach_v, away, *, stiffness, cusp, level_middle=True):
        u, dv, z, weight = np.array(heights, float).T
        self.u, self.v = (*reach_u, round((reach_u[1] - reach_u[0]) / 2)), (0, reach_v, max(round(reach_v / 1.8), 3))
        self.away, self.cusp = away, cusp
        nodes = np.meshgrid(*(np.linspace(a, b, 2 * n + 1) for a, b, n in (self.u, self.v)))
        flat = [n.ravel() for n in nodes]
        bend = np.sqrt(stiffness * (self.u[1] - self.u[0]) * reach_v / len(flat[0]))
        blocks = [weight[:, None] * np.hstack([self._net(u, dv), self._cusp(u, dv)])]
        blocks += [
            np.hstack([bend * k * self._net(*flat, *order), np.zeros((len(flat[0]), len(cusp)))])
            for k, order in ((1, (2, 0)), (1.5, (1, 1)), (1, (0, 2)))
        ]
        blocks.append(np.hstack([np.zeros((len(cusp), blocks[0].shape[1] - len(cusp))), 0.02 * np.eye(len(cusp))]))
        if level_middle:  # mirrored at u 0, so net and cusp together are level there
            across = np.linspace(0, reach_v, 12)
            tilt = (self._cusp(np.full(12, 0.01), across) - self._cusp(np.full(12, -0.01), across)) / 0.02
            blocks.append(10 * np.hstack([self._net(np.zeros(12), across, 1, 0), tilt]))
        right = np.concatenate([weight * z, np.zeros(sum(len(b) for b in blocks[1:]))])
        self.weights = np.linalg.lstsq(np.vstack(blocks), right, rcond=None)[0]
        self.miss = z - self(u, dv)
        self.data = (u, dv, z)

    def _net(self, u, dv, order_u=0, order_v=0):
        a, b = spline(u, *self.u, order_u), spline(dv, *self.v, order_v)
        return (a[:, :, None] * b[:, None, :]).reshape(len(a), -1)

    def _cusp(self, u, dv):
        r = np.maximum(self.away(u, dv), 1.0)
        return np.column_stack([term(r) for term in self.cusp])

    def __call__(self, u, dv):
        u, dv = np.broadcast_arrays(np.asarray(u, float), np.asarray(dv, float))
        flat = u.ravel(), dv.ravel()
        return (np.hstack([self._net(*flat), self._cusp(*flat)]) @ self.weights).reshape(u.shape)


def smooth_line(points, stiffness=0.02, pieces=8):
    """A smooth curve near points (x, y, weight), as a function."""
    x, y, weight = np.array(points, float).T
    low, high = x.min(), x.max()
    nodes = np.linspace(low, high, 4 * pieces + 1)
    bend = np.sqrt(stiffness * (high - low) / len(nodes))
    left = np.vstack([weight[:, None] * spline(x, low, high, pieces), bend * spline(nodes, low, high, pieces, 2)])
    held = np.linalg.lstsq(left, np.concatenate([weight * y, np.zeros(len(nodes))]), rcond=None)[0]
    return lambda at: (spline(np.ravel(at), low, high, pieces) @ held).reshape(np.shape(at))


def rows_of(table, between, weight=1.0):
    """A table with one row per u and one column per distance, as (u, distance, height, weight)."""
    return [(u, dv, z, weight) for u, *heights in table for dv, z in zip(between, heights) if z is not None]


# ================================================================ the tent roof as a function
def edge_line(kind):
    """u of the scalloped edge by distance from the mast line."""
    if kind == "tall":  # its second point is the plate at the tip
        weights = (100, 0.3, 3, 1, 1, 1, 1, 1, 100)
        return smooth_line([(dv, u, w) for (dv, u, _), w in zip(EDGE[kind], weights)], stiffness=0.03)
    line = smooth_line([(dv, u, 100 if dv in (BLUNT, EDGE[kind][-1][0]) else 1) for dv, u, _ in EDGE[kind][1:]], stiffness=0.03)
    return lambda dv: line(np.maximum(dv, BLUNT))


def edge_heights(kind):
    """Heights along the side edge, as heights for a Sheet."""
    if kind == "end":  # the brief's estimate: from the corner up to the valley
        rise = VALLEY["end"][-1] - CORNER[1]
        climb = lambda dv: np.sin(np.pi / 2 * max(dv - BLUNT, 0) / (BAY - BLUNT))
        return [(float(edge_line("typical")(dv)), dv, CORNER[1] + rise * climb(dv), 1.0) for dv, *_ in EDGE["typical"]]
    return [(u, dv, z, 0.2 if dv == 0.75 else 1.0) for dv, u, z in EDGE[kind]]


def rim(kind):
    """The line where the fabric meets a cap."""
    cap = CAPS[kind]
    line = [(u, v, z, 4.0) for u, v, z in cap.around(cap.seat, lift=-cap.drop) if v > -1e-6]
    if cap.neck:
        radius, height = cap.neck
        line += [(SPIRE_U + radius * np.cos(t), radius * np.sin(t), height, 4.0) for t in np.linspace(0, np.pi, 13)]
    return line


def between(kind, meets, lift):
    """The dossier's surface between ridge and valley, put on this bay's own ridge and valley.

    The tables give the share of the drop at each distance; the ridge may stand higher by lift(u), and the valley is
    the one two unlike neighbours share (brief, "Ridge and valley rule").
    """
    cap = CAPS[kind]
    own, new = (smooth_line([(u, z, 1) for u, z in zip(VALLEY_U, VALLEY[k])], 0.004) for k in (kind, meets))
    lines = dict(RIDGE[kind])
    points = rows_of(SURFACE[kind], BETWEEN) + [(*p, 1.0) for p in NEAR_CAP[kind]]
    for u, dv, z, weight in points:
        crest = float(cap.fabric_top(u)) if cap.base[0] < u < cap.base[1] else lines.get(u, np.interp(u, *np.array(RIDGE[kind]).T))
        valley = float(own(min(u, VALLEY_U[-1])))
        share = (z - valley) / (crest - valley)
        yield u, dv, z + lift(u) * share + (float(new(min(u, VALLEY_U[-1]))) - valley) * (1 - share), weight


def bay_sheet(kind, meets=None, lift=lambda u: 0.0):
    """The sheet of one kind of bay. meets names the valley it runs down to, where that is not its own."""
    meets, cap = meets or kind, CAPS[kind]
    heights = [(u, 0, z + float(lift(u)), 3.0) for u, z in RIDGE[kind]] + [(u, BAY, z, 3.0) for u, z in zip(VALLEY_U, VALLEY[meets])]
    heights += rows_of(SURFACE[f"{kind}, mixed"], BETWEEN) if meets == "mixed" else between(kind, meets, lift)
    drop = VALLEY[meets][-1] - VALLEY[kind][-1]
    heights += [(u, dv, z + drop * (dv / BAY) ** 2, weight) for u, dv, z, weight in edge_heights(kind)]
    heights = [p for p in heights if cap.away(p[0], p[1]) > CLEAR] + rim(kind)
    return Sheet(heights, (0, 50 if kind == "tall" else 43), BAY, cap.away, stiffness=0.5 if kind == "end" else 0.15, cusp=NECK if cap.neck else HANG)


def canopy_edge(u):
    """How far an end canopy reaches out from the end mast line."""
    u = np.asarray(u, float)
    inner, outer = TIP[0] - BLUNT, TIP[0] + BLUNT
    t = np.clip((u - outer) / (CORNER[0] - outer), 0, 1)
    bend = lambda x: np.hypot(1, x / ARCH_BEND) - 1
    arch = ARCH[0] + (TIP[1] - ARCH[0]) * bend(np.minimum(u, inner)) / bend(inner)
    return np.where(u <= outer, arch, TIP[1] + (BLUNT - TIP[1]) * t - TIP_SAG * 4 * t * (1 - t))


def canopy_sheet():
    heights = [(u, 0, z, 3.0) for u, z in RIDGE["end"]] + rows_of(CANOPY, OUTWARD)
    heights = [p for p in heights if CAPS["end"].away(p[0], p[1]) > CLEAR] + rim("end")
    ends = [(TIP[0] + x, *TIP[1:], 3.0) for x in (-BLUNT, BLUNT)] + [(CORNER[0], dv, CORNER[1], 3.0) for dv in (0, BLUNT)]
    heights += [(0, *ARCH, 1.5), *ends, *((u, float(canopy_edge(u)), z, 1.0) for u, z in CANOPY_RIM)]
    return Sheet(heights, (0, 43), 14.4, CAPS["end"].away, stiffness=0.5, cusp=NECK)


class Span:
    """The fabric from one mast line to the valley beside it, or out to the edge of an end canopy.

    side is 1 where it runs north from the mast line and -1 where it runs south. height and slope take u and the
    distance dv from the mast line; along(slope) is the change per metre northward.
    """

    def __init__(self, sheet, mast, side, cap, *, ridge, edge, valley=None, pattern=None):
        self.sheet, self.mast, self.side, self.cap = sheet, mast, side, cap
        self.ridge, self.valley, self.edge, self.rows = ridge, valley, edge, ROWS
        self.pattern = pattern or edge  # the edge that places on the fabric's sheet count from inside the glass

    def height(self, u, dv, held=EDGE_VALLEY["mixed"]):
        """The sheet, held to the lines this span shares with its neighbours, to the valley's as far out as u is held."""
        u, dv = np.broadcast_arrays(np.asarray(u, float), np.asarray(dv, float))
        inner, t = np.minimum(u, held), dv / BAY
        z = self.sheet(u, dv) + (self.ridge(u) - self.sheet(u, 0)) * (1 - t) ** 2
        return z + (self.valley(inner) - self.sheet(inner, BAY)) * t**2

    def slope(self, u, dv, reach):
        """Change of height per metre in u and in dv, for the normals. Outside the caps the first is a mean over some metres."""
        step, at = 0.01, partial(self.height, held=SHADED_VALLEY)
        low, high = np.maximum(dv - step, 0), np.minimum(dv + step, reach)
        wide = np.interp(u, *SHADED_OVER)
        east = (at(u + wide, dv) - at(np.abs(u - wide), dv)) / (2 * wide)
        return np.where(np.asarray(u) == 0, 0, east), (at(u, high) - at(u, low)) / (high - low)

    def spots(self, u, dv):
        """Places on the fabric's sheet: by share of the way from the middle to the edge, and from the mast line to the valley.

        A tall tent reaches further out, so inside the glass it takes a typical one's places: the pale triangle of the
        glow then begins over the clerestory on both. The end pair lies past the sheet's edge, turned back. Its colour
        repeats there as in a mirror, and its glow, which does not repeat, is the sheet's last column.
        """
        glass = GLASS_U / self.pattern(dv)
        outside = glass + (1 - glass) * (u - GLASS_U) / (self.edge(dv) - GLASS_U)
        across = np.where(u <= GLASS_U, u / self.pattern(dv), outside)
        return np.column_stack([2 - across if self.cap is CAPS["end"] else across, np.clip(dv / BAY, 0, 1)])


def middle_lift(n):
    """How far the ridge of pair n stands above others of its kind, by u."""
    if n in BESIDE_TALL:
        plain = dict(RIDGE["typical"])
        rise = [(u, z - plain[u]) for u, z in BESIDE_RIDGE]
        line = smooth_line([(way * u, z, 1) for u, z in rise for way in (-1, 1)] + [(way * u, 0, 1) for u in (20, 22, 24) for way in (-1, 1)], 0.02)
        return lambda u: np.where(np.asarray(u) < 24, line(np.minimum(u, 24)), 0.0)
    extra = MIDDLE[n] - RIDGE[kind_of(n)][0][1]

    def lift(u):
        t = np.clip(np.asarray(u) / MIDDLE_REACH, 0, 1)
        return extra * (1 - t * t * (3 - 2 * t))

    return lift


def kind_of(n):
    return "tall" if n in TALL_PAIRS else "end" if n == PAIRS else "typical"


def tent_spans():
    """The roof from the middle pair to the north end, span by span."""
    plain = {kind: bay_sheet(kind) for kind in RIDGE}
    mixed = smooth_line([(u, z, 1) for u, z in zip(VALLEY_U, VALLEY["mixed"])], 0.004)
    valleys = {kind: lambda u, sheet=sheet: sheet(u, BAY) for kind, sheet in plain.items()} | {"mixed": mixed}
    lines = {kind: edge_line(kind) for kind in EDGE}
    spans = []
    for n in range(PAIRS):
        near, far = kind_of(n), kind_of(n + 1)
        meets = near if near == far else "end" if far == "end" else "mixed"
        for own, m, side in ((near, n, 1), (far, n + 1, -1)):
            lift = middle_lift(m)
            alike = meets == own and not lift(0)
            sheet = plain[own] if alike else bay_sheet(own, meets, lift)
            ridge = lambda u, own=own, lift=lift: plain[own](u, 0) + lift(u)
            laid = {
                "ridge": ridge,
                "valley": valleys[meets],
                "edge": scallop(lines, own, meets),
                "pattern": lines["typical"] if own == "tall" else None,
            }
            spans.append(Span(sheet, m * PITCH, side, CAPS[own], **laid))
    spans[-2].rows = (*ROWS[:-2], WALL_ROW, BAY)
    spans.append(Canopy(canopy_sheet(), PAIRS * PITCH, 1, CAPS["end"], ridge=spans[-1].ridge, edge=lambda dv: np.full(np.shape(dv), CORNER[0])))
    return spans


def scallop(lines, own, meets):
    """The edge of one span: its own line, bent so that it meets its neighbour's at the valley."""
    line = lines["tall" if own == "tall" else "typical"]
    shift = EDGE_VALLEY[meets] - float(line(BAY))
    return lambda dv: line(dv) + shift * (np.asarray(dv) / BAY) ** 2


class Canopy(Span):
    """An end canopy: its own sheet, held to the end pair's ridge line. It has no valley to be held to."""

    def height(self, u, dv, held=None):
        u, dv = np.broadcast_arrays(np.asarray(u, float), np.asarray(dv, float))
        return self.sheet(u, dv) + (self.ridge(u) - self.sheet(u, 0)) * np.exp(-dv / 1.5)

    def rows_at(self, u):
        """Distances of the mesh's rows for each u: the rings' block first, then even steps to the edge."""
        reach = canopy_edge(u)
        block = np.array(ROWS[: HOLE[2] + 1])
        share = np.minimum(1, reach / 8.5)
        first = share[:, None] * block
        steps = np.arange(1, CANOPY_STEPS + 1) / CANOPY_STEPS
        rows = np.hstack([first, first[:, -1:] + (reach[:, None] - first[:, -1:]) * steps])
        rows[u >= CORNER[0] - 1e-9, :-1] = 0  # the blunt end of the corner is one straight piece
        return rows

    def spots(self, u, dv):
        """The sheet laid round the cap, for there is no valley here: its ridge line runs to the middle, to the tip and to the corner."""
        middle, foot = (self.cap.base[0] + self.cap.base[1]) / 2, (self.cap.base[1] - self.cap.base[0]) / 2 * self.cap.seat
        out = np.linspace(0, CORNER[0], 400)
        edge = np.vstack([[(0, dv) for dv in np.linspace(0, ARCH[0], 40, endpoint=False)], np.column_stack([out, canopy_edge(out)]), [CORNER[0], 0]])
        turn_of = lambda x, y: np.arctan2(y, x - middle)  # 0 towards the corner, half a turn towards the middle of the hall
        at_edge = turn_of(*edge.T)
        order = np.argsort(at_edge)
        # The seam to the tip follows the mesh's line beside it, for between two mesh lines it would be lost.
        turn, tip = turn_of(u, dv), turn_of(TIP[0] - BLUNT, np.maximum(dv, ROWS[HOLE[2]]))
        reach = np.interp(turn, at_edge[order], np.hypot(edge[:, 0] - middle, edge[:, 1])[order])
        across = np.clip((np.hypot(u - middle, dv) - foot) / (reach - foot), 0, 1)
        between = np.where(turn < tip, turn / tip, (np.pi - turn) / (np.pi - tip))  # 0 on the mast line, 1 at the tip
        across, (seam, short) = CANOPY_FOOT + (1 - CANOPY_FOOT) * across, CANOPY_SEAMS
        along = np.minimum(CANOPY_ROUND, np.interp(across, *np.transpose(fan_seam(seam, 1))) - short)
        round_way = np.minimum(1, CANOPY_FLAT * (1 - np.abs(2 * between - 1)))
        return np.column_stack([2 - across, along * round_way])  # past the sheet's edge, as in Span.spots


# ================================================================ the hall: roof, glass walls, floor
class Skin:
    """The meshed corners of one span: place, normal and texture spot for any (u, dv)."""

    def __init__(self, span, before):
        self.span, self.before = span, before  # before is the span across the mast line, None in the middle of the hall

    def reach(self):
        return 14.4 if isinstance(self.span, Canopy) else BAY

    def corners(self, u, dv):
        """Points, normals and texture spots, each with one row per corner, for u and v above zero."""
        u, dv = np.asarray(u, float).ravel(), np.asarray(dv, float).ravel()
        span = self.span
        east, along = span.slope(u, dv, self.reach())
        north = along * span.side
        ridge = dv == 0
        if ridge.any():  # smooth over the mast line: the mean of both sides
            other = -north
            if self.before is not None:
                other = self.before.span.slope(u, dv, self.before.reach())[1] * self.before.span.side
            north = np.where(ridge, (north + other) / 2, north)
        points = np.column_stack([u, span.mast + span.side * dv, span.height(u, dv)])
        normals = normalised(np.column_stack([-east, -north, np.ones(len(u))]))
        return points, normals, span.spots(u, dv)


def under(point, normal):
    """The underside's corner below a corner of the roof: FABRIC thick, measured across the fabric as far as it is not too steep."""
    return point - np.array([0, 0, FABRIC / max(normal[2], 0.45)])


class Hall:
    """Lays the quarter roof into the four quarters of one solid, and closes it with underside, walls and floor."""

    def __init__(self, solid):
        self.sides = quarters(solid)
        self.below = {}  # underside corners by the roof corner over them
        self.rim = {}

    def key(self, point):
        return tuple(np.floor(point[:2] * 1000 + 0.2718).astype(int))  # an odd offset, so that no plan line falls on a rounding edge

    def drop(self, point, normal):
        return self.below.setdefault(self.key(point), under(point, normal))

    def cell(self, corners, open_below):
        """One face of the roof, and the face under it where the fabric is outside the glass."""
        points, normals, spots = zip(*corners)
        lower = [self.drop(p, n) for p, n in zip(points, normals)] if open_below else None
        for side in self.sides:
            side.face(points, "fabric", (0, 0, 1), normals, spots)
            if open_below:
                side.face(lower, "fabric", (0, 0, -1), [-n for n in normals], spots, UNDERSIDE)

    def lay(self, skin):
        """Meshes one span: a grid of cells, with rings round the cap in place of the block HOLE."""
        span = skin.span
        canopy = isinstance(span, Canopy)
        count = len(COLUMNS) + OUTER
        share = np.arange(1, OUTER + 1) / OUTER
        if canopy:
            u = np.concatenate([COLUMNS, GLASS_U + (CORNER[0] - GLASS_U) * share])
            dv = span.rows_at(u)
            u = np.repeat(u[:, None], dv.shape[1], 1)
        else:
            rows = np.array(span.rows)
            u = np.vstack([np.repeat(np.array(COLUMNS, float)[:, None], len(rows), 1), GLASS_U + (span.edge(rows) - GLASS_U) * share[:, None]])
            dv = np.repeat(rows[None], count, 0)
        grid = [a.reshape(*u.shape, -1) for a in skin.corners(u, dv)]
        at = lambda i, j: tuple(a[i, j] for a in grid)
        for i in range(count - 1):
            for j in range(u.shape[1] - 1):
                if HOLE[0] <= i < HOLE[1] and j < HOLE[2]:
                    continue
                middle = (u[i : i + 2, j : j + 2].mean(), span.mast + span.side * dv[i : i + 2, j : j + 2].mean())
                self.cell([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], middle[0] > GLASS_U or middle[1] > GLASS_V)
        first, last, top = HOLE
        around = [(first, j) for j in range(top)] + [(i, top) for i in range(first, last)] + [(last, j) for j in range(top, -1, -1)]
        self.rings(skin, np.array([(u[k], dv[k]) for k in around]), span.mast + span.side * BAY / 2 > GLASS_V)

    def rings(self, skin, border, open_below):
        """Rings from the block's border in to the cap's foot, closing over the hole inside the cap."""
        cap = skin.span.cap
        centre = np.array([(cap.base[0] + cap.base[1]) / 2, 0.0])
        inward = lambda share: centre + (border - centre) * share[:, None]
        start = 1 / cap.away(*border.T)
        shares = [start ** (1 - k / RINGS) for k in range(RINGS + 1)]
        if cap.neck:  # a ring at the foot of the neck, and the others spread from there
            flare = cap.neck[0] / np.hypot(*(border - centre).T)
            shares = [start, np.sqrt(start * flare), *(flare ** (1 - (k / NECK_RINGS) ** 1.4) for k in range(NECK_RINGS + 1))]
        lines = []
        for k, share in enumerate(shares):
            points, normals, spots = skin.corners(*(border if k == len(shares) - 1 else inward(share)).T)
            if k == 0:  # an even line under the cap, with the slope from a little outside it
                lift = cap.fabric_top(points[:, 0]) - points[:, 2]
                normals = skin.corners(*inward(start * 1.05).T)[1]
            points[:, 2] += lift * (1 - k / (len(shares) - 1)) ** 2
            if cap.neck and k < len(shares) - 1:
                normals = evened(normals, 3)
            lines.append(list(zip(points, normals, spots)))
        for one, two in pairwise(lines):
            for i in range(len(border) - 1):
                self.cell([one[i], one[i + 1], two[i + 1], two[i]], open_below)
        middle, _, spot = next(zip(*skin.corners(*centre[:, None])))
        level = np.array([0, 0, 1.0])
        for one, two in pairwise(lines[0]):
            self.cell([(middle, level, spot), (one[0], level, one[2]), (two[0], level, two[2])], open_below)


def evened(normals, times):
    """Normals along a line, each turned towards the mean of its neighbours a number of times. Both ends keep theirs."""
    for _ in range(times):
        normals = np.vstack([normals[:1], normalised(normals[:-2] + 2 * normals[1:-1] + normals[2:]), normals[-1:]])
    return normals


def roof_outline(spans):
    """The edge of the fabric from the arch at u 0 round to the middle of the long side, as (u, dv) by span."""
    canopy = spans[-1]
    share = np.arange(0, OUTER + 1) / OUTER
    u = np.concatenate([COLUMNS[:-1], GLASS_U + (CORNER[0] - GLASS_U) * share])
    line = [(canopy, a, b) for a, b in zip(u, canopy.rows_at(u)[:, -1])]
    for span in spans[-2::-1]:
        rows = np.array(span.rows if span.side < 0 else span.rows[::-1])
        found = [(span, a, b) for a, b in zip(span.edge(rows), rows)]
        line += found if span is spans[-2] else found[1:]  # the canopy ends a little out from the mast line, at its blunt corner
    return line


def build_border(hall, skins):
    """The rounded white border that closes the fabric's edge."""
    owner = {id(skin.span): skin for skin in skins}
    points, normals, spots = [], [], []
    for span, u, dv in roof_outline([skin.span for skin in skins]):
        for kept, found in zip((points, normals, spots), owner[id(span)].corners(u, dv)):
            kept.append(found[0])
    points = np.array(points)
    ghosts = np.vstack([points[1] * [-1, 1, 1], points, points[-2] * [1, -1, 1]])
    along = normalised(np.diff(ghosts[:, :2], axis=0))
    out = np.column_stack([-along[:, 1], along[:, 0]])
    out = np.column_stack([normalised(out[:-1] + out[1:]), np.zeros(len(points))])  # the line runs clockwise, so out is on its left
    low = np.array([hall.drop(p, n) for p, n in zip(points, normals)])
    middle = (points + low) / 2 + 0.03 * out
    rows = [(points, out + [0, 0, 0.8]), (middle, out), (low, out - [0, 0, 0.8])]
    for (a, na), (b, nb) in pairwise(rows):
        for i in range(len(points) - 1):
            for side in hall.sides:
                facing = out[i] + out[i + 1]
                ends = [spots[i], spots[i + 1], spots[i + 1], spots[i]]
                side.face([a[i], a[i + 1], b[i + 1], b[i]], "fabric", facing, [na[i], na[i + 1], nb[i + 1], nb[i]], ends)


def build_hall(spans):
    """The tent roof, the clerestory, both end walls and a floor below ground, as one closed shape."""
    solid = Solid("hall")
    hall = Hall(solid)
    skins = []
    for i, span in enumerate(spans):
        before = skins[i - 1] if i and span.side > 0 else None
        skins.append(Skin(span, before))
    for skin, after in pairwise(skins):  # the span south of a mast line needs the one north of it
        if skin.span.side < 0:
            skin.before = after
    for skin in skins:
        hall.lay(skin)
    build_border(hall, skins)
    tops = np.array(list(hall.below.values()))
    side_line = tops[(np.abs(tops[:, 0] - GLASS_U) < 1e-6) & (tops[:, 1] < GLASS_V + 1e-6)]
    end_line = tops[(np.abs(tops[:, 1] - GLASS_V) < 1e-6) & (tops[:, 0] < GLASS_U + 1e-6)]
    side_line, end_line = side_line[np.argsort(side_line[:, 1])], end_line[np.argsort(end_line[:, 0])]
    for quarter in hall.sides:
        south = quarter.sign[1] < 0
        build_glass(quarter, side_line, FLAT, (1, 0, 0))
        build_glass(quarter, end_line, SOUTH_FOOT if south else WING_TOP, (0, 1, 0))
        quarter.face(
            [np.array(p, float) for p in ((0, 0, SKIRT), (GLASS_U, 0, SKIRT), (GLASS_U, GLASS_V, SKIRT), (0, GLASS_V, SKIRT))], "dark", (0, 0, -1)
        )
    return solid


# Heights where the hall's walls are cut, the same on all of them so that their corners meet.
HALL_CUTS = (FLAT, WING_TOP - 0.15, SOUTH_FOOT, *GROUND_ROWS[::-1], SKIRT)


def build_glass(quarter, top, foot, facing):
    """A wall under the fabric: glass from its curved top to foot, plain wall down to the skirt."""
    along, length, count = (1, GLASS_V, HALL_BAYS[0]) if facing[0] else (0, GLASS_U, HALL_BAYS[1])
    spot = lambda p: STRIPS["hall"].spot(p[along] / (2 * length / count), p[2] - foot)
    level = np.array([[*p[:2], FLAT] for p in top])
    for i in range(len(top) - 1):
        corner = [level[i], level[i + 1], top[i + 1], top[i]]
        quarter.face(corner, "clear", facing, uvs=[spot(p) for p in corner])
    for high, low in pairwise(HALL_CUTS):
        upper, lower = level if high == FLAT else level[[0, -1]] * [1, 1, 0] + [0, 0, high], level[[0, -1]] * [1, 1, 0] + [0, 0, low]
        if high > foot + 1e-6:
            quarter.strip(upper, lower, "clear", facing, spot=spot)
        else:
            quarter.strip(upper, lower, "tan", facing, lambda p: foot_shade(p[2]))


# ================================================================ caps and spires
def loft(solid, side, mast, loops, bands, spot=None):
    """Bands between loops of points round a peak. bands name a material and which way they face: out or down.

    Neighbouring bands of the same material and facing are shaded as one round surface. spot gives the place on the
    image of a corner by its loop and its number, for the bands of glass.
    """
    loops = [np.asarray(loop, float) for loop in loops]
    lay = lambda p: place((side * p[0], mast + p[1], p[2]))
    turn = lambda n: place((side * n[0], n[1], n[2]))
    normals = []
    for (low, high), (_, facing) in zip(pairwise(loops), bands):
        around = np.roll(low, -1, 0) - np.roll(low, 1, 0) + np.roll(high, -1, 0) - np.roll(high, 1, 0)
        way = normalised(np.cross(around, high - low))
        out = (low - low.mean(0)) * [1, 1, 0] if facing == "out" else np.tile([0, 0, -1.0], (len(low), 1))
        normals.append(way * np.sign((way * out).sum(1))[:, None])
    for k, (material, _) in enumerate(bands):
        ends = []
        for other in (k - 1, k + 1):
            same = 0 <= other < len(bands) and bands[other] == bands[k]
            ends.append(normalised(normals[k] + normals[other]) if same else normals[k])
        for i in range(len(loops[k])):
            j = (i + 1) % len(loops[k])
            corner = [loops[k][i], loops[k][j], loops[k + 1][j], loops[k + 1][i]]
            tones = [ends[0][i], ends[0][j], ends[1][j], ends[1][i]]
            uvs = [spot(*at) for at in ((k, i), (k, i + 1), (k + 1, i + 1), (k + 1, i))] if material == "coated" else None
            solid.face([lay(p) for p in corner], material, uvs, [turn(n) for n in tones], facing=turn(sum(tones)))


def hood_loops(cap):
    """The side of a hood from foot to top, slightly hollow, with a narrow rounded rim."""
    foot, top = cap.loop(cap.foot), cap.loop(cap.top)
    way = lambda t: foot + (top - foot) * t
    sides = [way(t) - normalised((foot - foot.mean(0)) * [1, 1, 0]) * 4 * (HOLLOW if cap.opening else -SWELL) * t * (1 - t) for t in (0, 0.33, 0.67)]
    return [*sides, way(0.985), cap.loop(cap.top, grow=-0.05, lift=0.0)]


def ring_spot(cap):
    """The place on the image of a glazed ring's corners: a whole number of panes round it, by the length of its foot."""
    foot, strip = cap.loop(cap.ring), STRIPS["ring"]
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(foot, -1, 0) - foot, axis=1))])
    panes = fit(0, along[-1], strip.bay)
    return lambda loop, i: strip.spot(panes(along[i]), (0, 0, strip.metres)[loop])


def build_cap(kind, side, n):
    """A hood, with its glazed ring on a tall peak, sunk into the fabric."""
    cap, mast = CAPS[kind], n * PITCH
    solid = Solid(f"{kind} cap")
    sides = hood_loops(cap)
    if cap.ring:
        under_foot = cap.loop(cap.foot, grow=-PROUD)
        ring = [cap.loop(cap.ring, lift=-BURIED), cap.loop(cap.ring), cap.loop(cap.foot, grow=-PROUD, lift=-DARK_LINE), under_foot]
        bands = [("coated", "out"), ("coated", "out"), ("dark", "out")]
    else:
        ring, bands = [cap.around(cap.seat - 0.01, lift=z) for z in (-cap.drop - BURIED, 0.0)], [("dark", "out")]
    loft(solid, side, mast, [*ring, *sides], [*bands, ("dark", "down"), *[("paint", "out")] * (len(sides) - 1)], ring_spot(cap) if cap.ring else None)
    solid.face([place((side * u, mast + v, z)) for u, v, z in ring[0]], "dark", facing=(0, 0, -1))
    inside, outside, _, z0, z1 = cap.top
    height = lambda x, y: z0 + (z1 - z0) * (np.clip((side * -y - inside) / (outside - inside), -1, 2))
    holes = []
    if cap.opening:
        (u0, u1), half = OPENING
        holes = [[place((side * u, mast + v, 0))[:2] for u, v in ((u0, -half), (u1, -half), (u1, half), (u0, half))]]
        solid.flat(holes[0], height, "dark")
    solid.flat([place((side * u, mast + v, z))[:2] for u, v, z in sides[-1]], height, "paint", holes)
    top = float(height(0, -side * SPIRE_U))
    heights, radii = zip(*END_SPIRE) if kind == "end" else ((top - 0.15, cap.tip), SPIRE)
    spire = tube("spire", [place((side * SPIRE_U, mast, z)) for z in heights], radii, "paint", sides=10)
    return [solid, spire]


def build_caps():
    solids = []
    for n in range(-PAIRS, PAIRS + 1):
        kind = "tall" if abs(n) in TALL_PAIRS else "end" if abs(n) == PAIRS else "typical"
        for side in (1, -1):
            solids += build_cap(kind, side, n)
    return solids


# ================================================================ drums, fittings and posts at the fabric's edge
def tinted(solid, tint):
    """The same shape in its material's colour times a tint."""
    solid.triangles = [(*face[:4], [np.multiply(shade, tint) for shade in face[4]]) for face in solid.triangles]
    return solid


def circle(u, v, radius, sides):
    turn = 2 * np.pi * (np.arange(sides) + 0.5) / sides
    return list(zip(u + radius * np.cos(turn), v + radius * np.sin(turn)))


def stack(name, rows, material, smooth=False):
    """A closed shape through loops in plan, lowest first, given as (height, loop of (u, v)). It is darkened at the ground."""
    solid = Solid(name)
    loops = [np.array([place((u, v, z)) for u, v in loop]) for z, loop in rows]
    for low, high in pairwise(loops):
        for i in range(len(low)):
            j = (i + 1) % len(low)
            corner, middles = [low[i], low[j], high[j], high[i]], [low.mean(0), low.mean(0), high.mean(0), high.mean(0)]
            out = [normalised((p - m) * [1, 1, 0]) for p, m in zip(corner, middles)]
            solid.face(corner, material, None, out if smooth else None, [foot_shade(p[2]) for p in corner], out[0] + out[1])
    solid.face(loops[-1], material, facing=(0, 0, 1))
    solid.face(loops[0], material, facing=(0, 0, -1))
    return solid


def ground_column(name, u, v, radius, top, material, sides=12):
    """A round column from the skirt's foot up. The first of the ground's rows is left out: the shade hardly changes there."""
    return stack(name, [(z, circle(u, v, radius, sides)) for z in (SKIRT, *GROUND_ROWS[1:], top)], material, smooth=True)


def build_drum(u, v, top, edge, way, *, pale=False):
    """A drum beyond a blunt end of the fabric and the bar between them. way is the direction (u, v) from the fabric to the drum.

    A pale bar is broader and white: against dark glass the dark one is lost and the drum seems to float.
    """
    (wide, narrow), high = DRUM
    drum = tube("drum", [place((u, v, top - high)), place((u, v, top))], (narrow, wide), "paint", sides=12)
    start, end = np.array(edge[:2]), np.array([u, v]) - 0.6 * np.array(way)  # it ends just inside the drum
    wide, deep = PALE_FITTING if pale else (FITTING, FITTING)
    look = "paint" if pale else "dark"
    side = wide / 2 * np.abs(np.array(way[::-1]))
    low, high = np.minimum(start, end) - side, np.maximum(start, end) + side
    level = min(edge[2], top) - 0.03  # a little under both, so that no two tops lie in one plane
    return [drum, block("fitting", (low[0], high[0]), (low[1], high[1]), (level - deep, level), look, top=look, under=look)]


def build_anchors(spans):
    """What takes the edge of the fabric on the long sides and at the end canopies."""
    solids = []
    for east in (1, -1):
        for n in range(-PAIRS, PAIRS + 1):
            v, kind = n * PITCH, kind_of(abs(n))
            if kind == "tall":
                (inner, outer), z = TALL_FITTING
                half = FITTING / 2
                solids.append(block("fitting", (inner, outer), (v - half, v + half), (z - half, z + half), "dark", top="dark", east=east))
                continue
            u, top = DRUMS["corner" if kind == "end" else "typical"]
            edge = EDGE["typical"][0] if kind == "typical" else (0, *CORNER)
            solids += build_drum(east * u, v, top, (east * edge[1], v, edge[2]), (east, 0), pale=kind == "end")
            if kind == "typical":
                ends = [place((east * u, v, z)) for z in (FLAT - 0.05, top - DRUM[1] + 0.05)]
                solids.append(tube("drum post", ends, DRUM_POST, "paint", sides=8))
        for north in (1, -1):
            u, v, top = TIP_DRUM
            solids += build_drum(east * u, north * v, top, (east * u, north * (PAIRS * PITCH + TIP[1]), TIP[2]), (0, north))
            solids += [build_valley_post(spans[2 * n : 2 * n + 2], east, north) for n in range(PAIRS - 1)]
    return solids


def build_valley_post(halves, east, north):
    """A post against the clerestory under a valley, its top cut to run inside the thickness of the fabric over it."""
    (u0, u1), half = VALLEY_POST
    corners = []
    for u, dv in ((u0, -half), (u1, -half), (u1, half), (u0, half)):
        span = halves[0 if dv < 0 else 1]
        z = float(span.height(u, BAY - half)) - FABRIC / 2
        corners.append(place((east * u, north * (halves[0].mast + BAY + dv), z)))
    if east * north < 0:
        corners = corners[::-1]
    return prism("valley post", [np.array([*p[:2], FLAT - 0.05]) for p in corners], corners, "paint")


# ================================================================ ties, piers, end masts, the southern tips and the end walls' uprights
def build_ends(spans):
    solids = []
    for east in (1, -1):
        for north in (1, -1):
            ends = [place((east * u, north * END_V, z)) for u, z in TIES[north]]
            solids.append(tinted(tube("corner tie", ends, TIE, "paint", sides=6, across=(1, 0, 0)), COLUMN))
            solids.append(tinted(build_end_mast(east, north), COLUMN))
        solids += [build_north_pier(east), block("south pier", *SOUTH_PIER[:2], (SKIRT, SOUTH_PIER[2]), "deck", top="deck", under="deck", east=east)]
        solids += build_southern_tip(east)
        u, v, top = TIP_DRUM
        post = [place((east * u, v, z)) for z in (WING_TOP - 0.05, top - DRUM[1] + 0.05)]
        solids.append(tube("tip post", post, DRUM_POST, "paint", sides=8))
    return solids + build_uprights(spans)


def build_end_mast(east, north):
    """The foot of an end mast, which shows outside the end walls: from the ground in the south, from the wing's roof in the north."""
    u, radius, top = END_MAST
    if north < 0:
        return ground_column("end mast", east * u, -END_V, radius, top, "paint")
    return tube("end mast", [place((east * u, END_V, z)) for z in (WING_TOP - 0.05, top)], radius, "paint", sides=12)


def build_north_pier(east):
    """A fin with one slanting side."""
    (south, north), straight, ((foot, bend), (head, top)) = NORTH_PIER
    loop = lambda u: [(east * u, south), (east * straight, south), (east * straight, north), (east * u, north)]
    return stack("north pier", [*((z, loop(foot)) for z in (SKIRT, *GROUND_ROWS, bend)), (top, loop(head))], "deck")


def build_southern_tip(east):
    """The pair of struts under a southern drum, its two tie rods, and the concrete they stand on."""
    u, v, _ = TIP_DRUM
    radius, start, feet, level = TIP_STRUTS
    solids = [tube("tip strut", [place((east * u, -v, start)), place((east * a, b, level))], radius, "paint", sides=10) for a, b in feet]
    start, feet, level = TIP_RODS
    solids += [tinted(tube("tie rod", [place((east * u, -v, start)), place((east * a, b, level))], TIE, "paint", sides=6), COLUMN) for a, b in feet]
    half, places, top = TIP_BLOCKS
    for a, b in places:
        solids.append(block("tip block", (a - half, a + half), (b - half, b + half), (SKIRT, top), "deck", top="deck", under="deck", east=east))
    return solids


def build_uprights(spans):
    """The heavy uprights of both end walls, their tops cut to run inside the thickness of the fabric over them."""
    apart, count, half, proud = UPRIGHTS
    span = spans[2 * (PAIRS - 1)]
    solids = []
    for north in (1, -1):
        foot = WING_TOP - 0.05 if north > 0 else SOUTH_FOOT - 0.05
        for u in apart * np.arange(-count, count + 1):
            around = [(u - half, GLASS_V - 0.05), (u + half, GLASS_V - 0.05), (u + half, GLASS_V + proud), (u - half, GLASS_V + proud)]
            top = [place((a, north * b, float(span.height(abs(a), b - span.mast)) - FABRIC / 2)) for a, b in around][::north]
            solids.append(prism("upright", [np.array([*p[:2], foot]) for p in top], top, "paint"))
    return solids


# ================================================================ kerb canopies
def kerb_away(u, dv):
    """Distance from a kerb peak in metres, blunted under the cone."""
    return np.sqrt((np.asarray(u) - KERB_MAST) ** 2 + np.asarray(dv) ** 2 + 0.2**2) + 0.8


def kerb_sheets():
    sheets = {}
    for kind, table in KERB.items():
        heights = [(u, dv, z, 1.0) for dv, *row in table for u, z in zip(KERB_U, row) if z is not None]
        heights.append((KERB_MAST, 0, KERB_TOP["tall" if kind in ("tall", "gap") else "typical"], 5.0))
        reach = {"gap": KERB_PITCH, "end": KERB_END}.get(kind, KERB_HALF)
        if kind == "end":
            heights.append((KERB_MAST, KERB_END, 16.95, 3.0))
        sheets[kind] = Sheet(heights, (75, 90), reach, kerb_away, stiffness=0.002, cusp=HANG, level_middle=False)
    return sheets


class KerbSpan:
    """The kerb canopy from a peak to half way to the next, or to its pointed end."""

    def __init__(self, sheet, mast, side, kind, own, ridge, valley=None):
        self.sheet, self.mast, self.side, self.kind, self.own = sheet, mast, side, kind, own
        self.ridge, self.valley = ridge, valley  # sheets whose lines this span has to meet at its peak and half way
        self.reach = {"gap": KERB_PITCH, "end": KERB_END}.get(kind, KERB_HALF)
        self.rows = np.array(KERB_ROWS.get(kind, KERB_ROWS["typical"]))

    def edges(self, dv):
        """u of the inner and the outer edge."""
        left = 1 - np.asarray(dv, float) / self.reach
        if self.kind == "end":
            return KERB_MAST - (KERB_MAST - KERB_INNER["typical"]) * left**1.9, KERB_MAST + (KERB_OUTER["typical"] - KERB_MAST) * left**1.35
        far = "gap" if self.kind == "gap" else "between"
        power = 4.0 if self.kind == "gap" else 1.6  # in the gap it swings clear of the glass front under it
        lines = [side[far] + (side[self.own] - side[far]) * left**p for side, p in ((KERB_INNER, power), (KERB_OUTER, 2.0))]
        return tuple(lines)

    def height(self, u, dv):
        near = np.exp(-np.asarray(dv) / 0.8) * (1 - np.asarray(dv) / self.reach)
        z = self.sheet(u, dv) + (self.ridge(u, 0) - self.sheet(u, 0)) * near
        if self.valley is not None:
            z = z + (self.valley(u, KERB_HALF) - self.sheet(u, KERB_HALF)) * (np.asarray(dv) / self.reach) ** 2
        return z

    def slope(self, u, dv):
        step = 0.01
        low, high = np.maximum(dv - step, 0), np.minimum(dv + step, self.reach)
        north = (self.height(u, high) - self.height(u, low)) / (high - low) * self.side
        return (self.height(u + step, dv) - self.height(u - step, dv)) / (2 * step), north


def kerb_spans():
    """The canopy from the middle peak to its north end."""
    sheets = kerb_sheets()
    typical, tall = sheets["typical"], sheets["tall"]
    spans = []
    for k in range(KERB_LAST + 1):
        if k == 5:
            continue
        own = "tall" if k in KERB_TALL else "typical"
        for side in (-1, 1) if k else (1,):
            mast = k * KERB_PITCH
            if k == KERB_LAST and side > 0:
                spans.append(KerbSpan(sheets["end"], mast, side, "end", own, typical))
            elif (k, side) in ((4, 1), (6, -1)):
                spans.append(KerbSpan(sheets["gap"], mast, side, "gap", own, tall))
            else:
                beside_tall = (k, side) in ((3, 1), (7, -1))
                spans.append(KerbSpan(sheets[own], mast, side, "half", own, sheets[own], tall if beside_tall else None))
    return spans


def kerb_corners(spans, i):
    """Points and normals of one span's grid. Normals are the mean of both spans where two meet."""
    span = spans[i]
    inner, outer = span.edges(span.rows)
    first, second = KERB_ACROSS
    u = np.vstack([inner + (KERB_MAST - inner) * t for t in first] + [KERB_MAST + (outer - KERB_MAST) * t for t in second])
    dv = np.repeat(span.rows[None], len(u), 0)
    east, north = span.slope(u, dv)
    for row, step in ((0, -span.side), (-1, span.side)):  # the neighbour across the peak, and across the middle
        beside = i + step
        if span.kind == "end" and row == -1:
            continue
        if beside < 0:
            north[:, row] = 0
            continue
        other = spans[beside]
        a, b = other.slope(u[:, row], np.full(len(u), other.rows[row]))
        east[:, row], north[:, row] = (east[:, row] + a) / 2, (north[:, row] + b) / 2
    east[len(first), 0] = north[len(first), 0] = 0  # the peak itself, under the cone
    points = np.dstack([u, span.mast + span.side * dv, span.height(u, dv)])
    return points, normalised(np.dstack([-east, -north, np.ones_like(u)]))


def build_kerb_canopy(east):
    """One long canopy, closed, with a cone and a rod on every peak."""
    solid = Solid("kerb canopy")
    sides = [Quarter(solid, east, north) for north in (1, -1)]
    spans = kerb_spans()
    for i in range(len(spans)):
        points, normals = kerb_corners(spans, i)
        low = points - np.dstack([np.zeros((*points.shape[:2], 2)), KERB_FABRIC / np.maximum(normals[:, :, 2], 0.5)])
        across, along = points.shape[0] - 1, points.shape[1] - 1
        away = np.hypot(points[:, :, 0] - KERB_MAST, spans[i].rows[None])  # from the column, which is where the glow is drawn from
        strip = STRIPS["kerb glow"]
        above, below = (np.dstack(np.broadcast_arrays(*strip.spot(KERB_GLOW_AT[face] + away / strip.bay))) for face in ("above", "below"))
        for a in range(across):
            for b in range(along):
                cell = [(a, b), (a + 1, b), (a + 1, b + 1), (a, b + 1)]
                for side in sides:
                    side.face([points[c] for c in cell], "kerb", (0, 0, 1), [normals[c] for c in cell], [above[c] for c in cell])
                    side.face([low[c] for c in cell], "kerb", (0, 0, -1), [-normals[c] for c in cell], [below[c] for c in cell], UNDERSIDE)
        for a, way in ((0, -1), (across, 1)):
            run = np.gradient(points[a, :, :2], axis=0)
            out = normalised(np.column_stack([run[:, 1], -run[:, 0], np.zeros(along + 1)]))
            out *= way * np.sign(out[:, :1])
            for b in range(along):
                for side in sides:
                    ends = [out[b], out[b + 1], out[b + 1], out[b]]
                    side.face([points[a, b], points[a, b + 1], low[a, b + 1], low[a, b]], "kerb", out[b] + out[b + 1], ends)
    return [solid, *build_kerb_tops(east), *build_kerb_supports(east, spans)]


def kerb_peaks():
    """(v, kind) of the 27 peaks of one canopy."""
    return [(k * KERB_PITCH, "tall" if abs(k) in KERB_TALL else "typical") for k in range(-KERB_LAST, KERB_LAST + 1) if abs(k) != 5]


def build_kerb_tops(east):
    solids = []
    for v, kind in kerb_peaks():
        z = KERB_TOP[kind]
        at = lambda height, v=v: place((east * KERB_MAST, v, height))
        solids.append(tube("kerb cone", [at(z - 1.1), at(z - 0.85), at(z + KERB_CONE)], (0.44, 0.42, 0.06), "paint", sides=10))
        radius, length = KERB_ROD
        solids.append(tube("kerb rod", [at(z + KERB_CONE - 0.15), at(z + KERB_CONE + length)], radius, "paint", sides=6))
    return solids


def build_kerb_supports(east, spans):
    """A column under every peak with three struts at its head. The two that reach the fabric end with their top in the middle of its thickness."""
    ridge = {}
    for i, span in enumerate(spans):  # the mesh's own line through a peak, so that no strut comes through a face
        if span.own not in ridge:
            points, normals = kerb_corners(spans, i)
            middle = points[:, 0, 2] - KERB_FABRIC / 2 / np.maximum(normals[:, 0, 2], 0.5)
            ridge[span.own] = lambda u, line=(points[:, 0, 0], middle): float(np.interp(u, *line))
    radius, top = KERB_COLUMN
    solids = []
    for v, kind in kerb_peaks():
        at = lambda u, z, v=v: place((east * u, v, z))
        column = tube("kerb column", [at(KERB_MAST, SLAB[2] - 0.3), at(KERB_MAST, top)], radius, "paint", sides=10)
        solids.append(tinted(column, COLUMN))
        outward, inward, upright = KERB_STRUT_ENDS[kind]
        for u, z in ((outward, ridge[kind](outward) - KERB_STRUT), (inward, ridge[kind](inward) - KERB_STRUT), (KERB_MAST, upright)):
            start = KERB_MAST + 0.02 * np.sign(u - KERB_MAST)  # a little apart, so that no two struts share a corner
            ends = [at(start, top - KERB_STRUT_HEAD), at(u, z)]
            solids.append(tube("kerb strut", ends, KERB_STRUT, "paint", sides=6, across=(1, 0, 0)))
    return solids


# ================================================================ blocks on a grid of plan lines
class Edge:
    """A wall between two cells of a terrace: its middle in plan, the way it faces, and the levels it joins.

    run is where the whole flat wall it is a part of begins and ends, along u or v.
    """

    def __init__(self, ends, middle, out, levels):
        self.ends, (self.u, self.v), self.out, (self.low, self.high) = ends, middle, out, levels
        self.bands, self.levels, self.run = (), [], None

    def dress(self, bands):
        """Takes the wall's bands and works out where it has to be cut."""
        rows = {self.low, self.high, *(z for z, _ in bands), *(GROUND_ROWS if self.low < GROUND else ())}
        self.bands, self.levels = bands, sorted(z for z in rows if self.low <= z <= self.high)

    def shade(self, p):
        """Darkening at the ground."""
        return foot_shade(p[2]) if self.low < GROUND else 1.0

    def look(self, top):
        """The look of the piece of wall that ends at a height, and the foot of its band."""
        foot = self.low
        for high, look in self.bands:
            if top <= high + 1e-9:
                return look, foot
            foot = max(foot, high)
        raise ValueError(f"no band of the wall at u {self.u}, v {self.v} reaches {top}")

    def spot(self, look, foot):
        """The place on its image of a point (u, v, height) of the wall, as a function, or None."""
        found, along = wall_spot(look, self.run, foot), 1 if self.out[0] else 0
        return found and (lambda p: found(p[along], p[2]))


def join_runs(edges, us, vs):
    """Tells every wall where the flat wall it belongs to begins and ends: its neighbours in one line that look the same."""
    lines = {}
    for edge in edges:
        along = 1 if edge.out[0] else 0
        ends = sorted((us, vs)[along][corner[along]] for corner in edge.ends)
        looks = tuple(dict.fromkeys(edge.look(z)[0] for z in edge.levels[1:]))
        lines.setdefault((along, (edge.v, edge.u)[along], *edge.out, looks), []).append((*ends, edge))
    for line in lines.values():
        line.sort(key=lambda part: part[0])
        breaks = [k for k in range(1, len(line)) if line[k][0] > line[k - 1][1] + 1e-9]
        for first, last in pairwise([0, *breaks, len(line)]):
            for *_, edge in line[first:last]:
                edge.run = (line[first][0], line[last - 1][1])


def terrace_edges(us, vs, height):
    """Every wall of a terrace: where two cells side by side differ in height."""
    edges = []
    for i in range(len(us)):
        for j in range(len(vs)):
            for other, end, out in (((i - 1, j), (i, j + 1), (1, 0, 0)), ((i, j - 1), (i + 1, j), (0, 1, 0))):
                here, there = height(i, j), height(*other)
                if here != there:
                    middle = ((us[i] + us[end[0]]) / 2, (vs[j] + vs[end[1]]) / 2)
                    facing = np.array(out, float) * (1 if there > here else -1)
                    edges.append(Edge(((i, j), end), middle, facing, sorted((here, there))))
    return edges


def sink(lay, front, ends, out):
    """A stretch of wall let in by RECESS, with its floor and ceiling. front is its two upright lines, ends says which of them close it."""
    back = [[p - RECESS * out for p in (line[0], line[-1])] for line in front]
    lay.face([back[0][0], back[1][0], back[1][1], back[0][1]], "dark", out)
    for k, way in ((0, 1), (-1, -1)):
        lay.face([front[0][k], front[1][k], back[1][k], back[0][k]], "dark", (0, 0, way))
    along = front[1][0] - front[0][0]
    for line, deep, end, way in zip(front, back, ends, (along, -along)):
        if end:
            lay.strip(line, deep, "dark", way)


def terraces(name, us, vs, cell, wall, *, east=1, low=SKIRT, under="dark"):
    """One closed shape from a height for every cell between plan lines.

    cell(u, v) gives a cell's height and the material of its top, or None where there is nothing. wall(edge) gives
    the bands of a wall as (top height, look), from the lowest up; the look "sunk" is a dark band let into the wall.
    East -1 mirrors the shape to the other side.
    """
    solid = Solid(name)
    lay = Quarter(solid, east, 1)
    tops = {(i, j): cell(sum(us[i : i + 2]) / 2, sum(vs[j : j + 2]) / 2) for i in range(len(us) - 1) for j in range(len(vs) - 1)}
    edges, cuts = terrace_edges(us, vs, lambda i, j: tops[i, j][0] if tops.get((i, j)) else low), {}
    for edge in edges:
        edge.dress(wall(edge))
        for corner in edge.ends:  # all walls that meet at a corner are cut at the same heights there
            cuts.setdefault(corner, set()).update(edge.levels)
    join_runs(edges, us, vs)
    sunk = Counter(corner for edge in edges for corner in edge.ends if any(look == "sunk" for _, look in edge.bands))
    for edge in edges:
        for z0, z1 in pairwise(edge.levels):
            look, foot = edge.look(z1)
            lines = [[np.array([us[i], vs[j], z]) for z in sorted(cuts[i, j]) if z0 <= z <= z1] for i, j in edge.ends]
            if look == "sunk":
                sink(lay, lines, [sunk[corner] == 1 for corner in edge.ends], edge.out)
            else:
                lay.strip(*lines, LOOKS.get(look, (look,))[0], edge.out, edge.shade, edge.spot(look, foot))
    for (i, j), top in tops.items():
        if top:
            ring = [(us[a], vs[b]) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            lay.face([np.array([*p, top[0]]) for p in ring], top[1], (0, 0, 1))
            lay.face([np.array([*p, low]) for p in ring], under, (0, 0, -1))
    return solid


def block(name, u, v, heights, side, *, top="roof", under="dark", east=1):
    """A plain upright block between two u, two v and two heights, its walls all of one look or of the same bands."""
    low, high = heights
    bands = ((99, side),) if isinstance(side, str) else side
    return terraces(name, u, v, lambda *_: (high, top), lambda edge: bands, east=east, low=low, under=under)


def profile(name, section, v, looks, spot, *, east=1, smooth=False):
    """A closed bar along the building over a section of (u, z) points. looks name a material for each side and for the ends.

    spot(material, end, point) gives a point's place on the image; end says whether it lies on one of the bar's ends.
    """
    solid = Solid(name)
    lay = Quarter(solid, east, 1)
    section = np.array(section, float)
    middle = section.mean(0)
    after = np.roll(section, -1, 0)
    outs = normalised(np.column_stack([after[:, 1] - section[:, 1], section[:, 0] - after[:, 0]]))
    outs *= np.sign((((section + after) / 2 - middle) * outs).sum(1))[:, None]
    for i in range(len(section)):
        a, b = section[i], after[i]
        ends = [outs[i], outs[i]]
        if smooth:
            for e, k in ((0, i - 1), (1, (i + 1) % len(section))):
                if outs[k] @ outs[i] > 0.9:
                    ends[e] = normalised(outs[i] + outs[k])
        points = [np.array([a[0], v[0], a[1]]), np.array([b[0], v[0], b[1]]), np.array([b[0], v[1], b[1]]), np.array([a[0], v[1], a[1]])]
        normals = [np.array([n[0], 0, n[1]]) for n in (ends[0], ends[1], ends[1], ends[0])]
        lay.face(points, looks[i], (outs[i][0], 0, outs[i][1]), normals, [spot(looks[i], False, p) for p in points])
    for y, way in zip(v, (-1, 1)):
        points = [np.array([p[0], y, p[1]]) for p in section]
        lay.face(points, looks[-1], (0, way, 0), None, [spot(looks[-1], True, p) for p in points])
    return solid


# ================================================================ side buildings
def recesses():
    """(v from, v to) of the sunk stretches of the roof beside the kerb, and of the lower roof in each."""
    south = [((a, d), (b, c)) for (a, b), (c, d) in zip(OPENINGS[::2], OPENINGS[1::2])]
    return south + [((-d, -a), (-c, -b)) for (a, d), (b, c) in south]


def side_cell(u, v):
    """Height and top of the side building at a place, u either way."""
    if u < SIDE_U[1]:
        return (FLAT, "roof") if abs(v) < NOTCH_V else None
    if u < SIDE_U[3]:
        if not SOUTH_V < v < NORTH_V:
            return None
        if not SOUTH_V + PARAPET_WIDTH < v < NORTH_V - PARAPET_WIDTH:
            return PARAPET, "roof"
        return FLAT if u < SIDE_U[2] else LINK, "roof"
    return kerb_side_cell(u, v)


def kerb_side_cell(u, v):
    """The same outside the shed roofs: plant boxes, corner blocks and the bays with their openings."""
    for start, end, top in PLANT_BOXES:
        notched = u > SIDE_U[5] and NORTH_BOX_NOTCH - 4 <= v < NORTH_BOX_NOTCH
        if start < v < end and u < SIDE_U[6] and not notched:
            return top, "roof"
    if not SOUTH_CORNER[1] < v < NORTH_CORNER[0]:
        return CORNER_TOP, "roof"
    if u > SIDE_U[7]:
        return None
    if u > SIDE_U[6]:
        return SLAB[2] - SLAB[3] / 2, "tan"  # ends inside the kerb slab
    if u > SIDE_U[4] and any(a < v < b for (a, b), _ in recesses()):
        return PIT_FLOOR, "dark"
    return STRIP, "roof"


UNDER_KERB = (*(band for low, high in RECESSES for band in ((low, "tan"), (high, "sunk"))), (99, "tan"))


def side_wall(edge):
    """The bands of a wall of the side building."""
    if edge.low < GROUND:
        if edge.u > SIDE_U[3] - 0.1:
            return UNDER_KERB if edge.u == KERB_WALL else CORNER_BANDS
        return SOUTH_BANDS
    if edge.low == PIT_FLOOR:
        return ((99, "dark"),)
    return ((99, "panel" if edge.high > PARAPET else "white"),)


def rounded(u, v, radius, steps=6):
    """The outline of a rectangle with round corners, anticlockwise in Blender's axes."""
    points, u = [], sorted(u)
    for cu, cv, start in ((u[1], v[1], 0), (u[0], v[1], 90), (u[0], v[0], 180), (u[1], v[0], 270)):
        centre = np.array([cu - np.sign(cu - sum(u) / 2) * radius, cv - np.sign(cv - sum(v) / 2) * radius])
        turn = np.radians(start + np.linspace(0, 90, steps + 1))
        points += [centre + radius * np.array([np.cos(t), np.sin(t)]) for t in turn]
    return [tuple(place((*p, 0))[:2]) for p in points]


def shed_spot(v):
    """Places on the images for a shed roof between two v: plain on its slope, panels on its upright wall and its gables."""

    def spot(material, end, p):
        if material == "roof":
            return PLAIN["roof"]
        return ((p[0] - SHED_WALL[0]) if end else (p[1] - v[0])) / PANEL_TILE[1], p[2] / PANEL_TILE[1]

    return spot


def round_spot(outline):
    """Places on the panels' image for the walls of an extrude, by the way round its outline."""
    points = np.array(outline)
    ends = np.roll(points, -1, 0)
    before = np.concatenate([[0], np.cumsum(np.linalg.norm(ends - points, axis=1))])

    def spot(p, middle, _):
        i = np.argmin(np.linalg.norm((points + ends) / 2 - middle[:2], axis=1))
        return (before[i] + np.linalg.norm(p[:2] - points[i])) / PANEL_TILE[1], p[2] / PANEL_TILE[1]

    return spot


def build_side(east, decks):
    """Everything between the tents and the departures kerb on one side, and the road deck in front if decks is set."""
    lines = {SOUTH_V, SOUTH_V + PARAPET_WIDTH, -NOTCH_V, NOTCH_V, NORTH_V - PARAPET_WIDTH, NORTH_V, *SOUTH_CORNER, *NORTH_CORNER, NORTH_BOX_NOTCH}
    lines |= {v for start, end, _ in PLANT_BOXES for v in (start, end)} | {v for ends, _ in recesses() for v in ends}
    solids = [terraces("side building", SIDE_U, sorted(lines), side_cell, side_wall, east=east, low=SIDE_SKIRT)]
    (wall, ridge), (foot, eave) = SHED_WALL, SHED_FOOT
    fall = (ridge - eave) / (foot - wall)
    section = [(wall, LINK - 0.4), (foot + 0.2, LINK - 0.4), (foot + 0.2, eave - 0.2 * fall), (wall, ridge)]  # its low edge runs in under the strip
    solids += [profile("shed roof", section, v, ("panel", "roof", "roof", "panel", "panel"), shed_spot(v), east=east) for v in SHEDS]
    for _, (v0, v1) in recesses():
        outline = rounded((east * 69.9, east * 76.94), (v0, v1), LOW_BAY_ROUND)  # from inside the strip to inside the kerb front
        solids.append(extrude("lower roof", outline, PIT_FLOOR - 0.1, LOW_BAY, "panel", "roof", uv=round_spot(outline), swatch=PLAIN))
    half, back = RECESS_PIER
    for k in range(-KERB_LAST, KERB_LAST + 1):
        u, v = (KERB_WALL - RECESS - 0.1, KERB_WALL - back), (k * KERB_PITCH - half, k * KERB_PITCH + half)
        reach = RECESSES[0][0] - 0.05, RECESSES[-1][1] + 0.05
        solids.append(block("recess pier", u, v, reach, "tan", top="tan", under="tan", east=east))
    u, end, height, thick = SLAB
    if decks:
        solids += build_road_deck(east)
    else:
        solids.append(block("kerb slab", (u[0] - 0.02, u[1]), (-end, end), (height - thick, height), "tan", top="deck", under="tan", east=east))
    glazed = (height, "door glass"), (99, "kerb glass")  # its bars count from the slab
    solids.append(block("kerb front", (KERB_WALL - 0.05, KERB_FRONT), (SOUTH_CORNER[1], NORTH_CORNER[0]), (height - 0.6, FLAT), glazed, east=east))
    middles, half, u, tall = ENTRANCES
    solids += [block("entrance", u, (v - half, v + half), (height - 0.4, height + tall), "grey", east=east) for v in middles]
    (v0, v1), u, high = GLASS_FRONT
    solids += [block("glass front", u, v, (height - 0.5, high), glazed, east=east) for v in ((-v1, -v0), (v0, v1))]
    u, half, v, high = PLANT_DECKS
    solids += [block("plant deck", u, (way * v - half, way * v + half), (FLAT - 0.3, high), "grey", top="grey", east=east) for way in (-1, 1)]
    return solids


def build_road_deck(east):
    """The departures road beside one side: a deck with a parapet on two rows of columns, over a dark floor. It takes the kerb slab's place."""
    (inner, outer), half, (low, top) = ROAD_DECK
    thick, high = ROAD_PARAPET
    cell = lambda u, v: (top + high, "tan") if u > outer - thick else (top, "deck")
    deck = terraces("road deck", (inner, outer - thick, outer), (-half, half), cell, lambda edge: ((99, "tan"),), east=east, low=low, under="deck")
    lines, count, radius = ROAD_COLUMNS
    places = [(u, n * PITCH) for u in lines for n in range(-count, count + 1)]
    u, end, level = DARK_FLOOR
    floor = block("dark floor", u, (-end, end), (SKIRT, level), "dark", top="dark", east=east)
    return [deck, floor, *(ground_column("road column", east * u, v, radius, low + 0.1, "deck", sides=8) for u, v in places)]


def build_plaza():
    half, v, top = PLAZA
    return block("plaza", (-half, half), v, (PLAZA_SKIRT, top), "tan", top="deck", under="tan")


# ================================================================ the glass vault
def vault_height():
    """Height of the vault by distance from its middle, as a function."""
    return smooth_line([(way * d, z, 1) for d, z in VAULT_CURVE for way in (-1, 1)], stiffness=0.003)


def vault_way(height, reach):
    """The way round a roof's curve from its crown, in metres, by u."""
    u = np.linspace(0, reach, 400)
    way = np.concatenate([[0], np.cumsum(np.hypot(np.diff(u), np.diff(height(u))))])
    return lambda at: float(np.sign(at) * np.interp(abs(at), u, way))


def vault_outline():
    """Half width and v of the outline from the north tip to the south, of the white edge outside and inside, and the way each point faces."""
    # Its square is what is fitted, so that the tips come out round, and softly: the table's rounding would give the leaf a waist.
    hold = lambda half: {0: 100, VAULT_WALL[0][0] + 0.25: 6}.get(half, 1)
    square = smooth_line([(v, half**2, hold(half)) for v, half in VAULT_PLAN], stiffness=20)
    north, south = VAULT_PLAN[-1][0], VAULT_PLAN[0][0]
    v = np.concatenate([north - np.array(VAULT_ROWS), south + np.array(VAULT_ROWS_SOUTH)])
    half, widest = np.sqrt(np.maximum(square(v), 0)), max(half for _, half in VAULT_PLAN)
    half = (half + widest - np.hypot(half - widest, 0.3)) / 2  # the curve runs into the straight sides without a corner
    outer = np.column_stack([half, v])
    outer[[0, -1], 0] = 0
    ghosts = np.vstack([outer[1] * [-1, 1], outer, outer[-2] * [-1, 1]])
    along = ghosts[2:] - ghosts[:-2]
    out = normalised(np.column_stack([-along[:, 1], along[:, 0]]))
    return outer, outer - VAULT_EDGE[0] * out, out


class Barrel:
    """The shell of a glass roof: one curve across, height(u), a sheet of glass and a pale beam along its edge, as one closed shape."""

    def __init__(self, name, height, reach):
        self.solid, self.height, self.way = Solid(name), height, vault_way(height, reach)
        self.lay = Quarter(self.solid, 1, 1)

    def up(self, u):
        return normalised([-(self.height(u + 0.01) - self.height(u - 0.01)) / 0.02, 0, 1])

    def at(self, p, depth):
        """A point of the shell over a place in plan, some depth under its top, measured square to the glass."""
        return np.array([*p, self.height(p[0]) - depth / self.up(p[0])[2]])

    def beam(self, outer, rim, out, foot=None, beyond=np.inf):
        """The beam between two lines in plan, point by point. Further than beyond from the middle it runs down to the height foot."""
        deep = VAULT_EDGE[1]
        sunk = np.abs(rim[:, 0]) > beyond
        low = lambda p, k: np.array([*p, foot]) if sunk[k] else self.at(p, deep)
        shade = lambda corner: [np.multiply(EDGE_BEAM, beam_shade(p[2])) for p in corner]
        for i, j in pairwise(range(len(outer))):
            a, b, c, d = outer[i], outer[j], rim[j], rim[i]
            tops, sides = [self.up(p[0]) for p in (a, b, c, d)], [np.array([*out[k], 0]) for k in (i, j, j, i)]
            outward = sides[0] + sides[1]
            under = None if sunk[i] or sunk[j] else [-n for n in tops]
            for corner, facing, normals in (
                ([self.at(p, 0) for p in (a, b, c, d)], (0, 0, 1), tops),
                ([low(p, k) for p, k in ((a, i), (b, j), (c, j), (d, i))], (0, 0, -1), under),
                ([self.at(a, 0), self.at(b, 0), low(b, j), low(a, i)], outward, sides),
                ([self.at(d, VAULT_GLASS), self.at(c, VAULT_GLASS), low(c, j), low(d, i)], -outward, [-n for n in sides]),
            ):
                self.lay.face(corner, "paint", facing, normals, shade=shade(corner))

    def glass(self, cell):
        """Top and underside of the glass over a cell in plan. The top's bars follow the way round the curve."""
        tops = [self.up(p[0]) for p in cell]
        bars = [STRIPS["vault"].spot(self.way(p[0]) / STRIPS["vault"].bay) for p in cell]
        self.lay.face([self.at(p, 0) for p in cell], "vault", (0, 0, 1), tops, bars)
        self.lay.face([self.at(p, VAULT_GLASS) for p in cell], "vault", (0, 0, -1), [-n for n in tops])


def beam_shade(z):
    """The soft part of the darkening at the ground: the beam's corners stand too far apart for its hard lowest row."""
    return 0.84 + 0.16 * min(max((z - GROUND) / 1.4, 0), 1)


def build_vault():
    """A glass barrel cut to a leaf in plan, closed, with a pale edge beam all round."""
    height = vault_height()
    shell = Barrel("vault", height, VAULT_CURVE[-1][0] + 0.5)
    outer, inner, out = vault_outline()
    round_ = lambda half, turn=(-1, 1): np.vstack([half, half[-2::-1] * turn])  # both sides as one loop, back to where it began
    shell.beam(round_(outer), round_(inner), round_(out))
    share = np.linspace(-1, 1, VAULT_ACROSS + 1)
    for (half, v), (after, w) in pairwise(inner):
        for s, t in pairwise(share):
            shell.glass([(half * s, v), (half * t, v), (after * t, w), (after * s, w)])
    return [shell.solid, *build_vault_feet(height)]


def build_vault_feet(height):
    """The two walls under the widest part and the four posts under the canopy."""
    (inner, outer), v = VAULT_WALL
    head = float(height(inner + 0.25)) - 0.12  # inside the white edge
    radius, u, places = VAULT_POSTS
    solids = [block("vault wall", (inner, outer), v, (SKIRT, head), "tan", top="tan", under="tan", east=east) for east in (1, -1)]
    top = float(height(u)) - VAULT_GLASS / 2
    return solids + [ground_column("vault post", east * u, w, radius, top, "paint", sides=10) for east in (1, -1) for w in places]


# ================================================================ the glass roof over the station
class StationEdge:
    """The station roof's plan on the east side: its outline from the south point to the wall, closely spaced, and lines that run inside it."""

    def __init__(self):
        square = smooth_line([(v, half**2, 1 if half else 100) for v, half in (*STATION_SOUTH, *STATION_NORTH)], stiffness=20)
        south = STATION_SOUTH[0][0]
        v = south + (STATION_WALL + 0.5 - south) * np.linspace(0, 1, 3000) ** 2  # a little past the wall, for the lines inside to reach it too
        self.outer = np.column_stack([np.sqrt(np.maximum(square(v), 0)), v])
        self.outer[0, 0] = 0
        along = np.gradient(self.outer, axis=0)
        self.out = normalised(np.column_stack([along[:, 1], -along[:, 0]]))
        self.out[0] = 0, -1

    def at(self, inside, k):
        """Places on the line that runs some metres inside the outline, by their number along it."""
        line, count = self.outer - inside * self.out, np.arange(len(self.outer))
        return np.column_stack([np.interp(k, count, line[:, axis]) for axis in (0, 1)])

    def facing(self, k):
        return normalised(np.column_stack([np.interp(k, np.arange(len(self.out)), self.out[:, axis]) for axis in (0, 1)]))

    def cut(self, inside, u):
        """The numbers of the places on such a line that lie u from the middle, on its southern and its northern side, and of its end at the wall."""
        line, count = self.outer - inside * self.out, np.arange(len(self.outer))
        far = int(line[:, 0].argmax())
        end = np.interp(STATION_WALL, line[far:, 1], count[far:])
        return np.interp(u, line[: far + 1, 0], count[: far + 1]), np.interp(-np.asarray(u), -line[far:, 0], count[far:]), end

    def columns(self, inside):
        """u of the roof's cuts from the middle outward: one falls where the line meets the wall, and they draw together where it is widest."""
        beside, beyond = STATION_STEPS
        corner = self.at(inside, [self.cut(inside, 0.0)[2]])[0, 0]
        widest = (self.outer - inside * self.out)[:, 0].max()
        return np.concatenate([np.linspace(0, corner, beside + 1), corner + (widest - corner) * np.sin(np.linspace(0, np.pi / 2, beyond + 1)[1:])])

    def across(self, inside, u):
        """v of the southern and the northern side of such a line at u, the northern no further than the wall."""
        south, north, end = self.cut(inside, np.abs(u))
        return self.at(inside, south)[:, 1], self.at(inside, np.minimum(north, end))[:, 1]


def station_height():
    """Height of the station roof by distance from its middle, as a function."""
    return smooth_line([(way * d, z, 1) for d, z in STATION_CURVE for way in (-1, 1)], stiffness=0.003, pieces=10)


def build_station():
    """The glass roof over the rail station: the shell with its beam, open at the south and closed by the podium's wall, a floor and a glass wall."""
    edge, height, wide = StationEdge(), station_height(), VAULT_EDGE[0]
    shell = Barrel("station roof", height, STATION_CURVE[-1][0])
    columns, beside = edge.columns(wide), STATION_STEPS[0]
    south, north, end = edge.cut(wide, columns)
    line = np.concatenate([north[beside + 1 :], south[-2::-1]])  # the beam's points on the east side, from the wall to the south point
    both = lambda first, rest, turn=(-1, 1): np.vstack([first, rest, rest[-2::-1] * turn, first * turn])
    outer = both(edge.at(0, [edge.cut(0, 0.0)[2]]), edge.at(0, line))
    rim, out = both(edge.at(wide, [end]), edge.at(wide, line)), both(edge.facing([end]), edge.facing(line))
    shell.beam(outer, rim, out, STATION_SKIRTS[2], STATION_FOOT)
    for i, facing in ((0, 1), (-1, 1)):  # where the beam ends inside the podium
        tones = [np.multiply(EDGE_BEAM, beam_shade(shell.at(rim[i], 0)[2]))] * 5
        depths = ((outer[i], 0), (rim[i], 0), (rim[i], VAULT_GLASS), (rim[i], VAULT_EDGE[1]), (outer[i], VAULT_EDGE[1]))
        shell.lay.face([shell.at(p, depth) for p, depth in depths], "paint", (0, facing, 0), shade=tones)
    cuts = np.concatenate([-columns[:0:-1], columns])
    low, high = edge.across(wide, cuts)
    for i, j in pairwise(range(len(cuts))):
        a, b = cuts[i], cuts[j]
        shell.glass([(a, low[i]), (b, low[j]), (b, high[j]), (a, high[i])])
        if max(abs(a), abs(b)) <= columns[beside] + 1e-6:
            ends = [shell.at((u, STATION_WALL), depth) for u, depth in ((a, 0), (b, 0), (b, VAULT_GLASS), (a, VAULT_GLASS))]
            shell.lay.face(ends, "vault", (0, 1, 0))
    return [shell.solid, build_station_floor(edge), build_station_back(height, cuts)]


def build_station_floor(edge):
    """A level floor inside the roof's edge, which hides the satellite picture of this very roof. Its front runs down as the skirt."""
    level, inside, shades = STATION_FLOOR
    solid, foot, half = Solid("station floor"), STATION_SKIRTS[0], edge.columns(inside)
    lay, cuts = Quarter(solid, 1, 1), np.concatenate([-half[:0:-1], half])
    south, north = edge.across(inside, cuts)
    shade = lambda corner: [float(np.interp(p[1], (STATION_SOUTH[0][0], STATION_WALL), shades)) for p in corner]
    faces = []
    for i, j in pairwise(range(len(cuts))):
        a, b = cuts[i], cuts[j]
        faces += [([(a, south[i], z), (b, south[j], z), (b, north[j], z), (a, north[i], z)], (0, 0, way)) for z, way in ((level, 1), (foot, -1))]
        faces += [([(a, v[i], foot), (b, v[j], foot), (b, v[j], level), (a, v[i], level)], (0, way, 0)) for v, way in ((south, -1), (north, 1))]
    for corner, facing in faces:
        lay.face([np.array(p) for p in corner], "deck", facing, shade=shade(corner))
    return solid


def build_station_back(height, cuts):
    """The glass wall against the podium behind the station roof: plain dark glass, which gives no light at night."""
    (front, back), half, under = STATION_BACK
    solid, foot = Solid("station back wall"), STATION_SKIRTS[1]
    lay = Quarter(solid, 1, 1)
    cuts = np.array([-half, *cuts[np.abs(cuts) < half - 0.1], half])
    top = lambda u: float(height(u)) - under
    faces = [([(half * way, v, z) for v, z in ((front, foot), (front, top(half)), (back, top(half)), (back, foot))], (way, 0, 0)) for way in (-1, 1)]
    for a, b in pairwise(cuts):
        faces += [([(a, v, foot), (b, v, foot), (b, v, top(b)), (a, v, top(a))], (0, way, 0)) for v, way in ((front, -1), (back, 1))]
        faces.append(([(a, front, top(a)), (b, front, top(b)), (b, back, top(b)), (a, back, top(a))], (0, 0, 1)))
        faces.append(([(a, front, foot), (b, front, foot), (b, back, foot), (a, back, foot)], (0, 0, -1)))
    for corner, facing in faces:
        lay.face([np.array(p) for p in corner], "coated", facing, uvs=[STATION_BACK_SPOT] * 4)
    return solid


def build_door_block():
    half, depth, top = DOOR_BLOCK
    bands = lambda edge: ((SOUTH_FOOT, "tan"), (top - 0.8, "door glass"), (99, "grey")) if edge.out[1] < 0 else ((SOUTH_FOOT, "tan"), (99, "grey"))
    return terraces("door block", (-half, half), (-GLASS_V - depth, -GLASS_V + 0.2), lambda *_: (top, "roof"), bands, low=WING_SKIRT)


# ================================================================ north wing
def wing_cell(u, v):
    """Height and top of the north wing at a place, u from west to east."""
    half, start, end, top = CROSS
    if abs(u) > WING_HALF:
        return beside_wing_cell(u, v)
    if abs(u) < half and start < v < end:
        (inner, outer), (south, north), floor = WELLS
        return floor if inner < abs(u) < outer and south < v < north else top, "roof"
    if abs(u) < WING_INNER and v < start:
        return SPINE_EDGE if abs(u) > WING_INNER - 0.35 else SPINE_TOP, "roof"
    if u > WING_INNER:
        return WING_EDGE if u > WING_HALF - 0.3 or v > NORTH_END - 0.3 else WING_TOP, "roof"
    if v < (WEST_END if u < WEST_STRIP else STRIP_END):
        outer = -WING_HALF if v < WEST_END - 0.3 else WEST_STRIP
        return WING_EDGE if u < outer + 0.3 else WING_TOP, "roof"
    return WEST_DECK, "deck"  # also under the bridge (chosen, so that the hidden outline is covered)


def beside_wing_cell(u, v):
    """The low decks beside the end canopy, and the deck and grey box at the north-east corner."""
    if GREY_BOX[0][0] < u < GREY_BOX[0][1] and GREY_BOX[1][0] < v < GREY_BOX[1][1]:
        return GREY_BOX[2], "grey"
    if abs(u) < SIDE_DECKS[0] and v < SIDE_DECKS[1]:
        return (SIDE_DECK, "deck") if abs(u) < DECK_JOINT[0] or v > DECK_JOINT[1] else None
    return (EAST_DECK, "deck") if EAST_DECKS[1] < v and 0 < u < EAST_DECKS[0] else None


def wing_wall(edge):
    """The bands of a wall of the north wing: masonry, glass and a white edge."""
    if edge.high == GREY_BOX[2]:
        return ((EAST_DECK, "tan"), (99, "grey"))
    if edge.high < WING_GLASS[0]:
        return ((99, "tan"),)
    if (edge.low, edge.high) in ((SPINE_TOP, SPINE_EDGE), (WING_TOP, WING_EDGE), (WELLS[2], CROSS[3])):  # the inner side of an edge or a well
        return ((99, "white"),)
    glass_top = WING_GLASS[1] if edge.high <= WING_EDGE else edge.high - 0.3
    # A wall from the ground to over the wings starts its bars again at the wings' roof, so that they meet the spine's.
    return ((WING_GLASS[0], "tan"), *([(WING_TOP, "wing glass")] if glass_top > WING_TOP else []), (glass_top, "wing glass"), (99, "white"))


def build_north_wing():
    lines_u = {
        way * u
        for u in (WING_HALF, WING_HALF - 0.3, WING_INNER, WING_INNER - 0.35, CROSS[0], *WELLS[0], DECK_JOINT[0], SIDE_DECKS[0])
        for way in (-1, 1)
    }
    lines_u |= {WEST_STRIP + 0.3, *GREY_BOX[0], EAST_DECKS[0]}
    lines_v = {
        WING_V,
        DECK_JOINT[1],
        SIDE_DECKS[1],
        WEST_END - 0.3,
        WEST_END,
        STRIP_END,
        *CROSS[1:3],
        *WELLS[1],
        *GREY_BOX[1],
        EAST_DECKS[1],
        NORTH_END - 0.3,
        NORTH_END,
    }
    solids = [terraces("north wing", sorted(lines_u), sorted(lines_v), wing_cell, wing_wall, low=WING_SKIRT)]
    half, crown = CROSS_CROWN
    u = np.linspace(half, -half, 17)
    arc = [(a, CROSS[3] + (crown - CROSS[3]) * (1 - (a / half) ** 2)) for a in u]
    section = [(half, CROSS[3] - 0.2), *arc, (-half, CROSS[3] - 0.2)]
    looks, panes = ("roof", *["roof"] * 16, "roof", "dark", "coated"), wall_spot("wing glass", (-half, half), CROSS[3])
    spot = lambda material, end, p: panes(p[0], p[2]) if end else PLAIN.get(material, (0.5, 0.5))
    solids.append(profile("cross block vault", section, (CROSS[1] + 0.05, CROSS[2] - 0.05), looks, spot, smooth=True))
    half, low, top = BRIDGE
    glazed = (top - 0.3, "wing glass"), (99, "white")
    solids.append(terraces("bridge", (-half, 0, half), (CROSS[2] - 0.1, NORTH_END + 0.03), lambda *_: (top, "roof"), lambda _: glazed, low=low))
    u, places, side, high = GEAR
    for v in places:
        for way in (-1, 1):
            square = (way * u - side / 2, way * u + side / 2), (v - side / 2, v + side / 2)
            solids.append(block("roof gear", *square, (SPINE_TOP - 0.2, SPINE_TOP + high), "grey", top="grey"))
    return solids


# ================================================================ the images, every pixel computed, rows from the foot up
def stripe(size, middle, width, wrap=False):
    """How much of each pixel along one side a bar covers, 0 to 1. Places are in pixels."""
    start = np.arange(size)
    cover = lambda at: np.clip(np.minimum(start + 1, at + width / 2) - np.maximum(start, at - width / 2), 0, 1)
    return sum(cover(middle + turn) for turn in ((-size, 0, size) if wrap else (0,)))


def lighter(colour, by):
    """sRGB colours made some L* lighter, or darker, without a change of hue."""
    linear = textures.to_linear(colour)
    light = linear @ [0.2126, 0.7152, 0.0722]
    level = np.where(light > 0.008856, 116 * np.cbrt(light) - 16, 903.3 * light) + by
    wanted = np.where(level > 8, ((level + 16) / 116) ** 3, level / 903.3)
    return textures.to_srgb(linear * (wanted / light)[..., None])


def glass_bars(name):
    """How much of each pixel of a strip its uprights and rails cover, 0 to 1."""
    strip, width = STRIPS[name], TRIM_SHEET[0]
    if name not in RAILS:
        return np.zeros((strip.high, width))
    bay, bar = width / strip.bays, RING_BAR if name == "ring" else BAR
    uprights = sum(stripe(width, k * bay, max(bar / strip.bay * bay, 2), wrap=True) for k in range(strip.bays))
    level = sum((stripe(strip.high, at * strip.a_metre, max(bar * strip.a_metre, 2)) for at in RAILS[name]), np.zeros(strip.high))
    return 1 - (1 - uprights[None]) * (1 - np.minimum(level, 1)[:, None])


def draw_glass(name, seed):
    """One strip of glass: panes a little apart in tone behind pale uprights and rails."""
    strip, width, rails = STRIPS[name], TRIM_SHEET[0], RAILS[name]
    up = (np.arange(strip.high) + 0.5) / strip.a_metre
    colour = np.tile(rgb({"ring": GLASS_RING, "wing": GLASS_COATED, "vault": GLASS_VAULT}.get(name, GLASS_BLACK)), (strip.high, 1))
    for low, top, start in CLEAR_BANDS.get(name, ()):
        inside = (up >= low) & (up < top)
        colour[inside] = textures.blend(rgb(GLASS_BLACK), rgb(GLASS_HEAD), start + (1 - start) * (up[inside] - low) / (top - low))
    tones = np.random.default_rng(seed).uniform(-PANE_TONES / 2, PANE_TONES / 2, (len(rails) + 1, strip.bays))
    pane = tones[np.searchsorted(rails, up)][:, np.arange(width) * strip.bays // width]
    return textures.blend(lighter(colour[:, None], pane), rgb(BARS), glass_bars(name))


def fill_sheet(sheet, drawn):
    """Lays strips, drawn at the sheet's full width, into their places on it, and in the gutters the colours of the rows beside them."""
    for name, pixels in drawn.items():
        strip = STRIPS[name]
        base, top, across = strip.base, strip.base + strip.high, strip.columns
        sheet[max(base - GUTTER // 2, 0) : base, across], sheet[top : top + strip.spare, across] = pixels[0, across], pixels[-1, across]
        sheet[base:top, across] = pixels[:, across]
    return sheet


def draw_trim():
    """The trim sheet's colours."""
    width, height = TRIM_SHEET
    drawn = {name: draw_glass(name, seed) for seed, name in enumerate(RAILS)}
    flat = {"kerb glow": "#FFFFFF", "plain clear": GLASS_HEAD, "plain vault": GLASS_VAULT, "plain white": ROOF_WHITE}
    drawn |= {name: textures.blank(width, STRIPS[name].high, rgb(colour)) for name, colour in flat.items()}
    return fill_sheet(textures.blank(width, height, rgb(ROOF_WHITE)), {name: drawn[name] for name in STRIPS})


def strip_light(name, hall):
    """The light of one strip of glass, linear: lit bands with dark bays, brightest at their head, behind dark frames."""
    strip, (level, tone, foot, bands) = STRIPS[name], LIT[name]
    up = (np.arange(strip.high) + 0.5) / strip.a_metre
    bay = np.arange(TRIM_SHEET[0]) * strip.bays // TRIM_SHEET[0]
    shine = np.zeros((strip.high, TRIM_SHEET[0]))
    for low, top, dark in bands:
        rows = (up >= low) & (up < top)
        shine[rows] = (foot + (1 - foot) * (up[rows] - low) / (top - low))[:, None] * ~np.isin(bay, dark)
    return level * (shine * (1 - glass_bars(name)))[:, :, None] * (tone or hall)


def kerb_light():
    """The kerb canopies' strip, linear: by distance from the column, the underside on one half of its length and the top on the other."""
    strip, width = STRIPS["kerb glow"], TRIM_SHEET[0]
    away = {face: np.abs((np.arange(width) + 0.5) / width - at) * strip.bay for face, at in KERB_GLOW_AT.items()}
    (reach, share), (above, end, soft) = KERB_FADE, KERB_ABOVE
    t = np.clip(away["below"] / reach, 0, 1)
    below = (1 - (1 - share) * t * t * (3 - 2 * t)) * (away["below"] < strip.bay / 5)
    line = below + above * np.clip((end - away["above"]) / soft, 0, 1)
    return np.repeat(line[None, :, None] * KERB_LIGHT, strip.high, 0)


def draw_trim_light(roof):
    """What the trim sheet's strips give off at night."""
    drawn = {name: strip_light(name, ROOF_LIGHT[roof][0]) for name in LIT} | {"kerb glow": kerb_light()}
    return to_srgb(fill_sheet(textures.blank(*TRIM_SHEET, (0, 0, 0)), drawn))


def curve(start, bend, end):
    """Points on a smooth curve that leaves its start towards bend and comes to its end from there."""
    t = np.linspace(0, 1, 41)[:, None]
    return (1 - t) ** 2 * start + 2 * t * (1 - t) * np.array(bend) + t**2 * end


def fabric_metres():
    """Across and along the fabric's sheet, the places of its pixels in metres of a typical bay, and the size of that bay."""
    size = np.array([EDGE["typical"][0][1], BAY])
    across, along = ((np.arange(n) + 0.5) / n * length for n, length in zip(FABRIC_SHEET, size))
    return *np.meshgrid(across, along), size


def fabric_lines():
    """Seams, bands and cables of half a bay by name: for each its tone, and how much of every pixel it covers."""
    x, y, size = fabric_metres()

    def cover(points, wide, soft=SOFT):
        away = np.full_like(x, np.inf)
        for a, b in pairwise(np.array(points)):
            way = b - a
            t = np.clip(((x - a[0]) * way[0] + (y - a[1]) * way[1]) / (way @ way), 0, 1)
            away = np.minimum(away, np.hypot(x - a[0] - t * way[0], y - a[1] - t * way[1]))
        return np.clip((wide / 2 + soft / 2 - away) / soft, 0, 1)

    band = np.vstack([BAND_ROOT, curve(*np.array(BAND))]) * size
    aside = normalised(np.gradient(band, axis=0)) @ [[0, 1], [-1, 0]] * (BAND_WIDE - BAND_STROKE[0]) / 2
    fan = [np.array(fan_seam(k, 1)) * size for k in range(1, FAN_SEAMS)]
    middle = []
    for k in range(1, FAN_SEAMS):
        start, end = np.array(fan_seam(k, -1))
        middle.append(curve(start, (FAN_BEND, end[1]), end) * size)
    level = [[(at * size[0], 0), (at * size[0], np.interp(at * size[0], *band.T))] for at in LEVEL_LINES]
    outer = [curve(np.array((SPIRE_U, FAN[2] * BAY)), ((SPIRE_U + u) / 2, 0.55 * BAY), np.array((u, BAY))) for u in VALLEY_SEAMS]
    most = lambda lines: np.max([cover(line, THIN_SEAM[0]) for line in lines], axis=0)
    return {
        "ridge": (RIDGE_SEAM[1], cover([(0, 0), (size[0], 0)], RIDGE_SEAM[0])),
        "valley": (VALLEY_FOLD[1], cover([(0, BAY), (size[0], BAY)], VALLEY_FOLD[0], FOLD_SOFT)),
        "strokes": (BAND_STROKE[1], np.maximum(*(cover(band + way * aside, BAND_STROKE[0]) for way in (-1, 1)))),
        "middle": (THIN_SEAM[1], most(middle)),
        "level": (THIN_SEAM[1], most(level)),
        "fan": (THIN_SEAM[1], most(fan)),
        # By night the seams show four times as strongly, so there the photo of June 2016 decides: the band is dark from side to side,
        # and the thin seams run outside it, down to the valley. Those of "fan" are left out.
        "band": (None, cover(band, BAND_WIDE)),
        "outer": (None, most(outer)),
    }


def draw_fabric():
    """Seams and bands of half a bay as shares of the fabric's tone. Its lines are drawn in metres of a typical bay."""
    sheet = np.min([1 - (1 - tone) * cover for tone, cover in fabric_lines().values() if tone], axis=0)
    return np.repeat(sheet[:, :, None], 3, 2)


def fabric_fade():
    """How far each pixel of the fabric's sheet is on the way from the light at the foot to that under the caps, by its height in a typical bay."""
    sheet, edge = bay_sheet("typical"), edge_line("typical")
    across, along = np.linspace(0, 1, 121), np.linspace(0, 1, 33)
    heights = np.array([sheet(across * edge(dv), np.full(121, dv)) for dv in along * BAY])
    share = [(np.arange(n) + 0.5) / n for n in FABRIC_SHEET]
    rows = np.array([np.interp(share[0], across, row) for row in heights])
    fine = np.array([np.interp(share[1], along, column) for column in rows.T]).T
    return np.clip((fine - ROOF_FADE[0]) / (ROOF_FADE[1] - ROOF_FADE[0]), 0, 1)


def pale_triangle():
    """The fabric outside the glass, lit through the clerestory: how much of each pixel is on it, and its tone with border and frames' shadows."""
    x, y, size = fabric_metres()
    edge = edge_line("typical")(y[:, :1])
    out = x / size[0] * edge - GLASS_U - (EDGE_VALLEY["typical"] - GLASS_U) * y / BAY  # metres outside the line from its tip to the valley
    apart, wide, slant, tone = FRAME_SHADOWS
    away = np.abs((out + slant * y) % apart - apart / 2)
    shadow = 1 - (1 - tone) * np.clip((wide / 2 + 0.15 - away) / 0.3, 0, 1)
    border = np.clip((PALE_BORDER + SOFT / 2 - np.minimum(out, (1 - x / size[0]) * edge)) / SOFT, 0, 1)
    return np.clip(out / SOFT + 0.5, 0, 1)[:, :, None], (shadow * (1 - (1 - DARK_LINES) * border))[:, :, None]


def draw_fabric_light(roof):
    """What the roof gives off at night: bright at its foot, dim under the caps, with dark seams and pale triangles unless it is plain."""
    _, foot, under_cap, pale = ROOF_LIGHT[roof]
    light = foot + fabric_fade()[:, :, None] * np.subtract(under_cap, foot)
    if pale:
        inside, tone = pale_triangle()
        light = light * (1 - inside) + pale * tone * inside
        lines = np.max([cover for name, (_, cover) in fabric_lines().items() if name != "fan"], axis=0)
        light = light * (1 - (1 - DARK_LINES) * lines[:, :, None])
    share, gone = CANOPY_LIGHT
    along = (np.arange(FABRIC_SHEET[1]) + 0.5) / FABRIC_SHEET[1]
    light[:, -CANOPY_COLUMN:] = (share * np.clip((along - gone) / (1 - gone), 0, 1))[:, None, None] * foot
    return to_srgb(light)


def draw_panels():
    """The wall panels as shares of their paint: joints both ways, and panels a little apart in tone."""
    pixels, metres = PANEL_TILE
    (wide, high), joint, tone = PANEL_JOINT
    columns, rows = round(metres / wide), round(metres / high)
    tones = np.random.default_rng(3).permutation(np.linspace(PANEL_TONES, 1, rows * columns)).reshape(rows, columns)
    at = np.arange(pixels)
    upright, level = (sum(stripe(pixels, k * pixels / n, joint / metres * pixels, wrap=True) for k in range(n)) for n in (columns, rows))
    lines = 1 - (1 - upright[None]) * (1 - level[:, None])
    return np.repeat((tones[at * rows // pixels][:, at * columns // pixels] * (1 - (1 - tone) * lines))[:, :, None], 3, 2)


DRAWN = {"terminal_fabric": draw_fabric, "terminal_trim": draw_trim, "terminal_panels": draw_panels}
LIGHTS = {"terminal_fabric_glow": draw_fabric_light, "terminal_trim_glow": draw_trim_light}


# ================================================================ the whole model
def make_materials(roof):
    drawn = {name: textures.image(name, draw()) for name, draw in DRAWN.items()} | {
        name: textures.image(name, draw(roof)) for name, draw in LIGHTS.items()
    }
    base = {"fabric": "terminal_fabric", "panel": "terminal_panels"} | dict.fromkeys(("roof", "clear", "coated", "vault"), "terminal_trim")
    glow = {"fabric": "terminal_fabric_glow"} | dict.fromkeys(("clear", "coated", "vault", "kerb"), "terminal_trim_glow")
    made = {
        key: textures.material(name, colour, roughness, base=drawn.get(base.get(key)), glow_image=drawn.get(glow.get(key)), reflection=shine)
        for key, (name, colour, roughness, shine) in MATERIALS.items()
    }
    for node in made["fabric"].node_tree.nodes:  # past its edge the sheet's colour runs back, and its glow stays that of the last column
        if node.type == "TEX_IMAGE":
            node.extension = "EXTEND" if node.image == drawn["terminal_fabric_glow"] else "MIRROR"
    return made


def build(choice):
    spans, decks = tent_spans(), choice.ground == "decks"
    solids = [build_hall(spans), *build_caps(), *build_anchors(spans), *build_ends(spans), build_door_block(), *build_north_wing()]
    for east in (1, -1):
        solids += [*build_side(east, decks), *build_kerb_canopy(east)]
    solids += [build_plaza()] if decks else []
    solids += [*build_vault(), *build_station()] if choice.vault else []
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    for name, count in counts.items():
        print("PART", name, count, "triangles")
    return to_object("kden_jeppesen_terminal", solids, make_materials(choice.roof))


# ================================================================ the hotel, a second model
def hotel_curves():
    """Heights of the hotel's roof and of the top of its long edges by u, as functions."""
    points = [(way * u, z, 1000 if u == HOTEL_END[1][0] else 1) for u, z in HOTEL_ROOF for way in (-1, 1)]
    roof = smooth_line(points, stiffness=0.004, pieces=26)
    return roof, lambda u: roof(u) + np.interp(np.abs(u), *np.transpose(HOTEL_CURB))


def hotel_foot(u):
    """The lowest point of a long face: the underside, and further out the leaning end wall."""
    (inner, low), (outer, high) = HOTEL_END
    return max(HOTEL_FOOT, low + (abs(u) - inner) * (high - low) / (outer - inner))


def hotel_cuts():
    """u of the upright cuts in the long faces from west to east, with one where the end wall meets the underside and one at the pale band's top."""
    (inner, low), (outer, high) = HOTEL_END
    cuts = sorted([*HOTEL_CUTS, *(inner + (z - low) * (outer - inner) / (high - low) for z in (HOTEL_FOOT, HOTEL_BAND))])
    return np.array([*(-u for u in cuts[:0:-1]), *cuts])


def facade_spot(bay, z, storeys):
    """The place on the facade's image of a number of bays and a height, some storeys up."""
    return bay / HOTEL_SHEET[1], ((z - HOTEL_WINDOW[0]) / HOTEL_STOREY + storeys) / HOTEL_SHEET[2]


def hotel_rooms():
    """The bay and the storey of the facade's image at which each run of the long faces begins, by face (0 south, 1 north), side and run."""
    rng, (_, bays, storeys), found = np.random.default_rng(HOTEL_ROOMS_SEED), HOTEL_SHEET, {}
    for face, broad in enumerate(HOTEL_BROAD):
        lots = [(bay, storey) for bay in range(bays - 4) for storey in range(storeys)]
        rng.shuffle(lots)
        lots = iter(lots)
        for side in (1, -1):
            for run in range(len(HOTEL_RUNS)):
                if run in HOTEL_BLANK:
                    found[face, side, run] = (bays - 4, 0)
                elif run == 0 and side < 0:
                    found[face, side, run] = found[face, 1, run]
                else:
                    found[face, side, run] = broad.get((side, run)) or next(lots)
    return found


def run_spot(a, b, face, rooms):
    """Places on the facade's image for the piece of a long face between two cuts."""
    run = int(np.searchsorted(HOTEL_RUNS, abs(a + b) / 2))
    first, storeys = rooms[face, 1 if a + b > 0 else -1, run]
    start = HOTEL_RUNS[run - 1] if run else -HOTEL_RUNS[0]
    return lambda p: facade_spot(first + (abs(p[0]) - start) / HOTEL_BAY, p[2], storeys)


def build_hotel_body():
    """The saddle: two upright long faces, end walls that lean outward, and a roof between raised edges, as one closed shape."""
    solid, (roof, curb) = Solid("hotel body"), hotel_curves()
    lay = Quarter(solid, 1, 1)
    cuts, rooms = hotel_cuts(), hotel_rooms()
    slope = lambda u: normalised([-(roof(u + 0.05) - roof(u - 0.05)) / 0.1, 0, 1])
    for a, b in pairwise(cuts):
        tops = [slope(a), slope(b), slope(b), slope(a)]
        inner = []
        for k, (face, way) in enumerate(zip(HOTEL_V, (-1, 1))):
            spot = run_spot(a, b, k, rooms)
            at = lambda u, z, v=face: np.array([u, v, float(z)])
            levels = [[hotel_foot(u), max(HOTEL_BAND, hotel_foot(u)), curb(u) - HOTEL_RIM, curb(u)] for u in (a, b)]
            for row, look in enumerate(("metal", "facade", "metal")):
                corner = [at(a, levels[0][row]), at(b, levels[1][row]), at(b, levels[1][row + 1]), at(a, levels[0][row + 1])]
                lay.face(corner, look, (0, way, 0), uvs=[spot(p) for p in corner])
            line = face - way * HOTEL_CURB_WIDE
            lay.face([at(a, curb(a)), at(b, curb(b)), at(b, curb(b), line), at(a, curb(a), line)], "metal", (0, 0, 1), tops)
            lay.face([at(a, curb(a), line), at(b, curb(b), line), at(b, roof(b), line), at(a, roof(a), line)], "metal", (0, -way, 0))
            inner.append(line)
        lay.face(
            [np.array([u, v, float(roof(u))]) for u, v in ((a, inner[0]), (b, inner[0]), (b, inner[1]), (a, inner[1]))], "membrane", (0, 0, 1), tops
        )
        if max(hotel_foot(a), hotel_foot(b)) < HOTEL_FOOT + 1e-6:
            lay.face(
                [np.array([u, v, HOTEL_FOOT]) for u, v in ((a, HOTEL_V[0]), (b, HOTEL_V[0]), (b, HOTEL_V[1]), (a, HOTEL_V[1]))], "metal", (0, 0, -1)
            )
    build_hotel_ends(lay, [u for u in cuts if u > 0 and hotel_foot(u + 1e-9) > HOTEL_FOOT], roof, curb)
    return solid


def end_wall(z):
    """How far from the middle the leaning end walls stand at a height."""
    (inner, low), (outer, high) = HOTEL_END
    return inner + (z - low) * (outer - inner) / (high - low)


def end_spot(p):
    """The place on the end walls' image of a point u, v and height."""
    low, high = HOTEL_END_SHEET[2]
    return (HOTEL_V[1] - p[1]) / (HOTEL_V[1] - HOTEL_V[0]), (p[2] - low) / (high - low)


def end_bars():
    """The bars on an end wall: posts and uprights as places across from and to, rails as heights from and to; and the feet of the window rows."""
    wide, feet = HOTEL_V[1] - HOTEL_V[0], HOTEL_WINDOW[0] + HOTEL_STOREY * np.arange(HOTEL_END_ROWS)
    posts = (0.0, HOTEL_POSTS[0]), (wide - HOTEL_POSTS[1], wide)
    uprights = [(at - HOTEL_UPRIGHT[0] / 2, at + HOTEL_UPRIGHT[0] / 2) for at in np.cumsum(HOTEL_END_BAYS)[:-1]]
    middles = [*feet, *(feet + HOTEL_WINDOW[1]), HOTEL_TOP_RAIL]
    return posts, uprights, [(z - HOTEL_RAIL[0] / 2, z + HOTEL_RAIL[0] / 2) for z in sorted(middles)], feet


def build_hotel_ends(lay, cuts, roof, curb):
    """The leaning end walls, cut at the same heights as the long faces, and the ends of the raised edges."""
    south, north = HOTEL_V
    for east in (1, -1):
        for a, b in pairwise(cuts):
            last = b == cuts[-1]
            high = float(roof(b)) if last else hotel_foot(b)
            across = (south, south + HOTEL_CURB_WIDE, north - HOTEL_CURB_WIDE, north) if last else (south, north)
            lines = [np.array([east * a, v, hotel_foot(a)]) for v in (south, north)], [np.array([east * b, v, high]) for v in across]
            lay.strip(*lines, "end" if high > HOTEL_BAND + 1e-6 else "metal", (east, 0, -0.5), 1.0, end_spot)
        low, high = float(roof(cuts[-1])), float(curb(cuts[-1]))
        for face, line in ((south, south + HOTEL_CURB_WIDE), (north, north - HOTEL_CURB_WIDE)):
            outer, back = (
                [np.array([east * cuts[-1], v, z]) for z in heights] for v, heights in ((face, (low, high - HOTEL_RIM, high)), (line, (low, high)))
            )
            lay.strip(outer, back, "metal", (east, 0, 0))


def build_hotel_bars():
    """The grid in front of both end walls: every bar a closed shape that follows the wall's lean, level at its foot and its head."""
    posts, uprights, rails, _ = end_bars()
    north, level = HOTEL_V[1], np.hypot(1, end_wall(1.0) - end_wall(0.0))  # metres along the ground for a metre square to the wall
    (first, last), (post, rail) = posts, HOTEL_OVER
    across = (first[0] - post, first[1]), *uprights, (last[0], last[1] + post)
    bars = [(between, (HOTEL_BAND, HOTEL_BAR_TOP), HOTEL_UPRIGHT[1], HOTEL_BAR_SUNK[0]) for between in across]
    bars += [((first[0] - rail, last[1] + rail), heights, HOTEL_RAIL[1], HOTEL_BAR_SUNK[1]) for heights in rails]
    solids = []
    for (a, b), (low, high), proud, sunk in bars:
        back, front = -sunk * level, proud * level
        section = [(end_wall(z) + off, z) for z, off in ((low, back), (low, front), (high, front), (high, back))]
        solids += [profile("hotel end bar", section, (north - b, north - a), ["metal"] * 4, lambda *_: (0.5, 0.5), east=east) for east in (1, -1)]
    return solids


def build_hotel_base():
    """The podium, the ledges over it, the dark ground floor and the columns the body stands on."""
    half, v, top = HOTEL_PODIUM
    south, north, heights = HOTEL_LEDGES
    under = (top - 0.2, HOTEL_FOOT + 0.1)  # from inside the podium to inside the body
    solids = [block("hotel podium", (-half, half), v, (SKIRT, top), "tan", top="concrete", under="tan")]
    for east in (1, -1):
        solids += [block("hotel ledge", *plan, heights, "metal", top="metal", under="metal", east=east) for plan in (south, north)]
        solids.append(block("hotel ground floor", *HOTEL_LOBBY, under, "dark", top="dark", east=east))
        u, places, wide = HOTEL_END_COLUMNS
        spots = [(u, place, wide, SKIRT) for place in places]
        rows, places, wide = HOTEL_COLUMNS
        spots += [(u, place, wide, under[0]) for u in rows for place in places]
        for u, v, wide, foot in spots:
            square = (u - wide, u + wide), (v - wide, v + wide)
            solids.append(block("hotel column", *square, (foot, under[1]), "concrete", top="concrete", under="concrete", east=east))
    return solids


def facade_parts():
    """Of the hotel's facade by pixel: metres up the storey, number of the bay and of the storey, and how much of it the bars cover."""
    pixels, bays, storeys = HOTEL_SHEET
    at = np.arange(pixels)
    up = ((at + 0.5) * storeys / pixels % 1) * HOTEL_STOREY
    high = pixels / storeys / HOTEL_STOREY  # pixels a metre
    uprights = sum(stripe(pixels, k * pixels / bays, 2, wrap=True) for k in range(bays))
    rails = sum(stripe(pixels, (k * HOTEL_STOREY + z) * high, 0.1 * high, wrap=True) for k in range(storeys) for z in (0, HOTEL_WINDOW[1]))
    return up, at * bays // pixels, at * storeys // pixels, 1 - (1 - uprights[None]) * (1 - np.minimum(rails, 1)[:, None])


def draw_facade():
    """Rows of windows over dark bands, behind grey bars. The last four bays are blank, for the dark upright stretches."""
    up, bay, storey, bars = facade_parts()
    _, bays, storeys = HOTEL_SHEET
    window = (up < HOTEL_WINDOW[1])[:, None, None]
    glass = np.where((bay >= bays - 4)[None, :, None], rgb(GLASS_BLACK), rgb(GLASS_HEAD))
    rng = np.random.default_rng(7)
    tones = rng.uniform(-PANE_TONES / 2, PANE_TONES / 2, (storeys, bays))[storey][:, bay]
    drawn = np.where(rng.random((storeys, bays)) < HOTEL_BLINDS[0], rng.uniform(0.2, 0.6, (storeys, bays)), 0)  # share of the window each covers
    drawn[:, -4:] = 0
    blind = window[:, :, 0] & (up[:, None] > HOTEL_WINDOW[1] * (1 - drawn[storey][:, bay]))
    colour = np.where(window, glass, rgb(GLASS_BLACK))
    colour[blind] = rgb(HOTEL_BLINDS[1])
    return textures.blend(lighter(colour, tones), rgb("#8F9498"), bars)


def draw_rooms():
    """The rooms with a light on, warm and unequal, brightest at the head of the window."""
    up, bay, storey, bars = facade_parts()
    _, bays, storeys = HOTEL_SHEET
    share, (low, high), seed = HOTEL_LIT
    rng = np.random.default_rng(seed)
    level = rng.uniform(low, high, (storeys, bays)) * (rng.permutation(storeys * bays).reshape(storeys, bays) < share * storeys * bays)
    level[:, -4:] = 0
    fall = np.where(up < HOTEL_WINDOW[1], 0.65 + 0.35 * up / HOTEL_WINDOW[1], 0)
    return to_srgb((level[storey][:, bay] * fall[:, None] * (1 - bars))[:, :, None] * WARM)


def end_parts(pixels):
    """Of the end walls' image by pixel: the row of windows (-1 between two), metres up the window, metres from the north edge, the bay, the bars."""
    posts, uprights, rails, feet = end_bars()
    (low, high), wide = HOTEL_END_SHEET[2], HOTEL_V[1] - HOTEL_V[0]
    up, across = low + (np.arange(pixels) + 0.5) * (high - low) / pixels, (np.arange(pixels) + 0.5) * wide / pixels
    row = np.searchsorted(feet, up, side="right") - 1
    rise = up - feet[np.maximum(row, 0)]
    row = np.where((row >= 0) & (rise < HOTEL_WINDOW[1]), row, -1)
    cover = lambda bars, start, a_metre: sum(stripe(pixels, ((a + b) / 2 - start) * a_metre, (b - a) * a_metre) for a, b in bars)
    level, upright = cover(rails, low, pixels / (high - low)), cover((*posts, *uprights), 0, pixels / wide)
    bars = 1 - (1 - np.minimum(upright, 1)[None]) * (1 - np.minimum(level, 1)[:, None])
    return row, rise, across, np.searchsorted(np.cumsum(HOTEL_END_BAYS)[:-1], across), bars


def draw_end_wall():
    """Windows with teal curtains and side walls behind them, in upright strips, between dark bands and behind the pale grid."""
    row, _, across, bay, bars = end_parts(HOTEL_END_SHEET[0])
    tone = {name: rgb(colour) for name, colour in HOTEL_END_TONES.items()}
    move, shut, seed = HOTEL_CURTAIN_LOTS
    rng = np.random.default_rng(seed)
    colour = textures.blank(len(across), len(row), tone["dark"])
    count = len(HOTEL_END_BAYS)
    closed = rng.permutation(HOTEL_END_ROWS * count).reshape(HOTEL_END_ROWS, count) < round(shut * HOTEL_END_ROWS * count)
    for k in range(HOTEL_END_ROWS):
        strips = [(a + shift * (a > 0), b + shift) for (a, b), shift in zip(HOTEL_CURTAINS, rng.uniform(-move, move, len(HOTEL_CURTAINS)))]
        teal = np.any([(across >= a) & (across < b) for a, b in strips], axis=0) | closed[k][bay]
        panes = np.where(teal[:, None], tone["curtain"], tone["window"])
        colour[row == k] = lighter(panes, rng.uniform(-PANE_TONES / 2, PANE_TONES / 2, count)[bay])
    return textures.blend(colour, tone["bar"], bars)


def draw_end_rooms():
    """The end walls' rooms with a light on: as many and as warm as on the long faces, and as bright on screen. The top row is dark."""
    row, rise, _, bay, bars = end_parts(HOTEL_END_SHEET[1])
    share, (low, high), seed = HOTEL_LIT
    rng, rooms = np.random.default_rng(seed), (HOTEL_END_ROWS, len(HOTEL_END_BAYS))
    level = rng.uniform(low, high, rooms) * (rng.permutation(np.prod(rooms)).reshape(rooms) < share * np.prod(rooms))
    fall = np.where(row >= 0, 0.65 + 0.35 * rise / HOTEL_WINDOW[1], 0)
    return to_srgb(HOTEL_END_LIT * (level[row][:, bay] * fall[:, None] * (1 - bars))[:, :, None] * WARM)


def build_hotel():
    """The hotel in the terminal's own axes: both stand on one place in the manifest, so that the app gives both the same ground."""
    drawn = {"facade": ("hotel_facade", draw_facade, draw_rooms), "end": ("hotel_end", draw_end_wall, draw_end_rooms)}
    images = {key: (textures.image(name, day()), textures.image(f"{name}_glow", night())) for key, (name, day, night) in drawn.items()}
    made = {}
    for key, (name, colour, rough, shine) in HOTEL_MATERIALS.items():
        day, night = images.get(key, (None, None))
        tint = HOTEL_END_TINT if key == "end" else (1, 1, 1)
        made[key] = textures.material(name, colour, rough, base=day, glow_image=night, reflection=shine, tint=tint)
    for node in made["end"].node_tree.nodes:  # it covers the wall once, so its two edges are not neighbours
        if node.type == "TEX_IMAGE":
            node.extension = "EXTEND"
    return to_object("kden_westin_hotel", [build_hotel_body(), *build_hotel_bars(), *build_hotel_base()], made)


# ================================================================ measuring
class Shape:
    """One closed shape of the finished file: its triangles, materials and the corners of its box in u, v and height."""

    def __init__(self, ask, triangles):
        self.ask, self.triangles = ask, triangles
        points = ask.points.reshape(-1, 3, 3)[triangles].reshape(-1, 3)
        self.points, self.low, self.high = points, points.min(0), points.max(0)
        self.looks = set(ask.named[::3][triangles])

    def tree(self, *looks):
        """Its faces, or those of the materials named, for a test of what they meet."""
        kept = [t for t in self.triangles if not looks or self.ask.named[3 * t] in looks]
        return BVHTree.FromPolygons(self.ask.model.corners[kept].reshape(-1, 3).tolist(), np.arange(3 * len(kept)).reshape(-1, 3).tolist())

    def meets(self, other, *looks):
        return bool(self.tree().overlap(other.tree(*looks)))


class Measure:
    """Asks the finished file questions in the dossier's u, v and height."""

    def __init__(self, model):
        self.model, self.probe = model, measure.Probe(model)
        corners = model.corners.reshape(-1, 3)
        self.points = np.column_stack([-corners[:, 1], corners[:, 0], corners[:, 2]])
        self.named = np.repeat([model.materials[m]["name"] for m in model.material], 3)
        self.places = model.uvs * [1, -1] + [0, 1]  # on the image, counted from its foot as in the script: the file counts from the top
        self.shapes = [Shape(self, part["triangles"]) for part in measure.shells(model)]

    def within(self, look, u, v, z):
        """The shapes with this material that lie whole inside a box. Its u and v may be given either way round."""
        low, high = np.array([sorted(u), sorted(v), sorted(z)]).T
        return [s for s in self.shapes if look in s.looks and (s.low >= low - 1e-3).all() and (s.high <= high + 1e-3).all()]

    def hit(self, start, way):
        """(u, v, z) and material of the first face seen from a place, or None."""
        found = self.probe.hit(place(start), place(way))
        return found and (np.array([-found[0][1], found[0][0], found[0][2]]), found[1])

    def top(self, u, v, start=60.0):
        """Height of the first surface from above, 1 cm beside the place, for a ray along a joint can slip through."""
        found = self.hit((u + 0.007, v + 0.011, start), (0, 0, -1))
        return found[0][2] if found else -99.0

    def near(self, material, u=(-999, 999), v=(-999, 999), z=(-999, 999)):
        """The corners of one material inside a box."""
        inside = self.named == material
        for axis, (low, high) in enumerate((u, v, z)):
            inside &= (self.points[:, axis] >= low) & (self.points[:, axis] <= high)
        return self.points[inside]


ROOF_LEVELS = [
    *[(f"middle of the hall, n = {n}", 0, n * PITCH, z) for n, z in ((0, 29.5), (1, 30.85), (2, 35.1), (5, 29.5), (7, 29.0), (8, 23.8))],
    *[(f"ridge n = 5, u {u}", u, 5 * PITCH, z) for u, z in ((8, 30.5), (16, 33.75), (28, 30.8), (34, 24.3), (40, 20.0))],
    *[(f"ridge n = 2, u {u}", u, 2 * PITCH, z) for u, z in ((8, 36.25), (16, 39.3), (30, 34.0), (36, 27.85), (44, 21.9))],
    *[
        (f"valley {name}, u {u}", u, n * PITCH, z)
        for name, n, *levels in (
            ("typical", 5.5, 27.2, 20.8),
            ("typical and tall", 1.5, 31.2, 21.9),
            ("two tall", 2.5, 32.6, 22.6),
            ("end", 7.5, 24.75, 18.6),
        )
        for u, z in zip((0, 30), levels)
    ],
    *[(f"half way, 4.6 m from n = 5, u {u}", u, 5 * PITCH + 4.6, z) for u, z in ((8, 28.7), (26, 27.7), (34, 21.5))],
    *[(f"ridge n = 1, beside a tall pair, u {u}", u, PITCH, z) for u, z in ((4, 31.15), (8, 31.7), (12, 32.7), (16, 34.35))],
]  # brief, "Measured checks"
MIXED_LEVELS = [
    ("4.6 m from n = 2 towards n = 1", 2 * PITCH - 4.6, ((26, 31.95), (30, 28.3))),
    ("7.6 m from n = 1 towards n = 2", PITCH + 7.6, ((12, 30.25), (22.9, 27.2))),
    ("4.6 m from n = 3 towards n = 4", 3 * PITCH + 4.6, ((26, 31.95), (30, 28.3))),
    ("7.6 m from n = 4 towards n = 3", 4 * PITCH - 7.6, ((12, 30.25), (22.9, 27.2))),
]  # brief, "Measured checks"; both ends are alike
DRUM_PLACES = [
    *[("typical", 41.05, n * PITCH, 19.95) for n in range(-7, 8) if abs(n) not in TALL_PAIRS],
    *[("corner", 41.1, way * 146.3, 14.5) for way in (1, -1)],
    *[("tip", 22.9, way * 160.25, 14.45) for way in (1, -1)],
]  # brief, "Drums": middle of the drum and its top, on both sides


def measure_box(report, ask, decks, vault):
    low, high = ask.points.min(0), ask.points.max(0)
    south = STATION_SOUTH[0][0] if vault else PLAZA[1][0] if decks else -171.5
    side = 113.0 if decks else 89.3
    for name, value, target in (
        *(("south", low[1], south), ("north", high[1], NORTH_END)),
        *(("west", low[0], -side), ("east", high[0], side), ("top", high[2], 48.4)),
    ):
        report.size(f"bounding box, {name}", value, target)
    report.near("bounding box, foot", low[2], STATION_SKIRTS[2] if vault else -16.55, 0.05)


def measure_roof(report, ask):
    for name, u, v, z in ROOF_LEVELS:
        report.size(f"roof, {name}", ask.top(u, v), z)
    for name, v, levels in MIXED_LEVELS:
        for u, z in levels:
            report.near(f"roof, {name}, u {u}", ask.top(u, v), z, 0.3)
    rng = np.random.default_rng(1)
    u, v = rng.uniform(0, 41, 200), rng.uniform(0, 150, 200)
    heights = np.array(
        [[ask.top(a * (u + 0.007) - 0.007, b * (v + 0.011) - 0.011) for a in (1, -1) for b in (1, -1)] for u, v in zip(u, v) if u < 33 or v < 130]
    )
    over = np.abs(np.diff(heights, axis=1))
    report.at_most("roof, mirrored heights apart, m", over.max(), 0.02)


def measure_edges(report, ask):
    for name, n, target, height in (
        ("typical point n = 5", 5, 40.2, 19.9),
        ("end corner n = 8", 8, 40.2, 14.55),
        ("tall point n = 2", 2, 49.0, 19.4),
        ("valley between typical pairs", 5.5, 34.4, 19.35),
    ):
        found = ask.near("fabric", v=(n * PITCH - 0.05, n * PITCH + 0.05))
        report.near(f"edge, {name}, u", np.abs(found[:, 0]).max(), target, 0.25)
        report.near(f"edge, {name}, height", found[found[:, 0] > found[:, 0].max() - 0.05, 2].max(), height, 0.25)
    for name, n in (("typical point n = 5", 5), ("end corner n = 8", 8)):
        found = ask.near("fabric", u=(40.15, 45), v=(n * PITCH - 3, n * PITCH + 3))
        report.near(f"edge, {name}, width of its blunt end", np.ptp(found[:, 1]) if len(found) else 0.0, 1.2, 0.1)
    for way, name in ((1, "north"), (-1, "south")):
        arch = ask.near("fabric", u=(-0.05, 0.05), v=(148, 155) if way > 0 else (-155, -148))
        arch = arch[np.argmax(np.abs(arch[:, 1]))]
        report.near(f"end canopy {name}, arch, v", arch[1], way * 150.2, 0.25)
        report.near(f"end canopy {name}, arch, height", arch[2], 21.5, 0.25)
        for side in (1, -1):
            tip = ask.near("fabric", u=sorted((side * 20, side * 26)), v=sorted((way * 156, way * 165)))
            tip = tip[np.abs(tip[:, 1]) > np.abs(tip[:, 1]).max() - 0.04]
            tip = [(tip[:, 0].min() + tip[:, 0].max()) / 2, tip[np.argmax(np.abs(tip[:, 1])), 1], tip[:, 2].max()]
            for axis, value, target in zip(("u", "v", "height"), tip, (side * 22.9, way * 159.4, 14.45)):
                report.near(f"end canopy {name}, tip at u {side * 22.9}, {axis}", value, target, 0.25)
    tall = ask.near("fabric", u=(45, 60), v=(30, 60))
    report.at_least("tall points to the shed's wall, m", SHED_WALL[0] - tall[:, 0].max(), 0.5)


def nearest(ask, one, other):
    """The least distance between two sets of triangles, from the corners of each to the faces of the other."""
    corners = ask.model.corners
    least = np.inf
    for a, b in ((one, other), (other, one)):
        tree = BVHTree.FromPolygons(corners[b].reshape(-1, 3).tolist(), np.arange(3 * len(b)).reshape(-1, 3).tolist())
        least = min(least, *(tree.find_nearest(Vector(p))[3] for p in np.unique(corners[a].reshape(-1, 3), axis=0)))
    return least


def measure_anchors(report, ask):
    """Drums beyond the points, the fittings that join them to the fabric, and the posts under the valleys."""
    named = ask.named[::3]
    middle = ask.points.reshape(-1, 3, 3).mean(1)
    tops, clear = {"typical": 0, "corner": 0, "tip": 0}, [np.inf]
    fittings, pale, posts = 0, 0, 0
    apart = lambda u, v: np.hypot(ask.points[:, 0] - u, ask.points[:, 1] - v).reshape(-1, 3).max(1)
    for east in (1, -1):
        for kind, u, v, top in DRUM_PLACES:
            by = np.hypot(middle[:, 0] - east * u, middle[:, 1] - v)
            drum = np.flatnonzero((named == "cap_paint") & (apart(east * u, v) < 0.7) & (np.abs(middle[:, 2] - top + 0.6) < 0.7))
            if len(drum):
                corners = ask.points.reshape(-1, 3, 3)[drum].reshape(-1, 3)
                wide = np.ptp(corners[corners[:, 2] > top - 0.1, 0]) if (corners[:, 2] > top - 0.1).any() else 0.0
                tops[kind] += abs(corners[:, 2].max() - top) <= 0.05 and abs(wide - 1.3) <= 0.1
                clear.append(nearest(ask, drum, np.flatnonzero((named == "fabric") & (by < 6))))
            place_over = (east * (u - 0.72), v) if kind != "tip" else (east * u, v - np.sign(v) * 0.72)
            found = ask.hit((*place_over, top + 3), (0, 0, -1))
            seen = found is not None and abs(found[0][2] - top) < 0.1
            fittings += seen and kind != "corner" and found[1] == "dark_gap"
            pale += seen and kind == "corner" and found[1] == "cap_paint"
        for n in (*TALL_PAIRS, *(-n for n in TALL_PAIRS)):
            found = ask.hit((east * 49.3, n * PITCH, 25), (0, 0, -1))
            fittings += found is not None and found[1] == "dark_gap" and abs(found[0][2] - 19.36) < 0.05
        for n in range(-7, 7):
            v = (n + 0.5) * PITCH + 0.01
            low = ask.hit((east * 36, v, FLAT + 0.05), (-east, 0, 0))
            under_fabric = ask.hit((east * 33.7, v, 17.5), (0, 0, 1))  # from inside the post, whose own faces look away
            head = ask.hit((east * 33.95, v, under_fabric[0][2] - 0.05), (-east, 0, 0)) if under_fabric else None
            posts += all(hit is not None and hit[1] == "cap_paint" and abs(abs(hit[0][0]) - 33.8) < 0.02 for hit in (low, head))
    for kind, count, top in (("typical", 22, 19.95), ("corner", 4, 14.5), ("tip", 4, 14.45)):
        report.near(f"drums, {kind}, 1.3 m across with tops at {top} m", int(tops[kind]), count, 0)
    report.at_least("drums clear of the fabric, m", min(clear) if len(clear) > 1 else 0.0, 0.15)
    report.near("dark fittings between fabric and drum or shed wall", int(fittings), 34, 0)
    report.near("pale fittings at the end corners", int(pale), 4, 0)
    report.near("posts under the valleys, from the flat roof to the fabric", int(posts), 28, 0)


def both_ways():
    return [(east, north) for east in (1, -1) for north in (1, -1)]


def measure_ties(report, ask):
    """The four ties at the end corners: each has to run from inside its drum into its pier."""
    held = 0
    for east, north in both_ways():
        v = (north * 146.3 - 0.8, north * 146.3 + 0.8)
        ties = ask.within("cap_paint", (east * 41.4, east * 77), v, (8, 14))
        drums = ask.within("cap_paint", (east * 40.4, east * 41.8), v, (13.3, 14.55))
        piers = ask.within("road_deck", (east * 60, east * 80), (north * 144.9, north * 147.7), (-17, 9))
        held += len(ties) == len(drums) == len(piers) == 1 and ties[0].meets(drums[0]) and ties[0].meets(piers[0])
        side = f"{'north' if north > 0 else 'south'}-{'east' if east > 0 else 'west'}"
        found = ask.hit((east * 50, north * END_V + 0.003, 30), (0, 0, -1))
        report.near(f"tie, {side}, top at u 50", found[0][2], 12.1 if north > 0 else 12.45, 0.05)
        u, v, top = (67, 146.3, 8.9) if north > 0 else (78, -146.3, 8.4)
        report.near(f"pier, {side}, top", ask.top(east * u, v), top, 0.05)
    report.near("ties that meet their drum and their pier", held, 4, 0)


def measure_tips(report, ask):
    """End masts, and what carries the drums at the tips of the end canopies."""
    masts = hidden = struts = rods = posts = 0
    carried = []
    for east, north in both_ways():
        foot = -16.6 if north < 0 else 10.9
        found = ask.within("cap_paint", (east * 22.3, east * 23.5), (north * 145.7, north * 146.9), (foot, 30.05))
        masts += len(found) == 1 and abs(found[0].high[2] - 30) < 0.05 and abs(np.ptp([found[0].low[1], found[0].high[1]]) - 1) < 0.05
        ring = [(np.cos(t), np.sin(t)) for t in np.linspace(0, 2 * np.pi, 24, endpoint=False)]
        seen = [ask.hit((east * 22.9 + 6 * a + 0.013, north * END_V + 6 * b + 0.017, 29.95), (-a, -b, 0)) for a, b in ring]  # beside the joints
        hidden += all(hit is not None and hit[1] != "cap_paint" for hit in seen)
        drum = ask.within("cap_paint", (east * 22.2, east * 23.6), (north * 159.5, north * 161), (13.25, 14.5))
        if north > 0:
            post = ask.within("cap_paint", (east * 22.7, east * 23.1), (160, 160.5), (10.9, 13.5))
            posts += len(post) == len(drum) == 1 and post[0].meets(drum[0]) and post[0].low[2] < WING_TOP
            continue
        for u, v in TIP_STRUTS[2]:
            block_ = ask.within("road_deck", (east * (u - 1), east * (u + 1)), (v - 1, v + 1), (-17, 6))
            bars = [s for s in ask.within("cap_paint", (east * 19.8, east * 29.3), (-160.6, -156.7), (5.3, 13.7)) if s not in drum]
            bar = [s for s in bars if len(block_) == 1 and s.meets(block_[0])]
            struts += len(bar) == 1 and bar[0].meets(drum[0])
            carried += bar
        for u, v in TIP_RODS[1]:
            block_ = ask.within("road_deck", (east * (u - 1), east * (u + 1)), (v - 1, v + 1), (-17, 6))
            bars = [s for s in ask.within("cap_paint", (east * 20.4, east * 29.0), (-170.7, -160.1), (5.3, 14)) if s.low[1] < -170]
            bar = [s for s in bars if len(block_) == 1 and s.meets(block_[0])]
            rods += len(bar) == 1 and bar[0].meets(drum[0])
            carried += bar
    report.near("end masts, 1.0 m thick with tops at 30.0 m", int(masts), 4, 0)
    report.near("end masts whose top is hidden in the neck of the fabric", int(hidden), 4, 0)
    report.near("struts at the southern tips that meet their drum and their block", int(struts), 4, 0)
    report.near("tie rods at the southern tips that meet their drum and their block", int(rods), 4, 0)
    solid = {"fabric", "vault_glass", "coated_glass", "clear_glass", "tan_masonry"}
    others = [s for s in ask.shapes if s.looks & solid and s.high[2] > TIP_BLOCKS[2]]  # they do stand in the plaza, which ends lower
    crossed = sum(bar.meets(other) for bar in carried for other in others)
    report.near("struts and rods that cut the fabric, the vault or a wall", int(crossed), 0, 0)
    report.near("posts at the northern tips, from the wing's roof to the drum", int(posts), 2, 0)


def measure_supports(report, ask):
    """The columns and struts of the kerb canopies."""
    columns = joined = through = 0
    for east in (1, -1):
        canopy = max(ask.within("kerb_fabric", (east * 75, east * 90), (-140, 140), (16, 25)), key=lambda s: len(s.triangles))
        for v, kind in kerb_peaks():
            outward, inward, upright = KERB_STRUT_ENDS[kind]
            column = ask.within("cap_paint", (east * 79, east * 80), (v - 0.5, v + 0.5), (10, 16.05))
            columns += len(column) == 1 and column[0].low[2] < SLAB[2] and abs(column[0].high[2] - 16) < 0.01
            for u, z in ((outward, 17.9), (inward, 19.5)):
                past = np.sign(u - KERB_MAST) * 0.1
                bars = ask.within("cap_paint", (east * (KERB_MAST - past), east * (u + past)), (v - 0.1, v + 0.1), (15.6, z + 0.6))
                joined += len(bars) == 1 and bars[0].meets(column[0]) and bars[0].meets(canopy)
            bars = ask.within("cap_paint", (east * 79.4, east * 79.6), (v - 0.1, v + 0.1), (15.6, upright + 0.05))
            joined += len(bars) == 1 and bars[0].low[2] < 16 and abs(bars[0].high[2] - upright) < 0.02
            for u in np.linspace(inward - 0.05, outward + 0.05, 60):
                if abs(u - KERB_MAST) > 0.6:
                    seen = [ask.hit((east * u, v + side, 40), (0, 0, -1)) for side in (-0.05, 0.003, 0.05)]
                    through += any(hit is None or hit[1] != "kerb_fabric" for hit in seen)
    report.near("kerb columns, from inside the slab to 16.0 m", int(columns), 54, 0)
    report.near("kerb struts that meet their column and the fabric or cone", int(joined), 162, 0)
    report.near("places where a kerb strut shows through the top of the fabric", int(through), 0, 0)


def measure_glass(report, ask, vault):
    """Which white or concrete parts cross a glass wall: only those that stand against one, carry the vault or lie under the station roof."""
    apart, count = UPRIGHTS[:2]
    uprights = 0
    for north, k in ((n, k) for n in (1, -1) for k in range(-count, count + 1)):
        hit = ask.hit((k * apart + 0.05, north * 137, 15), (0, -north, 0))
        uprights += hit is not None and hit[1] == "cap_paint" and abs(abs(hit[0][1]) - GLASS_V - UPRIGHTS[3]) < 0.01
    report.near("uprights on the end walls, 0.15 m proud", int(uprights), 22, 0)
    panes = "clear_glass", "coated_glass", "vault_glass"
    glass = [s for s in ask.shapes if s.looks & set(panes) and s.low[2] < 32]
    crossing = 0
    for shape in ask.shapes:
        if shape.looks <= {"cap_paint", "road_deck"} and shape.low[2] < 32:
            near = [g for g in glass if (g.low <= shape.high).all() and (g.high >= shape.low).all()]
            crossing += any(shape.meets(g, *panes) for g in near)
    wanted = 28 + 22 + (4 + 1 if vault else 0)
    report.near("parts that cross glass: valley posts, uprights, the vault's posts and the station floor alone", int(crossing), wanted, 0)


def measure_ground(report, ask, decks):
    """The raised ground: pits, dark bands and piers, and the decks if they are built."""
    pits = [ask.top(east * 74, v) for east in (1, -1) for (a, b), _ in recesses() for v in (a + 0.5, b - 0.5)]
    report.near("pit floors beside the kerb, the furthest from 9.6 m", max(pits, key=lambda z: abs(z - 9.6)), 9.6, 0.05)
    bands = piers = 0
    for east in (1, -1):
        for z in (-0.4, 7.2):
            for k in range(-KERB_LAST, KERB_LAST + 1):
                hit = ask.hit((east * 78, k * KERB_PITCH + 0.3, z), (-east, 0, 0))
                piers += hit[1] == "tan_masonry" and abs(abs(hit[0][0]) - 76.97) < 0.01
                hit = ask.hit((east * 78, k * KERB_PITCH + 1.2, z), (-east, 0, 0))
                bands += hit[1] == "dark_gap" and abs(abs(hit[0][0]) - 75) < 0.01
    report.near("dark bands under the kerb sunk 2 m, places", int(bands), 116, 0)
    report.near("piers across them", int(piers), 116, 0)
    sunk = [s.low[2] for s in ask.shapes if s.low[2] < GROUND]
    report.at_most("shapes that stand in the ground: the highest foot, m", max(sunk), SKIRT + 0.001)
    levels = [("kerb slab, height", 84, 135.5, 10.6)]
    if decks:
        levels = [("road deck, height", 100, 70, 10.6), ("road deck's parapet, height", 112.85, 70, 11.7), ("plaza, height", 60, -160, 5.6)]
    for name, u, v, z in levels:
        for east in (1, -1):
            report.near(f"{name}, {'east' if east > 0 else 'west'}", ask.top(east * u, v), z, 0.1)
    if decks:
        radius = ROAD_COLUMNS[2]
        columns = [s for s in ask.within("road_deck", (-113, 113), (-131, 131), (-17, 9.6)) if abs(s.high[0] - s.low[0] - 2 * radius) < 0.1]
        report.near("columns under the road decks", len(columns), 60, 0)
        measure_floor(report, ask)


def measure_floor(report, ask):
    """The dark floor under the road decks: it covers the ground at the foot of the long walls and keeps inside the decks."""
    level, covered, edges = -7.0, [], []  # brief, "Stage 4"
    for east in (1, -1):
        for u, v in ((u, v) for u in (77.1, 80, 84, 88, 89.9) for v in np.linspace(-130.9, 130.9, 60)):
            found = ask.hit((east * u, v, 0), (0, 0, -1))
            covered.append(found is not None and found[1] == "dark_gap" and abs(found[0][2] - level) < 0.01)
        shape = ask.within("dark_gap", (east * 76.9, east * 90.1), (-131.2, 131.2), (-17, level + 0.01))
        edges += [min(113 - np.abs(s.points[:, 0]).max(), 131.05 - np.abs(s.points[:, 1]).max()) for s in shape]
    report.near("dark floor under the decks at -7.0 m, places covered of 600", sum(covered), 600, 0)
    report.near("dark floors, one a side", len(edges), 2, 0)
    report.at_least("dark floors inside the edges of the decks, m", min(edges, default=-1.0), 0.02)


def measure_vault(report, ask):
    for v in (-165, -200):
        report.near(f"vault, crown at v {v}", ask.top(0, v), 17.05, 0.1)
    above, below = ask.hit((0.01, -150.0, 18), (0, 0, 1)), ask.hit((0.01, -150.0, 19), (0, 0, -1))
    report.at_least("vault, gap to the canopy at v -150, m", above[0][2] - below[0][2], 4.0)
    for d, z in VAULT_CURVE[1:-1]:
        for side in (1, -1):
            found = ask.hit((side * d, -198.0, 30), (0, 0, -1))
            report.near(f"vault, height at u {side * d}", found[0][2], z, 0.1)
    edge = ask.near("cap_paint", v=(-228.9, -148.4), z=(8, 17.2))
    for v, half in VAULT_PLAN[1:-1]:
        found = [ask.hit((u, v, 17.5), (0, 0, -1)) for u in np.arange(0, 20, 0.05)]
        wide = 0.05 * sum(hit is not None and hit[0][2] > 8.8 for hit in found)  # the walls beside the edge end lower
        report.near(f"vault, half width at v {v}", wide, half, 0.6)
    report.near("vault, length of its white edge", np.ptp(edge[:, 1]), 80.3, 0.1)
    report.near("vault, walls under its edge", len(ask.within("tan_masonry", (-19, 19), (-213, -183), (-17, 9))), 2, 0)
    measure_beam(report, ask, "vault", (VAULT_PLAN[0][0], VAULT_CURVE[0][1]), [(way * 18.2, -198.0, 7.0) for way in (1, -1)])


def measure_beam(report, ask, name, point, sides):
    """Depth of an edge beam, square to the glass, at the southern point (v, crown) and at places beside it given by a height under it; its colour."""
    v, crown = point
    for u, w, z in [(0.01, v + 0.2, crown - 4), *sides]:
        below, above = ask.hit((u, w, z), UP), ask.hit((u, w, crown + 5), DOWN)
        slope = (ask.hit((u + 0.05, w, crown + 5), DOWN)[0][2] - ask.hit((u - 0.05, w, crown + 5), DOWN)[0][2]) / 0.1
        report.near(f"{name}, depth of its beam at u {u:.0f}", (above[0][2] - below[0][2]) / np.hypot(slope, 1), VAULT_EDGE[1], 0.05)
        report.near(f"{name}, its beam met from above and below at u {u:.0f}", int(below[1] == above[1] == "cap_paint"), 1, 0)
    triangle = ask.probe.hit(place((0.01, v + 0.2, crown + 5)), place(DOWN))[2]
    paint = next(m for m in ask.model.materials if m["name"] == "cap_paint")["pbrMetallicRoughness"]["baseColorFactor"][:3]
    shown = to_srgb(ask.model.colours[triangle].mean(0) * paint) * 255
    report.near(f"{name}, colour of its beam, furthest from #C3C5C6", float(np.abs(shown - rgb("#C3C5C6") * 255).max()), 0, 1.5)


def measure_station(report, ask):
    """The glass roof over the rail station (corrections 2 and "How it is judged", 5)."""
    for v in (-230.0, -265.0):
        report.near(f"station roof, crown at v {v}", ask.top(0, v, 8), STATION_CURVE[0][1], 0.1)
    for d, z in STATION_CURVE[1:-1]:
        for side in (1, -1):
            report.near(f"station roof, height at u {side * d}", station_top(ask, side * d, -239.03), z, 0.1)
    roof = [s for s in ask.shapes if "vault_glass" in s.looks and s.high[2] < 8]
    report.near("station roof, shapes with its glass", len(roof), 1, 0)
    report.near("station roof, its south point, v", roof[0].low[1], STATION_SOUTH[0][0], 0.25)
    report.near("station roof, half width, west and east, the furthest from 27.2", min(-roof[0].low[0], roof[0].high[0]), 27.2, 0.6)
    for v, half in (*STATION_SOUTH[1:-1], *STATION_NORTH[:-1]):
        for side in (1, -1):
            seen = [d for d in np.arange(0, 29, 0.05) if station_top(ask, side * d, v) is not None]
            report.near(f"station roof, half width at v {v}, {'east' if side > 0 else 'west'}", max(seen, default=0), half, 0.6)
    measure_beam(report, ask, "station roof", (STATION_SOUTH[0][0], STATION_CURVE[0][1]), [(way * 16, -263.9, -4) for way in (1, -1)])
    beam = ask.hit((0.01, VAULT_PLAN[0][0] + 0.2, 8), UP)
    report.near("station roof, gap to the plaza roof's beam over it, m", beam[0][2] - ask.top(0, VAULT_PLAN[0][0] + 0.2, 8), 10.2, 0.3)
    report.near("station roof, its crown under the podium's top, m", HOTEL_PODIUM[2] - roof[0].high[2], 0.07, 0.05)
    level = STATION_FLOOR[0]
    # Every metre across, for the floor's pieces are 1.4 m wide at most. Further out the roof and its beam come down to the floor: start just over it
    spots = [(u, v) for u in np.arange(-23.5, 24) for v in np.arange(-271, -214, 3.0) if station_top(ask, u, v) is not None]
    found = [ask.hit((u, v, -3 if abs(u) < 19 else level + 0.05), DOWN) for u, v in spots]
    shown = sum(hit is not None and hit[1] == "road_deck" and abs(hit[0][2] - level) < 0.01 for hit in found)
    report.near("station floor, places that show it at its height", shown, len(spots), 0)
    report.at_least("station floor, places looked at", len(spots), 200)
    back = [ask.hit((u, -218, z), (0, 1, 0)) for u, z in ((0, 0), (0, 5.2), (-12, 2), (12, 2), (-21, -4), (21, -4))]
    met = [hit[1] == "coated_glass" and abs(hit[0][1] - STATION_BACK[0][0]) < 0.01 for hit in back]
    report.near("station roof, glass wall behind it, places met of 6", sum(met), 6, 0)


def station_top(ask, u, v):
    """Height of the station roof at a place, met from above and under the plaza roof, or None beside it. Near its foot it lies under its floor."""
    seen = (ask.hit((u + 0.003, v, start), DOWN) for start in (7.5, STATION_FLOOR[0] - 0.01))
    return next((found[0][2] for found in seen if found and found[1] in ("vault_glass", "cap_paint")), None)


def measure_caps(report, ask):
    paint = ask.near("cap_paint", u=(-23, 23), z=(33, 60))
    tips = {}
    for n in range(-PAIRS, PAIRS + 1):
        for side in (1, -1):
            here = paint[(np.abs(paint[:, 1] - n * PITCH) < 0.3) & (np.abs(paint[:, 0] - side * SPIRE_U) < 0.3)]
            tips[n, side] = here[:, 2].max() if len(here) else 0.0
    for target, count in ((42.3, 22), (48.4, 8), (34.9, 4)):
        report.near(f"spires at {target} m", sum(abs(z - target) <= 0.25 for z in tips.values()), count, 0)
    for z, target in ((38.0, 4.6), (35.6, 6.7)):
        ends = [ask.hit((start, 5 * PITCH + 0.02, z), (way, 0, 0))[0][0] for start, way in ((60, -1), (0, 1))]
        report.near(f"typical cap, across at {z} m", ends[0] - ends[1], target, 0.10)
    for z, target, slack in ((32.4, 2.2, 0.10), (31.0, 2.4, 0.25)):  # the end cap and the neck of fabric under it
        ends = [ask.hit((SPIRE_U + way * 1.9, PAIRS * PITCH + 0.02, z), (-way, 0, 0)) for way in (1, -1)]
        report.near(f"end cap, across at {z} m", ends[0][0][0] - ends[1][0][0] if all(ends) else 9.0, target, slack)
    report.near("end cap, its flat top", ask.top(SPIRE_U + 0.45, PAIRS * PITCH), 33.3, 0.10)
    spire = paint[(np.abs(paint[:, 1] - PAIRS * PITCH) < 0.3) & (np.abs(paint[:, 0] - SPIRE_U) < 0.3)]
    for low, high, target in ((33.6, 34.11, 0.10), (34.11, 35, 0.08)):
        part = spire[(spire[:, 2] > low) & (spire[:, 2] <= high), 1]
        wide = np.ptp(part) if len(part) else 0.0
        report.near(f"end spire, thick from {low} to {high} m", wide, target, 0.02)
    for n, target in ((2, "coated_glass"), (5, None)):
        found = ask.hit((60, n * PITCH + 0.8, 40.7), (-1, 0, 0))
        report.near(f"ray inward at 40.7 m, n = {n}, meets {target}", int((found and found[1]) == target), 1, 0)
    measure_collars(report, ask)
    for n in (0, 1, 2, 4, 5, 7, 8):  # the dark line under a foot is low: 0.4 m down there is fabric all round
        cap = CAPS["tall" if n in TALL_PAIRS else "end" if n == PAIRS else "typical"]
        under_hood = "coated_glass" if cap.ring else "fabric"
        for name, ellipse, down, target in (
            ("0.4 m under what the fabric meets", cap.base, 0.4, "fabric"),
            ("2 cm under the hood's foot", cap.foot, 0.02, "dark_gap"),
            ("9 cm under the hood's foot", cap.foot, 0.09, under_hood),
        ):
            start = 1.0 if ellipse is cap.base and down > 0.1 else 0.3
            middle, seen = (ellipse[0] + ellipse[1]) / 2, []
            for u, v, z in cap.loop(ellipse):
                way = np.array([u - middle, v, 0]) / np.hypot(u - middle, v)
                found = ask.hit(np.array([u, n * PITCH + v + 0.01, z - down]) + start * way, -way)
                seen.append(found is not None and found[1] == target)
            report.near(f"cap n = {n}, {name}: {target}, of {SEGMENTS}", sum(seen), SEGMENTS, 0)


def measure_collars(report, ask):
    """How far the hidden foot of every cap runs down under the edge of the fabric: a deep one showed through it as dark dashes."""
    deepest = []
    for n in range(-PAIRS, PAIRS + 1):
        cap = CAPS[kind_of(abs(n))]
        for side in (1, -1):
            box = sorted((side * 16, side * 28)), (n * PITCH - 3, n * PITCH + 3), (30, 60)
            found = np.vstack([ask.near(look, *box) for look in ("dark_gap", "coated_glass")])
            deepest.append((cap.fabric_top(np.abs(found[:, 0])) - found[:, 2]).max())
    report.near("caps: the hidden foot of any, m under the fabric's edge", max(deepest), BURIED, 0.005)
    report.near("caps: the hidden foot of the shallowest, m", min(deepest), BURIED, 0.005)


def measure_kerb(report, ask):
    counts = {21.9: 0, 24.3: 0}
    for east in (1, -1):
        for v, kind in kerb_peaks():
            target = 24.3 if kind == "tall" else 21.9
            counts[target] += abs(ask.top(east * KERB_MAST + 0.1, v) - target) <= 0.25
    report.near("kerb peaks at 21.9 m, both sides", int(counts[21.9]), 46, 0)
    report.near("kerb peaks at 24.3 m, both sides", int(counts[24.3]), 8, 0)
    report.near("kerb fabric between the tall peaks, v 45.7, u 79.5", ask.top(KERB_MAST, 45.7), 17.7, 0.25)
    fronts = [ask.hit((u, v, GLASS_FRONT[2] + 0.001), (0, 0, 1)) for u in (77.3, 77.6, 77.9) for v in np.linspace(40.2, 51.8, 30)]
    report.at_least("glass front to the canopy over it, m", min((f[0][2] - GLASS_FRONT[2] for f in fronts if f), default=9.0), 0.05)
    boxes = [abs(z - 19.5) < 0.1 for z in (ask.top(76.5, v) for v in np.linspace(131.6, 141, 9))]
    report.near("northern plant box clear of the last kerb peak", sum(boxes), 9, 0)


BLOCK_LEVELS = [
    ("flat roof", 45, 9, 15.7), ("cross link", 58, 46, 15.6), ("shed ridge", 49.65, 9, 20.4),
        ("shed foot", 65.9, 9, 15.9),
    ("plant box", 72, 46, 19.25), ("northern plant box", 72, 139, 19.5), ("lower roof", 74, -18, 14.7), ("opening", 74, -7, PIT_FLOOR),
    ("plant deck", 44.5, 124, 17.4), ("corner block", 78, -135, 16.1), ("parapet", 58, -138.55, 16.4), ("entrance box", 81.5, -92, 13.8),
    ("east wing", 20, 200, 11.05), ("west wing", -20, 200, 11.05), ("wing edge", 33.15, 200, 11.3), ("spine", 0, 200, 15.9),
        ("spine edge", 7.5, 200, 17.7),
    ("cross block", 14, 242, 22.15), ("cross block, middle", 0, 242, 24.3), ("cross block's eastern well", 14.75, 246, 19.9),
        ("cross block's western well", -14.75, 246, 19.9), ("rim beside the wells", 14.75, 247.8, 22.15), ("bridge", 0, 251, 22.1),
        ("low deck, west", -26, 229, 4.95),
    ("western strip", -13, 229, 11.05), ("east deck", 50, 250, 5.05), ("side deck", 45, 154, 4.6), ("grey box", 62, 243, 7.4),
]  # fmt: skip  # brief, "Measured checks", and the dossier's tables


def measure_blocks(report, ask):
    for name, u, v, z in BLOCK_LEVELS:
        start = 16.5 if name == "entrance box" else 60.0  # that one stands under the canopy
        report.size(f"{name}, height", ask.top(u, v, start), z)
    walls = [((u, v, -16.45), way) for u, v, way in (
        (120, 0, (-1, 0, 0)), (-120, 0, (1, 0, 0)), (0, -170, (0, 1, 0)), (50, -170, (0, 1, 0)), (72, -170, (0, 1, 0)), (72, 170, (0, -1, 0)),
        (0, 280, (0, -1, 0)), (-60, 200, (1, 0, 0)), (60, 200, (-1, 0, 0)), (100, 250, (-1, 0, 0)), (-26, 280, (0, -1, 0)), (45, 180, (0, -1, 0)),
    )]  # fmt: skip
    report.near("outside walls met 5 cm above the skirt's foot", sum(ask.hit(*w) is not None for w in walls), len(walls), 0)


def measure_materials(report, model, vault):
    named = {m["name"]: m for m in model.materials}
    for name, _, roughness, reflection in (look for key, look in MATERIALS.items() if vault or key != "vault"):
        paint = named[name]["pbrMetallicRoughness"]
        specular = named[name].get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), roughness, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], reflection, 0.01)
    strong = [name for name, made in named.items() if chroma(made["pbrMetallicRoughness"].get("baseColorFactor", (1, 1, 1))[:3]) > 8]
    report.near("materials with C* over 8, tan_masonry alone", int(strong == ["tan_masonry"]), 1, 0)


def glass_looks(vault):
    """The materials of the glass: the vault has one of its own."""
    return {"clear_glass", "coated_glass"} | ({"vault_glass"} if vault else set())


def measure_images(report, model, vault):
    """Size and weight of each image, and which materials carry one, or places on one."""
    report.near("images", len(model.images), len(IMAGES), 0)
    for found, size in zip(model.json["images"], model.images):
        wanted, weight = IMAGES[found["name"]]
        report.near(f"{found['name']}: {wanted[0]} by {wanted[1]} px", int(tuple(size) == wanted), 1, 0)
        report.at_most(f"{found['name']}: KB", model.json["bufferViews"][found["bufferView"]]["byteLength"] / 1000, weight)
    drawn = {m["name"] for m in model.materials if "baseColorTexture" in m["pbrMetallicRoughness"]}
    wanted = {"fabric", "panel", "flat_roof"} | glass_looks(vault)
    report.near("materials with an image: fabric, panel, flat_roof and the glass alone", int(drawn == wanted), 1, 0)
    report.near("normal maps", sum("normalTexture" in m for m in model.materials), 0, 0)
    parts = [part for mesh in model.json["meshes"] for part in mesh["primitives"]]
    placed = {model.materials[part["material"]]["name"] for part in parts if "TEXCOORD_0" in part["attributes"]}
    report.near("materials with texture coordinates: those and kerb_fabric alone", int(placed == wanted | {"kerb_fabric"}), 1, 0)


# A wall or roof with a pattern: material, strip or "panel", the way its bays follow (0 u, 1 v), a box in u (either side), v and height,
# the width of a bay (brief), and the length of the shortest wall there, on which a whole number of bays has to fit
PATTERNS = {
    "clerestory": ("clear_glass", "hall", 1, (33.45, 33.55), (-136, 136), (15.7, 31), 2.29, 272),
    "south end wall": ("clear_glass", "hall", 0, (0, 33.5), (-136.05, -135.95), (5.5, 25.2), 3.05, 67),
    "north end wall": ("clear_glass", "hall", 0, (0, 33.5), (135.95, 136.05), (10.9, 25.2), 3.05, 67),
    "south side glass": ("clear_glass", "side", 0, (35, 66), (-138.75, -138.65), (5.6, 15.9), 2.25, 31),
    "north side glass": ("clear_glass", "side", 0, (35, 66), (138.45, 138.55), (5.6, 15.9), 2.25, 31),
    "south corner glass": ("clear_glass", "corner", 0, (66, 79), (-139.45, -139.35), (5.6, 16.1), 2.25, 13),
    "corner glass towards the kerb": ("clear_glass", "corner", 1, (78.95, 79.05), (-139.4, 141.8), (5.6, 16.1), 2.25, 8.4),
    "kerb front": ("clear_glass", "kerb", 1, (77.45, 77.55), (-131, 131), (10.6, 15.7), 3.0, 262),
    "glass front": ("clear_glass", "kerb", 1, (77.95, 78.05), (-52, 52), (10.6, 17.5), 3.0, 12),
    "wings": ("coated_glass", "wing", 1, (33.25, 33.35), (138.6, 253), (6, 11), 2.4, 84.8),
    "spine": ("coated_glass", "wing", 1, (7.65, 7.75), (136, 237), (11.05, 17.4), 2.4, 101),
    "cross block": ("coated_glass", "wing", 1, (17.75, 17.85), (237, 248), (6, 21.85), 2.4, 11),
    "bridge": ("coated_glass", "wing", 1, (9.95, 10.05), (247.85, 253.1), (11, 21.8), 2.4, 5.1),
    "bridge, north end": ("coated_glass", "wing", 0, (0, 10), (253.0, 253.1), (11, 21.8), 2.4, 20),
    "plant boxes": ("panel", "panel", 0, (66, 77), (-138.05, -137.95), (16.1, 19.25), 6.0, None),
    "sheds towards the tents": ("panel", "panel", 1, (49.55, 49.65), (-132.6, 132.6), (15.1, 20.4), 6.0, None),
}


def slopes(ask, triangles):
    """How the place on the image changes per metre over each triangle: two directions in u, v and height for each."""
    p, spots = ask.points.reshape(-1, 3, 3)[triangles], ask.places[triangles]
    found = [np.linalg.pinv(a[1:] - a[0]) @ (b[1:] - b[0]) for a, b in zip(p, spots)]
    return np.array(found).reshape(-1, 3, 2).transpose(0, 2, 1)


def patch(ask, material, u, v, z):
    """The triangles of one material inside a box given for either side of the building."""
    points = ask.points.reshape(-1, 3, 3)
    one_side = (points[:, :, 0] > -1e-3).all(1) | (points[:, :, 0] < 1e-3).all(1)
    low, high = np.array([u, v, z]).T
    folded = np.where([True, False, False], np.abs(points), points)
    inside = ((folded >= low - 1e-3) & (folded <= high + 1e-3)).all((1, 2))
    return np.flatnonzero(inside & one_side & (ask.named[::3] == material))


def measure_patterns(report, ask, vault):
    """Scale and direction of every pattern on a wall or roof, read from the faces, and that each face keeps to its own strip."""
    for name, (material, look, way, u, v, z, bay, length) in PATTERNS.items():
        found, strip = patch(ask, material, u, v, z), STRIPS.get(look)
        report.at_least(f"{name}: faces", len(found), 2)
        if not len(found):
            continue
        along, up = slopes(ask, found).transpose(1, 0, 2)
        steep = np.linalg.norm(along, axis=1)
        wide = 1 / steep / (strip.bays if strip else 1)
        stretch = max(0.02, bay / 2 / length) if length else 0.001
        report.near(f"{name}: width of a bay, the furthest from {bay} m", max(wide, key=lambda w: abs(w - bay)), bay, stretch * bay)
        report.at_least(f"{name}: bays follow the wall", (np.abs(along[:, way]) / steep).min(), 0.9999)
        tall = up[:, 2] / (strip.a_metre / TRIM_SHEET[1] if strip else 1 / PANEL_TILE[1])
        report.near(f"{name}: height on the image against the true one", tall[np.argmax(np.abs(tall - 1))], 1, 0.001)
        if strip:
            rows = ask.places[found][:, :, 1] * TRIM_SHEET[1]
            report.at_most(f"{name}: pixels under its strip", strip.base - rows.min(), GUTTER / 2)
            report.at_most(f"{name}: pixels over its strip", rows.max() - strip.base - strip.high, strip.spare)
    measure_rings(report, ask)
    if vault:
        measure_vault_bars(report, ask)
    for name, looks in STRIPS_OF.items():
        faces = ask.places[ask.named[::3] == name]
        at_home = [STRIPS[look].holds(faces, GUTTER / 2, STRIPS[look].spare) for look in looks]
        report.near(f"faces of {name} that lie on no strip of its own", int((~np.any(at_home, axis=0)).sum()), 0, 0)
    spread = [np.ptp(ask.places[on_strip(ask, name)], axis=1) for name in PLAIN_SPOTS]
    report.at_most("faces on a plain spot: the widest, as a share of the sheet", max(float(s.max()) for s in spread if len(s)), 0)
    sheds = patch(ask, "flat_roof", (49.55, 66.25), (-132.6, 132.6), (15.8, 20.45))
    slopes_down = [t for t in sheds if np.ptp(ask.points.reshape(-1, 3, 3)[t][:, 2]) > 1]
    report.near("shed roofs: faces, all on the plain roof's spot", int(on_strip(ask, "plain white")[slopes_down].sum()), len(slopes_down), 0)
    report.at_least("shed roofs: faces on their slopes", len(slopes_down), 12)
    measure_shrunk(report, ask)


STRIPS_OF = {
    "flat_roof": ("plain white",),
    "clear_glass": ("hall", "side", "corner", "kerb", "plain clear"),
    "coated_glass": ("wing", "ring"),
    "vault_glass": ("vault", "plain vault"),
}


def lightness(linear):
    """L* of linear colours."""
    light = np.asarray(linear) @ [0.2126, 0.7152, 0.0722]
    return np.where(light > 0.008856, 116 * np.cbrt(light) - 16, 903.3 * light)


def shrunk(sheet, strip, by):
    """The colours along the middle of a strip as the renderer reads them from afar, off the sheet shrunk by a factor, and what they should be."""
    high, width = sheet.shape[:2]
    small = sheet.reshape(high // by, by, width // by, by, 3).mean((1, 3))  # the stored numbers are averaged, as a graphics card does
    middle = strip.base + strip.high / 2
    at = middle / by - 0.5
    row, share = int(np.floor(at)), at % 1
    seen = small[row] * (1 - share) + small[(row + 1) % len(small)] * share
    own = sheet[int(middle)].reshape(width // by, by, 3).mean(1)
    return to_linear(seen), to_linear(own)


def measure_shrunk(report, ask):
    """Whether the narrow strips keep their colour from afar, by day and by night, and how bright the rings are then."""
    pictures = {image["name"]: ask.model.picture(i) for i, image in enumerate(ask.model.json["images"]) if "trim" in image["name"]}
    for sheet, names in (("terminal_trim", ("vault", "ring")), ("terminal_trim_glow", ("vault", "ring", "kerb glow"))):
        for name, by in ((name, by) for name in names for by in (8, 16)):
            seen, own = shrunk(pictures[sheet], STRIPS[name], by)
            report.at_most(f"{sheet}, {name} at 1/{by}: furthest from its own colour, L*", float(np.abs(lightness(seen) - lightness(own)).max()), 4)
    for by in (8, 16, 32):
        seen = shrunk(pictures["terminal_trim_glow"], STRIPS["ring"], by)[0].mean(0)
        report.at_least(f"night, rings at 1/{by}, bars and panes together, L*", float(lightness(seen)), 46)


def measure_rings(report, ask):
    """The rings' panes, which follow a curve."""
    points, uvs, ring = ask.points.reshape(-1, 3, 3), ask.places, STRIPS["ring"]
    for n in TALL_PAIRS:
        near = patch(ask, "coated_glass", (16, 28), (n * PITCH - 3, n * PITCH + 3), (39.6, 42))
        near = near[points[near][:, 0, 0] > 0]
        count = np.ptp(uvs[near][:, :, 0]) * ring.bays
        report.near(f"ring n = {n}: panes round it, a whole number", count - round(count), 0, 0.001)
        around = sum(np.linalg.norm(a - b) for p in points[near] for a, b in zip(p, np.roll(p, 1, 0)) if max(a[2], b[2]) < 39.61)
        report.near(f"ring n = {n}: width of a pane at its foot, m", around / count, ring.bay, 0.02)


def measure_vault_bars(report, ask):
    points, uvs, vault = ask.points.reshape(-1, 3, 3), ask.places, STRIPS["vault"]
    in_strip = np.abs(uvs[:, :, 1] * TRIM_SHEET[1] - vault.base - vault.high / 2).max(1) < 0.1
    top = np.flatnonzero((ask.named[::3] == "vault_glass") & in_strip)
    along = slopes(ask, top)[:, 0]
    steep = np.linalg.norm(along, axis=1)
    report.near("vault: metres round the curve from bar to bar", np.mean(1 / steep) / vault.bays, vault.bay, 0.03)
    report.at_most("vault: slant of its bars against v", np.max(np.abs(along[:, 1]) / steep), 0.02)
    crown = np.abs(points[top][:, :, 0]) < 1e-6
    report.at_most("vault: the crown's distance from a bar, m", np.abs(uvs[top][:, :, 0][crown]).max() * vault.bays * vault.bay, 0.001)


class Light:
    """What the finished file gives off at night, read from its glow images."""

    def __init__(self, ask):
        self.ask, model = ask, ask.model
        self.sheets, drawn = {}, {}
        for made in model.materials:
            if "emissiveTexture" in made:
                source = model.json["textures"][made["emissiveTexture"]["index"]]["source"]
                self.sheets[made["name"]] = drawn.setdefault(source, to_linear(model.picture(source)))

    def at(self, start, way):
        """The light, linear, of the first face seen from a place given in u, v and height, and the material's name."""
        found = self.ask.probe.hit(place(start), place(way))
        if found is None:
            return np.zeros(3), None
        point, name, triangle = found
        if name not in self.sheets:
            return np.zeros(3), name
        a, b, c = self.ask.model.corners[triangle]
        share = np.linalg.lstsq(np.column_stack([b - a, c - a]), point - a, rcond=None)[0]
        spots = self.ask.places[triangle]
        spot = spots[0] + share @ (spots[1:] - spots[0])
        sheet = self.sheets[name]
        size = np.array(sheet.shape[1::-1])
        pixel = np.floor((np.clip(spot, 0, 1) if name == "fabric" else spot % 1) * size).astype(int)
        return sheet[min(pixel[1], size[1] - 1), min(pixel[0], size[0] - 1)], name

    def brightest(self, starts, way):
        """The brightest of several places, so that a seam or a bar on one of them does not count."""
        return max((self.at(start, way)[0] for start in starts), key=lambda light: light.sum())


DOWN, UP = (0, 0, -1), (0, 0, 1)


def near_light(report, name, light, target, slack=0.06):
    """Each of three numbers beside its target, within a share of the target's strongest."""
    worst = int(np.argmax(np.abs(np.subtract(light, target))))
    report.near(f"night, {name}, {('red', 'green', 'blue')[worst]}", light[worst], target[worst], slack * max(target))


def measure_light(report, ask, choice):
    """The brief's night levels, read off the finished file by rays."""
    light = Light(ask)
    wanted = {"fabric", "kerb_fabric"} | glass_looks(choice.vault)
    report.near("materials that give light: fabric, kerb_fabric and the glass alone", int(set(light.sheets) == wanted), 1, 0)
    plain = [m["name"] for m in ask.model.materials if "emissiveTexture" not in m and max(m.get("emissiveFactor", (0, 0, 0))) > 0]
    report.near("materials that give light without an image", len(plain), 0, 0)
    fabric = next(m for m in ask.model.materials if m["name"] == "fabric")
    kinds = [fabric["pbrMetallicRoughness"]["baseColorTexture"], fabric["emissiveTexture"]]
    wraps = [ask.model.json["samplers"][ask.model.json["textures"][k["index"]]["sampler"]].get("wrapS", 10497) for k in kinds]
    report.near("fabric: colour mirrored and glow held past the sheet's edge", int(wraps == [33648, 33071]), 1, 0)
    measure_roof_light(report, light, choice.roof)
    measure_kerb_light(report, light)
    measure_glass_light(report, light, choice)


def measure_roof_light(report, light, roof):
    _, foot, under_cap, pale = ROOF_LIGHT[roof]
    line, share = np.arange(3.0, 8.0, 0.4), DARK_LINES if pale else 1.0
    beside = lambda u, v, way: light.brightest([(u, v + way * (0.7 + 0.1 * k), 60) for k in range(8)], DOWN)
    for side, end in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        where = f"{'east' if side > 0 else 'west'} {'north' if end > 0 else 'south'}"
        mast = end * 5 * PITCH
        near_light(report, f"fabric at the foot, {where}", light.brightest([(side * 32, mast + dv, 60) for dv in line], DOWN), foot)
        lowest = min(light.ask.top(side * 26.2, mast + 0.7 + 0.1 * k) for k in range(8))  # the brightest of the places read is the lowest
        fade = (lowest - ROOF_FADE[0]) / (ROOF_FADE[1] - ROOF_FADE[0])
        near_light(report, f"fabric close under a cap, {where}", beside(side * 26.2, mast, 1), foot + fade * np.subtract(under_cap, foot), 0.12)
        for name, tent in (("triangle", 5), ("triangle on a tall tent", 2)) if pale else ():
            spots = [(side * u, end * tent * PITCH + dv, 60) for u in np.arange(35.5, 38.6, 0.25) for dv in (0.4, 0.6, 0.8)]
            near_light(report, f"{name}, {where}", light.brightest(spots, DOWN), pale)
        for name, v, way in (("ridge seam", mast, 1), ("valley cable", mast + BAY, 1)):
            seam, fabric = light.at((side * 30, v, 60), DOWN)[0], beside(side * 30, v, way)
            report.near(f"night, {name} against the fabric beside it, {where}", seam.sum() / fabric.sum(), share, 0.05 if pale else 0.08)
        near = light.brightest([(side * 20, end * v, 60) for v in (137.3, 137.5, 137.7)], DOWN)
        near_light(report, f"end canopy beside the glass, {where}", near, CANOPY_LIGHT[0] * np.array(foot), 0.25)
        far = [light.at((side * u, end * v, 60), DOWN) for u in np.arange(1, 40, 3.0) for v in np.arange(145, 159, 1.5)]
        report.at_most(f"night, end canopy beyond the end masts, {where}", max(float(found.max()) for found, name in far if name == "fabric"), 0.001)


def measure_kerb_light(report, light):
    for side in (1, -1):
        where = "east" if side > 0 else "west"
        near_light(report, f"kerb canopy from below at a column, {where}", light.at((side * KERB_MAST, 0.6, 15.5), UP)[0], KERB_LIGHT, 0.08)
        third = np.array(KERB_LIGHT) / 3
        near_light(report, f"kerb canopy from below half way between two, {where}", light.at((side * KERB_MAST, KERB_HALF, 12), UP)[0], third, 0.08)
        near_light(
            report, f"kerb canopy's top beside the cone, {where}", light.at((side * KERB_MAST, 0.5, 40), DOWN)[0], np.array(KERB_LIGHT) * 0.10, 0.08
        )
        far = light.brightest([(side * u, v, 40) for u in (77.5, 79.5, 82, 85, 87) for v in (2.5, 3.5, 4.5)], DOWN)
        report.at_most(f"night, kerb canopy's top beyond 2 m, {where}", far.max(), 0.001)


def measure_glass_light(report, light, choice):
    hall = np.array(ROOF_LIGHT[choice.roof][0])
    level = lambda z: 0.40 * (0.65 + 0.35 * z / 19.25)  # by height over the foot of the strip (brief)
    for side in (1, -1):
        panes = [(side * 45, 5 * PITCH + dv, 17.2) for dv in np.arange(-3, 3, 0.35)]
        near_light(report, f"clerestory 1.5 m up, {'east' if side > 0 else 'west'}", light.brightest(panes, (-side, 0, 0)), level(1.5) * hall)
    for way, foot in ((-1, SOUTH_FOOT), (1, WING_TOP)):
        panes = [(u, way * 140, foot + 7.2) for u in np.arange(19, 25, 0.35)]
        near_light(report, f"end wall 7.2 m up, {'north' if way > 0 else 'south'}", light.brightest(panes, (0, -way, 0)), level(7.2) * hall)
    rings = [(60, 2 * PITCH + dv, 40.7) for dv in np.arange(-1, 1, 0.07)]
    near_light(report, "rings of the tall caps", light.brightest(rings, (-1, 0, 0)), 0.35 * hall)
    report.at_most("night, bars of the rings", min(light.at(start, (-1, 0, 0))[0].max() for start in rings), 0.03)
    if choice.vault:
        near_light(report, "vault from above", light.brightest([(u, -200, 30) for u in np.arange(1, 5, 0.4)], DOWN), 0.15 * np.array(NEUTRAL))
    sheet = light.sheets["clear_glass"]
    for name, bands, target, slack in (
        ("side", LIT["side"][3], 0.85, 0.05),
        ("corner", LIT["corner"][3], 0.85, 0.05),
        ("wing", LIT["wing"][3], 0.906, 0.005),
    ):
        strip, shares = STRIPS[name], []
        for low, top, _ in bands:
            rows = sheet[strip.base + int(low * strip.a_metre) + 6 : strip.base + int(top * strip.a_metre) - 6].max((0, 2))
            shares.append((rows.reshape(strip.bays, -1).max(1) > 0).mean())
        report.near(f"night, {name} glass, share of its bays lit", float(np.mean(shares)), target, slack)
    side = STRIPS["side"]
    black = sheet[side.base + int(3.9 * side.a_metre) : side.base + int(5.6 * side.a_metre)]
    report.at_most("night, black bands of the side glass", float(black.max()), 0)
    dark = [sheet[s.base : s.base + s.high, s.columns].max() for s in (STRIPS[name] for name in ("kerb", "plain clear", "plain white"))]
    report.at_most("night, strips that give no light: the kerb's glass and the plain ones", float(max(dark)), 0)
    lone = light.ask.points.reshape(-1, 3, 3)[on_strip(light.ask, "plain vault") & np.isin(light.ask.named[::3], tuple(STRIPS_OF))]
    report.near("faces on the vault's lit underside that are not the vault's", int((lone[:, :, 1].max(1) > -148).sum()) if len(lone) else 0, 0, 0)
    measure_dark_parts(report, light)
    measure_wing_ribbons(report, light)
    measure_bridge_light(report, light)


def measure_dark_parts(report, light):
    """Roofs, sheds and the kerb front, which give no light."""
    for name, starts, way in (
        ("shed roofs", [(u, v, 60) for u in (-60, 60) for v in (-90, 0, 90)], DOWN),
        ("flat roofs", [(u, v, 60) for u in (-45, -20, 20, 45) for v in (9, 190) if abs(u) > 40 or v > 150], DOWN),
        ("kerb front", [(side * 78.6, v, 12.3) for side in (1, -1) for v in np.arange(-129, 130, 1.1)], None),
    ):
        found = [light.at(start, way or (-np.sign(start[0]), 0, 0)) for start in starts]
        report.at_most(f"night, light from the {name}", max(float(light_.max()) for light_, _ in found), 0)


def measure_wing_ribbons(report, light):
    """The strip of the wing glass: its light at the brightest, and the dark line at the head of each of the three whole storeys."""
    strip = STRIPS["wing"]
    sheet = light.sheets["coated_glass"][strip.base : strip.base + strip.high]
    near_light(report, "wing glass at its brightest", sheet.reshape(-1, 3).max(0), 0.22 * np.array(NEUTRAL))
    lines = [sheet[int(np.ceil(low * strip.a_metre)) : int((low + 0.5) * strip.a_metre)].max() for low in (2.7, 5.9, 9.1)]
    report.at_most("night, dark line 0.5 m high between the wing's storeys", float(max(lines)), 0)


def measure_bridge_light(report, light):
    """The bridge's north end, which faces the tower: wing glass, lit like the wing."""
    panes = [light.at((u, 260, BRIDGE[1] + z), (0, -1, 0)) for u in np.arange(-8.75, 9, 2.5) for z in (2.4, 7.2, 10.3)]
    report.near("bridge, north end: places that show wing glass, of 24", sum(name == "coated_glass" for _, name in panes), 24, 0)
    report.near("night, bridge's north end: share of its panes lit", float(np.mean([shine.max() > 0.05 for shine, _ in panes])), 0.917, 0.01)
    report.at_most("night, bridge's north end: its brightest pane", max(float(shine.max()) for shine, _ in panes), 0.23)


def on_strip(ask, name):
    """Which triangles lie on one strip of the trim sheet."""
    return STRIPS[name].holds(ask.places)


def measure_hotel(path, out):
    """The hotel's own checks, in the terminal's u and v, which its file is built in."""
    model, middle = glb.Glb(path), sum(HOTEL_V) / 2
    report, ask = measure.Report(), Measure(model)
    top = ask.top
    measure.standard(report, model, 5_000, megabytes=0.40, images=4, side=1024, materials=len(HOTEL_MATERIALS))
    low, high = ask.points.min(0), ask.points.max(0)
    for name, value, target in (("west", low[0], -96.5), ("east", high[0], 96.5), ("top", high[2], 43.95), ("foot", low[2], SKIRT)):
        report.size(f"hotel, bounding box, {name}", value, target)
    for u, z in HOTEL_ROOF[:-1]:
        for side in (1, -1):
            report.near(f"hotel, roof at u {side * u}", top(side * u, middle), z, 0.25)
    report.near("hotel, raised edge over the roof at u 40", top(40, HOTEL_V[0] + 0.6) - top(40, middle), 1.05, 0.1)
    for face, way in zip(HOTEL_V, (1, -1)):
        report.near(f"hotel, long face at v {face}", ask.hit((40, middle - way * 20, 25), (0, way, 0))[0][1], face, 0.1)
    for z, u in ((14.0, 83.4), (22.0, 87.0), (40.3, 96.4)):
        for side in (1, -1):
            report.size(
                f"hotel, end wall at {z} m, {'east' if side > 0 else 'west'}", ask.hit((side * 120, middle + 0.3, z), (-side, 0, 0))[0][0], side * u
            )
    report.near("hotel, underside", ask.hit((10, middle + 0.3, 7), UP)[0][2], HOTEL_FOOT, 0.05)
    report.near("hotel, podium", top(77.9, HOTEL_V[0] - 4.3), HOTEL_PODIUM[2], 0.1)
    report.near("hotel, ledge beside the plaza", top(50, -187.0), HOTEL_LEDGES[2][1], 0.1)
    light = Light(ask)
    report.near("hotel, materials that give light: its glass alone", int(set(light.sheets) == {"hotel_glass", "hotel_end_glass"}), 1, 0)
    measure_hotel_ends(report, ask, light)
    measure_hotel_reflections(report, model)
    for face, way in (("south", 1), ("north", -1)):
        rooms = hotel_windows(light, middle - 20 * way, way)
        report.at_most(f"hotel, brightest window at night, {face}", float(rooms.max()), 0.80)
        report.note(f"hotel, share of its {face} face's windows that are lit", round(float((rooms > 0.05).mean()), 3))
        report.near(f"hotel, blocks of 5 by 5 rooms that come back on its {face} face", blocks_again(rooms > 0.05, 5), 0, 0)
    report.write(out)
    return report


def measure_hotel_ends(report, ask, light):
    """The end walls' grid, how far it stands proud, and their rooms at night (corrections 1)."""
    north, windows = HOTEL_V[1], HOTEL_WINDOW[0] + HOTEL_WINDOW[1] / 2 + HOTEL_STOREY * np.arange(HOTEL_END_ROWS)
    middles = np.cumsum(HOTEL_END_BAYS) - np.array(HOTEL_END_BAYS) / 2
    lean = 1 / np.hypot(1, end_wall(1.0) - end_wall(0.0))  # metres square to the wall for a metre along the ground
    for east, name in ((1, "east"), (-1, "west")):
        proud = lambda s, z, way=east: (way * ask.hit((way * 120, north - s, z), (-way, 0, 0))[0][0] - end_wall(z)) * lean
        across = np.array([proud(s, windows[4]) for s in np.arange(0.005, 21.2, 0.01)]) > 0.02
        up = np.array([proud(middles[2], z) for z in np.arange(HOTEL_BAND + 0.005, 40.4, 0.01)]) > 0.05
        runs = lambda seen: int((np.diff(seen.astype(int)) == 1).sum() + seen[0])
        report.near(f"hotel, {name} end wall, uprights and posts", runs(across), len(HOTEL_END_BAYS) + 1, 0)
        report.near(f"hotel, {name} end wall, rails", runs(up), 2 * HOTEL_END_ROWS + 1, 0)
        report.near(f"hotel, {name} end wall, width of all uprights and posts, m", across.sum() * 0.01, 1.2, 0.05)
        report.near(f"hotel, {name} end wall, height of all rails, m", up.sum() * 0.01, 19 * 0.15, 0.1)
        for part, s, z, target in (("an upright", 9.5, windows[4], 0.10), ("a post", 21.0, windows[4], 0.10), ("a rail", 8.0, 13.19, 0.15)):
            report.near(f"hotel, {name} end wall, {part} stands proud, m", proud(s, z), target, 0.01)
        seen = [[light.at((east * 120, north - s, z), (-east, 0, 0)) for s in middles] for z in windows]
        rooms = np.array([[shine.max() for shine, _ in row] for row in seen])
        report.near(f"hotel, {name} end wall, windows that show its glass", sum(look == "hotel_end_glass" for row in seen for _, look in row), 63, 0)
        report.near(f"hotel, {name} end wall, share of its windows lit", float((rooms > 0.05).mean()), HOTEL_LIT[0], 0.02)
        report.at_most(f"hotel, {name} end wall, brightest window at night", float(rooms.max()), 0.55)
        top = [light.at((east * 120, north - s, z), (-east, 0, 0))[0].max() for s in middles for z in (38.9, 40.0)]
        report.at_most(f"hotel, {name} end wall, light of its top row", float(max(top)), 0)


def measure_hotel_reflections(report, model):
    """What KHR_materials_specular holds for each material: the exporter writes a strength over 1 into the colour, and leaves out a plain 1."""
    named = {m["name"]: m for m in model.materials}
    for key, (name, _, _, strength) in HOTEL_MATERIALS.items():
        held = named[name].get("extensions", {}).get("KHR_materials_specular", {})
        tint = np.multiply(HOTEL_END_TINT if key == "end" else (1, 1, 1), max(strength, 1))
        missed = np.abs(np.subtract(held.get("specularColorFactor", (1, 1, 1)), tint)).max()
        report.near(f"{name}: reflection, its weight", held.get("specularFactor", 1), min(strength, 1), 0.001)
        report.near(f"{name}: reflection, furthest from its colour", float(missed), 0, 0.01)


def hotel_windows(light, v, way):
    """The light of every room of a long face, one row a storey from the lowest and one column a bay of 3 m, seen from a line beside it."""
    heights = HOTEL_WINDOW[0] + HOTEL_WINDOW[1] / 2 + HOTEL_STOREY * np.arange(9)
    return np.array([[light.at((u + 0.4, v, z), (0, way, 0))[0].max() for u in np.arange(-93, 94, HOTEL_BAY)] for z in heights])


def blocks_again(lit, size):
    """How many square blocks of rooms are lit like an earlier one, or like its mirror image. Blocks with under four lit rooms do not count."""
    seen, again = set(), 0
    for row in range(lit.shape[0] - size + 1):
        for column in range(lit.shape[1] - size + 1):
            block_ = lit[row : row + size, column : column + size]
            if block_.sum() >= 4:
                again += block_.tobytes() in seen or block_[:, ::-1].tobytes() in seen
                seen.add(block_.tobytes())
    return again


def chroma(linear):
    """C* of a linear colour, under D65."""
    xyz = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]) @ np.asarray(linear, float) / (0.9505, 1.0, 1.089)
    x, y, z = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return float(np.hypot(500 * (x - y), 200 * (y - z)))


def measure_terminal(path, out, choice):
    model, decks, vault = glb.Glb(path), choice.ground == "decks", choice.vault
    report, ask = measure.Report(), Measure(model)
    measure.standard(report, model, 150_000, materials=12)
    report.at_most(f"file size with {choice.ground}, MB", model.bytes / 1e6, FILE_MB[choice.ground])
    measure_images(report, model, vault)
    measure_patterns(report, ask, vault)
    measure_box(report, ask, decks, vault)
    measure_roof(report, ask)
    measure_edges(report, ask)
    measure_anchors(report, ask)
    measure_ties(report, ask)
    measure_tips(report, ask)
    measure_caps(report, ask)
    measure_kerb(report, ask)
    measure_supports(report, ask)
    measure_glass(report, ask, vault)
    measure_ground(report, ask, decks)
    if vault:
        measure_vault(report, ask)
        measure_station(report, ask)
    measure_blocks(report, ask)
    measure_materials(report, model, vault)
    measure_light(report, ask, choice)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


MORNING, NOON, WEST = (bearing(130), 40), (bearing(180), 50), (bearing(250), 35)
AERIAL = {**views.photo((-389.8, 1156.2, 118.3), -78.14, 1.26, 0.88, 11202, (4413, 1949)), "shift": (-0.2109, -0.2605)}
CAB = (1453, 0.3, 85.0)
VIEWS = {
    "1_south_east": {**views.photo((-884.1, -1173.9, 0.2), 54.55, 3.15, 0.09, 3775 * 2, (2048, 842)), "light": (bearing(120), 30), "hotel": True},
    "2_west_air": {**AERIAL, "light": WEST, "hotel": True},
    "3_from_hotel": {**views.photo((-192.75, -70.1, 34.6), 19.26, -19.84, -1.15, 3436 / 2, (2016, 1512)), "light": WEST},
    "4_south_canopy": {**views.photo((-192, -70.9, 34.2), 45.1, 1.5, 0.6, 3442 / 2, (2016, 1512)), "light": WEST},
    "5_long_side": {**views.photo((59.7, 294.8, 4.6), -91.79, -0.52, -0.12, 12111 / 2, (2861, 1197)), "shift": (0.0397, 0.3209), "light": WEST},
    "6_south": {"eye": (-900, 0, 20), "target": (0, 0, 20), "view": 20, "size": (1600, 700), "light": NOON, "hotel": True},
    "7_cab_60": {"eye": CAB, "target": (0, 0, 25), "view": 60, "size": (1920, 1080), "light": MORNING, "hotel": True},
    "7_cab_15": {"eye": CAB, "target": (0, 0, 25), "view": 15, "size": (1920, 1080), "light": MORNING, "hotel": True},
    "8_west_low": {"eye": (40, 330, 5), "target": (0, 80, 5), "view": 60, "size": (1920, 1080), "light": WEST},
    "9_north_end": {"eye": (420, 150, 40), "target": (190, 0, 10), "view": 40, "size": (1600, 1000), "light": (bearing(300), 35)},
    "10_plan": {"eye": (46, 0, 400), "yaw": 0, "pitch": -90, "flat": 460, "size": (1840, 1840), "light": NOON},
    "11_across_090": {"at": (90, 3000, 10), "target": (0, 0, 20), "view": 15, "size": (1920, 500), "silhouette": True},
    "11_across_000": {"at": (0, 3000, 10), "target": (0, 0, 20), "view": 15, "size": (1920, 500), "silhouette": True},
    "12_caps_close": {"eye": (70, -75, 48), "target": (45, -22, 38), "view": 45, "size": (1600, 1100), "light": MORNING},
    "13_edge_close": {"eye": (20, -100, 34), "target": (45, -45, 19), "view": 50, "size": (1600, 1100), "light": MORNING},
    "14_kerb_close": {"eye": (75, 125, 20), "target": (45, 82, 18), "view": 55, "size": (1600, 1100), "light": WEST},
    "15_kerb_end": {"eye": (175, 118, 24), "target": (130, 76, 15), "view": 50, "size": (1600, 1100), "light": WEST},
    "16_wing_join": {"eye": (215, -60, 42), "target": (150, 0, 16), "view": 50, "size": (1600, 1100), "light": MORNING},
    "17_under_south": {"eye": (-190, 45, 9), "target": (-140, 5, 16), "view": 60, "size": (1600, 1100), "light": WEST},
    "19_end_corner": {"eye": (-163, -58, 20), "target": (-147, -39, 15.5), "view": 45, "size": (1600, 1100), "light": MORNING},
    "20_end_cap": {"eye": (-162, -36, 35.5), "target": (-146.3, -22.4, 31.5), "view": 32, "size": (1600, 1100), "light": MORNING},
    "23_north_west_corner": {"eye": (185, 75, 14), "target": (146, 54, 9), "view": 50, "size": (1600, 1100), "light": WEST},
    "24_vault_from_south": {"eye": (-262, -14, 22), "target": (-190, 0, 11), "view": 45, "size": (1600, 1100), "light": NOON},
    "25_corner_tie": {"eye": (-166, -66, 13), "target": (-146, -57, 10.5), "view": 70, "size": (1600, 1100), "light": MORNING},
    "26_southern_tip": {"eye": (-184, -39, 11), "target": (-160, -23, 9.5), "view": 50, "size": (1600, 1100), "light": MORNING},
    "27_kerb_struts": {"eye": (18, -92, 12.5), "target": (30, -80, 17), "view": 70, "size": (1600, 1100), "light": MORNING},
    "28_under_kerb": {"eye": (45, -125, -3), "target": (15, -77, 5), "view": 60, "size": (1600, 1100), "light": MORNING},
    "29_vault_feet": {"eye": (-168, 40, 6), "target": (-178, 12, 11), "view": 65, "size": (1600, 1100), "light": WEST},
    "21_wells": {"eye": (285, -45, 48), "target": (246, 0, 21), "view": 45, "size": (1600, 1100), "light": MORNING},
    "22_valley_post": {"eye": (114, 47, 19.2), "target": (99, 34, 18.6), "view": 60, "size": (1600, 1100), "light": WEST},
    "30_hotel_west": {"eye": (-245, 150, 26), "target": (-200, 80, 20), "view": 60, "size": (1600, 1100), "light": WEST, "hotel": True},
    "31_hotel_north": {"eye": (-150, 62, 12), "target": (-195, 14, 14), "view": 70, "size": (1600, 1100), "light": MORNING, "hotel": True},
    # The cameras of the first look in the app, solved from its stills
    "41_look_cab": {"eye": CAB, "target": (0, 0, 29), "view": 15, "size": (1916, 980), "light": (bearing(180), 27), "hotel": True},
    "42_look_hotel": {"eye": (-259.5, 190.1, 20.1), "yaw": -69.0, "pitch": -1.7, "size": (1916, 980), "light": (bearing(235), 40), "hotel": True},
    "43_look_air": {
        **{"eye": (-365.0, 1401.7, 132.5), "yaw": -76.2, "pitch": -4.75, "view": 17.1, "size": (1916, 980)},
        **{"light": (bearing(235), 40), "hotel": True},
    },
    "44_look_bridge": {"eye": (285.1, 44.9, 29.9), "yaw": -127.9, "pitch": -15.6, "view": 50.1, "size": (1916, 980), "light": NOON},
    "45_look_300": {"eye": (0, 300.3, 13.4), "yaw": -90, "pitch": 0.2, "size": (1916, 980), "light": WEST, "hotel": True},
    # The approval cameras of the hotel's corrections, and the two glass roofs
    "51_app_close": {"eye": (-350.0, 330.1, 75.0), "yaw": -65.2, "pitch": -8.7, "view": 42, "size": (1920, 1080), "light": NOON, "hotel": True},
    "52_app_other": {"eye": (-490.0, -189.9, 45.0), "yaw": 33.2, "pitch": -3.5, "view": 45, "size": (1920, 1080), "light": NOON, "hotel": True},
    "53_app_card": {"eye": (-429.9, 480.1, 95.0), "yaw": -47.6, "pitch": -7.6, "view": 49, "size": (1920, 1080), "light": NOON, "hotel": True},
    "54_station_south": {"eye": (-330, 14, GROUND + 1.7), "target": (-240, 0, 1), "view": 50, "size": (1600, 900), "light": WEST, "hotel": True},
    "55_roofs_plan": {"eye": (-232, 0, 300), "yaw": 0, "pitch": -90, "flat": 130, "size": (1600, 1000), "light": NOON, "hotel": True},
    "56_station_foot": {"eye": (-262, 48, 2), "target": (-240, 22, -6), "view": 50, "size": (1600, 1000), "light": WEST, "hotel": True},
    "57_station_wall": {"eye": (-240, 42, 4), "target": (-214, 14, 0), "view": 50, "size": (1600, 1000), "light": WEST, "hotel": True},
    "58_end_close": {"eye": (-222, 124, 30), "target": (-206, 90, 27), "view": 45, "size": (1600, 1200), "light": WEST, "hotel": True},
    "18_roof_low_sun": {"eye": (100, 160, 60), "target": (60, 0, 28), "view": 50, "size": (1600, 1100), "light": (bearing(265), 9)},
}
for name in (
    "3_from_hotel",
    "5_long_side",
    "7_cab_60",
    "7_cab_15",
    "8_west_low",
    "9_north_end",
    "12_caps_close",
    "14_kerb_close",
    "4_south_canopy",
    "41_look_cab",
    "42_look_hotel",
    "43_look_air",
    "44_look_bridge",
    "45_look_300",
    "51_app_close",
):
    VIEWS[f"{name}_night"] = {**VIEWS[name], "night": True}
for name in ("1_south_east", "2_west_air", "10_plan"):
    VIEWS[f"0_outline_{name}"] = {**VIEWS[name], "silhouette": True, "hotel": False, "overcast": True, "exposure": 0}  # an even sky behind it


# The owner's stills: for each choice its sides, the one recommended first, and two views, the second from the tower's cab
SIDES = {
    "1a": Choice(roof="amber", hotel=True, ground="decks", vault=True),
}
SIDES |= {
    **{"1b": replace(SIDES["1a"], roof="neutral"), "1c": replace(SIDES["1a"], roof="plain")},
    **{"2a": SIDES["1a"], "2b": replace(SIDES["1a"], hotel=False)},
    **{"3a": SIDES["1a"], "3b": replace(SIDES["1a"], ground="recess")},
    **{"4a": SIDES["1a"], "4b": replace(SIDES["1a"], vault=False)},
}
CHOICE_VIEWS = {
    "1": (("5_long_side_night", (1600, 669)), ("7_cab_15_night", (1600, 900))),
    "2": (("6_south", (1600, 700)), ("7_cab_15", (1600, 900))),
    "3": (("8_west_low", (1600, 900)), ("7_cab_15", (1600, 900))),
    "4": (("4_south_canopy", (1600, 1200)), ("7_cab_15", (1600, 900))),
}
# way/348668321 as OSM draws it, u and v, and the height the app is taken to give its 14 storeys of 3 m (S)
HOTEL_BOX = ((-97.0, -186.7), (-97.3, -210.8), (-87.7, -210.8), (85.0, -207.0), (93.5, -207.0), (93.5, -186.4), (-87.6, -186.4)), 42.0


def set_scene(folder):
    """Loads the models of one folder into an empty scene, with a plain ground. Returns that and the hotel, or OSM's plain box in its place."""
    views.clear_scene()
    views.load(folder / ENTRY["modelFile"])
    land = views.ground(height=GROUND)
    views.settings()
    if not (folder / HOTEL_ENTRY["modelFile"]).exists():
        outline, tall = HOTEL_BOX
        return land, [views.block("hotel box", [tuple(place((u, v, 0))[:2]) for u, v in outline], GROUND + tall, foot=GROUND)]
    before = set(bpy.data.objects)
    views.load(folder / HOTEL_ENTRY["modelFile"])
    return land, [item for item in bpy.data.objects if item not in before]


def draw_view(scene, path, view):
    land, beside = scene
    # White fabric shows none of its shape at full exposure. By night the stills take the app's tone curve, which darkens dim warm light.
    view = {"exposure": 0.0 if view.get("night") else -1.0} | view
    if "at" in view:
        view["eye"] = views.at(*view["at"], AXIS)
    land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
    for item in beside:
        item.hide_render = not view.get("hotel")
    bpy.context.scene.view_settings.view_transform = "Khronos PBR Neutral" if view.get("night") else "Standard"
    views.still(path, view, NOON)


def render(out, wanted):
    scene = set_scene(out)
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        draw_view(scene, out / f"{name}.png", VIEWS[name])


# ================================================================ the mod folder
ENTRY = {
    "id": "jeppesen-terminal",
    "modelFile": "jeppesen-terminal.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": -GROUND, "rotation": AXIS},
    "replaces": ["relation/4428836", "way/589135822", "way/348668325"],
}


HOTEL_ENTRY = {
    "id": "westin-hotel",
    "modelFile": "westin-hotel.glb",
    "scale": 1,
    "position": ENTRY["position"],
    "replaces": ["way/348668321"],
}


def make(choice, out, *, build_anew=True):
    """Builds, exports and measures one side of every choice into a folder. Returns the names of the measures that failed."""
    out.mkdir(parents=True, exist_ok=True)
    path, beside = out / ENTRY["modelFile"], out / HOTEL_ENTRY["modelFile"]
    if build_anew:
        views.clear_scene()
        glb.export([build(choice)], path)
        glb.slim(path, [MATERIALS[key][0] for key in NO_IMAGE])
        beside.unlink(missing_ok=True)
        if choice.hotel:
            views.clear_scene()
            glb.export([build_hotel()], beside)
            glb.slim(beside, [name for key, (name, *_) in HOTEL_MATERIALS.items() if key not in ("facade", "end")])
    reports = [measure_terminal(path, out / "jeppesen_terminal_measures.json", choice)]
    if choice.hotel:
        reports.append(measure_hotel(beside, out / "westin_hotel_measures.json"))
    return [row["measure"] for report in reports for row in report.failed]


def show_choices(out):
    """Every side of the four choices from the same cameras. Sides that are the same model share one build."""
    failed, built = [], {}
    for name, choice in SIDES.items():
        built.setdefault(choice, []).append(name)
    for choice, names in built.items():
        failed += [f"{names[0]}: {measure}" for measure in make(choice, out / names[0])]
        scene = set_scene(out / names[0])
        for name in names:
            for tail, (view, size) in zip(("", "-cab"), CHOICE_VIEWS[name[0]]):
                draw_view(scene, out / f"{name}{tail}.png", VIEWS[view] | {"size": size})
    return failed


def install(out):
    folder = REPO / "scenery" / "KDEN"
    manifest.install(folder, "KDEN", out / ENTRY["modelFile"], ENTRY)
    if HOTEL:
        manifest.install(folder, "KDEN", out / HOTEL_ENTRY["modelFile"], HOTEL_ENTRY)
    else:
        manifest.remove(folder, HOTEL_ENTRY)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--choices", action="store_true", help="both sides of all four choices, with the owner's stills")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLBs already in --out")
    parser.add_argument("--roof", choices=tuple(ROOF_LIGHT), default=ROOF_GLOW, help="choice 1 for this run alone")
    parser.add_argument("--no-hotel", dest="hotel", action="store_false", default=HOTEL, help="choice 2 for this run alone")
    parser.add_argument("--ground", choices=("recess", "decks"), default=DECKS, help="choice 3 for this run alone")
    parser.add_argument("--no-vault", dest="vault", action="store_false", default=VAULT, help="choice 4 for this run alone")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    choice, out = Choice(wanted.roof, wanted.hotel, wanted.ground, wanted.vault), wanted.out.resolve()
    if wanted.install and choice != Choice():
        raise SystemExit("not installed: change the switch at the top of the script to install the other side of a choice")
    failed = show_choices(out) if wanted.choices else make(choice, out, build_anew=not wanted.no_build)
    if wanted.views:
        render(out, wanted.views.split(","))
    if failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(failed))
    if wanted.install:
        if failed:
            raise SystemExit("not installed: a measure failed")
        install(out)


if __name__ == "__main__":
    main()
