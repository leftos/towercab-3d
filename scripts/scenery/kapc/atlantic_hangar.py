"""KAPC Atlantic Aviation: the white hangar, its shops on the road side, the terminal under one long roof, and the canopy over the drive.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kapc/atlantic_hangar.py -- --out .tmp/scenery/kapc

    --out DIR      where the GLB, atlantic_hangar_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --break NAME   build it wrong on purpose, to see a check fail: "leaves" puts all door leaves in one plane, "shops" closes the shops'
                   open end, "beams" spaces the terminal's beams 5 m apart, "light" doubles the light of the washes

How it is painted: "dress" lays the ribs and the stone over the walls by their place in metres. All light at night is one picture: glass reads
its bay in it, and every other part that glows an even spot of it. Ribbed walls and stone read it through texture coordinates of their own, so
that a wall away from its lamps rests on one black spot and takes no light from its neighbours in the picture.

How it is put together: hangar, shops and terminal are each one closed shape from the roof to the skirt, with nothing across it inside: the
trim, the stepped leaves, the main door's recess and the chimney are parts of its skin. Shops and terminal run on a little into the
hangar. A wall is cut into its windows, doors and stone by one triangulation ("panel"), so that every opening is a flush cell and no edge
is open. Piers and posts are outlines stacked over one another; beams and bars are loops joined along a line. What carries something ends
inside it with a pointed top, so that no level face hides behind a wall. The GLB is then read back from disk and measured.

Axes: u is Blender's +X, from the ramp to the road (bearing 62.8); v is +Y, toward the terminal (332.8); h is up from the hangar's floor.
Metres. The origin is the middle of the hangar.

Sources in the comments: "brief" is docs/modelling/briefs/kapc-hangars.md. P is a published size, M measured on solved photos, F read off
photos, S settled in the brief without a source, "chosen" a choice made here.
"""

import argparse
import json
import shutil
import struct
import sys
from dataclasses import dataclass, field, replace
from itertools import pairwise
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, chain, ground_shade, inside, to_object
from common.textures import blend, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands (brief)
AXIS = 62.8  # bearing of +X
LATITUDE, LONGITUDE = 38.2167858, -122.2725093
SKIRT = -5.0
# The feet of what stands inside or beside something else lie lower, so that no two lie in one plane; cells end just over them (chosen).
BODY_SKIRT, STONE_SKIRT, PIER_SKIRT, CELL_FOOT = -5.03, -5.06, -5.09, -4.9
SUNK, STONE_SUNK = 0.03, 0.06  # how far walls and roofs run on into what they meet; the stone farther, for the same reason

# ---------------------------------------------------------------- hangar (brief, "Hangar")
HALF_U, HALF_V = 22.86, 39.62  # P: 150 by 260 ft
RIDGE, SLOPE = 13.45, 0.0631  # M
TRIM, TRIM_OUT = 0.30, 0.06  # F
CAP_WIDE, CAP_HIGH, CAP_RIM = 0.6, 0.12, 0.08  # F; the height of its sides, chosen
DOOR, HEAD = 34.5, 8.53  # M; I: 28 ft
LEAVES, LEAF_IN = 10, (0.60, 1.00, 1.40, 1.80, 2.20)  # M; S, from each jamb to the middle
HEAD_RISE = 0.10  # brief: the head's underside, from the front to the deepest leaf
SEAM, SEAM_TONE = 0.14, 0.70  # brief: the line between the middle pair of leaves
HEAD_BAND, HEAD_BAND_TONE = 0.50, 0.55  # M: the tan-grey rail along the top of every leaf, in the day photo and both films
# The steps between leaves and the jambs, by the way they face along v. South as in the brief. North they lie in shade nearly all day, and at
# the same tone they were black slits; the day photo has them pale, L* 64 beside a leaf of 88 (pixel 666, 520).
STEP_TONE = {1: 1.0, -1: 0.60}
# F: the day photo has a dark line at every joint. It is drawn on the leaves, half on each: a step seen on edge is too thin to draw evenly.
FLOOR_OUT, FLOOR = 0.12, (0.30, 0.25)  # S: before the front, and its height at the leaves and outside
FLOOR_TONES = (0.16, 0.45)  # its top and its front, of the wall's white: near black, it drew a line under the whole door
# F: the day photo shows stone beside the door, its top 5.5 m under the head of the opening (pixels 795 to 810 by 582, at 18.4 pixels a metre),
# as high as on the terminal's ramp wall. The north end is taken to be the same.
FRONT_STONE = 3.05
DOOR_LAMPS, DOOR_LAMP_H = (27.65, 10.2, -7.9, -26.5), 9.35  # M
DOOR_LAMP, DOOR_LENS = (0.6, 0.45, 0.20), (0.5, 0.33)  # M: wide, high, deep; the lens chosen
FRONT_LOUVRE = ((-36.8, -35.6), (6.5, 7.6))  # M
ROAD_LOUVRE = ((19.4, 20.3), (9.0, 9.95))  # M
HIGH_WINDOWS, HIGH_WINDOW, HIGH_STEP, HIGH_H = 8, (-30.2, -25.47), 7.93, (6.0, 7.95)  # M
PIPES, PIPE, PIPE_H, PIPE_TONE = (20.8, 5.8, -7.0, -21.5), 0.25, (6.95, 10.55), 0.85  # M; they start inside the terminal's roof
HANGAR_ROWS = (*GROUND_ROWS, FRONT_STONE)  # heights at which all its walls and leaves are cut, as they share their corners
# M; F: the stone goes round the corner to the terminal (dusk photo, pixels 589 to 622 by 286). Its narrow top falls outward, since a level
# ledge draws dashes from above (docs/modelling/kapc.md).
CORNER_STONE_V, CORNER_STONE_OUT, CORNER_STONE_H = 24.5, 0.10, (2.79, 2.70)
CORNER_DOOR = ((37.3, 38.3), 2.15)  # M
NORTH_LAMP = (22.0, 3.60)  # M, u and h: the dusk photo, pixel 599, 268

# ---------------------------------------------------------------- shops (brief, "Shops")
SHOP_U, SHOP_V = 29.7, (-23.8, 24.5)  # M
SHOP_ROOF_U, SHOP_ROOF_V = 31.0, (-32.0, 27.7)  # M
SHOP_ROOF_H, SHOP_THICK = (4.40, 3.95), 0.30  # M: at the hangar and at the eave
SHOP_POSTS, SHOP_POST = ((30.6, -31.6), (30.6, -27.8)), 0.20  # S
SHOP_STONE = 0.95  # M
SHOP_DOORS = (  # M
    (-18.6, -17.3), (-9.9, -8.5), (-6.8, -5.6), (-2.2, -1.3), (2.3, 3.1), (10.0, 10.9), (14.5, 15.3), (18.9, 19.7), (20.25, 21.0),
)  # fmt: skip
SHOP_DOOR_H = 2.1  # M
SHOP_PANE, SHOP_PANE_H = (0.44, 0.90), (0.25, 2.00)  # F: a dark leaf with a narrow pane, in parts of its width from the south
SHOP_LAMPS, SHOP_LAMP_H = (-21.8, -3.6, 11.5, 22.0), 3.52  # M; right under the eave, where the dusk photo has their light (3.6 to 3.8)
SHOP_NORTH_LAMP = (26.4, 3.50)  # M, u and h: the dusk photo, pixel 369, 268
SHOPS_LIT = (6, 7, 8)  # brief: one door in three; the northern three together, those that show light in the dusk photo

# ---------------------------------------------------------------- terminal (brief, "Terminal")
# M: the road edge from two points of the dusk photo, one on the hangar's north wall (597, 190), one on the roof's slope (1030, 193.5).
ROOF_U, ROOF_V, ROOF_SOUTH = (-30.05, 22.1), 61.5, 38.0
ROOF_H, ROOF_FALL, EDGE = 7.35, 0.0686, 0.65  # M
SOFFIT_RISE, SOFFIT_IN = 0.05, 0.75  # brief; over what width it rises, chosen: before the ramp wall's south end
BEAMS, BEAM_STEP, BEAM_FIRST = 9, -6.2, 20.0  # M
BEAM, BEAM_V, BEAM_FOOT = 0.31, 61.45, 4.90  # M; narrower than its head, so that no two sides lie in one plane
# M: six upright heads stand before the roof's edge in the dusk photo. Their place along v, and their top at its two ends.
BEAM_HEAD, BEAM_HEAD_V, BEAM_HEAD_TOP = 0.35, (61.40, 61.60), (5.72, 5.66)
OUTER_V, RAMP_U, RAMP_SOUTH = 59.5, -24.5, 38.8  # M
# M: the dusk photo shows the outer corner of the road wall at pixel 778, 289, its foot at 778, 362 and the end of the wall behind it at
# 867, 289. With the entrance at u 13.5 that puts the wall at u 20.0 and the corner at v 49.1.
ROAD_U, ENTRANCE_U, ROAD_END = 20.0, 13.5, 49.1
ROAD_STONE, ROAD_WINDOW = 2.65, ((43.15, 47.4), (0.7, 2.6))  # M, the window moved with its wall
RAMP_STONE, RAMP_STONE_HIGH, RAMP_STONE_V = 1.3, 3.05, 48.9  # M
RAMP_WINDOWS, RAMP_WINDOW_H = ((45.8, 47.9), (39.4, 45.1)), (1.30, 3.00)  # M
RAMP_LAMPS, WALL_LAMP_H = (44.6, 39.2), 4.05  # M
MAIN_DOOR, MAIN_IN, MAIN_UNDER = (50.6, 56.8), 0.5, 0.02  # M; F: the frame runs up to the roof (dusk film), this far under it to keep off it
MAIN_FRAME, MAIN_BOARD, BOARD_IN = 0.5, (4.30, 5.05), 0.2  # M; the board's place in the depth chosen
MAIN_SILL = 0.27  # chosen: 3 cm under the floor before it
OUTER_GLASS = ((8.1, 12.9), (-4.4, 0.4), (-10.8, -6.0), (-23.2, -18.4))  # M; the last from the photo of October 2025, pixel 4020, 1590
# M: the dusk photo shows stone up to the windows' foot along this wall and round to the entrance (pixels 1099 to 1279 by 336 to 320).
OUTER_STONE = 0.90
OUTER_LOW_GLASS, OUTER_ROWS = (1.5, 6.5), ((0.9, 3.65), (3.95, 4.80))  # M
OUTER_LAMPS, OUTER_LAMP_H = (7.0, 0.9, -4.9, -11.3), 3.9  # M
CHIMNEY_U, CHIMNEY_V = (-16.7, -11.7), (58.6, 60.1)  # M; F: its stone runs down to the ground before the outer wall, as in both photos
CHIMNEY_TOP, CHIMNEY_CAP, CAP_PROUD, CAP_POINT = 7.70, 0.35, 0.10, 0.20  # M, F; F: a low hip over the cap, in both photos
# M, the dusk photo: doors at v 50.9 to 54.7, head 3.1 (pixels 903 to 978 by 279); the glass above them from 4.0 to 4.85, as the upper row
# of the outer wall, out to v 56.35 (pixels 918 to 1015 by 238 to 259); beside the pier's post a narrow light.
ENTRANCE, ENTRANCE_DOORS, ENTRANCE_HIGH = (50.6, 56.35), ((50.9, 54.7), 3.1), (4.0, 4.85)
ENTRANCE_LIGHT = ((55.2, 56.35), (0.9, 3.65))
RAMP_FLOOR_U, RAMP_FLOOR_V, RAMP_FLOOR = (-30.0, -24.5), (38.0, 61.4), (0.22, 0.30)  # S
PIER_NOTCH = 0.05  # chosen: how far that floor runs on into the ramp corner's pier
# M: 1.22 m wide in the dusk photo with a slab a little wider on top, not the brief's 1.4 (the nearest pier: pixels 501 to 577).
PIER, PIER_SLAB, POST = 1.22, (1.32, 0.10), 0.45
CORNER_PIERS = ((-29.5, 59.0, 3.1), (20.85, 59.5, 2.9))  # M
WALL_LAMP, WALL_LENS = (0.30, 0.30, 0.18), (0.22, 0.22)  # F, chosen

# ---------------------------------------------------------------- drive canopy (brief, "Drive canopy")
PIERS_U, PIERS_V, PIER_TOP, POST_TOP = (24.1, 37.65), (51.6, 57.5), 1.85, 3.75  # M
DRIVE_BEAM_U, DRIVE_BEAM, DRIVE_BEAM_H = (23.0, 39.3), 0.4, (3.72, 4.23)  # M
BEAM_SLANT = 0.15  # F: the beams' ends lean, longer above than below
CANOPY_U, CANOPY_V, CANOPY_H, CANOPY_THICK = (22.9, 39.0), (50.0, 54.6, 59.3), (4.74, 5.08, 4.74), 0.30  # M
# F: the bars' ends in the dusk photo, one every 3.45 m; 0.07 deeper than the brief, to rest on the beams.
BARS, BAR, BAR_DEEP, BAR_IN = (23.3, 26.75, 30.2, 33.65, 37.1), 0.15, 0.37, 0.15
# Brief: six flat lenses. F: five of them stand in the dusk photo; the sixth, in the next bay, is chosen.
SOFFIT_LENS, SOFFIT_LENSES = 0.20, ((38.5, 50.55), (38.5, 52.2), (38.45, 53.4), (37.9, 53.8), (35.8, 50.6), (32.35, 50.6))

# ---------------------------------------------------------------- materials
# Square on the glass reflects 3.5 times as much as paint. As a plain factor that made it take the sky's grey at a slant, so the colour carries it.
GLASS_FACTOR, GLASS_SQUARE_ON = 0.3, 3.5
# Name, colour, roughness, reflection (brief, "Atlantic: ten"; white, roof, stone and glass as measured in the app).
PAINTS = {
    "ribbed": ("white_ribbed", "#EAEBE9", 0.55, 1),
    "plain": ("white_plain", "#EAEBE9", 0.60, 1),
    "roof": ("roof_grey", "#CACED1", 0.90, 1),
    "trim": ("trim_grey", "#B6B4B0", 0.60, 1),
    "stone": ("stone", "#DBD3C4", 0.90, 1),
    "beam": ("beam_dark", "#6A6662", 0.70, 1),
    "timber": ("timber", "#86664F", 0.70, 1),
    "glass": ("glass_lit", "#FFFFFF", 0.12, GLASS_FACTOR),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "lamp": ("lamp_lens", "#D9DAD8", 0.40, 1),
}
NO_PICTURE = ("roof", "trim", "plain", "dark")
WALL = "wall"  # a cell with this paint has the paint its wall has at that place
NO_GROUND = ("glass", "lamp")  # no darkening at the ground on these (brief)
EAVE_TONE, EAVE_REACH = 0.80, 1.5  # brief: walls under a roof, and how far down the shade reaches
SOFFIT_TONE = 0.80  # look guide


# ---------------------------------------------------------------- pictures. Lengths in metres
PIXELS = 512
RIB_TILE, RIBS, RIB_WIDE, RIB_SOFT, RIB_DEEP = 4.88, 16, 0.045, 0.03, 0.006  # brief: 0.305 apart; the rest F and chosen, for slopes near 0.25
STONE_TILE, BLOCK, JOINT, JOINT_TONE, JOINT_DEEP = 4.80, (0.40, 0.20), 0.016, 0.92, 0.004  # brief; the blocks stand in one grid (dusk photo)
BLOCK_TONE, GRAIN = 0.974, 0.0008  # 2 L* between the lightest block and the darkest; the rough face, chosen
TILED = {"ribbed": RIB_TILE, "stone": STONE_TILE}
SILL, TOP_OF_PANE, FRAME, BROWN = "#232B30", "#2A3338", "#17191B", "#3A2E24"  # look guide; F: frames L* 8 to 12 beside a wall of 92

# ---------------------------------------------------------------- light at night, linear (brief, "Night"; look guide, section 7)
WARM, NEUTRAL, COOL = np.array((1.0, 0.70, 0.40)), np.array((1.0, 0.84, 0.64)), np.array((0.82, 0.88, 1.0))
# The app's curve takes the lowest channel off a weak light, which turned the warm row to mustard on the screen. So the weak ones are written
# nearly neutral, each no stronger in red than the brief's level, and reach the screen warm (look guide, section 3).
TIMBER_LIGHT = 0.60 * to_linear(rgb(PAINTS["timber"][1]))[0] * np.array((1.0, 0.76, 0.64))
CEILING_LIGHT = np.array((0.30, 0.19, 0.12))  # the brown ceiling behind the glass over the entrance
AT_SILL = 0.65  # look guide: a pane's light at its sill, of that at its head
WASH, WASH_REACH, WASH_WHITE = (0.12, 0.15), 2.5, np.array((1.0, 0.98, 0.94))  # over the door and elsewhere; nearly the wall's own white
STONE_WASH = 0.60  # what the stone gives back of a wash, beside the wall's white


@dataclass(frozen=True)
class Tile:
    """A bay of glass in the picture: its box in pixels from the lower left, its size, its bars (place and width) and its light."""

    box: tuple
    size: tuple
    uprights: tuple = ()
    levels: tuple = ()
    light: tuple = (0.0, 0.0, 0.0)
    odd: tuple = ()  # (number of a light from the left, its light, its colour by day or None)
    frame: float = 0.09


FOUR_LIGHTS = ((1.18, 0.06), (2.365, 0.20), (3.55, 0.06))  # F, dusk photo: two pairs with a wide post between them
BAY = ((1.2, 0.14), (2.4, 0.07), (3.6, 0.14))  # F, dusk photo: one, two and one
TILES = {
    "entrance": Tile((0, 0, 218, 80), (3.8, 3.1), ((0.95, 0.08), (1.9, 0.12), (2.85, 0.08)), ((2.35, 0.10),), 0.50 * NEUTRAL),
    "main": Tile((220, 0, 292, 80), (5.2, 4.03), ((1.3, 0.08), (2.6, 0.12), (3.9, 0.08)), ((2.2, 0.10),), 0.15 * NEUTRAL),
    "lower": Tile((0, 80, 512, 80), (4.8, 2.75), BAY, ((1.9, 0.08),), 0.50 * NEUTRAL),
    "upper": Tile((0, 160, 248, 32), (4.8, 0.85), BAY, (), 0.50 * NEUTRAL),
    "above": Tile(
        (252, 160, 260, 32), (5.75, 0.85), ((0.65, 0.08), (1.9, 0.08), (3.2, 0.08), (4.55, 0.20)), (), 0.50 * NEUTRAL,
        tuple((k, CEILING_LIGHT, BROWN) for k in (1, 2, 3)),
    ),
    "six": Tile((0, 192, 512, 48), (5.7, 1.7), tuple((0.95 * k, 0.07) for k in range(1, 6)), (), 0.10 * WASH_WHITE),
    "high": Tile((0, 240, 512, 60), (4.73, 1.95), FOUR_LIGHTS, ((0.9, 0.07),), 0.45 * COOL),
    "high_warm": Tile((0, 300, 512, 60), (4.73, 1.95), FOUR_LIGHTS, ((0.9, 0.07),), 0.45 * COOL, ((1, 0.45 * WARM, None),)),
    "road": Tile((0, 360, 512, 60), (4.25, 1.9), ((1.06, 0.06), (2.125, 0.24), (3.19, 0.06)), ((0.95, 0.07),), 0.50 * NEUTRAL),
    "single": Tile((0, 420, 120, 88), (2.1, 1.7), (), (), 0.10 * WASH_WHITE),
    "shop_lit": Tile((122, 420, 44, 88), (0.41, 1.75), light=0.25 * NEUTRAL, frame=0),
    "shop_dark": Tile((168, 420, 44, 88), (0.41, 1.75), frame=0),
    "narrow": Tile((214, 420, 60, 88), (1.15, 2.75), (), ((1.9, 0.08),), 0.50 * NEUTRAL),
}  # fmt: skip
WARM_WINDOWS = (2, 4)  # the third and the fifth from the south, as in the dusk photo: two lights in 32
WASHES = {"door": (276, 420, 44, 88), "wall": (322, 420, 88, 88)}  # each on black, the lamp in its middle; the door's lies half as wide
WASH_MARGIN = 6  # pixels of black round a wash
SPOT = 16
SPOTS = {  # even spots of light in the same row of the picture: their left edge in pixels, and their colour
    "black": (412, np.zeros(3)), "door_lens": (428, 0.80 * WARM), "wall_lens": (444, 0.80 * NEUTRAL), "soffit_lens": (460, 0.60 * WARM),
    "soffit": (476, 0.12 * NEUTRAL), "board": (492, TIMBER_LIGHT),
}  # fmt: skip


# ================================================================ walls with cells
@dataclass(frozen=True)
class Cell:
    """A flush piece of a wall: its places along the wall, its heights, paint and tone. Without a paint it is a hole.

    tile names its bay of glass in the picture. light is the name of a spot of light, or a Wash. fall is how much lower its head ends than it begins.
    """

    s: tuple
    h: tuple
    paint: str | None
    tone: float = 1.0
    tile: str | None = None
    light: object = "black"
    fall: float = 0.0

    def holds(self, s, h):
        (a, b), (low, high) = self.s, self.h
        return a < s < b and low < h < high - self.fall * (s - a) / (b - a)

    def lines(self):
        (a, b), (c, d) = self.s, self.h
        return list(pairwise([(a, c), (b, c), (b, d - self.fall), (a, d), (a, c)]))

    def picture(self, s, h):
        """The place in the picture of light, and of glass, for a point of the cell. A door's glass ends at the ground."""
        if self.tile:
            (left, low, wide, high), foot = TILES[self.tile].box, max(self.h[0], 0)
            across, up = (s - self.s[0]) / (self.s[1] - self.s[0]), max(h - foot, 0) / (self.h[1] - foot)
            return (left + across * wide) / PIXELS, (low + up * high) / PIXELS
        return self.light.picture(s, h) if isinstance(self.light, Wash) else spot(self.light)


@dataclass(frozen=True)
class Wash:
    """The light of a lamp on the wall behind it: which of the two in the picture, and the lamp's place on the wall."""

    kind: str
    s: float
    h: float

    def picture(self, s, h):
        left, low, wide, high = WASHES[self.kind]
        across, up = ((x - middle) / (2 * WASH_REACH) + 0.5 for x, middle in ((s, self.s), (h, self.h)))
        inner = (left + WASH_MARGIN, low + WASH_MARGIN, wide - 2 * WASH_MARGIN, high - 2 * WASH_MARGIN)
        return (inner[0] + across * inner[2]) / PIXELS, (inner[1] + up * inner[3]) / PIXELS


def spot(name):
    """The middle of an even spot of light in the picture."""
    return (SPOTS[name][0] + SPOT / 2) / PIXELS, (WASHES["wall"][1] + WASHES["wall"][3] / 2) / PIXELS


def washed(kind, s, h, ends, heights):
    """The part of a wall that a lamp lights, no farther than the given ends and heights, so that it never touches the wall's outline."""
    (a, b), (low, high), reach = ends, heights, WASH_REACH
    return Cell((max(a, s - reach), min(b, s + reach)), (max(low, h - reach), min(high, h + reach)), WALL, light=Wash(kind, s, h))


@dataclass(frozen=True)
class Look:
    """What a wall is made of: its paint, its cells (the first that holds a place counts), and the stone up to base.

    light is the spot of light it takes outside its cells. eave gives the height of the roof over a place along the wall that shades it.
    """

    paint: str = "ribbed"
    cells: tuple = ()
    base: float | None = None
    tone: float = 1.0
    rows: tuple = field(default=GROUND_ROWS)  # heights at which it is cut from end to end
    light: str = "black"
    eave: object = None

    def at(self, s, h):
        """The paint and tone of a place, and what gives its light."""
        cell = next((c for c in self.cells if c.holds(s, h)), None)
        if cell and cell.paint != WALL:
            return cell.paint, cell.tone, cell.picture
        light = cell.picture if cell else lambda *_: spot(self.light)
        return ("stone" if self.base and h < self.base else self.paint), self.tone, light

    def shade(self, s, h):
        """How much of the light a roof over the wall leaves it."""
        return 1.0 if self.eave is None else under_roof(self.eave(s) - h)


def panel(solid, place, facing, outline, look):
    """Fills an outline in s and h, cut along its rows and round its cells. place gives the point of the model at s and h."""
    points = [tuple(p) for p in outline]
    edges = [(k, (k + 1) % len(points)) for k in range(len(points))]
    ends = min(p[0] for p in outline), max(p[0] for p in outline)
    lines = [((ends[0], h), (ends[1], h)) for h in look.rows] + [line for cell in look.cells for line in cell.lines()]
    if look.eave:
        lines.append(tuple((s, look.eave(s) - EAVE_REACH) for s in ends))
    for line in lines:
        edges.append((len(points), len(points) + 1))
        points += line
    found, _, faces, *_ = delaunay_2d_cdt([Vector(p) for p in points], edges, [], 0, 1e-6)
    for face in faces:
        corner = [tuple(float(x) for x in found[k]) for k in face]
        middle = np.mean(corner, axis=0)
        paint, tone, light = look.at(*middle)
        if paint is None or area(corner) < 1e-7 or not inside(middle, outline):
            continue
        spots = [place(*p) for p in corner]
        tones = [tone * look.shade(*c) * foot_tone(paint, p[2]) for c, p in zip(corner, spots)]
        solid.face(spots, paint, [light(*c) for c in corner], None, tones, facing)


def area(corner):
    a, b, c = (np.array(p) for p in corner)
    return abs((b - a)[0] * (c - a)[1] - (b - a)[1] * (c - a)[0]) / 2


def under_roof(below):
    """The shade of a wall this far below the roof over it."""
    return 1 - (1 - EAVE_TONE) * min(max(1 - below / EAVE_REACH, 0), 1)


def foot_tone(paint, h):
    return 1.0 if paint in NO_GROUND else ground_shade(h)


def along_u(v):
    return lambda s, h: (s, v, h)


def along_v(u):
    return lambda s, h: (u, s, h)


def sides(solid, path, top, looks, *, foot, rows=(), shaded=False):
    """Upright walls along a path seen from above, each stretch along u or v, their outside to the right. They reach from foot to top(u, v).

    looks gives the Look of a stretch by its number. All are cut at the same heights, the given rows among them, as they share their corners.
    shaded darkens them under the roof that lies on them.
    """
    heights = [top(*p) for p in path]
    shared = tuple(h for h in (*GROUND_ROWS, *rows) if h < min(heights) - 0.01)
    for k, ((a, b), (high_a, high_b)) in enumerate(zip(pairwise(path), pairwise(heights))):
        given = looks.get(k, Look())
        way = 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else 1
        place = along_u(a[1]) if way == 0 else along_v(a[0])
        low, high = sorted((a[way], b[way]))
        cells = tuple(c for c in given.cells if low < sum(c.s) / 2 < high)
        outline = [(a[way], foot), (b[way], foot), (b[way], high_b), (a[way], high_a)]
        eave = None
        if shaded:
            eave = lambda s, a=a[way], b=b[way], one=high_a, two=high_b: one + (two - one) * (s - a) / (b - a)
            outline = [*outline[:2], (b[way], high_b - EAVE_REACH), *outline[2:], (a[way], high_a - EAVE_REACH)]
        look = replace(given, cells=cells, rows=shared, eave=eave)
        panel(solid, place, (b[1] - a[1], a[0] - b[0], 0), outline, look)


def rim(solid, path, top, under):
    """The upright edge of a roof along a path seen from above, its outside to the right."""
    for a, b in pairwise(path):
        solid.face([(*a, under(*a)), (*b, under(*b)), (*b, top(*b)), (*a, top(*a))], "trim")


def closed_foot(solid, ring, foot, paint="plain"):
    solid.flat(ring, lambda x, y: foot, paint, up=False, shade=lambda p: ground_shade(foot))


# ================================================================ piers, beams, lamps
def oblong(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def square(u, v, wide):
    half = wide / 2
    return oblong((u - half, u + half), (v - half, v + half))


def from_ground(outline, top, paint, foot):
    """The levels of an upright part from the skirt to its top, cut where the darkening at the ground changes."""
    return [(outline, h, paint) for h in (foot, *(r for r in GROUND_ROWS if r < top), top)]


def stack(name, levels, tip):
    """A closed shape of outlines over one another, with a pointed top. A level holds its outline, height and the paint of the faces under it."""
    solid = Solid(name)
    rings = [[(*p, h) for p in outline] for outline, h, _ in levels]
    paints = [paint for _, _, paint in levels]
    solid.face(rings[0][::-1], paints[0], None, None, foot_tone(paints[0], levels[0][1]))
    pile(solid, rings, paints, tip)
    return solid


def pile(solid, rings, paints, tip):
    """The faces between rings of four points over one another, and a low point over the last. paints[k] is for those under ring k."""
    for (low, high), paint in zip(pairwise(rings), paints[1:]):
        for i in range(4):
            j = (i + 1) % 4
            corner = [low[i], low[j], high[j], high[i]]
            solid.face(corner, paint, None, None, [foot_tone(paint, p[2]) for p in corner])
    top = rings[-1]
    middle = (*np.mean([p[:2] for p in top], axis=0), tip)
    for i in range(4):
        solid.face([top[i], top[(i + 1) % 4], middle], paints[-1])


def hung(name, places, half, across, tone=1.0):
    """A dark bar under a roof. places holds, along the bar, a point under the roof (its height the roof's underside) and the bar's foot.

    Its top is a ridge inside the roof. across is the bar's sideways direction, half its half width.
    """
    side = np.array(across, float) * half
    rings = []
    for (u, v, under), foot in places:
        at = lambda h, s, u=u, v=v: np.array([u, v, h]) + s * side
        rings.append([at(foot, -1), at(foot, 1), at(under + 0.04, 1), at(under + 0.14, 0), at(under + 0.04, -1)])
    return chain(name, rings, "beam", tone)


def lamp(at, out, size, lens, light="wall_lens"):
    """A box on a wall whose outward side is a lens. at is the middle of its back, out the wall's outward direction."""
    solid, at, out = Solid("lamps"), np.array(at, float), np.array(out, float)
    side, (wide, high, deep) = np.cross(out, (0, 0, 1)), size
    frame = lambda a, b, d: [at + d * out + x * a / 2 * side + np.array([0, 0, z * b / 2]) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    back, front, glass = frame(wide, high, -SUNK), frame(wide, high, deep), frame(*lens, deep)
    for i in range(4):
        j = (i + 1) % 4
        solid.face([back[i], back[j], front[j], front[i]], "trim", facing=(front[i] + front[j]) / 2 - at - deep * out)
        solid.face([front[i], front[j], glass[j], glass[i]], "trim", facing=out)
    solid.face(back, "trim", facing=-out)
    solid.face(glass, "lamp", [spot(light)] * 4, facing=out)
    return solid


# ================================================================ hangar
def hangar_top(v):
    return RIDGE - SLOPE * abs(v)


class Hangar:
    """Roof, trim, walls, stepped door and floor as one closed shape."""

    def __init__(self, level_leaves):
        self.solid = Solid("hangar")
        depth = [LEAF_IN[0] if level_leaves else LEAF_IN[min(i, LEAVES - 1 - i)] for i in range(LEAVES)]
        self.leaves = [(-HALF_U + deep, self.columns(i)) for i, deep in enumerate(depth)]
        self.roof()
        self.walls()
        self.door()
        self.floor()

    @staticmethod
    def columns(i):
        """Where leaf i is cut along v, with the tone of what follows. The line at a joint lies half on each of its leaves."""
        wide = 2 * DOOR / LEAVES
        a, b = -DOOR + i * wide, -DOOR + (i + 1) * wide
        first = [(a, SEAM_TONE), (a + SEAM / 2, 1.0)] if i else [(a, 1.0)]
        return [*first, *([(b - SEAM / 2, SEAM_TONE)] if i < LEAVES - 1 else []), (b, None)]

    def roof(self):
        out_u, out_v = HALF_U + TRIM_OUT, HALF_V + TRIM_OUT
        at = lambda u, v, down=0.0: (u, v, hangar_top(v) - down)
        for a, b in ((-out_v, -CAP_WIDE / 2), (CAP_WIDE / 2, out_v)):
            self.solid.face([at(-out_u, a), at(out_u, a), at(out_u, b), at(-out_u, b)], "roof", facing=(0, 0, 1))
        self.ridge_cap(out_u)
        gable = [(v, hangar_top(v) - TRIM) for v in (-out_v, 0, out_v)] + [(out_v, hangar_top(out_v)), *self.cap()[::-1], (-out_v, hangar_top(out_v))]
        for way in (-1, 1):
            panel(self.solid, along_v(way * out_u), (way, 0, 0), gable, Look("trim", rows=()))
            for a, b in ((-1, 0), (0, 1)):
                under = [at(way * out_u, a * out_v, TRIM), at(way * out_u, b * out_v, TRIM)]
                under += [at(way * HALF_U, b * HALF_V, TRIM), at(way * HALF_U, a * HALF_V, TRIM)]
                self.solid.face(under, "trim", None, None, SOFFIT_TONE, (0, 0, -1))
            v, wall = way * out_v, way * HALF_V
            self.solid.face([at(-out_u, v), at(out_u, v), at(out_u, v, TRIM), at(-out_u, v, TRIM)], "trim", facing=(0, way, 0))
            under = [at(-out_u, v, TRIM), at(out_u, v, TRIM), at(HALF_U, wall, TRIM), at(-HALF_U, wall, TRIM)]
            self.solid.face(under, "trim", None, None, SOFFIT_TONE, (0, 0, -1))

    @staticmethod
    def cap():
        """The ridge cap in section: v and height from its south foot over its top to its north foot."""
        half, beside = CAP_WIDE / 2, hangar_top(CAP_WIDE / 2)
        return [(-half, beside), (-half, beside + CAP_RIM), (0, RIDGE + CAP_HIGH), (half, beside + CAP_RIM), (half, beside)]

    def ridge_cap(self, out_u):
        """The cap is part of the roof's skin and ends with the trim, so that no roof hides under it."""
        for (a, low), (b, high) in pairwise(self.cap()):
            corner = [(-out_u, a, low), (out_u, a, low), (out_u, b, high), (-out_u, b, high)]
            self.solid.face(corner, "roof", facing=(0, (a + b) / 2, 0.5 if a != b else 0))

    def walls(self):
        eave, ridge = hangar_top(HALF_V) - TRIM, RIDGE - TRIM
        side = [(-HALF_U, SKIRT), (HALF_U, SKIRT), (HALF_U, eave), (-HALF_U, eave)]
        pipes = tuple(Cell((u - PIPE / 2, u + PIPE / 2), PIPE_H, "plain", PIPE_TONE) for u in PIPES)
        wash = washed("wall", *NORTH_LAMP, (ROAD_U, HALF_U - 0.02), (CORNER_STONE_H[1], PIPE_H[0] - 0.02))
        panel(self.solid, along_u(HALF_V), (0, 1, 0), side, Look(cells=(*pipes, wash), rows=HANGAR_ROWS))
        panel(self.solid, along_u(-HALF_V), (0, -1, 0), side, Look(rows=HANGAR_ROWS))
        gable = [(HALF_V, SKIRT), (HALF_V, eave), (0, ridge), (-HALF_V, eave), (-HALF_V, SKIRT)]
        (a, b), rise = HIGH_WINDOW, HIGH_STEP
        kinds = ["high_warm" if i in WARM_WINDOWS else "high" for i in range(HIGH_WINDOWS)]
        windows = tuple(Cell((a + i * rise, b + i * rise), HIGH_H, "glass", tile=kind) for i, kind in enumerate(kinds))
        panel(self.solid, along_v(HALF_U), (1, 0, 0), gable, Look(cells=(*windows, Cell(*ROAD_LOUVRE, "trim")), rows=HANGAR_ROWS))
        opening = [(-DOOR, SKIRT), (-DOOR, HEAD), (DOOR, HEAD), (DOOR, SKIRT)]
        under = lambda v: hangar_top(abs(v) + WASH_REACH) - TRIM - 0.05
        washes = (washed("door", v, DOOR_LAMP_H, (-DOOR, DOOR), (HEAD + 0.02, under(v))) for v in DOOR_LAMPS)
        front = Look(cells=(Cell(*FRONT_LOUVRE, "trim"), *washes), base=FRONT_STONE, rows=HANGAR_ROWS)
        panel(self.solid, along_v(-HALF_U), (-1, 0, 0), gable + opening, front)
        foot = [(-HALF_U, -HALF_V), (HALF_U, -HALF_V), (HALF_U, HALF_V), (-HALF_U, HALF_V)]
        foot += [(-HALF_U, DOOR), (-HALF_U - FLOOR_OUT, DOOR), (-HALF_U - FLOOR_OUT, -DOOR), (-HALF_U, -DOOR)]
        closed_foot(self.solid, foot, SKIRT)

    @staticmethod
    def under_head(u):
        """Height of the head's underside, which rises toward the leaves."""
        return HEAD + HEAD_RISE * (u + HALF_U) / LEAF_IN[-1]

    def leaf_line(self, u, v):
        """The upright line of a leaf from the floor to the head, cut where a shade ends or begins and at the foot of the rail."""
        top = self.under_head(u)
        return [np.array([u, v, h]) for h in (FLOOR[0], *(r for r in HANGAR_ROWS if r > FLOOR[0]), top - EAVE_REACH, top - HEAD_BAND, top)]

    def door(self):
        for u, columns in self.leaves:
            for (a, tone), (b, _) in pairwise(columns):
                self.upright(self.leaf_line(u, a), self.leaf_line(u, b), "ribbed", (-1, 0, 0), tone)
        for (one, _), (two, columns) in pairwise(self.leaves):
            v, way = columns[0][0], 1 if two > one else -1
            if one != two:
                self.upright(self.leaf_line(one, v), self.leaf_line(two, v), "plain", (0, way, 0), STEP_TONE[way])
        for v, u, way in ((-DOOR, self.leaves[0][0], 1), (DOOR, self.leaves[-1][0], -1)):
            top = self.under_head(u)
            jamb = [(-HALF_U, FLOOR[0]), (u, FLOOR[0]), (u, top - EAVE_REACH), (u, top - HEAD_BAND), (u, top), (-HALF_U, HEAD)]
            panel(self.solid, along_u(v), (0, way, 0), jamb, Look("plain", tone=STEP_TONE[way], rows=HANGAR_ROWS))
        # The pale apron lights the head from below, so it keeps the wall's full tone.
        self.solid.flat(self.recess(), lambda x, y: self.under_head(x), "plain", up=False)

    def upright(self, left, right, paint, facing, tone):
        """A leaf or a step between two of its lines. The topmost stretch is the rail."""
        looks = [(paint, tone)] * (len(left) - 2) + [("plain", tone * HEAD_BAND_TONE)]
        for low, high, (paint, tone) in zip(pairwise(left), pairwise(right), looks):
            corner = [low[0], high[0], high[1], low[1]]
            shade = lambda p: ground_shade(p[2]) * under_roof(self.under_head(p[0]) - p[2])  # the leaves lie back under the head
            self.solid.face(corner, paint, None, None, [tone * shade(p) for p in corner], facing)

    def recess(self):
        """The door's recess seen from above."""
        return [(-HALF_U, DOOR), (-HALF_U, -DOOR), *((u, v) for u, columns in self.leaves for v, _ in columns)]

    def floor(self):
        """The floor before the leaves. Its front face runs down as the skirt."""
        edge, (high, low), (top, tone) = -HALF_U - FLOOR_OUT, FLOOR, FLOOR_TONES
        self.solid.flat(self.recess(), lambda x, y: high, "plain", shade=lambda p: top)
        lip = [(-HALF_U, -DOOR, high), (-HALF_U, DOOR, high), (edge, DOOR, low), (edge, -DOOR, low)]
        self.solid.face(lip, "plain", None, None, top, (0, 0, 1))
        front = Look("plain", tone=tone, rows=GROUND_ROWS[:2])
        panel(self.solid, along_v(edge), (-1, 0, 0), [(-DOOR, SKIRT), (DOOR, SKIRT), (DOOR, low), (-DOOR, low)], front)
        end = [(edge, SKIRT), (-HALF_U, SKIRT), (-HALF_U, high), (edge, low)]
        for way in (-1, 1):
            panel(self.solid, along_u(way * DOOR), (0, way, 0), end, front)


def build_corner_stone():
    """The stone base of the road side between the shops and the terminal, and round the corner."""
    (inner, outer), out, sunk = CORNER_STONE_H, CORNER_STONE_OUT, STONE_SUNK
    front = [(HALF_U + out, CORNER_STONE_V - sunk), (HALF_U + out, HALF_V + out), (ROAD_U - sunk, HALF_V + out)]
    back = [(HALF_U - sunk, CORNER_STONE_V - sunk), (HALF_U - sunk, HALF_V - sunk), (ROAD_U - sunk, HALF_V - sunk)]
    ring, heights = [*front, *back[::-1]], {**{p: outer for p in front}, **{p: inner for p in back}}
    solid, whole = Solid("hangar"), {k: Look("stone") for k in range(6)}
    whole[0] = Look("stone", (Cell(CORNER_DOOR[0], (CELL_FOOT, CORNER_DOOR[1]), "dark"),))
    sides(solid, [*ring, ring[0]], lambda u, v: heights[u, v], whole, foot=STONE_SKIRT)
    for (a, b), (c, d) in zip(pairwise(front), pairwise(back)):
        solid.face([(*p, heights[p]) for p in (a, b, d, c)], "stone", facing=(0, 0, 1))
    closed_foot(solid, ring, STONE_SKIRT, "stone")
    return solid


def build_hangar(broken):
    yield Hangar(broken == "leaves").solid
    yield build_corner_stone()
    for v in DOOR_LAMPS:
        yield lamp((-HALF_U, v, DOOR_LAMP_H), (-1, 0, 0), DOOR_LAMP, DOOR_LENS, "door_lens")
    yield lamp((NORTH_LAMP[0], HALF_V, NORTH_LAMP[1]), (0, 1, 0), WALL_LAMP, WALL_LENS)


# ================================================================ shops
def shop_top(u):
    high, low = SHOP_ROOF_H
    return high + (low - high) * (u - HALF_U) / (SHOP_ROOF_U - HALF_U)


def build_shops(broken):
    yield shop_row(SHOP_ROOF_V[0] + 0.1 if broken == "shops" else SHOP_V[0])
    for u, v in SHOP_POSTS:
        under = shop_top(u) - SHOP_THICK
        yield stack("shops", from_ground(square(u, v, SHOP_POST), under + 0.03, "beam", PIER_SKIRT), under + 0.18)
    for v in SHOP_LAMPS:
        yield lamp((SHOP_U, v, SHOP_LAMP_H), (1, 0, 0), WALL_LAMP, WALL_LENS)
    yield lamp((SHOP_NORTH_LAMP[0], SHOP_V[1], SHOP_NORTH_LAMP[1]), (0, 1, 0), WALL_LAMP, WALL_LENS)


def shop_row(south):
    """The lean-to: a thin roof that runs on past the walls at both ends."""
    solid, wall, north, (end_s, end_n) = Solid("shops"), HALF_U - SUNK, SHOP_V[1], SHOP_ROOF_V
    top, under = lambda u, v: shop_top(u), lambda u, v: shop_top(u) - SHOP_THICK
    walls = [(wall, south), (SHOP_U, south), (SHOP_U, north), (wall, north)]
    edge = [(wall, end_s), (SHOP_ROOF_U, end_s), (SHOP_ROOF_U, end_n), (wall, end_n)]
    kinds = ["shop_lit" if i in SHOPS_LIT else "shop_dark" for i in range(len(SHOP_DOORS))]
    panes = [tuple(a + part * (b - a) for part in SHOP_PANE) for a, b in SHOP_DOORS]
    doors = [Cell(pane, SHOP_PANE_H, "glass", tile=kind) for pane, kind in zip(panes, kinds)]
    doors += [Cell(door, (CELL_FOOT, SHOP_DOOR_H), "dark") for door in SHOP_DOORS]
    lit = (0.0, under(SHOP_U, 0) - 0.02)
    doors += [washed("wall", v, SHOP_LAMP_H, (south + 0.02, north - 0.02), lit) for v in SHOP_LAMPS]
    end = (washed("wall", *SHOP_NORTH_LAMP, (HALF_U, SHOP_U - 0.02), lit),)
    looks = {0: Look(base=SHOP_STONE), 1: Look(cells=tuple(doors), base=SHOP_STONE), 2: Look(cells=end, base=SHOP_STONE)}
    sides(solid, walls, under, looks, foot=BODY_SKIRT, rows=(SHOP_STONE,), shaded=True)
    solid.flat(edge, top, "roof")
    rim(solid, edge, top, under)
    solid.flat([*edge, *walls[::-1]], under, "beam", up=False, shade=lambda p: SOFFIT_TONE)
    high, low = top(wall, 0), under(wall, 0)
    cut = low - EAVE_REACH  # where the end walls' shade begins
    back = [(end_s, low), (south, low), (south, cut), (south, BODY_SKIRT), (north, BODY_SKIRT), (north, cut), (north, low)]
    back += [(end_n, low), (end_n, high), (end_s, high)]
    panel(solid, along_v(wall), (-1, 0, 0), back, Look("plain", rows=(*GROUND_ROWS, SHOP_STONE)))
    closed_foot(solid, walls, BODY_SKIRT)
    return solid


# ================================================================ terminal
def terminal_top(v):
    return ROOF_H - ROOF_FALL * (v - HALF_V)


def terminal_under(u, v):
    """The roof's underside: level with the foot of its edge there, and a little higher from SOFFIT_IN inward."""
    from_edge = min(u - ROOF_U[0], ROOF_U[1] - u, v - ROOF_SOUTH, ROOF_V - v)
    return terminal_top(v) - EDGE + SOFFIT_RISE * min(max(from_edge, 0) / SOFFIT_IN, 1)


def outer_wall():
    """Groups of glass between white bays: two rows with a dark bar between them, and one group with the lower row alone."""
    (low, high), (west, east) = OUTER_ROWS, CHIMNEY_U
    cells = [Cell(OUTER_LOW_GLASS, low, "glass", tile="lower")]
    for group in OUTER_GLASS:
        cells += [Cell(group, low, "glass", tile="lower"), Cell(group, (low[1], high[0]), "beam"), Cell(group, high, "glass", tile="upper")]
    top = terminal_under(0, OUTER_V) - 0.02
    for u in OUTER_LAMPS:  # the chimney's stone parts the wall in two
        ends = (east + 0.02, ENTRANCE_U - 0.02) if u > east else (RAMP_U + 0.02, west - 0.02)
        cells.append(washed("wall", u, OUTER_LAMP_H, ends, (0.0, top)))
    return Look(cells=tuple(cells), base=OUTER_STONE)


def entrance_wall():
    """Glass doors in a dark front, a narrow light beside them, and one row of glass above."""
    doors, head = ENTRANCE_DOORS
    front = Cell(ENTRANCE, (CELL_FOOT, ENTRANCE_HIGH[0]), "beam")
    glass = (
        Cell(doors, (CELL_FOOT, head), "glass", tile="entrance"),
        Cell(*ENTRANCE_LIGHT, "glass", tile="narrow"),
        Cell(ENTRANCE, ENTRANCE_HIGH, "glass", tile="above"),
    )
    return Look(cells=(*glass, front), base=OUTER_STONE)


def main_door_hole():
    (south, north), frame = MAIN_DOOR, MAIN_FRAME
    return (south + frame, north - frame), (MAIN_SILL, MAIN_BOARD[1])


def ramp_wall():
    (south, north), hole = MAIN_DOOR, main_door_hole()
    windows = tuple(Cell(window, RAMP_WINDOW_H, "glass", tile=kind) for window, kind in zip(RAMP_WINDOWS, ("single", "six")))
    # Under the lamps the stone keeps the light too: a wash that ended at its top would draw a line.
    ends = (RAMP_SOUTH + 0.02, south - 0.02)
    washes = [washed("wall", v, WALL_LAMP_H, ends, (RAMP_STONE_HIGH, terminal_under(0, ends[1]) - 0.1)) for v in RAMP_LAMPS]
    washes += [replace(washed("wall", v, WALL_LAMP_H, ends, (0.0, RAMP_STONE_HIGH)), paint="stone") for v in RAMP_LAMPS]
    high_stone = Cell((RAMP_SOUTH, RAMP_STONE_V), (RAMP_STONE, RAMP_STONE_HIGH), "stone")
    head, end = (terminal_under(RAMP_U, v) - MAIN_UNDER for v in (south, north))
    door = Cell((south, north), (0.0, head), "timber", fall=head - end)
    return Look(cells=(Cell(*hole, None), door, *windows, *washes, high_stone), base=RAMP_STONE)


def main_door(solid, rows):
    """The recess of the main door: its sides, head and sill, the glass at its back, and before the glass's head the board."""
    (south, north), (sill, head) = main_door_hole()
    back, front, foot = RAMP_U + MAIN_IN, RAMP_U + BOARD_IN, MAIN_BOARD[0]
    side = [(RAMP_U, sill), (back, sill), (back, foot), (front, foot), (front, head), (RAMP_U, head)]
    for v, way in ((south, 1), (north, -1)):
        shade = (RAMP_U, terminal_under(RAMP_U, v) - EAVE_REACH)  # where the shade of the wall beside it begins
        panel(solid, along_u(v), (0, way, 0), [*side, shade], Look("timber", rows=rows))
    pane = Look("glass", (Cell((south, north), (sill, foot), "glass", tile="main"),), rows=rows)
    panel(solid, along_v(back), (-1, 0, 0), [(south, sill), (north, sill), (north, foot), (south, foot)], pane)
    board = [(south, foot), (north, foot), (north, head), (south, head)]
    panel(solid, along_v(front), (-1, 0, 0), board, Look("timber", rows=(), light="board"))
    for h, (near, far), paint, way in ((sill, (RAMP_U, back), "dark", 1), (foot, (front, back), "timber", -1), (head, (RAMP_U, front), "timber", -1)):
        solid.face([(near, south, h), (far, south, h), (far, north, h), (near, north, h)], paint, facing=(0, 0, way))


def terminal_walls():
    """The path of the terminal's walls, from the hangar round to the hangar. The chimney's stone stands before the outer wall."""
    (west, east), front = CHIMNEY_U, CHIMNEY_V[1]
    path = [(ROAD_U, HALF_V - SUNK), (ROAD_U, ROAD_END), (ENTRANCE_U, ROAD_END), (ENTRANCE_U, OUTER_V), (east, OUTER_V), (east, front)]
    path += [(west, front), (west, OUTER_V), (RAMP_U, OUTER_V), (RAMP_U, RAMP_SOUTH), (-HALF_U + SUNK, RAMP_SOUTH)]
    stone, outer = Look("stone"), outer_wall()
    road = Look(cells=(Cell(*ROAD_WINDOW, "glass", tile="road"),), base=ROAD_STONE)
    looks = (road, Look(base=ROAD_STONE), entrance_wall(), outer, stone, stone, stone, outer, ramp_wall(), Look(base=RAMP_STONE_HIGH))
    return path, dict(enumerate(looks))


def build_terminal_house():
    """Walls, roof and chimney as one closed shape. The roof is one slope with a deep edge."""
    solid, (path, looks), rows = Solid("terminal"), terminal_walls(), (OUTER_STONE, RAMP_STONE, ROAD_STONE, RAMP_STONE_HIGH)
    (ramp, road), wall_u, wall_v = ROOF_U, -HALF_U + SUNK, HALF_V - SUNK
    top, corner = lambda u, v: terminal_top(v), (wall_u, wall_v)
    sides(solid, path, terminal_under, looks, foot=BODY_SKIRT, rows=rows, shaded=True)
    main_door(solid, (*GROUND_ROWS, *rows))
    edge = [(road, wall_v), (road, ROOF_V), (ramp, ROOF_V), (ramp, ROOF_SOUTH), (wall_u, ROOF_SOUTH)]
    chimney = oblong(CHIMNEY_U, CHIMNEY_V)
    solid.flat([*edge, corner], top, "roof", holes=[chimney])
    rim(solid, edge, top, terminal_under)
    # The cell only marks where the underside stops rising.
    crease = Cell((ramp + SOFFIT_IN, road - SOFFIT_IN), (ROOF_SOUTH + SOFFIT_IN, ROOF_V - SOFFIT_IN), "beam", SOFFIT_TONE)
    under = lambda u, v: (u, v, terminal_under(u, v))
    panel(solid, under, (0, 0, -1), [*edge, *path[::-1]], Look("beam", (crease,), tone=SOFFIT_TONE, rows=()))
    cut = Look("plain", rows=(*GROUND_ROWS, *rows))
    high = lambda u, v: terminal_under(u, v)
    beside = [(v, high(wall_u, v)) for v in (ROOF_SOUTH, ROOF_SOUTH + SOFFIT_IN, RAMP_SOUTH)]
    beside += [(RAMP_SOUTH, high(wall_u, RAMP_SOUTH) - EAVE_REACH), (RAMP_SOUTH, BODY_SKIRT)]
    beside += [(wall_v, BODY_SKIRT), (wall_v, terminal_top(wall_v)), (ROOF_SOUTH, terminal_top(ROOF_SOUTH))]
    panel(solid, along_v(wall_u), (1, 0, 0), beside, cut)
    behind = [(wall_u, BODY_SKIRT), (ROAD_U, BODY_SKIRT), (ROAD_U, high(ROAD_U, wall_v) - EAVE_REACH)]
    behind += [(u, high(u, wall_v)) for u in (ROAD_U, road - SOFFIT_IN, road)]
    panel(solid, along_u(wall_v), (0, -1, 0), [*behind, (road, terminal_top(wall_v)), (wall_u, terminal_top(wall_v))], cut)
    closed_foot(solid, [*path, corner], BODY_SKIRT)
    chimney_top(solid, chimney)
    return solid


def chimney_top(solid, stone):
    proud, foot = CAP_PROUD, CHIMNEY_TOP - CHIMNEY_CAP
    cap = oblong((CHIMNEY_U[0] - proud, CHIMNEY_U[1] + proud), (CHIMNEY_V[0] - proud, CHIMNEY_V[1] + proud))
    rings = [[(u, v, terminal_top(v)) for u, v in stone]]
    rings += [[(*p, h) for p in outline] for outline, h in ((stone, foot), (cap, foot), (cap, CHIMNEY_TOP))]
    pile(solid, rings, ("stone", "stone", "beam", "beam"), CHIMNEY_TOP + CAP_POINT)


def build_ramp_floor():
    """The floor under the roof's ramp end, which falls outward, in the tones of the one before the door. It leaves out the pier's place."""
    (outside, wall), (west, east), (south, north) = RAMP_FLOOR, RAMP_FLOOR_U, RAMP_FLOOR_V
    height = lambda u, v: outside + (wall - outside) * (u - west) / (east - west)
    (u, v, _), half = CORNER_PIERS[0], PIER / 2 - PIER_NOTCH
    ring = [(west, south), (east + SUNK, south), (east + SUNK, north), (west, north)]
    ring += [(west, v + half), (u + half, v + half), (u + half, v - half), (west, v - half)]
    solid = Solid("terminal")
    top, tone = FLOOR_TONES
    sides(solid, [*ring, ring[0]], height, {k: Look("plain", tone=tone) for k in range(len(ring))}, foot=STONE_SKIRT)
    solid.flat(ring, height, "plain", shade=lambda p: top)
    closed_foot(solid, ring, STONE_SKIRT)
    return solid


def beam_places(broken):
    step = -5.0 if broken == "beams" else BEAM_STEP
    return [BEAM_FIRST + i * step for i in range(BEAMS)]


def beam_head(u):
    """The upright end of a beam, standing through the roof's edge."""
    a, b = u - BEAM_HEAD / 2, u + BEAM_HEAD / 2
    rings = [[(a, v, BEAM_FOOT), (b, v, BEAM_FOOT), (b, v, top), (a, v, top)] for v, top in zip(BEAM_HEAD_V, BEAM_HEAD_TOP)]
    return chain("beam ends", rings, "beam")


def build_terminal(broken):
    yield build_terminal_house()
    yield build_ramp_floor()
    for u in beam_places(broken):
        places = [((u, v, terminal_under(u, v)), BEAM_FOOT + ROOF_FALL * (BEAM_V - v)) for v in (OUTER_V - SUNK, BEAM_V)]
        yield hung("beam ends", places, BEAM / 2, (1, 0, 0))
        yield beam_head(u)
    for u, v, top in CORNER_PIERS:
        yield pier((u, v), top, terminal_under(u, v))
    for v in RAMP_LAMPS:
        yield lamp((RAMP_U, v, WALL_LAMP_H), (-1, 0, 0), WALL_LAMP, WALL_LENS)
    for u in OUTER_LAMPS:
        yield lamp((u, OUTER_V, OUTER_LAMP_H), (0, 1, 0), WALL_LAMP, WALL_LENS)


def pier(place, top, under):
    """A stone pier with a dark post on it that ends inside what it carries."""
    post, (wide, thick) = square(*place, POST), PIER_SLAB
    corner = tuple(x - PIER / 2 for x in place)  # its stone begins with a whole block
    body = [*from_ground(square(*place, PIER), top - thick, "stone", PIER_SKIRT), *((square(*place, wide), h, "stone") for h in (top - thick, top))]
    solid = stack("piers", [*body, (post, top, "stone"), (post, under + 0.03, "beam")], under + 0.28)
    solid.start = corner
    return solid


# ================================================================ drive canopy
def canopy_top(v):
    return float(np.interp(v, CANOPY_V, CANOPY_H))


def build_canopy_roof():
    """A thin roof with a low fold along u, its lamps flush in the underside."""
    solid, (west, east), (south, fold, north) = Solid("canopy"), CANOPY_U, CANOPY_V
    half = SOFFIT_LENS / 2
    lenses = tuple(Cell((u - half, u + half), (v - half, v + half), "lamp", light="soffit_lens") for u, v in SOFFIT_LENSES)
    ceiling = Look("beam", lenses, tone=SOFFIT_TONE, rows=(), light="soffit")
    for a, b in ((south, fold), (fold, north)):
        outline = [(west, a), (east, a), (east, b), (west, b)]
        panel(solid, lambda u, v: (u, v, canopy_top(v)), (0, 0, 1), outline, Look("roof", rows=()))
        panel(solid, lambda u, v: (u, v, canopy_top(v) - CANOPY_THICK), (0, 0, -1), outline, ceiling)
    for v, way in ((south, -1), (north, 1)):
        low, high = canopy_top(v) - CANOPY_THICK, canopy_top(v)
        solid.face([(west, v, low), (east, v, low), (east, v, high), (west, v, high)], "trim", facing=(0, way, 0))
    end = [(v, canopy_top(v) - CANOPY_THICK) for v in CANOPY_V] + [(v, canopy_top(v)) for v in CANOPY_V[::-1]]
    for u, way in ((west, -1), (east, 1)):
        panel(solid, along_v(u), (way, 0, 0), end, Look("trim", rows=()))
    return solid


def build_canopy():
    yield build_canopy_roof()
    low, high = DRIVE_BEAM_H
    for v in PIERS_V:
        across = lambda u, h, v=v: [(u, v - DRIVE_BEAM / 2, h), (u, v + DRIVE_BEAM / 2, h)]
        ends = [(DRIVE_BEAM_U[0], BEAM_SLANT), (DRIVE_BEAM_U[1], -BEAM_SLANT)]
        yield chain("canopy", [across(u + lean, low) + across(u, high)[::-1] for u, lean in ends], "beam")
        for u in PIERS_U:
            yield pier((u, v), PIER_TOP, POST_TOP - 0.03)
    for u in BARS:
        spots = (CANOPY_V[0] + BAR_IN, CANOPY_V[1], CANOPY_V[2] - BAR_IN)
        places = [((u, v, canopy_top(v) - CANOPY_THICK), canopy_top(v) - CANOPY_THICK - BAR_DEEP) for v in spots]
        yield hung("canopy", places, BAR / 2, (1, 0, 0))


# ================================================================ pictures and materials
def draw_ribs():
    """The relief of the ribbed walls: narrow upright ribs, alike all the way up."""
    scale = PIXELS / RIB_TILE
    at = [(k + 0.5) * PIXELS / RIBS for k in range(RIBS)]
    rib = np.max([textures.line(PIXELS, p, RIB_WIDE / 2 * scale, RIB_SOFT * scale) for p in at], axis=0)
    return textures.normal_map(np.tile(RIB_DEEP * rib, (PIXELS, 1)), RIB_TILE, RIB_TILE)


def draw_stone():
    """Blocks in an even grid: a grey that the stone's paint multiplies, and the relief of joints and rough faces."""
    chance, (long, high) = np.random.default_rng(696), BLOCK
    across, up = round(STONE_TILE / long), round(STONE_TILE / high)
    joints = lambda count: np.max([textures.line(PIXELS, k * PIXELS / count, JOINT / 2 * PIXELS / STONE_TILE, 0.7) for k in range(count)], axis=0)
    joint = np.maximum(joints(across)[None, :], joints(up)[:, None])
    middle = (np.arange(PIXELS) + 0.5) / PIXELS
    tone = chance.uniform(BLOCK_TONE, 1.0, (up, across))[(middle * up).astype(int)][:, (middle * across).astype(int)]
    grain = np.tile(chance.normal(0, GRAIN, (PIXELS // 4, PIXELS // 4)), (4, 4)) * (1 - joint)
    face = np.repeat((tone * (1 - (1 - JOINT_TONE) * joint))[..., None], 3, axis=2)
    return face, textures.normal_map(grain - JOINT_DEEP * joint, STONE_TILE, STONE_TILE)


def draw_bay(tile, chance):
    """One bay of glass: its colour by day in sRGB and its light at night, linear. Frame and bars are dark and give no light."""
    (_, _, wide, high), (long, tall) = tile.box, tile.size
    x, y = (np.arange(wide) + 0.5) / wide * long, (np.arange(high) + 0.5) / high * tall
    bar = lambda at, bars, pixel: np.max([np.clip((w / 2 - np.abs(at - p)) / pixel + 0.5, 0, 1) for p, w in bars], axis=0)
    edge = lambda size: ((0, 2 * tile.frame), (size, 2 * tile.frame))
    dark = np.maximum(bar(x, (*tile.uprights, *edge(long)), long / wide)[None, :], bar(y, (*tile.levels, *edge(tall)), tall / high)[:, None])
    pane = np.searchsorted([p for p, _ in tile.uprights], x)
    up = (y / tall)[:, None, None]
    day = rgb(SILL) + (rgb(TOP_OF_PANE) - rgb(SILL)) * up
    day = np.tile(day, (1, wide, 1)) * chance.uniform(0.90, 1.0, len(tile.uprights) + 1)[pane][None, :, None]
    night = np.tile(tile.light, (high, wide, 1)) * chance.uniform(0.93, 1.0, len(tile.uprights) + 1)[pane][None, :, None]
    for number, light, colour in tile.odd:
        night[:, pane == number] = light
        if colour:
            day[:, pane == number] = rgb(colour)
    return blend(day, rgb(FRAME), dark), night * (AT_SILL + (1 - AT_SILL) * up) * (1 - dark)[..., None]


def draw_wash(box, level):
    """The light of a lamp on a wall, fading softly to nothing at WASH_REACH."""
    wide, high = box[2:]
    along = lambda count: ((np.arange(count) + 0.5) - count / 2) / (count / 2 - WASH_MARGIN)
    far = np.clip(np.hypot(*np.meshgrid(along(wide), along(high))), 0, 1)
    return (level * (0.5 + 0.5 * np.cos(np.pi * far)) ** 2)[..., None] * WASH_WHITE


def draw_glass(broken):
    """The bays of glass by day, and all light at night: the same bays lit, the washes and the even spots."""
    chance = np.random.default_rng(38)
    day, night = textures.blank(PIXELS, PIXELS, rgb(FRAME)), np.zeros((PIXELS, PIXELS, 3))
    for tile in TILES.values():
        left, low, wide, high = tile.box
        place = slice(low, low + high), slice(left, left + wide)
        day[place], night[place] = draw_bay(tile, chance)
    for box, level in zip(WASHES.values(), WASH):
        left, low, wide, high = box
        night[low : low + high, left : left + wide] = draw_wash(box, level * (2 if broken == "light" else 1))
    _, low, _, high = WASHES["wall"]
    for left, colour in SPOTS.values():
        night[low : low + high, left : left + SPOT] = colour
    return day, np.floor(to_srgb(night) * 255) / 255  # rounded down, so that no pixel passes the brief's level


def make_materials(broken):
    stone, rough = draw_stone()
    day, night = draw_glass(broken)
    light = textures.image("light", night)
    more = {key: {"glow_image": light} for key in ("beam", "timber", "lamp")}
    more["ribbed"] = {"glow_image": light, "normal": textures.image("ribs", draw_ribs(), data=True)}
    more["stone"] = {"glow_image": light, "base": textures.image("stone", stone), "normal": textures.image("stone_relief", rough, data=True)}
    more["glass"] = {"glow_image": light, "base": textures.image("glass", day), "tint": (GLASS_SQUARE_ON / GLASS_FACTOR,) * 3}
    made = {key: textures.material(name, colour, matt, reflection=shine, **more.get(key, {})) for key, (name, colour, matt, shine) in PAINTS.items()}
    for key in TILED:
        read_light_apart(made[key], light)
    next(s for s in surface_of(made["stone"]).inputs if s.name == "Emission Strength").default_value = STONE_WASH
    return made


def surface_of(material):
    return next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def read_light_apart(material, light):
    """Lets a tiled material read the picture of light through the second set of texture coordinates."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    for picture in [n for n in nodes if n.type == "TEX_IMAGE"]:
        places = nodes.new("ShaderNodeUVMap")
        places.uv_map = "Light" if picture.image == light else "UVMap"
        links.new(places.outputs["UV"], picture.inputs["Vector"])


def tidy_places(path):
    """Leaves each material of a GLB only the texture coordinates it reads: the exporter writes both sets for all of them.

    Those that read one place alone read it through the first set, which holds the same numbers.
    """
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    tree, rest = json.loads(raw[20 : 20 + size]), raw[20 + size :]
    tiled = {PAINTS[key][0] for key in TILED}
    for part in (p for mesh in tree["meshes"] for p in mesh["primitives"]):
        if tree["materials"][part["material"]]["name"] not in tiled:
            part["attributes"].pop("TEXCOORD_1", None)
    text = json.dumps(tree, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 20 + len(text) + len(rest), len(text), b"JSON") + text + rest)


def dress(solid):
    """Gives every corner its place in the pictures, and returns the places in the picture of light.

    Ribs and stone lie by the metre, seen square on. What the shapes gave a face is its place in the picture of light, or none.
    """
    lights, start = [], (*getattr(solid, "start", (0.0, 0.0)), 0.0)
    for t, (ids, paint, uvs, normals, shades) in enumerate(solid.triangles):
        light = [spot("black") if tuple(uv) == (0.5, 0.5) else tuple(uv) for uv in uvs]
        base = light
        if paint in TILED:
            across = int(np.argmax(np.abs(normals[0])))
            axes = [k for k in range(3) if k != across]
            base = [tuple((solid.points[i][k] - start[k]) / TILED[paint] for k in axes) for i in ids]
        solid.triangles[t] = ids, paint, base, normals, shades
        lights += light
    return lights


# ================================================================ putting it together
def build(broken):
    solids, counts, lights = [], {}, []
    for solid in (*build_hangar(broken), *build_shops(broken), *build_terminal(broken), *build_canopy()):
        lights += dress(solid)
        solids.append(solid)
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", counts)
    built = to_object("kapc atlantic hangar", solids, make_materials(broken))
    built.data.uv_layers.new(name="Light").data.foreach_set("uv", np.asarray(lights, "f").ravel())
    built.data.uv_layers.active_index = 0
    return built


# ================================================================ measures: the brief's gates, on the file read back from disk
def runs(places, kept):
    """The middles of the unbroken stretches of places that are kept."""
    found, start = [], None
    for k, yes in enumerate([*kept, False]):
        if yes and start is None:
            start = k
        elif not yes and start is not None:
            found.append((places[start] + places[k - 1]) / 2)
            start = None
    return found


class Gates:
    """Asks the finished file the brief's questions."""

    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)

    def met(self, start, way):
        """The place a ray meets, and the material there. Nothing met gives numbers out of reach."""
        hit = self.probe.hit(start, way)
        return (tuple(float(c) for c in hit[0]), hit[1]) if hit else ((-999.0, -999.0, -999.0), None)

    def down(self, u, v, start=60.0):
        return self.met((u, v, start), (0, 0, -1))[0][2]

    def made_of(self, name, got, wanted):
        self.report.near(f"{name}: {wanted}, found {got}", int(got == wanted), 1, 0)

    def family(self, name, found, wanted, tolerance=0.05):
        """One line for the number of a family, one for the member farthest from its place."""
        self.report.near(f"{name}, how many", len(found), len(wanted), 0)
        if len(found) == len(wanted):
            miss = max((abs(a - b) for a, b in zip(sorted(found), sorted(wanted))), default=0)
            self.report.at_most(f"{name}, farthest from its place", miss, tolerance)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        wanted = (("u", 0, -30.1, 39.35), ("v", 1, -39.7, 61.55), ("h", 2, -5.0, 13.57))
        for name, axis, low, high in wanted:
            self.report.near(f"GA1 {name} from", p[:, axis].min(), low, 0.10)
            self.report.near(f"GA1 {name} to", p[:, axis].max(), high, 0.10)

    def roofs(self):
        for v, h in ((0.5, 13.42), (20, 12.19), (-20, 12.19), (38, 11.05)):
            self.report.near(f"GA2 hangar's roof at u 5, v {v}", self.down(5, v), h, 0.10)
        for u, v, h in ((0, 42, 7.19), (0, 50, 6.64), (0, 61, 5.88), (-26, 38.5, 7.43), (21.95, 50, 6.64)):
            self.report.near(f"GA3 terminal's roof at u {u}, v {v}", self.down(u, v), h, 0.10)
        self.report.at_most("GA3 height met past the roof's road edge, at u 22.25, v 50", self.down(22.25, 50), 0)

    def leaves(self):
        east = (1, 0, 0)
        table = zip((31, 24, 17, 10, 3.4, -3.4, -10, -17, -24, -31), (*LEAF_IN, *LEAF_IN[::-1]))
        for v, deep in table:
            at, material = self.met((-60, v, 7.5), east)
            self.report.near(f"GA4 leaf at v {v}", at[0], -HALF_U + deep, 0.03)
            self.made_of(f"GA4 leaf at v {v}", material, "white_ribbed")
            self.made_of(f"GA4 rail of the leaf at v {v}", self.met((-60, v, 8.3), east)[1], "white_plain")
        for v in (36, -35.2):
            self.report.near(f"GA4 wall beside the door at v {v}", self.met((-60, v, 7.5), east)[0][0], -HALF_U, 0.03)
        places = np.arange(-DOOR + 0.02, DOOR, 0.02)
        faces = [self.met((-60, v, 3), east)[0][0] for v in places]
        joints = [v for v, (a, b) in zip(places, pairwise(faces)) if abs(a - b) > 0.2]
        self.family("GA4 steps between leaves", joints, [k * 6.9 for k in (-4, -3, -2, -1, 1, 2, 3, 4)])
        floor = [self.down(self.met((-60, v, 3), east)[0][0] - 0.2, v, 3) for v in (*range(-31, 0, 7), *range(3, 32, 7))]
        self.report.at_least("floor before the leaves, lowest", min(floor), 0.25)
        self.report.at_most("floor before the leaves, highest", max(floor), 0.301)

    def tone(self, start, way):
        """The palest corner of the face a ray meets, of its paint."""
        return float(self.model.colours[self.probe.hit(start, way)[2]].max())

    def rail(self):
        """The rail runs over leaves and steps alike: on each its tone, beside that of the same face lower down."""
        spots = [((-60, v), (1, 0, 0)) for v in (31, 24, 17, 10, 3.4, -3.4, -10, -17, -24, -31)]
        for k in (-4, -3, -2, -1, 1, 2, 3, 4):
            way, deep = (1 if k < 0 else -1), 2.40 - 0.40 * abs(k)  # the face looks at the deeper leaf; the middle of the step
            spots.append(((-HALF_U + deep, 6.9 * k + 0.3 * way), (0, -way, 0)))
        parts = [self.tone((*spot, 8.3), way) / self.tone((*spot, 6.0), way) for spot, way in spots]
        self.report.at_most("GA4 rail over ten leaves and eight steps, palest beside the face under it", max(parts), 0.60)

    def beams(self):
        places = np.arange(ROOF_U[0], ROOF_U[1], 0.01)
        for height in (5.05, 5.50):
            met = [self.met((u, 75, height), (0, -1, 0)) for u in places]
            found = runs(places, [m == "beam_dark" and abs(at[1] - 61.60) < 0.02 for at, m in met])
            self.family(f"GA5 beam ends at h {height}", found, [20.0, 13.8, 7.6, 1.4, -4.8, -11.0, -17.2, -23.4, -29.6])
            feet = [self.met((u, 61.55, 3), (0, 0, 1))[0][2] for u in found]
            self.report.near(f"GA5 beams' foot under h {height}, farthest", max(feet, key=lambda h: abs(h - 4.90), default=0), 4.90, 0.05)

    def high_windows(self):
        for i in range(HIGH_WINDOWS):
            v = -27.84 + 7.93 * i
            self.made_of(f"GA6 window at v {v:.2f}", self.met((60, v, 7), (-1, 0, 0))[1], "glass_lit")
        between = [self.met((60, -27.84 + 7.93 * (i + 0.5), 7), (-1, 0, 0))[1] for i in range(-1, HIGH_WINDOWS)]
        self.report.near("GA6 places between the windows that are not white_ribbed", sum(m != "white_ribbed" for m in between), 0, 0)

    def shops(self):
        for v in (0, -28):
            self.report.near(f"GA7 shops' roof at u 30, v {v}", self.down(30, v), 4.01, 0.10)
        at, material = self.met((60, -26, 1.5), (-1, 0, 0))
        self.report.near("GA7 open end, how far a ray gets", at[0], HALF_U, 0.02)
        self.made_of("GA7 open end", material, "white_ribbed")
        places = np.arange(SHOP_V[0] + 0.01, SHOP_V[1], 0.02)
        found = runs(places, [self.met((60, v, 1.5), (-1, 0, 0))[1] == "glass_lit" for v in places])
        self.family("GA7 panes of the shop doors", found, [a + 0.67 * (b - a) for a, b in SHOP_DOORS])
        dark = sum(self.met((60, a + 0.20 * (b - a), 1.5), (-1, 0, 0))[1] == "dark_gap" for a, b in SHOP_DOORS)
        self.report.near("GA7 shop doors with a dark leaf beside the pane", dark, 9, 0)
        shine = self.model.materials[self.model.material_named("glass_lit")].get("extensions", {}).get("KHR_materials_specular", {})
        factor, colour = shine.get("specularFactor", 1), shine.get("specularColorFactor", (1, 1, 1))
        self.report.near("GA7 glass_lit, specularFactor", factor, 0.3, 0.001)
        self.report.near("GA7 glass_lit, its reflection square on", factor * max(colour), 3.5, 0.01)
        posts = [v for _, v in SHOP_POSTS if self.met((60, v, 2), (-1, 0, 0))[1] == "beam_dark"]
        self.family("shops' posts", posts, [-31.6, -27.8])

    def canopy(self):
        for v, h in ((54.6, 5.08), (50.2, 4.75), (59.1, 4.75)):
            self.report.near(f"GA8 canopy at u 30, v {v}", self.down(30, v), h, 0.10)
        met = self.probe.hit((31, 47, 2.5), (0, 1, 0), 23.0)
        self.made_of("GA8 the drive under the canopy", met and met[1], None)
        for u in PIERS_U:
            for v in PIERS_V:
                self.report.near(f"GA8 pier at u {u}, v {v}", self.down(u + 0.5, v + 0.5, 3), PIER_TOP, 0.02)
        places = np.arange(CANOPY_U[0] + 0.01, CANOPY_U[1], 0.02)
        bars = runs(places, [self.met((u, CANOPY_V[0] + 0.4, 2.5), (0, 0, 1))[0][2] < 4.3 for u in places])
        self.family("canopy's bars", bars, BARS)
        for u, v, top in CORNER_PIERS:
            self.report.near(f"corner pier at u {u}, v {v}", self.down(u + 0.5, v + 0.5, 4), top, 0.02)

    def ramp_wall(self):
        for v, h, wanted in ((43, 4.5, "white_ribbed"), (43, 2, "glass_lit"), (43, 0.8, "stone"), (53.7, 4.7, "timber"), (53.7, 2, "glass_lit"),
                             (51, 5.85, "timber")):  # fmt: skip
            at, material = self.met((-60, v, h), (1, 0, 0))
            self.made_of(f"GA9 ramp wall at v {v}, h {h}", material, wanted)
            if v == 43:
                self.report.near(f"GA9 ramp wall at v {v}, h {h}: u", at[0], RAMP_U, 0.05)

    def outer_wall(self):
        """The groups of glass in both rows, seen from outside under the roof's edge."""
        places = np.arange(-24.4, 13.4, 0.02)
        for name, h, wanted in (("lower", 2.0, (*OUTER_GLASS, OUTER_LOW_GLASS)), ("upper", 4.4, OUTER_GLASS)):
            found = runs(places, [self.met((u, 75, h), (0, -1, 0))[1] == "glass_lit" for u in places])
            self.family(f"outer wall, {name} row of glass", found, [sum(group) / 2 for group in wanted])
        for h, wanted in ((0.5, "stone"), (1.2, "white_ribbed")):
            self.made_of(f"outer wall between the glass at h {h}", self.met((7.3, 75, h), (0, -1, 0))[1], wanted)
        for v in (36.5, -36.5):
            self.made_of(f"stone beside the door at v {v}", self.met((-60, v, 2.9), (1, 0, 0))[1], "stone")
            self.made_of(f"wall over it at v {v}", self.met((-60, v, 3.2), (1, 0, 0))[1], "white_ribbed")
        at, material = self.met((-14.2, 75, 2), (0, -1, 0))
        self.report.near("chimney's stone before the outer wall", at[1], CHIMNEY_V[1], 0.05)
        self.made_of("chimney's stone before the outer wall", material, "stone")

    def lamps(self):
        """Every lens stands where the table has it. The probe starts a hand before the lens."""
        wanted = [((-HALF_U - 0.5, v, DOOR_LAMP_H), (1, 0, 0)) for v in DOOR_LAMPS]
        wanted += [((RAMP_U - 0.5, v, WALL_LAMP_H), (1, 0, 0)) for v in RAMP_LAMPS]
        wanted += [((u, OUTER_V + 0.5, OUTER_LAMP_H), (0, -1, 0)) for u in OUTER_LAMPS]
        wanted += [((SHOP_U + 0.5, v, SHOP_LAMP_H), (-1, 0, 0)) for v in SHOP_LAMPS]
        wanted += [((u, wall + 0.5, h), (0, -1, 0)) for (u, h), wall in ((SHOP_NORTH_LAMP, SHOP_V[1]), (NORTH_LAMP, HALF_V))]
        wanted += [((u, v, 4.3), (0, 0, 1)) for u, v in SOFFIT_LENSES]
        self.report.near("lamps in their places", sum(self.met(*at)[1] == "lamp_lens" for at in wanted), 22, 0)
        lens = self.model.material == self.model.material_named("lamp_lens")
        faces = self.model.corners[lens]
        size = np.linalg.norm(np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0]), axis=1).sum() / 2
        whole = 4 * DOOR_LENS[0] * DOOR_LENS[1] + 12 * WALL_LENS[0] * WALL_LENS[1] + 6 * SOFFIT_LENS**2
        self.report.near("lenses, area of all in square metres", float(size), whole, 0.01)

    def afloat(self):
        """Pieces that no chain of touching pieces joins to one that stands in the ground."""
        trees, boxes = [], []
        for one in self.parts:
            p = self.model.corners[one["triangles"]].reshape(-1, 3)
            boxes.append((p.min(0), p.max(0)))
            trees.append(BVHTree.FromPolygons(p.tolist(), np.arange(len(p)).reshape(-1, 3).tolist()))
        held = {k for k, (low, _) in enumerate(boxes) if low[2] < SKIRT + 0.01}
        fresh = set(held)
        while fresh:
            k = fresh.pop()
            near = [j for j in range(len(trees)) if j not in held and all(boxes[j][0] <= boxes[k][1]) and all(boxes[k][0] <= boxes[j][1])]
            joined = {j for j in near if trees[k].overlap(trees[j])}
            held |= joined
            fresh |= joined
        loose = [np.round((boxes[k][0] + boxes[k][1]) / 2, 2).tolist() for k in range(len(trees)) if k not in held]
        self.report.near(f"pieces that float free {loose}", len(loose), 0, 0)


class Lights:
    """GA10: what each part of the finished file gives off at night, beside the brief's own numbers."""

    LAMPS = (  # middle of the lamp's back, the way to look at it, the level of its wash
        *(((-22.86, v, 9.35), (1, 0, 0), 0.12) for v in (27.65, 10.2, -7.9, -26.5)),
        *(((-24.5, v, 4.05), (1, 0, 0), 0.15) for v in (44.6, 39.2)),
        *(((u, 59.5, 3.9), (0, -1, 0), 0.15) for u in (7.0, 0.9, -4.9, -11.3)),
        *(((29.7, v, 3.52), (-1, 0, 0), 0.15) for v in (-21.8, -3.6, 11.5, 22.0)),
        ((26.4, 24.5, 3.5), (0, -1, 0), 0.15),
        ((22.0, 39.62, 3.6), (0, -1, 0), 0.15),
    )

    def __init__(self, gates):
        self.model, self.report, self.probe = gates.model, gates.report, gates.probe
        spread, pictures = [], {}
        for part in (p for m in self.model.json["meshes"] for p in m["primitives"]):
            count, light = self.model.json["accessors"][part["indices"]]["count"], self.model.materials[part["material"]].get("emissiveTexture")
            index = self.model.accessor(part["indices"]).ravel().astype(int)
            named = light and part["attributes"][f"TEXCOORD_{light.get('texCoord', 0)}"]
            spread.append(self.model.accessor(named)[index] if light else np.zeros((count, 2)))
            pictures[part["material"]] = light and self.model.json["textures"][light["index"]]["source"]
        self.places, self.source = np.concatenate(spread).reshape(-1, 3, 2), pictures
        self.drawn = {i: to_linear(self.model.picture(i)) for i in set(pictures.values()) if i is not None}

    def at(self, start, way):
        """The light of what a ray meets, linear, with the material and the place."""
        hit = self.probe.hit(start, way)
        if hit is None:
            return np.zeros(3), None, None
        made = self.model.material[hit[2]]
        if self.source[made] is None:
            return np.zeros(3), hit[1], hit[0]
        weights = np.linalg.lstsq(np.column_stack(self.model.corners[hit[2]]), hit[0], rcond=None)[0]
        picture, (u, v) = self.drawn[self.source[made]], weights @ self.places[hit[2]]
        high, wide = picture.shape[:2]
        row, column = min(int((1 - v) * high), high - 1), min(int(u * wide), wide - 1)
        return picture[row, column] * self.model.materials[made]["emissiveFactor"], hit[1], hit[0]

    def lit(self, name, start, way, limit):
        """The part's strongest channel has at most its level, and at least two thirds of it."""
        part = float(self.at(start, way)[0].max() / max(limit))
        self.report.at_most(f"GA10 {name}, of its level", part, 1.0)
        self.report.at_least(f"GA10 {name}, of its level", part, 0.66)

    def glass(self):
        warm, neutral, cool = (1.0, 0.70, 0.40), (1.0, 0.84, 0.64), (0.82, 0.88, 1.0)
        level = lambda k, colour: tuple(k * c for c in colour)
        yellow = 0
        for i in range(8):
            for light in (0.6, 1.75, 2.95, 4.1):
                start, way = (60, -30.2 + 7.93 * i + light, 7.8), (-1, 0, 0)
                found = self.at(start, way)[0]
                yellow += found[0] > found[2]
                self.lit(f"high window {i + 1} at {light}", start, way, level(0.45, warm if found[0] > found[2] else cool))
        self.report.near("GA10 warm lights in the high windows", int(yellow), 2, 0)
        for name, start, way, limit in (
            ("outer wall, lower row", (9.0, 75, 3.4), (0, -1, 0), level(0.50, neutral)),
            ("outer wall, upper row", (9.9, 75, 4.65), (0, -1, 0), level(0.50, neutral)),
            ("entrance", (18, 51.4, 2.9), (-1, 0, 0), level(0.50, neutral)), ("road window", (60, 44.8, 2.4), (-1, 0, 0), level(0.50, neutral)),
            ("ramp window", (-60, 41.7, 2.8), (1, 0, 0), level(0.10, (1.0, 0.98, 0.94))),
            ("main door's glass", (-60, 53.0, 4.1), (1, 0, 0), level(0.15, warm)),
            ("main door's board", (-60, 53.7, 4.7), (1, 0, 0), 0.60 * np.array(warm) * to_linear(rgb("#86664F"))),
            ("canopy's underside", (28.5, 54.0, 3), (0, 0, 1), level(0.12, warm)), ("canopy's lens", (38.5, 52.2, 4.3), (0, 0, 1), level(0.60, warm)),
        ):  # fmt: skip
            self.lit(name, start, way, limit)
            if name in ("outer wall, lower row", "outer wall, upper row", "entrance", "road window", "ramp window"):
                found = self.at(start, way)[0]
                self.report.near(f"GA10 {name}, its blue beside its red", float(found[2] / found[0]), limit[2] / limit[0], 0.05)
        doors = [self.at((60, a + (b - a) * 0.67, 1.9), (-1, 0, 0))[0] for a, b in SHOP_DOORS]
        self.report.near("GA10 shop doors lit", sum(d.max() > 0.01 for d in doors), 3, 0)
        self.report.at_most("GA10 shop doors, of their level", float(max((d / level(0.25, neutral)).max() for d in doors)), 1.0)

    def lamps(self):
        """Every lens at its level, and round it the wash: the brightest place, and the most just past its reach."""
        most, past, least, lamps = {0.12: 0.0, 0.15: 0.0}, 0.0, 1.0, np.array([spot for spot, _, _ in self.LAMPS])
        for spot, way, level in self.LAMPS:
            back = np.array(spot) - 1.5 * np.array(way)
            colour = np.array((1.0, 0.70, 0.40) if level == 0.12 else (1.0, 0.84, 0.64))
            part = self.at(back, way)[0] / (0.80 * colour)
            least = min(least, part.min())
            self.report.at_most(f"GA10 lens at {spot}, of its level", float(part.max()), 1.0)
            side = np.cross(way, (0, 0, 1))
            for a in np.arange(-3, 3.01, 0.15):
                for h in np.arange(-3, 3.01, 0.15):
                    light, paint, at = self.at(back + a * side + (0, 0, h), way)
                    if paint not in ("white_ribbed", "stone"):
                        continue
                    if np.linalg.norm(lamps - at, axis=1).min() > 2.55:
                        past = max(past, light.max())
                    else:
                        most[level] = max(most[level], light.max())
        self.report.at_least("GA10 dimmest lens, of its level", float(least), 0.95)
        for level, found in most.items():
            self.report.at_most(f"GA10 brightest wash of level {level}", found, level)
            self.report.at_least(f"GA10 brightest wash of level {level}", found, 0.6 * level)
        self.report.at_most("GA10 light on a wall past a wash's reach", float(past), 0.002)

    def dark(self):
        """What gives no light: every material but six, and the walls, bars and posts away from the lamps."""
        lit = {self.model.materials[k]["name"] for k, source in self.source.items() if source is not None}
        wrong = lit ^ {"white_ribbed", "stone", "beam_dark", "timber", "glass_lit", "lamp_lens"}
        self.report.near(f"GA10 materials that take light or fail to, wrongly {sorted(wrong)}", len(wrong), 0, 0)
        near = np.array([spot for spot, _, _ in self.LAMPS])
        middles, stray = self.model.corners.mean(1), 0
        for name in ("white_ribbed", "stone"):
            made = self.model.material_named(name)
            picture = self.drawn[self.source[made]]
            for t in np.flatnonzero(self.model.material == made):
                u, v = self.places[t].mean(0)
                glow = picture[int((1 - v) * PIXELS), int(u * PIXELS)].max()
                stray += glow > 0.002 and np.linalg.norm(near - middles[t], axis=1).min() > 2.6
        self.report.near("GA10 faces of wall and stone that glow away from a lamp", int(stray), 0, 0)
        unlit = ("door frame", (-60, 50.8, 3), (1, 0, 0)), ("beam", (13.8, 75, 5.05), (0, -1, 0)), ("post", (24.1, 75, 3), (0, -1, 0))
        for name, start, way in unlit:
            self.report.near(f"GA10 light of the {name}", float(self.at(start, way)[0].max()), 0, 0)


def lab(srgb):
    """CIE L*, a* and b* of a picture's colours, one to a row."""
    turn = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    x = to_linear(srgb).reshape(-1, 3) @ turn.T / turn.sum(1)
    x = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.column_stack([116 * x[:, 1] - 16, 500 * (x[:, 0] - x[:, 1]), 200 * (x[:, 1] - x[:, 2])])


def measure_pictures(report, model):
    """Gate 3: no picture but the two of glass holds a strong colour. The two reliefs hold directions, not colours."""
    slots = [("normalTexture", None), ("emissiveTexture", None), ("baseColorTexture", "glass_lit")]
    free = set()
    for made in model.materials:
        found = {**made, **made.get("pbrMetallicRoughness", {})}
        free |= {model.json["textures"][found[slot]["index"]]["source"] for slot, name in slots if slot in found and name in (None, made["name"])}
    for i in sorted(set(range(len(model.images))) - free):
        seen = lab(model.picture(i))
        report.at_most(f"3 picture {model.json['images'][i].get('name', i)}, greatest C*", float(np.hypot(seen[:, 1], seen[:, 2]).max()), 15)
    report.near("3 pictures", len(model.images), 5, 0)


def measure_manifest(report, out, path):
    """Gate 4: installs into a copy of the mod folder, then every other entry again, and compares the folders."""
    here, draft = REPO / "scenery" / "KAPC", out / "draft" / "KAPC"
    shutil.copytree(here, draft, dirs_exist_ok=True)
    install(draft, path)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("4 entries of the other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("4 entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    for entry in others:
        manifest.install(draft, "KAPC", draft / entry["modelFile"], entry)
    report.near("4 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)
    kept = all(after[key] == before[key] for key in ("removes", "cameraPosition"))
    report.near("4 removes and cameraPosition kept", int(kept), 1, 0)
    report.near(f"4 version {after['version']}", int(after["version"] == VERSION), 1, 0)
    files = [p for p in here.iterdir() if p.name not in ("manifest.json", ENTRY["modelFile"])]
    changed = [p.name for p in files if p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"4 other files whose bytes changed {changed}", len(changed), 0, 0)


# Level faces that a hanging bar, beam or post stands before, over a part of their width. They are open to the air and hide behind no wall.
LEVELS_LEFT = (
    ("beam_dark", 3.70, 3.74),  # the foot of a drive beam beside a post
    ("beam_dark", 4.22, 4.24),  # its top, beside the canopy's bars
    ("beam_dark", 4.44, 4.79),  # the canopy's underside beside the bars
    ("beam_dark", 5.15, 5.85),  # the terminal's outer strip beside the beam ends
)


def measure_hangar(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 40_000, megabytes=2, side=512, images=5, materials=10)
    report.near("1 materials", len(gates.model.materials), 10, 0)
    names = {m["name"] for m in gates.model.materials}
    report.near("obstruction_light", int("obstruction_light" in names), 0, 0)
    report.at_most("2 vertex colours, highest", float(gates.model.colours.max()), 1.0)
    checks = (gates.extent, gates.roofs, gates.leaves, gates.rail, gates.beams, gates.high_windows, gates.shops, gates.canopy, gates.ramp_wall)
    lights = Lights(gates)
    for check in (*checks, gates.outer_wall, gates.lamps, gates.afloat, lights.glass, lights.lamps, lights.dark):
        check()
    measure_pictures(report, gates.model)
    measure_manifest(report, out.parent, path)
    measure.hidden_levels(report, gates.model, LEVELS_LEFT, spacing=0.5)
    report.write(out)
    return report


# ================================================================ stills (brief, "Stills")
def look(eye, target, view=60, size=(1600, 900), **more):
    return {"eye": eye, "target": target, "view": view, "size": size, **more}


def solved(eye, turn, focal, shift, size, *crop, near=False):
    """A camera solved from a photo. turn is yaw, pitch and roll. near gives a small field, for an eye that lies lower than the hangar's floor."""
    return {**views.photo(eye, *turn, focal, size, *crop), "shift": shift, "near": near}


def field_view(distance, height, view, aside=0.0, **more):
    """From the airfield on the bearing the doors look along."""
    eye = views.at(242.8, distance, height, AXIS) + np.array([0, aside, 0])
    return look(tuple(float(x) for x in eye), (0, 10 + aside, 5), view, **more)


DAY, LOW = (views.turn_of(190, AXIS), 45), (views.turn_of(250, AXIS), 8)
FILM = (3840, 2160)
CAB = (-979.9, -636.9, 15.23)
VIEWS = {
    "A1_cab_60": look(CAB, (0, 10, 5)),
    "A1_cab_15": look(CAB, (0, 10, 5), 15),
    "A1_night_15": look(CAB, (0, 10, 5), 15, night=True, exposure=1.0),
    "A2_night": {**solved((49.78, 75.28, 3.30), (-134.50, -4.87, 0.35), 940, (0.0573, 0.0716), (1600, 480)), "night": True, "exposure": 1.0},
    "A6_night": look((-70, 75, 6), (-24, 48, 3), night=True, exposure=1.0),
    "A2_road_dusk": solved((49.78, 75.28, 3.30), (-134.50, -4.87, 0.35), 940, (0.0573, 0.0716), (1600, 480)),
    "A3_air_road": solved((543.19, 244.24, 90.35), (-152.76, 2.39, 2.08), 2164, (-0.3465, -0.1159), FILM, (3150, 970, 3630, 1110)),
    "A4_taxiway": solved((-344.55, 93.61, -1.54), (3.40, -0.91, 0.44), 2832, (-0.1113, 0.0124), FILM, (2740, 940, 3740, 1080), near=True),
    "A5_runway": solved((-775.67, 182.95, -1.35), (-21.34, -12.99, -1.91), 2009, (0.1475, 0.0201), FILM, (860, 650, 1190, 710), near=True),
    "A6_ramp_end": look((-70, 75, 6), (-24, 48, 3)),
    "A7_plan": {"eye": (4, 14, 300), "yaw": 90, "pitch": -90, "flat": 130, "size": (1600, 1400)},
    "A8_shops": look((75, -20, 4), (29, 0, 3)),
    "A9_field_300_5": field_view(300, 5, 25),
    "A9_field_300_40": field_view(300, 40, 25),
    "A9_field_300_40_aside": field_view(300, 40, 25, 0.5),
    "A9_field_1km": field_view(1000, 40, 15),
    "A9_field_3km": field_view(3000, 40, 15, silhouette=True, overcast=True),
    "J1_ramp_corner": look((-42, 72, 3), (-27, 59, 3.5), 45, (1500, 1000)),
    "J2_roof_on_hangar": look((-38, 30, 14), (-24, 40, 7), 50, (1500, 1000)),
    "J3_door_steps": look((-34, 20, 2), (-21.5, 31, 5), 60, (1500, 1000), light=LOW),
    "J4_door_middle": look((-34, -8, 2), (-21, 1, 6), 60, (1500, 1000), light=LOW),
    "J5_under_canopy": look((44, 63, 1.6), (31, 54, 4.2), 70, (1500, 1000)),
    "J6_entrance": look((36, 66, 2), (17, 52, 3), 55, (1500, 1000)),
    "J7_shops_open_end": look((38, -42, 2.5), (28, -28, 3), 60, (1500, 1000)),
    "J8_chimney": look((-6, 78, 7), (-14, 60, 5.5), 50, (1500, 1000)),
    "J9_road_corner": look((40, 34, 3), (21, 41, 2.5), 60, (1500, 1000)),
    "J10_ridge": look((-32, 5, 15), (-22.9, 0, 13.2), 40, (1500, 1000)),
    "J11_main_door": look((-36, 51, 1.7), (-24.5, 53.5, 2.8), 60, (1500, 1000), light=LOW),
    "J12_beams": look((8, 70, 2.5), (-3, 60, 4.8), 55, (1500, 1000)),
}  # fmt: skip


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.settings()
    wide, near = views.ground(), views.ground(75)
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        alone, close = VIEWS[name].get("silhouette", False), VIEWS[name].get("near", False)  # an outline is judged alone
        wide.hide_render, near.hide_render = alone or close, alone or not close
        views.still(out / f"{name}.png", VIEWS[name], DAY)


# ================================================================ the mod folder
VERSION = "1.1.1"  # brief: the tower's airport with one more building
ENTRY = {
    "id": "atlantic-hangar",
    "modelFile": "atlantic-hangar.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
}


def install(folder, path):
    """Puts the model into an airport's mod folder. removes and cameraPosition belong to the tower's script."""
    manifest.install(folder, "KAPC", path, ENTRY, version=VERSION)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    faults = ("leaves", "shops", "beams", "light")
    parser.add_argument("--break", dest="broken", choices=faults, help="build it wrong on purpose, to see a check fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "atlantic-hangar.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
        tidy_places(path)
        glb.slim(path, [PAINTS[key][0] for key in NO_PICTURE])
    report = measure_hangar(path, out / "atlantic_hangar_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or the model is broken on purpose")
        install(REPO / "scenery" / "KAPC", path)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
