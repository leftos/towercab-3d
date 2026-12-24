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
    total, unsound, against = tangents(glb)
    report.note("vertices under a normal map", total)
    report.at_most("vertices under a normal map without a sound tangent", unsound, 0)
    report.at_most("corners whose tangent does not follow their texture", against, 0)
    close = flicker(glb, parts)
    report.at_most("face pairs closer than 0.02 m in one plane", len(close), 0)
    if close:
        report.note("where faces lie too close, first ten", [np.round(p[t].mean(0), 2).tolist() for t, _ in close[:10]])
    report.note("separate closed shapes", len(parts))
    report.note("image sizes, px", [list(s) for s in glb.images])
    report.note("bounding box, m", [np.round(p.reshape(-1, 3).min(0), 3).tolist(), np.round(p.reshape(-1, 3).max(0), 3).tolist()])


def tangents(glb):
    """The vertices under a normal map: how many there are, how many lack a sound tangent, and how many corners
    have one that runs against their texture.

    Sound is a unit vector at right angles to the normal, with a fourth number of 1 or -1. CesiumJS lights
    a normal map by it, and any other vertex shows as speckles.
    """
    total = unsound = against = 0
    for part in (p for m in glb.json["meshes"] for p in m["primitives"]):
        if "normalTexture" not in glb.materials[part["material"]]:
            continue
        named = part["attributes"]
        normal = glb.accessor(named["NORMAL"])
        total += len(normal)
        if "TANGENT" not in named:
            unsound += len(normal)
            continue
        found = glb.accessor(named["TANGENT"])
        way = found[:, :3]
        lean = np.einsum("ij,ij->i", way, normal) / np.linalg.norm(normal, axis=1)
        sound = np.isfinite(found).all(1) & (np.abs(np.linalg.norm(way, axis=1) - 1) < 1e-3) & (np.abs(lean) < 1e-3)
        unsound += int((~(sound & (np.abs(found[:, 3]) == 1))).sum())
        # On a face whose texture is spread out, the tangent has to follow the texture's u.
        index = glb.accessor(part["indices"]).astype(int).reshape(-1, 3)
        p, uv = glb.accessor(named["POSITION"])[index], glb.accessor(named["TEXCOORD_0"])[index]
        (e1, e2), (d1, d2) = ((a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]) for a in (p, uv))
        spread = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
        along = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * np.sign(spread)[:, None]
        along /= np.maximum(np.linalg.norm(along, axis=1, keepdims=True), 1e-12)
        follows = np.einsum("ij,ikj->ik", along, way[index]) > 0.5
        against += int((~follows[np.abs(spread) > 1e-7]).sum())
    return total, unsound, against


def flicker(glb, parts, gap=0.0195):
    """Faces of two shapes that lie almost in one plane, which flicker when drawn.

    Only shapes whose bounding boxes meet are compared, and only the samples inside both.
    """
    p = glb.corners
    unit = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    unit /= np.maximum(np.linalg.norm(unit, axis=1, keepdims=True), 1e-12)
    corners = [p[q["triangles"]].reshape(-1, 3) for q in parts]
    low, high = np.array([c.min(0) for c in corners]) - gap, np.array([c.max(0) for c in corners]) + gap
    trees = {}
    pairs = []
    for i, part in enumerate(parts):
        faces = p[part["triangles"]]
        middle = faces.mean(1, keepdims=True)
        samples = np.concatenate([middle, faces * 0.8 + middle * 0.2], axis=1)
        met = ((samples.min((0, 1)) <= high) & (samples.max((0, 1)) >= low)).all(1)
        found = []
        for j in np.flatnonzero(met):
            if j == i:
                continue
            within = ((samples >= low[j]) & (samples <= high[j])).all(2)
            if within.any() and j not in trees:
                trees[j] = BVHTree.FromPolygons(corners[j].tolist(), np.arange(len(corners[j])).reshape(-1, 3).tolist())
            for t in np.flatnonzero(within.any(1)):
                for s in samples[t][within[t]]:
                    _, normal, _, _ = trees[j].find_nearest(Vector(s), gap)
                    if normal is not None and normal.dot(Vector(unit[part["triangles"][t]])) > 0.999:
                        found.append((int(t), int(j)))
                        break
        pairs += [(int(part["triangles"][t]), j) for t, j in sorted(found)]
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
