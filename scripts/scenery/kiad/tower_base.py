"""KIAD control tower: the base building and its yard, one plan of zones cut into triangles once."""

import math
from collections import defaultdict
from itertools import pairwise

import numpy as np
from mathutils.geometry import delaunay_2d_cdt

from common.mesh import GROUND_ROWS, Solid, ground_shade, inside, normalised
from kiad.tower_paint import SPOTS, strip_v, tile_uv
from kiad.tower_sides import octagon, plain
from kiad.tower_sizes import (
    BAND,
    BAND_BARS,
    BAND_LIT,
    BAND_TO,
    BASE_FOOT,
    BASE_TURN,
    BAY,
    BAY_END,
    BLOCK_TONE,
    BLOCK_TOP,
    CAP,
    COOLERS,
    DENSITY,
    DRAIN,
    LOW_BAYS,
    LOW_LINE_Z,
    LOW_ROOF,
    LOW_ROOF_TOP,
    LOW_WINDOW,
    LOW_WINDOW_Z,
    MAIN,
    NORTH_LEG,
    NORTH_LEG_FROM,
    NORTH_P,
    NORTH_PANES,
    NORTH_Q,
    PARAPET,
    PLANT,
    ROOF_FROM,
    ROOF_SHADE,
    ROOFS,
    SEAMS,
    SHAFT,
    SKIRT,
    SOUTH_DOORS,
    STRIPS,
    WALL_SEAM,
    WALLS,
    WEST,
    Level,
)


# ================================================================ the base building
def in_box(p, box):
    return box[0] < p[0] < box[1] and box[2] < p[1] < box[3]


def turned(points, degrees):
    """Places of the plan turned anticlockwise."""
    t = math.radians(degrees)
    return [(x * math.cos(t) - y * math.sin(t), x * math.sin(t) + y * math.cos(t)) for x, y, *_ in points]


# The shaft in p and q, 5 cm inside its walls: the base ends there, so that no roof runs on inside the shaft.
SHAFT_HOLE = turned(octagon(Level(0.0, *SHAFT).off(0.05)), -BASE_TURN)


def zone_at(p):
    """The part of the base that stands at a place of the plan, or None."""
    for name, box in (("main", MAIN), ("plant", PLANT)):
        if in_box(p, box):
            return name
    for k, box in enumerate(WALLS):
        if in_box(p, box):
            return f"wall {k}"
    for k, box in enumerate(COOLERS):
        if in_box(p, box):
            return f"cooler {k}"
    if inside(p, SHAFT_HOLE):
        return None
    leg = NORTH_P[1] <= p[0] < NORTH_LEG and NORTH_LEG_FROM < p[1] < NORTH_Q[1]
    if in_box(p, (*NORTH_P, *NORTH_Q)) or leg:
        return "north"
    return "west" if in_box(p, WEST) else "low" if in_box(p, LOW_ROOF) else None


def from_rim(zone, p):
    """How far a place lies behind the nearest outer wall that carries a parapet."""
    if zone in ("main", "plant"):
        p0, p1, q0, q1 = MAIN if zone == "main" else PLANT
        return min(p[0] - p0, p1 - p[0], p[1] - q0, q1 - p[1])
    if zone == "west":
        return min(p[0] - WEST[0], WEST[3] - p[1])
    return min(p[0] - NORTH_P[0], NORTH_Q[1] - p[1])  # its east side has none: the roof runs out to the edge (May 2007)


def top_at(zone, p):
    """The height of a zone's top at a place."""
    kind, _, number = zone.partition(" ")
    if kind in ROOFS:
        head, begin, roof, level = ROOFS[kind]
        return float(np.interp(from_rim(zone, p), (0, PARAPET, ROOF_FROM, level), (head, head, begin, roof)))
    return LOW_ROOF_TOP if kind == "low" else (WALLS if kind == "wall" else COOLERS)[int(number)][4]


def bays(side):
    """The upper window band's panes along a side of the main block: ends in p or q from the south or west, narrow at the corners."""
    if side == "south":
        middle, count = (MAIN[0] + MAIN[1]) / 2, 12
        inner = [middle + BAY * (k - count / 2) for k in range(count + 1)]
        return [MAIN[0], *inner, MAIN[1]]
    end, count = BAND_TO[side]
    return [MAIN[2], *np.linspace(MAIN[2] + BAY_END, end, count + 1)]


def plan_lines():
    """Every line at which the plan is cut: outlines, the rings behind the parapets, the drain and the sides of all openings."""
    lines = []

    def loop(points):
        lines.extend(zip(points, [*points[1:], points[0]]))

    box = lambda p0, p1, q0, q1: [(p0, q0), (p1, q0), (p1, q1), (p0, q1)]
    for area in (MAIN, WEST, PLANT, LOW_ROOF, (*NORTH_P, *NORTH_Q), DRAIN, *(w[:4] for w in (*WALLS, *COOLERS))):
        loop(box(*area))
    loop(SHAFT_HOLE)
    lines.extend([((NORTH_P[1], NORTH_Q[1]), (NORTH_LEG, NORTH_Q[1])), ((NORTH_LEG, NORTH_Q[1]), (NORTH_LEG, 5.0))])
    lines.extend(((NORTH_P[0], a), (NORTH_P[0], b)) for a, b in pairwise(north_panes()))
    for area, kind in ((MAIN, "main"), (PLANT, "plant")):
        (p0, p1, q0, q1), reach = area, ROOFS[kind][3]
        for d in sorted({PARAPET, ROOF_FROM, min(ROOF_SHADE, reach), reach}):
            loop(box(p0 + d, p1 - d, q0 + d, q1 - d))
        lines.extend((a, b) for a, b in zip(box(*area), box(p0 + reach, p1 - reach, q0 + reach, q1 - reach)))
    for (p0, p1, q0, q1), reach in ((WEST, ROOFS["west"][3]), ((*NORTH_P, *NORTH_Q), ROOFS["north"][3])):
        north = p0 == NORTH_P[0]
        for d in (PARAPET, ROOF_FROM, reach):
            lines.extend([((p0 + d, q0), (p0 + d, q1 - d)), ((p0 + d, q1 - d), (NORTH_LEG if north else p1, q1 - d))])
        lines.append(((p0, q1), (p0 + reach, q1 - reach)))
    ends = lambda side: sorted({*bays(side), *(e for o in openings_of(side) for e in o[:2])})
    lines.extend(((a, MAIN[2]), (b, MAIN[2])) for a, b in pairwise(ends("south")))
    for side, p in (("west", MAIN[0]), ("east", MAIN[1])):
        lines.extend(((p, a), (p, b)) for a, b in pairwise(ends(side)))
    return lines


def openings_of(side):
    """Windows and doors under the band of a side of the main block: from, to, foot (None where it runs down into the ground), head, kind."""
    if side == "west":
        first, last, count = LOW_BAYS
        middles = first + (last - first) * (np.arange(count) + 0.5) / count
        return [*((q - LOW_WINDOW / 2, q + LOW_WINDOW / 2, *LOW_WINDOW_Z, "pane") for q in middles), (first, last, *LOW_LINE_Z, "line")]
    return SOUTH_DOORS if side == "south" else []


def north_panes():
    """The ends in q of the panes high on the north-west part's west wall."""
    first, last, count = NORTH_PANES
    return np.linspace(first, last, count + 1)


def in_north_panes(zone, side, at):
    """Whether a place of a base wall lies in the breadth of those panes."""
    return zone == "north" and side == "west" and NORTH_PANES[0] < at < NORTH_PANES[1]


def smooth_wall(z0, z1):
    """Texture of the plain metal wall between two cuts: a level seam where one lies there."""
    seam = next((s for s in SEAMS if z0 - 0.01 <= s <= z1 + 0.01), None)
    if seam is None:
        return lambda t, z: (0.5, strip_v("wall", 0.1))
    high = (STRIPS["wall"][1] - STRIPS["wall"][0]) / DENSITY
    return lambda t, z: (t / 8, strip_v("wall", (z - seam + WALL_SEAM - 0.03 * (seam == z0)) / high))


def block_wall(z0, z1):
    """Texture of the grey blocks. Two metres of it lie on the sheet, so the wall is cut every two metres; below ground it is plain."""
    first = 2.0 * math.floor((z0 + z1) / 4)
    return (lambda t, z: (0.5, strip_v("wall", 0.1))) if z1 <= 0 else (lambda t, z: (t / 8, strip_v("block", (z - first) / 2)))


def wall_look(zone, side, at, z0, z1):
    """What a piece of a base wall is: material, uv(place along the wall, z) and shade. side is where it looks, at its middle."""
    kind, middle = zone.split()[0], (z0 + z1) / 2
    up = lambda z: (z - BAND[0]) / (BAND[1] - BAND[0])
    if in_north_panes(zone, side, at) and BAND_BARS[0] < middle < BAND[1]:
        k = int(np.searchsorted(north_panes(), at))
        low, high = north_panes()[k - 1 : k + 1]
        return "glass", lambda t, z: tile_uv("bay", (t - low) / (high - low), up(z)), 1 - 0.07 * (3 * k % 7) / 6
    if kind == "main" and side != "north":
        ends = bays(side)
        k = int(np.searchsorted(ends, at)) - 1
        if BAND[0] < middle < BAND[1] and at < ends[-1]:
            low, high, lit = ends[k], ends[k + 1], k in BAND_LIT[side]
            low, high = (low, low + BAY) if k == 0 else (low, high) if high - low > 1 else (high - BAY, high)
            shade = 1 - 0.07 * ((3 * k + len(side)) % 7) / 6
            return "glass", lambda t, z: tile_uv("bay lit" if lit else "bay", (t - low) / (high - low), up(z)), shade
        for low, high, foot, head, what in openings_of(side):
            if low < at < high and (SKIRT if foot is None else foot) < middle < head:
                if what in ("pane", "line"):
                    return "glass" if what == "pane" else "pale", plain, 1.0
                if what == "door":
                    return "base", lambda t, z: (0.5, strip_v("door", 0.5)), 1.0
                name, foot = ("entry", 0.0) if what == "entry" else ("low", foot)
                return "glass", lambda t, z: tile_uv(name, (t - low) / (high - low), max(z - foot, 0) / (head - foot)), 1.0
    if kind == "cooler":
        if z0 < 0.3 - 1e-6 or z1 > 2.2 + 1e-6 or z1 - z0 < 1:
            return "base", lambda t, z: (0.5, strip_v("door", 0.5)), 1.0
        return "base", lambda t, z: tile_uv("louvre", 0.5 + (t - at) / 12, (z - z0) / (z1 - z0)), 1.0
    if kind in ("wall", "plant") and z1 > top_of(zone) - CAP + 0.01:
        return "pale", plain, 1.0
    if kind in ("wall", "plant") or (kind == "main" and side in ("south", "east") and z1 < BLOCK_TOP + 0.01):
        return "base", block_wall(z0, z1), BLOCK_TONE
    return "base", smooth_wall(z0, z1), 1.0


def top_of(zone):
    kind, _, number = zone.partition(" ")
    return ROOFS[kind][0] if kind in ROOFS else LOW_ROOF_TOP if kind == "low" else (WALLS if kind == "wall" else COOLERS)[int(number)][4]


def wall_cuts(zone, side, at):
    """The heights at which a base wall is cut."""
    kind = zone.split()[0]
    cuts = {*GROUND_ROWS, 2.0, BLOCK_TOP, 3.3, 4.9, 7.7}
    if kind in ("wall", "plant"):
        return {*GROUND_ROWS, 2.0, 4.0, top_of(zone) - CAP}
    if kind == "cooler":
        return {0.0, 0.30, 2.2} if top_of(zone) > 2.3 else {0.0, 0.30}
    if kind == "main" and side in ("south", "east"):
        cuts.discard(3.3)
    if in_north_panes(zone, side, at):
        cuts |= {BAND_BARS[0], BAND[1]}
    if kind == "main" and side != "north":
        cuts |= {z for low, high, foot, head, _ in openings_of(side) if low < at < high for z in (foot, head) if z}
    return cuts if kind == "main" and side in ("south", "east") else cuts - {2.0, BLOCK_TOP}


def build_base():
    """The base building and its yard as one closed shape for each part that stands alone."""
    solid = Solid("base building")
    points, faces, zones = cut_plan()
    tops = [None if zone is None else [top_at(zone, points[i]) for i in face] for face, zone in zip(faces, zones)]
    edges = defaultdict(list)
    for t, face in enumerate(faces):
        for k in range(3):
            edges[tuple(sorted((face[k], face[(k + 1) % 3])))].append((t, face[k], face[(k + 1) % 3]))
    walls, rows = [], defaultdict(set)
    for beside in edges.values():
        found = []
        for t, i, j in beside:
            high = [BASE_FOOT] * 2 if tops[t] is None else [tops[t][faces[t].index(v)] for v in (i, j)]
            found.append((high, i, j, zones[t]))
        if len(found) == 1:  # the hull's own edge, with nothing outside
            found.append(([BASE_FOOT] * 2, *beside[0][:0:-1], None))
        one, two = found
        two = (two[0][::-1], two[2], two[1], two[3])  # both now run the same way
        if max(abs(a - b) for a, b in zip(one[0], two[0])) < 1e-4:
            continue
        # The triangle runs anticlockwise, so its outside lies on the right of its edge.
        (high, i, j, zone), low = (one, two[0]) if sum(one[0]) > sum(two[0]) else ((two[0][::-1], two[2], two[1], two[3]), one[0][::-1])
        if min(above - below for above, below in zip(high, low)) < -1e-4:
            raise ValueError(f"two roofs cross between {points[i]} and {points[j]}")
        walls.append((i, j, low, high, zone))
        middle, side = (points[i] + points[j]) / 2, side_of(points[j] - points[i])
        cuts = sorted(z for z in wall_cuts(zone, side, middle[int(side in ("west", "east"))]) if max(low) + 1e-3 < z < min(high) - 1e-3)
        walls[-1] += (cuts, side)
        for v, below, above in zip((i, j), low, high):
            rows[v] |= {round(below, 5), round(above, 5), *(round(z, 5) for z in cuts)}
    for wall in walls:
        stand(solid, points, rows, wall)
    for face, zone, top in zip(faces, zones, tops):
        if zone is not None:
            cover(solid, [points[i] for i in face], zone, top)
    return turn_solid(solid, BASE_TURN)


def cut_plan():
    """The plan's triangles, anticlockwise, and the zone of each."""
    lines = plan_lines()
    found, _, faces, *_ = delaunay_2d_cdt([p for a in lines for p in a], [(2 * k, 2 * k + 1) for k in range(len(lines))], [], 0, 1e-5)
    points, kept = [np.round(np.array(p, float), 5) for p in found], []
    for face in faces:
        a, b, c = (points[i] for i in face)
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        kept.append(list(face) if area > 0 else list(face)[::-1])
    return points, kept, [zone_at(sum(points[i] for i in face) / 3) for face in kept]


def side_of(way):
    """Where a wall looks whose outside lies on the right of its way."""
    out = (way[1], -way[0])
    if abs(out[0]) > abs(out[1]):
        return "east" if out[0] > 0 else "west"
    return "north" if out[1] > 0 else "south"


def stand(solid, points, rows, wall):
    """One wall of the plan, cut at its rows. At both ends it takes in the corners of the walls beside it."""
    i, j, low, high, zone, cuts, side = wall
    axis = int(side in ("west", "east"))
    at = (points[i][axis] + points[j][axis]) / 2
    heights = [[round(below, 5), *(round(z, 5) for z in cuts), round(above, 5)] for below, above in zip(low, high)]
    out = np.array([points[j][1] - points[i][1], points[i][0] - points[j][0], 0])
    for n in range(len(cuts) + 1):
        ends = [[z for z in sorted(rows[v]) if h[n] - 1e-6 <= z <= h[n + 1] + 1e-6] for v, h in zip((i, j), heights)]
        if all(len(e) < 2 for e in ends):
            continue
        z0, z1 = min(e[0] for e in ends), max(e[-1] for e in ends)
        material, uv, shade = wall_look(zone, side, at, z0, z1)
        place = lambda p, axis=axis, uv=uv: uv(p[axis], p[2])
        solid.strip(*([np.array([*points[v], z]) for z in e] for v, e in zip((i, j), ends)), material, out, uv=place,
                    normals=normalised(out), shade=lambda p, shade=shade: shade * ground_shade(p[2]))  # fmt: skip


def cover(solid, corner, zone, top):
    """The top of one triangle of the plan, and its underside in the ground."""
    kind, middle = zone.split()[0], sum(corner) / 3
    material, uv, shade = "pale", lambda p: SPOTS["pale"][1], lambda p: 1.0
    if kind in ROOFS:
        d = from_rim(zone, middle)
        if d < ROOF_FROM:
            capped = d > PARAPET or kind != "plant"
            material = "pale" if not capped else "grey" if d < PARAPET else "base"
            uv, shade = plain, lambda p: 0.85 if d > PARAPET else 1.0
        else:
            shade = lambda p: float(np.interp(from_rim(zone, p), (ROOF_FROM, ROOF_SHADE), (0.85, 1)))
            if kind == "main" and in_box(middle, DRAIN):
                uv = lambda p: (p[1] / 8, strip_v("drain", (p[0] - DRAIN[0]) / (DRAIN[1] - DRAIN[0])))
    elif kind == "cooler":
        material, uv = "grey", plain
    solid.face([(*p, z) for p, z in zip(corner, top)], material, [uv(p) for p in corner], None, [shade(p) for p in corner])
    solid.face([(*p, BASE_FOOT) for p in corner[::-1]], "base", None, None, 0.588)


def turn_solid(solid, degrees):
    """A shape turned round the axis, anticlockwise from above."""
    t = math.radians(degrees)
    turn = np.array([[math.cos(t), -math.sin(t), 0], [math.sin(t), math.cos(t), 0], [0, 0, 1]])
    solid.points = [turn @ p for p in solid.points]
    solid.triangles = [(ids, material, uvs, [turn @ n for n in normals], shades) for ids, material, uvs, normals, shades in solid.triangles]
    return solid
