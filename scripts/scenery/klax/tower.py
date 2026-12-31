"""KLAX control tower: the 1996 tower with two crossed vaulted roofs, and the low building round its foot.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/klax/tower.py -- --out .tmp/scenery/klax

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together: every part is a closed shape of its own. The shaft carries the dark body, whose walls are
one relief bent to its lean; the two vaults lie on it as slabs, and the cab stands on their crossing. Parts that
repeat on the other side are turned half round. The GLB is then read back from disk and measured.

The cab's panes stand in the file twice, dark and see-through, each as a node of its own (common/cab_glass.py). The app
draws the see-through ones while it draws the room behind them. Every measure but theirs is taken without them.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (the dossier's u, called east) points to
compass bearing 83.3 and +Y (v, north) to 353.3.

Sources in the comments: "brief" is docs/modelling/briefs/klax-tower.md, "klax-cab.md" lies beside it, "dossier" is docs/modelling/dossiers/klax.md.
L is lidar, M a photo with a solved camera, D a photo measured for the brief, S an estimate settled in the brief,
"chosen" a choice made here.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path

import bpy
import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.cab_glass import (
    CLEAR_PANES,
    measure_panes,
    set_panes_apart,
    without_clear_panes,
)
from common.mesh import (
    GROUND_ROWS,
    Solid,
    ball,
    box,
    extrude,
    ground_shade,
    inset,
    normalised,
    pillar,
    prism,
    relief,
    to_object,
    tube,
)
from common.textures import blank, blend, line, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 83.3  # bearing of +X (dossier, L)
LATITUDE, LONGITUDE = 33.9440061, -118.4038372  # shaft axis at ground (dossier, L)
EYE = 78.86  # the eye above the model's ground: 1.76 over the cab's floor at 77.10 (klax-cab.md, "The eye")
EYE_UNFLATTENED = 80.03  # where height alone puts it with terrain flattening off (klax-cab.md, "Place")
# The app adds height to its own field elevation (38.1 m) until it knows the ground it draws under the model, then heightAboveGround to that.
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 74.9, "heightAboveGround": EYE, "heading": 102}  # klax-cab.md
REPLACES = ["way/413226266", "way/534332717", "way/1372242249"]  # brief

# ---------------------------------------------------------------- shaft
SKIRT = -3.0  # look guide, section 8
SHAFT = 9.7 / 2  # half a side (L)
SHAFT_TOP = 66.5  # hidden in the body
JOINT_AT, JOINT_EVERY = 25.9, 3.61  # level joints (L, M)
TILE_WIDE = 9.7 / 3  # three tiles fill a face, 16 ribs each (brief)
STRIP_HALF, STRIP_TOP, STRIP_FOOT = 0.35, 65.75, 17.3  # glass strip (M: to 65.7 m, the slot's head); it starts inside the saddle roof
STRIP_PANES, STRIP_DARK = 27, 7  # frames every 1.8 m; a quarter of the panes dark at night (brief)
SHALLOW = 0.10  # how far strip, louvres and gable louvre are sunk (brief)
EAST_LOUVRE = (0.6, 46.6, 49.5)  # half width, foot, head (M)
NORTH_LOUVRE = (-1.9, 0.6, 53.4)  # u, half a side, middle height (M)
RISER = (-6.4, (-0.85, -0.4, 0.1, 0.55), 0.175)  # u, v of the four pipes, radius (S)
RISER_TOP, RISER_BRACKET = 51.0, (2.0, 0.25)  # brief
RISER_GREY = (-0.4, 0.1)  # the inner two pipes are dark (t11n_o.jpg)

# ---------------------------------------------------------------- glass bays (M)
BAY_OUT = [(54.25, 4.9), (55.0, 4.92), (57.8, 5.5), (61.4, 6.2), (64.8, 6.7)]
BAY_HALF = [(55.0, 3.45), (57.8, 3.8), (61.4, 4.1), (64.8, 4.3)]
BAY_FOOT, BAY_TOP = 54.25, 65.0  # the top is hidden in the soffit
BAY_LINES = [-3.24, -2.16, -1.08, 0.0, 1.08, 2.16, 3.24]  # upright frames, parallel, 1.08 m apart (M, t07_o.jpg)
BAY_ROWS = [BAY_TOP, 62.45, 61.4, 58.95, 57.8, 56.7]  # level frames and transoms, then the curved foot (M, t07_o.jpg, t08_o.jpg)
TRANSOMS, TRANSOM_HIGH, TRANSOM_PROUD = (61.4, 57.8), 0.25, 0.15  # brief

# ---------------------------------------------------------------- oval artwork
OVAL_AT, OVAL_SIZE, OVAL_TURN = (0.2, 32.3), (6.5, 5.0), 30.0  # v and height; width and height as seen (M); degrees (D)
OVAL_BLUNT = 0.16  # how much wider the south end is than the north one (chosen, from te07_o.jpg)
OVAL_PROUD, OVAL_RING = 0.12, 0.15  # brief
OVAL_DOT, OVAL_WIRE = 0.18, 0.05  # across, and how wide a wire is (art review)
# The wires over the face, from rim to rim: across and up from its middle, traced from t19_o.jpg turned square on.
# Where one is lost against the rim or another wire there, it is carried on to the rim (chosen).
OVAL_WIRES = (
    ((-3.06, 0.59), (-1.45, 1.09), (0.09, 1.71), (1.17, 2.40)),
    ((-3.29, 0.17), (-1.29, 0.78), (0.25, 1.40), (2.02, 2.28)),
    ((-2.06, 1.67), (-1.95, 0.71), (-1.83, -0.22), (-2.06, -1.14), (-1.79, -2.56)),
    ((-1.91, 1.67), (-1.33, 0.25), (-0.98, -0.60), (-0.71, -1.37), (-0.97, -1.95), (-0.37, -2.83)),
    ((-2.75, 1.17), (-1.68, 0.75), (-0.60, 0.21), (-0.10, -0.83), (1.55, -2.29)),
    ((-1.29, 1.98), (-0.14, 0.82), (0.63, 0.21), (1.17, -0.52), (2.25, -1.56)),
    ((3.02, 1.75), (2.09, 1.32), (1.32, 0.78), (0.09, 0.28), (-1.68, -0.14), (-3.45, -0.33)),
    ((0.09, 2.40), (0.94, 1.40), (1.48, 0.63), (2.09, -0.06), (2.82, -1.06)),
    ((-3.41, -0.10), (-2.52, -0.83), (-2.06, -1.22), (-0.98, -1.95), (0.55, -2.75)),
    ((-3.25, 0.52), (-2.45, -0.06), (-1.83, -0.83), (-0.68, -1.37), (0.63, -1.83), (1.86, -2.18)),
    ((-2.37, 1.48), (-2.48, 0.02), (-2.75, -0.68), (-2.87, -1.68)),
    ((-3.37, -0.79), (-2.45, -1.68), (-1.83, -2.60)),
)

# ---------------------------------------------------------------- the two vaults
VAULT_TOP, VAULT_RADIUS, VAULT_THICK = 76.85, 24.0, 0.9  # north-south (L, M)
VAULT_U, VAULT_V = 6.8, 14.85  # half sizes (L)
LIP, LIP_BULGE = 0.35, 0.068  # round lip along each tip (D), and how far it stands past the roof's edge
SIDE_ROOF_U, SIDE_ROOF_V, SIDE_ROOF_EDGE = 12.8, 6.7, 0.15  # east-west (L; edge S)
SIDE_ROOF_DROP = 0.07  # its middle line runs this far under the north-south circle turned round (fits L within 0.07 m)
SIDE_ROOF_RADIUS = 26.0  # across: 0.80 m lower at v 6.4 (L: 0.70 to 0.80)
SKYLIGHT_U, WINDOW_HALF, SKYLIGHT_PROUD = 10.7, 4.9, 0.05  # M, brief

# ---------------------------------------------------------------- the dark body
BODY_V = 6.6  # M
# The gable leans through these two (brief: 12.5 at 71.65 m, and the faces' side edges 10.3 at 65.9 m).
GABLE = [(65.9, 10.3), (71.65, 12.5)]
GABLE_TOP_U = 12.75  # just inside the roof's edge
# Lower edge of the faces, and of the whole soffit: it runs level from face to face (M: 0, 6.8 and 10.3 m from the
# axis). The brief also gives the gable's foot as 64.9 m and the soffit's inner end as 64.1 m, which would hang
# 1.0 and 0.5 m below these edges; t07_o.jpg, t08_o.jpg and t19_o.jpg show one level line at 65.9 m.
SOFFIT = (64.2, 0.002954, 0.0001232)  # height at u 0, and what u squared and u to the fourth add
# The slot is open right back to the shaft, 1.75 m (t08_o.jpg shows the strip's glass up to 65.7 m at its back). It
# runs 0.2 m on into the shaft, so that the strip closes it.
SLOT_HALF, SLOT_TOP, SLOT_DEPTH = 0.6, 65.7, 1.95
GABLE_LOUVRE = (5.0, 66.7, 70.1)  # half width, foot, head (D)
GABLE_SILL, GABLE_HEAD = 71.65, 0.10  # window: its foot (M), and how far its head stays under the roof's edge
SQUARES, SQUARE_HALF, SQUARE_Z = (2.45, -0.3, -2.5), 0.55, (71.5, 72.75)  # D
FACE_WINDOW = (-0.4, 0.9, 66.9, 69.0)  # north face only (D)
RECESS = 0.20  # brief
WALKWAY_Z, WALKWAY_U, WALKWAY_V, WALKWAY_OUT, WALKWAY_THICK = 70.4, 12.5, 6.9, 13.9, 0.20  # L
WALKWAY_CORNER, WALKWAY_BRACKETS, BRACKET_THICK = 0.6, 3.0, 0.08  # chosen; S

# ---------------------------------------------------------------- cab: middle of a main side and of a corner side
PARAPET = (82.5, 6.2, 6.95)  # L
GLASS_HEAD = (80.2, 5.65, 6.43)  # M
GLASS_SILL = (77.65, 4.97, 5.76)  # M
BAND_FOOT = (76.50, 76.20)  # inside the vaults: at the four points nearer v 0, and at the four on the sides facing v (brief)
MULLION = (0.15, 0.10)  # width, depth (D)
# Each bar runs on to the ceiling behind the fascia: its section, and at both ends the height and how far inside the cab's outside.
BAR_HEAD, BAR_HEAD_FROM, BAR_HEAD_TO = (0.14, 0.10), (80.15, 0.06), (81.06, 0.68)  # brief
ROOF_DECK, PARAPET_THICK = 81.6, 0.4  # L, brief
# The ceiling's rim (brief: 81.0 m) stays this far short of the fascia. A flat slab 0.05 m short of it (brief) came
# through the fascia in the app as a row of dashes, and one 0.35 m short still as a few specks: a face seen nearly
# edge-on has its depth misjudged by a metre or more at its rim. So both faces rise steeply from the rim, and go on
# level only well behind the fascia.
CEILING, CEILING_GAP, CEILING_THICK = 81.0, 0.60, 0.08
CEILING_RISE, CEILING_SLOPES = 0.45, (0.97, 0.50)  # and over what distance the underside and the top take that rise
PENTHOUSE, PENTHOUSE_TOP, PENTHOUSE_RIM = 4.0, 84.3, 0.3  # L, brief
CAP_RADIUS, CAP_TOP = 1.6, 84.7  # L
RAIL_TOP, RAIL_THICK = 85.4, 0.06  # L, brief
ARM_WIDE, ARM_DEEP = 0.8, 0.75  # M (t07_o.jpg, t08_o.jpg), S
ARM = ((4.0, 84.0), (7.2, 82.5))  # its top: distance and height at both ends (L; M, t07_o.jpg, te07_o.jpg and t08_o.jpg)
MAST = (4.3, 1.1, 87.9, 0.10, 0.35, 0.5)  # u, v, top, thickness; drum across and high (L, brief)
WHIPS, WHIP_OUT, WHIP_TOPS, WHIP_THICK = range(20, 360, 45), 5.3, (87.3, 86.1), 0.06  # S
LAMP_AT, LAMP_Z, LAMP_SIZE, LAMP_APART, LAMP_POST = 3.0, 85.0, 0.5, 0.6, 0.08  # M, brief

# ---------------------------------------------------------------- struts, frames and balconies (dossier's table)
STRUT_U, STRUT_LOW, STRUT_HIGH, STRUT_THICK = 3.6, (5.6, 57.5), (12.0, 72.5), 0.65  # v and height at both ends
OUTER_BRANCH, INNER_BRANCH = (62.0, 5.9, 9.6, 0.45), (68.3, 1.1, 9.8, 0.35)  # leaves at; u and v at the vault; thickness
STRUT_BURIED = 0.35  # along the strut, so that its whole end lies 0.1 m or more inside the vault
CROSS_TUBE = (1.6, 5.3, 6.5, 58.3, 0.68)  # u from, u to, v, height, thickness (M)
STRUT_RUNS_ON = 1.2  # below the cross tube (brief)
FIN = (4.35, 0.30, (6.2, 59.2), (5.5, 51.9), 51.1)  # u, thickness (D, t08_o.jpg), front edge high and low, foot
APEX, FRAME_FOOT, CROSSBAR, FRAME_THICK = (13.5, 0.0, 70.9), (6.9, 4.2, 50.5), 61.65, 0.32  # M, L
FRAME_PLATE = (66.5, 1.2, 0.12)  # height, width (D), thickness (chosen)
UPPER_FLOOR, UPPER_OUT, UPPER_V, UPPER_DEEP = (
    58.4,
    11.8,
    (-2.5, 2.6),
    (0.9, 0.45),
)  # L; depth at the shaft and at the tip (M, t07_o.jpg and t08_o.jpg)
LOWER_FLOOR, LOWER_OUT, LOWER_V, LOWER_RETURN = 51.2, (7.0, 5.6), 7.5, 4.0  # L, M: u in the middle and at the tips
LOWER_FASCIA, LOWER_TIP = (49.1, 51.3), 50.1  # brief; the foot rises towards the tips (M, t07_o.jpg)
RAILING, POST_EVERY = 1.1, 1.5  # brief
DISH_RADIUS, DISH_DEEP = 0.6, 0.4  # brief

# ---------------------------------------------------------------- base building
HALL_U, HALL_V, HALL_TOP, HALL_RADIUS, HALL_THICK = (13.8, 30.1), (-21.6, 21.8), 24.35, 43.0, 0.9  # L
HALL_WALL_U, HALL_WALL_V = (14.7, 29.2), 15.0  # L
STOREY = (2.0, 0.3, 5.7, 13.0)  # depth, floor, head, half width (S)
COLUMNS, COLUMN_RADIUS, COLUMN_IN = (-7.8, -2.6, 2.6, 7.8), 0.4, 0.55  # S; places chosen
HALL_WINDOWS, HALL_WINDOW_HALF, HALL_WINDOW_Z = (-2.3, 0.7), 0.45, (17.8, 19.4)  # D
END_PANEL_U, END_PANEL_Z, END_PANEL_ROWS = (18.5, 25.5), (6.0, 16.0), 6  # S
EAVES_TUBE, EAVES_FOOT, EAVES_HEAD, EAVES_SPREAD = 0.40, (15.4, 6.0), 20.5, 1.7  # S
EAVES_FEET_U = (17.0, 27.0)  # S
SADDLE = [(-10.2, 13.7), (-6, 15.8), (0, 18.2), (5, 19.4), (10, 19.8), (14.75, 19.8)]  # u and height of the middle line (D)
SADDLE_V, SADDLE_THICK, SADDLE_ARCH = 8.2, 0.5, 1.5  # L, D
SUNKEN = (4.9, 2.7, 18.8, 14.3)  # from u, half width, height (L), to u (under the hall's vault, out of sight)
SADDLE_WALL_U, SADDLE_WALL_V = -9.2, 7.2  # brief
WEST_OPENING = (3.0, 0.3, 4.0, 6.6)  # depth, floor, head (S), half width (chosen)
CANOPY_U, CANOPY_V, CANOPY_Z, CANOPY_ARCH, CANOPY_THICK = (29.2, 35.2), 8.3, (16.5, 13.7), 1.2, 0.35  # L, D

# ---------------------------------------------------------------- colours (brief, "Materials")
SHAFT_COLOUR, ROOF_COLOUR = "#BCB5A8", "#BCB6AC"
# The brief's #6A6D6E at roughness 0.50 measured L* 39 on the sunlit south face in the app at noon, where it asks for
# 22 to 34: the sun's reflection adds to the paint. This gives the look it describes.
BODY_COLOUR, BODY_ROUGHNESS = "#656666", 0.75
SIDE_ROOF_COLOUR, HALL_ROOF_COLOUR = "#6B6B66", "#8E8E86"
WHITE_PANEL, WHITE_STEEL, DARK_TRIM, MATT_TOP = "#D9D4C8", "#E4E2DB", "#6E7278", "#C9C5BC"
DARK, GREY, BAY_GLASS = "#3A3C3E", "#7F858A", "#3A787D"
CAB_SILL_COLOUR, CAB_HEAD_COLOUR = "#14191C", "#24312F"
CAB_GLOW = [(0.044, 0.041, 0.038), (0.030, 0.028, 0.026)]  # look guide, section 7
BAY_GLOW, STRIP_GLOW = (0.38, 0.48, 0.38), (0.31, 0.39, 0.31)  # brief
WARM, NEUTRAL, COOL = (1.0, 0.70, 0.40), (1.0, 0.84, 0.64), (0.82, 0.88, 1.0)
GABLE_LIT, END_LIT = (3, 4, 5), 0.60  # which three gable panes, and the share of the end panels (brief)

rng = np.random.default_rng(467)

# ---------------------------------------------------------------- texture sheet
# One tile of each strip along the sheet covers so many metres. Rows are pixels from the bottom.
SHEET_WIDTH, SHEET_HEIGHT, GUTTER = 1024, 2048, 8
STRIPS = {
    "body": (8, 736),
    "louvre": (752, 832),
    "dark": (848, 912),
    "grey": (928, 992),
    "seams": (1008, 1136),
    "fascia": (1152, 1312),
    "drawing": (1328, 1888),
    "white": (1904, 2040),
}
BODY_TILE, BODY_FROM, BODY_HIGH = 12.0, 64.1, 11.3  # metres along, lowest height, metres up the strip
SEAM, SEAMS = 0.45, 16  # brief
FASCIA_TILE, FASCIA_JOINT = 8.0, 1.0  # brief
BLADE, BLADES = 0.10, 32  # chosen
OVAL_LEFT, OVAL_PIXELS = 16, 104  # first column, pixels to a metre
PANE_WIDE, PANE_HIGH, PANE_FRAME = 132, 124, 3  # pixels; half a frame round each pane
PANES = ("bay", "unlit", "neutral", "warm", "strip", "strip unlit", "cool", "cab")
PANE_SPOTS = {name: (728 + 148 * (k % 2), 1336 + 138 * (k // 2)) for k, name in enumerate(PANES)}


# ================================================================ helpers
class Curve:
    """A smooth curve (cubic spline) through points. It starts level, and is constant before the first."""

    def __init__(self, points):
        self.x, self.y = (np.array(c, float) for c in zip(*points))
        n, gap, rise = len(points), np.diff(self.x), np.diff(self.y)
        a, b = np.zeros((n, n)), np.zeros(n)
        a[0, 0], a[0, 1], b[0] = 2 * gap[0], gap[0], 6 * rise[0] / gap[0]
        a[-1, -1] = 1
        for i in range(1, n - 1):
            a[i, i - 1 : i + 2] = gap[i - 1], 2 * (gap[i - 1] + gap[i]), gap[i]
            b[i] = 6 * (rise[i] / gap[i] - rise[i - 1] / gap[i - 1])
        self.bend = np.linalg.solve(a, b)

    def __call__(self, x):
        x = min(max(x, self.x[0]), self.x[-1])
        i = min(int(np.searchsorted(self.x, x, "right")) - 1, len(self.x) - 2)
        gap = self.x[i + 1] - self.x[i]
        s, t = (self.x[i + 1] - x) / gap, (x - self.x[i]) / gap
        curve = (s**3 - s) * self.bend[i] + (t**3 - t) * self.bend[i + 1]
        return s * self.y[i] + t * self.y[i + 1] + curve * gap * gap / 6


def row(strip, part):
    """The height on the sheet, 0 to 1, of a place in a strip (0 its foot, 1 its head)."""
    low, high = STRIPS[strip]
    return (low + (high - low) * part) / SHEET_HEIGHT


def pane_uv(name, across, up):
    """A place on one of the drawn panes."""
    left, foot = PANE_SPOTS[name]
    return ((left + across * PANE_WIDE) / SHEET_WIDTH, (foot + up * PANE_HIGH) / SHEET_HEIGHT)


# The plain spot of the sheet for each material, by the name used here. Two of them share a material with another.
SPOTS = {
    "shaft": ("shaft", (0.5 + 0.5 / 16, 0.5)),
    "body": ("body", (1.5 / BODY_TILE, row("body", 0.75 / BODY_HIGH))),
    "seams": ("seams", (0.5 / SEAMS, row("seams", 0.5))),
    "white": ("white", (0.5, row("white", 0.5))),
    "dark": ("dark", (0.5, row("dark", 0.5))),
    "grey": ("dark", (0.5, row("grey", 0.5))),
    "glass": ("glass", pane_uv("unlit", 0.5, 0.5)),
    "cab": ("cab", pane_uv("cab", 0.5, 0.5)),
}


def settle(solid):
    """Puts every face that was made without texture on its material's plain spot."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material in SPOTS:
            material, spot = SPOTS[material]
            if all(tuple(uv) == (0.5, 0.5) for uv in uvs):
                uvs = [spot] * 3
        kept.append((ids, material, uvs, normals, shades))
    solid.triangles = kept
    return solid


def turned(solid):
    """The same shape on the other side of the tower: half a turn round the shaft's axis."""
    other, flip = Solid(solid.name + " turned"), np.array([-1.0, -1.0, 1.0])
    other.points = [p * flip for p in solid.points]
    other.triangles = [
        (ids, material, uvs, [np.asarray(n) * flip for n in normals], shades) for ids, material, uvs, normals, shades in solid.triangles
    ]
    return other


def both(solids):
    return [*solids, *(turned(s) for s in solids)]


def tint(wanted, base=ROOF_COLOUR):
    """The vertex colour that turns one base colour into a darker one."""
    return to_linear(rgb(wanted)) / to_linear(rgb(base))


def slab(name, us, vs, top, thick, over, under, edge, uv=None, colour=1.0, under_shade=0.8, sunk=None, foot=None):
    """A curved plate over a grid. top is a function of x and y; the underside is as far below as the plate is thick,
    or foot, a function too. sunk(x, y) may give a cell away from the edge a level top of its own."""
    solid = Solid(name)
    cells = {}
    for i, (u0, u1) in enumerate(pairwise(us)):
        for j, (v0, v1) in enumerate(pairwise(vs)):
            own = sunk((u0 + u1) / 2, (v0 + v1) / 2) if sunk else None
            corners = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            cells[i, j] = corners, [own or top(*p) for p in corners], [foot(*p) if foot else top(*p) - thick for p in corners], own

    def normal(x, y):
        e = 1e-3
        return normalised(np.array([(top(x - e, y) - top(x + e, y)) / (2 * e), (top(x, y - e) - top(x, y + e)) / (2 * e), 1.0]))

    tone = colour if np.isscalar(colour) else np.asarray(colour)
    for corners, high, low, own in cells.values():
        smooth = None if own else [normal(*p) for p in corners]
        solid.face(
            [(*p, z) for p, z in zip(corners, high)],
            "matt" if own else over,
            [uv(*p) for p in corners] if uv and not own else None,
            smooth,
            [0.85 if own else tone] * 4,
        )
        solid.face([(*p, z) for p, z in zip(corners, low)][::-1], under, None, None if own else [-n for n in smooth[::-1]], [under_shade * tone] * 4)
    for i in range(len(us)):
        for j in range(len(vs)):
            # The edges that start at this grid point: along u, and along v. Each lies between two cells.
            for before, after, ends, way in (((i, j - 1), (i, j), (0, 1), (0, 1, 0)), ((i - 1, j), (i, j), (0, 3), (1, 0, 0))):
                if before not in cells and after not in cells:
                    continue
                if after in cells:
                    corners, high, low, _ = cells[after]
                    place = [corners[k] for k in ends]
                    one = [(high[k], low[k]) for k in ends]
                if before in cells:
                    corners, high, low, _ = cells[before]
                    back = (3, 2) if ends == (0, 1) else (1, 2)
                    place = [corners[k] for k in back]
                    two = [(high[k], low[k]) for k in back]
                way = np.array(way, float)
                if before not in cells or after not in cells:
                    (h0, l0), (h1, l1) = one if after in cells else two
                    solid.face(
                        [(*place[0], l0), (*place[1], l1), (*place[1], h1), (*place[0], h0)], edge, None, None, 1.0, -way if after in cells else way
                    )
                    continue
                a, b = [z[0] for z in two], [z[0] for z in one]
                if max(abs(a[0] - b[0]), abs(a[1] - b[1])) > 1e-6:
                    facing = way * (1 if a[0] + a[1] > b[0] + b[1] else -1)
                    solid.face([(*place[0], a[0]), (*place[1], a[1]), (*place[1], b[1]), (*place[0], b[0])], edge, None, None, 0.9, facing)
    return solid


def barrel(name, x, across, crown, radius, thick, steps, colour, drop=None, lip=0.0):
    """A vault: part of a round roof running along y, straight along x, with square-cut ends. drop = (y, z) lets the
    part within y of the middle reach down to a level foot at z, hidden in what it stands on. lip is the thickness of a
    half-round bead along the top of both ends, which are then as pale as the roof."""
    solid, axis = Solid(name), crown - radius
    places = sorted({*np.linspace(*across, steps + 1), *((-drop[0], drop[0]) if drop else ())})
    ways = [np.array([0.0, y / radius, math.sqrt(1 - (y / radius) ** 2)]) for y in places]
    outer = [np.array([0, 0, axis]) + radius * w for w in ways]
    inner = [np.array([0, 0, axis]) + (radius - thick) * w for w in ways]
    inside = [bool(drop) and abs(y) < drop[0] - 1e-6 for y in places]
    middle = [bool(drop) and abs(a + b) / 2 < drop[0] for a, b in pairwise(places)]
    foot = [np.array([0, p[1], drop[1]]) if drop else None for p in inner]
    length = places[-1] - places[0]
    beads = {}  # for each end: the bead's outline from the roof's edge down to the end face, and which way it faces
    for k, sign in ((0, -1), (len(places) - 1, 1)) if lip else ():
        up, out = ways[k], sign * np.array([0.0, ways[k][2], -ways[k][1]])
        turn = [math.cos(a) * up + math.sin(a) * out for a in np.linspace(0, math.pi, 9)]
        beads[k] = [outer[k] + lip / 2 * (t - up) for t in turn], turn

    def at(p, side):
        return p + np.array([x[side], 0, 0])

    def uv(k, side):
        return (x[side] / (SEAM * SEAMS), row("seams", 0.1 + 0.8 * (places[k] - places[0]) / length))

    for k in range(len(places) - 1):
        n = k + 1
        solid.face(
            [at(outer[k], 0), at(outer[k], 1), at(outer[n], 1), at(outer[n], 0)],
            "seams",
            [uv(k, 0), uv(k, 1), uv(n, 1), uv(n, 0)],
            [ways[k], ways[k], ways[n], ways[n]],
            [colour] * 4,
        )
        low = foot if middle[k] else inner
        flat = [np.array([0, 0, -1.0])] * 4 if middle[k] else [-ways[n], -ways[n], -ways[k], -ways[k]]
        solid.face([at(low[n], 0), at(low[n], 1), at(low[k], 1), at(low[k], 0)], "seams", None, flat, [0.75 * np.asarray(colour)] * 4)
        for side, facing in ((0, (-1, 0, 0)), (1, (1, 0, 0))):
            if middle[k] and not inside[n]:
                ring = [outer[k], outer[n], inner[n], foot[n], foot[k]]
            elif middle[k] and not inside[k]:
                ring = [outer[n], outer[k], inner[k], foot[k], foot[n]]
            elif n in beads:
                ring = [outer[k], outer[n], beads[n][0][-1], low[n], low[k]]
            elif k in beads:
                ring = [outer[n], outer[k], beads[k][0][-1], low[k], low[n]]
            else:
                ring = [outer[k], outer[n], low[n], low[k]]
            solid.face([at(p, side) for p in ring], "trim", facing=facing)
            for end in (e for e in (k, n) if e in beads):
                solid.face([at(p, side) for p in beads[end][0]], "seams", None, None, [colour] * 9, facing)
    if drop:
        for k in (k for k, y in enumerate(places) if abs(abs(y) - drop[0]) < 1e-6):
            solid.face([at(inner[k], 0), at(inner[k], 1), at(foot[k], 1), at(foot[k], 0)], "trim", facing=(0, places[k], 0))
    for k, way in ((0, -1), (len(places) - 1, 1)):
        edge, turn = beads.get(k, ([outer[k]], None))
        for i in range(len(edge) - 1):
            cell = [at(edge[i], 0), at(edge[i], 1), at(edge[i + 1], 1), at(edge[i + 1], 0)]
            solid.face(cell, "seams", None, [turn[i], turn[i], turn[i + 1], turn[i + 1]], [colour] * 4, turn[i] + turn[i + 1])
        cell = [at(edge[-1], 0), at(edge[-1], 1), at(inner[k], 1), at(inner[k], 0)]
        solid.face(cell, "seams" if turn else "trim", None, None, [colour] * 4 if turn else 1.0, facing=(0, way, 0))
    return solid


def beam(name, path, width, deep, side, top=None):
    """A bar of rectangular section along points in one upright plane: width level across it, deep downwards from the path."""
    solid, path = Solid(name), [np.asarray(p, float) for p in path]
    rings = []
    for k, p in enumerate(path):
        along = normalised(path[min(k + 1, len(path) - 1)] - path[max(k - 1, 0)])
        out = normalised(np.cross(along, (0, 0, 1)))
        down = normalised(np.cross(along, out))
        down = down if down[2] < 0 else -down
        rings.append([p - out * width / 2, p + out * width / 2, p + out * width / 2 + down * deep, p - out * width / 2 + down * deep])
    for a, b in pairwise(rings):
        for i in range(4):
            j = (i + 1) % 4
            solid.face([a[i], a[j], b[j], b[i]], (top or side) if i == 0 else side, facing=(a[i] + a[j]) / 2 - sum(a) / 4)
    solid.face(rings[0], side, facing=path[0] - path[1])
    solid.face(rings[-1], side, facing=path[-1] - path[-2])
    return solid


def loop_tube(name, path, radius, material, sides=10):
    """A round, smooth tube along a closed level path."""
    solid, n = Solid(name), len(path)
    path = [np.asarray(p, float) for p in path]
    rings, turns = [], []
    for k, p in enumerate(path):
        along = normalised(normalised(path[(k + 1) % n] - p) + normalised(p - path[k - 1]))
        out = np.array([along[1], -along[0], 0])
        turn = [math.cos(a) * out + math.sin(a) * np.array([0, 0, 1.0]) for a in 2 * math.pi * np.arange(sides) / sides]
        turns.append(turn)
        rings.append([p + radius * t for t in turn])
    for k in range(n):
        m = (k + 1) % n
        for i in range(sides):
            j = (i + 1) % sides
            solid.face(
                [rings[k][i], rings[m][i], rings[m][j], rings[k][j]],
                material,
                None,
                [turns[k][i], turns[m][i], turns[m][j], turns[k][j]],
                facing=turns[k][i] + turns[k][j],
            )
    return solid


def railing(name, path, floor, material="grey"):
    """Posts and one top rail along an open path."""
    made, line_up = [], []
    for a, b in pairwise([np.asarray(p, float) for p in path]):
        parts = max(1, round(np.linalg.norm(b - a) / POST_EVERY))
        line_up += [a + (b - a) * k / parts for k in range(parts)]
    line_up.append(np.asarray(path[-1], float))
    centre, half = floor + RAILING - RAIL_THICK / 2, RAIL_THICK / 2
    made.append(tube(name + " rail", [(*p, centre) for p in line_up], half * math.sqrt(2), material, 4, (0, 0, 1)))
    for p in line_up:
        post = half - 0.003  # not flush with the rail's sides
        made.append(box(name + " post", (p[0] - post, p[0] + post), (p[1] - post, p[1] + post), floor - 0.05, centre, material))
    return made


# ================================================================ shaft
def shaft_uv(p, out):
    """The ribbed tile on an upright wall: three to a shaft face, its joint on the shaft's level joints."""
    along = p[1] * out[0] - p[0] * out[1]
    return (along / TILE_WIDE + 0.5, (p[2] - JOINT_AT) / JOINT_EVERY)


def wall_out(middle, half_u, half_v, centre=(0.0, 0.0)):
    """Which way the wall of a rectangle faces at a point on it."""
    a, b = (middle[0] - centre[0]) / half_u, (middle[1] - centre[1]) / half_v
    return np.array([math.copysign(1, a), 0, 0]) if abs(a) > abs(b) else np.array([0, math.copysign(1, b), 0])


def louvre_uv(low, wide):
    """Level blades, along the height of an opening that starts at low across it."""
    return lambda across, z: (z / (BLADE * BLADES), row("louvre", 0.1 + 0.8 * min(max((across - low) / wide, 0), 1)))


def dark_panes(count, dark, longest=2):
    """Which of a line of panes are unlit: never more than so many together."""
    while True:
        unlit = np.isin(np.arange(count), rng.permutation(count)[:dark])
        if max(len(run) for run in "".join("x" if u else " " for u in unlit).split(" ")) <= longest:
            return unlit


def build_shaft():
    solid = Solid("shaft")
    panes = np.linspace(STRIP_FOOT, STRIP_TOP, STRIP_PANES + 1)
    levels = sorted({SKIRT, *GROUND_ROWS, *panes, *EAST_LOUVRE[1:], *(NORTH_LOUVRE[2] + d * NORTH_LOUVRE[1] for d in (-1, 1)), SHAFT_TOP})
    s, (at, half, height) = SHAFT, NORTH_LOUVRE
    path = [(-s, -s), (-STRIP_HALF, -s), (STRIP_HALF, -s), (s, -s), (s, -EAST_LOUVRE[0]), (s, EAST_LOUVRE[0]), (s, s)]
    path += [(STRIP_HALF, s), (-STRIP_HALF, s), (at + half, s), (at - half, s), (-s, s)]
    unlit = {side: dark_panes(STRIP_PANES, STRIP_DARK) for side in (-1, 1)}

    def look(middle):
        out = wall_out(middle, s, s)
        z, across = middle[2], middle[0] if out[0] == 0 else middle[1]
        if out[1] and abs(across) < STRIP_HALF and STRIP_FOOT < z < STRIP_TOP:
            k = int(np.searchsorted(panes, z)) - 1
            name = "strip unlit" if unlit[int(out[1])][k] else "strip"
            uv = lambda p, side: pane_uv(name, 0.5 - out[1] * p[0] / STRIP_HALF / 2, (p[2] - panes[k]) / (panes[k + 1] - panes[k]))
            tone = 1 - 0.07 * ((k * 7 + 3) % 5) / 4  # neighbouring panes differ by up to 3 L*
            return SHALLOW, "glass", uv, lambda p: tone
        if out[0] > 0 and abs(across) < EAST_LOUVRE[0] and EAST_LOUVRE[1] < z < EAST_LOUVRE[2]:
            blades = louvre_uv(-EAST_LOUVRE[0], 2 * EAST_LOUVRE[0])
            return SHALLOW, "dark", lambda p, side: blades(p[1], p[2]), lambda p: 1.0
        if out[1] > 0 and abs(across - at) < half and abs(z - height) < half:
            blades = louvre_uv(at - half, 2 * half)
            return SHALLOW, "dark", lambda p, side: blades(p[0], p[2]), lambda p: 1.0
        return 0.0, "shaft", lambda p, side: shaft_uv(p, out), lambda p: ground_shade(p[2])

    low, high = relief(solid, path, levels, look, {})
    solid.flat(low, lambda x, y: SKIRT, "shaft", up=False)
    solid.flat(high, lambda x, y: SHAFT_TOP, "shaft")
    return solid


def build_riser():
    """The pipes up the west face, the inner two grey, tied to the wall at every level joint."""
    u, places, radius = RISER
    middle, (wide, high) = (min(places) + max(places)) / 2, RISER_BRACKET
    made = [tube("riser", [(u, v, saddle(u, v) - 0.2), (u, v, RISER_TOP)], radius, "grey" if v in RISER_GREY else "steel", 12) for v in places]
    joint = JOINT_AT - 2 * JOINT_EVERY
    while joint < LOWER_FASCIA[0] - 1:
        z = (joint - high / 2, joint + high / 2)
        made.append(box("bracket", (u - 0.26, u + 0.26), (middle - wide / 2, middle + wide / 2), *z, "steel"))
        for side in (-1, 1):
            v = sorted((middle + side * (wide / 2 - 0.03), middle + side * (wide / 2 - 0.21)))
            made.append(box("bracket arm", (u + 0.1, -SHAFT + 0.05), v, z[0] + 0.03, z[1] - 0.03, "steel"))
        joint += JOINT_EVERY
    return made


def build_oval():
    """The egg-shaped plate on the east face: a dark ring round a drawn face."""
    turn, steps = math.radians(OVAL_TURN), 48
    angles = 2 * math.pi * np.arange(720) / 720

    def egg(angle, a, b):
        x, y = a * np.cos(angle), b * np.sin(angle) * (1 - OVAL_BLUNT * np.cos(angle))
        return np.column_stack([x * math.cos(turn) - y * math.sin(turn), x * math.sin(turn) + y * math.cos(turn)])

    a, b = 3.5, 2.1
    for _ in range(40):  # close in on the two half axes that give the size as seen
        size = np.ptp(egg(angles, a, b), axis=0)
        a, b = a * (OVAL_SIZE[0] / size[0]) ** 1.2, b * (OVAL_SIZE[1] / size[1]) ** 1.2
    whole = egg(angles, a, b)
    offset = (whole.max(0) + whole.min(0)) / 2
    outer = [tuple(p) for p in (whole - offset)[:: 720 // steps]]
    inner = inset(outer, OVAL_RING)
    solid = Solid("oval")

    def at(p, out):
        return np.array([SHAFT + out, OVAL_AT[0] + p[0], OVAL_AT[1] + p[1]])

    def uv(p):
        return (
            (OVAL_LEFT + (p[0] + OVAL_SIZE[0] / 2) * OVAL_PIXELS) / SHEET_WIDTH,
            (STRIPS["drawing"][0] + GUTTER + (p[1] + OVAL_SIZE[1] / 2) * OVAL_PIXELS) / SHEET_HEIGHT,
        )

    for (p, q), (r, s) in zip(zip(outer, outer[1:] + outer[:1]), zip(inner, inner[1:] + inner[:1])):
        solid.face([at(p, OVAL_PROUD), at(q, OVAL_PROUD), at(s, OVAL_PROUD), at(r, OVAL_PROUD)], "dark", facing=(1, 0, 0))
        solid.face([at(p, -0.05), at(q, -0.05), at(q, OVAL_PROUD), at(p, OVAL_PROUD)], "dark", facing=at(p, 0) - at((0, 0), 0))
        solid.face([at(p, -0.05), at(q, -0.05), at((0, 0), -0.05)], "dark", facing=(-1, 0, 0))
        solid.face([at(r, OVAL_PROUD), at(s, OVAL_PROUD), at((0, 0), OVAL_PROUD)], "white", [uv(r), uv(s), uv((0, 0))], facing=(1, 0, 0))
    return solid


# ================================================================ glass bays
bay_out, bay_half = Curve(BAY_OUT), Curve(BAY_HALF)


def bay_foot(v):
    """The curved foot of the bay."""
    return BAY_FOOT + (BAY_HALF[0][0] - BAY_FOOT) * (v / BAY_HALF[0][1]) ** 2


def build_bay():
    """The curved glass on the east face: one pane of the sheet to each pane, its front bent in height only."""
    solid, back = Solid("bay"), SHAFT - 0.15
    # Mesh rows: every frame, one more between two frames, and the foot, which is a curve.
    rows = []
    for head, foot in pairwise([*BAY_ROWS, None]):
        bottom = BAY_HALF[0][0] if foot is None else foot
        rows += [(head, head, foot), ((head + bottom) / 2, head, foot)]
    rows.append((None, BAY_ROWS[-1], None))

    def column(k, z):
        """Where column line k (0 to 8) lies at a height, with None for the foot."""
        side = -1 if k == 0 else 1
        if z is None:
            v = side * BAY_HALF[0][1] if k in (0, 8) else BAY_LINES[k - 1]
            return v, bay_foot(v)
        return (side * bay_half(z) if k in (0, 8) else BAY_LINES[k - 1]), z

    def normal(z):
        z = min(max(z, 57.0), 64.0)  # the curve goes level past its ends, and a level pane mirrors a low sun as a white band
        return normalised(np.array([1.0, 0, -(bay_out(z + 0.01) - bay_out(z - 0.01)) / 0.02]))

    for r in range(len(rows) - 1):
        (high, head, foot), low = rows[r], rows[r + 1][0]
        for k in range(8):
            spots = [column(k, low), column(k + 1, low), column(k + 1, high), column(k, high)]
            part = [(z - (bay_foot(v) if foot is None else foot)) / (head - (bay_foot(v) if foot is None else foot)) for v, z in spots]
            name, tone = "unlit" if k in (0, 7) else "bay", 1 - 0.07 * ((3 * k + 5 * (r // 2)) % 7) / 6
            uvs = [pane_uv(name, a, min(max(b, 0), 1)) for a, b in zip((0, 1, 1, 0), part)]
            front = [np.array([bay_out(z), v, z]) for v, z in spots]
            solid.face(front, "glass", uvs, [normal(z) for _, z in spots], [tone] * 4)
            solid.face([np.array([back, v, z]) for v, z in spots][::-1], "dark")
            if r == 0:
                solid.face([front[3], front[2], (back, spots[2][0], high), (back, spots[3][0], high)], "dark", facing=(0, 0, 1))
            if low is None:
                solid.face([front[0], front[1], (back, *spots[1]), (back, *spots[0])], "dark", facing=(0, 0, -1))
        for k, side in ((0, -1), (8, 1)):
            (v0, z0), (v1, z1) = column(k, low), column(k, high)
            bottom = BAY_HALF[0][0] if foot is None else foot
            cell = [(bay_out(z0), v0, z0), (back, v0, z0), (back, v1, z1), (bay_out(z1), v1, z1)]
            uvs = [pane_uv("unlit", a, (z - bottom) / (head - bottom)) for a, z in ((0, z0), (1, z0), (1, z1), (0, z1))]
            solid.face(cell, "glass", uvs, None, [0.96] * 4, facing=(0, side, 0))
    made = [solid]
    for z in TRANSOMS:
        half, out, p = bay_half(z), bay_out(z), TRANSOM_PROUD
        end = back - 0.05
        outline = [(end, -half - p), (out + p, -half - p), (out + p, half + p), (end, half + p)]
        outline += [(end, half - 0.1), (out - 0.1, half - 0.1), (out - 0.1, 0.1 - half), (end, 0.1 - half)]
        made.append(extrude("transom", outline, z - TRANSOM_HIGH / 2, z + TRANSOM_HIGH / 2, "steel"))
    return made


# ================================================================ body and vaults
def vault_top(v):
    """The north-south vault's roof."""
    return VAULT_TOP - VAULT_RADIUS + math.sqrt(VAULT_RADIUS**2 - v * v)


def side_roof(u, v):
    """The east-west vault's roof, round both ways."""
    return vault_top(u) - SIDE_ROOF_DROP - SIDE_ROOF_RADIUS + math.sqrt(SIDE_ROOF_RADIUS**2 - v * v)


def soffit(u):
    return SOFFIT[0] + SOFFIT[1] * u**2 + SOFFIT[2] * u**4


GABLE_SLOPE = (GABLE[1][1] - GABLE[0][1]) / (GABLE[1][0] - GABLE[0][0])


def gable_u(z):
    return GABLE[0][1] + GABLE_SLOPE * (z - GABLE[0][0])


# The body's walls are drawn as an upright block with straight rows, then bent into place: the foot takes the
# soffit's curve, the head the roof's, and the gables lean. BODY_LEVELS are the rows of that block.
FOOT, SLOT_ROW, SQUARE_HEAD, HEAD, TOP = 64.0, SLOT_TOP, SQUARE_Z[1], 74.0, 80.0
BODY_LEVELS = [FOOT, SLOT_ROW, GABLE_LOUVRE[1], FACE_WINDOW[2], FACE_WINDOW[3], GABLE_LOUVRE[2], SQUARE_Z[0], GABLE_SILL, SQUARE_HEAD, HEAD, TOP]
BLOCK_U, INNER_U = 12.8, 7.0  # the block's half length; no bending within INNER_U


def bend(p):
    """From the upright block to the body."""
    x, y, level = abs(p[0]), p[1], min(BODY_LEVELS, key=lambda z: abs(z - p[2]))
    side = math.copysign(1, p[0])
    gable = x > BLOCK_U - 0.3

    def place(edge):
        """u of this point when the gable stands at edge at this height."""
        return edge - (BLOCK_U - x) if gable else x if x <= INNER_U else INNER_U + (x - INNER_U) * (edge - INNER_U) / (BLOCK_U - INNER_U)

    if level <= SLOT_ROW:
        u = place(GABLE[0][1])
        z = soffit(u)
        if level == SLOT_ROW:
            z = SLOT_TOP if z < SLOT_TOP - 0.2 else z + 0.2
            u = place(gable_u(z))
        return np.array([side * u, y, z])
    if level <= GABLE_SILL:
        return np.array([side * place(gable_u(level)), y, level])
    if gable:
        top = side_roof(GABLE_TOP_U, y) - 0.08
    else:
        u = place(GABLE_TOP_U)
        top = VAULT_TOP - 1.55 if u < VAULT_U - 0.05 else side_roof(u, BODY_V) - 0.08
    if level == TOP:
        z = top
    elif not gable and x < 3.2:
        z = level
    elif gable and level == HEAD and abs(y) < BODY_V - 0.5:
        z = top + 0.08 - SIDE_ROOF_EDGE - GABLE_HEAD
    else:
        z = GABLE_SILL + (top - GABLE_SILL) * (0.4 if level == SQUARE_HEAD else 0.75)
    part = (z - GABLE_SILL) / (top - GABLE_SILL)
    return np.array([side * place(GABLE[1][1] + (GABLE_TOP_U - GABLE[1][1]) * part), y, z])


class Bent(Solid):
    """A solid whose points pass through a function on their way in, until that is taken off."""

    bend = None

    def face(self, points, *rest, **more):
        super().face([self.bend(p) for p in points] if self.bend else points, *rest, **more)


def close_rim(solid, rim, default, material, loose, up, shade=None, uv=None):
    """Fills a bent rim, whose points keep their own heights."""
    heights = {(round(p[0], 3), round(p[1], 3)): p[2] for p in rim}
    height = lambda x, y: heights.get((round(float(x), 3), round(float(y), 3)), default(x, y))  # they come back as 32-bit numbers
    solid.flat([p[:2] for p in rim], height, material, loose=loose, up=up, shade=shade, uv=uv)


def build_body():
    solid = Bent("body")
    solid.bend = bend
    half = {-BLOCK_U, -11.0, -9.0, -6.8, -6.7, -5.0, -SLOT_HALF, *FACE_WINDOW[:2]}
    across = sorted({*half, *(-u for u in half if u not in FACE_WINDOW[:2]), *(u + d for u in SQUARES for d in (-SQUARE_HALF, SQUARE_HALF))})
    pane = 2 * WINDOW_HALF / 8
    upright = sorted({-BODY_V, BODY_V, -GABLE_LOUVRE[0], GABLE_LOUVRE[0], *(-WINDOW_HALF + pane * k for k in range(9))})
    path = [(u, -BODY_V) for u in across[:-1]] + [(BLOCK_U, v) for v in upright[:-1]]
    path += [(u, BODY_V) for u in across[:0:-1]] + [(-BLOCK_U, v) for v in upright[:0:-1]]

    def look(middle):
        out = wall_out(middle, BLOCK_U, BODY_V)
        z, along = middle[2], middle[0] if out[0] == 0 else middle[1]

        def wall(p, side):
            q = bend(p)
            return ((q[1] * out[0] - q[0] * out[1]) / BODY_TILE + 0.5, row("body", min(max((q[2] - BODY_FROM) / BODY_HIGH, 0), 1)))

        plain = lambda p: 1.0
        if out[0]:
            if abs(along) < GABLE_LOUVRE[0] and GABLE_LOUVRE[1] < z < GABLE_LOUVRE[2]:
                blades = louvre_uv(-GABLE_LOUVRE[0], 2 * GABLE_LOUVRE[0])
                return SHALLOW, "dark", lambda p, side: blades(p[1], p[2]), plain
            if abs(along) < WINDOW_HALF and GABLE_SILL < z < HEAD:
                k = int((along + WINDOW_HALF) // pane)
                name = "neutral" if k in GABLE_LIT else "unlit"

                def uv(p, side):
                    q = bend(p)
                    head = side_roof(GABLE_TOP_U, q[1]) - SIDE_ROOF_EDGE - GABLE_HEAD
                    return pane_uv(name, side, min((q[2] - GABLE_SILL) / (head - GABLE_SILL), 1))

                tone = 1 - 0.07 * (3 * k % 8) / 7
                return 0.0, "glass", uv, lambda p: tone
            return 0.0, "body", wall, plain
        if abs(along) < SLOT_HALF and z < SLOT_TOP:
            return SLOT_DEPTH, "body", wall, lambda p: 0.75
        for u in SQUARES:
            if abs(along - u) < SQUARE_HALF and SQUARE_Z[0] < z < SQUARE_Z[1]:
                if u == SQUARES[0] and out[1] > 0:  # lit in the photo of January 2011
                    return RECESS, "glass", lambda p, side: pane_uv("warm", side, (p[2] - SQUARE_Z[0]) / (SQUARE_Z[1] - SQUARE_Z[0])), plain
                return RECESS, "dark", lambda p, side: SPOTS["dark"][1], plain
        left, right, low, high = FACE_WINDOW
        if out[1] > 0 and left < along < right and low < z < high:
            return RECESS, "glass", lambda p, side: pane_uv("unlit", (right - p[0]) / (right - left), (p[2] - low) / (high - low)), plain
        return 0.0, "body", wall, plain

    low, high = relief(solid, path, BODY_LEVELS, look, {})
    low, high = [bend(p) for p in low], [bend(p) for p in high]
    solid.bend = None
    grid = [(u, v) for u in (-9.6, -8.2, -6.8, -5, -3.4, -1.7, 0, 1.7, 3.4, 5, 6.8, 8.2, 9.6) for v in (-4.8, -1.6, 1.6, 4.8)]
    planks = lambda p: (p[1] / BODY_TILE, row("body", (0.15 + 1.2 * (abs(p[0]) - 3) / 8) / BODY_HIGH if abs(p[0]) > 3 else 0.15 / BODY_HIGH))
    walls = len(solid.triangles)
    close_rim(solid, low, lambda x, y: soffit(x), "body", grid, False, lambda p: 0.85, planks)
    # The soffit is one curve, so it is lit as one.
    slope = lambda x: 2 * SOFFIT[1] * x + 4 * SOFFIT[2] * x**3
    smooth = lambda ids: [normalised(np.array([slope(solid.points[i][0]), 0, -1])) for i in ids]
    solid.triangles[walls:] = [(ids, material, uvs, smooth(ids), shades) for ids, material, uvs, _, shades in solid.triangles[walls:]]
    # The top sags inside the roofs, so that nothing of it can come out through them.
    close_rim(
        solid,
        high,
        lambda x, y: 72.0,
        "body",
        [(u, v) for u, v in grid if abs(v) < 6] + [(s * 11.8, v) for s in (-1, 1) for v in (-4.8, 0, 4.8)],
        True,
    )
    return solid


def build_crossing(side):
    """The east-west vault where it runs through the crossing, north or south of the cab: a low hood that stands above
    the other vault, up to 0.95 m at the middle of its edge. Lidar gives 76.8 m at u 0, v 6.4, and 76.0 m at u 6."""
    solid, dark, inner = Solid("crossing"), tint(SIDE_ROOF_COLOUR), 3.4  # it starts under the cab
    steps = np.linspace(-1, 1, 21)
    rows = [inner, 4.5, 5.6, SIDE_ROOF_V]
    # It stands 4 cm proud, so that where the two roofs run into each other the line is drawn by an edge, not by
    # which facet happens to be higher.
    high = lambda u, v: np.array([side * u, side * v, vault_top(u) + 0.04])
    low = lambda u, v: np.array([side * u, side * v, vault_top(v) - 0.3])
    up = lambda u: normalised(np.array([side * u, 0, math.sqrt(VAULT_RADIUS**2 - u * u)]))
    uv = lambda u, v: (v / (SEAM * SEAMS), row("seams", 0.5 + 0.05 * u))
    for a, b in pairwise(steps):
        for v0, v1 in pairwise(rows):
            spots = [(b * v0, v0), (a * v0, v0), (a * v1, v1), (b * v1, v1)]
            solid.face([high(*p) for p in spots], "seams", [uv(*p) for p in spots], [up(p[0]) for p in spots], [dark] * 4, (0, 0, 1))
            solid.face([low(*p) for p in spots], "trim", facing=(0, 0, -1))
        for v, way in ((rows[0], -1), (rows[-1], 1)):
            solid.face([low(a * v, v), low(b * v, v), high(b * v, v), high(a * v, v)], "body", facing=(0, way * side, 0))
    for v0, v1 in pairwise(rows):
        for way in (-1, 1):
            solid.face([low(way * v0, v0), low(way * v1, v1), high(way * v1, v1), high(way * v0, v0)], "trim", facing=(way * side, 0, 0))
    return solid


def build_vaults():
    pale, dark = np.ones(3), tint(SIDE_ROOF_COLOUR)
    made = [
        barrel(
            "north-south vault",
            (-VAULT_U, VAULT_U),
            (LIP_BULGE - VAULT_V, VAULT_V - LIP_BULGE),
            VAULT_TOP,
            VAULT_RADIUS,
            VAULT_THICK,
            30,
            pale,
            (6.72, 74.3),
            LIP,
        )
    ]
    made += [build_crossing(side) for side in (-1, 1)]
    us = [VAULT_U - 0.2, 8.3, 9.6, SKYLIGHT_U, 11.4, 12.1, SIDE_ROOF_U]
    pane = 2 * WINDOW_HALF / 8
    vs = [-SIDE_ROOF_V, -5.8, *(-WINDOW_HALF + pane * k for k in range(9)), 5.8, SIDE_ROOF_V]
    uv = lambda u, v: (v / (SEAM * SEAMS), row("seams", 0.1 + 0.8 * (abs(u) - 6) / 7))
    roof = slab("east-west vault", us, vs, side_roof, SIDE_ROOF_EDGE, "seams", "body", "trim", uv, dark)
    # The skylight uses the roof's own grid, so it stays the same height above it.
    light = Solid("skylight")
    us, vs = [u for u in us if u > SKYLIGHT_U - 0.01][:-1] + [SIDE_ROOF_U - 0.03], vs[2:-2]
    high, low = lambda u, v: np.array([u, v, side_roof(u, v) + SKYLIGHT_PROUD]), lambda u, v: np.array([u, v, side_roof(u, v) - 0.08])
    part = lambda u: (us[-1] - u) / (us[-1] - us[0])
    for i, (u0, u1) in enumerate(pairwise(us)):
        for k, (v0, v1) in enumerate(pairwise(vs)):
            spots = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            tone = 1 - 0.07 * (5 * k % 8) / 7
            light.face([high(*p) for p in spots], "glass", [pane_uv("unlit", a, part(p[0])) for a, p in zip((0, 0, 1, 1), spots)], None, tone)
            light.face([low(*p) for p in spots][::-1], "dark")
            if i == 0:
                light.face([low(u0, v0), low(u0, v1), high(u0, v1), high(u0, v0)], "dark", facing=(-1, 0, 0))
            if i == len(us) - 2:
                light.face([low(u1, v0), low(u1, v1), high(u1, v1), high(u1, v0)], "dark", facing=(1, 0, 0))
        for v, way in ((vs[0], -1), (vs[-1], 1)):
            light.face([low(u0, v), low(u1, v), high(u1, v), high(u0, v)], "dark", facing=(0, way, 0))
    return [*made, *both([roof, light])]


def build_walkway():
    """The pipe round the body, reaching out to the A-frames, on brackets."""
    corner, half, out = WALKWAY_CORNER, WALKWAY_THICK / 2, WALKWAY_OUT
    # A quarter of the way round: from the middle of the north face to the middle of the east gable.
    bump = [(WALKWAY_U + (out - WALKWAY_U) * (0.5 + 0.5 * math.cos(math.pi * t)), 0.45 + 1.15 * t) for t in np.linspace(1, 0, 7)]
    arc = [(WALKWAY_U - corner + corner * math.sin(a), WALKWAY_V - corner + corner * math.cos(a)) for a in np.linspace(0, math.pi / 2, 6)]
    quarter = [*arc, *bump]
    east = quarter + [(u, -v) for u, v in quarter[::-1]]
    path = [(*p, WALKWAY_Z) for p in east + [(-u, -v) for u, v in east]]
    made = [loop_tube("walkway", path[::-1], half, "grey")]
    thick, low, high = BRACKET_THICK / 2, WALKWAY_Z - 0.05, WALKWAY_Z + 0.03
    places = np.arange(-3, 4) * WALKWAY_BRACKETS
    for side in (-1, 1):
        for u in places:
            v = sorted((side * (BODY_V - 0.05), side * WALKWAY_V))
            made.append(box("walkway bracket", (u + 0.75 - thick, u + 0.75 + thick), v, low, high, "grey"))
        for v in (-5.6, -2.6, 2.6, 5.6):
            u = sorted((side * (gable_u(WALKWAY_Z) - 0.05), side * WALKWAY_U))
            made.append(box("walkway bracket", u, (v - thick, v + thick), low, high, "grey"))
        for v in (-0.42, 0.42):
            u = sorted((side * (gable_u(WALKWAY_Z) - 0.05), side * (WALKWAY_OUT - 0.02)))
            made.append(box("walkway bracket", u, (v - thick, v + thick), low, high, "grey"))
    return made


# ================================================================ cab
def octagon(main, corner, z):
    """Eight points, anticlockwise from above. Side 0 faces +X; even sides are main sides."""
    y = corner * math.sqrt(2) - main
    ring = [(main, -y), (main, y), (y, main), (-y, main), (-main, y), (-main, -y), (-y, -main), (y, -main)]
    return [np.array([*p, z]) for p in ring]


def between(low, high, z):
    """The octagon's two distances at a height between two rows given as (height, main, corner)."""
    part = (z - low[0]) / (high[0] - low[0])
    return low[1] + part * (high[1] - low[1]), low[2] + part * (high[2] - low[2])


def cab_ring(z):
    """The cab's outside at a height: glass, then fascia."""
    low, high = (GLASS_SILL, GLASS_HEAD) if z <= GLASS_HEAD[0] else (GLASS_HEAD, PARAPET)
    return octagon(*between(low, high, z), z)


def build_cab():
    """Band, glass, fascia, parapet and deck as one closed shape. Nothing in it faces the controller."""
    solid = Solid("cab shell")
    sill, head, rim = (octagon(m, c, z) for z, m, c in (GLASS_SILL, GLASS_HEAD, PARAPET))
    foot = [np.array([p[0], p[1], BAND_FOOT[int(abs(p[1]) > abs(p[0]))]]) for p in sill]
    lip = [np.array([*p, PARAPET[0]]) for p in inset([p[:2] for p in rim], PARAPET_THICK)]
    deck = [np.array([p[0], p[1], ROOF_DECK]) for p in lip]
    for i in range(8):
        j = (i + 1) % 8

        def fascia(p, part, i=i, j=j):
            """Joints every metre, counted from half a panel beside the side's middle."""
            along = normalised(rim[j] - rim[i])
            return (((p - (rim[i] + rim[j]) / 2) @ along + FASCIA_JOINT / 2) / FASCIA_TILE, row("fascia", part))

        def quad(low, high, i=i, j=j):
            return [low[i], low[j], high[j], high[i]]

        solid.face(quad(foot, sill), "white", [fascia(p, part) for p, part in zip(quad(foot, sill), (0.1, 0.1, 0.7, 0.7))])
        solid.face(quad(sill, head), "cab", [pane_uv("cab", a, b) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))])
        solid.face(quad(head, rim), "white", [fascia(p, part) for p, part in zip(quad(head, rim), (0.02, 0.02, 1, 1))])
        solid.face(quad(rim, lip), "matt")
        solid.face([lip[i], lip[j], deck[j], deck[i]], "white", None, None, [1, 1, 0.8, 0.8])
    solid.face(deck, "matt", None, None, 0.92)
    solid.face(foot[::-1], "dark")
    return solid


def build_mullions():
    """Closed bars on the glass: one at each corner, two on each main side. Over the glass each leans in to the ceiling."""
    sill, head = (octagon(m, c, z) for z, m, c in (GLASS_SILL, GLASS_HEAD))
    behind = [[np.array([*p, z]) for p in inset([q[:2] for q in cab_ring(z)], back)] for z, back in (BAR_HEAD_FROM, BAR_HEAD_TO)]
    made = []

    def bar(low, high, along, section=MULLION):
        wide, deep = section
        out = np.array([along[1], -along[0], 0])
        spread = [(-wide / 2, deep / 2), (wide / 2, deep / 2), (wide / 2, -deep / 2), (-wide / 2, -deep / 2)]
        rings = [[p + a * along + b * out for a, b in spread] for p in (low, high)]
        made.append(prism("mullion", *rings, "dark"))

    for i in range(8):
        j, before = (i + 1) % 8, (i - 1) % 8
        along = normalised(sill[j] - sill[i])
        across = normalised(along + normalised(sill[i] - sill[before]))
        bar(sill[i], head[i], across)
        bar(behind[0][i], behind[1][i], across, BAR_HEAD)
        if i % 2 == 0:
            for part in (1 / 3, 2 / 3):
                bar(sill[i] + part * (sill[j] - sill[i]), head[i] + part * (head[j] - head[i]), along)
                bar(*(ring[i] + part * (ring[j] - ring[i]) for ring in behind), along, BAR_HEAD)
    return made


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the fascia all round."""
    solid = Solid("ceiling")
    edge = inset([p[:2] for p in cab_ring(CEILING)], CEILING_GAP)
    ring = lambda back, z: [np.array([*p, z]) for p in (inset(edge, back) if back else edge)]
    under, over = CEILING_SLOPES
    low, lip = ring(0, CEILING), ring(0, CEILING + CEILING_THICK)
    inside, top = ring(under, CEILING + CEILING_RISE), ring(over, CEILING + CEILING_RISE + CEILING_THICK)
    for i in range(8):
        j = (i + 1) % 8
        for a, b, facing in ((low, inside, (0, 0, -1)), (lip, top, (0, 0, 1)), (low, lip, None)):
            solid.face([a[i], a[j], b[j], b[i]], "dark", facing=facing)
    solid.face(inside[::-1], "dark")
    solid.face(top, "dark")
    return solid


def level_tops(solid, material="matt", shade=1.0):
    """Gives every face that looks at the sky another material (look guide: level surfaces are matt)."""
    kept = []
    for ids, own, uvs, normals, shades in solid.triangles:
        a, b, c = (solid.points[i] for i in ids)
        up = normalised(np.cross(b - a, c - a))[2]
        kept.append((ids, material, [(0.5, 0.5)] * 3, normals, [shade] * 3) if up > 0.9 else (ids, own, uvs, normals, shades))
    solid.triangles = kept
    return solid


def build_rooftop():
    """The penthouse with its railing and lamps, the four arms, the mast and the whips."""
    made, floor = [], ROOF_DECK - 0.1
    ring = lambda out, z: octagon(out, out, z)
    made.append(prism("penthouse", ring(PENTHOUSE - 0.04, floor), ring(PENTHOUSE - 0.04, PENTHOUSE_TOP - 0.1), "body"))
    rim = Solid("penthouse rim")
    low, high, inner = ring(PENTHOUSE, PENTHOUSE_TOP - 0.2), ring(PENTHOUSE, PENTHOUSE_TOP), ring(PENTHOUSE - PENTHOUSE_RIM, PENTHOUSE_TOP)
    for i in range(8):
        j = (i + 1) % 8
        rim.face([low[i], low[j], high[j], high[i]], "white")
        rim.face([high[i], high[j], inner[j], inner[i]], "matt")
    rim.face(inner, "matt", None, None, 0.8)
    rim.face(low[::-1], "white")
    made.append(rim)
    made.append(level_tops(pillar("cap", 0, 0, CAP_RADIUS, PENTHOUSE_TOP - 0.1, CAP_TOP, "body", 32)))

    posts = ring(PENTHOUSE - PENTHOUSE_RIM / 2, 0)
    half = RAIL_THICK / 2
    for height in (RAIL_TOP - half, 84.69):
        path = [np.array([p[0], p[1], height]) for p in posts]
        made.append(loop_tube("penthouse rail", path, half, "steel", 8))
    for x, y, _ in posts:
        made.append(box("penthouse post", (x - 0.027, x + 0.027), (y - 0.027, y + 0.027), PENTHOUSE_TOP - 0.05, RAIL_TOP - half, "steel"))

    (out0, z0), (out1, z1) = ARM
    line_up = [(out0 - 0.2, z0)] + [(out0 + (out1 - out0) * t, z0 - (z0 - z1) * t**1.7) for t in np.linspace(0, 1, 8)]
    for a in range(4):
        way = np.array([[1, 0], [0, 1], [-1, 0], [0, -1]][a], float)
        made.append(beam("arm", [(*(way * out), z) for out, z in line_up], ARM_WIDE, ARM_DEEP, "white", "matt"))

    u, v, top, thick, drum, drum_high = MAST
    made.append(box("mast", (u - thick / 2, u + thick / 2), (v - thick / 2, v + thick / 2), floor, top - 0.05, "grey"))
    made.append(pillar("mast drum", u, v, drum / 2, top - drum_high, top, "steel", 14))
    for k, turn in enumerate(WHIPS):
        x, y, half = WHIP_OUT * math.cos(math.radians(turn)), WHIP_OUT * math.sin(math.radians(turn)), WHIP_THICK / 2
        made.append(box("whip", (x - half, x + half), (y - half, y + half), floor, WHIP_TOPS[k % 2], "grey"))
    half = LAMP_POST / 2
    for x in (-LAMP_AT, LAMP_AT):
        for y in (-LAMP_AT, LAMP_AT):
            # The place lies 0.24 m outside the penthouse's corner sides, so the post stands on the cab's deck.
            made.append(box("lamp post", (x - half, x + half), (y - half, y + half), floor, LAMP_Z - half - 0.005, "steel"))
            made.append(
                box("lamp arm", (x - half - 0.02, x + half + 0.02), (y - LAMP_APART / 2, y + LAMP_APART / 2), LAMP_Z - half, LAMP_Z + half, "steel")
            )
            made += [ball("lamp", (x, y + d * LAMP_APART / 2, LAMP_Z), LAMP_SIZE / 2, "lamp") for d in (-1, 1)]
    return made


# ================================================================ struts, frames and balconies
def vault_under(v):
    """The underside of the north-south vault."""
    r = VAULT_RADIUS - VAULT_THICK
    return VAULT_TOP - VAULT_RADIUS + math.sqrt(r * r - v * v)


def strut_v(z):
    (v0, z0), (v1, z1) = STRUT_LOW, STRUT_HIGH
    return v0 + (v1 - v0) * (z - z0) / (z1 - z0)


def build_struts():
    """The four white struts with their branches, cross tubes and fins."""
    made, across = [], (1, 0, 0)
    for side in (-1, 1):
        for way in (-1, 1):
            u = side * STRUT_U
            tip = CROSS_TUBE[3] - CROSS_TUBE[4] / 2 - STRUT_RUNS_ON
            low, high = np.array([u, way * strut_v(tip), tip]), np.array([u, way * STRUT_HIGH[0], vault_under(STRUT_HIGH[0])])
            along = normalised(high - low)
            path = [low, low + 0.12 * along, low + 0.38 * along, high + STRUT_BURIED * along]
            r = STRUT_THICK / 2
            made.append(tube("strut", path, [0.10, 0.6 * r, r, r], "steel", 16, across))
            for leaves, u1, v1, thick in (OUTER_BRANCH, INNER_BRANCH):
                start = np.array([u, way * strut_v(leaves), leaves])
                end = np.array([side * u1, way * v1, vault_under(v1)])
                made.append(tube("branch", [start, end + STRUT_BURIED * normalised(end - start)], thick / 2, "steel", 12, across))
            a, b, v, z, thick = CROSS_TUBE
            made.append(tube("cross tube", [(side * a, way * v, z), (side * b, way * v, z)], thick / 2, "steel", 18, (0, 0, 1)))
            u, thick, (v1, z1), (v0, z0), foot = FIN
            rings = []
            for z in (foot, z1):
                edge = v0 + (v1 - v0) * (z - z0) / (z1 - z0)
                x, y = sorted((side * (u - thick / 2), side * (u + thick / 2))), sorted((way * (SHAFT - 0.05), way * edge))
                rings.append([(x[0], y[0], z), (x[1], y[0], z), (x[1], y[1], z), (x[0], y[1], z)])
            made.append(prism("fin", *rings, "matt", 0.88))  # nearly as pale as the shaft (photos of 2008 and 2011)
    return made


def frame_at(z, side):
    """A leg of the east A-frame at a height."""
    apex, foot = np.array(APEX), np.array([FRAME_FOOT[0], side * FRAME_FOOT[1], FRAME_FOOT[2]])
    return foot + (apex - foot) * (z - foot[2]) / (apex[2] - foot[2])


def build_frame():
    """The east A-frame."""
    made, r = [], FRAME_THICK / 2
    for side in (-1, 1):
        made.append(tube("frame leg", [frame_at(FRAME_FOOT[2], side), np.array(APEX)], r, "steel", 12, (0, 1, 0)))
        made.append(
            tube(
                "frame foot",
                [
                    (lower_front(FRAME_FOOT[1]) - 0.1, side * FRAME_FOOT[1], FRAME_FOOT[2]),
                    (FRAME_FOOT[0] + 0.22, side * FRAME_FOOT[1], FRAME_FOOT[2]),
                ],
                0.30,
                "steel",
                14,
            )
        )
        z, wide, thick = FRAME_PLATE
        u, v, _ = frame_at(z, side)
        made.append(box("frame plate", (gable_u(z) - 0.1, u + 0.05), (v - wide / 2, v + wide / 2), z - thick / 2, z + thick / 2, "steel"))
    made.append(tube("crossbar", [frame_at(CROSSBAR, -1), frame_at(CROSSBAR, 1)], 0.12, "steel", 10, (0, 0, 1)))
    u, _, z = APEX
    made.append(box("frame head", (u - 0.24, u + 0.24), (-0.2, 0.2), z - 0.25, z + 0.45, "steel"))
    return made


def build_upper_balcony():
    """The east balcony in front of the bay: a tapered box with a railing on three sides."""
    root, (low, high), (deep, shallow) = bay_out(UPPER_FLOOR) - 0.3, UPPER_V, UPPER_DEEP
    ring = [(root, low, deep), (UPPER_OUT, low, shallow), (UPPER_OUT, high, shallow), (root, high, deep)]
    made = [level_tops(prism("upper balcony", [(u, v, UPPER_FLOOR - d) for u, v, d in ring], [(u, v, UPPER_FLOOR) for u, v, _ in ring], "white"))]
    edge = 0.08
    made += railing(
        "upper railing", [(root, low + edge), (UPPER_OUT - edge, low + edge), (UPPER_OUT - edge, high - edge), (root, high - edge)], UPPER_FLOOR
    )
    return made


def build_dish(east):
    """A drum on a post, at the outer north corner of an upper balcony."""
    way = 1 if east else -1
    u, v = way * (UPPER_OUT - 0.25), (UPPER_V[1] if east else -UPPER_V[0]) - 0.25
    z = UPPER_FLOOR + RAILING + 0.75
    return [
        box("dish post", (u - 0.05, u + 0.05), (v - 0.05, v + 0.05), UPPER_FLOOR - 0.05, z, "grey"),
        tube("dish", [(u + way * 0.03, v, z), (u + way * (0.03 + DISH_DEEP), v, z)], DISH_RADIUS, "steel", 20, (0, 0, 1)),
    ]


def lower_front(v):
    """The lower balcony's front, bowed out in the middle."""
    return LOWER_OUT[0] + (LOWER_OUT[1] - LOWER_OUT[0]) * (v / LOWER_V) ** 2


def build_lower_balcony():
    """The east lower balcony: a floor that wraps both corners, and the bowed fascia in front of it."""
    places = np.linspace(-LOWER_V, LOWER_V, 13)
    end, inner = LOWER_V - 0.12, SHAFT - 0.1
    arc = [(lower_front(v) - 0.45, v) for v in np.linspace(-end, end, 13)]
    outline = [(LOWER_RETURN, -inner), (LOWER_RETURN, -end), *arc, (LOWER_RETURN, end), (LOWER_RETURN, inner), (inner, inner), (inner, -inner)]
    floor = extrude("lower balcony", outline, LOWER_FLOOR - 0.45, LOWER_FLOOR, "trim", "matt", "trim")
    fascia, thick = Solid("bowed fascia"), 0.50  # the floor ends well behind its front, or the floor's edge shows through it as dashes
    low = lambda v: LOWER_FASCIA[0] + (LOWER_TIP - LOWER_FASCIA[0]) * (v / LOWER_V) ** 2
    ring = lambda v: [np.array([lower_front(v) - d, v, z]) for d, z in ((0, low(v)), (0, LOWER_FASCIA[1]), (thick, LOWER_FASCIA[1]), (thick, low(v)))]
    out = lambda v: normalised(np.array([1.0, -2 * (LOWER_OUT[1] - LOWER_OUT[0]) * v / LOWER_V**2, 0]))
    for a, b in pairwise(places):
        p, q = ring(a), ring(b)
        for i, facing in enumerate(((1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1))):
            j = (i + 1) % 4
            sign = {0: 1, 2: -1}.get(i)
            normals = [sign * out(a), sign * out(b), sign * out(b), sign * out(a)] if sign else None
            fascia.face([p[i], q[i], q[j], p[j]], "trim", None, normals, 1.0, facing)
    fascia.face(ring(places[0]), "trim", facing=(0, -1, 0))
    fascia.face(ring(places[-1]), "trim", facing=(0, 1, 0))
    edge = end - 0.06
    path = [(LOWER_RETURN + 0.06, -SHAFT), (LOWER_RETURN + 0.06, -edge)]
    path += [(lower_front(v) - 0.32, v) for v in np.linspace(-edge, edge, 5)] + [(LOWER_RETURN + 0.06, edge), (LOWER_RETURN + 0.06, SHAFT)]
    return [floor, fascia, *railing("lower railing", path, LOWER_FLOOR)]


# ================================================================ base building
def hall_top(v):
    return HALL_TOP - HALL_RADIUS + math.sqrt(HALL_RADIUS**2 - v * v)


saddle_middle = None


def saddle(u, v):
    """The saddle roof's top."""
    return saddle_middle(u) - SADDLE_ARCH * (v / SADDLE_V) ** 2


class Smooth:
    """A curve through points that never overshoots them (Fritsch and Carlson's slopes)."""

    def __init__(self, points):
        self.x, self.y = (np.array(c, float) for c in zip(*points))
        rise = np.diff(self.y) / np.diff(self.x)
        self.slope = np.concatenate([[rise[0]], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in pairwise(rise)], [rise[-1]]])

    def __call__(self, x):
        i = min(max(int(np.searchsorted(self.x, x, "right")) - 1, 0), len(self.x) - 2)
        gap = self.x[i + 1] - self.x[i]
        t = (min(max(x, self.x[0]), self.x[-1]) - self.x[i]) / gap
        a, b, c, d = 2 * t**3 - 3 * t**2 + 1, t**3 - 2 * t**2 + t, 3 * t**2 - 2 * t**3, t**3 - t**2
        return a * self.y[i] + b * gap * self.slope[i] + c * self.y[i + 1] + d * gap * self.slope[i + 1]


saddle_middle = Smooth(SADDLE)
BLOCK_HEAD = 100.0  # the row of a base block that is bent up to its roof


def under_roof(roof):
    return lambda p: np.array([p[0], p[1], roof(p[0], p[1])]) if p[2] == BLOCK_HEAD else np.asarray(p, float)


def build_hall():
    """The east block: ribbed walls, the open ground storey, the glass end panels and the vault over them."""
    solid, (west, east), half = Bent("hall"), HALL_WALL_U, HALL_WALL_V
    middle_u, foot = (west + east) / 2, SKIRT - 0.03
    solid.bend = under_roof(lambda x, y: hall_top(y) - HALL_THICK / 2)
    deep, floor, head, open_half = STOREY
    columns = np.linspace(*END_PANEL_U, 5)
    rows = np.linspace(*END_PANEL_Z, END_PANEL_ROWS + 1)
    levels = sorted({foot, *GROUND_ROWS, head, *rows, *HALL_WINDOW_Z, BLOCK_HEAD})
    upright = sorted({-half, half, -open_half, open_half, *(v + d for v in HALL_WINDOWS for d in (-HALL_WINDOW_HALF, HALL_WINDOW_HALF))})
    path = [(west, -half), *((u, -half) for u in columns), *((east, v) for v in upright), *((u, half) for u in columns[::-1]), (west, half)]
    lit = {side: dark_panes(4 * END_PANEL_ROWS, round(4 * END_PANEL_ROWS * (1 - END_LIT)), 3) for side in (-1, 1)}

    def look(middle):
        out = wall_out(middle, east - middle_u, half, (middle_u, 0))
        x, y, z = middle
        plain = lambda p: ground_shade(p[2])
        if out[0] > 0 and abs(y) < open_half and z < head:
            if z > floor:
                return deep, "dark", lambda p, side: SPOTS["dark"][1], lambda p: 0.75
            return 0.0, "dark", lambda p, side: SPOTS["dark"][1], plain  # the floor's edge, down to the skirt
        if out[0] > 0 and HALL_WINDOW_Z[0] < z < HALL_WINDOW_Z[1] and any(abs(y - v) < HALL_WINDOW_HALF for v in HALL_WINDOWS):
            left = min(HALL_WINDOWS, key=lambda v: abs(y - v)) - HALL_WINDOW_HALF
            return (
                SHALLOW,
                "glass",
                lambda p, side: pane_uv(
                    "unlit", (p[1] - left) / 2 / HALL_WINDOW_HALF, (p[2] - HALL_WINDOW_Z[0]) / (HALL_WINDOW_Z[1] - HALL_WINDOW_Z[0])
                ),
                lambda p: 1.0,
            )
        if out[1] and END_PANEL_U[0] < x < END_PANEL_U[1] and END_PANEL_Z[0] < z < END_PANEL_Z[1]:
            i, j = int(np.searchsorted(columns, x)) - 1, int(np.searchsorted(rows, z)) - 1
            name = "unlit" if lit[int(out[1])][i * END_PANEL_ROWS + j] else "cool"
            tone = 1 - 0.07 * ((3 * i + 5 * j) % 7) / 6
            return SHALLOW, "glass", lambda p, side: pane_uv(name, side, (p[2] - rows[j]) / (rows[j + 1] - rows[j])), lambda p: tone
        return 0.0, "shaft", lambda p, side: shaft_uv(solid.bend(p), out), plain

    low, high = relief(solid, path, levels, look, {})
    low, high = [solid.bend(p) for p in low], [solid.bend(p) for p in high]
    solid.bend = None
    solid.flat(low, lambda x, y: foot, "shaft", up=False)
    close_rim(solid, high, lambda x, y: hall_top(y) - HALL_THICK / 2, "shaft", (), True)
    made = [solid, barrel("hall vault", HALL_U, HALL_V, HALL_TOP, HALL_RADIUS, HALL_THICK, 18, tint(HALL_ROOF_COLOUR))]
    made += [pillar("column", east - COLUMN_IN, v, COLUMN_RADIUS, floor - 0.05, head + 0.05, "shaft", 16) for v in COLUMNS]
    foot_v, foot_z = EAVES_FOOT
    for way in (-1, 1):
        for u in EAVES_FEET_U:
            for side in (-1, 1):
                head_z = HALL_TOP - HALL_RADIUS + math.sqrt((HALL_RADIUS - HALL_THICK) ** 2 - EAVES_HEAD**2)
                a, b = np.array([u, way * foot_v, foot_z]), np.array([u + side * EAVES_SPREAD, way * EAVES_HEAD, head_z])
                made.append(tube("eaves tube", [a, b + 0.3 * normalised(b - a)], EAVES_TUBE / 2, "steel", 12, (1, 0, 0)))
            v = sorted((way * (half - 0.05), way * (foot_v + 0.24)))
            made.append(box("eaves shoe", (u - 0.3, u + 0.3), v, foot_z - 0.32, foot_z + 0.1, "steel"))
    return made


def build_saddle():
    """The saddle roof with its sunken deck, and the plain block under it."""
    us = [SADDLE[0][0], -8.6, -7.2, -6, -4, -2, 0, 2.5, SUNKEN[0], 7.0, 10, 12.4, SUNKEN[3], SADDLE[-1][0]]
    vs = [-SADDLE_V, -6.8, -5.2, -3.9, -SUNKEN[1], -0.9, 0.9, SUNKEN[1], 3.9, 5.2, 6.8, SADDLE_V]
    sunk = lambda u, v: SUNKEN[2] if SUNKEN[0] < u < SUNKEN[3] and abs(v) < SUNKEN[1] else None
    under = lambda u, v: min(saddle(u, v) - SADDLE_THICK, SUNKEN[2] - 0.6)  # deep enough to hold the sunken deck
    uv = lambda u, v: (v / (SEAM * SEAMS), row("seams", 0.1 + 0.8 * (u - us[0]) / (us[-1] - us[0])))
    made = [slab("saddle roof", us, vs, saddle, SADDLE_THICK, "seams", "seams", "trim", uv, sunk=sunk, foot=under)]

    solid, foot = Bent("saddle block"), SKIRT - 0.06
    west, east, half = SADDLE_WALL_U, HALL_WALL_U[0] + 0.3, SADDLE_WALL_V
    solid.bend = under_roof(lambda x, y: saddle(x, y) - SADDLE_THICK / 2)
    deep, floor, head, open_half = WEST_OPENING
    line_up = [-6.0, -3.0, 0.0, 3.0, 6.0, 10.0]
    path = [(west, -half), *((u, -half) for u in line_up), (east, -half), (east, half), *((u, half) for u in line_up[::-1])]
    path += [(west, v) for v in (half, open_half, 3.3, 0.0, -3.3, -open_half)]
    middle_u = (west + east) / 2

    def look(middle):
        out = wall_out(middle, east - middle_u, half, (middle_u, 0))
        if out[0] < 0 and abs(middle[1]) < open_half and middle[2] < head:
            if middle[2] > floor:
                return deep, "dark", lambda p, side: SPOTS["dark"][1], lambda p: 0.75
            return 0.0, "dark", lambda p, side: SPOTS["dark"][1], lambda p: ground_shade(p[2])
        return 0.0, "shaft", lambda p, side: shaft_uv(solid.bend(p), out), lambda p: ground_shade(p[2])

    low, high = relief(solid, path, sorted({foot, *GROUND_ROWS, head, BLOCK_HEAD}), look, {})
    low, high = [solid.bend(p) for p in low], [solid.bend(p) for p in high]
    solid.bend = None
    solid.flat(low, lambda x, y: foot, "shaft", up=False)
    close_rim(solid, high, lambda x, y: 12.0, "shaft", [(u, v) for u in (-7, -2, 3, 8, 13) for v in (-5, 0, 5)], True)
    return [*made, solid]


def canopy_top(u, v):
    part = min(max((u - CANOPY_U[0]) / (CANOPY_U[1] - CANOPY_U[0]), 0), 1)
    return CANOPY_Z[0] - (CANOPY_Z[0] - CANOPY_Z[1]) * part**1.25 - CANOPY_ARCH * (v / CANOPY_V) ** 2


def build_canopy():
    us, vs = [CANOPY_U[0] - 0.2, 30.4, 31.6, 32.8, 34.0, CANOPY_U[1]], np.linspace(-CANOPY_V, CANOPY_V, 11)
    uv = lambda u, v: (v / (SEAM * SEAMS), row("seams", 0.1 + 0.8 * (u - us[0]) / (us[-1] - us[0])))
    return slab("canopy", us, vs, canopy_top, CANOPY_THICK, "seams", "seams", "trim", uv)


# ================================================================ textures and materials
def draw_ribs():
    """One tile of the shaft: 16 ribs and one level joint. It wraps both ways."""
    size = 512
    groove = np.max([line(size, size * k / 16, 2.5, 2.5) for k in range(16)], axis=0)[None, :]
    joint = line(size, 0, 1.6, 1.5)[:, None]
    face = rgb(SHAFT_COLOUR)
    colour = blend(blank(size, size, face), face * 0.86, groove * np.ones((size, 1)))
    colour = blend(colour, face * 0.80, joint * np.ones((1, size)))
    relief_map = -np.maximum(0.018 * groove, 0.012 * joint)
    return colour, textures.normal_map(relief_map, TILE_WIDE, JOINT_EVERY)


def draw_sheet():
    """The sheet of strips, as colour, relief and night glow."""
    colour, glow = blank(SHEET_WIDTH, SHEET_HEIGHT, rgb(DARK)), np.zeros((SHEET_HEIGHT, SHEET_WIDTH, 3))
    bump = blank(SHEET_WIDTH, SHEET_HEIGHT, (0.5, 0.5, 1.0))
    part = {name: slice(*rows) for name, rows in STRIPS.items()}
    size = {name: high - low for name, (low, high) in STRIPS.items()}

    # Body: panels 3.0 by 1.5 m with a thin dark joint.
    along = np.max([line(SHEET_WIDTH, SHEET_WIDTH * k / 4, 0.9, 1.0) for k in range(4)], axis=0)[None, :]
    metre = size["body"] / BODY_HIGH
    rows = np.arange(size["body"]) + 0.5
    level = np.max([np.clip((1.9 - np.abs(rows - 1.5 * k * metre)) / 1.0, 0, 1) for k in range(1, 8)], axis=0)[:, None]
    joints = np.maximum(along, level)
    colour[part["body"]] = blend(blank(SHEET_WIDTH, size["body"], rgb(BODY_COLOUR)), rgb(BODY_COLOUR) * 0.72, joints)
    bump[part["body"]] = textures.normal_map(-0.006 * joints, BODY_TILE, BODY_HIGH)

    # Louvres: each blade leans out towards its foot.
    phase = (np.arange(SHEET_WIDTH) + 0.5) * BLADES / SHEET_WIDTH % 1
    blades = (phase < 0.6).astype(float)[None, :] * np.ones((size["louvre"], 1))
    colour[part["louvre"]] = blend(blank(SHEET_WIDTH, size["louvre"], rgb(DARK)), rgb("#4E5154"), blades)
    lean = 0.02 * np.where(phase < 0.6, 1 - phase / 0.6, 0)[None, :] * np.ones((size["louvre"], 1))
    bump[part["louvre"]] = textures.normal_map(lean, BLADE * BLADES, BLADE * BLADES * size["louvre"] / SHEET_WIDTH)
    colour[part["grey"]] = rgb(GREY)

    # Roofs: a standing seam every 0.45 m.
    seams = np.max([line(SHEET_WIDTH, SHEET_WIDTH * k / SEAMS, 1.8, 2.0) for k in range(SEAMS)], axis=0)[None, :] * np.ones((size["seams"], 1))
    colour[part["seams"]] = blend(blank(SHEET_WIDTH, size["seams"], rgb(ROOF_COLOUR)), rgb(ROOF_COLOUR) * 0.84, seams)
    bump[part["seams"]] = textures.normal_map(0.02 * seams, SEAM * SEAMS, SEAM * SEAMS * size["seams"] / SHEET_WIDTH)

    # Cab fascia: a joint every metre.
    panels = round(FASCIA_TILE / FASCIA_JOINT)
    along = np.max([line(SHEET_WIDTH, SHEET_WIDTH * k / panels, 1.6, 1.4) for k in range(panels)], axis=0)[None, :]
    joints = along * np.ones((size["fascia"], 1))  # no level line under the coping: in the app it broke up into dashes
    colour[part["fascia"]] = blend(blank(SHEET_WIDTH, size["fascia"], rgb(WHITE_PANEL)), rgb(WHITE_PANEL) * 0.86, joints)
    colour[part["white"]] = rgb(WHITE_PANEL)
    colour[STRIPS["white"][1] :] = rgb(WHITE_PANEL)

    # Gutters take the colour of the strips beside them, half to each.
    order = sorted(STRIPS.values())
    colour[: order[0][0]] = colour[order[0][0]]
    for (_, below), (above, _) in pairwise(order):
        middle = (below + above) // 2
        colour[below:middle], colour[middle:above] = colour[below - 1], colour[above]
        bump[below:middle], bump[middle:above] = bump[below - 1], bump[above]
    draw_oval(colour)
    draw_panes(colour, glow)
    return colour, bump, to_srgb(glow)


def smooth_path(points, steps=8):
    """A smooth line through points (Catmull and Rom's curve)."""
    p = [np.asarray(q, float) for q in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    path = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for t in np.arange(steps) / steps:
            path.append(b + t / 2 * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - a - 3 * c + d))))
    return [*path, p[-2]]


def draw_oval(colour):
    """The oval's face: short slanting rows of dark dots on a pale ground, under a mesh of wires, in no colour (brief)."""
    low, high = STRIPS["drawing"]
    colour[low:high, :716] = rgb("#BEBBB4")
    wide, tall = (round(s * OVAL_PIXELS) for s in OVAL_SIZE)
    y, x = np.mgrid[0:tall, 0:wide] + 0.5
    x, y = x / OVAL_PIXELS - OVAL_SIZE[0] / 2, y / OVAL_PIXELS - OVAL_SIZE[1] / 2
    ink, dots, turn = np.zeros((tall, wide)), [], math.radians(OVAL_TURN)
    while len(dots) < 150:
        a, r = rng.uniform(0, 2 * math.pi), math.sqrt(rng.uniform(0, 1)) * 0.90
        spot = np.array([3.45 * r * math.cos(a), 2.05 * r * math.sin(a)])
        start = np.array([spot[0] * math.cos(turn) - spot[1] * math.sin(turn), spot[0] * math.sin(turn) + spot[1] * math.cos(turn)])
        way = math.radians(rng.choice([-50, -35, 40]) + rng.uniform(-6, 6))
        line_up = [start + 0.24 * k * np.array([math.cos(way), math.sin(way)]) for k in range(rng.integers(2, 6))]
        within = lambda p: (
            ((p[0] * math.cos(turn) + p[1] * math.sin(turn)) / 3.2) ** 2 + ((p[1] * math.cos(turn) - p[0] * math.sin(turn)) / 1.8) ** 2 < 1
        )
        if all(within(p) and all(np.linalg.norm(p - q) > 0.22 for q in dots) for p in line_up):
            dots += line_up
    for p in dots:
        ink = np.maximum(ink, np.clip((OVAL_DOT / 2 - np.hypot(x - p[0], y - p[1])) * OVAL_PIXELS + 0.5, 0, 1))
    area = (slice(low + GUTTER, low + GUTTER + tall), slice(OVAL_LEFT, OVAL_LEFT + wide))
    colour[area] = blend(colour[area], rgb("#33353A"), ink)
    mesh = np.zeros((tall, wide))
    for points in OVAL_WIRES:
        for a, b in pairwise(smooth_path(points)):
            along = np.clip(((x - a[0]) * (b - a)[0] + (y - a[1]) * (b - a)[1]) / ((b - a) @ (b - a)), 0, 1)
            away = np.hypot(x - a[0] - along * (b - a)[0], y - a[1] - along * (b - a)[1])
            mesh = np.maximum(mesh, np.clip((OVAL_WIRE / 2 - away) * OVAL_PIXELS + 0.5, 0, 1))
    colour[area] = blend(colour[area], rgb(DARK), mesh)


def draw_panes(colour, glow):
    """One tile for each kind of pane: a frame, glass, and its light at night. The cab's has the look guide's ramp and no frame."""
    low, high = STRIPS["drawing"]
    colour[low:high, 716:] = rgb(DARK)
    lights = {"bay": BAY_GLOW, "strip": STRIP_GLOW, "neutral": 0.40 * np.array(NEUTRAL), "warm": 0.40 * np.array(WARM), "cool": 0.40 * np.array(COOL)}
    frame = np.ones((PANE_HIGH, PANE_WIDE), bool)
    frame[PANE_FRAME:-PANE_FRAME, PANE_FRAME:-PANE_FRAME] = False
    up = np.linspace(0, 1, PANE_HIGH)[:, None, None]
    for name, (left, foot) in PANE_SPOTS.items():
        face = np.tile(rgb(BAY_GLASS), (PANE_HIGH, PANE_WIDE, 1))
        face[frame] = rgb("#4A4F50")
        light = np.zeros((PANE_HIGH, PANE_WIDE, 3))
        if name == "warm":
            face[:] = rgb(DARK)  # by day a dark recess like the two beside it
        if name in lights:
            light[~frame] = lights[name]
        if name == "cab":
            face = (rgb(CAB_SILL_COLOUR) * (1 - up) + rgb(CAB_HEAD_COLOUR) * up) * np.ones((1, PANE_WIDE, 1))
            light = (np.array(CAB_GLOW[0]) * (1 - up) + np.array(CAB_GLOW[1]) * up) * np.ones((1, PANE_WIDE, 1))
            light[:, :2] = light[:, -2:] = 0
        pad, spot = GUTTER - 2, (slice(foot - GUTTER + 2, foot + PANE_HIGH + GUTTER - 2), slice(left - GUTTER + 2, left + PANE_WIDE + GUTTER - 2))
        colour[spot] = np.pad(face, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
        glow[spot] = np.pad(light, ((pad, pad), (pad, pad), (0, 0)), mode="edge")


def make_materials():
    ribs, ribs_bump = draw_ribs()
    sheet, sheet_bump, glow = draw_sheet()
    ribs, ribs_bump = textures.image("shaft_colour", ribs), textures.image("shaft_normal", ribs_bump, data=True)
    sheet, sheet_bump = textures.image("trim_colour", sheet), textures.image("trim_normal", sheet_bump, data=True)
    glow = textures.image("trim_glow", glow)
    make = textures.material
    return {
        "shaft": make("shaft_panel", roughness=0.80, base=ribs, normal=ribs_bump),
        "body": make("body_panel", roughness=BODY_ROUGHNESS, base=sheet, normal=sheet_bump),
        "seams": make("seam_roof", roughness=0.90, base=sheet, normal=sheet_bump),
        "trim": make("dark_trim", DARK_TRIM, roughness=0.55),
        "white": make("white_panel", roughness=0.50, base=sheet),
        "steel": make("white_steel", WHITE_STEEL, roughness=0.50),
        "matt": make("matt_top", MATT_TOP, roughness=0.90),
        "cab": make("cab_glass", roughness=0.10, base=sheet, glow_image=glow, reflection=2.0),
        "glass": make("bay_glass", roughness=0.15, base=sheet, glow_image=glow, reflection=5.5),
        "dark": make("dark_gap", roughness=0.90, base=sheet, normal=sheet_bump),
        # The app finds the red lamps by this name.
        "lamp": make("obstruction_light", "#5A1512", roughness=0.50, glow=(1.0, 0.05, 0.02)),
    }


def build():
    solids = [build_shaft(), *build_riser(), build_oval(), *both(build_bay()), build_body(), *build_vaults(), *build_walkway()]
    solids += [build_cab(), *build_mullions(), build_ceiling(), *build_rooftop()]
    solids += [
        *build_struts(),
        *both(build_frame()),
        *both(build_upper_balcony()),
        *build_dish(True),
        *build_dish(False),
        *both(build_lower_balcony()),
    ]
    solids += [*build_hall(), *build_saddle(), build_canopy()]
    counts = {}
    for solid in solids:
        settle(solid)
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    for name, count in counts.items():
        print("PART", name, count, "triangles")
    return to_object("klax_tower", solids, make_materials())


# ================================================================ measuring
class Look:
    """Reads the finished file's colours at a point of a face."""

    def __init__(self, model):
        self.model, self.pictures = model, {}

    def _read(self, texture, uv):
        source = self.model.json["textures"][texture["index"]]["source"]
        if source not in self.pictures:
            self.pictures[source] = to_linear(self.model.picture(source))
        image = self.pictures[source]
        height, width = image.shape[:2]
        return image[min(int((1 - uv[1] % 1) * height), height - 1), min(int(uv[0] % 1 * width), width - 1)]

    def _mix(self, triangle, point, values):
        a, b, c = self.model.corners[triangle]
        weights = np.linalg.lstsq(np.column_stack([a, b, c]), np.asarray(point), rcond=None)[0]
        return weights @ values[triangle]

    def base(self, triangle, point):
        """Linear base colour, with the vertex colour in it."""
        paint = self.model.materials[self.model.material[triangle]]["pbrMetallicRoughness"]
        colour = np.array(paint.get("baseColorFactor", (1, 1, 1, 1))[:3]) * self._mix(triangle, point, self.model.colours)
        return colour * self._read(paint["baseColorTexture"], self._mix(triangle, point, self.model.uvs)) if "baseColorTexture" in paint else colour

    def glow(self, triangle, point):
        """Linear light at night."""
        made = self.model.materials[self.model.material[triangle]]
        colour = np.array(made.get("emissiveFactor", (0, 0, 0)), float)
        return colour * self._read(made["emissiveTexture"], self._mix(triangle, point, self.model.uvs)) if "emissiveTexture" in made else colour


def measure_tower(path, out):
    whole = glb.Glb(path)
    model = without_clear_panes(whole)
    report, probe, look = measure.Report(), measure.Probe(model), Look(model)
    measure.standard(report, model, 60_000, images=5, materials=11)
    points = model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    for name, value, target in (
        ("west", low[0], -14.0),
        ("east", high[0], 35.2),
        ("south", low[1], -21.6),
        ("north", high[1], 21.8),
        ("top", high[2], 87.9),
    ):
        report.size(f"bounding box, {name}", value, target)
    report.near("bounding box, foot", low[2], -3.05, 0.05)

    down = lambda u, v, start=100.0: probe.hit((u, v, start), (0, 0, -1))
    for z in (20, 35, 45):
        across = [probe.hit((*(20 * np.array(w)), z), (*(-np.array(w)), 0)) for w in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        aside = [
            probe.hit((*(20 * np.array(w) + 2.5 * np.array([-w[1], w[0]])), z), (*(-np.array(w)), 0)) for w in ((1, 0), (-1, 0), (0, 1), (0, -1))
        ]
        report.size(f"shaft across u at {z} m", aside[0][0][0] - aside[1][0][0], 9.7)
        report.size(f"shaft across v at {z} m", aside[2][0][1] - aside[3][0][1], 9.7)
        report.note(f"what faces east, west, north and south in the middle at {z} m", [h and h[1] for h in across])

    pale, dark = to_linear(rgb(ROOF_COLOUR)), to_linear(rgb(SIDE_ROOF_COLOUR))
    for name, places, colour in (
        ("north-south vault", [(0, 8, 75.45, 0), (0, 12, 73.6, 0), (0, 14.8, 71.7, 0)], pale),
        ("east-west vault", [(8, 0, 75.4, 0), (10, 0, 74.6, 0), (12, 0, 73.5, 5.4)], dark),
    ):
        for u, v, target, beside in places:
            for way in (1, -1):
                report.size(f"{name}, roof at u {way * u}, v {way * v}", down(way * u, way * v)[0][2], target)
            # The colour is read between two seams; at u 12 beside the skylight, which covers the middle.
            point, material, triangle = down(u + (0.225 if v else 0), v + (0.225 if u else 0) + beside)
            off = np.abs(to_srgb(look.base(triangle, point)) - to_srgb(colour)).max() * 255
            report.near(f"{name} at u {u}, v {v}: material {material}, wanted seam_roof", int(material == "seam_roof"), 1, 0)
            report.at_most(f"{name} at u {u}, v {v}: farthest channel from its colour, of 255", off, 3)
    for v in (12, -12):
        report.size(f"vault underside at v {v}", probe.hit((0, v, 60), (0, 0, 1))[0][2], 72.7)

    for name, (u, v), target in (("cab parapet top", (6.0, 2.5), 82.5), ("cab roof deck", (4.9, 3.2), 81.6), ("penthouse roof", (2.6, 0.5), 84.3)):
        report.size(name, down(u, v)[0][2], target)
    glass = model.corners[model.material == model.material_named("cab_glass")].reshape(-1, 3)
    for z, target in ((80.2, 5.65), (77.65, 4.97)):
        row_of = glass[np.abs(glass[:, 2] - z) < 0.001]
        for way in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            report.near(f"cab glass at {z} m, side facing {way}", (row_of[:, :2] @ np.array(way)).max(), target, 0.05)
    count_panes(report, model, probe)
    measure_view(report, model, probe)

    for z, wanted in ((72.4, "bay_glass"), (68.5, "dark_gap"), (60, "bay_glass"), (48, "dark_gap"), (32.3, "white_panel")):
        for way in (1, -1) if z > 50 else (1,):
            found = probe.hit((way * 60, 0.03, z), (-way, 0, 0))
            report.near(f"ray at v 0, {z} m from {'east' if way > 0 else 'west'} finds {found[1]}, wanted {wanted}", int(found[1] == wanted), 1, 0)
    for z in (30, 40, 60):
        for way in (1, -1):
            found = probe.hit((0, way * 60, z), (0, -way, 0))
            report.near(f"strip at {z} m, {'north' if way > 0 else 'south'}: {found[1]}, wanted bay_glass", int(found[1] == "bay_glass"), 1, 0)
    report.size("hall vault crown", down(22, 0)[0][2], 24.35)
    report.size("hall vault eaves, south", down(22, -21.55)[0][2], 18.5)
    report.size("hall vault eaves, north", down(22, 21.75)[0][2], 18.5)
    for u, target in ((-10, 13.8), (-7.5, 15.1), (10, 19.8 - 1.5 * (3 / 8.2) ** 2)):
        report.near(f"saddle roof at u {u}", down(u, 3 if u > 0 else 0, 22)[0][2], target, 0.3)
    report.size("sunken deck", down(9, 0, 23)[0][2], 18.8)
    report.size("canopy at its outer edge", down(35.15, 0, 23)[0][2], 13.7)
    report.size("upper balcony floor", down(9, 0.4, 62)[0][2], 58.4)
    report.size("lower balcony floor", down(5.6, 1.0, 53)[0][2], 51.2)

    lamps = [p for p in measure.shells(model) if model.material[p["triangles"][0]] == model.material_named("obstruction_light")]
    report.near("red lamps", len(lamps), 8, 0)
    for lamp in lamps:
        body = model.corners[lamp["triangles"]].reshape(-1, 3)
        report.near("a lamp's height", (body[:, 2].min() + body[:, 2].max()) / 2, 85.0, 0.01)
        report.near("a lamp's size", np.ptp(body[:, 2]), 0.5, 0.02)
    measure_night(report, model, probe, look)
    named = {m["name"]: m for m in model.materials}
    for name, roughness, reflection in (
        ("shaft_panel", 0.80, 1), ("body_panel", BODY_ROUGHNESS, 1), ("seam_roof", 0.90, 1), ("dark_trim", 0.55, 1), ("white_panel", 0.50, 1), ("white_steel", 0.50, 1),
        ("matt_top", 0.90, 1), ("cab_glass", 0.10, 2), ("bay_glass", 0.15, 5.5), ("dark_gap", 0.90, 1), ("obstruction_light", 0.50, 1),
    ):  # fmt: skip
        paint = named[name]["pbrMetallicRoughness"]
        specular = named[name].get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), roughness, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], reflection, 0.01)
    measure_steep(report, model)
    measure_panes(report, whole, 16, 12)
    report.write(out)
    return report


def count_panes(report, model, probe):
    """Counts the cab's panes by looking at the middle of each, and at the bars between them."""
    z, panes, bars = 78.9, 0, 0
    main, corner = between(GLASS_SILL, GLASS_HEAD, z)
    ring = octagon(main, corner, z)
    for i in range(8):
        a, b = ring[i], ring[(i + 1) % 8]
        out = normalised(np.array([(b - a)[1], -(b - a)[0], 0]))
        parts = 3 if i % 2 == 0 else 1
        for k in range(parts):
            p = a + (b - a) * (k + 0.5) / parts
            panes += probe.hit(p + 3 * out, -out)[1] == "cab_glass"
        for k in range(1, parts):
            bars += probe.hit(a + (b - a) * k / parts + 3 * out, -out)[1] == "dark_gap"
        bars += probe.hit(a * [1.5, 1.5, 1], -a * [1, 1, 0] + [1e-4, 2e-4, 0])[1] == "dark_gap"
    report.near("cab panes", int(panes), 16, 0)
    report.near("cab bars", int(bars), 16, 0)
    # Seen from the eye, every bar runs on from the glass head to the ceiling with no sky between.
    behind, whole = [[np.array([*p, z]) for p in inset([q[:2] for q in cab_ring(z)], back)] for z, back in (BAR_HEAD_FROM, BAR_HEAD_TO)], 0
    for i in range(8):
        for part in (0, 1 / 3, 2 / 3) if i % 2 == 0 else (0,):
            foot, head = (ring[i] + part * (ring[(i + 1) % 8] - ring[i]) for ring in behind)
            eye = np.array([0, 0, EYE])
            seen = [probe.hit(eye, foot + t * (head - foot) - eye, 8) for t in np.linspace(0, 1, 12)]
            whole += all(hit and hit[1] == "dark_gap" for hit in seen)
    report.near("cab bars that reach the ceiling, seen from the eye", int(whole), 16, 0)
    edges = {}
    for t in range(len(model.corners)):
        p = model.corners[t]
        if (
            model.materials[model.material[t]]["name"] in ("white_panel", "cab_glass")
            and abs(p[:, 2] - GLASS_SILL[0]).min() < 1e-3
            and np.hypot(*p[:, :2].T).max() < 7
        ):
            for i in range(3):
                a, b = p[i], p[(i + 1) % 3]
                if abs(a[2] - GLASS_SILL[0]) < 1e-3 and abs(b[2] - GLASS_SILL[0]) < 1e-3:
                    edges.setdefault(tuple(sorted((tuple(a.round(3)), tuple(b.round(3))))), set()).add(int(model.material[t]))
    report.near("edges shared by band and glass at the sill", sum(len(m) == 2 for m in edges.values()), 8, 0)
    report.near("edges at the sill with only one of them", sum(len(m) != 2 for m in edges.values()), 0, 0)


def measure_view(report, model, probe):
    """What the controller sees. Turns are taken every 2 degrees, heights every degree."""

    # The vault roofs are the outside deck, which may cross the view (look guide, section 4): they are told apart by
    # their height, and how far up they reach is reported. Straight along u the north-south vault runs level for
    # 6.8 m, so from 77.95 m it cannot lie lower than 9.2 degrees under the horizon; the crossing's hoods reach 9.0.
    roofs = {}

    def blocked(eye, first, last):
        found = {}
        for turn in np.arange(0.3, 360, 2):
            for rise in np.arange(first, last + 0.1, 1):
                a, b = math.radians(turn), math.radians(rise)
                hit = probe.hit((0, 0, eye), (math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)), 15)
                if hit and hit[1] in ("seam_roof", "dark_trim", "body_panel") and hit[0][2] < VAULT_TOP + 0.05:
                    roofs[eye] = max(roofs.get(eye, -90), int(rise))
                    continue
                if hit and not (hit[1] == "dark_gap" and np.hypot(*hit[0][:2]) < 6.75 and hit[0][2] < CEILING + 0.1):
                    found.setdefault((hit[1], int(rise)), []).append(round(float(turn)))
        return found

    for eye, first, last in ((77.95, -15, 2), (EYE, -15, 2), (79.5, -15, 2), (EYE_UNFLATTENED, -15, 2), (77.0, 0, 2), (EYE, 2, 15)):
        found = blocked(eye, first, last)
        report.near(
            f"rays from {eye} m, {first} to {last} degrees, that meet anything but a bar or the roofs outside", sum(map(len, found.values())), 0, 0
        )
        if found:
            report.note(f"what they meet from {eye} m: material and degrees up, with turns", {f"{k[0]} {k[1]}": v[:6] for k, v in found.items()})
    for eye, highest in sorted(roofs.items()):
        report.at_most(f"highest the roofs outside reach from {eye} m, whole degrees", highest, -9)
    p = model.corners
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    near = (p[:, :, 2].max(1) > 76.9) & (p[:, :, 2].min(1) < 81.0 - 1e-3) & (np.hypot(p[:, :, 0], p[:, :, 1]).min(1) < 8)
    bars = (
        (model.material == model.material_named("dark_gap")) & (p[:, :, 2].min(1) > GLASS_SILL[0] - 1e-3) & (p[:, :, 2].max(1) < CEILING + 0.1)
    )
    for eye in (77.0, 77.95, EYE, 79.5, EYE_UNFLATTENED):
        front = np.einsum("ij,ij->i", normal, np.array([0, 0, eye]) - p[:, 0]) > 1e-6
        report.near(f"faces turned to the eye at {eye} m between 76.9 and 81.0 m, bars apart", int((near & front & ~bars).sum()), 0, 0)


def measure_night(report, model, probe, look):
    """The light of the bays' panes and frames, and what else glows."""
    lit, frames, edge = [], [], (BAY_LINES[1] - BAY_LINES[0])
    for way in (1, -1):
        for v in np.arange(BAY_LINES[0] + edge / 2, BAY_LINES[-1], edge):
            for z in (64.0, 63.0, 62.0, 60.6, 59.3, 58.4, 57.2, 56.0):
                for at, kept in ((v, lit), (v + 0.13, lit), (v + edge / 2 - 0.01, frames)):
                    hit = probe.hit((way * 60, way * at, z), (-way, 0, 0))
                    if hit and hit[1] == "bay_glass":
                        kept.append(look.glow(hit[2], hit[0]))
    for name, value, target in zip(("red", "green", "blue"), np.mean(lit, axis=0), BAY_GLOW):
        report.near(f"night light of the bays' panes, {name}", value, target, 0.03 * target)
    report.near("night light of the bays' frames", float(np.max(frames)), 0, 0.001)
    report.note("bay panes and frames read", [len(lit), len(frames)])
    for side in (1, -1):
        step = (STRIP_TOP - 20) / 400
        light = [
            look.glow(h[2], h[0]).max() for h in (probe.hit((0, side * 60, 20 + step * k), (0, -side, 0)) for k in range(400)) if h[1] == "bay_glass"
        ]
        report.near(f"share of the strip lit, side {side}", float(np.mean(np.array(light) > 0.1)), 0.75, 0.08)
    hit = probe.hit((2.45, 8.5, 72.0), (0, -1, 0))
    report.near("night light of the square recess at u 2.45, red", look.glow(hit[2], hit[0])[0], 0.40, 0.012)
    glowing = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"materials that give light by factor: {glowing}", int(glowing == ["obstruction_light"]), 1, 0)


def measure_steep(report, model):
    """Level faces that a low sun would whiten: every one above the ground is matt or dark."""
    p = model.corners
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    size = np.linalg.norm(normal, axis=1)
    level = normal[:, 2] > 0.97 * size
    glossy = [i for i, m in enumerate(model.materials) if m["name"] in ("white_panel", "white_steel")]
    shiny = level & np.isin(model.material, glossy)
    report.note("level white faces that are not matt, square metres (brackets, tube tops)", round(float(size[shiny].sum() / 2), 2))


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


HIGH_EAST, NOON, SOUTH_WEST = (bearing(105), 60), (bearing(180), 60), (bearing(215), 45)
VIEWS = {
    "1_north_east": {**views.photo((88.4, 138.5, 8.2), -123.16, 11.75, -0.20, 4903 / 2, (960, 1450)), "light": HIGH_EAST},
    "2_south": {**views.photo((-20.3, -241.5, 4.3), 85.18, 15.76, -0.84, 18415 / 2, (1944, 1296)), "light": (bearing(135), 40)},
    "3_east": {**views.photo((564.6, -0.8, 73.2), 179.91, -0.82, -0.92, 38515 / 2, (1152, 1536)), "light": (bearing(195), 45)},
    "4_east_whole": {**views.photo((507.7, 2.8, 53.2), -179.75, -1.52, -0.62, 14269 / 2, (1152, 1536)), "light": (bearing(195), 45)},
    "5_south_east": {"at": (150, 330, 8), "target": (0, 0, 55), "view": 25, "size": (1000, 1300), "light": HIGH_EAST, "overcast": True},
    "6_south_south_west": {"at": (205, 900, 5), "target": (0, 0, 50), "view": 10, "size": (1300, 1000), "light": (bearing(265), 30)},
    "7_plan": {"eye": (6, 0, 300), "yaw": AXIS, "pitch": -90, "flat": 80, "size": (1200, 1200), "light": NOON},
    "8_base": {"at": (40, 90, 6), "target": (6, 0, 12), "view": 50, "size": (1400, 1000), "light": (bearing(95), 30)},
    "8_base_south_west": {"at": (215, 90, 30), "target": (4, 0, 14), "view": 50, "size": (1400, 1000), "light": SOUTH_WEST},
    "10_night": {"at": (20, 600, 5), "target": (0, 0, 55), "view": 12, "size": (1300, 1000), "night": True},
    "11_across_353": {"at": (353, 3000, 10), "target": (0, 0, 45), "view": 3, "size": (1000, 1000), "silhouette": True},
    "11_across_83": {"at": (83, 3000, 10), "target": (0, 0, 45), "view": 3, "size": (1000, 1000), "silhouette": True},
    "12_cab": {"at": (30, 38, 84), "target": (0, 0, 80.5), "view": 34, "size": (1400, 1000), "light": HIGH_EAST},
    "13_head": {"at": (60, 75, 60), "target": (0, 0, 66), "view": 40, "size": (1400, 1200), "light": HIGH_EAST},
    "14_head_west": {"at": (290, 75, 84), "target": (0, 0, 66), "view": 40, "size": (1400, 1200), "light": SOUTH_WEST},
}
for name in ("1_north_east", "2_south", "7_plan", "3_east"):
    VIEWS[f"0_outline_{name}"] = {**VIEWS[name], "silhouette": True}
for name in ("day", "night"):
    for i in range(6):
        VIEWS[f"9_from_cab_{name}_{(102 + 60 * i) % 360:03d}"] = {
            "eye": (0, 0, EYE), "yaw": bearing(102 + 60 * i), "pitch": -2, "view": 62, "size": (960, 720), "light": HIGH_EAST, "night": name == "night",
        }  # fmt: skip
        if name == "day":
            VIEWS[f"9_unflattened_{(102 + 60 * i) % 360:03d}"] = {
                **VIEWS[f"9_from_cab_day_{(102 + 60 * i) % 360:03d}"],
                "eye": (0, 0, EYE_UNFLATTENED),
            }

# Neighbours the app keeps: outline in u and v, and height (dossier, "OpenStreetMap").
NEIGHBOURS = {
    "utility plant": ([(-36, -26), (-15, -26), (-15, 26.5), (-36, 26.5)], 20.6),
    "station": ([(-36, 30), (36, 30), (36, 60), (-36, 60)], 27.6),
    "service building": ([(36, -9), (48, -9), (48, 9), (36, 9)], 4.4),
}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    bpy.data.objects.remove(bpy.data.objects[CLEAR_PANES])  # the stills show the tower with its dark glass
    land = views.ground()
    views.settings()
    beside = [views.block(name, *shape) for name, shape in NEIGHBOURS.items()]
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        for item in beside:  # the outline is judged alone, and the station stands between the north and the foot
            item.hide_render = bool(view.get("silhouette")) or name.startswith(("1_", "8_"))
        land.hide_render = bool(view.get("silhouette"))
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "tower",
    "role": "tower",
    "modelFile": "tower.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},  # at rotation 0 CesiumJS points a model's +X north
    "replaces": REPLACES,
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "tower.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
        set_panes_apart(path)
    report = measure_tower(path, out / "tower_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KLAX", "KLAX", path, ENTRY, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
