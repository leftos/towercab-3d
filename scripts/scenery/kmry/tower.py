"""KMRY control tower: the square salmon shaft with glass corners and cream piers, the eight-sided cab, and the base building.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kmry/tower.py -- --out .tmp/scenery/kmry

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and write manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together: shaft, deck with its boxes, cab, kerb and roof deck are one closed shape. Nothing in it caps it
inside, so the controller looks out through the backs of its walls. Piers, bars, ceiling, rails, whips, lamp, beacon, dish,
aerial mast and the three blocks of the base building are closed shapes of their own. The GLB is then read back and measured.

Images: salmon_panel uses a tile that wraps both ways, with a level joint at its foot and an upright one at its left edge.
Cab glass and shaft glass read one trim sheet, whose second image is the light at night. Every other material is one colour;
the tones of the glass, the two greys of the fascia, the roofs and the darkening at the ground are vertex colour.

The cab's panes stand in the file twice, dark and see-through, each as a node of its own (common/cab_glass.py). The app draws the
see-through ones while it draws the room behind them. Every measure but theirs is taken without them.

Axes: metres, Z up, the middle of the shaft at ground level is the origin. +X (u) points to compass bearing 112.6, +Y (v)
to 22.6. The cab stands at v 0.85, and every level, bar and way "out" of the cab is taken from that axis.

Sources in the comments: "brief" is docs/modelling/briefs/kmry-tower.md. L is lidar, M a photo with a solved camera,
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
    carry,
    chain,
    ground_shade,
    normalised,
    to_object,
)
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# ---------------------------------------------------------------- where it stands
AXIS = 112.6  # bearing of +X (L)
LATITUDE, LONGITUDE = 36.5874647, -121.8531474  # middle of the shaft at ground (L)
CAB_V = 0.85  # the cab's axis lies this far toward the runway (L)
EYE = np.array([0, CAB_V, 18.1])  # above the model's ground (brief)
# The app adds height to its own field elevation (78.33 m) until it knows the ground it draws under the model, then heightAboveGround to that.
CAMERA = {"lat": 36.5874717, "lon": -121.8531434, "height": -7.4, "heightAboveGround": float(EYE[2]), "heading": 97.6}  # brief
REPLACES = ["way/151707945"]
REMOVES = [f"way/{n}" for n in (173373869, 24403854, 24403855, 24403857, 24403859, *range(862511706, 862511714), 871972102)]  # brief

# ---------------------------------------------------------------- shaft: square, all four sides alike
SKIRT, SHAFT, DECK = -3.0, 5.13, 16.15  # look guide, section 8; L, M; L
PIER_FOOT, BLOCK_FOOT = SKIRT + 0.03, SKIRT - 0.03  # undersides of shapes that overlap lie 3 cm apart (chosen)
PIER, PIER_OUT, PIER_IN, PIER_TOP = (2.10, 2.55), 5.48, 4.45, 17.23  # along the side; M, D; D; L
WALL_IN, BAR_IN = 5.10, 5.07  # where the base building ends inside the shaft, and piers and bars, 3 cm further in (brief; chosen)
PIER_SLANT = 0.65  # how far down a pier's hidden underside runs (chosen)
GLASS_FOOT, GLASS_TOP = 2.83, 16.05  # M; the pale strip at the deck's edge is above it (D)
BANDS = ((2.83, 3.5), (6.1, 6.75), (9.45, 10.05), (12.75, 13.4), (15.6, 16.05))  # dark floors in the glass (M, D)
GLASS_LINE = 2.88  # a pale line at the foot of the glass ends here (M)
JOINTS = (2.85, 3.5, 6.15, 6.8, 9.5, 10.1, 12.8, 13.45, 15.7, GLASS_TOP)  # level, in the salmon panel (M)
UPRIGHTS = (-1.3, -0.05, 1.2)  # seen from outside, s to the right: on the north side s is -u (M; the other sides S)
GLASS_BARS, GLASS_BAR, CORNER_BAR, BAR_PROUD = (3.3, 4.13), 0.10, 0.20, 0.06  # places from the middle, widths, S depth
BAR_TOP = GLASS_TOP + 0.04  # they run on over the pale strip, or a dark line parts the two seen from above (chosen)
BAR_SLOPE = 0.3  # the ends of the glass bars fall inward, so that no level face lies behind the glass (chosen)
GRILLE = 0.68  # tone of steel in the deck's units, the north vent and the unit in the wall (M)
VENTS = {  # side: middle along it, middle height, width, height, material, tone (M, M, F)
    1: ((1.0, 12.0, 0.66, 0.40, "steel", GRILLE), (-1.7, 12.3, 0.46, 0.40, "salmon", 0.85)),
    0: ((1.75, 15.0, 0.60, 0.60, "salmon", 0.60), (1.75, 14.25, 0.60, 0.60, "salmon", 0.60)),
}
WINDOW_UNIT, UNIT_FRAME = ((-3.28, -2.58), (WALL_IN, SHAFT + 0.30), (1.96, 2.50)), 0.06  # D, M
TOUCH, TOUCH_FADE = 0.85, 0.5  # darkening where the shaft meets a roof, and how high it fades out (brief)

# ---------------------------------------------------------------- cab: height, a (axis to a long side), b (to a short one)
WALL_FOOT, SILL_STRIP, SILL, HEAD = (DECK, 3.30, 3.66), (17.35, 3.30, 3.66), (17.50, 3.30, 3.66), (19.65, 3.85, 4.20)  # D
FASCIA_FOOT, FASCIA_MIDDLE, FASCIA = (19.65, 4.00, 4.35), (19.95, 4.00, 4.35), (20.17, 4.00, 4.35)  # D, D, L
KERB_OUT, KERB_IN, KERB_TOP = (3.95, 4.30), (3.85, 4.20), 20.38  # D
ROOF_LOW, ROOF_MIDDLE = (20.02, 3.20, 3.55), 20.00  # brief
CEILING_POINT, CEILING_FOLD, CEILING, CEILING_TOP = (19.92, 0.05, 0.054), (19.85, 2.0, 2.15), (19.72, 3.25, 3.55), 19.95  # S

# ---------------------------------------------------------------- window bars: three boxes that are one for the eye
BAR_DEEP, POST_WIDE, MIDDLE_WIDE, STAND_OUT = 0.10, 0.15, 0.10, 0.03  # S, M, M, brief
BAR_TAPER = 0.008  # of the bar over the glass, or its sides share a plane with those of the bar on it (chosen)
BAR_CUT = 0.03  # how far the hidden end of the bar on the glass runs on, slanting (chosen)
OVER_START, OVER_BEHIND, OVER_PAST, OVER_INTO, OVER_CUT = 0.10, 0.10, 0.07, 0.06, 0.05  # the bar to the ceiling (chosen, as at KSJC)
UNDER_FOOT, UNDER_TOP, UNDER_CLEAR = DECK - 0.05, 17.60, 0.02  # the bar behind the cab wall: brief; chosen; chosen
UNDER_DEEP, UNDER_OUTER = 0.03, 0.01  # it is a shallow wedge: sides seen edge-on from outside show through the wall (brief)

# ---------------------------------------------------------------- deck
RAIL, RAIL_TOP, RAIL_LOW, RAIL_THICK, RAIL_INTO = 5.05, 17.25, 16.72, 0.05, 0.02  # L, M
POST_OUT = 0.02  # the posts stand this far outside the rails' line, or their faces share a plane (chosen)
RAIL_POSTS = (4.15, 3.3, 0.72)  # to both sides of each side's middle, and one on each corner (D, S)
DECK_BOXES = (  # u, v, top, material, tone (D; the third by one lidar return)
    ((-4.3, -3.4), (3.4, 4.2), 16.77, "steel", GRILLE), ((4.0, 4.65), (2.7, 3.5), 16.85, "steel", GRILLE),
    ((-4.6, -3.8), (-3.9, -3.1), 16.85, "steel", GRILLE), ((1.2, 2.7), (-4.4, -3.0), 17.2, "pale", 1.0),
)  # fmt: skip

# ---------------------------------------------------------------- roof
ROOF_RAIL, ROOF_RAILS, ROOF_POST = (3.85, 4.20), ((21.42, 0.06, 0.0), (21.09, 0.05, 0.025), (20.79, 0.05, 0.025)), 0.06  # tops, M; S
ROOF_FOOT = 20.10  # of whips and posts, in the roof deck (brief)
WHIPS = (  # u, v, tip, and whether a bracket stands under it (D)
    (3.85, 1.9, 26.8, 0), (2.2, 4.6, 24.1, 1), (2.85, -2.3, 25.1, 0), (1.3, 4.7, 25.1, 1), (0.05, 4.7, 24.2, 1),
    (-0.95, 4.7, 26.9, 1), (-2.05, 4.7, 24.1, 1), (-1.0, -3.0, 26.9, 0), (0.5, 4.7, 22.3, 0), (-1.6, 4.7, 22.4, 0),
    (-2.95, 3.85, 25.2, 1), (-2.85, -2.25, 25.2, 0), (-3.85, 0.7, 26.9, 0), (-3.3, -1.8, 26.5, 0), (-3.85, -0.7, 25.4, 0),
    (3.85, 2.9, 23.1, 0), (3.85, 1.1, 22.8, 0), (2.65, 4.15, 22.5, 0), (-3.35, 3.45, 22.3, 1), (-3.75, 3.0, 23.0, 1),
)  # fmt: skip
WHIP, WHIP_OUT = 0.06, 0.05  # brief; whips stand this far outside the rail's line, or their faces share a plane (chosen)
BRACKET, BRACKET_Z = (0.50, 0.20), (20.36, 20.56)  # D
LAMP, LAMP_SIZE = (-0.65, 4.55, 22.5), 0.5  # D
TABLE, TABLE_WIDE, TABLE_TOP, TABLE_THICK, TABLE_LEG = (0.1, 0.85), 1.1, 21.2, 0.08, 0.08  # D; legs S
BEACON_POST, BEACON_DRUM, BEACON_LENS, BEACON_Z = 0.18, 0.275, 0.25, (21.85, 21.92, 22.18, 22.25)  # half widths of drum and lens; M, S
DISH, DISH_WIDE, DISH_DEEP, DISH_CONE = (4.25, 2.5, 21.35), 0.60, 0.55, 0.35  # D; 5 cm further out, clear of the whips (chosen)
FRAME_U, FRAME_V, FRAME_TOP, FRAME_BAR, BRACE_U = (3.0, 3.75), (2.1, 2.9), 22.2, 0.08, 2.2  # D
MOUNT_Z, MOUNT_THICK = 21.25, 0.12  # a crossbar and a stub carry the dish, clear of the rails (chosen)

# ---------------------------------------------------------------- aerial mast at the west corner
MAST, MAST_WIDE, MAST_TOP, MAST_BAR, MAST_BAY = (-6.1, 6.3), 0.45, 6.0, 0.06, 0.9  # D; lattice S
ARMS, ARM_END, SIDE_ARM = (4.75, 5.65), -4.4, (-6.35, 3.2, 5.9)  # D, L
PIPES = ((-4.45, 4.7, 7.95), (-4.9, 4.7, 7.55))  # on the arms: u, foot, tip (M)
LEG_PIPE, CLIPS, CLIP = (-6.38, 3.4, 6.35), (3.7, 5.55), 0.04  # beside the mast's outer north leg (M); its two clips (chosen)

# ---------------------------------------------------------------- base building
ROOF_FALL, ROOF_FALL_WIDE, SOFFIT_RISE = 0.10, 0.80, 0.05  # brief
# The hidden end of a block's walls turns away from the runway: its north corner lies this much deeper in the shaft. Square to
# the shaft it is seen edge-on from there, and the app's anti-aliasing draws it as a pale line down the shaft's corner. The roof
# ends square, or its edge shows as a tick on the glass (chosen).
END_TURN = 0.25
PANE_Z, PANE_BAR, LEVEL_BAR = (0.80, 2.45), 0.08, 1.25  # D
EAST_PANES = ((14.8, 15.9), (15.9, 16.9), (12.45, 13.5), (13.5, 14.6), (11.3, 12.35), (7.8, 8.9), (5.85, 6.65), (6.65, 7.65))  # D
SOUTH, EAST, NORTH, WEST = range(4)
# Roof's edge in u and v, overhang on each side, the side that ends in the shaft, top, bands from the foot of the edge up,
# tone of the roof, and glass: side, from, to, low, high, piece of the sheet.
BLOCKS = {
    "east block": (
        (WALL_IN, 17.65), (-7.75, 2.45), (0.5, 0.5, 0.5, 0.0), WEST, 3.39, ((2.75, 3.20, "cream"), (3.20, 3.39, "dark")), "east roof",
        tuple((side, *pane, *PANE_Z, kind) for side, kind in ((NORTH, "blind pane"), (SOUTH, "pane")) for pane in EAST_PANES),
    ),
    "west block": (
        (-10.4, -WALL_IN), (-5.2, 4.85), (0.3, 0.0, 0.3, 0.3), EAST, 3.25, ((2.95, 3.25, "cream"),), "west roof",
        ((WEST, -3.6, -2.0, *PANE_Z, "wide pane"), (WEST, 1.6, 3.2, *PANE_Z, "wide pane")),
    ),
    "low block": (
        (-2.0, 1.5), (-7.05, -WALL_IN), (0.0, 0.0, 0.0, 0.0), NORTH, 2.67, (), "low roof",
        ((SOUTH, -1.05, -0.25, -0.60, 2.20, "door"), (SOUTH, -0.25, 0.55, -0.60, 2.20, "door")),
    ),
}  # fmt: skip
ROOF_AT = {0: 3.39, 2: 3.25, 3: 2.57}  # the roof that meets each side of the shaft, at the shaft

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
PAINTS = {
    "salmon": ("salmon_panel", "#C09684", 0.85, 1),
    "cream": ("cream_pier", "#D2C4B9", 0.85, 1),
    "cab": ("cab_glass", "#14191C", 0.10, 2),  # at the foot; CAB_HEAD at the head
    "glass": ("shaft_glass", "#33383A", 0.20, 2),
    "pale": ("pale_metal", "#C3C5C6", 0.85, 1),
    "fascia": ("fascia_grey", "#A4A8AB", 0.85, 1),  # the light one; FASCIA_DARK shades it
    "steel": ("steel", "#7F858A", 0.85, 1),
    "matt": ("matt_top", "#EBEBE8", 0.90, 1),  # TOPS shade it
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "red": ("beacon_red", "#B5645E", 0.70, 1),
    "beacon": ("beacon_light", "#C3C5C6", 0.50, 1),
    "lamp": ("obstruction_light", "#C4756F", 0.50, 1),
}
CAB_HEAD, FLOOR_BAND, DARK_GREY, BLIND = "#2A3338", "#23282D", "#7F858A", "#A9AFB4"  # brief
part_of = lambda colour, whole: textures.to_linear(textures.rgb(colour)) / textures.to_linear(textures.rgb(whole))
FASCIA_DARK = part_of(DARK_GREY, PAINTS["fascia"][1])
TOP_COLOURS = {"deck": "#C9C8C3", "east roof": "#D2CAB9", "west roof": "#EBEBE8", "low roof": "#CDA98F", "cab roof": "#EBEBE8"}  # brief
TOPS = {name: part_of(colour, PAINTS["matt"][1]) for name, colour in TOP_COLOURS.items()}
GLASS_TONES = (0.803, 0.897, 1.0)  # 1.5 L* from one to the next (brief: three tones up to 3 L* apart)
PLAIN_GLASS = GLASS_TONES[1]  # the sheet is painted lighter by this
UNDER_EAVES, SOFFIT_TONE = 0.85, 0.6  # chosen; brief
RED_LIGHT, BEACON_LIGHT = (1.0, 0.05, 0.02), (1.0, 1.0, 0.95)  # brief; linear, as the next three
CAB_LIGHT = ((0.044, 0.041, 0.038), (0.030, 0.028, 0.026))  # at the foot and at the head
STOREY_LIGHT = {"lit top": (0.55, 0.46, 0.35), "lit next": (0.40, 0.336, 0.256)}
DOOR_LIGHT, LIGHT_AT_FOOT = (0.40, 0.336, 0.256), 0.65
LIT = {"lit top": (13.4, 15.6), "lit next": (10.05, 12.75)}  # the second one in the north-east corner alone (brief)

# ---------------------------------------------------------------- images
JOINT, JOINT_WIDE, JOINT_DEEP = 0.88, 0.04, 0.004  # of the wall's colour, metres (brief), chosen
FIELD, TILE = (1.25, 2.65), (256, 512)  # one field of the panel in metres (M), and in pixels
FOOT_FIELD = 9.2  # the lowest field is stretched to the skirt, so that no joint falls below 2.85 m (chosen, as at KSJC)
SHEET, PER_METRE, GUTTER = 1024, 128, 12
# Glass, one drawing a kind: left, foot, width and height in pixels.
PANES = {
    "cab": (12, 12, 96, 340),
    "lit top": (132, 12, 64, 282),
    "lit next": (220, 12, 64, 346),
    "door": (308, 12, 102, 358),
    "pane": (434, 12, 134, 211),
    "blind pane": (434, 247, 134, 211),
    "wide pane": (592, 12, 205, 211),
    "plain": (821, 12, 64, 64),
    "band": (909, 12, 64, 64),
}

rng = np.random.default_rng(674)


# ================================================================ helpers
def eight(level):
    """The eight corners of a level of the cab, anticlockwise from above: side 0 is the long east one, side 1 the short north-east one."""
    z, a, b = level
    c = math.sqrt(2) * b - a
    return [np.array([x, y + CAB_V, z]) for x, y in ((a, -c), (a, c), (c, a), (-c, a), (-a, c), (-a, -c), (-c, -a), (c, -a))]


def on_face(k, out, s, z):
    """A point out from the shaft's axis on the way of side k (0 east, 1 north, 2 west, 3 south), s to the right of its middle from outside."""
    x, y = ((1, 0), (0, 1), (-1, 0), (0, -1))[k]
    return np.array([x * out - y * s, y * out + x * s, z], float)


def lift(outline, z):
    return [np.array([p[0], p[1], z], float) for p in outline]


def square(u, v):
    """A rectangle seen from above, anticlockwise from its south-west corner."""
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def pane_uv(name, across, up):
    """A place on one of the drawn pieces of glass, both parts from 0 to 1."""
    left, foot, wide, high = PANES[name]
    return ((left + across * wide) / SHEET, (foot + up * high) / SHEET)


def settle(solid):
    """Puts the cab's glass on its ramp, by height."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material == "cab":
            uvs = [pane_uv("cab", 0.5, (solid.points[i][2] - SILL[0]) / (HEAD[0] - SILL[0])) for i in ids]
        kept.append((ids, material, uvs, normals, shades))
    solid.triangles = kept
    return solid


def around(solid, low, high, material, first=1.0, last=1.0):
    """The band between two loops of a closed shape. first and last are its tones at the lower and at the upper loop."""
    for i in range(len(low)):
        j = (i + 1) % len(low)
        solid.face([low[i], low[j], high[j], high[i]], material, shade=[first, first, last, last])


def stack(name, rings, material, tone=ground_shade):
    """A closed shape through loops with the same number of points, all anticlockwise from above. tone is a function of the height."""
    solid = Solid(name)
    for low, high in pairwise(rings):
        around(solid, low, high, material, tone(low[0][2]), tone(high[0][2]))
    solid.face(rings[0][::-1], material, shade=tone(rings[0][0][2]))
    solid.face(rings[-1], material, shade=tone(rings[-1][0][2]))
    return solid


def hoop(name, rings, material):
    """A closed ring: the loops run round its section, up its outer side and down its inner one."""
    solid = Solid(name)
    for low, high in pairwise([*rings, rings[0]]):
        around(solid, low, high, material)
    return solid


def stick(name, place, way, thick, foot, head, material, fall=-1.0, rise=0.5):
    """An upright square bar turned to way. Its ends are cut slanting, so that no level face lies hidden in what it stands in.

    fall and rise are how much higher foot and head lie for each metre further out along way.
    """
    way = normalised(np.append(np.asarray(way, float)[:2], 0))
    out, side = way * thick / 2, np.array([-way[1], way[0], 0]) * thick / 2
    corners = [(out - side, 1), (out + side, 1), (-out + side, -1), (-out - side, -1)]
    middle = np.array([place[0], place[1], 0.0])
    ends = [[middle + d + [0, 0, z + slope * far * thick / 2] for d, far in corners] for z, slope in ((foot, fall), (head, rise))]
    return stack(name, ends, material)


def strut(name, start, end, thick, facing, material):
    """A square bar between two points, two of its sides turned to facing."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    facing = normalised(np.asarray(facing, float))
    side = normalised(np.cross(facing, end - start))
    loop = [(facing + side), (facing - side), (-facing - side), (-facing + side)]
    return chain(name, [[p + d * thick / 2 for d in loop] for p in (start, end)], material)


def lathe(name, centre, way, profile, materials, sides):
    """A closed round shape turned about a line. profile holds radius and distance along way, from the back to the front."""
    solid, way = Solid(name), normalised(np.asarray(way, float))
    one = normalised(np.cross(way, (0, 1, 0) if abs(way[1]) < 0.9 else (1, 0, 0)))
    turns = [math.cos(a) * one + math.sin(a) * np.cross(way, one) for a in 2 * np.pi * np.arange(sides) / sides]
    rings = [[centre + way * along + radius * t for t in turns] for radius, along in profile]
    for (low, high), (r0, h0), (r1, h1), material in zip(pairwise(rings), profile, profile[1:], materials, strict=False):
        bent = [normalised(t * (h1 - h0) - way * (r1 - r0)) for t in turns]
        for i in range(sides):
            j = (i + 1) % sides
            solid.face([low[i], low[j], high[j], high[i]], material, None, [bent[i], bent[j], bent[j], bent[i]])
    if profile[0][0] > 0:
        solid.face(rings[0][::-1], materials[0])
    if profile[-1][0] > 0:
        solid.face(rings[-1], materials[-1])
    return solid


def side_of(place):
    """The side of the cab's rail that a place on the roof belongs to: the way out, the way along, and the way along to the place."""
    rel = np.array([place[0], place[1] - CAB_V])
    ways = [np.array([math.cos(a), math.sin(a)]) for a in np.pi / 4 * np.arange(8)]
    reach = [rel @ way - ROOF_RAIL[i % 2] for i, way in enumerate(ways)]
    n = int(np.argmax(reach))
    along = np.array([-ways[n][1], ways[n][0]])
    return n, ways[n], along, float(rel @ along)


# ================================================================ shaft and cab
def touch_tone(k, z):
    """The darkening of a wall at the ground, and just over the roof that meets side k."""
    roof = ROOF_AT.get(k)
    if roof is None or z < roof - 1e-6:
        return ground_shade(z)
    return ground_shade(z) * (TOUCH + (1 - TOUCH) * min((z - roof) / TOUCH_FADE, 1))


def touch_rows(k):
    return (ROOF_AT[k], ROOF_AT[k] + TOUCH_FADE) if k in ROOF_AT else ()


def field_uv(s, z, middle_s, middle_z):
    """A place in the tile for a point of the panel, by the field its cell lies in. The outer fields start without a joint."""
    left = max((c for c in UPRIGHTS if c < middle_s), default=None)
    across = (s - left) / FIELD[0] if left is not None else 1 + (s - UPRIGHTS[0]) / FIELD[0]
    foot = max((j for j in JOINTS if j < middle_z), default=None)
    up = (z - foot) / FIELD[1] if foot is not None else 1 + (z - JOINTS[0]) / FOOT_FIELD
    return across, up


def panel_grid(k):
    """Where the salmon panel of a side is cut: along it, and in height."""
    vents = VENTS.get(k, ())
    across = {-PIER[0], PIER[0], *UPRIGHTS, *(s + e * w / 2 for s, _, w, *_ in vents for e in (-1, 1))}
    up = {SKIRT, *GROUND_ROWS, *JOINTS, *touch_rows(k), GLASS_TOP, DECK, *(z + e * h / 2 for _, z, _, h, *_ in vents for e in (-1, 1))}
    return sorted(across), sorted(up)


def build_panel(solid, k):
    """The salmon panel of one side, with its joints and vents."""
    columns, rows = panel_grid(k)
    for low, high in pairwise(rows):
        for west, east in pairwise(columns):
            places = [(west, low), (east, low), (east, high), (west, high)]
            corner, tones = [on_face(k, SHAFT, *p) for p in places], [touch_tone(k, z) for _, z in places]
            s, z = (west + east) / 2, (low + high) / 2
            vent = next((v for v in VENTS.get(k, ()) if abs(s - v[0]) < v[2] / 2 and abs(z - v[1]) < v[3] / 2), None)
            uvs = [field_uv(*p, s, z) for p in places]
            if vent:
                solid.face(corner, vent[4], uvs if vent[4] == "salmon" else None, None, [vent[5] * t for t in tones])
            else:
                solid.face(corner, "salmon", uvs, None, tones)


GLASS_ROWS = sorted({SKIRT, *GROUND_ROWS, GLASS_LINE, *(z for band in BANDS for z in band), DECK})


def build_corner_glass(solid, k, way):
    """Glass, floor bands and wall beside one end of a side. way is 1 for the right end seen from outside."""
    columns = [way * s for s in (PIER[1], *GLASS_BARS, SHAFT)]
    north_east = (k, way) in ((0, 1), (1, -1))
    for n, pair in enumerate(pairwise(columns)):
        west, east = sorted(pair)
        for row, (low, high) in enumerate(pairwise(GLASS_ROWS), -1):
            places = [(west, low), (east, low), (east, high), (west, high)]
            corner = [on_face(k, SHAFT, *p) for p in places]
            if high <= GLASS_LINE or low >= GLASS_TOP:
                solid.face(corner, "salmon" if low < GLASS_FOOT else "pale", shade=[ground_shade(z) for _, z in places])
                continue
            if any(foot <= low and high <= head for foot, head in BANDS):
                solid.face(corner, "glass", [pane_uv("band", 0.5, 0.5)] * 4)
                continue
            lit = next((name for name, storey in LIT.items() if storey == (low, high) and (name == "lit top" or north_east)), None)
            uvs = [pane_uv(lit or "plain", 0.5, (z - low) / (high - low)) for _, z in places]
            solid.face(corner, "glass", uvs, None, GLASS_TONES[(n + 2 * row + 2 * k + (way > 0)) % 3])


def build_side(solid, k):
    """One side of the shaft. Behind each pier a hidden strip joins the rows of the panel to those of the glass."""
    _, rows = panel_grid(k)
    build_panel(solid, k)
    for way in (-1, 1):
        build_corner_glass(solid, k, way)
        inner, outer = ([on_face(k, SHAFT, way * s, z) for z in line] for s, line in ((PIER[0], rows), (PIER[1], GLASS_ROWS)))
        solid.strip(inner, outer, "salmon", on_face(k, 1, 0, 0), shade=lambda p: ground_shade(p[2]))


def side_line(k):
    """Every place where a side is cut along its foot and its head, from its left corner to just before its right one."""
    ends = (PIER[1], *GLASS_BARS, SHAFT)
    return sorted({*panel_grid(k)[0], *ends, *(-s for s in ends)})[:-1]


def build_shell():
    """Shaft, deck with its boxes, cab, kerb and roof deck: one closed shape, with nothing across it inside."""
    solid = Solid("tower")
    for k in range(4):
        build_side(solid, k)
    outline = [on_face(k, SHAFT, s, 0) for k in range(4) for s in side_line(k)]
    solid.flat(outline, lambda x, y: SKIRT, "salmon", up=False, shade=lambda p: ground_shade(SKIRT))
    holes = [eight(WALL_FOOT), *(square(u, v) for u, v, *_ in DECK_BOXES)]
    foot = {tuple(np.round(p[:2], 4)) for p in holes[0]}
    deck_tone = lambda p: TOPS["deck"] * (0.88 if tuple(np.round(p[:2], 4)) in foot else 1.0)
    solid.flat(outline, lambda x, y: DECK, "matt", holes=holes, shade=deck_tone)
    for u, v, top, material, tone in DECK_BOXES:
        rings = [lift(square(u, v), z) for z in (DECK, top)]
        around(solid, *rings, material, 0.85 * tone, tone)
        solid.face(rings[1], material, shade=tone)
    build_cab(solid)
    return solid


def build_cab(solid):
    """Wall, sill strip, glass, soffit, fascia in two greys, kerb and roof deck. Wall and glass share their points at the sill."""
    level = lambda z, ab: eight((z, *ab))
    around(solid, eight(WALL_FOOT), eight(SILL_STRIP), "salmon", 0.85, 1.0)
    around(solid, eight(SILL_STRIP), eight(SILL), "pale")
    around(solid, eight(SILL), eight(HEAD), "cab")
    around(solid, eight(HEAD), eight(FASCIA_FOOT), "fascia", FASCIA_DARK * 0.8, FASCIA_DARK * 0.8)
    around(solid, eight(FASCIA_FOOT), eight(FASCIA_MIDDLE), "fascia", FASCIA_DARK, FASCIA_DARK)
    around(solid, eight(FASCIA_MIDDLE), eight(FASCIA), "fascia")
    kerb = [level(z, ab) for z, ab in ((FASCIA[0], KERB_OUT), (KERB_TOP, KERB_OUT), (KERB_TOP, KERB_IN), (FASCIA[0], KERB_IN))]
    for low, high in pairwise([eight(FASCIA), *kerb]):
        around(solid, low, high, "fascia")
    white = TOPS["cab roof"]
    around(solid, level(FASCIA[0], KERB_IN), eight(ROOF_LOW), "matt", white * 0.88, white)
    low = eight(ROOF_LOW)
    for i in range(8):
        solid.face([low[i], low[(i + 1) % 8], np.array([0, CAB_V, ROOF_MIDDLE])], "matt", shade=[white] * 3)


def build_piers():
    """Two piers a side. Over the deck each is a fin; under it, it ends just inside the wall, and its hidden underside slants."""
    made = []
    for k in range(4):
        tone = lambda z, k=k: touch_tone(k, z)
        rows = sorted({PIER_FOOT, *GROUND_ROWS, *touch_rows(k)})
        inner = [(z, BAR_IN) for z in rows] + [(DECK - 0.05 - PIER_SLANT, BAR_IN), (DECK - 0.05, PIER_IN), (PIER_TOP, PIER_IN)]
        for way in (-1, 1):
            left, right = sorted((way * PIER[0], way * PIER[1]))
            loop = lambda z, back, k=k, left=left, right=right: [
                on_face(k, PIER_OUT, left, z), on_face(k, PIER_OUT, right, z), on_face(k, back, right, z), on_face(k, back, left, z),
            ]  # fmt: skip
            made.append(stack("pier", [loop(z, back) for z, back in inner], "cream", tone))
    return made


def build_glass_bars():
    """The pale uprights on the corner glass: two beside each pier and one box round each corner."""
    made, out = [], SHAFT + BAR_PROUD
    for k in range(4):
        for s in (way * c for c in GLASS_BARS for way in (-1, 1)):
            left, right = s - GLASS_BAR / 2, s + GLASS_BAR / 2
            loop = [(out, left), (out, right), (BAR_IN, right), (BAR_IN, left)]
            drop = [BAR_SLOPE * (out - a) for a, _ in loop]
            ends = [[on_face(k, a, b, z - turn * d) for (a, b), d in zip(loop, drop)] for z, turn in ((GLASS_FOOT, -1), (BAR_TOP, 1))]
            made.append(stack("glass bar", ends, "pale"))
        loop = [(out - CORNER_BAR, out - CORNER_BAR), (out, out - CORNER_BAR), (out, out), (out - CORNER_BAR, out)]
        drop = [BAR_SLOPE / 2 * (2 * out - a - b) for a, b in loop]
        ends = [[on_face(k, a, b, z - turn * d) for (a, b), d in zip(loop, drop)] for z, turn in ((GLASS_FOOT, -1), (BAR_TOP, 1))]
        made.append(stack("corner bar", ends, "pale"))
    return made


# ================================================================ window bars and ceiling
def bar_lines():
    """The twelve lines on the glass that carry a bar: foot, head and width."""
    sill, head = eight(SILL), eight(HEAD)
    lines = [(low, high, POST_WIDE) for low, high in zip(sill, head)]
    return lines + [((sill[i] + sill[i + 1]) / 2, (head[i] + head[i + 1]) / 2, MIDDLE_WIDE) for i in (0, 2, 4, 6)]


def for_the_eye(low, high):
    """A function of a distance from the cab's axis and a height: the point there that the eye sees on the line from low to high."""
    normal = np.cross(low - EYE, high - EYE)
    flat, lean = math.atan2(normal[1], normal[0]), np.linalg.norm(normal[:2])
    near = normalised(low - EYE)

    def point(reach, z):
        off = math.acos(np.clip(-normal[2] * (z - EYE[2]) / (reach * lean), -1, 1))
        found = [EYE * [1, 1, 0] + [reach * math.cos(flat + s * off), reach * math.sin(flat + s * off), z] for s in (-1, 1)]
        return max(found, key=lambda p: (p - EYE)[:2] @ near[:2])

    return point


def reach_of(p):
    """How far a point lies from the cab's axis, seen from above."""
    return float(np.hypot(p[0], p[1] - CAB_V))


def bar(low, high, wide, cuts, outer=(BAR_DEEP, 0.0)):
    """A closed bar between two points, turned to the cab's axis. Its inner face has one level normal.

    wide is its width at both ends. cuts are how much higher its foot and its head end on the inner side. outer is how far its
    outer face lies behind the inner one, and how much each edge of it draws in, which the eye cannot see.
    """
    solid = Solid("window bar")
    way = normalised(((low + high) / 2 - EYE) * [1, 1, 0])
    side, line = np.array([-way[1], way[0], 0]), (high - low) / (high[2] - low[2])
    rings = []
    for p, w, cut in zip((low, high), wide, cuts):
        near, half, back = p - way * BAR_DEEP / 2, side * w / 2, side * (w / 2 - outer[1])
        far = near + way * outer[0]
        rings.append([far - back, far + back, near + half + line * cut, near - half + line * cut])
    for i in range(4):
        j = (i + 1) % 4
        solid.face([rings[0][i], rings[0][j], rings[1][j], rings[1][i]], "pale", None, [-way] * 4 if i == 2 else None)
    solid.face(rings[0][::-1], "pale")
    solid.face(rings[1], "pale")
    return solid


def under_reach(point, wide):
    """How far from the axis the bar behind the cab wall can stand with its outer corners clear of the wall."""
    reach = 4.0
    while True:
        clear = True
        for z in (UNDER_FOOT, UNDER_TOP):
            p = point(reach, z)
            way = normalised((p - EYE) * [1, 1, 0])
            side = np.array([-way[1], way[0], 0]) * wide / 2
            x, y = np.abs(np.array([p + side, p - side])[:, :2] - EYE[:2]).T
            clear &= max(x.max(), y.max()) <= SILL[1] - UNDER_CLEAR and (x + y).max() / math.sqrt(2) <= SILL[2] - UNDER_CLEAR
        if clear:
            return reach - BAR_DEEP / 2
        reach -= 0.005


def build_bars():
    """For each line a bar on the glass, one over it to the ceiling and one under it, behind the cab wall, to the deck."""
    made = []
    for low, high, wide in bar_lines():
        point, way = for_the_eye(low, high), normalised((low - EYE) * [1, 1, 0])
        in_glass = way * (STAND_OUT - BAR_DEEP / 2)
        made.append(bar(low + in_glass, high + in_glass, (wide, wide), (-BAR_CUT, BAR_CUT)))
        inner = lambda p: reach_of(p) + STAND_OUT - BAR_DEEP
        start = high + (low - high) * OVER_START / (high[2] - low[2])
        first = point(reach_of(start) - OVER_BEHIND, start[2])
        turn = np.abs(normalised((high - EYE) * [1, 1, 0]))
        edge = min(CEILING[1] / turn.max(), CEILING[2] / (turn.sum() / math.sqrt(2)))
        last = point(edge - OVER_PAST, CEILING[0] + OVER_INTO)
        same = wide / inner(start)  # a width that looks the same to the eye, for each metre of distance
        made.append(bar(first, last, [same * (reach_of(p) - BAR_DEEP / 2) for p in (first, last)], (-OVER_CUT, 0.0), (BAR_DEEP, BAR_TAPER)))
        under = under_reach(point, wide)
        narrow = wide / inner(low) * (under - BAR_DEEP / 2)
        wedge = (UNDER_DEEP, (narrow - UNDER_OUTER) / 2)
        made.append(bar(point(under, UNDER_FOOT), point(under, UNDER_TOP), (narrow, narrow), (0.03, 0.06), wedge))
    return made


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the fascia all round."""
    rings = [eight(level) for level in (CEILING_POINT, CEILING_FOLD, CEILING, (CEILING_TOP, *CEILING[1:]))]
    return stack("ceiling", rings, "dark")


# ================================================================ deck rails and roof
def rail(path, top):
    """A square rail along a line seen from above."""
    half = RAIL_THICK / 2
    section = [(-half, top - RAIL_THICK), (half, top - RAIL_THICK), (half, top), (-half, top)]
    return carry("rail", [p[:2] for p in path], [section] * len(path), "pale", spots={})


def build_deck_rails():
    """The rail round the deck, cut at every pier, and its posts."""
    made = []
    for k in range(4):
        after = (k + 1) % 4
        for top in (RAIL_TOP, RAIL_LOW):
            out, inside = RAIL, PIER[0] + RAIL_INTO
            made.append(rail([on_face(k, out, -inside, 0), on_face(k, out, inside, 0)], top))
            start, end = on_face(k, out, PIER[1] - RAIL_INTO, 0), on_face(after, out, RAIL_INTO - PIER[1], 0)
            made.append(rail([start, on_face(k, out, out, 0), end], top))
        for s in (*(way * c for c in RAIL_POSTS for way in (-1, 1)), RAIL + POST_OUT):
            place = on_face(k, RAIL + POST_OUT, s, 0)
            made.append(stick("rail post", place, on_face(k, 1, 0, 0), RAIL_THICK, DECK - 0.06, RAIL_TOP - 0.02, "pale"))
    return made


def build_roof_rail():
    """Three rails over the kerb, and a post on each corner and in the middle of each side."""
    made = []
    for top, thick, back in ROOF_RAILS:
        half = thick / 2
        rings = [eight((z, *(r + d - back for r in ROOF_RAIL))) for d, z in ((half, top - thick), (half, top), (-half, top), (-half, top - thick))]
        made.append(hoop("roof rail", rings, "steel"))
    corner = eight((0, *ROOF_RAIL))
    for place in [*corner, *((corner[i] + corner[(i + 1) % 8]) / 2 for i in range(8))]:
        head = ROOF_RAILS[0][0] - 0.03
        made.append(stick("roof post", place, place - EYE, ROOF_POST, ROOF_FOOT, head, "steel"))
    return made


def build_whips():
    """The crown of whips on the rail's line, and the brackets on the kerb that carry some of them."""
    made = []
    for u, v, tip, bracket in WHIPS:
        n, out, along, reach = side_of((u, v))
        place = EYE[:2] + out * (ROOF_RAIL[n % 2] + WHIP_OUT) + along * reach
        made.append(stick("whip", place, out, WHIP, ROOF_FOOT, tip, "steel", rise=0))
        if bracket:
            wide, deep = BRACKET
            a, b = KERB_OUT
            half = math.sqrt(2) * b - a if n % 2 == 0 else math.sqrt(2) * a - b
            middle = EYE[:2] + out * (KERB_OUT[n % 2] - 0.05) + along * np.clip(reach, wide / 2 - half, half - wide / 2)
            loop = [middle + out * i * deep / 2 + along * j * wide / 2 for i, j in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
            made.append(stack("bracket", [lift(loop, z) for z in BRACKET_Z], "fascia"))
    return made


def build_lights():
    """The red lamp on its post, and the beacon on its table."""
    x, y, z = LAMP
    made = [ball("lamp", LAMP, LAMP_SIZE / 2, "lamp", around=16, rows=8)]
    made.append(stick("lamp post", (x, y), (0, 1), 0.06, 20.08, z - LAMP_SIZE / 2 + 0.05, "steel"))
    (x, y), half = TABLE, TABLE_WIDE / 2
    low = TABLE_TOP - TABLE_THICK
    made.append(box("beacon table", (x - half, x + half), (y - half, y + half), low, TABLE_TOP, "steel"))
    leg = half - TABLE_LEG / 2 - 0.03
    made += [stick("table leg", (x + i * leg, y + j * leg), (i, 0), TABLE_LEG, 19.94, TABLE_TOP - 0.04, "steel") for i in (-1, 1) for j in (-1, 1)]
    foot, lens, above, top = BEACON_Z
    made.append(stick("beacon post", (x, y), (1, 0), BEACON_POST, TABLE_TOP - 0.04, foot + 0.035, "red", 0.2, 0.2))
    profile = [(BEACON_DRUM, foot), (BEACON_DRUM, lens), (BEACON_LENS, lens), (BEACON_LENS, above), (BEACON_DRUM, above), (BEACON_DRUM, top)]
    made.append(lathe("beacon", np.array([x, y, 0]), (0, 0, 1), profile, ("red", "red", "beacon", "red", "red"), 16))
    return made


def build_dish():
    """The round dish outside the rail, its frame on the roof deck, and the mount between them."""
    u, v, _ = DISH
    back = -DISH_DEEP / 2
    profile = [(DISH_WIDE, back), (DISH_WIDE, -back), (0, -back + DISH_CONE)]
    made = [lathe("dish", np.array(DISH), (1, 0, 0), profile, ("pale", "pale"), 24)]
    half, middle = FRAME_BAR / 2, FRAME_TOP - FRAME_BAR / 2
    made += [stick("dish frame", (x, y), (1, 0), FRAME_BAR, 19.96, middle, "steel") for x in FRAME_U for y in FRAME_V]
    grown = lambda d: square((FRAME_U[0] - d, FRAME_U[1] + d), (FRAME_V[0] - d, FRAME_V[1] + d))
    low, wide = FRAME_TOP - FRAME_BAR, half + 0.02  # it wraps the uprights' heads, or their faces share a plane
    made.append(hoop("dish frame top", [lift(grown(d), h) for d, h in ((wide, low), (wide, FRAME_TOP), (-wide, FRAME_TOP), (-wide, low))], "steel"))
    made.append(strut("brace", (FRAME_U[0], v, middle), (BRACE_U, v, 19.97), FRAME_BAR, (0, 1, 0), "steel"))
    made.append(strut("crossbar", (FRAME_U[1], FRAME_V[0] + 0.03, MOUNT_Z), (FRAME_U[1], FRAME_V[1] - 0.03, MOUNT_Z), FRAME_BAR, (1, 0, 0), "steel"))
    made.append(strut("dish mount", (FRAME_U[1], v, MOUNT_Z), (u + back + 0.02, v, MOUNT_Z), MOUNT_THICK, (0, 0, 1), "steel"))
    return made


def build_mast():
    """The lattice mast at the west corner, its arms, and the pipes on them."""
    (x, y), t = MAST, MAST_BAR
    leg = MAST_WIDE / 2 - t / 2
    legs = [(x + i * leg, y + j * leg) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    made = [box("mast leg", (a - t / 2, a + t / 2), (b - t / 2, b + t / 2), SKIRT, MAST_TOP, "steel") for a, b in legs]
    rows = [*np.arange(0, MAST_TOP - 0.3, MAST_BAY), MAST_TOP - t]
    # Rings and diagonals lie 2 and 4 cm further in than the legs, or their faces share a plane.
    for z in rows[1:]:
        ring = lambda d: square((x - leg - d + 0.02, x + leg + d - 0.02), (y - leg - d + 0.02, y + leg + d - 0.02))
        section = ((t / 2, -t / 2), (t / 2, t / 2), (-t / 2, t / 2), (-t / 2, -t / 2))
        made.append(hoop("mast ring", [lift(ring(d), z + h) for d, h in section], "steel"))
    for side in range(4):
        one, two = np.array(legs[side]), np.array(legs[(side + 1) % 4])
        inward = normalised(np.array(MAST) - (one + two) / 2) * 0.04
        for n, (low, high) in enumerate(pairwise(rows)):
            a, b = (one, two) if (n + side) % 2 else (two, one)
            made.append(strut("mast diagonal", [*(a + inward), low], [*(b + inward), high], t, [*inward, 0], "steel"))
    for z in ARMS:  # each arm starts from a crossbar between the two legs on its side
        near = x + leg - 0.02
        made.append(strut("arm's crossbar", (near, y - leg, z), (near, y + leg, z), t, (1, 0, 0), "steel"))
        made.append(strut("arm", (near, y, z + 0.02), (ARM_END, y, z + 0.02), t, (0, 0, 1), "steel"))
    made.append(strut("side arm", (x, y - leg, SIDE_ARM[2]), SIDE_ARM, t, (0, 0, 1), "steel"))
    # Two pipes are fixed to the outer face of the arms, the third by two clips to the outer north leg.
    made += [stick("pipe", (u, y + t - 0.01), (0, 1), t, foot, top, "pale", 0, 0) for u, foot, top in PIPES]
    (u, foot, top), v = LEG_PIPE, y + leg
    made.append(stick("pipe", (u, v), (0, 1), t, foot, top, "pale", 0, 0))
    made += [strut("pipe's clip", (u, v, z), (x - leg, v, z), CLIP, (0, 1, 1), "steel") for z in CLIPS]
    return made


def build_window_unit():
    """The air conditioner in the wall: a pale box whose outer face is a frame round a dark grille."""
    (west, east), (back, front), (low, high) = WINDOW_UNIT
    turn = lambda d: ((west + d, low + d), (west + d, high - d), (east - d, high - d), (east - d, low + d))
    loop = lambda v, d: [np.array([u, v, z], float) for u, z in turn(d)]
    solid, rings = Solid("window unit"), [loop(back, 0), loop(front, 0), loop(front, UNIT_FRAME)]
    for one, two in pairwise(rings):
        around(solid, one, two, "pale")
    solid.face(rings[0][::-1], "pale")
    solid.face(rings[-1], "steel", shade=GRILLE)
    return solid


# ================================================================ base building
def build_block(name):
    """A block of the base building: walls with their glass, soffit, roof edge in bands, and a roof that falls a little behind its edge.

    A block without bands has no overhang, and its roof is one plane that falls to the shaft.
    """
    u, v, over, joined, top, bands, roof, panes = BLOCKS[name]
    solid, edge = Solid(name), [np.array(p, float) for p in square(u, v)]
    ways = [np.array(w, float) for w in ((0, 1), (-1, 0), (0, -1), (1, 0))]  # inward from each side
    moved = lambda depth: [p + ways[i - 1] * depth[i - 1] + ways[i] * depth[i] for i, p in enumerate(edge)]
    wall, inner = moved(over), moved([0 if i == joined else ROOF_FALL_WIDE for i in range(4)])
    if joined in (EAST, WEST):
        for i in (joined, (joined + 1) % 4):
            wall[i] = wall[i] - ways[joined] * END_TURN * (wall[i][1] - v[0]) / (v[1] - v[0])
    foot = bands[0][0] if bands else top
    flush = {joined: joined - 1, (joined + 1) % 4: (joined + 1) % 4}  # corners at the shaft, and the other side that meets there
    rise = lambda i: foot + (SOFFIT_RISE if over[flush.get(i, i)] else 0)
    up = lambda p, z: np.append(p, z)
    crest = [up(p, top - (0 if bands or i not in flush else ROOF_FALL)) for i, p in enumerate(edge)]
    fall = [up(p, top - ROOF_FALL) for p in inner] if bands else crest
    ring, rows = [], sorted({BLOCK_FOOT, *GROUND_ROWS, *(z for pane in panes for z in pane[3:5])})
    for i in range(4):
        j = (i + 1) % 4
        rim = [crest[i], *((fall[i], fall[j]) if i == joined else ()), crest[j]]
        eave = [up(wall[i], rise(i)), up(wall[j], rise(j))] if bands else rim
        ring += build_wall(solid, i, (wall[i], wall[j]), eave, rows, [p[1:] for p in panes if p[0] == i])
        for n, (low, high, material) in enumerate(bands):
            lower, upper = ([up(edge[i], z), up(edge[j], z)] for z in (low, high))
            if n == 0 and i == joined:
                lower[1:1] = eave
            solid.strip(lower, rim if n == len(bands) - 1 else upper, material, [*-ways[i], 0])
        if bands and i != joined:
            solid.strip([up(edge[i], foot), up(edge[j], foot)], eave, "cream", (0, 0, -1), shade=lambda p: SOFFIT_TONE)
        if i != joined:
            solid.strip([crest[i], crest[j]], [fall[i], fall[j]], "matt", (0, 0, 1), shade=lambda p: TOPS[roof])
    solid.face(fall, "matt", shade=[TOPS[roof]] * 4)
    solid.flat(ring, lambda x, y: BLOCK_FOOT, "salmon", up=False, shade=lambda p: ground_shade(SKIRT))
    return solid


def build_wall(solid, side, ends, eave, rows, panes):
    """One wall from the skirt to its eave, with panes as flush cells. Returns the places where it is cut, without its last corner.

    rows are the heights where every wall of the block is cut, so that the walls meet at its corners.
    """
    start, end = ends
    axis = side % 2  # south and north walls run along u, east and west ones along v
    out = normalised([end[1] - start[1], start[0] - end[0], 0])
    cuts = sorted({start[axis], end[axis], *(c for pane in panes for c in pane[:2])}, reverse=bool(start[axis] > end[axis]))
    line = [start + (end - start) * (c - start[axis]) / (end[axis] - start[axis]) for c in cuts]
    for low, high in pairwise(rows):
        for p, q in pairwise(line):
            corner = [np.append(p, low), np.append(q, low), np.append(q, high), np.append(p, high)]
            at, z = (p[axis] + q[axis]) / 2, (low + high) / 2
            pane = next((w for w in panes if w[0] < at < w[1] and w[2] < z < w[3]), None)
            if pane:
                uvs = [pane_uv(pane[4], a, (c[2] - pane[2]) / (pane[3] - pane[2])) for a, c in zip((0, 1, 1, 0), corner)]
                solid.face(corner, "glass", uvs, None, PLAIN_GLASS)
            else:
                solid.face(corner, "salmon", shade=[ground_shade(c[2]) for c in corner])
    head = min(p[2] for p in eave) - 0.02
    tone = lambda p: ground_shade(p[2]) * (UNDER_EAVES if p[2] > head and len(eave) == 2 else 1.0)
    solid.strip([np.append(p, rows[-1]) for p in line], eave, "salmon", out, shade=tone)
    return line[:-1]


# ================================================================ images and materials
def soft_noise(shape, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways. Its patches are about reach pixels across."""
    down, across = (np.fft.fftfreq(size) * size for size in shape)
    fall = np.exp(-(((down[:, None] / shape[0]) ** 2 + (across[None, :] / shape[1]) ** 2) * reach**2) / 2)
    fall[(np.abs(down) < 2)[:, None] & (np.abs(across) < 2)[None, :]] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal(shape)) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def draw_tile():
    """One field of the salmon panel, with a level joint along its foot and an upright one along its left edge: colour and relief."""
    wide, high = TILE
    lines = []
    for size, metres in ((wide, FIELD[0]), (high, FIELD[1])):
        thick = JOINT_WIDE * size / metres
        lines.append(textures.line(size, thick / 2 + 0.5, thick / 2 - 1, 1.5))  # wholly inside the field that carries it
    joint = np.maximum(lines[0][None, :], lines[1][:, None])
    face = textures.to_linear(textures.rgb(PAINTS["salmon"][1]))
    colour = textures.to_srgb(face * (1 + 0.012 * soft_noise((high, wide), 60)[:, :, None]))
    return textures.blend(colour, textures.to_srgb(face) * JOINT, joint), textures.normal_map(-JOINT_DEEP * joint, *FIELD)


def framed(wide, high, level):
    """Where a pane's pale frame covers it: half a bar all round, and a level bar at a part of its height."""
    half = PANE_BAR / 2 * PER_METRE
    x, y = np.arange(wide) + 0.5, np.arange(high) + 0.5
    edge = lambda at, size: np.minimum(at, size - at) < half
    crossed = edge(y, high) | (np.abs(y - level * high) < half if level else False)
    return edge(x, wide)[None, :] | crossed[:, None]


def draw_sheet():
    """The sheet of glass: colour, and light at night. Each piece's edge colour runs on into the gutter."""
    glass = textures.to_srgb(textures.to_linear(textures.rgb(PAINTS["glass"][1])) / PLAIN_GLASS)
    pale = textures.to_srgb(textures.to_linear(textures.rgb(PAINTS["pale"][1])) / PLAIN_GLASS)
    colour, glow = textures.blank(SHEET, SHEET, glass), np.zeros((SHEET, SHEET, 3))
    level = (LEVEL_BAR - PANE_Z[0]) / (PANE_Z[1] - PANE_Z[0])
    for name, (left, foot, wide, high) in PANES.items():
        up = np.linspace(0, 1, high)[:, None, None] * np.ones((1, wide, 1))
        face, light = textures.blank(wide, high, glass), np.zeros((high, wide, 3))
        if name == "cab":
            face = textures.rgb(PAINTS["cab"][1]) * (1 - up) + textures.rgb(CAB_HEAD) * up
            light = np.array(CAB_LIGHT[0]) * (1 - up) + np.array(CAB_LIGHT[1]) * up
        if name in STOREY_LIGHT:
            light = np.array(STOREY_LIGHT[name]) * (LIGHT_AT_FOOT + (1 - LIGHT_AT_FOOT) * up)
        if name == "band":
            face[:] = textures.rgb(FLOOR_BAND)
        if name == "door":
            light[:] = DOOR_LIGHT
        if name == "blind pane":
            face[:] = textures.to_srgb(textures.to_linear(textures.rgb(BLIND)) / PLAIN_GLASS)
        if name in ("door", "pane", "wide pane", "blind pane"):
            frame = framed(wide, high, None if name == "door" else level)
            face[frame], light[frame] = np.minimum(pale, 1), 0
        spot = (slice(foot - GUTTER, foot + high + GUTTER), slice(left - GUTTER, left + wide + GUTTER))
        for sheet, drawn in ((colour, face), (glow, light)):
            sheet[spot] = np.pad(drawn, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")
    return colour, textures.to_srgb(glow)


def make_materials():
    """The tile is the salmon's alone, and the two kinds of glass read the sheet. The rest are one colour each."""
    tile = {kind: textures.image(f"tile_{kind}", pixels, data=kind == "normal") for kind, pixels in zip(("base", "normal"), draw_tile())}
    sheet = {kind: textures.image(f"sheet_{kind}", pixels) for kind, pixels in zip(("base", "glow_image"), draw_sheet())}
    own = {"salmon": tile, "cab": sheet, "glass": sheet, "lamp": {"glow": RED_LIGHT}, "beacon": {"glow": BEACON_LIGHT}}
    made = {}
    for key, (name, colour, rough, shine) in PAINTS.items():
        looks = own.get(key, {})
        made[key] = textures.material(name, "#FFFFFF" if "base" in looks else colour, rough, reflection=shine, **looks)
    return made


def build():
    solids = [build_shell(), *build_piers(), *build_glass_bars(), *build_bars(), build_ceiling(), *build_deck_rails(), *build_roof_rail()]
    solids += [*build_whips(), *build_lights(), *build_dish(), *build_mast(), build_window_unit()]
    solids += [build_block(name) for name in BLOCKS]
    return to_object("kmry tower", [settle(solid) for solid in solids], make_materials())


# ================================================================ measures
class Parts:
    """The finished model with what the measures keep asking for: its shapes by material, and which triangles are window bars."""

    def __init__(self, model):
        self.model = model
        self.probe, self.look = measure.Probe(self.model), measure.Look(self.model)
        self.shapes = []
        self.bars = np.zeros(len(self.model.corners), bool)
        for part in measure.shells(self.model):
            points = self.model.corners[part["triangles"]].reshape(-1, 3)
            name = self.model.materials[self.model.material[part["triangles"][0]]]["name"]
            self.shapes.append((name, points, part["triangles"]))
            if name == "pale_metal" and reach_of(points.mean(0)) < 4.1 and points[:, 2].min() > 16 and points[:, 2].max() < 20:
                self.bars[part["triangles"]] = True

    def hit(self, start, way, reach=1000.0):
        return self.probe.hit(start, way, reach)

    def from_side(self, k, s, z, out=5.4):
        """What a level ray meets that comes at side k of the shaft from close outside."""
        return self.hit(on_face(k, out, s, z), -on_face(k, 1, 0, 0))

    def out_at(self, k, s, z, out=5.4):
        return float(self.from_side(k, s, z, out)[0] @ on_face(k, 1, 0, 0))

    def down(self, x, y, start=90):
        return float(self.hit((x, y, start), (0, 0, -1))[0][2])

    def cab_out(self, turn, z, side=0.0, start=5.2):
        """How far from its axis the cab stands at a height, on the way turn (degrees from +X), side metres left of the middle."""
        way = np.array([math.cos(math.radians(turn)), math.sin(math.radians(turn)), 0])
        from_place = EYE * [1, 1, 0] + way * start + np.array([-way[1], way[0], 0]) * side + [0, 0, z]
        found = self.hit(from_place, -way)
        return float((found[0] - EYE) @ way), found[1]


def measure_box(report, parts):
    points = parts.model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    for name, value, target in (
        ("bounding box, u from", low[0], -10.4), ("bounding box, u to", high[0], 17.65),
        ("bounding box, v from", low[1], -7.75), ("bounding box, v to", high[1], 6.55),
        ("bounding box, lowest", low[2], -3.0), ("bounding box, highest", high[2], 26.9),
    ):  # fmt: skip
        report.size(name, value, target)


def measure_shaft(report, parts):
    widths = [parts.out_at(k, s, z) + parts.out_at(k + 2, -s, z) for k in (0, 1) for s in (-3.7, 3.7) for z in (8, 15)]
    for name, value in zip(("8 m", "15 m") * 4, widths):
        report.size(f"shaft at {name}, on the corner glass", value, 10.26)
    report.at_most("shaft, spread of its widths at 8 and 15 m", max(widths) - min(widths), 0.01)
    for z in (1, 8, 15):
        report.size(f"north face at {z} m", parts.out_at(1, 0.5, z), 5.13)
    piers = [q for name, q, _ in parts.shapes if name == "cream_pier" and q[:, 2].max() > 17]
    report.near("piers", len(piers), 8, 0)
    report.near("piers, farthest top from 17.23 m", max(abs(q[:, 2].max() - PIER_TOP) for q in piers), 0, 0.10)
    report.near("piers, farthest outer face from 5.48 m", max(abs(np.abs(q[:, :2]).max() - PIER_OUT) for q in piers), 0, 0.10)
    fins = [q[q[:, 2] > PIER_TOP - 0.01] for q in piers]
    long_way = [int(np.ptp(q[:, 1]) > np.ptp(q[:, 0])) for q in fins]
    report.near("piers, farthest width from 0.45 m", max(abs(np.ptp(q[:, 1 - i]) - 0.45) for q, i in zip(fins, long_way)), 0, 0.10)
    inner_end = max(abs(np.abs(q[:, i]).min() - 4.45) for q, i in zip(fins, long_way))
    report.near("piers over the deck, farthest inner end from 4.45 m", inner_end, 0, 0.10)
    bars = [q for name, q, _ in parts.shapes if name == "pale_metal" and abs(q[:, 2].max() - GLASS_TOP) < 0.12 and np.ptp(q[:, 2]) > 12]
    report.near("bars on the corner glass", len(bars), 20, 0)
    for s, z, wanted in ((0.6, 16.10, "salmon_panel"), (3.7, 16.10, "pale_metal"), (3.7, 2.855, "pale_metal")):
        report.near(f"{wanted} on the north side {s} m from its middle, at {z} m", int(parts.from_side(1, s, z)[1] == wanted), 1, 0)


def measure_deck(report, parts):
    report.size("deck", parts.down(4.75, -4.75, 17), DECK)
    report.size("top rail of the deck", max(parts.down(RAIL, 0.3, 18), parts.down(-RAIL, 0.3, 18)), RAIL_TOP)
    posts = [q for name, q, _ in parts.shapes if name == "pale_metal" and 16 < q[:, 2].min() < 16.15 and np.ptp(q[:, 2]) > 1 and q[:, 2].max() < 17.3]
    report.near("posts of the deck's rail", len(posts), 28, 0)
    for n, (u, v, top, *_) in enumerate(DECK_BOXES):
        report.near(f"box {n + 1} on the deck, top", parts.down(sum(u) / 2, sum(v) / 2, 17.4), top, 0.1)


def measure_cab(report, parts):
    long_sides, short_sides = (0, 90, 180, 270), (45, 135, 225, 315)
    for z, a, b in ((17.51, 3.30, 3.66), (19.64, 3.85, 4.20)):
        long, short = ([parts.cab_out(t, z, 0.3)[0] for t in turns] for turns in (long_sides, short_sides))
        report.size(f"glass at {z} m, a", np.mean(long), a)
        report.size(f"glass at {z} m, b", np.mean(short), b)
        report.at_most(f"glass at {z} m, spread of the four long sides", max(long) - min(long), 0.01)
        report.at_most(f"glass at {z} m, spread of the four short sides", max(short) - min(short), 0.01)
    for z in (19.7, 20.1):
        report.size(f"fascia at {z} m, a", np.mean([parts.cab_out(t, z)[0] for t in long_sides]), 4.00)
    tone = lambda z: measure.lightness(parts.look.base(parts.hit(EYE * [1, 1, 0] + [5.2, 0.3, z], (-1, 0, 0))))
    report.at_least("fascia, L* of the strip above 19.95 m over the one below", tone(19.96) - tone(19.94), 10)
    ways = [(EYE * [1, 1, 0] + np.array([5.3 * math.cos(t), 5.3 * math.sin(t), 18.6])) for t in np.radians(np.arange(0, 360, 1))]
    seen = [parts.hit(p, (EYE - p) * [1, 1, 0]) for p in ways]
    changes = sum(one[1] != "cab_glass" and two[1] == "cab_glass" for one, two in zip(seen, seen[1:] + seen[:1]))
    report.near("panes of the cab", changes, 12, 0)
    glass = parts.model.corners[parts.model.material == parts.model.material_named("cab_glass")]
    normal = np.cross(glass[:, 1] - glass[:, 0], glass[:, 2] - glass[:, 0])
    size, bearings = np.linalg.norm(normal, axis=1), (AXIS - np.degrees(np.arctan2(normal[:, 1], normal[:, 0]))) % 360
    for wanted in (22.6, 112.6, 202.6, 292.6):
        near = np.abs((bearings - wanted + 180) % 360 - 180) < 10
        report.near(f"long side of the cab, looks along {wanted}", np.average(bearings[near], weights=size[near]), wanted, 0.5)


def sight(low, high, up):
    """The way from the eye at an elevation (degrees) in the plane through the eye and the line from low to high."""
    normal, e = np.cross(low - EYE, high - EYE), math.radians(up)
    flat, lean = math.atan2(normal[1], normal[0]), np.linalg.norm(normal[:2])
    off = math.acos(np.clip(-normal[2] * math.sin(e) / (lean * math.cos(e)), -1, 1))
    ways = [np.array([math.cos(e) * math.cos(flat + s * off), math.cos(e) * math.sin(flat + s * off), math.sin(e)]) for s in (-1, 1)]
    return max(ways, key=lambda w: w[:2] @ (low - EYE)[:2])


def turned_by(way, degrees):
    t = math.radians(degrees)
    return np.array([way[0] * math.cos(t) - way[1] * math.sin(t), way[0] * math.sin(t) + way[1] * math.cos(t), way[2]])


def measure_bars(report, parts):
    """Test 10: each bar is met at five heights, runs without a gap from the deck to the ceiling's edge, and ends at the deck."""
    is_bar = lambda way: (h := parts.hit(EYE, way, 10)) is not None and bool(parts.bars[h[2]])
    met = whole = 0
    for low, high, wide in bar_lines():
        sill, head, under = reach_of(low), reach_of(high), under_reach(for_the_eye(low, high), wide)
        reach = lambda z, sill=sill, head=head, under=under: np.interp(z, (SILL[0], HEAD[0]), (sill, head)) if z >= SILL[0] else under
        ups = [math.degrees(math.atan2(z - EYE[2], reach(z))) for z in (16.3, 17.0, 17.6, 18.6, 19.5)]
        met += all(is_bar(sight(low, high, up)) for up in ups)
        turn = np.abs(normalised((high - EYE) * [1, 1, 0]))
        edge = min(CEILING[1] / turn.max(), CEILING[2] / (turn.sum() / math.sqrt(2)))
        first = math.degrees(math.atan2(DECK + 0.01 - EYE[2], sill))
        last = math.degrees(math.atan2(CEILING[0] - EYE[2], edge)) - 0.1
        whole += all(is_bar(turned_by(sight(low, high, up), side)) for up in np.arange(first, last, 0.15) for side in (-0.5, 0, 0.5))
    report.near("window bars met at 16.3, 17.0, 17.6, 18.6 and 19.5 m", met, 12, 0)
    report.near("window bars without a gap from the deck to the ceiling, seen from the eye", whole, 12, 0)
    feet = [q[:, 2].min() for name, q, t in parts.shapes if parts.bars[t[0]] and q[:, 2].min() < SILL[0] - 0.5]
    report.near("window bars that go down to the deck", len(feet), 12, 0)
    report.at_most("window bars, farthest foot from the deck's top", max((abs(z - DECK) for z in feet), default=9), 0.06)


def on_a_box(p, u, v, top):
    return u[0] - 0.01 < p[0] < u[1] + 0.01 and v[0] - 0.01 < p[1] < v[1] + 0.01 and p[2] < top + 0.01


def stands_on_deck(p, material):
    """Whether a place seen from the cab is a rail, a post, a pier, a box or the deck."""
    on_rail = material == "pale_metal" and np.abs(p[:2]).max() > RAIL - RAIL_THICK
    if on_rail or material == "cream_pier":
        return p[2] < RAIL_TOP + 0.01
    if material == "matt_top":
        return abs(p[2] - DECK) < 0.01
    return material in ("steel", "pale_metal") and any(on_a_box(p, u, v, top) for u, v, top, *_ in DECK_BOXES)


def measure_view(report, parts):
    """Tests 11 to 14: what stands before the controller's eye."""
    way = lambda turn, up: np.array([math.cos(up) * math.cos(turn), math.cos(up) * math.sin(turn), math.sin(up)])
    look = lambda turn, up: parts.hit(EYE, way(math.radians(turn), math.radians(up)), 10)
    named = lambda hits: sorted({f"{h[1]} at {h[0][2]:.1f} m" for h in hits})
    is_bar = lambda h: bool(parts.bars[h[2]])
    ahead = [h for turn in range(0, 360, 2) for up in range(-3, 15) if (h := look(turn, up)) and not is_bar(h)]
    report.near(f"rays 3 below to 14 above that meet anything but bars: {named(ahead)}", len(ahead), 0, 0)
    below = [(up, h) for turn in range(0, 360, 2) for up in range(-25, -3) if (h := look(turn, up)) and not is_bar(h)]
    wrong = [h for _, h in below if not stands_on_deck(*h[:2])]
    report.near(f"rays 4 to 25 below that meet anything but bars and what stands on the deck: {named(wrong)}", len(wrong), 0, 0)
    fine = [h for turn in np.arange(0, 360, 0.5) for up in np.arange(-6, -3, 0.25) if (h := look(turn, up)) and not is_bar(h)]
    report.near(f"rays 6 below and higher that meet anything but a bar: {named(fine)}", len(fine), 0, 0)
    above = [look(turn, up) for turn in range(0, 360, 2) for up in range(28, 90, 2)]
    report.near("rays 28 to 88 above that miss the ceiling", sum(h is None or h[1] != "dark_gap" for h in above), 0, 0)
    p = parts.model.corners
    middle, name = p.mean(1), [parts.model.materials[m]["name"] for m in parts.model.material]
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    near = (np.hypot(p[:, :, 0], p[:, :, 1] - CAB_V).max(1) < 4.6) & (p[:, :, 2].max(1) > 16.2) & (p[:, :, 2].min(1) < 19.6) & ~parts.bars
    near &= p[:, :, 2].max(1) < 19.67
    front = np.einsum("ij,ij->i", normal, EYE - p[:, 0]) > 1e-6
    wrong = [t for t in np.flatnonzero(near & front) if not stands_on_deck(middle[t], name[t])]
    report.near("faces of the cab turned to the eye, but for bars and what stands on the deck", len(wrong), 0, 0)


def measure_roof(report, parts):
    report.size("top of the roof's rail", max(parts.hit((ROOF_RAIL[0], CAB_V + 0.9 + d, 21.6), (0, 0, -1))[0][2] for d in (0, 0.2)), 21.42)
    whips = [
        q for name, q, _ in parts.shapes
        if name == "steel" and max(np.ptp(q[:, 0]), np.ptp(q[:, 1])) < 0.1 and q[:, 2].min() > 20.05 and q[:, 2].max() > 22.25
        and math.dist(q.mean(0)[:2], LAMP[:2]) > 0.05
    ]  # fmt: skip
    tips = [q[:, 2].max() for q in whips]
    report.near("whips", len(whips), 20, 0)
    report.near("whips, highest tip", max(tips), 26.9, 0.25)
    report.near("whips, lowest tip", min(tips), 22.3, 0.25)
    off = [min(math.dist([*q.mean(0)[:2], q[:, 2].max()], w[:3]) for q in whips) for w in WHIPS]
    report.at_most("whips, farthest from their place and tip in the table, m", max(off), 0.25)
    lamps = [q for name, q, _ in parts.shapes if name == "obstruction_light"]
    report.near("red lamps", len(lamps), 1, 0)
    report.near("red lamp, size", np.ptp(lamps[0][:, 2]), 0.5, 0.02)
    report.at_most("red lamp, centre from its place, m", math.dist((lamps[0].min(0) + lamps[0].max(0)) / 2, LAMP), 0.25)
    lens = parts.model.corners[parts.model.material == parts.model.material_named("beacon_light")].reshape(-1, 3)
    report.near("beacon's lens, foot", lens[:, 2].min(), 21.92, 0.01)
    report.near("beacon's lens, head", lens[:, 2].max(), 22.18, 0.01)


def measure_base(report, parts):
    for name, x, y, target in (
        ("east roof, at its edge", 17.645, -2, 3.39), ("west roof, at its edge", -10.395, 0, 3.25), ("low roof, at its edge", 0, -7.045, 2.67),
    ):  # fmt: skip
        report.near(name, parts.down(x, y), target, 0.03)
    report.near("east roof, east edge", parts.hit((25, -2, 3.0), (-1, 0, 0))[0][0], 17.65, 0.1)
    glass = lambda start, way: parts.hit(start, way)[1] == "shaft_glass"
    middles = [(a + b) / 2 for a, b in EAST_PANES]
    count = sum(glass((u, y, 2.0), (0, -y, 0)) for u in middles for y in (20, -20))
    report.near("window openings' panes on the east block, both walls", count, 16, 0)
    groups = lambda y: sum(b not in {p[0] for p in EAST_PANES} and glass(((a + b) / 2, y, 2.0), (0, -y, 0)) for a, b in EAST_PANES)
    report.near("windows on the east block", groups(20) + groups(-20), 10, 0)
    report.near("windows on the west block", sum(glass((-20, v, 2.0), (1, 0, 0)) for v in (-2.6, 2.6)), 2, 0)
    report.near("entrance, its two doors", sum(glass((u, -20, 1.2), (0, 1, 0)) for u in (-0.65, 0.15)), 2, 0)


def measure_colour(report, parts):
    """Every material as the brief's table has it, and the colours as they stand in the file."""
    model, look, hit = parts.model, parts.look, parts.hit
    pictures = {"salmon_panel": 2, "cab_glass": 2, "shaft_glass": 2}
    for name, _, rough, shine in PAINTS.values():
        made = model.materials[model.material_named(name)]
        paint = made["pbrMetallicRoughness"]
        specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), rough, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], shine, 0.01)
        held = ("baseColorTexture" in paint) + ("normalTexture" in made) + ("emissiveTexture" in made)
        report.near(f"{name}: pictures", held, pictures.get(name, 0), 0)
    paint = lambda key: textures.rgb(PAINTS[key][1])
    toned = lambda key, tone: textures.to_srgb(textures.to_linear(paint(key)) * tone)
    cab = lambda z: hit(EYE * [1, 1, 0] + [5.2, 0.9, z], (-1, 0, 0))
    down = lambda x, y, start=60: hit((x, y, start), (0, 0, -1))
    ramp = lambda z: paint("cab") + (textures.rgb(CAB_HEAD) - paint("cab")) * (z - SILL[0]) / (HEAD[0] - SILL[0])
    for name, found, wanted in (
        ("salmon panel", parts.from_side(1, 0.6, 8.3), paint("salmon")), ("pier", hit((2.3, 9, 9), (0, -1, 0)), paint("cream")),
        ("vent, north", parts.from_side(1, 1.0, 12.0), toned("steel", GRILLE)),
        ("upper vent, east", parts.from_side(0, 1.75, 15.0), toned("salmon", 0.6)),
        ("lower vent, east", parts.from_side(0, 1.75, 14.25), toned("salmon", 0.6)), ("beacon post", hit((9, 0.85, 21.6), (-1, 0, 0)), paint("red")),
        ("unit in the wall, frame", hit((-3.25, 9, 2.2), (0, -1, 0)), paint("pale")),
        ("unit in the wall, grille", hit((-2.93, 9, 2.2), (0, -1, 0)), toned("steel", GRILLE)),
        ("air conditioner on the deck", down(-3.8, 3.8, 17.4), toned("steel", GRILLE)), ("rail of the deck", down(RAIL, 0.3, 18), paint("pale")),
        ("floor band", parts.from_side(1, 3.7, 6.4), textures.rgb(FLOOR_BAND)), ("glass bar", parts.from_side(1, 3.3, 8), paint("pale")),
        ("cab glass at 17.6 m", cab(17.6), ramp(17.6)), ("cab glass at 19.5 m", cab(19.5), ramp(19.5)),
        ("fascia, dark", cab(19.8), textures.rgb(DARK_GREY)), ("fascia, light", cab(20.05), paint("fascia")),
        ("deck", down(4.75, -4.75, 17), textures.rgb(TOP_COLOURS["deck"])), ("cab roof", down(0.9, 2.6), textures.rgb(TOP_COLOURS["cab roof"])),
        ("east roof", down(12, -3), textures.rgb(TOP_COLOURS["east roof"])), ("west roof", down(-8, 0), textures.rgb(TOP_COLOURS["west roof"])),
        ("low roof", down(0, -6), textures.rgb(TOP_COLOURS["low roof"])), ("base pane, north", hit((13, 20, 2), (0, -1, 0)), textures.rgb(BLIND)),
        ("base pane, south", hit((13, -20, 2), (0, 1, 0)), paint("glass")),
        ("base pane's bar", hit((12.46, 20, 2), (0, -1, 0)), paint("pale")),
    ):  # fmt: skip
        report.at_most(f"{name}: farthest channel from the brief's colour, of 255", measure.farthest(look.base(found), wanted), 4)
    light = lambda s, z: measure.lightness(look.base(parts.from_side(1, s, z)))
    drop = measure.lightness(textures.to_linear(paint("salmon"))) - measure.lightness(textures.to_linear(paint("salmon") * JOINT))
    level, upright = [light(0.6, z - 0.4) - light(0.6, z + 0.02) for z in JOINTS[1:]], [light(s + 0.4, 8.3) - light(s + 0.02, 8.3) for s in UPRIGHTS]
    for name, found in (("level", level), ("upright", upright)):
        report.near(f"{name} joints, faintest, L* under their panel", min(found), drop, 1.5)
        report.near(f"{name} joints, strongest, L* under their panel", max(found), drop, 1.5)
    foot = look.base(parts.from_side(1, 0.6, 0.05)).sum() / look.base(parts.from_side(1, 0.6, 2.0)).sum()
    report.near("shaft 0.05 m above the ground, part of its light at 2 m", foot, 0.59, 0.03)


def measure_night(report, parts):
    """The light of cab, storeys and entrance, and that nothing else gives any."""
    glow = lambda found: parts.look.glow(found)
    off = lambda found, wanted: float(np.abs(glow(found) / np.array(wanted) - 1).max())
    for z in (17.55, 18.6, 19.6):
        part = (z - SILL[0]) / (HEAD[0] - SILL[0])
        wanted = np.array(CAB_LIGHT[0]) * (1 - part) + np.array(CAB_LIGHT[1]) * part
        met = parts.hit(EYE * [1, 1, 0] + [5.2, 0.9, z], (-1, 0, 0))
        report.near(f"cab glass at night at {z} m, off the table, parts", off(met, wanted), 0, 0.05)
    corners = [(k, s) for k in range(4) for s in (-4.6, -3.7, 3.7, 4.6)]
    for name, (low, high) in LIT.items():
        places = corners if name == "lit top" else [(k, s) for k, s in corners if (k, s > 0) in ((0, True), (1, False))]
        part = lambda z, low=low, high=high: LIGHT_AT_FOOT + (1 - LIGHT_AT_FOOT) * (z - low) / (high - low)
        worst = [off(parts.from_side(k, s, z), np.array(STOREY_LIGHT[name]) * part(z)) for k, s in places for z in (low + 0.1, high - 0.1)]
        report.near(f"storey {low} to {high} m, places off the table, parts", max(worst), 0, 0.05)
    report.near("entrance, off the table, parts", off(parts.hit((-0.65, -20, 1.2), (0, 1, 0)), DOOR_LIGHT), 0, 0.05)
    dark = [parts.from_side(k, s, z) for k, s in corners for z in (3.2, 5, 6.4, 8, 9.7, 13.1, 15.8)]
    dark += [parts.from_side(k, s, 11.5) for k, s in corners if (k, s > 0) not in ((0, True), (1, False))]
    dark += [parts.from_side(k, s, 14.5) for k in range(4) for s in (-3.3, 3.3, 0.5)]
    dark += [parts.hit((u, y, 2.0), (0, -y, 0)) for u in (13, 6.2, 12.46) for y in (20, -20)] + [parts.hit((-0.25, -20, 1.2), (0, 1, 0))]
    report.near("light of floor bands, bars, panels and unlit glass", max(glow(h).max() for h in dark), 0, 0)
    by_factor = sorted(m["name"] for m in parts.model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m)
    report.near(f"materials that give light by factor: {by_factor}", int(by_factor == ["beacon_light", "obstruction_light"]), 1, 0)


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


def measure_photos(report, parts):
    """The solved cameras put the shaft's corners, as they stand in the file, on the photos' own pixels."""
    find = lambda x, y: np.array([x * parts.out_at(0, 3.7, 15), y * parts.out_at(1, 3.7, 15), parts.down(4.75, -4.75, 17)])
    for name, view, corner, wanted in (
        ("photo of 2020, north-east corner", PHOTO_2020, (1, 1), (987, 409)), ("photo of 2020, north-west corner", PHOTO_2020, (-1, 1), (1228, 406)),
        ("film of 2025, north-east corner", FILM_2025, (1, 1), (643, 390)), ("film of 2025, north-west corner", FILM_2025, (-1, 1), (845, 377)),
    ):  # fmt: skip
        found = pixel(view, find(*corner))
        report.at_most(f"{name}, pixels from its place (found {np.round(found, 1).tolist()})", math.dist(found, wanted), 3)
    pipes = [q for name, q, _ in parts.shapes if name == "pale_metal" and max(np.ptp(q[:, 0]), np.ptp(q[:, 1])) < 0.1 and q[:, 2].max() < 9]
    tips = [pixel(PHOTO_2020, [*q.mean(0)[:2], q[:, 2].max()]) for q in sorted(pipes, key=lambda q: -q[:, 0].mean())]
    report.near("pipes of the aerial mast", len(tips), 3, 0)
    report.note("photo of 2020, first pipe's tip, which stays as the brief has it, against (1207, 597)", np.round(tips[0], 1).tolist())
    for found, wanted in zip(tips[1:], ((1215, 611), (1250, 640))):
        report.at_most(f"photo of 2020, pipe's tip, pixels from {wanted} (found {np.round(found, 1).tolist()})", math.dist(found, wanted), 3)


def measure_standing(report, parts):
    """That every piece hangs together with one that stands in the ground, within 1 mm.

    The ceiling and the window bars are left out: the brief hangs them inside the cab, a few centimetres clear of its glass and wall.
    """
    pieces = [(name, q) for name, q, t in parts.shapes if not parts.bars[t[0]] and not (name == "dark_gap" and reach_of(q.mean(0)) < 0.5)]
    trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for _, q in pieces]
    low, high = np.array([q.min(0) for _, q in pieces]) - 0.001, np.array([q.max(0) for _, q in pieces]) + 0.001
    touches = lambda i, j: bool(trees[i].overlap(trees[j])) or any(trees[j].find_nearest(Vector(p), 0.001)[0] for p in pieces[i][1])
    held, front = set(), [i for i in range(len(pieces)) if low[i][2] < 0]
    while front:
        i = front.pop()
        held.add(i)
        beside = [j for j in np.flatnonzero(((low <= high[i]) & (high >= low[i])).all(1)) if j not in held and j not in front]
        front += [int(j) for j in beside if touches(i, j) or touches(j, i)]
    loose = [f"{name} at {np.round(q.mean(0), 2).tolist()}" for i, (name, q) in enumerate(pieces) if i not in held]
    report.near(f"pieces that hang in the air: {loose[:6]}", len(loose), 0, 0)


# Level faces hidden within 0.6 m behind an outer wall that stay: material, and between which heights.
# All of them pass a pier or lie under a bracket, which stand on them; from every other side they are in the open.
LEVELS_LEFT = (
    ("cream_pier", 2.74, 2.81),  # the soffit of the east block, where the pier beside it runs down through it
    ("matt_top", 2.56, 2.68),  # the low roof, 0.1 m beside a pier
    ("matt_top", 3.14, 3.40),  # the edges of the east and the west roof, where a pier runs up through them
    ("matt_top", 16.14, 16.16),  # the deck, between the two sides of a pier's fin
    ("pale_metal", 16.66, 16.73),  # the lower rail, where it ends in a pier
    ("pale_metal", 17.19, 17.21),  # the underside of the top rail, at the same places
    ("fascia_grey", 20.35, 20.39),  # the kerb's top and the underside of the brackets on it
)


def measure_tower(path, out):
    whole = glb.Glb(path)
    parts, report = Parts(without_clear_panes(whole)), measure.Report()
    measure.standard(report, parts.model, 60_000, side=1024, images=4, materials=12)
    report.near("images", len(parts.model.images), 4, 0)
    report.near("materials", len(parts.model.materials), 12, 0)
    for check in (measure_box, measure_shaft, measure_deck, measure_cab, measure_bars, measure_view, measure_roof, measure_base):
        check(report, parts)
    for check in (measure_colour, measure_night, measure_photos, measure_standing):
        check(report, parts)
    measure.hidden_levels(report, parts.model, LEVELS_LEFT)
    measure_panes(report, whole, 16, 13)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


def solved(eye, yaw, pitch, roll, focal, size, crop, times):
    """A camera solved from a photo, whose part crop (left, top, right, bottom) is drawn so many times as large."""
    grown = lambda numbers: tuple(times * n for n in numbers)
    return {**views.photo(eye, yaw, pitch, roll, focal * times, grown(size), grown(crop)), "times": times, "bare": True}


SOUTH_SUN, AFTERNOON, DUSK = (bearing(200), 30), (bearing(235), 35), (bearing(240), 5)
PHOTO_2020 = {**solved((-80.29, 371.62, -13.88), -76.21, 3.42, 0.40, 9046, (1762, 1176), (960, 140, 1300, 800), 3), "light": SOUTH_SUN}
FILM_2025 = {**solved((-71.43, 155.85, -10.84), -84.07, -3.40, -2.54, 3205, (3840, 2160), (560, 160, 960, 940), 2), "light": SOUTH_SUN}
OUTLINE = {"silhouette": True, "overcast": True, "bare": True}
TO_GROUND = (0, 0, 1, 0.75)  # across the field: the picture ends at the ground, so that the skirt does not show
NEAR = {"size": (1200, 1200), "light": SOUTH_SUN}
CAB = {"eye": tuple(EYE), "pitch": -10, "view": 60, "size": (1200, 800), "light": AFTERNOON}
VIEWS = {
    "5_photo_2020": {**PHOTO_2020, "overcast": True},
    "5_outline": {**PHOTO_2020, **OUTLINE},
    "6_film_2025": {**FILM_2025, "overcast": True},
    "6_outline": {**FILM_2025, **OUTLINE},
    "7_north": {"at": (22.6, 300, 5), "target": (0, 0, 13), "view": 10, **NEAR},
    "7_west": {"at": (262, 300, 5), "target": (0, 0, 13), "view": 10, "size": (1200, 1200), "light": AFTERNOON},
    "8_dusk": {"at": (22.6, 300, 5), "target": (0, 0, 13), "view": 10, "size": (1200, 1200), "light": DUSK},
    "8_night": {"at": (22.6, 300, 5), "target": (0, 0, 13), "view": 10, "size": (1200, 1200), "night": True},
    "8_night_far": {"at": (112.6, 1000, 40), "target": (0, 0, 13), "view": 10, "size": (1200, 800), "night": True},
    "9_close": {"at": (340, 45, 14), "target": (0, 0, 11), "view": 50, **NEAR},
    "9_cab": {"at": (340, 25, 20), "target": (0, CAB_V, 19), "view": 35, "size": (1200, 1000), "light": SOUTH_SUN},
    "10_plan": {"eye": (3, -1, 300), "yaw": 90, "pitch": -90, "flat": 60, "size": (1200, 1200), "light": SOUTH_SUN},
    "11_across_022": {"at": (22.6, 3000, 10), "target": (0, 0, 16), "view": 1.6, "size": (1200, 800), **OUTLINE, "crop": TO_GROUND},
    "11_across_292": {"at": (292.6, 3000, 10), "target": (0, 0, 16), "view": 1.6, "size": (1200, 800), **OUTLINE, "crop": TO_GROUND},
    "12_card": {"at": (300, 70, 22), "target": (0, 0, 12), "view": 50, "size": (1280, 720), "light": AFTERNOON},
    "c_south": {"at": (160, 40, 14), "target": (0, 0, 9), "view": 55, "size": (1200, 1200), "light": SOUTH_SUN},
    "c_mast": {"eye": (-14, 15, 6), "target": (-5.4, 5.5, 4.4), "view": 45, "size": (1200, 1000), "light": AFTERNOON},
    "c_dish": {"eye": (11, 10, 24), "target": (3.4, 2.5, 21), "view": 40, "size": (1200, 1000), "light": AFTERNOON},
    "c_deck": {"eye": (-11, -9, 21), "target": (-3, -3, 16.8), "view": 45, "size": (1200, 1000), "light": AFTERNOON},
    "c_eaves": {"eye": (24, 9, 3.2), "target": (15, 1.5, 2.4), "view": 45, "size": (1200, 800), "light": (bearing(40), 30)},
    "c_foot": {"eye": (9, 17, 7), "target": (3.5, 4, 3.4), "view": 50, "size": (1200, 1000), "light": (bearing(40), 30)},
}
for turn in (97.6, 7.6, 277.6, 187.6):
    name = f"cab_{turn:03.0f}"
    VIEWS[f"1_{name}"] = {**CAB, "yaw": bearing(turn)}
    VIEWS[f"2_dusk_{name}"] = {**CAB, "yaw": bearing(turn), "light": DUSK}
    VIEWS[f"3_night_{name}"] = {**CAB, "yaw": bearing(turn), "night": True}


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
        land.hide_render = bool(view.get("bare"))  # the solved cameras stood under the hill's top, below this ground
        views.still(out / f"{name}.png", view, SOUTH_SUN)


# ================================================================ the mod folder
ENTRY = {
    "id": "tower",
    "role": "tower",
    "modelFile": "tower.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "flashingLight": {"material": "beacon_light", "flashesPerMinute": 30},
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
        manifest.install(REPO / "scenery" / "KMRY", "KMRY", path, ENTRY, removes=REMOVES, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
