"""Turns the cut of a tower cab into finished meshes: welds, cuts down, rounds, places, joins, shades and paints it. For an airport's cab.py.

Cab coordinates are metres, Z up from the carpet, with the origin on the tower's axis.
"""

import math
from dataclasses import dataclass
from itertools import pairwise

import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

from common import textures
from common.mesh import Solid, normalised

HARD_EDGE = 38.0  # degrees
GRAIN = 1e-4  # metres: corners of one paint closer than this are one
SLIVER = 1.5e-9  # square metres
BOX_GRAIN = 0.0015  # metres by which the boxes that hold a thing are rounded
JOINT, PEG, CRUMB = 0.002, 0.012, 7  # metres: parts closer than this touch; how thick a peg between two that do not is; triangles of a lost scrap
LONG_EDGE, CARPET_GRID = 0.50, 0.25  # metres, for the shading: no edge that is halved stays longer; the squares the carpet is cut into (C)
SAME_CORNER = 0.05  # degrees: two outlines whose corners stand closer together are cut there once
SILL_PIECE = 1.5  # metres: a side of a sill is cut into pieces about so long, for its shading (C)
# The author's handles hang 8 mm before their panels: metres one is long, that one is moved at most, and that it goes in.
HANDLE_LONG, HANDLE_REACH, HANDLE_IN = 0.06, 0.05, 0.0005
HANDLE_SQUARE = 30.0  # degrees its panel may be turned from the side it is taken to stand on

# Metres; the darkest, where nothing is open; rays from each corner (C). The range is spread over all of it: cut off at 0.60 it would leave half
# of the corners alike, since a wall's foot already sees the floor with half of its rays, and bins and shelves would look closed.
SHADE_REACH, SHADE_LEAST, SHADE_RAYS = 0.60, 0.60, 64
# Metres a ray starts over its face, and how far from the corner towards the middle of the face: part of the way, at most so far. A large face
# whose corners all stand in a crease would else be dark all over (C).
SHADE_LIFT, SHADE_INWARD = 0.002, (0.25, 0.15)


@dataclass(frozen=True)
class Frame:
    """How a cab stands in its tower. An outline with the half width a is one whose first side stands a from the axis."""

    axis: float  # compass bearing of +X
    eye: tuple  # the controller's eye: X and Y from the tower's axis, and Z over the carpet, metres
    carpet: float  # metres of the carpet over the tower's ground
    sides: tuple  # bearings of the middles of our tower's sides, rising
    farther: tuple  # metres each of them stands farther from the axis than the first


@dataclass(frozen=True)
class Paintwork:
    """The materials of a cab. The one named screens, and each monitor's, give light."""

    materials: dict  # base colour (hex) and roughness by name, in the order of the file
    monitor: tuple  # the same two for every monitor
    monitors: tuple  # their names, which end in the kind of picture they show: monitor_016_info
    pictured: tuple  # materials whose colour is their picture's, so that their vertex colour holds the shading alone


# ================================================================ places
def turn(frame, bearing):
    """A bearing as an angle in the plan, in radians anticlockwise from +X."""
    return math.radians(frame.axis - bearing)


def ray(frame, bearing, up):
    """The direction of a bearing and an angle over the horizon."""
    t, e = turn(frame, bearing), math.radians(up)
    return np.array([math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)])


def half_widths(frame, points):
    """For each point, a row with the half width of the outline that has the point on the line of a side, one for each side.

    The largest is that of the outline the point lies on. Near the axis its side is not always the one the point looks to.
    """
    turns = np.degrees(np.arctan2(points[:, 1], points[:, 0]))
    off = np.radians(frame.axis - turns[:, None] - np.array(frame.sides))
    return np.hypot(points[:, 0], points[:, 1])[:, None] * np.cos(off) - np.array(frame.farther)


def on_ring(frame, bearing, a, z):
    """A point of the outline with the half width a."""
    off = (bearing - np.array(frame.sides) + 180) % 360 - 180
    before = np.abs(off) < 90
    r = ((a + np.array(frame.farther))[before] / np.cos(np.radians(off[before]))).min()
    t = turn(frame, bearing)
    return np.array([r * math.cos(t), r * math.sin(t), z])


class Place:
    """Where a thing stands: a point, and the ways to the right, forward and up as rows, as somebody before it sees them."""

    def __init__(self, point, ways):
        self.point, self.ways = np.asarray(point, float), np.asarray(ways, float)

    def world(self, points):
        return np.asarray(points, float) @ self.ways + self.point

    def own(self, points):
        return (np.asarray(points, float) - self.point) @ self.ways.T


def facing(frame, point, bearing, up=0.0, roll=0.0):
    """The place of a thing that looks to a bearing, leans back by up and is rolled to the left, in degrees."""
    out = ray(frame, bearing, up)
    right = np.array([-math.sin(turn(frame, bearing)), math.cos(turn(frame, bearing)), 0.0])
    high, t = np.cross(out, right), math.radians(roll)
    return Place(point, [math.cos(t) * right + math.sin(t) * high, out, math.cos(t) * high - math.sin(t) * right])


def along(point, way):
    """The place of a thing whose forward runs along a way."""
    way = normalised(np.asarray(way, float))
    right = normalised(np.cross(way, (0.0, 1.0, 0.0) if abs(way[1]) < 0.9 else (1.0, 0.0, 0.0)))
    return Place(point, [right, way, np.cross(way, right)])


# ================================================================ triangles as arrays
class Soup:
    """Finished triangles: corners and normals (n, 3, 3), material name and paint (hex) of each, and its places in the texture (n, 3, 2)."""

    FIELDS = ("corners", "normals", "material", "paint", "uv")

    def __init__(self, corners, normals, material, paint, uv=None):
        self.corners, self.normals, self.material, self.paint = corners, normals, np.asarray(material), np.asarray(paint)
        self.uv = np.zeros((len(corners), 3, 2)) if uv is None else uv

    def __len__(self):
        return len(self.corners)

    def turned(self, degrees, centre, to):
        """A copy turned about a point of the plan, anticlockwise from above, which then stands at another, raised by its third number."""
        t = math.radians(degrees)
        turn = np.array([[math.cos(t), math.sin(t), 0], [-math.sin(t), math.cos(t), 0], [0, 0, 1]])
        return Soup((self.corners - [*centre, 0]) @ turn + to, self.normals @ turn, self.material, self.paint, self.uv)

    def placed(self, place):
        """A copy that stands in the room as a place says. Its axes run right, forward and up, so left becomes right and the corners swap."""
        order = [0, 2, 1]
        corners, normals = place.world(self.corners), self.normals @ place.ways
        return Soup(corners[:, order], normals[:, order], self.material, self.paint, self.uv[:, order])

    def only(self, wanted):
        return Soup(*(getattr(self, f)[wanted] for f in Soup.FIELDS))

    def looks(self):
        return np.char.add(np.char.add(self.material.astype(str), " "), self.paint.astype(str))


def join(soups):
    soups = list(soups)
    return Soup(*(np.concatenate([getattr(s, f) for s in soups]) for f in Soup.FIELDS))


class Parts:
    """The shapes of one thing in its own axes: right, forward and up. Each face is turned away from the middle of its shape.

    paint is that of the shapes whose function takes it from here.
    """

    def __init__(self, paint=None):
        self.corners, self.look, self.uv = [], [], []
        self.paint = paint

    def face(self, points, look, away, uv=None):
        """One flat convex face. away is a rough outward direction; uv gives a point's place in the texture, and then the face stays flat."""
        points = [np.asarray(p, float) for p in points]
        flat = sum(np.cross(points[i] - points[0], points[i + 1] - points[0]) for i in range(1, len(points) - 1))
        points = points[::-1] if flat @ np.asarray(away, float) < 0 else points
        for i in range(1, len(points) - 1):
            corner = [points[0], points[i], points[i + 1]]
            self.corners.append(corner)
            self.look.append(look)
            self.uv.append([uv(p) for p in corner] if uv else [(np.nan, np.nan)] * 3)

    def loft(self, rings, look, ends=(True, True), uv=None):
        """A closed shape through loops of points with the same number each. ends says which of its two ends are closed."""
        rings = [np.asarray(r, float) for r in rings]
        middle = np.concatenate(rings).mean(0)
        for one, two in pairwise(rings):
            for i in range(len(one)):
                j = (i + 1) % len(one)
                corner = [one[i], one[j], two[j], two[i]]
                self.face(corner, look, sum(corner) / 4 - (one.mean(0) + two.mean(0)) / 2, uv)
        for ring, wanted in zip((rings[0], rings[-1]), ends, strict=True):
            if wanted:
                self.face(ring, look, ring.mean(0) - middle, uv)

    def box(self, low, high, look, **more):
        """An upright block between two opposite corners."""
        (x0, y0, z0), (x1, y1, z1) = low, high
        plan = ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
        self.loft([[(x, y, z) for x, y in plan] for z in (z0, z1)], look, **more)

    def prism(self, outline, spot, ends, look):
        """An outline of any shape carried from one end to the other. spot(point, end) is where a point of it lies."""
        middle = np.mean([spot(p, e) for p in outline for e in ends], axis=0)
        wise = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, [*outline[1:], outline[0]], strict=True)) > 0
        origin, one, two = (np.array(spot(p, 0.0), float) for p in ((0, 0), (1, 0), (0, 1)))
        for a, b in zip(outline, [*outline[1:], outline[0]], strict=True):
            out = (b[1] - a[1]) * (one - origin) - (b[0] - a[0]) * (two - origin)
            self.face([spot(a, ends[0]), spot(b, ends[0]), spot(b, ends[1]), spot(a, ends[1])], look, out if wise else -out)
        for end in ends:
            points = [np.array(spot(p, end), float) for p in outline]
            for t in tessellate_polygon([[(p[0], p[1], 0.0) for p in outline]]):
                self.face([points[i] for i in t], look, sum(points) / len(points) - middle)

    def lathe(self, axle, rings, sides, look, ends=(False, True)):
        """A round shape about a forward axle: rings hold how far forward and how wide."""
        turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
        x, y, z = axle
        self.loft([[(x + r * math.cos(t), y + s, z + r * math.sin(t)) for t in turns] for s, r in rings], look, ends)

    def soup(self):
        """The shapes as finished triangles, still in their own axes."""
        corners, look, uv = np.array(self.corners, float), np.array(self.look), np.array(self.uv, float)
        spread = np.isfinite(uv[:, 0, 0])
        made = [finish(corners[~spread], look[~spread])] if (~spread).any() else []
        if spread.any():
            face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))[spread]
            names = [x.split() for x in look[spread]]
            made.append(Soup(corners[spread], np.repeat(face[:, None], 3, 1), [n[0] for n in names], [n[1] for n in names], uv[spread]))
        return join(made)


def plain(paint):
    return f"cab_plain {paint}"


def upright_face(size, before, look, uv):
    """A rectangle that looks forward."""
    x, z = size[0] / 2, size[1] / 2
    made = Parts()
    made.face([(-x, before, -z), (x, before, -z), (x, before, z), (-x, before, z)], look, (0, 1, 0), uv)
    return made.soup()


def from_solid(solid, material, paint):
    corners = np.array([[solid.points[i] for i in t[0]] for t in solid.triangles])
    normals = np.array([t[3] for t in solid.triangles])
    return Soup(corners, normals, [material] * len(corners), [paint] * len(corners))


def flat(points, material, paint, facing):
    """One flat convex face."""
    solid = Solid("face")
    solid.face(points, material, facing=facing)
    return from_solid(solid, material, paint)


def weld(corners, look):
    """The points and faces of a mesh in which corners of one paint that lie together are one. No face without area, none twice."""
    key = np.column_stack([np.round(corners.reshape(-1, 3) / GRAIN).astype(np.int64), np.repeat(look, 3)])
    _, first, ids = np.unique(key, axis=0, return_index=True, return_inverse=True)
    ids = ids.reshape(-1, 3)
    turned = np.array([np.roll(t, -int(t.argmin())) for t in ids])  # the same face starts at the same corner
    _, once = np.unique(turned, axis=0, return_index=True)
    points = corners.reshape(-1, 3)[first]
    wide = area(points[ids]) >= SLIVER
    keep = np.sort(once)
    keep = keep[wide[keep]]
    return points, ids[keep], look[keep]


def area(corners):
    return np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2


def finish(corners, looks, target=None):
    """Welds triangles look by look, cuts them down to a number where one is given, and shades them smooth between hard edges.

    A look is a material, a paint, and the word back for the lesser side of a sheet, which stays apart from its front.
    """
    names = sorted(set(looks))
    points, faces, look = weld(corners, np.array([names.index(x) for x in looks]))
    mesh = bpy.data.meshes.new("part")
    mesh.from_pydata(points.tolist(), [], faces.tolist())
    for _ in names:
        mesh.materials.append(None)
    mesh.polygons.foreach_set("material_index", look.astype("i"))
    if target and target < len(faces):
        print("CUT from", len(faces), "to", target)
        mesh = collapse(mesh, target / len(faces))
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.set_sharp_from_angle(angle=math.radians(HARD_EDGE))
    return read(mesh, names)


def collapse(mesh, ratio):
    item = bpy.data.objects.new("part", mesh)
    bpy.context.scene.collection.objects.link(item)
    cutter = item.modifiers.new("cut", "DECIMATE")
    cutter.ratio = ratio
    made = bpy.data.meshes.new_from_object(item.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(item)
    return made


def read(mesh, names):
    """The triangles of a mesh with their normals. A corner whose normal leans away from its face gets the face's own."""
    index = np.empty(len(mesh.loops), "i")
    mesh.loops.foreach_get("vertex_index", index)
    points = np.empty(3 * len(mesh.vertices), "f")
    mesh.vertices.foreach_get("co", points)
    corners = points.reshape(-1, 3)[index].reshape(-1, 3, 3).astype(float)
    normals = np.empty(3 * len(mesh.loops), "f")
    mesh.corner_normals.foreach_get("vector", normals)
    normals = normals.reshape(-1, 3, 3).astype(float)
    slot = np.empty(len(mesh.polygons), "i")
    mesh.polygons.foreach_get("material_index", slot)
    wide = area(corners) >= SLIVER
    corners, normals, slot = corners[wide], normals[wide], slot[wide]
    face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))
    away = np.einsum("ij,ikj->ik", face, normals) < 0.2
    normals = np.where(away[..., None], face[:, None], normals)
    look = np.array(names)[slot]
    return Soup(corners, normals, [x.split()[0] for x in look], [x.split()[1] for x in look])


# ================================================================ the author's parts
class Cut:
    """What an airport's cab_cut.py wrote.

    paint_of gives the material and the paint (hex) that stand for a picture's number, a colour, its transparency and the name of the group.
    """

    def __init__(self, path, paint_of):
        self.paint_of = paint_of
        self.data = dict(np.load(path))
        self.names = self.data.pop("names").tolist()

    def part(self, name, member=None, whole=None):
        """The corners of a group's triangles, or of one of its things, or of what of it is or is not kept whole, and the look of each."""
        mine = self.data["group"] == self.names.index(name)
        if member is not None:
            mine &= self.data["member"] == member
        if whole is not None:
            mine &= self.data["whole"] == whole
        rows = np.column_stack([self.data[f][mine] for f in ("picture", "colour", "alpha", "back")])
        kinds, which = np.unique(rows, axis=0, return_inverse=True)
        looks = [" ".join((*self.paint_of(int(k[0]), k[1:4], k[4], name), *["back"] * int(k[5]))) for k in kinds]
        return self.data["corners"][mine], np.array(looks)[which.ravel()]

    def pictured(self, name, picture):
        """Which triangles of a whole group carry one of DN's pictures."""
        return self.data["picture"][self.data["group"] == self.names.index(name)] == picture


def rounded(corners, looks, tolerance, times=2):
    """Splits the edges of a smooth shape that lie farther than a tolerance inside the curve they stand for, and moves the new points out to it.

    The curve through an edge leaves both of its ends square to the normals there. An edge is split alike on both of its sides.
    """
    for _ in range(times):
        _, ids = np.unique(np.round(corners.reshape(-1, 3) / GRAIN).astype(np.int64), axis=0, return_inverse=True)
        ids = ids.reshape(-1, 3)
        points, normals = np.zeros((ids.max() + 1, 3)), smooth_normals(corners, ids, np.char.endswith(looks, "back"))
        points[ids] = corners
        edges, which = np.unique(np.sort(np.stack([ids, np.roll(ids, -1, 1)], 2), 2).reshape(-1, 2), axis=0, return_inverse=True)
        way = points[edges[:, 1]] - points[edges[:, 0]]
        level = [way - (way * normals[e]).sum(1, keepdims=True) * normals[e] for e in edges.T]
        out = (level[0] - level[1]) / 8
        middle, split = points[edges].mean(1) + out, np.linalg.norm(out, axis=1) > tolerance
        parts = [split_triangle(c, middle[w], split[w]) for c, w in zip(corners, which.reshape(-1, 3), strict=True)]
        corners, looks = np.array([t for p in parts for t in p]), np.repeat(looks, [len(p) for p in parts])
    return corners, looks


def smooth_normals(corners, ids, back):
    """The normal of every point of a shape: that of its faces, each by its angle there. The back of a sheet hardly counts."""
    normals = np.zeros((ids.max() + 1, 3))
    face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])) * np.where(back, 1e-6, 1.0)[:, None]
    for k in range(3):
        one, two = (normalised(corners[:, (k + i) % 3] - corners[:, k]) for i in (1, 2))
        np.add.at(normals, ids[:, k], face * np.arccos(np.clip((one * two).sum(1), -1, 1))[:, None])
    return normalised(normals)


def split_triangle(corner, middle, split):
    """The two, three or four triangles a triangle falls into when some of its edges are split; edge k runs from corner k to the next."""
    a, b, c = corner
    count = split.sum()
    if count == 0:
        return [corner]
    if count == 3:
        p, q, r = middle
        return [(a, p, r), (p, b, q), (r, q, c), (p, q, r)]
    k = next(k for k in range(3) if split[k] and (count == 1 or split[(k + 1) % 3]))
    a, b, c = np.roll(corner, -k, axis=0)
    p, q = middle[k], middle[(k + 1) % 3]
    if count == 1:
        return [(a, p, c), (p, b, c)]
    rest = [(a, p, q), (a, q, c)] if np.linalg.norm(a - q) < np.linalg.norm(c - p) else [(a, p, c), (p, q, c)]
    return [(p, b, q), *rest]


def boxed(corners, low, high):
    """Which triangles lie wholly in an upright box."""
    return ((corners > np.array(low) - BOX_GRAIN) & (corners < np.array(high) + BOX_GRAIN)).all((1, 2))


def inside(corners, place, room):
    """Which triangles lie wholly in a room given in a place's own axes."""
    own = place.own(corners)
    return ((own > room[0]) & (own < room[1])).all((1, 2))


def halved(corners, looks, top, far):
    """Splits the long edges of desks, shelves and consoles, so that the shading has corners to lie on. Both faces at an edge split it alike.

    Only what lies under the height top, and nearer the axis than far, is split.
    """
    low = (corners[..., 2].max(1) < top) & (np.hypot(*corners.mean(1)[:, :2].T) < far) & np.char.startswith(looks, "cab_plain")
    mine, names = corners[low], looks[low]
    while True:
        ends = np.roll(mine, -1, 1)
        long = np.linalg.norm(ends - mine, axis=2) > LONG_EDGE
        if not long.any():
            return np.concatenate([corners[~low], mine]), np.concatenate([looks[~low], names])
        parts = [split_triangle(c, m, w) for c, m, w in zip(mine, (mine + ends) / 2, long, strict=True)]
        mine, names = np.array([t for p in parts for t in p]), np.repeat(names, [len(p) for p in parts])


def build_carpet(corners, paint):
    """The carpet as one level sheet, cut along a square grid. paint is that of its triangles, whose colour is their picture's."""
    points, faces, _ = weld(corners, np.zeros(len(corners), int))
    sheet = bmesh.new()
    made = [sheet.verts.new(p) for p in points.tolist()]
    for f in faces.tolist():
        sheet.faces.new([made[i] for i in f])
    bmesh.ops.dissolve_limit(sheet, angle_limit=0.01, verts=sheet.verts, edges=sheet.edges)
    for axis in (0, 1):
        normal = [float(axis == 0), float(axis == 1), 0.0]
        for step in range(-20, 21):
            every = [*sheet.verts, *sheet.edges, *sheet.faces]
            bmesh.ops.bisect_plane(sheet, geom=every, dist=GRAIN, plane_co=[step * CARPET_GRID * n for n in normal], plane_no=normal)
    on_grid = lambda e, axis: abs(e.verts[0].co[axis] - e.verts[1].co[axis]) < GRAIN and abs(e.verts[0].co[axis] / CARPET_GRID % 1 - 0.5) > 0.499
    loose = [e for e in sheet.edges if len(e.link_faces) == 2 and not on_grid(e, 0) and not on_grid(e, 1)]
    bmesh.ops.dissolve_edges(sheet, edges=loose, use_verts=False)
    straight = [v for v in sheet.verts if len(v.link_edges) == 2 and v.calc_edge_angle(math.pi) < 0.001]
    bmesh.ops.dissolve_verts(sheet, verts=straight)
    bmesh.ops.triangulate(sheet, faces=sheet.faces)
    found = np.array([[tuple(v.co) for v in f.verts] for f in sheet.faces]).reshape(-1, 3, 3)
    sheet.free()
    found = found[area(found) >= SLIVER]
    return Soup(found, np.tile([0.0, 0.0, 1.0], (len(found), 3, 1)), ["carpet"] * len(found), [paint] * len(found))


# ================================================================ what closes a room
def plates_round(hole, level, under, beyond, looks):
    """Four level faces round the hole a sink lies in, one along each side of it.

    hole holds its four corners in the plan, in order, and level its height. under is how far each plate reaches in under the sink's edge, in the
    order of the sides, and beyond how far all reach out under what is round the hole. looks are the material and the paint.
    """
    hole = [np.array([x, y, level]) for x, y in hole]
    for i, inner in enumerate(under):
        one, two = hole[i], hole[(i + 1) % 4]
        inward = normalised(hole[(i + 2) % 4] - two)
        corners = [one - beyond * inward, two - beyond * inward, two + inner * inward, one + inner * inward]
        yield flat(corners, *looks, (0, 0, 1))


def outline(frame, level):
    """The corners of a level, each between one side of the tower and the next. level holds how far a side that stands no farther out than the
    first is from the axis, how far each other one, and the height. The bearing of a corner changes with the distances, so none is written down."""
    long, short, z = level
    ways = np.array([ray(frame, side, 0)[:2] for side in frame.sides])
    far = np.where(np.array(frame.farther) > 0, short, long)
    both, off = np.stack([ways, np.roll(ways, -1, 0)], 1), np.stack([far, np.roll(far, -1)], 1)
    return np.column_stack([np.linalg.solve(both, off[..., None])[..., 0], np.full(len(frame.sides), z)])


def sill_ring(frame, section, bevel, paint, left_out):
    """One closed ring along the sides of the tower.

    section holds the levels of outline for its inner foot, outer foot, outer head and inner head, and bevel is that of the last, in metres.
    left_out is the bearing of a side, one of the frame's, to leave out for the proof that a gate finds the hole, or None.
    """
    *section, (long, short, z) = section
    section += [(long + bevel, short + bevel, z), (long, short, z - bevel)]
    rings = np.array([outline(frame, level) for level in section])
    made = []
    for k, side in enumerate(frame.sides):
        if side == left_out:
            continue
        start, end = rings[:, k - 1], rings[:, k]  # a corner lies between its side and the next
        count = max(1, round(np.linalg.norm(end[0] - start[0]) / SILL_PIECE))
        cuts = [start + (end - start) * i / count for i in range(count + 1)]
        for one, two in pairwise(cuts):
            middle = (one.mean(0) + two.mean(0)) / 2
            for i in range(len(section)):
                j = (i + 1) % len(section)
                face = np.array([one[i], two[i], two[j], one[j]])
                made.append(flat(face, "cab_plain", paint, face.mean(0) - middle))
    return join(made)


def corner_bearings(frame, a):
    """The bearings of the corners of the outline with the half width a."""
    ways = np.array([ray(frame, side, 0)[:2] for side in frame.sides])
    far = a + np.array(frame.farther)
    both, off = np.stack([ways, np.roll(ways, -1, 0)], 1), np.stack([far, np.roll(far, -1)], 1)
    x, y = np.linalg.solve(both, off[..., None])[..., 0].T
    return (frame.axis - np.degrees(np.arctan2(y, x))) % 360


def shelf_between(frames, section, bevel, paint, left_out):
    """One closed ring whose inner edge follows one outline and whose outer edge another, with a flat top.

    frames are that of the inner edge and that of the outer one, both with the same axis. section holds half width and height of its inner foot,
    outer foot, outer head and inner head, and bevel is that of the last, in metres. left_out is the bearing of a side of the outer frame, to
    leave out for the proof that a gate finds the hole, or None.
    """
    (inner, outer), (*section, (near, top)) = frames, section
    section = [*zip((inner, outer, outer), section, strict=True), (inner, (near + bevel, top)), (inner, (near, top - bevel))]
    turns = np.sort(np.concatenate([corner_bearings(inner, near), corner_bearings(outer, section[2][1][0])]))
    turns = turns[np.diff(turns, append=turns[0] + 360) > SAME_CORNER]
    rings = [[on_ring(frame, b, *level) for frame, level in section] for b in turns]
    made = []
    for k, (start, end) in enumerate(zip(rings, [*rings[1:], rings[0]], strict=True)):
        middle = turns[k] + ((turns[(k + 1) % len(turns)] - turns[k]) % 360) / 2
        nearest = min(outer.sides, key=lambda side, b=middle: abs((b - side + 180) % 360 - 180))
        if nearest == left_out:
            continue
        body = np.mean([*start, *end], axis=0)
        for i in range(len(start)):
            j = (i + 1) % len(start)
            face = np.array([start[i], end[i], end[j], start[j]])
            made.append(flat(face, "cab_plain", paint, face.mean(0) - body))
    return join(made)


def ceiling_and_strip(frame, edge, foot, paint):
    """A level face over the room, then a face for each side of the strip that falls from its edge to the glass head.

    edge and foot are the levels of outline for the edge of the ceiling and for where the strip ends.
    """
    edge, foot = outline(frame, edge), outline(frame, foot)
    yield flat(edge, "ceiling", paint, (0, 0, -1))
    for i in range(len(frame.sides)):
        yield flat([edge[i - 1], edge[i], foot[i], foot[i - 1]], "cab_plain", paint, (0, 0, -1))


# ================================================================ nothing floats
def joined_parts(corners):
    """The number of the part each triangle belongs to: pieces with common points, and pieces that touch or cross."""
    _, ids = np.unique(np.round(corners.reshape(-1, 3) / BOX_GRAIN * 3).astype(np.int64), axis=0, return_inverse=True)
    part = np.arange(ids.max() + 1)

    def top(i):
        while part[i] != i:
            part[i] = part[part[i]]
            i = part[i]
        return i

    ids = ids.reshape(-1, 3)
    for a, b, c in ids:
        part[top(a)] = top(b)
        part[top(b)] = top(c)
    tree = tree_of(corners)
    for one, two in tree.overlap(tree):
        part[top(ids[one, 0])] = top(ids[two, 0])
    for t, spot in ((t, s) for t, face in enumerate(corners) for s in (*face, *((face + np.roll(face, 1, 0)) / 2), face.mean(0))):
        for _, _, other, _ in tree.find_nearest_range(spot, JOINT):
            part[top(ids[t, 0])] = top(ids[other, 0])
    return np.unique([top(i) for i in ids[:, 0]], return_inverse=True)[1]


def tree_of(corners):
    return BVHTree.FromPolygons(corners.reshape(-1, 3).tolist(), np.arange(3 * len(corners)).reshape(-1, 3).tolist())


def without_crumbs(soup):
    """The triangles but for the scraps that the cut left hanging on their own."""
    part = joined_parts(soup.corners)
    return soup.only(np.bincount(part)[part] > CRUMB)


def pegs(soup):
    """A short peg from each part that touches nothing to what is nearest it, the smallest first, until all hold together."""
    part, made = joined_parts(soup.corners), []
    while part.max() > 0:
        smallest = np.bincount(part, minlength=1).argmin()
        mine = part == smallest
        faces, tree = soup.corners[mine], tree_of(soup.corners[~mine])
        spots = np.concatenate([faces.reshape(-1, 3), ((faces + np.roll(faces, 1, 1)) / 2).reshape(-1, 3), faces.mean(1)])
        hits = [tree.find_nearest(s) for s in spots]
        near = int(np.argmin([h[3] for h in hits]))
        one, two = spots[near], np.array(hits[near][0])
        part[mine] = part[~mine][hits[near][2]]
        part = np.unique(part, return_inverse=True)[1]
        made.append(peg(one, two, soup.paint[mine][0]))
    print("PEGS", len(made))
    return made


def peg(one, two, paint):
    """A square bar from one point to another and a little into what lies behind each."""
    gap = np.linalg.norm(two - one)
    half = min(PEG, 2 * gap) / 2
    made = Parts()
    made.box((-half, -half, -half), (half, gap + half, half), plain(paint))
    return made.soup().placed(along(one, two - one))


def build_with_handles(frame, cut, name, others, most):
    """A group of the cut with its handles, which hang before their panels, moved against them.

    others are the groups that may hold a panel besides, most is how many triangles the group is cut to.
    """
    corners, looks = cut.part(name)
    handle = np.char.startswith(looks, "cab_metal")
    panels = [corners[~handle], *(cut.part(other)[0] for other in others if other != name)]
    tree, moved = tree_of(np.concatenate(panels)), corners[handle]
    _, ids = np.unique(np.round(moved.reshape(-1, 3) / GRAIN).astype(np.int64), axis=0, return_inverse=True)
    part = shared_parts(ids.reshape(-1, 3))
    for p in np.unique(part):
        mine = part == p
        points = moved[mine].reshape(-1, 3)
        if np.ptp(points, axis=0).max() > HANDLE_LONG:
            continue
        side, gap = panel_behind(frame, tree, points)
        print("HANDLE on bearing", round(side), "stood off by", round(gap or 0.0, 4))
        moved[mine] += (0.0 if gap is None else gap + HANDLE_IN) * ray(frame, side, 0)
    corners[handle] = moved
    return finish(corners, looks, most)


def panel_behind(frame, tree, points):
    """The side on which the panel behind a handle stands, and how far off it is, or None where there is none within reach.

    The place alone does not tell the side: the corners of unequal sides do not lie halfway between them. So the side nearest by bearing is
    taken only where a face there looks back at the handle, else the second nearest.
    """
    x, y, _ = points.mean(0)
    bearing = frame.axis - math.degrees(math.atan2(y, x))
    near = sorted(frame.sides, key=lambda b: abs((bearing - b + 180) % 360 - 180))[:2]
    for side in near:
        way = ray(frame, side, 0)
        hits = [tree.ray_cast(spot, way, HANDLE_REACH) for spot in points]
        gaps = [gap for met, normal, _, gap in hits if met is not None and np.dot(normal, way) < -math.cos(math.radians(HANDLE_SQUARE))]
        if gaps:
            return side, min(gaps)
    return near[0], None


def shared_parts(ids):
    """The number of the part each triangle belongs to, by the numbers of its points."""
    part = np.arange(ids.max() + 1)
    while True:
        low = part[ids].min(1)
        before = part.copy()
        np.minimum.at(part, ids.ravel(), np.repeat(low, 3))
        part = part[part]
        if (part == before).all():
            return part[ids[:, 0]]


# ================================================================ paint, shading and the object
def to_hex(srgb):
    return "#" + "".join(f"{round(float(c) * 255):02X}" for c in np.clip(srgb, 0, 1))


def held(linear, chroma_most, light):
    """The same hue with its chroma and lightness brought within limits, as hex. light holds the least and the most L*."""
    to_xyz = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    white = np.array([0.9505, 1.0, 1.089])
    x = to_xyz @ np.asarray(linear, float) / white
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    least, most = light
    level, a, b = 116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])
    less = min(1.0, chroma_most / max(math.hypot(a, b), 1e-9))
    y = (min(max(level, least), most) + 16) / 116
    g = np.array([y + a * less / 500, y, y - b * less / 200])
    return to_hex(textures.to_srgb(np.linalg.solve(to_xyz, np.where(g > 0.2069, g**3, (g - 16 / 116) / 7.787) * white)))


def picture_of(material, paintwork):
    """The keywords for textures.material that lay its picture on a material, as colour or as light."""
    if material in paintwork.monitors:
        return {"glow_image": material.split("_")[2]}
    return {"glow_image": "screens"} if material == "screens" else {"base": material} if material in paintwork.pictured else {}


def laid(soup, tiles):
    """The same triangles with the places in the tiling pictures: across and along the way each surface runs.

    tiles holds by material how many metres its picture covers, across and along.
    """
    uv = soup.uv.copy()
    for material, size in tiles.items():
        mine = soup.material == material
        if not mine.any():
            continue
        corners = soup.corners[mine]
        face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))
        way = grain_of(corners) if material == "wood" else np.tile([0.0, 1.0, 0.0], (len(corners), 1))
        along = normalised(way - (way * face).sum(1, keepdims=True) * face)
        uv[mine] = np.stack([np.einsum("nij,nj->ni", corners, np.cross(along, face)), np.einsum("nij,nj->ni", corners, along)], 2) / size
    return Soup(soup.corners, soup.normals, soup.material, soup.paint, uv)


def grain_of(corners):
    """The way the grain runs on each face: along the longest of its edges that no other face shares, which is the edge of its board."""
    _, ids = np.unique(np.round(corners.reshape(-1, 3) / GRAIN).astype(np.int64), axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    _, which, count = np.unique(np.sort(np.stack([ids, np.roll(ids, -1, 1)], 2), 2).reshape(-1, 2), axis=0, return_inverse=True, return_counts=True)
    edges = np.roll(corners, -1, 1) - corners
    long = np.linalg.norm(edges, axis=2) * np.where(count[which.reshape(-1, 3)] == 1, 1000.0, 1.0)
    return normalised(edges[np.arange(len(corners)), long.argmax(1)])


def once(soup):
    """The same triangles without those that the cut has brought to the same place, by the places the file will hold."""
    held = np.round(soup.corners.astype("f4").reshape(-1, 3).astype(float) * 1e5).astype(np.int64)
    _, ids = np.unique(held, axis=0, return_inverse=True)
    turned = np.array([np.roll(t, -int(t.argmin())) for t in ids.reshape(-1, 3)])
    _, first = np.unique(turned, axis=0, return_index=True)
    first = np.sort(first)
    return soup.only(first)


def vertices(soup):
    """Corners that share place and normal are one vertex, so the file stores them once: where each comes first, and the vertex of every corner."""
    key = np.column_stack([np.round(soup.corners.reshape(-1, 3) * 1e5), np.round(soup.normals.reshape(-1, 3) * 1e3)]).astype(np.int64)
    _, first, ids = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return first, ids.ravel()


def corner_shading(soup, others, monitors):
    """How open the room is before every corner, from SHADE_LEAST to 1: the soft shade in corners and under desks, which the app does not draw.

    others are the corners of what stands about and is not shaded here. The screens and the materials named in monitors stay at 1.
    """
    first, ids = vertices(soup)
    way = soup.corners.mean(1, keepdims=True) - soup.corners
    part, most = SHADE_INWARD
    way *= np.minimum(part, most / np.maximum(np.linalg.norm(way, axis=2, keepdims=True), 1e-9))
    spots = np.stack([np.bincount(ids, (soup.corners + way)[..., a].ravel()) for a in range(3)], 1) / np.bincount(ids)[:, None]
    normals = normalised(soup.normals.reshape(-1, 3)[first])
    side = normalised(np.cross(normals, np.where(np.abs(normals[:, 2:]) < 0.9, [[0.0, 0.0, 1.0]], [[1.0, 0.0, 0.0]])))
    k = (np.arange(SHADE_RAYS) + 0.5) / SHADE_RAYS  # evenly over a half ball, more of them along the normal, as light counts
    turns = math.pi * (3 - math.sqrt(5)) * np.arange(SHADE_RAYS)
    rays = np.column_stack([np.sqrt(k) * np.cos(turns), np.sqrt(k) * np.sin(turns), np.sqrt(1 - k)])
    tree = tree_of(np.concatenate([soup.corners, others]))
    free = np.empty(len(first))
    for i, (spot, frame) in enumerate(zip(spots + SHADE_LIFT * normals, np.stack([side, np.cross(normals, side), normals], 1), strict=True)):
        free[i] = sum(tree.ray_cast(spot, ray_, SHADE_REACH)[0] is None for ray_ in rays @ frame) / SHADE_RAYS
    print("SHADED", len(first), "corners, the middle one", round(float(np.median(free)), 3))
    shade = (SHADE_LEAST + (1 - SHADE_LEAST) * free)[ids].reshape(-1, 3)
    shade[np.isin(soup.material, ("screens", *monitors))] = 1.0
    return shade


def to_object(name, soup, shading, images, paintwork):
    """One Blender object with a material slot for each material. Its vertex colour is the paint, darker by the shading of each corner."""
    mesh = bpy.data.meshes.new(name)
    n = len(soup)
    first, ids = vertices(soup)
    mesh.from_pydata(soup.corners.reshape(-1, 3)[first].tolist(), [], ids.reshape(-1, 3).tolist())
    used = [m for m in (*paintwork.materials, *paintwork.monitors) if (soup.material == m).any()]
    for m in used:
        pictures = {kind: images[picture] for kind, picture in picture_of(m, paintwork).items()}
        mesh.materials.append(textures.material(m, *paintwork.materials.get(m, paintwork.monitor), **pictures))
    mesh.polygons.foreach_set("material_index", [used.index(m) for m in soup.material])
    mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", soup.uv.astype("f").ravel())
    paints, which = np.unique(soup.paint, return_inverse=True)
    linear = np.array([textures.to_linear(textures.rgb(p)) for p in paints])[which]
    linear[np.isin(soup.material, (*paintwork.pictured, "screens", *paintwork.monitors))] = 1.0
    shade = mesh.color_attributes.new(name="Shade", type="FLOAT_COLOR", domain="CORNER")
    shade.data.foreach_set("color", np.dstack([linear[:, None] * shading[..., None], np.ones((n, 3))]).astype("f").ravel())
    mesh.color_attributes.active_color = shade
    mesh.polygons.foreach_set("use_smooth", [True] * n)
    mesh.normals_split_custom_set(normalised(soup.normals).reshape(-1, 3).tolist())
    made = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(made)
    return made
