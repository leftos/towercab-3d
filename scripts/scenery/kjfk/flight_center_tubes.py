"""KJFK TWA Flight Center: the two flight tubes with a collar at each end, and the flat-sided columns under them.

"brief" is docs/modelling/briefs/kjfk-flight-center.md, "cut" the 2017 laser scan cut across the tubes for this model, "D" the
measured drawings HABS NY-6371 (sheets 19 and 24).
"""

from itertools import pairwise
from typing import NamedTuple

import numpy as np
from common.mesh import Solid, ground_shade, normalised
from kjfk.flight_center_pictures import TILE
from kjfk.flight_center_skin import spline


class Tube(NamedTuple):
    """One tube. Everything along it is measured in metres from its start."""

    name: str
    start: tuple  # u and v of the middle line (cut: the middle between both sides, 0.9 m nearer the axis than first measured)
    end: tuple
    top: tuple  # distance and height of the top (brief, L); outside the collars the outer line, COLLAR_DROP over what is seen
    height: float  # D
    collars: tuple  # where the wide part begins and ends (D; the far one M, November 2020)
    columns: tuple  # where each stands (D)
    foot: float  # a column's width across the tube at the ground (D, M December 2025)
    heads: tuple  # each column's length along the tube at its underside (D)
    head_wide: float  # and their width across it there (D)


NORTH = Tube(
    "north tube", (14.82, 29.63), (63.57, 59.63),
    ((0, 5.41), (8, 5.78), (16, 6.37), (24, 6.87), (32, 7.36), (40, 7.70), (48, 7.82), (56, 7.81), (58, 7.80)), 3.66, (6.8, 54.0),
    (13.7, 29.0, 44.3), 0.95, (3.2, 2.4, 2.4), 3.0,
)  # fmt: skip
SOUTH = Tube(
    "south tube", (14.81, -30.09), (67.71, -79.44),
    ((0, 5.06), (8, 5.50), (16, 6.02), (24, 6.45), (32, 6.72), (40, 6.92), (48, 7.01), (56, 7.06), (68, 6.90), (73, 6.86)), 3.76,
    (6.8, 68.0), (13.6, 29.0, 44.3, 59.6), 1.20, (2.4, 2.4, 2.4, 2.4), 2.2,
)  # fmt: skip
TUBES = NORTH, SOUTH
WIDTH = 5.6  # outside (D, scaled; the cut reads 5.9 to 6.4 with the laser's own spot in it)
BULGE, SIDES = 2.8, 32  # exponent and points of the rounded section (brief)
NARROW_WIDTH, NARROW_HEIGHT, COLLAR_DROP = 4.4, 3.4, 0.13  # outside the collars (brief)
INWARD = 3.0  # how far the tube runs on into the head house (brief)
LIP = 0.35  # how long the collar's lip rounds over (brief)
GAP_AT, GAP_DEEP = 0.30, 0.30  # the dark gap: how much of the step it takes up, and how deep it lies behind the lip (chosen)
TILES_ROUND = 2  # plaster tiles on the way round a tube (brief)
RING_EVERY = 3.0  # metres between rings: the tube bends by less than 0.02 m on that length

FOOT_LONG = 0.50  # a column's length along the tube at the ground (M, December 2025; D sheets 19 and 24)
COLUMN_LOW, COLUMN_STEPS = (0.15, 0.30), 9  # rows near the ground, where the darkening changes, and steps from there to the top
COLUMN_CUTS = 4  # pieces of each side seen from above, so that its head follows the tube
SKIRT = -5.0
INTO_TUBE = 0.05  # how far a column's head reaches into the tube, so that no gap shows (brief)


class Line:
    """A tube's own frame: places along and across it, and its section at each place."""

    def __init__(self, tube):
        self.tube, self.start = tube, np.array(tube.start)
        run = np.array(tube.end) - self.start
        self.length = float(np.linalg.norm(run))
        self.way = run / self.length
        self.left = np.array([-self.way[1], self.way[0]])
        self.top = spline(*zip(*tube.top))

    def at(self, along, across, height):
        return np.array([*(self.start + along * self.way + across * self.left), height])

    def under(self, along, across):
        """Height of the wide tube's underside."""
        half = self.tube.height / 2
        return float(self.top(along)) - half - half * (1 - min(abs(across) * 2 / WIDTH, 1) ** BULGE) ** (1 / BULGE)

    def ring(self, along, share):
        """The section at a place. share runs from 0, the narrow tube before the collar, to 1, the wide one."""
        blend = lambda a, b: a + (b - a) * share
        top = float(self.top(along)) - blend(COLLAR_DROP, 0)
        half_wide, half_high = blend(NARROW_WIDTH, WIDTH) / 2, blend(NARROW_HEIGHT, self.tube.height) / 2
        turn = 2 * np.pi * (np.arange(SIDES) + 0.5) / SIDES
        rounded = lambda c: np.sign(c) * np.abs(c) ** (2 / BULGE)
        return np.array([self.at(along, half_wide * rounded(np.cos(a)), top - half_high + half_high * rounded(np.sin(a))) for a in turn])


def skin(solid, rings, material):
    """A smooth surface through rings that follow each other along the tube, or back along it inside a lip.

    The plaster tile lies with its upright marks round the tube, two tiles on the whole way round."""
    rings = np.array(rings)
    run = np.append(0, np.cumsum(np.linalg.norm(np.diff(rings, axis=0), axis=2).mean(1))) / TILE
    way = np.cumsum(np.linalg.norm(np.roll(rings, -1, axis=1) - rings, axis=2), axis=1)
    step = normalised(np.diff(rings, axis=0))
    turns = np.append(False, ((step[1:] * step[:-1]).sum(2) < 0.6).any(1))  # round a lip the tile starts anew, or its relief would be lit askew
    run = np.column_stack([run[:-1], run[1:]]) + 0.31 * np.cumsum(turns)[:, None]
    round_ = TILES_ROUND * np.column_stack([np.zeros(len(rings)), way]) / way[:, -1:]
    along, around = np.gradient(rings, axis=0), np.roll(rings, -1, axis=1) - np.roll(rings, 1, axis=1)
    normals = normalised(np.cross(around, along))
    for k in range(len(rings) - 1):
        for i in range(SIDES):
            j = (i + 1) % SIDES
            ids = [(k, i), (k, j), (k + 1, j), (k + 1, i)]
            start, end = run[k]
            places = [(start, round_[k, i]), (start, round_[k, i + 1]), (end, round_[k + 1, i + 1]), (end, round_[k + 1, i])]
            solid.face([rings[c] for c in ids], material, places, [normals[c] for c in ids])


def collar_lip(line, at, sign):
    """The collar's rounded lip as rings, from the bottom of the dark gap round to the wide tube. sign is the way the wide tube lies."""
    turn = np.linspace(0, np.pi, 9)
    rounding = [((LIP / 2 if a < np.pi / 2 else LIP) * (1 - np.sin(a)), (1 + GAP_AT) / 2 - (1 - GAP_AT) / 2 * np.cos(a)) for a in turn]
    return [line.ring(at + sign * s, share) for s, share in [(GAP_DEEP, GAP_AT), *rounding]]


def build_tube(line):
    """One closed shape: the narrow start, the dark gap, the lip, the wide tube, and the same again at its far end."""
    solid, (near, far) = Solid(line.tube.name), line.tube.collars
    stations = lambda a, b: np.linspace(a, b, int(np.ceil((b - a) / RING_EVERY)) + 1)
    start = [line.ring(s, 0) for s in stations(-INWARD, near + GAP_DEEP)]
    wide = [*collar_lip(line, near, 1), *(line.ring(s, 1) for s in stations(near + LIP, far - LIP)[1:-1]), *collar_lip(line, far, -1)[::-1]]
    end = [line.ring(s, 0) for s in stations(far - GAP_DEEP, line.length)]
    for rings in (start, wide, end):
        skin(solid, rings, "plaster")
    back = np.append(-line.way, 0)
    for one, two, out in ((start[-1], wide[0], back), (end[0], wide[-1], -back)):
        for i in range(SIDES):
            j = (i + 1) % SIDES
            solid.face([one[i], one[j], two[j], two[i]], "frame_dark", facing=out)
    solid.face(list(start[0]), "plaster", facing=back)
    solid.face(list(end[-1]), "plaster", facing=-back)
    return solid


def arc(share, high, out):
    """How far a column's side has leaned out at a share of its height: a circle's arc, upright at the ground, out metres off at the top."""
    radius = (high * high + out * out) / (2 * out)
    return radius - np.sqrt(radius**2 - (share * high) ** 2)


def build_column(line, number):
    """One column: a rectangle in plan at every height, its four sides upright at the ground and opening in one arc each up to the tube."""
    solid, tube, along = Solid("column"), line.tube, line.tube.columns[number]
    foot, head = np.array([FOOT_LONG, tube.foot]) / 2, np.array([tube.heads[number], tube.head_wide]) / 2
    lowest = min(line.under(along + x, 0.0) for x in (-head[0], head[0]))  # there the sides have opened in full, all at the same height
    cuts = np.linspace(-1, 1, COLUMN_CUTS + 1)

    def place(x, y, row):
        """A place of the skin: x and y are shares of half the column's length and width, row a height near the ground or a share of the way up."""
        top = line.under(along + x * head[0], y * head[1]) + INTO_TUBE
        height = row if row <= COLUMN_LOW[-1] else COLUMN_LOW[-1] + (row - COLUMN_LOW[-1]) / (1 - COLUMN_LOW[-1]) * (top - COLUMN_LOW[-1])
        share = np.clip(height / lowest, 0, 1)
        half = foot + np.array([arc(share, lowest, h - f) for f, h in zip(foot, head)])
        return line.at(along + x * half[0], y * half[1], height)

    rows = [SKIRT, 0.0, *COLUMN_LOW, *np.linspace(COLUMN_LOW[-1], 1, COLUMN_STEPS + 1)[1:]]
    for face, side in enumerate(((1, 0), (0, 1), (-1, 0), (0, -1))):  # each face is smooth by itself, and they meet in sharp corners
        spots = [(side[0], c) if side[0] else (c, side[1]) for c in cuts]
        grid = np.array([[place(x, y, row) for x, y in spots] for row in rows])
        out = np.append(side[0] * line.way + side[1] * line.left, 0)
        up, across = np.gradient(grid[1:], axis=0), np.gradient(grid[1:], axis=1)
        normals = normalised(np.cross(across, up))
        normals = np.concatenate([normals[:1], normals])
        normals *= np.sign(normals[0, 0] @ out)
        normals[:2] = out
        wide = np.linalg.norm(grid[:, :, :2] - grid[:, :1, :2], axis=2)
        # No two faces show the same stretch of the tile.
        picture = np.dstack([(wide - wide[:, -1:] / 2) / TILE + 0.37 * number + 0.25 * face, grid[..., 2] / TILE])
        for k in range(len(grid) - 1):
            for i in range(len(spots) - 1):
                ids = [(k, i), (k, i + 1), (k + 1, i + 1), (k + 1, i)]
                corner = [grid[c] for c in ids]
                solid.face(corner, "plaster", [picture[c] for c in ids], [normals[c] for c in ids], [ground_shade(p[2]) for p in corner], facing=out)
    for row, up in ((SKIRT, -1), (1, 1)):
        for (a, b), (c, d) in ((p, q) for p in pairwise(cuts) for q in pairwise(cuts)):
            solid.face([place(a, c, row), place(b, c, row), place(b, d, row), place(a, d, row)], "plaster", facing=(0, 0, up))
    return solid


def build():
    """Both tubes and their columns."""
    lines = [Line(tube) for tube in TUBES]
    return [*(build_tube(line) for line in lines), *(build_column(line, k) for line in lines for k in range(len(line.tube.columns)))]
