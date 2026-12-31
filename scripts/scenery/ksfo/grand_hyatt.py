"""KSFO Grand Hyatt hotel: a tall slab of blue-green glass, hollow toward the airfield, with a grey core across it and a dark podium before it.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksfo/grand_hyatt.py --out .tmp/scenery/ksfo-grand-hyatt

    --out DIR      where the GLB, grand_hyatt_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --install      put the GLB and its entry into scenery/KSFO, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X,Y    build it wrong on purpose, to look at the fault (BREAKS has the names)
    --prove        build every fault of BREAKS in turn, and fail the run unless the gates named beside it fail

How it is put together. A Path is an upright wall seen from above, an Arc or a Line: at() turns metres along it, a height and metres proud of
it into a place. A Cell is a rectangle on a path with its look; lay() makes its faces, parted at the joints of the panes. ROWS holds every
row of panes and bands once, for the builder, the picture, the night and the gates.

Glass has a sheet of tiles, each one pane wide and one floor high (draw_glass), and a second one for its light; spot_of() chooses the tile.
Ribbed metal and slate share one sheet and one relief (draw_walls), each on its half, so their walls are cut where a half ends (tiled).

The slab, the block under its north end, the core and the house beside it are one closed shape (Body). roof() makes a rim and the slope behind
it and gives back the line in which a roof meets a higher wall; the wall begins on that line, so no roof runs on into a wall. Behind the walls
seen from behind or from the air set_back() moves the deck in, with a strip of roof between, and build_fields() lays the solar fields. The podium
(build_podium) is a closed shape with an open storey under it. Everything low is a house(), and what stands out of a wall is a bump(): frame,
box, windows, fins, uprights. These are closed shapes that end SUNK inside the wall they stand against.

Axes: metres, Z up. u is +X, along bearing 162.8, and v is +Y, along bearing 72.8, toward the airfield. All heights are h, over 2.5 m elevation;
place() turns u, v and h into the model's own numbers, and nothing else does. All curves share the centre CENTRE: t is the angle from +u toward
+v seen from there, r the distance, and s the metres along the front from its north end.

Sources: "brief" is docs/modelling/briefs/ksfo-grand-hyatt.md, whose tables give the sizes. L is lidar, M a photo with its solved camera,
F judged by eye on a photo, D the ground the app draws, S chosen because no source shows it. "Read" marks what was read again while building.
"""

import argparse
import json
import math
import random
import shutil
import struct
import sys
import tempfile
import zlib
from collections import Counter
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, shell, textures, views
from common.mesh import pillar, to_object, tube

AXIS = 162.8  # bearing of +u (L)
MODEL = "grand-hyatt.glb"
ENTRY = {  # brief, "What the app draws today, and what is hidden"
    "id": "grand-hyatt", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 37.6128991, "lon": -122.3939271, "height": 0, "rotation": 162.8},
    "replaces": ["way/628105463", "way/1155132559", "way/1182504365", "way/735435838"],
}  # fmt: skip
BREAKS = {  # what is built wrong, and the gates that have to fail
    "deck": ("6", "7"),  # the slab's deck laid level at 43.77
    "straight": ("3",),  # the front straight between its two ends
    "podium": ("12",),  # the podium's walls run down to the ground
    "bands": ("8",),  # bands 1.0 m high instead of 0.6
    "bars": ("10",),  # the bars keep the whole reflection of the glass
    "rooms": ("11",),  # every sixth room lit at random
}
BROKEN = set()  # the faults of this build

# ---------------------------------------------------------------- one rule for every point (brief)
GROUND = 1.00  # h of the real ground at the origin (L), where the model has its zero
SKIRT = -4.0
DEEPER = 0.03  # how much the feet of two shapes beside each other differ, so that they never lie in one plane
SUNK, SEAM = 0.03, 0.002  # how far one shape ends inside another (brief), and how far apart two stand that only touch
CENTRE = np.array([83.07, 60.19])  # L: front, back, podium, canopy and back podium fitted together


def place(u, v, h):
    """The model's own place of a point of the brief."""
    return np.array([u, v, h - GROUND])


def ground(_):
    """The height of the ground, toward which walls darken."""
    return GROUND


def polar(t, r):
    a = math.radians(t)
    return CENTRE + r * np.array([math.cos(a), math.sin(a)])


# ---------------------------------------------------------------- the slab (brief, "Masses": L)
FRONT_R, BACK_R, NORTH_T, SOUTH_T, PER_DEGREE = 101.95, 120.17, 189.05, 244.88, 1.7794  # PER_DEGREE: metres of s
FRONT_LONG, PANES = (SOUTH_T - NORTH_T) * PER_DEGREE, 76
PITCH = FRONT_LONG / PANES  # M: 1.29 to 1.31 in both July photos
RIM, OVERHANG = 44.87, 18.55  # the slab's one height, and its underside at both ends
NORTH_WEST, NORTH_IN, SHAFT_NORTH, SHAFT_SOUTH = (-28.30, 41.91), (-26.41, 32.05), (-29.05, 31.60), (-29.05, 24.20)
WEST, BLOCK_WEST, BLOCK_EAST, BLOCK_SOUTH, INNER = -29.60, -29.31, -20.20, -16.83, -8.10  # INNER is the v of the wall south of the core
SOUTH_WEST, SHAFT_IN, SHAFT_OUT, BACK_SOUTH = (35.01, -41.39), (32.28, -40.15), (28.32, -47.16), 241.2
SHAFT_TOP, SHAFT_DECK, SHAFT_LEAN = 44.25, 44.05, 0.143  # S: its deck; how much the top of its rim falls inward a metre
CORE = [(-31.6, -6.3), (-16.0, -6.25), (-10.6, -5.5), (-8.74, -4.96), (-13.9, 3.55), (-31.55, 3.55)]
CORE_RIM, STEP_V, CORE_PANES = 49.70, 3.55, 7  # STEP_V: where the slab's two decks meet, on the line of the core's north wall
HOUSE = [(-25.2, STEP_V), (-25.2, 12.9), (-18.5, 12.9), (-14.95, STEP_V)]
END_RECESS = 0.15  # M: how far the outer strip of an end wall lies back


class End(NamedTuple):
    """An end wall of the slab, in metres from the front's corner: its fin (M), and the name of its rows of rooms."""

    name: str
    fin: tuple


NORTH_END, SOUTH_END, END_PANES = End("north", (8.90, 9.30)), End("south", (8.70, 9.10)), 7
FIN_PROUD, FIN_UNDER = 0.25, 0.03

# ---------------------------------------------------------------- decks (brief, "Rules against dashes")
RIM_WIDE, DECK_FROM, RIM_FALL = 0.3, 0.6, 0.05  # rims fall so much a metre toward -v
# Those of the low roofs lean inward so much a metre instead. The cab's line of sight falls 0.049 to 0.051 a metre there: at 0.05 it saw the rims of
# podium and link edge-on, and their tops broke into dashes along the roof's line.
LOW_LEAN = 0.20
DECK_FALL, DECK_HIGH, NORTH_V = 0.028, 44.20, 44.2
# S: behind the walls that are seen from behind or from the air the deck begins STRIP_TO metres in. As near as elsewhere it showed through their top
# panels as dashes. The rim's dark inner side ends higher there, and a strip of roof falls from it to the deck: at the back by so much a metre that it
# turns away from a viewer behind, in the north and west by so little that he sees it steeply enough, and still turned away from the cab and the air.
# At the front's north corner the strip runs out over STRIP_PANES of the front's panes, which are 3.92 m long.
STRIP_TO, STRIP_PANES, STRIP_WEST, STRIP_BACK = 4.0, 3, 0.07, 0.19
CORE_DECK, HOUSE_TOP = (49.45, 3.5), (46.90, 12.9)  # height at a v
LEVEL_DECK = 43.77  # L: where the real deck lies; --break deck


def deck_north(_, v):
    return LEVEL_DECK - 0.02 if "deck" in BROKEN else DECK_HIGH - DECK_FALL * (NORTH_V - v)


def deck_south(_, v):
    return LEVEL_DECK if "deck" in BROKEN else DECK_HIGH - DECK_FALL * (STEP_V - v)


# The dark solar fields on the slab's deck: the plates of the brief's table, those that touch joined, and cut back to the strip behind the back.
# They lie within 0.6 m of the seven fields in the NAIP aerial of 20 May 2024, after one shift of the whole roof. The step between the decks parts
# the third.
FIELD_OVER, FIELD_UNDER, FIELD_SLANT = 0.15, 0.30, 0.20  # over the deck; how deep a field ends in it, and how much deeper a metre
FIELDS = (
    ((-20.8, 28.1), (-16.3, 18.2), (-13.7, 19.5), (-18.1, 29.9)),
    ((-17.0, 15.7), (-13.7, 10.2), (-11.2, 11.3), (-13.6, 17.5)),
    ((-12.1, 7.8), (-8.5, 3.75), (-6.0, 3.75), (-10.8, 9.5)),
    ((-8.2, 3.35), (-5.9, 0.8), (-4.5, 2.0), (-5.7, 3.35)),
    ((2.7, -8.9), (-1.3, -4.1), (-3.2, -2.0), (-5.6, 0.8), (-6.8, -0.8), (-5.6, -3.9), (-9.5, -7.4), (-7.8, -9.8), (-8.51, -11.0), (-4.66, -15.7)),
    ((-2.3, -17.0), (-0.4, -19.2), (7.1, -12.3), (5.3, -9.8)),
    ((19.0, -23.4), (9.1, -16.4), (3.7, -24.0), (3.76, -24.44), (7.09, -27.47), (7.9, -26.4), (6.26, -25.37), (10.04, -19.92), (17.9, -25.4)),
    ((28.4, -30.9), (21.8, -25.6), (20.53, -27.11), (16.4, -25.0), (12.5, -31.7), (14.97, -33.71), (22.35, -38.65), (27.16, -32.5), (32.0, -35.7),
     (33.4, -34.2)),
)  # fmt: skip


def falling(high, start, fall, until=-math.inf):
    """A roof that is high at a v and falls toward -v, as far as until."""
    return lambda _, v: high - fall * (start - max(v, until))


# ---------------------------------------------------------------- voids and the block under the north end (brief: M)
VOID_NORTH, VOID_SOUTH = 4, 72  # the panes at which the open corners end: s 5.23 and 94.1
GLASS_NORTH, GLASS_SOUTH = 105.0, 104.0  # r where the glass of the inner walls ends
SLATE_T, SLATE_R = 190.08, 111.3  # M, read: the slate in the north void is a box that comes forward to s 1.83, open to the west behind it
VOID_SOUTH_R = 112.4
LIP = 14.40  # the foot of the front over the north block, which stands back under it
BLOCK_R, BLOCK_S, BLOCK_T, BLOCK_END, BLOCK_PANES, BLOCK_SIDE_PANES = 102.50, (0.85, 10.10), 189.53, 112.93, 7, 8  # BLOCK_END: read, see ksfo.md
BLOCK_CORNERS = [(-27.5, 38.35), (-31.6, 37.55), (-31.6, 30.3)]
BLOCK_RIM, BLOCK_DECK = 15.10, 14.94  # S: a kerb, so that its edge stays level. Its top leans inward: the link runs over it
BLOCK_CELL = (6.60, 9.00, 2.05, 4.95)  # M, read: a window of two panes, 2.4 m wide as the brief has it, but from s 6.6
BLOCK_BAY = (0.95, 10.10, 4.64)  # M, read: under the glass of the north side runs a second band of it, darker in the photo; down to the ground (S)
LOW_FALL = 0.06

# ---------------------------------------------------------------- frame and box on the front (brief: L, M)
# M, read in three photos: the frame's dark south edge stands on the joint of panes 29 and 30, from s 37.86 to 38.20, not at 38.80 to 39.21
FRAME_PANES, FRAME_HEAD, FRAME_OUT, FRAME_EDGE, FRAME_END = (11, 29), 43.85, 0.30, 37.86, 38.20
BOX_PANES, BOX_END, BOX_FOOT, BOX_HEAD, BOX_OUT = (19, 33), 43.30, 10.14, 19.45, 0.90
EDGE_WIDE, EDGE_PROUD = 0.12, 0.05  # edges stand proud of their glass, so that no two lie in one plane
# How far the top of what stands out of a wall falls a metre: away from the cab, so inward on the walls that look to it. Read in the app: at the
# brief's 0.05 outward the sunlit tops of the podium's windows broke into pale dashes over the shaded slate.
TOP_FALL = 0.15

# ---------------------------------------------------------------- the front's foot (brief: M, F)
EDGE_FOOT, PLAIN_HEAD = 5.05, 5.86
ENTRANCE, ENTRANCE_HEAD, BAY, UPRIGHT_PROUD = (37.0, 46.0), 4.95, 2.25, 0.10
RIBBON_PANES = (17, 22)  # M, read in the photo of May 2022: a window in the grey wall, from s 29.0 northward past the picture's edge at 22.8
SLOT_PANES = (35, 36)  # M, read in two photos: s 45.6 to 48.0 and 46.2 to 48.8, so two whole panes
PODIUM_PANE = 45  # from here on the podium stands before the front's lower part

# ---------------------------------------------------------------- the podium (brief)
PODIUM_R, PODIUM_T, PODIUM_END, PODIUM_RIM, PODIUM_FOOT = 83.68, (221.46, 243.90), 112.8, 15.30, 5.55
PODIUM_DECK, PODIUM_FALL, PODIUM_LEVEL = 14.80, 0.10, 5.2
# S: from a straight line before the slab the roof falls on, under the slab too. Level as far as the slab, its last metres stood over the cab's line
# of sight across the rim, 0.1 to 0.3 m high, and drew a row of pale pixels; under the slab it drew dashes through the front's south corner.
VOID_FALL, FOLD_FROM = 0.08, 94.6  # how much a metre, and how far from CENTRE that line runs, square to the podium's middle
STOREY_DEEP, STOREY_FLOOR, STOREY_FALL, STOREY_PANE = 6.0, 1.30, 0.03, 49  # the joint of the front at which its back begins
# M, July 2019: on the south side the storey is shallow (the shade there asks for at least 1.5 m), and from FLUSH_R on a pale smooth wall stands flush
# with the slate as far as the shaft.
STOREY_SOUTH, FLUSH_R, FLUSH_BEHIND = 2.0, 102.4, 0.05
NOTCH_DEEP = 0.6


class Window(NamedTuple):
    """A window of the podium, as a box that stands out: r or t from and to, panes, how far proud."""

    reach: tuple
    panes: int
    proud: float


FRONT_WINDOW, NORTH_WINDOW, SOUTH_WINDOW = Window((223.65, 236.98), 12, 0.50), Window((91.6, 99.6), 5, 0.40), Window((91.4, 103.1), 7, 0.40)
WINDOW_FOOT, WINDOW_HEAD, WINDOW_EDGE = 5.75, 12.72, 0.20
NOTCHES = {"north": ((87.0, 88.0), (6.9, 11.7)), "south": ((87.0, 88.3), (6.7, 11.7))}  # r from and to; the heights of its pane

# ---------------------------------------------------------------- columns, canopy, low parts (brief)
COLUMN, PODIUM_COLUMN = 0.75, 0.70
NORTH_COLUMNS = ((190.25, 103.0), (190.22, 111.95))  # M, read: the second stands behind the slate, not at r 109.6, which lies inside it
SOUTH_COLUMNS = ((243.67, 102.6), (243.69, 108.6))  # M: 0.2 to 0.4 m north of the photo's place, so that they stand on the podium
PODIUM_COLUMNS = ((227.35, 84.6), (232.20, 84.6), (236.92, 84.6), (222.4, 84.6), (222.4, 88.0), (243.3, 89.6))  # the last one M, read
CANOPY_R, CANOPY_T, CANOPY_TOP, CANOPY_FOOT = 91.7, (209.25, 221.46), 5.55, 5.00
MAST, MAST_WIDE, MAST_TOP, STAY_END = (213.7, 95.1), 0.35, 8.9, (2.8, 12.9)
STAY_WIDE = 0.22  # M: about half the mast in the south photo. At 0.12 it was a pixel wide from the cab and broke into dots
LOW_TOP, BACK_LOW_R, BACK_LOW_T = 14.95, 127.1, (223.24, 240.1)
LOW_CORNERS = [(-29.45, -11.8), (-29.45, -21.4), (-16.2, -21.5), (-13.0, -19.0), (-8.0, -24.3)]
LOW_CELLS = ((-12.8, -11.8, 8.7, 10.1), (-21.0, -16.4, 8.7, 10.1))  # v from and to, height. M, read: the aerial shows a second one in the south
BLOCK_LOW_CELL = (-11.8, -8.3, 8.7, 10.1)  # the rest of the first one lies on the slab's own wall
LEDGE_U, LEDGE_V, LEDGE_RIM = (-31.5, WEST), (STEP_V, 24.5), 18.05
SHED_U, SHED_V, SHED_RIM = (-31.7, -29.05), (24.5, 30.3), 10.65
STRIP_U, STRIP_V, STRIP_TOP = -31.2, (-21.35, -6.3), 6.40
LINK_V, LINK_WEST, LINK_RIM, LINK_FOOT = (32.37, 36.09), -41.8, 18.00, 14.40

# ================================================================ rows of panes and bands: one table (brief, "Glass")
PANE, BAND, PANEL, SLOT = "pane", "band", "panel", "slot"


class Row(NamedTuple):
    """One row of cells: what they are, from which height to which, and the floor whose rooms they belong to, 1 at the top."""

    kind: str
    low: float
    high: float
    floor: int = 0


TOP_PANEL = 42.65  # the foot of the closed panel under the rim
FLOORS = (  # head of the panes, their foot, foot of the band under them (L, M)
    (42.65, 39.98, 39.37), (39.37, 37.00, 36.43), (36.43, 34.06, 33.48), (33.48, 31.13, 30.55),
    (30.55, 28.20, 27.63), (27.63, 25.20, 24.68), (24.68, 22.28, 21.73), (21.73, 19.55, OVERHANG),
)  # fmt: skip
BLOCK_UNDER = (TOP_PANEL, *(round(39.35 - 2.945 * n, 3) for n in range(7)))  # L: the south-west block's bands begin so high, and are 1.0 m high
BLOCK_FLOORS = (*((head, under + 1.02, under) for head, under in pairwise(BLOCK_UNDER)), (BLOCK_UNDER[-1], 19.55, OVERHANG))


def rooms(floors):
    """The closed panel at the top, and under it eight floors of panes, each with its band."""
    yield Row(PANEL, TOP_PANEL, RIM)
    for number, (head, foot, under) in enumerate(floors, 1):
        foot = under + 1.0 if "bands" in BROKEN else foot
        yield Row(PANE, foot, head, number)
        yield Row(BAND, under, foot, number)


def rows_of(name):
    """A stack of rows, from the top."""
    if name in ("guest", "south-west"):
        return tuple(rooms(FLOORS if name == "guest" else BLOCK_FLOORS))
    return ROWS[name]


ROWS = {  # M
    "over the lip": (Row(PANE, 15.35, OVERHANG), Row(BAND, LIP, 15.35)),
    "over the podium": (Row(PANE, 17.90, OVERHANG), Row(PANE, 15.35, 17.90), Row(BAND, LIP, 15.35)),
    "hall": (Row(PANE, 11.20, LIP), Row(BAND, 10.20, 11.20), Row(PANE, 6.66, 10.20), Row(BAND, PLAIN_HEAD, 6.66)),
    "block": (Row(BAND, 14.20, BLOCK_RIM), Row(PANE, 11.15, 14.20), Row(BAND, 10.00, 11.15), Row(PANE, 6.57, 10.00), Row(BAND, EDGE_FOOT, 6.57)),
    "box": (Row(BAND, 18.50, BOX_HEAD), Row(PANE, 15.30, 18.50), Row(PANE, 14.25, 15.30), Row(PANE, 11.15, 14.25), Row(BAND, BOX_FOOT, 11.15)),
    "window": (Row(BAND, 11.80, WINDOW_HEAD), Row(PANE, 10.85, 11.80), Row(PANE, 9.90, 10.85), Row(PANE, 6.65, 9.90), Row(BAND, WINDOW_FOOT, 6.65)),
    "ledge": (Row(BAND, 17.05, LEDGE_RIM), Row(PANE, 14.05, 17.05), Row(PANE, 11.05, 14.05), Row(PANE, 8.05, 11.05)),  # S
    "core": (Row(PANE, 10.65, 14.90), Row(PANE, STRIP_TOP, 10.65)),  # M, read: the aerial has the core's west face dark there; panes S
    "ribbon": (Row(PANE, 4.40, 5.20), Row(PANE, 1.60, 4.40)),  # M, read; its foot F, behind shrubs
    "link": (Row(BAND, 17.00, LINK_RIM), Row(PANE, 15.20, 17.00), Row(BAND, LINK_FOOT, 15.20)),  # F; M, read: a second band at its foot
}  # fmt: skip

# ---------------------------------------------------------------- lit rooms (brief, "Night"; owner's look A)
WARM, NEUTRAL = 0, 1
LIT = {  # wall: floor: its lit rooms, of three panes each and counted from pane 0: warm ones, neutral ones
    "front": {
        1: ((3, 4, 19), (13, 20)), 2: ((9, 16, 22), (8,)), 3: ((1, 12, 13), (5, 14)), 4: ((7, 18, 23), (17,)),
        5: ((3, 10, 20), (2,)), 6: ((6, 14), (15, 21)), 7: ((4, 11, 19), (18,)), 8: ((8, 9), (1,)),
    },
    "back": {1: ((3,), ()), 2: ((9, 10), ()), 4: ((5,), ()), 5: ((11,), ()), 6: ((2, 3), ()), 8: ((7,), ())},
    "north": {3: ((1,), ()), 6: ((0,), ())}, "south": {2: ((0,), ()), 5: ((1,), ())}, "west": {3: ((2,), ()), 6: ((4,), ())},
}  # fmt: skip
PUBLIC_DARK, DARK_BAY = 8, 5  # one bay of three panes in so many of the public floors is dark, and which one

# ================================================================ the picture of the glass
SHEET, COLUMNS, STOREYS = 1024, 8, 4  # pixels both ways; tiles, one pane wide and one floor high
FLOOR_HIGH, BAND_PART = 2.945, 0.61 / 2.945  # how much of a tile's height its band takes
# Storeys of the sheet, from its foot. The two without light share its lower half: walls seen edge-on take the smallest copies of the sheet, in which
# two storeys run into one, and unlit panes beside a lit storey glowed there at night. The bands of the dark panes adjoin the closed panels, so that
# small copies keep them light by day.
PANEL_STOREY, DARK_STOREY, ROOM_STOREY, PUBLIC_STOREY = range(STOREYS)
ROOM_COLUMNS = {(WARM, False): 1, (WARM, True): 3, (NEUTRAL, False): 5, (NEUTRAL, True): 7}  # kind of light, dimmed
BETWEEN_ROOMS = {WARM: (0, 2), NEUTRAL: (4, 6)}  # no room uses these tiles: they are lit only for the small copies of the sheet
PUBLIC_COLUMN, ENTRANCE_COLUMN = 1, 5
BAR, BAR_WIDE, LEVEL_BAR = "#14191C", 0.10, 0.05  # the level ones are thinner, so that a band keeps its lightness at 60 degrees
BAND_PAINT = "#A4D8DE"  # M: the bands have the glass's own hue in both photos
PANE_TONES = (0.8, -1.2, 0.0, 1.5, -0.6, 0.3, -1.5, 1.0)  # L*: the panes of the eight tiles differ by up to 3 (brief)
CURTAINED, CURTAIN, CURTAIN_WIDE = (1, 4, 6), "#6B7E82", 0.35  # M: tiles with a strip of curtain, which one pane in three takes
BAR_SHINE = 0.1  # the share of the glass's reflection a bar keeps
PANE_SHINE = (1.0, 0.85, 0.95, 0.90, 1.0, 0.80, 0.90, 0.97)  # that of the panes of the eight dark tiles: only this tells panes apart by day
ENTRANCE_SHINE = 0.25  # M, May 2022: the entrance's doors are dark by day
TALL_BAND = 1.2  # S: a band higher than this takes the tile of the closed panels, or its level bars would come out too thick
# The look guide's warm and neutral, and their levels (brief, "Night"). A pane gives its whole light at its head and SILL_LIGHT of it at its sill.
WARM_LIGHT, NEUTRAL_LIGHT, SILL_LIGHT, DIMMED = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64]), 0.65, 0.5
ROOM_LIGHTS, PUBLIC_LIGHT, ENTRANCE_LIGHT = {WARM: 0.46 * WARM_LIGHT, NEUTRAL: 0.42 * NEUTRAL_LIGHT}, 0.27 * NEUTRAL_LIGHT, 0.30 * NEUTRAL_LIGHT

# ================================================================ the picture of the closed walls: slate on its lower half, ribbed metal on its upper
WALLS = 1024  # pixels both ways
WALL_WHITE = 0.91  # how light a paint is drawn, so that no tone goes over 1; the material's own colour makes up for it


class Tile(NamedTuple):
    """One half of the sheet of the closed walls: the metres of wall it covers, along and up, a height where one begins, how far the one above it
    is moved along so that no mark repeats straight upward, and where the half begins on the sheet."""

    long: float
    high: float
    foot: float
    moved: float
    half: float


SLATE_TILE = Tile(8.0, 3.25, PODIUM_FOOT, 0.375, 0.0)  # three are as high as the podium (S: the brief's six courses, 3.19 m, made 2 percent higher)
RIB_TILE = Tile(9.6, 5.89, OVERHANG, 11 / 32, 0.5)  # two storeys, 32 ribs
RIB, GROOVE_WIDE, GROOVE_TONE, GROOVE_DEEP, RIB_RELIEF = 0.30, 0.05, 0.93, 0.03, 0.10  # brief; width and depth of a groove F
RIB_SHEETS, LIGHT_SHEETS, DARK_SHEETS = 16, (3, 1.04), (2, 0.97)  # in a storey: how many, how many differ, and their tone (brief; the dark ones M, F)
COURSES = (0.38, 0.60, 0.38, 0.85, 0.38, 0.60)  # brief
SHEET_LONG, SLATES, BROWNS, SLATE_VARIES = (1.2, 2.0), 5, 5, 0.06  # 30 sheets, five of them brown; the tone's variation is about 7 L* in all (M)
SLATE_BROWN, SLATE_JOINT, SLATE_RELIEF = "#726D6A", (0.02, 0.80), 0.003  # F; brief: a joint's width and tone; S: its depth


def lay_slates():
    """The sheets of one tile of slate, course by course from its foot: where each begins and ends along the wall, its tone, and whether it is brown.
    The first sheet of the highest course is the plain one, on which CALM lies."""
    chance, courses = random.Random("slate"), []
    for _ in COURSES:
        wide = [0.0]
        while not SHEET_LONG[0] <= min(wide) <= max(wide) <= SHEET_LONG[1]:
            wide = [chance.uniform(*SHEET_LONG) for _ in range(SLATES)]
            wide = [w * SLATE_TILE.long / sum(wide) for w in wide]
        start = chance.uniform(0, SLATE_TILE.long)
        ends = start + np.cumsum([0.0, *wide])
        courses.append([[a, b, 1 + chance.uniform(-SLATE_VARIES, SLATE_VARIES), False] for a, b in pairwise(ends)])
    calm = courses[COURSES.index(max(COURSES))][0]
    for sheet in chance.sample([sheet for course in courses for sheet in course if sheet is not calm], BROWNS):
        sheet[3] = True
    calm[2] = 1.0
    return courses


def calm_spots():
    """A spot of each half without joint, groove or tone, for faces that show no picture."""
    tall = COURSES.index(max(COURSES))
    a, b = lay_slates()[tall][0][:2]
    slate = (a + b) / 2 / SLATE_TILE.long % 1, (sum(COURSES[:tall]) + COURSES[tall] / 2) / sum(COURSES) / 2
    return {"slate": slate, "shaft_metal": (RIB / 2 / RIB_TILE.long, RIB_TILE.half + 0.125)}


CALM = calm_spots()

# ---------------------------------------------------------------- materials (brief, "Materials")
MATERIALS = {  # base, roughness, strength of the reflection, its colour
    "hotel_glass": ("#1E3034", 0.15, 0.60, (8, 19.5, 25)), "shaft_metal": ("#9A9EA6", 0.60, 1.0, (1, 1, 1)),
    "slate": ("#6E7077", 0.50, 1.0, (1, 1, 1)),
    "roof_matt": ("#E4E5E3", 0.90, 1.0, (1, 1, 1)), "frame_metal": ("#6A7076", 0.55, 1.0, (1, 1, 1)), "concrete": ("#C4C5C6", 0.85, 1.0, (1, 1, 1)),
    "dark_gap": ("#3A3C3E", 0.90, 0.3, (1, 1, 1)),
}  # fmt: skip
PICTURED = ("hotel_glass", "shaft_metal", "slate")  # those that keep their place on a picture
CEILING, LOW_TONE, DARK_TONE = 0.75, 0.85, 0.60  # tones of undersides, of the low walls and of the walls in the shade of a void


def plain(material, tone=1.0):
    return material, lambda _: tone, False, lambda *_: CALM.get(material, (0.5, 0.5)), ()


def tiled(material, tile, path, tone):
    """A wall whose picture lies on it in metres. The picture repeats along the wall by itself; upward the wall is cut where its half ends."""
    texel = 1 / WALLS

    def spot(p, centre, _):
        page = math.floor((centre[2] - tile.foot) / tile.high)
        up = min(max((p[2] - tile.foot) / tile.high - page, 0.0), 1.0)
        return path.along(p) / tile.long + page * tile.moved, tile.half + texel / 2 + up * (0.5 - texel)

    first, last = (math.floor((h - tile.foot) / tile.high) for h in (SKIRT, CORE_RIM))
    return material, lambda _: tone, False, spot, tuple((2, round(tile.foot + k * tile.high, 5)) for k in range(first, last + 1))


def metal(path, tone=1.0):
    return tiled("shaft_metal", RIB_TILE, path, tone)


def slates(path, tone=1.0):
    return tiled("slate", SLATE_TILE, path, tone)


ROOF, EDGE, DARK = plain("roof_matt"), plain("frame_metal"), plain("dark_gap")
# S: the cab sees the inner side of a far rim over the near one, and past a corner a piece of a low roof in the west. Both are about a pixel high,
# and in the paint of the decks they showed as a pale line and pale specks.
INNER_SIDE, LOW_ROOF = plain("roof_matt", 0.35), plain("roof_matt", 0.24)
WEST_LOOKS = (lambda line: metal(line, LOW_TONE), LOW_ROOF, plain("shaft_metal", LOW_TONE))
LEDGE_LOOKS = (WEST_LOOKS[0], DARK, WEST_LOOKS[2])  # its roof shone toward a low sun, past the foot of the north-west shaft
# M, May 2022: the wall beside the entrance has large smooth sheets, no ribs, as light as the panes over it; those in the open storey stand in shade.
SMOOTH, STOREY_WALL = plain("concrete"), plain("concrete", 0.50)


def light_of(wall, pane, floor):
    """The tile of a lit pane, as column and storey, or None for a dark one."""
    if wall in ("box", "hall"):
        return None if pane // 3 % PUBLIC_DARK == DARK_BAY else (PUBLIC_COLUMN, PUBLIC_STOREY)
    if wall == "entrance":
        return ENTRANCE_COLUMN, PUBLIC_STOREY
    room = pane // 3
    if "rooms" in BROKEN and wall in LIT and floor:
        return (ROOM_COLUMNS[WARM, False], ROOM_STOREY) if random.Random(f"{wall} {room} {floor}").randrange(6) == 0 else None
    for kind, lit in enumerate(LIT.get(wall, {}).get(floor, ())):
        if room in lit:
            return ROOM_COLUMNS[kind, pane == 3 * room + (7 * room + 5 * (floor - 1)) % 3], ROOM_STOREY
    return None


def spot_of(row, wall, pane):
    """Where a cell lies on the sheet: across, from its left to its right, and up. Dark ones take a tile by chance, half of them mirrored."""
    chance = random.Random(f"{wall} {pane} {row.low}")
    kind = PANEL if row.kind == BAND and row.high - row.low > TALL_BAND else row.kind
    lit = light_of(wall, pane, row.floor) if kind == PANE else None
    drawn = chance.random() < 1 / 3
    column = chance.choice([k for k in range(COLUMNS) if (k in CURTAINED) == drawn])
    column, storey = lit or (column, PANEL_STOREY if kind == PANEL else DARK_STOREY)
    across = (column / COLUMNS, (column + 1) / COLUMNS)[:: 1 if lit or chance.random() < 0.5 else -1]
    low, high = {PANE: (BAND_PART, 1.0), BAND: (0.0, BAND_PART), PANEL: (0.0, 1.0)}[kind]
    return across, ((storey + low) / STOREYS, (storey + high) / STOREYS)


def glazed(path, reach, row, wall, pane):
    """The look of one cell of glass from reach[0] to reach[1] along a wall. A piece of the cell keeps its place on the picture."""
    if row.kind == SLOT:
        return DARK
    a, b = (path.at(x, 0.0)[:2] for x in reach)
    way, (across, up) = b - a, spot_of(row, wall, pane)

    def spot(p, *_):
        return np.interp((p[:2] - a) @ way / (way @ way), (0, 1), across), np.interp(p[2], (row.low, row.high), up)

    return "hotel_glass", lambda _: 1.0, False, spot, ()


# ================================================================ walls seen from above
class Arc(NamedTuple):
    """A curved wall round CENTRE. faces is 1 where it looks away from the centre and -1 where it looks toward it; start is the t at which x is 0,
    turn how many degrees a metre of x takes; joints are the x between which it runs straight."""

    radius: float
    faces: int
    start: float
    turn: float
    joints: tuple

    def at(self, x, h, out=0.0):
        r = self.radius + self.faces * out
        if "straight" in BROKEN and self.radius == FRONT_R:
            ends = self.joints[0], self.joints[-1]
            line = np.array([polar(self.start + self.turn * j, r) for j in ends])
            return np.array([np.interp(x, ends, line[:, 0]), np.interp(x, ends, line[:, 1]), h])
        t = np.radians(self.start + self.turn * np.array(self.joints))
        u, v = CENTRE[0] + r * np.cos(t), CENTRE[1] + r * np.sin(t)
        return np.array([np.interp(x, self.joints, u), np.interp(x, self.joints, v), h])

    def out(self, x):
        return self.faces * (polar(self.start + self.turn * x, 1.0) - CENTRE)

    def along(self, p):
        t = math.degrees(math.atan2(p[1] - CENTRE[1], p[0] - CENTRE[0])) % 360
        return (t - self.start) / self.turn


class Line(NamedTuple):
    """A straight wall from a. side is 1 where one who walks from a to b has the outside on the right, else -1."""

    a: tuple
    b: tuple
    side: int = 1
    joints: tuple = ()

    @property
    def long(self):
        return math.dist(self.a, self.b)

    def way(self):
        return np.subtract(self.b, self.a) / self.long

    def out(self, _):
        way = self.way()
        return self.side * np.array([way[1], -way[0]])

    def at(self, x, h, out=0.0):
        return np.array([*(np.asarray(self.a, float) + self.way() * x + self.out(x) * out), h])

    def along(self, p):
        return float((np.asarray(p[:2], float) - self.a) @ self.way())


class Cell(NamedTuple):
    """A rectangle of a wall: from where to where along it, its foot and head, its look, and how far proud it stands."""

    x0: float
    x1: float
    low: float
    high: float
    look: tuple
    out: float = 0.0


def evenly(x0, x1, count):
    return tuple(round(float(x), 5) for x in np.linspace(x0, x1, count + 1))


def arc(radius, faces, reach, count):
    """A curved wall from one t to another in so many straight pieces."""
    turn = math.copysign(1.0, reach[1] - reach[0]) / math.radians(1) / radius
    return Arc(radius, faces, reach[0], turn, evenly(0.0, (reach[1] - reach[0]) / turn, count))


FRONT = Arc(FRONT_R, -1, NORTH_T, 1 / PER_DEGREE, evenly(0.0, FRONT_LONG, PANES))
BLOCK_FACE = Arc(BLOCK_R, -1, NORTH_T, 1 / PER_DEGREE, evenly(*BLOCK_S, BLOCK_PANES))  # x is s here too
JOINT = FRONT.joints


def stops(path, x0, x1):
    """The places between which a stretch of wall runs straight."""
    return [x0, *(x for x in path.joints if x0 + 1e-3 < x < x1 - 1e-3), x1]


def lay(mass, path, cells, height=lambda h, out: h):
    """The faces of some cells of a wall. height bends the head of what falls outward."""
    for cell in cells:
        for a, b in pairwise(stops(path, cell.x0, cell.x1)):
            low, high = height(cell.low, cell.out), height(cell.high, cell.out)
            corners = [path.at(a, low, cell.out), path.at(b, low, cell.out), path.at(b, high, cell.out), path.at(a, high, cell.out)]
            mass.add(corners, cell.look, (*path.out((a + b) / 2), 0))


def grid(path, joints, rows, wall, *, first=0, out=0.0):
    """The cells of a wall of glass: a column between each two joints, the first being pane number first."""
    return [
        Cell(a, b, row.low, row.high, glazed(path, (a, b), row, wall, pane), out)
        for pane, (a, b) in enumerate(pairwise(joints), first)
        for row in rows
    ]


def pierced(reach, heights, cells, look):
    """A plain stretch of wall with flush dark cells in it, all of one height: x from and to, foot and head."""
    (x0, x1), (low, high) = reach, heights
    if not cells:
        return [Cell(x0, x1, low, high, look)]
    foot, head = cells[0][2:]
    found = [Cell(x0, x1, low, foot, look), Cell(x0, x1, head, high, look)]
    edges = [x0, *(x for cell in cells for x in cell[:2]), x1]
    for number, (a, b) in enumerate(pairwise(edges)):
        if b - a > 1e-3:
            found.append(Cell(a, b, foot, head, DARK if number % 2 else look))
    return found


# ================================================================ roofs
def inset(ring, offs):
    """An outline, anticlockwise, with each side moved in by its own distance."""
    ring, offs = np.asarray(ring, float), np.asarray(offs, float)
    ways = np.roll(ring, -1, axis=0) - ring
    outs = np.column_stack([ways[:, 1], -ways[:, 0]]) / np.linalg.norm(ways, axis=1, keepdims=True)
    found = []
    for i, p in enumerate(ring):
        one, two = outs[i - 1], outs[i]
        if abs(one[0] * two[1] - one[1] * two[0]) < 1e-9:
            found.append(p - two * offs[i])
        else:
            found.append(np.linalg.solve([one, two], [one @ p - offs[i - 1], two @ p - offs[i]]))
    return found


# A side's rim, and where the deck begins behind it. SHORT is for an end too near a corner for the whole. BACKED is for a wall seen from behind: rim,
# end of its dark inner side, and end of the strip of roof behind that.
BARE, RIMMED, SHORT, WIDE = (0.0, 0.0), (RIM_WIDE, DECK_FROM), (0.15, 0.30), (0.40, 0.80)
BACKED = (*RIMMED, STRIP_TO)
FRONTED = (RIM_WIDE, 1.0)  # for the front, whose south half is seen from the air in the north-west
BACKED_STEP, BACKED_SLANT = (*RIMMED, 6.0), (RIM_WIDE, 0.90, STRIP_TO)  # for the step in the north end, and for the slanting wall in the north-west


class Rings(NamedTuple):
    """Three lines round a roof, each a point for every corner: the outer edge of its rim, the inner one, and the edge of its deck. ledge has the
    points, by corner, at which the dark inner side of a BACKED side ends and its strip of roof begins."""

    outer: list
    inner: list
    deck: list
    sides: list
    ledge: dict

    def profile(self, i):
        """The line in which the roof meets the higher wall on side i, from the side's first corner to its last."""
        j, count = (i + 1) % len(self.sides), len(self.sides)
        ledge = lambda k: [self.ledge[k]] if k in self.ledge else []
        start = [self.outer[i], self.inner[i], *ledge(i)] if self.sides[i - 1][0] else []
        end = [*ledge(j), self.inner[j], self.outer[j]] if self.sides[(i + 1) % count][0] else []
        return [*start, self.deck[i], self.deck[j], *end]


def rimmed(mass, corners, sides, rim, deck, *, lean=None, look=ROOF):
    """The rim round a roof: its top, which falls toward -v, or by lean a metre inward. deck gives the deck's height at u and v. A bare side
    meets a higher wall, or ends in an edge as high as the deck."""
    inner, edge = (inset(corners, [side[k] for side in sides]) for k in (0, 1))
    rings = Rings(
        [np.array([*p, rim]) for p in corners],
        [np.array([*q, rim + RIM_FALL * (q[1] - p[1]) if lean is None else rim - lean * max(sides)[0]]) for p, q in zip(corners, inner)],
        [np.array([*q, deck(*q)]) for q in edge],
        sides,
        {},
    )
    for i, side in enumerate(sides):
        j = (i + 1) % len(sides)
        if side[0]:
            mass.add([rings.outer[i], rings.outer[j], rings.inner[j], rings.inner[i]], look, shell.UP)
    return rings


def slopes(mass, rings, look=INNER_SIDE):
    """The steep strips from the rims down to the deck."""
    for i, side in enumerate(rings.sides):
        j = (i + 1) % len(rings.sides)
        if side[0]:
            mass.add([rings.inner[i], rings.inner[j], rings.deck[j], rings.deck[i]], look, shell.UP)


def set_back(corners, rings, far, rises):
    """The rings of a roof with the deck of its BACKED sides moved in to far, a point for every corner. rises gives for a corner the deck's height, a
    function of u and v, and how high over it the strip begins. Where such a side ends in an inner corner its strip runs out to nothing."""
    deck, ledge, long = list(rings.deck), {}, [len(side) > 2 for side in rings.sides]
    for i, p in enumerate(rings.deck):
        before, after = np.subtract(corners[i], corners[i - 1]), np.subtract(corners[(i + 1) % len(corners)], corners[i])
        inward = before[0] * after[1] - before[1] * after[0] < 0
        if (long[i - 1] or long[i]) and not (long[i - 1] != long[i] and inward):
            height, rise = rises(i)
            ledge[i] = np.array([*p[:2], height(*p[:2]) + rise])
            deck[i] = np.array([*far[i], height(*far[i])])
    return rings._replace(deck=deck, ledge=ledge)


def slope(mass, rings, deck, i, ends):
    """The dark inner side of side i's rim, and behind a BACKED side the strip of roof as far as the deck. ends are the strip's corners on the deck
    at its start."""
    j, inner, ledge = (i + 1) % len(rings.sides), rings.inner, rings.ledge
    if len(rings.sides[i]) == 2:
        mass.add([inner[i], inner[j], deck[j], deck[i]], INNER_SIDE, shell.UP)
        for k in (k for k in (i, j) if k in ledge):
            mass.add([inner[k], ledge[k], deck[k]], INNER_SIDE, shell.UP)
        return
    start, end = (ledge.get(k, deck[k]) for k in (i, j))
    mass.add([inner[i], inner[j], end, start], INNER_SIDE, shell.UP)
    mass.add([start, end, deck[j], *ends], ROOF, shell.UP)


def parted(mass, ring, deck, breaks=(), look=ROOF):
    """A roof's level or nearly level face over an outline, parted where its slope changes: at a v, or on a line. For a line breaks has a function
    that says how far a place lies beyond it."""
    parts = [[np.array([*p[:2], 0.0]) for p in ring]]
    for line in breaks:
        off = line if callable(line) else lambda p, v=line: p[1] - v
        parts = [part for whole in parts for part in shell.split(whole, [off(p) for p in whole]) if len(part) > 2]
    for part in parts:
        mass.add([(*p[:2], deck(*p[:2])) for p in part], look, shell.UP)


def rise(mass, line, tops, look, out):
    """A wall that begins on a line of points and ends at a height, or at one height for the line's first point and one for its last."""
    first, last = tops if isinstance(tops, tuple) else (tops, tops)
    mass.add([*line, (*line[-1][:2], last), (*line[0][:2], first)], look, (*out, 0))


def outward(a, b):
    """The outside of a side of an outline that runs anticlockwise."""
    return np.array([b[1] - a[1], a[0] - b[0]]) / math.dist(a[:2], b[:2])


# ================================================================ low blocks, and what stands out of a wall
def house(name, corners, sides, rim, deck, *, foot, breaks=(), walls=None, looks=None, lean=LOW_LEAN):
    """A low block: outline, its sides (BARE or RIMMED), the rim's height, and the deck's as a function of u and v. foot is a height, or a function
    of u and v that changes its slope only at the u of corners. walls gives the cells of a side by its number; looks are those of all other
    walls (a function of the side's Line), of the top and of the underside. lean is the rim's."""
    mass = shell.Shell(name, ground)
    side_look, top, under = looks or (lambda line: metal(line, LOW_TONE), ROOF, plain("shaft_metal", LOW_TONE))
    rings = rimmed(mass, corners, sides, rim, deck, lean=lean, look=top)
    slopes(mass, rings, INNER_SIDE if top is ROOF else top)
    parted(mass, rings.deck, deck, breaks, top)
    foot_at = foot if callable(foot) else lambda *_: foot
    for i, (a, b) in enumerate(zip(corners, [*corners[1:], corners[0]])):
        line, out = Line(tuple(a), tuple(b)), outward(a, b)
        if walls and i in walls:
            cells = walls[i](line)
            low = min(cell.low for cell in cells)
            lay(mass, line, cells)
            if min(foot_at(*a), foot_at(*b)) < low - 1e-3:
                mass.add([(*a, foot_at(*a)), (*b, foot_at(*b)), (*b, low), (*a, low)], side_look(line), (*out, 0))
        elif sides[i][0]:
            mass.add([(*a, foot_at(*a)), (*b, foot_at(*b)), (*b, rim), (*a, rim)], side_look(line), (*out, 0))
        else:
            mass.add([(*b, foot_at(*b)), (*a, foot_at(*a)), *rings.profile(i)], side_look(line), (*out, 0))
    if callable(foot):
        for u0, u1 in pairwise(sorted({round(float(p[0]), 5) for p in corners})):
            mass.add([(*p, foot_at(*p)) for p in _between(corners, u0, u1)], under, shell.DOWN)
    else:
        mass.add([(*p, foot) for p in corners], under, shell.DOWN)
    return mass.solid()


def _between(corners, u0, u1):
    """The part of a convex outline between two u."""
    ring = [np.array([*p, 0.0]) for p in corners]
    ring = shell.split(ring, [p[0] - u0 for p in ring])[1]
    return [p[:2] for p in shell.split(ring, [p[0] - u1 for p in ring])[0]]


def bump(name, path, cells, *, wholes, fall=-TOP_FALL, steps=None):
    """What stands out of a wall, as a closed shape: cells that cover it without a gap, each proud by its own out. The steps between them, its sides,
    its top and its underside are frame_metal. The top falls outward by fall a metre, or inward where that is negative. wholes are rectangles (x and
    height, from and to) that cover it: its back. steps gives other heights whose level faces slope: their fall, and the out at which they have
    that height."""
    mass = shell.Shell(name, ground)
    xs, hs = sorted({x for c in cells for x in (c.x0, c.x1)}), sorted({h for c in cells for h in (c.low, c.high)})
    outs = np.full((len(xs) + 1, len(hs) + 1), -SUNK)  # with a row of the wall round it
    for c in cells:
        outs[xs.index(c.x0) + 1 : xs.index(c.x1) + 1, hs.index(c.low) + 1 : hs.index(c.high) + 1] = c.out
    sloping = {hs[-1]: (fall, -SUNK if fall > 0 else max(c.out for c in cells if c.high == hs[-1]))} | (steps or {})
    height = lambda h, out: h - sloping[h][0] * (out - sloping[h][1]) if h in sloping else h
    lay(mass, path, cells, height)
    for x0, x1, low, high in wholes:
        for a, b in pairwise(stops(path, x0, x1)):
            mass.add([path.at(x, height(h, -SUNK), -SUNK) for x, h in ((a, low), (b, low), (b, high), (a, high))], EDGE, (*-path.out((a + b) / 2), 0))
    _sides(mass, path, (xs, hs), outs, height)
    return mass.solid()


def _sides(mass, path, lines, outs, height):
    """The faces between cells that stand proud by different outs, upright and level, as bump() has them."""
    xs, hs = lines
    for i, x in enumerate(xs):
        way = path.way() if isinstance(path, Line) else _onward(path, x)
        for (start, end), (one, two) in _steps(outs[i], outs[i + 1]):
            low, high = hs[start - 1], hs[end - 1]
            corners = [path.at(x, height(h, out), out) for h, out in ((low, one), (low, two), (high, two), (high, one))]
            mass.add(corners, EDGE, (*(way if one > two else -way), 0))
    for j, h in enumerate(hs):
        for (start, end), (under, over) in _steps(outs[:, j], outs[:, j + 1]):
            for a, b in pairwise(stops(path, xs[start - 1], xs[end - 1])):
                corners = [path.at(x, height(h, out), out) for x, out in ((a, under), (b, under), (b, over), (a, over))]
                mass.add(corners, EDGE, shell.UP if under > over else shell.DOWN)


def _onward(path, x):
    """The way a curved wall runs at one of its ends."""
    out = path.faces * path.out(x)
    way = np.array([-out[1], out[0]])
    return way * math.copysign(1, path.turn)


def _steps(one, two):
    """Where two neighbouring rows of depths differ: from which place to which, and both depths. Equal steps beside each other are one."""
    found, start = [], None
    for k in range(len(one)):
        pair = (one[k], two[k]) if one[k] != two[k] else None
        if start and start[1] != pair:
            found.append(((start[0], k), start[1]))
            start = None
        if pair and not start:
            start = (k, pair)
    return found


def post(name, path, reach, heights, *, proud, fall=-TOP_FALL):
    """An upright bar that stands out of a wall."""
    return bump(name, path, [Cell(*reach, *heights, EDGE, proud)], wholes=[(*reach, *heights)], fall=fall)


def column(name, spot, wide, foot, top):
    """A round column between two heights. Its ends slant by 0.2 a metre, so that nothing level lies hidden in what it meets; in the ground, flat."""
    radius, (u, v) = wide / 2, spot
    made = pillar(name, u, v, radius, foot - GROUND, top - GROUND, "concrete")
    for p in made.points:
        lean = 0.2 * ((p[0] - u) + radius)
        if abs(p[2] - (top - GROUND)) < 1e-6:
            p[2] += lean
        elif foot > GROUND and abs(p[2] - (foot - GROUND)) < 1e-6:
            p[2] -= lean
        p[2] += GROUND
    return made


def meet(p, d, q, e):
    """Where the line from p along d crosses the one from q along e."""
    k, _ = np.linalg.solve(np.column_stack([d, -np.asarray(e)]), np.subtract(q, p))
    return tuple(float(x) for x in np.asarray(p, float) + k * np.asarray(d, float))


# ================================================================ the slab, the block under its north end, the core and the house
BACK = Arc(BACK_R, 1, BACK_SOUTH, -1 / (math.radians(1) * BACK_R), ())


def back_wall():
    """The slab's back, from its south end. It ends where the straight wall south of the core meets it; the panes leave a closed strip there."""
    t = 180 + math.degrees(math.asin((CENTRE[1] - INNER) / BACK_R))
    long = (t - BACK_SOUTH) / BACK.turn
    return BACK._replace(joints=(*(round(PITCH * n, 5) for n in range(42)), round(long, 5)))


def end_wall(end):
    """An end wall of the slab from the front's corner, how far its outer strip runs, and that strip's far corner, moved back with it."""
    corner, side = (tuple(FRONT.at(0.0, 0)[:2]), 1) if end is NORTH_END else (tuple(FRONT.at(FRONT_LONG, 0)[:2]), -1)
    far, on = (NORTH_WEST, NORTH_IN) if end is NORTH_END else (SOUTH_WEST, SHAFT_IN)
    wall = Line(corner, far, side)
    there = meet(wall.at(0, 0, -END_RECESS)[:2], wall.way(), far, np.subtract(on, far))
    return wall, round(wall.along(there), 5), there


class Body:
    """The slab with what is one with it, as faces of one closed shape."""

    def __init__(self):
        self.mass = shell.Shell("slab", ground)
        self.back = back_wall()
        self.north, self.north_long, self.north_far = end_wall(NORTH_END)
        self.south, self.south_long, self.south_far = end_wall(SOUTH_END)
        self.back_joints = [tuple(self.back.at(x, 0)[:2]) for x in self.back.joints]
        self.shaft_corner = self.back_joints[0]
        west = Line(NORTH_WEST, NORTH_IN)
        t = NORTH_T + JOINT[VOID_NORTH] / PER_DEGREE
        self.void = [tuple(polar(t, GLASS_NORTH)), tuple(polar(SLATE_T, GLASS_NORTH)), tuple(polar(SLATE_T, SLATE_R)), tuple(polar(t, SLATE_R))]
        self.void.append(meet(self.void[3], polar(t, 1.0) - CENTRE, NORTH_WEST, west.way()))
        self.void_south = polar(NORTH_T + JOINT[VOID_SOUTH] / PER_DEGREE, VOID_SOUTH_R)
        self.core_corner = (BLOCK_WEST, float(np.interp(BLOCK_WEST, *zip(CORE[0], CORE[1]))))

    def outline(self):
        """The slab over the voids, anticlockwise from the front's south end, and what each side is: BARE along core and house, BACKED at the north
        end, in the west and at the back, else RIMMED."""
        front = [tuple(FRONT.at(x, 0)[:2]) for x in JOINT[::-1]]
        jog, jog_south = NORTH_END.fin[1] - SUNK, SOUTH_END.fin[1] - SUNK
        north = [tuple(self.north.at(jog, 0, out)[:2]) for out in (0, -END_RECESS)]
        south = [tuple(self.south.at(jog_south, 0, out)[:2]) for out in (-END_RECESS, 0)]
        west = [self.north_far, NORTH_IN, SHAFT_NORTH, SHAFT_SOUTH, (WEST, SHAFT_SOUTH[1])]
        inner = [(WEST, STEP_V), *HOUSE, CORE[4], CORE[3], CORE[2], CORE[1]]
        block = [self.core_corner, (BLOCK_WEST, BLOCK_SOUTH), (BLOCK_EAST, BLOCK_SOUTH), (BLOCK_EAST, INNER)]
        points = [*front, *north, *west, *inner, *block, *self.back_joints[::-1], SHAFT_IN, self.south_far, *south]
        first = len(front) + len(north) + len(west)
        sides = [FRONTED] * PANES + [BACKED, BACKED_STEP, BACKED, BACKED_SLANT] + [BACKED] * (len(west) - 1) + [BARE] * len(inner)
        sides += [BACKED, BACKED, RIMMED, RIMMED] + [BACKED] * (len(self.back_joints) - 1)  # the south-west block's, the wall beside it, the back
        return points, sides + [RIMMED] * (len(points) - len(sides)), first

    # ---------------------------------------------------------------- roofs
    def roofs(self):
        """The slab's two decks behind their rim with the step between them, the core, and the house."""
        points, sides, first = self.outline()
        rings = self._backed(points, rimmed(self.mass, points, sides, RIM, deck_north), first)
        south = [np.array([*p[:2], deck_south(*p[:2])]) for p in rings.deck]
        corner = first + 1 + len(HOUSE)  # the core's north corner, where the step between the decks begins
        cuts, crossing = {"north": [], "south": []}, None
        for i, side in enumerate(sides):
            j = (i + 1) % len(sides)
            if not side[0]:
                continue
            quads = [[rings.inner[i], rings.inner[j], deck[j], deck[i]] for deck in (south, rings.deck)]
            off = [p[1] - STEP_V for p in quads[0]]
            if min(off) < 0 < max(off) and i < PANES:
                quads = [shell.split(quad, off)[k] for k, quad in enumerate(quads)]
                for name, quad in zip(("south", "north"), quads):
                    cuts[name] += [p for p in quad if abs(p[1] - STEP_V) < 2e-5]
                    self.mass.add(quad, INNER_SIDE, shell.UP)
                crossing = i if rings.deck[i][1] < STEP_V <= rings.deck[j][1] else crossing
            else:
                deck = rings.deck if i < corner and max(off) > 0 else south
                slope(self.mass, rings, deck, i, deck[i - STRIP_PANES : i] if i == PANES else [deck[i]])
        self._decks(rings.deck, south, crossing, corner, cuts)
        profile = rings.profile
        lower = lambda i: [south[k] for k in (i, (i + 1) % len(sides))]
        met = {i: profile(i) for i in range(first, corner)} | {i: lower(i) for i in range(corner, corner + 3)}
        last = corner + 3
        end = lower(last)
        met[last] = [*end, rings.ledge[last + 1], rings.inner[last + 1], rings.outer[last + 1]]
        self._core([met[i] for i in range(first, last + 1)])

    @staticmethod
    def _backed(points, rings, first):
        """The rings with the deck of the BACKED sides moved in; first is the first corner after those of the north and west. At the front's north
        corner the strip ends on the edge of the front's deck, whose points there rise with it. Behind the slanting wall it ends on a line along v,
        or it would turn toward the cab."""
        far, slant = inset(points, [side[-1] for side in rings.sides]), rings.sides.index(BACKED_SLANT)
        far[slant] = np.array(meet(far[slant], np.subtract(points[slant], points[slant - 1]), far[slant + 1], (0.0, 1.0)))
        wide = dict.fromkeys(range(len(points)), STRIP_TO - DECK_FROM)
        wide |= {
            i: far[k][0] - rings.deck[k][0]
            for i, k in ((slant + 1, slant + 1), (slant + 2, slant + 1), *((i, slant) for i in range(PANES, slant + 1)))
        }
        rings = set_back(points, rings, far, lambda i: (deck_north, STRIP_WEST * wide[i]) if i <= first else (deck_south, STRIP_BACK * wide[i]))
        deck, ledge, out = rings.deck, rings.ledge, outward(points[PANES], points[PANES + 1])
        deck[PANES] = ledge.pop(PANES)
        behind = lambda k: float((deck[PANES] - deck[k])[:2] @ out)
        for k in range(PANES - STRIP_PANES + 1, PANES):
            deck[k][2] = np.interp(behind(k), (0.0, behind(PANES - STRIP_PANES)), (deck[PANES][2], deck[PANES - STRIP_PANES][2]))
        return rings

    def _decks(self, north, south, crossing, corner, cuts):
        """Both decks and the step, on the line of points in which each reaches it."""
        lines = {}
        for name, height in (("north", deck_north), ("south", deck_south)):
            line = sorted(cuts[name], key=lambda p: -p[0])
            line = [p for k, p in enumerate(line) if k == 0 or math.dist(p, line[k - 1]) > 1e-4]
            lines[name] = [*line, np.array([*CORE[4], height(*CORE[4])])]
        around = [north[k] for k in range(crossing + 1, corner + 1) if not PANES - STRIP_PANES < k <= PANES]  # those lie on the strip's side
        self.mass.add([lines["north"][-2], *around], ROOF, shell.UP)
        self.mass.add([*south[corner:], *south[: crossing + 1], lines["south"][-2]], ROOF, shell.UP)
        step = [*lines["north"], *lines["south"][:0:-1]]
        self.mass.add(step, metal(Line(CORE[4], tuple(lines["north"][0][:2])), LOW_TONE), (0, 1, 0))

    def _core(self, met):
        """Core and house, over the lines in which the slab's roof meets them: along the core's north wall, round the house, round the prow."""
        core = rimmed(self.mass, CORE, [RIMMED] * len(CORE), CORE_RIM, falling(*CORE_DECK, DECK_FALL))
        slopes(self.mass, core)
        self.mass.add(core.deck, ROOF, shell.UP)
        top = falling(*HOUSE_TOP, DECK_FALL)
        self.mass.add([(*p, top(*p)) for p in HOUSE[::-1]], ROOF, shell.UP)
        for line in met[1:4]:
            a, b = line[0], line[-1]
            rise(self.mass, line, (top(*a[:2]), top(*b[:2])), metal(Line(tuple(a[:2]), tuple(b[:2]))), -outward(a, b))
        high = lambda p: (*p, top(*p))
        north = [*met[0], high(HOUSE[0]), high(HOUSE[3]), *met[4], (*CORE[4], CORE_RIM), (*CORE[5], CORE_RIM)]
        north += [(*CORE[5], SKIRT), (*met[0][0][:2], SKIRT)]
        self.mass.add(north, metal(Line(CORE[4], CORE[5])), (0, 1, 0))
        for line in met[5:8]:
            rise(self.mass, line, CORE_RIM, metal(Line(tuple(line[-1][:2]), tuple(line[0][:2]))), -outward(line[0], line[-1]))
        south = [*met[8], (*self.core_corner, SKIRT), (*CORE[0], SKIRT), (*CORE[0], CORE_RIM), (*CORE[1], CORE_RIM)]
        self.mass.add(south, metal(Line(CORE[0], CORE[1])), (0, -1, 0))
        west = Line(CORE[5], CORE[0])
        rows = rows_of("core")
        lay(self.mass, west, grid(west, evenly(0.0, west.long, CORE_PANES), rows, "core"))
        lay(self.mass, west, [Cell(0.0, west.long, SKIRT, rows[-1].low, metal(west)), Cell(0.0, west.long, rows[0].high, CORE_RIM, metal(west))])

    # ---------------------------------------------------------------- the front
    def front(self):
        """The front's glass and what is under it. Behind frame and box runs a plain wall."""
        cells = []
        for pane, reach in enumerate(pairwise(JOINT)):
            hidden = covered(pane)
            for wall, row in front_rows(pane):
                look = glazed(FRONT, reach, row, wall, pane)
                pieces = ((row.low, min(row.high, hidden[0])), (max(row.low, hidden[1]), row.high)) if hidden else ((row.low, row.high),)
                cells += [Cell(*reach, low, high, look) for low, high in pieces if high - low > 1e-3]
            if hidden:
                cells.append(Cell(*reach, *hidden, metal(FRONT, DARK_TONE)))
        edge, end, last = BLOCK_S[1], JOINT[PODIUM_PANE], JOINT[VOID_SOUTH]
        (first, final), ribbon = (JOINT[k] for k in RIBBON_PANES), rows_of("ribbon")
        cells += grid(FRONT, JOINT[RIBBON_PANES[0] : RIBBON_PANES[1] + 1], ribbon, "ribbon", first=RIBBON_PANES[0])
        cells += [
            Cell(edge, JOINT[8], EDGE_FOOT, LIP, EDGE), Cell(edge, JOINT[8], SKIRT, EDGE_FOOT, SMOOTH),
            Cell(JOINT[8], first, SKIRT, PLAIN_HEAD, SMOOTH), Cell(final, ENTRANCE[0], SKIRT, PLAIN_HEAD, SMOOTH),
            Cell(first, final, SKIRT, ribbon[-1].low, SMOOTH), Cell(first, final, ribbon[0].high, PLAIN_HEAD, SMOOTH),
            Cell(*ENTRANCE, ENTRANCE_HEAD, PLAIN_HEAD, SMOOTH),
            Cell(ENTRANCE[1], end, SKIRT, PLAIN_HEAD, plain("shaft_metal", 0.75)),
            Cell(end, last, SKIRT, PODIUM_FOOT, STOREY_WALL), Cell(end, last, PODIUM_FOOT, LIP, metal(FRONT, DARK_TONE)),
        ]  # fmt: skip
        bays = evenly(*ENTRANCE, round((ENTRANCE[1] - ENTRANCE[0]) / BAY))
        cells += [cell._replace(low=SKIRT) for cell in grid(FRONT, bays, (Row(PANE, GROUND, ENTRANCE_HEAD),), "entrance")]
        lay(self.mass, FRONT, cells)

    def lip(self):
        """The front's underside over the block, which stands back under it, and the upright side beside the block."""
        joints = stops(FRONT, JOINT[VOID_NORTH], BLOCK_S[1])
        back = stops(BLOCK_FACE, JOINT[VOID_NORTH], BLOCK_S[1])[::-1]
        ring = [*(FRONT.at(x, LIP) for x in joints), *(BLOCK_FACE.at(x, LIP) for x in back)]
        self.mass.add(ring, plain("shaft_metal", CEILING), shell.DOWN)
        a, b = FRONT.at(BLOCK_S[1], 0), BLOCK_FACE.at(BLOCK_S[1], 0)
        side = Line(tuple(a[:2]), tuple(b[:2]))
        lay(self.mass, side, [Cell(0.0, side.long, SKIRT, LIP, EDGE)])

    # ---------------------------------------------------------------- ends, back and west
    def ends(self):
        """Both end walls over the voids: seven panes, the wall behind the fin, and a strip of a pane and a half that lies back."""
        for end, wall, long in ((NORTH_END, self.north, self.north_long), (SOUTH_END, self.south, self.south_long)):
            jog, rows = end.fin[1] - SUNK, rows_of("guest")
            strip = (jog, round(jog + (long - jog) * 2 / 3, 5), long)
            lay(self.mass, wall, grid(wall, evenly(0.0, end.fin[0], END_PANES), rows, end.name))
            lay(self.mass, wall, [Cell(end.fin[0], jog, OVERHANG, RIM, metal(wall))])
            lay(self.mass, wall, grid(wall, strip, rows, "strip", out=-END_RECESS))
            corners = [wall.at(jog, h, out) for h, out in ((OVERHANG, 0), (OVERHANG, -END_RECESS), (RIM, -END_RECESS), (RIM, 0))]
            self.mass.add(corners, EDGE, (*wall.way(), 0))

    def sides(self):
        """The walls of the west and the back."""
        high, base = rows_of("guest"), rows_of("over the lip")
        walls = (  # from, to, panes, rows, name, tone of the wall under the glass
            (self.north_far, NORTH_IN, 8, high, "north-west", None),
            ((WEST, SHAFT_SOUTH[1]), (WEST, STEP_V), 16, (*high, base[0]), "west", LOW_TONE),
            (self.core_corner, (BLOCK_WEST, BLOCK_SOUTH), 8, (*rows_of("south-west"), *base), "south-west", LOW_TONE),
            ((BLOCK_WEST, BLOCK_SOUTH), (BLOCK_EAST, BLOCK_SOUTH), 7, (*rows_of("south-west"), *base), "south-west", LOW_TONE),
            ((BLOCK_EAST, BLOCK_SOUTH), (BLOCK_EAST, INNER), 7, (*rows_of("south-west"), *base), "south-west", LOW_TONE),
            ((BLOCK_EAST, INNER), self.back_joints[-1], 3, (*high, *base), "inner", LOW_TONE),
            (SHAFT_IN, self.south_far, 2, high, "south return", None),
        )
        for a, b, panes, rows, name, tone in walls:
            line = Line(a, b)
            lay(self.mass, line, grid(line, evenly(0.0, line.long, panes), rows, name))
            if tone:
                cells = [(a[1] - top, a[1] - foot, *h) for foot, top, *h in (BLOCK_LOW_CELL,)] if a == self.core_corner else []
                lay(self.mass, line, pierced((0.0, line.long), (SKIRT, rows[-1].low), cells, metal(line, tone)))
        lay(self.mass, self.back, grid(self.back, self.back.joints[:-1], (*high, *base), "back"))
        long = self.back.joints[-2:]
        lay(self.mass, self.back, [Cell(*long, SKIRT, RIM, metal(self.back)), Cell(0.0, long[0], SKIRT, LIP, metal(self.back, LOW_TONE))])
        for a, b in ((SHAFT_SOUTH, (WEST, SHAFT_SOUTH[1])), (self.shaft_corner, SHAFT_IN)):
            line = Line(a, b)
            lay(self.mass, line, [Cell(0.0, line.long, SKIRT, RIM, metal(line))])

    # ---------------------------------------------------------------- the open corners
    def block(self):
        """The low block under the north end: its walls, and its roof, which is the floor of the open corner. The slab's walls rise from that."""
        inner = JOINT[VOID_NORTH]
        face = stops(BLOCK_FACE, BLOCK_S[0], inner)[::-1]
        far = tuple(polar(BLOCK_T, BLOCK_END))
        ring = [*(tuple(BLOCK_FACE.at(x, 0)[:2]) for x in face), far, *BLOCK_CORNERS, (SHAFT_NORTH[0], BLOCK_CORNERS[-1][1]), SHAFT_NORTH, NORTH_IN]
        ring += self.void[::-1]
        open_sides = len(face) + len(BLOCK_CORNERS) + 1
        rings = rimmed(self.mass, ring, [RIMMED] * open_sides + [BARE] * (len(ring) - open_sides), BLOCK_RIM, block_deck, lean=LOW_LEAN)
        slopes(self.mass, rings)
        self.mass.add(rings.deck, ROOF, shell.UP)
        self._block_walls(far, ring[len(face) : open_sides + 1])
        met = [rings.profile(i) for i in range(open_sides, len(ring))]
        self._void_walls(met)

    def _block_walls(self, far, corners):
        """The block's face and north side with their glass, and its plain west walls."""
        rows, inner = rows_of("block"), JOINT[VOID_NORTH]
        cells = grid(BLOCK_FACE, BLOCK_FACE.joints, rows, "block")
        under = [cell for cell in cells if cell.high <= LIP]
        for cell in (cell for cell in cells if cell.high > LIP):  # the top row, cut where the front hangs before it
            under += [cell._replace(x1=min(cell.x1, inner))] if cell.x0 < inner - 1e-3 else []
            under += [cell._replace(x0=max(cell.x0, inner), high=LIP)] if cell.x1 > inner + 1e-3 else []
        lay(self.mass, BLOCK_FACE, under)
        x0, x1, *heights = BLOCK_CELL
        around = [cell for cell in pierced(BLOCK_S, (SKIRT, EDGE_FOOT), [BLOCK_CELL], SMOOTH) if cell.look is not DARK]
        lay(self.mass, BLOCK_FACE, [*around, *grid(BLOCK_FACE, evenly(x0, x1, 2), (Row(PANE, *heights),), "block window")])
        side = Line(tuple(BLOCK_FACE.at(BLOCK_S[0], 0)[:2]), far)
        lay(self.mass, side, grid(side, evenly(0.0, side.long, BLOCK_SIDE_PANES), rows, "block side"))
        x0, x1, head = BLOCK_BAY
        bay = [cell._replace(low=SKIRT) for cell in grid(side, evenly(x0, x1, 7), (Row(PANE, GROUND, head),), "block bay")]
        bay += [Cell(0.0, x0, SKIRT, head, SMOOTH), Cell(x1, side.long, SKIRT, head, SMOOTH), Cell(0.0, side.long, head, EDGE_FOOT, SMOOTH)]
        lay(self.mass, side, bay)
        for a, b in pairwise(corners):
            line = Line(a, b)
            lay(self.mass, line, [Cell(0.0, line.long, SKIRT, BLOCK_RIM, metal(line, LOW_TONE))])

    def _void_walls(self, met):
        """The slab's walls round the open corner, each on the line in which the block's roof meets it."""
        shaft, jog, low, turn, back, side, front, glass = met
        wall = lambda line, tone=1.0: metal(Line(tuple(line[-1][:2]), tuple(line[0][:2])), tone)
        west = Line(SHAFT_NORTH, SHAFT_SOUTH)
        foot = [(*SHAFT_NORTH, RIM), (*SHAFT_SOUTH, RIM), (*SHAFT_SOUTH, SKIRT), (*shaft[0][:2], SKIRT)]
        self.mass.add([*shaft, *foot], metal(west), (-1, 0, 0))
        rise(self.mass, jog, RIM, wall(jog), -outward(jog[0], jog[-1]))
        for line, look in (
            *((line, wall(line, LOW_TONE)) for line in (low, turn)),
            *((line, slate_wall(line)) for line in (back, side, front)),
        ):
            rise(self.mass, line, OVERHANG, look, -outward(line[0], line[-1]))
        a, b = (tuple(p) for p in (FRONT.at(JOINT[VOID_NORTH], 0)[:2], BLOCK_FACE.at(JOINT[VOID_NORTH], 0)[:2]))
        inner, wide = Line(a, self.void[0]), math.dist(a, b)
        row = Row(PANE, LIP, OVERHANG)
        lay(self.mass, inner, [Cell(0.0, wide, LIP, OVERHANG, glazed(inner, (0.0, wide), row, "void", 0))])
        rise(self.mass, glass, OVERHANG, glazed(inner, (wide, inner.long), row, "void", 1), -outward(glass[0], glass[-1]))

    def ceilings(self):
        """The slab's undersides over both open corners, the walls of the south one, and the foot of the whole."""
        north = [*(tuple(FRONT.at(x, 0)[:2]) for x in JOINT[: VOID_NORTH + 1]), *self.void, self.north_far]
        north += [tuple(self.north.at(NORTH_END.fin[1] - SUNK, 0, out)[:2]) for out in (-END_RECESS, 0)]
        south = [*(tuple(FRONT.at(x, 0)[:2]) for x in JOINT[VOID_SOUTH:])]
        south += [tuple(self.south.at(SOUTH_END.fin[1] - SUNK, 0, out)[:2]) for out in (0, -END_RECESS)]
        south += [self.south_far, SHAFT_IN, tuple(self.void_south)]
        for ring in (north, south):
            self.mass.add([(*p, OVERHANG) for p in ring], plain("shaft_metal", CEILING), shell.DOWN)
        corner = tuple(FRONT.at(JOINT[VOID_SOUTH], 0)[:2])
        inner, back = Line(corner, tuple(self.void_south), -1), Line(tuple(self.void_south), SHAFT_IN, -1)
        glass, level = GLASS_SOUTH - FRONT_R, PODIUM_DECK - PODIUM_FALL * PODIUM_LEVEL - VOID_FALL * (GLASS_SOUTH - FOLD_FROM) - 0.30
        cells = grid(inner, evenly(0.0, glass, 2), (Row(PANE, level, OVERHANG),), "void")
        dark = metal(inner, DARK_TONE)
        lay(self.mass, inner, [*cells, Cell(0.0, glass, SKIRT, level, dark), Cell(glass, inner.long, SKIRT, OVERHANG, dark)])
        lay(self.mass, back, [Cell(0.0, back.long, SKIRT, OVERHANG, metal(back, DARK_TONE))])
        self.mass.add([(*p, SKIRT) for p in self.footprint()], plain("shaft_metal"), shell.DOWN)

    def footprint(self):
        """The outline of everything that stands in the ground, anticlockwise from the south end of the front's lower part."""
        front = [FRONT.at(x, 0)[:2] for x in stops(FRONT, BLOCK_S[1], JOINT[VOID_SOUTH])[::-1]]
        block = [BLOCK_FACE.at(x, 0)[:2] for x in BLOCK_FACE.joints[::-1]]
        west = [polar(BLOCK_T, BLOCK_END), *BLOCK_CORNERS, (SHAFT_NORTH[0], BLOCK_CORNERS[-1][1]), SHAFT_SOUTH, (WEST, SHAFT_SOUTH[1])]
        core = [(WEST, STEP_V), CORE[5], CORE[0], self.core_corner]
        south = [(BLOCK_WEST, BLOCK_SOUTH), (BLOCK_EAST, BLOCK_SOUTH), (BLOCK_EAST, INNER), *self.back_joints[::-1], SHAFT_IN, self.void_south]
        return [*front, *block, *west, *core, *south]

    def solid(self):
        for part in (self.roofs, self.front, self.lip, self.ends, self.sides, self.block, self.ceilings):
            part()
        return self.mass.solid()


def block_deck(u, v):
    return falling(BLOCK_DECK, NORTH_V, LOW_FALL)(u, v)


def slate_wall(line):
    """The slate box in the north void, on a line of points that runs with the outside on its left."""
    return slates(Line(tuple(line[-1][:2]), tuple(line[0][:2])))


def covered(pane):
    """Between which heights frame or box stand before a pane of the front, or None. The upper one is where its falling top meets the wall: from the
    cab the plain wall showed over the top of the box as dark dots."""
    in_frame, in_box = FRAME_PANES[0] <= pane < FRAME_PANES[1], BOX_PANES[0] <= pane < BOX_PANES[1]
    if not (in_frame or in_box):
        return None
    head, out = (FRAME_HEAD, FRAME_OUT) if in_frame else (BOX_HEAD, BOX_OUT)
    return BOX_FOOT if in_box else OVERHANG, round(head - TOP_FALL * (out + EDGE_PROUD), 5)


def front_rows(pane):
    """The rows of one column of the front, each with the name under which its light is looked up."""
    panel, *guest = rows_of("guest")
    above = panel._replace(low=covered(pane)[1]) if FRAME_PANES[0] <= pane < FRAME_PANES[1] else panel  # M: a bar runs along the frame's head
    yield from (("front", row) for row in (above, *guest))
    if VOID_NORTH <= pane < BOX_PANES[1]:
        yield from (("lip", row) for row in rows_of("over the lip"))
    elif BOX_PANES[1] <= pane < VOID_SOUTH:
        for number, row in enumerate(rows_of("over the podium")):
            yield "lip", row._replace(kind=SLOT) if number == 0 and pane in SLOT_PANES else row
    if 8 <= pane < PODIUM_PANE:
        yield from (("hall" if row.low == 6.66 else "lip", row) for row in rows_of("hall"))


# ================================================================ what stands before the front
def framed(path, reach, heights, joints, rows, *, wall, out, wide, first=0, head=True, foot=True):
    """The cells of a window with a frame round it: glass that is out proud, and edges EDGE_PROUD before it. wide is the width of the edges at its
    start, at its end, and at head and foot."""
    (x0, x1), (low, high), proud = reach, heights, out + EDGE_PROUD
    left, right, level = x0 + wide[0], x1 - wide[1], wide[2]
    top, under = high - level if head else high, low + level if foot else low
    cells = [Cell(x0, left, low, high, EDGE, proud), Cell(right, x1, low, high, EDGE, proud)]
    cells += [Cell(left, right, top, high, EDGE, proud)] if head else []
    cells += [Cell(left, right, low, under, EDGE, proud)] if foot else []
    for pane, (a, b) in enumerate(pairwise(joints), first):
        for row in rows:
            r0, r1, h0, h1 = max(a, left), min(b, right), max(row.low, under), min(row.high, top)
            if h1 - h0 > 1e-3 and r1 - r0 > 1e-3:
                cells.append(Cell(r0, r1, h0, h1, glazed(path, (a, b), row, wall, pane), out))
    cells = [cell._replace(**{k: round(getattr(cell, k), 5) for k in ("x0", "x1", "low", "high")}) for cell in cells]
    return [cell for cell in cells if cell.x1 > cell.x0]


def build_bay():
    """The field of the front that stands out, down to the slab's underside in the north, and the glass box under it, as one shape. Their upright
    edges stand proud. The level ones are bars of the picture: as geometry they were a fifth of a pixel high from the cab and broke into dots."""
    (first, last), (start, end), (panel, *rows) = FRAME_PANES, BOX_PANES, rows_of("guest")
    x0, x1, turn = JOINT[first], FRAME_END, JOINT[start]
    rows, no_level = [panel._replace(high=FRAME_HEAD), *rows], {"head": False, "foot": False}
    cells = framed(FRONT, (x0, x1), (BOX_HEAD, FRAME_HEAD), JOINT[first : last + 1], rows, wall="front", out=FRAME_OUT, first=first,
                   wide=(EDGE_WIDE, x1 - FRAME_EDGE, 0.0), **no_level)  # fmt: skip
    cells += framed(FRONT, (x0, turn), (OVERHANG, BOX_HEAD), JOINT[first : start + 1], rows[-1:], wall="front", out=FRAME_OUT, first=first,
                    wide=(EDGE_WIDE, 0.0, 0.0), **no_level)  # fmt: skip
    joints = (*JOINT[start:end], BOX_END)
    cells += framed(FRONT, (turn, BOX_END), (BOX_FOOT, BOX_HEAD), joints, rows_of("box"), wall="box", out=BOX_OUT,
                    wide=(EDGE_WIDE, EDGE_WIDE, 0.0), **no_level)  # fmt: skip
    wholes = [(x0, x1, BOX_HEAD, FRAME_HEAD), (x0, turn, OVERHANG, BOX_HEAD), (turn, BOX_END, BOX_FOOT, BOX_HEAD)]
    return bump("frame and box", FRONT, cells, wholes=wholes, steps={BOX_HEAD: (-TOP_FALL, BOX_OUT + EDGE_PROUD)})


def build_uprights():
    """The fins at both ends of the slab, and the bars of the entrance."""
    for end in (NORTH_END, SOUTH_END):
        fall = -TOP_FALL if end is NORTH_END else TOP_FALL
        yield post(f"fin {end.name}", end_wall(end)[0], end.fin, (OVERHANG - FIN_UNDER, RIM - FIN_UNDER), proud=FIN_PROUD, fall=fall)
    for x in evenly(*ENTRANCE, round((ENTRANCE[1] - ENTRANCE[0]) / BAY)):
        reach = round(x - EDGE_WIDE / 2, 5), round(x + EDGE_WIDE / 2, 5)
        yield post("upright", FRONT, reach, (SKIRT + DEEPER, ENTRANCE_HEAD), proud=UPRIGHT_PROUD)


# ================================================================ the podium
def podium_front():
    """The podium's curved wall, x from its north corner. Its joints are those of the panes of its window."""
    turn = 1 / (math.radians(1) * PODIUM_R)
    (north, south), (a, b) = PODIUM_T, FRONT_WINDOW.reach
    joints = [*np.linspace(north, a, 3), *np.linspace(a, b, FRONT_WINDOW.panes + 1)[1:], *np.linspace(b, south, 7)[1:]]
    return Arc(PODIUM_R, -1, north, turn, tuple(round(float(t - north) / turn, 5) for t in joints))


class Podium:
    """The dark house before the front, over an open storey, as faces of one closed shape."""

    def __init__(self):
        self.mass, self.face = shell.Shell("podium", ground), podium_front()
        self.foot = SKIRT + 2 * DEEPER if "podium" in BROKEN else PODIUM_FOOT
        north, south = (Line(tuple(polar(t, PODIUM_R)), tuple(polar(t, 120.0)), side) for t, side in zip(PODIUM_T, (1, -1)))
        self.walls = {"north": north, "south": south}
        self.start = (PODIUM_T[0] - NORTH_T) * PER_DEGREE
        inside = SHAFT_IN + SUNK * np.array([-0.7, 0.7])
        shaft = np.subtract(SHAFT_OUT, SHAFT_IN) / math.dist(SHAFT_OUT, SHAFT_IN)
        self.end = polar(PODIUM_T[1], PODIUM_END)
        foot = SHAFT_IN + 0.8 * shaft  # S: from here on the shaft the end wall runs to the south wall
        self.corner = polar(NORTH_T + (JOINT[VOID_SOUTH] - SUNK) / PER_DEGREE, VOID_SOUTH_R + SUNK)
        level = float(np.interp(PODIUM_LEVEL, [self.beside(FRONT.at(x, 0, -SUNK)) for x in JOINT[48:50]], JOINT[48:50]))
        places = sorted({*stops(FRONT, self.start, JOINT[VOID_SOUTH] - SUNK), level})
        self.level = places.index(level)  # which of them is the first where the roof is level
        self.contact = [FRONT.at(x, 0, -SUNK)[:2] for x in places]
        self.contact += [self.corner, inside, foot + SUNK * outward(SHAFT_IN, SHAFT_OUT) * -np.sign(outward(SHAFT_IN, SHAFT_OUT) @ south.out(0))]
        self.fold = polar(sum(PODIUM_T) / 2, 1.0) - CENTRE
        # On the side walls: where the roof begins to fall again, and in the south where it becomes level behind the front.
        self.creases = [self._crease(south), south.at(PODIUM_LEVEL + 0.12, 0)[:2]]
        met, slot = north.along(self.contact[0]), NOTCHES["north"][0][1] - PODIUM_R
        turn = self._crease(north)
        self.turn = turn if north.along(turn) < met else north.at((slot + met) / 2, 0)[:2]  # with --break straight the slab stands nearer

    def past(self, p):
        """How far a place lies beyond the line from which the roof falls again."""
        return float((np.asarray(p[:2]) - CENTRE) @ self.fold) - FOLD_FROM

    def _crease(self, wall):
        """The corner of a side wall whose place on the deck's edge lies on that line."""
        edge = self.past(wall.at(0, 0, -DECK_FROM))
        return wall.at(-edge / float(wall.way() @ self.fold), 0)[:2]

    def beside(self, p):
        """How far a place lies inside the podium's north wall."""
        wall = self.walls["north"]
        return -float((np.asarray(p[:2]) - wall.a) @ wall.out(0))

    def notch(self, name):
        """The corners of the slot in a side, from the front backward."""
        (near, far), wall = NOTCHES[name][0], self.walls[name]
        return [wall.at(r - PODIUM_R, 0, out)[:2] for r, out in ((near, 0), (near, -NOTCH_DEEP), (far, -NOTCH_DEEP), (far, 0))]

    def outline(self):
        """The podium anticlockwise from its south corner, and each side's rim."""
        front = [self.face.at(x, 0)[:2] for x in self.face.joints[::-1]]
        points = [*front, *self.notch("north"), self.turn, *self.contact, self.end, *self.creases, *self.notch("south")[::-1]]
        before, bare = len(front) + 5, len(self.contact) - 1
        return points, [RIMMED] * before + [BARE] * bare + [RIMMED] * (len(points) - before - bare), len(front)

    def deck(self, u, v):
        """The roof falls away from the front and from the north side, is level from PODIUM_LEVEL on, and falls again toward the slab and under it."""
        behind = math.dist((u, v), CENTRE) - PODIUM_R
        return PODIUM_DECK - PODIUM_FALL * min(behind, self.beside((u, v)), PODIUM_LEVEL) - VOID_FALL * max(self.past((u, v)), 0.0)

    def roof(self):
        points, sides, fronts = self.outline()
        rings = rimmed(self.mass, points, sides, PODIUM_RIM, self.deck, lean=LOW_LEAN)
        slopes(self.mass, rings)
        first = fronts + 5  # the first corner at the slab
        last = first + len(self.contact) - 1
        level = self.level + first
        at = lambda p: np.array([*p[:2], self.deck(*p[:2])])
        back = [np.array(self.face.at(x, 0, -PODIUM_LEVEL)[:2]) for x in self.face.joints[::-1]]
        back[-1] = np.array(self._beside(self.walls["north"], PODIUM_LEVEL, PODIUM_LEVEL))
        back[0] = rings.deck[last + 3][:2]
        turn = self.face.along(back[-1])  # the joints beside the north corner all meet in it
        back = [at(back[-1] if self.face.along(p) < turn else p) for p in back]
        for i in range(1, fronts - 1):
            self.mass.add([rings.deck[i], rings.deck[i + 1], back[i + 1], back[i]], ROOF, shell.UP)
        notch = rings.deck[-4:]
        self.mass.add([*notch, rings.deck[0], rings.deck[1], back[1], back[0]], ROOF, shell.UP)
        parted(self.mass, [*rings.deck[fronts - 1 : level + 1], back[-1]], self.deck, (self.past,))
        parted(self.mass, [*back[1:], *rings.deck[level : last - 2], *rings.deck[last + 2 : last + 4]], self.deck, (self.past,))
        self.mass.add(rings.deck[last - 3 : last + 3], ROOF, shell.UP)
        line = [p for i in range(first, last) for p in rings.profile(i)[: None if i == last - 1 else -1]]
        return points, line, first, last

    @staticmethod
    def _beside(wall, deep, behind):
        """The place so far inside a side wall and so far behind the curve of the front."""
        r = PODIUM_R + behind
        t = PODIUM_T[0] + math.degrees(math.asin(deep / r)) if wall.side > 0 else PODIUM_T[1] - math.degrees(math.asin(deep / r))
        return polar(t, r)

    def sides(self, points, first, last):
        """The slate walls, with a pane in each slot."""
        count = len(points)
        for i in [*range(first), *range(last, count)]:
            a, b = tuple(points[i]), tuple(points[(i + 1) % count])
            curved = i < len(self.face.joints) - 1
            path = self.face if curved else Line(a, b)
            name = {len(self.face.joints) + 1: "north", count - 3: "south"}.get(i)
            deep = name or any(math.dist(points[k % count], q) < 1e-6 for k in (i, i + 1) for side in NOTCHES for q in self.notch(side)[1:3])
            look = slates(path, CEILING if deep else 1.0)
            corners = [(*a, self.foot), (*b, self.foot), (*b, PODIUM_RIM), (*a, PODIUM_RIM)]
            if name:
                low, high = NOTCHES[name][1]
                row = Row(PANE, low, high)
                lay(self.mass, path, [Cell(0.0, path.long, self.foot, low, look), Cell(0.0, path.long, high, PODIUM_RIM, look),
                                      Cell(0.0, path.long, low, high, glazed(path, (0.0, path.long), row, "slot", 0))])  # fmt: skip
            else:
                self.mass.add(corners, look, (*outward(a, b), 0))

    def storey(self, more):
        """The curved front of what stands in the open storey, with both its corners, moved in by so much more."""
        deep, south = STOREY_DEEP + more, STOREY_SOUTH + more
        face = [self._beside(self.walls["north"], deep, deep), self._beside(self.walls["south"], south, deep)]
        ends = [self.face.along(p) for p in face]
        return [face[0], *(self.face.at(x, 0, -deep)[:2] for x in self.face.joints if ends[0] + 0.3 < x < ends[1] - 0.3), face[1]]

    def under(self, points, line, first, last):
        """The ceiling of the open storey, its walls, and what closes the podium inside the slab. In the south the pale wall behind the slate ends in
        the plane of the podium's end wall, which goes down to the ground there."""
        wall, face, turn = self.walls["south"], self.storey(0.0), self.contact[STOREY_PANE - PODIUM_PANE + 2]  # one more than joints, for the level
        corner = [wall.at(FLUSH_R - PODIUM_R, 0, -deep)[:2] for deep in (STOREY_SOUTH, FLUSH_BEHIND)]
        end = np.array(meet(corner[1], wall.way(), self.contact[-1], self.end - self.contact[-1]))
        stands, low = [*face, *corner, end], SKIRT + DEEPER
        ceiling = [*points[: first + STOREY_PANE - PODIUM_PANE + 3], *stands, *points[last + 1 :]]
        self.mass.add([(*p[:2], self.foot) for p in ceiling], DARK, shell.DOWN)
        looks = [STOREY_WALL] * (len(face) + 1) + [SMOOTH] * 3
        for (a, b), look in zip(pairwise([turn, *stands, self.contact[-1]]), looks, strict=True):
            self.mass.add([(*a, low), (*b, low), (*b, self.foot), (*a, self.foot)], look, (*-outward(a, b), 0))
        self.mass.add([(*p, low) for p in (*stands, *self.contact[: STOREY_PANE - PODIUM_PANE + 1 : -1])], STOREY_WALL, shell.DOWN)
        for a, b in pairwise(line):
            if math.dist(a[:2], b[:2]) < 1e-6:
                continue
            foot = low if FRONT.along((a + b) / 2) > FRONT.along(turn) else self.foot
            self.mass.add([a, b, (*b[:2], foot), (*a[:2], foot)], STOREY_WALL, (*outward(a, b), 0))

    def solid(self):
        points, line, first, last = self.roof()
        self.sides(points, first, last)
        self.under(points, line, first, last)
        return self.mass.solid()

    def floor(self):
        """The dark floor of the open storey. It falls outward and runs down as the skirt."""
        mass, low = shell.Shell("floor", ground), SKIRT + 2 * DEEPER
        face, south, edge = self.storey(SUNK), self.walls["south"], STOREY_FLOOR - STOREY_FALL * STOREY_DEEP
        beside = lambda wall, p: -float((np.asarray(p[:2]) - wall.a) @ wall.out(0))
        deep = lambda p: min(math.dist(p[:2], CENTRE) - PODIUM_R, *(beside(wall, p) for wall in self.walls.values()), STOREY_DEEP + SUNK)
        high = lambda p: (*p[:2], edge + STOREY_FALL * max(deep(p), 0.0))
        joints = [tuple(self.face.at(x, 0)[:2]) for x in self.face.joints]
        turn = FRONT.at(JOINT[STOREY_PANE] + SUNK, 0, -2 * SUNK)[:2]
        sides = {"north": [joints[0], *self.contact[: STOREY_PANE - PODIUM_PANE + 2], turn, face[0]]}
        flush = ((FLUSH_R + SUNK, STOREY_SOUTH + SUNK), (FLUSH_R + SUNK, FLUSH_BEHIND + SUNK), (FLUSH_R - FLUSH_BEHIND, 0.0))  # in the wall there
        sides["south"] = [face[-1], *(south.at(r - PODIUM_R, 0, -in_)[:2] for r, in_ in flush), joints[-1]]
        for ring in (*sides.values(), [*joints, *face[::-1]]):
            mass.add([high(p) for p in ring], DARK, shell.UP)
        ring = [*joints[::-1], *sides["north"][1:], *face[1:-1], *sides["south"][:-1]]
        tops = {tuple(np.round(p[:2], 5)): p[2] for corners, *_ in mass.faces for p in corners}
        lifted = [(*p[:2], tops[tuple(np.round(p[:2], 5))]) for p in ring]
        for a, b in zip(lifted, [*lifted[1:], lifted[0]]):
            mass.add([(*a[:2], low), (*b[:2], low), b, a], DARK, (*outward(a, b), 0))
        mass.add([(*p[:2], low) for p in ring], DARK, shell.DOWN)
        return mass.solid()


def build_windows():
    """The podium's three windows, framed boxes that stand out of the slate."""
    face, heights, wide = podium_front(), (WINDOW_FOOT, WINDOW_HEAD), (WINDOW_EDGE,) * 3
    reach = tuple(round((t - PODIUM_T[0]) / face.turn, 5) for t in FRONT_WINDOW.reach)
    joints = [x for x in face.joints if reach[0] - 1e-3 < x < reach[1] + 1e-3]
    walls = Podium().walls
    for name, path, window, along, between in (
        ("front window", face, FRONT_WINDOW, reach, joints),
        *((f"{name} window", walls[name], window, tuple(round(r - PODIUM_R, 5) for r in window.reach), None)
          for name, window in (("north", NORTH_WINDOW), ("south", SOUTH_WINDOW))),
    ):  # fmt: skip
        between = between or evenly(along[0] + WINDOW_EDGE, along[1] - WINDOW_EDGE, window.panes)
        cells = framed(path, along, heights, between, rows_of("window"), wall=name, out=window.proud, wide=wide)
        yield bump(name, path, cells, wholes=[(*along, *heights)], fall=TOP_FALL if name == "south window" else -TOP_FALL)


# ================================================================ canopy, columns and the low parts
def build_canopy():
    """The roof over the entrance, with its mast and one stay."""
    front = arc(CANOPY_R, -1, CANOPY_T, 9)
    slab = [FRONT.at(x, 0, -SUNK)[:2] for x in stops(FRONT, *((t - NORTH_T) * PER_DEGREE for t in CANOPY_T))]
    ring = [*(front.at(x, 0)[:2] for x in front.joints[::-1]), *slab]
    level = lambda *_: CANOPY_TOP
    beside = (CANOPY_T[1] - NORTH_T) * PER_DEGREE - 0.1  # S: its side under the podium's edge is dark: the app lets the sun reach it there
    looks = (
        lambda line: DARK if min(FRONT.along(line.a), FRONT.along(line.b)) > beside else EDGE,
        LOW_ROOF,
        DARK,
    )  # matt on top: toward a low sun the gloss of the frame metal shone white
    yield house("canopy", ring, [BARE] * len(ring), CANOPY_TOP, level, foot=CANOPY_FOOT, looks=looks)
    (t, r), half = MAST, MAST_WIDE / 2
    turn = math.degrees(half / r)
    corners = [polar(t + a * turn, r + b * half) for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
    yield shell.block("mast", [tuple(p) for p in corners], SKIRT + DEEPER, MAST_TOP, EDGE, ground=ground)
    yield tube("stay", [(*polar(*MAST), MAST_TOP - 0.15), (*STAY_END, CANOPY_TOP - 0.05)], STAY_WIDE / 2, "frame_metal")


def build_columns(podium):
    for spot in NORTH_COLUMNS:
        u, v = polar(*spot)
        yield column("column", (u, v), COLUMN, block_deck(u, v) - 0.3, OVERHANG + SUNK)
    for spot in SOUTH_COLUMNS:
        yield column("column", polar(*spot), COLUMN, podium.deck(*polar(*spot)) - 0.3, OVERHANG + SUNK)
    for spot in PODIUM_COLUMNS:
        yield column("column", polar(*spot), PODIUM_COLUMN, SKIRT + DEEPER, PODIUM_FOOT + SUNK)


def build_shaft():
    """The grey shaft at the slab's south end."""
    a, b, c = (np.array(p) for p in (SHAFT_IN, SHAFT_OUT, polar(BACK_SOUTH, BACK_R)))
    away = SEAM * outward(a, c) * np.sign(outward(a, c) @ (b - a))  # inside the slab its top would lie hidden behind the walls of the slab's corners
    ring = [tuple(a + away), tuple(c + away), tuple(b)]
    looks = (metal, ROOF, plain("shaft_metal"))
    deck = falling(SHAFT_DECK, SHAFT_IN[1], DECK_FALL)
    sides = [(RIM_WIDE, WIDE[1]), WIDE, WIDE]  # the first runs along the slab, where its rim could show through the shaft's corner
    return house("south shaft", ring, sides, SHAFT_TOP, deck, foot=SKIRT + DEEPER, looks=looks, lean=SHAFT_LEAN)


def build_low():
    """The low roof behind the core with the back podium, and the strip on the west side."""
    outer = arc(BACK_LOW_R, 1, BACK_LOW_T, 24)
    back, block = back_wall(), SUNK * np.array([-1, 1])
    slab = [polar(BACK_LOW_T[1], BACK_R - SUNK)]
    slab += [back.at(x, 0, -SUNK)[:2] for x in back.joints if BACK_LOW_T[1] - 0.2 > back.start + back.turn * x > 214.8]
    slab += [polar(214.62, BACK_R - SUNK), np.add((BLOCK_EAST, INNER), block), np.add((BLOCK_EAST, BLOCK_SOUTH), block)]
    slab += [np.add((BLOCK_WEST, BLOCK_SOUTH), (SUNK, SUNK)), (BLOCK_WEST + SUNK, LOW_CORNERS[0][1])]
    ring = [*LOW_CORNERS, *(outer.at(x, 0)[:2] for x in outer.joints), *slab]
    west = lambda line: pierced((0.0, line.long), (SKIRT + DEEPER, LOW_TOP), [(line.a[1] - b, line.a[1] - a, *h) for a, b, *h in LOW_CELLS],
                                metal(line, LOW_TONE))  # fmt: skip
    yield house("low roof", ring, [BARE] * len(ring), LOW_TOP, lambda *_: LOW_TOP, foot=SKIRT + DEEPER, walls={0: west})
    u0, (v0, v1) = STRIP_U, STRIP_V
    beside, turn, slab, core = LOW_CORNERS[0][0] + SUNK, LOW_CORNERS[0][1] + SUNK, BLOCK_WEST + SUNK, v1 + SUNK
    ring = [(u0, v0), (beside, v0), (beside, turn), (slab, turn), (slab, core), (u0, core)]
    yield house("low strip", ring, [BARE] * len(ring), STRIP_TOP, lambda *_: STRIP_TOP, foot=SKIRT + 2 * DEEPER)


def glass_side(name, panes):
    """The cells of a side wall of ledge or link, as house() asks for them."""
    return lambda line: grid(line, evenly(0.0, line.long, panes), rows_of(name), name)


def build_west():
    """Ledge, shed and link."""
    (u0, v0), v1, slab = (LEDGE_U[0], LEDGE_V[0] - SUNK), LEDGE_V[1], LEDGE_U[1] + SUNK
    bend, foot, inner, turn = v1 - 6.0, SKIRT + 2 * DEEPER, SHAFT_SOUTH[0] + SUNK, SHAFT_SOUTH[1] - SUNK
    ring = [(u0, bend), (u0, v0), (slab, v0), (slab, bend), (slab, turn), (inner, turn), (inner, v1), (u0, v1)]
    sides = [RIMMED, *[BARE] * 5, SHORT, RIMMED]
    deck = falling(LEDGE_RIM - 0.2, v1, LOW_FALL, bend)
    glass = {i: glass_side("ledge", panes) for i, panes in ((0, 11), (6, 2), (7, 5))}
    yield house("ledge", ring, sides, LEDGE_RIM, deck, foot=foot, breaks=(bend,), walls=glass, looks=LEDGE_LOOKS)
    (u0, u1), (v0, v1) = (SHED_U[0], SHED_U[1] + 2 * SUNK), SHED_V  # deeper in the wall than the ledge, so that their ends lie in no one plane
    ring = [(u0, v0 - SUNK), (u1, v0 - SUNK), (u1, v1 + SUNK), (u0, v1 + SUNK)]
    deck = falling(SHED_RIM - 0.2, v1, LOW_FALL)
    yield house("shed", ring, [BARE, BARE, BARE, RIMMED], SHED_RIM, deck, foot=SKIRT + DEEPER, looks=WEST_LOOKS)
    yield build_link()


def build_link():
    """The link to the train station. Over the block under the slab its foot dips into that, a little behind the block's wall."""
    (v0, v1), block = LINK_V, BLOCK_CORNERS[1][0] + SUNK
    slab = Line(NORTH_WEST, NORTH_IN)
    ends = [meet((0.0, v), (1.0, 0.0), slab.at(0, 0, -SUNK)[:2], slab.way()) for v in LINK_V]
    turns = (block, block + round(PITCH, 2))
    ring = [(LINK_WEST, v0), *((u, v0) for u in turns), ends[0], ends[1], *((u, v1) for u in turns[::-1]), (LINK_WEST, v1)]
    foot = lambda u, _: float(np.interp(u, turns, (LINK_FOOT, LINK_FOOT - 0.3)))
    sides = [RIMMED, RIMMED, RIMMED, BARE, RIMMED, RIMMED, RIMMED, RIMMED]
    deck = falling(LINK_RIM - 0.2, v1, LOW_FALL)
    walls = {i: glass_side("link", panes) for i, panes in ((0, 8), (1, 1), (2, 3), (4, 3), (5, 1), (6, 8))}
    return house("link", ring, sides, LINK_RIM, deck, foot=foot, walls=walls, looks=WEST_LOOKS)


def build_fields():
    """The solar fields on the slab's deck. Each lies parallel to the deck under it, and its foot slants deep in the slab."""
    for ring in FIELDS:
        deck, last = deck_north if ring[0][1] > STEP_V else deck_south, max(v for _, v in ring)
        over = lambda u, v, deck=deck: deck(u, v) + FIELD_OVER
        under = lambda u, v, deck=deck, last=last: deck(u, v) - FIELD_UNDER - FIELD_SLANT * (last - v)
        yield shell.block("solar field", ring, under, over, DARK, ground=ground)


# ================================================================ the whole
def swept(solid):
    """Takes out the slivers that the cutting of a face along a line of nearly straight points adds outside it. Their edges fit no neighbour's."""

    def own(ids):
        return list(zip(ids, [*ids[1:], ids[0]]))

    def thin(ids):
        a, b, c = (solid.points[i] for i in ids)
        return np.linalg.norm(np.cross(b - a, c - a)) / max(math.dist(a, b), math.dist(b, c), math.dist(c, a)) < 1e-4

    edges = Counter(edge for ids, *_ in solid.triangles for edge in own(ids))
    slivers = [triangle for triangle in solid.triangles if thin(triangle[0])]
    unfit = lambda triangle: sum(edges[a, b] != 1 or edges[b, a] != 1 for a, b in own(triangle[0]))
    while slivers and unfit(worst := max(slivers, key=unfit)):
        slivers = [triangle for triangle in slivers if triangle is not worst]
        solid.triangles = [triangle for triangle in solid.triangles if triangle is not worst]
        edges.subtract(own(worst[0]))
    return solid


def rounded(solid):
    """Lets the light run smoothly round the curved walls: the corners of their faces look straight toward CENTRE or away from it."""
    points = np.array(solid.points)
    away = points[:, :2] - CENTRE
    r = np.linalg.norm(away, axis=1)
    for k, (ids, material, uvs, normals, shades) in enumerate(solid.triangles):
        flat = np.asarray(normals[0], float)
        if abs(flat[2]) < 0.1 and np.ptp(r[ids]) < 0.012:
            side = np.sign(flat[:2] @ away[ids].mean(0))
            normals = [np.array([*(side * away[i] / r[i]), 0.0]) for i in ids]
            solid.triangles[k] = (ids, material, uvs, normals, shades)
    return solid


def build_all():
    podium = Podium()
    solids = [Body().solid(), build_bay(), *build_uprights(), podium.solid(), podium.floor(), *build_windows()]
    return [*solids, *build_canopy(), *build_columns(podium), build_shaft(), *build_low(), *build_west(), *build_fields()]


def lighter(colour, by):
    """An sRGB colour made lighter by so many L*, in its own hue."""
    linear = textures.to_linear(colour)
    return textures.to_srgb(linear * ((measure.lightness(linear) + by + 16) / 116) ** 3 / float(linear @ (0.2126, 0.7152, 0.0722)))


def draw_bars(storey):
    """How much of a bar covers each pixel of a tile of one storey: at both sides, at its foot, and over the band."""
    high, wide = SHEET // STOREYS, SHEET // COLUMNS
    tall, edges = (RIM - TOP_PANEL, (0,)) if storey == PANEL_STOREY else (FLOOR_HIGH, (0, BAND_PART * high))
    across = textures.line(wide, 0, BAR_WIDE / 2 / PITCH * wide, 1.0)[None, :]
    return np.maximum(across, np.max([textures.line(high, edge, LEVEL_BAR / 2 / tall * high, 1.0) for edge in edges], axis=0)[:, None])


def draw_tile(storey, column):
    """The colours of one tile: a band under a pane, some panes with a strip of curtain, or a closed panel alone."""
    high, wide = SHEET // STOREYS, SHEET // COLUMNS
    pane = textures.blank(wide, high, lighter(textures.rgb(MATERIALS["hotel_glass"][0]), PANE_TONES[column]))
    if storey == DARK_STOREY and column in CURTAINED:
        pane[:, : round((BAR_WIDE / 2 + CURTAIN_WIDE) / PITCH * wide)] = textures.rgb(CURTAIN)
    pane[: high if storey == PANEL_STOREY else round(BAND_PART * high)] = textures.rgb(BAND_PAINT)
    return textures.blend(pane, textures.rgb(BAR), draw_bars(storey))


def lights():
    """The light of each lit tile, by storey and column. Every one has lit tiles beside it: small copies of the sheet, which mix neighbours, then keep
    their light."""
    rooms = {(ROOM_STOREY, column): ROOM_LIGHTS[kind] * (DIMMED if dim else 1.0) for (kind, dim), column in ROOM_COLUMNS.items()}
    rooms |= {(ROOM_STOREY, column): ROOM_LIGHTS[kind] for kind, columns in BETWEEN_ROOMS.items() for column in columns}
    for column, light in ((PUBLIC_COLUMN, PUBLIC_LIGHT), (ENTRANCE_COLUMN, ENTRANCE_LIGHT)):
        rooms |= {(PUBLIC_STOREY, column + beside): light for beside in (-1, 0, 1)}
    return rooms


def draw_glass():
    """The sheet of the glass and the sheet of its light. Bars and bands are dark at night, and so is every tile that lights() leaves out."""
    high, wide = SHEET // STOREYS, SHEET // COLUMNS
    sheet = np.vstack([np.hstack([draw_tile(storey, column) for column in range(COLUMNS)]) for storey in range(STOREYS)])
    glow, climb = np.zeros((SHEET, SHEET, 3)), (np.arange(high) + 0.5) / high
    climb = np.where(climb > BAND_PART, SILL_LIGHT + (1 - SILL_LIGHT) * (climb - BAND_PART) / (1 - BAND_PART), 0.0)[:, None]
    for (storey, column), light in lights().items():
        level = climb * (1 - draw_bars(storey))
        glow[storey * high : (storey + 1) * high, column * wide : (column + 1) * wide] = level[..., None] * light
    return sheet, np.floor(textures.to_srgb(glow) * 255) / 255  # rounded down, so that no pixel passes its level


def undertone(colour):
    """The material's own colour under the sheet of the closed walls, as hex: with a pixel of WALL_WHITE it makes the paint."""
    found = textures.to_srgb(textures.to_linear(textures.rgb(colour)) / textures.to_linear(WALL_WHITE))
    return "#" + "".join(f"{round(float(c) * 255):02X}" for c in found)


def drawn(colour, over):
    """The pixel that makes a colour over a material's undertone."""
    return textures.to_srgb(textures.to_linear(colour) / textures.to_linear(textures.rgb(undertone(over))))


def lines(size, places, half_width):
    """How much of any of several lines covers each pixel along one side of a picture."""
    return np.max([textures.line(size, place, half_width, 1.0) for place in places], axis=0)


def draw_ribs():
    """The upper half: ribs with a level joint at every storey, and some sheets a storey high in another tone. Its colours and its relief."""
    high, wide, paint = WALLS // 2, WALLS, MATERIALS["shaft_metal"][0]
    chance, count = random.Random("ribs"), round(RIB_TILE.long / RIB)
    tones = np.ones((2, RIB_SHEETS))
    for storey in tones:
        odd = chance.sample(range(1, RIB_SHEETS), LIGHT_SHEETS[0] + DARK_SHEETS[0])  # the first is the plain one, on which CALM lies
        storey[odd[: LIGHT_SHEETS[0]]], storey[odd[LIGHT_SHEETS[0] :]] = LIGHT_SHEETS[1], DARK_SHEETS[1]
    upright = lines(wide, [k * wide / count for k in range(count)], GROOVE_WIDE / 2 / RIB_TILE.long * wide)
    level = lines(high, (0, high / 2), GROOVE_WIDE / 2 / RIB_TILE.high * high)
    groove = np.maximum(upright[None, :], level[:, None])
    tones = np.kron(tones, np.ones((high // 2, wide // RIB_SHEETS))) * (1 - (1 - GROOVE_TONE) * groove)
    tones /= tones.mean()  # so that the wall as a whole has the paint's lightness
    return drawn(tones[..., None] * textures.rgb(paint), paint), -GROOVE_DEEP * RIB_RELIEF * groove


def draw_slates():
    """The lower half: sheets in courses, parted by joints. Its colours and its relief in metres."""
    high, wide, paint = WALLS // 2, WALLS, MATERIALS["slate"][0]
    along = (np.arange(wide) + 0.5) / wide * SLATE_TILE.long
    sheet, joint, half = np.zeros((high, wide, 3)), np.zeros((high, wide)), SLATE_JOINT[0] / 2
    edges = [round(float(h) * high) for h in np.cumsum([0.0, *COURSES]) / sum(COURSES)]
    for (low, top), course in zip(pairwise(edges), lay_slates()):
        for start, end, tone, brown in course:
            own = (along - start) % SLATE_TILE.long < end - start
            sheet[low:top, own] = textures.rgb(SLATE_BROWN if brown else paint) * tone
        joint[low:top] = lines(wide, [start / SLATE_TILE.long * wide for start, *_ in course], half / SLATE_TILE.long * wide)
    joint = np.maximum(joint, lines(high, edges[:-1], half / SLATE_TILE.high * high)[:, None])
    return drawn(sheet * (1 - (1 - SLATE_JOINT[1]) * joint)[..., None], paint), -SLATE_RELIEF * joint


def draw_walls():
    """The sheet of the closed walls, and its normal map."""
    halves = [(draw_slates(), SLATE_TILE), (draw_ribs(), RIB_TILE)]
    colours = np.vstack([colour for (colour, _), _ in halves])
    if colours.max() > 1:
        raise ValueError(f"a tone of the closed walls goes over 1: {colours.max():.3f}")
    return colours, np.vstack([textures.normal_map(relief, tile.long, tile.high) for (_, relief), tile in halves])


def make_materials():
    (glass, light), (walls, relief) = draw_glass(), draw_walls()
    wall = {"base": textures.image("walls", walls), "normal": textures.image("walls_relief", relief, data=True)}
    pictures = {"hotel_glass": {"base": textures.image("glass", glass), "glow_image": textures.image("glass_light", light)}}
    pictures |= {"shaft_metal": wall, "slate": wall}
    own = {"hotel_glass": "#FFFFFF"} | {name: undertone(MATERIALS[name][0]) for name in ("shaft_metal", "slate")}
    return {
        name: textures.material(name, own.get(name, colour), rough, reflection=shine, tint=tint, **pictures.get(name, {}))
        for name, (colour, rough, shine, tint) in MATERIALS.items()
    }


def png(pixels):
    """An 8-bit PNG with alpha, from rows from the top down. Nothing is multiplied by the alpha."""
    high, wide, _ = pixels.shape
    rows = np.hstack([np.zeros((high, 1), np.uint8), pixels.reshape(high, -1)])  # each row begins with its filter, none
    parts = (b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)), (b"IDAT", zlib.compress(rows.tobytes(), 9)), (b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + b"".join(
        struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data)) for kind, data in parts
    )


def pane_shine(storey, column):
    """The share of the glass's reflection that the pane of a tile has."""
    if storey == DARK_STOREY:
        return PANE_SHINE[column]
    return ENTRANCE_SHINE if storey == PUBLIC_STOREY and abs(column - ENTRANCE_COLUMN) <= 1 else 1.0


def draw_shine(storey):
    """The share of the glass's reflection over one storey of the sheet: whole on bands and closed panels, each pane's own, and little on bars."""
    high, wide = SHEET // STOREYS, SHEET // COLUMNS
    share, bars = np.ones((high, SHEET)), np.tile(draw_bars(storey) * ("bars" not in BROKEN), (1, COLUMNS))
    for column in range(COLUMNS):
        share[round(BAND_PART * high) :, column * wide : (column + 1) * wide] = pane_shine(storey, column)
    return share * (1 - bars) + BAR_SHINE * bars


def dull_glass(path):
    """Takes most of the glass's reflection off its bars, and some off its panes: the alpha of the glass picture, which the file then names as its
    specularTexture too. Blender's exporter cannot write that."""
    tree, blocks = glb._take_apart(path)
    glass = next(m for m in tree["materials"] if m["name"] == "hotel_glass")
    texture = glass["pbrMetallicRoughness"]["baseColorTexture"]
    number = tree["textures"][texture["index"]]["source"]
    shine = np.vstack([draw_shine(storey) for storey in range(STOREYS)])
    sheet = np.dstack([glb.Glb(path).picture(number), shine])[::-1]  # both have their lowest row first, a PNG its highest
    block = tree["images"][number]["bufferView"]
    blocks[block] = png(np.round(sheet * 255).astype(np.uint8))
    tree["bufferViews"][block]["byteLength"] = len(blocks[block])
    glass["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)


def build():
    solids = [rounded(swept(solid)) for solid in build_all()]
    parts = Counter()
    for solid in solids:
        parts[solid.name] += len(solid.triangles)
        solid.points = [place(*p) for p in solid.points]
    print("PARTS, triangles", dict(parts))
    return to_object("ksfo grand hyatt", solids, make_materials())


def write(path):
    views.clear_scene()
    glb.export([build()], path)
    glb.slim(path, tuple(name for name in MATERIALS if name not in PICTURED))
    dull_glass(path)


# ================================================================ measures: the brief's gates, on the file read back from disk
CAB = (-51.5, 953.6)  # D: the tower's own camera
ABOVE_ROOFS = 5.6  # under it lie the canopy's top, which nothing hides, and the floor of the open storey
SLAB_ROOFS = (42.0, 46.0)  # the heights between which the roofs of the slab lie
EYES = {  # from where dashes are looked for: h of the eye with terrain flattening on and off (D), the focal length in pixels, and on which roofs
    f"the cab, flattening {name}, {wide} degrees": ((*CAB, h), focal, (ABOVE_ROOFS, math.inf))
    for name, h in (("on", 64.12), ("off", 63.59)) for wide, focal in ((60, 1663), (15, 7292))
} | {"the air in the north-west": ((-816.8, 820.0, 118.0), 4829, SLAB_ROOFS), "behind": ((-150.0, -150.0, 61.0), 1663, SLAB_ROOFS)}  # fmt: skip
DOWN = (0, 0, -1)
LEVELS_LEFT = ()  # level faces hidden close behind a wall on purpose: none
EDGE_ON = 0.01  # the angle to the line of sight, in radians, under which a rim counts as seen edge-on
NARROW = 0.31  # faces up to a rim's width draw no dash that a still has shown (krno.md)


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.parts = measure.Report(), measure.Probe(self.model), measure.shells(self.model)
        self.look = measure.Look(self.model)
        self.corners = self.model.corners - place(0, 0, 0)
        self.pieces = [self.corners[p["triangles"]].reshape(-1, 3) for p in self.parts]
        self.trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in self.pieces]

    def met(self, start, way):
        """The first face a ray meets, in the brief's numbers: its place and its material."""
        hit = self.probe.hit(place(*start), way)
        return (hit[0] - place(0, 0, 0), hit[1]) if hit else (np.full(3, -999.0), None)

    def down(self, u, v, start=150.0):
        return float(self.met((u, v, start), DOWN)[0][2])

    def outward(self, t, h):
        """How far from the centre a level ray from there meets something, and what."""
        spot, name = self.met((*CENTRE, h), (*(polar(t, 1.0) - CENTRE), 0))
        return math.dist(spot[:2], CENTRE), name

    def at_s(self, s, h):
        return self.outward(NORTH_T + s / PER_DEGREE, h)

    def basics(self):
        self.report.at_most("1 vertex colours over 1", int((self.model.colours > 1 + 1e-6).sum()), 0)
        p = self.corners.reshape(-1, 3)
        low, high = p.min(0), p.max(0)
        rows = ("u from", low[0], LINK_WEST), ("u to", high[0], 46.26), ("v from", low[1], -49.99), ("v to", high[1], 44.15)
        for name, got, wanted in (*rows, ("lowest", low[2], SKIRT), ("highest", high[2], CORE_RIM)):
            self.report.near(f"2 {name}", got, wanted, 0.05)
        names = [m["name"] for m in self.model.materials]
        self.report.near("13 materials named obstruction_light", names.count("obstruction_light"), 0, 0)

    def curve(self):
        for s, r in ((5, FRONT_R), (50, FRONT_R), (90, FRONT_R), (25, FRONT_R - FRAME_OUT)):
            self.report.near(f"3 radius of the front at s {s}, h 30", self.at_s(s, 30)[0], r, 0.05)
        far = 0.0
        for pane in np.linspace(0, PANES - 1, 24).round().astype(int):
            r, name = self.at_s(PITCH * (pane + 0.4), 30)
            framed_ = FRAME_PANES[0] <= pane < FRAME_PANES[1]
            far = max(far, abs(r - FRONT_R + FRAME_OUT * framed_) if name == "hotel_glass" else 99.0)
        self.report.at_most("3 farthest of 24 places of the front's glass from its radius", far, 0.03)
        t = polar(230, 200.0)
        spot, _ = self.met((*t, 30), (*(CENTRE - t) / 200.0, 0))
        self.report.near("3 radius of the back at t 230, h 30", math.dist(spot[:2], CENTRE), BACK_R, 0.05)

    def base(self):
        for h, s, r in ((15, 35, FRONT_R - BOX_OUT), (12, 5, BLOCK_R), (12, 15, FRONT_R)):
            self.report.near(f"4 radius at h {h}, s {s}", self.at_s(s, h)[0], r, 0.05)
        for h, r in ((12, PODIUM_R - FRONT_WINDOW.proud), (14.5, PODIUM_R)):
            self.report.near(f"4 radius at h {h}, t 232", self.outward(232, h)[0], r, 0.05)
        self.report.at_least("4 radius at h 17, s 2.6, in the open corner", self.at_s(2.6, 17)[0], GLASS_NORTH - 0.05)

    def tops(self):
        middle = lambda t, r: tuple(polar(t, r + RIM_WIDE / 2))
        s50 = middle(NORTH_T + 50 / PER_DEGREE, FRONT_R)
        rims = {"slab, s 50": (*s50, RIM), "slab, west": (-29.45, 15, RIM), "core": (-31.45, -1, CORE_RIM), "shaft": (28.85, -42.8, SHAFT_TOP),
                "podium": (*middle(232, PODIUM_R), PODIUM_RIM)}  # fmt: skip
        for name, (u, v, h) in rims.items():
            self.report.near(f"5 rim of the {name}", self.down(u, v), h, 0.05)
        decks = {(-20, 25): 43.66, (3.3, -10): 43.82, (28, -35): 43.12, (-25, -10): 43.82, (-25, -1): 49.32}
        decks |= {tuple(polar(232, r)): h for r, h in ((86.7, 14.50), (95, 14.28))}
        for (u, v), h in decks.items():
            self.report.near(f"6 deck at {u:.1f}, {v:.1f}", self.down(u, v), h, 0.06)
        strip, field = tuple(polar(230, BACK_R - (DECK_FROM + STRIP_TO) / 2)), (24.0, -32.0)
        over = STRIP_BACK * (STRIP_TO - DECK_FROM) / 2
        self.report.near("6 strip of roof behind the back, over the deck's plane", self.down(*strip) - deck_south(*strip), over, 0.06)
        self.report.near("6 solar field over the deck, at 24, -32", self.down(*field) - deck_south(*field), FIELD_OVER, 0.03)

    # ---------------------------------------------------------------- dashes
    def dashes(self):
        """Nearly level faces that the app could draw as dashes through the wall before them (look guide, section 5)."""
        p = self.corners
        cross = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        double = np.linalg.norm(cross, axis=1)
        unit, wide = cross / double[:, None], double / np.linalg.norm(p - np.roll(p, 1, axis=1), axis=2).max(1)
        flat = (np.abs(unit[:, 2]) > 0.95) & (wide > NARROW)
        names = [m["name"] for m in self.model.materials]
        for name, (eye, focal, (low, high)) in EYES.items():
            eye, found = np.array(eye), []
            for t in np.flatnonzero(flat & (p[:, :, 2].min(1) > low) & (p[:, :, 2].max(1) < high)):
                for spot in (p[t].mean(0), *(0.9 * p[t] + 0.1 * p[t].mean(0))):
                    way = spot - eye
                    far = np.linalg.norm(way)
                    angle = -(unit[t] @ way) / far
                    if 0 < angle < self._shows_under(eye, spot, focal, names[self.model.material[t]]):
                        found.append([*spot.round(1).tolist(), round(float(angle), 4)])
            self.report.near(f"7 dashes: places of hidden faces that could show from {name} {found[:4]}", len(found), 0, 0)

    def low_rims(self):
        """That the cab sees no rim of the low roofs edge-on: there its top breaks into dashes along the roof's line."""
        p = self.corners
        cross = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        unit = cross / np.linalg.norm(cross, axis=1, keepdims=True)
        own = np.zeros(len(p), bool)
        for rim in (PODIUM_RIM, LEDGE_RIM, LINK_RIM, SHED_RIM, BLOCK_RIM):
            own |= np.abs(p[:, :, 2] - rim).max(1) < LOW_LEAN * RIM_WIDE + 0.01
        own &= np.isin(self.model.material, [self.model.material_named(name) for name in ("roof_matt", "dark_gap")]) & (unit[:, 2] > 0.95)
        for name, h in (("on", 64.12), ("off", 63.59)):
            way = p[own].mean(1) - np.array([*CAB, h])
            angle = np.abs(np.einsum("ij,ij->i", unit[own], way)) / np.linalg.norm(way, axis=1)
            found = f"flattening {name}, of {int(own.sum())} faces; least angle {angle.min():.4f}"
            self.report.near(f"7 rims of low roofs that the cab sees edge-on, {found}", int((angle < EDGE_ON).sum()), 0, 0)

    def _shows_under(self, eye, spot, focal, own):
        """Under which angle to the line of sight a face would show through the wall that hides it, or 0 where none does or both are of one paint. A
        solar field hides nothing that could: the deck runs on under it, and has no edge there."""
        far = np.linalg.norm(spot - eye)
        near = spot + (eye - spot) * 400 / far
        met, paint = self.met(near, spot - near)
        field = paint == "dark_gap" and met[2] > TOP_PANEL
        behind = 400 - np.linalg.norm(met - near) if paint != own and not field else 0.0
        return far / (2 * focal * behind) if behind > 0.6 else 0.0  # nearer than that, hidden_levels looks

    # ---------------------------------------------------------------- rows and panes
    def glass_on(self, path, out=0.0):
        """The faces of glass that lie on a wall: their corners as metres along it and heights."""
        own = self.corners[self.model.material == self.model.material_named("hotel_glass")]
        plan = own[:, :, :2]
        if isinstance(path, Arc):
            on = np.abs(np.linalg.norm(plan - CENTRE, axis=2) - path.radius - path.faces * out).max(1) < 0.012
        else:
            on = np.abs((plan - path.a) @ path.out(0) - out).max(1) < 0.012
        along = np.array([[path.along(p) for p in face] for face in own[on]]).reshape(-1, 3)
        long = path.long if isinstance(path, Line) else path.joints[-1]
        kept = ((along > -0.02) & (along < long + 0.02)).all(1)
        return along[kept], own[on][kept][:, :, 2]

    @staticmethod
    def guest_walls():
        """The walls with lit rooms, by the names of LIT: each as a path, and the edges of its panes."""
        body, west = Body(), Line((WEST, SHAFT_SOUTH[1]), (WEST, STEP_V))
        ends = {end.name: (wall, evenly(0.0, end.fin[0], END_PANES)) for end, wall in ((NORTH_END, body.north), (SOUTH_END, body.south))}
        return {"front": (FRONT, JOINT), "back": (body.back, body.back.joints[:-1]), "west": (west, evenly(0.0, west.long, 16))} | ends

    def grids(self):
        """That the edges between cells lie at the heights of the table, and how many panes each wall has."""
        body, guest, paths = Body(), rows_of_right("guest"), {name: path for name, (path, _) in self.guest_walls().items()}
        block = Line(body.core_corner, (BLOCK_WEST, BLOCK_SOUTH))
        walls = (("front", FRONT, 0.0, guest, None), ("back", paths["back"], 0.0, guest, 41), ("west", paths["west"], 0.0, guest, 16),
                 ("north end", paths["north"], 0.0, guest, END_PANES), ("south end", paths["south"], 0.0, guest, END_PANES),
                 ("south-west block", block, 0.0, rows_of_right("south-west"), 8), ("frame", FRONT, FRAME_OUT, guest[1:], 18))  # fmt: skip
        for name, path, out, rows, panes in walls:
            along, high = self.glass_on(path, out)
            if not len(high):
                self.report.at_least(f"8 {name}: faces of glass on the wall", 0, 1)
                continue
            over = high.min(1) > OVERHANG - 0.01
            found, wanted = np.unique(high[over].round(2)), np.array(sorted({h for row in rows for h in (row.low, row.high)}))
            off = max(np.abs(found - h).min() for h in wanted if name != "frame" or OVERHANG < h < FRAME_HEAD)
            self.report.at_most(f"8 {name}: farthest edge of the table from one on the wall", off, 0.03)
            if panes:
                self.report.near(f"9 {name}: panes", panes_of(along[over]), panes, 0)
        self._front_panes()

    def _front_panes(self):
        """The front's panes by rays, frame and all, and those of the box and of the podium's windows."""
        glass = [self.at_s(PITCH * (k + 0.3), 30)[1] == "hotel_glass" for k in range(PANES)]
        self.report.near("9 front: panes that a ray meets", sum(glass), PANES, 0)
        self.report.near("9 box: panes", panes_of(self.glass_on(FRONT, BOX_OUT)[0]), 14, 0)
        walls = Podium().walls
        paths = {"front": (podium_front(), FRONT_WINDOW), "north": (walls["north"], NORTH_WINDOW), "south": (walls["south"], SOUTH_WINDOW)}
        for name, (path, window) in paths.items():
            along, _ = self.glass_on(path, window.proud)
            self.report.near(f"9 podium, {name} window: panes", panes_of(along), window.panes, 0)

    # ---------------------------------------------------------------- the glass picture, and the night
    def shine(self):
        """The bars' duller reflection, and the strength and colour of the glass's own."""
        glass = self.model.materials[self.model.material_named("hotel_glass")]
        own, base = glass["extensions"]["KHR_materials_specular"], glass["pbrMetallicRoughness"]["baseColorTexture"]["index"]
        self.report.near("10 the glass's colour picture is its specularTexture", int(own.get("specularTexture", {}).get("index") == base), 1, 0)
        _, _, strength, tint = MATERIALS["hotel_glass"]
        for name, got, wanted in zip(("strength", "red", "green", "blue"), (own["specularFactor"], *own["specularColorFactor"]), (strength, *tint)):
            self.report.near(f"10 reflection's {name}", got, wanted, 0.005)
        alpha, high, wide = alpha_of(self.model, self.model.json["textures"][base]["source"]), SHEET // STOREYS, SHEET // COLUMNS
        middles, sides = np.arange(COLUMNS) * wide + wide // 2, np.arange(COLUMNS) * wide
        band, pane = round(BAND_PART * high), round((1 + BAND_PART) / 2 * high)
        clear, bars, wrong = [], [], []
        for foot in range(0, SHEET, high):
            clear.append(alpha[foot + band // 2, middles])
            wrong += [alpha[foot + pane, middles] - [pane_shine(foot // high, column) for column in range(COLUMNS)]]
            bars += [alpha[foot, middles], alpha[foot + pane, sides], alpha[foot + band // 2, sides]]
            bars += [alpha[foot + band, middles]] if foot // high != PANEL_STOREY else []
        self.report.at_most("10 farthest alpha of bands from 1", float(np.abs(np.array(clear) - 1).max()), 0.004)
        self.report.at_most("10 farthest alpha of panes from their tile's share", float(np.abs(wrong).max()), 0.004)
        self.report.at_most("10 farthest alpha of bars from 0.10", float(np.abs(np.array(bars) - BAR_SHINE).max()), 0.02)

    def cell(self, path, x, h):
        """What stands on a wall there: PANE or BAND by its place on the sheet, None for no glass, and the light it gives."""
        out = path.out(x)
        hit = self.probe.hit(place(*path.at(x, h, 3.0)), (*-out, 0))
        if not hit or hit[1] != "hotel_glass":
            return None, np.zeros(3)
        weights = np.linalg.lstsq(np.column_stack(self.model.corners[hit[2]]), hit[0], rcond=None)[0]
        up = (1 - float(weights @ self.model.uvs[hit[2]][:, 1])) * STOREYS
        return BAND if int(up) == PANEL_STOREY or up % 1 < BAND_PART else PANE, self.look.glow(hit)

    def rooms(self):
        """Every pane and band of the guest floors: what it is, and which rooms are lit in which light, as in LIT."""
        kinds, wrong, lit, glowing = 0, [], {}, 0.0
        for name, (path, joints) in self.guest_walls().items():
            for pane, (a, b) in enumerate(pairwise(joints)):
                for row in rows_of_right("guest"):
                    kind, glow = self.cell(path, (a + b) / 2, (row.low + row.high) / 2)
                    kinds += kind != (PANE if row.kind == PANE else BAND)
                    if row.kind != PANE:
                        glowing = max(glowing, float(glow.max()))
                        continue
                    room, tables = pane // 3, LIT[name].get(row.floor, ((), ()))
                    wanted = next((light for light, rooms_ in enumerate(tables) if room in rooms_), None)
                    found = None if glow.max() < 0.01 else WARM if glow[1] / glow[0] < 0.77 else NEUTRAL
                    wrong += [(name, row.floor, pane)] if found != wanted else []
                    if found is not None:
                        lit.setdefault((name, row.floor, room), []).append(float(glow.max() / ROOM_LIGHTS[found].max()))
        self.report.near("8 cells of the guest floors that are not the table's pane or band", kinds, 0, 0)
        self.report.near(f"11 panes lit, dark or tinted against the table {wrong[:4]}", len(wrong), 0, 0)
        self.report.near("11 lit rooms on the front", sum(name == "front" for name, *_ in lit), 33, 0)
        self.report.near("11 lit rooms right above another", sum((name, floor + 1, room) in lit for name, floor, room in lit), 0, 0)
        dim = [sorted(levels)[0] / sorted(levels)[-1] for levels in lit.values() if len(levels) == 3]
        self.report.near("11 a room's dimmed pane, as a share of its others, farthest", max(dim, key=lambda d: abs(d - DIMMED)), DIMMED, 0.05)
        self.report.at_most("11 light on the bands of the guest floors", glowing, 0)

    def night(self):
        """The public floors, the greatest light, and that nothing else shines."""
        middles = [(k, (a + b) / 2) for k, (a, b) in enumerate(pairwise(JOINT))]
        hall = [float(self.cell(FRONT, x, 8.4)[1].max()) for k, x in middles if 8 <= k < PODIUM_PANE]
        box = [float(self.cell(FRONT, x, 12.7)[1].max()) for k, x in middles if BOX_PANES[0] <= k < BOX_PANES[1]]
        for name, found in (("lower row", hall), ("box", box)):
            self.report.near(f"11 {name}: its brightest pane, half way up", max(found), PUBLIC_LIGHT[0] * (1 + SILL_LIGHT) / 2, 0.01)
        dark = sum(level < 0.01 for level in (*hall, *box)) / len((*hall, *box))
        self.report.near("11 public floors: share of dark panes", dark, 1 / PUBLIC_DARK, 0.03)
        glass = self.model.materials[self.model.material_named("hotel_glass")]
        light = self.look.pictures[self.model.json["textures"][glass["emissiveTexture"]["index"]]["source"]]
        self.report.at_most("11 greatest light in any channel", float(light.max()), 0.46)
        shining = [m["name"] for m in self.model.materials if "emissiveTexture" in m or max(m.get("emissiveFactor", (0, 0, 0))) > 0]
        self.report.near(f"11 materials that shine beside the glass {shining}", len(shining) - 1, 0, 0)
        self.report.near("11 lit faces outside the guest walls and the public floors", len(self.strays(light)), 0, 0)

    def strays(self, light):
        """The faces of glass whose tile is lit though they lie neither on a guest floor's wall nor in the front's public rows."""
        own = self.model.material == self.model.material_named("hotel_glass")
        middles, spots = self.corners[own].mean(1), self.model.uvs[own].mean(1)
        rows, columns = (np.clip((spots[:, k] * SHEET).astype(int), 0, SHEET - 1) for k in (1, 0))
        shines = light[SHEET - 1 - rows, columns].max(1) > 0.01
        paths, found = [path for path, _ in self.guest_walls().values()], []
        for p in middles[shines]:
            behind = abs(math.dist(p[:2], CENTRE) - FRONT_R)
            public = behind < BOX_OUT + 0.05 and p[2] < BOX_HEAD and BLOCK_S[1] < FRONT.along(p) < JOINT[PODIUM_PANE]
            guest = p[2] > OVERHANG and any(abs((p[:2] - path.at(path.along(p), 0)[:2]) @ path.out(path.along(p))) < 0.35 for path in paths)
            found += [] if public or guest else [p]
        return found

    # ---------------------------------------------------------------- the open storey, and what stands
    def storey(self):
        """Level rays at h 3 toward the podium pass its front and meet the storey's back; the floor lies under it."""
        columns = [t for t, r in PODIUM_COLUMNS if r < 85]
        free = [t for t in np.arange(223.0, 243.0, 0.5) if min(abs(t - c) for c in columns) > 0.4]
        far = [self.outward(t, 3.0)[0] for t in free]
        self.report.at_least(f"12 nearest wall that {len(free)} rays at h 3 meet between the columns, as a radius", min(far), 89.0)
        stand = [name == "concrete" and r < 85 for r, name in (self.outward(t, 3.0) for t in columns)]
        self.report.near("12 columns that stand in the storey's front", sum(stand), len(columns), 0)
        wall = Podium().walls["south"]
        for r, behind in ((96.0, STOREY_SOUTH), (108.0, FLUSH_BEHIND)):
            spot = self.met(wall.at(r - PODIUM_R, 3.0, 5.0), (*-wall.out(0), 0))[0]
            self.report.near(f"12 wall behind the slate's south face at r {r:.0f}, h 3", -float((spot[:2] - wall.a) @ wall.out(0)), behind, 0.03)
        self.report.near("12 floor of the storey at t 232, r 86", self.down(*polar(232, 86), 5.0), STOREY_FLOOR, 0.15)

    def touch(self, i, j):
        """Whether two pieces cross, or one has a corner within 1 mm of the other."""
        return bool(self.trees[i].overlap(self.trees[j])) or any(
            self.trees[b].find_nearest(Vector(p), 0.001)[0] for a, b in ((i, j), (j, i)) for p in self.pieces[a]
        )

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm."""
        held, front = set(), [i for i, q in enumerate(self.pieces) if q[:, 2].min() < -2]
        while front:
            i = front.pop()
            held.add(i)
            front += [j for j in range(len(self.pieces)) if j not in held and j not in front and self.touch(i, j)]
        loose = [np.round((q.min(0) + q.max(0)) / 2, 2).tolist() for i, q in enumerate(self.pieces) if i not in held]
        self.report.near(f"1 pieces that touch nothing: {loose[:8]}", len(loose), 0, 0)


def alpha_of(model, number):
    """The alpha of an image in the file, as rows from the bottom up, from 0 to 1."""
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "picture.png"
        path.write_bytes(model._view(model.json["images"][number]["bufferView"]))
        loaded = bpy.data.images.load(str(path))
        (wide, high), pixels = loaded.size, np.array(loaded.pixels, "f")
        bpy.data.images.remove(loaded)
    return pixels.reshape(high, wide, 4)[:, :, 3]


def rows_of_right(name):
    """The rows of the table, whatever this build broke."""
    kept = set(BROKEN)
    BROKEN.clear()
    rows = rows_of(name)
    BROKEN.update(kept)
    return rows


def panes_of(along):
    """How many panes the triangles of a wall's glass make: by their middles along it, those closer than 0.3 m being one. Triangles under half a
    metre wide are pieces beside a corner of a neighbour."""
    places = np.sort(((along.min(1) + along.max(1)) / 2)[np.ptp(along, axis=1) > 0.5])
    return int(1 + (np.diff(places) > 0.3).sum()) if len(places) else 0


def measure_manifest(report, path, out):
    """Installs the model into a copy of the airport's folder, then the other entries again, and compares the folders."""
    here, draft = REPO / "scenery" / "KSFO", out / "draft" / "KSFO"
    shutil.copytree(here, draft, dirs_exist_ok=True)
    manifest.install(draft, "KSFO", path, ENTRY)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("14 entries of other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("14 entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    changed = [p.name for p in here.iterdir() if p.name not in ("manifest.json", MODEL) and p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"14 other files whose bytes changed {changed}", len(changed), 0, 0)
    kept = after["version"] == before["version"] == "1.1.1" and all(after[key] == before[key] for key in ("removes", "cameraPosition"))
    report.near(f"14 version {after['version']}, removes and the camera's place kept", int(kept), 1, 0)
    for entry in others:
        manifest.install(draft, "KSFO", draft / entry["modelFile"], entry)
    report.near("14 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)
    shutil.rmtree(out / "draft")


def measure_hotel(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 25_000, megabytes=1.5, side=SHEET, images=4, materials=7)
    for check in (gates.basics, gates.curve, gates.base, gates.tops, gates.dashes, gates.low_rims, gates.grids, gates.shine, gates.rooms, gates.night,
                  gates.storey, gates.standing):  # fmt: skip
        check()
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    measure_manifest(report, path, out)
    names = [m["name"] for m in gates.model.materials]
    report.note("triangles by material", dict(Counter(names[i] for i in gates.model.material)))
    report.write(out / "grand_hyatt_measures.json")
    return report


def prove(out):
    """Builds every fault of BREAKS and returns the gates that let it pass."""
    missed = []
    for name, wanted in BREAKS.items():
        BROKEN.clear()
        BROKEN.add(name)
        folder = out / "broken"
        folder.mkdir(exist_ok=True)
        write(folder / MODEL)
        failed = [row["measure"] for row in measure_hotel(folder / MODEL, folder).failed]
        shutil.rmtree(folder)
        for gate in wanted:
            own = [row for row in failed if row.split()[0] == gate]
            print(f"PROVED {'yes' if own else 'NO'} | {name} | gate {gate} | {len(own)} rows fail: {'; '.join(own[:2])}")
            missed += [] if own else [f"{name} at gate {gate}"]
    BROKEN.clear()
    return missed


# ================================================================ stills
AFTERNOON, MORNING = (views.turn_of(235, AXIS), 36), (views.turn_of(123, AXIS), 32)  # late September, 15:40 and 10:00
SIZE = (1600, 1000)


def solved(eye, turn, focal, size, centre=(0, 0)):
    """A camera solved from a photo (brief, "Stills"). turn is yaw, pitch and roll; centre is how far the lens's middle lies right of and below
    the picture's. The still is half as large as the photo."""
    shift = (-centre[0] / size[0], centre[1] / size[0])
    return views.photo(tuple(place(*eye)), *turn, focal / 2, tuple(s // 2 for s in size)) | {"shift": shift, "light": AFTERNOON}


def near(eye, target, view=60, light=MORNING):
    return {"eye": tuple(place(*eye)), "target": tuple(place(*target)), "view": view, "size": SIZE, "light": light}


VIEWS = {
    "photo_south": solved((120.26, -2.29, 3.46), (192.233, -1.194, -0.791), 4318.8, (3840, 2560), (-670, 977)),
    "photo_long": solved((669.78, 381.44, 5.85), (209.801, 1.809, -0.206), 26733.7, (3840, 2560)),
    "photo_north": solved((7.69, 77.28, 0.59), (254.380, 19.193, 11.727), 2719.8, (3840, 2560)),
    "photo_entrance": solved((9.85, 38.26, 1.88), (260.432, 20.276, 2.504), 1749.9, (3582, 2576), (132, 120)),
    "photo_air": solved((-816.84, 820.04, 117.98), (-43.691, -7.724, 1.282), 8236.8, (2763, 1842)),
    "c_front": near((90, 70, 30), (0, -2, 24), 70), "c_roofs": near((60, 60, 95), (-5, 0, 40), 60),
    "c_core": near((5, 40, 62), (-15, 0, 46), 50), "c_step": near((12, 30, 55), (-6, 2, 44), 45),
    "c_north_void": near((15, 62, 12), (-20, 40, 17), 45), "c_north_west": near((-55, 65, 24), (-29, 34, 15), 55, AFTERNOON),
    "c_south_void": near((62, -52, 22), (36, -36, 17), 45), "c_south_shaft": near((50, -75, 30), (30, -42, 28), 60),
    "c_podium": near((66, 20, 22), (38, -10, 11), 60), "c_podium_roof": near((62, 14, 34), (34, -14, 14), 60),
    "c_storey": near((56, 6, 3.2), (40, -10, 4), 65), "c_box": near((22, 24, 12), (0, 6, 16), 50), "c_frame": near((22, 34, 40), (-4, 12, 40), 45),
    "c_canopy": near((34, 38, 9), (6, 8, 6), 55), "c_back": near((-70, -90, 45), (0, -15, 22), 60, AFTERNOON),
    "c_west": near((-75, -10, 30), (-28, 5, 18), 65, AFTERNOON), "c_link": near((-62, 52, 14), (-34, 33, 14), 60, AFTERNOON),
    "c_top": {"eye": tuple(place(3, -3, 600)), "yaw": 90, "pitch": -90, "flat": 120, "size": (1400, 1400), "light": MORNING},
}  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    views.ground()
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, MORNING)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true", help="put the GLB and its entry into scenery/KSFO")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", default="", help="build it wrong on purpose: names from BREAKS, with commas")
    parser.add_argument("--prove", action="store_true", help="build every fault in turn, and see its gates fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    broken = set(filter(None, wanted.broken.split(",")))
    if not broken <= set(BREAKS):
        parser.error(f"--break knows {', '.join(BREAKS)}")
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    missed = prove(out) if wanted.prove else []
    BROKEN.update(broken)
    path = out / MODEL
    if not wanted.no_build:
        write(path)
    report = measure_hotel(path, out)
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if missed:
        raise SystemExit("gates that let a fault pass: " + ", ".join(missed))
    if wanted.install:
        if report.failed or broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KSFO", "KSFO", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
