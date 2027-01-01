"""KJFK TWA Hotel wings: the brief's gates on the finished GLB, as it lies on disk.

Shape and place are here; hotel_wings_checks_look has paints, pictures, rows of glass and light. The numbers compared with are written out
here from docs/modelling/briefs/kjfk-hotel-wings.md, "brief", and not taken from the build.
"""

from types import SimpleNamespace

import numpy as np
from common import glb, measure
from kjfk import flight_center_tubes as tubes
from kjfk import hotel_wings_checks_look
from mathutils import Vector
from mathutils.bvhtree import BVHTree

FRONTS = {  # wing, front: centre, radius, and its corners in the west and in the east (brief, "Blocks")
    ("north", "inner"): ((-46.2, 0.55), 85.9, (-44.55, 86.3), (27.5, 45.4)),
    ("north", "outer"): ((-46.4, 0.0), 102.9, (-44.0, 102.9), (41.6, 53.4)),
    ("south", "inner"): ((-39.5, -3.2), 84.5, (-29.9, -87.1), (29.7, -51.5)),
    ("south", "outer"): ((-39.3, -3.7), 100.3, (-27.6, -103.2), (42.0, -62.8)),
}
DEPTHS = {"north": 16.43, "south": 16.36}
POOL = (11.89, -86.07), (26.83, -74.83)
LINKS = {"north": (38.0, 49.3), "south": (39.0, -58.1)}


def across(wing, s, height):
    """The brief's two fronts at a share of the block's length, and the level way from the inner one to the outer one there."""
    ends = []
    for front in ("inner", "outer"):
        centre, radius, west, east = FRONTS[wing, front]
        one, two = (np.arctan2(p[1] - centre[1], p[0] - centre[0]) for p in (west, east))
        turn = one + s * (two - one)
        ends.append(np.array([centre[0] + radius * np.cos(turn), centre[1] + radius * np.sin(turn), height]))
    way = ends[1] - ends[0]
    return *ends, way / np.linalg.norm(way)


def measure_extent(report, model):
    points = model.corners.reshape(-1, 3)
    report.near("extent: foot", points[:, 2].min(), -5.0, 0.01)
    report.near("extent: highest box", points[:, 2].max(), 27.6, 0.05)
    for name in ("end_wall", "hotel_glass"):
        mine = model.corners[model.material == model.material_named(name)]
        mine = mine[mine[:, :, 2].min(1) < 23.85].reshape(-1, 3)  # the bar's windows stand higher
        report.near(f"height: {name}", mine[:, 2].max(), 23.8, 0.02)


def measure_fronts(report, probe):
    """Level rays through both arcs: each front stands on its arc, and is glass."""
    for wing, depth in DEPTHS.items():
        for s in (0.25, 0.5, 0.75):
            inner, outer, way = across(wing, s, 12.0)
            middle, met = (inner + outer) / 2, {}
            for front, sign in (("inner", -1), ("outer", 1)):
                centre, radius, *_ = FRONTS[wing, front]
                found = probe.hit(middle + sign * 20 * way, -sign * way, 20)
                met[front] = found
                off = abs(np.linalg.norm(found[0][:2] - centre) - radius) if found else 99.0
                report.at_most(f"{wing} wing, {front} front at s {s:g}: metres off its arc", float(off), 0.15)
                report.at_most(f"{wing} wing, {front} front at s {s:g}: no glass", int(not found or found[1] != "hotel_glass"), 0)
            if s == 0.5:
                deep = float(np.linalg.norm(met["outer"][0] - met["inner"][0])) if all(met.values()) else 0.0
                report.near(f"{wing} wing: depth at s 0.5", deep, depth, 0.05)


def wall_reach(corners, wing, end):
    """An end wall's length along the line between two corners: how far it goes past the inner and the outer one, and its thickness."""
    one, two = (np.array(FRONTS[wing, front][2 + end]) for front in ("inner", "outer"))
    way = (two - one) / np.linalg.norm(two - one)
    along, across = (corners[:, :2] - one) @ way, (corners[:, :2] - one) @ [-way[1], way[0]]
    return -along.min(), along.max() - np.linalg.norm(two - one), np.ptp(across), np.abs(across).min()


def measure_end_walls(report, model, parts):
    paint = model.material_named("end_wall")
    walls = [model.corners[q["triangles"]].reshape(-1, 3) for q in parts if (model.material[q["triangles"]] == paint).all()]
    report.near("end walls", len(walls), 4, 0)
    for wing in DEPTHS:
        for end, name in enumerate(("west", "east")):
            corner = np.array(FRONTS[wing, "inner"][2 + end])
            mine = min(walls, key=lambda w, c=corner: np.linalg.norm(w[:, :2] - c, axis=1).min(), default=np.zeros((1, 3)))
            past_inner, past_outer, thick, off = wall_reach(mine, wing, end)
            report.near(f"{wing} wing, {name} end wall: past the inner front", float(past_inner), 1.0, 0.1)
            report.near(f"{wing} wing, {name} end wall: past the outer front", float(past_outer), 1.0, 0.1)
            report.near(f"{wing} wing, {name} end wall: thickness", float(thick), 0.8, 0.01)
            report.at_most(f"{wing} wing, {name} end wall: metres off the corners' line", float(off), 0.05)
            report.near(f"{wing} wing, {name} end wall: foot", float(mine[:, 2].min()), -5.0, 0.01)


def measure_roofs(report, probe):
    """Heights over the deck, and what lies where: paint and height of one place of each part."""
    for wing, name, s, d, paint, height, within in (
        ("north", "deck's edge", 0.35, 0.7, "roof_pale", 22.98, 0.03), ("north", "deck's middle", 0.35, 8.3, "roof_pale", 22.78, 0.02),
        ("south", "deck's edge", 0.27, 0.7, "roof_pale", 22.98, 0.03),
        ("north", "white box, west", 0.09, 2.2, "box_white", 25.8, 0.1), ("north", "gallery", 0.36, 2.2, "box_white", 25.6, 0.1),
        ("north", "pale box across", 0.595, 3.2, "roof_pale", 26.0, 0.1), ("north", "fan", 0.722, 12.15, "dark_gap", 26.5, 0.05),
        ("north", "white box in the row", 0.68, 2.2, "box_white", 25.4, 0.1), ("north", "white box, east", 0.915, 12.5, "box_white", 26.6, 0.1),
        ("south", "screen", 0.15, 1.6, "box_white", 25.2, 0.05), ("south", "bar", 0.4, 1.3, "bar_red", 26.6, 0.1),
        ("south", "bar's court", 0.345, 5.0, "roof_pale", 26.47, 0.1), ("south", "bar, red west of its court", 0.295, 5.0, "bar_red", 26.47, 0.1),
        ("south", "bar, its narrow part", 0.47, 5.0, "bar_red", 26.47, 0.1),
        ("south", "deck inside the bar's step", 0.47, 2.3, "roof_pale", 22.8, 0.03),
        ("south", "deck outside the bar's step", 0.47, 10.2, "roof_pale", 22.78, 0.03),
        ("south", "pool", 0.645, 12.8, "pool_water", 23.9, 0.02), ("south", "pool deck", 0.6, 1.2, "box_white", 23.75, 0.05),
        ("south", "white block", 0.85, 1.8, "box_white", 26.1, 0.1), ("south", "higher part", 0.935, 13.6, "box_white", 27.6, 0.1),
    ):  # fmt: skip
        inner, _, way = across(wing, s, 60.0)
        found = probe.hit(inner + d * way, (0, 0, -1))
        report.near(f"{wing} roof, {name}: height", float(found[0][2]) if found else -99.0, height, within)
        report.at_most(f"{wing} roof, {name}: not {paint}", int(not found or found[1] != paint), 0)


def measure_pool(report, model):
    water = model.corners[model.material == model.material_named("pool_water")].reshape(-1, 3)[:, :2]
    corners = np.unique(water.round(3), axis=0)
    sides = sorted(np.linalg.norm(corners[1:] - corners[0], axis=1))
    report.near("pool: corners", len(corners), 4, 0)
    report.near("pool: width", float(sides[0]), 3.6, 0.05)
    report.near("pool: length", float(sides[1]), 19.2, 0.05)
    report.at_most("pool: its middle from the brief's", float(np.linalg.norm(corners.mean(0) - np.mean(POOL, axis=0))), 0.05)
    centre, radius, *_ = FRONTS["south", "outer"]
    report.at_least("pool: its water from the outer front", float(radius - np.linalg.norm(water - centre, axis=1).max()), 1.0)


# ---------------------------------------------------------------- beside the Flight Center
def near_tubes(points):
    """Which points belong to the flight tubes: inside a strip along each, from the head house outward, its columns with it."""
    mine = np.zeros(len(points), bool)
    for tube in tubes.TUBES:
        line = tubes.Line(tube)
        off = points[:, :2] - line.start
        mine |= (np.abs(off @ line.left) < tubes.WIDTH / 2 + 0.3) & (off @ line.way > -4)
    return mine


def spread(corners, step=1.0):
    """Points all over triangles, none farther than about a step from the next."""
    found = [corners.reshape(-1, 3)]
    sides = np.linalg.norm(corners - np.roll(corners, 1, axis=1), axis=2).max(1)
    for t in np.flatnonzero(sides > step):
        n = int(np.ceil(sides[t] / step))
        i, j = (k.ravel() for k in np.meshgrid(np.arange(n + 1), np.arange(n + 1)))
        keep = i + j <= n
        i, j = i[keep] / n, j[keep] / n
        found.append(np.outer(1 - i - j, corners[t, 0]) + np.outer(i, corners[t, 1]) + np.outer(j, corners[t, 2]))
    return np.vstack(found)


def tree_of(corners):
    return BVHTree.FromPolygons(corners.reshape(-1, 3).tolist(), np.arange(3 * len(corners)).reshape(-1, 3).tolist())


def measure_neighbour(report, model, parts, beside):
    """The distance to the Flight Center, the links and the flight tubes apart, and faces of both that share a plane."""
    other = glb.Glb(beside)
    is_link = np.zeros(len(model.corners), bool)
    for q in parts:
        p = model.corners[q["triangles"]].reshape(-1, 3)
        is_link[q["triangles"]] = p[:, 2].max() < 6
    report.near("links", sum(bool(is_link[q["triangles"][0]]) for q in parts), 2, 0)
    for wing, place in LINKS.items():
        found = measure.Probe(model).hit((*place, 20.0), (0, 0, -1))
        report.near(f"link, {wing}: height", float(found[0][2]) if found else -99.0, 5.0, 0.02)
    theirs = other.corners[~near_tubes(other.corners.mean(1))]
    tree, far = tree_of(theirs), 30.0
    nearest = min((tree.find_nearest(Vector(p), far)[3] or far for p in spread(model.corners[~is_link])), default=far)
    report.at_least("metres to the Flight Center, links and tubes apart", float(nearest), 3.0)
    both = SimpleNamespace(corners=np.concatenate([model.corners, other.corners]))
    count = len(model.corners)
    close = other.corners[:, :, :2]
    low, high = model.corners[is_link][:, :, :2].min((0, 1)) - 8, model.corners[is_link][:, :, :2].max((0, 1)) + 8
    beside_us = np.flatnonzero(((close.max(1) > low) & (close.min(1) < high)).all(1)) + count
    pieces = [{"triangles": q["triangles"]} for q in parts] + [{"triangles": beside_us}]
    shared = [t for t, j in measure.flicker(both, pieces) if t >= count or j == len(pieces) - 1]
    report.at_most("faces that share a plane with one of the Flight Center", len(shared), 0)


def groups(model, parts, reach=0.001):
    """How many separate groups the shapes make, two belonging together when they meet or a corner of one comes within reach of the other."""
    corners = [model.corners[q["triangles"]] for q in parts]
    trees = [tree_of(c) for c in corners]
    root = list(range(len(parts)))

    def find(i):
        while root[i] != i:
            i = root[i]
        return i

    for i in range(len(parts)):
        for j in range(i):
            if find(i) == find(j):
                continue
            few, tree = (i, trees[j]) if len(corners[i]) < len(corners[j]) else (j, trees[i])
            if trees[i].overlap(trees[j]) or any(tree.find_nearest(Vector(p), reach)[0] is not None for p in corners[few].reshape(-1, 3)):
                root[find(i)] = find(j)
    return len({find(i) for i in range(len(parts))})


def measure_wings(path, out, *, beside):
    """Runs every gate and writes them beside their targets. beside is the Flight Center's GLB."""
    model = glb.Glb(path)
    report, probe, parts = measure.Report(), measure.Probe(model), measure.shells(model)
    measure.standard(report, model, 30_000, megabytes=3, images=4, materials=9)
    measure.hidden_levels(report, model, left=[])
    measure_extent(report, model)
    measure_fronts(report, probe)
    measure_end_walls(report, model, parts)
    measure_roofs(report, probe)
    measure_pool(report, model)
    measure_neighbour(report, model, parts, beside)
    hotel_wings_checks_look.measure_look(report, model, probe, FRONTS)
    report.near("groups of shapes that touch no other group: one for each wing", groups(model, parts), 2, 0)
    report.write(out)
    return report
