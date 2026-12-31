"""KOAK Oakland Aviation Museum: the hangar with the bowed roof on Earhart Road, and the Short Solent flying boat beside it.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/koak/aviation_museum.py -- --out .tmp/scenery/koak

    --out DIR      where the GLB, aviation_museum_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --install      copy the GLB to scenery/KOAK and put its entry in the manifest
    --no-build     measure and render the GLB already in --out
    --break a,b    build it wrong on purpose, to see checks fail: the names are in BREAKS

How it is put together: the hangar is one closed shape, from the bow to the skirt, with the dormer in it and its windows as flush
cells of its walls. Under the roof light it has a shaft, so that no roof runs on inside another; the wall at the step belongs to it
too. The roof light, the low east end and the flue are closed shapes that end inside it. The Solent is built
by functions of its own, in distances from its nose: hull, wings, tail, engines, blades and wheels are skins drawn over a
formula, with windows and paint as flush cells of the skin. The GLB is then read back from disk and measured.

Four images, all drawn here: the ribs of the walls as relief and in the walls' colour, the seams of the roof, and one sheet with every
kind of window on it. Frames and bars under 0.10 m are drawn on that sheet, each window with its own part of it.

Axes: metres, Z up. The origin is the middle of the hangar's outline at ground level, 37.7331816, -122.2121917. +X (u) points to
compass bearing 69.9, along the hangar to the road, and +Y (v) to 339.9.

Sources in the comments: "brief" is docs/modelling/briefs/koak-north-field.md. L is lidar, M measured on solved photos, F read off
photos, N aerial photos, S settled in the brief without a source, "chosen" a choice made here.
"""

import argparse
import math
import sys
from collections.abc import Callable
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, ball, ground_shade, inside, normalised, to_object
from common.shell import DOWN, UP, Shell, rectangle, wall

# ---------------------------------------------------------------- where it stands
LATITUDE, LONGITUDE, AXIS = 37.7331816, -122.2121917, 69.9  # the origin, and the bearing of +X (L)
VERSION = "1.3.1"  # of the airport, once the museum stands in it (brief, "Version")
SKIRT = -5.0  # brief
# Whatever ends inside another shape goes on down to a foot of its own, so that no two lie in one plane (chosen).
LIGHT_FOOT, END_FOOT, FLUE_FOOT = -4.90, -4.95, -4.75
SUNK = 0.03  # how far a shape goes on into the one it meets (brief)

# ---------------------------------------------------------------- the hangar: v and height of its roof (L)
BOW = (
    (-4.6, 3.27), (-3, 3.68), (-1, 4.22), (1, 4.75), (2, 5.12), (3, 5.60), (4, 6.09), (5, 6.45), (6, 6.78), (7, 7.02), (8, 7.21), (9, 7.35),
    (10, 7.42), (11, 7.47), (12, 7.41), (13, 7.33), (14, 7.20), (15, 7.02), (16, 6.78), (17, 6.45), (18, 6.09), (19, 5.63), (20, 5.18),
    (21, 4.81), (22, 4.55), (24, 4.01), (26.6, 3.36),
)  # fmt: skip
CREASES = (1, 21)  # v where the skirts begin (brief)
WEST, STEP_U, EAST = -46.1, 0.93, 39.7  # u of the west gable, of the step, and of the bow's end at the low block (L)
SOUTH, CUT_V, NORTH = -4.45, 1.2, 26.5  # v of the western south wall, of the eastern one, and of the north wall (L)
EAVE_LINE, SOFFIT_RISE = 0.15, 0.05  # the dark line under the eaves (brief), and how far their underside rises to the wall (chosen)
# the dark edge of the west gable (M in M3, 13 px where 0.20 gave 15); under this height its wall holds the openings (chosen)
GABLE_BAND, GABLE_LOW = 0.17, 3.0
DORMER_U, DORMER_TOP, DORMER_FALL = (10.4, 29.4), 7.43, 0.245  # the roof falls inward, per metre (L)
DORMER_WHITE = 4.4  # brief
LIGHT = {"plan": ((-39.8, -5.6), (8.85, 13.15)), "ridge": (11.0, 9.55), "slope": 0.65 / 2.15}  # roof light: 8.90 at its eaves (L)
LIGHT_IN, LIGHT_EDGE = 0.12, 0.08  # how far its walls stand in from the roof's edge, and that edge's depth (F)
END = {"plan": ((39.62, 48.6), (-4.8, 26.7)), "ridge": (44.3, 4.60), "slope": 0.19}  # low east end (L)
END_WALLS = ((EAST - SUNK, 48.5), (SOUTH, NORTH + SUNK))  # L
STEP_WALL, STEP_TOP = (0.0, STEP_U), 5.32  # at the step a wall stands over both skirts, with a level top (L; the southern one in M4 too)
FLUE, FLUE_WIDE, FLUE_CAP, FLUE_TOP = (-44.6, 7.45), 0.28, 0.40, 8.70  # M
SKYLIGHTS, SKYLIGHT, SKYLIGHT_V = (3.7, 9.3, 14.9, 20.6, 26.4, 31.8, 37.4), (3.2, 1.8), 17.7  # N
SKYLIGHT_PALE, SKYLIGHT_DIM = 1.12, (4, 5)  # how much lighter than the roof they are, and which two are darker, 0.80 (N)

# ---------------------------------------------------------------- openings
FRAME, BAR = 0.08, 0.045  # the dark frame round a window, and the bars between its panes (M, 1722 px over 33 m)
WINDOW_Z = (1.25, 2.90)  # M
POST_TONE = 0.47  # the wide posts between three windows are as dark as the frames drawn beside them (M in M2)
TRIPLE_WIDE, SINGLE_WIDE = 1.42, 1.4  # M
SOUTH_SINGLES = (-38.8, -35.75, -33.35, -30.6, -21.0, -18.3, -15.7, -6.6, -4.0, -0.7)  # middles: M, the last six F
SOUTH_TRIPLES = (((-45.53, -43.96), (-43.74, -42.21), (-41.99, -40.48)), (-28.4, -23.7), (-13.6, -9.0))  # M, M, F
CURTAINED = (-44.78, -43.0, -41.3, -38.8, -35.75, -18.3, -4.0)  # middles of the windows with curtains: M in M2, the last two S
EAST_WINDOWS, END_WINDOWS, END_DOOR = (32.8, 36.3), (42.0, 46.5), ((7.5, 8.5), 2.1)  # S
GABLE_WINDOW, GABLE_WIDE = ((-2.2, -0.95), (1.1, 2.9)), ((3.6, 5.6), (1.7, 2.5))  # M
GABLE_DOORS = (((6.4, 7.5), 2.45), ((9.5, 12.5), 2.4))  # M, F
DORMER_WINDOWS, DORMER_WINDOW_Z = [(12.8 + 2.4 * k, 14.8 + 2.4 * k) for k in range(6)], (2.7, 4.0)  # M, S
SIDE_DOOR = ((8.8, 11.9), 4.3)  # a dark opening beside the leaves, half of it under the dormer (M in M4, 0.3 m; not in the brief)
LEAVES, LEAF_TOP, LEAF_JOINT, LEAF_TONE = np.linspace(12.5, 27.5, 5), 2.55, 0.06, 0.85  # S
# The roof light, from its east end: three windows and a blue-green sheet, six times (M in M4; the north side S)
LIGHT_PANE_Z, LIGHT_PANE, LIGHT_POST, LIGHT_FROM, LIGHT_RUN, LIGHT_RUNS = (7.50, 8.60), 1.45, 0.15, -6.10, 5.55, 6
LIGHT_SHEET = (4.85, 5.50)  # where in each run the sheet stands
DOWN_IN = -99.0  # an opening at the ground runs on to the foot of the skirt

# ---------------------------------------------------------------- the Solent: x back from the nose, b to starboard, h over the ground
NOSE, HEADING = (-43.96, -23.28), 46.5  # where the nose stands, and the turn of the hull's line from +u (L)
STEP_X = 9.5  # where the bottom steps up (M)
HULL_END = 26.7
TOP = (  # L, and M in M2 and M3: the windscreen's rise is short, from x 3.5 to 4.1
    (0, 3.12), (0.06, 3.36), (0.3, 3.70), (0.6, 3.93), (1, 4.18), (1.5, 4.38), (2, 4.55), (2.7, 4.69), (3.3, 4.76), (3.5, 4.78), (3.72, 5.08),
    (4.0, 5.37), (4.5, 5.49), (5.2, 5.60), (6, 5.71), (7, 5.77), (8, 5.79), (10, 5.72), (11.5, 5.68), (13, 5.60), (14.5, 5.55), (16, 5.50),
    (18, 5.44), (20, 5.38), (22, 5.35), (25, 5.25), (HULL_END, 5.0),
)  # fmt: skip
# The top without the windscreen's rise: the sides follow this line, or the rise would press a dent into them.
DECK = (*(p for p in TOP if p[0] < 3), (3.3, 4.76), (4, 5.00), (5, 5.44), (6, 5.67), (7, 5.77), *(p for p in TOP if p[0] > 7))
SCREEN_WIDE = 0.97  # where the rise fades out, from the axis
# The bow's section. It is widest at the edge of the bottom, half as wide as this (L, and M in M2), and narrows all the way up:
CHINE = (
    (0, 0.0), (0.06, 0.36), (0.3, 0.66), (0.6, 0.89), (1, 1.09), (1.5, 1.22), (2, 1.33), (2.7, 1.46), (3.5, 1.57), (5, 1.65), (7, 1.70),
    (9.5, 1.70), (14.5, 1.68), (17, 1.63),
)  # fmt: skip
# the powers of the oval over it, 2 for a round one: upward, and across (fitted to the lidar's returns)
RISE = ((0, 0.80), (1.5, 0.77), (3, 0.70), (4.5, 0.81), (6, 1.08), (7, 1.40), (17, 1.45))
ROUND = ((0, 2.4), (1.5, 2.8), (3, 3.45), (4.5, 3.8), (6, 4.0), (17, 3.95))
AFT = ((12.5, 1.66), (15, 1.60), (17, 1.52), (19, 1.40), (22, 1.10), (25, 0.65), (HULL_END, 0.25))  # half width of the stern's section (L)
CHANGE = (12.5, 17)  # between these the bow's section turns into the stern's
# The keel (M in M2 and M4, 0.15 m): 0.59 m over the ground at its lowest, which with the published height of 10.45 m gives the fin's 11.04.
KEEL = (
    (0, 3.08), (0.06, 2.85), (0.5, 2.15), (1, 1.72), (2, 1.22), (3, 0.97), (4, 0.82), (5.5, 0.68), (7.5, 0.60), (STEP_X, 0.59), (STEP_X + 0.04, 0.90),
    (14.5, 0.94), (16.5, 0.96), (18.6, 1.02), (20.5, 1.20), (20.85, 1.75), (21.1, 2.50), (21.85, 2.86), (23.2, 3.20), (25.4, 3.72), (26.4, 4.20),
    (26.7, 4.6),
)  # fmt: skip
# The blue line, on the edge of the bottom: L to x 7, where the lidar's lowest returns on the sides lie; behind it M in M4.
BLUE = (
    (0, 3.1), (0.06, 3.05), (0.5, 2.68), (1, 2.35), (2, 2.01), (3, 1.80), (4, 1.66), (5, 1.51), (6, 1.40), (7, 1.36), (STEP_X, 1.30),
    (STEP_X + 0.3, 1.52), (10.2, 1.70), (11.1, 1.80), (12.5, 1.82), (15, 1.74), (17.7, 1.56),
)  # fmt: skip
BLUE_END = 20.5  # where the blue line meets the keel, at the end of the bottom (M)
BILGE = ((0, 1.0), (STEP_X, 1.0), (12.5, 0.85), (15, 0.65), (17.7, 0.38), (BLUE_END, 0.0))  # width of the bottom, in parts of the hull's (chosen)
WIDEST, WIDE_AT = 0.58, (12.5, 17, 20, 23, 25, HULL_END)  # how far up the stern's sides begin to close, and where that is taken (chosen, on L)
HULL_ROWS = (0, 0.06, 0.12, 0.2, 0.3, 0.45, 0.6, 0.8, 1, 1.25, 1.5, 1.75, 2, 2.35, 2.7, 3, 3.3, 3.5, 3.6, 3.72, 3.86, 4, 4.2, 4.5, 5, 5.5, 6, 7, 8)
HULL_ROWS += (STEP_X, STEP_X + 0.04, STEP_X + 0.3, 10.2, 11.1, 12.5, 13.5, 14.5, 16, 17, 17.7, 19.3, BLUE_END, 20.85, 21.1, 21.85, 23.2)
HULL_ROWS += (24.3, 25.4, 26.2, HULL_END, HULL_END + 0.02)  # the last one closes the stern
SCREEN_BAR = 0.04  # M in M2: 2.5 to 3.8 px where 0.07 m gave 6 to 7
SCREEN = (  # the windscreen's bars from the axis to starboard: foot and head, as x and the distance b from the axis or the height h (M)
    ((3.50, "b", 0.0), (3.93, "b", 0.0)), ((3.53, "b", 0.40), (3.95, "b", 0.22)), ((3.84, "h", 4.79), (4.07, "h", 5.29)),
    ((4.32, "h", 4.75), (4.46, "h", 5.29)), ((4.88, "h", 4.74), (4.94, "h", 5.28)),
)  # fmt: skip
# Between the second bar and the third the windscreen's foot dips to here, or the rise would show under it as a hump.
SCREEN_DIP = (3.65, "h", 4.79)
SCREEN_RAIL, SCREEN_RAILED = 0.78, (0, 1, 6, 7)  # a level bar parts the outer panes at this part of their height (M in M2 and M4)
PORTS = (  # height, width and height of a window (M in M4, port side, 0.15 m), and the middles (brief, M)
    (2.72, (0.60, 0.38), (3.9, 4.7, 6.1, 6.9)), (2.88, (0.26, 0.46), (8.7,)), (2.80, (0.42, 0.40), (10.4, 11.3)),
    (3.27, (0.30, 0.50), (13.1, 14.1, 14.6, 15.1, 15.6)), (4.80, (0.40, 0.36), (5.9, 17.1, 17.8, 19.2, 19.9)),
    (3.32, (0.16, 0.45), (1.95,)),  # M in M2, on the starboard side
)  # fmt: skip
# the dark opening on top of the nose, h 3.71 to 4.07: its starboard half as x and the distance from the axis (M in M2)
NOSE_OPENING = ((0.40, 0.25), (0.55, 0.28), (0.73, 0.28), (0.80, 0.15), (0.82, 0.0))

WING_B = (1.6, 5.8, 8.5, 10, 12, 14, 15.5, 16.5, 17.0, 17.15, 17.25)
WING = {  # outline and top L, thickness F; the last two but one round the tip off (chosen)
    "front": (7.7, 8.1, 8.5, 8.8, 9.0, 9.3, 9.7, 10.1, 10.62, 10.86, 11.2),
    "rear": (13.6, 13.6, 13.35, 13.3, 13.05, 12.9, 12.6, 12.2, 11.80, 11.56, 11.2),
    "top": (5.44, 5.46, 5.47, 5.48, 5.50, 5.52, 5.51, 5.50, 5.46, 5.43, 5.40),
    "edge": (4.10, 4.28, 4.45, 4.60, 4.75, 4.85, 4.98, 5.10, 5.26, 5.33, 5.40),
    "thick": (1.05, 0.95, 0.85, 0.80, 0.68, 0.55, 0.45, 0.35, 0.22, 0.13, 0.0),
}
WING_ROOT, WING_ROWS = 0.6, (0.6, 1.6, 4.1, 5.8, 8.1, 10, 12, 14, 15.5, 16.1, 16.5, 16.8, 17.0, 17.09, 17.15, 17.21, 17.25)
WING_FALL = 1.42  # how the top falls behind its highest point, a quarter back (chosen, on the lidar's profiles)
TAIL_B = (0.5, 4.5, 5.8, 6.3, 6.5, 6.6)
TAIL = {  # L, thickness F
    "front": (22.5, 23.3, 23.62, 23.78, 23.95, 24.4),
    "rear": (25.55, 25.3, 25.1, 24.98, 24.86, 24.4),
    "top": (4.95, 5.19, 5.24, 5.26, 5.26, 5.20),
    "edge": (4.82, 5.08, 5.15, 5.18, 5.19, 5.20),
    "thick": (0.30, 0.22, 0.17, 0.13, 0.09, 0.0),
}
TAIL_ROOT, TAIL_ROWS = 0.15, (0.15, 0.5, 2.5, 4.5, 5.8, 6.3, 6.5, 6.6)
FIN = (  # front edge x and h, rear edge x and h, thickness: from inside the hull to the top (front L, rear M in M3, thickness F)
    (17.6, 5.28, 26.45, 4.86, 0.30), (18.5, 5.50, 26.56, 5.00, 0.35), (20.7, 6.0, 26.50, 5.70, 0.35), (22.0, 6.7, 26.42, 6.50, 0.34),
    (22.8, 7.5, 26.34, 7.40, 0.32), (23.15, 8.4, 26.24, 8.40, 0.28), (23.4, 9.2, 26.12, 9.30, 0.24), (23.65, 9.95, 25.98, 10.0, 0.20),
    (23.9, 10.6, 25.74, 10.52, 0.17), (24.12, 10.86, 25.35, 10.82, 0.13), (24.31, 10.98, 25.0, 10.98, 0.09), (24.65, 11.04, 24.65, 11.04, 0.0),
)  # fmt: skip
# b, and how much farther back the outer ones begin (L, and M in all three photos); M in M2 and M4, 0.1 m
ENGINES, ENGINE_H = {4.1: 0.0, 8.1: 0.45}, 5.30
COWL = ((6.35, 0.0), (6.35, 0.47), (6.13, 0.51), (6.10, 0.54), (6.15, 0.58), (6.35, 0.62))  # x and radius: the dark front (M in M2, 0.05 m)
# x, height of the middle, radius
NACELLE = ((6.35, 5.30, 0.62), (6.6, 5.30, 0.70), (6.9, 5.30, 0.75), (7.4, 5.30, 0.75), (8.2, 5.26, 0.71), (9.2, 5.18, 0.60), (10.5, 4.90, 0.34))
# The air scoop on each engine: front, end of its level top and tail as x; underside, top and the tail's top; width (M in M2; top L too)
SCOOP_X, SCOOP_H, SCOOP_WIDE = (6.35, 6.95, 7.55), (5.80, 6.15, 5.95), 0.36
SCOOP_MOUTH = (0.26, (5.985, 6.115))  # its width, and from and to
HUB = ((5.50, 0.0), (5.51, 0.08), (5.60, 0.13), (6.0, 0.13), (6.40, 0.13), (6.40, 0.0))  # x and radius
PROPELLER_X, BLADES = 5.75, 4  # M
BLADE_TURNS = {8.1: 0, 4.1: 20, -4.1: 20, -8.1: 35}  # degrees to starboard of upright (S; the last M, on two photos)
# Distance from the hub, and width: 1.70 long (M in M2, six pairs of opposite tips, 1.66 to 1.81), 0.28 wide (brief); the outline chosen.
BLADE = ((0.06, 0.10), (0.3, 0.13), (0.65, 0.24), (1.0, 0.28), (1.33, 0.27), (1.48, 0.25), (1.58, 0.22), (1.66, 0.15), (1.70, 0.0))
BLADE_THICK, BLADE_PITCH = 0.06, (45, 20)  # brief; degrees at the hub and at the tip (chosen)
TIP_BLUE, TIP_RED = 1.58, (1.33, 1.48)  # 0.12 m of blue and 0.15 of red (brief), with white between them (M)
STRUT, STRUT_WIDE = ((8.2, 1.70, 4.75), (7.1, 1.90, 0.36)), 0.25  # from inside the wing's root to the axle (M in M2 and M4 together)
WHEEL_X, WHEEL_B, WHEEL_APART, WHEEL, WHEEL_WIDE = 7.1, 1.90, 0.35, 0.5, 0.35  # M in M2 and M4 together; radius and width: brief
TROLLEY, TROLLEY_TOP, TROLLEY_WHEEL, TROLLEY_WIDE = 18.5, 1.45, 0.25, 0.16  # brief; chosen
WHEEL_FOOT, WHEEL_FLAT = -0.6, 0.76  # brief; how deep in parts of its radius a wheel stays round before it runs on into the ground

# ---------------------------------------------------------------- paints: base colour, roughness and reflection (brief)
PAINTS = {
    "gable_metal": ("#C6C7C6", 0.55, 1),
    # The first paints of roofs, Solent and darks came out too light in the app: 63, 82, 70 and 11 L* where 60, 74, 66 and 10 are the most.
    "roof_metal": ("#B5B4AF", 0.88, 1),  # the pale roof lights' colour, since no tone may go over 1: the roof is toned down from it
    "roof_white": ("#CECFCD", 0.90, 1),
    "light_teal": ("#87A1AA", 0.75, 1),
    "trim_dark": ("#6B7274", 0.75, 1),
    "glass": ("#161C20", 0.15, 0.3),
    "solent_white": ("#CFD0CE", 0.88, 1),
    "solent_blue": ("#5D7FA4", 0.60, 1),
    "tip_red": ("#9C5853", 0.60, 1),
    "engine_dark": ("#2D3034", 0.85, 0.3),
    "dark_gap": ("#363839", 0.90, 0.3),
}
GLASS_TINT = 1 / 0.3  # gives glass seen square on the reflection back that the 0.3 above takes from it (brief)
GLASS_HEAD, BARS, CURTAIN = "#2A3338", "#4A4E50", "#646766"  # look guide, section 4; the curtain's from the film, M in M2
CURTAIN_TOP, CURTAIN_FOLD = 1.0, 0.18  # over the whole height (M in M2); how much darker a fold's valley is (chosen)

# ---------------------------------------------------------------- images: pixels, metres
IMAGE, DRAWN = 512, ("gable_metal", "roof_metal", "glass")  # and the materials that read one
RIBS, RIBS_WIDE = 16, 1.22  # brief
RIB_SLOPE, RIB_SHADE = 0.40, 0.16  # how steep their sides are (at 0.25 they were too faint beside M2 and M3); how much darker the groove is (brief)
RIB_SPOT = (0.25 / RIBS, 0.5)  # the crest of a rib, where the relief is flat and the paint has its full tone
SEAMS, SEAMS_WIDE, SEAM_WIDE, SEAM = 4, 4.20, 0.03, 0.92  # brief
SEAM_SPOT = (0.5 / SEAMS, 0.5)  # between two seams
ROOF_SHEETS, ROOF_STREAK = (0.985, 1.0, 0.97, 0.99), 0.015  # tones of the sheets between seams, and of streaks down the slope: 1 L* (chosen)
WALL_SHEET, WALL_TONES = 2.44, (1.0, 0.985, 0.97, 0.955, 0.94)  # the long walls' tones from sheet to sheet, 1.5 L* apart at most (chosen)
SHEET = {  # the sheet of windows: from and to in pixels, size in metres, panes across and up, whether it has curtains
    "plain": ((0, 0, 170, 176), (1.40, 1.65), (4, 3), False),
    "curtain": ((170, 0, 340, 176), (1.40, 1.65), (4, 3), True),
    "gable": ((340, 0, 512, 176), (1.25, 1.80), (3, 3), False),
    "wide": ((0, 176, 170, 336), (2.0, 0.80), (4, 2), False),
    "dormer": ((170, 176, 340, 336), (2.0, 1.30), (1, 1), False),
    "light": ((340, 176, 512, 336), (1.45, 1.10), None, False),
    "port": ((0, 336, 512, 400), (0.60, 0.40), None, False),
    "screen": ((0, 400, 512, 512), None, None, False),
}
rng = np.random.default_rng(579)
BREAKS = {
    "skirts": "runs the bow's skirts straight from v 5 and 17 to the eaves",
    "turn": "turns the Solent to 0 degrees",
    "floats": "hangs a float under each wing",
}


# ================================================================ looks
def look(material, tone=1.0, uv=None):
    """What a face of common/shell.py looks like. Without uv it lies on one spot of its picture."""
    return material, lambda p: tone, False, uv or (lambda p, middle, axis: (0.5, 0.5)), ()


def ribbed(tone=1.0):
    """Ribbed sheet, whose ribs stand upright whichever way the wall runs."""
    return look("gable_metal", tone, lambda p, middle, axis: (p[axis] / RIBS_WIDE, p[2] / RIBS_WIDE))


METAL, WHITE, DARK, GAP, TEAL = ribbed(), look("roof_white"), look("trim_dark"), look("dark_gap"), look("light_teal")
FLAT, POST = look("gable_metal", 1.0, lambda p, middle, axis: RIB_SPOT), look("trim_dark", POST_TONE)
ROOF = look("roof_metal", 1 / SKYLIGHT_PALE, lambda p, middle, axis: (p[0] / SEAMS_WIDE, p[1] / SEAMS_WIDE))


def flat_ground(u):
    return 0.0


def on_sheet(kind, part):
    """A place on the sheet of windows, from its parts of the width and the height of one window."""
    x0, y0, x1, y1 = SHEET[kind][0]
    return (x0 + part[0] * (x1 - x0)) / IMAGE, (y0 + part[1] * (y1 - y0)) / IMAGE


def window(span, levels, kind):
    """The flush cell of a window between two places and two heights: glass with its frame and bars drawn on it."""
    (a, b), (foot, head) = span, levels
    return *span, *levels, look("glass", 1.0, lambda p, middle, axis: on_sheet(kind, ((p[axis] - a) / (b - a), (p[2] - foot) / (head - foot))))


def small_paned(span):
    middle = sum(span) / 2
    return window(span, WINDOW_Z, "curtain" if any(abs(middle - place) < 0.1 for place in CURTAINED) else "plain")


def single(middle):
    return small_paned((middle - SINGLE_WIDE / 2, middle + SINGLE_WIDE / 2))


def triple(group):
    """Three windows side by side with dark posts between them. group holds their places, or the two ends of the row."""
    if not isinstance(group[0], tuple):
        step = (group[1] - group[0] - TRIPLE_WIDE) / 2
        group = [(group[0] + k * step, group[0] + k * step + TRIPLE_WIDE) for k in range(3)]
    return [(group[0][0], group[-1][1], *WINDOW_Z, POST), *map(small_paned, group)]


def wall_sheets(span):
    """Cells for a long wall whose sheets differ a little in tone."""
    stops = [*np.arange(span[0], span[1] - WALL_SHEET / 2, WALL_SHEET), span[1]]
    return [(round(a, 4), round(b, 4), DOWN_IN, -DOWN_IN, ribbed(float(rng.choice(WALL_TONES)))) for a, b in pairwise(stops)]


# ================================================================ the hangar
class Hall:
    """The bow with its walls, its dormer and the shaft under the roof light, as one closed shape."""

    def __init__(self, broken):
        self.shell, self.table = Shell("hall", flat_ground), list(BOW)
        if "skirts" in broken:
            self.table = [BOW[0], *(p for p in BOW if 5 <= p[0] <= 17), BOW[-1]]
        (self.shaft_u, self.shaft_v) = ((round(a + LIGHT_IN + SUNK, 4), round(b - LIGHT_IN - SUNK, 4)) for a, b in LIGHT["plan"])
        self.dormer_end = self.meeting(self.dormer, 3.0, 7.0)
        self.step_v = tuple(self.meeting(lambda v: STEP_TOP, *place) for place in ((1.2, 3.0), (19.0, 21.0)))
        half = SKYLIGHT[1] / 2
        self.sky_v = (SKYLIGHT_V - half, SKYLIGHT_V + half)
        extra = (SOUTH, CUT_V, NORTH, self.dormer_end, *self.step_v, *self.shaft_v, *self.sky_v)
        self.places = sorted({*(v for v, _ in self.table), *extra})

    def height(self, v):
        return float(np.interp(v, *zip(*self.table)))

    def dormer(self, v):
        return DORMER_TOP - DORMER_FALL * (v - CUT_V)

    def meeting(self, line, low, high):
        """Where another line of heights meets the bow, between two places on both sides of it."""
        over = line(low) > self.height(low)
        for _ in range(40):
            middle = (low + high) / 2
            low, high = (middle, high) if (line(middle) > self.height(middle)) == over else (low, middle)
        return round(low, 4)

    def edge(self, u, v0, v1):
        """The bow's line at one u, between two places."""
        return [(u, v, self.height(v)) for v in self.places if v0 - 1e-6 <= v <= v1 + 1e-6]

    def head(self, eave):
        """Height of a wall's head behind the eave whose edge is given."""
        return self.height(eave) - EAVE_LINE + SOFFIT_RISE

    def roof(self):
        for v0, v1 in pairwise(self.places):
            middle, cells = (v0 + v1) / 2, []
            if self.shaft_v[0] < middle < self.shaft_v[1]:
                cells.append((*self.shaft_u, None))
            if CUT_V < middle < self.dormer_end:
                cells.append((*DORMER_U, None))
            if not self.step_v[0] < middle < self.step_v[1]:
                cells.append((*STEP_WALL, None))
            if self.sky_v[0] < middle < self.sky_v[1]:
                half = SKYLIGHT[0] / 2
                tone = lambda k: 0.80 / SKYLIGHT_PALE if k in SKYLIGHT_DIM else 1.0
                cells += [(u - half, u + half, look("roof_metal", tone(k), lambda p, middle, axis: SEAM_SPOT)) for k, u in enumerate(SKYLIGHTS)]
            ends = (WEST, STEP_U if middle < CUT_V else EAST)
            for a, b in pairwise(sorted({*ends, *(u for cell in cells for u in cell[:2])})):
                what = next((cell[2] for cell in cells if cell[0] < (a + b) / 2 < cell[1]), ROOF)
                if what:
                    self.shell.add([(u, v, self.height(v)) for u, v in rectangle((a, b), (v0, v1))], what, UP)

    def eave(self, ends, edge, inner):
        """The dark line under an eave, and the underside from there up to the wall."""
        way, top, foot = math.copysign(1, edge - inner), self.height(edge), self.height(edge) - EAVE_LINE
        self.shell.add([(ends[0], edge, foot), (ends[1], edge, foot), (ends[1], edge, top), (ends[0], edge, top)], DARK, (0, way, 0))
        head = self.head(edge)
        self.shell.add([(ends[0], edge, foot), (ends[1], edge, foot), (ends[1], inner, head), (ends[0], inner, head)], DARK, DOWN)
        for u, out in zip(ends, (-1, 1)):
            corners = [(u, edge, foot), (u, inner, head), (u, inner, self.height(inner)), (u, edge, top)]
            self.shell.add(corners, DARK, (out, 0, 0))

    def end(self, u, v, out):
        """A plain end wall under the bow, between two places."""
        self.shell.add([(u, v[0], SKIRT), (u, v[1], SKIRT), *self.edge(u, *v)[::-1]], METAL, (out, 0, 0))

    def west_gable(self):
        (window_v, window_z), (wide_v, wide_z) = GABLE_WINDOW, GABLE_WIDE
        cells = [window(window_v, window_z, "gable"), window(wide_v, wide_z, "wide")]
        cells += [(*v, DOWN_IN, top, GAP) for v, top in GABLE_DOORS]
        wall(self.shell, ((WEST, SOUTH), (WEST, NORTH)), ((SKIRT,) * 2, (GABLE_LOW,) * 2), (-1, 0, 0), (cells, METAL))
        line = self.edge(WEST, SOUTH, NORTH)
        under = [(u, v, z - GABLE_BAND) for u, v, z in line]
        self.shell.add([(WEST, SOUTH, GABLE_LOW), (WEST, NORTH, GABLE_LOW), *under[::-1]], METAL, (-1, 0, 0))
        for (a, b), (c, d) in zip(pairwise(line), pairwise(under)):
            self.shell.add([a, b, d, c], DARK, (-1, 0, 0))

    def long_walls(self):
        cells = [*map(single, SOUTH_SINGLES), *(cell for group in SOUTH_TRIPLES for cell in triple(group))]
        south, north = (self.head(v) for v in (BOW[0][0], BOW[-1][0]))
        (a, b), front, back = STEP_WALL, (0, -1, 0), (0, 1, 0)
        stretches = [(WEST, a, SOUTH, south, front), (a, b, SOUTH, STEP_TOP, front)]
        stretches += [(WEST, a, NORTH, north, back), (a, b, NORTH, STEP_TOP, back), (b, EAST, NORTH, north, back)]
        for u0, u1, v, top, out in stretches:
            wall(self.shell, ((u0, v), (u1, v)), ((SKIRT,) * 2, (top,) * 2), out, ([*wall_sheets((u0, u1)), *(cells if v == SOUTH else [])], METAL))
        low = self.height(CUT_V)
        east, door = [*map(single, EAST_WINDOWS)], (*SIDE_DOOR[0], DOWN_IN, SIDE_DOOR[1], GAP)
        stretches = [((STEP_U, DORMER_U[0]), low, [door]), (DORMER_U, DORMER_TOP, [*dormer_cells(), door]), ((DORMER_U[1], EAST), low, east)]
        for ends, top, inside_it in stretches:
            line = (*ends, top - EAVE_LINE, -DOWN_IN, DARK)
            wall(self.shell, [(u, CUT_V) for u in ends], ((SKIRT,) * 2, (top,) * 2), (0, -1, 0), ([*wall_sheets(ends), *inside_it, line], METAL))

    def dormer_roof(self):
        behind = self.height(self.dormer_end)
        self.shell.add([(u, v, DORMER_TOP if v == CUT_V else behind) for u, v in rectangle(DORMER_U, (CUT_V, self.dormer_end))], ROOF, UP)
        for u, out in zip(DORMER_U, (-1, 1)):
            line = self.edge(u, CUT_V, self.dormer_end)
            self.shell.add([*line, (u, CUT_V, DORMER_TOP)], WHITE, (out, 0, 0))

    def step_walls(self):
        """The wall at the step where it stands over the skirts: level tops, and sides down to the bow."""
        (a, b), (south, north) = STEP_WALL, self.step_v
        for v0, v1, outer in ((SOUTH, south, SOUTH), (north, NORTH, NORTH)):
            self.shell.add([(u, v, STEP_TOP) for u, v in rectangle((a, b), (v0, v1))], WHITE, UP)
            self.shell.add([*self.edge(a, v0, v1), (a, outer, STEP_TOP)], WHITE, (-1, 0, 0))
        self.shell.add([*self.edge(b, CUT_V, south), (b, CUT_V, STEP_TOP)], WHITE, (1, 0, 0))
        self.shell.add([*self.edge(b, north, NORTH), (b, NORTH, STEP_TOP)], WHITE, (1, 0, 0))
        self.shell.add([(b, SOUTH, SKIRT), (b, CUT_V, SKIRT), (b, CUT_V, STEP_TOP), (b, SOUTH, STEP_TOP)], METAL, (1, 0, 0))

    def shaft(self):
        (u0, u1), (v0, v1) = self.shaft_u, self.shaft_v
        for v, way in ((v0, 1), (v1, -1)):
            corners = [(u, v, z) for u, z in ((u0, SKIRT), (u1, SKIRT), (u1, self.height(v)), (u0, self.height(v)))]
            self.shell.add(corners, FLAT, (0, way, 0))
        self.end(u0, self.shaft_v, 1)
        self.end(u1, self.shaft_v, -1)

    def base(self):
        plan = [(WEST, SOUTH), (STEP_U, SOUTH), (STEP_U, CUT_V), (EAST, CUT_V), (EAST, NORTH), (WEST, NORTH)]
        shaft = [(*p, SKIRT) for p in rectangle(self.shaft_u, self.shaft_v)]
        self.shell.add([(*p, SKIRT) for p in plan], FLAT, DOWN, [shaft])

    def normal(self, v, middle):
        """The direction out of the smooth roof at v, on the piece that holds middle."""
        x, z = np.array(self.table).T
        slopes = np.diff(z) / np.diff(x)
        k = int(np.clip(np.searchsorted(x, middle) - 1, 0, len(slopes) - 1))

        def at(i):
            sides = [slopes[j] for j in (i - 1, i) if 0 <= j < len(slopes)]
            return slopes[k] if x[i] in CREASES else sum(sides) / len(sides)

        part = (v - x[k]) / (x[k + 1] - x[k])
        return normalised([0, -(at(k) * (1 - part) + at(k + 1) * part), 1])

    def solid(self):
        self.roof()
        self.eave((WEST, STEP_WALL[0]), BOW[0][0], SOUTH)
        self.eave((WEST, STEP_WALL[0]), BOW[-1][0], NORTH)
        self.eave((STEP_WALL[1], EAST), BOW[-1][0], NORTH)
        self.west_gable()
        self.end(EAST, (CUT_V, NORTH), 1)
        self.step_walls()
        self.long_walls()
        self.dormer_roof()
        self.shaft()
        self.base()
        made = self.shell.solid()
        for i, (ids, material, uvs, normals, shades) in enumerate(made.triangles):
            points = [made.points[k] for k in ids]
            if material == "roof_metal" and max(abs(p[2] - self.height(p[1])) for p in points) < 2e-3:
                middle = float(np.mean([p[1] for p in points]))
                made.triangles[i] = (ids, material, uvs, [self.normal(p[1], middle) for p in points], shades)
        return made


def dormer_cells():
    """The dormer's front: white over a row of windows, and four sliding leaves under them."""
    cells = [(*DORMER_U, DORMER_WHITE, -DOWN_IN, WHITE)]
    cells += [window(span, DORMER_WINDOW_Z, "dormer") for span in DORMER_WINDOWS]
    half = LEAF_JOINT / 2
    cells.append((LEAVES[0] - half, LEAVES[-1] + half, DOWN_IN, LEAF_TOP + LEAF_JOINT, DARK))
    return cells + [(a + half, b - half, DOWN_IN, LEAF_TOP, ribbed(LEAF_TONE)) for a, b in pairwise(LEAVES)]


class Gabled(NamedTuple):
    """A low gable roof on walls that stand in from its edge."""

    plan: tuple  # the roof's edge: u from and to, v from and to
    walls: tuple  # the same for the walls
    ridge: tuple  # its place across the ridge, and its height
    slope: float
    edge: float  # depth of the roof's edge
    foot: float
    along: int  # 0 for a ridge along u, 1 along v


def build_gabled(name, shape, looks, cells):
    """The roof, its edge, the underside up to the walls, and the walls. looks are for roof, edge and walls; each cell begins with
    the outward direction of its wall."""
    shell, across, (top, edge, side) = Shell(name, flat_ground), 1 - shape.along, looks
    height = lambda p: shape.ridge[1] - shape.slope * abs(p[across] - shape.ridge[0])
    outer, inner = rectangle(*shape.plan), rectangle(*shape.walls)
    low = lambda p: (*p, height(p) - shape.edge)
    head = lambda p: (*p, height(p) - shape.edge + SOFFIT_RISE)

    def on_ridge(p):
        return tuple(shape.ridge[0] if axis == across else x for axis, x in enumerate(p))

    for i in range(4):
        j = (i + 1) % 4
        out = (outer[j][1] - outer[i][1], outer[i][0] - outer[j][0], 0)
        stops = [(outer[i], inner[i]), (outer[j], inner[j])]
        if abs(out[shape.along]) > 0:  # a gable end is parted at the ridge
            stops.insert(1, (on_ridge(outer[i]), on_ridge(inner[i])))
        here = [cell[1:] for cell in cells if np.dot(cell[0], out) > 0]
        for (a, c), (b, d) in pairwise(stops):
            shell.add([low(a), low(b), (*b, height(b)), (*a, height(a))], edge, out)
            shell.add([low(a), low(b), head(d), head(c)], edge, DOWN)
            wall(shell, (c, d), ((shape.foot,) * 2, (head(c)[2], head(d)[2])), out, (here, side))
    for i in (0, 2) if shape.along == 0 else (1, 3):
        a, b = outer[i], outer[(i + 1) % 4]
        shell.add([(*p, height(p)) for p in (a, b, on_ridge(b), on_ridge(a))], top, UP)
    shell.add([(*p, shape.foot) for p in inner], side, DOWN)
    return shell.solid()


def light_cells(walls):
    """The roof light's cells: windows and blue-green sheets on both long sides, and both gable ends in the sheets' paint."""
    (west, east), ends = walls
    sheets, panes = [(LIGHT_FROM, east)], []
    for k in range(LIGHT_RUNS):
        start = LIGHT_FROM - k * LIGHT_RUN
        last = k == LIGHT_RUNS - 1  # it runs on to the west corner (M in M2)
        sheets.append((west if last else start - LIGHT_SHEET[1], start - LIGHT_SHEET[0]))
        for j in range(3):
            head = start - LIGHT_POST / 2 - j * (LIGHT_PANE + LIGHT_POST)
            panes.append(window((head - LIGHT_PANE, head), LIGHT_PANE_Z, "light"))
    cells = [((0, way, 0), *cell) for way in (-1, 1) for cell in [*((*span, DOWN_IN, -DOWN_IN, TEAL) for span in sheets), *panes]]
    return cells + [((way, 0, 0), *ends, DOWN_IN, -DOWN_IN, TEAL) for way in (-1, 1)]


def build_roof_light():
    walls = tuple((a + LIGHT_IN, b - LIGHT_IN) for a, b in LIGHT["plan"])
    shape = Gabled(LIGHT["plan"], walls, LIGHT["ridge"], LIGHT["slope"], LIGHT_EDGE, LIGHT_FOOT, 0)
    return build_gabled("roof light", shape, (ROOF, DARK, WHITE), light_cells(walls))


def build_east_end():
    shape = Gabled(END["plan"], END_WALLS, END["ridge"], END["slope"], EAVE_LINE, END_FOOT, 1)
    cells = [((0, -1, 0), *single(u)) for u in END_WINDOWS]
    cells.append(((1, 0, 0), *END_DOOR[0], DOWN_IN, END_DOOR[1], GAP))
    return build_gabled("east end", shape, (WHITE, DARK, WHITE), cells)


def build_flue():
    """The pipe with its cap, one shape, so that no level face hides in the cap."""
    pipe, cap = FLUE_WIDE / 2, FLUE_CAP / 2
    rows = ((FLUE_FOOT, 0), (FLUE_FOOT, pipe), (FLUE_TOP - 0.36, pipe), (FLUE_TOP - 0.30, cap), (FLUE_TOP, cap), (FLUE_TOP, 0))

    def surface(t, s):
        h, r = (float(np.interp(t, range(len(rows)), column)) for column in zip(*rows))
        turn = 2 * math.pi * (s % 1)
        return np.array([FLUE[0] + r * math.cos(turn), FLUE[1] + r * math.sin(turn), h])

    return skin("flue", surface, (range(len(rows)), np.linspace(0, 1, 9)), lambda t, s: "gable_metal")


def build_hangar(broken):
    return [Hall(broken).solid(), build_roof_light(), build_east_end(), build_flue()]


# ================================================================ skins: a closed shape drawn over a formula
class Cell(NamedTuple):
    """A window in a skin: its outline on the formula's two numbers, and where a place in it lies on the sheet of windows."""

    outline: list
    place: Callable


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


def slants(surface, spots):
    """The direction out of a surface at each corner of a face, taken a little toward its middle, so that a crease stays hard."""
    found, (dt, ds) = [], 0.01 * np.maximum(np.ptp(spots, axis=0), 1e-6)
    for t, s in spots + 0.04 * (spots.mean(axis=0) - spots):
        found.append(np.cross(surface(t + dt, s) - surface(t - dt, s), surface(t, s + ds) - surface(t, s - ds)))
    return normalised(found)


def skin(name, surface, lines, paint, *, cells=(), tone=None):
    """A closed shape over surface(t, s), a point for every two numbers. lines are the values of t and of s that get an edge.

    paint(t, s) names the material in the middle of a face, unless a window holds it.
    tone(point) multiplies the colour. The surface closes itself: its ends run together to a point, and s comes round.
    """
    solid, (ts, ss), points, edges = Solid(name), lines, [], []
    runs = [[(t, s) for s in ss] for t in ts] + [[(t, s) for t in ts] for s in ss]
    for run in runs + [[*cell.outline, cell.outline[0]] for cell in cells]:
        edges += [(len(points) + i, len(points) + i + 1) for i in range(len(run) - 1)]
        points += [(float(t), float(s)) for t, s in run]
    found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    for face in faces:
        spots = np.array([found[i] for i in face])
        middle = spots.mean(axis=0)
        corner = [surface(*spot) for spot in spots]
        cell = next((c for c in cells if inside(middle, c.outline)), None)
        flat = np.cross(corner[1] - corner[0], corner[2] - corner[0])
        normals = [n if n @ normalised(flat) > 0.1 else normalised(flat) for n in slants(surface, spots)]
        tones = [tone(p) if tone else 1.0 for p in corner]
        solid.face(corner, "glass" if cell else paint(*middle), [cell.place(p) if cell else RIB_SPOT for p in spots], normals, tones)
    return outward(solid)


def outward(solid):
    """Turns a closed shape right side out."""
    volume = sum(np.dot(solid.points[a], np.cross(solid.points[b], solid.points[c])) for (a, b, c), *_ in solid.triangles)
    if volume < 0:
        flipped = [(ids[::-1], what, uvs[::-1], [-n for n in normals[::-1]], tones[::-1]) for ids, what, uvs, normals, tones in solid.triangles]
        solid.triangles = flipped
    return solid


# ================================================================ the Solent
class Hull:
    """The hull's section at any distance from the nose. s runs once round it: 0 at the keel, 1 at the edge of the bottom, 3 at the top, and
    back along the port side to 6. The bow narrows from the edge of the bottom up; the stern has upright sides that begin to close at 2."""

    def __init__(self):
        lines = (TOP, DECK, CHINE, RISE, ROUND, AFT, KEEL)
        self.top, self.deck, self.chine, self.rise, self.round, self.half, self.keel = map(smooth, lines)
        self.wide = smooth([(x, self.keel(x) + WIDEST * (self.top(x) - self.keel(x))) for x in WIDE_AT])
        self.bilge = smooth([*BILGE, (HULL_END, 0.0)])
        self.blue = smooth([*BLUE, (BLUE_END, self.keel(BLUE_END))])

    def edge(self, x):
        """Height of the edge of the bottom."""
        return max(self.blue(x), self.keel(x)) if x < BLUE_END else self.keel(x)

    def fore(self, x, s):
        """The bow's section, starboard: distance from the axis, and height. The windscreen's rise lies on top of its deck line."""
        keel, edge, deck, chine = self.keel(x), self.edge(x), self.deck(x), self.chine(x)
        if s <= 1:
            return np.array([chine * s, keel + (edge - keel) * s])
        turn = (s - 1) * math.pi / 4
        b = chine * max(math.cos(turn), 0) ** (2 / self.round(x))
        lift = max(self.top(x) - deck, 0) * max(1 - (b / SCREEN_WIDE) ** 2, 0) ** 2
        return np.array([b, edge + (deck - edge) * math.sin(turn) ** (2 / self.rise(x)) + lift])

    def aft(self, x, s):
        """The stern's section, starboard."""
        keel, edge, top, half = self.keel(x), self.edge(x), self.top(x), self.half(x)
        wide, low = min(self.wide(x), top), half * self.bilge(x)
        if s <= 1:
            return np.array([low * s, keel + (edge - keel) * s])
        if s <= 2:
            return np.array([low + (half - low) * math.sin((s - 1) * math.pi / 2), edge + (wide - edge) * (s - 1)])
        turn = (s - 2) * math.pi / 2
        return np.array([half * max(math.cos(turn), 0), wide + (top - wide) * math.sin(turn)])

    def at(self, x, s):
        s = s % 6
        side, s = (1, s) if s <= 3 else (-1, 6 - s)
        part = min(max((x - CHANGE[0]) / (CHANGE[1] - CHANGE[0]), 0), 1)
        part = part * part * (3 - 2 * part)
        b, h = self.fore(x, s) if part == 0 else self.aft(x, s) if part == 1 else self.fore(x, s) * (1 - part) + self.aft(x, s) * part
        shut = min(max((HULL_ROWS[-1] - x) / (HULL_ROWS[-1] - HULL_END), 0), 1)  # the last row closes the stern
        middle = self.wide(max(x, WIDE_AT[0]))
        return np.array([x, side * b * shut, middle + (h - middle) * shut])

    def level(self, x, h):
        """The s of the starboard side at one height, over the bottom."""
        steps = np.linspace(1, 3, 201)
        return float(np.interp(h, [self.at(x, s)[2] for s in steps], steps))

    def beside(self, x, b):
        """The s of the starboard side at one distance from the axis, over the bottom."""
        steps = np.linspace(1, 3, 801)
        return float(np.interp(-b, [-self.at(x, s)[1] for s in steps], steps))

    def spot(self, mark):
        x, kind, value = mark
        return x, self.level(x, value) if kind == "h" else self.beside(x, value)


def rounded(x, h, size):
    """The outline of a window with round corners."""
    (wide, high), r = size, 0.36 * min(size)
    corners = [(x + a * (wide / 2 - r), h + c * (high / 2 - r), turn) for a, c, turn in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270))]
    turns = [math.radians(d) for d in (0, 45, 90)]
    return [(p + r * math.cos(t + math.radians(turn)), q + r * math.sin(t + math.radians(turn))) for p, q, turn in corners for t in turns]


def other_side(outline):
    return [(x, 6 - s) for x, s in outline]


def screen_lines(hull):
    """The windscreen's foot and head from port to starboard, a place on the hull for each bar, and how far along the screen each bar stands,
    in metres."""
    foot, head = ([hull.spot(bar[k]) for bar in SCREEN] for k in (0, 1))
    foot, head = ([*other_side(line)[::-1], *line[1:]] for line in (foot, head))  # the bar on the axis stands once
    wide = [sum(math.dist(hull.at(*line[k]), hull.at(*line[k + 1])) for line in (foot, head)) / 2 for k in range(len(foot) - 1)]
    return foot, head, [0.0, *np.cumsum(wide)]


def across(ring, span):
    """For a pane between slanting bars: where a place in it lies on the windscreen's picture. ring runs along its foot and back along its head."""
    a, b, c, d = map(np.array, ring)

    def place(p):
        s = t = 0.5
        for _ in range(8):  # Newton's method, for the way back from a place to its parts of the width and the height
            off = (a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + c * s) * t - p
            ways = np.column_stack([(b - a) * (1 - t) + (c - d) * t, (d - a) * (1 - s) + (c - b) * s])
            s, t = (s, t) - np.linalg.solve(ways, off)
        return on_sheet("screen", (span[0] + s * (span[1] - span[0]), max(t, 0)))  # the foot's dip lies a little under it

    return place


def screen_panes(hull):
    """The windscreen: four panes on each side of a bar on the axis. The pale bars between them are drawn on the glass."""
    foot, head, bars = screen_lines(hull)
    parts, panes = np.array(bars) / bars[-1], []
    dip = hull.spot(SCREEN_DIP)
    dips = {len(SCREEN): [dip], len(SCREEN) - 3: other_side([dip])}
    for k in range(len(foot) - 1):
        ring = [foot[k], foot[k + 1], head[k + 1], head[k]]
        panes.append(Cell([ring[0], *dips.get(k, ()), *ring[1:]], across(ring, parts[k : k + 2])))
    return panes


def port(outline):
    low, size = np.min(outline, axis=0), np.ptp(outline, axis=0)
    return Cell(outline, lambda p: on_sheet("port", (p - low) / size))


def build_hull():
    hull = Hull()
    sides = [[(x, hull.level(x, z)) for x, z in rounded(m, h, size)] for h, size, middles in PORTS for m in middles]
    nose = [(x, hull.beside(x, b)) for x, b in NOSE_OPENING]
    cells = [port(outline) for side in sides for outline in (side, other_side(side))] + screen_panes(hull)
    cells.append(port([*nose, *other_side(nose)[-2::-1]]))
    half = (0, 1, 1.2, 1.45, 1.7, 1.95, 2.15, 2.35, 2.55, 2.7, 2.82, 2.91, 2.97)
    paint = lambda x, s: "solent_blue" if min(s, 6 - s) < 1 and x < BLUE_END else "solent_white"
    return skin("hull", hull.at, (HULL_ROWS, [*half, 3, *(6 - s for s in half[::-1])]), paint, cells=cells)


def foil(part, height, thick):
    """A wing's section: how high its upper and its lower side lie at a part of the depth. height holds front edge, top and rear edge."""
    front, top, rear = height
    if part < 0.25:
        upper = front + (top - front) * math.sqrt(max(1 - (1 - part / 0.25) ** 2, 0))
    else:
        upper = top - (top - rear) * ((part - 0.25) / 0.75) ** WING_FALL
    full = 10 * (0.2969 * math.sqrt(part) - 0.1260 * part - 0.3516 * part**2 + 0.2843 * part**3 - 0.1036 * part**4)
    return upper, upper - thick * max(full, 0)


FOIL_ROWS = (0, 0.03, 0.10, 0.25, 0.45, 0.70, 1.0)  # parts of the depth where a section gets an edge
FOIL_LINES = (*(p / 2 for p in FOIL_ROWS), *(1 - p / 2 for p in FOIL_ROWS[-2::-1]))  # the same as s, from the front edge over the top and back


def round_foil(s):
    """The part of the depth and the side for s from 0 to 1: from the front edge over the top to the rear edge, and back below."""
    s = s % 1
    return (2 * s, 0) if s <= 0.5 else (2 - 2 * s, 1)


def build_wing(name, places, table, rows, side):
    """One half of a wing. rows are the distances from the axis; its root is closed inside what it stands in."""
    lines = {key: smooth(list(zip(places, values))) for key, values in table.items()}

    def surface(t, s):
        b = float(np.interp(t, range(1, len(rows) + 1), rows))
        front, rear, top, edge, thick = (lines[key](b) for key in ("front", "rear", "top", "edge", "thick"))
        part, under = round_foil(s)
        x, h = front + part * (rear - front), foil(part, (top - thick / 2, top, edge), thick)[under]
        if t < 1:
            x, h = (((front + rear) / 2, top - thick / 2)[k] * (1 - t) + (x, h)[k] * t for k in (0, 1))
        return np.array([x, side * b, h])

    return skin(name, surface, (range(len(rows) + 1), FOIL_LINES), lambda t, s: "solent_white")


def build_fin():
    """The fin, whose foot runs out over the hull in one curve."""
    lines = [smooth(list(enumerate(column, 1))) for column in zip(*FIN)]

    def surface(t, s):
        x0, h0, x1, h1, thick = (line(max(t, 1)) for line in lines)
        part, under = round_foil(s)
        b = foil(part, (0, thick / 2, 0), thick)[0] * (1 - 2 * under)
        spot = np.array([x0 + part * (x1 - x0), b, h0 + part * (h1 - h0)])
        return spot if t >= 1 else np.array([(x0 + x1) / 2, 0, (h0 + h1) / 2]) * (1 - t) + spot * t

    return skin("fin", surface, ([0, *np.arange(1, len(FIN) + 0.1, 0.5)], FOIL_LINES), lambda t, s: "solent_white")


def lathe(name, rows, b, paint, *, sides=24, soft=None):
    """A round body along the hull's line. rows are x, height of the middle and radius; paint(t) names the material.

    Rows meet in hard edges; from row number soft on they are points of one smooth line, so that the body shows no rings.
    """
    hard = [np.array(column, float) for column in zip(*rows)]
    round_off = [smooth(list(enumerate(column))[soft:]) for column in hard] if soft else []

    def surface(t, s):
        x, h, r = (line(t) for line in round_off) if soft and t >= soft else (float(np.interp(t, range(len(rows)), column)) for column in hard)
        turn = 2 * math.pi * s
        return np.array([x, b + r * math.cos(turn), h + r * math.sin(turn)])

    return skin(name, surface, (range(len(rows)), np.linspace(0, 1, sides + 1)), lambda t, s: paint(t))


def build_engine(b):
    """The cowling with its dark front, and the body behind it that runs out into the wing."""
    middle, radius, back = smooth([(x, h) for x, h, _ in NACELLE]), smooth([(x, r) for x, _, r in NACELLE]), ENGINES[abs(b)]
    rows = [(x + back, ENGINE_H, r) for x, r in COWL]
    end = NACELLE[-1][0]
    rows += [(x + back * (end - x) / (end - COWL[-1][0]), middle(x), radius(x)) for x in (6.6, 6.9, 7.4, 7.8, 8.2, 8.7, 9.2, 9.8, end)]
    dark = len(COWL) - 1
    return lathe("engine", [*rows, (end + 0.1, NACELLE[-1][1], 0.0)], b, lambda t: "engine_dark" if t < dark else "solent_white", soft=dark)


def build_scoop(b):
    """The air scoop on top of an engine: a box with a dark mouth, whose top falls back into the engine."""
    shell, white, half = Shell("scoop", flat_ground), look("solent_white"), SCOOP_WIDE / 2
    (front, crest, tail), (foot, top, low) = (x + ENGINES[abs(b)] for x in SCOOP_X), SCOOP_H
    section = [(front, foot), (tail, foot), (tail, low), (crest, top), (front, top)]
    for (x0, h0), (x1, h1) in pairwise(section):
        shell.add([(x0, b - half, h0), (x0, b + half, h0), (x1, b + half, h1), (x1, b - half, h1)], white, (h1 - h0, 0, x0 - x1))
    for side in (-1, 1):
        shell.add([(x, b + side * half, h) for x, h in section], white, (0, side, 0))
    wide, levels = SCOOP_MOUTH
    mouth = (b - wide / 2, b + wide / 2, *levels, GAP)
    wall(shell, ((front, b - half), (front, b + half)), ((foot,) * 2, (top,) * 2), (-1, 0, 0), ([mouth], white))
    return shell.solid()


def build_blade(b, turn):
    """One propeller blade, twisted from hub to tip, with its two bands of colour. turn is its angle from upright."""
    wide = smooth(BLADE)
    up, across = (np.array([0, math.sin(a), math.cos(a)]) for a in (turn, turn + math.pi / 2))
    stops = [r for r, _ in BLADE]

    def surface(t, s):
        r = float(np.interp(t, range(1, len(stops) + 1), stops))
        pitch, part = math.radians(np.interp(r, (0.3, stops[-1]), BLADE_PITCH)), min(max(t, 0), 1)
        flat, deep = wide(r) / 2 * math.cos(2 * math.pi * s) * part, BLADE_THICK / 2 * math.sin(2 * math.pi * s) * part * min(wide(r) / 0.15, 1)
        out = [PROPELLER_X + ENGINES[abs(b)], b, ENGINE_H] + r * up
        return out + flat * (math.cos(pitch) * across + [math.sin(pitch), 0, 0]) + deep * (math.sin(pitch) * -across + [math.cos(pitch), 0, 0])

    def paint(t, s):
        r = float(np.interp(t, range(1, len(stops) + 1), stops))
        return "solent_blue" if r > TIP_BLUE else "tip_red" if TIP_RED[0] < r < TIP_RED[1] else "solent_white"

    return skin("blade", surface, (range(len(stops) + 1), np.linspace(0, 1, 5)), paint)


def build_propeller(b):
    hub = lathe("hub", [(x + ENGINES[abs(b)], ENGINE_H, r) for x, r in HUB], b, lambda t: "engine_dark", sides=10)
    first = math.radians(BLADE_TURNS[b])
    return [hub, *(build_blade(b, first + 2 * math.pi * k / BLADES) for k in range(BLADES))]


def build_wheel(x, b, radius, width):
    """A tyre that runs on into the ground as a flat-sided foot, darkened toward it."""
    reach = math.pi / 2 + math.asin(WHEEL_FLAT)
    foot = (radius * math.sin(reach), radius + radius * math.cos(reach))

    def surface(t, s):
        s, across = s % 1, float(np.interp(t, (0, 1, 2, 3), (-1, -1, 1, 1))) * width / 2
        if s <= 0.8:
            turn = reach * (s / 0.4 - 1)
            spot = radius * math.sin(turn), radius + radius * math.cos(turn)
        else:
            corners = (foot[0], foot[0], -foot[0], -foot[0]), (foot[1], WHEEL_FOOT, WHEEL_FOOT, foot[1])
            spot = [np.interp(s, (0.8, 0.88, 0.92, 1), line) for line in corners]
        part = min(t, 3 - t, 1)
        return np.array([x + spot[0] * part, b + across, radius + (spot[1] - radius) * part])

    lines = range(4), (*np.linspace(0, 0.8, 15), 0.88, 0.92, 1)
    return skin("wheel", surface, lines, lambda t, s: "engine_dark", tone=lambda p: ground_shade(p[2]))


def beam(name, ends, wide, material, corners=((-1, -1), (1, -1), (1, 1), (-1, 1))):
    """A square bar between two points. corners are those of its section, from the middle line in halves of its width."""
    one, two = (np.array(end, float) for end in ends)
    along = normalised(two - one)
    across = normalised(np.cross(along, (1, 0, 0) if abs(along[1]) > 0.9 else (0, 1, 0)))
    up, solid = np.cross(across, along), Solid(name)
    rings = [[end + wide / 2 * (a * across + b * up) for a, b in corners] for end in (one, two)]
    for i in range(4):
        j = (i + 1) % 4
        solid.face([rings[0][i], rings[0][j], rings[1][j], rings[1][i]], material)
    solid.face(rings[1], material)
    solid.face(rings[0][::-1], material)
    return outward(solid)


ON_EDGE = ((0, -1.4), (1.4, 0), (0, 1.4), (-1.4, 0))  # a bar turned by 45 degrees has no level face to hide between two wheels


def build_gear():
    """The beaching gear: under each wing root a strut with an axle and two wheels, and a small pair under the stern."""
    made = []
    for side in (1, -1):
        made.append(beam("main strut", [(x, side * b, h) for x, b, h in STRUT], STRUT_WIDE, "solent_white"))
        ends = [(WHEEL_X, side * WHEEL_B + a * WHEEL_APART, WHEEL) for a in (-1, 1)]
        made.append(beam("axle", ends, 0.14, "engine_dark", ON_EDGE))
        made += [build_wheel(WHEEL_X, end[1], WHEEL, WHEEL_WIDE) for end in ends]
    made.append(beam("stern strut", [(TROLLEY + 0.2, 0, TROLLEY_TOP), (TROLLEY, 0, TROLLEY_WHEEL - 0.06)], 0.2, "solent_white"))
    ends = [(TROLLEY, a * 0.24, TROLLEY_WHEEL) for a in (-1, 1)]
    made.append(beam("axle", ends, 0.08, "engine_dark", ON_EDGE))
    return made + [build_wheel(TROLLEY, end[1], TROLLEY_WHEEL, TROLLEY_WIDE) for end in ends]


def stand(solid, turn):
    """Moves a shape from the hull's own frame to its place beside the hangar."""
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    way = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    solid.points = [way @ p + (*NOSE, 0) for p in solid.points]
    solid.triangles = [(ids, what, uvs, [way @ np.asarray(n, float) for n in normals], tones) for ids, what, uvs, normals, tones in solid.triangles]
    return solid


def build_solent(broken):
    made = [build_hull(), build_fin()]
    for side in (1, -1):
        made.append(build_wing("wing", WING_B, WING, WING_ROWS, side))
        made.append(build_wing("tail wing", TAIL_B, TAIL, TAIL_ROWS, side))
        for b in ENGINES:
            made += [build_engine(side * b), build_scoop(side * b), *build_propeller(side * b)]
    made += build_gear()
    if "floats" in broken:
        made += [ball("float", (10.5, side * 13.5, 4.2), 0.9, "solent_white") for side in (1, -1)]
    return [stand(solid, 0 if "turn" in broken else HEADING) for solid in made]


# ================================================================ images and materials
def draw_ribs():
    """Upright ribs in the walls' colour, and as relief. Sixteen of them, each begun at mid-height, average to flat when shrunk.

    Relief alone vanishes in the shade, so the groove is darker in the colour too.
    """
    wave = np.sin(2 * math.pi * RIBS * (np.arange(IMAGE) + 0.5) / IMAGE)
    paint = textures.to_linear(textures.rgb(PAINTS["gable_metal"][0]))
    colour = textures.to_srgb(paint * (1 - RIB_SHADE * ((1 - wave) / 2) ** 2)[:, None])
    height = RIB_SLOPE * RIBS_WIDE / RIBS / (2 * math.pi) * wave
    return np.tile(colour, (IMAGE, 1, 1)), textures.normal_map(np.tile(height, (IMAGE, 1)), RIBS_WIDE, RIBS_WIDE)


def draw_roof():
    """Sheets of slightly different tone with a seam between each two, and faint streaks down the slope. Every row is the same."""
    places = (np.arange(IMAGE) + 0.5) / IMAGE
    tone = np.array(ROOF_SHEETS)[(places * SEAMS).astype(int)]
    waves = np.sum([np.sin(2 * math.pi * (n * places + rng.random())) / math.sqrt(n) for n in (5, 9, 14, 23, 37)], axis=0)
    tone = tone * (1 + ROOF_STREAK * waves / abs(waves).max())
    half = SEAM_WIDE / 2 * IMAGE / SEAMS_WIDE
    seams = np.max([textures.line(IMAGE, IMAGE * k / SEAMS, half - 0.5, 1.0) for k in range(SEAMS)], axis=0)
    paint = textures.to_linear(textures.rgb(PAINTS["roof_metal"][0]))
    return np.tile(textures.to_srgb(paint * (tone * (1 - (1 - SEAM) * seams))[:, None]), (IMAGE, 1, 1))


def covered(places, middle, wide, pixel):
    """How much of each pixel a bar covers, 0 to 1. All in metres."""
    return np.clip((wide / 2 - np.abs(places - middle)) / pixel + 0.5, 0, 1)


def draw_glass(wide, tall, curtain):
    """Dark glass, a little lighter to its head, or the curtains before it where a window has them. Mirrored in itself."""
    across, up = (np.arange(wide) + 0.5) / wide, (np.arange(tall) + 0.5) / tall
    sill, head = textures.rgb(PAINTS["glass"][0]), textures.rgb(GLASS_HEAD)
    glass = (sill + (head - sill) * up[:, None, None]) * np.ones((1, wide, 1))
    if curtain:
        folds = 1 - CURTAIN_FOLD * (0.5 + 0.5 * np.cos(2 * math.pi * 7 * (across - 0.5)))
        cloth = textures.to_srgb(textures.to_linear(textures.rgb(CURTAIN)) * folds[:, None])
        glass[up < CURTAIN_TOP] = cloth
    return glass


def draw_window(kind):
    """One kind of window with its frame and bars. Panes of the roof light and the hull have none: the white wall round them is their frame."""
    (x0, y0, x1, y1), size, panes, curtain = SHEET[kind]
    glass = draw_glass(x1 - x0, y1 - y0, curtain)
    if not panes:
        return glass
    bars = []
    for side, count, pixels in zip(size, panes, (x1 - x0, y1 - y0)):
        places, inner = (np.arange(pixels) + 0.5) * side / pixels, side - 2 * FRAME
        frame = [covered(places, at, 2 * FRAME, side / pixels) for at in (0, side)]
        bars.append(np.max(frame + [covered(places, FRAME + inner * k / count, BAR, side / pixels) for k in range(1, count)], axis=0))
    return textures.blend(glass, textures.rgb(BARS), np.maximum(bars[0][None, :], bars[1][:, None]))


def draw_screen(bars):
    """The windscreen rolled out flat, with pale bars between its panes and a level one in the outer ones."""
    x0, y0, x1, y1 = SHEET["screen"][0]
    wide, tall = x1 - x0, y1 - y0
    pixel = bars[-1] / wide
    places, up = (np.arange(wide) + 0.5) * pixel, (np.arange(tall) + 0.5) / tall
    upright = np.max([covered(places, bar, SCREEN_BAR, pixel) for bar in bars[1:-1]], axis=0)
    pane = np.clip(np.searchsorted(bars, places) - 1, 0, len(bars) - 2)
    level = covered(up, SCREEN_RAIL, 0.05, 1 / tall)[:, None] * np.isin(pane, SCREEN_RAILED)
    return textures.blend(draw_glass(wide, tall, False), textures.rgb(PAINTS["solent_white"][0]), np.maximum(upright[None, :], level))


def draw_sheet():
    pixels, bars = np.zeros((IMAGE, IMAGE, 3)), screen_lines(Hull())[2]
    for kind, ((x0, y0, x1, y1), *_) in SHEET.items():
        pixels[y0:y1, x0:x1] = draw_screen(bars) if kind == "screen" else draw_window(kind)
    return pixels


def make_materials():
    # A drawn colour is in its image alone: a colour beside it would multiply it once more.
    ribs, relief = draw_ribs()
    more = {
        "gable_metal": {"colour": "#FFFFFF", "base": textures.image("ribs", ribs), "normal": textures.image("rib_relief", relief, data=True)},
        "roof_metal": {"colour": "#FFFFFF", "base": textures.image("roof_seams", draw_roof())},
        "glass": {"colour": "#FFFFFF", "base": textures.image("windows", draw_sheet()), "tint": (GLASS_TINT,) * 3},
    }
    looks = {name: {"colour": colour, "roughness": rough, "reflection": shine} for name, (colour, rough, shine) in PAINTS.items()}
    return {name: textures.material(name, **(look | more.get(name, {}))) for name, look in looks.items()}


def build(broken):
    solids = [*build_hangar(broken), *build_solent(broken)]
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", counts)
    return to_object("koak aviation museum", solids, make_materials())


# ================================================================ measures: the brief's gates, on the file read back from disk
EYES = ((-1327.6, -1133.9, 70.11), (-1327.6, -1133.9, 71.28))  # the cab with terrain flattening on and off (brief)
FOCALS, BEHIND = (1663, 7292), 6.0  # pixels, for a view of 60 and of 15 degrees; how far behind an edge gate 3 looks, in metres
# Gate 3, paint of the face behind and of the one before it: what no change of a deck can cure without a change of the outline. None
# dashes in the app, in these paints, from the cab at 15 or 60 degrees or at 300 m, each from two places 0.5 m apart with flattening on and off.
DASHES_CLEARED = (
    ("solent_white", "engine_dark"), ("engine_dark", "solent_white"), ("solent_white", "tip_red"),  # wing behind engine, cowling behind blade
    ("glass", "solent_white"), ("solent_white", "glass"),  # windows round the curve of the hull
    ("roof_metal", "gable_metal"), ("roof_metal", "roof_white"),  # the bow behind the flue, the wall at the step and the dormer's east side
    ("roof_white", "gable_metal"),  # the low east end behind the corner of the hall
    ("roof_metal", "light_teal"), ("roof_metal", "glass"),  # the bow where it runs in under the roof light, and east of it behind its windows
    ("solent_white", "dark_gap"), ("solent_white", "solent_blue"),  # an engine behind its scoop's mouth, the bow's side behind the edge below
)  # fmt: skip
LEVELS_LEFT = (("solent_white", 4.0, 6.1),)  # wings and tail inside the hull, engines inside their scoops: white behind white
TILT = 0.03  # a face counts as upward from this slope of its normal on
# 19 in the south, 4 in the east, 2 in the gable, 6 in the dormer, 36 in the roof light; 36 in the hull's sides, the windscreen, the nose's opening
WINDOWS, HULL_WINDOWS = 67, 38
BRIEF_BOW = {-3: 3.68, 2: 5.12, 5: 6.45, 11: 7.47, 16: 6.78, 20: 5.18, 24: 4.01}  # S2


def by_solent(x, b, h=0.0):
    """A place on the Solent in the hangar's frame, with the brief's own numbers."""
    return np.array([NOSE[0] + 0.688 * x - 0.725 * b, NOSE[1] + 0.725 * x + 0.688 * b, h])


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = [part["triangles"] for part in measure.shells(self.model)]
        p = self.model.corners
        self.unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        self.names = np.array([m["name"] for m in self.model.materials])[self.model.material]
        inner = p.reshape(-1, 3) - (*NOSE, 0)
        c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
        self.hull_frame = (inner @ np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])).reshape(p.shape)
        self.solent = [part for part in self.parts if set(self.names[part]) & {"solent_white", "solent_blue", "engine_dark"}]
        self.building = [part for part in self.parts if not any(part is other for other in self.solent)]

    def down(self, u, v):
        """Height and paint of the first face met from above, or -99."""
        hit = self.probe.hit((u, v, 60), (0, 0, -1))
        return (float(hit[0][2]), hit[1]) if hit else (-99.0, None)

    def extent(self):
        """S1. The hangar without its flue, and the whole."""
        corners = lambda parts: self.model.corners[np.concatenate(parts)].reshape(-1, 3)
        plain = corners([part for part in self.building if np.ptp(self.model.corners[part][:, :, 0]) > 0.5])
        whole = corners(self.parts)
        for name, k, low, high in (("u", 0, -46.1, 48.6), ("v", 1, -4.8, 26.7), ("h", 2, SKIRT, 9.55)):
            self.report.near(f"S1 hangar, {name} from", plain[:, k].min(), low, 0.05)
            self.report.near(f"S1 hangar, {name} to", plain[:, k].max(), high, 0.05)
        for name, value, target in (("u from", whole[:, 0].min(), -48.9), ("v from", whole[:, 1].min(), -27.3), ("h to", whole[:, 2].max(), 11.04)):
            self.report.near(f"S1 with the Solent, {name}", value, target, 0.15)

    def roofs(self):
        """S2."""
        spots = [(-43, v, h) for v, h in BRIEF_BOW.items()] + [(20, 16, 6.78), (-20, 11, 9.55), (-20, 9, 8.95), (20, 2, 7.23), (20, 4, 6.74)]
        for u, v, h in [*spots, (44.3, 10, 4.60), (47, 10, 4.09), (0.4, -3, STEP_TOP), (0.4, 25, STEP_TOP)]:
            self.report.near(f"S2 roof at u {u}, v {v}", self.down(u, v)[0], h, 0.05)
        self.report.at_most("S2 anything over the yard at u 5, v -2", self.down(5, -2)[0], 0)

    def aircraft(self):
        """S3 and S7."""
        for x, b, h, within in ((6, 0, 5.75, 0.05), (9.5, 3, 5.44, 0.05), (9.5, -3, 5.44, 0.05), (11, 12, 5.35, 0.15), (11, -12, 5.35, 0.15),
                                (24.5, 0, 11.04, 0.05), (24.3, 5, 5.20, 0.1), (24.3, -5, 5.20, 0.1)):  # fmt: skip
            self.report.near(f"S3 Solent from above at x {x}, b {b}", self.down(*by_solent(x + 1e-3, b)[:2])[0], h, within)
        there, here = (corners[np.concatenate(self.solent)].reshape(-1, 3) for corners in (self.hull_frame, self.model.corners))
        for name, tip, u, v in (("starboard", here[there[:, 1].argmax()], -48.8, -3.3), ("port", here[there[:, 1].argmin()], -23.8, -27.0)):
            self.report.near(f"S3 {name} wing tip, from the brief's place", math.dist(tip[:2], (u, v)), 0, 0.2)
        for h, paint in ((1.2, "solent_blue"), (2.2, "solent_white")):
            hit = self.probe.hit(by_solent(5, 10, h), by_solent(0, -1) - by_solent(0, 0))
            self.report.near(f"S7 the hull at x 5, h {h} is {paint}", int(bool(hit) and hit[1] == paint), 1, 0)

    def widths(self):
        """S4."""
        for x, h, wide in ((14, 4.0, 2.93), (5, 3.2, 2.85)):
            across = by_solent(0, 1) - by_solent(0, 0)
            hits = [self.probe.hit(by_solent(x, side * 12, h), -side * across) for side in (1, -1)]
            found = math.dist(hits[0][0], hits[1][0]) if all(hits) else -99.0
            self.report.near(f"S4 width of the hull at x {x}, h {h}", found, wide, 0.15)

    def holds(self, part, *paints):
        return set(paints) <= set(self.names[part])

    def counts(self):
        """S5."""
        low, high = (np.array([edge(self.hull_frame[part], axis=(0, 1)) for part in self.solent]) for edge in (np.min, np.max))
        middle, size = (low + high) / 2, high - low
        engines = sum(self.holds(part, "engine_dark", "solent_white") for part in self.solent)
        legs = (abs(middle[:, 1]) > 1.5) & (abs(middle[:, 1]) < 3) & (size[:, 2] > 3)
        floats = (abs(middle[:, 1]) > 10) & (size[:, 1] < 4)
        skylights = sum(self.down(u, SKYLIGHT_V)[1] == "roof_metal" and self.tone(u) != self.tone(u + 2) for u in SKYLIGHTS)
        for name, value, target in (("engines", engines, 4), ("blades", sum(self.holds(part, "tip_red") for part in self.solent), 16),
                                    ("main legs", int(legs.sum()), 2), ("roof lights", skylights, 7), ("floats", int(floats.sum()), 0),
                                    ("air scoops", sum(self.holds(part, "dark_gap") for part in self.solent), 4),
                                    ("light_teal", self.patches(np.concatenate(self.building), "light_teal"), 12)):  # fmt: skip
            self.report.near(f"S5 {name}", value, target, 0)
        for name, parts, target in (("windows of the hangar", self.building, WINDOWS), ("windows of the Solent", self.solent, HULL_WINDOWS)):
            self.report.near(f"S5 {name}", self.patches(np.concatenate(parts), "glass"), target, 0)
        alone = self.alone()
        self.report.near("S5 pieces that touch nothing", len(alone), 0, 0)
        if alone:
            self.report.note("where they are", alone[:10])

    def patches(self, triangles, paint):
        """How many separate patches of one paint there are among these triangles."""
        chosen = triangles[self.names[triangles] == paint]
        ids = np.unique(np.round(self.model.corners[chosen].reshape(-1, 3), 3), axis=0, return_inverse=True)[1].reshape(-1, 3)
        root = np.arange(ids.max(initial=0) + 1)
        for _ in range(len(root)):
            low = root[ids].min(axis=1, keepdims=True)
            before = root.copy()
            np.minimum.at(root, ids, np.broadcast_to(low, ids.shape))
            if (root == before).all():
                break
        return len(np.unique(root[ids]))

    def looks(self):
        """The materials against PAINTS, the images' symmetry, which no writing would have, and that nothing gives light at night."""
        for made in self.model.materials:
            _, rough, shine = PAINTS[made["name"]]
            surface, mirror = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
            square_on = mirror.get("specularFactor", 1) * max(mirror.get("specularColorFactor", (1,)))
            wanted = (surface["roughnessFactor"] - rough, surface.get("metallicFactor", 1), mirror.get("specularFactor", 1) - shine)
            off = max(map(abs, (*wanted, square_on - (1 if made["name"] == "glass" else shine))))
            self.report.near(f"{made['name']}: farthest from the brief's roughness and reflection, and from metallic 0", off, 0, 0.001)
        glowing = sum("emissiveTexture" in m or any(m.get("emissiveFactor", ())) for m in self.model.materials)
        self.report.near("4 materials that give light", glowing, 0, 0)
        for i, image in enumerate(self.model.json["images"]):
            picture = self.model.picture(i) * 255
            if image["name"] == "windows":
                off = max(abs(cut - cut[:, ::-1]).max() for cut in (picture[y0:y1, x0:x1] for (x0, y0, x1, y1), *_ in SHEET.values()))
            else:
                off = abs(picture - picture[:1]).max()
            self.report.at_most(f"2 image {image['name']}: how far it is from alike in every row, or each window from its mirror image", off, 2)

    def tone(self, u):
        hit = self.probe.hit((u, SKYLIGHT_V, 60), (0, 0, -1))
        return round(float(self.model.colours[hit[2]].mean()), 3)

    def alone(self):
        """The shapes that do not hang together with one that reaches into the ground: the middle of each."""
        faces = [self.model.corners[part] for part in self.parts]
        trees = [BVHTree.FromPolygons(p.reshape(-1, 3).tolist(), np.arange(3 * len(p)).reshape(-1, 3).tolist()) for p in faces]
        low, high = np.array([p.min((0, 1)) for p in faces]), np.array([p.max((0, 1)) for p in faces])
        held = {i for i in range(len(faces)) if low[i][2] < 0}
        queue = list(held)
        while queue:
            i = queue.pop()
            near = np.flatnonzero(((low <= high[i]) & (high >= low[i])).all(1))
            fresh = [int(j) for j in near if j not in held and trees[i].overlap(trees[j])]
            held.update(fresh)
            queue += fresh
        return [((low[i] + high[i]) / 2).round(1).tolist() for i in range(len(faces)) if i not in held]

    def tail(self):
        """S6. How far the Solent hangs over the hangar's roof."""
        p = self.model.corners[np.concatenate(self.solent)].reshape(-1, 3)
        over = [z - self.building_top(u, v, z) for u, v, z in p[p[:, 1] > -4.6] if u > WEST]
        self.report.at_least("S6 lowest point of the Solent over the hangar's roof", min(over, default=-99.0), 0.6)

    def building_top(self, u, v, z):
        hit = self.probe.hit((u, v, z - 0.01), (0, 0, -1))
        while hit and hit[1].startswith("solent"):
            hit = self.probe.hit((u, v, hit[0][2] - 0.01), (0, 0, -1))
        return float(hit[0][2]) if hit else -99.0

    def hidden(self, spot, way):
        """How far before a point the last face stands that hides it from an eye in this direction, and that face's paint."""
        at, last = 0.002, None
        while at < BEHIND:
            _, normal, triangle, distance = self.probe.tree.ray_cast(spot + way * at, way, BEHIND - at)
            if normal is None:
                break
            at += distance + 1e-4
            last = (at, self.names[triangle]) if normal.dot(way) > 0 else last
        return last

    def dashes(self):
        """3. Upward faces whose edges could show through what hides them from the cab: paint behind, paint before, how many and where."""
        found = {}
        for t in np.flatnonzero(self.unit[:, 2] > TILT):
            p = self.model.corners[t]
            for eye in EYES:
                way = normalised(np.array(eye) - p.mean(0))
                angle, far = float(self.unit[t] @ way), math.dist(eye, p.mean(0))
                if angle <= 0:
                    continue
                for spot in edge_spots(p):
                    met = self.hidden(Vector(spot), Vector(way))
                    if met and any(angle < far / (2 * f * met[0]) for f in FOCALS):
                        found.setdefault((self.names[t], met[1]), {})[int(t)] = (round(met[0], 2), round(angle, 3), *spot.round(1).tolist())
        for (behind, before), faces in sorted(found.items()):
            self.report.note(f"3 {behind} behind {before}: faces; distance, angle and place of three", [len(faces), *list(faces.values())[:3]])
        other = [pair for pair in found if pair[0] != pair[1] and pair not in DASHES_CLEARED]
        self.report.near("3 kinds of face that could dash through another paint, but for those a still has cleared", len(other), 0, 0)


def edge_spots(corner):
    """Points along the edges of a triangle, just inside it and half a metre apart."""
    middle, spots = corner.mean(0), []
    for a, b in zip(corner, np.roll(corner, -1, axis=0)):
        steps = np.linspace(0, 1, int(np.linalg.norm(b - a) / 0.5) + 2)
        spots += [q + (middle - q) * min(1, 0.002 / max(np.linalg.norm(middle - q), 1e-9)) for q in (a + s * (b - a) for s in steps)]
    return spots


def measure_museum(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 40_000, megabytes=2, side=512, images=4, materials=11)
    over = sum(float(gates.model.colours[t].max()) > 1 + 1e-6 for t in range(len(gates.model.colours)))
    report.near("1 faces with a vertex colour over 1", over, 0, 0)
    for check in (gates.looks, gates.extent, gates.roofs, gates.aircraft, gates.widths, gates.counts, gates.tail, gates.dashes):
        check()
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, DUSK, SPRING = (bearing(190), 38), (bearing(255), 6), (bearing(185), 45)
CAB, FIELD = {"eye": EYES[0], "target": (-20, 0, 4)}, (209, 300, 40)


def solved(eye, turn, focal, shift):
    return {**views.photo(eye, *turn, focal, (1920, 1080)), "shift": shift, "light": SPRING}


def plain(eye, target, wide=60, size=(1600, 900), light=NOON):
    return {"eye": eye, "target": target, "view": wide, "size": size, "light": light}


def field(aside):
    eye = views.at(*FIELD, AXIS) + aside * np.array([math.sin(math.radians(bearing(209))), -math.cos(math.radians(bearing(209))), 0])
    return plain(tuple(eye), (-10, 0, 4), 25)


VIEWS = {
    "m1_cab_60": plain(CAB["eye"], CAB["target"], 60),
    "m1_cab_15": plain(CAB["eye"], CAB["target"], 15),
    "m1_cab_6": plain(CAB["eye"], CAB["target"], 6),
    "m1_cab_6_dusk": plain(CAB["eye"], CAB["target"], 6, light=DUSK),
    "m1_cab_6_night": {**plain(CAB["eye"], CAB["target"], 6), "night": True},
    # The film's frames are warped a little by the camera's own steadying: no one camera fits a whole frame. The brief's M2 and M3 fit the
    # hangar, the second ones the Solent.
    "m2_gable": solved((-59.27, -34.61, 1.04), (55.53, -9.73, -3.02), 1722, (0.0755, 0.2089)),
    "m2_solent": solved((-55.88, -30.34, 1.47), (47.88, -9.11, -3.87), 1421.7, (-0.0399, 0.1512)),
    "m3_fin": solved((-76.43, 7.63, 0.17), (-22.28, 25.59, -3.95), 2082, (0.0573, -0.2318)),
    "m3_solent": solved((-65.44, 6.31, 2.46), (-23.05, 29.43, -4.88), 1454.2, (0.1244, -0.2031)),
    "m4_port": solved((-33.13, -31.39, 1.65), (80.42, -7.47, -4.75), 858.2, (-0.0028, 0.1149)),
    "m5_dormer": plain((8, -32, 3), (18, 1, 4)),
    "m5_end": plain((85, -35, 12), (30, 10, 3)),
    "m6_air": plain((-95, -75, 50), (-15, 0, 3)),
    "m6_plan": {"eye": (0, 0, 300), "yaw": bearing(0), "pitch": -90, "flat": 110, "size": (1600, 1600), "light": NOON},
    "m7_field": field(0.0),
    "m7_aside": field(0.5),
    "m7_far": {**plain(tuple(views.at(209, 3000, 40, AXIS)), (-10, 0, 4), 3), "silhouette": True, "overcast": True},
    "c_bow": plain((-60, -31, 3.2), (-41, -20, 3.6), 45),
    "c_engine": plain((-52, -26, 4.5), (-44.5, -17, 5.2), 40),
    "c_tail": plain((-20, -18, 9), (-29, -5, 6.5), 50),
    "c_under": plain((-30, -26, 1.2), (-37, -15, 3), 60),
    "c_step": plain((-9, -11, 7), (1.5, 0, 4.5), 55),
    "c_light": plain((-2, -14, 13), (-10, 9, 8.3), 45),
    "c_north": plain((10, 48, 11), (2, 22, 5), 60),
    "c_eave": plain((-52, -9.5, 2.2), (-45.5, -4.4, 2.6), 50),
}  # fmt: skip


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        land.hide_render = bool(VIEWS[name].get("silhouette"))  # the outline is judged alone
        views.still(out / f"{name}.png", VIEWS[name], NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "aviation-museum",
    "modelFile": "aviation-museum.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": ["way/96757032"],
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", default="", help="build it wrong on purpose, to see checks fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "aviation-museum.glb"
    broken = {name for name in wanted.broken.split(",") if name}
    if broken - set(BREAKS):
        raise SystemExit(f"no such break: {broken - set(BREAKS)}")
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(broken)], path)
        glb.slim(path, [name for name in PAINTS if name not in DRAWN])
    report = measure_museum(path, out / "aviation_museum_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or broken:
            raise SystemExit("not installed: a measure failed, or it is built wrong on purpose")
        manifest.install(REPO / "scenery" / "KOAK", "KOAK", path, ENTRY, version=VERSION)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
