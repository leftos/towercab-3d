"""KSMF walkway from Terminal B to Concourse B: two glazed bridges on concrete piers, and the tall glass hub they meet in.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksmf/walkway.py --out .tmp/scenery/ksmf-walkway

    --out DIR      where the GLB, walkway_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --samples N    render quality: few while shaping, 96 for stills that are judged
    --no-build     measure and render the GLB already in --out
    --draft        end well though a measure fails, so that a builder sends the files back

Every part is a closed shape that butts against or sinks into its neighbours. The GLB is then
read back from disk and measured against the targets below, beside terminal-b.glb where the two meet.

Axes: metres, Z up. Every place in this file is Terminal B's u (bearing 90.7), v (bearing 0.7) and height over
its south plaza; build() moves the whole to its own origin, the middle of the hub's tall north glass.
The hub and the southern bridge lie at 45 degrees: s runs along them toward Terminal B (bearing 135.7) and
t across, toward the people mover (45.7), both from that origin. st() turns them into u and v.

Every size is from docs/modelling/briefs/ksmf-walkway.md, which gives its source.
"""

import argparse
import hashlib
import json
import math
import sys
import zlib
from copy import copy
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path

import bpy
import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, ground_shade, normalised, prism, to_object
from common.textures import blank, blend, line, rgb

# ---------------------------------------------------------------- where it stands
AXIS = 90.7  # bearing of +X
VERSION = "1.1.0"  # the airport's: Terminal B, the garage and this walkway are published together
ORIGIN = (-116.7, 218.1)  # in Terminal B's u and v
TURN = math.sqrt(0.5)
ENTRY = {
    "id": "walkway",
    "modelFile": "walkway.glb",
    "scale": 1,
    "position": {"lat": 38.6937303, "lon": -121.5927919, "height": -0.11, "rotation": AXIS},  # level with Terminal B on the app's ground
    "replaces": [],
}
TERMINAL_B = REPO / "scenery" / "KSMF" / "terminal-b.glb"
SKIRT = -5.0
SEAM = 0.002  # shapes that stand against each other stay this far apart, so each is measured as its own


@dataclass(frozen=True)
class Section:
    """Heights of a bridge: underside, foot and head of the glass, foot of the roof band, top of the rim."""

    foot: float
    sill: float
    head: float
    eave: float
    top: float


# ---------------------------------------------------------------- bridges
SOUTH, NORTH = Section(11.6, 13.55, 16.55, 17.2, 18.95), Section(3.7, 4.95, 7.75, 8.4, 10.15)
OVERHANG, GLASS_IN, STRIP_IN = 0.70, 0.10, 0.30
RIM, DECK_IN, DECK_DROP, DECK_FALL = 0.35, 0.60, 0.25, 0.10
LEDGE_FALL, SOFFIT_RISE = 0.03, 0.05
POST, POST_FOOT = 0.10, 0.15  # width, and how far the foot falls inward
EDGE_POST_IN = 0.022  # a post beside a flush panel stands this much behind its face, or the two would share a plane

CONNECTOR_U, CONNECTOR_V, STATION_U, STATION_V = (-25.1, -13.4), 65.6, -12.8, 101.2
SOUTH_T, SOUTH_END = 7.2, 37.7
STATION_EAVE = 102.8  # past the station's roof
BLOCK_IN, NECK_IN = 65.95, -15.88  # rim and overhang end here, just inside Terminal B's block and the hub's low glass
NORTH_U, NECK_T, NECK_END = (-137.2, -126.2), 7.5, -15.7
HALL_U, HALL_V = -125.2, (340.0, 372.0)
TOWER_EAVE = 46.6  # the overhang ends inside the stair tower
SOUTH_POSTS = (
    48.3, 50.8, 53.8, 55.1, 58.1, 59.3, 62.3, 64.8, 66.0, 68.4, 71.6, 72.7, 75.8, 77.0, 79.4, 80.6, 83.0, 86.1, 87.3, 90.4, 92.8,
    94.0, 96.5, 97.7, 100.1, 101.3, 104.4, 105.8, 108.6, 111.1, 112.3, 114.7, 115.9, 118.1, 119.6, 122.7, 123.9, 126.9, 129.3,
    130.6, 133.0, 134.2,
)  # fmt: skip
SOUTH_POSTS_NE = (42.0, 45.2, *SOUTH_POSTS)
CONNECTOR_POSTS_W = (
    74.5, 75.7, 78.2, 81.2, 82.5, 84.9, 86.1, 89.1, 91.6, 92.8, 95.3, 98.3, 99.5, 102.0, 103.2, 105.5, 108.7, 111.1, 112.3, 115.3,
)  # fmt: skip
CONNECTOR_POSTS_E = (105.6, 108.7, 111.1, 112.3, 115.4, 117.8, 120.8, 123.3)
JOINTS = (340.0, 315.6, 291.2, 266.8)
SPAN_POSTS = tuple(j - d for j in JOINTS for d in (0.6, 3.05, 5.5, 6.7, 9.15, 11.6, 12.8, 15.25, 17.7, 18.9, 21.35, 23.8))
NORTH_SOLID_E = 327.2
NORTH_POSTS_E = tuple(v for v in (*SPAN_POSTS, 241.8, 239.35) if v < NORTH_SOLID_E + 0.05)
HALL_POSTS = (340.6, 343.05, 345.5, 346.7, 349.15, 351.6, 352.8, 355.25, 357.65, 358.85, 361.3, 363.75, 364.95, 367.4, 369.5)
NORTH_POSTS_W = (*SPAN_POSTS, 241.8, 239.35, 236.9, 235.7, 233.25, 230.8, *HALL_POSTS)

# ---------------------------------------------------------------- hub
HUB_S, HUB_T, BASE_TOP, HUB_GLASS_IN = (-16.0, 38.0), 10.0, 4.35, 0.10
TALL_S, SOLID_TOP, SOLID_END = (0.0, 24.0), 13.3, 35.9
CROSS_BAR = (13.18, 13.34)
EAVE_T, BAND_DEEP, TIP_EDGE = 11.5, 1.05, 0.30
HIGH_ROOF = ((-3.7, 21.4), (0.4, 21.55), (4, 21.6), (9.5, 21.45), (15.3, 21.0), (21.2, 20.2), (27, 19.4), (32.9, 18.85), (38, 18.6))
LOW_ROOF = ((-18.2, 12.2), (-13.6, 13.1), (-7.8, 13.7), (-2, 14.1), (0.6, 14.22))
HIGH_TIP, LOW_TIP = 2.0, 1.0  # how far behind the tip the full depth is reached
LOW_ROOF_END = 0.10  # inside the tall glass; only the overhangs run on
ROOF_STEP = 2.0
LOW_POSTS = (-14.4, -11.9, -8.9, -5.8, -2.8, -0.3)
TALL_POSTS = (0.9, 3.3, 6.4, 8.8, 10.0, 11.9, 14.6, 16.4, 17.7, 19.5, 22.2, 24.0)
REAR_POSTS = (25.3, 27.7, 30.7, 33.2, 34.7, 35.9)
NORTH_WALL_POSTS, LOW_WALL_POSTS = (0, 2.4, 4.8, 7.2), (0, 2.8, 5.6, 8.5)
STAIR_S, STAIR_T, STAIR_TOP = (37.8, 46.9), (-11.4, -7.15), 18.65  # 0.05 m inside the bridge
LIFT_S, LIFT_T, LIFT_TOP = (8.85, 27.3), (9.87, 14.3), 15.9  # just inside the hub's glass
PIT = 4.5  # lids and feet nobody sees fall away this deep: a level one lies hidden close behind the walls

# ---------------------------------------------------------------- supports
SOUTH_COLUMNS = ((45.3, (-4.1, 4.1), 2.1), (71.7, (-4.1, 4.1), 2.1), (87.5, (0,), 2.0), (118.0, (0,), 3.0))  # s, t, how wide
SOUTH_HEADS = ((45.3, 6.5, 2.4), (71.7, 6.5, 2.4), (87.5, 7.0, 2.4), (118.0, 7.0, 3.0))  # s, half length, width
SOUTH_HEAD_Z, SOUTH_GIRDERS, SOUTH_GIRDER_Z = (9.6, 11.65), ((-4.1, 4.1), 1.5, (37.8, 134.0)), (9.95, 11.62)
CONNECTOR_ROWS, CONNECTOR_PIERS, CONNECTOR_COLUMN = (-26.5, -19.5), (75.1, 104.3), 2.2
CONNECTOR_HEAD, CONNECTOR_GIRDER = ((-28.2, -14.4), 2.6), (1.6, (72.5, 107.0), (9.75, 11.62))
BARE_GIRDER_TOP = 11.59  # beside the wall, 0.06 m under the heads it crosses
BARE_FALL = 0.05  # from the connector's wall to the heads' outer end
NORTH_PIERS, NORTH_COLUMN = (*JOINTS, 242.4), (-131.7, 2.0)
NORTH_HEAD, NORTH_HEAD_Z = ((-137.0, -126.4), 2.4), (2.55, 3.75)
HALL_COLUMNS = ((-136.2, 349.7), (-136.2, 357.0), (-136.2, 364.3))
HALL_COLUMN = 0.90
SIDES = 16

# ---------------------------------------------------------------- images: what lies where
PANEL, PANEL_COLOUR = (6.10, 3.05), "#C2C2BC"
GLASS_ROW, LEVEL_BAR, PANES, GLASS_ROWS = 1.485, 0.06, 4, 2
ROOF_SEAMS = 1.6
SWATCH = {"panel": (0.125, 0.25), "wall_glass": (0.125, 0.25)}  # plain spots, for faces that carry no pattern
UNDER_SHADE, EAVE_SHADE, EAVE_FADE = 0.75, 0.80, 1.5


# ================================================================ places and heights
def st(s, t):
    """u and v of a place on the hub's own axes."""
    return ORIGIN[0] + TURN * (s + t), ORIGIN[1] + TURN * (t - s)


def to_st(p):
    a, b = (p[0] - ORIGIN[0]) / TURN, (p[1] - ORIGIN[1]) / TURN
    return (a - b) / 2, (a + b) / 2


def smooth_curve(points):
    """One curve with no bend through the points: the natural cubic spline."""
    x, y = np.array(points, float).T
    h, slope = np.diff(x), np.diff(y) / np.diff(x)
    n = len(x)
    system, right = np.eye(n), np.zeros(n)
    for i in range(1, n - 1):
        system[i, i - 1 : i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        right[i] = 6 * (slope[i] - slope[i - 1])
    bend = np.linalg.solve(system, right)

    def at(s):
        i = int(np.clip(np.searchsorted(x, s) - 1, 0, n - 2))
        a, b, wide = x[i + 1] - s, s - x[i], h[i]
        cubic = (bend[i] * a**3 + bend[i + 1] * b**3) / (6 * wide)
        return float(cubic + (y[i] / wide - bend[i] * wide / 6) * a + (y[i + 1] / wide - bend[i + 1] * wide / 6) * b)

    return at


class HubRoof:
    """One of the hub's two roofs: heights along s, straight from station to station as it is built."""

    def __init__(self, points, tip, extra=()):
        self.curve, self.first, self.tip = smooth_curve(points), points[0][0], tip
        fixed = sorted({*(p[0] for p in points), points[0][0] + tip, *extra})
        self.stations = [fixed[0]]
        for a, b in pairwise(fixed):
            count = math.ceil((b - a) / ROOF_STEP - 1e-9)
            self.stations += [a + (b - a) * k / count for k in range(1, count + 1)]
        self.tops = [self.curve(s) for s in self.stations]
        self.unders = [z - self.depth(s) for s, z in zip(self.stations, self.tops)]

    def depth(self, s):
        return TIP_EDGE + (BAND_DEEP - TIP_EDGE) * min((s - self.first) / self.tip, 1)

    def top(self, s):
        return float(np.interp(s, self.stations, self.tops))

    def under(self, s):
        return float(np.interp(s, self.stations, self.unders))

    def normal(self, p):
        """Upward normal of the curve at a point of the model."""
        s = to_st(p)[0]
        slope = (self.curve(s + 0.01) - self.curve(s - 0.01)) / 0.02
        return normalised([-slope * TURN, slope * TURN, 1.0])


HIGH, LOW = HubRoof(HIGH_ROOF, HIGH_TIP), HubRoof(LOW_ROOF, LOW_TIP, (LOW_ROOF_END,))


# ================================================================ looks and plain shapes
def paint(material, uv=None, normal=None, shade=1.0):
    """What a face looks like. uv, normal and shade are functions of a point, or fixed."""
    spot = SWATCH.get(material, (0.5, 0.5))
    return material, uv or (lambda p: spot), normal, shade if callable(shade) else (lambda p: shade)


def add(solid, corners, look, facing=None):
    material, uv, normal, shade = look
    corners = [np.asarray(p, float) for p in corners]
    normals = [normal(p) for p in corners] if normal else None
    solid.face(corners, material, [uv(p) for p in corners], normals, [shade(p) for p in corners], facing)


def fan(solid, loop, centre, look, up=True):
    """Closes a loop (anticlockwise from above) with triangles from a point: points in the middle of its sides leave no slivers."""
    for a, b in zip(loop, [*loop[1:], loop[0]]):
        add(solid, [centre, a, b] if up else [centre, b, a], look)


def cross(a, b, c):
    """Twice the area of a triangle seen from above, positive when it runs anticlockwise."""
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def fill(solid, loop, look, up=True):
    """Fills an outline (anticlockwise from above) with triangles between its own points, which keep their heights.

    It cuts the best-shaped corner off again and again, so points in the middle of a slanting side make no slivers.
    """
    points = [tuple(map(float, p)) for p, before in zip(loop, [loop[-1], *loop[:-1]]) if math.dist(p, before) > 1e-4]
    left = list(range(len(points)))

    def quality(k):
        a, b, c = (left[(k + d) % len(left)] for d in (-1, 0, 1))
        tri = points[a], points[b], points[c]
        area = cross(*tri)
        if area < 1e-6:
            return -1.0
        for i in left:
            if i not in (a, b, c) and all(cross(p, q, points[i]) > -1e-7 for p, q in zip(tri, (*tri[1:], tri[0]))):
                return -1.0
        return area / max(math.dist(p[:2], q[:2]) for p, q in zip(tri, (*tri[1:], tri[0]))) ** 2

    while len(left) > 2:
        best = max(range(len(left)), key=quality)
        if quality(best) < 0:
            raise ValueError(f"{solid.name}: an outline that cannot be filled")
        add(solid, [points[left[(best + d) % len(left)]] for d in (-1, 0, 1)], look, (0, 0, 1 if up else -1))
        del left[best]


def upright(name, loop, low, high, material, shade=1.0):
    """A plain block over a loop of places (anticlockwise from above). low is a height, or one for each corner."""
    feet = low if isinstance(low, list) else [low] * len(loop)
    spot = SWATCH.get(material, (0.5, 0.5))
    return prism(name, [(*p[:2], z) for p, z in zip(loop, feet)], [(*p[:2], high) for p in loop], material, shade, [spot] * 4)


def rect_st(s, t):
    return [st(s[0], t[0]), st(s[1], t[0]), st(s[1], t[1]), st(s[0], t[1])]


def rect(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def rod(name, place, radius, top):
    """A round, smooth column from the skirt. Both ends are steep pits, since a level lid would lie close behind what it carries."""
    solid = Solid(name)
    middle = np.array([*place, 0.0])
    turn = [np.array([math.cos(a), math.sin(a), 0]) for a in 2 * np.pi * np.arange(SIDES) / SIDES]
    ring = [[middle + [0, 0, z] + radius * n for n in turn] for z in (SKIRT, *GROUND_ROWS, top)]
    look = paint("concrete", normal=lambda p: normalised([p[0] - middle[0], p[1] - middle[1], 0]), shade=lambda p: ground_shade(p[2]))
    for low, high in pairwise(ring):
        for i in range(SIDES):
            j = (i + 1) % SIDES
            add(solid, [low[i], low[j], high[j], high[i]], look)
    fan(solid, ring[0], middle + [0, 0, SKIRT + radius], paint("concrete"), up=False)
    fan(solid, ring[-1], middle + [0, 0, top - radius], paint("concrete"))
    return solid


def cradle(name, loop, low, tops, lids):
    """A concrete block under a bridge: walls round a loop, a level foot, and a lid in parts.

    lids are lists of corner numbers. A part of four corners in a list is seen and lies flat; one in a tuple is hidden
    inside the bridge and falls into a valley along its middle.
    """
    solid, look = Solid(name), paint("concrete")
    feet, heads = [(*p, low) for p in loop], [(*p, z) for p, z in zip(loop, tops)]
    n = len(loop)
    for i in range(n):
        j = (i + 1) % n
        add(solid, [feet[i], feet[j], heads[j], heads[i]], look, (loop[j][1] - loop[i][1], loop[i][0] - loop[j][0], 0))
    fill(solid, feet, paint("concrete", shade=UNDER_SHADE), up=False)
    for lid in lids:
        corner = [np.array(heads[i]) for i in lid]
        if isinstance(lid, list):
            add(solid, corner, look, (0, 0, 1))
        else:
            valley(solid, corner, look)
    return solid


def valley(solid, corner, look):
    """A hidden lid of four corners that falls steeply from every side to a line along its middle."""
    if np.linalg.norm(corner[1] - corner[0]) < np.linalg.norm(corner[2] - corner[1]):
        corner = corner[1:] + corner[:1]
    half = np.linalg.norm(corner[2] - corner[1]) / 2
    along = normalised(corner[1] - corner[0]) * half * 0.98
    one = (corner[0] + corner[3]) / 2 + along - [0, 0, half]
    two = (corner[1] + corner[2]) / 2 - along - [0, 0, half]
    for part in ([corner[0], corner[1], two, one], [corner[2], corner[3], one, two], [corner[1], corner[2], two], [corner[3], corner[0], one]):
        add(solid, part, look, (0, 0, 1))


# ================================================================ walls in columns and rows
@dataclass(frozen=True)
class Cell:
    """One field of a wall: how far it is set back, what paints it (from its two ends), its cuts, and the paint of its edges."""

    depth: float
    look: object
    edge: tuple
    cuts: tuple = ()  # where panes part, as shares of the column
    tucked: bool = False  # in a Crown's row: the end of the neighbour's overhang covers it


class Belt:
    """Closed walls round a path (anticlockwise from above), in columns and rows whose cells are set back by depths of their own.

    height(level, place, depth) is the height of a level there, so ledges can slope and tops can follow a curve. The faces
    of the last row are left to a Crown when there is one.
    """

    def __init__(self, name, path, rows, height, cell):
        self.solid, self.rows, self.height = Solid(name), rows, height
        self.path = [np.asarray(p, float)[:2] for p in path]
        self.n = len(path)
        self.along = [normalised(self.path[(i + 1) % self.n] - self.path[i]) for i in range(self.n)]
        self.out = [np.array([w[1], -w[0]]) for w in self.along]
        self.cells = {(c, r): cell(c, r) for c in range(self.n) for r in range(rows)}
        self.inward = [self._corner(i) for i in range(self.n)]

    def _corner(self, i):
        """The way one metre of depth moves a corner. An overhang that ends at a wall flush in every row slides along that wall."""
        flush = [all(self.cells[c % self.n, r].depth == 0 for r in range(self.rows)) for c in (i - 1, i)]
        one, two = self.out[i - 1], self.out[i]
        sunk = any(self.cells[c % self.n, r].depth > 0 for c in (i - 1, i) for r in range(self.rows))
        if one @ two > 1 - 1e-9 or flush[0] == flush[1] or sunk:
            return -(one + two) / (1 + one @ two)
        return np.linalg.solve(np.array([one, two]), [-1.0 * (not flush[0]), -1.0 * (not flush[1])])

    def _place(self, p, level, depth):
        return np.append(p, self.height(level, p, depth))

    def at(self, i, depth, level):
        i %= self.n
        return self._place(self.path[i] + depth * self.inward[i], level, depth)

    def edge(self, key, level):
        """A cell's edge at a level from end to end, with its cuts."""
        c, cell = key[0], self.cells[key]
        a, b = self.path[c], self.path[(c + 1) % self.n]
        cuts = [self._place(a + k * (b - a) - cell.depth * self.out[c], level, cell.depth) for k in cell.cuts]
        return [self.at(c, cell.depth, level), *cuts, self.at(c + 1, cell.depth, level)]

    def _stack(self, i, level, low, high):
        """Every depth met at a corner of the grid, so that the steps that meet there share their points."""
        keys = [(c % self.n, r) for c in (i - 1, i) for r in (level - 1, level)]
        around = {self.cells[key].depth for key in keys if key in self.cells}
        return sorted(d for d in around if low <= d <= high)

    def _step(self, one, two, nodes, towards):
        """The face between two cells set back by different depths. towards points from the first cell to the second."""
        a, b = self.cells[one], self.cells[two]
        if a.depth == b.depth:
            return
        front, deep = (a, b) if a.depth < b.depth else (b, a)
        facing = np.asarray(towards, float) * (1 if deep is b else -1)
        ends = [[self.at(i, d, level) for d in self._stack(i, level, front.depth, deep.depth)] for i, level in nodes]
        if nodes[0][1] == nodes[1][1] and (a.cuts or b.cuts):  # between two rows the panes' points lie along the step
            if max(map(len, ends)) > 2:
                raise ValueError("a step beside panes meets a third depth")
            ends = [self.edge(one, nodes[0][1]), self.edge(two, nodes[0][1])]
        material, uv, _, shade = front.edge
        self.solid.strip(*ends, material, facing, uv, None, shade)

    def walls(self, crowned):
        for (c, r), cell in self.cells.items():
            last = crowned and r == self.rows - 1
            if not last:
                low, high = self.edge((c, r), r), self.edge((c, r), r + 1)
                for a, b, d, e in zip(low, low[1:], high[1:], high):
                    add(self.solid, [a, b, d, e], cell.look(a, b), (*self.out[c], 0))
                self._step(((c - 1) % self.n, r), (c, r), [(c, r), (c, r + 1)], (*self.along[c], 0))
            if r + 1 < self.rows:
                self._step((c, r), (c, r + 1), [(c, r + 1), (c + 1, r + 1)], (0, 0, 1))
        return self

    def outline(self, row, level):
        """All points of a row's edge at a level, once round."""
        found = []
        for c in range(self.n):
            for p in [self.at(c, self.cells[(c - 1) % self.n, row].depth, level), *self.edge((c, row), level)[:-1]]:
                if not found or np.linalg.norm(p - found[-1]) > 1e-6:
                    found.append(p)
        return found

    def pit(self, row, level, centre, up):
        """A hidden lid or foot that falls away from the walls to one point."""
        fan(self.solid, self.outline(row, level), centre, paint("dark_gap"), up)
        return self


class Crown:
    """The roof of a belt: its last row of walls, a rim, the rim's inner face leaning to the deck, and a deck that falls to a middle line.

    rims says for each column whether it has a rim. Without one the deck runs out to the wall's own face, against a neighbour.
    """

    def __init__(self, belt, top, rims):
        self.belt, self.solid, self.top, self.deck = belt, belt.solid, top, top - DECK_DROP
        r, self.feet, self.rim, self.looks, self.column = belt.rows - 1, [], [], [], []
        for c in range(belt.n):
            before, cell = belt.cells[(c - 1) % belt.n, r], belt.cells[c, r]
            if cell.tucked:  # the wall goes on where the neighbour's overhang ends
                self._side(belt.at(c, before.depth, r), rims[c], belt.cells[c + 1, r].look, c + 1)
            if cell.tucked or before.tucked:
                continue
            if before.depth != cell.depth:  # the closed end of an overhang
                self._side(belt.at(c, before.depth, r), rims[c - 1] and rims[c], lambda a, b, e=cell.edge: paint(e[0]), -1)
            self._side(belt.at(c, cell.depth, r), rims[c], cell.look, c)
        self.n = len(self.feet)
        way = [normalised(self.feet[(k + 1) % self.n][:2] - self.feet[k][:2]) for k in range(self.n)]
        self.way, self.out = way, [np.array([w[1], -w[0]]) for w in way]

    def _side(self, foot, rim, look, column):
        self.feet.append(foot)
        self.rim.append(rim)
        self.looks.append(look)
        self.column.append(column)

    def at(self, k, depth, z):
        """The point over corner k that lies depth inside the sides with a rim, and on those without."""
        k %= self.n
        one, two = self.out[k - 1], self.out[k]
        back = -np.array([depth * self.rim[k - 1], depth * self.rim[k]])
        if one @ two > 1 - 1e-9:
            if self.rim[k - 1] != self.rim[k]:
                raise ValueError("a rim cannot end in the middle of a side")
            shift = back[0] * one
        else:
            shift = np.linalg.solve(np.array([one, two]), back)
        return np.append(self.feet[k][:2] + shift, z)

    def _mixed(self, k):
        return self.rim[k % self.n] != self.rim[(k - 1) % self.n]

    def _bends_in(self, k):
        k %= self.n
        return self.way[k - 1][0] * self.way[k][1] - self.way[k - 1][1] * self.way[k][0] < 0

    def _rimmed(self, k):
        """The wall, the rim and its inner face along one side."""
        white, facing = paint("flat_white"), (*self.out[k], 0)
        sides = []
        for i in (k, (k + 1) % self.n):
            middle = [self.at(i, 0, self.deck)] if self._mixed(i) else []
            sides.append([self.feet[i], *middle, self.at(i, 0, self.top)])
        material, uv, _, shade = self.looks[k](self.feet[k], self.feet[(k + 1) % self.n])
        self.solid.strip(*sides, material, facing, uv, None, shade)
        outer, inner, low = ([self.at(i, d, z) for i in (k, k + 1)] for d, z in ((0, self.top), (RIM, self.top), (DECK_IN, self.deck)))
        add(self.solid, [*outer, *inner[::-1]], white, (0, 0, 1))
        add(self.solid, [*inner, *low[::-1]], white, (0, 0, 1))

    def _plain(self, k):
        """The wall along a side without a rim, and the cut ends of the rims beside it."""
        line = [self.at(k, 0, self.deck)]
        for i, sign in ((k, 1), ((k + 1) % self.n, -1)):
            if self._mixed(i):
                cut = [self.at(i, 0, self.deck), self.at(i, DECK_IN, self.deck), self.at(i, RIM, self.top), self.at(i, 0, self.top)]
                inwards = self._bends_in(i)
                add(self.solid, cut, paint("flat_white"), (*(self.out[k] * (-1 if inwards else 1)), 0))
                if not inwards:
                    line.append(cut[1])
        line.append(self.at(k + 1, 0, self.deck))
        material, uv, _, shade = self.looks[k](self.feet[k], self.feet[(k + 1) % self.n])
        self.solid.strip([self.feet[k], self.feet[(k + 1) % self.n]], line, material, (*self.out[k], 0), uv, None, shade)

    def build(self, far, middle):
        """far is the belt's column at the other end from its first corner; middle is the deck's lowest line, from the first end to it."""
        loop, split = [], 0
        for k in range(self.n):
            (self._rimmed if self.rim[k] else self._plain)(k)
            found = [self.at(k, DECK_IN, self.deck)]
            if self._mixed(k) and self._bends_in(k):
                corner = self.at(k, 0, self.deck)
                found = [corner, *found] if self.rim[k] else [*found, corner]
            loop += found
            if self.column[k] == far:
                split = len(loop) - 1
        white, low = paint("flat_white"), [(*p[:2], self.deck - DECK_FALL) for p in middle]
        fill(self.solid, [*loop[: split + 1], *low[::-1]], white)
        fill(self.solid, [*loop[split + 1 :], *low], white)
        add(self.solid, [loop[split], loop[split + 1], low[-1]], white, (0, 0, 1))
        add(self.solid, [loop[-1], loop[0], low[0]], white, (0, 0, 1))
        return self.solid


# ================================================================ looks of the walls
def panels(joint, shade=1.0):
    """Panels with upright joints every 1.525 m along a wall and level ones that pass through the height joint."""

    def look(a, b):
        way = normalised(np.asarray(b[:2]) - np.asarray(a[:2]))
        return paint("panel", lambda p: (float((np.asarray(p[:2]) - ORIGIN) @ way) / PANEL[0], (p[2] - joint) / PANEL[1]), shade=shade)

    return look


def panes(lift, shade=1.0):
    """Glass: each piece between two posts takes one pane of the image, the same one in every row of its column."""

    def look(a, b):
        middle = np.round((np.asarray(a[:2]) + np.asarray(b[:2])) / 2, 2)
        place = zlib.crc32(f"{middle[0]:.2f} {middle[1]:.2f}".encode())
        way = np.asarray(b[:2], float) - np.asarray(a[:2], float)

        def uv(p):
            share = float((np.asarray(p[:2]) - a[:2]) @ way / (way @ way))
            return (place % PANES + share) / PANES, lift(p[2], place // PANES % GLASS_ROWS)

        return paint("wall_glass", uv, shade=shade)

    return look


def under_eave(eave):
    """Darkening under an overhang: eave is the height of its foot at a point."""
    return lambda p: EAVE_SHADE + (1 - EAVE_SHADE) * min(max((eave(p) - p[2]) / EAVE_FADE, 0), 1)


# ================================================================ bridges
@dataclass(frozen=True)
class Run:
    """One straight side of a bridge, from start to end anticlockwise. Every place on it is a number on its ruler: u, v or s."""

    start: tuple
    end: tuple
    ruler: object
    solid: tuple = ()  # stretches of closed panel, each (from, to)
    eave: tuple = ()  # where the roof band overhangs
    plain: tuple = ()  # where the roof has no rim
    tucked: tuple = ()  # where the neighbour's overhang ends against this side
    posts: tuple = ()

    def stops(self):
        a, b = self.ruler(self.start), self.ruler(self.end)
        inner = {x for lo, hi in (*self.solid, *self.eave, *self.plain, *self.tucked) for x in (lo, hi) if min(a, b) + 1e-6 < x < max(a, b) - 1e-6}
        return [a, *sorted(inner, reverse=b < a), b]

    def place(self, x):
        a, b = self.ruler(self.start), self.ruler(self.end)
        return np.array(self.start) + (x - a) / (b - a) * (np.array(self.end) - self.start)


def within(stretches, x):
    return any(lo < x < hi for lo, hi in stretches)


ALL = ((-1e4, 1e4),)
ACROSS, ALONG, HUBWARD = (lambda p: p[0]), (lambda p: p[1]), (lambda p: to_st(p)[0])
EDGE = POST / 2 - 0.005  # a closed stretch ends at the far side of the post on its edge, a little inside it


def bend(u, t):
    """The corner where a wall along v meets one along s."""
    s = (u - ORIGIN[0]) / TURN - t
    return st(s, t)


def south_runs():
    west, east = bend(CONNECTOR_U[0], -SOUTH_T), bend(CONNECTOR_U[1], SOUTH_T)
    end_ne, end_sw = st(SOUTH_END, SOUTH_T), st(SOUTH_END, -SOUTH_T)
    first, step, corner = (STATION_U, CONNECTOR_V), (STATION_U, STATION_V), (CONNECTOR_U[1], STATION_V)
    last = (CONNECTOR_U[0], CONNECTOR_V)
    return [
        Run(first, step, ALONG, solid=ALL, plain=ALL),
        Run(step, corner, ACROSS, solid=ALL, plain=ALL),
        Run(corner, east, ALONG, solid=((0, CONNECTOR_POSTS_E[0] - EDGE),), eave=((STATION_EAVE, 200),), posts=CONNECTOR_POSTS_E),
        Run(east, end_ne, HUBWARD, solid=((0, 42.0 - EDGE),), eave=((0, 200),), posts=SOUTH_POSTS_NE),
        Run(end_ne, end_sw, lambda p: to_st(p)[1], solid=ALL),
        Run(end_sw, west, HUBWARD, solid=((0, 47.2),), eave=((TOWER_EAVE, 200),), posts=SOUTH_POSTS),
        Run(west, last, ALONG, ((0, CONNECTOR_POSTS_W[0] - EDGE),), ((BLOCK_IN, 200),), ((0, BLOCK_IN),), posts=CONNECTOR_POSTS_W),
        Run(last, first, ACROSS, solid=ALL, plain=ALL),
    ]  # fmt: skip


def north_runs():
    west, east = bend(NORTH_U[0], -NECK_T), bend(NORTH_U[1], NECK_T)
    first, last = st(NECK_END, NECK_T), st(NECK_END, -NECK_T)
    step, corner = (NORTH_U[1], HALL_V[0]), (HALL_U, HALL_V[0])
    end_e, end_w = (HALL_U, HALL_V[1]), (NORTH_U[0], HALL_V[1])
    neck = {"ruler": HUBWARD, "solid": ALL, "eave": ((-100, NECK_IN),), "plain": ((NECK_IN, 0),)}
    return [
        Run(first, east, **neck),
        Run(east, step, ALONG, solid=((NORTH_SOLID_E + EDGE, 400),), eave=((0, 400),), posts=NORTH_POSTS_E),
        Run(step, corner, ACROSS, solid=ALL, tucked=((NORTH_U[1] - 1, NORTH_U[1] + OVERHANG),)),
        Run(corner, end_e, ALONG, solid=ALL),
        Run(end_e, end_w, ACROSS, solid=ALL),
        Run(end_w, west, ALONG, solid=((HALL_POSTS[-1] + EDGE, 400),), eave=((0, 400),), posts=NORTH_POSTS_W),
        Run(west, last, **neck),
        Run(last, first, ACROSS, solid=ALL, plain=ALL),
    ]


def bridge_heights(section):
    """Heights of the levels: the ledge under the glass and the strip's sill fall outward, and the soffit rises."""

    def height(level, place, depth):
        if abs(place[1] - HALL_V[0]) < 1e-6 and place[0] > NORTH_U[0] + 5:  # the step beside the hall carries the soffit's slope on
            depth = NORTH_U[1] - place[0]
        slope = (
            0.0,
            LEDGE_FALL * min(max(depth, 0), GLASS_IN) / GLASS_IN,
            0.1 * max(depth - GLASS_IN, 0),
            -SOFFIT_RISE * (depth + OVERHANG) / (OVERHANG + STRIP_IN),
        )
        return (section.foot, section.sill, section.head, section.eave)[level] + slope[level]

    return height


def bridge_cell(section, run, a, b, row):
    """The cell of a bridge between two places of a run: lower band, glass, dark strip or roof band."""
    middle, dim = (a + b) / 2, under_eave(lambda p: section.eave)
    over = within(run.eave, middle)
    shade = dim if over else 1.0
    if row == 3:
        look, edge = panels((section.eave + section.top) / 2), paint("panel", shade=EAVE_SHADE)
        return Cell(-OVERHANG if over else 0.0, look, edge, tucked=within(run.tucked, middle))
    if row == 0 or within(run.solid, middle):
        return Cell(0.0, panels((section.foot + section.sill) / 2, shade), paint("panel", shade=shade))
    if row == 2:
        return Cell(STRIP_IN, lambda p, q: paint("dark_gap", shade=EAVE_SHADE), paint("dark_gap"))
    cuts = tuple(sorted((x - a) / (b - a) for x in run.posts if min(a, b) + 0.1 < x < max(a, b) - 0.1))
    low, high = 2 * LEVEL_BAR, GLASS_ROW - 2 * LEVEL_BAR  # the part of a row clear of the image's level bars
    lift = lambda z, k: (k * GLASS_ROW + low + (z - section.sill) / (section.head - section.sill) * (high - low)) / (GLASS_ROWS * GLASS_ROW)
    return Cell(GLASS_IN, panes(lift, shade), paint("dark_gap"), cuts)


def build_bridge(name, section, runs, middle):
    """One closed shape from end to end: walls, underside and roof. middle is the roof's lowest line."""
    columns, path = [], []
    for run in runs:
        for a, b in pairwise(run.stops()):
            columns.append((run, a, b))
            path.append(run.place(a))
    belt = Belt(name, path, 4, bridge_heights(section), lambda c, r: bridge_cell(section, *columns[c], r)).walls(crowned=True)
    firsts = [next(c for c, column in enumerate(columns) if column[0] is run) for run in runs]
    bends = [firsts[k] for k in range(1, len(runs)) if runs[k].ruler is not runs[k - 1].ruler and HUBWARD in (runs[k].ruler, runs[k - 1].ruler)]
    bends = [c for c in bends if abs(belt.along[c - 1] @ belt.along[c]) > 0.1]  # the two corners at 45 degrees
    floor = [belt.at(c, 0.0, 0) for c in range(belt.n)]
    for part in ([*range(bends[0] + 1), *range(bends[1], belt.n)], range(bends[0], bends[1] + 1)):
        corner = [floor[c] for c in part]
        a, b = max(pairwise(corner), key=lambda pair: np.linalg.norm(pair[1] - pair[0]))
        way = normalised((b - a)[:2])
        side = np.array([way[1], -way[0]])
        uv = lambda p, a=a, way=way, side=side: (float((p[:2] - a[:2]) @ way) / PANEL[0], float((p[:2] - a[:2]) @ side) / PANEL[1])
        fill(belt.solid, corner, paint("panel", uv, shade=UNDER_SHADE), up=False)
    rims = [not within(run.plain, (a + b) / 2) for run, a, b in columns]
    return Crown(belt, section.top, rims).build(firsts[4], middle)


def build_bridges():
    south_bend, north_bend = (sum(CONNECTOR_U) / 2, bend(sum(CONNECTOR_U) / 2, 0)[1]), (sum(NORTH_U) / 2, bend(sum(NORTH_U) / 2, 0)[1])
    yield build_bridge("southern bridge", SOUTH, south_runs(), [(south_bend[0], CONNECTOR_V + 4), south_bend, st(SOUTH_END + 4, 0)])
    yield build_bridge("northern bridge", NORTH, north_runs(), [st(NECK_END - 2.5, 0), north_bend, (north_bend[0], HALL_V[1] - 4)])
    for section, runs in ((SOUTH, south_runs()), (NORTH, north_runs())):
        for run in runs:
            for x in run.posts:
                yield bridge_post(section, run, x)


def bridge_post(section, run, x):
    beside = any(abs(abs(x - edge) - EDGE) < 1e-6 for stretch in run.solid for edge in stretch)
    way = normalised(np.array(run.end) - run.start)
    return post("bridge post", run.place(x), way, (section.sill + SEAM, section.head - 0.02), EDGE_POST_IN if beside else 0.0)


def post(name, place, way, heights, back=0.0, wide=POST):
    """An upright bar on a wall that runs along way: its face lies back behind the wall's own, and it reaches into the glass."""
    out = np.array([way[1], -way[0]])
    front, rear = np.asarray(place) - back * out, np.asarray(place) - (GLASS_IN + 0.05 if wide == POST else wide) * out
    half, (low, high) = wide / 2 * way, heights
    # The foot falls inward into what the post stands on: a level one would lie hidden close behind the wall.
    return upright(name, [front - half, front + half, rear + half, rear - half], [low, low, low - POST_FOOT, low - POST_FOOT], high, "edge_metal")


# ================================================================ hub
def st_wall(s, t, way_s, way_t):
    """A place and a direction on the hub's axes, for a post."""
    return st(s, t), normalised([TURN * (way_s + way_t), TURN * (way_t - way_s)])


def hub_lift(z, k):
    return (k * GLASS_ROW + z - BASE_TOP) / (GLASS_ROWS * GLASS_ROW)


def hub_cell(roof, glazed, a, b, posts):
    """A field of the hub's upper walls. posts cut the glass between places a and b of its ruler."""
    dim = under_eave(lambda p: roof.under(to_st(p)[0]))
    if not glazed:
        return Cell(0.0, panels(SOLID_TOP - PANEL[1] / 4, dim), paint("panel", shade=dim))
    cuts = tuple(sorted({(x - a) / (b - a) for x in posts if min(a, b) + 0.06 < x < max(a, b) - 0.06}))
    return Cell(HUB_GLASS_IN, panes(hub_lift, dim), paint("panel"), cuts)


def build_base():
    """The ground floor. Its top is a ledge under the glass, which falls outward, and then a pit."""
    solid = Solid("hub base")
    rows = (SKIRT, *GROUND_ROWS, BASE_TOP)
    loops = [[(*p, z) for p in rect_st(HUB_S, (-HUB_T, HUB_T))] for z in rows]
    inner = rect_st((HUB_S[0] + 0.15, HUB_S[1] - 0.15), (0.15 - HUB_T, HUB_T - 0.15))
    loops.append([(*p, BASE_TOP + LEDGE_FALL) for p in inner])
    look = paint("base_grey", shade=lambda p: ground_shade(p[2]))
    for low, high in pairwise(loops):
        for i in range(4):
            j = (i + 1) % 4
            add(solid, [low[i], low[j], high[j], high[i]], look, (low[j][1] - low[i][1], low[i][0] - low[j][0], 0.01))
    middle = st(sum(HUB_S) / 2, 0)
    fan(solid, loops[-1], (*middle, BASE_TOP - PIT), paint("dark_gap"))
    fan(solid, loops[0], (*middle, SKIRT + 1), paint("dark_gap"), up=False)
    return solid


def build_hall(name, roof, path, cell, sill):
    """The upper walls of one half of the hub, up into its roof, on three rows: to sill, to where the eave's shade begins, to the roof."""
    foot = BASE_TOP + SEAM

    def height(level, place, depth):
        s = to_st(place)[0]
        if level == 3:  # the south wall ends under the roof's end, which stands in its plane
            return roof.under(s) + (-SEAM if s > HUB_S[1] - 0.01 else 0.05)
        ledge = sill + LEDGE_FALL * max(depth, 0) / HUB_GLASS_IN if sill else roof.under(s) - 2 * EAVE_FADE
        return (foot, ledge, roof.under(s) - EAVE_FADE)[level]

    belt = Belt(name, [st(*p) for p in path], 3, height, cell).walls(crowned=False)
    middle = np.mean([st(*p) for p in path], axis=0)
    belt.pit(0, 0, (*middle, foot + PIT), up=False)
    return belt.pit(2, 3, (*middle, min(p[2] for p in belt.outline(2, 3)) - PIT), up=True).solid


def build_walls():
    """The glass halls: the low one in the north and the tall one, closed in its south."""
    low_t = [side * t for t in LOW_WALL_POSTS for side in (-1, 1)]
    ends = [(HUB_S[0], -HUB_T), (0.06, -HUB_T), (0.06, HUB_T), (HUB_S[0], HUB_T)]
    spans = [(HUB_S[0], 0.06, LOW_POSTS), (-HUB_T, HUB_T, ()), (0.06, HUB_S[0], LOW_POSTS), (HUB_T, -HUB_T, low_t)]
    yield build_hall("low hall", LOW, ends, lambda c, r: hub_cell(LOW, True, *spans[c]), None)

    solid_from, closed_from = TALL_S[1] + EDGE, SOLID_END + EDGE
    corners = [0.0, solid_from, closed_from, HUB_S[1]]
    path = [*((s, -HUB_T) for s in corners), *((s, HUB_T) for s in corners[::-1])]
    side = [(a, b, TALL_POSTS + REAR_POSTS) for a, b in pairwise(corners)]
    columns = [*side, (-HUB_T, HUB_T, ()), *((b, a, posts) for a, b, posts in side[::-1])]
    north = [side * t for t in NORTH_WALL_POSTS for side in (-1, 1)]

    def cell(c, r):
        if c == 7:
            glass = hub_cell(HIGH, True, HUB_T, -HUB_T, north)
            return Cell(0.0, glass.look, glass.edge, glass.cuts)
        a, b, posts = columns[c]
        middle = (a + b) / 2
        return hub_cell(HIGH, c != 3 and (middle < solid_from or (r > 0 and middle < closed_from)), a, b, posts)

    yield build_hall("tall hall", HIGH, path, cell, SOLID_TOP)


def curved_roof(name, roof, stations, ts, gone=lambda s, t: False):
    """A closed slab under a curve along s, level across t. Fields for which gone holds are left out."""
    solid, tip = Solid(name), roof.first + roof.tip
    cells = {(i, k) for i, s in enumerate(pairwise(stations)) for k, t in enumerate(pairwise(ts)) if not gone(sum(s) / 2, sum(t) / 2)}
    at = lambda i, k, line: (*st(stations[i], ts[k]), line(stations[i]))
    seams = lambda p: tuple(x / ROOF_SEAMS for x in to_st(p)[::-1])
    upper = paint("hub_roof", seams, roof.normal)
    down, flat_under = lambda p: -roof.normal(p), paint("edge_metal", shade=UNDER_SHADE)
    for i, k in sorted(cells):
        plan = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]
        add(solid, [at(*c, roof.top) for c in plan], upper, (0, 0, 1))
        smooth = stations[i] > tip - 1e-6
        under = paint("edge_metal", normal=down, shade=UNDER_SHADE) if smooth else flat_under
        add(solid, [at(*c, roof.under) for c in plan], under, (0, 0, -1))
        for (one, two), beside in zip(zip(plan, plan[1:] + plan[:1]), ((i, k - 1), (i + 1, k), (i, k + 1), (i - 1, k))):
            if beside not in cells:
                a, b = at(*one, roof.under), at(*two, roof.under)
                out = (b[1] - a[1], a[0] - b[0], 0)
                add(solid, [a, b, at(*two, roof.top), at(*one, roof.top)], paint("edge_metal"), out)
    return solid


def build_hub_roofs():
    yield curved_roof("high roof", HIGH, HIGH.stations, (-EAVE_T, EAVE_T))
    inside = HUB_T - HUB_GLASS_IN - 0.05
    gone = lambda s, t: s > LOW_ROOF_END and abs(t) < inside
    yield curved_roof("low roof", LOW, LOW.stations, (-EAVE_T, -inside, inside, EAVE_T), gone)


def hub_post(s, side):
    """A post of the hub's long sides. Behind the lift tower it begins at the tower's roof."""
    roof = LOW if s < 0 else HIGH
    foot = SOLID_TOP if s > TALL_S[1] + 0.1 else BASE_TOP
    if side > 0 and LIFT_S[0] - 0.1 < s < LIFT_S[1]:
        foot = LIFT_TOP - DECK_DROP - DECK_FALL
    beside = s in (TALL_S[1], SOLID_END)
    return post("hub post", *st_wall(s, side * HUB_T, -side, 0), (foot + SEAM, roof.under(s) + 0.03), EDGE_POST_IN if beside else 0.0)


def build_hub_posts():
    for side in (-1, 1):
        for s in (*LOW_POSTS, *TALL_POSTS, *REAR_POSTS):
            yield hub_post(s, side)
        for s, roof in ((HUB_S[0] + 0.10, LOW), (0.0, HIGH)):
            yield post("corner post", *st_wall(s, side * HUB_T, -side, 0), (BASE_TOP + SEAM, roof.under(s) + 0.03), wide=0.20)
        end = TALL_S[1] - 0.048 if side < 0 else LIFT_S[0] + 0.1
        t = sorted((side * (HUB_T - EDGE_POST_IN), side * (HUB_T - 0.115)))
        yield upright("cross-bar", rect_st((LOW_ROOF[-1][0] - SEAM, end), t), *CROSS_BAR, "edge_metal")
    for t in sorted({side * t for t in NORTH_WALL_POSTS for side in (-1, 1)}):
        yield post("north post", *st_wall(-POST, t, 0, -1), (LOW.top(0) - 0.1, HIGH.under(0) + 0.03))
    for t in sorted({side * t for t in LOW_WALL_POSTS for side in (-1, 1)}):
        foot = NORTH.top - DECK_DROP - DECK_FALL - 0.02 if abs(t) < NECK_T else BASE_TOP + SEAM
        yield post("low north post", *st_wall(HUB_S[0], t, 0, -1), (foot, LOW.under(HUB_S[0] + 0.02) + 0.03))


def build_tower(name, s, t, top, plain):
    """A closed tower with a rimmed flat roof. plain is the side that stands in the hub or the bridge and has no rim."""
    rows = (SKIRT, *GROUND_ROWS)
    look = panels(top - PANEL[1] / 4, lambda p: ground_shade(p[2]))
    cell = Cell(0.0, look, paint("panel"))
    belt = Belt(name, rect_st(s, t), len(rows), lambda level, p, d: rows[level], lambda c, r: cell).walls(crowned=True)
    fan(belt.solid, belt.outline(0, 0), (*st(sum(s) / 2, sum(t) / 2), SKIRT + 1), paint("dark_gap"), up=False)
    half = (t[1] - t[0]) / 2
    middle = [st(x, sum(t) / 2) for x in (s[0] + half, s[1] - half)]
    return Crown(belt, top, [side != plain for side in range(4)]).build(1, middle)


def build_hub():
    yield build_base()
    yield from build_walls()
    yield from build_hub_roofs()
    yield from build_hub_posts()
    yield build_tower("stair tower", STAIR_S, STAIR_T, STAIR_TOP, plain=2)
    yield build_tower("lift tower", LIFT_S, LIFT_T, LIFT_TOP, plain=0)


# ================================================================ supports
def build_supports():
    for s, ts, wide in SOUTH_COLUMNS:
        for t in ts:
            yield rod("column", st(s, t), wide / 2, SOUTH_HEAD_Z[0] + 0.05)
    low, high = SOUTH_HEAD_Z
    for s, half, wide in SOUTH_HEADS:
        yield cradle("pier head", rect_st((s - wide / 2, s + wide / 2), (-half, half)), low, [high] * 4, [(0, 1, 2, 3)])
    ts, wide, ends = SOUTH_GIRDERS
    for t in ts:
        yield cradle("girder", rect_st(ends, (t - wide / 2, t + wide / 2)), SOUTH_GIRDER_Z[0], [SOUTH_GIRDER_Z[1]] * 4, [(0, 1, 2, 3)])
    yield from build_connector_supports()
    u, wide = NORTH_COLUMN
    for v in NORTH_PIERS:
        yield rod("column", (u, v), wide / 2, NORTH_HEAD_Z[0] + 0.05)
        across, deep = NORTH_HEAD
        yield cradle("pier head", rect(across, (v - deep / 2, v + deep / 2)), NORTH_HEAD_Z[0], [NORTH_HEAD_Z[1]] * 4, [(0, 1, 2, 3)])
    for place in HALL_COLUMNS:
        yield rod("column", place, HALL_COLUMN / 2, NORTH.foot + 0.05)


def build_connector_supports():
    """Two rows under the terminal connector. The west one stands out past its wall, so its tops are seen there."""
    low, high = SOUTH_HEAD_Z
    (first, last), deep = CONNECTOR_HEAD
    wall = CONNECTOR_U[0] + 0.05
    fall = BARE_FALL / (CONNECTOR_U[0] - first)
    for v in CONNECTOR_PIERS:
        for u in CONNECTOR_ROWS:
            yield rod("column", (u, v), CONNECTOR_COLUMN / 2, low + 0.05)
        a, b = v - deep / 2, v + deep / 2
        tops = [high - BARE_FALL, high, high, high, high, high - BARE_FALL]
        yield cradle("pier head", [(first, a), (wall, a), (last, a), (last, b), (wall, b), (first, b)], low, tops, [[0, 1, 4, 5], (1, 2, 3, 4)])
    wide, ends, (foot, top) = CONNECTOR_GIRDER
    for u in CONNECTOR_ROWS:
        sides = (u - wide / 2, u + wide / 2)
        bare = sides[1] < CONNECTOR_U[0]
        top = BARE_GIRDER_TOP if bare else top
        tops = [top - fall * max(CONNECTOR_U[0] - x, 0) if bare else top for x in (*sides, *sides[::-1])]
        yield cradle("girder", rect(sides, ends), foot, tops, [[0, 1, 2, 3] if bare else (0, 1, 2, 3)])


# ================================================================ images
def draw_glass():
    """Four panes by two rows: dark at the foot and lighter at the head, up to 3 L* apart, with one level bar at the foot of each row."""
    size, rng = 512, np.random.default_rng(647)
    z = (np.arange(size) + 0.5) * GLASS_ROWS * GLASS_ROW / size
    row, up = np.divmod(z, GLASS_ROW)
    face = rgb("#20272C") + (rgb("#2A3338") - rgb("#20272C")) * (up / GLASS_ROW)[:, None]
    tone = 1 + 0.12 * (rng.permutation(PANES * GLASS_ROWS).reshape(GLASS_ROWS, PANES) / (PANES * GLASS_ROWS - 1) - 0.5)
    pixels = face[:, None, :] * np.repeat(tone[row.astype(int)], size // PANES, axis=1)[..., None]
    soft = GLASS_ROWS * GLASS_ROW / size
    bar = np.clip((LEVEL_BAR + soft / 2 - up) / soft, 0, 1)
    return blend(pixels, rgb("#7F858A"), np.repeat(bar[:, None], size, axis=1))


def draw_panels():
    """Panels of 1.525 by 1.525 m with soft joints, up to 1 L* apart. The tile wraps both ways."""
    width, height, rng = 512, 256, np.random.default_rng(1525)
    pixels = blank(width, height, rgb(PANEL_COLOUR))
    for i in range(4):
        for k in range(2):
            pixels[k * 128 : (k + 1) * 128, i * 128 : (i + 1) * 128] *= 1 - 0.012 * rng.random()
    soft = 1.2
    half = 0.03 / 2 * width / PANEL[0] - soft / 2
    upright_joints = np.max([line(width, 128 * i, half, soft) for i in range(4)], axis=0)
    level = np.max([line(height, 128 * k, half, soft) for k in range(2)], axis=0)
    return blend(pixels, rgb(PANEL_COLOUR) * 0.92, np.maximum(upright_joints[None, :], level[:, None]))


def draw_seams():
    """Raised seams every 0.40 m, 4 cm wide and soft, at 0.4 of their full slope."""
    size, count = 256, 4
    seam = np.max([line(size, size * (k + 0.5) / count, 1.5, 3.0) for k in range(count)], axis=0)
    return textures.normal_map(np.ones((size, 1)) * 0.4 * 0.02 * seam[None, :], ROOF_SEAMS, ROOF_SEAMS)


MATERIALS = ("panel", "flat_white", "hub_roof", "edge_metal", "wall_glass", "base_grey", "concrete", "dark_gap")
NO_IMAGE = ("flat_white", "edge_metal", "base_grey", "concrete", "dark_gap")


def make_materials():
    image, make = textures.image, textures.material
    made = {
        "panel": make("panel", roughness=0.55, base=image("panels", draw_panels())),
        "flat_white": make("flat_white", "#EBEBE8", 0.90),
        "hub_roof": make("hub_roof", "#C3C5C6", 0.90, normal=image("roof_seams", draw_seams(), data=True)),
        "edge_metal": make("edge_metal", "#B9BDBF", 0.55),
        "wall_glass": make("wall_glass", roughness=0.15, base=image("glass", draw_glass()), reflection=5.5),
        "base_grey": make("base_grey", "#9A9A98", 0.85),
        "concrete": make("concrete", "#BDB8AE", 0.88),
        "dark_gap": make("dark_gap", "#3A3C3E", 0.90),
    }
    assert tuple(made) == MATERIALS
    return made


def build():
    solids = [*build_bridges(), *build_hub(), *build_supports()]
    totals = {}
    for solid in solids:
        solid.points = [p - (*ORIGIN, 0) for p in solid.points]
        totals[solid.name] = totals.get(solid.name, 0) + len(solid.triangles)
    for name, count in totals.items():
        print("PART", name, count, "triangles")
    return to_object("ksmf_walkway", solids, make_materials())


# ================================================================ measuring
# Level faces that run on a little way into a neighbour on purpose. Each is the hidden end of a face seen in front of that wall.
LEVELS_LEFT = [
    ("edge_metal", 12.1, 13.2),  # the underside of the low roof, 0.05 m under the head of the glass it covers
    ("edge_metal", 17.5, 20.6),  # the same under the high roof
    ("hub_roof", 14.1, 14.25),  # the low roof's end, 0.10 m inside the tall glass
    ("hub_roof", 18.55, 18.65),  # the high roof's end, where the southern bridge stands on it
    ("flat_white", 18.64, 18.66),  # the stair tower's rim, where the southern roof band ends in it
    ("panel", 3.69, 3.71),  # the undersides of the bridges over their pier heads and columns, and where they enter the hub
    ("panel", 11.59, 11.61),
    ("panel", 17.1, 17.21),  # the southern roof band's soffit where it enters the hub
    ("panel", 8.3, 8.41),  # soffit and sill of the northern bridge's strip, behind the closed neck's corner
    ("dark_gap", 7.7, 7.8),
    ("concrete", 2.5, 2.6),  # the undersides of heads and girders over the columns and heads that carry them
    ("concrete", 9.55, 10.0),
]
FAR = 1e3


def in_terminal_frame(path):
    """A finished GLB with its corners in Terminal B's u and v."""
    model = glb.Glb(path)
    model.corners = model.corners + (*ORIGIN, 0)
    return model


def with_terminal(model):
    """This model and Terminal B as one, for rays that may meet either."""
    other, both = glb.Glb(TERMINAL_B), copy(model)
    both.corners = np.concatenate([model.corners, other.corners])
    both.material = np.concatenate([model.material, other.material + len(model.materials)])
    both.materials = [*model.materials, *other.materials]
    return both


def measure_walkway(path, out):
    model, report = in_terminal_frame(path), measure.Report()
    measure.standard(report, model, triangles=25000, megabytes=2, side=512, images=3, materials=8)
    report.near("images", len(model.images), 3, 0)
    report.near("materials", len(model.materials), 8, 0)
    corners = model.corners.reshape(-1, 3)
    for axis, name, low, high in ((0, "u", -137.9, -12.7), (1, "v", 65.6, 372.0), (2, "height", SKIRT, 21.6)):
        report.size(f"bounding box, least {name}, m", corners[:, axis].min(), low)
        report.size(f"bounding box, most {name}, m", corners[:, axis].max(), high)
    probe = measure.Probe(model)
    measure_roofs(report, probe)
    measure_bands(report, probe)
    measure_hub(report, probe)
    measure_posts(report, model)
    measure_supports(report, probe)
    measure_terminal_joint(report, model)
    measure_concourse_joint(report, model, probe)
    measure_planes(report, model)
    measure_night(report, model)
    measure.hidden_levels(report, model, LEVELS_LEFT)
    report.write(out)
    return report


def height_at(probe, place, start=80.0):
    hit = probe.hit((*place, start), (0, 0, -1))
    return FAR if hit is None else float(hit[0][2])


def near(report, name, value, target):
    report.near(name, value, target, max(0.10, 0.01 * abs(target)))


def measure_roofs(report, probe):
    """Tests 4 to 7: the two curves, their smoothness, rims and decks."""
    for t in (0, 11):
        for s, wanted in ((4, 21.60), (9.5, 21.45), (21.2, 20.20), (32.9, 18.85)):
            near(report, f"high roof at s {s}, t {t}, m", height_at(probe, st(s, t)), wanted)
        for s, wanted in ((-13.6, 13.10), (-7.8, 13.70), (-2, 14.10)):
            near(report, f"low roof at s {s}, t {t}, m", height_at(probe, st(s, t), 18), wanted)
    places = np.arange(-3.6, 37.9, 0.5)
    falls = np.diff([height_at(probe, st(s, 11)) for s in places]) / 0.5
    report.at_most("high roof, largest change of slope in 0.5 m, degrees", float(np.abs(np.diff(np.degrees(np.arctan(falls)))).max()), 1.5)
    turns = np.sign([d for d in np.diff(falls) if abs(d) > 1e-4])
    changes = [(a, b) for a, b in pairwise(turns) if a != b]
    report.near("high roof, turns from falling more to falling less", len(changes), 1, 0)
    report.near("high roof, and never back", sum(a > 0 for a, _ in changes), 0, 0)
    for name, place, wanted in (
        ("rim at s 88, t 7.7", st(88, 7.7), 18.95), ("rim at u -25.6, v 90", (-25.6, 90), 18.95),
        ("rim at u -137.7, v 280", (-137.7, 280), 10.15), ("rim at u -125.4, v 356", (-125.4, 356), 10.15),
        ("deck at s 88, t 0", st(88, 0), 18.60), ("deck at u -131.7, v 280", (-131.7, 280), 9.80),
    ):  # fmt: skip
        near(report, f"{name}, m", height_at(probe, place), wanted)


def meets(report, probe, name, start, way, wanted):
    """A level ray and what it meets: wanted is a material and a place, in the terms of place(p)."""
    material, target, place = wanted
    hit = probe.hit(start, (*way, 0), 60)
    found = (hit[1], float(place(hit[0]))) if hit is not None else ("nothing", FAR)
    report.near(f"{name}: meets {found[0]}, wanted {material}", int(found[0] == material), 1, 0)
    report.near(f"{name}: place, m", found[1], target, 0.10)


ACROSS_HUB, OUT_T = (TURN, TURN), lambda p: to_st(p)[1]


def measure_bands(report, probe):
    """Tests 8, 9 and 12: the bands of both bridges at their heights, and the closed stretches."""
    bands = (18.0, "panel", -7.9), (16.9, "dark_gap", -6.9), (15.0, "wall_glass", -7.1), (12.5, "panel", -7.2), (10.6, "concrete", -4.85)
    for z, material, t in bands:
        meets(report, probe, f"southern bridge at s 89, {z} m", (*st(89, -40), z), ACROSS_HUB, (material, t, OUT_T))
    for z, material, u in ((9.5, "panel", -137.9), (8.1, "dark_gap", -136.9), (6.0, "wall_glass", -137.1), (4.3, "panel", -137.2)):
        meets(report, probe, f"northern bridge at v 281, {z} m", (-160, 281, z), (1, 0), (material, u, ACROSS))
    report.near("northern bridge at v 281, 3.0 m: met", int(probe.hit((-160, 281, 3.0), (1, 0, 0), 60) is not None), 0, 0)
    for name, start, way, wanted in (
        ("closed stretch at u -13.4, v 104", (0, 104, 15.05), (-1, 0), ("panel", -13.4, ACROSS)),
        ("closed stretch at u -126.2, v 334", (-100, 334, 6.35), (-1, 0), ("panel", -126.2, ACROSS)),
        ("closed stretch at u -137.2, v 371", (-160, 371, 6.35), (1, 0), ("panel", -137.2, ACROSS)),
        ("closed neck, t -7.5", (*st(-19, -30), 6.35), ACROSS_HUB, ("panel", -7.5, OUT_T)),
        ("closed neck, t 7.5", (*st(-19, 30), 6.35), (-TURN, -TURN), ("panel", 7.5, OUT_T)),
    ):
        meets(report, probe, name, start, way, wanted)


def measure_hub(report, probe):
    """Tests 10 and 11: both sides of the hub and its towers."""
    for s, z, material, t in (
        (13, 2, "base_grey", -10), (13, 8, "wall_glass", -9.9), (13, 17, "wall_glass", -9.9), (13, 20.7, "edge_metal", -11.5),
        (31, 8, "panel", -10), (31, 15, "wall_glass", -9.9), (42, 10, "panel", -11.4),
    ):  # fmt: skip
        meets(report, probe, f"hub from the south-west at s {s}, {z} m", (*st(s, -40), z), ACROSS_HUB, (material, t, OUT_T))
    for z, material, t in ((8, "panel", 14.3), (17, "wall_glass", 9.9)):
        meets(report, probe, f"hub from the north-east at s 15, {z} m", (*st(15, 40), z), (-TURN, -TURN), (material, t, OUT_T))
    near(report, "lift tower's top at s 9.0, t 12, m", height_at(probe, st(9.0, 12)), 15.9)
    near(report, "stair tower's top at s 46.7, t -9.5, m", height_at(probe, st(46.7, -9.5)), 18.65)


def measure_posts(report, model):
    """Test 12: how many window posts each side of the bridges has, and how far the worst stands from its place."""
    name, low, high = model.material_named("edge_metal"), [], []
    for shape in measure.shells(model):
        p = model.corners[shape["triangles"]].reshape(-1, 3)
        if model.material[shape["triangles"][0]] == name:
            foot = p[:, 2].min()
            for section, found in ((SOUTH, low), (NORTH, high)):
                if abs(foot + POST_FOOT - section.sill) < 0.05 and abs(p[:, 2].max() - section.head) < 0.05:
                    found.append((p.min(0) + p.max(0)) / 2)
    for runs, found in ((south_runs(), low), (north_runs(), high)):
        for run in (r for r in runs if r.posts):
            way = normalised(np.array(run.end) - run.start)
            off, on = np.array([way[1], -way[0]]), math.dist(run.start, run.end)
            here = [p for p in found if abs((p[:2] - run.start) @ off) < 0.2 and 0 < (p[:2] - run.start) @ way < on]
            title = f"posts from {np.round(run.start, 1).tolist()} to {np.round(run.end, 1).tolist()}"
            report.near(title, len(here), len(run.posts), 0)
            places = sorted(run.ruler(p) for p in here)
            worst = max(map(lambda a, b: abs(a - b), places, sorted(run.posts))) if len(here) == len(run.posts) else FAR
            report.near(f"{title}: farthest from its place, m", float(worst), 0, 0.05)
    counts = [len(r.posts) for r in (*south_runs(), *north_runs()) if r.posts]
    report.near(f"posts a side {counts}, wanted [8, 44, 42, 20, 44, 69]", int(counts == [8, 44, 42, 20, 44, 69]), 1, 0)


def measure_supports(report, probe):
    """Test 16: every column at its place, and the clear height over the service road."""
    columns = [(st(s, t), wide) for s, ts, wide in SOUTH_COLUMNS for t in ts]
    columns += [((u, v), CONNECTOR_COLUMN) for u in CONNECTOR_ROWS for v in CONNECTOR_PIERS]
    columns += [((NORTH_COLUMN[0], v), NORTH_COLUMN[1]) for v in NORTH_PIERS] + [(p, HALL_COLUMN) for p in HALL_COLUMNS]
    report.near("columns", len(columns), 18, 0)
    worst = 0.0
    for place, wide in columns:
        middle = np.array([*place, 1.0])
        for way in np.array([(1.0, 0, 0), (0, 1.0, 0)]):
            hits = [probe.hit(middle + sign * way * (wide / 2 + 0.6), -sign * way, 0.7) for sign in (1, -1)]
            if None in hits or any(hit[1] != "concrete" for hit in hits):
                worst = FAR
                continue
            worst = max(worst, float(np.linalg.norm((hits[0][0] + hits[1][0]) / 2 - middle)))
            worst = max(worst, abs(float(np.linalg.norm(hits[0][0] - hits[1][0])) - wide))
    report.near("columns: farthest from their place or width, m", worst, 0, 0.05)
    hit = probe.hit((-131.7, 281, 0), (0, 0, 1))
    report.at_least("clear height at u -131.7, v 281, m", FAR if hit is None else float(hit[0][2]), 3.65)


def measure_terminal_joint(report, model):
    """Test 13: no slot beside Terminal B, and no faces of the two in one plane."""
    both = with_terminal(model)
    probe = measure.Probe(both)
    for name, us, vs in (("the station", (-13.7, -12.95), (66.3, 101.0)), ("the block", (-25.0, -13.2), (65.9, 66.2))):
        grid = [(u, v) for u in np.arange(us[0], us[1] + 1e-6, 0.05) for v in np.arange(vs[0], vs[1] + 1e-6, 0.05)]
        met = [height_at(probe, p, 21) for p in grid]
        report.near(f"joint with {name}: rays from 21 m that fall through", met.count(FAR), 0, 0)
        report.at_least(f"joint with {name}: lowest place met from 21 m", min(met), 18.5)
    mine = len(model.corners)
    parts = []
    for part in measure.shells(both):
        p = both.corners[part["triangles"]].reshape(-1, 3)
        if (p.max(0)[:2] > (-30, 60)).all() and (p.min(0)[:2] < (-10, 130)).all():
            parts.append(part)
    owner = [part["triangles"][0] < mine for part in parts]
    close = [(t, j) for t, j in measure.flicker(both, parts) if (t < mine) != owner[j]]
    report.near("faces of this model and Terminal B within 0.02 m in one plane", len(close), 0, 0)


OSM_WALLS = (  # Concourse B as OpenStreetMap draws it: the hall's west and south walls, and the low part's south wall
    ((-127.5, 339.3), (-127.8, 371.1)), ((-127.5, 339.3), (-60.0, 339.4)), ((-138.1, 370.9), (-127.8, 371.1)),
)  # fmt: skip


def measure_concourse_joint(report, model, probe):
    """Tests 14 and 15: no wall beside one of OpenStreetMap's, and a closed connector toward the hall."""
    p = model.corners
    unit = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    unit /= np.maximum(np.linalg.norm(unit, axis=1, keepdims=True), 1e-12)
    for a, b in OSM_WALLS:
        a, way = np.array(a), np.array(b) - a
        length = np.linalg.norm(way)
        way = way / length
        out = np.array([way[1], -way[0]])
        off, on = (p[:, :, :2] - a) @ out, (p[:, :, :2] - a) @ way
        beside = np.abs(unit[:, :2] @ out) > math.cos(math.radians(5))
        shared = (on.max(1) > 0) & (on.min(1) < length) & (p[:, :, 2].max(1) > SKIRT) & (p[:, :, 2].min(1) < 25)
        within_reach = (off.max(1) > -0.30) & (off.min(1) < 0.30)
        report.near(f"faces along OSM's wall from {a.tolist()} within 0.30 m", int((beside & shared & within_reach).sum()), 0, 0)
    met = [probe.hit((-120, v, z), (-1, 0, 0), 60) for v in (345, 356, 368) for z in (4, 6, 9.5)]
    closed = sum(hit is not None and hit[1] == "panel" and abs(hit[0][0] - HALL_U) < 0.1 for hit in met)
    report.near("connector closed toward the hall, of 9 rays", closed, 9, 0)


def measure_planes(report, model):
    """Test 17: wide faces keep 0.05 m."""
    size = np.ptp(model.corners, axis=1).max(1)
    close = [(t, j) for t, j in measure.flicker(model, measure.shells(model), 0.0495) if size[t] > 20]
    report.near("face pairs closer than 0.05 m in one plane, on faces over 20 m", len(close), 0, 0)
    if close:
        report.note("where wide faces lie too close, first ten", [np.round(model.corners[t].mean(0), 2).tolist() for t, _ in close[:10]])


def measure_night(report, model):
    """Test 18, and the glass's reflection."""
    glows = sum("emissiveTexture" in made or any(made.get("emissiveFactor", (0, 0, 0))) for made in model.materials)
    report.near("materials that glow", glows, 0, 0)
    shine = model.materials[model.material_named("wall_glass")].get("extensions", {}).get("KHR_materials_specular", {})
    report.near("wall_glass: reflection", shine.get("specularFactor", 1) * min(shine.get("specularColorFactor", [1, 1, 1])), 5.5, 0.01)


def install(path):
    """Test 19: the entry goes in, and everything else in the airport's folder stays as it was."""
    folder = REPO / "scenery" / "KSMF"
    digest = lambda: hashlib.sha256(TERMINAL_B.read_bytes()).hexdigest()
    read = lambda: json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    others = lambda whole: [m for m in whole["models"] if m["id"] != ENTRY["id"]]
    before, was = read(), digest()
    manifest.install(folder, "KSMF", path, ENTRY, version=VERSION)
    after = read()
    kept = others(before) == others(after) and before["cameraPosition"] == after["cameraPosition"] and was == digest()
    if not kept or before["version"] != after["version"]:
        raise SystemExit("the install changed more than this model's entry")
    print("INSTALLED", [m["id"] for m in after["models"]], after["version"])


# ================================================================ stills
def sun(bearing, high):
    return views.turn_of(bearing, AXIS), high


NOON, WEST, SOUTHWEST = sun(180, 38), sun(265, 28), sun(225, 38)
LENS, WIDE = {"exposure": -0.7}, {"size": (1600, 900), "exposure": -0.7}
CAB = {"eye": (42.35, -125.93, 39.1), "target": (-114, 215, 18), "size": (1920, 1080), "exposure": -0.7, "light": SOUTHWEST}
FRONT = views.photo((-153.54, 127.69, 6.52), 41.80, 1.69, -0.76, 1324, (1920, 1080))
ABOVE = views.photo((-89.75, -252.55, 31.15), 107.80, -16.50, -1.92, 3818, (3840, 2160), crop=(2500, 0, 3500, 150))
PIERS = views.photo((-33.71, 66.18, 11.79), 89.98, -2.27, 2.84, 807, (1200, 850))
HUB = (-107, 208)


def from_afar(bearing, distance, height, **more):
    eye = views.at(bearing, distance, height, AXIS) + (*HUB, 0)
    return {"eye": tuple(eye), "target": (*HUB, 11), "size": (1920, 700), "light": WEST, **LENS, **more}


VIEWS = {
    "ww_1_front": {**FRONT, "light": SOUTHWEST, **LENS},
    "ww_1_outline": {**FRONT, "silhouette": True},
    "ww_1_night": {**FRONT, "night": True},
    "ww_2_above": {**ABOVE, "light": sun(150, 35), **LENS},
    "ww_3_piers": {**PIERS, "overcast": True},
    "ww_4_cab": CAB,
    "ww_4_zoom": {**CAB, "view": 15},
    "ww_4_north": {**CAB, "view": 15, "target": (-131, 330, 8)},
    "ww_4_night": {**CAB, "night": True, "exposure": 0},
    "ww_4_zoom_night": {**CAB, "view": 15, "night": True, "exposure": 0},
    "ww_5_plan": {"eye": (-75, 219, 400), "yaw": 90, "pitch": -90, "flat": 340, "size": (1700, 1700), "light": NOON, **LENS},
    "ww_6_hub": {"eye": (-165, 215, 2), "target": (-120, 222, 12), "light": WEST, **WIDE},
    "ww_6_hub_east": {"eye": (-70, 250, 20), "target": (-108, 215, 10), "light": sun(90, 35), **WIDE},
    "ww_7_joint": {"eye": (-70, 130, 32), "target": (-20, 82, 15), "light": WEST, **WIDE},
    "ww_7_joint_low": {"eye": (-45, 85, 3), "target": (-20, 80, 11), "light": WEST, **WIDE},
    "ww_8_west_6": {"eye": (-185, 335, 22), "target": (-130, 356, 6), "light": WEST, "osm": 6, **WIDE},
    "ww_8_west_13": {"eye": (-185, 335, 22), "target": (-130, 356, 6), "light": WEST, "osm": 13, **WIDE},
    "ww_8_above_6": {"eye": (-120, 300, 30), "target": (-130, 356, 9), "light": SOUTHWEST, "osm": 6, **WIDE},
    "ww_8_above_13": {"eye": (-120, 300, 30), "target": (-130, 356, 9), "light": SOUTHWEST, "osm": 13, **WIDE},
    "ww_9_300_low": from_afar(260, 300, 5),
    "ww_9_300_high": from_afar(260, 300, 40),
    "ww_9_1000_low": from_afar(260, 1000, 5, view=20),
    "ww_9_1000_high": from_afar(260, 1000, 40, view=20),
    "ww_9_3000_260": from_afar(260, 3000, 10, view=7, silhouette=True, size=(1600, 400)),
    "ww_9_3000_330": from_afar(330, 3000, 10, view=7, silhouette=True, size=(1600, 400)),
    "ww_10_card": {"eye": (-300, 330, 120), "target": (-3, 62, 5), "size": (1280, 720), "light": sun(245, 35), **LENS},
    "ww_11_step": {"eye": (-72, 160, 27), "target": (-93, 195, 17), "view": 45, "light": SOUTHWEST, **WIDE},
    "ww_11_low_roof": {"eye": (-150, 236, 17), "target": (-122, 224, 12), "view": 50, "light": WEST, **WIDE},
    "ww_11_bend": {"eye": (-150, 232, 6), "target": (-134, 232, 6), "view": 60, "light": WEST, **WIDE},
    "ww_11_glass": {"eye": st(66, -22) + (13,), "target": st(70, -7) + (14.5,), "view": 50, "light": SOUTHWEST, **WIDE},
    "ww_11_heads": {"eye": (-45, 62, 5), "target": (-24, 78, 10), "view": 50, "light": SOUTHWEST, **WIDE},
    "ww_11_under": {"eye": (-150, 262, 1.7), "target": (-131, 285, 5), "view": 70, "light": WEST, **WIDE},
    "ww_11_stair": {"eye": st(62, -28) + (21,), "target": st(43, -9) + (17,), "view": 45, "light": SOUTHWEST, **WIDE},
}  # fmt: skip


def moved(view):
    """A view given in Terminal B's u and v, in this model's own metres."""
    back = np.array([*ORIGIN, 0.0])
    return view | {key: tuple(np.asarray(view[key], float) - back) for key in ("eye", "target") if key in view}


def concourse(height):
    outline = [(-127.5, 339.3), (-60, 339.4), (-60, 420), (-138.1, 420), (-138.1, 370.9), (-127.8, 371.1)]
    return views.block("concourse b", [(u - ORIGIN[0], v - ORIGIN[1]) for u, v in outline], height)


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    here = set(bpy.data.objects)
    views.load(TERMINAL_B)
    for item in set(bpy.data.objects) - here:
        if item.parent is None:
            item.location.x -= ORIGIN[0]
            item.location.y -= ORIGIN[1]
    views.ground()
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            block = concourse(view["osm"]) if "osm" in view else None
            views.still(out / f"{name}.png", moved(view), SOUTHWEST)
            if block:
                bpy.data.objects.remove(block)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
        glb.slim(path, NO_IMAGE)
    report = measure_walkway(path, out / "walkway_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        install(path)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
