"""KSMF Terminal B: two arched halls beside a glass spine, their louvred front, the block and station behind, and the raised road.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksmf/terminal_b.py --out .tmp/scenery/ksmf-tb

    --out DIR      where the GLB, terminal-b_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --samples N    render quality: few while shaping, 96 for stills that are judged
    --draft        end well though a measure fails, so that a builder sends the files back

Every part is a closed shape that butts against or sinks into its neighbours. The GLB is then
read back from disk and measured against the targets below.

Axes: metres, Z up, height 0 on the south plaza (8.25 m elevation). +X is the brief's u, bearing 90.7
(toward Garage 1), and +Y its v, bearing 0.7 (away from the tower). The origin is the middle of the
glass spine. The halves are alike: each is built with u positive, and the west one is mirrored.

Every size is from docs/modelling/briefs/ksmf-terminal-b.md, which gives its source.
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
from common.mesh import Solid, extrude, ground_shade, normalised, prism, to_object
from common.textures import blank, blend, line, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 90.7  # bearing of +X
VERSION = "1.1.0"  # the airport's: 1.0.0 held the tower alone
ENTRY = {
    "id": "terminal-b",
    "modelFile": "terminal-b.glb",
    "scale": 1,
    "position": {"lat": 38.6917523, "lon": -121.5914819, "height": 0, "rotation": AXIS},
    "replaces": ["way/133659980", "way/1342362528"],
}
SKIRT = -5.0
FEET = ("front", "post", "link", "ledge", "station", "dock", "floor", "pier", "column")
SINK = {name: SKIRT + 0.05 * k for k, name in enumerate(FEET, 1)}  # no two feet in one plane
SEAM = 0.002  # blocks that stand against each other stay this far apart, so each is measured as its own shape
EAST_BRIDGE = True  # the footbridge to Garage 1 and its stair tower; False closes the east wall like the west one

# ---------------------------------------------------------------- arched strips (lidar)
ARCS = {"high": (25.62, 26.55, 95.0), "low": (23.87, 23.87, 94.7), "front": (24.09, 23.78, 90.7)}  # middle |u|, top, radius
STRIPS = [  # v, kind, outer |u|, inner |u|
    ((-39.4, -30.3), "low", 52.7, 9.4),
    ((-31.2, -10.75), "high", 53.2, 8.6),
    ((-11.65, 3.85), "low", 52.7, 9.4),
    ((2.95, 23.35), "high", 53.2, 8.6),
    ((22.45, 40.9), "low", 52.7, 9.4),
]
FOLD, FOLD_WIDE, DROP = 49.0, 0.3, 0.10  # outward of the fold every strip lies this much under its arc
STRIP_THICK, EAVE = 1.10, 1.55  # depth of the edge band, and how far the eave's foot lies inside its tip
FIRST_POST, BAY = 7.70, 3.083
POSTS = [FIRST_POST + BAY * k for k in range(13)]  # |u| 7.70 to 44.70
GRID = [FIRST_POST + BAY * k for k in range(15)]  # the same grid carried on to the eaves

# ---------------------------------------------------------------- front roof
RIM_V, RIM_IN, RIM_OUT = (-47.6, -46.9), (6.0, 6.7), (51.0, 53.1)
RIM_RISE, RIM_DEEP, INNER_EAVE = 0.40, 1.20, 1.0
SKIN, RIM_END, SKIN_END = 0.06, -39.4 - SEAM, -39.425
CROSS_RIBS_V = (-45.4, -43.9, -42.4, -40.9)
RIB, THIN_RIB = (0.15, 0.35), (0.08, 0.15)  # width and depth
RIB_SINK = (0.013, 0.036)  # how far the ribs and the cross ribs reach into the skin: apart, or their faces would share a plane
BEAM_V, BEAM_SHADE = -39.0, 0.60  # the dark beam: the south end of strip 1

# ---------------------------------------------------------------- spine
SPINE_TOP, SPINE_R, SPINE_HALF, SPINE_V, SPINE_EDGE = 28.24, 43.5, 9.35, (-39.8, 40.1), 0.45
SPINE_WALL, SPINE_GLASS_V, STEP, STEP_Z, FRAME = 8.6, (-39.3, 39.9), 5.65, 22.0, 0.40
SPINE_GRID = (1.54, 1.45)
GUTTER_Z = 22.80

# ---------------------------------------------------------------- south front and side walls
GLASS_V, NORTH_V, POST = -39.6, 40.85, (0.12, -39.95)  # width and front of a post
CORNER, KNEE, LEAN = 46.2, 6.7, (48.4 - 46.2) / (19.8 - 6.7)  # the side wall stands upright to the knee, then leans out
BAND = (4.8, 6.7)  # the grey band
COLUMN = (5.65, -39.95, 0.30, 22.0)  # the round column beside the spine: |u|, v, radius, top
PIER = (47.7, (-39.65, -38.6), 9.6)
WING_BLADES, SPINE_BLADES, BLADE_PITCH, BLADE = 11, 22, 0.92, 0.08
WING_BLADE = (9.22, -40.57, 0.62, -40.07)  # outer lower edge: height, v; inner upper edge: how much higher, v
TOP_BLADE = (18.42, -40.57, 0.55, -39.80)
SPINE_BLADE, SPINE_BLADE_U = (7.42, -39.95, 0.55, -39.45), 4.6
SIDE_BLADES, SIDE_BLADE_Z, SIDE_BLADE_OUT, SIDE_BLADE_V = 8, 11.98, (0.78, 0.28), ((-38.5, 30.9), (38.2, 40.5))
JOINT_V, JOINT_Z, JOINT_PROUD = (31.0, 38.1), (12.3, 17.8), 0.10  # the panel that closes the wall where a footbridge belongs

# ---------------------------------------------------------------- behind the arches (lidar)
LINK_U, LINK_V, LINK_Z, HUMP = 45.1, (39.88, 49.1), 18.85, (8.0, 19.12)
LINK_RIM, LINK_SILL = (0.3, 19.7), ((47.4, 48.3), 19.3)
LEDGE = ((45.05, 47.8), (40.8, 47.8), 10.5)
BLOCK_U, BLOCK_V, BLOCK_SOFFIT, BLOCK_RIM = 51.1, (49.0, 66.0), 22.9, 25.55
BLOCK_BAND, NORTH_GLASS_U, NORTH_GLASS_Z = 19.2, (14.5, 50.0), (6.7, 17.2)
DISH, LOW_BOX = ((-13.2, 58.2, 26.0), 1.7, 40), ((-16.7, -13.2), (48.95, 52.25), 24.6)
STATION_U, STATION_END, STATION_GLASS = 13.1, 101.5, ((76.4, 101.0), (13.8, 19.9))
STATION_OPENING, SKYLIGHTS = (7.3, (11.9, 19.9)), ((-4.8, 4.2), 89.0, 24.05)
DOCKS = [((13.2, 49.7), (65.95, 69.0), 5.05, 5.05), ((32.5, 50.4), (69.0, 77.1), 4.70, 4.80)]
DOCK_THICK, DOCK_WALL = 0.5, 1.0

# ---------------------------------------------------------------- decks and canopies
DECK_V, DECK_OUT, ROAD, CUT = (-65.0, 74.5), 72.4, (58.0, 71.6), 61.6  # the end walls stop at CUT
DECK_IN, FOOTWAY, ROAD_Z = (48.8, 50.5), 6.70, (6.47, 6.25)  # inner sides south and north of the building
WALL_TOP, END_WALL_TOP, WALL_THICK, WALL_FOOT = 7.40, 7.50, 0.35, 0.78  # its inner face leans: no level face hides close behind it
BEAM_FOOT, SOFFIT, SLOPE, BEAM_STEP, STEP_DEEP = 5.90, 5.40, 2.5, 6.85, 0.15
LANES, LANE_WIDE, LANE_LONG, LANE_PITCH = (63.4, 67.4), 0.15, 3.0, 9.0
DECK_COLUMNS, COLUMN_R, COLUMN_V = (53.0, 62.0, 70.5), 0.7, (-63.0, 73.6)
FLOOR, FLOOR_OUT, FLOOR_FALL = 0.30, 78.2, 0.05
CANOPY = [(47.9, 11.85), (49, 11.66), (50, 11.50), (51, 11.30), (52, 11.05), (52.8, 10.90), (53.5, 11.17), (54.5, 11.40), (55.5, 11.55), (57, 11.72), (59.0, 11.82)]  # fmt: skip
VALLEY, CANOPY_V, CANOPY_THICK = 52.8, ((-55.6, 31.0), (37.8, 48.0)), (0.30, 0.18)  # at the valley and at the tips
CANOPY_RIBS = ([-55.6, *(-50.4 + 7 * k for k in range(12)), 31.0], [37.8, 42.9, 48.0])
CANOPY_POSTS = (-55.0, -43.5, -29.5, -15.5, -1.5, 12.5, 26.5, 39.5, 46.5)
LOWER = [(72.4, 5.00), (73.0, 5.17), (74.0, 5.35), (75.0, 5.46), (76.0, 5.53), (77.0, 5.55), (78.6, 5.48)]
LOWER_V, LOWER_THICK, LOWER_POSTS = (-38.4, 55.6), 0.20, [-36 + 12.5 * k for k in range(8)]

# ---------------------------------------------------------------- east footbridge
BRIDGE_V, BRIDGE_U, BRIDGE_FOOT, BRIDGE_GLASS = (31.35, 37.70), (47.5, 118.15), 12.3, (13.3, 16.8)
BRIDGE_ROOF, BRIDGE_RIM = ((56.0, 17.60), (117.0, 17.20)), 0.2
BRIDGE_COLUMNS = (95.0, (32.5, 36.5), 0.5)
STAIR_U, STAIR_V, STAIR_ROOF, STAIR_RIM = (118.1, 125.8), (25.6, 47.1), 20.1, 20.5

# ---------------------------------------------------------------- images: what lies where
PAIR = 4 * BAY  # the glass image is four bays wide: two for the halls, then two for the cool parts
GLASS_HIGH = 24.0  # metres up the glass image
# Places on the glass image that hold something other than the front at its own height: lowest and highest metre.
WINDOW_BAND = (4.95, 6.55)  # halls' half, behind the grey band: the glass under the high strips
SPINE_FOOT = (0.0, 6.7)  # cool half, below the north wall's glass: the spine's ground floor with its doors
SPINE_FOOT_IN = 0.30  # its middle lies this far inside that half: at the very edge the halls' last post would show as a hairline
BLOCK_BAND_AT = (17.2, 20.9)  # cool half: the band under the block's rim
UNLIT = (20.9, 24.0)  # cool half: a ground floor bay with its lights off
PANEL = (PAIR, 6 * 1.87)  # the tile of white panels
SEAMS, DECK_TILE = 4.0, 12.0
FRONT_BARS = (2.95, 4.8, 6.7, 7.8, 9.7, 11.55, 13.4, 15.3, 17.15)
NORTH_BARS = (6.7, 8.0, 9.8, 11.7, 14.4, 16.2, 17.2)
BLOCK_BARS = (19.95, 20.85, 21.8)
WARM, NEUTRAL, COOL = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64]), np.array([0.82, 0.88, 1.0])
UNLIT_PAIRS = {1: (3,), -1: (1,)}  # one pair of ground-floor bays in each wing is dark: about 85 percent are lit

# Plain spots, for faces that carry no pattern.
SWATCH = {
    "white_panel": (0.125, 0.5 / 6),
    "wall_glass": (0.625, 23.0 / GLASS_HIGH),
    "concrete": (0.25, 0.25),
    "spine_glass": (0.125, 0.125),
    "roof_metal": (0.06, 0.5),
}
WHITE = "#D9DAD8"  # white panels: the look guide's lower end, since the winter sun lights the south front square on
CONCRETE, LANE_COLOUR = "#C9C5BC", "#D4CFC4"
CONCRETE_TINT = to_linear(rgb(CONCRETE)) / to_linear(rgb(LANE_COLOUR))  # the deck image has the lane lines' colour; all else is tinted down
ROAD_SHADE, FOOTWAY_SHADE = 1.00, 1.00

pane_rng = np.random.default_rng(648)


# ================================================================ heights
def arc(kind, u):
    middle, top, radius = ARCS[kind]
    return top - radius + math.sqrt(radius**2 - (abs(u) - middle) ** 2)


def strip_top(kind, u):
    """An arch with its fold: outward of |u| 49 it lies 0.10 m under its circle."""
    return arc(kind, u) - DROP * min(max((abs(u) - FOLD) / FOLD_WIDE, 0), 1)


def fold_ease(u):
    """The fold's drop on an underside: spread over a bay and a half, or the edge band's foot and the ribs would look bent."""
    return DROP * min(max((abs(u) - POSTS[-1]) / (FOLD + FOLD_WIDE - POSTS[-1]), 0), 1)


def strip_under(kind, u):
    return arc(kind, u) - STRIP_THICK - fold_ease(u)


def arc_normal(kind, u):
    middle, _, radius = ARCS[kind]
    out = (abs(u) - middle) / radius
    return np.array([out, 0, math.sqrt(1 - out**2)])


def spine_roof(u):
    return SPINE_TOP - SPINE_R + math.sqrt(SPINE_R**2 - u**2)


def side_wall(z):
    """|u| of the halls' side wall at a height."""
    return CORNER + LEAN * max(z - KNEE, 0)


def hall_top(kind, u):
    """The top of the halls' walls: just inside the strip over them. Beside the spine it is level, hidden by the ledge and the gutter."""
    level = {"low": STEP_Z - 0.1, "high": strip_under("high", STRIPS[1][3]) + 0.05}[kind]
    return level if abs(u) < 9.5 else max(strip_under(kind, u) + 0.05, level if abs(u) < 11 else 0)


def corner_height(kind):
    """Where the leaning side wall meets the underside of a strip."""
    z = 20.0
    for _ in range(40):
        z = hall_top(kind, side_wall(z))
    return z


def along_line(points, x):
    xs, ys = zip(*points)
    return float(np.interp(x, xs, ys))


# ================================================================ shapes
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
        normals = [n if np.dot(n, out) > 0 else -np.asarray(n) for n in normals]
        turned.append((ids, material, uvs, normals, shades))
    solid.triangles = turned
    return solid


def mirrored(solid):
    """The same shape on the other side of the spine."""
    solid.points = [p * [-1, 1, 1] for p in solid.points]
    solid.triangles = [
        (ids[::-1], material, uvs[::-1], [np.asarray(n) * [-1, 1, 1] for n in normals[::-1]], shades[::-1])
        for ids, material, uvs, normals, shades in solid.triangles
    ]
    return solid


def both_sides(build):
    """Builds a part of the east half, and again for the west one. build(side) makes it with u positive."""
    for side in (1, -1):
        for solid in build(side):
            yield solid if side > 0 else mirrored(solid)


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


def slab(name, us, top, under, vs, look):
    """A closed sheet between two profiles across u, drawn out along v.

    look(part, u, v) paints a face: part is top, under, near and far (the sides at the first and last u), south or north;
    u and v are the face's own ends. Where both profiles meet, the sheet ends in an edge.
    """
    solid = Solid(name)
    high, low = [top(u) for u in us], [under(u) for u in us]
    for i, a in enumerate(pairwise(us)):
        for b in pairwise(vs):
            plan = [(a[0], b[0]), (a[1], b[0]), (a[1], b[1]), (a[0], b[1])]
            for part, z, up in (("top", high, 1), ("under", low, -1)):
                heights = (z[i], z[i + 1], z[i + 1], z[i])
                add(solid, [(*p, h) for p, h in zip(plan, heights)], look(part, a, b), (0, 0, up))
        for part, v, out in (("south", vs[0], -1), ("north", vs[-1], 1)):
            end = [(a[0], v, low[i]), (a[1], v, low[i + 1]), (a[1], v, high[i + 1]), (a[0], v, high[i])]
            add(solid, end, look(part, a, (v, v)), (0, out, 0))
    for part, i, out in (("near", 0, -1), ("far", -1, 1)):
        if high[i] - low[i] > 1e-4:
            for b in pairwise(vs):
                side = [(us[i], b[0], low[i]), (us[i], b[1], low[i]), (us[i], b[1], high[i]), (us[i], b[0], high[i])]
                add(solid, side, look(part, (us[i], us[i]), b), (out, 0, 0))
    return solid


def bar(name, section, axis, ends, material, shade=1.0):
    """A straight bar: a section of points (the other level axis, height), drawn out along axis 0 (u) or 1 (v)."""
    solid = Solid(name)
    at = (lambda s, p: (s, *p)) if axis == 0 else (lambda s, p: (p[0], s, p[1]))
    look = paint(material, shade=shade)
    for p, q in zip(section, [*section[1:], section[0]]):
        add(solid, [at(ends[0], p), at(ends[1], p), at(ends[1], q), at(ends[0], q)], look)
    add(solid, [at(ends[0], p) for p in section], look)
    add(solid, [at(ends[1], p) for p in section[::-1]], look)
    return settled(solid)


def rings(name, loops, look):
    """A closed shape through level loops of the same number of points, from the lowest inside to the last. look(k, side) paints
    the faces between loop k and the next; look(-1, None) the foot and look(len(loops) - 1, None) the lid."""
    solid = Solid(name)
    n = len(loops[0])
    for k, (a, b) in enumerate(pairwise(loops)):
        for i in range(n):
            j = (i + 1) % n
            add(solid, [a[i], a[j], b[j], b[i]], look(k, i))
    for k, loop in ((-1, loops[0][::-1]), (len(loops) - 1, loops[-1])):
        if len({tuple(np.round(p, 4)) for p in loop}) > 2:
            fan(solid, loop, np.mean(loop, axis=0), look(k, None), None)
    return settled(solid)


def rect(u, v, z):
    return [(u[0], v[0], z), (u[1], v[0], z), (u[1], v[1], z), (u[0], v[1], z)]


def rod(name, u, v, radius, rows, material, sides=12, open_top=False):
    """A round, smooth column. One that starts near the ground is darkened at its foot. Its ends are
    steep pits, since a level lid would lie hidden close behind the edge of what it carries; open_top leaves the top level, to be seen."""
    solid = Solid(name)
    turn = [np.array([math.cos(a), math.sin(a), 0]) for a in 2 * np.pi * np.arange(sides) / sides]
    ring = [[np.array([u, v, z]) + radius * n for n in turn] for z in rows]
    shade = (lambda p: ground_shade(p[2])) if rows[0] < 1 else (lambda p: 1.0)
    round_look = paint(material, normal=lambda p: normalised([p[0] - u, p[1] - v, 0]), shade=shade)
    for low, high in pairwise(ring):
        for i in range(sides):
            j = (i + 1) % sides
            add(solid, [low[i], low[j], high[j], high[i]], round_look)
    fan(solid, ring[0], (u, v, rows[0] + radius), paint(material), (0, 0, -1))
    fan(solid, ring[-1], (u, v, rows[-1] - (0 if open_top else radius)), paint(material), (0, 0, 1))
    return solid


def walls(name, path, rows, top, look):
    """Upright walls round a closed path (anticlockwise from above), cut at the rows and ended at top, a height or a function
    of a point. look(middle, out) paints a cell. The lid and the foot are plain and meant to be hidden."""
    solid = Solid(name)
    path = [np.asarray(p[:2], float) for p in path]
    head = top if callable(top) else lambda p: top
    lines = [[*((*p, z) for z in rows), (*p, head(p))] for p in path]
    for a, b, one, two in zip(path, path[1:] + path[:1], lines, lines[1:] + lines[:1]):
        out = normalised(np.array([b[1] - a[1], a[0] - b[0], 0.0]))
        for r in range(len(rows)):
            cell = [one[r], two[r], two[r + 1], one[r + 1]]
            material, uv, normal, shade = look(np.mean(cell, axis=0), out)
            tone = (lambda p, s=shade: s(p) * ground_shade(p[2])) if rows[0] < 0 else shade
            add(solid, cell, (material, uv, normal, tone), out)
    middle = np.mean(path, axis=0)
    dark = paint("dark_gap")
    # The lid falls into a pit: a level one would lie hidden close behind the walls, or behind the edge of the roof over them.
    fan(solid, [line[-1] for line in lines], (*middle, min(line[-1][2] for line in lines) - 8), dark, (0, 0, 1))
    fan(solid, [line[0] for line in lines], (*middle, rows[0]), dark, (0, 0, -1))
    return solid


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
            a, b = np.array(a, float), np.array(b, float)
            way = (b - a) / np.linalg.norm(b - a)
            on = [(np.dot(p - a, way), self._key(p)) for p in self.nodes if abs(np.cross(np.append(way, 0), np.append(p - a, 0))[2]) < 1e-6]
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
        material, uv, _, shade = self.step(np.mean([*sides[0], *sides[1]], axis=0), out)
        self.solid.strip(*sides, material, out, uv, None, shade)


# ================================================================ where the images lie
def white_uv(p, out):
    """Panel joints on the grid of posts, upright, and every 1.87 m from the ground."""
    along = p[0] - FIRST_POST if abs(out[1]) > abs(out[0]) else p[1] - GLASS_V
    return along / PANEL[0], p[2] / PANEL[1]


def white(out, shade=1.0):
    return paint("white_panel", lambda p: white_uv(p, out), shade=shade)


def edge_band(under, shade=1.0):
    """An edge that follows an arc: the upright joints alone, for the level ones lie between its two edges."""
    return paint("white_panel", lambda p: ((p[0] - FIRST_POST) / PANEL[0], (0.385 + p[2] - under(p[0])) / PANEL[1]), shade=shade)


def concrete(shade=1.0):
    """Upright concrete, its level joints clear of the deck's edge."""
    return paint("concrete", lambda p: ((p[0] + p[1]) / DECK_TILE, p[2] / DECK_TILE + 0.3), shade=shade)


def pane(start, end, axis, place=0.0, lift=lambda p: p[2], shade=1.0):
    """Glass over one pair of bays, from start to end along an axis. place is 0 on the halls' half of the image and 0.5 on the
    cool one; lift gives the image's height for a point. The pair's outer edges are bars, so pairs join without a seam."""
    tone = float(pane_rng.uniform(0.84, 1.0))  # up to 3 L* from one pair to the next

    def uv(p):
        if p[2] < -1e-6:
            return SWATCH["wall_glass"]
        return place + (p[axis] - start) / (end - start) / 2, lift(p) / GLASS_HIGH

    shade = shade if callable(shade) else (lambda p, s=shade: s)
    return paint("wall_glass", uv, shade=lambda p: tone * shade(p))


def pair_lines(start, end, fixed=()):
    """Lines every two bays from start to end, a little stretched to fit. A line close to a fixed one gives way to it."""
    count = max(round(abs(end - start) / (2 * BAY)), 1)
    lines = [start + (end - start) * k / count for k in range(count + 1)]
    return [next((f for f in fixed if abs(f - x) < 0.5), x) for x in lines]


# ================================================================ roofs
def strip_stations(inner, outer):
    foot = outer - EAVE
    return sorted({inner, *(p for p in GRID if inner + 0.3 < p < foot - 0.2), FOLD, FOLD + FOLD_WIDE, foot, outer})


def seams(p):
    """Standing seams run along u, down the slope."""
    return p[1] / SEAMS, p[0] / SEAMS


def arched_top(kind, cell, shade=1.0):
    """Roof metal, smooth along the arch, with the dark line at the fold."""
    if abs(cell[0] - FOLD) < 1e-6:
        return paint("roof_metal", seams, shade=0.75 * shade)
    return paint("roof_metal", seams, lambda p: arc_normal(kind, p[0]), shade)


def build_strips(_side):
    for number, (v, kind, outer, inner) in enumerate(STRIPS):
        foot, dark = outer - EAVE, number == 0
        under = lambda u, k=kind, f=foot: strip_under(k, u) if u < f + 1e-6 else strip_top(k, u)

        def look(part, u, along, kind=kind, foot=foot, dark=dark):
            if part == "top":
                return arched_top(kind, u)
            if part in ("south", "north"):
                return edge_band(lambda x: strip_under(kind, x), BEAM_SHADE if dark and part == "south" else 1.0)
            if part == "under" and u[0] > foot - 1e-6:
                return paint("white_panel", lambda p: ((p[1] - GLASS_V) / PANEL[0], (0.1 + p[0] - foot) / PANEL[1]), shade=0.92)
            shade = BEAM_SHADE if dark and along[1] < BEAM_V + 1e-6 else 0.80
            return paint("white_panel", normal=(lambda p: -arc_normal(kind, p[0])) if part == "under" else None, shade=shade)

        lines = [v[0], BEAM_V, v[1]] if dark else list(v)
        yield slab(f"strip {number + 1}", strip_stations(inner, outer), lambda u, k=kind: strip_top(k, u), under, lines, look)
    for v in ((-38.8, STRIPS[0][0][1]), STRIPS[2][0], (STRIPS[4][0][0], NORTH_V)):
        outline = rect((SPINE_WALL - 0.05, STRIPS[0][3] - SEAM), (v[0] + 0.02, v[1] - 0.02), 0)
        yield extrude("gutter", outline, GUTTER_Z - 1.1, GUTTER_Z, "white_panel", "flat_white", swatch=SWATCH)
    corner = rect((STEP - 0.04, SPINE_WALL - 0.1), (SPINE_GLASS_V[1] - 0.05, NORTH_V + 0.02), 0)  # behind the spine's north end
    yield extrude("corner roof", corner, 21.6, STEP_Z + 0.1, "white_panel", "flat_white", swatch=SWATCH)


def rim_top(u):
    return arc("front", u) + RIM_RISE


def rim_under(u):
    """The rim's lower edge: at both ends it slopes in under the tip, as the eaves do."""
    (tip_in, _), (_, tip_out) = RIM_IN, RIM_OUT
    if u < tip_in + INNER_EAVE:
        part = (u - tip_in) / INNER_EAVE
        return rim_top(tip_in) * (1 - part) + (rim_top(tip_in + INNER_EAVE) - RIM_DEEP) * part
    foot = tip_out - EAVE
    if u > foot:
        part = (u - foot) / EAVE
        return (rim_top(foot) - RIM_DEEP) * (1 - part) + rim_top(tip_out) * part
    return rim_top(u) - RIM_DEEP


def skin_top(u):
    return strip_top("front", u)


def skin_under(u, stations=GRID):
    """The skin's underside, straight from station to station like the skin itself, so that ribs keep their depth in it."""
    return float(np.interp(u, stations, [arc("front", x) - SKIN - fold_ease(x) for x in stations]))


def build_front_roof(_side):
    """The roof over the front terrace: a white rim, one closed skin, and ribs under it."""

    def rim_look(part, u, along):
        if part == "top":
            return paint("flat_white", normal=lambda p: arc_normal("front", p[0]))
        if part in ("south", "north"):
            return edge_band(lambda x: rim_top(x) - RIM_DEEP)
        return paint("white_panel", shade=0.92 if part == "under" else 1.0)

    foot = RIM_OUT[1] - EAVE
    span = {*RIM_IN, RIM_IN[0] + INNER_EAVE, *GRID, RIM_OUT[0], foot, RIM_OUT[1]}
    yield slab("rim, front", sorted(span), rim_top, rim_under, RIM_V, rim_look)
    sides = [RIM_V[1] + SEAM, RIM_END]
    yield slab("rim, inner end", list(RIM_IN), rim_top, rim_under, sides, rim_look)
    yield slab("rim, outer end", [RIM_OUT[0], foot, RIM_OUT[1]], rim_top, rim_under, sides, rim_look)

    def skin_look(part, u, along):
        if part == "top":
            return arched_top("front", u, 0.75)
        return paint("white_panel", normal=(lambda p: -arc_normal("front", p[0])) if part == "under" else None, shade=0.85)

    inner, outer = RIM_IN[1] - 0.04, RIM_OUT[0] + 0.04
    stations = sorted({inner, *GRID, FOLD, FOLD + FOLD_WIDE, outer})
    under = lambda u: skin_under(u, stations)
    yield slab("skin", stations, skin_top, under, [RIM_V[1] - 0.05, SKIN_END], skin_look)
    steel = lambda *_: paint("steel")
    ends = [RIM_V[1] - 0.03, RIM_END - SEAM]
    sink, cross_sink = RIB_SINK
    for u, (wide, deep) in (*((u, RIB) for u in GRID), *((u + BAY * k / 3, THIN_RIB) for u in GRID[:-1] for k in (1, 2))):
        yield slab("rib", [u - wide / 2, u + wide / 2], lambda x: under(x) + sink, lambda x, d=deep: under(x) + sink - d, ends, steel)
    wide, deep = THIN_RIB
    along = [RIM_IN[1] - 0.02, *stations[1:-1], RIM_OUT[0] + 0.02]
    for v in CROSS_RIBS_V:
        yield slab("cross rib", along, lambda x: under(x) + cross_sink, lambda x: under(x) + cross_sink - deep, [v - wide / 2, v + wide / 2], steel)


# ================================================================ spine
def spine_pane(p_middle, lift):
    """Glass of the spine's front and north end: its posts stand at |u| 1.54 and 4.62."""
    middle = abs(p_middle[0])
    first, last = SPINE_GRID[0], SPINE_BLADE_U + 0.02
    if middle < first:
        along = lambda p: (p[0] + first) / PAIR
    elif middle < last:
        along = lambda p: (abs(p[0]) + first) / PAIR
    else:
        along = lambda p: (abs(p[0]) - last) / PAIR
    return paint("wall_glass", lambda p: (along(p), lift(p[2]) / GLASS_HIGH), shade=float(pane_rng.uniform(0.86, 1.0)))


FRONT_ROWS = (KNEE, 8.57, 16.05, 23.53)  # where the spine's own bars, 1.87 m apart, are taken from the image anew


def front_lift(low):
    """From heights on the spine's front to the front's own image, so that the level bars fall on the spine's."""
    if low < FRONT_ROWS[1] - 1e-6:
        return lambda z: 7.8 + (z - KNEE) * 1.9 / 1.87
    start = max(r for r in FRONT_ROWS if r < low + 1e-6)
    return lambda z: 9.7 + (z - start) * 7.45 / 7.48


def build_spine_front():
    """The free front of the spine. Up to 22 m its sides stand behind the halls' glass: ending them there would hide a level edge."""
    solid = Solid("spine front")
    front, back = SPINE_GLASS_V[0], SPINE_GLASS_V[0] + 0.75
    half = [SPINE_GRID[0], SPINE_BLADE_U + 0.02, STEP, SPINE_HALF - FRAME, SPINE_HALF - 0.025]
    cols = [*(-u for u in half[::-1]), 0.0, *half]
    fixed = [SINK["front"], 0.0, 0.15, 0.30, 1.40, *FRONT_ROWS[:3], STEP_Z, FRONT_ROWS[3]]
    heads = [lambda u: spine_roof(u) - SPINE_EDGE - FRAME, lambda u: spine_roof(u) - SPINE_EDGE + 0.05]
    rows = [*((lambda u, z=z: z) for z in fixed), *heads]
    there = {(i, r) for i in range(len(cols) - 1) for r in range(len(rows) - 1)}
    # The lid falls 0.35 m toward its back: a level one showed as dashes through the white edge of the roof before it.
    at = lambda i, r, v: np.array([cols[i], v, rows[r](cols[i]) - 0.35 * (v == back and r == len(rows) - 1)])
    frame, dark = white((0, -1, 0)), paint("dark_gap")
    for i, r in sorted(there):
        middle = (cols[i] + cols[i + 1]) / 2, (at(i, r, 0)[2] + at(i, r + 1, 0)[2]) / 2
        low = fixed[r] if r < len(fixed) else fixed[-1]
        if abs(middle[0]) > STEP and low < STEP_Z - 1e-6:
            look = dark
        elif abs(middle[0]) > SPINE_HALF - FRAME or r == len(rows) - 2:
            look = frame
        elif low < 0:
            look = paint("wall_glass", shade=lambda p: ground_shade(p[2]))
        elif low < KNEE - 1e-6:
            foot = lambda p: (0.5 + (SPINE_FOOT_IN + abs(p[0])) / PAIR, (SPINE_FOOT[0] + p[2]) / GLASS_HIGH)
            look = paint("wall_glass", foot, shade=lambda p: ground_shade(p[2]))
        else:
            look = spine_pane(middle, front_lift(low))
        add(solid, [at(i, r, front), at(i + 1, r, front), at(i + 1, r + 1, front), at(i, r + 1, front)], look, (0, -1, 0))
        add(solid, [at(i, r, back), at(i + 1, r, back), at(i + 1, r + 1, back), at(i, r + 1, back)], dark, (0, 1, 0))
        for beside, a, b, out in (
            ((i - 1, r), (i, r), (i, r + 1), (-1, 0, 0)), ((i + 1, r), (i + 1, r), (i + 1, r + 1), (1, 0, 0)),
            ((i, r - 1), (i, r), (i + 1, r), (0, 0, -1)), ((i, r + 1), (i, r + 1), (i + 1, r + 1), (0, 0, 1)),
        ):  # fmt: skip
            if beside not in there:
                add(solid, [at(*a, front), at(*b, front), at(*b, back), at(*a, back)], paint("white_panel"), out)
    return solid


def build_spine():
    half = [0.0, *(SPINE_GRID[0] * k for k in range(1, 6)), 8.6, SPINE_HALF]
    stations = sorted({*half, *(-u for u in half)})

    def look(part, u, v):
        if part == "top":
            normal = lambda p: np.array([p[0] / SPINE_R, 0, math.sqrt(1 - (p[0] / SPINE_R) ** 2)])
            return paint("spine_glass", lambda p: (p[0] / (4 * SPINE_GRID[0]), p[1] / (4 * SPINE_GRID[1])), normal)
        return paint("white_panel", shade=0.80 if part == "under" else 1.0)

    yield slab("spine roof", stations, spine_roof, lambda u: spine_roof(u) - SPINE_EDGE, list(SPINE_V), look)
    yield build_spine_front()

    long = 4 * SPINE_GRID[1]
    south, north = SPINE_GLASS_V[0] + 0.70, SPINE_GLASS_V[1]
    cuts = [south, *(long * k for k in range(-6, 7)), north]
    across = [SPINE_BLADE_U + 0.02, SPINE_GRID[0]]
    across = [*across, *(-u for u in across[::-1])]
    path = [*((SPINE_WALL, v) for v in cuts), *((u, north) for u in across), *((-SPINE_WALL, v) for v in cuts[::-1])]

    def wall_look(middle, out):
        if abs(out[0]) > 0.5:  # a bar on every second line of the roof's grid
            start = math.floor(middle[1] / long) * long
            return pane(start, start + long, 1, lift=lambda p: p[2] - 3.5)
        return spine_pane(middle, lambda z: z - 9.1) if out[1] > 0 else paint("dark_gap")

    yield walls("spine walls", path, [17.5], lambda p: spine_roof(p[0]) - SPINE_EDGE + 0.05, wall_look)
    for k in range(SPINE_BLADES):
        yield blade("spine blade", SPINE_BLADE, k, (-SPINE_BLADE_U, SPINE_BLADE_U))
    for u in (-SPINE_BLADE_U, -SPINE_GRID[0], SPINE_GRID[0], SPINE_BLADE_U):  # one upright behind the blades on every post line
        u -= math.copysign(0.06, u) if abs(u) > 4 else 0
        yield extrude("blade carrier", rect((u - 0.04, u + 0.04), (-39.5, -39.25), 0), 7.35, 27.30, "steel")


# ================================================================ south front and side walls
def plate(low, high):
    """The section of a blade from its lower edge to its upper one. Its thickness lies behind that line at the front, before it at the sides."""
    low, high = np.array(low, float), np.array(high, float)
    way = normalised(high - low)
    back = BLADE * np.array([way[1], -way[0]])
    return [low, high, high + back, low + back]


def blade(name, sizes, k, ends):
    z, outer, rise, inner = sizes
    z += BLADE_PITCH * k
    return bar(name, plate((outer, z), (inner, z + rise)), 0, ends, "louvre")


SIDE_BOUNDS = [STRIPS[1][0][0] + 0.9, STRIPS[1][0][1] - 0.9, STRIPS[3][0][0] + 0.9, STRIPS[3][0][1] - 0.9]  # the window glass, 0.9 m behind the edges
SIDE_PAIRS = pair_lines(GLASS_V, NORTH_V, SIDE_BOUNDS)


def between(lines, x):
    return next((a, b) for a, b in pairwise(lines) if a - 1e-6 <= x <= b + 1e-6)


def hall_heights(head):
    """Where a wall of a hall is cut, up to the low strips."""
    return [SKIRT, 0.0, 0.15, 0.30, 1.40, *BAND, head - 1.5, head]


def under_eave(head):
    """The darkening under a roof: 0.80, gone 1.5 m below it."""
    return lambda p: ground_shade(p[2]) * (0.80 + 0.20 * min(max((head(p) - p[2]) / 1.5, 0), 1))


def front_look(side, us, i, low):
    """One bay of the south front, from the height low up."""
    if low < 0:
        return paint("wall_glass", shade=lambda p: ground_shade(p[2]))
    if BAND[0] - 1e-6 < low < BAND[1] - 1e-6:
        return paint("spandrel")
    pair = (i - 1) // 2
    start = us[1] + 2 * BAY * pair if i else us[1] - 2 * BAY
    head = lambda p: hall_top("low", p[0])
    if low < BAND[0] and pair in UNLIT_PAIRS[side]:
        return pane(start, start + 2 * BAY, 0, 0.5, lambda p: UNLIT[0] + p[2] / BAND[0] * (UNLIT[1] - UNLIT[0]), under_eave(head))
    return pane(start, start + 2 * BAY, 0, shade=under_eave(head))


def build_hall(side):
    """The walls of one hall in one closed shape. Under the high strips it is taller, and the steps between are the window bands."""
    solid = Solid("hall")
    us = [STEP, *POSTS]
    corner = {kind: corner_height(kind) for kind in ("low", "high")}
    segments = [*zip([GLASS_V, *SIDE_BOUNDS], [*SIDE_BOUNDS, NORTH_V], ("low", "high", "low", "high", "low"))]

    def column(i, v, kind="low"):
        """The points of an upright line at the front: the last one leans with the side wall."""
        if i < len(us):
            return [np.array([us[i], v, z]) for z in hall_heights(hall_top(kind, us[i]))]
        return [np.array([side_wall(z), v, z]) for z in hall_heights(corner["low"])]

    for i in range(len(us)):
        a, b = column(i, GLASS_V), column(i + 1, GLASS_V)
        for r in range(len(a) - 1):
            add(solid, [a[r], b[r], b[r + 1], a[r + 1]], front_look(side, us, i, a[r][2]), (0, -1, 0))

    for (v0, v1, kind), number in zip(segments, range(5)):
        lines = sorted({v0, v1, *(v for v in SIDE_PAIRS if v0 < v < v1)})
        heights = hall_heights(corner["low"]) + ([corner["high"]] if kind == "high" else [])
        for a, b in pairwise(lines):
            start, end = between(SIDE_PAIRS, (a + b) / 2)
            for low, high in pairwise(heights):
                look = concrete() if high < KNEE + 1e-6 else pane(start, end, 1, shade=under_eave(lambda p, h=heights[-1]: h))
                if high < KNEE + 1e-6:
                    look = (*look[:3], lambda p: ground_shade(p[2]))
                add(solid, [(side_wall(z), v, z) for v, z in ((a, low), (b, low), (b, high), (a, high))], look, (1, 0, 0))
        # The lid, inside the strip, and the side toward the spine.
        dark = paint("dark_gap")
        for a, b in pairwise(us):
            lid = [(a, v0, hall_top(kind, a)), (b, v0, hall_top(kind, b)), (b, v1, hall_top(kind, b)), (a, v1, hall_top(kind, a))]
            add(solid, lid, dark, (0, 0, 1))
        inner = [(us[-1], v, hall_top(kind, us[-1])) for v in (v0, v1)]
        solid.strip(inner, [(side_wall(corner[kind]), v, corner[kind]) for v in lines], "dark_gap", (0, 0, 1))
        south = [p[2] for p in column(0, v0)] if number == 0 else [SKIRT, *sorted({hall_top("low", STEP), hall_top(kind, STEP)})]
        north = [SKIRT, *sorted({hall_top("low", STEP), hall_top(kind, STEP)})]
        solid.strip([(STEP, v0, z) for z in south], [(STEP, v1, z) for z in north], "dark_gap", (-1, 0, 0))

    for v, out in zip(SIDE_BOUNDS, (-1, 1, -1, 1)):
        add_window_band(solid, us, v, out, corner)
    dark = paint("dark_gap")
    sides = sorted({GLASS_V, NORTH_V, *SIDE_BOUNDS, *SIDE_PAIRS})
    outline = [*((u, GLASS_V) for u in us), *((CORNER, v) for v in sides), *((STEP, v) for v in [NORTH_V, *SIDE_BOUNDS[::-1]])]
    fan(solid, [(*p, SKIRT) for p in outline], (25, 0, SKIRT), dark, (0, 0, -1))
    end = [(STEP, NORTH_V, SKIRT), *((side_wall(z), NORTH_V, z) for z in hall_heights(corner["low"]))]
    end += [(u, NORTH_V, hall_top("low", u)) for u in us[::-1]]
    fan(solid, end, (25, NORTH_V, 10), white((0, 1, 0)), (0, 1, 0))
    return solid


def add_window_band(solid, us, v, out, corner):
    """The glass between a low roof and the high strip over it."""
    for i in range(len(us)):
        ends = []
        for j in (i, i + 1):
            if j < len(us):
                ends.append([np.array([us[j], v, hall_top(kind, us[j])]) for kind in ("low", "high")])
            else:
                ends.append([np.array([side_wall(corner[kind]), v, corner[kind]]) for kind in ("low", "high")])
        (a, a_top), (b, b_top) = ends
        start = us[1] + 2 * BAY * ((i - 1) // 2)

        def lift(p):
            low, high = strip_top("low", p[0]), strip_under("high", p[0])
            return WINDOW_BAND[0] + (p[2] - low) / (high - low) * (WINDOW_BAND[1] - WINDOW_BAND[0])

        add(solid, [a, b, b_top, a_top], pane(start, start + 2 * BAY, 0, lift=lift), (0, out, 0))


def build_front(side):
    """What stands before the glass of one hall: posts, blades and brackets, the round column and the ledge over it."""
    front = POST[1]
    for u in POSTS:
        head = lambda x, y: skin_under(x) + RIB_SINK[0] - RIB[1] + 0.003  # it ends just inside the rib over it
        yield extrude("post", rect((u - POST[0] / 2, u + POST[0] / 2), (front, GLASS_V + 0.05), 0), SINK["post"], head, "steel")
    ends = (POSTS[0], POSTS[-1])
    for k in range(WING_BLADES - 1):
        yield blade("blade", WING_BLADE, k, ends)
        z = WING_BLADE[0] + BLADE_PITCH * k
        for u in POSTS:
            u += 0.07 * ((u == POSTS[0]) - (u == POSTS[-1]))  # no bracket stands out past the blade's end
            arm = [(front + 0.05, z + 0.25), (-40.30, z + 0.25), (-40.18, z + 0.40), (front + 0.05, z + 0.40)]
            yield bar("bracket", arm, 0, (u - 0.038, u + 0.038), "steel")
    yield blade("blade", TOP_BLADE, 0, ends)
    u, v, radius, top = COLUMN
    yield rod("round column", u, v, radius, [SINK["column"], 0.0, 0.15, 0.30, 1.40, top], "white_panel", 16, open_top=True)
    # Its underside slopes: a level one would lie hidden close behind the glass.
    section = [(GLASS_V - 0.03, STEP_Z - 0.15), (-39.25, STEP_Z - 0.6), (-39.25, STEP_Z), (GLASS_V - 0.03, STEP_Z)]
    yield bar("ledge", section, 0, (STEP - 0.05, STRIPS[0][3] - 0.02), "flat_white")
    if side < 0:  # the pier follows the leaning wall it stands against
        rows = (SINK["pier"], 0.0, 0.15, 0.30, 1.40, KNEE, PIER[2])
        loops = [rect((side_wall(z) - 0.065, PIER[0]), PIER[1], z) for z in rows]
        yield rings("pier", loops, lambda k, s: paint("concrete", shade=lambda p: ground_shade(p[2])))


def build_side_wall(side):
    """The blades on the leaning wall over the kerb, and the closed panel where a footbridge belongs."""
    for k in range(SIDE_BLADES):
        z = SIDE_BLADE_Z + BLADE_PITCH * k
        section = plate((side_wall(z) + SIDE_BLADE_OUT[0], z), (side_wall(z + 0.62) + SIDE_BLADE_OUT[1], z + 0.62))
        for ends in SIDE_BLADE_V:
            yield bar("side blade", section, 1, ends, "louvre")
    levels = SIDE_BLADE_Z + 0.02, SIDE_BLADE_Z + BLADE_PITCH * (SIDE_BLADES - 1) + 0.6
    inside_blades = [v for v in SIDE_PAIRS if any(a < v < b for a, b in SIDE_BLADE_V)]
    for v in (*inside_blades, 39.35):  # uprights that carry the blades, on every second post
        yield prism("side carrier", *(rect((side_wall(z) - 0.03, side_wall(z) + 0.31), (v - 0.04, v + 0.04), z) for z in levels), "steel")
    if side < 0 or not EAST_BRIDGE:
        yield prism("closed joint", *(rect((side_wall(z) - 0.05, side_wall(z) + JOINT_PROUD), JOINT_V, z) for z in JOINT_Z), "louvre")


# ================================================================ behind the arches
def build_link(_side=1):
    """The low roof between the halls and the block, with its rims, and the ledges outside it."""
    rim, rim_z = LINK_RIM
    points = [(-LINK_U, rim_z), (-LINK_U + rim, rim_z), (-LINK_U + 0.65, LINK_Z), (-HUMP[0], LINK_Z), (-4, LINK_Z + 0.20), (0, HUMP[1])]
    points += [(-u, z) for u, z in points[-2::-1]]

    def look(part, u, v):
        if part == "top":
            return paint("flat_white")
        return white((1, 0, 0) if part in ("near", "far") else (0, 1, 0))

    yield slab("link", [p[0] for p in points], lambda u: along_line(points, u), lambda u: SINK["link"], list(LINK_V), look)
    v, top = LINK_SILL
    yield extrude("link sill", rect((-LINK_U + 0.7, LINK_U - 0.7), v, 0), LINK_Z - 0.1, top, "white_panel", "flat_white", swatch=SWATCH)


def build_ledge(_side):
    u, v, top = LEDGE
    yield extrude("ledge beside the link", rect(u, v, 0), SINK["ledge"], top, "white_panel", "flat_white", swatch=SWATCH)


def outward(k):
    """The outward direction of side k of a rect."""
    return ((0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0))[k]


def band_white(k, foot, high, shade=1.0):
    """White panels on side k of a rect, no more than one panel high: its level joints lie clear of the band."""

    def uv(p):
        along = p[0] - FIRST_POST if k % 2 == 0 else p[1] - GLASS_V
        return along / PANEL[0], ((PANEL[1] / 6 - high) / 2 + p[2] - foot) / PANEL[1]

    return paint("white_panel", uv, shade=shade)


def rimmed_roof(name, loops, foot, high):
    """A flat roof inside a rim: loops run from the wall under the soffit over the rim and down to the roof's middle."""

    def look(k, side):
        if k == 2 and side is not None:
            return band_white(side, foot, high)
        return paint("white_panel", shade=0.80) if k < 2 else paint("flat_white", shade=0.9 if k == 4 else 1.0)

    return rings(name, loops, look)


def build_block(_side=1):
    """The flat-roofed block: walls with their glass, and the thin rim that stands out past them."""
    (v0, v1), u = BLOCK_V, BLOCK_U
    side, back = pair_lines(v0, v1), pair_lines(NORTH_GLASS_U[1], NORTH_GLASS_U[0])
    path = [*((u, v) for v in side), *((x, v1) for x in back), *((-x, v1) for x in back[::-1]), *((-u, v) for v in side[::-1])]

    def look(middle, out):
        x, y, z = middle
        if abs(out[0]) > 0.5 and z > BLOCK_BAND:
            return pane(*between(side, y), 1, 0.5, lambda p: BLOCK_BAND_AT[0] + p[2] - BLOCK_BAND)
        if out[1] > 0.5 and NORTH_GLASS_Z[0] < z < NORTH_GLASS_Z[1] and NORTH_GLASS_U[0] < abs(x) < NORTH_GLASS_U[1]:
            start, end = between(sorted(back), abs(x))
            return pane(start, end, 0, 0.5) if x > 0 else pane(-end, -start, 0, 0.5)
        return concrete() if z < NORTH_GLASS_Z[0] else white(out)

    rows = [SKIRT, 0.0, 0.15, 0.30, 1.40, *NORTH_GLASS_Z, BLOCK_BAND]
    yield walls("block", path, rows, BLOCK_SOFFIT + 0.1, look)
    foot = BLOCK_RIM - 1.6
    yield rimmed_roof(
        "block roof",
        [
            rect((-50.2, 50.2), (49.9, 65.1), 23.2),
            rect((-50.9, 50.9), (49.2, 65.8), BLOCK_SOFFIT - 0.1),
            rect((-53.15, 53.15), (46.9, 67.2), foot),
            rect((-53.15, 53.15), (46.9, 67.2), BLOCK_RIM),
            rect((-51.75, 51.75), (47.65, 66.35), BLOCK_RIM),
            # Shelf and deck fall inward most at their edges, so that these turn away from a viewer at the roof's height.
            rect((-51.65, 51.65), (47.75, 66.25), 24.13),
            rect((-50.4, 50.4), (48.4, 65.7), 24.06),
            rect((-49.9, 49.9), (48.9, 65.2), 23.52),
            rect((-47.9, 47.9), (50.9, 63.2), 23.43),
            rect((-30, 30), (56.0, 58.1), 23.40),
        ],
        foot,
        1.6,
    )
    x, y, top = LOW_BOX
    yield extrude("low box", rect(x, y, 0), 23.3, top, "white_panel", "flat_white", swatch=SWATCH)
    yield build_dish()
    (x, y, z), _, _ = DISH
    yield rod("dish post", x, y, 0.15, [23.3, z - 0.05], "steel", 10)


def build_dish():
    """A shallow bowl that looks south, 40 degrees off the upright."""
    centre, radius, tilt = DISH
    turn = math.radians(tilt)
    axis = np.array([0, -math.sin(turn), math.cos(turn)])
    one, two = np.array([1.0, 0, 0]), np.cross(axis, [1.0, 0, 0])
    angles = 2 * np.pi * np.arange(20) / 20

    def ring(r, thick=0.0):
        rise = 0.35 * (r / radius) ** 2 - thick
        return [np.array(centre) + r * (math.cos(a) * one + math.sin(a) * two) + rise * axis for a in angles]

    loops = [ring(0.4, 0.08), ring(1.1, 0.08), ring(radius, 0.08), ring(radius), ring(1.1), ring(0.4)]
    return rings("dish", loops, lambda k, side: paint("white_panel", shade=0.9))


def build_station(_side=1):
    """The train station behind the block. Its north end has one dark opening, where the tracks run out."""
    u, v0, v1 = STATION_U, BLOCK_V[1] - 0.1, STATION_END
    (g0, g1), (low, high) = STATION_GLASS
    glass = pair_lines(g0, g1)
    gap, (gap_low, gap_high) = STATION_OPENING
    path = [(u, v0), *((u, v) for v in glass), (u, v1), (gap, v1), (-gap, v1), (-u, v1), *((-u, v) for v in glass[::-1]), (-u, v0)]

    def look(middle, out):
        x, y, z = middle
        if abs(out[0]) > 0.5 and g0 < y < g1 and low < z < high:
            return pane(*between(glass, y), 1, 0.5, lambda p: p[2] - low + 8.0)  # from a level bar of the north wall's glass
        if out[1] > 0.5 and abs(x) < gap and gap_low < z < gap_high:
            return paint("dark_gap")
        return white(out)

    yield walls("station", path, [SINK["station"], 0.0, 0.15, 0.30, 1.40, gap_low, low, high], 22.0, look)
    out, end = 14.1, 102.6
    yield rimmed_roof(
        "station roof",
        [
            rect((-u + 0.8, u - 0.8), (v0 + 0.8, v1 - 0.8), 22.7),
            rect((-u + 0.03, u - 0.03), (v0 + 0.02, v1 - 0.03), 21.9),
            rect((-out, out), (v0 + 0.01, end), 21.9),
            rect((-out, out), (v0 + 0.01, end), 23.45),
            rect((-out + 0.35, out - 0.35), (v0 + 0.4, end - 0.35), 23.45),
            rect((-out + 0.65, out - 0.65), (v0 + 0.7, end - 0.65), 23.05),
            rect((-11, 11), (v0 + 1.1, end - 1.1), 23.05),
            rect((0, 0), (v0 + 1.1, end - 1.1), 23.2),
        ],
        21.9,
        1.55,
    )
    centres, y, top = SKYLIGHTS
    for x in centres:
        yield extrude("skylight box", rect((x - 0.8, x + 0.8), (y - 0.8, y + 0.8), 0), 22.9, top, "white_panel", "flat_white", swatch=SWATCH)


def build_docks():
    """Two low roofs over the yard in the north-east, each on a dark wall 1 m behind its edges."""
    start = DOCKS[0][1][0] - 0.05
    for (u, v, near, far) in DOCKS:
        slope = lambda x, y, a=v[0], b=v[1], near=near, far=far: near + (far - near) * (y - a) / (b - a)
        yield extrude("dock roof", rect(u, (v[0] + SEAM, v[1]), 0), near - DOCK_THICK, slope, "white_panel", "flat_white", swatch=SWATCH)
        inner = (u[0] + DOCK_WALL, u[1] - DOCK_WALL), (start, v[1] - DOCK_WALL)
        yield extrude("dock wall", rect(*inner, 0), SINK["dock"], near - DOCK_THICK + 0.05, "dark_gap")
        start = v[1] - DOCK_WALL + SEAM


# ================================================================ decks and canopies
# The deck's inner side along the building, from north to south, 0.04 m inside its walls.
BESIDE_DECK = [(51.06, 66.05), (51.06, 49.04), (45.06, 49.04), (45.06, 47.76), (47.76, 47.76), (47.76, 41.54), (46.16, 41.54)]


def deck_tile(p):
    return p[0] / DECK_TILE, p[1] / DECK_TILE


def level(z):
    return lambda u, v: z


def road_top(u, v=0):
    return along_line([(ROAD[0], ROAD_Z[0]), (ROAD[1], ROAD_Z[1])], u)


def build_deck(_side):
    """The departures road beside the building: footway, road, the walls round it and the sloping foot of its edge beam."""
    out, s, n = DECK_OUT - STEP_DEEP, DECK_V[0] + STEP_DEEP, DECK_V[1] - STEP_DEEP  # the wall over the beam stands out: see the bands
    cut_s, cut_n = DECK_V[0] + 0.025, DECK_V[1] - 0.025
    a, b = DECK_IN[0] + STEP_DEEP, DECK_IN[1] + STEP_DEEP
    south, north = (DECK_V[0] + WALL_THICK, DECK_V[0] + WALL_FOOT), (DECK_V[1] - WALL_THICK, DECK_V[1] - WALL_FOOT)
    a1, a2, b1, b2 = DECK_IN[0] + WALL_THICK, DECK_IN[0] + WALL_FOOT, DECK_IN[1] + WALL_THICK, DECK_IN[1] + WALL_FOOT
    w0, w1 = GLASS_V + 0.05, GLASS_V + 0.67  # the short wall between the hall's corner and the inner side
    y, inner = BLOCK_V[1] + 0.05, BESIDE_DECK[-1][0]
    kerb, edge = ROAD
    dashes = [rect((x - LANE_WIDE / 2, x + LANE_WIDE / 2), (v, v + LANE_LONG), 0) for x in LANES for v in np.arange(-61.5, 70, LANE_PITCH)]
    dashes = [[p[:2] for p in dash] for dash in dashes]
    wall, foot, road = paint("concrete", deck_tile), paint("concrete", deck_tile, shade=0.95), paint("concrete", deck_tile, shade=ROAD_SHADE)
    top = END_WALL_TOP - 0.005  # beside the bands, which are the walls' own tops

    def lean(distance):
        """The inner face of an end wall, from its top down to the footway or the road."""
        base = lambda u: road_top(u) if u > kerb + 1e-6 else FOOTWAY
        part = lambda u, v: (distance(u, v) - WALL_THICK) / (WALL_FOOT - WALL_THICK)
        return lambda u, v: top + (base(u) - top) * part(u, v)

    def lean_kerb(distance):
        """The same beside the road, where the kerb's own corner takes the road's height."""
        part = lambda u, v: (distance(u, v) - WALL_THICK) / (WALL_FOOT - WALL_THICK)
        return lambda u, v: top + (road_top(u) - top) * part(u, v)

    def covered(distance):
        """Under a band the deck slopes steeply: a level face would lie hidden close behind the band's outside."""
        return lambda u, v: 7.0 + (top - 7.0) * (distance(u, v) - STEP_DEEP) / (WALL_THICK - STEP_DEEP)

    from_south, from_north = (lambda u, v: v - DECK_V[0]), (lambda u, v: DECK_V[1] - v)
    s1, s2, n1, n2 = *south, *north
    tops = [
        ([(a, s), (CUT, s), (CUT, s1), (a1, s1), (a1, w0), (a, w0)], covered(lambda u, v: min(from_south(u, v), u - DECK_IN[0])), wall, ()),
        ([(a1, s1), (kerb, s1), (kerb, s2), (a2, s2)], lean(from_south), wall, ()),
        ([(kerb, s1), (CUT, s1), (CUT, s2), (kerb, s2)], lean_kerb(from_south), wall, ()),
        ([(a1, s1), (a2, s2), (a2, w0), (a1, w0)], lean(lambda u, v: u - DECK_IN[0]), wall, ()),
        ([(inner, w0), (a1, w0), (a1, w1), (inner, w1)], level(top), wall, ()),
        ([(b, y), (b1, y), (b1, n1), (CUT, n1), (CUT, n), (b, n)], covered(lambda u, v: min(from_north(u, v), u - DECK_IN[1])), wall, ()),
        ([(b2, n2), (kerb, n2), (kerb, n1), (b1, n1)], lean(from_north), wall, ()),
        ([(kerb, n2), (CUT, n2), (CUT, n1), (kerb, n1)], lean_kerb(from_north), wall, ()),
        ([(b1, y), (b2, y), (b2, n2), (b1, n1)], lean(lambda u, v: u - DECK_IN[1]), wall, ()),
        ([(a2, s2), (kerb, s2), (kerb, n2), (b2, n2), (b2, y), *BESIDE_DECK, (inner, w1), (a1, w1), (a1, w0), (a2, w0)], level(FOOTWAY), paint("concrete", deck_tile, shade=FOOTWAY_SHADE), ()),  # fmt: skip
        ([(kerb, s2), (CUT, s2), (CUT, s), (CUT, cut_s), (edge, cut_s), (edge, cut_n), (CUT, cut_n), (CUT, n), (CUT, n2), (kerb, n2)], road_top, road, dashes),  # fmt: skip
        ([(edge, cut_s), (out, cut_s), (out, cut_n), (edge, cut_n)], lambda u, v: 7.3 - 0.4 * (u - edge) / (out - edge), wall, ()),
        *((dash, road_top, paint("lane", deck_tile), ()) for dash in dashes),
    ]
    soffit = paint("deck_soffit")
    beam_out, beam_a, beam_b = DECK_OUT - SLOPE, DECK_IN[0] + SLOPE, DECK_IN[1] + SLOPE
    rise = lambda distance: lambda u, v: SOFFIT + (BEAM_FOOT - SOFFIT) * (1 - (distance(u) - STEP_DEEP) / (SLOPE - STEP_DEEP))
    bottoms = [
        ([(beam_out, cut_s), (out, cut_s), (out, cut_n), (beam_out, cut_n)], rise(lambda u: DECK_OUT - u), soffit, ()),
        ([(a, s), (beam_a, s), (beam_a, w0), (a, w0)], rise(lambda u: u - DECK_IN[0]), soffit, ()),
        ([(b, y), (beam_b, y), (beam_b, n), (b, n)], rise(lambda u: u - DECK_IN[1]), soffit, ()),
        ([(beam_a, s), (CUT, s), (CUT, cut_s), (beam_out, cut_s), (beam_out, cut_n), (CUT, cut_n), (CUT, n), (beam_b, n), (beam_b, y), *BESIDE_DECK, (inner, w0), (beam_a, w0)], level(SOFFIT), soffit, ()),  # fmt: skip
    ]
    yield Plan("deck", tops, bottoms, lambda middle, way: foot if middle[2] < 6.7 and abs(middle[0] - kerb) < 0.01 else concrete()).solid
    # The wall's upper band stands 0.15 m out over the beam, with its shadow line at 6.85 m.
    end = CUT + 0.03  # clear of the plane where the walls' own ends lie
    bands = (
        (rect((edge - 0.05, DECK_OUT), DECK_V, 0), WALL_TOP),
        ([(DECK_IN[0], DECK_V[0]), (end, DECK_V[0]), (end, s1), (a1, s1), (a1, w0 - 0.02), (DECK_IN[0], w0 - 0.02)], END_WALL_TOP),
        ([(DECK_IN[1], y - 0.03), (b1, y - 0.03), (b1, n1), (end, n1), (end, DECK_V[1]), (DECK_IN[1], DECK_V[1])], END_WALL_TOP),
    )
    for outline, z in bands:
        yield extrude("deck band", outline, BEAM_STEP, z, "concrete", uv=lambda p, middle, way: concrete()[1](p), swatch=SWATCH)


def build_under_deck(_side):
    """Columns, and the dark floor that hides the satellite picture's own roofs in the shade."""
    for u in DECK_COLUMNS:
        for v in np.linspace(*COLUMN_V, 12):
            yield rod("deck column", u, v, COLUMN_R, [FLOOR - 0.06, 1.40, 5.80], "concrete")
    y, (p, q), w = BLOCK_V[1] + 0.05, (LOWER_V[0] + 0.2, LOWER_V[1] - 0.2), GLASS_V + 0.07
    edge, s, n = DECK_OUT - 0.3, DECK_V[0] + 0.4, DECK_V[1] - 0.4
    outline = [(49.2, s), (edge, s), (edge, p), (FLOOR_OUT, p), (FLOOR_OUT, q)]
    outline += [(edge, q), (edge, n), (50.9, n), (50.9, y), *BESIDE_DECK, (BESIDE_DECK[-1][0], w), (49.2, w)]
    fall = lambda u, v: FLOOR - FLOOR_FALL * (u - CORNER) / (FLOOR_OUT - CORNER)
    dark = paint("dark_gap", shade=0.7)
    yield Plan("floor under the deck", [(outline, fall, dark, ())], [(outline, level(SINK["floor"]), dark, ())], lambda middle, way: dark).solid


def canopy_top(u):
    return along_line(CANOPY, u)


def canopy_under(u):
    valley, tip = CANOPY_THICK
    return canopy_top(u) - along_line([(CANOPY[0][0], tip), (VALLEY, valley), (CANOPY[-1][0], tip)], u)


def bent_normal(line, height, crease=None):
    """Smooth normals over a profile that is given as points, with a sharp fold at the crease."""
    xs = [p[0] for p in line]

    def normal_in(cell):
        def normal(p):
            i = min(range(len(xs)), key=lambda k: abs(xs[k] - p[0]))
            j, k = max(i - 1, 0), min(i + 1, len(xs) - 1)
            if crease is not None and abs(xs[i] - crease) < 1e-6:
                j, k = (i, i + 1) if cell[0] > crease - 1e-6 else (i - 1, i)
            slope = (height(xs[k]) - height(xs[j])) / (xs[k] - xs[j])
            return normalised([-slope, 0, 1])

        return normal

    return normal_in


def build_canopies(_side):
    """The folded roofs over the footway, with ribs and one row of posts, and the low ones over the outer kerb."""
    over, below = bent_normal(CANOPY, canopy_top, VALLEY), bent_normal(CANOPY, canopy_under, VALLEY)

    def look(part, u, v):
        if part == "top":
            return paint("roof_metal", seams, over(u))
        if part == "under":
            return paint("canopy_soffit", normal=lambda p, n=below(u): -n(p))
        return paint("white_panel")

    stations = [p[0] for p in CANOPY]
    rib_line = [CANOPY[0][0] + 0.7, 50, VALLEY, 54.5, 57, CANOPY[-1][0] - 0.7]  # the dusk photo shows them end short of the tips
    steel = lambda *_: paint("steel")
    for ends, ribs in zip(CANOPY_V, CANOPY_RIBS):
        yield slab("canopy", stations, canopy_top, canopy_under, list(ends), look)
        for v in ribs:
            v = min(max(v, ends[0] + 0.105), ends[1] - 0.105)
            # Its top is a groove inside the skin: a level one would lie hidden close behind the canopy's end.
            section = ((-0.075, -0.30), (0.075, -0.30), (0.075, 0.09), (0, -0.03), (-0.075, 0.09))
            yield rings("canopy rib", [[(u, v + x, canopy_under(u) + z) for x, z in section] for u in rib_line], steel)
    for v in CANOPY_POSTS:
        yield rod("canopy post", VALLEY, v, 0.25, [FOOTWAY - 0.05, canopy_under(VALLEY) + 0.05], "white_panel", 10)

    top, under = (lambda u: along_line(LOWER, u)), (lambda u: along_line(LOWER, u) - LOWER_THICK)
    smooth = bent_normal(LOWER, top)

    def low_look(part, u, v):
        if part == "top":
            return paint("roof_metal", seams, smooth(u))
        return paint("deck_soffit", normal=lambda p, n=smooth(u): -n(p)) if part == "under" else paint("white_panel")

    yield slab("lower canopy", [p[0] + SEAM * (p[0] == LOWER[0][0]) for p in LOWER], top, under, list(LOWER_V), low_look)
    for v in LOWER_POSTS:
        yield rod("lower canopy post", 76.0, v, 0.15, [FLOOR - 0.06, 1.40, under(76.0) + 0.05], "steel", 8)


# ================================================================ east footbridge
def bridge_roof(u):
    (u0, z0), (u1, z1) = BRIDGE_ROOF
    return z0 + (z1 - z0) * (u - u0) / (u1 - u0)


def build_bridge():
    """The glazed footbridge to Garage 1 and the plain stair tower it ends in."""
    (v0, v1), (low, high) = BRIDGE_V, BRIDGE_GLASS
    last = 117.5
    lines = [last - 2 * BAY * k for k in range(12)][::-1]
    stations = [BRIDGE_U[0], *lines, BRIDGE_U[1]]

    def section(u):
        z = bridge_roof(u or 48.0)
        half = [(v0, BRIDGE_FOOT), (v0, low), (v0, high), (v0, z + BRIDGE_RIM), (v0 + 0.25, z + BRIDGE_RIM), (v0 + 0.65, z)]
        whole = [*half, *((v0 + v1 - v, h) for v, h in half[::-1])]
        return [(side_wall(h) - 0.05 if u is None else u, v, h) for v, h in whole]  # its first end follows the leaning wall

    def look(k, side):
        if side is None:
            return paint("white_panel")
        if side in (1, 9):
            end = next((x for x in lines if x > stations[k] + 1e-6), last + 2 * BAY)
            return pane(end - 2 * BAY, end, 0, 0.5, lambda p: p[2] + 0.075)
        if side in (0, 2, 8, 10):
            return paint("white_panel", lambda p, foot={0: BRIDGE_FOOT, 2: high, 8: high, 10: BRIDGE_FOOT}[side]: ((p[0] - last) / PANEL[0], (0.3 + p[2] - foot) / PANEL[1]))  # fmt: skip
        return paint("white_panel", shade=0.80) if side == 11 else paint("flat_white")

    yield rings("footbridge", [section(u) for u in (None, *stations[1:])], look)
    u, across, radius = BRIDGE_COLUMNS
    for v in across:
        yield rod("footbridge column", u, v, radius, [SKIRT, 0.0, 0.15, 0.30, 1.40, BRIDGE_FOOT + 0.05], "concrete")

    def stair_look(k, side):
        if side is None:
            return paint("flat_white")
        ground = lambda p: ground_shade(p[2])
        if k < 4:
            return (*concrete()[:3], ground)
        return white(outward(side)) if k == 4 else paint("flat_white", shade=0.9 if k == 6 else 1.0)

    inner = lambda d: ((STAIR_U[0] + d, STAIR_U[1] - d), (STAIR_V[0] + d, STAIR_V[1] - d))
    loops = [rect(STAIR_U, STAIR_V, z) for z in (SKIRT, 0.0, 0.15, 0.30, 1.40, STAIR_RIM)]
    loops += [rect(*inner(0.35), STAIR_RIM), rect(*inner(0.65), STAIR_ROOF), rect(*inner(3.0), STAIR_ROOF - 0.05)]
    yield rings("stair tower", loops, stair_look)


# ================================================================ images and materials
def stripe(where, middle, wide, soft):
    """How much of a line, as wide as given at half strength, covers each place, 0 to 1."""
    return np.clip((wide / 2 + soft / 2 - np.abs(where - middle)) / soft, 0, 1)


def draw_panes(z, bars, level):
    """Upright run of panes between level bars: how far up its pane each height is, how much of a bar, and the light at night."""
    soft = GLASS_HIGH / len(z)
    edges = np.array(sorted(bars))
    k = np.clip(np.searchsorted(edges, z) - 1, 0, len(edges) - 2)
    part = np.clip((z - edges[k]) / (edges[k + 1] - edges[k]), 0, 1)
    bar = np.max([stripe(z, b, 0.06, soft) for b in edges], axis=0)
    return k, part, bar, np.array([level(h) for h in z]) * (0.65 + 0.35 * part)[:, None]


def hall_light(z):
    """The one dusk photo's order: the hall between the grey band and the blades is brightest, then the ground floor."""
    if z < BAND[0]:
        return 0.55 * NEUTRAL
    if z < BAND[1]:
        return 0.35 * WARM  # the window bands' own place
    return 0.75 * NEUTRAL if z < 9.3 else 0.40 * WARM if z < 19 else 0.45 * WARM


def cool_light(z):
    return 0.55 * NEUTRAL if z < SPINE_FOOT[1] else 0.40 * COOL if z < UNLIT[0] else 0.0 * COOL


def draw_glass():
    """Four bays by 24 m: two of the halls at their own height, and two that hold the cool parts and the spine's ground floor."""
    width, height = 1024, 2048
    z, x = (np.arange(height) + 0.5) * GLASS_HIGH / height, (np.arange(width) + 0.5) * PAIR / width
    colour, light = np.zeros((height, width, 3)), np.zeros((height, width, 3))
    unlit = [UNLIT[0] + b / BAND[0] * (UNLIT[1] - UNLIT[0]) for b in (0, FRONT_BARS[0], BAND[0])]
    halls = [0, *FRONT_BARS, *WINDOW_BAND, GLASS_HIGH]
    cool = [0, 1.2, 3.05, 4.9, *NORTH_BARS, *(b - BLOCK_BAND + BLOCK_BAND_AT[0] for b in BLOCK_BARS), *unlit]
    sill, head, frame = rgb("#1E3034"), rgb("#2A3338"), rgb("#7F858A")
    soft = PAIR / width
    for bay in range(4):
        part = slice(width * bay // 4, width * (bay + 1) // 4)
        k, up, bar, glow = draw_panes(z, halls if bay < 2 else cool, hall_light if bay < 2 else cool_light)
        tone = 1 + 0.12 * (pane_rng.random(len(halls) + len(cool)) - 0.5)  # up to 3 L* from pane to pane
        face = (sill + (head - sill) * up[:, None]) * tone[k][:, None]
        colour[:, part] = blend(face, frame, bar)[:, None]
        light[:, part] = (glow * (1 - bar[:, None]))[:, None]
    # The spine's ground floor has one tone from its middle to its outer post: the edge between two bays would show inside a pane.
    outer = 2 * BAY + SPINE_FOOT_IN + 3 * SPINE_GRID[0]
    colour[np.ix_(z < SPINE_FOOT[1], (x > 3 * BAY) & (x < outer))] = colour[z < SPINE_FOOT[1], width // 2][:, None]
    post = np.max([stripe(x, BAY * k, POST[0], soft) for k in range(5)], axis=0)[None, :] * np.ones((height, 1))
    post[np.ix_(z < SPINE_FOOT[1], x > 2 * BAY)] = 0
    post = np.maximum(post, draw_doors(z, x, soft))
    colour, light = blend(colour, frame, post), light * (1 - post[..., None])
    light = (light[0::2, 0::2] + light[1::2, 0::2] + light[0::2, 1::2] + light[1::2, 1::2]) / 4
    return colour, to_srgb(light)


def draw_doors(z, x, soft):
    """The spine's ground floor from its middle out: three pairs of doors, 2.2 m high, a post at 1.54 m over them and one at 4.62 m beside them."""
    u = np.abs(x - 2 * BAY - SPINE_FOOT_IN)
    wide, high = 3.1, 2.2
    leaf = wide / 3
    here = (x[None, :] > 2 * BAY) & (z[:, None] < SPINE_FOOT[1])
    over, beside = (stripe(u, SPINE_GRID[0] * k, POST[0], soft)[None, :] for k in (1, 3))
    posts = np.maximum(over * (z[:, None] > high), beside)
    leaves = np.max([stripe(u, leaf * k, 0.07 if k % 2 == 0 else 0.12, soft) for k in range(4)], axis=0)[None, :] * (z[:, None] < high)
    lintel = stripe(z, high, 0.12, soft)[:, None] * (u[None, :] < wide)
    return np.maximum(np.maximum(posts, leaves), lintel) * here


def draw_panels():
    """White panels, 3.083 by 1.87 m. The tile wraps both ways."""
    size = 1024
    face = blank(size, size, rgb(WHITE))
    edge = [round(size * k / 6) for k in range(7)]
    for i in range(4):
        for a, b in pairwise(edge):
            face[a:b, size * i // 4 : size * (i + 1) // 4] *= 1 - 0.012 * pane_rng.random()

    def joints(count, metres):
        soft = 1.2
        half = max(0.03 / 2 * size / metres - soft / 2, 0)
        return np.max([line(size, size * i / count, half, soft) for i in range(count)], axis=0)

    joint = np.maximum(joints(4, PANEL[0])[None, :], joints(6, PANEL[1])[:, None])
    return blend(face, rgb(WHITE) * 0.92, joint)


def draw_seams():
    """Raised seams every 0.5 m, 4 cm wide and soft, at 0.4 of their full slope."""
    size, count = 512, 8
    seam = np.max([line(size, size * (k + 0.5) / count, 1.5, 3.0) for k in range(count)], axis=0)
    return textures.normal_map(np.ones((size, 1)) * 0.4 * 0.02 * seam[None, :], SEAMS, SEAMS)


def draw_spine_grid():
    """Four bars across and four along, every second one along twice as wide."""
    size = 512
    across, along = 4 * SPINE_GRID[0], 4 * SPINE_GRID[1]
    half = lambda wide, metres: max(wide / 2 * size / metres - 0.5, 0)
    bars_u = np.max([line(size, size * k / 4, half(0.06, across), 1.0) for k in range(4)], axis=0)
    bars_v = np.max([line(size, size * k / 4, half(0.12 if k % 2 else 0.06, along), 1.0) for k in range(4)], axis=0)
    return blend(blank(size, size, rgb("#243236")), rgb("#8E9A97"), np.maximum(bars_u[None, :], bars_v[:, None]))


def draw_deck():
    """Concrete with a joint every 6 m and soft differences of 2 L*. It has the lane lines' colour: everything else is tinted down."""
    size = 512
    places = 2 * np.pi * (np.arange(size) + 0.5) / size
    soft = np.zeros((size, size))
    for _ in range(14):
        m, n = pane_rng.integers(1, 6, 2) * pane_rng.choice([-1, 1], 2)
        soft += np.cos(m * places[None, :] + n * places[:, None] + 2 * np.pi * pane_rng.random())
    soft *= 0.5 / np.abs(soft).max()
    face = to_srgb(to_linear(rgb(LANE_COLOUR)) * (0.975 + 0.05 * soft)[..., None])
    joint = np.max([line(size, size * k / 2, 0.2, 1.2) for k in range(2)], axis=0)
    return blend(face, rgb(LANE_COLOUR) * 0.92, np.maximum(joint[None, :], joint[:, None]))


MATERIALS = ("roof_metal", "white_panel", "flat_white", "louvre", "spandrel", "wall_glass", "spine_glass", "concrete", "steel", "dark_gap", "canopy_soffit", "deck_soffit")  # fmt: skip
NO_IMAGE = ("flat_white", "louvre", "spandrel", "steel", "dark_gap", "canopy_soffit", "deck_soffit")


def make_materials():
    glass, glow = draw_glass()
    image, make = textures.image, textures.material
    made = {
        "roof_metal": make("roof_metal", "#C3C5C6", 0.90, normal=image("roof_seams", draw_seams(), data=True)),
        "white_panel": make("white_panel", roughness=0.50, base=image("panels", draw_panels())),
        "flat_white": make("flat_white", "#EBEBE8", 0.90),
        "louvre": make("louvre", "#B4B0A6", 0.55),
        "spandrel": make("spandrel", "#8F9498", 0.50),
        "wall_glass": make("wall_glass", roughness=0.15, base=image("glass", glass), glow_image=image("glass_glow", glow), reflection=5.5),
        "spine_glass": make("spine_glass", roughness=0.20, base=image("spine_grid", draw_spine_grid()), glow=(0.080, 0.072, 0.064), reflection=5.5),
        "concrete": make("concrete", roughness=0.88, base=image("deck", draw_deck())),
        "steel": make("steel", "#7F858A", 0.55),
        "dark_gap": make("dark_gap", "#3A3C3E", 0.90),
        "canopy_soffit": make("canopy_soffit", "#D9DAD8", 0.60, glow=(0.700, 0.588, 0.448)),
        "deck_soffit": make("deck_soffit", "#C9C5BC", 0.88, glow=(0.500, 0.350, 0.200)),
    }
    assert tuple(made) == MATERIALS
    return made


def finished(solid):
    """Gives the concrete its own colour under the deck image, whose colour is the lane lines'."""
    for i, (ids, material, uvs, normals, shades) in enumerate(solid.triangles):
        if material == "concrete":
            solid.triangles[i] = (ids, material, uvs, normals, [s * CONCRETE_TINT for s in shades])
        elif material == "lane":
            solid.triangles[i] = (ids, "concrete", uvs, normals, shades)
    return solid


def shapes():
    """Every closed shape of the model."""
    for build in (build_strips, build_front_roof):
        yield from both_sides(build)
    yield from both_sides(lambda side: [build_hall(side)])
    yield from build_spine()
    for build in (build_front, build_side_wall, build_ledge, build_deck, build_under_deck, build_canopies):
        yield from both_sides(build)
    for build in (build_link, build_block, build_station, build_docks):
        yield from build()
    if EAST_BRIDGE:
        yield from build_bridge()


def build():
    solids = [finished(solid) for solid in shapes()]
    totals = {}
    for solid in solids:
        totals[solid.name] = totals.get(solid.name, 0) + len(solid.triangles)
    for name, count in totals.items():
        print("PART", name, count, "triangles")
    return to_object("ksmf_terminal_b", solids, make_materials())


# ================================================================ measuring
# Level faces that end inside a wall on purpose. None of them has an edge that touches the outside of a wall.
LEVELS_LEFT = [
    ("dark_gap", 21.8, 25.6),  # the lids of the halls, 0.05 m inside the strips over them
    ("white_panel", 21.6, 27.9),  # the undersides of strips, gutters and spine roof where they run on over the walls
    ("concrete", 6.84, 6.86),  # the foot of the band round the deck, open below
    ("flat_white", 23.4, 23.5),  # the block's roof deck under the low box
    ("white_panel", 4.1, 4.6),  # the undersides of the dock roofs over their walls
    ("dark_gap", 0.2, 0.31),  # the floor under the deck, 0.04 m inside the walls it meets
    ("canopy_soffit", 11.0, 11.7),  # the underside behind the canopies' end ribs, which hang below it
    ("deck_soffit", 5.39, 5.41),  # where the pier stands through the deck
    ("concrete", 6.69, 6.71),  # the footway in the corner between hall and ledge
    ("concrete", 7.49, 7.50),  # the short wall beside the hall where the pier stands on it
]


def measure_terminal(path, out):
    model, report = glb.Glb(path), measure.Report()
    measure.standard(report, model, triangles=150000)
    report.near("images", len(model.images), 6, 0)
    report.near("largest image side, px", max((max(s) for s in model.images), default=0), 2048, 0)
    report.near("materials", len(model.materials), 12, 0)
    corners = model.corners.reshape(-1, 3)
    east = STAIR_U[1] if EAST_BRIDGE else LOWER[-1][0]
    for axis, name, low, high in ((0, "u", -78.6, east), (1, "v", -65.0, 102.6), (2, "height", -5.0, 28.24)):
        report.size(f"bounding box, least {name}, m", corners[:, axis].min(), low)
        report.size(f"bounding box, most {name}, m", corners[:, axis].max(), high)
    probe = measure.Probe(model)
    measure_roofs(report, probe)
    measure_front(report, probe)
    measure_behind(report, probe)
    measure_kerbs(report, model, probe)
    measure_joints(report, model, probe)
    measure_night(report, model)
    measure.hidden_levels(report, model, LEVELS_LEFT)
    report.write(out)
    return report


def height_at(probe, u, v, start=80.0):
    hit = probe.hit((u, v, start), (0, 0, -1))
    return hit[0][2] if hit else -99.0


def measure_roofs(report, probe):
    """Tests 4 to 9: the strips, the front roof and the spine."""
    for kind, rows, wanted in (
        ("high", (-20, 13), (25.57, 26.55, 25.46, 23.88)),
        ("low", (-35, -4, 32), (23.12, 23.85, 22.49, 20.74)),
    ):
        for v in rows:
            for u, target in zip((12, 25.6, 40, 48), wanted):
                for side in (-1, 1):
                    report.near(f"{kind} strip at u {side * u}, v {v}, m", height_at(probe, side * u, v), target, 0.10)
    for side in (-1, 1):
        report.near(f"high strip past the fold, side {side}, m", height_at(probe, side * 51.5, -20), 22.86, 0.10)
        report.near(f"low strip past the fold, side {side}, m", height_at(probe, side * 51.5, -4), 19.65, 0.10)
        report.near(f"front roof's skin, side {side}, m", height_at(probe, side * 24.1, -43.2), 23.78, 0.10)
        report.near(f"front roof's rim, side {side}, m", height_at(probe, side * 24.1, -47.3), 24.18, 0.10)
        report.near(f"spine at u {side * 6.5}, m", height_at(probe, side * 6.5, 0.3), 27.75, 0.10)
        report.near(f"spine at u {side * 9.3}, m", height_at(probe, side * 9.3, 0.3), 27.23, 0.10)
        along = np.arange(-38, 40, 0.01)
        roof = np.array([height_at(probe, side * 25, v) for v in along])
        steps = along[1:][np.abs(np.diff(roof)) > 1]
        report.near(f"steps between strips, side {side}", len(steps), 4, 0)
        for seen, wanted in zip(steps, (-31.2, -10.75, 2.95, 23.35)):
            report.near(f"step between strips, side {side}, v", seen, wanted, 0.10)
    report.near("spine in the middle, m", height_at(probe, 0, 0.3), 28.24, 0.10)
    report.at_most("before the spine's front, m", height_at(probe, 0, -43), 0.4)


def runs_of(probe, u, material, heights):
    """The lowest and highest height of each run of a material on an upright line, seen from the south."""
    found, start, last = [], None, None
    for z in heights:
        hit = probe.hit((u, -60, z), (0, 1, 0))
        if hit and hit[1] == material:
            start = z if start is None else start
            last = z
        elif start is not None:
            found.append((start, last))
            start = None
    return found + ([(start, last)] if start is not None else [])


def measure_front(report, probe):
    """Tests 10 to 13: glass, blades, posts and the side wall."""
    north = lambda u, z: probe.hit((u, -60, z), (0, 1, 0))
    for side in (-1, 1):
        for z, wanted in ((2, "wall_glass"), (5.7, "spandrel"), (8, "wall_glass")):
            point, name, _ = north(side * 30, z)
            report.near(f"front at u {side * 30}, height {z}: {name}, wanted {wanted}", int(name == wanted), 1, 0)
            report.near(f"front at u {side * 30}, height {z}, v", point[1], GLASS_V, 0.10)
        report.near(f"front roof's rim met first at u {side * 30}, v", north(side * 30, 23.2)[0][1], -47.6, 0.10)
        blades = runs_of(probe, side * 21, "louvre", np.arange(9, 19.2, 0.02))
        measure_blades(report, f"hall blades, side {side}", blades, WING_BLADES)
        posts = [north(side * u, 8.6)[1] == "steel" for u in np.arange(6.5, 46, 0.02)]
        places = [6.5 + 0.02 * i for i in range(1, len(posts)) if posts[i] and not posts[i - 1]]
        report.near(f"posts, side {side}", len(places), 13, 0)
        report.near(f"first post, side {side}, |u|", places[0] + POST[0] / 2, 7.70, 0.10)
        report.near(f"last post, side {side}, |u|", places[-1] + POST[0] / 2, 44.70, 0.10)
        for z, v, wanted in ((3, -38.3, 46.2), (12, -39.2, 47.1), (19.8, -20, 48.4)):
            start = 48.5 if z < 5 else 60
            point = probe.hit((side * start, v, z), (-side, 0, 0))[0]
            report.near(f"side wall at height {z}, side {side}, |u|", abs(point[0]), wanted, 0.10)
    measure_blades(report, "spine blades", runs_of(probe, 0, "louvre", np.arange(7.2, 27.4, 0.02)), SPINE_BLADES)


def measure_blades(report, name, blades, count):
    report.near(f"{name}, runs", len(blades), count, 0)
    if len(blades) > 1:
        starts, high = np.diff([b[0] for b in blades]), [b[1] - b[0] + 0.02 for b in blades]
        report.near(f"{name}, pitch farthest from 0.92 m", float(starts[np.abs(starts - BLADE_PITCH).argmax()]), BLADE_PITCH, 0.041)
        report.at_least(f"{name}, lowest height seen, m", min(high), 0.60 - 0.021)
        report.at_most(f"{name}, highest height seen, m", max(high), 0.72 + 0.021)


def measure_behind(report, probe):
    """Test 14: link, block and station."""
    for name, u, v, wanted in (
        ("link roof", 30, 44, 18.85), ("link roof, west", -30, 44, 18.85), ("ledge outside the link", 46, 44, 10.5), ("block's deck", 20, 50, 23.5),
        ("block's shelf", 20, 48.1, 24.1), ("block's rim", 20, 47.2, 25.55), ("block's rim, east", 52.5, 58, 25.55), ("station roof", 0.02, 85, 23.2),
        ("station's rim", 14.0, 85, 23.45), ("skylight box", 4.2, 89, 24.05), ("low box", -15, 50.5, 24.6),
        ("dock roof", 30, 67.8, 5.05), ("outer dock roof", 40, 77, 4.80),
    ):  # fmt: skip
        report.near(f"{name} at u {u}, v {v}, m", height_at(probe, u, v), wanted, 0.10)


def measure_kerbs(report, model, probe):
    """Tests 15 to 17: canopies, decks and the footbridge."""
    down = lambda u, v, start: height_at(probe, u, v, start)
    for side in (-1, 1):
        report.near(f"canopy's valley, side {side}, m", down(side * 52.8, -20, 16), 10.90, 0.10)
        report.near(f"canopy's outer tip, side {side}, m", down(side * 58.9, -20, 16), 11.82, 0.10)
        report.near(f"lower canopy, side {side}, m", down(side * 77, 0, 40), 5.55, 0.10)
        report.near(f"footway, side {side}, m", down(side * 55, 0, 10), 6.70, 0.10)
        report.near(f"road, side {side}, m", down(side * 65, 0, 10), 6.36, 0.10)
        report.near(f"deck wall, side {side}, m", down(side * 72.0, 0, 10), 7.40, 0.10)
        report.near(f"deck's end wall, side {side}, m", down(side * 55, -64.75, 10), 7.50, 0.10)
        report.near(f"underside of the deck, side {side}, m", probe.hit((side * 60, 0.5, 3), (0, 0, 1))[0][2], 5.40, 0.10)
        for v, out, wanted in ((-90, 1, -65.0), (110, -1, 74.5)):
            for u in (55, 68):
                report.near(f"deck's end at u {side * u}, v", probe.hit((side * u, v, 6.0 if u > 60 else 7.0), (0, out, 0))[0][1], wanted, 0.10)
    crossed = [
        probe.hit((-79, v, z), (1, 0, 0), 29) for v in np.arange(31.15, 37.75, 0.5) for z in np.arange(8, 16.1, 0.5)
    ]
    report.near("met in the west canopy's gap", sum(hit is not None for hit in crossed), 0, 0)
    marks = [t for t in np.flatnonzero(model.material == model.material_named("concrete")) if model.colours[t].min() > 0.99]
    lanes = np.abs(model.corners[marks].reshape(-1, 3)[:, 0])
    report.near("lane lines, farthest from 63.4 or 67.4", float(np.minimum(abs(lanes - 63.4), abs(lanes - 67.4)).max()), 0.075, 0.01)
    if EAST_BRIDGE:
        report.near("bridge roof at u 56, m", down(56, 34.5, 80), 17.60, 0.10)
        report.near("bridge roof at u 117, m", down(117, 34.5, 80), 17.20, 0.10)
        report.near("bridge's underside, m", probe.hit((80, 34.5, 8), (0, 0, 1))[0][2], 12.3, 0.10)
        seen = {z: probe.hit((81, 20, z), (0, 1, 0))[1] for z in (13.2, 13.4, 16.7, 16.9)}
        report.near(f"bridge's glass from 13.3 to 16.8 m: {seen}", int(list(seen.values()) == ["white_panel", "wall_glass", "wall_glass", "white_panel"]), 1, 0)  # fmt: skip
        report.near("stair tower's rim, m", down(118.2, 40, 80), 20.5, 0.10)


def measure_joints(report, model, probe):
    """Tests 18 to 20: the closed joints, faces in one plane, and the blade over the canopy."""
    names = {probe.hit((-90, 34.5, z), (1, 0, 0))[1] for z in np.arange(12.5, 17.61, 0.1)}
    report.near(f"west joint: {sorted(names)}, wanted louvre", int(names == {"louvre"}), 1, 0)
    met = [probe.hit((u, 90, z), (0, -1, 0)) for u in np.arange(-49.9, -14.5, 0.4) for z in np.arange(1.45, 22.8, 0.4)]
    depth = [hit[0][1] for hit in met]
    report.at_most("north wall west of the station, largest step, m", float(np.ptp(depth)), 0.02)
    report.near("north wall west of the station, v", float(np.mean(depth)), 66.0, 0.02)
    report.near("north wall west of the station, openings", sum(hit[1] == "dark_gap" for hit in met), 0, 0)

    p = model.corners
    size = np.ptp(p, axis=1).max(1)
    close = [(t, j) for t, j in measure.flicker(model, measure.shells(model), 0.0495) if size[t] > 20]
    report.near("face pairs closer than 0.05 m in one plane, on faces over 20 m", len(close), 0, 0)
    if close:
        report.note("where wide faces lie too close, first ten", [np.round(p[t].mean(0), 2).tolist() for t, _ in close[:10]])

    of = lambda name: p[model.material == model.material_named(name)]
    roof, blades = of("roof_metal"), of("louvre").reshape(-1, 3)
    canopy = np.concatenate([roof[(roof[:, :, 2].max(1) < 11.9) & (roof[:, :, 2].min(1) > 10)], of("canopy_soffit")])
    canopy = canopy[canopy[:, :, 0].max(1) < 0]
    tree = measure.BVHTree.FromPolygons(canopy.reshape(-1, 3).tolist(), np.arange(3 * len(canopy)).reshape(-1, 3).tolist())
    panel = (blades[:, 1] > JOINT_V[0] - 0.01) & (blades[:, 1] < JOINT_V[1] + 0.01)  # the closed joint, in the blades' colour
    lowest = np.unique(blades[(blades[:, 0] < -47) & (blades[:, 2] < 12.7) & ~panel].round(4), axis=0)
    gaps = [tree.find_nearest((u, v, z))[3] for u, _, z in lowest for v in np.arange(-38.5, 30.9, 0.5)]
    report.at_least("lowest west blade to the canopy, m", min(gaps), 0.10)
    under = min(z for u, _, z in lowest) - max(canopy[:, :, 2].max(), 0)
    report.at_least("lowest west blade over the canopy's tip, in height, m", float(under), 0.10)


def measure_night(report, model):
    """Test 21: what may glow, and no red anywhere."""
    for made in model.materials:
        glows = "emissiveTexture" in made or any(made.get("emissiveFactor", (0, 0, 0)))
        if made["name"] in ("roof_metal", "white_panel", "flat_white", "louvre", "spandrel", "steel", "concrete", "dark_gap"):
            report.near(f"{made['name']}: glows", int(glows), 0, 0)
        else:
            report.near(f"{made['name']}: glows", int(glows), 1, 0)
    red = 0
    normal = {model.json["textures"][m["normalTexture"]["index"]]["source"] for m in model.materials if "normalTexture" in m}
    for i in range(len(model.images)):
        if i not in normal:
            a, b = lab(model.picture(i))[1:]
            hue = np.degrees(np.arctan2(b, a)) % 360
            red += int(((np.hypot(a, b) > 10) & ((hue > 340) | (hue < 20))).sum())
    report.near("red pixels in the images", red, 0, 0)
    for name, factor in (("wall_glass", 5.5), ("spine_glass", 5.5)):
        shine = model.materials[model.material_named(name)].get("extensions", {}).get("KHR_materials_specular", {})
        found = shine.get("specularFactor", 1) * min(shine.get("specularColorFactor", [1, 1, 1]))
        report.near(f"{name}: reflection", found, factor, 0.01)


def lab(srgb):
    """CIE L*, a* and b* of sRGB colours."""
    xyz = to_linear(srgb) @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / (0.95047, 1, 1.08883)
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return 116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])


# ================================================================ stills
def sun(bearing, high):
    return views.turn_of(bearing, AXIS), high


MORNING, SOUTHWEST = sun(150, 38), sun(225, 40)
CAB, LENS = {"eye": (42.35, -125.93, 39.1), "target": (0, 0, 16), "size": (1920, 1080), "exposure": -0.7}, {"exposure": -0.7}
DUSK = {**views.photo((-38.02, -121.68, 1.32), 68.26, 0.03, 0.10, 895, (1448, 814)), "shift": (-0.0218, 0.1403)}
FROM_SW = views.photo((-191.55, -302.53, 20.15), 25.70, 1.40, -0.80, 3818, (3704, 2083), crop=(0, 1060, 640, 1400))
FROM_SSW = views.photo((-89.75, -252.55, 31.15), 107.80, -16.50, -1.92, 3818, (3840, 2160), crop=(3200, 0, 3840, 480))
FIELD = {f"{d}_{h}": {"eye": tuple(views.at(215, d, h, AXIS)), "target": (0, 0, 14), "size": (1920, 700)} for d in (300, 1000) for h in (5, 40)}  # fmt: skip
VIEWS = {
    "tb_1_front": {**DUSK, "light": SOUTHWEST, **LENS},
    "tb_1_outline": {**DUSK, "silhouette": True},
    "tb_1_night": {**DUSK, "night": True},
    "tb_2_southwest": {**FROM_SW, "light": MORNING, **LENS},
    "tb_2_outline": {**FROM_SW, "silhouette": True},
    "tb_3_above": {**FROM_SSW, "light": MORNING, **LENS},
    "tb_4_cab": {**CAB, "light": MORNING},
    "tb_4_zoom": {**CAB, "view": 15, "light": MORNING},
    "tb_4_deck": {**CAB, "target": (60, -50, 6), "light": MORNING},
    "tb_4_night": {**CAB, "night": True, "exposure": 0},
    "tb_4_zoom_night": {**CAB, "view": 15, "night": True, "exposure": 0},
    "tb_5_plan": {"eye": (20, 18, 400), "yaw": 90, "pitch": -90, "flat": 260, "size": (1600, 1200), "light": sun(180, 60), **LENS},
    "tb_6_below": {"eye": (30, -70, 1.6), "target": (30, -43, 23), "view": 70, "size": (1400, 900), "light": MORNING, "exposure": 0.3},
    "tb_7_west_kerb": {"eye": (-95, -80, 9), "target": (-55, -10, 9), "size": (1600, 900), "light": SOUTHWEST, **LENS},
    "tb_8_north": {"eye": (-70, 170, 30), "target": (0, 66, 12), "size": (1600, 900), "light": sun(290, 25), **LENS},
    "tb_8_northeast": {"eye": (110, 150, 28), "target": (30, 60, 10), "size": (1600, 900), "light": sun(70, 30), **LENS},
    "tb_9_from_170": {"eye": tuple(views.at(170, 3000, 10, AXIS)), "target": (0, 0, 14), "view": 5, "size": (1600, 400), "silhouette": True},
    "tb_9_from_260": {"eye": tuple(views.at(260, 3000, 10, AXIS)), "target": (0, 0, 14), "view": 5, "size": (1600, 400), "silhouette": True},
    "tb_10_300_low": {**FIELD["300_5"], "view": 40, "light": SOUTHWEST, **LENS},
    "tb_10_300_high": {**FIELD["300_40"], "view": 40, "light": SOUTHWEST, **LENS},
    "tb_10_1000_high": {**FIELD["1000_40"], "view": 15, "light": SOUTHWEST, **LENS},
    "tb_11_card": {"eye": (-90, -270, 50), "target": (5, -60, 14), "view": 50, "size": (1280, 720), "light": SOUTHWEST, **LENS},
    "tb_12_corner": {"eye": (62, -75, 14), "target": (47, -40, 15), "view": 55, "size": (1400, 900), "light": MORNING, **LENS},
    "tb_12_spine": {"eye": (-4, -75, 22), "target": (0, -40, 21), "view": 45, "size": (1400, 900), "light": MORNING, **LENS},
    "tb_12_kerb": {"eye": (62, -62, 10), "target": (57, -40, 6.6), "view": 30, "size": (1400, 900), "light": MORNING, **LENS},
    "tb_12_bridge": {"eye": (66, 5, 16), "target": (48, 32, 18), "view": 35, "size": (1400, 900), "light": MORNING, **LENS},
    "tb_12_eaves": {"eye": (70, -36, 24), "target": (49, -28, 21), "view": 50, "size": (1400, 900), "light": MORNING, **LENS},
    "tb_12_under": {"eye": (90, -80, 3), "target": (60, -45, 5), "view": 60, "size": (1400, 900), "light": MORNING, "exposure": 0.2},
}


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    views.ground()
    views.block("garage 1", [(123, -35), (190, -35), (190, 60), (123, 60)], 18)
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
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
    report = measure_terminal(path, out / "terminal-b_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KSMF", "KSMF", path, ENTRY, version=VERSION)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
