"""KIAD control tower: every size, place and paint of the model, with its source.

Sources in the comments: "brief" is docs/modelling/briefs/kiad-tower.md, whose letters are the dossier's: L is lidar, M a photo
with a solved camera, F an estimate from a photo. S is an estimate settled in the brief, "chosen" a choice made here.
"""

import math
from typing import NamedTuple

import numpy as np

# ---------------------------------------------------------------- where it stands (brief)
AXIS = 95.7  # bearing of +X
LATITUDE, LONGITUDE = 38.939085, -77.448709
EYE = 93.0
# The app adds height to its own field elevation until it knows the ground it draws under the model, then heightAboveGround to that.
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 86.0, "heightAboveGround": EYE, "heading": 345.3}
REPLACES = ["way/1112600056", "way/1112600057", "way/983406424"]


class Level(NamedTuple):
    """An eight-sided outline: its height, and the distance from the axis to its straight (a) and its diagonal (b) sides."""

    z: float
    a: float
    b: float

    def off(self, back, z=None):
        """The outline moved in by the same distance on every side, at its own height or another."""
        return Level(self.z if z is None else z, self.a - back, self.b - back)


# ---------------------------------------------------------------- shaft and flare (brief)
SKIRT = -3.0
SHAFT = (6.31, 4.94)  # L
LEDGE, FLARE_FOOT, FLARE_HEAD = 68.25, 68.6, 76.0  # M, L
FLARE_FROM, FLARE_TO = (6.95, 5.55), (10.5, 10.76)
# The flare's curve is from + (to - from) (w t^m + (1 - w) t^n), t from 0 at its foot to 1 at its head. w, m and n are fitted to
# the brief's eleven levels, which it meets within 0.08 m: a curve through every one of them has lumps.
FLARE_CURVE = ((0.925, 1.695, 8.2), (0.941, 2.087, 12.0))
JOINT_TOP, JOINT_EVERY, FLARE_JOINT = 65.03, 3.766, 73.0  # M
UPRIGHTS = (-2.45, -0.95, 0.95, 2.45)  # on the diagonal sides (M)
HOLES, HOLE_Z, HOLE_SIZE = {0: (0.0,), 1: (-2.4, -1.2, 0.0, 1.2, 2.4)}, 70.85, 0.35  # straight and diagonal sides (M)
HOLE_ROW = (70.6, 71.1)  # the flat row of the flare that carries them (chosen)

# ---------------------------------------------------------------- collar (brief)
# The lowest band ends 0.12 m under the lip over it, whose underside so falls inward: a level one broke into dashes at 1 km.
LOW_LIP, LOW_BAND = (76.0, 76.35, 10.50, 10.76), (76.35, 78.78, 10.36, 10.64)
MID_LIP, MID_BAND = (78.90, 79.25, 10.72, 11.02), (79.25, 81.20, 10.62, 10.90)
STRIP = (81.23, 82.80, 10.15, 10.43)  # its foot lies on the band's top, which falls 3 cm outward
TOP_LIP, TOP_BAND = (82.85, 83.20, 10.72, 11.02), (83.20, 84.55, 10.62, 10.90)
STRIP_PANES = {0: (7, 4.1), 1: (6, 3.6)}  # panes, and how far from the middle they reach (M)
LOUVRE_HALF, LOUVRE_HEAD = 1.35, 78.45  # M
PARAPET_IN = Level(84.58, 10.0, 10.35)  # tan panels at a 10.0; the parapet of the balconies is 0.55 m thick
BALCONY_FLOOR, BALCONY_DEEP, UPRIGHT_WIDE, BACK_PANES = 84.10, 2.0, 0.5, 6  # S, M
PARAPET_LEAN = 0.10  # the balcony's floor begins 0.65 m behind the parapet's face (look guide, section 5)
SOFFIT, EAVE = 86.85, Level(87.40, 11.05, 11.30)
SHADE_ROW = 85.45  # the tan panels are darkened under the eave from here up (look guide, section 6)
RAILING_THICK, RAILING_FOOT, RAILING_TOP, RAILING_BACK = 0.06, 84.55, 85.50, 0.10
RAILING_PANES, RAILING_BAR, BALCONY_POST = 8, 0.05, 0.10  # the bar along its top is as wide as the posts between its panes
PIPE, PIPE_THICK = Level(87.35, 11.42, 11.70), 0.12
BRACKET, BRACKET_Z, RAIL_EVERY = 0.08, 87.30, 1.5
SKIRT_TOP, RIDGE = Level(90.40, 7.10, 6.15), 0.10
UPSTAND, UPSTAND_THICK, WALKWAY = 90.85, 0.15, 90.35
SLOPE, WALKWAY_RISE = 0.2, 0.95  # how steeply what lies hidden behind a wall slopes; the walkway's strip that rises to the upstand (chosen)
LOW_RAILS, RAIL = (91.12, 91.47), 0.06  # middles: the upper one's top is at 91.50

# ---------------------------------------------------------------- cab and roof (brief)
LEAN = math.tan(math.radians(14.5))  # wall, glass and fascia lie in one plane, through the rim
RIM = Level(97.0, 6.95, 6.17)
SILL, HEAD, RIM_THICK, DECK = 92.25, 94.74, 0.30, Level(95.83, 6.10, 5.40)
DECK_FALL = (0.40, 0.065)  # the deck's outer strip falls inward, or it would draw a line through the fascia (chosen)
POST_WIDE, POST_DEEP = 0.18, 0.12  # F
CEILING, CEILING_GAP, CEILING_RISE, CEILING_THICK, CEILING_SLOPES = 95.30, 0.60, 0.35, 0.08, (0.97, 0.50)  # thickness, slopes chosen
PENTHOUSE, ROOF_RAIL, ROOF_RAILS, ROOF_RAIL_EVERY = Level(98.70, 4.10, 4.10), 4.02, (99.3, 99.92), 1.6
PLATFORM, PLATFORM_TOP, PLATFORM_THICK, PLATFORM_LEG, PLATFORM_RAIL = 2.1, 99.5, 0.15, 0.12, 100.5
MAST, RADAR_FOOT, RADAR = 0.5, 101.2, (7.2, 0.35)
WHIP, WHIP_FOOT, WHIP_TIP, WHIP_TALL, WHIP_IN = 0.06, 96.5, 102.6, 103.9, 0.25  # M, D
TALL_WHIP = (-1.78, -6.95)  # S
LAMPS, LAMP_SIZE, LAMP_POST = ((-6.5, 0, 97.7), (6.5, 0, 97.7), (0, -3.9, 100.4), (0, 3.9, 100.4)), 0.5, 0.08  # S

# ---------------------------------------------------------------- base building and yard, in p and q (brief, L)
BASE_TURN = 5.05  # degrees from +X to the p axis, anticlockwise
BASE_FOOT = -3.03  # 3 cm under the shaft's, so that the two undersides do not lie in one plane
# The brief has the west walls of block and strip at -12.85 and -12.95. A step of 0.1 m showed from 40 m as a bright line that no
# photo has, so both stand between the two.
MAIN, WEST, PLANT = (-12.90, 6.15, -53.15, -11.1), (-12.90, -9.6, -11.1, 6.5), (11.65, 17.95, -31.7, -18.1)
NORTH_P, NORTH_Q, NORTH_LEG, NORTH_LEG_FROM = (-9.6, -6.0), (-11.1, 6.5), 0.6, 0.0
LOW_ROOF, LOW_ROOF_TOP = (-6.0, -3.0, -10.0, -3.3), 3.2
WALLS = [  # yard walls and the two pens, 0.3 m thick: from p, to p, from q, to q, top
    (17.2, 17.5, -52.9, -31.7, 3.1), (6.15, 8.0, -52.9, -52.6, 3.1), (11.0, 17.2, -52.9, -52.6, 3.1),
    (11.8, 17.5, -55.1, -54.8, 3.1), (11.8, 12.1, -58.5, -55.1, 3.1), (17.2, 17.5, -58.5, -55.1, 3.1),
    (11.8, 13.3, -58.8, -58.5, 3.1), (16.0, 17.5, -58.8, -58.5, 3.1),
    (11.2, 18.0, -11.4, -11.1, 3.5), (17.7, 18.0, -15.3, -11.4, 3.5),
]  # fmt: skip
COOLERS = [(8.5, 11.0, -49.5, -44.4, 2.4), (13.2, 15.7, -49.5, -44.4, 2.4), (8.7, 11.0, -36.1, -33.8, 2.2)]
CAP = 0.20  # pale head of the block walls (F, September 2006)
# Behind a parapet: its thickness, how far in the roof begins, and how far in it is no longer darkened. A roof that begins level
# close behind a wall draws dashes through it (look guide, section 5). For each roof: the parapet's top, the roof's height where it
# begins and where it is level, and how far behind the wall that is. The main roof falls far enough to be seen as one surface at 1 km.
PARAPET, ROOF_FROM, ROOF_SHADE = 0.30, 0.62, 2.0
ROOFS = {"main": (9.85, 9.55, 9.20, 7.6), "north": (8.6, 8.4, 8.3, 1.5), "west": (6.3, 5.15, 5.05, 1.5), "plant": (5.2, 4.55, 4.45, 1.6)}
DRAIN = (-10.2, -9.0, -50.0, -14.0)  # the strip of roof whose picture has the line
BAND, BAND_BARS, BAY, BAY_END = (4.90, 7.70), (5.85, 6.75), 1.53, 0.32  # M; the narrow panes at the corners show in ct-13 and ct-15
BAND_TO = {"west": (-19.17, 22), "east": (-17.0, 23)}  # q where the band ends, and its whole bays
NORTH_PANES = (0.65, 5.85, 4)  # the two upper rows again on the north-west part's west wall: from q, to q, panes (M)
SEAMS, BLOCK_TOP, BLOCK_TONE = (3.90, 8.75), 3.90, 0.85
# The west wall's lower windows, one in the middle of each bay, over one pale line (M, May 2007).
LOW_BAYS, LOW_WINDOW, LOW_WINDOW_Z, LOW_LINE_Z = (-49.77, -19.17, 20), 1.13, (1.65, 2.50), (1.40, 1.60)
SOUTH_WINDOW = [(-11.4 + 2.9 * k / 3, -11.4 + 2.9 * (k + 1) / 3, 1.0, 2.3, "window") for k in range(3)]  # F
SOUTH_DOORS = [*SOUTH_WINDOW, (-8.2, -7.2, None, 2.4, "entry"), (-5.3, -2.8, None, 2.6, "door"), (1.0, 2.2, None, 2.4, "door")]  # F

# ---------------------------------------------------------------- night (brief, S)
STRIP_LIT = {0: (4, 5), 3: (1, 2), 6: (2, 3)}  # panes counted from 1 on each side: 6 of 52
BAND_LIT = {"south": (6, 7, 8), "west": (3, 4, 5, 6, 15, 16), "east": (9, 10, 11, 12, 13)}  # whole bays counted from 1: 14 of 57

# ---------------------------------------------------------------- colours (brief, "Materials")
SHAFT_PAINT, COLLAR_PAINT, TAN, SKIRT_PAINT, CAB_PAINT = "#C9C5BC", "#D4CFC4", "#B2A591", "#7F858A", "#54585B"
CAB_SILL_COLOUR, CAB_HEAD_COLOUR, BAND_GLASS, BAR = "#14191C", "#2A3338", "#1E252A", "#B9BDBF"
RAILING_GLASS, BALCONY_CEILING = "#262E33", "#CEC6B8"  # the brief's #5E564B for the ceiling measured L* 10 in the app, which asks for 26 to 42
# Each glass: its roughness, how much it reflects seen squarely (2 is clear glass), and specularFactor, which alone counts at a slant.
# The brief's first figures, 0.10, 2.0, 0.3 and 0.50, 2.0, 0.3, gave a cab pane of L* 35 to 45 at 1 km and south panes of 26 to 34 at noon.
CAB_SHINE, BAND_SHINE = (0.10, 2.0, 0.08), (0.60, 1.5, 0.3)
BASE_PAINT, PALE, DARK, GREY, LAMP, DOOR = "#6A6D6E", "#D9D5CB", "#3A3C3E", "#7F858A", "#C4756F", "#8F9498"  # doors chosen, from May 2007
# Part of the wall's colour, and width in metres. The look guide's level joint is fainter, 0.92 and 0.03, but the photos of 2006
# and 2007 show the shaft's level lines as strong as its upright ones.
UPRIGHT_JOINT, LEVEL_JOINT = (0.88, 0.04), (0.88, 0.04)
BASE_SEAM = 0.90  # of the wall's colour: 0.88 measured 5.6 L* under the south wall, over the brief's 5
CAB_GLOW = [(0.044, 0.041, 0.038), (0.030, 0.028, 0.026)]
PANE_LIGHT, SILL_LIGHT = (0.328, 0.352, 0.40), 0.65  # at the head of strip and band, and the part of it at their sill
# The tile is nearly white and each concrete's paint multiplies it. A vertex colour cannot go over 1, so the paint is made lighter
# by what the tile and the panels' middle tone take off.
TILE_TONE, PANEL_TONE = 0.98, 0.965
PANEL_TONES = tuple(PANEL_TONE * t for t in (0.969, 0.990, 1.010, 1.031))  # 2 L* from first to last

# ---------------------------------------------------------------- images
# The tile holds two courses of the shaft. The lower one has four upright joints, the upper one none: it serves the narrow
# corners and the plain sides of the flare.
TILE, TILE_SIZE = 1024, 2 * JOINT_EVERY
SHEET_WIDTH, SHEET_HEIGHT, GUTTER, DENSITY = 1024, 2048, 8, 128
# Strips run the whole width of the sheet and wrap: from and to, in pixels from the bottom.
STRIPS = {
    "pale": (680, 744), "drain": (760, 914), "grey": (930, 994), "seam": (1010, 1130), "dark": (1146, 1210),
    "door": (1226, 1274), "wall": (1290, 1623), "block": (1639, 1895), "ceiling": (1911, 1975),
}  # fmt: skip
# Single pictures: left, foot, width and height in pixels.
TILES = {
    "bay": (8, 8, 196, 358), "bay lit": (220, 8, 196, 358), "back": (432, 8, 140, 352), "cab": (588, 8, 128, 318), "entry": (732, 8, 128, 307),
    "strip": (8, 382, 150, 200), "strip lit": (174, 382, 150, 200), "low": (340, 382, 115, 141), "glass": (472, 382, 64, 64),
    "louvre": (552, 382, 346, 269), "rail": (876, 8, 106, 122),
}  # fmt: skip
SEAM_EVERY, WALL_SEAM, COURSE, BLOCK_LONG, BLADE = 0.5, 1.25, 0.2, 0.4, 0.105

rng = np.random.default_rng(469)
