"""The brief's gates for the two pushback tugs, made on each GLB read back from disk."""

import copy
import math
from collections import defaultdict
from typing import NamedTuple

import numpy as np
from common import glb, measure
from common.textures import rgb, to_linear
from mathutils.bvhtree import BVHTree
from tug_parts import Paints
from tug_towbar import BAR_HEIGHT, HITCH, STRETCH_FROM, stretch
from tug_towbarless import GATE

MATERIALS = ["beacon", "body", "glass", "lamps"]
BAR = ("bar_head", "bar_tube", "bar_eye")
GATES = ("gate_left", "gate_right")
WHEELS = ("wheels_front", "wheels_rear")
LENGTHS = (2.6, 4.5, 6.3)  # the shortest bar the app draws, the file's, and the longest
BENDS = (-60, -30, 0, 30, 60)
CLEAR = 1.00  # radius of the space kept for the nose wheels
PAINT = Paints()


class Kind(NamedTuple):
    """What the brief asks of one of the files. odd holds the boxes (x, y, h) of parts that the brief puts on one side only."""

    nodes: tuple
    parts: int
    x: tuple
    half: float
    top: float
    lowest: float
    axles: dict
    odd: tuple


KINDS = {
    "tug-towbar": Kind(
        ("bar_eye", "bar_head", "bar_tube", "tug", *WHEELS), 9, (4.465, 9.00), 1.00, 2.00, 0.20,
        {"wheels_front": (6.05, 0.38), "wheels_rear": (8.05, 0.38)},
        (
            ((4.60, 5.95), (-0.76, 0.76), (0.42, 1.73)), ((5.55, 5.95), (-0.60, 0.60), (1.80, 2.01)),
            ((3.25, 4.15), (-0.30, 0.30), (0.36, 0.51)), ((6.00, 6.95), (-0.80, 0.80), (0.95, 1.25)),
            ((4.55, 5.00), (-0.70, 0.70), (0.98, 1.76)),
        ),
    ),
    "tug-towbarless": Kind(
        (*GATES, "tug", *WHEELS), 8, (-0.75, 8.75), 2.25, 1.65, 0.10, {"wheels_front": (5.84, 0.53), "wheels_rear": (0.34, 0.53)},
        (((7.02, 8.56), (-1.01, 1.01), (0.44, 1.43)), ((8.30, 8.72), (-0.95, 0.95), (0.82, 1.45))),
    ),
}  # fmt: skip
# Base colour, roughness, metallic, emissive and reflection of each material.
VALUES = {
    "body": ((1, 1, 1), 0.95, 0, (0, 0, 0), 1), "glass": (tuple(to_linear(rgb("#161C20"))), 0.12, 0, (0, 0, 0), 2),
    "lamps": ((0.6, 0.6, 0.6), 0.40, 0, (1, 1, 1), 1), "beacon": (tuple(to_linear(rgb("#E88A1A"))), 0.40, 0, (1.0, 0.45, 0.05), 1),
}  # fmt: skip


def tree_of(triangles):
    return BVHTree.FromPolygons(triangles.reshape(-1, 3).tolist(), np.arange(3 * len(triangles)).reshape(-1, 3).tolist())


def turned_about(triangles, degrees, pivot):
    """Triangles turned about an upright axis through pivot, an x and a y."""
    a, zero = math.radians(degrees), np.array([*pivot, 0])
    turn = np.array([[math.cos(a), math.sin(a), 0], [-math.sin(a), math.cos(a), 0], [0, 0, 1]])
    return (triangles - zero) @ turn + zero


def rolled(triangles, degrees, axle):
    """Triangles turned about a level axle, whose x and height are given."""
    a, zero = math.radians(degrees), np.array([axle[0], 0, axle[1]])
    turn = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
    return (triangles - zero) @ turn + zero


def nearest_to_axis(triangles):
    """How close triangles come to the upright axis through the origin, seen from above."""
    p = triangles[:, :, :2]
    a, b = p, np.roll(p, -1, axis=1)
    way = b - a
    part = np.clip(-(a * way).sum(2) / np.maximum((way**2).sum(2), 1e-12), 0, 1)
    edges = np.linalg.norm(a + part[..., None] * way, axis=2).min()
    turns = a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]
    around = ((turns > 1e-9).all(1) | (turns < -1e-9).all(1)).any()
    return 0.0 if around else float(edges)


def highest_before(triangles, x):
    """The highest point of the triangles at places below x along the first axis, cut edges included."""
    a, b = triangles.reshape(-1, 3), np.roll(triangles, -1, axis=1).reshape(-1, 3)
    crosses = (a[:, 0] < x) != (b[:, 0] < x)
    part = (x - a[crosses, 0]) / (b[crosses, 0] - a[crosses, 0])
    cut = a[crosses, 2] + part * (b[crosses, 2] - a[crosses, 2])
    return float(np.concatenate([a[a[:, 0] < x, 2], cut]).max())


def without(model, material):
    """The model without one material, for the checks that ask for closed and opaque shapes."""
    left = copy.copy(model)
    gone = model.material_named(material)
    keep = model.material != gone
    left.corners, left.normals, left.uvs, left.colours, left.material = (
        a[keep] for a in (model.corners, model.normals, model.uvs, model.colours, model.material)
    )
    left.materials = [m if i != gone else {"name": material} for i, m in enumerate(model.materials)]
    return left


def groups(trees):
    """How many groups of touching shapes there are, and the numbers of those outside the largest."""
    linked = defaultdict(set)
    for i in range(len(trees)):
        for j in range(i):
            if trees[i].overlap(trees[j]):
                linked[i].add(j)
                linked[j].add(i)
    left, found = set(range(len(trees))), []
    while left:
        met, ahead = set(), [left.pop()]
        while ahead:
            here = ahead.pop()
            met.add(here)
            ahead += [i for i in linked[here] if i not in met]
        left -= met
        found.append(met)
    return sorted(found, key=len)


class Gates:
    """Every row of the brief's "Gates" and "What may not happen"."""

    def __init__(self, model, report, kind, broken):
        self.whole, self.model, self.report, self.kind = model, without(model, "glass"), report, kind
        self.broken = broken
        nodes = self._nodes()
        self.nodes = nodes[model.material != model.material_named("glass")]
        self.names = np.array([m["name"] for m in self.model.materials])[self.model.material]
        self.shells = measure.shells(self.model)
        self.of = {node: self.model.corners[self.nodes == node] for node in {*self.nodes}}
        self.tug = self.of["tug"]

    def _nodes(self):
        """The node of each triangle, in the order in which the reader joins them."""
        tree, found = self.whole.json, []
        for node in (n for n in tree["nodes"] if "mesh" in n):
            for part in tree["meshes"][node["mesh"]]["primitives"]:
                found += [node["name"]] * (tree["accessors"][part["indices"]]["count"] // 3)
        return np.array(found)

    def _painted(self, triangles, look):
        """Which triangles carry a paint of the body, to one step of an 8-bit colour."""
        off = np.abs(self.model.colours[triangles] - np.array(look.paint)).max((1, 2))
        return (off < 1.01 / 255) & (self.names[triangles] == "body")

    def standard(self):
        measure.standard(self.report, self.model, 15000, megabytes=0.6, side=0, images=0, materials=4)
        close = np.array([self.model.corners[t].mean(0) for t, _ in measure.flicker(self.model, self.shells)])
        if len(close):
            spots, count = np.unique(np.round(close * 5) / 5, axis=0, return_counts=True)
            where = [[*(round(v, 1) for v in spot), int(n)] for spot, n in zip(spots.tolist(), count, strict=True)]
            self.report.note("where faces lie too close, to 0.2 m, and how many", where)
        self.report.at_most("triangles, panes included", len(self.whole.corners), 15000)

    def file(self):
        tree, near = self.model.json, self.report.near
        near("draw parts", sum(len(m["primitives"]) for m in tree["meshes"]), self.kind.parts, 0)
        near("materials are exactly the four", int(sorted(m["name"] for m in self.model.materials) == MATERIALS), 1, 0)
        near("nodes are exactly those named", int(sorted(n["name"] for n in tree["nodes"]) == sorted(self.kind.nodes)), 1, 0)
        moved = sum(k in n for n in tree["nodes"] for k in ("matrix", "rotation", "scale", "translation"))
        near("node transforms", moved, 0, 0)
        near("animations and skins", len(tree.get("animations", [])) + len(tree.get("skins", [])), 0, 0)
        blended = [m["name"] for m in self.whole.materials if m.get("alphaMode", "OPAQUE") != "OPAQUE"]
        near("BLEND is on glass alone", int(blended == ["glass"]), 1, 0)
        near("double-sided materials", sum(m.get("doubleSided", False) for m in self.whole.materials), 0, 0)

    def materials(self):
        for made in self.whole.materials:
            if made["name"] not in VALUES:
                continue
            paint, name = made["pbrMetallicRoughness"], made["name"]
            colour, rough, metal, glow, shine = VALUES[name]
            factor = paint.get("baseColorFactor", (1, 1, 1, 1))
            self.report.at_most(f"{name}: base colour, off", float(np.abs(np.array(factor[:3]) - colour).max()), 0.005)
            self.report.near(f"{name}: alpha", factor[3], 0.60 if name == "glass" else 1.0, 0.001)
            self.report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), rough, 0.001)
            self.report.near(f"{name}: metallic", paint.get("metallicFactor", 1), metal, 0)
            off = np.abs(np.array(made.get("emissiveFactor", (0, 0, 0))) - glow).max()
            self.report.at_most(f"{name}: emissive, off", float(off), 0.001)
            specular = made.get("extensions", {}).get("KHR_materials_specular", {})
            self.report.near(f"{name}: reflection", max(specular.get("specularColorFactor", (1,))), shine, 0.01)

    def extent(self):
        """The tug's size: of the node "tug" along x and up, with its wheels for the lowest point."""
        whole = np.concatenate([self.tug, *(self.of[w] for w in WHEELS)]).reshape(-1, 3)
        low, high, own = whole.min(0), whole.max(0), self.tug.reshape(-1, 3)
        for name, value, target in (
            ("x, low", own[:, 0].min(), self.kind.x[0]), ("x, high", own[:, 0].max(), self.kind.x[1]), ("y, right", low[1], -self.kind.half),
            ("y, left", high[1], self.kind.half), ("h, low", low[2], -0.02), ("h, high", high[2], self.kind.top),
        ):  # fmt: skip
            self.report.near(f"extent of tug, {name}", float(value), target, 0.02)
        self.report.at_most("highest point", float(high[2]), self.kind.top + 1e-4)

    def alike(self):
        """The farthest that a corner lies from the model's mirror image, but for the parts the brief puts on one side."""
        tree, p = tree_of(self.model.corners), np.unique(self.model.corners.reshape(-1, 3), axis=0)
        odd = np.zeros(len(p), bool)
        for box in self.kind.odd:
            odd |= np.all([(p[:, i] >= low) & (p[:, i] <= high) for i, (low, high) in enumerate(box)], axis=0)
        off = [tree.find_nearest((q[0], -q[1], q[2]))[3] for q in p[~odd].tolist()]
        self.report.at_most("left and right, farthest apart", max(off), 0.01)
        self.report.note("where that is", p[~odd][int(np.argmax(off))].round(3).tolist())

    def low_points(self):
        self.report.at_least("lowest point of tug", float(self.tug[:, :, 2].min()), self.kind.lowest)
        if "bar_eye" in self.of:
            self.report.at_least("lowest point of the bar", min(float(self.of[n][:, :, 2].min()) for n in BAR), 0.0299)

    def lights(self):
        """Counts the lamps and the beacon by their light."""
        count = defaultdict(int)
        for own in (s["triangles"] for s in self.shells):
            found = set(self.names[own])
            red, green, _ = self.model.colours[own].reshape(-1, 3).mean(0)
            if found == {"lamps"}:
                count["tail lamps" if red > 4 * green else "head lamps" if red > 0.7 else "lamp bands"] += 1
            count["beacons"] += found == {"beacon"}
        for what, target in (("head lamps", 2), ("tail lamps", 2), ("lamp bands", 1), ("beacons", 1)):
            self.report.near(what, count[what], target, 0)

    def wheels(self):
        """Axles at their pivots, and room to turn."""
        still = tree_of(self.tug)
        for node, (x, h) in self.kind.axles.items():
            p = self.of[node].reshape(-1, 3)
            middle = (p.min(0) + p.max(0)) / 2
            self.report.near(f"{node}: axle off its pivot", float(math.hypot(middle[0] - x, middle[2] - h)), 0, 0.01)
            met = sum(len(still.overlap(tree_of(rolled(self.of[node], a, (x, h))))) for a in range(0, 360, 45))
            self.report.near(f"{node}: faces met in a turn", met, 0, 0)

    def pieces(self):
        """The closed shapes of each node that touch no other, directly or through others. A pair of wheels is two groups."""
        for node, own in self.of.items():
            inside = [s for s in self.shells if self.nodes[s["triangles"][0]] == node]
            found = groups([tree_of(self.model.corners[s["triangles"]]) for s in inside])
            self.report.near(f"groups of touching shapes in {node}", len(found), 2 if node in WHEELS else 1, 0)
            if len(found) > 1 and node not in WHEELS:
                loose = [inside[i]["triangles"] for i in found[0]]
                self.report.note(f"loose in {node}, first", self.model.corners[loose[0]].mean((0, 1)).round(2).tolist())
            assert len(own)

    def yellow(self):
        """Yellow as a share of what is painted, seen square from the side, the bar left out."""
        own = np.flatnonzero(~np.isin(self.nodes, BAR))
        tree, seen = tree_of(self.model.corners[own]), []
        for x in np.arange(*self.kind.x, 0.02):
            for z in np.arange(0, self.kind.top, 0.02):
                hit = tree.ray_cast((x, -9, z + 0.003), (0, 1, 0))[2]
                if hit is not None:
                    seen.append(own[hit])
        seen = np.array(seen)
        share = self._painted(seen, PAINT.yellow).sum() / (self.names[seen] == "body").sum()
        self.report.at_most("yellow, share of the paint seen from the side", float(share), 0.12)

    def bar(self):
        if "bar_eye" not in self.of:
            return
        parts = [self.of[node] for node in BAR]
        self.report.at_most("bar: highest point", max(float(p[:, :, 2].max()) for p in parts), 0.50)
        self.report.at_least("tug: nearest to the aircraft", float(self.tug[:, :, 0].min()), HITCH - 0.0351)
        joined, tug = tree_of(np.concatenate(parts)), np.concatenate([self.tug, *(self.of[w] for w in WHEELS)])
        for bend in BENDS:
            met = len(joined.overlap(tree_of(turned_about(tug, bend, (HITCH, 0)))))
            self.report.near(f"bar and tug bent by {bend} degrees: faces that meet", met, 0, 0)
        for bend in (-40, 40):
            near = HITCH - float(turned_about(tug, bend, (HITCH, 0))[:, :, 0].min())
            self.report.at_most(f"tug turned by {bend} degrees: nearer to the aircraft than the pin, m", near, 0.40)
        self._stretched()

    def _stretched(self):
        """The tube's ends inside neck and sleeve at each length."""
        round_ = lambda node, r: self.of[node][self._near_axis(node, r)][:, :, 0]
        neck, sleeve = round_("bar_head", 0.12), round_("bar_eye", 0.12)
        neck = neck[neck.max(1) > 0.80]
        sleeve = sleeve[(sleeve.min(1) < 3.30) | (sleeve.max(1) > 4.36)]
        for length in LENGTHS:
            tube = STRETCH_FROM + stretch(length) * (self.of["bar_tube"][:, :, 0] - STRETCH_FROM)
            step = 0.0 if self.broken == "sleeve" else length - HITCH
            for name, end, part in (("neck", tube.min(), neck), ("sleeve", tube.max(), sleeve + step)):
                inside = min(end - part.min(), part.max() - end)
                self.report.at_least(f"L {length:g}: tube's end inside the {name}, m", float(inside), 0.01)

    def _near_axis(self, node, radius):
        """The bar's yellow triangles that lie within a radius of its axis."""
        p = self.of[node] - [0, 0, BAR_HEIGHT]
        yellow = self._painted(np.flatnonzero(self.nodes == node), PAINT.yellow)
        return yellow & (np.linalg.norm(p[:, :, 1:], axis=2).max(1) < radius)

    def slot(self):
        if "gate_left" not in self.of:
            return
        left = -90 if self.broken != "gate" else 0
        still = np.concatenate([self.tug, *(self.of[w] for w in WHEELS)])
        opened = [turned_about(self.of["gate_left"], left, GATE), turned_about(self.of["gate_right"], 90, (GATE[0], -GATE[1]))]
        over = np.concatenate([still, *opened])
        self.report.at_least("slot: clear radius round the nose wheel, gates open", nearest_to_axis(over), CLEAR)
        behind = over[over[:, :, 0].min(1) < 0]
        self.report.at_least("lane behind the slot, half its width", self._half_lane(behind), 1.05)
        self.report.at_most("highest point close to the nose gear, x under 1.42", highest_before(still, 1.42), 1.2001)
        tree = tree_of(self.tug)
        met = sum(len(tree.overlap(tree_of(turned_about(self.of["gate_left"], -a, GATE)))) for a in range(0, 91, 10))
        self.report.near("gate: faces met on its way open", met, 0, 0)
        closed = self.of["gate_left"][:, :, 0]
        self.report.note("gate closed, along x", [float(closed.min().round(3)), float(closed.max().round(3))])

    def deck(self):
        """How far the centre deck stays under the white top of the arm beside it, which rises to the housing."""
        if "gate_left" not in self.of:
            return
        white = self._painted(np.flatnonzero(self.nodes == "tug"), PAINT.white)
        arm, whole, room = tree_of(self.tug[white]), tree_of(self.tug), {}
        height = lambda tree, x, y: (tree.ray_cast((x, y, 3), (0, 0, -1))[0] or (0, 0, -math.inf))[2]
        for x in np.arange(1.155, 3.40, 0.01):
            beside = height(arm, x, 1.15)  # none in the grooves between the panels, which are not white
            if beside > 0:
                room[round(float(x), 3)] = beside - max(height(whole, x, y) for y in (0.05, 0.50, 1.00, 1.04))
        worst = min(room, key=room.get)
        self.report.at_least("centre deck under the arm's top, x 1.15 to 3.40, m", float(room[worst]), 0.03)
        self.report.note("where that is, x, and at how many places it was measured", [worst, len(room)])

    @staticmethod
    def _half_lane(triangles):
        """How near to the middle line the triangles come."""
        y = triangles[:, :, 1]
        crossing = (y.min(1) < 0) & (y.max(1) > 0)
        return 0.0 if crossing.any() else float(np.abs(y).min())


def measure_tug(path, out, broken=""):
    model, report = glb.Glb(path), measure.Report()
    gates = Gates(model, report, KINDS[path.stem], broken)
    for check in (
        gates.standard, gates.file, gates.materials, gates.extent, gates.alike, gates.low_points, gates.lights, gates.wheels, gates.pieces,
        gates.yellow, gates.bar, gates.slot, gates.deck,
    ):  # fmt: skip
        check()
    report.write(out)
    return report
