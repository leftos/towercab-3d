"""KSFO Harvey Milk Terminal 1: the curved terminal, its tall box, Boarding Area B straight on from it and Boarding Area C beside the tower.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksfo/terminal_1.py --out .tmp/routed/ksfo-t1/out

    --out DIR      where the GLB, terminal_1_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --install DIR  put the GLB and its entry into this airport folder, scenery/KSFO unless another is named, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X,Y    build it wrong on purpose, to see gates fail (BREAKS has the names)

How it is put together: all roofs lie side by side in one plan (Plan), which is cut into triangles once. A Mass is one roof with its rims:
every side has one kind of edge (EDGES), and the strips behind the sides meet at the corners on straight lines. A wall stands wherever two
neighbours differ in height. So the whole building, solar slabs and plant included, is one closed shape with no face inside it, and no roof
runs on under what stands on it. The lattices over the wells are plans of their own.

The walls carry their bands of glass as sunk cells (BANDS), with the closed stretches where the scan has them; louvres, doors and dark openings are
flush cells (FLUSH). The open storey under the walls is cut out of the building's underside along its outline (FEET), with a dark floor and columns.

The kerb front's lower storey is cut out of the underside in the same way (KERB_PARTS), with the shop glass as its back wall. At its south end the
wall is glass down to the ground (hall_parts). What stands before the front is made of shapes of its own: the pavement slab on columns, the canopy
with its arms, the door portals and the terminal's name.

Four pictures are drawn: dark glass, the front with canopy and skylights, a tile of wall panels, and one sheet of solar rows and roof ribs. Bars and
joints keep a tenth of the glass's reflection, by the pictures' alpha (dull_bars).

At night the glass glows by two more pictures. The one for the dark glass has four pages, one over the other (PAGES): the same three strips in four
lights. A pane picks its page by a whole number added to its place up the picture, which the day's picture, wrapping, does not notice (place_light).
Walls the apron's lamps light have a paint of their own, panel_lit, which looks like panel_grey by day; the raised block's metal glows too.

Axes: metres, Z up. u is +X, along bearing 207.8, and v is +Y, along bearing 117.8, toward the runways. All heights are h, over 2.6 m
elevation; place() turns u, v and h into the model's own numbers, and nothing else does.

Sources: "brief" is docs/modelling/briefs/ksfo-terminal-1.md, whose tables give the sizes. L is lidar, M a solved photo, N the aerial photo,
F estimated from a photo, D read in the running app, S chosen because no source shows it.
"""

import argparse
import json
import math
import shutil
import struct
import sys
import zlib
from collections import defaultdict
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, ground_shade, normalised, to_object

AXIS = 207.8  # bearing of +u (L)
AIRPORT, MODEL = "KSFO", "terminal-1.glb"
ENTRY = {  # brief, "Where this model ends"
    "id": "terminal-1", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 37.6146691, "lon": -122.3854831, "height": 0, "rotation": AXIS},
    "replaces": ["relation/17538425", "way/1376645358", "way/941702166", "way/1071760352"],
}  # fmt: skip
BREAKS = "decks", "strip", "front", "patch", "even", "kerb", "roofs", "walks", "floors", "shine", "glow", "hall", "wells", "bays"

# ---------------------------------------------------------------- one rule for every point (brief)
ORIGIN = np.array([110.0, 110.0, 0.39])  # u and v of the model's zero, and the drawn ground there (D)
LOW = -4.62  # the skirt, 5 m under the model's zero


def place(u, v, h):
    """The model's own place of a point of the brief."""
    return np.array([u, v, h], float) - ORIGIN


def ground(u, v):
    """The height of the ground the app draws with flattening on (D, at 61 points)."""
    return 0.31 + 0.00026 * u + 0.00047 * v


# Where the ground the app draws with flattening off stands higher than with it on: u, v and height (D). Floors there lie over both, or the satellite
# picture's white roof comes up through them; elsewhere the ground drawn without flattening is the lower one.
ROUGH_GROUND = (
    (-46, 150, 0.85), (-20, 140, 0.64), (-30, 175, 0.76), (-46, 196, 0.67), (-49, 230, 0.61), (-9, 230, 0.58), (-20, 260, 0.73), (-45, 300, 0.75),
    (-13, 300, 0.75), (-20, 340, 0.92), (-45, 350, 0.67), (-13, 350, 0.79), (-29, 364, 0.59), (-2, 149, 0.51), (0, 155, 0.48), (20, 140, 0.48),
    (100, 100, 0.46), (110, 110, 0.44), (155, 0, 0.57), (154, -23, 0.63), (178, -23, 0.68), (178, -45, 0.62), (180, -20, 0.70), (190, 0, 0.50),
)  # fmt: skip
ROUGH_REACH = 30.0  # metres: how far such a place counts (S)


def floor_level(u, v, over):
    """The height of a dark floor that lies so far over the drawn ground, and 0.4 of that over the rough ground nearby."""
    rough = max((h for a, b, h in ROUGH_GROUND if math.hypot(u - a, v - b) < ROUGH_REACH), default=-9.0)
    return max(ground(u, v) + over, rough + 0.4 * over)


# ---------------------------------------------------------------- roof edges (brief, "Four kinds of roof edge")
HEAD_FALL = 0.02  # a sunk pane's head lies this much lower than its wall's opening: level, it drew dashes for an eye at its own height (S)
SECOND = 0.10  # all edges of a roof pass this far under their rim, so that their strips meet at the corners
EDGES = {  # rim's width, how far behind the face the edge passes SECOND, the fall per metre or where the deck begins, and the rim's own fall inward
    "A": (0.6, None, None, 0.70, 0.02),  # upright (L)
    "B": (0.4, 0.60, 0.40, None, 0.02),  # leaning, against dashes: turned away from the cab
    # A rim that falls by 3 degrees is a dotted line for an eye that looks down by 3 degrees: these two fall by 6, but B is seen so by the cab (S)
    "C": (0.4, 0.61, 0.07, None, 0.04),  # a long fall, for the eyes of aircraft; it begins 0.6 m in, as the look guide asks of a deck
    "D": (0.4, 0.60, 0.40, None, 0.04),  # as B, on Boarding Area C's flat roofs, which the cab sees from steeply above
    "F": (0.8, 0.8 + 0.08 / 0.62, 0.62, None, 0.02),  # the kerb front (L)
}

# ---------------------------------------------------------------- the high roof: terminal and Boarding Area B (brief, "Masses": L)
HIGH_RIM, HIGH_DECK, END_RIM, FRONT_RIM = 17.88, 17.25, 18.18, 18.10
FRONT_RADIUS, FRONT_ANGLES = 154.6, (-8.5, 90.0)
ENTRANCE_ANGLES, ENTRANCE, ENTRANCE_DECK = (42.8, 47.5), ((104.3, 96.3), (96.5, 104.1)), 17.10
FRONT_PIECES = 41, 34  # south and north of the entrance box; two panes each, 1.69 m wide (M)
PANE_ROWS = (9.90, 13.94), (13.94, 17.95)  # M, 0.1 m
PANES_DRAWN = 8  # kinds of pane the front's picture has room for
WINGS, WING_END, WING_DECK, PIER_WEST = ((287.8, 297.5), (383.9, 393.5)), 216.0, 17.0, 255.5
WING_FOLD = PIER_WEST + 0.70  # from here a wing's deck falls toward its end; the strips behind the pier's west rim end here too
LEDGE_WIDE, LEDGE_V, LEDGE_TOP = 1.4, (217.0, 255.5), 11.65
TERMINAL_NORTH = (  # the airfield side from the raised block to the box
    (-9, 199.1), (30, 196.6), (66, 187.7), (71.6, 184.7), (78.6, 199.4), (139, 199.4),
)  # fmt: skip
# Two corners of the brief are left out, -9, 196.6 beside the raised block's wall and 78.6, 198.2: both sides there are under 3.2 m long (S)
UNDER_BOX = (146.5, 206.6), (160, 205), (230, 280)  # the first is the box's corner; the others lie under it (S)
SOUTH_WEST = (
    (252.5, 255.5), (204.3, 207.1), (204.3, 127.3), (214, 127.3), (214, 102.5), (204.3, 102.5), (204.3, 65), (212.5, 65), (218.9, 38.2),
    (209, 37.0), (209.6, -10), (221.3, -10),
)  # fmt: skip
BESIDE_NORTH_BLOCK = (-2, 154.6), (-2, 163.5), (-8.7, 163.5), (-8.7, 179.7), (-12.7, 179.7)

# ---------------------------------------------------------------- the other masses (brief, "Masses": L)
BOX = [
    (146.5, 206.6), (229.0, 290.2), (237.9, 290.2), (238.3, 282.0), (236.3, 278.2), (239.7, 274.5), (239.7, 272.5), (244.3, 267.4),
    (229.7, 251.9), (234.5, 246.3), (228.7, 239.7), (223.0, 245.2), (164.6, 187.4),
]  # fmt: skip
BOX_RIM, BOX_DECK = 22.70, 21.80
RAISED_END = (231.3, 236.9), (285.5, 290.2), 23.15  # out to the box's face, 0.2 m farther than in the brief: a ledge there drew a dash (S)
NORTH_BLOCK = [(-46.3, 149.2), (-2, 149.2), (-2, 155.2), *BESIDE_NORTH_BLOCK[1:], (-12.7, 196.6), (-46.3, 196.6)]  # its rim ends beside the front (S)
NORTH_RIM, NORTH_DECK = 16.45, 16.30
RAISED_BLOCK, RAISED_RIM, RAISED_DECK = ((-49, -9), (196.6, 229.6)), 18.97, 17.75
SMALL_BLOCK, SMALL_RIM, SMALL_DECK = ((-45.3, -30), (229.6, 240)), 17.20, 16.43
LOW_RIM, STRIP_DECK, LOW_DECK, NOTCH_DECK = 12.63, 11.80, 12.04, 11.94
# Along the box the roof falls all the way to the wall behind it, 12.1 in its middle and 11.6 at the box where the scan has 12.0 (S)
SLANT_DECK, SLANT_END = 11.55, 300.0
# The brief has 12.08 on the pier and 12.05 along the box. At 12.04 the fall behind the airfield wall reaches the high pier's wall: a level strip
# half a metre wide was left between them, and from 3 km it drew dashes (S)
STRIP_START, STRIP_STEP = -9.0, 78.6  # -8 in the brief, which leaves a slot 1 m wide beside the raised block (S)
LOW_ROOF = [(209, 37), (209.6, -10), (221.3, -10), (220.9, 21.3), (218.445, 39.3), (209, 39.3)]  # its north end runs on under the main roof (S)
LOW_ROOF_DECK = 11.76
CORNER_ROOF, CORNER_RIM, CORNER_DECK = [(204.3, 65), (211.8, 65), (207.9, 78.5), (206.3, 82), (204.3, 84)], 12.0, 11.80
GARDEN = [(242, 227), (258.1, 242.7), (440.6, 242.7), (440.6, 256.5), (251.5, 256.5), (231.6, 237.36)]  # its back runs on under the pier's wall
GARDEN_RIM, GARDEN_DECK = 5.65, 5.30
AIRFIELD_ROOF = [(-3.7, 208.5), (55, 208.5), (49.6, 209.9), (45.9, 218), (7.3, 218), (1, 209.7)]
AIRFIELD_RIM, AIRFIELD_DECK = 5.60, 5.45
LINK, LINK_RIM, LINK_DECK = [(216.0, -36.2), (226.1, -46.3), (230.1, -42.4), (218.2, -30.5)], 17.90, 17.20

# ---------------------------------------------------------------- Boarding Area C (brief: L; bands and dormer M)
SIDES_C, SIDES_C_V, SIDES_C_RIM, SIDES_C_DECK = (-45.2, -13.1), (229.6, 351.0), 11.30, 10.92
GABLE_U, RIDGE_U, GABLE_V, EAVE, RIDGE = (-38.0, -21.0), -29.5, (240.0, 364.1), 11.65, 16.52
PATCH_V, PATCH_EAVE, PATCH_RIDGE = (280.5, 310.5), 12.70, 17.55
DORMER_V, DORMER_DEEP = (292.6, 300.0), 2.95  # 3.4 m of slope
BANDS_V, BAND_WIDE = (275.9, 278.2, 322.2, 324.5), 1.0
END_PARTS = (
    [(-45.2, 341), (-38, 341), (-38, 364.1), (-41.9, 364.1), (-49.3, 352), (-48.9, 341)],
    [(-21, 341), (-13.2, 341), (-9.5, 341), (-9.1, 352), (-16.5, 364.1), (-21, 364.1)],
)
END_RIM_C, END_DECK_C = 8.90, 8.55

# ---------------------------------------------------------------- beside the tower (brief)
JOINT_U, JOINT_V = (-48.70, -46.3), (156.2, 196.6)  # -46.4 in the brief, 0.1 m short of the north block's wall (S)
JOINT_TOP, JOINT_FOOT = 10.35, 9.30
JOINT_FLOOR = (-48.30, -46.29), (156.6, 196.61), 0.30, 0.12  # its floor over the ground at the block and at the open side

# ---------------------------------------------------------------- roofs' furniture (brief: L; bars M)
SAW_U, SAW_START, SAW_GLASS = (-33.2, -25.2), 151.0, (159.1, 166.75, 174.0, 181.5, 188.9)  # L, read: the brief's glass stands 0.3 to 0.5 m behind
SAW_PEAK, SAW_SLOPE = (158.25, 165.65, 172.9, 180.35, 187.7), 0.567  # L, read: where the climb ends, and its slope
SAW_H = 20.55, 20.42  # L, read: the cap behind the glass, at the end of the climb and over the glass
SAW_BAYS, SAW_BAR, SAW_PANE = 4, 0.35, (17.35, 20.0)  # the panes' heights S
WELL_TILT = 0.03  # floors and lattices fall by this a metre away from the airfield, or they draw dashes through the pier's wall from 3 km (S)
WELLS, WELL_FLOOR = (((281.0, 317.4), (274.4, 287.2), 16), ((404.5, 428.0), (274.4, 287.2), 10)), 12.0
# L: a pitch of 2.3 m, and 26 to 30 percent of the scan's returns come from the bars. Thin and deep, they let the floor show from straight above
# and close the well to a look from the side, as in both aerials of September 2026.
LATTICE_H, LATTICE_BAR, LATTICE_ROWS, LATTICE_IN = (15.90, 16.90), 0.35, 6, 0.02
LATTICE_FALL = 0.04  # their underside falls by this a metre toward the airfield: level, it drew specks through the pier's wall from the runways (S)
PLANT_HOUSE = (189.9, 145.5), (8.8, 16.2), 20.90  # long along v, as the scan has it
PLANT_HEAD, HEAD_CUT, PLANT_FALL = ((190.6, 151.2), (6.0, 6.4), 23.40), 1.5, 0.05  # the cut corners' size S
PLANT = (  # middle u and v, length, width, turn of the length from +u toward +v, top (L; those at v 180 to 191 read again: five boxes, not two)
    (118.6, 169.6, 7.6, 3.4, -32, 18.75), (126.0, 164.6, 6.0, 3.2, -32, 18.75), (115.8, 163.2, 3.8, 3.4, -32, 18.75),
    (119.9, 160.2, 3.8, 3.4, -32, 18.75), (123.1, 157.6, 3.8, 3.4, -32, 18.75), (173.8, 102.1, 6.8, 3.1, -62, 19.10),
    (166.5, 98.3, 6.8, 3.1, -62, 19.10), (179.1, 97.1, 3.8, 3.5, -62, 18.90), (173.8, 94.1, 3.8, 3.5, -62, 18.90),
    (168.5, 91.3, 3.8, 3.5, -62, 18.90),
    (193.0, -12.5, 7.2, 2.8, 90, 18.95), (185.4, -12.5, 5.0, 2.8, 90, 18.95), (193.0, -2.4, 3.6, 3.0, 90, 18.75), (188.6, -2.1, 3.6, 3.0, 90, 18.75),
    (184.1, -2.2, 3.6, 3.0, 90, 18.75), (14.9, 190.7, 3.7, 3.3, 0, 18.90), (19.0, 190.4, 3.7, 3.3, 0, 18.90), (26.2, 189.4, 3.6, 3.5, 0, 18.90),
    (16.1, 181.0, 5.4, 2.7, 0, 18.25), (24.9, 180.0, 5.2, 2.6, 0, 18.25), (211.6, -28.6, 8.6, 5.2, -45, 19.15), (-16.8, 171.5, 10.8, 8.8, 90, 20.10),
    (-11.2, 161.2, 17.4, 6.2, 0, 18.90), (-16.0, 213.0, 5.4, 3.6, 0, 19.80), (-16.0, 223.6, 3.8, 3.5, 0, 20.00), (343.0, 263.5, 7.5, 5.0, 0, 18.00),
    (448.5, 252.3, 5.0, 5.0, 0, 18.00),
)  # fmt: skip
SKYLIGHTS = (  # the same numbers (L). The second lies along u in the scan; the brief had it across
    (85.9, 162.8, 14.0, 8.9, -27, 18.90), (125.5, 188.4, 12.2, 8.5, 0, 18.50), (176.3, 139.6, 13.9, 9.1, -52, 18.65),
)  # fmt: skip
SKYLIGHT_CURB, SKYLIGHT_BAR = 0.30, 1.20  # its curb's height (L), and one bar every so many metres (N)
SLAB_HIGH, SLAB_ROW = 0.15, 1.30
# Middle u, middle v, length, width, turn of the length from +u toward +v. Read: sizes from N, May 2024, places from L, where a slab stands
# 0.12 m over the roof beside it. By the photo alone they lay up to 4.6 m off, for it leans with height, and four fields by the box were missing.
# Where two nearly touched, one is cut back to leave a lane of 0.9 m: in a narrower wedge the side of a slab showed as a short mark (S).
SLABS = """
201.2 -23.9 17.3 5.1 -90; 173.2 -7.2 22.5 6.9 -89; 163.9 -1.6 13.2 8.1 -90; 201.9 10.3 7.5 3.5 -90; 194.2 15.5 13.9 7.3 -86;
200.5 20.9 6.8 3.4 -85; 183.2 20.1 19.8 7.3 -84; 161.8 25.4 34.1 8 -81; 171.2 26.9 35.9 8.1 -81; 180.3 38.4 18.4 7.2 -79; 197.3 43.5 17.8 3.7 -77;
200.2 46.3 8.8 4 -77; 191.1 46.2 8 3.9 -78; 206.2 53.4 13.4 6.4 -77; 187.4 57.9 8.3 4.8 -69; 172.2 62.5 11 5.1 -70; 189.3 74.8 37.9 8 -69;
152.3 61 34 7.8 -69; 160.8 64.9 35.8 8.1 -68; 194.4 84.6 15.9 5.1 -66; 167.7 77.3 19.7 7.5 -65; 176.6 85.7 10.1 4.5 -63; 158.8 93.2 8.9 6.2 -58;
192.3 113.4 22.5 7.6 -60; 182.4 110.7 17.3 8.1 -58; 197.3 121.1 6.5 4.9 -57; 135.3 92.5 31.8 8.1 -56; 143.1 98.4 34.1 8.1 -56;
149.6 108.2 27.5 7.8 -55; 165.2 119.6 33 7.7 -54; 157.6 114.8 27.5 7.8 -54; 170.2 128 25.2 6.4 -53; 194.9 160.8 10.1 3.3 45;
192.7 166.4 15.8 3.6 45; 191.4 170.1 19.2 4 45; 152.5 141.5 7.1 5.6 45; 189.9 178.4 27.7 7.5 45; 142.5 137.5 9.5 6.2 -47;
170 169.2 26.9 5.3 -45; 130.3 131.4 19.2 7.5 -45; 156.7 156.6 26 8.1 -44; 163.5 163.8 27.8 7.6 -44;
185.5 187.1 33.5 7.6 45; 130.9 144.5 6.2 4.5 41; 141 156 7.6 5.8 49; 141.9 171 7.7 5.7 54; 133.1 161.3 10.2 5.2 56;
116.8 143.3 17.8 6.5 -40; 147.3 180.5 9.5 9.3 -43; 148.2 192.2 15.4 3.5 -40; 143.4 186.6 5.3 5 47; 134.1 180.5 7.9 7.5 -37;
138.1 189.5 7.4 7.4 50; 99.1 152.7 14.2 3.3 -33; 111.8 183.4 34.7 8.1 -31; 95.9 180.7 39.5 7.6 -28;
89 173.4 11.3 7.5 -26; 257.9 277.8 33 10.8 0; 270.5 265.6 10 7 -90; 287.9 264.5 17.7 8.5 0; 310.4 264.6 23.2 8.5 0; 324.8 266.9 9.7 3.8 -90;
331.8 269.2 10.5 5.1 0; 344.3 279 44.8 9.5 0; 367.8 265.2 40.6 9.7 -1; 377.7 278.6 15 9.5 0; 386.9 275.8 3.5 3.9 0; 391.9 276.4 6.5 2.7 0;
454.6 272.4 46 7.4 0; 454.9 263.5 45.5 7 0; 454.8 281 45 6.1 0; 502.5 280.9 43 5.8 0; 502.5 272.4 42.8 7.3 0; 502.6 263.4 43 7.3 0;
468.6 250 28.2 7.6 0; 511 250 31 7.6 0; 533.7 269.2 44.7 7.4 -90; 168.1 217.2 36.7 7.7 45.4; 197.3 246.7 37.6 7.7 45.4; 221.9 271.7 24.6 7.7 45.4;
176.8 210.8 34.5 7.7 45.4; 204.9 239.2 37.6 7.7 45.4; 228.2 262.8 20.5 7.7 45.4; 150.4 220.5 29 6 45.1; 179.3 249.5 20 6 45.1;
204.7 275 37 6 45.1; 194.1 209.2 42.7 7.3 44.7
"""
# The fields that follow the front: angle from and to, radius from and to, and whether their rows point at u 0, v 0. The scan of 2023 is older than
# they are. NAIP of May 2024 shows their first rows and so their outlines, both aerials of September 2026 the finished fields (M, 1 m).
RING_FIELDS = (
    (80.5, 89.5, 169.8, 177.5, True), (67.2, 78.9, 169.8, 177.5, True), (54.6, 66.3, 170.0, 177.5, False), (41.9, 53.5, 170.0, 177.7, False),
    (80.5, 89.2, 160.0, 167.3, True), (67.3, 78.8, 160.0, 167.3, True), (54.5, 66.0, 160.5, 167.4, False), (41.9, 53.4, 160.8, 168.0, False),
    (75.3, 79.0, 181.2, 185.4, False), (68.7, 75.3, 181.2, 187.8, False), (70.9, 75.4, 191.0, 193.3, False), (56.6, 59.4, 184.0, 187.5, False),
    (88.1, 91.1, 188.8, 192.6, True), (86.5, 88.9, 180.5, 187.8, True),
)  # fmt: skip
# Where the ends of two fields meet at a small angle they left a pocket between them, narrower than 0.2 m, and the side behind it showed from the cab
# as a mark three pixels long. This piece fills it: two corners of theirs and a place inside both (S).
POCKET = (180.34, 119.86), (181.25, 120.18), (176.50, 117.10)
RING_PIECE = 3.3  # degrees: a field is made of straight pieces no longer than this, whose middles lie within 0.08 m of the curve

# ---------------------------------------------------------------- the walls' bands (brief, "Walls: the bands": L; heads read again, L and M)
LOWER = 5.65, 10.10  # 10.35 in the brief: the scan's panel begins at 10.2, and three photos have the glass end at 9.8 to 10.0
UPPER, UPPER_WEST = (12.15, 15.05), (11.75, 15.05)
UNDER_BOX_GLASS, BOX_SUNK = (12.20, 15.00), 0.40  # 15.2 in the brief: the scan's panel begins at 15.0, photos have 14.7 to 14.8
RAISED_GLASS, SLOTS = (11.10, 16.20), (5.55, 7.30)
SUNK, SILL_FALL = 0.25, 0.05  # how far glass stands behind its wall, and how much its sill falls outward
END_POST, NARROW = 0.65, 1.20  # panel left at the end of a wall, or a pane's head would lie hidden behind it; a narrower pane is not built (S)
# The structure's posts part the glass (M, both frames of the night film agree within 0.6 m): one grid of 45 feet runs through both storeys.
POST_PITCH = 13.72
POSTS_U = 512.7 - POST_PITCH * np.arange(-2, 22)
POSTS_BOX, POSTS_MAIN = 13.8 + POST_PITCH * np.arange(8), (132.8, 120.7, 109.3, 98.7, 87.2)
POST_LOWER, POST_UPPER = 0.90, 0.60
POSTS_STRIP, POST_STRIP = 25.0 + 9.14 * np.arange(-2, 6), 0.40  # M: as dark as the panes between them, though the wall is floodlit
RECESS_END = 101.2  # M, night film at 21:24: here a lit window begins beside the dark recess

# ---------------------------------------------------------------- light at night (brief, "Night"; colours: look guide, section 7), linear
WARM, NEUTRAL, COOL, KERB_WARM = (np.array(c) for c in ((1.0, 0.70, 0.40), (1.0, 0.84, 0.64), (0.82, 0.88, 1.0), (1.0, 0.74, 0.36)))
FLOODLIGHT = np.array([1.0, 0.95, 0.86])  # the apron's masts
WALL_LIGHT, METAL_LIGHT = 0.045 * FLOODLIGHT, 0.035 * FLOODLIGHT  # night film, and the owner's ruling: as light as the International Terminal's walls
FRONT_LIGHT, FRONT_HEAD_LIGHT, CANOPY_LIGHT, BAR_LIGHT = 0.50, 0.09, 0.06, 0.80  # dusk photo; the canopy F
UNLIT, WARMER, USUAL, FEW = range(4)  # the pages of the dark glass's light. Far off neighbours mix, so the usual one has lit ones beside it
PAGES = (  # each strip's light, at the middle of a pane
    {},
    {"lower": 0.35 * WARM, "upper": 0.45 * NEUTRAL, "shop": 0.40 * NEUTRAL},
    {"lower": 0.40 * NEUTRAL, "upper": 0.45 * NEUTRAL, "shop": 0.40 * NEUTRAL},
    {"lower": 0.30 * COOL, "upper": 0.30 * NEUTRAL, "shop": 0.30 * NEUTRAL},  # raised block; Boarding Area C's slots; the bays beside the doors
)
PANE_FOOT_LIGHT, PANE_VARIES = 0.65, 0.10  # of the light at a pane's head; how far panes differ
WARM_EVERY = USUAL, USUAL, USUAL, WARMER  # one opening in four: from the pier's end these are the two that are warm in the night film (M)


class Band(NamedTuple):
    """The glass of one storey in one straight wall, but for its closed stretches. Places are u or v where the wall runs along one of them,
    else metres from its first point."""

    line: tuple
    row: tuple
    closed: tuple = ()
    posts: tuple = ((), 0.0)  # middles and width
    sunk: float = SUNK
    pages: tuple = ()  # the light of its openings, one after another from its first point and then over again; empty for the storey's usual

    def page(self, number):
        pages = self.pages or (WARM_EVERY if self.row == LOWER else (USUAL,))
        return pages[number % len(pages)]


BANDS = (
    # the airfield side and the pier's end
    Band(((542.3, 295.9), (215.4, 295.9)), LOWER, (
        (542.3, 541.8), (520, 513), (488, 469), (437.5, 430.5), (394, 387), (358.5, 346.5), (306.5, 297), (277, 275), (264.8, 250),
    ), (POSTS_U, POST_LOWER)),
    Band(((528.5, 288.35), (238.3, 288.35)), UPPER, ((528.5, 525.8), (459.1, 275.4), (240.1, 238.3)), (POSTS_U, POST_UPPER)),
    Band(((542.3, 241.8), (542.3, 295.9)), LOWER, ((246, 251.5), (264, 273), (287, 290.5))),
    Band(((528.5, 255.5), (528.5, 288.35)), UPPER, ((255.5, 257), (287, 288.35))),
    Band(((128.4, 208.5), (215.4, 295.9)), LOWER, ((0, 8), (30.5, 81), (91.5, 95), (100, 107), (114.5, 119)), (POSTS_BOX, POST_LOWER)),
    Band(((128.4, 208.5), (-9, 208.5)), LOWER, ((-9, -4), (90, 98), (120, 128.4)), ((*POSTS_STRIP, RECESS_END), POST_STRIP),
         pages=(UNLIT, USUAL, USUAL, *[UNLIT] * 12)),  # film: the recess dark, two windows lit, and dark from u 71 on
    Band(((139, 199.4), (78.6, 199.4)), UPPER, (), (POSTS_MAIN, POST_UPPER)),
    Band(((139, 199.4), (146.5, 206.6)), UPPER, ((3.4, 7.0),)),  # L, read
    Band((BOX[0], BOX[1]), UNDER_BOX_GLASS, (), (POSTS_BOX, POST_UPPER), BOX_SUNK),
    # the pier's west side
    Band(((440.6, 241.8), (542.3, 241.8)), LOWER, ((474, 484), (515, 525)), (POSTS_U, POST_LOWER)),
    Band(((440.6, 241.8), (440.6, 255.5)), LOWER, ((241.8, 243.9), (251.6, 255.5))),  # L, read
    Band(((252.5, 255.5), (286.4, 255.5)), LOWER, ((275, 278),), (POSTS_U, POST_LOWER)),
    Band(((298.9, 255.5), (382.5, 255.5)), LOWER, ((320, 345), (356, 371)), (POSTS_U, POST_LOWER)),
    Band(((394.9, 255.5), (440.6, 255.5)), LOWER, ((417, 440.6),), (POSTS_U, POST_LOWER)),
    Band(((252.5, 255.5), (287.8, 255.5)), UPPER, ((275, 277),), (POSTS_U, POST_UPPER)),
    Band(((297.5, 255.5), (383.9, 255.5)), UPPER, (), (POSTS_U, POST_UPPER)),
    Band(((452.6, 255.5), (528.5, 255.5)), UPPER, ((452.6, 456),), (POSTS_U, POST_UPPER)),
    # the wings; at v 242.7 the garden's rim meets their walls
    *(Band(((u, 217.0), (u, 255.5)), LOWER, ((242.2, 243.9),)) for u in (286.4, 298.9, 382.5, 394.9)),
    *(Band(((u, 216.0), (u, 255.5)), UPPER, ((216, 223), (242, 255.5))) for u in (287.8, 297.5, 383.9, 393.5)),
    *(Band(((u0, 216.0), (u1, 216.0)), UPPER, ((u0, u0 + 2.85), (u1 - 2.85, u1))) for u0, u1 in ((287.8, 297.5), (383.9, 393.5))),
    # the south-west side, from the pier to the corner at the kerb; the jut's own sides and the small roofs L, read
    Band(((204.3, 207.1), (252.5, 255.5)), LOWER, ((18, 56),)), Band(((204.3, 207.1), (252.5, 255.5)), UPPER_WEST),
    Band(((204.3, 127.3), (204.3, 207.1)), LOWER, ((135, 153),)), Band(((204.3, 127.3), (204.3, 207.1)), UPPER_WEST, ((134, 143.5),)),
    *(Band(((214, 102.5), (214, 127.3)), row, ((102.5, 105), (113, 115.5), (122, 127.3))) for row in (LOWER, UPPER_WEST)),
    Band(((204.3, 127.3), (214, 127.3)), UPPER_WEST, ((204.3, 206.3), (211.2, 214))),
    *(Band(((204.3, 102.5), (214, 102.5)), row, ((204.3, 207.4), (211.2, 214))) for row in (LOWER, UPPER_WEST)),
    *(Band(((204.3, 84), (204.3, 102.5)), row) for row in (LOWER, UPPER_WEST)),
    Band(((204.3, 65), (204.3, 84)), UPPER),
    Band(((211.8, 65), (207.9, 78.5)), LOWER, ((0, 4.3), (11.8, 14.1))), Band(((207.9, 78.5), (206.3, 82)), LOWER),
    Band(((206.3, 82), (204.3, 84)), LOWER),
    *(Band(((212.5, 65), (218.9, 38.2)), row, ((22, 27.6),)) for row in (LOWER, UPPER_WEST)),
    Band(((221.3, -10), (220.9, 21.3)), LOWER, ((-1, 21.3),)), Band(((220.9, 21.3), (218.6, 38.16)), LOWER),
    Band(((209, 37), (209.6, -10)), (11.95, 15.05)), Band(((209.6, -10), (221.3, -10)), (12.75, 15.05), ((219.3, 221.3),)),
    *(Band(((221.3, -36.5), (221.3, -10)), row, ((-36.5, -29),)) for row in (LOWER, UPPER_WEST)),
    # beside the tower
    Band(((-49, 196.6), (-49, 229.6)), RAISED_GLASS, ((196.6, 199), (228.825, 229.6)), ((208.5, 218.5), 0.35), pages=(FEW, FEW, UNLIT)),
    Band(((-45.3, 229.6), (-45.3, 240)), RAISED_GLASS, ((239, 240),), pages=(UNLIT,)),
    Band(((-45.2, 240), (-45.2, 351)), SLOTS, ((279, 309.5), (326, 351)), pages=(FEW,)),
    Band(((-13.1, 240), (-13.1, 351)), SLOTS, ((281, 289), (294, 300), (339, 351)), pages=(FEW,)),
)  # fmt: skip
FLUSH = (  # a wall's two points, the places in it as in a Band, foot and head, material and tone
    (BANDS[0].line, ((358.5, 352.5),), LOWER, ("dark_gap", 1.0)),
    (BANDS[1].line, ((425.5, 424.4), (284.6, 283.5)), (12.3, 14.7), ("dark_gap", 1.0)),  # doors
    (BANDS[1].line, ((452.5, 445.4), (378.4, 372.5), (352.4, 346.5), (336.9, 331), (324.8, 321.7)), (12.5, 14.5), ("panel_grey", 0.85)),
    ((BOX[0], BOX[1]), ((1.1, 8.9), (15.2, 22.6), (28.9, 36.4), (42.7, 50.4), (56.6, 63.9), (69.1, 77.0), (83.3, 90.9), (97.1, 104.6)),
     (17.8, 20.1), ("panel_grey", 0.55)),
    (((128.4, 208.5), (-9, 208.5)), [(x - POST_STRIP / 2, x + POST_STRIP / 2) for x in POSTS_STRIP], LOWER,
     ("panel_grey", 0.40)),  # the raised block's metal, but unlit
    (((-46.3, 149.2), (-2, 149.2)), ((-32, -5),), (13.2, 14.0), ("dark_gap", 1.0)),  # M
    (((-49, 196.6), (-49, 229.6)), ((208.325, 208.675), (218.325, 218.675), (228.825, 229.175)), RAISED_GLASS, ("panel_grey", 1.0)),
)  # fmt: skip


# ---------------------------------------------------------------- the open storey under the walls (brief, "Under the storeys")
class Foot(NamedTuple):
    """An open storey along the building's outline, anticlockwise from one corner to another."""

    name: str
    ends: tuple
    parts: tuple  # from which corner on: the height of the walls' foot, and the soffit's material
    column: tuple  # its width, how far its front stands behind the face, and one every so many metres


FOOT_DEEP, SOFFIT_RISE = 4.70, 0.10  # 5 m in the brief: under the end of the second wing, 9.6 m wide, the two back walls would cross (S)
AIRFIELD_ROOF_FOOT = 4.10  # M, 0.3 m: the night film has an open front under a pale edge 1.35 m high, with lamps in it
GARDEN_FOOT = 4.60  # S: the garden's deck lies at 5.30, so its slab needs a foot lower than the walls beside it
COLUMN, COLUMN_C = (0.90, 0.80, POST_PITCH), (0.70, 1.20, 9.0)  # on the grid of the posts in the glass over them (M), F
AREA_C_FOOT = 3.40  # 3.75 in the brief: the scan's wall begins at 3.3 to 3.4, and the photo of September 2025 has 3.1
FEET = (
    Foot("west and airfield", ((221.3, -33.6), (-9, 208.5)), (
        ((221.3, -33.6), 4.60, "panel_grey"), ((233.016, 235.935), GARDEN_FOOT, "panel_grey"), ((286.4, 242.7), 5.20, "panel_grey"),
        ((298.9, 242.7), GARDEN_FOOT, "panel_grey"), ((382.5, 242.7), 5.20, "panel_grey"), ((394.9, 242.7), GARDEN_FOOT, "panel_grey"),
        ((440.6, 242.7), 5.20, "panel_grey"), ((128.4, 208.5), 4.60, "panel_grey"), ((55, 208.5), AIRFIELD_ROOF_FOOT, "panel_grey"),
        ((-3.7, 208.5), 4.60, "panel_grey"),
    ), COLUMN),
    Foot("kerb corner", ((177.7, -23), (218.8, -39.0)), (((177.7, -23), 4.60, "panel_grey"),), COLUMN),  # the hall's glass beside it goes down
    Foot("Boarding Area C", ((-13.1, 229.6), (-48.7, 196.6)), (  # to the strip beside the tower, which is open too
        ((-13.1, 229.6), AREA_C_FOOT, "panel_grey"), ((-45.2, 240), 3.60, "dark_gap"),
    ), COLUMN_C),
)  # fmt: skip
LINK_OPEN = ((218.8, -39.0), (221.3, -33.6)), 4.60, (224.4, -40.0)  # the link is 5.6 m wide, so it is open right through, on one column (S)
SLANT_WALL, PIER_FRONT = BANDS[4].line, 241.0  # the walls whose columns stand under the posts of their glass
FLOOR_PIECE = 20.0  # metres: a floor follows the ground in pieces no longer than this
FLOOR_OUT, FLOOR_H = 0.40, (0.12, 0.30)  # the floor's edge behind the face; over the ground there and at the back wall (floor_level)

# ---------------------------------------------------------------- fixed walkways of the jet bridges (brief: L; columns F)
WALKWAY_WIDE, WALKWAY_HIGH = 3.0, 3.13  # so the undersides at 5.22 lie 0.02 m over the walls' foot, and the two share no plane
WALKWAY_IN = 0.005  # it ends just inside its wall: 0.06 m of its top hidden there could draw a dash
WALKWAY_POST = 0.6, 1.0, 14.0  # its columns' width, how far the last stands before its end, and one more every so many metres (S)


class Walkway(NamedTuple):
    """A fixed walkway: its middle line from the wall to a blunt end, and its roof's height at each point of that line. hall is the wider and higher
    piece by the wall that some have: how long and wide it is, and its roof's height."""

    path: tuple
    tops: tuple
    hall: tuple = ()


def on_slant(s, off):
    """A place on the slanting strip's wall, s metres from its first corner, or off metres before it."""
    way = np.array([87.0, 87.4]) / math.hypot(87.0, 87.4)
    return tuple(np.array([128.4, 208.5]) + s * way + off * np.array([-way[1], way[0]]))


LEVEL, HALL_C = (8.35, 8.35), (3.75, 3.9, 8.60)
WALKWAYS = {  # L, read along the middle of each in steps of 1 or 2 m, within 0.15 m. They end where the round head of the bridge begins
    "airfield side": [Walkway(((u, 295.9), (u, 308.0)), (8.35, 7.50)) for u in (264.6, 305.6, 350.5, 392.4, 436.0, 475.4, 518.0)],
    "slanting strip": [Walkway((on_slant(s, 0), on_slant(s, 9.0)), (8.35, 7.95)) for s in (32, 93, 102.5, 117)],
    "pier's end": [Walkway(((542.3, v), (553.0, v)), LEVEL) for v in (248.7, 266.5, 271.5, 290.5)],
    "west side": [
        Walkway(((477.3, 241.8), (477.3, 220.0)), LEVEL), Walkway(((482.1, 241.8), (482.1, 241.0), (491.0, 229.8)), (8.35, 8.35, 8.30)),
        Walkway(((517.2, 241.8), (517.2, 241.0), (526.6, 229.3), (550.65, 215.97), (559.8, 210.9)), (8.35, 8.35, 8.32, 8.32, 7.70)),
        Walkway(((522.7, 241.8), (522.7, 241.0), (529.2, 231.4), (559.0, 229.3)), (8.35, 8.35, 8.32, 8.35)),
        Walkway(((294.5, 216.0), (294.5, 188.0)), (13.45, 11.85)),  # from the upper storey: both aerials too
        Walkway(((298.9, 223.0), (304.0, 223.0)), (6.95, 7.00)), Walkway(((394.9, 221.6), (397.7, 221.6), (397.7, 201.0)), (7.90, 7.90, 6.60)),
        Walkway(((298.9, 230.2), (315.0, 230.2)), (8.35, 8.31)), Walkway(((394.9, 231.8), (403.0, 231.8)), (8.35, 8.30)),
        Walkway(((208.8, 127.3), (208.8, 142.0)), LEVEL),
    ],
    "Boarding Area C": [
        Walkway(((-45.2, 278.5), (-53.4, 278.5), (-53.4, 296.0)), (7.41, 7.41, 7.38), HALL_C),
        Walkway(((-13.1, 278.5), (-4.9, 278.5), (-4.9, 263.0)), (7.41, 7.41, 7.40), HALL_C),
        Walkway(((-45.2, 329.1), (-50.2, 329.1), (-55.5, 335.5)), (7.42, 7.41, 7.08)),
        Walkway(((-13.1, 320.5), (-4.9, 320.5), (-4.9, 313.0)), (7.41, 7.40, 7.38), HALL_C),
        Walkway(((-9.442, 342.6), (-5.0, 342.44), (-5.0, 338.0)), (7.41, 7.40, 7.39)),
        Walkway(((-45.3, 231.6), (-53.0, 231.6), (-68.0, 232.0)), (7.45, 7.00, 6.75), (3.7, 3.7, 8.50)),
    ],
}  # fmt: skip

# ---------------------------------------------------------------- the kerb front under its panes (brief, "Kerb front")
FRONT_BEAM, FRONT_EDGE = (9.20, 9.90), 17.95  # F; its edge band M. The beam lies flush with the panes, 0.1 m before the brief's (S)
SHOP_RADIUS, SHOP, SHOP_KERB, PANE_WIDE = 155.6, (6.15, 9.19), 5.53, 1.6885  # M; its kerb's foot lies in the slab
KERB_END = -5.998  # degrees: from this joint of the front to its south end the wall goes down to the ground (S)
KERB_DEEP, KERB_PARTS = SHOP_RADIUS - FRONT_RADIUS, (9.50, FRONT_BEAM[0], 9.90, FRONT_BEAM[0])  # walls' feet: north block, front, entrance box, front
SLAB_RADII, SLAB_NORTH, SLAB_WEST, SLAB_TOP, SLAB_THICK = (146.5, 155.65), (143.0, 150.25), -46.25, 5.63, 0.90  # top L, the rest S
KERB_COLUMN, KERB_COLUMNS, KERB_COLUMNS_NORTH = (
    (0.80, 147.9),
    np.arange(-6, 77, 6.0),
    (-40.0, -25.0, -10.0, 5.0, 20.0),
)  # S; the radius of their middles
CANOPY_RADII, CANOPY_TOP, CANOPY_FOOT = (150.2, 154.605), (9.76, 9.62), (9.64, 9.52)  # at its outer edge and at the wall (L)
CANOPY_END = -2.244  # degrees, the joint of the front nearest to -2.3 (L)
CANOPY_NORTH = (-45.25, -2.02), (145.3, 150.205), 9.40  # L
ARM_WIDE, ARM_HIGH, ARM_REACH, ARM_LIGHT = 0.20, (9.05, 9.30), (150.5, 154.66), (151.0, 154.0)  # F, dusk photo: radii from and to
# Door portals. The photo of 12 August 2025 has one at angle 16.6, 7.9 m wide between its outer sides, its front at radius 154.8 (M, 0.3 m). The
# brief had it at 12 and 5.2 m wide. The other three stand where the brief puts them (S).
PORTALS, PORTAL_WIDE, PORTAL_LEG, PORTAL_FRONT = (78.0, 60.0, 32.0, 16.6), 7.90, (0.45, 0.35), 154.80  # its leg's width and its lintel's height
PORTAL_FOOT, PORTAL_TOP, DOOR_WIDE, DOOR_TOP = 5.60, (9.18, 9.30), 3.60, 8.80
BAYS_WIDE, COUNTER_TOP = 3 * PANE_WIDE, 6.70  # open bays with counters south of each portal: 7.7 m or more in the photo, three as in the brief
# The name (M): in the photo of 12 August 2025 it runs from 53.2 to 37.1 m along the front from angle 0, its foot at 14.65 (pixels 2254, 1249 to
# 3651, 1246), its capitals 1.21 m high and its tallest letters 1.25. The owner has it 1.35 m high.
NAME, NAME_ALONG, NAME_FOOT, NAME_HIGH, NAME_PROUD = "Harvey Milk Terminal", (53.16, 37.07), 14.65, 1.35, 0.06

# The wall at the front's south end, in line with v -23: clear panes from the ground up before the lit hall, in a near-black metal frame (L: the scan
# has no more returns there than at any pane; M from the architects' dusk photo, 0.4 m). Between two rows 0.08 m of the frame are left.
HALL_CORNER, HALL_GLASS, HALL_BAY = (177.7, -23), (155.5, 177.05), 1.45
HALL_ROWS = (0.95, 1.76), (1.84, 4.46), (4.54, 7.16), (7.24, 9.86), (9.94, 12.56), (12.64, 15.30)
HALL_FRAME = 152.9, 17.53  # where the frame begins beside the front, and its head

# ---------------------------------------------------------------- the garden roof's planting (N, May 2024: twelve pieces between paved strips)
PLANTED = (
    ((242.9, 242.1), (245.7, 239.7), (250.0, 242.6), (251.2, 250.0)), ((254.0, 253.0), (256.0, 247.0), (264.3, 246.8), (255.6, 253.1)),
    ((266.5, 246.8), (275.7, 247.0), (275.9, 253.2), (273.5, 253.2)), ((277.6, 253.0), (277.8, 248.3), (280.0, 247.8), (283.6, 253.2)),
    ((301.6, 253.0), (304.2, 249.5), (307.2, 247.8), (320.0, 253.0)), ((318.1, 246.8), (331.9, 246.8), (329.0, 253.2), (324.1, 253.2)),
    ((339.1, 252.8), (342.1, 247.2), (346.0, 246.8), (340.6, 252.9)), ((348.9, 247.0), (363.5, 247.0), (357.5, 253.3), (353.0, 253.3)),
    ((361.6, 253.3), (372.1, 249.5), (375.1, 248.3), (380.0, 253.2)), ((397.6, 252.8), (400.6, 249.1), (403.2, 247.3), (413.4, 252.8)),
    ((420.0, 246.7), (429.0, 246.7), (422.4, 252.8), (420.1, 252.8)), ((431.4, 246.7), (438.5, 246.7), (437.7, 252.4)),
)  # fmt: skip

# ---------------------------------------------------------------- paints (brief, "Materials")
GLASS_TINT = (7.667,) * 3
MATERIALS = {  # colour, by which a picture is multiplied; roughness, reflection, tint of the reflection
    "roof_white": ("#DCDBD6", 0.90, 1.0, (1, 1, 1)), "panel_grey": ("#D3D4D0", 0.55, 1.0, (1, 1, 1)), "panel_lit": ("#D3D4D0", 0.55, 1.0, (1, 1, 1)),
    "metal_dark": ("#7F8285", 0.50, 1.0, (1, 1, 1)), "dark_glass": ("#FFFFFF", 0.15, 0.3, GLASS_TINT),
    "front_glass": ("#FFFFFF", 0.20, 0.3, GLASS_TINT),
    "canopy_glass": ("#FFFFFF", 0.85, 1.0, (1, 1, 1)), "solar": ("#8B8E92", 0.85, 1.0, (1, 1, 1)), "roof_brown": ("#B7B1A4", 0.90, 1.0, (1, 1, 1)),
    "wood": ("#5F4D43", 0.70, 1.0, (1, 1, 1)), "garden": ("#9C9B95", 0.92, 1.0, (1, 1, 1)), "dark_gap": ("#3A3C3E", 0.90, 0.3, (1, 1, 1)),
}  # fmt: skip
PICTURED = "panel_grey", "panel_lit", "dark_glass", "front_glass", "canopy_glass", "solar", "roof_brown"


def tint(material, colour, light=1.0):
    """What a vertex has to carry for a part to come out in a colour, light times as strong, on a material."""
    return light * textures.to_linear(textures.rgb(colour)) / textures.to_linear(textures.rgb(MATERIALS[material][0]))


WALL_TINT, STEEL_TINT, PLANT_TINT = (tint("panel_grey", colour) for colour in ("#C3C6C8", "#828789", "#A9ADAF"))
PLANTED_GREEN = "#6F7458"
AREA_C_TONE, WELL_TONE, EDGE_BAND_TONE = 0.88, 0.55, 1.0
PAVEMENT, STONE = "#7E7F80", tint("panel_grey", "#A0A3A3")  # M: 0.54 and 0.77 of the panes over them, the first under open sky
RIM_HIGH = 0.35  # a rim's outer face, paler than the wall under it
BAR_EVERY, RIB_EVERY = 1.5, 0.45  # window bars (F) and ribs of the brown roof
LIT_BEYOND, LIT_WEST = 0.17, 240.0  # which way a wall must look at least to be lit from the apron: within 80 degrees of +v; and the whole pier

# ---------------------------------------------------------------- pictures: metres and pixels
GLASS_SHEET, GLASS_PANES, GLASS_BAR, GLASS_RAIL = 1024, 5, 0.08, 0.72  # F, night film: bars and one level bar at this part of the height
GLASS_STRIPS = {"lower": (10, 450, 4.45), "upper": (462, 762, 2.90), "shop": (774, 1014, 3.05)}  # first and last row, metres
GLASS_LIGHT, FRONT_LIGHT_SHEET = (256, 1024), 512  # the pictures of the light: wide and high, all pages, about 30 pixels a metre both ways; square
FRONT_SHEET, FRONT_JOINT = 1024, 0.06
FRONT_STRIPS = {"lower": (8, 392), "upper": (400, 784), "canopy": (796, 892), "skylight": (904, 976), "pavement": (988, 1000), "light": (1012, 1018)}
SKYLIGHT_BAYS = 8  # side by side in the picture: with one, the renderer shrank it so far that the skylights took the mean of the whole sheet
TILE, TILE_METRES, TILE_JOINT = 512, (6.0, 4.70), (0.03, 0.92)  # upright joints every 3.0 m, level ones at h 5.65, 10.35 and 15.05
SHEET_WIDE, SHEET_HIGH, SOLAR_GAP = 512, 128, 0.25  # solar rows on its left half, ribs on its right: both run on upward
SHINE_LEFT = 0.10  # how much of the glass's reflection a bar or joint keeps

UP, DOWN = (0, 0, 1), (0, 0, -1)
PLACES, NEAR = 4, 1.2e-4  # corners are kept to 0.1 mm; a corner this near to an edge lies on it
MERGED = 1e-3  # places in the plan this near to each other, or to a line, become one: no triangle is thinner
LOW_STEP = 0.36  # a step between two roofs no higher than this has the upper roof's covering, not a wall's
SAME = 0.004  # heights this near to each other at one corner are one height


class Look(NamedTuple):
    """What a face looks like: its material, how light it is beside the material's colour, and its place on the material's picture,
    a function of a corner."""

    material: str
    tone: float = 1.0
    drawn: object = None


ROOF, PANEL, METAL, DARK, PAVING = (Look(name) for name in ("roof_white", "panel_grey", "metal_dark", "dark_gap", "garden"))
PANEL = PANEL._replace(tone=WALL_TINT)
EDGE, STEEL, PLANT_SIDE = (Look("panel_grey", tone) for tone in (1.0, STEEL_TINT, PLANT_TINT))
PANEL_LIT, WOOD = PANEL._replace(material="panel_lit"), Look("wood")
ROOF_C, PLANT_TOP, KERB_STONE, SLAB_LOOK = (
    Look("roof_white", AREA_C_TONE),
    Look("roof_white", tint("roof_white", "#A9ADAF")),
    Look("panel_grey", STONE),
    Look("roof_white", tint("roof_white", PAVEMENT)),
)
COUNTER = Look("panel_lit", STONE)  # it glows as softly as the walls
# So does the pavement, from a strip of the front's picture: panel_lit is too glossy for it and shone L* 53 under cloud, where matt stone has 41 (D).
SLAB_LIT = Look("canopy_glass", 1.0, lambda _: (0.5, front_v("pavement", 0.5)))
LATTICE_LOOK = Look("panel_grey", WALL_TINT)  # as PANEL, but lit() lights only that one: the bars over the wells stay dark
EDGE_BAND, WELL_FLOOR_LOOK = Look("roof_white", EDGE_BAND_TONE), Look("roof_white", WELL_TONE)
BROWN = Look("roof_brown", 1.0, lambda p: (0.75, p[1] / RIB_EVERY))


def lit(look, out, place_):
    """A wall's look: the paint of its own that a wall has which the apron's lamps light. Louvres, steel and stone keep theirs."""
    if not any(look is plain for plain in (PANEL, EDGE)):
        return look
    in_area_c = place_[0] < -9 and place_[1] > 229.5
    return look._replace(material="panel_lit") if out[1] > LIT_BEYOND or place_[0] > LIT_WEST or in_area_c else look


def panel_spot(out):
    """Where a point of an upright wall lies on the tile of panels."""
    along_ = normalised(np.array([-out[1], out[0]]))
    return lambda p: (p[:2] @ along_ / TILE_METRES[0], (p[2] - LOWER[0]) / TILE_METRES[1])


# ================================================================ closed shapes of flat faces
class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it."""

    def __init__(self, name):
        self.name, self.faces = name, []

    def add(self, corners, what, out):
        """out is a rough outward direction."""
        rings, out = [np.round(np.asarray(corners, float), PLACES)], np.asarray(out, float)
        if what.drawn is None and abs(out[2]) < 0.3 and what.material in ("panel_grey", "panel_lit"):
            what = what._replace(drawn=panel_spot(out))
        if abs(out[2]) < 0.3 and what.material != "dark_gap":  # rows for the darkening at the ground
            for over in (0.0, 0.15, 0.30, 1.40):
                rings = [part for ring in rings for part in self._cut(ring, [p[2] - ground(p[0], p[1]) - over for p in ring])]
        self.faces += [(ring, what, out) for ring in rings]

    @staticmethod
    def _cut(ring, off):
        """The parts of a face on both sides of a line. off is how far each of its corners lies beyond it."""
        if min(off) > -1e-3 or max(off) < 1e-3:
            return [ring]
        parts = []
        for side in (-1, 1):
            kept = []
            for a, b, da, db in zip(ring, [*ring[1:], ring[0]], off, [*off[1:], off[0]]):
                if da * side >= 0:
                    kept.append(a)
                if da * db < 0:
                    kept.append(np.round(a + (b - a) * da / (da - db), PLACES))
            parts.append(kept)
        return parts

    @staticmethod
    def _noded(ring, nodes):
        found = []
        low, high = np.min(ring, axis=0) - 1e-3, np.max(ring, axis=0) + 1e-3
        nodes = nodes[((nodes >= low) & (nodes <= high)).all(1)]
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            long = np.linalg.norm(b - a)
            if long < 1e-6:
                continue
            way = (b - a) / long
            along = (nodes - a) @ way
            on = np.flatnonzero((along > NEAR) & (along < long - NEAR))
            on = on[np.linalg.norm(nodes[on] - a - np.outer(along[on], way), axis=1) < NEAR]
            found += [a, *(nodes[i] for i in on[np.argsort(along[on])])]
        return found

    def _filled(self, ring, out):
        """The triangles of a face with all its corners."""
        if len(ring) == 3:
            return [ring]
        flat = [i for i in range(3) if i != int(np.argmax(np.abs(out)))]
        edges = [(i, (i + 1) % len(ring)) for i in range(len(ring))]
        _, _, faces, came, *_ = delaunay_2d_cdt([tuple(p[flat]) for p in ring], edges, [], 1, 1e-7)
        if any(not came[i] for face in faces for i in face):
            raise ValueError(f"{self.name}: a face crosses itself: {np.round(ring, 2).tolist()}")
        return [[ring[came[i][0]] for i in face] for face in faces]

    def solid(self):
        """The shape in the model's own numbers."""
        made = Solid(self.name)
        nodes = np.unique(np.concatenate([ring for ring, *_ in self.faces]), axis=0)
        for ring, what, out in self.faces:
            kept = self._filled(self._noded(ring, nodes), out)
            if not kept:
                raise ValueError(f"{self.name}: a face without width: {np.round(ring, 4).tolist()}")
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            flat = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            turned, flat = flat @ out < 0, normalised(flat * np.sign(flat @ out))
            upright = abs(out[2]) < 0.3
            if np.max(what.tone) > 1:
                raise ValueError(f"{self.name}: a tone of {what.tone} on {what.material}: the file cuts a vertex colour at 1")
            for corner in kept:
                corner = corner[::-1] if turned else corner
                tones = [what.tone * (ground_shade(p[2] - ground(p[0], p[1])) if upright else 1.0) for p in corner]
                made.face([p - ORIGIN for p in corner], what.material, what.drawn and [what.drawn(p) for p in corner], [flat] * 3, tones)
        return made


class Cell(NamedTuple):
    """A part of a wall that looks different: from and to along the wall, foot and head. A sunk one stands that far, along u and v, from
    the wall, its sides closed: neighbouring pieces of a wall then find the same corners. frame is for sunk cells side by side in one opening: where
    that begins and ends, and the look of its sides, which else have the wall's."""

    start: float
    end: float
    foot: float
    head: float
    look: Look
    sunk: tuple = ()
    frame: tuple = ()


def axis_of(a, b):
    """The direction, u or v, in which the places along a wall are counted. At 45 degrees it is v."""
    return 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) + 1e-6 else 1


def wall(shell, ends, heights, looks):
    """An upright wall between two points seen from above. heights are its feet and its heads at both ends; looks is its outward
    direction, the cells in it, of which the last one wins, and its own look. Cells count along u or v, whichever way the wall runs."""
    (low, high), (out, cells, base) = heights, looks
    a, b = (np.asarray(p, float) for p in ends)
    axis = axis_of(a, b)
    if a[axis] > b[axis]:
        a, b, low, high = b, a, low[::-1], high[::-1]
    span = (a[axis], b[axis])
    line = lambda pair: lambda x: float(np.interp(x, span, pair))
    under, over = line(low), line(high)
    cells = [c for c in cells if c.start < span[1] - 1e-6 and c.end > span[0] + 1e-6 and c.foot < max(high) and c.head > min(low)]
    cuts = sorted({*span, *(round(x, 5) for c in cells for x in (c.start, c.end) if span[0] + 1e-4 < x < span[1] - 1e-4)})
    rows = sorted({round(h, 5) for c in cells for h in (c.foot, c.head) if max(low) + 1e-4 < h < min(high) - 1e-4})
    levels = [under, *((lambda x, h=h: h) for h in rows), over]

    def which(x, h):
        return max((k for k, c in enumerate(cells) if c.start < x < c.end and c.foot < h < c.head), default=-1)

    open_runs = {}
    for r, between in enumerate(pairwise(levels)):
        still = {}
        for run in _runs(cuts, between, which):
            still[run] = open_runs.pop(run, r)
        for run, start in open_runs.items():
            _pane(shell, (a, b, axis), run, (levels[start], levels[r]), (out, cells, base))
        open_runs = still
    for run, start in open_runs.items():
        _pane(shell, (a, b, axis), run, (levels[start], levels[-1]), (out, cells, base))


def _runs(cuts, between, which):
    """The stretches of one row of a wall that show one cell: from, to and the cell's number."""
    runs = []
    for x0, x1 in pairwise(cuts):
        middle = (x0 + x1) / 2
        k = which(middle, sum(height(middle) for height in between) / 2)
        if runs and runs[-1][2] == k:
            runs[-1][1] = x1
        else:
            runs.append([x0, x1, k])
    return map(tuple, runs)


def _pane(shell, line, run, heights, looks):
    (a, b, axis), (x0, x1, k), (foot_of, head_of), (out, cells, base) = line, run, heights, looks
    at = lambda x: a + (b - a) * (x - a[axis]) / (b[axis] - a[axis])
    corners = [(*at(x0), foot_of(x0)), (*at(x1), foot_of(x1)), (*at(x1), head_of(x1)), (*at(x0), head_of(x0))]
    kept = [c for i, c in enumerate(corners) if math.dist(c, corners[i - 1]) > 1e-4]
    if len(kept) < 3:
        return
    if k >= 0 and cells[k].sunk:
        _recess(shell, corners, (x0, x1, cells[k]), base)
    else:
        shell.add(kept, cells[k].look if k >= 0 else base, (*out[:2], 0.0))


def _recess(shell, corners, part, base):
    """Part of a sunk cell, from x0 to x1 along its wall: the pane, and the sides that close it where the cell itself ends. Its sill falls outward."""
    x0, x1, cell = part
    if max(abs(corners[i][2] - h) for i, h in enumerate((cell.foot, cell.foot, cell.head, cell.head))) > 1e-3:
        raise ValueError(f"{shell.name}: glass at {np.round(corners[0], 2).tolist()} does not fit into its wall")
    first, last, sides = cell.frame or (cell.start, cell.end, base)
    front = [np.array(c) for c in corners]
    back = [c + [*cell.sunk, SILL_FALL if i < 2 else -HEAD_FALL] for i, c in enumerate(front)]
    shell.add(back, cell.look, (*np.negative(normalised(cell.sunk)), 0.0))
    middle = sum(front) / 4
    for i, ends in enumerate((True, abs(x1 - last) < 1e-3, True, abs(x0 - first) < 1e-3)):
        if ends:
            j = (i + 1) % 4
            shell.add([front[i], front[j], back[j], back[i]], sides, middle - (front[i] + front[j]) / 2)


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def closed(points):
    """The edges round an outline."""
    return list(pairwise([*points, points[0]]))


def outward(a, b):
    """The way out of the edge from a to b of an anticlockwise outline."""
    return np.array([b[1] - a[1], a[0] - b[0], 0.0]) / math.dist(a, b)


def block(name, outline, low, high, looks):
    """A closed block over an outline, anticlockwise. low and high are functions of u and v; looks are (sides, top, foot)."""
    shell, (sides, top, under) = Shell(name), looks
    base, lid = ([(*p, height(*p)) for p in outline] for height in (low, high))
    for (a, b), (d, c) in zip(closed(base), closed(lid)):
        shell.add([a, b, c, d], sides, outward(a, b))
    shell.add(lid, top, UP)
    shell.add(base, under, DOWN)
    return shell.solid()


# ================================================================ the plan: all roofs side by side
def within(points, outline):
    """Which of many places lie inside an outline."""
    ring = np.asarray(outline, float)
    return between(points, ring, np.roll(ring, -1, axis=0))


def between(points, a, b):
    """Which of many places lie inside the edges from each a to its b, in any order."""
    points = np.asarray(points, float)
    x, y = points[:, :1], points[:, 1:2]
    crosses = (a[:, 1] > y) != (b[:, 1] > y)
    with np.errstate(divide="ignore", invalid="ignore"):
        left = x < a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])
    return (crosses & left).sum(1) % 2 == 1


class Ramp(NamedTuple):
    """A height that changes evenly from one v to another."""

    ends: tuple  # both v, rising
    heights: tuple

    def at(self, v):
        return float(np.interp(v, self.ends, self.heights))

    def __sub__(self, lower):
        return Ramp(self.ends, tuple(h - lower for h in self.heights))


def highest(height):
    return max(height.heights) if isinstance(height, Ramp) else height


class Side(NamedTuple):
    """One side of a roof with a rim: its kind of edge, the rim's top, and the deck behind it, each a height or a Ramp."""

    kind: str
    rim: object
    deck: object

    def section(self, folded):
        """The edge's section inward: distance from the outer face and height. folded edges have a corner at SECOND under the rim."""
        wide, second, fall, begins, inward = EDGES[self.kind]
        lip, middle, deck = highest(self.rim) - inward, highest(self.rim) - SECOND, highest(self.deck)
        if fall is None:
            second = wide + (begins - wide) * (lip - middle) / (lip - deck)
        else:
            begins = second + (middle - deck) / fall
        return [(0.0, self.rim), (wide, self.rim - inward), *([(second, self.rim - SECOND)] if folded else []), (begins, self.deck)]


class Facet(NamedTuple):
    """A flat part of a roof: its outline seen from above, and its height as the three numbers of a plane."""

    outline: list
    plane: np.ndarray

    def height(self, points):
        return np.column_stack([np.ones(len(points)), points]) @ self.plane


def flat_at(outline, height):
    return Facet(outline, np.array([height, 0.0, 0.0]))


def through(corners):
    """The facets through three corners, or four that need not lie in one plane, each u, v and h. None where they have no width."""
    corners = [np.asarray(c, float) for c in corners]
    corners = [c for i, c in enumerate(corners) if math.dist(c[:2], corners[i - 1][:2]) > 1e-3]
    if len(corners) < 3:
        return []
    ring = np.array(corners[:3])
    sides = np.column_stack([np.ones(3), ring[:, :2]])
    if abs(np.linalg.det(sides)) < 1e-6:
        return through(corners[1:]) if len(corners) == 4 else []
    facet = Facet([tuple(c[:2]) for c in corners], np.linalg.solve(sides, ring[:, 2]))
    if len(corners) == 3 or abs(facet.height([corners[3][:2]])[0] - corners[3][2]) < 1e-3:
        return [facet]
    return through(corners[:3]) + through([corners[0], *corners[2:]])


def anticlockwise(corners):
    """Corners with the side that begins at each, u, v and Side or None, turned to run anticlockwise."""
    ring = np.array([c[:2] for c in corners], float)
    after = np.roll(ring, -1, axis=0)
    if (ring[:, 0] * after[:, 1] - after[:, 0] * ring[:, 1]).sum() > 0:
        return corners
    n = len(corners)
    return [(*corners[n - 1 - k][:2], corners[(n - 2 - k) % n][2]) for k in range(n)]


def strips(corners):
    """The facets behind the rims of an anticlockwise outline, the rims' tops first. Beside a side without a rim they end on its line."""
    n, folded = len(corners), any(side and side.kind != "A" for *_, side in corners)
    level = [(0.0, None)] * (4 if folded else 3)
    sections = [side.section(folded) if side else level for *_, side in corners]
    points = [np.array(c[:2], float) for c in corners]
    ways = [normalised(b - a) for a, b in closed(points)]
    into = [np.array([-w[1], w[0]]) for w in ways]

    def corner(i, side, k):
        """The corner i of ring k, as the strip behind that side has it."""
        before, turn = (i - 1) % n, np.cross(np.append(ways[i - 1], 0), np.append(ways[i], 0))[2]
        if abs(turn) < 0.008:  # two sides of one line: each strip ends square
            p = points[i] + into[side] * sections[side][k][0]
        else:
            p = points[i] + np.linalg.solve([into[before], into[i]], [sections[before][k][0], sections[i][k][0]])
        height = sections[side][k][1]
        return (*p, height.at(p[1]) if isinstance(height, Ramp) else height)

    found = []
    for k in range(len(level) - 1):
        for i in (i for i in range(n) if corners[i][2]):
            j = (i + 1) % n
            found += through([corner(i, i, k), corner(j, i, k), corner(j, i, k + 1), corner(i, i, k + 1)])
    return found


class Mass:
    """One roof: its corners with their sides, and its decks, facets of which the first over a place counts.

    looks holds what differs from white roofs over pale panel: roof(centre), walls, cells(out, ends) and the lines along which the roof's
    look changes. A mass that is open is a hole: nothing is built there.
    """

    def __init__(self, name, corners, decks, *, looks=None, is_open=False):
        corners, looks = anticlockwise(corners), looks or {}
        self.name, self.outline, self.is_open = name, [c[:2] for c in corners], is_open
        self.facets = [*strips(corners), *(d if isinstance(d, Facet) else flat_at(self.outline, d) for d in decks)]
        self.roof, self.walls = looks.get("roof", lambda _: ROOF), looks.get("walls", PANEL)
        self.cells = looks.get("cells", lambda *_: ())
        self.has_rim = any(side for *_, side in corners)
        self.lines = [line for f in self.facets for line in closed(f.outline)] + closed(self.outline) + looks.get("lines", [])


def bare(points):
    """Corners whose sides have no rim."""
    return [(*p, None) for p in points]


def rimmed(points, side):
    return [(*p, side) for p in points]


class Zone(NamedTuple):
    """A part of the building that is open below, up to its soffit, which rises from the outer walls' foot inward."""

    outline: list
    line: np.ndarray  # the outer walls' foot
    height: float
    rise: float
    soffit: Look
    back: Look
    cells: object = lambda *_: ()  # what stands in its back wall, as in a Mass

    def level(self, place_):
        """The soffit's height."""
        a, b = self.line[:-1], self.line[1:]
        part = np.clip(((place_ - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)
        far = np.linalg.norm(a + part[:, None] * (b - a) - place_, axis=1).min()
        return self.height + self.rise * min(1.0, round(far / FOOT_DEEP, 3))


class Plan:
    """Roofs as one closed shape, down to low, which gives the height at a place. Of two masses over one place the first in the list counts."""

    def __init__(self, name, masses, *, low=lambda _: LOW, lines=()):
        self.shell, self.masses, self.low, self.zones, self.open = Shell(name), masses, low, [], {}
        lines = [line for part in masses for line in part.lines] + list(lines)
        lines = [line for line in lines if math.dist(*line) > 2 * MERGED]
        points = [p for line in lines for p in line]
        found, _, faces, *_ = delaunay_2d_cdt(points, [(2 * i, 2 * i + 1) for i in range(len(lines))], [], 0, MERGED)
        self.points, faces = np.round(np.array([tuple(p) for p in found]), PLACES), np.array(faces)
        a, b, c = (self.points[faces[:, i]] for i in range(3))
        area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        centres = (a + b + c) / 3
        self.owner = self._owners(centres, [m.outline for m in masses])
        kept = np.flatnonzero(self.owner >= 0)
        kept = kept[[not masses[self.owner[k]].is_open for k in kept]]
        if (area[kept] <= 0).any():
            raise ValueError(f"{name}: rounding turned a triangle over at {centres[kept][area[kept] <= 0][:5].round(3).tolist()}")
        self.faces, self.owner, self.centres = faces[kept], self.owner[kept], centres[kept]
        self.tops = self._heights()
        self.sides = {(face[i], face[(i + 1) % 3]): k for k, face in enumerate(self.faces) for i in range(3)}

    def stretch(self, ends):
        """The numbers of the points along the building's outline from one corner to another, anticlockwise."""
        after = {a: b for a, b in self.sides if (b, a) not in self.sides}
        rim = np.array(list(after))
        first, last = (rim[np.linalg.norm(self.points[rim] - p, axis=1).argmin()] for p in ends)
        if max(math.dist(self.points[i], p) for i, p in zip((first, last), ends)) > 0.05:
            raise ValueError(f"{self.shell.name}: the outline has no corner at one of {ends}, but at {self.points[[first, last]].tolist()}")
        path = [first]
        while path[-1] != last:
            path.append(after[path[-1]])
        return path

    def cut(self, path, inner, height, looks, rise=0.0):
        """Opens the storey between a stretch of the outline and a line behind it, up to height. looks are its soffit, its back walls and, if any,
        the cells in them."""
        ring = [tuple(p) for p in [*self.points[path], *inner]]
        ring = [p for i, p in enumerate(ring) if math.dist(p, ring[i - 1]) > MERGED]
        self.zones.append(Zone(ring, self.points[path], height, rise, *looks))
        self.open |= dict.fromkeys(pairwise(path), height)

    @staticmethod
    def _owners(centres, outlines):
        """The number of the first outline round each place, or -1."""
        found = np.full(len(centres), -1)
        for k in range(len(outlines) - 1, -1, -1):
            found[within(centres, outlines[k])] = k
        return found

    def _heights(self):
        """The top of each triangle's corners."""
        tops = np.empty((len(self.faces), 3))
        for m, part in enumerate(self.masses):
            mine = np.flatnonzero(self.owner == m)
            which = self._owners(self.centres[mine], [f.outline for f in part.facets])
            if (which < 0).any():
                raise ValueError(f"{part.name}: no deck at {self.centres[mine][which < 0][:3].round(2).tolist()}")
            for f in np.unique(which):
                faces = mine[which == f]
                tops[faces] = part.facets[f].height(self.points[self.faces[faces]].reshape(-1, 2)).reshape(-1, 3)
        at = defaultdict(list)
        for k, i in np.ndindex(tops.shape):
            at[self.faces[k, i]].append((k, i))
        for corners in at.values():
            self._level(tops, tuple(np.array(corners).T))
        return tops

    @staticmethod
    def _level(tops, corners):
        """Makes heights that meet in one corner of the plan, and differ by rounding only, one height."""
        found = tops[corners]
        order = np.argsort(found)
        steps = np.concatenate([[0], np.cumsum(np.diff(found[order]) > SAME)])
        for step in range(steps[-1] + 1):
            group = order[steps == step]
            found[group] = round(float(found[group].mean()), PLACES)
        tops[corners] = found

    def _lid(self, k, pair=None):
        """The top corners of a triangle, or of the edge between two of its corners."""
        face = list(self.faces[k])
        return [(*self.points[i], self.tops[k, face.index(i)]) for i in (pair or face)]

    def solid(self):
        for k, face in enumerate(self.faces):
            self.shell.add(self._lid(k), self.masses[self.owner[k]].roof(self.centres[k]), UP)
            for pair in pairwise([*face, face[0]]):
                self._wall(k, pair, self.sides.get(pair[::-1]))
        self._underside()
        return self.shell.solid()

    def _underside(self):
        """The building's underside: soffits over the open storeys, and the level at the walls' feet everywhere else. It has its own
        triangles, so that the edges of an open storey do not cut the roofs."""
        edge = np.array([pair for pair in self.sides if pair[::-1] not in self.sides])
        lines = [*self.points[edge], *(line for zone in self.zones for line in closed(zone.outline))]
        ends = [tuple(p) for line in lines for p in line]
        found, _, faces, *_ = delaunay_2d_cdt(ends, [(2 * i, 2 * i + 1) for i in range(len(lines))], [], 0, 1e-5)
        spots, faces = np.round(np.array([tuple(p) for p in found]), PLACES), np.array(faces)
        faces = faces[between(spots[faces].mean(1), self.points[edge[:, 0]], self.points[edge[:, 1]])]
        owner = self._owners(spots[faces].mean(1), [zone.outline for zone in self.zones])
        sides = {(face[i], face[(i + 1) % 3]): k for k, face in enumerate(faces) for i in range(3)}
        level = lambda k, i: self.zones[owner[k]].level(spots[i]) if owner[k] >= 0 else self.low(spots[i])
        for k, face in enumerate(faces):
            self.shell.add([(*spots[i], level(k, i)) for i in face], self.zones[owner[k]].soffit if owner[k] >= 0 else DARK, DOWN)
        for pair, k in sides.items():
            other = sides.get(pair[::-1], k)
            low, high = ([level(n, i) for i in pair] for n in (other, k))
            if owner[other] != owner[k] and max(np.subtract(high, low)) > 1e-4:
                ends, out = spots[list(pair)], -outward(*spots[list(pair)])
                step, zone = owner[other] >= 0, self.zones[owner[k]]
                look, cells = (self.zones[owner[other]].soffit, ()) if step else (zone.back, zone.cells(out, ends))
                wall(self.shell, ends, (low, high), (out, cells, look))

    def _wall(self, k, pair, beyond):
        """The wall of one triangle along one side, where it stands over what lies beyond."""
        a, b = self.points[list(pair)]
        lid, part = self._lid(k, pair), self.masses[self.owner[k]]
        high, out, ends, look = [p[2] for p in lid], outward(a, b), (a, b), part.walls
        low = [self.open.get(pair, self.low(p)) for p in (a, b)]
        if beyond is not None:
            low = [p[2] for p in self._lid(beyond, pair)]
            look = part.roof(self.centres[k]) if self.owner[beyond] == self.owner[k] else look
        rise = [top - foot for top, foot in zip(high, low)]
        if max(rise) < 1e-4:
            return
        if min(rise) < -1e-4:  # the two roofs cross: the wall runs only as far as this one is the higher
            ends, low, high = self._crossed(ends, low, high)
        if beyond is not None and max(rise) < LOW_STEP:
            look = part.roof(self.centres[k])
        middle = (np.array(ends[0]) + ends[1]) / 2
        edge = self._rim(ends, high) if look is PANEL and part.has_rim and abs(high[0] - high[1]) < 2e-3 else []
        cells = [cell._replace(look=lit(cell.look, out, middle)) for cell in [*edge, *part.cells(out, ends)]]
        wall(self.shell, ends, (low, high), (out, cells, lit(look, out, middle)))

    @staticmethod
    def _rim(ends, high):
        """The paler outer face of a rim, at the head of its wall."""
        axis = axis_of(*ends)
        return [Cell(*sorted((ends[0][axis], ends[1][axis])), high[0] - RIM_HIGH, high[0] + 1, EDGE)]

    @staticmethod
    def _crossed(ends, low, high):
        """The part of a wall's line where high is over low."""
        first, last = sorted((tuple(p), foot, top) for p, foot, top in zip(ends, low, high))
        part = (first[2] - first[1]) / (first[2] - first[1] - last[2] + last[1])
        meet = np.round([*(np.array(first[0]) + part * np.subtract(last[0], first[0])), first[1] + part * (last[1] - first[1])], PLACES)
        kept = first if first[2] > first[1] else last
        return (kept[0], tuple(meet[:2])), (kept[1], meet[2]), (kept[2], meet[2])


# ================================================================ the masses of this terminal
def on_front(angle):
    """A point of the kerb front. Angles turn from +u toward +v."""
    return FRONT_RADIUS * math.cos(math.radians(angle)), FRONT_RADIUS * math.sin(math.radians(angle))


def front_corners(broken):
    """The kerb front from its south end to the north block, with the entrance box that breaks it. Every joint is a point of the arc."""
    south, north = (11, 9) if "front" in broken else FRONT_PIECES
    curve, box = Side("F", FRONT_RIM, HIGH_DECK), Side("A", FRONT_RIM, ENTRANCE_DECK)
    (first, last), (low, high) = FRONT_ANGLES, ENTRANCE_ANGLES
    corners = [(*on_front(a), curve) for a in np.linspace(first, low, south + 1)]
    corners[-1] = (*corners[-1][:2], box)
    corners += rimmed(ENTRANCE, box)
    return corners + [(*on_front(a), curve) for a in np.linspace(high, last, north + 1)]


def wing_corners(ends, back, broken):
    """A wing from the pier's west wall and back to it. back is where its south-west side ends."""
    near, far = ends
    deck = Ramp((WING_END, WING_FOLD), (WING_DECK, HIGH_DECK))
    north, falling, pier = Side("A" if "decks" in broken else "B", HIGH_RIM, deck), Side("A", HIGH_RIM, deck), Side("A", HIGH_RIM, HIGH_DECK)
    root = [(far, back, pier), (far, WING_FOLD, falling)] if back > WING_FOLD else [(far, back, falling)]
    return [*root, (far, WING_END, falling), (near, WING_END, north), (near, PIER_WEST, pier)]


def high_roof(broken):
    upright, away, long = (Side(kind, HIGH_RIM, HIGH_DECK) for kind in "ABC")
    west, end = upright, Side("C", END_RIM, HIGH_DECK)
    # Between two heights a rim climbs evenly along one side (S): a step at a corner would hide a level face behind the higher rim.
    corner = Side("C", Ramp((-45.2, -36.5), (END_RIM, HIGH_RIM)), HIGH_DECK)
    kerb_end, beside_front = Side("A", Ramp((-45.2, -23), (END_RIM, FRONT_RIM)), HIGH_DECK), Side("A", FRONT_RIM, HIGH_DECK)
    beside_north = Side("A", Ramp((154.6, 163.5), (FRONT_RIM, HIGH_RIM)), HIGH_DECK)
    one, two = WINGS
    corners = [
        *rimmed(TERMINAL_NORTH, long), *bare(UNDER_BOX), (236, 288.35, long), (528.5, 288.35, long), (528.5, PIER_WEST, west),
        (452.6, PIER_WEST, west), (452.6, 248.8, west), (440.6, 248.8, away), (440.6, PIER_WEST, west), (428, PIER_WEST, away), (428, 270, west),
        *wing_corners(two, 270, broken), *wing_corners(one, PIER_WEST, broken), *rimmed(SOUTH_WEST, long),
        (221.3, -36.5, corner), (212.6, -45.2, end), (177.7, -45.2, kerb_end), (177.7, -23, beside_front),
        *front_corners(broken), (*BESIDE_NORTH_BLOCK[0], beside_north), *rimmed(BESIDE_NORTH_BLOCK[1:], upright), (-12.7, 196.6, None),
        (-9, 196.6, None),
    ]  # fmt: skip
    fall = (HIGH_DECK - WING_DECK) / (WING_FOLD - WING_END)
    plane = np.array([HIGH_DECK - fall * WING_FOLD, 0.0, fall])
    decks = [flat_at([on_front(ENTRANCE_ANGLES[0]), *ENTRANCE, on_front(ENTRANCE_ANGLES[1])], ENTRANCE_DECK)]
    decks += [Facet(rectangle(ends, (WING_END, WING_FOLD)), plane) for ends in WINGS]
    return Mass("high roof", corners, [*decks, HIGH_DECK], looks={"cells": front_panes})


def front_panes(out, ends):
    """The two rows of panes in one straight piece of the kerb front, two panes wide. No other wall of the high roof has them."""
    (a, b), radii = ends, [math.hypot(*p) for p in ends]
    if max(abs(r - FRONT_RADIUS) for r in radii) > 0.01 or out[:2] @ (a + b) > 0 or math.dist(a, b) < 1:
        return ()
    axis, turn = axis_of(a, b), math.degrees(math.atan2(*(a + b)[::-1]))
    low, high = sorted((a[axis], b[axis]))
    middle, number = (low + high) / 2, round((turn - FRONT_ANGLES[0]) / 0.6255)
    return [Cell(low, high, *FRONT_BEAM, STEEL), Cell(low, high, FRONT_EDGE, FRONT_RIM + 1, EDGE_BAND)] + [
        Cell(x0, x1, *row, front_pane((number + half) * 5 + 3 * level, (axis, x0, x1), row, level))
        for level, row in enumerate(PANE_ROWS)
        for half, (x0, x1) in enumerate(((low, middle), (middle, high)))
    ]


def front_pane(number, across, row, level):
    """One pane, on its own part of the picture: one of the kinds side by side, the lower row under the upper."""
    axis, x0, x1 = across
    kind, strip = number % PANES_DRAWN, ("lower", "upper")[level]
    return Look(
        "front_glass", 1.0, lambda p: ((kind + (p[axis] - x0) / (x1 - x0)) / PANES_DRAWN, front_v(strip, (p[2] - row[0]) / (row[1] - row[0])))
    )


def front_v(strip, part):
    """The place, up the front's picture, of a part of one of its strips."""
    low, high = FRONT_STRIPS[strip]
    return (low + part * (high - low)) / FRONT_SHEET


def glass_v(strip, part):
    low, high, _ = GLASS_STRIPS[strip]
    return (low + part * (high - low)) / GLASS_SHEET


def glass_strip(row):
    """The strip of the glass picture that a storey takes."""
    return "lower" if row[1] - row[0] > 3.6 else "upper"


def glazed(axis, start, row, bay, page):
    """Dark glass whose bars stand every bay metres from start. The picture has five bays side by side; where a pane begins in it differs.
    page is its light at night."""
    strip, first = glass_strip(row), round(7 * start) % GLASS_PANES
    up = lambda h: page + glass_v(strip, (h - row[0]) / (row[1] - row[0]))
    return Look("dark_glass", 1.0, lambda p: ((first + (p[axis] - start) / bay) / GLASS_PANES, up(p[2])))


def sawteeth():
    """The five roof lights: each climbs to a short cap, whose upright glass face looks toward the airfield. The next begins at its foot."""
    (high, edge_), wide = SAW_H, SAW_U[1] - SAW_U[0]
    glass = (wide - (SAW_BAYS + 1) * SAW_BAR) / SAW_BAYS
    starts = [SAW_U[0] + SAW_BAR + k * (glass + SAW_BAR) for k in range(SAW_BAYS)]
    panes = [Cell(u, u + glass, *SAW_PANE, glazed(0, u, SAW_PANE, glass / 2, UNLIT)) for u in starts]
    look = {"walls": ROOF, "cells": lambda out, _: panes if out[1] > 0.9 else ()}
    for start, peak, end in zip((SAW_START, *SAW_GLASS), SAW_PEAK, SAW_GLASS):
        fall = (edge_ - high) / (end - peak)
        climb = Facet(rectangle(SAW_U, (start, peak)), np.array([high - SAW_SLOPE * peak, 0.0, SAW_SLOPE]))
        cap = Facet(rectangle(SAW_U, (peak, end)), np.array([high - fall * peak, 0.0, fall]))
        yield Mass("sawtooth", bare(rectangle(SAW_U, (start, end))), [climb, cap], looks=look)


def gable(name, reach, heights, looks):
    """A roof with a ridge along v. heights are those of the eaves and of the ridge."""
    (west, east), (eave, ridge), (v0, v1) = GABLE_U, heights, reach
    halves = [through([(u, v0, eave), (RIDGE_U, v0, ridge), (RIDGE_U, v1, ridge), (u, v1, eave)])[0] for u in (west, east)]
    return Mass(name, bare(rectangle(GABLE_U, reach)), halves, looks=looks)


def boarding_area_c(broken):
    """The old pier: brown gable with a white patch over flat side strips, and the lower parts round its end."""
    lift = -(PATCH_RIDGE - RIDGE) if "patch" in broken else 0.0
    dormer = rectangle((GABLE_U[0], GABLE_U[0] + DORMER_DEEP), DORMER_V)
    in_dormer = lambda c: c[0] < dormer[1][0] and DORMER_V[0] < c[1] < DORMER_V[1]
    yield gable("white patch", PATCH_V, (PATCH_EAVE + lift, PATCH_RIDGE + lift),
                {"roof": lambda c: DARK if in_dormer(c) else ROOF_C, "walls": ROOF_C, "lines": closed(dormer)})  # fmt: skip
    bands = [(v - BAND_WIDE / 2, v + BAND_WIDE / 2) for v in BANDS_V]
    yield gable("gable", GABLE_V, (EAVE, RIDGE), {
        "roof": lambda c: ROOF_C if any(a < c[1] < b for a, b in bands) else BROWN,
        "lines": [((GABLE_U[0], v), (GABLE_U[1], v)) for band in bands for v in band],
    })  # fmt: skip
    side, pale = Side("D", SIDES_C_RIM, SIDES_C_DECK), {"roof": lambda _: ROOF_C}
    south, *others = rectangle(SIDES_C, SIDES_C_V)
    yield Mass("sides", [(*south, None), *rimmed(others, side)], [SIDES_C_DECK], looks=pale)
    side = Side("D", END_RIM_C, END_DECK_C)
    for outline in END_PARTS:
        inner = lambda a, b: abs(a[0] - b[0]) < 1e-6 and a[0] in GABLE_U
        yield Mass("end part", [(*a, None if inner(a, b) else side) for a, b in closed(outline)], [END_DECK_C], looks=pale)


def low_roofs(broken):
    """What lies under the high roof: the strip on the airfield side with the pier's lower deck, and the small roofs round about."""
    long, upright, slant = Side("C", LOW_RIM, LOW_DECK), Side("A", LOW_RIM, LOW_DECK), Side("C", LOW_RIM, SLANT_DECK)
    beyond = [(440.6, 262), (253, 262), (235, 262), (160, 196), (80, 195), (72, 180), (30, 190), (-9, 190)]  # all of it under higher roofs
    corners = [
        (STRIP_START, 208.5, Side("C", LOW_RIM, STRIP_DECK)), (STRIP_STEP, 208.5, slant), (128.4, 208.5, slant), (215.4, 295.9, slant),
        (SLANT_END, 295.9, long), (542.3, 295.9, long), (542.3, 241.8, upright), (440.6, 241.8, Side("B", LOW_RIM, LOW_DECK)), *bare(beyond),
    ]  # fmt: skip
    yield Mass("low deck", corners, [flat_at(rectangle((STRIP_START, STRIP_STEP), (170, 208.5)), STRIP_DECK), LOW_DECK])
    side = Side("C", LOW_RIM, LOW_ROOF_DECK)
    yield Mass("low roof", [(*p, side if k in (2, 3) else None) for k, p in enumerate(LOW_ROOF)], [LOW_ROOF_DECK])
    side = Side("C", CORNER_RIM, CORNER_DECK)
    yield Mass("corner roof", [(*p, None if k in (0, 4) else side) for k, p in enumerate(CORNER_ROOF)], [CORNER_DECK])
    for ends in WINGS:
        for u in ((ends[0] - LEDGE_WIDE, ends[0]), (ends[1], ends[1] + LEDGE_WIDE)):
            yield Mass("ledge", bare(rectangle(u, LEDGE_V)), [LEDGE_TOP])
    yield garden()
    side = Side("A", AIRFIELD_RIM, AIRFIELD_DECK)
    yield Mass("airfield roof", [(*p, side if k else None) for k, p in enumerate(AIRFIELD_ROOF)], [AIRFIELD_DECK])
    side = Side("A", LINK_RIM, LINK_DECK)
    yield Mass("link", [(*p, side if k in (0, 2) else None) for k, p in enumerate(LINK)], [LINK_DECK])
    yield Mass("joint", bare(rectangle((joint_end(broken), JOINT_U[1]), JOINT_V)), [JOINT_TOP])


def joint_end(broken):
    """How far the strip beside the tower reaches toward it."""
    return -47.0 if "strip" in broken else JOINT_U[0]


def garden():
    """The low roof west of the pier: paving with planted pieces lying flush in it."""
    side = Side("A", GARDEN_RIM, GARDEN_DECK)
    made = Mass("garden", [(*p, side if k in (0, 1, 5) else None) for k, p in enumerate(GARDEN)], [GARDEN_DECK])
    made.lines += [line for piece in PLANTED for line in closed(piece)]
    green = PAVING._replace(tone=textures.to_linear(textures.rgb(PLANTED_GREEN)) / textures.to_linear(textures.rgb(MATERIALS["garden"][0])))

    def roof(centre):
        if any(within([centre], strip.outline)[0] for strip in made.facets[:-1]):
            return ROOF
        return green if any(within([centre], piece)[0] for piece in PLANTED) else PAVING

    made.roof = roof
    return made


def falling_south(outline, height):
    """The floor of a well or its lattice, with this height in its middle."""
    middle = np.mean([v for _, v in outline])
    return Facet(outline, np.array([height - WELL_TILT * middle, 0.0, WELL_TILT]))


def masses(broken):
    """All of them, the higher before the lower where they lie over one another."""
    yield Mass("raised end", bare(rectangle(*RAISED_END[:2])), [RAISED_END[2]])
    side = {k: Side(kind, BOX_RIM, BOX_DECK) for k, kind in enumerate("CC" + "A" * (len(BOX) - 2))}  # aircraft look at the first two
    yield Mass("box", [(*p, side[k]) for k, p in enumerate(BOX)], [BOX_DECK])
    for u, v, _ in WELLS:
        yield Mass("well", bare(rectangle(u, v)), [falling_south(rectangle(u, v), WELL_FLOOR)], looks={"roof": lambda _: WELL_FLOOR_LOOK})
    yield from sawteeth()
    side = Side("B", RAISED_RIM, RAISED_DECK)
    yield Mass("raised block", rimmed(rectangle(*RAISED_BLOCK), side), [RAISED_DECK], looks={"walls": METAL})
    (u0, u1), (v0, v1) = SMALL_BLOCK
    side = Side("B", SMALL_RIM, SMALL_DECK)
    yield Mass("small block", [(u0, v0, None), (u1, v0, side), (u1, v1, side), (u0, v1, side)], [SMALL_DECK], looks={"walls": METAL})
    yield high_roof(broken)
    side = Side("B", NORTH_RIM, NORTH_DECK)
    faces_out = lambda a, b: b in NORTH_BLOCK[:3] or a == NORTH_BLOCK[-1]
    yield Mass("north block", [(*a, side if faces_out(a, b) else None) for a, b in closed(NORTH_BLOCK)], [NORTH_DECK])
    yield from boarding_area_c(broken)
    notch = rectangle((WINGS[1][1], 428.0), (PIER_WEST, 270.0))
    yield Mass("notch", [(*notch[0], Side("A", LOW_RIM, NOTCH_DECK)), *bare(notch[1:])], [NOTCH_DECK])
    yield from low_roofs(broken)


# ================================================================ what stands on the roofs
def lattice(well, broken):
    """The grid of thin grey bars over a well: bars both ways, whose ends stand just inside its walls. The bars along v end at the last one across:
    seen end-on from the runways, their sides in the last row came through the pier's wall as light ticks."""
    (u, v, bays), wide = well, LATTICE_BAR
    if "wells" in broken:
        bays, wide = bays - 2, 2 * wide
    lines = [np.linspace(*reach, count + 1) for reach, count in ((u, bays), (v, LATTICE_ROWS))]
    gaps = []
    for ends in lines:
        edge = [ends[0] - 1, *(x + side * wide / 2 for x in ends[1:-1] for side in (-1, 1)), ends[-1] + 1]
        gaps.append(list(zip(edge[::2], edge[1::2])))
    cut_out = [(a, b) for a in gaps[0] for b in gaps[1][:-1]] + [((gaps[0][0][0], gaps[0][-1][1]), gaps[1][-1])]
    holes = [Mass("hole", bare(rectangle(a, b)), [0], is_open=True) for a, b in cut_out]
    outline = rectangle(*((reach[0] - LATTICE_IN, reach[1] + LATTICE_IN) for reach in (u, v)))
    top = falling_south(outline, LATTICE_H[1])
    under = lambda p: LATTICE_H[0] - LATTICE_FALL * (p[1] - v[0])
    bars = Mass("bars", bare(outline), [top], looks={"roof": lambda _: LATTICE_LOOK, "walls": LATTICE_LOOK})
    return Plan("lattice", [*holes, bars], low=under).solid()


class Field(NamedTuple):
    """A field of solar panels: its outline, its middle, and its rows: a point on the edge of the first and the way across them."""

    outline: list
    middle: tuple
    rows: tuple

    def spot(self, p):
        """A place on the picture, which holds one row and the gap after it."""
        start, across = self.rows
        return 0.25, (p[:2] - start) @ across / SLAB_ROW


def polar(radius, angle):
    return radius * math.cos(math.radians(angle)), radius * math.sin(math.radians(angle))


def slab_fields():
    """Every solar field: those of the list, and the pieces of those that follow the front."""
    found = []
    for entry in SLABS.split(";"):
        u, v, long, wide, turn = (float(x) for x in entry.split())
        across = np.array(polar(1, turn + 90))
        found.append(Field(slab_outline((u, v, long, wide, turn)), (u, v), ((u, v) - wide / 2 * across, across)))
    for first, last, near_, far, radial in RING_FIELDS:
        for a, b in pairwise(np.linspace(first, last, math.ceil((last - first) / RING_PIECE) + 1)):
            across = np.array(polar(1, (a + b) / 2 + 90 * radial))
            outline = [polar(near_, a), polar(far, a), polar(far, b), polar(near_, b)]
            found.append(Field(outline, polar((near_ + far) / 2, (a + b) / 2), (np.array(outline[0]), across)))
    corners = [corner for field in found for corner in field.outline]
    pocket = [min(corners, key=lambda corner: math.dist(corner, p)) for p in POCKET[:2]] + [POCKET[2]]
    beside = min(found, key=lambda field: math.dist(field.outline[0], pocket[1]) + math.dist(field.outline[3], pocket[1]))
    return [*found, Field(pocket, tuple(np.mean(pocket, axis=0)), beside.rows)]


def slab_outline(place_):
    u, v, long, wide, turn = place_
    along, across = np.array(polar(1, turn)), np.array(polar(1, turn + 90))
    return [tuple(np.array([u, v]) + a * long / 2 * along + b * wide / 2 * across) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def clipped(line, outline):
    """The part of a line inside a convex anticlockwise outline, or None. It ends a little outside, so that it parts the outline's edge."""
    a, b = (np.asarray(p, float) for p in line)
    first, last = 0.0, 1.0
    for p, q in closed(outline):
        into = -outward(p, q)[:2]
        da, db = into @ (a - p) + 0.05, into @ (b - p) + 0.05
        if da < 1e-3 and db < 1e-3:
            return None
        if da * db < 0:
            meet = da / (da - db)
            first, last = (max(first, meet), last) if da < 0 else (first, min(last, meet))
    return (tuple(a + first * (b - a)), tuple(a + last * (b - a))) if last - first > 1e-6 else None


def solar_slab(field, hosts):
    """One slab, a little higher than whatever roof it lies on: where that bends, the slab bends too."""
    outline = field.outline
    host = next(m for m in hosts if within([field.middle], m.outline)[0])
    drawn = Look("solar", 1.0, field.spot)
    near = np.array(host.lines, float)
    near = near[(near.min(1) <= np.max(outline, axis=0)).all(1) & (near.max(1) >= np.min(outline, axis=0)).all(1)]
    slab = Mass("slab", bare(outline), [0], looks={"roof": lambda _: drawn, "walls": drawn})
    slab.facets = [Facet(f.outline, f.plane + [SLAB_HIGH, 0, 0]) for f in host.facets]
    slab.lines = closed(slab.outline) + [part for line in near if (part := clipped(line, slab.outline))]
    return slab


def plant_boxes():
    """The plant on the roofs: plain closed boxes, whose tops fall a little along their length."""
    for u, v, long, wide, turn, top in PLANT:
        outline, way = slab_outline((u, v, long, wide, turn)), PLANT_FALL / long * np.array(polar(1, turn))
        yield Mass(
            "plant box",
            bare(outline),
            [Facet(outline, np.array([top + way @ (u, v), *-way]))],
            looks={"roof": lambda _: PLANT_TOP, "walls": PLANT_SIDE},
        )


def skylights(broken):
    """Three large boxes of pale glass on low curbs."""
    for u, v, long, wide, turn, top in SKYLIGHTS[: 2 if "roofs" in broken else 3]:
        outline, way, across = slab_outline((u, v, long, wide, turn)), np.array(polar(1, turn)), np.array(polar(1, turn + 90))

        def spot(p, middle=np.array([u, v]), way=way, across=across / wide):
            part = 0.5 + 0.9 * float(np.clip((p[:2] - middle) @ across, -0.5, 0.5))
            return (p[:2] - middle) @ way / SKYLIGHT_BAR / SKYLIGHT_BAYS, front_v("skylight", part)

        glass, fall = Look("canopy_glass", 1.0, spot), PLANT_FALL / long * way
        curb = lambda _, ends: [Cell(*sorted(p[axis_of(*ends)] for p in ends), 0, HIGH_DECK + SKYLIGHT_CURB, PANEL)]
        yield Mass("skylight", bare(outline), [Facet(outline, np.array([top + fall @ (u, v), *-fall]))], looks={
            "roof": lambda _, glass=glass: glass, "walls": glass, "cells": curb})  # fmt: skip


def plant_house():
    """The one tall thing on the roof: its head, and the house under it. Their tops fall a little to one side."""
    for cut, ((u, v), (wide, long), top) in ((HEAD_CUT, PLANT_HEAD), (0, PLANT_HOUSE)):
        a, b = wide / 2, long / 2
        outline = [(-a + cut, -b), (a - cut, -b), (a, -b + cut), (a, b - cut), (a - cut, b), (-a + cut, b), (-a, b - cut), (-a, -b + cut)]
        outline = [(u + x, v + y) for k, (x, y) in enumerate(outline) if cut or k % 2 == 0]
        facet = Facet(outline, np.array([top + PLANT_FALL * (u - a) / wide, -PLANT_FALL / wide, 0.0]))
        yield Mass("plant house", bare(outline), [facet], looks={"roof": lambda _: PLANT_TOP, "walls": PLANT_SIDE})


# ================================================================ the bands in the walls
def along(line, place_):
    """How far from its first point a place on a wall lies. Where the wall runs along u or v, the place is given as that."""
    a, way = np.array(line[0], float), normalised(np.subtract(line[1], line[0]))
    axis = next((i for i in (0, 1) if abs(way[i]) > 0.98), None)
    return place_ if axis is None else (place_ - a[axis]) / way[axis]


def on_line(line, place_):
    """How far along a wall's line a point lies, and how far beside it."""
    a, way = np.array(line[0], float), normalised(np.subtract(line[1], line[0]))
    off = np.asarray(place_, float) - a
    return off @ way, abs(off[0] * way[1] - off[1] * way[0])


def glazing(band, broken):
    """Where a band's glass begins and ends along its wall: all that no end, closed stretch, post or walkway takes."""
    long = math.dist(*band.line)
    shut = [tuple(sorted(along(band.line, x) for x in stretch)) for stretch in band.closed]
    if "even" in broken and band is BANDS[0]:  # the pier's airfield side
        half, pitch = sum(b - a for a, b in shut) / len(shut) / 2, long / len(shut)
        shut = [((k + 0.5) * pitch - half, (k + 0.5) * pitch + half) for k in range(len(shut))]
    middles, wide = band.posts
    shut += [(x - wide / 2, x + wide / 2) for x in (along(band.line, m) for m in middles)]
    shut += doors(band)
    reached, found = END_POST, []
    for start, end in sorted([*shut, (long - END_POST, long)]):
        if start - reached > NARROW and start < long:
            found.append((reached, start))
        reached = max(reached, end)
    return found


def doors(band):
    """Where walkways meet a band, along its wall: closed 0.1 m beyond both their sides."""
    found = [(on_line(band.line, way.path[0]), *(way.hall[1:] or (WALKWAY_WIDE, way.tops[0]))) for ways in WALKWAYS.values() for way in ways]
    met = [(s, wide) for (s, beside), wide, top in found if beside < 0.05 and top - WALKWAY_HIGH < band.row[1] and top > band.row[0]]
    return [(s - wide / 2 - 0.1, s + wide / 2 + 0.1) for s, wide in met]


def banded(broken):
    """The function that gives a piece of wall its cells: glass, louvres, doors and posts."""
    page = lambda band, number: USUAL if "glow" in broken else band.page(number)
    parts = [(band.line, *reach, band.row, page(band, k), band.sunk, ()) for band in BANDS for k, reach in enumerate(glazing(band, broken))]
    for line, places, row, (material, tone) in FLUSH:
        tone = tone * WALL_TINT if material == "panel_grey" else tone
        material = "panel_lit" if "glow" in broken and material == "panel_grey" else material
        parts += [(line, *sorted(along(line, x) for x in reach), row, Look(material, tone), 0.0, ()) for reach in places]
    parts += [] if "hall" in broken else hall_parts()

    def cells(out, ends):
        axis, found = axis_of(*ends), []
        for line, start, end, row, look, sunk, frame in parts:
            spots = [on_line(line, p) for p in ends]
            if max(beside for _, beside in spots) > 0.01 or min(s for s, _ in spots) > end or max(s for s, _ in spots) < start:
                continue
            a, way = np.array(line[0], float), normalised(np.subtract(line[1], line[0]))
            x0, x1 = sorted(a[axis] + s * way[axis] for s in (start, end))
            bay = abs(way[axis]) * (end - start) / max(1, round((end - start) / BAR_EVERY))
            behind = np.array([-way[1], way[0]]) * -math.copysign(sunk, out[1] * way[0] - out[0] * way[1])
            look = look if isinstance(look, Look) else glazed(axis, x0, row, bay, look)
            found.append(Cell(x0, x1, *row, look, tuple(behind) if sunk else (), frame))
        return found

    return cells


def hall_parts():
    """The wall of panes at the kerb front's south end, bay by bay: the picture's fifth pane is a door, so no look can run on over the bays."""
    line, (u0, u1), (edge, head) = (HALL_CORNER, on_front(FRONT_ANGLES[0])), HALL_GLASS, HALL_FRAME

    def part(reach, row, look, frame=()):
        return (line, *sorted(along(line, u) for u in reach), row, look, SUNK if frame else 0.0, frame)

    found = [part((edge, u0), (LOW, head), DARK), part((u0, u1), (HALL_ROWS[0][0], head), DARK)]
    bays = list(pairwise(np.linspace(u0, u1, round((u1 - u0) / HALL_BAY) + 1)))
    for level, row in enumerate(HALL_ROWS):
        looks = [shop_pane((3 * k + level) % (GLASS_PANES - 1), lambda p: p[0], bay, row, USUAL) for k, bay in enumerate(bays)]
        found += [part(bay, row, look, (u0, u1, DARK)) for bay, look in zip(bays, looks)]
    return found


# ================================================================ under the walls: soffits, floors and columns
def offset(path, by):
    """A line so many metres to the left of another: a point for each of its points. A side that would run backwards there is left out."""
    points = [np.asarray(p, float) for p in path]
    ways = [normalised(b - a) for a, b in pairwise(points)]
    lefts = [np.array([-w[1], w[0]]) for w in ways]

    def meet(i, j):
        if abs(ways[i] @ lefts[j]) < 0.01:
            return points[j] + by * lefts[j]
        return np.linalg.solve([lefts[i], lefts[j]], [lefts[i] @ points[i] + by, lefts[j] @ points[j] + by])

    kept = list(range(len(ways)))
    while True:
        corners = [points[0] + by * lefts[kept[0]], *(meet(i, j) for i, j in pairwise(kept)), points[-1] + by * lefts[kept[-1]]]
        ahead = [(b - a) @ ways[k] for k, (a, b) in zip(kept, pairwise(corners))]
        if min(ahead) > MERGED:
            return [corners[sum(k < i for k in kept)] for i in range(len(points))]
        kept.pop(int(np.argmin(ahead)))


def open_storey(plan, foot):
    """Cuts one open storey into the building. Returns the corners of its outline, and for each side the height of the walls' foot."""
    path = plan.stretch(foot.ends)
    places = plan.points[path]
    starts = [int(np.linalg.norm(places - corner, axis=1).argmin()) for corner, *_ in foot.parts] + [len(path) - 1]
    turns = [abs(normalised(b - a) @ [[0, 1], [-1, 0]] @ normalised(c - b)) > 1e-3 for a, b, c in zip(places, places[1:], places[2:])]
    kept = [i for i in range(len(path)) if i in starts or turns[i - 1]]
    inner, heights = offset(places[kept], FOOT_DEEP), []
    for (_, height, material), (first, last) in zip(foot.parts, pairwise(starts)):
        behind = [p for i, p in zip(kept, inner) if first <= i <= last]
        plan.cut(path[first : last + 1], behind[::-1], height, (Look(material), DARK), SOFFIT_RISE)
        heights += [height] * (len(behind) - 1)
    return places[kept], heights


def foot_floor(number, line):
    """The dark floor of an open storey, falling outward: without it the satellite picture's white roof edge would lie in the shade."""
    line = line[:-1] if math.dist(line[-1], line[-2]) < 0.5 else line  # a last step so short would pull the floor's edge askew
    parts = [a + (b - a) * k / n for a, b in pairwise(line) for n in (math.ceil(math.dist(a, b) / FLOOR_PIECE),) for k in range(n)]
    front, back = ([tuple(p) for p in offset([*parts, line[-1]], by)] for by in (FLOOR_OUT, FOOT_DEEP + 0.01))
    ring = [*front, *back[::-1]]
    ring = [p for i, p in enumerate(ring) if math.dist(p, ring[i - 1]) > MERGED]
    top = lambda u, v: floor_level(u, v, FLOOR_H[(u, v) not in front])
    return block("floors", ring, lambda *_: LOW + 0.03 * (number + 2), top, (DARK, DARK, DARK))


def post(name, spot, size, rows, shade):
    """A square column. size is its width and the way it faces, rows its heights from the foot up; its head falls away from the tower and
    the airfield, so that nothing level lies hidden in what it carries. shade gives the tone at a height."""
    solid, (wide, way) = Solid(name), size
    side = np.array([-way[1], way[0]])
    corners = [np.asarray(spot) + wide / 2 * (x * np.asarray(way) + y * side) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    rings = [[place(*p, h) for p in corners] for h in rows]
    rings[-1] = [p + [0, 0, 0.3 * wide + (q - spot) @ (-0.40, 0.12)] for p, q in zip(rings[-1], corners)]
    for (one, two), (low, high) in zip(pairwise(rings), pairwise(rows)):
        for i, j in pairwise((0, 1, 2, 3, 0)):
            solid.face([one[i], one[j], two[j], two[i]], "panel_grey", None, None, [shade(low)] * 2 + [shade(high)] * 2)
    solid.face(rings[-1], "panel_grey", None, None, [shade(rows[-1])] * 4)
    solid.face(rings[0][::-1], "panel_grey", None, None, [shade(rows[0])] * 4)
    return solid


def under_roof(level, paint=WALL_TINT):
    """How light a column in an open storey is at a height."""
    return lambda h: (0.84 + 0.16 * min(max((h - level) / 1.4, 0), 1)) * paint


def column_places(foot, a, b):
    """How far from a the columns of one side of an open storey stand: under the posts of the glass over it where there are any, else evenly."""
    long, way, every = math.dist(a, b), normalised(b - a), foot.column[2]
    if long <= 4:
        return []
    grid = []
    if every == POST_PITCH and abs(way[1]) < 0.02 and min(a[1], b[1]) > PIER_FRONT:
        grid = (POSTS_U - a[0]) / way[0]
    elif every == POST_PITCH and max(on_line(SLANT_WALL, p)[1] for p in (a, b)) < 0.1:
        grid = [on_line(SLANT_WALL, a)[0] - s for s in POSTS_BOX]
    under_posts = [s for s in grid if foot.column[0] < s < long - foot.column[0]]
    count = max(1, round(long / every))
    return under_posts or [(k + 0.5) * long / count for k in range(count)]


def foot_columns(foot, line, heights):
    """The columns of an open storey."""
    wide, behind, _ = foot.column
    for (a, b), height in zip(pairwise(line), heights):
        way = normalised(b - a)
        for s in column_places(foot, a, b):
            spot = a + s * way + (behind + wide / 2) * np.array([-way[1], way[0]])
            level = ground(*spot)
            yield post("columns", spot, (wide, way), (0.2, level + 1.4, height + SOFFIT_RISE + 0.05), under_roof(level))


def tunnel(line, tops, size):
    """A closed box along a line seen from above. tops is its roof's height at each point of the line, size its width and height."""
    shell, (wide, high) = Shell("walkways"), size
    right, left = (offset(line, side * wide / 2) for side in (-1, 1))
    at = lambda side, i, up: (*side[i], tops[i] - (0 if up else high))
    under, roof = PANEL._replace(tone=0.8 * WALL_TINT), ROOF._replace(tone=0.9)
    for i, j in pairwise(range(len(line))):
        way = normalised(np.subtract(line[j], line[i]))
        out = np.array([way[1], -way[0], 0])
        for side, facing in ((right, out), (left, -out)):
            shell.add([at(side, i, False), at(side, j, False), at(side, j, True), at(side, i, True)], PANEL_LIT, facing)
        for up, look in ((True, roof), (False, under)):
            shell.add([at(right, i, up), at(right, j, up), at(left, j, up), at(left, i, up)], look, UP if up else DOWN)
    for i, j in ((0, 1), (-1, -2)):
        facing = (*np.subtract(line[i], line[j]), 0)
        shell.add([at(right, i, False), at(left, i, False), at(left, i, True), at(right, i, True)], PANEL_LIT, facing)
    return shell.solid()


def on_path(line, tops, s):
    """A place s metres along a line: the point, the way on from there, and the height of the roof."""
    for (a, b), (one, two) in zip(pairwise(line), pairwise(tops)):
        long = math.dist(a, b)
        if s <= long:
            return a + s / long * (b - a), (b - a) / long, one + s / long * (two - one)
        s -= long
    raise ValueError("that place lies beyond the line's end")


def walkway(way, broken):
    """A fixed walkway: a closed box from its wall to a blunt end on its columns, with a hall by the wall where it has one."""
    line = [np.array(p) for p in way.path]
    first, foot = normalised(line[1] - line[0]), way.tops[0] - WALKWAY_HIGH
    start = line[0] + (0.25 if "walks" in broken else -WALKWAY_IN) * first
    if way.hall:
        long, wide, top = way.hall
        yield tunnel([start, line[0] + long * first], (top, top), (wide, top - foot + 0.03))
        start = line[0] + (long - WALKWAY_IN) * first
    line[0] = start
    yield tunnel(line, way.tops, (WALKWAY_WIDE, WALKWAY_HIGH))
    (wide, before, every), long = WALKWAY_POST, sum(math.dist(a, b) for a, b in pairwise(line))
    for s in np.arange(long - before, 0, -every):
        if s > min(8.0, long - before - 0.01):
            spot, facing, top = on_path(line, way.tops, s)
            level = ground(*spot)
            rows = (LOW, *(level + h for h in (0, 0.15, 0.30, 1.40)), top - WALKWAY_HIGH + 0.05)
            yield post("walkways", spot, (wide, facing), rows, lambda h, level=level: ground_shade(h - level) * WALL_TINT)


def joint_floor():
    """The dark floor under the strip beside the tower: without it the satellite picture's white roof would lie in the shade there."""
    (u0, u1), (v0, v1), at_block, at_side = JOINT_FLOOR
    top = lambda u, v: floor_level(u, v, float(np.interp(u, (u0, u1), (at_side, at_block))))
    return block("joint floor", rectangle((u0, u1), (v0, v1)), lambda *_: LOW + 0.03, top, (DARK, DARK, DARK))


# ================================================================ the kerb front under its panes
def front_joints():
    """The angles of the front's joints: south and north of the entrance box."""
    (first, last), (low, high), (south, north) = FRONT_ANGLES, ENTRANCE_ANGLES, FRONT_PIECES
    return np.linspace(first, low, south + 1), np.linspace(high, last, north + 1)


def kerb_storey(plan, broken):
    """Opens the storey under the front's panes. Its back wall, 1 m behind them, is the shop glass, and runs straight on under the entrance box."""
    path = plan.stretch(((-45.3, NORTH_BLOCK[0][1]), on_front(KERB_END)))
    places, across_box = plan.points[path], np.linspace(*ENTRANCE_ANGLES[::-1], 4)
    marks = [places[0], on_front(90), *(on_front(a) for a in ENTRANCE_ANGLES[::-1]), places[-1]]
    starts = [int(np.linalg.norm(places - mark, axis=1).argmin()) for mark in marks]
    behind = lambda p: tuple(p * SHOP_RADIUS / FRONT_RADIUS)
    for k, (first, last) in enumerate(pairwise(starts)):
        if k == 0:
            v = NORTH_BLOCK[0][1] + KERB_DEEP
            inner = [(-45.3, v), (-2 - KERB_DEEP, v), (-2 - KERB_DEEP, SHOP_RADIUS), (0, SHOP_RADIUS)]
        elif k == 2:
            inner = [behind(places[first]), *(polar(SHOP_RADIUS, a) for a in across_box[1:-1]), behind(places[last])]
        else:
            inner = [behind(p) for p in places[first : last + 1]]
        plan.cut(path[first : last + 1], inner[::-1], KERB_PARTS[k], (PANEL, DARK, shop_cells(broken)), SOFFIT_RISE)


def shop_cells(broken):
    """The function that gives the kerb storey's back wall its cells: a stone foot, shop glass pane by pane, doors behind the portals, and beside them
    open bays with counters, more softly lit."""
    glass, open_, counter = (FEW, USUAL, KERB_STONE) if "bays" in broken else (USUAL, FEW, COUNTER)

    def cells(_, ends):
        (a, b), axis = ends, axis_of(*ends)
        curved = max(abs(math.hypot(*p) - SHOP_RADIUS) for p in ends) < 0.05
        s0, s1 = (math.atan2(p[1], p[0]) * FRONT_RADIUS if curved else p[axis] for p in ends)
        place_ = lambda s: a[axis] + (s - s0) / (s1 - s0) * (b[axis] - a[axis])
        along_ = lambda p: s0 + (p[axis] - a[axis]) / (b[axis] - a[axis]) * (s1 - s0)

        def cell(part, row, look):
            lo, hi = max(part[0], min(s0, s1)), min(part[1], max(s0, s1))
            return [Cell(*sorted((place_(lo), place_(hi))), *row, look)] if hi - lo > 0.02 else []

        whole = (min(s0, s1), max(s0, s1))
        found = [*cell(whole, (SHOP_KERB, SHOP[0]), KERB_STONE), *cell(whole, (SHOP[1], 11), STEEL)]
        edges = np.linspace(*whole, max(1, round((whole[1] - whole[0]) / PANE_WIDE)) + 1)
        for part in pairwise(edges):
            found += cell(part, SHOP, shop_pane(3 * round(sum(part) / 2 / PANE_WIDE) % (GLASS_PANES - 1), along_, part, SHOP, glass))
        for middle in (math.radians(angle) * FRONT_RADIUS for angle in (PORTALS if curved else ())):
            door, side = (middle - DOOR_WIDE / 2, middle + DOOR_WIDE / 2), middle - PORTAL_WIDE / 2
            bay, tall, high = (side - BAYS_WIDE, side), (SHOP_KERB, SHOP[1]), (SHOP_KERB, DOOR_TOP)
            found += cell(door, high, shop_pane(GLASS_PANES - 1, along_, door, high, glass))
            found += cell(bay, tall, shop_pane(0, along_, bay, tall, open_)) + cell(bay, (SHOP_KERB, COUNTER_TOP), counter)
        return found

    return cells


def shop_pane(kind, along_, part, row, page):
    """One pane of the shop front, a door or an open bay, on its own part of the glass picture; page is its light at night."""

    def spot(p):
        across, up = (along_(p) - part[0]) / (part[1] - part[0]), (p[2] - row[0]) / (row[1] - row[0])
        return (kind + float(np.clip(across, 0, 1))) / GLASS_PANES, page + glass_v("shop", up)

    return Look("dark_glass", 1.0, spot)


def kerb_outline(radii, north, west):
    """What lies before the kerb front, seen from above, anticlockwise: from the first radius to the second, before the north block from v to v."""
    front, back = radii
    turn, first, solid_ = math.degrees(math.asin(north[0] / front)), FRONT_ANGLES[0] + 0.1, back - KERB_DEEP
    south, beyond = front_joints()
    joints = [a for a in (*south, *np.linspace(*ENTRANCE_ANGLES, 4)[1:-1], *beyond) if a > KERB_END - 0.01]
    outer = [*(polar(front, a) for a in np.arange(first, turn - 0.5, 2.5)), polar(front, turn)]
    # At both ends the walls go down to the ground: there the outline stops just behind them.
    corner = [(west, north[0]), (west, north[1] - KERB_DEEP), (-45.25, north[1] - KERB_DEEP), (-45.25, north[1]), (-3.05, north[1]), (-3.05, back)]
    south_end = [polar(solid_, a) for a in (KERB_END, *south[south < KERB_END - 0.01][:0:-1], first)]
    return [*outer, *corner, *(polar(back, a) for a in joints[::-1]), *south_end][::-1]


def kerb_ground(broken):
    """The pavement slab before the front on its columns, and the dark floors under it, under the entrance box and under the link."""
    ring = kerb_outline(SLAB_RADII, SLAB_NORTH, SLAB_WEST)
    top = SLAB_LOOK if "bays" in broken else SLAB_LIT
    yield block("kerb slab", ring, lambda *_: SLAB_TOP - SLAB_THICK, lambda *_: SLAB_TOP, (SLAB_LOOK, top, DARK))
    (front, back), (v0, v1) = SLAB_RADII, SLAB_NORTH
    top = lambda u, v: floor_level(u, v, FLOOR_H[not (math.hypot(u, v) < front + 0.5 or (v < v0 + 0.5 and u < 33))])
    if "floors" not in broken:
        ring = kerb_outline((front + FLOOR_OUT, back + 0.05), (v0 + FLOOR_OUT, v1 + 0.05), SLAB_WEST + 0.05)
        yield block("floors", ring, lambda *_: LOW + 0.21, top, (DARK, DARK, DARK))
    sides = [polar(FRONT_RADIUS, ENTRANCE_ANGLES[1]), ENTRANCE[1], ENTRANCE[0], polar(FRONT_RADIUS, ENTRANCE_ANGLES[0])]
    under_box = [tuple(p) for p in offset(sides, FLOOR_OUT)]
    yield block("floors", under_box, lambda *_: LOW + 0.24, lambda u, v: floor_level(u, v, FLOOR_H[0] - 0.03), (DARK, DARK, DARK))
    under_link = [tuple(p) for p in offset([(218.8, -39.0), (226.1, -46.3), (230.1, -42.4), (221.3, -33.6)], FLOOR_OUT / 2)]
    yield block("floors", under_link, lambda *_: LOW + 0.27, lambda u, v: floor_level(u, v, FLOOR_H[0]), (DARK, DARK, DARK))
    wide, radius = KERB_COLUMN
    spots = [(polar(radius, a), polar(1, a), SLAB_TOP - SLAB_THICK) for a in KERB_COLUMNS]
    spots += [((u, v0 + radius - front), (0, 1), SLAB_TOP - SLAB_THICK) for u in KERB_COLUMNS_NORTH]
    spots += [(polar(143.6, a), polar(1, 45), KERB_PARTS[2]) for a in (43.8, 46.2)] + [(LINK_OPEN[2], polar(1, -45), LINK_OPEN[1])]
    for spot, way, head in spots:
        level = ground(*spot)
        yield post("kerb columns", spot, (wide, np.array(way)), (0.2, level + 1.4, head + 0.05), under_roof(level, STEEL_TINT))


def ringed(name, section, angles, looks):
    """A closed bar along the front's circle. section holds radius and height of its corners, anticlockwise with the radius to the right; looks gives
    for each of its edges the look between two angles, and last that of its ends."""
    shell, (*edges, ends) = Shell(name), looks
    at = lambda corner, a: (*polar(corner[0], a), corner[1])
    for (p, q), look in zip(closed(section), edges):
        for a, b in pairwise(angles):
            out = (*polar(q[1] - p[1], (a + b) / 2), p[0] - q[0])
            shell.add([at(p, a), at(p, b), at(q, b), at(q, a)], look(a, b), out)
    for a, side in ((angles[0], -1), (angles[-1], 1)):
        shell.add([at(corner, a) for corner in section], ends, (*polar(side, a + 90), 0))
    return shell.solid()


def canopies(broken):
    """The glass canopy at the foot of the panes, with a steel edge, on one arm under every joint; and the plain one before the north block."""
    (r0, r1), south, north = CANOPY_RADII, *front_joints()
    section = list(zip((r0, r1, r1, r0), (*CANOPY_FOOT, *CANOPY_TOP[::-1])))

    def glass(a, b):
        part = lambda p: (math.degrees(math.atan2(p[1], p[0])) - a) / (b - a)
        return Look("canopy_glass", 1.0, lambda p: (part(p), front_v("canopy", (math.hypot(p[0], p[1]) - r0) / (r1 - r0))))

    steel = lambda *_: STEEL
    runs = [south[south > CANOPY_END - 0.01], north]
    if "kerb" in broken:
        runs = [np.concatenate([south, north])]
    for angles in runs:
        yield ringed("canopy", section, angles, (glass, glass, glass, steel, STEEL))
        for angle in angles[1:-1]:
            yield canopy_arm(np.array(polar(ARM_REACH[1], angle)), -np.array(polar(1, angle)), ARM_HIGH)
    u, v, top = CANOPY_NORTH
    flat = Look("canopy_glass", 1.0, lambda p: (p[0] / (2 * PANE_WIDE), front_v("canopy", (p[1] - v[0]) / (v[1] - v[0]))))
    level = lambda _, y: top + 0.03 * (v[0] + 3.9 - y)
    yield block("canopy", rectangle(u, v), lambda x, y: level(x, y) - 0.12, level, (STEEL, flat, flat))
    for x in np.arange(u[0] + 2 * PANE_WIDE, u[1] - 1, 2 * PANE_WIDE):
        yield canopy_arm(np.array([x, v[1] + 0.055]), np.array([0.0, -1.0]), [h - 0.2 for h in ARM_HIGH])


def canopy_arm(base, way, heights):
    """An arm out of the wall at base, with a light bar let into its underside."""
    shell, side, (low, high) = Shell("canopy arms"), np.array([-way[1], way[0]]) * ARM_WIDE / 2, heights
    long, *lamp = (ARM_REACH[1] - r for r in (ARM_REACH[0], *ARM_LIGHT[::-1]))
    at = lambda x, y, h: (*(base + x * way + y * side), h)
    for y in (-1, 1):
        shell.add([at(0, y, low), at(long, y, low), at(long, y, high), at(0, y, high)], STEEL, (*(y * side / ARM_WIDE * 2), 0))
    for x, end in ((0, -1), (long, 1)):
        shell.add([at(x, -1, low), at(x, 1, low), at(x, 1, high), at(x, -1, high)], STEEL, (*(end * way), 0))
    shell.add([at(0, -1, high), at(long, -1, high), at(long, 1, high), at(0, 1, high)], STEEL, UP)
    light = Look("canopy_glass", 1.0, lambda _: (0.5, front_v("light", 0.5)))
    for (x0, x1), look in zip(pairwise((0, *lamp, long)), (STEEL, light, STEEL)):
        shell.add([at(x0, -1, low), at(x1, -1, low), at(x1, 1, low), at(x0, 1, low)], look, DOWN)
    return shell.solid()


def portal(angle):
    """A door's frame of wood: two legs and a lintel, standing before the shop glass."""
    shell, out, side = Shell("portals"), np.array(polar(1, angle)), np.array(polar(1, angle + 90))
    half, (leg, lintel), (front_top, back_top) = PORTAL_WIDE / 2, PORTAL_LEG, PORTAL_TOP
    under = front_top - lintel
    ring = [(-half, PORTAL_FOOT), (leg - half, PORTAL_FOOT), (leg - half, under), (half - leg, under), (half - leg, PORTAL_FOOT), (half, PORTAL_FOOT),
            (half, front_top), (-half, front_top)]  # fmt: skip
    back = SHOP_RADIUS + 0.10
    at = lambda p, r: (*(r * out + p[0] * side), back_top if r == back and p[1] == front_top else p[1])
    for p, q in closed(ring):
        shell.add([at(p, PORTAL_FRONT), at(q, PORTAL_FRONT), at(q, back), at(p, back)], WOOD, (*((q[1] - p[1]) * side), p[0] - q[0]))
    for r, facing in ((PORTAL_FRONT, -out), (back, out)):
        shell.add([at(p, r) for p in ring], WOOD, (*facing, 0))
    return shell.solid()


def letters():
    """The terminal's name on the panes, from the outlines of Blender's own font."""
    curve = bpy.data.curves.new("letters", "FONT")
    curve.body, curve.resolution_u = NAME, 3
    curve.offset, curve.space_character = 0.012, 1.06  # the photo's strokes are heavier than the font's; closer, two letters would touch
    item = bpy.data.objects.new("letters", curve)
    bpy.context.scene.collection.objects.link(item)
    bpy.context.view_layer.update()
    mesh = item.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    flat, faces = np.array([p.co[:2] for p in mesh.vertices]), [tuple(f.vertices) for f in mesh.polygons]
    bpy.data.objects.remove(item)
    (first, last), wide = NAME_ALONG, np.ptp(flat[:, 0])
    print(f"LETTERS drawn at {(first - last) / wide / (NAME_HIGH / flat[:, 1].max()):.3f} of the font's own width")
    turns = (first - (flat[:, 0] - flat[:, 0].min()) / wide * (first - last)) / FRONT_RADIUS
    heights = NAME_FOOT + flat[:, 1] / flat[:, 1].max() * NAME_HIGH
    near_, far = FRONT_RADIUS - NAME_PROUD, FRONT_RADIUS + 0.05
    at = lambda i, r: place(r * math.cos(turns[i]), r * math.sin(turns[i]), heights[i])
    solid, edges = Solid("name"), {}
    for face in faces:
        for corner in ((face[0], face[i], face[i + 1]) for i in range(1, len(face) - 1)):
            a, b, c = (flat[i] for i in corner)
            corner = corner if np.cross(b - a, c - a) > 0 else corner[::-1]
            out = np.array([math.cos(turns[corner[0]]), math.sin(turns[corner[0]]), 0])
            for r, facing in ((near_, -out), (far, out)):
                solid.face([at(i, r) for i in corner], "dark_gap", facing=facing)
            for i, j in zip(corner, corner[1:] + corner[:1]):
                if (j, i) in edges:
                    del edges[j, i]
                else:
                    edges[i, j] = True
    for i, j in edges:  # the outline, with the letter on its left
        way, turn = flat[j] - flat[i], turns[i]
        facing = way[1] * np.array([math.sin(turn), -math.cos(turn), 0]) - [0, 0, way[0]]
        solid.face([at(i, near_), at(j, near_), at(j, far), at(i, far)], "dark_gap", facing=facing)
    return solid


# ================================================================ pictures and materials
def spread(size, count):
    """For every pixel along one side of a picture: which of count equal parts it lies in, and how far across that part."""
    across = (np.arange(size) + 0.5) / size * count
    return across.astype(int), across % 1


def line_at(distance, half, pixels):
    """How much of a line covers a pixel whose middle lies so far from the line's; pixels to the unit of both lengths."""
    return np.clip((half - distance) * pixels + 0.5, 0, 1)


def glass_lines(name, size, up, tall):
    """How much of each pixel of a strip of dark glass is a bar, and how much a door's frame. up is the pixels' part of the strip's height, tall the
    strip's height in pixels. The last pane of the shop strip is a door: a frame round two sliding leaves."""
    pane, across = spread(size, GLASS_PANES)
    edge, shop, every = np.minimum(across, 1 - across), name == "shop", size / GLASS_PANES
    bay, wide = (PANE_WIDE, 0.05) if shop else (BAR_EVERY, GLASS_BAR)
    bars = line_at(edge, wide / 2 / bay, every)[None, :] * np.ones((len(up), 1))
    if not shop:
        return np.maximum(bars, line_at(np.abs(up - GLASS_RAIL), wide / 2 / GLASS_STRIPS[name][2], tall)), np.zeros_like(bars)
    door = pane == GLASS_PANES - 1
    bars[:, door] = 0
    leaves = line_at(np.min([np.abs(edge - at) for at in (0.02, 0.27)], axis=0), 0.02, every)[None, :]
    return bars, np.maximum(leaves, line_at(1 - up, 0.05, tall)) * door


def draw_dark_glass():
    """Three strips of glass one over the other, each five panes wide: darker at the sill, with bars between. And what is left of the reflection."""
    size, rng = GLASS_SHEET, np.random.default_rng(697)
    colour, bars = np.zeros((size, size, 3)), np.zeros((size, size))
    pane, across = spread(size, GLASS_PANES)
    edge = np.minimum(across, 1 - across)
    for name, (low, high, _) in GLASS_STRIPS.items():
        rows = slice(max(low - 6, 0), high + 6)
        up = np.clip((np.arange(size)[rows] + 0.5 - low) / (high - low), 0, 1)[:, None]
        face = (textures.rgb("#20282D") + (textures.rgb("#2A3338") - textures.rgb("#20282D")) * up)[:, None, :] * np.ones((1, size, 1))
        face *= (1 + 0.10 * (rng.random(GLASS_PANES) - 0.5))[pane][None, :, None]
        covered, frame = glass_lines(name, size, up, high - low)
        face = textures.blend(face, textures.rgb("#23282A" if name == "shop" else "#7F858A"), covered)
        if name == "shop":  # behind a door's leaves it is darker
            face[:, (pane == GLASS_PANES - 1) & (edge > 0.27)] *= 0.8
        colour[rows], bars[rows] = textures.blend(face, textures.rgb("#7F858A"), frame), np.maximum(covered, frame)
    return colour, 1 - (1 - SHINE_LEFT) * bars


def draw_glass_light():
    """The dark glass's light at night, a page for each entry of PAGES from the bottom up: strips as in its picture, brighter toward a pane's
    head, bars dark."""
    wide, high = GLASS_LIGHT
    tall, light = high // len(PAGES), np.zeros((high, wide, 3))
    pane, _ = spread(wide, GLASS_PANES)
    varied = (1 + PANE_VARIES * (np.random.default_rng(2026).random(GLASS_PANES) - 0.5))[pane][None, :, None]
    middles = np.arange(tall) + 0.5
    for number, strips_ in enumerate(PAGES):
        for name, level in strips_.items():
            low, top = (row * tall / GLASS_SHEET for row in GLASS_STRIPS[name][:2])
            rows = np.flatnonzero((middles > low - 3) & (middles < top + 1.5))
            up = np.clip((middles[rows] - low) / (top - low), 0, 1)[:, None]
            open_ = 1 - np.maximum(*glass_lines(name, wide, up, top - low))
            fall = (PANE_FOOT_LIGHT + (1 - PANE_FOOT_LIGHT) * up) / ((1 + PANE_FOOT_LIGHT) / 2)
            light[number * tall + rows] = (fall * open_)[..., None] * varied * level
    return textures.to_srgb(light)


def draw_front_light():
    """The front's light at night, laid out as its picture: the lower row even, the upper one fading toward its head, joints dark; a breath of
    light in the canopy, none in the skylights, the apron's soft light on the pavement, and the light bars."""
    size, light = FRONT_LIGHT_SHEET, np.zeros((FRONT_LIGHT_SHEET, FRONT_LIGHT_SHEET, 3))
    _, across = spread(size, PANES_DRAWN)
    upright = line_at(np.minimum(across, 1 - across), FRONT_JOINT / 2 / PANE_WIDE, size / PANES_DRAWN)[None, :]
    middles = (np.arange(size) + 0.5) / size * FRONT_SHEET
    even = {"lower": FRONT_LIGHT, "canopy": CANOPY_LIGHT, "pavement": WALL_LIGHT[0], "light": BAR_LIGHT}
    for name, ends in {"upper": (FRONT_LIGHT, FRONT_HEAD_LIGHT), **{name: (level, level) for name, level in even.items()}}.items():
        low, high = FRONT_STRIPS[name]
        rows = np.flatnonzero((middles > low - 6) & (middles < high + 6))
        up = np.clip((middles[rows] - low) / (high - low), 0, 1)[:, None]
        joints = 0.0
        if name in ("lower", "upper"):
            metres = PANE_ROWS[name == "upper"][1] - PANE_ROWS[name == "upper"][0]
            joints = np.maximum(line_at(np.minimum(up, 1 - up), FRONT_JOINT / 2 / metres, (high - low) * size / FRONT_SHEET), upright)
        shade = FLOODLIGHT if name == "pavement" else KERB_WARM
        light[rows] = ((ends[0] + (ends[1] - ends[0]) * up) * (1 - joints) * np.ones((1, size)))[..., None] * shade
    return textures.to_srgb(light)


def draw_front():
    """The front's two rows, eight panes wide, with their upright stripes and dark joints; over them the canopy, the skylights, the
    pavement and the light bars."""
    size, rng = FRONT_SHEET, np.random.default_rng(1978)
    colour, joints = np.tile(textures.rgb("#A6B2AD"), (size, size, 1)), np.zeros((size, size))
    _, across = spread(size, PANES_DRAWN)
    upright = line_at(np.minimum(across, 1 - across), FRONT_JOINT / 2 / PANE_WIDE, size / PANES_DRAWN)
    for name, metres in zip(("lower", "upper"), (row[1] - row[0] for row in PANE_ROWS)):
        low, high = FRONT_STRIPS[name]
        rows = slice(max(low - 6, 0), high + 6)
        stripes, x = np.empty(size), 0
        while x < size:
            wide = round(rng.uniform(0.08, 0.25) / PANE_WIDE * size / PANES_DRAWN)
            stripes[x : x + wide], x = rng.random(), x + wide
        up = np.clip((np.arange(size)[rows] + 0.5 - low) / (high - low), 0, 1)
        level = line_at(np.minimum(up, 1 - up), FRONT_JOINT / 2 / metres, high - low)
        joints[rows] = np.maximum(level[:, None], upright[None, :])
        face = textures.rgb("#98ADA1") + (textures.rgb("#ABBEB2") - textures.rgb("#98ADA1")) * stripes[:, None]
        colour[rows] = textures.blend(np.tile(face, (len(up), 1, 1)), textures.rgb("#3A3C3E"), joints[rows])
    whole = (np.arange(size) + 0.5) / size
    for name, base, line_, places in (
        ("canopy", "#A6B2AD", "#6F7976", (0.0, 1.0)),
        ("skylight", "#7D8C8F", "#A8B2B3", (0.5,)),
        ("pavement", PAVEMENT, PAVEMENT, ()),
        ("light", "#D9DAD5", "#D9DAD5", ()),
    ):
        low, high = FRONT_STRIPS[name]
        bays, wide = (SKYLIGHT_BAYS, 0.08) if name == "skylight" else (1, 0.012)
        cover = np.max([line_at(np.abs(whole * bays % 1 - x), wide, size / bays) for x in places], axis=0) if places else np.zeros(size)
        rows = slice(low - 6, size if name == "skylight" else high + 6)  # the skylights' colour runs on up to the next
        colour[rows] = textures.blend(np.tile(textures.rgb(base), (size, size, 1)), textures.rgb(line_), cover[None, :] * np.ones((size, 1)))[rows]
    return colour, 1 - (1 - SHINE_LEFT) * joints


def draw_tile():
    """The tile of wall panels, by which their paint is multiplied: two upright joints and a level one, its middle plain. It wraps both ways."""
    (wide, high), (joint, tone) = TILE_METRES, TILE_JOINT
    upright = np.max([textures.line(TILE, TILE * x, joint / 2 / wide * TILE, 1.0) for x in (0.25, 0.75)], axis=0)
    level = textures.line(TILE, 0, joint / 2 / high * TILE, 1.0)
    return 1 - (1 - tone) * np.maximum(upright[None, :], level[:, None])[..., None] * np.ones(3)


def draw_sheet():
    """One solar row with its gap on the left, one rib of the brown roof on the right, both as parts of their paint. Both halves are equally light
    in the mean, so that they do not change each other where the renderer shrinks the sheet."""
    up = (np.arange(SHEET_HIGH) + 0.5) / SHEET_HIGH
    panel = textures.to_linear(textures.rgb("#63686F")) / textures.to_linear(textures.rgb(MATERIALS["solar"][0]))
    gap = (up > 1 - SOLAR_GAP / SLAB_ROW)[:, None]
    solar = np.where(gap, 1.0, panel)
    rib = np.where(up < 0.16, 1.22, np.where(up > 0.84, 0.72, 1.0))
    ribs = solar.mean(0) * (rib / rib.mean())[:, None]
    half = SHEET_WIDE // 2
    return textures.to_srgb(np.concatenate([np.tile(side[:, None], (1, half, 1)) for side in (solar, ribs)], axis=1))


def png(pixels):
    """An 8-bit PNG with alpha, from rows from the top down. Nothing is multiplied by the alpha."""
    high, wide, _ = pixels.shape
    rows = np.hstack([np.zeros((high, 1), np.uint8), pixels.reshape(high, -1)])  # each row begins with its filter, none
    parts = (b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)), (b"IDAT", zlib.compress(rows.tobytes(), 9)), (b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + b"".join(
        struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data)) for kind, data in parts
    )


def dull_bars(path):
    """Takes most of the glass's reflection off its bars and joints: the alpha of a glass picture, which the file then names as its
    specularTexture too. Blender's exporter cannot write that."""
    tree, blocks = glb._take_apart(path)
    for name, (_, shine) in (("dark_glass", draw_dark_glass()), ("front_glass", draw_front())):
        made = next(m for m in tree["materials"] if m["name"] == name)
        texture = made["pbrMetallicRoughness"]["baseColorTexture"]
        number = tree["textures"][texture["index"]]["source"]
        sheet = np.dstack([glb.Glb(path).picture(number), shine])[::-1]  # both have their lowest row first, a PNG its highest
        block_ = tree["images"][number]["bufferView"]
        blocks[block_] = png(np.round(sheet * 255).astype(np.uint8))
        tree["bufferViews"][block_]["byteLength"] = len(blocks[block_])
        made["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)


def place_light(path):
    """Tells the file that the dark glass's light is a stack of pages, of which the picture's own height is one: a scale and a shift that the app
    can do without, so the file does not demand it."""
    tree, blocks = glb._take_apart(path)
    made = next(m for m in tree["materials"] if m["name"] == "dark_glass")
    part = 1 / len(PAGES)
    made["emissiveTexture"]["extensions"] = {"KHR_texture_transform": {"offset": [0, 1 - part], "scale": [1, part]}}  # glTF counts from the top
    tree["extensionsUsed"] = sorted({*tree["extensionsUsed"], "KHR_texture_transform"})
    glb._put_together(path, tree, blocks)


def make_materials(broken):
    tile, sheet = textures.image("panels", draw_tile()), textures.image("roof_rows", draw_sheet())
    glass, front = textures.image("dark_glass", draw_dark_glass()[0]), textures.image("front", draw_front()[0])
    pictures = {
        "panel_grey": tile,
        "panel_lit": tile,
        "dark_glass": glass,
        "front_glass": front,
        "canopy_glass": front,
        "solar": sheet,
        "roof_brown": sheet,
    }
    front_light = {"glow_image": textures.image("front_light", draw_front_light())}
    lights = {
        "panel_lit": {"glow": WALL_LIGHT},
        "metal_dark": {"glow": METAL_LIGHT},
        "dark_glass": {"glow_image": textures.image("glass_light", draw_glass_light())},
        "front_glass": front_light,
        "canopy_glass": front_light,
    }
    strength = lambda name, usual: 1.0 if "shine" in broken and name in ("dark_glass", "front_glass") else usual
    drawn = {name: {"base": pictures.get(name), **lights.get(name, {})} for name in MATERIALS}
    return {
        name: textures.material(name, colour, rough, reflection=strength(name, reflection), tint=shade, **drawn[name])
        for name, (colour, rough, reflection, shade) in MATERIALS.items()
    }


def before_kerb(broken):
    """All that stands before and under the kerb front."""
    return [*kerb_ground(broken), *canopies(broken), *(portal(angle) for angle in PORTALS), letters()]


def build(broken):
    roofs = list(masses(broken))
    hosts = [next(m for m in roofs if m.name == name) for name in ("box", "high roof", "low deck")]
    bands = banded(broken)
    for part in roofs:
        part.cells = lambda out, ends, own=part.cells: [*own(out, ends), *bands(out, ends)]
    found = [*skylights(broken), *plant_boxes(), *plant_house(), *(solar_slab(field, hosts) for field in slab_fields()), *roofs]
    plan_ = Plan("building", found, lines=[((-45.3, 148.7), (-45.3, 149.7))])  # where the kerb's open storey ends within a wall
    west, east, (south, north) = joint_end(broken), JOINT_U[1], JOINT_V
    feet = [*FEET[:-1], FEET[-1]._replace(ends=(FEET[-1].ends[0], (west, north)))]
    under = [(foot, *open_storey(plan_, foot)) for foot in feet]
    plan_.cut(plan_.stretch(((west, north), (east, south))), [(east, north)], JOINT_FOOT, (PANEL, PANEL))
    if "front" not in broken:  # that front has no joint where the storey ends
        kerb_storey(plan_, broken)
    ends, foot, _ = LINK_OPEN
    plan_.cut(plan_.stretch(ends), [], foot, (PANEL, DARK))
    solids = [plan_.solid(), *(lattice(well, broken) for well in WELLS), joint_floor()]
    solids += [foot_floor(k, line) for k, (_, line, _) in enumerate(under)]
    solids += [column for foot, line, heights in under for column in foot_columns(foot, line, heights)]
    solids += [solid for ways in WALKWAYS.values() for way in ways for solid in walkway(way, broken)]
    solids += before_kerb(broken)
    tally = defaultdict(int)
    for solid in solids:
        tally[solid.name] += len(solid.triangles)
    print("TRIANGLES", dict(tally))
    return to_object("terminal 1", solids, make_materials(broken))


# ================================================================ gates
CAB, CAB_H = (-79.3, 180.1), (63.35, 63.38)  # the cab's eye with flattening on and off (D)
# Corners, not walls: the sight passes through the last metre of a higher block and meets the lower deck behind it.
DASHES_LEFT = (452.6, 248.8), (528.5, 255.5)
CROWN_HIDES = 164.0  # metres: nearer than that the tower's own crown hides everything from the cab (D)
SHARP = 1663  # pixels: the focal length of the app's 60 degree view
TOWER = {"file": "tower.glb", "lat": 37.6159081, "lon": -122.3838381, "bearing": 118.0, "ground": 0.35}  # its manifest entry; its zero in h (D)
RIMS = {  # gate 4
    "box": ((188.15, 248.5), (152.9, 200.1), 22.70), "pier": ((400, 288.15), (528.3, 270), 17.88), "low deck": ((400, 295.7), (542.1, 270), 12.63),
    "north block": ((-46.1, 170), 16.45), "raised block": ((-48.8, 215), 18.97),
    "front": (*((154.8 * math.cos(math.radians(a)), 154.8 * math.sin(math.radians(a))) for a in (80, 30, 0)), 18.10),
}  # fmt: skip
DECKS = {  # gate 5; the box is read on the lane between its solar fields, which the brief's point 200, 235 is not
    (198, 240): 21.80, (330, 262): 17.25, (105, 168): 17.25, (490, 247): 12.04, (410, 262): 11.94, (300.3, 281.9): 12.0, (-30, 205): 17.75,
    (330, 249): 5.30,
}  # fmt: skip
ROOFS_C = {  # gate 7
    (-29.5, 260): 16.52, (-29.5, 295): 17.55, (-34, 260): 13.94, (-34, 295): 14.99, (-42, 300): 10.92, (-47, 346): 8.55,
}  # fmt: skip
EXTENT = (-68.0, -46.3, LOW), (560.5, 364.1, 23.40)  # gate 3; the longest walkway reaches farthest
SEEN = {  # gates 10 to 12: where a level ray starts, its way, the places and the paint it must meet
    "10 lower storey, glass": ((None, 312, 8), (0, -1, 0), (530, 500, 450, 410, 370, 320, 285, 230), "dark_glass"),
    "10 lower storey, closed": ((None, 312, 8), (0, -1, 0), (514.5, 480, 432, 388.5, 347.5, 302, 257), "panel_grey"),
    "10 lower storey, dark opening": ((None, 312, 8), (0, -1, 0), (355,), "dark_gap"),
    "11 upper storey, glass": ((None, 312, 13.6), (0, -1, 0), (490, 260), "dark_glass"),
    "11 upper storey, closed": ((None, 312, 13.6), (0, -1, 0), (440, 390, 300), "panel_grey"),
    "11 over the upper glass": ((None, 312, 16.5), (0, -1, 0), (490, 260), "panel_grey"),
    "12 west side, upper glass": ((None, 242, 13.6), (0, 1, 0), (262, 320, 360, 480), "dark_glass"),
    "12 west side, upper closed": ((None, 242, 13.6), (0, 1, 0), (276, 434), "panel_grey"),
    "12 west side, lower closed": ((None, 242, 8), (0, 1, 0), (330, 363), "panel_grey"),
    "12 west side, lower glass": ((None, 242, 8), (0, 1, 0), (310,), "dark_glass"),
}  # fmt: skip
BAND_EDGES = {  # where a level ray starts, its way, and the foot and head of the glass it finds
    "lower storey, airfield": ((500, 300), (0, -1), LOWER), "upper storey, airfield": ((490, 289.5), (0, -1), UPPER),
    "under the box":
        (tuple(np.array(BOX[0]) + 60 * np.array([0.7024, 0.7118]) + 3 * np.array([-0.7118, 0.7024])), (0.7118, -0.7024), UNDER_BOX_GLASS),
}  # fmt: skip
LOUVRES_BOX = (5, 19, 32.6, 46.5, 60.2, 73, 87, 100.8)  # gate 13: their middles along the box's wall
BETWEEN_COLUMNS = {  # gate 14: a place on a wall's face and the way into the building
    (500.1, 295.9): (0, -1), (384.1, 295.9): (0, -1), (107.4, 208.5): (0, -1), (76.0, 208.5): (0, -1),
    (204.3, 154.0): (-1, 0), (204.3, 177.2): (-1, 0),
}  # fmt: skip
FRONT_RUNS = {"north": (47.7, 89.9, 68), "south": (-8.4, 42.6, 82)}  # gate 15: angles from and to, and the panes between them
CANOPY_AT, CANOPY_GONE = (70, 20), (45, -5)  # gate 15: angles at which the canopy is and is not
GLOWING = "canopy_glass", "dark_glass", "front_glass", "metal_dark", "panel_lit"  # gate 18: and no roof, solar, wood, garden or undercroft
WALLS_AT_NIGHT = {  # gate 18: where a ray starts, its way, and the red it must find
    "pier, airfield side": ((432, 312, 8), (0, -1, 0), 0.045), "pier, over the low deck": ((440, 292, 13.6), (0, -1, 0), 0.045),
    "slanting strip": ((165, 270, 11.5), (1, -1, 0), 0.045), "main roof's wall": ((30, 215, 15), (0, -1, 0), 0.045),
    "box, long wall": ((170, 240, 21.5), (1, -1, 0), 0.045), "pier, west side": ((330, 242, 8), (0, 1, 0), 0.045),
    "wing's end": ((292, 200, 15.5), (0, 1, 0), 0.045), "Boarding Area C, end wall": ((-29.5, 380, 10), (0, -1, 0), 0.045),
    "Boarding Area C, north-east": ((-60, 300, 9.5), (1, 0, 0), 0.045), "raised block": ((-60, 214.2, 17.5), (1, 0, 0), 0.035),
    "north block, kerb side": ((-20.2, 135, 11), (0, 1, 0), 0), "box, end toward the tower": ((150, 190, 21), (0.727, 0.686, 0), 0),
    "south-west wall": ((230, 90, 11), (-1, 0, 0), 0),
}  # fmt: skip
GRIDS = (2.275, 2.133), (2.35, 2.133)  # gate 16: the bars' pitch along u and along v in each well
GRID_BAR = 0.35  # gate 16: how wide a bar is
LOUVRES_PIER = 449, 375.5, 349.5, 334, 323.2  # gate 18: their middles, u
FRONT_LIGHTS = (  # gate 18: a height, a radius to look from, and what the middle one of many places reaches and none passes
    ("front, lower row", 12.0, 150, (0.475, 0.525)), ("front, upper row at its foot", 14.3, 150, (0.44, 0.50)),
    ("front, upper row at h 17.7", 17.7, 150, (0.09, 0.14)), ("shop glass", 7.6, 153, (0.34, 0.44)),
)  # fmt: skip
HALL_SEEN = {  # gate 15: places from which a ray starts, its way, and the paint it must meet
    "glass": ([(u, -30, h) for u in (160, 166, 172) for h in (1.4, 3, 6, 8.5, 11, 14)], (0, 1, 0), "dark_glass"),
    "frame": ([(160, -30, 16.5), (166, -30, 16.5), (172, -30, 16.5), (154, -30, 8)], (0, 1, 0), "dark_gap"),
    "closed wall at v -45.2": ([(195, -52, 12)], (0, 1, 0), "panel_grey"), "closed wall at u 177.7": ([(170, -35, 12)], (1, 0, 0), "panel_grey"),
}  # fmt: skip
SOFT_LIGHT, BAY_LIGHT, HALL_LIGHT = (0.043, 0.047), (0.26, 0.34), (0.34, 0.44)  # gate 18: pavement and counters; open bays; the hall's panes
WALL_NAMES = {"panel_lit": "panel_grey"}  # the two paints of the pale walls are one to every gate but the one for the paints
PAINTS = {  # gate 19: a place, the way a ray goes, the material and the finished colour
    "pale wall toward the airfield": ((432.0, 312, 8), (0, -1, 0), "panel_lit", "#C3C6C8"),
    "rim over it": ((432.0, 312, 12.5), (0, -1, 0), "panel_lit", "#D3D4D0"),
    "north block's kerb side": ((-20.2, 135, 11.0), (0, 1, 0), "panel_grey", "#C3C6C8"), "main roof": ((105, 168, 40), DOWN, "roof_white", "#DCDBD6"),
    "raised block": ((-60, 214.2, 17.5), (1, 0, 0), "metal_dark", "#7F8285"), "portal": ((0, 0, 9.0), polar(1, 78.0), "wood", "#5F4D43"),
}  # fmt: skip


def tower_place():
    """The tower model's place and turn in this model's plan: its zero's u and v, and the directions of its own x and y there."""
    (lat, lon), (a, e2) = (ENTRY["position"][key] for key in ("lat", "lon")), (6378137.0, 0.00669438)
    bend = 1 - e2 * math.sin(math.radians(lat)) ** 2
    east = math.radians(TOWER["lon"] - lon) * a / math.sqrt(bend) * math.cos(math.radians(lat))
    north = math.radians(TOWER["lat"] - lat) * a * (1 - e2) / bend**1.5
    way = lambda bearing: np.array([math.sin(math.radians(bearing)), math.cos(math.radians(bearing))])
    u, v = way(AXIS), way(AXIS - 90)
    x, y = way(TOWER["bearing"]), way(TOWER["bearing"] - 90)
    zero = ORIGIN[:2] + [u @ (east, north), v @ (east, north)]
    return zero, np.array([[x @ u, x @ v], [y @ u, y @ v]])


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.parts = measure.Report(), measure.Probe(self.model), measure.shells(self.model)
        self.corners = self.model.corners + ORIGIN
        across = np.cross(self.corners[:, 1] - self.corners[:, 0], self.corners[:, 2] - self.corners[:, 0])
        self.normals = across / np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-12)
        self.trees = [BVHTree.FromPolygons(q.reshape(-1, 3).tolist(), np.arange(3 * len(q)).reshape(-1, 3).tolist())
                      for q in (self.model.corners[p["triangles"]] for p in self.parts)]  # fmt: skip
        self.largest = max(range(len(self.trees)), key=lambda i: self.parts[i]["volume"])
        self.look = measure.Look(self.model)

    def met(self, start, way, reach=1000.0):
        """The first face a ray meets, in the brief's numbers: its place, its material and its triangle."""
        hit = self.probe.hit(np.asarray(start, float) - ORIGIN, way, reach)
        return (hit[0] + ORIGIN, WALL_NAMES.get(hit[1], hit[1]), hit[2]) if hit else (np.full(3, -99.0), None, None)

    def down(self, u, v, start=40.0):
        return float(self.met((u, v, start), DOWN)[0][2])

    def paint(self):
        self.report.at_most("2 vertex colours over 1", int((self.model.colours > 1 + 1e-6).sum()), 0)
        missing = [
            self.model.materials[p["material"]]["name"] for m in self.model.json["meshes"] for p in m["primitives"]
            if self.model.materials[p["material"]]["name"] in PICTURED and "TEXCOORD_0" not in p["attributes"]
        ]  # fmt: skip
        self.report.near(f"2 materials for pictures without texture places {missing}", len(missing), 0, 0)

    def extent(self):
        p = self.corners.reshape(-1, 3)
        for name, got, wanted in zip(("u from", "v from", "lowest", "u to", "v to", "highest"), (*p.min(0), *p.max(0)), (*EXTENT[0], *EXTENT[1])):
            self.report.near(f"3 {name}", got, wanted, 0.10)

    def heights(self):
        for name, (*places, h) in RIMS.items():
            for u, v in places:
                self.report.near(f"4 rim, {name} at {u:.1f}, {v:.1f}", self.down(u, v), h, 0.10)
        for gate, table in (("5 deck", DECKS), ("7 Boarding Area C", ROOFS_C)):
            for (u, v), h in table.items():
                self.report.near(f"{gate} at {u}, {v}", self.down(u, v), h, 0.10)

    def arc(self):
        (first, last), (low, high) = FRONT_ANGLES, ENTRANCE_ANGLES
        off = []
        for angle in (a for a in np.linspace(first + 0.7, last - 0.7, 23) if not low - 0.5 < a < high + 0.5):
            way = np.array([math.cos(math.radians(angle)), math.sin(math.radians(angle)), 0])
            point = self.met(way * 140 + [0, 0, 16], way, 40)[0]
            off.append(math.hypot(*point[:2]) - FRONT_RADIUS)
        self.report.at_least("6 angles at which the front was read", len(off), 20)
        self.report.at_most("6 front, farthest from its radius", max(map(abs, off)), 0.03)

    def joint(self):
        """Both models in one frame: the strip meets the tower's base, and no wall of one lies in the plane of the other's."""
        other = glb.Glb(REPO / "scenery" / AIRPORT / TOWER["file"])
        zero, turn = tower_place()
        flat = other.corners[:, :, :2] @ turn + zero
        theirs = np.concatenate([flat, other.corners[:, :, 2:] + TOWER["ground"]], axis=2)
        tree = BVHTree.FromPolygons(theirs.reshape(-1, 3).tolist(), np.arange(3 * len(theirs)).reshape(-1, 3).tolist())
        for v in (158, 170, 186, 195):
            point, name, _ = self.met((-47.5, v, 14.5), DOWN)
            self.report.near(f"8 roof beside the tower at -47.5, {v}", point[2] if name == "roof_white" else -99, JOINT_TOP, 0.02)
        for v in (156.6, 170, 186.5):
            base, _, _, _ = tree.ray_cast(Vector((-46.5, v, JOINT_TOP)), Vector((-1, 0, 0)), 5)
            edge, _, _ = self.met((-60, v, JOINT_TOP - 0.3), (1, 0, 0), 30)
            self.report.at_least(f"8 the strip's end inside the tower's base at v {v}", base.x - edge[0], 0.05)
        across = np.cross(theirs[:, 1] - theirs[:, 0], theirs[:, 2] - theirs[:, 0])
        units = across / np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-12)
        near = (np.abs(units[:, 2]) < 0.1) & (theirs[:, :, 0].max(1) > -52) & (theirs[:, :, 1].max(1) > 150) & (theirs[:, :, 1].min(1) < 192)
        shared = sum(self._in_plane(t, n) for t, n in zip(theirs[near], units[near]))
        self.report.note("8 walls of the tower's base looked at", int(near.sum()))
        self.report.near("8 faces of this model in the plane of the tower's base walls", shared, 0, 0)

    def _in_plane(self, face, normal):
        """How many faces of this model lie within 0.05 m of the plane of another's and beside it."""
        alike = np.abs(self.normals @ normal) > 0.998
        close = (np.abs((self.corners - face[0]) @ normal) < 0.05).all(1)
        meets = ((self.corners.min(1) < face.max(0) + 0.05) & (self.corners.max(1) > face.min(0) - 0.05)).all(1)
        return int((alike & close & meets).sum())

    def dashes(self):
        """No upward face close behind a wall the cab sees may be seen so nearly edge-on that the app draws it through the wall."""
        found, looked, self.sills = {}, 0, set()
        for eye in (np.array([*CAB, h]) for h in CAB_H):
            for spot in self._wall_heads(eye):
                looked += 1
                for bad in self._behind(eye, spot):
                    key = (round(bad[0]), round(bad[1]), round(bad[2], 1))
                    found.setdefault(key, bad)
        self.report.note("9 places on wall heads the cab sees", looked)
        if found:
            self.report.note("9 where: u, v, h, metres behind the wall, slope, limit", [np.round(b, 3).tolist() for b in list(found.values())[:40]])
        left = [b for b in found.values() if any(math.dist(b[:2], place_) < 1.7 for place_ in DASHES_LEFT)]
        self.report.note(f"9 of these, left behind the corners at {DASHES_LEFT}", len(left))
        self.report.note("9 window sills beside a post and floors under a column, left: each is also seen beside it", len(self.sills))
        self.report.near("9 places where a dash would show from the cab, but for those left", len(found) - len(left), 0, 0)

    def _wall_heads(self, eye):
        """Points along the level heads of the outer walls that an eye sees, one every 2 m or less. The sides of the solar slabs are left out:
        they are under one pixel high from the cab."""
        slabs = self.model.material == self.model.material_named("solar")
        towards = ((eye - self.corners.mean(1)) * self.normals).sum(1)
        for t in np.flatnonzero((np.abs(self.normals[:, 2]) < 0.1) & (towards > 0) & (self.corners[:, :, 2].max(1) > 1) & ~slabs):
            face = self.corners[t]
            head = face[face[:, 2] > face[:, 2].max() - 1e-3]
            if len(head) != 2 or math.dist(*head) < 0.05 or math.dist(head.mean(0)[:2], CAB) < CROWN_HIDES:
                continue
            for part in (np.arange(int(math.dist(*head) / 2) + 1) + 0.5) / (int(math.dist(*head) / 2) + 1):
                spot = head[0] + part * (head[1] - head[0])
                sight = spot + 0.03 * self.normals[t] - [0, 0, 0.02] - eye
                if self.met(eye, sight, np.linalg.norm(sight) - 0.01)[1] is None:
                    yield spot

    def _behind(self, eye, spot):
        """The upward faces hidden behind one point of a wall's head: place, how far behind it, the angle to the sight and its limit."""
        flat = spot[:2] - eye[:2]
        far = math.hypot(*flat)
        slope, way = (eye[2] - spot[2]) / far, flat / far
        for back in np.arange(0.1, 4.0, 0.1):  # nearer than that, one shape ends inside another
            u, v = spot[:2] + back * way
            point, _, t = self.met((u, v, spot[2] - slope * back - 1e-3), DOWN, 30)
            if t is None or self.normals[t][2] < 0.02:
                continue
            sight = eye - point
            angle, limit = self.normals[t] @ sight / np.linalg.norm(sight), np.linalg.norm(sight) / (2 * SHARP * back)
            before = point + (back + 0.05) * np.array([*-way, slope])
            if not (0 < angle < limit and self.met(before, point - before, 0.09)[1]):  # the wall reaches down to the line of sight
                continue
            if self._is_sill(t) or self._is_floor(t):
                self.sills.add(t)
            else:
                yield (*point, back, angle, limit)

    def _is_floor(self, t):
        """Whether a face is the floor of an open storey, on which the columns stand."""
        return self.model.material[t] == self.model.material_named("dark_gap") and self.corners[t][:, 2].max() < 1.1

    def _is_sill(self, t):
        """Whether a face is the sill of a band's glass, going by its place and its fall."""
        (low, *_, high), foot = np.sort(self.corners[t][:, 2]), {band.row[0] for band in BANDS}
        return self.normals[t][2] > 0.9 and high - low > SILL_FALL - 0.01 and any(abs(low - h) < 0.01 and high < h + SILL_FALL + 0.01 for h in foot)

    def families(self):
        """Sawteeth, wells and solar slabs, counted; and nothing floats."""
        middle = np.mean(SAW_U)
        glass = [self.met((middle + 0.8, v + 0.3, 18.5), (0, -1, 0), 1)[1] == "dark_glass" for v in SAW_GLASS]
        teeth = sum(seen and abs(self.down(middle, v - 0.02) - SAW_H[1]) < 0.05 for seen, v in zip(glass, SAW_GLASS))
        self.report.near("16 sawteeth", teeth, 5, 0)
        bay = lambda reach, count: reach[0] + (reach[1] - reach[0]) / count * (count // 2 + 0.5)
        self.report.near("16 wells", sum(abs(self.down(bay(u, n), bay(v, LATTICE_ROWS)) - WELL_FLOOR) < 0.1 for u, v, n in WELLS), 2, 0)
        for (u, v, n), pitches in zip(WELLS, GRIDS):
            self._grid((u, bay(v, LATTICE_ROWS)), pitches[0], lambda x, other: (x, other))
            self._grid((v, bay(u, n)), pitches[1], lambda x, other: (other, x))
        places = [field.middle for field in slab_fields()]
        missed = [p for p in places if self.met((*p, 40), DOWN)[1] != "solar"]
        self.report.near(f"16 solar slabs missed of {len(places)} {missed[:5]}", len(missed), 0, 0)
        lids = [self.met((u, v, 40), DOWN) for u, v, *_ in SKYLIGHTS]
        self.report.near("16 skylights", sum(m == "canopy_glass" and abs(p[2] - s[-1]) < 0.05 for (p, m, _), s in zip(lids, SKYLIGHTS)), 3, 0)
        self.report.near("16 plant boxes", sum(abs(self.down(u, v) - top) < 0.05 for u, v, *_, top in PLANT), len(PLANT), 0)
        self.report.near("16 plant house and its head", sum(abs(self.down(*p) - top) < 0.05 for p, _, top in (PLANT_HOUSE, PLANT_HEAD)), 2, 0)
        self.held = self._held()
        loose = [np.round(self.corners[p["triangles"]].mean((0, 1)), 1).tolist() for i, p in enumerate(self.parts) if i not in self.held]
        self.report.near(f"17 pieces that float free {loose[:6]}", len(loose), 0, 0)

    def _grid(self, line, pitch, spot):
        """The bars over a well along one line across it: from and to, and the line's other coordinate; spot puts the two in order."""
        (first, last), other = line
        places = np.arange(first + 0.1, last - 0.1, 0.01)
        bars = np.concatenate([[False], [self.down(*spot(x, other)) > 15 for x in places], [False]])
        starts, ends = np.flatnonzero(bars[1:] & ~bars[:-1]), np.flatnonzero(bars[:-1] & ~bars[1:])
        name = "16 bars over the well at {:.0f}, {:.0f}".format(*spot((first + last) / 2, other))
        self.report.near(f"{name}, pitch of {len(starts)}", float(np.diff((starts + ends) / 2).mean()) / 100, pitch, 0.03)
        self.report.near(f"{name}, width", float((ends - starts).mean()) / 100, GRID_BAR, 0.03)

    def _held(self):
        """The numbers of all shapes that hang together with the largest, each reaching into the next."""
        boxes = np.array([[f(self.corners[p["triangles"]].reshape(-1, 3), axis=0) for f in (np.min, np.max)] for p in self.parts])
        found, waiting = {self.largest}, [self.largest]
        while waiting:
            i = waiting.pop()
            near_ = ((boxes[:, 0] <= boxes[i, 1]) & (boxes[:, 1] >= boxes[i, 0])).all(1)
            for j in map(int, np.flatnonzero(near_)):
                if j not in found and self.trees[i].overlap(self.trees[j]):
                    found.add(j)
                    waiting.append(j)
        return found

    def storeys(self):
        """Glass and closed stretches at the brief's places; then every run of glass and every gap between two of them, by the tables."""
        for name, (start, way, places, wanted) in SEEN.items():
            wrong = [u for u in places if self.met((u, *start[1:]), way)[1] != wanted]
            self.report.near(f"{name}: places without {wanted} {wrong}", len(wrong), 0, 0)
        for name, (start, way, row) in BAND_EDGES.items():
            glass = [h for h in np.arange(row[0] - 1, row[1] + 1, 0.01) if self.met((*start, h), (*way, 0))[1] == "dark_glass"]
            self.report.near(f"10 {name}, foot of the glass", min(glass, default=-99), row[0] + SILL_FALL, 0.03)
            self.report.near(f"10 {name}, head of the glass", max(glass, default=-99), row[1], 0.03)
        runs, missed, open_ = 0, [], []
        for band in BANDS:
            panes = glazing(band, set())
            runs += len(panes)
            height = sum(band.row) / 2
            missed += [(band.line[0], round(sum(p) / 2, 1)) for p in panes if not self._glass(band, sum(p) / 2, height)]
            open_ += [(band.line[0], round((a[1] + b[0]) / 2, 1)) for a, b in pairwise(panes) if self._glass(band, (a[1] + b[0]) / 2, height)]
        self.report.near(f"12 runs of glass missed of {runs} {missed[:4]}", len(missed), 0, 0)
        self.report.near(f"12 gaps between two runs that show glass {open_[:4]}", len(open_), 0, 0)

    def _glass(self, band, s, height):
        """Whether a band's wall shows glass there, set back as it should be, from whichever side it is seen."""
        a, way = np.array(band.line[0], float), normalised(np.subtract(band.line[1], band.line[0]))
        for out in (np.array([-way[1], way[0]]), np.array([way[1], -way[0]])):
            point, name, _ = self.met((*(a + s * way + 0.5 * out), height), (*-out, 0), 0.5 + band.sunk + 0.05)
            if name == "dark_glass" and abs((a - point[:2]) @ out - band.sunk) < 0.02:
                return True
        return False

    def louvres(self):
        a, way = np.array(BOX[0]), normalised(np.subtract(BOX[1], BOX[0]))
        start = lambda s: (*(a + s * way + 3 * np.array([-way[1], way[0]])), 19)

        def tone(s):
            _, name, t = self.met(start(s), (way[1], -way[0], 0))
            return float((self.model.colours[t] / WALL_TINT).mean()) if name == "panel_grey" else -1.0

        between_ = [sum(pair) / 2 for pair in pairwise(LOUVRES_BOX)]
        self.report.near("13 louvres at tone 0.55", sum(abs(tone(s) - 0.55) < 0.02 for s in LOUVRES_BOX), 8, 0)
        self.report.near("13 plain panel between them", sum(abs(tone(s) - 1) < 0.02 for s in between_), 7, 0)
        dark = [abs(tone(s) - 0.55) < 0.02 for s in np.arange(0.2, 117, 0.2)]
        self.report.near("13 louvres in the whole wall", sum(b and not a for a, b in pairwise([False, *dark])), 8, 0)

    def undercrofts(self):
        """The open storeys: dark back walls between the columns, and a floor everywhere under the walls."""
        for (u, v), way in BETWEEN_COLUMNS.items():
            point, name, _ = self.met((u - way[0], v - way[1], 2.5), (*way, 0))
            deep = float((point[:2] - (u, v)) @ way) if name == "dark_gap" else -99
            self.report.near(f"14 back wall behind {u}, {v}", deep, FOOT_DEEP, 0.05)
        bare_, looked, drowned = [], 0, []
        for a, b, out in self._wall_feet():
            count = max(1, int(math.dist(a, b) / 2))
            for part in (np.arange(count) + 0.5) / count:
                spot = a + part * (b - a) - 0.6 * out
                point, name, _ = self.met((*spot[:2], 2.5), DOWN)
                looked += 1
                if name != "dark_gap" or point[2] > self._floor_limit(*spot[:2]):
                    bare_.append(spot.round(1).tolist())
                drowned += [spot.round(1).tolist() for a_, b_, h in ROUGH_GROUND if math.dist((a_, b_), spot[:2]) < 12 and h > point[2]]
        self.report.at_least("14 places looked at under the walls", looked, 400)
        self.report.near(f"14 places under the walls without a floor {bare_[:40:4]}", len(bare_), 0, 0)
        self.report.near(f"14 places where the ground drawn without flattening comes through the floor {drowned[:4]}", len(drowned), 0, 0)

    @staticmethod
    def _floor_limit(u, v):
        """How high a floor may lie: a little over the drawn ground, but higher where that rises without flattening."""
        rough = min(math.hypot(u - a, v - b) for a, b, _ in ROUGH_GROUND) < 1.5 * ROUGH_REACH
        return 1.1 if rough else ground(u, v) + 0.35

    def _wall_feet(self):
        """The lower edges of the outer walls over the open storeys: both ends and the way out."""
        walls = np.zeros(len(self.corners), bool)
        walls[self.parts[self.largest]["triangles"]] = True
        walls &= (np.abs(self.normals[:, 2]) < 0.1) & (self.model.material != self.model.material_named("dark_gap"))
        for height in {height for foot in FEET for _, height, _ in foot.parts} | {*KERB_PARTS, LINK_OPEN[1]}:
            for t in np.flatnonzero(walls & (np.abs(self.corners[:, :, 2].min(1) - height) < 2e-3)):
                ends = self.corners[t][np.abs(self.corners[t][:, 2] - height) < 2e-3]
                closed_below = height > 9 and len(ends) == 2 and math.degrees(math.atan2(*ends.mean(0)[1::-1])) < KERB_END  # the front's south end
                if len(ends) == 2 and math.dist(*ends) > 0.5 and not closed_below:
                    yield (*ends, self.normals[t])

    def front(self):
        """The kerb front: its panes counted by their kinds, its levels, canopy, door portals and the name."""
        meets = lambda angle, h, start=140: self.met((*polar(start, angle), h), (*polar(1, angle), 0), 40)
        for side, (first, last, panes) in FRONT_RUNS.items():
            seen = [meets(a, 16.8) for a in np.arange(first, last, 0.05)]
            kinds = [int(self.model.uvs[t][:, 0].mean() * PANES_DRAWN) if name == "front_glass" else -1 for _, name, t in seen]
            self.report.near(f"15 panes {side} of the entrance box", 1 + sum(a != b for a, b in pairwise(kinds)), panes, 0)
        rows = [
            (h, self.model.uvs[t][:, 1].mean() > 0.613)
            for h in np.arange(9.5, 18, 0.01)
            if (hit := meets(70.3, h, 153))[1] == "front_glass" and (t := hit[2])
        ]
        lower = [h for h, below in rows if below]
        self.report.near("15 foot of the panes", min(h for h, _ in rows), PANE_ROWS[0][0], 0.02)
        self.report.near("15 level joint", max(lower), PANE_ROWS[0][1], 0.02)
        for angle in CANOPY_AT:
            self.report.near(f"15 canopy at angle {angle}", self.down(*polar(150.3, angle), 9.85), 9.75, 0.02)
        self.report.near("15 canopy where none is", sum(self.down(*polar(150.3, angle), 9.85) > 9 for angle in CANOPY_GONE), 0, 0)
        leg = math.degrees((PORTAL_WIDE - PORTAL_LEG[0]) / 2 / PORTAL_FRONT)
        frames = [all(self._is_leg(meets(a + side * leg, 7.5)) for side in (-1, 1)) for a in PORTALS]
        self.report.near("15 door portals of wood", sum(frames), len(PORTALS), 0)
        for name, (starts, way, wanted) in HALL_SEEN.items():
            wrong = [start for start in starts if self.met(start, way, 40)[1] != wanted]
            self.report.near(f"15 south end of the front, {name}: places without {wanted} {wrong[:4]}", len(wrong), 0, 0)
        self._name()

    @staticmethod
    def _is_leg(hit):
        return hit[1] == "wood" and abs(math.hypot(*hit[0][:2]) - PORTAL_FRONT) < 0.1

    def _name(self):
        """Where the name begins and ends along the front, how high it stands and how far before the panes."""
        dark = self.corners[self.model.material == self.model.material_named("dark_gap")].reshape(-1, 3)
        name = dark[(np.abs(np.hypot(dark[:, 0], dark[:, 1]) - FRONT_RADIUS) < 0.1) & (dark[:, 2] > 14) & (dark[:, 0] > 0)]
        name = name[name[:, 1] > -10]  # but for the frame of the hall's panes at the south end
        if not len(name):
            return self.report.at_least("15 corners of the name", 0, 1)
        along_ = np.arctan2(name[:, 1], name[:, 0]) * FRONT_RADIUS
        for what, got, wanted in (
            ("begins at", along_.max(), NAME_ALONG[0]),
            ("ends at", along_.min(), NAME_ALONG[1]),
            ("head", name[:, 2].max(), NAME_FOOT + NAME_HIGH),
        ):
            self.report.near(f"15 the name, {what}", got, wanted, 0.05)
        self.report.near("15 the name before the panes", FRONT_RADIUS - np.hypot(name[:, 0], name[:, 1]).min(), NAME_PROUD, 0.01)

    def paints(self):
        """Both glasses as the brief has them, their bars dulled, and the finished colour of some parts."""
        for name in ("dark_glass", "front_glass"):
            shine = self.model.materials[self.model.material_named(name)]["extensions"]["KHR_materials_specular"]
            self.report.near(f"19 {name}, strength of the reflection", shine.get("specularFactor", 1), 0.3, 0.001)
            self.report.near(f"19 {name}, its colour", float(np.mean(shine.get("specularColorFactor", (1, 1, 1)))), GLASS_TINT[0], 0.01)
            self.report.near(f"19 {name}, bars without reflection", int("specularTexture" in shine), 1, 0)
        look = self.look
        for name, (start, way, material, colour) in PAINTS.items():
            hit = self.probe.hit(np.asarray(start, float) - ORIGIN, (*way, 0)[:3])
            found = look.base(hit) if hit and hit[1] == material else np.full(3, 9.0)
            self.report.at_most(f"19 {name}, {material}, off its colour by, of 255", float(measure.farthest(found, textures.rgb(colour))), 3)

    def light(self, start, way):
        """The light at night of the face a ray meets, linear, read through the scale and shift the file gives the picture; and its material."""
        hit = self.probe.hit(np.asarray(start, float) - ORIGIN, way)
        if not hit:
            return np.full(3, -9.0), None
        made = self.model.materials[self.model.material[hit[2]]]
        factor, picture = np.array(made.get("emissiveFactor", (0, 0, 0)), float), made.get("emissiveTexture")
        if picture is None:
            return factor, hit[1]
        moved = picture.get("extensions", {}).get("KHR_texture_transform", {})
        u, v = np.linalg.lstsq(np.column_stack(self.model.corners[hit[2]]), hit[0], rcond=None)[0] @ self.model.uvs[hit[2]]
        u, v = np.array([u, v]) * moved.get("scale", (1, 1)) + moved.get("offset", (0, 0))  # as stored, v runs from the picture's top down
        drawn = self.look.pictures[self.model.json["textures"][picture["index"]]["source"]]
        return factor * drawn[int((1 - v) % 1 * drawn.shape[0]), int(u % 1 * drawn.shape[1])], hit[1]

    def lights(self):
        """What glows at night, what does not, and how much."""
        glows = lambda m: "emissiveTexture" in m or max(m.get("emissiveFactor", (0,))) > 0
        found = sorted(m["name"] for m in self.model.materials if glows(m))
        self.report.near(f"18 materials that glow {found}", int(found == sorted(GLOWING)), 1, 0)
        most = max(self.model.materials[self.model.material_named("panel_lit")]["emissiveFactor"])
        self.report.at_most("18 floodlit pale walls, the strongest channel", most, 0.047)
        for name, (start, way, wanted) in WALLS_AT_NIGHT.items():
            light, _ = self.light(start, normalised(np.array(way, float)))
            self.report.near(f"18 {name}, red", light[0], wanted, 0.002)
        a, way = np.array(BOX[0]), normalised(np.subtract(BOX[1], BOX[0]))
        before = lambda s, h: (*(a + s * way + 3 * np.array([-way[1], way[0]])), h)
        louvres = [self.light(before(s, 19), (way[1], -way[0], 0)) for s in LOUVRES_BOX]
        louvres += [self.light((u, 292, 13.5), (0, -1, 0)) for u in LOUVRES_PIER]
        self.report.at_most("18 louvres, the most light on one", max(float(light.max()) for light, _ in louvres), 0)
        dark = [self.light((u, 212, 7.0), (0, -1, 0)) for u in np.arange(0.4, 51, 2)]
        self.report.near("18 places read on the dark strip's glass", sum(name == "dark_glass" for _, name in dark), len(dark), 0)
        self.report.at_most("18 dark strip at v 208.5, the most light", max(float(light.max()) for light, _ in dark), 0)
        self._runs_of_light()
        self._front_light()
        self._kerb_light()

    def _runs_of_light(self):
        """Every opening of the walls' glass has the light of its table, in whole bays: none is part lit."""
        wrong, tally = [], defaultdict(int)
        for band in BANDS:
            for number, (start, end) in enumerate(glazing(band, set())):
                page = band.page(number)
                wanted = PAGES[page].get(glass_strip(band.row), np.zeros(3))
                places = np.linspace(start + 0.2, end - 0.2, 3 * math.ceil((end - start) / BAR_EVERY) + 2)
                read = np.array([self._glass_light(band, s) for s in places])
                bays = [read[i : i + 5].max(0) for i in range(len(read) - 4)] or [read.max(0)]
                tally[page] += 1
                if max(np.abs(bay - wanted).max() for bay in bays) > 0.12 * max(wanted.max(), 0.01):
                    wrong.append((band.line[0], round((start + end) / 2, 1)))
        self.report.note("18 openings by their light: none, warm, usual, few", [tally[page] for page in range(len(PAGES))])
        self.report.near(f"18 openings of glass whose light is not their own {wrong[:4]}", len(wrong), 0, 0)

    def _glass_light(self, band, s):
        """The light in the middle of a band's glass, from whichever side it is seen."""
        a, way = np.array(band.line[0], float), normalised(np.subtract(band.line[1], band.line[0]))
        for out in (np.array([-way[1], way[0]]), np.array([way[1], -way[0]])):
            start = (*(a + s * way + 0.3 * out), sum(band.row) / 2)
            if self.met(start, (*-out, 0), 0.4 + band.sunk)[1] == "dark_glass":
                return self.light(start, (*-out, 0))[0]
        return np.full(3, -9.0)

    def _front_light(self):
        """The kerb front from the shop glass up to the panes' heads, its canopy and the roofs' skylights."""
        angles = [a for a in np.linspace(-1.9, 88, 40) if not 42 < a < 48 and not 13 < a < 20]
        for name, h, radius, (low, high) in FRONT_LIGHTS:
            read = [self.light((*polar(radius, a), h), (*polar(1, a), 0))[0][0] for a in angles]
            self.report.at_least(f"18 {name}, red, the middle one of {len(read)}", float(np.median(read)), low)
            self.report.at_most(f"18 {name}, red, the brightest", max(read), high)
        self.report.near("18 canopy from above, red", self.light((*polar(152.5, 70.3), 9.85), DOWN)[0][0], CANOPY_LIGHT, 0.005)
        self.report.at_most("18 skylights", max(float(self.light((u, v, 40), DOWN)[0].max()) for u, v, *_ in SKYLIGHTS), 0)

    def _kerb_light(self):
        """The pavement before the front, the open bays beside its doors with their counters, and the hall's panes at its south end."""
        middle = lambda angle: angle - math.degrees((PORTAL_WIDE + BAYS_WIDE) / 2 / FRONT_RADIUS)
        out = lambda angle, h: self.light((*polar(153, angle), h), (*polar(1, angle), 0))
        bays = [middle(angle) + aside for angle in PORTALS for aside in (-0.6, 0, 0.6)]
        for name, read, (low, high) in (
            ("pavement", [self.light((*polar(151, a), 7), DOWN) for a in np.linspace(-1, 88, 30)], SOFT_LIGHT),
            ("counters in the open bays", [out(a, 6.2) for a in bays], SOFT_LIGHT),
            ("open bays", [out(a, 7.9) for a in bays], BAY_LIGHT),
            ("panes of the hall", [self.light((u, -30, 8.5), (0, 1, 0)) for u in np.arange(156.2, 176.5, HALL_BAY)], HALL_LIGHT),
        ):
            red = [float(light[0]) for light, _ in read]
            self.report.at_least(f"18 {name}, red, the darkest of {len(red)}", min(red), low)
            self.report.at_most(f"18 {name}, red, the brightest", max(red), high)
        edge = [self.light((*polar(140, a), 5.2), (*polar(1, a), 0)) for a in np.linspace(-1, 70, 12)]
        self.report.at_most("18 the pavement's edge", max(float(light.max()) for light, _ in edge), 0)

    def walkways(self):
        """Each fixed walkway stands at its height out to its end, its hall at its own, and it hangs together with the building."""
        for name, ways in WALKWAYS.items():
            sound = 0
            for way in ways:
                line = [np.array(p) for p in way.path]
                last = math.dist(line[-1], line[-2])
                end, facing = line[-1], (line[-1] - line[-2]) / last
                point, _, t = self.met((*(end - 0.3 * facing), 14), DOWN)
                beyond = self.met((*(end + 0.3 * facing), 14), DOWN)[0][2]
                piece = next((i for i, p in enumerate(self.parts) if t is not None and t in p["triangles"]), None)
                top = way.tops[-1] + (way.tops[-2] - way.tops[-1]) * 0.3 / last
                hall = line[0] + 2 * normalised(line[1] - line[0])
                tall = not way.hall or abs(self.down(*hall, 14) - way.hall[2]) < 0.01
                sound += abs(point[2] - top) < 0.02 and beyond < 5 and tall and piece in self.held and piece != self.largest
            self.report.near(f"17 fixed walkways, {name}", int(sound), len(ways), 0)


def measure_manifest(report, path, out):
    """Installs the model into a copy of the airport's folder, then every other entry again, and compares the folders."""
    here, draft = REPO / "scenery" / AIRPORT, out / "draft" / AIRPORT
    shutil.copytree(here, draft, dirs_exist_ok=True)
    manifest.install(draft, AIRPORT, path, ENTRY)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("20 entries of other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("20 entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    files = [p for p in here.iterdir() if p.name not in ("manifest.json", MODEL)]
    changed = [p.name for p in files if p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"20 other files whose bytes changed {changed}", len(changed), 0, 0)
    kept = after["version"] == before["version"] == "1.1.1" and all(after[key] == before[key] for key in ("removes", "cameraPosition"))
    report.near(f"20 version {after['version']}, removes and the camera's place kept", int(kept), 1, 0)
    for entry in others:
        manifest.install(draft, AIRPORT, draft / entry["modelFile"], entry)
    report.near("20 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)


LEVELS_LEFT = (  # material and heights in the model
    ("roof_white", 17.44, 17.49),  # the rim's own inner edge where it runs into the box's corner
    ("dark_gap", -0.30, 0.70),  # the floors of the open storeys, under their columns
    ("wood", 5.15, 5.25),
    ("wood", 8.40, 8.95),  # a portal's feet in the slab; its lintel under the canopy, let into the soffit
    ("canopy_glass", 5.20, 5.28),
    ("dark_gap", 4.30, 4.38),  # the kerb slab under the portals' feet and at the shop's wall
    ("panel_grey", 8.78, 8.90),  # the soffit over the shop glass, beside the canopy's arms
    ("panel_grey", 4.78, 4.86),
    ("panel_grey", 8.80, 9.45),  # undersides of long walkways round the heads of their columns
    ("panel_grey", 4.20, 4.30),  # the soffit in the nook, 0.3 m wide, where the low roof in the south-west meets the main wall
)


def measure_terminal(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 60_000, side=1024, allowed=("KHR_materials_specular", "KHR_texture_transform"))
    for check in (gates.paint, gates.extent, gates.heights, gates.arc, gates.joint, gates.dashes, gates.families, gates.storeys, gates.louvres,
                  gates.undercrofts, gates.walkways, gates.front, gates.paints, gates.lights):  # fmt: skip
        check()
    measure_manifest(report, path, out.parent)
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills (brief, "Stills")
def bearing(b):
    return views.turn_of(b, AXIS)


AFTERNOON, EARLY, FROM_AIRFIELD = (bearing(215), 32), (bearing(190), 35), (bearing(140), 35)
LENS = {"exposure": -0.7}
FILM, AERIAL, DEPARTURE = (1920, 1080), (3648, 2432), (4304, 2870)


def solved(camera, size, crop, light, times=2):
    """A still from a solved photo, drawn so many times as large. camera is its eye, its yaw, pitch and roll, and its focal length; crop is
    in pixels of the photo."""
    eye, turn, focal = camera
    size, crop = tuple(times * s for s in size), tuple(times * c for c in crop)
    return {**views.photo(place(*eye), *turn, focal * times, size, crop), "light": light, **LENS}


def near(eye, target, view=60, light=AFTERNOON, size=(1600, 900)):
    return {"eye": place(*eye), "target": place(*target), "view": view, "size": size, "light": light, **LENS}


def cab(b, down=-8.0, view=60):
    return {"eye": place(*CAB, 63.4), "yaw": bearing(b), "pitch": down, "view": view, "size": (1920, 1080), "light": AFTERNOON, **LENS}


def plan(u, v, wide=230):
    return {"eye": place(u, v, 400), "yaw": 90, "pitch": -90, "flat": wide, "size": (1600, 1600), "light": (bearing(150), 60), **LENS}


VIEWS = {
    "01_cab_200": cab(200), "01_cab_240": cab(240),
    "02_pier": solved(((652.00, 672.62, 1.96), (-116.13, -4.58, 0.32), 1701), FILM, (560, 300, 1700, 420), FROM_AIRFIELD),
    "03_box": solved(((432.63, 680.20, 3.98), (-118.23, -5.22, -1.97), 1705), FILM, (500, 280, 1500, 410), FROM_AIRFIELD),
    "04_area_c": solved(((353.30, 667.61, 3.54), (-117.67, -4.73, -1.26), 1673), FILM, (600, 280, 1700, 420), FROM_AIRFIELD),
    "05_aerial_north": solved(((-6945.17, -4617.34, 3384.87), (33.68, -22.08, -0.61), 21071), AERIAL, (1350, 650, 2250, 1250), EARLY),
    "07_aerial_east": solved(((-7966.13, 2592.44, 2825.09), (-17.13, -20.43, -0.69), 14883), AERIAL, (1250, 450, 1950, 950), EARLY),
    "08_tower_side": solved(((-712.90, 37.16, 67.29), (3.36, -6.46, -1.77), 3442), DEPARTURE, (700, 1190, 2000, 1450), EARLY),
    "08b_sawteeth": solved(((-260.27, 429.95, 5.73), (-81.38, 2.72, 0.09), 1298), FILM, (0, 480, 460, 660), FROM_AIRFIELD, 4),
    "06_front": solved(((88.37, 53.12, 19.75), (1.38, -7.83, 1.31), 5591), (4032, 3024), (0, 800, 4032, 2300), (bearing(20), 40), 1),
    "06b_kerb": near((147, -10, 7.6), (95, 115, 13), light=(bearing(20), 40)), "06c_under": near((92, 60, 3), (150, 40, 6), light=(bearing(20), 40)),
    "10_link": near((262, 0, 12), (214, -20, 10), light=(bearing(280), 30)), "10_north": near((-60, 95, 18), (-10, 155, 11), light=(bearing(20), 40)),
    "09_plan_north": plan(40, 150), "09_plan_front": plan(180, 60), "09_plan_pier": plan(400, 250, 330),
    "11_joint_south": near((-30, 105, 20), (-48, 170, 12)), "11_joint_north": near((-95, 240, 16), (-49, 195, 12)),
    "13_far": {**near((400, 3200, 30), (250, 200, 10), 15, size=(1920, 1080)), "silhouette": True},
    "14_west": near((420, 60, 60), (300, 230, 8)), "14_air": near((430, 480, 70), (330, 260, 10), light=FROM_AIRFIELD),
    "14_side": near((340, 160, 8), (340, 250, 9)), "14_side_end": near((500, 190, 12), (490, 245, 8)),
    "15_feet": near((420, 330, 4), (380, 295, 5), 70, FROM_AIRFIELD), "15_corner": near((250, 345, 12), (205, 285, 8), light=FROM_AIRFIELD),
    "15_strip": near((95, 260, 10), (120, 205, 9), 75, FROM_AIRFIELD), "15_raised": near((-85, 235, 14), (-49, 215, 10), light=EARLY),
    "15_south_west": near((250, 150, 14), (204, 170, 8), 75), "15_garden": near((340, 190, 45), (345, 250, 6), 70),
    "15_jut": near((250, 95, 14), (210, 100, 9), 75),
    "20_area_c": near((-110, 400, 45), (-30, 300, 8), light=FROM_AIRFIELD), "20_corner": near((290, -90, 50), (205, 10, 10)),
    "20_walks": near((585, 170, 40), (520, 245, 6)),
}  # fmt: skip


def load_tower():
    """The tower's model at its place beside this one."""
    before = set(bpy.data.objects)
    views.load(REPO / "scenery" / AIRPORT / TOWER["file"])
    zero, turn = tower_place()
    move = Matrix.Translation(place(*zero, TOWER["ground"])) @ Matrix.Rotation(math.atan2(turn[0][1], turn[0][0]), 4, "Z")
    for item in set(bpy.data.objects) - before:
        if item.parent is None:
            item.matrix_world = move @ item.matrix_world


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    load_tower()
    views.ground()
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, AFTERNOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", type=Path, nargs="?", const=REPO / "scenery" / AIRPORT, help="the airport folder the GLB and its entry go into")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", default="", help="build it wrong on purpose, to see gates fail: names from BREAKS, with commas")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    wanted.broken = set(filter(None, wanted.broken.split(",")))
    if not wanted.broken <= set(BREAKS):
        parser.error(f"--break knows {', '.join(BREAKS)}")
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / MODEL
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
        glb.slim(path, tuple(name for name in MATERIALS if name not in PICTURED))
        if "shine" not in wanted.broken:
            dull_bars(path)
        place_light(path)
    report = measure_terminal(path, out / "terminal_1_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(wanted.install, AIRPORT, path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
