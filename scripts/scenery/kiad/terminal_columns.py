"""The Main Terminal's 64 columns, each one closed shape from the floor to the end of its fin over the roof."""

from functools import cache
from itertools import pairwise

import numpy as np
from common.mesh import Solid, normalised
from kiad.terminal_shapes import fair, filled, rounded
from kiad.terminal_sizes import BACK_HALF, BAY, COLUMNS, FLOOR, FOOT_HALF, HALF, SIDES, SLOTS, TILE


def back_edge(side, h):
    return side.foot + side.lean * (h - FLOOR)


COLUMN_ROWS = (4.70, 5.1, 5.6, 6.1, 6.6, 7.1, 7.6, 8.1, 8.7, 9.4, 10.2, 11.0, 12.5, 14.0, 15.5, 17.0, 18.6)
DEEP = 0.2  # how far the fin goes into the roof beyond its slot


@cache
def side_lines(section, side):
    """The outlines of a column seen along u: front, taper and back up to the shell, then the fin's lower and upper line.

    The lower line runs over the slot in an arch, then inside the shell to the lip, and ends on the end block's foot.
    """
    curve = fair(side.face, 0.05, lambda h: np.full(len(h), 10.0))
    head = side.face[-1][0]
    front, taper, back = [], [], []
    for h in (*(r for r in COLUMN_ROWS if r < head - 0.5), head):
        face, rear = float(np.interp(h, *curve.T)), back_edge(side, h)
        half = HALF + (FOOT_HALF - HALF) * min(max((8 - h) / (8 - FLOOR), 0), 1) ** 2
        front.append((face, h, half))
        taper.append((face + (rear - face) * 2 / 3, h, half))
        back.append((rear, h, BACK_HALF))
    back[-1] = (back_edge(side, side.head), side.head, BACK_HALF)
    lower = [*rounded(side.arch, 4), *inlet(section, side), *side.nose[:2]]
    return front, taper, back, lower, rounded(side.fin, 2)


def inlet(section, side):
    """The fin's lower line inside the shell, from the slot's outer end to the lip: never through the slot's leaning wall."""
    _, _, outer, below, _ = SLOTS[side.out]
    curve, out = section.top.curve, section.top.out
    past = side.out * (curve[:, 0] - outer)
    found = (past > 0.15) & (curve[:, 1] < side.nose[0][1] - 0.25) & (side.out * (curve[:, 0] - 86) > 0)
    wall = np.interp(past, (0, abs(below - outer)), (section.top.height(outer), section.under.height(below)))
    room = np.where(past < abs(below - outer), (curve[:, 1] - wall) / 2, DEEP)
    return (curve - np.minimum(room, DEEP)[:, None] * out)[found][:: 7 * side.out]


class Column:
    """One column with its fin, as a closed shape."""

    def __init__(self, section, side, u, tone, rng):
        self.section, self.side, self.lines, self.u, self.tone = section, side, side_lines(section, side), u, tone
        self.block = side.nose[1:]  # the end block's foot at the lip, and its three free corners
        self.solid = Solid(f"column {u:.1f} {side.out}")
        self.lay = rng.random(2)
        self.beside = (rng.random(), 0.0)
        self.edges()
        for s in (-1, 1):
            self.stem(s)
            self.head(s)
        self.foot()

    def tint(self, v, h):
        under, top = self.section.under.height(v) - h, h - self.section.top.height(v)
        dark = np.interp(under, (0, 2.5), (0.82, 1.0)) if under > 0 else np.interp(top, (0, 1.0), (0.85, 1.0))
        return self.tone * float(min(dark, np.interp(h, (FLOOR, 6.2), (0.88, 1.0))))

    def spread(self, p):
        return p[1] / TILE + self.beside[0], (p[2] - FLOOR) / TILE

    def flank(self, points, s, ways=None, material="column_concrete"):
        self.solid.face(points, material, [self.spread(p) for p in points], ways, [self.tint(p[1], p[2]) for p in points], (s, 0, 0))

    def band(self, path, sign, smooth):
        """The narrow face along a line of (v, h, half width). sign turns its outward direction."""
        u = self.u
        flat = np.array([p[:2] for p in path], float)
        run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(flat, axis=0), axis=1))]
        way = np.gradient(flat, run, axis=0)
        ways = normalised(np.column_stack([way[:, 1], -way[:, 0]])) * sign
        for i in range(len(path) - 1):
            (v0, h0, w0), (v1, h1, w1) = path[i], path[i + 1]
            points = [np.array(p) for p in ((u - w0, v0, h0), (u + w0, v0, h0), (u + w1, v1, h1), (u - w1, v1, h1))]
            spread = [((p[0] - u) / TILE + self.lay[0], run[j] / TILE) for p, j in zip(points, (i, i, i + 1, i + 1))]
            normals = [np.array([0, *ways[j]]) for j in (i, i, i + 1, i + 1)]
            shades = [self.tint(p[1], p[2]) for p in points]
            self.solid.face(points, "column_concrete", spread, normals if smooth else None, shades, sum(normals))

    def edges(self):
        """The narrow faces all round: the outer face and the fin's underside, the end block, the back edge and the fin's back."""
        front, _, back, lower, upper = self.lines
        out, full = self.side.out, lambda points: [(v, h, HALF) for v, h in points]
        self.band([*front, *full(lower[1:])], out, True)
        for one, two in pairwise(full(self.block)):
            self.band([one, two], out, False)
        self.band([back[k] for k in back_rows(back)], -out, True)
        self.band([back[-1], (*upper[0], HALF)], -out, False)
        self.band(full([*upper, self.block[-1]]), -out, True)

    def stem(self, s):
        """One side of the column under the shell."""
        front, taper, back, _, _ = self.lines
        # Light falls on the flanks that look at another northern column (brief, "Night").
        lit = self.side.out > 0 and abs(self.u + s * BAY) < abs(COLUMNS[0]) + 1
        paint = "column_lit" if lit else "column_concrete"
        a, b, ways = self.across(front, taper, s)
        for i in range(len(front) - 1):
            self.flank([a[i], b[i], b[i + 1], a[i + 1]], s, [ways[i], ways[i], ways[i + 1], ways[i + 1]], paint)
        a, b, ways = self.across(taper, back, s)
        for low, high in pairwise(back_rows(back)):
            middle = (low + high) // 2
            for i in range(low, high):
                k = low if i < middle else high
                self.flank([a[i], a[i + 1], b[k]], s, [ways[i], ways[i + 1], ways[k]], paint)
            self.flank([a[middle], b[low], b[high]], s, [ways[middle], ways[low], ways[high]], paint)

    def across(self, one, two, s):
        """The corners along two upright lines of one side, and its directions, even up the column so that its flare has no creases."""
        a, b = (np.array([[self.u + s * w, v, h] for v, h, w in line]) for line in (one, two))
        way = np.cross(b - a, np.gradient(a, axis=0) + np.gradient(b, axis=0))
        return a, b, normalised(way * np.sign(way[:, :1]) * s)

    def head(self, s):
        """One side of the fin, and of the column's head inside the shell."""
        _, taper, back, lower, upper = self.lines
        start = np.array([self.u + s * taper[-1][2], *taper[-1][:2]])
        for corner in filled([start[1:], *lower, *self.block[1:], *upper[::-1]]):
            self.flank([np.array([self.u + s * HALF, *p]) for p in corner], s, [np.array([s, 0, 0])] * 3)
        self.flank([start, np.array([self.u + s * back[-1][2], *back[-1][:2]]), np.array([self.u + s * HALF, *upper[0]])], s)

    def foot(self):
        front, taper, back, _, _ = self.lines
        corners = [(line[0], s) for line, s in ((front, -1), (taper, -1), (back, -1), (back, 1), (taper, 1), (front, 1))]
        points = [np.array([self.u + s * w, v, h]) for (v, h, w), s in corners]
        self.solid.face(points, "column_concrete", None, None, self.tone, (0, 0, -1))


def back_rows(back):
    """The back edge is straight, so a few of its rows will do."""
    return [0, 4, 7, 12, len(back) - 1]


def build_columns(section):
    rng = np.random.default_rng(1962)
    found = []
    for side in SIDES:
        found += [Column(section, side, u, float(rng.uniform(0.94, 1.0)), rng).solid for u in COLUMNS]
    return found
