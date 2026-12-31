"""KSJC control tower: the square white shaft with its dark strips, the eight-sided cab, and the base building with its yard.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/ksjc/tower.py -- --out .tmp/scenery/ksjc

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together: shaft, walkway, cab and roof deck are one closed shape. Nothing in it caps it inside, so the
controller looks out through the backs of its walls. The base building with its band, recess and piers is a second one.
Bars, ceiling, rail, whips, lamps, roof boxes and the small buildings are closed shapes of their own. After the
export the cab's panes move to a node of their own, and a second node holds the same panes in clear glass. The GLB is
then read back from disk and measured.

Images: shaft_panel alone uses a tile that wraps both ways and holds one panel with the level joint at its foot. The
strips, the cab's panels, the glass and dark_gap read one trim sheet, whose second image is the light at night, in the
cab's glass and the entrance doors. Every other material is one colour. The tones of the panels, the darkening at the
ground and the two tones of matt_top are vertex colour.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (u) points to compass bearing 94, +Y (v) to 4.
The base building has axes of its own, s to bearing 49.5 and t to 319.5; it is built on them and then turned.

Sources in the comments: "brief" is docs/modelling/briefs/ksjc-tower.md. L is lidar, M a photo with a solved camera,
D measured for the brief, F estimated from a photo, S an estimate settled in the brief, "chosen" a choice made here.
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
    prism,
    to_object,
)

# ---------------------------------------------------------------- where it stands
AXIS, BASE_AXIS = 94.0, 49.5  # bearings of +X and of the base building's s (L)
LATITUDE, LONGITUDE = 37.3596745, -121.9316757  # shaft axis at ground (L)
EYE = 25.76  # the eye above the model's ground with terrain flattening on (brief)
EYE_UNFLATTENED = 25.21  # and with it off (brief)
EYES = (EYE_UNFLATTENED, EYE)
# The app adds height to its own field elevation (18.90 m) until it knows the ground it draws under the model, then heightAboveGround to that.
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 21.5, "heightAboveGround": EYE, "heading": 336.6}  # brief
REPLACES = ["way/614129592", "way/614129590", "way/758476470", "way/758476471", "way/758476473", "way/758476474"]  # brief

# ---------------------------------------------------------------- shaft: square, a strip up the middle of each face
SKIRT = -3.0  # look guide, section 8
SHAFT, STRIP = 4.04, 0.6  # half widths (L; L, M)
SOFFIT = 22.8  # at the shaft (M)
JOINTS = (6.05, 9.1, 12.2, 15.3, 18.3, 21.6)  # M
WINDOWS = ((7.1, 8.5), (10.3, 11.6), (13.4, 14.7), (16.5, 17.8), (19.4, 20.6))  # M, F, S
SOUTH, SOUTH_WINDOWS = 3, WINDOWS[-1:]  # D; faces are counted anticlockwise from the east one

# ---------------------------------------------------------------- walkway and cab: height, a (axis to a long side), b (to a short one)
EDGE_FOOT, EDGE = (22.9, 5.40, 5.82), (23.4, 5.40, 5.82)  # M; L
WALL_FOOT, SILL, HEAD = (23.4, 3.54, 3.97), (24.9, 3.90, 4.33), (27.4, 4.50, 4.93)  # L; D; M
FASCIA, COPING_FOOT, COPING = (29.42, 4.99, 5.42), (29.45, 5.22, 5.65), (29.9, 5.10, 5.53)  # D, L; D, L; L
# The deck's edge lies 0.64 m behind the fascia and the deck falls to its middle. At the brief's 4.50 m, 0.29 m behind, the app drew
# it as a line across the fascia, seen from 1 km off and 40 m up (chosen).
RIM_IN, DECK, DECK_MIDDLE = (29.9, 4.95, 5.38), (28.6, 4.15, 4.58), 28.5  # brief; L but for its edge; chosen
CORNER_STRIP = 0.06  # of the paler strip, to either side of a corner of the fascia (D)
SHORT_OUT = 0.43  # b less a, on every level of the cab

# ---------------------------------------------------------------- bars and ceiling
BAR_DEEP, CORNER_BAR, MIDDLE_BAR = 0.10, 0.15, 0.12  # S, S, D
# The cab's wall is not drawn from inside, so a bar that ended at the sill would hang in the air. Glass and wall lean alike: each bar
# runs straight on down the wall and ends so far under the walkway's deck, where the controller sees it stand (chosen).
BAR_UNDER_DECK = 0.03
BAR_FOOT = SILL[0] - WALL_FOOT[0] + BAR_UNDER_DECK  # how far under the glass foot it ends
# Over the glass each bar runs on to the ceiling as a second one, toward the axis, so that from the eye the two read as
# one. It starts so far under the glass head and behind the glass, ends so far over and behind the ceiling's edge, and its
# foot is cut slanting, lower on the controller's side, or he sees the cut as a pale line (chosen, as at KOAK).
LEAN_UNDER, LEAN_BEHIND, LEAN_OVER, LEAN_PAST, LEAN_SLANT = 0.10, 0.10, 0.06, 0.07, 0.05
CEILING_POINT, CEILING_FOLD, CEILING, CEILING_TOP = (28.30, 0.05), (28.05, 2.9), (27.8, 3.99), 28.35  # height and a (brief)

# ---------------------------------------------------------------- rail
RAIL, POST = (24.4, 5.40, 5.82), 0.08  # top, along the deck's edge (L); posts and rail are as thick (brief)
POST_FOOT, POST_INTO = (
    22.95,
    (0.02, 0.06),
)  # the posts are bolted to the walkway's edge; how far they reach into the rail, inside and outside (chosen)

# ---------------------------------------------------------------- roof
ROOF_BOXES = (  # u, v, top (L); where two touch, the lower one ends 3 cm inside the other (brief); undersides 3 cm apart
    ((-3.5, -1.0), (-3.0, 2.0), 29.95, 28.46),
    ((-1.03, 1.03), (0.0, 4.0), 29.9, 28.43),
    ((1.0, 3.9), (-1.0, 1.5), 29.95, 28.40),
    ((0.0, 1.03), (-3.5, 0.03), 29.8, 28.37),
)
WHIPS = (
    (-2.6, 4.9, 33.4), (-4.75, 2.7, 33.4), (-4.9, 1.5, 31.9), (-4.95, -0.1, 32.6), (-4.9, -1.4, 31.2), (-4.8, -2.6, 33.2),
    (-3.8, -3.8, 31.1), (-2.65, -4.7, 33.1), (-1.3, -4.85, 31.8), (1.6, -4.85, 31.8), (2.6, -4.8, 33.1), (-3.7, 3.9, 31.9),
    (-1.5, 4.9, 31.3), (2.6, 4.8, 33.1), (3.6, -4.0, 31.8), (4.85, 2.7, 33.2), (4.85, -2.7, 33.2), (4.9, 0.0, 32.0),
)  # fmt: skip  # u, v and tip (M, D, S)
WHIP_THICK, WHIP_FOOT = 0.06, 29.48  # brief; every foot lies inside the coping's wedge there
LAMPS, LAMP_Z, LAMP_SIZE, LAMP_POST = ((3.85, 3.85), (-3.3, -4.25)), 31.0, 0.5, 0.08  # chosen in the brief

# ---------------------------------------------------------------- base building, on its own axes s and t
BLOCK_S, BLOCK_T, NOTCH = (-30.4, -8.7), (-10.4, 11.5), (1.1, 0.9)  # L
BLOCK_TOP, BAND_FOOT, RECESS, SOFFIT_IN = 4.4, 2.5, 0.8, 2.55  # L; D; I; brief
FLOOR, FLOOR_IN = 0.25, 0.30  # of the recess, at the building's edge and at the wall (brief)
RIM_WIDE, RIM_LOW, VALLEY_S, VALLEY_T, VALLEY = 0.6, 4.37, (-24.0, -14.0), 1.1, 4.13  # brief; L; the valley's ends chosen
# Between which places on each side the recess is open; the rest are piers. South-east, north-east, north-west, south-west.
# The west pier ends where the first pane starts, 0.1 m short of the brief's 1.5 m. Behind the link the recess is closed.
LINK_IN = 0.03  # how far the link hides what is closed behind it, and goes into band and shaft (chosen)
LINK_S, LINK_T, LINK_TOP = (-8.7, -3.0), (1.4, 5.3), 4.3  # L
OPEN_SE, OPEN_NW, OPEN_SW = (-29.0, -10.2), (-29.0, -10.2), (-7.4, 8.5)  # D on the west corner, S
OPEN_NE = ((-7.4, LINK_T[0] + LINK_IN), (LINK_T[1] - LINK_IN, 8.5))  # S
PANE_Z, DOOR_Z = (1.35, 2.5), (FLOOR_IN, 2.5)  # D
# Bars between and round the panes, as flush cells of their own: drawn on the glass they reflect as it does and vanish (chosen).
PANE_BAR, PANE_HEAD, PANE_FOOT = 0.08, 2.46, GROUND_ROWS[3]  # width, half of it on each pane (brief); under the head bar and over the foot bar
GLASS_NW = ((-29.0, -21.9, 6, PANE_Z, "plain"), (-21.9, -19.9, 2, DOOR_Z, "door"), (-19.9, -17.8, 2, PANE_Z, "plain"))  # D: s, how many
GLASS_SW = ((-1.9, 6.1, 4, PANE_Z, "plain"),)  # D, S: t, how many
ROOF_UNIT = ((-12.9, -11.7), (-5.1, -3.8), 4.0, 5.7)  # L; its foot lies in the roof
DISHES, DISH_WIDE, DISH_TOP, DISH_UP = ((-9.4, 8.4), (-9.4, 7.8)), 0.7, 5.4, 40  # D; F; D; degrees over the horizon (chosen)

# ---------------------------------------------------------------- small buildings, on s and t
YARD_S, YARD_T, YARD_TOP, WALL_THICK = (-25.5, -14.7), (-17.3, -10.4), 2.0, 0.2  # L
YARD_UNIT = ((-25.2, -22.6), (-16.8, -12.2), 2.7)  # L
SHED_S, SHED_T, SHED_EAVES, SHED_RIDGE = (-6.0, -2.2), (-8.1, -5.2), 2.4, 2.9  # L
GENERATOR_S, GENERATOR_T, GENERATOR_TOP, GENERATOR_BEVEL = (0.4, 4.6), (-15.2, -11.0), 3.1, 0.4  # L
BINS_S, BINS_T, BINS_TOP = (-2.6, 4.0), (25.4, 29.2), 1.7  # L

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
PAINTS = {
    "shaft": ("shaft_panel", "#D3D4D2", 0.75, 1),  # brief: #E4E5E3, which the app drew up to L* 80 in sun (chosen)
    "strip": ("strip_panel", "#4C4642", 0.60, 1),  # west, north and east; the south one has SOUTH_STRIP
    "body": ("cab_panel", "#605E5C", 0.70, 1),  # coping and corner strips have PALE_COPING
    "cab": ("cab_glass", "#14191C", 0.10, 2),  # at the foot; CAB_HEAD at the head
    # West, north and east windows. With more reflection they mirror the sky and break the dark stripe up.
    "shaft glass": ("shaft_glass", "#14191C", 0.10, 1),
    "glass": ("base_glass", "#2B3138", 0.15, 5.5),
    "band": ("base_band", "#656464", 0.70, 1),
    "brick": ("base_brick", "#6E5F5D", 0.90, 1),
    "matt": ("matt_top", "#CFC9C3", 0.90, 1),  # the lighter of its two tones in every channel: DECK_TONE and ROOF_TONE shade it
    "pale": ("pale_box", "#C3C5C6", 0.85, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),  # whips and lamp posts have GREY
    "lamp": ("obstruction_light", "#C4756F", 0.50, 1),
}
PALE_COPING, CAB_HEAD, GREY = "#8F9295", "#2A3338", "#7F858A"  # brief
SOUTH_STRIP = "#9C8C82"  # brief: #A6958B, which the app drew up to L* 54 in sun (chosen)
DECK_TONE, ROOF_TONE = (textures.to_linear(textures.rgb(c)) / textures.to_linear(textures.rgb(PAINTS["matt"][1])) for c in ("#C9C8C3", "#CFC9BB"))
SHARED = {"south": "strip", "coping": "body", "grey": "dark"}  # names of strips of the sheet that belong to another one's material
RED_LIGHT = (1.0, 0.05, 0.02)  # brief; linear, as the next two
CAB_LIGHT, ENTRY_LIGHT = ((0.044, 0.041, 0.038), (0.030, 0.028, 0.026)), (0.40, 0.336, 0.256)  # at the foot and at the head; brief

# ---------------------------------------------------------------- images
JOINT, JOINT_WIDE, JOINT_DEEP = 0.92, 0.03, 0.004  # of the panel's colour, metres (look guide, section 6), chosen
TONES = np.linspace(0.958, 1.0, 4)  # of a panel, 1.5 L* from first to last (brief)
MIDDLE_TONE = float(TONES.mean())  # the tile is painted lighter by this
TILE, COURSE, HALF_FACE = 512, 3.08, SHAFT - STRIP  # one panel (brief)
FOOT_COURSE = 9.2  # the lowest course is stretched to the skirt's foot, so that no joint falls below 6.05 m (chosen)
UNDER_DECK = 0.92  # of the wall's colour right under the walkway, fading out down to the last joint (look guide, section 8)
SHEET, PER_METRE, GUTTER = 1024, 128, 12  # pixels; per metre of glass
# Glass, one drawing a kind: left, foot, width and height in pixels, and whether it has bars round it.
PANES = {
    "door": (12, 12, 128, 282, False),
    "cab": (164, 12, 96, 340, False),
    "shaft window": (284, 12, 154, 166, True),
    "plain": (462, 12, 64, 64, False),
}
BAR_WIDE = 0.08  # half of it shows round a window of the shaft (brief)
STRIPS = {name: (400 + 64 * n, 440 + 64 * n) for n, name in enumerate(("south", "strip", "body", "coping", "dark", "grey"))}  # rows

rng = np.random.default_rng(625)


# ================================================================ helpers
def eight(level):
    """The eight corners of a level of the cab, anticlockwise from above: side 0 is the long east one, side 1 the short north-east one."""
    z, a, b = level
    c = math.sqrt(2) * b - a
    return [np.array([x, y, z]) for x, y in ((a, -c), (a, c), (c, a), (-c, a), (-a, c), (-a, -c), (-c, -a), (c, -a))]


def on_face(k, out, s, z):
    """A point out from the axis on the way of face k (0 east, 1 north, 2 west, 3 south), s to the right of its middle seen from outside."""
    x, y = ((1, 0), (0, 1), (-1, 0), (0, -1))[k]
    return np.array([x * out - y * s, y * out + x * s, z], float)


def lift(outline, z):
    return [np.array([p[0], p[1], z], float) for p in outline]


def to_model(s, t, z=0.0):
    """A place on the base building's axes, in the model's."""
    turn = math.radians(AXIS - BASE_AXIS)
    return np.array([math.cos(turn) * s - math.sin(turn) * t, math.sin(turn) * s + math.cos(turn) * t, z])


def turned(solid):
    """Turns a shape built on the base building's axes onto the model's."""
    solid.points = [to_model(*p) for p in solid.points]
    solid.triangles = [(ids, material, uvs, [to_model(*n) for n in normals], shades) for ids, material, uvs, normals, shades in solid.triangles]
    return solid


def pane_uv(name, across, up):
    """A place on one of the drawn pieces of glass, both parts from 0 to 1."""
    left, foot, wide, high, _ = PANES[name]
    return ((left + across * wide) / SHEET, (foot + up * high) / SHEET)


def settle(solid):
    """Puts every face made without texture on its material's plain spot, and the cab's glass on its ramp."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material == "cab":
            uvs = [pane_uv("cab", 0.5, (solid.points[i][2] - SILL[0]) / (HEAD[0] - SILL[0])) for i in ids]
        elif material in STRIPS:
            uvs = [(0.5, sum(STRIPS[material]) / 2 / SHEET)] * 3
        kept.append((ids, SHARED.get(material, material), uvs, normals, shades))
    solid.triangles = kept
    return solid


def stack(name, rings, bands, foot, head):
    """A closed shape through loops with the same number of points, all anticlockwise from above.

    bands names the material between each two loops. The loops may turn inward and down again.
    """
    solid = Solid(name)
    for (low, high), material in zip(pairwise(rings), bands, strict=True):
        around(solid, low, high, material)
    solid.face(rings[0][::-1], foot, shade=ground_shade(rings[0][0][2]) if rings[0][0][2] < 0 else 1.0)
    solid.face(rings[-1], head)
    return solid


def around(solid, low, high, material, shades=None):
    """The band between two loops. shades are its tones at the lower and at the upper loop; without them it darkens at the ground."""
    first, last = shades or (ground_shade(low[0][2]), ground_shade(high[0][2]))
    for i in range(len(low)):
        j = (i + 1) % len(low)
        solid.face([low[i], low[j], high[j], high[i]], material, shade=[first, first, last, last])


def hoop(name, rings, material):
    """A closed ring: the loops run round its section, up its outer side and down its inner one."""
    solid = Solid(name)
    for low, high in pairwise([*rings, rings[0]]):
        around(solid, low, high, material)
    return solid


def rail_post(centre):
    """An upright bar turned to face away from the axis. Its head is cut slanting inside the rail, so that no level face lies in it."""
    away = normalised(np.asarray(centre, float))
    out, side = away * POST / 2, np.array([-away[1], away[0]]) * POST / 2
    outline = [centre + out - side, centre + out + side, centre - out + side, centre - out - side]
    inner, outer = (RAIL[0] - POST + into for into in POST_INTO)
    head = [np.array([*p, z]) for p, z in zip(outline, (outer, outer, inner, inner))]
    return prism("rail post", lift(outline, POST_FOOT), head, "dark")


# ================================================================ tower
def build_shell():
    """Shaft, soffit, walkway, cab and roof deck: one closed shape, with nothing across it inside."""
    solid = Solid("tower")
    tones = panel_tones(8, len(JOINTS) + 1)
    for k in range(4):
        shaft_face(solid, k, tones[2 * k : 2 * k + 2])
    foot = [on_face(k, SHAFT, s, SKIRT) for k in range(4) for s in (-SHAFT, -STRIP, STRIP)]
    solid.flat(foot, lambda x, y: SKIRT, "shaft", up=False, shade=lambda p: ground_shade(SKIRT))
    edge = eight(EDGE_FOOT)
    under = lambda p: 0.8 + 0.2 * (p[2] - SOFFIT) / (EDGE_FOOT[0] - SOFFIT)
    for k in range(4):
        inner = [on_face(k, SHAFT, s, SOFFIT) for s in (-SHAFT, -STRIP, STRIP, SHAFT)]
        solid.strip(edge[2 * k : 2 * k + 2], inner, "body", (0, 0, -1), shade=under)
        solid.strip(edge[2 * k + 1 : 2 * k + 2] + [edge[(2 * k + 2) % 8]], inner[-1:], "body", (0, 0, -1), shade=under)
    deck = [DECK_TONE * tone for tone in (1.0, 0.85)]
    around(solid, edge, eight(EDGE), "body", (1, 1))
    around(solid, eight(EDGE), eight(WALL_FOOT), "matt", deck)
    around(solid, eight(WALL_FOOT), eight(SILL), "body", (0.85, 1))
    close_cab(solid)
    around(solid, eight(COPING_FOOT), eight(COPING), "coping", (1, 1))
    around(solid, eight(COPING), eight(RIM_IN), "coping", (1, 1))
    around(solid, eight(RIM_IN), eight(DECK), "matt", deck)
    edge = eight(DECK)
    for i in range(8):
        solid.face([edge[i], edge[(i + 1) % 8], np.array([0, 0, DECK_MIDDLE])], "matt", shade=[DECK_TONE] * 3)
    return solid


def shaft_face(solid, k, tones):
    """One face of the shaft: the strip with its windows, and beside it a tile to a course, each with a tone of its own."""
    windows = SOUTH_WINDOWS if k == SOUTH else WINDOWS
    rows = sorted({SKIRT, *GROUND_ROWS, *JOINTS, *(z for window in WINDOWS for z in window), SOFFIT})
    darker = lambda z: ground_shade(z) * (1 - (1 - UNDER_DECK) * max(0, (z - JOINTS[-1]) / (SOFFIT - JOINTS[-1])))
    for low, high in pairwise(rows):
        course = sum(joint <= low for joint in JOINTS)
        for column, (west, east) in enumerate(pairwise((-SHAFT, -STRIP, STRIP, SHAFT))):
            places = [(west, low), (east, low), (east, high), (west, high)]
            corner, shades = [on_face(k, SHAFT, *p) for p in places], [darker(z) for _, z in places]
            if column != 1:
                tone = tones[column // 2, course]
                uvs = [((s - west) / HALF_FACE, course_up(course, z)) for s, z in places]
                solid.face(corner, "shaft", uvs, None, [tone * shade for shade in shades])
                continue
            window = next((w for w in windows if w[0] <= low < w[1]), None)
            if window:
                uvs = [pane_uv("shaft window", (s + STRIP) / 2 / STRIP, (z - window[0]) / (window[1] - window[0])) for s, z in places]
                solid.face(corner, "glass" if k == SOUTH else "shaft glass", uvs)
            else:
                solid.face(corner, "south" if k == SOUTH else "strip", None, None, shades)


def course_up(course, z):
    """A height in the tile that a course of panels takes, 0 at its foot and 1 at its head."""
    if course == 0:
        return (z - JOINTS[0]) / FOOT_COURSE + 1
    head = JOINTS[course] if course < len(JOINTS) else JOINTS[-1] + COURSE
    return (z - JOINTS[course - 1]) / (head - JOINTS[course - 1])


def panel_tones(columns, courses):
    """One tone a panel, never that of a panel beside or below it, round the whole shaft."""
    tones = np.full((columns, courses), -1)
    for i in range(columns):
        for j in range(courses):
            beside = {tones[i - 1, j], tones[(i + 1) % columns, j], tones[i, j - 1] if j else -1}
            tones[i, j] = rng.choice([t for t in range(len(TONES)) if t not in beside])
    return TONES[tones]


def close_cab(solid):
    """Glass, fascia with its paler corner strips, and the coping's narrow underside. Each side is one plane from sill to fascia."""
    sill, head, top, lip = (eight(level) for level in (SILL, HEAD, FASCIA, COPING_FOOT))
    for i in range(8):
        j = (i + 1) % 8
        out = normalised(np.append((sill[i] + sill[j])[:2], 0))
        low, high = ([p[i], *(c + way * CORNER_STRIP * normalised(p[j] - p[i]) for c, way in ((p[i], 1), (p[j], -1))), p[j]] for p in (head, top))
        solid.strip([sill[i], sill[j]], low, "cab", out)
        for n, material in enumerate(("coping", "body", "coping")):
            solid.face([low[n], low[n + 1], high[n + 1], high[n]], material)
        solid.strip([lip[i], lip[j]], high, "body", (0, 0, -1), shade=lambda p: 0.8)


def leaning(name, low, high, wide, slant):
    """A closed bar between two points, turned to face away from the axis. slant is how much lower its foot ends toward the axis."""
    away = normalised([high[0], high[1], 0])
    deep, half = away * BAR_DEEP / 2, np.array([-away[1], away[0], 0]) * wide / 2
    on = (low - high) * slant / (high[2] - low[2])
    foot = [low + deep - half, low + deep + half, low - deep + half + on, low - deep - half + on]
    return prism(name, foot, [high + deep - half, high + deep + half, high - deep + half, high - deep - half], "dark")


def build_bars():
    """A closed bar on each corner of the glass and in the middle of each long side, and over it a second one that leans in to the ceiling."""
    made, sill, head = [], eight(SILL), eight(HEAD)
    lines = [(low, high, CORNER_BAR) for low, high in zip(sill, head)]
    lines += [((sill[i] + sill[i + 1]) / 2, (head[i] + head[i + 1]) / 2, MIDDLE_BAR) for i in (0, 2, 4, 6)]
    for low, high, wide in lines:
        made.append(leaning("bar", low - (high - low) * BAR_FOOT / (high[2] - low[2]), high, wide, 0))
        away = normalised([high[0], high[1], 0])
        start = high + (low - high) * LEAN_UNDER / (high[2] - low[2])
        first = away * (np.linalg.norm(start[:2]) - LEAN_BEHIND) + [0, 0, start[2]]
        across, diagonal = np.abs(away[:2]).max(), np.abs(away[:2]).sum() / math.sqrt(2)
        edge = min(CEILING[1] / across, (CEILING[1] + SHORT_OUT) / diagonal)
        made.append(leaning("bar to the ceiling", first, away * (edge - LEAN_PAST) + [0, 0, CEILING[0] + LEAN_OVER], wide - 0.01, LEAN_SLANT))
    return made


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the fascia all round."""
    out = 1 + SHORT_OUT / CEILING[1]
    rings = [eight((z, a, a * out)) for z, a in (CEILING_POINT, CEILING_FOLD, CEILING, (CEILING_TOP, CEILING[1]))]
    return stack("ceiling", rings, ["dark"] * 3, "dark", "dark")


def build_rail():
    """The top rail along the walkway's edge, and its posts at the corners and in the middle of each long side."""
    top, a, b = RAIL
    half = POST / 2
    rings = [eight((z, a + d, b + d)) for d, z in ((half, top - POST), (half, top), (-half, top), (-half, top - POST))]
    corner = eight(RAIL)
    places = [*corner, *((corner[i] + corner[i + 1]) / 2 for i in (0, 2, 4, 6))]
    return [hoop("rail", rings, "dark"), *(rail_post(p[:2]) for p in places)]


def on_rim(name, place, thick, foot, tip):
    """A square bar that stands in the coping's wedge. Its foot is cut slanting and faces the axis, so that no level face lies in the rim."""
    solid_foot = lift([np.add(place, d) for d in np.array([(1, -1), (1, 1), (-1, 1), (-1, -1)]) * thick / 2], foot)
    away = normalised(np.asarray(place, float))
    for p in solid_foot:
        p[2] -= (p[:2] - place) @ away
    return prism(name, solid_foot, [np.array([*p[:2], tip]) for p in solid_foot], "grey")


def build_roof():
    """Boxes on the roof deck, and whips and red lamps on the rim."""
    made = [box("roof box", u, v, foot, top, "pale") for u, v, top, foot in ROOF_BOXES]
    made += [on_rim("whip", (u, v), WHIP_THICK, WHIP_FOOT, tip) for u, v, tip in WHIPS]
    for place in LAMPS:
        made.append(on_rim("lamp post", place, LAMP_POST, WHIP_FOOT, LAMP_Z - LAMP_SIZE / 2 + 0.05))  # it ends inside the ball
        made.append(ball("lamp", (*place, LAMP_Z), LAMP_SIZE / 2, "lamp"))
    return made


# ================================================================ base building
def block_sides():
    """The base building's outline, anticlockwise from above, and for each side its open lengths and its glass."""
    (west, east), (south, north), (cut_s, cut_t) = BLOCK_S, BLOCK_T, NOTCH
    inner = west + cut_s
    outline = [(inner, south), (east, south), (east, north), (inner, north)]
    outline += [(inner, north - cut_t), (west, north - cut_t), (west, south + cut_t), (inner, south + cut_t)]
    return outline, {0: (OPEN_SE,), 1: OPEN_NE, 2: (OPEN_NW,), 5: (OPEN_SW,)}, {2: GLASS_NW, 5: GLASS_SW}


def build_block():
    """The base building: dark band over a recess on all four sides, brick piers at its corners, and a roof that falls to a valley."""
    solid, ring = Solid("base building"), []
    outline, opened, glass = block_sides()
    rim = lift(inset(outline, RIM_WIDE), RIM_LOW)
    roof = lambda p: ROOF_TONE
    for n, (a, b) in enumerate(zip(outline, outline[1:] + outline[:1])):
        axis = int(a[0] == b[0])
        opens = opened.get(n, ())
        cuts = sorted({a[axis], b[axis], *(c for run in opens for c in run)}, reverse=a[axis] > b[axis])
        line = [np.array([a[0], c] if axis else [c, a[1]], float) for c in cuts]
        for p, q in pairwise(line):
            middle = (p[axis] + q[axis]) / 2
            if any(low < middle < high for low, high in opens):
                build_recess(solid, p, q, axis, glass.get(n, ()))
            else:
                build_pier(solid, p, q, n == 1 and LINK_T[0] < middle < LINK_T[1])
        solid.strip(lift(line, BLOCK_TOP), [rim[n], rim[(n + 1) % 8]], "matt", (0, 0, 1), shade=roof)
        ring += line[:-1]
    solid.flat(ring, lambda x, y: SKIRT, "brick", up=False, shade=lambda p: ground_shade(SKIRT))
    low, high = (np.array([s, VALLEY_T, VALLEY]) for s in VALLEY_S)
    for corner in ([rim[0], rim[1], high, low], [rim[1], rim[2], high], [rim[2], rim[3], low, high]):
        solid.face(corner, "matt", shade=[ROOF_TONE] * len(corner))
    for n in range(3, 8):
        solid.face([rim[n], rim[(n + 1) % 8], low], "matt", shade=[ROOF_TONE] * 3)
    return solid


def build_pier(solid, p, q, behind_link):
    """A length of wall flush with the band, from the skirt to the roof. Behind the link it is brick only up to the band."""
    for low, high in pairwise((SKIRT, *GROUND_ROWS[:2], FLOOR, *GROUND_ROWS[2:], BAND_FOOT, BLOCK_TOP)):
        corner = [np.array([*c, z]) for c, z in ((p, low), (q, low), (q, high), (p, high))]
        material = "band" if behind_link and low >= BAND_FOOT else "brick"
        solid.face(corner, material, shade=[ground_shade(c[2]) for c in corner])


def build_recess(solid, p, q, axis, glass):
    """A length of the building under its band: skirt, floor, back wall with its glass, soffit, both ends, and the band before it."""
    along = normalised(q - p)
    back = -np.array([along[1], -along[0]]) * RECESS
    for low, high, material in (
        *((low, high, "dark") for low, high in pairwise((SKIRT, *GROUND_ROWS[:2], FLOOR))),
        (BAND_FOOT, BLOCK_TOP, "band"),
    ):
        corner = [np.array([*c, z]) for c, z in ((p, low), (q, low), (q, high), (p, high))]
        solid.face(corner, material, shade=[ground_shade(c[2]) for c in corner])
    edges = {c for run in glass for c in pane_cuts(*run[:3])}
    cuts = sorted({p[axis], q[axis], *edges}, reverse=p[axis] > q[axis])
    line = [p + along * abs(c - p[axis]) + back for c in cuts]
    rows = (FLOOR_IN, PANE_Z[0], PANE_FOOT, PANE_HEAD, BAND_FOOT, SOFFIT_IN)
    for start, end in pairwise(line):
        for low, high in pairwise(rows):
            back_cell(solid, [(start, low), (end, low), (end, high), (start, high)], axis, glass)
    solid.strip(lift([p, q], FLOOR), lift(line, FLOOR_IN), "dark", (0, 0, 1), shade=lambda c: 0.85)
    solid.strip(lift([p, q], BAND_FOOT), lift(line, SOFFIT_IN), "dark", (0, 0, -1), shade=lambda c: 0.85)
    for end, inner, way in ((p, line[0], along), (q, line[-1], -along)):
        front = [np.array([*end, z]) for z in (FLOOR, *GROUND_ROWS[2:], BAND_FOOT)]
        solid.strip(front, [np.array([*inner, z]) for z in rows], "brick", (*way, 0), shade=lambda c: recess_shade(c[2]))


def recess_shade(z):
    """The darkening of the recess's walls, at the ground and up under the soffit."""
    return ground_shade(z) * (1 - 0.2 * max(0, (z - GROUND_ROWS[3]) / (SOFFIT_IN - GROUND_ROWS[3])))


def pane_cuts(start, end, count):
    """Where a run of panes is cut along the wall: at its ends, and at both edges of every bar."""
    joints = np.linspace(start, end, count + 1)
    return {start, end, *(joints[:-1] + PANE_BAR / 2), *(joints[1:] - PANE_BAR / 2)}


def back_cell(solid, places, axis, glass):
    """One cell of the recess's back wall: brick, a bar or a part of a pane. places are its corners, as a point of the plan and a height."""
    corner = [np.array([*c, z]) for c, z in places]
    at, height = sum(c[axis] for c in corner) / 4, sum(c[2] for c in corner) / 4
    for start, end, count, (low, high), name in glass:
        if start < at < end and low < height < high:
            wide = (end - start) / count
            off = (at - start) % wide
            barred = min(off, wide - off) < PANE_BAR / 2 or height > PANE_HEAD or (name == "plain" and height < PANE_FOOT)
            uvs = [pane_uv(name, abs(c[axis] - places[0][0][axis]) / wide, (c[2] - low) / (high - low)) for c in corner]
            solid.face(corner, "dark" if barred else "glass", uvs)
            return
    solid.face(corner, "brick", shade=[recess_shade(c[2]) for c in corner])


def build_link():
    """The link between building and shaft. It ends just inside the band and just inside the shaft's west face."""
    (west, east), (south, north) = LINK_S, LINK_T
    turn, inside = math.radians(AXIS - BASE_AXIS), -SHAFT + LINK_IN
    on_wall = lambda t: (inside + math.sin(turn) * t) / math.cos(turn)  # s where the line at t meets the shaft's face
    bend = (math.cos(turn) * east - inside) / math.sin(turn)
    outline = [(west - LINK_IN, south), (on_wall(south), south), (east, bend), (east, north), (west - LINK_IN, north)]
    return turned(extrude("link", outline, SKIRT, LINK_TOP, "brick", "matt", top_shade=ROOF_TONE))


def build_dish(place):
    """A small dish on a short post, facing south and up. Closed: a hollow front, a rim 4 cm thick and a rounder back."""
    solid, half, rise = Solid("dish"), DISH_WIDE / 2, math.radians(DISH_UP)
    south = math.radians(views.turn_of(180, AXIS))
    way = np.array([math.cos(rise) * math.cos(south), math.cos(rise) * math.sin(south), math.sin(rise)])
    side = np.array([-math.sin(south), math.cos(south), 0])
    up = np.cross(way, side)
    centre = to_model(*place, DISH_TOP - half * math.cos(rise))
    turns = np.radians(np.arange(0, 360, 30))
    front, back = ([centre - way * d + half * (math.cos(t) * side + math.sin(t) * up) for t in turns] for d in (0, 0.04))
    for i in range(len(turns)):
        j = (i + 1) % len(turns)
        solid.face([front[i], front[j], centre - way * 0.08], "pale", facing=way)
        solid.face([back[i], back[j], centre - way * 0.14], "pale", facing=-way)
        solid.face([front[i], front[j], back[j], back[i]], "pale", facing=front[i] + front[j] - 2 * centre)
    x, y, z = centre - way * 0.11
    return [solid, box("dish post", (x - 0.04, x + 0.04), (y - 0.04, y + 0.04), VALLEY, z, "pale")]


def build_small():
    """The yard with its unit, the shed, the generator and the bin enclosure. Undersides of shapes that overlap lie 3 cm apart."""
    (west, east), (south, north), t = YARD_S, YARD_T, WALL_THICK
    end = north + RECESS + LINK_IN  # the yard's walls run on under the band and end just inside the recess's back wall
    yard = [(west, south), (east, south), (east, end), (east - t, end), (east - t, south + t), (west + t, south + t), (west + t, end), (west, end)]
    ridge = sum(SHED_S) / 2
    gable = lambda x, y: SHED_RIDGE - (SHED_RIDGE - SHED_EAVES) * abs(x - ridge) / (SHED_S[1] - ridge)
    (left, right), (near, far) = SHED_S, SHED_T
    shed = [(left, near), (ridge, near), (right, near), (right, far), (ridge, far), (left, far)]
    plan = [(GENERATOR_S[i], GENERATOR_T[j]) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
    rings = [lift(plan, z) for z in (SKIRT, *GROUND_ROWS, GENERATOR_TOP - GENERATOR_BEVEL)]
    rings.append(lift(inset(plan, GENERATOR_BEVEL), GENERATOR_TOP))
    outer = [(BINS_S[i], BINS_T[j]) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
    rows = (SKIRT, *GROUND_ROWS, BINS_TOP)
    bins = [lift(outer, z) for z in rows] + [lift(inset(outer, t), z) for z in rows[::-1]]
    made = [
        extrude("yard wall", yard, SKIRT - 0.03, YARD_TOP, "brick"),
        box("yard unit", *YARD_UNIT[:2], SKIRT, YARD_UNIT[2], "pale"),
        extrude("shed", shed, SKIRT, gable, "pale"),
        stack("generator", rings, ["pale"] * (len(rings) - 1), "pale", "pale"),
        hoop("bin enclosure", bins, "brick"),
        box("roof unit", *ROOF_UNIT, "pale"),
    ]
    return [turned(solid) for solid in made]


# ================================================================ images and materials
def soft_noise(size, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways. Its patches are about reach pixels across."""
    steps = np.fft.fftfreq(size) * size
    fall = np.exp(-((steps[:, None] ** 2 + steps[None, :] ** 2) * (reach / size) ** 2) / 2)
    fall[(np.abs(steps) < 3)[:, None] & (np.abs(steps) < 3)[None, :]] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def draw_tile():
    """One white panel with a level joint at its foot and none upright: colour and relief."""
    joint = np.tile(textures.line(TILE, 0, JOINT_WIDE / 2 * TILE / COURSE - 1, 2)[:, None], (1, TILE))
    face = textures.to_linear(textures.rgb(PAINTS["shaft"][1])) / MIDDLE_TONE
    colour = textures.to_srgb(np.minimum(face * (1 + 0.010 * soft_noise(TILE, 60)[:, :, None]), 1))
    return textures.blend(colour, textures.to_srgb(face) * JOINT, joint), textures.normal_map(-JOINT_DEEP * joint, HALF_FACE, COURSE)


def draw_panes(colour, glow):
    """Every kind of glass, with its dark bars and its light at night."""
    for name, (left, foot, wide, high, barred) in PANES.items():
        up = np.linspace(0, 1, high)[:, None, None] * np.ones((1, wide, 1))
        face, light = textures.blank(wide, high, textures.rgb(PAINTS["glass"][1])), np.zeros((high, wide, 3))
        if name == "cab":
            face = textures.rgb(PAINTS["cab"][1]) * (1 - up) + textures.rgb(CAB_HEAD) * up
            light = np.array(CAB_LIGHT[0]) * (1 - up) + np.array(CAB_LIGHT[1]) * up
        if name == "shaft window":
            face[:] = textures.rgb(PAINTS["shaft glass"][1])
        if name == "door":
            light[:] = ENTRY_LIGHT
        if barred:
            across, along = (textures.line(size, 0, BAR_WIDE / 2 * PER_METRE - 1, 1) for size in (wide, high))
            bar_on = np.maximum(across[None, :], along[:, None])
            face = textures.blend(face, textures.rgb(PAINTS["dark"][1]), bar_on)
            light[bar_on > 0] = 0
        spot = (slice(foot - GUTTER, foot + high + GUTTER), slice(left - GUTTER, left + wide + GUTTER))
        for sheet, drawn in ((colour, face), (glow, light)):
            sheet[spot] = np.pad(drawn, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")


def draw_sheet():
    """The sheet of glass and plain strips: colour, and light at night. Each strip's colour runs on half way to the next."""
    colour, glow = textures.blank(SHEET, SHEET, textures.rgb(PAINTS["glass"][1])), np.zeros((SHEET, SHEET, 3))
    draw_panes(colour, glow)
    own = {"south": SOUTH_STRIP, "coping": PALE_COPING, "grey": GREY}
    for name, (low, _) in STRIPS.items():
        colour[low - GUTTER :] = textures.rgb(own.get(name) or PAINTS[name][1])
    return colour, textures.to_srgb(glow)


def make_materials():
    """The tile is the shaft's alone. The strips, the cab, the glass and the dark parts read the sheet; the rest are one colour each."""
    tile = dict(zip(("base", "normal"), draw_tile()))
    sheet = dict(zip(("base", "glow_image"), draw_sheet()))
    tile = {kind: textures.image(f"tile_{kind}", pixels, data=kind == "normal") for kind, pixels in tile.items()}
    sheet = {kind: textures.image(f"sheet_{kind}", pixels) for kind, pixels in sheet.items()}
    plain = {"base": sheet["base"]}
    images = {"shaft": tile, "cab": sheet, "glass": sheet, "lamp": {"glow": RED_LIGHT}}
    images |= dict.fromkeys(("shaft glass", "strip", "body", "dark"), plain)
    made = {}
    for key, (name, colour, rough, shine) in PAINTS.items():
        own = images.get(key, {})
        made[key] = textures.material(name, "#FFFFFF" if "base" in own else colour, rough, reflection=shine, **own)
    return made


def build():
    solids = [build_shell(), *build_bars(), build_ceiling(), *build_rail(), *build_roof()]
    solids += [turned(build_block()), build_link(), *(part for place in DISHES for part in build_dish(place)), *build_small()]
    return to_object("ksjc tower", [settle(solid) for solid in solids], make_materials())


# ================================================================ measures
def far(probe, k, z, s):
    """How far from the axis face k of the shaft, or a long side of the cab, stands at a height, met from close outside it."""
    way = on_face(k, 1, 0, 0)
    return float(probe.hit(on_face(k, 7.0 if z > SOFFIT else 4.6, s, z), -way)[0] @ way)


def far_short(probe, k, z):
    """The same for the short side that follows long side k anticlockwise."""
    way = normalised(on_face(k, 1, 1, 0))
    return float(probe.hit(way * 7.0 + [0, 0, z], -way)[0] @ way)


def down(probe, x, y):
    return float(probe.hit((x, y, 90), (0, 0, -1))[0][2])


def measure_box(report, model):
    points = model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    for name, value, target in (
        ("bounding box, X from", low[0], -29.1), ("bounding box, X to", high[0], 13.7),
        ("bounding box, Y from", low[1], -30.2), ("bounding box, Y to", high[1], 23.6),
        ("bounding box, lowest", low[2], -3.0), ("bounding box, highest", high[2], 33.4),
    ):  # fmt: skip
        report.near(name, value, target, max(0.25, 0.01 * abs(target)))


def measure_shaft(report, probe):
    for z in (3, 12, 21):
        # Off the middle, on the side that the link leaves free.
        for name, k, s in (("east to west", 0, 2.0), ("north to south", 1, 2.0)):
            report.size(f"shaft at {z} m, {name}", far(probe, k, z, s) + far(probe, k + 2, z, -s), 8.08)
    hit = probe.hit((SHAFT + 0.05, SHAFT - 0.1, 10), (0, 0, 1))
    report.near("ray up along the shaft's corner, 0.05 m outside, meets the soffit at", hit[0][2], SOFFIT, 0.02)
    for name, k, wanted in (("west", 2, 5), ("north", 1, 5), ("east", 0, 5), ("south", SOUTH, 1)):
        found, off = 0, 0.0
        for low, high in WINDOWS:
            point, material, _ = probe.hit(on_face(k, 4.6, 0.1, (low + high) / 2), -on_face(k, 1, 0, 0))
            found += material == ("base_glass" if k == SOUTH else "shaft_glass")
            off = max(off, abs(point @ on_face(k, 1, 0, 0) - SHAFT))
        report.near(f"windows in the {name} strip", found, wanted, 0)
        report.near(f"{name} strip, farthest from the plane of its wall", off, 0, 0.01)


def measure_cab(report, probe):
    report.size("coping foot, across the long sides", sum(far(probe, k, 29.455, 1.0) for k in (0, 2)), 10.44)
    report.size("coping foot, across the short sides", sum(far_short(probe, k, 29.455) for k in (0, 2)), 11.30)
    for name, x, y, target in (
        ("rim", 5.02, 1.2, 29.9),
        ("roof deck", -4.1, 0.3, 28.6),
        ("walkway deck", 5.30, 1.2, 23.4),
        ("top rail", 5.40, 1.2, 24.4),
    ):
        report.size(name, down(probe, x, y), target)
    for z, a, b in ((24.91, 3.90, 4.33), (27.39, 4.50, 4.93)):
        report.size(f"glass, middle of a long side at {z} m", np.mean([far(probe, k, z, 0.5) for k in range(4)]), a)
        report.size(f"glass, middle of a short side at {z} m", np.mean([far_short(probe, k, z) for k in range(4)]), b)
    sill, head = eight(SILL), eight(HEAD)
    middle = [(sill[i] + head[i]) / 2 for i in range(8)]
    ring = [
        (p + (q - p) * part) for i, (p, q) in enumerate(zip(middle, middle[1:] + middle[:1])) for part in ((0.25, 0.75) if i % 2 == 0 else (0.5,))
    ]
    bars = middle + [(middle[i] + middle[i + 1]) / 2 for i in (0, 2, 4, 6)]
    outside = lambda p: probe.hit(p * [1.6, 1.6, 1], p * [-1, -1, 0])[1]
    report.near("cab panes", sum(outside(p) == "cab_glass" for p in ring), 12, 0)
    report.near("bars on the glass", sum(outside(p) == "dark_gap" for p in bars), 12, 0)
    corner = eight((23.9, *RAIL[1:]))
    posts = corner + [(corner[i] + corner[i + 1]) / 2 for i in (0, 2, 4, 6)]
    met = [probe.hit(p * [1.6, 1.6, 1], p * [-1, -1, 0]) for p in posts]
    report.near("rail posts", sum(h[1] == "dark_gap" and np.linalg.norm((h[0] - p)[:2]) < 0.06 for h, p in zip(met, posts)), 12, 0)


def measure_roof(report, model):
    kind = lambda p: model.materials[model.material[p["triangles"][0]]]["name"]
    parts = [(kind(p), model.corners[p["triangles"]].reshape(-1, 3)) for p in measure.shells(model)]
    whips = [q for name, q in parts if name == "dark_gap" and np.ptp(q[:, 0]) < 0.1 and q[:, 2].min() > 29 and q[:, 2].max() > 31]
    tips = [q[:, 2].max() for q in whips]
    report.near("whips", len(whips), 18, 0)
    report.near("lowest whip tip", min(tips), 31.1, 0.1)
    report.near("highest whip tip", max(tips), 33.4, 0.1)
    placed = sum(any(np.allclose([*q.mean(0)[:2], q[:, 2].max()], whip, atol=0.01) for q in whips) for whip in WHIPS)
    report.near("whips at their place with their own tip", placed, 18, 0)
    feet = [measure_wedge(q[q[:, 2] < 29.6]) for q in whips]
    report.at_least("whips' feet, least cover inside the coping's wedge, m", min(feet), 0.0)
    lamps = [q for name, q in parts if name == "obstruction_light"]
    report.near("red lamps", len(lamps), 2, 0)
    report.near("lamps, farthest centre from 31.0 m", max(abs((q.min(0) + q.max(0))[2] / 2 - LAMP_Z) for q in lamps), 0, 0.01)
    report.near("lamps, farthest size from 0.5 m", max(abs(np.ptp(q[:, 2]) - LAMP_SIZE) for q in lamps), 0, 0.02)


def measure_bars(report, model):
    """The bars on the glass, from their shapes: how far they end under the deck, and how far they stand out from glass and wall."""
    shapes = [model.corners[p["triangles"]].reshape(-1, 3) for p in measure.shells(model) if is_dark(model, p)]
    bars = [q for q in shapes if abs(q[:, 2].max() - HEAD[0]) < 0.01 and q[:, 2].min() < SILL[0]]
    report.near("bars that run on under the glass", len(bars), 12, 0)
    under = [EDGE[0] - q[:, 2].min() for q in bars]
    report.at_least("bars, least that a foot ends under the deck, m", min(under), 0.02)
    report.at_most("bars, most that a foot ends under the deck, m", max(under), 0.05)
    report.at_most("bars, farthest out from glass and wall, m", max(stands_out(q) for q in bars), BAR_DEEP / 2 + 0.001)


def is_dark(model, part):
    return model.materials[model.material[part["triangles"][0]]]["name"] == "dark_gap"


def stands_out(points):
    """How far a bar stands out from the line it lies on, a corner of the cab or the middle of a long side, along the way it faces."""
    way = normalised(points.mean(0) * [1, 1, 0])
    levels = (WALL_FOOT, SILL, HEAD)
    on_corner = np.abs(way[:2]).max() < 0.99
    line = [np.linalg.norm(eight(level)[0][:2]) if on_corner else level[1] for level in levels]
    return float((points @ way - np.interp(points[:, 2], [level[0] for level in levels], line)).max())


def measure_wedge(points):
    """How deep the foot of a bar lies inside the rim: the least distance of its corners from the inner and the outer face."""
    out = np.maximum(np.abs(points[:, :2]).max(1), np.abs(points[:, :2]).sum(1) / math.sqrt(2) - SHORT_OUT)
    inner = np.interp(points[:, 2], [DECK[0], RIM_IN[0]], [DECK[1], RIM_IN[1]])
    outer = np.interp(points[:, 2], [DECK[0], FASCIA[0], COPING_FOOT[0], COPING[0]], [4.79, FASCIA[1], COPING_FOOT[1], COPING[1]])
    return float(min((out - inner).min(), (outer - out).min()))


def in_base(probe, start, way):
    """What a ray meets on the base building, start and way on its own axes: the place on those axes, and the material."""
    point, name, _ = probe.hit(to_model(*start), to_model(*way))
    turn = to_model(1, 0)[:2]
    return np.array([point[:2] @ turn, point[:2] @ [-turn[1], turn[0]], point[2]]), name


def measure_base(report, probe):
    on_roof = lambda s, t: in_base(probe, (s, t, 20), (0, 0, -1))[0][2]
    report.near("base roof, edge", on_roof(-20, 11.49), BLOCK_TOP, 0.05)
    report.near("base roof, valley", on_roof(-19, VALLEY_T), VALLEY, 0.05)
    report.near("band, foot", in_base(probe, (-20, 11.45, 1), (0, 0, 1))[0][2], BAND_FOOT, 0.05)
    for name, start, way, edge in (
        ("north-west", (-14, 20, 2), (0, -1, 0), 11.5), ("south-west", (-40, 7.5, 2), (1, 0, 0), 30.4),
        ("south-east", (-12, -20, 2), (0, 1, 0), 10.4), ("north-east", (-7, 7, 2), (-1, 0, 0), -8.7),
    ):  # fmt: skip
        point, material = in_base(probe, start, way)
        axis = 0 if way[0] else 1
        report.near(f"recess behind the band, {name}", abs(abs(point[axis]) - abs(edge)), RECESS, 0.05)
        report.near(f"recess, {name}: back wall is brick", int(material == "base_brick"), 1, 0)
    count = lambda places, look: sum(look(c)[1] == "base_glass" for c in places)
    nw, sw = (lambda s: in_base(probe, (s, 20, 1.9), (0, -1, 0))), (lambda t: in_base(probe, (-40, t, 1.9), (1, 0, 0)))
    middles = lambda run: [run[0] + (run[1] - run[0]) * (i + 0.5) / run[2] for i in range(run[2])]
    report.near("base panes, north-west", count([*middles(GLASS_NW[0]), *middles(GLASS_NW[2])], nw), 8, 0)
    report.near("base panes, south-west", count(middles(GLASS_SW[0]), sw), 4, 0)
    doors = [in_base(probe, (s, 20, z), (0, -1, 0))[1] == "base_glass" for s in middles(GLASS_NW[1]) for z in (0.6, 1.2, 2.2)]
    report.near("entrance, places on its two doors that are glass", sum(doors), 6, 0)
    joints = [run[0] + (run[1] - run[0]) * i / run[2] for run in GLASS_NW for i in range(run[2] + 1)]
    on_bars = sum(nw(np.clip(s, -28.97, -17.83))[1] == "dark_gap" for s in joints)
    report.near("base panes, bars between and beside them", on_bars, len(joints), 0)
    under = [in_base(probe, (s, 20, 0.8), (0, -1, 0))[1] == "base_brick" for s in (*middles(GLASS_NW[0]), *middles(GLASS_NW[2]))]
    report.near("walls under the panes that are brick", sum(under), 8, 0)
    piers = [((-28.95 - 0.3, 20, z), (0, -1, 0)) for z in (1, 3.5)] + [((-9.5, 20, z), (0, -1, 0)) for z in (1, 3.5)]
    piers += [((-40, t, z), (1, 0, 0)) for t in (9.5, -8.5) for z in (1, 3.5)] + [((s, -30, 3.5), (0, 1, 0)) for s in (-29.1, -9.5)]
    report.near("piers at the four corners, places that are brick", sum(in_base(probe, *p)[1] == "base_brick" for p in piers), len(piers), 0)
    for name, s, t, target in (
        ("link", -5, 4, 4.3), ("roof unit", -12.3, -4.5, 5.7), ("yard wall", -20, -17.2, 2.0), ("yard unit", -24, -14, 2.7),
        ("shed, ridge", -4.1, -6.5, 2.9), ("shed, eaves", -2.21, -6.5, 2.4), ("generator", 2.5, -13, 3.1), ("bin enclosure", 1, 25.5, 1.7),
    ):  # fmt: skip
        report.near(name, on_roof(s, t), target, 0.1)


def look_from(probe, eye, turn, up):
    """The first thing within 10 m of the eye in a direction, in degrees."""
    t, e = math.radians(turn), math.radians(up)
    return probe.hit((0, 0, eye), (math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)), 10)


def measure_view(report, model, probe):
    """What stands before the controller's eye, from both heights, and that the bars run from the deck to the ceiling."""
    bar = lambda h: h[1] == "dark_gap" and np.linalg.norm(h[0][:2]) < 5.25
    rail = lambda h: h[1] == "dark_gap" and h[0][2] < RAIL[0] + 0.01
    deck = lambda h: h[1] == "matt_top" and abs(h[0][2] - EDGE[0]) < 0.01
    for eye in EYES:
        ahead = [look_from(probe, eye, turn, up) for turn in range(0, 360, 2) for up in range(-3, 15)]
        wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h in ahead if h and not bar(h)})
        report.near(f"rays from {eye} m, 3 below to 14 above, that meet anything but bars: {wrong}", len(wrong), 0, 0)
        below = [look_from(probe, eye, turn, -down) for turn in range(0, 360, 2) for down in range(4, 26)]
        wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h in below if h and not (bar(h) or rail(h) or deck(h))})
        report.near(f"rays from {eye} m, 4 to 25 below, that meet anything but bars, rail, posts and deck: {wrong}", len(wrong), 0, 0)
        above = [look_from(probe, eye, turn, up) for turn in range(0, 360, 2) for up in range(35, 90, 3)]
        report.near(f"rays from {eye} m, over the ceiling's edge, that miss it", sum(h is None or h[1] != "dark_gap" for h in above), 0, 0)
        report.near(f"bars that run from the deck to the ceiling without a gap, seen from {eye} m", whole_bars(probe, eye), 12, 0)
    p = model.corners
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    near = (np.linalg.norm(p[:, :, :2], axis=2).max(1) < 5.3) & (p[:, :, 2].min(1) >= 23.5) & (p[:, :, 2].max(1) <= 27.7)
    near &= model.material != model.material_named("dark_gap")
    # The cab's wall begins at the deck, 0.1 m under that range: it is counted too.
    near |= (model.material == model.material_named("cab_panel")) & (p[:, :, 2].min(1) > 23.3) & (p[:, :, 2].max(1) < 29.43)
    for eye in EYES:
        front = np.einsum("ij,ij->i", normal, np.array([0, 0, eye]) - p[:, 0]) > 1e-6
        report.near(f"faces of the cab turned to the eye at {eye} m, bars, rail and posts apart", int((near & front).sum()), 0, 0)
        for up in (0.02, -0.02):  # a sill's ledge would show just over or under the foot of the glass
            sill = [probe.hit((0, 0, eye), q * [1, 1, 0] + [0, 0, SILL[0] + up - eye], 4.6) for q in eight((0, SILL[1], SILL[2]))]
            report.near(
                f"places {up} m from the sill's corners, seen from {eye} m, that show a face", sum(h is not None and not bar(h) for h in sill), 0, 0
            )


def whole_bars(probe, eye):
    """How many bars run from the walkway's deck to the ceiling's edge without a gap, seen from the eye."""
    foot, head, whole = eight(WALL_FOOT), eight(HEAD), 0
    lines = list(zip(foot, head)) + [((foot[i] + foot[i + 1]) / 2, (head[i] + head[i + 1]) / 2) for i in (0, 2, 4, 6)]
    for low, high in lines:
        way = normalised(high * [1, 1, 0])
        side = np.array([-way[1], way[0], 0])
        edge = way * CEILING[1] / np.abs(way[:2]).max() + [0, 0, CEILING[0]]
        aims = [a + (b - a) * t + side * s for a, b in ((low, high), (high, edge)) for t in np.linspace(0.02, 1, 18) for s in (-0.04, 0, 0.04)]
        hits = [probe.hit((0, 0, eye), aim - [0, 0, eye], 10) for aim in aims]
        whole += all(h is not None and h[1] == "dark_gap" for h in hits)
    return whole


def measure_colour(report, model, look, probe):
    """Every material as the brief's table has it, and the colours as they stand in the file."""
    pictures = {"shaft_panel": 2, "cab_glass": 2, "base_glass": 2, "shaft_glass": 1, "strip_panel": 1, "cab_panel": 1, "dark_gap": 1}
    for name, _, rough, shine in PAINTS.values():
        made = model.materials[model.material_named(name)]
        paint = made["pbrMetallicRoughness"]
        specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), rough, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], shine, 0.01)
        held = ("baseColorTexture" in paint) + ("normalTexture" in made) + ("emissiveTexture" in made)
        report.near(f"{name}: pictures", held, pictures.get(name, 0), 0)
    from_face = lambda k, s, z: probe.hit(on_face(k, 7.0 if z > SOFFIT else 4.6, s, z), -on_face(k, 1, 0, 0))
    base = lambda *ray: probe.hit(to_model(*ray[0]), to_model(*ray[1]))
    ramp = lambda z: textures.rgb(PAINTS["cab"][1]) + (textures.rgb(CAB_HEAD) - textures.rgb(PAINTS["cab"][1])) * (z - SILL[0]) / (HEAD[0] - SILL[0])
    paint = lambda key: textures.rgb(PAINTS[key][1])
    for name, hit, wanted in (
        ("south strip", from_face(SOUTH, 0, 14), textures.rgb(SOUTH_STRIP)), ("west strip", from_face(2, 0, 9.5), paint("strip")),
        ("shaft window", from_face(2, 0.2, 14.1), paint("shaft glass")), ("shaft window's bar", from_face(2, -0.59, 14.1), paint("dark")),
        ("fascia", from_face(0, 1, 28.5), paint("body")), ("coping", from_face(0, 1, 29.7), textures.rgb(PALE_COPING)),
        ("cab glass at 25 m", from_face(0, 1, 25), ramp(25)), ("cab glass at 27.3 m", from_face(0, 1, 27.3), ramp(27.3)),
        ("walkway deck", probe.hit((5.33, 1.2, 40), (0, 0, -1)), textures.rgb("#C9C8C3")),
        ("base roof", base((-19, 1.2, 20), (0, 0, -1)), textures.rgb("#CFC9BB")), ("band", base((-20, 20, 3.5), (0, -1, 0)), paint("band")),
        ("pier", base((-40, 9.5, 3), (1, 0, 0)), paint("brick")), ("generator", base((2.5, -13, 9), (0, 0, -1)), paint("pale")),
        ("whip", probe.hit((-6, 4.9, 32), (1, 0, 0)), textures.rgb(GREY)), ("pane", base((-28.4, 20, 1.9), (0, -1, 0)), paint("glass")),
    ):  # fmt: skip
        report.at_most(f"{name}: farthest channel from the brief's colour, of 255", measure.farthest(look.base(hit), wanted), 3)


def measure_white(report, look, probe):
    """The white panels: their paint, how far they differ, their joints and the darkening at the ground."""
    on_wall = lambda k, z, s=2.0: look.base(probe.hit(on_face(k, 4.6, s, z), -on_face(k, 1, 0, 0)))
    panels = [on_wall(k, z, s) for k in range(4) for s in (-2.3, 2.3) for z in (7.5, 10.6, 13.7, 16.8, 20)]
    white = textures.rgb(PAINTS["shaft"][1])
    report.at_most(
        "shaft panels, median: farthest channel from the paint, of 255", measure.farthest(np.median(panels, axis=0) / MIDDLE_TONE, white), 6
    )
    light = [measure.lightness(p) for p in panels]
    report.at_most("spread between shaft panels, L*, with their mottling", max(light) - min(light), 2.5)
    wanted = measure.lightness(textures.to_linear(white)) - measure.lightness(textures.to_linear(white * JOINT))
    drops = [
        sum(measure.lightness(on_wall(k, z + d)) for d in (-0.3, 0.3)) / 2 - measure.lightness(on_wall(k, z + 0.004))
        for k in range(4)
        for z in JOINTS
    ]
    report.near("level joints, faintest, L* under their panels", min(drops), wanted, 1.5)
    report.near("level joints, strongest, L* under their panels", max(drops), wanted, 1.5)
    plain = [abs(measure.lightness(on_wall(k, z)) - measure.lightness(on_wall(k, 4))) for k in range(4) for z in np.arange(1.45, 5.95, 0.01)]
    report.at_most("shaft from 1.45 to 5.95 m, L* off its tone at 4 m: no joint there", max(plain), 1.5)
    foot = on_wall(1, 0.05).sum() / on_wall(1, 2.5).sum()
    report.near("shaft 0.05 m above the ground, part of its light at 2.5 m", foot, 0.59, 0.03)


def measure_night(report, model, look, probe):
    """The light of cab and entrance, and that nothing else gives any."""
    for z in (25.0, 26.2, 27.3):
        part = (z - SILL[0]) / (HEAD[0] - SILL[0])
        wanted = np.array(CAB_LIGHT[0]) * (1 - part) + np.array(CAB_LIGHT[1]) * part
        light = look.glow(probe.hit(on_face(0, 7, 1, z), (-1, 0, 0)))
        report.near(f"cab glass at night at {z} m, farthest channel from the table, parts", np.abs(light / wanted - 1).max(), 0, 0.04)
    front = lambda s, z: look.glow(probe.hit(to_model(s, 20, z), to_model(0, -1)))
    lit = [front(s, z) for s in (-21.4, -20.4) for z in (0.6, 1.2, 2.2)]
    report.near("entrance doors, farthest channel from the table, parts", max(np.abs(p / ENTRY_LIGHT - 1).max() for p in lit), 0, 0.04)
    on_bars = [front(s, z) for s in (-21.89, -20.9, -19.91) for z in (0.6, 1.2, 2.2)]
    report.near("light on the entrance's bars", max(p.max() for p in on_bars), 0, 0)
    dark = [front(s, 1.9) for s in (-28.4, -25, -22.5, -19.4, -18.3)]
    dark += [look.glow(probe.hit(on_face(k, 4.6, 0.1, (low + high) / 2), -on_face(k, 1, 0, 0))) for k in range(4) for low, high in WINDOWS]
    report.near("light of base panes and shaft windows", max(p.max() for p in dark), 0, 0)
    by_factor = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"materials that give light by factor: {by_factor}", int(by_factor == ["obstruction_light"]), 1, 0)
    red = next(m for m in model.materials if m["name"] == "obstruction_light").get("emissiveFactor", (0, 0, 0))
    report.near("red lamps, farthest channel from the brief's light", np.abs(np.array(red) - RED_LIGHT).max(), 0, 0.001)


# Level faces hidden within 0.6 m behind an outer wall that stay: material, and between which heights.
LEVELS_LEFT = (
    ("dark_gap", 2.49, 2.56),  # the recess's soffit, which rises 5 cm behind the foot of the band (brief)
    ("dark_gap", 0.24, 0.31),  # the recess's floor, behind the yard's wall and the thin end of a pier (brief)
)


def measure_tower(path, out):
    whole = glb.Glb(path)
    model = without_clear_panes(whole)
    report, probe, look = measure.Report(), measure.Probe(model), measure.Look(model)
    measure.standard(report, model, 60_000, side=1024, images=4, materials=12)
    report.near("images", len(model.images), 4, 0)
    report.near("materials", len(model.materials), 12, 0)
    measure_box(report, model)
    measure_shaft(report, probe)
    measure_cab(report, probe)
    measure_bars(report, model)
    measure_roof(report, model)
    measure_base(report, probe)
    measure_view(report, model, probe)
    measure.hidden_levels(report, model, LEVELS_LEFT)
    measure_colour(report, model, look, probe)
    measure_white(report, look, probe)
    measure_night(report, model, look, probe)
    measure_panes(report, whole, 32, 13)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, AFTERNOON, MORNING = (bearing(180), 45), (bearing(225), 35), (bearing(110), 35)
PHOTO_2024 = {
    **views.photo((-133.1, -94.9, 1.74), 59.3, -3.3, 0.2, 2780 * 3, (2852 * 3, 1622 * 3), (2480 * 3, 90, 2852 * 3, 720 * 3)),
    "light": AFTERNOON,
}
PHOTO_FAA = {**views.photo((-85.2, 16.0, 1.84), -14.3, 7.7, 1.5, 1738 * 2, (1184 * 2, 942 * 2)), "light": MORNING}
FIELD = (0, 0, 1, 0.75)  # across the field: the picture ends at the ground, so that the skirt does not show
OUTLINE = {"silhouette": True, "overcast": True}
CAB = {"size": (960, 720), "light": NOON}
VIEWS = {
    "1_photo_2024": PHOTO_2024,
    "2_photo_faa": PHOTO_FAA,
    "3_airfield": {"at": (49, 150, 5), "target": (0, 0, 15), "view": 30, "size": (1200, 1200), "light": MORNING},
    "4_cab_close": {"at": (230, 45, 24), "target": (0, 0, 27), "view": 25, "size": (1200, 1000), "light": AFTERNOON},
    "5_plan": {"eye": (-8, -3, 300), "yaw": bearing(0), "pitch": -90, "flat": 60, "size": (1200, 1200), "light": NOON},
    "7_base_front": {"at": (300, 45, 12), "target": (*to_model(-18, 0)[:2], 2), "view": 50, "size": (1600, 1000), "light": (bearing(290), 35)},
    "9_across_319": {"at": (319, 3000, 10), "target": (0, 0, 16), "view": 1.6, "size": (1200, 800), "crop": FIELD, **OUTLINE},
    "9_across_049": {"at": (49, 3000, 10), "target": (0, 0, 16), "view": 1.6, "size": (1200, 800), "crop": FIELD, **OUTLINE},
    "0_outline_2024": {**PHOTO_2024, **OUTLINE},
    "0_outline_faa": {**PHOTO_FAA, **OUTLINE},
    "8_night": {"at": (230, 1000, 40), "target": (0, 0, 16), "view": 10, "size": (1600, 1000), "night": True},
    "c_walkway": {"at": (215, 17, 20), "target": (0, 0, 23.4), "view": 48, "size": (1200, 900), "light": AFTERNOON},
    "c_coping": {"at": (300, 13, 32.5), "target": (0, 0, 28.9), "view": 60, "size": (1200, 900), "light": (bearing(290), 35)},
    "c_link": {"eye": (-13, 14, 9), "target": (-6, -1, 2.5), "view": 60, "size": (1200, 900), "light": (bearing(290), 45)},
    "c_yard": {"eye": (-2, -34, 11), "target": (-9, -17, 1.5), "view": 60, "size": (1200, 900), "light": NOON},
    "c_notch": {"eye": (-39, -10, 5), "target": (-28.5, -14, 2.2), "view": 50, "size": (1200, 900), "light": (bearing(270), 35)},
    "c_entrance": {"eye": (-32, 5, 2.5), "target": (*to_model(-20.9, 10.7)[:2], 1.6), "view": 40, "size": (1200, 900), "light": (bearing(290), 35)},
    "6_cab_down": {"eye": (0, 0, EYE), "yaw": bearing(230), "pitch": -50, "view": 62, **CAB},
}
VIEWS["7_night"] = {**VIEWS["7_base_front"], "night": True}
VIEWS["4_night"] = {**VIEWS["4_cab_close"], "night": True}
for turn in range(0, 360, 60):
    VIEWS[f"6_cab_{turn:03d}"] = {"eye": (0, 0, EYE), "yaw": bearing(turn), "pitch": -2, "view": 62, **CAB}
    VIEWS[f"6_low_{turn:03d}"] = {**VIEWS[f"6_cab_{turn:03d}"], "eye": (0, 0, EYE_UNFLATTENED)}
    VIEWS[f"6_night_{turn:03d}"] = {**VIEWS[f"6_cab_{turn:03d}"], "night": True}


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
ENTRY = {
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
        manifest.install(REPO / "scenery" / "KSJC", "KSJC", path, ENTRY, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
