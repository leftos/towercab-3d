"""KSJC Terminal B: the hall, its long concourse, the link to the international building and the interim gates.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksjc/terminal_b.py --out .tmp/scenery/ksjc

    --out DIR      where the GLB, terminal-b_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --no-build     measure and render the GLB already in --out
    --views a,b    also render these stills, or "all"
    --samples N    render quality: few while shaping, 96 for stills that are judged

Every size is from docs/modelling/briefs/ksjc-terminal-b.md, which gives its source. The script works in the brief's own
frame: u along the building (bearing 138.85), v toward the street with 0 on the roof's ridge, and h, the height above
the apron without the site's climb. climbed() turns finished shapes into the model's axes, and nothing else does.

Every part is a closed shape that sinks into its neighbours or stops a seam short of them. The GLB is then read back
from disk and measured against the brief's gates.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, box, ground_shade, inset, inside, normalised, relief, to_object
from common.textures import blank, blend, line, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 138.85  # bearing of +X
ENTRY = {
    "id": "terminal-b",
    "modelFile": "terminal-b.glb",
    "scale": 1,
    "position": {"lat": 37.3657315, "lon": -121.9259947, "height": 0, "rotation": AXIS},
    "replaces": ["way/95002414"],
}
VERSION = "1.1.0"
CLIMB = 0.00305  # the site rises toward the south-east, and every roof with it, metres a metre
SHIFT = 40.0  # the origin lies on the apron, this far in front of the ridge
SKIRT = -5.0
SEAM = 0.002  # shapes that stand side by side stay this far apart, so each is measured as its own
INTERIM_GATES = True  # gates 29 to 36: False drops them when they are gone

# ---------------------------------------------------------------- front slope and trough, (v, h) from the lidar
NORTH, HALL_NORTH, SOUTH = -261.0, 100.7, 261.4
LIP = [(-12.4, 11.90), (-12.0, 12.40), (-11.6, 12.90), (-11.0, 13.39)]
SLOPE = [
    (-11.0, 13.39), (-10, 13.60), (-9, 13.74), (-8, 13.95), (-7, 14.23), (-6, 14.61), (-5, 15.08), (-4, 15.67), (-3, 16.39),
    (-2, 17.25), (-1, 18.31), (-0.7, 18.664), (-0.5, 18.90),
]  # fmt: skip
RIDGE = (0.0, 19.03)
TROUGH = 17.15
BEHIND = [(0.5, 18.87), (1.0, 18.60), (1.5, 18.18), (2.0, 17.72), (3.0, 17.17), (3.2, TROUGH), (7.3, TROUGH), (10.72, TROUGH), (11.2, 14.0)]
GAP_V, GAP_HEAD = -11.2, 11.80
WELLS, WELL_V, WELL_FLOOR = [(-220, -96), (-56, 44)], (3.2, 7.3), 14.0
LEDGE_V, LEDGE_TOP = (7.4, 9.2), 17.95
ROOF_BOXES = [105, 113, 122.5, 151.5, 161.5, 170.5, 179, 211.5, 219.5, 235, 251]  # 2.6 m long, and one of 6 m
ROOF_BOX_V, ROOF_BOX_TOP, LONG_BOX = (5.1, 8.4), 18.7, 228

# ---------------------------------------------------------------- skylights
BAY = 18.29


def bay_line(k):
    return 60.3 + BAY * k


LIGHT_V = (-9.0, -0.7)
TICK_WIDE, TICK_OUT, LONE_TICK = 1.35, 1.6, -258.5
GLAZED, GLAZED_EDGE = [(-6, -2), (8, 10)], 0.85  # first and last glazed bay of each group
TICKS = [
    LONE_TICK,
    *(bay_line(k) + side * TICK_OUT for k in range(-17, 8) for side in (-1, 1)
      if not (-5 <= k <= -2) and (k, side) not in ((-6, 1), (-1, -1), (7, 1))),
]  # fmt: skip
STRIPS = [(u - TICK_WIDE / 2, u + TICK_WIDE / 2) for u in TICKS]
BAYS_OF_GLASS = [(bay_line(k) + GLAZED_EDGE, bay_line(k + 1) - GLAZED_EDGE) for a, b in GLAZED for k in range(a, b + 1)]
PANE_U, PANE_V = 1.5, 1.2

# ---------------------------------------------------------------- low roof, blade and front wall
LOW_ROOF = [(-18.2, 9.97), (-16, 10.05), (-14, 10.20), (GAP_V, 10.33)]
FASCIA_FOOT, SOFFIT_RISE = 9.10, 0.10
BLADE, BLADE_THICK = [(-18.9, 8.05), (-17.1, 8.60)], 0.15
FRONT, GLASS_BACK, FRONT_DEEP = -17.2, 0.2, -10.6  # the wall, how far the ribbon stands behind it, and the shape's hidden back
SILL, TEAL_TOP, HEAD, BURIED = 4.90, 5.30, 9.15, 9.30
UPRIGHTS, UPRIGHT_WIDE = (-49.4, 96.9), 1.2
HALF_BAY, PIER = BAY / 2, 0.8
BAY_FLOOR, BAY_DEPTH, BAY_FALL = 0.30, 1.5, 0.08
OPEN_BAYS = [  # runs of open bays: first and last bay, the run's ends, the head
    ((-14, -1), (-67.4, 59.9), 3.3),
    ((15, 21), (198.5, 260.8), 2.6),
]
LOUVRE, LOUVRE_H = 4.8, (3.45, 3.90)
LOUVRES = [64.87 + HALF_BAY * n for n in range(-13, 13)]
LOW_WINDOWS, LOW_WINDOW_H = [(-213.2, -205.7), (-194.3, -187.6), (-157.2, -151.2), (-111.7, -107.5)], (1.3, 2.6)
DOOR, DOOR_TOP = (181.3, 184.2), 2.6
RIBBON_LIT = 0.85

# ---------------------------------------------------------------- stubs and masts
STUBS = [-243.97, -216.58, -161.73, -116.01, -70.28, -24.52, 30.3, 76.06, 121.74, 167.2, 213.0, 259.0]
STUB_WIDE, STUB_ROOF, STUB_UNDER = 4.2, [(-30.45, 8.75), (-26, 8.52), (-20, 8.70), (-17.15, 8.79)], 4.4
NORTH_STUB_LOWER = 0.5
POST_V, POST_OUT, POST_THICK = -29.0, 1.4, 0.6
LANDING_U, LANDING_V, LANDING_TOP, LANDING_THICK, LANDING_POST = (-3.7, 0.6), (-34.0, -30.40), 5.15, 0.4, 0.15
MAST_V, MAST_THICK, MAST_TOP, CROSSBAR, CROSSBAR_THICK = -29.9, 0.25, 18.35, 3.6, 0.35

# ---------------------------------------------------------------- hall, street side of the trough
HALL = [
    (10.7, 18.54), (12, 18.93), (14, 19.19), (16.5, 19.29), (19, 19.16), (21, 18.88), (23, 18.43), (25, 17.82), (27, 17.02),
    (29, 16.02), (31, 14.78), (32, 14.19), (33, 13.51), (34, 12.42), (35, 10.90), (35.5, 9.5), (35.9, 8.0), (36.0, 6.5),
    (35.5, 4.0), (35.0, 2.0), (34.8, 0.0),
]  # fmt: skip
VEIL_FROM = 32.0
HALL_THICK, RIM = 0.6, 0.35
HALL_EDGE_NORTH = [(10.7, 101.0), (21, 101.0), (27, 100.6), (31, 100.1), (35, 99.5)]
HALL_EDGE_SOUTH = [(10.7, 266.0), (21, 266.0), (27, 265.6), (31, 265.1), (35, 264.5)]
# Where the hall's two halves end under the band. Lower down the southern one stops at its own foot.
HALL_SOUTH_FOOT = [(33, 209.8), (34, 210.6), (35, 211.0)]
DOWN = SKIRT + 0.05


def legged(points):
    """A veil's lower edge with more places in the short steep piece beside its foot, so that the leg bends smoothly."""
    (u0, h0), (u1, h1) = points[1:3]
    return [*points[:2], *((u0 + t * (u1 - u0), h0 + t * (h1 - h0)) for t in (0.15, 0.35, 0.6)), *points[2:]]


VEIL_NORTH = legged([
    (104.5, DOWN), (104.55, 0.15), (106, 5.0), (114, 5.6), (118, 6.4), (122, 7.4), (126, 8.0), (130, 8.7), (134, 9.3), (138, 10.0),
    (142, 10.5), (146, 10.9), (150, 11.4), (154, 11.8), (160, 12.1), (166, 12.3), (183, 12.4),
])  # fmt: skip
VEIL_SOUTH = legged([
    (215, DOWN), (215.05, 0.15), (216.5, 5.0), (222, 5.6), (226, 6.4), (230, 7.2), (234, 8.1), (238, 9.0), (242, 9.8), (246, 10.5),
    (250, 11.0), (254, 11.3), (258, 11.4), (264.5, 11.6),
])  # fmt: skip
VEIL_BAND = legged([
    (180, DOWN), (180.05, 0.15), (182, 6.0), (186, 6.6), (190, 7.8), (194, 9.0), (198, 10.2), (202, 10.8), (206, 11.1), (210.5, 11.2),
])  # fmt: skip
HALL_GLASS, BAND_GLASS = [(30.9, 0.0), (32.0, 13.5)], [(33.9, 0.0), (34.5, 15.2)]
HALL_WALLS, HALL_INNER = ((103.6, 184.2), (209.4, 261.5)), 10.9  # in two halves, which end inside the band's own glass
SOUTH_WALL, WALL_UNDER_ROOF, SLOT_V, SLOT_H = (260.7, 261.5), 0.4, (-4.9, -3.9), (4.9, 12.3)
WALL_TOP = (0.4, 18.95), (HALL_INNER - 0.03, 18.15)  # behind the ridge the south wall falls in one line to the glass (photo of 2015)
TROUGH_DIP = 260.75, 1.2  # inside that wall the trough's roof dives by so much, or its level end lies hidden close behind the wall's face
NORTH_GLASS_FROM = 14.5
BAR_U, BAR_H = 2.4, 1.9

# ---------------------------------------------------------------- raised band
BAND = [
    (-18.17, 10.45), (-16, 10.57), (-14, 10.77), (-12, 11.13), (-10, 11.67), (-8, 12.40), (-6, 13.34), (-4, 14.54), (-2, 15.92),
    (0, 17.15), (2, 18.21), (4, 19.10), (6, 19.81), (8, 20.40), (10, 20.85), (12, 21.18), (14, 21.37), (16, 21.44), (18, 21.38),
    (20, 21.19), (22, 20.85), (24, 20.36), (26, 19.72), (28, 18.91), (30, 17.90), (32, 16.71), (34, 15.43), (36, 13.12),
    (37, 10.87), (37.4, 9.0), (37.6, 7.0), (37.1, 5.0), (36.5, 3.0), (35.4, 0.0),
]  # fmt: skip
BAND_NORTH = [
    (-17, 187.5),
    (-14, 188.0),
    (2, 188.0),
    (4, 186.5),
    (10, 186.5),
    (13, 185.5),
    (19, 185.5),
    (25, 185.0),
    (28, 184.5),
    (31, 183.3),
    (34, 183.3),
    (37, 181.5),
]
BAND_SOUTH = [
    (-17, 207.0),
    (-14, 206.5),
    (2, 206.5),
    (4, 208.0),
    (10, 208.0),
    (13, 208.5),
    (19, 208.5),
    (25, 209.0),
    (28, 209.5),
    (31, 210.3),
    (34, 210.3),
    (37, 210.5),
]
BAND_FOOT = (176.0, 210.5)  # its two edges at the ground
BAND_CUT = (188.0, 206.5)  # the slope stops at these two upright faces
BAND_THICK, STRIP_HIGH, STRIP_BACK, STRIP_FROM = 1.1, 0.9, 0.65, 2.6

# ---------------------------------------------------------------- street side of the concourse
SHEET_H = (18.6, 18.3, 17.3, 16.3, 15.3, 14.3, 13.3, 12.3, 11.3, 10.3, 9.3, 8.3, 7.3, 6.7)
SHEET_B = [*zip((10.5, 11.0, 11.6, 12.1, 12.5, 12.9, 13.15, 13.35, 13.5, 13.6, 13.7, 14.0, 14.25, 14.3), SHEET_H)]
SHEET_C = [*zip((10.4, 10.9, 11.4, 11.9, 12.35, 12.75, 13.0, 13.2, 13.4, 13.5, 13.8, 14.4, 14.7, 14.7), SHEET_H)]
SHEET_A = [*((v + 1.0, h) for v, h in SHEET_B[:5]), (14.0, 14.6), (14.25, 14.0), (14.3, 13.0), (14.3, 12.0)]
SHEET_D = [*SHEET_C[:9], (13.6, 10.0), (13.6, 8.3), (13.6, 6.7)]
SHEET_U = (-266.0, -222.0, -50.0, 52.0, HALL_NORTH)
SHEET_OVER, SHEET_PROUD, SHEET_THICK, SHEET_PART = 0.5, 0.15, 0.12, 9.0  # the last: how far before its end a sheet swings out
STREET_WALL, DARK = 13.4, "#3F403F"
STREET_BODY = [
    (9.6, 18.45), (10.2, 18.45), (10.6, 18.0), (11.05, 17.3), (11.55, 16.3), (12.0, 15.3), (12.4, 14.3), (12.65, 13.3), (12.85, 12.3),
    (13.05, 11.3), (13.15, 10.3), (STREET_WALL, 9.3),
]  # fmt: skip
LOW_BLOCKS, LOW_BLOCK_V, LOW_BLOCK_TOP = [(-260.8, -246.3), (-49.5, -36.6), (64.4, 93.8)], 21.3, 3.45
CANOPIES = [((114.5, 174.2), (31.2, 39.35)), ((186.2, 209.8), (34.04, 40.95)), ((224.2, 262.6), (31.2, 39.4))]
CANOPY_TOP, CANOPY_THICK, CANOPY_POST, CANOPY_POST_V = (4.65, 4.95), 0.35, 0.30, 36.5

# ---------------------------------------------------------------- link
LINK_U, LINK_V = (-293.0, NORTH + 0.02), (-17.3, -3.2)
LINK_ROOF = [(-17.3, 9.45), (-16, 9.45), (-10, 9.40), (-4, 9.80), (-3.2, 9.80)]
LINK_BOX = ((-292, -283), (-11.5, -8.5), 11.8)

# ---------------------------------------------------------------- interim gates
RIM_HIGH, RIM_THICK, DECK_IN, DECK_FALL = 0.2, 0.3, 0.7, 0.05
SPLIT = 2.6  # dark metal under it, light above
RAISED = [(261.45, -27.4), (314, -27.4), (314, -26.5), (371.0, -26.5), (371.0, -18.6), (276.5, -18.6), (276.5, -0.4), (261.45, -0.4)]
RAISED_ROOF, RAISED_WINDOW = 8.85, (7.2, 8.2)
LINK_ROOFS = [((-27.7, -21.7), 7.40), ((-21.7, -18.4), 5.20)]
LOWER_LINK_U, LONG_U, LONG_V, LONG_ROOF, LONG_WINDOW = (371.0, 399.5), (399.5, 636.6), (-27.7, -18.4), 5.25, (3.9, 4.7)
BOXES, BOXES_V, BOXES_ROOF = [(416.2, 426.4), (461.9, 472.2), (507.6, 517.9), (553.4, 563.6)], (-26.1, -18.45), 7.42
STREET_BLOCKS = [
    *(((a, b), (-17.9, -10.3), 4.10) for a, b in ((472.5, 481.8), (481.9, 491.0), (491.1, 498.2), (518.2, 526.0))),
    ((527.3, 534.8), (-18.0, -14.6), 4.15),
]
SHORT_STUBS, SHORT_STUB_V = [(304.5, -27.35), (357.8, -26.45)], -30.4
SCREENS = [((360.8, 370.95), (-19.2, -18.4), 10.15), ((599.2, 609.2), (-19.2, -18.45), 8.05)]
UNITS, UNIT_V, UNIT_TOP = [432, 450, 477.5, 502, 541.5, 569, 596.5, 630], (-24.8, -21.8), 6.7
AIR_DOORS, AIR_DOOR = [418, 463, 509, 559, 605], (2.0, 2.4)
INTERIM_MASTS = [
    (304.5, -29.4, 18.2),
    (358, -29.4, 18.0),
    (418, -27.5, 17.8),
    (463, -27.5, 17.75),
    (508.4, -27.5, 17.7),
    (553.7, -27.5, 17.65),
    (599.7, -27.5, 17.6),
]

# ---------------------------------------------------------------- pictures
# The glass sheet is 12 m along, eight panes of the ribbon or five of the hall, and wraps that way. Up it lie these
# strips, each with its height in pixels and in metres.
GLASS_SHEET, GLASS_METRES, GUTTER = 1024, 12.0, 12
GLASS_STRIPS = {
    "ribbon": (312, BURIED - SILL),
    "ribbon_dark": (312, BURIED - SILL),
    "hall": (152, BAR_H),
    "band": (72, STRIP_HIGH),
    "high": (72, 1.0),
    "plain": (24, 0.3),
}
# The panel tile wraps both ways: four panels along and eight up. The ribs lie in the upper half of the relief, so a
# surface shows either joints or ribs by where it sits on the tile.
PANEL, PANEL_TILE = (3.05, 1.0), (4, 8)
PANEL_PIXELS, RELIEF_PIXELS, RIBS = (1024, 512), (1024, 128), 40
RIB_ROW, FLAT_ROW = 6.5, 1.5  # rows of the tile, one in each half
JOINT_WIDE, JOINT_TONE = 0.03, 0.92
WARM, NEUTRAL, COOL = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64]), np.array([0.82, 0.88, 1.0])
COLOURS = {
    "roof_white": "#DDDBD7", "metal": "#C3C5C6", "veil": "#D9DAD8", "sheet": "#C3C5C6", "wall_cream": "#C9C5BC", "grey_panel": "#8F9498",
    "dark_gap": "#3A3C3E", "canopy_under": "#E4E5E3", "steel": "#7F858A",
}  # fmt: skip
SKYLIGHT, SKYLIGHT_BAR, TEAL = "#648A83", "#8FA39F", "#4F6B66"
TICK = "#647674"  # the narrow skylights look greyer than the glazed bays in both photos
SKYLIGHT_GLOW, RIBBON_SHINE, HALL_SHINE = (0.072, 0.068, 0.062), 2.3, 5.5
NO_IMAGE = ["roof_white", "wall_cream", "dark_gap", "canopy_under", "steel"]

rng = np.random.default_rng(663)


# ================================================================ curves
class Smooth:
    """A curve through points that never swings past them (monotone cubic), and level beyond both ends."""

    def __init__(self, points):
        self.x, self.y = (np.array(c, float) for c in zip(*points))
        gap = np.diff(self.x)
        rise = np.diff(self.y) / gap
        self.lean = np.zeros(len(self.x))
        for i in range(1, len(self.x) - 1):
            if rise[i - 1] * rise[i] > 0:
                a, b = 2 * gap[i] + gap[i - 1], gap[i] + 2 * gap[i - 1]
                self.lean[i] = (a + b) / (a / rise[i - 1] + b / rise[i])

    def __call__(self, x):
        x = min(max(x, self.x[0]), self.x[-1])
        i = min(max(int(np.searchsorted(self.x, x, "right")) - 1, 0), len(self.x) - 2)
        gap = self.x[i + 1] - self.x[i]
        t = (x - self.x[i]) / gap
        one, two = self.y[i] * (1 + 2 * t) + gap * self.lean[i] * t, self.y[i + 1] * (3 - 2 * t) - gap * self.lean[i + 1] * (1 - t)
        return float(one * (1 - t) ** 2 + two * t**2)


class Spline:
    """A natural cubic spline: smooth through its points, and straight at both ends."""

    def __init__(self, x, y):
        self.x, self.y = np.array(x, float), np.array(y, float)
        n, gap, rise = len(x), np.diff(self.x), np.diff(self.y)
        a, b = np.eye(n), np.zeros(n)
        for i in range(1, n - 1):
            a[i, i - 1 : i + 2] = gap[i - 1], 2 * (gap[i - 1] + gap[i]), gap[i]
            b[i] = 6 * (rise[i] / gap[i] - rise[i - 1] / gap[i - 1])
        self.bend = np.linalg.solve(a, b)

    def __call__(self, x):
        i = min(max(int(np.searchsorted(self.x, x, "right")) - 1, 0), len(self.x) - 2)
        gap = self.x[i + 1] - self.x[i]
        s, t = (self.x[i + 1] - x) / gap, (x - self.x[i]) / gap
        return s * self.y[i] + t * self.y[i + 1] + ((s**3 - s) * self.bend[i] + (t**3 - t) * self.bend[i + 1]) * gap**2 / 6


class Profile:
    """A roof's section, by the distance s along it from its first point. Under h 0 it goes straight down."""

    def __init__(self, points):
        steps = [math.dist(a, b) for a, b in pairwise(points)]
        self.places = np.append(0, np.cumsum(steps))
        self.v, self.h = (Spline(self.places, c) for c in zip(*points))
        self.foot = float(self.places[-1])
        self.end = self.foot - DOWN

    def at(self, s):
        if s > self.foot:
            return np.array([self.v.y[-1], self.foot - s])
        return np.array([self.v(s), self.h(s)])

    def out(self, s):
        """The outward direction, in v and h."""
        s = min(max(s, 1e-3), self.foot - 1e-3)
        way = self.at(s + 1e-3) - self.at(s - 1e-3)
        return normalised(np.array([-way[1], way[0]]))

    def place(self, v):
        """How far along it reaches v for the first time."""
        low = 0.0
        for high in np.linspace(0, self.foot, 400):
            if self.at(high)[0] >= v:
                break
            low = high
        else:
            raise ValueError(f"the section never reaches v {v}")
        for _ in range(40):
            middle = (low + high) / 2
            low, high = (middle, high) if self.at(middle)[0] < v else (low, middle)
        return (low + high) / 2

    def height(self, v):
        return float(self.at(self.place(v))[1])

    def edge(self, points, foot):
        """An edge given by v, as a smooth function of s that ends at foot on the ground."""
        return Smooth([*((self.place(v), u) for v, u in points), (self.foot, foot)])


HALL_LINE, BAND_LINE = Profile(HALL), Profile(BAND)
BAND_EDGES = BAND_LINE.edge(BAND_NORTH, BAND_FOOT[0]), BAND_LINE.edge(BAND_SOUTH, BAND_FOOT[1])


def on(points, x):
    """A value on a broken line."""
    return float(np.interp(x, *zip(*points)))


# ================================================================ paint
def spot(material):
    """A plain place on a material's picture."""
    if material in ("metal", "grey_panel", "sheet", "veil"):
        return 0.5 / PANEL_TILE[0], FLAT_ROW / PANEL_TILE[1]
    if material in ("ribbon_glass", "hall_glass"):
        return 0.5, glass_t("plain", 0.5)
    return 0.5 / 4, 0.5 / 4


def paint(material, uv=None, shade=1.0):
    """How a face looks: its material, and functions of a point (u, v, h) for the picture and the shade."""
    place = spot(material)
    return material, uv or (lambda p: place), shade if callable(shade) else lambda p: shade


def grounded(material, shade=1.0, uv=None):
    return paint(material, uv, lambda p: np.asarray(shade) * ground_shade(p[2]))


def tint(wanted, material):
    """The shade that turns a material's own colour into another."""
    return to_linear(rgb(wanted)) / to_linear(rgb(COLOURS[material]))


def glass_t(name, part):
    """The place on the glass sheet of a point part way up a strip."""
    low = 0
    for key, (pixels, _) in GLASS_STRIPS.items():
        if key == name:
            return (low + pixels * min(max(part, 0), 1)) / GLASS_SHEET
        low += pixels + GUTTER


def glazing(material, strip, low, axis=0, start=0.0, shade=1.0):
    """Glass from one strip of the sheet whose foot lies at height low. axis is the way it runs."""
    high = GLASS_STRIPS[strip][1]
    return paint(material, lambda p: ((p[axis] - start) / GLASS_METRES, glass_t(strip, (p[2] - low) / high)), shade)


def jointed(material, shade=1.0, axis=0):
    """Metal with an upright joint every panel and none level."""
    return paint(material, lambda p: (p[axis] / (PANEL[0] * PANEL_TILE[0]), FLAT_ROW / PANEL_TILE[1]), shade)


def ribbed(material, axis, shade=1.0):
    return grounded(material, shade, lambda p: (p[axis] / (PANEL[0] * PANEL_TILE[0]), RIB_ROW / PANEL_TILE[1]))


HIDDEN = paint("dark_gap")
# A hidden top close under a white roof takes its paint: where the app lets a pixel of it through, it does not show.
UNDER_WHITE = paint("roof_white", shade=0.97)


def add(solid, corners, look, facing, normals=None):
    material, uv, shade = look
    corners = [np.asarray(p, float) for p in corners]
    solid.face(corners, material, [uv(p) for p in corners], normals, [shade(p) for p in corners], facing)


# ================================================================ shapes
def sweep(solid, loop, cuts, look, smooth=()):
    """Runs a closed line of (v, h) points along u. The line goes up the front, over the top and down the back.

    cuts[k] are the places along u where point k has a corner. look(k, u) paints the piece at u between point k and the
    next, or gives None to leave it open. smooth are pairs of points: the line is round from one to the other.
    """
    loop, n = [np.asarray(p, float) for p in loop], len(loop)
    flat = [normalised(np.array([0.0, a[1] - b[1], b[0] - a[0]])) for a, b in zip(loop, loop[1:] + loop[:1])]
    ends = [[f, f] for f in flat]
    for first, last in smooth:
        for k in range(first + 1, last):
            ends[k - 1][1] = ends[k][0] = normalised(flat[k - 1] + flat[k])
    for k in range(n):
        a, b, one, two = loop[k], loop[(k + 1) % n], cuts[k], cuts[(k + 1) % n]
        if list(one) == list(two):
            for u0, u1 in pairwise(one):
                look_here = look(k, (u0 + u1) / 2)
                if look_here:
                    bent = [ends[k][0], ends[k][0], ends[k][1], ends[k][1]]
                    add(solid, [(u0, *a), (u1, *a), (u1, *b), (u0, *b)], look_here, flat[k], bent)
        else:
            material, uv, shade = look(k, None)
            solid.strip([(u, *a) for u in one], [(u, *b) for u in two], material, flat[k], uv, None, shade)


def cap(solid, u, loop, out, look, levels=()):
    """Closes the end of a swept shape. levels are heights to cut it at, where the loop has a corner on both sides."""
    points = [tuple(map(float, p)) for p in loop]
    edges = [(i, (i + 1) % len(points)) for i in range(len(points))]
    for level in levels:
        across = sorted((p[0], i) for i, p in enumerate(points) if abs(p[1] - level) < 1e-6)
        edges.append((across[0][1], across[-1][1]))
    found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    for face in faces:
        corner = np.array([found[i] for i in face])
        if inside(corner.mean(0), loop):
            add(solid, [(u, *p) for p in corner], look(corner.mean(0)), (out, 0, 0))


def bar(name, loop, ends, look, end_look=None, levels=()):
    """A closed line of (v, h) points run straight along u between two ends."""
    solid = Solid(name)
    sweep(solid, loop, [ends] * len(loop), lambda k, u: look(k))
    for u, out in zip(ends, (-1, 1)):
        cap(solid, u, loop, out, end_look or (lambda middle: look(0)), levels)
    return solid


def moved(solid, move):
    """The same flat faces with their corners moved."""
    new = Solid(solid.name)
    for ids, material, uvs, _, shades in solid.triangles:
        new.face([move(solid.points[i]) for i in ids], material, uvs, None, shades)
    return new


def post(name, u, v, thick, low, high, material, sides=8, bury=0.2):
    """A round post. Its hidden ends are pointed, since a level end close behind a wall shows through it. Under ground it is level."""
    solid = Solid(name)
    turn = [np.array([np.cos(a), np.sin(a), 0]) for a in 2 * np.pi * (np.arange(sides) + 0.5) / sides]
    rows = [low, *(z for z in GROUND_ROWS if low < 0), high]
    ring = [[np.array([u, v, z]) + thick / 2 * n for n in turn] for z in rows]
    shade = lambda z: ground_shade(z) if low < 0 else 1.0
    for r in range(len(rows) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            corner = [ring[r][i], ring[r][j], ring[r + 1][j], ring[r + 1][i]]
            solid.face(corner, material, None, [turn[i], turn[j], turn[j], turn[i]], [shade(p[2]) for p in corner])
    for loop, tip, way in ((ring[-1], high + bury, 1), (ring[0], low - bury, -1)):
        for i in range(sides):
            solid.face([loop[i], loop[(i + 1) % sides], (u, v, tip)], material, facing=(*turn[i][:2], way))
    return solid


def skin(name, grid, out, inner, top, under, rim):
    """A closed sheet. grid, out and inner hold the outer points, their outward directions and the inner points, by column and row."""
    solid = Solid(name)
    columns, rows = len(grid), len(grid[0])
    for i in range(columns - 1):
        for k in range(rows - 1):
            spots = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]
            bent = [out[a][b] for a, b in spots]
            add(solid, [grid[a][b] for a, b in spots], top(k), sum(bent), bent)
            add(solid, [inner[a][b] for a, b in spots], under(k), -sum(bent), [-n for n in bent])
    for k in range(rows - 1):
        for i, way in ((0, -1), (columns - 1, 1)):
            add(solid, [grid[i][k], grid[i][k + 1], inner[i][k + 1], inner[i][k]], rim(k), (way, 0, 0))
    for i in range(columns - 1):
        for k, back in ((0, 1), (rows - 1, rows - 2)):
            add(solid, [grid[i][k], grid[i + 1][k], inner[i + 1][k], inner[i][k]], rim(min(k, back)), grid[i][k] - grid[i][back])
    return solid


# ================================================================ front slope, ridge and trough
def bay_tones():
    """White panels differ a little from bay to bay."""
    tones = {k: 1 - 0.035 * rng.random() for k in range(-20, 12)}
    return lambda u: tones[math.floor((u - 60.3) / BAY)]


TONE = bay_tones()
SLOPE_ARC = [(v, s) for (v, _), s in zip(SLOPE, np.append(0, np.cumsum([math.dist(a, b) for a, b in pairwise(SLOPE)])))]
LIGHT_ARC = on(SLOPE_ARC, LIGHT_V[0]), on(SLOPE_ARC, LIGHT_V[1])


def light_paint(ends, across, shade):
    """Skylight glass in whole panes: across of them between two ends."""
    rows = round((LIGHT_ARC[1] - LIGHT_ARC[0]) / PANE_V)

    def uv(p):
        up = (on(SLOPE_ARC, p[1]) - LIGHT_ARC[0]) / (LIGHT_ARC[1] - LIGHT_ARC[0])
        return (p[0] - ends[0]) / (ends[1] - ends[0]) * across / 4, up * rows / 4

    return paint("skylight", uv, shade)


def slope_paint(u):
    """What lies on the slope at u, within the skylights' reach."""
    for ends in STRIPS:
        if ends[0] < u < ends[1]:
            return light_paint(ends, 1, to_linear(rgb(TICK)) / to_linear(rgb(SKYLIGHT)))
    for ends in BAYS_OF_GLASS:
        if ends[0] < u < ends[1]:
            return light_paint(ends, round((ends[1] - ends[0]) / PANE_U), 1.0)
    near = 60.3 + BAY * round((u - 60.3) / BAY)
    if abs(u - near) < TICK_OUT and any(abs(u - e) < 2 * TICK_OUT for ends in (*STRIPS, *BAYS_OF_GLASS) for e in ends):
        # The pale bar between the two ticks of a pair, or between two glazed bays, is bare metal with level joints.
        return paint("metal", lambda p: (0.5 / PANEL_TILE[0], on(SLOPE_ARC, p[1]) / PANEL_TILE[1]))
    return paint("roof_white", shade=TONE(u))


def build_slope(ends, wells, end_paint):
    """The lip, the white slope with its skylights, the ridge and the trough behind it, down to the ground."""
    ground = [z for z in GROUND_ROWS]
    foot = SKIRT + 0.1
    loop = [(GAP_V, foot), *((GAP_V, z) for z in ground), (GAP_V, GAP_HEAD), *LIP, *SLOPE[1:], RIDGE, *BEHIND]
    loop += [*((BEHIND[-1][0], z) for z in ground[::-1]), (BEHIND[-1][0], foot)]
    fine = sorted({*ends, *(e for part in (*STRIPS, *BAYS_OF_GLASS) for e in part if ends[0] < e < ends[1])})
    dip = [TROUGH_DIP[0]] if ends[0] < TROUGH_DIP[0] < ends[1] else []
    coarse = sorted({*ends, *dip, *(e for well in wells for e in well)})
    lip, first, ridge = loop.index(LIP[0]), loop.index(SLOPE[0]), loop.index(RIDGE)
    last = loop.index(BEHIND[-1])
    cuts = [fine if lip <= k <= ridge else coarse if ridge < k <= last else list(ends) for k in range(len(loop))]

    def look(k, u):
        middle = (loop[k][0] + loop[(k + 1) % len(loop)][0]) / 2
        if k < lip - 1 or k >= last - 1:
            return HIDDEN
        if k == lip - 1:
            return paint("metal", shade=0.75)
        if k < first:
            return jointed("metal")
        if k < ridge:
            return slope_paint(u) if LIGHT_V[0] < middle < LIGHT_V[1] else paint("roof_white", shade=TONE(u))
        if loop[k][0] == WELL_V[0] and u and any(a < u < b for a, b in wells):
            return None
        return paint("roof_white", shade=0.97)

    solid = Solid("slope")
    sweep(solid, loop, cuts, look, [(first, ridge)])
    for u, out, painted in zip(ends, (-1, 1), end_paint):
        cap(solid, u, loop, out, lambda middle, p=painted: p, ground)
    for well in wells:
        build_well(solid, well)
    if dip:
        solid.points = [p - [0, 0, TROUGH_DIP[1] * (p[0] > dip[0] + 0.1 and p[1] > 0.9 and p[2] > TROUGH - 0.1)] for p in solid.points]
    return solid


def build_well(solid, well):
    """An open well in the trough. Its floor falls to the middle."""
    (u0, u1), (v0, v1) = well, WELL_V
    rim = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    middle, reach = (v0 + v1) / 2, (v1 - v0) / 2
    low = [(u0 + reach, middle, WELL_FLOOR - 0.1), (u1 - reach, middle, WELL_FLOOR - 0.1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        inward = np.array([(u0 + u1) / 2, middle, 0]) - [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]
        add(solid, [(*a, WELL_FLOOR), (*b, WELL_FLOOR), (*b, TROUGH), (*a, TROUGH)], HIDDEN, inward)
    floor = [(*p, WELL_FLOOR) for p in rim]
    for corners in (
        [floor[0], floor[1], low[1], low[0]],
        [floor[2], floor[3], low[0], low[1]],
        [floor[1], floor[2], low[1]],
        [floor[3], floor[0], low[0]],
    ):
        add(solid, corners, paint("dark_gap", shade=0.75), (0, 0, 1))


def build_roof():
    side = grounded("metal")
    yield build_slope((NORTH, BAND_CUT[0]), WELLS, (side, side))
    yield build_slope((BAND_CUT[1], SOUTH), [], (side, side))
    sunk = TROUGH - 0.05
    yield box("trough ledge", (NORTH + 0.7, HALL_NORTH - 0.1), LEDGE_V, sunk, LEDGE_TOP, "roof_white", "roof_white", "dark_gap")
    for middle, long in (*((u, 2.6) for u in ROOF_BOXES), (LONG_BOX, 6.0)):
        yield box(
            "trough box",
            (middle - long / 2, middle + long / 2),
            ROOF_BOX_V,
            sunk,
            ROOF_BOX_TOP,
            "metal",
            "metal",
            "dark_gap",
            swatch={"metal": spot("metal")},
        )


# ================================================================ front wall, low roof and blade
def lit_runs(first, last, lit, longest):
    """Which bays are lit, in runs, so that about the given part of them is. The dark runs are at most so many bays long."""
    count = last - first
    while True:
        row = []
        while len(row) < count:
            row += [True] * int(rng.integers(4, 12)) + [False] * int(rng.integers(1, longest, endpoint=True))
        if abs(sum(row[:count]) / count - lit) < 0.02:
            return dict(zip(range(first, last), row))


def half_bay(u):
    return math.floor((u - 60.3) / HALF_BAY)


RIBBON_BAYS = lit_runs(-40, 23, RIBBON_LIT, 2)


def ribbon_paint(u):
    return glazing("ribbon_glass", "ribbon" if RIBBON_BAYS[half_bay(u)] else "ribbon_dark", SILL, start=60.3)


def open_bays():
    """The open baggage bays: their two ends and their head."""
    for (first, last), (start, end), head in OPEN_BAYS:
        for n in range(first, last + 1):
            line_u = 60.3 + HALF_BAY * n
            yield max(line_u + PIER / 2, start), min(line_u + HALF_BAY - PIER / 2, end), head


FRONT_BAYS = list(open_bays())


def front_look(middle):
    """The front wall's cells: how far each is sunk, and its look."""
    u, v, h = middle
    within = lambda ranges: next((r for r in ranges if r[0] < u < r[1]), None)
    if abs(v - FRONT) > 1e-6:
        return 0.0, grounded("wall_cream")
    if h > SILL:
        if any(abs(u - x) < STUB_WIDE / 2 - 0.03 for x in STUBS):
            return 0.0, paint("wall_cream")  # inside a stub the ribbon and its sill are left out
        if any(abs(u - x) < UPRIGHT_WIDE / 2 for x in UPRIGHTS):
            return 0.0, paint("metal")
        return GLASS_BACK, ribbon_paint(u)
    bay = within(FRONT_BAYS)
    if bay and h < bay[2]:
        return (0.0 if h < BAY_FLOOR else BAY_DEPTH), grounded("dark_gap", 0.8 if h > BAY_FLOOR else 0.7)
    if LOUVRE_H[0] < h < LOUVRE_H[1] and within([(x - LOUVRE / 2, x + LOUVRE / 2) for x in LOUVRES]):
        return 0.0, paint("dark_gap")
    if LOW_WINDOW_H[0] < h < LOW_WINDOW_H[1] and within(LOW_WINDOWS):
        return 0.0, paint("ribbon_glass")
    if h < DOOR_TOP and within([DOOR]):
        return 0.0, grounded("grey_panel")
    return 0.0, grounded("wall_cream")


def as_relief(look):
    """A cell for relief() from a look that is a function of the point alone."""

    def cell(middle):
        depth, (material, uv, shade) = look(middle)
        return depth, material, lambda p, side: uv(p), shade

    return cell


def build_front():
    """The front wall with the glass ribbon, the open bays and the louvres. Its back is hidden in the building."""
    ends = NORTH + 0.03, SOUTH - 0.03
    behind = [(u - STUB_WIDE / 2 + 0.03, u + STUB_WIDE / 2 - 0.03) for u in STUBS]
    cuts = {*ends, *DOOR, *(e for b in behind for e in b), *(e for w in LOW_WINDOWS for e in w), *(e for b in FRONT_BAYS for e in b[:2])}
    cuts |= {x + side * LOUVRE / 2 for x in LOUVRES for side in (-1, 1)} | {x + side * UPRIGHT_WIDE / 2 for x in UPRIGHTS for side in (-1, 1)}
    lines = [60.3 + HALF_BAY * n for n in range(-39, 23) if RIBBON_BAYS[n] != RIBBON_BAYS[n - 1]]
    cuts |= {u for u in lines if NORTH + 0.1 < u < SOUTH - 0.1 and min(abs(u - c) for c in cuts) > 0.05}
    heads = [*LOW_WINDOW_H, OPEN_BAYS[0][2], *LOUVRE_H]
    levels = sorted({SKIRT, *GROUND_ROWS, *heads, SILL, BURIED})
    path = [*((u, FRONT) for u in sorted(cuts)), (ends[1], FRONT_DEEP), (ends[0], FRONT_DEEP)]
    solid = Solid("front")
    bottom, top = relief(solid, path, levels, as_relief(front_look), {m: spot(m) for m in ("wall_cream", "metal", "dark_gap")})
    solid.flat(bottom, lambda x, y: SKIRT, "dark_gap", up=False)
    lid = lambda y: BURIED - 3.0 * (y - FRONT) / (FRONT_DEEP - FRONT)

    def settle(p):
        """The floors of the open bays fall outward and their heads rise inward. The hidden lid falls to the back."""
        u, v, h = p
        if abs(h - BURIED) < 1e-6:
            return np.array([u, v, lid(v)])
        if abs(v - FRONT - BAY_DEPTH) < 1e-6:
            head = next(b[2] for b in FRONT_BAYS if b[0] - 1e-6 < u < b[1] + 1e-6)
            return np.array([u, v, h + BAY_FALL * (abs(h - BAY_FLOOR) < 1e-6 or abs(h - head) < 1e-6)])
        return p

    solid = moved(solid, settle)
    solid.flat([settle(np.array([*p[:2], BURIED])) for p in top], lambda x, y: lid(y), "dark_gap")
    yield solid
    yield build_low_roof()
    (v0, h0), (v1, h1) = BLADE
    loop = [(v0, h0 - BLADE_THICK), (v0, h0), (v1, h1), (v1, h1 - BLADE_THICK)]
    yield bar("blade", loop, (NORTH + 0.1, SOUTH - 0.1), lambda k: jointed("metal"), lambda m: paint("metal"))


def build_low_roof():
    """The pale roof over the gates. It runs on under the lip and ends inside the slope's shape."""
    ribbon = FRONT + GLASS_BACK
    loop = [(LOW_ROOF[0][0], FASCIA_FOOT), *LOW_ROOF, (GAP_V + 0.8, 10.15), (GAP_V + 0.8, FASCIA_FOOT - 1.5), (ribbon, FASCIA_FOOT + SOFFIT_RISE)]
    dim = lambda p: 0.78 if p[1] > GAP_V - 0.1 else 1.0  # soft darkening in the corner under the lip

    def look(k):
        return jointed("metal", dim) if k <= 4 else paint("grey_panel", shade=0.80)

    return bar("low roof", loop, (NORTH - 0.03, SOUTH + 0.03), look, lambda m: paint("metal"))


# ================================================================ stubs, landings and masts
def build_stub(middle, roof, posts=True):
    """A closed box on two posts that the moving bridge hangs on."""
    ends = (middle - STUB_WIDE / 2, middle + STUB_WIDE / 2)
    front = roof[0][0]
    loop = [(front, STUB_UNDER), *roof, (roof[-1][0], STUB_UNDER)]
    under = len(loop) - 1
    yield bar("stub", loop, ends, lambda k: paint("grey_panel", shade=0.8) if k == under else paint("wall_cream"), lambda m: paint("wall_cream"))
    for side in (-1, 1) if posts else ():
        yield post("stub post", middle + side * POST_OUT, front - STUB_ROOF[0][0] + POST_V, POST_THICK, SKIRT + 0.3, STUB_UNDER, "steel", 12)


def build_mast(u, v, foot, top):
    yield post("mast", u, v, MAST_THICK, foot, top - CROSSBAR_THICK, "steel", 8)
    half = CROSSBAR_THICK / 2
    yield box("crossbar", (u - CROSSBAR / 2, u + CROSSBAR / 2), (v - half, v + half), top - CROSSBAR_THICK, top, "steel")


def build_stubs():
    for i, middle in enumerate(STUBS):
        lower = NORTH_STUB_LOWER if i == 0 else 0
        roof = [(v, h - lower) for v, h in STUB_ROOF]
        yield from build_stub(middle, roof)
        yield from build_mast(middle, MAST_V, on(roof, MAST_V) - 0.05, MAST_TOP)
        u = [middle + d for d in LANDING_U]
        under = LANDING_TOP - LANDING_THICK
        yield box("landing", u, LANDING_V, under, LANDING_TOP, "steel")
        for x in (u[0] + 0.15, u[1] - 0.15):
            for y in (LANDING_V[0] + 0.15, LANDING_V[1] - 0.25):
                yield post("landing post", x, y, LANDING_POST, SKIRT + 0.3, under, "steel", 4)


# ================================================================ hall
def veil_end(line, s, edge):
    """Where a veil's skin is cut off: the first place below s whose height is the edge's height there."""
    under = lambda x: line.at(x)[1] <= edge(x)
    if not under(line.end):
        return line.end
    low = s
    for high in np.linspace(s, line.end, 200):
        if under(high):
            break
        low = high
    for _ in range(40):
        middle = (low + high) / 2
        low, high = (low, middle) if under(middle) else (middle, high)
    return (low + high) / 2


def roof_skin(name, line, columns, edge, thick, rows, buried=()):
    """A roof that comes down as a veil. columns are functions of s giving u; edge is the veil's lower line, height by u.

    buried is the underside's line, (v, h), where it lies hidden in the shapes below.
    """
    joint = line.place(VEIL_FROM)
    roof_rows, veil_rows = rows
    grid, out, inner, along = [], [], [], {}
    for column in columns:
        end = veil_end(line, joint, lambda s, c=column: on(edge, c(s)))
        # The last row is short, or on a foot the part under ground: so the rows of a foot and of the edge beside it meet.
        main = min(end, line.foot) - 0.15
        places = [*np.linspace(0, joint, roof_rows + 1), *np.linspace(joint, main, veil_rows)[1:], end]
        spots, ways = [line.at(s) for s in places], [line.out(s) for s in places]
        grid.append([np.array([column(s), *p]) for s, p in zip(places, spots)])
        out.append([np.array([0.0, *n]) for n in ways])
        along |= {tuple(np.round(p, 4)): s for p, s in zip(grid[-1], places)}
        # On the veil the thickness soon runs level, so that the cut edge is level too and is seen where the brief has it.
        turn = [min(max((s - joint) / 1.5, 0), 1) for s in places]
        within = [p - thick(s) * normalised((1 - t) * n + t * np.array([1, 0])) for s, p, n, t in zip(places, spots, ways, turn)]
        within = [np.array([p[0], on(buried, p[0])]) if s < joint and p[0] < buried[-1][0] else q for s, p, q in zip(places, spots, within)]
        inner.append([np.array([column(s), *p]) for s, p in zip(places, within)])

    def top(k):
        if k < roof_rows:
            return paint("roof_white")
        return paint("veil", lambda p: (p[0] / (PANEL[0] * PANEL_TILE[0]), along[tuple(np.round(p, 4))] / PANEL_TILE[1]))

    return skin(name, grid, out, inner, top, lambda k: paint("grey_panel", shade=0.80), lambda k: paint("roof_white" if k < roof_rows else "veil"))


def fixed(u):
    return lambda s: u


def tapered(line, full, places):
    """The skin's thickness: full on the roof, a rim's depth on the veil."""
    ends = [line.place(v) for v in places]
    return lambda s: float(np.interp(s, ends, (full, RIM)))


def build_hall_roof():
    thick = tapered(HALL_LINE, HALL_THICK, (28, 34))
    north = HALL_LINE.edge(HALL_EDGE_NORTH, HALL_NORTH)
    step = [(HALL[0][0], TROUGH - 0.2), (HALL[1][0], HALL[1][1] - HALL_THICK)]
    beside = [
        Smooth([(HALL_LINE.place(v), edge(BAND_LINE.place(v)) + way * (STRIP_BACK + 0.05)) for v in range(11, 35)])
        for edge, way in zip(BAND_EDGES, (1, -1))
    ]
    columns = [north, *(fixed(u) for u, _ in VEIL_NORTH), beside[0]]
    yield roof_skin("hall roof, north", HALL_LINE, columns, VEIL_NORTH, thick, (16, 16), step)
    foot, south = HALL_LINE.edge(HALL_SOUTH_FOOT, HALL_SOUTH_FOOT[-1][1]), HALL_LINE.edge(HALL_EDGE_SOUTH, HALL_EDGE_SOUTH[-1][1])
    joint = HALL_LINE.place(HALL_SOUTH_FOOT[0][0])
    columns = [lambda s: foot(s) if s > joint else beside[1](s), *(fixed(u) for u, _ in VEIL_SOUTH[:-1]), fixed(261.0), south]
    yield roof_skin("hall roof, south", HALL_LINE, columns, VEIL_SOUTH, thick, (16, 16), step)


def pane_rows(top):
    return [BAR_H * k for k in range(math.ceil(top / BAR_H) + 1)]


def crossed(loop, axis, values):
    """A closed line with corners added wherever it crosses one of these values."""
    line_out = []
    for a, b in zip(loop, loop[1:] + loop[:1]):
        a, b = np.asarray(a, float), np.asarray(b, float)
        line_out.append(tuple(a))
        gap = b[axis] - a[axis]
        parts = sorted((x - a[axis]) / gap for x in values if abs(gap) > 1e-9)
        line_out += [tuple(a + t * (b - a)) for t in parts if 1e-6 < t < 1 - 1e-6]
    return line_out


def between(loop, axis, low, high):
    """The part of a convex shape between two values."""
    for limit, sign in ((low, 1), (high, -1)):
        kept = []
        for a, b in zip(loop, loop[1:] + loop[:1]):
            a, b = np.asarray(a, float), np.asarray(b, float)
            da, db = sign * (a[axis] - limit), sign * (b[axis] - limit)
            if da >= -1e-9:
                kept.append(tuple(a))
            if (da > 1e-9 and db < -1e-9) or (da < -1e-9 and db > 1e-9):
                kept.append(tuple(a + (b - a) * da / (da - db)))
        loop = kept
        if not loop:
            break
    return loop


def build_hall_walls(ends):
    """Half of the hall's glass front behind the veil, with one end wall. Its top is buried in the roof's skin."""
    (foot, _), (head, high) = HALL_GLASS
    lean = (head - foot) / high
    top = 13.8
    buried = [(v, HALL_LINE.height(v) - 0.3) for v in (HALL_INNER, 12, 14, 16.5, 19, 21, 23, 25, 27, 29, 30.5)]
    loop = [(HALL_INNER, SKIRT + 0.05), *buried, (foot + lean * top, top), (foot, 0.0), (foot, SKIRT + 0.05)]
    rows = pane_rows(buried[4][1])
    loop = crossed(crossed(loop, 1, rows), 0, [NORTH_GLASS_FROM])
    solid = Solid("hall walls")

    def look(k, u):
        a, b = loop[k], loop[(k + 1) % len(loop)]
        low, level = min(a[1], b[1]), abs(a[0] - b[0]) > abs(a[1] - b[1])
        if level or a[0] < foot - 0.1:
            return UNDER_WHITE if low > SILL else HIDDEN
        return glazing("hall_glass", "hall", low) if low >= 0 else paint("hall_glass")

    sweep(solid, loop, [list(ends)] * len(loop), look)
    for u, out in zip(ends, (-1, 1)):
        for low, high in pairwise([SKIRT, *rows]):
            for start, end in ((HALL_INNER - 1, NORTH_GLASS_FROM), (NORTH_GLASS_FROM, 40)):
                piece = between(between(loop, 1, low, high), 0, start, end)
                if len(piece) < 3:
                    continue
                if out < 0 and end == NORTH_GLASS_FROM:
                    painted = grounded("grey_panel", tint(DARK, "grey_panel"))
                else:
                    painted = glazing("hall_glass", "hall", low, axis=1, start=foot) if low >= 0 else paint("hall_glass")
                centre = np.mean(piece, axis=0)
                for a, b in zip(piece, piece[1:] + piece[:1]):
                    if math.dist(a, b) > 1e-6:
                        add(solid, [(u, *centre), (u, *a), (u, *b)], painted, (out, 0, 0))
    return solid


def build_south_wall():
    """The cream wall that closes the south end: under the slope's curve, then in one falling line behind the ridge. It has one dark slot."""
    front = FRONT - 0.03
    under = [(v, h - WALL_UNDER_ROOF) for v, h in (*SLOPE, RIDGE)]
    rows = [*GROUND_ROWS, SLOT_H[0]]
    back = WALL_TOP[1][0]
    foot = SKIRT + 0.2
    loop = [(front, foot), *((front, z) for z in rows), (front, 9.0), (GAP_V - 0.03, 9.6), (GAP_V - 0.03, under[0][1] - 0.2), *under]
    loop += [*WALL_TOP, *((back, z) for z in rows[::-1]), (back, foot)]
    u0, u1 = SOUTH_WALL
    solid = Solid("south wall")
    sweep(solid, loop, [[u0, u1]] * len(loop), lambda k, u: grounded("wall_cream"))
    cap(solid, u0, loop, -1, lambda m: grounded("wall_cream"), rows)
    slot = [(SLOT_V[0], SLOT_H[0]), (SLOT_V[1], SLOT_H[0]), (SLOT_V[1], SLOT_H[1]), (SLOT_V[0], SLOT_H[1])]
    points = [tuple(map(float, p)) for p in (*loop, *slot)]
    n, m = len(loop), len(points)
    edges = [(i, (i + 1) % n) for i in range(n)] + [(n + i, n + (i + 1) % 4) for i in range(4)]
    for z in rows:
        across = sorted((p[0], i) for i, p in enumerate(points) if abs(p[1] - z) < 1e-6)
        edges += [(a[1], b[1]) for a, b in pairwise(across)]
    found, _, faces, *_ = delaunay_2d_cdt(points[:m], edges, [], 0, 1e-6)
    for face in faces:
        corner = np.array([found[i] for i in face])
        middle = corner.mean(0)
        if inside(middle, loop):
            dark = SLOT_V[0] < middle[0] < SLOT_V[1] and SLOT_H[0] < middle[1] < SLOT_H[1]
            add(solid, [(u1, *p) for p in corner], paint("dark_gap") if dark else grounded("wall_cream"), (1, 0, 0))
    return moved(solid, lambda p: p - [0, 0, 0.3 * (p[0] < u1 - 0.1 and p[2] > SILL + 1)])  # no level top inside the roof


# ================================================================ raised band
def build_band():
    thick = tapered(BAND_LINE, BAND_THICK, (28, 36))
    parts = [(u - BAND_FOOT[0]) / (BAND_FOOT[1] - BAND_FOOT[0]) for u in (BAND_FOOT[0], *(u for u, _ in VEIL_BAND))]
    north, south = BAND_EDGES
    columns = [lambda s, f=f: north(s) + f * (south(s) - north(s)) for f in parts]
    sunk = [(BAND[0][0], LOW_ROOF[0][1] - 0.07), (-13.5, 8.7), (-11.0, 10.2)]
    yield roof_skin("raised band", BAND_LINE, columns, VEIL_BAND, thick, (34, 16), sunk)
    yield build_band_glass()


def build_band_glass():
    """The glass body under the band: a strip under its rim over the hall, and its own front to the street."""
    solid = Solid("band glass")
    (foot, _), (head, high) = BAND_GLASS
    front = lambda h: foot + (head - foot) * max(h, 0) / high
    low = SKIRT + 0.3
    side = [lambda v: BAND_EDGES[0](BAND_LINE.place(v)) + STRIP_BACK, lambda v: BAND_EDGES[1](BAND_LINE.place(v)) - STRIP_BACK]
    nodes = [STRIP_FROM, 4, 6, 8, 10, 13, 16, 19, 22, 25, 28]
    under = lambda v: BAND_LINE.height(v) - BAND_THICK
    rows = [low, *pane_rows(12)]
    kerb, plain = grounded("roof_white"), paint("hall_glass")
    ways = (-1, 1)
    tops = []
    for u_of, way in zip(side, ways):
        stack = lambda v: [np.array([u_of(v), v, h]) for h in (low, under(v) - STRIP_HIGH, under(v), under(v) + 0.5)]
        lines = [stack(v) for v in nodes]
        for a, b in pairwise(lines):
            add(solid, [a[0], b[0], b[1], a[1]], kerb, (way, 0, 0))
            strip = paint("hall_glass", lambda p: (p[1] / GLASS_METRES, glass_t("band", (p[2] - under(p[1])) / STRIP_HIGH + 1)))
            add(solid, [a[1], b[1], b[2], a[2]], strip, (way, 0, 0))
            add(solid, [a[2], b[2], b[3], a[3]], plain, (way, 0, 0))
        u, last = u_of(31), stack(31)
        tall = [np.array([u, 31.0, h]) for h in rows]
        solid.strip(lines[-1][:2], [*tall, last[1]], "roof_white", (way, 0, 0), kerb[1], None, kerb[2])
        a = lines[-1]
        add(solid, [a[1], last[1], last[2], a[2]], strip, (way, 0, 0))
        add(solid, [a[2], last[2], last[3], a[3]], plain, (way, 0, 0))
        face = [np.array([u, front(h), h]) for h in (*rows, 14.75)]
        for k in range(len(rows) - 1):
            painted = glazing("hall_glass", "hall", rows[k], axis=1) if rows[k] >= 0 else plain
            add(solid, [tall[k], face[k], face[k + 1], tall[k + 1]], painted, (way, 0, 0))
        lit = lambda p: (p[1] / GLASS_METRES, glass_t("hall", 0.6))
        solid.strip([tall[-1], *last[1:]], face[-2:], "hall_glass", (way, 0, 0), lit)
        tops.append(([line_[-1] for line_ in lines] + [last[3], face[-1]], [line_[0] for line_ in lines] + [tall[0], face[0]], face, lines[0]))
    (roof_a, foot_a, face_a, back_a), (roof_b, foot_b, face_b, back_b) = tops
    for k in range(len(roof_a) - 1):
        add(solid, [roof_a[k], roof_b[k], roof_b[k + 1], roof_a[k + 1]], UNDER_WHITE, (0, 0, 1))
        add(solid, [foot_a[k], foot_b[k], foot_b[k + 1], foot_a[k + 1]], HIDDEN, (0, 0, -1))
    for k in range(len(face_a) - 1):
        h = face_a[k][2]
        painted = glazing("hall_glass", "hall", h) if h >= 0 else plain
        add(solid, [face_a[k], face_b[k], face_b[k + 1], face_a[k + 1]], painted, (0, 1, 0))
    for k in range(3):
        add(solid, [back_a[k], back_b[k], back_b[k + 1], back_a[k + 1]], HIDDEN, (0, -1, 0))
    return solid


# ================================================================ street side
def sheet_grid(profile, columns):
    """The outer points of a hanging sheet. columns are pairs: u, and a function that moves the profile's v there."""
    line = np.array(profile, float)
    way = np.gradient(line, axis=0)
    out = normalised(np.column_stack([-way[:, 1], way[:, 0]]))
    grid = [[np.array([u, swing(v, h), h]) for v, h in line] for u, swing in columns]
    return grid, [[np.array([0.0, *n]) for n in out] for _ in columns]


def build_sheets():
    """Four long sheets of metal. Each swings out over the next one at its southern end."""
    still = lambda v, h: v
    profiles = SHEET_A, SHEET_B, SHEET_C, SHEET_D
    for i, profile in enumerate(profiles):
        start, end = SHEET_U[i], SHEET_U[i + 1]
        if i:
            start -= SHEET_OVER / 2
        columns = [(start, still)]
        if i < 3:
            end += SHEET_OVER / 2
            after = profiles[i + 1]
            for part in (0, 1 / 3, 2 / 3, 1):
                eased = part * part * (3 - 2 * part)
                far = lambda h, a=after: float(np.interp(-h, [-p[1] for p in a], [p[0] for p in a])) + SHEET_PROUD
                columns.append((end - SHEET_PART * (1 - part), lambda v, h, e=eased, f=far: v + e * max(f(h) - v, 0)))
        else:
            columns.append((end, still))
        grid, out = sheet_grid(profile, columns)
        inner = [[p - SHEET_THICK * n for p, n in zip(*pair)] for pair in zip(grid, out)]
        arc = lambda p: (p[0] / (PANEL[0] * PANEL_TILE[0]), (SHEET_H[0] - p[2]) / PANEL_TILE[1])
        yield skin("street sheet", grid, out, inner, lambda k: paint("sheet", arc), lambda k: paint("sheet", shade=0.8), lambda k: paint("sheet"))


def build_street():
    dark = tint(DARK, "grey_panel")
    foot = SKIRT + 0.15
    rows = GROUND_ROWS
    loop = [(STREET_BODY[0][0], foot), *((STREET_BODY[0][0], z) for z in rows), *STREET_BODY]
    loop += [*((STREET_WALL, z) for z in rows[::-1]), (STREET_WALL, foot)]
    painted = grounded("grey_panel", dark)
    crest = loop.index(STREET_BODY[1])
    look = lambda k: paint("roof_white", shade=0.97) if k < crest else painted
    yield bar("street body", loop, (NORTH + 0.03, HALL_WALLS[0][0] + 0.1), look, lambda m: grounded("metal"), rows)
    yield from build_sheets()
    for u in LOW_BLOCKS:
        yield box(
            "low block",
            u,
            (STREET_WALL - 0.05, LOW_BLOCK_V),
            SKIRT + 0.1,
            LOW_BLOCK_TOP,
            "grey_panel",
            shade=lambda *_: dark,
            swatch={"grey_panel": spot("grey_panel")},
            top_shade=dark,
        )
    for u, (v0, v1) in CANOPIES:
        yield build_canopy(u, v0, v1)
        count = round((u[1] - u[0]) / HALF_BAY)
        for x in np.linspace(u[0] + 0.6, u[1] - 0.6, count + 1):
            top = on([(v0, CANOPY_TOP[0]), (v1, CANOPY_TOP[1])], CANOPY_POST_V) - CANOPY_THICK
            yield post("canopy post", x, CANOPY_POST_V, CANOPY_POST, SKIRT + 0.3, top, "steel", 10)


def build_canopy(u, v0, v1):
    (h0, h1), t = CANOPY_TOP, CANOPY_THICK
    loop = [(v0, h0 - t), (v0, h0), (v1, h1), (v1, h1 - t)]
    return bar("entrance canopy", loop, u, lambda k: paint("canopy_under") if k == 3 else paint("metal"), lambda m: paint("metal"))


# ================================================================ link and interim gates
def build_link():
    """The low link, with the ribbon carried on. It ends square against the international building."""
    (v0, v1), rows, foot = LINK_V, GROUND_ROWS, SKIRT + 0.1
    glass = v0 + GLASS_BACK
    loop = [(v0, foot), *((v0, z) for z in rows), (v0, SILL), (glass, SILL), (glass, HEAD), (v0, HEAD), *LINK_ROOF]
    loop += [*((v1, z) for z in rows[::-1]), (v1, foot)]
    ribbon, roof = loop.index((glass, SILL)), loop.index(LINK_ROOF[0])
    solid = Solid("link")
    lines = [60.3 + HALF_BAY * n for n in range(-38, -34) if RIBBON_BAYS[n] != RIBBON_BAYS[n - 1]]
    cut = [LINK_U[0], *(u for u in lines if LINK_U[0] < u < LINK_U[1]), LINK_U[1]]

    def look(k, u):
        if k == ribbon:
            return ribbon_paint(u)
        return paint("roof_white") if roof <= k < roof + 4 else grounded("wall_cream")

    sweep(solid, loop, [cut] * len(loop), look)
    for u, out in zip(LINK_U, (-1, 1)):
        cap(solid, u, loop, out, lambda m: grounded("wall_cream"), rows)
    yield solid
    u, v, top = LINK_BOX
    yield box("link box", u, v, 9.3, top, "metal", swatch={"metal": spot("metal")})


def rimmed(name, outline, foot, roof, look, cuts=(), rows=(), middle_line=None):
    """A flat-roofed block with a rim round its roof. The deck starts well behind the wall and falls to its middle.

    look(middle, out) paints the walls. cuts are more places along u to divide the walls at, rows more heights.
    """
    solid = Solid(name)
    rim = roof + RIM_HIGH
    levels = sorted({foot, *rows, *(z for z in (*GROUND_ROWS, SPLIT) if foot < z < rim)}) + [rim]
    ring = []
    for a, b in zip(outline, outline[1:] + outline[:1]):
        ring.append(a)
        if abs(a[1] - b[1]) < 1e-9:
            ring += [(u, a[1]) for u in sorted(cuts, reverse=a[0] > b[0]) if min(a[0], b[0]) < u < max(a[0], b[0])]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        out = normalised(np.array([b[1] - a[1], a[0] - b[0], 0.0]))
        for low, high in pairwise(levels):
            corners = [(*a, low), (*b, low), (*b, high), (*a, high)]
            add(solid, corners, look(np.mean(corners, axis=0), out), out)
    inner, deck = inset(outline, RIM_THICK), inset(outline, DECK_IN)
    white = {"uv": lambda p: spot("roof_white")}
    solid.flat(ring, lambda x, y: rim, "roof_white", holes=[inner], **white)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        a, b, c, d = inner[i], inner[j], deck[j], deck[i]
        inward = (*(np.array(d) - a), 0.5)
        add(solid, [(*a, rim), (*b, rim), (*c, roof), (*d, roof)], paint("roof_white", shade=0.95), inward)
    if middle_line is None:
        (u0, v0), (u1, v1) = np.min(deck, axis=0), np.max(deck, axis=0)
        half = min(u1 - u0, v1 - v0) / 2
        middle_line = (
            [(u0 + half, (v0 + v1) / 2), (u1 - half, (v0 + v1) / 2)]
            if u1 - u0 > v1 - v0
            else [((u0 + u1) / 2, v0 + half), ((u0 + u1) / 2, v1 - half)]
        )
    if math.dist(*middle_line[:2]) < 0.05:
        middle_line = middle_line[:1]
    fallen = lambda x, y: any(math.hypot(x - p[0], y - p[1]) < 1e-3 for p in middle_line)
    solid.flat(deck, lambda x, y: roof - DECK_FALL * fallen(x, y), "roof_white", loose=middle_line, **white)
    solid.flat(ring, lambda x, y: foot, "dark_gap", up=False)
    return solid


def rect(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def interim_look(window=None, reach=None, doors=()):
    """Ribbed metal, dark below and light above, with a high strip of windows on the street side alone."""

    def look(middle, out):
        u, _, h = middle
        axis = 0 if abs(out[1]) > 0.5 else 1
        if window and out[1] > 0.5 and window[0] < h < window[1] and reach[0] < u < reach[1]:
            return glazing("ribbon_glass", "high", window[0])
        if out[1] < -0.5 and h < AIR_DOOR[1] and any(abs(u - x) < AIR_DOOR[0] / 2 for x in doors):
            return grounded("dark_gap")
        return ribbed("grey_panel" if h < SPLIT else "metal", axis)

    return look


def build_interim():
    s, foot = SEAM, SKIRT + 0.05
    reach = (277.5, 360.0)
    line_v = -22.8
    bend = [(268.9, -3.0), (268.9, line_v), (276.0, line_v), (314.0, line_v), (367.0, line_v)]
    yield rimmed("raised corridor", RAISED, foot, RAISED_ROOF, interim_look(RAISED_WINDOW, reach), reach, RAISED_WINDOW, bend)
    for i, (v, roof) in enumerate(LINK_ROOFS):
        v = (v[0], v[1] - s) if i == 0 else v
        yield rimmed("lower link", rect((LOWER_LINK_U[0] + s, LOWER_LINK_U[1] - s), v), foot, roof, interim_look())
    reach = (LONG_U[0] + 1.6, LONG_U[1] - 1.5)
    cuts = [*reach, *(u + side * AIR_DOOR[0] / 2 for u in AIR_DOORS for side in (-1, 1))]
    yield rimmed(
        "long corridor", rect(LONG_U, LONG_V), foot, LONG_ROOF, interim_look(LONG_WINDOW, reach, AIR_DOORS), cuts, (AIR_DOOR[1], *LONG_WINDOW)
    )
    for u in BOXES:
        yield rimmed("raised box", rect(u, BOXES_V), foot + 0.1, BOXES_ROOF, interim_look())
    for u, v, roof in STREET_BLOCKS:
        yield rimmed("street block", rect(u, (LONG_V[1] - 0.05, v[1])), foot + 0.1, roof, interim_look())
    light = {"swatch": {"metal": spot("metal")}}
    for u, v, top in SCREENS:
        yield box("screen", u, v, foot + 0.1, top, "metal", **light)
    for u in UNITS:
        yield box("roof unit", (u - 1.3, u + 1.3), UNIT_V, LONG_ROOF - 0.15, UNIT_TOP, "metal", "metal", "dark_gap", **light)
    for u, back in SHORT_STUBS:
        yield from build_stub(u, [(SHORT_STUB_V, 8.75), (back, 8.75)])
    for u, v, top in INTERIM_MASTS:
        foot_h = 8.70 if v < -28 else LONG_ROOF + RIM_HIGH - 0.05
        yield from build_mast(u, v, foot_h, top)


# ================================================================ pictures
def strip_bars(size, places, half, soft=1.2):
    """Straight lines across one side of a strip, that do not wrap."""
    where = np.arange(size) + 0.5
    return np.max([np.clip((half + soft - np.abs(where - p)) / soft, 0, 1) for p in places], axis=0)


def wrapped_bars(size, count, half, soft=1.2):
    return np.max([line(size, size * i / count, half, soft) for i in range(count)], axis=0)


def draw_panes(pixels, sill, head, panes, bars, level, tone, foot_bar=0.0, band=0.0):
    """A row of panes, darker and dimmer at the sill, with bars between them. band is the part of its foot that is teal."""
    up = (np.arange(pixels) + 0.5) / pixels
    part = np.clip((up - band) / (1 - band), 0, 1)
    face = (rgb(sill) + (rgb(head) - rgb(sill)) * part[:, None])[:, None, :] * np.ones((1, GLASS_SHEET, 1))
    for i in range(panes):
        face[:, GLASS_SHEET * i // panes : GLASS_SHEET * (i + 1) // panes] *= 1 + 0.10 * (rng.random() - 0.5)
    colour, half = bars
    frame = wrapped_bars(GLASS_SHEET, panes, half)[None, :] * np.ones((pixels, 1))
    if foot_bar:
        frame = np.maximum(frame, strip_bars(pixels, (0, pixels), foot_bar)[:, None])
    light = level * ((0.65 + 0.35 * part) / 0.825)[:, None, None] * tone * (1 - frame[..., None])
    face = blend(face, rgb(colour), frame)
    face[up < band], light[up < band] = rgb(TEAL), 0
    return face, light


def draw_glass():
    """The glass sheet: colour, and light at night at half the size."""
    colour, glow = blank(GLASS_SHEET, GLASS_SHEET, rgb("#14191C")), np.zeros((GLASS_SHEET, GLASS_SHEET, 3))
    dark, light, blue = "#14191C", "#2A3338", "#1E3034"
    teal, mullion = (TEAL_TOP - SILL) / (BURIED - SILL), (TEAL, 2.8)
    drawn = {
        "ribbon": (dark, light, 8, mullion, 0.45, NEUTRAL, 0, teal),
        "ribbon_dark": (dark, light, 8, mullion, 0.0, NEUTRAL, 0, teal),
        "hall": (blue, light, round(GLASS_METRES / BAR_U), ("#A9ADAE", 3.0), 0.60, WARM, 2.0),
        "band": (blue, light, round(GLASS_METRES / BAR_U), ("#A9ADAE", 3.0), 0.45, WARM),
        "high": (dark, light, 8, ("#6E7577", 2.8), 0.35, COOL),
        "plain": (dark, dark, 1, (dark, 0), 0.0, COOL),
    }
    low = 0
    for name, (pixels, _) in GLASS_STRIPS.items():
        face, shine = draw_panes(pixels, *drawn[name])
        rows = slice(max(low - GUTTER // 2, 0), min(low + pixels + GUTTER // 2, GLASS_SHEET))
        pad = ((low - rows.start, rows.stop - low - pixels), (0, 0), (0, 0))
        colour[rows], glow[rows] = np.pad(face, pad, mode="edge"), np.pad(shine, pad, mode="edge")
        low += pixels + GUTTER
    glow = (glow[0::2, 0::2] + glow[1::2, 0::2] + glow[0::2, 1::2] + glow[1::2, 1::2]) / 4
    return colour, to_srgb(glow)


def draw_skylight():
    """Four by four panes of quiet green glass between paler bars."""
    size, panes = 512, 4
    face = blank(size, size, rgb(SKYLIGHT))
    for i in range(panes):
        for j in range(panes):
            face[size * j // panes : size * (j + 1) // panes, size * i // panes : size * (i + 1) // panes] *= 1 - 0.05 * rng.random()
    frame = np.maximum(wrapped_bars(size, panes, 2.6)[None, :], wrapped_bars(size, panes, 2.6)[:, None])
    return blend(face, rgb(SKYLIGHT_BAR), frame)


def draw_panels():
    """The panel tile in greys, which each material's own colour multiplies, and the relief with its ribs."""
    wide, high = PANEL_PIXELS
    across, up = PANEL_TILE
    face = np.ones((high, wide, 3))
    for i in range(across):
        for j in range(up):  # panels differ by less than 1.5 L*
            face[high * j // up : high * (j + 1) // up, wide * i // across : wide * (i + 1) // across] *= 1 - 0.015 * rng.random()
    soft = 1.2
    half = lambda size, metres: max(JOINT_WIDE / 2 * size / metres - soft / 2, 0)
    joint = np.maximum(
        wrapped_bars(wide, across, half(wide / across, PANEL[0]), soft)[None, :], wrapped_bars(high, up, half(high / up, PANEL[1]), soft)[:, None]
    )
    face = blend(face, np.full(3, JOINT_TONE), joint)
    wide, high = RELIEF_PIXELS
    groove = wrapped_bars(wide, RIBS, 3, 5)[None, :] * np.ones((high, 1))
    groove[: high // 2] = 0
    normal = textures.normal_map(-0.009 * groove, PANEL[0] * across, PANEL[1] * up)
    seam = high // 2
    normal[[0, -1, seam - 1, seam]] = np.array([0.5, 0.5, 1.0])  # the step between the two halves is no slope
    return face, normal


def make_materials():
    make = textures.material
    glass, glow = draw_glass()
    glass, glow = textures.image("glass_colour", glass), textures.image("glass_glow", glow)
    panels, relief_map = draw_panels()
    panels, relief_map = textures.image("panel_colour", panels), textures.image("panel_relief", relief_map, data=True)
    paned = lambda name, rough, **more: make(name, COLOURS[name], rough, base=panels, **more)
    return {
        "roof_white": make("roof_white", COLOURS["roof_white"], 0.90),
        "metal": paned("metal", 0.85, normal=relief_map),
        "veil": paned("veil", 0.55),
        "sheet": paned("sheet", 0.45, metallic=1.0),
        "skylight": make("skylight", roughness=0.35, base=textures.image("skylight", draw_skylight()), glow=SKYLIGHT_GLOW, reflection=2.0),
        "ribbon_glass": make("ribbon_glass", roughness=0.15, base=glass, glow_image=glow, reflection=RIBBON_SHINE),
        "hall_glass": make("hall_glass", roughness=0.12, base=glass, glow_image=glow, reflection=HALL_SHINE),
        "wall_cream": make("wall_cream", COLOURS["wall_cream"], 0.88),
        "grey_panel": paned("grey_panel", 0.60, normal=relief_map),
        "dark_gap": make("dark_gap", COLOURS["dark_gap"], 0.90),
        "canopy_under": make("canopy_under", COLOURS["canopy_under"], 0.70, glow=(0.750, 0.630, 0.480)),
        "steel": make("steel", COLOURS["steel"], 0.55),
    }


# ================================================================ putting it together
def climbed(solid):
    """Takes a shape from the brief's frame into the model's axes: the origin on the apron, and everything on the slope."""
    solid.points = [np.array([u, v + SHIFT, h + CLIMB * u]) for u, v, h in solid.points]
    lean = lambda n: normalised(np.array([n[0] - CLIMB * n[2], n[1], n[2]]))
    solid.triangles = [(ids, m, uvs, [lean(n) for n in normals], shades) for ids, m, uvs, normals, shades in solid.triangles]
    return solid


def shapes():
    yield from build_front()
    yield from build_roof()
    yield from build_stubs()
    yield from build_hall_roof()
    yield from (build_hall_walls(ends) for ends in HALL_WALLS)
    yield build_south_wall()
    yield from build_band()
    yield from build_street()
    yield from build_link()
    if INTERIM_GATES:
        yield from build_interim()


def build():
    solids, totals = [], {}
    for solid in shapes():
        solids.append(climbed(solid))
        totals[solid.name] = totals.get(solid.name, 0) + len(solid.triangles)
    for name, count in totals.items():
        print("PART", name, count, "triangles")
    return to_object("ksjc_terminal_b", solids, make_materials())


# ================================================================ measuring
LEVELS_LEFT = (  # heights over the origin's ground, with the climb in them
    ("metal", 9.8, 10.6),  # the low roof where it runs on under the raised band
    ("grey_panel", 19.3, 19.6),  # the hall's ceiling where it meets the glass end wall, and runs on outside as the overhang
    ("grey_panel", 20.6, 21.0),  # the band's underside where it meets its strip of glass, the same
    ("grey_panel", 16.5, 16.7),  # the same at the corner of the band's glass front
    ("grey_panel", 5.1, 5.3),  # the last stub's underside where it ends in the wall
    ("roof_white", 10.0, 10.2),  # the raised corridor's rim inside the first screen
    ("roof_white", 6.7, 7.3),  # the long corridor's rim inside the raised boxes and the second screen
)
EYE_V = -200.0  # where level rays across the building start


class Site:
    """Asks the finished model questions in the brief's own frame."""

    def __init__(self, model):
        self.probe = measure.Probe(model)

    def down(self, u, v, start=60.0):
        """The height h and the material of what lies under a point."""
        hit = self.probe.hit((u, v + SHIFT, start), (0, 0, -1))
        return (hit[0][2] - CLIMB * u, hit[1]) if hit else (math.nan, None)

    def ahead(self, u, h, v=EYE_V, way=1, reach=1000.0):
        """The v and the material of what a level ray across the building meets."""
        hit = self.probe.hit((u, v + SHIFT, h + CLIMB * u), (0, way, 0), reach)
        return (hit[0][1] - SHIFT, hit[1]) if hit else (math.nan, None)


def runs(places, holds):
    """The stretches of a row of places where something holds: their first and last place."""
    found, start, before = [], None, None
    for place in places:
        if holds(place):
            start = place if start is None else start
            before = place
        elif start is not None:
            found.append((start, before))
            start = None
    return found + ([(start, before)] if start is not None else [])


def measure_terminal(path, out):
    model, report = glb.Glb(path), measure.Report()
    measure.standard(report, model, triangles=150000, side=1024)
    corners = model.corners.reshape(-1, 3)
    u, v, h = corners[:, 0], corners[:, 1] - SHIFT, corners[:, 2] - CLIMB * corners[:, 0]
    last = LONG_U[1] if INTERIM_GATES else CANOPIES[-1][0][1]
    for name, found, wanted in (
        ("least u", u.min(), LINK_U[0]), ("most u", u.max(), last), ("least v", v.min(), LANDING_V[0]), ("most v", v.max(), 40.95),
        ("lowest point under the ground", h.min(), SKIRT),
    ):  # fmt: skip
        report.near(f"extent: {name}, m", found, wanted, 0.10)
    site = Site(model)
    measure_roofs(report, site)
    measure_front(report, site)
    measure_lights(report, site)
    measure_counts(report, model, site)
    measure_night(report, model)
    measure.hidden_levels(report, model, LEVELS_LEFT, spacing=1.0)
    report.write(out)
    return report


def measure_roofs(report, site):
    for name, u, places in (
        ("front slope", 10, ((-11, 13.39), (-8, 13.95), (-5, 15.08), (-2, 17.25), (0, 19.03))),
        ("hall roof", 140, ((12, 18.93), (16.5, 19.29), (25, 17.82), (31, 14.78))),
        ("raised band", 197, ((-14, 10.77), (-6, 13.34), (2, 18.21), (16, 21.44), (30, 17.90))),
        ("low roof", 10, ((-16, 10.05),)),
        ("stub roof", STUBS[5], ((-20, 8.70), (-26, 8.52))),
        ("trough", 70, ((5, TROUGH), (8.3, LEDGE_TOP))),
        ("link roof", -270, ((-16, 9.45), (-4, 9.80))),
        ("entrance canopy", 140, ((39.2, 4.95),)),
        ("south wall top", 261.45, ((1, 18.90), (5, 18.60), (10.5, 18.18))),
    ):
        for v, h in places:
            report.near(f"{name} at u {u}, v {v}, m", site.down(u, v)[0], h, 0.10)
    if INTERIM_GATES:
        for u, h in ((270, 8.85), (340, 8.85), (385, 7.40), (445, 5.25), (512, 7.42), (600, 5.25)):
            report.near(f"interim roof at u {u}, m", site.down(u, -24)[0], h, 0.10)
    ridge = [site.down(u, 0)[0] + CLIMB * u for u in (-250, 250)]
    report.near("the climb: ridge at u 250 over u -250, m", ridge[1] - ridge[0], 1.525, 0.03)
    for u, h in ((150, 11.4), (250, 11.0)):
        v = 38.5
        rows = [z for z in np.arange(5.2, 14, 0.01) if site.ahead(u, z, v, -1)[1] == "veil"]
        report.near(f"the veil's lowest edge at u {u}, m", min(rows, default=math.nan), h, 0.10)


def measure_front(report, site):
    v, name = site.ahead(10, 11.2)
    report.near(f"level ray at u 10, h 11.2 meets {name}, at v", v if name == "dark_gap" else math.nan, GAP_V, 0.10)
    for h, wanted, place in ((2, "wall_cream", -17.2), (7, "ribbon_glass", -17.0), (9.5, "metal", -18.2)):
        v, name = site.ahead(100, h)
        report.near(f"level ray at u 100, h {h} meets {name}, wanted {wanted}, at v", v if name == wanted else math.nan, place, 0.10)
    for name, h, wanted in (("foot of the ribbon", 4.85, "wall_cream"), ("head of the wall", 4.95, "ribbon_glass")):
        report.near(f"{name}: {site.ahead(100, h)[1]}, wanted {wanted}", int(site.ahead(100, h)[1] == wanted), 1, 0)
    for u, wanted in ((8, "blade over the ribbon"), (150, "blade over the ribbon")):
        report.near(f"{wanted} at u {u}, v", site.ahead(u, 8.03)[0], -18.9, 0.25)


def measure_lights(report, site):
    """The skylights along a line at v -5: a pair at each bay line and the two glazed groups."""
    found = runs(np.arange(-262, 262, 0.05), lambda u: site.down(u, -5)[1] == "skylight")
    wide = [b - a for a, b in found if b - a > 5]
    report.near("skylights: narrow runs", len(found) - len(wide), 40, 0)
    report.near("skylights: glazed bays", len(wide), 8, 0)
    report.near("skylights: narrowest glazed bay, m", min(wide, default=0), 16.6, 0.10)
    report.near("skylights: widest tick, m", max((b - a for a, b in found if b - a <= 5), default=0), TICK_WIDE, 0.10)


def measure_counts(report, model, site):
    stub = lambda v: lambda u: site.ahead(u, 7.8, v - 5, reach=5.5)[1] == "wall_cream"
    along = np.arange(-262, 262, 0.1)
    report.near("stubs", len(runs(along, stub(STUB_ROOF[0][0]))), 12, 0)
    if INTERIM_GATES:
        report.near("interim stubs", len(runs(np.arange(262, 637, 0.1), stub(SHORT_STUB_V))), 2, 0)
    masts = runs(np.arange(-262, 637, 0.05), lambda u: site.ahead(u, 14, -35, reach=8.5)[1] == "steel")
    report.near("masts", len(masts), 19 if INTERIM_GATES else 12, 0)
    for name, first, last, h, wanted in (("concourse", -90, 90, 2.0, 14), ("hall", 190, 261.2, 2.0, 7)):
        deep = runs(np.arange(first, last, 0.1), lambda u, z=h: (lambda s: s[1] == "dark_gap" and s[0] > -16)(under_stubs(site, u, z)))
        report.near(f"open bays, {name}", len(deep), wanted, 0)
    tops = [site.down(u, v, 60)[0] for u, v, _ in INTERIM_MASTS] if INTERIM_GATES else []
    for (u, _, top), found in zip(INTERIM_MASTS, tops):
        report.near(f"mast top at u {u}, m", found, top, 0.10)
    report.near("mast top at u 30.3, m", site.down(30.3, MAST_V)[0], MAST_TOP, 0.10)


def under_stubs(site, u, h):
    """What a level ray meets from just in front of the wall, behind the posts and landings."""
    return site.ahead(u, h, FRONT - 1.0)


def measure_night(report, model):
    """Which materials glow, and which must not."""
    for made in model.materials:
        shine = max(made.get("emissiveFactor", (0, 0, 0)))
        if made["name"] in ("roof_white", "metal", "veil", "sheet", "wall_cream", "dark_gap", "steel", "grey_panel"):
            report.near(f"{made['name']}: glow", shine, 0, 0)
        else:
            report.at_least(f"{made['name']}: glow", shine, 0.05)
    glow = model.materials[model.material_named("skylight")].get("emissiveFactor", (0, 0, 0))
    for channel, found, wanted in zip(("red", "green", "blue"), glow, (0.072, 0.068, 0.062)):
        report.near(f"skylight: glow, {channel}", found, wanted, 0.001)
    for name, factor in (("ribbon_glass", 2.3), ("hall_glass", 5.5), ("skylight", 2)):
        shine = model.materials[model.material_named(name)].get("extensions", {}).get("KHR_materials_specular", {})
        found = shine.get("specularFactor", 1) * min(shine.get("specularColorFactor", [1, 1, 1]))
        report.near(f"{name}: reflection strength", found, factor, 0.01)


# ================================================================ stills
def sun(bearing, high):
    return views.turn_of(bearing, AXIS), high


NOON, AFTERNOON, MORNING = sun(180, 55), sun(235, 40), sun(100, 35)


def eye(u, v, h):
    """A camera's place or target. It takes the origin's shift, never the climb."""
    return u, v + SHIFT, h


def field(distance, height, view=60):
    """From the airfield on bearing 229, looking back at u 200."""
    return {"eye": eye(200, -distance, height), "target": eye(200, 0, 9), "view": view, "size": (1920, 1080), "light": AFTERNOON}


CAB = {"eye": eye(175.0, -861.3, 26.3), "size": (1920, 1080), "light": AFTERNOON}
NIGHT = {"night": True, "exposure": 0}
DAY = {"exposure": -0.7}
SOUTH_WEST = views.photo(eye(509.2, -647.2, 74.2), 126.04, -2.61, -0.82, 4019, (2776, 1695), crop=(330, 880, 2776, 1170))
AIRCRAFT = views.photo(eye(-103.9, -306.8, 35.5), 85.13, -4.67, 0.85, 1048, (1352, 1013), crop=(0, 455, 1352, 570))
VIEWS = {
    "tb_01_south_west": {**SOUTH_WEST, "light": sun(190, 50), **DAY},
    "tb_02_aircraft": {**AIRCRAFT, "overcast": True},
    "tb_03_cab": {**CAB, "target": eye(170, 0, 8), **DAY},
    "tb_03_cab_night": {**CAB, "target": eye(170, 0, 8), **NIGHT},
    "tb_03z_cab_middle": {**CAB, "target": eye(170, 0, 8), "view": 15, **DAY},
    "tb_03z_cab_north": {**CAB, "target": eye(-20, 0, 8), "view": 15, **DAY},
    "tb_03z_cab_south": {**CAB, "target": eye(480, 0, 8), "view": 15, **DAY},
    "tb_03n_cab_middle": {**CAB, "target": eye(170, 0, 8), "view": 15, **NIGHT},
    "tb_04_300_low": {**field(300, 5), **DAY},
    "tb_04_300_high": {**field(300, 40), **DAY},
    "tb_04_1000_low": {**field(1000, 5, 15), **DAY},
    "tb_04_1000_high": {**field(1000, 40, 15), **DAY},
    "tb_05_plan_north": {"eye": eye(-130, 5, 300), "yaw": 90, "pitch": -90, "flat": 330, "size": (1650, 420), "light": NOON, **DAY},
    "tb_05_plan_middle": {"eye": eye(170, 5, 300), "yaw": 90, "pitch": -90, "flat": 330, "size": (1650, 420), "light": NOON, **DAY},
    "tb_05_plan_south": {"eye": eye(470, 5, 300), "yaw": 90, "pitch": -90, "flat": 330, "size": (1650, 420), "light": NOON, **DAY},
    "tb_06_hall_dusk": {"eye": eye(330, 95, 6), "target": eye(200, 25, 9), "size": (1920, 1080), **NIGHT},
    "tb_06_hall_day": {"eye": eye(330, 95, 6), "target": eye(200, 25, 9), "size": (1920, 1080), "light": MORNING, **DAY},
    "tb_06b_hall_north": {"eye": eye(60, 85, 5), "target": eye(140, 30, 10), "size": (1920, 1080), "light": MORNING, **DAY},
    "tb_06c_hall_front": {"eye": eye(185, 110, 12), "target": eye(185, 30, 9), "view": 80, "size": (1920, 1080), "light": MORNING, **DAY},
    "tb_07_street_north": {"eye": eye(-330, 60, 3), "target": eye(-180, 12, 9), "size": (1920, 1080), "light": MORNING, **DAY},
    "tb_08_front": {"eye": eye(235, -70, 12), "target": eye(215, -10, 10), "size": (1920, 1080), "light": AFTERNOON, **DAY},
    "tb_08_interim": {"eye": eye(470, -70, 12), "target": eye(450, -10, 5), "size": (1920, 1080), "light": AFTERNOON, **DAY},
    "tb_08b_south_end": {"eye": eye(330, -60, 22), "target": eye(255, 5, 9), "size": (1920, 1080), "light": sun(190, 45), **DAY},
    "tb_08c_band": {"eye": eye(150, -40, 34), "target": eye(197, 5, 15), "size": (1920, 1080), "light": AFTERNOON, **DAY},
    "tb_08d_interim_street": {"eye": eye(500, 45, 14), "target": eye(470, -20, 4), "size": (1920, 1080), "light": MORNING, **DAY},
    "tb_08e_north_end": {"eye": eye(-300, -70, 20), "target": eye(-245, 0, 9), "size": (1920, 1080), "light": AFTERNOON, **DAY},
    "tb_09_silhouette": {"eye": eye(200, -3000, 10), "target": eye(170, 0, 10), "view": 18, "size": (1920, 400), "silhouette": True},
}


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    far = 6000
    corner = [
        (x, y, CLIMB * min(max(x, -700), 1000))
        for x, y in ((-far, -far), (-700, -far), (1000, -far), (far, -far), (-far, far), (-700, far), (1000, far), (far, far))
    ]
    views.fixture("ground", (0.16, 0.16, 0.15), corner, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)])
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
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
        manifest.install(REPO / "scenery" / "KSJC", "KSJC", path, ENTRY, version=VERSION)
    if report.failed:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
