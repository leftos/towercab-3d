"""Cuts DN's tower cab for Monterey down to what somebody in the room or outside the glass can see, for cab.py to build from.

The source stays outside the repo. It is read with the reader of common/cab_source.py, never with Blender's importer, and by a Python that
ignores the folder it runs in (-I). The numbers and rules are the brief's, docs/modelling/briefs/kmry-cab.md: D is measured on DN's file, T is
our tower's, W is worked out from the two, C is chosen.

    uv run --no-project --python 3.12 --with numpy==2.5.5 --with moderngl==5.13.0 --with pillow==13.0.0 python -I
        scripts/scenery/kmry/cab_cut.py <source> --out <folder>

It writes cab-cut.npz: one row a triangle, in cab coordinates (metres, Z up from the carpet, origin on the cab's axis), with everything that
moves already in its new place. Beside it lies cab-photos.npz: the pictures that are kept, by their number, cut to their part, painted over and
at their size, the lines of the radar map, and the numbers of all that were opened.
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
    RadarMap,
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
SOURCE_SHA256 = "ceb6084cd41a7ae0b90f9528cdea7255a06dda89c0f66339ee8ae331d388fb6b"
ORIGIN = -4.59, 4.59, 0.63  # the cab's axis (x, z) and the carpet (y) in the file's own coordinates
AXIS_BEARING = 292.6  # compass bearing of +X in cab coordinates

# ================================================================ our tower, and what cab.py lays between it and the room
# Bearings of the middles of its sides, long and short in turn, and how much farther from the axis than the first each stands (T).
SIDES, FARTHER = tuple(22.6 + 45 * k for k in range(8)), (0.0, 0.35) * 4
# Height and half width of the walls' feet and heads, under the glass and over it (T).
WALLS = ((-0.19, 3.30), (1.16, 3.30), (3.31, 3.85), (3.83, 4.00))
# Height and half width of the board's foot, on the stair's floor, and of its head, then of the closing strip's foot and of the ceiling's edge (C).
FITTINGS = ((-0.86, 3.24), (1.14, 3.24), (3.305, 3.835), (3.35, 3.20))
SILL = ((1.14, 3.24), (1.14, 3.17), (1.18, 3.17), (1.18, 3.285))  # from the board along the sill's underside, up its inner side, out to our glass (C)

# ================================================================ what goes (brief, "Goes")
OUTSIDE = ("__AUTO_1", "PBR0216_10_DOWNLOAD600_741", "PBR0216_10_DOWNLOAD600", "_0103_Blue")  # shell, valance, ceiling, shades
GONE_PICTURES = tuple(range(427, 437))  # the installation drawing
OVERHEAD = 1.60  # over this height only the light gun stays: cab.py builds ceiling and lamps (D)
GUN = ((3.24, 4.24), (-2.87, -1.87), (2.30, 3.70))  # the box of the light gun, X, Y and Z (D)
LINING_R, LINING_TOP = 3.40, 0.72  # what lies whole beyond this half width and begins under this height is his lining (D)
ROOM_ENDS = (3.24, 3.59) * 4  # metres from the axis to where the room ends on each side, at the new board (C)
EDGE = 0.004  # metres past it that a whole face may lie and still be cut there (C)
ZERO_AREA = 1e-9  # square metres
SMALL = 1.3  # metres: a larger piece is part of the room
PROPELLER = ((-1.60, -0.90), (1.40, 2.10), (0.00, 0.75))  # the box of the middles of its pieces and of its flag's (D)
# Two flat rings that hang in the air before the open cabinet of the raised corner, by the boxes of their middles (D).
SCRAPS = (((1.38, 1.48), (0.29, 0.39), (0.57, 0.60)), ((1.38, 1.48), (0.29, 0.39), (0.79, 0.82)))
# The round mounts of the two radar monitors, by the box of their faces and the first letters of their paint (D).
MOUNTS = (((-1.08, -0.86), (-3.40, -3.18), (0.75, 0.90)), ((2.72, 2.94), (-2.61, -2.39), (0.75, 0.90)))
MOUNT_PAINT = "__0136_Charcoal_"
LETTER_SIZE, LETTER_THICK = (0.06, 0.03), 0.0006  # letters made of triangles are flat pieces that touch nothing, no larger than this (D)
SEE_THROUGH = "sink"  # the group whose see-through things are built opaque, drain and tops of the taps; every other one goes

# ================================================================ the groups (brief, "Stays"): X, Y, Z of a piece's middle. The first box wins.
GROUPS = {
    "clipboard": (((2.70, 3.05), (0.25, 0.36), (0.75, 1.08)),),
    "chairs": (
        ((-1.00, 0.20), (1.45, 2.35), (-0.05, 1.20)),
        ((-1.15, -0.30), (0.80, 1.62), (-0.05, 1.20)),
        ((2.30, 3.30), (1.45, 2.50), (0.00, 1.40)),
        ((0.80, 1.80), (-1.75, -0.85), (-0.05, 1.20)),
        ((-1.45, -0.45), (-2.20, -1.30), (-0.05, 1.00)),
    ),
    "office monitors": (
        ((1.10, 1.60), (1.20, 1.75), (0.74, 1.70)),
        ((1.60, 2.15), (0.70, 1.25), (1.13, 1.70)),
        ((2.80, 3.25), (-0.30, 0.35), (0.77, 1.40)),
    ),
    "copier": (((-1.00, -0.40), (2.40, 3.00), (0.70, 1.40)),),
    "sink": (((0.55, 1.10), (2.85, 3.40), (0.50, 1.10)),),
    "telephone": (((1.35, 1.65), (0.80, 1.20), (1.03, 1.20)),),
    "flight data keyboard": (((2.35, 2.75), (-2.30, -1.70), (0.75, 0.84)),),
    "radar monitors": (((2.20, 2.95), (-2.95, -2.25), (0.90, 1.35)), ((-1.55, -0.90), (-3.20, -2.80), (0.76, 1.35))),
    "radar keyboards": (((1.80, 2.40), (-2.75, -2.00), (0.74, 0.86)), ((-1.40, -0.85), (-2.80, -2.40), (0.74, 0.86))),
    "voice panels": (
        ((1.24, 1.60), (-3.10, -2.70), (0.70, 1.20)),
        ((-0.72, -0.38), (-3.10, -2.70), (0.70, 1.20)),
        ((-2.85, -2.40), (-2.30, -1.85), (0.70, 1.20)),
        ((2.74, 3.10), (-1.50, -1.12), (0.70, 1.10)),
    ),
    "knob units": (
        ((1.05, 1.24), (-3.00, -2.70), (0.70, 1.10)),
        ((-0.38, -0.20), (-3.00, -2.70), (0.70, 1.10)),
        ((-2.86, -2.62), (-2.00, -1.70), (0.70, 1.05)),
        ((2.70, 3.10), (-1.12, -0.97), (0.70, 1.05)),
    ),
    "radar knob panel": (((-3.00, -2.70), (0.05, 0.47), (0.75, 0.95)),),
    "runway lights panel": (((-3.10, -2.85), (-1.18, -0.85), (0.86, 1.10)),),
    "lights screen": (((-3.20, -2.70), (-0.85, -0.25), (0.75, 1.05)),),
    "recorders": (  # and the speaker and the fire alarm
        ((-3.10, -2.85), (-0.13, 0.05), (0.90, 1.10)),
        ((-3.10, -2.85), (0.10, 0.27), (0.90, 1.10)),
        ((-3.10, -2.85), (0.30, 0.47), (0.90, 1.12)),
    ),
    "information screen": (((-0.15, 0.35), (-3.10, -2.75), (0.75, 1.10)),),
    "keyboards and mice": (((1.75, 2.20), (0.90, 1.40), (1.06, 1.13)), ((-0.20, 0.35), (-2.75, -2.50), (0.74, 0.82))),
    "orange radios": (((-0.85, -0.40), (-3.50, -3.10), (0.90, 1.25)), ((0.70, 1.15), (-3.50, -3.00), (0.90, 1.25))),
    "strip printers": (((2.20, 2.95), (-1.90, -1.45), (0.74, 1.00)), ((1.70, 2.10), (-3.05, -2.40), (0.74, 1.00))),
    "strip holders": (((2.80, 3.10), (-1.95, -1.60), (0.74, 1.20)), ((1.75, 2.05), (-3.30, -2.90), (0.74, 1.20))),
    "flight data screen": (((2.60, 3.15), (-2.40, -1.70), (0.80, 1.30)),),
    "visual range": (((-2.45, -2.00), (-2.75, -2.40), (0.76, 1.02)),),
    "small things": (  # thermostat, light switch, label holder, hand cleaner
        ((-2.60, -2.30), (-2.60, -2.30), (0.95, 1.20)),
        ((1.84, 1.90), (0.30, 0.42), (1.30, 1.50)),
        ((-2.65, -2.40), (-1.90, -1.60), (0.75, 0.83)),
        ((-2.10, -1.85), (1.35, 1.60), (0.30, 0.90)),
    ),
    "pale handset": (((0.50, 0.72), (-3.05, -2.70), (0.70, 1.05)),),
    "black handset": (((2.70, 3.00), (-0.72, -0.40), (0.66, 1.02)),),
    "dials": (  # wind displays, wind dials, altimeters and clocks
        ((0.70, 1.10), (-3.12, -2.70), (0.70, 1.05)),
        ((-3.06, -2.65), (-1.77, -1.35), (0.70, 1.06)),
        ((2.90, 3.10), (-0.63, -0.40), (0.84, 1.04)),
        ((-2.95, -2.78), (-1.10, -0.93), (0.72, 0.90)),
    ),
    "extinguisher": (((-3.20, -2.90), (0.50, 0.75), (0.05, 0.60)),),
    "papers": (
        ((0.45, 1.75), (-2.72, -2.35), (0.755, 0.785)),
        ((-0.85, -0.10), (-2.72, -2.35), (0.755, 0.785)),
        ((2.45, 2.70), (-1.35, -1.00), (0.755, 0.785)),
    ),
    "light gun": (((3.30, 4.10), (-2.80, -1.90), (2.30, 3.70)),),
    "jack panels": (((-3.00, 3.00), (-3.00, 3.00), (0.66, 0.755)),),
}
ROOM = "room"
REPLACED = (  # groups that cab.py builds anew: they go before one looks what can be seen
    *("office monitors", "radar monitors", "flight data keyboard", "radar keyboards", "voice panels", "knob units", "radar knob panel"),
    *("runway lights panel", "recorders", "visual range", "dials", "clipboard", "orange radios", "papers", "jack panels"),
)
# Things of these groups that are joined to the room in the file: a face that is not of wood and lies whole in the box belongs to the group (D).
JOINED = (
    ("dials", 0, ((0.72, 1.07), (-3.12, -2.70), (0.70, 1.05))),
    ("dials", 1, ((-3.06, -2.70), (-1.77, -1.38), (0.76, 1.06))),
    ("dials", 2, ((2.93, 3.09), (-0.63, -0.40), (0.85, 1.04))),
    ("dials", 3, ((-2.95, -2.78), (-1.10, -0.95), (0.74, 0.88))),
    ("recorders", 0, ((-3.06, -2.88), (-0.12, 0.05), (0.92, 1.08))),
    ("recorders", 1, ((-3.06, -2.88), (0.10, 0.27), (0.92, 1.08))),
    ("recorders", 2, ((-3.06, -2.88), (0.30, 0.47), (0.92, 1.08))),
    ("lights screen", 0, ((-3.12, -2.70), (-0.84, -0.24), (0.76, 1.08))),
    ("papers", 1, ((-0.85, -0.10), (-2.72, -2.35), (0.755, 0.785))),
    ("clipboard", 0, ((2.66, 3.05), (0.26, 0.302), (0.79, 1.05))),
    ("small things", 0, ((-2.62, -2.33), (-2.62, -2.33), (0.95, 1.20))),
)
WOOD = "_48_"  # the first letters of its paint
MASTERS = {"chairs": 3}  # which of the equal things is cut; cab.py places it wherever one stands
# Kept as seen from all round and from above: nobody in the room sees the near wall of the sink's bowl, but a hole there shows.
ALL_ROUND = {**MASTERS, "sink": 0}

# ================================================================ what moves (brief, "Moved" and "Devices that hang in the air"): X, Y, Z in metres
MOVES = {  # by the group and the number of its box
    ("flight data screen", 0): (-0.06, 0.06, 0.0),
    ("strip printers", 1): (0.0, 0.11, 0.0),
    ("strip holders", 1): (0.0, 0.14, 0.0),
    ("sink", 0): (0.0, -0.06, 0.0),
    ("chairs", 2): (-0.085, -0.085, 0.0),
    ("light gun", 0): (-1.75, 1.12, 0.20),
    ("information screen", 0): (0.0, 0.0, -0.013),
    ("pale handset", 0): (0.0, 0.0, -0.043),
}
# Corners of the counter that move, by the box they lie in: those of the sink's hole go with the sink, and the splash board at the counter's end is
# pressed down to the counter's top, which so closes over it.
COUNTER = (
    (((0.640, 0.970), (2.900, 3.262), (0.760, 0.768)), (0.0, -0.06, 0.0)),
    (((1.170, 1.195), (2.780, 3.450), (0.899, 0.903)), (0.0, 0.0, -0.137)),
)
SINK_AXIS, SINK_RIM = (0.8055, 3.021), 0.757  # the bowl's middle where it stands now, and the height under which only its inside is kept
SINK_DOWN = 0.3  # of the bowl only what looks down more steeply than this is its outside: the inner wall leans out a little in places (D)

# ================================================================ where somebody looks from (brief, "Cutting")
LOOKOUT = Lookout(
    eye=(0.0, 0.0, 1.76),
    grid=(-2.0, -1.0, 0.0, 1.0, 2.0),
    reach=2.4,
    levels=(1.16, 1.76, 2.46),
    out=40.0,
    over=(-15.0, 12.0, 40.0),
    wide=16.0,
    left_out=(),
)


# ================================================================ the pictures that are kept (brief, "Pictures")
WHOLE = (0.0, 0.0, 1.0, 1.0)
TAG_PAINT, DIAL_PAINT, UNIT_PAINT = "#141517", "#1B1C1E", "#0A1725"
# By their number in the file: the part that is used (left, top, right, bottom, from 0 to 1), whether it is turned over from left to right, its
# size here in pixels, and the boxes that are painted over with what: tags, papers, makers' names and the display of another airport. None stands
# for the middle colour of the box itself, ROUND_ABOUT for what lies above and below it.
PHOTOS = {
    92: (WHOLE, False, (768, 230), (((0.005, 0.010, 0.101, 0.130), TAG_PAINT), ((0.485, 0.812, 0.542, 0.962), TAG_PAINT))),
    133: (WHOLE, True, (176, 200), ()),
    138: (WHOLE, False, (96, 96), ()),
    201: ((0.025, 0.33, 0.585, 0.585), False, (254, 58), ()),
    349: (WHOLE, False, (144, 144), ()),
    375: ((0.11, 0.11, 0.89, 0.84), False, (220, 160), ()),
    409: (WHOLE, False, (90, 114), (((0.14, 0.85, 0.46, 0.945), UNIT_PAINT), ((0.08, 0.055, 0.43, 0.115), UNIT_PAINT))),
    412: (WHOLE, False, (488, 148), (((0.900, 0.08, 0.966, 0.19), None), ((0.080, 0.84, 0.110, 0.95), None), ((0.488, 0.83, 0.520, 0.96), None))),
    445: (WHOLE, True, (480, 383), tuple(((0.922, top, 1.0, top + 0.080), ROUND_ABOUT) for top in (0.160, 0.330, 0.490))),
    455: (WHOLE, True, (300, 208), (((0.085, 0.185, 0.915, 0.495), "#0A0C14"),)),
    487: ((0.02, 0.01, 0.97, 0.96), False, (144, 144), (((0.29, 0.69, 0.75, 0.785), DIAL_PAINT), ((0.38, 0.255, 0.64, 0.325), DIAL_PAINT))),
}
# Monterey's coast. The figures at its rim are painted black. cab.py brings the lines to the size of the screen's picture.
RADAR_MAP = RadarMap(
    number=826,
    over=30,
    widen=(2, 3),
    shrink=1,
    part=(0.16, 0.03, 0.80, 0.99),
    black=((0.0, 0.0, 1.0, 0.03), (0.0, 0.0, 0.02, 1.0), (0.0, 0.98, 1.0, 1.0)),
)


# ================================================================ what goes
def ways():
    """The outward direction of each side of our tower in the plan, one a row."""
    turns = np.radians(AXIS_BEARING - np.array(SIDES))
    return np.column_stack([np.cos(turns), np.sin(turns)])


def beyond(corners, limits):
    """How far each corner lies past the line of each side. limits are the sides' distances from the axis."""
    return corners[..., :2] @ ways().T - np.array(limits)


def whole_beyond(corners, limits):
    """Which triangles lie whole past the line of one side. One whose corners lie past different sides may still cross the room."""
    return (beyond(corners, limits) > 0).all(1).any(1)


def in_box(points, box):
    """Which points lie in an upright box of three ranges."""
    low, high = np.array(box).T
    return ((points > low) & (points < high)).all(-1)


def shell(all_, names):
    """The outer shell with its glass, shades, ceiling and lining, the pictures that go whole, and what hangs overhead but for the light gun."""
    low = all_.corners[..., 2].min(1)
    lining = whole_beyond(all_.corners, LINING_R + np.array(FARTHER)) & (low < LINING_TOP)
    gone = np.isin(names[all_.paint], OUTSIDE) | np.isin(all_.picture, GONE_PICTURES) | lining
    return gone | ((low > OVERHEAD) & ~in_box(all_.corners, GUN).all(1))


def mounts(all_, names):
    """The round mounts of the radar monitors."""
    mine = np.char.startswith(names[all_.paint].astype(str), MOUNT_PAINT)
    return mine & np.any([in_box(all_.corners, box).all(1) for box in MOUNTS], axis=0)


def in_groups(all_, names):
    """Which triangles belong to one of the groups with these names."""
    order = [*GROUPS, ROOM]
    return np.isin(all_.group, [order.index(name) for name in names])


def sort_into_groups(all_, names):
    """Gives each triangle its group and which of the group's boxes it lies in, and hands back which are letters and which hang in the air.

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
    wood = np.char.startswith(names[all_.paint].astype(str), WOOD)
    for name, m, box in JOINED:
        mine = in_groups(all_, (ROOM,)) & ~wood & in_box(all_.corners, box).all(1)
        all_.group[mine], all_.member[mine] = list(GROUPS).index(name), m
    letters = _small_and_flat(all_.corners, piece, np.ones(len(all_), bool), LETTER_SIZE, LETTER_THICK)
    return letters, (small & np.any([in_box(middle, box) for box in (PROPELLER, *SCRAPS)], axis=0))[piece]


# ================================================================ what moves, and where the room ends
def move_things(all_):
    """Brings everything that moves to its new place, and the corners of the counter with it."""
    groups = list(GROUPS)
    of = lambda name, m: (all_.group == groups.index(name)) & (all_.member == m)
    for (name, m), way in MOVES.items():
        all_.corners[of(name, m)] += way
    room = in_groups(all_, (ROOM,))
    for box, way in COUNTER:
        all_.corners[room[:, None] & in_box(all_.corners, box)] += way


def end_room(all_):
    """Drops what lies whole beyond the new board and cuts off there what crosses it."""
    past = beyond(all_.corners, ROOM_ENDS).max(2)
    for name in [name for name in GROUPS if (past[in_groups(all_, (name,))] > 0).any()]:
        print("PAST THE BOARD", name, "by", round(float(past[in_groups(all_, (name,))].max()), 3))
    all_ = all_.only(~whole_beyond(all_.corners, np.array(ROOM_ENDS) + EDGE) & (area(all_.corners) >= ZERO_AREA))
    for way, limit in zip(ways(), ROOM_ENDS, strict=True):
        all_ = cut_plane(all_, np.ones(len(all_), bool), np.array([*way, 0.0]), limit)
    return all_


def about():
    """What stands about the room in the drawing of what is seen: our tower's walls, then board, stair's floor, sill, strip and ceiling."""
    within = lambda *walls: our_tower(walls, AXIS_BEARING, SIDES, FARTHER)[:, ::-1]  # facing inward
    bands = lambda *walls: within(*walls).reshape(len(SIDES), 6, 3, 3)[:, :4].reshape(-1, 3, 3)  # without floor and lid
    return np.concatenate([our_tower(WALLS, AXIS_BEARING, SIDES, FARTHER), within(*FITTINGS), bands(*SILL), bands(*SILL[1:3], *SILL[1:3])])


# ================================================================ the cut
def cut(source, swap):
    all_ = place(source, ORIGIN, swap)
    kept = all_.only((area(all_.corners) >= ZERO_AREA) & ~shell(all_, source.names) & ~mounts(all_, source.names))
    kept = kept.only((kept.alpha == 1) | in_box(kept.corners, GROUPS[SEE_THROUGH][0]).all(1))
    letters, hanging = sort_into_groups(kept, source.names)
    print("LETTERS", int(letters.sum()), "triangles left out, and of what hangs in the air", int(hanging.sum()))
    for name in REPLACED:
        print("REPLACED", name, np.count_nonzero(in_groups(kept, (name,))))
    kept = kept.only(~letters & ~hanging & ~in_groups(kept, REPLACED) & ((kept.alpha == 1) | in_groups(kept, (SEE_THROUGH,))))
    move_things(kept)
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
    write_photos(source, wanted.out / "cab-photos.npz", PHOTOS, RADAR_MAP, wanted.also_open)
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
