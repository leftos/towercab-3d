"""KRNO control tower: the plain square shaft, the box and the cab between their brown flares, and the base building beside them.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/krno/tower.py -- --out .tmp/scenery/krno

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --break NAME   build one fault on purpose, to prove its test: "bar" ends a bar at the sill, "shelf" lays the shelf too flat

How it is put together: shaft, box, parapet, walkway, cab and roof deck are one closed shape. Nothing in it caps it inside, so
the controller looks out through the backs of its walls. The base building and its link are a second one. Bars, ceiling,
fittings, awnings and the plant on the roof are closed shapes of their own. The GLB is then read back from disk and measured.

Images: tan_panel alone uses a tile that wraps both ways and holds one field with the level joint at its foot and the upright
one at its edge. base_ribbed has a relief of ribs. The two glasses and dark_gap read one trim sheet, whose second image is the
light at night, in the cab's glass and the slot on the box. Every other material is one colour. Plates, the darkening at the
ground and the tones of matt_top are vertex colour.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (u) points to compass bearing 89, +Y (v) to 359.

Sources in the comments: "brief" is docs/modelling/briefs/krno-tower.md. L is lidar, M a photo with a solved camera, D measured
for the brief, N an aerial photo, F estimated from a photo, S an estimate settled in the brief, "chosen" a choice made here.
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
from common.mesh import GROUND_ROWS, Solid, ball, ground_shade, inside, normalised, prism, to_object

# ---------------------------------------------------------------- where it stands
AXIS = 89.0  # bearing of +X (L)
LATITUDE, LONGITUDE = 39.4993464, -119.7628725  # shaft axis at ground (L)
EYE = 54.9  # above the model's ground: cab floor (P) and 1.52 m to the eye
EYE_UNFLATTENED = 56.03  # where height alone puts it with terrain flattening off (brief)
# The app adds height to its own field elevation (1345.69 m) until it knows the ground it draws under the model, then heightAboveGround to that.
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 51.8, "heightAboveGround": EYE, "heading": 284}  # brief
REPLACES = ["way/887026091", "way/887026092"]
REMOVES = ["way/1053384799"]  # a building that is gone (D)

# ---------------------------------------------------------------- levels of the tower: height, a (axis to a long side), k (half that side)
SKIRT = -3.0  # look guide, section 8
SHAFT, SHAFT_TOP = (4.95, 3.75), 41.4  # L; D
BOX, BOX_FOOT, BOX_TOP = (6.25, 4.95), 44.45, 50.8  # L; D
COPING_FOOT, COPING, PARAPET_IN = (53.35, 6.73, 5.33), (53.45, 6.75, 5.35), (53.45, 6.50, 5.10)  # D; L; L
DECK, DECK_IN = (52.55, 6.10, 4.65), (52.50, 5.60, 3.70)  # L
SHELF = (53.65, 5.60, 3.70)  # its real outer edge is 0.2 m higher and would draw a white line round the controller's view (brief)
SILL, HEAD = (54.25, 4.50, 2.50), (56.40, 5.00, 2.78)  # M
LINE_FOOT, LINE_HEAD, RIM = (58.35, 5.45, 2.95), (58.70, 5.51, 2.95), (59.0, 5.55, 2.95)  # M; D; L
RIM_IN, ROOF_DECK, ROOF_MIDDLE = (59.0, 5.05, 2.68), (58.1, 4.80, 2.55), 58.0  # L
CEILING_POINT, CEILING_FOLD, CEILING, CEILING_TOP = 56.68, (56.62, 2.0, 1.11), (56.50, 4.42, 2.46), 56.80  # S
SHAFT_JOINTS, BOX_JOINTS = (5.9, 11.9, 17.9, 23.9, 30.5, 36.7), (45.2, 49.8)  # D, S
STREAKS_TO = 52.3  # how far the faint streaks under the coping reach down (chosen)

# ---------------------------------------------------------------- window bars
CORNER_BAR, MIDDLE_BAR, BAR_DEEP, BAR_PROUD = 0.20, 0.15, 0.10, 0.03  # D, D, S, brief
# From the eye three boxes read as one bar: on the glass, over it to the ceiling's edge, and under it to the walkway. The other two begin
# behind the first one's inner face, half as wide there, so that no two have a side in one plane and no end is seen (chosen).
HIDDEN, HIDDEN_BEHIND = 0.5, 0.02
OVER_PAST, OVER_INTO = 0.06, 0.14  # past and into the ceiling's edge
UNDER_BEHIND, UNDER_CORNER_BEHIND, UNDER_A, UNDER_FOOT = 0.03, 0.05, 5.47, (52.45, 52.49)  # behind the sill; foot's outer face; its cut (brief)

# ---------------------------------------------------------------- flush cells on shaft and box: side, from s and height, to s and height, kind
# Sides are counted anticlockwise from the east one, 1 the north-east corner. s runs to the right seen from outside (D).
SOUTH, SOUTH_WEST, WEST, NORTH = 6, 5, 4, 2
BOX_CELLS = (
    (SOUTH, 1.55, 48.2, 3.40, 49.9, "louvre box"), (SOUTH, -3.90, 46.3, -3.40, 47.3, "slot"), (SOUTH, -1.95, 46.3, -0.70, 46.9, "slot"),
    (SOUTH_WEST, -0.25, 46.3, 0.25, 47.3, "slot"), (SOUTH_WEST, -0.325, 48.7, 0.325, 49.35, "plate"),
    (NORTH, 0.80, 46.4, 2.50, 46.95, "plate"), (NORTH, 1.125, 46.5, 2.175, 46.85, "lit slot"), (NORTH, 0.85, 48.0, 1.70, 48.45, "plate"),
    (WEST, -4.50, 46.8, -3.15, 47.5, "plate"), (WEST, -2.65, 46.5, -0.80, 47.05, "plate"), (WEST, -2.29, 46.6, -1.11, 46.95, "slot"),
)  # fmt: skip
SHAFT_CELLS = ((SOUTH, 2.40, 24.0, 3.60, 25.1, "louvre high"), (SOUTH, 0.85, 12.4, 1.95, 13.45, "louvre low"))
SHAFT_DOOR = (-0.70, 0.30, 8.2)  # over the link's roof: u from and to, top (D)
STREAK_LONG, STREAK_TONES = 1.6, (0.975, 0.99, 0.96, 0.985, 0.97)  # under each louvre (chosen, at most 3 L* as in the brief)
PLATE, DOOR = 0.85, 0.7  # of the wall's paint, of the brown's (brief)
AT_ROOF, AT_ROOF_HIGH = 0.85, 0.5  # darkening of the shaft where the link's roof meets it, and how high it fades out (brief)

# ---------------------------------------------------------------- roof of the cab
BEACON_POST, LENS, LENS_WIDE, BEACON_CAP = 0.20, (59.2, 59.7), 0.70, 0.05  # L, D, S
LAMPS, LAMP_Z, LAMP_SIZE, LAMP_POST = ((-0.66, -0.35), (0.66, 0.35)), 59.85, 0.5, 0.06  # D
HATCH = ((0.4, 1.3), (1.8, 2.6), 58.5)  # L
FITTINGS = ((-4.7, 3.5, 60.3), (1.8, -4.85, 59.9))  # u, v and top (L)
WHIPS = ((-4.9, -2.5, 63.7), (5.1, 3.1, 63.6), (-2.7, 5.2, 63.7), (2.6, -4.85, 64.0))  # u, v and tip (L, the last M)
WHIP_THICK, FITTING_THICK, WHIP_FOOT = 0.06, 0.10, 58.15  # brief

# ---------------------------------------------------------------- base building
MAIN_U, MAIN_V, WALL_TOP = (10.85, 36.95), (-33.45, 4.90), 7.4  # L, D
LINK_U, LINK_SOUTH, CORNER_NORTH, CORRIDOR_NORTH = (-2.3, 0.85, 4.1), -13.7, -7.75, -10.5  # D
INTO = 0.03  # how far a part runs into the one it meets (brief)
RIM_WIDE, ROOF_BACK = 0.30, 0.70  # top of the parapet; where the roof begins, both from the wall's face (brief)
ROOF_EDGE, ROOF_RIDGE, RIDGE_U = 5.95, 6.45, 22.5  # D
LINK_ROOF, CORRIDOR_ROOF, SAG, PIT = 6.15, 5.95, 0.05, 4.6  # D; brief; height of the pits' points chosen
RAMP = (3.4, 4.1)  # between these u the link's roof falls to the corridor's (chosen)
BAND, BASE_BAND = (5.45, 5.75), 0.20  # D; of the wall's paint, a dark brown (D)
WINDOW_WIDE, WINDOW_Z, GLASS_WIDE, GLASS_HIGH, WINDOW_LINE = 1.25, (0.95, 2.80), 0.85, 1.40, 0.05  # D
WINDOWS_MAIN = (12.9, 16.6, 19.55, 22.9, 25.8, 28.7, 31.5, 34.4)  # D
WINDOWS_LINK = (0.3, 2.4, 4.55)  # D
DOOR_TOP, DOOR_FOOT, DOOR_WIDE, DOOR_DOUBLE = 2.25, -2.5, 1.1, 2.0  # S; its foot lies in the skirt
NORTH_DARK = ((32.95, 34.95, DOOR_FOOT, 3.10), (31.45, 32.30, 2.55, 3.45), (25.50, 26.20, 2.55, 3.45))  # roll-up door, two louvres: u, height (D)
AWNING_THICK, EAVES, RIDGE = 0.15, 3.3, 3.65  # L
AWNINGS_NORTH = ((16.1, 18.9), (21.9, 24.7), (26.3, 29.0))  # L
NORTH_FLAT, NORTH_OUT = 30.3, 6.75  # the third runs on level so far; L
AWNINGS_EAST, EAST_OUT = ((1.0, 3.9), (-5.2, -2.3), (-12.8, -10.0), (-29.6, -26.8)), 38.65  # L
AWNING_LINK, LINK_OUT = (-2.45, 0.5), -15.4  # L
AWNING_CORRIDOR, CORRIDOR_OUT, CORRIDOR_Z = (-10.5, -8.7), 8.0, (4.0, 3.3)  # L
ENTRANCE, ENTRANCE_OUT, ENTRANCE_Z = (-26.4, -21.2), 6.4, (3.5, 4.25)  # L
ENTRANCE_POSTS, ENTRANCE_POST = ((7.95, -25.9), (7.95, -21.7)), 0.20  # M; F

# ---------------------------------------------------------------- on the base roof
SCREEN_U, SCREEN_V, SCREEN_THICK, SCREEN_FOOT, SCREEN_TOP = (11.4, 31.85), (-12.3, -0.8), 0.10, 7.0, 8.75  # D; it hangs clear of the roof
SCREEN_GAP = (20.4, 23.6)  # between these u its north side is open (D)
WHITE_BALL, BALL_SIZE, BALL_POST = (21.2, -1.0, 9.20), 1.4, (0.10, 8.60)  # in that opening (L, D); its post's thickness and head (S)
PLATFORM_IN, PLATFORM_TOP = 0.6, 7.35  # D
UNITS = (  # u, v and top (D)
    ((12.5, 18.9), (-5.4, -2.8), 8.75), ((12.5, 18.9), (-11.0, -8.3), 8.75), ((24.8, 30.4), (-10.6, -7.8), 8.95),
    ((20.4, 24.75), (-4.5, -3.0), 8.15), ((20.4, 24.75), (-7.3, -5.9), 8.15),
)  # fmt: skip
ROOF_BOX, ROOF_HATCH = ((16.7, 18.3), (-0.1, 2.1), 7.25), ((31.5, 33.1), (-20.6, -18.2), 6.95)  # D
ROD_U, ROD_V, ROD_THICK, ROD_TOP, ROD_FOOT = (14.1, 18.7, 23.5, 30.3), (-12.25, -1.2), 0.06, 9.8, 5.7  # D; the southern four carry the screen; foot S

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
PAINTS = {
    "tan": ("tan_panel", "#C0B49C", 0.85, 1),
    "ribbed": ("base_ribbed", "#AFA28C", 0.80, 1),
    "brown": ("brown_band", "#8C6A5E", 0.80, 1),
    "white": ("white_trim", "#D3D4D2", 0.75, 1),
    "cab": ("cab_glass", "#14191C", 0.10, 2),  # at the foot; CAB_HEAD at the head
    "glass": ("base_glass", "#2B3138", 0.20, 2),
    "bar": ("bar_dark", "#55585A", 0.85, 1),
    "matt": ("matt_top", "#EBEBE8", 0.90, 1),  # the lightest of its tones: TONES shades it
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "steel": ("steel", "#7F858A", 0.85, 1),
    "beacon": ("beacon_light", "#C3C5C6", 0.50, 1),
    "lamp": ("obstruction_light", "#C4756F", 0.50, 1),
}
CAB_HEAD = "#2A3338"  # brief
MATT_COLOURS = {"roof": "#EBEBE8", "shelf": "#D3D4D2", "walkway": "#C9C8C3", "unit": "#B9BDBF", "platform": "#7F858A", "parapet": "#C0B9AC"}  # brief
TONES = {name: textures.to_linear(textures.rgb(c)) / textures.to_linear(textures.rgb(PAINTS["matt"][1])) for name, c in MATT_COLOURS.items()}
RED_LIGHT, BEACON_LIGHT = (1.0, 0.05, 0.02), (1.0, 1.0, 0.95)  # brief; linear, as the next two
CAB_LIGHT, SLOT_LIGHT = ((0.044, 0.041, 0.038), (0.030, 0.028, 0.026)), (0.40, 0.336, 0.256)  # at the foot and at the head; brief
FLASHES = 24  # a minute, white (brief)

# ---------------------------------------------------------------- images
TILE, FIELD, JOINT, JOINT_WIDE = 512, (3.75, 6.0), 0.92, 0.03  # pixels, metres; of the wall's colour, metres (brief)
FOOT_COURSE = 9.2  # the lowest course is stretched to the skirt's foot, so that no joint falls below 5.9 m (chosen)
INSET_U = 0.98  # of a field's width in the tile: the upright joint then stays off the corners of the shaft
RIBS, RIB_WIDE, RIB_SLOPE = 16, 0.4, 0.20  # F; the slope of a rib's sides, for 0.02 m at a strength under 0.4 (brief)
SHEET, PER_METRE, GUTTER = 1024, 128, 12  # pixels; per metre of louvre
# Of the wall's paint (brief); metres. The gaps are so wide that a louvre stands under its wall by about what the photo of 2010 shows, 16 to 21 L*.
LOUVRE, SLAT, SLAT_GAP, LOUVRE_EDGE = 0.80, 0.15, 0.045, 0.04  # brief, brief, chosen, chosen
PICTURES = {  # left, foot, width and height in pixels
    "cab": (12, 12, 96, 344), "glass": (132, 12, 48, 48), "dark": (204, 12, 48, 48), "lit slot": (276, 12, 102, 45),
    "louvre box": (12, 384, 237, 218), "louvre high": (274, 384, 154, 141), "louvre low": (452, 384, 141, 134),
}  # fmt: skip
PLAIN = (0.5, 0.5)  # a spot of the tile without joint or mottling

rng = np.random.default_rng(690)


# ================================================================ helpers
def eight(level):
    """The eight corners of a level, anticlockwise from above: side 0 is the long east one, side 1 the short north-east one."""
    z, a, k = level
    return [np.array([x, y, z], float) for x, y in ((a, -k), (a, k), (k, a), (-k, a), (-a, k), (-a, -k), (-k, -a), (k, -a))]


def between(low, high, z):
    """The level at height z between two others."""
    part = (z - low[0]) / (high[0] - low[0])
    return tuple(p + (q - p) * part for p, q in zip(low, high))


def middle_of(p, q):
    return (np.asarray(p) + np.asarray(q)) / 2


def lift(outline, z):
    return [np.array([p[0], p[1], z], float) for p in outline]


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def shrunk(u, v, by):
    """A rectangle that much smaller on every side, as its two ranges."""
    return (u[0] + by, u[1] - by), (v[0] + by, v[1] - by)


def picture_uv(name, across, up):
    """A place on one of the pictures of the sheet, both parts from 0 to 1."""
    left, foot, wide, high = PICTURES[name]
    return ((left + across * wide) / SHEET, (foot + up * high) / SHEET)


def settle(solid):
    """Puts the cab's glass on its ramp, and every other face made without texture on its material's plain spot."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material == "cab":
            uvs = [picture_uv("cab", 0.5, (solid.points[i][2] - SILL[0]) / (HEAD[0] - SILL[0])) for i in ids]
        elif material in ("glass", "dark") and all(tuple(uv) == PLAIN for uv in uvs):
            uvs = [picture_uv(material, 0.5, 0.5)] * 3
        kept.append((ids, material, uvs, normals, shades))
    solid.triangles = kept
    return solid


def around(solid, low, high, material, shades=(1.0, 1.0)):
    """The band between two loops. shades are its tones at the lower and at the upper loop."""
    first, last = shades
    for i in range(len(low)):
        j = (i + 1) % len(low)
        solid.face([low[i], low[j], high[j], high[i]], material, shade=[first, first, last, last])


def fill(solid, place, outline, cuts, look, facing, holes=(), loose=()):
    """Fills an outline in any plane, cut along lines, with as few triangles as the cuts allow.

    place(p) puts a point of the outline's own two numbers into space. look(p) gives, for the middle of a triangle, its material,
    uv(p) and shade(p). A cut that crosses another, or an edge of the outline, makes a corner there: two walls that meet need the
    same cuts at their common edge. loose are extra points inside.
    """
    points, edges = [], []
    for loop in (outline, *holes):
        start = len(points)
        points += [tuple(p) for p in loop]
        edges += [(start + i, start + (i + 1) % len(loop)) for i in range(len(loop))]
    for p, q in cuts:
        edges.append((len(points), len(points) + 1))
        points += [tuple(p), tuple(q)]
    points += [tuple(p) for p in loose]
    found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    for face in faces:
        corner = [np.array(found[i]) for i in face]
        middle = sum(corner) / len(corner)
        if not inside(middle, outline) or any(inside(middle, hole) for hole in holes):
            continue
        material, uv, shade = look(middle)
        solid.face([place(p) for p in corner], material, [uv(p) for p in corner], None, [shade(p) for p in corner], facing)


def frame_of(cell):
    """The four edges of a rectangle: from s and height, to s and height."""
    s0, z0, s1, z1 = cell[:4]
    ring = [(s0, z0), (s1, z0), (s1, z1), (s0, z1)]
    return list(zip(ring, ring[1:] + ring[:1]))


def wall(solid, p, q, rows, cells, look, uprights=()):
    """An upright wall between two places of the plan, its outside on the right of the way from p to q, cut at rows and uprights.

    s is the place along that way, counted from the origin, so that it is u or v, or one of them turned round. cells are flush
    rectangles in the wall: from s and height, to s and height, and a kind. look(kind, p) is fill's look; the last cell that holds
    a place gives its kind, and None is the bare wall.
    """
    p, q = np.asarray(p[:2], float), np.asarray(q[:2], float)
    along = normalised(q - p)
    start, end = p @ along, q @ along
    cuts = [((start, z), (end, z)) for z in rows[1:-1]] + [((s, rows[0]), (s, rows[-1])) for s in uprights]
    cuts += [edge for cell in cells for edge in frame_of(cell)]
    outline = [(start, rows[0]), (end, rows[0]), (end, rows[-1]), (start, rows[-1])]
    place = lambda c: np.append(p + along * (c[0] - start), c[1])
    kind = lambda c: next((n[4] for n in reversed(cells) if n[0] < c[0] < n[2] and n[1] < c[1] < n[3]), None)
    fill(solid, place, outline, cuts, lambda c: look(kind(c), c), (along[1], -along[0], 0))


def plain(material, tone=1.0, uv=PLAIN):
    """A look of one colour."""
    return material, lambda p: uv, lambda p: tone


def level_box(name, u, v, low, high, material, tone=1.0):
    """A block of one tone between two u, two v and two heights."""
    solid, foot, top = Solid(name), lift(rectangle(u, v), low), lift(rectangle(u, v), high)
    around(solid, foot, top, material, (tone, tone))
    solid.face(top, material, shade=[tone] * 4)
    solid.face(foot[::-1], material, shade=[tone] * 4)
    return solid


# ================================================================ tower
def build_shell(shelf):
    """Shaft, box, parapet, walkway, cab and roof deck: one closed shape, with nothing across it inside."""
    solid = Solid("tower")
    shaft, box_sides = (eight((0, *level)) for level in (SHAFT, BOX))
    rows = (SKIRT, *GROUND_ROWS, *SHAFT_JOINTS, SHAFT_TOP)
    for i in range(8):
        middle = (0.0,) if i % 2 == 0 else ()
        cells = [cell[1:] for cell in SHAFT_CELLS if cell[0] == i]
        if i == SOUTH:
            foot = SHAFT_JOINTS[0]
            cells += [(LINK_U[0], foot, LINK_U[1], LINK_ROOF, "roof"), (LINK_U[0], LINK_ROOF, LINK_U[1], LINK_ROOF + AT_ROOF_HIGH, "roof")]
            cells.append((SHAFT_DOOR[0], foot, SHAFT_DOOR[1], SHAFT_DOOR[2], "door"))
        wall(solid, shaft[i], shaft[(i + 1) % 8], rows, with_streaks(cells), panel_look(SHAFT[1], SHAFT_JOINTS, cells, i % 2), middle)
        cells = [cell[1:] for cell in BOX_CELLS if cell[0] == i]
        look = panel_look(BOX[1], BOX_JOINTS, cells, i % 2)
        wall(solid, box_sides[i], box_sides[(i + 1) % 8], (BOX_FOOT, *BOX_JOINTS, BOX_TOP), with_streaks(cells), look, middle)
    foot = [p for i in range(8) for p in side_line(eight((SKIRT, *SHAFT)), i, 3 if i % 2 == 0 else 2)[:-1]]
    fill(solid, lambda p: np.append(p, SKIRT), [p[:2] for p in foot], (), lambda p: plain("tan", ground_shade(SKIRT)), (0, 0, -1))
    build_flares(solid)
    build_parapet(solid)
    build_cab(solid, shelf)
    return solid


def side_line(level, i, count):
    """Evenly spread points along side i of a level, both corners among them."""
    return [level[i] + (level[(i + 1) % 8] - level[i]) * t for t in np.linspace(0, 1, count)]


def with_streaks(cells):
    """The cells of a wall, and under each louvre the faint streaks that rain leaves."""
    made = []
    for s0, z0, s1, _, kind in cells:
        if kind.startswith("louvre"):
            edges = np.linspace(s0, s1, len(STREAK_TONES) + 1)
            made += [(a, z0 - STREAK_LONG, b, z0, ("streak", tone, z0)) for (a, b), tone in zip(pairwise(edges), STREAK_TONES)]
    return made + list(cells)


def panel_look(half, joints, cells, corner):
    """How the tan walls look: the tile laid on each field, and the flush cells of each kind. A corner side has no upright joint."""

    def up(z):
        """A height in the tile of its course, 0 at the joint under it."""
        course = sum(joint <= z for joint in joints)
        if course == 0:
            return lambda z: 1 + (z - joints[0]) / FOOT_COURSE
        foot = joints[course - 1]
        high = joints[course] - foot if course < len(joints) else FIELD[1]
        return lambda z: (z - foot) / high

    # Side by side the two fields run on through the tile's edge, so the upright joint falls in the middle of the face alone.
    across = lambda s: (0.5 if corner else 1.0) + INSET_U * s / half
    picture = {cell[4]: cell for cell in cells}

    def look(kind, middle):
        course = up(middle[1])
        spread = lambda p: (across(p[0]), course(p[1]))
        if kind == "plate":
            return plain("tan", PLATE)
        if kind == "slot":
            return plain("dark")
        if kind == "door":
            return plain("brown", DOOR)
        if kind == "roof":
            return "tan", spread, lambda p: AT_ROOF + (1 - AT_ROOF) * min(1, max(0, (p[1] - LINK_ROOF) / AT_ROOF_HIGH))
        if kind in PICTURES:
            s0, z0, s1, z1, _ = picture[kind]
            return "dark", lambda p: picture_uv(kind, (p[0] - s0) / (s1 - s0), (p[1] - z0) / (z1 - z0)), lambda p: 1.0
        if kind:
            _, tone, top = kind
            return "tan", spread, lambda p: tone + (1 - tone) * (top - p[1]) / STREAK_LONG
        return "tan", spread, lambda p: ground_shade(p[1])

    return look


def build_flares(solid):
    """The brown band under the box, and the one over it with faint streaks under the coping. Both keep the walls' middle points."""
    low, high = eight((SHAFT_TOP, *SHAFT)), eight((BOX_FOOT, *BOX))
    foot, top = eight((BOX_TOP, *BOX)), eight(COPING_FOOT)
    middle, coping = eight(between((BOX_TOP, *BOX), COPING_FOOT, STREAKS_TO)), eight(COPING)
    for i in range(8):
        out = normalised((low[i] + low[(i + 1) % 8]) * [1, 1, 0])
        count, many = (3, 9) if i % 2 == 0 else (2, 3)
        solid.strip(side_line(low, i, count), side_line(high, i, count), "brown", out)
        rows = side_line(foot, i, count), side_line(middle, i, many), side_line(top, i, many)
        tone = {tuple(p.round(4)): (0.96 if n in (0, many - 1) else rng.uniform(0.92, 1.0)) for n, p in enumerate(rows[2])}
        solid.strip(rows[0], rows[1], "brown", out)
        solid.strip(rows[1], rows[2], "brown", out, shade=lambda p, tone=tone: tone.get(tuple(p.round(4)), 1.0))
        solid.strip(rows[2], side_line(coping, i, 2), "white", out)


def build_parapet(solid):
    """The coping's top, the parapet's leaning inner face and the walkway."""
    around(solid, eight(COPING), eight(PARAPET_IN), "white")
    around(solid, eight(PARAPET_IN), eight(DECK), "matt", (TONES["parapet"], TONES["parapet"] * 0.88))
    around(solid, eight(DECK), eight(DECK_IN), "matt", (TONES["walkway"], TONES["walkway"] * 0.9))


def build_cab(solid, shelf):
    """The shelf, the glass, the brown band and the dark line over it, the white rim and the roof deck. Shelf and glass share their points."""
    around(solid, eight(DECK_IN), eight(shelf), "matt", (TONES["shelf"] * 0.88, TONES["shelf"]))
    around(solid, eight(shelf), eight(SILL), "matt", (TONES["shelf"], TONES["shelf"]))
    levels = (SILL, HEAD, LINE_FOOT, LINE_HEAD, RIM, RIM_IN, ROOF_DECK)
    for (low, high), material in zip(pairwise(levels), ("cab", "brown", "dark", "white", "white", "white"), strict=True):
        around(solid, eight(low), eight(high), material)
    edge = eight(ROOF_DECK)
    for i in range(8):
        solid.face([edge[i], edge[(i + 1) % 8], np.array([0, 0, ROOF_MIDDLE])], "matt")


def build_ceiling():
    """The dark slab over the controller's head. What only the brown band hides has that band's paint, or it shows through as dashes."""
    solid = Solid("ceiling")
    fold, edge, top = (eight(level) for level in (CEILING_FOLD, CEILING, (CEILING_TOP, *CEILING[1:])))
    point = np.array([0, 0, CEILING_POINT])
    for i in range(8):
        j = (i + 1) % 8
        solid.face([point, fold[i], fold[j]], "dark", facing=(0, 0, -1))
        solid.face([fold[i], fold[j], edge[j], edge[i]], "dark", facing=(0, 0, -1))
    around(solid, edge, top, "brown")
    solid.face(top, "brown")
    return solid


class Sight:
    """One of the twelve bars as the eye sees it: the way it faces, and how far out the glass stands on that way."""

    def __init__(self, i):
        """i counts the corners, or the middles of the long sides from 8 on."""
        self.corner = i < 8
        place = eight(SILL)[i] if self.corner else middle_of(eight(SILL)[2 * i - 16], eight(SILL)[2 * i - 15])
        self.way = normalised(place * [1, 1, 0])
        self.side = np.array([-self.way[1], self.way[0], 0])
        self.wide = CORNER_BAR if self.corner else MIDDLE_BAR

    def out(self, level):
        """How far out a level's corner, or the middle of its long side, stands."""
        return math.hypot(level[1], level[2]) if self.corner else level[1]

    def glass(self, z):
        return self.out(between(SILL, HEAD, z))

    def flat_side(self, a):
        """How far out on this way a wall at a distance a from the axis stands."""
        return a / np.abs(self.way[:2]).max()


SIGHTS = [Sight(i) for i in range(12)]


def bar(name, sight, stations):
    """A closed bar through stations: how far out and how high its inner and its outer edge are there, and its width.

    The inner faces are lit as if they stood upright, so that the three bars the eye reads as one have one tone.
    """
    solid = Solid(name)
    corner = lambda edge, half: sight.way * edge[0] + sight.side * half + [0, 0, edge[1]]
    loops = [[corner(outer, -w / 2), corner(outer, w / 2), corner(inner, w / 2), corner(inner, -w / 2)] for inner, outer, w in stations]
    for low, high in pairwise(loops):
        for i in range(4):
            j = (i + 1) % 4
            solid.face([low[i], low[j], high[j], high[i]], "bar", None, [-sight.way] * 4 if i == 2 else None)
    solid.face(loops[-1], "bar")
    solid.face(loops[0][::-1], "bar")
    return solid


def build_bars(broken):
    """Twelve bars for the eye, each from the ceiling's edge to the walkway's deck and made of three boxes."""
    made = [part for sight in SIGHTS for part in bar_boxes(sight)]
    return made[:2] + made[3:] if broken else made


def bar_boxes(sight):
    """The three boxes of one bar: on the glass, over it and under it."""
    inner = lambda z: sight.glass(z) + BAR_PROUD - BAR_DEEP
    wide, foot, head = sight.wide, SILL[0] - 0.06, HEAD[0]
    on_glass = [((inner(foot - 0.11), foot - 0.11), (inner(foot) + BAR_DEEP, foot), wide)]
    on_glass.append(((inner(head + 0.04), head + 0.04), (inner(head) + BAR_DEEP, head), wide))
    # Where two boxes meet they are equally wide to the eye, and nearer to it a box is narrower by the same part.
    near = lambda out: wide * out / inner(head)
    start = np.array([inner(head) + HIDDEN_BEHIND, head])
    end = np.array([sight.out(CEILING) - OVER_PAST, CEILING[0] + OVER_INTO])
    over = [
        (start + [0.015, -0.02], start + [0.03, 0.03], near(start[0]) * HIDDEN),
        (start, start + [0.02, 0.07], near(start[0])),
        (end, end + [0.02, 0.08], near(end[0])),
    ]
    top = np.array([sight.out(SILL) - (UNDER_CORNER_BEHIND if sight.corner else UNDER_BEHIND), SILL[0]])
    end = np.array([sight.flat_side(UNDER_A), UNDER_FOOT[0]])
    on = lambda t: top + (end - top) * t
    deep = np.array([BAR_DEEP, 0])
    near = lambda out: wide * (out - BAR_DEEP) / inner(foot - 0.11)
    under = [
        (end - deep, np.array([end[0], UNDER_FOOT[1]]), near(end[0])),
        (on(0.075) - deep, on(0.075), near(on(0.075)[0])),
        (on(0.03) - [0.04, -0.014], on(0.03), near(on(0.03)[0]) * HIDDEN),
    ]
    return [bar(name, sight, stations) for name, stations in (("bar", on_glass), ("bar over the glass", over), ("bar under the glass", under))]


def slanted(name, place, thick, foot, top, material, head=0.0):
    """An upright square bar. Its foot, and its head where a slope is given, are cut slanting toward the axis, to leave no level face inside."""
    place = np.asarray(place, float)
    outline = [place + np.array(d) * thick / 2 for d in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    away = normalised(place) if np.linalg.norm(place) > 0.01 else np.array([1.0, 0.0])
    ends = [[np.array([*p, z - slope * (p - place) @ away]) for p in outline] for z, slope in ((foot, 1.0), (top, head))]
    return prism(name, *ends, material)


def ring_of_eight(wide, z):
    """An eight-sided loop round the axis, that wide across its flats."""
    return [np.array([wide / 2 / math.cos(math.pi / 8) * f(t) for f in (math.cos, math.sin)] + [z]) for t in np.pi * (np.arange(8) + 0.5) / 4]


def beacon_cap(ring, top):
    """The flat cap on the beacon's lens. Its hidden underside is a cone, or it would lie level inside the lens."""
    solid, high, point = Solid("beacon cap"), lift(ring, top), np.array([0, 0, ring[0][2] - 0.2])
    around(solid, ring, high, "steel")
    solid.face(high, "steel")
    for p, q in zip(ring, ring[1:] + ring[:1]):
        solid.face([p, q, point], "steel", facing=(p + q) / 2 - [0, 0, 100])
    return solid


def build_roof():
    """Beacon, red lamps, hatch, fittings and whips. Every foot lies in the deck or in the rim's wedge."""
    low, high = LENS
    made = [
        slanted("beacon post", (0, 0), BEACON_POST, ROOF_MIDDLE - 0.12, low + 0.12, "steel", 1.0),
        prism("lens", ring_of_eight(LENS_WIDE, low), ring_of_eight(LENS_WIDE, high), "beacon"),
        beacon_cap(ring_of_eight(LENS_WIDE - 0.05, high), high + BEACON_CAP),
        level_box("hatch", *HATCH[:2], ROOF_MIDDLE - 0.05, HATCH[2], "matt", TONES["unit"]),
    ]
    for place in LAMPS:
        made.append(slanted("lamp post", place, LAMP_POST, ROOF_MIDDLE - 0.05, LAMP_Z - LAMP_SIZE / 2 + 0.04, "steel"))
        made.append(ball("lamp", (*place, LAMP_Z), LAMP_SIZE / 2, "lamp"))
    made += [slanted("fitting", (u, v), FITTING_THICK, WHIP_FOOT, top, "steel") for u, v, top in FITTINGS]
    return made + [slanted("whip", (u, v), WHIP_THICK, WHIP_FOOT, tip, "steel") for u, v, tip in WHIPS]


# ================================================================ base building
def base_corners():
    """The outline of main block and link, anticlockwise from above, beginning at the main block's south-west corner."""
    (west, east), (south, north), (left, bend, right) = MAIN_U, MAIN_V, LINK_U
    shaft = -SHAFT[0] + INTO
    return [
        (west, south), (east, south), (east, north), (west, north), (west, CORRIDOR_NORTH), (right, CORRIDOR_NORTH), (right, CORNER_NORTH),
        (bend, CORNER_NORTH), (bend, shaft), (left, shaft), (left, LINK_SOUTH), (west, LINK_SOUTH),
    ]  # fmt: skip


SOUTH_WALL, EAST_WALL, NORTH_WALL, WEST_WALL, IN_SHAFT, LINK_WALL, ENTRANCE_WALL = 0, 1, 2, 3, 8, 10, 11  # walls, by the corner they begin at


def window_cells(places):
    """Each window as three flush cells, one in another: a dark line, a pale frame and the glass."""
    made = []
    for s in places:
        glass = (WINDOW_WIDE - GLASS_WIDE) / 2, (WINDOW_Z[1] - WINDOW_Z[0] - GLASS_HIGH) / 2
        for (side, end), kind in (((0, 0), "line"), ((WINDOW_LINE, WINDOW_LINE), "frame"), (glass, "glass")):
            made.append((s + side, WINDOW_Z[0] + end, s + WINDOW_WIDE - side, WINDOW_Z[1] - end, kind))
    return made


def door_cell(middle, wide):
    return (middle - wide / 2, DOOR_FOOT, middle + wide / 2, DOOR_TOP, "door")


def base_cells():
    """Windows, doors and louvres of each wall. On the north and the west walls s runs against u and v."""
    middle = lambda ends: sum(ends) / 2
    cells = {SOUTH_WALL: window_cells(WINDOWS_MAIN), EAST_WALL: [door_cell(middle(v), DOOR_WIDE) for v in AWNINGS_EAST]}
    cells[LINK_WALL] = [door_cell(middle(AWNING_LINK), DOOR_WIDE), *window_cells(WINDOWS_LINK)]
    cells[NORTH_WALL] = [door_cell(-middle(u), DOOR_DOUBLE) for u in AWNINGS_NORTH]
    cells[NORTH_WALL] += [(-east, foot, -west, top, "line") for west, east, foot, top in NORTH_DARK]
    cells[WEST_WALL] = [door_cell(-middle(AWNING_CORRIDOR), DOOR_WIDE)]
    cells[ENTRANCE_WALL] = [door_cell(-middle(ENTRANCE), DOOR_DOUBLE)]
    return cells


def base_look(kind, middle):
    """The base walls from the top: smooth parapet, dark brown band, ribbed panels. Their ribs run on the tile by metres."""
    foot = lambda p: ground_shade(p[1])
    wide = RIBS * RIB_WIDE
    if kind == "door":
        return "brown", lambda p: PLAIN, lambda p: DOOR * ground_shade(p[1])
    if kind == "frame":
        return "white", lambda p: PLAIN, foot
    if kind:
        return plain("dark" if kind == "line" else "glass")
    if middle[1] > BAND[1]:
        return plain("tan")
    if middle[1] > BAND[0]:
        return plain("tan", BASE_BAND)
    return "ribbed", lambda p: (p[0] / wide, p[1] / wide), foot


def roof_height(u):
    """The main roof: level along its ridge, and falling evenly to the west and the east parapet."""
    return float(np.interp(u, [MAIN_U[0] + ROOF_BACK, RIDGE_U, MAIN_U[1] - ROOF_BACK], [ROOF_EDGE, ROOF_RIDGE, ROOF_EDGE]))


def build_base():
    """Main block and link: walls, parapets with leaning inner faces, and both roofs, as one closed shape."""
    solid, corners, cells = Solid("base building"), base_corners(), base_cells()
    rows = (SKIRT, *GROUND_ROWS, *BAND, WALL_TOP)
    for n, p in enumerate(corners):
        if n != IN_SHAFT:
            wall(solid, p, corners[(n + 1) % 12], rows, cells.get(n, ()), base_look)
    fill(solid, lambda p: np.append(p, SKIRT), corners, (), lambda p: plain("ribbed", ground_shade(SKIRT)), (0, 0, -1))
    build_main_roof(solid)
    build_link_roof(solid, rows)
    return solid


def build_main_roof(solid):
    """The parapet's top and inner face round the main block, and its roof, which falls into a pit under every box that stands on it."""
    west, (south, north) = MAIN_U[0], MAIN_V
    outer = [rectangle(MAIN_U, MAIN_V)[i : i + 1] for i in range(4)]
    outer[3] += [(west, v) for v in (CORRIDOR_NORTH, CORRIDOR_NORTH - RIM_WIDE, LINK_SOUTH + RIM_WIDE, LINK_SOUTH)]
    rim = rectangle(*shrunk(MAIN_U, MAIN_V, RIM_WIDE))
    edge = rectangle(*shrunk(MAIN_U, MAIN_V, ROOF_BACK))
    ridge = [(RIDGE_U, south + ROOF_BACK), (RIDGE_U, north - ROOF_BACK)]
    foot = [[edge[0], ridge[0]], [edge[1]], [edge[2], ridge[1]], [edge[3]]]
    height = lambda p: np.array([p[0], p[1], roof_height(p[0])])
    for i in range(4):
        j = (i + 1) % 4
        top = lift([rim[i], rim[j]], WALL_TOP)
        solid.strip(lift([*outer[i], outer[j][0]], WALL_TOP), top, "tan", (0, 0, 1))
        solid.strip(top, [height(p) for p in (*foot[i], foot[j][0])], "tan", (0, 0, 1))
    platform = shrunk(SCREEN_U, SCREEN_V, PLATFORM_IN + INTO)
    pits = [platform, shrunk(*ROOF_BOX[:2], INTO), shrunk(*ROOF_HATCH[:2], INTO)]
    holes = [rectangle(*pit) for pit in pits]
    holes[0] = [holes[0][0], (RIDGE_U, platform[1][0]), holes[0][1], holes[0][2], (RIDGE_U, platform[1][1]), holes[0][3]]
    cuts = [(ridge[0], holes[0][1]), (holes[0][4], ridge[1])]
    fill(solid, height, [p for part in foot for p in part], cuts, lambda p: plain("matt"), (0, 0, 1), holes)
    for hole in holes:
        point = np.append(np.mean(hole, axis=0), PIT)
        for p, q in zip(hole, hole[1:] + hole[:1]):
            solid.face([height(p), height(q), point], "matt", facing=(0, 0, 1))


def build_link_roof(solid, rows):
    """The link's parapets and roofs. They end at the main block's wall, which stands up from the roof there, and just inside the shaft."""
    west, shaft, (left, bend, right) = MAIN_U[0], -SHAFT[0] + INTO, LINK_U
    low, high = (LINK_SOUTH + d for d in (RIM_WIDE, ROOF_BACK))
    southern = lambda d: [(left + d, shaft), (left + d, LINK_SOUTH + d), (west, LINK_SOUTH + d)]
    northern = lambda d: [
        (bend - d, shaft),
        (bend - d, CORNER_NORTH - d),
        (right - d, CORNER_NORTH - d),
        (right - d, CORRIDOR_NORTH - d),
        (west, CORRIDOR_NORTH - d),
    ]
    height = lambda p: float(np.interp(p[0], RAMP, [LINK_ROOF, CORRIDOR_ROOF]))
    on_roof = lambda p: np.array([*p, height(p)])
    feet = []
    for line in (southern, northern):
        outer, rim, foot = line(0), line(RIM_WIDE), line(ROOF_BACK)
        run = [foot[0]]
        for n in range(len(outer) - 1):
            top = lift(rim[n : n + 2], WALL_TOP)
            solid.strip(lift(outer[n : n + 2], WALL_TOP), top, "tan", (0, 0, 1))
            bends = [(u, foot[n][1]) for u in RAMP if foot[n][0] + 0.01 < u < foot[n + 1][0] - 0.01]
            solid.strip(top, [on_roof(p) for p in (foot[n], *bends, foot[n + 1])], "tan", (0, 0, 1))
            run += [*bends, foot[n + 1]]
        feet.append(run)
    outline = feet[0] + feet[1][::-1]  # the northern line runs clockwise
    valley = [(-0.72, -6.5), (-0.72, -10.7), (2.3, -10.7), (4.9, -12.1), (9.8, -12.1)]
    sunk = lambda p: on_roof(p) - [0, 0, SAG * any(math.dist(p, v) < 0.01 for v in valley)]
    cuts = [((u, high), (u, CORRIDOR_NORTH - ROOF_BACK)) for u in RAMP]
    fill(solid, sunk, outline, cuts, lambda p: plain("matt"), (0, 0, 1), loose=valley)
    on_main = [(high, CORRIDOR_ROOF), (CORRIDOR_NORTH - ROOF_BACK, CORRIDOR_ROOF), (CORRIDOR_NORTH - RIM_WIDE, WALL_TOP), (low, WALL_TOP)]
    solid.face([np.array([west, *p]) for p in on_main], "tan", facing=(-1, 0, 0))
    section = [(-bend, z) for z in reversed(rows)] + [(-left, z) for z in rows]
    section += [(-left - RIM_WIDE, WALL_TOP), (-left - ROOF_BACK, LINK_ROOF), (-bend + ROOF_BACK, LINK_ROOF), (-bend + RIM_WIDE, WALL_TOP)]
    cuts = [((-bend, z), (-left, z)) for z in rows[1:-1]]
    fill(solid, lambda p: np.array([-p[0], shaft, p[1]]), section, cuts, lambda p: base_look(None, p), (0, 1, 0))


# ================================================================ awnings and what stands on the roof
def awning(place, line, reach, paint):
    """A closed slab over a door. place(s, d, z) is a point that far along the wall, that far out from its face, and that high.

    line holds places along the wall, each with its height, or with one at the wall and one outside. paint is a material and a tone.
    """
    solid, (material, tone) = Solid("awning"), paint
    zero = place(0, 0, 0)
    way, out = place(1, 0, 0) - zero, place(0, 1, 0) - zero
    ends = []
    for distance, height in ((-INTO, 1), (reach, -1)):
        top = [place(item[0], distance, item[height]) for item in line]
        ends.append((top, [p - [0, 0, AWNING_THICK] for p in top]))
    (top, low), (far_top, far_low) = ends
    face = lambda corner, tone, facing: solid.face(corner, material, shade=[tone] * 4, facing=facing)
    for n in range(len(line) - 1):
        m = n + 1
        face([top[n], top[m], far_top[m], far_top[n]], tone, (0, 0, 1))
        face([low[n], low[m], far_low[m], far_low[n]], tone * 0.8, (0, 0, -1))
        face([far_top[n], far_top[m], far_low[m], far_low[n]], tone, out)
        face([top[n], top[m], low[m], low[n]], tone, -out)
    for n, facing in ((0, -way), (-1, way)):
        face([top[n], far_top[n], far_low[n], low[n]], tone, facing)
    return solid


def gable(ends, eaves=EAVES, ridge=RIDGE):
    return [(ends[0], eaves), (sum(ends) / 2, ridge), (ends[1], eaves)]


def build_awnings():
    """The ten awnings, and the two posts of the main entrance's."""
    (west, east), north = MAIN_U, MAIN_V[1]
    on_north, on_east = (lambda s, d, z: np.array([s, north + d, z])), (lambda s, d, z: np.array([east + d, s, z]))
    on_link, on_west = (lambda s, d, z: np.array([s, LINK_SOUTH - d, z])), (lambda s, d, z: np.array([west - d, s, z]))
    lines = [gable(u) for u in AWNINGS_NORTH]
    lines[-1].append((NORTH_FLAT, EAVES))
    red = ("brown", 1.0)
    made = [awning(on_north, line, NORTH_OUT - north, red) for line in lines]
    made += [awning(on_east, gable(v), EAST_OUT - east, red) for v in AWNINGS_EAST]
    made.append(awning(on_link, gable(AWNING_LINK), LINK_SOUTH - LINK_OUT, red))
    slope = [(v, *CORRIDOR_Z) for v in (AWNING_CORRIDOR[0] - INTO, AWNING_CORRIDOR[1])]
    made.append(awning(on_west, slope, west - CORRIDOR_OUT, red))
    made.append(awning(on_west, gable(ENTRANCE, *ENTRANCE_Z), west - ENTRANCE_OUT, ("matt", TONES["unit"])))
    return made + [entrance_post(place) for place in ENTRANCE_POSTS]


def entrance_post(place):
    """A post that ends inside the entrance's slab, its head cut to the slab's slope."""
    solid, half = Solid("entrance post"), ENTRANCE_POST / 2
    outline = rectangle(*((p - half, p + half) for p in place))
    top = lambda p: float(np.interp(p[1], *zip(*gable(ENTRANCE, *ENTRANCE_Z)))) - AWNING_THICK / 2
    loops = [lift(outline, z) for z in (SKIRT, *GROUND_ROWS)] + [[np.array([*p, top(p)]) for p in outline]]
    tone = TONES["unit"]
    for low, high in pairwise(loops):
        around(solid, low, high, "matt", (tone * ground_shade(low[0][2]), tone * ground_shade(high[0][2])))
    solid.face(loops[-1], "matt", shade=[tone] * 4)
    solid.face(loops[0][::-1], "matt", shade=[tone] * 4)
    return solid


def build_screen():
    """The dark screen as one closed wall with two ends, clear of the roof and open to the north between the two u of SCREEN_GAP."""
    solid = Solid("screen")
    lines = []
    for u, v in ((SCREEN_U, SCREEN_V), shrunk(SCREEN_U, SCREEN_V, SCREEN_THICK)):
        south_west, south_east, north_east, north_west = rectangle(u, v)
        lines.append([(SCREEN_GAP[0], v[1]), north_west, south_west, south_east, north_east, (SCREEN_GAP[1], v[1])])
    outline = lines[0] + lines[1][::-1]
    around(solid, lift(outline, SCREEN_FOOT), lift(outline, SCREEN_TOP), "dark")
    for z, facing in ((SCREEN_FOOT, (0, 0, -1)), (SCREEN_TOP, (0, 0, 1))):
        for (p, q), (inner_p, inner_q) in zip(*(pairwise(lift(line, z)) for line in lines)):
            solid.face([p, q, inner_q, inner_p], "dark", facing=facing)
    return solid


def build_plant():
    """The dark screen with its platform and units, the white ball in its opening, the boxes on the roof and the rods."""
    unit = ("matt", TONES["unit"])
    made = [build_screen(), level_box("platform", *shrunk(SCREEN_U, SCREEN_V, PLATFORM_IN), 5.2, PLATFORM_TOP, "matt", TONES["platform"])]
    made += [level_box("unit", u, v, PLATFORM_TOP - INTO, top, *unit) for u, v, top in UNITS]
    made += [level_box("roof box", u, v, 5.2, top, *unit) for u, v, top in (ROOF_BOX, ROOF_HATCH)]
    made.append(ball("white ball", WHITE_BALL, BALL_SIZE / 2, "white", around=20, rows=10))
    made.append(slanted("ball post", WHITE_BALL[:2], BALL_POST[0], ROD_FOOT, BALL_POST[1], "steel"))
    return made + [slanted("rod", (u, v), ROD_THICK, ROD_FOOT, ROD_TOP, "steel") for u in ROD_U for v in ROD_V]


# ================================================================ images and materials
def soft_noise(size, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways, with none at the plain spot. Its patches are about reach pixels across."""
    steps = np.fft.fftfreq(size) * size
    fall = np.exp(-((steps[:, None] ** 2 + steps[None, :] ** 2) * (reach / size) ** 2) / 2)
    fall[(np.abs(steps) < 3)[:, None] & (np.abs(steps) < 3)[None, :]] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * fall).real
    away = (np.arange(size) + 0.5) / size - np.array(PLAIN)[:, None]
    spot = np.hypot(away[1][:, None], away[0][None, :]) * size
    return np.clip(made / (2.5 * made.std()), -1, 1) * np.clip((spot - 12) / 24, 0, 1)


def draw_tile():
    """One field of the shaft: a level joint at its foot, an upright one at its edge, and soft mottling of 1 L*."""
    level, upright = (textures.line(TILE, 0, max(0.3, JOINT_WIDE / 2 * TILE / metres - 1), 1.5) for metres in FIELD[::-1])
    face = textures.to_linear(textures.rgb(PAINTS["tan"][1]))
    colour = textures.to_srgb(face * (1 + 0.016 * soft_noise(TILE, 60)[:, :, None]))
    return textures.blend(colour, textures.to_srgb(face) * JOINT, np.maximum(level[:, None], upright[None, :]))


def draw_ribs():
    """The relief of the base walls: upright ribs, flat on top, with sloping sides."""
    wide = RIBS * RIB_WIDE
    place = (np.arange(TILE) + 0.5) / TILE * wide % RIB_WIDE
    side = 0.08
    high = np.clip(np.minimum(place - 0.06, RIB_WIDE - 0.06 - place), 0, side) * RIB_SLOPE
    return textures.normal_map(np.tile(high, (TILE, 1)), wide, wide)


def draw_louvre(wide, high):
    """A louvre in the wall's own paint, with dark gaps between its slats and a darker frame."""
    face = textures.to_linear(textures.rgb(PAINTS["tan"][1])) * LOUVRE
    drawn = textures.blank(wide, high, textures.to_srgb(face))
    up, across = (np.arange(high) + 0.5) / PER_METRE, (np.arange(wide) + 0.5) / PER_METRE
    # A gap covers part of a pixel at either edge, or some of the lines come out wider than others.
    gap = np.clip((SLAT_GAP / 2 - np.abs(up % SLAT - SLAT / 2)) * PER_METRE + 0.5, 0, 1)
    drawn = textures.blend(drawn, textures.rgb(PAINTS["dark"][1]), np.tile(gap[:, None], (1, wide)))
    edge = np.minimum(np.minimum(up, up[::-1])[:, None], np.minimum(across, across[::-1])[None, :]) < LOUVRE_EDGE
    drawn[edge] = textures.to_srgb(face * 0.6)
    return drawn


def draw_sheet():
    """The sheet of glass, louvres and plain spots: colour, and light at night. Each picture's edge runs on into its gutter."""
    colour, glow = textures.blank(SHEET, SHEET, textures.rgb(PAINTS["glass"][1])), np.zeros((SHEET, SHEET, 3))
    for name, (left, foot, wide, high) in PICTURES.items():
        up = np.linspace(0, 1, high)[:, None, None] * np.ones((1, wide, 1))
        face, light = textures.blank(wide, high, textures.rgb(PAINTS["glass" if name == "glass" else "dark"][1])), np.zeros((high, wide, 3))
        if name == "cab":
            face = textures.rgb(PAINTS["cab"][1]) * (1 - up) + textures.rgb(CAB_HEAD) * up
            light = np.array(CAB_LIGHT[0]) * (1 - up) + np.array(CAB_LIGHT[1]) * up
        elif name == "lit slot":
            light[:] = SLOT_LIGHT
        elif name.startswith("louvre"):
            face = draw_louvre(wide, high)
        spot = (slice(foot - GUTTER, foot + high + GUTTER), slice(left - GUTTER, left + wide + GUTTER))
        for sheet, drawn in ((colour, face), (glow, light)):
            sheet[spot] = np.pad(drawn, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")
    return colour, textures.to_srgb(glow)


def make_materials():
    """The tile is the tan walls' alone, the relief the base walls'. Glass and dark parts read the sheet; the rest are one colour each."""
    sheet = {kind: textures.image(f"sheet_{kind}", pixels) for kind, pixels in zip(("base", "glow_image"), draw_sheet())}
    images = {"tan": {"base": textures.image("tile_base", draw_tile())}, "ribbed": {"normal": textures.image("tile_ribs", draw_ribs(), data=True)}}
    images |= {"cab": sheet, "dark": sheet, "glass": sheet, "lamp": {"glow": RED_LIGHT}, "beacon": {"glow": BEACON_LIGHT}}
    made = {}
    for key, (name, colour, rough, shine) in PAINTS.items():
        own = images.get(key, {})
        made[key] = textures.material(name, "#FFFFFF" if "base" in own else colour, rough, reflection=shine, **own)
    return made


def build(broken):
    """The whole model as one object. broken names a fault to build in, or is empty."""
    shelf = (SHELF[0] + 0.3, *SHELF[1:]) if broken == "shelf" else SHELF
    solids = [build_shell(shelf), build_ceiling(), *build_bars(broken == "bar"), *build_roof()]
    solids += [build_base(), *build_awnings(), *build_plant()]
    return to_object("krno tower", [settle(solid) for solid in solids], make_materials())


# ================================================================ measures
def far(probe, bear, z, s=0.0, start=9.0):
    """How far from the axis the outside stands on the side that looks that many degrees from +X, s to the left of its middle seen from the axis."""
    way = np.array([math.cos(math.radians(bear)), math.sin(math.radians(bear)), 0.0])
    side = np.array([-way[1], way[0], 0.0])
    hit = probe.hit(way * start + side * s + [0, 0, z], -way, start)
    return float(hit[0] @ way) if hit else 0.0


def down(probe, u, v, top=90):
    return float(probe.hit((u, v, top), (0, 0, -1))[0][2])


def pieces(model):
    """Every closed shape of the model: its material, and its corners."""
    return [(model.materials[model.material[p["triangles"][0]]]["name"], model.corners[p["triangles"]].reshape(-1, 3)) for p in measure.shells(model)]


def spread_of(points):
    """How far points lie from the axis, counted square to the long sides."""
    return np.abs(np.asarray(points)[..., :2]).max(-1)


def measure_box(report, model):
    points = model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    for name, value, target in (
        ("lowest", low[2], -3.0), ("highest", high[2], 64.0), ("u from", low[0], -6.75), ("u to", high[0], 38.65),
        ("v from", low[1], -33.45), ("v to", high[1], 6.75),
    ):  # fmt: skip
        report.size(f"bounding box, {name}", value, target)


def measure_tower_walls(report, probe):
    """Shaft, box, both flares, parapet and walkway."""
    for z in (10, 25, 40):
        wide = [far(probe, turn, z, s) + far(probe, turn + 180, z, -s) for turn, s in ((0, 1.0), (90, 3.0))]
        for name, value in zip(("east to west", "north to south"), wide):
            report.size(f"shaft at {z} m, {name}", value, 9.90)
        report.at_most(f"shaft at {z} m, difference of its two widths", abs(wide[0] - wide[1]), 0.01)
        corners = [far(probe, turn, z) for turn in (45, 135, 225, 315)]
        report.size(f"shaft at {z} m, corner side farthest from its place", max(corners, key=lambda c: abs(c - 6.15)), 6.15)
    for turn, name in ((0, "east to west"), (90, "north to south")):
        report.size(f"box at 47.5 m, {name}", far(probe, turn, 47.5, 4.6) + far(probe, turn + 180, 47.5, -4.6), 12.50)
        for z, target in ((41.42, 4.95), (44.43, 6.25), (50.82, 6.25), (53.34, 6.73)):
            report.size(f"flare at {z} m, half of {name}", (far(probe, turn, z, 1) + far(probe, turn + 180, z, -1)) / 2, target)
    report.size("parapet, top", down(probe, 6.62, 1), 53.45)
    report.size("parapet, outer edge", far(probe, 0, 53.44, 1), 6.75)
    report.size("walkway, outer edge", down(probe, 6.07, 1), 52.55)


def measure_cab(report, model, probe):
    """Glass, the bands over it, the roof and the ceiling's edge."""
    for z, a in ((54.26, 4.50), (56.39, 5.00)):
        for turn in (0, 90, 180, 270):
            report.size(f"glass at {z} m, side at {turn}", far(probe, turn, z, 1.0), a)
    lean = lambda z: SILL[1] + (z - SILL[0]) * (HEAD[1] - SILL[1]) / (HEAD[0] - SILL[0])
    off = [far(probe, turn, z, 1.0) - lean(z) for turn in (0, 90, 180, 270) for z in (56.5, 57.4, 58.3)]
    report.at_most("brown band, farthest from the plane of the glass, m", max(map(abs, off)), 0.03)
    turns = [math.degrees(math.atan2(p[1], p[0])) for p in (sight.way for sight in SIGHTS)]
    ring = sorted(t % 360 for t in turns)
    panes = [(a + b) / 2 for a, b in pairwise([*ring, ring[0] + 360])]
    met = [
        probe.hit((9 * math.cos(math.radians(t)), 9 * math.sin(math.radians(t)), 55.4), (-math.cos(math.radians(t)), -math.sin(math.radians(t)), 0))
        for t in panes
    ]
    report.near("cab panes between twelve bars", sum(h[1] == "cab_glass" for h in met), 12, 0)
    glass = model.corners[model.material == model.material_named("cab_glass")]
    normals = normalised(np.cross(glass[:, 1] - glass[:, 0], glass[:, 2] - glass[:, 0]))
    bent = [np.ptp(glass[normals @ n > 0.9999] @ n) for n in normals]
    report.at_most("panes, farthest from flat, m", max(bent), 0.001)
    bearings = sorted({round(float((AXIS - math.degrees(math.atan2(n[1], n[0]))) % 360), 1) for n in normals})
    long = [min(bearings, key=lambda b: abs(b - wanted)) for wanted in (89, 179, 269, 359)]
    report.at_most("long sides, farthest from bearings 89, 179, 269 and 359, degrees", max(map(abs, np.subtract(long, (89, 179, 269, 359)))), 0.5)
    report.size("roof rim, top", down(probe, 5.3, 1.5), 59.0)
    report.near("roof rim, outer edge", far(probe, 0, 58.99, 1.5), 5.55, 0.1)
    dark = [far(probe, 180, z, 1.5) and probe.hit((-9, 1.5, z), (1, 0, 0))[1] == "dark_gap" for z in (58.33, 58.37, 58.68, 58.72)]
    report.near("dark line under the rim: met at 58.37 and 58.68 m, and not at 58.33 and 58.72", int(dark == [False, True, True, False]), 1, 0)
    report.size("roof deck, edge", down(probe, 4.79, 1.5), 58.1)
    hood = [q for name, q in pieces(model) if name in ("brown_band", "dark_gap") and spread_of(q).max() < 4.5]
    report.near("ceiling's edge, height", hood[0][spread_of(hood[0]) > 4.4][:, 2].min(), 56.50, 0.1)
    report.near("ceiling's edge, a", spread_of(hood[0]).max(), 4.42, 0.1)


def look_from(probe, eye, turn, up, reach=10.0):
    """The first thing within reach of the eye in a direction, in degrees."""
    t, e = math.radians(turn), math.radians(up)
    return probe.hit((0, 0, eye), (math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)), reach)


def is_bar(hit):
    return hit is not None and hit[1] == "bar_dark"


def measure_bars(report, model, probe):
    """Each bar at six angles and without a gap from the walkway to the ceiling's edge, and where its foot ends."""
    turns = [math.degrees(math.atan2(sight.way[1], sight.way[0])) for sight in SIGHTS]
    for up in (-20, -15, -9, 0, 10, 16):
        report.near(f"window bars met {up} degrees up", sum(is_bar(look_from(probe, EYE, turn, up)) for turn in turns), 12, 0)
    for eye in (EYE, 55.9):
        whole = 0
        for turn, sight in zip(turns, SIGHTS):
            low = math.degrees(math.atan2(DECK_IN[0] - eye, sight.flat_side(DECK_IN[1])))
            high = math.degrees(math.atan2(CEILING[0] - eye, sight.out(CEILING)))
            steps = np.arange(low, high, 0.1)  # 0.01 m at the bars
            whole += all(is_bar(look_from(probe, eye, turn + side, up)) for up in steps for side in (-0.4, 0, 0.4))
        report.near(f"window bars without a gap from the walkway to the ceiling, seen from {eye} m", whole, 12, 0)
    feet = [q for name, q in pieces(model) if name == "bar_dark" and q[:, 2].min() < 53]
    report.near("window bars that go down to the walkway", len(feet), 12, 0)
    report.at_most("window bars, farthest foot from the deck's top", max((abs(q[:, 2].min() - DECK_IN[0]) for q in feet), default=9), 0.06)
    behind = [DECK_IN[1] - spread_of(q[q[:, 2] < 52.5]).max() for q in feet]
    report.at_least("window bars, least that a foot stands behind the shelf's wall", min(behind, default=0), 0.05)
    report.at_most("window bars, most that a foot stands behind the shelf's wall", max(behind, default=9), 0.15)


def measure_view(report, model, probe):
    """What stands before the controller's eye, and that no face of the shelf turns to it."""
    # The shelf has the same material as the parapet's inner face, which alone lies outside the walkway.
    beyond = lambda x, y: max(max(x, y) - 6.05, (x + y - 10.7) / math.sqrt(2)) > 0
    painted = lambda h: h[1] in ("white_trim", "tan_panel") or (h[1] == "matt_top" and beyond(*np.abs(h[0][:2])))
    parapet = lambda h: painted(h) and 6.0 < np.linalg.norm(h[0][:2]) < 8.7 and h[0][2] < COPING[0] + 0.01
    deck = lambda h: h[1] == "matt_top" and DECK_IN[0] - 0.01 < h[0][2] < DECK[0] + 0.01
    around_at = lambda eye, ups: [(h, up) for turn in range(0, 360, 2) for up in ups if (h := look_from(probe, eye, turn, up))]
    for eye, ups in ((EYE, range(-6, 15)), (55.9, range(-6, 7))):
        wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h, _ in around_at(eye, ups) if not is_bar(h)})
        report.near(f"rays from {eye} m, {ups[0]} to {ups[-1]} up, that meet anything but bars: {wrong}", len(wrong), 0, 0)
    below = around_at(EYE, range(-25, -5))
    wrong = sorted({f"{h[1]} at {h[0][2]:.1f} m" for h, _ in below if not (is_bar(h) or parapet(h) or deck(h))})
    report.near(f"rays from {EYE} m, 6 to 25 below, that meet anything but bars, parapet and deck: {wrong}", len(wrong), 0, 0)
    fine = [(h, up) for h, up in around_at(EYE, np.arange(-9, -5, 0.25)) if not is_bar(h)]
    report.near("rays less than 9 degrees down that meet anything but a bar", len(fine), 0, 0)
    tops = [up for h, up in around_at(EYE, np.arange(-14, -8, 0.1)) if parapet(h)]
    report.note("parapet's top at its highest, degrees", round(max(tops, default=-99), 1))
    p = model.corners
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    shelf = (model.material == model.material_named("matt_top")) & (spread_of(p).max(1) < DECK_IN[1] + 0.01) & (p[:, :, 2].min(1) > 52.4)
    shelf &= (p[:, :, 2].max(1) < SILL[0] + 0.01) | (p[:, :, 2].max(1) < SHELF[0] + 0.5)
    for eye in (EYE, 55.9, EYE_UNFLATTENED):
        front = np.einsum("ij,ij->i", normal, np.array([0, 0, eye]) - p[:, 0]) > 1e-6
        report.near(f"faces of the shelf turned to an eye at {eye} m, of {int(shelf.sum())}", int((shelf & front).sum()), 0, 0)
    above = [look_from(probe, EYE, turn, up) for turn in range(0, 360, 2) for up in range(21, 89)]
    report.near("rays 21 to 88 degrees up that miss the ceiling", sum(h is None or not (h[1] == "dark_gap" and h[0][2] < 56.8) for h in above), 0, 0)


def in_wedge(points):
    """Least distance of points under 58.3 m from the inner and the outer face of the roof's rim."""
    points = points[points[:, 2] < 58.3]
    found = []
    for z, (x, y) in ((p[2], np.abs(p[:2])) for p in points):
        inner, outer = between(ROOF_DECK, RIM_IN, z), between(HEAD, LINE_FOOT, z)
        reach = [max(max(x, y) - a, (x + y - a - k) / math.sqrt(2)) for _, a, k in (inner, outer)]
        found += [reach[0], -reach[1]]
    return float(min(found))


def measure_roof(report, model):
    parts = pieces(model)
    whips = [q for name, q in parts if name == "steel" and q[:, 2].max() > 63]
    report.near("whips", len(whips), 4, 0)
    for u, v, tip in WHIPS:
        near = [q for q in whips if math.dist(q.mean(0)[:2], (u, v)) < 0.05]
        report.near(f"whip at {u}, {v}, tip", near[0][:, 2].max() if near else 0, tip, 0.1)
    report.at_least("whips' feet, least cover inside the rim's wedge, m", min(in_wedge(q) for q in whips), 0.0)
    lamps = [q for name, q in parts if name == "obstruction_light"]
    centres = [(q.min(0) + q.max(0)) / 2 for q in lamps]
    report.near("red lamps", len(lamps), 2, 0)
    report.near("red lamps, farthest size from 0.5 m", max(abs(np.ptp(q[:, 2]) - 0.5) for q in lamps), 0, 0.02)
    report.near("red lamps, farthest centre from 59.85 m", max(abs(c[2] - 59.85) for c in centres), 0, 0.02)
    report.near("red lamps, how far apart, m", math.dist(*centres), 1.5, 0.05)
    lens = [q for name, q in parts if name == "beacon_light"]
    report.near("beacon's lens", len(lens), 1, 0)
    report.near("lens, off the axis", math.hypot(*(lens[0].min(0) + lens[0].max(0))[:2]) / 2, 0, 0.02)
    report.near("lens, foot", lens[0][:, 2].min(), 59.2, 0.02)
    report.near("lens, head", lens[0][:, 2].max(), 59.7, 0.02)


def measure_base(report, model, probe):
    """Plan and heights of the base building, its openings and what stands on its roof."""
    at = lambda start, way, axis: float(probe.hit(start, way)[0][axis])
    for name, value, target in (
        ("parapet", down(probe, 36.8, -20), 7.4), ("east wall", at((60, -20, 4), (-1, 0, 0), 0), 36.95), ("south wall", at((15.5, -60, 4), (0, 1, 0), 1), -33.45),
        ("north wall", at((14, 30, 4.5), (0, -1, 0), 1), 4.90), ("west wall", at((6, -30, 4), (1, 0, 0), 0), 10.85),
        ("link, west wall", at((-20, -9, 4), (1, 0, 0), 0), -2.3), ("link, south wall", at((1.8, -40, 4), (0, 1, 0), 1), -13.7),
        ("link, corner's north wall", at((2.5, -6, 4), (0, -1, 0), 1), -7.75), ("corridor, north wall", at((6, -6, 4), (0, -1, 0), 1), -10.5),
        ("link, roof", down(probe, -0.7, -10.7), 6.10), ("corridor, roof", down(probe, 8, -12.1), 5.90),
        ("roof on its ridge", down(probe, 22.5, -22), 6.45), ("roof at its west edge", down(probe, 11.6, -22), 5.95),
        ("screen", down(probe, 16, -12.25), 8.75), ("platform", down(probe, 22, -10), 7.35), ("roof hatch", down(probe, 32, -19), 6.95),
        ("roof box", down(probe, 17.5, 1), 7.25),
        *((f"unit {n + 1}", down(probe, sum(u) / 2, sum(v) / 2), top) for n, (u, v, top) in enumerate(UNITS)),
    ):  # fmt: skip
        report.size(f"base, {name}", value, target)
    middle = WINDOW_WIDE / 2
    glass = [
        probe.hit((u + middle, y - 5, 1.9), (0, 1, 0))[1] == "base_glass" for us, y in ((WINDOWS_MAIN, -33.45), (WINDOWS_LINK, -13.7)) for u in us
    ]
    report.near("base windows", sum(glass), 11, 0)
    slabs = [q for name, q in pieces(model) if name in ("brown_band", "matt_top") and 2.9 < q[:, 2].min() and q[:, 2].max() < 4.3]
    report.near("awnings", len(slabs), 10, 0)


def reach_of(model, material, axis, plane, low, high):
    """How wide and how high a material's flush cell is on a wall: the wall lies at plane on that axis, the cell between two corners."""
    points = model.corners[model.material == model.material_named(material)].reshape(-1, 3)
    points = np.column_stack([points[:, 1 - axis], points[:, 2]])[np.abs(points[:, axis] - plane) < 0.005]
    points = points[((points >= low) & (points <= high)).all(1)]
    return np.ptp(points, axis=0) if len(points) else np.zeros(2)


def measure_cells(report, model, probe):
    """The glass of the base windows, the dark cells of its north wall, and two slots on the box."""
    windows = [(u, wall) for places, wall in ((WINDOWS_MAIN, MAIN_V[0]), (WINDOWS_LINK, LINK_SOUTH)) for u in places]
    sizes = [reach_of(model, "base_glass", 1, wall, (u - 0.1, WINDOW_Z[0]), (u + WINDOW_WIDE + 0.1, WINDOW_Z[1])) for u, wall in windows]
    for n, (name, target) in enumerate((("width", 0.85), ("height", 1.40))):
        worst = max((s[n] for s in sizes), key=lambda s: abs(s - target))
        report.near(f"base windows, {name} of the glass farthest from its place", worst, target, 0.01)
    for name, u, z in (("roll-up door", 33.95, 1.5), ("east louvre", 31.9, 3.0), ("west louvre", 25.85, 3.0)):
        hit = probe.hit((u, 20, z), (0, -1, 0))
        report.near(f"north wall, {name}: dark_gap met at v", hit[0][1] if hit[1] == "dark_gap" else 0, MAIN_V[1], 0.01)
    north, west = (reach_of(model, "dark_gap", axis, plane, (-3, 46.4), (3, 47)) for axis, plane in ((1, BOX[0]), (0, -BOX[0])))
    report.near("lit slot on the box's north side, width", north[0], 1.05, 0.01)
    report.near("slot on the box's west side, width", west[0], 1.18, 0.01)


def measure_screen(report, probe):
    """The screen's foot, the gap under it, its opening to the north and the ball there."""
    met = lambda start, way, axis, material: float(h[0][axis]) if (h := probe.hit(start, way)) and h[1] == material else 99.0
    report.near("screen, foot", met((16, -12.25, 6.6), (0, 0, 1), 2, "dark_gap"), 7.0, 0.01)
    report.near("under the screen from the south at 6.7 m, platform met at v", met((16, -30, 6.7), (0, 1, 0), 1, "matt_top"), -11.7, 0.01)
    for name, way, end in (("from", -1, 20.4), ("to", 1, 23.6)):
        report.near(f"screen, open on the north side, {name} u", met((22.3, -0.85, 7.5), (way, 0, 0), 0, "dark_gap"), end, 0.01)
    through = probe.hit((22.7, 20, 8.2), (0, -1, 0))
    report.at_most("through that opening at 8.2 m, v of the first face met", through[0][1], -12)
    report.near("white ball, top", met((21.2, -1.0, 90), (0, 0, -1), 2, "white_trim"), 9.90, 0.05)
    report.near("white ball, its north side met at v", met((21.2, 20, 9.2), (0, -1, 0), 1, "white_trim"), -0.3, 0.02)


def measure_entrance(report, model):
    """The two posts of the main entrance: their places in the photo of 2010, and that each head ends inside the slab."""
    posts = [q for name, q in pieces(model) if name == "matt_top" and q[:, 2].min() < -2.9]
    report.near("entrance posts", len(posts), 2, 0)
    for q, wanted in zip(sorted(posts, key=lambda q: -q[:, 1].mean()), (704, 709.8)):
        u, v = (q.min(0) + q.max(0))[:2] / 2
        off = max((pixel(PHOTO_AIR, (u, v, z))[0] - wanted for z in (0.5, 1.75, 3.0)), key=abs)
        report.near(f"photo of 2010, entrance post at v {v:.1f}, pixels from {wanted}", off, 0, 2)
        slab = [float(np.interp(p[1], *zip(*gable(ENTRANCE, *ENTRANCE_Z)))) - p[2] for p in q if p[2] > 3]
        report.at_least("its head under the slab's top, least", min(slab), 0.02)
        report.at_most("its head under the slab's top, most", max(slab), AWNING_THICK - 0.02)


def pixel(view, point):
    """Where a place falls in a solved photo, in the photo's own pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, [0, 0, 1]))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way = np.asarray(point, float) - view["eye"]
    focal = wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return np.array([wide / 2 + focal * (way @ right) / (way @ ahead), high / 2 - focal * (way @ up) / (way @ ahead)]) / view["times"]


def measure_photos(report, model):
    """Corners of the finished model against their pixels in the two solved photos."""
    points = np.unique(model.corners.reshape(-1, 3).round(3), axis=0)
    for photo, view, places in (
        ("photo of 2010", PHOTO_AIR, (
            ((-4.95, -6.25, 44.45), (592.9, 313.3)), ((4.95, -6.25, 44.45), (654.4, 312.1)), ((-5.55, 2.95, 59), (575.4, 220.4)),
            ((5.55, -2.95, 59), (652.1, 219.3)), ((10.9, -33.45, 7.4), (746.1, 576.9)), ((36.9, -33.45, 7.4), (914.9, 567.2)),
        )),
        ("live camera", PHOTO_LIVE, (
            ((6.25, 4.95, 44.45), (274.0, 219.4)), ((-6.25, -4.95, 44.45), (437.4, 218.8)), ((-6.75, -5.35, 53.45), (443.9, 125.3)),
            ((-5.55, -2.95, 59), (421.0, 68.0)),
        )),
    ):  # fmt: skip
        for place, wanted in places:
            corner = points[np.linalg.norm(points - place, axis=1).argmin()]
            report.at_most(f"{photo}, corner at {place}, pixels from its place", math.dist(pixel(view, corner), wanted), 2)


def measure_colour(report, model, look, probe):
    """Every material as the brief's table has it, and the colours as they stand in the file."""
    pictures = {"tan_panel": 1, "base_ribbed": 1, "cab_glass": 2, "base_glass": 2, "dark_gap": 2}
    for name, _, rough, shine in PAINTS.values():
        made = model.materials[model.material_named(name)]
        paint = made["pbrMetallicRoughness"]
        specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), rough, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], shine, 0.01)
        held = ("baseColorTexture" in paint) + ("normalTexture" in made) + ("emissiveTexture" in made)
        report.near(f"{name}: pictures", held, pictures.get(name, 0), 0)
    south = lambda u, z, start=-9.0: probe.hit((u, start, z), (0, 1, 0))
    paint, on_top = (lambda key: textures.rgb(PAINTS[key][1])), (lambda u, v: probe.hit((u, v, 90), (0, 0, -1)))
    ramp = lambda z: textures.rgb(PAINTS["cab"][1]) + (textures.rgb(CAB_HEAD) - textures.rgb(PAINTS["cab"][1])) * (z - SILL[0]) / (HEAD[0] - SILL[0])
    for name, hit, wanted, off in (
        ("shaft", south(2, 20), paint("tan"), 6), ("box", south(-3, 48), paint("tan"), 6), ("lower brown band", south(1, 43), paint("brown"), 3),
        ("brown band over the glass", south(1, 57.4), paint("brown"), 3), ("rim", south(1, 58.85), paint("white"), 3), ("coping", south(1, 53.4), paint("white"), 3),
        ("cab glass at 54.4 m", south(1, 54.4), ramp(54.4), 3), ("cab glass at 56.3 m", south(1, 56.3), ramp(56.3), 3),
        ("tall slot", south(-3.6, 46.8), paint("dark"), 3), ("walkway", on_top(6.05, 1), textures.rgb(MATT_COLOURS["walkway"]), 3),
        ("parapet's inner face, at its head", on_top(6.49, 1), textures.rgb(MATT_COLOURS["parapet"]), 3),
        ("shelf", probe.hit((4.9, 1, 54.2), (0, 0, -1)), textures.rgb(MATT_COLOURS["shelf"]), 3), ("cab roof", on_top(3, 3), textures.rgb(MATT_COLOURS["roof"]), 3),
        ("base roof", on_top(20, -25), textures.rgb(MATT_COLOURS["roof"]), 3), ("base wall", south(12, 4, -50), paint("ribbed"), 3),
        ("base parapet", south(12, 6.5, -50), paint("tan"), 3), ("base band", south(12, 5.6, -50), textures.rgb("#5B5549"), 3),
        ("awning", on_top(38, 2), paint("brown"), 3), ("entrance", on_top(7, -24), textures.rgb(MATT_COLOURS["unit"]), 3),
        ("platform", on_top(22, -10), textures.rgb(MATT_COLOURS["platform"]), 3), ("whip", probe.hit((-9, -2.5, 61), (1, 0, 0)), paint("steel"), 3),
    ):  # fmt: skip
        report.at_most(f"{name}: farthest channel from the brief's colour, of 255", measure.farthest(look.base(hit), wanted), off)


def measure_joints(report, look, probe):
    """The joints of shaft and box: where they are, and how much darker than the wall."""
    light = lambda s, z: measure.lightness(look.base(probe.hit((-9, -s, z), (1, 0, 0))))
    wall_colour = textures.rgb(PAINTS["tan"][1])
    wanted = measure.lightness(textures.to_linear(wall_colour)) - measure.lightness(textures.to_linear(wall_colour * JOINT))
    level = [(light(2, z - 0.3) + light(2, z + 0.3)) / 2 - light(2, z) for z in (*SHAFT_JOINTS, *BOX_JOINTS)]
    upright = [(light(-0.3, z) + light(0.3, z)) / 2 - light(0.0, z) for z in (9, 21, 33, 48)]
    for name, drops in (("level", level), ("upright", upright)):
        report.near(f"{name} joints, faintest, L* under the wall", min(drops), wanted, 1.5)
        report.near(f"{name} joints, strongest, L* under the wall", max(drops), wanted, 1.5)
    foot = look.base(probe.hit((-9, 1, 0.05), (1, 0, 0))).sum() / look.base(probe.hit((-9, 1, 3), (1, 0, 0))).sum()
    report.near("shaft 0.05 m above the ground, part of its light at 3 m", foot, 0.59, 0.03)


def measure_night(report, model, look, probe):
    """The light of cab and slot, and that nothing else gives any."""
    south = lambda u, z, start=-9.0: look.glow(probe.hit((u, start, z), (0, 1, 0)))
    for z in (54.4, 55.3, 56.3):
        part = (z - SILL[0]) / (HEAD[0] - SILL[0])
        wanted = np.array(CAB_LIGHT[0]) * (1 - part) + np.array(CAB_LIGHT[1]) * part
        report.near(f"cab glass at night at {z} m, farthest channel from the table, parts", np.abs(south(1, z) / wanted - 1).max(), 0, 0.05)
    slot = look.glow(probe.hit((-1.65, 9, 46.68), (0, -1, 0)))
    report.near("north slot at night, farthest channel from the table, parts", np.abs(slot / SLOT_LIGHT - 1).max(), 0, 0.05)
    dark = [south(u + WINDOW_WIDE / 2, 1.9, -50) for u in WINDOWS_MAIN] + [
        south(u, z) for u, z in ((0, 55.5), (-3.6, 46.8), (-1.3, 46.6), (2.5, 49), (3, 24.5))
    ]
    dark += [look.glow(probe.hit((60, 2.45, 1.5), (-1, 0, 0))), south(12, 5.6, -50), look.glow(probe.hit((16, -12.25, 30), (0, 0, -1)))]
    dark += [look.glow(probe.hit((33.95, 20, 1.5), (0, -1, 0)))]
    report.near("light of bars, base windows, doors, louvres and the other slots", max(float(np.max(p)) for p in dark), 0, 0)
    by_factor = {
        m["name"]: m["emissiveFactor"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m
    }
    report.near(f"materials that give light by factor: {sorted(by_factor)}", int(sorted(by_factor) == ["beacon_light", "obstruction_light"]), 1, 0)
    for name, wanted in (("beacon_light", BEACON_LIGHT), ("obstruction_light", RED_LIGHT)):
        report.near(f"{name}, farthest channel from the brief's light", np.abs(np.subtract(by_factor.get(name, (9, 9, 9)), wanted)).max(), 0, 0.001)


# Level faces hidden within 0.6 m behind an outer wall that stay: material, and between which heights.
LEVELS_LEFT = (
    ("matt_top", 52.49, 52.56),  # the walkway: 0.65 m behind the parapet's edge as the brief has it, 0.48 m behind the flare at its own height
)


def measure_tower(path, out):
    model = glb.Glb(path)
    report, probe, look = measure.Report(), measure.Probe(model), measure.Look(model)
    measure.standard(report, model, 60_000, side=1024, images=5, materials=12)
    report.near("materials", len(model.materials), 12, 0)
    measure_box(report, model)
    measure_tower_walls(report, probe)
    measure_cab(report, model, probe)
    measure_bars(report, model, probe)
    measure_view(report, model, probe)
    measure_roof(report, model)
    measure_base(report, model, probe)
    measure_cells(report, model, probe)
    measure_screen(report, probe)
    measure_entrance(report, model)
    measure_photos(report, model)
    measure.hidden_levels(report, model, LEVELS_LEFT)
    measure_colour(report, model, look, probe)
    measure_joints(report, look, probe)
    measure_night(report, model, look, probe)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


def solved(eye, turned, focal, size, crop, times):
    """A camera solved from a photo, as views.photo has it, drawn so many times as large as the photo. turned is yaw, pitch and roll."""
    larger = lambda numbers: tuple(times * n for n in numbers)
    return {**views.photo(eye, *turned, focal * times, larger(size), larger(crop)), "times": times}


PHOTO_AIR = {  # about 2010, by the tower's builder
    **solved((-61.48, -251.09, 53.98), (76.771, -4.661, -0.524), 1617.5, (1200, 767), (540, 180, 940, 660), 3),
    "light": (bearing(110), 40),
}
PHOTO_LIVE = {  # the live camera on 26 December 2026
    **solved((-1407.59, 2563.71, 103.05), (-62.371, -1.753, 0), 30382, (1920, 1080), (240, 20, 480, 560), 4),
    "overcast": True,
}
NOON, AFTERNOON, MORNING, DUSK = (bearing(180), 35), (bearing(225), 30), (bearing(110), 40), (bearing(240), 5)
ACROSS = (0, 0, 1, 0.62)  # across the field: the picture ends at the ground, so that the skirt does not show
OUTLINE = {"silhouette": True, "overcast": True}
WEST_300, NORTH_300 = ({"at": (b, 300, up), "target": (0, 0, 33), "view": 22, "size": (1000, 1500)} for b, up in ((262, 5), (340, 30)))
VIEWS = {
    "05_photo_air": PHOTO_AIR,
    "05_outline": {**PHOTO_AIR, **OUTLINE},
    "05_base": {**PHOTO_AIR, "crop": (590 / 1200, 480 / 767, 940 / 1200, 610 / 767)},
    "06_photo_live": PHOTO_LIVE,
    "06_outline": {**PHOTO_LIVE, **OUTLINE},
    "07_day_262": {**WEST_300, "light": AFTERNOON},
    "07_day_340": {**NORTH_300, "light": NOON},
    "08_dusk_262": {**WEST_300, "light": DUSK},
    "08_night_262": {**WEST_300, "night": True},
    "08_night_331": {"at": (331, 1000, 40), "target": (0, 0, 32), "view": 10, "size": (1200, 900), "night": True},
    "09_close": {"at": (215, 60, 1.7), "target": (0, 0, 18), "view": 60, "size": (1400, 1200), "light": AFTERNOON},
    "09_head": {"at": (215, 45, 60), "target": (0, 0, 52), "view": 35, "size": (1400, 1000), "light": AFTERNOON},
    "10_plan": {"eye": (16, -14, 300), "yaw": 90, "pitch": -90, "flat": 80, "size": (1400, 1200), "light": NOON},
    "11_across_262": {"at": (262, 3000, 10), "target": (0, 0, 25), "view": 2.4, "size": (1200, 1000), "crop": ACROSS, **OUTLINE},
    "11_across_331": {"at": (331, 3000, 10), "target": (0, 0, 25), "view": 2.4, "size": (1200, 1000), "crop": ACROSS, **OUTLINE},
    "12_card": {"at": (215, 155, 40), "target": (0, 0, 31), "view": 45, "size": (1280, 720), "light": AFTERNOON},
    "c_shelf": {"at": (240, 14, 55.5), "target": (0, 0, 54), "view": 60, "size": (1400, 1000), "light": AFTERNOON},
    "c_roof": {"at": (150, 16, 64), "target": (0, 0, 59), "view": 55, "size": (1400, 1000), "light": NOON},
    "c_link": {"eye": (-9, -26, 12), "target": (2, -9, 5), "view": 60, "size": (1400, 1000), "light": AFTERNOON},
    "c_base_north": {"eye": (40, 26, 12), "target": (22, 2, 4), "view": 60, "size": (1400, 1000), "light": (bearing(40), 35)},
    "c_base_west": {"eye": (-6, -30, 5), "target": (11, -22, 3), "view": 60, "size": (1400, 1000), "light": AFTERNOON},
    "c_base_east": {"eye": (54, -30, 10), "target": (36, -12, 3), "view": 60, "size": (1400, 1000), "light": MORNING},
    "c_plant": {"eye": (10, -28, 20), "target": (21, -7, 7), "view": 55, "size": (1400, 1000), "light": AFTERNOON},
}
for number, b in enumerate((284, 344, 44, 164), 1):
    CAB = {"eye": (0, 0, EYE), "yaw": bearing(b), "pitch": -10, "view": 60, "size": (1280, 960)}
    for hour, sun in (("day", {"light": NOON}), ("dusk", {"light": DUSK}), ("night", {"night": True})):
        VIEWS[f"0{number}_cab_{b:03d}_{hour}"] = {**CAB, **sun}
    VIEWS[f"0{number}_up_{b:03d}"] = {**CAB, "pitch": 15, "light": NOON}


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
    "flashingLight": {"material": "beacon_light", "flashesPerMinute": FLASHES},
    "replaces": REPLACES,
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=("", "bar", "shelf"), default="", help="build a fault in, to prove its test")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if wanted.broken and wanted.install:
        raise SystemExit("a model with a fault built in is never installed")
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "tower.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
    report = measure_tower(path, out / "tower_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KRNO", "KRNO", path, ENTRY, removes=REMOVES, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
