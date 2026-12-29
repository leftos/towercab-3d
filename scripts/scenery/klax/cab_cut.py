"""Cuts DN's tower cab for Los Angeles down to what somebody in the room or outside the glass can see, for cab.py to build from.

The source stays outside the repo. It is read with the reader of common/cab_source.py, never with Blender's importer, and by a Python that
ignores the folder it runs in (-I). The numbers and rules are the brief's, docs/modelling/briefs/klax-cab.md: D is measured on DN's file, T is
our tower's, W is worked out from the two, C is chosen.

    uv run --no-project --python 3.12 --with numpy==2.5.5 --with moderngl==5.13.0 --with pillow==13.0.0 python -I
        scripts/scenery/klax/cab_cut.py <source> --out <folder>

It writes cab-cut.npz: one row a triangle, in cab coordinates (metres, Z up from the carpet, origin on the tower's axis), with everything that
moves already in its new place. Beside it lies cab-photos.npz: the pictures that are kept, by their number, cut to their part, painted over and
at their size, and the numbers of all that were opened.
"""

import argparse
import sys
from pathlib import Path

import moderngl
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # -I leaves the script's own folder out as well
from common.cab_source import (
    Lookout,
    Source,
    Triangles,
    _small_and_flat,
    area,
    cut_plane,
    our_tower,
    outer_bowl,
    pieces,
    place,
    seat_and_back,
    seen_alone,
    seen_from_anywhere,
    two_sided,
    write_photos,
)

# ================================================================ the source (brief, D)
SOURCE_SHA256 = "d9b248d70d0bc3ae13313b2d8dfdc51bf529293686b8dd8ac187ab1efb58367c"
ORIGIN = -5.90, 5.65, 2.24  # the tower's axis (x, z) and the carpet (y) in the file's own coordinates
AXIS_BEARING = 83.3  # compass bearing of +X in cab coordinates

# ================================================================ our tower, and what cab.py lays between it and the room
# Bearings of the middles of its sides, long and short in turn, and how much farther from the axis than the first each stands (T).
SIDES, FARTHER = tuple((83.3 + 45 * k) % 360 for k in range(8)), (0.0, 0.79) * 4
WALLS = ((-0.60, 4.97), (0.55, 4.97), (3.10, 5.65), (5.40, 6.20))  # height and half width of the walls' feet and heads, under the glass and over it
FLOOR = -0.14  # height of the floor that closes the stair over our tower's roof (C)
# Height and half width of the lining's foot and head, then of the closing strip's foot and of the ceiling's edge (C).
FITTINGS = ((FLOOR, 4.90), (0.53, 4.90), (3.104, 5.639), (3.14, 5.30))
SILL = ((0.53, 4.945), (0.53, 4.70), (0.57, 4.70), (0.57, 4.955))  # along the sill's underside, up its inner side, out to our glass (C)

# ================================================================ what goes (brief, "Goes")
OUTSIDE = (  # shell, balcony and rail, panes, shades
    *("__AUTO_6", "__AUTO_7", "__AUTO_10", "__AUTO_11", "__AUTO_12"),
    *("Glass_Basic_01", "__0103_Blue_1", "PBR0216_10_DOWNLOAD600"),
)
TRIM, TRIM_FROM = "__auto_13", 2.90  # over this height this paint is the ceiling's edge
LEDGE, LEDGE_FROM, LEDGE_Z = "_0128_White", 4.60, (0.40, 0.80)  # his ledge and lining: beyond this half width, between these heights
SHADE_BARS, SHADE_FROM = (TRIM, "__Color_009_1"), 0.56  # the lower ends of his shades, beyond the same half width and over this height
OVERHEAD = 1.95  # over this height only what hangs from the ceiling stays
# Half width at which the room is cut off, and metres past it that a whole face may lie and still be cut there (C). The small figure stands beyond.
ROOM_END, EDGE = 4.93, 0.004
ZERO_AREA = 1e-9  # square metres
GONE = {  # the boxes, X, Y and Z, of the middles of pieces that go whole, and how long the longest of them is
    "life-size person": (((0.85, 1.50), (0.50, 0.72), (0.20, 2.05)), 2.1),
    "arrow sign": (((-5.10, -4.88), (3.00, 3.25), (1.10, 1.60)), 1.3),
    "dark screen": (((4.20, 4.48), (-1.80, -1.15), (1.33, 1.74)), 1.3),
    "checklist": (((-3.28, -3.19), (-0.77, -0.74), (1.31, 1.42)), 1.3),
    "joke sign": (((4.43, 4.47), (-0.17, 0.00), (1.70, 1.76)), 1.3),
    "pole of a clearance screen": (((-3.44, -3.35), (-0.06, 0.01), (1.10, 1.30)), 0.5),  # it stands among the parts of the strip printer
}
JAR_TOP = 1.45  # pieces of the coffee machine that reach over this height are its loose second jar
LETTER_SIZE, LETTER_THICK = (0.06, 0.03), 0.0006  # letters made of triangles are flat pieces that touch nothing, no larger than this (D)
OPAQUE = ("coffee machine", "sink")  # groups whose see-through things are built opaque; every other one goes

# ================================================================ the groups (brief, "Stays"): X, Y, Z of a piece's middle. The first box wins.
# What cab.py builds anew. These groups go whole, before one looks what can be seen, so that what stood behind them counts as seen.
TO_REBUILD = {
    "discs": (((3.20, 3.45), (-4.10, -3.85), (3.00, 3.10)), ((-0.15, 0.05), (3.55, 3.72), (3.00, 3.10))),
    "light panels": (
        ((-3.17, -2.97), (1.67, 1.87), (3.03, 3.09)),
        ((2.89, 3.09), (-2.57, -2.37), (3.03, 3.09)),
        ((2.89, 3.09), (0.69, 0.89), (3.03, 3.09)),
        ((0.05, 0.25), (1.95, 2.15), (3.03, 3.09)),
    ),
    "lamps": (((-4.95, 4.95), (-5.00, 5.00), (2.60, 3.034)),),
    "papers": (),  # joined to the desk, see JOINED
    "jack plates": (
        ((3.15, 3.55), (-3.20, -2.82), (0.87, 0.95)),
        ((3.15, 3.55), (2.82, 3.20), (0.87, 0.95)),
        ((-2.80, 2.80), (3.70, 3.82), (0.84, 0.95)),
        ((-2.80, 2.80), (-3.82, -3.70), (0.84, 0.95)),
        ((3.70, 3.82), (-2.80, 2.80), (0.84, 0.95)),
        ((-2.80, -2.68), (-1.10, 0.30), (0.84, 0.95)),
    ),
    "visual range": (((3.80, 4.00), (3.09, 3.36), (0.85, 1.10)), ((3.93, 4.25), (-3.19, -2.87), (0.85, 1.10))),
    "radar keyboards": (
        ((1.35, 1.93), (4.23, 4.71), (0.86, 1.04)),
        ((2.99, 3.47), (3.36, 3.84), (0.86, 1.04)),
        ((3.76, 4.24), (1.61, 2.09), (0.86, 1.04)),
        ((3.81, 4.29), (-2.57, -2.09), (0.86, 1.04)),
        ((2.65, 3.19), (-4.06, -3.51), (0.86, 1.04)),
        ((0.85, 1.33), (-4.22, -3.74), (0.86, 1.04)),
        ((-0.37, 0.11), (-1.59, -1.11), (1.10, 1.18)),
    ),
    "surface keyboards": (  # then the pad with the ball of each
        ((-0.79, -0.44), (4.14, 4.52), (0.94, 1.04)),
        ((2.61, 2.99), (3.51, 3.86), (0.94, 1.04)),
        ((0.31, 0.63), (-1.63, -1.25), (1.10, 1.16)),
        ((1.35, 1.73), (-4.03, -3.74), (0.94, 1.04)),
        ((-0.82, -0.49), (-4.52, -4.14), (0.94, 1.04)),
        ((-3.37, -2.99), (-4.16, -3.80), (0.94, 1.04)),
        ((-0.44, -0.24), (4.19, 4.43), (0.94, 1.04)),
        ((2.78, 3.02), (3.86, 4.02), (0.94, 1.04)),
        ((0.11, 0.31), (-1.55, -1.31), (1.10, 1.16)),
        ((1.48, 1.72), (-4.27, -4.03), (0.94, 1.04)),
        ((-1.06, -0.82), (-4.43, -4.19), (0.94, 1.04)),
        ((-3.47, -3.23), (-3.90, -3.66), (0.94, 1.04)),
    ),
    "white keyboard": (((-3.22, -2.98), (-0.80, -0.27), (0.97, 1.03)),),
    "strip printers": (((3.78, 4.42), (-0.70, -0.38), (0.95, 1.25)), ((-3.43, -2.70), (-0.05, 0.28), (0.95, 1.25))),
    "strip screens": (
        ((4.02, 4.66), (-0.42, 0.22), (1.00, 1.40)),
        ((1.83, 2.47), (3.59, 4.08), (0.96, 1.40)),
        ((-1.04, -0.40), (3.60, 4.24), (0.96, 1.40)),
        ((1.98, 2.62), (-4.04, -3.60), (0.96, 1.40)),
        ((0.20, 0.84), (-4.06, -3.60), (0.96, 1.40)),
        ((-0.98, -0.34), (-4.10, -3.60), (0.96, 1.40)),
    ),
    "radar monitors": (
        ((2.86, 3.40), (-4.28, -3.74), (1.04, 1.70)),
        ((0.92, 1.46), (-4.58, -4.04), (1.04, 1.70)),
        ((2.66, 3.20), (3.65, 4.19), (1.04, 1.70)),
        ((-0.33, 0.19), (1.23, 1.77), (1.20, 1.70)),
        ((-0.515, 0.00), (-1.82, -1.28), (1.20, 1.70)),
        ((4.08, 4.62), (-2.47, -1.98), (1.04, 1.70)),
        ((-1.31, -0.77), (4.18, 4.72), (1.04, 1.70)),
        ((3.97, 4.51), (1.32, 1.80), (1.04, 1.70)),
        ((-4.22, -3.72), (-3.60, -3.06), (1.04, 1.70)),
        ((-1.49, -0.98), (-4.71, -4.17), (1.04, 1.70)),
        ((1.36, 1.90), (4.18, 4.72), (1.04, 1.70)),
    ),
    "surface screens": (
        ((-0.98, -0.48), (-4.69, -4.19), (1.04, 1.60)),
        ((-0.82, -0.33), (1.28, 1.78), (1.20, 1.60)),
        ((3.84, 4.34), (0.82, 1.32), (1.04, 1.60)),
        ((1.43, 1.93), (-4.61, -4.11), (1.04, 1.60)),
        ((-0.77, -0.27), (4.26, 4.76), (1.04, 1.60)),
        ((0.00, 0.50), (-1.75, -1.25), (1.20, 1.60)),
        ((1.91, 2.41), (4.23, 4.58), (1.04, 1.60)),
        ((-3.53, -3.03), (-4.26, -3.76), (1.04, 1.60)),
    ),
    "information screens": (
        ((3.80, 4.44), (2.73, 3.37), (1.00, 1.75)),
        ((-2.14, -1.50), (-4.73, -4.09), (0.84, 1.75)),
        ((-0.02, 0.50), (-4.73, -4.33), (0.84, 1.75)),
        ((-3.65, -3.01), (-2.14, -1.50), (0.84, 1.75)),
        ((4.20, 4.60), (-1.14, -0.74), (0.98, 1.75)),
        ((-2.01, -1.37), (4.17, 4.61), (0.84, 1.75)),
        ((0.11, 0.75), (4.18, 4.61), (0.84, 1.75)),
    ),
    "taxi screens": (
        ((-2.69, -2.13), (-4.59, -4.03), (0.84, 1.45)),
        ((3.46, 4.02), (3.37, 3.73), (0.84, 1.45)),
        ((3.50, 3.90), (-3.68, -3.12), (0.98, 1.45)),
    ),
    "camera screens": (((3.74, 4.34), (-3.01, -2.47), (1.03, 1.60)), ((-1.43, -0.93), (-2.00, -1.50), (1.12, 1.60))),
    "flow and weather screens": (
        ((4.40, 4.50), (-0.50, 0.25), (1.36, 1.90)),
        ((3.80, 4.15), (-1.20, -0.50), (1.00, 1.35)),
        ((3.96, 4.10), (-1.80, -1.15), (1.02, 1.35)),
    ),
    "briefing screen": (((-2.56, -2.05), (4.30, 4.65), (0.90, 1.40)),),
    "scales screen": (((4.40, 4.60), (0.20, 0.65), (0.86, 1.72)),),
    "clearance screens": (((-3.30, -3.12), (-1.30, -0.80), (0.97, 1.36)), ((-3.25, -3.02), (-0.33, 0.12), (1.00, 1.36))),
    "voice screens": (
        ((-3.74, -3.32), (-3.72, -3.30), (0.95, 1.60)),
        ((3.09, 3.51), (3.47, 3.89), (1.04, 1.60)),
        ((1.91, 2.33), (1.52, 1.94), (1.10, 1.60)),
        ((2.30, 2.72), (-4.44, -4.02), (0.95, 1.60)),
        ((-0.50, -0.08), (-4.50, -4.08), (0.95, 1.60)),
        ((-0.26, 0.16), (4.14, 4.56), (0.95, 1.60)),
        ((-3.36, -3.15), (-0.78, -0.41), (1.12, 1.44)),
        ((4.02, 4.44), (1.80, 2.19), (1.03, 1.60)),
        ((1.59, 2.01), (1.31, 1.73), (1.10, 1.60)),
        ((-3.43, -3.01), (-2.50, -2.08), (0.95, 1.60)),
        ((1.48, 1.90), (-1.59, -1.17), (1.18, 1.60)),
        ((4.03, 4.45), (-1.98, -1.56), (0.95, 1.60)),
        ((4.02, 4.44), (2.19, 2.61), (0.95, 1.60)),
        ((1.79, 2.21), (-1.86, -1.44), (1.18, 1.60)),
        ((0.90, 1.32), (4.07, 4.49), (0.95, 1.60)),
        ((0.51, 0.93), (-4.53, -4.11), (0.95, 1.60)),
    ),
    "wind displays": (((3.12, 3.44), (3.79, 4.11), (1.10, 1.42)), ((3.27, 3.49), (-3.91, -3.59), (1.10, 1.42))),
    "wind shear boxes": (((2.25, 2.75), (4.09, 4.41), (0.95, 1.35)), ((2.05, 2.48), (-4.54, -4.20), (0.95, 1.27))),
    "clearance rack": (((-3.44, -3.21), (-0.78, -0.30), (0.95, 1.13)),),
    "toaster oven": (((-3.32, -3.00), (0.50, 1.00), (0.94, 1.20)),),
    "white coffee machine": (((-3.30, -3.10), (3.98, 4.30), (0.95, 1.25)),),
    "wall plates": (  # switches, soap dispenser, fire panel
        ((-3.22, -2.86), (4.10, 4.16), (0.62, 0.79)),
        ((-3.58, -3.38), (1.86, 2.00), (0.73, 1.18)),
        ((-3.44, -3.10), (1.90, 1.95), (0.55, 0.70)),
    ),
    "computer case": (((-2.72, -2.58), (4.36, 4.70), (0.85, 1.16)),),
    "microwave": (((-1.55, -1.05), (0.45, 1.26), (0.40, 0.90)),),
    "clipboard": (((3.80, 4.15), (0.70, 0.97), (0.95, 1.00)),),
    "pens and tape": (((1.33, 1.95), (-1.46, -1.00), (1.10, 1.33)),),
    "desk lamp": (((-3.10, -2.90), (-1.50, -1.22), (0.95, 1.35)),),
    "keyboards and mice": (
        ((3.86, 4.00), (0.18, 0.68), (0.95, 0.99)),
        ((3.88, 4.09), (-0.41, 0.10), (0.95, 0.99)),
        ((3.83, 3.97), (-1.40, -0.85), (0.95, 0.99)),
        ((3.84, 4.05), (-1.39, -1.25), (0.95, 1.05)),  # the ball of the one beside it
        ((-2.72, -2.20), (4.13, 4.30), (0.95, 0.99)),
        ((-0.42, 0.10), (-4.42, -4.25), (0.85, 0.90)),
        ((3.85, 3.95), (-0.65, -0.54), (0.95, 1.00)),
        ((-3.02, -2.91), (-0.18, -0.10), (0.95, 0.99)),
        ((3.38, 3.48), (-3.36, -3.26), (0.95, 0.99)),
    ),
}
# DN's own things that stay, some of them cut down by cab.py. Of the chairs only the master is used.
KEPT = {
    "chairs": (
        ((3.12, 3.90), (-0.38, 0.48), (-0.05, 1.40)),
        ((2.62, 3.48), (-3.27, -2.41), (-0.05, 1.40)),
        ((-0.33, 0.54), (-2.86, -2.00), (-0.05, 1.40)),
        ((-1.31, -0.44), (-3.06, -2.20), (-0.05, 1.40)),
        ((-3.00, -2.14), (2.48, 3.35), (-0.05, 1.40)),
        ((-0.70, 0.16), (0.05, 0.91), (0.20, 1.60)),
    ),
    "wall clock": (((4.20, 4.48), (-1.80, -1.15), (1.74, 1.90)),),
    "desk telephone": (((-1.13, -0.89), (-1.43, -1.27), (1.10, 1.35)),),
    "paper tray": (((-0.90, -0.52), (-1.38, -1.08), (1.10, 1.22)),),
    "strip holders": (((4.30, 4.55), (-0.73, -0.64), (0.95, 1.25)), ((-3.35, -3.10), (0.30, 0.42), (0.95, 1.25))),
    "coffee machine": (((-3.42, -2.86), (1.10, 1.36), (0.95, 1.65)),),
    "sink": (((-3.42, -3.00), (1.44, 1.86), (0.75, 1.17)),),
    "extinguisher": (((-4.80, -4.60), (2.85, 3.05), (0.18, 0.52)),),
    "blue bin": (((-0.50, 0.10), (1.90, 2.27), (0.00, 1.05)),),
    "binoculars": (((0.50, 0.75), (4.07, 4.21), (0.95, 1.20)),),
    "light gun": (((0.30, 0.45), (3.90, 4.15), (0.95, 1.20)),),
}
# Built anew as well. Their boxes are wide, so they are asked last: what no other one has taken.
TO_REBUILD_LAST = {
    "tracks": (  # the ends of the shades' rolls hang at the same height, farther out
        ((-4.10, 4.10), (-4.10, 4.10), (2.93, 3.09)),
        ((4.40, 4.60), (-2.00, 2.00), (2.93, 3.09)),
        ((-3.00, 3.00), (4.10, 4.20), (2.93, 3.09)),
        ((-3.00, 3.00), (-4.85, -4.70), (2.93, 3.09)),
    ),
    "stands": (((-5.00, 5.00), (-5.00, 5.00), (0.99, 1.80)),),  # posts, arms and backs of the screens
    "louvred doors": (
        ((-2.80, 2.80), (4.10, 4.24), (0.00, 0.87)),
        ((-2.80, 2.80), (-4.24, -4.08), (0.00, 0.87)),
        ((4.10, 4.24), (-2.80, 2.80), (0.00, 0.87)),
        ((2.10, 4.24), (2.50, 4.80), (0.00, 0.87)),
        ((2.10, 4.24), (-4.80, -2.50), (0.00, 0.87)),
        ((-1.30, 1.80), (1.14, 1.26), (0.22, 1.10)),
        ((-1.30, 1.80), (-1.42, -1.30), (0.22, 1.10)),
    ),
}
GROUPS = TO_REBUILD | KEPT | TO_REBUILD_LAST
ROOM = "room"
LONGEST, LONGER = 1.3, {"lamps": 0.5, "light panels": 2.0, "tracks": 3.0, "louvred doors": 2.75}  # metres: a longer piece is none of the group's
# Things that are joined to the room in the file: a face that lies whole in the box belongs to the group, but for one in the room's own paints (D).
JOINED_LONG = 0.06  # metres: a face in one of these paints and no longer is still none of the room's (C)
JOINED_WHOLE = ("stands",)  # groups that take the room's own paints with them
JOINED = (
    ("stands", ((4.20, 4.42), (-2.78, -2.52), (0.850, 1.600))),  # the pole behind the cameras' screen
    ("papers", ((2.95, 3.75), (-3.65, -2.85), (0.955, 0.970))),
    ("jack plates", ((-2.80, 2.80), (3.68, 3.83), (0.850, 0.940))),
    ("jack plates", ((-2.80, 2.80), (-3.83, -3.68), (0.850, 0.940))),
    ("jack plates", ((3.68, 3.83), (-2.80, 2.80), (0.850, 0.940))),
    ("jack plates", ((-2.80, -2.65), (-1.20, 0.40), (0.850, 0.940))),
    ("jack plates", ((2.65, 3.83), (2.45, 3.70), (0.850, 0.940))),
    ("jack plates", ((2.65, 3.83), (-3.70, -2.45), (0.850, 0.940))),
    ("wall plates", ((-3.45, -3.22), (4.13, 4.17), (0.620, 0.790))),
)
OF_THE_ROOM = ("Color_M02", "M08_Obsidian_Black", "_31_SLAB_GRANITE_MARBLE_TEXTURE-SEAMLESS")
MASTERS = {"chairs": 2}  # which of the equal things is cut; cab.py places it wherever one stands
# Kept as seen from all round and from above: nobody in the room sees the near wall of the sink's bowl, but a hole there shows.
ALL_ROUND = {**MASTERS, "sink": 0}
# The seat, the back's cushion and the shell behind it have one paint. Cushion and shell get these colours (linear) instead, so that cab.py can
# tell the three apart. Metres: a piece of the chair in that paint and taller than this is one of the two.
SEAT_PAINT, BACK_TALL = "_0095_LightBlue", 0.40
CUSHION_COLOUR, SHELL_COLOUR = (0.2747, 0.5089, 0.7084), (0.3324, 0.4564, 0.6105)
LINER_PAINT, LINER_FROM = "M07_Charcoal_Gleam", 0.64  # over this height the grey is the shell's inner side, seen past the cushion: seat's colour

# ================================================================ what moves (brief, "Refitting")
CLOCK_DOWN = 0.39  # the wall clock takes the place of the dark screen (C)
LET_DOWN = {  # things that hung over the desk: group and number of the box it lies in, and metres down to the desk (D)
    ("desk telephone", 0): 0.0099,
    ("strip holders", 0): 0.1073,
    ("light gun", 0): 0.0097,
}
SINK_AXIS, SINK_RIM = (-3.212, 1.647), 0.953  # the bowl's middle, and the height under which only its inside is kept (D)
SINK_DOWN = 0.3  # of the bowl only what looks down more steeply than this is its outside: the inner wall leans out a little in places (D)

# ================================================================ where somebody looks from (brief, "Cutting")
LOOKOUT = Lookout(
    eye=(0.0, 0.0, 1.76),
    grid=(-3.0, -1.5, 0.0, 1.5, 3.0),
    reach=3.4,
    levels=(1.16, 1.76, 2.46),
    out=40.0,
    over=(-15.0, 12.0, 40.0),
    wide=16.0,
    left_out=(),
)

# ================================================================ the pictures that are kept (brief, "Pictures")
# By number: the part of it that is used, whether it is stored mirrored, its size in the sheet in pixels, and what is painted over in which paint.
# None is the middle colour of the place itself. Parts and places are left, top, right and bottom from 0 to 1, in the picture as it is stored.
# The last one is stored upside down: cab.py turns it.
WHOLE = (0.0, 0.0, 1.0, 1.0)
PLATE_PAINT = "#1A1B1D"  # of the property plate and the ringed key on the surface radar's keyboard, over which two plain keys are laid
PHOTOS = {
    110: (
        WHOLE,
        False,
        (448, 258),
        (
            ((0.0, 0.0, 0.215, 0.135), PLATE_PAINT),
            ((0.0, 0.135, 0.125, 0.345), PLATE_PAINT),
            ((0.024, 0.180, 0.073, 0.285), "#D9DAD8"),
            ((0.085, 0.180, 0.125, 0.285), "#3C9A44"),
        ),
    ),
    170: (WHOLE, True, (176, 200), ()),
    175: (WHOLE, True, (136, 200), ()),
    182: (WHOLE, True, (312, 160), (((0.40, 0.0, 0.64, 0.165), "#1B1C1E"),)),
    221: ((0.11, 0.11, 0.89, 0.84), False, (220, 160), ()),
    263: (WHOLE, False, (488, 148), (((0.90, 0.08, 0.97, 0.19), None), ((0.08, 0.84, 0.11, 0.95), None), ((0.488, 0.83, 0.52, 0.96), None))),
    318: (WHOLE, False, (300, 205), (((0.09, 0.505, 0.915, 0.815), "#0A0C14"),)),
}


# ================================================================ helpers
def ways():
    """The outward direction of each side of our tower in the plan, one a row."""
    turns = np.radians(AXIS_BEARING - np.array(SIDES))
    return np.column_stack([np.cos(turns), np.sin(turns)])


def beyond(corners, half_width):
    """How far each corner lies past the line of each side of the outline with this half width."""
    return corners[..., :2] @ ways().T - half_width - np.array(FARTHER)


def whole_beyond(corners, half_width):
    """Which triangles lie whole past the line of one side. One whose corners lie past different sides may still cross the room."""
    return (beyond(corners, half_width) > 0).all(1).any(1)


def in_box(points, box):
    """Which points lie in an upright box of three ranges."""
    low, high = np.array(box).T
    return ((points > low) & (points < high)).all(-1)


def in_groups(all_, names):
    """Which triangles belong to one of the groups with these names."""
    order = [*GROUPS, ROOM]
    return np.isin(all_.group, [order.index(name) for name in names])


# ================================================================ what goes, and the groups
def read(source, swap):
    """The source in cab coordinates without its shell, and the names of its paints."""
    keep = (area(source.corners) >= ZERO_AREA) & ~np.isin(source.names[source.paint], OUTSIDE)
    return place(source, ORIGIN, swap).only(keep), source.names


def shell(all_, names):
    """What stands outside the room or under its floor, his window ledge with his shades' ends, and the ceiling's edge."""
    low, high = all_.corners[..., 2].min(1), all_.corners[..., 2].max(1)
    name, (foot, head) = names[all_.paint], LEDGE_Z
    ledge = ((name == LEDGE) & (low > foot) & (high < head)) | (np.isin(name, SHADE_BARS) & (low > SHADE_FROM))
    gone = whole_beyond(all_.corners, ROOM_END + EDGE) | (high < FLOOR)
    return gone | (ledge & whole_beyond(all_.corners, LEDGE_FROM)) | ((name == TRIM) & (low > TRIM_FROM))


def sort_into_groups(all_, names):
    """Gives each triangle its group and which of the group's boxes it lies in, and hands back which triangles go.

    A piece goes by its middle, the first box that holds it wins, and what no box takes is the room. Then the things that are joined to the room
    are taken from it, face by face.
    """
    piece, low, high = pieces(all_.corners)
    middle, long = (low + high) / 2, (high - low).max(1)
    group, member, gone = np.full(len(low), len(GROUPS)), np.zeros(len(low), int), np.zeros(len(low), bool)
    boxes = [(g, m, box, LONGER.get(name, LONGEST)) for g, (name, rows) in enumerate(GROUPS.items()) for m, box in enumerate(rows)]
    for g, m, box, most in reversed(boxes):
        mine = (long < most) & in_box(middle, box)
        group[mine], member[mine] = g, m
    for name, (box, most) in GONE.items():
        mine = (long < most) & in_box(middle, box)
        print("GONE", name, np.count_nonzero(mine[piece]))
        gone |= mine
    gone |= (group == list(GROUPS).index("coffee machine")) & (high[:, 2] > JAR_TOP)
    all_.group, all_.member = group[piece], member[piece]
    own = ~np.isin(names[all_.paint], OF_THE_ROOM) | (np.ptp(all_.corners, axis=1).max(1) < JOINED_LONG)
    for name, box in JOINED:
        mine = in_groups(all_, (ROOM,)) & (own | (name in JOINED_WHOLE)) & in_box(all_.corners, box).all(1)
        all_.group[mine] = list(GROUPS).index(name)
    letters = _small_and_flat(all_.corners, piece, np.ones(len(all_), bool), LETTER_SIZE, LETTER_THICK)
    print("LETTERS", np.count_nonzero(letters), "triangles left out")
    overhead = in_groups(all_, (ROOM,)) & (all_.corners[..., 2].min(1) > OVERHEAD)
    return gone[piece] | letters | overhead


def without_replaced(all_):
    """The triangles but for the groups that cab.py builds anew."""
    replaced = (*TO_REBUILD, *TO_REBUILD_LAST)
    for name in replaced:
        print("REPLACED", name, np.count_nonzero(in_groups(all_, (name,))), "triangles left out")
    return all_.only(~in_groups(all_, replaced))


# ================================================================ what moves, and where the room ends
def move_things(all_):
    """Brings everything that moves to its new place."""
    all_.corners[in_groups(all_, ("wall clock",)), :, 2] -= CLOCK_DOWN
    for (name, member), down in LET_DOWN.items():
        all_.corners[in_groups(all_, (name,)) & (all_.member == member), :, 2] -= down


def end_room(all_):
    """Cuts everything off at the lining and at the stair's floor."""
    past = beyond(all_.corners, ROOM_END).max(2)
    for name in GROUPS:
        mine = in_groups(all_, (name,))
        if mine.any() and past[mine].max() > 0:
            print("PAST THE LINING", name, "by", round(float(past[mine].max()), 3))
    every = lambda a: np.ones(len(a), bool)
    for way, more in zip(ways(), FARTHER, strict=True):
        all_ = cut_plane(all_, every(all_), np.array([*way, 0.0]), ROOM_END + more)
    return cut_plane(all_, every(all_), np.array([0.0, 0.0, -1.0]), -FLOOR)


def about():
    """What stands about the room in the drawing of what is seen: our tower's walls, then lining, stair's floor, sill, strip and ceiling."""
    within = lambda *walls: our_tower(walls, AXIS_BEARING, SIDES, FARTHER)[:, ::-1]  # facing inward
    bands = lambda *walls: within(*walls).reshape(len(SIDES), 6, 3, 3)[:, :4].reshape(-1, 3, 3)  # without floor and lid
    return np.concatenate([our_tower(WALLS, AXIS_BEARING, SIDES, FARTHER), within(*FITTINGS), bands(*SILL), bands(*SILL[1:3], *SILL[1:3])])


def mark_back(all_, names):
    """Gives cushion and shell of the master chair's back colours of their own, and the shell's inner side that of the seat.

    Of the two tall pieces in the seat's paint the cushion is the one with fewer faces.
    """
    chair = in_groups(all_, ("chairs",)) & (all_.member == MASTERS["chairs"])
    mine = np.flatnonzero(chair & (names[all_.paint] == SEAT_PAINT))
    liner = chair & (names[all_.paint] == LINER_PAINT) & (all_.corners[..., 2].min(1) > LINER_FROM)
    all_.colour[liner] = all_.colour[mine[0]]
    piece, low, high = pieces(all_.corners[mine])
    tall = np.flatnonzero((high - low)[:, 2] > BACK_TALL)
    cushion = tall[np.bincount(piece)[tall].argmin()]
    all_.colour[mine[np.isin(piece, tall)]] = SHELL_COLOUR
    all_.colour[mine[piece == cushion]] = CUSHION_COLOUR


# ================================================================ the cut
def cut(source, swap):
    """The triangles that are left, and which of them somebody can see."""
    kept, names = read(source, swap)
    kept = kept.only(~shell(kept, names))
    kept = kept.only(~sort_into_groups(kept, names))
    kept = without_replaced(kept)
    kept = kept.only((kept.alpha == 1) | in_groups(kept, OPAQUE))
    move_things(kept)
    mark_back(kept, names)
    kept = end_room(kept)
    kept = kept.only(~outer_bowl(kept, list(GROUPS).index("sink"), SINK_AXIS, SINK_RIM, SINK_DOWN))
    context = moderngl.create_standalone_context()
    pixels = seen_from_anywhere(context, kept.corners, about(), LOOKOUT)
    for name, m in ALL_ROUND.items():
        mine = np.flatnonzero(in_groups(kept, (name,)) & (kept.member == m))
        pixels[mine] = seen_alone(context, kept.corners[mine])
    behind, kept.back = two_sided(kept.corners, pixels)
    kept.whole = seat_and_back(kept, list(GROUPS).index("chairs"), MASTERS["chairs"])
    return kept, (pixels > 0) & ~behind


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--also-open", type=int, help="only to prove the gate of cab.py on the pictures: it must then fail. Nothing of it is kept")
    parser.add_argument("--leave-out-swap", action="store_true", help="only to prove the winding gate of cab.py: it must then fail")
    wanted = parser.parse_args()
    wanted.out.mkdir(parents=True, exist_ok=True)
    source = Source(wanted.source, SOURCE_SHA256)
    write_photos(source, wanted.out / "cab-photos.npz", PHOTOS, None, wanted.also_open)
    kept, seen = cut(source, not wanted.leave_out_swap)
    del source
    names = [*GROUPS, ROOM]
    for g, name in enumerate(names):
        print(f"GROUP {name}: {np.count_nonzero(kept.group == g)} kept, {np.count_nonzero(seen & (kept.group == g))} seen")
    print("SEEN", np.count_nonzero(seen), "of", len(seen))
    found = kept.only(seen)
    fields = {name: getattr(found, name) for name in (*Triangles.FIELDS, "group", "member", "back", "whole")}
    np.savez_compressed(wanted.out / "cab-cut.npz", names=np.array(names), **fields)


if __name__ == "__main__":
    main()
