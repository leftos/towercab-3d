"""KJFK TWA Flight Center: the two side wings with canopy, hollow wall, door bays and end fins, and the annexe on the south.

A wing is one closed shape. Along the canopy's edge a section is carried: over it the canopy's top up to the roof, under it the soffit
and the hollow wall down to the ground. The roof lies level from there to the rear edge, and stops at the foot of the side window. The
annexe is part of the south wing: its rear edge goes round it.

"brief" is docs/modelling/briefs/kjfk-flight-center.md, "D" the measured drawings HABS NY-6371 (sheets 12, 13, 15 and 18), "cut" the
laser scan of 2017, both halves laid on each other. v is positive in all tables; the south wing is built on the north side and mirrored.
"""

from itertools import pairwise

import numpy as np
from common.mesh import Solid, ground_shade, normalised
from kjfk import flight_center_forms as forms
from kjfk import flight_center_pictures as pictures
from kjfk.flight_center_glass import FRONT_HALF, REAR_HALF, side_lines
from kjfk.flight_center_piers import Shells, mirrored
from mathutils.geometry import delaunay_2d_cdt

ROOF_H = 4.78  # brief, L
SKIRT = -4.91  # a little apart for each kind of part, so that no two undersides lie in one plane
DOOR_SKIRT, RIB_SKIRT, FIN_SKIRT, FIN_ROOF_SKIRT = -4.88, -4.85, -4.82, -4.79
ROWS = (0.0, 0.15, 0.30, 1.40)  # where the darkening at the ground changes

# ---------------------------------------------------------------- plans, u and v
CANOPY = [  # the canopy's edge (brief); it begins inside the fin's front wall, which it meets 2.4 m behind the tip (M, November 2020), and runs on
    # in behind the front pier (cut, D sheet 12)
    (-55.35, 74.05), (-55.6, 73.3), (-55.2, 71.95), (-51.4, 67.1), (-47.2, 60.6), (-43.5, 53.6), (-40.0, 46.2), (-37.5, 39.9), (-35.3, 32.8),
    (-33.5, 26.2), (-32.7, 23.4), (-30.9, 20.7), (-29.2, 19.3), (-27.5, 18.0), (-26.2, 16.9), (-25.3, 15.9),
]  # fmt: skip
# The way the edge would run on without that bend: the section stays square to it, so that it does not fold.
GUIDE = (-56.45, 74.0), (-56.0, 73.3), (-55.3, 71.95)
# From the last but four of those points on the section shrinks: its width, the height of the edge's underside and of the roof (D sheets 12, 13).
SHRINKS = ((1, 2.75, 4.78), (0.76, 2.6, 4.45), (0.48, 2.25, 3.85), (0.28, 1.8, 2.95), (0.18, 1.4, 1.9))
# The rear edge from the pier to the fin's tip (brief, O), in runs that meet in sharp corners. A run marked True is one smooth curve.
NORTH_REAR = [
    (True, [(12.6, 31.9), (8.3, 35.5), (2.8, 39.6), (-1.6, 43.3), (-4.6, 47.5), (-9.0, 52.9), (-13.7, 58.1), (-17.9, 62.4), (-22.4, 66.2),
            (-26.7, 69.3), (-31.6, 71.9), (-36.8, 74.4), (-41.2, 75.7), (-45.9, 76.7), (-50.3, 77.0), (-54.5, 76.5), (-56.9, 75.5)]),
]  # fmt: skip
SOUTH_REAR = [  # the same with the annexe
    (True, [(12.8, 31.9), (8.9, 34.6), (2.8, 39.7)]),
    (False, [(2.8, 39.7), (16.4, 52.0)]),
    (True, [(16.4, 52.0), (12.5, 56.2), (6.8, 61.2), (1.4, 65.4), (-4.2, 68.5), (-8.3, 70.6)]),
    (False, [(-8.3, 70.6), (-13.5, 67.6), (-16.1, 72.2), (-19.7, 70.5), (-24.3, 77.5), (-29.4, 75.0), (-30.5, 77.1), (-37.0, 73.5)]),
    (True, [(-37.0, 73.5), (-38.6, 74.9), (-42.0, 76.1), (-45.9, 76.8), (-49.1, 77.3), (-52.8, 77.1), (-56.9, 75.9)]),
]  # fmt: skip
REAR_STEP, REAR_FAIR = 2.0, 0.09  # metres between points of such a curve, and how far it may leave the brief's (review: 2.5 and 0.10)
ROOF_CELL, ROOF_CLEAR = 2.5, 0.9  # metres between points inside the level roof, which carry its tone, and how far they stay from its edge (chosen)
UNDER_GLASS = 0.04  # how far the roof runs on into the side window's glass (chosen)

# ---------------------------------------------------------------- the section square to the edge: distance in from it, and height
TOP = [(0, 3.11), (0.1, 3.16), (1, 3.59), (2, 4.06), (3, 4.39), (4, 4.63), (5.8, 4.78)]  # brief, L: up to 0.3 m higher than D sheet 18
# Below it: brief, D sheet 18.
UNDER = [(0.9, 2.75), (1.2, 3.15), (1.9, 3.4), (2.85, 3.5), (3.9, 3.35), (4.6, 2.95), (5.1, 2.3), (5.4, 1.4), (5.35, 0.7), (4.95, 0.25)]
IN_FIN = 0.8, 2.75, 4.78  # the same at the end inside the fin, so that nothing comes out behind it (chosen)
TOP_POINTS, UNDER_POINTS = 9, 11
STEP = 0.5, 1.8, 0.8  # metres between sections along the wing: beside the fin, where the edge bends into its wall, then on, and where it shrinks
AT_FIN = 4.0  # how long the first of these stretches is

# ---------------------------------------------------------------- door bays
DOORS = 24.8, 34.5, 43.4, 52.8  # v of their middles (brief, D)
DOOR_HALF, DOOR_HIGH, DOOR_AT = 1.0, 2.4, 4.86  # half the width, height (brief), and how far in the door stands: clear of the hollow (chosen)
RIB_FROM, RIB_FULL, RIB_OUT = 2.5, 4.7, 0.5  # where a rib leaves the soffit and where it stands out in full (D sheet 18, section B); how far (brief)
# A rib cut level, from the wall's side to the door's: metres from its middle, and how far out, of RIB_OUT. The nose is 0.4 m wide (brief).
RIB = [(-0.75, -0.2), (-0.55, 0.05), (-0.36, 0.28), (-0.24, 0.62), (-0.17, 0.88), (-0.05, 1.0), (0.09, 0.97), (0.18, 0.8), (0.2, 0.55), (0.2, -0.2)]

# ---------------------------------------------------------------- end fin
# The scan and D sheet 15 show no single thin wall but two, 2 to 3 m apart, that meet in the fin's tip, and a roof that climbs between them.
FIN_FROM = -45.85  # u at which the fin takes over the wing's rear wall: its top rises out of the roof there
# brief; its last end lies inside the wing
FIN_TOP = [(-57.2, 7.658), (-57.0, 7.6), (-52.0, 6.15), (-50.0, 5.55), (-48.0, 5.05), (-46.0, 4.8), (-45.85, 4.78), (-45.4, 4.45)]
FIN_INNER_TOP = [(-57.2, 7.674), (-57.0, 7.6), (-52.0, 5.75), (-50.0, 5.0), (-48.8, 4.57)]  # cut, within 0.15 m
FIN_ROOF = [(-57.2, 7.15), (-55.5, 6.65), (-54.5, 6.3), (-53.5, 5.95), (-52.0, 5.4), (-50.0, 4.86), (-48.4, 4.35)]  # cut
FIN_INNER = [(-48.8, 72.75), (-50.0, 72.75), (-52.0, 72.95), (-53.5, 73.25), (-55.5, 73.7)]  # its wall over the canopy (cut)
ROOF_ENDS = -50.6  # and so far the wing's level roof reaches between the fin's walls (chosen)
FIN_WIDE, FIN_ROUND = 0.8, 0.25  # its end, and how its two upright corners are rounded (M, November 2020)
FIN_THIN = (-56.7, -56.0), (0.2, 0.3)  # its walls' thickness by u: 0.3 m (brief), less where they round the tip


def line_through(points, count):
    """Points evenly spaced along an open curve through rows of numbers."""
    points = np.asarray(points, float)
    along = np.append(0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1)))
    return forms.spread(along, points)(np.linspace(0, along[-1], count))


def fair(points):
    """A smooth curve through a run of the rear edge: the one that changes its bend least and stays within REAR_FAIR of every point.

    The points are single readings of an outline, and a line through each would carry their scatter as corners."""
    points = np.asarray(points, float)
    along = np.append(0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1)))
    count = int(np.ceil(along[-1] / REAR_STEP)) + 1
    n = 8 * (count - 1) + 1
    place = along / along[-1] * (n - 1)
    low = np.minimum(place.astype(int), n - 2)
    read = np.zeros((len(points), n))
    read[np.arange(len(points)), low], read[np.arange(len(points)), low + 1] = 1 - (place - low), place - low
    change = np.diff(np.eye(n), n=3, axis=0) * (n / 100) ** 3
    for stiff in 10.0 ** np.arange(6, -5, -0.5):
        firm = np.ones(len(points))
        firm[[0, -1]] = 1e4
        for _ in range(30):
            line = np.linalg.solve(read.T * firm @ read + stiff * change.T @ change + 1e-12 * np.eye(n), read.T * firm @ points)
            off = np.linalg.norm(read @ line - points, axis=1)
            if off.max() < REAR_FAIR:
                break
            firm *= np.maximum(off / (0.8 * REAR_FAIR), 0.8)
        else:
            continue
        break
    line = line[::8]
    line[[0, -1]] = points[[0, -1]]
    return line


def turned_in(line, at, way, reach):
    """A line up to a place on it, then reach metres on and as far in, so that two walls that meet there share no plane."""
    way = normalised(way)
    inside = np.array([-way[1], way[0]]) if way[0] < 0 else np.array([way[1], -way[0]])
    return np.vstack([line, at, at + reach * way + reach * inside])


def parted_rear(runs):
    """The rear edge as runs of points with their shading, for the wing as far as its fin and for the fin alone, and the level way square to the
    edge where the two meet, by which both are shaded there."""
    lines = [(smooth, fair(points) if smooth else np.asarray(points, float)) for smooth, points in runs]
    last = lines[-1][1]
    k = int(np.argmax(last[:, 0] < FIN_FROM))
    share = (FIN_FROM - last[k - 1, 0]) / (last[k, 0] - last[k - 1, 0])
    at, way = last[k - 1] + share * (last[k] - last[k - 1]), last[k] - last[k - 1]
    near = lambda q: q[np.linalg.norm(q - at, axis=1) > 0.3]
    wing = turned_in(near(last[:k]), at + 0.012 * normalised(way), way, 0.08)  # a little past the fin's start, so that they share no point
    covered = last[k:][(last[k:, 0] > ROOF_ENDS) & (last[k:, 0] < at[0] - 0.4)]  # the roof goes on under the fin, up to the middle of its wall
    wing = np.vstack([wing, covered - np.column_stack([np.zeros(len(covered)), np.full(len(covered), 0.16)])])
    fin = turned_in(near(last[k:])[::-1], at, -way, 0.5)[::-1]
    square = normalised(np.gradient(last, axis=0))[[k - 1, k]]
    square = normalised((1 - share) * square[0] + share * square[1])
    return [*lines[:-1], (True, wing)], fin, np.array([-square[1], square[0]])


class Edge:
    """The canopy's edge with the section at each of its places."""

    def __init__(self):
        edge = np.array(CANOPY, float)
        along = np.append(0, np.cumsum(np.linalg.norm(np.diff(edge, axis=0), axis=1)))
        self.line = forms.spread(along, edge)
        self.guide = forms.spread(along, np.vstack([GUIDE, edge[len(GUIDE) :]]))
        self.length, shrinks = along[-1], along[-len(SHRINKS)]
        self.shape = forms.spread([0, AT_FIN / 2, *along[-len(SHRINKS) :]], [IN_FIN, SHRINKS[0], *SHRINKS])
        parts = (0, AT_FIN), (AT_FIN, shrinks), (shrinks, along[-1])
        self.at = np.concatenate([np.linspace(a, b, int(np.ceil((b - a) / step)) + 1)[k:] for k, ((a, b), step) in enumerate(zip(parts, STEP))])
        self.top, self.under = line_through(TOP, TOP_POINTS), line_through(UNDER, UNDER_POINTS)

    def frame(self, along):
        """Places on the edge, and the ways along it and in from it, read off a stretch of it so that no bend folds the section."""
        reach = 2.6
        way = normalised(self.guide(np.minimum(along + reach, self.length)) - self.guide(np.maximum(along - reach, 0)))
        return self.line(along), way, np.column_stack([-way[:, 1], way[:, 0]])

    def place(self, along, d, h):
        """Places of the section: d metres in from the edge at height h, both as at full size."""
        along = np.atleast_1d(np.asarray(along, float))
        edge, _, into = self.frame(along)
        wide, low, high = self.shape(along).T
        h = np.broadcast_to(np.asarray(h, float), along.shape)
        full_low, full_high = UNDER[0][1], ROOF_H
        height = np.where(h > full_low, low + (h - full_low) * (high - low) / (full_high - full_low), np.where(h > 0, h * low / full_low, h))
        return np.column_stack([edge + (np.broadcast_to(d, along.shape) * wide)[:, None] * into, height])

    def grid(self, section):
        return np.stack([self.place(self.at, d, h) for d, h in section], axis=1)


def sheet(solid, grid, paint, out):
    """A smooth surface through rows of places. out is a rough outward direction at its first place."""
    along, across = np.gradient(grid, axis=0), np.gradient(grid, axis=1)
    normals = normalised(np.cross(along, across))
    if normals[0, 0] @ out < 0:
        normals = -normals
    for i in range(grid.shape[0] - 1):
        for k in range(grid.shape[1] - 1):
            ids = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]
            corner = [grid[c] for c in ids]
            solid.face(
                corner, paint, None, [normals[c] for c in ids], [ground_shade(p[2]) for p in corner], facing=normals[i, k] + normals[i + 1, k + 1]
            )


def fill(solid, places, flat, paint, out, normals=None, ring=None):
    """Closes a ring of places with triangles. flat are the same corners on the plane they are cut in, normals the shading at each.

    ring is how many of them make the ring, if not all: the others are loose points inside it."""
    n = ring or len(places)
    made, _, faces, *_ = delaunay_2d_cdt([tuple(p) for p in flat], [(i, (i + 1) % n) for i in range(n)], [], 0, 1e-6)
    if len(made) != len(places):
        raise ValueError(f"a wing's outline crosses itself: {len(places)} corners became {len(made)}")
    flat = np.asarray(flat, float)
    for face in faces:
        if len(face) == 3 and forms.ring_gap(flat[face].mean(0, keepdims=True), flat[:n])[0] < 0:
            corner = [places[i] for i in face]
            solid.face(corner, paint, None, normals and [normals[i] for i in face], [ground_shade(p[2]) for p in corner], facing=out)


def window_foot(shells):
    """The line on which the roof meets the side window, from behind the front pier round the corner to the rear pier."""
    at_roof = lambda line: line.low + (ROOF_H - line.low[2]) / (line.high[2] - line.low[2]) * (line.high - line.low)
    front, rear = (np.array([at_roof(line)[:2] for line in side_lines(shells, half)]) for half in (FRONT_HALF, REAR_HALF))
    line = np.vstack([front[:0:-1], rear])
    way = normalised(np.gradient(line, axis=0))
    return line + UNDER_GLASS * np.column_stack([way[:, 1], -way[:, 0]])


def along_line(line, smooth, joint):
    """The level outward ways at both ends of each piece of a wall's line, up to their sign: even along a smooth line, else square to the piece.
    joint is that way where the line turns in under the fin."""
    way = normalised(np.diff(line, axis=0))
    square = np.column_stack([-way[:, 1], way[:, 0]])
    if not smooth:
        return [(n, n) for n in square]
    bent = [square[max(i - 1, 0)] + square[min(i, len(square) - 1)] for i in range(len(line))]
    turned = [bool(square[max(i - 1, 0)] @ square[min(i, len(square) - 1)] < 0.95) for i in range(len(line))]  # where a wall turns in
    bent = [joint if turn else normalised(way) for turn, way in zip(turned, bent)]
    return [tuple(way * np.sign(way @ n) for way in ends) for n, *ends in zip(square, bent[:-1], bent[1:])]


def roof_points(edge, ring):
    """Points inside the level roof, which carry its tone: a row beside the canopy, where that sets in, and a net over the rest."""
    beside = edge.place(edge.at, TOP[-1][0] + ROOF_CLEAR, ROOF_H)[:, :2]
    low, high = ring.min(0), ring.max(0)
    net = np.stack(np.meshgrid(np.arange(low[0], high[0], ROOF_CELL), np.arange(low[1], high[1], ROOF_CELL)), -1).reshape(-1, 2)
    net = net[np.linalg.norm(net[:, None] - beside, axis=2).min(1) > ROOF_CELL / 2]
    points = np.vstack([beside, net])
    points = points[forms.ring_gap(points, ring) < -0.8 * ROOF_CLEAR]
    return [np.array([*p, ROOF_H]) for p in points]


def build_body(edge, rear, joint, shells):
    """Canopy, hollow wall, roof and rear walls as one closed shape. joint is the way square to the rear edge where the fin begins."""
    solid = Solid("wing")
    foot = [*edge.under, *((UNDER[-1][0], h) for h in ROWS[::-1] if h < UNDER[-1][1] - 0.01)]
    top, under = edge.grid(edge.top), edge.grid(foot)
    lip = np.stack([top[:, 0], edge.place(edge.at, 0.0, UNDER[0][1])], axis=1)
    outward = -np.append(edge.frame(edge.at[:1])[2][0], 0)
    sheet(solid, top, "shell_white", (0, 0, 1))
    sheet(solid, lip, "shell_white", outward)
    sheet(solid, np.stack([lip[:, 1], under[:, 0]], axis=1), "lit_plaster", (0, 0, -1))
    sheet(solid, under, "lit_plaster", (0, 0, -1))
    deep = under[:, -1] * [1, 1, 0] + [0, 0, SKIRT]
    sheet(solid, np.stack([under[:, -1], deep], axis=1), "lit_plaster", outward)

    foot_line = window_foot(shells)
    inner = [*foot_line, *(p for k, (_, line) in enumerate(rear) for p in line[min(k, 1) :])]
    roof = [*top[:, -1], *(np.array([*p, ROOF_H]) for p in inner)]
    slopes = normalised(np.cross(np.gradient(top, axis=1)[:, -1], np.gradient(top, axis=0)[:, -1]))
    slopes = [n * np.sign(n[2]) for n in slopes] + [np.array([0.0, 0.0, 1.0])] * len(inner)
    loose = roof_points(edge, np.array([p[:2] for p in roof]))
    slopes += [np.array([0.0, 0.0, 1.0])] * len(loose)
    fill(solid, [*roof, *loose], [p[:2] for p in (*roof, *loose)], "shell_white", (0, 0, 1), slopes, ring=len(roof))
    base = [*deep, *(np.array([*p, SKIRT]) for p in (top[-1, -1, :2], *inner, top[0, -1, :2]))]
    fill(solid, base, [p[:2] for p in base], "plaster", (0, 0, -1))
    middle = np.array([p[:2] for p in roof])
    lines = [(False, np.vstack([top[-1, -1, :2], foot_line, rear[0][1][:1]])), *rear, (False, np.vstack([rear[-1][1][-1:], top[0, -1, :2]]))]
    height = {(round(p[0], 6), round(p[1], 6)): p[2] for p in roof}
    for smooth, line in lines:
        for a, b, ways in zip(line[:-1], line[1:], along_line(line, smooth, joint)):
            probe = (a + b) / 2 + 0.02 * ways[0]
            sign = 1 if forms.ring_gap(probe[None], middle)[0] > 0 else -1
            normals = [np.append(sign * n, 0) for n in (ways[0], ways[1], ways[1], ways[0])]
            for low, high in pairwise([SKIRT, *ROWS, None]):
                lift = lambda p, h: np.array([p[0], p[1], height[round(p[0], 6), round(p[1], 6)] if h is None else h])
                corner = [lift(a, low), lift(b, low), lift(b, high), lift(a, high)]
                solid.face(corner, "plaster", None, normals, [ground_shade(p[2]) for p in corner], facing=normals[0])
    for i, sign in ((0, -1), (-1, 1)):
        way = edge.frame(edge.at[[i]])[1][0]
        inside = [np.array([*top[i, -1, :2], h]) for h in ROWS[::-1] if h < top[i, -1, 2] - 0.05]
        loop = [*top[i], *inside, np.array([*top[i, -1, :2], SKIRT]), deep[i], *under[i][::-1], lip[i, 1]]
        across = np.array([-way[1], way[0]])
        fill(solid, loop, [(p[:2] @ across, p[2]) for p in loop], "plaster", (*(sign * way), 0))
    return solid


def build_rib(edge, middle, side):
    """One rounded rib beside a door, from the soffit down the hollow wall into the ground."""
    solid = Solid("rib")
    line = np.vstack([line_through(UNDER, 400), [(UNDER[-1][0], h) for h in (0.15, 0.0, RIB_SKIRT)]])
    start = np.flatnonzero(line[:, 0] > RIB_FROM)[0]
    picks = np.unique(np.concatenate([np.linspace(start, 399, 8).astype(int), np.arange(400, len(line))]))
    way = normalised(np.gradient(line, axis=0))
    way[399:] = 0, -1
    out = np.column_stack([way[:, 1], -way[:, 0]])
    full = np.interp(np.arange(len(line)), (start, np.flatnonzero(line[:, 0] > RIB_FULL)[0]), (0, 1))
    edge_at, along, into = (q[0] for q in edge.frame(np.array([middle])))
    grid = []
    for k in picks:
        ring = []
        for x, share in RIB:
            deep = -0.16 if share < 0 else share * RIB_OUT * full[k] - (0.12 - 0.06 * share) * (1 - full[k])
            d, h = line[k] + deep * out[k]
            shift = side * (DOOR_HALF + 0.2 - x)
            ring.append(np.array([*(edge_at + shift * along + d * into), h if k < len(line) - 1 else RIB_SKIRT]))
        grid.append(ring)
    grid = np.array(grid)
    normals = normalised(np.cross(np.gradient(grid, axis=0), np.gradient(grid, axis=1)))
    centre = grid.mean(1)
    normals *= np.sign(((grid - centre[:, None]) * normals).sum(-1).mean()) or 1
    for i in range(len(grid) - 1):
        for j in range(len(RIB)):
            m = (j + 1) % len(RIB)
            ids = [(i, j), (i + 1, j), (i + 1, m), (i, m)]
            corner = [grid[c] for c in ids]
            tones = [ground_shade(p[2]) for p in corner]
            if m == 0:
                solid.face(corner, "lit_plaster", None, None, tones, facing=sum(corner) / 4 - (centre[i] + centre[i + 1]) / 2)
            else:
                solid.face(corner, "lit_plaster", None, [normals[c] for c in ids], tones, facing=normals[i, j] + normals[i + 1, m])
    for i, facing in ((0, (*(-into), 0.01)), (-1, (0, 0, -1))):
        flat = [(x, s) for x, s in RIB]
        fill(solid, list(grid[i]), flat, "lit_plaster", facing)
    return solid


def build_door(edge, middle):
    """The flush door between two ribs, its head sloping back into the hollow wall."""
    solid = Solid("door")
    edge_at, along, into = (q[0] for q in edge.frame(np.array([middle])))
    at = lambda x, d, h: np.array([*(edge_at + x * along + d * into), h])
    half, deep = DOOR_HALF + 0.05, 5.6
    rows = [DOOR_SKIRT, *ROWS, DOOR_HIGH]
    for low, high in pairwise(rows):
        for x, d, way, paint in (
            (None, DOOR_AT, -into, "cove_door"),
            (None, deep, into, "lit_plaster"),
            (-half, None, -along, "lit_plaster"),
            (half, None, along, "lit_plaster"),
        ):
            ends = [(-half, d), (half, d)] if x is None else [(x, DOOR_AT), (x, deep)]
            corner = [at(*ends[0], low), at(*ends[1], low), at(*ends[1], high), at(*ends[0], high)]
            drawn = None
            if paint == "cove_door":
                drawn = [pictures.spot(pictures.DOOR, x, h / DOOR_HIGH) for x, h in ((0, low), (1, low), (1, high), (0, high))]
            solid.face(corner, paint, drawn, None, [ground_shade(p[2]) for p in corner], facing=(*way, 0))
    front, back = [at(x, DOOR_AT, DOOR_HIGH) for x in (-half, half)], [at(x, deep, DOOR_HIGH) for x in (-half, half)]
    high = [p + [0, 0, 0.3] for p in back]
    solid.face([*front, *high[::-1]], "lit_plaster", facing=(*(-into), 1))
    solid.face([*back, *high[::-1]], "lit_plaster", facing=(*into, 0))
    for i, sign in ((0, -1), (1, 1)):
        solid.face([front[i], back[i], high[i]], "lit_plaster", facing=(*(sign * along), 0))
    solid.face([at(x, d, DOOR_SKIRT) for x, d in ((-half, DOOR_AT), (half, DOOR_AT), (half, deep), (-half, deep))], "lit_plaster", facing=(0, 0, -1))
    return solid


def bend(before, corner, after, count=4):
    """A corner of a line rounded by an arc of FIN_ROUND."""
    one, two = normalised(np.subtract(before, corner)), normalised(np.subtract(after, corner))
    half = np.arccos(np.clip(one @ two, -1, 1)) / 2
    centre = corner + FIN_ROUND / np.sin(half) * normalised(one + two)
    starts, ends = (corner + FIN_ROUND / np.tan(half) * w - centre for w in (one, two))
    turn = [normalised((1 - s) * starts + s * ends) for s in np.linspace(0, 1, count)]
    return np.array([centre + FIN_ROUND * n for n in turn])


def fin_line(rear):
    """The fin's walls seen from above: along the rear edge to the tip, round its narrow end and back over the canopy. Gives the first number
    of the way back too."""
    tip = rear[-1]
    back = line_through([tip - [0, FIN_WIDE], *FIN_INNER[::-1]], 7)
    out = bend(rear[-2], tip, back[0])
    home = bend(tip, back[0], back[1])
    return np.vstack([rear[:-1], out, home, back[1:]]), len(rear) - 1 + len(out)


def build_fin(rear, joint):
    """The end fin: its walls as one ribbon round the tip, and the roof that climbs between them. joint is the way square to the rear edge
    where its outer wall begins: the piece before it turns in under the wing."""
    solid = Solid("fin")
    path, turn = fin_line(rear)
    height = lambda line, table: np.interp(line[:, 0], *zip(*table))
    tops = np.concatenate([height(path[:turn], FIN_TOP), height(path[turn:], FIN_INNER_TOP)])
    thick = np.interp(path[:, 0], *FIN_THIN)[:, None]
    way = normalised(np.diff(path, axis=0))
    left = np.column_stack([-way[:, 1], way[:, 0]])  # towards the inside
    before, after = np.vstack([left[:1], left]), np.vstack([left, left[-1:]])
    miter = (before + after) / (1 + (before * after).sum(1, keepdims=True))
    behind = path + thick * miter
    shaded = miter.copy()
    shaded[1] = joint * np.sign(joint @ miter[1])
    lift = lambda p, h: np.array([*p, h])
    for line, sign in ((path, -1), (behind, 1)):
        for i in range(len(path) - 1):
            for low, high in pairwise([FIN_SKIRT, *ROWS, None]):
                corner = [lift(line[k], tops[k] if h is None else h) for k, h in ((i, low), (i + 1, low), (i + 1, high), (i, high))]
                smooth = [normalised(sign * np.append(m, 0)) for m in (shaded[i], shaded[i + 1])]
                normals = [smooth[0], smooth[1], smooth[1], smooth[0]]
                solid.face(corner, "plaster", None, normals, [ground_shade(p[2]) for p in corner], facing=(*(sign * left[i]), 0))
    for i in range(len(path) - 1):
        for up, heights in ((1, tops), (-1, np.full(len(tops), FIN_SKIRT))):
            corner = [lift(path[i], heights[i]), lift(path[i + 1], heights[i + 1]), lift(behind[i + 1], heights[i + 1]), lift(behind[i], heights[i])]
            solid.face(corner, "shell_white" if up > 0 else "plaster", None, None, [ground_shade(p[2]) for p in corner], facing=(0, 0, up))
    for i, sign, out in ((0, -1, way[0]), (-1, 1, way[-1])):
        for low, high in pairwise([FIN_SKIRT, *ROWS, tops[i]]):
            corner = [lift(path[i], low), lift(behind[i], low), lift(behind[i], high), lift(path[i], high)]
            solid.face(corner, "plaster", None, None, [ground_shade(p[2]) for p in corner], facing=(*(sign * out), 0))
    return [solid, build_fin_roof([tuple(p) for p in (path + 0.75 * thick * miter)[1:]])]


def build_fin_roof(ring):
    """The roof between the fin's walls. ring is its edge seen from above, inside those walls.

    Its sides run down into the ground. An underside that follows the roof's slope looks almost edge-on to the tower, and the app draws its
    edge as dots through the wall."""
    roof, lift = Solid("fin roof"), lambda p, h: np.array([*p, h])
    height = lambda x: float(np.interp(x, *zip(*FIN_ROOF)))
    high, low = [lift(p, height(p[0])) for p in ring], [lift(p, FIN_ROOF_SKIRT) for p in ring]
    fill(roof, high, ring, "shell_white", (0, 0, 1))
    fill(roof, low, ring, "plaster", (0, 0, -1))
    middle = np.mean(ring, axis=0)
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        out = (np.array(ring[i]) + ring[j]) / 2 - middle
        roof.face([low[i], low[j], high[j], high[i]], "plaster", facing=(*out, 0))
    return roof


def build_wing(rear, shells):
    """One wing, built on the north side. rear is its rear edge, which differs from side to side."""
    edge = Edge()
    walls = edge.place(edge.at, UNDER[-1][0], 1.0)
    wing, fin, joint = parted_rear(rear)
    parts = [build_body(edge, wing, joint, shells), *build_fin(fin, joint)]
    for v in DOORS:
        middle = float(np.interp(-v, -walls[:, 1], edge.at))
        parts += [build_door(edge, middle), build_rib(edge, middle, 1), build_rib(edge, middle, -1)]
    return parts


def build(roof):
    """Both side wings."""
    shells = Shells(roof)
    return [*build_wing(NORTH_REAR, shells), *(mirrored(s) for s in build_wing(SOUTH_REAR, shells))]
