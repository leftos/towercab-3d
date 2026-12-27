"""Collects faces with their own normals, UVs and shade, and turns them into one Blender mesh.

A scenery model is a set of closed shapes. Build each shape as a Solid, so its
corners are welded together and it can be tested for holes, then join the solids
into one object: every material on every object costs the app a separate draw.
"""

from itertools import pairwise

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
        """Adds a convex face. Without normals it is flat; shade multiplies its colour: one number, or one
        for each corner, which may itself be a tint (linear red, green, blue).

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


def inset(outline, depth):
    """An outline (anticlockwise from above) moved in by the same distance on every side."""
    ring = np.asarray([p[:2] for p in outline], float)
    along = normalised(np.roll(ring, -1, axis=0) - ring)
    out = np.column_stack([along[:, 1], -along[:, 0]])
    before = np.roll(out, 1, axis=0)
    return [tuple(p) for p in ring - depth * (before + out) / (1 + (before * out).sum(1, keepdims=True))]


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


GROUND_ROWS = (0.0, 0.15, 0.30, 1.40)  # heights where the darkening at the ground changes


def ground_shade(z):
    """Contact darkening at the ground, as the OSM walls have it (look guide, section 8)."""
    return (0.84 + 0.16 * min(max(z / 1.4, 0), 1)) * (0.7 if z < 0.2 else 1.0)


def extrude(name, outline, low, high, side, top=None, bottom=None, rows=(), uv=None, shade=None, swatch=None, top_shade=1.0):
    """A closed block over an outline (anticlockwise from above), with walls, a top and an underside.

    high is a height or a function of x and y; rows are heights to cut the walls at. uv(p, middle, out)
    and shade(p, middle, out) serve the walls, where out is the wall's outward direction. swatch gives
    a plain spot of the texture for each material. A block that starts below ground is darkened at its foot.
    """
    solid, swatch = Solid(name), swatch or {}
    height = high if callable(high) else lambda x, y: high
    rows = sorted({low, *rows, *(z for z in GROUND_ROWS if low < 0)})
    outline = [np.asarray(p[:2], float) for p in outline]
    for a, b in zip(outline, outline[1:] + outline[:1]):
        out = normalised(np.array([b[1] - a[1], a[0] - b[0], 0.0]))
        lines = [[(*p, z) for z in rows] + [(*p, height(*p))] for p in (a, b)]
        for r in range(len(rows)):
            corner = [np.array(c) for c in (lines[0][r], lines[1][r], lines[1][r + 1], lines[0][r + 1])]
            middle = sum(corner) / 4
            tones = [(shade(p, middle, out) if shade else 1.0) * (ground_shade(p[2]) if low < 0 else 1.0) for p in corner]
            solid.face(corner, side, [uv(p, middle, out) if uv else swatch.get(side, (0.5, 0.5)) for p in corner], None, tones)
    top, bottom = top or side, bottom or side
    solid.flat(outline, height, top, uv=lambda p: swatch.get(top, (0.5, 0.5)), shade=lambda p: top_shade)
    solid.flat(outline, lambda x, y: low, bottom, up=False, uv=lambda p: swatch.get(bottom, (0.5, 0.5)))
    return solid


def relief(solid, path, levels, look, swatch):
    """Walls round a closed path (anticlockwise from above) whose cells are sunk by different depths.

    A cell lies between two points of the path and two levels. look(middle) gives its depth, material,
    uv(p, side) with side 0 or 1 along the path, and shade(p); or None for a cell the caller closes itself.
    The steps between cells take the material of the cell in front. Returns the lowest and highest
    outlines, for closing the shape.
    """
    path = [np.asarray(p[:2], float) for p in path]
    n = len(path)
    along = [normalised(path[(i + 1) % n] - path[i]) for i in range(n)]
    outward = [np.array([t[1], -t[0]]) for t in along]
    inward = [-(outward[i - 1] + outward[i]) / (1 + outward[i - 1] @ outward[i]) for i in range(n)]

    def at(i, depth, z):
        return np.append(path[i % n] + depth * inward[i % n], z)

    cells = {}
    for c in range(n):
        for r, (z0, z1) in enumerate(zip(levels, levels[1:])):
            found = look(np.append((path[c] + path[(c + 1) % n]) / 2, (z0 + z1) / 2))
            if found:
                cells[c, r] = found

    def stack(i, j, low, high):
        around = [cells[key][0] for key in ((c % n, r) for c in (i - 1, i) for r in (j - 1, j)) if key in cells]
        return sorted({d for d in around if low <= d <= high})

    def step(i0, j0, i1, j1, one, two, towards):
        """The wall between two cells along one grid line. towards points from cell one to cell two."""
        if one not in cells or two not in cells or cells[one][0] == cells[two][0]:
            return
        front, deep = sorted((one, two), key=lambda key: cells[key][0])
        low, high = cells[front][0], cells[deep][0]
        ends = [[at(i, d, levels[j]) for d in stack(i, j, low, high)] for i, j in ((i0, j0), (i1, j1))]
        facing = np.asarray(towards) * (1 if deep == two else -1)
        material = cells[front][1]
        tone = 0.8 if facing[2] < -0.5 else 0.95
        solid.strip(*ends, material, facing, uv=lambda p: swatch.get(material, (0.5, 0.5)), shade=lambda p: tone * cells[front][3](p))

    for c in range(n):
        for r in range(len(levels) - 1):
            if (c, r) in cells:
                depth, material, uv, shade = cells[c, r]
                spots = [(c, r, 0), (c + 1, r, 1), (c + 1, r + 1, 1), (c, r + 1, 0)]
                corner = [at(i, depth, levels[j]) for i, j, _ in spots]
                solid.face(corner, material, [uv(p, s[2]) for p, s in zip(corner, spots)], None, [shade(p) for p in corner])
            step(c, r, c, r + 1, ((c - 1) % n, r), (c, r), np.append(along[c], 0))
            step(c, r + 1, c + 1, r + 1, (c, r), (c, r + 1), (0, 0, 1))

    def rim(j, r):
        points = []
        for c in range(n):
            if (c, r) not in cells or ((c - 1) % n, r) not in cells:
                return None
            before, depth = cells[(c - 1) % n, r][0], cells[c, r][0]
            between = stack(c, j, min(before, depth), max(before, depth))
            points += [at(c, d, levels[j]) for d in (between if before <= depth else between[::-1])]
        return points

    return rim(0, 0), rim(len(levels) - 1, len(levels) - 2)


def box(name, x, y, low, high, side, top=None, bottom=None, **looks):
    """An upright block between two x, two y and two heights."""
    return extrude(name, [(x[0], y[0]), (x[1], y[0]), (x[1], y[1]), (x[0], y[1])], low, high, side, top, bottom, **looks)


def pillar(name, x, y, radius, low, high, material, sides=16):
    """A round, smooth column with closed ends."""
    solid = Solid(name)
    turn = [normalised([np.cos(a), np.sin(a), 0]) for a in 2 * np.pi * np.arange(sides) / sides]
    centre = np.array([x, y, 0.0])
    rows = [low, *(z for z in GROUND_ROWS if low < 0), high]
    ring = [[centre + radius * n + [0, 0, z] for n in turn] for z in rows]
    for r in range(len(rows) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            corner = [ring[r][i], ring[r][j], ring[r + 1][j], ring[r + 1][i]]
            tones = [ground_shade(p[2]) if low < 0 else 1.0 for p in corner]
            solid.face(corner, material, None, [turn[i], turn[j], turn[j], turn[i]], tones)
    solid.face(ring[-1], material)
    solid.face(ring[0][::-1], material)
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


def tube(name, path, radius, material, sides=8, across=(0, 1, 0)):
    """A round, smooth bar along a line of points, with closed ends. radius is one number or one for each point.

    across is a direction the bar never runs in: it fixes how the sides are turned.
    """
    solid = Solid(name)
    path = [np.asarray(p, float) for p in path]
    radii = [radius] * len(path) if np.isscalar(radius) else list(radius)
    pieces = [normalised(b - a) for a, b in zip(path, path[1:])]
    rings, turns = [], []
    for i, centre in enumerate(path):
        along = normalised(pieces[max(i - 1, 0)] + pieces[min(i, len(pieces) - 1)])
        one = normalised(np.cross(across, along))
        two = np.cross(along, one)
        turn = [np.cos(a) * one + np.sin(a) * two for a in 2 * np.pi * (np.arange(sides) + 0.5) / sides]
        turns.append(turn)
        rings.append([centre + radii[i] * n for n in turn])
    for k in range(len(path) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            corner = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]
            solid.face(corner, material, None, [turns[k][i], turns[k][j], turns[k + 1][j], turns[k + 1][i]])
    solid.face(rings[-1], material)
    solid.face(rings[0][::-1], material)
    return solid


def upright(x, y, z=0.0):
    return np.array([x, y, z])


def carry(name, path, sections, material, *, spots, rounded=None, uv=None):
    """A closed shape: a section carried along a line seen from above, mitred at its bends and cut square at its ends.

    path holds x and y. sections holds one loop for each of its points: distance to the left of the line, and height,
    anticlockwise as seen by someone looking back along the line. material is one name, or one for each edge of the loop.
    rounded gives the smooth outward direction, left and up, of each loop point, or None where the edges are sharp.
    uv(left, m, p) is the place in the texture of point p, the loop's number m, beside a stretch whose left is given.
    spots gives the two ends a plain spot of the texture for each material that has one.
    """
    solid, path = Solid(name), [np.asarray(p, float) for p in path]
    ways = [normalised(b - a) for a, b in pairwise(path)]
    lefts = [np.array([-w[1], w[0]]) for w in ways]
    rings = []
    for k, (p, loop) in enumerate(zip(path, sections, strict=True)):
        before, after = lefts[max(k - 1, 0)], lefts[min(k, len(lefts) - 1)]
        left = (before + after) / (1 + before @ after)
        rings.append([upright(*(p + s * left), z) for s, z in loop])
    count = len(sections[0])
    materials = [material] * count if isinstance(material, str) else material

    def smooth(k, i, j):
        if not (rounded and rounded[i] and rounded[j]):
            return None
        turned = []
        for m in (i, j):
            climb = (sections[k + 1][m][1] - sections[k][m][1]) / np.linalg.norm(path[k + 1] - path[k])
            side, up = rounded[m]
            turned.append(normalised(upright(*(side * lefts[k] - climb * up * ways[k]), up)))
        return [turned[0], turned[1], turned[1], turned[0]]

    for k, (one, two) in enumerate(pairwise(rings)):
        for i in range(count):
            j = (i + 1) % count
            corner = [one[i], one[j], two[j], two[i]]
            spread = [uv(lefts[k], m, p) for m, p in zip((i, j, j, i), corner)] if uv else None
            solid.face(corner, materials[i], spread, smooth(k, i, j), [ground_shade(p[2]) for p in corner])
    spot = spots.get(materials[0], (0.5, 0.5))
    close(solid, rings[0][::-1], materials[0], spot)
    close(solid, rings[-1], materials[0], spot)
    return solid


def close(solid, ring, material, spot):
    """Fills an end between the two halves of its loop, so that the rows of a wall meet the rows of its sides."""
    n = len(ring)
    for i in range(n // 2 - 1 + n % 2):
        corner = [ring[i], ring[i + 1], ring[n - 2 - i], ring[n - 1 - i]]
        solid.face(corner, material, [spot] * 4, None, [ground_shade(p[2]) for p in corner])


def chain(name, rings, material, tone=1.0):
    """A closed bar through loops of points, each face turned away from the middle of the loops it joins. tone multiplies its colour."""
    solid, rings = Solid(name), [[np.asarray(p, float) for p in ring] for ring in rings]

    def face(corner, body):
        solid.face(corner, material, None, None, [tone * ground_shade(p[2]) for p in corner], sum(corner) / len(corner) - body)

    for one, two in pairwise(rings):
        body = (sum(one) + sum(two)) / (2 * len(one))
        for i in range(len(one)):
            j = (i + 1) % len(one)
            face([one[i], one[j], two[j], two[i]], body)
    face(rings[0], sum(rings[1]) / len(rings[1]))
    face(rings[-1], sum(rings[-2]) / len(rings[-2]))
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
    shades = np.array([np.broadcast_to(shade, 3) for shade in shades], "f")
    colour.data.foreach_set("color", np.column_stack([shades, np.ones(len(shades), "f")]).ravel())
    mesh.color_attributes.active_color = colour
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mesh.normals_split_custom_set([tuple(n) for n in normalised(normals)])
    mesh.update()
    built = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(built)
    return built
