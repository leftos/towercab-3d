"""Cuts DN's tower cab for San Jose down to what somebody in the room or outside the glass can see, for cab.py to build from.

The source stays outside the repo. It is read with the reader of common/cab_source.py, never with Blender's importer, and by a Python that
ignores the folder it runs in (-I). The numbers and rules are the brief's, docs/modelling/briefs/ksjc-cab.md: D is measured on DN's file, T is
our tower's, C is chosen.

    uv run --no-project --python 3.12 --with numpy==2.5.5 --with moderngl==5.13.0 --with pillow==13.0.0 python -I
        scripts/scenery/ksjc/cab_cut.py <source> --out <folder>

It writes cab-cut.npz: one row a triangle, in cab coordinates (metres, Z up from the carpet, origin on the tower's axis), and cab-photos.npz: the
kept pictures at their final size, painted over where they carry a name or a tag, with the numbers of all that were opened.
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
    off_axis,
    our_tower,
    pieces,
    place,
    seat_and_back,
    seen_alone,
    seen_from_anywhere,
    two_sided,
    write_photos,
)

# ================================================================ the source (brief, D)
SOURCE_SHA256 = "9403c4c31a6cdbd254e8674f0bf79e778f84fffe2e6995d420a35de3350f6132"
ORIGIN = -5.744, 3.262, 0.0  # the tower's axis (x, z) and the carpet (y) in the file's own coordinates
AXIS_BEARING = 4.0  # compass bearing of +X in cab coordinates

# ================================================================ our tower (T)
# Bearings of the middles of its sides, long and short in turn, and how much farther from the axis than the first each stands.
SIDES, FARTHER = tuple(range(4, 360, 45)), (0.0, 0.43) * 4
WALLS = ((-0.60, 3.54), (0.90, 3.90), (3.40, 4.50), (5.42, 4.99))  # height and half width of the walls' feet and heads, under the glass and over it

# ================================================================ what goes (brief, "Goes")
OUTSIDE = ("__AUTO_", "_0136_Charcoal", "material", "FORMICA_BLUEA", "_0103_Blue", "PBR0216_10_DOWNLOAD600")  # shell, panes, shades, ceiling
CLOCK = 101  # the picture of the wall clock
OVERHEAD, LAMP_R, LAMP_TOP = 3.84, 2.6, 4.268  # over this height only lamps and rails stay: how far from the axis and how high they reach (D)
ROOM_ENDS = (3.18, 3.60) * 4  # metres from the axis to where the room ends on each side, under the new sill
EDGE = 0.004  # metres past it that a whole face may lie and still be cut there (C)
RAIL_Z, RAIL_LONG = 4.20, 0.9  # a rail of the lamps is over this height and longer than this (D)
LAMPS_DOWN = 0.67  # the rails of the lamps come down with the ceiling (C)
ZERO_AREA = 1e-9  # square metres
SMALL = 1.3  # metres: a larger piece is part of the room

# Letters made of triangles: single flat pieces of one paint, no longer, higher and thicker than this. In which groups, and in which paints (D).
LETTER_SIZE, LETTER_THICK = (0.06, 0.03), 0.0006
LETTERS = (
    (("consoles", "voice panels", "knob units", "room"), ("__0137_Black_2",)),
    (("consoles", "voice panels", "cupboards", "room"), ("Color_A01",)),
    (("binders", "cupboards"), ("hub_spotlite", "__0137_Black_2", "__LightGray_")),
    (("coffee machine", "microwave", "thermostat", "jack panels"), ("Color_001", "METAL_CORROGATED_SHINY_175", "material_1", "__Color_007_1")),
    (("cupboards", "flat screens"), ("Color_000",)),  # the word on the red sign on bearing 51, and what a maker's plate lay on
)
PLATES = (96, 128, 129, 332, 457)  # pictures of makers' plates, each a leaf of its own
OPAQUE = ("coffee machine", "red telephone")  # groups whose see-through things are built opaque; every other one goes

# ================================================================ the groups (brief, "Stays"): X, Y, Z of a piece's middle. The first box wins.
GROUPS = {
    "lamps": (((-2.6, 2.6), (-2.6, 2.6), (3.84, 4.268)),),
    "chairs": (
        ((-0.1, 0.75), (1.55, 2.45), (-0.05, 1.25)),
        ((0.5, 1.5), (-1.05, -0.2), (-0.05, 1.25)),
        ((-1.2, -0.4), (-1.45, -0.55), (-0.05, 1.25)),
    ),
    "keyboards and mice": (((-0.85, -0.28), (2.5, 2.72), (0.9, 0.945)),),
    "office monitors": (
        ((-0.85, -0.35), (2.5, 2.8), (0.9, 1.35)),
        ((-2.8, -2.4), (-1.9, -1.45), (0.9, 1.35)),
        ((1.15, 1.65), (2.45, 2.85), (0.9, 1.35)),
    ),
    "flight data keyboard": (((-2.5, -2.0), (-1.4, -0.7), (0.7, 0.9)),),
    "coffee machine": (((-2.45, -2.0), (2.2, 2.6), (0.9, 1.3)),),
    "red telephone": (((1.65, 2.05), (2.35, 2.75), (0.9, 1.1)),),
    "radar keyboards": (
        ((-0.55, 0.0), (-2.6, -2.2), (0.88, 1.0)),
        ((0.45, 1.0), (-2.6, -2.2), (0.88, 1.0)),
        ((2.3, 2.6), (-0.4, 0.15), (0.88, 1.0)),
    ),
    "microwave": (((-1.75, -1.0), (2.6, 3.1), (0.45, 0.88)),),
    "copier": (((1.9, 2.45), (1.95, 2.55), (0.9, 1.35)),),
    "voice panels": (
        ((2.55, 2.95), (0.55, 0.95), (0.84, 1.15)),
        ((2.55, 2.95), (-0.75, -0.38), (0.84, 1.13)),
        ((1.78, 2.24), (-2.72, -2.26), (0.88, 1.14)),
        ((1.02, 1.36), (-2.98, -2.64), (0.86, 1.14)),
        ((0.05, 0.41), (-2.85, -2.6), (0.9, 1.27)),
        ((-1.12, -0.77), (-2.89, -2.55), (0.86, 1.12)),
        ((-2.5, -2.15), (-2.1, -1.74), (0.92, 1.26)),
        ((-2.9, -2.57), (-1.54, -1.2), (0.85, 1.11)),
        ((-1.97, -1.63), (-0.41, -0.07), (0.84, 1.1)),
    ),
    "radar monitors": (
        ((2.5, 2.95), (-0.17, 0.36), (0.88, 1.42)),
        ((-0.47, 0.07), (-2.95, -2.64), (0.88, 1.42)),
        ((0.43, 0.96), (-2.95, -2.64), (0.88, 1.42)),
        ((2.17, 2.75), (-2.33, -1.78), (0.88, 1.42)),
    ),
    "flat screens": (
        ((-2.0, -1.8), (0.36, 0.78), (0.86, 1.25)),
        ((-1.8, -1.42), (-2.52, -2.2), (0.95, 1.38)),
        ((-2.25, -1.78), (-2.36, -1.9), (0.88, 1.4)),
        ((2.45, 2.85), (-1.65, -1.12), (0.9, 1.32)),
        ((-1.45, -0.92), (-2.75, -2.4), (0.9, 1.36)),
    ),
    "extinguisher": (((-2.07, -1.9), (-0.53, -0.39), (0.5, 0.84)),),
    "knob units": (((2.28, 2.64), (1.86, 2.2), (0.9, 1.06)), ((2.72, 2.95), (-1.9, -1.48), (0.74, 0.91))),
    "emergency radio": (((2.55, 2.9), (-0.42, -0.12), (0.85, 1.06)),),
    "strip printer": (((2.5, 2.85), (1.3, 1.54), (0.9, 1.15)), ((2.8, 3.08), (1.3, 1.5), (0.9, 1.25))),
    "time stamp": (((1.85, 2.1), (-2.2, -1.96), (0.9, 1.08)),),
    "thermostat": (((-1.76, -1.6), (0.7, 0.88), (0.9, 1.1)),),
    "consoles": (
        ((2.55, 3.1), (0.35, 1.0), (0.84, 1.3)),
        ((2.55, 3.1), (-1.25, -0.36), (0.84, 1.3)),
        ((0.9, 2.6), (-3.2, -2.0), (0.86, 1.4)),
        ((-1.2, -0.4), (-3.1, -2.5), (0.86, 1.4)),
        ((-3.1, -2.5), (-1.55, -0.68), (0.84, 1.3)),
        ((-2.2, -1.6), (-0.45, 0.45), (0.84, 1.3)),
    ),
    "jack panels": (
        ((2.2, 2.62), (0.5, 1.0), (0.7, 0.9)),
        ((2.2, 2.62), (-1.1, -0.5), (0.7, 0.9)),
        ((1.5, 2.05), (-2.5, -1.95), (0.7, 0.9)),
        ((1.0, 1.49), (-2.6, -2.2), (0.7, 0.9)),
        ((0.0, 0.5), (-2.6, -2.2), (0.7, 0.9)),
        ((-0.95, -0.35), (-2.6, -2.2), (0.7, 0.9)),
        ((-2.3, -1.75), (-2.15, -1.6), (0.7, 0.9)),
        ((-2.62, -2.2), (-1.0, -0.3), (0.7, 0.9)),
    ),
    "light gun": (((0.5, 1.0), (-3.0, -2.5), (2.8, 3.5)),),
    "binders": (((1.6, 2.6), (1.7, 2.9), (0.4, 0.8)),),
    "cupboards": (((-3.2, 3.2), (-3.2, 3.2), (-0.05, 0.92)), ((2.4, 2.65), (1.5, 1.95), (0.9, 1.25))),
}
ROOM, TRACKS = "room", "tracks"
# What cab.py builds anew. It goes before one looks what can be seen, so that nothing behind it is taken for hidden: whole groups, the printer but
# for the holder behind it, and the flight data keyboard but for its tray, the only piece of its group longer than this.
REPLACED = ("lamps", "office monitors", "radar monitors", "radar keyboards", "knob units", "emergency radio", "thermostat", "jack panels")
PRINTER, FLIGHT, TRAY_LONG = ("strip printer", 0), "flight data keyboard", 0.5
MASTERS = {"chairs": 1}  # which of the equal things is cut; cab.py places it wherever one stands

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
WHOLE, TAG_PAINT = (0.0, 0.0, 1.0, 1.0), "#141517"


def turned(left, top, right, bottom):
    """A box of a picture that is mirrored in the file, from its sides as the picture reads right."""
    return 1 - right, top, 1 - left, bottom


# By their number in the file: the part that is used (left, top, right, bottom, from 0 to 1), whether it is turned over from left to right, its
# size here in pixels, and the boxes that are painted over with what: tags, part numbers, makers' marks and the display of another airport. None
# stands for the middle colour of the box itself.
PHOTOS = {
    91: (WHOLE, False, (512, 131), (((0.005, 0.01, 0.10, 0.13), TAG_PAINT), ((0.485, 0.82, 0.54, 0.96), TAG_PAINT))),
    146: (WHOLE, True, (176, 200), ()),
    151: (WHOLE, True, (136, 200), ()),
    157: (WHOLE, True, (296, 152), ((turned(0.36, 0.0, 0.60, 0.155), "#1B1C1E"),)),
    161: ((0.28, 0.19, 0.73, 0.95), False, (80, 90), ()),
    168: (WHOLE, True, (100, 152), ((turned(0.20, 0.83, 0.79, 0.94), "#0D0E10"),)),
    169: ((0.03, 0.40, 0.60, 0.67), False, (288, 75), ()),
    373: ((0.11, 0.11, 0.89, 0.84), False, (220, 160), ()),
    454: (WHOLE, False, (488, 148), (((0.90, 0.08, 0.97, 0.19), None), ((0.08, 0.84, 0.11, 0.95), None), ((0.488, 0.83, 0.52, 0.96), None))),
    479: (WHOLE, True, (300, 205), ((turned(0.09, 0.19, 0.91, 0.49), "#0A0C14"),)),
}


# ================================================================ what goes
def ways():
    """The outward direction of each side of our tower in the plan, one a row."""
    turns = np.radians(AXIS_BEARING - np.array(SIDES))
    return np.column_stack([np.cos(turns), np.sin(turns)])


def shell(all_, names):
    """The outer shell with its glass and shades, the wall clock, what hangs over the lamps, and every face that lies whole beyond the room."""
    low, high = all_.corners[..., 2].min(1), all_.corners[..., 2].max(1)
    lamp = (off_axis(all_.corners).max(1) < LAMP_R) & (high < LAMP_TOP)
    past = (all_.corners[..., :2] @ ways().T - np.array(ROOM_ENDS)).min(1)  # of each side, the corner that lies least far beyond it
    gone = np.isin(names[all_.paint], OUTSIDE) | (all_.picture == CLOCK) | (past > EDGE).any(1)
    return gone | ((low > OVERHEAD) & ~lamp)


def in_groups(all_, names):
    """Which triangles belong to one of the groups with these names."""
    order = [*GROUPS, ROOM, TRACKS]
    return np.isin(all_.group, [order.index(name) for name in names])


def sort_into_groups(all_):
    """Gives each triangle its group, by the middle of its piece, and which of the group's boxes it lies in. What no box takes is the room."""
    piece, low, high = pieces(all_.corners)
    middle, long = (low + high) / 2, (high - low).max(1)
    group, member = np.full(len(low), len(GROUPS)), np.zeros(len(low), int)
    boxes = [(g, m, np.array(box)) for g, rows in enumerate(GROUPS.values()) for m, box in enumerate(rows)]
    for g, m, box in reversed(boxes):
        mine = (long < SMALL) & ((middle > box[:, 0]) & (middle < box[:, 1])).all(1)
        group[mine], member[mine] = g, m
    group[(low[:, 2] > RAIL_Z) & (long > RAIL_LONG)] = len(GROUPS) + 1
    all_.group, all_.member = group[piece], member[piece]


def lettering(all_, names):
    """Letters made of triangles: small flat pieces, told apart by their paint alone, since some are joined to what they stand on."""
    gone = np.zeros(len(all_), bool)
    for groups, paints in LETTERS:
        for paint in paints:
            mine = np.flatnonzero(in_groups(all_, groups) & (names[all_.paint] == paint))
            if len(mine):
                corners = all_.corners[mine]
                gone[mine] |= _small_and_flat(corners, pieces(corners)[0], np.ones(len(mine), bool), LETTER_SIZE, LETTER_THICK)
    return gone


def replaced(all_):
    """Which triangles go for a device that cab.py builds anew."""
    name, member = PRINTER
    gone = in_groups(all_, REPLACED) | (in_groups(all_, (name,)) & (all_.member == member))
    flight = np.flatnonzero(in_groups(all_, (FLIGHT,)))
    piece, low, high = pieces(all_.corners[flight])
    gone[flight] |= (high - low).max(1)[piece] < TRAY_LONG
    return gone


def end_room(all_):
    """Cuts everything off where the room ends, inside the new sill."""
    for way, limit in zip(ways(), ROOM_ENDS, strict=True):
        all_ = cut_plane(all_, np.ones(len(all_), bool), np.array([*way, 0.0]), limit)
    return all_


# ================================================================ the cut
def cut(source, swap):
    all_ = place(source, ORIGIN, swap)
    kept = all_.only((area(all_.corners) >= ZERO_AREA) & ~shell(all_, source.names))
    sort_into_groups(kept)
    letters = lettering(kept, source.names)
    print("LETTERS", int(letters.sum()), "triangles left out")
    gone = replaced(kept)
    for g, name in enumerate(GROUPS):
        if (gone & (kept.group == g)).any():
            print(f"REPLACED {name}: {np.count_nonzero(gone & (kept.group == g))} of {np.count_nonzero(kept.group == g)}")
    kept = kept.only(~letters & ~gone & ~np.isin(kept.picture, PLATES) & ((kept.alpha == 1) | in_groups(kept, OPAQUE)))
    kept = end_room(kept)
    kept.corners[in_groups(kept, (TRACKS,)), :, 2] -= LAMPS_DOWN
    context = moderngl.create_standalone_context()
    pixels = seen_from_anywhere(context, kept.corners, our_tower(WALLS, AXIS_BEARING, SIDES, FARTHER), LOOKOUT)
    for name, m in MASTERS.items():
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
    names = [*GROUPS, ROOM, TRACKS]
    for g, name in enumerate(names):
        print(f"GROUP {name}: {np.count_nonzero(kept.group == g)} kept, {np.count_nonzero(seen & (kept.group == g))} seen")
    print("SEEN", np.count_nonzero(seen), "of", len(seen))
    found = kept.only(seen)
    fields = {name: getattr(found, name) for name in (*Triangles.FIELDS, "group", "member", "back", "whole")}
    np.savez_compressed(wanted.out / "cab-cut.npz", names=np.array(names), **fields)


if __name__ == "__main__":
    main()
