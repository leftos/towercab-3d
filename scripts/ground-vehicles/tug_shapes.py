"""Closed shapes for small vehicles: plates, lofts, lathed parts, rods and grids, cut into and joined to one another.

A Part is one closed Blender mesh whose faces each remember their Look, the paint they carry. Grooves, arches, windows
and louvres are cut out of a Part with Blender's own Boolean, and what is cut takes the paint of the cutter. finished()
turns a Part into the Solid that the shared export takes.

In Blender 5.3 np.asarray of a vector looks into Blender's own memory, which bm.free() gives back: copy with np.array.
"""

import math
from itertools import pairwise
from typing import NamedTuple

import bmesh
import bpy
import numpy as np
from common.mesh import Solid
from common.textures import rgb, to_linear

MARK = "look"  # the face attribute that holds the number of a Look
CREASE = 50  # degrees: two faces that meet at less are shaded as one curve
X, Y, Z = np.eye(3)


class Look(NamedTuple):
    """What a face looks like: its material, its paint as a linear colour, and whether the soft darkening touches it."""

    material: str
    paint: tuple = (1.0, 1.0, 1.0)
    soft: bool = True


LOOKS = []


def mark_of(look):
    """The number under which a Look is kept on a face."""
    if look not in LOOKS:
        LOOKS.append(look)
    return LOOKS.index(look)


def painted(hex_colour, soft=True):
    return Look("body", tuple(to_linear(rgb(hex_colour))), soft)


class Plane(NamedTuple):
    """A drawing board in space: its zero, its two directions, and the direction that stands up from it."""

    zero: np.ndarray
    u: np.ndarray
    v: np.ndarray
    out: np.ndarray

    def at(self, u, v, out=0.0):
        return self.zero + u * self.u + v * self.v + out * self.out


NOWHERE = np.zeros(3)
SIDE = Plane(NOWHERE, X, Z, Y)  # drawn in x and height, standing up along y
END = Plane(NOWHERE, Y, Z, X)  # drawn in y and height, standing up along x
TOP = Plane(NOWHERE, X, Y, Z)  # drawn from above


def leaning(low, high, out):
    """The board of a leaning pane: u runs along y, v from the point low (x, height) to the point high."""
    a, b = np.array([low[0], 0, low[1]], float), np.array([high[0], 0, high[1]], float)
    v = (b - a) / np.linalg.norm(b - a)
    across = np.cross(Y, v)
    return Plane(a, Y, v, across if across @ np.asarray(out, float) > 0 else -across)


# ================================================================ outlines
def area_of(outline):
    p = np.asarray(outline, float)
    q = np.roll(p, -1, axis=0)
    return float((p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]).sum() / 2)


def grown(outline, by):
    """An outline with every side moved outward by the same distance, or inward where by is under 0."""
    p = np.asarray(outline, float)
    along = np.roll(p, -1, axis=0) - p
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    out = np.column_stack([along[:, 1], -along[:, 0]]) * (1 if area_of(p) > 0 else -1)
    before = np.roll(out, 1, axis=0)
    return p + by * (before + out) / (1 + (before * out).sum(1, keepdims=True))


def rounded(corners, radius, steps=4):
    """An outline with round corners. radius is one number, or one for each corner; 0 leaves a corner sharp."""
    points = [np.array(c, float) for c in corners]
    radii = [radius] * len(points) if np.isscalar(radius) else radius
    found = []
    for i, (here, r) in enumerate(zip(points, radii, strict=True)):
        if not r:
            found.append(here)
            continue
        a, b = points[i - 1] - here, points[(i + 1) % len(points)] - here
        a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
        half = math.acos(np.clip(a @ b, -1, 1)) / 2
        reach, middle = r / math.tan(half), here + (a + b) / np.linalg.norm(a + b) * r / math.sin(half)
        start, end = here + reach * a - middle, here + reach * b - middle
        turn = math.pi - 2 * half
        for k in range(steps + 1):
            part = k / steps
            found.append(middle + (math.sin((1 - part) * turn) * start + math.sin(part * turn) * end) / math.sin(turn))
    return found


def rect(u, v, radius=0.0, steps=3):
    corners = [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]
    return rounded(corners, radius, steps) if radius else corners


def cut_rect(u, v, cut):
    """A rectangle with its corners cut off at 45 degrees."""
    (a, b), (c, d) = u, v
    return [(a + cut, c), (b - cut, c), (b, c + cut), (b, d - cut), (b - cut, d), (a + cut, d), (a, d - cut), (a, c + cut)]


def circle(middle, radius, count=16, start=0.0):
    turns = np.radians(start) + 2 * np.pi * np.arange(count) / count
    return [(middle[0] + radius * math.cos(a), middle[1] + radius * math.sin(a)) for a in turns]


def smooth(line, count):
    """A smooth curve through points that run along the first axis, as so many strips."""
    p = np.asarray(line, float)
    slope = np.gradient(p[:, 1], p[:, 0])
    slope[0], slope[-1] = (p[1, 1] - p[0, 1]) / (p[1, 0] - p[0, 0]), (p[-1, 1] - p[-2, 1]) / (p[-1, 0] - p[-2, 0])
    found = []
    for x in np.linspace(p[0, 0], p[-1, 0], count + 1):
        i = min(int(np.searchsorted(p[:, 0], x, "right")) - 1, len(p) - 2)
        h = p[i + 1, 0] - p[i, 0]
        s = (x - p[i, 0]) / h
        a, b, c, d = 2 * s**3 - 3 * s**2 + 1, s**3 - 2 * s**2 + s, 3 * s**2 - 2 * s**3, s**3 - s**2
        found.append((x, a * p[i, 1] + b * h * slope[i] + c * p[i + 1, 1] + d * h * slope[i + 1]))
    return found


def height_on(line):
    """The height along a line of points, as a function."""
    xs, zs = zip(*line, strict=True)
    return lambda x: float(np.interp(x, xs, zs))


# ================================================================ parts
class Part:
    """A closed shape, or a flat pane where pane is set."""

    def __init__(self, name, mesh, *, pane=False, crease=CREASE, shade=None):
        self.name, self.mesh, self.pane, self.crease, self.shade = name, mesh, pane, crease, shade


def part(name, points, faces, looks, *, pane=False, crease=CREASE):
    """A Part from points, faces as lists of their numbers, and one Look for all faces or one for each."""
    looks = [looks] * len(faces) if isinstance(looks, Look) else looks
    bm = bmesh.new()
    layer = bm.faces.layers.int.new(MARK)
    corners = [bm.verts.new(p) for p in points]
    for ids, look in zip(faces, looks, strict=True):
        bm.faces.new([corners[i] for i in ids])[layer] = mark_of(look)
    if not pane:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bm.calc_volume(signed=True) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return Part(name, mesh_from(bm, name), pane=pane, crease=crease)


def mesh_from(bm, name):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def opened(what):
    bm = bmesh.new()
    bm.from_mesh(what.mesh)
    return bm, bm.faces.layers.int[MARK]


def lofted(name, rings, looks, *, closed=False, caps=True, crease=CREASE):
    """Joins rings of as many points each. looks is one Look, or one for each row and then for both caps."""
    count, rows = len(rings[0]), len(rings) if closed else len(rings) - 1
    points = [p for ring in rings for p in ring]
    faces, paints = [], []
    looks = [looks] * (rows + 2) if isinstance(looks, Look) else [*looks, *[looks[-1]] * (rows + 2 - len(looks))]
    for k in range(rows):
        a, b = k * count, (k + 1) % len(rings) * count
        faces += [(a + i, a + (i + 1) % count, b + (i + 1) % count, b + i) for i in range(count)]
        paints += [looks[k]] * count
    if caps and not closed:
        faces += [tuple(range(count)), tuple(range((len(rings) - 1) * count, len(rings) * count))]
        paints += [looks[rows], looks[rows + 1]]
    return part(name, points, faces, paints, crease=crease)


def rims(depth, bevel, steps):
    """How far in, and how far up, each ring of a plate lies."""
    (low, high), (b0, b1) = depth, bevel
    turns = [math.pi / 2 * k / steps for k in range(steps + 1)]
    foot = [(b0 * (1 - math.sin(a)), low + b0 * (1 - math.cos(a))) for a in turns] if b0 else [(0, low)]
    head = [(b1 * (1 - math.cos(a)), high - b1 * (1 - math.sin(a))) for a in turns] if b1 else [(0, high)]
    return foot + head


def plate(name, outline, board, depth, look, *, bevel=0.0, steps=1, crease=CREASE):
    """An outline drawn on a board and pushed up from depth[0] to depth[1]. bevel eases the edges of both faces, or (low, high) of each."""
    bevel = (bevel, bevel) if np.isscalar(bevel) else bevel
    rings = [[board.at(u, v, up) for u, v in grown(outline, -inward)] for inward, up in rims(depth, bevel, steps)]
    return lofted(name, rings, look, crease=crease)


def frame(name, outline, width, board, depth, look, *, chamfer=0.0):
    """A flat ring of a plate, so wide, inside an outline."""
    inner = grown(outline, -width)
    low, high = depth
    rings = [(outline, low), (outline, high - chamfer), (grown(outline, -chamfer), high), (inner, high), (inner, low)]
    rings = rings if chamfer else [rings[0], (outline, high), *rings[3:]]
    return lofted(name, [[board.at(u, v, up) for u, v in ring] for ring, up in rings], look, closed=True)


def box(name, x, y, z, look, *, bevel=0.0, corner=0.0):
    """A block between two x, two y and two heights. corner cuts its upright edges, bevel its level ones."""
    outline = cut_rect(x, y, corner) if corner else rect(x, y)
    return plate(name, outline, TOP, z, look, bevel=bevel)


def lathed(name, centre, axis, profile, looks, *, count=32, closed=False, crease=CREASE):
    """A round shape about an axis. profile holds a place along the axis and a radius; looks has one for each step, or is one for all."""
    centre, axis = np.asarray(centre, float), np.asarray(axis, float)
    one = X if abs(axis[2]) > 0.9 else Z
    two = np.cross(axis, one)
    turns = 2 * np.pi * np.arange(count) / count
    rings = [[centre + a * axis + r * (math.cos(t) * one + math.sin(t) * two) for t in turns] for a, r in profile]
    return lofted(name, rings, looks, closed=closed, crease=crease)


def rod(name, path, radius, look, *, sides=8):
    """A round bar along a line of points, with closed ends."""
    path = [np.asarray(p, float) for p in path]
    ways = [(b - a) / np.linalg.norm(b - a) for a, b in pairwise(path)]
    start = np.eye(3)[np.abs(ways[0]).argmin()]
    one = np.cross(ways[0], start)
    rings = []
    for i, centre in enumerate(path):
        along = ways[max(i - 1, 0)] + ways[min(i, len(ways) - 1)]
        along /= np.linalg.norm(along)
        one = one - (one @ along) * along
        one /= np.linalg.norm(one)
        two = np.cross(along, one)
        turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
        rings.append([centre + radius * (math.cos(a) * one + math.sin(a) * two) for a in turns])
    return lofted(name, rings, look, crease=max(CREASE, 360 / sides + 1))


def bent(corners, radius, steps=3):
    """A line of points in space whose bends are rounded."""
    points = [np.asarray(p, float) for p in corners]
    found = [points[0]]
    for before, here, after in zip(points, points[1:], points[2:], strict=False):
        a, b = here + radius * unit(before - here), here + radius * unit(after - here)
        found += [(1 - s) ** 2 * a + 2 * s * (1 - s) * here + s * s * b for s in np.linspace(0, 1, steps + 1)]
    return [*found, points[-1]]


def unit(way):
    return way / np.linalg.norm(way)


def pane(name, outline, board, up, look):
    """One flat face that looks out from its board."""
    points = [board.at(u, v, up) for u, v in outline]
    turn = sum(np.cross(points[i] - points[0], points[i + 1] - points[0]) for i in range(1, len(points) - 1))
    points = points if turn @ board.out > 0 else points[::-1]
    return part(name, points, [tuple(range(len(points)))], look, pane=True)


def mirrored(what):
    """The same part on the other side."""
    bm, _ = opened(what)
    for corner in bm.verts:
        corner.co.y = -corner.co.y
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return Part(what.name, mesh_from(bm, what.name), pane=what.pane, crease=what.crease, shade=what.shade)


def both(*parts):
    """Parts of one side, and their mirror images."""
    return [made for what in parts for made in (what, mirrored(what))]


# ================================================================ cutting and joining
def combined(what, others, operation):
    scene = bpy.context.scene.collection
    base = bpy.data.objects.new(what.name, what.mesh)
    tools = [bpy.data.objects.new(o.name, o.mesh) for o in others]
    for item in (base, *tools):
        scene.objects.link(item)
    for tool in tools:
        step = base.modifiers.new(tool.name, "BOOLEAN")
        step.operation, step.object, step.solver = operation, tool, "MANIFOLD"
    ready = base.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = bpy.data.meshes.new_from_object(ready)
    for item in (base, *tools):
        bpy.data.objects.remove(item)
    if not mesh.polygons:
        raise ValueError(f"nothing is left of {what.name}")
    if MARK not in mesh.attributes:
        raise ValueError(f"the paints of {what.name} were lost in cutting")
    return Part(what.name, mesh, crease=what.crease, shade=what.shade)


def cut(what, *tools):
    return combined(what, tools, "DIFFERENCE")


def joined(what, *others):
    return combined(what, others, "UNION")


# ================================================================ paint on a part's own surface
def repaint(what, planes, look_at, facing=None):
    """Splits the faces along planes, then paints each anew. look_at takes the middle of a face and returns a Look, or None to leave it.

    planes are pairs of a point and a direction. facing is the direction of the faces that are touched; without it all are.
    """
    bm, layer = opened(what)
    way = None if facing is None else np.asarray(facing, float)
    chosen = lambda: [f for f in bm.faces if way is None or np.array(f.normal) @ way > 0.99]
    for place, direction in planes:
        own = chosen()
        pieces = {*own, *(e for f in own for e in f.edges), *(v for f in own for v in f.verts)}
        bmesh.ops.bisect_plane(bm, geom=list(pieces), plane_co=place, plane_no=direction, dist=1e-6)
    for face in chosen():
        look = look_at(np.array(face.calc_center_median_weighted()))
        if look:
            face[layer] = mark_of(look)
    what.mesh = mesh_from(bm, what.name)
    return what


def striped(what, facing, along, looks, *, wide=0.18, within=None):
    """Stripes at 45 degrees on the faces that look one way. along is the level direction in them, stripes are wide along it.

    looks are the stripe's and the ground's. within is a function of a place: outside it the faces stay as they are.
    """
    bm, _ = opened(what)
    own = [np.array(v.co) for f in bm.faces if np.array(f.normal) @ np.asarray(facing, float) > 0.99 for v in f.verts]
    bm.free()
    slant = np.asarray(along, float) + Z
    spots = np.array(own) @ slant
    first, last = math.floor(spots.min() / wide), math.ceil(spots.max() / wide)
    planes = [(k * wide * slant / (slant @ slant), slant) for k in range(first, last + 1)]
    paint = lambda p: looks[math.floor(p @ slant / wide) % 2] if within is None or within(p) else None
    return repaint(what, planes, paint, facing)


# ================================================================ handing over
def tidy(bm):
    """Takes out what cutting leaves behind: double corners, slivers, and lines across a flat face."""
    layer = bm.faces.layers.int[MARK]
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    idle = [e for e in bm.edges if len(e.link_faces) == 2 and flat_and_alike(e, layer)]
    bmesh.ops.dissolve_edges(bm, edges=idle, use_verts=False, use_face_split=False)
    idle = [v for v in bm.verts if len(v.link_edges) == 2 and straight(v)]
    bmesh.ops.dissolve_verts(bm, verts=idle)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")


def flat_and_alike(edge, layer):
    one, two = edge.link_faces
    return one[layer] == two[layer] and one.normal.dot(two.normal) > 1 - 1e-7


def straight(corner):
    a, b = (np.array(e.other_vert(corner).co - corner.co) for e in corner.link_edges)
    return unit(a) @ unit(b) < -1 + 1e-9


def corner_normal(face, corner, limit):
    """The direction in which light meets a corner: that of all faces round it that are part of the same curve, the large ones first."""
    total = np.zeros(3)
    for other in corner.link_faces:
        if other.normal.dot(face.normal) > limit:
            total += other.calc_area() * np.array(other.normal)
    way = unit(total)
    return way if way @ np.array(face.normal) > 0.2 else np.array(face.normal)


def finished(what):
    """The Solid that the shared export takes, with its shades in the paint."""
    bm, layer = opened(what)
    if what.pane:
        bmesh.ops.triangulate(bm, faces=bm.faces)
    else:
        tidy(bm)
    limit = math.cos(math.radians(what.crease))
    solid = Solid(what.name)
    bm.verts.index_update()
    solid.points = [np.array(v.co) for v in bm.verts]
    for face in bm.faces:
        look = LOOKS[face[layer]]
        shade = what.shade if look.soft and what.shade else lambda p, n: 1.0
        normals = [corner_normal(face, v, limit) for v in face.verts]
        tones = [np.array(look.paint) * shade(np.array(v.co), np.array(face.normal)) for v in face.verts]
        solid.triangles.append(([v.index for v in face.verts], look.material, [(0.5, 0.5)] * 3, normals, tones))
    bm.free()
    return solid
