"""Cuts DN's tower cab down to what somebody in the room or outside the glass can see, for cab.py to build from.

The source stays outside the repo. It is read with the reader below, never with Blender's importer, and by a Python that
ignores the folder it runs in (-I). The numbers and rules are the brief's, docs/modelling/briefs/koak-cab.md.

    uv run --no-project --python 3.12 --with numpy==2.5.5 --with moderngl==5.13.0 --with pillow==13.0.0 python -I
        scripts/scenery/koak/cab_cut.py <source> --out <folder>

It writes cab-cut.npz: one row a triangle, in cab coordinates (metres, Z up from the carpet, origin on the tower's axis).
And cab-photos.npz: the few of its pictures that are kept, cropped, painted over and at the size they have in the finished
sheets, with the numbers of all the pictures it opened.
"""

import argparse
import hashlib
import io
import json
import struct
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image

# ================================================================ the source (brief, D)
SOURCE_SHA256 = "e216c25080cb32593280e80a5ce331992ebe455b8292e29f0278705c2671dd83"
AXIS_X, AXIS_Z, CARPET = 4.33, 2.345, 13.74  # the tower's axis and the carpet in the file's own coordinates
AXIS_BEARING = 19.2  # compass bearing of +X in cab coordinates

COMPONENT = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

# ================================================================ what goes (brief, "Goes")
FRAMES, PANES, WHITE_PANE = "__AUTO_1", "_0104_MediumBlue", "__AUTO_"
BLIND, BLIND_R = "__0128_White_1", 4.3
HEADER, HEADER_Z, HEADER_R = "hub_spotlite", (2.90, 3.57), 4.7
CEILING = "PBR0216_10_DOWNLOAD600"  # rebuilt by cab.py
SHELL_R, SHELL_TOP, ROOF_Z, OUTSIDE_R = 4.30, 3.16, 3.57, 5.2
STRIP_Z, STRIP_R, STRIP_BEARING = (0.93, 0.99), (4.18, 4.26), (40, 86)  # lies on the lining on bearing 63
LINING_R, LINING_TOP = 3.9, 0.81
ROOM_A, SIDE_BEARING = 4.25, 4.0  # half width the room is cut to, under the new sill (chosen), and the bearing of the middle of a side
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
SMALL, WELD = 1.3, 0.0005  # metres: a larger piece is part of the room; corners closer than this belong together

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
BACK_SHARE = 0.10  # of two faces back to back, one that wins fewer pixels than this part of the other's is only the back of its paint (chosen)
MASTERS = {"chairs": 1}  # which of the equal things is cut; cab.py places it wherever one stands

# Metres. The master chair's seat and back, pieces of one paint this long and over this height, are not cut (chosen).
WHOLE_LONG, WHOLE_FROM = 0.4, 0.55

# ================================================================ where somebody looks from (brief, "Cutting")
VIEW = 2048  # pixels a side
EYE = 1.76
ROOM_GRID, ROOM_R, ROOM_LEVELS = (-3.0, -1.5, 0.0, 1.5, 3.0), 3.4, (1.16, 1.76, 2.46)
# Height and half width of our opaque walls' feet and heads, under the glass and over it (T).
WALLS = ((-2.0, 4.39), (0.79, 4.39), (3.32, 5.30), (3.70, 5.30))
OUTSIDE_R_FROM, OUTSIDE_LEVELS, OUTSIDE_WIDE = 40.0, (-15.0, 12.0, 40.0), 16.0  # metres out, metres over the eye, degrees
ROUND_TURNS, ROUND_LEVELS, ROUND_FAR = range(0, 360, 15), (6, 15, 30, 50, 75), 3.0  # round a master alone: degrees, metres
# ================================================================ the pictures that are kept (brief, "Pictures")
# By their number in the file: the part that is used (left, top, right, bottom, from 0 to 1), whether it is turned over from left to
# right, its size here in pixels, and the boxes that are painted over with what: tags, papers and makers' marks. None stands for the
# middle colour of the box itself, ROUND_ABOUT for what lies above and below it.
WHOLE = (0.0, 0.0, 1.0, 1.0)
TAG_PAINT = "#141517"
ROUND_ABOUT, ROUND_ROWS = "round about", (3, 8)  # over a tag: the colour above and below it, read in rows from 3 to 8 pixels off its edge (chosen)
PHOTOS = {
    90: (WHOLE, False, (768, 192), (((0.005, 0.010, 0.101, 0.130), TAG_PAINT), ((0.485, 0.812, 0.542, 0.962), TAG_PAINT))),
    279: ((0.11, 0.11, 0.89, 0.84), False, (220, 160), ()),
    385: (WHOLE, False, (488, 148), (((0.900, 0.08, 0.966, 0.19), None), ((0.080, 0.84, 0.110, 0.95), None), ((0.488, 0.83, 0.520, 0.96), None))),
    406: (WHOLE, True, (512, 393), tuple(((0.925, top, 1.0, top + 0.060), ROUND_ABOUT) for top in (0.163, 0.355, 0.499))),
    417: (WHOLE, False, (232, 217), ()),
    600: (WHOLE, False, (768, 384), ()),
}
RADAR_MAP, RADAR_LINE, RADAR_WIDEN = 794, 40, (6, 3)  # counts over which its brightest channel is a line, and how wide and high a dot becomes

AXES = np.eye(3)
CUBE = [(sign * AXES[a], AXES[up]) for a, up in ((0, 2), (1, 2), (2, 0)) for sign in (1, -1)]


class Source:
    """The author's GLB as triangles: corners, texture places, paint, picture and transparency."""

    def __init__(self, path):
        raw = Path(path).read_bytes()
        if hashlib.sha256(raw).hexdigest() != SOURCE_SHA256:
            raise SystemExit("the source is not the file this cut was made for: its SHA-256 differs")
        size = struct.unpack("<I", raw[12:16])[0]
        self.tree, self.binary = json.loads(raw[20 : 20 + size]), raw[28 + size :]
        self.names, self.opened = np.array([m["name"] for m in self.tree["materials"]]), []
        rows = [self._part(part, place) for mesh, place in self._meshes() for part in self.tree["meshes"][mesh]["primitives"]]
        self.corners, self.uv, self.paint, self.picture, self.colour, self.alpha = (np.concatenate(r) for r in zip(*rows, strict=True))

    def open_picture(self, number):
        """One of its pictures. The number of every one that is opened is kept, for the gate of cab.py that holds them against the brief."""
        self.opened.append(number)
        view = self.tree["bufferViews"][self.tree["images"][number]["bufferView"]]
        start = view.get("byteOffset", 0)
        return Image.open(io.BytesIO(self.binary[start : start + view["byteLength"]])).convert("RGB")

    def _accessor(self, i):
        what = self.tree["accessors"][i]
        view = self.tree["bufferViews"][what["bufferView"]]
        kind, width = np.dtype(COMPONENT[what["componentType"]]), WIDTH[what["type"]]
        step = view.get("byteStride", 0) or kind.itemsize * width
        start = view.get("byteOffset", 0) + what.get("byteOffset", 0)
        block = np.frombuffer(self.binary, np.uint8, step * (what["count"] - 1) + kind.itemsize * width, start)
        rows = np.lib.stride_tricks.as_strided(block, (what["count"], kind.itemsize * width), (step, 1)).copy()
        values = rows.view(kind).reshape(-1, width)
        return values / np.iinfo(kind).max if what.get("normalized") else values

    def _meshes(self):
        """Every mesh in the scene with its place, a 4 by 4 matrix."""
        nodes, found = self.tree["nodes"], []
        waiting = [(i, np.eye(4)) for i in reversed(self.tree["scenes"][self.tree.get("scene", 0)]["nodes"])]
        while waiting:
            i, above = waiting.pop()
            place = above @ _matrix(nodes[i])
            if "mesh" in nodes[i]:
                found.append((nodes[i]["mesh"], place))
            waiting += [(c, place) for c in reversed(nodes[i].get("children", []))]
        return found

    def _part(self, part, place):
        named = part["attributes"]
        corners = self._accessor(named["POSITION"]).astype(float) @ place[:3, :3].T + place[:3, 3]
        index = self._accessor(part["indices"]).reshape(-1, 3).astype(int)
        look = self.tree["materials"][part["material"]]
        paint = look.get("pbrMetallicRoughness", {})
        colour, texture, n = paint.get("baseColorFactor", [1] * 4), paint.get("baseColorTexture"), len(index)
        uv = self._accessor(named["TEXCOORD_0"])[index].astype(float) if texture else np.zeros((n, 3, 2))
        picture = self.tree["textures"][texture["index"]]["source"] if texture else -1
        alpha = colour[3] if look.get("alphaMode") == "BLEND" else 1.0
        return corners[index], uv, np.full(n, part["material"]), np.full(n, picture), np.tile(colour[:3], (n, 1)), np.full(n, alpha)


def _matrix(node):
    if "matrix" in node:
        return np.array(node["matrix"], float).reshape(4, 4).T
    made = np.eye(4)
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    turn = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    made[:3, :3] = np.array(turn) * node.get("scale", (1, 1, 1))
    made[:3, 3] = node.get("translation", (0, 0, 0))
    return made


class Triangles:
    """Triangles in cab coordinates, one row each in every field."""

    FIELDS = ("corners", "uv", "paint", "picture", "colour", "alpha")

    def __init__(self, **fields):
        self.__dict__.update(fields)

    def __len__(self):
        return len(self.corners)

    def only(self, wanted):
        return Triangles(**{name: values[wanted] for name, values in self.__dict__.items()})


def place(source, swap):
    """The source in cab coordinates. Every one of its faces is wound the wrong way round, so two corners change places."""
    x, y, z = np.moveaxis(source.corners, 2, 0)
    corners = np.stack([x - AXIS_X, AXIS_Z - z, y - CARPET], axis=2)
    order = [0, 2, 1] if swap else [0, 1, 2]
    fields = {name: getattr(source, name) for name in Triangles.FIELDS}
    return Triangles(**fields | {"corners": corners[:, order], "uv": source.uv[:, order]})


# ================================================================ measures of triangles
def area(corners):
    return np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2


def off_axis(corners):
    """The distance of every corner from the tower's axis."""
    return np.hypot(corners[..., 0], corners[..., 1])


def bearing(points):
    return (AXIS_BEARING - np.degrees(np.arctan2(points[..., 1], points[..., 0]))) % 360


def within(values, limits):
    return (values > limits[0]) & (values < limits[1])


def pieces(corners):
    """The number of the connected piece each triangle belongs to, whatever its paint, and each piece's lowest and highest corner."""
    _, ids = np.unique(np.round(corners.reshape(-1, 3) / WELD).astype(np.int64), axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    one, two = np.concatenate([ids[:, 0], ids[:, 1]]), np.concatenate([ids[:, 1], ids[:, 2]])
    label = np.arange(ids.max() + 1)
    while (label[one] != label[two]).any():
        a, b = label[one], label[two]
        low = np.minimum(a, b)
        np.minimum.at(label, a, low)
        np.minimum.at(label, b, low)
        while (label != label[label]).any():
            label = label[label]
    _, piece = np.unique(label[ids[:, 0]], return_inverse=True)
    low, high = np.full((piece.max() + 1, 3), np.inf), np.full((piece.max() + 1, 3), -np.inf)
    np.minimum.at(low, piece, corners.min(1))
    np.maximum.at(high, piece, corners.max(1))
    return piece, low, high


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
    gone |= within(low_z, STRIP_Z) & within(high_z, STRIP_Z) & within(low_r, STRIP_R) & within(bearing(middle), STRIP_BEARING)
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
    gone[white] = _small_and_flat(all_.corners[white], pieces(all_.corners[white])[0], np.ones(len(white), bool))
    return gone | _small_and_flat(all_.corners, piece, where & (names[all_.paint] == GREY_PRINT))


def _small_and_flat(corners, piece, wanted):
    """Which triangles belong to a piece that is wanted whole, flat, and no larger than a letter."""
    found = np.zeros(len(corners), bool)
    order = np.argsort(piece, kind="stable")
    for mine in np.split(order, np.flatnonzero(np.diff(piece[order])) + 1):
        if wanted[mine].all():
            points = corners[mine].reshape(-1, 3) - corners[mine].mean((0, 1))
            size = np.ptp(points @ np.linalg.svd(points, full_matrices=False)[2].T, axis=0)
            found[mine] = size[0] < LETTER_SIZE[0] and size[1] < LETTER_SIZE[1] and size[2] < LETTER_THICK
    return found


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


def cut_plane(all_, wanted, way, limit):
    """Cuts the wanted triangles along a plane: what lies farther along way than limit goes. The rest is left alone."""
    past = all_.corners @ way - limit
    out = past > 0
    crossing = wanted & out.any(1) & ~out.all(1)
    kept = all_.only(~(wanted & out.any(1)))
    rows = {name: [] for name in all_.__dict__}
    for t in np.flatnonzero(crossing):
        for corners, uv in _inside(np.hstack([all_.corners[t], all_.uv[t]]), past[t]):
            for name, values in all_.__dict__.items():
                rows[name].append({"corners": corners, "uv": uv}.get(name, values[t]))
    return Triangles(**{name: np.concatenate([values, np.array(rows[name])]) if rows[name] else values for name, values in kept.__dict__.items()})


def _inside(corners, past):
    """The part of one triangle that does not lie past a plane, as triangles that keep its winding."""
    ring = []
    for i in range(3):
        j = (i + 1) % 3
        if past[i] <= 0:
            ring.append(corners[i])
        if (past[i] <= 0) != (past[j] <= 0):
            ring.append(corners[i] + (corners[j] - corners[i]) * past[i] / (past[i] - past[j]))
    made = [np.array([ring[0], ring[i], ring[i + 1]]) for i in range(1, len(ring) - 1)]
    return [(t[:, :3], t[:, 3:]) for t in made]


def joined(parts):
    return Triangles(**{name: np.concatenate([p.__dict__[name] for p in parts]) for name in parts[0].__dict__})


def step_down(all_, wanted, way, start):
    """Cuts the wanted triangles off level with the lining from a place on along a way, and leaves them whole before it."""
    whole = all_.only(wanted)
    every = np.ones(len(whole), bool)
    near, far = cut_plane(whole, every, way, start), cut_plane(whole, every, -way, -start)
    return joined([all_.only(~wanted), near, cut_plane(far, np.ones(len(far), bool), np.array([0.0, 0.0, 1.0]), LINING_TOP)])


def trim_room(all_):
    """Cuts the lining off level under our sill, and everything of the room where it would come near our glass."""
    left = np.cross([0.0, 0.0, 1.0], PARAPET_WAY)
    lining = lambda a: (a.group == len(GROUPS)) & (off_axis(a.corners).min(1) > LINING_R)
    all_ = cut_plane(all_, lining(all_) & ~within(bearing(all_.corners.mean(1)), KITCHEN), np.array([0.0, 0.0, 1.0]), LINING_TOP)
    all_ = step_down(all_, lining(all_) & (all_.corners[..., 2].max(1) > LINING_TOP), -left, -KITCHEN_SIDE)
    all_ = step_down(all_, (all_.group == len(GROUPS)) & within(all_.corners @ left, PARAPET_SIDES).all(1), PARAPET_WAY, PARAPET_FROM)
    for turn in np.radians(AXIS_BEARING - SIDE_BEARING - np.arange(0, 360, 30)):
        all_ = cut_plane(all_, all_.group == len(GROUPS), np.array([np.cos(turn), np.sin(turn), 0.0]), ROOM_A)
    return all_


# ================================================================ what is seen
class Drawing:
    """Draws triangles with their number as their colour, back faces hidden, and counts the pixels each one wins."""

    def __init__(self, context, corners):
        self.pixels = np.zeros(len(corners) + 1, np.int64)
        self.program = context.program(
            vertex_shader="#version 330\nin vec3 p; uniform mat4 M; void main() { gl_Position = M * vec4(p, 1); }",
            fragment_shader="#version 330\nout uint c; void main() { c = uint(gl_PrimitiveID) + 1u; }",
        )
        self.array = context.vertex_array(self.program, [(context.buffer(corners.astype("f4").tobytes()), "3f", "p")])
        size = (VIEW, VIEW)
        self.frame = context.framebuffer([context.renderbuffer(size, 1, dtype="u4")], context.depth_renderbuffer(size))
        self.frame.use()
        context.enable(moderngl.DEPTH_TEST | moderngl.CULL_FACE)
        context.front_face = "ccw"

    def look(self, eye, way, up, wide, reach):
        """One picture from an eye along a way, wide degrees across. reach is the nearest and farthest distance drawn."""
        near, far = reach
        way = np.asarray(way, float) / np.linalg.norm(way)
        side = np.cross(way, up)
        side /= np.linalg.norm(side)
        turn = np.eye(4)
        turn[:3, :3] = side, np.cross(side, way), -way
        turn[:3, 3] = -turn[:3, :3] @ np.asarray(eye, float)
        t = 1 / np.tan(np.radians(wide) / 2)
        lens = np.array([[t, 0, 0, 0], [0, t, 0, 0], [0, 0, (far + near) / (near - far), 2 * far * near / (near - far)], [0, 0, -1, 0]])
        self.program["M"].write((lens @ turn).T.astype("f4").tobytes())
        self.frame.clear()
        self.array.render()
        self.pixels += np.bincount(np.frombuffer(self.frame.read(components=1, dtype="u4"), "u4"), minlength=len(self.pixels))


def our_tower():
    """The opaque walls and the roof of our tower, facing outward: from outside they hide what stands behind them, from inside nothing."""
    turns = np.radians(AXIS_BEARING - SIDE_BEARING + 15 + np.arange(0, 360, 30))
    way = np.column_stack([np.cos(turns), np.sin(turns)]) / np.cos(np.radians(15))
    rings = [np.column_stack([a * way, np.full(12, z)]) for z, a in WALLS]
    faces = []
    for i in range(12):
        j = (i + 1) % 12
        for band in (0, 2):
            low, high = rings[band], rings[band + 1]
            faces += [(low[i], low[j], high[j]), (low[i], high[j], high[i])]
        faces += [((0, 0, WALLS[-1][0]), rings[-1][i], rings[-1][j]), ((0, 0, WALLS[0][0]), rings[0][j], rings[0][i])]
    return np.array(faces, float)


def seen_from_anywhere(context, corners):
    """How many pixels each triangle wins from anywhere in the room or from outside through the glass."""
    drawing = Drawing(context, np.concatenate([corners, our_tower()]))
    points = [(0.0, 0.0, EYE)] + [(x, y, z) for z in ROOM_LEVELS for x in ROOM_GRID for y in ROOM_GRID if np.hypot(x, y) < ROOM_R]
    for eye in points:
        for way, up in CUBE:
            drawing.look(eye, way, up, 90, (0.05, 20.0))
    for turn in np.radians(range(0, 360, 30)):
        for over in OUTSIDE_LEVELS:
            eye = np.array([OUTSIDE_R_FROM * np.cos(turn), OUTSIDE_R_FROM * np.sin(turn), EYE + over])
            drawing.look(eye, np.array([0, 0, EYE - 0.2]) - eye, AXES[2], OUTSIDE_WIDE, (5.0, 90.0))
    return drawing.pixels[1 : len(corners) + 1]


def seen_alone(context, corners):
    """How many pixels each triangle of one thing wins from any side or from above, with nothing else about: its copies stand turned otherwise."""
    drawing = Drawing(context, corners)
    low, high = corners.min((0, 1)), corners.max((0, 1))
    middle, wide = (low + high) / 2, 2 * np.degrees(np.arctan(np.linalg.norm(high - low) / 2 / ROUND_FAR)) + 1
    for turn in np.radians(ROUND_TURNS):
        for lift in np.radians(ROUND_LEVELS):
            way = -np.array([np.cos(lift) * np.cos(turn), np.cos(lift) * np.sin(turn), np.sin(lift)])
            drawing.look(middle - ROUND_FAR * way, way, AXES[2], wide, (1.0, 6.0))
    return drawing.pixels[1:]


def two_sided(corners, pixels):
    """Which triangles are only the back of the paint on another, and which are the lesser side of a sheet seen from both."""
    _, ids = np.unique(np.round(corners.reshape(-1, 3) / WELD).astype(np.int64), axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    order = ids.argsort(axis=1)
    odd = np.isin(order @ (9, 3, 1), (1 * 9 + 0 * 3 + 2, 0 * 9 + 2 * 3 + 1, 2 * 9 + 1 * 3 + 0))  # the corners in order run the other way
    _, sheet = np.unique(np.take_along_axis(ids, order, axis=1), axis=0, return_inverse=True)
    sheet = sheet.ravel()
    sides = np.zeros((sheet.max() + 1, 2))
    np.add.at(sides, (sheet, odd.astype(int)), pixels)
    mine, other = sides[sheet, odd.astype(int)], sides[sheet, 1 - odd.astype(int)]
    lesser = (mine < other) | ((mine == other) & odd)
    return mine < BACK_SHARE * other, lesser & (other > 0)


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
    all_ = place(source, swap)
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
    pixels = seen_from_anywhere(context, kept.corners)
    for name, m in MASTERS.items():
        mine = np.flatnonzero((kept.group == list(GROUPS).index(name)) & (kept.member == m))
        pixels[mine] = seen_alone(context, kept.corners[mine])
    behind, kept.back = two_sided(kept.corners, pixels)
    kept.whole = seat_and_back(kept)
    return kept, (pixels > 0) & ~behind


# ================================================================ the kept pictures
def painted_over(pixels, box, paint):
    """What a box of a picture is filled with, in 8-bit colours."""
    if paint is None:
        return np.median(pixels[box], axis=(0, 1))
    if paint != ROUND_ABOUT:
        return [int(paint[i : i + 2], 16) for i in (1, 3, 5)]
    rows, columns = box
    near, far = ROUND_ROWS
    above, below = (np.median(pixels[a:b, columns], axis=0) for a, b in ((rows.start - far, rows.start - near), (rows.stop + near, rows.stop + far)))
    down = np.linspace(0, 1, rows.stop - rows.start)[:, None, None]
    return above * (1 - down) + below * down


def kept_photo(picture, part, turned_over, size, boxes):
    """A picture without what must not be seen, cut to its part, as rows of 8-bit colours from the top."""
    pixels = np.array(picture)
    high, wide = pixels.shape[:2]
    for (left, top, right, bottom), paint in boxes:
        box = np.s_[round(top * high) : round(bottom * high), round(left * wide) : round(right * wide)]
        pixels[box] = painted_over(pixels, box, paint)
    left, top, right, bottom = part
    made = Image.fromarray(pixels).crop((round(left * wide), round(top * high), round(right * wide), round(bottom * high)))
    made = np.array(made.resize(size, Image.Resampling.LANCZOS))
    return made[:, ::-1] if turned_over else made


def radar_lines(picture):
    """How much of each pixel the lines of the radar map cover, 0 to 255: widened so that they still show from the middle of the room."""
    line = np.array(picture).max(axis=2) > RADAR_LINE
    across, up = RADAR_WIDEN
    room = np.pad(line, ((up, up), (across, across)))
    high, wide = line.shape
    spread = np.zeros_like(line)
    for dy in range(up):
        for dx in range(across):
            y, x = up + dy - up // 2, across + dx - across // 2
            spread |= room[y : y + high, x : x + wide]
    return np.round(spread.reshape(high, wide // 2, 2).mean(axis=2) * 255).astype(np.uint8)


def write_photos(source, path, also):
    made = {str(number): kept_photo(source.open_picture(number), *row) for number, row in PHOTOS.items()}
    made[str(RADAR_MAP)] = radar_lines(source.open_picture(RADAR_MAP))
    if also is not None:
        source.open_picture(also)
    print("PICTURES opened", source.opened)
    np.savez_compressed(path, opened=np.array(source.opened), **made)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--leave-out-swap", action="store_true", help="only to prove the winding gate of cab.py: it must then fail")
    parser.add_argument("--also-open", type=int, help="only to prove the gate of cab.py on the pictures: it must then fail. Nothing of it is kept")
    wanted = parser.parse_args()
    wanted.out.mkdir(parents=True, exist_ok=True)
    source = Source(wanted.source)
    write_photos(source, wanted.out / "cab-photos.npz", wanted.also_open)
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
