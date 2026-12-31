"""KSMF control tower: the slim five-sided concrete shaft with its two faded red bands, the base building and its earth bank.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/ksmf/tower.py -- --out .tmp/scenery/ksmf

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together: shaft, walkway deck, set-back wall, bands, glass and roof deck are one closed shape. Nothing in
it caps it inside, so the controller looks out through the backs of its walls. The base building with its recess, piers
and front beam is a second one, with a hole for the shaft. The earth bank is a third, round three sides of it. Bars,
ceiling, rails, beams, whips, lamps, blocks and stairs are closed shapes of their own. The GLB is then read back from
disk and measured.

Images: shaft_concrete alone uses a tile that wraps both ways: half a side of the shaft by one course, with the level
joint at its foot and the upright one at its edge. bank_earth has a tile of its own. Everything else with a drawing
reads one sheet, whose second image is the light at night. Its long rows wrap from left to right. Every other material
is one colour. The tones of the courses, the darkening at the ground and the two tones of matt_top are vertex colour.

The cab's panes stand in the file twice, dark and see-through, each as a node of its own (common/cab_glass.py). The app draws the
see-through ones while it draws the room behind them. Every measure but theirs is taken without them.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (u) points to compass bearing 46, +Y (v) to 316.

Sources in the comments: "brief" is docs/modelling/briefs/ksmf-tower.md. L is lidar, M a photo with a solved camera,
D measured for the brief, F estimated from a photo, I inferred, S settled in the brief, "chosen" a choice made here.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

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
    ground_shade,
    inside,
    normalised,
    prism,
    to_object,
)

# The app's terrain has no bank at the tower, so the model brings it. Should the terrain gain one, build without it
# (brief, "The rule for one bank, whatever the terrain does").
BANK = True

# ---------------------------------------------------------------- where it stands
AXIS = 46.0  # bearing of +X (L)
LATITUDE, LONGITUDE = 38.6906133, -121.5910129  # shaft axis at ground (L)
EYES = (40.22, 40.44)  # the eye above the model's ground with terrain flattening on and off (brief)
# The app adds height to its own field elevation (8.23 m) until it knows the ground it draws under the model, then heightAboveGround to that.
# The heading looks between two window bars (chosen; the brief's 27.5 looks straight at the one at 28).
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 39.0, "heightAboveGround": EYES[0], "heading": 2.0}  # brief, but for the heading
REPLACES = ["way/399084361", "way/940722021"]  # brief

# ---------------------------------------------------------------- the tower: heights and a, the distance from the axis to the middle of a side
SKIRT = -3.0  # look guide, section 8
SHAFT = ((SKIRT, 2.95), (7.0, 2.95), (32.0, 2.90), (33.0, 2.93), (34.0, 2.97), (35.0, 3.02), (36.0, 3.08), (37.2, 3.15))  # L, M
JOINTS = (7.8, 10.45, 13.05, 15.65, 18.2, 20.8, 23.4, 25.95, 28.5, 31.1, 33.75, 36.3)  # M, D, I
EDGE_FOOT, EDGE = (37.2, 5.20), (37.35, 5.20)  # M; L, M
WALL_FOOT, WALL_HEAD = (37.35, 3.20), (38.7, 3.20)  # F
BAND_FOOT, SILL, HEAD, RIM = (38.7, 3.55), (39.55, 3.70), (41.8, 4.33), (43.1, 4.75)  # M; M; M; L, M
RIM_IN, DECK, DECK_MIDDLE = (43.1, 4.60), (42.75, 4.00), 42.65  # S; L, a S; S
PALE_LINE = 0.08  # height of the pale strips along the glass (brief, M)
CEILING_POINT, CEILING_FOLD, CEILING, CEILING_TOP = (42.45, 0.05), (42.35, 2.4), (42.2, 3.85), (42.55, 3.85)  # brief
ROOF_BOX = (1.0, 42.60, 43.45)  # a, foot inside the deck (chosen), top (L)

# ---------------------------------------------------------------- window bars
BAR_DEEP, MIDDLE_BAR, CORNER_BAR = 0.10, 0.15, 0.10  # S, M, F
BAR_STRIP = 0.09  # the pale strip up the outer face of a middle bar, between two edges of steel (M: pale in both photos)
BAR_PROUD, CORNER_PROUD = (
    0.03,
    0.01,
)  # how far a bar stands out from the glass (brief); from a corner's edge, 0.05 m from the glass beside it (chosen)
# Over and under the glass each bar runs on as a second and a third one, nearer the axis. From the eye the three read as
# one: they overlap, and each is as much narrower as it is nearer. No end is level: all are cut on the slant (chosen).
OVER_START, OVER_BEHIND, OVER_PAST, OVER_INTO = 0.12, 0.15, 0.07, 0.06  # under the glass head, behind the glass, past the ceiling's edge, into it
# Under the glass they stand between the band and the lining of the tower cab, a 3.385, from over the band's foot to inside the cab's sill
# (docs/modelling/briefs/ksmf-cab.md): further in they would come up through its consoles.
UNDER_A, UNDER_TOP, UNDER_FOOT = 3.47, 39.505, 38.76
UNDER_ROOM = (3.40, 3.52)  # between which a the middle of each has to stand (the same brief)

# ---------------------------------------------------------------- walkway
POST_A, POST, BAYS = 5.15, 0.06, 6  # D: thirty posts, one on each corner and five between
RAILS = ((38.44, 38.50, 0.06), (37.925, 37.975, 0.05))  # foot, top and depth (L, M)
BEAM_WIDE, BEAM_FOOT, BEAM_END = 0.10, 37.12, 5.05  # D; chosen: the brief's 37.0 shows under the deck, the photo of 2026 has nothing there; D
CORNER_BEAM_FOOT = 37.09  # where beams meet, their undersides lie 3 cm apart (brief)
UNDER_WALK = 0.6  # the beams' shade: the app casts no shadow of the deck on them, and their sides stood out pale in the sun (look guide, section 6)
WALK_WHIPS = ((3.75, 5.15, 40.2), (-2.0, 5.15, 39.7), (-5.4, -0.8, 40.1), (6.05, -1.95, 39.7), (-3.75, 5.15, 39.9))  # u, v, tip (D)
WALK_WHIP, WALK_WHIP_IN = 0.05, 0.075  # thick (brief); how far inside its post's middle it stands (chosen)

# ---------------------------------------------------------------- on the shaft and on the roof
VENTS, VENT_SIDE, VENT_S = (28.0, 22.9, 17.6, 12.3), 1, 0.25  # heights of the middles (M); side 1 faces 316; to the right of the joint
VENT_WIDE, VENT_HIGH, VENT_LIP, VENT_OUT = 0.65, 0.5, 0.28, 0.35  # D; the lip's height is chosen
WHIPS = ((-3.4, 4.0, 45.6), (3.1, -3.2, 46.2), (-4.3, 1.3, 45.9), (-3.6, -2.9, 45.8), (3.5, 1.1, 45.9))  # u, v, tip (D, F)
WHIP, WHIP_FOOT, WHIP_FOOT_DECK = 0.06, 42.90, 42.68  # brief; inside the rim's wedge or in the deck (chosen)
LAMPS, LAMP_Z, LAMP_SIZE, LAMP_POST, LAMP_FOOT = ((5.0, -1.6), (-5.0, -1.6)), 44.0, 0.5, 0.08, 42.86  # brief; the foot is chosen

# ---------------------------------------------------------------- base building
WEST, EAST, BACK = -17.2, 17.0, -5.6  # L; the back edge is where the roof's white ends, by the laser's brightness and in NAIP
FRONT, FRONT_HALF, BEAM_THICK, ROOF_IN = 22.8, 16.1, 0.3, 0.65  # L; L; brief: at its top, and where the roof begins
SOFFIT, SOFFIT_IN, BEAM_TOP = 2.25, 2.30, 4.35  # M; S; L
ROOF_RIDGE, ROOF_EDGE, ROOF_FALL = 3.67, 3.45, 13.0  # D, L: height at u 0, and from there outward
# The lidar has the roof level right up to the beam and the blocks. Built so, the app drew its edge through them as dashes, for a viewer
# nearly level with it. So it rises a little toward them, and turns that edge away from him (chosen, at most 0.24 m off the lidar). The
# steps are set for eyes 5 m and 40 m up at 300 m and 1 km: a slope near one of their angles makes it worse.
ROOF_BANDS, ROOF_SIDES = ((14.15, 0.0), (20.65, 0.106), (22.15, 0.236)), 0.0087  # v and how much higher; metres for each one past the fold
BLOCK_V, BLOCK_IN, BLOCK_TOP, BLOCK_JOINT = (8.3, 19.9), (-15.1, 14.9), 5.6, 4.35  # L, M
INTO = 0.03  # how far one shape goes on inside another (brief)
BASE_FOOT, BLOCK_FOOT, STAIR_FOOT = -2.96, -2.92, -2.5  # undersides that meet lie 4 cm apart (chosen)
BOXES = (  # u, v, foot (chosen, in the roof), top (L)
    ((-1.3, 0.7), (3.6, 7.5), 3.2, 5.6),
    ((-14.7, -12.2), (1.7, 5.1), 3.2, 5.25),
    ((-11.4, -9.0), (1.8, 4.9), 3.2, 4.85),
    ((-17.15, -15.25), (-5.4, -3.5), 3.2, 4.0),  # its west side is u -17.23 in the lidar, past the wall; built just inside the wall (chosen)
)
PIT = 2.4  # how deep the roof is open under a box, in heights (chosen)
HANDRAIL, HANDRAIL_TOP, HANDRAIL_IN = 0.05, 4.7, 0.15  # D; how far behind the beam's face it stands (chosen)
HANDRAIL_POSTS = tuple(15.1 - 2.42 * n for n in range(13))  # u (D)

# ---------------------------------------------------------------- the recess under the beam
RECESS, PIERS, PIER_WIDE, PIER_FRONT = 1.9, (6.85, 0.6, -5.7, -12.0), 0.4, 22.4  # D
PANES, PANE_HEAD, PANE_BAR = ((7.85, 10.75), (1.4, 4.3), (-5.0, -2.1), (-11.5, -8.6)), 2.05, 0.10  # D; the bar's width is chosen
ENTRY = 1  # which pane is lit at night (S)
FLOOR, FLOOR_IN = 0.25, 0.30  # at the building's edge and at the wall (look guide, section 8)
DOOR, DOOR_TOP, DOOR_JOINT = (17.4, 19.2), 2.25, 0.04  # M; the joint between its leaves is chosen

# ---------------------------------------------------------------- stairs
STAIRS, STAIR_V, STAIR_TOP, STEPS = ((17.03, 20.0), (-21.3, -19.0)), (17.4, 9.5), 3.5, 21  # L, F
LANDING = 0.7  # how far the top step runs on, so that the level earth behind it does not show through its riser (chosen)
STAIR_PROUD = 0.08  # over the bank along the steps' inner corners, at their foot (brief: 0.05; so the bank keeps to its table on both sides)

# ---------------------------------------------------------------- earth bank
TABLE_U = range(-28, 33, 4)
TABLE = {  # v: heights from the lidar without the bushes (brief); None is the building
    16: (0, 0.3, 0.3, *[None] * 9, 0.6, 1.0, 1.0, 0.7),
    12: (0.1, 2.0, 2.1, *[None] * 9, 2.4, 2.5, 2.2, 1.4),
    8: (0.9, 3.3, 3.4, *[None] * 9, 3.4, 3.4, 3.1, 1.5),
    4: (2.2, 3.2, 3.4, *[None] * 9, 3.4, 3.4, 1.5, 0),
    0: (2.2, 3.3, 3.4, *[None] * 9, 3.4, 1.5, 0, 0),
    -4: (2.0, 3.3, 3.4, *[None] * 9, 2.4, 0, 0, 0),
    -8: (0.1, 2.0, 3.1, *[3.4] * 8, 2.4, 0, 0, 0, 0),
    -12: (0, 0.1, 2.0, 2.9, 3.1, 3.2, 3.3, 3.3, 3.4, 3.3, 1.5, 0, 0, 0, 0, 0),
    -16: (0, 0, 0.1, 1.7, 2.5, 2.7, 2.9, 3.0, 3.1, 1.5, 0, 0, 0, 0, 0, 0),
    -20: (0, 0, 0, 0.2, 1.8, 2.1, 2.4, 2.6, 1.2, 0, 0, 0, 0, 0, 0, 0),
    -24: (0, 0, 0, 0, 0.2, 1.5, 1.7, 0.8, 0, 0, 0, 0, 0, 0, 0, 0),
    -28: (0, 0, 0, 0, 0, 0.3, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0),
}
# At (-16, -20) the toe passes 0.2 m from the point. Moved so far, the slope there stays under 45 degrees (chosen).
MOVED = {(-16, -20): 0.1}
# Where it meets the ground, from the west stairs round the south to the east ones (L). In front of the side door it is cut back to the
# stairs' foot, so that the door is not buried (chosen; the brief's line would run on to 17, 19.5). The building's east corner stands 3.1 m
# from the flyover. There the toe goes 0.4 m out past the flyover's line, so that the slope stays under 45 degrees (chosen).
TOE = (
    (-23.5, 17.5), (-29, 12), (-31.5, 4.6), (-31.8, -3), (-27.1, -9.5), (-18.2, -18.2), (-14, -22.1), (-10, -29), (-2, -29),
    (14, -13), (17.28, -10.28), (22.28, -5.28), (25, -2), (38, 11), (34.2, 18.5), (22.5, 19.18),
)  # fmt: skip
TOE_ROUND = 0.3  # how much the rounding takes off a corner of the toe (chosen)
AT_WALL, BELOW, BELOW_SLOPE = 3.35, -0.5, 0.7  # brief; brief; metres down for each metre out (chosen, the banks' own is 0.4 to 0.8)
EARTH_TILE = 8.0  # metres (brief)

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
PAINTS = {
    "shaft": ("shaft_concrete", "#B4A997", 0.90, 1),
    "concrete": ("base_concrete", "#A99E8D", 0.90, 1),
    "red": ("red_band", "#A8746A", 0.75, 1),
    "cab": ("cab_glass", "#151B1B", 0.10, 2),  # at the foot; CAB_HEAD at the head
    "glass": ("base_glass", "#33383A", 0.60, 1),
    "steel": ("steel_brown", "#635753", 0.85, 1),  # brief: #665852, which the app drew up to L* 29 in sun (chosen)
    "matt": ("matt_top", "#EBEBE8", 0.90, 1),  # the base roof, from NAIP: neutral, L* 88 at least in 2022; CAB_TONE shades it for the cab's
    "pale": ("pale_box", "#B9BDBF", 0.85, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "earth": ("bank_earth", "#DDD3C8", 0.95, 1),  # chosen to sit beside the drawn ground, not measured: NAIP reads #978167, a hard seam in the app
    "lamp": ("obstruction_light", "#C4756F", 0.50, 1),
}
CAB_HEAD, BAND_JOINT, CAB_ROOF = "#283432", "#5F453F", "#BDB4A9"  # brief; the cab roof from NAIP, L* 72 to 77
CAB_TONE = textures.to_linear(textures.rgb(CAB_ROOF)) / textures.to_linear(textures.rgb(PAINTS["matt"][1]))
RED_LIGHT = (1.0, 0.05, 0.02)  # brief; linear, as the next two
CAB_LIGHT, ENTRY_LIGHT = ((0.044, 0.041, 0.038), (0.030, 0.028, 0.026)), (0.40, 0.336, 0.256)  # at the foot and at the head; brief

# ---------------------------------------------------------------- images
LEVEL_JOINT, UPRIGHT_JOINT = (0.92, 0.03), (0.88, 0.04)  # part of the wall's colour, metres (look guide, section 6)
TONES = np.linspace(0.965, 1.0, 4)  # of a course on half a side, 1.3 L* from first to last (chosen)
MIDDLE_TONE = float(TONES.mean())  # the tile is painted lighter by this
TILE, TILE_WIDE, COURSE = 512, 2.4, 2.6  # pixels; metres: a little over half a side, so that no joint falls on a corner
BOARDS, BOARD_DEEP = 20, 0.001  # level board marks to a course, and how deep (chosen)
FOOT_COURSE = 10.9  # the lowest course is stretched to the skirt, so that no joint nobody has seen is drawn (brief)
UNDER_DECK, AT_ROOF = 0.92, 0.85  # of the shaft's colour right under the walkway and at the base roof (look guide, section 6)
SHEET, GUTTER = 1024, 12  # pixels
ROWS = {"beam": (12, 208), "block": (244, 208), "upper": (476, 156), "lower": (656, 96), "setback": (776, 96)}  # foot and height; they wrap in u
STREAK_WIDE, STREAK_HIGH, STREAK = 8.05, BEAM_TOP - SOFFIT, 0.17  # metres of a row, a quarter of the beam; the darkest, 5 L* (brief)
RAMP = (12, 300, 896, 40)  # the cab's glass lies on its side: left, length, foot, height
SPOTS = {name: (36 + 72 * n) / SHEET for n, name in enumerate(("entry", "glass", "concrete", "line", "dark", "grey"))}  # u of a plain spot
SPOT_ROW, SPOT_HALF = 988, 24
SPOT_PAINT = {"entry": PAINTS["glass"][1], "line": "#A59A89", "grey": "#7F858A"}  # brief; the others have their material's colour
SHARED = {"entry": "glass", "line": "concrete", "grey": "dark"}  # spots that belong to another one's material

rng = np.random.default_rng(628)


# ================================================================ helpers
TURN, CORNER = math.tan(math.radians(36)), 1 / math.cos(math.radians(36))  # half a side, and the way to a corner, in parts of a


def facing(k):
    """The way side k looks (sides count anticlockwise from bearing 28), and the way to the right along it, seen from outside."""
    turn = math.radians(18 + 72 * k)
    return np.array([math.cos(turn), math.sin(turn), 0]), np.array([-math.sin(turn), math.cos(turn), 0])


def on_side(k, a, s, z):
    """A point a out from the axis on side k, s to the right of its middle seen from outside."""
    out, right = facing(k)
    return out * a + right * s + [0, 0, z]


def across(k, level, count):
    """So many points along one side of a level, evenly from its left corner to its right one."""
    z, a = level
    return [on_side(k, a, s, z) for s in np.linspace(-1, 1, count) * a * TURN]


def five(level):
    """The five corners of a level, anticlockwise from above. Corner k is the left end of side k."""
    return [across(k, level, 2)[0] for k in range(5)]


def between(low, high, z):
    """The level at height z on the straight line between two others."""
    return z, float(np.interp(z, (low[0], high[0]), (low[1], high[1])))


def shaft_a(z):
    return float(np.interp(z, *zip(*SHAFT)))


def a_of(place):
    """The a of the five-sided ring that runs through a place."""
    return max(float(facing(k)[0][:2] @ np.asarray(place, float)[:2]) for k in range(5))


def lift(outline, z):
    return [np.array([p[0], p[1], z], float) for p in outline]


def on_row(name, along, up):
    """A place on one of the sheet's long rows: along in parts of the row, which wraps, up from 0 to 1."""
    foot, high = ROWS[name]
    return along, (foot + up * high) / SHEET


def settle(solid):
    """Puts every face made without a place on an image on its material's plain spot."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material in SPOTS and all(uv == (0.5, 0.5) for uv in uvs):
            uvs = [(SPOTS[material], SPOT_ROW / SHEET)] * 3
        kept.append((ids, SHARED.get(material, material), uvs, normals, shades))
    solid.triangles = kept
    return solid


def around(solid, low, high, material, shades=(1.0, 1.0)):
    """The band between two loops of the same number of points, both anticlockwise from above. shades are its tones at each."""
    for i in range(len(low)):
        j = (i + 1) % len(low)
        solid.face([low[i], low[j], high[j], high[i]], material, shade=[shades[0], shades[0], shades[1], shades[1]])


def hoop(name, rings, material):
    """A closed ring: the loops run round its section, up its outer side and down its inner one."""
    solid = Solid(name)
    for low, high in pairwise([*rings, rings[0]]):
        around(solid, low, high, material)
    return solid


def convex(name, one, other, material, shade=None):
    """A closed shape without hollows between two loops of the same number of points. shade is a function of a face's outward way."""
    solid, count = Solid(name), len(one)
    middle = np.mean([*one, *other], axis=0)
    sides = [[one[i], one[(i + 1) % count], other[(i + 1) % count], other[i]] for i in range(count)]
    for corners in (list(one), list(other), *sides):
        away = np.mean(corners, axis=0) - middle
        flat = normalised(np.cross(corners[1] - corners[0], corners[2] - corners[0]))
        solid.face(corners, material, None, None, shade(flat * np.sign(flat @ away)) if shade else 1.0, away)
    return solid


def stick(name, place, way, thick, foot, head, material):
    """An upright square bar that looks along way. foot and head are heights at its outer and at its inner face."""
    way = normalised([way[0], way[1], 0])
    out, side = way * thick / 2, np.array([-way[1], way[0], 0]) * thick / 2
    spot = np.array([place[0], place[1], 0.0])
    outline = [spot + out - side, spot + out + side, spot - out + side, spot - out - side]
    ends = [[p + [0, 0, level[n]] for p, n in zip(outline, (0, 0, 1, 1))] for level in (foot, head)]
    return prism(name, *ends, material)


def upright(solid, p, q, left, right, material, uv=None, shade=None):
    """The wall from p to q, its outside on the right. left and right are the heights of the corners along its two edges."""
    out = (q[1] - p[1], p[0] - q[0], 0)
    solid.strip([(*p[:2], z) for z in left], [(*q[:2], z) for z in right], material, out, uv, None, shade)


# ================================================================ tower
def build_shell():
    """Shaft, walkway deck, set-back wall, bands, glass and roof deck: one closed shape, with nothing across it inside."""
    solid = Solid("tower")
    tones = course_tones(10, len(JOINTS) + 1)
    for k in range(5):
        shaft_side(solid, k, tones[2 * k : 2 * k + 2])
        walkway_side(solid, k)
        cab_side(solid, k)
    foot = [p for k in range(5) for p in across(k, SHAFT[0], 3)[:2]]
    for p, q in zip(foot, foot[1:] + foot[:1]):  # cut from the middle: the points in the middle of a side leave slivers otherwise
        solid.face([q, p, np.array([0, 0, SKIRT])], "shaft", [(0.5, 0.45)] * 3, None, 0.6)
    return solid


def shaft_side(solid, k, tones):
    """One side of the shaft: two halves, each a tile to a course with a tone of its own, smooth up and down the flare."""
    rows = sorted({ROOF_EDGE, ROOF_EDGE + 0.8, *JOINTS, *(z for z, _ in SHAFT)})
    out, _ = facing(k)
    lean = lambda z: (shaft_a(z + 0.4) - shaft_a(z - 0.4)) / 0.8
    for low, high in pairwise(rows):
        course = sum(joint <= low for joint in JOINTS)
        for half, sides in enumerate(((-1, 0), (0, 1))):
            places = [(sides[0], low), (sides[1], low), (sides[1], high), (sides[0], high)]
            corners = [on_side(k, shaft_a(z), part * shaft_a(z) * TURN, z) for part, z in places]
            uvs = [(part * shaft_a(z) * TURN / TILE_WIDE, course_up(course, z)) for part, z in places]
            normals = [normalised(out - [0, 0, lean(z)]) for _, z in places]
            solid.face(corners, "shaft", uvs, normals, [tones[half, course] * shaft_shade(z) for _, z in places])


def shaft_shade(z):
    """The shaft darkens a little under the walkway, from the last joint but one up, and at the base building's roof."""
    under = 1 - (1 - UNDER_DECK) * max(0, (z - JOINTS[-2]) / (EDGE_FOOT[0] - JOINTS[-2]))
    return under * (AT_ROOF + (1 - AT_ROOF) * min(1, max(0, (z - ROOF_EDGE) / 0.8)))


def course_up(course, z):
    """A height in the tile that a course takes, 0 at its foot and 1 at its head."""
    if course == 0:
        return (z - JOINTS[0]) / FOOT_COURSE + 0.99  # it ends short of the joint, which would be stretched too
    head = JOINTS[course] if course < len(JOINTS) else JOINTS[-1] + COURSE
    return (z - JOINTS[course - 1]) / (head - JOINTS[course - 1])


def course_tones(columns, courses):
    """One tone for a course on half a side, never that of the one beside or below it, round the whole shaft."""
    tones = np.full((columns, courses), -1)
    for i in range(columns):
        for j in range(courses):
            beside = {tones[i - 1, j], tones[(i + 1) % columns, j], tones[i, j - 1] if j else -1}
            tones[i, j] = rng.choice([t for t in range(len(TONES)) if t not in beside])
    return TONES[tones]


def walkway_side(solid, k):
    """The deck from the shaft's head to the set-back wall, and that wall."""
    down, up = (0, 0, -1), (0, 0, 1)
    solid.strip(across(k, EDGE_FOOT, 2), across(k, SHAFT[-1], 3), "steel", down, shade=lambda p: 0.8 + 0.2 * (a_of(p) - 3.15) / 2.05)
    solid.face([*across(k, EDGE_FOOT, 2), *across(k, EDGE, 2)[::-1]], "steel")
    solid.strip(across(k, EDGE, 2), across(k, WALL_FOOT, 2), "steel", up, shade=lambda p: 0.85 + 0.15 * (a_of(p) - 3.20) / 2.0)
    wall = [*across(k, WALL_FOOT, 2), *across(k, WALL_HEAD, 2)[::-1]]
    solid.face(wall, "concrete", [on_row("setback", *place) for place in ((0, 0), (1, 0), (1, 1), (0, 1))], None, [0.9, 0.9, 0.8, 0.8])


def cab_side(solid, k):
    """Lower band, glass, upper band and roof of one side. Each level gives the corners that its two neighbours share."""
    out, _ = facing(k)
    low_line, high_line = between(BAND_FOOT, SILL, SILL[0] - PALE_LINE), between(HEAD, RIM, HEAD[0] + PALE_LINE)
    solid.strip(across(k, WALL_HEAD, 2), across(k, BAND_FOOT, 5), "concrete", (0, 0, -1), shade=lambda p: 0.7)
    for name, low, high in (("lower", BAND_FOOT, low_line), ("upper", high_line, RIM)):
        foot, head = across(k, low, 5), across(k, high, 5)
        for n in range(4):
            uvs = [on_row(name, *place) for place in ((n / 4, 0), ((n + 1) / 4, 0), ((n + 1) / 4, 1), (n / 4, 1))]
            solid.face([foot[n], foot[n + 1], head[n + 1], head[n]], "red", uvs)
    solid.strip(across(k, low_line, 5), across(k, SILL, 3), "line", out)
    solid.strip(across(k, HEAD, 3), across(k, high_line, 5), "line", out)
    sill, head = across(k, SILL, 3), across(k, HEAD, 3)
    left, length, foot, high = RAMP
    ramp = [((left + up * length) / SHEET, (foot + high / 2) / SHEET) for up in (0, 0, 1, 1)]
    for n in range(2):
        solid.face([sill[n], sill[n + 1], head[n + 1], head[n]], "cab", ramp)
    solid.strip(across(k, RIM, 5), across(k, RIM_IN, 2), "matt", (0, 0, 1), shade=lambda p: CAB_TONE)
    solid.face([*across(k, RIM_IN, 2), *across(k, DECK, 2)[::-1]], "matt", shade=[CAB_TONE, CAB_TONE, CAB_TONE * 0.9, CAB_TONE * 0.9])
    solid.face([*across(k, DECK, 2), np.array([0, 0, DECK_MIDDLE])], "matt", shade=[CAB_TONE * 0.9, CAB_TONE * 0.9, CAB_TONE])


def bar(name, ends, wide, strip, cuts):
    """A closed bar from its low end to its high one, turned to face away from the axis, with a pale strip so wide up its outer face, or 0.

    cuts has for either end how far up its outer and its inner edge are cut. The inner face is lit as if it stood upright, so that
    the three bars the eye reads as one have one tone.
    """
    (low, high), (foot, head) = ends, cuts
    way = normalised([high[0], high[1], 0])
    side, along = np.array([-way[1], way[0], 0]), (high - low) / (high[2] - low[2])
    half, pale = wide / 2, strip / 2
    section = [(-1, half), (-1, -half), (1, -half), *([(1, -pale), (1, pale)] if strip else []), (1, half)]  # from the inner face, anticlockwise
    loop = lambda centre, cut: [centre + way * out * BAR_DEEP / 2 + side * s + along * cut[out < 0] for out, s in section]
    solid, base, top = Solid(name), loop(low, foot), loop(high, head)
    for i, (p, q) in enumerate(pairwise([*zip(base, top), (base[0], top[0])])):
        material = "line" if strip and i == 3 else "steel"
        solid.face([p[0], q[0], q[1], p[1]], material, None, [-way] * 4 if i == 0 else None)
    solid.face(top, "steel")
    solid.face([base[0], *base[:0:-1]], "steel")  # either end is cut into triangles from an inner corner, or the strip's edges leave slivers
    return solid


def build_bars():
    """In the middle and at the left corner of each side: a bar on the glass, one over it to the ceiling and one under it, behind the lower band."""
    made = []
    for k in range(5):
        for corner, wide in ((True, CORNER_BAR), (False, MIDDLE_BAR)):
            way = normalised(five(SILL)[k] * [1, 1, 0]) if corner else facing(k)[0]
            far = CORNER if corner else 1.0  # how much farther out than a it stands
            sag = wide / 2 * TURN if corner else 0.0  # on a corner the walls fall back beside the bar's middle
            at = lambda a, z, way=way: way * a + [0, 0, z]
            glass = lambda z, far=far: between(SILL, HEAD, z)[1] * far
            in_glass = (CORNER_PROUD if corner else BAR_PROUD) - BAR_DEEP / 2
            cut = 0.03 if corner else 0.10  # a corner bar's sides stand free of the walls, and a long point would show there
            ends = [at(glass(z) + in_glass, z) for z in (SILL[0], HEAD[0])]
            made.append(bar("bar", ends, wide, 0 if corner else BAR_STRIP, ((0, -cut), (0, cut))))
            start = HEAD[0] - OVER_START
            ends = at(glass(start) - OVER_BEHIND, start), at(CEILING[1] * far - OVER_PAST, CEILING[0] + OVER_INTO)
            made.append(bar("bar over the glass", ends, wide * 0.94, 0, ((0, -0.05), (0, 0.03))))
            under = UNDER_A if not corner else BAND_FOOT[1] * far - sag - INTO - BAR_DEEP / 2
            narrow = wide * (under - BAR_DEEP / 2) / (glass(UNDER_TOP) + in_glass - BAR_DEEP / 2)
            ends = at(under, UNDER_FOOT), at(under, UNDER_TOP)
            made.append(bar("bar under the glass", ends, narrow, 0, ((-0.02, 0.02), (0, 0.06))))
    return made


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the band all round."""
    solid = Solid("ceiling")
    rings = [five(level) for level in (CEILING_POINT, CEILING_FOLD, CEILING, CEILING_TOP)]
    for low, high in pairwise(rings):
        around(solid, low, high, "dark")
    solid.face(rings[0][::-1], "dark")
    solid.face(rings[-1], "dark")
    return solid


def post_places():
    """Every post of the walkway's rail: its place, the way it looks, its side, and how far along it, or None on a corner."""
    for k in range(5):
        for n, spot in enumerate(across(k, (0, POST_A), BAYS + 1)[:-1]):
            corner = n == 0
            yield spot, normalised(spot) if corner else facing(k)[0], k, None if corner else (2 * n / BAYS - 1) * POST_A * TURN


def build_walkway():
    """The rails, their posts, the beams under the deck, and the whips on the posts."""
    made = []
    for low, high, deep in RAILS:
        ring = lambda z, a: [p for k in range(5) for p in across(k, (z, a), BAYS + 1)[:-1]]
        near, far = POST_A - deep / 2, POST_A + deep / 2
        made.append(hoop("rail", [ring(low, far), ring(high, far), ring(high, near), ring(low, near)], "steel"))
    posts = list(post_places())
    foot, head = (EDGE[0] - 0.02, EDGE[0] - 0.06), (RAILS[0][0] + 0.015, RAILS[0][0] + 0.045)  # cut slanting inside deck and rail
    for spot, way, k, along in posts:
        made += [stick("rail post", spot, way, POST, foot, head, "steel"), build_beam(way, k, along)]
    for u, v, tip in WALK_WHIPS:
        spot, way, *_ = min(posts, key=lambda post: math.dist(post[0][:2], (u, v)))
        made.append(stick("whip", spot - way * WALK_WHIP_IN, way, WALK_WHIP, (EDGE[0] - 0.02, EDGE[0] - 0.06), (tip, tip), "grey"))
    return made


def build_beam(way, k, along):
    """A beam under the deck, from inside the shaft or from the corner's beam out to its end. Its head is a ridge inside the deck."""
    foot = CORNER_BEAM_FOOT if along is None else BEAM_FOOT
    profile = [(-1, foot), (1, foot), (1, EDGE_FOOT[0] + 0.02), (0, EDGE_FOOT[0] + 0.07), (-1, EDGE_FOOT[0] + 0.02)]
    root = SHAFT[-1][1] - 0.04
    if along is None:
        side = np.array([-way[1], way[0], 0]) * BEAM_WIDE / 2
        ends = [[way * a * CORNER + side * s + [0, 0, z] for s, z in profile] for a in (root, BEAM_END)]
    else:
        places = [(along + s * BEAM_WIDE / 2, z) for s, z in profile]
        ends = [[on_side(k, max(root, abs(s) / TURN + INTO), s, z) for s, z in places], [on_side(k, BEAM_END, s, z) for s, z in places]]
    return prism("beam", *ends, "steel", UNDER_WALK)


def build_roof():
    """The box, the whips and the red lamps on the roof, and the vents on the shaft."""
    a, foot, top = ROOF_BOX
    roof_box = Solid("roof box")
    around(roof_box, five((foot, a)), five((top, a)), "matt", (CAB_TONE, CAB_TONE))
    roof_box.face(five((top, a)), "matt", shade=[CAB_TONE] * 5)
    roof_box.face(five((foot, a))[::-1], "matt", shade=[CAB_TONE] * 5)
    made = [roof_box]
    for u, v, tip in WHIPS:
        low = WHIP_FOOT if a_of((u, v)) > DECK[1] else WHIP_FOOT_DECK
        made.append(stick("whip", (u, v), (u, v), WHIP, (low - 0.03, low + 0.03), (tip, tip), "grey"))
    for u, v in LAMPS:
        head = LAMP_Z - LAMP_SIZE / 2 + 0.05  # it ends inside the ball
        made.append(stick("lamp post", (u, v), (u, v), LAMP_POST, (LAMP_FOOT - 0.03, LAMP_FOOT + 0.03), (head, head), "grey"))
        made.append(ball("lamp", (u, v, LAMP_Z), LAMP_SIZE / 2, "lamp"))
    for z in VENTS:
        wall, low, high = shaft_a(z), z - VENT_HIGH / 2, z + VENT_HIGH / 2
        profile = [(wall - INTO, low), (wall + VENT_OUT, low), (wall + VENT_OUT, low + VENT_LIP), (wall - INTO, high)]
        ends = [[on_side(VENT_SIDE, out, VENT_S + part * VENT_WIDE / 2, h) for out, h in profile] for part in (-1, 1)]
        made.append(convex("vent", *ends, "pale", lambda way: 0.7 if way[2] < -0.5 else 1.0))
    return made


# ================================================================ base building
def roof_at(u, v):
    """The base roof's height: a flat ridge along u 0, and a slight rise toward the front beam and the raised blocks."""
    ridge = ROOF_RIDGE - (ROOF_RIDGE - ROOF_EDGE) * min(1, abs(u) / ROOF_FALL)
    return ridge + ROOF_SIDES * max(0, abs(u) - ROOF_FALL) + float(np.interp(v, *zip(*ROOF_BANDS)))


def recess_level(edge, back):
    """A level face of the recess: its height at the building's edge and from the back wall's depth on."""
    return lambda u, v: edge + (back - edge) * min(1, max(0, min(FRONT - v, FRONT_HALF - abs(u))) / RECESS)


floor_at, soffit_at = recess_level(FLOOR, FLOOR_IN), recess_level(SOFFIT, SOFFIT_IN)
NOTCH_W, NOTCH_E = BLOCK_IN[0] - INTO, BLOCK_IN[1] + INTO  # the building ends just inside the raised blocks
NOTCH_BACK, NOTCH_FRONT = BLOCK_V[0] + INTO, BLOCK_V[1] - INTO
FRONT_PATH = ((FRONT_HALF, NOTCH_FRONT), (FRONT_HALF, FRONT), (-FRONT_HALF, FRONT), (-FRONT_HALF, NOTCH_FRONT))
FAR_BAND, NEAR_BAND = ROOF_BANDS[0][0], ROOF_BANDS[1][0]
BACK_PATH = (
    (NOTCH_W, NOTCH_FRONT), (NOTCH_W, FAR_BAND), (NOTCH_W, NOTCH_BACK), (WEST, NOTCH_BACK), (WEST, BACK),
    (-ROOF_FALL, BACK), (0.0, BACK), (ROOF_FALL, BACK),
    (EAST, BACK), (EAST, NOTCH_BACK), (NOTCH_E, NOTCH_BACK), (NOTCH_E, FAR_BAND), (NOTCH_E, NOTCH_FRONT),
)  # fmt: skip


def wall_shade(p):
    """The darkening at the foot of a wall that stands in the bank, or at the ground when there is none."""
    return 0.85 + 0.15 * min(1, max(0, (p[2] - AT_WALL) / 0.5)) if BANK else ground_shade(p[2])


def build_base():
    """The base building: walls sunk in the bank, a recess with four piers under the front beam, and a roof with a hole for the shaft."""
    solid = Solid("base building")
    for p, q in pairwise(BACK_PATH):
        upright(solid, p, q, back_rows(p), back_rows(q), "concrete", None, wall_shade)
    build_front(solid)
    build_recess(solid)
    build_roof_deck(solid)
    hole = five((0, SHAFT[0][1] - INTO))
    solid.flat([*BACK_PATH, *FRONT_PATH], lambda x, y: BASE_FOOT, "concrete", [hole], up=False, shade=lambda p: 0.6)
    return solid


def back_rows(place):
    """The heights of the corners along an upright edge of the back walls. Beside the recess they are the recess's own."""
    if place[1] == NOTCH_FRONT:
        return [BASE_FOOT, *GROUND_ROWS[:2], floor_at(*place), PANE_HEAD, soffit_at(*place), roof_at(*place)]
    return [BASE_FOOT, *GROUND_ROWS, roof_at(*place)]


def build_front(solid):
    """The skirt under the recess's floor, the front beam with its ends, and the beam's leaning inner face."""
    foot = [BASE_FOOT, *GROUND_ROWS[:2], FLOOR]
    along = 0.0
    for p, q in pairwise(FRONT_PATH):
        upright(solid, p, q, foot, foot, "dark", None, lambda c: ground_shade(c[2]))
        length = math.dist(p, q)
        uvs = [on_row("beam", d / STREAK_WIDE, up) for d, up in ((along, 0), (along + length, 0), (along + length, 1), (along, 1))]
        solid.face([(*p, SOFFIT), (*q, SOFFIT), (*q, BEAM_TOP), (*p, BEAM_TOP)], "concrete", uvs)
        along += length
    inner, roof = beam_line(BEAM_THICK), beam_line(ROOF_IN)
    for n in range(3):
        outside = lift(FRONT_PATH[n : n + 2], BEAM_TOP)
        top = lift(inner[n : n + 2], BEAM_TOP)
        folds = [(u, roof[1][1]) for u in (ROOF_FALL, 0.0, -ROOF_FALL)] if n == 1 else [(roof[n][0], NEAR_BAND)]
        edge = [roof[n], *folds, roof[n + 1]]
        solid.strip(outside, top, "concrete", (0, 0, 1))
        solid.strip(top, [(u, v, roof_at(u, v)) for u, v in edge], "concrete", (0, 0, 1), shade=lambda p: 0.85 if p[2] < BEAM_TOP else 1.0)
    for side, notch in ((1, NOTCH_E), (-1, NOTCH_W)):  # what ends inside the raised blocks
        at = lambda u, z: np.array([u, NOTCH_FRONT, z])
        low = [at(notch, soffit_at(notch, NOTCH_FRONT)), at(side * FRONT_HALF, SOFFIT)]
        high = [(u, roof_at(u, NOTCH_FRONT)) for u in (notch, side * (FRONT_HALF - ROOF_IN))] + [(side * (FRONT_HALF - BEAM_THICK), BEAM_TOP)]
        solid.strip(low, [at(*p) for p in (*high, (side * FRONT_HALF, BEAM_TOP))], "concrete", (0, -1, 0))
        ends = [(notch, NOTCH_FRONT), (side * FRONT_HALF, NOTCH_FRONT)]
        heights = [back_rows(ends[0])[:4], foot]
        upright(solid, *ends[::side], *heights[::side], "concrete", None, lambda c: ground_shade(c[2]))


def beam_line(depth):
    """The front beam's outline moved in by so much."""
    half, front = FRONT_HALF - depth, FRONT - depth
    return [(half, NOTCH_FRONT), (half, front), (-half, front), (-half, NOTCH_FRONT)]


def recess_path():
    """The back wall and the piers seen from above, from the east block to the west one, cut at every edge of a pane or of its bar."""
    wall = FRONT - RECESS
    cuts = {c for start, end in PANES for c in (start, end, (start + end - PANE_BAR) / 2, (start + end + PANE_BAR) / 2)}
    path = [(NOTCH_E, NOTCH_FRONT), (NOTCH_E, wall)]
    for u in sorted(cuts | set(PIERS), reverse=True):
        if u in PIERS:
            east, west = u + PIER_WIDE / 2, u - PIER_WIDE / 2
            path += [(east, wall), (east, PIER_FRONT), (west, PIER_FRONT), (west, wall)]
        else:
            path.append((u, wall))
    return [*path, (NOTCH_W, wall), (NOTCH_W, NOTCH_FRONT)]


def recess_paint(p, q):
    """What a length of the recess's wall is made of, up to the panes' head and over it."""
    u, wall = (p[0] + q[0]) / 2, FRONT - RECESS
    if p[1] != wall or q[1] != wall or u > PANES[0][1]:
        return "concrete", "concrete"
    for n, (start, end) in enumerate(PANES):
        if start < u < end:
            return "steel" if abs(u - (start + end) / 2) < PANE_BAR / 2 else "entry" if n == ENTRY else "glass", "dark"
    return "dark", "dark"


def build_recess(solid):
    """The recess's back wall with its panes, the four piers, floor and soffit."""
    path = recess_path()
    for p, q in pairwise(path):
        rows = [[floor_at(*c), PANE_HEAD, soffit_at(*c)] for c in (p, q)]
        for n, material in enumerate(recess_paint(p, q)):
            shade = (lambda c: 0.9 if c[2] < 1 else 0.75) if material == "concrete" else None
            upright(solid, p, q, rows[0][n : n + 2], rows[1][n : n + 2], material, None, shade)
    outline = [*FRONT_PATH, *path[::-1]]
    solid.flat(outline, floor_at, "dark")
    solid.flat(outline, soffit_at, "dark", up=False)


def build_roof_deck(solid):
    """The roof in four lengths by three bands, so that its ridge and all its folds are edges, and the hole's walls inside the shaft."""
    hole = five((0, SHAFT[0][1] - INTO))  # its corners look to 64, 352, 280, 208 and 136
    ridge = (0.0, SHAFT[0][1] - INTO)
    boxes = beside_shaft, plant, lower_plant, on_corner = [under_box(n) for n in range(4)]
    fold, end = ROOF_FALL, FAR_BAND
    # Two boxes stand across a fold: each of the two lengths beside it goes round its own half of the box.
    lengths = [[(fold, BACK), (EAST, BACK), (EAST, NOTCH_BACK), (NOTCH_E, NOTCH_BACK), (NOTCH_E, end), (fold, end)]]
    lengths.append([(-fold, end), (NOTCH_W, end), (NOTCH_W, NOTCH_BACK), (WEST, NOTCH_BACK), (WEST, BACK)])
    lengths[-1] += [(-fold, BACK), *half_round(plant, -fold, -1)]
    lengths.append([(0.0, BACK), (fold, BACK), (fold, end), (0.0, end), *half_round(beside_shaft, 0.0, 1), ridge, hole[1], hole[0], hole[4]])
    lengths.append([(-fold, BACK), (0.0, BACK), hole[4], hole[3], hole[2], ridge, *half_round(beside_shaft, 0.0, -1), (0.0, end), (-fold, end)])
    lengths[-1] += half_round(plant, -fold, 1)
    for outline, holes in zip(lengths, ((), [on_corner], (), [lower_plant])):
        solid.flat(outline, roof_at, "matt", holes)
    build_roof_front(solid)
    for loop, cut in zip(boxes, (0.0, -fold, None, None)):  # a steep pit under each, with no level face to show through its walls
        (west, south), _, (east, north), _ = loop
        ring = loop if cut is None else [(west, south), (cut, south), (east, south), (east, north), (cut, north), (west, north)]
        pit = np.array([(west + east) / 2, (south + north) / 2, PIT])
        for p, q in zip(ring, ring[1:] + ring[:1]):
            solid.face([(*p, roof_at(*p)), (*q, roof_at(*q)), pit], "concrete")
    for k in range(5):
        p, q = hole[k], hole[(k + 1) % 5]
        top = [p, *([ridge] if k == 1 else []), q]
        solid.strip([(*c[:2], roof_at(*c[:2])) for c in top], lift((p, q), BASE_FOOT), "concrete", -facing(k)[0])


def build_roof_front(solid):
    """The two bands of the roof toward the front beam, which rise a little."""
    fold, front, half = ROOF_FALL, FRONT - ROOF_IN, FRONT_HALF - ROOF_IN
    for low, high in ((FAR_BAND, NEAR_BAND), (NEAR_BAND, front)):
        for west, east in pairwise((-fold, 0.0, fold)):
            solid.flat([(west, low), (east, low), (east, high), (west, high)], roof_at, "matt")
    for side, notch in ((1, NOTCH_E), (-1, NOTCH_W)):
        beside = [(side * fold, FAR_BAND), (notch, FAR_BAND), (notch, NOTCH_FRONT), (side * half, NOTCH_FRONT)]
        beside += [(side * half, NEAR_BAND), (side * fold, NEAR_BAND)]
        corner = [(side * fold, NEAR_BAND), (side * half, NEAR_BAND), (side * half, front), (side * fold, front)]
        for outline in (beside, corner):
            solid.flat(outline[::side], roof_at, "matt")


def under_box(n):
    """The outline of a box on the roof, a little inside its walls: there the roof ends."""
    (west, east), (south, north), *_ = BOXES[n]
    return [(west + INTO, south + INTO), (east - INTO, south + INTO), (east - INTO, north - INTO), (west + INTO, north - INTO)]


def half_round(loop, cut, side):
    """The way along a fold at u cut round the half of a box on one side of it, as a length of the roof on that side runs it."""
    (west, south), _, (east, north), _ = loop
    if side < 0:
        return [(cut, south), (west, south), (west, north), (cut, north)]
    return [(cut, north), (east, north), (east, south), (cut, south)]


def build_block(name, u, door):
    """A raised block at one end of the front, streaked under its top, with the side door flush in the east one."""
    (west, east), (back, front) = u, BLOCK_V
    middle = sum(DOOR) / 2
    leaves = (DOOR[0], middle - DOOR_JOINT / 2, middle + DOOR_JOINT / 2, DOOR[1]) if door else ()
    outline = [(west, back), (east, back), *((east, v) for v in leaves), (east, front), (west, front)]
    rows = [BLOCK_FOOT, *GROUND_ROWS, DOOR_TOP, BLOCK_TOP - STREAK_HIGH, BLOCK_TOP]
    solid, along = Solid(name), 0.0
    for p, q in zip(outline, outline[1:] + outline[:1]):
        length = math.dist(p, q)
        for low, high in pairwise(rows):
            corners = [(*p, low), (*q, low), (*q, high), (*p, high)]
            shades = [ground_shade(c[2]) for c in corners]
            if door and p[0] == q[0] == east and DOOR[0] <= p[1] and q[1] <= DOOR[1] and high <= DOOR_TOP:
                solid.face(corners, "steel", None, None, [s * (0.5 if length < 2 * DOOR_JOINT else 1) for s in shades])
                continue
            streaked = [on_row("block", d / STREAK_WIDE, up) for d, up in ((along, 0), (along + length, 0), (along + length, 1), (along, 1))]
            solid.face(corners, "concrete", streaked if high == BLOCK_TOP else None, None, shades)
        along += length
    solid.flat(outline, lambda x, y: BLOCK_TOP, "matt", shade=lambda p: CAB_TONE)
    solid.flat(outline, lambda x, y: BLOCK_FOOT, "concrete", up=False)
    return solid


def build_stairs(u):
    """A closed flight up the bank: equal steps from the ground to the roof's height."""
    solid, (start, end) = Solid("stairs"), STAIR_V
    rise, run = STAIR_TOP / STEPS, (start - end) / STEPS
    shade = lambda z: 0.84 + 0.16 * min(max(z, 0) / 1.4, 1)
    row = lambda v, z: [np.array([c, v, z]) for c in u]
    for n in range(STEPS):
        near, far, under, top = start - n * run, start - (n + 1) * run - (LANDING if n == STEPS - 1 else 0), n * rise, (n + 1) * rise
        foot = STAIR_FOOT if n == 0 else under
        solid.face([*row(near, foot), *row(near, top)[::-1]], "concrete", None, None, 0.93 * shade(under), (0, 1, 0))
        solid.face([*row(near, top), *row(far, top)[::-1]], "concrete", None, None, shade(top), (0, 0, 1))
        solid.face([*row(near, STAIR_FOOT), *row(far, STAIR_FOOT)[::-1]], "concrete", None, None, 0.6, (0, 0, -1))
        for side, way in enumerate((-1, 1)):
            edge = [(far, STAIR_FOOT), (far, top), (near, top), *([(near, under)] if n else []), (near, STAIR_FOOT)]
            turned = edge if way < 0 else [edge[0], *edge[:0:-1]]  # either way it is cut into triangles from the lowest far corner
            solid.face([row(v, z)[side] for v, z in turned], "concrete", None, None, shade(top))
    solid.face([*row(end - LANDING, STAIR_FOOT), *row(end - LANDING, STAIR_TOP)[::-1]], "concrete", None, None, 1.0, (0, -1, 0))
    return solid


def build_handrail():
    """The rail along the front beam and back along its ends into the raised blocks, cut at its posts, which end inside it."""
    half, line, low = FRONT_HALF - HANDRAIL_IN, FRONT - HANDRAIL_IN, HANDRAIL_TOP - HANDRAIL
    path = [(half, NOTCH_FRONT), (half, line), *((u, line) for u in HANDRAIL_POSTS), (-half, line), (-half, NOTCH_FRONT)]
    d = HANDRAIL / 2
    corner = lambda n: (1 if n < 2 else -1 if n >= len(path) - 2 else 0, 0 if n in (0, len(path) - 1) else 1)
    lines = [[(u + corner(n)[0] * way * d, v + corner(n)[1] * way * d) for n, (u, v) in enumerate(path)] for way in (1, -1)]
    loops = [lift(lines[0], low), lift(lines[0], HANDRAIL_TOP), lift(lines[1], HANDRAIL_TOP), lift(lines[1], low)]
    solid = Solid("handrail")
    for one, other in pairwise([*loops, loops[0]]):
        for n in range(len(path) - 1):
            solid.face([one[n], one[n + 1], other[n + 1], other[n]], "pale")
    solid.face([loop[0] for loop in loops], "pale", facing=(0, -1, 0))
    solid.face([loop[-1] for loop in loops], "pale", facing=(0, -1, 0))
    foot, head = (BEAM_TOP - 0.05, BEAM_TOP - 0.02), (low + 0.01, low + 0.035)
    thick = HANDRAIL / math.sqrt(2)  # turned by 45 degrees, so that no side of a post lies in the plane of the rail's
    return [solid, *(stick("handrail post", (u, line), (1, 1), thick, foot, head, "pale") for u in HANDRAIL_POSTS)]


# ================================================================ earth bank
STAIR_SLOPE = STAIR_TOP / (STAIR_V[0] - STAIR_V[1])
STAIR_TOE = STAIR_V[0] - STAIR_PROUD / STAIR_SLOPE  # v where the bank under the stairs meets the ground
STAIR_BEND = (10.3, STAIR_SLOPE * (STAIR_TOE - 10.3))  # from here up it rises more gently, still not level, to the landing's end (chosen)
STAIR_HEAD = STAIR_V[1] - LANDING - INTO  # where it reaches the height it has along the walls
IN_W, IN_E, IN_BACK = WEST + INTO, EAST - INTO, BACK + INTO  # it ends just inside the walls


def bank_plan():
    """The bank's corners: its toe, the same line at its lowest slope, its line inside the walls, and the points between."""
    (_, east), (west, inner) = STAIRS
    toe = [(IN_W, STAIR_TOE), (inner, STAIR_TOE), *rounded([(west, STAIR_TOE), *TOE, (east, STAIR_TOE)]), (IN_E, STAIR_TOE)]
    wall = [(IN_E, STAIR_BEND[0]), (IN_E, STAIR_HEAD), (IN_E, 2.5), (IN_E, IN_BACK), (8.5, IN_BACK), (0, IN_BACK), (-8.5, IN_BACK)]
    wall += [(IN_W, IN_BACK), (IN_W, 2.5), (IN_W, STAIR_HEAD), (IN_W, STAIR_BEND[0])]
    heights = {(u, v): z for v, row in TABLE.items() for u, z in zip(TABLE_U, row) if z and not (abs(u) == 20 and v > 8)} | MOVED
    folds = []  # beside the blocks the bank follows the stairs: these lines stay edges of it
    for v, z in ((STAIR_HEAD, AT_WALL), STAIR_BEND):
        heights |= {(u, v): z for u in (east, inner, west)}
        folds += [((IN_E, v), (east, v)), ((IN_W, v), (inner, v)), ((inner, v), (west, v))]
    for u in (east, inner, west):
        folds += [((u, STAIR_TOE), (u, STAIR_BEND[0])), ((u, STAIR_BEND[0]), (u, STAIR_HEAD))]
    return toe, outward(toe, -BELOW / BELOW_SLOPE), wall, heights, folds


def rounded(line):
    """A line of points with its inner corners cut round: each becomes three points of a soft curve."""
    line = [np.array(p, float) for p in line]
    made = [line[0]]
    for before, corner, after in zip(line, line[1:], line[2:]):
        ways = [normalised(other - corner) for other in (before, after)]
        reach = min(4 * TOE_ROUND / np.linalg.norm(sum(ways)), 0.35 * math.dist(before, corner), 0.35 * math.dist(corner, after))
        start, end = (corner + way * reach for way in ways)
        made += [start, start / 4 + corner / 2 + end / 4, end]
    return [tuple(p) for p in [*made, line[-1]]]


def outward(line, distance):
    """An open line of points moved to its right by the same distance all along."""
    line = np.asarray(line, float)
    along = normalised(np.diff(line, axis=0))
    out = np.column_stack([along[:, 1], -along[:, 0]])
    before, after = np.vstack([out[:1], out]), np.vstack([out, out[-1:]])
    return [tuple(p) for p in line + distance * (before + after) / (1 + (before * after).sum(1, keepdims=True))]


def at_wall(wall):
    """The bank's line along the walls with its heights: level, but for the bend beside the stairs."""
    return [(*p, STAIR_BEND[1] if p[1] == STAIR_BEND[0] else AT_WALL) for p in wall]


def bank_faces(toe, low, wall, heights, folds):
    """The bank's top as triangles: the raised earth, cut along the folds, and the strip on below the ground."""
    ring = [(*p, 0.0) for p in toe] + at_wall(wall)
    points = np.array(ring + [(*p, z) for p, z in heights.items()], float)
    known = lambda p: int(np.argmin(np.linalg.norm(points[:, :2] - np.asarray(p, float)[:2], axis=1)))
    edges = [(n, (n + 1) % len(ring)) for n in range(len(ring))] + [(known(p), known(q)) for p, q in folds]
    found, _, faces, *_ = delaunay_2d_cdt([tuple(p[:2]) for p in points], edges, [], 0, 1e-6)
    top = [[points[known(found[i])] for i in face] for face in faces]
    top = [face for face in top if inside(np.mean(face, axis=0), ring)]
    for a, b, c, d in zip(lift(toe, 0), lift(toe[1:], 0), lift(low[1:], BELOW), lift(low, BELOW)):
        top += [[a, c, b], [a, d, c]]
    turned = lambda face: np.cross(face[1] - face[0], face[2] - face[0])[2] < 0
    return [face[::-1] if turned(face) else face for face in top]


def half_upright(slope):
    """The way halfway between a slope's own outward way and straight up."""
    return normalised(normalised(slope) + [0, 0, 1])


def build_bank():
    """The earth round three sides of the base building: one closed shape with a soft top that goes on 0.5 m below the ground.

    The top is lit as if it sloped half as much: the satellite picture beside it has one tone whichever way the ground falls.
    """
    toe, low, wall, heights, folds = bank_plan()
    faces = bank_faces(toe, low, wall, heights, folds)
    key = lambda p: tuple(np.round(p, 3))
    slopes = {}
    for a, b, c in faces:
        for p in (a, b, c):
            slopes[key(p)] = slopes.get(key(p), 0) + np.cross(b - a, c - a)
    solid = Solid("bank")
    for face in faces:
        solid.face(face, "earth", [(p[0] / EARTH_TILE, p[1] / EARTH_TILE) for p in face], [half_upright(slopes[key(p)]) for p in face])
    ring = [*lift(low, BELOW), (*toe[-1], 0.0), *at_wall(wall), (*toe[0], 0.0)]
    for p, q in zip(ring, ring[1:] + ring[:1]):
        upright(solid, p, q, [SKIRT, p[2]], [SKIRT, q[2]], "earth", lambda c: ((c[0] + c[1]) / EARTH_TILE, c[2] / EARTH_TILE))
    solid.flat(ring, lambda x, y: SKIRT, "earth", up=False, uv=lambda c: (c[0] / EARTH_TILE, c[1] / EARTH_TILE))
    return solid


# ================================================================ images and materials
def linear(key):
    return textures.to_linear(textures.rgb(PAINTS[key][1] if key in PAINTS else key))


def soft_noise(size, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways. Its patches are about reach pixels across."""
    steps = np.fft.fftfreq(size) * size
    fall = np.exp(-((steps[:, None] ** 2 + steps[None, :] ** 2) * (reach / size) ** 2) / 2)
    fall[(np.abs(steps) < 3)[:, None] & (np.abs(steps) < 3)[None, :]] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def wave(reach):
    """Even noise from -1 to 1 along one row of the sheet, which wraps."""
    steps = np.fft.fftfreq(SHEET) * SHEET
    made = np.fft.ifft(np.fft.fft(rng.standard_normal(SHEET)) * np.exp(-((steps * reach / SHEET) ** 2) / 2)).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def draw_tile():
    """Half a side of the shaft by one course: level joint at the foot, upright joint at the left edge, faint boards in the relief."""
    line = lambda joint, size: textures.line(TILE, 0, joint[1] / 2 * TILE / size - 1, 2)
    level, upright_line = line(LEVEL_JOINT, COURSE), line(UPRIGHT_JOINT, TILE_WIDE)
    face = linear("shaft") / MIDDLE_TONE
    board = (np.arange(TILE) * BOARDS // TILE).astype(int)
    tone = 1 + 0.010 * soft_noise(TILE, 60) + (0.012 * (rng.random(BOARDS) - 0.5))[board][:, None]
    colour = textures.to_srgb(np.minimum(face * tone[:, :, None], 1))
    for amount, part in ((level[:, None] * np.ones((1, TILE)), LEVEL_JOINT[0]), (upright_line[None, :] * np.ones((TILE, 1)), UPRIGHT_JOINT[0])):
        colour = textures.blend(colour, textures.to_srgb(face) * part, amount)
    marks = sum(textures.line(TILE, (n + 0.5) * TILE / BOARDS, 0.5, 2) for n in range(BOARDS))
    relief = -BOARD_DEEP * marks[:, None] - 0.004 * np.maximum(level[:, None], upright_line[None, :])
    return colour, textures.normal_map(relief * np.ones((TILE, TILE)), TILE_WIDE, COURSE)


def draw_earth():
    """Dry earth: soft mottling, no single mark of which stands out."""
    tone = 1 + 0.18 * soft_noise(TILE, 22) + 0.13 * soft_noise(TILE, 70)
    return textures.to_srgb(np.minimum(linear("earth") * tone[:, :, None], 1))


def streaked(high, joint=None):
    """A row of concrete with faint upright streaks from its top, which fade out before its foot. joint is a level joint, metres under the top."""
    depth = (high - 0.5 - np.arange(high)) / high * STREAK_HIGH
    much = np.clip(0.55 * wave(5) + 0.45 * wave(28) + 0.15, 0, 1)
    length = np.clip(1.15 + 0.6 * wave(12), 0.5, 1.9)
    fade = np.clip(1 - depth[:, None] / length[None, :], 0, 1)
    row = linear("concrete") * (1 - STREAK * much[None, :] * fade)[:, :, None]
    if joint:
        part, wide = LEVEL_JOINT
        amount = np.clip((wide / 2 + 0.005 - np.abs(depth - joint)) / 0.01, 0, 1)
        row *= (1 - (1 - part**2.2) * amount)[:, None, None]
    return row


def jointed(key, high, count, joint, side):
    """A row with so many panels, each with a tone of its own, and an upright joint of colour joint between them. side is its length in metres."""
    tones = np.array([0.98, 1.02, 0.965, 1.0])[:count][(np.arange(SHEET) * count // SHEET)]
    mottled = 1 + 0.025 * soft_noise(SHEET, 40)[:high]
    row = linear(key) * (tones[None, :] * mottled)[:, :, None]
    half = UPRIGHT_JOINT[1] / 2 * SHEET / side - 0.5
    lines = sum(textures.line(SHEET, n * SHEET / count, half, 1) for n in range(1, count))
    return textures.blend(row, joint, np.tile(np.clip(lines, 0, 1), (high, 1)))


def draw_sheet():
    """The sheet of long rows, the cab's glass and plain spots: colour, and light at night. Each piece runs on half way to the next."""
    colour, glow = np.tile(linear("concrete"), (SHEET, SHEET, 1)), np.zeros((SHEET, SHEET, 3))
    high = {name: size for name, (_, size) in ROWS.items()}
    drawn = {
        "beam": streaked(high["beam"]),
        "block": streaked(high["block"], BLOCK_TOP - BLOCK_JOINT),
        "upper": jointed("red", high["upper"], 4, linear(BAND_JOINT), TURN * (HEAD[1] + RIM[1])),
        "lower": jointed("red", high["lower"], 4, linear(BAND_JOINT), TURN * (BAND_FOOT[1] + SILL[1])),
        "setback": jointed("concrete", high["setback"], 3, linear("concrete") * UPRIGHT_JOINT[0] ** 2.2, 2 * TURN * WALL_FOOT[1]),
    }
    for name, row in drawn.items():
        foot = ROWS[name][0]
        colour[foot - GUTTER : foot + high[name] + GUTTER] = np.pad(row, ((GUTTER, GUTTER), (0, 0), (0, 0)), mode="edge")
    left, length, foot, tall = RAMP
    up = np.clip((np.arange(length + 2 * GUTTER) - GUTTER) / length, 0, 1)[None, :, None]
    spot = (slice(foot - GUTTER, foot + tall + GUTTER), slice(left - GUTTER, left + length + GUTTER))
    colour[spot] = textures.to_linear(textures.rgb(PAINTS["cab"][1]) * (1 - up) + textures.rgb(CAB_HEAD) * up)
    glow[spot] = np.array(CAB_LIGHT[0]) * (1 - up) + np.array(CAB_LIGHT[1]) * up
    for name, u in SPOTS.items():
        middle, reach = round(u * SHEET), SPOT_HALF + GUTTER
        spot = (slice(SPOT_ROW - reach, SHEET), slice(middle - reach, middle + reach))
        colour[spot] = linear(SPOT_PAINT.get(name, name))
        if name == "entry":
            glow[spot] = ENTRY_LIGHT
    return textures.to_srgb(np.minimum(colour, 1)), textures.to_srgb(glow)


def make_materials():
    """The shaft and the earth have tiles of their own, all that is drawn otherwise reads the sheet, and the rest are one colour each."""
    tile = dict(zip(("base", "normal"), draw_tile()))
    sheet = dict(zip(("base", "glow_image"), draw_sheet()))
    tile = {kind: textures.image(f"shaft_{kind}", pixels, data=kind == "normal") for kind, pixels in tile.items()}
    sheet = {kind: textures.image(f"sheet_{kind}", pixels) for kind, pixels in sheet.items()}
    images = {"shaft": tile, "cab": sheet, "glass": sheet, "lamp": {"glow": RED_LIGHT}, "earth": {"base": textures.image("earth", draw_earth())}}
    images |= {key: {"base": sheet["base"]} for key in ("concrete", "red", "dark")}
    made = {}
    for key, (name, colour, rough, shine) in PAINTS.items():
        own = images.get(key, {})
        made[key] = textures.material(name, "#FFFFFF" if "base" in own else colour, rough, reflection=shine, **own)
    return made


def build():
    solids = [build_shell(), *build_bars(), build_ceiling(), *build_walkway(), *build_roof(), build_base()]
    solids += [build_block("east block", (BLOCK_IN[1], EAST), True), build_block("west block", (WEST, BLOCK_IN[0]), False)]
    solids += [*(build_stairs(u) for u in STAIRS), *build_handrail(), *(box("box on the roof", u, v, foot, top, "pale") for u, v, foot, top in BOXES)]
    if BANK:
        solids.append(build_bank())
    return to_object("ksmf tower", [settle(solid) for solid in solids], make_materials())


# ================================================================ measures
def far(probe, k, z, s=0.3):
    """How far from the axis side k stands at a height, met from close outside it, inside the walkway's rail."""
    out, _ = facing(k)
    start = 4.9 if EDGE[0] < z < BAND_FOOT[0] else 7.0 if z > EDGE_FOOT[0] else 4.6
    return float(probe.hit(on_side(k, start, s, z), -out)[0] @ out)


def down(probe, u, v, top=90):
    return float(probe.hit((u, v, top), (0, 0, -1))[0][2])


def pieces(model):
    """Every closed shape of the model: its material and its corners."""
    kind = lambda part: model.materials[model.material[part["triangles"][0]]]["name"]
    return [(kind(part), model.corners[part["triangles"]].reshape(-1, 3)) for part in measure.shells(model)]


def units(corners):
    """The outward way of each triangle."""
    return normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))


def measure_box(report, model):
    """Test 3. The bank goes on below the ground past its toe, so its line at the ground is measured in measure_bank."""
    points = model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    report.near("lowest", low[2], SKIRT, 0.01)
    report.near("highest", high[2], 46.2, 0.25)
    past = -BELOW / BELOW_SLOPE if BANK else 0
    ends = (-31.8 - past, 38 + past, -29 - past) if BANK else (STAIRS[1][0], STAIRS[0][1], -EDGE[1] * CORNER)
    for name, value, target in zip(("X from", "X to", "Y from"), (low[0], high[0], low[1]), ends):
        report.size(f"bounding box, {name}, the bank's lowest slope included", value, target)
    report.near("bounding box, Y to", high[1], FRONT, 0.01)


def measure_shaft(report, model, probe):
    """Tests 4, 5 and 14."""
    for z, target in ((7, 2.95), (20, 2.92), (32, 2.90), (37.19, 3.15)):
        found = [far(probe, k, z, -0.6) for k in range(5)]
        report.size(f"shaft at {z} m, axis to the middle of a side", np.mean(found), target)
        report.at_most(f"shaft at {z} m, spread of its five sides", max(found) - min(found), 0.01)
    off = []
    for k, wanted in enumerate((28, 316, 244, 172, 100)):
        way = units(model.corners[[probe.hit(on_side(k, 4.6, -0.6, 15), -facing(k)[0])[2]]])[0]
        off.append(abs((AXIS - math.degrees(math.atan2(way[1], way[0])) - wanted + 180) % 360 - 180))
    report.at_most("shaft's sides, farthest from bearings 28, 100, 172, 244 and 316, degrees", max(off), 0.5)
    vents = [q for name, q in pieces(model) if name == "pale_box" and q[:, 2].min() > 8]
    report.near("vents", len(vents), 4, 0)
    middles = sorted((q.min(0)[2] + q.max(0)[2]) / 2 for q in vents)
    report.at_most("vents, farthest from their heights", max(abs(a - b) for a, b in zip(middles, sorted(VENTS))), 0.05)
    report.at_most(
        "vents, farthest from u -0.25 on the side at 316",
        max(max(abs(np.ptp(q[:, 0]) / 2 + q[:, 0].min() + 0.25), 2.8 - q[:, 1].min()) for q in vents),
        0.05,
    )


def measure_cab(report, probe):
    """Tests 6, 7 and 8."""
    report.size("roof rim, top", down(probe, *on_side(0, 4.67, 0.3, 0)[:2]), 43.1)
    report.size("roof rim, a", np.mean([far(probe, k, 43.08) for k in range(5)]), 4.75)
    report.size("roof deck, edge", down(probe, *on_side(0, 3.97, 0.3, 0)[:2]), 42.75)
    report.size("middle box, top", down(probe, 0, 0), 43.45)
    for name, z, target in (
        ("glass foot", 39.56, 3.70),
        ("glass head", 41.79, 4.33),
        ("lower band's foot", 38.71, 3.55),
        ("set-back wall", 38, 3.20),
    ):
        report.size(f"{name}, middle of a side", np.mean([far(probe, k, z) for k in range(5)]), target)
    panes = [probe.hit(on_side(k, 7, s, 40.6), -facing(k)[0])[1] for k in range(5) for s in (-1.4, 1.4)]
    report.near("panes", panes.count("cab_glass"), 10, 0)
    report.size("walkway deck", down(probe, *on_side(2, 4.9, 0.4, 0)[:2]), 37.35)
    report.size("walkway deck, outer edge", np.mean([far(probe, k, 37.3) for k in range(5)]), 5.20)
    report.size("walkway, top rail", down(probe, *on_side(2, POST_A, 0.4, 0)[:2]), 38.5)
    met = [probe.hit(spot + way * 1.0 + [0, 0, 38.2], -way) for spot, way, *_ in post_places()]
    near = [h is not None and h[1] == "steel_brown" and math.dist(h[0][:2], spot[:2]) < 0.05 for h, (spot, *_) in zip(met, post_places())]
    report.near("walkway, posts", sum(near), 30, 0)


def measure_walkway_beams(report, model):
    """The beams under the walkway: where they end."""
    feet = sorted(q[:, 2].min() for name, q in pieces(model) if name == "steel_brown" and q[:, 2].max() < 37.3)
    report.near("walkway, beams under the deck", len(feet), 30, 0)
    report.near("walkway, lowest beam at a corner", feet[0], CORNER_BEAM_FOOT, 0.005)
    report.near("walkway, lowest beam between corners", feet[5], BEAM_FOOT, 0.005)


def look_from(probe, eye, turn, up):
    """The first thing within 10 m of the eye in a direction, in degrees."""
    t, e = math.radians(turn), math.radians(up)
    return probe.hit((0, 0, eye), (math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)), 10)


def is_bar(hit):
    """Whether a ray met a window bar: brown, inside the walkway's posts, and over the deck's top or in it."""
    return hit is not None and hit[1] == "steel_brown" and a_of(hit[0]) < 4.45 and (a_of(hit[0]) < WALL_FOOT[1] or hit[0][2] > EDGE[0] + 0.05)


def measure_bars(report, model, probe):
    """Test 9: each bar without a gap from the ceiling to its foot behind the lower band, and where that foot stands.

    They are seen from the first of EYES alone, at which the manifest holds the camera with terrain flattening on and off.
    """
    turns = [(-18 + 36 * n, CORNER if n % 2 == 0 else 1.0) for n in range(10)]
    heights, eye, at_heights, whole = (38.9, 39.3, 40.5, 41.6), EYES[0], 0, 0
    for turn, far_out in turns:
        aims = [between(SILL, HEAD, z)[1] * far_out if z > SILL[0] else UNDER_A * far_out for z in heights]
        at_heights += all(is_bar(look_from(probe, eye, turn, math.degrees(math.atan2(z - eye, a)))) for z, a in zip(heights, aims, strict=True))
        low = math.degrees(math.atan2(UNDER_FOOT + 0.04 - eye, (UNDER_A - BAR_DEEP / 2) * far_out))
        high = math.degrees(math.atan2(CEILING[0] - eye, CEILING[1] * far_out))
        rays = np.arange(low, high, 0.15)  # 0.01 m at the bars
        whole += all(is_bar(look_from(probe, eye, turn + side, up)) for up in rays for side in (-0.5, 0, 0.5))
    report.near("window bars met at 38.9, 39.3, 40.5 and 41.6 m", at_heights, 10, 0)
    report.near(f"window bars without a gap from 38.8 m to the ceiling, seen from {eye} m", whole, 10, 0)
    steel = [q for name, q in pieces(model) if name == "steel_brown" and a_of(q.mean(0)) < SILL[1] and q[:, 2].max() < HEAD[0]]
    feet = [q for q in steel if q[:, 2].min() > EDGE[0] + 0.05 and q[:, 2].max() > SILL[0]]
    report.near("window bars that end behind the lower band", len(feet), 10, 0)
    report.near("window bars that go down to the deck", sum(q[:, 2].min() < EDGE[0] + 0.05 and q[:, 2].max() > SILL[0] for q in steel), 0, 0)
    report.at_most("window bars, farthest foot from 38.76 m", max((abs(q[:, 2].min() - UNDER_FOOT) for q in feet), default=9), 0.03)
    spots = [a_of(q.mean(0)) for q in feet]
    report.at_least("window bars, least a of a foot", min(spots, default=0), UNDER_ROOM[0])
    report.at_most("window bars, most a of a foot", max(spots, default=9), UNDER_ROOM[1])
    measure_bar_faces(report, model, probe, turns)


def measure_bar_faces(report, model, probe, turns):
    """The pale strip up the outer face of a middle bar, and the one level normal of the inner faces of all three bars in a line."""
    steps = np.arange(-0.0995, 0.1, 0.001)
    strips, edges = [], []
    for k in range(5):
        met = [probe.hit(on_side(k, 7, s, 40.6), -facing(k)[0])[1] for s in steps]
        strips.append(met.count("base_concrete") / 1000)
        edges += [met[:100].count("steel_brown") / 1000, met[100:].count("steel_brown") / 1000]
    report.near("window bars, narrowest pale strip", min(strips), BAR_STRIP, 0.002)
    report.near("window bars, widest pale strip", max(strips), BAR_STRIP, 0.002)
    report.near("window bars, narrowest edge of steel beside it", min(edges), (MIDDLE_BAR - BAR_STRIP) / 2, 0.002)
    at_corner = [probe.hit(normalised(five(SILL)[k] * [1, 1, 0]) * 7 + [0, 0, 40.6], -five((0, 1))[k])[1] for k in range(5)]
    report.near("window bars on the corners, plain steel outside", at_corner.count("steel_brown"), 5, 0)
    off = []
    for turn, far_out in turns:
        level = -np.array([math.cos(math.radians(turn)), math.sin(math.radians(turn)), 0])
        for z, a in ((38.9, UNDER_A), (40.5, between(SILL, HEAD, 40.5)[1]), (42.0, CEILING[1])):  # one of each of the three bars
            hit = look_from(probe, EYES[0], turn, math.degrees(math.atan2(z - EYES[0], a * far_out)))
            off.append(math.degrees(math.acos(np.clip((model.normals[hit[2]] @ level).min(), -1, 1))) if is_bar(hit) else 90)
    report.at_most("window bars, inner faces: farthest normal from level and toward the axis, degrees", max(off), 0.5)


def measure_view(report, model, probe):
    """Tests 10, 11 and 12: what stands before the controller's eye, from both heights."""
    steel = lambda h: h[1] == "steel_brown"
    whip = lambda h: h[1] == "dark_gap" and a_of(h[0]) > 4.9 and h[0][2] < 40.3
    for eye in EYES:
        ahead = [look_from(probe, eye, turn, up) for turn in range(0, 360, 2) for up in range(-3, 15)]
        # The brief's tallest whips on the walkway end 0.02 and 0.12 m under the eye: they pass 3 degrees below the horizon.
        wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h in ahead if h and not (is_bar(h) or whip(h))})
        report.near(f"rays from {eye} m, 3 below to 14 above, that meet anything but bars and the walkway's whips: {wrong}", len(wrong), 0, 0)
        report.near(f"rays from {eye} m, level to 14 above, that meet a whip", sum(bool(h and whip(h) and h[0][2] >= eye) for h in ahead), 0, 0)
        below = [look_from(probe, eye, turn, -low) for turn in range(0, 360, 2) for low in range(4, 26)]
        wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h in below if h and not (steel(h) or whip(h))})
        report.near(f"rays from {eye} m, 4 to 25 below, that meet anything but bars, rails, posts, whips and deck: {wrong}", len(wrong), 0, 0)
        above = [look_from(probe, eye, turn, up) for turn in range(0, 360, 2) for up in range(33, 90, 3)]
        report.near(f"rays from {eye} m, over the ceiling's edge, that miss it", sum(h is None or h[1] != "dark_gap" for h in above), 0, 0)
    p, way = model.corners, units(model.corners)
    near = (np.linalg.norm(p[:, :, :2], axis=2).max(1) < 5) & (p[:, :, 2].min(1) >= 37.5) & (p[:, :, 2].max(1) <= 42.1)
    near &= model.material != model.material_named("steel_brown")
    wall = (p[:, :, 2].min(1) >= 37.34) & (p[:, :, 2].max(1) <= 43.0) & (np.linalg.norm(p[:, :, :2], axis=2).max(1) < 6) & (np.abs(way[:, 2]) < 0.9)
    wall &= np.isin(model.material, [model.material_named(name) for name in ("base_concrete", "red_band", "cab_glass")])
    for eye in EYES:
        front = np.einsum("ij,ij->i", way, np.array([0, 0, eye]) - p[:, 0]) > 1e-6
        report.near(f"faces of the cab turned to the eye at {eye} m, bars and rails apart", int(((near | wall) & front).sum()), 0, 0)


def measure_roof(report, model):
    """Tests 13 and 21."""
    parts = pieces(model)
    thin = [q for name, q in parts if name == "dark_gap" and np.ptp(q[:, 0]) < 0.12 and np.ptp(q[:, 2]) > 1]
    for name, group, count, places in (
        ("roof", [q for q in thin if q[:, 2].min() > 42 and q[:, 2].max() > 45], 5, WHIPS),
        ("walkway", [q for q in thin if q[:, 2].min() < 38], 5, WALK_WHIPS),
    ):
        tips = sorted(float(q[:, 2].max()) for q in group)
        report.near(f"whips on the {name}", len(group), count, 0)
        report.at_most(
            f"whips on the {name}, farthest tip from its height", max(abs(a - b) for a, b in zip(tips, sorted(w[2] for w in places))), 0.01
        )
    lamps = [q for name, q in parts if name == "obstruction_light"]
    report.near("red lamps", len(lamps), 2, 0)
    report.at_most("red lamps, farthest centre from 44.0 m", max(abs((q.min(0) + q.max(0))[2] / 2 - LAMP_Z) for q in lamps), 0.01)
    report.at_most("red lamps, farthest size from 0.5 m", max(abs(np.ptp(q[:, 2]) - LAMP_SIZE) for q in lamps), 0.02)
    by_factor = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"materials that give light by factor: {by_factor}", int(by_factor == ["obstruction_light"]), 1, 0)


def measure_base(report, probe):
    """Tests 15 and 16."""
    for name, u, v, target in (
        ("base roof, ridge", 0, 15, 3.67), ("base roof, u 13", 13, 12, 3.45), ("front beam, top", 6, 22.72, 4.35), ("handrail", 6, 22.65, 4.7),
        ("east block", 16, 14, 5.6), ("west block", -16, 14, 5.6), ("box beside the shaft", 0, 5, 5.6), ("plant", -13.5, 3, 5.25),
        ("lower plant", -10, 3, 4.85), ("box on the south corner", -16, -4.2, 4.0), ("stairs, top", 18.5, 9.6, 3.5),
        ("stairs, west, top", -20, 9.6, 3.5),
    ):  # fmt: skip
        report.near(name, down(probe, u, v, 30), target, 0.1)
    report.near("front beam, foot", probe.hit((5, 22.79, 1), (0, 0, 1))[0][2], SOFFIT, 0.01)
    report.near("front beam, face", probe.hit((5, 30, 3), (0, -1, 0))[0][1], FRONT, 0.01)
    front = lambda u, z=1.2: probe.hit((u, 30, z), (0, -1, 0))
    wall = [front(u)[0][1] for u in (12, 5, -1, -7, -13)]
    report.near("recess, back wall behind the beam's face, least", FRONT - max(wall), RECESS, 0.01)
    report.near("recess, back wall behind the beam's face, most", FRONT - min(wall), RECESS, 0.01)
    piers = [front(u) for u in PIERS]
    report.near("recess, piers", sum(h[1] == "base_concrete" and abs(h[0][1] - PIER_FRONT) < 0.01 for h in piers), 4, 0)
    panes = [[front(u)[1] for u in (start + 0.2, (start + end) / 2, end - 0.2)] for start, end in PANES]
    report.near("recess, panes with one bar in the middle", panes.count(["base_glass", "steel_brown", "base_glass"]), 4, 0)
    door = [probe.hit((17.7, v, z), (-1, 0, 0))[1] for v in (17.6, 19.0) for z in (0.3, 2.1)]
    report.near("side door, places on it that are brown and not buried", door.count("steel_brown"), 4, 0)


def measure_bank(report, model):
    """Tests 18, 19 and the rest of 3, on the bank's own faces."""
    earth = model.corners[model.material == model.material_named("bank_earth")]
    tree = BVHTree.FromPolygons(earth.reshape(-1, 3).tolist(), np.arange(3 * len(earth)).reshape(-1, 3).tolist())
    height = lambda u, v: (tree.ray_cast(Vector((u, v, 20)), Vector((0, 0, -1)))[0] or Vector((0, 0, 0))).z
    report.at_most("bank, triangles", len(earth), 600)
    off = {(u, v): height(u, v) - z for v, row in TABLE.items() for u, z in zip(TABLE_U, row) if z is not None}
    off = {place: abs(miss) if TABLE[place[1]][TABLE_U.index(place[0])] or miss > 0 else 0.0 for place, miss in off.items()}
    worst = max(off, key=off.get)
    report.at_most(f"bank, farthest from the height table, at {worst}", off[worst], 0.25)
    walls = [(u, BACK - 0.01) for u in np.arange(-15, 17, 0.5)] + [
        (side, v) for side in (WEST - 0.01, EAST + 0.01) for v in np.arange(BACK + 0.1, STAIR_HEAD, 0.5)
    ]
    along = [height(*place) for place in walls]
    report.near("bank at the walls, lowest", min(along), AT_WALL, 0.05)
    report.near("bank at the walls, highest", max(along), AT_WALL, 0.05)
    report.at_least("bank at the walls, least under the roof's edge", min(roof_at(*place) - z for place, z in zip(walls, along)), 0.02)
    toe = bank_plan()[0]
    ends = np.array(toe)
    for name, value, target in (("u from", ends[:, 0].min(), -32), ("u to", ends[:, 0].max(), 38), ("v from", ends[:, 1].min(), -29)):
        report.size(f"bank's toe, {name}", value, target)
    middles = [(np.add(p, q) / 2) for p, q in pairwise(toe)]
    report.at_most("bank at its toe, farthest from the ground", max(abs(height(*p)) for p in middles), 0.03)
    past = [height(*p) for p in ((np.add(p, q) / 2) for p, q in pairwise(outward(toe, 0.5)))]
    report.at_least("bank 0.5 m outside its toe, lowest", min(past), -0.6)
    report.at_most("bank 0.5 m outside its toe, highest", max(past), -0.2)
    way = units(earth)
    steep = np.degrees(np.arccos(way[(earth[:, :, 2].min(1) > SKIRT + 0.1) & (way[:, 2] > 0.01), 2]))
    report.at_most("bank, steepest face but for the skirt, degrees", steep.max(), 45)
    top = np.flatnonzero(model.material == model.material_named("bank_earth"))[way[:, 2] > 0.01]
    corners, normals = model.corners[top].reshape(-1, 3), normalised(model.normals[top].reshape(-1, 3))
    _, same = np.unique(corners, axis=0, return_inverse=True)
    slopes = np.zeros((same.max() + 1, 3))
    p = model.corners[top]
    np.add.at(slopes, same.ravel(), np.repeat(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), 3, axis=0))
    off = np.degrees(np.arccos(np.clip((half_upright(slopes)[same.ravel()] * normals).sum(1), -1, 1)))
    report.at_most("bank, farthest normal from halfway between slope and upright, degrees", off.max(), 0.5)


def share_corner(one, other):
    """Whether two triangles meet in a corner, as the faces on both sides of a fold do."""
    return bool((np.linalg.norm(one[:, None] - other[None, :], axis=2) < 1e-3).any())


def measure_levels(report, model):
    """Test 20: level faces of bank and roofs, and what lies parallel to them within 0.02 m, of whatever shape."""
    way, p, near = units(model.corners), model.corners, 0
    tree = BVHTree.FromPolygons(p.reshape(-1, 3).tolist(), np.arange(3 * len(p)).reshape(-1, 3).tolist())
    level = np.isin(model.material, [n for n, made in enumerate(model.materials) if made["name"] in ("bank_earth", "matt_top")]) & (
        np.abs(way[:, 2]) > 0.99
    )
    for t in np.flatnonzero(level):
        for spot in (p[t].mean(0), *(p[t] * 0.8 + p[t].mean(0) * 0.2)):
            others = [i for _, _, i, _ in tree.find_nearest_range(Vector(spot), 0.02) if i != t and not share_corner(p[i], p[t])]
            near += any(abs(way[i] @ way[t]) > 0.99 and abs((p[i][0] - spot) @ way[t]) > 1e-4 for i in others)
    report.near("places on level faces of bank and roofs within 0.02 m of another level face", near, 0, 0)


def measure_colour(report, model, look, probe):
    """Every material as the brief's table has it, the colours as they stand in the file, and test 17."""
    pictures = {"shaft_concrete": 2, "base_concrete": 1, "red_band": 1, "cab_glass": 2, "base_glass": 2, "dark_gap": 1, "bank_earth": 1}
    for name, _, rough, shine in PAINTS.values():
        if name == "bank_earth" and not BANK:
            continue
        made = model.materials[model.material_named(name)]
        paint = made["pbrMetallicRoughness"]
        specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), rough, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], shine, 0.01)
        held = ("baseColorTexture" in paint) + ("normalTexture" in made) + ("emissiveTexture" in made)
        report.near(f"{name}: pictures", held, pictures.get(name, 0), 0)
    on_wall = lambda k, z, s=0.6: probe.hit(on_side(k, 7.0 if z > 37.2 else 4.6, s, z), -facing(k)[0])
    front = lambda u, z: probe.hit((u, 30, z), (0, -1, 0))
    above = lambda u, v: probe.hit((u, v, 90), (0, 0, -1))
    ramp = lambda z: textures.rgb(PAINTS["cab"][1]) + (textures.rgb(CAB_HEAD) - textures.rgb(PAINTS["cab"][1])) * (z - SILL[0]) / (HEAD[0] - SILL[0])
    tone = lambda key: textures.rgb(PAINTS[key][1] if key in PAINTS else key)
    for name, hit, wanted in (
        ("pale line under the glass", on_wall(0, 39.51), tone("#A59A89")), ("pale line over the glass", on_wall(0, 41.84), tone("#A59A89")),
        ("pale strip on a window bar", on_wall(0, 40.6, 0.0), tone("#A59A89")), ("steel beside it", on_wall(0, 40.6, 0.06), tone("steel")),
        ("cab glass at 39.7 m", on_wall(0, 39.7), ramp(39.7)), ("cab glass at 41.6 m", on_wall(0, 41.6), ramp(41.6)),
        ("joint of the upper band", on_wall(0, 42.5, 0.0), tone(BAND_JOINT)), ("walkway's edge", on_wall(0, 37.28), tone("steel")),
        ("roof rim", above(*on_side(0, 4.67, 0.3, 0)[:2]), tone(CAB_ROOF)), ("base roof", above(8, 12), tone("matt")),
        ("dark wall", front(-0.5, 1.2), tone("dark")), ("pane", front(-4.5, 1.2), tone("glass")),
        ("whip", probe.hit((-9, 4.0, 45), (1, 0, 0)), tone("#7F858A")),
    ):  # fmt: skip
        report.at_most(f"{name}: farthest channel from the brief's colour, of 255", measure.farthest(look.base(hit), wanted), 3)
    red = [look.base(on_wall(k, z, s)) for k in range(5) for z in (39.1, 42.5) for s in (-1.9, -0.5, 0.5, 1.9)]
    report.at_most("red bands, median: farthest channel from the paint, of 255", measure.farthest(np.median(red, axis=0), tone("red")), 6)
    shaft = [look.base(on_wall(k, z, s)) for k in range(5) for z in (9, 12, 14.5, 17, 19.5, 22, 24.5, 27) for s in (-1.2, 1.2)]
    report.at_most(
        "shaft, median: farthest channel from the paint, of 255", measure.farthest(np.median(shaft, axis=0) / MIDDLE_TONE, tone("shaft")), 6
    )
    glass = [measure.lightness(look.base(front(start + 0.4, 1.2))) for start, _ in PANES]
    beside = [measure.lightness(look.base(front(u, 1.2))) for u in (7.4, 5.0, 1.1, -1.0, -5.3, -7.0, -8.3, -13.5)]
    apart = max(abs(a - b) for a in glass for b in beside)
    report.at_most("recess, glass and dark wall, most L* apart in base colour", apart, 6)
    shine = model.materials[model.material_named("base_glass")].get("extensions", {}).get("KHR_materials_specular", {})
    report.near("recess glass, reflection", shine.get("specularColorFactor", (1, 1, 1))[0], 1, 0.001)
    if BANK:
        ground = np.median([look.base(above(u, v)) for u in np.arange(-26, 10, 1.7) for v in (-7, -11)], axis=0)
        report.at_most("bank, median: farthest channel from the paint, of 255", measure.farthest(ground, tone("earth")), 4)


def measure_night(report, look, probe):
    """The light of the cab and of the one lit bay, and that bars and all other glass give none."""
    for z in (39.7, 40.7, 41.7):
        part = (z - SILL[0]) / (HEAD[0] - SILL[0])
        wanted = np.array(CAB_LIGHT[0]) * (1 - part) + np.array(CAB_LIGHT[1]) * part
        light = look.glow(probe.hit(on_side(0, 7, 0.6, z), -facing(0)[0]))
        report.near(f"cab glass at night at {z} m, farthest channel from the table, parts", np.abs(light / wanted - 1).max(), 0, 0.05)
    front = lambda u, z=1.2: look.glow(probe.hit((u, 30, z), (0, -1, 0)))
    start, end = PANES[ENTRY]
    lit = [front(u, z) for u in (start + 0.2, end - 0.2) for z in (0.5, 1.9)]
    report.near("lit bay, farthest channel from the table, parts", max(np.abs(p / ENTRY_LIGHT - 1).max() for p in lit), 0, 0.04)
    dark = [front(u) for u in ((start + end) / 2, 8.2, -4.0, -9.0, 5.0, 12.0, 6.85)] + [front(3, 3.2)]
    dark += [
        look.glow(probe.hit(on_side(k, 7, s, z), -facing(k)[0])) for k in range(5) for s, z in ((0, 40.6), (0.6, 42.5), (0.6, 39.1), (0.6, 39.51))
    ]
    report.near("light of bars, bands and all other glass", max(p.max() for p in dark), 0, 0)


def pixel(view, point):
    """Where a place falls in a solved photo, in pixels from its left and its top. The view is one of views.photo's."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, [0, 0, 1]))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way = np.asarray(point, float) - view["eye"]
    focal, (over, under) = wide / 2 / math.tan(math.radians(view["view"]) / 2), view.get("shift", (0, 0))
    return np.array([wide / 2 + focal * (way @ right) / (way @ ahead) - over * wide, high / 2 - focal * (way @ up) / (way @ ahead) + under * wide])


def measure_photos(report, probe):
    """The solved cameras put the roof's corners on the photos' own pixels."""
    corner = lambda k: normalised(five(RIM)[k] * [1, 1, 0]) * RIM[1] * CORNER + [0, 0, RIM[0]]
    for name, view, k, wanted in (
        ("photo of 2026, corner at 280", PHOTO, 2, (1025, 852)), ("photo of 2026, corner at 208", PHOTO, 3, (1118, 851)),
        ("FAA photo, corner at 352", PHOTO_FAA, 1, (464, 60)), ("FAA photo, corner at 64", PHOTO_FAA, 0, (334, 119)),
    ):  # fmt: skip
        report.at_most(f"{name}, pixels from its place", math.dist(pixel(view, corner(k)) / view.get("times", 1), wanted), 3)


# Level faces hidden within 0.6 m behind an outer wall that stay: material, and between which heights.
LEVELS_LEFT = (
    ("dark_gap", SOFFIT - 0.01, SOFFIT_IN + 0.01),  # the recess's soffit, which rises 5 cm behind the foot of the beam (brief)
    ("dark_gap", FLOOR - 0.01, FLOOR_IN + 0.01),  # the recess's floor, behind the thin ends of the piers (brief)
    ("steel_brown", EDGE_FOOT[0] - 0.01, EDGE_FOOT[0] + 0.01),  # the deck's own underside, seen from below between its beams, which hang under it
)


def measure_tower(path, out):
    whole = glb.Glb(path)
    model = without_clear_panes(whole)
    report, probe, look = measure.Report(), measure.Probe(model), measure.Look(model)
    measure.standard(report, model, 60_000, side=1024, images=5, materials=11)
    report.near("images", len(model.images), 5 if BANK else 4, 0)
    report.near("materials", len(model.materials), 11 if BANK else 10, 0)
    measure_box(report, model)
    measure_shaft(report, model, probe)
    measure_cab(report, probe)
    measure_walkway_beams(report, model)
    measure_bars(report, model, probe)
    measure_view(report, model, probe)
    measure_roof(report, model)
    measure_base(report, probe)
    if BANK:
        measure_bank(report, model)
    measure_levels(report, model)
    measure.hidden_levels(report, model, LEVELS_LEFT)
    measure_colour(report, model, look, probe)
    measure_night(report, look, probe)
    measure_photos(report, probe)
    measure_panes(report, whole, 20, 12)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, AFTERNOON, SOUTH_WEST = (bearing(180), 45), (bearing(225), 35), (bearing(235), 30)
TIMES = 3  # the photo of 2026 shows the tower small: its view is drawn so many times larger
PHOTO = {
    **views.photo((-290.47, 38.99, 21.29), -19.02, 1.40, -0.78, 3818 * TIMES, (3704 * TIMES, 2083 * TIMES), [TIMES * c for c in (940, 780, 1260, 1500)]),
    "light": (bearing(150), 35),
    "times": TIMES,
}  # fmt: skip
PHOTO_FAA = {**views.photo((28.94, 39.68, 1.48), -134.72, 16.55, -0.67, 1262, (1214, 1275)), "shift": (-0.0155, 0.0673), "light": (bearing(80), 35)}
OUTLINE = {"silhouette": True, "overcast": True}
FAR = {"target": (0, 0, 22), "view": 2.2, "size": (1200, 1200), "crop": (0, 0, 1, 0.69), **OUTLINE}  # it ends at the ground, so that no skirt shows
CAB = {"size": (1200, 900), "light": NOON, "view": 60}
VIEWS = {
    "1_photo_2026": PHOTO,
    "2_photo_faa": PHOTO_FAA,
    "7_day_300": {"at": (215, 300, 5), "target": (0, 0, 20), "view": 15, "size": (1200, 1200), "light": SOUTH_WEST},
    "9_plan": {"eye": (0, -2, 300), "yaw": bearing(0), "pitch": -90, "flat": 80, "size": (1400, 1400), "light": NOON},
    "10_across_215": {"at": (215, 3000, 10), **FAR},
    "10_across_305": {"at": (305, 3000, 10), **FAR},
    "11_bank": {"at": (170, 60, 12), "target": (0, -8, 2), "view": 60, "size": (1600, 1000), "light": AFTERNOON},
    "12_card": {"at": (290, 105, 25), "target": (0, 0, 21), "view": 50, "size": (1280, 720), "light": SOUTH_WEST},
    "8_night_1km": {"at": (290, 1000, 40), "target": (0, 0, 22), "view": 10, "size": (1200, 800), "night": True},
    "0_outline_2026": {**PHOTO, **OUTLINE},
    "0_outline_faa": {**PHOTO_FAA, **OUTLINE},
    "c_cab": {"at": (290, 24, 40), "target": (0, 0, 40.2), "view": 34, "size": (1400, 1000), "light": SOUTH_WEST},
    "c_walkway_under": {"at": (300, 16, 30), "target": (0, 0, 37.6), "view": 50, "size": (1400, 1000), "light": SOUTH_WEST},
    "c_walkway_top": {"at": (215, 13, 42), "target": (0, 0, 38.2), "view": 60, "size": (1400, 1000), "light": SOUTH_WEST},
    "c_roof": {"at": (150, 12, 49), "target": (0, 0, 43), "view": 60, "size": (1400, 1000), "light": NOON},
    "c_vent": {"at": (300, 9, 24), "target": (-0.3, 2.9, 22.9), "view": 40, "size": (1000, 800), "light": SOUTH_WEST},
    "c_front": {"eye": (4, 42, 3), "target": (2, 22, 2.4), "view": 60, "size": (1600, 800), "light": (bearing(270), 35)},
    "c_front_west": {"eye": (-24, 34, 4), "target": (-13, 21, 2.5), "view": 50, "size": (1400, 1000), "light": (bearing(270), 35)},
    "c_stairs_east": {"eye": (28, 28, 6), "target": (17.5, 15, 2.2), "view": 50, "size": (1400, 1000), "light": (bearing(20), 40)},
    "c_stairs_west": {"eye": (-31, 24, 7), "target": (-19, 13, 2), "view": 50, "size": (1400, 1000), "light": SOUTH_WEST},
    "c_roof_edge": {"eye": (-27, -16, 8), "target": (-13, -2, 3.6), "view": 55, "size": (1400, 1000), "light": SOUTH_WEST},
    "c_corner_south": {"eye": (27, -15, 7), "target": (15, -2, 3), "view": 55, "size": (1400, 1000), "light": NOON},
    "6_cab_down": {"eye": (0, 0, EYES[0]), "yaw": bearing(230), "pitch": -50, **CAB},
}  # fmt: skip
VIEWS["8_night_300"] = {**VIEWS["7_day_300"], "night": True}
VIEWS["c_front_night"] = {**VIEWS["c_front"], "night": True}
for still, turn in zip("3456", (27.5, 117.5, 207.5, 297.5)):
    VIEWS[f"{still}_cab_{turn:.0f}"] = {"eye": (0, 0, EYES[0]), "yaw": bearing(turn), "pitch": -10, **CAB}
    VIEWS[f"{still}_unflattened_{turn:.0f}"] = {**VIEWS[f"{still}_cab_{turn:.0f}"], "eye": (0, 0, EYES[1])}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    bpy.data.objects.remove(bpy.data.objects[CLEAR_PANES])  # the stills show the tower with its dark glass
    land = views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY_IN_MANIFEST = {
    "id": "tower",
    "role": "tower",
    "modelFile": "tower.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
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
        manifest.install(REPO / "scenery" / "KSMF", "KSMF", path, ENTRY_IN_MANIFEST, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
