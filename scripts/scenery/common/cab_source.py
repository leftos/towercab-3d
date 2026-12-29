"""Reads the author's GLB of a tower cab, cuts it, and finds what of it somebody can see. For an airport's cab_cut.py.

The file is untrusted: it is read with the reader below, never with Blender's importer, by a Python that ignores the folder it runs in (-I).
Cab coordinates are metres, Z up from the carpet, with the origin on the tower's axis.
"""

import hashlib
import io
import json
import struct
from dataclasses import dataclass
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image

COMPONENT = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

WELD = 0.0005  # metres: corners closer than this belong together
BACK_SHARE = 0.10  # of two faces back to back, one that wins fewer pixels than this part of the other's is only the back of its paint (chosen)
VIEW = 2048  # pixels a side
ROUND_TURNS, ROUND_LEVELS, ROUND_FAR = range(0, 360, 15), (6, 15, 30, 50, 75), 3.0  # round a thing alone: degrees, metres
WHOLE_LONG, WHOLE_FROM = 0.4, 0.55  # metres: a chair's seat and back, pieces of one paint this long and over this height, are not cut (chosen)
ROUND_ABOUT, ROUND_ROWS = "round about", (3, 8)  # over a tag: the colour above and below it, read in rows from 3 to 8 pixels off its edge (chosen)

# Where a triangle's colour is read, as parts of its three corners: the middle, near the corners, and in the middles of the sides.
THIRD = 1 / 3
SEVEN = np.array(
    [[THIRD, THIRD, THIRD], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8], [0.5, 0.5, 0.0], [0.0, 0.5, 0.5], [0.5, 0.0, 0.5]]
)
PAINT_STEP = 4  # counts of 255 to which a paint read out of a picture is rounded

AXES = np.eye(3)
CUBE = [(sign * AXES[a], AXES[up]) for a, up in ((0, 2), (1, 2), (2, 0)) for sign in (1, -1)]


@dataclass(frozen=True)
class Lookout:
    """Where somebody looks from: the controller's eye and a grid of places in the room, and places outside round the tower."""

    eye: tuple  # X and Y from the tower's axis, and Z over the carpet, metres
    grid: tuple  # X and Y of the places in the room
    reach: float  # those farther than this from the axis are left out
    levels: tuple  # their heights
    out: float  # metres from the axis outside
    over: tuple  # metres over the eye there
    wide: float  # degrees that a look from outside is wide
    left_out: tuple  # X and Y of places of the grid that something fills


@dataclass(frozen=True)
class RadarMap:
    """The author's picture of the radar map, and how its lines are read."""

    number: int  # its number in the file
    over: float  # a pixel is a line where its brightest channel is over this count
    widen: tuple  # how wide and high a dot becomes
    shrink: int  # by how much the picture is wider than it is drawn
    part: tuple  # what is used of it: left, top, right and bottom, from 0 to 1
    black: tuple  # boxes painted black before the lines are read, the same four of that part


class Source:
    """The author's GLB as triangles: corners, texture places, paint, picture and transparency. sha256 is that of the one file it may be."""

    def __init__(self, path, sha256):
        raw = Path(path).read_bytes()
        if hashlib.sha256(raw).hexdigest() != sha256:
            raise SystemExit("the source is not the file this cut was made for: its SHA-256 differs")
        size = struct.unpack("<I", raw[12:16])[0]
        self.tree, self.binary = json.loads(raw[20 : 20 + size]), raw[28 + size :]
        self.names, self.opened, self.read = np.array([m["name"] for m in self.tree["materials"]]), [], []
        rows = [self._part(part, place) for mesh, place in self._meshes() for part in self.tree["meshes"][mesh]["primitives"]]
        self.corners, self.uv, self.paint, self.picture, self.colour, self.alpha = (np.concatenate(r) for r in zip(*rows, strict=True))

    def open_picture(self, number):
        """One of its pictures. The number of every one that is opened is kept, for the gate of cab.py that holds them against the brief."""
        self.opened.append(number)
        return self._picture(number)

    def read_picture(self, number):
        """One of its pictures, opened for the colour of its triangles alone. The numbers of these are kept in a list of their own."""
        self.read.append(number)
        return self._picture(number)

    def _picture(self, number):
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


def place(source, origin, swap):
    """The source in cab coordinates.

    origin is the tower's axis (x and z) and the carpet (y) in the file's own coordinates. swap changes two corners of every face, for a file
    whose faces are all wound the wrong way round.
    """
    axis_x, axis_z, carpet = origin
    x, y, z = np.moveaxis(source.corners, 2, 0)
    corners = np.stack([x - axis_x, axis_z - z, y - carpet], axis=2)
    order = [0, 2, 1] if swap else [0, 1, 2]
    fields = {name: getattr(source, name) for name in Triangles.FIELDS}
    return Triangles(**fields | {"corners": corners[:, order], "uv": source.uv[:, order]})


# ================================================================ measures of triangles
def area(corners):
    return np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2


def off_axis(corners):
    """The distance of every corner from the tower's axis."""
    return np.hypot(corners[..., 0], corners[..., 1])


def bearing(points, axis):
    """The compass bearing of points from the tower's axis; axis is that of +X."""
    return (axis - np.degrees(np.arctan2(points[..., 1], points[..., 0]))) % 360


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


def _small_and_flat(corners, piece, wanted, most, thick):
    """Which triangles belong to a piece that is wanted whole, flat, and no larger than a letter, which is most long and high."""
    found = np.zeros(len(corners), bool)
    order = np.argsort(piece, kind="stable")
    for mine in np.split(order, np.flatnonzero(np.diff(piece[order])) + 1):
        if wanted[mine].all():
            points = corners[mine].reshape(-1, 3) - corners[mine].mean((0, 1))
            size = np.ptp(points @ np.linalg.svd(points, full_matrices=False)[2].T, axis=0)
            found[mine] = size[0] < most[0] and size[1] < most[1] and size[2] < thick
    return found


def seat_and_back(all_, group, member):
    """The large smooth shells of one chair, given by its group and its number there. They hold few triangles and make its outline."""
    found = np.zeros(len(all_), bool)
    chair = (all_.group == group) & (all_.member == member)
    for paint in np.unique(all_.paint[chair]):
        mine = np.flatnonzero(chair & (all_.paint == paint))
        piece, low, high = pieces(all_.corners[mine])
        found[mine] = (((high - low).max(1) > WHOLE_LONG) & (low[:, 2] > WHOLE_FROM))[piece]
    return found


def outer_bowl(all_, group, axis, rim, down):
    """The sink's outer shell in its cupboard, which lies so close behind the inner one that the cut would weave the two together.

    group is the number of the sink's group, axis the bowl's middle in the plan, and rim the height under which only its inside is kept. Of the
    bowl only what looks down more steeply than down is its outside: the inner wall may lean out a little in places.
    """
    corners = all_.corners
    face = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    out = (face[:, :2] * (corners.mean(1)[:, :2] - axis)).sum(1) > 0
    down = face[:, 2] < -down * np.linalg.norm(face, axis=1)
    return (all_.group == group) & (corners[..., 2].max(1) < rim) & (out | down)


# ================================================================ cutting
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


def step_down(all_, wanted, way, start, top):
    """Cuts the wanted triangles off level at a height, top, from a place on along a way, and leaves them whole before it."""
    whole = all_.only(wanted)
    every = np.ones(len(whole), bool)
    near, far = cut_plane(whole, every, way, start), cut_plane(whole, every, -way, -start)
    return joined([all_.only(~wanted), near, cut_plane(far, np.ones(len(far), bool), np.array([0.0, 0.0, 1.0]), top)])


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


def our_tower(walls, axis, sides, farther):
    """The opaque walls and the roof of our tower, facing outward: from outside they hide what stands behind them, from inside nothing.

    walls holds height and half width of the walls' feet and heads, under the glass and over it; axis is the bearing of +X. sides are the
    bearings of the middles of the sides, rising, and farther how many metres each stands farther from the axis than the first, whose
    distance is the half width.
    """
    order = [0, *range(len(sides) - 1, 0, -1)]  # anticlockwise in the plan
    turns, more = np.radians(axis - np.array(sides)[order]), np.array(farther)[order]
    way = np.column_stack([np.cos(turns), np.sin(turns)])
    both = np.stack([way, np.roll(way, -1, 0)], 1)  # the two sides that meet in a corner
    corners = lambda a: np.linalg.solve(both, np.stack([a + more, a + np.roll(more, -1)], 1)[..., None])[..., 0]
    rings = [np.column_stack([corners(a), np.full(len(sides), z)]) for z, a in walls]
    faces = []
    for i in range(len(sides)):
        j = (i + 1) % len(sides)
        for band in (0, 2):
            low, high = rings[band], rings[band + 1]
            faces += [(low[i], low[j], high[j]), (low[i], high[j], high[i])]
        faces += [((0, 0, walls[-1][0]), rings[-1][i], rings[-1][j]), ((0, 0, walls[0][0]), rings[0][j], rings[0][i])]
    return np.array(faces, float)


def seen_from_anywhere(context, corners, walls, lookout):
    """How many pixels each triangle wins from anywhere in the room or from outside through the glass. walls are our tower's, from our_tower."""
    drawing = Drawing(context, np.concatenate([corners, walls]))
    places = [(x, y) for x in lookout.grid for y in lookout.grid if np.hypot(x, y) < lookout.reach and (x, y) not in lookout.left_out]
    points = [lookout.eye, *((x, y, z) for z in lookout.levels for x, y in places)]
    for eye in points:
        for way, up in CUBE:
            drawing.look(eye, way, up, 90, (0.05, 20.0))
    for turn in np.radians(range(0, 360, 30)):
        for over in lookout.over:
            eye = np.array([lookout.out * np.cos(turn), lookout.out * np.sin(turn), lookout.eye[2] + over])
            drawing.look(eye, np.array([0, 0, lookout.eye[2] - 0.2]) - eye, AXES[2], lookout.wide, (5.0, 90.0))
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


# ================================================================ the paint out of a picture
def paint_from_pictures(source, uv, picture, never):
    """The colour each triangle shows of its picture, and how far that spreads over it, both in counts of 255.

    uv and picture are those of the triangles. Each is read at SEVEN places; the colour is their mean, rounded to PAINT_STEP, and the spread the
    standard deviation of the channel that differs most. A picture whose number is in never is not opened: its triangles, and those without a
    picture, spread without end and have no colour.
    """
    colour, spread = np.full((len(uv), 3), np.nan), np.full(len(uv), np.inf)
    for number in np.unique(picture[(picture >= 0) & ~np.isin(picture, never)]).tolist():
        mine = np.flatnonzero(picture == number)
        pixels = np.array(source.read_picture(number))
        high, wide = pixels.shape[:2]
        places = np.einsum("ks,nsd->nkd", SEVEN, uv[mine]) % 1
        x, y = np.minimum((places * (wide, high)).astype(int), (wide - 1, high - 1)).transpose(2, 0, 1)
        found = pixels[y, x].astype(float)
        colour[mine], spread[mine] = np.round(found.mean(1) / PAINT_STEP) * PAINT_STEP, found.std(1).max(1)
    return np.minimum(colour, 255), spread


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


def _box_in(pixels, corners):
    """The rows and columns of a box of a picture, given by left, top, right and bottom from 0 to 1."""
    (high, wide), (left, top, right, bottom) = pixels.shape[:2], corners
    return np.s_[round(top * high) : round(bottom * high), round(left * wide) : round(right * wide)]


def radar_lines(picture, radar):
    """How much of each pixel the lines of the radar map cover, 0 to 255: widened so that they still show from the middle of the room.

    radar is a RadarMap. The part of the picture that it uses must be a whole number of times as wide as it is drawn.
    """
    pixels = np.array(picture)
    pixels = pixels[_box_in(pixels, radar.part)]
    for corners in radar.black:
        pixels[_box_in(pixels, corners)] = 0
    line = pixels.max(axis=2) > radar.over
    across, up = radar.widen
    room = np.pad(line, ((up, up), (across, across)))
    high, wide = line.shape
    spread = np.zeros_like(line)
    for dy in range(up):
        for dx in range(across):
            y, x = up + dy - up // 2, across + dx - across // 2
            spread |= room[y : y + high, x : x + wide]
    return np.round(spread.reshape(high, wide // radar.shrink, radar.shrink).mean(axis=2) * 255).astype(np.uint8)


def write_photos(source, path, photos, radar, also):
    """Writes the kept pictures by their number, the numbers of all that were opened, and of those read for their colour.

    photos holds for each number the last four arguments of kept_photo; radar is the RadarMap, or None for a cab that
    keeps none. also is one more picture to open and not to keep, or None.
    """
    made = {str(number): kept_photo(source.open_picture(number), *row) for number, row in photos.items()}
    if radar is not None:
        made[str(radar.number)] = radar_lines(source.open_picture(radar.number), radar)
    if also is not None:
        source.open_picture(also)
    print("PICTURES opened", source.opened)
    np.savez_compressed(path, opened=np.array(source.opened), read=np.array(source.read, int), **made)
