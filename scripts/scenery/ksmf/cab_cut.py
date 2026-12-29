"""Cuts DN's tower cab for Sacramento down to what somebody in the room or outside the glass can see, for cab.py to build from.

The source stays outside the repo. It is read with the reader of common/cab_source.py, never with Blender's importer, and by a Python that
ignores the folder it runs in (-I). The numbers and rules are the brief's, docs/modelling/briefs/ksmf-cab.md: D is measured on DN's file, T is
our tower's, W is worked out from the two, C is chosen.

    uv run --no-project --python 3.12 --with numpy==2.5.5 --with moderngl==5.13.0 --with pillow==13.0.0 python -I
        scripts/scenery/ksmf/cab_cut.py <source> --out <folder>

It writes cab-cut.npz: one row a triangle, in cab coordinates (metres, Z up from the carpet, origin on the tower's axis), with the one
chair that moves already in its new place. And cab-photos.npz: the few pictures of the source that stay, with what must not be seen painted
over. It opens those pictures and no other.
"""

import argparse
import sys
from pathlib import Path

import moderngl
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # -I leaves the script's own folder out as well
from common.cab_source import (
    ROUND_ABOUT,
    Lookout,
    Source,
    Triangles,
    _small_and_flat,
    area,
    cut_plane,
    joined,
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
SOURCE_SHA256 = "4dd245650c305a9a6b703d082828b82422fa754f815a9f02dddce98a51ac6b67"
ORIGIN = 0.192, -0.155, 0.0  # the tower's axis (x, z) and the carpet (y) in the file's own coordinates
AXIS_BEARING = 214.0  # compass bearing of +X in cab coordinates

# ================================================================ our tower, and what cab.py lays between it and the room
# Bearings of the middles of its five sides, and how much farther from the axis than the first each stands (T).
SIDES, FARTHER = (28, 100, 172, 244, 316), (0.0,) * 5
# Height and half width of the walls' feet and heads, under the glass and over it (T).
WALLS = ((-1.10, 3.20), (1.09, 3.70), (3.34, 4.33), (4.64, 4.75))
# The same of the board's foot, on the stair's floor, and of its ledge, then of the closing strip's foot and of the ceiling's edge (C).
FITTINGS = ((-0.72, 3.17), (0.24, 3.17), (3.335, 4.315), (3.38, 4.05))
BOARD = ((0.24, 3.17), (0.24, 3.385), (0.24, 3.385), (1.07, 3.385))  # from its ledge outward, then up behind the desks (C)
SILL = ((1.07, 3.385), (1.11, 3.385), (1.11, 3.385), (1.11, 3.685))  # its inner side and its top (C)

# ================================================================ what goes (brief, "Goes")
OUTSIDE = (  # five fans in the sky, the shell in three paints, blinds, ceiling
    *("__AUTO_152", "__AUTO_152_740", "__AUTO_4", "__AUTO_2", "__AUTO_5", "__0103_Blue_2", "PBR0216_10_DOWNLOAD600"),
)
OVERHEAD = 1.60  # over this height nothing of his stays: cab.py builds the ceiling and the fans (D)
FAR, UNDER = 4.10, -0.62  # nothing of the room lies whole beyond this half width or under this height (D)
LINING = 3.373  # half width past which his lining lies (D)
LEDGE, LEDGE_FROM, PALE = 3.25, 0.80, "__Color_000_1"  # and the pale ledge on it, over which height, and its paint (D)
ROOM_END = 3.385  # half width at which the room ends, at the new board (C)
WALL_END, WALL_TOP = 3.17, 0.24  # and under the height at which our wall stands back, there (C)
ZERO_AREA = 1e-9  # square metres
SMALL = 1.3  # metres: a larger piece is part of the room
LETTER_SIZE, LETTER_THICK = (0.06, 0.03), 0.0006  # letters made of triangles are flat pieces that touch nothing, no larger than this (D)
OPAQUE = ("coffee machine", "sink", "telephones")  # built opaque: jar, drain, small windows. Every other see-through thing goes

# ================================================================ the groups (brief, "Stays"): X, Y, Z of a piece's middle. The first box wins.
KEPT = {
    "black handset": (((-1.04, -0.78), (-0.21, -0.04), (0.72, 1.02)),),
    "handsets": (  # the last is the cord of the first
        ((-3.13, -2.96), (0.52, 0.72), (0.80, 1.00)),
        ((-0.97, -0.74), (-2.86, -2.57), (0.78, 0.95)),
        ((-2.96, -2.85), (0.52, 0.72), (0.80, 1.00)),
    ),
    "binders": (((0.90, 1.50), (2.60, 3.25), (0.28, 0.62)),),
    "chairs": (
        ((-2.75, -1.60), (0.095, 1.145), (-0.05, 1.20)),
        ((-2.60, -1.50), (-0.905, 0.095), (-0.05, 1.20)),
        ((-2.40, -1.25), (-2.045, -1.155), (-0.05, 1.20)),
        ((0.12, 1.30), (-2.535, -1.505), (-0.05, 1.20)),
        ((-0.10, 1.00), (1.595, 2.695), (-0.05, 1.20)),
    ),
    "telephones": (((-1.10, -0.70), (0.445, 0.895), (0.90, 1.25)), ((-3.00, -2.65), (-1.905, -1.555), (0.80, 1.05))),
    "clearance screen": (((-2.95, -2.75), (-1.575, -1.155), (0.73, 1.12)),),
    "weather screen": (((-3.00, -2.55), (-0.855, -0.505), (0.73, 1.03)),),
    "copier": (((-0.35, 0.30), (0.495, 1.195), (0.70, 1.25)),),
    "sink": (((2.40, 3.05), (1.295, 1.945), (0.45, 1.00)),),
    "coffee machine": (((2.60, 3.25), (0.945, 1.495), (0.72, 1.30)),),
    "extinguisher": (((3.15, 3.50), (0.245, 0.565), (0.20, 0.65)),),
    "defibrillator": (),  # joined to the counter in the file, as all of JOINED
}
# Groups that are built anew from their sizes. REPLACED says what of them goes.
REBUILT = {
    "trays": (
        ((-3.15, -2.82), (0.14, 0.38), (0.82, 1.01)),
        ((-2.92, -2.58), (-2.34, -2.09), (0.83, 1.02)),
        ((-2.65, -2.15), (-2.68, -2.30), (0.82, 1.00)),
    ),
    "surface monitor": (((-0.62, -0.30), (-0.12, 0.28), (0.72, 1.20)),),
    "large keyboards": (
        ((-2.75, -2.45), (-1.605, -1.005), (0.73, 0.82)),
        ((-0.95, -0.35), (-2.705, -2.255), (0.73, 0.82)),
        ((-2.56, -1.97), (1.65, 2.06), (0.72, 0.80)),
        ((-1.75, -1.10), (2.025, 2.445), (0.73, 0.82)),
    ),
    "office monitors": (
        ((-3.05, -2.55), (-0.655, -0.105), (0.73, 1.25)),
        ((-1.20, -0.85), (-0.055, 0.345), (0.72, 1.25)),
        ((-0.79, -0.60), (-0.40, 0.02), (0.72, 1.25)),
    ),
    "runway lights panel": (((1.45, 1.85), (-3.30, -2.90), (0.85, 1.00)),),
    "radar knob panel": (((2.70, 3.00), (-1.25, -0.90), (0.88, 1.02)),),
    "visual range": (((1.00, 1.30), (-3.45, -3.20), (0.88, 1.00)), ((-3.08, -2.85), (-2.60, -2.30), (0.97, 1.08))),
    "wind displays": (
        ((-3.36, -3.19), (0.52, 0.75), (0.99, 1.08)),
        ((-2.60, -2.36), (-2.82, -2.62), (0.97, 1.06)),
        ((0.14, 0.38), (-3.40, -3.21), (0.98, 1.06)),
    ),
    "clocks": (
        ((-3.32, -3.22), (0.06, 0.32), (1.00, 1.07)),
        ((0.99, 1.24), (-3.58, -3.45), (1.00, 1.05)),
        ((-2.90, -2.65), (-2.75, -2.60), (1.00, 1.06)),
    ),
    "broadcast": (((-3.06, -2.92), (-2.20, -1.95), (0.98, 1.06)), ((-2.93, -2.78), (-2.12, -1.97), (0.92, 1.00))),  # two units, switch, recorder
    "landing system": (((1.94, 2.42), (-2.57, -2.12), (0.86, 1.06)),),
    "alarm": (((3.04, 3.24), (-0.47, -0.31), (0.85, 0.96)),),
    "jack strips": (
        ((-2.90, -2.80), (0.45, 0.66), (0.74, 0.80)),
        ((-2.95, -2.84), (0.98, 1.20), (0.74, 0.80)),
        ((-2.17, -1.74), (-2.47, -2.34), (0.74, 0.81)),
        ((-0.82, -0.59), (-2.88, -2.77), (0.86, 0.91)),
        ((0.65, 0.88), (-3.03, -2.94), (0.74, 0.81)),
        ((1.10, 1.33), (-3.12, -3.05), (0.74, 0.82)),
        ((-1.38, -1.23), (0.18, 0.34), (0.757, 0.80)),
    ),
    "pink labels": (
        ((-2.88, -2.82), (0.79, 0.95), (0.74, 0.81)),
        ((-2.63, -2.55), (-1.82, -1.65), (0.75, 0.82)),
        ((0.38, 0.54), (-2.96, -2.89), (0.75, 0.82)),
    ),
    "radar monitors": (
        ((-3.50, -2.86), (1.345, 1.995), (0.78, 1.25)),
        ((-1.95, -1.20), (-3.055, -2.455), (0.80, 1.25)),
        ((-0.35, 0.20), (-3.305, -2.505), (0.80, 1.25)),
    ),
    "radar keyboards": (
        ((-3.10, -2.60), (1.345, 1.945), (0.725, 0.83)),
        ((-1.80, -1.25), (-2.605, -2.155), (0.725, 0.83)),
        ((0.15, 0.70), (-2.955, -2.555), (0.725, 0.83)),
    ),
    "information screens": (((-2.80, -2.15), (1.845, 2.245), (0.73, 1.10)), ((-1.30, -0.80), (-2.755, -2.355), (0.80, 1.10))),
    "camera monitors": (
        ((-2.40, -1.90), (2.095, 2.395), (0.73, 1.10)),
        ((-1.85, -1.20), (2.395, 2.895), (0.73, 1.20)),
        ((-1.25, -0.80), (2.645, 2.945), (0.73, 1.10)),
    ),
    "keyboards and mice": (((-1.40, -0.85), (-0.505, 0.095), (0.725, 0.79)),),
    "voice panels": (
        ((-2.25, -1.85), (-2.775, -2.405), (0.76, 1.05)),
        ((-1.15, -0.77), (-3.155, -2.805), (0.80, 1.12)),
        ((0.43, 0.85), (-3.335, -2.955), (0.75, 1.05)),
        ((-1.38, -0.90), (0.095, 0.575), (0.75, 1.05)),
        ((-3.12, -2.75), (-0.255, 0.125), (0.75, 1.05)),
        ((-3.22, -2.86), (0.865, 1.275), (0.75, 1.05)),
    ),
    "speakers and knobs": (
        ((-2.35, -1.85), (-2.975, -2.655), (0.85, 1.12)),
        ((-0.80, -0.55), (-3.235, -2.855), (0.85, 1.12)),
        ((0.35, 0.86), (-3.535, -3.215), (0.85, 1.12)),
        ((-1.15, -0.82), (0.325, 0.645), (0.85, 1.12)),
        ((-3.32, -3.00), (-0.275, 0.065), (0.85, 1.12)),
        ((-3.42, -3.17), (0.765, 1.225), (0.85, 1.12)),
    ),
    "strip printer": (((-3.00, -2.40), (-1.135, -0.735), (0.73, 1.12)), ((-3.06, -2.96), (-1.01, -0.91), (0.86, 1.00))),  # and the holder behind it
    "orange radios": (((-3.40, -2.95), (-1.305, -0.905), (0.73, 1.10)), ((2.90, 3.45), (-1.455, -0.855), (0.90, 1.35))),
    "toaster oven": (((1.40, 2.05), (2.145, 2.895), (0.725, 1.02)),),
    "cooktop": (((1.70, 2.50), (1.745, 2.595), (0.725, 0.80)),),
    "clipboard": (((-1.75, -1.20), (-0.055, 0.445), (0.725, 0.80)),),
    "plates": (((1.36, 1.48), (-3.12, -2.96), (0.74, 0.84)),),  # with fire panel, boxes and dark board
    "lights screen": (),
    "papers": (),
    "fans": (((-1.95, -0.70), (1.195, 2.495), (2.60, 3.35)), ((1.05, 2.45), (-3.455, -1.955), (2.60, 3.35))),
}
GROUPS = KEPT | REBUILT
COVERS = (  # panels of the author's let into slopes, fronts and desk, for which cab.py lays one as large over the same hole
    *("runway lights panel", "radar knob panel", "visual range", "wind displays", "clocks", "broadcast", "landing system"),
    *("jack strips", "pink labels", "plates", "trays", "papers"),
)
REPLACED = (  # groups that cab.py builds anew, and single things of others by the number of their box: they go before one looks what can be seen
    *("surface monitor", "information screens", "weather screen", "radar monitors", "office monitors", "camera monitors", "lights screen"),
    *("radar keyboards", "large keyboards", "voice panels", "speakers and knobs", "orange radios", "alarm", "fans"),
    *COVERS,
    *("clipboard", "cooktop", "toaster oven"),
    *(("strip printer", 0), ("telephones", 0), ("handsets", 1), ("handsets", 2)),  # cab.py places the other telephone and handset twice
)
ROOM = "room"
POSTER = ((-0.45, 0.05), (2.895, 3.145), (0.72, 1.00))  # the box of its middle; it goes with its board (D)
# Things that are one piece with the room in the file: a face that is not of wood and lies whole in a box belongs to that group (D).
JOINED = (
    ("defibrillator", ((0.82, 1.07), (3.57, 3.86), (0.728, 0.96))),
    ("broadcast", ((-3.01, -2.88), (0.71, 0.94), (0.82, 0.89))),
    ("broadcast", ((-3.07, -2.95), (-1.94, -1.82), (0.98, 1.05))),
    ("lights screen", ((2.09, 2.79), (-2.19, -1.42), (0.82, 1.07))),
    ("plates", ((-3.16, -2.98), (0.715, 0.835), (0.88, 1.02))),
    ("plates", ((3.17, 3.65), (-0.44, 0.02), (0.86, 1.07))),
    ("plates", ((3.26, 3.44), (-0.60, -0.41), (0.94, 1.10))),
    ("plates", ((1.63, 2.12), (-2.94, -2.37), (0.83, 0.98))),
    ("plates", ((1.79, 2.09), (-3.23, -2.80), (0.98, 1.05))),
    ("plates", ((1.97, 2.25), (-2.85, -2.51), (0.96, 1.06))),
    ("plates", ((2.54, 3.06), (-1.47, -0.86), (0.84, 1.06))),
    ("plates", ((3.24, 3.87), (0.41, 0.97), (0.83, 1.07))),
    ("plates", ((0.24, 0.39), (-2.92, -2.87), (0.735, 0.82))),
    ("papers", ((-2.51, -1.88), (-2.45, -2.01), (0.727, 0.736))),
    ("papers", ((0.03, 0.25), (-2.75, -2.55), (0.727, 0.736))),
    ("papers", ((0.60, 1.35), (-3.10, -2.70), (0.727, 0.736))),
)
WOOD, LIP = 101, "Color_C01"  # the picture of the wood, and the lip that closes the desks' back edge: they are the room's
MASTERS = {"chairs": 3, "telephones": 1, "handsets": 0}  # which of the equal things is cut; cab.py places it wherever one stands
# Kept as seen from all round and from above: nobody in the room sees the near wall of the sink's bowl, but a hole there shows.
ALL_ROUND = {**MASTERS, "sink": 0}

# ================================================================ what moves (brief, "Chairs"): X, Y, Z in metres
MOVES = {  # by the group and the number of its box
    ("chairs", 2): (0.0, 0.0, 0.18),
}
SINK_AXIS, SINK_RIM = (2.7025, 1.599), 0.724  # the bowl's middle, over its drain, and the height under which only its inside is kept (D)
SINK_DOWN = 0.3  # of the bowl only what looks down more steeply than this is its outside: the inner wall leans out a little in places (D)

# ================================================================ where somebody looks from (brief, "Cutting")
LOOKOUT = Lookout(
    eye=(0.0, 0.0, 1.76),
    grid=(-2.2, -1.1, 0.0, 1.1, 2.2),
    reach=2.6,
    levels=(1.16, 1.76, 2.46),
    out=40.0,
    over=(-15.0, 12.0, 40.0),
    wide=16.0,
    left_out=(),
)

# ================================================================ the pictures that are kept (brief, "Pictures")
WHOLE, TAG_PAINT, UNIT_PAINT, RECORDER_PAINT = (0.0, 0.0, 1.0, 1.0), "#141517", "#2B2C2D", "#0E1016"
# By their number in the file: the part that is used (left, top, right, bottom, from 0 to 1), whether it is turned over from left to right, its
# size here in pixels, and the boxes that are painted over with what: tags, a stock number, makers' names and the display of another airport. None
# stands for the middle colour of the box itself, ROUND_ABOUT for what lies above and below it.
PHOTOS = {
    94: (WHOLE, False, (768, 199), (((0.005, 0.010, 0.101, 0.130), TAG_PAINT), ((0.485, 0.812, 0.542, 0.962), TAG_PAINT))),
    134: (WHOLE, True, (118, 174), ()),
    137: (WHOLE, True, (288, 148), (((0.36, 0.0, 0.64, 0.165), UNIT_PAINT),)),
    298: ((0.11, 0.11, 0.89, 0.84), False, (220, 160), ()),
    329: (WHOLE, False, (152, 200), (((0.08, 0.045, 0.42, 0.125), RECORDER_PAINT), ((0.14, 0.845, 0.46, 0.945), RECORDER_PAINT))),
    331: (WHOLE, False, (488, 148), (((0.90, 0.08, 0.97, 0.19), None), ((0.08, 0.84, 0.11, 0.95), None), ((0.488, 0.83, 0.52, 0.96), None))),
    360: (WHOLE, True, (480, 380), tuple(((0.925, top, 1.0, foot), ROUND_ABOUT) for top, foot in ((0.165, 0.255), (0.345, 0.435), (0.490, 0.585)))),
    418: (WHOLE, True, (216, 148), (((0.085, 0.185, 0.915, 0.495), "#0A0C14"),)),
}


# ================================================================ what goes
def ways():
    """The outward direction of each side of our tower in the plan, one a row."""
    turns = np.radians(AXIS_BEARING - np.array(SIDES))
    return np.column_stack([np.cos(turns), np.sin(turns)])


def beyond(corners, limit):
    """How far each corner lies past the line of each side, at the same distance from the axis on all."""
    return corners[..., :2] @ ways().T - np.array(FARTHER) - limit


def whole_beyond(corners, limit):
    """Which triangles lie whole past the line of one side. One whose corners lie past different sides may still cross the room."""
    return (beyond(corners, limit) > 0).all(1).any(1)


def in_box(points, box):
    """Which points lie in an upright box of three ranges."""
    low, high = np.array(box).T
    return ((points > low) & (points < high)).all(-1)


def shell(all_, names):
    """The outer shell with its glass, blinds and ceiling, the fans in the sky, and what lies whole beside or under the room."""
    far = np.isin(names[all_.paint], OUTSIDE) | whole_beyond(all_.corners, FAR)
    return far | (all_.corners[..., 2].max(1) < UNDER)


def in_groups(all_, names):
    """Which triangles belong to one of the groups with these names."""
    order = [*GROUPS, ROOM]
    return np.isin(all_.group, [order.index(name) for name in names])


def sort_into_groups(all_, names):
    """Gives each triangle its group and which of the group's boxes it lies in, and hands back which are letters and which the poster's.

    A piece goes by its middle, the first box that holds it wins, and what no box takes is the room. Then the things that are joined to the room
    are taken from it, face by face.
    """
    piece, low, high = pieces(all_.corners)
    middle, small = (low + high) / 2, (high - low).max(1) < SMALL
    group, member = np.full(len(low), len(GROUPS)), np.zeros(len(low), int)
    boxes = [(g, m, box) for g, rows in enumerate(GROUPS.values()) for m, box in enumerate(rows)]
    for g, m, box in reversed(boxes):
        mine = small & in_box(middle, box)
        group[mine], member[mine] = g, m
    all_.group, all_.member = group[piece], member[piece]
    of_room = (all_.picture == WOOD) | (names[all_.paint] == LIP)
    for m, (name, box) in enumerate(JOINED):
        mine = in_groups(all_, (ROOM,)) & ~of_room & in_box(all_.corners, box).all(1)
        all_.group[mine], all_.member[mine] = list(GROUPS).index(name), len(GROUPS[name]) + m
    letters = _small_and_flat(all_.corners, piece, np.ones(len(all_), bool), LETTER_SIZE, LETTER_THICK)
    return letters, (small & in_box(middle, POSTER))[piece]


def replaced(all_):
    """Which triangles belong to what cab.py builds anew."""
    found = np.zeros(len(all_), bool)
    for name in REPLACED:
        group, member = (name, None) if isinstance(name, str) else name
        mine = in_groups(all_, (group,)) & (True if member is None else all_.member == member)
        print("REPLACED", group, "" if member is None else member, np.count_nonzero(mine))
        found |= mine
    return found


def lining(all_, names):
    """The author's lining behind the desks and the pale ledge on it, for which the new board stands."""
    ledge = (names[all_.paint] == PALE) & (all_.corners[..., 2].min(1) > LEDGE_FROM) & whole_beyond(all_.corners, LEDGE)
    return in_groups(all_, (ROOM,)) & (ledge | whole_beyond(all_.corners, LINING))


# ================================================================ what moves, and where the room ends
def move_things(all_):
    """Brings everything that moves to its new place."""
    groups = list(GROUPS)
    for (name, m), way in MOVES.items():
        all_.corners[(all_.group == groups.index(name)) & (all_.member == m)] += way


def end_room(all_):
    """Cuts off what crosses the new board, and under its ledge what stands in our tower's wall there."""
    past = beyond(all_.corners, ROOM_END).max(2)
    for name in [name for name in GROUPS if (past[in_groups(all_, (name,))] > 0).any()]:
        print("PAST THE BOARD", name, "by", round(float(past[in_groups(all_, (name,))].max()), 3))
    outward = [np.array([*way, 0.0]) for way in ways()]
    for way in outward:
        all_ = cut_plane(all_, np.ones(len(all_), bool), way, ROOM_END)
    deep = (all_.corners[..., 2].min(1) < WALL_TOP) & (beyond(all_.corners, WALL_END).max(2) > 0).any(1)
    rest, all_, up = all_.only(~deep), all_.only(deep), np.array([0.0, 0.0, 1.0])
    over, under = (cut_plane(all_, np.ones(len(all_), bool), way, limit) for way, limit in ((-up, -WALL_TOP), (up, WALL_TOP)))
    for way in outward:
        under = cut_plane(under, np.ones(len(under), bool), way, WALL_END)
    all_ = joined([rest, over, under])
    return all_.only(area(all_.corners) >= ZERO_AREA)


def about(covers):
    """What stands about the room in the drawing of what is seen: our tower's walls, then stair's floor, board, sill, strip and ceiling.

    covers are the corners of what stands there for the new panels, so that the inside of the consoles is not taken for seen.
    """
    within = lambda *walls: our_tower(walls, AXIS_BEARING, SIDES, FARTHER)[:, ::-1]  # facing inward
    bands = lambda *walls: within(*walls).reshape(len(SIDES), 6, 3, 3)[:, :4].reshape(-1, 3, 3)  # without floor and lid
    return np.concatenate([our_tower(WALLS, AXIS_BEARING, SIDES, FARTHER), within(*FITTINGS), bands(*BOARD), bands(*SILL), covers])


# ================================================================ the cut
def cut(source, swap):
    all_ = place(source, ORIGIN, swap)
    kept = all_.only((area(all_.corners) >= ZERO_AREA) & ~shell(all_, source.names))
    letters, poster = sort_into_groups(kept, source.names)
    print("LETTERS", int(letters.sum()), "triangles left out, and of the poster", int(poster.sum()))
    covers = kept.corners[in_groups(kept, COVERS)]
    gone = letters | poster | replaced(kept) | (kept.corners[..., 2].min(1) > OVERHEAD) | lining(kept, source.names)
    kept = kept.only(~gone & ((kept.alpha == 1) | in_groups(kept, OPAQUE)))
    move_things(kept)
    kept = end_room(kept)
    kept = kept.only(~outer_bowl(kept, list(GROUPS).index("sink"), SINK_AXIS, SINK_RIM, SINK_DOWN))
    context = moderngl.create_standalone_context()
    pixels = seen_from_anywhere(context, kept.corners, about(covers), LOOKOUT)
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
    names = [*GROUPS, ROOM]
    for g, name in enumerate(names):
        print(f"GROUP {name}: {np.count_nonzero(kept.group == g)} kept, {np.count_nonzero(seen & (kept.group == g))} seen")
    print("SEEN", np.count_nonzero(seen), "of", len(seen))
    found = kept.only(seen)
    fields = {name: getattr(found, name) for name in (*Triangles.FIELDS, "group", "member", "back", "whole")}
    np.savez_compressed(wanted.out / "cab-cut.npz", names=np.array(names), **fields)


if __name__ == "__main__":
    main()