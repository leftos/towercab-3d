"""Measures a finished GLB: whether it is closed, faces outward and keeps its budgets.

Everything here works on a Glb read back from disk (glb.py), never on the Blender scene.
"""

import json
from collections import Counter, defaultdict

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ZERO_AREA = 1e-7  # square metres


class Report:
    """A list of measured values, each beside its target."""

    def __init__(self):
        self.rows = []

    def near(self, name, value, target, tolerance):
        self._add(name, value, target, f"within {tolerance:g}", abs(value - target) <= tolerance + 1e-9)

    def size(self, name, value, target):
        """The look guide's tolerance: 0.10 m or 1 percent, whichever is larger."""
        self.near(name, value, target, max(0.10, 0.01 * abs(target)))

    def at_most(self, name, value, target):
        self._add(name, value, target, "at most", value <= target)

    def at_least(self, name, value, target):
        self._add(name, value, target, "at least", value >= target)

    def note(self, name, value):
        self.rows.append({"measure": name, "value": value})

    def _add(self, name, value, target, rule, passed):
        value = round(float(value), 4) if not isinstance(value, int) else value
        self.rows.append({"measure": name, "value": value, "target": target, "rule": rule, "pass": bool(passed)})

    @property
    def failed(self):
        return [r for r in self.rows if r.get("pass") is False]

    def write(self, path):
        with open(path, "w", encoding="utf-8") as out:
            json.dump({"passed": not self.failed, "failed": [r["measure"] for r in self.failed], "measures": self.rows}, out, indent=1)
        for row in self.rows:
            mark = {True: "pass", False: "FAIL"}.get(row.get("pass"), "note")
            print(f"MEASURE {mark} | {row['measure']} | {row['value']} | {row.get('rule', '')} {row.get('target', '')}")


def shells(glb):
    """The separate shapes of a model: for each, its triangles, its open edges and its volume.

    A shape is sound when every edge has exactly one neighbour running the other way,
    and its volume is positive: then no face can point inward.
    """
    corners = glb.corners.reshape(-1, 3)
    _, first, ids = np.unique(np.round(corners * 20000).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    points, ids = corners[first], ids.reshape(-1, 3)
    parent = np.arange(ids.max() + 1)

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b, c in ids:
        parent[root(a)] = root(b)
        parent[root(b)] = root(c)
    groups = defaultdict(list)
    for t, (a, _, _) in enumerate(ids):
        groups[root(a)].append(t)
    found = []
    for triangles in groups.values():
        edges = Counter()
        for a, b, c in ids[triangles]:
            edges.update([(a, b), (b, c), (c, a)])
        bad = [(a, b) for (a, b), n in edges.items() if n != 1 or edges.get((b, a), 0) != 1]
        p = glb.corners[triangles]
        volume = np.einsum("ij,ij->i", p[:, 0], np.cross(p[:, 1], p[:, 2])).sum() / 6
        found.append(
            {"triangles": np.array(triangles), "bad_edges": [(points[a] + points[b]) / 2 for a, b in bad], "volume": float(volume)}
        )
    return found


def areas(glb):
    p = glb.corners
    return np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) / 2


def standard(
    report, glb, triangles, megabytes=5, side=2048, images=6, materials=12, single_sided=True, allowed=("KHR_materials_specular",)
):
    """The checks every scenery model has to pass, whatever it shows."""
    parts = shells(glb)
    report.at_most("triangles", len(glb.corners), triangles)
    report.at_most("file size, MB", glb.bytes / 1e6, megabytes)
    report.at_most("images", len(glb.images), images)
    report.at_most("largest image side, px", max((max(s) for s in glb.images), default=0), side)
    report.at_most("materials", len(glb.materials), materials)
    if single_sided:
        report.at_most("double-sided materials", sum(m.get("doubleSided", False) for m in glb.materials), 0)
    report.at_most("materials that are not opaque", sum(m.get("alphaMode", "OPAQUE") != "OPAQUE" for m in glb.materials), 0)
    report.at_most("required extensions", len(glb.json.get("extensionsRequired", [])), 0)
    report.at_most("extensions outside the look guide", len(set(glb.json.get("extensionsUsed", [])) - set(allowed)), 0)
    open_edges = [e for p in parts for e in p["bad_edges"]]
    report.at_most("open or badly joined edges", len(open_edges), 0)
    if open_edges:
        report.note("where edges are open, first ten", [np.round(e, 2).tolist() for e in open_edges[:10]])
    report.at_most("shapes that face inward", sum(p["volume"] <= 0 for p in parts), 0)
    report.at_most("zero-area faces", int((areas(glb) < ZERO_AREA).sum()), 0)
    p = glb.corners
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    report.at_most("corner normals turned against their face", int((np.einsum("ij,ikj->ik", face, glb.normals) <= 0).sum()), 0)
    close = flicker(glb, parts)
    report.at_most("face pairs closer than 0.02 m in one plane", len(close), 0)
    if close:
        report.note("where faces lie too close, first ten", [np.round(p[t].mean(0), 2).tolist() for t, _ in close[:10]])
    report.note("separate closed shapes", len(parts))
    report.note("image sizes, px", [list(s) for s in glb.images])
    report.note("bounding box, m", [np.round(p.reshape(-1, 3).min(0), 3).tolist(), np.round(p.reshape(-1, 3).max(0), 3).tolist()])


def flicker(glb, parts, gap=0.0195):
    """Faces of two shapes that lie almost in one plane, which flicker when drawn."""
    trees = [
        BVHTree.FromPolygons(
            glb.corners[p["triangles"]].reshape(-1, 3).tolist(), np.arange(3 * len(p["triangles"])).reshape(-1, 3).tolist()
        )
        for p in parts
    ]
    p = glb.corners
    unit = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    unit /= np.maximum(np.linalg.norm(unit, axis=1, keepdims=True), 1e-12)
    boxes = [(p[q["triangles"]].reshape(-1, 3).min(0) - gap, p[q["triangles"]].reshape(-1, 3).max(0) + gap) for q in parts]
    pairs = []
    for i, part in enumerate(parts):
        for t in part["triangles"]:
            samples = [p[t].mean(0), *(p[t] * 0.8 + p[t].mean(0) * 0.2)]
            for j, tree in enumerate(trees):
                if j == i:
                    continue
                for s in samples:
                    if (s < boxes[j][0]).any() or (s > boxes[j][1]).any():
                        continue
                    _, normal, _, _ = tree.find_nearest(Vector(s), gap)
                    if normal is not None and normal.dot(Vector(unit[t])) > 0.999:
                        pairs.append((int(t), j))
                        break
    return pairs


class Probe:
    """Casts rays at the model, seeing only faces turned towards the ray, as the app draws them."""

    def __init__(self, glb):
        self.glb = glb
        self.tree = BVHTree.FromPolygons(glb.corners.reshape(-1, 3).tolist(), np.arange(3 * len(glb.corners)).reshape(-1, 3).tolist())

    def hit(self, start, direction, reach=1000.0):
        """(point, material name, triangle) of the first face seen from start, or None."""
        start, direction = Vector(start), Vector(direction).normalized()
        while reach > 0:
            point, normal, triangle, distance = self.tree.ray_cast(start, direction, reach)
            if point is None:
                return None
            if normal.dot(direction) < 0:
                return np.array(point), self.glb.materials[self.glb.material[triangle]]["name"], triangle
            start, reach = point + direction * 1e-4, reach - distance - 1e-4
        return None


def plane_and_circle(points):
    """The plane z = a + b x + c y through points, and the circle they make seen from above."""
    points = np.asarray(points, float)
    x, y, z = points.T
    plane = np.linalg.lstsq(np.column_stack([np.ones_like(x), x, y]), z, rcond=None)[0]
    k = np.linalg.lstsq(np.column_stack([2 * x, 2 * y, np.ones_like(x)]), x * x + y * y, rcond=None)[0]
    return plane, k[:2], float(np.sqrt(k[2] + k[0] ** 2 + k[1] ** 2))
