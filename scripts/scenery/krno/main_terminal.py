"""KRNO main terminal: a pale grey block on columns in the middle of the field side, tan halls and links, tent roofs and glass pyramids.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/krno/main_terminal.py --out .tmp/scenery/krno-main-terminal

    --out DIR      where the GLB, main_terminal_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --install DIR  put the GLB and its entry into this airport folder, scenery/KRNO unless another is named, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X,Y    build it wrong on purpose, to see gates fail (BREAKS has the names)

How it is put together: all roofs and courts lie side by side in one plan (Plan), which is cut into triangles once. Every place in it has
one top and one underside, and a wall stands wherever two neighbours differ. So the whole mass is one closed shape with no face inside it,
and no roof runs on into a wall. Under a Zone the underside is a soffit and the ground is open: the undercroft, the dock and the ledges of
the links, the space under the bridge and its head. Columns, floors, plant, pyramids and what stands along the kerb are closed shapes of their own.

Axes: metres, Z up. u is +X, along bearing 90, and v is +Y, along bearing 0. All heights are h, over 1343.9 m elevation; place() turns
u, v and h into the model's own numbers, and nothing else does.

Sources: "brief" is docs/modelling/briefs/krno-main-terminal.md, whose tables give the sizes. L is lidar, M the landing film with its solved
camera, N the aerial photo, F estimated from a photo, S chosen because no source shows it. "Read" marks what was read again while building.
"""

import argparse
import json
import math
import shutil
import sys
from collections import Counter
from itertools import count, pairwise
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
from common.mesh import Solid, ground_shade, inset, inside, normalised, to_object
from common.textures import rgb, to_linear, to_srgb

AXIS = 90.0  # bearing of +u (L)
MODEL = "main-terminal.glb"
ENTRY = {  # brief, "Footprint, neighbours and OSM ids"
    "id": "main-terminal", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 39.5058311, "lon": -119.7743783, "height": 0, "rotation": 90}, "replaces": ["way/1034982727", "way/1034982643"],
}  # fmt: skip
BREAKS = (
    "caps", "joint", "windows", "eaves", "families", "struts", "bridge", "shift", "few", "budget", "unsound", "light", "manifest", "bright",
)  # fmt: skip

# ---------------------------------------------------------------- one rule for every point (brief)
ORIGIN_U, APRON = 60.0, 0.20
SKIRT = -4.8  # 5 m under the model's zero
GROUND, GROUND_SLOPE = 0.16, 0.0012  # the drawn ground (D)


def place(u, v, h):
    """The model's own place of a point of the brief."""
    return np.array([u - ORIGIN_U, v, h - APRON])


def ground(v):
    """The height of the drawn ground."""
    return GROUND + GROUND_SLOPE * v


# ---------------------------------------------------------------- rules for roofs and walls (brief, "Parts and sizes")
RIM_WIDE, DECK_FROM, FALL_LONG, LINK_FALL = 0.3, 0.6, 7.0, 4.0  # the links are too narrow for the longer one
# A deck begins over its own height and ends under it, at 2.5 to 3.4 degrees, for the cab looks down at 2.1.
DECK_OVER, DECK_UNDER, LINK_OVER = 0.37, 0.05, 0.19
# At 1.3 degrees the app drew every deck through the wall before it as pale dashes, and a fall that ended 4.6 m behind the wall still left a few
FLOOR, FLOOR_FALL = 0.30, 0.03  # floors over the drawn ground; how much they fall a metre toward their open sides (S)
SINK = 0.05  # how deep one shape stands in another: under the 0.07 m from which a hidden level face counts
LOW_STEP = 0.36  # a step between two roofs no higher than this has the upper roof's covering, not a wall's

# ---------------------------------------------------------------- grey block (brief: L, windows and columns M)
BLOCK_TOP, BLOCK_DECK, BACK_DECK_OVER = 12.10, (11.80, 11.36), 11.55  # the back part begins lower: the lidar's roof is 11.1 to 11.4 there
BLOCK_BACK_U = 41.7  # the front part, grey, begins here
BLOCK_RIDGE = 4.4, 11.68, 0.045  # L, read: under the plant the back part climbs to a ridge; v, height and slope
FRONT_FROM, FRONT_FALL, FRONT_FLOOR = 54.0, 0.065, 11.25  # one plane, or the deck lies level between two parapets and shows through the front
BLOCK = [
    (41.7, -42.0), (44.5, -42.0), (44.5, -46.2), (51.6, -46.2), (51.6, -23.5), (53.1, -23.5), (53.1, -14.0), (54.6, -14.0), (54.6, 23.5),
    (53.1, 23.5), (53.1, 33.5), (51.6, 33.5), (51.6, 51.6), (41.7, 51.6), (41.7, 32.8), (23.6, 32.8), (23.6, -18.9), (33.2, -18.9),
    (33.2, -13.4), (41.7, -13.4),
]  # fmt: skip
WINDOWS, WINDOW_WIDE, WINDOW_H, REVEAL = (-37.1, -28.0, -18.6, -9.5, -0.45, 8.7, 17.95, 27.55, 37.3, 46.7), 7.5, (4.20, 10.25), 0.12
BAND_FOOT, UNDERCROFT, CORNER_WALL = 2.90, 6.0, -42.6  # the wall south of CORNER_WALL goes down to the ground
COLUMN, COLUMN_IN = 0.9, 0.55
COLUMNS = {  # middle v, and the face of the front it follows
    -41.9: 51.6, -32.6: 51.6, -23.4: 51.6, -14.1: 53.1, -5.0: 54.6, 4.15: 54.6, 13.3: 54.6, 22.75: 53.1, 32.45: 51.6, 42.0: 51.6, 51.1: 51.6,
}  # fmt: skip
BRACE, BRACE_IN = 0.35, 0.4
BRACED = ((-23.4, -14.1, -18.75), (22.75, 32.45, 27.85))  # from column to column, and the post between them (M, read in two frames)
MIDDLE_POST = 0.5  # M, read: 0.6 m with the blur of the frame
LOW_WALL, LOW_WALL_WIDE = 1.30, 0.25  # M, read: 1.2 to 1.5 m in both frames; S
SHUT = (38.2, 42.0)  # the closed part of the bay from 32.45 (M, read: 38.15 and 38.38 in two frames), 0.6 m behind the front
SHUT_U, SHUT_LINE = 51.0, (39.55, 39.85)  # M, read: a dark upright line over the closed bay's whole height
PLANT = {"west": ((28.3, 32.3), 15.10), "east": ((43.9, 47.9), 15.40)}  # L
PLANT_V, CROSS_V, CROSS_OUT, PLATFORM_V, PLATFORM_OUT, PLATFORM_H = (-5.1, 6.6), (-3.0, -1.0), 0.7, (-5.1, 7.4), 1.1, (12.3, 12.5)
PLATFORM_FOOT = 0.7  # how far the foot stands back from the platform's edge (S)
BLOCK_UNITS = (((26.5, 29.8), (26, 28), 12.55), ((45, 47), (28, 31), 12.55), ((46.7, 48.3), (-18, -10.5), 12.45))  # L

# ---------------------------------------------------------------- collar (L, read again: the west side is ridged, the corners are part of it)
COLLAR_OUT, COLLAR_IN = 8.89, 9.01
COLLAR_NORTH = [
    (19.8, 23.5), (23.6, 23.5), (23.6, 32.8), (41.7, 32.8), (41.7, 51.6), (38.0, 51.6), (38.0, 37.5), (24.2, 37.5), (19.8, 32.7),
]  # fmt: skip
COLLAR_SOUTH = [
    (19.8, -18.9), (23.5, -23.3), (33.2, -23.3), (37.3, -19.0), (38.0, -19.0), (38.0, -42.0), (41.7, -42.0), (41.7, -13.4), (33.2, -13.4),
    (33.2, -18.9), (23.6, -18.9), (23.6, -13.3), (19.8, -13.3),
]  # fmt: skip
COLLAR_BENDS = (
    ((19.8, 32.7), (23.6, 32.8)), ((24.2, 37.5), (23.6, 32.8)), ((38.0, 37.5), (41.7, 37.5)), ((19.8, -18.9), (23.6, -18.9)),
    ((23.5, -23.3), (23.6, -18.9)), ((33.2, -23.3), (33.2, -18.9)), ((37.3, -19.0), (33.2, -18.9)), ((38.0, -19.0), (41.7, -19.0)),
)  # fmt: skip
NOTCH, NOTCH_CLIMB = (33.2, -18.9, -13.4), 0.20  # inside the notch the collar goes on climbing to the north
RIDGED, RIDGES, RIDGE_TOP, RIDGE_SLOPE, RIDGE_CLIMB = ((19.8, 23.6), (-13.3, 23.5)), (-4.0, 14.0), 8.38, 0.134, 0.045

# ---------------------------------------------------------------- middle hall (L)
VALLEY, CAP_RISE, CAP_HALF, CAP_CELLS = 6.72, 3.07, 9.1, 6
MIDDLE = [
    (-31.3, -68.5), (-12.7, -68.5), (-12.7, -13.3), (19.8, -13.3), (19.8, 23.5), (-3.7, 23.5), (-3.7, 51.7), (-22.2, 51.7), (-22.2, 23.5),
    (-31.3, 23.5),
]  # fmt: skip
CAPS = {  # middle: how far it reaches west, east, south and north; next to another cap, to the middle of the gap
    (-22.0, 14.0): (9.1, 9.0, 9.0, 9.1), (-4.0, 14.0): (9.0, 9.3, 9.0, 9.1), (14.6, 14.0): (9.3, 9.1, 9.0, 9.1),
    (-22.0, -4.0): (9.1, 9.0, 9.5, 9.0), (-4.0, -4.0): (9.0, 9.3, 9.1, 9.0), (14.6, -4.0): (9.3, 9.1, 9.1, 9.0),
    (-22.0, -23.0): (9.1, 9.1, 9.15, 9.5), (-22.0, -41.3): (9.1, 9.1, 9.1, 9.15), (-22.0, -59.5): (9.1, 9.1, 9.0, 9.1),
    (-13.0, 33.0): (9.1, 9.1, 9.1, 9.15), (-13.0, 51.3): (9.1, 9.1, 9.15, 9.1),
}  # fmt: skip
CAP_CUT = (19.8, 51.7)  # the collar and the hall's wall end the caps here
CAP_TOP, CAP_TOP_WIDE = 9.88, 1.3

# ---------------------------------------------------------------- halls (L)
HALL_WEST = -39.2
BAGGAGE = [
    (HALL_WEST, 14.3), (-31.3, 14.3), (-31.3, 23.5), (-22.2, 23.5), (-22.2, 51.7), (6.4, 51.7), (6.4, 151.9), (HALL_WEST, 151.9),
]  # fmt: skip
BAGGAGE_TOP, BAGGAGE_DECK, SUNK, SUNK_FLOOR, SUNK_BAR = 8.75, 8.25, ((-30.4, -12.6), (142.7, 151.4)), 5.65, ((-21.95, -21.45), 8.20)
BAR_FALL = 0.25  # over its last metre the bar falls toward the hall's wall, so that nothing level lies close behind that (S)
TICKETING = [(HALL_WEST, -142.2), (-11.7, -142.2), (-11.7, -68.5), (-31.3, -68.5), (-31.3, -4.3), (HALL_WEST, -4.3)]
TICKETING_TOP, TICKETING_DECK = 8.80, 8.27
BRIDGE_END, BRIDGE_END_TOP, BRIDGE_END_DECK = ((HALL_WEST, -31.3), (-4.3, 14.3)), 9.50, (9.47, 9.25)  # L, read: it meets the baggage hall at 14.3
PYRAMID_U, PYRAMIDS = -17.4, (56, 64.9, 74, 83, 92.2, 101.5, 110.7, 119.8, 129)
UPSTAND, UPSTAND_TOP, GLASS_WIDE, TIP = 4.6, 9.00, 4.4, 10.70
BAR, BAR_PROUD, BAR_SINK = 0.10, 0.03, 0.04

# ---------------------------------------------------------------- flat roofs, courts and links (L; lower storey M)
NORTH_ROOF, NORTH_TOP, NORTH_DECK = [(-3.7, 23.5), (38.0, 23.5), (38.0, 51.6), (6.4, 51.6), (6.4, 51.7), (-3.7, 51.7)], 8.55, 8.17
NORTH_COURT, COURT_EDGE = ((-3.4, 15.3), (23.7, 33.0)), 7.40  # L, read: toward the caps the court has only a low edge
COURT_UNITS, COURT_UNIT_TOP = (((-0.8, 3.0), (25.0, 31.5)), ((6.8, 13.4), (26.5, 30.0))), 5.1
SOUTH_ROOF, SOUTH_TOP = [(-12.7, -68.8), (5.4, -68.8), (5.4, -50.9), (38.0, -50.9), (38.0, -13.3), (-12.7, -13.3)], 8.95
SOUTH_DECK, SOUTH_FALL_U = (8.65, 8.34), (15.0, 23.0)  # L, read: 8.25 east of u 23, once the deck has fallen
SOUTH_COURT, SOUTH_COURT_FLOOR = ((-3.5, 3.5), (-48.6, -26.5)), 4.55
LINK_EAST, LINK_TOP = 42.6, 8.80
NORTH_LINK_U, NORTH_LINK_V, NORTH_LINK_DECK, NORTH_STAIR = 32.8, (51.6, 129.9), 8.28, (29.6, (108.5, 115.7))
SOUTH_LINK_U, SOUTH_LINK_V, SOUTH_LINK_DECK, SOUTH_STAIR = 32.55, (-111.4, -42.0), 8.30, (29.0, (-97.0, -89.9))
SOUTH_LINK_WIDENS = -50.9  # north of it the link begins at u 38
LEDGE, LEDGE_DEEP = 3.30, 0.30
LEDGE_SHADE, LEDGE_DARK = 1.2, 0.75  # how far down and how much the wall darkens under it, or the ledge is not seen (look guide, section 6)
NECKS = {"north": 114.1, "south": -102.9}  # from here to the link's end its east wall goes straight down
LINK_CELLS, LINK_CELL = (54, 62, 70, 81.3, 86, 94, 102), 1.0  # M, the fourth read again in the live frame
SLOTS, SLOT_WIDE, SLOT_H = (41.8, 40.4, 33.9), 0.75, (4.55, 6.35)
PANEL, PANEL_TONE, PASSAGE = (35.7, 38.0, 4.1, 6.2), 0.92, (33.5, 40.7, 3.1)
DOCK, DOCK_TOP = ((12.0, 32.6), (48.6, 51.6)), 3.55
LINK_UNITS, LINK_UNIT_H, LINK_UNIT_FOOT = (((36.7, 38.8), (-73.1, -64.5)), ((37.0, 39.0), (66.4, 75.1))), (9.0, 12.1), 0.2

# ---------------------------------------------------------------- low south block and what stands on the flat roofs (L)
LOW_BLOCK, LOW_TOP, LOW_DECK = [
    (-10.3, -176.0), (24.0, -176.0), (24.0, -109.7), (21.2, -109.7), (21.2, -50.9), (5.4, -50.9), (5.4, -68.8), (-11.7, -68.8), (-11.7, -143.0),
    (-10.3, -143.0),
], 5.50, 4.95  # fmt: skip
LOW_DOOR = (18.4, 22.4, 3.0)  # M
LOW_BOXES = (  # u, v, top
    ((7.2, 10.8), (-74.0, -70.6), 6.95), ((7.2, 10.8), (-78.4, -74.0), 8.20), ((6.5, 11.0), (-83.8, -80.8), 6.95),
    ((11.0, 15.2), (-83.8, -80.8), 8.25), ((6.5, 11.0), (-94.0, -90.6), 7.30), ((11.0, 15.4), (-94.0, -90.6), 8.85),
    ((-4.6, 0.5), (-113.3, -109.5), 7.75), ((2.6, 7.5), (-147.4, -145.0), 7.40), ((7.5, 11.1), (-148.7, -144.6), 7.90),
)  # fmt: skip
LOW_WHITE_BOX = (-0.8, 4.2), (-137.6, -128.0), 8.95  # as light as the ducts (N, 2024)
LOW_DUCTS = (  # white, as light as the hall's roof (N, 2022 and 2024)
    ([(-2.5, -84.0), (6.5, -84.0), (6.5, -81.2), (0.2, -81.2), (0.2, -69.0), (-2.5, -69.0)], 6.45),
    ([(-8.3, -95.4), (-3.0, -95.4), (-3.0, -93.2), (6.5, -93.2), (6.5, -91.0), (-3.0, -91.0), (-3.0, -92.5), (-8.3, -92.5)], 7.00),
    ([(12.2, -132.0), (14.3, -132.0), (14.3, -112.0), (18.4, -112.0), (18.4, -134.4), (20.3, -134.4), (20.3, -112.0), (20.4, -112.0),
      (20.4, -110.0), (0.5, -110.0), (0.5, -112.0), (12.2, -112.0)], 6.70),
    ([(1.5, -128.0), (3.4, -128.0), (3.4, -115.3), (-11.7, -115.3), (-11.7, -117.0), (1.5, -117.0)], 6.90),
    ([(-2.8, -134.0), (-1.0, -134.0), (-1.0, -118.7), (-11.7, -118.7), (-11.7, -120.5), (-2.8, -120.5)], 6.90),
)  # fmt: skip
LOW_ROUNDS, LOW_ROUND_TOP = (((17.9, -138.1), 1.9), ((16.0, -108.5), 1.9), ((18.8, -108.5), 1.9), ((21.5, -162.3), 2.4)), 7.40
ROOF_BOXES = (  # u, v, top
    ((0.6, 3.2), (40.0, 43.4), 9.45), ((0.6, 3.2), (43.8, 47.3), 9.45), ((-8.6, -4.9), (-62.4, -59.1), 9.75), ((-10.9, -9.5), (-68.8, -47.0), 9.45),
    ((-10.9, -9.5), (-71.4, -68.8), 8.60),  # the same duct past the roof's edge: L, read; it is taken to run down to the low block (S)
)  # fmt: skip
RED_DUCT = ((-3.4, -1.5), (42.0, 51.5), 9.55)
HALL_DUCTS = (  # L, read: within the brief's outer sides, two arms with a gap and a slanting end; the arms come down on the low block's ducts
    ([(-17.0, -120.3), (-8.5, -120.3), (-8.5, -118.3), (-15.0, -118.3), (-15.0, -117.3), (-8.5, -117.3), (-8.5, -115.2), (-17.0, -115.2)], 10.45),
    ([(-22.0, -121.1), (-20.2, -121.1), (-18.5, -123.3), (-13.0, -123.3), (-13.0, -120.3), (-17.0, -120.3), (-18.0, -119.3), (-22.0, -119.3)], 10.60),
)  # fmt: skip

# ---------------------------------------------------------------- eaves and their brackets (L; fascia's foot M)
SOFFIT, FASCIA_IN, SOFFIT_RISE = 4.80, 0.5, 0.1
BAGGAGE_EAVE = (  # at the wall: place and top; at the edge: place and top
    ((HALL_WEST, 14.3), 8.00, (-45.1, 14.3), 5.78), ((HALL_WEST, 151.9), 8.00, (-45.1, 158.4), 5.78),
    ((6.4, 151.9), 8.05, (12.4, 158.4), 5.85), ((6.4, 142.2), 8.05, (12.4, 142.2), 5.85),
)  # fmt: skip
TICKETING_EAVE = (  # from the end of the glass wall round the corner
    ((-15.5, -142.2), 8.10, (-15.5, -148.6), 5.87), ((HALL_WEST, -142.2), 8.35, (-45.1, -148.6), 6.00),
    ((HALL_WEST, -142.15), 8.35, (-45.1, -142.15), 6.15),
)  # fmt: skip
EAST_EAVE_V, EAST_EAVE = (51.6, 142.2), ((6.35, 6.50), (11.3, 4.65), 0.6)
BAY, BAYS = 9.14, 14
BRACKET_H, BRACKET_WIDE, BRACKET_OUT = (4.55, 6.15), (0.5, 0.8), (0.4, 0.9)  # at foot and head
BRACKET_BACK = 0.65, 1.1  # how far they run back from the edge, at foot and head (S)
WEST_BRACKETS = [151.5, *(142.5 - BAY * k for k in range(BAYS + 1))]  # L, read: the row runs on to the corner, whose tip has none
NORTH_BRACKETS, EAST_BRACKETS = (-38.7, -30.7, -21.5, -12.5, -3.3, 5.9), (142.6, 151.5)  # L, read; the live frame shows the one at 5.9
SOUTH_BRACKETS = (-32.1, -22.3)  # L, read: S and 1.1 m off in the brief
PARAPET_TOP, PARAPET_FOOT, PARAPET_WIDE, PARAPET_DEEP = 9.05, 7.60, (0.5, 0.7), (0.45, 0.6)  # wide and deep at foot and head

# ---------------------------------------------------------------- baggage hall's kerb wall (F, photo of May 2024) and east doors (S)
KERB_CELLS, KERB_CELL_WIDE, STONE_TOP, OPENING_TOP = "..wdwwdwwdwwd.", 5.5, 1.0, 3.4  # one letter a bay from the south: blank, window, door
PIER_WIDE, PIER_PROUD, PIER_TOP = 0.7, 0.3, 3.0
FIN_WIDE = 0.4
FIN = ((-SINK, 2.65), (4.7, 3.95), (4.7, 4.90), (-SINK, 4.90))  # how far before the wall, height; read: it ends in a block near the fascia
STRIP_WIDE, STRIP_FOOT, STRIP_IN = 0.4, 4.10, 1.2  # the teal strip: 1.2 m behind the fascia's foot
EAST_DOORS, EAST_DOOR = [58 + 8.8 * k for k in range(10)], (4.0, 3.4)
PAVEMENT, PAVEMENT_IN, PAVEMENT_FALL = 0.15, 0.3, 0.006  # over the ground; behind the fascia's foot; fall a metre outward (S)

# ---------------------------------------------------------------- kerb canopy (L; columns, arms and lamps F, read in the architect's photos)
CANOPY_U, CANOPY_V, CANOPY_TOP, CANOPY_THICK = (-55.0, -45.1), (-144.7, -10.5), (5.30, 7.05), 0.5
COLUMN_LINES, LINE_U = [-13.5 - BAY * k for k in range(BAYS + 1)], -49.3  # read: 5.0 m before the glass wall, not 6.1
STONE_FOOT, STONE_FOOT_TOP = (1.2, 1.0), 0.65  # along u and v; over the ground
STONE_HALF, STONE_OUT, STONE_IN, STONE_HEAD = (0.55, 0.45), (0.42, 0.36), 0.09, 4.5  # read: two tapered slabs, with steel in the gap between them
STEEL = (0.38, 0.10)
ARM_WIDE = 0.25
ARM = (
    (-54.6, 4.72), (LINE_U - 0.42, 4.62), (LINE_U - 0.42, 4.45), (LINE_U, 4.28), (LINE_U + 0.42, 4.45), (LINE_U + 0.42, 5.10), (-45.6, None),
    (-54.6, None),
)  # fmt: skip
LAMP, LAMP_FOOT = (0.3, 0.2, 0.2), 3.50  # along u, out and high; read: on the north and south faces, 3.6 m up, not on the road side at 2.9
STRUT = 0.2

# ---------------------------------------------------------------- ticketing hall's kerb wall (F, read in two solved photos)
GLASS_U, GLASS_H, PANEL_EDGE = -44.3, (0.45, 4.50), (-45.0, 6.10)
GLASS_WALL_V = (-142.16, -3.6)
STONE_U, FROSTED_U, STONE_BLOCK_TOP, FROSTED_TOP, CAP_STRIP = -47.9, -46.8, 4.20, 3.95, 0.12
STONE_BLOCKS = ((-15.6, -8.95), (-67.2, -60.6), (-142.12, -136.6))
FROSTED_BLOCKS = ((-20.9, -15.6), (-81.5, -67.2), (-136.6, -132.5))
FROSTED_PANE, FROSTED_BAR, FRAME_WIDE = 1.5, 2.55, 0.08  # F, read in the architect's front view
PORTAL_BAYS = (1, 4, 8, 12)  # counted from the north
PORTAL_HALF, PORTAL_TOP, OPENING_HALF, OPENING_HEAD = (4.0, 3.8), 3.3, 3.3, 2.5  # half its width at the ground and at the top
PORTAL_OUT, DOOR_U = (1.5, 0.9), -44.9  # it leans back
SHELTER, SHELTER_H, SHELTER_POST = ((-34.8, -23.0), (-153.3, -148.6)), (2.65, 2.85), 0.15

# ---------------------------------------------------------------- bridge, lobby and lift tower (L; heights F and M, read in two solved photos)
BRIDGE = [
    (-86.6, 2.3), (-53.9, 2.3), (-48.2, -3.6), (HALL_WEST, -3.6), (HALL_WEST, 14.3), (-48.6, 14.3), (-53.9, 9.0), (-86.6, 9.0),
]  # fmt: skip
BRIDGE_TOP, BRIDGE_DECK, BRIDGE_BOX = 10.35, 10.08, ((-41.6, -38.8), (3.0, 7.3), 11.6)
BRIDGE_FOOT, HEAD_FOOT, HEAD_U = 5.30, SOFFIT, -53.9  # read: the head reaches 0.5 m lower than the bridge
LEVEL_LINES, LINE_HIGH, LINE_TONE = (5.67, 9.92), 0.06, 0.6  # read: the upper one is at 9.95, not 9.4
BRIDGE_GLASS, BRIDGE_GLASS_H, GLASS_IN = (-84, -54.3), (6.70, 9.20), 0.15
SPLAY_GLASS = (-3.31, 2.01), (9.28, 14.02)  # read: it leaves 0.3 to 0.55 m at its ends
BRIDGE_POSTS, POST_WIDE, POST_FOOT = [(u, v) for u in (-54.2, -71.0) for v in (2.65, 8.65)], 0.6, (0.8, 1.1)  # read: half as wide as in the brief
LOBBY_U = -48.0  # read: 48.0 to 48.3 in both photos, not -46.0
LOBBY_CELLS = ((-2.2, 1.1, SKIRT, 4.70), (4.0, 7.4, 1.0, 4.40), (10.4, 12.6, SKIRT, 4.55))  # read: door, window, door
BULKHEAD = [(LOBBY_U, 9.6), (-50.4, 9.6), (-51.0, 8.6), (-51.0, 2.4), (-50.4, 1.4), (LOBBY_U, 1.4)]  # read, 0.7 m
BULKHEAD_FOOT = 4.35
LIFT, LIFT_LEAN, LIFT_BLUE_TOP = ((-48.3, -44.9), (-6.7, -3.55)), 0.9, 10.40  # its south face leans: the west one is wider at the ground (M, read)
CORNICE, CORNICE_OUT, LANTERN_IN, LIFT_ROOF = 0.3, 0.15, 0.15, 0.35  # the plan is the roof's own edge (L, read), right over the shaft's faces
LIFT_TOP = (12.5, 12.0)  # south-west and north-east corner
LIFT_LINK, LIFT_LINK_TOP, LIFT_LINK_GLASS = ((-48.0, -44.24), (-8.95, -7.3)), 3.90, (-8.85, -7.75)
LIFT_WALL = [(-48.55, -8.4), (-47.95, -8.4), (-47.95, -8.15), (-48.25, -8.15), (-48.25, -3.65), (-48.55, -3.65)]
LIFT_WALL_TOP = (1.5, 2.3)  # south and north

# ---------------------------------------------------------------- materials (brief, "Materials")
MATERIALS = {  # the lightest colour it carries, roughness, reflection, tint of the reflection
    "roof_matt": ("#DDDBD7", 0.90, 1, 1), "tan": ("#CFC8B6", 0.88, 1, 1), "apron_wall": ("#BAB09C", 0.88, 1, 1),
    "grey_panel": ("#B9BDBF", 0.55, 1, 1), "dark_glass": ("#2A3338", 0.15, 0.3, 7.667), "pyramid_glass": ("#3A5556", 0.15, 0.3, 7.667),
    "eave_metal": ("#9A9A9D", 0.85, 1, 1), "dark_gap": ("#3A3C3E", 0.90, 1, 1), "lift_blue": ("#2A5488", 0.45, 1, 1),
    "kerb_lit": ("#CFC8B6", 0.88, 1, 1), "stone": ("#A9A096", 0.90, 1, 1), "lantern": ("#B9BDBF", 0.40, 1, 1),
}  # fmt: skip
TAN, FASCIA, CONCRETE, PALE_METAL = "#BAB09C", "#5F5C58", "#A29E97", "#B4B6B5"  # the last F: aluminium of portals and glass frames
DARK_CONCRETE = "#7F7B76"  # the columns' feet, darker than their stone (F, the architect's photos)
PLAIN_METAL, COLD_METAL, EAVE_SEAM = "#918F8B", "#8A8889", 105.0  # the second: the eaves north of the seam (F, photo of spring 2024)
# Baggage hall's eaves south of the seam (F, the same photo), ticketing hall's, which were renewed (N, 2024), and the canopy's edge (F, two photos)
TAUPE_METAL, NEW_METAL, DARK_METAL = "#988F80", "#99999B", "#6E6C69"
COLUMN_STONE = np.array([0.66, 0.61, 0.58])  # the columns' darker, slightly browner stone beside the blocks' (F, two of the architect's photos)
BRIGHT_ROOF = ((-37.0, -4.0), (52.0, EAVE_SEAM))  # the baggage hall's whiter middle (N)
LOW_MIDDLE = ((-10.0, 6.0), (-135.0, -70.0))  # and the low block's (N)
ROOFS = {  # N
    "hall": "#DDDBD7", "cream": "#D2CFC5", "low middle": "#D8D7D3", "caps": "#C3C3C3", "links": "#BFBFBE", "low": "#B8BCBB",
    "block": "#B1B8BA", "collar": "#B4BEC1", "canopy": "#B5B2AD",
    "sunk": "#A4A9AA", "pavement": "#A9A7A1", "duct": "#8A9094", "red": "#7D6A68", "white": "#C9CACA",
}  # fmt: skip
UP, DOWN = (0.0, 0.0, 1.0), (0.0, 0.0, -1.0)


# ---------------------------------------------------------------- night (brief, "Night"), linear
WARM, NEUTRAL, COOL = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64]), np.array([0.82, 0.88, 1.0])
SOFT = np.array([1.0, 0.93, 0.85])  # weak lamp light: the app's tone curve makes a tint under 0.08 far stronger (look guide, section 3)
APRON_LIGHT, GREY_LIGHT = (0.050, 0.0472, 0.0425), (0.048, 0.0467, 0.044)  # read in the app: 0.071 left the windows' foot darker than the wall
LANTERN_LIGHT = 0.70 * COOL
FALL = 0.65  # a pane's light at its foot beside that at its head
SPOT, SOFFIT_DIM, SPOT_WIDE = 0.35, 0.10, 1.5  # lamps under the eaves: level, level between them, width in metres
WALL_LIGHT, CANOPY_LIGHT, CANOPY_EDGE, LAMP_LIGHT, DIM = (0.06, 0.25), 0.15, (0.3, 0.70), 0.80, 0.06

# ---------------------------------------------------------------- pictures, all drawn here
SILL_DARK, HEAD_DARK, GLASS_BAR, PALE_BAR, FROST = "#1B2226", "#2A3338", "#7F858A", "#B9BDBF", "#7F8C87"
DARK_BAR = "#565E66"  # bridge, lobby and baggage hall: a quarter of the light of the wall beside them (F, photo of May 2024)
SHEET, UP_A_METRE, GUTTER, SPARE, BAR_WIDE = 1024, 48, 12, 38, 0.08


class Strip(NamedTuple):
    """One kind of glass on the sheet: its height and how many metres of it lie side by side, the panes in that width, the heights of its
    level bars over its foot, the bars' colour, and its light at night. A frosted one is plain and even."""

    high: float
    wide: float
    panes: int
    levels: tuple
    bars: str
    light: np.ndarray
    frosted: bool = False

    @property
    def pixels(self):
        return round(self.high * UP_A_METRE)


HALL_PANE, DOOR_LEAVES, BRIDGE_PANE, KERB_PANE = BAY / 6, 8, 1.9, 1.1  # F, read: six panes a bay in the ticketing hall; F; F; S
STRIPS = {  # from the sheet's foot up. The first has the spare rows over it, which keep the brighter ones off it in the small sizes
    "front": Strip(WINDOW_H[1] - WINDOW_H[0], 2 * WINDOW_WIDE, 10, (2.02, 4.03), GLASS_BAR, 0.25 * NEUTRAL),
    "bridge": Strip(2.5, 8 * BRIDGE_PANE, 8, (0.83, 1.67), DARK_BAR, 0.55 * WARM),
    "kerb": Strip(3.4, 14 * KERB_PANE, 14, (1.0, 2.2), DARK_BAR, 0.40 * WARM),
    "doors": Strip(OPENING_HEAD, 4 * OPENING_HALF, 2 * DOOR_LEAVES, (), PALE_BAR, 0.60 * NEUTRAL),
    "hall": Strip(GLASS_H[1] - GLASS_H[0], 10 * HALL_PANE, 10, (1.05, 2.85), PALE_BAR, 0.60 * NEUTRAL),  # F: bars at 1.5 and 3.3 m
    "frosted": Strip(0.5, 4.0, 0, (), PALE_BAR, 0.45 * NEUTRAL, True),
}
LIGHT_SIZE, LIGHT_ROWS = (256, 512), {"soffit": 120, "wall": 64, "canopy": 120, "lamp": 16, "dim": 16, "none": 16}
JOINT_STEP, JOINT_SIDE, JOINT_WIDE, JOINT_TONE = 4.65, 4.95, 0.04, 0.88  # on the front, so that every second one falls in a pier; on the ends
COLUMN_FROM, SIDE_FROM = -41.9, 44.175  # one joint's place along the front and along the ends, whose corners then show none
JOINT_SIZE, JOINT_BANDS = (1024, 512), {"grey": (0.0, 0.125), "ribs": (0.17, 0.295), "blue": (0.34, 0.97)}  # bands of the joint picture, up it
PLANT_RIB, RIBS_ACROSS, RIB_TONE = 0.3, 16, 0.90
BLUE_PANEL, BLUE_ACROSS, BLUE_HIGH = (1.7, 1.15), 10, 10.4  # F, read in the photo of May 2024
SEAM, SEAMS, SEAM_HALF, SEAM_HIGH = 0.4, 4, 0.03, 0.015  # one rib each 0.4 m (brief)
STONE_TILE, STONE_PIXELS, STONE_JOINT = 2.0, 512, 0.006
STONES = ("#A9A096", "#9C958C", "#B9AF9F", "#AFABA7", "#928A81", "#B0A08B", "#A19E9C", "#BDB7AC")  # within 9 L* of the first (F)
rng = np.random.default_rng(691)


def neutral(level):
    """The light of a neutral lamp, nearly white where it is weak."""
    level = np.asarray(level, float)[..., None]
    return level * (SOFT + (NEUTRAL - SOFT) * np.clip((level - DIM) / 0.09, 0, 1))


def feet_of(parts, gutter, spare=0):
    """The first row of each part of a sheet, one over the other."""
    feet, low = {}, gutter // 2
    for name, pixels in parts.items():
        feet[name] = low
        low += pixels + gutter + (0 if len(feet) > 1 else spare)
    return feet


GLASS_FEET = feet_of({name: strip.pixels for name, strip in STRIPS.items()}, GUTTER, SPARE)
LIGHT_FEET = feet_of(LIGHT_ROWS, GUTTER)


def strip_v(name, part):
    """The place up the glass sheet of a point part way up a strip."""
    return (GLASS_FEET[name] + STRIPS[name].pixels * min(max(part, 0), 1)) / SHEET


def light_v(name, part):
    """The place up the picture of the kerb's light."""
    return (LIGHT_FEET[name] + LIGHT_ROWS[name] * min(max(part, 0), 1)) / LIGHT_SIZE[1]


def carried_on(picture, feet, rows):
    """A sheet whose empty rows go on with the nearest row of a strip."""
    full = np.concatenate([np.arange(feet[name], feet[name] + rows[name]) for name in feet])
    return picture[full[np.abs(np.arange(len(picture))[:, None] - full[None, :]).argmin(1)]]


def bars(size, places, wide, soft=1.2):
    """How much of the bars covers each pixel along one side of a picture that wraps there. All in pixels."""
    return np.max([textures.line(size, p, max(wide / 2 - soft / 2, 0), soft) for p in places], axis=0)


def draw_strip(strip):
    """One kind of glass: colour, darker at the foot, and light at night, which leaves the bars dark."""
    up = (np.arange(strip.pixels) + 0.5) / strip.pixels
    if strip.frosted:
        plain = np.ones((strip.pixels, SHEET, 3))
        return plain * rgb(FROST), plain * strip.light
    panes = np.repeat(np.arange(strip.panes), np.diff(np.round(np.linspace(0, SHEET, strip.panes + 1)).astype(int)))
    foot, head = rgb(SILL_DARK), rgb(HEAD_DARK)
    face = (foot + (head - foot) * up[:, None])[:, None, :] * (1 + 0.12 * (rng.random(strip.panes) - 0.5))[panes][None, :, None]
    level = (FALL + (1 - FALL) * up)[:, None] * (1 - 0.1 * rng.random(strip.panes) * (np.arange(strip.panes) > 0))[panes][None, :]
    level = level / (1 if strip is STRIPS["front"] else (1 + FALL) / 2)  # the front's level is the one at its head, the others' the middle one
    frame = bars(SHEET, [SHEET * k / strip.panes for k in range(strip.panes)], BAR_WIDE * SHEET / strip.wide)[None, :] * np.ones((strip.pixels, 1))
    for h in strip.levels:
        frame = np.maximum(frame, np.clip(BAR_WIDE * UP_A_METRE / 2 + 0.5 - np.abs(up * strip.pixels - h * UP_A_METRE), 0, 1)[:, None])
    return textures.blend(face, rgb(strip.bars), frame), (level * (1 - frame))[..., None] * strip.light


def draw_glass():
    """The glass sheet: colour, and light at night at half the size."""
    colour, glow = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET, 3))
    for name, strip in STRIPS.items():
        rows = slice(GLASS_FEET[name], GLASS_FEET[name] + strip.pixels)
        colour[rows], glow[rows] = draw_strip(strip)
    colour, glow = (carried_on(p, GLASS_FEET, {name: strip.pixels for name, strip in STRIPS.items()}) for p in (colour, glow))
    return colour, (glow[0::2, 0::2] + glow[1::2, 0::2] + glow[0::2, 1::2] + glow[1::2, 1::2]) / 4


def draw_kerb_light():
    """What kerb_lit gives off at night: one bay of the eaves' soffit with its lamp, the wall under it, the canopy's underside, and plain spots."""
    (wide, high), up = LIGHT_SIZE, {name: (np.arange(rows) + 0.5) / rows for name, rows in LIGHT_ROWS.items()}
    along = (np.arange(wide) + 0.5) / wide
    away = np.hypot((along[None, :] - 0.5) * BAY, (up["soffit"][:, None] - 0.5) * EAVE_DEEP)
    from_edge = up["canopy"] * (CANOPY_U[1] - CANOPY_U[0])
    levels = {
        "soffit": SOFFIT_DIM + (SPOT - SOFFIT_DIM) * np.exp(-math.log(2) * (2 * away / SPOT_WIDE) ** 2),
        "wall": (WALL_LIGHT[0] + (WALL_LIGHT[1] - WALL_LIGHT[0]) * up["wall"] ** 1.5)[:, None],
        "canopy": (CANOPY_LIGHT + (CANOPY_EDGE[1] - CANOPY_LIGHT) * np.clip((CANOPY_EDGE[0] - from_edge) / 0.08 + 0.5, 0, 1))[:, None],
        "dim": np.full((1, 1), DIM), "none": np.zeros((1, 1)),
    }  # fmt: skip
    glow = np.zeros((high, wide, 3))
    for name, first in LIGHT_FEET.items():
        glow[first : first + LIGHT_ROWS[name]] = LAMP_LIGHT * WARM if name == "lamp" else neutral(levels[name])
    return carried_on(glow, LIGHT_FEET, LIGHT_ROWS)


def draw_joints():
    """Greys that a material's colour multiplies, in bands: two panels of the block's front, the ribs of the plant boxes, and the lift tower's
    panels from the ground to their top. The first panel is pure white, and its middle is the plain spot of every material."""
    (wide, high), face = JOINT_SIZE, np.ones((JOINT_SIZE[1], JOINT_SIZE[0], 3))
    rows = {name: slice(round(low * high), round(top * high)) for name, (low, top) in JOINT_BANDS.items()}
    line = bars(wide, (0, wide / 2), JOINT_WIDE * wide / 2 / JOINT_STEP)
    face[: rows["grey"].stop + 10] *= (1 - 0.01 * (np.arange(wide) >= wide / 2))[None, :, None]
    face[: rows["grey"].stop + 10] *= 1 - (1 - JOINT_TONE) * line[None, :, None]
    ribs = 0.5 + 0.5 * np.cos(2 * np.pi * (np.arange(wide) + 0.5) / wide * RIBS_ACROSS)
    face[rows["grey"].stop + 10 : rows["ribs"].stop + 10] *= 1 - (1 - RIB_TONE) * np.clip(2 * ribs - 1, 0, 1)[None, :, None]
    blue = rows["blue"]
    upright = bars(wide, [wide * k / BLUE_ACROSS for k in range(BLUE_ACROSS)], 1.6)
    metres = (np.arange(blue.stop - blue.start) + 0.5) / (blue.stop - blue.start) * BLUE_HIGH
    level = np.clip(1.3 - np.abs(metres[:, None] - BLUE_PANEL[1] * np.arange(1, 9)).min(1) * (blue.stop - blue.start) / BLUE_HIGH, 0, 1)
    face[blue] *= 1 - (1 - 0.8) * np.maximum(upright[None, :], level[:, None])[..., None]
    return face


def draw_seams():
    """Raised seams of a metal roof, as a normal map: flat between them."""
    wide, metres = 256, SEAM * SEAMS
    x = (np.arange(wide) + 0.5) / wide * metres
    off = np.abs((x + SEAM / 2) % SEAM - SEAM / 2)
    relief = SEAM_HIGH * (0.5 + 0.5 * np.cos(np.pi * np.clip(off / SEAM_HALF, 0, 1)))
    return textures.normal_map(np.tile(relief, (16, 1)), metres, 0.1)


def draw_stone():
    """Ledge stone in courses of different heights, each of stones of different lengths. It wraps both ways."""
    size, scale = STONE_PIXELS, STONE_PIXELS / STONE_TILE
    face, joint = np.zeros((size, size, 3)), to_srgb(0.72 * to_linear(rgb(STONES[4])))
    cuts = np.cumsum(rng.uniform(0.07, 0.15, 18))
    tops = np.round(cuts / cuts[-1] * size).astype(int)
    for low, top in zip([0, *tops[:-1]], tops):
        ends = np.cumsum(rng.uniform(0.25, 0.75, 4))
        ends = np.round(ends / ends[-1] * size).astype(int)
        row, last = np.zeros((size, 3)), None
        for start, end in zip([0, *ends[:-1]], ends):
            last = rng.choice([k for k in range(len(STONES)) if k != last])
            row[start:end] = np.clip(rgb(STONES[last]) * rng.uniform(0.97, 1.03), 0, 1)
        lines = bars(size, ends, STONE_JOINT * scale)
        level = bars(size, (low, top), STONE_JOINT * scale)[low:top]
        shift = int(rng.integers(size))
        course, joints = np.tile(np.roll(row, shift, 0), (top - low, 1, 1)), np.maximum(np.roll(lines, shift)[None, :], level[:, None])
        face[low:top] = textures.blend(course, joint, joints)
    return face


PICTURED = ("grey_panel", "tan", "lift_blue", "dark_glass", "eave_metal", "stone", "kerb_lit")  # the materials that read a picture


def make_materials(broken):
    much = 2.0 if "light" in broken else 1.0
    glass, glass_light = draw_glass()
    glass_light = textures.image("glass_light", to_srgb(np.minimum(much * glass_light, 1)))
    joints = {"base": textures.image("joints", draw_joints())}
    pictures = {
        **dict.fromkeys(("grey_panel", "tan", "lift_blue"), joints),
        "dark_glass": {"base": textures.image("glass", glass), "glow_image": glass_light},
        "eave_metal": {"normal": textures.image("seams", draw_seams(), data=True)}, "stone": {"base": textures.image("stone", draw_stone())},
        "kerb_lit": {"glow_image": textures.image("kerb_light", to_srgb(draw_kerb_light()))},
        "apron_wall": {"glow": much * np.array(APRON_LIGHT)}, "lantern": {"glow": LANTERN_LIGHT},
    }  # fmt: skip
    pictures["grey_panel"] = joints | {"glow": GREY_LIGHT}
    if "light" in broken:
        pictures["roof_matt"] = {"glow": (0.05, 0.05, 0.05)}
    made = {}
    for name, (colour, rough, shine, tint) in MATERIALS.items():
        colour = "#FFFFFF" if name in ("dark_glass", "stone") else colour  # their pictures hold the colours themselves
        made[name] = textures.material(name, colour, rough, reflection=shine, tint=(tint,) * 3, **pictures.get(name, {}))
    return made


# Each of these gives the place on a picture for a corner of a face, from the face's own normal and its middle.
def spot(u, v):
    return lambda *_: (u, v)


def along(p, flat):
    """How far a corner lies along its wall: v, or u where the wall faces north or south."""
    return p[1] if abs(flat[0]) > abs(flat[1]) - 1e-6 else p[0]


def glazed(name, start, foot, across=1.0, up=1.0):
    """Glass from the sheet that begins at a place along its wall and at a height. across and up stretch it to fit."""
    strip = STRIPS[name]
    return lambda p, flat, _: ((along(p, flat) - start) * across / strip.wide, strip_v(name, (p[2] - foot) * up / strip.high))


def band_v(name, part=0.5):
    low, high = JOINT_BANDS[name]
    return low + (high - low) * min(max(part, 0), 1)


PLAIN = 0.25, band_v("grey")


def jointed(p, flat, _):
    """The upright joints of the block's front part, on its upright faces."""
    if abs(flat[2]) > 0.5:
        return PLAIN
    front = abs(flat[0]) > 0.5
    return ((p[1] - COLUMN_FROM) / 2 / JOINT_STEP if front else (p[0] - SIDE_FROM) / 2 / JOINT_SIDE), band_v("grey")


def plant_ribs(p, flat, _):
    return PLAIN if abs(flat[2]) > 0.5 else (along(p, flat) / PLANT_RIB / RIBS_ACROSS, band_v("ribs"))


def blue_panels(p, flat, _):
    return (along(p, flat) - LIFT[int(abs(flat[0]) > 0.5)][0]) / BLUE_PANEL[0] / BLUE_ACROSS, band_v("blue", p[2] / BLUE_HIGH)


def seamed(p, flat, _):
    """Seams that run up a slope."""
    return along(p, flat) / SEAM / SEAMS, p[2] / SEAM / SEAMS


def stony(p, flat, _):
    return (p[0], p[1]) if abs(flat[2]) > 0.7 else (along(p, flat) / STONE_TILE, p[2] / STONE_TILE)


EAVE_DEEP = 5.4  # from the hall's wall to the fascia's foot
LAMP_ROWS = (  # the lamps under the eaves: 0 for a wall along v, the wall's place and its way out; one bracket's place, and from one to the next
    (0, HALL_WEST, -1, 142.5, BAY), (1, 151.9, 1, -38.7, 8.92), (0, 6.4, 1, 142.6, 8.9), (1, -142.2, -1, -32.1, 9.8),
)  # fmt: skip


def under_eave(p, _, centre):
    """The soffit's light: one lamp between two brackets, in the middle of the depth."""
    axis, line, way, first, step = max(LAMP_ROWS, key=lambda row: row[2] * (centre[row[0]] - row[1]))
    return (p[1 - axis] - first) / step, light_v("soffit", way * (p[axis] - line) / EAVE_DEEP)


def under_canopy(p, *_):
    return 0.5, light_v("canopy", (p[0] - CANOPY_U[0]) / (CANOPY_U[1] - CANOPY_U[0]))


def lit_wall(p, *_):
    return 0.5, light_v("wall", (p[2] - STONE_TOP) / (SOFFIT - STONE_TOP))


DRAWN = {  # where a material's faces lie on its picture unless their look says otherwise; dark_glass always says
    **dict.fromkeys(("grey_panel", "tan", "lift_blue"), spot(*PLAIN)), "eave_metal": spot(0.5 / SEAMS, 0.5), "stone": stony,
    "kerb_lit": spot(0.5, light_v("dim", 0.5)),
}  # fmt: skip


# ================================================================ faces
class Look(NamedTuple):
    """What a face looks like: its material, how light it is beside the material's colour, and its normals.

    normal is None for a flat face, or a function of a corner and the middle of the face. tone is one number, a linear red, green and
    blue, or a function of a corner that gives one number. drawn gives the place on the material's picture for a corner, the face's normal and
    its middle.
    """

    material: str
    tone: object = 1.0
    normal: object = None
    drawn: object = None


def level(*_):
    """The normal of a roof that falls too little to be shaded for it."""
    return UP


def painted(material, colour, normal=None, drawn=None):
    return Look(material, to_linear(rgb(colour)) / to_linear(rgb(MATERIALS[material][0])), normal, drawn)


def roofing(name):
    return painted("roof_matt", ROOFS[name], level)


CREAM, TAN_WALL, APRON_WALL, GREY = Look("tan"), painted("tan", TAN), Look("apron_wall"), Look("grey_panel", 1.0, None, jointed)
RIBBED_CREAM, DARK = Look("tan", 1.0, None, plant_ribs), Look("dark_gap")
METAL, CANOPY_RIM, FASCIA_RIBS = painted("eave_metal", PLAIN_METAL), painted("eave_metal", DARK_METAL), painted("eave_metal", FASCIA, None, seamed)
METAL_ROOF, COLD_ROOF, NEW_ROOF = (painted("eave_metal", colour, None, seamed) for colour in (TAUPE_METAL, COLD_METAL, NEW_METAL))
KERB_TAN, STONE, PLAIN_FOOT, COLUMN_FOOT = painted("kerb_lit", TAN), Look("stone"), painted("tan", CONCRETE), painted("tan", DARK_CONCRETE)
FRAME, KERB_WALL = painted("kerb_lit", PALE_METAL), Look("kerb_lit", 1.0, None, lit_wall)
EAVE_SOFFIT, CANOPY_SOFFIT = Look("kerb_lit", 1.0, None, under_eave), Look("kerb_lit", 1.0, None, under_canopy)
UNLIT_SOFFIT, LAMP_BOX = (Look("kerb_lit", 1.0, None, spot(0.5, light_v(name, 0.5))) for name in ("none", "lamp"))
FROSTED = Look("dark_glass", 1.0, None, spot(0.5, strip_v("frosted", 0.5)))
SLOT_GLASS = Look("dark_glass", 1.0, None, spot(0.5 / STRIPS["kerb"].panes, strip_v("kerb", 0.47)))  # one pane, between its bars
UNDER_LEDGE = Look("apron_wall", lambda p: float(np.interp(p[2], (LEDGE - LEDGE_SHADE, LEDGE), (1.0, LEDGE_DARK))))
EVERYWHERE = (-999.0, 999.0)  # a cell as long as its wall
PLACES, NEAR = 4, 1.2e-4  # corners are kept to 0.1 mm; a corner this near to an edge lies on it


class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it."""

    def __init__(self, name):
        self.name, self.part, self.faces, self.tally = name, name, [], Counter()

    def add(self, corners, what, out):
        """out is a rough outward direction."""
        rings, out = [np.round(np.asarray(corners, float), PLACES)], np.asarray(out, float)
        if abs(out[2]) < 0.3:  # rows for the darkening at the ground
            for over in (0.0, 0.15, 0.30, 1.40):
                rings = [part for ring in rings for part in self._cut(ring, [p[2] - ground(p[1]) - over for p in ring])]
        self.faces += [(ring, what, out, self.part) for ring in rings]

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
        made = Solid(self.name)
        nodes = np.unique(np.concatenate([ring for ring, *_ in self.faces]), axis=0)
        for ring, what, out, part in self.faces:
            centre, kept = np.mean(ring, axis=0), self._filled(self._noded(ring, nodes), out)
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            flat = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            turned, flat = flat @ out < 0, normalised(flat * np.sign(flat @ out))
            upright = abs(out[2]) < 0.3
            self.tally[part] += len(kept)
            drawn = what.drawn or DRAWN[what.material] if what.material in PICTURED else None
            for corner in kept:
                corner = corner[::-1] if turned else corner
                normals = [flat if what.normal is None else what.normal(p, centre) for p in corner]
                own = [what.tone(p) if callable(what.tone) else what.tone for p in corner]
                tones = [tone * (ground_shade(p[2] - ground(p[1])) if upright else 1.0) for p, tone in zip(corner, own)]
                if np.max(tones) > 1 + 1e-6:
                    raise ValueError(f"{part}: a tone of {np.max(tones):.3f} on {what.material}: the file cuts a vertex colour at 1")
                made.face(corner, what.material, drawn and [drawn(p, flat, centre) for p in corner], normals, tones)
        return made


class Cell(NamedTuple):
    """A part of a wall that looks different: from and to along the wall, foot and head. A deep one is sunk, with its sides built."""

    start: float
    end: float
    foot: float
    head: float
    look: Look
    deep: float = 0.0


def wall(shell, ends, heights, looks):
    """An upright wall between two points seen from above. heights are its feet and its heads at both ends; looks is its outward
    direction, the cells in it, of which the last one wins, and its own look. Cells count along u or v, whichever way the wall runs."""
    (low, high), (out, cells, base) = heights, looks
    a, b = (np.asarray(p, float) for p in ends)
    axis = 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) + 1e-6 else 1  # at 45 degrees along v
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
    corners = [c for i, c in enumerate(corners) if math.dist(c, corners[i - 1]) > 1e-4]
    if len(corners) < 3:
        return
    out = np.array([*out[:2], 0.0])
    if k < 0 or not cells[k].deep:
        shell.add(corners, cells[k].look if k >= 0 else base, out)
        return
    middle, sunk = np.mean(corners, axis=0), [np.array(c) - cells[k].deep * out for c in corners]
    shell.add(sunk, cells[k].look, out)
    for i, c in enumerate(corners):  # the reveal faces the middle of the opening
        j = (i + 1) % len(corners)
        shell.add([c, corners[j], sunk[j], sunk[i]], base._replace(drawn=None), middle - (np.array(c) + corners[j]) / 2)


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def raised(outline, height):
    height = height if callable(height) else lambda u, v, h=height: h
    return [(*p, height(*p)) for p in outline]


def block(name, outline, low, high, looks):
    """A closed block over an outline, anticlockwise. low and high are heights or functions of u and v; looks is one, or (sides, top, foot)."""
    shell, (sides, top, under) = Shell(name), (looks, looks, looks) if isinstance(looks, Look) else looks
    base, lid = raised(outline, low), raised(outline, high)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        out = (base[j][1] - base[i][1], base[i][0] - base[j][0], 0)
        shell.add([base[i], base[j], lid[j], lid[i]], sides, normalised(out))
    shell.add(lid, top, UP)
    shell.add(base, under, DOWN)
    return shell.solid()


def profile(name, axis, reach, section, looks):
    """A section, anticlockwise with height up and u or v to the right, drawn along the other direction. looks is one, or one for each
    side of the section and a last one for both ends."""
    shell, looks = Shell(name), [looks] * (len(section) + 1) if isinstance(looks, Look) else looks
    at = lambda s, along: (along, *s) if axis == 0 else (s[0], along, s[1])
    for (s, t), look in zip(pairwise([*section, section[0]]), looks):
        out = (0, t[1] - s[1], s[0] - t[0]) if axis == 0 else (t[1] - s[1], 0, s[0] - t[0])
        shell.add([at(s, reach[0]), at(t, reach[0]), at(t, reach[1]), at(s, reach[1])], look, normalised(out))
    for along, way in zip(reach, (-1, 1)):
        shell.add([at(s, along) for s in section], looks[-1], (way, 0, 0) if axis == 0 else (0, way, 0))
    return shell.solid()


def stack(name, rings, bands, ends):
    """A closed shape between rings that lie one over the other, each anticlockwise from above with as many corners. bands holds a look
    for each step from ring to ring, with UP or DOWN after it where that step is a ledge; ends are the looks of the foot and the lid."""
    shell = Shell(name)
    for (one, two), (look, ledge) in zip(pairwise(rings), bands, strict=True):
        for i in range(len(one)):
            j = (i + 1) % len(one)
            out = ledge or normalised((one[j][1] - one[i][1], one[i][0] - one[j][0], 0.0))
            shell.add([one[i], one[j], two[j], two[i]], look, out)
    shell.add(rings[0], ends[0], DOWN)
    shell.add(rings[-1], ends[1], UP)
    return shell.solid()


def bar(name, ends, side, wide, look):
    """A straight bar with four sides between two points. side is the direction its width runs in; wide is (along side, across it)."""
    shell, (a, b) = Shell(name), (np.asarray(p, float) for p in ends)
    way = normalised(b - a)
    side = normalised(np.asarray(side, float) - way * (way @ side))
    over = np.cross(way, side)
    loop = [side * s * wide[0] / 2 + over * o * wide[1] / 2 for s, o in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for one, two in pairwise([*loop, loop[0]]):
        shell.add([a + one, a + two, b + two, b + one], look, one + two)
    shell.add([a + c for c in loop], look, -way)
    shell.add([b + c for c in loop], look, way)
    return shell.solid()


feet = count(1)


def foot():
    """How deep the next shape goes: the undersides of shapes that stand in each other do not lie in one plane."""
    return round(SKIRT + 0.03 * (1 + next(feet) % 52), 3)


def post(name, middle, wide, high, look):
    """A square column from under the ground. Its head slants, so that nothing level lies hidden in what it carries."""
    (u, v), half = middle, wide / 2
    return block(name, rectangle((u - half, u + half), (v - half, v + half)), foot(), lambda a, _: high + 0.35 * (u + half - a), look)


# ================================================================ the plan: all roofs and courts side by side
def beside(place_, segment):
    """How far a place lies from a straight edge, the larger of the two ways: so an edge has square corners all round it."""
    return max(max(min(a, b) - x, 0.0, x - max(a, b)) for x, a, b in zip(place_, *segment))


def on_outline(place_, outline):
    a, b = np.asarray(outline, float), np.asarray([*outline[1:], outline[0]], float)
    long = np.maximum(((b - a) ** 2).sum(1), 1e-12)
    along = np.clip(((np.asarray(place_) - a) * (b - a)).sum(1) / long, 0, 1)
    return bool((np.linalg.norm(a + along[:, None] * (b - a) - place_, axis=1) < 1e-3).any())


def nothing(*_):
    return ()


class Roof:
    """One roof or court. rims are the edges with a parapet, whose top is rim; the deck begins behind it at deck[0] and falls to deck[1].

    A deck height is a number or a function of u and v; lines are edges the plan is cut along because that function bends there.
    walls(out, middle) is the look of the walls down from it, cells(out, middle) what is in them. patch is a part of the roof with a look of
    its own: its outline and that look.
    bends are where its section bends, from its edge inward; past the last of them the deck is level.
    """

    def __init__(self, name, outline, deck, look, *, rim=0.0, rims=(), inner=None, walls=TAN_WALL, cells=nothing, lines=(), patch=((), None),
                 fall=FALL_LONG):
        self.name, self.outline, self.look, self.rim, self.rims, self.inner, self.cells = name, outline, look, rim, rims, inner, cells
        self.deck = [h if callable(h) else (lambda *_, h=h: h) for h in deck]
        self.walls = walls if callable(walls) else (lambda *_: walls)
        self.lines = [*lines, *pairwise([*outline, outline[0]]), *pairwise([*patch[0], *patch[0][:1]])]
        self.patch, self.fall, self.bends = patch, fall, (RIM_WIDE, DECK_FROM, DECK_FROM + fall)

    def off(self, u, v):
        """How far a place lies behind the nearest edge with a parapet."""
        return round(min((beside((u, v), rim) for rim in self.rims), default=99.0), 3)

    def top(self, u, v):
        off, edge = self.off(u, v), self.deck[0](u, v)
        if off < DECK_FROM:
            return float(np.interp(off, (RIM_WIDE, DECK_FROM), (self.rim, edge)))
        return edge + (self.deck[1](u, v) - edge) * min((off - DECK_FROM) / self.fall, 1)

    def covering(self, centre):
        """The look of a triangle of the roof."""
        look = self.patch[1] if self.patch[0] and inside(centre, self.patch[0]) else self.look
        if not RIM_WIDE < self.off(*centre) < DECK_FROM:
            return look
        return self.inner(centre) if self.inner else look._replace(normal=None)

    def rings(self, owns, grid):
        """The lines along which the section of the parapet and the deck bends, as far as the roof owns the places beside them."""
        found = []
        for rim, wide in ((rim, wide) for rim in self.rims for wide in self.bends):
            (u0, v0), (u1, v1) = np.min(rim, axis=0) - wide, np.max(rim, axis=0) + wide
            for axis, across, ends in ((0, v0, (u0, u1)), (0, v1, (u0, u1)), (1, u0, (v0, v1)), (1, u1, (v0, v1))):
                at = lambda x, axis=axis, across=across: (x, across) if axis == 0 else (across, x)
                near = {p[axis] + side * w for r in self.rims for p in r for w in self.bends for side in (-1, 1)} | set(grid[axis])
                stops = sorted({*ends, *(x for x in near if ends[0] < x < ends[1])})
                kept = [(a, b) for a, b in pairwise(stops) if self._is_ring(at((a + b) / 2), wide, owns)]
                found += [(at(a), at(b)) for a, b in joined(kept)]
        for end, way in ((end, way) for rim in self.rims for end in rim for way in ((-1, -1), (1, -1), (1, 1), (-1, 1))):
            a, b = (tuple(np.add(end, np.multiply(way, wide))) for wide in (RIM_WIDE, DECK_FROM))
            if self.off(*a) == RIM_WIDE and self.off(*b) == DECK_FROM and owns(np.mean((a, b), axis=0)):
                found.append((a, b))
        return found

    def _is_ring(self, middle, wide, owns):
        return abs(self.off(*middle) - wide) < 1e-3 and owns(middle)


def joined(pieces):
    """Pieces of one line, with those that touch made one."""
    long = []
    for a, b in pieces:
        if long and abs(long[-1][1] - a) < 1e-9:
            long[-1][1] = b
        else:
            long.append([a, b])
    return long


class Caps:
    """The middle hall's roof: square caps over a level valley. Each quarter of a cap is a ruled saddle, smooth in itself."""

    name, outline, cells = "caps", MIDDLE, staticmethod(nothing)

    def __init__(self, broken):
        self.plain, self.look = "caps" in broken, roofing("caps")._replace(normal=self._normal)
        self.lines = [*pairwise([*MIDDLE, MIDDLE[0]])]
        for (u, v), (west, east, south, north) in CAPS.items():
            reach = (u - west, min(u + east, CAP_CUT[0])), (v - south, min(v + north, CAP_CUT[1]))
            steps = [k / CAP_CELLS for k in range(CAP_CELLS + 1)]
            across = {u - west * k for k in steps} | {u + east * k for k in steps if u + east * k <= CAP_CUT[0]}
            up = {v - south * k for k in steps} | {v + north * k for k in steps if v + north * k <= CAP_CUT[1]}
            self.lines += [((x, reach[1][0]), (x, reach[1][1])) for x in sorted(across)]
            self.lines += [((reach[0][0], y), (reach[0][1], y)) for y in sorted(up)]

    @staticmethod
    def rings(*_):
        return []

    @staticmethod
    def _cap(u, v):
        """The cap over a place: its reach on that side along u and v, and which side that is. None in the valley."""
        for (cu, cv), (west, east, south, north) in CAPS.items():
            wide, deep = east if u > cu else west, north if v > cv else south
            if abs(u - cu) <= wide + 1e-3 and abs(v - cv) <= deep + 1e-3:
                return (cu, cv), (wide, deep), (np.sign(u - cu), np.sign(v - cv))
        return None

    def top(self, u, v):
        found = self._cap(u, v)
        if not found:
            return VALLEY
        (cu, cv), (wide, deep), _ = found
        a, b = min(abs(u - cu) / wide, 1), min(abs(v - cv) / deep, 1)
        return VALLEY + CAP_RISE * (1 - max(a, b) if self.plain else (1 - a) * (1 - b))

    def _normal(self, p, centre):
        found = self._cap(*centre[:2])
        if not found:
            return UP
        (cu, cv), (wide, deep), (east, north) = found
        a, b = min(abs(p[0] - cu) / wide, 1), min(abs(p[1] - cv) / deep, 1)
        return normalised([CAP_RISE * (1 - b) / wide * east, CAP_RISE * (1 - a) / deep * north, 1.0])

    def covering(self, _):
        return self.look._replace(normal=None) if self.plain else self.look

    def walls(self, *_):
        return self.look._replace(normal=None)


class Zone(NamedTuple):
    """A part of the plan that is open below: up to height, where its soffit lies. back(out, middle) is the look of the walls round it."""

    outline: list
    height: float
    soffit: Look
    back: object
    cells: object = nothing


class Plan:
    """Roofs and courts as one closed shape, down to low. Of two roofs over one place the first in the list counts."""

    def __init__(self, name, roofs, zones, low):
        self.shell, self.low = Shell(name), low
        grid = [sorted({p[axis] for roof in roofs for p in roof.outline}) for axis in (0, 1)]
        lines = [line for roof in roofs for line in roof.lines]
        lines += [line for zone in zones for line in pairwise([*zone.outline, zone.outline[0]])]
        for roof in roofs:
            lines += roof.rings(lambda p, roof=roof: self._first(roofs, p) is roof, grid)
        points = [p for line in lines for p in line]
        found, _, faces, *_ = delaunay_2d_cdt(points, [(2 * i, 2 * i + 1) for i in range(len(lines))], [], 0, 1e-4)
        self.points = np.round(np.array([tuple(p) for p in found]), PLACES)
        self.faces, self.owner, self.sides = [], [], {}
        for face in faces:
            centre = self.points[list(face)].mean(0)
            roof = self._first(roofs, centre)
            a, b, c = self.points[list(face)]
            if roof:
                if (b[0] - a[0]) * (c[1] - a[1]) < (b[1] - a[1]) * (c[0] - a[0]):
                    raise ValueError("the triangulation runs clockwise")
                self.sides |= {pair: len(self.faces) for pair in pairwise([*face, face[0]])}
                self.faces.append(tuple(face))
                self.owner.append((roof, self._first(zones, centre)))

    @staticmethod
    def _first(parts, p):
        return next((part for part in parts if inside(p, part.outline)), None)

    def _lid(self, roof, corners):
        return [(*self.points[i], round(roof.top(*self.points[i]), PLACES)) for i in corners]

    def solid(self):
        for number, face in enumerate(self.faces):
            roof, zone = self.owner[number]
            centre = self.points[list(face)].mean(0)
            self.shell.part = roof.name
            self.shell.add(self._lid(roof, face), roof.covering(centre), UP)
            under = zone.height if zone else self.low
            self.shell.add([(*self.points[i], under) for i in face], zone.soffit if zone else DARK, DOWN)
            for pair in pairwise([*face, face[0]]):
                beyond = self.sides.get(pair[::-1])
                self._wall(roof, zone, pair, None if beyond is None else self.owner[beyond])
        return self.shell.solid()

    def _below(self, zone, other, ends, sides):
        """The wall between a zone and what goes deeper beside it, the ground or a lower soffit, under both roofs."""
        out, middle = sides
        foot, head = (z.height if z else self.low for z in (zone, other))
        if head > foot + 1e-4:
            wall(self.shell, ends, ((foot, foot), (head, head)), (out, other.cells(out, middle), other.back(out, middle)))

    def _wall(self, roof, zone, pair, beyond):
        """The walls of one roof along one side of a triangle, where it stands over what lies beyond or goes deeper than that."""
        a, b = self.points[list(pair)]
        out, middle, ends = np.array([b[1] - a[1], a[0] - b[0], 0.0]) / math.dist(a, b), (a + b) / 2, (a, b)
        high, under = [p[2] for p in self._lid(roof, pair)], zone.height if zone else self.low
        low = [under, under]
        if beyond:
            other, other_zone = beyond
            low = high if other is roof else [p[2] for p in self._lid(other, pair)]
            self._below(zone, other_zone, ends, (out, middle))
        rise = [h - l for h, l in zip(high, low)]
        if max(rise) < 1e-4:
            return
        if min(low) < under - 1e-4:
            raise ValueError(f"{roof.name} hangs over {beyond[0].name} at {a} to {b}")
        if min(rise) < -1e-4:  # the two roofs cross: the wall runs only as far as this one is the higher
            ends, low, high = self._crossed(ends, low, high)
        look = roof.look._replace(normal=None) if max(rise) < LOW_STEP else roof.walls(out, middle)
        wall(self.shell, ends, (low, high), (out, roof.cells(out, middle), look))

    @staticmethod
    def _crossed(ends, low, high):
        """The part of a wall's line where high is over low."""
        first, last = sorted((tuple(p), l, h) for p, l, h in zip(ends, low, high))
        part = (first[2] - first[1]) / (first[2] - first[1] - last[2] + last[1])
        meet = np.round([*(np.array(first[0]) + part * np.subtract(last[0], first[0])), first[1] + part * (last[1] - first[1])], PLACES)
        kept = first if first[2] > first[1] else last
        return (kept[0], tuple(meet[:2])), (kept[1], meet[2]), (kept[2], meet[2])


# ================================================================ the roofs of this terminal
def edges(*corners):
    """The edges from corner to corner."""
    return list(pairwise(corners))


def turned(outline, first, last):
    """The edges of an outline from one corner to another, by their numbers; past the end it goes on from the start."""
    ring = [*outline, *outline]
    return edges(*ring[first : last + 1])


def few(members, broken):
    """All members of a family, or all but the last for a build that has to fail."""
    return list(members)[: -1 if "few" in broken else None]


def front_part(u):
    """1 over the block's front part, falling to 0 over the first metres of its back part."""
    return float(np.clip((u - BLOCK_BACK_U) / 4 + 1, 0, 1))


def block_roof(broken):
    ridge, high, slope = BLOCK_RIDGE
    front = lambda u: max(FRONT_FLOOR, BLOCK_DECK[0] - FRONT_FALL * (FRONT_FROM - u))
    back = lambda v, low: max(low, high - slope * abs(v - ridge))
    deck = [lambda u, v, low=low: back(v, low) + (front(u) - back(v, low)) * front_part(u) for low in (BACK_DECK_OVER, BLOCK_DECK[1])]
    floor_from = FRONT_FROM - (BLOCK_DECK[0] - FRONT_FLOOR) / FRONT_FALL
    bends = [ridge + side * (high - BLOCK_DECK[1]) / slope for side in (-1, 1)]
    wide = (6.5 if "windows" in broken else WINDOW_WIDE) / 2
    glass = lambda k, v: Look("dark_glass", 1.0, None, glazed("front", v - WINDOW_WIDE / 2 - WINDOW_WIDE * (k % 2), WINDOW_H[0]))
    windows = [Cell(v - wide, v + wide, *WINDOW_H, glass(k, v), REVEAL) for k, v in enumerate(few(WINDOWS, broken))]
    return Roof(
        "block", BLOCK, deck, roofing("block"), rim=BLOCK_TOP, rims=edges(*BLOCK, BLOCK[0]),
        inner=lambda c: GREY if c[0] > BLOCK_BACK_U else painted("roof_matt", ROOFS["block"]),
        walls=lambda _, c: GREY if c[0] > BLOCK_BACK_U + 0.01 else TAN_WALL,
        cells=lambda out, c: windows if out[0] > 0.9 and c[0] > 50 else (),
        lines=[((BLOCK_BACK_U, -42.0), (BLOCK_BACK_U, 51.6)), ((BLOCK_BACK_U - 4, -13.4), (BLOCK_BACK_U - 4, 32.8))]
        + [((floor_from, -45.6), (floor_from, 51.0))]  # behind the parapets, so that no line parts a window
        + [((24.2, v), (BLOCK_BACK_U, v)) for v in (ridge, *bends)],
    )  # fmt: skip


def collar_top(u, v):
    if not on_outline((u, v), BLOCK):
        return COLLAR_OUT
    west, south, north = NOTCH
    return COLLAR_IN + (NOTCH_CLIMB * float(np.clip((v - south) / (north - south), 0, 1)) if u > west - 0.01 else 0)


def ridged_top(u, v):
    return RIDGE_TOP - RIDGE_SLOPE * min(abs(v - ridge) for ridge in RIDGES) + RIDGE_CLIMB * (u - RIDGED[0][0]) / (RIDGED[0][1] - RIDGED[0][0])


def collars():
    """The low roofs round the foot of the block. The west one goes up and down with the caps beside it (L, read)."""
    west = [((RIDGED[0][0], v), (RIDGED[0][1], v)) for v in (*RIDGES, sum(RIDGES) / 2)]
    look = roofing("collar")
    yield Roof("collar", rectangle(*RIDGED), (ridged_top, ridged_top), look._replace(normal=None), lines=west)
    yield Roof("collar", COLLAR_NORTH, (collar_top, collar_top), look, lines=COLLAR_BENDS[:3])
    yield Roof("collar", COLLAR_SOUTH, (collar_top, collar_top), look, lines=COLLAR_BENDS[3:])


def falling(deck, over=DECK_OVER):
    """The two heights of a deck: where it begins behind its parapet, and past its fall."""
    return deck + over, deck - DECK_UNDER


def link(name, outline, deck, rims, cells=nothing):
    return Roof(name, outline, falling(deck, LINK_OVER), roofing("links"), rim=LINK_TOP, rims=rims, walls=APRON_WALL, cells=cells, fall=LINK_FALL)


def links(broken):
    """Both links to the concourses, each with its stair box in the west and closed at its end."""
    east = 42.0 if "joint" in broken else LINK_EAST
    (south, north), (stair, (low, high)), west = NORTH_LINK_V, NORTH_STAIR, NORTH_LINK_U
    outline = [(west, south), (east, south), (east, north), (west, north), (west, high), (stair, high), (stair, low), (west, low)]
    slots = [Cell(u - SLOT_WIDE / 2, u + SLOT_WIDE / 2, *SLOT_H, SLOT_GLASS) for u in SLOTS]
    slots += [Cell(*PANEL, APRON_WALL._replace(tone=PANEL_TONE)), Cell(PASSAGE[0], PASSAGE[1], SKIRT, PASSAGE[2], DARK)]
    yield link("links", outline, NORTH_LINK_DECK, turned(outline, 1, 8), lambda out, c: slots if out[1] > 0.9 and c[1] > north - 0.1 else ())
    (south, north), (stair, (low, high)), west, wide = SOUTH_LINK_V, SOUTH_STAIR, SOUTH_LINK_U, SOUTH_LINK_WIDENS
    outline = [
        (LINK_EAST, north), (38.0, north), (38.0, wide), (west, wide), (west, high), (stair, high), (stair, low), (west, low), (west, south),
        (LINK_EAST, south),
    ]  # fmt: skip
    yield link("links", outline, SOUTH_LINK_DECK, turned(outline, 3, 10))


def ledges():
    """The open strips under the ledges of the links."""
    soffit, east, deep, shade = APRON_WALL._replace(tone=0.75), LINK_EAST, LEDGE_DEEP, Cell(*EVERYWHERE, LEDGE - LEDGE_SHADE, LEDGE, UNDER_LEDGE)
    cells = [Cell(v - LINK_CELL / 2, v + LINK_CELL / 2, SKIRT, LEDGE, DARK) for v in LINK_CELLS]
    strips = (
        ((NORTH_LINK_U, NORTH_LINK_U + deep), (NORTH_LINK_V[0], NORTH_STAIR[1][0]), cells),
        ((NORTH_LINK_U, NORTH_LINK_U + deep), (NORTH_STAIR[1][1], NORTH_LINK_V[1]), ()),
        ((SOUTH_LINK_U, SOUTH_LINK_U + deep), (SOUTH_LINK_V[0], SOUTH_STAIR[1][0]), ()),
        ((SOUTH_LINK_U, SOUTH_LINK_U + deep), (SOUTH_STAIR[1][1], SOUTH_LINK_WIDENS), ()),
        ((east - deep, east), (NORTH_LINK_V[0], NECKS["north"]), ()), ((east - deep, east), (NECKS["south"], SOUTH_LINK_V[1]), ()),
    )  # fmt: skip
    for u, v, inside_it in strips:
        cells_of = lambda out, _, found=inside_it: [shade, *(found if out[0] < -0.9 else ())]
        yield Zone(rectangle(u, v), LEDGE, soffit, lambda *_: APRON_WALL, cells_of)


def undercroft():
    """The open ground floor of the block. Its back wall follows the steps of the front; one bay is closed for its northern part."""
    front = [p for p in BLOCK if p[0] > 51 and p[1] > CORNER_WALL]
    back = [(u - UNDERCROFT, v) for u, v in front if v > SHUT[1] or v < SHUT[0]][::-1]
    low, high = SHUT
    outline = [(front[0][0], CORNER_WALL), *front, back[0], (back[0][0], high), (SHUT_U, high), (SHUT_U, low), (back[1][0], low), *back[1:]]

    def look(_, c):
        if abs(c[1] - CORNER_WALL) < 0.01:
            return GREY
        return CREAM if abs(c[0] - SHUT_U) < 0.01 else DARK

    line = [Cell(*SHUT_LINE, SKIRT, BAND_FOOT, DARK)]
    cells = lambda _, c: line if abs(c[0] - SHUT_U) < 0.01 else ()
    return Zone([*outline, (back[-1][0], CORNER_WALL)], BAND_FOOT, GREY._replace(tone=0.75), look, cells)


def flat_roofs():
    """The flat roofs north and south of the middle hall, and the courts in them."""
    dark, floor = Look("dark_gap", 1.0, level), lambda _, v: ground(v) + FLOOR
    u1, v1 = NORTH_COURT[0][1], NORTH_COURT[1][1]
    yield Roof("courts", rectangle(*NORTH_COURT), (floor, floor), dark)
    edge_of_court = rectangle((NORTH_ROOF[0][0], u1), (NORTH_ROOF[0][1], v1))
    yield Roof("courts", edge_of_court, (COURT_EDGE,) * 2, roofing("links"))
    yield Roof("courts", rectangle(*SOUTH_COURT), (SOUTH_COURT_FLOOR,) * 2, dark)
    rims = [((-3.7, v1), (-3.7, 51.7)), ((6.4, 51.6), (NORTH_LINK_U, 51.6)), ((u1, 23.5), (19.8, 23.5))]
    yield Roof("flat roofs", NORTH_ROOF, falling(NORTH_DECK, 0.33), roofing("links"), rim=NORTH_TOP, rims=rims)
    deck = lambda u, _: float(np.interp(u, SOUTH_FALL_U, SOUTH_DECK))
    rims = [((-12.7, -13.3), (19.8, -13.3)), ((-12.7, -68.5), (-12.7, -13.3))]
    rims += [((-12.7, -68.5), (-11.7, -68.5))]  # the hall's roof ends here: a metre of parapet closes the corner
    rims += edges((-11.7, -68.8), (5.4, -68.8), (5.4, -50.9), (SOUTH_LINK_U, -50.9))
    yield Roof(
        "flat roofs", SOUTH_ROOF, [lambda u, v, k=k: falling(deck(u, v), 0.25)[k] for k in (0, 1)], roofing("hall"), rim=SOUTH_TOP, rims=rims,
        lines=[((u, -50.9), (u, -13.3)) for u in SOUTH_FALL_U],
    )  # fmt: skip


def baggage_cells(out, _):
    """The kerb wall in the west, stone at its foot, with a window or a door in most bays between two brackets; the doors in the east."""
    if out[0] > 0.9:
        return [Cell(v - EAST_DOOR[0] / 2, v + EAST_DOOR[0] / 2, SKIRT, EAST_DOOR[1], DARK) for v in EAST_DOORS]
    if out[0] > -0.9:
        return ()
    cells = [Cell(*EVERYWHERE, SKIRT, SOFFIT, KERB_WALL), Cell(*EVERYWHERE, SKIRT, STONE_TOP, STONE)]
    for k, kind in enumerate(KERB_CELLS):
        middle = WEST_BRACKETS[-1] + BAY * (k + 0.5)
        if kind != ".":
            foot, start = SKIRT if kind == "d" else STONE_TOP, middle - KERB_CELL_WIDE / 2
            glass = Look("dark_glass", 1.0, None, glazed("kerb", start - KERB_PANE * (5 * k % 14), OPENING_TOP - STRIPS["kerb"].high))
            cells.append(Cell(start, start + KERB_CELL_WIDE, foot, OPENING_TOP, glass))
    return cells


def halls():
    """The baggage hall with its sunk square, the end of the bridge and the ticketing hall: roofs, parapets and walls."""
    (_, _), (v0, v1) = SUNK
    bar_u, bar_top = SUNK_BAR
    fall, bend = lambda _, v: bar_top - BAR_FALL * max(v - v1 + 1, 0), [tuple((u, v1 - 1) for u in bar_u)]
    yield Roof("halls", rectangle(bar_u, (v0, v1)), (fall, fall), roofing("hall")._replace(normal=None), lines=bend)
    yield Roof("halls", rectangle(*SUNK), (SUNK_FLOOR,) * 2, roofing("sunk"))
    rims = turned(BAGGAGE, 5, 8) + turned(BAGGAGE, 1, 4) + [((-22.2, 51.7), (-3.7, 51.7))]
    deck = falling(BAGGAGE_DECK)
    bright = rectangle(*BRIGHT_ROOF), roofing("hall")
    yield Roof("halls", BAGGAGE, deck, roofing("cream"), rim=BAGGAGE_TOP, rims=rims, cells=baggage_cells, patch=bright)
    (_, east), (low, high) = BRIDGE_END
    rims = edges((HALL_WEST, low), (east, low), (east, high), (HALL_WEST, high))
    yield Roof("halls", rectangle(*BRIDGE_END), BRIDGE_END_DECK, roofing("hall"), rim=BRIDGE_END_TOP, rims=rims)
    rims = [((-11.7, -142.2), (-11.7, -68.8)), ((-31.3, -68.5), (-12.7, -68.5)), ((-31.3, -68.5), (-31.3, -4.3))]
    rims += edges((HALL_WEST, -4.3), (HALL_WEST, -142.2), (-11.7, -142.2))
    yield Roof("halls", TICKETING, falling(TICKETING_DECK), roofing("cream"), rim=TICKETING_TOP, rims=rims)


def low_block():
    door = [Cell(LOW_DOOR[0], LOW_DOOR[1], SKIRT, LOW_DOOR[2], DARK)]
    corners = turned(LOW_BLOCK, 0, 4) + turned(LOW_BLOCK, 8, 10) + [((-11.7, -143.0), (-11.7, -142.2))]
    return Roof(
        "low block", LOW_BLOCK, falling(LOW_DECK), roofing("low"), rim=LOW_TOP, rims=corners, walls=APRON_WALL,
        cells=lambda out, c: door if out[1] < -0.9 and c[1] < -175 else (), patch=(rectangle(*LOW_MIDDLE), roofing("low middle")),
    )  # fmt: skip


def unit(name, outline, top, tone="duct"):
    """A box or duct that stands on a roof, on the ground of a court or on the block."""
    return Roof(name, outline, (top, top), roofing(tone), walls=painted("roof_matt", ROOFS[tone]))


def fan(middle, wide, top):
    """A round fan, smooth all round."""
    turn = [np.array([math.cos(a), math.sin(a)]) for a in 2 * math.pi * (np.arange(16) + 0.5) / 16]
    look = painted("roof_matt", ROOFS["duct"], lambda p, _: (*normalised(p[:2] - middle), 0.0))
    return Roof("units", [tuple(np.round(np.add(middle, wide / 2 * way), PLACES)) for way in turn], (top, top), roofing("duct"), walls=look)


def units():
    """What stands on the roofs and in the north court, and the feet of what stands higher."""
    yield from (unit("units", rectangle(u, v), top) for u, v, top in (*LOW_BOXES, *ROOF_BOXES))
    yield unit("units", rectangle(*LOW_WHITE_BOX[:2]), LOW_WHITE_BOX[2], "white")
    yield from (unit("units", outline, top, "white") for outline, top in (*HALL_DUCTS, *LOW_DUCTS))
    yield from (fan(middle, wide, LOW_ROUND_TOP) for middle, wide in LOW_ROUNDS)
    yield from (unit("units", rectangle(u, v), COURT_UNIT_TOP) for u, v in COURT_UNITS)
    yield unit("units", rectangle(*RED_DUCT[:2]), RED_DUCT[2], "red")
    yield from (unit("plant", rectangle(u, v), top) for u, v, top in BLOCK_UNITS)
    for u, v in LINK_UNITS:
        yield unit("link units", inset(rectangle(u, v), LINK_UNIT_FOOT), LINK_UNIT_H[0], "red")
    for u, _ in PLANT.values():
        yield unit("plant", inset(platform(u), PLATFORM_FOOT), PLATFORM_H[0], "block")


def pyramids(broken):
    """Nine glass pyramids on white upstands."""
    half, wide = UPSTAND / 2, GLASS_WIDE / 2
    square = lambda v, reach: rectangle((PYRAMID_U - reach, PYRAMID_U + reach), (v - reach, v + reach))
    for v in few(PYRAMIDS, broken):
        slope = lambda x, y, v=v: TIP - (TIP - UPSTAND_TOP) * max(abs(x - PYRAMID_U), abs(y - v)) / wide
        corners = square(v, wide)
        yield Roof("pyramids", corners, (slope, slope), Look("pyramid_glass"), lines=[(corners[0], corners[2]), (corners[1], corners[3])])
        yield unit("pyramids", square(v, half), UPSTAND_TOP, "hall")


def bridge_cells(out, middle):
    """The two level lines round bridge and head, the stone at the lobby's foot, and the glass: sunk a little, on both long sides and splays."""
    line = KERB_TAN._replace(tone=KERB_TAN.tone * LINE_TONE)
    cells = [Cell(*EVERYWHERE, h, h + LINE_HIGH, line) for h in LEVEL_LINES] + [Cell(*EVERYWHERE, SKIRT, STONE_TOP, STONE)]
    if abs(out[1]) > 0.9 and middle[0] < HEAD_U:
        cells.append(Cell(*BRIDGE_GLASS, *BRIDGE_GLASS_H, bridge_glass(BRIDGE_GLASS, 1, 0), GLASS_IN))
    elif 0.1 < abs(out[1]) < 0.9:
        cells += [Cell(*reach, *BRIDGE_GLASS_H, bridge_glass(reach, math.sqrt(2), -GLASS_IN * out[1]), GLASS_IN) for reach in SPLAY_GLASS]
    return cells


def bridge_glass(reach, slant, aside):
    """Glass of the bridge in whole panes. slant is how much longer the wall is than its reach along u or v, and aside how far the sunk pane
    lies along it from its opening."""
    panes = round((reach[1] - reach[0]) * slant / BRIDGE_PANE)
    return Look("dark_glass", 1.0, None, glazed("bridge", reach[0] + aside, BRIDGE_GLASS_H[0], panes * BRIDGE_PANE / (reach[1] - reach[0])))


def lobby_glass(cell):
    """Glass of the lobby in whole panes, stretched up to its doors' height."""
    start, end, _, _ = cell
    panes = round((end - start) / KERB_PANE)
    return Look("dark_glass", 1.0, None, glazed("kerb", start, 0.0, panes * KERB_PANE / (end - start), STRIPS["kerb"].high / LOBBY_CELLS[0][3]))


def bridge(broken):
    """The bridge to the garage and its splayed head: a parapet all round, and behind it the deck."""
    top = BRIDGE_TOP + (0.3 if "bridge" in broken else 0)
    yield unit("bridge", rectangle(*BRIDGE_BOX[:2]), BRIDGE_BOX[2], "hall")
    edge, deep = ([tuple(np.round(p, PLACES)) for p in inset(BRIDGE, wide)] for wide in (RIM_WIDE, DECK_FROM))
    deck = top - BRIDGE_TOP + BRIDGE_DECK
    slope = lambda u, v: deck if on_outline((u, v), deep) else top
    yield Roof("bridge", deep, (deck,) * 2, roofing("hall"))
    yield Roof("bridge", edge, (slope,) * 2, roofing("hall")._replace(normal=None), lines=list(zip(edge, deep)))
    yield Roof("bridge", BRIDGE, (top,) * 2, roofing("hall"), walls=KERB_TAN, cells=bridge_cells)


def under_bridge(broken):
    """The open ground under the bridge, and under its head as far as the lobby, whose wall has doors and a window. The posts are parts of
    the plan that go down to the ground, and a lower ceiling hangs before the lobby."""
    soffit, back = KERB_TAN._replace(tone=KERB_TAN.tone * 0.75), lambda *_: KERB_TAN
    lobby = [Cell(*EVERYWHERE, SKIRT, STONE_TOP, STONE), *(Cell(*cell, lobby_glass(cell)) for cell in LOBBY_CELLS)]
    half = POST_WIDE / 2
    for u, v in BRIDGE_POSTS:
        yield Zone(rectangle((u - half, u + half), (v - half, v + half)), SKIRT, DARK, back)
    (west, south), (_, north) = BRIDGE[0], BRIDGE[-1]
    lower = 0.4 if "bridge" in broken else 0
    yield Zone(rectangle((west, HEAD_U), (south, north)), BRIDGE_FOOT - lower, soffit, back)
    doors = lambda out, c: lobby if out[0] < -0.9 and abs(c[0] - LOBBY_U) < 0.01 else ()
    yield Zone(BULKHEAD, BULKHEAD_FOOT, soffit, back, doors)
    head = [BRIDGE[1], BRIDGE[2], (LOBBY_U, BRIDGE[2][1]), (LOBBY_U, BRIDGE[5][1]), BRIDGE[5], BRIDGE[6]]
    yield Zone(head, HEAD_FOOT - lower, soffit, back, doors)


def build_mass(broken):
    half, tops = CAP_TOP_WIDE / 2, []
    for u, v in few(CAPS, broken):
        outline = rectangle((u - half, u + half), (v - half, min(v + half, CAP_CUT[1])))
        tops.append(Roof("caps", outline, (CAP_TOP,) * 2, roofing("caps"), walls=painted("roof_matt", ROOFS["caps"])))
    flat = list(flat_roofs())
    roofs = [
        *tops, *units(), *pyramids(broken), *flat[:3], *links(broken), block_roof(broken), *collars(), flat[3], *bridge(broken), *halls(), flat[4],
    ]  # fmt: skip
    dock = Zone(rectangle(*DOCK), DOCK_TOP, DARK, lambda *_: DARK)
    mass = Plan("terminal", [*roofs, Caps(broken), low_block()], [undercroft(), dock, *under_bridge(broken), *ledges()], SKIRT)
    solid = mass.solid()
    return solid, mass.shell.tally


# ================================================================ shapes that stand on or under the mass
def front_at(v):
    """The face of the block's front at a place."""
    faces = [(a, b) for a, b in edges(*BLOCK, BLOCK[0]) if a[0] == b[0]]
    return max(a[0] for a, b in faces if min(a[1], b[1]) <= v <= max(a[1], b[1]))


def build_columns(broken):
    for v, face in few(COLUMNS.items(), broken):
        yield post("columns", (face - COLUMN_IN, v), COLUMN, BAND_FOOT, CREAM)


def build_braces(broken):
    """In two bays two bars lean from the columns' feet to a post in the middle, over a low wall (M, read)."""
    line = COLUMNS[-23.4] - COLUMN_IN
    for south, north, middle in BRACED:
        yield post("braces", (line, middle), MIDDLE_POST, BAND_FOOT, CREAM)
        for v, aside in few(((south, 0.0), (north, 0.025)), broken):  # not in one plane where the two cross
            u = line - BRACE_IN - aside
            way = normalised(np.array([0.0, middle - v, BAND_FOOT - ground(v)]))
            yield bar("braces", ((u, v, ground(v)), np.array([u, middle, BAND_FOOT]) + 0.1 * way), (1, 0, 0), (BRACE, BRACE), CREAM)
        u = line - BRACE_IN - 0.5
        yield low_wall((u - LOW_WALL_WIDE, u), (south, north))
    u = SHUT_U - SINK
    yield low_wall((u - LOW_WALL_WIDE, u), (BRACED[1][1] + COLUMN / 2 - SINK, SHUT[0] + SINK))


def low_wall(u, v):
    return block("braces", rectangle(u, v), foot(), LOW_WALL, CREAM)


def build_floors(_):
    """Dark floors of the undercroft, on both sides of its closed bay, and of the dock. They fall toward their open sides."""
    inner = COLUMN_IN + FLOOR  # the front edge lies this far behind the face
    steps = [(-42.6, -23.5, 51.6), (-23.5, -14.0, 53.1), (-14.0, 23.5, 54.6), (23.5, 33.5, 53.1), (33.5, SHUT[0], 51.6)]
    front = [(face - inner, v) for a, b, face in steps for v in (a, b)]
    back = [(face - UNDERCROFT - SINK, v) for a, b, face in steps for v in (a, b)][::-1]
    fall = lambda deep: lambda u, v: ground(v) + FLOOR - FLOOR_FALL * deep(u, v)
    yield block("floors", [*front, *back], foot(), fall(lambda u, v: u - 45.55), DARK)
    end = NORTH_LINK_V[0] - FLOOR
    outline = rectangle((51.6 - UNDERCROFT - SINK, 51.6 - inner), (SHUT[1] - SINK, end))
    yield block("floors", outline, foot(), fall(lambda u, v: u - 45.55 + 0.5 * (v - SHUT[1])), DARK)
    (u0, u1), (v0, v1) = DOCK
    yield block("floors", rectangle((u0 - SINK, u1 + SINK), (v0 - SINK, v1 - 0.1)), foot(), fall(lambda _, v: v - v0), DARK)


def platform(u):
    return rectangle((u[0] - PLATFORM_OUT, u[1] + PLATFORM_OUT), PLATFORM_V)


def build_plant(broken):
    """The two plant boxes, each with its cross piece and platform in one shape, and the units on the links."""
    for u, top in PLANT.values():
        cross = rectangle((u[0] - CROSS_OUT, u[1] + CROSS_OUT), CROSS_V)
        shapes = ((rectangle(u, PLANT_V), top, RIBBED_CREAM), (cross, top - 0.1, RIBBED_CREAM), (platform(u), PLATFORM_H[1], DARK))
        roofs = [Roof("plant", outline, (high, high), look._replace(normal=level), walls=look) for outline, high, look in shapes]
        yield Plan("plant", roofs, [], PLATFORM_H[0]).solid()
    for u, v in few(LINK_UNITS, broken):
        yield block("link units", rectangle(u, v), *LINK_UNIT_H, painted("roof_matt", ROOFS["duct"]))


def build_bars(broken):
    """Four hip bars and three rafters a side on each pyramid."""
    turns = [np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) for c, s in ((1, 0), (0, 1), (-1, 0), (0, -1))]
    for v, turn in ((v, turn) for v in few(PYRAMIDS, broken) for turn in turns):
        yield from pyramid_bars(lambda *p, turn=turn, v=v: [turn @ np.array(q, float) + (PYRAMID_U, v, 0) for q in p], GLASS_WIDE / 2)


def pyramid_bars(put, wide):
    """The hip and the three rafters of one side, 3 cm proud of the glass."""
    climb, deep, (origin,) = (TIP - UPSTAND_TOP) / wide, BAR_PROUD + BAR_SINK, put((0, 0, 0))
    on_glass = lambda x, y: np.array([x, y, UPSTAND_TOP + climb * (wide - max(x, abs(y)))])
    square, hip = normalised([climb, 0, 1.0]), normalised([climb / 2, climb / 2, 1.0])
    for y, top in ((-wide / 2, wide / 2 + 0.05), (0.0, 0.05), (wide / 2, wide / 2 + 0.05)):  # they end in the hips
        ends = [on_glass(x, y) + square * (BAR_PROUD - BAR_SINK) / 2 for x in (wide - 0.01, top)]
        yield bar("pyramid bars", put(*ends), put((0, 1, 0))[0] - origin, (BAR, deep), DARK)
    ends = [on_glass(x, x) + hip * (BAR_PROUD - BAR_SINK) / 2 for x in (wide - 0.01, 0.0)]
    yield bar("pyramid bars", put(*ends), put((1, -1, 0))[0] - origin, (BAR, deep), DARK)


# ================================================================ the kerb side: eaves and their brackets
def eave_row(station, drop):
    """The section of an eave at one place: soffit at the wall, in the middle and at the fascia's foot, the edge, and the top at the wall."""
    at_wall, top, at_edge, edge = station
    inward = np.sign(np.round(np.subtract(at_wall, at_edge), 1))
    deep, under = np.add(at_wall, SINK * inward), np.add(at_edge, FASCIA_IN * inward)
    row = (*deep, SOFFIT), (*((deep + under) / 2), SOFFIT + SOFFIT_RISE), (*under, SOFFIT), (*at_edge, edge), (*deep, top)
    return [(u, v, h - drop) for u, v, h in row]


def eave_looks(south):
    """The looks of an eave's sides, each with its direction where it is known, for a stretch whose more southern end lies at v south."""
    baggage = COLD_ROOF if south > EAVE_SEAM - 0.01 else METAL_ROOF
    roof = NEW_ROOF if south < 0 else baggage
    return (EAVE_SOFFIT, DOWN), (EAVE_SOFFIT, DOWN), (FASCIA_RIBS, None), (roof, UP), (UNLIT_SOFFIT, None)


def eave(stations, broken):
    """A sloping eave along a hall's wall: its top, the dark fascia leaning in under its edge, and a soffit that rises a little in its middle."""
    shell, rows = Shell("eaves"), [eave_row(station, 0.3 if "eaves" in broken else 0) for station in stations]
    for one, two in pairwise(rows):
        looks = eave_looks(min(one[3][1], two[3][1]))
        out = normalised(np.append(np.subtract(one[3][:2], one[4][:2]) + np.subtract(two[3][:2], two[4][:2]), 0.0))
        way = normalised(np.append(np.subtract(two[3][:2], one[3][:2]), 0.0))
        out = normalised(out - way * (out @ way))
        for i, (look, facing) in enumerate(looks):
            j = (i + 1) % len(looks)
            if i < 4 or math.dist(one[i], two[i]) > 1e-3:  # round a corner both rows begin at one place of the wall
                shell.add([one[i], one[j], two[j], two[i]], look, facing or (out if i == 2 else -out))
    for row, other in ((rows[0], rows[1]), (rows[-1], rows[-2])):
        shell.add(row, METAL, normalised(np.append(np.subtract(row[3][:2], other[3][:2]), 0.0)))
    return shell.solid()


def build_eaves(broken):
    (wall_at, top, edge_at, edge), *others = BAGGAGE_EAVE
    yield eave([BAGGAGE_EAVE[0], ((wall_at[0], EAVE_SEAM), top, (edge_at[0], EAVE_SEAM), edge), *others], broken)
    yield eave(TICKETING_EAVE, broken)
    (u0, high), (u1, low), face = EAST_EAVE
    drop = 0.3 if "eaves" in broken else 0
    section = [(u0, low - face - drop), (u1, low - face - drop), (u1, low - drop), (u0, high - drop)]
    yield profile("eaves", 1, EAST_EAVE_V, section, [UNLIT_SOFFIT, FASCIA_RIBS, COLD_ROOF, METAL, METAL])


def wedge(name, spot, out, foot, head):
    """One block wider at its head. foot and head are heights, how far each reaches from spot along out, from and to, and how wide it is.
    A height may be a pair: at the front and at the back."""
    out = normalised(np.asarray(out, float))
    side = np.array([-out[1], out[0]])
    rings = []
    for h, (back, front), wide in (foot, head):
        low, high = h if isinstance(h, tuple) else (h, h)
        corners = ((back, wide / 2, high), (back, -wide / 2, high), (front, -wide / 2, low), (front, wide / 2, low))
        rings.append([(*(np.add(spot, x * out + y * side)), z) for x, y, z in corners])
    return stack(name, rings, [(CREAM, None)], (CREAM, CREAM))


def astray(broken):
    """How far the members of the families stand from their places, for a build that has to fail."""
    return 0.2 if "families" in broken else 0.0


def edge_brackets(broken):
    """The brackets on the edges of the eaves: where each stands and which way it points."""
    aside, (_, (west, north), (east, _), _) = astray(broken), (station[2] for station in BAGGAGE_EAVE)
    yield from (((west, v - aside), (-1, 0)) for v in WEST_BRACKETS)
    yield from (((east, v - aside), (1, 0)) for v in EAST_BRACKETS)
    yield from (((u - aside, north), (0, 1)) for u in NORTH_BRACKETS)
    yield from (((u - aside, TICKETING_EAVE[0][2][1]), (0, -1)) for u in SOUTH_BRACKETS)


def parapet_brackets():
    """The smaller ones on the halls' parapets, in line with them: where each stands on the wall's face and which way it points."""
    (west, south), (east, north) = TICKETING[0], BAGGAGE[6]
    yield from (((west, v), (-1, 0)) for v in (*WEST_BRACKETS[1:], *COLUMN_LINES))
    yield from (((u, north), (0, 1)) for u in NORTH_BRACKETS[1:-1])
    yield from (((u, south), (0, -1)) for u in SOUTH_BRACKETS)
    yield from (((west, north), (-1, 1)), ((east, north), (1, 1)))


def build_brackets(broken):
    for spot, way in edge_brackets(broken):
        foot, head = ((h, (-deep, out), wide) for h, deep, out, wide in zip(BRACKET_H, BRACKET_BACK, BRACKET_OUT, BRACKET_WIDE))
        yield wedge("brackets", spot, way, foot, head)
    for (u, v), way in parapet_brackets():
        spot = (u, v - astray(broken)) if way[0] else (u - astray(broken), v)
        slanting = PARAPET_FOOT, PARAPET_FOOT + 0.2  # its hidden underside is not level
        heads = zip((slanting, PARAPET_TOP), PARAPET_DEEP, PARAPET_WIDE)
        foot, head = ((h, (-(RIM_WIDE + deep) / 2, (deep - RIM_WIDE) / 2), wide) for h, deep, wide in heads)
        yield wedge("brackets", spot, way, foot, head)


def pier_and_fin(axis, wall_line, middle):
    """A stone pier before a wall under an eave, and the fin over it that carries the eave. axis is the way out of the wall, 0 for
    west and 1 for north; wall_line is the wall's place along it and middle the pier's place along the wall."""
    way, half = (-1, 1)[axis], PIER_WIDE / 2
    across = sorted((wall_line + way * PIER_PROUD, wall_line - way * 2 * SINK))
    along = middle - half, middle + half
    top = lambda u, v: PIER_TOP - 0.35 * way * ((u, v)[axis] - wall_line)
    yield block("kerb wall", rectangle(*((across, along) if axis == 0 else (along, across))), foot(), top, STONE)
    section = [(wall_line + way * out, h) for out, h in FIN]
    yield profile("kerb wall", 1 - axis, (middle - FIN_WIDE / 2, middle + FIN_WIDE / 2), section[::way], KERB_WALL)


def build_kerb_wall(_):
    """What stands before the baggage hall's walls in the west and north: a pier and a fin at every bracket. In the west a dark strip
    hangs under the soffit from fin to fin."""
    for v in WEST_BRACKETS:
        yield from pier_and_fin(0, HALL_WEST, v)
    for u in NORTH_BRACKETS:
        yield from pier_and_fin(1, BAGGAGE[6][1], u)
    edge, end = BAGGAGE_EAVE[0][2][0] + FASCIA_IN + STRIP_IN, FIN_WIDE / 2 - 0.02
    for north, south in pairwise(WEST_BRACKETS[1:]):
        strip = rectangle((edge, edge + STRIP_WIDE), (south + end, north - end))
        yield block("kerb wall", strip, STRIP_FOOT, SOFFIT + SOFFIT_RISE - 0.03, DARK)


def build_pavements(_):
    """Pavements under the eaves of the baggage hall and under the canopy, a little higher at the wall than at their outer edge."""
    look = roofing("pavement"), painted("roof_matt", ROOFS["pavement"])
    (west, south), (east, _), north = (HALL_WEST, BAGGAGE[0][1]), BAGGAGE[6], BAGGAGE[6][1]
    (u0, v1), (u1, _) = BAGGAGE_EAVE[1][2], BAGGAGE_EAVE[2][2]
    back = FASCIA_IN + PAVEMENT_IN
    u0, u1, v1, low = u0 + back, u1 - back, v1 - back, BAGGAGE_EAVE[3][2][1]
    outline = [(u0, south), (west + SINK, south), (west + SINK, north - SINK), (east - SINK, north - SINK), (east - SINK, low), (u1, low),
               (u1, v1), (u0, v1)]  # fmt: skip
    fall = lambda u, v: ground(v) + PAVEMENT - PAVEMENT_FALL * max(west - u, u - east, v - north, 0)
    deep = SKIRT - 0.03  # under the feet of all that stands on them
    yield block("pavements", outline, deep, fall, (look[1], look[0], DARK))
    outline = rectangle((CANOPY_U[0] + 0.4, GLASS_U + 2 * SINK), (CANOPY_V[0] + 0.3, CANOPY_V[1] - 0.3))
    fall = lambda u, v: ground(v) + PAVEMENT - PAVEMENT_FALL * (GLASS_U - u)
    yield block("pavements", outline, deep, fall, (look[1], look[0], DARK))


# ================================================================ the kerb side: canopy and ticketing hall
def canopy_foot(u):
    """The height of the canopy's underside."""
    return float(np.interp(u, CANOPY_U, CANOPY_TOP)) - CANOPY_THICK


def stone_column(v, broken):
    """One column of the canopy: a plain foot, two tapered stone slabs with steel between them, two arms in one plate, two lamps and a strut."""
    base, u, wide = ground(v) + STONE_FOOT_TOP, LINE_U, [w / 2 for w in STONE_FOOT]
    square = lambda half, deep, h: [(*p, h) for p in rectangle((u - half, u + half), (v - deep, v + deep))]
    tip = [(a, b, base + 0.15 + 0.3 * (a - u)) for a, b, _ in square(0.05, 0.05, 0)]  # nothing level lies hidden under the stone
    yield stack("stone columns", [square(*wide, foot()), square(*wide, base), tip], [(COLUMN_FOOT, None), (COLUMN_FOOT, UP)], (COLUMN_FOOT,) * 2)
    low = foot()
    for side in (-1, 1):
        rings = []
        for h, along, deep in ((low, STONE_HALF[0], STONE_OUT[0]), (base, STONE_HALF[0], STONE_OUT[0]), (STONE_HEAD, STONE_HALF[1], STONE_OUT[1])):
            across = sorted((v + side * STONE_IN, v + side * deep))
            rings.append([(a, b, h + (0.16 * (a - u) if h == STONE_HEAD else 0)) for a, b in rectangle((u - along, u + along), across)])
        yield stack("stone columns", rings, [(STONE._replace(tone=COLUMN_STONE), None)] * 2, (STONE, STONE))
        lamp, face = LAMP, v + side * float(np.interp(LAMP_FOOT, (base, STONE_HEAD), STONE_OUT))
        across = sorted((face - side * SINK, face + side * lamp[1]))
        yield block("lamps", rectangle((u - lamp[0] / 2, u + lamp[0] / 2), across), LAMP_FOOT, LAMP_FOOT + lamp[2], LAMP_BOX)
    steel = rectangle((u - STEEL[0], u + STEEL[0]), (v - STEEL[1], v + STEEL[1]))
    yield block("stone columns", steel, foot(), lambda a, _: STONE_HEAD + 0.35 * (a - u), DARK)
    lift, aside, drop = (-0.07, 0.9, 0.35) if "struts" in broken else (SINK, 0.0, 0.0)
    under = [(a, canopy_foot(a) + lift if h is None else h) for a, h in ARM]
    yield profile("arms", 1, (v + aside - ARM_WIDE / 2, v + aside + ARM_WIDE / 2), under, METAL)
    ends = (-45.5, v, canopy_foot(-45.5) + SINK - drop), (-44.5, v, 6.30)
    yield bar("struts", ends, (0, 1, 0), (STRUT, STRUT), METAL)


def build_canopy(broken):
    """The kerb canopy on its columns."""
    (u0, u1), (road, hall), thick = CANOPY_U, (h + (0.3 if "struts" in broken else 0) for h in CANOPY_TOP), CANOPY_THICK
    section = [(u0, road - thick), (u1, hall - thick), (u1, hall), (u0, road)]
    yield profile("canopy", 1, CANOPY_V, section, [CANOPY_SOFFIT, METAL, painted("roof_matt", ROOFS["canopy"]), CANOPY_RIM, CANOPY_RIM])
    for v in COLUMN_LINES:
        yield from stone_column(v - astray(broken), broken)


def booth(name, u, v, top, looks):
    """A closed box that stands before a wall, or anywhere on the ground. looks is the look of its walls, the cells in them and its lid."""
    shell, (base, cells, lid), low = Shell(name), looks, foot()
    corners = rectangle(u, v)
    for a, b in pairwise([*corners, corners[0]]):
        wall(shell, (a, b), ((low, low), (top, top)), (normalised((b[1] - a[1], a[0] - b[0], 0.0)), cells, base))
    shell.add(raised(corners, top), lid, UP)
    shell.add(raised(corners, low), DARK, DOWN)
    return shell.solid()


def ticketing_front(broken):
    """The ticketing hall's glass wall along the kerb, the metal panel that leans out over it, and the eave above, down to the ground."""
    shell, ends, low = Shell("ticketing front"), (GLASS_WALL_V[0], GLASS_WALL_V[1] + SINK), foot()
    (_, _, _, _), (_, top, _, _), (_, _, (edge_u, _), edge) = TICKETING_EAVE
    top += 0.3 if "eaves" in broken else 0
    deep = HALL_WEST + SINK
    section = [(GLASS_U, low), (deep, low), (deep, top), (edge_u, edge), PANEL_EDGE, (GLASS_U, GLASS_H[1])]
    at = lambda s, v: (s[0], v, s[1])
    sides = ((DARK, DOWN), (TAN_WALL, (1, 0, 0)), (NEW_ROOF, UP), (METAL, (-1, 0, 0)), (METAL._replace(drawn=seamed), (-1, 0, 0)))
    for (s, t), (look, out) in zip(pairwise(section), sides):
        shell.add([at(s, ends[0]), at(t, ends[0]), at(t, ends[1]), at(s, ends[1])], look, out)
    glass = Look("dark_glass", 1.0, None, glazed("hall", COLUMN_LINES[0], GLASS_H[0]))
    glass = [Cell(ends[0] + 0.3, STONE_BLOCKS[0][1], *GLASS_H, glass)]
    line = (GLASS_U, ends[0]), (GLASS_U, ends[1])
    wall(shell, line, ((low, low), (GLASS_H[1],) * 2), (np.array([-1.0, 0.0, 0.0]), glass, FRAME))
    for v, out in zip(ends, (-1, 1)):
        shell.add([at(s, v) for s in section], TAN_WALL, (0, out, 0))
    return shell.solid()


def portal(middle):
    """A pale metal frame round a pair of doors. It leans back toward the wall, and its sides draw in toward its top."""
    glass = Look("dark_glass", 1.0, None, glazed("doors", middle - OPENING_HALF, 0.0))
    shell, low, back = Shell("portals"), foot(), GLASS_U + SINK
    front = lambda h: GLASS_U - float(np.interp(h, (0, PORTAL_TOP), PORTAL_OUT))
    half = lambda h: float(np.interp(h, (0, PORTAL_TOP), PORTAL_HALF))
    at = lambda h, y, u=None: (front(h) if u is None else u, middle + y, h)
    head, top, inner, west = OPENING_HEAD, PORTAL_TOP, OPENING_HALF, (-1, 0, 0)
    for side in (-1, 1):
        for a, b in ((low, 0.0), (0.0, head)):
            shell.add([at(a, side * half(a)), at(a, side * inner), at(b, side * inner), at(b, side * half(b))], FRAME, west)
        for a, b in ((low, 0.0), (0.0, head), (head, top)):  # with the same corners as the front
            shell.add([at(a, side * half(a)), at(a, side * half(a), back), at(b, side * half(b), back), at(b, side * half(b))], FRAME, (0, side, 0))
        reveal = [at(low, side * inner), at(0.0, side * inner), at(head, side * inner), at(head, side * inner, DOOR_U), at(low, side * inner, DOOR_U)]
        shell.add(reveal, FRAME, (0, -side, 0))
    shell.add([at(head, -half(head)), at(head, half(head)), at(top, half(top)), at(top, -half(top))], FRAME, west)
    shell.add([at(head, -inner), at(head, inner), at(head, inner, DOOR_U), at(head, -inner, DOOR_U)], FRAME, DOWN)
    shell.add([at(low, -inner, DOOR_U), at(low, inner, DOOR_U), at(head, inner, DOOR_U), at(head, -inner, DOOR_U)], glass, west)
    shell.add([at(top, -half(top)), at(top, half(top)), at(top, half(top), back), at(top, -half(top), back)], METAL, UP)
    shell.add([at(low, y) for y in (-half(low), -inner)] + [at(low, y, DOOR_U) for y in (-inner, inner)]
              + [at(low, y) for y in (inner, half(low))] + [at(low, y, back) for y in (half(low), -half(low))], DARK, DOWN)  # fmt: skip
    shell.add([at(h, side * half(h), back) for side, hs in ((1, (low, 0.0, head, top)), (-1, (top, head, 0.0, low))) for h in hs], DARK, (1, 0, 0))
    return shell.solid()


def frosted_panes(start, end, top):
    """Frosted glass in panes about 1.5 m wide and two rows, with the frame between them (F, the architect's front view)."""
    count, half = round((end - start) / FROSTED_PANE), FRAME_WIDE / 2
    lines, rows = np.linspace(start + half, end - half, count + 1), pairwise((GLASS_H[0] - half, FROSTED_BAR, top + half))
    return [Cell(a + half, b - half, low + half, high - half, FROSTED) for low, high in rows for a, b in pairwise(lines)]


def build_ticketing(broken):
    """The kerb side of the ticketing hall: glass wall, stone and frosted blocks, portals, and the open shelter at its south end."""
    yield ticketing_front(broken)
    back = GLASS_U + SINK
    for v in STONE_BLOCKS:
        cap = [Cell(*EVERYWHERE, STONE_BLOCK_TOP - CAP_STRIP, STONE_BLOCK_TOP, FRAME)]
        yield booth("ticketing blocks", (STONE_U, back), v, STONE_BLOCK_TOP, (STONE, cap, METAL))
    for v in FROSTED_BLOCKS:
        frosted = [pane for ends in (v, (FROSTED_U, GLASS_U)) for pane in frosted_panes(*ends, FROSTED_TOP - 2 * CAP_STRIP)]
        yield booth("ticketing blocks", (FROSTED_U, back - 0.01), v, FROSTED_TOP, (FRAME, frosted, METAL))
    for bay in PORTAL_BAYS[: 3 if "families" in broken else 4]:
        yield portal(COLUMN_LINES[bay] - BAY / 2)
    (u, v), wide = SHELTER, SHELTER_POST
    yield block("shelter", rectangle(u, v), *SHELTER_H, painted("roof_matt", ROOFS["canopy"]))
    for a, b in rectangle((u[0] + 0.3, u[1] - 0.3), (v[0] + 0.3, v[1] - 0.3)):
        yield post("shelter", (a, b), wide, SHELTER_H[0], METAL)


# ================================================================ the kerb side: posts of the bridge, lift tower
def build_bridge_posts(_):
    """The stone feet round the bridge's posts, which are part of the plan."""
    for u, v in BRIDGE_POSTS:
        half, base, tip = POST_FOOT[0] / 2, ground(v) + POST_FOOT[1], POST_WIDE / 2 - 0.05
        square = lambda reach, h, u=u, v=v: [(*p, h) for p in rectangle((u - reach, u + reach), (v - reach, v + reach))]
        lid = [(a, b, base + 0.1 + 0.16 * (a - u)) for a, b, _ in square(tip, 0)]  # leans enough not to count as level
        yield stack("bridge posts", [square(half, foot()), square(half, base), lid], [(STONE, None), (STONE, UP)], (STONE, STONE))


def lift_top(broken):
    """The height of the lift tower's roof over a place: one slope from the south-west down to the north-east."""
    (u0, u1), (v0, v1) = LIFT
    high, low = LIFT_TOP if "bridge" not in broken else (LIFT_TOP[0],) * 2
    return lambda u, v: high - (high - low) * ((u - u0) / (u1 - u0) + (v - v0) / (v1 - v0)) / 2


def build_lift(broken):
    """The lift tower in one shape: blue shaft, dark cornice, glass lantern and sloping roof. Beside it the link with its glass and a low wall."""
    (u0, u1), (v0, v1) = LIFT
    top, blue, cornice = lift_top(broken), Look("lift_blue", 1.0, None, blue_panels), LIFT_BLUE_TOP + CORNICE
    ring = lambda out, h: [(*p, h(*p) if callable(h) else h) for p in rectangle((u0 - out, u1 + out), (v0 - out, v1 + out))]
    lean = lambda h: [(a, b - (LIFT_LEAN if b == v0 else 0), h) for a, b, _ in ring(0, 0)]
    under = lambda u, v: top(u, v) - LIFT_ROOF
    rings = [lean(foot()), lean(0.0), ring(0, LIFT_BLUE_TOP), ring(CORNICE_OUT, LIFT_BLUE_TOP), ring(CORNICE_OUT, cornice),
             ring(-LANTERN_IN, cornice), ring(-LANTERN_IN, under), ring(0, under), ring(0, top)]  # fmt: skip
    bands = [(blue, None), (blue, None), (DARK, DOWN), (DARK, None), (DARK, UP), (Look("lantern"), None), (METAL, DOWN), (METAL, None)]
    yield stack("lift tower", rings, bands, (DARK, METAL))
    frosted = [Cell(*LIFT_LINK_GLASS, GLASS_H[0] - 0.2, LIFT_LINK_TOP - 2 * CAP_STRIP, FROSTED)]
    yield booth("lift tower", *LIFT_LINK, LIFT_LINK_TOP, (FRAME, frosted, METAL))
    slope = lambda _, v: float(np.interp(v, (LIFT_WALL[2][1], LIFT_WALL[4][1]), LIFT_WALL_TOP))
    yield block("lift tower", LIFT_WALL, foot(), slope, PLAIN_FOOT)


KERB_SIDE = (build_eaves, build_brackets, build_kerb_wall, build_pavements, build_canopy, build_ticketing, build_bridge_posts, build_lift)


def build_faults(broken):
    """Shapes that no build may have: one in a thirteenth material, and one with a tone over 1."""
    if "budget" in broken:
        yield block("faults", rectangle((60, 61), (0, 1)), SKIRT, 1.0, Look("extra"))
    if "bright" in broken:
        yield block("faults", rectangle((63, 64), (0, 1)), SKIRT, 1.0, Look("tan", 1.1))


def build(broken):
    mass, parts = build_mass(broken)
    solids = [mass]
    field_side = (build_columns, build_braces, build_floors, build_plant, build_bars)
    for made in (list(group(broken)) for group in (*field_side, *KERB_SIDE, *(build_faults,) * bool(broken))):
        for solid in made:
            parts[solid.name] += len(solid.triangles)
        solids += made
    print("PARTS, triangles", dict(parts.most_common()), "together", sum(parts.values()))
    aside, materials = 0.3 if "shift" in broken else 0.0, make_materials(broken)
    for solid in solids:
        solid.points = [place(*p) + aside for p in solid.points]
    if "budget" in broken:
        noise = textures.image("noise", np.random.default_rng(1).random((2048, 2048, 3)))
        materials["extra"] = textures.material("extra", base=noise)
    if "unsound" in broken:
        mass.triangles.pop()
        materials["roof_matt"].use_backface_culling = False
    return to_object("krno main terminal", solids, materials)


# ================================================================ measures: the brief's gates, on the file read back from disk
class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.parts = measure.Report(), measure.Probe(self.model), measure.shells(self.model)

        self.pieces = [self.model.corners[p["triangles"]].reshape(-1, 3) - place(0, 0, 0) for p in self.parts]
        self.trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in self.pieces]

    def met(self, start, way):
        """The first face a ray meets, in the brief's numbers: its place and its material."""
        hit = self.probe.hit(place(*start), way)
        return (hit[0] - place(0, 0, 0), hit[1]) if hit else (np.full(3, -99.0), None)

    def down(self, u, v, start=30.0):
        return float(self.met((u, v, start), DOWN)[0][2])

    def paint(self):
        self.report.at_most("2 vertex colours over 1", int((self.model.colours > 1 + 1e-6).sum()), 0)

    def extent(self):
        p = self.model.corners.reshape(-1, 3) - place(0, 0, 0)
        low, high = p.min(0), p.max(0)
        lows = ("u from", low[0], -86.6), ("v from", low[1], -176.0), ("lowest", low[2], SKIRT)
        for name, got, wanted in (*lows, ("u to", high[0], 54.6), ("highest", high[2], 15.40)):
            self.report.near(f"3 {name}", got, wanted, 0.10)
        self.report.at_most("3 v to", round(float(high[1]), 3), 159.3)

    def roofs(self):
        rims = {(54.45, 0): 12.10, (52.95, 28): 12.10, (51.45, 45): 12.10, (51.45, -40): 12.10}
        for (u, v), h in rims.items():
            self.report.near(f"4 rim at {u}, {v}", self.down(u, v), h, 0.10)
        for u, v in ((55.5, 0), (54.0, 28), (52.5, 45)):
            self.report.near(f"4 nothing over the ground at {u}, {v}", self.down(u, v), -99, 0)
        for (u, v), h, off in (((35, 15), 11.4, 0.15), ((36, -10), 11.4, 0.15), ((30.3, 3), 15.10, 0.10), ((45.9, 3), 15.40, 0.10)):
            self.report.near(f"5 block's roof at {u}, {v}", self.down(u, v), h, off)
        for shift in ((0, 0), (0, -37)):
            for (u, v), h in {(-19, 14): 8.78, (-16, 14): 7.77, (-19, 17): 8.10, (-16, 20): 7.08, (-22, 14): 9.88}.items():
                self.report.near(f"6 cap at {u}, {v + shift[1]}", self.down(u, v + shift[1]), h, 0.05)
        flat = {
            (20, 45): 8.17, (8, -20): 8.65, (28, -30): 8.25, (37.5, 100): 8.28, (37.5, -100): 8.30, (5, -165): 4.95, (13, -92): 8.85,
            (4, 31.8): 0.50, (1.5, -45): 4.55,
        }  # fmt: skip
        for (u, v), h in flat.items():
            self.report.near(f"7 roof or court at {u}, {v}", self.down(u, v), h, 0.10)

    def windows(self):
        seen = lambda v, h: self.met((80, v, h), (-1, 0, 0))[1]
        for v in WINDOWS:
            self.report.near(f"8 glass at v {v}", int(seen(v, 7) == "dark_glass"), 1, 0)
        for v in (-32.6, -23.0, -14.3, -5.0, 4.1, 13.3, 22.8, 32.4, 42.0):
            self.report.near(f"8 pier at v {v}", int(seen(v, 7) == "grey_panel"), 1, 0)
        glass = [h for h in np.arange(3.5, 11.5, 0.01) if seen(-0.45, h) == "dark_glass"]
        self.report.near("8 glass begins", min(glass, default=-99), 4.20, 0.02)
        self.report.near("8 glass ends", max(glass, default=-99), 10.25, 0.02)
        row = [seen(v, 7) == "dark_glass" for v in np.arange(-46, 51.5, 0.05)]
        self.report.near("8 width of the ten windows together", sum(row) * 0.05, 75.0, 0.5)
        self.report.near("11 windows", sum(b and not a for a, b in pairwise(row)), 10, 0)

    def ground_floor(self):
        for v in (-37, -9.5, 0, 9):
            got, name = self.met((80, v, 1.5), (-1, 0, 0))
            self.report.near(f"9 back of the undercroft at v {v}", front_at(v) - got[0] if name == "dark_gap" else -99, UNDERCROFT, 0.25)
        line = (39.7, 0.5, "dark_gap"), (39.7, 2.7, "dark_gap")
        spots = ((40, 1.5, "tan"), *line, (35.5, 0.9, "tan"), (35.5, 2.2, "dark_gap"), (-45.10, 1.5, "grey_panel"))
        for v, h, wanted in spots:
            self.report.near(f"9 {wanted} at v {v}, h {h}", int(self.met((80, v, h), (-1, 0, 0))[1] == wanted), 1, 0)

    def joint(self):
        """The links' walls where the concourses' necks meet them: closed, in one plane and one paint, with nothing beyond."""
        for name, low, high in (("north", 114.4, 129.8), ("south", -111.3, -103.2)):
            places = [(v, h) for v in np.arange(low, high, 0.2) for h in np.arange(0.5, 8.71, 0.2)]
            found = [self.met((60, v, h), (-1, 0, 0)) for v, h in places]
            self.report.near(f"10 rays that miss the {name} link's wall", sum(name != "apron_wall" for _, name in found), 0, 0)
            self.report.near(f"10 the {name} wall's nearest face", min(p[0] for p, _ in found), LINK_EAST, 0.005)
            self.report.near(f"10 the {name} wall's farthest face", max(p[0] for p, _ in found), LINK_EAST, 0.005)
            v = self.model.corners[:, :, 1]
            beside_it = self.model.corners[(v.min(1) < high) & (v.max(1) > low)]
            self.report.at_most(f"10 how far the {name} link reaches", beside_it[:, :, 0].max() + ORIGIN_U, LINK_EAST + 0.05)

    def members(self, material, size):
        """The shapes that show a material and have a size along u, v and h, where None fits any: their numbers and their middles."""
        wanted, found = self.model.material_named(material), []
        for i, q in enumerate(self.pieces):
            got = np.ptp(q, axis=0)
            if wanted in self.model.material[self.parts[i]["triangles"]] and all(w is None or abs(g - w) < 0.02 for g, w in zip(got, size)):
                found.append((i, (q.min(0) + q.max(0)) / 2))
        return found

    def family(self, name, found, wanted, axis):
        """That a family has all its members, each within 0.10 m of its place along u or v."""
        places = sorted(middle[axis] for _, middle in found)
        self.report.near(f"13 {name}", len(places), len(wanted), 0)
        off = max(abs(a - b) for a, b in zip(places, sorted(wanted), strict=True)) if len(places) == len(wanted) else 99
        self.report.at_most(f"13 {name}, farthest from its place", off, 0.10)

    def families(self):
        north_v = lambda found: [m for m in found if m[1][1] > 0]
        long, wide, high = BRACKET_BACK[1] + BRACKET_OUT[1], BRACKET_WIDE[1], BRACKET_H[1] - BRACKET_H[0]
        beside = self.members("tan", (long, wide, high))
        self.family("brackets on the west edge", [m for m in beside if m[1][0] < 0], WEST_BRACKETS, 1)
        self.family("brackets on the east edge", [m for m in beside if m[1][0] > 0], EAST_BRACKETS, 1)
        across = self.members("tan", (wide, long, high))
        self.family("brackets on the north edge", north_v(across), NORTH_BRACKETS, 0)
        self.family("brackets on the south edge", [m for m in across if m[1][1] < 0], SOUTH_BRACKETS, 0)
        long, wide, high = PARAPET_DEEP[1], PARAPET_WIDE[1], PARAPET_TOP - PARAPET_FOOT
        west = self.members("tan", (long, wide, high))
        self.family("brackets on the baggage hall's west rim", north_v(west), WEST_BRACKETS[1:], 1)
        self.family("brackets on the ticketing hall's west rim", [m for m in west if m[1][1] < 0], COLUMN_LINES, 1)
        self.family("brackets on the north rim", north_v(self.members("tan", (wide, long, high))), NORTH_BRACKETS[1:-1], 0)
        self.family("stone columns", self.members("tan", (*STONE_FOOT, None)), COLUMN_LINES, 1)
        self.family("portals", self.members("kerb_lit", (None, 2 * PORTAL_HALF[0], None)), [COLUMN_LINES[k] - BAY / 2 for k in PORTAL_BAYS], 1)

    def night(self):
        """Which materials glow, and how much at one place of each part of the brief's table: the strongest of the three channels."""
        named, near, look = {m["name"]: m for m in self.model.materials}, self.report.near, measure.Look(self.model)
        for name in ("tan", "lift_blue", "stone", "pyramid_glass", "roof_matt", "eave_metal", "dark_gap"):
            near(f"16 {name}: glow", max(named[name].get("emissiveFactor", (0, 0, 0))) + ("emissiveTexture" in named[name]), 0, 0)
        for name in ("apron_wall", "grey_panel"):
            self.report.at_most(f"16 {name}: glow", max(named[name]["emissiveFactor"]) + ("emissiveTexture" in named[name]), 0.075)
            self.report.at_least(f"16 {name}: glow", max(named[name]["emissiveFactor"]), 0.045)
        for name, (start, way, material, wanted, off) in LIT_PLACES.items():
            hit = self.probe.hit(place(*start), way)
            found = float(look.glow(hit).max()) if hit and hit[1] == material else -99
            near(f"16 {name}", found, wanted, off)
        for name in ("dark_glass", "pyramid_glass"):
            shine = named[name].get("extensions", {}).get("KHR_materials_specular", {})
            near(f"16 {name}: reflection", shine.get("specularFactor", 1) * min(shine.get("specularColorFactor", [1, 1, 1])), 2.3, 0.01)

    def eaves(self):
        for (u, v), h in {(-42, 80): 6.95, (-42, -80): 7.30, (0, 155): 6.99, (9, 80): 5.52, (9, 150): 7.10}.items():
            self.report.near(f"12 eave at {u}, {v}", self.down(u, v), h, 0.12)
        fascia = {"west": ((-60, 82.5), (1, 0, 0), 0, -44.0), "north": ((-26, 170), (0, -1, 0), 1, 157.0)}
        for name, ((u, v), way, axis, limit) in fascia.items():
            hits = [(h, self.met((u, v, h), way)[0][axis]) for h in np.arange(4.3, 5.7, 0.01)]
            foot_h = min((h for h, at in hits if (at < limit if axis == 0 else at > limit)), default=-99)
            self.report.near(f"12 foot of the fascia, {name}", foot_h, SOFFIT, 0.02)

    def canopy(self):
        for u, h in ((-54.8, 5.34), (-45.3, 7.01)):
            self.report.near(f"14 canopy at u {u}", self.down(u, -50), h, 0.10)
        roof = [i for i, _ in self.members("kerb_lit", (CANOPY_U[1] - CANOPY_U[0], CANOPY_V[1] - CANOPY_V[0], None))]
        stone = [i for i, _ in self.members("stone", (2 * STONE_HALF[0], None, None))]
        metal = [i for i, q in enumerate(self.pieces) if self.model.material_named("eave_metal") in self.model.material[self.parts[i]["triangles"]]]
        eaves = [i for i in metal if np.ptp(self.pieces[i], axis=0)[1] > 100 and i not in roof]
        arms = [i for i, _ in self.members("eave_metal", (ARM[-2][0] - ARM[0][0], ARM_WIDE, None))]
        struts = [i for i in metal if abs(np.ptp(self.pieces[i][:, 1]) - STRUT) < 0.01 and self.pieces[i][:, 2].min() > 5.5]
        meets = lambda i, others: any(self.touch(i, j) for j in others)
        self.report.near("14 arms that touch the canopy", sum(meets(i, roof) for i in arms), len(COLUMN_LINES), 0)
        self.report.near("14 arms that touch their column", sum(meets(i, stone) for i in arms), len(COLUMN_LINES), 0)
        self.report.near("14 struts that touch canopy and eave", sum(meets(i, roof) and meets(i, eaves) for i in struts), len(COLUMN_LINES), 0)

    def bridge(self):
        near = self.report.near
        near("15 bridge at -70, 5.5", self.down(-70, 5.5), 10.05, 0.10)
        near("15 rim of the bridge", self.down(-70, 2.45), BRIDGE_TOP, 0.02)
        near("15 underside of the bridge", float(self.met((-68, 5.5, 1.0), UP)[0][2]), BRIDGE_FOOT, 0.02)
        near("15 underside of its head", float(self.met((-52.5, 5.5, 1.0), UP)[0][2]), HEAD_FOOT, 0.02)
        near("15 lift tower's south-west corner", self.down(-48.25, -6.65), LIFT_TOP[0], 0.10)
        near("15 lift tower's north-east corner", self.down(-44.95, -3.6), LIFT_TOP[1], 0.10)
        blocked = [h for h in np.arange(0.5, BRIDGE_FOOT - 0.05, 0.1) if self.met((-63, -5, h), (0, 1, 0))[1]]
        near("15 rays under the bridge at u -63 that meet something", len(blocked), 0, 0)

    def shapes(self, material, fits):
        """How many shapes begin with a material and have a size that fits."""
        wanted = self.model.material_named(material)
        found = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts if self.model.material[p["triangles"][0]] == wanted]
        return sum(bool(fits(np.ptp(c, axis=0))) for c in found)

    def counts(self):
        near = self.report.near
        near("11 columns", self.shapes("tan", lambda s: abs(s[0] - COLUMN) < 0.01 and abs(s[1] - COLUMN) < 0.01), 11, 0)
        near("11 brace bars", self.shapes("tan", lambda s: abs(s[0] - BRACE) < 0.01 and 4 < s[1] < 6), 4, 0)
        tops = [abs(self.down(u, v) - CAP_TOP) < 0.02 for u, v in CAPS]
        near("11 full caps", sum(tops[:-1]), 10, 0)
        near("11 half caps", sum(tops[-1:]), 1, 0)
        peaks = []
        for u, v in ((u, v) for u in np.arange(-31, 19.8, 0.6) for v in np.arange(-68.3, 52.4, 0.6)):
            if self.down(u, v) > 9.86 and all(math.dist((u, v), p) > 2 for p in peaks):
                peaks.append((u, v))
        near("11 places of the middle hall over 9.86", len(peaks), 11, 0)
        glass = [self.met((PYRAMID_U + 0.7, v + 0.3, 30), DOWN) for v in PYRAMIDS]
        near("11 pyramids", sum(name == "pyramid_glass" for _, name in glass), 9, 0)
        near("11 link units", sum(abs(self.down(np.mean(u), np.mean(v)) - LINK_UNIT_H[1]) < 0.01 for u, v in LINK_UNITS), 2, 0)

    def photos(self):
        """Where corners of the file fall in the solved frames."""
        every = self.model.corners.reshape(-1, 3)
        for name, corner, wanted, allowed in PHOTO_CHECKS:
            nearest = every[np.linalg.norm(every - place(*corner), axis=1).argmin()]
            self.report.at_most(f"photo {name}, how far the nearest corner lies from {corner}", np.linalg.norm(nearest - place(*corner)), 0.02)
            found = pixel(VIEWS[name], nearest)
            self.report.at_most(f"photo {name}, {corner}, pixels from {wanted} (found {found.round(1).tolist()})", math.dist(found, wanted), allowed)

    def touch(self, i, j):
        """Whether two pieces cross, or one has a corner within 1 mm of the other."""
        return bool(self.trees[i].overlap(self.trees[j])) or any(
            self.trees[b].find_nearest(Vector(p), 0.001)[0] for a, b in ((i, j), (j, i)) for p in self.pieces[a]
        )

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm."""
        pieces = self.pieces
        low, high = np.array([q.min(0) for q in pieces]) - 0.001, np.array([q.max(0) for q in pieces]) + 0.001
        held, front = set(), [i for i in range(len(pieces)) if low[i][2] < -2]
        while front:
            i = front.pop()
            held.add(i)
            near = [int(j) for j in np.flatnonzero(((low <= high[i]) & (high >= low[i])).all(1)) if j not in held and j not in front]
            front += [j for j in near if self.touch(i, j)]
        loose = [np.round((q.min(0) + q.max(0)) / 2, 2).tolist() for i, q in enumerate(pieces) if i not in held]
        self.report.near(f"14 pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)


def pixel(view, point):
    """Where a place of the model falls in a solved photo, in pixels of the photo from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, [0, 0, 1]))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way, focal = np.asarray(point, float) - view["eye"], wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return (np.array([wide / 2, high / 2]) + focal * np.array([way @ right, -(way @ up)]) / (way @ ahead)) / view["times"]


WEST, EAST_WAY, NORTH_WAY = (-1, 0, 0), (1, 0, 0), (0, 1, 0)
PORTAL_AT = COLUMN_LINES[PORTAL_BAYS[0]] - BAY / 2
LIT_PLACES = {  # brief, "Night": where a ray starts and goes, the material it meets, the strongest channel there and how far off it may be
    "a window's head": ((80, -0.45, 10.0), WEST, "dark_glass", 0.235, 0.02), "a window's foot": ((80, -0.45, 4.4), WEST, "dark_glass", 0.16, 0.02),
    "a window's bar": ((80, 0.30, 7.2), WEST, "dark_glass", 0.0, 0.05),
    "slot of the northern link": ((40.4, 140, 5.4), (0, -1, 0), "dark_glass", 0.40, 0.02),
    "bridge glass": ((-70.08, -5, 7.95), NORTH_WAY, "dark_glass", 0.55, 0.06),
    "ticketing hall's glass": ((-49, COLUMN_LINES[0] - 13.5 * HALL_PANE, 2.4), EAST_WAY, "dark_glass", 0.60, 0.07),
    "portal's door": ((-50, PORTAL_AT + 0.41, 1.25), EAST_WAY, "dark_glass", 0.60, 0.07),
    "frosted block": ((-49, -18.0, 2.0), EAST_WAY, "dark_glass", 0.45, 0.01),
    "link beside the lift tower": ((-52, -8.3, 2.6), EAST_WAY, "dark_glass", 0.45, 0.01),
    "baggage hall's window": ((-42, WEST_BRACKETS[-1] + 2.5 * BAY, 1.8), EAST_WAY, "dark_glass", 0.40, 0.05),
    "soffit under a lamp": ((-41.9, WEST_BRACKETS[1] - BAY / 2, 1), UP, "kerb_lit", 0.35, 0.03),
    "soffit between lamps": ((-41.9, WEST_BRACKETS[1] - 1.2, 1), UP, "kerb_lit", 0.10, 0.02),
    "kerb wall's head": ((-42, WEST_BRACKETS[-1] + BAY / 2, 4.7), EAST_WAY, "kerb_lit", 0.25, 0.03),
    "kerb wall's foot": ((-42, WEST_BRACKETS[-1] + BAY / 2, 1.1), EAST_WAY, "kerb_lit", 0.06, 0.02),
    "canopy": ((-51.5, -30, 1), UP, "kerb_lit", 0.15, 0.02), "canopy's front strip": ((-54.88, -30, 1), UP, "kerb_lit", 0.70, 0.05),
    "lamp": ((LINE_U, COLUMN_LINES[2] - 4, 3.6), NORTH_WAY, "kerb_lit", 0.80, 0.02),
    "bridge wall": ((-70, -5, 9.6), NORTH_WAY, "kerb_lit", 0.06, 0.01),
    "lantern": ((-60, -5, 11.3), EAST_WAY, "lantern", 0.70, 0.01),
}  # fmt: skip


def measure_manifest(report, path, out, broken):
    """Installs the model into a copy of the airport's folder, then the tower's entry again, and compares the folders."""
    here, draft = REPO / "scenery" / "KRNO", out / "draft" / "KRNO"
    shutil.copytree(here, draft, dirs_exist_ok=True)
    manifest.install(draft, "KRNO", path, ENTRY | ({"modelFile": "tower.glb"} if "manifest" in broken else {}))
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("17 entries of other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("17 entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    files = [p for p in here.iterdir() if p.name not in ("manifest.json", MODEL)]
    changed = [p.name for p in files if p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"17 other files whose bytes changed {changed}", len(changed), 0, 0)
    kept = after["version"] == before["version"] == "1.0.0" and all(after[key] == before[key] for key in ("removes", "cameraPosition"))
    report.near(f"17 version {after['version']}, removes and the camera's place kept", int(kept), 1, 0)
    for entry in others:
        manifest.install(draft, "KRNO", draft / entry["modelFile"], entry)
    report.near("17 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)


LEVELS_LEFT = (  # material, and between which heights of the model
    ("dark_gap", 0.05, 0.30),  # floors of the undercroft, where the columns and low walls stand on them
    ("grey_panel", 2.69, 2.71), ("dark_gap", 12.09, 12.11),  # soffits level with the foot of their band, which hide behind nothing
    ("kerb_lit", 4.59, 4.71),  # the eaves' soffit inside the brackets that pass through it
    ("roof_matt", 8.54, 8.61), ("roof_matt", 0.05, 0.36),  # the halls' rims inside their brackets, pavements under piers and columns
    ("tan", 5.94, 5.96), ("tan", 8.84, 8.86),  # heads of the southernmost brackets, inside the bridge's head beside them
    ("roof_matt", 8.79, 8.81),  # the units on the links: their underside and the head of the foot under it, level with the foot of their walls
)  # fmt: skip


def measure_terminal(path, out, broken):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 150_000, side=1024)
    field = gates.paint, gates.extent, gates.roofs, gates.windows, gates.ground_floor, gates.joint, gates.counts, gates.photos
    for check in (*field, gates.eaves, gates.families, gates.canopy, gates.bridge, gates.standing, gates.night):
        check()
    measure_manifest(report, path, out.parent, broken)
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, LOW, MORNING = (bearing(180), 35), (bearing(235), 9), (bearing(130), 35)
FILM_SUN = (bearing(125), 40)
EVENING = (bearing(245), 35)  # on the kerb side
NIGHT = {"night": True, "exposure": 0}
CAB = (1051.1, -720.4, 53.2)  # brief
LENS = {"exposure": -0.7}


def solved(eye, turn, focal, times=1, crop=None):
    """A still from a solved photo of 1920 by 1080, drawn so many times as large."""
    size, crop = (1920 * times, 1080 * times), crop and tuple(c * times for c in crop)
    return {**views.photo(place(*eye), *turn, focal * times, size, crop), "times": times, "light": FILM_SUN, **LENS}


def matched(eye, turn, focal, size, middle):
    """A still from a photo of the kerb side solved for this model. middle is the pixel the lens looks at, which a cropped photo has aside."""
    shift = (size[0] / 2 - middle[0]) / size[0], (middle[1] - size[1] / 2) / size[0]
    return {**views.photo(place(*eye), *turn, focal, size), "shift": shift, "light": EVENING, **LENS}


def near(eye, target, light=NOON, view=60, size=(1600, 1000)):
    return {"eye": place(*eye), "target": place(*target), "view": view, "size": size, "light": light, **LENS}


def plan(v):
    return {"eye": place(-10, v, 400), "yaw": 90, "pitch": -90, "flat": 150, "size": (1200, 1600), "light": (bearing(150), 60), **LENS}


WIDE = (1920, 1080)
FAR = views.at(126, 3000, 0, AXIS)
VIEWS = {  # brief, "Stills"
    "01_film": solved((407.2, 28.0, 3.2), (169.10, -9.65, -2.18), 1225, 3, (380, 270, 860, 400)),
    "01b_film_north": solved((398.7, -37.2, 3.4), (170.58, -9.30, -3.24), 1225, 3, (660, 250, 1340, 380)),
    "02_hotel": {**solved((-400.7, 1817.7, 101.6), (-75.39, -2.92, -0.05), 55539), "overcast": True, "exposure": 0},
    "03_cab_60": near(CAB, (0, 0, 5), NOON, 60, WIDE),
    "03_cab_15": near(CAB, (20, 0, 5), NOON, 15, WIDE),
    "03_cab_15_north": near(CAB, (20, 110, 5), NOON, 15, WIDE),
    "03_cab_low": near(CAB, (20, 0, 5), LOW, 15, WIDE),
    "04_air_sw": near((-120, -230, 45), (-20, -60, 5), EVENING),
    "05_plan_north": plan(75),
    "05_plan_south": plan(-85),
    "06_far": {**near((ORIGIN_U + FAR[0], FAR[1], 6), (0, 0, 6), NOON, 8, (1920, 360)), "silhouette": True},
    "07_kerb_north": near((-66, 60, 6), (-45, 130, 4), EVENING),
    "07_kerb_south": near((-66, -20, 6), (-50, -110, 4), EVENING),
    "08_air_nw": near((-110, 215, 40), (-20, 80, 5), (bearing(280), 35)),
    "09_block": near((95, -20, 12), (50, 5, 6), MORNING),
    "10_bridge": near((-66, -24, 5), (-48, 0, 7), EVENING),
    "11_joint_north": near((75, 95, 14), (42, 122, 6), MORNING),
    "11_joint_south": near((75, -80, 14), (42, -107, 6), MORNING),
    "n_block": {**near((95, -20, 12), (50, 5, 6)), **NIGHT},
    "n_kerb_north": {**near((-66, 60, 6), (-45, 130, 4)), **NIGHT},
    "n_kerb_south": {**near((-66, -20, 6), (-50, -110, 4)), **NIGHT},
    "n_bridge": {**near((-66, -24, 5), (-48, 0, 7)), **NIGHT},
    "n_photo_hall": {**matched((-64.89, -41.73, 2.96), (45.37, 0.0, 0.0), 1210.5, (1600, 640), (877.1, 323.8)), **NIGHT},
    "c_braces": near((72, -12, 2.2), (52, -20, 2.5), MORNING, 50),
    "c_braces_north": near((72, 34, 2.2), (51, 34, 2.5), MORNING, 60),
    "c_undercroft_end": near((62, 62, 4), (48, 48, 3), (bearing(60), 35), 60),
    "c_notch": near((62, -62, 9), (44, -42, 7), MORNING, 60),
    "c_dock": near((22, 85, 7), (28, 52, 3), (bearing(330), 40), 60),
    "c_link_west": near((8, 95, 6), (33, 112, 5), (bearing(300), 35), 60),
    "c_link_end": near((44, 160, 8), (38, 128, 4), (bearing(20), 35), 55),
    "c_caps": near((-34, -40, 26), (-14, 0, 7), (bearing(250), 25), 70),
    "c_caps_half": near((-24, 30, 17), (-12, 52, 8.5), (bearing(230), 30), 60),
    "c_collar": near((12, 8, 18), (26, -18, 9), (bearing(250), 30), 70),
    "c_collar_north": near((14, 52, 18), (30, 32, 9), (bearing(300), 35), 70),
    "c_block_roof": near((60, -40, 26), (42, 0, 12), (bearing(150), 40), 65),
    "c_plant": near((58, -16, 17), (45, 1, 13.5), MORNING, 60),
    "c_courts": near((2, 6, 30), (5, 32, 4), (bearing(200), 50), 60),
    "c_south_court": near((14, -60, 26), (0, -36, 6), MORNING, 60),
    "c_low_block": near((40, -150, 26), (6, -105, 5), MORNING, 65),
    "c_low_north": near((34, -62, 20), (4, -80, 5), MORNING, 65),
    "c_pyramid": near((-9, 50, 13), (-17.4, 60, 9.3), MORNING, 45),
    "c_link_unit": near((52, 55, 15), (38, 70, 9.5), MORNING, 50),
    "k_photo_bridge": matched((-64.77, -11.74, 0.94), (40.91, 10.93, 0.30), 1042, (2000, 1333), (982, 721)),
    "k_photo_hall": matched((-64.89, -41.73, 2.96), (45.37, 0.0, 0.0), 1210.5, (1600, 640), (877.1, 323.8)),
    "k_photo_eave": matched((-87.36, 17.64, 11.29), (64.44, -5.01, 4.02), 3829, (2000, 1084), (1000, 542)),
    "k_corner_nw": near((-56, 170, 8), (-43, 154, 5), (bearing(300), 35), 60),
    "k_eave": near((-52, 116, 1.9), (-41, 126, 3.8), EVENING, 65),
    "k_corner_ne": near((26, 170, 8), (8, 152, 5), (bearing(30), 35), 60),
    "k_east": near((34, 122, 7), (8, 100, 4), MORNING, 60),
    "k_corner_sw": near((-62, -166, 7), (-42, -146, 4), EVENING, 60),
    "k_corner_se": near((-2, -164, 9), (-22, -146, 4), (bearing(170), 35), 60),
    "k_column": near((-57, -29.5, 2.2), (-50, -22.6, 3.6), EVENING, 60),
    "k_arm": near((-53, -28, 1.9), (-47.5, -22.6, 5.8), EVENING, 70),
    "k_portal": near((-54, -34, 1.9), (-45, -27, 1.9), EVENING, 60),
    "k_strut": near((-43, -40, 9), (-45.5, -31.8, 6.6), EVENING, 50),
    "k_booths": near((-57, -28, 2.2), (-46, -14, 2.4), EVENING, 65),
    "k_lift": near((-60, -17, 9), (-46.5, -5, 8), EVENING, 55),
    "k_lift_foot": near((-57, -15, 2.2), (-47.5, -6, 2.6), EVENING, 60),
    "k_lobby": near((-61, 0, 2.2), (-49, 5, 3.0), EVENING, 70),
    "k_bridge_top": near((-62, -22, 24), (-46, 5, 9.5), EVENING, 55),
    "k_bridge_end": near((-80, -14, 4), (-68, 5, 6), EVENING, 65),
    "k_duct": near((-32, -134, 16), (-13, -117, 8.5), EVENING, 55),
}  # fmt: skip
PHOTO_CHECKS = (  # still, corner, its pixel in the straightened frame, how far off it may be (brief, "Stills")
    ("01_film", (51.6, -46.2, 12.1), (429, 318), 4), ("01_film", (54.6, 23.5, 12.1), (694, 309), 4), ("01_film", (51.6, 51.6, 12.1), (795, 306), 4),
    ("01b_film_north", (51.6, -46.2, 12.1), (707, 321), 4), ("01b_film_north", (54.6, 23.5, 12.1), (959, 307), 4),
    ("01b_film_north", (51.6, 51.6, 12.1), (1054, 303), 4),
)  # fmt: skip
CONCOURSES = (  # what the map draws beside the links: outline and height (OSM ways 31733492 and 1034982725)
    [(42.8, 114.9), (128.0, 114.6), (207.9, 114.3), (208.0, 136.9), (67.7, 137.5), (67.7, 130.2), (42.8, 130.3)],
    [(42.7, -111.7), (76.3, -111.7), (76.3, -118.7), (205.4, -118.9), (205.4, -96.2), (76.1, -95.9), (76.0, -103.3), (42.7, -103.3)],
)  # fmt: skip
CONCOURSE_TOP = 8.0


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    lie = views.ground(height=GROUND - APRON)
    lie.rotation_euler = (math.atan(GROUND_SLOPE), 0, 0)  # the drawn ground climbs along v
    for outline in CONCOURSES:
        views.block("concourse", [tuple(place(u, v, 0)[:2]) for u, v in outline], CONCOURSE_TOP - APRON, foot=-3)
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", type=Path, nargs="?", const=REPO / "scenery" / "KRNO", help="the airport folder the GLB and its entry go into")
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
    report = measure_terminal(path, out / "main_terminal_measures.json", wanted.broken)
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(wanted.install, "KRNO", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
