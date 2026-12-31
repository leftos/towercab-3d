"""KOAK Terminal 1: a curved ticketing hall under 27 concrete vaults, a square main block, a wing and a long concourse.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/koak/terminal_1.py -- --out .tmp/scenery/koak

    --out DIR      where the GLB, terminal_1_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --break a,b    build it wrong on purpose, to see checks fail (BREAKS lists what each name does)

How it is put together: the hall's roof is one closed sheet over all 27 vaults, with a hard edge in every valley. Under it stand
thin walls whose tops follow the sheet from inside. The baggage yard behind the hall, the blocks that join it to the main block
and the end vault are closed shapes of their own, and each hall part has its own function, since the hall is to be demolished one
day. The kerb's canopy lies on rafters, purlins and posts before the hall. The main block is one closed shape: wall, curved
underside, fascia and roof share one list of slits. Wing and bays are blocks, trays (blocks with a raised rim) and upstands; dark
openings and glass that lie flush are cells in their walls. The concourse is one shape over three straights, and its window bands
are bars with a section like a V laid on its side, fixed to the walls. Every shape that meets another ends 3 cm inside it, and
stands on a foot of its own below the ground. The GLB is then read back from disk and measured.

Paint comes last: `lay` gives every face its place in an image, by the name of its shape and its paint. One sheet holds the glass of
every part with its bars, the sloping panels and the fascia's line; two tiles hold concrete and wall panels with their joints; the
canopy's ribs are a relief. All of them are drawn here.

Axes: metres, Z up, the middle of the main block at the apron's level is the origin. +X (u) points to compass bearing 36.8, toward
the kerb, and +Y (v) to 306.8, toward the tower. The hall has polar places about its own centre: R from it, and T, the compass
bearing from it.

Sources in the comments: "brief" is docs/modelling/briefs/koak-terminal-1.md. L is lidar, M measured on solved photos, F read off
photos, S settled in the brief without a source, I inferred, "chosen" a choice made here.
"""

import argparse
import json
import math
import sys
from dataclasses import dataclass
from itertools import cycle, pairwise, product
from pathlib import Path
from typing import NamedTuple

import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, carry, chain, close, ground_shade, inset, inside, normalised, pillar, to_object, upright

# ---------------------------------------------------------------- where it stands
AXIS = 36.8  # bearing of +X (brief, L)
SKIRT = -5.0  # brief
SUNK = 0.03  # how far a shape goes on into the one it meets (brief)
LAP, APART = 0.01, 0.025  # how far two faces of one wall overlap, and how far apart faces lie that would else share a plane (chosen)
DIP_AT, DIP = (1.6, 5.0), (0.25, -0.15)  # m from a roof's north edge; over and under its height at the edge and at the first (chosen)
RIM_FALL = 0.2  # slope of a tray's rim, steeper than any view on it from the cab or from 300 m and 40 m up (chosen)
UP, DOWN = (0, 0, 1), (0, 0, -1)

# ---------------------------------------------------------------- ticketing hall (L)
CENTRE = np.array([228.33, -61.85])
FAN, VAULT, VAULTS, ACROSS = 216.55, 2.175, 27, 12  # bearing of the first valley, width in degrees, count; steps across one (brief)
ROOF_R = (142.2, 144, 146, 148, 150, 152, 154, 156, 158, 160, 162, 164, 166, 168, 170, 172, 174, 176, 177.5, 179.3, 180.0)
CROWN = (7.95, 7.78, 7.52, 7.24, 6.96, 6.71, 6.43, 6.15, 5.88, 5.60, 5.33, 5.25, 5.29, 5.44, 5.59, 5.76, 5.92, 6.05, 6.16, 6.30, 6.35)
VALLEY = (6.55, 6.35, 5.91, 5.55, 5.39, 5.32, 5.17, 5.00, 4.90, 4.85, 4.82, 4.80, 4.77, 4.74, 4.74, 4.76, 4.77, 4.85, 5.14, 5.58, 5.75)
SHEET = 0.15  # F
UNDER_ROWS = (0, 1, 2, 3, 5, 7, 9, 11, 13, 15, 17, 18, 19, 20)  # the underside follows fewer rows, but every one of the back's bend (chosen)
CEILING_R, CEILING_UNDER = (155.0, 176.5), 0.40  # where nobody sees the underside, and how far it hangs under the valleys there (chosen)
FRONT_R, BACK_R, BACK_SPLIT = 152.0, 179.4, 4.2  # glass wall (I), back wall; at what height that is cut (chosen)
WALL, END_WALL, IN_SHEET = 0.62, 0.30, 0.02  # thickness (chosen: no level underside lies within 0.6 m behind a wall); into the sheet (brief)
END_IN = 0.15  # how far the end walls stand inside the sheet's edge (chosen)
BEAM_DEEP, BEAM_OUT, BEAM_IN, BEAM_UNDER = 0.50, 0.03, END_IN + SUNK, 0.05  # edge beam at both ends (M); chosen: out, in, its top under the valley

# ---------------------------------------------------------------- behind the hall (L unless said)
STRIP_OUT, STRIP_END = 189.6, 275.38
STRIP_TOP = ((182.0, 5.02), (189.6, 5.17))
STRIP_EDGE, STRIP_TONE = 186.8, 0.94  # from there out a pale metal edge (N, L); the tone of the roof inside it (brief)
STRIP_BAND, YARD_HEAD, YARD_DEEP, YARD_FLOOR = 0.35, 4.65, 6.0, 0.30  # M, S, S, S
YARD_RISE, YARD_END = 0.12, 0.65  # soffit and floor over the depth; the closed ends' thickness (chosen)
DOME_R, DOMES, DOME_HALF, DOME_SIDES = 180.9, range(11, 27), (0.80, 0.75), 12  # half length along the arc and out (L)
FIRST_DOMES = (0.81, 0.67, 0.83)  # the size the break "domes" builds, as parts of the length, width and height
DOME_RINGS = ((1.0, -0.06, 0.0), (1.0, 0.08, 0.3), (0.86, 0.31, 1.2), (0.62, 0.42, 8.0))  # part of the size, height (L), how far the normal leans up
NORTH_WEST = ((139.2, 90.6), (142.3, 92.2), (130.2, 112.0), (127.1, 110.4))
NORTH_WEST_TOPS, NORTH_WEST_STEP = (4.45, 4.10), 9.9  # the roof drops in one step so far from the hall's end of it
SHELF, SHELF_TOP, SHELF_TO = (159.97, 276.4), 4.21, 8.0  # R from, T to; how far along the block it ends
AWNING_R, AWNING_OUT = (148.2, 160.0), 2.5  # beside the hall's end, before the shelf; how far out from the end's line (L)
AWNING_TOP, AWNING_BLUE = (5.05, 0.30), 3.75  # height at that line and its fall a metre (L); from what height up it is blue (M, photograph 5)
LEAN_WIDE, LEAN_FROM, LEAN_TO, LEAN_RIDGE, LEAN_EAVE = 3.43, 7.97, 25.3, (4.55, 3.65), 0.46  # beside the block, to the strip; ridge at both ends

# ---------------------------------------------------------------- kerb front
CANOPY = ((139.3, 6.83), (141.8, 6.30), (144.8, 5.60))  # R, height (L, M)
CANOPY_T, CANOPY_THICK, DECK_END = (216.5, 275.4), 0.10, 143.50  # the plate ends at the last purlin (M, photograph 5)
RAFTER, RAFTER_TIP = (0.20, 0.35), 0.10  # width and height under the plate, height at the road (M)
SMALL_RAFTER = (0.12, 0.25)  # one between two valleys (M, photograph 5)
RAFTER_FROM, EDGE_BAR = 139.40, (0.10, 0.14)  # the bar along the road's edge hides the rafters' ends (M, photograph 1)
PURLINS, PURLIN = (140.2, 141.8, 143.4), (0.12, 0.20)  # F
POST_R, POST, COLUMN_R, COLUMN = 144.8, 0.40, 147.8, (0.6, 0.7)  # M; the column's size along the arc and out. Posts stand at both ends only (M)
HEAD, HEAD_DEEP = ((0.28, 3.85), (0.45, 4.10), (0.62, 4.60), (0.62, 4.97)), 0.38  # brackets of a column: half length along the arc, height (M)
BEAM_R, BEAM, BEAM_WIDE = 148.0, (4.6, 5.0), 0.20  # F; behind the brace (M, photograph 5)
BRACE_R, BRACE_WIDE, BRACE_ARM, BRACE_BOW, BRACE_MIDDLE = 147.7, (0.32, 0.27), 0.30, 0.665, 4.15  # arcs' widths, height, rise to the columns (M)
KERB_FLOOR = ((139.6, 0.15), (152.05, 0.25))  # R, height: shaded pavement, from the canopy's edge into the glass wall (brief)
KERB_FOOT, AWNING_FOOT = SKIRT + 0.6, SKIRT + 0.7  # over every foot in FEET and the masts' (chosen)
BRACE_JOIN = 0.035  # half the way between the arcs in the middle, where they are one piece 0.37 m deep (M, photograph 5)

# ---------------------------------------------------------------- end vault and joining blocks (L)
VAULT_U, VAULT_MIDDLE, VAULT_SHEET, VAULT_IN = (52.2, 81.6), -82.4, 0.25, 0.60
VAULT_HALF = (
    (-94.8, 7.10), (-92, 7.30), (-91, 7.46), (-90, 7.68), (-89, 7.98), (-88, 8.34), (-87, 8.65), (-86, 8.90), (-85, 9.08), (-84, 9.21), (-82.5, 9.27),
)  # fmt: skip
VAULT_EDGE = -69.8  # where the other half ends
VAULT_PROFILE = (*VAULT_HALF, *((VAULT_EDGE if v == -94.8 else 2 * VAULT_MIDDLE - v, h) for v, h in VAULT_HALF[::-1]))
LINK_U, LINK_TOP = (52.0, 81.4), 4.55  # low roof between hall and end vault
SQUARE_WEST, SQUARE_EAST, SQUARE_TOPS = ((36.0, 8.0), (44.0, 27.4)), ((55.0, -2.6), (63.0, 19.6)), (6.45, 7.05)
BRIDGE_NORTH = ((32.5, -0.35), (46.0, -1.45), (58.0, -3.65))
BRIDGE_SOUTH = ((32.5, -10.40), (46.0, -11.72), (56.5, -14.00))
BRIDGE_ROOF, BRIDGE_FALL, BRIDGE_RIM, BRIDGE_GLASS = 8.60, 0.024, 8.93, (6.2, 7.6)  # at the north side; its fall to the south; rim; S
BRIDGE_DUCT, BRIDGE_DUCT_TOP, BRIDGE_DUCT_END = (0.85, 2.35), 9.39, 57.0  # in from the north side
BRIDGE_PIPE, BRIDGE_PIPE_WIDE, BRIDGE_PIPE_TOP = ((52.85, -12.85), (54.75, -5.30)), 0.95, 9.25
BRIDGE_BOX, BRIDGE_BOX_TOP = ((41.5, -8.45), (49.4, -9.60), (49.8, -6.95), (41.9, -5.80)), 10.15  # corners from the lidar (chosen)
LOW_ROOF, LOW_ROOF_TOP = ((38.6, -20.0), (52.2, -22.5), (54.0, -15.0), (40.0, -12.0)), 4.31
SOUTH_BLOCK, SOUTH_BLOCK_TOP = ((17.0, 29.5), (-38.4, -32.7 + SUNK)), 4.43

# ---------------------------------------------------------------- main block (L)
MAIN = ((-35.9, -36.1), (35.9, -36.1), (35.9, 35.4), (-35.9, 35.4))
EAVE_TONE = 0.70  # brief
WALL_IN, EDGE_TOP, ROOF_FROM, ROOF_FALL, RIM = 3.4, 12.00, 11.86, 0.05, 0.6  # M, L, L, S, L
UNDER_EDGE, UNDER_DROP, UNDER_BEND = 11.50, 0.10, 2.06  # it falls by 0.10 d^2.06: 11.40, 11.10, 10.70 and 10.25 at 1.0, 2.0, 2.8 and 3.4 m in (M)
UNDER_AT = (0.08, 0.9, 1.4, 1.9, 2.3, 2.7, 3.05, 3.4)  # rows of the underside, from the lip over the slits' depth to the wall (chosen)
SLIT_U, SLIT_V = (-25.7, -15.5, -5.1, 5.3, 15.7, 26.1), (-26.4, -16.0, -5.8, 4.7, 15.0, 25.5)
SLITS = (SLIT_U, SLIT_V, SLIT_U, tuple(v for v in SLIT_V if v not in (-16.0, -5.8)))  # south-east, north-east, north-west, south-west side
SLIT_WIDE, SLIT_DEEP = 0.8, 0.9
LIP_TOP, LIP_IN = 11.60, UNDER_AT[0]  # the fascia's lower lip stands back (M, photograph 4)
MAIN_GLASS = 7.30  # from here up to the underside (M)
MAIN_WALL_U = 35.9 - WALL_IN
PLANT = (  # u, v, top
    ((14.9, 27.0), (7.8, 14.7), 16.0), ((6.5, 14.9 + SUNK), (9.8, 13.2), 14.8), ((10.7, 13.0), (-6.6, 3.6 + SUNK), 14.5),
    ((7.0, 10.7 + LAP), (-6.6, -4.7), 14.8),
)  # fmt: skip
LONG_DUCT = ((-16.3, 13.2), (-13.0, 9.8), 6.5 + LAP, 0.6 - SUNK), 3.0, 14.2  # outer and inner corner, both ends; the corner's radius; top
SOUTH_DUCT = ((5.8, 30.6), (3.6, 5.8)), 1.2, 16.0  # u, v; the outer corner's radius (L); top
EAST_DUCT = ((28.3, 5.8 - SUNK), (30.6, 5.8 - SUNK), (30.6, 12.2), (27.0 - SUNK, 12.2), (27.0 - SUNK, 10.4), (28.3, 10.4)), 15.75
PIPES = (35.0, (-1.0, 0.6), 13.2)
RAISED_L = ((-45.2, -19.8), (-35.5, -19.8), (-35.5, 2.9), (-38.3, 2.9), (-38.3, -13.0), (-45.2, -13.0)), 12.62
L_SLOTS, L_SLOT_HIGH = ((-44.8, -43.7), (-43.1, -40.8)), (11.70, 12.05)  # M

# ---------------------------------------------------------------- north-west wing (L)
WIDE_ROOF = ((-30.4, 7.15), (-14.0, 7.70), (1.6, 7.25), (18.2, 7.05))  # u, height; the last from the lidar (chosen)
NARROW_ROOF = ((88.0, 7.28), (116.0, 6.72))  # v, height
WING_U, WING_V, NARROW_U, NARROW_V = (-30.4, 18.2), (32.0, 87.0), (-20.3, 18.2), 117.3
UPPER, UPPER_TOP, UPPER_RIM, UPPER_RIM_WIDE = ((1.6, 18.2), (42.6, 86.0)), 9.70, 11.03, 0.45  # the rim from the lidar: the brief has 9.95
UPSTAND, UPSTAND_TOP, UPSTAND_WEST = 0.3, 8.52, 105.0
UPSTAND_KNEE = (0.85, 6.5)  # its inner side leans to this thickness at this height, so the roof begins 0.6 m behind the outer face (look guide)
KERB_TOP, KERB_KNEE = 7.70, (1.30, 6.5)  # the raised edge along the west side (L), likewise
WING_PLANT = (((5.7, 9.6), (48.7, 59.1), 12.60), ((5.7, 9.2), (69.7, 80.0), 11.62))
WING_EDGE = 0.15  # pale rim in the wall's face (brief)
WING_END_GLASS, WING_WEST_GLASS = ((-20.0, 7.0), (2.6, 5.2)), ((40.0, 84.0), (2.6, 5.0))  # u or v, heights (M; S)
WING_OPENINGS = (((68, 102), (-99, 3.2)), ((38, 41), (-99, 3.0)), ((55, 60), (1.5, 3.5)))  # v, heights on the long side (F)

# ---------------------------------------------------------------- concourse (L)
RIDGE_LINE = ((-58.0, -5.5), (-104.2, -5.5), (-153.5, 23.1), (-261.7, 23.1))
RIDGE_ROOF = ((0, 9.42), (2, 9.20), (4, 8.95), (6, 8.75), (8, 8.53), (10, 8.36), (12, 8.30))
RIM_TOP, RIM_WIDE, RIM_HIGH, GABLE_TOP = 8.66, 0.30, 0.30, 10.04  # the raised edge; at both ends it climbs straight to the ridge (L)
ROOF_IN = 0.64  # so far behind the outer face the roof begins, the edge's inner side leaning (look guide)
EAVE_TOP, SOUTH_WALL, NORTH_WALL = 8.28, (13.7, 13.5, 13.3), (13.7, 13.5, 13.4)  # the walls' distance from the ridge on each straight
NECK_V, NECK_RIDGE = (-19.5, 3.2), ((-58.0 - SUNK, 8.80), (-51.0, 9.45), (-45.0, 10.05), (-40.5, 10.45), (-MAIN_WALL_U + SUNK, 10.45))
NECK_FALL = ((6.0, 0.55), 0.70)  # at 6 m, at the edges
FLOOR_LINE, LOWER_TONE = 4.60, 0.93  # brief
ROOF_KERB, ROOF_KERB_WIDE = 0.95, 0.45  # so far beyond the outer bend a raised edge crosses the roof (L)
ROOF_KERB_FOOT = (8.0, 9.2)  # at the eaves and at the ridge, inside the roof (chosen)
OPEN_HIGH, PIER_STEP, PIER = 3.2, 6.1, 0.8  # dark ground floor and its piers (F)
OPEN_FLOORS = ((0, 1, (-68, -100)), (0, -1, (-100, -68)), (1, -1, (-138.3, -132.6)), (2, 1, (-168, -213)))  # straight, side, u (S)
BAND_SECTION = ((0.0, 7.10), (1.25, 6.22), (1.25, 6.12), (0.0, 4.60))  # out from the wall, height (L, M)
BAND_IN = 0.05  # brief
BANDS = {  # straight, side (1 left of the ridge line, which is south, -1 right), and u of both ends of each band
    "outer north": (2, -1, ((-261.7, -247.8), (-226.5, -218.5), (-214.6, -205.5), (-201.0, -188.2), (-180.6, -155.5))),
    "outer south": (2, 1, ((-261.7, -246.5), (-213.8, -194.0), (-187.8, -167.0))),
    "slanted north": (1, -1, ((-138.3, -132.6), (-111.9, -106.9))),
    "slanted south": (1, 1, ((-153.1, -112.4),)),
    "first north": (0, -1, ((-98.3, -71.3),)),
    "first south": (0, 1, ((-98.3, -71.3),)),
}
END_BAND = (18.4, 33.5)  # v
BAYS = (  # u, v, roof, rim, the side that lies in the wall (0 south-east, then anticlockwise)
    ((-247.7, -227.6), (36.5 - SUNK, 39.75), 8.00, 8.40, 0), ((-241.4, -214.0), (6.4, 9.8 + SUNK), 8.00, 8.35, 2),
    ((-265.1, -261.7 + SUNK), (25.0, 31.7), 3.47, 3.93, 1),
)  # fmt: skip
BAY_FALL = 0.14  # slope of the bays' roofs toward the wall, steeper than the cab looks down on them (chosen)
SMALL_BAY, SMALL_BAY_TOP = ((-188.0, -180.8), (36.5 - SUNK, 39.1)), 7.43
END_BAY, END_BAY_TOP = ((-265.0, -261.7 + SUNK), (10.7, 18.2)), 7.48
END_PANES, END_PANES_HIGH = ((13.6, 15.7), (15.9, 18.0)), (4.6, 6.2)
LOW_WINDOW = (25.8, 30.8), (1.1, 2.7)  # M
SLANTED_BAY, SLANTED_BAY_TOP, SLANTED_BAY_RIM = ((-130.0, 28.5), (-112.0, 18.3)), 7.95, 8.20
RIDGE_PLANT = (  # outlines, anticlockwise, and top
    (((-239.1, 19.2), (-236.2, 19.2), (-236.2, 27.8), (-239.1, 27.8)), 11.15),
    (((-165.2, 18.5), (-162.6, 18.5), (-162.6, 28.2), (-165.2, 28.2)), 10.92),
    (((-147.2, 15.8), (-143.4, 22.3), (-145.6, 23.6), (-149.4, 17.1)), 10.43),
    (((-62.7, -8.6), (-60.2, -8.6), (-60.2, -0.8), (-62.7, -0.8)), 10.46),
)
CORRIDOR_HIGH, CORRIDOR_POST, CORRIDOR_STEP = 2.7, 0.30, 8.0  # S
CORRIDORS = (  # u, v, roof at both ends along u
    ((-58.0 - SUNK, -37.0), (5.2, 7.6), (6.40, 5.20)), ((-107.0, -99.3), (-21.6, -19.2 + SUNK), (6.57, 6.57)),
    ((-236.5, -218.5), (4.0, 6.4 + SUNK), (6.62, 6.62)),
)  # fmt: skip
WING_CORRIDOR_ROOF = ((37, 5.77), (85, 5.77), (93, 5.40), (105, 5.86), (120, 6.63), (120.5, 6.656))  # v, height
WING_CORRIDOR = (
    (-31.7, 37), (-30.4 + SUNK, 37), (-30.4 + SUNK, 85), (-30.4 + SUNK, 87.0 - SUNK), (-20.8, 87.0 - SUNK), (-20.8, 93), (-20.8, 105), (-20.8, 120.5),
    (-22.9, 120.5), (-22.9, 105), (-22.9, 93), (-22.9, 88.3), (-31.7, 88.3), (-31.7, 85),
)  # fmt: skip
WING_CORRIDOR_POSTS = (*((-31.1, v) for v in range(41, 86, 8)), (-26.0, 87.7), *((-21.85, v) for v in range(93, 120, 8)))
MASTS = (
    (-261.2, 10.2), (-261.1, 36.2), (-221.0, 10.2), (-221.0, 36.2), (-174.0, 10.2), (-174.0, 36.2), (-150.2, 5.9), (-142.9, 31.8), (-107.6, -18.7),
    (-100.5, 7.3), (-64.6, -18.7), (-64.5, 7.4),
)  # fmt: skip
MAST_THICK, MAST_TOP, MAST_FROM, CROSSBAR, MAST_TONE = (0.30, 0.20), 21.9, 8.66, (2.1, 0.35), 0.45  # brief

# ---------------------------------------------------------------- glass: bars and light (brief)
BAND_PANE, HALL_PANES, VAULT_PANES, WING_PANE = 1.52, 4, 12, 1.5  # M; to a vault, 1.44 m; across the end vault, 1.98 m; F
MAIN_PANES, MAIN_BAYS = 38, (0, 4, 10, 16, 22, 28, 34, 38)  # 1.71 m each; the bays end under the slits
MAIN_DARK = (2, 4, 3, 1)  # the bay on each side that is dark at night: 24 of 152 panes (S)
DARK_BANDS = {"outer north": (1, 2), "outer south": (1,)}  # bands dark at night: 15 percent of their length (S)
HALL_SPLIT, HALL_HEAD = 3.3, 7.2  # the rails lie below this height; where the glass's tone ends

# Level faces hidden within 0.6 m behind an outer face that stay: material, and between which heights.
LEVELS_LEFT = (
    ("roof_white", ROOF_FROM - ROOF_FALL - 0.01, ROOF_FROM + 0.01),  # the main roof under the plant on it, which runs on outside in the same paint
    ("plant", PIPES[2] - 0.01, PIPES[2] + 0.01),  # the pipe run where the duct's leg crosses it, likewise
    ("roof_white", EAVE_TOP - 0.01, RIDGE_ROOF[0][1] + 0.01),  # the concourse's roof under the plant on it, likewise
    ("roof_white", UPPER_TOP - 0.01, UPPER_TOP + 0.01),  # the wing's upper block under its two plant boxes, likewise
    ("roof_white", 8.33, BRIDGE_ROOF + 0.01),  # the bridge under the duct, pipe and box on it, likewise
    ("roof_white", 8.2, 9.86),  # the neck's roof under the raised L, likewise
    ("steel_pale", LIP_TOP - 0.01, EDGE_TOP + 0.01),  # the main roof's rim and lip under the raised L, likewise
    ("steel_pale", 2.4, 3.9),  # the corridors' undersides over their posts, in the same paint
    ("steel_pale", 5.5, 6.6),  # purlins in the rafters, likewise
    ("plant", BRIDGE_PIPE_TOP - 0.01, BRIDGE_PIPE_TOP + 0.01),  # the pipe's end in the duct, likewise
    ("shell", 3.8, 9.1),  # sheet, end beams, end vault, beam, brackets and brace where a wall, a column or an arc of the same paint meets them
    ("roof_white", SHELF_TOP - 0.01, SHELF_TOP + 0.01),  # it ends 3 cm inside the end wall: the check's ray leaves into the hollow hall
    ("roof_white", LINK_TOP - 0.01, LINK_TOP + 0.01),  # likewise
    ("roof_white", 6.90, 7.10),  # the wing's narrow part beside the upper block, which is hollow for more than the 40 m the check looks
    ("steel_pale", CANOPY[-1][1] - 0.06, CANOPY[-1][1] - 0.04),  # the round posts' tops inside the canopy's plate, in the same paint
    ("dark_gap", KERB_FLOOR[0][1] - 0.01, KERB_FLOOR[1][1] + 0.01),  # the floor under the canopy runs on through columns and posts (brief)
)

# ---------------------------------------------------------------- paints (brief): colour, roughness, reflection
PAINTS = {
    "shell": ("#C4C3BD", 0.90, 1), "roof_white": ("#E4E5E3", 0.90, 1), "awning_blue": ("#6F86A6", 0.85, 1), "wall_cream": ("#CFCCC0", 0.88, 1),
    "wing_panel": ("#A1ADB1", 0.50, 1), "glass_dark": ("#14191C", 0.12, 2), "glass_unlit": ("#14191C", 0.12, 2), "shade_panel": ("#55595A", 0.60, 1),
    "steel_pale": ("#D0CDC6", 0.85, 1), "canopy_under": ("#A39C94", 0.80, 1), "plant": ("#B9BDBF", 0.85, 1), "dark_gap": ("#3A3C3E", 0.90, 1),
}  # fmt: skip
GLASS_HEAD = "#2A3338"
PLAIN = ("plant", "dark_gap", "awning_blue")  # no image, so no texture coordinates in the file
VALLEY_TONE, VALLEY_WIDE, VAULT_TONES = 0.90, 0.2, 0.025  # brief: part of a vault's width; half the spread between vaults, 1.5 L* in all
ROW_TONES = ((148, 0.98), (150, 0.94), (174, 0.94), (176, 1.0))  # R, tone of the vaults' upper skin: both ends paler than the middle (N)
PALE_VAULTS, PALE_TONE = (0, 3, 4), 0.84  # three vaults in the white of the roofs, and their tone (N)
END_VAULT_TONE = 1.0  # brief
NEUTRAL, COOL = (1.0, 0.84, 0.64), (0.82, 0.88, 1.0)  # look guide, section 7
CANOPY_LIGHT = (0.550, 0.462, 0.352)  # F


class Strip(NamedTuple):
    """One row of the sheet: panes side by side, from its foot up."""

    pixels: int
    pane: float  # metres from bar to bar
    bar: float
    high: float  # metres from foot to head
    rails: tuple = ()  # heights of level bars
    span: tuple = (0.0, 1.0)  # the part of the glass's height it shows
    light: float = 0.0
    tone: tuple = NEUTRAL


SIDE, PANES, GUTTER = 1024, 8, 5  # pixels, panes to the sheet's width, pixels between two strips
STRIPS = {  # from the sheet's foot up
    "shade": Strip(120, BAND_PANE, 0.08, 1.53),
    "concourse": Strip(176, BAND_PANE, 0.08, 1.97, light=0.45),
    "main": Strip(188, 1.71, 0.08, 2.95, rails=(9.75 - MAIN_GLASS,), light=0.40),
    "hall": Strip(211, 1.44, 0.07, HALL_SPLIT, rails=(1.0, 3.2), span=(0.0, HALL_SPLIT / HALL_HEAD), light=0.60),
    "hall top": Strip(36, 1.44, 0.07, HALL_HEAD - HALL_SPLIT, span=(HALL_SPLIT / HALL_HEAD, 1.0), light=0.60),
    "vault": Strip(36, 1.98, 0.08, 9.0, light=0.50),
    "wing": Strip(36, WING_PANE, 0.08, 2.6, light=0.35, tone=COOL),
    "low": Strip(104, 1.67, 0.06, 1.6, rails=(0.8,), light=0.45),
}  # fmt: skip
FASCIA_HIGH, FASCIA_LINE, FASCIA_TONE = EDGE_TOP - LIP_TOP, 0.12, 0.75  # the line's depth under the top (M); its tone (chosen)
FASCIA_ROW, FASCIA_PIXELS = SIDE - 56, 40  # in the pale steel over the last strip
STEEL_SPOT = (0.5, 1 - 6 / SIDE)
CONCRETE, CONCRETE_WIDE = 512, 8.0  # pixels, metres
WALL_STEP, WING_STEP = 5.6, 3.0  # M, F: from joint to joint. The tile is two steps wide
FLOOR_JOINT, FLOOR_TILE, WING_JOINT, WING_TILE, PLAIN_TILE = 4.60, 8.0, 5.4, 6.0, 14.0  # height of the one level joint; metres to a tile's height
JOINT, LEVEL_JOINT, JOINT_PIXELS, WALL_SPOT = 0.90, 0.92, 3.6, (0.25, 0.5)  # look guide: 0.04 m on the concourse; the middle of a panel
RIBS, RIBS_WIDE, RIB_SLOPE = 16, 2.4, 0.25  # M, photograph 5: one rib is 0.15 m wide
SHELL_WALL, BACK_TONE = 0.93, 0.85  # tone of the walls in the shell's paint, and of the one that shows in the half-moons (brief)
BREAKS = {  # what --break does, and the gate it is to fail
    "fan": "shifts the vaults by half a vault: gates 4 and 5",
    "yard": "closes the yard under the strip: gate 6",
    "dome": "leaves one dome out: gate 6",
    "vault": "lets the end vault's second half fall away 0.3 m lower: gate 7",
    "joints": "builds the joining blocks 0.3 m too high: gate 7",
    "north": "ends the strip at T 275.2, leaves the slot under the eave open and builds the north-west roofs 0.3 m too high: gates 6 and 7",
    "slit": "leaves one slit out: gate 8",
    "plant": "builds the plant on the main roof 0.3 m too high: gate 9",
    "wing": "moves the glass of the wing's end 25 m to the east: gate 10",
    "ridge": "builds the concourse's roof 0.2 m too low: gate 11",
    "upside": "turns one window band's V upside down: gate 12",
    "band": "leaves one window band out: gate 13",
    "bay": "builds the bays 0.3 m too high: gate 14",
    "mast": "leaves one mast out: gate 15",
    "masts": "leaves all masts out: gates 3 and 15",
    "domes": "builds the domes in their first size, 1.3 by 1.0 by 0.35 m: gate 6",
    "awning": "builds the awning 0.3 m too high: gate 7",
    "floor": "builds the floor under the kerb canopy 0.3 m too high: gate 7",
    "paints": "puts the paints of the first look back, roof_grey among them: gates 1 and 17",
    "float": "lifts the domes 0.2 m off the strip: the check for floating pieces",
    "inward": "turns one dome inside out: gate 2",
    "glow": "lets the pale steel glow: gate 16",
    "accent": "paints a red spot on the sheet: gate 17",
}


# ================================================================ places
FEET = cycle([SKIRT + 0.025 * i for i in range(17)])  # neighbours stand on feet of their own, so that no two lie in one plane (chosen)


def hall(r, t, z=None):
    """The place at distance r and bearing t from the hall's centre, with a height when z is given."""
    a = math.radians(AXIS - t)
    place = CENTRE + r * np.array([math.cos(a), math.sin(a)])
    return place if z is None else upright(*place, z)


def outward(t):
    """Away from the hall's centre at bearing t."""
    a = math.radians(AXIS - t)
    return np.array([math.cos(a), math.sin(a), 0.0])


def onward(t):
    """The direction in which the bearing grows."""
    a = math.radians(AXIS - t)
    return np.array([math.sin(a), -math.cos(a), 0.0])


def bearing_of(p):
    """T of a place, from 0 to 360."""
    return (AXIS - math.degrees(math.atan2(p[1] - CENTRE[1], p[0] - CENTRE[0]))) % 360


def beside(p, q, along, left=0.0):
    """The point so far along the line from p to q, moved to its left."""
    p, way = np.asarray(p, float), normalised(np.subtract(q, p))
    return p + along * way + left * np.array([-way[1], way[0]])


def at_radius(p, q, r, left=0.0):
    """Where the line from p to q, moved to its left, comes to r from the hall's centre on its way out."""
    start, way = beside(p, q, 0, left), normalised(np.subtract(q, p))
    lean = (start - CENTRE) @ way
    return start + way * (math.sqrt(lean**2 - (start - CENTRE) @ (start - CENTRE) + r * r) - lean)


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def line(points):
    """A function through points, straight between them and level beyond."""
    return lambda x: float(np.interp(x, *zip(*points)))


# ================================================================ shapes
class Cell(NamedTuple):
    """A stretch of a wall in another paint, flush with it: from one end to the other, and between two heights."""

    a: tuple
    b: tuple
    low: float
    high: float
    paint: str
    strip: str = ""  # of glass: the row of the sheet, and how many panes lie side by side
    panes: float = 0

    def spot(self, p):
        """The place on the sheet of a point in it."""
        along, _ = along_line(p[:2], np.asarray(self.a, float), np.asarray(self.b, float))
        return on_sheet(self.strip, along * self.panes, (p[2] - self.low) / (self.high - self.low))

    def holds(self, p, q, z):
        """Whether the middle between p and q, at height z, lies in it."""
        along, off = along_line((p + q) / 2, np.asarray(self.a, float), np.asarray(self.b, float))
        return self.low < z < self.high and abs(off) < 1e-3 and 0 < along < 1


@dataclass(frozen=True)
class Look:
    """How a wall is painted."""

    side: str
    cells: tuple = ()
    edge: float = 0.0  # height of the pale steel along its top
    shade: float = 1.0
    split: tuple = ()  # a height, and the tone under it

    def heights(self, low, high):
        """The heights at which a wall from low to high is cut."""
        inner = {*(GROUND_ROWS if low < 0 else ()), *(z for cell in self.cells for z in (cell.low, cell.high)), *self.split[:1]}
        under = high - self.edge
        return [low, *sorted(z for z in inner if low < z < under - 1e-6), *([under] if self.edge else []), high]

    def paint(self, p, q, z, top):
        if self.edge and z > top - self.edge:
            return "steel_pale"
        return next((cell.paint for cell in self.cells if cell.holds(p, q, z)), self.side)

    def tone(self, z):
        return self.shade * (self.split[1] if self.split and z < self.split[0] else 1.0)


def along_line(p, a, b):
    """How far p lies along the line from a to b, in parts of it, and how far beside it."""
    way = b - a
    length = np.linalg.norm(way)
    return (p - a) @ way / length**2, (way[0] * (p - a)[1] - way[1] * (p - a)[0]) / length


def cut_line(corners, cells):
    """A line through corners seen from above, cut wherever a cell ends on it."""
    points = []
    for a, b in pairwise([np.asarray(p[:2], float) for p in corners]):
        found = [along_line(np.asarray(p, float), a, b) for cell in cells for p in (cell.a, cell.b)]
        spots = {0.0, *(round(along, 9) for along, off in found if abs(off) < 1e-3 and 1e-4 < along < 1 - 1e-4)}
        points += [a + s * (b - a) for s in sorted(spots)]
    return [*points, np.asarray(corners[-1][:2], float)]


def wall(solid, points, low, high, look):
    """An upright wall along a line seen from above, the outside on its right. low and high are functions of x and y."""
    for a, b in pairwise(points):
        left, right = (look.heights(low(*p), high(*p)) for p in (a, b))
        for (l0, r0), (l1, r1) in pairwise(zip(left, right, strict=True)):
            middle = (l0 + r0 + l1 + r1) / 4
            corner = [upright(*a, l0), upright(*b, r0), upright(*b, r1), upright(*a, l1)]
            tone = look.tone(middle)
            solid.face(corner, look.paint(a, b, middle, high(*(a + b) / 2)), None, None, [tone * ground_shade(p[2]) for p in corner])


def block(name, outline, top, side, roof, *, foot=None, loose=(), roof_tone=1.0, **look):
    """A closed block over an outline (anticlockwise from above). top and foot are heights or functions of x and y.

    loose are points inside where the roof bends; roof_tone multiplies the roof's colour; look holds the fields of Look.
    """
    solid, look = Solid(name), Look(side, **look)
    foot = next(FEET) if foot is None else foot
    high, low = (h if callable(h) else (lambda x, y, h=h: h) for h in (top, foot))
    points = cut_line([*outline, outline[0]], look.cells)
    wall(solid, points, low, high, look)
    solid.flat(points[:-1], high, roof, loose=loose, shade=lambda p: roof_tone)
    solid.flat(points[:-1], low, side, up=False)
    glaze(solid, look.cells)
    return solid


def inset_by(outline, depths):
    """An outline (anticlockwise from above) with each side moved in by its own distance."""
    ring = np.asarray(outline, float)
    along = normalised(np.roll(ring, -1, axis=0) - ring)
    inward = np.column_stack([-along[:, 1], along[:, 0]])
    return [p + np.linalg.solve([inward[i - 1], inward[i]], [depths[i - 1], depths[i]]) for i, p in enumerate(ring)]


def fill(solid, loop, paint, facing):
    """Fills an upright outline of any shape."""
    across = np.cross(UP, normalised(facing))
    spots = [(round(float(p @ across), 6), round(float(p[2]), 6)) for p in loop]
    _, _, faces, origin, *_ = delaunay_2d_cdt(spots, [(i - 1 if i else len(loop) - 1, i) for i in range(len(loop))], [], 0, 1e-7)
    for face in faces:
        corner = [loop[origin[i][0]] for i in face]
        if inside(np.mean([spots[origin[i][0]] for i in face], axis=0), spots):
            solid.face(corner, paint, None, None, [ground_shade(p[2]) for p in corner], facing)


def bent_line(a, b, bends):
    """A line seen from above with a point wherever it comes to one of the places along y."""
    parts = sorted({0.0, 1.0, *((y - a[1]) / (b[1] - a[1]) for y in bends if min(a[1], b[1]) + 1e-6 < y < max(a[1], b[1]) - 1e-6)})
    return [a + s * (b - a) for s in parts]


def across_roof(outline, bends):
    """Points in rows across a roof where its slope changes, so that no triangle runs over the bend."""
    left, right = (f(p[0] for p in outline) for f in (min, max))
    return [(x, y) for y in bends for x in np.arange(left + 3, right - 2, 3.0)]


def dipped(edge, x, y, height):
    """A roof's height with a shallow dip along its north edge. Up to there it falls away from the cab, which else sees its
    hidden edge as a pale line through the wall before it."""
    return height + float(np.interp(edge - y, (0, *DIP_AT), (*DIP, 0)))


def tray(name, outline, heights, side, *, backs=(), wide=0.3, bends=(), **look):
    """A block whose roof lies behind a raised rim. heights: the roof's, a number or a function, and the rim's.

    backs are the sides, by number, that lie in another wall and have no rim. The rim's top falls inward, away from the cab, which
    else sees it as dashes. Its inner face leans, so that the roof begins 0.3 m farther in than the rim is wide.
    bends are the places along y where the roof's slope changes.
    """
    solid, look, foot, (roof, rim) = Solid(name), Look(side, **look), next(FEET), heights
    roof = roof if callable(roof) else (lambda x, y, h=roof: h)
    outline, step = [np.asarray(p, float) for p in outline], foot + 0.3  # the underside has no cuts: on a slanting side they leave slivers
    count = len(outline)
    inner, deck = (inset_by(outline, [0 if e in backs else depth for e in range(count)]) for depth in (wide, wide + 0.3))
    floor = []
    for e in range(count):
        f = (e + 1) % count
        piece = cut_line([outline[e], outline[f]], look.cells)
        raised, low = (
            [upright(*p, rim - RIM_FALL * wide) for p in (inner[e], inner[f])],
            [upright(*p, roof(*p)) for p in bent_line(deck[e], deck[f], bends)],
        )
        floor += low[:-1]
        if e in backs:
            sides = [[upright(*p, z) for z in (foot, *look.heights(step, rim))] for p in (outline[e], outline[f])]
            way = normalised(outline[f] - outline[e])
            fill(solid, [*sides[0], raised[0], low[0], low[1], raised[1], *sides[1][::-1]], side, (way[1], -way[0], 0))
            continue
        wall(solid, piece, lambda x, y: step, lambda x, y: rim, look)
        way = piece[-1] - piece[0]
        ends = [upright(*p, foot) for p in (piece[0], piece[-1])]
        solid.strip(ends, [upright(*p, step) for p in piece], side, (way[1], -way[0], 0), shade=lambda p: ground_shade(p[2]))
        solid.strip([upright(*p, rim) for p in piece], raised, "steel_pale", UP)
        solid.strip(raised, low, "roof_white", UP)
    solid.flat(floor, roof, "roof_white", loose=across_roof(deck, bends))
    solid.flat(outline, lambda x, y: foot, side, up=False)
    glaze(solid, look.cells)
    return solid


def upstand(name, path, top, knee, cells=()):
    """An outer wall that rises above the roof behind it, along a path with the inside on its left. Its inner face leans.

    knee: how thick it is at which height; from there down it stays so.
    """
    foot, (deep, high) = next(FEET), knee
    look = Look("wing_panel", tuple(cells))
    rows = look.heights(foot, high)[:-1]
    section = [*((deep, z) for z in (*rows, high)), (UPSTAND, top), (0.0, top), (0.0, top - WING_EDGE), *((0.0, z) for z in rows[::-1])]
    points = cut_line(path, cells)
    lefts = [np.array([-w[1], w[0]]) for w in (normalised(b - a) for a, b in pairwise(points))]
    rings = []
    for k, p in enumerate(points):
        before, after = lefts[max(k - 1, 0)], lefts[min(k, len(lefts) - 1)]
        rings.append([upright(*(p + s * (before + after) / (1 + before @ after)), z) for s, z in section])
    corners = [k for k, p in enumerate(points) if any(math.dist(p, q[:2]) < 1e-6 for q in path)]
    for a, b in pairwise(corners):  # a cut close to a corner ends on the mitre
        way = np.append(normalised(points[b] - points[a]), 0)
        for k, j in product(range(a + 1, b), range(len(section))):
            along = min(max((rings[k][j] - rings[a][j]) @ way, 0), (rings[b][j] - rings[a][j]) @ way)
            rings[k][j] = rings[a][j] + along * way
    outer = len(rows) + 2  # the loop's first point on the outer face

    def paint(k, i):
        if i == outer - 2:
            return "roof_white"
        if i in (outer - 1, outer):
            return "steel_pale"
        if i < outer or i == len(section) - 1:
            return "wing_panel"
        return look.paint(points[k], points[k + 1], (section[i][1] + section[i + 1][1]) / 2, top)

    solid = sweep(name, rings, paint)
    glaze(solid, cells)
    return solid


def curtain(name, panels, roof, inward, look, *, thick=WALL, split=None, shade=1.0):
    """A thin closed wall whose top follows a roof. panels are straight runs of points seen from above, the outside on the right.

    roof(p) is the top's height at a point, and inward(p) leads from the outer face to the inner one.
    look(height) names the material. split is one more height at which the outer face is cut.
    """
    solid, foot = Solid(name), next(FEET)
    rows = [foot, *GROUND_ROWS, *([split] if split else [])]
    tone = lambda p: shade * ground_shade(p[2])
    head = lambda p: upright(*p, roof(p))
    behind = lambda p: p + thick * inward(p)
    for panel in panels:
        a, b = panel[0], panel[-1]
        c, d = behind(a), behind(b)
        out = np.cross(np.append(normalised(b - a), 0), UP)
        for low, high in pairwise(rows):
            corner = [upright(*a, low), upright(*b, low), upright(*b, high), upright(*a, high)]
            solid.face(corner, look((low + high) / 2), None, None, [tone(p) for p in corner], out)
        parts = [math.dist(p, a) / math.dist(b, a) for p in panel]
        front, back = [head(p) for p in panel], [head((1 - f) * c + f * d) for f in parts]
        paint = look(front[0][2])
        solid.strip([upright(*p, rows[-1]) for p in (a, b)], front, paint, out, shade=tone)
        solid.strip([upright(*p, foot) for p in (c, d)], back, paint, -out, shade=tone)
        solid.strip(front, back, paint, UP, shade=tone)
        solid.face([upright(*p, foot) for p in (a, b, d, c)], look(foot), None, None, tone(upright(0, 0, foot)), DOWN)
    for p, other in ((panels[0][0], panels[0][-1]), (panels[-1][-1], panels[-1][0])):
        front = [*(upright(*p, z) for z in rows), head(p)]
        solid.strip(front, [upright(*behind(p), foot), head(behind(p))], look(front[-1][2]), np.append(p - other, 0), shade=tone)
    return solid


def sweep(name, rings, materials, shade=1.0, smooth=None):
    """A closed shape through loops of points, anticlockwise as seen looking back along it.

    materials holds one name for each edge, or is a function of the stretch's and the edge's number; the ends take the last edge's.
    shade is a tone, or a function of the height. smooth(ring, i) gives the outward direction at a loop's point where the faces
    beside it are rounded, else None.
    """
    solid, count = Solid(name), len(rings[0])
    paint = materials if callable(materials) else lambda k, i: materials[i]
    tone = shade if callable(shade) else lambda z: shade
    for k, (one, two) in enumerate(pairwise(rings)):
        for i in range(count):
            j = (i + 1) % count
            corner = [one[i], one[j], two[j], two[i]]
            bent = smooth and [smooth(k, i, j), smooth(k, j, i), smooth(k + 1, j, i), smooth(k + 1, i, j)]
            bent = bent if bent and all(n is not None for n in bent) else None
            light = tone(sum(p[2] for p in corner) / 4)
            solid.face(corner, paint(k, i), None, bent, [light * ground_shade(p[2]) for p in corner])
    close(solid, rings[0][::-1], paint(0, count - 1), (0.5, 0.5))
    close(solid, rings[-1], paint(len(rings) - 2, count - 1), (0.5, 0.5))
    return solid


# ================================================================ the hall's roof
class Sheet:
    """The roof over all vaults as heights: rows along R, and steps across one vault, which all are alike."""

    def __init__(self):
        r, crown, valley = (np.array(x, float) for x in (ROOF_R, CROWN, VALLEY))
        w = np.linspace(0, 1, ACROSS + 1)
        arch = np.sin(np.pi * w)
        self.r, self.w = r, w
        self.top = valley[:, None] + (crown - valley)[:, None] * arch
        self.out = np.gradient(valley, r)[:, None] + np.gradient(crown - valley, r)[:, None] * arch  # slope along R
        self.on = (crown - valley)[:, None] * np.pi * np.cos(np.pi * w) / (r[:, None] * math.radians(VAULT))  # slope along the arc
        # The same thickness at right angles to the sheet everywhere, so more of it upright where it is steep.
        self.under = self.top - SHEET * np.sqrt(1 + self.out**2 + self.on**2)
        # Inside the closed hall it hangs level and lower. So close under the crests its bent face drew dark specks through them.
        unseen = (r >= CEILING_R[0]) & (r <= CEILING_R[1])
        self.under[unseen] = valley[unseen, None] - CEILING_UNDER

    def underside(self, r, t):
        """Height of the lower face at distance r and bearing t."""
        rows = list(UNDER_ROWS)
        across = ((t - FAN) / VAULT) % 1.0
        return float(np.interp(r, self.r[rows], [np.interp(across, self.w, self.under[k]) for k in rows]))


SHEET_OF_HALL = Sheet()


def build_shell(shift):
    """One closed sheet: 27 sine arches with a sharp valley between two, smooth along each and across it."""
    s, solid = SHEET_OF_HALL, Solid("shell")
    bearing = lambda k, i: FAN + shift + VAULT * (k + s.w[i])

    vault_tones = np.random.default_rng(578).uniform(1 - VAULT_TONES, 1 + VAULT_TONES, VAULTS)
    soft = [VALLEY_TONE + (1 - VALLEY_TONE) * min(min(w, 1 - w) / VALLEY_WIDE, 1) for w in s.w]

    rows = np.interp(s.r, *zip(*ROW_TONES))

    def tone(k, i, row, upper):
        light = vault_tones[k] * soft[i] * (rows[row] if upper else 1.0) * (PALE_TONE if upper and k in PALE_VAULTS else 1.0)
        return min(light, 1.0)

    def corner(k, i, row, height):
        return hall(s.r[row], bearing(k, i), height[row, i])

    def spot(k, i, row):
        return s.r[row] / CONCRETE_WIDE, math.radians(bearing(k, i)) * 160 / CONCRETE_WIDE

    def normal(k, i, row):
        t = bearing(k, i)
        return normalised(np.array(UP) - s.out[row, i] * outward(t) - s.on[row, i] * onward(t))

    for k, i in product(range(VAULTS), range(ACROSS)):
        for used, height, side in ((range(len(s.r)), s.top, 1), (UNDER_ROWS, s.under, -1)):
            paint = "roof_white" if side == 1 and k in PALE_VAULTS else "shell"
            for a, b in pairwise(used):
                spots = [(i, a), (i, b), (i + 1, b), (i + 1, a)]
                places, bent, tones = zip(*((spot(k, *p), side * normal(k, *p), tone(k, *p, side == 1)) for p in spots))
                solid.face([corner(k, *p, height) for p in spots], paint, places, bent, tones, (0, 0, side))
    close_shell(solid, corner, bearing)
    return solid


def close_shell(solid, corner, bearing):
    """The sheet's four edges, as thick as it is."""
    s, last = SHEET_OF_HALL, len(ROOF_R) - 1
    for k, i, (row, side) in product(range(VAULTS), range(ACROSS), ((0, -1), (last, 1))):
        edge = [corner(k, i, row, s.top), corner(k, i + 1, row, s.top), corner(k, i + 1, row, s.under), corner(k, i, row, s.under)]
        solid.face(edge, "shell", facing=side * outward(bearing(k, i)))
    for k, i, side in ((0, 0, -1), (VAULTS - 1, ACROSS, 1)):
        lines = [corner(k, i, row, s.top) for row in range(last + 1)], [corner(k, i, row, s.under) for row in UNDER_ROWS]
        solid.strip(*lines, "shell", side * onward(bearing(k, i)))


END_LINES = ((FAN, 1), (FAN + VAULT * VAULTS, -1))  # the two outer valleys, and the way that leads inside from each


def in_from_end(r, end, depth):
    """The bearing at r that lies so many metres inside an end of the sheet."""
    t, inside = END_LINES[end]
    return t + inside * math.degrees(depth / r)


def under_sheet(p):
    """Height just inside the sheet over a place."""
    r, t = np.linalg.norm(p - CENTRE), bearing_of(p)
    return SHEET_OF_HALL.underside(r, t) + IN_SHEET


def arc_panels(r, inside):
    """Runs along the arc r, one for each vault, from so many metres inside one end of the sheet to the other."""
    first, last = (in_from_end(r, end, inside) for end in (0, 1))
    ends = [(max(FAN + VAULT * k, first), min(FAN + VAULT * (k + 1), last)) for k in range(VAULTS)]
    return [list(np.linspace(hall(r, t0), hall(r, t1), ACROSS + 1)) for t0, t1 in ends]


def build_hall_walls():
    """The glass wall under the kerb side, the shaded wall in the half-moons at the back, and the two end walls."""
    away = lambda p: outward(bearing_of(p))[:2]
    front, back = (arc_panels(r, END_IN + END_WALL - SUNK) for r in (FRONT_R, BACK_R))
    walls = [
        curtain("glass wall", front, under_sheet, away, lambda z: "glass_dark", split=HALL_SPLIT),
        curtain(
            "back wall", [run[::-1] for run in back[::-1]], under_sheet, lambda p: -away(p), lambda z: "shell", split=BACK_SPLIT, shade=BACK_TONE,
        ),
    ]  # fmt: skip
    rows = [FRONT_R - SUNK, *(ROOF_R[k] for k in UNDER_ROWS if FRONT_R < ROOF_R[k] < BACK_R), BACK_R + SUNK]
    for end, (valley, inward) in enumerate(END_LINES):
        way = inward * onward(valley)[:2]
        run = [hall(FRONT_R, valley) + END_IN * way + (r - FRONT_R) * outward(valley)[:2] for r in (rows if end else rows[::-1])]
        higher = lambda p: under_sheet(p) + APART  # than the walls it meets, whose tops would lie in the same surface
        walls.append(curtain("end wall", [run], higher, lambda p, way=way: way, lambda z: "shell", thick=END_WALL, shade=SHELL_WALL))
    return walls


def build_end_beams():
    """The deep edge of the sheet along both outer valleys."""
    beams = []
    for end in (0, 1):
        rings = []
        for r, valley in zip(ROOF_R, VALLEY):
            r = min(max(r, ROOF_R[0] + SUNK), ROOF_R[-1] - SUNK)
            spots = ((-BEAM_OUT, BEAM_DEEP), (BEAM_IN, BEAM_DEEP), (BEAM_IN, BEAM_UNDER), (-BEAM_OUT, BEAM_UNDER))
            plate = float(np.interp(r, *zip(*CANOPY), right=-99.0)) - CANOPY_THICK / 2  # over the canopy the beam ends inside its plate
            rings.append([hall(r, in_from_end(r, end, d), max(valley - under, plate)) for d, under in spots])
        beams.append(chain("end beam", rings, "shell"))
    return beams


# ================================================================ behind the hall
def strip_top(r):
    """Height of the strip's roof. It goes on at the same slope to the back wall."""
    (r0, z0), (r1, z1) = STRIP_TOP
    return z0 + (r - r0) * (z1 - z0) / (r1 - r0)


class Yard:
    """The flat strip behind the hall and the open yard under it: one shape with a deep dark recess and closed ends."""

    def __init__(self, closed, end):
        self.solid, self.foot, self.near = Solid("yard"), next(FEET), BACK_R - SUNK
        corner, along = SQUARE_EAST[1], SQUARE_WEST[1]  # the square block's north side, which the strip runs into
        self.columns = [lambda r, d=d: at_radius(corner, along, r, d) for d in (SUNK, SUNK - YARD_END)]
        bearings = (*np.linspace(243.9, end - math.degrees(YARD_END / STRIP_OUT), 30), end)
        self.columns += [lambda r, t=t: hall(r, t) for t in bearings]
        self.last = len(self.columns) - 1
        top = strip_top(STRIP_OUT)
        self.levels = [top, top - STRIP_BAND, YARD_HEAD, YARD_FLOOR, 0.15, 0.0, self.foot]
        self.deep = STRIP_OUT - YARD_DEEP
        self.recess = [(STRIP_OUT, YARD_HEAD), (self.deep, YARD_HEAD + YARD_RISE), (self.deep, YARD_FLOOR + YARD_RISE), (STRIP_OUT, YARD_FLOOR)]
        for c in range(self.last):
            hollow = 0 < c < self.last - 1 and not closed
            self.front(c, hollow)
            self.hull(c)
            if hollow:
                self.hollow(c)
        self.ends(closed)

    def at(self, c, r, z):
        return upright(*self.columns[c](r), z)

    def away(self, c):
        return normalised(np.append(self.columns[c](STRIP_OUT) - CENTRE, 0))

    def quad(self, c, one, two, paint, facing, shade=1.0, normals=None):
        """A face between two columns, from one place in the section to another."""
        corner = [self.at(c, *one), self.at(c + 1, *one), self.at(c + 1, *two), self.at(c, *two)]
        self.solid.face(corner, paint, None, normals, [shade * ground_shade(p[2]) for p in corner], facing)

    def front(self, c, hollow):
        """The pale band, the dark lip under it, and floor's edge and skirt; between them the opening, or a wall."""
        out = [self.away(k) for k in (c, c + 1, c + 1, c)] if c else None  # the first stretch lies askew
        for high, low in pairwise(self.levels):
            if hollow and high == YARD_HEAD:
                continue
            paint = "steel_pale" if high == self.levels[0] else "dark_gap" if hollow else "shell"
            self.quad(c, (STRIP_OUT, low), (STRIP_OUT, high), paint, self.away(c), SHELL_WALL if paint == "shell" else 1.0, out)

    def hull(self, c):
        """Roof with its pale edge, underside and the side in the hall."""
        head, bend = strip_top(self.near), (STRIP_EDGE, strip_top(STRIP_EDGE))
        self.quad(c, (self.near, head), bend, "shell", UP, STRIP_TONE)
        self.quad(c, bend, (STRIP_OUT, self.levels[0]), "steel_pale", UP)
        self.quad(c, (self.near, self.foot), (STRIP_OUT, self.foot), "shell", DOWN)
        self.quad(c, (self.near, self.foot), (self.near, head), "shell", -self.away(c))

    def hollow(self, c):
        """Soffit, back and floor of the yard."""
        for one, two, facing in zip(self.recess, self.recess[1:], (DOWN, self.away(c), UP)):
            self.quad(c, one, two, "dark_gap", facing)

    def ends(self, closed):
        for c, facing in ((1, onward(243)), (self.last - 1, -onward(STRIP_END))) if not closed else ():
            self.solid.face([self.at(c, r, z) for r, z in self.recess], "dark_gap", facing=facing)
        for c, facing in ((0, -onward(243)), (self.last, onward(STRIP_END))):
            outer = [self.at(c, STRIP_OUT, z) for z in self.levels]
            inner = [self.at(c, r, z) for r, z in ((STRIP_EDGE, strip_top(STRIP_EDGE)), (self.near, strip_top(self.near)), (self.near, self.foot))]
            self.solid.strip(outer, inner, "shell", facing, shade=lambda p: SHELL_WALL * ground_shade(p[2]))


def bridge_north(u):
    """v of the bridge's north side at u."""
    return line(BRIDGE_NORTH)(u)


def build_gap_roof():
    """The strip's roof between hall and square block, on to the bridge. 3 cm under the strip's, where the two overlap."""
    r, (south, north) = BACK_R - SUNK - APART, SQUARE_EAST
    low = bridge_north(BRIDGE_NORTH[-1][0]) - SUNK
    start = bearing_of((CENTRE[0] - math.sqrt(r**2 - (low - CENTRE[1]) ** 2), low))
    arc = [hall(r, t) for t in np.linspace(start, 243.0, 6)]
    end = at_radius(north, SQUARE_WEST[1], r, -0.05)
    foot = south + (np.subtract(south, north)) * (south[1] - bridge_north(54.6) + SUNK) / (north[1] - south[1])
    outline = [*arc, end, beside(north, SQUARE_WEST[1], SUNK, -0.05), beside(foot, north, 0, SUNK)]
    top = lambda x, y: strip_top(math.dist((x, y), CENTRE)) - SUNK
    return block("gap roof", outline, top, "shell", "shell", roof_tone=STRIP_TONE, shade=SHELL_WALL)


def build_domes(wanted, inside_out, lift, size):
    """The low white roof lights on the strip, smooth round their sides up to the flat top. size: parts of length, width, height."""
    made = []
    turns = 2 * np.pi * np.arange(DOME_SIDES) / DOME_SIDES
    for k in wanted:
        t = FAN + VAULT * (k + 0.5)
        middle, solid = hall(DOME_R, t, strip_top(DOME_R) + lift), Solid("dome")
        spread = [math.cos(a) * size[0] * DOME_HALF[0] * onward(t) + math.sin(a) * size[1] * DOME_HALF[1] * outward(t) for a in turns]
        rings = [[middle + part * way + [0, 0, size[2] * z] for way in spread] for part, z, _ in DOME_RINGS]
        bent = [[normalised(normalised(way) + [0, 0, up]) for way in spread] for _, _, up in DOME_RINGS]
        for r in range(len(rings) - 1):
            for i in range(DOME_SIDES):
                spots = [(r, i), (r, i - 1), (r + 1, i - 1), (r + 1, i)]
                solid.face([rings[a][b] for a, b in spots], "roof_white", None, [bent[a][b] for a, b in spots], 1.0, bent[r][i] + bent[r][i - 1])
        solid.face(rings[-1], "roof_white", None, bent[-1], 1.0, UP)
        solid.face(rings[0], "roof_white", facing=DOWN)
        made.append(solid)
    if inside_out:
        made[0].triangles = [tuple(x[::-1] if isinstance(x, list) else x for x in triangle) for triangle in made[0].triangles]
    return made


def build_awning(lift):
    """The blue awning along the hall's north-west end, a leaning roof over a dark opening."""
    t = END_LINES[1][0]
    out, start, (high, fall) = onward(t)[:2], hall(AWNING_R[0], t), AWNING_TOP
    outer = [hall(r, t) + AWNING_OUT * out for r in AWNING_R]
    inner = [hall(r, in_from_end(r, 1, END_IN + SUNK + APART)) for r in AWNING_R]  # not in the plane of the edge beam's inner side
    top = lambda x, y: high + lift - fall * float(np.subtract((x, y), start) @ out)
    dark = tuple(Cell(a, b, -99, AWNING_BLUE + lift, "dark_gap") for a, b in (outer, (inner[0], outer[0])))
    return block("awning", [*outer, *inner[::-1]], top, "awning_blue", "awning_blue", foot=AWNING_FOOT, cells=dark)


def build_north_west(lift, awning_lift):
    """The low block at the hall's north-west end, awning and shelf along the end wall and the gabled lean-to beside the block."""
    near, far = NORTH_WEST[0], NORTH_WEST[3]  # its side toward the yard
    long, wide = math.dist(near, far), math.dist(NORTH_WEST[0], NORTH_WEST[1])
    spot = lambda s, w: beside(near, far, s, w)  # along the block from the hall, and out toward the yard
    part = lambda s0, s1: [spot(s0, 0), spot(s0, -wide), spot(s1, -wide), spot(s1, 0)]
    near_top, far_top = (top + lift for top in NORTH_WEST_TOPS)
    solids = [
        block("north-west block", part(0, NORTH_WEST_STEP), near_top, "shell", "shell", shade=SHELL_WALL),
        block("north-west block", part(NORTH_WEST_STEP - SUNK, long), far_top, "shell", "shell", shade=SHELL_WALL),
    ]
    r, t1 = SHELF
    meets = np.linalg.norm(np.subtract(near, CENTRE))
    inner = [hall(x, in_from_end(x, 1, END_IN + SUNK)) for x in (BACK_R, r)]
    outer = [hall(r, t1), hall(meets + SUNK, t1), spot(SUNK, -SUNK), spot(SHELF_TO, -SUNK)]
    strip = [hall(x, STRIP_END - math.degrees(SUNK / x)) for x in (meets + SHELF_TO, BACK_R)]  # it runs into the strip's end
    solids.append(block("shelf", [*outer, *strip, *inner], SHELF_TOP, "shell", "roof_white", shade=SHELL_WALL))
    solids.append(build_awning(awning_lift))
    ridge = line(((LEAN_FROM, LEAN_RIDGE[0] + lift), (LEAN_TO, LEAN_RIDGE[1] + lift)))
    foot, rings = next(FEET), []
    for s in (LEAN_FROM, LEAN_TO):
        eave, half = ridge(s) - LEAN_EAVE, LEAN_WIDE / 2
        walls = [[(w, z) for z in (foot, 0.0, 1.4, eave)] for w in (-SUNK, LEAN_WIDE)]
        loop = [*walls[0], (half, ridge(s)), *walls[1][::-1]]
        rings.append([upright(*spot(s, w), z) for w, z in loop[::-1]])
    solids.append(sweep("lean-to", rings, ["shell"] * len(rings[0]), SHELL_WALL))
    return solids


# ================================================================ the kerb front
def canopy_height(r):
    """Top of the canopy's plate, going on at the same slope beyond its end."""
    (r0, z0), (r1, z1) = CANOPY[-2:]
    return float(np.interp(r, *zip(*CANOPY))) if r < r1 else z1 + (r - r1) * (z1 - z0) / (r1 - r0)


def build_canopy():
    """The steel plate on rafters and purlins. The rafters run on to the concrete columns, but at both ends to a round post."""
    first, last = CANOPY_T
    valleys = [FAN + VAULT * k for k in range(VAULTS + 1)]
    rings = []
    for t in (first, *valleys[1:-1], last):
        above = [hall(r, t, canopy_height(r)) for r in (DECK_END, CANOPY[1][0], CANOPY[0][0])]
        rings.append([*above, *(p - [0, 0, CANOPY_THICK] for p in above[::-1])])
    solids = [sweep("canopy", rings, ["steel_pale"] * 3 + ["canopy_under"] * 2 + ["steel_pale"])]
    for k, t in enumerate(valleys):
        post = k in (0, VAULTS)
        rows = (RAFTER_FROM, CANOPY[1][0], POST_R + 0.12 if post else COLUMN_R - COLUMN[1] / 2 + SUNK)
        deep = (RAFTER[1] if post else RAFTER_TIP, *[RAFTER[1]] * 2)
        solids.append(under_plate("rafter", [(r, t, onward(t)) for r in rows], RAFTER[0], deep))
        if post:
            solids.append(pillar("post", *hall(POST_R, t), POST / 2, next(FEET), canopy_height(POST_R) - 0.03, "steel_pale", 12))
    for t in (FAN + VAULT * (k + 0.5) for k in range(VAULTS)):
        places = [(r, t, onward(t)) for r in (RAFTER_FROM, CANOPY[1][0], PURLINS[-1])]
        solids.append(under_plate("small rafter", places, SMALL_RAFTER[0], [RAFTER_TIP, *[SMALL_RAFTER[1]] * 2]))
    bars = [(CANOPY[0][0] + EDGE_BAR[0] / 2 + SUNK, *EDGE_BAR), *((r, *PURLIN) for r in PURLINS)]
    return solids + [under_plate("purlin", [(r, t, outward(t)) for t in valleys], wide, [deep] * len(valleys)) for r, wide, deep in bars]


def under_plate(name, places, wide, deep):
    """A steel bar that hangs under the plate with its head in it.

    places: R, T and the level direction across the bar at each; deep is how far it reaches under the plate there.
    """
    rings = []
    for (r, t, across), depth in zip(places, deep, strict=True):
        side, top = np.asarray(across) * wide / 2, canopy_height(r) - CANOPY_THICK / 2
        low = top - CANOPY_THICK / 2 - depth
        rings.append([hall(r, t, z) + s * side for s, z in ((-1, low), (1, low), (1, top), (-1, top))])
    return chain(name, rings, "steel_pale")


def build_kerb_floor(lift):
    """The shaded pavement under the canopy, which covers the white roof that the aerial picture has there."""
    (road, low), (glass, high) = KERB_FLOOR
    section = ((road, KERB_FOOT), (road, low + lift), (glass, high + lift), (glass, KERB_FOOT))
    return chain("kerb floor", [[hall(r, FAN + VAULT * k, z) for r, z in section] for k in range(VAULTS + 1)], "dark_gap")


def build_columns():
    """The concrete columns under the valleys, the beam from one to the next, and the brace of two arcs in the last bay."""
    solids = []
    valley = lambda x, y: SHEET_OF_HALL.underside(math.dist((x, y), CENTRE), FAN) + IN_SHEET
    for k in range(VAULTS + 1):
        t = FAN + VAULT * k
        middle, on, out = hall(COLUMN_R, t), onward(t)[:2] * COLUMN[0] / 2, outward(t)[:2] * COLUMN[1] / 2
        head = [(-s, z) for s, z in HEAD[::-1]] + list(HEAD)
        ends = [upright(*middle) + d * outward(t) for d in (-HEAD_DEEP / 2, HEAD_DEEP / 2)]
        solids.append(chain("column's head", [[p + s * onward(t) + [0, 0, z] for s, z in head] for p in ends], "shell"))
        solids.append(block("column", [middle - on - out, middle - on + out, middle + on + out, middle + on - out][::-1], valley, "shell", "shell"))
    beam = [
        [hall(BEAM_R + d, FAN + VAULT * k, z) for d, z in product((-BEAM_WIDE / 2, BEAM_WIDE / 2), BEAM)] for k in range(VAULTS + 1)
    ]  # fmt: skip
    solids.append(chain("beam", [[r[0], r[2], r[3], r[1]] for r in beam], "shell"))
    a, b = (hall(BRACE_R, FAN + VAULT * k, 0) for k in (VAULTS - 1, VAULTS))
    way, out = normalised(b - a), outward(FAN + VAULT * (VAULTS - 0.5))
    half = np.linalg.norm(b - a) / 2 - COLUMN[0] / 2 + SUNK
    for up, wide in zip((1, -1), BRACE_WIDE):
        rings = []
        for s in np.linspace(-1, 1, 11):
            middle = (a + b) / 2 + s * half * way + [0, 0, BRACE_MIDDLE + up * (BRACE_JOIN + BRACE_BOW * s * s)]
            rings.append([middle + d * out * wide / 2 + [0, 0, z * BRACE_ARM / 2] for d, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        solids.append(chain("brace", rings, "shell"))
    return solids


# ================================================================ end vault and joining blocks
def build_end_vault(profile):
    """One large wave across v on walls that stand back from its edges."""
    v, h = np.array(profile, float).T
    slope = np.gradient(h, v)
    under = h - VAULT_SHEET * np.sqrt(1 + slope**2)
    rings = [[*(upright(u, y, z) for y, z in zip(v, h)), *(upright(u, y, z) for y, z in zip(v[::-1], under[::-1]))] for u in VAULT_U[::-1]]
    count = len(v)
    bend = [*(normalised([0, -s, 1]) for s in slope), *(normalised([0, s, -1]) for s in slope[::-1])]
    smooth = lambda k, i, j: bend[i] if (i < count) == (j < count) else None
    paints = ["roof_white"] * (count - 1) + ["shell"] * (count + 1)
    solids = [sweep("end vault", rings, paints, END_VAULT_TONE, smooth)]
    roof = lambda p: float(np.interp(p[1], v, under)) + IN_SHEET
    (u0, u1), (v0, v1) = (VAULT_U[0] + VAULT_IN, VAULT_U[1] - VAULT_IN), (v[0] + VAULT_IN, v[-1] - VAULT_IN)
    between = [v0, *(y for y in v if v0 < y < v1), v1]
    for u, order, way, paint in ((u1, 1, -1, "glass_dark"), (u0, -1, 1, "wall_cream")):
        run = [np.array([u, y]) for y in between[::order]]
        solids.append(curtain("vault's end", [run], roof, lambda p, way=way: np.array([way, 0.0]), lambda z, paint=paint: paint))
    ends = [u0 + WALL - SUNK, u1 - WALL + SUNK]
    for y, order, way in ((v0 + APART, 1, 1), (v1 - APART, -1, -1)):  # just inside the end walls' ends, else both lie in one plane
        run = [np.array([u, y]) for u in ends[::order]]
        solids.append(curtain("vault's side", [run], lambda p: roof(p) + APART, lambda p, way=way: np.array([0.0, way]), lambda z: "wall_cream"))
    return solids


def build_link():
    """The low roof between hall and end vault."""
    side = lambda u: hall(CENTRE[0] - u, FAN)[1] + SUNK - BEAM_OUT  # just inside the edge beam, which dips into this roof
    south = VAULT_EDGE - VAULT_IN - APART - SUNK
    outline = [(LINK_U[0], south), (LINK_U[1], south), (LINK_U[1], side(LINK_U[1])), (LINK_U[0], side(LINK_U[0]))]
    return block("link", outline, LINK_TOP, "wall_cream", "roof_white")


def build_bridge(lift):
    """The bridge from hall to main block, its roof behind a rim, with the duct along it, the pipe across it and the box."""
    north, south = BRIDGE_NORTH, BRIDGE_SOUTH
    outline = [*south, *north[::-1]]
    glass = [
        Cell(p, q, *BRIDGE_GLASS, "glass_unlit", "wing", round(math.dist(p, q) / WING_PANE)) for side in (south, north) for p, q in pairwise(side)
    ]
    roof = lambda x, y: BRIDGE_ROOF + lift - BRIDGE_FALL * (bridge_north(x) - y)
    solids = [tray("bridge", outline, (roof, BRIDGE_RIM + lift), "wall_cream", backs=(len(outline) - 1,), cells=tuple(glass))]
    near, far = BRIDGE_DUCT
    along = [north[0][0] + 2 * SUNK, *(u for u, _ in north if north[0][0] < u < BRIDGE_DUCT_END), BRIDGE_DUCT_END]
    duct = [*((u, bridge_north(u) - far) for u in along), *((u, bridge_north(u) - near) for u in along[::-1])]
    solids.append(block("bridge's duct", duct, BRIDGE_DUCT_TOP + lift, "plant", "plant"))
    a, b = BRIDGE_PIPE
    half = BRIDGE_PIPE_WIDE / 2
    pipe = [beside(a, b, 0, half), beside(a, b, 0, -half), beside(b, a, 0, half), beside(b, a, 0, -half)]
    solids.append(block("bridge's pipe", pipe, BRIDGE_PIPE_TOP + lift, "plant", "plant"))
    solids.append(block("bridge's box", BRIDGE_BOX, BRIDGE_BOX_TOP + lift, "plant", "plant"))
    return solids


def build_joints(lift, slot):
    """The square block behind the hall, which runs on under the eaves to the main block, and the low roofs beside the bridge."""
    (a, b), (c, d) = SQUARE_WEST, SQUARE_EAST
    way = normalised(np.subtract(d, c))
    across = np.array([way[1], -way[0]])
    near, far = across @ a, across @ c  # the roof rises from the west side to the hall
    slope = line(((near, SQUARE_TOPS[0] + lift), (far, SQUARE_TOPS[1] + lift)))
    east = np.asarray(c) - way * (c[1] - bridge_north(54.6) + SUNK) / way[1]
    start = a[0] - LAP if slot else MAIN_WALL_U - SUNK - LAP
    bend = BRIDGE_NORTH[1][0]
    outline = [*((u, bridge_north(u) - SUNK) for u in (start, bend)), east, d, b, a, (start, a[1])]
    solids = [block("square block", outline, lambda x, y: slope(across @ (x, y)), "wall_cream", "wall_cream")]
    p, q, r, s = LOW_ROOF
    low = [p, at_radius(q, p, BACK_R - SUNK), at_radius(r, s, BACK_R - SUNK), s]  # on under the sheet's edge into the back wall
    solids.append(block("low roof", low, LOW_ROOF_TOP + lift, "wall_cream", "shell"))
    solids.append(block("south block", rectangle(*SOUTH_BLOCK), SOUTH_BLOCK_TOP + lift, "wall_cream", "roof_white"))
    return solids


# ================================================================ main block
def under_eaves(depth):
    """Height of the curved underside so far in from the edge."""
    return UNDER_EDGE - UNDER_DROP * depth**UNDER_BEND


class Eaves:
    """One side of the main block: wall, glass band, curved underside, lip and fascia, cut by its slits."""

    def __init__(self, solid, side, spots):
        self.solid, self.side = solid, side
        self.a, self.b = MAIN[side], MAIN[(side + 1) % 4]
        self.length = math.dist(self.a, self.b)
        away = sorted(abs(spot - self.a[side % 2]) for spot in spots)
        self.cuts = [s + half for s in away for half in (-SLIT_WIDE / 2, SLIT_WIDE / 2)]  # beginning and end of each slit along the side
        self.way = np.append(normalised(np.subtract(self.b, self.a)), 0)
        self.out = np.array([self.way[1], -self.way[0], 0])
        self.fascia()
        self.underside()
        self.slits()
        self.wall()

    def at(self, s, depth, z):
        return upright(*beside(self.a, self.b, s, depth), z)

    def row(self, depth, z, cuts=True):
        """A line along the side at one depth, from mitre to mitre."""
        return [self.at(s, depth, z) for s in (depth, *(self.cuts if cuts else ()), self.length - depth)]

    def outline(self):
        """The edge seen from above, in and out of the slits, without its last corner."""
        ends = [(s, d) for i, s in enumerate(self.cuts) for d in ((0, SLIT_DEEP) if i % 2 == 0 else (SLIT_DEEP, 0))]
        return [self.at(s, d, 0)[:2] for s, d in ((0, 0), *ends)]

    def join(self, upper, lower, paint, facing, look):
        """Faces between two rows, but for the slits when look says so. look: tone, the rows' normals or None, open at the slits."""
        tone, normals, slit = look
        for j in range(len(upper) - 1):
            if slit and j % 2:
                continue
            corner = [lower[j], lower[j + 1], upper[j + 1], upper[j]]
            bent = normals and [normals[1], normals[1], normals[0], normals[0]]
            self.solid.face(corner, paint, None, bent, tone, facing)

    def fascia(self):
        rows = [self.row(0, EDGE_TOP), self.row(0, LIP_TOP), self.row(LIP_IN, LIP_TOP), self.row(LIP_IN, under_eaves(LIP_IN))]
        for (one, two), facing in zip(pairwise(rows), (self.out, DOWN, self.out), strict=True):
            self.join(one, two, "steel_pale", facing, (1.0, None, True))

    def underside(self):
        bend = [normalised(np.array(DOWN) + UNDER_DROP * UNDER_BEND * d ** (UNDER_BEND - 1) * self.out) for d in UNDER_AT]
        for k, (near, far) in enumerate(pairwise(UNDER_AT[:-1])):
            look = (EAVE_TONE, (bend[k], bend[k + 1]), k == 0)
            self.join(self.row(near, under_eaves(near)), self.row(far, under_eaves(far)), "wall_cream", DOWN, look)
        self.lace(self.row(UNDER_AT[-2], under_eaves(UNDER_AT[-2])), self.bays(under_eaves(WALL_IN)), bend[-2:])

    def lace(self, near, far, bend):
        """The underside's last stretch, from the slits' cuts to the ends of the bays."""
        i = j = 0
        while i < len(near) - 1 or j < len(far) - 1:
            on = j == len(far) - 1 or (i < len(near) - 1 and math.dist(near[i + 1], far[j]) <= math.dist(near[i], far[j + 1]))
            corner = [near[i], far[j], near[i + 1] if on else far[j + 1]]
            i, j = (i + 1, j) if on else (i, j + 1)
            self.solid.face(corner, "wall_cream", None, [bend[0], bend[1], bend[0 if on else 1]], EAVE_TONE, DOWN)

    def bays(self, z):
        """The ends of the glass band's bays at one height."""
        long = self.length - 2 * WALL_IN
        return [self.at(WALL_IN + long * pane / MAIN_PANES, WALL_IN, z) for pane in MAIN_BAYS]

    def slits(self):
        lip, deep = under_eaves(LIP_IN), under_eaves(SLIT_DEEP)
        for i, s in enumerate(self.cuts):
            for spots in (
                ((0, EDGE_TOP), (SLIT_DEEP, EDGE_TOP), (LIP_IN, LIP_TOP), (0, LIP_TOP)),
                ((SLIT_DEEP, EDGE_TOP), (SLIT_DEEP, deep), (LIP_IN, lip), (LIP_IN, LIP_TOP)),
            ):
                self.solid.face([self.at(s, *p) for p in spots], "steel_pale", facing=self.way * (1 if i % 2 == 0 else -1))
            if i % 2 == 0:
                back = [self.at(x, SLIT_DEEP, z) for x, z in ((s, deep), (s + SLIT_WIDE, deep), (s + SLIT_WIDE, EDGE_TOP), (s, EDGE_TOP))]
                self.solid.face(back, "steel_pale", facing=self.out)

    def wall(self):
        """The glass band. One bay of it is dark at night."""
        low, high = self.bays(MAIN_GLASS), self.bays(under_eaves(WALL_IN))
        for k, (first, last) in enumerate(pairwise(MAIN_BAYS)):
            spots = [on_sheet("main", pane, part) for pane, part in ((first, 0), (last, 0), (last, 1), (first, 1))]
            paint = "glass_unlit" if k == MAIN_DARK[self.side] else "glass_dark"
            self.solid.face([low[k], low[k + 1], high[k + 1], high[k]], paint, spots, facing=self.out)


def build_main_block(slits):
    """The square roof over deep eaves on walls that stand back. The roof falls to its middle."""
    solid, foot = Solid("main block"), next(FEET)
    sides = [Eaves(solid, side, spots) for side, spots in enumerate(slits)]
    base = [p[:2] for side in sides for p in side.bays(0)[:-1]]
    wall(solid, [*base, base[0]], lambda x, y: foot, lambda x, y: MAIN_GLASS, Look("wall_cream"))
    solid.flat(base, lambda x, y: foot, "wall_cream", up=False)
    (u0, v0), (u1, v1) = MAIN[0], MAIN[2]
    roof = lambda x, y: ROOF_FROM - ROOF_FALL * min(x - u0, u1 - x, y - v0, v1 - y) / ((v1 - v0) / 2)
    edge = [p for side in sides for p in side.outline()]
    rim, deck = inset(edge, RIM), inset(edge, RIM + 0.05)
    rings = [[upright(*p, EDGE_TOP) for p in edge], [upright(*p, EDGE_TOP) for p in rim], [upright(*p, roof(*p)) for p in deck]]
    for one, two in pairwise(rings):
        for i in range(len(edge)):
            solid.face([one[i - 1], one[i], two[i], two[i - 1]], "steel_pale", facing=UP)
    solid.flat(deck, roof, "roof_white", loose=[np.mean(MAIN, axis=0)])
    return solid


def quarter(corner, radius, start):
    """A rounded corner: points on a quarter of a circle, anticlockwise from the bearing start, about a point radius from both sides."""
    turns, half = np.radians(start + np.linspace(0, 90, 6)), math.radians(start + 45)
    middle = np.asarray(corner) - radius * np.sign([math.cos(half), math.sin(half)])
    return [middle + radius * np.array([math.cos(a), math.sin(a)]) for a in turns]


def build_roof_plant(lift):
    solids = [block("plant", rectangle(u, v), top + lift, "plant", "plant") for u, v, top in PLANT]
    ((outer, inner, east, south), radius, top) = LONG_DUCT
    elbow = [(outer[0], south), (inner[0], south), inner, (east, inner[1]), (east, outer[1]), *quarter(outer, radius, 90)]
    solids.append(block("plant", elbow, top + lift, "plant", "plant"))
    (u, v), radius, top = SOUTH_DUCT
    solids.append(block("plant", [(u[0], v[0]), *quarter((u[1], v[0]), radius, 270), (u[1], v[1]), (u[0], v[1])], top + lift, "plant", "plant"))
    outline, top = EAST_DUCT
    solids.append(block("plant", outline, top + lift, "plant", "plant"))
    long, v, top = PIPES
    outline = [(-long, v[0]), (0, v[0]), (long, v[0]), (long, v[1]), (0, v[1]), (-long, v[1])]
    # Under the eaves its foot may not show, and further in no level face may lie hidden.
    solids.append(block("pipes", outline, top, "plant", "plant", foot=lambda x, y: EDGE_TOP - 0.35 - 0.3 * (long - abs(x))))
    return solids


def build_raised_l():
    outline, top = RAISED_L
    v = outline[0][1]
    foot = line(((v, 9.20), (outline[4][1], 3.0), (outline[2][1], 0.5)))  # it slants, for a level one shows as a dark line where it stands proud
    slots = tuple(Cell((u0, v), (u1, v), *L_SLOT_HIGH, "dark_gap") for u0, u1 in L_SLOTS)
    return block("raised L", outline, top, "wall_cream", "roof_white", foot=lambda x, y: foot(y), cells=slots)


# ================================================================ wing
def leaning(knee, top):
    """How thick an upstand is at a height above its knee."""
    return line((knee[::-1], (top, UPSTAND)))


def build_wing(shift):
    """The wide and the narrow part, the upper block, the upstands and the plant. Each owns the stretch of outer wall it rises from."""
    (w, e), (s, n) = WING_U, WING_V
    (u0, _), (v0, v1) = UPPER
    x = NARROW_U[0]
    openings = tuple(Cell((e, a), (e, b), *high, "dark_gap") for (a, b), high in WING_OPENINGS)
    (g0, g1), high = WING_END_GLASS
    end = Cell((g0 + shift, NARROW_V), (g1 + shift, NARROW_V), *high, "glass_dark", "wing", round((g1 - g0) / WING_PANE))
    (g0, g1), high = WING_WEST_GLASS
    west = Cell((w, g0), (w, g1), *high, "glass_unlit", "wing", round((g1 - g0) / WING_PANE))
    wide, fold, start = line(WIDE_ROOF), WIDE_ROOF[1][0], s - SUNK
    kerb = leaning(KERB_KNEE, KERB_TOP)
    t = kerb(wide(w)) - 0.02  # just inside the raised edge's leaning inner face
    outline = [
        (w + t, start), (fold, start), (u0, start), (e, start), (e, v0 + LAP), (u0 + SUNK, v0 + LAP), (u0 + SUNK, n), (fold, n), (x + t, n),
        (x + t, n - t), (w + t, n - t),
    ]  # fmt: skip
    loose = [(fold, y) for y in range(37, 86, 6)] + [(u0, y) for y in (35.0, 39.0)]
    look = {"cells": openings, "edge": WING_EDGE}
    solids = [block("wing", outline, lambda x, y: wide(x), "wing_panel", "roof_white", loose=loose, **look)]
    (a, za), (b, zb) = NARROW_ROOF
    edge = NARROW_V - UPSTAND_KNEE[0]
    narrow = lambda x, y: dipped(edge, x, y, za + (y - a) * (zb - za) / (b - a))
    lean = leaning(UPSTAND_KNEE, UPSTAND_TOP)
    near, mid, far = (lean(narrow(0, y)) - 0.02 for y in (v1, UPSTAND_WEST, NARROW_V))
    dips = [edge - d for d in DIP_AT]
    sides = [(at, y, lean(narrow(0, y)) - 0.02) for at, rows in ((e, dips[::-1]), (x, dips)) for y in rows]
    east, west_side = [(at - t, y) for at, y, t in sides if at == e], [(at + t, y) for at, y, t in sides if at == x]
    k0, k1 = (kerb(narrow(0, y)) - 0.02 for y in (n, UPSTAND_WEST))
    north = [
        (x + k0, n - SUNK), (u0, n - SUNK), (u0, v1 - SUNK), (e - near, v1 - SUNK), *east, (e - far, NARROW_V - far), (x + far, NARROW_V - far),
        *west_side,
        (x + mid, UPSTAND_WEST - 2 * SUNK), (x + k1, UPSTAND_WEST - 2 * SUNK),
    ]  # fmt: skip
    solids.append(block("wing, narrow part", north, narrow, "wing_panel", "roof_white", loose=across_roof(north, dips)))
    edge = v1 - UPPER_RIM_WIDE - 0.3
    upper = lambda x, y, edge=edge: dipped(edge, x, y, UPPER_TOP)
    bends = [edge - d for d in DIP_AT]
    solids.append(tray("wing, upper block", rectangle(*UPPER), (upper, UPPER_RIM), "wing_panel", wide=UPPER_RIM_WIDE, bends=bends, **look))
    path = [(e, v1 - LAP), (e, NARROW_V), (x, NARROW_V), (x, UPSTAND_WEST - LAP)]
    solids.append(upstand("upstand", path, UPSTAND_TOP, UPSTAND_KNEE, [*openings, end]))
    solids.append(upstand("raised edge", [(x, UPSTAND_WEST), (x, n), (w, n), (w, start - SUNK)], KERB_TOP, KERB_KNEE, [west]))
    solids += [block("wing's plant", rectangle(u, v), top, "plant", "plant") for u, v, top in WING_PLANT]
    return solids


# ================================================================ concourse
def cream_tone(z):
    """The concourse's lower storey is a little darker."""
    return LOWER_TONE if z < FLOOR_LINE else 1.0


def concourse_place(k, before, after):
    """The point beside the ridge line's bend k that lies so far to the left of the straight before it and of the one after."""
    line_of = lambda i: (np.array(RIDGE_LINE[i]), np.array(RIDGE_LINE[i + 1]))
    first, last = max(k - 1, 0), min(k, len(RIDGE_LINE) - 2)
    (p, q), (r, s) = line_of(first), line_of(last)
    one, two = beside(p, q, 0, before), beside(r, s, 0, after)
    if first == last:
        return beside(p, q, 0 if k == 0 else math.dist(p, q), before)
    d, e = q - p, s - r
    return one + d * np.linalg.det([two - one, e]) / np.linalg.det([d, e])


def wall_point(straight, side, u):
    """The place at u on a wall of one straight: side 1 is left of the ridge line, which is south, and -1 right."""
    p, q = RIDGE_LINE[straight : straight + 2]
    start = beside(p, q, 0, side * (SOUTH_WALL if side == 1 else NORTH_WALL)[straight])
    way = normalised(np.subtract(q, p))
    return start + way * (u - start[0]) / way[0]


def openings(a, b):
    """Dark openings between pale piers along the foot of a wall, from a to b."""
    long = math.dist(a, b)
    runs = [(s, min(s + PIER_STEP - PIER, long)) for s in np.arange(0, long - 1, PIER_STEP)]
    return [Cell(beside(a, b, s0), beside(a, b, s1), -99, OPEN_HIGH, "dark_gap") for s0, s1 in runs]


class Concourse:
    """The three straights as one shape: a soft gable behind a raised rim, which climbs to the ridge at both ends."""

    # Which bend of the ridge line, how far along the ridge from there, and whether the section is the end's gable.
    STATIONS = ((0, 0, True), (0, RIM_WIDE, True), (0, ROOF_IN, False), (1, 0, False), (2, 0, False))
    STATIONS = (*STATIONS, *((3, -shift, gable) for _, shift, gable in STATIONS[2::-1]))

    def __init__(self, drop):
        self.solid, self.foot, self.drop = Solid("concourse"), next(FEET), drop
        self.cells = [cell for j, side, (u0, u1) in OPEN_FLOORS for cell in openings(wall_point(j, side, u0), wall_point(j, side, u1))]
        self.look = Look("wall_cream", tuple(self.cells), shade=LOWER_TONE)
        rings = [self.upper(k) for k in range(len(self.STATIONS))]
        self.roof(rings)
        for j in range(len(RIDGE_LINE) - 1):
            self.storey(j, rings)
        self.end(0, rings[0])
        self.end(len(rings) - 1, rings[-1])

    def place(self, station, before, after):
        """The point at a station so far left of the straight before it and of the one after."""
        k, shift, _ = self.STATIONS[station]
        last = min(k, len(RIDGE_LINE) - 2)
        return concourse_place(k, before, after) + shift * normalised(np.subtract(RIDGE_LINE[last + 1], RIDGE_LINE[last]))

    def at_wall(self, station, side, depth=0.0):
        """The point so far inside a wall."""
        k = self.STATIONS[station][0]
        walls = SOUTH_WALL if side == 1 else NORTH_WALL
        return self.place(station, *(side * (walls[s] - depth) for s in (max(k - 1, 0), min(k, len(RIDGE_LINE) - 2))))

    def upper(self, station):
        """The section from the storey line on the south wall over the roof to the one on the north wall."""
        gable = self.STATIONS[station][2]
        roof = line((*RIDGE_ROOF, (13.0, EAVE_TOP)))
        half = SOUTH_WALL[1]
        climb = lambda d: RIM_TOP + (GABLE_TOP - RIM_TOP) * (1 - d / half)
        height = lambda d: climb(d) if gable else roof(d) - self.drop
        sides = []
        for side in (1, -1):
            edge = [upright(*self.at_wall(station, side), z) for z in (FLOOR_LINE, RIM_TOP - RIM_HIGH, RIM_TOP)]
            edge.append(upright(*self.at_wall(station, side, RIM_WIDE), climb(half - RIM_WIDE) if gable else RIM_TOP))
            edge.append(upright(*self.at_wall(station, side, ROOF_IN), height(half - ROOF_IN)))
            sides.append(edge + [upright(*self.place(station, side * d, side * d), height(d)) for d, _ in RIDGE_ROOF[:0:-1]])
        return [*sides[0], upright(*self.place(station, 0, 0), height(0)), *sides[1][::-1]]

    def roof(self, rings):
        last = len(rings[0]) - 2
        for k, (one, two) in enumerate(pairwise(rings)):
            gable = self.STATIONS[k][2] and self.STATIONS[k + 1][2]
            for i in range(last + 1):
                near = min(i, last - i)
                paint = "wall_cream" if near == 0 else "steel_pale" if near < 3 or gable else "roof_white"
                self.solid.face([one[i], one[i + 1], two[i + 1], two[i]], paint)

    def storey(self, straight, rings):
        """Walls of the lower storey along one straight, with their dark openings, and the underside."""
        first, last = ((0, 3), (3, 4), (4, 7))[straight]  # stations at its ends
        stations, feet = list(range(first, last + 1)), []
        for side in (1, -1):
            order = stations[::-1] if side == 1 else stations
            points = cut_line([self.at_wall(k, side) for k in order], self.cells)
            wall(self.solid, points, lambda x, y: self.foot, lambda x, y: OPEN_HIGH, self.look)
            p, q = points[0], points[-1]
            out = normalised([(q - p)[1], -(q - p)[0], 0])
            above = [rings[k][0 if side == 1 else -1] for k in order]
            self.solid.strip([upright(*p, OPEN_HIGH) for p in points], above, "wall_cream", out, shade=lambda p: LOWER_TONE)
            feet.append([upright(*p, self.foot) for p in (points[::-1] if side == 1 else points)])
        self.solid.strip(*feet, "wall_cream", DOWN)

    def end(self, station, ring):
        """An end wall under its gable, with the pale steel along the edge."""
        way = normalised(np.subtract(*(RIDGE_LINE[:2] if station == 0 else RIDGE_LINE[:-3:-1])))
        facing = np.append(way, 0)
        top = ring[2:-2]
        under = [p - [0, 0, RIM_HIGH] for p in top]
        for i in range(len(top) - 1):
            self.solid.face([under[i], under[i + 1], top[i + 1], top[i]], "steel_pale", facing=facing)
        rows = self.look.heights(self.foot, OPEN_HIGH)
        loop = [*(upright(*ring[0][:2], z) for z in rows), ring[0], *under, ring[-1], *(upright(*ring[-1][:2], z) for z in rows[::-1])]
        n = len(loop)
        for i in range(n // 2 - 1 + n % 2):
            corner = [loop[i], loop[i + 1], loop[n - 2 - i], loop[n - 1 - i]]
            tone = cream_tone(sum(p[2] for p in corner) / 4)
            self.solid.face(corner, "wall_cream", None, None, [tone * ground_shade(p[2]) for p in corner], facing)


def build_roof_kerb():
    """The raised edge that crosses the roof just beyond the outer bend."""
    p, q = RIDGE_LINE[2:]
    turn = math.tan(math.radians(15))
    (low, high), half = ROOF_KERB_FOOT, SOUTH_WALL[1]
    rings = []
    for d in (half - 0.4, 0, 0.4 - half):
        part = abs(d) / half
        spots = [beside(p, q, ROOF_KERB + d * turn + s * ROOF_KERB_WIDE / 2, d) for s in (-1, 1)]
        foot, top = high + (low - high) * part, GABLE_TOP + (RIM_TOP - GABLE_TOP) * part
        # The foot slants across, so that no level face lies hidden in the roof.
        rings.append([upright(*spots[a], z) for a, z in ((0, foot - 0.15), (1, foot), (1, top), (0, top))])
    return chain("roof kerb", rings, "roof_white")


def build_neck():
    """The part that climbs to the main block and runs on under its eaves."""
    foot, rings = next(FEET), []
    ridge = RIDGE_LINE[0][1]
    (step, fall), edge = NECK_FALL
    for u, top in NECK_RIDGE:
        section = [(NECK_V[0], top - edge), (ridge - step, top - fall), (ridge, top), (ridge + step, top - fall), (NECK_V[1], top - edge)][::-1]
        sides = [[upright(u, v, z) for z in (foot, *GROUND_ROWS, FLOOR_LINE, top - edge - RIM_HIGH)] for v in NECK_V]
        rings.append([*sides[1], *(upright(u, v, z) for v, z in section), *sides[0][::-1]])
    rows = ["wall_cream"] * (len(GROUND_ROWS) + 2)
    return sweep("neck", rings, [*rows, "steel_pale", *["roof_white"] * 4, "steel_pale", *rows, "wall_cream"], cream_tone)


def build_window_band(p, q, lit, upside_down=False):
    """A band of leaning glass under a sloping dark panel, on the wall to the left of the way from p to q. The bars count from its first end."""
    rows = [(d, BAND_SECTION[0][1] + BAND_SECTION[-1][1] - z) for d, z in BAND_SECTION[::-1]] if upside_down else BAND_SECTION
    (_, top), (out, edge), (_, bar), (_, foot) = rows
    loop = [(-BAND_IN, top + (top - edge) * BAND_IN / out), (-BAND_IN, foot - (bar - foot) * BAND_IN / out), (out, bar), (out, edge)]
    glass = "glass_dark" if lit else "glass_unlit"
    upper, lower = (glass, "shade_panel") if upside_down else ("shade_panel", glass)
    rows = (("shade", 1), ("concourse", 0), ("concourse", 1), ("shade", 0))  # of the loop's points
    turn = round(p[0] + p[1]) % PANES  # neighbours begin with different panes
    way = normalised(np.subtract(q, p))
    spot = lambda left, m, at: on_sheet(rows[m][0], turn + (at[:2] - p) @ way / BAND_PANE, rows[m][1])
    return carry("window band", [p, q], [loop, loop], ["wall_cream", lower, "steel_pale", upper], spots={}, uv=spot)


def band_ends():
    """Both ends of every window band on its wall, the outside to the left of the way from one to the other, by side."""
    found = {}
    outer = RIDGE_LINE[-1][0]
    for name, (straight, side, stretches) in BANDS.items():
        found[name] = []
        for ends in stretches:
            p, q = (wall_point(straight, side, u) for u in ends)
            found[name].append((p, q) if side == -1 else (q, p))
    found["end"] = [tuple(np.array([outer, v]) for v in END_BAND)]
    return found


def build_window_bands(upside_down, left_out):
    solids = []
    for name, stretches in band_ends().items():
        for n, (p, q) in enumerate(stretches):
            if left_out and name == "outer south" and n == 0:
                continue
            clear = RIDGE_LINE[-1][0] + APART if name.startswith("outer") else -1e9  # a band's end may not lie in the plane of the end wall
            p, q = (np.array([max(x[0], clear), x[1]]) for x in (p, q))
            solids.append(build_window_band(p, q, n not in DARK_BANDS.get(name, ()), upside_down and name == "first north"))
    return solids


def build_bays(lift):
    """The bays, the blocks at the outer end and the plant across the ridge."""
    solids = []
    for n, (u, v, roof, rim, back) in enumerate(BAYS):
        cells = [Cell((u[0], LOW_WINDOW[0][0]), (u[0], LOW_WINDOW[0][1]), *LOW_WINDOW[1], "glass_dark", "low", 3)] if n == 2 else []
        fall = {0: BAY_FALL, 2: -BAY_FALL}.get(back, 0.0)  # toward the wall
        deck = lambda x, y, roof=roof, fall=fall, middle=sum(v) / 2: roof + lift + fall * (y - middle)
        solids.append(tray("bay", rectangle(u, v), (deck, rim + lift), "wall_cream", backs=(back,), cells=tuple(cells)))
    solids.append(block("bay", rectangle(*SMALL_BAY), SMALL_BAY_TOP + lift, "wall_cream", "roof_white"))
    u = END_BAY[0][0]
    panes = tuple(Cell((u, v0), (u, v1), *END_PANES_HIGH, "glass_dark", "concourse", 1) for v0, v1 in END_PANES)
    solids.append(block("bay", rectangle(*END_BAY), END_BAY_TOP + lift, "wall_cream", "roof_white", cells=panes))
    a, b = SLANTED_BAY
    (p, q) = RIDGE_LINE[1:3]
    way = normalised(np.subtract(q, p))
    out = np.array([way[1], -way[0]])
    back = [np.asarray(c) - out * (out @ np.subtract(c, p) - NORTH_WALL[1] + SUNK) for c in (a, b)]
    middle = np.mean([a, b, *back], axis=0)
    heights = (lambda x, y: SLANTED_BAY_TOP + lift + BAY_FALL * float(out @ ((x, y) - middle)), SLANTED_BAY_RIM + lift)
    dark = tuple(openings(b, a))
    solids.append(tray("slanted bay", [a, back[0], back[1], b], heights, "wall_cream", backs=(1,), cells=dark))
    return solids + [block("ridge plant", outline, top, "plant", "plant") for outline, top in RIDGE_PLANT]


def corridor_post(u, v, under):
    """A square post whose slanted head ends inside the corridor over it."""
    half = CORRIDOR_POST / 2
    top = lambda x, y: under + 0.04 + 0.2 * (x - u + half)
    return block("corridor post", rectangle((u - half, u + half), (v - half, v + half)), top, "steel_pale", "steel_pale", shade=LOWER_TONE)


def build_corridors():
    """The four fixed corridors to the boarding bridges: closed boxes that hang on the walls and stand on posts."""
    solids, look = [], {"shade": LOWER_TONE}
    for u, v, tops in CORRIDORS:
        roof = line(tuple(zip(u, tops)))
        under = lambda x, y=0, f=roof: f(x) - CORRIDOR_HIGH
        solids.append(block("corridor", rectangle(u, v), lambda x, y, f=roof: f(x), "steel_pale", "roof_white", foot=under, **look))
        solids += [corridor_post(x, sum(v) / 2, under(x)) for x in np.arange(u[0] + 2, u[1] - 1, CORRIDOR_STEP)]
    roof = line(WING_CORRIDOR_ROOF)
    foot = lambda x, y: roof(y) - CORRIDOR_HIGH
    solids.append(block("wing corridor", WING_CORRIDOR, lambda x, y: roof(y), "steel_pale", "roof_white", foot=foot, **look))
    return solids + [corridor_post(u, v, foot(u, v)) for u, v in WING_CORRIDOR_POSTS]


def build_masts(places):
    """The twelve lamp masts with their crossbars. Each goes down inside the wall to below the ground."""
    solids = []
    turns = 2 * np.pi * (np.arange(8) + 0.5) / 8
    long, thick = CROSSBAR
    foot = SKIRT + 0.45  # above every foot in FEET
    for u, v in places:
        # The top leans, so that no level face lies hidden in the crossbar.
        ring = lambda wide, z, lean=0.0, u=u, v=v: [
            upright(u + wide / 2 * math.cos(a), v + wide / 2 * math.sin(a), z + lean * math.cos(a)) for a in turns
        ]
        rings = [ring(MAST_THICK[0], foot), ring(MAST_THICK[0], MAST_FROM), ring(MAST_THICK[1], MAST_TOP - thick / 2, 0.05)]
        solids.append(chain("mast", rings, "plant", MAST_TONE))
        bar = rectangle((v - thick / 2, v + thick / 2), (MAST_TOP - thick, MAST_TOP))
        solids.append(chain("crossbar", [[upright(x, *p) for p in bar] for x in (u - long / 2, u + long / 2)], "plant", MAST_TONE))
    return solids


# ================================================================ images: every pixel is drawn here
def sheet_rows():
    """The rows of pixels of each strip on the sheet, from the bottom up."""
    found, at = {}, GUTTER
    for name, strip in STRIPS.items():
        found[name] = (at, at + strip.pixels)
        at += strip.pixels + GUTTER
    return found


ROWS = sheet_rows()


def on_sheet(name, panes, part):
    """A place on the sheet: so many panes along a strip, and at a part of its height."""
    low, high = ROWS[name]
    return panes / PANES, (low + min(max(part, 0), 1) * (high - low)) / SIDE


def tones(rows, along):
    """One tone for each place, from rows of tones and a row along the picture."""
    return (np.asarray(rows)[:, None] * np.asarray(along)[None, :])[..., None]


def draw_sheet(accent):
    """The sheet's colours and its light: glass with its bars, the sloping panels, and pale steel with the fascia's line."""
    steel, foot, head = (textures.rgb(c) for c in (PAINTS["steel_pale"][0], PAINTS["glass_dark"][0], GLASS_HEAD))
    colour, light = textures.blank(SIDE, SIDE, steel), np.zeros((SIDE, SIDE, 3))
    rng, pane = np.random.default_rng(1962), np.arange(SIDE) * PANES // SIDE
    for name, strip in STRIPS.items():
        (low, high), wide = ROWS[name], SIDE / PANES / strip.pane  # pixels to a metre along the strip
        y = np.arange(low - GUTTER // 2 - 1, high + GUTTER // 2)
        part = np.clip((y + 0.5 - low) / (high - low), 0, 1)
        up = strip.span[0] + part * (strip.span[1] - strip.span[0])
        bars = np.max([textures.line(SIDE, SIDE * k / PANES, max(strip.bar * wide / 2 - 0.5, 0.5), 1.0) for k in range(PANES)], axis=0)
        off = [np.abs(part * strip.high - rail) for rail in strip.rails]
        rails = np.max([np.clip((strip.bar / 2 - d) * strip.pixels / strip.high + 0.5, 0, 1) for d in off], axis=0) if off else np.zeros(len(y))
        frame = np.maximum(bars[None, :], rails[:, None])
        glass = textures.to_linear(foot + up[:, None] * (head - foot))[:, None, :] * rng.uniform(0.88, 1.12, PANES)[pane][None, :, None]
        ground = textures.to_srgb(glass) if name != "shade" else textures.blank(SIDE, len(y), textures.rgb(PAINTS["shade_panel"][0]))
        colour[y] = textures.blend(ground, steel, frame)
        light[y] = strip.light * np.array(strip.tone) * tones(0.65 + 0.35 * up, rng.uniform(0.90, 1.0, PANES)[pane]) * (1 - frame)[..., None]
    y = np.arange(SIDE) + 0.5 - (FASCIA_ROW + FASCIA_PIXELS * (1 - FASCIA_LINE / FASCIA_HIGH))
    line = np.clip(2 - np.abs(y), 0, 1) * (1 - FASCIA_TONE)
    colour = textures.to_srgb(textures.to_linear(colour) * (1 - line)[:, None, None])
    if accent:
        colour[ROWS["shade"][0] + 20 :][:20, 40:60] = textures.rgb("#C01818")
    return colour, textures.to_srgb(light)


def soft_noise(size, low, high, seed):
    """Cloudy noise from -1 to 1 that wraps both ways, of waves that fit from low to high times into the tile."""
    waves = np.hypot(*np.meshgrid(*[np.fft.fftfreq(size, 1 / size)] * 2))
    spectrum = np.fft.fft2(np.random.default_rng(seed).standard_normal((size, size)))
    made = np.fft.ifft2(spectrum * ((waves >= low) & (waves <= high)) / np.maximum(waves, 1)).real
    return made / np.abs(made).max()


def draw_concrete():
    """Tones of plain concrete and of roofs: soft clouds of 0.2 to 1.3 m, 2 L* from the darkest to the lightest."""
    return 0.97 + 0.028 * soft_noise(CONCRETE, 6, 40, 27)


def draw_panels():
    """Tones of two wall panels side by side, with an upright joint at each one's edge and one level joint at the tile's foot."""
    side = np.arange(SIDE)
    up, level = (np.max([textures.line(SIDE, at, JOINT_PIXELS / 2 - 0.5, 1.0) for at in places], axis=0) for places in ((0, SIDE / 2), (0,)))
    tone = np.where(side < SIDE / 2, 0.984, 0.976)[None, :] + 0.010 * soft_noise(SIDE, 6, 60, 103)
    return tone * np.minimum(1 - (1 - JOINT) * up[None, :], 1 - (1 - LEVEL_JOINT) * level[:, None])


def draw_ribs():
    """The relief of the canopy's corrugated deck, whose ribs run from the road to the hall."""
    x = (np.arange(512) + 0.5) / 512
    relief = RIB_SLOPE * RIBS_WIDE / RIBS / (2 * math.pi) * np.sin(2 * math.pi * RIBS * x)
    return textures.normal_map(np.tile(relief, (32, 1)), RIBS_WIDE, RIBS_WIDE / 16)


def make_materials(broken):
    colour, light = draw_sheet("accent" in broken)
    sheet = textures.image("sheet_colour", colour)
    tiles = {
        name: (textures.image(name, textures.to_srgb(np.dstack([t] * 3))), t.mean())
        for name, t in (("concrete", draw_concrete()), ("panels", draw_panels()))
    }
    ribs = textures.image("ribs_relief", draw_ribs(), data=True)
    looks = {
        **{name: {"tile": "concrete"} for name in ("shell", "roof_white")},
        **{name: {"tile": "panels"} for name in ("wall_cream", "wing_panel")},
        **{name: {"base": sheet} for name in ("glass_unlit", "shade_panel", "steel_pale")},
        "glass_dark": {"base": sheet, "glow_image": textures.image("sheet_light", light)},
        "canopy_under": {"normal": ribs, "glow": CANOPY_LIGHT},
    }
    if "glow" in broken:
        looks["steel_pale"]["glow"] = (0.1, 0.1, 0.1)
    made = {}
    for name, (paint, rough, shine) in (PAINTS | OLD_GREY if "paints" in broken else PAINTS).items():
        look = dict(looks.get(name, {}))
        if tile := look.pop("tile", None):
            look["base"], mean = tiles[tile]
            paint = "#" + "".join(f"{round(255 * c):02X}" for c in textures.to_srgb(textures.to_linear(textures.rgb(paint)) / mean))
        elif "base" in look:
            paint = "#FFFFFF"
        made[name] = textures.material(name, paint, rough, reflection=shine, **look)
    return made


# ================================================================ where each face lies in its image
UNSET = (0.5, 0.5)  # what the shapes give a face that has no place yet
WING_CORNER = (WING_U[1], NARROW_V)


def glaze(solid, cells):
    """Puts the glass in the cells of a wall on the sheet."""
    glass = [cell for cell in cells if cell.strip]
    for n, (ids, paint, _, *rest) in enumerate(solid.triangles):
        if paint.startswith("glass"):
            corner = [solid.points[i] for i in ids]
            middle = sum(corner) / 3
            cell = next(cell for cell in glass if cell.holds(middle[:2], middle[:2], middle[2]))
            solid.triangles[n] = (ids, paint, [cell.spot(p) for p in corner], *rest)


def along_wall(out):
    """The level direction along a wall whose outward direction is given."""
    return normalised(np.array([-out[1], out[0]]))


def joints_of(name, paint, out):
    """Where a wall's upright joints count from, their step, and the height and the tile's height of its level joint."""
    if paint == "wing_panel":
        return WING_CORNER, WING_STEP, WING_JOINT, WING_TILE
    if name == "main block":
        return inset(MAIN, WALL_IN)[0], 3 * (MAIN[1][0] - MAIN[0][0] - 2 * WALL_IN) / MAIN_PANES, -0.5, PLAIN_TILE
    if name == "concourse":  # the slanted part from the outer bend, the others from the outer end and its ridge
        return RIDGE_LINE[2 if abs(out[0] * out[1]) > 0.2 else 3], WALL_STEP, FLOOR_JOINT, FLOOR_TILE
    if name in ("bay", "slanted bay", "neck"):
        return None, WALL_STEP, FLOOR_JOINT, FLOOR_TILE
    return None, WALL_STEP, -0.5, PLAIN_TILE


def on_panels(solid, paint, corner, out):
    """Upright walls with their joints; what leans or lies level, and the curved eaves, on one plain spot."""
    if math.hypot(*out[:2]) < 0.7 or solid.name == "window band" or (solid.name == "main block" and corner[0][2] > MAIN_GLASS + 0.01):
        return [WALL_SPOT] * 3
    start, step, joint, high = joints_of(solid.name, paint, out)
    start = solid.points[0][:2] if start is None else np.asarray(start)
    way = along_wall(out)
    return [((p[:2] - start) @ way / (2 * step), (max(p[2], 0) - joint) / high) for p in corner]


def on_concrete(solid, paint, corner, out):
    if abs(out[2]) > 0.5:
        return [(p[0] / CONCRETE_WIDE, p[1] / CONCRETE_WIDE) for p in corner]
    return [(p[:2] @ along_wall(out) / CONCRETE_WIDE, p[2] / CONCRETE_WIDE) for p in corner]


def on_steel(solid, paint, corner, out):
    """The main block's fascia with its line; everything else on a plain spot."""
    heights = [p[2] for p in corner]
    if solid.name != "main block" or abs(out[2]) > 0.1 or min(heights) < LIP_TOP - 0.01:
        return [STEEL_SPOT] * 3
    return [(p[:2] @ along_wall(out) / 8, (FASCIA_ROW + FASCIA_PIXELS * (p[2] - LIP_TOP) / FASCIA_HIGH) / SIDE) for p in corner]


def on_glass(solid, paint, corner, out):
    """The hall's glass wall and the end vault's, four panes to a vault and twelve to the wave."""
    if solid.name == "glass wall":
        low = max(p[2] for p in corner) < HALL_SPLIT + 0.01
        row, foot, high = ("hall", 0, HALL_SPLIT) if low else ("hall top", HALL_SPLIT, HALL_HEAD - HALL_SPLIT)
        return [on_sheet(row, (bearing_of(p) - FAN) / VAULT * HALL_PANES, (p[2] - foot) / high) for p in corner]
    half = VAULT_MIDDLE - VAULT_HALF[0][0] - VAULT_IN
    return [on_sheet("vault", (p[1] - VAULT_MIDDLE + half) / (2 * half) * VAULT_PANES, p[2] / STRIPS["vault"].high) for p in corner]


def on_ribs(solid, paint, corner, out):
    return [(math.radians(bearing_of(p)) * 143 / RIBS_WIDE, math.dist(p[:2], CENTRE) / RIBS_WIDE) for p in corner]


LAID = {
    "wall_cream": on_panels, "wing_panel": on_panels, "shell": on_concrete, "roof_white": on_concrete,
    "steel_pale": on_steel, "glass_dark": on_glass, "canopy_under": on_ribs,
}  # fmt: skip


def lay(solid):
    """Gives every face its place in its paint's image, but those the shapes have placed already."""
    for n, (ids, paint, spots, *rest) in enumerate(solid.triangles):
        placed = any(tuple(spot) != UNSET for spot in spots)
        if paint in LAID and not (placed and paint in ("glass_dark", "shell", "roof_white")):
            corner = [solid.points[i] for i in ids]
            out = normalised(np.cross(corner[1] - corner[0], corner[2] - corner[0]))
            solid.triangles[n] = (ids, paint, LAID[paint](solid, paint, corner, out), *rest)


# ================================================================ the whole
OLD_GREY = {"roof_grey": ("#C8C4BC", 0.90, 1)}
OLD_PAINTS = {  # what the break "paints" puts back: shape and paint, and the paint of the first look
    ("gap roof", "shell"): "roof_grey", ("back wall", "shell"): "dark_gap", ("end vault", "roof_white"): "shell", ("shell", "roof_white"): "shell",
}  # fmt: skip


def build(broken):
    lift = lambda name: 0.3 if name in broken else 0.0
    half = [(v, h) if v < VAULT_MIDDLE or "vault" not in broken else (v, h - 0.3 * (v - VAULT_MIDDLE) / 10) for v, h in VAULT_PROFILE]
    size = FIRST_DOMES if "domes" in broken else (1, 1, 1)
    domes = build_domes(DOMES[1:] if "dome" in broken else DOMES, "inward" in broken, 0.2 if "float" in broken else 0.0, size)
    yard = Yard("yard" in broken, 275.2 if "north" in broken else STRIP_END)
    masts = () if "masts" in broken else MASTS[1:] if "mast" in broken else MASTS
    solids = [
        build_shell(VAULT / 2 if "fan" in broken else 0.0), *build_hall_walls(), *build_end_beams(), yard.solid,
        build_gap_roof(), *domes, *build_north_west(lift("north"), lift("awning")), *build_canopy(), *build_columns(),
        build_kerb_floor(lift("floor")),
        *build_end_vault(half), build_link(), *build_joints(lift("joints"), "north" in broken), *build_bridge(lift("joints")),
        build_main_block((SLIT_U[1:], *SLITS[1:]) if "slit" in broken else SLITS), *build_roof_plant(lift("plant")), build_raised_l(),
        *build_wing(25.0 if "wing" in broken else 0.0),
        Concourse(0.2 if "ridge" in broken else 0.0).solid, build_roof_kerb(), build_neck(), *build_bays(lift("bay")), *build_corridors(),
        *build_window_bands("upside" in broken, "band" in broken), *build_masts(masts),
    ]  # fmt: skip
    if "paints" in broken:
        for solid in solids:
            solid.triangles = [(ids, OLD_PAINTS.get((solid.name, paint), paint), *rest) for ids, paint, *rest in solid.triangles]
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    print("TRIANGLES", counts)
    for solid in solids:
        lay(solid)
    return to_object("terminal-1", solids, make_materials(broken))


# ================================================================ measuring
class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)

    def down(self, u, v, z=60):
        """The height of the highest face at u and v."""
        hit = self.probe.hit((u, v, z), DOWN)
        return float(hit[0][2]) if hit else -99.0

    def roof(self, name, u, v, target):
        self.report.near(f"{name} at u {u:.4g}, v {v:.4g}", self.down(u, v), target, 0.10)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        for name, got, target in zip("uvz", p.min(0), (-265.1, -94.8, SKIRT)):
            self.report.near(f"3 extent, {name} from", got, target, 0.3)
        for name, got, target in zip("uvz", p.max(0), (155.8, 120.5, MAST_TOP)):
            self.report.near(f"3 extent, {name} to", got, target, 0.3)

    def hall_roof(self):
        off = 1e-3  # degrees beside the edges, so that no ray runs along one
        for k in (3, 13, 24):
            for r, crown, valley in ((144, 7.78, 6.35), (152, 6.71, 5.32), (166, 5.29, 4.77), (170, 5.59, 4.74), (177.5, 6.16, 5.14)):
                self.report.near(f"4 crown of vault {k} at R {r}", self.down(*hall(r, FAN + VAULT * (k + 0.5) + off)), crown, 0.10)
                self.report.near(f"4 valley beside vault {k} at R {r}", self.down(*hall(r, FAN + VAULT * k + off)), valley, 0.10)

    def fan(self):
        """Walks along the arc over the sheet and counts its crests and valleys."""
        fine = 150
        t = FAN + VAULT * (np.arange(1, VAULTS * fine) + 1e-3) / fine
        h = np.array([self.down(*hall(146, x)) for x in t])
        crest = t[1:-1][(h[1:-1] > h[:-2]) & (h[1:-1] >= h[2:])]
        dip = t[1:-1][(h[1:-1] < h[:-2]) & (h[1:-1] <= h[2:])]
        self.report.near("5 crowns along R 146", len(crest), VAULTS, 0)
        self.report.near("5 inner valleys along R 146", len(dip), VAULTS - 1, 0)
        self.report.near("5 crowns apart, farthest from 2.175 degrees", np.abs(np.diff(crest) - VAULT).max() if len(crest) > 1 else 99, 0, 0.05)
        self.report.near("5 first crown, bearing", crest[0] if len(crest) else 0, FAN + VAULT / 2, 0.05)

    def behind(self):
        for t in (245, 270):
            self.report.near(f"6 strip at R 186, T {t}", self.down(*hall(186, t)), 5.10, 0.10)
        self.domes()
        hit = self.probe.hit(hall(195, 255, 2.0), -outward(255))
        deep = np.linalg.norm(hit[0][:2] - CENTRE) if hit and hit[1] == "dark_gap" else 99e9
        self.report.at_most("6 level ray into the yard at T 255 meets dark_gap at R", deep, 189.0)
        self.report.near("6 strip's north end, at R 187, T 275.3", self.down(*hall(187, 275.3)), 5.12, 0.10)
        self.report.near("6 roof beside it, at R 187, T 275.45", self.down(*hall(187, 275.45)), 4.14, 0.15)

    def domes(self):
        """How many roof lights stand on the strip, and the size of the one farthest from the brief's."""
        wanted, sizes = self.model.material_named("roof_white"), []
        for part in self.parts:
            p = self.model.corners[part["triangles"]].reshape(-1, 3)
            place = np.linalg.norm(p.mean(0)[:2] - CENTRE)
            if self.model.material[part["triangles"][0]] == wanted and np.ptp(p[:, :2], axis=0).max() < 1.7 and abs(place - DOME_R) < 0.3:
                t = bearing_of(p.mean(0))
                sizes.append((np.ptp(p @ onward(t)), np.ptp(p @ outward(t)), p[:, 2].max() - strip_top(DOME_R)))
        self.report.near("6 domes", len(sizes), 16, 0)
        for name, target, got in zip(("length along the arc", "width", "height over the strip"), (1.6, 1.5, 0.42), zip(*sizes)):
            self.report.near(f"6 domes, {name}, farthest from the brief's", max(got, key=lambda x: abs(x - target)), target, 0.05)

    def awning(self):
        t = END_LINES[1][0]
        beside_end = lambda r, d, z: hall(r, t, z) + d * onward(t)
        for r, d, h, off in ((154, 1.25, 4.68, 0.10), (154, 2.25, 4.38, 0.10), (165, 1.5, 4.21, 0.03)):
            self.report.near(f"7 {'awning' if r < 160 else 'shelf'} at R {r}, {d} m out from the end", self.down(*beside_end(r, d, 0)[:2]), h, off)
        for z, wanted in ((3.6, "dark_gap"), (3.9, "awning_blue")):
            hit = self.probe.hit(beside_end(154, 10, z), -onward(t))
            self.report.near(f"7 awning's outer side at h {z} is {wanted}", int(bool(hit) and hit[1] == wanted), 1, 0)
        blue = next((i for i, m in enumerate(self.model.materials) if m["name"] == "awning_blue"), None)
        self.report.near("7 shapes with awning_blue", sum(blue in self.model.material[part["triangles"]] for part in self.parts), 1, 0)

    def kerb_floor(self):
        """The floor's height near the road and near the glass, and whether it lies everywhere under the canopy."""
        (r0, z0), (r1, z1) = KERB_FLOOR
        hits = lambda r, k: self.probe.hit(hall(r, FAN + VAULT * (k + 0.45), 3.0), DOWN)
        for r in (141, 151):
            hit = hits(r, 13)
            self.report.near(f"7 kerb floor at R {r}", hit[0][2] if hit else -99, z0 + (z1 - z0) * (r - r0) / (r1 - r0), 0.02)
        found = [hits(r, k) for r, k in product(np.linspace(139.7, 151.9, 12), range(VAULTS))]
        self.report.near("7 places under the kerb canopy without a dark floor", sum(not hit or hit[1] != "dark_gap" for hit in found), 0, 0)

    def joints(self):
        for v, h in ((-92, 7.30), (-83, 9.27), (-76, 8.08)):
            self.roof("7 end vault", 66, v, h)
        for u, v, h in ((36.3, 6.0, 6.45), (43.8, 26.5, 6.45), (54.8, -2.4, 7.05), (62.5, 19.4, 7.05)):
            self.roof("7 square block", u, v, h)
        self.roof("7 bridge", 40, -5, 8.50)
        self.roof("7 bridge's rim, north", 40, -1.1, 8.93)
        self.roof("7 bridge's rim, south", 50, -12.5, 8.93)
        self.roof("7 bridge's duct", 45, -3.0, 9.39)
        self.roof("7 bridge's pipe", 53.5, -10.3, 9.25)
        self.roof("7 bridge's box", 45, -7.6, 10.15)
        self.roof("7 low roof between hall and end vault", 66, -66, 4.55)
        west = self.probe.hit((34, 20, 5), (0, -1, 0))
        self.report.near("7 wall that closes the space under the eave, v", west[0][1] if west else 99, 8.0, 0.10)
        self.roof("7 north-west block", 139.5, 94, 4.45)
        self.roof("7 north-west block, far part", 131, 108, 4.10)
        self.roof("7 lean-to beside it, ridge", 130.43, 101.65, 4.27)
        self.roof("low roof beside the bridge", 46, -18, 4.31)
        self.roof("low block at the main block's south side", 23, -37, 4.43)

    def main_block(self):
        self.roof("8 main block, edge", 0, 35.0, 12.00)
        self.roof("8 main block, edge", 35.5, 10, 12.00)
        self.roof("8 main block, middle", 0, -20, 11.83)
        slits, wide = [], []
        for side in range(4):
            (a, b), depth = (MAIN[side], MAIN[(side + 1) % 4]), SLIT_DEEP / 2
            steps = np.arange(0.5, math.dist(a, b) - 0.5, 0.05)
            open_at = np.array([self.down(*beside(a, b, s, depth)) < EDGE_TOP - 1 for s in steps])
            starts, ends = np.flatnonzero(np.diff(open_at.astype(int)) == 1), np.flatnonzero(np.diff(open_at.astype(int)) == -1)
            slits += [(side, a[side % 2] + (1 if side < 2 else -1) * (steps[s] + steps[e]) / 2) for s, e in zip(starts, ends, strict=True)]
            wide += list((ends - starts) * 0.05)
        self.report.near("8 slits", len(slits), 22, 0)
        off = [min(abs(place - spot) for spot in SLITS[side]) for side, place in slits]
        self.report.near("8 slits, farthest from its place", max(off), 0, 0.10)
        self.report.near("8 slits, width farthest from 0.8", max(abs(w - 0.8) for w in wide), 0, 0.10)
        hit = self.probe.hit((25, 45, 9), (0, -1, 0))
        self.report.near("8 ray at h 9 meets glass_dark at v", hit[0][1] if hit and hit[1] == "glass_dark" else 99, 32.0, 0.10)
        for depth, z in ((1.5, 11.25), (2.4, 10.90), (3.2, 10.40)):
            hit = self.probe.hit((25, 35.4 - depth, 8.0), UP)
            self.report.near(f"8 underside {depth} m in from the edge", hit[0][2] if hit else 99, z, 0.10)

    def plant(self):
        for u, v, h in ((20, 11, 16.0), (-5, 11.5, 14.2), (-14.6, 5, 14.2), (20, 4.7, 16.0), (11.8, 0, 14.5), (29.5, 8, 15.75)):
            self.roof("9 on the main roof", u, v, h)
        for u, v in ((-37, -10), (-42, -16)):
            self.roof("9 raised L", u, v, 12.62)

    def wing(self):
        for u, v, h in ((-14, 60, 7.70), (0, 115, 6.72), (12, 65, 9.70), (0, 117.2, 8.52), (18.0, 65, 11.03), (-30.3, 60, 7.70)):
            self.roof("10 wing", u, v, h)
        for u, wanted in ((-10, "glass_dark"), (12, "wing_panel")):
            hit = self.probe.hit((u, 125, 4), (0, -1, 0))
            self.report.near(f"10 looking at the wing's end, {wanted} at u {u}, v", hit[0][1] if hit and hit[1] == wanted else 99, 117.3, 0.10)

    def concourse(self):
        for name, straight, u in (("first", 0, -85), ("slanted", 1, -125), ("outer", 2, -205)):
            p, q = RIDGE_LINE[straight : straight + 2]
            for d, h in ((0, 9.42), (6, 8.75), (12, 8.30), (-6, 8.75), (-12, 8.30)):
                along = (u - p[0]) / (q[0] - p[0]) * math.dist(p, q)
                self.report.near(f"11 {name} straight, {d} m left of the ridge", self.down(*beside(p, q, along, d)), h, 0.10)
        self.roof("11 gable over the outer end", -261.6, 23.1, 10.04)

    def window_v(self):
        for u, wall_at in ((-85, 8.2), (-200, 36.5)):
            for z, target in ((6.22, wall_at + 1.25), (4.65, wall_at)):
                hit = self.probe.hit((u, wall_at + 5, z), (0, -1, 0))
                self.report.near(f"12 outermost at u {u}, h {z}, v", hit[0][1] if hit else 99, target, 0.10)
            for z, paint, up in ((5.4, "glass_dark", -1), (6.7, "shade_panel", 1)):
                hit = self.probe.hit((u, wall_at + 5, z), (0, -1, 0))
                p = self.model.corners[hit[2]]
                normal = normalised(np.cross(p[1] - p[0], p[2] - p[0]))
                right = hit[1] == paint and normal[1] > 0.3 and normal[2] * up > 0.3
                self.report.near(f"12 {paint} at u {u} points out and {'up' if up > 0 else 'down'}", int(right), 1, 0)

    def bands(self):
        shade = self.model.material_named("shade_panel")
        found = [part["triangles"] for part in self.parts if shade in self.model.material[part["triangles"]]]
        self.report.near("13 window bands in all", len(found), 14, 0)
        for name, stretches in band_ends().items():
            met, worst = 0, 0.0
            for p, q in stretches:
                way, long = normalised(q - p), math.dist(p, q)
                for triangles in found:
                    corners = self.model.corners[triangles].reshape(-1, 3)[:, :2] - p
                    along, off = corners @ way, corners @ np.array([-way[1], way[0]])
                    miss = max(abs(along.min()), abs(along.max() - long))
                    if miss < 1.0 and abs(off.max() - BAND_SECTION[1][0]) < 0.1:
                        met, worst = met + 1, max(worst, miss)
            self.report.near(f"13 bands, {name}", met, {"outer north": 5, "outer south": 3, "slanted north": 2}.get(name, 1), 0)
            self.report.near(f"13 bands, {name}, farthest end", worst, 0, 0.25)

    def bays(self):
        for u, v, h in ((-237, 38.5, 8.00), (-184, 38, 7.43), (-228, 7.5, 8.00), (-263.5, 14, 7.48), (-264, 28, 3.47), (-121, 22, 7.95)):
            self.roof("14 bay", u, v, h)

    def masts(self):
        """Each mast by its crossbar, the only pieces that reach 21.9."""
        bars = [self.model.corners[part["triangles"]].reshape(-1, 3) for part in self.parts]
        bars = np.array([p.mean(0) for p in bars if p[:, 2].max() > 21.8]).reshape(-1, 3)
        self.report.near("15 masts", len(bars), 12, 0)
        far = [min((math.dist(mast, bar[:2]) for bar in bars), default=99) for mast in MASTS]
        self.report.at_most("15 masts, farthest from its place", max(far), 0.3)

    def light(self):
        """What glows at night, and in what colour."""
        glows = {m["name"]: m.get("emissiveFactor") for m in self.model.materials if any(m.get("emissiveFactor", (0, 0, 0)))}
        self.report.near("16 materials that glow, but glass_dark and canopy_under", len(set(glows) - {"glass_dark", "canopy_under"}), 0, 0)
        for name, target in (("glass_dark", (1, 1, 1)), ("canopy_under", CANOPY_LIGHT)):
            self.report.near(f"16 glow of {name}, farthest channel", max(abs(a - b) for a, b in zip(glows.get(name) or (9, 9, 9), target)), 0, 0.001)

    def colours(self):
        """No accent in any image or paint, and the brief's colours on the finished faces."""
        look, relief = measure.Look(self.model), {m["normalTexture"]["index"] for m in self.model.materials if "normalTexture" in m}
        relief = {self.model.json["textures"][i]["source"] for i in relief}
        drawn = [picture.reshape(-1, 3) for i, picture in enumerate(look.pictures) if i not in relief]
        drawn.append(np.array([m["pbrMetallicRoughness"].get("baseColorFactor", (1, 1, 1))[:3] for m in self.model.materials]))
        self.report.near("17 pixels and paints in an accent colour", sum(int(accents(rows).sum()) for rows in drawn), 0, 0)
        self.report.near("1 materials named roof_grey", sum(m["name"] == "roof_grey" for m in self.model.materials), 0, 0)
        met = [(what, paint, self.probe.hit(start, way)) for what, paint, start, way in PAINTED]
        wrong = [what for what, paint, hit in met if not hit or hit[1] != paint]
        self.report.near("17 places with another paint than the brief's", len(wrong), 0, 0)
        if wrong:
            self.report.note("where the paint is another", wrong)
        for name, start, way in PAINT_AT:
            hit = self.probe.hit(start, way)
            off = measure.farthest(look.base(hit), textures.rgb(PAINTS[name][0])) if hit and hit[1] == name else 255
            self.report.at_most(f"17 {name}, farthest channel from the brief's colour, of 255", off, 6)

    def floating(self):
        """A piece that touches no other floats free."""
        corners = [self.model.corners[part["triangles"]].reshape(-1, 3) for part in self.parts]
        low, high = np.array([c.min(0) for c in corners]), np.array([c.max(0) for c in corners])
        trees = [BVHTree.FromPolygons(c.tolist(), np.arange(len(c)).reshape(-1, 3).tolist()) for c in corners]
        alone = []
        for i in range(len(corners)):
            near = np.flatnonzero(((low <= high[i]) & (high >= low[i])).all(1))
            if not any(trees[i].overlap(trees[j]) for j in near if j != i):
                alone.append(corners[i].mean(0).round(1).tolist())
        self.report.near("pieces that touch no other", len(alone), 0, 0)
        if alone:
            self.report.note("where they float", alone[:10])


PAINT_AT = (  # paint, and a ray that meets it at full tone
    ("shell", hall(177.5, FAN + 13.5 * VAULT, 60), DOWN), ("roof_white", (5, -20, 60), DOWN),
    ("awning_blue", hall(154, END_LINES[1][0], 60) + 1.5 * onward(END_LINES[1][0]), DOWN),
    ("wall_cream", (29.3, 50, 6), (0, -1, 0)), ("wing_panel", (12, 125, 4), (0, -1, 0)), ("steel_pale", (0, 50, 11.7), (0, -1, 0)),
    ("plant", (20, 11, 60), DOWN), ("dark_gap", (18.2 + 5, 80, 2), (-1, 0, 0)), ("shade_panel", (-85.4, 9.3, 60), DOWN),
)  # fmt: skip


PAINTED = (  # what, its paint, and a ray that meets it
    *((f"half-moon under vault {k}", "shell", hall(190, FAN + VAULT * (k + 0.5), 5.6), -outward(FAN + VAULT * (k + 0.5))) for k in (14, 20, 26)),
    *((f"vault {k}", "roof_white" if k in PALE_VAULTS else "shell", hall(160, FAN + VAULT * (k + 0.5), 60), DOWN) for k in range(VAULTS)),
    ("strip, inner part", "shell", hall(184, 255, 60), DOWN), ("strip, pale edge", "steel_pale", hall(188, 255, 60), DOWN),
    ("roof between strip and bridge", "shell", hall(181.5, 239.4, 60), DOWN), ("square block", "wall_cream", (47, 12, 60), DOWN),
    ("end vault", "roof_white", (66, -88, 60), DOWN), ("shelf", "roof_white", hall(165, 275.8, 60), DOWN),
    ("north-west block", "shell", (139.5, 94, 60), DOWN), ("north-west block, far part", "shell", (131, 108, 60), DOWN),
    ("lean-to", "shell", (130.43, 101.65, 60), DOWN), ("low roof beside the bridge", "shell", (46, -18, 60), DOWN),
)  # fmt: skip


def lab(linear):
    """CIE L*, a* and b* of rows of linear colours."""
    xyz = np.asarray(linear, float) @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / (0.9505, 1.0, 1.089)
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.column_stack([116 * f[:, 1] - 16, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])])


def accents(linear):
    """Which colours are a red or a blue, as signs and airlines have them (brief)."""
    _, a, b = lab(linear).T
    red, green, blue = textures.to_srgb(linear).T
    hue = np.degrees(np.arctan2(math.sqrt(3) * (green - blue), 2 * red - green - blue)) % 360  # on the colour wheel of screens: blue at 240
    return (np.hypot(a, b) > 12) & ((hue >= 340) | (hue <= 20) | ((hue >= 220) & (hue <= 270)))


def measure_terminal(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 150_000, side=1024)
    for check in (
        gates.extent, gates.hall_roof, gates.fan, gates.behind, gates.awning, gates.kerb_floor, gates.joints, gates.main_block, gates.plant,
        gates.wing, gates.concourse, gates.window_v, gates.bands, gates.bays, gates.masts, gates.light, gates.colours, gates.floating,
    ):  # fmt: skip
        check()
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills
def sun(bearing, high):
    return views.turn_of(bearing, AXIS), high


NOON, DUSK = sun(180, 50), sun(255, 6)
CAB = (247.7, 1001.8, 69.7)
FILM, FILM_TIMES = (3840, 2160), 3  # frames of a film are drawn three times larger, small photos twice
REPORT, REPORT_TIMES = (794, 595), 2


def solved(eye, turn, focal, size, times, crop=None):
    """A camera solved from a photo; turn holds yaw, pitch and roll."""
    crop = crop and tuple(times * c for c in crop)
    return views.photo(eye, *turn, focal * times, tuple(times * s for s in size), crop)


def plain(eye, target, light=NOON, view=60, size=(1600, 900)):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light}


def plan(u, v):
    return {"eye": (u, v, 300), "yaw": views.turn_of(0, AXIS), "pitch": -90, "flat": 200, "size": (1600, 1600), "light": NOON}


def field(distance, aside=0.0):
    """From the north over the field, 40 m up, straight or moved to the side by so many metres."""
    a = math.radians(views.turn_of(320.7, AXIS))
    eye = (distance * math.cos(a) - aside * math.sin(a), 60 + distance * math.sin(a) + aside * math.cos(a), 40)
    return plain(eye, (-aside * math.sin(a), 60 + aside * math.cos(a), 5))


def outline(bearing):
    return {"eye": views.at(bearing, 3000, 10, AXIS), "target": (-50, 0, 8), "view": 9, "size": (1800, 400), "silhouette": True, "overcast": True}


FROM_NORTH = solved((381.2, 1137.6, 272.4), (-151.61, -28.75, 4.72), 2032, FILM, FILM_TIMES, (0, 430, 800, 610))
FROM_RUNWAY = solved((-930.9, -437.6, 4.3), (13.99, 1.34, 0.13), 4681, FILM, FILM_TIMES, (60, 1100, 1260, 1230))
HALL_BACK = solved((18.71, 36.86, 10.42), (12.75, -3.96, -0.03), 563.9, REPORT, REPORT_TIMES)
KERB = solved((186.71, 52.16, 1.88), (166.07, 5.97, -0.84), 552, REPORT, REPORT_TIMES)
AFTERNOON = sun(215, 35)
VIEWS = {
    "01_cab_60": plain(CAB, (0, 40, 5)),
    "01_cab_15": plain(CAB, (0, 40, 5), view=15),
    "01_cab_15_hall": plain(CAB, (100, 60, 5), view=15),
    "01_cab_15_concourse": plain(CAB, (-180, 25, 5), view=15),
    "01_cab_15_hall_dusk": plain(CAB, (100, 60, 5), DUSK, 15),
    "01_cab_60_night": {**plain(CAB, (0, 40, 5)), "night": True, "exposure": 1},
    "01_cab_15_night": {**plain(CAB, (0, 40, 5), view=15), "night": True, "exposure": 1},
    "02_air_north": {**FROM_NORTH, "light": AFTERNOON},
    "03_runway": {**FROM_RUNWAY, "light": NOON},
    "04_hall_back": {**HALL_BACK, "light": sun(160, 38)},
    "05_kerb": {**KERB, "light": sun(160, 38)},
    "06_wing": plain((45, 160, 12), (0, 90, 5), AFTERNOON),
    "07_concourse_north": plain((-75, 85, 10), (-115, 15, 6), sun(290, 35)),
    "08_concourse_end": plain((-300, 18, 7), (-261.7, 22, 5), sun(230, 40)),
    "09_hall_back_close": plain((85, 100, 12), (97, 61, 5), AFTERNOON),
    "10_kerb_close": plain((178, 64, 2.6), (126, 41, 5), sun(120, 35)),
    "10_kerb_close_night": {**plain((178, 64, 2.6), (126, 41, 5)), "night": True},
    "11_plan_concourse": plan(-165, 15),
    "11_plan_middle": plan(0, 20),
    "11_plan_hall": plan(95, 15),
    "12_field_300": field(300),
    "12_field_300_aside": field(300, 1.0),
    "12_field_1000": field(1000),
    "13_far_320": outline(320),
    "13_far_200": outline(200),
    "12_joint_half_moon": plain((106, 78, 8.5), (113, 63, 5.2), AFTERNOON, 50, (1500, 1000)),
    "12_joint_north_west": plain((118, 122, 14), (134, 94, 4), AFTERNOON, 50, (1500, 1000)),
    "12_joint_end_beam": plain((166, 78, 5), (148, 68, 5), sun(60, 35), 60, (1500, 1000)),
    "12_joint_awning": plain((170, 86, 7), (149, 70, 3.8), sun(60, 35), 60, (1500, 1000)),
    "12_joint_bridge": plain((30, 40, 28), (50, -2, 6), AFTERNOON, 60, (1500, 1000)),
    "12_joint_bridge_south": plain((36, -44, 20), (50, -12, 6), NOON, 60, (1500, 1000)),
    "12_joint_vault": plain((36, -60, 16), (62, -72, 6), AFTERNOON, 60, (1500, 1000)),
    "12_joint_vault_kerb": plain((104, -92, 6), (80, -78, 6), sun(100, 35), 60, (1500, 1000)),
    "12_joint_kerb": plain((94, -30, 1.8), (84, -42, 5), sun(60, 35), 70, (1500, 1000)),
    "12_joint_eaves": plain((48, 50, 7), (30, 32, 11), AFTERNOON, 50, (1500, 1000)),
    "12_joint_brace": plain((163, 40, 2.6), (149, 61, 4.4), sun(100, 35), 45, (1500, 1000)),
    "12_joint_canopy": plain((116, 16, 1.6), (104, 26, 5), sun(100, 35), 60, (1500, 1000)),
    "12_joint_neck": plain((-60, 45, 18), (-46, 0, 8), AFTERNOON, 50, (1500, 1000)),
    "12_joint_wing_roof": plain((40, 130, 32), (6, 70, 8), AFTERNOON, 55, (1500, 1000)),
    "12_joint_wing_west": plain((-60, 130, 22), (-24, 95, 5), sun(290, 35), 50, (1500, 1000)),
    "12_joint_raised_l": plain((-75, -50, 20), (-40, -10, 9), sun(230, 40), 50, (1500, 1000)),
    "12_joint_band": plain((-278, 48, 9), (-258, 34, 6), sun(290, 35), 50, (1500, 1000)),
    "12_joint_slanted_bay": plain((-115, 48, 14), (-120, 22, 5), sun(290, 35), 60, (1500, 1000)),
    "12_joint_south": plain((-225, -30, 14), (-225, 8, 5), NOON, 60, (1500, 1000)),
    "12_joint_corridor": plain((-95, -45, 9), (-95, -19, 4), NOON, 60, (1500, 1000)),
    "12_wing": plain((60, 160, 40), (0, 80, 5), AFTERNOON, 60),
    "12_concourse": plain((-150, 130, 45), (-140, 10, 5), NOON, 75),
}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        views.still(out / f"{name}.png", VIEWS[name], NOON)


# ================================================================ the mod folder
VERSION = "1.2.0"  # brief: a new building
ENTRY = {
    "id": "terminal-1",
    "modelFile": "terminal-1.glb",
    "scale": 1,
    "position": {"lat": 37.7122846, "lon": -122.2145027, "height": 0, "rotation": AXIS},
    "replaces": ["way/23476550"],
}


def install(path):
    """Puts the model in the airport's folder, and makes sure that everything else in its manifest stays as it was."""
    folder = REPO / "scenery" / "KOAK"
    read = lambda: json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    rest = lambda whole: {**whole, "version": VERSION, "models": [m for m in whole["models"] if m["id"] != ENTRY["id"]]}
    before = rest(read())
    manifest.install(folder, "KOAK", path, ENTRY, version=VERSION)
    after = read()
    if rest(after) != before or after["version"] != VERSION or ENTRY not in after["models"]:
        raise SystemExit("18 the manifest is not as the brief has it")
    print("INSTALLED", after["version"], [m["id"] for m in after["models"]])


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
    path = out / "terminal-1.glb"
    broken = {name for name in wanted.broken.split(",") if name}
    if broken - set(BREAKS):
        raise SystemExit(f"no such break: {broken - set(BREAKS)}")
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(broken)], path)
        glb.slim(path, PLAIN)
    report = measure_terminal(path, out / "terminal_1_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        install(path)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
