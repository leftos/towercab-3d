"""KMRY Del Monte Aviation terminal: a Spanish-style house with two hipped wings, four arches between them and a clay tile roof.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/kmry/del_monte_terminal.py --out .tmp/scenery/kmry-del-monte-terminal

    --out DIR      where the GLB, del_monte_terminal_measures.json and any stills go
    --install      put the GLB and its entry into scenery/KMRY, if every measure passes
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X      build it wrong on purpose, to see a gate fail (BREAKS has the names)

How it is put together: every roof is a slab over an outline, its top the lowest of a few planes; every wall is a block under the same planes.
They are joined into one closed shape by a boolean union, which cuts valleys, eaves and walls where two planes meet and leaves nothing hidden
behind a wall. Windows are flush cells: every frame and bar is timber paint, and only the panes between them are glass. The ridge caps, lanterns,
roof lights and the chimney are closed shapes of their own.

Each face keeps its Paint through the union as a material slot; tone, tiles and the darkening at the ground are worked out afterwards.

Axes: metres, Z up. u is +X, along bearing 111.7; v is +Y, toward the ramp. Height 0 is the ramp, 50.6 m elevation.

Sources: sizes are from docs/modelling/briefs/kmry-hangars.md, "Del Monte terminal". L is lidar, N an aerial photo, M a photo with a solved
camera, S chosen because no source shows it. "Run 2" was measured for this script in six frames of the take-off film, 2:54 to 3:03, whose
cameras were solved together against the lidar's ridges and eaves and the hangar's corners. Corners in the file miss their pixels by 3 to 16.
"Run 3" was read in the same frames laid flat on each wall's plane with those cameras, 100 pixels a metre.
"""

import argparse
import math
import sys
from collections import Counter
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, inside, normalised, to_object
from common.shell import DOWN, UP, Shell, block, profile, rectangle, wall

AXIS = 111.7  # bearing of +u (L)
MODEL = "del-monte-terminal.glb"
ENTRY = {  # brief, "Six GLBs, two groups" and "OpenStreetMap"
    "id": "del-monte-terminal", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 36.5886477, "lon": -121.8543404, "height": 0, "rotation": AXIS}, "replaces": ["way/151681769"],
}  # fmt: skip
SKIRT, SLOPE = -5.0, 0.0120  # the ground the app draws climbs this much a metre along u (D)


class Plane(NamedTuple):
    """A roof plane: its height at u 0, v 0, and its rise a metre along u and v."""

    base: float
    du: float
    dv: float

    def __call__(self, u, v):
        return self.base + self.du * u + self.dv * v


# ---------------------------------------------------------------- roofs (L): half the returns within 0.02 m
THICK = 0.18  # eaves, measured from the tiles' ends to the timber's foot: 0.18 to 0.22 on five eaves (M, run 2)
E_WEST, E_EAST_N, E_EAST_S = Plane(2.996, 0.3273, 0), Plane(12.498, -0.3215, 0), Plane(13.458, -0.3345, 0)
E_NORTH, E_NORTH_S, E_SOUTH = Plane(11.40, 0, -0.3179), Plane(6.57 + 0.33 * 8.4, 0, -0.33), Plane(9.20, 0, 0.3266)
W_WEST, W_EAST, W_NORTH, W_SOUTH = Plane(9.586, 0.3269, 0), Plane(6.375, -0.3322, 0), Plane(11.27, 0, -0.3094), Plane(7.00, 0, 0.3276)
FRONT_SLOPE, BACK_SLOPE, SOUTH_WEST = Plane(8.23, 0, -0.2673), Plane(6.25, 0, 0.3285), Plane(6.649, 0.3303, 0)
GABLE_WEST, GABLE_EAST, LEAN_TO = Plane(4.90, 0.3335, 0), Plane(4.96, -0.3163, 0), Plane(5.856, 0, 0.2822)
# The low roof on the west side has a hip at both ends (L, run 2: the returns fall to 3.68 at v 11.9 and to 3.73 at v -0.8; the film shows it).
LOW_WEST, LOW_NORTH, LOW_SOUTH = Plane(6.51, 0.2749, 0), Plane(3.65 + 0.33 * 12.0, 0, -0.33), Plane(3.65 + 0.33 * 1.1, 0, 0.33)
E_EAVES_N, E_EAVES_S, W_EAVES = ((10.9, 18.4), (8.4, 15.15)), ((10.9, 20.6), (-8.07, 8.4)), ((-9.2, -0.75), (-1.3, 15.2))
MIDDLE_EAVE, SEAM, SOUTH_EAVES, GABLE_EAVES = 9.75, -0.5, (-9.1, -8.1), ((-3.8, 3.9), (-9.3, -3.5))
LEAN_TO_EAVES, LOW_EAVES = ((8.6, 21.3), (-9.35, -7.3)), ((-10.4, -8.05), (-1.1, 12.0))
CAP_WIDE, CAP_HIGH, CAP_FACES, CAP_END = 0.26, 0.12, 5, 0.17  # ridge caps (brief), and how far before an eave their crest ends
# In the film a cap is one pale line, 0.07 m wide, between two dark ones of 0.05 to 0.1 m (M, 059 and 063): only the crest is light.
# The sides are tan_matt at a tint, clay at tone 0.60 and greyer, since they mirror no sky: in tile_clay the sky's reflection alone made them
# L* 63 beside tiles of 52, and as pure clay without it they drew an orange line round the roofs (app).
CAP_TONE, CAP_SIDE_TINT, CAP_LEAN = 0.92, (0.62, 0.65, 0.78), 0.35  # and how far an end leans back, metres a metre, to be lit as a level face
TILE = (1.16, 1.20)  # what the tile's picture covers, across the slope and down it (M)

# ---------------------------------------------------------------- walls
E_WALLS, W_WALLS, FRONT = (11.8, 17.25, 19.75), (-8.35, -1.7), 14.4  # M; 19.75 run 2 (059 and 057; the brief had 19.6)
E_STEP, W_BACK, SOUTH = 7.6, -0.8, -7.6  # M; the wing's south wall and the single storey's run 2 (064 to 066; the brief had -0.45 and -7.3)
GABLE_WALL = ((-3.2, 3.3), -8.7)  # S
# Under the low roof the ground floor stands 1.15 m before the upper wall, and the door is in its north end (M, run 2: 064 to 066).
LOW_ROOM = ((-9.5, -8.05), (-0.95, 9.5))
# M, 057, 059 and 063 solved again with the roof lights, whose place two aerial photos give: arches 2.42 m before the lights' lower edge
# and 0.5 m behind the gallery's posts, glass 1.07 m behind the arches, both storeys in one wall. Good to 0.2 m, the distances to 0.05.
ARCH_WALL, BACK_WALL = 8.35, 7.30
ARCHES, ARCH_WIDE, SPRING = (10.24, 7.03, 3.75, 0.47), 2.5, 1.97  # M
GLAZED_ARCHES, SILL = (0, 3), 0.95  # the arches with a window; the others have doors
GALLERY_FLOOR, BEAM_FOOT, BEAM_OUT, BEAM_END = 3.75, 3.37, 8.80, -1.4  # M; its depth with the arches
POSTS, POST, POST_FOOT, POST_OUT = (8.6, 5.28, 1.96, -1.3), 0.18, 3.30, 8.85  # M; width run 2 (the brief had 0.25), depth with the arches
END_POST, END_BOARDS = 11.74, 5.7  # M, 063 and 057: a post at the east wing's wall too, and dark boards, up to this height, close both ends
RAIL = (4.68, 4.76)  # M, run 2
BANDS, BAND_H = ((8.9, 11.55), (5.7, 8.35), (2.4, 5.1), (-0.85, 1.85)), (4.20, 5.40)  # M; 0.1 m wider to the west in run 2
LOW_WALLS, LOW_V, LOW_H = ((6.95, 11.8), (-1.7, 3.25)), (14.0, 14.4), (1.25, 1.42)  # M; the inner ends run 2 (the brief had 7.2 and 3.1)
PIER = 0.45  # M; run 2: one at each end of both low walls
FLOOR, FLOOR_FALL = 0.30, 0.05  # a floor in an arch, over the ground, and its fall outward (brief)

# ---------------------------------------------------------------- openings: from, to, foot, head
UPPER, DOORS_H, LOWER = (4.70, 6.12), (3.67, 6.12), (1.45, 3.0)  # M
E_FRONT = {"windows": ((15.6, 16.45), (12.65, 13.5)), "door": (13.65, 15.4), "wide": (12.6, 16.45)}  # M
W_FRONT = {"windows": ((-4.0, -3.1), (-7.0, -6.1)), "door": (-6.0, -4.2), "wide": (-7.0, -3.1)}  # M
W_INNER = ((10.6, 12.6, 4.6, 6.2), (10.6, 12.6, 1.55, 3.05))  # M, run 2 in 057 and 059 (the brief had 11.2 to 12.9)
E_INNER = ((11.4, 13.3, 4.6, 6.2), (11.4, 13.3, 1.5, 3.05))  # M, 061 to 064, within 0.3 m
INNER_DOOR, INNER_DOOR_HEAD = {"east": (8.45, 9.35), "west": (8.45, 9.2)}, 2.70  # M, 057, 059 and 063: beside the arches; the west one within 0.7 m
E_OUTER = ((11.2, 12.85, 4.6, 6.2), (11.85, 13.2, 1.45, 3.05))  # M, run 2 (057)
# The whole west side, M, run 2 (064, 065, 066): within 0.15 m.
WEST_UPPER, WEST_UPPER_H = ((11.3, 13.2), (6.85, 8.7), (3.0, 4.85), (-0.3, 1.5)), (4.60, 6.12)
WEST_LOWER, WEST_LOWER_H = {"wing": (11.2, 13.15), "room": ((5.5, 8.25), (-0.55, 2.2)), "south": (-6.1, -3.4)}, (1.40, 2.95)
WEST_DOOR, ROOM_DOOR, DOOR_HEAD = (9.8, 10.5), (-9.4, -8.55), 2.93
SOUTH_WINDOWS, SOUTH_WIDE, SOUTH_H = (-7.0, -5.0, 6.0, 8.0), 1.2, (1.0, 2.3)  # S
GABLE_DOOR, E_BACK_WINDOW = (-1.0, 1.0, 2.3), (15.05, 15.95, 4.7, 6.1)  # S
FRAME, BAR, POST_BETWEEN = 0.06, 0.05, 0.13  # M, run 3: the frame round a window, the thin bars, and the posts between two leaves


class Panes(NamedTuple):
    """How an opening is divided. leaves holds how many panes wide each leaf is, from low u or v to high."""

    leaves: tuple = (1,)
    rows: int = 1
    post: float = POST_BETWEEN
    frame: float = FRAME
    sill: float | None = None  # the height at which the glass begins, where timber stands under it


# M, run 3, in frames 057, 059, 063 and 066: the wide windows have four leaves of two panes (the brief had six panes), the west side none.
PLAIN, UPPER_PANES, WIDE_PANES, BAND_PANES = Panes(), Panes((2,), 3), Panes((2, 2, 2, 2), 3), Panes((1, 4, 1), 3, 0.10)
WING_DOOR, SOUTH_DOOR, INNER_PANES = Panes((2, 2), 4, 0.24, 0.11, 3.95), Panes((2, 2), 4, 0.20, 0.10, 0.45), Panes((1, 1))
ROOM_PANES, ROOM_DOOR_PANES = (Panes(), Panes((1, 1, 1))), Panes(frame=0.10, sill=0.45)
# The glass in an arch: heights of its level bars, places of its upright bars from the arch's middle, and the thicker bar over the doors.
ARCH_ROWS, ARCH_BARS, TRANSOM = (1.36, 1.77, 2.18, 2.68), (0.0, 0.46, 0.92), 0.12  # M, run 3
DOOR_STILES = (0.22, BAR, 0.14)  # how wide the three upright bars are in a door; in a window all are BAR (M, run 3)

# ---------------------------------------------------------------- balconies
BALCONIES = ((12.3, 16.75), (-7.45, -2.7))  # M; the western one run 2, in 059 and 065 (the brief had -7.5 to -2.5)
BALCONY_V, BALCONY_H, PANEL_TOP = (14.3, 15.5), (3.26, 3.67), 4.66  # M, L
PANEL, HAND_RAIL, CORNER = 0.06, (4.64, 4.72), 0.15  # panel's thickness; the hand rail; posts run 2 (the brief had 0.12)
PIT = (4.12, 1.0)  # the floor falls away from every panel, from this height over this width, so that no level face lies hidden behind it

# ---------------------------------------------------------------- lanterns: middle, wall, the way they face (M; those marked * run 2)
WALL_LAMP, WALL_LAMP_FOOT = (0.30, 0.53, 0.22), 2.45  # run 2: 0.31 to 0.34 wide and 0.53 high in four frames (the brief had 0.25 by 0.45)
HUNG_LAMP, HUNG_LAMP_FOOT = (0.20, 0.60, 0.20), 2.45  # run 2: with its stem and foot 2.25 to 3.0 (the brief had 2.6 to 3.05)
WALL_LAMPS = (
    (16.95, FRONT, (0, 1)), (12.2, FRONT, (0, 1)), (-2.6, FRONT, (0, 1)), (-7.5, FRONT, (0, 1)),
    (11.8, 10.4, (-1, 0)), (11.8, 13.55, (-1, 0)), (-1.7, 9.5, (1, 0)), (-1.7, 13.0, (1, 0)),  # 057, 059 and 063
    (17.25, 9.3, (1, 0)), (19.4, E_STEP, (0, 1)),  # * 059 and 057
    (-8.35, 10.85, (-1, 0)), (-9.5, 3.45, (-1, 0)), (-9.5, -0.76, (-1, 0)), (-8.35, -6.95, (-1, 0)),  # * 064 to 066
)  # fmt: skip
HAS_HUNG_LAMPS = True

# ---------------------------------------------------------------- on the roof
# N, read again in run 2 on the pictures of 2020 and 2022 laid on the eaves; 059 and 057 give the front row's lower edge at v 5.9.
# (The brief had v 3.9 to 5.2, 0.0 to 1.3 and -3.2 to -2.3.)
LIGHTS_U, LIGHT_WIDE, LIGHTS_FRONT, LIGHTS_BACK = (0.2, 3.55, 6.9, 10.15), 1.3, (4.65, 5.95), (0.75, 2.05)
SMALL_U, SMALL_WIDE, SMALL_V = (0.1, 3.5), 0.9, (-2.5, -1.6)
LIGHT_HIGH, RIM = 0.15, 0.08  # brief
WELLS, WELL_FLOOR = (((-5.0, -2.5), (-3.4, -1.6)), ((8.2, 10.6), (-3.4, -1.6))), 4.83  # L: level returns at 4.80 to 4.86 in both; N
CHIMNEY, CHIMNEY_WIDE, CHIMNEY_TOP = (12.3, 3.7), (0.42, 0.65), 8.9  # M, N; its width run 2, 17 pixels in 059 (the brief had 0.55)
CHIMNEY_CAP = (0.10, 0.05)  # its height, and how far out (brief)

# ---------------------------------------------------------------- paints: colour, roughness, reflection (brief, "Materials")
# Reflection of a pane seen along the wall, at 1 the app turns it white (KSJC); and head-on. The film's panes are as light as the wall beside them
# (L* 37 and 35, frame 063), so 5, near the look guide's coated glass, where the brief has 2. That holds for panes that face the open apron:
# those that look east or west, at a court, a hangar or trees, have 0.16 to 0.46 of their wall's light in 057, 063 and 066, so 2 there.
GLASS_FACTOR, HEAD_ON = 0.3, {"glass": 5, "glass_side": 2}
# The timber was #4A4744 with full reflection: L* 21 in sun, blue at a flat angle (app, run 3).
TAN_PAINT, CLAY_PAINT, TIMBER_PAINT = "#CFB294", "#D9AD8A", "#504C48"
MATERIALS = {
    "front_tan": (TAN_PAINT, 0.80, 1), "tile_clay": (CLAY_PAINT, 0.88, 1), "timber_dark": (TIMBER_PAINT, 0.90, 0.3),
    "trim_dark": ("#7A7068", 0.75, 1),
    "roof_white": ("#DDDBD7", 0.92, 1), "glass": ("#FFFFFF", 0.15, GLASS_FACTOR), "glass_side": ("#FFFFFF", 0.15, GLASS_FACTOR),
    "lamp_lens": ("#AEB0AE", 0.50, 1),  # #C9CBC9 measured L* 71 in sun (app, run 3)
    # The front's tan without any reflection, for faces along which the app's sun shines through the building: they drew pale lines (app, run 2).
    "tan_matt": (TAN_PAINT, 0.95, 0), "rail": ("#FFFFFF", 0.80, 1),
}  # fmt: skip
IMAGED = ("tile_clay", "glass", "glass_side", "rail")
MATT_TIMBER = tuple(textures.to_linear(textures.rgb(TIMBER_PAINT)) / textures.to_linear(textures.rgb(TAN_PAINT)))  # the tint that makes it timber
BRICK = (1.0, 0.66, 0.54)  # the red tint on trim_dark
EAVE_TONE, EAVE_REACH = 0.78, 0.9  # the shade under an eave, and how far down it goes: the app's sun shines through the roof
# Behind the gallery, inside the arches, the boards under its windows. In frame 063 they have 0.60, 0.29 and 0.53 of the light of the piers
# beside them; 0.60 is the least the look guide allows (M, run 3; 0.80, 0.68 and 0.68 before).
RECESS_TONE, VAULT_TINT, BOARD_TONE = 0.64, (0.57, 0.60, 0.67), 0.60
PATCH_TONE, PATCH_FROM, PATCH_STEP = 0.055, -9.9, 2.7  # how much darker a patch of tiles may be, 2 L*, and where its corners lie (brief)

# ---------------------------------------------------------------- pictures, all computed here
BARRELS, COURSES, BARREL_HIGH, RELIEF = 4, 3, 0.05, 0.6  # brief: a barrel every 0.29 m, a course every 0.40 m
# Pixels across and up the slope. A roof seen flat from the ramp is squeezed five times up the slope, and the renderer then blurs both ways alike:
# fewer pixels up the slope keep the barrels in sight there (app, run 3; the brief has 256 by 256).
TILE_SIZE = (256, 64)
CHANNEL, LIP, CROWN_TONE, CHANNEL_TONE, TILE_SPREAD = 0.24, 0.015, 1.05, 0.60, 0.03  # share of a barrel's step; m; tones; from tile to tile (S)
# The channel is dark by itself: on the north slopes the sun runs along the barrels, and their relief draws almost nothing there.
# 0.60 is the least the look guide allows in a recess; at 0.70 they swing 5.5 L* seen from the ramp, and 7 is asked for (app).
COURSE_WIDE, COURSE_TONE = 0.14, 0.92  # the shaded lower end of each course: share of its length, and its tone (S)
RAIL_STEP, RAIL_WIDE, RAIL_BARS, RAIL_TONE = 0.104, 0.026, 8, 0.95  # M, run 3: 0.104, 0.104 and 0.103 m in 057 and 063; width F
GLASS_SILL, GLASS_TOP, NIGHT_FALL, WARM = "#14191C", "#2A3338", 0.65, np.array([1.0, 0.70, 0.40])  # look guide, sections 4 and 7
KINDS = {  # a column of the glass's picture: its tone by day, and its light at night (brief, "Night")
    "dark": (1.0, 0.0), "dark 2": (0.88, 0.0), "lit": (0.94, 0.35), "half": (1.0, 0.175), "upper": (0.94, 0.20), "upper 2": (0.88, 0.20),
}  # fmt: skip
GLASS_COLUMNS, GLASS_SIZE = 8, (512, 64)
LAMP_LIGHT = 0.50  # brief
# Which leaves are lit, whole ones only: three arches and the fourth at half, one leaf in four of the wide windows at half (S, after the brief).
ARCH_KINDS, BAND_KINDS = ("lit", "lit", "lit", "half"), (("dark",), ("upper",), ("upper", "upper 2", "upper"), ("dark 2",))
WIDE_KINDS, DOOR_KINDS = {"east": ("half", "lit", "lit", "lit"), "west": ("lit", "lit", "half", "lit")}, {"east": ("upper",), "west": ("dark",)}

TURNED = None  # the slope whose tiles are turned by 90 degrees, to see gate GT5 fail
BREAKS = {
    "slope": {"FRONT_SLOPE": Plane(7.93, 0, -0.2673)},
    "arches": {"BACK_WALL": 7.50},
    "ends": {"E_INNER": (), "END_BOARDS": 4.5},
    "wells": {"WELL_FLOOR": 4.70},
    "panes": {"HEAD_ON": {"glass": 5, "glass_side": 5}},  # with --no-build, since the gate reads the same table
    "lamps": {"HAS_HUNG_LAMPS": False},
    "tiles": {"TURNED": FRONT_SLOPE},
    "night": {"LAMP_LIGHT": 0.30},
}


def ground(u):
    """The drawn ground under a place."""
    return SLOPE * u


def nowhere(_):
    """No ground, for shapes that are still to be joined: the darkening at the ground comes after."""
    return -99.0


# ================================================================ pictures
def draw_tiles():
    """The tiles' colour, whose mean is the paint itself, and their relief: round barrels down the slope, each course over the next one's head."""
    x, y = ((np.arange(size) + 0.5) / size * many for size, many in zip(TILE_SIZE, (BARRELS, COURSES)))
    across = np.abs(x % 1 - 0.5) / (0.5 - CHANNEL / 2)  # 0 on the crown, 1 where the barrel ends and the channel begins
    barrel = np.sqrt(np.clip(1 - across**2, 0, 1))
    lip = np.clip(1 - (y % 1) / COURSE_WIDE, 0, 1)  # the lower end of each tile stands on the course under it
    relief = RELIEF * (BARREL_HIGH * barrel[None, :] + LIP * lip[:, None] * (barrel[None, :] > 0))
    single = np.random.default_rng(677).uniform(-TILE_SPREAD, TILE_SPREAD, (COURSES, BARRELS))[y.astype(int)[:, None], x.astype(int)[None, :]]
    tone = (CHANNEL_TONE + (CROWN_TONE - CHANNEL_TONE) * barrel[None, :]) * (1 + single) * (1 - (1 - COURSE_TONE) * lip[:, None])
    paint = textures.to_linear(textures.rgb(MATERIALS["tile_clay"][0]))
    return textures.to_srgb(paint * (tone / tone.mean())[..., None]), textures.normal_map(relief, *TILE)


def draw_glass():
    """The panes' colour, dark at the sill and a little lighter at the head, and their light at night: one column for each kind."""
    wide, high = GLASS_SIZE
    up = (np.arange(high) + 0.5) / high
    fall = textures.to_linear(textures.rgb(GLASS_SILL)) * (1 - up[:, None]) + textures.to_linear(textures.rgb(GLASS_TOP)) * up[:, None]
    colour, glow = np.tile(fall[:, None], (1, wide, 1)), np.zeros((high, wide, 3))
    for k, (tone, level) in enumerate(KINDS.values()):
        columns = np.s_[:, k * wide // GLASS_COLUMNS : (k + 1) * wide // GLASS_COLUMNS]
        colour[columns] *= tone
        glow[columns] = (level * (NIGHT_FALL + (1 - NIGHT_FALL) * up)[:, None] * WARM)[:, None]
    return textures.to_srgb(colour), textures.to_srgb(glow)


def draw_rail():
    """A balcony's rail: upright timber bars, and between them the tan of the wall behind, since nothing here may be seen through."""
    x = (np.arange(256) + 0.5) / 256 * RAIL_BARS
    bar = np.clip((RAIL_WIDE / 2 / RAIL_STEP - np.abs(x % 1 - 0.5)) * 256 / RAIL_BARS + 0.5, 0, 1)
    row = [textures.rgb(MATERIALS[name][0]) for name in ("front_tan", "timber_dark")]
    return np.tile(textures.to_srgb(textures.to_linear(row[0]) * (1 - bar[:, None]) + textures.to_linear(row[1]) * bar[:, None]), (16, 1, 1))


def make_materials():
    (colour, relief), (glass, light) = draw_tiles(), draw_glass()
    panes, tints = textures.image("glass_colour", glass), {name: (level / GLASS_FACTOR,) * 3 for name, level in HEAD_ON.items()}
    more = {
        "tile_clay": {"colour": "#FFFFFF", "base": textures.image("tile_colour", colour), "normal": textures.image("tile_relief", relief, data=True)},
        "glass": {"base": panes, "glow_image": textures.image("glass_light", light), "tint": tints["glass"]},
        "glass_side": {"base": panes, "tint": tints["glass_side"]},
        "rail": {"base": textures.image("rail_bars", draw_rail())}, "lamp_lens": {"glow": tuple(LAMP_LIGHT * WARM)},
    }  # fmt: skip
    return {
        name: textures.material(name, **{"colour": tone, "roughness": rough, "reflection": shine, **more.get(name, {})})
        for name, (tone, rough, shine) in MATERIALS.items()
    }


# ================================================================ paints
CROWN_SPOT = (0.5 / BARRELS, 0.5 / COURSES)  # the top of a barrel in the middle of a tile, where the relief is flat: for caps and edges


def patch(p):
    """How light the tiles are at a place: waves of 8 to 14 m, so that no slope is one flat tone."""
    waves = math.sin(0.61 * p[0] + 0.47 * p[1] + 1.0) + math.sin(0.35 * p[0] - 0.71 * p[1] + 2.2)
    return 1 - PATCH_TONE * (0.5 + waves / 4)


class Paint(NamedTuple):
    """What a face looks like: material, tone (or a tint), the height of the eave that shades it, the roof plane its tiles lie on,
    and for glass where the pane's window begins and ends and the kind of light behind it."""

    material: str
    tone: float | tuple = 1.0
    eave: float | None = None
    plane: Plane | None = None
    window: tuple = (0.0, 0.0, "dark")

    def shade(self, p):
        under = 1.0 if self.eave is None else 1 - (1 - EAVE_TONE) * min(max(1 - (self.eave - p[2]) / EAVE_REACH, 0), 1)
        return np.asarray(self.tone) * under * (patch(p) if self.plane else 1.0)

    def spot(self, p, _, axis):
        """The place on the picture. On tiles u runs along the eave to the right, seen from outside, and v up the slope."""
        if self.material in HEAD_ON:
            foot, head, kind = self.window
            return (list(KINDS).index(kind) + 0.5) / GLASS_COLUMNS, min(max((p[2] - foot) / (head - foot), 0.02), 0.98) if head > foot else 0.5
        if self.material == "rail":
            return p[axis] / (RAIL_STEP * RAIL_BARS), 0.5
        if self.plane is None:
            return CROWN_SPOT
        rise = math.hypot(self.plane.du, self.plane.dv)
        up = np.array([self.plane.du, self.plane.dv]) / rise
        across, along = p[0] * up[1] - p[1] * up[0], (p[0] * up[0] + p[1] * up[1]) * math.hypot(1, rise)
        across, along = (along, across) if self.plane == TURNED else (across, along)
        return across / TILE[0], along / TILE[1]

    def look(self):
        """This paint as common.shell takes it."""
        return self.material, self.shade, False, self.spot, ()


SLOTS = []  # every Paint in use; a face of a shape to be joined carries its number as its material


def slot(paint):
    """A look for common.shell that only says which Paint a face has."""
    if paint not in SLOTS:
        SLOTS.append(paint)
    return str(SLOTS.index(paint)), lambda p: 1.0, False, lambda *_: (0.0, 0.0), ()


INSIDE = Paint("trim_dark", 0.0)  # faces that the union must take away
TIMBER, GLASS, TAN = Paint("timber_dark"), Paint("glass"), Paint("front_tan")
# tan_matt mirrors no blue sky, which leaves it yellower than the front, and in the film these walls are the greyer ones: tints, not tones.
COURT = Paint("tan_matt", (0.76, 0.80, 0.90), 6.42)  # the wings' sides toward the arches, which the app's sun lights through the building
# The east wing's side toward the hangar: in front_tan it mirrored the sky, and the film has it 10 L* under the front (M, 057).
OUTER = Paint("tan_matt", (0.855, 0.90, 1.0), 6.42)
WING, SINGLE, ROOM = Paint("front_tan", 1.0, 6.42), Paint("front_tan", 1.0, 3.50), Paint("front_tan", 1.0, 3.72)
RECESS, VAULT, BOARDS = Paint("front_tan", RECESS_TONE), Paint("tan_matt", VAULT_TINT), Paint("front_tan", BOARD_TONE)
PIERS = Paint("front_tan", 0.80)  # the arches' wall, under a beam that has 1.2 to 1.8 times its light in 057, 059 and 063
WELL_DARK, WELL_PALE, GREY_TOP = Paint("trim_dark", 0.45), Paint("roof_white", 0.55), Paint("trim_dark", 0.95)
BALCONY_DOOR = Paint("rail", (0.45, 0.55, 0.70))  # the door, seen between the bars: 0.22 to 0.47 of the light of the rail beside it (M, 059, 063)
GALLERY_TOP = Paint("tan_matt", MATT_TIMBER)  # in timber_dark it drew a pale line across the front, seen flat from over the runway (app, run 2)
FLOOR_TOP, FLOOR_FRONT = Paint("tan_matt", MATT_TIMBER), Paint("front_tan", 0.65)


# ================================================================ roofs and walls as solids
NORTH, EAST, SOUTHWARD, WEST = (0, 1), (1, 0), (0, -1), (-1, 0)


def clipped(ring, gap):
    """The part of an outline seen from above where gap(u, v), which is linear, is not negative."""
    kept = []
    for a, b in zip(ring, [*ring[1:], *ring[:1]]):
        da, db = gap(*a), gap(*b)
        kept += [a] if da >= -1e-9 else []
        if (da > 1e-9 and db < -1e-9) or (da < -1e-9 and db > 1e-9):
            kept.append(tuple(np.add(a, np.subtract(b, a) * da / (da - db))))
    return kept


def facets(outline, planes):
    """A roof over an outline: each plane with the part over which it is the lowest."""
    found = []
    for plane in planes:
        ring = outline
        for other in planes:
            ring = clipped(ring, lambda u, v, other=other: other(u, v) - plane(u, v)) if other is not plane else ring
        found += [(plane, ring)] if len(ring) > 2 else []
    return found


def within(roof, area):
    """The part of a roof over a rectangle."""
    ((u0, u1), (v0, v1)), found = area, []
    for plane, ring in roof:
        for gap in (lambda u, v: u - u0, lambda u, v: u1 - u, lambda u, v: v - v0, lambda u, v: v1 - v):
            ring = clipped(ring, gap)
        found += [(plane, ring)] if len(ring) > 2 else []
    return found


def rim(outline, ring):
    """The edges of a facet that lie on the outline, each with its outward direction. The outline runs anticlockwise."""
    for p, q in zip(ring, [*ring[1:], ring[0]]):
        for a, b in zip(outline, [*outline[1:], outline[0]]):
            out = normalised(np.array([b[1] - a[1], a[0] - b[0]]))
            beyond = max(math.dist(a, x) + math.dist(x, b) - math.dist(a, b) for x in (p, q))
            if math.dist(p, q) > 1e-6 and beyond < 1e-9:
                yield p, q, out


def slab(name, outline, roof, tiled=None):
    """A roof: tiles over an outline, dark timber on its edge and under it. tiled is the way an edge faces that takes the tiles' paint,
    because it stands only centimetres over the next roof."""
    shell = Shell(name, nowhere)
    for plane, ring in roof:
        top, foot = ([(u, v, plane(u, v) - deep) for u, v in ring] for deep in (0, THICK))
        shell.add(top, slot(Paint("tile_clay", 1.0, None, plane)), (-plane.du, -plane.dv, 1))
        shell.add(foot, slot(TIMBER), (plane.du, plane.dv, -1))
        for p, q, out in rim(outline, ring):
            edge = Paint("tile_clay") if tiled and np.dot(tiled, out) > 0.9 else TIMBER
            shell.add([(*p, plane(*p) - THICK), (*q, plane(*q) - THICK), (*q, plane(*q)), (*p, plane(*p))], slot(edge), (*out, 0))
    return shell.solid()


def body(name, walls, roof, paint, cells=()):
    """The walls under a roof, from the skirt to the middle of the roof's slab. cells are the openings, each with its wall's direction in front."""
    shell = Shell(name, nowhere)
    for plane, ring in within(roof, walls):
        shell.add([(u, v, plane(u, v) - THICK / 2) for u, v in ring], slot(INSIDE), UP)
        shell.add([(u, v, SKIRT) for u, v in ring], slot(TAN), DOWN)
        for p, q, out in rim(rectangle(*walls), ring):
            here = [(*c[:4], slot(c[4])) for way, *c in cells if np.dot(way, out) > 0.9]
            heads = tuple(plane(*x) - THICK / 2 for x in (p, q))
            wall(shell, (p, q), ((SKIRT, SKIRT), heads), (*out, 0), (here, slot(paint)))
    return shell.solid()


def solid(name, outline, low, high, paints):
    """A closed block of one paint, or of three: sides, top, foot."""
    looks = tuple(slot(p) for p in paints) if isinstance(paints, tuple) and not isinstance(paints, Paint) else slot(paints)
    return block(name, outline, low, high, looks, ground=nowhere)


def pane(way, span, heights, made=PLAIN, kinds=("dark",)):
    """A window or a door: timber, and in it the panes of each leaf. kinds are the leaves' lights, over again where there are more leaves."""
    (a, b), (foot, head) = sorted(span), heights
    low, high, x = foot + made.frame if made.sill is None else made.sill, head - made.frame, a + made.frame
    bars = made.post * (len(made.leaves) - 1) + BAR * sum(many - 1 for many in made.leaves)
    wide, tall = (b - a - 2 * made.frame - bars) / sum(made.leaves), (high - low - BAR * (made.rows - 1)) / made.rows
    found = [(way, a, b, foot, head, TIMBER)]
    for k, many in enumerate(made.leaves):
        glass = Paint("glass_side" if way in (EAST, WEST) else "glass", window=(low, high, kinds[k % len(kinds)]))
        for left in (x + j * (wide + BAR) for j in range(many)):
            found += [(way, left, left + wide, h, h + tall, glass) for h in (low + r * (tall + BAR) for r in range(made.rows))]
        x += many * (wide + BAR) - BAR + made.post
    return found


def front_cells(spots, wing):
    """The openings of a wing's front."""
    found = [c for span in spots["windows"] for c in pane(NORTH, span, UPPER, UPPER_PANES)]
    found += pane(NORTH, spots["door"], DOORS_H, WING_DOOR, DOOR_KINDS[wing])
    return found + pane(NORTH, spots["wide"], LOWER, WIDE_PANES, WIDE_KINDS[wing])


def inner_cells(way, wing, windows):
    """A wing's side toward the arches: the boards at the gallery's end, the door beside the arches, and the windows."""
    found = [(way, -99, 99, -99, 99, COURT), (way, BACK_WALL, POST_OUT, GALLERY_FLOOR, END_BOARDS, TIMBER)]
    found.append((way, *INNER_DOOR[wing], SKIRT, INNER_DOOR_HEAD, TIMBER))
    return found + [c for a, b, *h in windows for c in pane(way, (a, b), h, INNER_PANES)]


def west_wing():
    cells = inner_cells(EAST, "west", W_INNER) + front_cells(W_FRONT, "west")
    cells += [c for span in WEST_UPPER for c in pane(WEST, span, WEST_UPPER_H)]
    cells += pane(WEST, WEST_LOWER["wing"], WEST_LOWER_H) + [(WEST, *WEST_DOOR, SKIRT, DOOR_HEAD, TIMBER)]
    outline = rectangle(*W_EAVES)
    roof = facets(outline, (W_WEST, W_EAST, W_NORTH, W_SOUTH))
    return [slab("west wing roof", outline, roof), body("west wing", (W_WALLS, (W_BACK, FRONT)), roof, WING, cells)]


def west_room():
    """The room that stands out under the low roof on the west side."""
    outline = rectangle(*LOW_EAVES)
    roof = facets(outline, (LOW_WEST, LOW_NORTH, LOW_SOUTH))
    cells = [c for span, made in zip(WEST_LOWER["room"], ROOM_PANES) for c in pane(WEST, span, WEST_LOWER_H, made)]
    cells += pane(NORTH, ROOM_DOOR, (SKIRT, DOOR_HEAD), ROOM_DOOR_PANES)
    return [slab("low roof", outline, roof), body("west room", LOW_ROOM, roof, ROOM, cells)]


def east_roof():
    """The outline and the facets of the east wing's roof. Its southern part is wider and higher, and hips down onto the northern one."""
    (west, _), (_, north) = E_EAVES_N
    (_, far), (south, step) = E_EAVES_S
    east = float(crossing(E_EAST_N, E_NORTH_S, 1, step)[0])  # the valley runs into the corner of the eaves: 18.44, where the lidar has 18.4
    outline = [(west, south), (far, south), (far, step), (east, step), (east, north), (west, north)]
    upper = facets(rectangle((west, east), (step - 5, north)), (E_WEST, E_EAST_N, E_NORTH))
    upper = [(p, clipped(ring, lambda u, v, p=p: p(u, v) - E_NORTH_S(u, v))) for p, ring in upper]
    lower = facets(rectangle((west, far), (south, step + 0.5)), (E_WEST, E_EAST_S, E_NORTH_S, E_SOUTH))
    for k, (plane, ring) in enumerate(lower):
        ring = ring if plane is E_WEST else clipped(ring, lambda u, v: step - v)
        lower[k] = plane, clipped(ring, lambda u, v: E_NORTH_S(u, v) - E_EAST_N(u, v)) if plane is E_NORTH_S else ring
    return outline, upper + lower


def east_wing():
    (west, east, far), (outline, roof) = E_WALLS, east_roof()
    outer, inner = (EAST, -99, 99, -99, 99, OUTER), inner_cells(WEST, "east", E_INNER)
    cells = [*inner, outer] + front_cells(E_FRONT, "east") + [c for a, b, *h in E_OUTER for c in pane(EAST, (a, b), h)]
    back = pane(SOUTHWARD, E_BACK_WINDOW[:2], E_BACK_WINDOW[2:], UPPER_PANES)
    return [
        slab("east wing roof", outline, roof), body("east wing, north", ((west, east), (E_STEP, FRONT)), roof, WING, cells),
        body("east wing, south", ((west, far), (SOUTH, E_STEP)), roof, WING, [*inner, outer, *back]),
    ]  # fmt: skip


def middle():
    """The middle with its single storey behind, the entrance gable and the lean-to. All run a little into the wings, where the union ends them.

    Two roofs of one plane touch at v SEAM and never overlap: rounding would leave slivers between them."""
    (west, south), east, start = SOUTH_EAVES, E_WALLS[0] + 0.1, LEAN_TO_EAVES[0][0]
    across = rectangle((-3.4, 13.7), (SEAM, MIDDLE_EAVE))  # past both valleys
    behind, gable = rectangle((west, east), (south, SEAM)), rectangle(*GABLE_EAVES)
    over, lean = rectangle((start, east), (south - 0.45, south)), rectangle(*LEAN_TO_EAVES)
    high, low, porch = facets(across, (FRONT_SLOPE, BACK_SLOPE)), facets(behind, (BACK_SLOPE, SOUTH_WEST)), facets(gable, (GABLE_WEST, GABLE_EAST))
    cells = pane(WEST, WEST_LOWER["south"], WEST_LOWER_H)
    for u, kind in zip(SOUTH_WINDOWS, ("upper", "dark", "dark 2", "dark")):
        cells += pane(SOUTHWARD, (u - SOUTH_WIDE / 2, u + SOUTH_WIDE / 2), SOUTH_H, UPPER_PANES, (kind,))
    door = pane(SOUTHWARD, GABLE_DOOR[:2], (SKIRT, GABLE_DOOR[2]), SOUTH_DOOR)
    return [
        slab("middle roof", across, high), body("middle", ((-3.4, 13.7), (SEAM, BACK_WALL)), high, RECESS, back_wall_cells()),
        slab("south roof", behind, low, EAST), body("south", ((W_WALLS[0], east), (SOUTH, SEAM)), low, SINGLE, cells),
        slab("gable roof", gable, porch), body("gable", (GABLE_WALL[0], (GABLE_WALL[1], GABLE_EAVES[1][1])), porch, SINGLE, door),
        slab("south roof over the lean-to", over, facets(over, (BACK_SLOPE,)), EAST), slab("lean-to", lean, facets(lean, (LEAN_TO,))),
    ]  # fmt: skip


# ================================================================ arches and gallery
def back_wall_cells():
    """The wall behind the arches and the gallery: the glass in the arches, the window bands, and the boards under them."""
    found = [(NORTH, *span, GALLERY_FLOOR - 0.1, BAND_H[0], BOARDS) for span in BANDS]
    found += [c for span, kinds in zip(BANDS, BAND_KINDS) for c in pane(NORTH, span, BAND_H, BAND_PANES, kinds)]
    return found + [c for k, u in enumerate(ARCHES) for c in arch_panes(u, k in GLAZED_ARCHES, ARCH_KINDS[k])]


def arch_panes(u, window, kind):
    """The timber and the panes behind one arch, which cuts off what lies past it: a window over a sill, or double doors with glass round them."""
    far, head = ARCH_WIDE / 2 + 0.1, SPRING + ARCH_WIDE / 2 + 0.1
    widths = (BAR,) * 3 if window else DOOR_STILES
    uprights = sorted({(s * x, w) for x, w in zip(ARCH_BARS, widths) for s in (-1, 1)} | {(-far, 0.0), (far, 0.0)})
    levels = [(SILL, 2 * FRAME), *((h, TRANSOM if h == ARCH_ROWS[-1] else BAR) for h in ARCH_ROWS), (head, 0.0)]
    glass = Paint("glass", window=(SILL, head, kind))
    found = [(NORTH, u - far, u + far, SILL if window else SKIRT, head, TIMBER)]
    for (a, wide), (b, next_wide) in pairwise(uprights):
        for (low, thick), (high, next_thick) in pairwise(levels):
            found.append((NORTH, u + a + wide / 2, u + b - next_wide / 2, low + thick / 2, high - next_thick / 2, glass))
    return found


def arcade():
    """The wall with the four arches, a floor in each, and the gallery's floor with its pale beam, posts and rail."""
    west, east, half = W_WALLS[1] - 0.3, E_WALLS[0] + 0.3, ARCH_WIDE / 2
    section, paints = [(west, SKIRT)], []
    for u in sorted(ARCHES):
        turn = [math.radians(180 - 180 * k / 16) for k in range(17)]
        opening = [(u - half, SKIRT), *((u + half * math.cos(a), SPRING + half * math.sin(a)) for a in turn), (u + half, SKIRT)]
        section += opening
        paints += [TAN] + [VAULT] * (len(opening) - 1)
    section += [(east, SKIRT), (east, BEAM_FOOT + 0.13), (west, BEAM_FOOT + 0.13)]
    paints += [TAN, INSIDE, INSIDE, INSIDE, PIERS]
    deep = BACK_WALL - 0.2
    made = [profile("arches", 1, (deep, ARCH_WALL), section, [slot(p) for p in paints], ground=nowhere)]
    for u in ARCHES:
        sides = rectangle((u - half - 0.1, u + half + 0.1), (deep, ARCH_WALL - 0.02))
        top = lambda u, v: ground(u) + FLOOR - FLOOR_FALL * (v - BACK_WALL) / (ARCH_WALL - BACK_WALL)
        made.append(solid("arch floor", sides, SKIRT, top, (FLOOR_FRONT, FLOOR_TOP, TAN)))
    outline = [(west, deep), (east, deep), (east, BEAM_OUT), (BEAM_END, BEAM_OUT), (BEAM_END, ARCH_WALL), (west, ARCH_WALL)]
    made.append(solid("gallery floor", outline, BEAM_FOOT, GALLERY_FLOOR, (TAN, GALLERY_TOP, VAULT)))
    for u in (*POSTS, END_POST):
        made.append(solid("gallery post", rectangle((u - POST / 2, u + POST / 2), (POST_OUT - POST, POST_OUT)), POST_FOOT, 5.67, TIMBER))
    return [*made, solid("gallery rail", rectangle((POSTS[-1], E_WALLS[0] + 0.1), (POST_OUT - 0.12, POST_OUT - 0.06)), *RAIL, TIMBER)]


def low_wall(span):
    """A low wall with a pier at each end. The one at the wing stands in the wing's wall."""
    (a, b), (low, high) = span, LOW_H
    ends = (a - 0.2, b) if a < 0 else (a, b + 0.2)
    top = [(ends[1], high), (b - PIER, high), (b - PIER, low), (a + PIER, low), (a + PIER, high), (ends[0], high)]
    section = [(ends[0], SKIRT), (ends[1], SKIRT), *top]
    return profile("low wall", 1, LOW_V, section, slot(TAN), ground=nowhere)


# ================================================================ balconies
def balcony(span, door):
    """A balcony: slab, three closed panels, hand rail and posts."""
    (u0, u1), (back, front), (foot, floor) = span, BALCONY_V, BALCONY_H
    (a0, a1, b), (high, wide) = (u0 + PANEL, u1 - PANEL, front - PANEL), PIT
    shell, dark, pale, dim = Shell("balcony", nowhere), *(slot(p) for p in (TIMBER, Paint("rail", RAIL_TONE), BALCONY_DOOR))
    level = ((foot, foot), (PANEL_TOP, PANEL_TOP))
    timber = [(-99, 99, foot, floor, dark)]
    wall(shell, ((u0, front), (u1, front)), level, (0, 1, 0), ([*timber, (*door, floor, PANEL_TOP, dim)], pale))
    for u, a, way in ((u0, a0, -1), (u1, a1, 1)):
        wall(shell, ((u, back), (u, front)), level, (way, 0, 0), (timber, pale))
        shell.add([(u, back, PANEL_TOP), (u, front, PANEL_TOP), (a, b, PANEL_TOP), (a, back, PANEL_TOP)], dark, UP)
        shell.add([(a, back, high), (a, b, high), (a, b, PANEL_TOP), (a, back, PANEL_TOP)], pale, (-way, 0, 0))
        shell.add([(a, back, high), (a, b, high), (a - way * wide, back, floor)], dark, (-way * 0.4, 0, 1))
    shell.add([(u0, front, PANEL_TOP), (u1, front, PANEL_TOP), (a1, b, PANEL_TOP), (a0, b, PANEL_TOP)], dark, UP)
    shell.add([(a0, b, high), (a1, b, high), (a1, b, PANEL_TOP), (a0, b, PANEL_TOP)], pale, (0, -1, 0))
    shell.add([(a0, b, high), (a1, b, high), (a1 - wide, back, floor), (a0 + wide, back, floor)], dark, (0, -0.4, 1))
    shell.add([(u0, back, foot), (u1, back, foot), (u1, front, foot), (u0, front, foot)], dark, DOWN)
    line = [(u0, foot), (u1, foot), (u1, PANEL_TOP), (a1, PANEL_TOP), (a1, high), (a1 - wide, floor), (a0 + wide, floor), (a0, high), (a0, PANEL_TOP)]
    shell.add([(u, back, h) for u, h in [*line, (u0, PANEL_TOP)]], slot(INSIDE), (0, -1, 0))
    made = [shell.solid(), solid("hand rail", rectangle((u0 - 0.02, u1 + 0.02), (b, front + 0.02)), *HAND_RAIL, TIMBER)]
    for ends in ((u0 - 0.02, a0), (a1, u1 + 0.02)):
        made.append(solid("side rail", rectangle(ends, (back, front - 0.05)), *HAND_RAIL, TIMBER))
    for a in (u0 - 0.01, u1 + 0.01 - CORNER):
        for v0, v1 in ((back, FRONT + 0.06), (front + 0.01 - CORNER, front + 0.01)):
            made.append(solid("balcony post", rectangle((a, a + CORNER), (v0, v1)), foot - 0.08, HAND_RAIL[0] + 0.02, TIMBER))
    return made


# ================================================================ the union
def joined(solids, pits):
    """The solids as one closed shape without anything inside it, less the pits. Each face's material slot is the number of its Paint."""
    empty, base = [bpy.data.materials.new(f"slot{i}") for i in range(len(SLOTS))], None
    for made in (*solids, *pits):
        sides = Counter(pair for ids, *_ in made.triangles for pair in ((ids[0], ids[1]), (ids[1], ids[2]), (ids[2], ids[0])))
        if any(sides[(b, a)] != n for (a, b), n in sides.items()):
            raise ValueError(f"{made.name} is not closed, so it cannot be joined")
        mesh = bpy.data.meshes.new(made.name)
        mesh.from_pydata([tuple(p) for p in made.points], [], [ids for ids, *_ in made.triangles])
        for material in empty:
            mesh.materials.append(material)
        mesh.polygons.foreach_set("material_index", [int(name) for _, name, *_ in made.triangles])
        item = bpy.data.objects.new(made.name, mesh)
        bpy.context.scene.collection.objects.link(item)
        if base is None:
            base = item
            continue
        step = base.modifiers.new(made.name, "BOOLEAN")
        step.operation, step.solver = "DIFFERENCE" if made in pits else "UNION", "EXACT"
        step.material_mode, step.object = "INDEX", item
    bm = bmesh.new()
    bm.from_object(base, bpy.context.evaluated_depsgraph_get())
    for item in list(bpy.context.scene.collection.objects):
        bpy.data.objects.remove(item)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=bm.edges)
    simplify(bm)
    return bm


def simplify(bm):
    """One face for each flat patch of one Paint."""
    bmesh.ops.dissolve_limit(bm, angle_limit=0.0005, use_dissolve_boundaries=False, verts=bm.verts, edges=bm.edges, delimit={"MATERIAL"})
    bm.normal_update()


def parted(bm):
    """The same shape in triangles, since a cut across a hollow face leaves open edges."""
    made, found = bmesh.new(), {}
    spots = {v: made.verts.new(v.co) for v in bm.verts}
    for face in bm.faces:
        ring, away = list(face.verts), int(np.argmax(np.abs(face.normal)))
        flat = [tuple(x for i, x in enumerate(v.co) if i != away) for v in ring]
        _, _, triangles, came, *_ = delaunay_2d_cdt(flat, [(i, (i + 1) % len(ring)) for i in range(len(ring))], [], 0, 1e-7)
        for triangle in triangles:
            corners = [ring[came[i][0]] for i in triangle]
            if not inside(np.mean([flat[came[i][0]] for i in triangle], axis=0), flat):
                continue
            (a, b, c) = (v.co for v in corners)
            corners = corners if (b - a).cross(c - a).dot(face.normal) > 0 else corners[::-1]
            key = frozenset(corners)
            if found.pop(key, None) is None:  # two on the same corners lie back to back and enclose nothing
                found[key] = (corners, face.material_index)
    for corners, number in found.values():
        made.faces.new([spots[v] for v in corners]).material_index = number
    bm.free()
    made.normal_update()
    return made


def cut(bm, chosen, through, normal, near=1e-4):
    """Parts the faces for which chosen(face) holds along a plane. A corner no farther than near from it takes the cut, so no sliver is left."""
    faces = [f for f in bm.faces if chosen(f)]
    geometry = {*faces, *(e for f in faces for e in f.edges), *(v for f in faces for v in f.verts)}
    bmesh.ops.bisect_plane(bm, geom=list(geometry), dist=near, plane_co=through, plane_no=normal)
    bm.normal_update()


def shaded(bm):
    """Parts the walls where the darkening at the ground and the shade under the eaves change, and the tiles where their shades do."""
    paint, upright = lambda f: SLOTS[f.material_index], lambda f: abs(f.normal.z) < 0.3
    for axis, reach in ((0, LEAN_TO_EAVES[0]), (1, W_EAVES[1])):  # corners for the shades between patches of tiles
        for place in np.arange(PATCH_FROM, reach[1], PATCH_STEP):
            through, way = ([x if i == axis else 0.0 for i in range(3)] for x in (place, 1.0))
            cut(bm, lambda f: paint(f).plane is not None, through, way, 0.08)
    for eave in sorted({p.eave for p in SLOTS if p.eave}):
        for level in (eave - EAVE_REACH, eave):
            cut(bm, lambda f, eave=eave: upright(f) and paint(f).eave == eave, (0, 0, level), (0, 0, 1))
    for row in GROUND_ROWS:
        cut(bm, lambda f: upright(f) and paint(f).material not in HEAD_ON, (0, 0, row), (-SLOPE, 0, 1))
    # In triangles again: a cut leaves a corner on a neighbour's slanting edge, and Shell then fills in one without area, which opens the shape.
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")


def house():
    """Everything that is joined, as one closed shape with its paints."""
    solids = [*east_wing(), *west_wing(), *west_room(), *middle(), *arcade(), *(low_wall(span) for span in LOW_WALLS)]
    solids += [s for span, spots in zip(BALCONIES, (E_FRONT, W_FRONT)) for s in balcony(span, spots["door"])]
    # The plant's wells are sunk into the tiles. A block taken away leaves its sides as the pit's sides and its foot as the pit's floor.
    bm = parted(joined(solids, [solid("well", rectangle(*area), WELL_FLOOR, 6.2, (WELL_DARK, WELL_DARK, WELL_PALE)) for area in WELLS]))
    shaded(bm)
    seen = [np.round(f.calc_center_median(), 2).tolist() for f in bm.faces if SLOTS[f.material_index] == INSIDE]
    if seen:
        raise ValueError(f"faces meant to lie inside the building are in sight: {seen[:8]}")
    shell = Shell("house", ground)
    for face in bm.faces:
        if 2 * face.calc_area() < 2.9e-5 * max(e.calc_length() for e in face.edges):
            continue  # its corners lie on one line: the face beside it is given them all
        shell.add([tuple(v.co) for v in face.verts], SLOTS[face.material_index].look(), tuple(face.normal))
    bm.free()
    return shell.solid()


# ================================================================ on the roofs
def crossing(p, q, axis, value):
    """Where two planes meet at a given u (axis 0) or v (axis 1), as a point."""
    here, along = (p.du - q.du, p.dv - q.dv), 1 - axis
    other = -(p.base - q.base + here[axis] * value) / here[along]
    spot = (value, other) if axis == 0 else (other, value)
    return np.array([*spot, p(*spot)])


def corner(p, q, r):
    """Where three planes meet."""
    spot = np.linalg.solve([[p.du - q.du, p.dv - q.dv], [p.du - r.du, p.dv - r.dv]], [q.base - p.base, r.base - p.base])
    return np.array([*spot, p(*spot)])


def hip_end(p, q, u, v):
    """Where the cap of a hip ends: CAP_END before the first eave the hip meets, each given as its place and the way out. It need not run
    into the corner: beyond an eave the cap's end would hang before the timber."""
    return max((crossing(p, q, axis, place - way * CAP_END) for axis, (place, way) in enumerate((u, v))), key=lambda spot: spot[2])


def ridges():
    """Every ridge and hip in sight, as pairs of points. Valleys have no caps."""
    (_, east), (south, step) = E_EAVES_S
    (left, right), (back, front) = W_EAVES
    first, second, third = corner(E_WEST, E_EAST_N, E_NORTH), corner(E_WEST, E_EAST_N, E_NORTH_S), corner(E_WEST, E_EAST_S, E_NORTH_S)
    last, ahead, behind = corner(E_WEST, E_EAST_S, E_SOUTH), corner(W_WEST, W_EAST, W_NORTH), corner(W_WEST, W_EAST, W_SOUTH)
    found = [(first, second), (second, third), (third, last), (ahead, behind)]
    inner, narrow = (E_EAVES_N[0][0], -1), (E_EAVES_N[0][1], 1)
    found += [(first, hip_end(p, E_NORTH, u, (E_EAVES_N[1][1], 1))) for p, u in ((E_WEST, inner), (E_EAST_N, narrow))]
    found.append((third, hip_end(E_EAST_S, E_NORTH_S, (east, 1), (step, 1))))
    found += [(last, hip_end(p, E_SOUTH, u, (south, -1))) for p, u in ((E_WEST, inner), (E_EAST_S, (east, 1)))]
    for p, u in ((W_WEST, (left, -1)), (W_EAST, (right, 1))):
        found += [(ahead, hip_end(p, W_NORTH, u, (front, 1))), (behind, hip_end(p, W_SOUTH, u, (back, -1)))]
    found.append((corner(FRONT_SLOPE, BACK_SLOPE, W_EAST), corner(FRONT_SLOPE, BACK_SLOPE, E_WEST)))
    corner_eaves, well = [(place, -1) for place in SOUTH_EAVES], WELLS[0][1][0]
    found.append((hip_end(BACK_SLOPE, SOUTH_WEST, *corner_eaves), crossing(BACK_SLOPE, SOUTH_WEST, 1, well - 0.05)))
    found.append((crossing(GABLE_WEST, GABLE_EAST, 1, GABLE_EAVES[1][0] + 0.07), corner(GABLE_WEST, GABLE_EAST, BACK_SLOPE)))
    low = ((LOW_NORTH, (LOW_EAVES[1][1], 1)), (LOW_SOUTH, (LOW_EAVES[1][0], -1)))
    return found + [(hip_end(LOW_WEST, p, (LOW_EAVES[0][0], -1), v), crossing(LOW_WEST, p, 0, W_WALLS[0])) for p, v in low]


def cap(a, b):
    """A closed half-round strip along a ridge or a hip, sunk a little into the tiles."""
    along = normalised(b - a)
    side = normalised(np.cross(along, UP))
    over, shell = np.cross(side, along), Shell("cap", ground)
    turn, half = [math.pi * k / CAP_FACES for k in range(CAP_FACES + 1)], CAP_WIDE / 2
    # Flared, so that it draws no line where it meets the tiles, and with no level foot.
    section = [(half * math.cos(t), CAP_HIGH * math.sin(t)) for t in turn] + [(-half - 0.02, -0.07), (0.0, -0.17), (half + 0.02, -0.07)]
    # All but the foot is lit as a level face, or one side of every cap turns black.
    foot = Paint("tile_clay", CAP_TONE).look()
    crest, flank = ((*look[:2], True, *look[3:]) for look in (foot, Paint("tan_matt", CAP_SIDE_TINT).look()))
    looks = {CAP_FACES // 2: crest, CAP_FACES + 1: foot, CAP_FACES + 2: foot}
    ways = [way + (CAP_LEAN if way[2] < 0.1 else 0) * over for way in (-along, along)]
    ring = [
        [end + x * side + z * over + (z - CAP_HIGH) * (over @ out) / (way @ out) * -way for x, z in section]
        for end, way, out in zip((a, b), (-along, along), ways)
    ]
    for i in range(len(section)):
        j = (i + 1) % len(section)
        (x0, z0), (x1, z1) = section[i], section[j]
        out = (z1 - z0) * side + (x0 - x1) * over
        shell.add([ring[0][i], ring[0][j], ring[1][j], ring[1][i]], looks.get(i, flank), out)
    for corners, out in zip(ring, ways):
        shell.add(corners, flank, out)
    return shell.solid()


def roof_light(place, plane, top):
    """A closed box over the tiles, parallel to them: a pale rim round glass, or round a grey lid."""
    shell, rim_look = Shell("roof light", ground), Paint("roof_white", 0.85).look()
    at = lambda ring, high: [(*p, plane(*p) + high) for p in ring]
    (u0, u1), (v0, v1) = place
    outline, out = rectangle(*place), (-plane.du, -plane.dv, 1)
    pit = at(rectangle((u0 + RIM, u1 - RIM), (v0 + RIM, v1 - RIM)), LIGHT_HIGH)
    shell.add(at(outline, LIGHT_HIGH), rim_look, out, [pit])
    shell.add(pit, top.look(), out)
    shell.add(at(outline, -0.10), rim_look, (plane.du, plane.dv, -1))
    for p, q in pairwise([*outline, outline[0]]):
        shell.add([*at((p, q), -0.10), *at((q, p), LIGHT_HIGH)], rim_look, (q[1] - p[1], p[0] - q[0], 0))
    return shell.solid()


def roof_lights():
    rows = [(LIGHTS_U, LIGHT_WIDE, LIGHTS_FRONT, GLASS), (LIGHTS_U, LIGHT_WIDE, LIGHTS_BACK, GLASS), (SMALL_U, SMALL_WIDE, SMALL_V, GREY_TOP)]
    slope = lambda v: FRONT_SLOPE if v[0] > 3.4 else BACK_SLOPE
    return [roof_light(((u - wide / 2, u + wide / 2), v), slope(v), top) for many, wide, v, top in rows for u in many]


def chimney():
    """The brick shaft from under the tiles with its dark cap, as one shape."""
    (u, v), (wide, long), (high, out) = CHIMNEY, CHIMNEY_WIDE, CHIMNEY_CAP
    around = lambda more: rectangle((u - wide / 2 - more, u + wide / 2 + more), (v - long / 2 - more, v + long / 2 + more))
    shell, brick, dark = Shell("chimney", ground), Paint("trim_dark", BRICK).look(), Paint("trim_dark", 0.7).look()
    inner, outer, neck, low = around(0), around(out), CHIMNEY_TOP - high, lambda p: E_WEST(*p) - 0.10
    for i in range(4):
        (p, q), (r, s) = ((ring[i], ring[(i + 1) % 4]) for ring in (inner, outer))
        way = (q[1] - p[1], p[0] - q[0], 0)
        wall(shell, (p, q), ((low(p), low(q)), (neck, neck)), way, ((), brick))
        wall(shell, (r, s), ((neck, neck), (CHIMNEY_TOP, CHIMNEY_TOP)), way, ((), dark))
        shell.add([(*x, neck) for x in (p, q, s, r)], dark, DOWN)
    shell.add([(*p, CHIMNEY_TOP) for p in outer], dark, UP)
    shell.add([(*p, low(p)) for p in inner], brick, (E_WEST.du, 0, -1))
    return [shell.solid()]


# ================================================================ lanterns
def lantern(place, foot, size):
    """A lantern on a wall, as one shape: a dark box with a pane on three sides, and a hipped lid."""
    (u, v, way), (wide, high, deep) = place, size
    way, dark, lens = np.array(way), TIMBER.look(), Paint("lamp_lens").look()
    side, half, neck = np.array([-way[1], way[0]]), wide / 2, foot + 0.72 * high
    lip = neck - 0.025  # the lid's rim hangs, so that its underside is not level
    heads = [foot + high - fall for fall in (0, 0.06, 0.06, 0)]  # no level top, which would show through the wall's corner
    shell, at = Shell("lantern", ground), lambda s, d: tuple(np.array([u, v]) + s * side + d * way)
    ring = lambda s, front: [at(-s, -0.03), at(-s, front), at(s, front), at(s, -0.03)]
    box, eave, crown = ring(half, deep), ring(half + 0.025, deep + 0.025), ring(half * 0.35, deep * 0.6)
    for i, out in enumerate((-side, way, side, -way)):
        j = (i + 1) % 4
        axis = int(out[0] != 0)  # the wall runs along v when it looks along u
        ends = sorted((box[i][axis], box[j][axis]))
        cells = [(ends[0] + 0.035, ends[1] - 0.035, foot + 0.04, neck - 0.02, lens)] if i < 3 else []
        wall(shell, (box[i], box[j]), ((foot, foot), (neck, neck)), (*out, 0), (cells, dark))
        under = [] if i < 3 else [(*box[j], neck), (*box[i], neck)]  # against the wall the lid ends flush with the box
        shell.add([(*eave[i], lip), *under[::-1], (*eave[j], lip), (*crown[j], heads[j]), (*crown[i], heads[i])], dark, (*out, 0.5 * (i < 3)))
        if i < 3:
            shell.add([(*box[i], neck), (*box[j], neck), (*eave[j], lip), (*eave[i], lip)], dark, DOWN)
    shell.add([(*p, foot) for p in box], dark, DOWN)
    shell.add([(*p, h) for p, h in zip(crown, heads)], dark, UP)
    return shell.solid()


def lanterns():
    hung = [(u, ARCH_WALL, NORTH) for u in POSTS[:3]] if HAS_HUNG_LAMPS else []
    return [lantern(p, WALL_LAMP_FOOT, WALL_LAMP) for p in WALL_LAMPS] + [lantern(p, HUNG_LAMP_FOOT, HUNG_LAMP) for p in hung]


def build():
    SLOTS.clear()
    parts = {"house": [house()], "ridge caps": [cap(a, b) for a, b in ridges()], "roof lights": roof_lights()}
    parts |= {"chimney": chimney(), "lanterns": lanterns()}
    for name, solids in parts.items():
        print(f"TRIANGLES {name}: {sum(len(s.triangles) for s in solids)}")
    return to_object("del_monte_terminal", [s for solids in parts.values() for s in solids], make_materials())


# ================================================================ gates (brief, "Gates")
NIGHT_SPOTS = (  # opening, a place before one of its panes, the way to look, and its light (brief, "Night"; which leaves, run 3)
    *((f"arch at u {u}", (u + 0.25, 30, 2.4), (0, -1, 0), light) for u, light in ((10.24, 0.35), (7.03, 0.35), (3.75, 0.35), (0.47, 0.175))),
    *((f"wide window at u {u}", (u, 30, 2.7), (0, -1, 0), x) for u, x in ((12.9, 0.175), (13.9, 0.35), (15.1, 0.35), (16.2, 0.35))),
    *((f"wide window at u {u}", (u, 30, 2.7), (0, -1, 0), x) for u, x in ((-6.7, 0.35), (-5.7, 0.35), (-4.4, 0.175), (-3.4, 0.35))),
    *((f"gallery band at u {u}", (u, 30, 5.2), (0, -1, 0), light) for u, light in ((10.0, 0.0), (7.3, 0.20), (4.0, 0.20), (0.8, 0.0))),
    ("east wing's door", (14.0, 30, 5.6), (0, -1, 0), 0.20), ("west wing's door", (-5.6, 30, 5.6), (0, -1, 0), 0.0),
    ("east wing's window", (15.8, 30, 5.8), (0, -1, 0), 0.0), ("south window at u -7", (-7.3, -30, 1.6), (0, 1, 0), 0.20),
    ("south window at u -5", (-5.3, -30, 1.6), (0, 1, 0), 0.0), ("roof light", (3.55, 5.3, 30), (0, 0, -1), 0.0),
)  # fmt: skip
CAB = {"flattening on": (147.8, -81.7, 21.38), "flattening off": (147.8, -81.7, 33.44)}  # D
FOCAL = {60: 1663.0, 15: 7292.0}  # pixels, for a window 1920 wide


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)
        beside = glb.Glb(HANGAR).corners.reshape(-1, 3) + HANGAR_AT
        self.hangar = BVHTree.FromPolygons(beside.tolist(), np.arange(len(beside)).reshape(-1, 3).tolist())
        p, self.kind = self.model.corners, np.array([m["name"] for m in self.model.materials], object)[self.model.material]
        for t in (q["triangles"] for q in self.parts if p[q["triangles"]][:, :, 2].min() > SKIRT + 1):
            if (self.kind[t] == "tan_matt").any():
                self.kind[t] = "round cap"  # the only small shape with that paint
        self.unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))

    def met(self, start, way):
        return self.probe.hit(start, way) or (np.full(3, -999.0), "nothing", None)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        wanted = ((LOW_EAVES[0][0], LEAN_TO_EAVES[0][1], 0.05), (LEAN_TO_EAVES[1][0], BALCONY_V[1], 0.05), (SKIRT, CHIMNEY_TOP, 0.01))
        for axis, low, high, (least, most, near) in zip("uvh", p.min(0), p.max(0), wanted):
            self.report.near(f"2 extent {axis} from", low, least, near)
            self.report.near(f"2 extent {axis} to", high, most, near)

    def roofs(self):
        wanted = {(12.5, 0): 7.09, (18, 0): 7.44, (-7, 6): 7.30, (-3, 6): 7.37, (5, 7): 6.36, (5, -5): 4.61, (-7, -6): 4.28}
        wanted |= {(15, -9): 3.32, (-9.8, 5): 3.82}
        for (u, v), h in wanted.items():
            point, name, _ = self.met((u, v, 40), DOWN)  # at -7, -6 a hip's cap, whose sides are tan_matt
            self.report.near(f"GT1 roof at {u}, {v}, looking down: {name}", point[2] if name in ("tile_clay", "tan_matt") else -999, h, 0.05)
        for name, high, along in (("east, v 8", 7.79, (14.645, 8)), ("east, v 0", 8.17, (15.808, 0)), ("west", 7.98, (-4.87, 7))):
            top = max(self.met((along[0] + du, along[1], 40), DOWN)[0][2] for du in np.linspace(-0.4, 0.4, 41))
            self.report.near(f"GT2 ridge, {name}: the cap's top over it", top - high, 0.07, 0.07)

    def front(self):
        level = lambda u, h: self.met((u, 30, h), (0, -1, 0))
        for u in ARCHES:
            point, name, _ = level(u + 0.25, 2.0)  # beside the bar in the arch's middle
            self.report.near(f"GT3 arch at u {u}, h 2, 0.25 aside: {name}", point[1] if name == "glass" else -999, 7.30, 0.05)
        for u in (8.6, 5.4, 2.1):
            point, name, _ = level(u, 2.0)
            self.report.near(f"GT3 pier at u {u}, h 2: {name}", point[1] if name == "front_tan" else -999, 8.35, 0.05)
        self.report.near("GT3 low wall at u 9, h 1", level(9, 1.0)[0][1], 14.4, 0.05)
        self.report.at_most("GT3 the way in at u 5, h 1: how far out it meets anything", level(5, 1.0)[0][1], 8.40)

    def courts(self):
        """The wings' sides toward the arches, and the wells: what the first build left out or had flat."""
        for wing, u, way, v in (("east", 11.8, (1, 0, 0), 11.9), ("west", -1.7, (-1, 0, 0), 11.1)):
            for what, spot, paint in (
                ("upper window", (v, 5.4), "glass_side"), ("lower window", (v, 2.3), "glass_side"),
                ("door", (8.8, 1.5), "timber_dark"), ("boards at the gallery's end", (8.0, 5.2), "timber_dark"),
            ):  # fmt: skip
                point, name, _ = self.met((5, *spot), way)
                self.report.near(f"GT3 {wing} wing's inner side, {what}: {name}", point[0] if name == paint else -999, u, 0.01)
        for u, v in ((-3.7, -2.5), (9.4, -2.5)):
            point, name, _ = self.met((u, v, 40), DOWN)
            self.report.near(f"GT1 well at {u}, {v}, looking down: {name}", point[2] if name == "roof_white" else -999, 4.83, 0.02)

    def shapes(self, material):
        """The least and greatest corner of every closed shape but the house that shows a material."""
        shown = self.model.material == self.model.material_named(material)
        found = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts if shown[p["triangles"]].any()]
        return [(q.min(0), q.max(0)) for q in found if q[:, 2].min() > SKIRT + 1]

    def runs(self, h, seen):
        """How many stretches of the front, at a height, meet what seen(point, material) asks for."""
        line = [seen(*self.met((u, 40, h), (0, -1, 0))[:2]) for u in np.arange(-9.0, 21.0, 0.04)]
        return sum(b and not a for a, b in pairwise([False, *line]))

    def counts(self):
        tops = [high[2] for low, high in self.shapes("trim_dark") if low[2] > 5 and np.hypot(*(0.5 * (low + high)[:2] - CHIMNEY)) < 0.5]
        found = {
            "arches": (self.runs(2.9, lambda p, name: name != "front_tan" and abs(p[1] - BACK_WALL) < 0.01), 4),
            "gallery bands": (self.runs(5.0, lambda p, name: name != "front_tan" and abs(p[1] - BACK_WALL) < 0.01), 4),
            "balconies": (self.runs(4.68, lambda p, name: p[1] > 15.4), 2),
            "roof lights": (len(self.shapes("roof_white")), 10), "lanterns": (len(self.shapes("lamp_lens")), 17),
            "chimney": (int(bool(tops) and abs(max(tops) - CHIMNEY_TOP) < 0.01), 1),
        }  # fmt: skip
        for name, (value, wanted) in found.items():
            self.report.near(f"GT4 {name}", value, wanted, 0)

    def tiles(self):
        """GT5: which way the tiles' picture runs on every sloped face, and how large it is."""
        chosen = np.flatnonzero((self.model.material == self.model.material_named("tile_clay")) & (np.ptp(self.model.uvs, axis=1).max(1) > 1e-4))
        turned, scale = 0.0, []
        for t in chosen:
            p, uv, unit = self.model.corners[t], self.model.uvs[t], self.unit[t]
            along = np.linalg.lstsq(uv[1:] - uv[0], p[1:] - p[0], rcond=None)[0]  # metres for one picture, along u and along v
            eave = normalised(np.cross(UP, unit))
            turned = max(turned, math.degrees(math.acos(min(1, abs(normalised(along[0]) @ eave)))))
            scale.append(np.linalg.norm(along, axis=1) / np.array(TILE))
        self.report.at_most("GT5 the tiles' u against the eave, degrees", turned, 1.0)
        self.report.at_most("GT5 size of the picture, farthest from the brief", float(np.abs(np.array(scale) - 1).max()), 0.02)

    def paint(self):
        self.report.at_most("1 vertex colour, highest", float(self.model.colours.max()), 1.0)
        self.report.near("1 images", len(self.model.images), 5, 0)
        for name, (_, rough, shine) in MATERIALS.items():
            made = self.model.materials[self.model.material_named(name)]
            base, extra = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
            tint = HEAD_ON[name] / GLASS_FACTOR if name in HEAD_ON else 1
            right = abs(base.get("roughnessFactor", 1) - rough) < 1e-3 and base.get("metallicFactor", 1) == 0
            right = right and abs(extra.get("specularFactor", 1) - shine) < 0.01 and abs(extra.get("specularColorFactor", (1, 1, 1))[0] - tint) < 0.01
            self.report.near(f"{name}: roughness, metallic and reflection as given", int(right), 1, 0)

    def night(self):
        """G5: what glows, how strongly, and which openings are lit, read through the picture as the app does."""
        lit = [m["name"] for m in self.model.materials if any(m.get("emissiveFactor", (0, 0, 0)))]
        self.report.near(f"G5 materials that glow: {sorted(lit)}", int(sorted(lit) == ["glass", "lamp_lens"]), 1, 0)
        lens = self.model.materials[self.model.material_named("lamp_lens")].get("emissiveFactor", (0, 0, 0))
        self.report.at_most("G5 lanterns, farthest channel from 0.50 of warm light", float(np.abs(np.array(lens) - 0.50 * WARM).max()), 0.005)
        glass = self.model.materials[self.model.material_named("glass")]
        source = self.model.json["textures"][glass["emissiveTexture"]["index"]]["source"]
        picture = textures.to_linear(self.model.picture(source))
        high, wide = picture.shape[:2]
        self.report.at_most("G5 brightest pane, share of the lanterns' light", float(picture.max() / lens[0]), 0.72)
        for name, start, way, level in NIGHT_SPOTS:
            point, paint, t = self.met(start, way)
            if paint != "glass":
                self.report.near(f"G5 {name}: meets {paint}", 0, 1, 0)
                continue
            weight = np.linalg.lstsq(np.vstack([self.model.corners[t].T, np.ones(3)]), np.append(point, 1), rcond=None)[0]
            u, v = weight @ self.model.uvs[t]
            found = picture[int((v % 1) * high) % high, int((u % 1) * wide) % wide, 0] / (NIGHT_FALL + (1 - NIGHT_FALL) * v)
            self.report.near(f"G5 {name}, light", float(found), level, 0.015)

    def behind(self, spot, eye):
        """How far behind the outermost face between a spot and the eye it lies, seen from above, and that face's paint; None where it is in sight,
        or where the hangar stands before both."""
        way, at, last = Vector(eye - spot).normalized(), 0.0, (None, None)
        if self.hangar.ray_cast(Vector(spot), way, 400.0)[0] is not None:
            return last
        while True:
            point, _, t, far = self.probe.tree.ray_cast(Vector(spot) + way * (at + 1e-3), way, 400.0)
            if point is None:
                return last
            at += far + 1e-3
            last = at * math.hypot(way.x, way.y), self.kind[t]

    def edge_on(self):
        """Gate 3: upward faces hidden close behind an outer wall that the cab sees almost edge-on, and that would show as dashes."""
        p, found = self.model.corners, []
        for t in np.flatnonzero((self.unit[:, 2] > 0.5) & (p[:, :, 2].max(1) > 0.4)):
            middle = p[t].mean(0)
            spots = [a + s * (b - a) for a, b in ((p[t][i], p[t][i - 1]) for i in range(3)) for s in np.linspace(0, 1, 7)] + [middle]
            for name, eye in CAB.items():
                for spot in (q + 0.02 * (middle - q) + 0.002 * self.unit[t] for q in spots):
                    (deep, before), sight = self.behind(spot, np.array(eye)), eye - spot
                    lean = math.asin(normalised(sight) @ self.unit[t])
                    if deep is not None and 0 < deep < 3.0 and 0 < lean < np.linalg.norm(sight) / (2 * FOCAL[60] * deep):
                        found.append((self.kind[t], before, name, *np.round(spot, 1).tolist(), round(deep, 1)))
        clay = {"tile_clay", "round cap"}
        alike = sorted({f[3:6] for f in found if clay.issuperset(f[:2])})
        self.report.note("3 round caps edge-on behind tiles of the same paint, left on purpose: how many places, and some", [len(alike), *alike[:6]])
        other = sorted({f for f in found if not clay.issuperset(f[:2])})
        self.report.near(f"3 places where the cab would see a hidden upward face as dashes: {other[:12]}", len(other), 0, 0)

    def photos(self):
        """Corners as they stand in the file, on the pixels read for them in the take-off film. The brief expects a miss of up to 17."""
        points = self.model.corners.reshape(-1, 3)
        for name, spot, wanted in PHOTO_CHECKS:
            nearest = points[np.linalg.norm(points - spot, axis=1).argmin()]
            found = pixel(VIEWS[name], nearest)
            self.report.at_most(f"photo {name}, {spot}, pixels from {wanted} (found {found.round(1).tolist()})", math.dist(found, wanted), 17)

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm."""
        pieces = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts]
        trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in pieces]
        touches = lambda i, j: bool(trees[i].overlap(trees[j])) or any(trees[j].find_nearest(Vector(p), 0.001)[0] for p in pieces[i])
        held, ahead = set(), [i for i, q in enumerate(pieces) if q[:, 2].min() < -2]
        while ahead:
            i = ahead.pop()
            held.add(i)
            ahead += [j for j in range(len(pieces)) if j not in held and j not in ahead and (touches(i, j) or touches(j, i))]
        loose = [np.round(q.mean(0), 2).tolist() for i, q in enumerate(pieces) if i not in held]
        self.report.near(f"pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)


def pixel(view, point):
    """Where a place falls in a frame of the take-off film, its lens distortion included, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, UP))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way = np.asarray(point, float) - view["eye"]
    flat = np.array([way @ right, -(way @ up)]) / (way @ ahead)
    return np.array([wide / 2, high / 2]) + FILM_FOCAL * flat * (1 + DISTORTION * (flat @ flat))


LEVELS_LEFT = (("trim_dark", 8.75, 8.85),)  # the underside of the chimney's cap, in the open round the shaft


def measure_terminal(path, out):
    gates = Gates(path)
    measure.standard(gates.report, gates.model, 40_000, megabytes=2, side=512, images=5, materials=10)
    checks = (gates.extent, gates.roofs, gates.front, gates.courts, gates.counts, gates.tiles, gates.paint, gates.night)
    for check in (*checks, gates.edge_on, gates.photos, gates.standing):
        check()
    measure.hidden_levels(gates.report, gates.model, LEVELS_LEFT)
    gates.report.write(out)
    return gates.report


# ================================================================ stills (brief, "Stills")
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, LOW = (bearing(190), 35), (bearing(190), 25)
FILM, FILM_FOCAL, DISTORTION, LENS = (3840, 2160), 3590.4, 0.0783, {"exposure": -0.7}  # run 2: focal length and distortion of all six frames
HANGAR, HANGAR_AT = REPO / "scenery" / "KMRY" / "del-monte-hangar.glb", (53.62, -2.87, 0.5)  # the hangar's origin in this frame


def solved(eye, turn, crop):
    return {**views.photo(eye, *turn, FILM_FOCAL, FILM, crop), "light": LOW, **LENS}


def near(eye, target, view=60, size=(1600, 1000), **more):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": NOON, **LENS, **more}


VIEWS = {
    "d3_both": solved((29.13, 84.11, 2.66), (-85.89, -1.86, -1.51), (2540, 580, 3840, 1130)),
    "d4_front": solved((12.25, 84.41, 2.55), (-85.67, -1.83, -1.59), (1760, 580, 3560, 1130)),
    "d4_west": solved((-36.29, 83.91, 2.27), (-83.51, -3.10, -1.43), (540, 580, 1340, 1080)),
    "d4_west2": solved((-48.94, 87.37, 2.43), (-80.43, -4.04, -1.15), (330, 580, 1130, 1080)),
    "d1_cab_25": near(CAB["flattening on"], (-6, -4, 4), 25, (1920, 1080)),
    "d6_close": near((20, 45, 3), (4, 10, 3.5), overcast=True),
    "d8_air": near((-28, -48, 38), (5, 2, 3), 45),
    "d8_plan": {"eye": (6, 3, 200), "yaw": 90, "pitch": -90, "flat": 40, "size": (1600, 1100), "light": NOON, **LENS},
    "c_front_air": near((22, 42, 24), (5, 6, 4), 45),
    "c_arches": near((-4, 24, 2.2), (5, 9, 2.6), 60, overcast=True),
    "c_gallery": near((8, 17, 6.0), (4, 8.4, 4.6), 70, overcast=True),
    "c_balcony": near((9.5, 21, 5.2), (14.6, 14.5, 4.2), 50, overcast=True),
    "c_low_roof": near((-24, 20, 8), (-9, 6, 3.2), 50, overcast=True),
    "c_wells": near((3, -20, 14), (3, -3, 4.5), 60),
    "c_valley": near((3, 22, 13), (9.5, 5, 6.5), 50),
    "c_eaves": near((21.5, 17, 5), (17.8, 8.5, 5.8), 70, overcast=True),
    "c_lantern": near((-0.6, 16.6, 3.0), (-2.6, 14.4, 2.7), 40, overcast=True),
}
PHOTO_CHECKS = (  # still, corner, its pixel in the film
    ("d3_both", (14.645, 11.36, 7.91), (2914, 670.5)), ("d3_both", (15.808, 3.55, 8.29), (2775, 683)), ("d3_both", (6.95, 14.4, 1.42), (3375, 994)),
    ("d4_front", (14.645, 11.36, 7.91), (2066, 700)), ("d4_front", (20.6, 8.4, 6.57), (1804, 773)), ("d4_front", (-9.2, 15.2, 6.57), (3342.7, 701.5)),
    ("d4_front", (3.25, 14.4, 1.42), (2658, 1007)), ("d4_west", (-4.87, 10.59, 8.11), (820.5, 633)), ("d4_west", (-9.2, -1.3, 6.57), (1197, 718)),
    ("d4_west", (-9.1, -8.1, 3.64), (1286, 842)), ("d4_west", (-9.5, 5.5, 2.95), (1125, 875)),
)  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    if HANGAR.exists():
        before = set(bpy.data.objects)
        views.load(HANGAR)
        for item in set(bpy.data.objects) - before:
            if item.parent is None:
                item.location = Vector(item.location) + Vector(HANGAR_AT)
    level = views.ground()
    level.rotation_euler = (0, -math.atan(SLOPE), 0)  # the drawn ground climbs along u
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true", help="put the GLB and its entry into scenery/KMRY, if every measure passes")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to see a gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    globals().update(BREAKS.get(wanted.broken, {}))
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / MODEL
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
        glb.slim(path, [name for name in MATERIALS if name not in IMAGED])
    report = measure_terminal(path, out / "del_monte_terminal_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KMRY", "KMRY", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
