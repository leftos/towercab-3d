"""Cuts DN's tower cab down to what somebody in the room or outside the glass can see, for cab.py to build from.

The source stays outside the repo. It is read with the reader of common/cab_source.py, never with Blender's importer, and by a Python that
ignores the folder it runs in (-I). The numbers and rules are the brief's, docs/modelling/briefs/koak-cab.md.

    uv run --no-project --python 3.12 --with numpy==2.5.5 --with moderngl==5.13.0 --with pillow==13.0.0 python -I
        scripts/scenery/koak/cab_cut.py <source> --out <folder>

It writes cab-cut.npz: one row a triangle, in cab coordinates (metres, Z up from the carpet, origin on the tower's axis).
And cab-photos.npz: the few of its pictures that are kept, cropped, painted over and at the size they have in the finished
sheets, with the numbers of all the pictures it opened.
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
    bearing,
    cut_plane,
    off_axis,
    our_tower,
    pieces,
    place,
    seen_alone,
    seen_from_anywhere,
    step_down,
    two_sided,
    within,
    write_photos,
)

# ================================================================ the source (brief, D)
SOURCE_SHA256 = "e216c25080cb32593280e80a5ce331992ebe455b8292e29f0278705c2671dd83"
ORIGIN = 4.33, 2.345, 13.74  # the tower's axis (x, z) and the carpet (y) in the file's own coordinates
AXIS_BEARING = 19.2  # compass bearing of +X in cab coordinates

# ================================================================ what goes (brief, "Goes")
FRAMES, PANES, WHITE_PANE = "__AUTO_1", "_0104_MediumBlue", "__AUTO_"
BLIND, BLIND_R = "__0128_White_1", 4.3
HEADER, HEADER_Z, HEADER_R = "hub_spotlite", (2.90, 3.57), 4.7
CEILING = "PBR0216_10_DOWNLOAD600"  # rebuilt by cab.py
SHELL_R, SHELL_TOP, ROOF_Z, OUTSIDE_R = 4.30, 3.16, 3.57, 5.2
STRIP_Z, STRIP_R, STRIP_BEARING = (0.93, 0.99), (4.18, 4.26), (40, 86)  # lies on the lining on bearing 63
LINING_R, LINING_TOP = 3.9, 0.81
# Half width the room is cut to, under the new sill (chosen), how many sides the cab has, and the bearing of the middle of one.
ROOM_A, SIDES, SIDE_BEARING = 4.25, 12, 4.0
# The stair's parapet beside the kitchen runs on to the lining and would stand in the view on bearing 274. From here on
# it is cut off level like the lining: the way it runs, where the cut begins, and how far its sides lie to the left (D).
PARAPET_WAY, PARAPET_FROM, PARAPET_SIDES = np.array([0.2683, 0.9633, 0.0]), 3.29, (2.00, 2.19)
KITCHEN_SIDE = 2.157  # so far to the left of the same way the kitchen begins
KITCHEN = (198, 272.9)  # bearings where the lining keeps its height
TRACK_Z, TRACK_LONG = 3.40, 0.9  # the rails the lamps hang from, over this height and longer than this, belong to the ceiling
WHITE_PRINT, GREY_PRINT = "__0128_White_1", "hub_spotlite"
# The maker's name on the microwave: the letters are let into its black panel, in this box, and the badge is this picture on a plate of its own (D).
# A plate covers the holes they leave: the panel's normal and distance from the origin (D), then left, right, foot and head, 1 mm before it (chosen).
NAME_PLATE = np.array([0.96593, -0.25882, 0.0]), -3.3567 + 0.001, (1.5085, 1.5410), (1.2038, 1.2140)
NAMED, NAME_BOX, BADGE = "microwave", ((-2.856, 2.322, 1.203), (-2.838, 2.360, 1.216)), 389
LETTER_GROUPS, LETTER_SIZE, LETTER_THICK = ("wall desks", "binders"), (0.06, 0.02), 0.0005
SINK_AXIS, SINK_RIM = (-1.876, 2.906), 0.935  # the bowl's middle, and the height under which only its inside is kept
SINK_DOWN = 0.3  # of the bowl only what looks down more steeply than this is its outside: the inner wall leans out a little in places (D)
# See-through things that are built opaque; every other one goes. In the sink these are the drain and the tops of the taps.
OPAQUE = {"lamps": None, "phones": None, "sink": None, "coffee machine": "Glass_Pure"}
ZERO_AREA = 1e-9  # square metres
SMALL = 1.3  # metres: a larger piece is part of the room

# ================================================================ the groups (brief, "Stays"): X, Y, Z of a piece's middle
CHAIRS = (
    ((2.2, 3.0), (0.3, 1.05), (-0.04, 1.16)),
    ((2.2, 3.0), (-1.3, -0.5), (-0.04, 1.16)),
    ((1.6, 2.5), (-2.4, -1.55), (-0.04, 1.16)),
    ((0.35, 1.15), (-3.13, -2.4), (-0.04, 1.16)),
    ((-1.15, -0.35), (-2.8, -2.05), (-0.04, 1.16)),
    ((-3.05, -2.3), (-1.1, -0.35), (-0.04, 1.16)),
    ((0.27, 1.07), (1.47, 2.27), (-0.04, 1.16)),
)
PHONES = (((-3.75, -3.5), (0.2, 0.46), (0.92, 1.21)), ((0.36, 0.61), (0.4, 0.6), (0.80, 1.06)))
GROUPS = {
    "lamps": (((-5, 5), (-5, 5), (3.16, 3.66)),),
    "chairs": CHAIRS,
    "office monitors": (
        ((-0.45, -0.1), (0.5, 0.87), (0.66, 1.16)),
        ((0.2, 0.65), (0.68, 0.9), (0.76, 1.31)),
        ((-0.4, 0.02), (-3.92, -3.67), (0.46, 1.16)),
    ),
    "flight data keyboard": (((0.3, 0.95), (-3.4, -3.17), (0.64, 0.72)),),
    "sink": (((-2.15, -1.6), (2.65, 3.2), (0.71, 1.16)),),
    "coffee machine": (((-4.0, -3.4), (0.8, 1.2), (0.92, 1.46)),),
    "microwave": (((-3.3, -2.8), (1.8, 2.5), (0.92, 1.31)),),
    "phones": PHONES,
    "radar keyboards": (
        ((3.17, 3.52), (1.05, 1.5), (0.72, 0.81)),
        ((3.12, 3.46), (-1.52, -1.0), (0.72, 0.81)),
        ((-3.6, -3.2), (-1.02, -0.5), (0.72, 0.81)),
        ((-0.4, 0.1), (1.05, 1.45), (0.79, 0.88)),
    ),
    "keyboards and mice": (
        ((-0.8, -0.35), (0.33, 0.82), (0.65, 0.72)),
        ((0.25, 0.78), (0.85, 1.2), (0.79, 0.86)),
        ((-2.66, -2.1), (-2.95, -2.5), (0.36, 0.43)),
    ),
    "centre panels": (((0.3, 1.1), (-0.25, 0.3), (0.81, 0.93)), ((-0.18, 0.05), (0.2, 0.4), (0.82, 0.91))),
    "bins": (
        ((3.05, 3.4), (-0.35, 0.06), (-0.04, 0.38)),
        ((1.2, 1.6), (-3.12, -2.8), (-0.04, 0.38)),
        ((-0.65, -0.25), (-3.36, -3.08), (-0.04, 0.38)),
        ((-3.4, -3.1), (-0.33, 0.07), (-0.04, 0.38)),
        ((-2.9, -1.9), (-2.6, -1.9), (-0.04, 0.38)),
    ),
    "extinguisher": (((-0.83, -0.68), (0.75, 0.9), (0.26, 0.62)),),
    "binders": (((0.4, 1.2), (-0.32, 0.2), (0.01, 0.32)),),
    "louvres": (
        ((2.2, 3.6), (-1.6, 2.65), (0.04, 0.305)),
        ((-1.6, 2.8), (-3.6, -1.8), (0.04, 0.305)),
        ((-3.6, -1.9), (-2.9, -0.2), (0.04, 0.305)),
        ((-3.5, 3.5), (-3.5, 2.7), (0.29, 0.34)),
    ),
    "wall desks": (
        ((3.1, 4.2), (-0.45, 2.1), (0.32, 1.36)),
        ((2.5, 4.2), (-2.4, -0.45), (0.32, 1.36)),
        ((1.45, 3.2), (-4.0, -2.2), (0.32, 1.36)),
        ((-0.7, 1.45), (-4.2, -3.0), (0.32, 1.36)),
        ((-1.95, -0.7), (-4.2, -2.8), (0.32, 1.36)),
        ((-3.4, -1.8), (-3.4, -1.7), (0.32, 1.36)),
        ((-4.3, -3.05), (-1.75, 0.2), (0.32, 1.36)),
    ),
    "centre screens": (((-0.9, 1.1), (0.25, 1.45), (0.66, 1.31)),),
    "air grille": (((0.8, 1.5), (3.8, 4.1), (0.16, 0.86)),),
}
ROOM, TRACKS = "room", "tracks"
MASTERS = {"chairs": 1}  # which of the equal things is cut; cab.py places it wherever one stands

# Metres. The master chair's seat and back, pieces of one paint this long and over this height, are not cut (chosen).
WHOLE_LONG, WHOLE_FROM = 0.4, 0.55

# ================================================================ where somebody looks from (brief, "Cutting")
LOOKOUT = Lookout(
    eye=1.76, grid=(-3.0, -1.5, 0.0, 1.5, 3.0), reach=3.4, levels=(1.16, 1.76, 2.46), out=40.0, over=(-15.0, 12.0, 40.0), wide=16.0
)
# Height and half width of our opaque walls' feet and heads, under the glass and over it (T).
WALLS = ((-2.0, 4.39), (0.79, 4.39), (3.32, 5.30), (3.70, 5.30))
# ================================================================ the pictures that are kept (brief, "Pictures")
# By their number in the file: the part that is used (left, top, right, bottom, from 0 to 1), whether it is turned over from left to
# right, its size here in pixels, and the boxes that are painted over with what: tags, papers and makers' marks. None stands for the
# middle colour of the box itself, ROUND_ABOUT for what lies above and below it.
WHOLE = (0.0, 0.0, 1.0, 1.0)
TAG_PAINT = "#141517"
PHOTOS = {
    90: (WHOLE, False, (768, 192), (((0.005, 0.010, 0.101, 0.130), TAG_PAINT), ((0.485, 0.812, 0.542, 0.962), TAG_PAINT))),
    279: ((0.11, 0.11, 0.89, 0.84), False, (220, 160), ()),
    385: (WHOLE, False, (488, 148), (((0.900, 0.08, 0.966, 0.19), None), ((0.080, 0.84, 0.110, 0.95), None), ((0.488, 0.83, 0.520, 0.96), None))),
    406: (WHOLE, True, (512, 393), tuple(((0.925, top, 1.0, top + 0.060), ROUND_ABOUT) for top in (0.163, 0.355, 0.499))),
    417: (WHOLE, False, (232, 217), ()),
    600: (WHOLE, False, (768, 384), ()),
}
RADAR_MAP = 794, 40, (6, 3)  # its number, counts over which its brightest channel is a line, and how wide and high a dot becomes

# ================================================================ what goes
def shell(all_, names):
    """The window band, the outer shell, the ceiling and everything outside our glass."""
    name, r, z = names[all_.paint], off_axis(all_.corners), all_.corners[..., 2]
    low_r, high_r, low_z, high_z = r.min(1), r.max(1), z.min(1), z.max(1)
    gone = np.isin(name, [FRAMES, PANES, WHITE_PANE, CEILING])
    gone |= (name == BLIND) & (low_r > BLIND_R)
    gone |= (name == HEADER) & (low_z > HEADER_Z[0]) & (high_z < HEADER_Z[1]) & (low_r > HEADER_R)
    gone |= (low_r > SHELL_R) & (high_z < SHELL_TOP)
    gone |= (low_z > ROOF_Z) | (high_r > OUTSIDE_R)
    middle = all_.corners.mean(1)
    gone |= within(low_z, STRIP_Z) & within(high_z, STRIP_Z) & within(low_r, STRIP_R) & within(bearing(middle, AXIS_BEARING), STRIP_BEARING)
    return gone


def grouped(piece, low, high):
    """For each triangle its group, by the middle of its piece, and which of the group's boxes it lies in. What no box takes is the room."""
    middle, small = (low + high) / 2, (high - low).max(1) < SMALL
    group, member = np.full(len(low), len(GROUPS)), np.zeros(len(low), int)
    for g, boxes in enumerate(GROUPS.values()):
        for m, box in enumerate(boxes):
            free = small & (group == len(GROUPS)) & np.all([within(middle[:, a], box[a]) for a in range(3)], axis=0)
            group[free], member[free] = g, m
    return group[piece], member[piece]


def lettering(all_, piece, names):
    """Letters made of triangles: small flat pieces in the two paints of the print.

    The white print of the radar monitors is joined to their housings, so white pieces are told apart by their paint
    alone. The grey is that of the housings too: there only a piece that touches nothing else is a letter.
    """
    where = np.isin(all_.group, [list(GROUPS).index(g) for g in LETTER_GROUPS])
    white = np.flatnonzero(where & (names[all_.paint] == WHITE_PRINT))
    gone = np.zeros(len(all_), bool)
    gone[white] = _small_and_flat(all_.corners[white], pieces(all_.corners[white])[0], np.ones(len(white), bool), LETTER_SIZE, LETTER_THICK)
    return gone | _small_and_flat(all_.corners, piece, where & (names[all_.paint] == GREY_PRINT), LETTER_SIZE, LETTER_THICK)


def take_name_off(all_):
    """Without the maker's name of the microwave: its badge goes, and two of the letters' faces become a plate over the holes of the others."""
    mine = all_.group == list(GROUPS).index(NAMED)
    low, high = np.array(NAME_BOX)
    letters = np.flatnonzero(mine & ((all_.corners > low) & (all_.corners < high)).all((1, 2)))
    normal, distance, across, up = NAME_PLATE
    along = np.array([-normal[1], normal[0], 0.0])
    a, b, c, d = (normal * distance + along * s + [0, 0, z] for s, z in zip((*across, *across[::-1]), np.repeat(up, 2), strict=True))
    plate, panel = letters[:2], np.flatnonzero(mine)[all_.colour[mine].sum(1).argmin()]
    all_.corners[plate] = (a, b, c), (a, c, d)
    for field in ("paint", "picture", "colour", "alpha"):
        getattr(all_, field)[plate] = getattr(all_, field)[panel]
    gone = mine & (all_.picture == BADGE)
    gone[letters[2:]] = True
    print("NAME", int(gone.sum()), "faces left out")
    return all_.only(~gone)


def outer_bowl(all_):
    """The sink's outer shell in its cupboard, which lies so close behind the inner one that the cut would weave the two together."""
    corners = all_.corners
    face = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    out = (face[:, :2] * (corners.mean(1)[:, :2] - SINK_AXIS)).sum(1) > 0
    down = face[:, 2] < -SINK_DOWN * np.linalg.norm(face, axis=1)
    return (all_.group == list(GROUPS).index("sink")) & (corners[..., 2].max(1) < SINK_RIM) & (out | down)


def clear_glass(all_, names):
    """See-through faces, but for those that are built opaque."""
    gone = all_.alpha < 1
    for group, only in OPAQUE.items():
        gone &= (all_.group != list(GROUPS).index(group)) | (only is not None and names[all_.paint] != only)
    return gone


def trim_room(all_):
    """Cuts the lining off level under our sill, and everything of the room where it would come near our glass."""
    left = np.cross([0.0, 0.0, 1.0], PARAPET_WAY)
    lining = lambda a: (a.group == len(GROUPS)) & (off_axis(a.corners).min(1) > LINING_R)
    all_ = cut_plane(all_, lining(all_) & ~within(bearing(all_.corners.mean(1), AXIS_BEARING), KITCHEN), np.array([0.0, 0.0, 1.0]), LINING_TOP)
    all_ = step_down(all_, lining(all_) & (all_.corners[..., 2].max(1) > LINING_TOP), -left, -KITCHEN_SIDE, LINING_TOP)
    all_ = step_down(all_, (all_.group == len(GROUPS)) & within(all_.corners @ left, PARAPET_SIDES).all(1), PARAPET_WAY, PARAPET_FROM, LINING_TOP)
    for turn in np.radians(AXIS_BEARING - SIDE_BEARING - np.arange(0, 360, 30)):
        all_ = cut_plane(all_, all_.group == len(GROUPS), np.array([np.cos(turn), np.sin(turn), 0.0]), ROOM_A)
    return all_


def seat_and_back(all_):
    """The master chair's large smooth shells, which hold few triangles and make its outline."""
    found = np.zeros(len(all_), bool)
    chair = (all_.group == list(GROUPS).index("chairs")) & (all_.member == MASTERS["chairs"])
    for paint in np.unique(all_.paint[chair]):
        mine = np.flatnonzero(chair & (all_.paint == paint))
        piece, low, high = pieces(all_.corners[mine])
        found[mine] = (((high - low).max(1) > WHOLE_LONG) & (low[:, 2] > WHOLE_FROM))[piece]
    return found


# ================================================================ the cut
def cut(source, swap):
    all_ = place(source, ORIGIN, swap)
    sound = area(all_.corners) >= ZERO_AREA
    gone = shell(all_, source.names)
    kept = all_.only(sound & ~gone)
    piece, low, high = pieces(kept.corners)
    kept.group, kept.member = grouped(piece, low, high)
    rails = (low[:, 2] > TRACK_Z) & ((high - low).max(1) > TRACK_LONG)
    kept.group[rails[piece]] = len(GROUPS) + 1
    kept = kept.only(~lettering(kept, piece, source.names) & ~clear_glass(kept, source.names) & ~outer_bowl(kept))
    kept = trim_room(take_name_off(kept))
    context = moderngl.create_standalone_context()
    pixels = seen_from_anywhere(context, kept.corners, our_tower(WALLS, AXIS_BEARING, SIDES, SIDE_BEARING), LOOKOUT)
    for name, m in MASTERS.items():
        mine = np.flatnonzero((kept.group == list(GROUPS).index(name)) & (kept.member == m))
        pixels[mine] = seen_alone(context, kept.corners[mine])
    behind, kept.back = two_sided(kept.corners, pixels)
    kept.whole = seat_and_back(kept)
    return kept, (pixels > 0) & ~behind


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--leave-out-swap", action="store_true", help="only to prove the winding gate of cab.py: it must then fail")
    parser.add_argument("--also-open", type=int, help="only to prove the gate of cab.py on the pictures: it must then fail. Nothing of it is kept")
    wanted = parser.parse_args()
    wanted.out.mkdir(parents=True, exist_ok=True)
    source = Source(wanted.source, SOURCE_SHA256)
    write_photos(source, wanted.out / "cab-photos.npz", PHOTOS, RADAR_MAP, wanted.also_open)
    kept, seen = cut(source, not wanted.leave_out_swap)
    names = [*GROUPS, ROOM, TRACKS]
    for g, name in enumerate(names):
        print(f"GROUP {name}: {np.count_nonzero(kept.group == g)} kept, {np.count_nonzero(seen & (kept.group == g))} seen")
    print("SEEN", np.count_nonzero(seen), "of", len(seen))
    found = kept.only(seen)
    fields = {name: getattr(found, name) for name in (*Triangles.FIELDS, "group", "member", "back", "whole")}
    np.savez_compressed(wanted.out / "cab-cut.npz", names=np.array(names), **fields)


if __name__ == "__main__":
    main()
