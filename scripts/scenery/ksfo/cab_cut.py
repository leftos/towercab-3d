"""Cuts DN's tower cab for San Francisco down to what somebody in the room or outside the glass can see, for cab.py to build from.

The source stays outside the repo. It is read with the reader of common/cab_source.py, never with Blender's importer, and by a Python that
ignores the folder it runs in (-I). The numbers and rules are the brief's, docs/modelling/briefs/ksfo-cab.md: D is measured on DN's file, T is
our tower's, W is worked out from the two, C is chosen.

    uv run --no-project --python 3.12 --with numpy==2.5.5 --with moderngl==5.13.0 --with pillow==13.0.0 python -I
        scripts/scenery/ksfo/cab_cut.py <source> --out <folder>

It writes cab-cut.npz: one row a triangle, in cab coordinates (metres, Z up from the carpet, origin on the cab's axis), lamps and tracks already
lowered. Every triangle has the paint it shows in colour (linear). picture is -1 where that is all it shows, else the number of a picture that
cab.py draws anew, or KEPT. new marks what shows only once the groups in REPLACED are gone. The groups in UNREAD keep their numbers and are not
written. Beside the triangles lie the eye, and in bounds what cab.py lays between his room and our glass: SHELF, CEILING, STRIP_FOOT and
STAIR_FLOOR in a row.
cab-photos.npz holds the picture that is kept and the numbers of all that were opened, in two lists: to be kept, and for their colour alone.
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
    paint_from_pictures,
    pieces,
    place,
    seat_and_back,
    seen_alone,
    seen_from_anywhere,
    two_sided,
    write_photos,
)

# ================================================================ the source (brief, D)
SOURCE_SHA256 = "d3b8eb3a07963f0ddfcc37d8c27a05daa6e14c587430043eabe2a467bda6ecc0"
ORIGIN = -1.515, -4.10, 0.0  # the cab's axis (x, z) and the carpet (y) in the file's own coordinates
AXIS_BEARING = 325.7  # compass bearing of +X in cab coordinates
EYE = (-0.543, -2.132, 1.57)  # the controller's: 2.2 m from the axis on bearing 70 (owner), 63.0 m above the ground

# ================================================================ our tower, his room, and what cab.py lays between the two
SIDES, FARTHER = tuple(range(13, 360, 15)), (0.0,) * 24  # bearings of the middles of our tower's sides, all equally far out (T)
ROOM_SIDES = tuple(range(13, 360, 45))  # and those of his room's (D)
# Height and half width of our walls' feet and heads, under the glass and over it (T).
WALLS = ((-2.40, 5.36), (0.86, 5.33), (3.37, 6.49), (5.60, 7.30))
SHELF = (4.20, 5.308, 0.83, 0.89)  # half width of the shelf's inner edge, along his sides, and of its outer one, along ours; underside and top (C)
CEILING, STRIP_FOOT = (3.42, 6.33), (3.35, 6.45)  # height and half width of the ceiling, and of where the strip that falls from its edge ends (C)
OPEN_SIDE, STAIR_FLOOR = (200.0, 306.0), -2.20  # bearings between which a new face closes the room under the shelf, down to the stair's floor (C)

# ================================================================ what goes (brief, "Goes")
PERSON = ((0.05, 0.85), (3.12, 3.45), (-0.60, 1.50))  # the box in which every piece of the person on the stair lies whole (D)
FRAMES = "material113"  # window frames and drawn shades
# What hangs in the windows: the rolls of the shades, their lower bars and those of the frames. Each is longer than this, lies whole beyond this
# half width, and has its lowest corner over this height (D).
HANGING_LONG, HANGING_FROM, HANGING_OVER = 1.0, 4.0, 0.86
OVERHEAD, TRACK_Z, TRACK_LONG = 3.60, (3.63, 3.67), 1.0  # over this height only the lamps' tracks stay (D)
ROOM_END = 4.30  # half width at which his walls are cut off, inside their outer faces (D)
LAMPS_DOWN, LAMP_Z = 0.24, 3.20  # lamps and tracks come down with the ceiling (C); a lamp is over this height (D)
SIGN = ((2.47, 2.61), (-3.18, -3.02), (1.01, 1.21))  # two words on the screen on bearing 13 (D)
AERIAL = ((-0.51, -0.06), (0.79, 1.22), (1.32, 1.95))  # the aerial photo on the column, with its rim (D)
SCREW = 7  # the picture on the head of every screw: they go, and cab.py lays plain discs
LETTER_SIZE, LETTER_THICK = (0.06, 0.03), 0.0006  # letters made of triangles are flat pieces that touch nothing, no larger than this (D)
# The outer shell of the sink's bowl goes: the bowl's middle in the plan, the height under which only its inside is kept, and how steeply a face
# looks down that is no part of the inside (D).
SINK_AXIS, SINK_RIM, SINK_DOWN = (1.792, 2.120), 0.970, 0.3
ZERO_AREA = 1e-9  # square metres
SMALL = 1.3  # metres: a larger piece is part of the room

# ================================================================ the screens (brief, "Monitors", "Small screens" and "Unlit screens"; D)
# Middle; wide and high; the bearing it faces and how far it leans back.
SCREENS = {
    "radars": (
        ((2.286, -3.270, 0.953), (0.432, 0.324), (192.1, 15.0)),
        ((-0.107, -3.805, 0.952), (0.432, 0.324), (235.7, 7.8)),
        ((-2.850, -2.697, 0.952), (0.432, 0.324), (283.1, 21.8)),
        ((3.829, -0.998, 0.950), (0.432, 0.324), (145.7, 0.0)),
    ),
    "surface screens": (  # and the weather, the wind and the two unlit ones
        ((2.669, -2.918, 0.916), (0.417, 0.339), (193.1, 15.0)),
        ((-0.626, -3.837, 0.903), (0.417, 0.339), (238.1, 15.0)),
        ((-2.542, -3.089, 0.865), (0.421, 0.344), (283.4, 30.0)),
        ((-3.903, -0.701, 0.851), (0.419, 0.342), (328.2, 23.2)),
        ((3.867, -1.487, 0.917), (0.417, 0.339), (148.1, 15.0)),
        ((3.867, 0.180, 0.878), (0.417, 0.339), (165.8, 15.0)),
        ((-0.496, -0.724, 2.054), (0.415, 0.336), (91.7, -30.6)),
        ((-3.641, 1.895, 0.915), (0.417, 0.339), (346.8, 15.0)),
        ((-1.075, 3.745, 1.090), (0.417, 0.339), (55.0, 0.0)),
    ),
    "information screens": (
        ((0.427, -0.400, 1.553), (0.405, 0.323), (14.8, 0.0)),
        ((0.379, -3.861, 0.914), (0.407, 0.325), (238.2, 7.5)),
        ((-3.961, -1.227, 0.848), (0.409, 0.328), (328.3, 15.0)),
        ((0.368, 1.007, 1.396), (0.407, 0.325), (283.2, -5.3)),
        ((3.777, -1.950, 0.887), (0.412, 0.331), (179.9, 23.8)),
    ),
    "wide screens": (
        ((1.892, -3.661, 0.877), (0.570, 0.341), (190.7, 6.4)),
        ((-0.100, -0.922, 1.981), (0.673, 0.290), (10.7, -2.5)),
        ((-3.354, -1.799, 0.617), (0.673, 0.290), (280.7, 12.5)),
        ((3.875, 0.716, 0.900), (0.570, 0.341), (147.9, 0.0)),
        ((0.498, -0.267, 2.060), (1.111, 0.614), (14.4, -1.8)),
    ),
    "other screens": (  # desk, two of the lights, list, a radar, clearance
        ((-0.984, -0.205, 1.216), (0.429, 0.359), (104.9, 0.0)),
        ((-1.301, 0.172, 1.381), (0.442, 0.242), (104.7, 0.0)),
        ((-0.935, 0.585, 1.659), (0.442, 0.242), (191.1, 0.0)),
        ((3.935, 1.265, 1.234), (0.413, 0.335), (133.0, 0.0)),
        ((3.903, 1.279, 0.849), (0.418, 0.341), (130.0, 19.1)),
        ((1.446, 0.131, 1.200), (0.380, 0.288), (223.7, -1.2)),
    ),
}
VOICE_PANELS = (
    ((2.932, -2.629, 0.887), (194.9, 19.3)),
    ((0.924, -3.859, 0.868), (239.9, 19.1)),
    ((-1.047, -3.776, 0.876), (239.9, 19.1)),
    ((-3.111, -2.305, 0.906), (291.7, 19.1)),
    ((-3.821, -0.233, 0.900), (322.7, 14.7)),
    ((-3.690, 0.931, 0.931), (330.6, 18.7)),
    ((-2.041, 3.488, 0.976), (357.2, 9.9)),
    ((3.511, -0.127, 0.904), (149.8, 10.0)),
    ((3.887, -0.492, 0.906), (146.7, 19.1)),
    ((0.565, -0.481, 1.325), (13.5, 1.0)),
    ((-0.549, -0.699, 1.292), (102.6, 15.3)),
    ((0.798, 0.722, 1.245), (282.1, 12.0)),
)
# How far from the middle of a screen, or of a voice panel, the middle of a piece of its housing lies at most: past the picture's edge to the
# sides and up, below its foot, behind it and before it, metres (C).
SCREEN_ROOM, VOICE_SIZE, VOICE_ROOM = (0.05, 0.10, 0.14, 0.03), (0.190, 0.146), (0.05, 0.08, 0.16, 0.04)

# ================================================================ the other groups (brief, "Stays"): X, Y, Z of a piece's middle. The first wins.
def round_box(x, y, z, wide, high):
    """The box round a middle that reaches wide to every side and high up and down."""
    return (x - wide, x + wide), (y - wide, y + wide), (z - high, z + high)


def between(low, high):
    """The box between two corners, a little wider."""
    return tuple((a - BOX_MORE, b + BOX_MORE) for a, b in zip(low, high, strict=True))


BOX_MORE = 0.02  # metres
CHAIR_WIDE, CHAIR_Z = 0.42, (-0.05, 1.20)
CHAIRS = ((1.945, -1.959), (-0.098, -2.691), (1.188, 1.828), (3.002, 0.511))  # the middle of each foot ring (D)
KNOB_UNITS = (  # two corners of each (D)
    ((-1.87, 3.62, 1.02), (-1.58, 3.79, 1.19)),
    ((0.47, 0.35, 1.37), (0.85, 0.79, 1.58)),
    ((0.38, -0.61, 1.00), (0.68, -0.33, 1.17)),
    ((3.40, -0.24, 0.57), (3.52, 0.03, 0.77)),
    ((3.78, -0.65, 0.56), (3.92, -0.22, 0.77)),
    ((3.06, -2.59, 0.73), (3.45, -2.22, 0.90)),
    ((1.09, -3.99, 0.74), (1.52, -3.83, 0.91)),
    ((-1.66, -3.90, 0.74), (-1.23, -3.73, 0.91)),
    ((-3.35, -2.51, 0.52), (-2.95, -2.09, 0.73)),
    ((-3.91, -0.25, 0.51), (-3.68, 0.17, 0.73)),
    ((-3.89, 0.69, 0.58), (-3.60, 0.95, 0.76)),
)
JACK_BOXES = (  # the middle of each red plate (D)
    *((-3.595, -0.403, 0.548), (-3.595, 1.021, 0.548), (-2.886, -2.205, 0.520), (-1.308, -3.414, 0.628)),
    *((0.780, -0.610, 0.883), (1.362, -3.532, 0.628), (2.149, -2.863, 0.627), (3.586, -0.523, 0.528)),
)
SURFACE_KEYBOARDS = (  # the middle of each, and the bearing it is read from (D)
    ((-3.632, -1.004, 0.631), 325.7),
    ((-2.501, -2.609, 0.630), 280.7),
    ((1.897, -3.083, 0.630), 190.7),
    ((3.314, -1.920, 0.633), 145.7),
    ((-1.69, -3.47, 0.75), 235.7),
    ((-1.08, 3.41, 0.84), 55.7),
)
KEYBOARD_ROOM = (0.20, 0.42, 0.15, 0.06)  # from the middle to the left, past the ball pad to the right, forward and back, and up and down (C)
GROUPS = {
    "chairs": tuple(((x - CHAIR_WIDE, x + CHAIR_WIDE), (y - CHAIR_WIDE, y + CHAIR_WIDE), CHAIR_Z) for x, y in CHAIRS),
    "lamps": (((-5, 5), (-5, 5), (LAMP_Z, OVERHEAD)),),
    "voice panels": VOICE_PANELS,
    "knob units": tuple(between(*corners) for corners in KNOB_UNITS),
    "jack boxes": tuple(round_box(*middle, 0.17, 0.14) for middle in JACK_BOXES),
    **SCREENS,
    "radar keyboards": tuple(
        between(*corners)
        for corners in (
            ((0.77, -4.01, 0.73), (1.19, -3.56, 0.80)),
            ((-1.61, 3.18, 0.79), (-1.31, 3.46, 0.87)),
            ((-2.78, -2.78, 0.52), (-2.34, -2.33, 0.61)),
            ((1.79, -3.34, 0.52), (2.14, -2.99, 0.60)),
            ((3.04, -2.20, 0.53), (3.48, -1.76, 0.62)),
        )
    ),
    "surface keyboards": SURFACE_KEYBOARDS,
    "white keyboards": (between((1.20, 0.10, 0.93), (1.79, 0.46, 0.99)), between((0.14, 1.23, 0.83), (0.66, 1.62, 0.87))),
    "red telephone": (between((0.04, -1.01, 1.13), (0.30, -0.61, 1.26)),),  # the other one's receiver begins at its cord
    "desk telephones": (between((-0.15, -1.05, 1.13), (0.09, -0.80, 1.31)), between((3.22, 1.43, 0.99), (3.39, 1.63, 1.21))),
    "black handset": (between((1.03, 0.13, 0.92), (1.13, 0.36, 1.00)),),
    "strip printers": (between((-3.49, 1.97, 0.69), (-2.81, 2.29, 1.01)), between((0.56, -0.30, 0.92), (1.17, 0.37, 1.27))),
    "coffee machine": (between((2.43, 2.26, 0.98), (2.97, 2.71, 1.46)),),
    "portable radio": (between((2.76, 1.71, 1.32), (3.24, 2.27, 1.88)),),
    "microwave": (between((2.72, 1.70, 0.98), (3.34, 2.36, 1.31)),),
    "sink": (between((1.52, 1.88, 0.80), (2.03, 2.40, 1.17)),),
    "copier": (between((-0.94, 3.36, 0.82), (-0.20, 4.06, 1.52)),),
    "fire alarm": (between((0.60, 2.53, 0.98), (0.68, 2.56, 1.09)),),
    "binoculars": (  # the first lies, the others stand
        between((-2.28, -3.27, 0.74), (-1.99, -3.00, 0.85)),
        round_box(3.035, -2.250, 0.85, 0.12, 0.13),
        round_box(-1.768, 3.246, 0.95, 0.12, 0.14),
    ),
    "clipboard": (between((-1.23, -0.34, 0.92), (-0.90, 0.01, 0.94)),),
    "small devices": (  # three clocks, the wind shear box, two time stamps, the tan radio
        round_box(-1.965, -3.653, 0.95, 0.12, 0.08),
        between((1.14, -3.98, 0.91), (1.31, -3.81, 0.97)),
        between((3.78, -0.65, 0.93), (4.03, -0.22, 1.03)),
        between((-2.42, -3.58, 0.68), (-2.08, -3.20, 1.02)),
        between((-0.75, -3.85, 0.72), (-0.40, -3.50, 0.95)),
        between((1.80, -3.50, 0.72), (2.15, -3.15, 0.95)),
        between((0.72, -0.35, 0.95), (1.10, 0.10, 1.25)),
    ),
    "arms": (
        between((0.60, -0.10, 1.34), (0.90, 0.35, 1.79)),
        between((-1.17, 0.08, 1.11), (-1.02, 0.34, 1.56)),
        between((-1.71, 3.79, 0.82), (-1.49, 4.01, 1.27)),
        ((-1.60, 1.30), (-1.50, 1.30), (1.34, 2.40)),
    ),
    "strips": (((-5, 5), (-5, 5), (0.73, 0.79)),),
    "louvres": (((-5, 5), (-5, 5), (0.03, 0.33)),),
}
ROOM, TRACKS = "room", "tracks"
LOUVRES_FROM = 3.30  # metres from the axis: what lies lower down and nearer is none of the louvres
MASTERS = {"chairs": 0}  # which of the equal things is cut; cab.py places it wherever one stands
# Seen from all round and from above: nobody in the room sees the near wall of the sink's bowl, but a hole there shows.
ALL_ROUND = {**MASTERS, "sink": 0}
REPLACED = (  # groups that cab.py builds anew. What stands behind them is kept as if they were gone
    *("lamps", "knob units", "jack boxes", *SCREENS, "arms", "radar keyboards", "surface keyboards", "white keyboards", "strip printers"),
    *("microwave", "copier", "clipboard", "small devices", "strips"),
)
# Of these cab.py reads nothing at all. In the other groups it finds a desk, a tray or a bracket of the room.
UNREAD = ("lamps", "voice panels", *SCREENS, "arms", "strip printers", "copier", "clipboard")

# ================================================================ where somebody looks from (brief, "Cutting")
LOOKOUT = Lookout(
    eye=EYE,
    grid=(-3.0, -1.5, 0.0, 1.5, 3.0),
    reach=3.4,
    levels=(1.07, 1.57, 2.27),
    out=40.0,
    over=(-15.0, 12.0, 40.0),
    wide=16.0,
    left_out=((0.0, 0.0),),  # it lies in the column
)

# ================================================================ the pictures (brief, "Pictures" and "Paint out of a picture")
NEVER = (88, 119)  # a face and a duty log with names: not opened, not even for a colour
PLAIN = 12  # counts of 255: where what a triangle shows of its picture spreads no wider, it is plain and has that colour
KEPT = 23
# Pictures that a surface carries whole, so that a spot of one colour on it is no paint: those that tile, on every triangle, and drawings, papers
# and screens on every one larger than this, in square metres. The smaller ones show a paint that happens to lie on the same sheet.
TILED, DRAWN_OVER = (1, 6, 31, 53, 60), 0.002
WHOLE = (0.0, 0.0, 1.0, 1.0)
CASE_PAINT, CASE_EDGE, KEY_BED = "#383D38", "#313432", "#1A1B1D"  # of the keyboard's case, its left edge and between its keys, read off the photo
# Painted over on the surface keyboard: a property plate and a ringed key. The case runs on there, with two plain keys, one white and one green,
# each a side and a face: left, top, right and foot of a box, and its paint.
OVER_THE_KEYBOARD = (
    ((0.0, 0.0, 0.215, 0.172), CASE_PAINT),
    ((0.0, 0.172, 0.018, 0.345), CASE_EDGE),
    ((0.018, 0.172, 0.125, 0.345), KEY_BED),
    ((0.0215, 0.178, 0.0800, 0.290), "#6E6F6D"),
    ((0.0270, 0.186, 0.0745, 0.262), "#A9AAA8"),
    ((0.0865, 0.178, 0.1445, 0.290), "#124A16"),
    ((0.0935, 0.186, 0.1395, 0.262), "#53C14D"),
)
PHOTOS = {KEPT: (WHOLE, False, (448, 258), OVER_THE_KEYBOARD)}  # the part that is used, whether it is turned over, its size in pixels
SCREEN, PAPER, FRAME, DARK, GRANITE, CARPET = "#14191C", "#A9AAA8", "#232426", "#2A2C2E", "#5E6164", "#28303A"
# What stands for a picture on every triangle that is not plain: by its numbers the paint, or None for the middle colour of what it shows.
STANDS_FOR = {
    (0, 7, 22, 52, 54, 55, 56, 57, 58, 59, 93, 116): None,  # small devices, metal, dirt, a scrap of a keyboard
    (1, 31): GRANITE,
    (*range(2, 6), *range(62, 71), 72, *range(74, 87), *range(109, 116), *range(127, 167)): DARK,  # the radar keyboard's caps
    (6,): "#17191B",
    (53, 60): CARPET,
    (8, 24, 29, 34, 35, 50, *range(95, 102), 104, *range(122, 126)): DARK,  # keys, marks of makers, backs of screens
    (9, 10, 20, 21, 30, 36, 37, 40, 41, 47, 48, 49, 61, *range(168, 171), 173, 174): PAPER,
    (*range(11, 20), 71, 94, *range(25, 29), 42, 43, 44, 45, 46, 51, 73, 102, 107, 108, 118, 119, 120, 121, 126, 167, 171, 172): SCREEN,
    (32, 33, 106): "#9EA3A6",  # the printers
    (38, 39, 87, *range(89, 93), 103, 105): FRAME,
    (88,): "#9EA3A6",
    (117,): "#8A6A44",  # the clipboard's wood
    (KEPT,): DARK,  # its keys come from the photo that is kept
}
BARE_PAINT = "#0C0C0C"  # of a triangle without a picture; there is none in the file (D)


# ================================================================ places
def ways(sides):
    """The outward direction of each side in the plan, one a row."""
    turns = np.radians(AXIS_BEARING - np.array(sides))
    return np.column_stack([np.cos(turns), np.sin(turns)])


def half_width(points):
    """How far each point lies from the axis, square to the nearest side of his room."""
    return (points[..., :2] @ ways(ROOM_SIDES).T).max(-1)


def bearings(points):
    """The compass bearing of points from the axis."""
    return (AXIS_BEARING - np.degrees(np.arctan2(points[..., 1], points[..., 0]))) % 360


def own_axes(bearing, up):
    """The ways to the right, forward and up of a thing that looks to a bearing and leans back by up, in degrees, as rows."""
    t, e = np.radians(AXIS_BEARING - bearing), np.radians(up)
    out, right = np.array([np.cos(e) * np.cos(t), np.cos(e) * np.sin(t), np.sin(e)]), np.array([-np.sin(t), np.cos(t), 0.0])
    return np.array([right, out, np.cross(out, right)])


def in_box(points, box):
    """Which points lie in an upright box of three ranges."""
    low, high = np.array(box).T
    return ((points > low) & (points < high)).all(-1)


def before_a_screen(points, middle, size, room, looks):
    """Which points lie about a screen: room says how far past its edge, below its foot, behind it and before it."""
    own = (points - middle) @ own_axes(*looks).T
    (wide, high), (past, below, behind, before) = size, room
    low = (-wide / 2 - past, -behind, -high / 2 - below)
    return ((own > low) & (own < (wide / 2 + past, before, high / 2 + past))).all(1)


def in_member(points, name, row):
    """Which points lie in one of a group's places."""
    if name in SCREENS:
        middle, size, looks = row
        return before_a_screen(points, middle, size, SCREEN_ROOM, looks)
    if name == "voice panels":
        middle, looks = row
        return before_a_screen(points, middle, VOICE_SIZE, VOICE_ROOM, looks)
    if name == "surface keyboards":
        (middle, bearing), (left, right, across, up) = row, KEYBOARD_ROOM
        own = (points - middle) @ own_axes(bearing, 0.0).T  # the way to the right of the one who reads it
        return ((own > (-left, -across, -up)) & (own < (right, across, up))).all(1)
    return in_box(points, row) & ((name != "louvres") | (np.hypot(points[:, 0], points[:, 1]) > LOUVRES_FROM))


# ================================================================ what goes
def shell(all_, names):
    """The person first, then window frames, shades with their rolls, ceiling, roof, what lies outside the room, and the screws' heads."""
    piece, low, high = pieces(all_.corners)
    person = (in_box(low, PERSON) & in_box(high, PERSON))[piece]
    print("PERSON", int(person.sum()), "triangles")
    long, near = (high - low).max(1), np.full(len(low), np.inf)
    np.minimum.at(near, piece, half_width(all_.corners).min(1))
    hanging = (long > HANGING_LONG) & (near > HANGING_FROM) & (low[:, 2] > HANGING_OVER)
    print("HANGING in the windows", int(hanging.sum()), "pieces,", int(hanging[piece].sum()), "triangles")
    tracks = (low[:, 2] > TRACK_Z[0]) & (high[:, 2] < TRACK_Z[1]) & (long > TRACK_LONG)
    gone = (names[all_.paint] == FRAMES) | hanging[piece] | ((all_.corners[..., 2].min(1) > OVERHEAD) & ~tracks[piece])
    gone |= half_width(all_.corners).min(1) > ROOM_END
    gone |= in_box(all_.corners, SIGN).all(1) | in_box(all_.corners, AERIAL).all(1) | (all_.picture == SCREW)
    return person, gone


def sort_into_groups(all_):
    """Gives each triangle its group and which of the group's places it lies in, by the middle of its piece, and says which are letters.

    The first place that holds a piece wins, and what none takes is the room.
    """
    piece, low, high = pieces(all_.corners)
    middle, long = (low + high) / 2, (high - low).max(1)
    group, member = np.full(len(low), len(GROUPS)), np.zeros(len(low), int)
    rows = [(g, m, name, row) for g, (name, places) in enumerate(GROUPS.items()) for m, row in enumerate(places)]
    for g, m, name, row in reversed(rows):
        mine = (long < SMALL) & in_member(middle, name, row)
        group[mine], member[mine] = g, m
    group[(low[:, 2] > TRACK_Z[0]) & (long > TRACK_LONG)] = len(GROUPS) + 1
    all_.group, all_.member = group[piece], member[piece]
    return _small_and_flat(all_.corners, piece, np.ones(len(all_), bool), LETTER_SIZE, LETTER_THICK)


def in_groups(all_, names):
    """Which triangles belong to one of the groups with these names."""
    order = [*GROUPS, ROOM, TRACKS]
    return np.isin(all_.group, [order.index(name) for name in names])


def end_room(all_):
    """Cuts his walls off inside their outer faces, and column and uprights at the new ceiling."""
    everything = lambda: np.ones(len(all_), bool)
    for way in ways(ROOM_SIDES):
        all_ = cut_plane(all_, everything(), np.array([*way, 0.0]), ROOM_END)
    return cut_plane(all_, in_groups(all_, (ROOM,)), np.array([0.0, 0.0, 1.0]), CEILING[0])


# ================================================================ the paints
def linear(counts):
    """Counts of 255 as the linear colour a GLB holds."""
    part = np.asarray(counts, float) / 255
    return np.where(part <= 0.04045, part / 12.92, ((part + 0.055) / 1.055) ** 2.4)


def counts_of(paint):
    return [int(paint[i : i + 2], 16) for i in (1, 3, 5)]


def paint(all_, source):
    """Gives every triangle the colour it shows. One that is not plain keeps the number of its picture, for what cab.py lays there."""
    colour, spread = paint_from_pictures(source, all_.uv, all_.picture, NEVER)
    drawn = [number for numbers, stands in STANDS_FOR.items() if stands in (SCREEN, PAPER) for number in numbers]
    whole = np.isin(all_.picture, TILED) | (np.isin(all_.picture, drawn) & (area(all_.corners) > DRAWN_OVER))
    plain = (spread <= PLAIN) & ~whole
    colour[all_.picture < 0] = counts_of(BARE_PAINT)
    for numbers, stands in STANDS_FOR.items():
        if stands is not None:
            colour[np.isin(all_.picture, numbers) & ~plain] = counts_of(stands)
    listed = np.isin(all_.picture, [number for numbers in STANDS_FOR for number in numbers])
    bare = np.isnan(colour).any(1) | (~plain & ~listed & (all_.picture >= 0))
    if bare.any():
        raise SystemExit(f"{int(bare.sum())} triangles have no paint, of the pictures {np.unique(all_.picture[bare]).tolist()}")
    all_.picture = np.where(plain, -1, all_.picture)
    all_.colour = linear(colour)
    print("PLAIN", int(plain.sum()), "of", len(plain), "- the others by picture", _counted(all_.picture[~plain]))


def _counted(values):
    return dict(zip(*(a.tolist() for a in np.unique(values, return_counts=True)), strict=True))


# ================================================================ what stands about his room
def on_outline(sides, bearing, a):
    """A point in the plan of the outline with the half width a."""
    way = ways((bearing,))[0]
    return way * a / (ways(sides) @ way).max()


def quads(one, two, inward_from):
    """Two triangles between each two neighbours of two rings of points, turned toward a point."""
    made = []
    for i in range(len(one)):
        a, b, c, d = one[i - 1], one[i], two[i], two[i - 1]
        for face in ((a, b, c), (a, c, d)):
            out = np.cross(face[1] - face[0], face[2] - face[0]) @ (np.array(inward_from) - face[0])
            made.append(face if out > 0 else face[::-1])
    return made


def about():
    """Our tower's walls, then shelf, ceiling and strip, the face under the shelf and the stair's floor, as one looks at them from inside."""
    corners = np.array(SIDES) - 7.5  # every corner of his room meets one of ours
    ring = lambda sides, a, z: np.array([[*on_outline(sides, b, a), z] for b in corners])
    near, far, under, top = SHELF
    over, below = (0, 0, 9.0), (0, 0, -9.0)
    made = quads(ring(ROOM_SIDES, near, top), ring(SIDES, far, top), over) + quads(ring(ROOM_SIDES, near, under), ring(SIDES, far, under), below)
    made += quads(ring(ROOM_SIDES, near, under), ring(ROOM_SIDES, near, top), (0, 0, top))
    made += quads(ring(SIDES, 0.001, CEILING[0]), ring(SIDES, CEILING[1], CEILING[0]), below)
    made += quads(ring(SIDES, CEILING[1], CEILING[0]), ring(SIDES, STRIP_FOOT[1], STRIP_FOOT[0]), below)
    closing = quads(ring(ROOM_SIDES, near, STAIR_FLOOR), ring(ROOM_SIDES, near, under), (0, 0, under))
    made += [f for f in closing if OPEN_SIDE[0] < bearings(np.mean(f, axis=0)) < OPEN_SIDE[1]]
    made += quads(ring(ROOM_SIDES, 0.001, STAIR_FLOOR), ring(ROOM_SIDES, near, STAIR_FLOOR), over)
    return np.concatenate([our_tower(WALLS, AXIS_BEARING, SIDES, FARTHER), np.array(made)])


# ================================================================ the cut
def look(context, all_):
    """How many pixels each triangle wins with everything standing, and which show only once the groups in REPLACED are gone."""
    walls = about()
    pixels = seen_from_anywhere(context, all_.corners, walls, LOOKOUT)
    stays = np.flatnonzero(~in_groups(all_, REPLACED))
    bare = np.zeros(len(all_), pixels.dtype)
    bare[stays] = seen_from_anywhere(context, all_.corners[stays], walls, LOOKOUT)
    return pixels, bare


def cut(source, swap):
    """What is left of his room, and which triangles of it somebody sees."""
    all_ = place(source, ORIGIN, swap)
    all_ = all_.only(area(all_.corners) >= ZERO_AREA)
    person, gone = shell(all_, source.names)
    kept = all_.only(~person & ~gone)
    letters = sort_into_groups(kept)
    kept.letter = letters
    kept = end_room(kept)
    paint(kept, source)
    print("LETTERS", {name: int((kept.letter & in_groups(kept, (name,))).sum()) for name in [*GROUPS, ROOM]})
    kept = kept.only(~kept.letter & ~outer_bowl(kept, list(GROUPS).index("sink"), SINK_AXIS, SINK_RIM, SINK_DOWN))
    kept.corners[in_groups(kept, ("lamps", TRACKS)), :, 2] -= LAMPS_DOWN
    context = moderngl.create_standalone_context()
    pixels, bare = look(context, kept)
    count(kept, pixels, bare)
    kept.new, pixels = (pixels == 0) & (bare > 0), np.maximum(pixels, bare)
    for name, m in ALL_ROUND.items():
        mine = np.flatnonzero(in_groups(kept, (name,)) & (kept.member == m))
        pixels[mine] = seen_alone(context, kept.corners[mine])
    behind, kept.back = two_sided(kept.corners, pixels)
    kept.whole = seat_and_back(kept, list(GROUPS).index("chairs"), MASTERS["chairs"])
    return kept, (pixels > 0) & ~behind


def count(all_, pixels, bare):
    """Prints how many triangles of each group are there, show, and show only once the devices that are built anew are gone."""
    for name in (*GROUPS, ROOM, TRACKS):
        mine = in_groups(all_, (name,))
        shows, more = mine & (pixels > 0), mine & (pixels == 0) & (bare > 0)
        print(f"GROUP {name}: {mine.sum()} there, {shows.sum()} seen, {more.sum()} more without devices")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--also-open", type=int, help="only to prove the gate of cab.py on the pictures: it must then fail. Nothing of it is kept")
    parser.add_argument("--leave-out-swap", action="store_true", help="only to prove the winding gate of cab.py: it must then fail")
    wanted = parser.parse_args()
    if wanted.also_open in NEVER:
        raise SystemExit("this picture is never opened: prove the gate with another")
    wanted.out.mkdir(parents=True, exist_ok=True)
    source = Source(wanted.source, SOURCE_SHA256)
    kept, seen = cut(source, not wanted.leave_out_swap)
    write_photos(source, wanted.out / "cab-photos.npz", PHOTOS, None, wanted.also_open)
    print("READ for their colour", source.read)
    names = [*GROUPS, ROOM, TRACKS]
    found = kept.only(seen & ~in_groups(kept, UNREAD))
    for g, name in enumerate(names):
        print(f"WRITTEN {name}: {np.count_nonzero(found.group == g)}, of them only a back {np.count_nonzero(found.back & (found.group == g))}")
    print("SEEN", np.count_nonzero(seen), "of", len(seen), "written", len(found))
    fields = {name: getattr(found, name) for name in (*Triangles.FIELDS, "group", "member", "back", "whole", "new")}
    bounds = np.array([*SHELF, *CEILING, *STRIP_FOOT, STAIR_FLOOR])
    np.savez_compressed(wanted.out / "cab-cut.npz", names=np.array(names), eye=np.array(EYE), bounds=bounds, **fields)


if __name__ == "__main__":
    main()
