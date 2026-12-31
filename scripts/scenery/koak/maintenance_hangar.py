"""KOAK Oakland Maintenance Center hangar: two tall halls beside a low core, bridged by white trusses that stand above the roof.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/koak/maintenance_hangar.py -- --out .tmp/scenery/koak

    --out DIR      where the GLB, maintenance_hangar_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --masses       only the big shapes, in one grey, for judging the silhouette
    --break NAME   build it wrong on purpose, to see a check fail: "tie" leaves one bar out, "mirror" turns the western wing inside out

How it is put together: each wing is one closed shape, from roof to skirt, with the step along its gables' dark line, the eave
and the stepped door leaves in it. The middle roof with its two walls, the low core, the office and the annex are one closed
shape each. Every truss bar is a closed box of its own, cut where it meets a roof, a wall or another bar. Plant, ducts,
stairs, sheds and lamps are plain closed shapes that end inside what carries them. The GLB is then read back from disk and
measured.

Its images are drawn here too: corrugated sheet (colour and relief), flat sheets with their joints and block courses, the
roof's laps, and the office's windows. The dark patches of the roofs are vertex colour. Nothing gives light at night.

Axes: metres, Z up, the middle of the hangar roof at ground level is the origin. +X (u) points to compass bearing 48.4, along
the trusses to the north-east doors, and +Y (v) to 318.4, toward the apron. The halves mirror each other about u 0.

Sources in the comments: "brief" is docs/modelling/briefs/koak-maintenance-hangar.md. L is lidar, M measured on solved photos,
F read off photos, S settled in the brief without a source, I inferred, "chosen" a choice made here.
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
from common.mesh import GROUND_ROWS, Solid, box, carry, chain, extrude, ground_shade, normalised, pillar, prism, relief, to_object, upright

# ---------------------------------------------------------------- where it stands
AXIS = 48.4  # bearing of +X (dossier, L)
LATITUDE, LONGITUDE = 37.7178486, -122.2094077  # middle of the hangar roof (dossier, L)
SKIRT = -5.0  # brief
SUNK = 0.03  # how far a block goes on into the one it meets, so that no two shapes share an edge (brief)

# ---------------------------------------------------------------- wings: |u| and height of the roof (L)
ROOF = ((17.60, 19.62), (54.55, 29.69), (76.50, 27.70), (78.75, 24.75))  # inner edge, ridge, eave, drip edge
(INNER_U, _), (RIDGE_U, RIDGE), (EAVE_U, EAVE), (DRIP_U, DRIP) = ROOF
ROOF_V, EDGE = 66.75, 0.30  # L, S: the depth of the white band at the gables and the inner edge
WALL_U, LOWER_V, UPPER_V = 18.0, 66.57, 66.40  # the inner walls; the gables under and over the dark line (L)
LINE_AT, LINE_SLOPE, LINE_HIGH, LEDGE_FALL = 15.50, 0.1235, 0.20, 0.05  # the dark line's height at |u| 0, and its slope (L)
STRIP_U, SKIRT_TOP = (76.10, 76.45), 3.1  # the dark strip beside the doors, the blue-grey band (M)
# The band's lower edge, and the underside of the roof behind it: |u| and height. It turns down under the slanting eave (chosen).
UNDER = ((INNER_U, 19.32), (RIDGE_U, 29.39), (STRIP_U[1], 27.4045), (76.95, 26.81))

# ---------------------------------------------------------------- doors: leaf by leaf, v from and to, and |u| of the face (L)
LEAVES = (
    (-66.1, -44.3, 76.95), (-44.3, -22.35, 77.60), (-22.35, -0.3, 78.25), (-0.3, 21.8, 78.25), (21.8, 43.55, 77.60), (43.55, 66.1, 76.95),
)  # fmt: skip
SHEETS, LEVEL_JOINT, UPPER_TONE = 6, 2.6, 0.95  # sheets of 3.66 m in a leaf (S), M, F
EAVE_TONE, EAVE_FADE = 0.80, 1.5  # the shade under the eaves, and how far down it reaches (brief)

# ---------------------------------------------------------------- the middle roof (L)
MIDDLE_V, MIDDLE_U, MIDDLE_TOP, MIDDLE_FALL = (12.55, 41.40), 44.40, 26.92, 0.05
MIDDLE_WALLS = (12.85, 41.05)  # v (I, M)
# Slanting struts outside its walls: |u|, height at the wall, v of the lower end at the north and the south wall (L).
MIDDLE_STRUTS = ((0.0, 23.4, 49.3, 4.55), (9.15, 23.4, 49.3, 4.55), (24.7, 26.4, 49.4, 4.5), (31.9, 26.3, 48.8, 5.1))

# ---------------------------------------------------------------- trusses (L)
PLANES = [58.94 - 9.145 * k for k in (0, 1, 2, 5, 6, 7, 8, 9, 11, 12, 13)]
GROUPS = (PLANES[:3], PLANES[3:6], PLANES[6:8], PLANES[8:])
BAYS = [pair for group in GROUPS for pair in pairwise(group)]  # the planes on both sides of each bay, v falling
BRACED = ((PLANES[2], PLANES[1]), (PLANES[3], PLANES[4]), (PLANES[7], PLANES[6]), (PLANES[8], PLANES[9]))  # planes a and b
EDGE_PLANES = (PLANES[2], PLANES[3])  # they stand in the middle roof's edge, and only what is above it is built
KINK_U, KINK, CHORD_END = 18.30, 34.10, (56.0, 29.30)  # the top chord's middle line
CHORD, POST, DIAGONAL, STRUT, TIE, K_BAR = (0.45, 0.40), 0.30, 0.40, 0.25, 0.22, 0.25  # wide and high, else square
DIAGONAL_FOOT, OUTER_STRUT, CORE_STRUT = (17.25, 17.15), ((39.10, 25.45), (36.50, 31.75)), ((9.45, 16.3), (12.15, 22.10))
CHORD_TIES, LOW_TIES = (0.0, 9.15, 18.30, 27.45, 36.50, 45.55), ((18.30, 25.65), (6.10, 28.05), (12.15, 22.00))
CHORD_ZIGZAG = ((0.0, "b"), (9.15, "a"), (18.30, "b"), (27.45, "a"), (36.50, "b"), (45.55, "a"), (54.0, "b"))
DIAGONAL_ZIGZAG = ((0.0, "a", 34.1), (6.10, "b", 28.05), (12.15, "a", 22.0), (17.25, "b", 17.15))
INSIDE, IN_ROOF, APART = 0.002, 0.05, 0.025  # a bar's end inside another bar, and inside roof, deck or wall (brief); chosen
TIE_UNDER, ZIGZAG_UNDER = 0.10, 0.14  # how far the tops of ties and zigzags lie under the chord's top (brief)
MASTS, MAST, MAST_TOP = ((46.4, 59.3), (46.4, 3.85), (46.4, -60.1)), 0.10, 36.4  # the lidar has 3.9: 5 cm clear of the chord's side

# ---------------------------------------------------------------- core and its plant (L)
CORE_V, DECK, DECK_MIDDLE = (-65.7, 59.45), 16.38, 16.25
PARAPET, PARAPET_TOP, DECK_FROM = 16.5, 0.20, 0.65  # the north wall's top; how wide it is, and where the deck begins behind (chosen)
CORE_WINDOWS, CORE_WINDOW, CORE_WINDOW_Z = (-10.0, 6.2, 12.9), (1.3, 0.9), 14.2  # M, S, M
# Whatever ends inside another shape goes on down below the ground (chosen): seen edge-on, a level foot inside the building draws a
# line through the walls before it, however far behind them it lies. The feet differ, so that no two lie in one plane.
CORE_FOOT, MIDDLE_FOOT, PLANT_FOOT = SKIRT + 0.1, SKIRT + 0.2, SKIRT + 0.3
PLANT_BOXES = (  # u, v, top
    ((-9.2, -6.3), (-1.9, 4.2), 19.75), ((-3.9, -0.6), (-1.9, 4.2), 20.5), ((0.0, 3.4), (-1.9, 4.2), 20.5), ((4.8, 7.8), (-1.9, 4.2), 19.75),
    ((-17.5, -6.5), (5.0, 6.4), 19.35), ((5.5, 17.5), (5.0, 6.4), 19.35), ((-5.3, 0.0), (-62.2, -57.4), 21.0),
    ((-8.1, -5.4), (-63.3, -57.5), 19.05), ((-14.0, -9.6), (-65.0, -62.6), 19.2), ((-9.0, -6.6), (-23.5, -19.7), 18.9),
    ((8.5, 14.0), (-21.8, -19.3), 18.15), ((8.5, 14.0), (-16.7, -14.3), 18.15), ((8.5, 14.0), (-12.2, -9.5), 18.15),
)  # fmt: skip
PLANT_DUCTS = (  # outlines, anticlockwise, and top: each bent duct is one shape
    (((-17.5, 10.8), (-3.4, 10.8), (-3.4, 4.17), (-1.5, 4.17), (-1.5, 12.4), (-17.5, 12.4)), 19.3),
    (((1.2, 4.17), (3.0, 4.17), (3.0, 10.8), (17.5, 10.8), (17.5, 12.4), (1.2, 12.4)), 19.3),
    (((1.0, -4.9), (15.9, -4.9), (15.9, -10.4), (17.5, -10.4), (17.5, -3.2), (1.0, -3.2)), 19.8),
    (((-17.5, -10.4), (-2.0, -10.4), (-2.0, -8.8), (-1.7, -8.8), (-1.7, -1.87), (-3.4, -1.87), (-3.4, -8.8), (-17.5, -8.8)), 19.2),
)
HOOD, HOOD_PIPE, HOOD_HIGH = 1.3, 0.6, 0.5  # radii (L, S), S
CORE_HOODS, ANNEX_HOODS = (((16.7, -20.3), (16.7, -14.8), (16.7, -10.7)), 23.1), (((-6.5, 61.3), (-6.5, 64.1)), 14.2)

# ---------------------------------------------------------------- ducts on the wings (L): tops are heights over the roof
RIDGE_DUCTS = (((60.2, 61.5), (-30.6, 30.6), 1.40), ((-63.7, -62.3), (-30.6, 34.6), 1.37))
CROSS_DUCTS = (  # the middle line, from inside the ridge duct over the ridge to the core, and top
    (((60.26, 0.0), (54.55, 0.0), (43.0, 0.0), (32.0, -9.65), (17.6, -9.65), (16.6, -9.65)), 1.55),
    (((-62.36, 2.0), (-54.55, 2.0), (-45.0, 2.0), (-32.0, -9.65), (-17.6, -9.65), (-16.6, -9.65)), 1.50),
)
CROSS_DUCT_WIDE, DUCT_TAIL = 1.6, 19.1  # at the core its foot comes down into the ducts there (chosen)

# ---------------------------------------------------------------- office (M, L)
OFFICE_U, OFFICE_V, OFFICE_TOP = 18.55, (-89.05, -65.7), 20.42
RECESS_U, RECESS_V = 7.75, -87.85
OUTER_BAY, OUTER_BAY_TOP, OUTER_BAY_DEEP = (9.6, 16.8), 19.5, 0.80
INNER_BAY, INNER_BAY_TOP, INNER_BAY_DEEP = (0.65, 5.70), 19.7, 0.10
WINDOW_ROWS, ENTRANCE_TOP = ((1.6, 3.1), (8.4, 9.9), (13.0, 14.5), (17.2, 18.7)), 3.35  # the lowest in the outer bays only
CANOPY_U, CANOPY_V, CANOPY = 7.2, -90.2, (3.4, 4.4)
PIPES, PIPE, PIPE_TOP = ((19.1, -67.4), (19.1, -68.8), (19.1, -70.2)), 0.30, 21.5

# ---------------------------------------------------------------- annex, sheds, stairs, lamps
ANNEX_U, ANNEX_V, ANNEX_TOP, ANNEX_SKIRT = 18.6, 81.15, 7.46, 1.5  # L, F
ROLLERS_E, ROLLERS_N, ROLLER_TOP = ((73.0, 76.9), (77.7, 80.8)), ((-9.5, -4.9), (-0.9, 2.7)), 5.4  # v; u (M)
ANNEX_BOX = ((-1.9, 3.5), (63.2, 66.4), 9.9)  # L
SHEDS = (((-53.0, -22.5), (-69.2, SUNK - LOWER_V), 4.0), ((26.4, 34.8), (LOWER_V - SUNK, 71.9), 3.8))  # L
# Stairs: the two places along the way they climb (outer edge and inner edge of the landings), at both ends, and across it.
STAIRS = (
    {"axis": 0, "high": (-41.4, -43.6), "low": (-49.5, -47.4), "across": (67.0, 69.8)},
    {"axis": 1, "high": (67.0, 69.0), "low": (74.6, 72.2), "across": (40.3, 43.3)},
)  # L
LANDINGS, FLIGHT_WIDE, STAIR_THICK, STAIR_POST, RAIL, RAIL_OVER = (12.1, 9.3, 6.3, 3.2), 1.2, 0.20, 0.15, 0.08, 1.05  # L, S
RAIL_POST, RAIL_POST_OVER = 0.12, 0.08  # its uprights: 2 cm thicker on each side, so that no two faces share a plane; how far over it (chosen)
STAIR_TONE, STAIR_FOOT = 0.50, -1.5  # brief; how far the lowest flight goes on below the ground (chosen)
LAMPS = ((69.5, 24.8), (47.2, 21.8), (25.5, 20.15))  # |u| and height, on the north-west gables (L)
LAMP_BAR, LAMP_THICK, LAMP_OUT, LAMP_BOX = 3.4, 0.08, 0.6, (0.45, 0.35, 0.30)  # S

# Level faces hidden within 0.6 m behind an outer face that stay (chosen): material, and between which heights.
LEVELS_LEFT = (
    ("truss_white", 30.4, 34.25),  # the ends of ties and zigzags inside the bars they meet, in the same paint
    ("roof_white", DECK_MIDDLE - 0.01, DECK + 0.01),  # the deck under the plant on it, which runs on outside in the same paint
    ("roof_white", 28.3, RIDGE),  # a wing's roof under the ducts on it, likewise
    ("roof_white", 19.79, 19.81),  # the top of the south-east duct where a hood's pipe stands through its end (brief's places)
)

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
PAINTS = {
    "roof": ("roof_white", "#D9DAD8", 0.90, 1),
    "wall": ("wall_white", "#E4E5E3", 0.55, 1),
    "plain": ("plain_white", "#DFE0DE", 0.60, 1),
    "truss": ("truss_white", "#D9DAD8", 0.60, 1),
    "skirt": ("skirt_blue", "#98A3AF", 0.65, 1),
    "plant": ("plant_grey", "#B9BDBF", 0.65, 1),
    "panel": ("office_panel", "#A7ACAB", 0.55, 1),
    "glass": ("office_glass", "#1E3034", 0.15, 5.5),
    "canopy": ("canopy_blue", "#7389AA", 0.60, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
}
DRAWN = ("roof", "wall", "plain", "glass")  # their colour is in an image
UNDERSIDE = 0.80  # shade of edges' undersides (brief)
GLASS_HEAD, BARS, BLIND = "#2A3338", "#8F9498", "#6B6862"  # brief; look guide, section 4
PATCH_SHARE, PATCH_RADIUS, PATCH_TONES = 0.10, (1.8, 4.0), (0.88, 0.94)  # a tenth of the surface, at most 5 L* darker (brief)

# ---------------------------------------------------------------- images: pixels, metres
CORRUGATION, CORRUGATION_WIDE, RIBS, RIB_SLOPE, SHEET_TONES = 512, 4.8, 16, 0.25, (0.985, 1.0, 0.975, 0.992)  # brief; 1.5 L*
ROOF_TILE, ROOF_WIDE, LAP_EVERY, LAP = 1024, 16.0, 2.0, 0.96  # brief
PLAIN, SHEET_WIDE, COURSE, COURSES = 1024, 3.66, 0.6, 12  # brief: two sheets, or twelve courses, to one picture width
JOINT, JOINT_WIDE, SEAM, SEAM_WIDE, COURSE_JOINT = 0.92, 0.03, 0.70, 0.05, 0.95  # brief, but SEAM and JOINT_WIDE chosen
# Rows of the plain sheet, from the bottom up: ordinary door sheets under and over the level joint, the same with the seam
# between the two middle leaves at the picture's edge, and the block courses, whose lines run upward.
BANDS = {"low": (16, 208), "high": (240, 304), "seam low": (336, 528), "seam high": (560, 624), "courses": (672, 1008)}
PLAIN_SPOT = (0.25, sum(BANDS["high"]) / 2 / PLAIN)  # the middle of a sheet
ROOF_SPOT = (LAP_EVERY / 2 / ROOF_WIDE, 0.5)  # between two laps
SPOTS = {"plain": PLAIN_SPOT, "roof": ROOF_SPOT}
GLASS, PANES, BAR_WIDE = 512, 6, 0.06  # three rows of windows and one of entrance glass, a quarter of the height each
rng = np.random.default_rng(577)


# ================================================================ heights and places
def roof(u):
    """Height of the wings' roof."""
    return float(np.interp(abs(u), *zip(*ROOF)))


def under(u):
    """Height of the roof's underside at gables and inner edge."""
    return float(np.interp(abs(u), *zip(*UNDER)))


def deck(u):
    """Height of the core's roof."""
    return DECK_MIDDLE + (DECK - DECK_MIDDLE) * abs(u) / WALL_U


def dark_line(u):
    """Height of the upper edge of the dark line on the gables."""
    return LINE_AT + LINE_SLOPE * abs(u)


def spread(material, p, out=(0, 0, 1)):
    """The place in the texture of a point on a large surface."""
    if material == "wall":
        return (p[1] if abs(out[0]) > 0.5 else p[0]) / CORRUGATION_WIDE, p[2] / CORRUGATION_WIDE
    if material == "roof":
        return p[0] / ROOF_WIDE, p[1] / ROOF_WIDE
    return SPOTS.get(material, (0.5, 0.5))


def patches(low, high):
    """Soft dark patches on a tenth of a rectangle seen from above: middle, radius and tone of each, none near its edge."""
    low, high = np.array(low, float), np.array(high, float)
    found, wanted = [], PATCH_SHARE * np.prod(high - low)
    for _ in range(4000):
        radius = rng.uniform(*PATCH_RADIUS)
        margin = 1.35 * radius + 0.3
        middle = rng.uniform(low + margin, high - margin)
        if all(np.linalg.norm(middle - other) > 1.4 * (radius + r) for other, r, _ in found):
            found.append((middle, radius, rng.uniform(*PATCH_TONES)))
        if sum(math.pi * (0.75 * r) ** 2 for _, r, _ in found) > wanted:
            break
    return found


def patched(solid, outline, height, spots):
    """A roof seen from above, darker inside each patch: full tone on an inner ring of points, none on an outer one."""
    tones = {}
    for middle, radius, tone in spots:
        start = rng.uniform(0, 2 * math.pi)
        for count, reach, shade in ((5, 0.5, tone), (8, 1.0, 1.0)):
            for turn in start + 2 * math.pi * np.arange(count) / count:
                p = middle + radius * reach * rng.uniform(0.8, 1.25) * np.array([math.cos(turn), math.sin(turn)])
                tones[tuple(np.round(p, 3))] = shade
    shade = lambda p: tones.get(tuple(np.round(np.asarray(p[:2], float), 3)), 1.0)
    solid.flat(outline, height, "roof", loose=list(tones), uv=lambda p: spread("roof", p), shade=shade)


def rectangle(x, y):
    return [(x[0], y[0]), (x[1], y[0]), (x[1], y[1]), (x[0], y[1])]


# ================================================================ wings
class Wing:
    """One hall as one closed shape. A place in it is given by |u|, v and height; side puts it east (1) or west (-1)."""

    ROWS = (SKIRT, *GROUND_ROWS, LEVEL_JOINT, SKIRT_TOP)  # on every wall, so that all meet corner to corner
    DOOR_ROWS = (*ROWS, DRIP - EAVE_FADE, DRIP)
    COLUMNS = (WALL_U, *STRIP_U, LEAVES[0][2])  # of the gables

    def __init__(self, side):
        self.side, self.solid = side, Solid("wing")
        self.top()
        for end in (1, -1):
            self.band(end)
            self.gable(end)
        self.underside()
        self.doors()
        self.inner_wall()
        self.bottom()

    def at(self, a, v, z):
        return upright(self.side * a, v, z)

    def way(self, a, v, z):
        return np.array([self.side * a, v, z], float)

    def patch(self, left, right, material, facing, *, uv=None, tone=None):
        """Fills the space between two lines of points."""
        uv = uv or (lambda p: spread(material, p, facing))
        shade = lambda p: ground_shade(p[2]) * (tone(p) if tone else 1.0)
        if len(left) == len(right) == 2:
            corner = [left[0], right[0], right[1], left[1]]
            self.solid.face(corner, material, [uv(p) for p in corner], None, [shade(p) for p in corner], facing)
        else:
            self.solid.strip(left, right, material, facing, uv, None, shade)

    def top(self):
        for (a, _), (b, _) in pairwise(ROOF[:3]):
            x = sorted((self.side * a, self.side * b))
            # The western wing stays clean, as the aerial photos have it.
            spots = patches((x[0], -ROOF_V), (x[1], ROOF_V)) if self.side > 0 else []
            patched(self.solid, rectangle(x, (-ROOF_V, ROOF_V)), lambda x, y: roof(x), spots)
        lines = [[self.at(a, v, z) for a, z in ROOF[2:]] for v in (-ROOF_V, ROOF_V)]
        self.patch(*lines, "roof", self.way(1, 0, 1))

    def band(self, end):
        """The white edge of the roof over a gable, with the closed end of the eave."""
        v = end * ROOF_V
        lower = [*(self.at(a, v, z) for a, z in UNDER), self.at(UNDER[-1][0], v, DRIP), self.at(DRIP_U, v, DRIP)]
        self.patch([self.at(a, v, z) for a, z in ROOF], lower, "plain", self.way(0, end, 0))
        # The inner side of the eave's end, down to the gable's ledge.
        a = UNDER[-1][0]
        outer = [self.at(a, v, DRIP), self.at(a, v, under(a))]
        inner = [self.at(a, end * w, z) for w, z in ((LOWER_V, DRIP), (UPPER_V, self.ledge(a, True)), (UPPER_V, dark_line(a)), (UPPER_V, under(a)))]
        self.patch(outer, inner, "plain", self.way(-1, 0, 0), tone=lambda p: UNDERSIDE)

    def ledge(self, a, inner):
        """Height of the step along the dark line, at the upper or the lower wall. Beside the doors it meets the eave's underside."""
        if inner:
            return dark_line(a) - LINE_HIGH
        return DRIP if a == self.COLUMNS[-1] else dark_line(a) - LINE_HIGH - LEDGE_FALL

    def gable(self, end):
        """The end wall: skirt band, sheet and dark strip up to the ledge, the dark line on it, and the wall above."""
        out, low, high = self.way(0, end, 0), end * LOWER_V, end * UPPER_V
        for a, b in pairwise(self.COLUMNS):
            strip = (a, b) == STRIP_U
            for z0, z1 in pairwise(self.ROWS):
                lines = [[self.at(c, low, z) for z in (z0, z1)] for c in (a, b)]
                self.patch(*lines, "dark" if strip else "skirt", out)
            rows = lambda c: [z for z in self.DOOR_ROWS[:-1] if z >= SKIRT_TOP and (z == SKIRT_TOP or c == self.COLUMNS[-1])]
            lines = [[self.at(c, low, z) for z in (*rows(c), self.ledge(c, False))] for c in (a, b)]
            self.patch(*lines, "dark" if strip else "wall", out)
        ends = (self.COLUMNS[0], self.COLUMNS[-1])
        ledge = [self.at(a, high, self.ledge(a, True)) for a in ends]
        self.patch(ledge, [self.at(a, low, self.ledge(a, False)) for a in self.COLUMNS], "plain", self.way(0, end, 1))
        line = [self.at(a, high, dark_line(a)) for a in ends]
        self.patch(ledge, line, "dark", out)
        self.patch(line, [self.at(a, high, under(a)) for a in (WALL_U, *(a for a, _ in UNDER[1:]))], "wall", out)

    def underside(self):
        """What the roof shows from below where it stands out past the walls."""
        look = {"up": False, "uv": lambda p: PLAIN_SPOT, "shade": lambda p: UNDERSIDE}
        height = lambda x, y: under(x)
        ring = [(INNER_U, -ROOF_V), (RIDGE_U, -ROOF_V), (RIDGE_U, -UPPER_V), (WALL_U, -UPPER_V)]
        ring += [(a, -v) for a, v in ring[::-1]]
        self.solid.flat([(self.side * a, v) for a, v in ring], height, "plain", **look)
        for (a, _), (b, _) in pairwise(UNDER[1:]):
            for v in ((-ROOF_V, -UPPER_V), (UPPER_V, ROOF_V)):
                self.solid.flat(rectangle((self.side * a, self.side * b), v), height, "plain", **look)
        eave = [(DRIP_U, -ROOF_V), (DRIP_U, ROOF_V), (UNDER[-1][0], ROOF_V), *self.door_path()[::-1], (UNDER[-1][0], -ROOF_V)]
        self.solid.flat([(self.side * a, v) for a, v in eave], lambda x, y: DRIP, "plain", **look)
        lines = [[self.at(INNER_U, v, z) for z in (UNDER[0][1], ROOF[0][1])] for v in (-ROOF_V, ROOF_V)]
        self.patch(*lines, "plain", self.way(-1, 0, 0))

    def seam_cuts(self, k):
        """Where a leaf is cut: at its ends, and one sheet beside the seam between the two middle leaves."""
        v0, v1, _ = LEAVES[k]
        sheet = (v1 - v0) / SHEETS
        return {2: (v0, v1 - sheet, v1), 3: (v0, v0 + sheet, v1)}.get(k, (v0, v1))

    def door_path(self):
        """The foot of the doors seen from above, as |u| and v, from gable to gable."""
        path = [(LEAVES[0][2], -LOWER_V)]
        for k, (_, _, a) in enumerate(LEAVES):
            path += [(a, v) for v in self.seam_cuts(k) if (a, v) != path[-1]]
        return [*path, (LEAVES[-1][2], LOWER_V)]

    def doors(self):
        path = self.door_path()
        for (a0, v0), (a1, v1) in pairwise(path):
            if a0 != a1:
                material, facing = "dark", self.way(0, 1 if a1 < a0 else -1, 0)
            else:
                material, facing = "plain", self.way(1, 0, 0)
            corner = max(abs(v0), abs(v1)) > LEAVES[-1][1] + 1e-6  # the gable's end, which closes the corner
            here = [k for k, (low, high, _) in enumerate(LEAVES) if low - 1e-6 <= v0 and v1 <= high + 1e-6]
            leaf = None if corner or a0 != a1 else here[0]
            seam = leaf in (2, 3) and min(abs(v0 - LEAVES[2][1]), abs(v1 - LEAVES[2][1])) < 1e-6
            for z0, z1 in pairwise(self.DOOR_ROWS):
                lines = [[self.at(a, v, z) for z in (z0, z1)] for a, v in ((a0, v0), (a1, v1))]
                upper = z0 > LEVEL_JOINT - 1e-6
                if corner:
                    self.patch(*lines, "skirt" if z1 <= SKIRT_TOP else "wall", facing, tone=self.eave_shade)
                elif leaf is None:
                    self.patch(*lines, material, facing)
                else:
                    uv = lambda p, leaf=leaf, seam=seam, upper=upper: door_spot(p, leaf, seam, upper)
                    self.patch(*lines, material, facing, uv=uv, tone=lambda p, upper=upper: self.eave_shade(p) * (UPPER_TONE if upper else 1.0))

    @staticmethod
    def eave_shade(p):
        return EAVE_TONE + (1 - EAVE_TONE) * min(max((DRIP - p[2]) / EAVE_FADE, 0), 1)

    def inner_wall(self):
        """The wall over the core, whose edges are those of both gables."""

        def edge(end):
            low = [self.at(WALL_U, end * LOWER_V, z) for z in (*self.ROWS, self.ledge(WALL_U, False))]
            return low + [self.at(WALL_U, end * UPPER_V, z) for z in (self.ledge(WALL_U, True), dark_line(WALL_U), under(WALL_U))]

        for one, two in zip(pairwise(edge(-1)), pairwise(edge(1))):
            self.patch(list(one), list(two), "wall", self.way(-1, 0, 0))

    def bottom(self):
        gable = [(a, -LOWER_V) for a in self.COLUMNS[:-1]]
        outline = [*gable, *self.door_path(), *((a, -v) for a, v in gable[::-1])]
        spot = lambda p: PLAIN_SPOT
        self.solid.flat([(self.side * a, v) for a, v in outline], lambda x, y: SKIRT, "plain", up=False, uv=spot, shade=lambda p: ground_shade(SKIRT))


def door_spot(p, leaf, seam, upper):
    """The place on the plain sheet of a point of a door leaf. Each leaf has six whole sheets."""
    v0, v1, _ = LEAVES[leaf]
    across = SHEETS * (p[1] - v0) / (v1 - v0) / 2
    low, high = BANDS[("seam " if seam else "") + ("high" if upper else "low")]
    # Under the level joint the picture is followed down to 1.4 m; from there on, and above the joint, nothing changes upward.
    row = (low + high) / 2 if upper else high - (LEVEL_JOINT - max(p[2], GROUND_ROWS[-1])) * PLAIN / (2 * SHEET_WIDE)
    return across, row / PLAIN


# ================================================================ middle roof and core
def build_middle_roof():
    """The flat roof over the core with its two walls, which run on into the wings' slopes and down into the core."""
    solid, half = Solid("middle roof"), MIDDLE_U + 0.2
    (south, north), (inner_south, inner_north) = MIDDLE_V, MIDDLE_WALLS
    crown, edge = (south + north) / 2, MIDDLE_TOP - MIDDLE_FALL
    # The underside falls a little toward the wall, so that each end is a wall, a wedge and a slab over one another.
    side = lambda wall, out: [(wall, MIDDLE_FOOT), (wall, edge - EDGE - SUNK), (out, edge - EDGE), (out, edge)]
    rows = [side(inner_south, south), side(inner_north, north)]
    for lines, out in zip(rows, (-1, 1)):
        for (v0, z0), (v1, z1), material, facing in zip(lines, lines[1:], ("wall", "plain", "plain"), ((0, out, 0), (0, 0, -1), (0, out, 0))):
            corner = [(-half, v0, z0), (half, v0, z0), (half, v1, z1), (-half, v1, z1)]
            tone = UNDERSIDE if facing[2] else 1.0
            solid.face(corner, material, [spread(material, p, facing) for p in corner], None, tone, facing)
    height = lambda x, y: edge + MIDDLE_FALL * (1 - abs(y - crown) / (crown - south))
    for v in ((south, crown), (crown, north)):
        patched(solid, rectangle((-half, half), v), height, patches((-MIDDLE_U, v[0]), (MIDDLE_U, v[1])))
    foot = [(x, v, MIDDLE_FOOT) for x, v in rectangle((-half, half), (inner_south, inner_north))]
    solid.face(foot, "plain", None, None, 1.0, (0, 0, -1))
    for way in (-1, 1):
        for (a, b), (c, d) in zip(pairwise(rows[0]), pairwise(rows[1])):
            corner = [upright(way * half, *p) for p in (a, c, d, b)]
            solid.face(corner, "plain", [PLAIN_SPOT] * 4, None, 1.0, (way, 0, 0))
        gable = [upright(way * half, *p) for p in ((south, edge), (north, edge), (crown, MIDDLE_TOP))]
        solid.face(gable, "plain", [PLAIN_SPOT] * 3, None, 1.0, (way, 0, 0))
    return solid


def build_core():
    """The low roof between the wings, which falls to its middle, and its north wall with three dark windows."""
    solid, half = Solid("core"), WALL_U + SUNK
    south, north = CORE_V[0] - SUNK, CORE_V[1]
    (wide, high), z = CORE_WINDOW, CORE_WINDOW_Z
    columns = [-half, *(u + way * wide / 2 for u in CORE_WINDOWS for way in (-1, 1)), half]
    rows = [CORE_FOOT, z - high / 2, z + high / 2, PARAPET]
    for i, (a, b) in enumerate(pairwise(columns)):
        for r, (low, top) in enumerate(pairwise(rows)):
            corner = [(a, north, low), (b, north, low), (b, north, top), (a, north, top)]
            material = "dark" if i % 2 and r == 1 else "wall"
            solid.face(corner, material, [spread(material, p, (0, 1, 0)) for p in corner], None, 1.0, (0, 1, 0))
    spot = lambda p: PLAIN_SPOT
    three = (-half, 0.0, half)
    begin, behind = north - DECK_FROM, [(u, north - PARAPET_TOP, PARAPET) for u in three]
    solid.strip([(u, north, PARAPET) for u in columns], behind, "plain", (0, 0, 1), spot)
    # The parapet's inner side leans, so that the deck begins well behind the wall.
    solid.strip(behind, [(u, begin, deck(u)) for u in three], "plain", (0, -1, 1), spot)
    for u in ((-half, 0.0), (0.0, half)):
        patched(solid, rectangle(u, (south, begin)), lambda x, y: deck(x), patches((u[0], south + 1), (u[1], begin)))
    solid.strip([(u, south, CORE_FOOT) for u in (-half, half)], [(u, south, deck(u)) for u in three], "plain", (0, -1, 0), spot)
    for way in (-1, 1):
        u = way * half
        low = [(u, south, CORE_FOOT), *((u, north, z) for z in rows[:-1])]
        top = [(u, south, deck(u)), (u, begin, deck(u)), (u, north - PARAPET_TOP, PARAPET), (u, north, PARAPET)]
        solid.strip(low, top, "plain", (way, 0, 0), spot)
    solid.strip([(u, north, CORE_FOOT) for u in columns], [(u, south, CORE_FOOT) for u in (-half, half)], "plain", (0, 0, -1), spot)
    return solid


def plant_block(name, outline, top, foot):
    return extrude(name, outline, foot, top, "plant", "roof", swatch=SPOTS)


def build_hoods(places, top, foot):
    """Round exhaust hoods: a pipe with a flat cone on it."""
    made, turns = [], 2 * math.pi * np.arange(16) / 16
    ring = lambda x, y, r, z: [(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns]
    for x, y in places:
        made.append(pillar("hood pipe", x, y, HOOD_PIPE, foot, top - HOOD_HIGH + SUNK, "plant"))
        made.append(prism("hood", ring(x, y, HOOD, top - HOOD_HIGH), ring(x, y, 0.15, top), "plant"))
    return made


def build_plant():
    blocks = [("plant", rectangle(u, v), top) for u, v, top in PLANT_BOXES]
    blocks += [("core duct", list(outline), top) for outline, top in PLANT_DUCTS]
    made = [plant_block(*block, PLANT_FOOT + APART * (k + 1)) for k, block in enumerate(blocks)]
    return made + build_hoods(*CORE_HOODS, PLANT_FOOT)


def over_roof(path, wide, top):
    """A closed duct along a line seen from above, whose foot and top follow the roof. Past the roof's inner edge the foot comes down."""
    points = [np.array(p) for p in path]
    lefts = [np.array([-w[1], w[0]]) for w in (normalised(b - a) for a, b in pairwise(points))]
    sections = []
    for k, p in enumerate(points):
        before, after = lefts[max(k - 1, 0)], lefts[min(k, len(lefts) - 1)]
        left = (before + after) / (1 + before @ after)
        base = {s: roof((p + s * left)[0]) for s in (wide / 2, -wide / 2)}
        foot = (lambda s: DUCT_TAIL) if abs(p[0]) < INNER_U else (lambda s, base=base: base[s] - IN_ROOF)
        a, b = wide / 2, -wide / 2
        sections.append([(a, foot(a)), (a, base[a] + top), (b, base[b] + top), (b, foot(b))])
    paints = ["plant", "roof", "plant", "plant"]
    return carry("wing duct", points, sections, paints, spots=SPOTS, uv=lambda left, m, p: ROOF_SPOT)


def build_wing_ducts():
    made = [over_roof([(sum(u) / 2, v[0]), (sum(u) / 2, v[1])], u[1] - u[0], top) for u, v, top in RIDGE_DUCTS]
    return made + [over_roof(path, CROSS_DUCT_WIDE, top) for path, top in CROSS_DUCTS]


# ================================================================ trusses
UP = np.array([0.0, 0.0, 1.0])


def bar(p, q, cuts, *, size, up=UP, tone=1.0, material="truss"):
    """A straight closed bar with a rectangular section, whose middle line runs through p and q.

    cuts holds, for each of its two ends, planes as (point, normal): each edge of the bar stops at the first it meets. size is
    the section's side, or its width and height, where up says which way its height runs.
    """
    p, q = np.asarray(p, float), np.asarray(q, float)
    wide, high = (size, size) if np.isscalar(size) else size
    along = normalised(q - p)
    across = normalised(np.cross(along, up))
    top = np.cross(across, along)
    edges = [p + a * wide / 2 * across + b * high / 2 * top for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    reach = lambda edge, plane: float((np.asarray(plane[0], float) - edge) @ plane[1] / (along @ np.asarray(plane[1], float)))
    rings = [[edge + pick(reach(edge, plane) for plane in planes) * along for edge in edges] for pick, planes in zip((max, min), cuts)]
    return chain("bar", rings, material, tone)


def level(z):
    return (0, 0, z), (0, 0, 1)


def across_v(v):
    return (0, v, 0), (0, 1, 0)


def in_slope(side):
    """The plane a little under the surface of a wing's inner slope."""
    slope = (RIDGE - ROOF[0][1]) / (RIDGE_U - INNER_U)
    return (side * INNER_U, 0, ROOF[0][1] - IN_ROOF), normalised([-side * slope, 0, 1])


def in_parapet():
    """The plane a little under the parapet's leaning inner side, where the first plane's core struts stand."""
    rise = (PARAPET - deck(CORE_STRUT[0][0])) / (DECK_FROM - PARAPET_TOP)
    return (0, CORE_V[1] - PARAPET_TOP, PARAPET - IN_ROOF), normalised([0, -rise, 1])


def in_deck(side):
    return (0, 0, DECK_MIDDLE - IN_ROOF), normalised([-side * (DECK - DECK_MIDDLE) / WALL_U, 0, 1])


CHORD_SLOPE = (KINK - CHORD_END[1]) / (CHORD_END[0] - KINK_U)
DIAGONAL_WAY = normalised([-DIAGONAL_FOOT[0], 0, KINK - DIAGONAL_FOOT[1]])


def chord_at(u, side, sloped=None):
    """A point of the top chord's middle line, on the plane v 0, and the direction out of its top."""
    sloped = u > KINK_U if sloped is None else sloped
    z = KINK - CHORD_SLOPE * (u - KINK_U) if sloped else KINK
    return upright(side * u, 0, z), normalised([side * CHORD_SLOPE, 0, 1]) if sloped else UP


def diagonal_up(side):
    """The direction out of the upper face of a diagonal."""
    return normalised([side * DIAGONAL_WAY[2], 0, -DIAGONAL_WAY[0]])


def build_chord(v):
    """The top chord of one plane, bent at both kinks."""
    (wide, high), rings = CHORD, []
    # It is cut off under the ridge: farther out its top would run almost in the roof's own plane.
    end = (RIDGE_U, KINK - CHORD_SLOPE * (RIDGE_U - KINK_U))
    line = [(-end[0], end[1]), (-KINK_U, KINK), (KINK_U, KINK), end]
    ways = [normalised(np.subtract(b, a)) for a, b in pairwise(line)]
    ups = [np.array([-w[1], w[0]]) for w in ways]
    steps = [ups[0], *((a + b) / (1 + a @ b) for a, b in pairwise(ups)), ups[-1]]
    for p, step in zip(line, steps):
        spots = [np.array(p) + b * high / 2 * step for b in (-1, 1)]
        rings.append([(*(spots[k][:1]), v + a * wide / 2, spots[k][1]) for a, k in ((-1, 0), (1, 0), (1, 1), (-1, 1))])
    return chain("bar", rings, "truss")


def build_plane(v):
    """The bars of one plane: top chord, posts, diagonals, outer struts and, where the core lies open, core struts."""
    made, edge = [build_chord(v)], v in EDGE_PLANES
    on_middle = level(MIDDLE_TOP - MIDDLE_FALL - IN_ROOF)
    for side in (1, -1):
        at = lambda spot, side=side: (side * spot[0], v, spot[1])
        foot = on_middle if edge else in_slope(side)
        made.append(bar(at((KINK_U, 20)), at((KINK_U, KINK)), ([foot], [level(KINK - CHORD[1] / 2 + INSIDE)]), size=POST, up=(0, 1, 0)))
        # The two diagonals meet under the chord: one ends at the middle, the other just past it.
        meet = [((0 if side > 0 else INSIDE, 0, 0), (1, 0, 0)), level(KINK + CHORD[1] / 2 - IN_ROOF)]
        low = [on_middle] if edge else [((side * (WALL_U + IN_ROOF), 0, 0), (1, 0, 0)), in_deck(side)]
        made.append(bar(at(DIAGONAL_FOOT), at((0, KINK)), (low, meet), size=DIAGONAL))
        p, up = chord_at(OUTER_STRUT[1][0], side)
        into_chord = p - (CHORD[1] / 2 - INSIDE) * up, up
        made.append(bar(*map(at, OUTER_STRUT), ([foot], [into_chord]), size=STRUT))
        if not edge:
            up = diagonal_up(side)
            into_diagonal = np.array(at(DIAGONAL_FOOT)) - (DIAGONAL / 2 - INSIDE) * up, up
            foot = in_parapet() if v == PLANES[0] else in_deck(side)
            made.append(bar(*map(at, CORE_STRUT), ([foot], [into_diagonal]), size=STRUT))
    return made


def end_at(plane, other, z, half, on):
    """Where a bar from another plane ends at this one: just inside the bar there, or in the wall under the middle roof.

    half is half the width of the bar it meets, and on how much farther it goes, so that no two hidden ends lie in one plane.
    """
    way = math.copysign(1, other - plane)
    if plane in EDGE_PLANES and z < MIDDLE_TOP - 0.4:
        return across_v(MIDDLE_WALLS[plane == EDGE_PLANES[0]] - way * (IN_ROOF + on))
    return across_v(plane + way * (half - INSIDE - on))


def between(one, two, halves, on=0.0, **looks):
    """A bar from a place in one plane to a place in another. halves are half the widths of the bars it meets there."""
    cuts = [[end_at(p[1], q[1], p[2], half, on)] for p, q, half in ((one, two, halves[0]), (two, one, halves[1]))]
    return bar(one, two, cuts, **looks)


def build_ties(low, high):
    """The level bars between two neighbouring planes."""
    made, half = [], CHORD[0] / 2
    for u in CHORD_TIES:
        for side in (1, -1) if u else (1,):
            p, up = chord_at(u, side)
            p = p + (CHORD[1] / 2 - TIE_UNDER - TIE / 2) * up
            made.append(between(p + [0, low, 0], p + [0, high, 0], (half, half), size=TIE, up=up))
    for u, z in LOW_TIES:
        half = POST / 2 if u == KINK_U else DIAGONAL / 2
        for side in (1, -1):
            up = UP if u == KINK_U else diagonal_up(side)
            made.append(between((side * u, low, z), (side * u, high, z), (half, half), size=TIE, up=up))
    return made


def build_braces(a, b):
    """The slanting bars between the two planes of a braced bay: on the top chord, the posts, the diagonals and the outer struts."""
    made, at = [], {"a": a, "b": b}
    for side in (1, -1):
        for k, ((u0, p0), (u1, p1)) in enumerate(pairwise(CHORD_ZIGZAG)):
            on = (k + (side < 0)) % 2 * APART  # neighbours differ in depth and in length
            ends = [chord_at(u, side, u1 > KINK_U) for u in (u0, u1)]
            drop = CHORD[1] / 2 - ZIGZAG_UNDER - on - TIE / 2
            one, two = (p + drop * up + [0, at[plane], 0] for (p, up), plane in zip(ends, (p0, p1)))
            made.append(between(one, two, (CHORD[0] / 2,) * 2, APART + on, size=TIE, up=ends[0][1]))
        for on, z in ((APART, 34.0), (2 * APART, 19.9)):
            made.append(between((side * KINK_U, a, 25.70), (side * KINK_U, b, z), (POST / 2,) * 2, on, size=K_BAR, up=(1, 0, 0)))
        for k, ((u0, p0, z0), (u1, p1, z1)) in enumerate(pairwise(DIAGONAL_ZIGZAG)):
            on, up = APART + (k + (side < 0)) % 2 * APART, diagonal_up(side)
            made.append(between((side * u0, at[p0], z0), (side * u1, at[p1], z1), (DIAGONAL / 2,) * 2, on, size=TIE, up=up))
        one, two = (side * 36.50, b, 31.7), (side * 39.10, a, 25.4)
        made.append(between(one, two, (STRUT / 2,) * 2, 0.0, size=TIE))
    return made


def build_middle_struts():
    """The struts that lean against both walls under the middle roof."""
    made = []
    for u, z, *lower in MIDDLE_STRUTS:
        for side in (1, -1) if u else (1,):
            for wall, foot_v, way in zip(MIDDLE_WALLS[::-1], lower, (1, -1)):
                ground = in_deck(side) if u < WALL_U else in_slope(side)
                foot_z = deck(u) if u < WALL_U else roof(u)
                made.append(bar((side * u, foot_v, foot_z), (side * u, wall, z), ([ground], [across_v(wall - way * IN_ROOF)]), size=STRUT))
    return made


def build_trusses():
    made = [bar for v in PLANES for bar in build_plane(v)]
    made += [tie for high, low in BAYS for tie in build_ties(low, high)]
    made += [brace for a, b in BRACED for brace in build_braces(a, b)]
    return made + build_middle_struts()


def build_masts():
    half = MAST / 2
    spots = [(side * u, v) for u, v in MASTS for side in (1, -1)]
    return [box("mast", (u - half, u + half), (v - half, v + half), roof(u) - IN_ROOF, MAST_TOP, "truss") for u, v in spots]


# ================================================================ office
class Office:
    """The four-storey block: one closed shape, whose bays of windows and panels are sunk in its front."""

    LEVELS = sorted({SKIRT, *GROUND_ROWS, *(z for row in WINDOW_ROWS for z in row), ENTRANCE_TOP, OUTER_BAY_TOP, INNER_BAY_TOP, OFFICE_TOP})

    def __init__(self):
        front = [(-a, OFFICE_V[0]) for a in (OFFICE_U, *OUTER_BAY[::-1], RECESS_U)] + [(-a, RECESS_V) for a in (RECESS_U, *INNER_BAY[::-1])]
        path = [*front, *((-u, v) for u, v in front[::-1]), (OFFICE_U, OFFICE_V[1]), (-OFFICE_U, OFFICE_V[1])]
        self.solid = Solid("office")
        low, high = relief(self.solid, path, self.LEVELS, self.cell, SPOTS)
        self.solid.flat(high, lambda x, y: OFFICE_TOP, "roof", uv=lambda p: spread("roof", p))
        self.solid.flat(low, lambda x, y: SKIRT, "plain", up=False, uv=lambda p: PLAIN_SPOT)

    def cell(self, middle):
        x, y, z = middle
        shade = lambda p: ground_shade(p[2])
        outer = OUTER_BAY[0] < abs(x) < OUTER_BAY[1] and y < RECESS_V - 0.5 and z < OUTER_BAY_TOP
        inner = INNER_BAY[0] < abs(x) < INNER_BAY[1] and abs(y - RECESS_V) < 0.01 and z < INNER_BAY_TOP
        if not (outer or inner):
            # The courses' lines run up the picture, so height goes along it.
            return 0.0, "plain", lambda p, side: (p[2] / (COURSE * COURSES), sum(BANDS["courses"]) / 2 / PLAIN), shade
        deep, bay = (OUTER_BAY_DEEP, OUTER_BAY) if outer else (INNER_BAY_DEEP, INNER_BAY)
        row = next((k for k, (low, high) in enumerate(WINDOW_ROWS) if low < z < high and (outer or k)), None)
        if row is None and not (inner and z < ENTRANCE_TOP):
            return deep, "panel", lambda p, side: (0.5, 0.5), shade
        low, high = (0.0, ENTRANCE_TOP) if row is None else WINDOW_ROWS[row]
        left = bay[0] if x > 0 else -bay[1]
        panes = PANES if outer else 4
        number = 2 * int(x > 0) + int(inner)
        # Each bay takes another of the three drawn rows, and begins at another pane, so that no blind repeats beside itself.
        strip = 3 if row is None else (row + number) % 3
        begin = 0 if row is None else 5 * row + 2 * number

        def uv(p, side):
            across = (begin + panes * (p[0] - left) / (bay[1] - bay[0])) / PANES
            up = min(max((p[2] - low) / (high - low), 0), 1)
            return across, (strip + 0.02 + 0.96 * up) / 4

        return deep, "glass", uv, shade


def build_canopy():
    """The canopy over the entrance, which reaches into both sunk bays behind it."""
    back, bay = RECESS_V + 0.05, RECESS_V + INNER_BAY_DEEP + SUNK
    a, b = INNER_BAY[0] - SUNK, INNER_BAY[1] + SUNK
    outline = [(-CANOPY_U, CANOPY_V), (CANOPY_U, CANOPY_V), (CANOPY_U, back)]
    outline += [(b, back), (b, bay), (a, bay), (a, back), (-a, back), (-a, bay), (-b, bay), (-b, back), (-CANOPY_U, back)]
    return extrude("canopy", outline, *CANOPY, "canopy")


def build_office():
    pipes = [pillar("office pipe", x, y, PIPE, SKIRT, PIPE_TOP, "plant", sides=12) for x, y in PIPES]
    return [Office().solid, build_canopy(), *pipes]


# ================================================================ annex, sheds, stairs, lamps
def corrugated(p, middle, out):
    return spread("wall", p, out)


def build_annex():
    """The low block on the apron side: flush roller doors and skirt band, and a roof that ends just inside the wings' gables."""
    inner, step, back = WALL_U + 2 * SUNK, LOWER_V - SUNK, CORE_V[1] - SUNK
    path = [(-inner, back), (inner, back), (inner, step), (ANNEX_U, step), *((ANNEX_U, v) for pair in ROLLERS_E for v in pair)]
    path += [(ANNEX_U, ANNEX_V), *((u, ANNEX_V) for pair in ROLLERS_N[::-1] for u in pair[::-1]), (-ANNEX_U, ANNEX_V)]
    path += [(-ANNEX_U, step), (-inner, step)]
    levels = (SKIRT, *GROUND_ROWS, ANNEX_SKIRT, ROLLER_TOP, ANNEX_TOP)

    def cell(middle):
        x, y, z = middle
        doors, place = (ROLLERS_E, y) if x > ANNEX_U - 0.01 else (ROLLERS_N, x) if y > ANNEX_V - 0.01 else ((), 0)
        roller = any(low < place < high for low, high in doors)
        material = "plant" if roller and z < ROLLER_TOP else "skirt" if z < ANNEX_SKIRT else "wall"
        out = (1, 0, 0) if abs(x) > WALL_U else (0, 1, 0)
        return 0.0, material, lambda p, side: spread(material, p, out), lambda p: ground_shade(p[2])

    solid = Solid("annex")
    low, high = relief(solid, path, levels, cell, SPOTS)
    solid.flat(high, lambda x, y: ANNEX_TOP, "roof", uv=lambda p: spread("roof", p))
    solid.flat(low, lambda x, y: SKIRT, "plain", up=False, uv=lambda p: PLAIN_SPOT)
    u, v, top = ANNEX_BOX
    return [solid, box("annex box", u, v, PLANT_FOOT, top, "plant", "roof", swatch=SPOTS), *build_hoods(*ANNEX_HOODS, PLANT_FOOT)]


def build_sheds():
    return [box("shed", u, v, SKIRT, top, "wall", "roof", "plain", uv=corrugated, swatch=SPOTS) for u, v, top in SHEDS]


def block(name, x, y, z, material, tone=1.0):
    """A plain closed box between two x, two y and two heights."""
    return chain(name, [[(u, v, h) for (u, v) in rectangle(x, y)] for h in sorted(z)], material, tone)


class Stair:
    """An outside stair: landings at both ends in turn, flights side by side between them, a rail on each side, and four posts."""

    def __init__(self, axis, high, low, across):
        self.axis, self.ends, self.across = axis, (high, low), across
        self.made = []
        for k, z in enumerate(LANDINGS):
            self.landing(k % 2, z)
        for k, (top, foot) in enumerate(pairwise((*LANDINGS, None))):
            self.flight(k % 2, top, foot)
        for end in (0, 1):
            for side in (0, 1):
                self.post(end, side)

    def spot(self, s, w, z):
        """The point s along the way it climbs, w across it, at height z."""
        return upright(s, w, z) if self.axis == 0 else upright(w, s, z)

    def add(self, s, w, z):
        rings = [[self.spot(a, b, h) for a, b in rectangle(s, w)] for h in z]
        self.made.append(chain("stair", rings, "plant", STAIR_TONE))

    def upright(self, s, w, foot, top):
        """The upright of a rail, whose hidden foot is cut on the slant at height foot(s)."""
        rings = [[self.spot(a, b, z(a)) for a, b in rectangle(s, w)] for z in (foot, lambda a: top)]
        self.made.append(chain("stair", rings, "plant", STAIR_TONE))

    def rail_line(self, side):
        """The middle of the rail on one side, over the slabs' edge: 0 next to the wall, 1 away from it."""
        inward = 1 if side == 0 else -1
        return self.across[side] + inward * (RAIL_POST / 2 + SUNK)

    def landing(self, end, z):
        outer, inner = self.ends[end]
        toward = math.copysign(1, inner - outer)
        self.add((outer, inner), self.across, (z - STAIR_THICK, z))
        top, half, stout = z + RAIL_OVER, RAIL / 2, RAIL_POST / 2
        corner, last = outer + toward * (STAIR_POST / 2 + SUNK), inner - toward * (stout + SUNK)
        along = (corner + toward * (STAIR_POST / 2 - INSIDE), last - toward * (stout - INSIDE))  # each rail ends just inside the uprights
        for side in (0, 1):
            w = self.rail_line(side)
            foot = lambda s: z - SUNK - (s - last + stout) / 3
            self.upright((last - stout, last + stout), (w - stout, w + stout), foot, top + RAIL_POST_OVER)
            self.add(along, (w - half, w + half), (top - half, top + half))
        reach = STAIR_POST + SUNK - INSIDE
        self.add((corner - half, corner + half), (self.across[0] + reach, self.across[1] - reach), (top - half, top + half))

    def flight(self, start, top, foot):
        """One flight down from the landing at one end, in the lane beside the wall or in the other in turn, with its outer rail."""
        here, there = self.ends[start][1], self.ends[1 - start][1]
        way = math.copysign(1, there - here)
        fall = (LANDINGS[2] - LANDINGS[3]) / abs(there - here) if foot is None else (top - foot) / abs(there - here)
        reach = abs(there - here) + INSIDE if foot is not None else (top - STAIR_FOOT) / fall
        w0 = self.across[0] if start == 0 else self.across[1] - FLIGHT_WIDE
        height = lambda s: top - 0.04 - fall * s
        stops = [-INSIDE, reach] if foot is not None else [-INSIDE, *((top - 0.04 - z) / fall for z in GROUND_ROWS[:0:-1]), reach]
        thick = STAIR_THICK * math.hypot(1, fall)
        rings = [[self.spot(here + way * s, w, z) for w, z in self.section(w0, FLIGHT_WIDE, height(s) - thick, height(s))] for s in stops]
        self.made.append(chain("stair", rings, "plant", STAIR_TONE))
        w, half = self.rail_line(start), RAIL / 2
        high = half * math.hypot(1, fall)
        first, last = -(SUNK + INSIDE), abs(there - here) + SUNK + INSIDE if foot is not None else (top - 0.6) / fall
        line = lambda s: top + RAIL_OVER - fall * min(max(s, 0), abs(there - here) if foot is not None else 99)
        stops = [first, 0.0, *([abs(there - here)] if foot is not None else []), last]
        rail = lambda s: self.section(w - half, RAIL, line(s) - high, line(s) + high)
        rings = [[self.spot(here + way * s, a, z) for a, z in rail(s)] for s in stops]
        self.made.append(chain("stair", rings, "plant", STAIR_TONE))
        if foot is None:  # its rail ends on an upright that stands in the slab
            ends, stout = (here + way * (last - INSIDE), here + way * (last - INSIDE + RAIL_POST)), RAIL_POST / 2
            self.upright(ends, (w - stout, w + stout), lambda a: height(abs(a - here)) - 0.1, line(last) + RAIL_POST_OVER)

    @staticmethod
    def section(w, wide, low, high):
        return (w, low), (w + wide, low), (w + wide, high), (w, high)

    def post(self, end, side):
        outer, inner = self.ends[end]
        s = outer + math.copysign(STAIR_POST / 2 + SUNK, inner - outer)
        w, half = self.across[side] + (1 if side == 0 else -1) * (STAIR_POST / 2 + SUNK), STAIR_POST / 2
        self.add((s - half, s + half), (w - half, w + half), (SKIRT, *GROUND_ROWS, LANDINGS[end] + RAIL_OVER + RAIL / 2 + 0.02))


def build_lamps():
    """The lamp clusters on the north-west gables: a bar on two arms, with four boxes."""
    made, v, half, reach = [], UPPER_V + LAMP_OUT, LAMP_THICK / math.sqrt(2), LAMP_BAR / 2 - SUNK
    wide, deep, high = LAMP_BOX
    for u, z in ((side * a, z) for a, z in LAMPS for side in (1, -1)):
        # The bar stands on its edge, so that nothing level lies hidden in the boxes.
        rings = [[(x, v + a * half, z + b * half) for a, b in ((-1, 0), (0, -1), (1, 0), (0, 1))] for x in (u - reach, u + reach)]
        made.append(chain("lamp bar", rings, "plant"))
        for x in (u - 0.9, u + 0.9):
            made.append(block("lamp arm", (x - 0.03, x + 0.03), (UPPER_V - SUNK, v), (z - 0.03, z + 0.03), "plant"))
        for x in u + (LAMP_BAR - wide) / 2 * np.array([-1, -1 / 3, 1 / 3, 1]):
            made.append(block("lamp box", (x - wide / 2, x + wide / 2), (v - deep / 2, v + deep / 2), (z - high / 2, z + high / 2), "plant"))
    return made


# ================================================================ images and materials
def soft_noise(size, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways."""
    waves = np.fft.fftfreq(size) * size
    fall = np.exp(-(waves[:, None] ** 2 + waves[None, :] ** 2) / (2 * (size / reach) ** 2))
    fall[:3, :3] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def lines(size, places, metres, wide):
    """How much of a set of lines covers each pixel along one side of an image that wraps. places are parts of the side."""
    half = wide / 2 * size / metres
    return np.max([textures.line(size, size * place, max(half - 0.5, 0.2), 1.0) for place in places], axis=0)


def shaded(colour, tone):
    """An sRGB colour with its light multiplied by a field of tones."""
    return textures.to_srgb(textures.to_linear(textures.rgb(colour)) * np.asarray(tone)[..., None])


def draw_corrugation():
    """Upright ribs, and sheets of slightly different tone without joints: colour and relief.

    The rib count halves evenly with the image, and each rib begins at mid-height: shrunk until a rib is two texels wide,
    the relief averages to flat, not to a coarser false wave.
    """
    place = (np.arange(CORRUGATION) + 0.5) / CORRUGATION
    sheet = np.array(SHEET_TONES)[(place * len(SHEET_TONES)).astype(int)]
    colour = shaded(PAINTS["wall"][1], np.tile(sheet, (CORRUGATION, 1)))
    high = RIB_SLOPE * CORRUGATION_WIDE / RIBS / (2 * math.pi)
    relief_of = np.tile(high * np.sin(2 * math.pi * RIBS * place), (CORRUGATION, 1))
    return colour, textures.normal_map(relief_of, CORRUGATION_WIDE, CORRUGATION_WIDE)


def draw_roof():
    """Level laps, parallel to the ridge, on faintly mottled paint."""
    count = round(ROOF_WIDE / LAP_EVERY)
    laps = lines(ROOF_TILE, [k / count for k in range(count)], ROOF_WIDE, JOINT_WIDE)
    tone = (1 + 0.012 * soft_noise(ROOF_TILE, 40)) * (1 - (1 - LAP) * laps[None, :])
    return shaded(PAINTS["roof"][1], tone)


def draw_plain():
    """Bands of door sheets with upright joints, and of block courses, whose level lines run up the picture."""
    tone, metres = np.ones((PLAIN, PLAIN)), 2 * SHEET_WIDE
    joints = 1 - (1 - JOINT) * lines(PLAIN, (0, 0.5), metres, JOINT_WIDE)
    seam = np.minimum(joints, 1 - (1 - SEAM) * lines(PLAIN, (0,), metres, SEAM_WIDE))
    courses = 1 - (1 - COURSE_JOINT) * lines(PLAIN, [k / COURSES for k in range(COURSES)], COURSE * COURSES, 0.02)
    names = list(BANDS)
    for k, name in enumerate(names):
        # Each band fills half the gap beside it, so that neighbouring pixels never mix two drawings.
        low = 0 if k == 0 else (BANDS[names[k - 1]][1] + BANDS[name][0]) // 2
        high = PLAIN if k == len(names) - 1 else (BANDS[name][1] + BANDS[names[k + 1]][0]) // 2
        tone[low:high] = courses if name == "courses" else seam if name.startswith("seam") else joints
        if name.endswith("low"):
            at = BANDS[name][1]
            tone[at - 3 : high] *= JOINT
    return shaded(PAINTS["plain"][1], tone)


def draw_glass():
    """Three rows of office windows and one of entrance glass: six panes with their bars, from a dark sill to a lighter head."""
    quarter, wide = GLASS // 4, GLASS / PANES
    sill, head = textures.rgb(PAINTS["glass"][1]), textures.rgb(GLASS_HEAD)
    up = np.linspace(0, 1, quarter)[:, None, None]
    pane = (np.arange(GLASS) / wide).astype(int)
    upright_bars = lines(GLASS, [k / PANES for k in range(PANES)], PANES * 1.20, BAR_WIDE)
    colour = np.empty((GLASS, GLASS, 3))
    for row, tall in enumerate((1.5, 1.5, 1.5, ENTRANCE_TOP)):
        tones = rng.uniform(0.92, 1.08, PANES)[pane]
        drawn = (sill * (1 - up) + head * up) * tones[None, :, None]
        if row < 3:  # one pane in five has a blind: one in each row, two in the last
            for k, part in (((1, 0.45),), ((4, 0.30),), ((2, 0.55), (5, 0.25)))[row]:
                drawn[int(quarter * (1 - part)) :, pane == k] = textures.rgb(BLIND)
        edge = np.minimum(np.arange(quarter), np.arange(quarter)[::-1]) / quarter
        level_bars = np.clip((0.02 + BAR_WIDE / tall - edge) * quarter, 0, 1)
        bars = np.maximum(upright_bars[None, :], level_bars[:, None])
        colour[row * quarter : (row + 1) * quarter] = textures.blend(drawn, textures.rgb(BARS), bars)
    return colour


def make_materials(grey):
    if grey:
        return {key: textures.material(name, PAINTS["plant"][1], 0.9) for key, (name, *_) in PAINTS.items()}
    corrugation, ribs = draw_corrugation()
    images = {
        "wall": {"base": textures.image("corrugation_colour", corrugation), "normal": textures.image("corrugation_relief", ribs, data=True)},
        "plain": {"base": textures.image("plain_sheet_colour", draw_plain())},
        "roof": {"base": textures.image("roof_colour", draw_roof())},
        "glass": {"base": textures.image("office_glass_colour", draw_glass())},
    }
    # A drawn material's colour is in its image alone: a colour beside it would multiply it once more.
    return {
        key: textures.material(name, "#FFFFFF" if key in images else colour, rough, reflection=shine, **images.get(key, {}))
        for key, (name, colour, rough, shine) in PAINTS.items()
    }


def build(masses, broken):
    wings = [Wing(side).solid for side in (1, -1)]
    if broken == "mirror":
        wings[1].triangles = [(ids[::-1], *rest) for ids, *rest in wings[1].triangles]
    office, annex = build_office(), build_annex()
    solids = [*wings, build_middle_roof(), build_core(), office[0], annex[0]]
    if not masses:
        trusses = build_trusses()
        solids += [*(trusses[1:] if broken == "tie" else trusses), *build_masts(), *build_plant(), *build_wing_ducts()]
        solids += [*office[1:], *annex[1:], *build_sheds(), *(p for stair in STAIRS for p in Stair(**stair).made), *build_lamps()]
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", counts)
    return to_object("koak maintenance hangar", solids, make_materials(masses))


# ================================================================ measures: the brief's gates, on the file read back from disk
CLEAR_OF_SHED = -60  # where gate 7 looks at the foot of the south-western gable: at u -40 a shed stands before it (brief)


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)

    def met(self, start, way, axis):
        """Where a ray meets the model along one axis, and the material there."""
        hit = self.probe.hit(start, way)
        return (float(hit[0][axis]), hit[1]) if hit else (-99.0, None)

    def down(self, u, v, z=60):
        return self.met((u, v, z), (0, 0, -1), 2)[0]

    def place(self, name, got, target, material=None, tolerance=None):
        """Within the brief's tolerance, and of the right material, else out of reach."""
        value = got[0] if material in (None, got[1]) else -99.0
        if tolerance is None:
            self.report.size(name if material is None else f"{name}, {material}", value, target)
        else:
            self.report.near(name if material is None else f"{name}, {material}", value, target, tolerance)

    def shapes(self, material):
        wanted = self.model.material_named(material)
        return [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts if self.model.material[p["triangles"][0]] == wanted]

    def box(self):
        p = self.model.corners.reshape(-1, 3)
        for name, got, target in zip("uvz", p.min(0), (-DRIP_U, CANOPY_V, SKIRT)):
            self.report.size(f"3 bounding box, {name} from", got, target)
        for name, got, target in zip("uvz", p.max(0), (DRIP_U, ANNEX_V, MAST_TOP)):
            self.report.size(f"3 bounding box, {name} to", got, target)

    def roofs(self):
        for side in (-1, 1):
            for u, z in ((20, 20.28), (30, 23.00), (50, 28.45), (54.55, 29.69), (65, 28.74), (76.5, 27.70)):
                self.report.size(f"4 wing roof at u {side * u}", self.down(side * (u - 1e-3), -32), z)
            self.report.size(f"5 eave at u {side * 77.5}", self.down(side * 77.5, -32), 26.39)
            self.report.at_most(f"5 anything above the ground at u {side * 78.9}", self.down(side * 78.9, -32), 0)
            self.report.size(f"5 eave's underside at u {side * 78.5}", self.met((side * 78.5, -32, 1), (0, 0, 1), 2)[0], DRIP)
        for name, u, v, z in (("middle roof", 0, 27, 26.92), ("middle roof", 40, 27, 26.92), ("middle roof", -40, 27, 26.92)):
            self.report.size(f"6 {name} at u {u}, v {v}", self.down(u, v), z)
        for name, u, v, z in (("core deck", 0, -32, 16.25), ("annex", 10, 75, 7.46), ("office", 10, -80, 20.42)):
            self.report.size(f"6 {name} at u {u}, v {v}", self.down(u, v), z)

    def walls(self):
        for u in (-40, 40):
            for end in (-1, 1):
                for z, material, v in ((2, "skirt_blue", 66.57), (10, "wall_white", 66.57), (20.34, "dark_gap", 66.40), (23, "wall_white", 66.40)):
                    at = CLEAR_OF_SHED if (u, end, z) == (-40, -1, 2) else u
                    got = self.met((at, end * 120, z), (0, -end, 0), 1)
                    self.place(f"7 gable at u {at}, side {end:+d}, height {z}", got, end * v, material, 0.02)
        for side in (-1, 1):
            for v, u in ((55, 76.95), (-55, 76.95), (33, 77.60), (-33, 77.60), (10, 78.25), (-10, 78.25)):
                self.place(f"8 leaf at v {v}, side {side:+d}", self.met((side * 120, v, 12), (-side, 0, 0), 0), side * u, "plain_white", 0.02)

    def trusses(self):
        shapes = self.shapes("truss_white")
        spans = [np.ptp(p, axis=0) for p in shapes]
        masts = sum(max(s[0], s[1]) < 0.11 and s[2] > 5 for s in spans)
        self.report.near("9 truss bars and struts", len(shapes) - masts, 324, 0)
        self.report.near("9 masts", masts, 6, 0)
        top = 34.30 - CHORD_SLOPE * (25 - KINK_U)
        steps = np.arange(-62, 61.001, 0.01)
        on = [v for v in steps if abs(self.down(25, v) - top) <= 0.05 and self.met((25, v, 60), (0, 0, -1), 2)[1] == "truss_white"]
        runs = np.split(np.array(on), np.flatnonzero(np.diff(on) > 0.015) + 1)
        self.report.near("10 planes met at u 25", len(runs), 11, 0)
        if len(runs) == 11:
            self.report.near("10 width of a top chord, farthest", max((np.ptp(r) + 0.01 for r in runs), key=lambda w: abs(w - 0.45)), 0.45, 0.02)
            off = max(abs((r[0] + r[-1]) / 2 - v) for r, v in zip(runs, sorted(PLANES)))
            self.report.near("10 planes, farthest from the table", off, 0, 0.05)
        for u, z in ((0, 34.30), (17, 34.30), (-17, 34.30), (25, 33.45), (-25, 33.45), (40, 31.54), (-40, 31.54)):
            self.report.size(f"11 top chord at u {u}", self.down(u, PLANES[1]), z)
        for low, high in ((-40, -25), (-12.5, -7), (15, 39)):
            self.report.at_most(f"12 highest at u 0 from v {low} to {high}", max(self.down(0, v) for v in np.arange(low, high, 0.1)), 27.3)

    def ducts(self):
        for u, v, over in ((60.9, 20, 1.40), (-63.0, 20, 1.37), (60.9, 33, 0.0), (-63.0, 33, 1.37)):
            self.report.near(f"13 duct over the roof at u {u}, v {v}", self.down(u, v) - roof(u), over, 0.10)

    def office(self):
        for u, z, material, v in (
            (13, 9.1, "office_glass", -88.25), (3, 9.1, "office_glass", -87.75), (13, 11.5, "office_panel", -88.25),
            (3, 11.5, "office_panel", -87.75), (8.7, 9.1, "plain_white", -89.05), (6.8, 9.1, "plain_white", -87.85),
        ):  # fmt: skip
            self.place(f"14 office at u {u}, height {z}", self.met((u, -140, z), (0, 1, 0), 1), v, material, 0.05)

    def paint(self):
        materials = self.model.materials
        lit = sum(max(m.get("emissiveFactor", (0, 0, 0))) > 0 or "emissiveTexture" in m for m in materials)
        self.report.near("15 materials that give light", lit, 0, 0)
        self.report.near("15 obstruction_light", sum(m["name"] == "obstruction_light" for m in materials), 0, 0)
        for name, _, rough, shine in PAINTS.values():
            made = materials[self.model.material_named(name)]
            look = made["pbrMetallicRoughness"]
            specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
            right = abs(look.get("roughnessFactor", 1) - rough) < 1e-3 and look.get("metallicFactor", 1) == 0 and abs(specular[0] - shine) < 0.01
            self.report.near(f"{name}: roughness, metallic and reflection as in the brief", int(right), 1, 0)
        red = 0
        normal = {self.model.json["textures"][m["normalTexture"]["index"]]["source"] for m in materials if "normalTexture" in m}
        for i in set(range(len(self.model.images))) - normal:
            red += red_pixels(self.model.picture(i))
        self.report.near("16 red pixels in the colour images", red, 0, 0)
        look = measure.Look(self.model)
        spots = (
            ("roof_white", (30.0, -45.0, 60), (0, 0, -1), "roof"), ("wall_white", (45.0, 120, 12), (0, -1, 0), "wall"),
            ("plain_white, door under its joint", (120, 10.0, 2.0), (-1, 0, 0), "plain"), ("truss_white", (0.5, PLANES[1], 60), (0, 0, -1), "truss"),
            ("skirt_blue", (45, 120, 2), (0, -1, 0), "skirt"), ("office_panel", (13, -140, 11.5), (0, 1, 0), "panel"),
        )  # fmt: skip
        for name, start, way, key in spots:
            colour = PAINTS[key][1]
            off = measure.farthest(look.base(self.probe.hit(start, way)), textures.rgb(colour))
            self.report.at_most(f"{name}: farthest channel from {colour}, of 255", off, 5)


def red_pixels(picture):
    """How many pixels have a red hue, between 340 and 20 degrees in CIELAB, and a chroma over 10."""
    x = textures.to_linear(picture) @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / (0.9505, 1.0, 1.089)
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    a, b = 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])
    return int(((np.hypot(a, b) > 10) & (np.abs(np.degrees(np.arctan2(b, a))) < 20)).sum())


def measure_hangar(path, out, masses):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 40_000, megabytes=3, side=1024, images=5, materials=10)
    checks = [gates.box, gates.roofs, gates.walls]
    if not masses:
        report.near("images", len(gates.model.images), 5, 0)
        report.near("materials", len(gates.model.materials), 10, 0)
        checks += [gates.trusses, gates.ducts, gates.office, gates.paint, lambda: measure.hidden_levels(report, gates.model, LEVELS_LEFT)]
    for check in checks:
        check()
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, DUSK, EAST = (bearing(180), 50), (bearing(255), 6), (bearing(110), 40)
CAB = (-704.7, 867.6, 69.0)
TIMES = 2  # the ground photos are drawn so many times larger
AUGUST, CROP = 10, (1500, 1220, 1700, 1300)  # the same for the part of the air photo of August 2022


def solved(eye, yaw, pitch, roll, *, focal, size):
    return views.photo(eye, yaw, pitch, roll, focal * TIMES, tuple(s * TIMES for s in size))


def seen(name, view, sizes=(1600, 900)):
    """A view by day, at dusk and at night."""
    times = {"day": {"light": NOON}, "dusk": {"light": DUSK}, "night": {"night": True}}
    return {f"{name}_{time}": {**view, "size": sizes, **light} for time, light in times.items()}


WEST_CORNER = solved((-97.22, 164.55, 1.57), -56.56, 13.32, 0.64, focal=559.9, size=(706, 471))
VIEWS = {
    **seen("01_cab_60", {"eye": CAB, "target": (0, 0, 14), "view": 60}),
    **seen("01_cab_15", {"eye": CAB, "target": (0, 0, 14), "view": 15}),
    "01_cab_15_aside": {"eye": (-704.7 + 0.777, 867.6 + 0.63, 69.0), "target": (0, 0, 14), "view": 15, "size": (1600, 900), "light": NOON},
    "02_western_corner": {**WEST_CORNER, "light": (bearing(190), 32)},
    "02_western_corner_dusk": {**WEST_CORNER, "light": DUSK},
    "02_western_corner_night": {**WEST_CORNER, "night": True},
    "03_northern_corner": {**solved((102.01, 143.60, 5.41), -130.61, 6.89, 3.39, focal=581.0, size=(706, 472)), "light": (bearing(190), 32)},
    "04_eastern_corner": {**solved((128.20, -136.78, 2.23), 134.10, 9.19, -1.22, focal=843.3, size=(1054, 702)), "light": (bearing(160), 35)},
    "05_office_front": {
        **solved((3.51, -135.04, -1.41), 90.41, 17.29, 0.44, focal=708.6, size=(707, 472)),
        "light": (bearing(190), 32),
        "ground": -2,
    },
    "06_air_west": {
        **views.photo(
            (-3760.1, 3242.8, 1245.2), -46.47, -14.23, 1.54, 3310 * AUGUST, (3840 * AUGUST, 2560 * AUGUST), tuple(c * AUGUST for c in CROP)
        ),
        "light": NOON,
    },
    "07_plan": {"eye": (0, 0, 300), "yaw": bearing(0), "pitch": -90, "flat": 200, "size": (1600, 1600), "light": NOON},
    "08_core_air": {"eye": (-60, -170, 110), "target": (0, -5, 18), "view": 60, "size": (1800, 1200), "light": NOON},
    "09_far_279": {"at": (279, 3000, 10), "target": (0, 0, 14), "view": 6, "size": (1600, 500), "silhouette": True, "overcast": True},
    "09_far_200": {"at": (200, 3000, 10), "target": (0, 0, 14), "view": 6, "size": (1600, 500), "silhouette": True, "overcast": True},
    **seen("10_apron_5", {"at": (318, 300, 5), "target": (0, 0, 14), "view": 60}),
    **seen("10_apron_40", {"at": (318, 300, 40), "target": (0, 0, 14), "view": 60}),
    "10_apron_40_aside": {"eye": (1.0, 300, 40), "target": (1.0, 0, 14), "view": 60, "size": (1600, 900), "light": NOON},
    "11_close": {"eye": (-60, 100, 6), "target": (-45, 67, 9), "view": 60, "size": (1500, 1000), "light": DUSK},
    "12_joint_eave": {"eye": (-92, 78, 20), "target": (-77, 66, 25.5), "view": 45, "size": (1500, 1000), "light": (bearing(255), 30)},
    "12_joint_ledge": {"eye": (-28, 80, 24), "target": (-18, 66, 18.5), "view": 50, "size": (1500, 1000), "light": (bearing(255), 30)},
    "12_joint_steps": {"eye": (-90, 52, 14), "target": (-77.5, 40, 22), "view": 55, "size": (1500, 1000), "light": (bearing(255), 30)},
    "12_joint_truss_top": {"eye": (-14, 62, 40), "target": (-4, 48, 33), "view": 55, "size": (1500, 1000), "light": NOON},
    "12_joint_truss_foot": {"eye": (3, 55, 22), "target": (15.5, 47, 18.5), "view": 60, "size": (1500, 1000), "light": NOON},
    "12_joint_post": {"eye": (10, 52, 27), "target": (18.3, 45, 25.5), "view": 60, "size": (1500, 1000), "light": NOON},
    "12_joint_middle_roof": {"eye": (8, 62, 33), "target": (24, 41, 25), "view": 60, "size": (1500, 1000), "light": (bearing(300), 40)},
    "12_joint_ducts": {"eye": (-6, -30, 30), "target": (-19, -9, 20), "view": 60, "size": (1500, 1000), "light": NOON},
    "12_joint_office": {"eye": (36, -90, 30), "target": (18, -67, 19), "view": 60, "size": (1500, 1000), "light": NOON},
    "12_office_close": {"eye": (6, -112, 4), "target": (4, -88, 7), "view": 60, "size": (1500, 1000), "light": NOON},
    "12_stair_west": {"eye": (-38, 82, 9), "target": (-45.5, 68, 7), "view": 60, "size": (1500, 1000), "light": (bearing(300), 35)},
    "12_stair_east": {"eye": (54, 82, 9), "target": (42, 70, 7), "view": 60, "size": (1500, 1000), "light": (bearing(300), 35)},
    "12_annex": {"eye": (34, 100, 14), "target": (6, 70, 9), "view": 60, "size": (1500, 1000), "light": (bearing(20), 40)},
}  # fmt: skip


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    lands = {}
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        height = view.get("ground", 0)
        if height not in lands:
            lands[height] = views.ground(height=height)
        for at, land in lands.items():
            land.hide_render = bool(view.get("silhouette")) or at != height  # the outline is judged alone
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "maintenance-hangar",
    "modelFile": "maintenance-hangar.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": ["way/23631695"],
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--masses", action="store_true", help="only the big shapes, in one grey")
    parser.add_argument("--break", dest="broken", choices=("tie", "mirror"), help="build it wrong on purpose, to see a check fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "maintenance-hangar.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.masses, wanted.broken)], path)
    report = measure_hangar(path, out / "maintenance_hangar_measures.json", wanted.masses)
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or wanted.masses or wanted.broken:
            raise SystemExit("not installed: a measure failed, or this is not the whole model")
        manifest.install(REPO / "scenery" / "KOAK", "KOAK", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
