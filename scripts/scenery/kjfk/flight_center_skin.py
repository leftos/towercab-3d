"""KJFK TWA Flight Center: the surface of the four shells as numbers, with no Blender in it.

One function gives the top of the roof at any place, and one its underside. The roof is a mirror image about v 0, so
everything here is the north half, v 0 and up; the shells' script mirrors it.

How a height is found: each shell has a base skin, a smooth plate laid through the brief's table and through the feet of
its turned-up edges. From each edge, rim or slot, a ramp falls inward. The top is the higher of skin and ramps, rounded
where they meet, so the valley behind an edge lies where the two cross, as in the scan. The centre plate is level.

Axes: metres, u along bearing 84.8, v along 354.8, h over the forecourt's ground (docs/modelling/briefs/kjfk-flight-center.md).
"brief" is that file. "cut" is the 2017 laser scan (USGS, public domain) cut square to the edges for this model, both halves
laid on each other: half the scatter about each line is 0.05 to 0.15 m.
"""

from itertools import pairwise

import numpy as np

# ---------------------------------------------------------------- the brief's tables, by u: heights at each v
FRONT_V = (0, 3, 6, 9, 12)
FRONT = {
    -6: (11.93,), -9: (11.77, 11.14), -12: (11.61, 10.97), -15: (11.42, 10.80, 10.03), -18: (11.13, 10.53, 9.60),
    -21: (10.71, 10.12, 9.23), -24: (10.16, 9.56, 8.67, 7.43), -27: (9.51, 8.86, 7.96, 6.67), -30: (8.64, 8.00, 7.11, 5.84, 6.36),
    -33: (7.52, 6.92, 5.96, 6.09), -36: (6.19, 5.57, 5.67), -39: (4.56, 5.14),
}  # fmt: skip
REAR_V = (0, 3, 6, 9, 12, 15, 18, 21, 24)
REAR = {
    3: (12.37,), 6: (12.97, 12.56, 12.02), 9: (13.23, 12.82, 12.29, 11.62, 10.79, 9.86),
    12: (13.25, 12.83, 12.29, 11.62, 10.82, 9.94, 8.93, 7.82), 15: (13.05, 12.62, 12.07, 11.42, 10.66, 9.80, 8.79, 7.50),
    18: (12.64, 12.23, 11.68, 11.03, 10.26, 9.40, 8.46), 21: (11.97, 11.55, 11.00, 10.36, 9.58), 24: (10.99, 10.55, 10.17),
}  # fmt: skip
SIDE_V = (7, 11, 15, 19, 23, 27, 31, 35, 39, 43)
NO = None
SIDE = {
    -27: (NO, NO, NO, 7.67, 9.23, 10.49), -24: (NO, NO, 7.88, 9.05, 10.40, 11.40, 12.14),
    -21: (NO, NO, 9.65, 11.05, 12.17, 13.03, 13.65, 14.11), -18: (NO, 10.15, 11.41, 12.57, 13.55, 14.30, 14.86, 15.17, 15.30, 15.27),
    -15: (NO, 11.42, 12.70, 13.80, 14.66, 15.29, 15.75, 15.95, 16.00, 15.49),
    -12: (NO, 12.54, 13.70, 14.68, 15.44, 16.00, 16.37, 16.18, 15.63, 14.90),
    -9: (12.18, 13.35, 14.42, 15.31, 16.00, 16.17, 15.94, 15.52, 14.90, 14.15), -6: (12.92, 13.95, 14.90, 15.45, 15.53, 15.42, 15.14, 14.65, 13.91),
    -3: (13.43, 14.10, 14.42, 14.61, 14.63, 14.45, 14.05, 13.46, 12.59), 0: (12.95, 13.25, 13.46, 13.57, 13.47, 13.19, 12.67, 11.97, 11.22),
    3: (NO, NO, 12.20, 12.23, 12.05, 11.62, 10.97, 10.00), 6: (NO, NO, NO, 10.57, 10.24, 9.67, 8.74), 9: (NO, NO, NO, NO, NO, 8.33, 7.02),
}  # fmt: skip


def cells(table, across):
    """A table as rows of u, v and height."""
    return np.array([(u, v, h) for u, row in table.items() for v, h in zip(across, row) if h is not None], float)


# ---------------------------------------------------------------- rims: u, v and height of the outer top edge (brief), then
# how far in the foot of the lip lies and how high it is (cut). The last of each shell is the notch it ends in.
FRONT_RIM = [
    (-41.0, 0.0, 4.60, 1.75, 4.33), (-38.3, 5.3, 5.50, 2.55, 5.21), (-36.6, 7.55, 5.90, 2.95, 5.51), (-34.8, 9.8, 6.25, 3.65, 5.68),
    (-33.4, 11.7, 6.60, 4.20, 5.69), (-31.8, 13.1, 6.80, 4.55, 5.62), (-30.3, 14.7, 7.05, 4.55, 5.87),
]  # fmt: skip
SIDE_FRONT_RIM = [  # its first point carries the line on to the notch (cut)
    (-30.15, 15.15, 7.10, 3.60, 6.23), (-29.9, 15.9, 7.20, 3.60, 6.33), (-29.5, 20.1, 8.60, 3.60, 7.69), (-28.9, 24.1, 9.90, 3.20, 9.20),
    (-27.9, 28.3, 11.25, 2.50, 10.50),
    (-26.6, 32.4, 12.60, 2.20, 11.90), (-24.7, 36.7, 14.00, 2.05, 13.27), (-22.2, 41.5, 15.20, 2.45, 14.57), (-20.0, 44.75, 15.80, 2.70, 15.15),
    (-17.65, 47.1, 16.20, 2.80, 15.36),
]  # fmt: skip
SIDE_REAR_RIM = [
    (-17.65, 47.1, 16.20, 2.80, 15.36), (-15.5, 46.9, 15.90, 2.40, 15.28), (-13.0, 46.5, 15.60, 2.50, 14.93), (-11.0, 45.9, 15.20, 2.25, 14.63),
    (-8.5, 45.4, 14.60, 2.35, 14.04), (-5.2, 44.0, 13.80, 2.15, 13.17), (-1.8, 42.45, 12.70, 2.35, 12.12), (1.3, 40.6, 11.70, 2.45, 11.03),
    (4.1, 38.7, 10.70, 2.60, 9.83), (6.7, 36.85, 9.60, 3.10, 8.61), (9.3, 35.0, 8.50, 3.85, 7.47), (11.1, 33.5, 7.80, 4.20, 6.85),
    (12.7, 31.5, 7.20, 4.20, 6.25),
]  # fmt: skip
REAR_RIM = [
    (12.95, 31.2, 7.25, 2.30, 6.20), (15.2, 29.0, 7.80, 2.30, 6.68), (17.2, 25.9, 8.50, 3.90, 6.40), (19.65, 21.8, 9.10, 3.35, 7.73),
    (21.5, 18.2, 9.60, 3.00, 8.60), (23.0, 14.5, 10.00, 2.55, 9.19), (24.4, 10.9, 10.30, 2.30, 9.66), (25.35, 7.3, 10.50, 1.85, 9.97),
    (26.2, 3.7, 10.60, 1.55, 10.16), (26.8, 0.0, 10.70, 1.60, 10.34),
]  # fmt: skip

# ---------------------------------------------------------------- skylight slots
SLOT_AT = (1.7, 2.8, 4.5, 7.5, 10.5, 13.5, 16.5, 19.5, 22.5, 25.5, 28.5, 31.5, 33.7)  # metres from the start of the middle line
SLOT_HALF = 0.45  # half the glass (brief)
SLIT_HALF = 0.43  # the shells' edges reach 0.02 m under the glass, so the joint shows no gap
GLASS_DOME = 0.06  # how far the glass falls from its middle to its edge (chosen)
UNDER_GLASS = 0.05  # the shells' edge under the glass's (brief)
# The middle line's two ends, the glass by distance (brief; before 4.5 m and at the notch: cut), then beside it the foot of the
# turned-up edge of the narrow shell and of the side shell: how far from the middle line, and how high (cut).
FRONT_SLOT = {
    "line": ((0.1, 0.3), (-28.4, 14.0)),
    "glass": (12.51, 12.69, 12.70, 12.63, 12.45, 12.17, 11.80, 11.33, 10.65, 9.88, 9.00, 8.05, 7.20),
    "narrow": ((1.0, 1.0, 1.05, 1.15, 1.30, 1.40, 1.45, 1.65, 2.00, 2.05, 2.40, 1.30, 1.20),
    (12.2, 11.8, 11.63, 11.23, 10.87, 10.41, 9.86, 9.13, 8.23, 7.24, 5.95, 6.42, 6.75)),
    "side": ((1.2, 1.2, 1.20, 1.10, 1.15, 1.30, 1.55, 1.85, 2.25, 2.65, 3.40, 2.45, 2.00),
    (12.3, 12.35, 12.27, 12.12, 11.87, 11.46, 11.01, 10.42, 9.57, 8.63, 7.47, 7.02, 6.80)),
}  # fmt: skip
REAR_SLOT = {
    "line": ((0.5, 0.0), (13.0, 31.5)),
    "glass": (12.51, 12.60, 12.72, 12.67, 12.54, 12.25, 11.87, 11.40, 10.85, 10.10, 9.20, 8.19, 7.33),
    "narrow": ((1.2, 1.2, 1.20, 1.40, 1.45, 1.85, 2.00, 2.45, 2.80, 2.90, 2.60, 1.40, 1.20),
    (12.1, 12.0, 11.90, 11.65, 11.22, 10.64, 9.90, 9.05, 8.09, 6.96, 6.43, 6.86, 7.00)),
    "side": ((1.2, 1.2, 1.20, 1.05, 1.10, 1.25, 1.45, 1.65, 1.95, 2.45, 2.95, 2.20, 2.00),
    (12.3, 12.3, 12.26, 12.18, 11.93, 11.54, 11.01, 10.45, 9.72, 8.80, 7.76, 7.25, 7.00)),
}  # fmt: skip

# ---------------------------------------------------------------- plate, folds and thickness
PLATE_H, PLATE = 12.40, (-1.5, 3.5, 1.5)  # height; u from and to, v to each side (brief)
PLATE_ROUND = 1.3  # over how many metres the shells come down to it (cut)
FOLD = 0.75  # half the width over which a fold is rounded (brief)
RIDGE = [  # the side shell's fold, by distance from the origin towards the peak (cut)
    (8, 13.56), (10, 13.92), (12, 14.24), (14, 14.59), (16, 14.93), (18, 15.27), (20, 15.53), (22, 15.75), (24, 15.97), (26, 16.14), (28, 16.26),
    (30, 16.34), (32, 16.39), (34, 16.40), (36, 16.36), (38, 16.27), (40, 16.15), (42, 16.02), (44, 15.82), (46, 15.61),
]  # fmt: skip
PEAK = np.array(SIDE_REAR_RIM[0][:2])
OUTSIDE = 0.08  # so far beyond an edge its ramp runs on, for reading slopes at the edge
THIN, THICK = 0.18, 1.10  # at the foot of the rims' lip and at the plate (brief)
EDGE_FACE = 0.60  # height of the rim's upright face (brief)
SLOT_FACE = 0.90  # height of a shell's upright side under the glass, which nobody sees (chosen)
FAIR = 0.13  # how far a rim's curve may leave a point of the brief, in u, v or height; the gate is 0.15 m
VALLEY = 0.06, 0.07  # how softly skin and ramp meet, and how much more for each metre the ramp climbs per metre (cut: a valley about 0.6 m wide)
SLOPE_VALLEY = 0.03, 0.03  # the same beside a slot, where the photos show a clear line (M, November 2020)
SLOPE_BEGINS = 0.6  # how far a slope has to fall before its steepness counts: nearer the plate it is measured on next to nothing (chosen)
SLOPE_EVEN = 90  # rounds of evening out how steeply a slot's slope falls, along about 2 m
SLOPE_FITS = 4, 0.12  # the foot of a slot's slope runs on a curve of this degree, and no farther than this from a measured figure (chosen)


def spline(knots, values):
    """A natural cubic through values at knots, as a function."""
    x, y = np.asarray(knots, float), np.asarray(values, float)
    n, h = len(x), np.diff(x)
    left, right = np.eye(n), np.zeros((n, *y.shape[1:]))
    for i in range(1, n - 1):
        left[i, i - 1 : i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        right[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1])
    bend = np.linalg.solve(left, right)

    def at(t):
        t = np.asarray(t, float)
        i = np.clip(np.searchsorted(x, t) - 1, 0, n - 2)
        wide = lambda a: a.reshape(a.shape + (1,) * (y.ndim - 1))
        a, b, step = wide((x[i + 1] - t) / h[i]), wide((t - x[i]) / h[i]), wide(h[i])
        return a * y[i] + b * y[i + 1] + ((a**3 - a) * bend[i] + (b**3 - b) * bend[i + 1]) * step**2 / 6

    return at


class Plate:
    """A thin plate bent through scattered heights (a thin-plate spline). ease is the give at the points: 0 meets each."""

    def __init__(self, points, ease=0.02):
        self.at, h = points[:, :2], points[:, 2]
        n = len(points)
        whole = np.zeros((n + 3, n + 3))
        whole[:n, :n] = self._bend(self.at) + ease * n * np.eye(n)
        whole[:n, n:] = np.column_stack([np.ones(n), self.at])
        whole[n:, :n] = whole[:n, n:].T
        self.weights = np.linalg.solve(whole, np.append(h, np.zeros(3)))

    def _bend(self, p):
        r2 = ((p[:, None] - self.at[None]) ** 2).sum(-1)
        return 0.5 * r2 * np.log(np.maximum(r2, 1e-12))

    def __call__(self, p):
        return self._bend(p) @ self.weights[:-3] + self.weights[-3] + p @ self.weights[-2:]


def smooth_step(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def higher(a, b, soft):
    """The higher of two heights, rounded where they are nearly the same."""
    return (a + b + np.sqrt((a - b) ** 2 + (2 * soft) ** 2)) / 2 - soft**2 / np.sqrt((a - b) ** 2 + (2 * soft) ** 2)


def evened(row):
    """A row of measured numbers with its scatter taken down: each moves halfway towards the middle of its neighbours. The ends stay."""
    row = np.array(row, float)
    row[1:-1] = (row[:-2] + 2 * row[1:-1] + row[2:]) / 4
    return row


class Edge:
    """A turned-up edge of a shell, as a line of points: place, height, how steeply its ramp climbs outward, the same two
    numbers for the ramp's underside, how far in the ramp's foot lies, and how softly ramp and skin meet. inner is a place inside the shell;
    ends is how far behind its foot the ramp breaks off under the skin."""

    def __init__(self, line, top, climb, under, under_climb, wide, inner, soft=None, ends=np.inf):
        soft = VALLEY[0] + VALLEY[1] * np.asarray(climb) if soft is None else soft
        self.line, self.values, self.ends = np.asarray(line, float), np.column_stack([top, climb, under, under_climb, wide, soft]), ends
        a, way = self.line[0], self.line[-1] - self.line[0]
        self.inside = np.sign(way[0] * (inner[1] - a[1]) - way[1] * (inner[0] - a[0]))

    def near(self, p):
        """For each place: how far the line is, and the edge's numbers there. Just outside the line the distance is under 0, so that a
        slope read at the edge itself is the ramp's own."""
        a, way = self.line[:-1], np.diff(self.line, axis=0)
        off = p[:, None] - a
        share = np.clip((off * way).sum(-1) / (way**2).sum(-1), 0, 1)
        gap = np.linalg.norm(off - share[..., None] * way, axis=-1)
        k = gap.argmin(1)
        row = np.arange(len(p))
        t, gap, off, way = share[row, k][:, None], gap[row, k], off[row, k], way[k]
        beside = 0 < k + t[:, 0]
        beside &= k + t[:, 0] < len(self.line) - 1
        outside = beside & (gap < OUTSIDE) & ((way[:, 0] * off[:, 1] - way[:, 1] * off[:, 0]) * self.inside < 0)
        return np.where(outside, -gap, gap), *(self.values[k] * (1 - t) + self.values[k + 1] * t).T

    def ramps(self, p):
        """The ramp and its underside at each place, and how softly they meet the skin."""
        gap, top, climb, under, under_climb, wide, soft = self.near(p)
        # Behind its foot the underside of the ramp falls away under the skin's own.
        return top - climb * gap - np.maximum(gap - wide - self.ends, 0), under - under_climb * gap - np.maximum(gap - wide, 0), soft


class Slot:
    """One skylight strip: its middle line, the glass over it and the shells' edges beside it."""

    def __init__(self, table, towards_narrow):
        start, end = (np.array(p) for p in table["line"])
        self.start = start
        self.way = (end - start) / np.linalg.norm(end - start)
        side = np.array([-self.way[1], self.way[0]])
        self.narrow = side if side @ towards_narrow > 0 else -side  # across, towards the front or rear shell
        self.first, self.last = SLOT_AT[0], SLOT_AT[-1]
        self.glass = spline(SLOT_AT, table["glass"])
        # Between the plate and the notch the feet follow each other in an even curve; at both ends the edge changes at once.
        even = lambda row: np.concatenate([row[:2], evened(evened(evened(row[2:-2]))), row[-2:]])
        glass = np.array(table["glass"])
        self.feet = {shell: (even(table[shell][0]), glass - even(glass - table[shell][1])) for shell in ("narrow", "side")}
        self.wide = {shell: self._foot_curve(table[shell][0]) for shell in ("narrow", "side")}

    @staticmethod
    def _foot_curve(measured):
        """How far from the middle line a slope's foot lies, as a function of the distance from the plate: a smooth curve through the
        measured figures. The last two are left out, since there the rim's lip cuts the slope off."""
        at, wide = np.array(SLOT_AT[:-2]), np.array(measured[:-2])
        curve = np.polynomial.Polynomial.fit(at, wide, SLOPE_FITS[0])
        if np.abs(curve(at) - wide).max() > SLOPE_FITS[1]:
            raise ValueError(f"the curve of a slope's foot misses the measured figures by {np.abs(curve(at) - wide).max():.2f}")
        return curve

    def at(self, along, across=0.0):
        along = np.asarray(along, float)
        return self.start + along[..., None] * self.way + np.asarray(across)[..., None] * self.narrow

    def across(self, p):
        """Metres from the middle line, positive on the narrow shell's side."""
        return (p - self.start) @ self.narrow

    def edge_height(self, along):
        return self.glass(along) - GLASS_DOME - UNDER_GLASS

    def edge(self, shell, base=None):
        """The edge of the narrow or the side shell along the slot. With base, the height of the shell's skin at any place, its slope
        falls just so steeply that it meets the skin on the foot's curve; without it, by the measured heights."""
        along = np.arange(self.first, self.last + 0.15, 0.3)
        sign = 1 if shell == "narrow" else -1
        line = self.at(along, np.full(len(along), sign * SLIT_HALF))
        top, inner = self.edge_height(along), self.at(self.last / 2, sign * 5.0)
        if base is None:
            wide, foot = (np.array(row) for row in self.feet[shell])
            climb = spline(SLOT_AT, (self.edge_height(SLOT_AT) - foot) / (wide - SLIT_HALF))(along)
            return Edge(line, top, climb, top - SLOT_FACE, climb, np.interp(along, SLOT_AT, wide) - SLIT_HALF, inner)
        wide = self.wide[shell](np.minimum(along, SLOT_AT[-3]))  # at the notch the slope runs on as steep as before it
        drop = np.maximum(top - base(self.at(along, sign * wide)), 0)
        climb = drop / (wide - SLIT_HALF)
        first, last = np.argmax(drop > SLOPE_BEGINS), np.argmax(along > SLOT_AT[-3])
        climb[:first], climb[last:] = climb[first], climb[last - 1]  # and beside the plate as steep as where it has grown to a slope
        for _ in range(SLOPE_EVEN):
            climb = evened(climb)
        # Next to the plate slope and skin are one, and nothing is rounded.
        soft = (SLOPE_VALLEY[0] + SLOPE_VALLEY[1] * climb) * smooth_step(drop / 0.4)
        return Edge(line, top, climb, top - SLOT_FACE, climb, wide - SLIT_HALF, inner, soft, ends=0.6)

    def foot_points(self, shell):
        """Where the base skin meets the turned-up edge, as points for its plate."""
        wide, foot = self.feet[shell]
        keep = slice(2, -2)  # before them the plate rules, and after them the ramps of slot and rim meet without skin between
        sign = 1 if shell == "narrow" else -1
        return np.column_stack([self.at(np.array(SLOT_AT), sign * np.array(wide)), foot])[keep]


class Rim:
    """The outer edge of one shell: a fair curve, no farther than FAIR from any of the brief's points.

    A line through every point would carry the scatter of the scan into the outline. bends is the degree of the curve.
    """

    def __init__(self, table, bends, mirrored=None):
        rows = np.array(table, float)
        if mirrored == "last":  # square to the axis there, as the other half goes on
            rows = np.vstack([rows, rows[-2] * [1, -1, 1, 1, 1]])
        along = np.append(0, np.cumsum(np.linalg.norm(np.diff(rows[:, :2], axis=0), axis=1)))
        self.length = along[len(table) - 1]
        self.knots, self.rows = along[: len(table)], rows[: len(table)]
        # Its ends, the peak, the spout and the notches, hold it more firmly than the points between.
        firm = np.ones(len(rows))
        firm[[0, len(table) - 1]] = 8
        middle, half = along[-1] / 2, along[-1] / 2
        powers = lambda t: np.power.outer((np.asarray(t, float) - middle) / half, np.arange(bends + 1))
        curve = np.linalg.lstsq(powers(along) * firm[:, None], rows[:, :3] * firm[:, None], rcond=None)[0]
        ends = [0, len(rows) - 1]
        first, last = rows[ends, :3] - powers(along[ends]) @ curve
        share = lambda t: (np.asarray(t, float) / along[-1])[..., None]
        self.at = lambda t: powers(t) @ curve + (1 - share(t)) * first + share(t) * last  # u, v, height; meets the ends
        self.miss = np.abs(self.at(self.knots) - self.rows[:, :3])
        if self.miss.max() > FAIR:
            raise ValueError(f"a rim's curve of degree {bends} misses the brief's points by {self.miss.max(0)}")

    def edge(self, inner):
        along = np.linspace(0, self.length, int(self.length / 0.25))
        line = self.at(along)
        wide, foot = (np.interp(along, self.knots, self.rows[:, k]) for k in (3, 4))
        top, climb = line[:, 2], spline(self.knots, (self.rows[:, 2] - self.rows[:, 4]) / self.rows[:, 3])(along)
        # The underside of the lip runs level from the skin's own underside at the foot to the foot of the upright face.
        return Edge(line[:, :2], top, climb, top - EDGE_FACE, (top - EDGE_FACE - foot + THIN) / wide, wide, inner)

    def foot_points(self, inner):
        """The foot of the lip at the brief's points; inner is a place inside the shell."""
        way = self.at(np.clip(self.knots + 0.2, 0, self.length))[:, :2] - self.at(np.clip(self.knots - 0.2, 0, self.length))[:, :2]
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        into = np.column_stack([-way[:, 1], way[:, 0]])
        into *= np.sign(((inner - self.rows[:, :2]) * into).sum(1, keepdims=True))
        return np.column_stack([self.rows[:, :2] + into * self.rows[:, 3:4], self.rows[:, 4]])


class Roof:
    """The four shells' top and underside, for v 0 and up."""

    def __init__(self):
        self.front_slot, self.rear_slot = Slot(FRONT_SLOT, (0, -1)), Slot(REAR_SLOT, (0, -1))
        self.front_rim, self.rear_rim = Rim(FRONT_RIM, 3), Rim(REAR_RIM, 6, mirrored="last")
        self.side_rims = Rim(SIDE_FRONT_RIM, 5), Rim(SIDE_REAR_RIM, 5)
        self.edges = {
            "front": ([self.front_rim.edge((-20, 0))], [self.front_slot.edge("narrow")]),
            "rear": ([self.rear_rim.edge((12, 0))], [self.rear_slot.edge("narrow")]),
            "side": ([r.edge((-8, 20)) for r in self.side_rims], [self.front_slot.edge("side"), self.rear_slot.edge("side")]),
        }
        self.ridge = PEAK / np.linalg.norm(PEAK)
        self.skins = self._lay_skins()
        for shell, slots in {"front": [self.front_slot], "rear": [self.rear_slot], "side": [self.front_slot, self.rear_slot]}.items():
            base = lambda p, shell=shell: self._base(shell, p)
            self.edges[shell] = self.edges[shell][0], [slot.edge("side" if shell == "side" else "narrow", base) for slot in slots]

    def _lay_skins(self):
        front = [self.front_rim.foot_points((-20, 0))[:-1], self.front_slot.foot_points("narrow")]
        rear = [self.rear_rim.foot_points((12, 0))[2:], self.rear_slot.foot_points("narrow")]
        side_front = [self.side_rims[0].foot_points((-10, 20))[1:-1], self.front_slot.foot_points("side")]
        side_rear = [self.side_rims[1].foot_points((-6, 20))[1:-1], self.rear_slot.foot_points("side")]
        folds = np.array([(*(s * self.ridge), h) for s, h in RIDGE])
        side = self._skin_cells("side", cells(SIDE, SIDE_V))
        beside = self._beside_ridge(side)
        near = 0.4  # a cell on the fold belongs to both of its sides
        halves = [side[beside > near], side[beside < -near]]
        return {
            "front": self._folded(np.vstack([self._skin_cells("front", cells(FRONT, FRONT_V)), *front])),
            "rear": self._folded(np.vstack([self._skin_cells("rear", cells(REAR, REAR_V)), *rear])),
            "side": [Plate(np.vstack([half, folds, *feet])) for half, feet in zip(halves, (side_front, side_rear))],
        }

    def _skin_cells(self, shell, table):
        """The table's cells that lie on the base skin, not on a turned-up edge."""
        clear = np.ones(len(table), bool)
        for edge, wide in self._widths(shell):
            gap, *_ = edge.near(table[:, :2])
            clear &= gap > wide(table[:, :2])
        return table[clear]

    def _widths(self, shell):
        """For each edge of a shell: how far in its foot lies, by place."""
        rims = {"front": [self.front_rim], "rear": [self.rear_rim], "side": self.side_rims}[shell]
        slots = {"front": [(self.front_slot, "narrow")], "rear": [(self.rear_slot, "narrow")]}.get(
            shell, [(self.front_slot, "side"), (self.rear_slot, "side")]
        )
        found = []
        for rim, edge in zip(rims, self.edges[shell][0]):
            by_rim = lambda p, rim=rim: rim.rows[np.linalg.norm(p[:, None] - rim.rows[None, :, :2], axis=-1).argmin(1), 3] - 0.1
            found.append((edge, by_rim))
        for (slot, side), edge in zip(slots, self.edges[shell][1]):
            found.append((edge, lambda p, s=slot, k=side: np.interp((p - s.start) @ s.way, SLOT_AT, s.feet[k][0]) - SLIT_HALF + 0.1))
        return found

    @staticmethod
    def _off_fold(p):
        """Distance from the axis, rounded at the axis itself, so that the mirrored halves meet in a soft fold."""
        v = np.abs(p[:, 1])
        return np.column_stack([p[:, 0], np.where(v < FOLD, v**2 / (2 * FOLD) + FOLD / 2, v)])

    def _folded(self, points):
        plate = Plate(np.column_stack([self._off_fold(points[:, :2]), points[:, 2]]))
        return lambda p: plate(self._off_fold(p))

    def _beside_ridge(self, p):
        """Metres from the side shell's fold, positive towards the forecourt."""
        return -(p[:, 0] * self.ridge[1] - p[:, 1] * self.ridge[0])

    def shell_at(self, p):
        """Which shell each place belongs to."""
        front, rear = self.front_slot.across(p), self.rear_slot.across(p)
        return np.where((front > 0) & (front > rear), "front", np.where(rear > 0, "rear", "side"))

    def _skin(self, shell, p):
        if shell != "side":
            return self.skins[shell](p)
        mix = smooth_step(self._beside_ridge(p) / (2 * FOLD) + 0.5)
        return mix * self.skins["side"][0](p) + (1 - mix) * self.skins["side"][1](p)

    def _base(self, shell, p):
        """A shell's top without its turned-up edges: its skin, running into the level plate."""
        return PLATE_H + (self._skin(shell, p) - PLATE_H) * smooth_step(self.off_plate(p) / PLATE_ROUND)

    def slope_foot(self, slot, shell, along):
        """How far from a slot's middle line its slope ends: where it meets the skin or, near the notch, a rim's lip."""
        side, sign = ("side", -1) if shell == "side" else ("narrow", 1)
        slope = self.edges[shell][1][1 if slot is self.rear_slot and shell == "side" else 0]
        share = np.linspace(0.02, 1, 400)
        found = []
        for s, wide in zip(along, slot.wide[side](np.minimum(along, SLOT_AT[-3]))):
            across = SLIT_HALF + share * (wide + 0.5 - SLIT_HALF)
            p = slot.at(np.full(len(share), s), sign * across)
            above = np.min([slope.ramps(p)[0] - self._base(shell, p), *(slope.ramps(p)[0] - e.ramps(p)[0] for e in self.edges[shell][0])], axis=0)
            k = int(np.argmax(above < 0)) if (above < 0).any() else len(share) - 1
            part = above[k - 1] / max(above[k - 1] - above[k], 1e-9) if k and above[k] < 0 else 0
            found.append(across[k - 1] + part * (across[k] - across[k - 1]) if k else across[0])
        return np.array(found)

    @staticmethod
    def off_plate(p):
        low, high, wide = PLATE
        return np.hypot(np.maximum(np.maximum(low - p[:, 0], p[:, 0] - high), 0), np.maximum(np.abs(p[:, 1]) - wide, 0))

    def _thickness(self, shell, p):
        foot = np.full(len(p), np.inf)
        for edge, wide in self._widths(shell)[: len(self.edges[shell][0])]:
            foot = np.minimum(foot, np.maximum(edge.near(p)[0] - wide(p), 0))
        plate = self.off_plate(p)
        return THICK + (THIN - THICK) * plate / np.maximum(plate + foot, 1e-6)

    def heights(self, p):
        """The top and the underside at places given as rows of u and v."""
        p = np.asarray(p, float)
        top, under, owner = np.empty(len(p)), np.empty(len(p)), self.shell_at(p)
        for shell in ("front", "rear", "side"):
            mine = owner == shell
            if not mine.any():
                continue
            q = p[mine]
            level = smooth_step(self.off_plate(q) / PLATE_ROUND)
            high = self._base(shell, q)
            low = high - THICK + (THICK - self._thickness(shell, q)) * level
            for edge in (e for group in self.edges[shell] for e in group):
                ramp, ramp_under, soft = edge.ramps(q)
                high, low = higher(high, ramp, soft), higher(low, ramp_under, soft)
            top[mine], under[mine] = high, low
        return top, under

    def normals(self, p, reach=0.04):
        """Which way the top faces at each place, and the underside: read off the surface itself, so that shading shows no triangle."""
        p = np.asarray(p, float)
        climbs = [(a - b) / (2 * reach) for way in ((reach, 0), (0, reach)) for a, b in zip(self.heights(p + way), self.heights(p - np.array(way)))]
        faces = [np.column_stack([-climbs[k], -climbs[k + 2], np.ones(len(p))]) for k in (0, 1)]
        top, under = (f / np.linalg.norm(f, axis=1, keepdims=True) for f in faces)
        return top, -under

    def outline(self, step):
        """The north half's edge as lines, anticlockwise from above, each with the kind of edge it is.

        It runs from the rear rim on the axis round by the notches and the peak to the spout; between the front slot and
        the rear one it goes in to the plate and out again round each slot.
        """
        cut = lambda rim, slot, sign: _crossing(rim, slot, sign * SLIT_HALF)
        rear_end, front_end = cut(self.rear_rim, self.rear_slot, 1), cut(self.front_rim, self.front_slot, 1)
        side_rear_end, side_front_end = cut(self.side_rims[1], self.rear_slot, -1), cut(self.side_rims[0], self.front_slot, -1)
        run = lambda rim, a, b: rim.at(np.linspace(a, b, max(2, int(np.ceil(abs(b - a) / step)) + 1)))[:, :2]
        lines = [
            ("rim", run(self.rear_rim, self.rear_rim.length, rear_end)),
            *self._round(self.rear_slot, self.rear_rim.at(rear_end)[:2], self.side_rims[1].at(side_rear_end)[:2], 1, step),
            ("rim", run(self.side_rims[1], side_rear_end, 0.0)),
            ("rim", run(self.side_rims[0], self.side_rims[0].length, side_front_end)),
            *self._round(self.front_slot, self.side_rims[0].at(side_front_end)[:2], self.front_rim.at(front_end)[:2], -1, step),
            ("rim", run(self.front_rim, front_end, 0.0)),
        ]
        for (_, a), (_, b) in pairwise(lines):
            if np.linalg.norm(a[-1] - b[0]) > 1e-6:
                raise ValueError(f"the roof's outline breaks between {a[-1]} and {b[0]}")
        return lines

    @staticmethod
    def _round(slot, start, end, sign, step):
        """In along one side of a slot, across its inner end and out along the other."""
        far = [(p - slot.start) @ slot.way for p in (start, end)]
        count = int(np.ceil((min(far) - slot.first) / step)) + 1
        along = [np.linspace(slot.first, f, count) for f in far]
        inward, outward = slot.at(along[0], np.full(count, sign * SLIT_HALF))[::-1], slot.at(along[1], np.full(count, -sign * SLIT_HALF))
        return [("slot", inward), ("end", np.array([inward[-1], outward[0]])), ("slot", outward)]


def _crossing(rim, slot, across):
    """How far along a rim it meets the side of a slot."""
    along = np.linspace(0, rim.length, 4000)
    off = slot.across(rim.at(along)[:, :2]) - across
    k = np.flatnonzero(np.sign(off[:-1]) != np.sign(off[1:]))
    if len(k) != 1:
        raise ValueError(f"a rim meets the side of its slot {len(k)} times")
    k = k[0]
    return along[k] + (along[k + 1] - along[k]) * off[k] / (off[k] - off[k + 1])
