"""Collects faces with their own normals, UVs and shade, and turns them into one Blender mesh.

A scenery model is a set of closed shapes. Build each shape as a Solid, so its
corners are welded together and it can be tested for holes, then join the solids
into one object: every material on every object costs the app a separate draw.
"""

import bpy
import numpy as np
from mathutils.geometry import delaunay_2d_cdt

WELD = 1e-4  # metres: corners closer than this are the same corner


def normalised(vectors):
    vectors = np.asarray(vectors, float)
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), 1e-12)


class Solid:
    """One closed shape. Corners of a face run anticlockwise as seen from outside."""

    def __init__(self, name):
        self.name = name
        self.points = []
        self.triangles = []  # (three point ids, material, uvs, normals, shades)
        self._cells = {}

    def _point(self, p):
        """The id of the corner at p, reusing one that is already there."""
        cell = tuple(int(np.floor(x / WELD)) for x in p)
        for dx in (0, -1, 1):
            for dy in (0, -1, 1):
                for dz in (0, -1, 1):
                    for i in self._cells.get((cell[0] + dx, cell[1] + dy, cell[2] + dz), ()):
                        if np.linalg.norm(self.points[i] - p) < WELD:
                            return i
        self.points.append(np.array(p, float))
        self._cells.setdefault(cell, []).append(len(self.points) - 1)
        return len(self.points) - 1

    def face(self, points, material, uvs=None, normals=None, shade=1.0, facing=None):
        """Adds a convex face. Without normals it is flat; shade multiplies its colour.

        facing is a rough outward direction: corners listed the wrong way round are turned.
        """
        n = len(points)
        points = [np.asarray(p, float) for p in points]
        uvs = [(0.5, 0.5)] * n if uvs is None else list(uvs)
        shades = [shade] * n if np.isscalar(shade) else list(shade)
        flat = sum(np.cross(points[i] - points[0], points[i + 1] - points[0]) for i in range(1, n - 1))
        if facing is not None and flat @ np.asarray(facing) < 0:
            points, uvs, shades, flat = points[::-1], uvs[::-1], shades[::-1], -flat
            normals = None if normals is None else list(normals)[::-1]
        if normals is None:
            normals = [normalised(flat)] * n
        ids = [self._point(p) for p in points]
        keep = [i for i in range(n) if ids[i] != ids[i - 1]]
        if len(keep) < 3:
            return
        # A quad is split along its shorter diagonal.
        if len(keep) == 4 and np.linalg.norm(points[keep[0]] - points[keep[2]]) > np.linalg.norm(points[keep[1]] - points[keep[3]]):
            keep = keep[1:] + keep[:1]
        for i in range(1, len(keep) - 1):
            corner = (keep[0], keep[i], keep[i + 1])
            if len({ids[c] for c in corner}) == 3:
                self.triangles.append(
                    (
                        [ids[c] for c in corner],
                        material,
                        [uvs[c] for c in corner],
                        [normals[c] for c in corner],
                        [shades[c] for c in corner],
                    )
                )

    def strip(self, left, right, material, facing, uv=None, normals=None, shade=None):
        """Joins two lines of points that need not have the same number of points.

        Both run the same way. uv and shade are functions of a point; normals is one
        direction for the whole strip.
        """
        uv = uv or (lambda p: (0.5, 0.5))
        shade = shade or (lambda p: 1.0)
        a, b = [np.asarray(p, float) for p in left], [np.asarray(p, float) for p in right]
        i = j = 0
        while i < len(a) - 1 or j < len(b) - 1:
            along_a = j == len(b) - 1 or (i < len(a) - 1 and np.linalg.norm(a[i + 1] - b[j]) <= np.linalg.norm(a[i] - b[j + 1]))
            corner = [a[i], b[j], a[i + 1]] if along_a else [a[i], b[j], b[j + 1]]
            i, j = (i + 1, j) if along_a else (i, j + 1)
            bent = None if normals is None else [normals] * 3
            self.face(corner, material, [uv(p) for p in corner], bent, [shade(p) for p in corner], facing)

    def flat(self, outline, height, material, holes=(), loose=(), up=True, uv=None, shade=None):
        """Fills an outline seen from above. height is a function of x and y.

        holes are outlines left open; loose are extra points inside, where shade changes.
        """
        uv = uv or (lambda p: (0.5, 0.5))
        shade = shade or (lambda p: 1.0)
        points, edges = [], []
        for loop in [outline, *holes]:
            start = len(points)
            points += [tuple(p[:2]) for p in loop]
            edges += [(start + i, start + (i + 1) % len(loop)) for i in range(len(loop))]
        points += [tuple(p[:2]) for p in loose]
        found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
        for face in faces:
            corner = np.array([found[i] for i in face])
            middle = corner.mean(axis=0)
            if not inside(middle, outline) or any(inside(middle, hole) for hole in holes):
                continue
            area = np.cross(np.append(corner[1] - corner[0], 0), np.append(corner[2] - corner[0], 0))[2]
            if (area > 0) != up:
                corner = corner[::-1]
            corner = [np.array([x, y, height(x, y)]) for x, y in corner]
            self.face(corner, material, [uv(p) for p in corner], None, [shade(p) for p in corner])


def inside(point, outline):
    """Whether a point lies inside an outline, both seen from above."""
    x, y = point[0], point[1]
    ring = np.asarray([p[:2] for p in outline], float)
    after = np.roll(ring, -1, axis=0)
    crosses = (ring[:, 1] > y) != (after[:, 1] > y)
    if not crosses.any():
        return False
    a, b = ring[crosses], after[crosses]
    return bool(np.count_nonzero(x < a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])) % 2)


def prism(name, base, top, material, shade=1.0, uvs=None):
    """A closed shape between two loops with the same number of points, both anticlockwise from above."""
    solid = Solid(name)
    n = len(base)
    for i in range(n):
        j = (i + 1) % n
        solid.face([base[i], base[j], top[j], top[i]], material, uvs, None, shade)
    solid.face(list(top), material, None, None, shade)
    solid.face(list(base)[::-1], material, None, None, shade)
    return solid


def ball(name, centre, radius, material, around=12, rows=6):
    """A closed, smooth sphere."""
    solid = Solid(name)
    centre = np.asarray(centre, float)

    def at(row, turn):
        polar, angle = np.pi * row / rows, 2 * np.pi * turn / around
        return np.array([np.sin(polar) * np.cos(angle), np.sin(polar) * np.sin(angle), np.cos(polar)])

    for row in range(rows):
        for turn in range(around):
            normals = [at(row + 1, turn), at(row + 1, turn + 1), at(row, turn + 1), at(row, turn)]
            solid.face([centre + radius * n for n in normals], material, None, normals)
    return solid


def to_object(name, solids, materials):
    """Joins solids into one Blender object. materials maps the names used in the faces."""
    used = [key for key in materials if any(t[1] == key for s in solids for t in s.triangles)]
    points, faces, slots, uvs, normals, shades = [], [], [], [], [], []
    for solid in solids:
        start = len(points)
        points += solid.points
        for ids, material, uv, normal, shade in solid.triangles:
            faces.append([start + i for i in ids])
            slots.append(used.index(material))
            uvs += uv
            normals += normal
            shades += shade
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in points], [], faces)
    for key in used:
        mesh.materials.append(materials[key])
    mesh.polygons.foreach_set("material_index", slots)
    mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", np.asarray(uvs, "f").ravel())
    colour = mesh.color_attributes.new(name="Shade", type="FLOAT_COLOR", domain="CORNER")
    shades = np.asarray(shades, "f")
    colour.data.foreach_set("color", np.column_stack([shades, shades, shades, np.ones_like(shades)]).ravel())
    mesh.color_attributes.active_color = colour
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mesh.normals_split_custom_set([tuple(n) for n in normalised(normals)])
    mesh.update()
    built = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(built)
    return built
