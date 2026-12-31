"""KSTS control tower: the square white shaft with a window bay up each face, the leaning cab under its blue band, and the whips.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/ksts/tower.py -- --out .tmp/scenery/ksts

    --out DIR              where the GLB, tower_measures.json and any stills go
    --install              also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b            also render these stills, or "all"
    --draft                do not fail the run when a measure fails
    --no-build             measure and render the GLB already in --out
    --without-roof-ladder  build without the ladder from catwalk to roof; give it again with --no-build, or its two rails are missed

How it is put together: shaft, catwalk, cab and roof deck are one closed shape. Nothing caps it inside, so the controller
looks out through the backs of its walls. Bars, ceiling, rails, ladders, whips, lamps, canopies and boxes are closed shapes
of their own. The GLB is then read back from disk and measured.

Images: wall_ribbed alone uses a relief tile that wraps both ways. wall_plain, shaft_glass and cab_glass read one trim sheet,
whose second image is the light at night, in the cab's glass only. Every other material is one colour. The level joints,
the darkening at the ground and the two tones of matt_top are vertex colour.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (u) points to compass bearing 67.6, +Y (v) to 337.6.
The faces are counted anticlockwise from above: 0 road, 1 terminal, 2 airfield, 3 car park.

Sources in the comments: "brief" is docs/modelling/briefs/ksts-tower.md. L is lidar, M a photo with a solved camera,
D measured for the brief, F estimated from a photo, S settled in the brief without a source, "chosen" a choice made here.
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
from common.mesh import GROUND_ROWS, Solid, ball, box, extrude, ground_shade, normalised, pillar, prism, to_object

# ---------------------------------------------------------------- where it stands
AXIS = 67.6  # bearing of +X (L)
LATITUDE, LONGITUDE = 38.5098895, -122.8054839  # shaft axis at ground (L)
# The app adds height to its own field elevation (39.01 m) until it knows the ground it draws under the model, then heightAboveGround to that.
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 16.3, "heightAboveGround": 19.73, "heading": 248}  # brief; D, in the app
EYES = (19.72, 20.18)  # the eye above the model's ground with terrain flattening on and off (brief)
REPLACES = ["way/531505320"]  # brief
ROAD, TERMINAL, AIRFIELD, CAR_PARK = range(4)

# ---------------------------------------------------------------- shaft: square, a smooth bay up the middle of each face
SKIRT, SHAFT, BAY, PROUD = -3.0, 4.32, 2.05, 0.15  # look guide; D, L; D; brief
SHAFT_TOP = 17.12  # D, four solved photos
TRIM = 0.25  # flat strip at each corner, beside the ribbed sheets (M)
JOINTS, JOINT, JOINT_HIGH = (13.65, 10.3, 6.95, 3.65), 0.92, 0.03  # D; brief
LOUVRE = ((-3.25, -2.73), (16.2, 16.75))  # on the airfield face: to the right of its middle, height (M)
LOUVRE_TONE = 0.70  # of the pale boxes' paint, on both wall louvres: grey squares, not holes (M)

# ---------------------------------------------------------------- windows
ROWS = ((14.65, 15.85), (11.25, 12.45), (8.0, 9.2), (4.65, 5.85))  # M
WINDOW, LIGHTS = 1.8, 4  # half the width (D), lights in a row (D)
KINDS = {  # from the left, seen from outside: d a dark light, p a pale one, l a louvre (brief)
    ROAD: ("dddd", "pddd", "pddd", "pddd"),
    TERMINAL: ("dddd", "pppp", "dddd", "dddd"),
    AIRFIELD: ("pppl", "pppp", "pppp", "pppp"),
    CAR_PARK: ("lppl", "pppp", "pppl", "pppp"),
}
HOOD = (1.95, 0.06, 0.10)  # half the width, height, how far it stands out (F)
INTO = 0.03  # how far one shape goes on inside another (chosen)
COOLERS = (  # face, row, to the right of its middle, width, height, depth (D)
    (CAR_PARK, 1, 1.0, 0.65, 0.5, 0.5), (CAR_PARK, 2, 0.0, 0.65, 0.5, 0.5), (AIRFIELD, 0, -1.5, 0.65, 0.5, 0.5),
    (TERMINAL, 1, 0.3, 0.65, 0.5, 0.5), (TERMINAL, 0, 1.1, 0.5, 0.35, 0.3),
)  # fmt: skip
GRILLE, GRILLE_IN = 0.25, 0.06  # tone (M) and margin (chosen) of the grille on an air conditioner's front

# ---------------------------------------------------------------- foot of the road and car park faces
FOOT_TOP = 2.60  # over it the bay is cut for the windows, under it for the ground row (chosen)
GROUND_HEAD, GROUND_LIGHT = 2.45, 1.40  # D
GROUND_CELLS = ((-1.8, 0.2, "pair"), (0.3, 1.25, "door"), (1.4, 1.8, "single"))  # on the road face; mirrored on the car park one (D, S)

# ---------------------------------------------------------------- catwalk and cab: height, a (axis to the middle of a side)
EDGE_FOOT, EDGE = (SHAFT_TOP, 4.47), (17.35, 4.47)  # D; L, M
WALL_FOOT, SILL, HEAD = (17.35, 3.05), (19.3, 3.13), (21.2, 3.70)  # L; M; M
RIM, RIM_IN = (21.95, 3.95), (21.95, 3.80)  # L, M; S
# The deck lies at 21.65 m on average, as in the lidar, but falls 0.10 m to its middle, so that its near half turns away from a viewer 40 m up
# and 1 km off. With the brief's fall of 0.05 m the app drew its edge as dashes across the blue band. A bowl with raised corners drew them on
# the diagonal, and a deeper one at 300 m (chosen).
DECK, DECK_MIDDLE = (21.69, 3.35), 21.59
CAB_LOUVRE = ((0.6, 1.05), (17.9, 18.2))  # on the terminal side: to the right of its middle, height (M)
CEILING_POINT, CEILING_FOLD, CEILING, CEILING_TOP = (21.50, 0.05), (21.45, 2.0), (21.40, 3.15), (21.55, 3.15)  # brief

# ---------------------------------------------------------------- window bars
BAR, BAR_DEEP, BAR_S = 0.12, 0.10, 1.24  # F; brief; D: to either side of the middle, at sill and head alike
BAR_PROUD, CORNER_PROUD = 0.03, 0.015  # over the glass (brief); at a corner of the glass, where its sides stand out farther (chosen)
# The cab's wall is not drawn from inside, so a bar that ended at the sill would hang in the air. One bar for the eye is made of
# three boxes: on the glass, over it to the ceiling and under it, behind the wall, to the deck. The upper and the lower one lie in the
# plane through the eye and the bar on the glass, so that the three make one line (brief; as at KSMF).
OVER_START, OVER_BEHIND, OVER_PAST, OVER_INTO = 0.12, 0.18, 0.07, 0.06  # under the glass head, behind it, past the ceiling's edge, into it
UNDER_A, UNDER_CORNER = 3.02, 4.21  # outer face behind the wall (brief), and along the diagonal at a corner (chosen)
UNDER_FOOT, UNDER_TOP = (17.33, 17.40), (19.50, 19.56)  # at the outer and the inner face: cut along the line of sight (brief, chosen)

# ---------------------------------------------------------------- catwalk rail and ladders
THIN, POST_IN = 0.05, 0.02  # rails, posts and ladders (brief); how far a post stands inside its rail's line, and a rung outside (chosen)
RAIL_A, RAIL_TOPS, RAIL_BAYS, RAIL_FOOT = 4.40, (18.35, 17.95), 6, 17.30  # D; M, D; D; chosen: in the deck
ROOF_LADDER = True  # it stands in the controller's view toward the road; the owner chooses
UPPER_V, UPPER_U, UPPER_FOOT, UPPER_TOP = (0.36, 0.84), 4.2, 17.33, 23.3  # D; the foot is chosen: in the deck
LOWER_U, LOWER_V, LOWER_TOP = (3.07, 3.52), 4.7, 18.6  # D
CAGE_U, CAGE_V, CAGE_FOOT, HOOPS, CAGE_BARS = (2.9, 3.7), 5.35, 2.6, 14, 5  # D, between two photos; uprights F; hoops 1.23 m apart
RUNG = 0.3  # brief
BRACKETS = (3.45, 8.25, 13.05)  # tops of the short bars that hold the ladder off the wall (chosen)

# ---------------------------------------------------------------- roof
# Feet of whips, lamp poles and the rail's posts, inside the rim's wedge. At the brief's 21.75 m the lower eye still saw some of them under
# the ceiling's edge; these stand just over its line of sight, 3 cm apart where two meet (chosen).
WHIP_FOOT, POLE_FOOT, ROOF_RAIL_FOOT = 21.785, 21.80, 21.75
ROOF_RAIL_A, ROOF_RAIL_TOPS, ROOF_POSTS = 3.75, (22.85, 22.4), (-3.75, -1.25, 1.25, 3.75)  # M, F; M
BEACON, BEACON_WIDE, BEACON_POST = (22.4, 23.25), 0.55, 0.25  # L, D
CABINET_U, CABINET, CABINET_RISE = (2.7, 3.2), ((3.0, 21.75), (3.7, 22.8)), (3.25, 21.87)  # L, D; where and to what its underside rises (chosen)
WHIPS = (
    (3.8, -3.55, 27.4), (-3.6, 3.8, 27.4), (1.35, 3.8, 26.1), (3.8, 1.4, 25.8), (3.8, 0.4, 24.4), (0.05, 3.8, 23.7),
    (-1.2, 3.8, 23.7), (0.8, -3.78, 26.0), (-2.8, -3.78, 25.6), (-3.8, 1.2, 23.6), (-3.8, -1.3, 23.7),
)  # fmt: skip  # u, v and tip (M, D); the two at v -3.78 stand 3 cm out of the brief's place, clear of the rail (chosen)
WHIP, POLE = 0.06, 0.08  # brief
LAMPS, LAMP_Z, LAMP_SIZE = ((3.8, 3.8), (-3.8, -3.8)), 24.1, 0.5  # D; brief

# ---------------------------------------------------------------- canopies and boxes
PARK_U, PARK_V, PARK_Z, PARK_FALL = (-3.0, 2.5), -6.1, (3.0, 3.3), 0.05  # L
PARK_POSTS, PARK_POST = ((-2.85, -5.95), (2.35, -5.95)), 0.15  # D, S
ROAD_V, ROAD_U, ROAD_Z = (-1.05, 2.1), 5.85, (2.72, 2.85)  # L, D
RODS, ROD_WALL, ROD_FRONT = (-0.4, 0.7, 1.8), 3.85, (5.78, 2.80)  # D; its end lies inside the slab (chosen)
DUCT_V, DUCT_Z, DUCT_U = (2.65, 3.30), (16.25, 16.80), 5.0  # M; M; L
FAN_V, FAN_Z, FAN_WIDE, FAN_MOUTH = 3.65, 15.7, 0.65, 0.52  # M: beside the duct, not under it
COOLER_V, COOLER_Z, COOLER_U = (2.7, 3.5), (3.9, 4.6), 5.65  # D
SCOOP_V, SCOOP_Z, SCOOP_U = (2.85, 3.75), (4.6, 5.58), 5.2  # D
DUCT_TONE, MOUTH_TONE, COOLER_TONE = 0.70, 0.60, 0.35  # of the pale boxes' paint: duct and fan, the fan's disc, cooler and scoop (M)

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
WHITE = "#D3D4D2"
PAINTS = {
    "ribbed": ("wall_ribbed", WHITE, 0.75, 1),
    "white": ("wall_plain", WHITE, 0.75, 1),
    "blue": ("blue_band", "#7F90AB", 0.70, 1),
    "cab": ("cab_glass", "#14191C", 0.10, 2),  # at the foot; CAB_HEAD at the head
    "glass": ("shaft_glass", "#2B3138", 0.30, 1),  # a dark light; PALE, FRAME and SLAT are drawn beside it
    "matt": ("matt_top", "#B9BDBF", 0.90, 1),  # the roof's tone; CATWALK_TONE shades it
    "grey": ("rail_grey", "#7F858A", 0.85, 1),
    "pale": ("pale_box", "#B9BDBF", 0.85, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "beacon": ("beacon_red", "#A0726A", 0.75, 1),
    "lamp": ("obstruction_light", "#C4756F", 0.50, 1),
}
CAB_HEAD, PALE, FRAME, SLAT, CATWALK = "#2A3338", "#A1A6A9", "#B9BDBF", "#3A3C3E", "#8F9498"  # brief
CATWALK_TONE = textures.to_linear(textures.rgb(CATWALK)) / textures.to_linear(textures.rgb(PAINTS["matt"][1]))
RIM_TONE = 0.75  # of the roof's paint on the rim's narrow top, which the sun drew as a dotted line over the band (chosen)
SHARED = {"bay": "white", "door": "white"}  # faces that lie on a drawing of the sheet, in another one's material
RED_LIGHT = (1.0, 0.05, 0.02)  # brief; linear, as the next
CAB_LIGHT = ((0.044, 0.041, 0.038), (0.030, 0.028, 0.026))  # at the foot and at the head (brief)

# ---------------------------------------------------------------- images
TILE, TILE_WIDE, RIBS, RIB_SLOPE = 512, 3.2, 16, 0.18  # brief; the steepest slope of a rib, by the photos' swing in raking sun (M)
SHEET, PER_METRE, GUTTER = 1024, 128, 12  # pixels
LIGHT_WIDE, LIGHT_HIGH = 2 * WINDOW / LIGHTS + 0.06, 1.2  # a drawn light has the frame's whole width at both sides
FRAME_WIDE, CROSS_BAR, CROSS_WIDE = 0.06, 0.45, 0.05  # D; over the foot (D); chosen
UPRIGHT = 0.65  # joints in the bay, to either side of the middle (F)
BAY_HIGH = 2.4  # metres of the bay under a window that are drawn
STREAK = 0.10  # the darkest streak, of the wall's light: 4 L* (brief)
PICTURES = {  # left, foot, width and height in pixels
    "bay jointed": (12, 12, 525, 307),
    "bay": (12, 343, 525, 307),
    "d": (561, 12, 123, 154),
    "p": (708, 12, 123, 154),
    "l": (855, 12, 123, 154),
    "pair": (561, 190, 256, 134),
    "single": (841, 190, 51, 134),
    "door": (561, 348, 122, 314),
    "cab": (707, 348, 96, 340),
    "white": (827, 348, 64, 64),
}

rng = np.random.default_rng(679)


# ================================================================ helpers
def on_face(k, out, s, z):
    """A point out from the axis on the way of face k, s to the right of its middle seen from outside."""
    x, y = ((1, 0), (0, 1), (-1, 0), (0, -1))[k]
    return np.array([x * out - y * s, y * out + x * s, z], float)


def square(level):
    """The corners of a level, anticlockwise from above. Corner k is the left one of face k."""
    z, a = level
    return [on_face(k, a, -a, z) for k in range(4)]


def stepped(level):
    """The catwalk's outline: a square that steps out over each bay, as far beside the bay as it stands out from it."""
    z, a = level
    side = BAY + a - SHAFT
    return [on_face(k, out, s, z) for k in range(4) for out, s in ((a, -a), (a, -side), (a + PROUD, -side), (a + PROUD, side), (a, side))]


def between(low, high, z):
    """How far from the axis a side stands at a height between two levels."""
    return low[1] + (high[1] - low[1]) * (z - low[0]) / (high[0] - low[0])


def spread_of(points):
    """How far points stand from the axis, as the sides count it."""
    return np.abs(np.asarray(points)[..., :2]).max(-1)


def picture_uv(name, across, up):
    """A place on one of the drawings of the sheet, both parts from 0 to 1."""
    left, foot, wide, high = PICTURES[name]
    return (left + across * wide) / SHEET, (foot + up * high) / SHEET


def settle(solid):
    """Puts plain white on its spot of the sheet and the cab's glass on its ramp, and gives drawn faces their own material."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material == "cab":
            uvs = [picture_uv("cab", 0.5, (solid.points[i][2] - SILL[0]) / (HEAD[0] - SILL[0])) for i in ids]
        elif material == "white":
            uvs = [picture_uv("white", 0.5, 0.5)] * 3
        kept.append((ids, SHARED.get(material, material), uvs, normals, shades))
    solid.triangles = kept
    return solid


def around(solid, low, high, material, shades=(1.0, 1.0)):
    """The band between two loops with the same number of points. shades are its tones at the lower and the upper one."""
    (first, last), n = shades, len(low)
    for i in range(n):
        j = (i + 1) % n
        solid.face([low[i], low[j], high[j], high[i]], material, shade=[first, first, last, last])


def framed(solid, outer, inner, material, inside, tone=1.0):
    """A flat face with a cell of another material or tone in it. Both loops have four corners, listed alike."""
    around(solid, outer, inner, material)
    solid.face(inner, inside, shade=tone)


def across_v(name, profile, v, material, shade):
    """A closed shape: an outline of u and z, anticlockwise with u to the right, between two v."""
    far, near = ([np.array([u, y, z]) for u, z in profile] for y in (v[1], v[0]))
    return prism(name, far, near, material, shade)


def fitting(name, k, s, out, z, material):
    """An upright block on face k: between two places along it, two distances from the axis and two heights."""
    ends = np.array([on_face(k, o, t, 0) for o, t in zip(out, s)])
    x, y = np.sort(ends[:, 0]), np.sort(ends[:, 1])
    return box(name, x, y, *z, material)


def post(name, place, thick, foot, top, material, head=0.0):
    """An upright square bar. Its foot is cut slanting and faces the axis, so that no level face lies hidden in rim or deck.

    head is how steeply its top rises outward, for a post that ends inside a rail.
    """
    corners = [np.add(place, d) for d in np.array([(1, -1), (1, 1), (-1, 1), (-1, -1)]) * thick / 2]
    away = normalised(np.asarray(place, float))
    base, tip = ([np.array([*p, z + slope * (p - place) @ away]) for p in corners] for z, slope in ((foot, -0.5), (top, head)))
    return prism(name, base, tip, material)


def rail_between(p, q, top, into):
    """A level bar along u or v between two uprights as thick as itself. into is how far it goes on inside each."""
    p, q = np.minimum(p, q), np.maximum(p, q)
    along = int(np.argmax(q - p))
    low, high = p - THIN / 2, q + THIN / 2
    low[along], high[along] = p[along] + THIN / 2 - into, q[along] - THIN / 2 + into
    return box("rail", (low[0], high[0]), (low[1], high[1]), top - THIN, top, "grey")


def rail_round(a, stations, top):
    """A closed level rail round all four sides, on the heads of its posts. It is cut between the posts, not at them."""
    solid, half = Solid("top rail"), THIN / 2
    cuts = [(p + q) / 2 for p, q in pairwise(stations)]
    loop = lambda out, z: [on_face(k, a + out, s, z) for k in range(4) for s in (-a - out, *cuts)]
    rings = [loop(out, z) for out, z in ((half, top - THIN), (half, top), (-half, top), (-half, top - THIN))]
    for low, high in pairwise([*rings, rings[0]]):
        around(solid, low, high, "grey")
    return solid


# ================================================================ shaft, catwalk, cab
RIB_ROWS = sorted({SKIRT, *GROUND_ROWS, *(z + d for z in JOINTS for d in (-JOINT_HIGH / 2, JOINT_HIGH / 2)), *LOUVRE[1], SHAFT_TOP})
FOOT_ROWS = (SKIRT, *GROUND_ROWS, GROUND_HEAD, FOOT_TOP)
BAY_ROWS = sorted({z for row in ROWS for z in row} | {SHAFT_TOP})
BAY_COLUMNS = (-BAY, -WINDOW, -WINDOW / 2, 0.0, WINDOW / 2, WINDOW, BAY)


def rib_columns(k, side):
    """Where the wall to one side of a bay is cut, from left to right."""
    cuts = {BAY, SHAFT - TRIM, SHAFT}
    if side < 0:
        return sorted({-c for c in cuts} | (set(LOUVRE[0]) if k == AIRFIELD else set()))
    return sorted(cuts)


def foot_cells(k):
    """The ground row of a face: from where to where, and what is drawn there."""
    if k == ROAD:
        return GROUND_CELLS
    return tuple((-b, -a, name) for a, b, name in GROUND_CELLS[::-1]) if k == CAR_PARK else ()


def foot_columns(k):
    cells = foot_cells(k)
    return sorted({-BAY, BAY, *(s for a, b, _ in cells for s in (a, b))}) if cells else BAY_COLUMNS


def build_shell():
    """Shaft, soffit, catwalk, cab and roof deck: one closed shape, with nothing across it inside."""
    solid, foot, top = Solid("tower"), [], []
    for k in range(4):
        for side in (-1, 1):
            rib_sheet(solid, k, side)
            edge = [on_face(k, SHAFT, side * BAY, z) for z in RIB_ROWS]
            front = [on_face(k, SHAFT + PROUD, side * BAY, z) for z in (*FOOT_ROWS, *BAY_ROWS)]
            solid.strip(edge, front, "white", side * on_face(k, 0, 1, 0), shade=lambda p: ground_shade(p[2]))
        bay_foot(solid, k)
        bay_windows(solid, k)
        for ring, columns, z in ((foot, foot_columns(k), SKIRT), (top, BAY_COLUMNS, SHAFT_TOP)):
            ring += [on_face(k, SHAFT, s, z) for s in rib_columns(k, -1)]
            ring += [on_face(k, SHAFT + PROUD, s, z) for s in columns]
            ring += [on_face(k, SHAFT, s, z) for s in rib_columns(k, 1)[:-1]]
    solid.flat(foot, lambda x, y: SKIRT, "white", up=False, shade=lambda p: ground_shade(SKIRT))
    solid.flat(stepped(EDGE_FOOT), lambda x, y: SHAFT_TOP, "blue", holes=[top], up=False)
    around(solid, stepped(EDGE_FOOT), stepped(EDGE), "blue")
    solid.flat(stepped(EDGE), lambda x, y: EDGE[0], "matt", holes=[square(WALL_FOOT)], shade=lambda p: CATWALK_TONE)
    build_cab(solid)
    return solid


def rib_sheet(solid, k, side):
    """The wall to one side of a bay: ribbed sheets with their level joints, a flat trim at the corner, and the louvre."""
    for low, high in pairwise(RIB_ROWS):
        joint = high - low < 1.5 * JOINT_HIGH
        for left, right in pairwise(rib_columns(k, side)):
            places = [(left, low), (right, low), (right, high), (left, high)]
            corner = [on_face(k, SHAFT, *p) for p in places]
            if k == AIRFIELD and LOUVRE[0][0] <= left < LOUVRE[0][1] and side < 0 and LOUVRE[1][0] <= low < LOUVRE[1][1]:
                solid.face(corner, "pale", shade=LOUVRE_TONE)
            elif max(abs(left), abs(right)) > SHAFT - 1e-6:
                solid.face(corner, "white", shade=[ground_shade(z) for _, z in places])
            else:
                tone = JOINT if joint else 1.0
                solid.face(corner, "ribbed", [(s / TILE_WIDE, z / TILE_WIDE) for s, z in places], None, [tone * ground_shade(z) for _, z in places])


def bay_foot(solid, k):
    """The lowest part of a bay: plain, or with the ground row's lights and door, whose drawing runs straight down into the skirt."""
    for low, high in pairwise(FOOT_ROWS):
        for left, right in pairwise(foot_columns(k)):
            places = [(left, low), (right, low), (right, high), (left, high)]
            corner, shades = [on_face(k, SHAFT + PROUD, *p) for p in places], [ground_shade(z) for _, z in places]
            start, end, name = next((c for c in foot_cells(k) if c[0] <= left and right <= c[1]), (0, 1, None))
            across = lambda s: (s - start) / (end - start)
            if name == "door" and high <= GROUND_HEAD:
                solid.face(corner, "door", [picture_uv("door", across(s), max(z, 0) / GROUND_HEAD) for s, z in places], None, shades)
            elif name in ("pair", "single") and low == GROUND_LIGHT:
                solid.face(corner, "glass", [picture_uv(name, across(s), (z - low) / (high - low)) for s, z in places])
            else:
                solid.face(corner, "white", None, None, shades)


def bay_windows(solid, k):
    """A bay from the ground row up: four rows of lights, and between them smooth wall with two joints and faint streaks."""
    wall = lambda s, z: on_face(k, SHAFT + PROUD, s, z)

    def under(row, name):
        """Places on the drawing of the bay under a row of windows, turned about on every other one."""
        way = 1 if (row + k) % 2 else -1
        return lambda s, z: picture_uv(name, 0.5 + way * s / 2 / BAY, 1 - (ROWS[row][0] - z) / BAY_HIGH)

    spread, first = under(3, "bay"), BAY_ROWS[0]
    side = lambda p: spread(p @ on_face(k, 0, 1, 0), p[2])
    foot, head = ([wall(s, z) for s in columns] for columns, z in ((foot_columns(k), FOOT_TOP), (BAY_COLUMNS, first)))
    solid.strip(foot, head, "bay", on_face(k, 1, 0, 0), uv=side)
    for low, high in pairwise(BAY_ROWS):
        row = next((n for n, (foot, _) in enumerate(ROWS) if foot == low), None)
        above = next((n for n, (foot, _) in enumerate(ROWS) if foot == high), None)
        for n, (left, right) in enumerate(pairwise(BAY_COLUMNS)):
            places = [(left, low), (right, low), (right, high), (left, high)]
            corner = [wall(*p) for p in places]
            if row is not None and 0 < n <= LIGHTS:
                solid.face(corner, "glass", light_uv(KINDS[k][row][n - 1], n - 1))
            elif above is not None:
                spread_here = under(above, "bay jointed")
                solid.face(corner, "bay", [spread_here(*p) for p in places])
            else:
                solid.face(corner, "white")


def light_uv(kind, n):
    """Where a light lies on its drawing: half the frame at a neighbour, the whole of it at the end of the row."""
    half = FRAME_WIDE / 2 / LIGHT_WIDE
    left, right = 0 if n == 0 else half, 1 if n == LIGHTS - 1 else 1 - half
    return [picture_uv(kind, *p) for p in ((left, 0), (right, 0), (right, 1), (left, 1))]


def build_cab(solid):
    """Wall with its louvre, glass, blue band, rim and roof deck. Wall and glass share their corners at the sill."""
    foot, sill, head, rim, rim_in, deck = (square(level) for level in (WALL_FOOT, SILL, HEAD, RIM, RIM_IN, DECK))
    for k in range(4):
        j = (k + 1) % 4
        wall = [foot[k], foot[j], sill[j], sill[k]]
        if k == TERMINAL:
            (left, right), (low, high) = CAB_LOUVRE
            cell = [on_face(k, between(WALL_FOOT, SILL, z), s, z) for s, z in ((left, low), (right, low), (right, high), (left, high))]
            framed(solid, wall, cell, "white", "pale", LOUVRE_TONE)
        else:
            solid.face(wall, "white")
        solid.face([deck[k], deck[j], np.array([0, 0, DECK_MIDDLE])], "matt")
    around(solid, sill, head, "cab")
    around(solid, head, rim, "blue")
    around(solid, rim, rim_in, "matt", (RIM_TONE, RIM_TONE))
    around(solid, rim_in, deck, "matt")


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the band all round."""
    solid = Solid("ceiling")
    rings = [square(level) for level in (CEILING_POINT, CEILING_FOLD, CEILING, CEILING_TOP)]
    # Edge and top lie closed in behind the band. In its paint they cannot be seen where the app lets them through it.
    for (low, high), material in zip(pairwise(rings), ("dark", "dark", "blue")):
        around(solid, low, high, material)
    solid.face(rings[0][::-1], "dark")
    solid.face(rings[-1], "blue")
    return solid


# ================================================================ window bars
class Sight:
    """One of the twelve bars as the eye sees it: the way it faces, and the plane through the eye and its line on the glass."""

    def __init__(self, k, place):
        """place is how far right of the middle of face k it stands, or None for the bar on that face's left corner."""
        self.corner = place is None
        self.way = normalised(on_face(k, 1, -1, 0)) if self.corner else on_face(k, 1, 0, 0)
        self.side = np.array([-self.way[1], self.way[0], 0])
        self.far = math.sqrt(2) if self.corner else 1.0  # how much farther out than a side the glass stands on this way
        self.proud = CORNER_PROUD if self.corner else BAR_PROUD
        ends = [self.way * self.glass(z) + self.side * (place or 0) + [0, 0, z] for z in (SILL[0], HEAD[0])]
        self.eye = np.array([0, 0, sum(EYES) / 2])
        self.flat = np.cross(ends[0] - self.eye, ends[1] - self.eye)

    def glass(self, z):
        """How far out the inner face of the bar on the glass lies at a height."""
        return between(SILL, HEAD, z) * self.far + self.proud - BAR_DEEP

    def at(self, out, z):
        """The place on the bar's plane so far out along its way and at that height."""
        place = self.way * out + [0, 0, z]
        return place - self.side * (self.flat @ (place - self.eye)) / (self.flat @ self.side)


SIGHTS = [Sight(k, place) for k in range(4) for place in (None, -BAR_S, BAR_S)]


def bar(name, sight, ends, wide, foot, head):
    """A closed bar between two points of its inner face's middle. foot and head are how much higher its outer and its inner edge are cut.

    Its outer face is white, the others grey. The inner face is lit as if it stood upright, so that the three bars that the eye
    reads as one have one tone.
    """
    low, high = ends
    along = (high - low) / (high[2] - low[2])
    corners = ((1, -1), (1, 1), (0, 1), (0, -1))  # outward and to the side, anticlockwise from above
    loop = lambda inner, cut: [inner + sight.way * out * BAR_DEEP + sight.side * side * wide / 2 + along * cut[1 - out] for out, side in corners]
    solid, base, top = Solid(name), loop(low, foot), loop(high, head)
    for i in range(4):
        j = (i + 1) % 4
        solid.face([base[i], base[j], top[j], top[i]], "grey" if i else "white", None, [-sight.way] * 4 if i == 2 else None)
    solid.face(top, "grey")
    solid.face(base[::-1], "grey")
    return solid


def build_bars():
    """Twelve bars for the eye, each from the ceiling's edge to the catwalk's deck and made of three boxes."""
    made = []
    for sight in SIGHTS:
        ends = [sight.at(sight.glass(z), z) for z in (SILL[0], HEAD[0])]
        made.append(bar("bar", sight, ends, BAR, (0, -0.05), (0, 0.10)))
        # Nearer to the eye than the bar on the glass, the other two are narrower by the same part.
        start = HEAD[0] - OVER_START
        out = sight.glass(start) - OVER_BEHIND + BAR_DEEP / 2 - sight.proud
        ends = sight.at(out, start), sight.at(CEILING[1] * sight.far - OVER_PAST - BAR_DEEP / 2, CEILING[0] + OVER_INTO)
        made.append(bar("bar over the glass", sight, ends, BAR * out / sight.glass(start), (0, -0.05), (0, 0.03)))
        out = (UNDER_CORNER if sight.corner else UNDER_A) - BAR_DEEP
        narrow = BAR * out / sight.glass(UNDER_TOP[0])
        ends = [sight.at(out, sum(cut) / 2) for cut in (UNDER_FOOT, UNDER_TOP)]
        cuts = [[z - sum(cut) / 2 for z in cut] for cut in (UNDER_FOOT, UNDER_TOP)]
        made.append(bar("bar under the glass", sight, ends, narrow, *cuts))
    return made


# ================================================================ rails and ladders
def fence(a, stations, foot, tops):
    """Posts at the stations of each side and level rails between them. The last station of a side is the first of the next."""
    # The posts stand a little inside the rails' line, or the sides of post and rail would lie in one plane.
    places = [on_face(k, a - POST_IN, s - POST_IN * np.sign(s) * (abs(s) == a), 0)[:2] for k in range(4) for s in stations[:-1]]
    made = [post("rail post", p, THIN, foot, tops[0] - THIN / 2, "grey", 0.4) for p in places]
    return [*made, rail_round(a, stations, tops[0]), *lower_rails(a, stations, tops[1])]


def lower_rails(a, stations, top):
    """Level rails from post to post, on the line of the upper one."""
    made = []
    for k in range(4):
        for left, right in pairwise(stations):
            ends = (max(left, -a + POST_IN), min(right, a - POST_IN))
            made.append(rail_between(*(on_face(k, a, s, 0)[:2] for s in ends), top, THIN / 2 - 0.0002))  # two rails that touched would be one shape
    return made


def build_rails():
    stations = np.linspace(-RAIL_A, RAIL_A, RAIL_BAYS + 1)
    return fence(RAIL_A, stations, RAIL_FOOT, RAIL_TOPS) + fence(ROOF_RAIL_A, ROOF_POSTS, ROOF_RAIL_FOOT, ROOF_RAIL_TOPS)


def rungs(p, q, out, low, high):
    """The rungs of a ladder. They stand a little farther out than its rails, or the sides of both would lie in one plane."""
    return [rail_between(p + POST_IN * out, q + POST_IN * out, z + THIN / 2, 0.005) for z in np.arange(low, high, RUNG)]


def build_roof_ladder():
    """The ladder from the catwalk to the roof, on the road side, without its cage."""
    places = [np.array([UPPER_U, v]) for v in UPPER_V]
    made = [post("roof ladder", p, THIN, UPPER_FOOT, UPPER_TOP, "grey") for p in places]
    return made + rungs(*places, np.array([1, 0]), EDGE[0] + RUNG, UPPER_TOP - 0.1)


def build_ground_ladder():
    """The ladder from the ground to the catwalk, on the terminal side, in its cage of half hoops and uprights."""
    places, half = [np.array([u, LOWER_V]) for u in LOWER_U], THIN / 2
    made = [box("ladder", (u - half, u + half), (LOWER_V - half, LOWER_V + half), SKIRT, LOWER_TOP, "grey") for u in LOWER_U]
    made += rungs(*places, np.array([0, 1]), RUNG, LOWER_TOP - 0.1)
    for u in (LOWER_U[0] + POST_IN, LOWER_U[1] - POST_IN):
        made += [box("bracket", (u - half, u + half), (SHAFT - INTO, LOWER_V), z - THIN, z, "grey") for z in BRACKETS]
    radius = (CAGE_U[1] - CAGE_U[0]) / 2 - half
    middle = np.array([sum(CAGE_U) / 2, CAGE_V - 0.001 - half - radius])
    turns = np.linspace(math.pi, 0, 9)
    line = [places[0], *(middle + radius * np.array([math.cos(t), math.sin(t)]) for t in turns), places[1]]
    for z in np.linspace(CAGE_FOOT + half, LOWER_TOP - 0.02 - half, HOOPS):  # rails and uprights end 2 cm higher
        made.append(hoop(line, z))
    for t in np.linspace(math.pi, 0, CAGE_BARS):
        way = np.array([math.cos(t), math.sin(t)])
        spot, side = middle + (radius - half) * way, np.array([-way[1], way[0]])
        outline = [spot + half * (x * way + y * side) for x, y in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
        base, top = ([np.array([*p, z]) for p in outline] for z in (CAGE_FOOT - 0.02, LOWER_TOP))
        made.append(prism("cage upright", base, top, "grey"))
    return made


def hoop(line, z):
    """A flat square bar bent along a line seen from above, mitred at its bends and closed at both ends."""
    solid, half, ways = Solid("cage hoop"), THIN / 2, [normalised(b - a) for a, b in pairwise(line)]
    rings = []
    for i, p in enumerate(line):
        before, after = (np.array([-w[1], w[0]]) for w in (ways[max(i - 1, 0)], ways[min(i, len(ways) - 1)]))
        left = (before + after) / (1 + before @ after) * half
        rings.append([np.array([*(p + side * left), z + up * half]) for side, up in ((1, -1), (-1, -1), (-1, 1), (1, 1))])
    for one, two in pairwise(rings):
        for i in range(4):
            j = (i + 1) % 4
            solid.face([one[i], one[j], two[j], two[i]], "grey", facing=(one[i] + one[j]) - sum(one) / 2)
    solid.face(rings[0], "grey", facing=line_way(-ways[0]))
    solid.face(rings[-1], "grey", facing=line_way(ways[-1]))
    return solid


def line_way(way):
    return np.array([*way, 0.0])


# ================================================================ roof
def build_roof():
    """Beacon, cabinet, whips and the two red lamps on their poles."""
    half = BEACON_POST / 2
    plan = [np.array([x, y]) * half for x, y in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
    foot, head = (
        [np.array([*p, z(p)]) for p in plan] for z in (lambda p: (DECK_MIDDLE + CEILING_TOP[0]) / 2 - 0.005, lambda p: BEACON[0] + 0.15 + p[0])
    )
    (near, low), (far, high) = CABINET
    turn, risen = CABINET_RISE
    side = [(near, low), (turn, low), (far, risen), (far, high), (near, high)]  # its underside rises along the rim's inner slope
    west, east = ([np.array([u, v, z]) for v, z in side] for u in CABINET_U)
    made = [
        prism("beacon post", foot, head, "grey"),
        pillar("beacon", 0, 0, BEACON_WIDE / 2, *BEACON, "beacon", sides=12),
        prism("cabinet", west, east, "pale"),
    ]
    made += [post("whip", (u, v), WHIP, WHIP_FOOT, tip, "grey") for u, v, tip in WHIPS]
    for place in LAMPS:
        made.append(post("lamp pole", place, POLE, POLE_FOOT, LAMP_Z - LAMP_SIZE / 2 + 0.05, "grey"))  # it ends inside the ball
        made.append(ball("lamp", (*place, LAMP_Z), LAMP_SIZE / 2, "lamp"))
    return made


# ================================================================ canopies and boxes
def back_outline(k, start, end):
    """The hidden back of a slab on face k from left to right: just inside the wall, and just inside the bay where it stands out."""
    wall, bay, step = SHAFT - INTO, SHAFT + PROUD - INTO, BAY - INTO
    out = lambda s: bay if abs(s) < step else wall
    line = [(start, out(start))]
    for s in (-step, step):
        if start < s < end:
            line += [(s, wall), (s, bay)] if s < 0 else [(s, bay), (s, wall)]
    return [on_face(k, o, s, 0)[:2] for s, o in [*line, (end, out(end))]]


def build_canopies():
    """A slab over the door on the car park and on the road side, the one on two posts, the other on three rods."""
    (left, right), (low, high) = PARK_U, PARK_Z
    fall = lambda x, y: high - PARK_FALL * (-y - SHAFT) / (-PARK_V - SHAFT)
    outline = [np.array([left, PARK_V]), np.array([right, PARK_V]), *back_outline(CAR_PARK, left, right)[::-1]]
    made = [extrude("car park canopy", outline, low, fall, "white", "matt", "dark")]
    for u, v in PARK_POSTS:
        half = PARK_POST / 2
        square_of = [(u - half, v - half), (u + half, v - half), (u + half, v + half), (u - half, v + half)]
        made.append(
            extrude("canopy post", square_of, SKIRT, lambda x, y, v=v: low + 0.10 + (y - v), "white")
        )  # it ends inside the slab, on the slant
    outline = [np.array([ROAD_U, ROAD_V[0]]), np.array([ROAD_U, ROAD_V[1]]), *back_outline(ROAD, *ROAD_V)[::-1]]
    made.append(extrude("road canopy", outline, *ROAD_Z, "white", "matt", "dark"))
    return made + [rod(v) for v in RODS]


def rod(v):
    """A slanting square rod from the wall to the front of the road canopy."""
    ends = np.array([[SHAFT + PROUD - INTO, v, ROD_WALL], [ROD_FRONT[0], v, ROD_FRONT[1]]])
    along = normalised(ends[1] - ends[0])
    up, half = np.array([-along[2], 0, along[0]]), THIN / 2
    loops = [[p + half * (y * np.array([0, 1, 0]) + z * up) for y, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for p in ends]
    return prism("rod", *loops, "grey")


def build_boxes():
    """Duct, fan and cooler on the road face, hoods over the windows, and the air conditioners that stand out of them."""
    inside = SHAFT - INTO
    low, high = DUCT_Z
    duct = [(inside, low), (DUCT_U, low), (DUCT_U, high), (inside, high)]
    foot, top = COOLER_Z
    # Under the scoop the cooler's top falls toward the wall, and the scoop's underside with it, so that no level face lies in either.
    cooler = [(inside, foot), (COOLER_U, foot), (COOLER_U, top), (SCOOP_U - INTO, top), (inside, top - 0.35)]
    back = inside - 0.025  # apart from the cooler's
    scoop = [(back, top - 0.5), (SCOOP_U, top - 0.1), (SCOOP_U, SCOOP_Z[0]), (back, SCOOP_Z[1])]
    made = [
        across_v("duct", duct, DUCT_V, "pale", DUCT_TONE),
        build_fan(),
        across_v("cooler", cooler, COOLER_V, "pale", COOLER_TONE),
        across_v("scoop", scoop, SCOOP_V, "pale", COOLER_TONE),
    ]
    wall, (wide, thick, out) = SHAFT + PROUD, HOOD
    for k in range(4):
        made += [fitting("hood", k, (-wide, wide), (wall - INTO, wall + out), (head, head + thick), "white") for _, head in ROWS]
    return made + [air_conditioner(*unit) for unit in COOLERS]


def build_fan():
    """A round fan: a dark ring round a grey disc, its axis level and square to the wall."""
    solid, turns = Solid("fan"), np.radians(np.arange(0, 360, 22.5))
    way = [np.array([0, math.cos(t), math.sin(t)]) for t in turns]
    ring = lambda u, r: [np.array([u, FAN_V, FAN_Z]) + r * w for w in way]
    back, front, mouth = ring(SHAFT - INTO, FAN_WIDE / 2), ring(DUCT_U, FAN_WIDE / 2), ring(DUCT_U, FAN_MOUTH / 2)
    deep = np.array([DUCT_U - 0.2, FAN_V, FAN_Z])
    for i in range(len(turns)):
        j = (i + 1) % len(turns)
        solid.face([back[i], back[j], front[j], front[i]], "pale", None, [way[i], way[j], way[j], way[i]], DUCT_TONE)
        solid.face([front[i], front[j], mouth[j], mouth[i]], "dark")
        solid.face([mouth[i], mouth[j], deep], "pale", None, [(1, 0, 0)] * 3, MOUTH_TONE)  # lit as a flat disc
    solid.face(back, "pale", shade=DUCT_TONE, facing=(-1, 0, 0))
    return solid


def air_conditioner(k, row, s, wide, high, deep):
    """A closed box that stands on the foot of a window, with a darker grille on its front."""
    solid, wall, foot = Solid("air conditioner"), SHAFT + PROUD, ROWS[row][0]
    loop = lambda out, margin: [
        on_face(k, out, s + x * (wide / 2 - margin), foot + high / 2 + z * (high / 2 - margin)) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))
    ]
    back, front = loop(wall - INTO, 0), loop(wall + deep, 0)
    around(solid, back, front, "pale")
    framed(solid, front, loop(wall + deep, GRILLE_IN), "pale", "pale", GRILLE)
    solid.face(back[::-1], "pale")
    return solid


# ================================================================ images and materials
def draw_ribs():
    """Upright ribs as relief. Sixteen halve evenly with the image, and each begins at mid-height, so that afar they average to flat."""
    place = (np.arange(TILE) + 0.5) / TILE
    high = RIB_SLOPE * TILE_WIDE / RIBS / (2 * math.pi)
    return textures.normal_map(np.tile(high * np.sin(2 * math.pi * RIBS * place), (TILE, 1)), TILE_WIDE, TILE_WIDE)


def lines(size, places, wide):
    """How much of a set of lines covers each pixel along one side of a drawing. places are metres from its start."""
    at = (np.arange(size) + 0.5) / PER_METRE
    return np.max([np.clip((wide / 2 - np.abs(at - p)) * PER_METRE + 0.5, 0, 1) for p in places], axis=0)


def draw_lights(name, wide, high):
    """The panes of one kind of light, or of a ground row's lights, in their pale frame."""
    metres, tall = wide / PER_METRE, high / PER_METRE
    paint = {"p": PALE, "l": SLAT}.get(name, PAINTS["glass"][1])
    face = textures.blank(wide, high, textures.rgb(paint))
    if name == "l":
        slats = lines(high, np.arange(0.1, tall, 0.1), 0.03)
        face = textures.blend(face, textures.rgb(PAINTS["glass"][1]), np.tile(slats[:, None], (1, wide)))
    half = FRAME_WIDE / 2
    upright = [half, metres - half] + ([metres / 2] if name == "pair" else [])
    level = lines(high, [half, tall - half], FRAME_WIDE)
    if name in ("d", "p"):
        level = np.maximum(level, lines(high, [CROSS_BAR], CROSS_WIDE))
    return textures.blend(face, textures.rgb(FRAME), np.maximum(lines(wide, upright, FRAME_WIDE)[None, :], level[:, None]))


def draw_bay(wide, high, jointed):
    """The smooth wall under a row of windows, from its foot at the top of the drawing down: faint streaks, and two upright joints."""
    across = np.convolve(rng.standard_normal(wide + 40), np.hanning(9) / np.hanning(9).sum(), "same")[20:-20]
    s = (np.arange(wide) + 0.5) / wide * 2 * BAY - BAY
    under = np.clip((WINDOW - np.abs(s)) / 0.1, 0, 1)
    dirt = np.clip(across / across.std() / 2, 0, 1) * under
    fall = np.clip(1 - np.linspace(BAY_HIGH, 0, high) / 1.7, 0, 1) ** 1.3
    tone = 1 - STREAK * fall[:, None] * dirt[None, :]
    if jointed:
        tone = tone * (1 - (1 - JOINT) * lines(wide, [BAY - UPRIGHT, BAY + UPRIGHT], JOINT_HIGH)[None, :])
    return textures.to_srgb(textures.to_linear(textures.rgb(WHITE)) * tone[:, :, None])


def draw_door(wide, high):
    """The white door: a joint round it and a dark pane in its upper half."""
    metres, tall = wide / PER_METRE, high / PER_METRE
    edge = np.maximum(lines(wide, [0.02, metres - 0.02], 0.04)[None, :], lines(high, [tall - 0.02], 0.04)[:, None])
    face = textures.blend(textures.blank(wide, high, textures.rgb(WHITE)), textures.rgb(WHITE) * 0.8, edge)
    x, z = (np.arange(wide) + 0.5) / PER_METRE, (np.arange(high) + 0.5) / PER_METRE
    pane = (np.abs(x - metres / 2) < 0.28)[None, :] & (np.abs(z - 1.65) < 0.5)[:, None]
    return textures.blend(face, textures.rgb(PAINTS["glass"][1]), pane.astype(float))


def draw_sheet():
    """Every drawing in its place, each with its edge colours run on round it: colour, and light at night."""
    colour, glow = textures.blank(SHEET, SHEET, textures.rgb(WHITE)), np.zeros((SHEET, SHEET, 3))
    for name, (left, foot, wide, high) in PICTURES.items():
        up = np.linspace(0, 1, high)[:, None, None] * np.ones((1, wide, 1))
        light = np.zeros((high, wide, 3))
        if name.startswith("bay"):
            face = draw_bay(wide, high, name == "bay jointed")
        elif name == "door":
            face = draw_door(wide, high)
        elif name == "white":
            face = textures.blank(wide, high, textures.rgb(WHITE))
        elif name == "cab":
            face = textures.rgb(PAINTS["cab"][1]) * (1 - up) + textures.rgb(CAB_HEAD) * up
            light = np.array(CAB_LIGHT[0]) * (1 - up) + np.array(CAB_LIGHT[1]) * up
        else:
            face = draw_lights(name, wide, high)
        spot = (slice(foot - GUTTER, foot + high + GUTTER), slice(left - GUTTER, left + wide + GUTTER))
        for sheet, drawn in ((colour, face), (glow, light)):
            sheet[spot] = np.pad(drawn, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")
    return colour, textures.to_srgb(glow)


def make_materials():
    """The relief is the ribbed sheets' alone. Plain wall, windows and cab read the sheet; the rest are one colour each."""
    colour, glow = draw_sheet()
    sheet = textures.image("sheet_colour", colour)
    images = {
        "ribbed": {"normal": textures.image("ribs_relief", draw_ribs(), data=True)},
        "white": {"base": sheet},
        "glass": {"base": sheet},
        "cab": {"base": sheet, "glow_image": textures.image("sheet_glow", glow)},
        "lamp": {"glow": RED_LIGHT},
    }
    made = {}
    for key, (name, paint, rough, shine) in PAINTS.items():
        own = images.get(key, {})
        made[key] = textures.material(name, "#FFFFFF" if "base" in own else paint, rough, reflection=shine, **own)
    return made


def build(roof_ladder):
    solids = [build_shell(), build_ceiling(), *build_bars(), *build_rails(), *build_ground_ladder(), *build_roof(), *build_canopies(), *build_boxes()]
    if roof_ladder:
        solids += build_roof_ladder()
    return to_object("ksts tower", [settle(solid) for solid in solids], make_materials())


# ================================================================ measures
def pieces(model):
    """Every closed shape of the model: its material and its corners."""
    kind = lambda part: model.materials[model.material[part["triangles"][0]]]["name"]
    return [(kind(part), model.corners[part["triangles"]].reshape(-1, 3)) for part in measure.shells(model)]


def sized(parts, material, *spans):
    """The shapes of one material whose sizes along u, v and height lie in the spans given; None lets any size pass."""
    fits = lambda q: all(span is None or span[0] <= size <= span[1] for size, span in zip(np.ptp(q, axis=0), spans))
    return [q for name, q in parts if name == material and fits(q)]


def inward(probe, k, z, s=0.0, start=9.0):
    """What a level ray meets on its way in to face k: how far out from the axis, and the hit itself."""
    hit = probe.hit(on_face(k, start, s, z), -on_face(k, 1, 0, 0))
    return (float(hit[0] @ on_face(k, 1, 0, 0)), hit) if hit else (0.0, None)


def down(probe, u, v, top=90):
    return float(probe.hit((u, v, top), (0, 0, -1))[0][2])


def measure_box(report, model):
    low, high = model.corners.min((0, 1)), model.corners.max((0, 1))
    for name, value, target in (
        ("u from", low[0], -5.0), ("u to", high[0], 5.85), ("v from", low[1], -6.1), ("v to", high[1], CAGE_V),
        ("lowest", low[2], SKIRT), ("highest", high[2], 27.4),
    ):  # fmt: skip
        report.near(f"bounding box, {name}", value, target, max(0.10, 0.01 * abs(target)))


def measure_shaft(report, model, probe):
    beside, on_bay = [], []
    for k in range(4):
        beside += [inward(probe, k, z, s, 4.55)[0] for z in (1.0, 7.5, 14.0) for s in (-3.95, 3.95)]
        on_bay += [inward(probe, k, z, 1.95, 4.95)[0] for z in (1.0, 7.5, 14.0)]
    for name, found, target in (("beside the bay", beside, SHAFT), ("on the bay", on_bay, SHAFT + PROUD)):
        report.near(f"shaft {name}, farthest place on four faces at 1.0, 7.5 and 14 m", max(found, key=lambda a: abs(a - target)), target, 0.1)
        report.at_most(f"shaft {name}, most that the faces differ", max(found) - min(found), 0.01)
    p = model.corners[model.material == model.material_named("wall_ribbed")]
    flat = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    turns = {round(float(AXIS - math.degrees(math.atan2(n[1], n[0]))) % 360, 1) for n in flat}
    off = [min(abs(t - wanted) for t in turns) for wanted in (67.6, 157.6, 247.6, 337.6)]
    report.near("faces of the shaft, how many bearings", len(turns), 4, 0)
    report.at_most("faces of the shaft, degrees off bearings 67.6, 157.6, 247.6 and 337.6", max(off), 0.5)


def measure_cab(report, probe):
    clear = 2.0  # to the right of a side's middle, beside whips, posts and ladders
    for k in range(4):
        report.near(f"rim, face {k}, distance from the axis", inward(probe, k, RIM[0] - 0.02, clear)[0], RIM[1], 0.10)
        for z, a in ((19.32, 3.13), (21.18, 3.70)):
            report.near(f"glass, face {k} at {z} m", inward(probe, k, z, 0.0 if k else -0.3, 3.95)[0], a, 0.10)
        band = inward(probe, k, 21.5, clear, 4.1)[0]
        slope = lambda z: inward(probe, k, z, 0.5 if k else -0.5, 3.95)[0]
        run_on = slope(20.9) + (slope(20.9) - slope(19.6)) / 1.3 * 0.6
        report.near(f"blue band, face {k}, off the plane of the glass", band - run_on, 0, 0.03)
    report.near("roof rim", down(probe, 2.0, -3.87), RIM[0], 0.10)
    report.near("roof deck, outer edge", down(probe, 2.0, -3.34), DECK[0], 0.10)
    report.near("roof deck behind the rim", RIM[1] - DECK[1], 0.60, 0.001)
    up = probe.hit((0.4, 3.14, 20.0), (0, 0, 1))[0][2]
    report.near("ceiling's edge", up, CEILING[0], 0.05)
    report.near("no ceiling at a 3.16", int(probe.hit((0.4, 3.16, 21.3), (0, 0, 1), 0.2) is None), 1, 0)
    panes = [inward(probe, k, 20.2, s, 3.95)[1][1] for k in range(4) for s in (-2.2, 0.3, 2.2)]
    report.near("panes of glass", panes.count("cab_glass"), 12, 0)
    for name, s, out in (("beside the bay", 3.0, EDGE[1]), ("over the bay", 1.0, EDGE[1] + PROUD)):
        found = [inward(probe, k, 17.25, -s if k == ROAD else s, 4.95 if k == ROAD else 5.3)[0] for k in range(4)]
        report.near(f"deck's edge {name}, farthest place", max(found, key=lambda a: abs(a - out)), out, 0.10)
    report.near("deck", down(probe, 3.7, -1.0, 17.8), EDGE[0], 0.10)
    foot = probe.hit((4.40, -3.0, 16.0), (0, 0, 1))
    report.near("lower band's foot", foot[0][2], 17.12, 0.05)
    report.near("top rail", down(probe, RAIL_A, -0.6), RAIL_TOPS[0], 0.10)


def measure_view(report, model, probe):
    """What stands before the controller's eye, from both heights."""
    grey = lambda h: h[1] == "rail_grey"
    is_bar = lambda h: grey(h) and spread_of(h[0]) < 3.8 and h[0][2] > EDGE[0] - 0.1
    rail = lambda h: grey(h) and spread_of(h[0]) < 4.45 and h[0][2] < RAIL_TOPS[0] + 0.01
    deck = lambda h: h[1] == "matt_top" and abs(h[0][2] - EDGE[0]) < 0.01
    # Each ladder is let through on its own bearings only.
    roof = lambda h, turn: grey(h) and 55 <= (AXIS - turn) % 360 <= 64 and 4.1 < h[0][0] < 4.3
    ground = lambda h, turn: grey(h) and (AXIS - turn) % 360 <= 21 and h[0][1] > 4.5
    for eye in EYES:
        cast = lambda ups: [(look_from(probe, eye, turn, up), turn) for turn in range(0, 360, 2) for up in ups]
        ahead = [(h, t) for h, t in cast(range(-3, 15)) if h]
        wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h, t in ahead if not (is_bar(h) or roof(h, t))})
        report.near(f"rays from {eye} m, 3 below to 14 above, that meet anything but bars and the roof ladder: {wrong}", len(wrong), 0, 0)
        below = [(h, t) for h, t in cast(range(-25, -3)) if h]
        wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h, t in below if not (is_bar(h) or rail(h) or deck(h) or roof(h, t) or ground(h, t))})
        report.near(f"rays from {eye} m, 4 to 25 below, that meet anything but bars, rails, deck and ladders: {wrong}", len(wrong), 0, 0)
        cage = [(AXIS - t) % 360 for h, t in below if ground(h, t) and not rail(h)]
        report.note(f"bearings of the lower ladder seen from {eye} m", [round(min(cage, default=0), 1), round(max(cage, default=0), 1)])
        edge = [(h, t) for h, t in cast(np.arange(15, 31, 0.25)) if h]
        wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h, t in edge if not (is_bar(h) or h[1] == "dark_gap" or roof(h, t))})
        report.near(f"rays from {eye} m, 15 to 31 above, that meet anything but bars, ceiling and roof ladder: {wrong}", len(wrong), 0, 0)
        above = [h for h, _ in cast(range(31, 90, 3))]
        report.near(f"rays from {eye} m, over the ceiling's edge, that miss it", sum(h is None or h[1] != "dark_gap" for h in above), 0, 0)
    p, way = model.corners, normalised(np.cross(model.corners[:, 1] - model.corners[:, 0], model.corners[:, 2] - model.corners[:, 0]))
    near = (np.linalg.norm(p[:, :, :2], axis=2).max(1) < 5) & (p[:, :, 2].min(1) >= 17.4) & (p[:, :, 2].max(1) <= 21.35)
    near |= (spread_of(p).max(1) < 4) & (p[:, :, 2].min(1) > 17.34) & (p[:, :, 2].max(1) < 21.96) & (np.abs(way[:, 2]) < 0.9)
    near &= ~np.isin(model.material, [model.material_named(name) for name in ("rail_grey", "dark_gap", "matt_top")])
    for eye in EYES:
        front = np.einsum("ij,ij->i", way, np.array([0, 0, eye]) - p[:, 0]) > 1e-6
        report.near(f"faces of the cab turned to the eye at {eye} m, bars, rails and ladders apart", int((near & front).sum()), 0, 0)


def look_from(probe, eye, turn, up):
    """The first thing within 10 m of the eye in a direction, in degrees."""
    t, e = math.radians(turn), math.radians(up)
    return probe.hit((0, 0, eye), (math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)), 10)


def bar_line(sight):
    """Points down the middle of a bar's inner side, from the ceiling's edge to its foot, 5 mm apart or less."""
    start = HEAD[0] - OVER_START
    under = (UNDER_CORNER if sight.corner else UNDER_A) - BAR_DEEP
    over = [(sight.glass(start) - OVER_BEHIND + BAR_DEEP / 2 - sight.proud, start + 0.02), (CEILING[1] * sight.far, CEILING[0] - 0.01)]
    glass = [(sight.glass(z), z) for z in (UNDER_TOP[0], start)]
    line = [over[::-1], glass[::-1], [(under, UNDER_TOP[0]), (under, UNDER_FOOT[1] + 0.01)]]
    return [sight.at(*((1 - t) * np.array(a) + t * np.array(b))) for a, b in line for t in np.linspace(0, 1, 400)]


def measure_bars(report, model, probe):
    """Each bar without a gap from the ceiling to the deck, met at five heights, and where its foot ends."""
    grey = lambda hit: hit is not None and hit[1] == "rail_grey" and spread_of(hit[0]) < 3.8
    lines = [bar_line(sight) for sight in SIGHTS]
    for eye in EYES:
        meets = lambda p, side=0.0: grey(probe.hit((0, 0, eye), p + side - np.array([0, 0, eye]), 6))
        heights = sum(all(meets(min(line, key=lambda p: abs(p[2] - z))) for z in (17.6, 18.3, 19.0, 20.0, 21.0)) for line in lines)
        report.near(f"window bars met at 17.6, 18.3, 19.0, 20.0 and 21.0 m from {eye} m", heights, 12, 0)
        whole = sum(all(meets(p, d * s.side) for p in line[::2] for d in (-0.035, 0, 0.035)) for s, line in zip(SIGHTS, lines))
        report.near(f"window bars without a gap from the ceiling to the deck, seen from {eye} m", whole, 12, 0)
    feet = [
        q for name, q in pieces(model) if name == "wall_plain" and spread_of(q).max() < 3.1 and 17 < q[:, 2].min() < 19.2 and q[:, 2].max() < 19.7
    ]
    report.near("window bars that go down to the deck", len(feet), 12, 0)
    report.at_most("window bars, farthest foot from the deck's top", max((abs(q[:, 2].min() - EDGE[0]) for q in feet), default=9), 0.06)
    outer = [spread_of(q[q[:, 2] < 17.5]).max() for q in feet]
    report.at_least("window bars, least a of a foot's outer face", min(outer, default=0), 2.95)
    report.at_most("window bars, most a of a foot's outer face", max(outer, default=9), 3.05)


def measure_rails(report, model, roof_ladder):
    """Posts, ladders, whips, lamps and beacon, from their shapes. roof_ladder is whether the model was built with the upper one."""
    parts = pieces(model)
    uprights = [q for q in sized(parts, "rail_grey", (0.04, 0.09), (0.04, 0.09), (0.5, 60))]
    on_deck = [q for q in uprights if abs(q[:, 2].max() - RAIL_TOPS[0]) < 0.03 and 17.2 < q[:, 2].min() < EDGE[0]]
    report.near("catwalk posts", len(on_deck), 24, 0)
    report.at_most("catwalk posts, farthest from a 4.40", max(abs(spread_of(q.mean(0)) - RAIL_A) for q in on_deck), 0.03)
    whips = [q for q in uprights if 21.6 < q[:, 2].min() < 21.9 and q[:, 2].max() > 23.5 and np.ptp(q[:, 0]) < 0.07]
    placed = sum(any(np.allclose([*q.mean(0)[:2], q[:, 2].max()], whip, atol=0.01) for q in whips) for whip in WHIPS)
    report.near("whips", len(whips), 11, 0)
    report.near("whips at their place with their own tip", placed, 11, 0)
    report.near("lowest whip tip", min(q[:, 2].max() for q in whips), 23.6, 0.24)
    report.near("highest whip tip", max(q[:, 2].max() for q in whips), 27.4, 0.27)
    report.at_least("whips' feet, least cover inside the rim's wedge, m", min(wedge(q[q[:, 2] < 22]) for q in whips), 0)
    roof = [q for q in uprights if abs(q[:, 2].max() - UPPER_TOP) < 0.01]
    report.near("roof ladder, rails", len(roof), 2 if roof_ladder else 0, 0)
    if roof_ladder:
        report.at_most("roof ladder, farthest foot from the deck's top", max((abs(q[:, 2].min() - EDGE[0]) for q in roof), default=9), 0.05)
        report.at_least("roof ladder, how far its feet go into the deck", min((EDGE[0] - q[:, 2].min() for q in roof), default=-9), 0)
    hoops = [q for name, q in parts if name == "rail_grey" and np.ptp(q[:, 0]) > 0.7 and abs(np.ptp(q[:, 2]) - THIN) < 0.001 and q[:, 1].max() > 5.1]
    report.near("cage, half hoops", len(hoops), HOOPS, 0)
    report.near("cage, lowest hoop", min(q[:, 2].min() for q in hoops), CAGE_FOOT, 0.10)
    report.near("cage, highest hoop", max(q[:, 2].max() for q in hoops), LOWER_TOP, 0.10)
    lamps = [q for name, q in parts if name == "obstruction_light"]
    corners = {round((AXIS - math.degrees(math.atan2(*q.mean(0)[1::-1]))) % 360, 1) for q in lamps}
    report.near(f"red lamps, on the corners at bearings {sorted(corners)}", int(len(lamps) == 2 and corners == {22.6, 202.6}), 1, 0)
    report.at_most("red lamps, farthest centre from 24.1 m", max(abs((q.min(0) + q.max(0))[2] / 2 - LAMP_Z) for q in lamps), 0.01)
    report.at_most("red lamps, farthest size from 0.5 m", max(abs(np.ptp(q[:, 2]) - LAMP_SIZE) for q in lamps), 0.02)
    drum = next(q for name, q in parts if name == "beacon_red")
    report.near("beacon, top", drum[:, 2].max(), BEACON[1], 0.10)
    report.near("beacon, across", np.ptp(drum[:, 0]), BEACON_WIDE, 0.05)


def wedge(points):
    """How deep a foot lies inside the rim: the least distance of its corners from the inner and the outer face."""
    inner = np.interp(points[:, 2], [DECK[0], RIM_IN[0]], [DECK[1], RIM_IN[1]])
    outer = np.interp(points[:, 2], [HEAD[0], RIM[0]], [HEAD[1], RIM[1]])
    return float(min((spread_of(points) - inner).min(), (outer - spread_of(points)).min()))


def measure_walls(report, model, look, probe):
    """Window rows with their lights, air conditioners, louvres, canopies and boxes."""
    colours = {"d": PAINTS["glass"][1], "p": PALE, "l": SLAT}
    right, off = 0, 0.0
    for k, rows in KINDS.items():
        for (foot, head), kinds in zip(ROWS, rows):
            for n, kind in enumerate(kinds):
                s = -WINDOW + (n + 0.5) * 2 * WINDOW / LIGHTS
                hit = inward(probe, k, head - 0.12, s + 0.2, 4.55)[1]  # over the air conditioners, between two slats
                off = max(off, measure.farthest(look.base(hit), textures.rgb(colours[kind])))
                right += hit[1] == "shaft_glass"
            for z, s in ((foot + 0.02, 1.78), (head - 0.02, -1.78)):
                hit = inward(probe, k, z, s, 4.55)[1]
                right += hit[1] == "shaft_glass" and measure.farthest(look.base(hit), textures.rgb(FRAME)) < 12
    report.near("window rows, lights and outer corners in their place", right, 4 * 4 * (LIGHTS + 2), 0)
    report.at_most("lights, farthest channel from their kind's colour, of 255", off, 3)
    parts = pieces(model)
    units = [q for name, q in parts if name == "pale_box" and spread_of(q).max() < 4.98 and np.ptp(q[:, 2]) < 0.55 and spread_of(q).min() < 4.6]
    report.near("air conditioners", len(units), 5, 0)
    report.at_most("air conditioners, farthest foot from a window's", max(min(abs(q[:, 2].min() - foot) for foot, _ in ROWS) for q in units), 0.01)
    for name, k, s, z in (("airfield face", AIRFIELD, -2.99, 16.5), ("cab's wall", TERMINAL, 0.8, 18.05)):
        start = 4.4 if k == AIRFIELD else 3.6
        report.near(f"louvre, {name}", int(inward(probe, k, z, s, start)[1][1] == "pale_box"), 1, 0)
        report.near(f"louvre, {name}: wall beside it", int(inward(probe, k, z, s + 0.5, start)[1][1] != "pale_box"), 1, 0)
    canopy = [q for name, q in parts if name == "wall_plain" and spread_of(q).max() > 5.5 and q[:, 2].min() > 2]
    park, road = (max(canopy, key=lambda q, i=i: abs(q[:, i]).max()) for i in (1, 0))
    for name, value, target in (
        ("car park canopy, top", park[:, 2].max(), 3.3), ("car park canopy, foot", park[:, 2].min(), 3.0),
        ("car park canopy, out to v", park[:, 1].min(), -6.1),
        ("road canopy, top", road[:, 2].max(), 2.85), ("road canopy, foot", road[:, 2].min(), 2.72),
        ("road canopy, out to u", road[:, 0].max(), 5.85),
        ("duct, top", down(probe, 4.8, 3.0), DUCT_Z[1]), ("cooler, top", down(probe, 5.5, 3.0), 4.6), ("cabinet, top", down(probe, 2.95, 3.3), 22.8),
    ):  # fmt: skip
        report.near(name, value, target, max(0.10, 0.01 * abs(target)))
    report.at_most("farthest place toward the terminal, v", model.corners[:, :, 1].max(), CAGE_V + 0.0001)


def measure_colour(report, model, look, probe):
    """Every material as the brief's table has it, and the colours as they stand in the file."""
    report.near("materials", len(model.materials), 11, 0)
    report.near("images", len(model.images), 3, 0)
    pictures = {"wall_ribbed": 1, "wall_plain": 1, "shaft_glass": 1, "cab_glass": 2}
    for name, _, rough, shine in PAINTS.values():
        made = model.materials[model.material_named(name)]
        paint = made["pbrMetallicRoughness"]
        specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        held = ("baseColorTexture" in paint) + ("normalTexture" in made) + ("emissiveTexture" in made)
        found = (paint.get("roughnessFactor", 1), paint.get("metallicFactor", 1), specular[0], held)
        report.near(
            f"{name}: roughness, metallic, reflection and pictures as the table",
            int(np.allclose(found, (rough, 0, shine, pictures.get(name, 0)), atol=0.01)),
            1,
            0,
        )
    ramp = lambda z: textures.rgb(PAINTS["cab"][1]) + (textures.rgb(CAB_HEAD) - textures.rgb(PAINTS["cab"][1])) * (z - SILL[0]) / (HEAD[0] - SILL[0])
    paint = lambda key: textures.rgb(PAINTS[key][1])
    shaded = lambda tone: textures.to_srgb(textures.to_linear(paint("pale")) * tone)
    face = lambda k, z, s, start: inward(probe, k, z, s, start)[1]
    for name, hit, wanted in (
        ("ribbed wall", face(TERMINAL, 9, 3.0, 4.4), paint("white")), ("corner trim", face(TERMINAL, 9, 4.2, 4.4), paint("white")),
        ("bay over the windows", face(AIRFIELD, 16.4, 0.3, 4.9), paint("white")), ("cab's wall", face(AIRFIELD, 18.6, 0.3, 3.6), paint("white")),
        ("blue band", face(AIRFIELD, 21.6, 0.6, 4.1), paint("blue")), ("lower blue band", face(AIRFIELD, 17.25, 1.0, 5), paint("blue")),
        ("cab glass at 19.4 m", face(AIRFIELD, 19.4, 0.3, 4), ramp(19.4)), ("cab glass at 21.1 m", face(AIRFIELD, 21.1, 0.3, 4), ramp(21.1)),
        ("catwalk deck", probe.hit((-3.6, 0.3, 17.8), (0, 0, -1)), textures.rgb(CATWALK)),
        ("roof deck", probe.hit((-2, 0.3, 30), (0, 0, -1)), paint("matt")),
        ("duct", face(ROAD, 16.5, 3.0, 6), shaded(DUCT_TONE)), ("cooler", face(ROAD, 4.2, 3.1, 6), shaded(COOLER_TONE)),
        ("beacon", face(AIRFIELD, 22.8, 0, 3), paint("beacon")),
        ("a bar's outer face", face(AIRFIELD, 20.2, BAR_S, 4), paint("white")), ("ladder", face(TERMINAL, 9.13, -3.52, 4.9), paint("grey")),
    ):  # fmt: skip
        report.at_most(f"{name}: farthest channel from the brief's colour, of 255", measure.farthest(look.base(hit), wanted), 3)
    light = lambda key: measure.lightness(textures.to_linear(paint(key)))
    report.at_least("blue band, L* under the wall in the file", light("white") - light("blue"), 15)
    tones = [measure.lightness(look.base(face(TERMINAL, z, 3.0, 4.4))) for z in (13.2, 13.65, 14.1)]
    report.near("level joint, part of the wall's light", (((tones[1] + 16) / 116) ** 3) / (((tones[0] + 16) / 116) ** 3), JOINT, 0.01)
    streaked = [measure.lightness(look.base(face(TERMINAL, 11.22, s, 4.9))) for s in np.arange(-1.75, 1.75, 0.02)]
    report.at_most("streaks under a window, darkest, L* under the wall", light("white") - min(streaked), 4.2)
    foot = look.base(face(TERMINAL, 0.05, 1.0, 4.9)).sum() / look.base(face(TERMINAL, 2.5, 1.0, 4.9)).sum()
    report.near("shaft 0.05 m above the ground, part of its light at 2.5 m", foot, 0.59, 0.03)


def measure_night(report, model, look, probe):
    """The light of the cab, and that nothing but it and the two lamps gives any."""
    for z in (19.4, 20.2, 21.1):
        part = (z - SILL[0]) / (HEAD[0] - SILL[0])
        wanted = np.array(CAB_LIGHT[0]) * (1 - part) + np.array(CAB_LIGHT[1]) * part
        light = look.glow(inward(probe, AIRFIELD, z, 0.3, 4)[1])
        report.near(f"cab glass at night at {z} m, farthest channel from the table, parts", np.abs(light / wanted - 1).max(), 0, 0.04)
    dark = [inward(probe, k, (foot + head) / 2, 0.45, 4.55)[1] for k in range(4) for foot, head in ROWS]
    dark += [inward(probe, AIRFIELD, 20.2, BAR_S, 4)[1], inward(probe, AIRFIELD, 22.8, 0, 3)[1], inward(probe, AIRFIELD, 21.6, 0.6, 4.1)[1]]
    report.near("light of windows, bars, beacon and blue band", max(look.glow(h).max() for h in dark), 0, 0)
    shining = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 or "emissiveTexture" in m]
    report.near(f"materials that give light: {shining}", int(sorted(shining) == ["cab_glass", "obstruction_light"]), 1, 0)
    by_factor = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"materials that give light by factor: {by_factor}", int(by_factor == ["obstruction_light"]), 1, 0)
    red = next(m for m in model.materials if m["name"] == "obstruction_light").get("emissiveFactor", (0, 0, 0))
    report.near("red lamps, farthest channel from the brief's light", np.abs(np.array(red) - RED_LIGHT).max(), 0, 0.001)


def pixel(view, point):
    """Where a place falls in a solved photo, in pixels from its left and its top. The view is one of views.photo's."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, [0, 0, 1]))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way, focal = np.asarray(point, float) - view["eye"], wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return np.array([wide / 2 + focal * (way @ right) / (way @ ahead), high / 2 - focal * (way @ up) / (way @ ahead)])


def measure_photos(report, model, probe):
    """The solved cameras put corners of the finished model on the photos' own pixels."""
    found = {
        "rim": lambda x, y: (x * inward(probe, ROAD, 21.94, 2.0)[0], y * inward(probe, TERMINAL, 21.94, 2.0)[0], down(probe, 2.0, -3.87)),
        "deck": lambda x, y: (x * inward(probe, AIRFIELD, 17.25, 3.0)[0], y * inward(probe, AIRFIELD, 17.25, 3.0)[0], down(probe, 3.7, -1.0, 17.8)),
        "sill": lambda x, y: (x * SILL[1], y * SILL[1], SILL[0]),
    }
    for name, part, turn, wanted in (
        ("5_airfield", "rim", (-1, 1), (1661, 271)), ("5_airfield", "rim", (-1, -1), (1773, 270)),
        ("5_airfield", "deck", (-1, 1), (1655, 334)), ("5_airfield", "deck", (-1, -1), (1779, 334)),
        ("6_south_west", "rim", (-1, 1), (713, 292)), ("6_south_west", "rim", (-1, -1), (812, 292)), ("6_south_west", "deck", (-1, -1), (814, 353)),
        ("7_road_car_park", "sill", (1, -1), (805, 76)), ("7_road_car_park", "deck", (1, -1), (784, 116)),
        ("8_terminal_road", "rim", (1, 1), (686, 101)), ("8_terminal_road", "deck", (-1, 1), (853, 225)),
    ):  # fmt: skip
        place = pixel(VIEWS[name], found[part](*turn)) / TIMES
        words = f"still {name}, {part} at u {turn[0]}, v {turn[1]}: pixels from its place in the photo"
        report.note(words, [round(math.dist(place, wanted), 1), *np.round(place - wanted, 1).tolist()])
    hoops = np.concatenate([q for name, q in pieces(model) if name == "rail_grey" and np.ptp(q[:, 0]) > 0.7 and q[:, 1].max() > CAGE_V - 0.1])
    edge = min(pixel(VIEWS["5_airfield"], p)[0] for p in hoops) / TIMES
    report.near("still 5_airfield, the ladder cage's outer edge, pixels from the left", edge, 1621.8, 2.5)


# Level faces hidden within 0.6 m behind an outer wall that stay: material, and between which heights.
LEVELS_LEFT = (
    ("matt_top", 21.58, 21.70),  # the roof deck's four corners, 0.5 m behind the band at their own height (brief)
)


def measure_tower(path, out, roof_ladder):
    model = glb.Glb(path)
    report, probe, look = measure.Report(), measure.Probe(model), measure.Look(model)
    measure.standard(report, model, 60_000, side=1024, images=3, materials=11)
    measure_box(report, model)
    measure_shaft(report, model, probe)
    measure_cab(report, probe)
    measure_bars(report, model, probe)
    measure_view(report, model, probe)
    measure_rails(report, model, roof_ladder)
    measure_walls(report, model, look, probe)
    measure_photos(report, model, probe)
    measure.hidden_levels(report, model, LEVELS_LEFT)
    measure_colour(report, model, look, probe)
    measure_night(report, model, look, probe)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, WINTER, SUMMER = (bearing(180), 45), (bearing(150), 25), (bearing(200), 65)
TIMES = 4  # the photos show the tower small: their views are drawn so many times larger


def solved(eye, yaw, pitch, roll, focal, crop, light):
    """A camera solved from a frame of 1920 by 1080, with the part of it to draw."""
    large = [TIMES * p for p in (1920, 1080)]
    return {**views.photo(eye, yaw, pitch, roll, focal * TIMES, large, [TIMES * p for p in crop]), "light": light}


OUTLINE = {"silhouette": True, "overcast": True}
CAB = {"size": (1200, 900), "view": 60, "pitch": -10, "light": NOON}
FIELD = {"at": (247, 300, 5), "target": (0, 0, 14), "view": 15, "size": (1200, 1000), "light": (bearing(225), 35)}
FAR = {"target": (0, 0, 13), "view": 1.2, "size": (1200, 900), "crop": (0, 0, 1, 0.74), **OUTLINE}  # it ends at the ground, so that no skirt shows
VIEWS = {
    "5_airfield": solved((-215.03, 44.44, 4.78), 2.93, -0.59, -0.26, 2859, (1605, 190, 1795, 460), WINTER),
    "6_south_west": solved((-213.70, -62.92, 3.92), 12.70, -0.10, 0.95, 2905, (690, 200, 860, 600), WINTER),
    "7_road_car_park": solved((55.23, -21.78, 4.78), 154.34, -2.65, 0.22, 1478, (700, 0, 1020, 640), SUMMER),
    "8_terminal_road": solved((26.47, 59.63, 5.85), -123.85, -3.17, 0.04, 1307, (590, 0, 880, 400), SUMMER),
    "9_day": FIELD,
    "10_dusk": {**FIELD, "light": (bearing(290), 0.5)},
    "11_night": {**FIELD, "night": True},
    "11_night_1km": {"at": (20, 1000, 40), "target": (0, 0, 14), "view": 10, "size": (1200, 800), "night": True},
    "12_close": {"at": (112, 45, 1.7), "target": (0, 0, 11), "view": 50, "size": (1200, 1200), "light": SUMMER},
    "13_across_230": {"at": (230, 3000, 10), **FAR},
    "13_across_320": {"at": (320, 3000, 10), **FAR},
    "c_roof": {"at": (300, 16, 27), "target": (0, 0, 22), "view": 45, "size": (1400, 1000), "light": (bearing(240), 40)},
    "c_catwalk": {"at": (30, 15, 21), "target": (0, 0, 17.8), "view": 48, "size": (1400, 1000), "light": (bearing(60), 40)},
    "c_ladder": {"at": (10, 16, 8), "target": (2.5, 4.4, 8), "view": 60, "size": (900, 1200), "light": (bearing(30), 40)},
    "c_foot_road": {"at": (75, 16, 5), "target": (4.5, 1, 3), "view": 45, "size": (1400, 1000), "light": (bearing(110), 40)},
    "c_foot_park": {"at": (145, 17, 5), "target": (0, -4.5, 3), "view": 45, "size": (1400, 1000), "light": (bearing(180), 40)},
    "c_boxes": {"at": (50, 12, 14), "target": (4.5, 3, 16), "view": 40, "size": (1200, 1000), "light": (bearing(60), 40)},
    "c_under": {"at": (200, 12, 11), "target": (0, 0, 17), "view": 55, "size": (1200, 1000), "light": NOON},
    "c_plan": {"eye": (0, 0, 200), "yaw": bearing(0), "pitch": -90, "flat": 16, "size": (1100, 1100), "light": NOON},
    "cab_down": {"eye": (0, 0, EYES[0]), "yaw": bearing(67.6), **CAB, "pitch": -45},
    "cab_up": {"eye": (0, 0, EYES[0]), "yaw": bearing(90), **CAB, "pitch": 20},
}
for n, b in enumerate((247.6, 337.6, 67.6, 157.6), 1):
    VIEWS[f"{n}_cab_{b:.0f}"] = {"eye": (0, 0, EYES[0]), "yaw": bearing(b), **CAB}
    VIEWS[f"{n}_high_{b:.0f}"] = {**VIEWS[f"{n}_cab_{b:.0f}"], "eye": (0, 0, EYES[1])}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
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
    parser.add_argument("--without-roof-ladder", action="store_true", help="build and measure without the ladder from catwalk to roof")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path, roof_ladder = out / "tower.glb", ROOF_LADDER and not wanted.without_roof_ladder
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(roof_ladder)], path)
    report = measure_tower(path, out / "tower_measures.json", roof_ladder)
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KSTS", "KSTS", path, ENTRY, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
