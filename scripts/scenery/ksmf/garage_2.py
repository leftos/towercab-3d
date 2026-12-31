"""KSMF Parking Garage 2: a six-level frame half wrapped in perforated panels, two spiral ramps, three glass lift towers and the old footbridge.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksmf/garage_2.py --out .tmp/scenery/ksmf-g2

    --out DIR      where the GLB, garage-2_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --samples N    render quality: few while shaping, 96 for stills that are judged
    --draft        end well though a measure fails, so that a builder sends the files back

Every part is a closed shape that butts against or sinks into its neighbours. The GLB is then
read back from disk and measured against the targets below.

Axes: metres, Z up, height 0 on the garage's ground (7.80 m elevation). +X is the brief's u, bearing 90.7
(toward Terminal B), and +Y its v, bearing 0.7. The origin is the middle of the published outline.
Most parts are drawn along a wall: a line is a function of the depth behind the wall's face and the height.

Every size is from docs/modelling/briefs/ksmf-garage-2.md, which gives its source.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, ground_shade, inset, inside, normalised, to_object
from common.textures import blend, line, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 90.7  # bearing of +X
VERSION = "1.1.0"  # the airport's: Terminal B, this garage and the walkway are published in it together
ENTRY = {
    "id": "garage-2",
    "modelFile": "garage-2.glb",
    "scale": 1,
    "position": {"lat": 38.6909103, "lon": -121.5934269, "height": -0.38, "rotation": AXIS},
    # The garage itself, and two small buildings of the car park it stands on, which older map data still holds.
    "replaces": ["way/1586661031", "way/399084372", "way/1342362525"],
}
TO_TERMINAL = np.array([168.0, 95.6, 0.45])  # Terminal B's origin in this frame
CAB_EYE = (210.35, -30.33, 39.55)

# ---------------------------------------------------------------- sizes
SKIRT = -5.0
FEET = ("frame", "south", "east", "north", "ramp", "tower", "post", "old", "low", "bay")
SINK = {name: SKIRT + 0.05 * k for k, name in enumerate(FEET)}  # no two feet in one plane
SEAM = 0.002  # blocks that stand against each other stay this far apart, so each is measured as its own shape
GROUND = (0.0, 0.15, 0.30)

WEST, EAST, NORTH, SOUTH = -69.0, 69.1, 132.0, -78.7  # the main block's faces
CUT = ((6.0, 132.0), (WEST, 55.0))  # the straight cut of the north-west corner
SB_WEST, SB_EAST, SB_SOUTH = -35.8, 40.7, -132.6  # the south block
DECKS = (3.45, 6.9, 10.3, 13.75, 17.2)
TOP, DECK, DECK_UNDER = 18.45, 17.2, 16.90  # what carries the deck ends 0.15 m or more under its top, or it shows from high above
BEAM = (-0.25, 1.25)  # each beam against its deck
FRAME_DEEP = 0.60  # the frame's thickness: a level edge behind it then lies too far back to draw through
PARAPET = 0.35  # a parapet's thickness at its top; its inner face leans out to FRAME_DEEP at the deck
COLUMN = 0.90
GRID = [round(-35.2 + 5.8 * k, 3) for k in range(-5, 18)]  # column lines along u, k from -5 to 17
ROWS = (-131.3, -114.9, -97.5, -90.7, -73.2, -56.8, -39.4, -32.6, -15.1, 1.3, 18.7, 25.5, 43.0, 59.4, 76.8, 83.6, 101.1, 117.5)
BAY, ROW_STEP = 5.8, 58.1
BAY_DEEP = 8.0  # how far the open bays reach in
PANEL_BACK = 0.15
SOUTH_FOOT, EAST_FOOT = 3.4, 2.4  # lower edges of the panels
JOINT_Z, PANEL_TILE = 7.05, (5.8, 3.43)  # a level joint, and the size of the panel image
OLD_NORTH, OLD_SOUTH = ((59.5, 68.6), (113.9, 133.6), 22.25, 22.9), ((59.4, 67.6), (105.6, 113.95), 20.9, 21.65)

RAMPS = (((57.0, -101.5), 1), ((-53.3, -101.5), -1))  # centre, and which way it turns: the west one is the mirror image
RING, EYE = 14.6, 5.8  # outer face of the outer beam, inner face of the inner one
ARRIVAL, TURN, TURNS = 15.55 + 3.43 / 2, 3.43, 5  # height where a ramp reaches the top deck, fall in one turn
PIECE = 7.5  # degrees
MOUTH = 30  # degrees on either side of north without an outer beam
LINK = RING * math.sin(math.radians(MOUTH))  # half the width of the road between ramp and block

LIFTS = (-38.3, 19.8, 77.9)  # south sides of the lift towers
LIFT_LONG = 13.0
LIFT_ROOF = [(64.0, 22.75), (69.0, 21.95), (74.0, 21.0), (78.4, 20.15)]
LIFT_WALL = 69.0  # the glass starts just inside the panels, so that no slit is left at 69.3
SLOTS = [(-97.5, 29.0), (-39.4, 46.0), (18.7, 46.0), (76.8, 46.0)]  # south edge, east end
SLOT_WIDE, SLOT_WEST, SLOT_MIDDLE, SLOT_DEEP = 6.8, -18.0, 18.0, (17.1, 13.8)
STUB, STUB_TOP = 0.90, 18.3
YELLOW = (-5, -1, 3, 7, 11, 15)
POLES = [(k, row) for row in (-114.9, -73.2, -15.1, 43.0, 101.1) for k in (-2, 2, 6, 10, 14)]
POLE_TOP, RAMP_POLE_TOP = 25.9, 24.1

BRIDGE_V, BRIDGE_END = (126.95, 133.30), 121.4
BRIDGE_ROOF = ((73.0, 17.93), (115.0, 18.18))
BRIDGE_FOOT, BRIDGE_GLASS, BRIDGE_RIM = 12.75, (13.75, 14.75, 16.6, 17.25), 0.15
RIM_ENDS = (117.0, 119.2)  # the raised edges sink to the roof here, to stay 0.10 m under the collar's top
COLLAR = ((119.3, BRIDGE_END), (126.55, 133.75), (12.65, 18.35))
BRIDGE_POST = 3.08

# ---------------------------------------------------------------- colours and images
WHITE = "#D9DAD8"
DECK_GREY, TAN = "#A3A29F", "#C3AF92"  # lighter than the photo's paint: the app's tone curve takes most from dark colours
GLASS_TILE = (5.8, 6.88)  # four panes each way
SWATCH = {"deck": (0.25, 8.2 / ROW_STEP), "lift_glass": (0.125, 0.125), "panel": (0.08, 0.9)}
NEUTRAL, COOL = np.array([1.0, 0.84, 0.64]), np.array([0.82, 0.88, 1.0])
tone_rng = np.random.default_rng(649)


# ================================================================ shapes
def leaning(normal, out):
    """A normal that lies in the plane of its face, moved 1.7 degrees to the face's own side. Others stay as they are.
    A smaller lean is lost where Blender averages the normal with that of the sloping road beside it."""
    out = normalised(out)
    return normalised(np.asarray(normal) + 0.03 * out) if abs(np.dot(normal, out)) < 1e-3 else normal


def settled(solid):
    """Turns a shape outside out if it was built inside out, and points every normal to its face's own side."""
    corner = np.array([[solid.points[i] for i in t[0]] for t in solid.triangles])
    inside_out = np.einsum("ij,ij->i", corner[:, 0], np.cross(corner[:, 1], corner[:, 2])).sum() < 0
    turned = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if inside_out:
            ids, uvs, normals, shades = ids[::-1], uvs[::-1], normals[::-1], shades[::-1]
        a, b, c = (solid.points[i] for i in ids)
        out = np.cross(b - a, c - a)
        normals = [leaning(n, out) for n in normals]
        normals = [n if np.dot(n, out) > 0 else -np.asarray(n) for n in normals]
        turned.append((ids, material, uvs, normals, shades))
    solid.triangles = turned
    return solid


def paint(material, uv=None, normal=None, shade=1.0):
    """What a face looks like. uv, normal and shade are functions of a point, or fixed."""
    spot = SWATCH.get(material, (0.5, 0.5))
    return material, uv or (lambda p: spot), normal, shade if callable(shade) else (lambda p: shade)


def add(solid, corners, look, facing=None):
    material, uv, normal, shade = look
    corners = [np.asarray(p, float) for p in corners]
    normals = [normal(p) for p in corners] if normal else None
    solid.face(corners, material, [uv(p) for p in corners], normals, [shade(p) for p in corners], facing)


def fan(solid, loop, centre, look, facing):
    """Closes a loop with triangles from a point inside it: points in the middle of its sides then leave no slivers."""
    for a, b in zip(loop, [*loop[1:], loop[0]]):
        add(solid, [centre, a, b], look, facing)


def rings(name, loops, look, sink=(0.0, 0.0)):
    """A closed shape through loops of the same number of points, from the lowest inside to the last. look(k, side) paints the faces
    between loop k and the next; look(-1, None) the foot and look(len(loops) - 1, None) the lid. sink draws the middle of the foot up
    and of the lid down: a level lid hidden inside something else would show through its wall."""
    solid = Solid(name)
    n = len(loops[0])
    for k, (a, b) in enumerate(pairwise(loops)):
        for i in range(n):
            j = (i + 1) % n
            add(solid, [a[i], a[j], b[j], b[i]], look(k, i))
    for k, loop, drop in ((-1, loops[0][::-1], sink[0]), (len(loops) - 1, loops[-1], -sink[1])):
        fan(solid, loop, np.mean(loop, axis=0) + [0, 0, drop], look(k, None), None)
    return settled(solid)


def rect(u, v, z):
    return [(u[0], v[0], z), (u[1], v[0], z), (u[1], v[1], z), (u[0], v[1], z)]


def block(name, u, v, z, look, sink=(0.0, 0.0)):
    """An upright box. look is one look for all its faces, or (sides, top, foot). A box that starts below ground is darkened at its foot."""
    sides, top, foot = look if isinstance(look[0], tuple) else (look, look, look)
    rows = [z[0], *(g for g in (*GROUND, 1.40) if z[0] < 0 and g < z[1] - 0.01), z[1]]
    if z[0] < 0:
        sides = (*sides[:3], lambda p, s=sides[3]: s(p) * ground_shade(p[2]))
    last = len(rows) - 1
    return rings(name, [rect(u, v, h) for h in rows], lambda k, side: sides if side is not None else top if k == last else foot, sink)


def line_at(p, way):
    """One upright section line of a wall: a function of the depth behind its face and the height."""
    return lambda d, z: np.array([p[0] + d * way[0], p[1] + d * way[1], z])


def run(path, cuts=None, ends=(None, None)):
    """Section lines along a wall whose outside lies on the right of its way: one at each corner, mitred, and one at each cut, given
    for each side as distances from its start. ends replaces the square cut at the first and last point."""
    path = [np.asarray(p, float) for p in path]
    along = [normalised(b - a) for a, b in pairwise(path)]
    inward = [np.array([-t[1], t[0]]) for t in along]
    lines = []
    for i, p in enumerate(path):
        around = [n for n in (inward[i - 1] if i else None, inward[i] if i < len(inward) else None) if n is not None]
        way = around[0] if len(around) == 1 else (around[0] + around[1]) / (1 + around[0] @ around[1])
        given = ends[0] if i == 0 else ends[1] if i == len(path) - 1 else None
        lines.append(line_at(p, way if given is None else given))
        if cuts and i < len(along):
            lines += [line_at(p + s * along[i], inward[i]) for s in cuts[i]]
    return lines


def sweep(name, lines, section, look):
    """A closed shape: a section of (depth, height) points drawn along section lines. look(edge, cell) paints the face of a section
    edge between two lines; look(None, 0) and look(None, -1) the two ends."""
    solid = Solid(name)
    loops = [[at(d, z) for d, z in section] for at in lines]
    n = len(section)
    for cell, (a, b) in enumerate(pairwise(loops)):
        for i in range(n):
            j = (i + 1) % n
            add(solid, [a[i], b[i], b[j], a[j]], look(i, cell))
    fan(solid, loops[0], np.mean(loops[0], axis=0), look(None, 0), None)
    fan(solid, loops[-1][::-1], np.mean(loops[-1], axis=0), look(None, -1), None)
    return settled(solid)


def grounded(material, uv=None, shade=1.0):
    return paint(material, uv, shade=lambda p: shade * ground_shade(p[2]))


class Plan:
    """A closed shape made of level or sloping fields seen from above, with upright steps between them.

    tops and bottoms each fill the same outline. A field is (corners anticlockwise, height(u, v), look, holes).
    """

    def __init__(self, name, tops, bottoms, step):
        self.solid, self.step = Solid(name), step
        nodes = {self._key(p) for field in (*tops, *bottoms) for p in field[0]}
        self.nodes = [np.array(p) for p in nodes]
        sets = [[(self._noded(corners), height, look, holes) for corners, height, look, holes in fields] for fields in (tops, bottoms)]
        self.heights = {}
        for fields in sets:
            for corners, height, _, _ in fields:
                for p in corners:
                    self.heights.setdefault(self._key(p), set()).add(round(height(*p), 6))
        edges = [self._fill(fields, up) for fields, up in zip(sets, (True, False))]
        for found, up in zip(edges, (1, -1)):
            for (a, b), height in found.items():
                other = found.get((b, a))
                if other and a < b:
                    self._wall(a, b, height, other, up)
                elif not other and up > 0:
                    out = np.array([b[1] - a[1], a[0] - b[0], 0.0])
                    self._upright(a, b, edges[1][a, b], height, out)

    @staticmethod
    def _key(p):
        return round(float(p[0]), 5), round(float(p[1]), 5)

    def _noded(self, corners):
        """The outline with every corner of another field that lies on one of its sides."""
        found = []
        for a, b in zip(corners, [*corners[1:], corners[0]]):
            a, b = np.array(self._key(a)), np.array(self._key(b))
            way = (b - a) / np.linalg.norm(b - a)
            on = [(np.dot(p - a, way), self._key(p)) for p in self.nodes if abs(np.cross(np.append(way, 0), np.append(p - a, 0))[2]) < 2e-5]
            found += [p for t, p in sorted(on) if -1e-6 < t < np.linalg.norm(b - a) - 1e-6]
        return found

    def _fill(self, fields, up):
        edges = {}
        for corners, height, (material, uv, _, shade), holes in fields:
            self.solid.flat(corners, height, material, holes=holes, up=up, uv=uv, shade=shade)
            for a, b in zip(corners, [*corners[1:], corners[0]]):
                edges[a, b] = height
            for hole in holes:  # the field lies outside a hole, on the right of its corners' way
                hole = [self._key(p) for p in hole]
                edges |= {(b, a): height for a, b in zip(hole, [*hole[1:], hole[0]])}
        return edges

    def _wall(self, a, b, left, right, up):
        """The step between two fields. The left one lies on the left of the way from a to b."""
        rise = sum(left(*p) - right(*p) for p in (a, b)) * up
        if max(abs(left(*p) - right(*p)) for p in (a, b)) > 1e-5:
            out = np.array([b[1] - a[1], a[0] - b[0], 0.0]) * (1 if rise > 0 else -1)
            self._upright(a, b, left, right, out)

    def _upright(self, a, b, one, two, out):
        sides = []
        for p in (a, b):
            low, high = sorted((one(*p), two(*p)))
            sides.append([(*p, z) for z in sorted({z for z in self.heights[p] if low - 1e-5 <= z <= high + 1e-5})])
        middle = np.mean([*sides[0], *sides[1]], axis=0)
        material, uv, normal, shade = self.step(middle, out)
        self.solid.strip(*sides, material, out, uv, leaning(normal(middle), out) if normal else None, shade)


# ================================================================ the open frame
FRAME_ROWS = sorted([SKIRT, *GROUND, BEAM[1], *(d + b for d in DECKS for b in BEAM), DECK])
OPEN_ROWS = {r for r, (a, b) in enumerate(pairwise(FRAME_ROWS)) if a > 1 and b - a > 1.6}


def frame_depth(z):
    """The frame's back: 0.60 m, and from the top deck up it leans to the parapet's thickness."""
    return FRAME_DEEP - (FRAME_DEEP - PARAPET) * max(z - DECK, 0) / (TOP - DECK)


def bay_centres(long, step=BAY):
    """Column lines from a wall's start, the last bay taking the rest."""
    return [step * k for k in range(1, 40) if long - step * k > step * 0.6]


def frame(name, path, centres, edge=COLUMN):
    """The white frame along a path: beams at every deck, columns at the given distances and at every corner and end. One closed
    shape, so that beams and columns lie in one plane without lying on each other."""
    longs = [math.dist(a, b) for a, b in pairwise(path)]
    cuts = [[edge, *(c + h for c in at for h in (-COLUMN / 2, COLUMN / 2)), long - edge] for at, long in zip(centres, longs)]
    lines = run(path, cuts)
    bays, start = set(), 0
    for cut in cuts:
        bays |= {start + k for k in range(1, len(cut), 2)}
        start += len(cut) + 1
    solid = Solid(name)
    is_open = lambda i, r: i in bays and r in OPEN_ROWS
    white, top = grounded("frame_white"), paint("white_top")
    last = len(FRAME_ROWS) - 2
    for i, (one, two) in enumerate(pairwise(lines)):
        out = one(0, 0) - one(1, 0)
        way = two(0, 0) - one(0, 0)
        for r, (z0, z1) in enumerate(pairwise(FRAME_ROWS)):
            d0, d1 = frame_depth(z0), frame_depth(z1)
            if is_open(i, r):
                add(solid, [one(0, z0), two(0, z0), two(d0, z0), one(d0, z0)], top, (0, 0, 1))
                add(solid, [one(0, z1), two(0, z1), two(d1, z1), one(d1, z1)], paint("frame_white", shade=0.85), (0, 0, -1))
                add(solid, [one(0, z0), one(d0, z0), one(d1, z1), one(0, z1)], white, way)
                add(solid, [two(0, z0), two(d0, z0), two(d1, z1), two(0, z1)], white, -way)
                continue
            add(solid, [one(0, z0), two(0, z0), two(0, z1), one(0, z1)], white, out)
            add(solid, [one(d0, z0), two(d0, z0), two(d1, z1), one(d1, z1)], white, -out)
            if r in (0, last):
                z, d = (z0, d0) if r == 0 else (z1, d1)
                add(solid, [one(0, z), two(0, z), two(d, z), one(d, z)], top, (0, 0, 1 if r else -1))
    for at, way in ((lines[0], lines[0](0, 0) - lines[1](0, 0)), (lines[-1], lines[-1](0, 0) - lines[-2](0, 0))):
        for z0, z1 in pairwise(FRAME_ROWS):
            add(solid, [at(0, z0), at(frame_depth(z0), z0), at(frame_depth(z1), z1), at(0, z1)], white, way)
    return solid


def shortened(path, by):
    path = [np.asarray(p, float) for p in path]
    path[0] = path[0] + by * normalised(path[1] - path[0])
    path[-1] = path[-1] + by * normalised(path[-2] - path[-1])
    return path


def open_bays(name, path, inner, trim=0.80):
    """What is seen through a frame: decks and ceilings that slope away from the opening, a dark wall behind, a few columns.
    inner holds the places of those columns: side of the path and distance along it."""
    path = shortened(path, trim)
    lines = run(path)
    front, back = FRAME_DEEP + SEAM, BAY_DEEP + 0.1
    plain, ceiling, dark = paint("deck", shade=0.60), paint("lit_ceiling", shade=0.75), paint("dark_gap")
    for z in DECKS[:-1]:
        section = [(front, z + 0.10), (back, z - 0.05), (back, z - 0.10), (front, z - 0.25)]
        yield sweep(f"{name} deck", lines, section, lambda i, _: (plain, dark, ceiling, dark)[i] if i is not None else dark)
    yield sweep(f"{name} floor", lines, [(front, 0.80), (back, 0.65), (back, 0.40), (front, 0.40)], lambda i, _: dark)
    yield sweep(f"{name} back wall", lines, [(BAY_DEEP, 0.3), (BAY_DEEP, 16.94), (BAY_DEEP + 0.3, 16.94), (BAY_DEEP + 0.3, 0.3)], lambda i, _: dark)
    for a, b in (path[:2], path[:-3:-1]):
        t = normalised(b - a)
        inward = np.array([-t[1], t[0]]) if a is path[0] else np.array([t[1], -t[0]])
        ends = [line_at(a + s * t, inward) for s in (-0.02, 0.28)]
        yield sweep(
            f"{name} end wall", ends, [(front + 0.03, 0.35), (front + 0.03, 16.92), (back + 0.1, 16.92), (back + 0.1, 0.35)], lambda i, _: dark
        )
    white = paint("frame_white", shade=0.9)
    for side, s in inner:
        t = normalised(path[side + 1] - path[side])
        p, n = path[side] + s * t, np.array([-t[1], t[0]])
        ends = [line_at(p + h * t, n) for h in (-0.35, 0.35)]
        yield sweep(f"{name} column", ends, [(4.0, 0.45), (4.0, 16.96), (4.7, 16.96), (4.7, 0.45)], lambda i, _: white)


def build_frames():
    """The open sides. Beside the ramps the frame stops, and the road runs in between two free columns."""
    link_e, link_w = (RAMPS[0][0][0] - LINK, RAMPS[0][0][0] + LINK), (RAMPS[1][0][0] - LINK, RAMPS[1][0][0] + LINK)
    foot = SB_SOUTH + PANEL_BACK + SEAM
    side = SOUTH - foot
    cut_long, west_long = math.dist(*CUT), CUT[1][1] - SOUTH
    cut_at = [cut_long * k / 18 for k in range(1, 18)]
    west_at = [west_long - s for s in bay_centres(west_long)][::-1]
    side_at = bay_centres(side)
    on_grid = lambda a, b: [u - a for u in GRID if a + 2 < u < b - 2]
    yield frame("frame west", [*CUT, (WEST, SOUTH), (link_w[0] - SEAM, SOUTH)], [cut_at, west_at, on_grid(WEST, link_w[0])])
    yield frame(
        "frame south-west",
        [(link_w[1] + SEAM, SOUTH), (SB_WEST, SOUTH), (SB_WEST, foot)],
        [on_grid(link_w[1], SB_WEST), [side - s for s in side_at][::-1]],
    )
    yield frame("frame south-east", [(SB_EAST, foot), (SB_EAST, SOUTH), (link_e[0] - SEAM, SOUTH)], [side_at, on_grid(SB_EAST, link_e[0])])
    yield frame("frame north", [(59.5 - SEAM, NORTH), (56.5 + SEAM, NORTH)], [[]], edge=0.45)
    white = (paint("frame_white"), paint("white_top"), paint("frame_white"))
    yield block("frame end", (link_e[1] + SEAM, 65.0), (SOUTH, SOUTH + FRAME_DEEP), (SKIRT, TOP), white)
    for low, high in (link_e, link_w):
        yield block("low wall", (low + SEAM, high - SEAM), (SOUTH, SOUTH + FRAME_DEEP), (SINK["low"], BEAM[1]), white)
        for u in (g for g in GRID if low + 1 < g < high - 1):
            yield block("free column", (u - COLUMN / 2, u + COLUMN / 2), (SOUTH + 0.1, SOUTH + 0.7), (0.5, 16.94), white[0], (0.5, 0.5))

    west = [*CUT, (WEST, SOUTH), (SB_WEST, SOUTH), (SB_WEST, foot)]
    second = lambda at: at[1::2]
    yield from open_bays(
        "west", west, [(0, s) for s in second(cut_at)] + [(1, s) for s in second(west_at)] + [(3, side - s) for s in second(side_at)]
    )
    yield from open_bays("south-east", [(SB_EAST, foot), (SB_EAST, SOUTH), (65.0, SOUTH)], [(0, s) for s in second(side_at)])
    yield from open_bays("north", [(59.5, NORTH), (56.5, NORTH)], [], trim=0.35)


# ================================================================ the panel walls
def panel_uv(p, start, axis):
    return (p[axis] - start) / PANEL_TILE[0], (p[2] - JOINT_Z) / PANEL_TILE[1]


def panel_wall(name, lines, foot, start, axis):
    """The perforated skin of one wall, and the white parapet behind its head. axis is 0 on walls along u, 1 along v."""
    top, white = paint("white_top"), paint("frame_white")

    def skin_look(i, cell):
        if i != 0:
            return top if i == 1 else white
        run_u = abs((lines[cell + 1](0, 0) - lines[cell](0, 0))[1]) < 0.01
        return paint("panel", lambda p: panel_uv(p, GRID[0] if run_u else start, 0 if run_u else axis))

    yield sweep(f"{name} skin", lines, [(0, foot), (0, TOP), (PANEL_BACK, TOP), (PANEL_BACK, foot)], skin_look)


def parapet(name, lines):
    """Behind a skin's head, and 0.06 m lower. Its foot slants, so that no level face lies close behind the panels."""
    back = PANEL_BACK + SEAM
    head = TOP - 0.06
    section = [(back, 16.3), (back, DECK), (back, head), (frame_depth(head), head), (FRAME_DEEP, DECK), (FRAME_DEEP, 16.95)]
    return sweep(f"{name} parapet", lines, section, lambda i, _: paint("white_top") if i == 2 else paint("frame_white"))


def set_back_base(name, lines, sunk, openings):
    """The concrete wall under the south and north panels, 0.30 m behind them, with a slanting ledge up to the skin's back."""
    rows = [SINK[sunk], *GROUND, 1.0, 2.9, SOUTH_FOOT]
    back = PANEL_BACK + 2 * SEAM
    section = [*((0.30, z) for z in rows), (back, SOUTH_FOOT + 0.2), (back, 3.8), (0.7, 3.1), (0.7, SINK[sunk])]
    face, dark, ledge = grounded("concrete"), paint("dark_gap"), paint("concrete", shade=0.8)

    def look(i, cell):
        if i is None or i > 6:
            return dark
        return ledge if i == 6 else dark if i == 4 and cell in openings else face

    return sweep(f"{name} base", lines, section, look)


def build_panels():
    lean = lambda z: frame_depth(z) + SEAM
    south = [(SB_WEST + 0.03, SB_SOUTH), (SB_EAST - 0.03, SB_SOUTH)]  # not flush with the frames beside its ends
    yield from panel_wall("south", run(south), SOUTH_FOOT, GRID[0], 0)
    ends = [lambda d, z, u=u, s=s: np.array([u + s * lean(z), SB_SOUTH + d, z]) for u, s in ((SB_WEST, 1), (SB_EAST, -1))]
    yield parapet("south", ends)
    low, high = SB_WEST + FRAME_DEEP + 0.03, SB_EAST - FRAME_DEEP - 0.03
    edges = [u + h for u in GRID if low < u + 0.45 and u - 0.45 < high for h in (-0.45, 0.45)]
    edges = [u for u in edges if low + 0.05 < u < high - 0.05]
    cells = {i for i, (a, b) in enumerate(pairwise([low, *edges, high])) if b - a > 2}
    yield set_back_base("south", run([(low, SB_SOUTH), (high, SB_SOUTH)], [[u - low for u in edges]]), "south", cells)

    east = [(65.0 + SEAM, SOUTH), (EAST, SOUTH), (EAST, 105.6), (67.4, 105.6)]
    yield from panel_wall("east", run(east), EAST_FOOT, SOUTH, 1)
    yield parapet("east", run(shortened(east, 0.03)))
    face = PANEL_BACK + 2 * SEAM
    section = [*((face, z) for z in (SINK["east"], *GROUND, 1.40, 2.7)), (FRAME_DEEP, 2.0), (FRAME_DEEP, SINK["east"])]
    yield sweep("east base", run(shortened(east, 0.06)), section, lambda i, _: grounded("tan_base") if i is not None and i < 5 else paint("dark_gap"))

    slant = np.array([-(CUT[0][1] - CUT[1][1]) / (CUT[1][0] - CUT[0][0]), -1.0])  # along the end of the cut wall's frame
    north = [run([(56.5 - SEAM - by, NORTH), (CUT[0][0] + 2 * SEAM + by, NORTH)], ends=(None, slant)) for by in (0, 0.03, 0.06)]
    yield from panel_wall("north", north[0], SOUTH_FOOT, GRID[0], 0)
    yield parapet("north", north[1])
    yield set_back_base("north", north[2], "north", ())


# ================================================================ the ramps
def spiral(s):
    """Height of the road, s degrees down from where it reaches the top deck. Before that it is level."""
    return ARRIVAL - TURN * max(s, 0) / 360


def under_cover(z):
    """The road is darker from where the turn above begins to cover it."""
    return float(np.interp(z, (13.9, 14.4), (0.65, 1.0)))


def on_ring(s, r, z):
    a = math.radians(s)
    return np.array([r * math.sin(a), r * math.cos(a), z])


def placed(solid, centre, side):
    """A ramp's part, drawn round the origin as the east one, at its place. The west ramp is mirrored: its faces are turned with it."""
    solid.points = [p * [side, 1, 1] + [*centre, 0] for p in solid.points]
    if side < 0:
        solid.triangles = [
            (ids[::-1], material, uvs[::-1], [np.asarray(n) * [-1, 1, 1] for n in normals[::-1]], shades[::-1])
            for ids, material, uvs, normals, shades in solid.triangles
        ]
    return solid


def ribbon_stations():
    """(degrees, outer beam) from the top to under the ground. The outer beam stops on both sides of north."""
    last = 360 * TURNS + 45
    found = []
    for s in np.arange(-MOUTH, last + 0.1, PIECE):
        off = (s + MOUTH) % 360
        beam = off > 2 * MOUTH and s < last - 60
        if off == 0 and s > 0:
            found.append((s, True))
        found.append((s, beam))
        if off == 2 * MOUTH and s < last - 60:
            found.append((s, True))
    return found


def ribbon():
    """Road, slab and both beams of a ramp in one shape. The beams' inner faces lean, so that the road's edge lies 0.60 m back."""
    solid = Solid("ramp")
    lean = FRAME_DEEP

    def profile(s, beam):
        z = spiral(s)
        head = [(RING, z + BEAM[1]), (RING - PARAPET, z + BEAM[1])] if beam else [(RING, z), (RING - lean, z)]
        whole = [
            (RING, z + BEAM[0]),
            (RING, z),
            *head,
            (RING - lean, z),
            (EYE + lean, z),
            (EYE + PARAPET, z + BEAM[1]),
            (EYE, z + BEAM[1]),
            (EYE, z + BEAM[0]),
        ]
        return [on_ring(s, r, h) for r, h in whole]

    outward, up = (lambda p: normalised([p[0], p[1], 0])), (lambda p: np.array([0, 0, 1.0]))
    white = lambda normal: paint("frame_white", normal=normal, shade=lambda p: ground_shade(p[2]))
    top, road = paint("white_top", normal=up), paint("deck", normal=up, shade=lambda p: under_cover(p[2]))
    looks = [
        white(outward),
        white(outward),
        top,
        white(outward),
        road,
        white(outward),
        top,
        white(outward),
        paint("lit_ceiling", normal=up, shade=0.75),
    ]
    stations = ribbon_stations()
    loops = [profile(*s) for s in stations]
    for (a, b), (one, two) in zip(pairwise(loops), pairwise(stations)):
        for i in range(9):
            j = (i + 1) % 9
            look = looks[i]
            if i == 0 and not (one[1] or two[1]):
                look = road
            if i == 2 and not (one[1] and two[1]):
                look = road if one[1] == two[1] else paint("frame_white")
            add(solid, [a[i], b[i], b[j], a[j]], look)
    for loop, turn in ((loops[0], 1), (loops[-1], -1)):
        a, b, _, _, c, d, e, f, g = loop
        for corner in ((d, e, f), (d, f, g), (d, g, a), (a, c, d), (a, b, c)):
            add(solid, corner[::turn], paint("frame_white"))
    return settled(solid)


def rail(s0, s1, step, r, lift):
    """One bar of a rail along a beam: upright on the outside, an edge inside."""
    solid = Solid("rail")
    stations = np.arange(s0, s1 + 0.1, step)
    loops = [[on_ring(s, q, spiral(s) + BEAM[1] + lift + h) for q, h in ((r + 0.03, -0.03), (r + 0.03, 0.03), (r - 0.03, 0))] for s in stations]
    for a, b in pairwise(loops):
        for i in range(3):
            j = (i + 1) % 3
            add(solid, [a[i], b[i], b[j], a[j]], paint("dark_gap"))
    add(solid, loops[0], paint("dark_gap"))
    add(solid, loops[-1][::-1], paint("dark_gap"))
    return settled(solid)


def rail_post(s, r):
    z = spiral(s) + BEAM[1]
    turn = [(0.035, 0.0), (-0.02, 0.03), (-0.02, -0.03)]
    a = math.radians(s)
    side = np.array([math.cos(a), -math.sin(a), 0])
    loops = [[on_ring(s, r + d, h) + t * side for d, t in turn] for h in (z - 0.05, z + 0.44)]
    return rings("rail post", loops, lambda k, i: paint("dark_gap"), (0.2, 0.0))


def straight_rail(a, b):
    """The same rail along a straight parapet, between two points on the middle of its top."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    along = normalised(b - a)
    side = normalised(np.array([along[1], -along[0], 0]))
    dark = paint("dark_gap")
    for lift in (0.20, 0.42):
        loops = [[p + q * side + [0, 0, lift + h] for q, h in ((0.03, -0.03), (0.03, 0.03), (-0.03, 0))] for p in (a, b)]
        yield rings("rail", loops, lambda k, i: dark)
    count = math.ceil(np.linalg.norm(b - a) / 3)
    for k in range(count + 1):
        p = a + (0.05 + (np.linalg.norm(b - a) - 0.10) * k / count) * along
        loops = [[p + q * side + t * along + [0, 0, h] for q, t in ((0.035, 0), (-0.02, 0.03), (-0.02, -0.03))] for h in (-0.05, 0.44)]
        yield rings("rail post", loops, lambda k, i: dark, (0.2, 0.0))


def build_rails():
    outer, inner = RING - PARAPET / 2, EYE + PARAPET / 2
    end = 360 * TURNS
    for lift in (0.20, 0.42):
        for turn in range(TURNS):
            yield rail(360 * turn + MOUTH, 360 * (turn + 1) - MOUTH, PIECE, outer, lift)
        yield rail(-MOUTH, end + 45, 2 * PIECE, inner, lift)
    for s in range(-MOUTH, end + 46, 15):
        in_column = s > 360 and s % 45 == 0  # above the topmost turn there are no columns
        if not (in_column and s % 90 == 45):
            yield rail_post(s, inner)
        if s > 0 and MOUTH <= s % 360 <= 360 - MOUTH and not in_column:
            yield rail_post(s, outer)


def ramp_column(a, radii, wide):
    """An upright column of a ramp. It ends in the slab of the topmost turn."""
    rows = [SINK["ramp"], *GROUND, 1.40, spiral(a) - 0.10]
    side = np.array([math.cos(math.radians(a)), -math.sin(math.radians(a)), 0]) * wide / 2
    loops = [[on_ring(a, r, z) + t * side for r, t in ((radii[0], -1), (radii[1], -1), (radii[1], 1), (radii[0], 1))] for z in rows]
    return rings("ramp column", loops, lambda k, i: grounded("frame_white"), (0.5, 0.5))


def link_parapet(x, near, far, gap, spot):
    """The beam beside the road from the ramp to the block, from the end of the ramp's own beam into the block's wall.
    near and far are the road's heights at its two ends, gap the room left to the ramp's beam, spot the v where it ends."""
    sign = math.copysign(1, x)
    lines = [line_at((x, on_ring(MOUTH, RING, 0)[1] + gap), (-sign, -math.sqrt(3))), line_at((x, spot), (-sign, 0))]
    solid = Solid("link parapet")
    loops = []
    for at, z, under in zip(lines, (near, far), (0.28, 0.36)):
        loops.append([at(0, z - under), at(0, z + BEAM[1]), at(PARAPET, z + BEAM[1]), at(FRAME_DEEP + 0.08, z - under)])
    looks = (paint("frame_white"), paint("white_top"), paint("frame_white"), paint("lit_ceiling", shade=0.75))
    for i in range(4):
        j = (i + 1) % 4
        add(solid, [loops[0][i], loops[1][i], loops[1][j], loops[0][j]], looks[i])
    add(solid, loops[0], looks[0])
    add(solid, loops[1][::-1], looks[0])
    return settled(solid)


def build_link(level, centre_v):
    """The road between the ramp and one deck of the block. Its near edge follows the spiral. It laps 0.10 m and more under both, 0.03 m
    lower: side by side the three would leave a hairline of light."""
    turn = len(DECKS) - 1 - level
    deck = DECKS[level]
    far_v = SOUTH + FRAME_DEEP - centre_v
    height = lambda a: spiral(360 * turn + a) if turn else spiral(a)
    far = deck_height(SOUTH + FRAME_DEEP) if turn == 0 else deck + 0.10
    inner_x = LINK - FRAME_DEEP
    knots = [on_ring(a, RING - 0.10, height(a) - 0.03) for a in np.arange(-MOUTH, MOUTH + 1, PIECE)]
    near = [p for p in knots if abs(p[0]) < inner_x]
    for i, j in ((0, 1), (-1, -2)):
        t = (abs(knots[i][0]) - inner_x) / (abs(knots[i][0]) - abs(knots[j][0]))
        near.insert(0 if i == 0 else len(near), knots[i] + t * (knots[j] - knots[i]))
    solid = Solid("link")
    down = np.array([0, 0, BEAM[0] + 0.06])
    ends = [np.array([p[0], far_v + 0.15, far - 0.03]) for p in near]
    loops = [[p, end, end + down, p + down] for p, end in zip(near, ends)]
    # The low step where two roads lap is lit as the road it belongs to: lit as an upright wall it draws a dark arc.
    step = paint("deck", normal=lambda p: np.array([0, 0, 1.0]), shade=0.65 if turn else 1.0)
    looks = (paint("deck", shade=0.65 if turn else 1.0), step, paint("lit_ceiling", shade=0.75), step)
    for a, b in pairwise(loops):
        for i in range(4):
            j = (i + 1) % 4
            add(solid, [a[i], b[i], b[j], a[j]], looks[i])
    add(solid, loops[0], looks[1])
    add(solid, loops[-1][::-1], looks[1])
    yield settled(solid)
    for sign in (-1, 1):
        behind_head = turn == 0 and sign < 0
        yield link_parapet(sign * LINK, height(sign * MOUTH), deck, 0.045 if behind_head else SEAM, far_v + 0.03)


def build_ramps():
    for centre, side in RAMPS:
        parts = [ribbon(), *build_rails()]
        parts += [ramp_column(a, (13.9, RING - 0.05), COLUMN) for a in range(45, 360, 45)]
        parts += [ramp_column(a, (EYE + 0.05, 6.5), 0.70) for a in (45, 135, 225, 315)]
        for level in range(len(DECKS)):
            parts += build_link(level, centre[1])
        # On the top deck a parapet guards the drop to the turn below, from the eye to the road's west edge.
        way, across = on_ring(-MOUTH, 1, 0), np.array([-math.cos(math.radians(MOUTH)), -math.sin(math.radians(MOUTH)), 0])
        ends = [(EYE, 0), (RING + 0.25, 0), (RING + 0.25, 1), (EYE, 1)]  # along the head of the road; 0 its inner face, 1 its outer one
        levels = ((ARRIVAL - 0.30, 0.0), (ARRIVAL + BEAM[1], FRAME_DEEP - PARAPET))
        loops = [[r * way + ((FRAME_DEEP if far else lean) + SEAM) * across + [0, 0, z] for r, far in ends] for z, lean in levels]
        top = ARRIVAL + BEAM[1]
        corner = on_ring(-MOUTH, RING, top)
        parts += straight_rail([*((EYE + PARAPET / 2) * way + 0.445 * across)[:2], top], corner + 0.445 * across)
        parts += straight_rail(corner + [PARAPET / 2, 0.2, 0], [PARAPET / 2 - LINK, SOUTH + FRAME_DEEP - centre[1], DECK + BEAM[1]])
        parts.append(rings("head parapet", loops, lambda k, i: paint("white_top") if k == 1 else paint("frame_white")))
        z = spiral(180) + BEAM[1]
        parts.append(pole(0, -(RING - PARAPET / 2), z - 0.1, RAMP_POLE_TOP))
        for part in parts:
            yield placed(part, centre, side)


# ================================================================ the top deck
def deck_height(v):
    """The deck falls 0.10 m from each row of columns to the middle between two."""
    k = int(np.clip(np.searchsorted(ROWS, v), 1, len(ROWS) - 1))
    a, b = ROWS[k - 1], ROWS[k]
    return DECK - 0.10 * max(0.0, 1 - abs(v - (a + b) / 2) / ((b - a) / 2))


def deck_uv(p):
    return (p[0] - GRID[5]) / BAY, (p[1] - ROWS[4]) / ROW_STEP


def deck_outline():
    whole = [
        (SB_WEST, SB_SOUTH),
        (SB_EAST, SB_SOUTH),
        (SB_EAST, SOUTH),
        (EAST, SOUTH),
        (EAST, 105.6),
        (60.0, 105.6),
        (60.0, NORTH),
        *CUT,
        (WEST, SOUTH),
        (SB_WEST, SOUTH),
    ]
    ring = inset(whole, FRAME_DEEP + SEAM)
    # Beside the old lift tower the deck runs up to its walls.
    return [*ring[:5], (67.5, ring[4][1]), (67.5, 105.65), (59.55, 105.65), (59.55, ring[6][1]), *ring[7:]]


def with_points_at(outline, lines):
    """The outline with a point wherever one of its sides crosses a line of constant v, so that all fields share the same points."""
    found = []
    for a, b in zip(outline, [*outline[1:], outline[0]]):
        found.append(tuple(a))
        inner = [v for v in lines if min(a[1], b[1]) + 1e-6 < v < max(a[1], b[1]) - 1e-6]
        found += [(a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]), v) for v in sorted(inner, reverse=b[1] < a[1])]
    return found


def clipped(outline, axis, low, high):
    """The part of an outline between two values of u (axis 0) or v (axis 1)."""
    for limit, sign in ((low, 1), (high, -1)):
        kept = []
        for a, b in zip(outline, [*outline[1:], outline[0]]):
            da, db = sign * (a[axis] - limit), sign * (b[axis] - limit)
            if da >= -1e-9:
                kept.append(a)
            if da * db < 0 and min(abs(da), abs(db)) > 1e-9:
                t = da / (da - db)
                kept.append(tuple(np.asarray(a) + t * (np.asarray(b) - np.asarray(a))))
        outline = kept
    return outline


def slot_fields(south, east):
    """One slot in the deck: a parapet along the south edge of its west half and along the north edge of its east half, and between
    them and the open edges a dark slope for the ramp below."""
    north, gap = south + SLOT_WIDE, PARAPET / 2
    high, low = SLOT_DEEP
    box = lambda u0, u1, v0, v1: [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    span = SLOT_WIDE - PARAPET
    dark = paint("dark_gap")
    return [
        (box(SLOT_WEST, SLOT_MIDDLE - gap, south, south + PARAPET), lambda u, v: TOP, paint("white_top"), ()),
        (box(SLOT_WEST, SLOT_MIDDLE - gap, south + PARAPET, north), lambda u, v: high - (high - low) * (north - v) / span, dark, ()),
        (box(SLOT_MIDDLE - gap, SLOT_MIDDLE + gap, south, north), lambda u, v: DECK, dark, ()),
        (box(SLOT_MIDDLE + gap, east, south, north - PARAPET), lambda u, v: high - (high - low) * (v - south) / span, dark, ()),
        (box(SLOT_MIDDLE + gap, east, north - PARAPET, north), lambda u, v: TOP, paint("white_top"), ()),
    ]


def build_deck():
    outline = deck_outline()
    ends = [min(p[1] for p in outline), max(p[1] for p in outline)]
    shell = 0.15  # the pit under a slot is this much wider than the slot
    lines = {*(r for r in ROWS if ends[0] < r < ends[1]), *((a + b) / 2 for a, b in pairwise(ROWS)), *ends}
    lines = sorted(lines | {v for s, _ in SLOTS for v in (s - shell, s + SLOT_WIDE + shell)})
    outline = with_points_at(outline, lines)
    look = paint("deck", deck_uv)
    ceiling = paint("lit_ceiling", shade=0.75)
    tops, bottoms = [], []
    for low, high in pairwise(lines):
        for fields, wide, height, paint_it in ((tops, 0, deck_height, look), (bottoms, shell, lambda v: DECK_UNDER, ceiling)):
            slot = next((s for s in SLOTS if s[0] - wide - 0.01 < low and high < s[0] + SLOT_WIDE + wide + 0.01), None)
            spans = [(-200, 200)] if slot is None else [(-200, SLOT_WEST - wide), (slot[1] + wide, 200)]
            for u0, u1 in spans:
                field = clipped(clipped(outline, 1, low, high), 0, u0, u1)
                fields.append((field, lambda u, v, h=height: h(v), paint_it, ()))
    for south, east in SLOTS:
        tops += slot_fields(south, east)
        (u0, u1), (v0, v1) = (SLOT_WEST - shell, east + shell), (south - shell, south + SLOT_WIDE + shell)
        bottoms.append(([(u0, v0), (u1, v0), (u1, v1), (u0, v1)], lambda u, v: 13.5, paint("dark_gap"), ()))
    faces = {round(v, 3) for s, _ in SLOTS for v in (s, s + PARAPET, s + SLOT_WIDE - PARAPET, s + SLOT_WIDE)}

    def step(middle, out):
        if out[1] < 0 and abs(middle[1] - SOUTH - FRAME_DEEP) < 0.01:
            return paint("deck", normal=lambda p: np.array([0, 0, 1.0]))  # its edge stands 0.03 m over the road that comes in from a ramp
        beside = abs(out[1]) > abs(out[0]) and round(float(middle[1]), 3) in faces
        return paint("frame_white", shade=lambda p: 1.0 if p[2] > 17 else 0.75) if beside or middle[2] > DECK + 0.3 else paint("dark_gap")

    yield Plan("top deck", tops, bottoms, step).solid


def pole(u, v, foot, top):
    """A lamp pole with a flat arm across its head, whose underside shines at night."""
    h, arm = 0.10, 0.12
    square = lambda a, b, z: rect((u - a, u + a), (v - b, v + b), z)
    loops = [square(h, h, foot), square(h, h, top - arm), square(1.2, 0.15, top - arm), square(1.2, 0.15, top)]
    looks = {1: paint("lit_ceiling"), 3: paint("white_top")}
    return rings("pole", loops, lambda k, i: looks.get(k, paint("frame_white")), (0.2, 0.0))


def to_edge(p, outline):
    """How far a point lies from an outline."""
    found = []
    for a, b in zip(outline, [*outline[1:], outline[0]]):
        a, b = np.asarray(a, float), np.asarray(b, float)
        t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        found.append(np.linalg.norm(p - a - t * (b - a)))
    return min(found)


def stub_places():
    """Grid points of the deck that carry a column stub: k and row."""
    outline = deck_outline()
    for row in ROWS:
        for i, u in enumerate(GRID):
            p = np.array([u, row])
            in_slot = any(s - 0.5 < row < s + SLOT_WIDE + 0.5 and SLOT_WEST - 0.5 < u < east + 0.5 for s, east in SLOTS)
            if inside(p, outline) and to_edge(p, outline) > 3 - FRAME_DEEP and not in_slot:
                yield i - 5, row


def build_stubs():
    places = list(stub_places())
    for k, row in places:
        u = GRID[k + 5]
        look = paint("stub_yellow" if k in YELLOW else "white_top")
        yield block("stub", (u - STUB / 2, u + STUB / 2), (row - STUB / 2, row + STUB / 2), (16.96, STUB_TOP), look)
        if (k, row) in POLES:
            yield pole(u, row, STUB_TOP - 0.1, POLE_TOP)
    white = (paint("frame_white"), paint("white_top"), paint("lit_ceiling", shade=0.75))
    yield block("white box", (44.4, 48.0), (-81.0, -77.4), (16.82, 20.3), white)


# ================================================================ the lift towers
def lift_roof(u):
    """The top of a lift tower's roof: a soft curve through its four measured points."""
    us, zs = np.array(LIFT_ROOF).T
    return float(np.polyval(np.polyfit(us - 70, zs, 3), u - 70))


def lift_face(z):
    """u of the glass front: upright to 10.4 m, then leaning out."""
    return 73.9 + max(z - 10.4, 0) * (75.7 - 73.9) / (20 - 10.4)


def lift_head(u):
    """Where the walls end, inside the roof."""
    return lift_roof(u) - 0.42


def glass_uv(south):
    def uv(p, along_v):
        x = (p[1] - south) / LIFT_LONG * 9 if along_v else (p[0] - LIFT_WALL) / 1.45
        return x / 4, p[2] / GLASS_TILE[1]

    return uv


def lift_glass(south, shade=1.0):
    uv = glass_uv(south)
    tone = lambda p: shade * ground_shade(p[2])
    return {True: paint("lift_glass", lambda p: uv(p, True), shade=tone), False: paint("lift_glass", lambda p: uv(p, False), shade=tone)}


def lift_post(corner, south_side, rows, out, inner):
    """A corner post 0.20 m square that follows the glass. corner(z) gives u, out the way it stands proud in u. Side inner of the
    square faces the post's own glass and stays dark: a strip of 0.04 m in the panels' grey breaks into pale dashes."""
    a, b = (-0.04, 0.16) if south_side is not None and out < 0 else (-0.16, 0.04)
    v = south_side
    loops = [rect((corner(z) + a, corner(z) + b), v, z) for z in rows]
    return rings("lift post", loops, lambda k, i: grounded("dark_gap" if i == inner else "lift_panel"), (0.3, 0.3))


def build_lift(south):
    north = south + LIFT_LONG
    glass = lift_glass(south)
    along = lambda i: i in (1, 3)  # the sides of a rect that run along v
    end = lift_face(20.3)
    rows = [SINK["tower"], *GROUND, 1.40, 10.4]
    loops = [rect((LIFT_WALL, lift_face(z)), (south, north), z) for z in rows]
    loops.append([(u, v, lift_head(u)) for u, v in ((LIFT_WALL, south), (end, south), (end, north), (LIFT_WALL, north))])
    dark = paint("dark_gap")
    yield rings("lift tower", loops, lambda k, i: dark if i is None else glass[along(i)], (0, 3.0))
    room = [rect((65.9, 69.4), (south + 0.06, north - 0.06), z) for z in (16.96,)]
    room.append([(u, v, lift_head(u)) for u, v in ((65.9, south + 0.06), (69.4, south + 0.06), (69.4, north - 0.06), (65.9, north - 0.06))])
    yield rings("lift room", room, lambda k, i: dark if i is None else glass[along(i)], (0, 2.0))

    for v0, v1 in ((south - 0.04, south + 0.16), (north - 0.16, north + 0.04)):
        inner, shift = (2, 0.05) if v0 < south else (0, -0.05)
        yield lift_post(lift_face, (v0, v1), [SINK["post"], *GROUND, 1.40, 10.4, lift_head(end) + 0.02], 1, inner)
        yield lift_post(lambda z: 65.9, (v0 + shift, v1 + shift), [16.98, lift_head(65.9) + 0.02], -1, inner)
    for v0, v1 in ((south - 0.06, south + 0.05), (north - 0.05, north + 0.06)):
        for u in ((69.3, 70.83), (70.87, 72.4)):
            for z in ((3.3, 7.03), (7.07, 10.43), (10.47, 13.88), (13.92, 18.35)):
                yield block("lift panel", u, (v0, v1), z, (paint("lift_panel"), dark, dark))  # dark ledges: pale ones break into dashes

    us = [64.0, 65.7, 67.4, 69.0, 70.7, 72.4, 74.0, 75.5, 77.0, 78.4]
    bend = lambda p: normalised([-(lift_roof(p[0] + 0.1) - lift_roof(p[0] - 0.1)) / 0.2, 0, 1])
    curved, edge = paint("lift_roof", normal=bend), paint("lift_roof")
    section = lambda u: [
        (u, south - 0.9, lift_roof(u)),
        (u, north + 0.9, lift_roof(u)),
        (u, north + 0.9, lift_roof(u) - 0.5),
        (u, south - 0.9, lift_roof(u) - 0.5),
    ]
    under = paint("lift_roof", normal=bend, shade=0.8)
    yield rings("lift roof", [section(u) for u in us], lambda k, i: edge if i is None or i in (1, 3) else curved if i == 0 else under)


def build_lifts():
    for south in LIFTS:
        yield from build_lift(south)
    yield block("lift shaft", (65.0, 69.0), (87.0, 91.0), (16.93, 23.6), paint("concrete"))


# ================================================================ the old lift tower and the footbridge
def old_box(name, u, v, roof, rim):
    """A plain box with a rim round its roof. The north one has a strip of glass on its east side."""
    glazed = v[1] > 120
    cuts = (116.0, 124.0) if glazed else (v[0] + 2, v[1] - 2)
    loop = lambda d, z: [
        (u[0] + d, v[0] + d, z),
        (u[1] - d, v[0] + d, z),
        (u[1] - d, cuts[0], z),
        (u[1] - d, cuts[1], z),
        (u[1] - d, v[1] - d, z),
        (u[0] + d, v[1] - d, z),
    ]
    foot = SINK["old"] + (0.02 if glazed else 0)
    rows = [foot, *GROUND, 1.0, 21.0, rim] if glazed else [foot, *GROUND, 1.40, rim]
    loops = [*(loop(0, z) for z in rows), loop(0.35, rim), loop(0.60, roof), loop(3.0, roof - 0.05)]
    last = len(rows) - 1

    def look(k, i):
        if k >= last or i is None:
            return paint("white_top") if k != last + 1 else paint("concrete")
        if glazed and i == 2 and rows[k] == 1.0:
            return paint("lift_glass", lambda p: ((p[1] - 116.0) / BAY * 1.0875, p[2] / GLASS_TILE[1]))
        return grounded("concrete")

    return rings(name, loops, look)


def bridge_roof(u):
    (u0, z0), (u1, z1) = BRIDGE_ROOF
    return z0 + (z1 - z0) * (u - u0) / (u1 - u0)


def bridge_glass(k, start):
    """One row of panes between two bars. Each takes one row of the image, and each length between two posts one pane."""
    low, high = BRIDGE_GLASS[k : k + 2]
    return paint("lift_glass", lambda p: ((p[0] - start) / BRIDGE_POST / 4, (k + (p[2] - low) / (high - low)) / 4))


def build_bridge():
    """The glazed footbridge from the old lift tower into Terminal B's wall, and the white collar that closes the joint there."""
    v0, v1 = BRIDGE_V
    low, *bars, high = BRIDGE_GLASS
    stations = [68.55, *(u for u in RIM_ENDS if u < BRIDGE_END), BRIDGE_END - 0.05]

    def section(u):
        z = bridge_roof(u)
        rim = z + max(BRIDGE_RIM * float(np.interp(u, RIM_ENDS, (1, 0))), 0.004)
        foot = BRIDGE_FOOT + 0.10 * float(np.interp(u, (RIM_ENDS[1], COLLAR[0][1]), (0, 1)))  # clear of Terminal B's panel inside the collar
        half = [(v0, foot), (v0, low), *((v0, b) for b in bars), (v0, high), (v0, rim), (v0 + 0.25, rim), (v0 + 0.65, z)]
        whole = [*half, *((v0 + v1 - v, h) for v, h in half[::-1])]
        return [(u, v, h) for v, h in whole]

    def look(k, side):
        if side is None:
            return paint("frame_white")
        mirror = min(side, 14 - side)
        if mirror in (1, 2, 3):
            return bridge_glass(mirror - 1, 73.0)
        if mirror in (0, 4):
            return paint("frame_white")
        return paint("frame_white", shade=0.80) if side == 15 else paint("white_top")

    yield rings("footbridge", [section(u) for u in stations], look)
    if BRIDGE_END > COLLAR[0][0]:
        yield block("collar", *COLLAR, (paint("frame_white"), paint("white_top"), paint("frame_white", shade=0.8)))


def build_old():
    yield old_box("old lift tower, north", *OLD_NORTH)
    yield old_box("old lift tower, south", *OLD_SOUTH)
    yield from build_bridge()


# ================================================================ images
def soft_step(x, wide):
    return np.clip(x / wide + 0.5, 0, 1)


def seen_openings(x, z):
    """Where the frame behind the panels is open, 0 to 1, with a soft edge: between columns, and between the beams."""
    beside = np.minimum(x, PANEL_TILE[0] - x) - COLUMN / 2
    foot, head = DECKS[1] + BEAM[1] - JOINT_Z, DECKS[2] + BEAM[0] - JOINT_Z
    return soft_step(np.minimum(z - foot, head - z), 0.15)[:, None] * soft_step(beside, 0.15)[None, :]


def draw_panel():
    """Six equal perforated panels: round holes, an upright and a level joint, and the frame showing softly through. It wraps both ways."""
    size, (wide, high) = 1024, PANEL_TILE
    edges = [round(size * k / 6) for k in range(7)]
    each = max(b - a for a, b in pairwise(edges))
    x, z = (np.arange(each) + 0.5) * wide / size, (np.arange(size) + 0.5) * high / size
    pitch = (wide / 6 / 8, high / 28)
    dx, dz = (np.abs((q / p) % 1 - 0.5) * p for q, p in zip((x, z), pitch))
    hole = soft_step(0.02 - np.hypot(dx[None, :], dz[:, None]), wide / size)
    joint = np.maximum((x < 0.03)[None, :], (np.minimum(z, high - z) < 0.015)[:, None])
    one = np.where(joint, 0.92, 1 - 0.10 * hole)
    whole = np.concatenate([one[:, : b - a] for a, b in pairwise(edges)], axis=1)
    whole = whole * (1 - 0.07 * seen_openings((np.arange(size) + 0.5) * wide / size, z))
    return rgb("#C3C5C1") * whole[..., None]


def draw_panel_glow():
    size, (wide, high) = 256, PANEL_TILE
    x, z = (np.arange(size) + 0.5) * wide / size, (np.arange(size) + 0.5) * high / size
    level = 0.45 + 0.55 * seen_openings(x, z)
    return to_srgb(0.12 * COOL * level[..., None])


def draw_deck():
    """One step of the rows: two stalls a bay on both sides of each row, 5.5 m long. Between the two rows beside a slot they meet."""
    width, height = 256, 2048
    x, y = 2 * np.pi * (np.arange(width) + 0.5) / width, 2 * np.pi * (np.arange(height) + 0.5) / height
    soft = np.zeros((height, width))
    for _ in range(14):
        m, n = tone_rng.integers(0, 3) * tone_rng.choice([-1, 1]), tone_rng.integers(2, 24)
        soft += np.cos(m * x[None, :] + n * y[:, None] + 2 * np.pi * tone_rng.random())
    soft /= np.abs(soft).max()
    face = to_srgb(to_linear(rgb(DECK_GREY)) * (1 + 0.05 * soft)[..., None])
    v = (np.arange(height) + 0.5) * ROW_STEP / height
    rows = np.array([0.0, 16.4, 33.8, 40.6, ROW_STEP])
    near = np.min(np.abs(v[:, None] - rows[None, :]), axis=1)
    half = 0.15 / 2 * width / BAY
    lines = np.max([line(width, width * k / 2, half - 0.5, 1.0) for k in range(2)], axis=0)
    return blend(face, rgb("#D4CFC4"), 0.85 * lines[None, :] * (near < 5.5)[:, None])


def draw_glass():
    """Four panes each way between bars of 0.06 m, darker at the foot of a pane, and the light behind them at night."""
    size = 512
    wide, high = GLASS_TILE
    places = np.arange(size) + 0.5
    up = (places * 4 / size) % 1
    bar = lambda metres: np.max([line(size, size * k / 4, 0.03 * size / metres - 0.5, 1.0) for k in range(4)], axis=0)
    bars = np.maximum(bar(wide)[None, :], bar(high)[:, None])
    tone = 1 + 0.10 * (tone_rng.random((4, 4)) - 0.5)
    which = (places * 4 // size).astype(int)
    face = rgb("#1E3034") + (rgb("#2A3338") - rgb("#1E3034")) * up[:, None]
    face = face[:, None, :] * tone[which[:, None], which[None, :]][..., None]
    light = 0.45 * NEUTRAL * (0.65 + 0.35 * up)[:, None, None] * (1 - bars)[..., None]
    return blend(face, rgb("#7F858A"), bars), to_srgb(light)


NO_IMAGE = ("frame_white", "white_top", "concrete", "tan_base", "lift_panel", "lift_roof", "stub_yellow", "dark_gap", "lit_ceiling")
DARK_AT_NIGHT = ("frame_white", "white_top", "concrete", "tan_base", "deck", "lift_panel", "lift_roof", "stub_yellow", "dark_gap")


def make_materials():
    glass, glow = draw_glass()
    image, make = textures.image, textures.material
    return {
        "frame_white": make("frame_white", WHITE, 0.60),
        "white_top": make("white_top", WHITE, 0.90),
        "panel": make("panel", roughness=0.55, base=image("panel", draw_panel()), glow_image=image("panel_glow", draw_panel_glow())),
        "concrete": make("concrete", "#BDB8AE", 0.88),
        "tan_base": make("tan_base", TAN, 0.88),
        "deck": make("deck", roughness=0.92, base=image("deck", draw_deck())),
        "lift_panel": make("lift_panel", "#B1B1AD", 0.50),
        "lift_roof": make("lift_roof", "#A9AFB5", 0.90),
        "lift_glass": make("lift_glass", roughness=0.15, base=image("glass", glass), glow_image=image("glass_glow", glow), reflection=5.5),
        "stub_yellow": make("stub_yellow", "#CAAB2A", 0.90),
        "dark_gap": make("dark_gap", "#3A3C3E", 0.90),
        "lit_ceiling": make("lit_ceiling", "#C9C9C5", 0.90, glow=(0.164, 0.176, 0.200)),
    }


def build():
    totals, solids = {}, []
    for part in (build_frames, build_panels, build_ramps, build_deck, build_stubs, build_lifts, build_old):
        solids += part()
    for solid in solids:
        totals[solid.name] = totals.get(solid.name, 0) + len(solid.triangles)
    for name, count in totals.items():
        print("PART", name, count, "triangles")
    return to_object("ksmf_garage_2", solids, make_materials())


# ================================================================ measuring
def measure_garage(path, out):
    model, report = glb.Glb(path), measure.Report()
    measure.standard(report, model, triangles=150000, images=5)
    report.near("images", len(model.images), 5, 0)
    report.near("materials", len(model.materials), 12, 0)
    corners = model.corners.reshape(-1, 3)
    for axis, name, low, high in ((0, "u", WEST, BRIDGE_END), (1, "v", SB_SOUTH, 133.6), (2, "height", SKIRT, POLE_TOP)):
        report.size(f"bounding box, least {name}, m", corners[:, axis].min(), low)
        report.size(f"bounding box, most {name}, m", corners[:, axis].max(), high)
    probe = measure.Probe(model)
    measure_block(report, probe)
    measure_ramps(report, probe)
    measure_deck(report, probe)
    measure_towers(report, probe)
    measure_panels(report, model, probe)
    measure_joint(report, model, probe)
    measure_planes(report, model)
    measure_night(report, model)
    measure_levels(report, model)
    report.write(out)
    return report


def height_at(probe, u, v, start=80.0):
    hit = probe.hit((u, v, start), (0, 0, -1))
    return float(hit[0][2]) if hit else -99.0


def met(probe, start, way):
    """Where a ray meets the model, and in which material; far away and no material where it meets nothing."""
    hit = probe.hit(start, way)
    return (hit[0], hit[1]) if hit else (np.full(3, 999.0), "nothing")


def measure_block(report, probe):
    """Tests 4 to 6: the deck, the tops of the walls and their faces."""
    for u, v in ((0, -65), (0, 10), (-40, 10), (0, -122)):
        report.near(f"deck at u {u}, v {v}, m", height_at(probe, u, v), 17.15, 0.051)
    inward = np.array([-(CUT[1][1] - CUT[0][1]), CUT[1][0] - CUT[0][0]]) / math.dist(*CUT)
    middle = np.mean(CUT, axis=0)
    for name, (u, v) in (
        ("west", (WEST + 0.2, -12)),
        ("cut", middle + 0.2 * inward),
        ("north", (31, 131.8)),
        ("east", (68.9, 48)),
        ("south", (0, -132.4)),
    ):
        report.near(f"top of the {name} wall, m", height_at(probe, u, v), TOP, 0.10)
    column = SOUTH + 12 * BAY
    report.near("west wall at 15 m, u", met(probe, (-120, column, 15), (1, 0, 0))[0][0], WEST, 0.05)
    start = middle - 50 * inward
    found = met(probe, (*start, 15), (*inward, 0))[0]
    report.near("cut wall at 15 m, distance from its line", float((found[:2] - middle) @ inward), 0, 0.05)
    report.near("north wall at 15 m, v", met(probe, (31, 170, 15), (0, -1, 0))[0][1], NORTH, 0.05)
    report.near("south face at 15 m, v", met(probe, (0, -170, 15), (0, 1, 0))[0][1], SB_SOUTH, 0.05)


def measure_ramps(report, probe):
    """Tests 7 and 8."""
    for (u, v), side in RAMPS:
        name = "east" if side > 0 else "west"
        for wanted in (16.80, 13.37, 9.94, 6.51):
            report.near(f"{name} ramp, outer beam at the south point, m", height_at(probe, u + 0.6, v - RING + 0.15, wanted + 1.3), wanted, 0.10)
        report.near(f"{name} ramp, road a quarter turn down, m", height_at(probe, u + 10 * side, v), 16.41, 0.10)
        report.at_most(f"{name} ramp, highest thing in its eye, m", height_at(probe, u, v), 0.85)


def measure_deck(report, probe):
    """Tests 9 and 10."""
    names = [met(probe, (0, v, 80), (0, 0, -1))[1] for v in (-94, -36, 22, 80)]
    report.near(f"slots: {names}, wanted dark_gap", sum(n == "dark_gap" for n in names), 4, 0)
    for u, v, wanted in ((22.8, -56.8, ("frame_white", "white_top")), (28.6, -73.2, ("stub_yellow",))):
        where, name = met(probe, (u, v, 80), (0, 0, -1))
        report.near(f"stub at u {u}, v {v}, m", where[2], STUB_TOP, 0.10)
        report.near(f"stub at u {u}, v {v}: {name}", int(name in wanted), 1, 0)


def measure_towers(report, probe):
    """Tests 11 and 12."""
    for v in (-32, 26, 84):
        for u, wanted in ((64.1, 22.75), (78.3, 20.15)):
            report.near(f"lift tower at v {v}, roof at u {u}, m", height_at(probe, u, v), wanted, 0.10)
        for z, wanted in ((5, 73.9), (20, 75.7)):
            where, name = met(probe, (76.3, v, z), (-1, 0, 0))
            report.near(f"lift tower at v {v}, face at {z} m, u, {name}", where[0] if name == "lift_glass" else 0.0, wanted, 0.10)
    for name, u, v, wanted in (("north box, roof", 64, 124, 22.25), ("north box, rim", 68.4, 124, 22.9), ("south box, roof", 63, 110, 20.9),
                               ("bridge roof", 73, 130, 17.93), ("bridge roof", 115, 130, 18.18), ("bridge edge", 90, 127.05, 18.18)):  # fmt: skip
        report.near(f"{name} at u {u}, m", height_at(probe, u, v), wanted, 0.10)
    report.near("bridge underside, m", met(probe, (95, 130, 0.5), (0, 0, 1))[0][2], BRIDGE_FOOT, 0.10)


def measure_panels(report, model, probe):
    """Tests 14 and 15: panels where they belong, and nothing drawn on them."""
    names = [met(probe, start(z), way)[1] for z in (5, 9, 12, 16) for start, way in (
        (lambda z: (3, -170, z), (0, 1, 0)), (lambda z: (110, 40, z), (-1, 0, 0)), (lambda z: (30, 170, z), (0, -1, 0)))]  # fmt: skip
    report.near(f"rays at the panel walls: {sorted(set(names))}, wanted panel", sum(n == "panel" for n in names), 12, 0)
    report.near("east wall at 1.5 m is the tan base", int(met(probe, (110, 40, 1.5), (-1, 0, 0))[1] == "tan_base"), 1, 0)
    texture = model.materials[model.material_named("panel")]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    source = model.json["textures"][texture]["source"]
    picture = model.picture(source)
    size, edges = picture.shape[1], [round(picture.shape[1] * k / 6) for k in range(7)]
    one = lambda k, rows: picture[rows][:, edges[k] : edges[k] + size // 6]
    whole, z = slice(None), (np.arange(size) + 0.5) * PANEL_TILE[1] / size
    beams = (z < 0.9) | (z > 3.2)
    apart = max(np.abs(one(k, whole) - one(1, whole)).max() for k in (2, 3, 4))
    apart = max(apart, *(np.abs(one(k, beams) - one(1, beams)).max() for k in (0, 5)))
    report.near("largest difference between two panels of the image, of 255", float(apart * 255), 0, 0)


def measure_joint(report, model, probe):
    """Test 13: the bridge closes Terminal B's west wall."""
    other = glb.Glb(REPO / "scenery" / "KSMF" / "terminal-b.glb")
    other.corners = other.corners + TO_TERMINAL
    there = measure.Probe(other)
    late, deep = 0, []
    for v in np.arange(126.6, 133.71, 0.1):
        for z in np.arange(12.75, 18.251, 0.1):
            mine, wall = (met(p, (100, v, z), (1, 0, 0))[0][0] for p in (probe, there))
            late += not mine < wall
            deep.append(BRIDGE_END - wall)
    report.near("joint: rays from the west that meet Terminal B first, or nothing", late, 0, 0)
    report.at_least("joint: least depth of the bridge's end inside Terminal B's wall, m", min(deep), 0.3)
    report.near("joint: faces of the two models within 0.02 m in one plane", len(shared_planes(model, other, 0.0195)), 0, 0)


def shared_planes(one, two, gap):
    """Triangles of one model that lie on a face of the other with the same outside, near the joint."""
    a, b = (m.corners[(m.corners[:, :, 0].max(1) > 110) & (m.corners[:, :, 1].min(1) > 60)] for m in (one, two))
    tree = measure.BVHTree.FromPolygons(b.reshape(-1, 3).tolist(), np.arange(3 * len(b)).reshape(-1, 3).tolist())
    found = []
    for corners in a:
        unit = normalised(np.cross(corners[1] - corners[0], corners[2] - corners[0]))
        weights = [w for w in np.ndindex(9, 9) if sum(w) <= 8]
        for i, j in weights:
            _, normal, _, _ = tree.find_nearest(corners[0] + (corners[1] - corners[0]) * i / 8 + (corners[2] - corners[0]) * j / 8, gap)
            if normal is not None and normal @ measure.Vector(unit) > 0.999:
                found.append(corners.mean(0))
                break
    return found


def measure_planes(report, model):
    """Test 16, for the wide faces."""
    p = model.corners
    size = np.ptp(p, axis=1).max(1)
    close = [(t, j) for t, j in measure.flicker(model, measure.shells(model), 0.0495) if size[t] > 20]
    report.near("face pairs closer than 0.05 m in one plane, on faces over 20 m", len(close), 0, 0)
    if close:
        report.note("where wide faces lie too close, first ten", [np.round(p[t].mean(0), 2).tolist() for t, _ in close[:10]])


def measure_night(report, model):
    """Test 17: what may glow, and the reflection of the glass."""
    for made in model.materials:
        glows = "emissiveTexture" in made or any(made.get("emissiveFactor", (0, 0, 0)))
        report.near(f"{made['name']}: glows", int(glows), int(made["name"] not in DARK_AT_NIGHT), 0)
    shine = model.materials[model.material_named("lift_glass")].get("extensions", {}).get("KHR_materials_specular", {})
    report.near("lift_glass: reflection", shine.get("specularFactor", 1) * min(shine.get("specularColorFactor", [1, 1, 1])), 5.5, 0.01)


def harmless(name, spot):
    """Why a level face that lies hidden close behind a wall draws no dashes, or None. In each case none of its edges touches the
    outside of a wall that is seen."""
    u, v, z = spot
    p = np.array([u, v])
    block_outline = [(SB_WEST, SB_SOUTH), (SB_EAST, SB_SOUTH), (SB_EAST, SOUTH), (EAST, SOUTH), (EAST, NORTH), *CUT, (WEST, SOUTH), (SB_WEST, SOUTH)]
    if inside(p, block_outline) and to_edge(p, block_outline) > 0.65 and z < DECK_UNDER + 0.1:
        return "inside the block, behind its own dark walls"
    if name == "deck" and z > DECK_UNDER and (inside(p, deck_outline()) or to_edge(p, deck_outline()) < 0.02):
        return "the deck runs on under what stands on it"
    for (cu, cv), side in RAMPS:
        x, y = (u - cu) * side, v - cv
        r, a = math.hypot(x, y), math.degrees(math.atan2(x, y)) % 360
        aside = r * math.sin(math.radians((a + 22.5) % 45 - 22.5))
        if abs(aside) < 0.5 and r < RING and 40 < a < 320:
            return "beams and road run on through the ramps' columns, whose faces lie 0.05 m behind the beams'"
        if abs(abs(x) - LINK + 0.35) < 0.4 and 12 < y < SOUTH - cv + 0.7:
            return "the road's edge under the parapets beside a ramp's mouth"
        if abs(x) < LINK and 12 < y < SOUTH - cv + 0.8:
            return "the road's pieces lap in a ramp's mouth, and run on over the free columns there"
    if 56 < u < 60 and v > 131:
        return "sills and heads of the narrow bay beside the old lift tower: the ray leaves sideways, into the hollow block"
    if name == "white_top" and (44 < u < 48.4 and abs(v - SOUTH) < 1 or z < 1.3):
        return "wall tops under the white box and under the free columns"
    if any(s - 0.1 < v < s + LIFT_LONG + 0.1 for s in LIFTS) and 69 < u < 72.5 and name in ("lift_panel", "dark_gap"):
        return "ledges between the lift towers' grey panels, in the open air: the ray leaves through the block"
    if u > COLLAR[0][0] - 2 and v > COLLAR[1][0]:
        return "the bridge's end in its collar"
    if name == "white_top" and abs(z - TOP) < 0.1 and any(s - 1 < v < s + LIFT_LONG + 1 for s in LIFTS):
        return "the parapet runs on through the lift towers' glass rooms"
    return None


def measure_levels(report, model):
    """Level faces close behind an outer wall, which the app draws through it. Those that cannot be are counted by their reason."""
    found = measure.hidden_levels(measure.Report(), model, [])
    left, reasons = [], {}
    for _, spot, t in found:
        name = model.materials[model.material[t]]["name"]
        why = harmless(name, spot)
        if why:
            reasons[why] = reasons.get(why, 0) + 1
        else:
            left.append([name, *spot])
    for why, count in reasons.items():
        report.note(f"hidden level faces left on purpose: {why}", count)
    report.near("level faces hidden close behind an outer wall, but for the kinds left on purpose", len(left), 0, 0)
    if left:
        report.note("where level faces lie hidden, first twelve", left[:: max(len(left) // 12, 1)][:12])


# ================================================================ stills
def sun(bearing, high):
    return views.turn_of(bearing, AXIS), high


MORNING, SOUTHWEST, LENS = sun(150, 38), sun(225, 40), {"exposure": -0.7}
CAB = {"eye": CAB_EYE, "target": (0, 0, 14), "size": (1920, 1080), **LENS}
P74 = views.photo((78.41, -156.94, 31.61), 107.86, -16.54, -2.00, 3818, (3840, 2160))
P1 = views.photo((-49.59, -251.35, 7.52), 82.04, 0.58, 0.10, 3818, (3689, 2075))
P4 = views.photo((-23.43, -207.00, 20.64), 25.71, 1.40, -0.78, 3818, (3704, 2083), crop=(0, 1060, 640, 1960))
CARD = {"eye": (148, -234, 75), "target": (93, 56, 8), "size": (1280, 720), "light": SOUTHWEST, **LENS}
FIELD = {
    f"{d}_{h}": {"eye": tuple(views.at(130, d, h, AXIS)), "target": (0, 0, 9), "size": (1920, 700), **LENS} for d in (300, 1000) for h in (5, 40)
}
FAR = {
    b: {"eye": tuple(views.at(b, 3000, 10, AXIS)), "target": (0, 0, 14), "view": 5, "size": (1600, 400), "silhouette": True, "alone": True}
    for b in (170, 260)
}
VIEWS = {
    "g2_1_cab": {**CAB, "light": MORNING},
    "g2_1_cab_south": {**CAB, "target": (50, -90, 12), "light": MORNING},
    "g2_1_cab_north": {**CAB, "target": (60, 110, 14), "light": MORNING},
    "g2_1_cab_ramp": {**CAB, "target": (57, -101.5, 12), "view": 15, "light": MORNING},
    "g2_1_cab_night": {**CAB, "night": True, "exposure": 0},
    "g2_2_above": {**P74, "light": MORNING, **LENS},
    "g2_3_south": {**P1, "light": MORNING, **LENS},
    "g2_4_corner": {**P4, "light": MORNING, **LENS},
    "g2_5_plan": {"eye": (15, 0, 400), "yaw": 90, "pitch": -90, "flat": 300, "size": (1500, 1500), "light": sun(180, 60), **LENS},
    "g2_6_lift": {"eye": (100, -5, 3), "target": (72, 25, 12), "size": (1400, 900), "light": MORNING, **LENS},
    "g2_6_ramp": {"eye": (85, -135, 8), "target": (57, -101, 9), "size": (1400, 900), "light": MORNING, **LENS},
    "g2_6_ramp_night": {"eye": (85, -135, 8), "target": (57, -101, 9), "size": (1400, 900), "night": True},
    "g2_7_joint": {"eye": (95, 95, 10), "target": (115, 130, 15), "size": (1400, 900), "light": MORNING, **LENS},
    "g2_7_joint_cab": {**CAB, "target": (110, 130, 15), "view": 15, "light": MORNING},
    "g2_8_northwest": {"eye": (-170, 150, 30), "target": (-20, 60, 9), "size": (1600, 900), "light": sun(290, 25), **LENS},
    "g2_9_300_low": {**FIELD["300_5"], "light": MORNING},
    "g2_9_300_high": {**FIELD["300_40"], "light": MORNING},
    "g2_9_1000_high": {**FIELD["1000_40"], "view": 25, "light": MORNING},
    "g2_9_from_170": FAR[170],
    "g2_9_from_260": FAR[260],
    "g2_10_card": CARD,
    "g2_11_deck": {"eye": (75, -80, 27), "target": (10, -30, 17), "size": (1600, 900), "light": MORNING, **LENS},
    "g2_11_link": {"eye": (66, -92, 24), "target": (52, -84, 17), "size": (1400, 900), "light": MORNING, **LENS},
    "g2_11_lift_head": {"eye": (92, -48, 26), "target": (68, -30, 19), "size": (1400, 900), "light": MORNING, **LENS},
    "g2_11_corner": {"eye": (52, -150, 6), "target": (40, -128, 6), "size": (1400, 900), "light": MORNING, **LENS},
}


def render(path, out, wanted, samples):
    """Terminal B stands beside the garage, except in the outlines."""
    views.clear_scene()
    views.load(path)
    mine = set(views.bpy.data.objects)
    views.load(REPO / "scenery" / "KSMF" / "terminal-b.glb")
    beside = [o for o in views.bpy.data.objects if o not in mine and o.parent is None]
    for item in beside:
        item.location = item.location + views.Vector(TO_TERMINAL)
    views.ground()
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            for item in (o for o in views.bpy.data.objects if o not in mine and o.type == "MESH" and o.name != "ground"):
                item.hide_render = view.get("alone", False)
            views.still(out / f"{name}.png", view, SOUTHWEST)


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
    report = measure_garage(path, out / "garage-2_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KSMF", "KSMF", path, ENTRY, version=VERSION)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
