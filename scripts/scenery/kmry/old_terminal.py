"""KMRY old terminal: a dark grey hall among low pale wings, gates under a navy coping on the ramp side, parking on the roof at the east end.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/kmry/old_terminal.py --out .tmp/scenery/kmry-old-terminal

    --out DIR      where the GLB, old_terminal_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --grey         render them in one grey, for judging the masses alone
    --no-build     measure and render the GLB already in --out
    --install      put the GLB and its entry into scenery/KMRY, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X      build it wrong on purpose, to see a gate fail (BREAKS has the names)

How it is put together: every roof with the walls under it is one closed shape made by mass(). Its sides are of two kinds. At a rim
the roof has an edge, whose top falls inward, and the wall stands under it or set back behind a soffit. At a dive the roof meets a
higher wall: it runs on 0.3 m into that wall and falls away there, so that nothing level lies behind it. Fins, piers, posts,
screens, stairs, awnings, plant and the yard are closed shapes of their own. Windows and doors are flush cells of the walls.

Axes: metres, Z up. u is +X, along bearing 112.6; v is +Y, toward the ramp. Height 0 is the street front, 55.3 m elevation.

Sources: "brief" is docs/modelling/briefs/kmry-terminals.md, whose tables give the sizes. L is lidar, M a photo with a solved
camera, D measured for the brief, F estimated from a photo, S chosen because no source shows it. "Run 1" was measured while building.
"""

import argparse
import math
import sys
from functools import cache
from itertools import count, pairwise
from pathlib import Path
from typing import NamedTuple

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, ground_shade, inside, normalised, to_object
from common.textures import rgb, to_linear, to_srgb

AXIS = 112.6  # bearing of +u (L)
MODEL = "old-terminal.glb"
ENTRY = {  # brief, "Footprint and OSM"
    "id": "old-terminal", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 36.5873208, "lon": -121.8503234, "height": 0, "rotation": AXIS}, "replaces": ["way/150871199"],
}  # fmt: skip

# ---------------------------------------------------------------- rules for every roof and wall (brief, "Rules for every roof edge and wall")
SKIRT, SLOPE = -5.0, 0.0177  # the drawn ground climbs along u (D)
FLOOR = 0.30  # floors of undercrofts and canopies over the drawn ground
RIM_WIDE, RIM_FALL, DECK_FROM, UNDER_RIM = 0.5, 0.083, 0.6, 0.05
DECK_FALL, FALL_LONG = 0.10, 2.4  # a deck falls this much toward its middle, over this width (chosen, as at KSTS)
RISE, RISE_SLOPE = 0.10, 0.15  # soffits rise inward by RISE, or by this slope where they are wider: 8.5 degrees, so none counts as level
# A roof runs on into a higher wall; there its top falls, its soffit climbs and its sides draw in (brief; the rest chosen).
DIVE, DIVE_DROP, DIVE_CLIMB, TAPER = 0.3, 0.15, 0.05, 0.05
TOUCH = 0.0008  # shapes with a corner in common stay this far apart, so that each is measured as its own (chosen, as at KSTS)

# ---------------------------------------------------------------- roofs: rim, deck at the edge, foot of the fascia (brief, "Roofs and masses")
HALL_U, HALL_V, HALL, HALL_FOOT = (-7.9, 13.75), (-18.75, 4.55), (9.70, 9.40), 9.34  # the pale west wall's dark cap ends here (M, run 1)
RESTAURANT_U, RESTAURANT_V, RESTAURANT, RESTAURANT_FOOT = (-48.5, -29.2), (-7.8, 5.6), (8.25, 8.15), 7.60
RESTAURANT_WALL = (-47.2, -7.4, 4.2)  # west wall (M), south wall (S), north wall (M)
LOW_U, LOW_V, LOW, LOW_FEET = (-29.2, -7.9), (-10.15, 5.55), (6.95, 6.87), (6.45, 6.45)  # its foot in the south and the north (M)
LOW_WALL_NORTH = 4.8  # S: as far behind its edge as the main block's
WEST_U, WEST_V, WEST, WEST_FOOT = (-57.6, -41.3), (-14.75, -6.1), (7.65, 7.45), 7.25
WEST_PLINTH, WEST_BACK = 2.95, 0.5  # the pale wall ends level with the foot of the canopy's band (M)
MAIN_U, MAIN_V, MAIN, MAIN_FOOT, MAIN_NORTH = (20.4, 40.3), (-25.3, 5.35), (10.20, 10.15), 9.75, 4.6
MAIN_WEST = 21.15  # its west wall, as far behind the roof's edge as the north one (M, run 1)
SOUTH_EAST_U, SOUTH_EAST_V, SOUTH_EAST, SOUTH_EAST_FOOT = (40.3, 48.9), (-25.3 + TOUCH, -11.8), (10.12, 10.07), 9.70
NORTH_EAST_U, NORTH_EAST_V, NORTH_EAST, NORTH_EAST_FOOT, NORTH_EAST_WALL = (40.3, 50.5), (-7.6, 1.6), (9.50, 9.35), 9.15, 1.0
PIT_U, PIT_V, PIT = (40.3, 49.0), (-11.8, -7.6), 8.70
LEDGE_U, LEDGE_V, LEDGE = (20.37, 48.5), (-26.4, -25.3), (8.30, 8.62)
LINK_U, LINK_V, LINK, LINK_FOOT = (13.75, MAIN_WEST), (-17.25, 2.8), (8.72, 8.64), 8.28
CORNER_U, CORNER_V, CORNER, CORNER_FOOT = (
    (15.0, MAIN_WEST),
    (-23.4, -18.70),
    (9.20, 8.84),
    8.85,
)  # its front stands in the hall's own plane (M, run 1)
DECK_U, DECK_V, DECK = (-10.0, 16.5), (4.55, 20.4), (3.60, 3.36)
STRIP_U, STRIP_V, STRIP = (-40.1, -10.0), (11.2, 20.9), (3.95, 3.75)
LANE_END = 0.44  # half the kerb that parts the back lane from the deck, two roofs nearly at one height (chosen)
FAR = (3.60, 3.45)
FAR_FOOT = 3.20
WEST_CANOPY_U, WEST_CANOPY_V, WEST_CANOPY, WEST_CANOPY_FOOT = (-41.4, -7.9), (-16.9, -9.0), (4.12, 3.35), 2.97
EAST_CANOPY_U, EAST_CANOPY_V, EAST_CANOPY, EAST_CANOPY_FOOT = (19.0, 58.4), (-33.4, -25.3), (5.50, 5.10), 4.10
OPENINGS = ((45.3, 49.9), (51.0, 55.8)), (-32.0, -29.6)
SMALL_U, SMALL_V, SMALL, SMALL_FOOT = (16.45, 20.0), (2.8, 11.0), (5.50, 5.12), 4.50  # west side 0.15 m out, over the deck's rim (chosen)
RAMP_U, RAMP_V, RAMP, RAMP_FOOT, RAMP_WALL = (20.0, 46.9), (5.35, 13.1), (5.50, 5.05), 4.52, 12.3
FAR_RAMP_U, FAR_RAMP_V, FAR_RAMP, FAR_RAMP_FOOT = (46.9, 58.4), (1.6, 6.3), (5.30, 5.13), 4.50
PARKING_U, PARKING_V, PARKING = (48.9, 84.4), (-23.2, -0.55), 5.38  # its edge well inside the walls: 0.05 m behind one it drew a line through it
EDGE_U, EDGE_V, EDGE, EDGE_FOOT = (58.4, 84.5), (-0.44, 1.4), 5.20, 4.38
WALK_V, WALK, WALK_FOOT = (-25.9, -23.3), (5.40, 5.22), 4.80
WALK_STEP = -25.3  # west of u 58.4 the walkway ends here, over the wall under the canopy
PARKING_WALLS = {
    "north": ((58.4, 84.35), (-0.6, -0.4), 6.10),
    "south": ((50.7, 84.35), (-23.3, -23.1), 6.28),
    "east": ((84.3, 84.5), (-23.25, -0.42), 6.10),
}

GAP_AT = 3.3  # u of a gap in the parking wall (M, run 2: four gaps of the film fit within 0.1 m)

# ---------------------------------------------------------------- street side (brief, "Street side")
# The bay window, the fins, the west canopy, the west wing's window and the glass corner's end were read in two frames of the news film, solved
# together with the lens's distortion.
BAY_U, BAY_NOSE, BAY_H, BAY_CAP, BAY_LEVELS, BAR = (1.12, 3.88), (2.45, -19.20), (3.80, 8.22), 8.70, (4.25, 6.45, 7.05, 7.63), 0.10
AWNING_FRONT, AWNING_V, AWNING_H = (-7.46, 13.3), -20.7, (4.20, 2.98, 2.76)  # its front edge 0.2 m over the brief's (M and L, run 1)
HALL_PIERS, HALL_PIER, HALL_GLASS, HALL_HEAD = (-7.9, -2.8, 2.65, 8.1, 13.23), 0.5, (0.25, 2.50), 3.00  # the last ends at the corner
FINS, FIN_FIRST, FIN_STEP, FIN, FIN_V, FIN_WALL = 13, -39.35, 1.92, 0.15, (-10.0, -9.0), -9.0
FIN_JAMB = 0.15  # from a fin's middle to its window, which begins straight behind it: the pale half of a bay is the fin's own side, seen aslant (M)
# A fin ends between the low wing's soffit, 6.62 at the wall, and its deck, 6.72. Its head leans to the west: leaning to the street it lay edge-on
# to eyes there and showed as dots through the fascia (chosen).
FIN_HEAD = 6.70
FIN_WINDOW = (4.30, 6.40)  # one in each of the twelve bays; at both ends the wall goes on plain in the same plane (M, run 1)
STRIP_GLASS, STRIP_GLASS_U, STRIP_POST = (7.00, 7.55), (-41.0, -29.4), (2.0, 0.10)
STREET_POSTS, STREET_POST_FIRST, STREET_POST_STEP, STREET_POST, STREET_POST_V = 8, -37.6, 3.74, 0.40, -15.8
UNDER_WALL, UNDER_STRIP, UNDER_DOOR = -10.2, ((-38.0, -26.7), (2.35, 2.80)), (-15.9, -15.0, 2.33)
WEST_FLOOR, EAST_FLOOR = -16.7, -33.2
WEST_WINDOW = (-11.5, -10.8, 5.60, 6.10)
# Heights read on the glass corner's true plane, 1.3 m farther off than the brief had it (M, run 1). Its west glass ends at CORNER_END.
CORNER_ROWS = {"warm": (8.34, 8.85), "upper": (5.83, 8.34), "sill": (5.64, 5.83), "belt": (4.48, 5.64), "lower": (0.68, 4.48)}
CORNER_BARS, BELT_OUT, CORNER_END = (6.52, 4.04, 3.49, 1.61), 0.10, -21.4
MAIN_BAND, MAIN_BAND_U, MAIN_GROUPS, GROUP_GAP = (6.40, 8.10), (22.75, 46.75), 5, 0.3  # a white bar stands on u 40.3, where two walls meet
LOBBY_PIERS, LOBBY_PIER, LOBBY_STEP, LOBBY_GLASS = 7, 0.6, 3.6, (FLOOR, 3.95)
LOBBY_FIRST, LOBBY_OUT = 21.3, 0.15  # S
CLAD_POST, CLAD_POST_WIDE = (19.9, -28.4), 0.9
STAIR_U, STAIR_V, STAIR_H, TREAD_RISE = (47.4, 55.6), (-31.8, -29.7), (0.85, 5.10), 0.17
STAIR_THICK = 0.30  # S

# ---------------------------------------------------------------- ramp side (brief, "Ramp side")
COPING = {"deck": 3.22, "strip": 3.58}
BAND_FOOT, FRONT_BACK, PANE = 2.46, 0.8, 1.97
DECK_ROWS, STRIP_ROWS = (0.33, 0.65, 2.42), (-0.05, 1.94)
GATE_PIER, GATE_PIER_BACK = 0.8, 0.3
DECK_PIERS, STRIP_PIERS = (14.2, 8.8, 3.55, -1.73, -6.85), (-10.2, -15.65, -21.4, -27.2, -33.0, -39.27)
GATE_DOOR, GATE_AWNING = (14.2, 16.45, 2.40), ((-20.0, -17.6), (2.52, 3.05), 0.8)
SCREEN_FIRST = 1.37  # the front screen's first pane is a short one (M, run 1)
SCREEN_POST, SCREEN_STEP, SCREEN_RAIL, SCREEN_FOOT, SCREEN_DEEP = 0.06, 1.95, 0.08, 0.06, 0.10  # rails 0.02 m proud of the posts (chosen)
SCREENS = {  # from, to, top, and what it stands on: the east one stands on the deck's edge
    "front": ((15.9, 17.2), (-9.7, 17.2), 5.45, 3.26), "east": ((15.9, 17.08), (15.9, 9.5), 5.50, 3.50),
    "west": ((-30.0, 8.6), (-9.7, 8.6), 5.66, 3.35), "between": ((-9.7, 8.7), (-9.7, 17.08), 5.60, 3.26),
}  # fmt: skip
LAMPS, LAMP = (10.5, 5.25, 0.0, -5.2), (0.35, 0.20, 7.25)
LINK_LOUVRE, LINK_DOOR = (18.0, 19.4, 7.6, 8.1), (13.95, 15.16, 5.40, 7.80)  # the door M, run 1: it stands beside the hall
LANDING_U, LANDING_V, LANDING = (13.40, 16.4), (2.75, 6.4, 10.8), 5.35  # its west side reaches in front of the hall (M, run 1)
PARAPET = 0.15, 1.12  # thickness, and height over the steps (M, run 1)
SMALL_CELLS = {"louvre": (18.0, 19.3, 3.5, 4.2), "window": (18.0, 19.3, 1.3, 2.6)}
MAIN_NORTH_GROUPS, MAIN_NORTH_H = ((33.4, 39.1), (27.4, 33.1), (21.5, 27.2)), (6.40, 8.20)
LOUVRES, LOUVRE, LOUVRE_H = (50.0, 48.65, 47.3, 45.95), 1.05, (6.20, 8.00)
PLANT_BOX, PLANT_BOX_TOP, PLANT_WALL = ((51.0, 57.6), (1.6, 6.0)), 6.80, 0.12
PLANT_UNIT, VENTS, VENT, VENT_V, VENT_TOP = ((53.0, 55.22), (2.4, 5.2), 6.5), (54.8, 55.64), 0.7, 3.8, 7.8  # vents M, run 1
RAMP_COPING, RAMP_HEAD, RAMP_BAR = 0.33, 4.42, 3.50  # the glass goes on over the bar to the soffit (M, run 1)
RAMP_PIERS, RAMP_PIER = (45.5, 39.8, 34.1, 28.4, 22.7), 0.5
LOW_WALL_U, LOW_WALL_V, LOW_WALL_TOP = (47.0, 65.0), (14.6, 14.9), 2.05
BAY_BACK = -3.0  # S
DARK_BAYS = ((57.8, 62.0, 3.48), (67.8, 76.9, 4.34), (78.4, 83.5, 4.34))  # the two in the east reach up to the fascia (M, run 1)
SHUTTER = (63.6, 67.8, 2.70, 3.88)
PANORAMA, PANORAMA_H = (-47.2, -33.3), (3.75, 7.05)
WEST_FACE = (-2.0, 2.8, 5.5, 7.1)
TINY_H, TINY = (6.43, 6.88), ((-54.5, -53.1, 2), (-57.1, -54.8, 3))
LOW_NORTH = (
    (-10.42, -8.77, 3.45, 5.67),
    (-10.47, -8.74, 5.83, 6.40),
    (-12.26, -10.57, 3.75, 6.40),
    (-14.35, -12.55, 3.75, 6.40),
)  # M, run 1; the last F

# ---------------------------------------------------------------- the yard at the far west (brief)
FAR_DOORS = ((4.8, 8.1, 2.35, "dark"), (-3.7, -1.3, 2.55, "dark"), (1.0, 2.0, 2.1, "door"))
YARD_U, YARD_V, YARD_TOP, YARD_FRAME, YARD_STEP, YARD_PANEL = (-78.0, -42.0), (17.6, 17.9), -0.20, 1.10, 1.44, 0.05
YARD_LEG, YARD_LEGS = 0.15, range(2, 25, 3)  # posts that go on to the ground, by bay from the east (step and posts M, run 2: take-off film)
YARD_DOORS, YARD_SIDE = ((-54.6, -53.3), (-76.1, -74.7)), ((-42.35, -42.05), (13.6, 17.70), -0.24)  # side wall ends inside the yard's (film)
YARD_CANOPIES, YARD_CANOPY_V, YARD_CANOPY = ((-67.2, -60.3), (-58.4, -51.4)), (12.2, 16.0), (0.93, 1.05)

# ---------------------------------------------------------------- roof plant: u, v, top, and how low its foot goes (L; the pipe D)
# Run 1: the film of November 2025 shows sky over the link west of u 15, so its box begins there; that of December 2025 has the box at u 43
# lower and narrower than the lidar, and nothing tall at u 41 to 43.
PLANT = (
    ((-38.8, -31.8), (3.4, 4.8), 9.50, 7.9), ((-37.4, -35.2), (-3.1, 3.4), 9.50, 7.9), ((-38.8, -37.6), (0.4, 3.4), 9.40, 7.9),
    ((-29.0, -21.7 - TOUCH), (2.2, 3.6), 7.66, 6.63), ((-21.7, -20.4), (2.2, 3.6), 8.05, 6.6),
    ((-21.9, -19.9), (-1.5, 2.2), 8.05, 6.6), ((-29.0, -27.2), (-4.9, 0.9), 8.05, 6.6),
    ((-9.0, -8.0), (-0.1, 3.3), 8.05, 6.6),
    ((-52.0, -44.8), (-9.8, -8.7), 8.50, 7.2), ((-50.4, -49.0), (-12.3, -9.8), 8.90, 7.2), ((1.8, 4.3), (-7.6, -5.3), 10.10, 9.1),
    ((17.1, 18.9), (7.2, 9.0), 5.95, 4.8),
    ((34.6, 37.7), (-11.4, -9.7), 12.10, 9.8), ((43.1, 46.2), (-1.1, 0.97), 10.90, 9.1), ((40.9, 43.2), (-4.2, -2.2), 9.95, 9.1),
    ((15.6, 18.4), (-19.0, -13.3), 10.10, 8.3), ((15.4, 19.0), (-23.0, -20.5), 10.55, 8.6),
)  # fmt: skip
PIPE = (-30.8, -1.0, 0.3, 10.40)
# A closed block beside the hall, with a roof of its own inside a rim: it stands on the canopy's roof (L, N, run 2). Its west wall is 0.4 m
# short of the lidar's, since the film of November 2025 shows sky there.
SIDE_BLOCK_U, SIDE_BLOCK_V, SIDE_BLOCK, SIDE_BLOCK_LOW = (-9.6, HALL_U[0]), (-15.3, -9.4), (8.05, 7.80), 3.12

# ---------------------------------------------------------------- paints: colour, roughness, reflection (brief, "Materials")
# wall_pale, band_warm, hall_grey and awning were darkened once after the app's stills, and dark_gap made to reflect less (run 2).
MATERIALS = {
    "wall_pale": ("#C7C3BB", 0.80, 1), "band_warm": ("#B8AFA6", 0.80, 1), "panel_grey": ("#A5A5A2", 0.70, 1), "hall_grey": ("#74777D", 0.70, 1),
    "awning": ("#514748", 0.90, 1), "roof_pale": ("#C6C2B8", 0.90, 1), "deck_grey": ("#B9BDBF", 0.90, 1), "parking": ("#969CA1", 0.92, 1),
    "glass": ("#2A3338", 0.15, 2), "white_metal": ("#D9DAD8", 0.60, 1), "white_top": ("#D9DAD8", 0.90, 1), "dark_gap": ("#3A3C3E", 0.90, 0.3),
}  # fmt: skip
NAVY, STREET, UNDER = 0.80, 0.70, 0.80  # hall_grey on copings and piers; on the street posts; undersides (brief, brief, as at KSTS)
SHADED = 0.70  # the wall under the west canopy: soft darkening under a soffit (film)
FAR_TINT = np.array([1.00, 0.95, 0.88])  # far-west roof and back lane (brief)
PANE_TONES = (1.0, 0.88, 0.94)  # neighbouring panes differ a little, 3 L* at most (look guide, section 4)
UP, DOWN = (0, 0, 1), (0, 0, -1)
BREAKS = ("fin", "screen", "rim", "name", "glow")
feet, depths = count(), count()  # no two masses that meet in one wall end in one plane there


def ground(u):
    """The drawn ground under a place."""
    return SLOPE * u


def foot():
    """How deep the next shape goes. The undersides of shapes that stand in each other do not lie in one plane."""
    return round(SKIRT + 0.03 * (next(feet) % 53), 3)


# ================================================================ images: all drawn here, colours as multipliers but for the hall's and the glass
SIDE, ROWS = 1024, 8  # the marks' sheet is SIDE pixels square, in ROWS strips; every strip wraps round along u
JOINT_STEP, GAP_STEP, RIB_STEP, COURSE_STEP, LOUVRE_STEP, SLAT_STEP = 1.88, 5.9, 0.188, 0.20, 0.14, 0.10  # brief; ribs, louvres and slats F, run 2
STRIPS = {  # strip, and the metres it covers from one end to the other
    "joint": (0, 4 * JOINT_STEP), "gap": (1, 2 * GAP_STEP), "rib": (2, 40 * RIB_STEP), "course": (3, 32 * COURSE_STEP),
    "louvre": (4, 32 * LOUVRE_STEP), "slat": (5, 32 * SLAT_STEP),
}  # fmt: skip
STALL_FROM, STALL_STEP, STALL_LONG, STALL_LINE, STALL_DEEP, STALL_GUTTER = 58.0, 2.7, 5.0, 0.10, 5.4, 24  # brief; the last two: m, px
STALL_WHITE = "#C3C4C2"  # white at 0.8 of its light
SEAM_STEP, SEAM_WIDE, SEAM_TONE, SEAM_SLOPE, SEAM_TILE, SEAM_SIDE = 3.0, 0.06, 0.90, 0.05, 6.0, 512  # brief
NAME, NAME_U, NAME_FOOT, NAME_CAPITALS = "Monterey Regional Airport", (8.1, -2.4), 8.35, 0.55  # M
NAME_EDGE, NAME_LOW, NAME_BOLD = 0.25, 0.22, 0.018  # margins beside and under the letters; how much bolder than the font (chosen)
HALL_SHEET, NAME_ROWS, HALL_JOINT, HALL_JOINT_ROW = (2048, 256), 72, 7.50, 44  # pixels; the letters begin at NAME_ROWS, the joint lies at 44
NAME_WIDE = NAME_U[0] - NAME_U[1] + 2 * NAME_EDGE
NAME_SCALE = HALL_SHEET[0] / NAME_WIDE  # pixels a metre
WHITE, HALL_PAINT = "#D9DAD8", "#74777D"
GLASS_SIDE, GLASS_GUTTER, GLASS_DARK, GLASS_HEAD = 1024, 6, "#14191C", "#2A3338"
WARM, NEUTRAL, COOL = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64]), np.array([0.82, 0.88, 1.0])  # look guide, section 7
GATE_LIGHT, HALL_LIGHT = np.array([0.50, 0.42, 0.32]), 0.55 * NEUTRAL  # brief, "Night"
BAY_LIGHT, RESTAURANT_LIGHT, OFFICE_LIGHT, FIN_LIGHT = 0.30 * WARM, 0.35 * WARM, 0.40 * COOL, 0.35 * COOL
NIGHT_FALL = 0.65  # a pane's light at its sill beside its head
DARK_GATES, DARK_RAMP, DARK_STREET, DARK_OFFICES, LIT_FINS = {"deck": 4, "strip": 3}, 2, (1, 4), (1,), (1, 4, 8, 10)  # S: which bays


def cover(x, middle, wide):
    """How much of each pixel a line covers. x holds the places of the pixels along one way, in metres."""
    pixel = abs(x.flat[1] - x.flat[0]) or abs(x[1, 0] - x[0, 0])
    return np.clip((wide / 2 + pixel / 2 - np.abs(x - middle)) / pixel, 0, 1)


def mixed(low, high, part):
    return np.asarray(low) * (1 - part[..., None]) + np.asarray(high) * part[..., None]


def lines(name, step, wide, tone):
    """One strip of the marks: lines of a tone across it, one every step."""
    long = STRIPS[name][1]
    x = (np.arange(SIDE) + 0.5) * long / SIDE
    return 1 - (1 - tone) * np.max([cover(x, step * k, wide) for k in range(round(long / step) + 1)], axis=0)


def draw_marks():
    """Joints, gaps, ribs, stone courses, louvres and slats, each a strip of light to multiply a wall's colour by, and the parking's stalls."""
    x = (np.arange(SIDE) + 0.5) / SIDE
    courses = 0.965 + 0.035 * np.sin(2.4 * np.floor(x * 32) + 0.7 * np.floor(x * 32) ** 2)
    strips = {
        "joint": lines("joint", JOINT_STEP, 0.04, 0.88), "gap": lines("gap", GAP_STEP, 0.08, 0.30),
        "rib": 0.89 + 0.11 * np.cos(2 * math.pi * 40 * x), "course": lines("course", COURSE_STEP, 0.02, 0.85) * courses,
        "louvre": lines("louvre", LOUVRE_STEP, 0.05, 0.22), "slat": lines("slat", SLAT_STEP, 0.02, 0.85),
    }  # fmt: skip
    drawn, high = np.ones((SIDE, SIDE, 3)), SIDE // ROWS
    for name, light in strips.items():
        drawn[STRIPS[name][0] * high : (STRIPS[name][0] + 1) * high] = light[None, :, None]
    along = (np.arange(SIDE) + 0.5) * 4 * STALL_STEP / SIDE
    line = np.max([cover(along, STALL_STEP * k, STALL_LINE) for k in range(5)], axis=0)
    deep = (np.arange(2 * high) + 0.5 - STALL_GUTTER) * STALL_DEEP / (2 * high - 2 * STALL_GUTTER)
    deck = to_linear(rgb(MATERIALS["parking"][0])) / to_linear(rgb(STALL_WHITE))
    drawn[6 * high :] = mixed(deck, np.ones(3), line[None, :] * ((deep > 0) & (deep < STALL_LONG))[:, None])
    return to_srgb(drawn)


def along(name, start=0.0, upright=False):
    """The place in a strip of the marks: along the wall, or up it."""
    strip, long = STRIPS[name]
    return lambda p, _, axis: ((p[2 if upright else axis] - start) / long, (strip + 0.5) / ROWS)


def on_stalls(across, deep):
    return across, (6 / ROWS * SIDE + STALL_GUTTER + deep * (2 * SIDE / ROWS - 2 * STALL_GUTTER)) / SIDE


def stalls(p, middle, _):
    """Stalls along both long walls of the parking, plain deck elsewhere."""
    south, north = PARKING_WALLS["south"][1][1], PARKING_WALLS["north"][1][0]
    across = (p[0] - STALL_FROM) / (4 * STALL_STEP)
    if middle[0] > STALL_FROM and middle[1] < south + STALL_DEEP:
        return on_stalls(across, (p[1] - south) / STALL_DEEP)
    if middle[0] > STALL_FROM and middle[1] > north - STALL_DEEP:
        return on_stalls(across, (north - p[1]) / STALL_DEEP)
    return SPOTS["parking"]


def draw_seams():
    """The roof's seams: lines of colour, and a low relief."""
    x = (np.arange(SEAM_SIDE) + 0.5) * SEAM_TILE / SEAM_SIDE
    places = [SEAM_STEP * k for k in range(round(SEAM_TILE / SEAM_STEP) + 1)]
    line = np.max([cover(x, p, SEAM_WIDE) for p in places], axis=0)
    off = np.min([np.abs(x - p) for p in places], axis=0)
    relief = SEAM_SLOPE * SEAM_WIDE / math.pi * np.where(off < SEAM_WIDE / 2, (1 + np.cos(2 * math.pi * off / SEAM_WIDE)) / 2, 0)
    colour = np.tile(to_srgb(1 - (1 - SEAM_TONE) * line)[None, :, None], (SEAM_SIDE, 1, 3))
    return colour, textures.normal_map(np.tile(relief, (SEAM_SIDE, 1)), SEAM_TILE, SEAM_TILE)


# ---------------------------------------------------------------- the airport's name
@cache
def font_triangles(text):
    """A line of text in Blender's own font: its triangles in the plane, from the left edge of its first letter and its foot line."""
    bpy = views.bpy
    curve = bpy.data.curves.new("name", "FONT")
    curve.body, curve.offset = text, NAME_BOLD
    item = bpy.data.objects.new("name", curve)
    bpy.context.scene.collection.objects.link(item)
    solid = item.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = solid.to_mesh()
    mesh.calc_loop_triangles()
    points = np.array([v.co[:2] for v in mesh.vertices])
    found = points[np.array([t.vertices[:] for t in mesh.loop_triangles])]
    solid.to_mesh_clear()
    bpy.data.objects.remove(item)
    bpy.data.curves.remove(curve)
    return found - [points[:, 0].min(), 0]


def lettering(text):
    """The same in metres, stretched so that the airport's name has its real length and height."""
    whole, capital = font_triangles(NAME), font_triangles("M")
    return font_triangles(text) * [(NAME_U[0] - NAME_U[1]) / whole[..., 0].max(), NAME_CAPITALS / capital[..., 1].max()]


def raster(triangles, size, scale, left, low, fine=4):
    """How much of each pixel the triangles cover. left and low are the metres before the first letter and under its foot."""
    wide, high = size[0] * fine, size[1] * fine
    filled = np.zeros((high, wide), bool)
    for a, b, c in (triangles + [left, low]) * scale * fine:
        x0, y0 = np.maximum(np.floor(np.min([a, b, c], axis=0)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(np.max([a, b, c], axis=0)).astype(int) + 1, (wide, high))
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if x1 <= x0 or y1 <= y0 or abs(area) < 1e-9:
            continue
        x, y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        side = lambda p, q: ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) * np.sign(area) >= -1e-6
        filled[y0:y1, x0:x1] |= side(a, b) & side(b, c) & side(c, a)
    return filled.reshape(size[1], fine, size[0], fine).mean((1, 3))


def draw_hall(broken):
    (wide, high), plain = HALL_SHEET, rgb(HALL_PAINT)
    drawn = textures.blank(wide, high, plain)
    y = (np.arange(NAME_ROWS) + 0.5 - HALL_JOINT_ROW) / NAME_SCALE
    drawn[:NAME_ROWS] = mixed(plain, to_srgb(0.80 * to_linear(plain)), cover(y, 0.0, 0.03))[:, None]
    letters = raster(lettering(NAME), (wide, high - NAME_ROWS), NAME_SCALE, NAME_EDGE, NAME_LOW)
    drawn[NAME_ROWS:] = mixed(plain, rgb(WHITE), letters[:, ::-1] if broken == "name" else letters)
    return drawn


def hall_north():
    """The hall's ramp side: its level joint and the airport's name, which reads from the ramp, where u falls to the right."""
    wide, high = HALL_SHEET
    half = 14 / NAME_SCALE
    joint = lambda p, *_: (0.001, (HALL_JOINT_ROW + (p[2] - HALL_JOINT) * NAME_SCALE) / high)
    west, east, low = NAME_U[1] - NAME_EDGE, NAME_U[0] + NAME_EDGE, NAME_FOOT - NAME_LOW
    name = lambda p, *_: ((east - p[0]) / NAME_WIDE, (NAME_ROWS + (p[2] - low) * NAME_SCALE) / high)
    return (
        (-999, 999, HALL_JOINT - half, HALL_JOINT + half, look("hall_grey", uv=joint)),
        (west, east, low, low + (high - NAME_ROWS) / NAME_SCALE, look("hall_grey", uv=name)),
    )


# ---------------------------------------------------------------- glass
def glazed(size, levels=(), light=None, wide=0.07, frame=True):
    """A painter of one pane: dark at its foot, a little lighter at its head, half a white bar along each side. light shows at night, linear."""

    def painter(x, y):
        uprights, rows = ((0, size[0]), (0, size[1], *levels)) if frame else ((), levels)
        bars = np.max([np.zeros_like(x), *(cover(x, p, wide) for p in uprights), *(cover(y, p, wide) for p in rows)], axis=0)
        up = np.clip(y / size[1], 0, 1)
        glow = np.zeros((*x.shape, 3)) if light is None else (NIGHT_FALL + (1 - NIGHT_FALL) * up)[..., None] * light * (1 - bars)[..., None]
        return mixed(mixed(rgb(GLASS_DARK), rgb(GLASS_HEAD), up), rgb(WHITE), bars), glow

    return painter


HALL_SPAN, LOBBY_SPAN, RAMP_SPAN = (0.0, 2.50), (0.30, 3.95), (0.30, RAMP_HEAD)  # heights these drawings cover: their panes begin at the ground
PLAIN = (0.5, 1.8)


def two(name, size, light, **more):
    """A pane that is lit at night, and the same one dark."""
    return {name: (size, glazed(size, light=light, **more)), f"{name} dark": (size, glazed(size, **more))}


GLASSES = {  # size in metres, painter
    **two("gate deck", (PANE, DECK_ROWS[2] - DECK_ROWS[1]), GATE_LIGHT), **two("gate strip", (PANE, STRIP_ROWS[1] - STRIP_ROWS[0]), GATE_LIGHT),
    **two("gate ramp", (1.7, RAMP_SPAN[1] - RAMP_SPAN[0]), GATE_LIGHT), **two("office", (1.85, 1.8), OFFICE_LIGHT),
    "hall": ((1.15, 2.5), glazed((1.15, 2.5), (0.85,), HALL_LIGHT)),
    "lobby": ((1.5, 3.65), glazed((1.5, 3.65), (2.60 - LOBBY_SPAN[0],), HALL_LIGHT)),
    "restaurant": ((1.98, 3.3), glazed((1.98, 3.3), (4.50 - PANORAMA_H[0],), RESTAURANT_LIGHT)),
    "framed": ((1.7, 1.8), glazed((1.7, 1.8))), "small": ((0.72, 0.5), glazed((0.72, 0.5), wide=0.06)),
    "plain": (PLAIN, glazed(PLAIN, frame=False)), "plain hall": (PLAIN, glazed(PLAIN, light=HALL_LIGHT, frame=False)),
    "plain gate": (PLAIN, glazed(PLAIN, light=GATE_LIGHT, frame=False)), "plain bay": (PLAIN, glazed(PLAIN, light=BAY_LIGHT, frame=False)),
    "plain fin": (PLAIN, glazed(PLAIN, light=FIN_LIGHT, frame=False)),
}  # fmt: skip


def packed(dense=80):
    """Where each pane lies in the sheet, gutters left out: left, foot, width and height in pixels. Rows of falling height."""
    sizes = {name: tuple(math.ceil(s * dense) for s in size) for name, (size, _) in GLASSES.items()}
    places, x, y, tall = {}, 0, 0, 0
    for name in sorted(sizes, key=lambda n: -sizes[n][1]):
        wide, high = (s + 2 * GLASS_GUTTER for s in sizes[name])
        if x + wide > GLASS_SIDE:
            x, y, tall = 0, y + tall, 0
        places[name] = (x + GLASS_GUTTER, y + GLASS_GUTTER, *sizes[name])
        x, tall = x + wide, max(tall, high)
    if y + tall > GLASS_SIDE:
        raise ValueError(f"the panes take {y + tall} rows of pixels, and there are {GLASS_SIDE}")
    return places


PLACES = packed()


def draw_glass():
    """The colours, sRGB, and the light at night, linear, of every pane."""
    colour, glow = np.tile(rgb(GLASS_DARK), (GLASS_SIDE, GLASS_SIDE, 1)), np.zeros((GLASS_SIDE, GLASS_SIDE, 3))
    for name, (size, painter) in GLASSES.items():
        left, low, wide, high = PLACES[name]
        across = (np.arange(-GLASS_GUTTER, wide + GLASS_GUTTER) + 0.5) * size[0] / wide
        up = (np.arange(-GLASS_GUTTER, high + GLASS_GUTTER) + 0.5) * size[1] / high
        spot = np.s_[low - GLASS_GUTTER : low + high + GLASS_GUTTER, left - GLASS_GUTTER : left + wide + GLASS_GUTTER]
        colour[spot], glow[spot] = painter(*np.meshgrid(across, up))
    return colour, glow


def on_glass(name, across, up):
    left, low, wide, high = PLACES[name]
    return (left + across * wide) / GLASS_SIDE, (low + up * high) / GLASS_SIDE


SPOTS = {  # a plain place in the picture of each material that has one
    **dict.fromkeys(("wall_pale", "band_warm", "panel_grey"), (0.5 / 4, 0.5 / ROWS)), "parking": on_stalls(0.5 / 4, 0.98),
    "hall_grey": (0.5, 10 / HALL_SHEET[1]), "glass": on_glass("plain", 0.5, 0.5), "roof_pale": (0.25, 0.25),
}  # fmt: skip
NO_IMAGE = ("awning", "deck_grey", "white_metal", "white_top", "dark_gap")


def make_materials(broken):
    marks = textures.image("old_terminal_marks", draw_marks())
    colour, glow = draw_glass()
    glass, light = textures.image("old_terminal_glass", colour), textures.image("old_terminal_glow", to_srgb(glow))
    seams, relief = draw_seams()
    roof = {"base": textures.image("old_terminal_seams", seams), "normal": textures.image("old_terminal_seams_relief", relief, data=True)}
    images = {
        **dict.fromkeys(("wall_pale", "band_warm", "panel_grey", "parking"), {"base": marks}), "roof_pale": roof,
        "hall_grey": {"base": textures.image("old_terminal_hall", draw_hall(broken))}, "glass": {"base": glass, "glow_image": light},
    }  # fmt: skip
    if broken == "glow":
        images["white_metal"] = {"glow": tuple(HALL_LIGHT)}
    paint = {"hall_grey": "#FFFFFF", "glass": "#FFFFFF", "parking": STALL_WHITE}  # these have their colours in the picture
    return {
        name: textures.material(name, paint.get(name, tone), rough, reflection=shine, **images.get(name, {}))
        for name, (tone, rough, shine) in MATERIALS.items()
    }


# ================================================================ faces
def look(material, shade=1.0, level=False, uv=None, cuts=()):
    """What a face looks like. shade is a number, a tint or a function of a point. level gives it an upright normal though it slopes a little.

    uv(point, middle of the face, axis the wall runs along) is a place in the material's picture; without it the face is plain.
    cuts are the lines, each an axis and a place on it, along which the face is parted because its picture changes there.
    """
    spot = SPOTS.get(material, (0.5, 0.5))
    return material, shade if callable(shade) else (lambda p: shade), level, uv or (lambda *_: spot), cuts


def navy():
    return look("hall_grey", NAVY)


def pane(low, high, tone=1.0, name="plain", reach=None):
    """One pane of the glass sheet, spread between two heights and, where it has bars, from one side to the other."""

    def uv(p, _, axis):
        across = 0.5 if reach is None else (p[axis] - reach[0]) / (reach[1] - reach[0])
        return on_glass(name, across, min(max((p[2] - low) / (high - low), 0), 1))

    return look("glass", tone, uv=uv)


def split(ring, off):
    """The parts of a face on both sides of a line. off is how far each of its corners lies beyond it."""
    parts = []
    for side in (-1, 1):
        kept = []
        for a, b, da, db in zip(ring, [*ring[1:], ring[0]], off, [*off[1:], off[0]]):
            if da * side >= 0:
                kept.append(a)
            if da * db < 0:
                kept.append(np.round(a + (b - a) * da / (da - db), 5))
        parts.append(kept)
    return parts


class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it."""

    def __init__(self, name):
        self.name, self.faces = name, []

    def add(self, corners, what, out, holes=()):
        """out is a rough outward direction. holes are outlines left open."""
        ring = [np.round(np.asarray(p, float), 5) for p in corners]
        holes, out = [[np.round(np.asarray(p, float), 5) for p in hole] for hole in holes], np.asarray(out, float)
        rings = [ring]
        if abs(out[2]) < 0.3 and what[0] != "glass" and not holes:  # rows for the darkening at the ground
            for over in (0.0, 0.15, 0.30, 1.40):
                rings = [part for r in rings for part in self._cut(r, [p[2] - ground(p[0]) - over for p in r])]
        for axis, place in what[4]:
            rings = [part for r in rings for part in self._cut(r, [p[axis] - place for p in r])]
        self.faces += [(r, what, out, holes) for r in rings]

    @staticmethod
    def _cut(ring, off):
        return split(ring, off) if min(off) < -1e-4 and max(off) > 1e-4 else [ring]

    @staticmethod
    def _noded(ring, nodes):
        found = []
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            long = np.linalg.norm(b - a)
            if long < 1e-4:
                continue
            along = (nodes - a) @ (b - a) / long
            off = np.linalg.norm(nodes - a - np.outer(along, (b - a) / long), axis=1)
            on = np.flatnonzero((off < 3e-5) & (along > 1e-4) & (along < long - 1e-4))
            found += [a, *(nodes[i] for i in on[np.argsort(along[on])])]
        return found

    def solid(self):
        made = Solid(self.name)
        nodes = np.unique(np.array([p for ring, _, _, holes in self.faces for r in (ring, *holes) for p in r]), axis=0)
        for ring, (material, shade, level, uv, _), out, holes in self.faces:
            centre, axis = np.mean(ring, axis=0), 0 if abs(out[1]) >= abs(out[0]) else 1
            rings = [self._noded(r, nodes) for r in (ring, *holes)]
            flat = [i for i in range(3) if i != int(np.argmax(np.abs(out)))]
            points, edges = [], []
            for r in rings:
                edges += [(len(points) + i, len(points) + (i + 1) % len(r)) for i in range(len(r))]
                points += r
            outlines = [[p[flat] for p in r] for r in rings]
            _, _, faces, came, *_ = delaunay_2d_cdt([tuple(p[flat]) for p in points], edges, [], 0, 1e-7)
            kept = []
            for face in faces:
                if any(not came[i] for i in face):
                    raise ValueError(f"{self.name}: a face crosses itself: {np.round(ring, 2).tolist()}")
                corner = [points[came[i][0]] for i in face]
                middle = np.mean([p[flat] for p in corner], axis=0)
                if inside(middle, outlines[0]) and not any(inside(middle, hole) for hole in outlines[1:]):
                    kept.append(corner)
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            normal = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            turned, normal = normal @ out < 0, normalised(normal * np.sign(normal @ out))
            upright = abs(out[2]) < 0.3 and material != "glass"
            for corner in kept:
                corner = corner[::-1] if turned else corner
                tones = [np.asarray(shade(p)) * (ground_shade(p[2] - ground(p[0])) if upright else 1.0) * np.ones(3) for p in corner]
                made.face(corner, material, [uv(p, centre, axis) for p in corner], [np.sign(out[2]) * np.array(UP) if level else normal] * 3, tones)
        return made


def wall(shell, ends, low, high, out, cells, base):
    """An upright wall between two points seen from above, with flush cells (from, to, foot, head, look) in it; the last one wins.
    low and high are its foot and head at both ends. from and to count along u or v, whichever way the wall runs."""
    a, b = (np.asarray(p, float) for p in ends)
    axis = 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else 1
    if a[axis] > b[axis]:
        a, b, low, high = b, a, low[::-1], high[::-1]
    span = (a[axis], b[axis])
    line = lambda pair: lambda x: float(np.interp(x, span, pair))
    under, over = line(low), line(high)
    cells = [c for c in cells if c[0] < span[1] - 1e-6 and c[1] > span[0] + 1e-6]
    cuts = sorted({*span, *(round(x, 5) for c in cells for x in c[:2] if span[0] + 1e-4 < x < span[1] - 1e-4)})
    rows = sorted({round(h, 5) for c in cells for h in c[2:4] if max(low) + 1e-4 < h < min(high) - 1e-4})
    levels = [under, *((lambda x, h=h: h) for h in rows), over]

    def which(x, h):
        return max((k for k, c in enumerate(cells) if c[0] < x < c[1] and c[2] < h < c[3]), default=-1)

    open_runs = {}
    for r, between in enumerate(pairwise(levels)):
        still = {}
        for run in _runs(cuts, between, which):
            still[run] = open_runs.pop(run, r)
        for run, start in open_runs.items():
            _pane(shell, (a, b, axis), run, (levels[start], levels[r]), (out, cells, base))
        open_runs = still
    for run, start in open_runs.items():
        _pane(shell, (a, b, axis), run, (levels[start], levels[-1]), (out, cells, base))


def _runs(cuts, between, which):
    """The stretches of one row of a wall that show one cell: from, to and the cell's number."""
    runs = []
    for x0, x1 in pairwise(cuts):
        middle = (x0 + x1) / 2
        k = which(middle, sum(level(middle) for level in between) / 2)
        if runs and runs[-1][2] == k:
            runs[-1][1] = x1
        else:
            runs.append([x0, x1, k])
    return map(tuple, runs)


def _pane(shell, line, run, heights, looks):
    (a, b, axis), (x0, x1, k), (foot_of, head_of), (out, cells, base) = line, run, heights, looks
    at = lambda x: a + (b - a) * (x - a[axis]) / (b[axis] - a[axis])
    corners = [(*at(x0), foot_of(x0)), (*at(x1), foot_of(x1)), (*at(x1), head_of(x1)), (*at(x0), head_of(x0))]
    corners = [c for i, c in enumerate(corners) if math.dist(c, corners[i - 1]) > 1e-4]
    if len(corners) > 2:
        shell.add(corners, cells[k][4] if k >= 0 else base, (*out[:2], 0))


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def raised(outline, height):
    height = height if callable(height) else lambda u, v, h=height: h
    return [(*p, height(*p)) for p in outline]


def block(name, outline, low, high, looks, cells=()):
    """A closed block over an outline, anticlockwise. low and high are heights or functions of u and v; looks are (sides, top, foot).
    cells are flush cells for wall(), each with the outward direction of its wall in front."""
    shell, (sides, top, under) = Shell(name), looks if isinstance(looks[0], tuple) else (looks, looks, looks)
    base, lid = raised(outline, low), raised(outline, high)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        out = (base[j][1] - base[i][1], base[i][0] - base[j][0], 0)
        here = [c for way, *c in cells if np.dot(way[:2], out[:2]) > 0.7 * np.linalg.norm(out)]
        wall(shell, (outline[i], outline[j]), (base[i][2], base[j][2]), (lid[i][2], lid[j][2]), out, here, sides)
    shell.add(lid, top, UP)
    shell.add(base, under, DOWN)
    return shell.solid()


def profile(name, axis, reach, section, looks):
    """A section, anticlockwise with height up and u or v to the right, drawn along the other direction. looks has one for each edge
    of the section, or one for all; the last one is for both ends."""
    shell, looks = Shell(name), looks if isinstance(looks, list) else [looks] * (len(section) + 1)
    at = lambda s, along: (along, *s) if axis == 0 else (s[0], along, s[1])
    for i, (s, t) in enumerate(zip(section, [*section[1:], section[0]])):
        out = (0, t[1] - s[1], s[0] - t[0]) if axis == 0 else (t[1] - s[1], 0, s[0] - t[0])
        shell.add([at(s, reach[0]), at(t, reach[0]), at(t, reach[1]), at(s, reach[1])], looks[i], normalised(out))
    for along, way in zip(reach, (-1, 1)):
        shell.add([at(s, along) for s in section], looks[-1], (way, 0, 0) if axis == 0 else (0, way, 0))
    return shell.solid()


# ================================================================ a roof and the walls under it
class Side(NamedTuple):
    """One side of a roof. At a dive it runs on into a higher wall. At a rim the wall stands over metres behind the edge."""

    dive: bool = False
    over: float = 0.0
    cells: tuple = ()
    base: tuple | None = None
    bands: tuple | None = None
    foot: float | None = None


class Paint(NamedTuple):
    wall: tuple
    bands: tuple = ()  # on the edge: from, to, foot, head, look
    roof: tuple = look("roof_pale")
    under: tuple = look("wall_pale", UNDER)


DIVES, RIM = Side(dive=True), Side()
PALE = look("wall_pale")
THIN = (0.06, 0.02)  # how far a thin roof falls and climbs in a dive, 11 degrees (chosen)
SOFFIT_WIDE = 0.7  # width of the first strip of a slab's underside, which rises clear of its edge (chosen)


# A wide roof goes on falling to its middle, by more than a camera 15 m up and 1 km off looks down on it. Left level there, the app drew the deck
# through the wall before it as a line (run 2). Width of that second fall, and its slope.
DEEP = {"restaurant wing": (3.5, 0.009), "main block": (6.7, 0.009)}
# These decks fall as a whole away from the runway instead: a deck's slope along its east or west side is level along v, so the runway sees it
# edge-on and the app drew it through the wall as dashes. Fall per metre from the deck's north edge.
TILT = {"hall": 0.012, "gates west": 0.012, "far-east ramp roof": 0.012, "deck over the gates": 0.010}


def tilt_fall(name, north, v):
    """How far a tilted deck has fallen at v beyond the fall every deck has. north is the outer face of its north side."""
    return TILT[name] * (north - DECK_FROM - v)


def deep_fall(name, outline, u, v):
    """How far a wide roof has fallen at a place beyond the fall every deck has."""
    (u0, u1), (v0, v1), (wide, slope) = *outline, DEEP[name]
    return slope * min(max(min(u - u0, u1 - u, v - v0, v1 - v) - DECK_FROM - FALL_LONG, 0), wide)


def edge(rim, deck, long=FALL_LONG, fall=RIM_FALL, deep=None):
    """A roof's section inward from its rim: distance from the outer face, and height. long is the width of the deck's fall, deep a roof in DEEP."""
    deck = min(deck, rim - fall - UNDER_RIM)
    section = [(0.0, rim), (RIM_WIDE, rim - fall), (DECK_FROM, deck)]
    section += [(DECK_FROM + long, deck - DECK_FALL)] if long else []
    if deep:
        wide, slope = DEEP[deep]
        section.append((DECK_FROM + long + wide, deck - DECK_FALL - slope * wide))
    return section


def band(low, high, what):
    return -999, 999, low, high, what


class Mass:
    """A roof over an outline (anticlockwise, all corners square) and what is under it: walls down to low, or a slab's underside.

    sides[i] is the side from corner i to the next. top is the section from edge(). foot is where the fascia ends. dives is how far
    the top falls and the soffit climbs in a higher wall. tilt is the deck's fall per metre away from its north edge. A flush slab has its
    soffit level with the foot of its band, where it can never show through the band.
    """

    def __init__(self, name, corners, sides, top, paint, low=None, foot=None, holes=(), dives=(DIVE_DROP, DIVE_CLIMB), *, tilt=0.0, flush=False):
        self.drop, self.climb = dives
        self.dive = DIVE + 0.02 * (next(depths) % 8)
        self.shell, self.sides, self.top, self.paint, self.low, self.foot = Shell(name), sides, top, paint, low, foot
        self.n, self.c = len(corners), [np.asarray(p, float) for p in corners]
        if len(sides) != self.n:
            raise ValueError(f"{name}: {self.n} corners and {len(sides)} sides")
        for i, side in enumerate(sides):  # the rings of a rim need their room along the dive beside it
            rims = sum(not sides[k].dive for k in (i - 1, (i + 1) % self.n))
            if side.dive and rims and math.dist(self.c[i], self.c[(i + 1) % self.n]) < rims * top[-1][0] + 0.3 * (2 - rims):
                raise ValueError(f"{name}: the dive from {corners[i]} is too short for the roof's edge beside it")
        self.ways = [normalised(self.c[(i + 1) % self.n] - self.c[i]) for i in range(self.n)]
        self.outs = [np.array([w[1], -w[0]]) for w in self.ways]
        self.tops = [self._ring(lambda s, d=d: d, lambda i, h=h: h, top[-1][1]) for d, h in top]
        self._tilt_deck(tilt)
        if low is None:
            head = foot if flush else foot + max(RISE, RISE_SLOPE * SOFFIT_WIDE)
            self.unders = [self._ring(lambda s, d=d: d, lambda i, h=h: h, head) for d, h in ((0.0, foot), (SOFFIT_WIDE, head))]
        else:
            self.edges = self._ring(lambda s: 0.0, self._foot_at, 0.0)
            self.soffit = self._ring(lambda s: s.over, lambda i: self._foot_at(i) + self._rise_at(i), 0.0)
        for i, side in enumerate(sides):
            (self._dive if side.dive else self._rim)(i)
        self._level_faces(holes)

    def _tilt_deck(self, tilt):
        north = max(p[1] for p in self.c) - DECK_FROM
        for ring in self.tops[2:]:
            for p in ring:
                p[2] -= tilt * (north - p[1])

    def _foot_at(self, i):
        feet_here = {s.foot or self.foot for s in (self.sides[i - 1], self.sides[i]) if not s.dive}
        if len(feet_here) > 1:
            raise ValueError(f"{self.shell.name}: the edge has two feet at corner {i}")
        return feet_here.pop() if feet_here and None not in feet_here else 0.0

    def _rise_at(self, i):
        return max(RISE, RISE_SLOPE * max(s.over for s in (self.sides[i - 1], self.sides[i])))

    def _ring(self, off, height, inner):
        """The outline moved in at its rims. inner is the height of a corner between two dives, where every ring is one."""
        found = []
        for i in range(self.n):
            p, dives = self.c[i], [self.sides[k].dive for k in (i - 1, i)]
            for k, dive in zip((i - 1, i), dives):
                p = p - self.outs[k] * (0 if dive else off(self.sides[k]))
            found.append(np.array([*p, inner if all(dives) else height(i)]))
        return found

    def _roof(self, k):
        """The look of ring k of the top. A pale roof has its seams from the deck on, across its short side."""
        material, shade, _, uv, cuts = self.paint.roof
        if material == "roof_pale" and k > 1:
            axis = int(np.argmax(np.ptp(self.c, axis=0)))
            uv = lambda p, *_: (p[axis] / SEAM_TILE, p[1 - axis] / SEAM_TILE)
        return material, shade, k > 1, uv, cuts

    def _rim(self, i):
        j, side, add = (i + 1) % self.n, self.sides[i], self.shell.add
        for k, (one, two) in enumerate(pairwise(self.tops)):
            add([one[i], one[j], two[j], two[i]], self._roof(k), UP)
        out, high = (*self.outs[i], 0), (self.top[0][1],) * 2
        bands, base = self.paint.bands if side.bands is None else side.bands, side.base or self.paint.wall
        plan = lambda ring: (ring[i][:2], ring[j][:2])
        if self.low is None:
            one, two = self.unders
            wall(self.shell, plan(one), (one[i][2], one[j][2]), high, out, bands, base)
            add([one[i], one[j], two[j], two[i]], self.paint.under, DOWN)
            return
        feet_here, heads, low = [self.edges[k][2] for k in (i, j)], [self.soffit[k][2] for k in (i, j)], (self.low, self.low)
        if side.over:
            wall(self.shell, plan(self.edges), feet_here, high, out, bands, base)
            add([self.edges[i], self.edges[j], self.soffit[j], self.soffit[i]], self.paint.under, DOWN)
            wall(self.shell, plan(self.soffit), low, heads, out, side.cells, base)
            return
        wall(self.shell, plan(self.soffit), low, high, out, (*side.cells, *bands), base)
        for k, foot_here, head in zip((i, j), feet_here, heads):
            if math.dist(self.edges[k][:2], self.soffit[k][:2]) > 1e-4:  # the end of the next side's overhang
                wall(self.shell, (self.edges[k][:2], self.soffit[k][:2]), (foot_here, head), high, out, bands, base)

    def _chain(self, i, beside):
        """The outline of the section at a dive's end, from its lowest point up: point, and which way it moves as the roof dives."""
        tops = [(ring[i], -self.drop) for ring in self.tops]
        if beside.dive:
            lowest = (np.array([*self.c[i], self.low]), 0.0) if self.low is not None else (self.unders[1][i], self.climb)
            return [lowest, tops[-1]]
        if self.low is None:
            return [(self.unders[1][i], self.climb), (self.unders[0][i], self.climb), *tops]
        inner = [(self.soffit[i], self.climb), (self.edges[i], self.climb)] if beside.over else []
        return [(np.array([*self.soffit[i][:2], self.low]), 0.0), *inner, *tops]

    def _dived(self, i, end, chain, beside):
        """A chain moved into the wall. end is 0 at the dive's first corner and 1 at its second."""
        corner, inward = self.c[(i + end) % self.n], self.ways[i] * (1 - 2 * end)
        out = self.outs[i] * self.dive
        if beside.dive:
            out = out + self.outs[(i - 1) if end == 0 else (i + 1) % self.n] * self.dive
        moved = []
        for p, climb in chain:
            aside = 0 if beside.dive else max(0.0, TAPER - (p[:2] - corner) @ inward)
            moved.append(np.array([*(p[:2] + out + aside * inward), p[2] + climb]))
        return moved

    def _dive(self, i):
        j, add, ends = (i + 1) % self.n, self.shell.add, []
        for end, k, beside in ((0, i, self.sides[i - 1]), (1, j, self.sides[j])):
            chain = self._chain(k, beside)
            near, far = [p for p, _ in chain], self._dived(i, end, chain, beside)
            ends.append((near, far))
            if beside.dive:
                continue
            aside = (*(self.ways[i] * (2 * end - 1)), 0)
            for m in range(len(near) - 1):
                flat = math.dist(near[m][:2], near[m + 1][:2]) > 1e-4
                out = aside if not flat else UP if chain[m][1] < 0 else DOWN
                add([near[m], near[m + 1], far[m + 1], far[m]], self.paint.roof if out is UP else PALE, out)
        (a, b), (c, d) = ends
        add([a[-1], c[-1], d[-1], b[-1]], self.paint.roof, UP)
        if self.low is None:
            add([a[0], c[0], d[0], b[0]], self.paint.under, DOWN)
        add([*b, *d[::-1]], self.paint.wall, (*self.outs[i], 0))

    def _level_faces(self, holes):
        deck, plans = self.top[-1][1], [rectangle(*hole) for hole in holes]
        self.shell.add(self.tops[-1], self._roof(2), UP, [raised(p, deck) for p in plans])
        if self.low is not None:
            self.shell.add(self._base(), look("dark_gap"), DOWN)
            return
        under = self.unders[1][0][2]
        self.shell.add(self.unders[1], self.paint.under, DOWN, [raised(p, under) for p in plans])
        for plan in plans:
            for a, b in zip(plan, [*plan[1:], plan[0]]):
                wall(self.shell, (a, b), (under, under), (deck, deck), (a[1] - b[1], b[0] - a[0]), [], self.paint.wall)

    def _base(self):
        ring = []
        for i in range(self.n):
            before, side = self.sides[i - 1], self.sides[i]
            own = [np.array([*self.soffit[i][:2], self.low])]
            into = lambda k, end, beside, i=i: self._dived(k, end, self._chain(i, beside)[:1], beside)
            if before.dive and side.dive:
                ring += into(i, 0, before)
            else:
                ring += (into(i - 1, 1, side) if before.dive else []) + own + (into(i, 0, before) if side.dive else [])
        return ring

    def solid(self):
        return self.shell.solid()


def panes(reach, heights, parts=0, tone=0, name="framed", span=None):
    """Flush panes from one end of a window to the other: so many alike, or PANE wide with the rest shared by the two at the ends.
    span is the heights their drawing covers, where these are not the window's own."""
    (x0, x1), many = reach, parts or math.ceil((reach[1] - reach[0]) / PANE - 0.02)
    cuts = list(np.linspace(x0, x1, many + 1))
    if not parts and many > 2:
        rest = (x1 - x0 - (many - 2) * PANE) / 2
        cuts = [x0, *(x0 + rest + PANE * k for k in range(many - 1)), x1]
    look_of = lambda k, a, b: pane(*(span or heights), PANE_TONES[(k + tone) % len(PANE_TONES)], name, (a, b))
    return [(a, b, *heights, look_of(k, a, b)) for k, (a, b) in enumerate(pairwise(cuts))]


def louvred(base=0.0):
    """Level louvres: pale blades with dark gaps between them, the lowest gap at base."""
    return look("panel_grey", uv=along("louvre", base, True))


def lean(high, slope, middle, axis=1):
    """A slanting head, so that nothing level lies hidden in what a post carries."""
    return lambda *p: high + slope * (p[axis] - middle)


def post(name, u, v, low, high, what, slope=0.35):
    return block(name, rectangle(u, v), low, lean(high, slope, max(v)), what)


# ================================================================ roofs and walls
JOINTS = {"deck": 1.13, "strip": 0.24, "ramp": 1.65, "far": 0.0, "street": 0.47}  # where a panel joint falls, u (M, run 2: read in the solved photos)


def two_tone(rim, navy_foot, foot, start=0.0):
    """The ramp's edge: a navy coping over grey panels, with a joint at start."""
    return band(foot, rim, look("panel_grey", uv=along("joint", start))), band(navy_foot, rim, navy())


def hall_cells():
    """The glass front under the awning."""
    white, starts = look("white_metal"), HALL_PIERS
    cells = [(*HALL_U, SKIRT, HALL_HEAD, white)]
    for k, (a, b) in enumerate(pairwise(starts)):
        reach = (a + HALL_PIER, b)
        cells += panes(reach, (ground(sum(reach) / 2) + HALL_GLASS[0], HALL_GLASS[1]), 4, k, "hall", HALL_SPAN)
    return tuple(cells)


def build_hall(broken):
    grey = look("hall_grey")
    west = Side(base=PALE, bands=(band(HALL_FOOT, HALL[0], navy()),))  # M, run 1: this side is pale under a narrow dark edge
    sides = [Side(cells=hall_cells()), RIM, Side(cells=hall_north()), west]
    top = edge(*HALL, fall=0 if broken == "rim" else RIM_FALL)
    yield Mass("hall", rectangle(HALL_U, HALL_V), sides, top, Paint(grey), foot(), HALL_FOOT, tilt=TILT["hall"]).solid()
    u0, u1, (nose_u, nose_v), face = *BAY_U, BAY_NOSE, HALL_V[0]
    outline = [(u0, face), (nose_u, nose_v), (u1, face), (u1, face + 0.06), (u0, face + 0.06)]
    white, cells = look("white_metal"), []
    for way, a, b in (((-0.56, -0.83), u0, nose_u), ((0.6, -0.8), nose_u, u1)):
        wide = BAR * (b - a) / math.dist((a, face), (b, nose_v))
        cells += [(way, a, b, *BAY_H, pane(*BAY_H, name="plain bay"))] + [(way, a, b, h - BAR / 2, h + BAR / 2, white) for h in BAY_LEVELS]
        cells += [(way, a, a + wide, 0, 9, white), (way, b - wide, b, 0, 9, white), (way, a, b, 0, BAY_H[0] + BAR, white)]
        cells += [(way, a, b, BAY_H[1], 9, white)]
    under = lambda _, v: 3.80 + 0.08 * (v - face) / (face - nose_v) if v < face else 3.80  # its nose hangs 0.08 m lower (M)
    yield block("bay window", outline, under, lambda _, v: BAY_CAP + 0.03 * (v - nose_v), (white, white, white), cells)
    for k, u in enumerate(HALL_PIERS):
        yield post("awning pier", (u + 0.02 * (k == 0), u + HALL_PIER), (face - 0.12, face + 0.05), foot(), 3.15, PALE)
    wide, high, h = LAMP
    for u in LAMPS:
        yield block("lamp", rectangle((u - wide / 2, u + wide / 2), (4.5, 4.67)), h - high / 2, h + high / 2, white)


def build_awning():
    """A closed wedge with slanting ends and a valance (M)."""
    shell, cloth, (top, mid, low) = Shell("awning"), look("awning"), AWNING_H
    back, front = HALL_V[0] - TOUCH, AWNING_V
    ends = [lambda d, h, a=a, b=b: (b + (a - b) * d, front + (back - front) * d, h) for a, b in zip(HALL_U, AWNING_FRONT)]
    section = [(1, top), (0, mid), (0, low), (0.32, low + 0.21), (1, low + 0.25)]
    outs = [(0, -0.55, 0.83), (0, -1, 0), DOWN, DOWN, (0, 1, 0)]
    for (s, t), out in zip(zip(section, [*section[1:], section[0]]), outs):
        shell.add([ends[0](*s), ends[1](*s), ends[1](*t), ends[0](*t)], look("awning", UNDER) if out is DOWN else cloth, out)
    for end, way in zip(ends, (-1, 1)):
        shell.add([end(*s) for s in section], cloth, (way, 0, 0))
    yield shell.solid()


def build_restaurant():
    west, south, north = RESTAURANT_WALL
    (u0, u1), (v0, v1) = RESTAURANT_U, RESTAURANT_V
    top, sill = PANORAMA_H[1], PANORAMA_H[0]
    strip = [(*STRIP_GLASS_U, *STRIP_GLASS, pane(*STRIP_GLASS))]
    step, wide = STRIP_POST
    strip += [(u, u + wide, *STRIP_GLASS, PALE) for u in np.arange(STRIP_GLASS_U[0] + step, STRIP_GLASS_U[1], step)]
    around = [(north - PANE, north, sill, top, pane(sill, top, PANE_TONES[1], "restaurant", (north - PANE, north)))]
    around += panes(WEST_FACE[:2], WEST_FACE[2:], 3)
    sides = [
        Side(over=south - v0, cells=tuple(strip)), RIM, Side(over=v1 - north, cells=tuple(panes(PANORAMA, PANORAMA_H, 7, 0, "restaurant"))),
        Side(over=west - u0, cells=tuple(around)),
    ]  # fmt: skip
    paint = Paint(PALE, (band(RESTAURANT_FOOT, 99, navy()),))
    yield Mass(
        "restaurant wing", rectangle((u0, u1), (v0, v1)), sides, edge(*RESTAURANT, deep="restaurant wing"), paint, foot(), RESTAURANT_FOOT
    ).solid()


def build_low_wing():
    """The low wing. In front of the restaurant wing its roof goes on west as a strip, as far as the west wing (L)."""
    (u0, u1), (v0, v1), west, back = LOW_U, LOW_V, WEST_U[1], RESTAURANT_WALL[1]
    south, north = LOW_FEET
    first = [FIN_FIRST + FIN_STEP * k for k in range(FINS)]
    cells = []
    for k, (a, b) in enumerate(pairwise(first)):
        reach = (a + FIN_JAMB, b - FIN / 2)
        cells.append((*reach, *FIN_WINDOW, pane(*FIN_WINDOW, PANE_TONES[k % 3], "plain fin" if k in LIT_FINS else "plain")))
    windows = tuple((a, b, low, high, pane(low, high, PANE_TONES[k % 3], "framed", (a, b))) for k, (a, b, low, high) in enumerate(LOW_NORTH))
    sides = [
        Side(over=FIN_WALL - v0, cells=tuple(cells), foot=south), DIVES,
        Side(over=v1 - LOW_WALL_NORTH, cells=windows, foot=north), DIVES, DIVES, DIVES,
    ]  # fmt: skip
    corners = [(west, v0), (u1, v0), (u1, v1), (u0, v1), (u0, back), (west, back)]
    yield Mass("low wing", corners, sides, edge(*LOW, long=0.5), Paint(PALE, (band(0, 99, navy()),)), foot(), dives=THIN).solid()


def build_block_beside_hall():
    sides, top = [RIM, DIVES, RIM, RIM], edge(*SIDE_BLOCK, long=0)
    yield Mass("block beside the hall", rectangle(SIDE_BLOCK_U, SIDE_BLOCK_V), sides, top, Paint(PALE), SIDE_BLOCK_LOW).solid()


def build_fins(broken):
    for k in range(FINS):
        if broken == "fin" and k == 5:
            continue
        u = FIN_FIRST + FIN_STEP * k
        head = lean(FIN_HEAD, 0.5, u + FIN / 2, 0)
        yield block("fin", rectangle((u - FIN / 2, u + FIN / 2), (FIN_V[0], FIN_V[1] + 0.1)), 3.12, head, PALE)


def build_west_wing():
    (u0, u1), (v0, v1), (west, south, _) = WEST_U, WEST_V, RESTAURANT_WALL
    corners = [(u0, v0), (u1, v0), (u1, south), (west, south), (west, v1), (u0, v1)]
    glass = pane(*WEST_WINDOW[2:])
    tiny = [c for a, b, many in TINY for c in panes((a, b), TINY_H, many, 0, "small")]
    back, stone = WEST_BACK, look("band_warm", 0.95, uv=along("course", 0.0, True))
    bands = (band(WEST_FOOT, WEST[0], navy()),)
    sides = [
        Side(over=back, bands=(band(WEST_PLINTH, 99, PALE), *bands), base=stone), Side(cells=((*WEST_WINDOW, glass),)), DIVES, DIVES,
        Side(cells=tuple(tiny)), Side(over=back, bands=(band(WEST_PLINTH, 99, PALE), *bands), base=stone),
    ]  # fmt: skip
    yield Mass("west wing", corners, sides, edge(*WEST, long=0.3), Paint(PALE, bands), foot(), WEST_PLINTH).solid()


def office(dark):
    return "office dark" if dark else "office"


def main_band():
    """The window band over the street canopy, five groups of three panes, across two of the main block's walls."""
    (a, b), cells = MAIN_BAND_U, []
    step = (b - a) / MAIN_GROUPS
    for k in range(MAIN_GROUPS):
        cells += panes((a + step * k + GROUP_GAP / 2, a + step * (k + 1) - GROUP_GAP / 2), MAIN_BAND, 3, 0, office(k in DARK_STREET))
    return cells


def lobby():
    cells = []
    for k in range(LOBBY_PIERS - 1):
        reach = (LOBBY_FIRST + LOBBY_PIER + LOBBY_STEP * k, LOBBY_FIRST + LOBBY_STEP * (k + 1))
        cells += panes(reach, (ground(sum(reach) / 2) + LOBBY_GLASS[0], LOBBY_GLASS[1]), 4 if k in (2, 4) else 2, k, "lobby", LOBBY_SPAN)
    return cells


def build_main_block():
    street, edge_look = (*main_band(), *lobby()), lambda low: (band(low, 99, navy()),)
    groups = [c for k, reach in enumerate(MAIN_NORTH_GROUPS) for c in panes(reach, MAIN_NORTH_H, 3, 0, office(k in DARK_OFFICES))]
    north = Side(over=MAIN_V[1] - MAIN_NORTH, cells=tuple(groups))
    sides = [Side(cells=street), RIM, north, Side(over=MAIN_WEST - MAIN_U[0])]
    yield Mass(
        "main block", rectangle(MAIN_U, MAIN_V), sides, edge(*MAIN, deep="main block"), Paint(PALE, edge_look(MAIN_FOOT)), foot(), MAIN_FOOT
    ).solid()
    sides, paint = [Side(cells=street), RIM, RIM, DIVES], Paint(PALE, edge_look(SOUTH_EAST_FOOT))
    corners = rectangle(SOUTH_EAST_U, SOUTH_EAST_V)
    yield Mass("main block south-east", corners, sides, edge(*SOUTH_EAST), paint, foot(), SOUTH_EAST_FOOT).solid()
    louvres = tuple((u - LOUVRE, u, *LOUVRE_H, louvred(LOUVRE_H[0])) for u in LOUVRES)
    sides = [RIM, RIM, Side(over=NORTH_EAST_V[1] - NORTH_EAST_WALL, cells=louvres), DIVES]
    paint = Paint(PALE, edge_look(NORTH_EAST_FOOT))
    yield Mass(
        "main block north-east", rectangle(NORTH_EAST_U, NORTH_EAST_V), sides, edge(*NORTH_EAST), paint, foot(), NORTH_EAST_FOOT, dives=THIN
    ).solid()
    corners = rectangle((PIT_U[1], NORTH_EAST_U[1] - TOUCH), PIT_V)
    yield Mass("wall beside the roof pit", corners, [RIM, RIM, DIVES, RIM], edge(*NORTH_EAST, long=0.1), paint, foot(), NORTH_EAST_FOOT).solid()
    yield Mass("roof pit", rectangle(PIT_U, PIT_V), [DIVES] * 4, [(0.0, PIT)], Paint(PALE), foot()).solid()
    (low, high), (v0, v1) = LEDGE, LEDGE_V
    under, top = look("wall_pale", UNDER), look("roof_pale")
    section = [(v0, low), (v0 + DECK_FROM, low + 0.09), (v1 + 0.04, low + 0.09), (v1 + 0.04, high - 0.18), (v0 + DECK_FROM, high - 0.10), (v0, high)]
    yield profile("ledge", 0, LEDGE_U, section, [under, under, PALE, top, top, navy(), navy()])
    for k in range(LOBBY_PIERS):
        u = LOBBY_FIRST + LOBBY_STEP * k
        yield post("lobby pier", (u, u + LOBBY_PIER), (MAIN_V[0] - LOBBY_OUT, MAIN_V[0] + 0.1), foot(), 4.5, look("hall_grey", STREET))


def corner_rows():
    """Two storeys of glass between warm bands, beside the hall."""
    white, rows = look("white_metal"), CORNER_ROWS
    band = lambda low, high, what: (CORNER_END, 999, low, high, what)
    cells = [
        band(SKIRT - 1, rows["lower"][0], look("panel_grey")),
        band(*rows["lower"], pane(*rows["lower"], name="plain hall")),
        band(*rows["belt"], look("band_warm")),
    ]
    cells += [band(*rows["upper"], pane(*rows["upper"], name="plain hall")), band(*rows["warm"], look("band_warm"))]
    cells.append(band(*rows["sill"], white))
    return (*cells, *(band(h - 0.05, h + 0.05, white) for h in CORNER_BARS))


def build_link():
    (u0, u1), (v0, v1), north = CORNER_U, CORNER_V, LINK_V[0]
    west, cap = LINK_U[0], (band(CORNER_FOOT, 99, look("hall_grey")),)
    corners = [(u0, v0), (u1, v0), (u1, north), (west, north), (west, v1), (u0, v1)]
    glazed = Side(cells=corner_rows())
    sides = [RIM, DIVES, RIM, DIVES, glazed, glazed]
    yield Mass("glass corner", corners, sides, edge(*CORNER, long=0), Paint(PALE, cap), foot(), CORNER_FOOT).solid()
    (low, high), out = CORNER_ROWS["belt"], BELT_OUT
    warm = look("band_warm")
    slant = 0.35
    outline = rectangle((west + 0.05, u0 + 0.2), (v1 - out, v1 + 0.3))
    yield block("belt", outline, lean(low, slant, v1 - out), lean(high, -slant, v1 - out), warm)
    outline = rectangle((u0 - out, u0 + 0.3), (CORNER_END - 0.05, v1 - 0.05))
    yield block("belt", outline, lean(low, slant, u0 - out, 0), lean(high, -slant, u0 - out, 0), warm)
    a, b, door_foot, door_head = LINK_DOOR
    louvre = (*LINK_LOUVRE, louvred(LINK_LOUVRE[2]))
    white = look("white_metal")
    door = [(a, b, door_foot, door_head, white), (a, b, door_head + 0.1, 8.2, pane(door_head, 8.2))]
    door += panes((a + 0.12, b - 0.12), (door_foot + 0.25, door_head - 0.12), 2)
    sides, paint = [DIVES, DIVES, Side(cells=(louvre, *door)), DIVES], Paint(PALE, (band(LINK_FOOT, 99, navy()),))
    yield Mass("link", rectangle(LINK_U, (north, LINK_V[1])), sides, edge(*LINK), paint, foot(), LINK_FOOT).solid()


def build_landing():
    """The landing before the link's door and the stair down to the deck, with a closed parapet beside the hall (L; parapet M, run 1)."""
    (v0, v1, v2), top, low, corner = LANDING_V, LANDING, DECK[1] - DECK_FALL, HALL_V[1] + 0.04
    steps = round((top - low) / TREAD_RISE)
    rise, run = (top - low) / steps, (v2 - v1) / (steps - 1)
    section = [(corner, low - 0.3), (v2, low - 0.3), (v2, low + rise)]
    for k in range(1, steps):
        section += [(v2 - run * k, low + rise * k), (v2 - run * k, low + rise * (k + 1))]
    (west, east), (thick, high) = LANDING_U, PARAPET
    yield profile("landing", 0, (west + 0.04, east), [*section, (corner, top)], PALE)
    yield block("landing", rectangle((HALL_U[1] + 0.02, east - TOUCH), (v0, corner - TOUCH)), low - 0.3, top, PALE)
    start = corner - 0.025
    section = [(start, low - 0.25), (v2 + 0.05, low - 0.25), (v2 + 0.05, low + high), (v1 + 0.05, top + high), (start, top + high)]
    yield profile("parapet", 0, (west - thick / 2, west + thick / 2), section, PALE)


# ================================================================ gates and the low roofs in the west
def gate_wall(piers, west, rows, part):
    """Panes between the piers of a gate front. rows are the glass's foot and head. One bay stays dark at night."""
    cells, east = [], None
    for k, u in enumerate([*piers, None]):
        left = west if u is None else u
        if east is not None and east - left > 0.3:
            cells += panes((left, east), rows, 0, k, f"gate {part} dark" if k == DARK_GATES[part] else f"gate {part}")
        east = None if u is None else u - GATE_PIER
    return cells


def build_deck():
    (u0, u1), (v0, v1), back = DECK_U, DECK_V, DECK_V[1] - FRONT_BACK
    low, sill, head = DECK_ROWS
    a, b, door_head = GATE_DOOR
    white = look("white_metal")
    cells = [band(SKIRT - 1, low, look("dark_gap")), band(low, sill, white), band(head, 9, white), *gate_wall(DECK_PIERS, u0, (sill, head), "deck")]
    cells += [(a, b, SKIRT - 1, door_head, white), *panes((a + 0.12, b - 0.12), (0.35, door_head - 0.12), 2, 0, "gate deck")]
    kerb, lane, small = u0 + LANE_END, LOW_WALL_NORTH, LINK_V[1]
    corners = [
        (kerb, lane), (HALL_U[0], lane), (HALL_U[0], v0), (HALL_U[1], v0), (HALL_U[1], small), (u1, small), (u1, v1), (u0, v1),
        (u0, STRIP_V[0]), (kerb, STRIP_V[0]),
    ]  # fmt: skip
    sides = [DIVES, DIVES, DIVES, DIVES, DIVES, RIM, Side(over=FRONT_BACK, cells=tuple(cells)), DIVES, DIVES, DIVES]
    paint = Paint(PALE, two_tone(DECK[0], COPING["deck"], BAND_FOOT, JOINTS["deck"]), look("deck_grey"))
    top = edge(*DECK, long=1.8)
    yield Mass("deck over the gates", corners, sides, top, paint, foot(), BAND_FOOT, tilt=TILT["deck over the gates"]).solid()
    v = back + FRONT_BACK - GATE_PIER_BACK
    for east in DECK_PIERS:
        yield post("gate pier", (east - GATE_PIER, east), (back - 0.1, v), foot(), 2.95, navy())
    outline = rectangle((u0 - LANE_END, kerb), (LOW_WALL_NORTH - 0.2, STRIP_V[0] + 0.2))
    yield block("kerb", outline, lean(3.0, 0.35, u0, 0), lean(DECK[0], RIM_FALL / RIM_WIDE * 1.05, u0 - LANE_END, 0), look("deck_grey"))


def build_strip():
    (u0, u1), (v0, v1), back = STRIP_U, STRIP_V, STRIP_V[1] - FRONT_BACK
    sill, head = STRIP_ROWS
    white = look("white_metal")
    cells = [band(head, 9, white), *gate_wall(STRIP_PIERS, u0, (sill, head), "strip")]
    sides = [RIM, RIM, Side(over=FRONT_BACK, cells=tuple(cells)), RIM]
    paint = Paint(PALE, two_tone(STRIP[0], COPING["strip"], BAND_FOOT, JOINTS["strip"]), look("deck_grey"))
    corners = rectangle((u0, u1), (v0, v1))
    yield Mass("gates west", corners, sides, edge(*STRIP), paint, foot(), BAND_FOOT, tilt=TILT["gates west"]).solid()
    for east in STRIP_PIERS:
        yield post("gate pier", (east - GATE_PIER, east), (back - 0.1, v1 - GATE_PIER_BACK), foot(), 2.95, navy())
    (a, b), (low, high), out = GATE_AWNING
    section = [(v1 - 0.05, low + 0.15), (v1 + out, low), (v1 + out, low + 0.12), (v1 - 0.05, high)]
    yield profile("gate awning", 0, (a, b), section, look("awning"))


def build_far_west():
    """The far-west gates and the back lane under the restaurant's glass, one roof (L)."""
    west, south, north = WEST_U[0], WEST_V[1], RESTAURANT_WALL[2]
    corners = [
        (-69.1, -9.7), (west, -9.7), (west, south), (RESTAURANT_WALL[0], south), (RESTAURANT_WALL[0], north), (LOW_U[0], north),
        (LOW_U[0], LOW_WALL_NORTH), (DECK_U[0] - LANE_END, LOW_WALL_NORTH), (DECK_U[0] - LANE_END, STRIP_V[0]), (STRIP_U[0], STRIP_V[0]),
        (STRIP_U[0], 13.8), (-50.0, 13.8), (-50.0, 8.9), (-69.1, 8.9),
    ]  # fmt: skip
    kinds = {"dark": look("dark_gap"), "door": look("wall_pale", 0.9)}
    doors = Side(cells=tuple((a, b, SKIRT - 1, head, kinds[kind]) for a, b, head, kind in FAR_DOORS))
    sides = [RIM, *[DIVES] * 9, RIM, RIM, RIM, doors]
    paint = Paint(PALE, (band(FAR_FOOT, 99, navy()),), look("roof_pale", FAR_TINT))
    yield Mass("far-west gates", corners, sides, edge(*FAR, long=1.6), paint, foot(), FAR_FOOT).solid()


def rail(name, ends, low, high, deep=SCREEN_DEEP):
    """A level square bar along u or v, whichever way it runs."""
    (u0, v0), (u1, v1) = ends
    grow = lambda a, b: (min(a, b) - deep / 2, max(a, b) + deep / 2)
    return block(name, rectangle(grow(u0, u1), grow(v0, v1)), low, high, look("white_metal"))


def build_screens(broken):
    """Posts and rails only: the hall has to show through."""
    half = SCREEN_POST / 2
    for name, (start, end, top, deck) in SCREENS.items():
        a, b = np.array(start), np.array(end)
        if broken == "screen" and name == "west":
            a, b = a + [0, 9.9], b + [0, 9.9]
        long = math.dist(a, b)
        places = [0, *np.arange(SCREEN_FIRST, long - 0.5, SCREEN_STEP), long] if name == "front" else np.linspace(0, long, round(long / 1.85) + 1)
        for along in places:
            u, v = a + (b - a) * along / long
            yield post("screen post", (u - half, u + half), (v - half, v + half), lean(deck - 0.15, 0.35, v), top - 0.03, look("white_metal"))
        yield rail("screen rail", (a, b), top - SCREEN_RAIL, top)
        yield rail("screen rail", (a, b), deck + 0.10, deck + 0.10 + SCREEN_FOOT)


# ================================================================ canopies
def floor(name, u, v, wall_v, high=FLOOR):
    """The dark floor under an overhang, whose front face runs down as the skirt. It falls a little away from the wall."""
    return block(name, rectangle(u, v), foot(), lambda x, y: ground(x) + high - 0.01 * abs(y - wall_v), look("dark_gap"))


def build_west_canopy():
    (u0, u1), (v0, v1) = WEST_CANOPY_U, WEST_CANOPY_V
    paint = Paint(look("band_warm", uv=along("joint", JOINTS["street"])), roof=look("roof_pale", FAR_TINT))  # as tan as the far-west roof (N)
    sides = [RIM, DIVES, DIVES, RIM]
    top = edge(*WEST_CANOPY, long=1.2)
    yield Mass("west canopy", rectangle((u0, u1), (v0, v1)), sides, top, paint, None, WEST_CANOPY_FOOT, flush=True).solid()
    for k in range(STREET_POSTS):
        u, half = STREET_POST_FIRST + STREET_POST_STEP * k, STREET_POST / 2
        reach = (STREET_POST_V - half, STREET_POST_V + half)
        yield post("street post", (u - half, u + half), reach, foot(), 3.24, look("hall_grey", STREET))
    yield floor("floor under the west canopy", (u0 + 0.2, u1 + 0.08), (WEST_FLOOR, UNDER_WALL + 0.05), UNDER_WALL)
    strip, (a, b, head) = UNDER_STRIP, UNDER_DOOR  # a thin plate carries the flush windows of the wall under the canopy
    cells = [((0, -1, 0), *c) for c in panes(*strip)] + [((0, -1, 0), a, b, SKIRT - 1, head, look("dark_gap"))]
    outline = rectangle((WEST_U[1] - 0.05, u1 + 0.05), (UNDER_WALL, UNDER_WALL + 0.2))
    yield block("wall under the canopy", outline, foot(), lean(3.30, 0.02, 0), look("wall_pale", SHADED), cells)


def build_east_canopy():
    (u0, u1), (v0, v1) = EAST_CANOPY_U, EAST_CANOPY_V
    holes = [(u, OPENINGS[1]) for u in OPENINGS[0]]
    sides, paint = [RIM, RIM, DIVES, RIM], Paint(look("band_warm", uv=along("joint", u0)))
    top = edge(*EAST_CANOPY, long=0.7)
    yield Mass("east canopy", rectangle((u0, u1), (v0, v1)), sides, top, paint, None, EAST_CANOPY_FOOT, holes, flush=True).solid()
    (u, v), half = CLAD_POST, CLAD_POST_WIDE / 2
    yield post("clad post", (u - half, u + half), (v - half, v + half), foot(), 4.7, look("panel_grey"))
    yield floor("floor under the east canopy", (u0 + 0.2, u1), (EAST_FLOOR, v1 + 0.05), v1)
    (u0, u1), (low, high) = STAIR_U, STAIR_H
    steps = round((high - low) / TREAD_RISE)
    rise, run = (high - low) / steps, (u1 - u0) / (steps - 1)
    section = [(u0, -3.0), (u0 + 0.9, -3.0), (u0 + 0.9, low + rise - STAIR_THICK + 0.3), (u1 + 0.25, high - STAIR_THICK), (u1 + 0.25, high)]
    for k in range(steps - 1, 0, -1):
        section += [(u0 + run * k, low + rise * (k + 1)), (u0 + run * k, low + rise * k)]
    yield profile("street stair", 1, STAIR_V, [*section, (u0, low + rise)], PALE)


def build_ramp_roofs():
    (u0, u1), (v0, v1), link, back = SMALL_U, SMALL_V, LINK_U[1], MAIN_NORTH
    corners = [(u0, v0), (link, v0), (link, back), (u1, back), (u1, v1), (u0, v1)]
    cells = ((*SMALL_CELLS["louvre"], louvred(SMALL_CELLS["louvre"][2])), *panes(SMALL_CELLS["window"][:2], SMALL_CELLS["window"][2:], 1))
    paint = lambda sizes, low, part="ramp": Paint(PALE, two_tone(sizes[0], sizes[0] - RAMP_COPING, low, JOINTS[part]))
    sides = [DIVES, DIVES, DIVES, DIVES, Side(cells=cells), RIM]
    yield Mass("small ramp roof", corners, sides, edge(*SMALL, long=0.5), paint(SMALL, SMALL_FOOT), foot(), SMALL_FOOT).solid()

    (u0, u1), v1, east = RAMP_U, RAMP_V[1], NORTH_EAST_U[0]
    corners = [(u0, back), (east, back), (east, NORTH_EAST_WALL), (u1, NORTH_EAST_WALL), (u1, v1), (u0, v1)]
    cells, piers = [], sorted(RAMP_PIERS)
    for k, (a, b) in enumerate(pairwise(piers)):
        reach = (a, b - RAMP_PIER)
        cells += panes(reach, (ground(sum(reach) / 2) + 0.1, RAMP_HEAD), 3, k, "gate ramp dark" if k == DARK_RAMP else "gate ramp", RAMP_SPAN)
        cells.append((*reach, RAMP_BAR - 0.05, RAMP_BAR + 0.05, look("white_metal")))
    sides = [DIVES, DIVES, DIVES, Side(over=0.7), Side(over=v1 - RAMP_WALL, cells=tuple(cells)), Side(over=0.7)]
    yield Mass("east ramp roof", corners, sides, edge(*RAMP), paint(RAMP, RAMP_FOOT), foot(), RAMP_FOOT).solid()
    for east_edge in RAMP_PIERS:
        yield post("ramp pier", (east_edge - RAMP_PIER, east_edge), (RAMP_WALL - 0.1, RAMP_WALL + 0.2), foot(), 4.95, navy())

    (u0, u1), v1, (block_u, block_v) = FAR_RAMP_U, FAR_RAMP_V[1], (NORTH_EAST_U[1], PARKING_V[1])
    corners = [(u0, NORTH_EAST_WALL), (block_u, NORTH_EAST_WALL), (block_u, block_v), (u1, block_v), (u1, v1), (u0, v1)]
    cells = [c for k, reach in enumerate(((47.0, 50.6), (51.1, 56.4))) for c in panes(reach, (1.0, 3.0), 0, k)]  # F, run 1
    sides = [DIVES, DIVES, DIVES, Side(over=0.8), Side(over=0.8, cells=tuple(cells)), DIVES]
    top, tilt = edge(*FAR_RAMP, long=2.4), TILT["far-east ramp roof"]
    yield Mass("far-east ramp roof", corners, sides, top, paint(FAR_RAMP, FAR_RAMP_FOOT, "far"), foot(), FAR_RAMP_FOOT, tilt=tilt).solid()
    for a, b in ((50.6, 51.1), (56.4, 56.9)):
        yield post("far ramp pier", (a, b), (v1 - 0.9, v1 - 0.6), foot(), 4.95, navy())
    yield block("low wall", rectangle(LOW_WALL_U, LOW_WALL_V), foot(), lean(LOW_WALL_TOP, 0.17, LOW_WALL_V[1]), look("panel_grey", 0.8))


def ring_wall(name, outer, thick, low, high, what, plain):
    """Four thin walls round a place open to the sky. Their top falls inward as a rim's does. plain is for their tops and feet."""
    (u0, u1), (v0, v1) = outer
    outside, within = rectangle(*outer), rectangle((u0 + thick, u1 - thick), (v0 + thick, v1 - thick))
    shell, fall = Shell(name), thick * RIM_FALL / RIM_WIDE * 1.05
    for i in range(4):
        j = (i + 1) % 4
        a, b, c, d = outside[i], outside[j], within[j], within[i]
        out = np.array([b[1] - a[1], a[0] - b[0], 0.0])
        shell.add([(*a, low), (*b, low), (*b, high), (*a, high)], what, out)
        shell.add([(*d, low - fall), (*c, low - fall), (*c, high - fall), (*d, high - fall)], what, -out)
        shell.add([(*a, high), (*b, high), (*c, high - fall), (*d, high - fall)], plain, UP)
        shell.add([(*a, low), (*b, low), (*c, low - fall), (*d, low - fall)], plain, DOWN)
    return shell.solid()


def build_plant():
    white = look("white_metal")
    tops = white, look("white_top"), white  # a level top of white_metal mirrors the bright sky at a slant (run 2)
    for u, v, high, low in PLANT:
        yield block("plant", rectangle(u, v), low, high, tops)
    u, v, wide, high = PIPE
    turns = 2 * math.pi * (np.arange(12) + 0.5) / 12
    yield block("pipe", [(u + wide / 2 * math.cos(t), v + wide / 2 * math.sin(t)) for t in turns], 7.9, high, white)
    yield ring_wall("plant box", PLANT_BOX, PLANT_WALL, 4.98, PLANT_BOX_TOP, look("band_warm", 0.85, uv=along("rib")), look("band_warm", 0.85))
    yield block("plant", rectangle(*PLANT_UNIT[:2]), 4.95, PLANT_UNIT[2], tops)
    for u in VENTS:
        yield block("vent", rectangle((u - VENT / 2, u + VENT / 2), (VENT_V - VENT / 2, VENT_V + VENT / 2)), 4.92, VENT_TOP, tops)


# ================================================================ the parking on the roof
def build_parking():
    (u0, u1), (v0, v1), (corner_u, corner_v) = PARKING_U, PARKING_V, (NORTH_EAST_U[1], SOUTH_EAST_V[1])
    corners = [(u0, v0), (u1, v0), (u1, v1), (corner_u, v1), (corner_u, corner_v), (u0, corner_v)]
    sides = [RIM, RIM, Side(over=v1 - BAY_BACK, base=look("dark_gap")), DIVES, DIVES, DIVES]
    section = [(0.0, PARKING + 0.09), (DECK_FROM, PARKING), (DECK_FROM + FALL_LONG, PARKING - DECK_FALL)]  # its edge rises under the walls
    inner = PARKING_WALLS["south"][1][1] + STALL_DEEP, PARKING_WALLS["north"][1][0] - STALL_DEEP
    paint = Paint(PALE, (), look("parking", uv=stalls, cuts=((0, STALL_FROM), (1, inner[0]), (1, inner[1]))))
    yield Mass("roof parking", corners, sides, section, paint, foot(), 4.55).solid()
    fall = RIM_FALL / RIM_WIDE * 1.05
    for name, (u, v, top) in PARKING_WALLS.items():
        axis, outer = {"north": (1, v[1]), "south": (1, v[0]), "east": (0, u[1])}[name]
        high = lean(top, fall if name != "south" else -fall, outer, axis)
        sides = look("wall_pale", uv=along("gap", GAP_AT)) if name == "north" else PALE
        yield block(f"{name} parking wall", rectangle(u, v), foot() if name == "east" else lean(5.0, 0.35, outer, axis), high, (sides, PALE, PALE))

    (u0, u1), (v0, v1) = EDGE_U, EDGE_V
    bands = (band(0, 99, PALE), band(EDGE - 0.5, 99, navy()))
    sides = [DIVES, RIM, RIM, DIVES]
    top = edge(EDGE, EDGE, long=0.8)
    yield Mass("edge of the parking", rectangle((u0, u1), (v0, v1)), sides, top, Paint(PALE, bands), None, EDGE_FOOT, dives=(DIVE_DROP, 0.20)).solid()

    (v0, v1), middle = WALK_V, EDGE_U[0]
    for name, u, south, over, east in (
        ("walkway west", (SOUTH_EAST_U[1], middle), WALK_STEP + 2 * TOUCH, 0.0, DIVES),
        ("walkway east", (middle, EDGE_U[1]), v0, WALK_STEP - v0, RIM),
    ):  # fmt: skip
        sides = [Side(over=over), east, DIVES, DIVES]
        yield Mass(name, rectangle(u, (south, v1)), sides, edge(*WALK, long=0.9), Paint(PALE), foot(), WALK_FOOT).solid()


def build_bays():
    """The front under the parking: closed pieces between three dark bays, each with a floor and a ceiling."""
    back, dark, front = BAY_BACK - 0.05, look("dark_gap"), 0.0
    north = (0, 1, 0)
    (a, b, low, high), rows = SHUTTER, (SKIRT - 1, 9)
    service = [
        (north, 62.0, 62.5, *rows, navy()), (north, 62.5, 63.6, SKIRT - 1, 3.5, louvred()), (north, a, b, SKIRT - 1, low, dark),
        (north, a, b, low, high, look("wall_pale", 0.9, uv=along("slat", 0.0, True))),
    ]  # fmt: skip
    pieces = (((50.5, 57.8), PALE, []), ((62.0, 67.8), PALE, service), ((76.9, 78.4), navy(), []), ((83.5, 84.45), PALE, []))
    for u, what, cells in pieces:
        yield block("wall under the parking", rectangle(u, (back, front)), foot(), lean(4.75, 0.17, front), (what, what, dark), cells)
    for u0, u1, head in DARK_BAYS:
        inner, outer = back - 0.03, front - 0.03  # each kind of piece has its own planes
        section = [(inner, head + 0.2), (-SOFFIT_WIDE, head + 0.15), (outer, head), (outer, 4.75), (inner, 4.75)]
        yield profile("head of a bay", 0, (u0 - 0.02, u1 + 0.02), section, [dark, dark, PALE, PALE, PALE, PALE])
        yield floor("floor of a bay", (u0 - 0.03, u1 + 0.03), (back - 0.06, front - 0.06), back)


# ================================================================ the yard at the far west
def build_yard():
    (u0, u1), (v0, v1) = YARD_U, YARD_V
    grey, white = look("hall_grey", NAVY), look("white_metal")
    yield block("yard wall", rectangle((u0, u1), (v0, v1)), foot(), lean(YARD_TOP, 0.17, v1), grey)
    for a, b in YARD_DOORS:  # as high as the frame (F, run 1)
        yield post("yard door", (a, b), (v0 - 0.03, v1 + 0.03), foot(), YARD_TOP + YARD_FRAME - 0.02, PALE, slope=0.17)
    middle, top, half = (v0 + v1) / 2, YARD_TOP + YARD_FRAME, 0.05
    bays = round((u1 - u0) / YARD_STEP)
    for k in range(bays + 1):
        u = min(max(u0 + (u1 - u0) * k / bays, u0 + half + 0.04), u1 - half - 0.04)
        yield post("yard post", (u - half, u + half), (middle - half, middle + half), YARD_TOP - 0.1, top - 0.04, white)
    for k in YARD_LEGS:
        u = u1 - (u1 - u0) * k / bays
        if all(u < a - 0.2 or u > b + 0.2 for a, b in YARD_DOORS):
            yield post("yard leg", (u - YARD_LEG / 2, u + YARD_LEG / 2), (v1 - 0.12, v1 + 0.05), foot(), top - 0.02, white, slope=0.17)
    for low in (YARD_TOP + 0.02, top - 0.08):
        yield rail("yard rail", ((u0 + 0.15, middle), (u1 - 0.15, middle)), low, low + 0.08, 0.15)
    outline = rectangle((u0 + 0.11, u1 - 0.11), (middle - YARD_PANEL / 2, middle + YARD_PANEL / 2))
    yield block("yard panel", outline, YARD_TOP + 0.04, lean(top - 0.04, -0.35, middle), pane(YARD_TOP, top))
    u, v, high = YARD_SIDE
    yield block("yard side wall", rectangle(u, v), foot(), lean(high, 0.17, u[1], 0), grey)
    yield from yard_canopies(white)


def yard_canopies(white):
    low, high = YARD_CANOPY
    for a, b in YARD_CANOPIES:
        yield block("yard canopy", rectangle((a, b), YARD_CANOPY_V), low, high, (white, look("white_top"), white))
        for u in (a + 0.15, b - 0.15):
            for v in (YARD_CANOPY_V[0] + 0.15, YARD_CANOPY_V[1] - 0.15):
                yield post("yard canopy post", (u - 0.05, u + 0.05), (v - 0.05, v + 0.05), foot(), (low + high) / 2 + 0.01, white)


def build(broken):
    groups = (
        build_hall(broken), build_awning(), build_restaurant(), build_low_wing(), build_fins(broken), build_west_wing(), build_main_block(),
        build_link(),
        build_landing(), build_deck(), build_strip(), build_far_west(), build_screens(broken), build_west_canopy(), build_east_canopy(),
        build_ramp_roofs(), build_plant(), build_parking(), build_bays(), build_yard(), build_block_beside_hall(),
    )  # fmt: skip
    solids = [solid for group in groups for solid in group]
    parts = {}
    for solid in solids:
        parts[solid.name] = parts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", dict(sorted(parts.items(), key=lambda p: -p[1])), "together", sum(parts.values()))
    return to_object("kmry old terminal", solids, make_materials(broken))


# ================================================================ measures: the brief's gates, on the file read back from disk
class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.look = measure.Report(), measure.Probe(self.model), measure.Look(self.model)
        self.parts = measure.shells(self.model)

    def met(self, start, way):
        """The first face a ray meets: its place, its material and the hit itself."""
        hit = self.probe.hit(start, way)
        return (hit[0], hit[1], hit) if hit else (np.full(3, -99.0), None, None)

    def down(self, u, v, start=30.0):
        return float(self.met((u, v, start), DOWN)[0][2])

    def shapes(self, material, fits):
        """The size and middle of every shape that begins with a material and whose size fits."""
        wanted = self.model.material_named(material)
        found = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts if self.model.material[p["triangles"][0]] == wanted]
        sized = [(np.ptp(c, axis=0), c.min(0), c.max(0)) for c in found]
        return sorted((s for s in sized if fits(s[0])), key=lambda s: s[1][0])

    def runs(self, points, way, material):
        """How many cells of a material a row of rays meets. Another material parts them, and between panes of glass a white bar."""
        last, found = False, 0
        for p in points:
            _, name, hit = self.met(p, way)
            inside = name == material and (material != "glass" or float(self.look.base(hit)[1]) < 0.036)
            found += inside and not last
            last = inside
        return found

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        for axis, low, high, (least, most) in zip("uvh", p.min(0), p.max(0), ((-78.0, 84.5), (-33.4, STRIP_V[1] + GATE_AWNING[2]), (SKIRT, 12.1))):
            self.report.near(f"3 {axis} from", low, least, 0.10)
            self.report.near(f"3 {axis} to", high, most, 0.10)

    def rims(self):
        rims = {  # a place on the outer face, and the way in
            "hall": ((0, -18.75), (0, 1)), "hall, west": ((-7.9, -5), (1, 0)), "restaurant wing": ((-48.5, 0), (1, 0)),
            "low wing": ((-20, -10.15), (0, 1)),
            "west wing": ((-57.6, -12), (1, 0)), "main block": ((30, -25.3), (0, 1)), "south-east": ((45, -25.3), (0, 1)),
            "north-east": ((50.5, 0), (-1, 0)), "link": ((17, 2.8), (0, -1)), "glass corner": ((15, -20.2), (1, 0)), "deck": ((3, 20.4), (0, -1)),
            "gates west": ((-25, 20.9), (0, -1)), "far west": ((-69.1, 0), (1, 0)), "west canopy": ((-25, -16.9), (0, 1)),
            "east canopy": ((35, -33.4), (0, 1)), "small ramp roof": ((18, 11.0), (0, -1)), "east ramp roof": ((30, 13.1), (0, -1)),
            "far-east ramp roof": ((56, 6.3), (0, -1)), "edge of the parking": ((70, 1.4), (0, -1)), "walkway": ((70, -25.9), (0, 1)),
        }  # fmt: skip
        for name, (at, way) in rims.items():
            outer, inner = (self.down(*(np.array(at) + d * np.array(way))) for d in (0.05, 0.45))
            self.report.near(f"2 fall of the rim's top over 0.5 m, {name}", (outer - inner) / 0.8, RIM_FALL, 0.005)

    def roofs(self):
        """The table's level at each place. A deck there may lie lower by its own fall."""
        places = {
            (3, 0): 9.4, (-44, 0): 8.15, (-15, -5): 6.87, (-54, -12): 7.45, (30, -5): 10.15, (45, -20): 10.07, (17, -8): 8.64, (3, 12): 3.36,
            (-25, 16): 3.75, (-20, 10): 3.45, (-60, 0): 3.45, (-25, -14): 3.35, (35, -29): 5.10, (35, 10): 5.05, (70, -12): 5.38,
        }  # fmt: skip
        more = {
            (3, 0): tilt_fall("hall", HALL_V[1], 0), (3, 12): tilt_fall("deck over the gates", DECK_V[1], 12),
            (-44, 0): deep_fall("restaurant wing", (RESTAURANT_U, RESTAURANT_V), -44, 0),
            (30, -5): deep_fall("main block", (MAIN_U, MAIN_V), 30, -5), (-25, 16): tilt_fall("gates west", STRIP_V[1], 16),
        }  # fmt: skip
        for (u, v), h in places.items():
            self.report.near(f"4 roof at {u}, {v}, less its fall", self.down(u, v), h - DECK_FALL - more.get((u, v), 0), 0.10)
        for u in (47.5, 53):
            self.report.at_most(f"5 through the canopy's opening at u {u}", self.down(u, -31), 4.6)
        self.report.near("5 canopy between its openings", self.down(50.4, -31), 5.10 - DECK_FALL, 0.10)
        for u, v, h in ((-25, 20.9, 3.95), (3, 20.4, 3.60), (30, 13.1, 5.50), (52, 6.3, 5.30), (70, 1.4, 5.20)):
            top = max(self.down(u, w) for w in np.arange(v - 0.2, v + 0.2, 0.01))
            self.report.near(f"10 coping's top along the ramp at u {u}", top, h, 0.02)

    def walls(self):
        spots = (
            ("6 hall, street", (5, -40, 7.0), (0, 1, 0), "hall_grey", 1, -18.75), ("6 hall, ramp", (5, 40, 7.0), (0, -1, 0), "hall_grey", 1, 4.55),
            ("6 bay window", (2.2, -40, 5.0), (0, 1, 0), "glass", 1, -19.11),
            ("11 between the screen's posts", (3, 30, 5.0), (0, -1, 0), "hall_grey", 1, 4.55),
            ("hall, west, run 1", (-30, -5, 8.6), (1, 0, 0), "wall_pale", 0, -7.9),
        )  # fmt: skip
        for name, start, way, wanted, axis, place in spots:
            got, material, _ = self.met(start, way)
            self.report.near(f"{name}: {wanted} at", got[axis] if material == wanted else -99, place, 0.10)

    def counts(self):
        near = self.report.near
        wide = lambda u, v=None: lambda s: abs(s[0] - u) < 0.01 and (v is None or abs(s[1] - v) < 0.01)
        fins = self.shapes("wall_pale", wide(FIN, 1.1))
        near("7 fins", len(fins), 13, 0)
        off = [abs((low[0] + high[0]) / 2 - (FIN_FIRST + FIN_STEP * k)) for k, (_, low, high) in enumerate(fins)]
        near("8 fins, farthest from their places", max(off), 0, 0.03)
        posts = self.shapes("hall_grey", wide(STREET_POST, STREET_POST))
        near("7 posts of the west canopy", len(posts), 8, 0)
        off = [abs((low[0] + high[0]) / 2 - (STREET_POST_FIRST + STREET_POST_STEP * k)) for k, (_, low, high) in enumerate(posts)]
        near("8 posts, farthest from their places", max(off), 0, 0.05)
        near("7 piers under the awning", len(self.shapes("wall_pale", lambda s: 0.47 < s[0] < 0.51 and abs(s[1] - 0.17) < 0.01)), 5, 0)
        near("7 navy piers on the gate fronts", len(self.shapes("hall_grey", wide(GATE_PIER, 0.6))), 11, 0)
        near("7 navy piers under the east ramp roof", len([s for s in self.shapes("hall_grey", wide(RAMP_PIER, 0.3)) if s[1][1] > 10]), 5, 0)
        along = lambda a, b, h: [(u, 40, h) for u in np.arange(a, b, 0.04)]
        near("7 restaurant panes", self.runs(along(-47.5, -33.0, 6.0), (0, -1, 0), "glass"), 7, 0)
        near("7 panes on the main block's ramp side", self.runs(along(21.0, 40.0, 7.5), (0, -1, 0), "glass"), 9, 0)
        near("7 louvres", self.runs(along(44.0, 51.0, 7.0), (0, -1, 0), "panel_grey"), 4, 0)

    def screens(self):
        posts = self.shapes("white_metal", lambda s: abs(s[0] - 0.06) < 0.005 and abs(s[1] - 0.06) < 0.005)
        west = [(low, high) for _, low, high in posts if high[0] < -10 and high[2] > 3]
        self.report.at_least("9 posts of the west screen", len(west), 10)
        self.report.near("9 west screen, farthest post from v 8.6", max(abs((low[1] + high[1]) / 2 - 8.6) for low, high in west), 0, 0.02)
        rails = [high for s, low, high in self.shapes("white_metal", lambda s: s[0] > 15) if high[0] < -9 and low[2] > 5]
        self.report.near("9 west screen's top", max((h[2] for h in rails), default=-99), 5.66, 0.02)
        self.report.near("9 posts north of v 10 and west of u -10", sum(low[1] > 10 for low, _ in west), 0, 0)

    def night(self):
        glows = [m["name"] for m in self.model.materials if "emissiveTexture" in m or any(m.get("emissiveFactor", (0, 0, 0)))]
        self.report.near(f"13 materials that glow, but for glass: {glows}", len(set(glows) - {"glass"}), 0, 0)
        street, ramp = (0, 1, 0), (0, -1, 0)
        for name, start, way, light, low, high in (  # a pane, the way to it, its light, and the heights its light is spread over
            ("gate on the deck", (5, 40, 1.5), ramp, GATE_LIGHT, *DECK_ROWS[1:]), ("dark gate on the deck", (-4, 40, 1.5), ramp, 0 * WARM, 0, 9),
            ("gate in the west", (-19, 40, 1.0), ramp, GATE_LIGHT, *STRIP_ROWS), ("dark gate in the west", (-25, 40, 1.0), ramp, 0 * WARM, 0, 9),
            ("glass under the awning", (0, -24, 1.6), street, HALL_LIGHT, *HALL_SPAN), ("lobby", (30, -40, 2.0), street, HALL_LIGHT, *LOBBY_SPAN),
            ("bay window", (2.2, -40, 5.0), street, BAY_LIGHT, *BAY_H), ("restaurant", (-40.0, 40, 6.0), ramp, RESTAURANT_LIGHT, *PANORAMA_H),
            ("offices, ramp side", (36, 40, 7.3), ramp, OFFICE_LIGHT, *MAIN_NORTH_H), ("offices, dark", (29, 40, 7.3), ramp, 0 * WARM, 0, 9),
            ("glass corner", (14.4, -40, 7.3), street, HALL_LIGHT, *CORNER_ROWS["upper"]), ("the hall's wall", (3, 40, 9.3), ramp, 0 * WARM, 0, 9),
        ):  # fmt: skip
            point, _, hit = self.met(start, way)
            wanted = light * (NIGHT_FALL + (1 - NIGHT_FALL) * (point[2] - low) / (high - low))
            self.report.at_most(f"13 light of {name}, farthest channel from the brief's", float(np.abs(self.look.glow(hit) - wanted).max()), 0.015)

    def name(self):
        """12: the first letter on the hall and the last, read from the file as someone on the ramp sees them, beside every letter it could be."""
        scale, letters = 50, sorted(set(NAME) - {" "})
        for spot, edge_u, wanted in (("u 8.1", NAME_U[0], NAME[0]), ("u -2.4", NAME_U[1], NAME[-1])):
            wide = lettering(wanted)[..., 0].max()
            size = (round(wide * scale), round(0.80 * scale))
            left = edge_u if wanted == NAME[0] else edge_u + wide  # u falls to the right for the reader
            rays = [[(left - (i + 0.5) / scale, 40, NAME_FOOT - 0.2 + (k + 0.5) / scale) for i in range(size[0])] for k in range(size[1])]
            light = np.array([[self.look.base(self.met(p, (0, -1, 0))[2])[1] for p in row] for row in rays])
            seen, misses = (light - light.min()) / max(np.ptp(light), 1e-9), {}
            for letter in letters:
                shape = lettering(letter)
                drawn = raster(shape * [wide / shape[..., 0].max(), 1], size, scale, 0, 0.2)
                misses[letter], misses[f"{letter} mirrored"] = np.abs(seen - drawn).mean(), np.abs(seen - drawn[:, ::-1]).mean() + 1e-6
            read = min(misses, key=misses.get)
            self.report.near(f"12 the name at {spot} reads {read!r} and has to read {wanted!r}", int(read == wanted), 1, 0)
        self.report.at_least("12 the letters' light beside the hall's", float(light.max() / light.min()), 2.0)

    def paint(self):
        for name, (_, rough, shine) in MATERIALS.items():
            made = self.model.materials[self.model.material_named(name)]
            paint, specular = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
            found = specular.get("specularFactor", 1) * specular.get("specularColorFactor", (1, 1, 1))[0]
            right = abs(paint.get("roughnessFactor", 1) - rough) < 1e-3 and paint.get("metallicFactor", 1) == 0 and abs(found - shine) < 0.01
            self.report.near(f"{name}: roughness, metallic and reflection as in the brief", int(right), 1, 0)

    def photos(self):
        """Corners as they stand in the file, on the pixels the brief gives for them in the solved photos."""
        points = self.model.corners.reshape(-1, 3)
        for name, corner, wanted, allowed in PHOTO_CHECKS:
            nearest = points[np.linalg.norm(points - corner, axis=1).argmin()]
            found = pixel(VIEWS[name], nearest)
            self.report.at_most(f"photo {name}, {corner}, pixels from {wanted} (found {found.round(1).tolist()})", math.dist(found, wanted), allowed)

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm."""
        pieces = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts]
        trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in pieces]
        low, high = np.array([q.min(0) for q in pieces]) - 0.001, np.array([q.max(0) for q in pieces]) + 0.001
        touches = lambda i, j: bool(trees[i].overlap(trees[j])) or any(trees[j].find_nearest(Vector(p), 0.001)[0] for p in pieces[i])
        held, front = set(), [i for i in range(len(pieces)) if low[i][2] < -2]
        while front:
            i = front.pop()
            held.add(i)
            beside = [int(j) for j in np.flatnonzero(((low <= high[i]) & (high >= low[i])).all(1)) if j not in held and j not in front]
            front += [j for j in beside if touches(i, j) or touches(j, i)]
        loose = [np.round(q.mean(0), 2).tolist() for i, q in enumerate(pieces) if i not in held]
        self.report.near(f"pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)


def pixel(view, point):
    """Where a place falls in a solved photo, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, [0, 0, 1]))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way, focal = np.asarray(point, float) - view["eye"], wide / 2 / math.tan(math.radians(view["view"]) / 2)
    middle = np.array([wide / 2, high / 2]) + np.array([-1, 1]) * np.array(view.get("shift", (0, 0))) * wide
    return middle + focal * np.array([way @ right, -(way @ up)]) / (way @ ahead)


LEVELS_LEFT = (  # material, and between which heights
    ("dark_gap", 0.05, 1.80),  # floors under the east canopy and in the bays, where the stair, the piers and the walls stand on them
    ("white_metal", 0.75, 0.90),  # the yard fence's top rail, over the panel that ends in it
    ("white_metal", 3.35, 3.67),  # foot rails of the front and the east screen, behind the deck's raised edge
    ("wall_pale", 2.96, 2.98),  # soffits level with the foot of their band, which hide behind nothing
    ("wall_pale", 4.09, 4.14),
    ("wall_pale", 3.70, 5.40),  # the treads of the deck's stair, between its parapets
    ("white_metal", 8.29, 9.11),  # undersides of plant inside the roofs that carry it
)


def measure_terminal(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 150_000)
    for check in (
        gates.extent,
        gates.rims,
        gates.roofs,
        gates.walls,
        gates.counts,
        gates.screens,
        gates.night,
        gates.name,
        gates.paint,
        gates.photos,
        gates.standing,
    ):
        check()
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, MORNING, AFTERNOON = (bearing(180), 35), (bearing(150), 40), (bearing(235), 30)
CAB = (-237.6, -81.4, 13.3)
LENS = {"exposure": -0.7}


def solved(eye, turn, focal, size, light=NOON, shift=(0.0, 0.0)):
    return {**views.photo(eye, *turn, focal, size), "light": light, "shift": shift, **LENS}


def near(eye, target, light=NOON, view=60, size=(1600, 1000)):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light, **LENS}


def from_cab(b, down, view):
    return {"eye": CAB, "yaw": bearing(b), "pitch": -down, "view": view, "size": (1920, 1080), "light": NOON, **LENS}


FILM = (1920, 1080)
VIEWS = {
    "01_cab_60": from_cab(94, 5, 60),
    "01_cab_25": from_cab(94, 3, 25),
    "01_cab_night": {**from_cab(94, 3, 25), "night": True},
    "02_hall_street": solved((7.08, -35.47, 3.06), (100.89, 1.94, 0.24), 777, (1280, 720)),
    "03_west_canopy": solved((1.52, -39.03, 2.94), (132.81, 1.92, -2.67), 778, (1280, 720)),
    "04_ramp_hall": solved((-12.50, 84.05, 2.37), (-81.82, 2.78, 0.95), 2694, FILM, (bearing(200), 30), (0.0625, -0.0016)),
    "05_ramp_east": solved((60.92, 77.86, 5.58), (-95.17, -2.53, 1.37), 2750, FILM, (bearing(200), 30)),
    "06_ramp_west": near((-45, 70, 3), (-50, 5, 4), (bearing(240), 35), 50),
    "07_street_west": near((-85, -48, 3), (-25, -14, 5)),
    "07_street_east": near((75, -70, 4), (38, -28, 5)),
    "08_close": near((22, 46, 3), (2, 20, 3.5), (bearing(240), 35)),
    "09_above": near((-95, -75, 35), (5, -5, 4)),
    "09_plan": {"eye": (3, -5, 300), "yaw": 90, "pitch": -90, "flat": 170, "size": (2000, 900), "light": AFTERNOON, **LENS},
    "10_runway_300": near((0, 300, 40), (0, 0, 5), (bearing(240), 35), 35, (1920, 700)),
    "10_runway_night": {**near((-20, 110, 8), (0, 0, 5), NOON, 70, (1920, 800)), "night": True},
    "c_fins": near((-30, -26, 5.5), (-24, -10, 5)),
    "c_awning": near((-14, -30, 2.5), (-2, -18.75, 3.5)),
    "c_corner": near((8, -34, 2.5), (17, -21, 5)),
    "c_lobby": near((30, -48, 2.2), (32, -26, 4)),
    "c_stair": near((66, -40, 2.6), (54, -28, 3.6), MORNING),
    "c_walkway": near((92, -40, 6), (70, -20, 4), MORNING),
    "c_landing": near((9, 26, 8), (16, 6, 5.5), (bearing(300), 40)),
    "c_ramp_east": near((46, 32, 3), (56, 4, 4), (bearing(330), 40)),
    "c_bays": near((74, 18, 2.5), (68, 0, 3), (bearing(330), 40)),
    "c_restaurant": near((-60, 24, 8), (-42, 2, 5), (bearing(300), 40)),
    "c_yard": near((-66, 34, 3), (-60, 12, 1.5), (bearing(330), 40)),
    "c_far_west": near((-88, 2, 5), (-66, 0, 2), AFTERNOON),
    "c_west_wing": near((-72, -30, 5), (-52, -12, 4.5), AFTERNOON),
    "c_roofs": near((-20, -30, 22), (-28, 0, 7), NOON, 70),
    "c_roofs_east": near((60, -45, 24), (38, -8, 8), MORNING, 70),
    "c_parking": near((95, 14, 16), (66, -10, 5), MORNING, 70),
}  # fmt: skip
PHOTO_CHECKS = (  # still, corner, its pixel in the photo, how far off it may be (brief, "Stills")
    ("02_hall_street", (-7.9, -18.75, 9.70), (180, 119), 5), ("02_hall_street", (13.75, -18.75, 9.70), (1132, 53), 5),
    ("03_west_canopy", (-7.9, -18.75, 9.70), (878, 130), 8), ("03_west_canopy", (-57.6, -14.75, 7.65), (279, 340), 8),
    ("04_ramp_hall", (13.75, 4.55, 9.70), (364, 421), 10), ("04_ramp_hall", (-7.9, 4.55, 9.70), (1071, 423), 10),
    ("04_ramp_hall", (16.5, 20.4, 3.60), (50, 605), 10),
    ("05_ramp_east", (46.9, 13.1, 5.50), (1303, 430), 8), ("05_ramp_east", (40.3, 5.35, 10.20), (1489, 260), 8),
)  # fmt: skip


def in_grey():
    """One grey for every face, for judging the masses alone."""
    bpy = views.bpy
    grey = bpy.data.materials.new("grey")
    surface = next(n for n in grey.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    surface.inputs["Base Color"].default_value, surface.inputs["Roughness"].default_value = (0.4, 0.4, 0.4, 1), 0.9
    for item in (o for o in bpy.data.objects if o.type == "MESH"):
        for slot in item.material_slots:
            slot.material = grey


def render(path, out, wanted, samples, grey):
    views.clear_scene()
    views.load(path)
    if grey:
        in_grey()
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
    parser.add_argument("--grey", action="store_true", help="render in one grey, for judging the masses alone")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to see a gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / MODEL
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
        glb.slim(path, NO_IMAGE)
    report = measure_terminal(path, out / "old_terminal_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples, wanted.grey)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KMRY", "KMRY", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
