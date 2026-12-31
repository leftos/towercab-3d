"""KDEN control tower: the eight-sided concrete shaft with its flare and collar, the small dark cab, and the base building.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kden/tower.py -- --out .tmp/scenery/kden

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together: shaft, flare, collar and cab are one closed shape from 3 m below ground to the cab's roof
deck. Nothing in it caps it inside, so the controller looks out through the backs of its walls. The base building,
the bars on the glass, the ceiling and everything on the roof are closed shapes of their own. The GLB is then read
back from disk and measured.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (the dossier's u) points east, +Y (v) north.

Sources in the comments: "brief" is docs/modelling/briefs/kden-tower.md, "review" is kden-tower-corrections.md beside it,
whose numbers win, and "dossier" is docs/modelling/dossiers/kden.md.
L is lidar, M a photo with a solved camera, D a photo measured for the brief, S an estimate settled in the brief,
"chosen" a choice made here.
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
from common.mesh import GROUND_ROWS, Solid, ball, box, extrude, ground_shade, inset, normalised, prism, relief, to_object, tube
from common.textures import blank, blend, line, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 90  # bearing of +X (dossier, L)
LATITUDE, LONGITUDE = 39.8624562, -104.6736912  # shaft axis at ground (dossier, L)
EYE = 92.8  # the eye above the model's ground with terrain flattening on (brief)
EYE_UNFLATTENED = 89.1  # and with it off (brief)
# The app adds height to its own field elevation (1655.4 m) until it knows the ground it draws under the model, then heightAboveGround to that.
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 69.6, "heightAboveGround": EYE, "heading": 332.8}  # brief
REPLACES = ["way/1121488193", "way/1121488192"]  # brief

# ---------------------------------------------------------------- levels: height, a (axis to a main side), c (half a main side)
SKIRT = -3.0  # look guide, section 8
SHAFT = (5.13, 4.2)  # L
FLARE_FOOT = 74.0
FLARE = [
    (74, 5.13), (75, 5.25), (76, 5.35), (77, 5.55), (78, 5.75), (79, 6.0), (80, 6.35), (81, 6.8), (82, 7.3), (83, 7.85), (84, 8.55), (84.5, 9.0),
]  # fmt: skip  # M
PARAPET_FOOT, PARAPET_TOP = (84.5, 9.0, 4.1), (85.5, 9.05, 4.15)  # M; L, M: the band stands 0.05 m proud (D)
SKIRT_FASCIA, SKIRT_FOOT, SKIRT_TOP = (88.2, 9.35, 4.1), (89.1, 9.4, 4.05), (91.5, 6.0, 4.0)  # M; L, M
SKIRT_EDGE, WALKWAY = 0.10, 91.35  # width of the top edge (chosen); raised from the real 90.4 m (brief)
CAB_FOOT, GLASS_SILL, GLASS_HEAD, RIM = (91.5, 4.9, 3.05), (92.2, 5.04, 3.15), (94.6, 5.47, 3.4), (96.9, 5.96, 3.6)  # M; L, M
RIM_THICK, ROOF_DECK = 0.3, (95.9, 5.1, 3.1)  # brief; L
PENTHOUSE = (98.65, 3.9, 1.8)  # L, M

# ---------------------------------------------------------------- joints of the concrete
JOINT_TOP, JOINT_EVERY = 73.1, 3.64  # brief
STRONG_EVERY, STRONG_WIDE, STRONG_BAND = 5, 0.06, 0.6  # brief; height of wall that carries the drawn line (chosen)
UPRIGHTS, TILE_WIDE = (-3.4, -1.7, 0.0, 1.7, 3.4), 3.4  # M, brief
CORNER_NEAR = 0.3  # this far either side of a corner side's joint the texture keeps its true width (chosen)
FLARE_JOINTS = (76.74, 80.38)  # the same spacing carried on upward: both show in the photo of 11 December 2016
MARK = ((0.275, 0.525), (77.0, 80.8))  # pale mark on the south side: u and height (S)

# ---------------------------------------------------------------- balcony ring
RECESS_HALF, RECESS_DEEP, CORNER_BACK = 4.1, 1.5, 0.15  # brief, S
BACK_PANES = 6  # S
RAILING_BACK, RAILING_THICK, RAILING_TOP, RAIL_WIDE, RAIL_HIGH = 0.10, 0.06, 86.4, 0.12, 0.06  # brief; width of the rail chosen
AERIAL_PANELS, AERIAL_Z, AERIAL_WIDE, AERIAL_DEEP, AERIAL_V = (2.7, 3.7), (86.6, 87.6), 0.35, 0.15, -8.55  # D; v chosen
# Antenna frames, east and west: place along u, heights and thickness of each part (review).
FRAME_POST, FRAME_MAST, FRAME_DIPOLES = (8.5, 87.11, 0.08), (10.9, (84.1, 87.9), 0.10), (11.6, ((85.0, 86.0), (86.7, 87.8)), 0.06)
FRAME_BOOMS, FRAME_ARMS = ((86.55, 87.05), 0.08), ((85.4, 87.2), 0.06)

# ---------------------------------------------------------------- cab and roof
MULLION_AT, MULLION_WIDE, MULLION_CORNER, MULLION_DEEP = 1.03, 0.12, 0.18, 0.10  # brief, S
# Over the glass every bar leans in to the ceiling behind the fascia, or it would end in the open sky as seen from the
# eye: height and how far inside the cab's outside, at both ends (chosen, as at KLAX).
BAR_FROM, BAR_TO = (94.55, 0.10), (95.36, 0.68)
RIB = 0.6  # S
CEILING, CEILING_GAP, CEILING_RISE, CEILING_THICK, CEILING_SLOPES = 95.3, 0.60, 0.35, 0.08, (0.97, 0.50)  # brief; thickness, slopes chosen
UNITS_U, UNIT_SIZE, UNIT_Z = (-0.75, 0.75), (1.0, 0.7, 0.3), 97.4  # P, D: wide, high, proud
RADOME_NECK, RADOME_TOP, RADOME_SIDES = (2.0, 98.65), 101.6, 24  # review; L, M
RADOME_BOWL = ((99.5, 2.10), (99.7, 2.23), (99.9, 2.42), (100.1, 2.54), (100.3, 2.64), (100.5, 2.75), (100.7, 2.80), (101.0, 2.85))  # review
WHIPS = [
    (-5.7, -3.0, 102.2), (-3.4, -5.6, 102.2), (3.4, -5.6, 102.2), (5.5, -3.3, 102.2), (5.5, 3.8, 102.2), (-3.0, -5.6, 100.0), (5.6, -2.3, 100.0),
]  # fmt: skip  # M
WHIP_THICK, WHIP_FOOT = 0.06, 96.4  # brief; hidden in the rim
LAMP_AT, LAMP_Z, LAMP_SIZE, LAMP_APART, LAMP_POST = 2.85, 99.8, 0.5, 0.6, 0.08  # brief

# ---------------------------------------------------------------- base building
BLOCK_U, BLOCK_V, BLOCK_TOP, BLOCK_ROOF, BLOCK_PARAPET = (-12.8, 12.7), (-31.6, -8.2), 13.0, 12.25, 0.3  # L
BAND_ROWS, BAY = (9.3, 10.5, 11.65, 12.8), 2.43  # M
# The concrete's tile on the base, as pairs of height and tile number: a level joint falls on every whole number (review). None
# lies below ground. The low walls round the building have the lowest joint alone, and a wall of 1.6 m has none (tw18_o.jpg).
WALL_COURSES = ((-3.15, 0.05), (1.50, 1), (3.31, 2), (5.52, 3), (6.78, 4), (8.02, 5), (9.3, 6))
LOW_COURSES, PLAIN_COURSES = ((-3.15, 0.05), (1.50, 1), (4.0, 1.95)), ((-3.15, 0.05), (4.0, 0.95))
WINDOW, WINDOW_Z, WINDOW_DEEP = 1.1, (5.6, 6.7), 0.10  # brief
SOUTH_WINDOWS, SIDE_WINDOWS = (-9.8, 9.8), (-28.4, -26.0, -21.1, -18.7, -13.8, -11.4)  # D
DOORS, DOOR_DEEP = ((-19.85, 3.3, 3.2), (-23.3, 0.9, 2.9)), 0.12  # east side: v, width, height (D)
DOOR_LOUVRES, DOOR_LOUVRE_Z = ((-25.8, 2.4), (-13.7, 2.4)), (0.5, 2.8)  # D
WALL_TOP = 8.02  # from its highest joint the wall runs on to the glass band's own points (chosen)
LIT_RUNS = {"south": ((1, 2), (13, 3)), "east": ((4, 4), (15, 2)), "north": ((3, 3), (12, 2)), "west": ((6, 4),)}  # 20 of 82 panes (S)
PLANT_U, PLANT_V, PLANT_TOP, PLANT_MIDDLE, PLANT_MIDDLE_TOP = (-6.9, 7.3), (-38.0, -31.6), 5.6, (-1.6, 4.6), 7.0  # L, M
PLANT_WALL = 3.0  # concrete below, louvres above (review)
PLANT_PANELS = (4, 5, 2, 5)  # louvre panels left, middle, right and along the sides (M, tw18_o.jpg)
TRIM_WIDE, TRIM_PROUD = 0.14, 0.04  # pale edges (chosen)
# The yard's walls (review): front wall, returns to the plant block, the short west return and the low wall on the east.
YARD_V, YARD_THICK, YARD_TOP, YARD_BACK = -40.5, 0.3, 3.4, -37.95
YARD_WEST, YARD_WEST_END, YARD_EAST, YARD_LOW_TOP, YARD_LOW_END = (-13.1, -6.55), -39.5, (6.95, 11.9), 1.6, -33.4
PLATFORM_U, PLATFORM_V, PLATFORM_TOP = (7.3, 11.6), (-40.2, -33.5), 2.15  # review
DECK_TOP, DECK_HALF, DECK_V, DECK_CUT = 3.9, 9.6, (-8.0, 11.6), 6.0  # L, S: both northern corners are cut from v 6 to u +-6
DECK_OPEN_V, DECK_OPEN_Z, DECK_BACK, DECK_GLASS, DECK_PANES = (-7.7, 6.0), (0.3, 3.0), 7.2, -0.4, 4  # review; panes chosen
DECK_COLUMNS, DECK_COLUMN, DECK_COLUMN_OUT = (-3.8, 2.2, 4.7), 0.4, 9.5  # review
HATCHES = [(u, v) for u in (-7.7, 8.2) for v in (-15.2, -27.6)]  # review
HATCH, HATCH_KERB, HATCH_TOP, HATCH_LEDGE = 1.8, 0.25, 0.65, 0.1  # review; ledge chosen
UNIT_AT, UNIT_FOOT, UNIT_HEAD, UNIT_TOP, UNIT_BOX, UNIT_BOX_TOP = (1.3, -25.7), (3.4, 3.0), 1.0, 1.2, 0.8, 1.9  # review
ROOF_BOX = ((-4.3, -2.3), (-11.4, -9.4), 0.90)  # review

# ---------------------------------------------------------------- colours (brief, "Materials")
TAN, MATT, METAL, CORNER = "#D0C0B3", "#C2B8AD", "#54585B", "#4A4E50"
CAB_SILL_COLOUR, CAB_HEAD_COLOUR, BASE_GLASS, BAR = "#14191C", "#2A3338", "#1E3034", "#B9B2A6"
# The brief's #8E9295 for the louvres measured L* 52 in the app on the sunlit south face, where it asks for 34 to 50 and works
# out 42: at roughness 0.60 the sun's reflection adds to the paint. This base is worked back from that reading.
WHITE, LOUVRE, PALE, DARK, GREY, STRONG = "#E8EAE8", "#777B7E", "#C3C5C6", "#3A3C3E", "#7F858A", "#A99F94"  # strong lines: review
UPRIGHT_JOINT, LEVEL_JOINT = (0.88, 0.04), (0.92, 0.03)  # part of the wall's colour, width in metres (review; look guide, section 6)
CAB_GLOW = [(0.044, 0.041, 0.038), (0.030, 0.028, 0.026)]  # brief
PANE_LIGHT = (0.328, 0.352, 0.40)  # brief
# The concrete's tile is drawn lighter than its paint by this factor and every face is shaded back by it, so that the
# pale mark, 3 L* over its wall, still fits under a shade of 1.
CONCRETE = 0.91
PANEL_TONES = tuple(CONCRETE * t for t in (0.969, 0.990, 1.010, 1.031))  # 2 L* from first to last (brief)
MARK_TONE = 1.099  # 3 L* lighter

rng = np.random.default_rng(468)

# ---------------------------------------------------------------- texture sheet
# Rows are pixels from the bottom. Strips run the whole width and wrap; neighbours are alike in tone.
SHEET_WIDTH, SHEET_HEIGHT, GUTTER, TILE = 1024, 2048, 8, 1024
STRIPS = {
    "panes": (8, 344),
    "dark": (360, 440),
    "ribs": (456, 656),
    "metal": (672, 752),
    "grey": (768, 848),
    "door": (864, 944),
    "louvre": (960, 1088),
    "pale": (1104, 1200),
    "band": (1216, 2040),
}
RIBS = 8  # to one sheet width
BLADE, BLADES = 0.10, 32  # louvres (chosen)
# Panes: left, foot, width and height in pixels, 128 to a metre.
PANES = {"upper": (16, 24, 311, 147), "low": (344, 24, 156, 154), "lit": (516, 24, 156, 154), "back": (688, 24, 160, 300), "cab": (864, 24, 128, 300)}
BAR_HALF = 6  # half a pale bar


# ================================================================ helpers
class Curve:
    """A smooth curve (cubic spline) through points. It starts level, and is constant outside them."""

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


flare = Curve(FLARE)


def shaft_level(z):
    """a and c of shaft and flare at a height."""
    return flare(z), SHAFT[1] - 0.1 * min(max((z - FLARE_FOOT) / (PARAPET_FOOT[0] - FLARE_FOOT), 0), 1)


def shaft_slope(z):
    """How fast a and c grow with height, for smooth normals up the flare."""
    if z <= FLARE_FOOT:
        return 0.0, 0.0
    low, high = max(z - 0.01, FLARE_FOOT), min(z + 0.01, PARAPET_FOOT[0])
    (a0, c0), (a1, c1) = shaft_level(low), shaft_level(high)
    return (a1 - a0) / (high - low), (c1 - c0) / (high - low)


def quarter(p, turns):
    """A point seen from above, turned by so many quarters."""
    x, y = p
    for _ in range(turns % 4):
        x, y = -y, x
    return x, y


def octagon(a, c, z):
    """Eight points, anticlockwise from above. Side 0 faces +X (east); even sides are main sides."""
    return [np.array([*quarter(p, k), z]) for k in range(4) for p in ((a, -c), (a, c))]


def level(row):
    """The octagon of a row given as (height, a, c)."""
    return octagon(row[1], row[2], row[0])


def between(low, high, z):
    part = (z - low[0]) / (high[0] - low[0])
    return z, low[1] + part * (high[1] - low[1]), low[2] + part * (high[2] - low[2])


def cab_row(z):
    """The cab's outside at a height: glass, then fascia."""
    return between(GLASS_SILL, GLASS_HEAD, z) if z <= GLASS_HEAD[0] else between(GLASS_HEAD, RIM, z)


def row(strip, part):
    """The height on the sheet, 0 to 1, of a place in a strip (0 its foot, 1 its head)."""
    low, high = STRIPS[strip]
    return (low + (high - low) * part) / SHEET_HEIGHT


def pane_uv(name, across, up):
    """A place on one of the drawn panes."""
    left, foot, wide, high = PANES[name]
    return ((left + across * wide) / SHEET_WIDTH, (foot + up * high) / SHEET_HEIGHT)


def pane_square(name):
    return [pane_uv(name, a, b) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]


# The plain spot of the texture for each material, by the name used here. Some share a material with another.
SPOTS = {
    "tan": ("tan", (0.25, 0.5)),
    "band": ("pale", (0.25, row("band", 0.25))),
    "pale": ("pale", (0.5, row("pale", 0.5))),
    "metal": ("metal", (0.5, row("metal", 0.5))),
    "ribs": ("metal", (0.5, row("metal", 0.5))),
    "dark": ("dark", (0.5, row("dark", 0.5))),
    "grey": ("dark", (0.5, row("grey", 0.5))),
    "door": ("louvre", (0.5, row("door", 0.5))),
    "louvre": ("louvre", (0.5, row("door", 0.5))),
    "glass": ("glass", pane_uv("upper", 0.5, 0.5)),
    "cab": ("cab", pane_uv("cab", 0.5, 0.5)),
}


def settle(solid):
    """Puts every face that was made without texture on its material's plain spot, and concrete at its own tone."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material in SPOTS:
            material, spot = SPOTS[material]
            if all(tuple(uv) == (0.5, 0.5) for uv in uvs):
                uvs = [spot] * 3
        kept.append((ids, material, uvs, normals, shades))
    solid.triangles = kept
    return solid


# ================================================================ the concrete's eight strips
def breaks(side, a, c):
    """Where a side is cut from end to end: at its joints, and beside a corner side's joint."""
    if side % 2 == 0:
        return [-c, *UPRIGHTS, c]
    half = (a - c) / math.sqrt(2)
    return [-half, -CORNER_NEAR, 0.0, CORNER_NEAR, half]


def on_side(side, a, c, s, z):
    """A point on one of the eight sides, s metres from its middle, anticlockwise."""
    if side % 2 == 0:
        p = (a, s)
    else:
        middle, step = (a + c) / 2, s / math.sqrt(2)
        p = (middle - step, middle + step)
    return np.array([*quarter(p, side // 2), z])


def tile_across(side, a, c, s):
    """The tile's u. A corner side widens to 6.9 m, so beside its one joint the plain concrete is stretched to fill it."""
    if side % 2 == 0 or abs(s) <= CORNER_NEAR + 1e-6:
        return s / TILE_WIDE
    return math.copysign(min(abs(s) / TILE_WIDE, 0.46), s)


def panel_of(side, k):
    """The number of a panel round the tower, from its side and the column's number on it."""
    return side // 2 * 8 + (k if side % 2 == 0 else 6 + k // 2)


def panel_tones(levels):
    """One tone a panel, never that of a panel beside or below it."""
    tones, south = np.full((levels, 32), -1), panel_of(6, 3)
    tones[-2:, south] = 0, 1  # dark enough for the pale mark, which crosses these two and is lighter by 3 L*
    for n in range(levels):
        for p in np.flatnonzero(tones[n] < 0):
            beside = {tones[n, p - 1], tones[n, (p + 1) % 32], *(tones[m, p] for m in (n - 1, n + 1) if 0 <= m < levels)}
            tones[n, p] = rng.choice([t for t in range(4) if t not in beside])
    return tones


def cell(solid, low, high, material, look):
    """Fills the wall between two lines of points that need not have the same number. look(p) gives uv, normal, shade."""

    def face(corner):
        uvs, normals, shades = zip(*(look(q) for q in corner))
        solid.face([q[0] for q in corner], material, uvs, None if normals[0] is None else normals, shades)

    if len(low) == len(high):
        for i in range(len(low) - 1):
            face([low[i], low[i + 1], high[i + 1], high[i]])
        return
    i = j = 0
    while i < len(low) - 1 or j < len(high) - 1:
        along = j == len(high) - 1 or (i < len(low) - 1 and low[i + 1][1] <= high[j + 1][1])
        face([low[i], low[i + 1], high[j]] if along else [low[i], high[j + 1], high[j]])
        i, j = (i + 1, j) if along else (i, j + 1)


def wall_row(solid, low, high, material, across, up, tone, normal=None, extra=()):
    """One row of wall round the tower between two levels (height, a, c).

    across(side, a, c, s) and up(z) give the texture, tone(panel, s, z) the shade at the cell's middle, normal(side, z)
    the smooth normal. extra holds levels at which the south side carries the two edges of the pale mark.
    """
    for side in range(8):
        ends = [breaks(side, *r[1:]) for r in (low, high)]
        for k in range(len(ends[0]) - 1):
            lines = []
            for (z, a, c), cuts in zip((low, high), ends):
                places = [cuts[k], cuts[k + 1]]
                if side == 6 and k == 3 and z in extra:
                    places[1:1] = MARK[0]
                lines.append([(on_side(side, a, c, s, z), s, (across(side, a, c, s), up(z)), z) for s in places])
            pieces = list(zip(*(pairwise(q) for q in lines))) if len(lines[0]) == len(lines[1]) else [lines]
            for one, two in pieces:
                middle = (one[0][1] + one[-1][1]) / 2 if len(one) == len(two) else 0.05
                shade = tone(panel_of(side, k), middle, (low[0] + high[0]) / 2)
                cell(
                    solid,
                    list(one),
                    list(two),
                    material,
                    lambda q, side=side, shade=shade: (q[2], normal and normal(side, q[3]), shade * ground_shade(q[3])),
                )


def shaft_rows():
    """Every level of shaft and flare: ground rows, joints, the edges of the strong lines' bands, and the flare's steps."""
    joints = [JOINT_TOP - JOINT_EVERY * k for k in range(21)]
    strong = [z for k, z in enumerate(joints) if k % STRONG_EVERY == 0 and z > 1]
    rows = {SKIRT, *GROUND_ROWS, *joints[:-1], *(z + d * STRONG_BAND / 2 for z in strong for d in (-1, 1)), FLARE_FOOT}
    steps = np.arange(FLARE_FOOT, PARAPET_FOOT[0] + 0.1, 0.5)
    rows |= {float(z) for z in steps if not {76.5, 80.5} & {round(float(z), 1)}} | {*FLARE_JOINTS, *MARK[1]}
    return sorted(round(z, 4) for z in rows), [round(z, 4) for z in strong]


def shaft_up(z):
    """The tile's v on shaft and flare: a joint every 3.64 m, and none over the flare's upper one."""
    top = FLARE_JOINTS[-1]
    return (z - JOINT_TOP) / JOINT_EVERY if z <= top + 1e-6 else (top - JOINT_TOP) / JOINT_EVERY + 0.9 * (z - top) / (PARAPET_FOOT[0] - top)


def shaft_normal(side, z):
    grow_a, grow_c = shaft_slope(z)
    grow = grow_a if side % 2 == 0 else (grow_a + grow_c) / math.sqrt(2)
    out = (1.0, 0.0) if side % 2 == 0 else (math.sqrt(0.5), math.sqrt(0.5))
    return normalised(np.array([*quarter(out, side // 2), -grow]))


def build_shaft(solid):
    """Shaft and flare, from the skirt to the parapet's foot."""
    rows, strong = shaft_rows()
    tones = panel_tones(23)
    (mark_low, mark_high), (mark_foot, mark_head) = MARK

    def tone(panel, s, z):
        n = min(max(int((z - JOINT_TOP) // JOINT_EVERY) + 20, 0), 22)
        own = PANEL_TONES[tones[n, panel]]
        marked = panel == panel_of(6, 3) and mark_low < s < mark_high and mark_foot < z < mark_head
        return own * MARK_TONE if marked else own

    for z0, z1 in pairwise(rows):
        near = next((z for z in strong if abs((z0 + z1) / 2 - z) < STRONG_BAND / 2), None)
        up = shaft_up if near is None else lambda z, near=near: (sum(STRIPS["band"]) / 2 + (z - near) * TILE / JOINT_EVERY) / SHEET_HEIGHT
        extra = [z for z in rows if mark_foot <= z <= mark_head]
        ends = ((z, *shaft_level(z)) for z in (z0, z1))
        wall_row(solid, *ends, "tan" if near is None else "band", tile_across, up, tone, shaft_normal, extra)
    foot = [on_side(side, *SHAFT, s, SKIRT) for side in range(8) for s in breaks(side, *SHAFT)[:-1]]
    for a, b in zip(foot, foot[1:] + foot[:1]):
        solid.face([(0, 0, SKIRT), a, b], "tan", facing=(0, 0, -1))


# ================================================================ the collar
def recess_outline():
    """The wall behind the balcony ring, from above: back walls with their panes, side walls and the closed corners."""
    back = PARAPET_TOP[1] - RECESS_DEEP
    # The corner panel's line, 0.15 m behind the parapet's corner side.
    reach = PARAPET_TOP[1] + PARAPET_TOP[2] - CORNER_BACK * math.sqrt(2) - RECESS_HALF
    points, kinds = [], []
    for k in range(4):
        for i in range(BACK_PANES):
            points.append(quarter((back, -RECESS_HALF + 2 * RECESS_HALF * i / BACK_PANES), k))
            kinds.append("glass")
        points += [quarter((back, RECESS_HALF), k), quarter((reach, RECESS_HALF), k), quarter((RECESS_HALF, reach), k)]
        kinds += ["corner"] * 3
    return points, kinds


def recess_lines(outline, z):
    """The same wall cut into eight lines, one for each side of the tower."""
    points, per = [np.array([*p, z]) for p in outline], BACK_PANES + 3
    lines = []
    for k in range(4):
        first = k * per
        main = [points[first - 1], *points[first : first + per - 1]]
        lines += [main, [points[first + per - 2], points[first + per - 1]]]
    return lines


def ledge(solid, outer, inner, material, up=1):
    """The level ring between an outline of the tower, with its joints, and eight inner lines."""
    z, a, c = outer
    for side in range(8):
        solid.strip([on_side(side, a, c, s, z) for s in breaks(side, a, c)], inner[side], material, (0, 0, up))


def build_collar(solid):
    """Parapet band, balcony ring, fascia, sloping skirt, its top edge and the walkway behind it."""
    plain = lambda panel, s, z: PANEL_TONES[(panel * 7 + int(z)) % 4]
    proud = (PARAPET_FOOT[0], *PARAPET_TOP[1:])
    wall_row(solid, PARAPET_FOOT, proud, "tan", lambda *_: 0.25, lambda z: 0.5, plain)
    wall_row(solid, proud, PARAPET_TOP, "tan", tile_across, lambda z: 0.3 + (z - proud[0]) / JOINT_EVERY, plain)

    outline, kinds = recess_outline()
    low, high = PARAPET_TOP[0], SKIRT_FASCIA[0]
    for i, kind in enumerate(kinds):
        a, b = outline[i], outline[(i + 1) % len(outline)]
        uvs = pane_square("back") if kind == "glass" else None
        solid.face([(*a, low), (*b, low), (*b, high), (*a, high)], kind, uvs)
    ledge(solid, PARAPET_TOP, recess_lines(outline, low), "matt")
    ledge(solid, SKIRT_FASCIA, recess_lines(outline, high), "dark", -1)

    wall_row(solid, SKIRT_FASCIA, SKIRT_FOOT, "tan", tile_across, lambda z: 0.05 + 0.2 * (z - 88.2) / 0.9, plain)
    slope = lambda z: 0.25 + 0.7 * (z - SKIRT_FOOT[0]) / (SKIRT_TOP[0] - SKIRT_FOOT[0])
    wall_row(solid, SKIRT_FOOT, SKIRT_TOP, "tan", tile_across, slope, plain)
    edge = [tuple(p) for p in inset(level(SKIRT_TOP), SKIRT_EDGE)]
    ledge(solid, SKIRT_TOP, [[(*p, SKIRT_TOP[0]) for p in (edge[i], edge[(i + 1) % 8])] for i in range(8)], "matt")
    for a, b in zip(edge, edge[1:] + edge[:1]):
        solid.face([(*b, WALKWAY), (*a, WALKWAY), (*a, SKIRT_TOP[0]), (*b, SKIRT_TOP[0])], "matt")
    foot = level(between(CAB_FOOT, GLASS_SILL, WALKWAY))
    for i in range(8):
        j = (i + 1) % 8
        solid.face([(*edge[i], WALKWAY), (*edge[j], WALKWAY), foot[j], foot[i]], "matt", None, None, [1, 1, 0.85, 0.85])


def build_balconies():
    """Glass railings, the two white aerials in the south recess and the frames that reach out east and west."""
    made, floor = [], PARAPET_TOP[0]
    front, reach = PARAPET_TOP[1] - RAILING_BACK, PARAPET_TOP[1] + PARAPET_TOP[2] - CORNER_BACK * math.sqrt(2) - 0.02
    for k in range(4):

        def bar(back, out, end, k=k):
            """An outline across the opening whose ends follow the closed corners."""
            return [quarter(p, k) for p in ((back, back - end), (out, out - end), (out, end - out), (back, end - back))]

        made.append(extrude("railing", bar(front - RAILING_THICK, front, reach), floor - 0.05, RAILING_TOP, "glass"))
        spread = (RAIL_WIDE - RAILING_THICK) / 2
        made.append(
            extrude("rail", bar(front - RAILING_THICK - spread, front + spread, reach - 0.03), RAILING_TOP - 0.02, RAILING_TOP + RAIL_HIGH, "grey")
        )
    for u in AERIAL_PANELS:
        wide, deep = AERIAL_WIDE / 2, AERIAL_DEEP / 2
        made.append(box("aerial", (u - wide, u + wide), (AERIAL_V - deep, AERIAL_V + deep), *AERIAL_Z, "radome"))
        made.append(
            box("aerial post", (u - 0.03, u + 0.03), (AERIAL_V + deep - 0.02, AERIAL_V + deep + 0.04), floor - 0.05, AERIAL_Z[1] - 0.1, "grey")
        )
    for way in (-1, 1):
        made += build_frame(way)
    return made


def build_frame(way):
    """The antenna frame on the east (1) or west (-1) side: a post on the balcony, two booms, a mast, two arms and two dipoles.

    Each bar ends 2 mm inside the next one's surface, so that no two faces lie in one plane.
    """
    (post, post_top, post_wide), (mast, mast_span, mast_wide), (tip, dipoles, dipole_wide) = FRAME_POST, FRAME_MAST, FRAME_DIPOLES
    (booms, boom_wide), (arms, arm_wide) = FRAME_BOOMS, FRAME_ARMS

    def rod(name, wide, start, end):
        """An eight-sided bar, its flat sides so far apart; start and end are u and height."""
        return tube(name, [(way * u, 0, z) for u, z in (start, end)], wide / 2 / math.cos(math.pi / 8), "grey", 8)

    into = lambda wide: wide / 2 - 0.002
    made = [rod("frame post", post_wide, (post, PARAPET_TOP[0] - 0.05), (post, post_top))]
    made.append(rod("frame mast", mast_wide, *((mast, z) for z in mast_span)))
    made += [rod("frame dipole", dipole_wide, (tip, low), (tip, high)) for low, high in dipoles]
    made += [rod("frame boom", boom_wide, (post + into(post_wide), z), (mast - into(mast_wide), z)) for z in booms]
    made += [rod("frame arm", arm_wide, (mast + into(mast_wide), z), (tip - into(dipole_wide), z)) for z in arms]
    return made


# ================================================================ the cab
def build_cab(solid):
    """Foot, glass, fascia, rim and roof deck, on top of the walkway. Nothing in it faces the controller."""
    foot, sill, head, rim = (level(r) for r in (between(CAB_FOOT, GLASS_SILL, WALKWAY), GLASS_SILL, GLASS_HEAD, RIM))
    lip = [np.array([*p, RIM[0]]) for p in inset(rim, RIM_THICK)]
    deck = level(ROOF_DECK)
    for i in range(8):
        j = (i + 1) % 8

        def quad(low, high, i=i, j=j):
            return [low[i], low[j], high[j], high[i]]

        def ribs(p, part, i=i, j=j):
            along = normalised(rim[j] - rim[i])
            return ((p - (rim[i] + rim[j]) / 2) @ along / (RIB * RIBS), row("ribs", part))

        solid.face(quad(foot, sill), "metal")
        solid.face(quad(sill, head), "cab", pane_square("cab"))
        solid.face(quad(head, rim), "ribs", [ribs(p, part) for p, part in zip(quad(head, rim), (0.05, 0.05, 0.95, 0.95))])
        solid.face(quad(rim, lip), "metal")
        solid.face([lip[i], lip[j], deck[j], deck[i]], "metal", None, None, [1, 1, 0.8, 0.8])
    solid.face(deck, "metal", None, None, 0.92)


def lean_in(side, s):
    """Both ends of the bar that runs on from a mullion to the ceiling: at a side's first corner, or s from its middle.

    Each end lies on the line from the axis to the cab's outside, so that from the eye the bar follows its mullion.
    """
    ends = []
    for z, back in (BAR_FROM, BAR_TO):
        _, a, c = cab_row(z)
        p = octagon(a, c, z)[side] if s is None else on_side(side, a, c, s, z)
        ends.append(p * [1 - back / a, 1 - back / a, 1])
    return ends


def build_mullions():
    """Closed bars on the glass: one at each corner, two on each main side. Over the glass each leans in to the ceiling."""
    glass = (GLASS_SILL, GLASS_HEAD)
    made = []

    def bar(low, high, along, wide):
        out = np.array([along[1], -along[0], 0])
        spread = [(-wide / 2, MULLION_DEEP / 2), (wide / 2, MULLION_DEEP / 2), (wide / 2, -MULLION_DEEP / 2), (-wide / 2, -MULLION_DEEP / 2)]
        made.append(prism("mullion", *([p + a * along + b * out for a, b in spread] for p in (low, high)), "dark"))

    corners = [level(r) for r in glass]
    for i in range(8):
        j = (i + 1) % 8
        along = normalised(corners[0][j] - corners[0][i])
        across = normalised(along + normalised(corners[0][i] - corners[0][i - 1]))
        bar(corners[0][i], corners[1][i], across, MULLION_CORNER)
        bar(*lean_in(i, None), across, MULLION_CORNER)
        if i % 2 == 0:
            for s in (-MULLION_AT, MULLION_AT):
                bar(*(on_side(i, r[1], r[2], s, r[0]) for r in glass), along, MULLION_WIDE)
                bar(*lean_in(i, s), along, MULLION_WIDE)
    return made


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the fascia all round."""
    solid = Solid("ceiling")
    edge = inset(level(cab_row(CEILING)), CEILING_GAP)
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


def build_radome():
    """Dark neck, white bowl with a closed ring underneath, and low dome, turned round the axis."""
    solid = Solid("radome")
    (radius, foot), (bowl, lip), (widest, wide) = RADOME_NECK, RADOME_BOWL[0], RADOME_BOWL[-1]
    heights, radii = (np.array(c) for c in zip(*RADOME_BOWL))
    grow = np.append(np.gradient(radii, heights)[:-1], 0)  # upright at its top, where the dome goes on
    dome = [math.pi / 2 * t for t in np.linspace(0, 1, 7)]
    runs = [
        ("metal", [(radius, foot - 0.1, 1, 0), (radius, bowl, 1, 0)]),
        ("radome", [(radius, bowl, 0, -1), (lip, bowl, 0, -1)]),
        ("radome", [(r, z, 1, -g) for r, z, g in zip(radii, heights, grow)]),
        ("radome", [(wide * math.cos(t), widest + (RADOME_TOP - widest) * math.sin(t), 0.6 * math.cos(t), wide * math.sin(t)) for t in dome]),
    ]
    turn = [(math.cos(a), math.sin(a)) for a in 2 * math.pi * (np.arange(RADOME_SIDES) + 0.5) / RADOME_SIDES]
    at = lambda r, w: np.array([r * w[0], r * w[1], 0.0])
    for material, line_up in runs:
        for (r0, z0, n0, m0), (r1, z1, n1, m1) in pairwise(line_up):
            for w, x in zip(turn, turn[1:] + turn[:1]):
                corner = [at(r0, w) + [0, 0, z0], at(r0, x) + [0, 0, z0], at(r1, x) + [0, 0, z1], at(r1, w) + [0, 0, z1]]
                bent = [normalised(at(n, d) + [0, 0, m]) for n, m, d in ((n0, m0, w), (n0, m0, x), (n1, m1, x), (n1, m1, w))]
                solid.face(corner, material, None, bent)
    solid.face([at(radius, w) + [0, 0, foot - 0.1] for w in turn][::-1], "metal")
    return solid


def build_rooftop():
    """The penthouse with its two units, the radome, the whips and the four pairs of red lamps."""
    a, c = PENTHOUSE[1:]
    made = [prism("penthouse", octagon(a, c, ROOF_DECK[0] - 0.08), level(PENTHOUSE), "metal"), build_radome()]
    wide, high, proud = UNIT_SIZE
    for u in UNITS_U:
        made.append(box("roof unit", (u - wide / 2, u + wide / 2), (-a - proud, -a + 0.05), UNIT_Z - high / 2, UNIT_Z + high / 2, "pale"))
    half = WHIP_THICK / 2
    made += [box("whip", (u - half, u + half), (v - half, v + half), WHIP_FOOT, z, "grey") for u, v, z in WHIPS]
    for k in range(4):
        x, y = quarter((LAMP_AT, LAMP_AT), k)
        out, along = normalised(np.array([x, y, 0.0])), normalised(np.array([-y, x, 0.0]))
        post, foot = LAMP_POST / 2, np.array([x, y, 0.0])

        def bar(wide, low, high, foot=foot, along=along, out=out, post=post):
            corner = [foot + p * along + q * out for p, q in ((-wide, -post), (-wide, post), (wide, post), (wide, -post))]
            return prism("lamp post", [p + [0, 0, low] for p in corner], [p + [0, 0, high] for p in corner], "grey")

        made += [bar(post, ROOF_DECK[0] - 0.05, LAMP_Z - post), bar(LAMP_APART / 2, LAMP_Z - post, LAMP_Z + post)]
        made += [ball("lamp", np.array([x, y, LAMP_Z]) + d * LAMP_APART / 2 * along, LAMP_SIZE / 2, "lamp") for d in (-1, 1)]
    return made


# ================================================================ the base building
SIDES = ("south", "east", "north", "west")


def block_corner(k):
    return [(BLOCK_U[0], BLOCK_V[0]), (BLOCK_U[1], BLOCK_V[0]), (BLOCK_U[1], BLOCK_V[1]), (BLOCK_U[0], BLOCK_V[1])][k % 4]


def bays(side):
    """The glass band's bays along a side, anticlockwise: distances from its start, and whether the lowest pane is split.

    South and north have a half pane in the middle (D). East and west start at the south corner, and the north end
    takes what is left (x1_o.jpg: ten panes, the northernmost narrower).
    """
    a, b = np.array(block_corner(SIDES.index(side))), np.array(block_corner(SIDES.index(side) + 1))
    length = float(np.linalg.norm(b - a))
    if side in ("south", "north"):
        widths = np.array([BAY] * 5 + [BAY / 2] + [BAY] * 5)
        widths *= length / widths.sum()
        return np.cumsum([0, *widths]), [w > BAY * 0.75 for w in widths]
    edges = [BAY * k for k in range(int(length // BAY) + 1)] + [length]
    return np.array(edges if side == "east" else [length - e for e in edges[::-1]]), [True] * (len(edges) - 1)


def base_uv(along, z, courses):
    """The concrete's tile on the base: an upright joint every 2.43 m, and one tile height for each course."""
    return (along / (2 * BAY), float(np.interp(z, *zip(*courses))))


def concrete(a, b, courses):
    """Texture and shade of a concrete wall from a to b. Its upright joints are counted from the main block's corner."""
    way, start = normalised(np.subtract(b, a)), np.array(block_corner(0))
    return lambda p: (base_uv(float((p[:2] - start) @ way), p[2], courses), CONCRETE * ground_shade(p[2]))


def upright(solid, a, b, rows, material, look):
    """One upright wall from a to b, places seen from above, cut at the heights in rows. look(p) gives texture and shade."""
    for z0, z1 in pairwise(rows):
        corner = [np.array([*p, z]) for p, z in ((a, z0), (b, z0), (b, z1), (a, z1))]
        uvs, shades = zip(*(look(p) for p in corner))
        solid.face(corner, material, uvs, None, shades)


def openings(side):
    """Every window, door and louvre of a side: from, to (world), foot, head, depth and what it is."""
    found = []
    if side != "north":
        for at in SOUTH_WINDOWS if side == "south" else SIDE_WINDOWS:
            found.append((at - WINDOW / 2, at + WINDOW / 2, *WINDOW_Z, WINDOW_DEEP, "window"))
    if side == "east":
        found += [(v - w / 2, v + w / 2, SKIRT - 1, h, DOOR_DEEP, "door") for v, w, h in DOORS]
        found += [(v - w / 2, v + w / 2, *DOOR_LOUVRE_Z, DOOR_DEEP, "louvre") for v, w in DOOR_LOUVRES]
    return found


def along_side(side, p):
    """Metres from the start of a side, anticlockwise."""
    a = np.array(block_corner(SIDES.index(side)))
    b = np.array(block_corner(SIDES.index(side) + 1))
    return float((np.asarray(p[:2]) - a) @ normalised(b - a))


def side_of(p):
    away = [abs(p[1] - BLOCK_V[0]), abs(p[0] - BLOCK_U[1]), abs(p[1] - BLOCK_V[1]), abs(p[0] - BLOCK_U[0])]
    return SIDES[int(np.argmin(away))]


def build_block_wall(solid, foot):
    """The main block's wall up to over its small windows: one relief with doors, louvres and windows sunk in it."""
    path = []
    for k, side in enumerate(SIDES):
        a, b = np.array(block_corner(k), float), np.array(block_corner(k + 1), float)
        world = 0 if side in ("south", "north") else 1
        cuts = sorted({e for o in openings(side) for e in o[:2]}, reverse=b[world] < a[world])
        path += [a, *(np.array([c, a[1]] if world == 0 else [a[0], c]) for c in cuts)]
    heads = {e for side in SIDES for o in openings(side) for e in o[2:4] if e > 0}
    tone = lambda p: CONCRETE * ground_shade(p[2])

    def look(middle):
        side = side_of(middle)
        at = middle[0] if side in ("south", "north") else middle[1]
        for low, high, z0, z1, deep, kind in openings(side):
            if low < at < high and z0 < middle[2] < z1:
                if kind == "window":
                    return deep, "glass", lambda p, s, z0=z0, z1=z1: pane_uv("low", s, (p[2] - z0) / (z1 - z0)), lambda p: 1.0
                if kind == "louvre":
                    return deep, "louvre", lambda p, s: (p[2] / (BLADE * BLADES), row("louvre", 0.1 + 0.8 * s)), lambda p: 1.0
                return deep, "door", lambda p, s: SPOTS["door"][1], lambda p: ground_shade(p[2])
        return 0.0, "tan", lambda p, s: base_uv(along_side(side, p), p[2], WALL_COURSES), tone

    joints = {z for z, _ in WALL_COURSES if 0 < z < WALL_TOP}
    low, high = relief(solid, path, sorted({foot, *GROUND_ROWS, *joints, *heads, WALL_TOP}), look, {})
    solid.flat(low, lambda x, y: foot, "tan", up=False)
    return high


def build_band(solid, rim):
    """From the small windows to the parapet: plain wall, the glass band flush with it, and a pale edge."""
    low, sill, middle, head = BAND_ROWS
    for k, side in enumerate(SIDES):
        a, b = np.array(block_corner(k), float), np.array(block_corner(k + 1), float)
        way = normalised(b - a)
        out = (way[1], -way[0], 0)
        at = lambda s, z, a=a, way=way: np.array([*(a + s * way), z])
        edges, split = bays(side)
        halves = [(s, e) for (p, q), two in zip(pairwise(edges), split) for s, e in ([(p, (p + q) / 2), ((p + q) / 2, q)] if two else [(p, q)])]
        ends = [halves[0][0], *(e for _, e in halves)]
        below = [q for q in rim if abs((q[:2] - a) @ np.array(out[:2])) < 1e-6]
        below = [*below, *([np.array([*b, WALL_TOP])] if np.linalg.norm(below[-1][:2] - b) > 1e-6 else [])]
        below.sort(key=lambda p, side=side: along_side(side, p))
        uv = lambda p, side=side: base_uv(along_side(side, p), p[2], WALL_COURSES)
        solid.strip(below, [at(s, low) for s in ends], "tan", out, uv=uv, normals=np.array(out, float), shade=lambda p: CONCRETE)
        lit = {n for start, count in LIT_RUNS[side] for n in range(start, start + count)}
        for n, (s, e) in enumerate(halves):
            tone = 1 - 0.07 * ((5 * n + 3 * k) % 7) / 6
            solid.face([at(s, low), at(e, low), at(e, sill), at(s, sill)], "glass", pane_square("lit" if n in lit else "low"), None, tone)
        for n, ((s, e), two) in enumerate(zip(pairwise(edges), split)):
            for r, (z0, z1) in enumerate(((sill, middle), (middle, head))):
                tone = 1 - 0.07 * ((3 * n + 4 * r + k) % 7) / 6
                corner, uvs = [at(s, z1), at(s, z0), at(e, z0), at(e, z1)], [pane_uv("upper", *q) for q in ((0, 1), (0, 0), (1, 0), (1, 1))]
                if two and r == 0:  # the split pane below ends in the middle of this one's foot
                    corner.insert(2, at((s + e) / 2, z0))
                    uvs.insert(2, pane_uv("upper", 0.5, 0))
                solid.face(corner, "glass", uvs, None, tone)
        solid.strip([at(s, head) for s in edges], [np.array([*a, BLOCK_TOP]), np.array([*b, BLOCK_TOP])], "pale", out, normals=np.array(out, float))


def build_block():
    """The main block: walls, glass band, parapet and roof."""
    solid, foot = Solid("main block"), SKIRT - 0.03
    build_band(solid, build_block_wall(solid, foot))
    outline = [block_corner(k) for k in range(4)]
    inner = inset(outline, BLOCK_PARAPET)
    solid.flat(outline, lambda x, y: BLOCK_TOP, "pale", holes=[inner])
    for a, b in zip(inner, inner[1:] + inner[:1]):
        solid.face([(*b, BLOCK_ROOF), (*a, BLOCK_ROOF), (*a, BLOCK_TOP), (*b, BLOCK_TOP)], "tan", None, None, [0.7 * CONCRETE] * 2 + [CONCRETE] * 2)
    solid.flat(inner, lambda x, y: BLOCK_ROOF, "matt")
    return solid


def build_hatch(u, v):
    """A square roof hatch: a low kerb, and a flat glass pyramid a little inside its edge."""
    solid, top = Solid("hatch"), BLOCK_ROOF + HATCH_KERB
    ring = lambda half, z: [np.array([u + x * half, v + y * half, z]) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    foot, edge, glass = ring(HATCH / 2, BLOCK_ROOF - 0.05), ring(HATCH / 2, top), ring(HATCH / 2 - HATCH_LEDGE, top)
    for i in range(4):
        j = (i + 1) % 4
        solid.face([foot[i], foot[j], edge[j], edge[i]], "matt")
        solid.face([edge[i], edge[j], glass[j], glass[i]], "matt")
        solid.face([glass[i], glass[j], np.array([u, v, BLOCK_ROOF + HATCH_TOP])], "glass")
    solid.face(foot[::-1], "matt")
    return solid


def build_roof_gear():
    """What stands on the main block's roof: four hatches, the sloping unit in the middle and the box by the shaft."""
    (u, v), sunk = UNIT_AT, 0.05

    def ring(h):
        """The unit's outline at a height over the roof. Its sides slope on a little below the roof."""
        x, y = ((foot + (UNIT_HEAD - foot) * h / UNIT_TOP) / 2 for foot in UNIT_FOOT)
        return [np.array([u + p * x, v + q * y, BLOCK_ROOF + h]) for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    half, (box_u, box_v, box_high) = UNIT_BOX / 2, ROOF_BOX
    return [
        *(build_hatch(*p) for p in HATCHES),
        prism("roof gear", ring(-sunk), ring(UNIT_TOP), "pale"),
        box("roof gear", (u - half, u + half), (v - half, v + half), BLOCK_ROOF + UNIT_TOP - sunk, BLOCK_ROOF + UNIT_BOX_TOP, "metal"),
        box("roof box", box_u, box_v, BLOCK_ROOF - sunk, BLOCK_ROOF + box_high, "metal", "pale"),
    ]


def build_plant():
    """The plant block: a concrete foot, louvred walls in panels over it, with pale corner strips and pale tops.

    Each piece of the foot, one louvre panel wide, takes half the concrete's tile, whose upright joints stand half a tile
    apart: so a joint runs down from every division of the louvres.
    """
    solid, foot, (left, middle, right, deep) = Solid("plant block"), SKIRT - 0.06, PLANT_PANELS
    (u0, u3), (u1, u2), front, back = PLANT_U, PLANT_MIDDLE, PLANT_V[0], PLANT_V[1] + 0.1
    vs = np.linspace(front, back, deep + 1)
    spans = [np.linspace(u0, u1, left + 1), np.linspace(u1, u2, middle + 1), np.linspace(u2, u3, right + 1)]
    across = [*spans[0], *spans[1][1:], *spans[2][1:]]
    cap = 0.08  # the pale tops lie this far over the louvred block's own

    def rectangle(us):
        return [
            *((u, front) for u in us[:-1]),
            *((us[-1], v) for v in vs[:-1]),
            *((u, back) for u in us[::-1][:-1]),
            *((us[0], v) for v in vs[::-1][:-1]),
        ]

    def louvres(outline, low, high):
        for a, b in zip(outline, outline[1:] + outline[:1]):
            uvs = [(z / (BLADE * BLADES), row("louvre", part)) for z, part in ((low, 0.02), (low, 0.98), (high, 0.98), (high, 0.02))]
            solid.face([(*a, low), (*b, low), (*b, high), (*a, high)], "louvre", uvs)

    def foot_look(n, a, b):
        """Texture and shade of the foot's n-th piece, from a to b."""
        way = np.subtract(b, a)
        return lambda p: (((n + float((p[:2] - a) @ way / (way @ way))) / 2, base_uv(0, p[2], LOW_COURSES)[1]), CONCRETE * ground_shade(p[2]))

    around = rectangle(across)
    for n, (a, b) in enumerate(zip(around, around[1:] + around[:1])):
        upright(solid, a, b, [foot, *GROUND_ROWS, LOW_COURSES[1][0], PLANT_WALL], "tan", foot_look(n, a, b))
    louvres(around, PLANT_WALL, PLANT_TOP - cap)
    louvres(rectangle(list(spans[1])), PLANT_TOP - cap, PLANT_MIDDLE_TOP - cap)
    solid.flat(around, lambda x, y: foot, "tan", up=False)
    solid.flat(rectangle(list(spans[1])), lambda x, y: PLANT_MIDDLE_TOP - cap, "door")
    for us in (spans[0], spans[2]):
        solid.flat(rectangle(list(us)), lambda x, y: PLANT_TOP - cap, "door")
    made, p, w = [solid], TRIM_PROUD, TRIM_WIDE
    for (a, b), top in (((u0 - p, u1 + 0.02), PLANT_TOP), ((u2 - 0.02, u3 + p), PLANT_TOP), ((u1 - p, u2 + p), PLANT_MIDDLE_TOP)):
        made.append(box("plant top", (a, b), (front - p, back - 0.05), top - 0.15, top, "pale"))
    q = p - 0.005
    for u, inward, top in ((u0, 1, PLANT_TOP), (u1, 1, PLANT_MIDDLE_TOP), (u2, -1, PLANT_MIDDLE_TOP), (u3, -1, PLANT_TOP)):
        span = sorted((u - inward * q, u + inward * w))
        made.append(box("plant edge", span, (front - q, front + w), PLANT_WALL, top - 0.1, "pale"))
    return made


def build_yard():
    """The walls that stand forward on both sides of the plant block, and the platform behind the eastern ones."""
    foot, v, t = SKIRT - 0.09, YARD_V, YARD_THICK
    joint = LOW_COURSES[1][0]
    (u0, u1), (u2, u3) = YARD_WEST, YARD_EAST
    west = [(u0, v), (u1, v), (u1, YARD_BACK), (u1 - t, YARD_BACK), (u1 - t, v + t), (u0 + t, v + t), (u0 + t, YARD_WEST_END), (u0, YARD_WEST_END)]
    made = [Solid("yard wall"), Solid("yard wall")]
    for a, b in zip(west, west[1:] + west[:1]):
        upright(made[0], a, b, [foot, *GROUND_ROWS, joint, YARD_TOP], "tan", concrete(a, b, LOW_COURSES))
    made[0].flat(west, lambda x, y: YARD_TOP, "tan", shade=lambda p: CONCRETE)
    made[0].flat(west, lambda x, y: foot, "tan", up=False)

    # The eastern wall steps down where it turns north; its two heights are one closed shape.
    step, inner = (u3, v + t), (u3 - t, v + t)
    high = [step, inner, (u2 + t, v + t), (u2 + t, YARD_BACK), (u2, YARD_BACK), (u2, v), (u3, v)]
    low = [inner, step, (u3, YARD_LOW_END), (u3 - t, YARD_LOW_END)]
    tall, short = [foot, *GROUND_ROWS, joint, YARD_LOW_TOP, YARD_TOP], [foot, *GROUND_ROWS, joint, YARD_LOW_TOP]
    upright(made[1], step, inner, [YARD_LOW_TOP, YARD_TOP], "tan", concrete(step, inner, LOW_COURSES))
    for outline, rows, courses in ((high, tall, LOW_COURSES), (low, short, PLAIN_COURSES)):
        for a, b in zip(outline[1:], outline[2:] + outline[:1]):
            upright(made[1], a, b, rows, "tan", concrete(a, b, courses))
        made[1].flat(outline, lambda x, y, top=rows[-1]: top, "tan", shade=lambda p: CONCRETE)
        made[1].flat(outline, lambda x, y: foot, "tan", up=False)
    # The platform reaches a little into the walls and the block round it.
    (p0, p1), (q0, q1) = PLATFORM_U, PLATFORM_V
    return [*made, box("platform", (p0 - 0.1, p1 + 0.02), (q0 - 0.1, q1), SKIRT, PLATFORM_TOP, "pale")]


def build_deck():
    """The low deck round the shaft's foot, open on its east and west sides, and the columns there."""
    solid, foot, (floor, soffit) = Solid("low deck"), SKIRT - 0.03, DECK_OPEN_Z
    h, (south, north), (v0, v1) = DECK_HALF, DECK_V, DECK_OPEN_V
    outline = [(-h, south), (h, south), (h, v0), (h, v1), (DECK_CUT, north), (-DECK_CUT, north), (-h, v1), (-h, v0)]
    panes = [(DECK_BACK, float(v)) for v in np.linspace(DECK_GLASS, v1, DECK_PANES + 1)]
    recesses = {
        2: ([(h, v0), (DECK_BACK, v0), *panes, (h, v1)], ["tan", "tan", *["glass"] * DECK_PANES, "tan"]),
        6: ([(-h, v1), (-DECK_BACK, v1), (-DECK_BACK, v0), (-h, v0)], ["tan"] * 3),
    }
    rows = sorted({foot, *GROUND_ROWS, LOW_COURSES[1][0], floor, soffit, DECK_TOP})
    between = [z for z in rows if floor <= z <= soffit]
    for i, a in enumerate(outline):
        b = outline[(i + 1) % len(outline)]
        look = concrete(a, b, LOW_COURSES)
        if i not in recesses:
            upright(solid, a, b, rows, "tan", look)
            continue
        upright(solid, a, b, [z for z in rows if z <= floor], "dark", lambda p: (SPOTS["dark"][1], ground_shade(p[2])))
        upright(solid, a, b, [soffit, DECK_TOP], "tan", look)
        inner, kinds = recesses[i]
        for (c, d), kind in zip(pairwise(inner), kinds):
            upright(solid, c, d, between, kind, recess_look(c, d, kind))
        solid.flat(inner, lambda x, y: floor, "dark")
        solid.flat(inner, lambda x, y: soffit, "dark", up=False)
    solid.flat(outline, lambda x, y: DECK_TOP, "matt")
    solid.flat(outline, lambda x, y: foot, "tan", up=False)
    made, half = [solid], DECK_COLUMN / 2
    for way in (-1, 1):
        across = sorted((way * DECK_COLUMN_OUT, way * (DECK_COLUMN_OUT - DECK_COLUMN)))
        made += [
            box("deck column", across, (v - half, v + half), floor - 0.1, soffit + 0.1, "tan", shade=lambda *_: 0.95 * CONCRETE) for v in DECK_COLUMNS
        ]
    return made


def recess_look(a, b, kind):
    """Texture and shade of a wall inside the deck's open sides: darker toward the ceiling (look guide, section 6)."""
    floor, soffit = DECK_OPEN_Z
    if kind == "glass":
        return lambda p: (pane_uv("back", abs(p[1] - a[1]) / abs(b[1] - a[1]), (p[2] - floor) / (soffit - floor)), 1.0)
    wall = concrete(a, b, LOW_COURSES)
    return lambda p: (wall(p)[0], CONCRETE * float(np.interp(p[2], (floor, soffit), (0.9, 0.75))))


# ================================================================ textures and materials
def soft_noise(size, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways."""
    waves = np.fft.fftfreq(size) * size
    fall = np.exp(-(waves[:, None] ** 2 + waves[None, :] ** 2) / (2 * (size / reach) ** 2))
    fall[:3, :3] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def draw_concrete():
    """One tile, 3.4 by 3.64 m: two upright joints and one level one. And the piece of wall with the strong line."""
    face = to_linear(rgb(TAN)) / CONCRETE
    mottle = 1 + 0.018 * soft_noise(TILE, 60)[:, :, None]
    plain = to_srgb(np.minimum(face * mottle, 1))
    (upright_tone, upright_wide), (level_tone, level_wide) = UPRIGHT_JOINT, LEVEL_JOINT
    half = upright_wide / 2 * TILE / TILE_WIDE
    stile = np.max([line(TILE, TILE * k / 2, half - 1, 2) for k in range(2)], axis=0)[None, :] * np.ones((TILE, 1))
    joint = line(TILE, 0, level_wide / 2 * TILE / JOINT_EVERY - 1, 2)[:, None] * np.ones((1, TILE))
    tile = blend(blend(plain, plain.mean((0, 1)) * level_tone, joint), plain.mean((0, 1)) * upright_tone, stile)
    bump = textures.normal_map(-0.004 * np.maximum(stile, joint), TILE_WIDE, JOINT_EVERY)

    low, high = STRIPS["band"]
    rows = np.arange(high - low) - (high - low) / 2 + 0.5
    strong = np.clip(STRONG_WIDE / 2 * TILE / JOINT_EVERY + 1 - np.abs(rows), 0, 1)[:, None] * np.ones((1, TILE))
    pick = np.floor(rows).astype(int) % TILE
    band = blend(plain[pick], plain.mean((0, 1)) * upright_tone, stile[pick])
    band = blend(band, to_srgb(to_linear(rgb(STRONG)) / CONCRETE), strong)
    band_bump = textures.normal_map(-0.004 * np.maximum(stile[pick], strong), TILE_WIDE, JOINT_EVERY * (high - low) / TILE)
    return tile, bump, band, band_bump


def draw_sheet(band, band_bump):
    """The sheet of strips, as colour, relief and night glow."""
    colour, glow = blank(SHEET_WIDTH, SHEET_HEIGHT, rgb(DARK)), np.zeros((SHEET_HEIGHT, SHEET_WIDTH, 3))
    bump = blank(SHEET_WIDTH, SHEET_HEIGHT, (0.5, 0.5, 1.0))
    part = {name: slice(*rows) for name, rows in STRIPS.items()}
    size = {name: high - low for name, (low, high) in STRIPS.items()}
    for name, paint in (("panes", BASE_GLASS), ("dark", DARK), ("ribs", METAL), ("metal", METAL), ("grey", GREY), ("door", LOUVRE), ("pale", PALE)):
        colour[part[name]] = rgb(paint)
    colour[part["band"]], bump[part["band"]] = band, band_bump

    # Fascia: an upright rib every 0.6 m, counted from half a rib beside a side's middle.
    ribs = np.max([line(SHEET_WIDTH, SHEET_WIDTH * (k + 0.5) / RIBS, 4, 5) for k in range(RIBS)], axis=0)[None, :] * np.ones((size["ribs"], 1))
    bump[part["ribs"]] = textures.normal_map(0.02 * ribs, RIB * RIBS, RIB * RIBS * size["ribs"] / SHEET_WIDTH)

    # Louvres: the blades lean out towards their foot; each panel has a pale upright at both ends.
    phase = (np.arange(SHEET_WIDTH) + 0.5) * BLADES / SHEET_WIDTH % 1
    lean = 0.02 * np.where(phase < 0.6, 1 - phase / 0.6, 0)[None, :] * np.ones((size["louvre"], 1))
    bump[part["louvre"]] = textures.normal_map(lean, BLADE * BLADES, BLADE * BLADES * size["louvre"] / SHEET_WIDTH)
    colour[part["louvre"]] = rgb(LOUVRE)
    ends = np.minimum(np.arange(size["louvre"]), np.arange(size["louvre"])[::-1]) < 6
    colour[part["louvre"]][ends] = rgb("#A9ACAE")
    bump[part["louvre"]][ends] = (0.5, 0.5, 1.0)

    # Gutters take the colour of the strips beside them, half to each.
    order = sorted(STRIPS.values())
    colour[: order[0][0]], colour[order[-1][1] :] = colour[order[0][0]], colour[order[-1][1] - 1]
    for (_, below), (above, _) in pairwise(order):
        middle = (below + above) // 2
        for sheet in (colour, bump):
            sheet[below:middle], sheet[middle:above] = sheet[below - 1], sheet[above]
    draw_panes(colour, glow)
    return colour, bump, to_srgb(glow)


def draw_panes(colour, glow):
    """One tile for each kind of pane, with half its pale bars, and its light at night. The cab's has the look guide's ramp."""
    for name, (left, foot, wide, high) in PANES.items():
        face, light = np.tile(rgb(BASE_GLASS), (high, wide, 1)), np.zeros((high, wide, 3))
        frame = np.ones((high, wide), bool)
        edge, side = (0, BAR_HALF // 2) if name == "back" else (BAR_HALF, BAR_HALF)
        frame[edge : high - edge, side : wide - side] = False
        if name == "cab":
            up = np.linspace(0, 1, high)[:, None, None] * np.ones((1, wide, 1))
            face = rgb(CAB_SILL_COLOUR) * (1 - up) + rgb(CAB_HEAD_COLOUR) * up
            light = np.array(CAB_GLOW[0]) * (1 - up) + np.array(CAB_GLOW[1]) * up
        else:
            face[frame] = rgb(BAR)
        if name == "lit":
            light[~frame] = PANE_LIGHT
        pad = GUTTER - 2
        spot = (slice(foot - pad, foot + high + pad), slice(left - pad, left + wide + pad))
        colour[spot] = np.pad(face, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
        glow[spot] = np.pad(light, ((pad, pad), (pad, pad), (0, 0)), mode="edge")


def make_materials():
    tile, tile_bump, band, band_bump = draw_concrete()
    sheet, sheet_bump, glow = draw_sheet(band, band_bump)
    tile, tile_bump = textures.image("concrete_colour", tile), textures.image("concrete_normal", tile_bump, data=True)
    sheet, sheet_bump = textures.image("trim_colour", sheet), textures.image("trim_normal", sheet_bump, data=True)
    glow = textures.image("trim_glow", glow)
    make = textures.material
    return {
        "tan": make("tan_concrete", roughness=0.85, base=tile, normal=tile_bump),
        "matt": make("matt_top", MATT, roughness=0.90),
        "metal": make("cab_metal", roughness=0.75, base=sheet, normal=sheet_bump),
        "corner": make("corner_panel", CORNER, roughness=0.75),
        "cab": make("cab_glass", roughness=0.10, base=sheet, glow_image=glow, reflection=2.0),
        "glass": make("base_glass", roughness=0.15, base=sheet, glow_image=glow, reflection=5.5),
        "radome": make("radome_white", WHITE, roughness=0.60),
        "louvre": make("louvre_grey", roughness=0.60, base=sheet, normal=sheet_bump),
        # The strips of wall with a strong line are concrete drawn on the sheet: same roughness and reflection.
        "pale": make("pale_trim", roughness=0.85, base=sheet, normal=sheet_bump),
        "dark": make("dark_gap", roughness=0.90, base=sheet, normal=sheet_bump),
        # The app finds the red lamps by this name.
        "lamp": make("obstruction_light", "#5A1512", roughness=0.50, glow=(1.0, 0.05, 0.02)),
    }


def build():
    shell = Solid("tower shell")
    build_shaft(shell)
    build_collar(shell)
    build_cab(shell)
    solids = [shell, *build_balconies(), *build_mullions(), build_ceiling(), *build_rooftop()]
    solids += [build_block(), *build_roof_gear(), *build_plant(), *build_yard(), *build_deck()]
    counts = {}
    for solid in solids:
        settle(solid)
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    for name, count in counts.items():
        print("PART", name, count, "triangles")
    return to_object("kden_tower", solids, make_materials())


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


def lightness(linear):
    """L* of a linear colour."""
    y = float(np.asarray(linear) @ (0.2126, 0.7152, 0.0722))
    return 116 * y ** (1 / 3) - 16 if y > 0.008856 else 903.3 * y


def measure_box(report, model):
    points = model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    for name, value, target in (
        ("west", low[0], -13.1),
        ("east", high[0], 12.7),
        ("south", low[1], -40.5),
        ("north", high[1], 11.6),
        ("top", high[2], 102.2),
    ):
        report.size(f"bounding box, {name}", value, target)
    report.near("bounding box, foot", low[2], -3.05, 0.05)


def measure_outline(report, model, probe):
    """Shaft, flare and collar, by rays from outside. Rays run a little beside the joints and edges."""
    aside = 0.4

    def away(bearing, z, start=30.0):
        """How far from the axis the wall stands on a bearing."""
        turn = math.radians(AXIS - bearing)
        out, beside = np.array([math.cos(turn), math.sin(turn), 0]), np.array([-math.sin(turn), math.cos(turn), 0])
        hit = probe.hit(start * out + aside * beside + [0, 0, z], -out)
        return float(hit[0] @ out), hit[1]

    for z in (20, 45, 70):
        for name, one, other, target in (
            ("east-west", 90, 270, 10.26),
            ("north-south", 0, 180, 10.26),
            ("one diagonal", 45, 225, 13.19),
            ("other diagonal", 135, 315, 13.19),
        ):
            report.size(f"shaft at {z} m, {name}", away(one, z)[0] + away(other, z)[0], target)
    for z, target in ((78, 5.75), (81, 6.8), (84, 8.55)):
        for bearing in (0, 90, 180, 270):
            report.size(f"flare at {z} m, bearing {bearing}", away(bearing, z)[0], target)
    for z, target, name in ((89.1, 9.4, "slope's foot"), (88.2, 9.35, "fascia's foot"), (91.5, 6.0, "top edge")):
        ring = model.corners.reshape(-1, 3)
        ring = ring[np.abs(ring[:, 2] - z) < 1e-3]
        for axis in (0, 1):
            report.size(f"skirt, {name} at {z} m, along {'uv'[axis]}", (ring[:, axis].max() - ring[:, axis].min()) / 2, target)
    for z, bearing, wanted in ((87.0, 135, "corner_panel"), (87.0, 45, "corner_panel"), (87.0, 225, "corner_panel"), (87.0, 315, "corner_panel")):
        found = away(bearing, z, 20)[1]
        report.near(f"ray at {z} m toward the axis on bearing {bearing} finds {found}, wanted {wanted}", int(found == wanted), 1, 0)
    point, found, _ = probe.hit((0.2, -20, 87), (0, 1, 0))
    report.near(f"recess, ray north at 87 m finds {found}, wanted base_glass", int(found == "base_glass"), 1, 0)
    report.near("recess, back wall at v", point[1], -7.55, 0.25)


def measure_heights(report, probe):
    down = lambda u, v, start=110.0: probe.hit((u, v, start), (0, 0, -1))
    for name, (u, v), target in (
        ("skirt's top edge", (0.4, 5.95), 91.5), ("walkway", (0.4, 5.5), 91.35), ("cab rim", (0.4, 5.8), 96.9), ("cab roof deck", (0.4, 4.5), 95.9), ("penthouse roof", (0.4, 3.2), 98.65),
        ("radome crown", (0.05, 0.03), 101.6), ("balcony floor", (0.4, 8.2), 85.5),
    ):  # fmt: skip
        start = 110.0 if target > 95 else target + 0.5
        report.size(name, down(u, v, start)[0][2], target)
    for name, (u, v), target in (
        ("base parapet", (-12.65, -20), 13.0), ("base roof", (3, -20), 12.25), ("plant block", (6, -35), 5.6), ("plant block, middle", (1, -35), 7.0),
        ("low deck", (8, 0), 3.9), ("low deck, north", (0, 11), 3.9),
    ):  # fmt: skip
        report.size(name, down(u, v, 60)[0][2], target)
    for name, (u, v), target in (
        ("yard wall, west front", (-10, -40.35), 3.4),
        ("yard wall, west return", (-6.7, -39), 3.4),
        ("yard wall, short return", (-12.95, -39.7), 3.4),
        ("yard wall, east front", (9, -40.35), 3.4),
        ("yard wall, east return", (7.1, -39), 3.4),
        ("yard wall, low", (11.75, -35), 1.6),
        ("platform", (9, -37), 2.15),
        ("roof box", (-3.3, -10.4), 13.15),
        ("sloping unit's box", (1.3, -25.7), 14.15),
        ("sloping unit's top", (1.75, -25.7), 13.45),
        *((f"hatch at {u}, {v}, top", (u + 0.02, v + 0.01), 12.9) for u in (-7.7, 8.2) for v in (-15.2, -27.6)),
        *((f"hatch at {u}, {v}, kerb", (u + 0.85, v + 0.2), 12.5) for u in (-7.7, 8.2) for v in (-15.2, -27.6)),
    ):
        report.near(name, down(u, v, 60)[0][2], target, 0.05)
    for name, u, v in (("the plant block", 0, -39.5), ("the west side", -10, -36)):
        report.near(f"faces met by a ray straight down in front of {name}, u {u}, v {v}", int(down(u, v, 60) is not None), 0, 0)


def measure_radome(report, model, probe):
    """Neck and bowl, by rays toward the axis just beside a corner of the round, and the closed ring between them."""
    turn = math.radians(7.0)
    out = np.array([math.cos(turn), math.sin(turn), 0])
    for z, target, wanted in (
        (98.9, 2.0, "cab_metal"),
        (99.45, 2.0, "cab_metal"),
        (99.52, 2.11, "radome_white"),
        (99.7, 2.23, "radome_white"),
        (100.0, 2.48, "radome_white"),
        (100.3, 2.64, "radome_white"),
        (100.7, 2.80, "radome_white"),
        (100.99, 2.85, "radome_white"),
    ):
        point, found, _ = probe.hit(10 * out + [0, 0, z], -out)
        report.near(f"radome radius at {z} m", np.hypot(*point[:2]), target, 0.02)
        report.near(f"radome at {z} m is {found}, wanted {wanted}", int(found == wanted), 1, 0)
    white = model.corners[model.material == model.material_named("radome_white")].reshape(-1, 3)
    ring = white[np.abs(white[:, 2] - 99.5) < 1e-3]
    reach = np.hypot(ring[:, 0], ring[:, 1])
    report.near("ring under the bowl, inner radius at 99.5 m", reach.min(), 2.0, 0.005)
    report.near("bowl's foot, outer radius at 99.5 m", reach.max(), 2.1, 0.005)


def measure_frames(report, probe):
    """The antenna frames: rays from outside, above and below, at parts that hang free."""
    for way, side in ((1, "east"), (-1, "west")):
        across = lambda z, way=way: abs(probe.hit((way * 30, 0.01, z), (-way, 0, 0))[0][0])
        level = lambda u, z, up, way=way: probe.hit((way * u, 0.01, z), (0, 0, up))[0][2]
        for name, value, target in (
            ("mast's outer face at 86.3 m", across(86.3), 10.95),
            ("mast's top", level(10.9, 95, -1), 87.9),
            ("mast's foot", level(10.9, 80, 1), 84.1),
            ("dipoles' outer face at 85.6 m", across(85.6), 11.63),
            ("dipoles' outer face at 87.5 m", across(87.5), 11.63),
            ("upper dipole's top", level(11.6, 95, -1), 87.8),
            ("upper dipole's foot", level(11.6, 86.3, 1), 86.7),
            ("lower dipole's top", level(11.6, 86.3, -1), 86.0),
            ("lower dipole's foot", level(11.6, 80, 1), 85.0),
            ("upper boom's middle", level(10.2, 95, -1) - 0.04, 87.05),
            ("lower boom's middle", level(10.2, 80, 1) + 0.04, 86.55),
            ("upper arm's middle", level(11.3, 95, -1) - 0.03, 87.2),
            ("lower arm's middle", level(11.3, 80, 1) + 0.03, 85.4),
        ):
            report.near(f"antenna frame, {side}, {name}", value, target, 0.02)


def measure_base(report, probe, look):
    """What the base's walls and the roof box are made of, the deck's open sides, and where the level joints of the south wall lie."""
    for name, start, way, wanted, target in (
        ("plant block, front at 2.9 m", (-5, -60, 2.9), (0, 1, 0), "tan_concrete", 38.0),
        ("plant block, middle at 1.2 m", (1, -60, 1.2), (0, 1, 0), "tan_concrete", 38.0),
        ("plant block, front at 3.1 m", (-5, -60, 3.1), (0, 1, 0), "louvre_grey", 38.0),
        ("plant block, west at 2.9 m", (-30, -34, 2.9), (1, 0, 0), "tan_concrete", 6.9),
        ("plant block, west at 3.1 m", (-30, -34, 3.1), (1, 0, 0), "louvre_grey", 6.9),
        ("plant block, east at 2.9 m", (30, -34, 2.9), (-1, 0, 0), "tan_concrete", 7.3),
        ("plant block, east at 3.1 m", (30, -34, 3.1), (-1, 0, 0), "louvre_grey", 7.3),
        ("platform's east face at 1.9 m", (30, -37, 1.9), (-1, 0, 0), "pale_trim", 11.62),
        ("deck, east edge at 3.5 m", (30, -6, 3.5), (-1, 0, 0), "tan_concrete", 9.6),
        ("deck, west edge at 3.5 m", (-30, -6, 3.5), (1, 0, 0), "tan_concrete", 9.6),
        ("deck, east back wall at v -6", (30, -6, 1.7), (-1, 0, 0), "tan_concrete", 7.2),
        ("deck, east back wall at v 1", (30, 1, 1.7), (-1, 0, 0), "base_glass", 7.2),
        ("deck, west back wall at v 1", (-30, 1, 1.7), (1, 0, 0), "tan_concrete", 7.2),
        ("deck, south wall", (9, -8.1, 1.7), (0, 1, 0), "tan_concrete", 8.0),
        *((f"deck column at {way * 9.5}, {v}", (way * 30, v, 1.7), (-way, 0, 0), "tan_concrete", 9.5) for way in (1, -1) for v in (-3.8, 2.2, 4.7)),
        *((f"deck floor, side {way}", (way * 8.4, -6, 1.7), (0, 0, -1), "dark_gap", 0.3) for way in (1, -1)),
        *((f"deck ceiling, side {way}", (way * 8.4, -6, 1.7), (0, 0, 1), "dark_gap", 3.0) for way in (1, -1)),
        *((f"deck floor's front, side {way}", (way * 30, -6, 0.1), (-way, 0, 0), "dark_gap", 9.6) for way in (1, -1)),
        ("roof box, south face", (-3.3, -13, 12.8), (0, 1, 0), "cab_metal", 11.4),
        ("roof box, north face", (-3.3, -8.7, 12.8), (0, -1, 0), "cab_metal", 9.4),
        ("roof box, east face", (0, -10.4, 12.8), (-1, 0, 0), "cab_metal", 2.3),
        ("roof box, west face", (-6, -10.4, 12.8), (1, 0, 0), "cab_metal", 4.3),
        ("roof box, top", (-3.3, -10.4, 20), (0, 0, -1), "pale_trim", 13.15),
    ):
        point, found, _ = probe.hit(start, way)
        report.near(f"{name} is {found}, wanted {wanted}", int(found == wanted), 1, 0)
        report.near(f"{name}: place", abs(point[int(np.argmax(np.abs(way)))]), target, 0.02)
    heights = np.arange(0.35, 9.2, 0.002)
    hits = [probe.hit((12.3, -60, z), (0, 1, 0)) for z in heights]
    tones = np.array([to_srgb(look.base(h[2], h[0])).mean() / ground_shade(z) for h, z in zip(hits, heights)])
    dark = heights[tones < 0.955 * np.median(tones)]
    joints = [float(g.mean()) for g in np.split(dark, np.flatnonzero(np.diff(dark) > 0.05) + 1)]
    report.near(f"level joints on the south wall: {[round(j, 2) for j in joints]}", len(joints), 5, 0)
    for found, target in zip(joints, (1.50, 3.31, 5.52, 6.78, 8.02)):
        report.near(f"level joint at {target} m", found, target, 0.02)


def measure_plant_joints(report, probe, look):
    """The upright joints of the plant block's foot, each under a division of the louvres (review)."""
    south, sides, z = (-6.9, -5.575, -4.25, -2.925, -1.6, -0.36, 0.88, 2.12, 3.36, 4.6, 5.95, 7.3), (-38.0, -36.7, -35.4, -34.1, -32.8), 2.6
    # Rays start 1 cm in front of the wall, past the yard's walls that meet it.
    for name, places, end, start, way in (
        ("south", south, 7.3, lambda s: (s, -38.01, z), (0, 1, 0)),
        ("east", sides, -31.7, lambda s: (7.31, s, z), (-1, 0, 0)),
        ("west", sides, -31.7, lambda s: (-6.91, s, z), (1, 0, 0)),
    ):
        along = np.arange(places[0] + 0.002, end, 0.004)
        hits = [probe.hit(start(s), way) for s in along]
        tones = np.array([to_srgb(look.base(h[2], h[0])).mean() for h in hits])
        dark = along[tones < 0.94 * np.median(tones)]
        joints = [float(g.mean()) for g in np.split(dark, np.flatnonzero(np.diff(dark) > 0.05) + 1)]
        report.near(f"upright joints on the plant block's {name} face: {[round(j, 2) for j in joints]}", len(joints), len(places), 0)
        for found, target in zip(joints, places):
            report.near(f"plant block, {name} face, upright joint at {target} m", found, target, 0.02)


def measure_cab(report, model, probe):
    """The glass, its panes and bars, and the seam at the sill."""
    glass = model.corners[model.material == model.material_named("cab_glass")].reshape(-1, 3)
    for z, target in ((GLASS_HEAD[0], 5.47), (GLASS_SILL[0], 5.04)):
        rows = glass[np.abs(glass[:, 2] - z) < 0.001]
        for way in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            report.near(f"cab glass at {z} m, side facing {way}", (rows[:, :2] @ np.array(way)).max(), target, 0.05)
    z, a, c = between(GLASS_SILL, GLASS_HEAD, 93.4)
    panes = bars = whole = 0
    for i in range(8):
        half = c if i % 2 == 0 else (a - c) / math.sqrt(2)
        out = normalised(on_side(i, a, c, 0, 0))
        for s in (-2.1, 0.0, 2.1) if i % 2 == 0 else (0.0,):
            panes += probe.hit(on_side(i, a, c, s, z) + 3 * out, -out)[1] == "cab_glass"
        for s in (-half, -MULLION_AT, MULLION_AT) if i % 2 == 0 else (-half,):
            p = on_side(i, a, c, s, z) + 0.02 * normalised(on_side(i, a, c, half, 0) - on_side(i, a, c, 0, 0))
            bars += probe.hit(p + 3 * out, -out)[1] == "dark_gap"
            # Seen from the eye, the bar runs on from the glass head to the ceiling with no sky between.
            along = normalised(on_side(i, a, c, half, 0) - on_side(i, a, c, 0, 0))
            line_up = lean_in(i, None if s == -half else s)
            foot = on_side(i, a, c, s, z)
            head = level(GLASS_HEAD)[i] if s == -half else on_side(i, *GLASS_HEAD[1:], s, GLASS_HEAD[0])
            aims = [p + t * (q - p) + 0.02 * along for p, q in ((foot, head), line_up) for t in np.linspace(0, 1, 8)]
            whole += all(hit and hit[1] == "dark_gap" for hit in (probe.hit((0, 0, EYE), p - [0, 0, EYE], 8) for p in aims))
    report.near("cab panes", int(panes), 16, 0)
    report.near("cab bars", int(bars), 16, 0)
    report.near("cab bars that reach the ceiling, seen from the eye", int(whole), 16, 0)
    edges = {}
    for t in np.flatnonzero(np.isin(model.material, [model.material_named(n) for n in ("cab_metal", "cab_glass")])):
        p = model.corners[t]
        for q, r in ((p[0], p[1]), (p[1], p[2]), (p[2], p[0])):
            if max(abs(q[2] - GLASS_SILL[0]), abs(r[2] - GLASS_SILL[0])) < 1e-3:
                edges.setdefault(tuple(sorted((tuple(q.round(3)), tuple(r.round(3))))), set()).add(int(model.material[t]))
    report.near("edges shared by foot and glass at the sill", sum(len(m) == 2 for m in edges.values()), 8, 0)
    report.near("edges at the sill with only one of them", sum(len(m) != 2 for m in edges.values()), 0, 0)


def measure_view(report, model, probe):
    """What the controller sees. Turns are taken every 2 degrees, heights every degree."""

    def met(eye, first, last, reach, allowed):
        found = {}
        for turn in np.arange(0.3, 360, 2):
            for rise in np.arange(first, last + 0.1, 1):
                a, b = math.radians(turn), math.radians(rise)
                hit = probe.hit((0, 0, eye), (math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)), reach)
                if hit and not allowed(hit):
                    found.setdefault(f"{hit[1]} {int(rise)}", []).append(round(float(turn)))
        return found

    bar = lambda hit: hit[1] == "dark_gap" and np.hypot(*hit[0][:2]) < 6.7 and hit[0][2] < CEILING + 0.1
    edge = lambda hit: hit[1] == "matt_top" and 91.3 < hit[0][2] < 91.51
    for eye, first, last, reach, allowed, what in (
        (EYE, -5, 15, 15, bar, "a mullion"), (91.8, 0, 15, 15, bar, "a mullion"), (93.8, 0, 7, 15, bar, "a mullion"),
        (EYE, -25, -7, 15, lambda hit: bar(hit) or edge(hit), "a mullion, the skirt's edge or the walkway"),
        (EYE_UNFLATTENED, -15, 15, 8, lambda hit: False, "nothing"),
    ):  # fmt: skip
        found = met(eye, first, last, reach, allowed)
        report.near(
            f"rays from {eye} m, {first} to {last} degrees, within {reach} m, that meet anything but {what}", sum(map(len, found.values())), 0, 0
        )
        if found:
            report.note(f"what they meet from {eye} m: material and degrees up, with turns", {k: v[:6] for k, v in found.items()})
    p = model.corners
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    radius = np.hypot(p[:, :, 0], p[:, :, 1])
    near = (p[:, :, 2].max(1) > 84) & (p[:, :, 2].min(1) < 95) & (radius.min(1) < 8)
    apart = model.material == model.material_named("matt_top")
    apart |= (model.material == model.material_named("dark_gap")) & (radius.max(1) < 6.7) & (p[:, :, 2].min(1) > GLASS_SILL[0] - 1e-3)
    front = np.einsum("ij,ij->i", normal, np.array([0, 0, EYE]) - p[:, 0]) > 1e-6
    report.near(
        "faces turned to the eye within 8 m, 84 to 95 m, walkway, skirt edge, balcony and mullions apart", int((near & front & ~apart).sum()), 0, 0
    )


def measure_lamps(report, model):
    lamps = [p for p in measure.shells(model) if model.material[p["triangles"][0]] == model.material_named("obstruction_light")]
    report.near("red lamps", len(lamps), 8, 0)
    for lamp in lamps:
        body = model.corners[lamp["triangles"]].reshape(-1, 3)
        report.near("a lamp's height", (body[:, 2].min() + body[:, 2].max()) / 2, LAMP_Z, 0.01)
        report.near("a lamp's size", np.ptp(body[:, 2]), LAMP_SIZE, 0.02)


def measure_night(report, model, probe, look):
    """The light of cab and base panes, how many are lit, and what else glows."""
    for z, target in ((92.23, CAB_GLOW[0]), (94.57, CAB_GLOW[1])):
        point, _, triangle = probe.hit((20, 0.3, z), (-1, 0, 0))
        report.near(
            f"cab glass at night at {z} m, farthest channel from the table, parts", np.abs(look.glow(triangle, point) / target - 1).max(), 0, 0.03
        )
    lit = total = 0
    worst, frames = 0.0, 0.0
    for k, side in enumerate(SIDES):
        a, b = np.array(block_corner(k), float), np.array(block_corner(k + 1), float)
        way = normalised(b - a)
        out = np.array([way[1], -way[0], 0])
        edges, split = bays(side)
        ends = sorted({*edges, *((p + q) / 2 for (p, q), two in zip(pairwise(edges), split) if two)})
        for s, e in pairwise(ends):
            for z in (9.9, 11.0, 12.2):
                hit = probe.hit(np.array([*(a + (s + e) / 2 * way), z]) + out, -out)
                light = look.glow(hit[2], hit[0])
                if z < 10:
                    total, lit = total + 1, lit + (light.max() > 0.1)
                if light.max() > 0.1:
                    worst = max(worst, np.abs(light / PANE_LIGHT - 1).max(), float(z > 10))
            hit = probe.hit(np.array([*(a + (s + 0.02) * way), 9.9]) + out, -out)
            frames = max(frames, look.glow(hit[2], hit[0]).max())
    report.near("lit base panes, farthest channel from the table, parts", worst, 0, 0.03)
    report.near("light of the bars between base panes", frames, 0, 0.001)
    report.near("share of the lowest row's panes lit", lit / total, 0.25, 0.02)
    report.note("panes in the lowest row, and lit ones", [total, int(lit)])
    glowing = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"materials that give light by factor: {glowing}", int(glowing == ["obstruction_light"]), 1, 0)
    report.near("mullions that give light", int("emissiveTexture" in model.materials[model.material_named("dark_gap")]), 0, 0)


def measure_colour(report, probe, look):
    """The concrete as it stands in the file: its middle tone, the spread between panels, the pale mark."""
    tones = {}
    for n in range(19):
        for side in range(0, 8, 2):
            for s in (-2.6, -0.85, 0.85, 2.6):
                z = JOINT_TOP - JOINT_EVERY * (n + 0.35)
                out = normalised(on_side(side, *SHAFT, 0, 0))
                hit = probe.hit(on_side(side, *SHAFT, s, z) + 5 * out, -out)
                if hit[1] == "tan_concrete" and z > 14:
                    tones[n, side, s] = look.base(hit[2], hit[0])
    middle = to_srgb(np.median(list(tones.values()), axis=0))
    report.at_most("shaft's median base colour, farthest channel from #D0C0B3, of 255", np.abs(middle - rgb(TAN)).max() * 255, 3)
    light = [lightness(t) for t in tones.values()]
    report.at_most("spread between shaft panels, L*, with the concrete's mottling", max(light) - min(light), 3.2)
    paint = lambda s, z: look.base(*reversed(probe.hit((s, -20, z), (0, 1, 0))[::2]))
    # Each line beside the wall on the same face, against the same two paints side by side.
    for name, line_at, wall_at, tone in (
        ("upright joint", (1.69, 40.0), (1.4, 40.0), 0.88 * rgb("#D0C0B3")),
        ("strong line", (0.85, 36.7), (0.85, 36.9), rgb("#A99F94")),
    ):
        drop = lightness(paint(*wall_at)) - lightness(paint(*line_at))
        report.near(f"{name}, L* under its wall in the file", drop, lightness(to_linear(rgb("#D0C0B3"))) - lightness(to_linear(tone)), 1.5)
    mark, wall = (probe.hit((u, -20, 79.0), (0, 1, 0)) for u in (0.4, 0.9))
    report.near("pale mark over its wall, L*", lightness(look.base(mark[2], mark[0])) - lightness(look.base(wall[2], wall[0])), 3, 0.8)


def measure_materials(report, model):
    named = {m["name"]: m for m in model.materials}
    for name, roughness, reflection in (
        ("tan_concrete", 0.85, 1), ("matt_top", 0.90, 1), ("cab_metal", 0.75, 1), ("corner_panel", 0.75, 1), ("cab_glass", 0.10, 2), ("base_glass", 0.15, 5.5),
        ("radome_white", 0.60, 1), ("louvre_grey", 0.60, 1), ("pale_trim", 0.85, 1), ("dark_gap", 0.90, 1), ("obstruction_light", 0.50, 1),
    ):  # fmt: skip
        paint = named[name]["pbrMetallicRoughness"]
        specular = named[name].get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), roughness, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], reflection, 0.01)


def measure_tower(path, out):
    model = glb.Glb(path)
    report, probe, look = measure.Report(), measure.Probe(model), Look(model)
    measure.standard(report, model, 60_000, images=5, materials=11)
    measure_box(report, model)
    measure_outline(report, model, probe)
    measure_heights(report, probe)
    measure_radome(report, model, probe)
    measure_frames(report, probe)
    measure_base(report, probe, look)
    measure_plant_joints(report, probe, look)
    measure_cab(report, model, probe)
    measure_view(report, model, probe)
    measure_lamps(report, model)
    measure_night(report, model, probe, look)
    measure_colour(report, probe, look)
    measure_materials(report, model)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, MORNING, WEST = (bearing(180), 50), (bearing(130), 40), (bearing(225), 25)
VIEWS = {
    "1_south": {**views.photo((7.5, -362.5, 44.5), 90.13, 1.99, -0.22, 1770 * 2, (2048, 1366)), "overcast": True},
    "1_south_close": {**views.photo((7.5, -362.5, 44.5), 90.13, 1.99, -0.22, 1770 * 4, (4096, 2732), (1480, 1920, 2360, 2732)), "overcast": True},
    "2_south_sharp": {**views.photo((3.3, -365.27, 47.34), 90.50, -1.41, -0.19, 3294, (3755, 2816), (1600, 780, 2150, 1860)), "light": WEST},
    "3_top": {**views.photo((110.86, -405.92, 5.33), 105.45, 11.04, 1.27, 8930, (1024, 768)), "light": WEST},
    "4_south_east": {**views.photo((117.0, -123.7, 3.7), 136.72, 14.35, 0.72, 1640, (560, 1023)), "overcast": True},
    "5_below": {"at": (160, 60, 2), "target": (0, 0, 85), "view": 40, "size": (1200, 1200), "light": (bearing(165), 62)},
    "6_dusk": {"at": (125, 260, 3), "target": (0, 0, 50), "view": 30, "size": (1100, 1100), "night": True},
    "7_plan": {"eye": (0, -14, 300), "yaw": 90, "pitch": -90, "flat": 80, "size": (1200, 1200), "light": NOON},
    "9_across_180": {"at": (180, 3000, 10), "target": (0, 0, 45), "view": 3, "size": (1000, 1000), "silhouette": True},
    "9_across_090": {"at": (90, 3000, 10), "target": (0, 0, 45), "view": 3, "size": (1000, 1000), "silhouette": True},
    "10_cab": {"at": (150, 32, 96), "target": (0, 0, 95), "view": 34, "size": (1400, 1000), "light": MORNING},
    "11_collar": {"at": (155, 30, 84), "target": (0, 0, 87.5), "view": 48, "size": (1400, 1000), "light": MORNING},
    "12_frames": {"at": (100, 30, 90), "target": (0, 0, 88), "view": 50, "size": (1400, 1000), "light": MORNING},
    "13_base_south": {"at": (165, 75, 24), "target": (0, -24, 6), "view": 42, "size": (1400, 1000), "light": MORNING},
    "14_base_east": {"at": (100, 60, 8), "target": (0, -18, 7), "view": 45, "size": (1400, 1000), "light": MORNING},
    "15_base_north_west": {"at": (290, 60, 30), "target": (0, -8, 6), "view": 50, "size": (1400, 1000), "light": (bearing(260), 35)},
    "12_frame_close": {"eye": (17, -13, 90.5), "yaw": 114, "pitch": -12, "view": 30, "size": (1400, 1000), "light": MORNING},
    "10_radome_close": {"at": (165, 14, 97), "target": (0, 0, 100), "view": 36, "size": (1400, 1000), "light": MORNING},
    "17_deck_east": {"at": (93, 27, 4), "target": (7, -1, 2), "view": 50, "size": (1400, 1000), "light": MORNING},
    "18_yard_east": {"eye": (24, -52, 9), "yaw": 131, "pitch": -19, "view": 40, "size": (1400, 1000), "light": MORNING},
    "18_yard_west": {"eye": (-25, -53, 9), "yaw": 52, "pitch": -18, "view": 40, "size": (1400, 1000), "light": MORNING},
    "19_base_roof": {"at": (160, 62, 34), "target": (0, -21, 12.5), "view": 28, "size": (1400, 1000), "light": MORNING},
    "16_shaft": {"at": (150, 30, 40), "target": (0, 0, 40), "view": 50, "size": (1200, 1000), "light": MORNING},
}
for name in ("1_south", "3_top", "4_south_east", "7_plan"):
    VIEWS[f"0_outline_{name}"] = {**VIEWS[name], "silhouette": True, "overcast": False}
for name, eye in (("day", EYE), ("night", EYE), ("91.8", 91.8), ("93.8", 93.8), ("89.1", EYE_UNFLATTENED)):
    for i in range(6):
        VIEWS[f"8_from_cab_{name}_{60 * i:03d}"] = {
            "eye": (0, 0, eye), "yaw": bearing(60 * i), "pitch": -2, "view": 62, "size": (960, 720), "light": NOON, "night": name == "night",
        }  # fmt: skip

# Concourse C, which the app keeps: outline in u and v, and height (dossier, "OpenStreetMap"; the lidar's 12.7 m).
CONCOURSE = ([(-90, 11.7), (90, 11.7), (90, 45), (-90, 45)], 12.7)


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    views.settings()
    beside = views.block("concourse", *CONCOURSE)
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        beside.hide_render = land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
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
    report = measure_tower(path, out / "tower_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KDEN", "KDEN", path, ENTRY, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
