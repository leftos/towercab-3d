"""KSJC rental-car garage: seven parking decks behind eight curved screens, with two round ramps.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksjc/rental_garage.py --out .tmp/scenery/ksjc

    --out DIR      where the GLB, rental-garage_measures.json and any stills go
    --install      then copy the GLB and its manifest entry into scenery/KSJC/, only if every measure passes
    --no-build     measure and render the GLB already in --out
    --keep-going   end without an error when a measure fails: a builder sends the files of a failed run back to nobody
    --views a,b    also render these stills, or "all"
    --samples N    render quality: few while shaping, 96 for stills that are judged

Every size is from docs/modelling/briefs/ksjc-rental-car-garage.md, which gives its source. The script works in the
brief's own frame: u along the building (bearing 138.85), v toward the river, and e, the elevation. placed() moves
finished shapes to the model's origin at the kerb, and nothing else does.

The block is one closed shape: an outline whose every stretch has a Kind, which says how far its wall stands out and
what it is painted with at each height. Everything else is a closed shape that sinks into the block or stands clear.
"""

import argparse
import json
import math
import shutil
import sys
from functools import cache
from itertools import pairwise
from pathlib import Path

import numpy as np
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, ball, ground_shade, inset, inside, normalised, to_object, tube
from common.textures import blend, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 138.85  # bearing of +X
ENTRY = {
    "id": "rental-garage",
    "modelFile": "rental-garage.glb",
    "scale": 1,
    "position": {"lat": 37.3650978, "lon": -121.9234720, "height": 0, "rotation": AXIS},
    "replaces": ["way/189013556"],
}
VERSION = "1.2.0"  # the hangar row's: the row, Terminal A and this garage are published together
MANIFEST_VERSION = "1.3.1"  # what the manifest holds since the tower cab came; a lower one does not take its place
ORIGIN = np.array([200.0, 82.0, 14.30])  # at the kerb; model zero is elevation 14.30
SKIRT = 8.3
SEAM = 0.002  # shapes that stand side by side stay this far apart, so each is measured as its own
BURIED = 40.10  # the foot of whatever stands on the roof, inside the block
FOOT_SLOPE = math.tan(math.radians(4))  # the feet climb toward the river: level, they drew dashes on the rim for an eye at their height
ROAD_GROUND = (14.01, 0.0029)  # at u 100, and its rise a metre
RIVER_GROUND = [(91, 13.97), (145, 13.82), (199, 13.55), (300, 14.22), (402, 13.75)]
SOUTH_GROUND = [(86, 14.8), (110, 14.8), (155, 13.35), (173, 13.75)]  # v, elevation

# ---------------------------------------------------------------- the storey rule (L, M)
STOREY, TOP_PARAPET, OPENING, LOWEST_BAND = 3.71, 37.60, 1.80, 17.20
RIM, WHITE_EDGE, DECK, DECK_MIDDLE = 41.00, 0.15, 40.45, 40.25  # the mesh and its white edge end at 41.00 in the lidar
RIM_TOP = [(0.5, 41.30), (1.0, 41.30 - 0.5 * math.tan(math.radians(9.5))), (1.4, DECK)]  # from the wall inward: the crest behind it

# ---------------------------------------------------------------- outline (L)
ROAD_V, ROAD_END, NORTH_U = 85.9, 384.0, 86.5
NOSE = [
    (86.5, 85.9), (83.7, 85.7), (80.4, 86.4), (77.4, 87.9), (75.1, 90.5), (73.7, 93.6), (73.2, 96.9), (73.2, 103.0), (73.6, 105.9),
    (74.3, 108.7), (75.5, 111.4), (77.0, 113.9), (78.9, 116.2), (81.2, 118.2), (83.9, 119.9), (86.8, 121.3), (91.0, 123.3),
]  # fmt: skip
NOSE_LIT_TO = 100.0  # v of its most northern point
NOSE_SMOOTHED = 0.10  # the points are read to 0.1 m: they may move by this much to make an even curve
RIVER = [
    (198.3, 167.5), (220, 175.1), (240, 180.7), (260, 184.2), (280, 186.7), (300, 187.5), (320, 186.7), (340, 184.3), (360, 180.8),
    (380, 177.1), (402.3, 172.9),
]  # fmt: skip
RIVER_SLOPE = 14.8 / 36.0  # of its straight part, v by u
RIVER_MOST = 187.5
SOUTH = [(384.0, 85.9), (384.0, 141.0), (402.3, 141.0), (402.3, 172.9)]
NOTCH = [(198.3, 109.0), (174.8, 109.0), (174.5, 121.0), (163.0, 153.0)]
MOUTH = (163.0, 197.5)  # where the dotted mesh stands free
MIDDLE = [
    (92, 103), (108, 107), (124, 111), (140, 114), (149, 112), (166, 98), (176, 97.5), (187, 97.5), (199, 98), (208, 122), (222, 129),
    (240, 133), (260, 135), (280, 136), (300, 137), (320, 136), (340, 134), (360, 131), (374, 133), (378, 155), (391, 157),
]  # fmt: skip

# ---------------------------------------------------------------- road side
DECK_WALL, BEAM, FASCIA, GAP_OUT = -0.40, -0.10, -0.20, 0.05  # how far each stands out from the outline
FASCIA_FOOT, BEAM_FOOT, MESH_FOOT, MESH_HEAD, MESH_TOP = 17.20, 18.00, 18.65, 37.30, RIM - WHITE_EDGE
SCREENS_FROM = 92.0
BAND_SLOT, BAND_SLOT_TOP = (187.35, 188.50), 39.65  # a dark slot in the band at the roof's joint (M, October 2025)
CLOSED_FOOT = [(92.0, 110.0), (149.0, 162.5), (382.6, 384.0)]  # no bays: the second is read in the photo of October 2025
BAY_FLOOR, BAY_BACK, BAY_SLOPE = -0.30, -1.66, 0.22  # its ceiling falls to the back by the last, so that it is not level
STREET_COLUMNS = [125.2, 145.2, 174.5, 185.0, 198.65, 216.95, 235.30, 253.65, 272.0, 290.35, 291.55, 309.85, 328.15, 346.45, 364.75]
COLUMN_WIDE, COLUMN_FRONT, COLUMN_TOP = 0.90, 85.89, (18.45, 18.60)  # its top falls to the front, inside the beam
CANOPIES = [(184.2, 210.8), (289.8, 322.0)]
CANOPY = [(82.9, 18.05), (85.4, 18.16), (86.05, 18.05), (86.05, 18.55), (83.6, 18.60), (83.25, 18.80), (82.9, 18.85)]  # v, e
LOW_CANOPY = (330.0, 342.5), [(82.0, 16.22), (85.2, 16.25), (85.2, 16.60), (82.0, 16.55)]
LOW_POSTS, LOW_POST_V, LOW_POST_WIDE = (331.5, 341.0), 82.3, 0.20
ENTRANCE, ENTRANCE_V, PANES, BAR = (296.0, 318.0), (87.5, 87.65), 9, 0.10  # panes of 2.4 m
ENTRANCE_ROWS = [13.5, 16.20, 16.28, 17.25]  # under the floor, the transom's two edges, inside the bay's ceiling
GAPS = [(141.0, 145.9), (179.0, 183.4), (210.6, 215.3), (246.9, 251.7), (283.6, 288.6), (321.5, 326.2), (358.0, 363.0)]
SECTION = [(18.70, 84.45), (21.5, 84.05), (25.0, 83.80), (30.0, 83.80), (33.0, 84.10), (36.0, 84.55), (37.30, 84.95)]  # e, v
SCREEN_THICK, LOWER_BACK, LOWER_TONE, FOOT_RISE = 0.12, 0.25, 0.57, 0.10
SCREEN_ROWS = (15.7, 17.2, 18.70, 20.2, 21.7, 23.2, 24.7, 26.2, 27.7, 29.2, 30.7, 32.2, 33.7, 35.2, 36.3, 37.30)
SCREENS = [(92.0, 141.2), (147.0, 179.3), (185.0, 210.9), (216.5, 247.3), (253.0, 283.9), (289.6, 321.9), (327.5, 358.5), (364.0, 384.4)]
RAILS = {  # screen: (u, e) of the foot of its upper sheet. The middles of 2 and 4 are read in the photo of October 2025
    1: [(92, 15.9), (96, 14.7), (99.5, 14.35), (105, 15.4), (111, 17.8), (120, 20.6), (126, 22.5), (132, 24.1), (141.2, 26.6)],
    2: [(147, 27.9), (157, 29.8), (164.3, 30.95), (172.4, 31.9), (179.3, 32.2)],
    3: [(185, 32.7), (210.9, 32.7)],
    4: [(216.5, 32.4), (221.4, 31.95), (226, 31.4), (231.6, 30.65), (239.4, 29.5), (247.3, 28.2)],
    5: [(253, 26.9), (264.5, 23.7), (270.5, 21.9), (276.5, 20.1), (281.5, 18.70)],
    7: [(328.5, 18.70), (345.5, 23.2), (348.5, 24.0), (358.5, 26.7)],
    8: [(364, 28.0), (373.7, 29.7), (384.4, 31.1)],
}
RAIL_HIGH, RAIL_OUT, RAIL_PAST, RAIL_LONG = 0.35, 0.15, 0.06, 0.30
LONG_RAILS = (5, 7)
TUBE_WIDE, TUBE_FRONT, TUBE_BACK, TUBE_HEAD = (0.12, 0.20), 0.05, 0.19, 0.06  # north and south edge
BRACE, BRACE_IN, BRACE_WALL, STRUT = 0.10, (0.09, 0.10), 86.34, 36.9  # BRACE_IN: from the edge, north and south
BRACE_NODES, BRACE_FALL, BRACE_RISE = [32.95 - STOREY * k for k in range(4)], 1.85, 1.0  # read in the photo of October 2025

# ---------------------------------------------------------------- river side
BROWN_IN, BROWN_TOP, RAIL_PROUD, RAIL_TOP = -0.10, 18.2, 0.10, 37.40
SLIT = (290.75, 291.20)
OPENINGS, OPENING_HEAD, OPENING_BACK = [(109.0, 119.5), (142.5, 160.0)], 17.60, -2.60
PIER_WIDE, PIER_OUT = 0.80, -0.05
DOORS_FROM, DOORS, DOOR_TONE = 116.8, (0.8, 3.0, 0.8, 3.0, 0.8), 0.75  # v on the nose, then pier, door, pier, door, pier
LEDGE = [(-0.12, 18.04), (0.60, 18.15), (1.25, 18.05), (1.25, 18.20), (0.0, 18.65), (-0.12, 18.69)]  # out, e
FREE_SLIT, FREE_THICK, FREE_END = 197.70, 0.15, 198.30 - SEAM  # the slit runs on to the block's corner
HIDDEN_END = 0.13  # how much of the notch's two outer walls the free mesh covers with its ends
POST_BACK, POST_THICK, POST_TOP = 0.25, 0.30, 37.20
FREE_POSTS = [*np.linspace(164.5, 175.3, 5), *np.linspace(182.3, 196.9, 7)]  # the ramp passes 0.2 m behind the mesh at u 178.8

# ---------------------------------------------------------------- south end and notch
PROUD = 0.15
COLUMNS_384 = [(85.9, 87.2), *((v - 0.45, v + 0.45) for v in (97.4, 108.4, 119.4, 130.4))]
COLUMNS_141 = [(384.0, 385.0), (401.3, 402.3)]
COLUMNS_402 = [(141.0, 142.2), (151.7, 152.7), (163.2, 164.0), (171.9, 172.9)]
COLUMNS_198 = [(v - 0.45, v + 0.45) for v in (118.5, 129.5, 140.5, 151.5, 162.5)]
DOUBLES = [(20.2, 25.8), (27.6, 33.2), (35.2, 39.4)]
DOUBLE_U = [(179.9, 186.3), (187.5, 197.8)]  # the lidar has a pier between them
ROOM_V, ROOM_SINK, ROOM_HIGH, ROOM_OUT = (158.1, 161.2), 0.02, 1.40, 0.20
WINDOW, WINDOW_SILL = (0.7, 1.1), 0.18
STAIRS = {  # u, and the line of the top: v, e
    "south stairs": ((383.95, 388.4), [(106.1, 36.80), (109.0, 36.80), (113.0, 34.90), (114.0, 34.90)]),
    "notch stairs": ((194.0, 198.35), [(114.0, 34.90), (115.5, 34.90), (119.5, 36.80), (122.1, 36.80)]),
    "notch lift": ((175.6, 179.7), [(108.95, 40.40), (111.4, 40.40), (111.4, 39.35), (116.5, 39.35)]),
}

# ---------------------------------------------------------------- round ramps (L)
OUTER, INNER, RAMP_FOOT, RAMP_WALL, SLAB = (13.55, 13.90), (5.70, 6.05), -0.65, 1.25, 0.35
TURNS, STEP, DIVE = 6, 9.0, 5.54  # the last quarter turn dives by this much
END_WALL_TOP, END_WALL_THICK = 37.90, 0.35
RAMP_POST, RAMP_POSTS_AT = (0.8, 0.22), [3 + 36 * j for j in range(10)]
LINK_WALL, LINKS = 0.20, 6
CLOSED_LAP = 0.6  # degrees by which the outer wall runs into the closed stretch. Behind the whole of it, its foot drew dashes
LANDING_U, LANDING_BACK = 190.45, 0.80  # the notch's link runs on to the mesh: its west wall, and its gap to the mesh (L, N)


class Ramp:
    """A deck on a screw line. turn runs from 0 at the top end, downhill, in degrees."""

    def __init__(self, name, centre, end, *, way, deck, link, link_deck, far, closed=None, landing=False):
        self.name, self.centre, self.end, self.way = name, np.array(centre), end, way
        self.top, self.link, self.link_deck, self.far, self.closed = deck, link, link_deck, far, closed
        self.landing = landing  # the link widens as far as the dotted mesh

    def azimuth(self, turn):
        return self.end + self.way * turn

    def turn_at(self, azimuth, storey=0):
        """The turn of an azimuth on one storey, counted from the top end."""
        return (self.way * (azimuth - self.end)) % 360 + 360 * storey

    def deck(self, turn):
        dive = max(turn - (360 * TURNS - 90), 0) / 90
        return self.top - STOREY * turn / 360 - DIVE * dive**2

    def at(self, radius, turn, height):
        a = math.radians(self.azimuth(turn))
        return np.array([*(self.centre + radius * np.array([math.cos(a), math.sin(a)])), self.deck(turn) + height])


RAMPS = [  # deck is taken at the end wall, a few degrees past the brief's own point
    Ramp("south ramp", (399.1, 125.8), 92, way=1, deck=36.72 + STOREY * 5 / 360, link=(388.6, 396.4), link_deck=36.60, far=141.05, closed=(37, 72)),
    Ramp("notch ramp", (184.2, 146.3), 63, way=-1, deck=33.06 + STOREY * 358 / 360, link=(151.0, 159.5), link_deck=36.70, far=198.35, landing=True),
]

# ---------------------------------------------------------------- on the roof (L)
PLANT_U, PLANT_V, PLANT_TOP, PLANT_RIM = [(277.7, 290.5), (291.9, 304.7)], (96.3, 100.0, 100.9), 45.80, 46.30
PLANT_TONE = 0.80
COVERS, COVER_TONE = [(187.0, 40.74, (87.5, 107.5)), (291.0, 40.79, (87.5, 185.0))], 0.85  # u, top and v; the tops from the lidar
COVER_HALF = (0.45, 0.12)  # at its foot and at its top
SOLAR = [  # u of the first row's high edge and the end of the last, read in the lidar; v
    (207.08, 216.2, (95, 155)), (216.28, 238.3, (95, 168)), (238.73, 258.2, (110, 175)), (258.32, 289.3, (121.5, 179)),
    (292.83, 312.2, (121.5, 179)), (312.42, 333.2, (105, 179)), (333.43, 375.2, (95, 174)), (375.58, 391.6, (150, 167)),
]  # fmt: skip
SOLAR_PITCH, SOLAR_WIDE, SOLAR_TOP = 1.50, 0.90, (41.00, 40.85)  # its high edge lies toward -u (L)
STAIR_HEAD, STAIR_HEAD_TOP = [(159.0, 138.6), (160.8, 134.0), (164.4, 135.4), (162.7, 140.2)], 44.45
UNITS = [
    ((253.0, 254.5), (93.7, 98.1), 42.90), ((271.7, 273.0), (107.7, 110.4), 42.55), ((143.8, 145.0), (130.8, 132.0), 42.10),
    ((282.4, 286.3), (101.7, 102.8), 42.70), ((296.5, 300.2), (101.7, 102.8), 42.70), ((305.9, 307.9), (101.7, 103.7), 42.45),
]  # fmt: skip
ANTENNAS = [  # u, v, top (M)
    (78.3, 88.0, 43.3), (79.6, 87.3, 43.3), (278.6, 88.2, 43.9), (280.3, 88.2, 43.9), (282.3, 88.2, 43.9),
    (308.9, 88.2, 44.4), (311.9, 88.2, 44.4), (314.3, 88.2, 44.4),
]  # fmt: skip
ANTENNA, ANTENNA_HIGH, ANTENNA_POST = (0.35, 0.20), 1.90, 0.10
LAMPS = [(202.0, 86.4, 41.75), (284.2, 98.8, 47.0), (298.3, 98.8, 47.0), (383.9, 86.4, 42.4), (402.0, 172.6, 42.4)]  # lens centres
LENS, LAMP_POST, LAMP_FOOT = 0.25, 0.12, {47.0: 45.5}  # those on the plant boxes stand in their tops

# ---------------------------------------------------------------- paint: base colour, roughness, reflection
PAINT = {
    "roof_white": ("#DDDBD7", 0.90, 1), "screen": ("#B9BDBF", 0.45, 1), "concrete": ("#C9C5BC", 0.88, 1), "road_white": ("#E4E5E3", 0.85, 1),
    "mesh_band": ("#7F858A", 0.85, 1), "dot_mesh": ("#FFFFFF", 0.85, 1), "gap_mesh": ("#FFFFFF", 0.90, 1), "brown_wall": ("#6B5C57", 0.85, 1),
    "deck_open": ("#45484A", 0.90, 1), "dark_gap": ("#3A3C3E", 0.90, 1), "solar": ("#50565A", 0.90, 1), "obstruction_light": ("#C4756F", 0.40, 1),
}  # fmt: skip
PICTURED = ("screen", "dot_mesh", "gap_mesh", "deck_open")  # the materials that read an image
MATT_TINT = to_linear(rgb("#D3D4D2")) / to_linear(rgb(PAINT["roof_white"][0]))  # the paint the shapes call "white_steel", in the roof's matt one
SCREEN_TONES = (1.0, 0.97, 0.99, 0.96, 1.0, 0.98, 0.965, 0.99)  # by whole screens, within 1.5 L*

# ---------------------------------------------------------------- pictures. Lengths in metres
RIB, RIBS, RIB_PIXELS, RIB_LINE, RIB_TONE, RIB_SOFT, RIB_DEEP = 0.30, 4, (16, 128), 0.05, 0.92, 0.05, 0.006
DOT_TILE, DOT_PIXELS, DOTS, DOT_WIDE = 3.55, 512, (19, 36), 0.051
DOT_SHIFT = 0.25  # every row lies this part of a step to one side, turn about, so that no dot sits on the joint
DOT_GROUND, DOT_PAINT = "#8C9297", "#E4E5E3"  # from afar the app averages the picture's stored values, which comes out darker
JOINT_WIDE, JOINT_TONE, ROAD_JOINTS, JOINT_END = 0.03, 0.92, (331.7, 3.66), 0.05  # of the road side: one joint's u, and their step
GAP_PIXELS, GAP_SOFT, GAP_BAND, GAP_OPEN = (16, 256), 0.15, "#747A7D", "#4C5053"
DECK_PIXELS, LAMP_STEP, LAMP_FROM, LAMP_WIDE, LAMP_DOWN = (512, 256), 5.50, 97.15, 0.40, 0.35  # near a column's v: the lamps stand between them
OPEN_PART = OPENING / STOREY  # both storey tiles begin at a parapet's top, so the opening is their lower part
UNDER_LAMP = 0.55  # an opening higher than a storey takes the light up to here only, stretched, since it would show two rows of lamps

# ---------------------------------------------------------------- light at night, linear
SCREEN_LIGHT, GAP_LIGHT, GAP_LIGHT_BAND, GAP_LIGHT_SOFT = (0.066, 0.062, 0.057), (0.25, 0.225, 0.50), 0.35, 0.60
DECK_LIGHT, DECK_LIGHT_LOW, LAMP_LIGHT = (0.50, 0.43, 0.34), 0.5, (1.0, 0.88, 0.73)
RED_LIGHT = (1.0, 0.05, 0.02)
RAMP_SPOT = (0.0, 0.62 * OPEN_PART)  # the ramps' ceilings and inner walls take one even spot of the decks' light


# ================================================================ the ground, and small tools
def ground(u, v):
    """The elevation of the ground the app draws at a wall's foot."""
    if u > ROAD_END - 0.5:
        return float(np.interp(v, *zip(*SOUTH_GROUND)))
    road = ROAD_GROUND[0] + ROAD_GROUND[1] * (u - 100)
    river = float(np.interp(u, *zip(*RIVER_GROUND)))
    return road + (river - road) * min(max((v - ROAD_V) / (river_v(u) - ROAD_V), 0), 1)


def river_v(u):
    """The river side's v, straight as far as the bend and by the table's points after it."""
    return 123.3 + RIVER_SLOPE * (u - 91) if u < RIVER[0][0] else float(np.interp(u, *zip(*RIVER)))


def foot_shade(p):
    """Contact darkening, measured from the drawn ground below the point."""
    return ground_shade(p[2] - ground(p[0], p[1]))


def spline(knots, values, slopes=(None, None)):
    """A smooth curve through points, as a function. slopes fixes its direction at either end."""
    x, y = np.asarray(knots, float), np.asarray(values, float)
    n, h = len(x), np.diff(x)
    system, right = np.zeros((n, n)), np.zeros(n)
    for i in range(1, n - 1):
        system[i, i - 1 : i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        right[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1])
    for end, i, j, step in ((0, 0, 1, h[0]), (1, n - 1, n - 2, -h[-1])):
        system[i, i] = 1.0
        if slopes[end] is not None:
            system[i, [i, j]] = 2 * step, step
            right[i] = 6 * ((y[j] - y[i]) / step - slopes[end])
    bend = np.linalg.solve(system, right)

    def curve(at):
        i = int(np.clip(np.searchsorted(x, at) - 1, 0, n - 2))
        a, b = x[i + 1] - at, at - x[i]
        chord = (y[i] / h[i] - bend[i] * h[i] / 6) * a + (y[i + 1] / h[i] - bend[i + 1] * h[i] / 6) * b
        return (bend[i] * a**3 + bend[i + 1] * b**3) / (6 * h[i]) + chord

    return curve


def distinct(points):
    """A closed line of points without the ones that repeat their neighbour."""
    return [p for i, p in enumerate(points) if np.linalg.norm(p - points[i - 1]) > 1e-4]


def turned_area(points):
    """The direction a flat loop faces, as long as twice its area."""
    return sum(np.cross(a - points[0], b - points[0]) for a, b in pairwise(points[1:]))


def hollowed(flat, least=1e-5, depth=1e-4):
    """A loop seen flat, whose points along a straight side are moved inward by a hair.

    Rounding would leave some of them a hair outside, and the triangulation would close them with slivers.
    """
    ring = np.asarray(flat, float)
    way = normalised(np.roll(ring, -1, axis=0) - ring)
    before = np.roll(way, 1, axis=0)
    corners = np.flatnonzero(np.abs(before[:, 0] * way[:, 1] - before[:, 1] * way[:, 0]) > least)
    moved = ring.copy()
    for a, b in zip(corners, [*corners[1:], corners[0] + len(ring)]):
        inward = np.array([-way[a][1], way[a][0]])
        for i in range(a + 1, b):
            part = (i - a) / (b - a)
            moved[i % len(ring)] += 4 * depth * part * (1 - part) * inward
    return [tuple(p) for p in moved]


def triangulated(rings):
    """The triangles of a flat outline with smaller loops inside it, as numbers of the points of all rings in turn."""
    flat, edges = [], []
    for ring in rings:
        first = len(flat)
        edges += [(first + i, first + (i + 1) % len(ring)) for i in range(len(ring))]
        flat += ring
    _, _, faces, source, *_ = delaunay_2d_cdt(flat, edges, [], 0, 1e-7)
    for face in faces:
        ids = [source[i][0] for i in face]
        middle = np.mean([flat[i] for i in ids], axis=0)
        if inside(middle, rings[0]):
            yield ids, next((k for k, ring in enumerate(rings[1:]) if inside(middle, ring)), None)


def fill(solid, loop, material, facing, *, normals=None, tone=1.0, uv=None, cells=()):
    """Closes a flat loop of points, which may have points along its sides and corners that turn inward.

    uv gives a point's place on the picture. cells are smaller loops inside it: (points, their normals or None, tone).
    """
    pairs = [(np.asarray(p, float), n) for p, n in zip(loop, normals or [None] * len(loop))]
    pairs = [q for i, q in enumerate(pairs) if np.linalg.norm(q[0] - pairs[i - 1][0]) > 1e-4]
    if len(pairs) < 3:
        return
    points = [p for p, _ in pairs]
    out = normalised(turned_area(points))
    one = normalised(np.cross(out, np.eye(3)[np.abs(out).argmin()]))
    two = np.cross(out, one)
    seen = lambda p, start=points[0]: ((p - start) @ one, (p - start) @ two)
    rings = [hollowed([seen(p) for p in points]), *([seen(p) for p in ring] for ring, _, _ in cells)]
    points += [p for ring, _, _ in cells for p in ring]
    bends = [n for _, n in pairs] + [n for ring, found, _ in cells for n in found or [None] * len(ring)]
    for ids, cell in triangulated(rings):
        corner = [points[i] for i in ids]
        bent = None if normals is None else [bends[i] for i in ids]
        shade = tone * (1.0 if cell is None else cells[cell][2])
        solid.face(corner, material, uv and [uv(p) for p in corner], bent, [shade * foot_shade(p) for p in corner], facing)


def zipper(solid, left, right, material, *, facing, normal, tone=1.0, uv=None):
    """Joins two lines of points on a curved face. normal gives the smooth direction at a point, uv its place on the picture."""
    i = j = 0
    while i < len(left) - 1 or j < len(right) - 1:
        along = j == len(right) - 1 or (i < len(left) - 1 and left[i + 1][2] <= right[j + 1][2])
        corner = [left[i], right[j], left[i + 1] if along else right[j + 1]]
        i, j = (i + 1, j) if along else (i, j + 1)
        solid.face(corner, material, uv and [uv(p) for p in corner], [normal(p) for p in corner], [tone * foot_shade(p) for p in corner], facing)


def swept(name, rings, paint, tone=1.0, uv=None):
    """A closed shape through loops of points, smooth along its length wherever it bends by less than 25 degrees.

    paint is a material, or a function of the stretch and the loop's edge. uv gives a point's place on the picture.
    """
    solid = Solid(name)
    rings = [[np.asarray(p, float) for p in ring] for ring in rings]
    paint = paint if callable(paint) else lambda k, i, material=paint: material
    if turned_area(rings[0]) @ (np.mean(rings[1], axis=0) - np.mean(rings[0], axis=0)) < 0:
        count = len(rings[0])
        rings, before = [ring[::-1] for ring in rings], paint
        paint = lambda k, i: before(k, (count - 2 - i) % count)
    n = len(rings[0])
    face = [[normalised(np.cross(b[(i + 1) % n] - a[i], b[i] - a[(i + 1) % n])) for i in range(n)] for a, b in pairwise(rings)]

    def bent(k, other, i):
        if not 0 <= other < len(face) or face[k][i] @ face[other][i] < 0.9:
            return face[k][i]
        return normalised(face[k][i] + face[other][i])

    for k, (a, b) in enumerate(pairwise(rings)):
        for i in range(n):
            j = (i + 1) % n
            corner, start, end = [a[i], a[j], b[j], b[i]], bent(k, k - 1, i), bent(k, k + 1, i)
            solid.face(corner, paint(k, i), uv and [uv(p) for p in corner], [start, start, end, end], [tone * foot_shade(p) for p in corner])
    fill(solid, rings[0], paint(0, 0), -turned_area(rings[0]), tone=tone)
    fill(solid, rings[-1], paint(len(rings) - 2, 0), turned_area(rings[-1]), tone=tone)
    return solid


def rows_up(u, v, low, high):
    """A wall's points from the skirt upward, with the rows where the darkening at the ground changes."""
    levels = [low, *(ground(u, v) + r for r in GROUND_ROWS if low < ground(u, v) + r < high), high]
    return [np.array([u, v, e]) for e in levels]


# ================================================================ the block
GROUND_KEYS = (10.0, 11.0, 12.0, 13.0)  # stand for the four rows at the ground, whose elevation differs along a wall
BAY_KEY, OPENING_KEY = 12.5, 12.6  # the back edge of a floor, which rises to it by 9 degrees and so is never level
RISES = {**dict(zip(GROUND_KEYS, GROUND_ROWS)), BAY_KEY: 0.52, OPENING_KEY: 0.70}


def height(key, base):
    """The elevation of a row at a corner of the outline."""
    return ground(*base) + RISES[key] if key in RISES else key


def storeys(foot, head):
    """Paint for the storey rule between two heights: pairs of an upper end and a material."""
    found = []
    for k in range(5, -1, -1):
        parapet = TOP_PARAPET - STOREY * k
        found += [(parapet, "concrete"), (parapet + OPENING, "deck_open")]
    found = [(top, material) for top, material in found if foot < top < head]
    return [*found, (head, "concrete")]


class Kind:
    """How a stretch of wall is built: how far it stands out from the outline, and its paint, by elevation.

    steps runs from the skirt to the rim as (e, out); an elevation given twice is a step. paints holds (upper end, paint),
    where a paint is a material, or a material and its tone.
    """

    def __init__(self, steps, paints):
        self.paints = [*paints, (RIM, "white_steel")]
        self.table = {}
        for e, out in [(SKIRT, steps[0][1]), *steps, (RIM, steps[-1][1])]:
            self.table.setdefault(e, []).append(out)
        self.rows = sorted({*self.table, *GROUND_KEYS, *(top for top, _ in self.paints)})

    def out(self, key):
        """How far the wall stands out just below and just above a row."""
        if key in self.table:
            return self.table[key][0], self.table[key][-1]
        known = sorted(self.table)
        found = float(np.interp(key, known, [self.table[e][0 if e > key else -1] for e in known]))
        return found, found

    def paint(self, key):
        return next(material for top, material in self.paints if key < top)

    def span(self, key):
        """The foot and the head, as rows, of the paint that covers a row."""
        tops = [SKIRT, *(top for top, _ in self.paints)]
        return next((a, b) for a, b in pairwise(tops) if key < b)


def toned(paint):
    """A paint of a wall as its material and its tone."""
    return paint if isinstance(paint, tuple) else (paint, 1.0)


TOP_BAND = MESH_TOP
FLAT = [(SKIRT, 0.0)]
ON_MESH = [(MESH_TOP, "mesh_band")]
ROAD_BAND = ("road_white", np.array([0.274, 0.299, 0.331]))  # the plain mesh toward the field: the colour of mesh_band, lit at night
ON_ROAD = [(MESH_TOP, ROAD_BAND)]
JOINTED = ("mesh_band", ROAD_BAND[0])  # the plain mesh, which has upright joints
BEHIND_SCREEN = 0.60  # the deck wall lies 2 m behind the screens, in their shade, and the app draws no shadow there
OPEN_FLOOR = [(12.0, "concrete"), (LOWEST_BAND, "deck_open")]
RIVER_HEAD = [(18.5, 0.0), (MESH_HEAD, 0.0), (MESH_HEAD, RAIL_PROUD), (RAIL_TOP, RAIL_PROUD), (RAIL_TOP, 0.0)]
ROAD_HEAD = [(18.72, DECK_WALL), (MESH_HEAD, DECK_WALL), (MESH_HEAD, 0.0)]
BAY_STEPS = [(12.0, BAY_FLOOR), (BAY_KEY, BAY_BACK), (FASCIA_FOOT - BAY_SLOPE, BAY_BACK), (FASCIA_FOOT, FASCIA)]
ROAD_FOOT = [*BAY_STEPS, (BEAM_FOOT - 0.04, FASCIA), (BEAM_FOOT, BEAM), (MESH_FOOT, BEAM)]
OPENING_STEPS = [(12.0, BROWN_IN), (OPENING_KEY, OPENING_BACK), (OPENING_HEAD, OPENING_BACK), (OPENING_HEAD, BROWN_IN)]


def on_river(mesh, foot=(), steps=(), out=BROWN_IN, head=ON_MESH):
    """The river side's wall. foot paints it from the ground up as far as the brown wall, steps cut into it, and head is its plain band."""
    return Kind([*steps, (BROWN_TOP, out), *RIVER_HEAD], [*foot, (18.5, "brown_wall"), (MESH_HEAD, mesh), (RAIL_TOP, "white_steel"), *head])


SHADED = [(top, (material, BEHIND_SCREEN) if material == "concrete" else material) for top, material in storeys(18.7, MESH_HEAD)]
DECKS = [(MESH_FOOT, "concrete"), *SHADED]
PLAIN = Kind([(MESH_FOOT, BEAM), (MESH_FOOT, 0.0)], [(MESH_FOOT, "concrete"), *ON_ROAD])
ROAD_CLOSED = Kind([(MESH_FOOT, BEAM), *ROAD_HEAD], [*DECKS, *ON_ROAD])
ROAD = Kind([*ROAD_FOOT, *ROAD_HEAD], [(FASCIA_FOOT, "dark_gap"), *DECKS, *ON_ROAD])
ROAD_SLOT = Kind([*ROAD_FOOT, *ROAD_HEAD], [(FASCIA_FOOT, "dark_gap"), *DECKS, (BAND_SLOT_TOP, "dark_gap"), *ON_ROAD])
GAP = Kind(
    [*ROAD_FOOT, (MESH_FOOT, GAP_OUT), (MESH_HEAD, GAP_OUT), (MESH_HEAD, 0.0)],
    [(FASCIA_FOOT, "dark_gap"), (MESH_FOOT, "concrete"), (MESH_HEAD, "gap_mesh"), *ON_ROAD],
)
DOTTED, SLITTED = on_river("dot_mesh"), on_river("dark_gap")
NOSE_LIT = on_river("dot_mesh", head=ON_ROAD)  # its band is lit as far as the outline, so that no light ends in the open wall
OPEN = on_river("dot_mesh", [(OPENING_HEAD, "dark_gap")], OPENING_STEPS)
PIER = on_river("dot_mesh", [(BROWN_TOP, "concrete")], out=PIER_OUT)
DOOR = on_river("dot_mesh", [(OPENING_HEAD, ("mesh_band", DOOR_TONE))])
BAY = Kind(FLAT, [*OPEN_FLOOR, *storeys(LOWEST_BAND, TOP_BAND)])
COLUMN = Kind([(SKIRT, PROUD), (TOP_BAND, PROUD), (TOP_BAND, 0.0)], [(TOP_BAND, "concrete")])
CLOSED = Kind(FLAT, [(TOP_BAND, "concrete")])
BESIDE_MESH = Kind(FLAT, [(MESH_HEAD, "dark_gap"), (TOP_BAND, "concrete")])  # behind an end of the free mesh: pale or lit, it shone through the joint
DOUBLE = Kind(FLAT, [*(row for low, high in DOUBLES for row in ((low, "concrete"), (high, "deck_open"))), (TOP_BAND, "concrete")])


def held(ranges, kind):
    """The same kind of wall for several ranges, as stretch takes them."""
    return [(*pair, kind) for pair in ranges]


def stretch(start, end, usual, special):
    """Splits a straight side at the ranges in special: (from, to, kind) along the axis it runs in. Returns (start, kind) pairs."""
    start, end = np.array(start, float), np.array(end, float)
    axis = int(abs(end[1] - start[1]) > abs(end[0] - start[0]))
    low, high = sorted((start[axis], end[axis]))
    cuts = {start[axis], *(c for a, b, _ in special for c in (a, b) if low + 1e-6 < c < high - 1e-6)}
    found = []
    ordered = sorted(cuts, reverse=end[axis] < start[axis])
    for a, b in pairwise([*ordered, end[axis]]):
        kind = next((k for p, q, k in special if p < (a + b) / 2 < q), usual)
        found.append((tuple(start + (end - start) * (a - start[axis]) / (end[axis] - start[axis])), kind))
    return found


def nose():
    """The round north end, from the river side to the road side."""
    return [p for p, _ in nose_walls()]


def nose_walls():
    """The nose as (point, kind of the wall that begins there): the brief's points, evened out and joined by a curve."""
    given = np.array(NOSE)
    points = given.copy()
    for _ in range(8):
        points[1:-1] += np.clip((points[:-2] + points[2:]) / 2 - points[1:-1], -0.05, 0.05) * 0.5
        points = np.clip(points, given - NOSE_SMOOTHED, given + NOSE_SMOOTHED)
        points[[0, -1]] = given[[0, -1]]
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    river = normalised([1.0, RIVER_SLOPE])
    curve = [spline(along, points[:, i], slopes) for i, slopes in enumerate(((-1.0, river[0]), (0.0, river[1])))]
    first = min(np.linspace(along[-1], along[-1] / 2, 2000), key=lambda s: abs(curve[1](s) - DOORS_FROM))
    cuts = first - np.concatenate([[0], np.cumsum(DOORS)])
    even = [s for s in np.linspace(along[-1], 0, 49) if np.abs(cuts - s).min() > 0.3]
    found = []
    for s in sorted([*even, *cuts], reverse=True):
        part = np.searchsorted(-cuts, -s + 1e-9) - 1
        spot = float(curve[0](s)), float(curve[1](s))
        usual = NOSE_LIT if spot[1] < NOSE_LIT_TO else DOTTED
        found.append((spot, (PIER, DOOR)[part % 2] if 0 <= part < len(DOORS) else usual))
    return found


def river_bend():
    """The curved part of the river side, from the south corner to the notch, with the slit's edges among its points."""
    curve = spline(*zip(*RIVER), (RIVER_SLOPE, None))
    places = [402.3, *np.arange(398, 294, -4.0), SLIT[1], SLIT[0], *np.arange(287, 200, -4.0), RIVER[0][0]]
    return [(u, curve(u)) for u in places]


def outline():
    """The block's outline, anticlockwise from above, as (start, kind of the wall that begins there)."""
    road = stretch((SCREENS_FROM, ROAD_V), (ROAD_END, ROAD_V), ROAD, [*held(GAPS, GAP), *held(CLOSED_FOOT, ROAD_CLOSED), (*BAND_SLOT, ROAD_SLOT)])
    bend = river_bend()
    beside = [(p, q) for a, b in OPENINGS for p, q in ((a - PIER_WIDE, a), (b, b + PIER_WIDE))]
    found = [((NORTH_U, ROAD_V), PLAIN), *road]
    found += stretch(SOUTH[0], SOUTH[1], BAY, held(COLUMNS_384, COLUMN))
    found += stretch(SOUTH[1], SOUTH[2], BAY, held(COLUMNS_141, COLUMN))
    found += stretch(SOUTH[2], SOUTH[3], BAY, held(COLUMNS_402, COLUMN))
    found += [(p, SLITTED if p[0] == SLIT[1] else DOTTED) for p in bend[:-1]]
    corner = RIVER[0][1]
    found += stretch(bend[-1], NOTCH[0], BAY, [*held(COLUMNS_198, COLUMN), (corner - HIDDEN_END, corner, BESIDE_MESH)])
    found += stretch(NOTCH[0], NOTCH[1], CLOSED, held(DOUBLE_U, DOUBLE))
    end, before = np.array(NOTCH[3]), np.array(NOTCH[2])
    found += [(NOTCH[1], CLOSED), (NOTCH[2], CLOSED), (tuple(end + HIDDEN_END * normalised(before - end)), BESIDE_MESH)]
    found += stretch(NOTCH[3], nose()[0], DOTTED, [*held(OPENINGS, OPEN), *held(beside, PIER)])
    return found + nose_walls()[:-1]


@cache
def mesh_path():
    """The mesh of the river side from the south corner, over the free stretch, round the nose: its points, and how far along each lies."""
    path = np.array([*river_bend(), NOTCH[3], *nose()], float)
    return path, np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])


def mesh_run(p):
    """How far along the mesh a point lies. The dots run on by it, so that they have no step where two shapes meet."""
    path, length = mesh_path()
    a, b = path[:-1], path[1:]
    part = np.clip(((p - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)
    k = int(np.linalg.norm(a + part[:, None] * (b - a) - p, axis=1).argmin())
    return float(length[k] + part[k] * (length[k + 1] - length[k]))


class Block:
    """The walls, rim and roof of the garage as one closed shape."""

    def __init__(self, parts):
        self.solid = Solid("block")
        self.base = [np.array(p, float) for p, _ in parts]
        self.kind = [k for _, k in parts]
        n = self.count = len(parts)
        self.along = [normalised(self.base[(i + 1) % n] - self.base[i]) for i in range(n)]
        self.outward = [np.array([t[1], -t[0]]) for t in self.along]
        turn = [self.along[i - 1] @ self.along[i] for i in range(n)]
        self.straight = [t > 0.999999 for t in turn]  # no corner: two kinds of wall meet on one line
        self.joined = [t > 0.995 for t in turn]  # both walls keep their own distance there, and a jamb closes the step
        self.smooth = [t > 0.9 and not s for t, s in zip(turn, self.straight)]
        self.run = [mesh_run(p) for p in self.base]

    def put(self, i, loop, facing, *, kind, row, normals=None, cells=()):
        """Closes a face of wall i with the paint its kind has at a row."""
        material, tone = toned(kind.paint(row))
        fill(self.solid, loop, material, facing, normals=normals, tone=tone, uv=self.picture(i, material, kind, row), cells=cells)

    def picture(self, i, material, kind, row):
        """Where the points of wall i lie on the picture of a material, or None for one without a picture."""
        base, along = self.base[i], self.along[i]
        if material == "dot_mesh":
            return lambda p: ((self.run[i] + (p[:2] - base) @ along) / DOT_TILE, p[2] / DOT_TILE)
        if material == "gap_mesh":
            return lambda p: (p[0] / STOREY, (p[2] - TOP_PARAPET) / STOREY)
        if material == "deck_open":
            foot, head = (height(key, base) for key in kind.span(row))
            axis = int(np.abs(along).argmax())
            if head - foot > STOREY:
                return lambda p: ((p[axis] - LAMP_FROM) / LAMP_STEP, (p[2] - foot) / (head - foot) * UNDER_LAMP * OPEN_PART)
            return lambda p: ((p[axis] - LAMP_FROM) / LAMP_STEP, OPEN_PART - (head - p[2]) / STOREY)
        return None

    def joints(self, i, low, high):
        """The upright joints of the plain mesh on wall i, as cells of its face, in step with the dotted tile's on the river side."""
        long = np.linalg.norm(self.base[(i + 1) % self.count] - self.base[i])
        road = self.along[i][0] > 0.999 and self.base[i][1] == ROAD_V
        first, step = (ROAD_JOINTS[0] - self.base[i][0], ROAD_JOINTS[1]) if road else (-self.run[i], DOT_TILE)
        found, bent = [], [self.normal(i, end) for end in (0, 1)]
        for k in range(math.ceil(-first / step), math.ceil((long - first) / step)):
            s = min(max(first + k * step, 2 * JOINT_WIDE), long - 2 * JOINT_WIDE)
            at = [(s + side * JOINT_WIDE / 2, e) for side, e in ((-1, low), (1, low), (1, high), (-1, high))]
            ring = [np.array([*(self.base[i] + d * self.along[i]), e + (JOINT_END if e == low else -JOINT_END)]) for d, e in at]
            found.append((ring, [normalised(bent[0] + (bent[1] - bent[0]) * d / long) for d, _ in at], JOINT_TONE))
        return found

    def corner(self, i, side, key, above):
        """The point of an outline's corner on one row. side is 0 for the wall before the corner, 1 for the one after."""
        i %= self.count
        one, two = self.outward[i - 1], self.outward[i]
        outs = [kind.out(key)[above] for kind in (self.kind[i - 1], self.kind[i])]
        if self.joined[i]:
            shift = outs[side] * (one + two) / (1 + one @ two)
        else:
            shift = np.linalg.solve([one, two], outs)
        return np.array([*(self.base[i] + shift), height(key, self.base[i])])

    def normal(self, i, end):
        """The wall's direction at one of its ends, smooth where the outline is a curve."""
        j = (i + end) % self.count
        found = normalised(self.outward[j - 1] + self.outward[j]) if self.smooth[j] else self.outward[i]
        return np.array([*found, 0.0])

    def side(self, i, end, low, high):
        """The upright edge of one wall between two of its rows, with every point its neighbour has there."""
        j, side = i + end, 1 - end
        other = self.kind[(j - 1) % self.count if end == 0 else j % self.count]
        between = [r for r in other.rows if low < r < high]
        points = [self.corner(j, side, low, 1)]
        points += [self.corner(j, side, r, above) for r in between for above in (0, 1)]
        points += [self.corner(j, side, high, 0)]
        inward = np.array([*self.along[i], 0.0]) * (1 - 2 * end)
        jogs = []
        for row, above, near in ((low, 0, points[0]), (high, 1, points[-1])):  # the neighbour's step, along this wall's own row
            extra, steps = self.corner(j, side, row, above), len(set(self.kind[i].out(row))) > 1
            jogs.append([extra] if not steps and (extra - near) @ inward > 1e-4 else [])
        return [*jogs[0], *points, *jogs[1]]

    def wall(self, i):
        kind, out = self.kind[i], np.array([*self.outward[i], 0.0])
        bent = [self.normal(i, end) for end in (0, 1)]
        for low, high in pairwise(kind.rows):
            left, right = self.side(i, 0, low, high), self.side(i, 1, low, high)
            upright = kind.out(low)[1] == kind.out(high)[0]
            normals = [bent[1]] * len(right) + [bent[0]] * len(left) if upright else None
            cells = self.joints(i, low, high) if toned(kind.paint(low))[0] in JOINTED and low >= MESH_FOOT else ()
            self.put(i, right + left[::-1], out, kind=kind, row=low, normals=normals, cells=cells)
        for row in kind.rows:
            below, above = kind.out(row)
            if below != above:
                loop = [self.corner(i, 1, row, 0), self.corner(i + 1, 0, row, 0), self.corner(i + 1, 0, row, 1), self.corner(i, 1, row, 1)]
                self.put(i, loop, (0, 0, below - above), kind=kind, row=row - 1e-6 if above < below else row)

    def jamb(self, i):
        """Closes the step between two walls on one line. Behind the edge of a gap's mesh the decks go on."""
        one, two = self.kind[i - 1], self.kind[i]
        if not self.joined[i] or one is two:
            return
        for low, high in pairwise(sorted({*one.rows, *two.rows})):
            a, b = one.out(low)[1] + one.out(high)[0], two.out(low)[1] + two.out(high)[0]
            if abs(a - b) < 1e-9:
                continue
            front = one if (a > b) != (GAP in (one, two) and low >= MESH_FOOT) else two
            way = np.array([*self.along[i], 0.0]) * (1 if a > b else -1)
            self.put(i, self.edge(i, low, 1) + self.edge(i, high, 0)[::-1], way, kind=front, row=low)

    def edge(self, i, row, above):
        """The level edge of a jamb, from one wall to the other, with the points where either of them steps."""
        ends = [self.corner(i, side, row, above) for side in (0, 1)]
        extra = [self.corner(i, side, row, 1 - above) for side in (0, 1)]
        way = ends[1] - ends[0]
        part = lambda p: (p - ends[0]) @ way / max(way @ way, 1e-12)
        return [ends[0], *sorted((p for p in extra if 1e-3 < part(p) < 1 - 1e-3), key=part), ends[1]]

    def roof(self):
        """The rim, which climbs from its white edge to a crest and leans down to the deck, and the deck, which falls to its middle."""
        turns = [i for i in range(self.count) if not self.straight[i]]
        ring = [tuple(self.base[i]) for i in turns]
        top = [np.array([*p, RIM]) for p in ring]
        lines = [top, *([np.array([*p, e]) for p in inset(ring, depth)] for depth, e in RIM_TOP)]
        deck, n = lines[-1], len(turns)
        for outer, inner in pairwise(lines):
            face = [normalised(np.cross(outer[(s + 1) % n] - outer[s], inner[s] - outer[s])) for s in range(n)]
            at = [normalised(face[s - 1] + face[s]) if self.smooth[turns[s]] else None for s in range(n)]
            for s in range(n):
                e = (s + 1) % n
                start, end = (face[s] if at[k] is None else at[k] for k in (s, e))
                points = [self.base[i % self.count] for i in range(turns[s], turns[e] + (self.count if e == 0 else 0) + 1)]
                along = [np.array([*p, RIM]) for p in points] if outer is top else [outer[s], outer[e]]
                normals = [start] * (len(along) - 1) + [end, end, start]
                fill(self.solid, [*along, inner[e], inner[s]], "roof_white", (0, 0, 1), normals=normals)
        low = {(round(u, 3), round(v, 3)) for u, v in MIDDLE}
        fall = lambda x, y: DECK_MIDDLE if (round(x, 3), round(y, 3)) in low else DECK
        self.solid.flat([p[:2] for p in deck], fall, "roof_white", loose=MIDDLE)

    def underside(self):
        loop = [self.corner(i, side, SKIRT, 0) for i in range(self.count) for side in (0, 1)]
        fill(self.solid, loop, "dark_gap", (0, 0, -1))

    def build(self):
        for i in range(self.count):
            self.wall(i)
            self.jamb(i)
        self.roof()
        self.underside()
        return self.solid


# ================================================================ road side: the screens
BOW = np.polynomial.Polynomial.fit(*zip(*SECTION), 4)


def section(e):
    """The v of a screen's outer face: one even bow, within 0.04 m of the brief's table.

    It runs on below the table for the first screen, whose foot leans back there as the lidar has it.
    """
    return float(BOW(e))


def screen_normal(p):
    lean = (section(p[2] + 0.01) - section(p[2] - 0.01)) / 0.02
    return normalised(np.array([0.0, -1.0, lean]))


def sheet(name, columns, tone):
    """A curved skin. columns holds u, the lowest and highest e of its face, how far it lies behind the section, and its cut-off."""
    solid, front, back = Solid(name), [], []
    for u, low, high, behind, cut in columns:
        rows = [low, *(e for e in SCREEN_ROWS if low + 0.15 < e < high - 0.15), high]
        front.append([np.array([u, section(e) + behind, e]) for e in rows])
        foot, head = low + FOOT_RISE, high - cut
        rows = [foot, *(e for e in SCREEN_ROWS if foot + 0.15 < e < head - 0.15), head]
        back.append([np.array([u, section(e) + behind + SCREEN_THICK, e]) for e in rows])
    look = {"material": "screen", "tone": tone, "uv": lambda p: (p[0] / (RIBS * RIB), p[2] / (RIBS * RIB))}
    for k, (one, two) in enumerate(pairwise(columns)):
        turned = two[3] - one[3]  # where the sheet turns forward to a tube, it faces sideways
        lean = screen_normal if abs(turned) < 1e-6 else lambda p, n=normalised(np.array([turned, one[0] - two[0], 0.0])): n
        zipper(solid, front[k], front[k + 1], facing=(0, -1, 0), normal=lean, **look)
        zipper(solid, back[k], back[k + 1], facing=(0, 1, 0), normal=lambda p, lean=lean: -lean(p), **look)
        for end, way in ((0, -1), (-1, 1)):
            corner = [front[k][end], front[k + 1][end], back[k + 1][end], back[k][end]]
            solid.face(corner, "screen", None, None, tone, (0, 0, way))
    look["uv"] = lambda p: (p[1] / (RIBS * RIB), p[2] / (RIBS * RIB))
    for end, way in ((0, -1), (-1, 1)):
        zipper(solid, front[end], back[end], facing=(way, 0, 0), normal=lambda p, w=way: np.array([w, 0.0, 0.0]), **look)
    return solid


def rail_curve(number):
    knots = RAILS[number]
    return spline(*zip(*knots)) if len(knots) > 2 else lambda u: float(np.interp(u, *zip(*knots)))


def places(number, start, end):
    """Where a screen's sheets and rail have points: close together where the wave turns sharply."""
    if number not in RAILS or number == 3:
        return [start, end]
    first = [u for u in np.arange(94, 112.5, 2.0) if start < u < end] if number == 1 else []
    begin = first[-1] if first else start
    return [start, *first, *np.linspace(begin, end, max(round((end - begin) / 4.0), 2) + 1)[1:]]


def build_screen(number, start, end):
    yield from build_edge(number, start, end)
    inner = (start + 0.06, end - 0.03)  # each sheet, tube and brace ends in a plane of its own
    foot, head, tone = SECTION[0][0], MESH_HEAD, SCREEN_TONES[number - 1]
    if number not in RAILS:
        yield sheet("upper sheet", [(u, foot, head, 0.0, 0.03) for u in inner], tone)
        return
    rail = rail_curve(number)
    first, last = RAILS[number][0][0], RAILS[number][-1][0]
    span = max(start, first), min(end, last)
    along = places(number, *span)
    lowest = lambda u: rail(u) + 0.02 if number == 1 and u < 113 else max(rail(min(max(u, first), last)) + 0.02, foot)
    ends = [u for u in (inner[0], *along[1:-1], *(p for p in span if inner[0] + 0.5 < p < inner[1] - 0.5), inner[1])]
    yield sheet("upper sheet", [(u, lowest(u), head, 0.0, 0.03) for u in sorted(ends)], tone)
    yield from build_lower(rail, inner, along, tone)
    path = [span[0] - RAIL_PAST, *along[1:-1], span[1] + (RAIL_LONG if number in LONG_RAILS else RAIL_PAST)]
    rings = []
    for u in path:
        e = float(rail(min(max(u, first), last)) + (rail(last) - rail(last - 0.5)) / 0.5 * max(u - last, 0))
        head, front = e + RAIL_HIGH, section(e + RAIL_HIGH / 2) - RAIL_OUT
        rings.append([(u, front, e), (u, section(e) + 0.03, e), (u, section(head) + 0.03, head), (u, front, head)])
    yield swept("rail", rings, "road_white")


def build_lower(rail, inner, along, tone):
    """The deeper sheet under the rail. Behind the edge tubes it turns forward to meet them, so no slit is left."""
    foot, least = SECTION[0][0], 0.35
    tall = lambda u: rail(u) + 0.30 - foot
    fine = np.arange(inner[0], inner[1] + 0.01, 0.1)
    held = [u for u in fine if along[0] - 0.04 <= u <= along[-1] + 0.04 and tall(u) > least]
    first, last = held[0], held[-1]
    columns = []
    for end, u, wide, way in ((inner[0] + 0.025, first, 0.06, 1), (inner[1] - 0.05, last, 0.14, -1)):
        columns += [(u, LOWER_BACK)] if abs(u - end) > 0.2 else [(end, 0.04), (end + way * wide, LOWER_BACK)]
    columns += [(u, LOWER_BACK) for u in along[1:-1] if first + 0.5 < u < last - 0.5]
    yield sheet("lower sheet", [(u, foot, foot + tall(u), behind, 0.10) for u, behind in sorted(columns)], tone * LOWER_TONE)


def build_edge(number, start, end):
    """The white tubes on a screen's two upright edges, and the braces that hold them off the decks."""
    for u, wide, way in ((start, TUBE_WIDE[0], 1), (end, TUBE_WIDE[1], -1)):
        foot = RAILS[1][0][1] if number == 1 and way == 1 else SECTION[0][0]
        rows = [foot, *(e for e in SCREEN_ROWS if e > foot + 0.1)]
        rows[0], rows[-1] = foot - 0.04, rows[-1] + TUBE_HEAD
        low, high = sorted((u, u + way * wide))
        rings = [
            [(low, v - TUBE_FRONT, e), (high, v - TUBE_FRONT, e), (high, v + TUBE_BACK, e), (low, v + TUBE_BACK, e)]
            for v, e in ((section(e), e) for e in rows)
        ]
        yield swept("edge tube", rings, "road_white")
        middle = u + way * BRACE_IN[way < 0]
        wall = min(middle, ROAD_END + 0.05)  # the last screen reaches past the corner of the decks
        bars = [(STRUT, STRUT - 0.2)]  # it falls to the wall, as in the photo
        for node in BRACE_NODES:
            bars += [(node + BRACE_FALL, node + 0.03), (node - BRACE_RISE, node - 0.03)]
        for tube_e, wall_e in bars:
            path = [(middle, section(tube_e) + TUBE_BACK - 0.02, tube_e), (wall, BRACE_WALL, wall_e)]
            yield tube("brace", path, BRACE / math.sqrt(2), "road_white", sides=4, across=(1, 0, 0))


# ================================================================ river side
def build_free_mesh():
    """The dotted mesh where it stands free before the notch, with the slit at its south end and posts behind it."""
    start = np.array(NOTCH[3])
    way = normalised(np.array(RIVER[0]) - start)
    out = np.array([-way[1], way[0]])
    at = lambda u: start + way * (u - start[0]) / way[0]
    beside = np.array(NOTCH[2]) - start  # the notch's slanted wall, which the mesh starts on; it ends on a wall along v
    slants = {MOUTH[0]: beside / (beside @ out), FREE_END: np.array([0.0, 1.0]) / out[1]}  # and it stops just short of the block
    t = FREE_THICK
    rings = []
    for u in (MOUTH[0], FREE_SLIT, FREE_END):
        aside = way * SEAM * (u == MOUTH[0])
        sideways = slants.get(u, out)
        spot = lambda d, at=at(u) + aside, sideways=sideways: at + sideways * d
        foot = lambda d, spot=spot: [(d, p[2]) for p in rows_up(*spot(d), SKIRT + 0.05, BROWN_TOP)]
        loop = [*foot(BROWN_IN), (0, 18.5), (0, MESH_HEAD + 0.02), (RAIL_PROUD, MESH_HEAD), (RAIL_PROUD, RAIL_TOP), (-t, RAIL_TOP), (-t, 18.5)]
        loop += foot(BROWN_IN - t)[::-1]
        rings.append([np.array([*spot(d), e]) for d, e in loop])

    def paint(k, i):  # edges of the loop: 6 and 10 are the mesh, before and behind, and 7 to 9 the rail over it
        if i in (6, 10):
            return "dark_gap" if k == 1 else "dot_mesh"
        return "white_steel" if i in (7, 8, 9) else "brown_wall"

    first = mesh_run(at(FREE_END)) + (at(FREE_END) @ way)
    yield swept("free mesh", rings, paint, uv=lambda p: ((first - p[:2] @ way) / DOT_TILE, p[2] / DOT_TILE))
    for u in FREE_POSTS:
        near, far, half = t + POST_BACK, t + POST_BACK + POST_THICK, POST_THICK / 2
        corner = [at(u) + way * s - out * d for s, d in ((-half, near), (half, near), (half, far), (-half, far))]
        yield standing("post of the free mesh", corner, [POST_TOP, POST_TOP, POST_TOP - 0.1, POST_TOP - 0.1], "concrete")


def standing(name, corners, tops, material, lows=(SKIRT,) * 4):
    """An upright bar over a small outline, with a height for the foot and for the top at each corner."""
    lines = [rows_up(*p, low, top) for p, low, top in zip(corners, lows, tops)]
    return swept(name, [list(ring) for ring in zip(*lines)], material)


def build_ledge():
    """The sloping ledge along the foot of the dotted mesh, across the mouth of the notch too."""
    path = [np.array(p, float) for p in (*river_bend(), NOTCH[3], *nose())]
    ways = [normalised(b - a) for a, b in pairwise(path)]
    outs = [np.array([w[1], -w[0]]) for w in ways]
    rings = []
    for k, p in enumerate(path):
        one, two = outs[max(k - 1, 0)], outs[min(k, len(outs) - 1)]
        rings.append([np.array([*(p + d * (one + two) / (1 + one @ two)), e]) for d, e in LEDGE])
    return swept("ledge", rings, "brown_wall")


# ================================================================ south end, notch and roof
def panelled(name, at, across, up, paint, facing, *, body="white_steel"):
    """A shallow closed box whose front is a grid of flush cells.

    at(depth, a, e) gives a point: depth 0 on the front and 1 on the back, a one of across, e one of up. paint(i, j) names a cell's
    material. facing is the front's outward direction.
    """
    solid, m, n = Solid(name), len(across) - 1, len(up) - 1
    point = lambda depth, i, j: np.array(at(depth, across[i], up[j]))
    for i in range(m):
        for j in range(n):
            corner = [point(0, i, j), point(0, i + 1, j), point(0, i + 1, j + 1), point(0, i, j + 1)]
            fill(solid, corner, paint(i, j), facing)
    fill(solid, [point(1, 0, 0), point(1, m, 0), point(1, m, n), point(1, 0, n)], body, -np.array(facing))
    for j, way in ((0, -1), (n, 1)):
        fill(solid, [point(1, 0, j), *(point(0, i, j) for i in range(m + 1)), point(1, m, j)], body, (0, 0, way))
    for i, other in ((0, 1), (m, m - 1)):
        loop = [point(1, i, 0), *(point(0, i, j) for j in range(n + 1)), point(1, i, n)]
        fill(solid, loop, body, point(0, i, 0) - point(0, other, 0))
    return solid


def build_room(parapet):
    """One white room on the south end: a shallow box on a parapet, with three dark windows as flush cells."""
    v0, v1 = ROOM_V
    space = (v1 - v0 - 3 * WINDOW[0]) / 4
    v = [v0, *(v0 + space * (i + 1) + WINDOW[0] * (i + part) for i in range(3) for part in (0, 1)), v1]
    e = [parapet - ROOM_SINK, parapet + WINDOW_SILL, parapet + WINDOW_SILL + WINDOW[1], parapet + ROOM_HIGH]
    at = lambda depth, a, z: (SOUTH[2][0] + (-0.05 if depth else ROOM_OUT), a, z)
    return panelled("white room", at, v, e, lambda i, j: "dark_gap" if j == 1 and i % 2 else "white_steel", (1, 0, 0))


def along_u(name, u, top, material, *, tone=1.0, low=SKIRT + 0.05):
    """A closed block along u under a line of (v, e), with its foot at low."""
    rings = []
    for x in u:
        first, last = rows_up(x, top[0][0], low, top[0][1]), rows_up(x, top[-1][0], low, top[-1][1])
        rings.append([*first, *(np.array([x, v, e]) for v, e in top[1:-1]), *last[::-1]])
    return swept(name, rings, material, tone)


def build_ends():
    for k in range(6):
        yield build_room(TOP_PARAPET - STOREY * k)
    for name, (u, top) in STAIRS.items():
        yield along_u(name, u, top, "concrete")


# ================================================================ the street's ground floor
def carried(name, u, loop, material, tone=1.0):
    """A closed bar along u with one section of (v, e)."""
    return swept(name, [[(x, v, e) for v, e in loop] for x in u], material, tone)


def square(u, v, wide, deep):
    """The corners of an upright bar, its two front ones first."""
    return [(u - wide / 2, v), (u + wide / 2, v), (u + wide / 2, v + deep), (u - wide / 2, v + deep)]


def build_street():
    """Columns, canopies and the entrance of the ground floor, whose bays are cut into the block."""
    front, back = COLUMN_TOP
    for u in STREET_COLUMNS:
        yield standing("street column", square(u, COLUMN_FRONT, COLUMN_WIDE, COLUMN_WIDE), [front, front, back, back], "concrete", [SKIRT + 0.05] * 4)
    for u in CANOPIES:
        yield carried("canopy", u, CANOPY, "white_steel")
    yield carried("low canopy", *LOW_CANOPY, "white_steel")
    for u in LOW_POSTS:
        corner = square(u, LOW_POST_V - LOW_POST_WIDE / 2, LOW_POST_WIDE, LOW_POST_WIDE)
        yield standing("post of the low canopy", corner, [16.38, 16.38, 16.43, 16.43], "white_steel")
    u0, u1 = ENTRANCE
    step = (u1 - u0 - BAR) / PANES
    across = [u0 + step * i + part for i in range(PANES + 1) for part in (0, BAR)]
    paint = lambda i, j: "white_steel" if i % 2 == 0 or j == 1 else "dark_gap"
    at = lambda depth, a, e: (a, ENTRANCE_V[depth], e)
    yield panelled("entrance", at, across, ENTRANCE_ROWS, paint, (0, -1, 0), body="dark_gap")


# ================================================================ on the roof
def post(name, u, v, thick, low, high):
    """A thin upright bar whose two ends are cut on the slant, since both lie hidden inside something."""
    slant = thick / 3
    corner = square(u, v - thick / 2, thick, thick)
    return standing(name, corner, [high - slant, high - slant, high, high], "white_steel", [low, low, low + slant, low + slant])


def build_plant():
    """Plant boxes, stair head and roof units: closed boxes whose tops fall a little."""
    v0, v1, v2 = PLANT_V
    line = [(v0, PLANT_TOP), (v1, PLANT_TOP - 0.05), (v1, PLANT_RIM), (v2, PLANT_RIM - 0.05)]
    for u in PLANT_U:
        yield along_u("plant box", u, line, "white_steel", tone=PLANT_TONE, low=BURIED)
    for u, (v0, v1), top in UNITS:
        yield along_u("roof unit", u, [(v0, top), (v1, top - 0.05)], "white_steel", tone=PLANT_TONE, low=BURIED)
    base = [np.array([*p, BURIED]) for p in STAIR_HEAD]
    top = [np.array([*p, STAIR_HEAD_TOP - fall]) for p, fall in zip(STAIR_HEAD, (0, 0, 0.05, 0.05))]
    yield swept("stair head", [base, top], "white_steel", PLANT_TONE)


def build_roof():
    """What stands on the deck. Every foot lies inside the block, on a slope that turns away from the field."""
    for solid in roof_shapes():
        for p in solid.points:
            if abs(p[2] - BURIED) < 1e-6:
                p[2] -= FOOT_SLOPE * (RIVER_MOST - p[1])
        yield solid


def roof_shapes():
    yield from build_plant()
    foot, head = COVER_HALF
    for u, top, v in COVERS:
        loop = [(u - foot, BURIED), (u + foot, BURIED), (u + foot, DECK_MIDDLE), (u + head, top), (u - head, top), (u - foot, DECK_MIDDLE)]
        yield swept("joint cover", [[(x, y, e) for x, e in loop] for y in v], "roof_white", COVER_TONE)
    high, low = SOLAR_TOP
    for start, end, v in SOLAR:
        for u in np.arange(start, end - SOLAR_WIDE, SOLAR_PITCH):
            loop = [(u, BURIED), (u + SOLAR_WIDE, BURIED), (u + SOLAR_WIDE, low), (u, high)]
            yield swept("solar row", [[(x, y, e) for x, e in loop] for y in v], "solar")
    for u, v, top in ANTENNAS:
        (wide, deep), thick = ANTENNA, ANTENNA_POST
        at = top - ANTENNA_HIGH
        yield standing("antenna", square(u, v - deep / 2, wide, deep), [top - 0.05, top - 0.05, top, top], "white_steel", [at] * 4)
        yield post("antenna's post", u, v, thick, BURIED, at + 0.08)
    for u, v, e in LAMPS:
        yield post("lamp's post", u, v, LAMP_POST, LAMP_FOOT.get(e, BURIED), e - 0.03)
        yield ball("lamp", (u, v, e), LENS, "obstruction_light")


# ================================================================ round ramps
def reach(ramp, across, radius):
    """Where a line across the link's direction meets a circle round the ramp."""
    axis = 0 if ramp.way > 0 else 1
    side = across - ramp.centre[axis]
    point = np.empty(2)
    point[axis], point[1 - axis] = across, ramp.centre[1 - axis] + math.sqrt(radius**2 - side**2)
    return point, math.degrees(math.atan2(*(point - ramp.centre)[::-1]))


def mouth(ramp):
    """The first and last turn, on the top storey, between which the outer wall is left out for the link."""
    found = [ramp.turn_at(reach(ramp, c, OUTER[1])[1]) for c in (ramp.link[0] + 0.9 * LINK_WALL, ramp.link[1] - 0.9 * LINK_WALL)]
    return (0.0, found[0]) if ramp.landing else (min(found), max(found))  # a landing opens as far as the end wall


def closed_turns(ramp):
    """The turns at the ends of the closed stretch, and the ramp's own points between them, on the top storey."""
    if not ramp.closed:
        return []
    first, last = sorted(ramp.turn_at(a) for a in ramp.closed)
    return [first, *(t for t in np.arange(0, 360, STEP) if first + 0.5 < t < last - 0.5), last]


def wall_runs(ramp):
    """The stretches of the outer wall, between the links' mouths and the closed stretch, into which it runs a little."""
    first, last = mouth(ramp)
    gaps = [(first + 360 * k, last + 360 * k) for k in range(LINKS)]
    if ramp.closed:
        start, *_, end = closed_turns(ramp)
        gaps += [(start + CLOSED_LAP + 360 * k, end - CLOSED_LAP + 360 * k) for k in range(TURNS)]
    cuts = [0.15, *(c for gap in sorted(gaps) for c in gap), 360.0 * TURNS - 0.15]
    return [(a, b) for a, b in zip(cuts[::2], cuts[1::2]) if b - a > 1]


def ramp_paint(turns, roofed, always):
    """Paint for a sweep round a ramp: its loop's edges in roofed lie open to the sky on the top turn, and are dark and lit under the next."""
    return lambda k, i: "deck_open" if i in always or (i in roofed and turns[k] >= 360) else "concrete"


def build_ramp(ramp):
    first, last = mouth(ramp)
    open_at = lambda t: any(first + 360 * k <= t <= last + 360 * k for k in range(LINKS))
    edges = [t + 360 * k for k in range(LINKS) for t in (first - 0.6, first, last, last + 0.6)]
    edges = [t for t in edges if 0.5 < t < 360 * TURNS]
    turns = sorted([4.5, *edges, *(t for t in np.arange(0, 360 * TURNS + 1, STEP) if all(abs(t - e) > 1 for e in edges))])
    foot, wall, (r0, r1) = RAMP_FOOT, RAMP_WALL, INNER
    rings = []
    for t in turns:
        tip = -0.03 if open_at(t) else 0.18  # the deck turns up at both walls, so that its hidden edges are not level
        rise = 0.20 * max(1 - t / 4.5, 0)  # and at the end wall
        loop = [(OUTER[0] + 0.15, tip + rise), (12.9, rise), (r1 + 0.7, rise - 0.05), (r1, rise + 0.10)]
        loop += [(r1, wall), (r0, wall - 0.06), (r0, foot), (13.0, -SLAB), (OUTER[0] + 0.15, -0.52)]
        rings.append([ramp.at(r, t, h) for r, h in loop])
    inward = ramp_paint(turns, (0, 1, 2, 3, 5), (6,))  # what its openings show: the deck, both sides of the inner wall and the ceiling
    yield swept(ramp.name + ", deck and inner wall", rings, inward, uv=lambda p: RAMP_SPOT)
    for a, b in wall_runs(ramp):
        ends = [t + 360 * k for k in range(TURNS) for t in closed_turns(ramp)[:: len(closed_turns(ramp)) - 1 or 1]]
        steps = [t for t in np.arange(0, 360 * TURNS + 1, STEP) if a + 1 < t < b - 1 and all(abs(t - e) > 0.5 for e in ends)]
        steps = [a, *sorted([*steps, *(e for e in ends if a < e < b)]), b]
        loop = [(OUTER[1], foot), (OUTER[1], wall), (OUTER[0], wall - 0.07), (OUTER[0], foot + 0.07)]
        rings = [[ramp.at(r, t, h) for r, h in loop] for t in steps]
        yield swept(ramp.name + ", outer wall", rings, ramp_paint(steps, (2,), ()), uv=lambda p: RAMP_SPOT)
    yield from build_ramp_posts(ramp, open_at)
    yield build_end_wall(ramp)
    for k in range(LINKS):
        yield from build_link(ramp, k)


def build_ramp_posts(ramp, open_at):
    """The upright parts of the outer wall: posts seen in its openings, and one closed stretch."""
    wide, thick = RAMP_POST
    for azimuth in RAMP_POSTS_AT:
        turn = ramp.turn_at(azimuth)
        closed = ramp.closed and ramp.closed[0] - 4 < azimuth < ramp.closed[1] + 4
        if open_at(turn) or closed:
            continue
        a = math.radians(azimuth)
        out, side = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
        near, far = OUTER[1] - 0.08 - thick, OUTER[1] - 0.08
        corner = [ramp.centre + r * out + s * wide / 2 * side for r, s in ((far, -1), (far, 1), (near, 1), (near, -1))]
        top = ramp.deck(turn)
        yield standing(ramp.name + ", post", corner, [top + 0.2, top + 0.2, top + 0.45, top + 0.45], "concrete")
    if ramp.closed:
        rings = []
        for turn in closed_turns(ramp):
            near, far = ramp.at(OUTER[0] + 0.08, turn, RAMP_WALL - 0.12), ramp.at(OUTER[1] + 0.03, turn, RAMP_WALL - 0.02)
            rings.append([*rows_up(far[0], far[1], SKIRT, far[2]), near, np.array([near[0], near[1], SKIRT])])
        yield swept(ramp.name + ", closed stretch", rings, "concrete")


def build_end_wall(ramp):
    """The upright wall across the deck where the ramp ends at the top."""
    a = math.radians(ramp.end)
    out, side = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)]) * ramp.way
    behind, before = 0.04 - END_WALL_THICK, 0.04  # the deck's end lies just inside it
    near, far = INNER[1] - 0.05, OUTER[0] + 0.05
    corner = [ramp.centre + r * out + s * side for r, s in ((near, behind), (far, behind), (far, before), (near, before))]
    tops = [END_WALL_TOP, END_WALL_TOP, END_WALL_TOP - 0.06, END_WALL_TOP - 0.06]
    return standing(ramp.name + ", end wall", corner, tops, "concrete", [ramp.deck(0) - 0.30] * 4)


def build_link(ramp, k):
    """The bridge from one storey of a ramp to the decks: a slab that meets both, between two walls."""
    axis = 0 if ramp.way > 0 else 1
    level = ramp.link_deck - STOREY * k

    def line(across, radius):
        """Both ends of a line along the link, with the ramp's own deck at the near one."""
        near, azimuth = reach(ramp, across, radius)
        turn = ramp.turn_at(azimuth)
        far = near.copy()
        far[1 - axis] = ramp.far
        return near, far, ramp.deck((turn if turn < 340 else 0) + 360 * k)

    low, high = ramp.link
    last = high - 1.9 if ramp.landing else high - 0.78
    rows = [line(c, 13.0) for c in (low + 0.1, *np.linspace(low + 0.78, last, 6))]
    rows += landing_rows(ramp, k) if ramp.landing else [line(high - 0.1, 13.0)]
    grid = []
    for i, (near, far, deck) in enumerate(rows):
        lift, under = (0.14, -0.50) if i in (0, len(rows) - 1) else (0, -SLAB)
        far[1 - axis] -= 0.025
        grid.append([np.array([*p, e + h]) for h in (lift, under) for p, e in ((near, deck + 0.04), (far, level))])
    yield plate(ramp.name + ", link", grid, "deck_open" if k else "concrete")  # the first lies open to the sky
    if ramp.landing:
        yield landing_wall(ramp, k)
    for c in (low,) if ramp.landing else (low, high - LINK_WALL):
        rings = []
        for x in (c, c + LINK_WALL):
            near, far, deck = line(x, OUTER[0] + 0.15)
            near[1 - axis] -= 0.05
            inner = RAMP_WALL - (0.05 if (x == c) != (c == low) else 0)
            loop = ((near, deck, RAMP_FOOT), (far, level, RAMP_FOOT), (far, level, inner), (near, deck, inner))
            rings.append([np.array([*p, e + h]) for p, e, h in loop])
        yield swept(ramp.name + ", link wall", rings, "concrete")


def before_mesh(u, gap):
    """The v of a point that lies a distance behind the free dotted mesh."""
    (u0, v0), (u1, v1) = NOTCH[3], RIVER[0]
    slope = (v1 - v0) / (u1 - u0)
    return v0 + slope * (u - u0) - gap * math.hypot(1, slope)


def landing_rows(ramp, k):
    """The link's slab from the end wall on to the dotted mesh: lines from its west wall to the decks."""
    u, inside, deck = LANDING_U + LINK_WALL / 2, LANDING_BACK + LINK_WALL / 2, ramp.deck(360 * k)
    rows = [(np.array([u, ramp.link[1] - 0.3]), np.array([ramp.far, ramp.link[1] - 0.3]), deck)]
    for gap in (inside + 0.68, inside):
        rows.append((np.array([u, before_mesh(u, gap)]), np.array([ramp.far, before_mesh(ramp.far, gap)]), deck))
    return rows


def landing_wall(ramp, k):
    """The wall round the landing: from the ramp's end wall to the mesh, then along the mesh to the decks."""
    level, start = ramp.link_deck - STOREY * k, ramp.link[1] - 1.2
    rings = []
    for u, v in ((LANDING_U, start), (LANDING_U, None), (ramp.far, None)):
        sides = [(u, LANDING_BACK), (u + (LINK_WALL if u == LANDING_U else 0), LANDING_BACK + LINK_WALL)]
        outer, inner = ((x, before_mesh(x, gap) if v is None else v) for x, gap in sides)
        loop = ((outer, RAMP_FOOT), (inner, RAMP_FOOT), (inner, RAMP_WALL - 0.05), (outer, RAMP_WALL))
        rings.append([np.array([*p, level + h]) for p, h in loop])
    return swept(ramp.name + ", landing wall", rings, "concrete")


def plate(name, grid, top):
    """A closed slab from rows of four points: near and far on top, near and far beneath. top paints its upper face and its near end."""
    solid = Solid(name)
    for a, b in pairwise(grid):
        end = a[0] - a[1]
        for (i, j), way, paint in (((0, 1), (0, 0, 1), top), ((0, 2), end, top), ((2, 3), (0, 0, -1), "concrete"), ((1, 3), -end, "concrete")):
            solid.face([a[i], a[j], b[j], b[i]], paint, [RAMP_SPOT] * 4, None, 1.0, way)
    for row, other in ((grid[0], grid[1]), (grid[-1], grid[-2])):
        solid.face([row[0], row[1], row[3], row[2]], "concrete", None, None, 1.0, row[0] - other[0])
    return solid


# ================================================================ pictures
def draw_ribs():
    """Level ribs of the screens: a grey that the paint multiplies, with a line at each groove, and the relief."""
    wide, high = RIB_PIXELS
    scale = high / (RIBS * RIB)
    at = [(k + 0.5) * high / RIBS for k in range(RIBS)]
    line = np.max([textures.line(high, p, (RIB_LINE / 2 - 0.004) * scale, 0.008 * scale) for p in at], axis=0)
    groove = np.max([textures.line(high, p, RIB_LINE / 2 * scale, RIB_SOFT * scale) for p in at], axis=0)
    groove = 0.5 - 0.5 * np.cos(np.pi * groove)
    whole = np.ones((high, wide))
    face = blend(textures.blank(wide, high, np.ones(3)), np.full(3, RIB_TONE), line[:, None] * whole)
    return face, textures.normal_map(-RIB_DEEP * groove[:, None] * whole, wide / scale, RIBS * RIB)


def draw_dots():
    """The one tile of the dotted mesh: dots alike in even rows, and an upright joint at its edge."""
    size, (across, up) = DOT_PIXELS, DOTS
    x, y = np.meshgrid(np.arange(size) + 0.5, np.arange(size) + 0.5)
    row = np.floor(y * up / size)
    aside = x * across / size - np.where(row % 2 == 0, DOT_SHIFT, 1 - DOT_SHIFT)
    distance = np.hypot((aside - np.round(aside)) * size / across, y - (row + 0.5) * size / up)
    joint = textures.line(size, 0, JOINT_WIDE / 2 * size / DOT_TILE - 0.5, 1.0)
    face = blend(textures.blank(size, size, to_linear(rgb(DOT_GROUND))), to_linear(rgb(DOT_GROUND) * JOINT_TONE), np.tile(joint, (size, 1)))
    cover = np.clip(DOT_WIDE / 2 * size / DOT_TILE - distance + 0.5, 0, 1)
    return to_srgb(blend(face, to_linear(rgb(DOT_PAINT)), cover))


def opening(high, soft):
    """How much of a storey's opening each row of a storey tile shows, 0 to 1. The tile begins at the parapet's top and wraps."""
    e = (np.arange(high) + 0.5) / high * STOREY
    inside_by = np.max([np.minimum(e - lap, OPENING - (e - lap)) for lap in (-STOREY, 0, STOREY)], axis=0)
    return np.clip(inside_by / soft + 0.5, 0, 1)


def draw_gap():
    """The decks seen through the mesh of a gap, one storey: colour, and the violet light, weaker where a band lies behind."""
    wide, high = GAP_PIXELS
    whole = np.ones((high, wide))
    face = blend(textures.blank(wide, high, rgb(GAP_BAND)), rgb(GAP_OPEN), opening(high, GAP_SOFT)[:, None] * whole)
    level = GAP_LIGHT_BAND + (1 - GAP_LIGHT_BAND) * opening(high, GAP_LIGHT_SOFT)
    light = to_srgb((level[:, None] * whole)[..., None] * np.array(GAP_LIGHT))
    return face, np.floor(light * 255) / 255  # rounded down, so that no pixel passes the brief's level


def draw_decks():
    """The light in an open deck: from the parapet up to the ceiling, with one lamp under it."""
    wide, high = DECK_PIXELS
    along, e = np.meshgrid((np.arange(wide) + 0.5) / wide * LAMP_STEP, (np.arange(high) + 0.5) / high * STOREY)
    # Over the ceiling the tile goes on with the weakest light, which a higher opening shows under its parapet's height.
    level = DECK_LIGHT_LOW + (1 - DECK_LIGHT_LOW) * np.clip(np.minimum(e / OPENING, (OPENING + 0.35 - e) / 0.20), 0, 1)
    distance = np.hypot(along - LAMP_STEP / 2, e - (OPENING - LAMP_DOWN))
    lamp = np.clip((LAMP_WIDE / 2 - distance) / 0.04 + 0.5, 0, 1)
    return to_srgb(blend(level[..., None] * np.array(DECK_LIGHT), np.array(LAMP_LIGHT), lamp))


def make_materials():
    ribs, relief = draw_ribs()
    gap, gap_light = draw_gap()
    picture = textures.image
    more = {
        "screen": {"base": picture("ribs", ribs), "normal": picture("ribs_relief", relief, data=True), "glow": SCREEN_LIGHT},
        "road_white": {"glow": SCREEN_LIGHT},
        "dot_mesh": {"base": picture("dots", draw_dots())},
        "gap_mesh": {"base": picture("gap", gap), "glow_image": picture("gap_light", gap_light)},
        "deck_open": {"glow_image": picture("deck_light", draw_decks())},
        "obstruction_light": {"glow": RED_LIGHT},
    }
    return {
        name: textures.material(name, colour, rough, reflection=shine, **more.get(name, {})) for name, (colour, rough, shine) in PAINT.items()
    }


# ================================================================ putting it together
def placed(solid):
    """Takes a shape from the brief's frame to the model's origin, and gives white steel and the lit white's level tops the roof's matt paint."""
    solid.points = [p - ORIGIN for p in solid.points]
    for t, (ids, material, uvs, normals, shades) in enumerate(solid.triangles):
        a, b, c = (solid.points[i] for i in ids)
        if material == "white_steel" or (material == "road_white" and normalised(np.cross(b - a, c - a))[2] > 0.95):
            solid.triangles[t] = ids, "roof_white", uvs, normals, [shade * MATT_TINT for shade in shades]
    return solid


def shapes():
    yield Block(outline()).build()
    for number, (start, end) in enumerate(SCREENS, 1):
        yield from build_screen(number, start, end)
    yield from build_free_mesh()
    yield build_ledge()
    yield from build_ends()
    yield from build_street()
    yield from build_roof()
    for ramp in RAMPS:
        yield from build_ramp(ramp)


def build():
    solids, totals = [], {}
    for solid in shapes():
        solids.append(placed(solid))
        totals[solid.name] = totals.get(solid.name, 0) + len(solid.triangles)
    for name, count in totals.items():
        print("PART", name, count, "triangles")
    return to_object("ksjc_rental_garage", solids, make_materials())


# ================================================================ measuring
LEVELS_LEFT = ()
FAR_V, FAR_RIVER, FAR_SOUTH, OVER = 40.0, 230.0, 440.0, 70.0  # where the rays start


class Site:
    """Asks the finished model questions in the brief's own frame."""

    def __init__(self, model):
        self.probe = measure.Probe(model)

    def ray(self, start, way, reach=1000.0):
        """The place, in u, v and e, and the material of what a ray meets."""
        hit = self.probe.hit(np.array(start) - ORIGIN, way, reach)
        return (hit[0] + ORIGIN, hit[1]) if hit else (np.full(3, math.nan), None)

    def down(self, u, v):
        return self.ray((u, v, OVER), (0, 0, -1))

    def river(self, u, e):
        """A level ray from the road toward the river."""
        return self.ray((u, FAR_V, e), (0, 1, 0))


def runs(places, holds):
    """How many separate stretches of a row of places there are where something holds."""
    held = [bool(holds(p)) for p in places]
    return sum(now and not before for before, now in zip([False, *held], held))


def measure_garage(path, out):
    model, report = glb.Glb(path), measure.Report()
    measure.standard(report, model, triangles=150000, side=512)
    corners = model.corners.reshape(-1, 3) + ORIGIN
    (u0, v0, e0), (u1, v1, e1) = corners.min(0), corners.max(0)
    for name, found, wanted in (
        ("least u", u0, 71.9), ("most u", u1, 413.0), ("least v, the low canopy", v0, 82.0), ("most v", v1, 188.8),
        ("highest, the lamps", e1, 47.25), ("lowest", e0, 8.3),
    ):  # fmt: skip
        report.near(f"gate 3, extent: {name}", found, wanted, 0.10)
    low = [p["triangles"] for p in measure.shells(model) if (model.corners[p["triangles"]][..., 2].min() + ORIGIN[2]) < 13]
    foot = max(model.corners[t][..., 2].min() + ORIGIN[2] for t in low)
    report.at_most("gate 3, the highest foot of a skirt", foot, 8.4)
    site = Site(model)
    measure_roof(report, site)
    measure_road(report, site)
    measure_slot(report, site)
    measure_river(report, site)
    measure_ends(report, site)
    measure_counts(report, site)
    measure_street(report, site)
    measure_foot_of_river(report, site)
    measure_on_roof(report, site)
    measure_dots(report, model)
    measure_light(report, model)
    measure_pictures(report, model, site)
    measure_manifest(report, out.parent, path)
    measure.hidden_levels(report, model, LEVELS_LEFT, spacing=1.0)
    report.write(out)
    return report


def measure_roof(report, site):
    edge = [site.down(u, ROAD_V + 0.05)[0][2] for u in (100, 200, 300, 380)]
    for u, e in zip((100, 200, 300, 380), edge):
        report.near(f"gate 4, rim 0.05 m behind the wall at u {u}", e, 41.03, 0.02)
        report.near(f"gate 4, its crest 0.5 m behind the wall at u {u}", site.down(u, ROAD_V + 0.5)[0][2], 41.30, 0.02)
        report.near(f"gate 4, rim 0.9 m behind the wall at u {u}", site.down(u, ROAD_V + 0.9)[0][2], 41.23, 0.02)
        meets(report, f"gate 4, white edge at u {u}, e 40.92:", site.river(u, 40.92), 1, wanted="roof_white", where=85.9)
        meets(report, f"gate 4, mesh under it at u {u}, e 40.75:", site.river(u, 40.75), 1, wanted="road_white", where=85.9)
    report.near("gate 4, rim: highest less lowest", max(edge) - min(edge), 0, 0.02)
    for u, v in ((120, 110), (230, 92), (396, 160)):
        report.near(f"gate 5, deck at u {u}, v {v}", site.down(u, v)[0][2], 40.355, 0.105)


def meets(report, name, hit, axis, *, wanted, where):
    """One ray: it has to meet the wanted material at the wanted place."""
    report.near(f"{name} meets {hit[1]}, wanted {wanted}, at", hit[0][axis] if hit[1] == wanted else math.nan, where, 0.10)


def measure_road(report, site):
    for u, e, v in ((200, 19, 84.65), (200, 27, 84.05), (200, 36, 84.55), (300, 27, 83.80)):
        meets(report, f"gate 6, bulge at u {u}, e {e}:", site.river(u, e), 1, wanted="screen", where=v)
    for number, (start, end) in enumerate(GAPS):
        middle = (SCREENS[number][1] + end) / 2
        meets(report, f"gate 7, gap {number + 1}:", site.river(middle, 30), 1, wanted="gap_mesh", where=85.85)
        u = SCREENS[number + 1][0] - 0.6
        v, name = site.river(u, 30)[0][1], site.river(u, 30)[1]
        report.near(f"gate 7, 0.6 m before screen {number + 2} meets {name}, at v", v if name in ("concrete", "deck_open") else math.nan, 86.30, 0.10)


def measure_slot(report, site):
    """The dark slot in the plain band, and the band on every side of it."""
    for u, e, wanted in ((188.0, 38.5, "dark_gap"), (188.0, 40.2, "road_white"), (187.0, 38.5, "road_white"), (188.9, 38.5, "road_white")):
        meets(report, f"slot in the band, at u {u}, e {e}:", site.river(u, e), 1, wanted=wanted, where=85.90)


def measure_river(report, site):
    first, second = site.ray((180, FAR_RIVER, 39), (0, -1, 0)), site.ray((180, FAR_RIVER, 37), (0, -1, 0))
    report.at_most("gate 9, over the free mesh a ray at e 39 flies on to v", first[0][1] if first[1] else math.nan, 110)
    meets(report, "gate 9, the free mesh at e 37:", second, 1, wanted="dot_mesh", where=160.0)
    bend = [*river_bend(), NOTCH[3], *nose()]
    for u in (130, 220, 340):
        k = next(i for i, (a, b) in enumerate(pairwise(bend)) if b[0] <= u <= a[0])
        a, b = np.array(bend[k]), np.array(bend[k + 1])
        way = normalised(b - a)
        spot = a + (b - a) * (u - a[0]) / (b[0] - a[0]) + 0.6 * np.array([way[1], -way[0]])
        report.near(f"gate 10, ledge at u {u}", site.down(*spot)[0][2], 18.42, 0.10)


def measure_ends(report, site):
    for e, wanted in [(e, "concrete") for e in (36.6, 32.9, 29.2, 25.5)] + [(e, "deck_open") for e in (38.5, 34.8, 31.1, 27.4)]:
        meets(report, f"gate 11, storey rule at e {e}:", site.ray((FAR_SOUTH, 147, e), (-1, 0, 0)), 0, wanted=wanted, where=402.3)
    for ramp, places in zip(RAMPS, (((180, 35.86), (270, 34.94), (0, 34.01)), ((90, 33.32), (180, 34.25), (270, 35.17)))):
        for azimuth, e in places:
            a = math.radians(azimuth)
            u, v = ramp.centre + 10 * np.array([math.cos(a), math.sin(a)])
            report.near(f"gate 12, {ramp.name} at azimuth {azimuth}", site.down(u, v)[0][2], e, 0.10)


def measure_counts(report, site):
    along = np.arange(86.6, 386, 0.05)
    report.near("gate 8, screens", runs(along, lambda u: site.river(u, 34.3)[1] == "screen"), 8, 0)
    report.near("gate 8, gap panels", runs(along, lambda u: site.river(u, 34.3)[1] == "gap_mesh"), 7, 0)

    def is_tube(u):
        place, name = site.river(u, 34.3)
        return name == "road_white" and place[1] < 85.0

    report.near("gate 8, edge tubes", runs(along, is_tube), 16, 0)
    rails = 0
    for start, end in SCREENS:
        hits = [(e, site.river((start + end) / 2, e)) for e in np.arange(14, 37, 0.02)]
        white = [e for e, (place, name) in hits if name == "road_white" and place[1] > 83.4]  # the canopies stand before that
        rails += bool(white) and 0.25 < white[-1] - white[0] < 0.45
    report.near("gate 8, rails", rails, 7, 0)
    room = lambda e: (lambda hit: hit[1] == "roof_white" and hit[0][0] > 402.4)(site.ray((FAR_SOUTH, 158.2, e), (-1, 0, 0)))
    report.near("gate 8, white rooms", runs(np.arange(17, 41, 0.05), room), 6, 0)
    report.near("gate 8, plant boxes", runs(np.arange(200, 380, 0.1), lambda u: site.down(u, 98)[0][2] > 45), 2, 0)
    slit = lambda u: (lambda hit: hit[1] == "dark_gap" and hit[0][1] > 160)(site.ray((u, FAR_RIVER, 30), (0, -1, 0)))
    report.near("gate 8, slits", runs(np.arange(165, 400, 0.05), slit), 2, 0)
    antenna = lambda e: lambda u: (lambda hit: hit[1] == "roof_white" and 87 < hit[0][1] < 88.3)(site.river(u, e))
    found = runs(np.arange(77, 82, 0.05), antenna(42.6)) + runs(np.arange(270, 320, 0.05), antenna(43.0))
    report.near("gate 8, antennas", found, 8, 0)
    glass = site.probe.glb
    lit = [p for p in measure.shells(glass) if glass.materials[glass.material[p["triangles"][0]]]["name"] == "obstruction_light"]
    report.near("gate 8, lamps", len(lit), 5, 0)


def measure_street(report, site):
    """The ground floor of the road side, in the brief's numbers and the ones read in the photos."""
    for name, u, e, wanted, v in (
        ("bay's back", 240, 16.0, "dark_gap", 87.6), ("pale fascia", 240, 17.6, "concrete", 86.1), ("beam", 240, 18.3, "concrete", 86.0),
        ("wall without bays", 155, 16.0, "concrete", 86.0), ("wall without bays", 109.5, 16.0, "concrete", 86.0),
        ("a column", 235.3, 16.0, "concrete", 85.89), ("north canopy", 195, 18.4, "roof_white", 82.9),
        ("main canopy", 305, 18.4, "roof_white", 82.9), ("low canopy", 336, 16.4, "roof_white", 82.0),
        ("a pane of the entrance", 299.8, 16.7, "dark_gap", 87.5), ("a bar of the entrance", 296.05, 16.7, "roof_white", 87.5),
    ):  # fmt: skip
        meets(report, f"street, {name} at u {u}, e {e}:", site.river(u, e), 1, wanted=wanted, where=v)
    for u, v, e in ((195, 82.95, 18.85), (305, 82.95, 18.85), (336, 84.0, 16.58)):
        report.near(f"street, top of the canopy at u {u}", site.ray((u, v, e + 1), (0, 0, -1))[0][2], e, 0.05)
    white = lambda e, least: lambda u: (lambda hit: hit[1] == "roof_white" and hit[0][1] < least)(site.river(u, e))
    along = np.arange(170, 350, 0.05)
    roofs = [u for u in along if white(18.4, 83)(u)]
    for name, found, wanted in (
        ("start of the north canopy", roofs[0], 184.2), ("end of it", max(u for u in roofs if u < 250), 210.8),
        ("start of the main canopy", min(u for u in roofs if u > 250), 289.8), ("end of it", roofs[-1], 322.0),
    ):  # fmt: skip
        report.near(f"street, {name}", found, wanted, 0.10)
    report.near("street, canopies", runs(along, white(18.4, 83)), 2, 0)
    report.near("street, posts of the low canopy", runs(along, white(15.6, 82.5)), 2, 0)
    column = lambda u: (lambda hit: hit[1] == "concrete" and hit[0][1] < 85.95)(site.river(u, 16.9))
    report.near("street, columns", runs(np.arange(112, 382, 0.05), column), 15, 0)
    bar = lambda u: (lambda hit: hit[1] == "roof_white" and hit[0][1] > 87)(site.river(u, 16.7))
    report.near("street, bars of the entrance", runs(np.arange(295, 319, 0.05), bar), 10, 0)
    report.near("street, floor of a bay at its front", site.ray((240, 86.25, 15.8), (0, 0, -1))[0][2], 14.73, 0.05)


def measure_foot_of_river(report, site):
    """The openings, piers and doors of the brown wall, and its line beside the first slit."""
    for u in (114, 151):
        across = np.array([-0.3813, 0.9244])  # square to the wall there, which runs from (91, 123.3) to (163, 153)
        wall = np.array([u, 123.3 + 0.4125 * (u - 91)])
        for e, wanted, depth in ((16.5, "dark_gap", 2.6), (17.9, "brown_wall", 0.1)):
            place, name = site.ray((*(wall + 3 * across), e), (*-across, 0))
            behind = (wall - place[:2]) @ across if name == wanted else math.nan
            report.near(f"river, wall at u {u}, e {e} meets {name}, wanted {wanted}, behind the mesh by", behind, depth, 0.05)
    beside = [site.ray((u, FAR_RIVER, 17), (0, -1, 0)) for u in (198.1, 198.5)]
    step = beside[1][0][1] - beside[0][0][1] - 0.4 * 0.41111
    report.near("river, step in the brown wall beside the first slit", abs(step), 0, 0.005)
    seen = []
    points = nose()
    for a, b in pairwise(points):
        a, b = np.array(a), np.array(b)
        out = normalised(np.array([(b - a)[1], -(b - a)[0]]))
        long = np.linalg.norm(b - a)
        for s in np.arange(0.02, long - 0.02, 0.02):  # clear of the bends, where the rays of two walls cross
            spot = a + (b - a) * s / long
            seen.append((site.ray((*(spot + 2 * out), 16.5), (*-out, 0), 4)[1], spot[1]))
    for name, wanted in (("mesh_band", 2), ("concrete", 3)):
        report.near(f"river, {name} on the nose at e 16.5, stretches", runs(seen, lambda s, name=name: s[0] == name and s[1] > 100), wanted, 0)
    doors = [v for name, v in seen if name == "mesh_band"]
    report.near("river, middle of the doors, v", (min(doors) + max(doors)) / 2, 113.0, 1.0)


def measure_on_roof(report, site):
    dark = lambda v: runs(np.arange(200, 392, 0.05), lambda u: site.down(u, v)[1] == "solar")
    for v, wanted in ((100, 49), (140, 110), (160, 115)):
        report.near(f"roof, solar rows at v {v}", dark(v), wanted, 0)
    for name, u, v, wanted, e in (
        ("solar row, high edge", 217.80, 140, "solar", 41.00), ("solar row, low edge", 218.66, 140, "solar", 40.85),
        ("lane between the fields", 290.0, 160, "roof_white", 40.35), ("joint cover", 187, 98, "roof_white", 40.74),
        ("joint cover", 291, 140, "roof_white", 40.79), ("stair head", 161.5, 137, "roof_white", 44.43),
        ("unit", 253.7, 96, "roof_white", 42.88), ("unit", 272.4, 109, "roof_white", 42.53), ("unit", 144.4, 131.4, "roof_white", 42.08),
        ("unit", 284, 102.2, "roof_white", 42.68), ("unit", 298, 102.2, "roof_white", 42.68), ("unit", 307, 102.7, "roof_white", 42.43),
        ("antenna", 78.3, 88.0, "roof_white", 43.3), ("antenna", 282.3, 88.2, "roof_white", 43.9), ("antenna", 311.9, 88.2, "roof_white", 44.4),
        ("lamp", 202.0, 86.4, "obstruction_light", 42.0), ("lamp", 284.2, 98.8, "obstruction_light", 47.25),
        ("lamp", 298.3, 98.8, "obstruction_light", 47.25), ("lamp", 384.0, 86.4, "obstruction_light", 42.65),
        ("lamp", 402.0, 172.6, "obstruction_light", 42.65),
    ):  # fmt: skip
        meets(report, f"roof, {name} at u {u}, v {v}:", site.down(u, v), 2, wanted=wanted, where=e)


# ---------------------------------------------------------------- pictures, light and the manifest
def picture_of(model, name, slot):
    """The number of the picture a material reads in one slot, or None."""
    made = model.materials[model.material_named(name)]
    found = made.get("pbrMetallicRoughness", {}).get(slot) or made.get(slot)
    return model.json["textures"][found["index"]]["source"] if found else None


def lab(linear):
    """CIE L*, a* and b* of linear colours, one to a row."""
    turn = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    x = np.asarray(linear, float).reshape(-1, 3) @ turn.T / turn.sum(1)
    x = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.column_stack([116 * x[:, 1] - 16, 500 * (x[:, 0] - x[:, 1]), 200 * (x[:, 1] - x[:, 2])])


def spots(mask):
    """The separate spots of a picture that wraps both ways: their middles and their numbers of pixels."""
    left, found, (high, wide) = {tuple(p) for p in np.argwhere(mask)}, [], mask.shape
    while left:
        start = left.pop()
        members, edge = [start], [start]
        while edge:
            r, c = edge.pop()
            for dr, dc in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                near = (r + dr) % high, (c + dc) % wide
                if near in left:
                    left.remove(near)
                    edge.append((r + dr, c + dc))
                    members.append((r + dr, c + dc))
        found.append((np.mean(members, axis=0) + 0.5, len(members)))
    return found


def measure_dots(report, model):
    """The dots of the river side: how many, how alike and how even, so that they can make no picture."""
    drawn = to_linear(model.picture(picture_of(model, "dot_mesh", "baseColorTexture")))
    size = drawn.shape[0]
    found = spots(drawn[..., 1] > (to_linear(rgb(DOT_GROUND))[1] + to_linear(rgb(DOT_PAINT))[1]) / 2)
    report.near("gate 13, dots in the tile", len(found), DOTS[0] * DOTS[1], 0)
    squares = np.zeros((6, 6), int)
    for middle, _ in found:
        r, c = (middle * 6 / size).astype(int) % 6
        squares[r, c] += 1
    # A sixth of a row of 19 dots holds 3 or 4 of them, and three of a square's six rows are alike, so 3 is the least there can be.
    report.at_most("gate 13, dots in 6 by 6 squares: most less fewest", int(squares.max() - squares.min()), 3)
    wide = [2 * math.sqrt(n / math.pi) for _, n in found]
    report.at_most("gate 13, width of the dots, px: widest less narrowest", max(wide) - min(wide), 1)
    report.near("gate 13, width of a dot, m", float(np.mean(wide)) * DOT_TILE / size, DOT_WIDE, 0.004)
    middle = drawn.mean((0, 1))
    report.near("gate 13, mean of the tile, L*", lab(middle)[0][0], lab(to_linear(rgb("#989CA0")))[0][0], 2)


def measure_light(report, model):
    """Which materials glow and how strongly, and how colourful the pictures are."""
    lit = {m["name"] for m in model.materials if "emissiveTexture" in m or max(m.get("emissiveFactor", (0, 0, 0))) > 0}
    wrong = lit ^ {"gap_mesh", "screen", "road_white", "deck_open", "obstruction_light"}
    report.near(f"gate 14, materials that glow or fail to, wrongly {sorted(wrong)}", len(wrong), 0, 0)
    glow = picture_of(model, "gap_mesh", "emissiveTexture")
    most = to_linear(model.picture(glow)).max((0, 1))
    for name, found, limit in zip(("red", "green", "blue"), most, (0.25, 0.225, 0.50)):  # the brief's own numbers, not the script's
        report.at_most(f"gate 14, brightest {name} of the gap's light", found, limit)
        report.at_least(f"gate 14, brightest {name} of the gap's light", found, 0.95 * limit)
    relief = picture_of(model, "screen", "normalTexture")
    for i in sorted(set(range(len(model.images))) - {glow, relief}):
        seen = lab(to_linear(model.picture(i)))
        report.at_most(f"gate 15, picture {model.json['images'][i].get('name', i)}: greatest C*", np.hypot(seen[:, 1], seen[:, 2]).max(), 12)
    report.at_most("brightest vertex colour", model.colours.max(), 1.0)


def measure_pictures(report, model, site):
    """Whether the pictures lie where they should: the gaps in step with the decks, the dots without a seam, the light under the ceilings."""
    look = measure.Look(model)

    def met(start, way):
        return site.probe.hit(np.array(start) - ORIGIN, way)

    def place(hit):
        weights = np.linalg.lstsq(np.column_stack(model.corners[hit[2]]), hit[0], rcond=None)[0]
        u, v = weights @ model.uvs[hit[2]]
        return u, 1 - v  # the file counts v from the top

    for number, (start, end) in enumerate(GAPS, 1):
        for e, paint in ((36.6, GAP_BAND), (34.8, GAP_OPEN), (25.5, GAP_BAND), (23.7, GAP_OPEN)):
            hit = met(((SCREENS[number - 1][1] + end) / 2, FAR_V, e), (0, 1, 0))
            report.at_most(f"gap {number} at e {e}, off {paint} by, of 255", measure.farthest(look.base(hit), rgb(paint)), 4)
    across = normalised(np.array([RIVER_SLOPE, -1.0, 0.0]))
    for name, u in (("notch's corner", 162.9), ("free stretch", 163.5), ("free stretch's end", 197.0), ("first slit's far side", 198.6)):
        hit = met((u - 20 * across[0], river_v(u) - 20 * across[1], 30), across)
        point = hit[0] + ORIGIN
        off = np.subtract(place(hit), (mesh_run(point[:2]) / DOT_TILE, point[2] / DOT_TILE))
        report.at_most(f"dots at the {name}, off their place by, m", np.abs(off).max() * DOT_TILE, 0.01)
    for name, start, way in (("south end", (FAR_SOUTH, 147), (-1, 0, 0)), ("notch", (186, 124), (1, 0, 0))):
        low, high = (look.glow(met((*start, e), way))[0] for e in (34.0, 35.62))
        report.near(f"light in the decks of the {name}, over the parapet", low, 0.25, 0.03)
        report.near(f"light in the decks of the {name}, under the ceiling", high, 0.50, 0.03)
    low, high = (place(met((300, FAR_V, e), (0, 1, 0))) for e in (26.0, 27.2))
    report.near("ribs of a screen in 1.2 m", (high[1] - low[1]) * RIBS, 4, 0.01)
    plain = to_linear(rgb(PAINT["road_white"][0])) * ROAD_BAND[1]
    joint = lambda u: look.base(met((u, FAR_V, 40.2), (0, 1, 0)))[1] < 0.96 * plain[1]  # over the dark slot
    report.near("joints of the plain band on the road side", runs(np.arange(86.6, 383.9, 0.012), joint), 81, 0)


def measure_manifest(report, out, path):
    """Installs the model into a copy of the mod folder, then every other entry again, and compares the folders."""
    here, draft = REPO / "scenery" / "KSJC", out / "draft" / "KSJC"
    shutil.copytree(here, draft, dirs_exist_ok=True)
    manifest.install(draft, "KSJC", path, ENTRY, version=VERSION)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("gate 16, entries of the other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("gate 16, entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    for entry in others:
        manifest.install(draft, "KSJC", draft / entry["modelFile"], entry)
    report.near("gate 16, the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)
    kept = after["version"] == before["version"] == MANIFEST_VERSION and after["cameraPosition"] == before["cameraPosition"]
    report.near(f"gate 16, version {after['version']} and the camera's place kept", int(kept), 1, 0)
    files = [p for p in here.iterdir() if p.name not in ("manifest.json", ENTRY["modelFile"])]
    changed = [p.name for p in files if p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"gate 16, other files whose bytes changed {changed}", len(changed), 0, 0)


# ================================================================ stills
def sun(bearing, high):
    return views.turn_of(bearing, AXIS), high


NOON, AFTERNOON, MORNING = sun(180, 55), sun(235, 40), sun(100, 35)
DAY, WIDE = {"exposure": -0.7}, {"size": (1920, 1080)}


def eye(u, v, e):
    """A camera's place or target."""
    return tuple(np.array([u, v, e]) - ORIGIN)


def look(at, to, light=AFTERNOON, **more):
    return {"eye": eye(*at), "target": eye(*to), "light": light, **WIDE, **DAY, **more}


def solved(at, turn, focal, size=(1920, 1080), **more):
    """A camera solved on a photo: turn holds its yaw, pitch and roll."""
    return {**views.photo(eye(*at), *turn, focal, size), "light": AFTERNOON, **DAY, **more}


PHOTO = (2636, 3428)
PHOTO_SHIFT = ((PHOTO[0] / 2 - 1297) / PHOTO[0], (2142 - PHOTO[1] / 2) / PHOTO[0])  # its optical centre lies off its middle
CAB = (175.0, -861.3, 40.0)
VIEWS = {
    "rg_01_cab": {**look(CAB, (240, 90, 32)), "terminal": True},
    "rg_01z_cab": {**look(CAB, (240, 90, 32), view=15), "terminal": True},
    "rg_01s_cab_south": {**look(CAB, (330, 90, 32), view=15), "terminal": True},
    "rg_02_airfield": {**solved((291.0, -328.0, 28.2), (91.15, 3.3, -2.03), 1858), "terminal": True},
    "rg_03_screens_2_4": solved((285.3, 61.9, 16.8), (159.97, 8.03, 1.11), 5429, PHOTO, shift=PHOTO_SHIFT),
    "rg_04_screens_5_8": solved((273.6, 37.3, 17.1), (51.36, 2.09, 1.28), 1687),
    "rg_04b_screens_4_8": solved((230.5, 33.5, 18.0), (48.46, 1.40, 1.69), 1685),
    "rg_05_south_end": look((438, 196, 16.5), (395, 145, 27), MORNING),
    "rg_06_nose": look((25, 60, 17), (90, 95, 28)),
    "rg_07_river": look((300, 222, 17), (230, 178, 28), MORNING),
    "rg_07b_river_notch": look((120, 170, 17), (190, 164, 27), MORNING),
    "rg_08_air_north": look((90, 225, 70), (190, 140, 26), MORNING),
    "rg_08b_air_south": look((480, 60, 60), (385, 125, 26), NOON),
    "rg_09_front": look((215, 50, 30), (200, 86, 28)),
    "rg_10_field": look((228, -215, 60), (228, 86, 30)),
    "rg_11_plan": {"eye": eye(235, 135, 300), "yaw": 90, "pitch": -90, "flat": 360, "size": (1920, 900), "light": NOON, **DAY},
    "rg_12_silhouette": {**look((200, -3000, 30), (230, 90, 30), view=10), "size": (1920, 400), "silhouette": True},
    "rg_c1_screen_top": look((286.5, 81, 41), (283.6, 85, 35), view=60),
    "rg_c2_screen_foot": look((287, 80, 20), (283, 85.5, 20.5), view=60),
    "rg_c3_rail_ends": look((142.5, 78, 27), (146.0, 85, 28), view=50),
    "rg_c4_south_link": look((415, 104, 48), (392, 137, 32), NOON, view=50),
    "rg_c4b_link_joint": look((391, 130, 42), (396.0, 138.6, 36.6), NOON, view=60),
    "rg_c5_notch": look((171, 176, 50), (186, 140, 32), NOON, view=60),
    "rg_c6_corner": look((412, 182, 30), (402, 171, 30), MORNING, view=60),
    "rg_c7_rooms": look((416, 150, 30), (402, 158, 31), MORNING, view=45),
    "rg_c8_nose_foot": look((68, 78, 22), (88, 88, 18), view=50),
    "rg_c9_ledge": look((205, 178, 26), (196.5, 166, 27), MORNING, view=70),
    "rg_d1_entrance": look((301, 52, 16), (304, 86, 17.5), view=60),
    "rg_d2_bays": look((248, 72, 16.2), (222, 88, 17), view=55),
    "rg_d3_north_canopy": look((222, 66, 17), (196, 86, 17), view=60),
    "rg_d4_openings": look((172, 172, 16.5), (150, 147, 16.5), MORNING, view=60),
    "rg_d5_doors": look((66, 124, 16.5), (77.5, 113, 16.5), MORNING, view=60),
    "rg_d6_roof_front": look((268, 74, 50), (292, 100, 41), view=60),
    "rg_d7_solar": look((196, 100, 47), (222, 125, 40), NOON, view=60),
    "rg_d8_corner_lamp": look((393, 78, 44), (384, 86.4, 41), view=45),
    "rg_d9_rim": look((205, 80, 42.5), (201, 86.5, 41), view=50),
    "rg_d10_slit": look((203, 176, 20), (198.2, 167, 19), MORNING, view=50),
    "rg_d11_south_corner": look((372, 66, 17), (381, 88, 18), view=60),
}
TERMINAL_AT = (-200.0, -122.0, 13.7 - ORIGIN[2])  # its origin stands at u 0, v -40; its zero lies on elevation 13.7


def neighbour():
    """Terminal B's finished model, which hides the garage's foot from the airfield."""
    before = set(views.bpy.data.objects)
    views.load(REPO / "scenery" / "KSJC" / "terminal-b.glb")
    found = [item for item in views.bpy.data.objects if item not in before]
    for item in found:
        item.location = [a + b for a, b in zip(item.location, TERMINAL_AT)]
    return found


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    terminal = neighbour()
    views.ground(height=13.8 - ORIGIN[2])
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            for item in terminal:
                item.hide_render = not view.get("terminal", False)
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--keep-going", action="store_true", help="end without an error when a measure fails, while shaping")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
        glb.slim(path, set(PAINT) - set(PICTURED))
    report = measure_garage(path, out / "rental-garage_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KSJC", "KSJC", path, ENTRY, version=VERSION)
    if report.failed and not wanted.keep_going:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
