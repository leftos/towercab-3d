"""KSJC Terminal A: the pier, the main building with its front hall, tiers and bridge, and the international arrivals building.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksjc/terminal_a.py --out .tmp/scenery/ksjc

    --out DIR      where the GLB, terminal-a_measures.json, the draft of the mod folder and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --no-build     measure and render the GLB already in --out
    --views a,b    also render these stills, or "all"
    --samples N    render quality: few while shaping, 96 for stills that are judged
    --trial        end well even where a measure fails: a builder sends nothing back from a run that failed

Every size is from docs/modelling/briefs/ksjc-terminal-a.md, which gives its source. The script works in the brief's own
frame: u along the building (bearing 138.85), v toward the street, and e, the elevation. placed() moves finished shapes
to the model's origin, and nothing else does. The roofs are level and the ground climbs along u, so ground(u) says where
the darkening at the foot of a wall begins.

Every part is a closed shape that ends a little inside its neighbour. No level face is left hidden close behind a wall:
units, screens and rooms rise out of their roof as one shape with it, and a floor or soffit stops at the wall it meets.
The GLB is then read back from disk and measured against the brief's gates.
"""

import argparse
import json
import math
import shutil
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, carry, ground_shade, inside, normalised, to_object
from common.textures import rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 138.85  # bearing of +X
ORIGIN = (200.0, -60.0, 12.76)  # u, v and elevation of the model's zero
ENTRY = {
    "id": "terminal-a",
    "modelFile": "terminal-a.glb",
    "scale": 1,
    "position": {"lat": 37.3678044, "lon": -121.9285641, "height": 0, "rotation": AXIS},
    "replaces": ["way/157607670", "way/1065764165", "way/1065764146", "way/1091758232", "way/95002423", "way/758474944"],
}
VERSION = "1.2.0"
MANIFEST_VERSION = "1.3.1"  # what the manifest holds since the tower cab came; a lower one does not take its place
GROUND, CLIMB = 12.29, 0.0022  # the ground the app draws, by u
SKIRT, SIDE_SKIRT = 5.8, 5.85  # the second for a shape whose foot runs into another's, so that no two undersides share a plane
BURIED = 9.0  # foot of doors and shopfronts, under any ground the app draws
LAP, FAR_LAP = 0.03, 0.055  # how far a shape runs into the one it ends against; the second where two end against one wall side by side
TIP, SINK = 0.25, 0.05  # the pointed end of a post inside what it carries, and how far its full width goes in

# ---------------------------------------------------------------- roofs
RIM_WIDE, DECK_IN = 0.3, 0.6
FALL, REACH = 0.09, 4.0  # over 4 m, so that a deck turns away from the cab, which looks 1 degree down on it
CANT_IN, CANT_HIGH = 0.65, 0.12  # the cant behind a screen: where it ends, from the screen's outside, and its height
TIER_DROP, TIER_FALL = 0.05, 0.08  # the lower tiers' decks under their rims, and their fall to the middle

# ---------------------------------------------------------------- front hall: "out" is square to the wall, 0 at the roof's edge
HALL_FRONT, HALL_CORNER, HALL_SIDE, HALL_CUT, HALL_BACK = -37.6, 42.3, 59.2, -20.7, -17.6
HALL_RIM, HALL_DECK, FASCIA_FOOT, SOFFIT_LEAN = 22.50, 22.00, 20.50, 0.05  # the soffit rises 0.1 over its 2 m
PANE_FOOT, PANE_KNEE, UPPER_LEAN = (-1.6, 16.30), (-0.2, 18.85), (20.50 - 18.85) / (2.0 - 0.2)
SILL_OUT, SILL_TOP, SILL_FOOT, CROFT_IN, SILL_RISE = 1.0, 16.05, 14.85, -3.0, 0.1
CROFT_FLOOR, FLOOR_RISE = 0.30, 0.06
CROFT_OUT = 0.9  # the floor's front edge, still under the sill: it covers the white roof edge in the satellite picture
SIDE_WALL = 0.62  # the closed short sides, u 59.2: thick enough that no soffit ends close behind them
COLUMN, COLUMN_OUT, COLUMN_FIRST, COLUMN_STEP = 0.6, -0.6, 4.35, 8.7
UPRIGHT_U, UPRIGHT_WIDE, GREEN_PANE = 43.5, 0.25, (-5.5, 0.5)
SCREEN_LINE = [(-36.3, -19.5), (-36.3, -22.1), (-25.9, -32.5), (25.9, -32.5), (36.3, -22.1), (36.3, -19.5)]
SCREEN_THICK, SCREEN_FOOT, SCREEN_TOP = 0.10, 21.86, 25.10
PLANT = [  # u, v, top
    [((-23.0, -11.6), (-26.9, -21.8), 25.36), ((-20.0, -18.7), (-30.8, -26.9), 24.2), ((-13.7, -12.0), (-31.5, -26.9), 24.2)],
    [((-20.0, -12.5), (-20.8, -19.8), 24.2)],
    [((10.8, 22.1), (-28.4, -24.0), 25.34), ((10.8, 12.6), (-24.0, -19.2), 24.4)],
    [((17.3, 25.5), (-31.9, -30.4), 24.4)],
    [((14.8, 24.0), (-21.0, -18.2), 24.2)],
]
MAIN_PLANT = [[((15.8, 24.8), (-13.4, -12.2), 24.2)]]
JOINT_DUCT = ((15.8, 17.2), (-18.2, -13.4), (22.75, 24.17))  # it spans the joint of the two roofs, from frame to frame

# ---------------------------------------------------------------- main hall, end blocks, tiers and bridge
MAIN_RIM, MAIN_DECK = 22.10, 21.95
MAIN = [
    (-95.3, -4.9), (-82.0, -17.6), (82.0, -17.6), (95.3, -4.9), (95.3, 7.7), (82.9, 7.7), (76.6, 1.9), (76.6, -3.9), (51.5, -3.9),
    (51.5, -4.8), (-51.5, -4.8), (-51.5, -3.9), (-76.6, -3.9), (-76.6, 1.9), (-82.9, 7.7), (-95.3, 7.7),
]  # fmt: skip
STRIP_DECK = 20.65
# The brief has the skylights 2.8 m wide. In NAIP 2022 each is 4.0 m wide at its base and 2.65 m from the next, so that they interlock.
LIGHT_U, LIGHT_STEP, LIGHT_WIDE, LIGHT_TOP = 41.5, 2.65, 4.0, 22.55
LIGHT_OUTER, LIGHT_MIDDLE = (-8.8, -6.1), (-5.85, -8.0)  # v of base and tip
LIFT = ((-101.1, -95.3), (-3.1, 0.5), 21.75)
LIP_OUT, LIP = 0.10, (21.75, 22.08)  # 2 cm under the rim behind it, so that the two tops do not share a plane
SIDE_GLASS, SIDE_BAYS, SIDE_BAY_HEAD, SIDE_BAY_DEEP = (17.00, 20.10), ((62.0, 75.0), (77.0, 81.5)), 13.60, 1.5
SIDE_LINE = (15.20, 15.30)  # the thin dark line in the red under the glass
SIDE_UPRIGHT = ((HALL_SIDE, 61.3), (15.5, 21.75))  # the pale upright that joins the front hall's side (film of December 2025, 48.2 and 49.6 s)
END_RED = 16.50
INNER_FOOT = 16.2  # where walls end inside the building
TOP_TIER = [(47.0, -4.8), (47.0, 1.9), (39.0, 1.9), (30.1, 10.8), (12.8, 10.8), (0.0, 24.0)]
TOP_RIM, TOP_DECK = 25.00, 24.80
SIDE_STEP = ((47.0, 51.5), (-4.8, 1.9), 23.50)
SECOND, SECOND_RIM = [(23.2, 10.8), (19.3, 14.7), (14.6, 14.7), (0.0, 29.2)], 23.55
THIRD, THIRD_RIM = [(19.3, 14.7), (0.0, 34.2)], 22.10
FOURTH, FOURTH_RIM = [(42.4, 1.9), (31.0, 13.3), (31.0, 19.2), (26.6, 23.8), (15.7, 23.8), (4.3, 35.2), (4.3, 52.6)], 20.65
OVERHANG = 15.20
BRIDGE_WINDOW = ((38.0, 49.5), (16.85, 19.40))
GROUND_BACK, GROUND_PIER, GROUND_PIER_STEP = 3.0, 1.2, 8.0
STEPS = [
    ([(31.0, 13.3), (34.0, 10.3), (34.0, 16.2), (31.0, 19.2)], 19.20),
    ([(34.0, 10.3), (36.5, 7.8), (36.5, 13.7), (34.0, 16.2)], 17.85),
]
STEP_FALL = 0.05

# ---------------------------------------------------------------- kerb canopies, shopfront and stairs (right half)
CANOPY_END, CANOPY_FRONT, CANOPY_IN = 83.0, 25.5, 25.2
CANOPY_TOP, CANOPY_RIM, CANOPY_FOOT, CANOPY_SOFFIT = 16.70, 17.00, 15.40, 15.45
SHOP_V, SHOP_HEAD, SHOP_BAY = 20.9, 15.4, 3.0
PAVEMENT_V, PAVEMENT, PAVEMENT_FALL = 25.3, 0.15, 0.06
KERB_COLUMN_V, KERB_COLUMN, KERB_COLUMNS = 23.6, 1.1, [32.0 + 9.0 * k for k in range(6)]
KERB_UNITS, KERB_UNIT_V, KERB_UNIT_TOP = [(53.5, 57.7), (66.7, 70.4)], (3.4, 8.5), 18.75
STAIR_U, STAIR_BACK = (83.0, 95.0), 7.7
STAIRS = [(7.7, 16.50, 10.1), (10.1, 14.85, 12.5), (12.5, 14.85, 13.4), (13.4, 11.30, 19.0)]  # from v, down to e, at v
STEP_HIGH = 0.15

# ---------------------------------------------------------------- northern pier
PIER = [
    (-290.7, -40.9), (-125.2, -40.9), (-125.2, -13.6), (-169.0, -13.6), (-169.0, -26.9), (-252.5, -26.9), (-252.5, -13.6), (-290.7, -13.6),
]  # fmt: skip
PIER_RIM, PIER_RIM_WIDE, PIER_ROOF = 20.15, 0.25, [(-40.3, 19.66), (-27.0, 20.20), (-14.2, 19.66)]
FRONT_BOX, DOOR_BOX = ((-263.8, -259.4), (-45.1, -40.9), 19.80), ((-294.7, -290.7), (-28.0, -22.7), 20.40)
LEAN_TO = ((-250.0, -197.0), (-26.9, -25.3), 14.35)
RAMP_U, RAMP_V, RAMP_E = (-197.0, -169.5), (-26.9, -18.7), (12.4, 15.2)
PIER_SCREENS = [
    ((-278.0, -258.8), (-37.5, -17.0)),
    ((-247.5, -240.6), (-35.7, -27.7)),
    ((-223.1, -191.9), (-35.7, -27.7)),
    ((-168.3, -161.3), (-37.4, -27.7)),
    ((-157.7, -137.0), (-34.7, -15.4)),
]
PIER_SCREEN_THICK, PIER_SCREEN_TOP = 0.15, 22.00
PIER_UNITS = [
    *(((-276.5, -273.5), (v, v + 4.0)) for v in (-36.5, -31.8, -27.0, -22.0)),
    ((-264.5, -261.5), (-31.0, -26.5)), ((-264.5, -261.5), (-23.5, -20.0)),
    ((-245.5, -243.0), (-34.0, -30.0)),
    ((-221.5, -218.5), (-34.5, -30.0)), ((-207.5, -205.0), (-32.5, -29.0)), ((-197.5, -194.5), (-34.0, -30.5)),
    ((-167.0, -164.5), (-36.0, -32.0)),
    ((-155.4, -152.0), (-24.0, -20.5)), ((-147.5, -145.0), (-20.0, -16.5)), ((-150.0, -147.0), (-26.0, -22.0)),
    ((-143.0, -140.5), (-26.0, -22.5)), ((-148.5, -146.0), (-33.0, -29.5)),
    ((-161.0, -157.8), (-26.5, -24.0)),  # the one outside the screens
]  # fmt: skip
UPPER_BAND, GROUND_BAND = (14.90, 17.40), (11.90, 13.40)
UPPER_WINDOWS = [(-288.0, -279.0), (-257.0, -230.5), (-197.0, -191.5), (-186.0, -150.5), (-147.5, -144.0), (-132.0, -125.2)]
GROUND_WINDOWS, PIER_DOOR, PIER_DOOR_TOP = [(-180.0, -150.0), (-142.0, -132.5)], (-130.5, -128.5), 13.50
BACK_WINDOWS = [(-285.0, -258.0), (-160.0, -135.0)]
NORTH_U, NORTH_V, NORTH_LEG = (-309.0, -290.7), (-43.1, -37.9), (-292.6, -28.0)
NORTH_TOP, BOX_HIGH, NORTH_POST = (16.85, 17.60), 2.9, (0.5, -306.0)

# ---------------------------------------------------------------- slanting link and fixed walkways
LINK_FRONT = [(-125.2, -34.5), (-114.3, -34.5), (-112.2, -32.4), (-100.0, -20.2)]
LINK_BACK = [(-105.2, -15.0), (-117.4, -26.9), (-125.2, -26.9)]
LINK_LINE = 79.8  # along the slanting front edge v is u plus this
LINK_STATIONS = (-113.0, -100.0, -90.0)
LINK_ROOF, LINK_SILL, LINK_HEAD, LINK_UNDER = (19.65, 20.40, 21.00), (14.90, 16.15), (17.50, 18.75), (13.80, 15.00, 15.00)
LINK_UNIT, LINK_UNIT_TOP = ((-107.5, -23.6), (3.2, 2.6)), 21.90
LINK_PIER, LINK_PIER_STEP, LINK_PIER_IN = 0.9, 4.0, 0.55
WALK_WIDE, WALK_POST, WALK_POST_IN = 2.4, 0.7, 6.5  # the post's place from the film of December 2025, 49.6 s
WALKWAYS = [
    ((61.0, -18.5), (78.5, -35.5), (19.05, 18.60)),
    ((84.0, -16.5), (109.5, -29.0), (19.07, 18.80)),
    ((-60.7, -18.0), (-60.7, -38.0), (19.05, 18.45)),
    ((-83.8, -16.2), (-99.8, -34.7), (19.07, 18.50)),
]

# ---------------------------------------------------------------- international arrivals building
HALL_N, HALL_S = ((103.6, 190.4), (-6.8, 10.0)), ((146.2, 230.2), (-17.4, -3.1))
INTL_RIM, INTL_RIM_SOUTH, INTL_DECK, PARAPET, PARAPET_WIDE = 26.05, 26.10, 25.45, 26.65, 1.0
CORRIDOR_U, CORRIDOR_V, CORRIDOR_BACK, CORRIDOR_RIM, CORRIDOR_DECK, CORRIDOR_UNDER = 88.5, (-11.5, -6.8), -5.3, 21.65, 21.10, 15.85
CORRIDOR_PIERS, CORRIDOR_PIER, HUNG_BOX = (92.0, 98.0), 0.9, ((97.0, 103.6), (-11.2, -7.2), (13.5, 15.3))
BULGE = [
    (118.7, 15.05), (127, 15.8), (135, 16.55), (143, 17.05), (151, 17.4), (159, 17.55), (167, 17.5), (175, 17.3), (183, 16.9), (190.4, 16.05),
]  # fmt: skip
BULGE_RIM, BULGE_DECK, BULGE_GLASS, BULGE_GAP = 21.80, 21.12, (16.60, 21.60), 16.10
ENTRANCE, ENTRANCE_HEAD = (150.0, 188.0), 15.4
STREET_CANOPY_U, STREET_CANOPY_V, STREET_CANOPY_TOP, STREET_CANOPY_THICK = (152.8, 187.0), 21.6, 16.65, 0.5
STREET_POSTS, STREET_POST, STREET_POST_V = (156.0, 165.3, 174.6, 183.9), 0.8, 20.5
STREET_PAVEMENT_V = (16.9, 21.4)  # it hides the bright roof edge in the satellite picture, as the kerb's does
SHED_EDGE, SHED_DEEP, SHED_KICK = 1.0, 3.0, 0.7
STUBS, STUB_V, STUB_RIM, STUB_DECK, STUB_UNDER = [(171.3, 174.7), (226.1, 229.5)], (-29.9, -17.4), 20.30, 20.07, 16.00
STUB_POST, STUB_POST_IN = 0.7, 1.5
LOW_ROOMS, HIGH_ROOMS = [((106.9, 120.0), (1.7, 8.7), 26.82), ((174.2, 187.1), (1.7, 8.7), 26.82)], [(114.2, 120.0), (174.2, 180.1)]
HIGH_ROOM_V, HIGH_ROOM_TOP, PENS, PEN_THICK, PEN_TOP = (-4.7, 1.7), 27.80, [(106.9, 114.2), (180.1, 187.1)], 0.25, 26.80
TANK, TANK_WIDE, TANK_TOP = (184.5, -2.8), 3.0, 28.70
GLASS_WALL, GLASS_WALL_E, GLASS_BAYS, GLASS_IN = (146.9, 229.0), (17.30, 23.90), 27, 0.15
SILL_RISEN = (171.33, 174.67, 1.5), (226.16, 228.97, 1.5)  # inside the gate stubs, where a level sill drew a line on the stub's side
LOW_PANES, LOW_PANES_E = (188.0, 224.0), (14.30, 15.40)
SHADE, SHADED = (170.0, 226.1), 0.75  # it ends behind the southern gate stub, so that the wall keeps its paint at the joint with Terminal B
UPPER_WINDOW, UPPER_WINDOW_E = (125.5, 143.7), (22.00, 23.20)
CORRIDOR_WINDOW, CORRIDOR_WINDOW_E = (104.5, 143.7), (17.80, 19.00)
LOUVRE, LOUVRE_E = (119.0, 150.0), (21.9, 23.2)
BACK_WINDOW, BACK_WINDOW_E = (193.0, 228.0), (21.4, 22.9)

# ---------------------------------------------------------------- paint: colour, roughness, reflection; the glass has its colours on its sheet
PAINT = {
    "roof_white": ("#DDDBD7", 0.90, 1), "roof_grey": ("#C0BCB3", 0.90, 1), "wall_cream": ("#C9C5BC", 0.88, 1), "pier_wall": ("#C9C5BC", 0.88, 1),
    "metal": ("#A6AAAC", 0.60, 1), "grey_panel": ("#868A8C", 0.85, 1), "red_panel": ("#A18380", 0.60, 1), "tan_screen": ("#968D83", 0.90, 1),
    "green_glass": ("#FFFFFF", 0.15, 2.3), "dark_glass": ("#FFFFFF", 0.15, 2.3), "dark_gap": ("#3A3C3E", 0.90, 1),
    "canopy_under": ("#E4E5E3", 0.70, 1),
}  # fmt: skip
NO_IMAGE = ["roof_white", "roof_grey", "dark_gap"]
GLASS_FACTOR = 0.3  # both glasses' specularFactor: at 1 the app turns a pane seen along the wall white. The reflection's colour makes up head-on
STEEL = "#7F858A"
INTL_ROOF = 0.88  # the international building's roofs in roof_grey

# ---------------------------------------------------------------- pictures
WARM, NEUTRAL = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64])
SILL_DARK, HEAD_DARK, FRONT_GREEN, STREET_GLASS, BAR, PALE_BAR = "#14191C", "#2A3338", "#3F5753", "#7E9A95", "#7F858A", "#B9BDBF"


class Strip(NamedTuple):
    """One kind of glass on the sheet, four bays of it side by side.

    pixels and high are its height, bay is one bay's width in metres. paint is its colour at foot and head, bars the colour
    of its bars, panes how many panes a bay has between upright bars (0 is none at all), levels the heights of its level bars
    over its foot. light is its colour at night and lit the level of each of the four bays, even where the light does not fall
    off toward the foot.
    """

    pixels: int
    high: float
    bay: float
    paint: tuple
    bars: str = BAR
    panes: int = 1
    levels: tuple = ()
    light: np.ndarray = WARM
    lit: tuple = (0.0, 0.0, 0.0, 0.0)
    even: bool = False


GLASS_SHEET, GUTTER, BAYS_ACROSS, BAR_WIDE = 1024, 12, 4, 0.08
DARK_BAY = 3  # the one of the four that is unlit at night, where a strip has one. The hall's burns lower: a dark run is one storey high at most
DARK = (SILL_DARK, HEAD_DARK)
STRIPS = {  # from the sheet's foot up, like beside like, since the smaller sizes of the picture mix neighbours
    "plain": Strip(16, 1.0, 3.0, ("#1F262A", "#1F262A"), panes=0),
    "side": Strip(108, 3.10, 3.0, DARK, PALE_BAR, 0, tuple(0.5 * k for k in range(1, 7))),
    "lower": Strip(96, 2.91, 3.0, ("#262E33", HEAD_DARK), panes=2, lit=(0.30, 0.30, 0.30, 0.0)),  # it leans out and mirrors the ground
    "upper": Strip(64, 2.46, 3.0, (FRONT_GREEN, FRONT_GREEN), panes=2, light=np.array([1.0, 0.94, 0.86]), lit=(0.05,) * 4, even=True),
    "pale": Strip(24, 1.10, 1.5, (STREET_GLASS, STREET_GLASS), PALE_BAR),
    "street": Strip(180, 5.0, 2.9, (STREET_GLASS, STREET_GLASS), PALE_BAR, 1, tuple(5.0 * k / 7 for k in range(8)), NEUTRAL, (0.45,) * 4),
    "neutral": Strip(72, 2.55, 3.0, DARK, light=NEUTRAL, lit=(0.60, 0.60, 0.45, 0.35)),
    "band": Strip(88, 2.5, 3.0, DARK, lit=(0.45, 0.45, 0.45, 0.0)),
    "hall": Strip(264, 6.6, 3.04, DARK, PALE_BAR, 1, (0.0, 1.7, 3.2, 4.7, 6.0, 6.6), WARM, (0.60, 0.60, 0.60, 0.40)),
}
SHOP_BAYS, BRIDGE_BAY, OFFICE_BAY = (0, 1), 2, 3  # of the neutral strip
PIER_LIT, FRONT_LIT, HALL_LIT = 0.70, 0.60, 0.90  # how many bays are at their strip's full level

COURSE, COURSE_TOP, COURSE_STRIP, COURSE_LINE = 1.45, 20.65, 0.40, 0.07  # the red cladding's one rule
# The course picture is four times as coarse along the wall as up it. A finer one loses its lines on a wall seen at a slant, where the app takes a
# smaller size of it.
COURSE_PIXELS, COURSE_LONG, COURSE_PANEL = (128, 128), 6.0, 3.0
STRIP_DARK, STRIP_LINE = "#2B3138", "#E4E5E3"
PANEL, PANEL_TILE, PANEL_PIXELS = (3.0, 1.5), (4, 4), (1024, 512)
JOINT_WIDE, JOINT_TONE, EDGE_JOINT = 0.03, 0.92, 1.5
# The trim sheet is 4.8 m along: two posts of the tan screen or sixteen ribs. Its light lies on a sheet of the same layout.
TRIM_PIXELS, TRIM_LONG, TRIM_GUTTER = 512, 4.8, 8
TRIM = {"unlit": 32, "wall": 96, "ribs": 48, "posts": 200, "lit": 32, "dark": 32}
FLOOD_TOP, FLOOD_LOW, FLOOD_E = 0.12, 0.11, (12.3, 20.15)  # of the wall's own colour, and between which elevations
CANOPY_LIGHT = 0.60
POST_STEP, POST_WIDE, POST_TONE, RAILS = 2.4, 0.08, 0.80, 3
RIB, RIB_TONE = 0.30, 0.90
SCREEN_E = (22.0, 25.1)

rng = np.random.default_rng(685)


def strip_v(name, part):
    """The place up the glass sheet of a point part way up a strip."""
    low = GUTTER // 2
    for key, strip in STRIPS.items():
        if key == name:
            return (low + strip.pixels * min(max(part, 0), 1)) / GLASS_SHEET
        low += strip.pixels + GUTTER
    raise KeyError(name)


def trim_v(name, part=0.5):
    """The place up the trim sheet of a point part way up a strip."""
    low = TRIM_GUTTER // 2
    for key, pixels in TRIM.items():
        if key == name:
            return (low + pixels * min(max(part, 0), 1)) / TRIM_PIXELS
        low += pixels + TRIM_GUTTER
    raise KeyError(name)


# Each of these gives the place on a picture for a point: how far along the wall it lies, its elevation, and whether the face is level.
def at_spot(u, v):
    return lambda along, e, level: (u, v)


def courses(along, e, level):
    return along / COURSE_LONG, (e - COURSE_TOP) / COURSE


def panelled(along, e, level):
    return along / (PANEL[0] * PANEL_TILE[0]), (e - PARAPET) / (PANEL[1] * PANEL_TILE[1])


def jointed(along, e, level):
    """Upright joints alone, for the edge of a canopy."""
    return along / (EDGE_JOINT * PANEL_TILE[0]), 0.5 / PANEL_TILE[1]


def floodlit(along, e, level):
    return 0.5, trim_v("unlit") if level else trim_v("wall", (e - FLOOD_E[0]) / (FLOOD_E[1] - FLOOD_E[0]))


def ribbed(along, e, level):
    return (0.5, trim_v("unlit")) if level else (along / TRIM_LONG, trim_v("ribs"))


PLAIN_PANEL = 0.5 / PANEL_TILE[0], 0.5 / PANEL_TILE[1]  # this panel of the tile is pure white, so the paint is the material's own
DRAWN = {  # where a material's faces lie on its picture unless their look says otherwise
    **dict.fromkeys(("wall_cream", "grey_panel", "metal"), at_spot(*PLAIN_PANEL)),
    **dict.fromkeys(("dark_glass", "green_glass"), at_spot(0.5, strip_v("plain", 0.5))),
    **dict.fromkeys(NO_IMAGE, at_spot(0.5, 0.5)),
    "red_panel": courses, "pier_wall": floodlit, "canopy_under": at_spot(0.5, trim_v("lit")), "tan_screen": at_spot(0.25, trim_v("posts", 0.15)),
}  # fmt: skip


class Look(NamedTuple):
    """A material, what its colour is multiplied by (one number, or a linear red, green and blue) and where it lies on its picture."""

    material: str
    tone: object = 1.0
    drawn: Callable | None = None

    def place(self, along, e, level):
        return (self.drawn or DRAWN[self.material])(along, e, level)


WHITE, GREY, CREAM, PIER_WALL = Look("roof_white"), Look("roof_grey"), Look("wall_cream"), Look("pier_wall")
METAL, SILL, RED, GLASS, GAP = Look("metal"), Look("grey_panel"), Look("red_panel"), Look("dark_glass"), Look("dark_gap")
GREEN, INTL_GREY, SOFFIT = Look("green_glass"), Look("roof_grey", INTL_ROOF), Look("canopy_under")
STEEL_POST = Look("canopy_under", to_linear(rgb(STEEL)) / to_linear(rgb(PAINT["canopy_under"][0])), at_spot(0.5, trim_v("dark")))
CREAM_PANELS, GREY_PANELS, EDGE = Look("wall_cream", 1.0, panelled), Look("grey_panel", 1.0, panelled), Look("metal", 1.0, jointed)
RIBS = Look("pier_wall", 1.0, ribbed)
PLAIN_RED = Look("red_panel", 1.0, at_spot(0.25, 1 - (COURSE - COURSE_STRIP) / 2 / COURSE))
RED_LINE = Look("red_panel", 1.0, at_spot(0.25, COURSE_STRIP / 2 / COURSE))


class Bay(NamedTuple):
    """One bay of glass: which of its strip's four it shows, and a tone of its own."""

    column: int
    tone: float


def bays(count, columns):
    """So many bays, each showing one of these columns, a little different in tone."""
    return tuple(Bay(int(rng.choice(columns)), 1 - 0.10 * rng.random()) for _ in range(count))


def lit_bays(count, lit):
    """So many bays of which about the given part is lit, in runs. A dark run is at most three bays long, and one where most are lit."""
    longest = 1 if lit > 0.85 else 3
    mean = (1 + longest) / 2 * lit / (1 - lit)
    while True:
        row = []
        while len(row) < count:
            row += [True] * int(rng.integers(1, int(2 * mean), endpoint=True)) + [False] * int(rng.integers(1, longest, endpoint=True))
        if abs(sum(row[:count]) / count - lit) <= max(0.03, 0.5 / count):
            return tuple(bays(1, (0, 1, 2) if on else (DARK_BAY,))[0] for on in row[:count])


# ================================================================ flat faces
class Shape(Solid):
    """A closed shape in u, v and e. side -1 is one of the right half that is mirrored afterwards.

    grounds are the heights over the ground at which its walls are cut for the darkening at their foot. level fixes the
    ground at one height, for a shape whose own edges would otherwise cross those cuts.
    """

    def __init__(self, name, side=1, grounds=GROUND_ROWS, level=None):
        super().__init__(name)
        self.side, self.grounds, self.level = side, grounds, level

    def ground(self, u):
        return self.level if self.level is not None else GROUND + CLIMB * self.side * u

    def lay(self, corners, look, facing, normals=None, uvs=None):
        """One convex face. Its look says where it lies on its picture, unless uvs gives the place of each corner."""
        corners = [np.asarray(p, float) for p in corners]
        tones = [np.asarray(look.tone) * ground_shade(p[2] - self.ground(p[0])) for p in corners]
        if uvs is None:
            uvs = [self.place(look, facing)(p) for p in corners]
        self.face(corners, look.material, uvs, normals, tones, np.asarray(facing, float))

    @staticmethod
    def place(look, facing):
        """The place on the picture of a point of a face that looks this way, measured along the wall from left to right."""
        facing = np.asarray(facing, float)
        level = abs(facing[2]) > 0.5 * np.linalg.norm(facing)
        way = np.array([1.0, 0.0]) if level else normalised(np.array([-facing[1], facing[0]]))
        return lambda p: look.place(p[:2] @ way, p[2], level)

    def join(self, left, right, look, facing):
        """The strip between two lines of points, which need not have as many."""
        tone = lambda p: np.asarray(look.tone) * ground_shade(p[2] - self.ground(p[0]))
        self.strip(left, right, look.material, facing, self.place(look, facing), None, tone)


def dissect(loops, lines=(), loose=()):
    """Triangles over an outline with holes. Every line is an edge of them wherever it crosses the outline."""
    middle = np.mean(loops[0], axis=0)  # short numbers, since Blender hands back single precision
    points, edges = [], []
    for ring in loops:
        start, n = len(points), len(ring)
        points += [np.asarray(p, float) for p in ring]
        edges += [(start + i, start + (i + 1) % n) for i in range(n)]
    for a, b in lines:
        edges.append((len(points), len(points) + 1))
        points += [np.asarray(a, float), np.asarray(b, float)]
    points += [np.asarray(p, float) for p in loose]
    found, _, faces, *_ = delaunay_2d_cdt([tuple(p - middle) for p in points], edges, [], 0, 1e-5)
    for face in faces:
        corner = np.array([found[i] for i in face]) + middle
        centre = corner.mean(0)
        if inside(centre, loops[0]) and not any(inside(centre, hole) for hole in loops[1:]):
            yield corner


def fill(shape, loops, height, look, **more):
    """A roof, floor or soffit over an outline seen from above. more: up, folds and loose points."""
    up = 1 if more.get("up", True) else -1
    for corner in dissect(loops, more.get("folds", ()), more.get("loose", ())):
        shape.lay([(*p, height(*p)) for p in corner], look, (0, 0, up))


def facet(shape, ring, look, facing):
    """A flat upright face through a ring of points that need not be convex, in the plane square to facing."""
    ring, way = [np.asarray(p, float) for p in ring], normalised(np.array([-facing[1], facing[0]]))
    start = ring[0][:2]
    for corner in dissect([[((p[:2] - start) @ way, p[2]) for p in ring]]):
        shape.lay([(*(start + s * way), z) for s, z in corner], look, (facing[0], facing[1], 0))


# ================================================================ walls with openings
@dataclass
class Cell:
    """A part of a wall with a look of its own. span is its reach in u or v, whichever the wall runs along; None is all of it.

    low and high are elevations, or functions of u. A depth sinks it: look is then its back, reveal its sides, and rise
    is how much its floor and head climb inward. glass names a strip of the glass sheet, and row its bays from end to end.
    risen are stretches where the back of a sunk part's floor climbs so high that nothing level is left of it.
    """

    span: tuple | None
    levels: tuple
    look: Look
    depth: float = 0.0
    reveal: Look | None = None
    rise: float = 0.0
    glass: str = ""
    row: tuple = ()
    risen: tuple = ()  # for each stretch from, to and height

    def foot(self, corners):
        """The front edge of a sunk part's floor, with a corner at each end of a risen stretch."""
        a, b = corners
        span = sorted(self.span) if self.risen else ()
        return [a, *(a + (at - span[0]) / (span[1] - span[0]) * (b - a) for stretch in self.risen for at in stretch[:2]), b]

    def panes(self, edge):
        """The part of the wall each bay takes, and its bay: the whole cell where it is no glass or is sunk."""
        if self.depth or not self.glass:
            return [(edge, None)]
        foot, head = (np.linspace(edge[a], edge[b], len(self.row) + 1) for a, b in ((0, 1), (3, 2)))
        return [([foot[k], foot[k + 1], head[k + 1], head[k]], bay) for k, bay in enumerate(self.row)]

    def ring(self, a, b):
        """Its corners along and up the wall from a to b."""
        run, axis = b - a, 0 if abs(b[0] - a[0]) >= abs(b[1] - a[1]) - 1e-9 else 1
        parts = (0.0, 1.0) if self.span is None else sorted((x - a[axis]) / run[axis] for x in self.span)
        long = np.linalg.norm(run)
        level = lambda k, t: self.levels[k](a[0] + t * run[0]) if callable(self.levels[k]) else self.levels[k]
        return [(parts[i] * long, level(k, parts[i])) for i, k in ((0, 0), (1, 0), (1, 1), (0, 1))]


def glazed(span, levels, glass, row, look=GLASS, **more):
    return Cell(span, levels, look, glass=glass, row=row, **more)


def on_glass(name, bay, edge, p):
    """The place on the glass sheet of a point p of one bay, whose corners along and up the wall are given."""
    (s0, a0), (s1, a1), (_, b1), (_, b0) = edge
    t = (p[0] - s0) / (s1 - s0)
    low, high = a0 + t * (a1 - a0), b0 + t * (b1 - b0)
    return (bay.column + t) / BAYS_ACROSS, strip_v(name, (p[1] - low) / (high - low))


def wall(shape, bottom, top, look, cells=(), *, marks=((), ()), turned=None):
    """An upright wall between two lines of points that run the same way, seen from the right of that way.

    marks are heights at its two ends where a neighbour has a corner. turned gives the smooth outward direction at both
    ends of a wall that is part of a curve.
    """
    bottom, top = [np.asarray(p, float) for p in bottom], [np.asarray(p, float) for p in top]
    a, b = bottom[0][:2], bottom[-1][:2]
    long = np.linalg.norm(b - a)
    way = (b - a) / long
    out = np.array([way[1], -way[0], 0.0])
    flat = lambda p: ((p[:2] - a) @ way, p[2])
    between = lambda heights, p, q: sorted(z for z in heights if p[2] + 1e-3 < z < q[2] - 1e-3)
    ring = [flat(p) for p in bottom] + [(long, z) for z in between(marks[1], bottom[-1], top[-1])]
    ring += [flat(p) for p in top[::-1]] + [(0.0, z) for z in between(marks[0], bottom[0], top[0])[::-1]]
    ring = [p for i, p in enumerate(ring) if math.dist(p, ring[i - 1]) > 1e-6]
    openings = [(cell, *pane) for cell in cells for pane in cell.panes(cell.ring(a, b))]
    lines = [((0.0, shape.ground(a[0]) + z), (long, shape.ground(b[0]) + z)) for z in shape.grounds]
    lines += [(p, q) for _, edge, _ in openings for p, q in zip(edge, edge[1:] + edge[:1])]
    lines += [(p, q) for cell, edge, _ in openings if cell.risen for p, q in pairwise(cell.foot(np.asarray(edge[:2], float)))]
    for corner in dissect([ring], lines):
        cell, edge, bay = next((o for o in openings[::-1] if inside(corner.mean(0), o[1])), (None, None, None))
        if cell and cell.depth:
            continue
        paint, uvs = cell.look if cell else look, None
        if bay:
            paint, uvs = paint._replace(tone=paint.tone * bay.tone), [on_glass(cell.glass, bay, edge, p) for p in corner]
        normals = [normalised(turned[0] + s / long * (turned[1] - turned[0])) for s, _ in corner] if turned else None
        shape.lay([(*(a + s * way), z) for s, z in corner], paint, out, normals, uvs)
    for cell, edge, _ in openings:
        if cell.depth:
            sink(shape, cell, [np.array([*(a + s * way), z]) for s, z in edge], out)


def sink(shape, cell, front, out):
    """The sides, floor, head and back of a sunk part of a wall. front holds its corners: foot, foot, head, head."""
    reveal = cell.reveal or cell.look
    back = [p - cell.depth * out + [0, 0, cell.rise] for p in front]
    wall(shape, [front[0], back[0]], [front[3], back[3]], reveal)
    wall(shape, [back[1], front[1]], [back[2], front[2]], reveal)
    parts = np.linspace(0, 1, max(len(cell.row), 1) + 1)
    foot, head = ([p + t * (q - p) for t in parts] for p, q in ((back[0], back[1]), (back[3], back[2])))
    edge, climb = cell.foot(front[:2]), []
    for k, (*_, high) in enumerate(cell.risen):
        (one, two), way = (p + back[0] - front[0] for p in edge[2 * k + 1 : 2 * k + 3]), normalised(back[1] - back[0])
        up = np.array([0, 0, high])
        climb += [one, one + 0.12 * way + up, two - 0.12 * way + up, two]
    along = lambda p: (p - back[0]) @ (back[1] - back[0])
    line = []
    for i in range(len(parts) - 1):
        pane = [glazed(None, (foot[i][2], head[i][2]), cell.glass, cell.row[i : i + 1], cell.look)] if cell.glass else ()
        high = lambda p: float(np.interp(along(p), [along(q) for q in climb], [q[2] for q in climb])) if climb else p[2]
        bend = [q for q in climb if along(foot[i]) < along(q) - 1e-6 < along(foot[i + 1]) - 2e-6]
        bottom = [*(line[-1:] or [foot[i]]), *bend, np.array([*foot[i + 1][:2], high(foot[i + 1])])]
        wall(shape, bottom, head[i : i + 2], cell.look, pane)
        line += bottom if i == 0 else bottom[1:]
    shape.join(edge, line, reveal, (0, 0, 1))
    shape.join(front[:1:-1], head, reveal, (0, 0, -1))


# ================================================================ roofs
@dataclass
class Roof:
    """A roof inside its rim. deck is an elevation, or a function of u and v; a level deck falls to its middle.

    reach is how far from its edge the fall ends, loose the points there, folds the lines it bends along, and raised what
    rises out of it.
    """

    deck: float | Callable
    look: Look = WHITE
    rim: float | Callable = 0.0
    wide: float = RIM_WIDE
    back: float = DECK_IN
    fall: float = 0.0
    reach: float = 1.0
    loose: list = field(default_factory=list)
    folds: list = field(default_factory=list)
    raised: list = field(default_factory=list)


def shifted(outline, depths):
    """An outline (anticlockwise from above) with each side moved in by a distance of its own."""
    ring = [np.asarray(p, float) for p in outline]
    ways = [normalised(q - p) for p, q in zip(ring, ring[1:] + ring[:1])]
    found = []
    for i, p in enumerate(ring):
        (one, two), (d1, d2) = (ways[i - 1], ways[i]), (depths[i - 1], depths[i])
        n1, n2 = np.array([-one[1], one[0]]), np.array([-two[1], two[0]])
        turn = one[0] * two[1] - one[1] * two[0]
        if abs(turn) < 1e-6:
            found.append(p + d1 * n1)
        else:
            found.append(p + np.linalg.solve([n1, n2], [d1, d2]))
    return found


def crossings(a, b, folds):
    """The points strictly between a and b where lines cross that edge, in order."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    found = []
    for p, q in folds:
        p, q = np.asarray(p, float), np.asarray(q, float)
        sides = np.column_stack([b - a, p - q])
        if abs(np.linalg.det(sides)) < 1e-9:
            continue
        s, t = np.linalg.solve(sides, p - a)
        if 1e-6 < s < 1 - 1e-6 and -1e-6 <= t <= 1 + 1e-6:
            found.append(s)
    return [a + s * (b - a) for s in sorted(found)]


def off_edge(point, ring):
    """How far a point lies from the nearest side of an outline."""
    p, a = np.asarray(point, float), np.asarray(ring, float)
    way = np.roll(a, -1, axis=0) - a
    part = np.clip(((p - a) * way).sum(1) / (way * way).sum(1), 0, 1)
    return float(np.linalg.norm(a + part[:, None] * way - p, axis=1).min())


def spine(ring):
    """The line along the middle of a rectangle, half its width short of both ends."""
    low, high = np.min(ring, axis=0), np.max(ring, axis=0)
    half = (high - low).min() / 2
    ends = [low + half, high - half]
    return ends if math.dist(*ends) > 0.05 else ends[:1]


def cover(shape, outline, sides, roof):
    """Builds a roof over an outline and gives the line of points at the top of each wall.

    sides has a letter for every side: r has a rim, p is plain and l laps into a neighbour, where the deck runs on.
    """
    n, rims = len(outline), [s == "r" for s in sides]
    if len(sides) != n:
        raise ValueError(f"{shape.name}: {len(sides)} kinds of side for {n} sides")
    rim = roof.rim if callable(roof.rim) else lambda u, v: roof.rim
    inner = shifted(outline, [roof.wide * r for r in rims])
    ring = shifted(outline, [roof.back * r for r in rims])
    loose = roof.loose or (spine(ring) if roof.fall else [])
    deck = roof.deck if callable(roof.deck) else lambda u, v: roof.deck - roof.fall * min(off_edge((u, v), ring) / roof.reach, 1)
    edge = lambda p, i: (*p, rim(*outline[i]))
    tops = []
    for i in range(n):
        j = (i + 1) % n
        low = [(*p, deck(*p)) for p in (ring[i], *crossings(ring[i], ring[j], roof.folds), ring[j])]
        if rims[i]:
            high = [edge(inner[i], i), edge(inner[j], j)]
            tops.append([edge(outline[i], i), edge(outline[j], j)])
            shape.lay([*tops[-1], *high[::-1]], roof.look, (0, 0, 1))
            shape.join(high, low, roof.look, (*(ring[i] - outline[i] + ring[j] - outline[j]), 1))
        else:
            before = [edge(outline[i], i), edge(inner[i], i)] if rims[i - 1] else []
            after = [edge(inner[j], j), edge(outline[j], j)] if rims[j] else []
            tops.append([*before, *low, *after])
    holes = [hole for part in roof.raised for hole in part.build(shape, deck)]
    fill(shape, [ring, *holes], deck, roof.look, folds=roof.folds, loose=loose)
    return tops


@dataclass
class Boxes:
    """Upright boxes that rise out of a roof and may touch along their sides: (u, v, top). looks are their sides' and tops'."""

    boxes: list
    looks: tuple
    cuts: tuple = ()  # places along v where the roof bends

    def grid(self):
        """The lines along u and v between which each cell has one height, and that height, or None beside the boxes."""
        us, vs = ({p for box in self.boxes for p in box[k]} for k in (0, 1))
        vs |= {v for v in self.cuts if min(vs) < v < max(vs)}
        us, vs = sorted(us), sorted(vs)
        tops = {}
        for i, j in np.ndindex(len(us) - 1, len(vs) - 1):
            u, v = (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2
            tops[i, j] = next((top for a, b, top in self.boxes if a[0] < u < a[1] and b[0] < v < b[1]), None)
        return us, vs, tops

    def build(self, shape, deck):
        us, vs, tops = self.grid()

        def side(ends, own, other):
            """The wall between a cell and a lower one, cut where any cell round its ends has a corner."""
            at = [(us[i], vs[j]) for i, j in ends]
            foot = [(*p, deck(*p) if other is None else other) for p in at]
            marks = [{tops.get((i - a, j - b)) for a in (0, 1) for b in (0, 1)} - {None} for i, j in ends]
            wall(shape, foot, [(*p, own) for p in at], self.looks[0], marks=marks)

        holes = []
        for (i, j), own in tops.items():
            if own is None:
                continue
            ring = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            holes.append([(us[a], vs[b]) for a, b in ring])
            shape.lay([(*p, own) for p in holes[-1]], self.looks[1], (0, 0, 1))
            for k, near in enumerate(((i, j - 1), (i + 1, j), (i, j + 1), (i - 1, j))):
                other = tops.get(near)
                if other is None or other < own:
                    side((ring[k], ring[(k + 1) % 4]), own, other)
        return holes


@dataclass
class Screen:
    """A square screen of thin panels round a piece of roof. Behind each panel the deck is canted up, so that none of it lies
    level close behind the panel. units are the bodies inside."""

    u: tuple
    v: tuple
    top: float
    thick: float
    look: Look
    folds: list
    floor: Look
    units: list

    def build(self, shape, deck):
        outer = rect(self.u, self.v)
        inner, flat = shifted(outer, [self.thick] * 4), shifted(outer, [CANT_IN] * 4)
        for i in range(4):
            j = (i + 1) % 4
            edge = lambda ring, i=i, j=j: [ring[i], *crossings(ring[i], ring[j], self.folds), ring[j]]
            out, within, clear = edge(outer), edge(inner), edge(flat)
            foot = [(*p, deck(*p) + CANT_HIGH) for p in within]
            wall(shape, [(*p, deck(*p)) for p in out], [(*p, self.top) for p in (out[0], out[-1])], self.look)
            wall(shape, foot[::-1], [(*p, self.top) for p in (within[-1], within[0])], self.look)
            shape.lay([(*p, self.top) for p in (out[0], out[-1], within[-1], within[0])], self.look, (0, 0, 1))
            shape.join(foot, [(*p, deck(*p)) for p in clear], self.floor, (*(inner[i] - outer[i] + inner[j] - outer[j]), 1))
        holes = [hole for unit in self.units for hole in unit.build(shape, deck)]
        fill(shape, [flat, *holes], deck, self.floor, folds=self.folds)
        return [outer]


@dataclass
class Raised:
    """One body of any outline that rises out of a roof: to a level top, or to a point over its middle where peak is set."""

    ring: list
    top: float
    looks: tuple
    peak: bool = False
    smooth: bool = False

    def build(self, shape, deck):
        ring, middle = [np.asarray(p, float) for p in self.ring], np.mean(self.ring, axis=0)
        turned = [normalised(np.append(p - middle, 0)) for p in ring]
        for i, a in enumerate(ring):
            j = (i + 1) % len(ring)
            b, out = ring[j], np.append((a + ring[j]) / 2 - middle, 0)
            foot = [(*a, deck(*a)), (*b, deck(*b))]
            if self.peak:
                shape.lay([*foot, (*middle, self.top)], self.looks[0], out + [0, 0, 1])
            else:
                normals = [turned[i], turned[j], turned[j], turned[i]] if self.smooth else None
                shape.lay([*foot, (*b, self.top), (*a, self.top)], self.looks[0], out, normals)
        if not self.peak:
            fill(shape, [ring], lambda u, v: self.top, self.looks[1])
        return [ring]


# ================================================================ whole shapes
def block(shape, outline, sides, low, roof, **more):
    """A closed body under a roof. low is its underside: an elevation, or a function of u and v.

    more: look is its walls', looks those of single walls by number, cells the parts of a wall by number, turned the smooth
    directions at the ends of a wall by number, and under the underside's look.
    """
    outline = shifted(outline, [-LAP * (s == "l") for s in sides])
    n, foot = len(outline), low if callable(low) else lambda u, v: low
    cells, looks = more.get("cells", {}), more.get("looks", {})
    tops = cover(shape, outline, sides, roof)
    marks = [set() for _ in outline]
    for i, parts in cells.items():
        a, b = outline[i], outline[(i + 1) % n]
        for s, z in (p for cell in parts for p in cell.ring(a, b)):
            for corner, at in ((i, 0.0), ((i + 1) % n, np.linalg.norm(b - a))):
                if abs(s - at) < 1e-6:
                    marks[corner].add(z)
    for i in range(n):
        j = (i + 1) % n
        bottom = [(*p, foot(*p)) for p in (outline[i], *crossings(outline[i], outline[j], roof.folds), outline[j])]
        turned = more.get("turned", {}).get(i)
        wall(shape, bottom, tops[i], looks.get(i, more["look"]), cells.get(i, ()), marks=(marks[i], marks[j]), turned=turned)
    fill(shape, [outline], foot, more.get("under", GAP), up=False, folds=roof.folds)
    return shape


def rect(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def post(name, at, width, levels, look, **more):
    """An upright post with pointed ends, since a level end hidden close behind a wall shows through it.

    more: sides (16, round) and turn, the angle of a square one. A foot at the skirt is level.
    """
    sides, turn = more.get("sides", 16), more.get("turn", 0.0)
    shape, low, high = Shape(name), levels[0], levels[1] + SINK
    radius = width / 2 / (math.cos(math.pi / sides) if sides == 4 else 1)
    ways = [np.array([math.cos(a), math.sin(a), 0]) for a in turn + 2 * np.pi * (np.arange(sides) + 0.5) / sides]
    rows = sorted({low, high, *(shape.ground(at[0]) + z for z in GROUND_ROWS if low < shape.ground(at[0]) + z < high)})
    rings = [[np.array([*at, z]) + radius * w for w in ways] for z in rows]
    for one, two in pairwise(rings):
        for i in range(sides):
            j = (i + 1) % sides
            normals = None if sides == 4 else [ways[i], ways[j], ways[j], ways[i]]
            shape.lay([one[i], one[j], two[j], two[i]], look, ways[i] + ways[j], normals)
    for ring, tip, way in ((rings[-1], high + TIP, 1), (rings[0], low - (TIP if low > SIDE_SKIRT else 0), -1)):
        for i in range(sides):
            shape.lay([ring[i], ring[(i + 1) % sides], (*at, tip)], look, (0, 0, way))
    return shape


def along(path, first, step):
    """Places along a line of points: the first so far from its start, the others a step apart."""
    legs = [math.dist(a, b) for a, b in pairwise(path)]
    for s in np.arange(first, sum(legs) - 1e-6, step):
        k = 0
        while s > legs[k]:
            s, k = s - legs[k], k + 1
        a, b = np.asarray(path[k], float), np.asarray(path[k + 1], float)
        yield a + s / legs[k] * (b - a), math.atan2(*(b - a)[::-1])


def mirrored(shape):
    """A finished shape of the right half, turned over to the left."""
    if shape.side > 0:
        return shape
    turn = np.array([-1.0, 1.0, 1.0])
    shape.points = [p * turn for p in shape.points]
    back = lambda row: row[::-1]
    shape.triangles = [(back(ids), m, back(uvs), back([n * turn for n in normals]), back(tones)) for ids, m, uvs, normals, tones in shape.triangles]
    return shape


def placed(shape):
    """Takes a shape from the brief's frame to the model's origin."""
    shape = mirrored(shape) if isinstance(shape, Shape) else shape
    shape.points = [p - ORIGIN for p in shape.points]
    return shape


def both(half):
    """The outline of a part that is the same on both sides, from its right half, which ends on the middle line or beside it."""
    return [*half, *((-u, v) for u, v in half[::-1] if u > 0)]


# ================================================================ front hall
SQUARE = math.sqrt(0.5)


def hall_out(u, v):
    """How far a point lies outside the front hall's roof edge, square to the nearest wall."""
    return max(HALL_FRONT - v, (abs(u) - v - HALL_SIDE + HALL_CUT) * SQUARE)


def croft_ceiling(u, v):
    """The underside of the sill and of the hall over the undercroft."""
    return SILL_FOOT + SILL_RISE * (SILL_OUT - hall_out(u, v)) / (SILL_OUT - CROFT_IN)


def at_corner(side):
    return lambda o: (side * (HALL_CORNER + math.tan(math.pi / 8) * o), HALL_FRONT - o)


def on_front(u):
    return lambda o: (u, HALL_FRONT - o)


def on_cut(side, u):
    """A line square to the slanting wall, from the place on its roof edge at this u."""
    return lambda o: (side * (u + SQUARE * o), HALL_FRONT + u - HALL_CORNER - SQUARE * o)


def on_side(side, u):
    """The slanting wall cut off in the plane of the hall's short side."""
    return lambda o: (side * u, HALL_CUT - HALL_SIDE + u - o / SQUARE)


def at_jamb(side, u):
    """Where the glass ends: square to the slanting wall behind its face, and level with the short side before it."""
    return lambda o: (on_cut if o <= 0 else on_side)(side, u)(o)


def hall_section():
    """The front's section from the sill's foot to the fascia: points by out and e, and the look of the piece after each."""
    (o0, e0), (o1, e1) = PANE_FOOT, PANE_KNEE
    sill_mid = SILL_TOP + (e0 - SILL_TOP) * SILL_OUT / (SILL_OUT - o0)
    deep = (FASCIA_FOOT - e1 - UPPER_LEAN * o1) / (UPPER_LEAN - SOFFIT_LEAN)  # where the upper pane meets the soffit
    return [
        ((SILL_OUT, SILL_FOOT), SILL), ((SILL_OUT, SILL_TOP), SILL), ((0.0, sill_mid), SILL), (PANE_FOOT, GLASS), (PANE_KNEE, GREEN),
        ((-deep, FASCIA_FOOT + SOFFIT_LEAN * deep), Look("metal", 0.8)), ((0.0, FASCIA_FOOT), METAL),
    ]  # fmt: skip


def build_front_hall():
    """The hall over the gates: its roof with the plant, the leaning glass, the sill and the undercroft's back wall."""
    shape = Shape("front hall")
    half = [(HALL_SIDE, HALL_BACK), (HALL_SIDE, HALL_CUT), (HALL_CORNER, HALL_FRONT)]
    outline = [(-u, v) for u, v in half] + half[::-1]
    outline = shifted(outline, [0, 0, 0, 0, 0, -LAP])
    plant = [Boxes(group, (METAL, GREY)) for group in PLANT]
    loose = [(-46, -24), (-38, -33), (-20, -33), (0, -33), (20, -33), (38, -33), (46, -24)]
    tops = cover(shape, outline, "rrrrrl", Roof(HALL_DECK, rim=HALL_RIM, fall=FALL, reach=REACH, loose=loose, raised=plant))
    fascia = [tops[1][0], tops[2][0], tops[3][0], tops[3][1]]
    lines = build_hall_front(shape, fascia)
    (west, _), (east, back) = outline[0], outline[5]
    section = [p for p, _ in hall_section()]
    ceiling = lambda u: (u, back, croft_ceiling(u, back))
    for u, line, top in ((west, lines[0], tops[0][::-1]), (east, lines[-1], tops[4])):
        ring = [(*line(o), e) for o, e in section if o >= 0]
        facet(shape, [*ring, *top, ceiling(u)], METAL, (u, 0))
    inner = croft_line(CROFT_IN, back)
    foot = [(*p, SKIRT) for p in inner]
    bottom = [ceiling(east), ceiling(inner[-1][0]), foot[-1], foot[0], ceiling(inner[0][0]), ceiling(west)]
    wall(shape, bottom, tops[5], METAL)
    for a, b in pairwise(inner):
        wall(shape, [(*a, SKIRT), (*b, SKIRT)], [(*a, croft_ceiling(*a)), (*b, croft_ceiling(*b))], GAP)
    outer = [line(SILL_OUT) for line in lines]
    folds = [(at_corner(s)(SILL_OUT), at_corner(s)(CROFT_IN)) for s in (-1, 1)]
    fill(shape, [[*outer, (east, back), *inner[::-1], (west, back)]], croft_ceiling, Look("grey_panel", 0.8), up=False, folds=folds)
    fill(shape, [inner], lambda u, v: SKIRT, GAP, up=False)
    return shape


def croft_line(out, back):
    """The line at one distance from the roof's edge, from the back of the hall round its front to the back again."""
    end = back + HALL_SIDE - HALL_CUT + out / SQUARE
    corner = at_corner(1)(out)
    return [(-end, back), (-corner[0], corner[1]), corner, (end, back)]


def hall_stretches():
    """The lines across the front from its left end to its right, and what stands on the lower row between each and the next."""
    side, half, bay = HALL_SIDE - SIDE_WALL, UPRIGHT_WIDE / 2 * SQUARE, STRIPS["lower"].bay
    spread = lambda a, b, slant=1.0: np.linspace(a, b, round((b - a) * slant / bay) + 1)
    cut = spread(UPRIGHT_U + half, side, 1 / SQUARE)[1:-1]
    front = [
        *((on_front(u), "glass") for u in spread(-HALL_CORNER, GREEN_PANE[0])[1:-1]), *((on_front(u), "green") for u in spread(*GREEN_PANE)[:-1]),
        *((on_front(u), "glass") for u in spread(GREEN_PANE[1], HALL_CORNER)[:-1]),
    ]  # fmt: skip
    left = [(on_side(-1, HALL_SIDE), "end"), (at_jamb(-1, side), "glass"), *((on_cut(-1, u), "glass") for u in cut[::-1])]
    left += [(on_cut(-1, UPRIGHT_U + half), "upright"), (on_cut(-1, UPRIGHT_U - half), "short"), (at_corner(-1), "glass")]
    right = [(at_corner(1), "short"), (on_cut(1, UPRIGHT_U - half), "upright"), (on_cut(1, UPRIGHT_U + half), "glass")]
    right += [*((on_cut(1, u), "glass") for u in cut), (at_jamb(1, side), "end"), (on_side(1, HALL_SIDE), "")]
    return [*left, *front, *right], [0, len(left) - 1, len(left) + len(front), len(left) + len(front) + len(right) - 1]


def build_hall_front(shape, fascia):
    """Carries the section round the front. The glass ends at two jambs, a short piece before each side wall."""
    stretches, corners = hall_stretches()
    lines, section, out_from = [line for line, _ in stretches], hall_section(), np.array([0.0, HALL_BACK, 0.0])
    row = lit_bays(len(lines), FRONT_LIT)
    for k, ((one, kind), (two, _)) in enumerate(pairwise(stretches)):
        for n, (((o, e), look), ((far, top), _)) in enumerate(pairwise(section)):
            if n == 0 or (kind == "end" and n >= 2):
                continue
            strip = {3: "upper" if kind == "green" else "lower", 4: "upper"}.get(n)
            if n == 3:
                look = {"upright": METAL, "green": GREEN}.get(kind, look)
            uvs = None
            if strip and look != METAL:
                left, wide = row[k].column / BAYS_ACROSS, (0.5 if kind == "short" else 1.0) / BAYS_ACROSS
                uvs = [(left + a * wide, strip_v(strip, b)) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]
                look = look._replace(tone=row[k].tone)
            face = [(*one(o), e), (*two(o), e), (*two(far), top), (*one(far), top)]
            facing = (0, 0, 1) if n in (1, 2) else (0, 0, -1) if n == 5 else np.mean(face, axis=0) * [1, 1, 0] - out_from
            shape.lay(face, look, facing, uvs=uvs)
    close_hall_front(shape, lines, corners, fascia)
    return [lines[k] for k in corners]


def close_hall_front(shape, lines, corners, fascia):
    """The fascia, the sill's face, the uprights beside the glass and the jambs it ends at."""
    section, out_from = [p for p, _ in hall_section()], np.array([0.0, HALL_BACK, 0.0])
    (o, low), high = section[2], section[6][1]
    for one, two in (lines[:2], lines[-2:]):
        upright = [(*one(o), low), (*two(o), low), (*two(o), high), (*one(o), high)]
        shape.lay(upright, METAL, np.mean(upright, axis=0) * [1, 1, 0] - out_from)
    sill_foot = [(*lines[k](SILL_OUT), SILL_FOOT) for k in corners]
    # The fascia and the sill's face have no corner between the bends on their free edge, where a roof or a ceiling joins them.
    for (out, e), whole, look in (((0.0, FASCIA_FOOT), fascia, METAL), ((SILL_OUT, SILL_TOP), sill_foot, SILL)):
        cut = [(*line(out), e) for line in lines]
        for (i, j), (a, b) in zip(pairwise(corners), pairwise(whole)):
            shape.join(cut[i : j + 1], [a, b], look, np.mean([a, b], axis=0) * [1, 1, 0] - out_from)
    for line, way in ((lines[1], 1), (lines[-2], -1)):
        facet(shape, [(*line(o), e) for o, e in section[2:]], METAL, (way, -1))


def build_croft():
    """The undercroft's floor, which falls to the front, and its columns."""
    floor = lambda u, v: GROUND + CLIMB * u + CROFT_FLOOR + FLOOR_RISE * hall_out(u, v) / CROFT_IN
    outer = [(-HALL_SIDE, HALL_BACK), on_side(-1, HALL_SIDE)(CROFT_OUT), at_corner(-1)(CROFT_OUT)]
    outline = [*outer, *((-u, v) for u, v in outer[::-1]), *croft_line(CROFT_IN, HALL_BACK)[::-1]]
    folds = [(at_corner(s)(CROFT_OUT), at_corner(s)(CROFT_IN - LAP)) for s in (-1, 1)]
    yield block(Shape("croft floor", grounds=()), outline, "ppppplllll", SKIRT, Roof(floor, GAP, folds=folds), look=GAP)
    path = croft_line(COLUMN_OUT, HALL_BACK)
    half = [(0.0, path[1][1]), path[2], path[3]]
    for at, _ in along(half, COLUMN_FIRST, COLUMN_STEP):
        for side in (-1, 1):
            place = (side * at[0], at[1])
            yield post("croft column", place, COLUMN, (SIDE_SKIRT, croft_ceiling(*place)), CREAM)


def build_hall_plant():
    ring = [(-SCREEN_THICK / 2, SCREEN_FOOT), (SCREEN_THICK / 2, SCREEN_FOOT), (SCREEN_THICK / 2, SCREEN_TOP), (-SCREEN_THICK / 2, SCREEN_TOP)]

    def posts(left, _, p):
        """Posts and rails, counted along each stretch from the middle of the screen."""
        return (p[0] * left[1] - p[1] * left[0]) / TRIM_LONG, trim_v("posts", (p[2] - SCREEN_E[0]) / (SCREEN_E[1] - SCREEN_E[0]))

    plain = {"tan_screen": Look("tan_screen").place(0, 0, False)}
    yield carry("tan screen", SCREEN_LINE, [ring] * len(SCREEN_LINE), "tan_screen", spots=plain, uv=posts)
    u, (v0, v1), (low, high) = JOINT_DUCT
    shape = Shape("duct over the joint")
    yield block(shape, rect(u, (v0, v1)), "lplp", low, Roof(high, GREY), look=METAL, under=METAL)


# ================================================================ main hall, tiers and bridge
def skylights():
    """Two fans of three triangles: the middle one points to the apron, the outer two to the street."""
    for middle in (-LIGHT_U, LIGHT_U):
        for k in (-1, 0, 1):
            u, half = middle + k * LIGHT_STEP, LIGHT_WIDE / 2
            base, tip = LIGHT_OUTER if k else LIGHT_MIDDLE
            yield Raised([(u - half, base), (u + half, base), (u, tip)], LIGHT_TOP, (GLASS, GLASS), peak=True)


def side_cells(span, long, open_bays):
    """The airside wall beside the front hall: red over glass over red, with open bays at its foot."""
    floor = lambda u: GROUND + CLIMB * u + CROFT_FLOOR + 0.01  # off the line where the darkening of the wall changes
    yield Cell(span, (SIDE_GLASS[1], LIP[0] + 0.15), RED)
    yield Cell(span, SIDE_LINE, RED_LINE)
    yield glazed(span, SIDE_GLASS, "side", bays(round(long / STRIPS["side"].bay), range(BAYS_ACROSS)))
    for bay in open_bays:
        yield Cell(bay, (floor, SIDE_BAY_HEAD), GAP, depth=SIDE_BAY_DEEP, rise=FLOOR_RISE)


def build_main():
    side, slant = MAIN[2][0], math.dist(MAIN[2], MAIN[3])
    turned = lambda span: tuple(-u for u in span)
    front = [*side_cells((HALL_SIDE, side), side - HALL_SIDE, SIDE_BAYS)]
    front += side_cells((-side, -HALL_SIDE), side - HALL_SIDE, [turned(b) for b in SIDE_BAYS])
    front.append(Cell((-HALL_SIDE, HALL_SIDE), (LIP[0], MAIN_RIM - 0.005), WHITE))  # the rim's face over the front hall's roof
    front += [Cell(span, SIDE_UPRIGHT[1], METAL) for span in (SIDE_UPRIGHT[0], turned(SIDE_UPRIGHT[0]))]
    pale = [Cell(None, (SKIRT, END_RED), CREAM)]
    cells = {0: [*side_cells(None, slant, ())], 1: front, 2: [*side_cells(None, slant, ())], **{i: pale for i in (3, 4, 5, 13, 14, 15)}}
    loose = [(-30, -11), (0, -11), (30, -10), *((s * u, v) for s in (-1, 1) for u, v in ((62, -13), (79, -13), (85.5, -7.9), (89, 1), (64, -10)))]
    raised = [*skylights(), *(Boxes(group, (METAL, GREY)) for group in MAIN_PLANT)]
    roof = Roof(MAIN_DECK, rim=MAIN_RIM, fall=FALL, reach=REACH, loose=loose, raised=raised)
    yield block(Shape("main hall"), MAIN, "rrrrrrrrlllrrrrr", SKIRT, roof, look=RED, looks=dict.fromkeys((0, 1, 2), PLAIN_RED), cells=cells)
    ring = [(-LIP_OUT, LIP[0]), (0.0, LIP[0]), (0.0, LIP[1]), (-LIP_OUT, LIP[1])]
    for path in ([(HALL_SIDE, HALL_BACK), MAIN[2], MAIN[3]], [MAIN[0], MAIN[1], (-HALL_SIDE, HALL_BACK)]):
        yield carry("lip", path, [ring] * 3, "metal", spots={"metal": PLAIN_PANEL}, uv=lambda *_: PLAIN_PANEL)
    u, v, rim = LIFT
    yield block(Shape("lift block"), rect(u, v), "rlrr", SKIRT, Roof(rim - 0.15, rim=rim, fall=0.05, reach=1.2), look=CREAM)
    for s in (-1, 1):
        strip = rect((MAIN[8][0], MAIN[6][0]), (MAIN[7][1], MAIN[6][1]))
        yield block(Shape("sunk strip", s), strip, "llpl", INNER_FOOT, Roof(STRIP_DECK, fall=TIER_FALL, reach=2.9), look=RED)
        u, v, rim = SIDE_STEP
        hung = Look("red_panel", 1.0, lambda along, e, level, h=rim: courses(along, e - h + COURSE_TOP, level))  # from its own top
        yield block(Shape("side step", s), rect(u, v), "rrrl", INNER_FOOT, Roof(rim - TIER_DROP, rim=rim, fall=TIER_FALL, reach=1.6), look=hung)


def build_tiers():
    top = both(TOP_TIER)
    loose = [(-40, -1.4), (-24, -0.2), (0, -0.2), (24, -0.2), (40, -1.4), (-22, 5), (22, 5), (0, 14)]
    roof = Roof(TOP_DECK, rim=TOP_RIM, fall=FALL, reach=REACH, loose=loose)
    yield block(Shape("top tier"), top, "r" * len(top), INNER_FOOT, roof, look=RED)
    drop = {"fall": TIER_FALL, "reach": 1.2}
    outline = [*both(SECOND), (-12.8, 10.8), (0.0, 24.0), (12.8, 10.8)]
    roof = Roof(SECOND_RIM - TIER_DROP, rim=SECOND_RIM, loose=[(-17, 12.7), (-7, 19.9), (0, 26.6), (7, 19.9), (17, 12.7)], **drop)
    yield block(Shape("second tier"), outline, "rrrrrrllll", INNER_FOOT, roof, look=RED)
    outline = [*both(THIRD), (-14.6, 14.7), (0.0, 29.2), (14.6, 14.7)]
    roof = Roof(THIRD_RIM - TIER_DROP, rim=THIRD_RIM, loose=[(-15.5, 16.3), (-8, 23.8), (0, 31.6), (8, 23.8), (15.5, 16.3)], **drop)
    yield block(Shape("third tier"), outline, "rrllll", INNER_FOOT, roof, look=RED)
    yield build_fourth()
    for s in (-1, 1):
        for ring, high in STEPS:
            low = max(u for u, _ in ring)
            fallen = lambda u, v, e=high, end=low: e - STEP_FALL * (1 - (end - u) / 3.0)
            # The course hangs from the step's own top, all along its falling edge.
            hung = Look("red_panel", 1.0, lambda along, e, level, h=high: courses(along, min(e - h + STEP_FALL, 0) + COURSE_TOP, level))
            yield block(Shape("street step", s), ring, "lppl", SKIRT, Roof(fallen, WHITE), look=hung)


def ground_front():
    """The set-back wall under the fourth tier, from its right end on the shopfront's line to its left end."""
    (u0, v0), (u1, v1) = FOURTH[2], FOURTH[3]
    end = (u0 + (SHOP_V - v0) / (v1 - v0) * (u1 - u0), SHOP_V)
    slant = sum(FOURTH[4]) - GROUND_BACK / SQUARE  # u plus v along the slanting wall
    half = [end, (slant - SHOP_V, SHOP_V), (0.0, slant)]
    return both(half)


def build_fourth():
    """The lowest tier with the bridge, on the ground floor that stands back under it."""
    shape = Shape("fourth tier")
    inner = [(-39.0, 1.9), (-30.1, 10.8), (-23.2, 10.8), (-19.3, 14.7), (0.0, 34.2), (19.3, 14.7), (23.2, 10.8), (30.1, 10.8), (39.0, 1.9)]
    outer = both(FOURTH)
    outline = shifted([*outer, *inner], [0] * (len(outer) - 1) + [-LAP] * (len(inner) + 1))
    loose = [(0, 48), (0, 41), (0, 37), *((s * u, v) for s in (-1, 1) for u, v in ((8, 28.6), (15, 21.6), (24, 17), (29, 13.6), (36, 6.4)))]
    roof = Roof(FOURTH_RIM - TIER_DROP, rim=FOURTH_RIM, fall=TIER_FALL, reach=1.8, loose=loose)
    tops = cover(shape, outline, "r" * (len(outer) - 1) + "l" * (len(inner) + 1), roof)
    front, n, last = ground_front(), len(outline), len(FOURTH)
    hung = range(3, 2 * last - 4)  # the walls that hang free over the street
    window = [glazed(*BRIDGE_WINDOW, "neutral", bays(4, (BRIDGE_BAY,)))]
    for i in range(n):
        a, b = outline[i], outline[(i + 1) % n]
        if i in hung:
            bottom = [(*a, OVERHANG), (*b, OVERHANG)]
        elif i == 2:
            bottom = [(*a, SKIRT), (*front[0], SKIRT), (*front[0], OVERHANG), (*b, OVERHANG)]
        elif i == 2 * last - 4:
            bottom = [(*a, OVERHANG), (*front[-1], OVERHANG), (*front[-1], SKIRT), (*b, SKIRT)]
        else:
            bottom = [(*a, SKIRT), (*b, SKIRT)]
        wall(shape, bottom, tops[i], RED, window if i in (last - 2, last) else ())
    for k, (a, b) in enumerate(pairwise(front)):
        long, half = math.dist(a, b), GROUND_PIER / 2
        spots = [s / long for s in np.arange(GROUND_PIER_STEP / 2, long - half, GROUND_PIER_STEP)]
        spans = [tuple(a[0] + (t + d / long) * (b[0] - a[0]) for d in (-half, half)) for t in spots]
        piers = [Cell(span, (BURIED, OVERHANG - 0.05), CREAM) for span in spans]
        beside = k in (0, len(front) - 2)  # next to the shopfront the wall is grey panels (walk of 2024)
        wall(shape, [(*a, SKIRT), (*b, SKIRT)], [(*a, OVERHANG), (*b, OVERHANG)], GREY_PANELS if beside else GAP, () if beside else piers)
    hanging = outline[3 : 2 * last - 3]
    fill(shape, [[front[0], *hanging, *front[:0:-1]]], lambda u, v: OVERHANG, SOFFIT, up=False)
    fill(shape, [[*outline[:3], *front, *outline[2 * last - 3 :]]], lambda u, v: SKIRT, GAP, up=False)
    return shape


def build_tier_floor():
    """The dark floor between the set-back ground floor and the edge of the tier over it, and the pavement beside it."""
    front = ground_front()[:3]
    (u0, v0), (u1, v1) = front[1:]
    meet = u0 + (FOURTH[5][1] - v0) / (v1 - v0) * (u1 - u0)
    outline = [front[0], *FOURTH[3:6], (meet, FOURTH[5][1]), front[1]]
    ends = {tuple(np.round(p, 6)) for p in (FOURTH[3], FOURTH[4], FOURTH[5])}
    for s in (-1, 1):
        ground = lambda u, s=s: GROUND + CLIMB * s * u
        floor = lambda u, v, g=ground: g(u) + CROFT_FLOOR + FLOOR_RISE * (tuple(np.round((u, v), 6)) not in ends)
        yield block(Shape("tier floor", s, ()), outline, "ppppll", SKIRT, Roof(floor, GAP), look=GAP)
        paved = lambda u, v, g=ground: g(u) + PAVEMENT + PAVEMENT_FALL * (0.5 - (v - SHOP_V) / (PAVEMENT_V - SHOP_V))
        edge = [front[0], (CANOPY_END, SHOP_V), (CANOPY_END, PAVEMENT_V), (CANOPY_IN, PAVEMENT_V), (CANOPY_IN, FOURTH[3][1]), FOURTH[3]]
        yield block(Shape("pavement", s, ()), edge, "lpppll", SKIRT, Roof(paved, SILL), look=SILL)


# ================================================================ kerb canopies and stairs
def build_canopy(side):
    """One kerb canopy with the shopfront under it, as one shape."""
    shape = Shape("canopy", side)
    steps = [STEPS[0][0][2], STEPS[1][0][2], STEPS[1][0][1]]
    outline = [
        FOURTH[0], MAIN[6], MAIN[5], (CANOPY_END, MAIN[5][1]), (CANOPY_END, CANOPY_FRONT), (CANOPY_IN, CANOPY_FRONT), (CANOPY_IN, FOURTH[3][1]),
        FOURTH[3], FOURTH[2], *steps,
    ]  # fmt: skip
    outline = shifted(outline, [-FAR_LAP] * 3 + [0] * 3 + [-FAR_LAP] * 6)
    units = [Boxes([(u, KERB_UNIT_V, KERB_UNIT_TOP)], (METAL, GREY)) for u in KERB_UNITS]
    roof = Roof(CANOPY_TOP, rim=CANOPY_RIM, fall=FALL, reach=6.0, loose=[(46, 13), (62, 14), (76, 14.5), (62, 19)], raised=units)
    tops = cover(shape, outline, "lllprpllllll", roof)
    middle, inner = (SHOP_V + CANOPY_FRONT - RIM_WIDE) / 2, CANOPY_FRONT - RIM_WIDE
    level = [(SHOP_V, CANOPY_SOFFIT), (middle, CANOPY_SOFFIT + 0.1), (inner, CANOPY_SOFFIT), (CANOPY_FRONT, CANOPY_FOOT)]
    soffit = lambda u, v: float(np.interp(v, *zip(*level)))
    folds = [((20, v), (90, v)) for v in (middle, inner)]
    shop = ((20, SHOP_V), (90, SHOP_V))
    (end,), corner = crossings(outline[7], outline[8], [shop]), np.array([CANOPY_END, SHOP_V])
    cream = [Cell((MAIN[5][1] + 0.3, SHOP_V), (BURIED, CANOPY_SOFFIT), CREAM)]
    for i in range(len(outline)):
        a, b = outline[i], outline[(i + 1) % len(outline)]
        bottom = []
        for p in (a, *crossings(a, b, [*folds, shop]), b):
            heights = [SKIRT, soffit(*p)] if abs(p[1] - SHOP_V) < 1e-6 else [soffit(*p) if p[1] > SHOP_V else SKIRT]
            bottom += [(*p, e) for e in (heights if a[1] < b[1] else heights[::-1])]
        wall(shape, bottom, tops[i], EDGE, cream if i == 3 else ())
    shops, u = [], CANOPY_END - SHOP_BAY / 2
    while u - 3 * SHOP_BAY > end[0] + 0.5:
        shops.append(glazed((u - 3 * SHOP_BAY, u), (BURIED, SHOP_HEAD), "neutral", bays(3, SHOP_BAYS)))
        u -= 4 * SHOP_BAY
    foot, head = [(*p, SKIRT) for p in (corner, end)], [(*p, CANOPY_SOFFIT) for p in (corner, end)]
    wall(shape, foot, head, CREAM, shops, marks=((BURIED,), ()))
    fill(shape, [[end, corner, *outline[4:8]]], soffit, SOFFIT, up=False, folds=folds)
    fill(shape, [[*outline[:4], corner, end, *outline[8:]]], lambda u, v: SKIRT, GAP, up=False)
    return shape


def build_stairs(side):
    """The open stair from the street to the end block, its steps cut as geometry."""
    u0, u1 = STAIR_U[0] - LAP, STAIR_U[1]
    shape = Shape("stairs", side, level=GROUND + CLIMB * side * sum(STAIR_U) / 2)
    line = [(STAIR_BACK - LAP, STAIRS[0][1])]
    for start, foot, end in STAIRS[1:]:
        rise = line[-1][1] - foot
        count = max(round(rise / STEP_HIGH), 1)
        for k in range(count if rise > 0 else 0):
            v, e = start + k * (end - start) / count, line[-1][1]
            line += [(v, e), (v, e - rise / count)]
    line.append((STAIRS[-1][2], line[-1][1]))
    foot = [(line[0][0], SIDE_SKIRT), (line[-1][0], SIDE_SKIRT)]
    wall(shape, [(u1, *p) for p in foot], [(u1, *p) for p in line], CREAM)
    wall(shape, [(u0, *p) for p in foot[::-1]], [(u0, *p) for p in line[::-1]], CREAM)
    for (v, e), (far, low) in pairwise(line):
        if far - v > 1e-6:
            shape.lay([(u0, v, e), (u1, v, e), (u1, far, e), (u0, far, e)], CREAM, (0, 0, 1))
        else:
            wall(shape, [(u1, v, low), (u0, v, low)], [(u1, v, e), (u0, v, e)], CREAM)
    (back, high), (front, last) = line[0], line[-1]
    wall(shape, [(u0, back, SIDE_SKIRT), (u1, back, SIDE_SKIRT)], [(u0, back, high), (u1, back, high)], CREAM)
    wall(shape, [(u1, front, SIDE_SKIRT), (u0, front, SIDE_SKIRT)], [(u1, front, last), (u0, front, last)], CREAM)
    fill(shape, [rect((u0, u1), (back, front))], lambda u, v: SIDE_SKIRT, GAP, up=False)
    return shape


def build_street():
    yield from build_tier_floor()
    for s in (-1, 1):
        yield build_canopy(s)
        yield build_stairs(s)
        for u in KERB_COLUMNS:
            yield post("kerb column", (s * u, KERB_COLUMN_V), KERB_COLUMN, (SIDE_SKIRT, CANOPY_SOFFIT + 0.07), STEEL_POST, sides=24)


# ================================================================ pier, link and walkways
def pier_bays(long):
    return lit_bays(max(round(long / STRIPS["band"].bay), 1), PIER_LIT)


def build_pier():
    ridge = PIER_ROOF[1][0]
    deck = lambda u, v: float(np.interp(v, *zip(*PIER_ROOF)))
    folds = [((PIER[0][0] - 1, ridge), (PIER[1][0] + 1, ridge))]
    inside_of = lambda unit, screen: all(low < sum(reach) / 2 < high for reach, (low, high) in zip(unit, screen))
    bodies = {unit: Boxes([(*unit, PIER_SCREEN_TOP)], (METAL, GREY), (ridge,)) for unit in PIER_UNITS}
    raised = [body for unit, body in bodies.items() if not any(inside_of(unit, screen) for screen in PIER_SCREENS)]
    for screen in PIER_SCREENS:
        units = [body for unit, body in bodies.items() if inside_of(unit, screen)]
        raised.append(Screen(*screen, PIER_SCREEN_TOP, PIER_SCREEN_THICK, RIBS, folds, GREY, units))
    roof = Roof(deck, GREY, rim=PIER_RIM, wide=PIER_RIM_WIDE, folds=folds, raised=raised)
    band = lambda span, levels: glazed(span, levels, "band", pier_bays(abs(span[1] - span[0])))
    front = [band(span, UPPER_BAND) for span in UPPER_WINDOWS] + [band(span, GROUND_BAND) for span in GROUND_WINDOWS]
    front.append(glazed(PIER_DOOR, (BURIED, PIER_DOOR_TOP), "band", bays(1, (DARK_BAY,))))
    north, south = ([band(span, UPPER_BAND)] for span in BACK_WINDOWS)
    cells = {0: front, 1: [band((PIER[0][1], LINK_FRONT[0][1]), UPPER_BAND)], 2: south, 6: north}
    yield block(Shape("pier"), PIER, "r" * len(PIER), SKIRT, roof, look=PIER_WALL, cells=cells)
    for name, (u, v, top), sides in (("front box", FRONT_BOX, "pplp"), ("door box", DOOR_BOX, "plpp"), ("lean-to", LEAN_TO, "llpp")):
        yield block(Shape(name), rect(u, v), sides, SIDE_SKIRT, Roof(top, GREY), look=PIER_WALL)
    yield build_ramp()
    yield from build_north()


def build_ramp():
    """The closed ramp beside the waist. It bends where the darkening at its foot runs over its top."""
    (u0, u1), (e0, e1) = RAMP_U, RAMP_E
    slope = (e1 - e0) / (u1 - u0)
    bends = [u0 + (GROUND + CLIMB * u0 + z - e0) / (slope - CLIMB) for z in GROUND_ROWS]
    folds = [((u, -40), (u, 0)) for u in (*bends, u1) if u0 < u <= u1]
    top = lambda u, v: float(np.interp(u, RAMP_U, RAMP_E))
    return block(Shape("ramp"), rect((u0, PIER[3][0]), RAMP_V), "llpp", (SKIRT + SIDE_SKIRT) / 2, Roof(top, GREY, folds=folds), look=PIER_WALL)


def build_north():
    """The corridor at the pier's north end, in an L, on two posts."""
    (u0, u1), (v0, v1), (bend, end) = NORTH_U, NORTH_V, NORTH_LEG
    outline = [(u0, v0), (u1, v0), (u1, end), (bend, end), (bend, v1), (u0, v1)]
    top = lambda u, v: float(np.interp(u, (u0, bend), NORTH_TOP))
    folds = [((bend, v0 - 1), (bend, v1))]
    under = lambda u, v: top(u, v) - BOX_HIGH
    yield block(Shape("north corridor"), outline, "pllppp", under, Roof(top, GREY, folds=folds), look=PIER_WALL, under=Look("pier_wall", 0.8))
    wide, u = NORTH_POST
    for v in (v0 + 0.8, v1 - 0.8):
        yield post("north post", (u, v), wide, (SIDE_SKIRT, under(u, v)), STEEL_POST)


def station(u, v):
    """The place along the link's front edge that a point stands square behind, by its u."""
    return (u + v - LINK_LINE) / 2


def climbing(places, heights):
    return lambda u, v: float(np.interp(station(u, v), places, heights))


def build_link():
    """The slanting link. It climbs toward the main building and stands on piers over the open ground."""
    a, b = np.array(MAIN[0]), np.array(MAIN[1])
    front, back = np.array(LINK_FRONT), np.array(LINK_BACK)
    ends = [crossings(p, p + [40, 40], [(a - (b - a), b + (b - a))])[0] for p in (front[-1], back[0])]
    outline = [*front, *ends, *back]
    folds = [(front[1], back[1]), (front[2], back[1]), (front[3], back[0])]
    turn = lambda x, y: np.array(LINK_UNIT[0]) + SQUARE * np.array([x - y, x + y])
    (long, wide), deck = np.array(LINK_UNIT[1]) / 2, climbing(LINK_STATIONS, LINK_ROOF)
    unit = Raised([turn(x * long, y * wide) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], LINK_UNIT_TOP, (METAL, GREY))
    sill, head = (climbing(LINK_STATIONS[:2], heights) for heights in (LINK_SILL, LINK_HEAD))
    on_edge = lambda height: lambda u: height(u, u + LINK_LINE)
    window = {i: [glazed(None, (on_edge(sill), on_edge(head)), "band", pier_bays(math.dist(front[i], front[i + 1])))] for i in range(3)}
    under = climbing(LINK_STATIONS, LINK_UNDER)
    roof = Roof(deck, GREY, folds=folds, raised=[unit])
    yield block(Shape("link"), outline, "pppplpppl", under, roof, look=PIER_WALL, cells=window)
    inset = shifted(outline, [LINK_PIER_IN] * 4 + [0] + [LINK_PIER_IN] * 3 + [0])
    middle = (front[1] + back[1]) / 2
    floor = lambda u, v: GROUND + CLIMB * u + CROFT_FLOOR + FLOOR_RISE * (np.linalg.norm(middle - (u, v)) < 1e-3)
    yield block(Shape("link floor", grounds=()), inset, "pppplpppl", SKIRT, Roof(floor, GAP, loose=[middle]), look=GAP)
    for path in (inset[:5], inset[5:][::-1]):
        for at, turned in along(path, LINK_PIER_STEP / 2, LINK_PIER_STEP):
            yield post("link pier", at, LINK_PIER, (SIDE_SKIRT, under(*at)), PIER_WALL, sides=4, turn=turned)


def clipped(ring, corner, out):
    """The part of an outline outside a straight wall through a corner of the building, and a lap inside it."""
    out = normalised(np.asarray(out, float))
    depth = [(np.asarray(p) - corner) @ out + LAP for p in ring]
    kept = []
    for (p, dp), (q, dq) in pairwise([*zip(ring, depth), (ring[0], depth[0])]):
        if dp >= 0:
            kept.append(p)
        if dp * dq < 0:
            kept.append(p + dp / (dp - dq) * (q - p))
    return kept


def build_walkways():
    """The four fixed walkways, each cut off along the wall it leaves."""
    slant = MAIN[3][1] - MAIN[2][1], MAIN[2][0] - MAIN[3][0]
    walls = [
        [((HALL_SIDE, HALL_BACK), (0, -1)), ((HALL_SIDE, HALL_BACK), (1, 0))],
        [(MAIN[2], slant)],
        [((HALL_SIDE, HALL_BACK), (0, -1))],
        [(MAIN[1], (-slant[0], slant[1]))],
    ]
    for (start, end, (high, low)), cuts in zip(WALKWAYS, walls):
        start, end = np.array(start), np.array(end)
        long = np.linalg.norm(end - start)
        way = (end - start) / long
        across = WALK_WIDE / 2 * np.array([-way[1], way[0]])
        ring = [start - 4 * way - across, end - across, end + across, start - 4 * way + across]
        for corner, out in cuts:
            ring = clipped(ring, np.array(corner), out)
        top = lambda u, v, a=start, w=way, n=long, h=high, d=low - high: h + d * float((np.array([u, v]) - a) @ w) / n
        under = lambda u, v, t=top: t(u, v) - BOX_HIGH
        yield block(Shape("walkway"), ring, "p" * len(ring), under, Roof(top, GREY), look=PIER_WALL, under=Look("pier_wall", 0.8))
        at = end - WALK_POST_IN * way
        yield post("walkway post", at, WALK_POST, (SIDE_SKIRT, under(*at)), PIER_WALL)


# ================================================================ international arrivals building
def roof_rooms():
    """The rooms on the roof, the two open pens beside them and the tank in the southern one."""
    looks, (v0, v1), t = (CREAM, INTL_GREY), HIGH_ROOM_V, PEN_THICK
    for low, high, (p0, p1), outer in zip(LOW_ROOMS, HIGH_ROOMS, PENS, (0, 1)):
        end, front = ((p0, p0 + t), (p0 + t, p1)) if outer == 0 else ((p1 - t, p1), (p0, p1 - t))
        yield Boxes([low, (high, (v0, v1), HIGH_ROOM_TOP), (end, (v0, v1), PEN_TOP), (front, (v0, v0 + t), PEN_TOP)], looks)
    turns = 2 * np.pi * np.arange(20) / 20
    ring = [(TANK[0] + TANK_WIDE / 2 * math.cos(a), TANK[1] + TANK_WIDE / 2 * math.sin(a)) for a in turns]
    yield Raised(ring, TANK_TOP, (METAL, GREY), smooth=True)


def build_international():
    (u0, u1), (v0, v1) = HALL_N
    (s0, s1), (w0, w1) = HALL_S
    seam = v1 - PARAPET_WIDE
    outline = [(u0, v0), (s0, v0), (s0, w0), (s1, w0), (s1, w1), (u1, w1), (u1, seam), (u0, seam)]
    glass = glazed(GLASS_WALL, GLASS_WALL_E, "hall", lit_bays(GLASS_BAYS, HALL_LIT), depth=GLASS_IN, reveal=CREAM, risen=SILL_RISEN)
    office = lambda span, levels: glazed(span, levels, "neutral", bays(round((span[1] - span[0]) / STRIPS["neutral"].bay), (OFFICE_BAY,)))
    low = bays(round((LOW_PANES[1] - LOW_PANES[0]) / STRIPS["pale"].bay), range(BAYS_ACROSS))
    back = bays(round((BACK_WINDOW[1] - BACK_WINDOW[0]) / STRIPS["band"].bay), (DARK_BAY,))
    shaded = Cell(SHADE, (BURIED, LOW_PANES_E[0]), Look("wall_cream", SHADED))
    cells = {
        0: [office(UPPER_WINDOW, UPPER_WINDOW_E)],
        2: [glass, shaded, glazed(LOW_PANES, LOW_PANES_E, "pale", low, GREEN)],  # pale in the film, unlike the glass over them
        4: [glazed(BACK_WINDOW, BACK_WINDOW_E, "band", back)],
    }
    rim = lambda u, v: INTL_RIM_SOUTH if v < v0 - 1 or u > u1 + 1 else INTL_RIM
    loose = [(125, -2.2), (143, -2.2), (125, 4), (160, 4), *((u, -12.8) for u in (151, 165, 180, 195, 210, 225)), (200, -7.7), (225, -7.7)]
    roof = Roof(INTL_DECK, INTL_GREY, rim=rim, fall=FALL, reach=REACH, loose=loose, raised=[*roof_rooms()])
    yield block(Shape("international hall"), outline, "rrrrrrlr", SKIRT, roof, look=CREAM, looks=dict.fromkeys((4, 5, 7), CREAM_PANELS), cells=cells)
    louvre = {2: [Cell(LOUVRE, LOUVRE_E, GAP)]}
    yield block(Shape("street parapet"), rect((u0, u1), (seam, v1)), "pppp", SKIRT, Roof(PARAPET, INTL_GREY), look=CREAM_PANELS, cells=louvre)
    yield from build_corridor(office)
    yield from build_bulge()
    yield from build_sheds()
    for u, end in zip(STUBS, (STUB_V[1] + GLASS_IN, STUB_V[1])):
        roof = Roof(STUB_DECK, GREY, rim=STUB_RIM, fall=0.05, reach=1.0)
        yield block(Shape("gate stub"), rect(u, (STUB_V[0], end)), "rrlr", STUB_UNDER, roof, look=CREAM, under=Look("wall_cream", 0.8))
        yield post("stub post", (sum(u) / 2, STUB_V[0] + STUB_POST_IN), STUB_POST, (SIDE_SKIRT, STUB_UNDER), STEEL_POST)
    # The southern stub meets the wall beside the glass, so a collar fills the glass's reveal behind it.
    collar = rect((STUBS[1][0] + LAP, GLASS_WALL[1]), (STUB_V[1], STUB_V[1] + GLASS_IN))
    yield block(Shape("stub collar"), collar, "lllp", STUB_UNDER + LAP, Roof(STUB_RIM - LAP, GREY), look=CREAM)


def build_corridor(office):
    """The corridor to the main hall: open beneath as far as the hall, closed beyond."""
    (v0, v1), hall, end = CORRIDOR_V, HALL_N[0][0], HALL_S[0][0]
    a, b = np.array(MAIN[2]), np.array(MAIN[3])
    on_wall = lambda v: (a[0] + (v - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), v)
    outline = [on_wall(v0), (end, v0), (end, v1), (hall, v1), (hall, CORRIDOR_BACK), on_wall(CORRIDOR_BACK)]
    window = {0: [office(CORRIDOR_WINDOW, CORRIDOR_WINDOW_E)]}
    roof = Roof(CORRIDOR_DECK, INTL_GREY, rim=CORRIDOR_RIM, fall=FALL, reach=1.7, loose=[(99, -8.9), (110, -8.9), (140, -8.9)])
    yield block(Shape("corridor"), outline, "rlllrl", CORRIDOR_UNDER, roof, look=CREAM, cells=window, under=Look("wall_cream", 0.8))
    yield block(Shape("corridor base"), rect((hall, end), (v0 + 0.05, v1)), "pllp", SKIRT, Roof(CORRIDOR_UNDER + 0.05, GAP), look=CREAM)
    u, v, (low, high) = HUNG_BOX
    yield block(Shape("hung box"), rect(u, v), "plpp", low, Roof(high, WHITE), look=CREAM)
    for u in CORRIDOR_PIERS:
        for v in (v0 + 0.7, CORRIDOR_BACK - 0.7):
            if u < on_wall(v)[0]:
                continue  # there the main hall already stands
            yield post("corridor pier", (u, v), CORRIDOR_PIER, (SIDE_SKIRT, CORRIDOR_UNDER), CREAM, sides=4)
    front, back = v0 + 0.1, CORRIDOR_BACK - 0.1
    floor = lambda u, v: GROUND + CLIMB * u + CROFT_FLOOR + FLOOR_RISE * (v - front) / (back - front)
    ring = [on_wall(front), (hall, front), (hall, back), on_wall(back)]
    yield block(Shape("corridor floor", grounds=()), ring, "plpl", SKIRT, Roof(floor, GAP), look=GAP)


def build_bulge():
    """The street front's flat curve of glass, and the canopy before its entrance."""
    (u0, _), (u1, _), v = BULGE[0], BULGE[-1], HALL_N[1][1]
    outline = [(u0, v), (u1, v), *BULGE[::-1]]
    cells = {}
    for i in range(1, len(outline)):
        a, b = outline[i], outline[(i + 1) % len(outline)]
        cells[i] = [
            glazed(None, BULGE_GLASS, "street", bays(max(round(math.dist(a, b) / STRIPS["street"].bay), 1), range(BAYS_ACROSS)), GREEN),
            Cell(None, (BULGE_GAP, BULGE_GLASS[0]), GAP), Cell(None, (BULGE_GLASS[1], BULGE_RIM), METAL),
        ]  # fmt: skip
        span = max(min(a[0], b[0]), ENTRANCE[0]), min(max(a[0], b[0]), ENTRANCE[1])
        if span[1] - span[0] > 0.01:
            cells[i].append(glazed(span, (BURIED, ENTRANCE_HEAD), "neutral", bays(max(round((span[1] - span[0]) / 3), 1), SHOP_BAYS)))
    roof = Roof(BULGE_DECK, INTL_GREY, rim=BULGE_RIM, fall=FALL, reach=2.2, loose=[(123, 12.7), (143, 13.6), (163, 13.8), (185, 13.3)])
    outs = [normalised(np.array([b[1] - a[1], a[0] - b[0], 0.0])) for a, b in pairwise(outline[2:])]
    ways = [normalised(a + b) for a, b in pairwise([outs[0], *outs, outs[-1]])]
    turned = {i + 2: pair for i, pair in enumerate(pairwise(ways))}
    yield block(Shape("street front"), outline, "l" + "r" * (len(outline) - 1), SKIRT, roof, look=GREY_PANELS, cells=cells, turned=turned)
    c0, c1 = STREET_CANOPY_U
    line = lambda u: (u, float(np.interp(u, *zip(*BULGE))))
    back = [line(c0), *(p for p in BULGE if c0 < p[0] < c1), line(c1)]
    ring = [*back, (c1, STREET_CANOPY_V), (c0, STREET_CANOPY_V)]
    low = STREET_CANOPY_TOP - STREET_CANOPY_THICK
    sides = "l" * (len(back) - 1) + "ppp"
    yield block(Shape("street canopy"), ring, sides, low, Roof(STREET_CANOPY_TOP, WHITE), look=EDGE, under=SOFFIT)
    near, end = STREET_PAVEMENT_V
    paved = lambda u, v: GROUND + CLIMB * u + PAVEMENT + PAVEMENT_FALL * (0.5 - (v - near) / (end - near))
    ring = [*back, (c1, end), (c0, end)]
    yield block(Shape("street pavement", grounds=()), ring, sides, (SKIRT + SIDE_SKIRT) / 2, Roof(paved, SILL), look=SILL)
    for u in STREET_POSTS:
        yield post("street post", (u, STREET_POST_V), STREET_POST, (SIDE_SKIRT, low), STEEL_POST, sides=20)


def build_sheds():
    """The low sheds on the apron: dark and open under a white edge, with a low kick. The fourth passes under the third."""
    end, wall_v = HALL_S[0][0], HALL_S[1][0]
    leaning = lambda u, v: float(np.interp(v, (-25.1, -11.5), (16.10, 16.50)))
    sheds = [
        ([(103.8, -17.4), (119.2, -17.4), (119.2, -11.5), (103.8, -11.5)], "pllp", 16.50, (104.42, 118.58)),
        (
            [(119.2, -25.1), (146.4, -25.1), (146.4, wall_v - 0.025), (end, wall_v - 0.025), (end, -11.5), (119.2, -11.5)],
            "ppl" + "llp",
            leaning,
            (119.82, 145.78),
        ),
        (rect((146.4, 165.4), (-22.1, wall_v)), "ppll", 16.50, (147.0, 151.7)),
        ([(152.3, -25.2), (170.0, -25.2), (170.0, wall_v), (165.4, wall_v), (165.4, -22.1), (152.3, -22.1)], "ppl" + "llp", 15.65, (152.92, 169.38)),
    ]
    kick = lambda u: GROUND + CLIMB * u + SHED_KICK
    for outline, sides, top, span in sheds:
        head = (top(*outline[0]) if callable(top) else top) - SHED_EDGE
        opening = {0: [Cell(span, (kick, head), GAP, depth=SHED_DEEP, rise=0.05)]}
        foot = SKIRT if top is leaning else SIDE_SKIRT
        yield block(Shape("shed"), outline, sides, foot, Roof(top, WHITE), look=CREAM, cells=opening)


# ================================================================ putting it together
def bar(size, places, wide, soft=1.2):
    """How much of upright or level bars covers each pixel along one side of a picture that wraps there. All in pixels."""
    return np.max([textures.line(size, p, max(wide / 2 - soft / 2, 0), soft) for p in places], axis=0)


def draw_strip(strip):
    """Four bays of one kind of glass: colour, darker at the foot, and light at night, which leaves the bars dark."""
    wide, up = GLASS_SHEET // BAYS_ACROSS, (np.arange(strip.pixels) + 0.5) / strip.pixels
    foot, head = (rgb(c) for c in strip.paint)
    face = (foot + (head - foot) * up[:, None])[:, None, :] * np.ones((1, GLASS_SHEET, 1))
    fall = np.ones_like(up) if strip.even else (0.65 + 0.35 * up) / 0.825
    level = fall[:, None] * np.repeat(strip.lit, wide)[None, :]
    frame = np.zeros((strip.pixels, GLASS_SHEET))
    if strip.panes:
        count = BAYS_ACROSS * strip.panes
        frame += bar(GLASS_SHEET, [GLASS_SHEET * k / count for k in range(count)], BAR_WIDE * wide / strip.bay)[None, :]
    if strip.levels:
        scale = strip.pixels / strip.high
        distance = np.min([np.abs(up * strip.pixels - z * scale) for z in strip.levels], axis=0)
        frame = np.maximum(frame, np.clip(BAR_WIDE * scale / 2 + 0.5 - distance, 0, 1)[:, None])
    light = level[..., None] * strip.light * (1 if strip.even else 1 - frame[..., None])
    return textures.blend(face, rgb(strip.bars), frame), light


def draw_glass():
    """The glass sheet: colour, and light at night at half the size. Each gutter carries on its strip's edge."""
    colour, glow, low = np.zeros((GLASS_SHEET, GLASS_SHEET, 3)), np.zeros((GLASS_SHEET, GLASS_SHEET, 3)), 0
    for strip in STRIPS.values():
        rows, pad = slice(low, low + strip.pixels + GUTTER), ((GUTTER // 2, GUTTER // 2), (0, 0), (0, 0))
        colour[rows], glow[rows] = (np.pad(picture, pad, mode="edge") for picture in draw_strip(strip))
        low += strip.pixels + GUTTER
    return colour, to_srgb((glow[0::2, 0::2] + glow[1::2, 0::2] + glow[0::2, 1::2] + glow[1::2, 1::2]) / 4)


def draw_course():
    """One course of the red cladding, from the foot of a dark strip to the top edge of the panel over it. A pale line runs along
    the top of the strip and along the top of the panel, so that every tier ends in one."""
    wide, high = COURSE_PIXELS
    face = textures.blank(wide, high, rgb(PAINT["red_panel"][0]))
    count = round(COURSE_LONG / COURSE_PANEL)
    for k in range(count):
        face[:, wide * k // count : wide * (k + 1) // count] *= 1 - 0.02 * k
    joints = bar(wide, [wide * k / count for k in range(count)], JOINT_WIDE * wide / COURSE_LONG)
    face = textures.blend(face, face.mean((0, 1)) * JOINT_TONE, np.tile(joints, (high, 1)))
    e = (np.arange(high) + 0.5) / high * COURSE
    cover = lambda a, b: np.clip(np.minimum(e - a, b - e) * high / COURSE + 0.5, 0, 1)[:, None] * np.ones((1, wide))
    face = textures.blend(face, rgb(STRIP_LINE), np.maximum(cover(COURSE_STRIP - COURSE_LINE, COURSE_STRIP), cover(COURSE - COURSE_LINE, COURSE)))
    return textures.blend(face, rgb(STRIP_DARK), cover(0, COURSE_STRIP - COURSE_LINE))


def draw_panels():
    """The panel tile in greys, which each material's own colour multiplies. Its first panel is pure white."""
    (wide, high), (across, up) = PANEL_PIXELS, PANEL_TILE
    face = np.ones((high, wide, 3))
    for i, j in np.ndindex(across, up):
        face[high * j // up : high * (j + 1) // up, wide * i // across : wide * (i + 1) // across] *= 1 - 0.006 * rng.random() * (i + j > 0)
    upright = bar(wide, [wide * k / across for k in range(across)], JOINT_WIDE * wide / across / PANEL[0])
    level = bar(high, [high * k / up for k in range(up)], JOINT_WIDE * high / up / PANEL[1])
    return textures.blend(face, np.full(3, JOINT_TONE), np.maximum(upright[None, :], level[:, None]))


def draw_trim():
    """The trim sheet, in greys like the panel tile, and its light: the floodlit wall, the ribs and the lit soffit."""
    size, wall_light = TRIM_PIXELS, to_linear(rgb(PAINT["pier_wall"][0]))
    face, glow, scale = np.ones((size, size, 3)), np.zeros((size, size, 3)), size / TRIM_LONG
    rows = lambda name: slice(round(trim_v(name, 0) * size) - TRIM_GUTTER // 2, round(trim_v(name, 1) * size) + TRIM_GUTTER // 2)
    up = lambda name: np.clip(((np.arange(size)[rows(name)] + 0.5) / size - trim_v(name, 0)) / (trim_v(name, 1) - trim_v(name, 0)), 0, 1)
    ribs = 0.5 - 0.5 * np.cos(2 * np.pi * (np.arange(size) + 0.5) / scale / RIB)
    face[rows("ribs")] *= 1 - (1 - RIB_TONE) * np.clip(1.6 * ribs - 0.6, 0, 1)[None, :, None]
    posts = bar(size, [size * k * POST_STEP / TRIM_LONG for k in range(round(TRIM_LONG / POST_STEP))], POST_WIDE * scale)
    high = SCREEN_E[1] - SCREEN_E[0]
    rails = [np.abs(up("posts") * high - (k + 0.5) * high / RAILS) for k in range(RAILS)]
    rail = np.clip((POST_WIDE / 2 - np.min(rails, axis=0)) * TRIM["posts"] / high + 0.5, 0, 1)
    face[rows("posts")] *= 1 - (1 - POST_TONE) * np.maximum(posts[None, :], rail[:, None])[..., None]
    glow[rows("wall")] = (FLOOD_LOW + (FLOOD_TOP - FLOOD_LOW) * up("wall"))[:, None, None] * wall_light
    glow[rows("ribs")], glow[rows("lit")] = FLOOD_TOP * wall_light, CANOPY_LIGHT * NEUTRAL
    return face, to_srgb(glow)


def make_materials():
    glass, glass_light = (textures.image(name, drawn) for name, drawn in zip(("glass_colour", "glass_light"), draw_glass()))
    trim, trim_light = (textures.image(name, drawn) for name, drawn in zip(("trim_colour", "trim_light"), draw_trim()))
    course, panels = textures.image("red_course", draw_course()), textures.image("panels", draw_panels())
    clear = {"base": glass, "glow_image": glass_light, "reflection": GLASS_FACTOR, "tint": (PAINT["dark_glass"][2] / GLASS_FACTOR,) * 3}
    pictures = {
        **dict.fromkeys(("dark_glass", "green_glass"), clear),
        **{name: {"base": panels} for name in ("wall_cream", "metal", "grey_panel")},
        "red_panel": {"colour": "#FFFFFF", "base": course}, "tan_screen": {"base": trim}, "canopy_under": {"glow_image": trim_light},
        "pier_wall": {"base": trim, "glow_image": trim_light},
    }  # fmt: skip
    made = {}
    for name, (colour, rough, shine) in PAINT.items():
        made[name] = textures.material(name, **{"colour": colour, "roughness": rough, "reflection": shine, **pictures.get(name, {})})
    return made


def shapes():
    yield build_front_hall()
    yield from build_croft()
    yield from build_hall_plant()
    yield from build_main()
    yield from build_tiers()
    yield from build_street()
    yield from build_pier()
    yield from build_link()
    yield from build_walkways()
    yield from build_international()


def build():
    solids, totals = [], {}
    for shape in shapes():
        solids.append(placed(shape))
        totals[shape.name] = totals.get(shape.name, 0) + len(shape.triangles)
    for name, count in totals.items():
        print("PART", name, count, "triangles")
    return to_object("ksjc_terminal_a", solids, make_materials())


# ================================================================ measuring
LEVELS_LEFT = (  # material, and between which heights over the model's zero
    ("dark_gap", 1.0, 2.3),  # the link's underside where a pier stands under it
    ("wall_cream", 3.0, 3.3),  # the undersides of the corridor and of the gate stubs over their posts
)
JOINT_U, JOINT_LINK = 230.20, 230.00
JOINT_RISE = 13.70 - ORIGIN[2]  # Terminal B's zero lies at elevation 13.70


class Site:
    """Asks the finished model questions in the brief's own frame."""

    def __init__(self, model):
        self.probe = measure.Probe(model)

    def ray(self, start, way, reach=1000.0):
        """The place (u, v, e) and the material of the first face met."""
        hit = self.probe.hit(np.array(start, float) - ORIGIN, way, reach)
        return (hit[0] + ORIGIN, hit[1]) if hit else (np.full(3, math.nan), None)

    def down(self, u, v, start=60.0):
        return self.ray((u, v, start), (0, 0, -1))

    def ahead(self, u, e, v=-200.0, reach=1000.0):
        return self.ray((u, v, e), (0, 1, 0), reach)


def loose_pieces(model):
    """The closed shapes that touch no other: the middle of each, in u, v and e."""
    parts = [model.corners[part["triangles"]] for part in measure.shells(model)]
    trees = [BVHTree.FromPolygons(p.reshape(-1, 3).tolist(), np.arange(3 * len(p)).reshape(-1, 3).tolist()) for p in parts]
    low, high = np.array([p.min((0, 1)) for p in parts]), np.array([p.max((0, 1)) for p in parts])
    found = []
    for i, tree in enumerate(trees):
        near = np.flatnonzero(((low <= high[i] + 0.001) & (high >= low[i] - 0.001)).all(1))
        if not any(j != i and tree.overlap(trees[j]) for j in near):
            found.append(((low[i] + high[i]) / 2 + ORIGIN).round(1).tolist())
    return found


def runs(places, holds):
    """The stretches of a row of places where something holds: their first and last place."""
    found, start, before = [], None, None
    for place in places:
        if holds(place):
            start = place if start is None else start
            before = place
        elif start is not None:
            found.append((start, before))
            start = None
    return found + ([(start, before)] if start is not None else [])


def faces(model, material, chosen):
    """The connected groups of a material's faces that pass a test on their corners (u, v, e) and normal: the middle of each."""
    p = model.corners + ORIGIN
    unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    mine = [t for t in np.flatnonzero(model.material == model.material_named(material)) if chosen(p[t], unit[t])]
    groups = []
    for t in mine:
        keys = {tuple(np.round(c, 2)) for c in p[t]}
        near = [g for g in groups if g[0] & keys]
        groups = [g for g in groups if not g[0] & keys]
        groups.append((keys.union(*(g[0] for g in near)), [t, *(x for g in near for x in g[1])]))
    return [p[g[1]].reshape(-1, 3).mean(0) for g in groups]


def measure_terminal(path, out):
    model, report = glb.Glb(path), measure.Report()
    measure.standard(report, model, triangles=150000, side=1024)
    corners = model.corners.reshape(-1, 3) + ORIGIN
    for axis, name, low, high in ((0, "u", -309.0, 230.2), (1, "v", -45.1, 52.6), (2, "e", 5.8, 28.7)):
        report.near(f"gate 3, extent: least {name}, m", corners[:, axis].min(), low, 0.10)
        report.near(f"gate 3, extent: most {name}, m", corners[:, axis].max(), high, 0.10)
    loose = loose_pieces(model)
    report.near(f"pieces that touch no other{': ' if loose else ''}{loose or ''}", len(loose), 0, 0)
    site = Site(model)
    measure_roofs(report, site)
    measure_front(report, site)
    measure_link(report, site)
    measure_counts(report, model, site)
    measure_joint(report, model, site)
    measure_courses(report, model, site)
    measure_tier_edges(report, model, site)
    measure_upright(report, site)
    measure_hall_glow(report, model, site)
    measure_night(report, model)
    measure_manifest(report, out.parent, path)
    measure.hidden_levels(report, model, LEVELS_LEFT, spacing=1.0)
    report.write(out)
    return report


def measure_roofs(report, site):
    for gate, places, near in (
        (4, ((0, -34, 22.00), (0, -13, 21.95), (0, 0, 24.80), (0, 18, 24.80), (0, 27, 23.50), (0, 31.5, 22.05), (0, 40, 20.60)), 0.10),
        (6, ((64, 0, 20.65), (60, 15, 16.70), (89, 9, 16.50), (89, 13, 14.85)), 0.10),
        (6, ((-89, 17, 12.6),), 0.15),
        (7, ((-230, -40, 19.67), (-230, -27, 20.20), (-255, -20, 19.90)), 0.10),
        (7, ((-277.93, -27, 22.0), (-247.43, -32, 22.0), (-223.03, -32, 22.0), (-168.23, -32, 22.0), (-157.63, -25, 22.0)), 0.10),
        (9, ((150, 0, 25.45), (200, -10, 25.45), (120, -9, 21.10), (150, 14, 21.12), (170, 20, 16.65), (130, -20, 16.25)), 0.10),
    ):
        for u, v, e in places:
            report.near(f"gate {gate}, roof at u {u:g}, v {v:g}", site.down(u, v)[0][2], e, near)
    decks = [site.down(u, -12)[0][2] for u in (-70, 70)]
    report.near("gate 5, level: main deck at u 70 over u -70, m", decks[1] - decks[0], 0, 0.02)


def measure_front(report, site):
    for e, v, wanted in ((21.5, -37.6, "metal"), (19.3, -36.9, "green_glass"), (18.6, -37.3, "dark_glass"), (16.5, -36.1, "dark_glass"),
                         (15.5, -38.6, "grey_panel")):  # fmt: skip
        at, name = site.ahead(10, e)
        report.near(f"gate 10, the wedge at e {e}: {name}, wanted {wanted}, v", at[1] if name == wanted else math.nan, v, 0.10)
    for u, v, wanted in ((0, -32.5, "tan_screen"), (42, -4.8, "red_panel")):
        at, name = site.ahead(u, 24.0)
        report.near(f"gate 12, level ray at u {u}, e 24: {name}, wanted {wanted}, v", at[1] if name == wanted else math.nan, v, 0.10)


def measure_link(report, site):
    for u, v, roof, under in ((-118, -31, 19.65, 13.80), (-98, -14, 20.65, 15.00)):
        report.near(f"gate 8, the link's roof at u {u}, v {v}", site.down(u, v)[0][2], roof, 0.10)
        report.near(f"gate 8, the link's underside at u {u}, v {v}", site.ray((u, v, 12.6), (0, 0, 1))[0][2], under, 0.10)


def measure_counts(report, model, site):
    screens = runs(np.arange(-291, -125, 0.05), lambda u: site.ahead(u, 21.5, -60, 60)[1] == "pier_wall")
    report.near("gate 13, pier screens", len(screens), 5, 0)
    tops = faces(model, "roof_grey", lambda p, n: n[2] > 0.99 and p[0, 0] < -125 and np.abs(p[:, 2] - 22.0).max() < 0.02)
    within = [m for m in tops if any(u[0] < m[0] < u[1] and v[0] < m[1] < v[1] for u, v in PIER_SCREENS)]
    report.near("gate 13, units inside the screens", len(within), 16, 0)
    report.near("gate 13, units on the pier", len(tops), 17, 0)
    roof = lambda low, high: lambda u: (lambda s: s[1] == "roof_grey" and low < s[0][2] < high)(site.down(u, -25))
    report.near("gate 13, walkways", len(runs(np.arange(-124, 150, 0.1), roof(18, 19.3))), 4, 0)
    report.near("gate 13, gate stubs", len(runs(np.arange(160, 232, 0.1), roof(19.9, 20.4))), 2, 0)
    steps = [round(site.down(0.05, v)[0][2], 1) for v in np.arange(20, 50, 0.1)]
    decks = [e for e in (24.80, 23.50, 22.05, 20.60) if any(abs(e - s) < 0.13 for s in steps)]
    report.near("gate 13, tiers", len(decks), 4, 0)
    lights = faces(model, "dark_glass", lambda p, n: n[2] > 0.3 and p[:, 2].min() > 21.7 and p[:, 2].max() < 22.7)
    report.near("gate 13, skylights", len(lights), 6, 0)
    deep, head = STUB_V[1] + GLASS_IN, 23.90
    panes = [p for p in (model.corners + ORIGIN)[model.material == model.material_named("dark_glass")] if np.abs(p[:, 1] - deep).max() < 0.01]
    heads = {round(p[:, 0].min(), 1) for p in panes if (np.abs(p[:, 2] - head) < 0.01).sum() == 2}  # one face of each bay has its head
    report.near("gate 13, bays in the glass wall", len(heads), 27, 0)


def measure_courses(report, model, site):
    """Where the dark strips of the red cladding begin on the fourth tier, read from its colours down the wall."""
    look, red = measure.Look(model), []
    places = np.arange(20.60, 15.25, -0.005)
    for e in places:
        hit = site.probe.hit(np.array((20.0, 45.0, e)) - ORIGIN, (0, -1, 0))
        colour = look.base(hit)
        red.append(hit[1] == "red_panel" and colour[0] > 1.25 * colour[2])
    starts = [places[i] for i in range(1, len(red)) if red[i - 1] and not red[i]]
    report.near("gate 14, dark strips on the fourth tier", len(starts), 3, 0)
    for found, wanted in zip(starts, (19.60, 18.15, 16.70)):
        report.near(f"gate 14, a dark strip starts at {wanted}", found, wanted, 0.03)


def measure_tier_edges(report, model, site):
    """How much lighter the line along the top edge of every red step is than the panel under it, seen from the street."""
    look = measure.Look(model)
    for name, u, top in (("top tier", 6, 25.0), ("second tier", 6, 23.55), ("third tier", 6, 22.10), ("fourth tier", 20, 20.65),
                         ("side step", 49, 23.50), ("upper street step", 31.5, 19.20), ("lower street step", 34.5, 17.85)):  # fmt: skip
        for side in (-1, 1):
            hits = [site.probe.hit(np.array((side * u, 45.0, e)) - ORIGIN, (0, -1, 0)) for e in (top - 0.04, top - 0.55)]
            line, panel = (measure.lightness(look.base(hit)) if hit[1] == "red_panel" else math.nan for hit in hits)
            report.at_least(f"gate 14, {name} at u {side * u}: L* of its top edge over the panel under it", line - panel, 20)


def measure_upright(report, site):
    """Where the pale upright beside the front hall begins and ends, read along the wall over the walkways' roofs."""
    for side in (-1, 1):
        found = runs(np.arange(59.205, 63, 0.01), lambda u, s=side: site.ahead(s * u, 20.0, -19.0, 3)[1] == "metal") or [(math.nan, math.nan)]
        report.near(f"the upright begins at the front hall's side, u {side * 59.2:g}", found[0][0], 59.2, 0.02)
        report.near(f"the upright ends at u {side * 61.3:g}", found[0][1], 61.3, 0.02)


def measure_hall_glow(report, model, site):
    """The weakest light of any bay of the international glass wall, between its bars and over the gate stubs."""
    look, (start, end), count = measure.Look(model), (146.9, 229.0), 27
    hits = [site.probe.hit(np.array((start + (k + 0.5) * (end - start) / count, -17.35, 22.65)) - ORIGIN, (0, 1, 0), 0.5) for k in range(count)]
    levels = [look.glow(hit).max() if hit and hit[1] == "dark_glass" else math.nan for hit in hits]
    report.at_least("gate 15, the glass wall: glow of its weakest bay", float(np.min(levels)), 0.30)


def measure_night(report, model):
    """Which materials glow, how much the floodlit wall does, and what the glass reflects."""
    named = {made["name"]: made for made in model.materials}
    for name in ("wall_cream", "red_panel", "tan_screen", "roof_white", "roof_grey", "metal", "grey_panel", "dark_gap"):
        lit = max(named[name].get("emissiveFactor", (0, 0, 0))) + ("emissiveTexture" in named[name])
        report.near(f"gate 15, {name}: glow", lit, 0, 0)
    look, inner = measure.Look(model), np.array([(1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4), (18, 1, 1), (1, 18, 1), (1, 1, 18)], float)
    brightest = {}
    for name in ("pier_wall", "canopy_under", "dark_glass", "green_glass"):
        spots = [(w @ model.corners[t] / w.sum(), name, t) for t in np.flatnonzero(model.material == model.material_named(name)) for w in inner]
        brightest[name] = np.max([look.glow(spot) for spot in spots], axis=0).max()
    report.at_most("gate 15, pier_wall: brightest channel", brightest["pier_wall"], 0.075)
    for name, least in (("pier_wall", 0.065), ("canopy_under", 0.55), ("dark_glass", 0.60), ("green_glass", 0.40)):
        report.at_least(f"gate 15, {name}: brightest channel", brightest[name], least)
    for name in ("dark_glass", "green_glass"):
        shine = named[name].get("extensions", {}).get("KHR_materials_specular", {})
        found = shine.get("specularFactor", 1) * min(shine.get("specularColorFactor", [1, 1, 1]))
        report.near(f"gate 15, {name}: reflection strength", found, 2.3, 0.01)


def neighbour(folder):
    """Terminal B's model as it stands in the mod folder, and what takes its points into this model's axes."""
    entries = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))["models"]
    entry = next(m for m in entries if m["id"] == "terminal-b")
    here, there = ENTRY["position"], entry["position"]
    if there["rotation"] != AXIS:
        raise ValueError("Terminal B's model no longer runs along this one: turn its points as well")
    lat, flat = math.radians(here["lat"]), 0.00669438
    curve = 1 - flat * math.sin(lat) ** 2
    north = math.radians(there["lat"] - here["lat"]) * 6378137 * (1 - flat) / curve**1.5
    east = math.radians(there["lon"] - here["lon"]) * 6378137 / math.sqrt(curve) * math.cos(lat)
    a = math.radians(AXIS)
    shift = east * math.sin(a) + north * math.cos(a), north * math.sin(a) - east * math.cos(a), JOINT_RISE
    return folder / entry["modelFile"], np.array(shift)


def measure_joint(report, model, site):
    path, shift = neighbour(REPO / "scenery" / "KSJC")
    other = glb.Glb(path).corners + shift
    report.near("gate 11, Terminal B's least u", (other[:, :, 0].min() + ORIGIN[0]), JOINT_LINK, 0.06)
    mine = model.corners
    near = lambda p, q: p[((p.max(1) > q.min((0, 1)) - 0.06) & (p.min(1) < q.max((0, 1)) + 0.06)).all(1)]
    ours, theirs = near(mine, other), near(other, mine)
    report.near("gate 11, faces within 0.05 m of a parallel face of Terminal B", parallel(theirs, ours) + parallel(ours, theirs), 0, 0)
    for v in (-17.0, -10.0, -3.5):
        for e in (23.0, 26.0):
            at, name = site.ray((240, v, e), (-1, 0, 0))
            report.near(f"gate 11, this wall from the south at v {v}, e {e}: {name}, u", at[0], JOINT_U, 0.02)
    for u in (230.1, 229.9):
        for e in (13, 17, 22):
            at, name = site.ahead(u, e, -25)
            report.near(f"gate 11, this wall from the front at u {u}, e {e}: {name}, v", at[1], -17.4, 0.02)


def parallel(some, others, gap=0.05):
    """How many of some triangles have a point within a gap of a parallel one of the others."""
    if not len(some) or not len(others):
        return 0
    tree = BVHTree.FromPolygons(others.reshape(-1, 3).tolist(), np.arange(3 * len(others)).reshape(-1, 3).tolist())
    count = 0
    for p in some:
        unit = Vector(normalised(np.cross(p[1] - p[0], p[2] - p[0])))
        steps = [(a, b) for a in np.linspace(0, 1, 9) for b in np.linspace(0, 1, 9) if a + b <= 1]
        found = (tree.find_nearest(Vector(p[0] + a * (p[1] - p[0]) + b * (p[2] - p[0])), gap) for a, b in steps)
        count += any(normal is not None and abs(normal.dot(unit)) > 0.999 for _, normal, _, _ in found)
    return count


def measure_manifest(report, out, path):
    """Installs the model into a copy of the mod folder and compares the two manifests."""
    here, draft = REPO / "scenery" / "KSJC", out / "draft" / "KSJC"
    shutil.copytree(here, draft, dirs_exist_ok=True)
    manifest.install(draft, "KSJC", path, ENTRY, version=VERSION)
    before, after = (json.loads((folder / "manifest.json").read_text(encoding="utf-8")) for folder in (here, draft))
    lost = [m["id"] for m in before["models"] if m["id"] != "terminal-a" and m not in after["models"]]
    report.near(f"gate 16, entries of the other models lost or changed {lost}", len(lost), 0, 0)
    report.near("gate 16, entries of this model", sum(m["id"] == "terminal-a" for m in after["models"]), 1, 0)
    kept = after["version"] == before["version"] == MANIFEST_VERSION and after["cameraPosition"] == before["cameraPosition"]
    report.near(f"gate 16, version {after['version']} and the camera's place kept", int(kept), 1, 0)


# ================================================================ stills
def sun(bearing, high):
    return views.turn_of(bearing, AXIS), high


NOON, AFTERNOON, MORNING = sun(180, 55), sun(235, 40), sun(100, 35)
SIZE = (1920, 1080)


def eye(u, v, e):
    return tuple(np.array([u, v, e], float) - ORIGIN)


def look(start, target, light=AFTERNOON, view=60):
    return {"eye": eye(*start), "target": eye(*target), "view": view, "size": SIZE, "light": light, "exposure": -0.7}


def plan(u):
    return {"eye": eye(u, 0, 300), "yaw": 90, "pitch": -90, "flat": 330, "size": (1650, 700), "light": NOON, "exposure": -0.7}


def far(u, v, distance, e):
    """The eye so far off on bearing 229."""
    a = math.radians(views.turn_of(229, AXIS))
    return u + distance * math.cos(a), v + distance * math.sin(a), e


CAB = (698.0, -861.3, 40.0)
SOUTH = views.photo(eye(146.8, -313.2, 25.9), 92.17, 6.50, -7.45, 1816, SIZE, crop=(0, 560, 1920, 1000))
MIDDLE = views.photo(eye(5.1, -328.2, 33.8), 89.38, 6.30, -10.62, 1854, SIZE, crop=(0, 560, 1920, 1080))
NORTH = views.photo(eye(-182.6, -306.7, 53.6), 87.85, 7.02, -12.17, 1858, SIZE, crop=(900, 740, 1920, 1080))
VIEWS = {
    "ta_01_aircraft_south": {**SOUTH, "overcast": True},
    "ta_01b_aircraft_front": {**MIDDLE, "overcast": True},
    "ta_02_aircraft_pier": {**NORTH, "overcast": True},
    "ta_03_cab": look(CAB, (0, -20, 17)),
    "ta_03z_cab_middle": look(CAB, (0, -20, 17), view=15),
    "ta_03z_cab_north": look(CAB, (-210, -20, 17), view=15),
    "ta_03z_cab_south": look(CAB, (180, -20, 17), view=15),
    "ta_04_300_low": look((60, -337, 17.3), (0, -10, 19)),
    "ta_04_300_high": look((60, -337, 52.3), (0, -10, 19)),
    "ta_04_1000": look(far(0, 0, 1000, 17.3), (0, -10, 19), view=15),
    "ta_05_plan_north": plan(-150),
    "ta_05_plan_south": plan(100),
    "ta_06_silhouette": {**look(far(-30, 0, 3000, 22), (-30, 0, 20), view=14), "size": (1920, 400), "silhouette": True},
    "ta_07_street": look((85, 46, 16.3), (-10, 20, 20.3), MORNING),
    "ta_07b_street_north": look((-120, 46, 16.3), (-20, 22, 20.3), MORNING),
    "ta_08_street_intl": look((205, 46, 17.3), (140, 12, 20.3), MORNING),
    "ta_08b_street_intl_north": look((88, 46, 16.3), (135, 12, 20.3), MORNING),
    "ta_09_front": look((35, -105, 26.3), (5, -30, 20.3)),
    "ta_09b_front_corner": look((78, -58, 18), (56, -24, 18.5)),
    "ta_09c_croft": look((20, -52, 14.4), (2, -34, 15.5)),
    "ta_10_pier": look((-190, -110, 24.3), (-215, -35, 19.3)),
    "ta_10b_link": look((-70, -75, 22.3), (-105, -20, 18.3)),
    "ta_10c_under_link": look((-106, -48, 13.8), (-104, -20, 15.5)),
    "ta_11_joint_front": look((250, -70, 26.3), (226, -14, 20.3)),
    "ta_11b_joint_street": look((250, 32, 32.3), (228, -4, 21.3), MORNING),
    "ta_11c_joint_top": look((240, -20, 52.3), (229, -8, 22.3)),
    "ta_12_tiers": look((40, 75, 57.3), (0, 10, 21.3), MORNING),
    "ta_12b_steps": look((62, 40, 27), (34, 13, 18.5), MORNING),
    "ta_12c_under_tier": look((38, 40, 13.6), (12, 24, 14.6), MORNING),
    "ta_13_north": look((-345, -60, 24.3), (-280, -25, 18.3)),
    "ta_13b_pier_back": look((-190, 40, 32), (-215, -22, 16), MORNING),
    "ta_14_side_east": look((95, -62, 20), (78, -12, 17.5)),
    "ta_14b_side_west": look((-92, -66, 24), (-80, -12, 17.5)),
    "ta_15_corridor": look((112, -70, 20), (115, -8, 18.5)),
    "ta_16_stairs": look((108, 38, 21), (86, 10, 15.5), MORNING),
    "ta_17_intl_roof": look((235, -60, 50), (150, 0, 25)),
}
NIGHT = {"night": True, "exposure": 0}
VIEWS |= {f"{name}_night": {**VIEWS[name], **NIGHT} for name in ("ta_03_cab", "ta_03z_cab_middle", "ta_03z_cab_north", "ta_03z_cab_south",
          "ta_07_street", "ta_08_street_intl", "ta_09_front", "ta_10_pier", "ta_11_joint_front")}  # fmt: skip
CAR_PARK = [  # what stands across the street, from the dossier: u, v, foot and top
    ((55, 164), (53.6, 94), 11, 27), ((-164, -55), (53.6, 94), 11, 27), ((-55, 55), (52.4, 94), 16.4, 21.2), ((-12, 12), (48, 73), 20.8, 24.8),
]  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    mine = set(bpy.data.objects)
    other, shift = neighbour(REPO / "scenery" / "KSJC")
    views.load(other)
    for item in set(bpy.data.objects) - mine:
        if item.parent is None:
            item.location = item.location + Vector(shift)
    far_off = 6000
    corner = [(x, y, GROUND + CLIMB * min(max(x + ORIGIN[0], -700), 1000) - ORIGIN[2])
              for y in (-far_off, far_off) for x in (-far_off, -900, 800, far_off)]  # fmt: skip
    views.fixture("ground", (0.16, 0.16, 0.15), corner, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)])
    for u, v, low, high in CAR_PARK:
        views.block("car park", [eye(*p, 0)[:2] for p in rect(u, v)], high - ORIGIN[2], (0.20, 0.13, 0.12), low - ORIGIN[2])
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--trial", action="store_true", help="end well even where a measure fails, so that a builder sends the stills back")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
        glb.slim(path, NO_IMAGE)
    report = measure_terminal(path, out / "terminal-a_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KSJC", "KSJC", path, ENTRY, version=VERSION)
    if report.failed and not wanted.trial:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
