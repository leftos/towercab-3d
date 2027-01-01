"""KJFK Constellation: the brief's gates on the finished GLB, as it lies on disk.

Shape and place are here; constellation_checks_look has paints, the sheet and the windows. The numbers compared with are written out here from
docs/modelling/briefs/kjfk-constellation.md, "brief", and not taken from the build. Whatever there are several of is looked for one by one, each
at its own place.
"""

import itertools
import json
import math
from typing import NamedTuple

import numpy as np
from common import glb, measure
from kjfk import constellation_checks_look
from mathutils import Vector
from mathutils.bvhtree import BVHTree

NOSE = 15.2
SIDES = {-1: "starboard", 1: "port"}
PLAN = {  # of wing and tail plane: y, and s of the front and the rear edge there
    "wing": {6.1: (14.4, 18.9), 11.8: (14.4, 18.1), 18: (14.4, 17.3), 22.0: (14.4, 16.8)},
    "tail plane": {3.85: (32.05, 34.55), 6.9: (32.4, 34.4)},
}  # fmt: skip
WING_TIP = (15.0, 16.4)
STRAIGHT = (2.6, 22.0)  # between these the wing's front edge is straight and square to the body
FINS = {"starboard fin": (-6.9, 2.95), "middle fin": (0.0, None), "port fin": (6.9, 2.95)}  # y, and h of its foot where it has one
ENGINES = {  # y, s of the front face, h of the middle, and how far its first blade is turned from upright
    "starboard outer": (-11.8, 12.0, 3.60, 0), "starboard inner": (-6.1, 11.2, 3.15, 40),
    "port inner": (6.1, 11.2, 3.15, 40), "port outer": (11.8, 12.0, 3.60, 0),
}  # fmt: skip
WHEELS = {  # s, y, diameter, width
    "nose wheel, starboard": (3.0, -0.25, 0.85, 0.30), "nose wheel, port": (3.0, 0.25, 0.85, 0.30),
    "starboard leg, outer wheel": (16.0, -6.5, 1.25, 0.42), "starboard leg, inner wheel": (16.0, -5.7, 1.25, 0.42),
    "port leg, inner wheel": (16.0, 5.7, 1.25, 0.42), "port leg, outer wheel": (16.0, 6.5, 1.25, 0.42),
}  # fmt: skip
NAMED = {  # wing and tail plane: at each y the thickness and the height of the middle
    "wing": {6.1: (0.72, 3.35), 11.8: (0.58, 3.75), 18: (0.40, 4.15), 22.0: (0.25, 4.45)},
    # 0.30 at the root and 0.15 outside: straight between them, the root taken just outside the fillet
    "tail plane": {1.1: (0.293, 4.35), 3.85: (0.225, 4.35), 6.9: (0.15, 4.35)},
}  # fmt: skip
TAIL_HALF_SPAN = 7.6  # with the round stubs; 15.2 across
BRACES = {"nose": 0.0, "starboard": -6.1, "port": 6.1}  # y of each leg's drag brace
NEIGHBOURS = ("flight-center", "hotel-wings")  # what stands beside it
SECTIONS = {  # width and height of the middle
    1.2: (None, 3.60), 10: (3.53, None), 18: (3.53, 3.65), 24: (None, 3.42), 33: (1.00, 3.72), 34.4: (0.76, None), 35.2: (0.44, None),
}  # fmt: skip
IN_FLIGHT_CENTER = {"port wing tip": (18.1, -27.0), "starboard wing tip": (63.1, -19.0), "nose tip": (38.0, -8.2)}  # u and v
CLEAR = {"outer": 1.0, "inner": 0.7}  # how high the lowest blade tip of a propeller has to be
FAR = 30.0


class Part(NamedTuple):
    """One closed shape of the finished model."""

    corners: np.ndarray
    names: np.ndarray  # the material of each triangle
    low: np.ndarray
    high: np.ndarray

    @property
    def middle(self):
        return (self.low + self.high) / 2

    def holds(self, *paints):
        return set(paints) <= set(self.names)


def parts_of(model):
    names = np.array([m["name"] for m in model.materials])[model.material]
    found = []
    for shell in measure.shells(model):
        p = model.corners[shell["triangles"]]
        found.append(Part(p, names[shell["triangles"]], p.min((0, 1)), p.max((0, 1))))
    return found


def tree_of(corners):
    return BVHTree.FromPolygons(corners.reshape(-1, 3).tolist(), np.arange(3 * len(corners)).reshape(-1, 3).tolist())


# ================================================================ extents and sections
def measure_extent(report, model):
    p = model.corners.reshape(-1, 3)
    for name, value, target in (
        ("X, nose", p[:, 0].max(), 15.2), ("X, tail", p[:, 0].min(), -20.2), ("Y, port", p[:, 1].max(), 22.86),
        ("Y, starboard", p[:, 1].min(), -22.86), ("h, foot", p[:, 2].min(), -0.4), ("h, top", p[:, 2].max(), 7.5),
    ):  # fmt: skip
        report.near(f"extent: {name}", value, target, 0.05)


def cut(part, axis, at):
    """Where a plane square to one of the three axes cuts a shape's edges."""
    p, found = part.corners, []
    for a, b in ((p[:, i], p[:, (i + 1) % 3]) for i in range(3)):
        met = (a[:, axis] - at) * (b[:, axis] - at) < 0
        share = (at - a[met, axis]) / (b[met, axis] - a[met, axis])
        found.append(a[met] + share[:, None] * (b[met] - a[met]))
    return np.concatenate(found) if any(map(len, found)) else np.zeros((1, 3))


def section(part, s):
    """Where the plane across the aircraft at s cuts a shape's edges: y and h."""
    return cut(part, 0, NOSE - s)[:, 1:]


def measure_fuselage(report, parts):
    body = max(parts, key=lambda part: part.high[0] - part.low[0])
    for s, (wide, middle) in SECTIONS.items():
        ring = section(body, s + 1e-4)
        if wide:
            report.near(f"fuselage at s {s:g}: width", np.ptp(ring[:, 0]), wide, 0.02)
        if middle:
            report.near(f"fuselage at s {s:g}: h of its middle", (ring[:, 1].min() + ring[:, 1].max()) / 2, middle, 0.03)
    report.at_most("fuselage: farthest from round and upright, m", max(out_of_round(section(body, s + 1e-4)) for s in range(1, 35)), 0.02)
    behind = NOSE - body.corners[:, :, 0].mean(1) > 1.1  # from the nose cone back, window cells apart, nothing but the metal
    other = int((behind & ~np.isin(body.names, ("bare_metal", "aircraft_glass"))).sum())
    report.near("fuselage behind s 1.1: triangles of another material than bare_metal", other, 0, 0)


def out_of_round(ring):
    middle = (ring.min(0) + ring.max(0)) / 2
    r = np.linalg.norm(ring - middle, axis=1)
    return float(max(np.ptp(r), abs(middle[0])))


def planes(parts):
    """Wing and tail plane: what is wider than 10 m, nearest to where each has its middle."""
    broad = [part for part in parts if part.high[1] - part.low[1] > 10]
    return [min(broad, key=lambda q, s=s: abs(NOSE - q.middle[0] - s)) for s in (17.0, 33.2)]


def measure_plan(report, parts):
    """The outline of wing and tail plane from above, on each half by itself."""
    for name, part in zip(PLAN, planes(parts)):
        for (sign, side), (y, edges) in itertools.product(SIDES.items(), PLAN[name].items()):
            ring = NOSE - cut(part, 1, sign * (y + 1e-4))[:, 0]
            report.near(f"{side} {name} at y {y:g}: s of its front edge", ring.min(), edges[0], 0.05)
            report.near(f"{side} {name} at y {y:g}: s of its rear edge", ring.max(), edges[1], 0.05)


def measure_ends(report, parts):
    """The wing's tips and its straight front edge, and the tail plane's rear edge beside the body, on each half by itself."""
    wing, tail = planes(parts)
    for sign, side in SIDES.items():
        tip = NOSE - wing.corners[wing.corners[:, :, 1] * sign > 22.855][:, 0]
        report.near(f"{side} wing's tip: s of its front corner", tip.min(), WING_TIP[0], 0.05)
        report.near(f"{side} wing's tip: s of its rear corner", tip.max(), WING_TIP[1], 0.05)
        fronts = [NOSE - cut(wing, 1, sign * y)[:, 0].max() for y in np.linspace(STRAIGHT[0], STRAIGHT[1] - 0.01, 40)]
        report.at_most(f"{side} wing's front edge: farthest from straight and square to the body", np.abs(np.array(fronts) - 14.4).max(), 0.05)
        root = cut(tail, 1, sign * 0.301)
        rear = root[root[:, 0] < root[:, 0].min() + 0.005]
        report.near(f"tail plane's rear edge at its root, {side}: thickness", np.ptp(rear[:, 2]), 0.04, 0.01)


def thickest(tree, cut_points):
    """The thickness of a section and the height of its middle where it is thickest, found with rays straight down and up."""
    best = (0.0, 0.0)
    x, y = cut_points[:, 0], cut_points[0, 1]
    for at in np.linspace(x.min(), x.max(), 202)[1:-1]:
        top = tree.ray_cast(Vector((at, y, 20.0)), Vector((0, 0, -1)))[0]
        low = tree.ray_cast(Vector((at, y, -10.0)), Vector((0, 0, 1)))[0]
        if top is not None and low is not None and top.z - low.z > best[0]:
            best = (top.z - low.z, (top.z + low.z) / 2)
    return best


def measure_thickness(report, parts):
    """How thick wing and tail plane are and how high their middle lies, along the span and on each half; and how far out the tail plane ends."""
    for (name, places), part in zip(NAMED.items(), planes(parts)):
        tree = tree_of(part.corners)
        for (sign, side), (y, (thick, middle)) in itertools.product(SIDES.items(), places.items()):
            found = thickest(tree, cut(part, 1, sign * (y - 1e-4)))
            report.near(f"{side} {name} at y {y:g}: thickness", found[0], thick, 0.02)
            report.near(f"{side} {name} at y {y:g}: h of its middle", found[1], middle, 0.03)
    tail = planes(parts)[1]
    for sign, side in SIDES.items():
        report.near(f"{side} tail plane's tip: metres from the axis", (tail.corners[:, :, 1] * sign).max(), TAIL_HALF_SPAN, 0.05)


# ================================================================ counts, one by one
def measure_fins(report, parts):
    """A fin is upright, higher than long, thinner than 0.3 m."""
    size = lambda part: part.high - part.low
    fins = [part for part in parts if size(part)[2] > 2 and size(part)[0] > 1.5 and size(part)[1] < 0.3]
    report.near("fins: how many", len(fins), 3, 0)
    for name, (y, foot) in FINS.items():
        mine = next((part for part in fins if abs(part.middle[1] - y) < 0.05), None)
        report.near(f"{name}: stands at its place", int(mine is not None), 1, 0)
        if mine is None:
            continue
        report.near(f"{name}: h of its top", mine.high[2], 7.5, 0.05)
        report.near(f"{name}: length", size(mine)[0], 2.9, 0.06)
        report.near(f"{name}: s of its middle", NOSE - mine.middle[0], 33.9, 0.05)
        report.near(f"{name}: thickness", size(mine)[1], 0.20, 0.03)
        if foot is not None:
            report.near(f"{name}: h of its foot", mine.low[2], foot, 0.05)


def front_line(parts, y):
    """A fin's front edge as a function of the height: X there. Without that fin it lies nowhere."""
    fin = next((q for q in parts if abs(q.middle[1] - y) < 0.05 and q.high[2] - q.low[2] > 2 and q.high[1] - q.low[1] < 0.3), None)
    return lambda h: cut(fin, 2, h)[:, 0].max() if fin else NOSE


def measure_engines(report, parts):
    """Each engine with its ring, its dark disc and its three blades, and how low its propeller comes."""
    bodies = [part for part in parts if part.holds("black_rubber", "bare_metal") and 1.4 < part.high[1] - part.low[1] < 1.6]
    blades = [part for part in parts if part.holds("blade_grey")]
    report.near("engines: how many", len(bodies), 4, 0)
    report.near("blades: how many", len(blades), 12, 0)
    for name, (y, front, h, turn) in ENGINES.items():
        mine = next((part for part in bodies if abs(part.middle[1] - y) < 0.05 and abs(NOSE - part.high[0] - front) < 0.05), None)
        report.near(f"{name} engine: stands at its place", int(mine is not None), 1, 0)
        if mine is not None:
            report.near(f"{name} engine: width", mine.high[1] - mine.low[1], 1.50, 0.02)
            report.near(f"{name} engine: s of its end", NOSE - mine.low[0], 17.8, 0.05)
            disc = mine.corners[mine.names == "black_rubber"][:, :, 0]
            report.near(f"{name} engine: how deep its dark disc lies", mine.high[0] - disc.min(), 0.25, 0.02)
            ring = cut(mine, 0, NOSE - front - 0.46)[:, 2]
            report.near(f"{name} engine: h of its body's middle", (ring.min() + ring.max()) / 2, h, 0.02)
        measure_blades(report, name, blades, np.array([NOSE - front + 0.8, y, h]), turn)


def measure_blades(report, name, blades, hub, turn):
    lowest = []
    for number in range(3):
        angle = math.radians(turn + 120 * number)
        tip = hub + 2.565 * np.array([0, math.sin(angle), math.cos(angle)])
        off = [np.linalg.norm(part.corners.reshape(-1, 3) - tip, axis=1).min() for part in blades]
        best = int(np.argmin(off)) if off else None
        report.at_most(f"{name} propeller, blade {number + 1}: metres from its tip's place", off[best] if off else 99.0, 0.05)
        if off and off[best] < 0.5:
            mine = blades[best]
            lowest.append(mine.low[2])
            report.near(f"{name} propeller, blade {number + 1}: its tip is pale", int(mine.holds("pale_part")), 1, 0)
            up = np.array([0, math.sin(angle), math.cos(angle)])
            report.near(f"{name} propeller, blade {number + 1}: width", widest_ring(mine, hub, up), 0.50, 0.01)
    report.at_least(f"{name} propeller: h of its lowest tip", min(lowest, default=-99.0), CLEAR[name.split()[1]])


def widest_ring(blade, hub, up):
    """The widest of a blade's sections: its corners lie in rings, each at one distance from the hub's axis."""
    p = np.unique(blade.corners.reshape(-1, 3).round(4), axis=0)
    reach = ((p - hub) @ up).round(2)
    return max(float(np.linalg.norm(p[reach == r][:, None] - p[reach == r][None], axis=2).max()) for r in np.unique(reach))


# ================================================================ the small parts, one by one
def found_one(report, name, parts, fits):
    """The one part that fits, with the gate that it stands at its place."""
    mine = next((part for part in parts if fits(part)), None)
    report.near(f"{name}: stands at its place", int(mine is not None), 1, 0)
    return mine


def wide(part, axis=1):
    return part.high[axis] - part.low[axis]


def measure_mast(report, parts):
    body = max(parts, key=lambda part: wide(part, 0))
    fits = lambda q: wide(q) < 0.15 and wide(q, 2) > 0.5 and np.hypot(NOSE - q.middle[0] - 4.7, q.middle[1]) < 0.05 and q.low[2] > 4
    mine = found_one(report, "mast", parts, fits)
    if mine is not None:
        report.near("mast: length", wide(mine, 0), 0.06, 0.01)
        report.near("mast: width", wide(mine), 0.06, 0.01)
        report.near("mast: how high it stands over the crown", mine.high[2] - section(body, 4.7)[:, 1].max(), 0.9, 0.02)


def measure_scoops(report, parts):
    """On top of each engine's cowling a scoop, which begins within a metre behind the front face."""
    bodies = [part for part in parts if part.holds("black_rubber", "bare_metal") and 1.4 < wide(part) < 1.6]
    for name, (y, front, _, _) in ENGINES.items():
        fits = lambda q, y=y, front=front: (
            q.holds("black_rubber", "bare_metal") and 0.2 < wide(q) < 0.6 and abs(q.middle[1] - y) < 0.05 and 0 < NOSE - q.high[0] - front < 1.0
        )
        mine = found_one(report, f"{name} scoop", parts, fits)
        if mine is None:
            continue
        report.near(f"{name} scoop: width", wide(mine), 0.40, 0.02)
        top = next((q.high[2] for q in bodies if abs(q.middle[1] - y) < 0.05), 99.0)
        report.at_least(f"{name} scoop: how far it stands out over the engine's top", mine.high[2] - top, 0.1)


def measure_housings(report, parts):
    for side, y in (("starboard", -6.1), ("port", 6.1)):
        fits = lambda q, y=y: set(q.names) == {"bare_metal"} and 0.8 < wide(q) < 1.4 and wide(q, 0) > 3 and abs(q.middle[1] - y) < 0.05
        mine = found_one(report, f"{side} gear housing", parts, fits)
        if mine is not None:
            report.near(f"{side} gear housing: width", wide(mine), 1.10, 0.02)
            report.near(f"{side} gear housing: s of its end", NOSE - mine.low[0], 19.0, 0.05)


def measure_braces(report, parts):
    """On each leg a bar that runs aslant, thinner than the leg."""
    for name, y in BRACES.items():
        fits = lambda q, y=y: set(q.names) == {"bare_metal"} and wide(q) < 0.14 and abs(q.middle[1] - y) < 0.05 and q.middle[2] < 3
        mine = found_one(report, f"{name} drag brace", parts, fits)
        if mine is not None:
            p = np.unique(mine.corners.reshape(-1, 3).round(4), axis=0)
            p = p - p.mean(0)
            along = np.linalg.svd(p, full_matrices=False)[2][0]
            report.near(f"{name} drag brace: thickness", 2 * np.linalg.norm(p - np.outer(p @ along, along), axis=1).max(), 0.10, 0.01)


def measure_wheels(report, parts):
    """Tyres that stand on the apron, each with a foot of its own below it."""
    tyres = [part for part in parts if part.holds("pale_part", "black_rubber")]
    feet = [part for part in parts if set(part.names) == {"black_rubber"}]
    report.near("wheels: how many", len(tyres), 6, 0)
    for name, (s, y, round_, wide) in WHEELS.items():
        mine = next((t for t in tyres if np.hypot(NOSE - t.middle[0] - s, t.middle[1] - y) < 0.03), None)
        report.near(f"{name}: stands at its place", int(mine is not None), 1, 0)
        foot = next((f for f in feet if np.hypot(NOSE - f.middle[0] - s, f.middle[1] - y) < 0.03), None)
        report.near(f"{name}: h of its foot in the ground", foot.low[2] if foot else 99.0, -0.4, 0.01)
        if mine is not None:
            report.near(f"{name}: h of the tyre's lowest point", mine.low[2], 0.0, 0.01)
            report.near(f"{name}: diameter", mine.high[2] - mine.low[2], round_, 0.02)
            report.near(f"{name}: width", mine.high[1] - mine.low[1], wide, 0.02)


def measure_mirror(report, parts):
    """The port half against the starboard one: every shape but the blades, which all turn the same way, has a twin across the axis."""
    still = [part for part in parts if not part.holds("blade_grey")]
    alone = 0
    for part in still:
        box = np.array([part.low * [1, -1, 1], part.high * [1, -1, 1]])
        low, high = box.min(0), box.max(0)
        alone += not any(max(abs(q.low - low).max(), abs(q.high - high).max()) < 0.01 for q in still)
    report.near("shapes without a twin across the axis, blades apart", alone, 0, 0)


def measure_joined(report, parts):
    """All shapes have to hang together: from the longest on, whatever it meets, and what that meets."""
    trees = [tree_of(part.corners) for part in parts]
    queue = [max(range(len(parts)), key=lambda i: parts[i].high[0] - parts[i].low[0])]
    held = set(queue)
    while queue:
        i = queue.pop()
        near = [j for j, q in enumerate(parts) if j not in held and (q.low <= parts[i].high).all() and (q.high >= parts[i].low).all()]
        fresh = [j for j in near if trees[i].overlap(trees[j])]
        held.update(fresh)
        queue += fresh
    lost = [parts[i].middle.round(1).tolist() for i in range(len(parts)) if i not in held]
    report.near("pieces that touch nothing", len(lost), 0, 0)
    if lost:
        report.note("where they are, first ten", lost[:10])


# ================================================================ beside the neighbours
def metres(latitude):
    """How long a degree of latitude and of longitude is there (WGS84)."""
    a = math.radians(latitude)
    return 111132.92 - 559.82 * math.cos(2 * a) + 1.175 * math.cos(4 * a), 111412.84 * math.cos(a) - 93.5 * math.cos(3 * a)


def onto(place, other):
    """Turns points of a model that stands at place into the frame of the one at other. Both are entries' positions from a manifest."""
    north, east = ((place[key] - other[key]) * m for key, m in zip(("lat", "lon"), metres(other["lat"])))
    axis, turn = math.radians(other["rotation"]), math.radians(other["rotation"] - place["rotation"])
    shift = np.array([north * math.cos(axis) + east * math.sin(axis), north * math.sin(axis) - east * math.cos(axis), 0])
    c, s = math.cos(turn), math.sin(turn)
    return lambda points: np.asarray(points) @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) + shift


def measure_place(report, model, position, flight_center):
    """Wing tips and nose in the Flight Center's frame."""
    p = onto(position, flight_center)(model.corners.reshape(-1, 3))
    own = model.corners.reshape(-1, 3)
    far = {side: own[:, 1] * side > (own[:, 1] * side).max() - 0.01 for side in SIDES}
    tips = {f"{name} wing tip": p[far[side]][own[far[side], 0].argmax()] for side, name in SIDES.items()}  # its front corner, s 15.0
    spots = tips | {"nose tip": p[own[:, 0].argmax()]}
    for name, (u, v) in IN_FLIGHT_CENTER.items():
        report.near(f"{name} in the Flight Center's frame, u", spots[name][0], u, 0.5)
        report.near(f"{name} in the Flight Center's frame, v", spots[name][1], v, 0.5)


def spread(corners, step=0.5):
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


def clearance_groups(parts):
    """Every shape of the model in a named group: body, wing and tail with their fins on either side, and all the rest by the side it is on."""
    wing, tail = planes(parts)
    fins = [q for q in parts if abs(q.middle[1]) > 6.5 and q.middle[0] < -15]
    body = max(parts, key=lambda q: q.high[0] - q.low[0])
    rest = [q for q in parts if not any(q is other for other in (body, wing, tail, *fins))]
    groups = {"fuselage": [body.corners]}
    for sign, side in SIDES.items():
        mine = lambda q, sign=sign: q.corners[(q.corners[:, :, 1].mean(1) * sign) > 0]
        groups |= {f"{side} wing": [mine(wing)], f"{side} tail and fin": [mine(tail), *(q.corners for q in fins if q.middle[1] * sign > 0)]}
        groups[f"{side} engines, propellers and gear"] = [q.corners for q in rest if q.middle[1] * sign > 0.01]
    groups["middle fin, mast and what else stands on the axis"] = [q.corners for q in rest if abs(q.middle[1]) <= 0.01]
    return {name: corners for name, corners in groups.items() if corners}


def measure_neighbours(report, parts, position, entries, folder):
    """The distance over the ground from every group of shapes to each neighbour."""
    groups = clearance_groups(parts)
    for name in NEIGHBOURS:
        report.near(f"manifest: lists {name}", int(name in entries), 1, 0)
    for entry in (entries[name] for name in NEIGHBOURS if name in entries):
        moved = onto(entry["position"], position)(glb.Glb(folder / entry["modelFile"]).corners.reshape(-1, 3)).reshape(-1, 3, 3)
        moved = moved[moved[:, :, 2].max(1) > 0]
        tree = tree_of(moved)
        for name, corners in groups.items():
            points = spread(np.concatenate(corners))
            found = [tree.find_nearest(Vector(p), FAR) for p in points]
            best = min(range(len(points)), key=lambda i: FAR if found[i][3] is None else found[i][3])
            far = found[best][3] if found[best][3] is not None else FAR
            report.at_least(f"{name}: metres to {entry['id']}", far, 0.5)
            report.note(f"{name}: where it is nearest to {entry['id']}", points[best].round(2).tolist())


def measure_all(path, out, position, folder):
    """Runs every gate and writes them beside their targets. position is the manifest's for this model, folder the airport's mod folder."""
    model = glb.Glb(path)
    report, parts = measure.Report(), parts_of(model)
    measure.standard(report, model, 25_000, megabytes=1.5, side=1024, images=1, materials=6)
    measure_extent(report, model)
    measure_fuselage(report, parts)
    measure_plan(report, parts)
    measure_ends(report, parts)
    measure_thickness(report, parts)
    measure_fins(report, parts)
    measure_engines(report, parts)
    measure_mast(report, parts)
    measure_scoops(report, parts)
    measure_housings(report, parts)
    measure_braces(report, parts)
    measure_wheels(report, parts)
    measure_mirror(report, parts)
    measure_joined(report, parts)
    entries = {e["id"]: e for e in json.loads((folder / "manifest.json").read_text(encoding="utf-8"))["models"]}
    if "flight-center" in entries:  # without it measure_neighbours is red
        measure_place(report, model, position, entries["flight-center"]["position"])
    measure_neighbours(report, parts, position, entries, folder)
    constellation_checks_look.measure_look(report, model)
    constellation_checks_look.measure_fin_ends(report, model, {name: front_line(parts, y) for name, (y, _) in FINS.items()})
    report.write(out)
    return report
