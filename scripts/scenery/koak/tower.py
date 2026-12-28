"""KOAK control tower: the twelve-sided shaft with its flare, collar and small cab, the base building and the solar car shelters.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/koak/tower.py -- --out .tmp/scenery/koak

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --lamp-pairs   build the red lamps two by two, only to compare: a measure fails, so it is never installed

How it is put together: shaft, flare, collar, cab and roof deck are one closed shape. Nothing in it caps it inside, so
the controller looks out through the backs of its walls. The base building, the shelters, the curved wall and
everything on the rim are closed shapes of their own. After the export the cab's panes move to a node of their own, and
a second node holds the same panes in clear glass. The GLB is then read back from disk and measured.

Images: shaft_panel alone uses a concrete tile that wraps both ways and holds one panel with its joints. Every other
material with a picture reads one trim sheet: the glass with its pale bars, the solar grid and plain strips. The sheet's
third image is the light at night, in the cab's glass and the lower entrance glass. matt_top, entry_red and
obstruction_light are one colour each. The tones of the panels and the darkening at the ground are vertex colour.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (the dossier's u) points to compass bearing
39.9, along the base building, and +Y (v) to 309.9, away from the car park.

Sources in the comments: "brief" is docs/modelling/briefs/koak-tower-and-run-up-enclosure.md, "dossier" is
docs/modelling/dossiers/koak.md. L is lidar, M a photo with a solved camera, D measured for the brief, S an estimate
settled in the brief, "chosen" a choice made here.
"""

import argparse
import copy
import json
import math
import struct
import sys
from itertools import pairwise
from pathlib import Path

import bpy
import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, ball, box, extrude, ground_shade, inset, normalised, prism, to_object

# ---------------------------------------------------------------- where it stands
AXIS = 39.9  # bearing of +X (dossier, L)
LATITUDE, LONGITUDE = 37.719474, -122.221899  # shaft axis at ground (dossier, L)
EYE = 69.73  # the eye above the model's ground with terrain flattening on (brief)
EYE_UNFLATTENED = 67.61  # and with it off (brief)
EYE_RULED = 68.5  # where the controller's eye stands once the app knows the ground (docs/modelling/briefs/koak-cab.md, ruled)
EYES = (EYE_UNFLATTENED, EYE_RULED, EYE)
# The app adds height to its own field elevation (2.74 m) until it knows the ground it draws under the model, which gives the first and the last of
# these eyes, then heightAboveGround to that.
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 69.0, "heightAboveGround": EYE_RULED, "heading": 160.7}  # both briefs
REPLACES = ["way/614131973", "way/468786425", "way/468786426", "way/468786428", "way/468786430"]  # brief

# ---------------------------------------------------------------- shaft to rim: height, and a (axis to the middle of a side)
SKIRT = -3.0  # look guide, section 8
SIDES, TURN = 12, 5.7  # side 0 faces this many degrees anticlockwise from +X (L)
SHAFT = 4.905  # L
FLARE_FOOT, COLLAR_FOOT, COLLAR = 55.3, 59.8, 8.02  # M; L
PARAPET, PARAPET_IN, WALKWAY = 65.85, 7.77, 65.3  # L; S
EAVE, SILL, HEAD, RIM = (66.6, 6.2), (67.55, 4.4), (70.05, 5.3), (72.4, 5.68)  # L; L, M; L, M; L
RIM_IN, DECK = 5.38, (71.3, 5.2)  # brief; L

# ---------------------------------------------------------------- joints of the shaft and of the front wall
SHAFT_JOINTS, COURSE = (10.0, 18.55, 27.1, 35.65, 44.2, 52.75), 8.55  # D
FRONT_JOINTS_LEFT, FRONT_JOINTS_RIGHT = (-30.3, -26.05, -21.85, -17.6, -13.35, -9.1), (6.4, 10.65, 14.9, 19.2, 23.45, 27.75)  # D
FRONT_JOINT, FRONT_PANEL = 7.7, 4.26  # D

# ---------------------------------------------------------------- windows of the collar: two in the middle of each side
WINDOW_S, WINDOW_Z, WINDOW_SINK = (-0.80, -0.08, 0.08, 0.80), (61.7, 62.8), 0.10  # F, S
# The opening narrows toward the pane: its sill rises and its jambs close in by this much. The controller stands behind
# these windows, and with a level sill he would see 24 pale slips below him through the undrawn collar (chosen).
SILL_RISE, JAMB_IN = 0.13, 0.02

# ---------------------------------------------------------------- bars on the cab's corners, and its ceiling
MULLION, MULLION_FOOT = (0.10, 0.15), 0.03  # depth and width (S); the foot goes this far into the sloped roof (chosen)
# Over the glass every bar leans in to the ceiling: its section, and at both ends the height and a. It runs toward the
# axis, so that from the eye the two read as one bar (brief; ends chosen, as at KDEN). Its foot is cut slanting, lower on
# the controller's side by this much, or he sees the cut from below as a pale line across the bar (chosen).
LEAN, LEAN_FROM, LEAN_TO, LEAN_SLANT = (0.10, 0.14), (69.95, 5.16), (70.56, 4.70), 0.05
# The ceiling's edge, the fold in its underside and the point over the axis, as height and a; and its top. It rises to a
# point, so that its near half turns away from a viewer outside at its own height (brief).
CEILING, CEILING_A = 70.5, 4.77
CEILING_FOLD, CEILING_POINT, CEILING_TOP = (70.85, 3.80), (71.15, 0.05), 71.20

# ---------------------------------------------------------------- on the rim
WHIPS = (
    (20, 75.6), (48, 75.2), (80, 75.3), (95, 75.3), (110, 75.3), (140, 76.0), (169, 75.6),
    (200, 75.4), (230, 75.7), (260, 75.3), (275, 75.2), (290, 75.5), (320, 75.5), (351, 75.7),
)  # fmt: skip  # bearing and tip (L)
WHIP_OUT, WHIP_THICK, RIM_FOOT = 5.5, 0.06, 71.7  # L; brief; a height at which every foot lies inside the rim (chosen)
ROOF_BOX = ((1.5, 1.0), 0.3, 2.0, 130)  # size, height, distance and bearing (L, place S)
LAMPS, LAMP_OUT, LAMP_Z, LAMP_SIZE, LAMP_POST = (66, 156, 246, 336), 5.45, 73.4, 0.5, 0.08  # brief
LAMP_APART = 0.6  # of two on a cross arm, which only --lamp-pairs builds (chosen)

# ---------------------------------------------------------------- base building: u, v and heights
BLOCK_U, BLOCK_V, BLOCK_ROOF, BLOCK_TOP, THICK = (-24.1, 21.35), (-17.8, -3.5), 10.12, 11.3, 0.3  # D, L; its front lies in the front wall (brief)
# No level face lies hidden close behind an outer wall: a deck begins DECK_IN behind the outer face, at the foot of a parapet
# whose inner face leans, and the block's deck falls to a valley. Along the front its edge rises to BLOCK_LIP instead (brief).
DECK_IN, VALLEY_U, VALLEY_V, VALLEY, BLOCK_LIP = 0.6, (-17.0, 14.3), -10.75, 9.98, (-17.6, 11.0)
FRONT_U, FRONT_V, FRONT_TOP, DIP, DIP_TOP = (-34.0, 31.35), (-18.2, -17.9), 11.95, (-5.45, 2.7), 11.5  # D, S
# The entrance glass is sunk as deep as the wall is thick. Where the block stands behind it, the wall is therefore thicker,
# up to its own top, and takes the block's front into itself.
BACKING_U, BACKING_V = (-24.07, 21.32), -17.72
# Its back ends INTO inside the wall, and at its west end inside the wall behind the recess there: no more than that, or its
# level top lies hidden behind the wall's face (chosen).
INTO = 0.03
CANOPY = [
    (-13.0, -20.4), (7.2, -20.4), (7.2, -19.3), (2.7, -19.3), (2.7, -18.2 + INTO), (-12.75 + INTO, -18.2 + INTO), (-12.75 + INTO, -18.0 + INTO),
    (-13.0, -18.0 + INTO),
]  # fmt: skip  # D
CANOPY_TOP, CANOPY_THICK, CANOPY_WALL_U, CANOPY_WALL_V = 5.2, 0.4, (6.9, 7.198), (-20.398, -19.302)  # D, S; 2 mm inside the canopy's edge
FRAME_TOP, ENTRY_GLASS_U, ENTRY_GLASS_Z, ENTRY_SINK = 11.2, (-4.2, 1.4), ((0.3, 4.3), (5.3, 9.7)), 0.30  # D, S
RECESSES, RECESS_HALF, RECESS_TOP, SINK = (*FRONT_JOINTS_LEFT[:-1], *FRONT_JOINTS_RIGHT), 0.6, FRONT_JOINT, 0.20  # D, S
WINDOWS, RED_RECESS, FRONT_WINDOW_Z = (-21.85, -17.6), -13.35, (5.85, 7.7)  # D
RED_SQUARE, RED_UNDER_CANOPY = (-9.7, -8.5), (-13.95, -5.45)  # D
# What is cut into the front wall: u, height, how deep and material. The first that holds a point wins.
FRONT_PARTS = (
    *((ENTRY_GLASS_U, z, ENTRY_SINK, "glass") for z in ENTRY_GLASS_Z),
    (DIP, (SKIRT, FRAME_TOP), 0.0, "red"),
    (RED_SQUARE, FRONT_WINDOW_Z, SINK, "red"),
    *(((u - RECESS_HALF, u + RECESS_HALF), FRONT_WINDOW_Z, SINK, "glass") for u in WINDOWS),
    *(((u - RECESS_HALF, u + RECESS_HALF), (SKIRT, RECESS_TOP), SINK, "red" if u == RED_RECESS else "shaft") for u in RECESSES),
    (RED_UNDER_CANOPY, (SKIRT, CANOPY_TOP), 0.0, "red"),
)
# Rows of panels on the roof, from the front wall to the shaft: where along u each piece begins and ends (L).
SOLAR_ROWS = (
    ((-22.7, -15.4), (-13.8, -5.75), (-2.95, 1.75), (2.35, 7.1), (8.8, 20.1)),
    ((-22.7, -15.4), (-14.15, -5.75), (-2.95, 1.75), (2.35, 7.4), (8.65, 20.1)),
    ((-22.7, -15.4), (-13.8, -5.75), (-2.95, 1.75), (2.35, 7.1), (8.8, 20.1)),
    ((-22.7, -5.6), (-2.95, 1.75), (2.4, 20.1)),
    ((-22.7, -5.6), (-2.95, 1.75), (2.4, 20.1)),
    ((-22.7, -5.6), (-1.3, 1.75), (2.4, 20.1)),
)
SOLAR_FRONT, SOLAR_EVERY, SOLAR_DEEP, SOLAR_Z, SOLAR_FOOT = -16.3, 1.90, 1.5, (10.50, 10.65), 9.90  # L, L, L, D; brief
# Both annexes end a little inside the block, so that they share no edge with it or with the stair tower, and the low one ends
# as little inside the middle one: more of their level tops would lie hidden behind a wall (chosen).
ANNEX_LOW = ((-16.0, -9.0), (-3.5 - INTO, 1.8), 5.1)  # L
ANNEX_MIDDLE = ((-15.0, -8.0), (-3.5 - 2 * INTO, -1.7), 8.55)  # L
STAIR_U, STAIR_V, STAIR_ROOF, STAIR_TOP = (-19.7, -16.0), (-3.5, 1.7), 8.7, 11.3  # L
YARD_U, YARD_V, YARD_TOP, YARD_THICK = (13.1, 21.2), (-3.5, 3.3), 2.5, 0.15  # D
YARD_BOXES, YARD_BOX_V, YARD_BOX_TOP = ((14.6, 16.9), (18.8, 21.0)), (-1.5, 2.2), 2.2  # D

# Level faces hidden within 0.6 m behind an outer wall that stay (chosen): material, and between which heights.
LEVELS_LEFT = (
    ("matt_top", 65.29, 65.31),  # the walkway behind its parapet, 0.25 m thick (brief's table)
    ("matt_top", 71.29, 71.31),  # the cab's roof deck, 0.3 m behind the fascia (brief's table)
    ("matt_top", 11.29, 11.31),  # the tops of the block's parapets, where the front wall and the shaft stand across them
    ("pale_trim", 2.19, 2.21),  # the plant box 0.2 m behind the yard's wall (brief's table)
    ("shaft_panel", 7.69, 7.71),  # the heads of the recesses, 0.1 m before the back of the front wall where it stands free
    ("shaft_panel", 4.79, 4.81),  # the canopy's end wall, which ends under it in the same paint
    ("pale_trim", 2.5, 4.0),  # the undersides of the shelters over their posts, in the same paint
    ("dark_gap", 71.69, 71.71),  # the feet of whips and lamp posts in the rim, 6 and 8 cm wide
)

# ---------------------------------------------------------------- shelters and curved wall
SHELTERS = {
    "way/468786428": ((-46.6, -8.6), (-28.4, -20.6), (3.3, 4.0)),
    "way/468786426": ((5.4, 38.1), (-28.7, -20.9), (3.2, 4.0)),
    "way/468786430": ((-46.8, 35.1), (-42.2, -36.0), (2.75, 3.2)),
}  # u, v, height of the front and back edge (L)
SHELTER_THICK, POST, POST_IN, POST_EVERY = 0.25, 0.35, 2.0, 8.5  # S
WALL = (
    (-69.5, -23.5), (-62, -17.21), (-55, -11.42), (-50, -7.31), (-45, -3.23), (-40, 0.85), (-35, 4.58), (-30, 7.58), (-25, 9.91), (-20, 11.78),
    (-10, 14.29), (0, 15.23), (10, 14.70), (20, 12.66), (30, 9.05), (40, 3.46), (50, -4.35), (55, -8.61), (62, -14.49), (66, -17.89), (73.1, -23.85),
)  # fmt: skip  # L
WALL_THICK, WALL_TOP, WALL_SKIRT, WALL_STEPS, WALL_WITHIN = 0.3, 2.1, -5.0, 65, 0.05  # S, D, brief; the last two chosen

# ---------------------------------------------------------------- colours (brief, "Tower materials"), roughness, reflection
PAINTS = {
    "shaft": ("shaft_panel", "#B0AFAA", 0.85, 1),
    "body": ("body_panel", "#B0AFAA", 0.75, 1),
    "matt": ("matt_top", "#C9C8C3", 0.90, 1),
    "cab": ("cab_glass", "#14191C", 0.10, 2),  # at the sill; CAB_HEAD at the head
    "glass": ("base_glass", "#1E3034", 0.15, 5.5),
    "solar": ("solar_panel", "#666D71", 0.85, 1),
    "pale": ("pale_trim", "#C3C5C6", 0.85, 1),
    "red": ("entry_red", "#7D4A49", 0.75, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),  # bars and ceiling; whips and lamp posts have GREY, on a strip of their own
    "lamp": ("obstruction_light", "#C4756F", 0.50, 1),
}
# The cab's panes stand in the file twice, each time as a node of its own. The app shows the second, see-through ones instead of the dark ones while
# it draws the room behind them for a viewer outside. A neutral dark grey (linear) that lets 60 percent through, without a glow.
DARK_PANES, CLEAR_PANES = "cab_glass", "cab_glass_clear"
CLEAR_GREY, CLEAR_COVER, CLEAR_ROUGH = 0.02, 0.40, 0.10  # chosen; koak-cab.md; as the dark glass
CAB_HEAD, GREY, BAR, GRID = "#2A3338", "#7F858A", "#B9B9B4", "#8F9498"  # brief: glass at the head, whips and lamp posts, pale bars, solar grid
RED_LIGHT = (1.0, 0.05, 0.02)  # brief; linear, as the next two
CAB_LIGHT, ENTRY_LIGHT = (
    ((0.044, 0.041, 0.038), (0.030, 0.028, 0.026)),
    (0.40, 0.336, 0.256),
)  # at the sill and at the head; the lower entrance glass (brief)

# ---------------------------------------------------------------- images
JOINT, JOINT_WIDE, JOINT_DEEP = 0.92, 0.03, 0.004  # of the panel's colour, metres (look guide, section 6), chosen
TONES = np.linspace(0.935, 1.0, 4)  # of a panel, 2 L* from first to last (brief)
MIDDLE_TONE = float(TONES.mean())  # the tile is painted lighter by this, and plain concrete is shaded back by it
TILE_ACROSS, TILE_UP = 512, 1024  # one panel (brief)
EDGE = 0.03  # a side of the shaft takes the tile from here to 1 less this, so that no upright joint falls on its corners (brief)
# The courses at the ground are stretched, so that no joint falls between the ground and the first one, or in the skirt (chosen).
SHAFT_FOOT_HIGH, FRONT_FOOT_HIGH = 13.2, 11.0
SHEET_ACROSS, SHEET_UP, PER_METRE, GUTTER = 2048, 1024, 128, 12  # pixels; per metre of glass and solar panel (look guide)
# Glass, one drawing a kind: left, foot, width and height in pixels, and how many panes across and up. The entrance's
# rows are the brief's 0.6 m brought to whole panes: 0.571 m below and 0.629 above (chosen).
PANES = {
    "entry low": (16, 16, 717, 512, (5, 7)),
    "entry high": (757, 16, 717, 563, (5, 7)),
    "window": (1498, 16, 154, 237, (2, 3)),
    "cab": (1676, 16, 128, 340, None),
    "plain": (1828, 16, 96, 124, None),
}
BAR_WIDE = 0.08  # chosen
STRIPS = {"solar": (624, 880), "body": (912, 932), "pale": (940, 960), "grey": (968, 988), "dark": (996, 1016)}  # rows, from the bottom up
SOLAR_WIDE, SOLAR_LONG, GRID_WIDE, GRID_HIGH = 1.0, 2.0, 0.05, 0.01  # one panel (S); chosen

JSON_CHUNK = 0x4E4F534A  # "JSON", as a GLB marks its text

rng = np.random.default_rng(576)


# ================================================================ helpers
def twelve(a, z):
    """Twelve points, anticlockwise from above. Side 0 lies between the first two."""
    turns = np.radians(TURN + 360 / SIDES * (np.arange(SIDES) - 0.5))
    return [np.array([math.cos(t), math.sin(t), 0]) * a / math.cos(math.pi / SIDES) + [0, 0, z] for t in turns]


def side_way(k):
    """The outward direction of side k."""
    t = math.radians(TURN + 360 / SIDES * k)
    return np.array([math.cos(t), math.sin(t), 0.0])


def on_side(k, a, s, z):
    """A point on side k, a from the axis and s to the right of its middle as seen from outside."""
    way = side_way(k)
    return way * a + np.array([-way[1], way[0], 0]) * s + [0, 0, z]


def pane_uv(name, across, up):
    """A place on one of the drawn pieces of glass, both parts from 0 to 1."""
    left, foot, wide, high, _ = PANES[name]
    return ((left + across * wide) / SHEET_ACROSS, (foot + up * high) / SHEET_UP)


def solar_uv(across, up):
    """A place on the solar strip, across in panels and up from 0 to 1 over one row of them."""
    low, high = STRIPS["solar"]
    return (across * SOLAR_WIDE * PER_METRE / SHEET_ACROSS, (low + up * (high - low)) / SHEET_UP)


# The plain spot of the sheet for each material. The tile's own is its middle, where every face without texture lies.
SPOTS = {name: (0.5, sum(STRIPS[name]) / 2 / SHEET_UP) for name in ("body", "pale", "grey", "dark")}
SPOTS |= {"solar": solar_uv(0.5, 0.5), "glass": pane_uv("plain", 0.5, 0.5)}


def settle(solid):
    """Puts every face made without texture on its material's plain spot, the cab's glass on its ramp, and concrete at its tone."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material == "cab":
            uvs = [pane_uv("cab", 0.5, (solid.points[i][2] - SILL[0]) / (HEAD[0] - SILL[0])) for i in ids]
        elif material in SPOTS and all(tuple(uv) == (0.5, 0.5) for uv in uvs):
            uvs = [SPOTS[material]] * 3
        if material == "shaft":
            shades = [MIDDLE_TONE * shade for shade in shades]
        kept.append((ids, "dark" if material == "grey" else material, uvs, normals, shades))
    solid.triangles = kept
    return solid


def panel_tones(columns, rows, closed):
    """One tone a panel, as a part of the middle one, never that of a panel beside or below it. closed joins the last column to the first."""
    tones = np.full((columns, rows), -1)
    for i in range(columns):
        for j in range(rows):
            beside = {tones[i - 1, j] if i or closed else -1, tones[(i + 1) % columns, j] if closed else -1, tones[i, j - 1] if j else -1}
            tones[i, j] = rng.choice([t for t in range(len(TONES)) if t not in beside])
    return TONES[tones] / MIDDLE_TONE


def corners(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def lift(outline, z):
    return [np.array([p[0], p[1], z]) for p in outline]


def stack(name, rings, bands, foot, head):
    """A closed shape through loops with the same number of points, all anticlockwise from above.

    bands names the material between each two loops, or None for a band the caller closes. The loops may turn inward
    and down again, as a parapet does.
    """
    solid = Solid(name)
    for (low, high), material in zip(pairwise(rings), bands, strict=True):
        for i in range(len(low)) if material else ():
            j = (i + 1) % len(low)
            corner = [low[i], low[j], high[j], high[i]]
            solid.face(corner, material, shade=[ground_shade(p[2]) for p in corner])
    solid.face(rings[0][::-1], foot, shade=ground_shade(rings[0][0][2]))
    solid.face(rings[-1], head)
    return solid


def tray(name, outline, foot, top, roof):
    """A block with a flat roof behind a parapet, whose inner face leans out to the roof's edge."""
    rings = [lift(outline, z) for z in (foot, *GROUND_ROWS, top)] + [lift(inset(outline, THICK), top), lift(inset(outline, DECK_IN), roof)]
    return stack(name, rings, ["shaft"] * (len(GROUND_ROWS) + 1) + ["matt", "shaft"], "shaft", "matt")


def around(bearing, out):
    """A point on the roof by compass bearing and distance, with its outward and sideways directions."""
    t = math.radians(views.turn_of(bearing, AXIS))
    away = np.array([math.cos(t), math.sin(t)])
    return away * out, away, np.array([-away[1], away[0]])


def bar(name, centre, away, side, size, z, material, top=None):
    """An upright block turned to face away from the axis. size is its depth and its width."""
    deep, wide = away * size[0] / 2, side * size[1] / 2
    outline = [centre + deep - wide, centre + deep + wide, centre - deep + wide, centre - deep - wide]
    solid = prism(name, lift(outline, z[0]), lift(outline, z[1]), material)
    if top:
        solid.triangles = [(ids, top if normals[0][2] > 0.9 else own, uvs, normals, shades) for ids, own, uvs, normals, shades in solid.triangles]
    return solid


# ================================================================ tower
def build_shell():
    """Shaft, flare, collar, walkway, cab and roof deck: one closed shape, with nothing across it inside."""
    levels = [(SHAFT, z) for z in (SKIRT, *GROUND_ROWS, FLARE_FOOT)] + [(COLLAR, COLLAR_FOOT), (COLLAR, PARAPET)]
    levels += [(PARAPET_IN, PARAPET), (PARAPET_IN, WALKWAY), (EAVE[1], WALKWAY)]
    levels += [(a, z) for z, a in (EAVE, SILL, HEAD, RIM)] + [(RIM_IN, RIM[0]), (DECK[1], DECK[0])]
    bands = [None] * (len(GROUND_ROWS) + 1) + ["body", None, "matt", "body", "matt", "body", "body", "cab", "body", "matt", "body"]
    solid = stack("tower", [twelve(a, z) for a, z in levels], bands, "shaft", "matt")
    tones = panel_tones(SIDES, len(SHAFT_JOINTS) + 1, True)
    for k in range(SIDES):
        close_shaft_side(solid, k, tones[k])
        close_collar_side(solid, k)
    return solid


def close_shaft_side(solid, k, tones):
    """One side of the shaft: a tile to a course, with its level joint at the course's foot, and a tone for each."""
    rows = sorted({SKIRT, *GROUND_ROWS, *SHAFT_JOINTS, FLARE_FOOT})
    for low, high in pairwise(rows):
        course = sum(joint <= low for joint in SHAFT_JOINTS)
        foot = SHAFT_JOINTS[course - 1] if course else SHAFT_JOINTS[0] - SHAFT_FOOT_HIGH
        up = lambda z, foot=foot, tall=COURSE if course else SHAFT_FOOT_HIGH: (z - foot) / tall
        corner = [twelve(SHAFT, z)[i % SIDES] for i, z in ((k, low), (k + 1, low), (k + 1, high), (k, high))]
        uvs = [(EDGE, up(low)), (1 - EDGE, up(low)), (1 - EDGE, up(high)), (EDGE, up(high))]
        solid.face(corner, "shaft", uvs, None, [tones[course] * ground_shade(p[2]) for p in corner])


def close_collar_side(solid, k):
    """One side of the collar's wall, with its two sunk windows. No point is added to the wall's own four edges."""
    half = COLLAR * math.tan(math.pi / SIDES)
    (west_low, east_low), (west_high, east_high) = ([on_side(k, COLLAR, s, z) for s in (-half, half)] for z in (COLLAR_FOOT, PARAPET))
    foot, head = ([on_side(k, COLLAR, s, z) for s in WINDOW_S] for z in WINDOW_Z)
    solid.face([west_low, east_low, *foot[::-1]], "body")
    solid.face([east_high, west_high, *head], "body")
    solid.face([west_low, foot[0], head[0], west_high], "body")
    solid.face([foot[3], east_low, east_high, head[3]], "body")
    solid.face([foot[1], foot[2], head[2], head[1]], "body")
    for i, j in ((0, 1), (2, 3)):
        opening = [foot[i], foot[j], head[j], head[i]]
        s, z = (WINDOW_S[i] + JAMB_IN, WINDOW_S[j] - JAMB_IN), (WINDOW_Z[0] + SILL_RISE, WINDOW_Z[1])
        pane = [on_side(k, COLLAR - WINDOW_SINK, *p) for p in corners(s, z)]
        solid.face(pane, "glass")
        for m, tone in enumerate((0.95, 0.95, 0.8, 0.95)):
            n = (m + 1) % 4
            solid.face([opening[m], opening[n], pane[n], pane[m]], "body", shade=tone)


def leaning(name, low, high, section, slant):
    """A closed bar between two points, turned to face away from the axis. section is its depth and its width.

    slant is how much lower its foot ends on the side toward the axis.
    """
    away = normalised([low[0], low[1], 0])
    deep, wide = away * section[0] / 2, np.array([-away[1], away[0], 0]) * section[1] / 2
    on = (low - high) * slant / (high[2] - low[2])
    foot = [low + deep - wide, low + deep + wide, low - deep + wide + on, low - deep - wide + on]
    return prism(name, foot, [high + deep - wide, high + deep + wide, high - deep + wide, high - deep - wide], "dark")


def build_mullions():
    """A closed bar on each corner of the glass, and over it a second one that leans in to the ceiling."""
    made = []
    for low, high in zip(twelve(SILL[1], SILL[0]), twelve(HEAD[1], HEAD[0])):
        made.append(leaning("mullion", low - (high - low) * MULLION_FOOT / (HEAD[0] - SILL[0]), high, MULLION, 0))
    for low, high in zip(twelve(LEAN_FROM[1], LEAN_FROM[0]), twelve(LEAN_TO[1], LEAN_TO[0])):
        made.append(leaning("mullion to the ceiling", low, high, LEAN, LEAN_SLANT))
    return made


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the fascia all round."""
    levels = [CEILING_POINT, CEILING_FOLD, (CEILING, CEILING_A), (CEILING_TOP, CEILING_A)]
    return stack("ceiling", [twelve(a, z) for z, a in levels], ["dark"] * 3, "dark", "dark")


def build_lamp(bearing, pairs):
    """One red lamp straight on its post, or for comparison two on a cross arm."""
    centre, away, side = around(bearing, LAMP_OUT)
    if not pairs:
        # The post ends inside the ball.
        post = bar("lamp post", centre, away, side, (LAMP_POST, LAMP_POST), (RIM_FOOT, LAMP_Z - LAMP_SIZE / 2 + 0.05), "grey")
        return [post, ball("lamp", (*centre, LAMP_Z), LAMP_SIZE / 2, "lamp")]
    half = LAMP_POST / 2
    post = bar("lamp post", centre, away, side, (LAMP_POST, LAMP_POST), (RIM_FOOT, LAMP_Z - half - 0.005), "grey")
    arm = bar("lamp arm", centre, away, side, (LAMP_POST + 0.04, LAMP_APART), (LAMP_Z - half, LAMP_Z + half), "grey")
    return [post, arm, *(ball("lamp", (*(centre + s * side * LAMP_APART / 2), LAMP_Z), LAMP_SIZE / 2, "lamp") for s in (-1, 1))]


def build_rim(pairs):
    """Whips, lamps and the roof box."""
    made = []
    for bearing, tip in WHIPS:
        centre, away, side = around(bearing, WHIP_OUT)
        made.append(bar("whip", centre, away, side, (WHIP_THICK, WHIP_THICK), (RIM_FOOT, tip), "grey"))
    for bearing in LAMPS:
        made += build_lamp(bearing, pairs)
    (wide, deep), high, out, bearing = ROOF_BOX
    centre, _, _ = around(bearing, out)
    made.append(bar("roof box", centre, np.array([1.0, 0]), np.array([0, 1.0]), (wide, deep), (DECK[0] - 0.05, DECK[0] + high), "body", "matt"))
    return made


# ================================================================ base building
def front_cell(u, z):
    """The front wall at a point of its face: v of its front there, material and v of its back. None above its top."""
    if z > (DIP_TOP if DIP[0] < u < DIP[1] else FRONT_TOP):
        return None
    backed = BACKING_U[0] < u < BACKING_U[1]
    held = (part[2:] for part in FRONT_PARTS if part[0][0] < u < part[0][1] and part[1][0] < z < part[1][1])
    depth, material = next(held, (0.0, "shaft"))
    return FRONT_V[0] + depth, material, BACKING_V if backed else FRONT_V[1]


def panel_across(u):
    """A place along the front wall in panels, whole at every upright joint. The two halves are counted apart: from u -9.1 to the
    left and from 6.4 to the right, so that the odd widths between them fall inside the red frame."""
    if u > 0:
        joints = (FRONT_JOINTS_RIGHT[0] - FRONT_PANEL, *FRONT_JOINTS_RIGHT, FRONT_JOINTS_RIGHT[-1] + FRONT_PANEL)
        return 10 + float(np.interp(u, joints, range(len(joints))))
    joints = (FRONT_JOINTS_LEFT[0] - FRONT_PANEL, *FRONT_JOINTS_LEFT, FRONT_JOINTS_LEFT[-1] + FRONT_PANEL)
    return float(np.interp(u, joints, range(len(joints))))


def glass_at(u, z):
    """The drawing of the glass at a point of the front wall, and its extent along u and z."""
    if ENTRY_GLASS_U[0] < u < ENTRY_GLASS_U[1]:
        upper = z > ENTRY_GLASS_Z[1][0]
        return ("entry low", "entry high")[upper], ENTRY_GLASS_U, ENTRY_GLASS_Z[upper]
    middle = min(WINDOWS, key=lambda w: abs(w - u))
    return "window", (middle - RECESS_HALF, middle + RECESS_HALF), FRONT_WINDOW_Z


def front_look(u, z, depth, material, tones):
    """Texture of the front wall's cell round a point, as a function of a point, and the tone of its panel."""
    if material == "glass":
        name, (west, east), (low, high) = glass_at(u, z)
        return lambda p: pane_uv(name, (p[0] - west) / (east - west), (p[2] - low) / (high - low)), 1.0
    if material != "shaft" or depth or DIP[0] < u < DIP[1]:
        return lambda p: (0.5, 0.5), 1.0
    upper = z > FRONT_JOINT
    # Over the joint the tile ends just short of its own next joint, which would else show along the wall's top.
    up = (lambda h: 0.98 * (h - FRONT_JOINT) / (FRONT_TOP - FRONT_JOINT)) if upper else (lambda h: 1 - (FRONT_JOINT - h) / FRONT_FOOT_HIGH)
    column = int(panel_across(u))
    return lambda p: (panel_across(p[0]) - column, up(p[2])), tones[column, int(upper)]


def front_grid():
    """The front wall cut into cells wherever something starts or ends: the lines along u and z, and what each cell holds."""
    us = {*FRONT_U, *DIP, *BACKING_U, CANOPY[0][0], *FRONT_JOINTS_LEFT, *FRONT_JOINTS_RIGHT, *(u for part in FRONT_PARTS for u in part[0])}
    zs = {SKIRT, *GROUND_ROWS, CANOPY_TOP - CANOPY_THICK, CANOPY_TOP, DIP_TOP, FRONT_TOP, *(z for part in FRONT_PARTS for z in part[1])}
    us, zs = (sorted({round(x, 4) for x in lines}) for lines in (us, zs))
    cells = {}
    for i, (west, east) in enumerate(pairwise(us)):
        for j, (low, high) in enumerate(pairwise(zs)):
            cells[i, j] = front_cell((west + east) / 2, (low + high) / 2)
    return us, zs, {key: cell for key, cell in cells.items() if cell}


def build_front():
    """The wall before the block, wider than it, with the dip in its top over the entrance and everything sunk into it."""
    solid = Solid("front wall")
    us, zs, cells = front_grid()
    tones = panel_tones(20, 2, False)

    def across(i, j, near, far):
        """The points from near to far along v where line i meets line j: every depth a cell beside them starts or ends at."""
        beside = [cells[key] for key in ((i - 1, j - 1), (i, j - 1), (i - 1, j), (i, j)) if key in cells]
        found = {near, far, *(v for front, _, back in beside for v in (front, back))}
        return [(us[i], v, zs[j]) for v in sorted(found) if near <= v <= far]

    def shade(material, tone):
        return lambda p: 1.0 if material == "glass" else tone * ground_shade(p[2])

    for (i, j), (front, material, back) in cells.items():
        uv, tone = front_look((us[i] + us[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2, round(front - FRONT_V[0], 4), material, tones)
        for v, paint, way, look in ((front, material, -1, shade(material, tone)), (back, "shaft", 1, shade("shaft", 1.0))):
            corner = [(us[a], v, zs[b]) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            solid.face(corner, paint, [uv(p) for p in corner] if way < 0 else None, None, [look(p) for p in corner], (0, way, 0))
        for beside, one, two, facing in (
            ((i - 1, j), (i, j), (i, j + 1), (-1, 0, 0)),
            ((i + 1, j), (i + 1, j), (i + 1, j + 1), (1, 0, 0)),
            ((i, j - 1), (i, j), (i + 1, j), (0, 0, -1)),
            ((i, j + 1), (i, j + 1), (i + 1, j + 1), (0, 0, 1)),
        ):
            # This cell is closed sideways wherever the next one does not go on.
            plain = "matt" if facing[2] > 0 else "shaft"
            if beside not in cells:
                steps = [(front, back, plain, 1.0)]
            else:
                deeper, its_material, ends = cells[beside]
                reveal = "red" if its_material == "red" else material
                steps = [(front, deeper, reveal, 0.8 if facing[2] < 0 else 0.95), (ends, back, plain, 1.0)]
            for near, far, paint, tone in steps:
                if near < far:
                    solid.strip(across(*one, near, far), across(*two, near, far), paint, facing, shade=shade(paint, tone))
    return solid


def build_solar_rows():
    """The rows of panels on the block's roof: closed slabs from under the deck up, a little higher at the back, one panel deep."""
    made, slope = [], (SOLAR_Z[1] - SOLAR_Z[0]) / SOLAR_DEEP
    for row, runs in enumerate(SOLAR_ROWS):
        front = SOLAR_FRONT + SOLAR_EVERY * row
        top = lambda x, y, front=front: SOLAR_Z[0] + slope * (y - front)
        for run in runs:
            row_of = extrude("solar row", corners(run, (front, front + SOLAR_DEEP)), SOLAR_FOOT, top, "solar")
            wide = (run[1] - run[0]) / round((run[1] - run[0]) / SOLAR_WIDE)
            for n, (ids, material, uvs, normals, shades) in enumerate(row_of.triangles):
                if normals[0][2] > 0.9:
                    uvs = [solar_uv((x - run[0]) / wide, (y - front) / SOLAR_DEEP) for x, y, _ in (row_of.points[i] for i in ids)]
                    row_of.triangles[n] = (ids, material, uvs, normals, shades)
            made.append(row_of)
    return made


def build_block():
    """The main block: parapets on its ends and its back, a deck that falls to a valley, and no parapet along the front wall."""
    solid, foot = Solid("main block"), SKIRT - 0.03
    (west, east), (front, back), (edge, lip) = BLOCK_U, BLOCK_V, BLOCK_LIP
    # Inside the front wall the ends' parapets come down to the lip, and the lip ends on their leaning inner faces.
    inside = BACKING_V - 0.01
    lean = DECK_IN - (DECK_IN - THICK) * (lip - BLOCK_ROOF) / (BLOCK_TOP - BLOCK_ROOF)
    at = lambda x, y, z: np.array([x, y, z])
    shade = lambda p: ground_shade(p[2])
    rows = (foot, *GROUND_ROWS)
    heads = (
        ([at(west, front, lip), at(west + lean, front, lip), at(east - lean, front, lip), at(east, front, lip)], (0, -1, 0)),
        ([at(east, front, lip), at(east, inside, BLOCK_TOP), at(east, back, BLOCK_TOP)], (1, 0, 0)),
        ([at(east, back, BLOCK_TOP), at(west, back, BLOCK_TOP)], (0, 1, 0)),
        ([at(west, back, BLOCK_TOP), at(west, inside, BLOCK_TOP), at(west, front, lip)], (-1, 0, 0)),
    )
    for head, facing in heads:
        lines = [[at(*p[:2], z) for p in (head[0], head[-1])] for z in rows] + [head]
        for low, high in pairwise(lines):
            solid.strip(low, high, "shaft", facing, shade=shade)
    solid.face([at(x, y, foot) for x, y in corners(BLOCK_U, BLOCK_V)][::-1], "shaft", shade=ground_shade(foot))
    deck = [at(x, y, BLOCK_ROOF) for x, y in corners((west + DECK_IN, east - DECK_IN), (edge, back - DECK_IN))]
    valley = [at(u, VALLEY_V, VALLEY) for u in VALLEY_U]
    for picked in ((0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4)):
        solid.face([[*deck, *valley][i] for i in picked], "matt")
    solid.face([deck[0], deck[1], at(east - lean, front, lip), at(west + lean, front, lip)], "shaft", facing=(0, 1, 1))
    top_back = [at(x, back - THICK, BLOCK_TOP) for x in (west + THICK, east - THICK)]
    solid.face([deck[2], deck[3], *top_back], "shaft", facing=(0, -1, 1))
    solid.face([at(west, back, BLOCK_TOP), at(east, back, BLOCK_TOP), *top_back[::-1]], "matt", facing=(0, 0, 1))
    for x, way, near, far_corner, inner in ((west, 1, deck[0], deck[3], top_back[0]), (east, -1, deck[1], deck[2], top_back[1])):
        end = at(x + way * THICK, inside, BLOCK_TOP)
        low = at(x + way * lean, front, lip)
        solid.face([near, far_corner, inner, end, low], "shaft", facing=(way, 0, 1))
        solid.face([at(x, inside, BLOCK_TOP), end, inner, at(x, back, BLOCK_TOP)], "matt", facing=(0, 0, 1))
        solid.face([at(x, front, lip), low, end, at(x, inside, BLOCK_TOP)], "shaft", facing=(0, -1, 1))
    return solid


def build_base():
    """The block and what leans on it. Undersides of blocks that overlap lie 3 cm apart."""
    (west, east), (near, far), _ = ANNEX_LOW
    bend = (ANNEX_MIDDLE[0][0] + INTO, ANNEX_MIDDLE[1][1] - INTO)
    around_middle = [(west, near), (bend[0], near), bend, (east, bend[1]), (east, far), (west, far)]
    made = [
        build_block(),
        build_front(),
        *build_solar_rows(),
        tray("stair tower", corners(STAIR_U, STAIR_V), SKIRT - 0.06, STAIR_TOP, STAIR_ROOF),
        extrude("annex, low", around_middle, SKIRT - 0.09, ANNEX_LOW[2], "shaft", "matt"),
        box("annex, middle", *ANNEX_MIDDLE[:2], SKIRT - 0.12, ANNEX_MIDDLE[2], "shaft", "matt"),
        extrude("canopy", CANOPY, CANOPY_TOP - CANOPY_THICK, CANOPY_TOP, "shaft", "matt"),
        box("canopy wall", CANOPY_WALL_U, CANOPY_WALL_V, SKIRT, CANOPY_TOP - CANOPY_THICK, "shaft"),
    ]
    (west, east), (near, far), t = YARD_U, YARD_V, YARD_THICK
    yard = [(west, near), (west + t, near), (west + t, far - t), (east - t, far - t), (east - t, near), (east, near), (east, far), (west, far)]
    made.append(extrude("yard wall", yard, SKIRT, YARD_TOP, "shaft", "matt"))
    made += [box("plant box", u, YARD_BOX_V, SKIRT, YARD_BOX_TOP, "pale") for u in YARD_BOXES]
    return made


# ================================================================ shelters and curved wall
def shelter_posts(u):
    """Places of the posts: the first 2 m from each end, the rest evenly between."""
    gaps = max(1, round((u[1] - u[0] - 2 * POST_IN) / POST_EVERY))
    return np.linspace(u[0] + POST_IN, u[1] - POST_IN, gaps + 1)


def build_shelter(u, v, heights):
    """One tilted slab, higher toward the building, on a line of posts. Its top is cut into rows of panels."""
    high = lambda y: heights[0] + (heights[1] - heights[0]) * (y - v[0]) / (v[1] - v[0])
    at = lambda x, y, down=0.0: np.array([x, y, high(y) - down])
    lines, panels = np.linspace(*v, round((v[1] - v[0]) / SOLAR_LONG) + 1), round((u[1] - u[0]) / SOLAR_WIDE)
    solid = Solid("shelter")
    for near, back in pairwise(lines):
        corner = [at(x, y) for x, y in corners(u, (near, back))]
        solid.face(corner, "solar", [solar_uv(*p) for p in ((0, 0), (panels, 0), (panels, 1), (0, 1))])
        solid.face([at(x, y, SHELTER_THICK) for x, y in corners(u, (near, back))][::-1], "pale")
        for x, way in ((u[0], -1), (u[1], 1)):
            solid.face([at(x, near, SHELTER_THICK), at(x, back, SHELTER_THICK), at(x, back), at(x, near)], "pale", facing=(way, 0, 0))
    for y, way in ((v[0], -1), (v[1], 1)):
        solid.face([at(u[0], y, SHELTER_THICK), at(u[1], y, SHELTER_THICK), at(u[1], y), at(u[0], y)], "pale", facing=(0, way, 0))
    middle, half = sum(v) / 2, POST / 2
    foot = high(middle) - SHELTER_THICK / 2
    return [solid, *(box("shelter post", (x - half, x + half), (middle - half, middle + half), SKIRT, foot, "pale") for x in shelter_posts(u))]


def wall_line():
    """The curved wall's middle line: evenly spaced points on the smoothest curve that keeps within WALL_WITHIN of the brief's."""
    given = np.array(WALL, float)
    along = np.append(0, np.cumsum(np.linalg.norm(np.diff(given, axis=0), axis=1)))
    n = WALL_STEPS + 1
    place = along / along[-1] * (n - 1)
    first = np.minimum(place.astype(int), n - 2)
    pick = np.zeros((len(given), n))
    pick[np.arange(len(given)), first] = 1 - (place - first)
    pick[np.arange(len(given)), first + 1] += place - first
    bend = np.diff(np.eye(n), 3, axis=0)
    for stiff in np.geomspace(1e4, 1e-3, 60):
        line = np.linalg.solve(pick.T @ pick + stiff * bend.T @ bend, pick.T @ given)
        if np.linalg.norm(pick @ line - given, axis=1).max() <= WALL_WITHIN:
            return line
    raise ValueError("no smooth curve keeps to the curved wall's points")


def build_wall():
    solid, line = Solid("curved wall"), wall_line()
    along = normalised(np.gradient(line, axis=0))
    out = np.column_stack([-along[:, 1], along[:, 0]])  # toward the marsh
    rows = [WALL_SKIRT, *GROUND_ROWS, WALL_TOP]
    side = lambda k, way, z: np.array([*(line[k] + way * out[k] * WALL_THICK / 2), z])
    turned = lambda k, way: np.array([*(way * out[k]), 0])
    for k in range(len(line) - 1):
        n = k + 1
        for way in (1, -1):
            for low, high in pairwise(rows):
                corner = [side(k, way, low), side(n, way, low), side(n, way, high), side(k, way, high)]
                solid.face(
                    corner,
                    "shaft",
                    None,
                    [turned(k, way), turned(n, way), turned(n, way), turned(k, way)],
                    [ground_shade(p[2]) for p in corner],
                    turned(k, way),
                )
        for z, up in ((rows[0], -1), (rows[-1], 1)):
            solid.face([side(k, 1, z), side(n, 1, z), side(n, -1, z), side(k, -1, z)], "shaft", None, None, ground_shade(z), (0, 0, up))
    for k, way in ((0, -1), (len(line) - 1, 1)):
        for low, high in pairwise(rows):
            corner = [side(k, 1, low), side(k, -1, low), side(k, -1, high), side(k, 1, high)]
            solid.face(corner, "shaft", None, None, [ground_shade(p[2]) for p in corner], (*(way * along[k]), 0))
    return solid


# ================================================================ images and materials
def soft_noise(high, wide, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways. Its patches are about reach pixels across."""
    up, along = np.fft.fftfreq(high) * high, np.fft.fftfreq(wide) * wide
    fall = np.exp(-((up[:, None] * reach / high) ** 2 + (along[None, :] * reach / wide) ** 2) / 2)
    fall[(np.abs(up) < 3)[:, None] & (np.abs(along) < 3)[None, :]] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((high, wide))) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def draw_tile():
    """One panel of concrete with a level joint at its foot and an upright one at its side: colour and relief."""
    across, up = (textures.line(size, 0, JOINT_WIDE / 2 * size / metres - 1, 2) for size, metres in ((TILE_ACROSS, FRONT_PANEL), (TILE_UP, COURSE)))
    joint = np.maximum(across[None, :], up[:, None])
    face = textures.to_linear(textures.rgb(PAINTS["shaft"][1])) / MIDDLE_TONE
    colour = textures.to_srgb(face * (1 + 0.012 * soft_noise(TILE_UP, TILE_ACROSS, 60)[:, :, None]))
    colour[TILE_UP // 2 - 3 : TILE_UP // 2 + 3, TILE_ACROSS // 2 - 3 : TILE_ACROSS // 2 + 3] = textures.to_srgb(face)  # the plain spot
    return textures.blend(colour, textures.to_srgb(face) * JOINT, joint), textures.normal_map(-JOINT_DEEP * joint, FRONT_PANEL, COURSE)


def bars(wide, high, panes):
    """How much of a pale bar covers each pixel of a piece of glass: one round every pane, half of it at the edges."""
    if not panes:
        return np.zeros((high, wide))
    half = BAR_WIDE / 2 * PER_METRE
    lines = [np.max([textures.line(size, size * k / count, half - 1, 1) for k in range(count)], axis=0) for size, count in zip((wide, high), panes)]
    return np.maximum(lines[0][None, :], lines[1][:, None])


def draw_panes(colour, glow):
    """Every kind of glass, with its bars and its light at night. The bars have no relief: on glass this smooth its edges glint."""
    for name, (left, foot, wide, high, panes) in PANES.items():
        bar_on = bars(wide, high, panes)
        up = np.linspace(0, 1, high)[:, None, None] * np.ones((1, wide, 1))
        face, light = textures.blank(wide, high, textures.rgb(PAINTS["glass"][1])), np.zeros((high, wide, 3))
        if name == "cab":
            face = textures.rgb(PAINTS["cab"][1]) * (1 - up) + textures.rgb(CAB_HEAD) * up
            light = np.array(CAB_LIGHT[0]) * (1 - up) + np.array(CAB_LIGHT[1]) * up
        if name == "entry low":
            light[bar_on == 0] = ENTRY_LIGHT
        spot = (slice(foot - GUTTER, foot + high + GUTTER), slice(left - GUTTER, left + wide + GUTTER))
        for sheet, drawn in ((colour, textures.blend(face, textures.rgb(BAR), bar_on)), (glow, light)):
            sheet[spot] = np.pad(drawn, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")


def draw_sheet():
    """The sheet of glass, solar grid and plain strips: colour, relief and light at night."""
    colour, glow = textures.blank(SHEET_ACROSS, SHEET_UP, textures.rgb(PAINTS["glass"][1])), np.zeros((SHEET_UP, SHEET_ACROSS, 3))
    bump = textures.blank(SHEET_ACROSS, SHEET_UP, (0.5, 0.5, 1.0))
    draw_panes(colour, glow)

    # The grid runs on into the gutters on both sides, as it does on a shelter from one row of panels to the next.
    low, high = STRIPS["solar"]
    count, half = round(SHEET_ACROSS / PER_METRE / SOLAR_WIDE), GRID_WIDE / 2 * PER_METRE
    across = np.max([textures.line(SHEET_ACROSS, SHEET_ACROSS * k / count, half - 1, 2) for k in range(count)], axis=0)
    grid = np.maximum(across[None, :], textures.line(high - low, 0, half - 1, 2)[:, None])
    relief = textures.normal_map(GRID_HIGH * grid, SHEET_ACROSS / PER_METRE, SOLAR_LONG)
    solar = textures.blend(textures.blank(SHEET_ACROSS, high - low, textures.rgb(PAINTS["solar"][1])), textures.rgb(GRID), grid)
    first = min(foot for foot, _ in STRIPS.values() if foot > high) - 2 * GUTTER + 4  # where the plain strips begin
    rows = np.arange(low - 2 * GUTTER, first)
    colour[rows], bump[rows] = solar[(rows - low) % (high - low)], relief[(rows - low) % (high - low)]

    plain = [(STRIPS[name], GREY if name == "grey" else PAINTS[name][1]) for name in ("body", "pale", "grey", "dark")]
    for (_, high), paint in reversed(plain):  # each fills the gap below it too
        colour[first : high + 4] = textures.rgb(paint)
    colour[plain[-1][0][1] :] = textures.rgb(plain[-1][1])
    return colour, bump, textures.to_srgb(glow)


def make_materials():
    """The tile is the shaft's and the walls' alone. What has a relief on the sheet reads its normal map, the rest its colours only."""
    drawn = {"tile": draw_tile(), "sheet": draw_sheet()}
    made = {f"{name}_{kind}": textures.image(f"{name}_{kind}", pixels, data=kind == "normal")
            for name, pictures in drawn.items() for kind, pixels in zip(("colour", "normal", "glow"), pictures)}  # fmt: skip
    tile = {"base": made["tile_colour"], "normal": made["tile_normal"]}
    sheet = {"base": made["sheet_colour"]}
    raised = {**sheet, "normal": made["sheet_normal"]}
    images = {
        "shaft": tile,
        "solar": raised,
        "glass": {**sheet, "glow_image": made["sheet_glow"]},
        "cab": {**sheet, "glow_image": made["sheet_glow"]},
    }
    images |= {"body": sheet, "pale": sheet, "dark": sheet, "lamp": {"glow": RED_LIGHT}}
    # A picture holds its colours already, and the material's own colour would be multiplied into it.
    pure = lambda key, colour: "#FFFFFF" if "base" in images.get(key, {}) else colour
    return {
        key: textures.material(name, pure(key, colour), rough, reflection=shine, **images.get(key, {}))
        for key, (name, colour, rough, shine) in PAINTS.items()
    }


def build(lamp_pairs):
    solids = [build_shell(), *build_mullions(), build_ceiling(), *build_rim(lamp_pairs), *build_base(), build_wall()]
    for shelter in SHELTERS.values():
        solids += build_shelter(*shelter)
    return to_object("koak tower", [settle(solid) for solid in solids], make_materials())


def set_panes_apart(path):
    """Moves the cab's panes in a finished GLB onto a node of their own, and lays the same panes in clear glass on a second one.

    Only the list of nodes, meshes and materials changes: both read the same corners, and the block of numbers and images stays as it is.
    """
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    tree, rest = json.loads(raw[20 : 20 + size]), raw[20 + size :]
    dark, whole = next(i for i, m in enumerate(tree["materials"]) if m["name"] == DARK_PANES), tree["meshes"][0]
    panes = next(part for part in whole["primitives"] if part["material"] == dark)
    whole["primitives"].remove(panes)
    paint = {"baseColorFactor": [CLEAR_GREY] * 3 + [CLEAR_COVER], "metallicFactor": 0, "roughnessFactor": CLEAR_ROUGH}
    tree["materials"].append({"name": CLEAR_PANES, "alphaMode": "BLEND", "pbrMetallicRoughness": paint})
    bare = {name: panes["attributes"][name] for name in ("POSITION", "NORMAL")}
    for name, part in ((DARK_PANES, panes), (CLEAR_PANES, {**panes, "attributes": bare, "material": len(tree["materials"]) - 1})):
        tree["meshes"].append({"name": name, "primitives": [part]})
        tree["nodes"].append({"name": name, "mesh": len(tree["meshes"]) - 1})
        tree["scenes"][0]["nodes"].append(len(tree["nodes"]) - 1)
    text = json.dumps(tree, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(raw[:8] + struct.pack("<III", 20 + len(text) + len(rest), len(text), JSON_CHUNK) + text + rest)


# ================================================================ measures
def without_clear_panes(model):
    """The same model as the app draws it with the dark glass. Every measure but those of the clear panes is taken on it."""
    made = copy.copy(model)
    kept = model.material != model.material_named(CLEAR_PANES)
    for name in ("corners", "normals", "uvs", "colours", "material"):
        setattr(made, name, getattr(model, name)[kept])
    made.materials = [m for m in model.materials if m["name"] != CLEAR_PANES]  # the last of them, so the others keep their numbers
    made.json = model.json | {"meshes": [m for m in model.json["meshes"] if m["name"] != CLEAR_PANES]}
    return made


def measure_panes(report, model):
    """Both kinds of panes: nodes side by side, the same corners, and the clear one's material."""
    nodes, roots = model.json["nodes"], model.json["scenes"][0]["nodes"]
    for name in (DARK_PANES, CLEAR_PANES):
        mine = [i for i, n in enumerate(nodes) if n["name"] == name]
        report.near(f"nodes named {name}, at the top of the scene and with nothing below them", len(mine), 1, 0)
        report.near(f"{name}: of them so placed", sum(i in roots and "children" not in nodes[i] for i in mine), 1, 0)
        parts = model.json["meshes"][nodes[mine[0]]["mesh"]]["primitives"]
        report.near(f"{name}: its materials are {name} alone", int([model.materials[p["material"]]["name"] for p in parts] == [name]), 1, 0)
    dark, clear = (model.material == model.material_named(name) for name in (DARK_PANES, CLEAR_PANES))
    report.near("faces of the clear panes", int(clear.sum()), 2 * SIDES, 0)
    same = np.array_equal(model.corners[dark], model.corners[clear]) and np.array_equal(model.normals[dark], model.normals[clear])
    report.near("clear panes with the corners and normals of the dark ones", int(same), 1, 0)
    made = model.materials[model.material_named(CLEAR_PANES)]
    *grey, cover = made["pbrMetallicRoughness"]["baseColorFactor"]
    report.near("clear panes: part of the light they let through", 1 - cover, 0.6, 0.02)
    report.at_most("clear panes: spread of the three colours", max(grey) - min(grey), 0)
    plain = made["alphaMode"] == "BLEND" and not {"emissiveFactor", "emissiveTexture"} & set(made) and not made.get("doubleSided", False)
    report.near("clear panes: blended, single-sided and without a glow", int(plain), 1, 0)
    report.near("materials with the clear panes'", len(model.materials), 11, 0)


def far(probe, k, z, shift=0.0):
    """How far from the axis the middle of side k stands at a height, met from outside."""
    way = side_way(k)
    start = way * 12 + [0, 0, z] + shift * np.array([-way[1], way[0], 0])
    hit = probe.hit(start, -way)
    return float(hit[0] @ way)


def top_at(probe, x, y):
    return float(probe.hit((x, y, 90), (0, 0, -1))[0][2])


def measure_box(report, model):
    points = model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    for name, value, target in (
        ("bounding box, X from", low[0], -69.6), ("bounding box, X to", high[0], 73.2),
        ("bounding box, Y from", low[1], -42.2), ("bounding box, Y to", high[1], 15.4),
        ("bounding box, lowest", low[2], -5.0), ("bounding box, highest", high[2], 76.0),
    ):  # fmt: skip
        report.near(name, value, target, max(0.25, 0.01 * abs(target)))


def measure_tower_levels(report, model, probe):
    for z in (20, 35, 50):
        across = [far(probe, k, z) + far(probe, k + 6, z) for k in range(6)]
        report.size(f"shaft at {z} m, widest pair of sides", max(across), 9.81)
        report.size(f"shaft at {z} m, narrowest pair of sides", min(across), 9.81)
    p = model.corners
    unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    from_axis = np.linalg.norm(p[:, :, :2], axis=2)
    shaft = (from_axis.min(1) > 4.9) & (from_axis.max(1) < 5.2) & (np.abs(unit[:, 2]) < 0.01) & (p[:, :, 2].max(1) < FLARE_FOOT + 0.01)
    shaft &= np.ptp(p[:, :, 2], axis=1) > 2
    turns = np.degrees(np.arctan2(unit[shaft, 1], unit[shaft, 0]))
    report.near("sides of the shaft", len({round(t) for t in turns}), SIDES, 0)
    report.near("direction of the side nearest +X, degrees", turns[np.abs(turns).argmin()], TURN, 0.2)
    for name, z, target in (
        ("flare at 57.55 m", 57.55, 6.46),
        ("collar at 62 m", 62, COLLAR),
        ("glass at the sill", 67.56, 4.4),
        ("glass at the head", 70.04, 5.3),
    ):
        report.size(f"{name}, a", np.mean([far(probe, k, z, 1.0) for k in range(SIDES)]), target)
    way = side_way(0)
    for name, a, target in (("parapet", 7.9, PARAPET), ("walkway", 7.0, WALKWAY), ("roof deck", 4.0, DECK[0]), ("rim", 5.5, RIM[0])):
        report.size(name, top_at(probe, *(way * a)[:2]), target)
    cab = model.corners[model.material == model.material_named("cab_glass")]
    report.near("cab panes", len({tuple(np.round(n, 2)) for n in normalised(np.cross(cab[:, 1] - cab[:, 0], cab[:, 2] - cab[:, 0]))}), 12, 0)
    touching = []
    for name in ("cab_glass", "body_panel"):
        points = model.corners[model.material == model.material_named(name)].reshape(-1, 3)
        touching.append({tuple(np.round(p, 3)) for p in points if abs(p[2] - SILL[0]) < 0.01})
    report.near("corners shared by glass and sloped roof", len(touching[0] & touching[1]), 12, 0)


def measure_rim(report, model):
    parts = measure.shells(model)
    kind = lambda p: model.materials[model.material[p["triangles"][0]]]["name"]
    body = lambda p: model.corners[p["triangles"]].reshape(-1, 3)
    whips = [body(p) for p in parts if kind(p) == "dark_gap" and np.ptp(body(p)[:, 2]) > 3]
    tips = [w[:, 2].max() for w in whips]
    report.near("whips", len(whips), 14, 0)
    report.near("lowest whip tip", min(tips), 75.2, 0.1)
    report.near("highest whip tip", max(tips), 76.0, 0.1)
    report.near("whips, farthest from 5.5 m off the axis", max(abs(np.linalg.norm(w.mean(0)[:2]) - WHIP_OUT) for w in whips), 0, 0.02)
    found = {round((AXIS - math.degrees(math.atan2(*w.mean(0)[1::-1]))) % 360): w[:, 2].max() for w in whips}
    report.near("whips on their bearing with their own tip", sum(abs(found.get(b, 0) - z) < 0.01 for b, z in WHIPS), 14, 0)
    lamps = [body(p) for p in parts if kind(p) == "obstruction_light"]
    report.near("red lamps", len(lamps), len(LAMPS), 0)
    middles = [(q.min(0) + q.max(0)) / 2 for q in lamps]
    report.near("lamps, farthest centre from 73.4 m", max(abs(m[2] - LAMP_Z) for m in middles), 0, 0.01)
    report.near("lamps, farthest size from 0.5 m", max(abs(np.ptp(q[:, 2]) - LAMP_SIZE) for q in lamps), 0, 0.02)
    places = [(*around(b, LAMP_OUT)[0], LAMP_Z) for b in LAMPS]
    off = [min(np.linalg.norm(m - p) for m in middles) for p in places]
    report.near("lamps, farthest from 5.45 m out on bearings 66, 156, 246 and 336", max(off), 0, 0.02)


def measure_base(report, model, probe):
    for u, target in ((-20, 11.95), (-1, 11.5), (20, 11.95)):
        for v in (-18.05, -17.8):
            report.near(f"front wall's top at u {u}, v {v}", top_at(probe, u, v), target, 0.02)
    for u, v, target in ((0, VALLEY_V, VALLEY), (0, -17.55, BLOCK_ROOF), (BLOCK_U[1] - 0.65, VALLEY_V, BLOCK_ROOF)):
        report.near(f"main block, deck at u {u:g}, v {v}", top_at(probe, u, v), target, 0.02)
    report.near("front wall, outer face at u 14.9", probe.hit((14.0, -40, 8), (0, 1, 0))[0][1], -18.2, 0.1)
    for name, x, y, target in (
        ("main block, parapet at the back", 12, -3.65, BLOCK_TOP), ("main block, parapet at the end", 21.2, -10, BLOCK_TOP),
        ("canopy", -8, -19.5, CANOPY_TOP),
        ("canopy, narrow part", 5, -19.8, CANOPY_TOP), ("stair tower, wall", -19.55, 0, STAIR_TOP), ("stair tower, roof", -18, 0, STAIR_ROOF),
        ("annex, low", -12, 1, 5.1), ("annex, middle", -12, -2.5, 8.55), ("yard wall", 17, 3.22, 2.5), ("plant box", 15.7, 0, 2.2),
        ("curved wall at u 0", 0, 15.2, 2.1),
    ):  # fmt: skip
        report.near(name, top_at(probe, x, y), target, 0.1)
    for y, side, target in ((-10, 1, 21.35), (-10, -1, -24.1)):
        report.near(f"main block, end at u {target}", probe.hit((side * 40, y, 6), (-side, 0, 0))[0][0], target, 0.1)
    for name, (u, v, heights) in SHELTERS.items():
        for y, target, edge in ((v[0] + 0.01, heights[0], "front"), (v[1] - 0.01, heights[1], "back")):
            report.near(f"shelter {name}, {edge} edge", top_at(probe, sum(u) / 2 + 1, y), target, 0.1)


def measure_collar(report, probe):
    """The windows of the collar: two panes a side behind the wall's face, with the wall all round them."""
    panes, sunk, wall = 0, [], 0
    for k in range(SIDES):
        looks = lambda s, z, k=k: probe.hit(on_side(k, 12, s, z), -side_way(k))
        for s in (-0.44, 0.44):
            point, name, _ = looks(s, 62.3)
            panes += name == "base_glass"
            sunk.append(COLLAR - point @ side_way(k))
        around_it = [(s, z) for s in (-0.44, 0.44) for z in (61.67, 62.83)] + [(-0.83, 62.3), (0, 62.3), (0.83, 62.3)]
        hits = [looks(s, z) for s, z in around_it]
        wall += sum(name == "body_panel" and abs(point @ side_way(k) - COLLAR) < 0.005 for point, name, _ in hits)
    report.near("collar windows, panes", panes, 24, 0)
    report.near("collar windows, least sunk", min(sunk), WINDOW_SINK, 0.005)
    report.near("collar windows, most sunk", max(sunk), WINDOW_SINK, 0.005)
    report.near("collar windows, places round them and between two panes that are wall", wall, 7 * SIDES, 0)


def measure_front(report, model, probe):
    """What the front wall shows at chosen places, and how deep it lies there."""
    red, wall, glass = "entry_red", "shaft_panel", "base_glass"
    places = [(-21.85, 6.5, glass, SINK), (-9.1, 6.5, red, SINK), (-1, 6.5, glass, ENTRY_SINK), (14.9, 6.5, wall, SINK)]  # brief
    places += [(-1, 2, glass, ENTRY_SINK), (-17.6, 6.5, glass, SINK), (-17.6, 5, wall, SINK), (-17.6, 7.9, wall, 0), (-9.1, 5.6, wall, 0)]
    places += [(RED_RECESS, 7.6, red, SINK), (RED_RECESS, 1, red, SINK), (RED_RECESS, 7.9, wall, 0), (-8, 2, red, 0), (-11, 5.6, wall, 0)]
    places += [(-5, 8, red, 0), (2, 10.9, red, 0), (-1, 5, red, 0), (-1, 11.35, wall, 0), (3, 8, wall, 0), (-14.2, 2, wall, 0)]
    for u, z, material, depth in places:
        # Under the canopy the ray starts behind its top's front edge; the canopy itself hides 4.8 to 5.2 m.
        # And 1 cm to the right, off the line where two cells of the wall meet.
        point, name, _ = probe.hit((u + 0.01, FRONT_V[0] - (0.0001 if CANOPY_TOP - CANOPY_THICK < z < CANOPY_TOP else 0.9), z), (0, 1, 0))
        report.near(f"front wall at u {u}, height {z}: {name}, sunk", point[1] - FRONT_V[0], depth, 0.005)
        report.near(f"front wall at u {u}, height {z}: is {material}", int(name == material), 1, 0)
    sunk = [probe.hit((u + 0.01, FRONT_V[0] - 0.9, 3), (0, 1, 0))[0][1] - FRONT_V[0] for u in RECESSES]
    report.near("front wall, recesses sunk 0.20 m at 3 m", sum(abs(d - SINK) < 0.005 for d in sunk), 11, 0)
    p = model.corners
    is_red = (model.material == model.material_named(red)) & (p[:, :, 2].min(1) >= -0.01)
    hidden = (p[:, :, 2].min(1) > CANOPY_TOP - CANOPY_THICK - 0.01) & (p[:, :, 2].max(1) < CANOPY_TOP + 0.01)
    hidden &= (p[:, :, 0].min(1) > CANOPY[0][0] - 0.01) & (p[:, :, 0].max(1) < DIP[1] + 0.01)
    report.at_most("entry_red seen from outside, square metres", measure.areas(model)[is_red & ~hidden].sum(), 110)


def measure_roof(report, model, probe):
    """The rows of panels on the block's roof, and the gap to the shaft."""
    slabs = [model.corners[p["triangles"]].reshape(-1, 3) for p in measure.shells(model)
             if set(model.material[p["triangles"]]) == {model.material_named("solar_panel")}]  # fmt: skip
    fronts, backs = (sorted({round(float(way(s[:, 1])), 3) for s in slabs}) for way in (np.min, np.max))
    report.near("solar rows on the roof", len(fronts), 6, 0)
    report.near("solar rows, front of the first", fronts[0], -16.3, 0.01)  # these three: brief, L
    report.near("solar rows, step, farthest from 1.90 m", max(abs(b - a - 1.90) for a, b in pairwise(fronts)), 0, 0.005)
    report.near("solar rows, back of the last", backs[-1], -5.3, 0.01)
    right = 0
    for row, runs in enumerate(SOLAR_ROWS):
        front = SOLAR_FRONT + SOLAR_EVERY * row
        for run in runs:
            back = front + SOLAR_DEEP
            ends = [probe.hit((u, v, 12), (0, 0, -1))[0][2] for u in (run[0] + 0.01, run[1] - 0.01) for v in (front + 0.01, back - 0.01)]
            right += np.allclose(ends, SOLAR_Z * 2, atol=0.01)
    report.near("solar rows on the roof, pieces at their place and height", int(right), sum(len(runs) for runs in SOLAR_ROWS), 0)
    middles = SOLAR_FRONT + SOLAR_EVERY * np.arange(len(SOLAR_ROWS)) + SOLAR_DEEP / 2
    bare = [[probe.hit((u, v, 12), (0, 0, -1))[0][2] < SOLAR_Z[0] - 0.1 for v in middles] for u in (-15, 8, -4.3, -2)]
    for name, row, target in zip(("u -15", "u 8", "u -4.3", "u -2"), bare, ([1, 1, 1, 0, 0, 0], [1, 1, 1, 0, 0, 0], [1] * 6, [0, 0, 0, 0, 0, 1])):
        report.near(f"solar rows with a gap at {name}, as the lidar has them", int(np.array_equal(row, target)), 1, 0)
    nearest = min(twelve(SHAFT, 0), key=lambda p: p[1])
    report.at_least("last solar row, gap to the shaft's nearest corner, m", nearest[1] - backs[-1], 0.10)
    line = np.array(WALL)
    along = normalised(np.gradient(line, axis=0))
    line[0], line[-1] = line[0] + 0.2 * along[0], line[-1] - 0.2 * along[-1]
    side = np.column_stack([-along[:, 1], along[:, 0]]) * (WALL_THICK / 2 - 0.06)
    on = sum(abs(top_at(probe, *(p + way * q)) - WALL_TOP) < 0.01 for p, q in zip(line, side) for way in (1, -1))
    report.near("curved wall, sides of its middle line that lie within 0.06 m of the lidar's points", on, 2 * len(WALL), 0)


def look_from(probe, eye, turn, up):
    """The first thing within 15 m of the eye in a direction, in degrees."""
    t, e = math.radians(turn), math.radians(up)
    return probe.hit((0, 0, eye), (math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)), 15)


def is_bar_or_ceiling(hit):
    return hit[1] == "dark_gap" and np.linalg.norm(hit[0][:2]) < 5.7 and hit[0][2] < CEILING_POINT[0] + 0.01


def measure_levels(report, model, probe):
    """The ceiling's slopes, and every level face of the model that lies hidden close behind an outer wall."""
    way = side_way(3)
    for a, target in ((0.2, 71.14), (2, 70.99), (4.7, 70.53)):
        report.near(f"ceiling {a} m from the axis", probe.hit((*(way * a)[:2], 69), (0, 0, 1))[0][2], target, 0.02)
    # The tops of the block's end and back parapets go on into the front wall and the shaft: wall tops do not count (brief).
    p, inside_shaft = model.corners, SHAFT / math.cos(math.pi / SIDES)
    own_top = lambda u, v, z: z > BLOCK_TOP and (min(u - BLOCK_U[0], BLOCK_U[1] - u) < THICK or math.hypot(u, v) < inside_shaft)
    base = [spot for distance, spot, t in measure.hidden_levels(report, model, LEVELS_LEFT) if distance < 0.55
            and 8.6 < spot[2] < FRONT_TOP and FRONT_V[0] < spot[1] < STAIR_V[1] and not own_top(*spot)
            and np.cross(p[t, 1] - p[t, 0], p[t, 2] - p[t, 0])[2] > 0]  # fmt: skip
    report.near("upward faces of block, front wall and stair tower within 0.55 m behind an outer wall", len(base), 0, 0)


def measure_view(report, model, probe):
    """What stands before the controller's eye: bars and ceiling, and nothing else of the cab, from both heights."""
    for eye, low in ((EYE, -23), (EYE_RULED, -11), (EYE_UNFLATTENED, 0)):
        seen = [look_from(probe, eye, turn, up) for turn in range(0, 360, 2) for up in range(low, 90)]
        wrong = sorted({f"{h[1]} at {h[0][2]:.0f} m" for h in seen if h and not is_bar_or_ceiling(h)})
        report.near(f"rays from {eye} m, {low} to 89 degrees, that meet anything but bars and ceiling: {wrong}", len(wrong), 0, 0)
        edge = math.degrees(math.atan2(CEILING - eye, CEILING_A)) + 1
        open_sky = [look_from(probe, eye, turn, up) is None for turn in range(0, 360, 2) for up in np.arange(edge, 90, 2)]
        report.near(f"rays from {eye} m, over the ceiling's edge at {edge - 1:.0f} degrees, that miss it", sum(open_sky), 0, 0)
    deck = lambda p: np.linalg.norm(p[:2]) > 6.15 and WALKWAY - 0.01 <= p[2] <= PARAPET + 0.01
    for eye, first, last in ((EYE, 27, 40), (EYE_RULED, 13, 33), (EYE_UNFLATTENED, 2, 25)):
        seen = [look_from(probe, eye, turn, -down) for turn in range(0, 360, 2) for down in range(first, last + 1)]
        wrong = sum(1 for h in seen if h and not deck(h[0]) and not is_bar_or_ceiling(h))
        report.near(f"rays from {eye} m, {first} to {last} below, that meet anything but walkway, parapet and bars", wrong, 0, 0)
    p = model.corners
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    out, low, high = np.linalg.norm(p[:, :, :2], axis=2).max(1), p[:, :, 2].min(1), p[:, :, 2].max(1)
    cab = (out < 6.5) & (low >= FLARE_FOOT - 0.3) & (high <= 70.4) & (model.material != model.material_named("dark_gap"))
    collar = (out < 8.4) & (low > FLARE_FOOT - 0.1) & (high < WALKWAY)
    for eye in EYES:
        front = np.einsum("ij,ij->i", normal, np.array([0, 0, eye]) - p[:, 0]) > 1e-6
        report.near(f"faces turned to the eye at {eye} m within the cab's foot, 55 to 70.4 m, bars apart", int((cab & front).sum()), 0, 0)
        report.near(f"faces of flare, collar and its windows turned to the eye at {eye} m", int((collar & front).sum()), 0, 0)


def measure_bars(report, probe):
    """Every corner of the cab has a bar, which seen from the eye runs on to the ceiling without a gap or a kink."""
    foot, head = twelve(SILL[1], SILL[0] + 0.02), twelve(HEAD[1], HEAD[0])
    middle = [(a + b) / 2 for a, b in zip(foot, head)]
    outside = [probe.hit(p * [2, 2, 1], p * [-1, -1, 0]) for p in middle]
    report.near("bars on the cab's corners, seen from outside", sum(h[1] == "dark_gap" for h in outside), 12, 0)
    second = list(zip(twelve(LEAN_FROM[1], LEAN_FROM[0]), twelve(CEILING_A, CEILING)))
    for eye in EYES:
        whole = 0
        for k in range(SIDES):
            sideways = np.array([-foot[k][1], foot[k][0], 0]) / np.linalg.norm(foot[k][:2])
            aims = [
                a + t * (b - a) + s * sideways for a, b in ((foot[k], head[k]), second[k]) for t in np.linspace(0, 1, 9) for s in (-0.05, 0, 0.05)
            ]
            hits = [probe.hit((0, 0, eye), aim - [0, 0, eye], 15) for aim in aims]
            whole += all(h and is_bar_or_ceiling(h) for h in hits)
        report.near(f"bars that reach the ceiling without a gap, seen from {eye} m", whole, 12, 0)


class Look:
    """Reads the finished file's colours at a point the probe has met, in linear light."""

    def __init__(self, model):
        self.model, self.pictures = model, [textures.to_linear(model.picture(i)) for i in range(len(model.images))]

    def _at(self, triangle, point, texture):
        """The vertex colour there, and the picture's colour, or 1 without one."""
        weights = np.linalg.lstsq(np.column_stack(self.model.corners[triangle]), point, rcond=None)[0]
        shade = weights @ self.model.colours[triangle]
        if not texture:
            return shade, 1.0
        picture = self.pictures[self.model.json["textures"][texture["index"]]["source"]]
        (u, v), (height, width) = weights @ self.model.uvs[triangle] % 1, picture.shape[:2]
        return shade, picture[min(int((1 - v) * height), height - 1), min(int(u * width), width - 1)]

    def base(self, hit):
        paint = self.model.materials[self.model.material[hit[2]]]["pbrMetallicRoughness"]
        shade, drawn = self._at(hit[2], hit[0], paint.get("baseColorTexture"))
        return np.array(paint.get("baseColorFactor", (1, 1, 1, 1))[:3]) * shade * drawn

    def glow(self, hit):
        made = self.model.materials[self.model.material[hit[2]]]
        return np.array(made.get("emissiveFactor", (0, 0, 0)), float) * self._at(hit[2], hit[0], made.get("emissiveTexture"))[1]


def lightness(linear):
    """L* of a linear colour."""
    y = float(np.asarray(linear) @ (0.2126, 0.7152, 0.0722))
    return 116 * y ** (1 / 3) - 16 if y > 0.008856 else 903.3 * y


def farthest(linear, wanted):
    """The farthest channel of a linear colour from an sRGB one, of 255."""
    return np.abs(textures.to_srgb(linear) - wanted).max() * 255


def measure_materials(report, model):
    """Names, roughness, reflection and pictures as the brief's table and the guide's page have them."""
    pictures = {"shaft_panel": 2, "solar_panel": 2, "base_glass": 2, "cab_glass": 2, "body_panel": 1, "pale_trim": 1, "dark_gap": 1}
    for name, colour, rough, shine in PAINTS.values():
        made = model.materials[model.material_named(name)]
        look = made["pbrMetallicRoughness"]
        specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", look.get("roughnessFactor", 1), rough, 0.001)
        report.near(f"{name}: metallic", look.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], shine, 0.01)
        held = ("baseColorTexture" in look) + ("normalTexture" in made) + ("emissiveTexture" in made)
        report.near(f"{name}: pictures", held, pictures.get(name, 0), 0)
        if name not in pictures:
            report.at_most(f"{name}: farthest channel from {colour}, of 255", farthest(look["baseColorFactor"][:3], textures.rgb(colour)), 1)
    parts = [part for mesh in model.json["meshes"] for part in mesh["primitives"]]
    odd = sum(("TANGENT" in part["attributes"]) != ("normalTexture" in model.materials[part["material"]]) for part in parts)
    report.near("materials with tangents but no normal map, or the other way round", odd, 0, 0)


def measure_concrete(report, probe, look):
    """The concrete as it stands in the file: panels, joints of shaft and front wall, and the darkening at the ground."""
    paint = textures.rgb(PAINTS["shaft"][1])
    on_shaft = lambda k, z, s=0.4: look.base(probe.hit(on_side(k, SHAFT + 0.2, s, z), -side_way(k)))
    panels = [on_shaft(k, z) for k in range(SIDES) for z in (14, 23, 31, 40, 48, 54)]
    report.at_most("shaft panels, median: farthest channel from the paint, of 255", farthest(np.median(panels, axis=0), paint), 3)
    light = [lightness(p) for p in panels]
    report.at_most("spread between shaft panels, L*, with the concrete's mottling", max(light) - min(light), 3.0)
    report.at_least("spread between shaft panels, L*", max(light) - min(light), 1.2)
    wanted = lightness(textures.to_linear(paint)) - lightness(textures.to_linear(paint * JOINT))
    drops = [
        sum(lightness(on_shaft(k, z + d)) for d in (-0.5, 0.5)) / 2 - lightness(on_shaft(k, z + 0.004)) for k in range(SIDES) for z in SHAFT_JOINTS
    ]
    report.near("shaft's level joints, faintest, L* under their panels", min(drops), wanted, 1.5)
    report.near("shaft's level joints, strongest, L* under their panels", max(drops), wanted, 1.5)
    edge = [abs(lightness(on_shaft(k, 23, s)) - lightness(on_shaft(k, 23))) for k in range(SIDES) for s in (-1.312, 1.312)]
    report.at_most("shaft's corners against the middle of a side, L*: no upright joint there", max(edge), 1.5)
    plain = [abs(lightness(on_shaft(k, z)) - lightness(on_shaft(k, 6))) for k in range(0, SIDES, 4) for z in np.arange(1.41, 9.95, 0.01)]
    report.at_most("shaft from 1.41 m to the first joint, L* off its tone at 6 m: no joint there", max(plain), 1.5)
    on_front = lambda u, z: lightness(look.base(probe.hit((u, FRONT_V[0] - 0.3, z), (0, 1, 0))))
    uprights = [(on_front(u - 0.4, 9.5) + on_front(u + 0.4, 9.5)) / 2 - on_front(u + 0.004, 9.5) for u in (*FRONT_JOINTS_LEFT, *FRONT_JOINTS_RIGHT)]
    report.near("front wall's upright joints, faintest", min(uprights), wanted, 1.5)
    report.near("front wall's upright joints, strongest", max(uprights), wanted, 1.5)
    level = [
        (on_front(u, 7.3) + on_front(u, 8.1)) / 2 - on_front(u, 7.704) for u in (-32, -28, -24, -19.7, -15.5, -11, 4.5, 8.5, 12.8, 17, 21.3, 25.6, 30)
    ]
    report.near("front wall's level joint, faintest", min(level), wanted, 1.5)
    report.near("front wall's level joint, strongest", max(level), wanted, 1.5)
    foot = on_shaft(3, 0.05).sum() / on_shaft(3, 2.0).sum()
    report.near("shaft 0.05 m above the ground, part of its light at 2 m", foot, 0.59, 0.03)


def measure_colour(report, probe, look):
    """The other colours as they stand in the file, each against the brief's table."""
    out, away = side_way(3), side_way(3) * [1, 1, 0]
    ramp = lambda z: textures.rgb(PAINTS["cab"][1]) + (textures.rgb(CAB_HEAD) - textures.rgb(PAINTS["cab"][1])) * (z - SILL[0]) / (HEAD[0] - SILL[0])
    down, front = (lambda x, y: probe.hit((x, y, 90), (0, 0, -1))), (lambda u, z: probe.hit((u, FRONT_V[0] - 0.05, z), (0, 1, 0)))
    whip, _, _ = around(WHIPS[0][0], WHIP_OUT)
    corner, pane = normalised(twelve(1, 0)[2]), (ENTRY_GLASS_U[1] - ENTRY_GLASS_U[0]) / 5
    u0, v0 = SHELTERS["way/468786428"][0][0], SHELTERS["way/468786428"][1][0]
    for name, hit, wanted in (
        ("collar", probe.hit(away * 12 + [0, 0, 64], -out), textures.rgb(PAINTS["body"][1])),
        ("flare", probe.hit(away * 12 + [0, 0, 57], -out), textures.rgb(PAINTS["body"][1])),
        ("fascia", probe.hit(away * 12 + [0, 0, 71], -out), textures.rgb(PAINTS["body"][1])),
        ("bar on the cab's corner", probe.hit(corner * 12 + [0, 0, 69], -corner), textures.rgb(PAINTS["dark"][1])),
        ("whip", probe.hit((*whip * 2, 74.5), (*-whip, 0)), textures.rgb(GREY)),
        ("cab glass at 67.7 m", probe.hit(away * 12 + [0, 0, 67.7], -out), ramp(67.7)),
        ("cab glass at 69.9 m", probe.hit(away * 12 + [0, 0, 69.9], -out), ramp(69.9)),
        ("collar window", probe.hit(on_side(3, 12, 0.44, 62.3), -out), textures.rgb(PAINTS["glass"][1])),
        ("entrance pane", front(ENTRY_GLASS_U[0] + pane * 0.5, 1.0), textures.rgb(PAINTS["glass"][1])),
        ("entrance bar", front(ENTRY_GLASS_U[0] + pane, 1.0), textures.rgb(BAR)),
        ("bar of a front window", front(WINDOWS[0] + 0.01, 6.2), textures.rgb(BAR)),
        ("shelter, a panel", down(u0 + 0.5, v0 + 1), textures.rgb(PAINTS["solar"][1])),
        ("shelter, a grid line", down(u0 + 5, v0 + 1), textures.rgb(GRID)),
        ("roof row, a panel", down(3.0, SOLAR_FRONT + 0.75), textures.rgb(PAINTS["solar"][1])),
    ):
        report.at_most(f"{name}: farthest channel from the brief's colour, of 255", farthest(look.base(hit), wanted), 3)


def measure_night(report, model, probe, look):
    """The light of the cab and of the lower entrance glass, and that nothing else gives any."""
    way = side_way(3)
    for z in (67.6, 68.8, 70.0):
        part = (z - SILL[0]) / (HEAD[0] - SILL[0])
        wanted = np.array(CAB_LIGHT[0]) * (1 - part) + np.array(CAB_LIGHT[1]) * part
        light = look.glow(probe.hit(way * 12 + [0, 0, z], -way))
        report.near(f"cab glass at night at {z} m, farthest channel from the table, parts", np.abs(light / wanted - 1).max(), 0, 0.03)
    on_front = lambda u, z: look.glow(probe.hit((u, FRONT_V[0] - 0.05, z), (0, 1, 0)))
    (west, east), (low, high) = ENTRY_GLASS_U, ENTRY_GLASS_Z[0]
    across, up = np.linspace(west, east, 6), np.linspace(low, high, 8)
    # A height off the middle of a pane, since the canopy's own front stands before 4.8 to 5.2 m only.
    lit = [on_front(u, z) for u in (across[1:] + across[:-1]) / 2 for z in (up[1:] + up[:-1]) / 2]
    report.near("lower entrance panes, farthest channel from the table, parts", max(np.abs(p / ENTRY_LIGHT - 1).max() for p in lit), 0, 0.03)
    report.near("lower entrance panes, counted", len(lit), 35, 0)
    on_bars = [on_front(u, z) for u in across[1:-1] for z in (up[1:] + up[:-1]) / 2] + [
        on_front(u, z) for u in (across[1:] + across[:-1]) / 2 for z in up[1:-1]
    ]
    report.near("light of the entrance's bars", max(p.max() for p in on_bars), 0, 0)
    dark = [on_front(u, z) for u in (across[1:] + across[:-1]) / 2 for z in np.arange(5.5, 9.6, 0.3)]
    dark += [on_front(w + s, z) for w in WINDOWS for s in (-0.3, 0.3) for z in (6.1, 6.8, 7.4)]
    dark += [look.glow(probe.hit(on_side(k, 12, s, 62.3), -side_way(k))) for k in range(SIDES) for s in (-0.44, 0.44)]
    report.near("light of upper entrance, front windows and collar windows", max(p.max() for p in dark), 0, 0)
    by_factor = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"materials that give light by factor: {by_factor}", int(by_factor == ["obstruction_light"]), 1, 0)
    by_image = sorted(m["name"] for m in model.materials if "emissiveTexture" in m)
    report.near(
        f"materials that give light by image, bars and mullions not among them: {by_image}", int(by_image == ["base_glass", "cab_glass"]), 1, 0
    )
    red = next(m for m in model.materials if m["name"] == "obstruction_light").get("emissiveFactor", (0, 0, 0))
    report.near("red lamps, farthest channel from the brief's light", np.abs(np.array(red) - RED_LIGHT).max(), 0, 0.001)


def measure_tower(path, out):
    whole = glb.Glb(path)
    model = without_clear_panes(whole)
    report, probe, look = measure.Report(), measure.Probe(model), Look(model)
    measure.standard(report, model, 60_000, images=5, materials=10)
    report.near("images", len(model.images), 5, 0)
    report.near("materials", len(model.materials), 10, 0)
    measure_box(report, model)
    measure_tower_levels(report, model, probe)
    measure_rim(report, model)
    measure_base(report, model, probe)
    measure_collar(report, probe)
    measure_front(report, model, probe)
    measure_roof(report, model, probe)
    measure_bars(report, probe)
    measure_levels(report, model, probe)
    measure_view(report, model, probe)
    measure_materials(report, model)
    measure_concrete(report, probe, look)
    measure_colour(report, probe, look)
    measure_night(report, model, probe, look)
    measure_panes(report, whole)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


def solved(eye, yaw, pitch, roll, focal, size, crop, times):
    """A solved photo, its crop (pixels of the photo) drawn so many times larger."""
    return views.photo(eye, yaw, pitch, roll, focal * times, (size[0] * times, size[1] * times), tuple(c * times for c in crop))


NOON, MORNING, EVENING = (bearing(180), 50), (bearing(130), 40), (bearing(250), 25)
FIELD = (0, 0, 1, 0.863)  # across the field: the picture ends at the ground, so that the skirt does not show
OCTOBER = ((346.1, -1062.0, 10.1), 108.42, -2.36, 2.35, 4589, (2048, 1536))  # brief, view 1
AUGUST = ((-2671.4, 2803.5, 1244.7), -54.97, -14.23, 1.54, 3310, (3840, 2560))  # brief, view 2
VIEWS = {
    "1_whole": {**solved(*OCTOBER, (980, 300, 1160, 560), 6), "light": EVENING},
    "2_air": {**solved(*AUGUST, (1390, 1400, 1500, 1500), 10), "light": NOON},
    "3_front": {"at": (140, 110, 18), "target": (0, 0, 8), "view": 45, "size": (1600, 1000), "light": MORNING},
    "4_cab_close": {"at": (125, 60, 60), "target": (0, 0, 66), "view": 40, "size": (1200, 1200), "light": MORNING},
    "5_plan": {"eye": (0, -13, 300), "yaw": bearing(0), "pitch": -90, "flat": 135, "size": (1350, 1350), "light": NOON},
    "7_back": {"at": (330, 90, 25), "target": (0, 0, 10), "view": 50, "size": (1600, 1000), "light": (bearing(290), 35)},
    "9_across_270": {
        "at": (270, 3000, 10),
        "target": (0, 0, 38),
        "view": 3,
        "size": (1200, 800),
        "crop": FIELD,
        "silhouette": True,
        "overcast": True,
    },
    "9_across_090": {"at": (90, 3000, 10), "target": (0, 0, 38), "view": 3, "size": (1200, 800), "crop": FIELD, "silhouette": True, "overcast": True},
    "6_from_cab_down": {"eye": (0, 0, EYE), "yaw": bearing(130), "pitch": -60, "view": 62, "size": (1200, 900), "light": NOON},
    "6_from_cab_to_wall": {"eye": (0, 0, EYE), "target": (30, 9, 2), "view": 45, "size": (1200, 900), "light": NOON},
    "1_taxiway": {"at": (187, 812, 6), "target": (0, 0, 38), "view": 9, "size": (1200, 900), "crop": (0, 0, 1, 0.9), "light": NOON},
    "3_front_entrance": {"eye": (-3, -42, 9), "target": (-3, -18, 5.4), "view": 42, "size": (1400, 1000), "light": MORNING},
    "3_front_recesses": {"eye": (-28, -36, 9), "target": (-21, -18, 5.4), "view": 48, "size": (1400, 1000), "light": MORNING},
    "4_close_collar_window": {"at": (125, 22, 59), "target": (0, 0, 62.3), "view": 26, "size": (1200, 900), "light": MORNING},
    "4_close_bars": {"at": (125, 20, 70), "target": (0, 0, 68.9), "view": 40, "size": (1200, 900), "light": MORNING},
    "4_close_bars_below": {"at": (125, 24, 60), "target": (0, 0, 69.5), "view": 34, "size": (1200, 900), "light": MORNING},
    "5_close_roof_rows": {"eye": (14, -34, 30), "target": (0, -10, 10.5), "view": 60, "size": (1400, 1000), "light": NOON},
}
VIEWS |= {
    "8_night": {"at": (160, 1000, 60), "target": (0, 0, 38), "view": 15, "size": (1600, 1000), "night": True},
    "3_night": {**VIEWS["3_front"], "night": True},
    "4_night": {**VIEWS["4_cab_close"], "night": True},
}
VIEWS["1_photo_cam"] = {**views.photo(*OCTOBER), "light": EVENING}  # the same camera, the photo's whole frame
VIEWS["0_outline_1"] = {**VIEWS["1_whole"], "silhouette": True, "overcast": True}
VIEWS["0_outline_2"] = {**VIEWS["2_air"], "silhouette": True, "overcast": True}
for eye in EYES:
    for i in range(6):
        VIEWS[f"6_from_cab_{eye}_{60 * i:03d}"] = {
            "eye": (0, 0, eye), "yaw": bearing(60 * i), "pitch": -2, "view": 62, "size": (960, 720), "light": NOON,
        }  # fmt: skip
        VIEWS[f"6_night_{eye}_{60 * i:03d}"] = {**VIEWS[f"6_from_cab_{eye}_{60 * i:03d}"], "night": True}
    VIEWS[f"6_from_cab_up_{eye}"] = {"eye": (0, 0, eye), "yaw": bearing(130), "pitch": 32, "view": 95, "size": (960, 720), "light": NOON}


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
    parser.add_argument("--lamp-pairs", action="store_true", help="build the red lamps two by two, only to compare: a measure fails")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "tower.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.lamp_pairs)], path)
        set_panes_apart(path)
    report = measure_tower(path, out / "tower_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KOAK", "KOAK", path, ENTRY, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
